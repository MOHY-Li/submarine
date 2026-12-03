use std::path::{Path, PathBuf};
use std::sync::{Arc, Mutex};
use std::time::{Duration, Instant};

use notify::{Event, EventKind, RecommendedWatcher, RecursiveMode, Watcher};
use tauri::{AppHandle, Emitter};
use tokio::sync::mpsc;

use crate::render::{RenderedDoc, fnv1a64_hex, render_markdown};

#[derive(Debug, Clone, serde::Serialize)]
#[serde(rename_all = "camelCase")]
pub struct DocUpdateEvent {
    pub path: String,
    pub raw: String,
    pub mtime: u64,
    pub rendered: RenderedDoc,
}

#[derive(Debug, Clone)]
pub struct SelfWriteRecord {
    pub path: PathBuf,
    pub hash: String,
    pub at: Instant,
}

pub struct DocWatcher {
    _watcher: RecommendedWatcher,
    watched_dir: Mutex<Option<PathBuf>>,
    target_file: Arc<Mutex<Option<PathBuf>>>,
}

impl DocWatcher {
    pub fn new(
        app: AppHandle,
        self_write: Arc<Mutex<Option<SelfWriteRecord>>>,
    ) -> notify::Result<Self> {
        let target_file: Arc<Mutex<Option<PathBuf>>> = Arc::new(Mutex::new(None));
        let (raw_tx, mut raw_rx) = mpsc::unbounded_channel::<PathBuf>();

        let target_for_cb = Arc::clone(&target_file);
        let watcher = notify::recommended_watcher(move |res: notify::Result<Event>| {
            let Ok(event) = res else { return };
            if !matches!(
                event.kind,
                EventKind::Modify(_) | EventKind::Create(_) | EventKind::Any
            ) {
                return;
            }
            let current = target_for_cb.lock().ok().and_then(|g| g.clone());
            let Some(target) = current else { return };
            let target_name = target.file_name();

            let matched = event.paths.iter().any(|p| {
                p == &target || (target_name.is_some() && p.file_name() == target_name)
            });
            if matched {
                let _ = raw_tx.send(target);
            }
        })?;

        tauri::async_runtime::spawn(async move {
            let debounce = Duration::from_millis(85);
            while let Some(mut pending_path) = raw_rx.recv().await {
                loop {
                    tokio::select! {
                        next = raw_rx.recv() => {
                            match next {
                                Some(p) => pending_path = p,
                                None => return,
                            }
                        }
                        _ = tokio::time::sleep(debounce) => break,
                    }
                }

                let Ok(raw) = tokio::fs::read_to_string(&pending_path).await else {
                    continue;
                };
                let hash = fnv1a64_hex(raw.as_bytes());

                let is_self = self_write
                    .lock()
                    .ok()
                    .and_then(|g| g.clone())
                    .is_some_and(|rec| {
                        rec.path == pending_path
                            && rec.hash == hash
                            && rec.at.elapsed() < Duration::from_millis(1800)
                    });
                if is_self {
                    continue;
                }

                let mtime = file_mtime(&pending_path);
                let raw_clone = raw.clone();
                let Ok(rendered) =
                    tokio::task::spawn_blocking(move || render_markdown(&raw_clone)).await
                else {
                    continue;
                };
                let _ = app.emit(
                    "doc_updated",
                    DocUpdateEvent {
                        path: pending_path.to_string_lossy().into_owned(),
                        raw,
                        mtime,
                        rendered,
                    },
                );
            }
        });

        Ok(Self {
            _watcher: watcher,
            watched_dir: Mutex::new(None),
            target_file,
        })
    }

    pub fn watch_file(&mut self, file: Option<&Path>) {
        if let Ok(mut guard) = self.target_file.lock() {
            *guard = file.map(Path::to_path_buf);
        }
        let next_dir = file.and_then(|p| p.parent()).map(Path::to_path_buf);
        let Ok(mut current_dir) = self.watched_dir.lock() else {
            return;
        };
        if *current_dir == next_dir {
            return;
        }
        if let Some(old) = current_dir.take() {
            let _ = self._watcher.unwatch(&old);
        }
        if let Some(dir) = next_dir {
            if dir.exists() && self._watcher.watch(&dir, RecursiveMode::NonRecursive).is_ok() {
                *current_dir = Some(dir);
            }
        }
    }
}

pub fn file_mtime(path: &Path) -> u64 {
    std::fs::metadata(path)
        .ok()
        .and_then(|m| m.modified().ok())
        .and_then(|t| t.duration_since(std::time::UNIX_EPOCH).ok())
        .map(|d| d.as_millis() as u64)
        .unwrap_or(0)
}
