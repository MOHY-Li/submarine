use std::collections::VecDeque;
use std::path::{Path, PathBuf};
use std::sync::{Arc, Mutex};
use std::time::{Duration, Instant};

use notify::{Event, EventKind, RecommendedWatcher, RecursiveMode, Watcher};
use tauri::{AppHandle, Emitter};
use tokio::sync::mpsc;

use crate::render::{RenderedDoc, fnv1a64_hex, render_markdown_with_scope, scope_tag_for_dir};

const MAX_SELF_WRITE_RECORDS: usize = 8;
const SELF_WRITE_TTL: Duration = Duration::from_millis(2500);

pub type SelfWriteRing = Arc<Mutex<VecDeque<SelfWriteRecord>>>;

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

pub fn record_self_write(ring: &SelfWriteRing, path: PathBuf, hash: String) {
    if let Ok(mut guard) = ring.lock() {
        let now = Instant::now();
        while guard
            .front()
            .is_some_and(|rec| now.duration_since(rec.at) >= SELF_WRITE_TTL)
        {
            guard.pop_front();
        }
        guard.push_back(SelfWriteRecord {
            path,
            hash,
            at: now,
        });
        while guard.len() > MAX_SELF_WRITE_RECORDS {
            guard.pop_front();
        }
    }
}

pub fn is_recent_self_write(ring: &SelfWriteRing, path: &Path, hash: &str) -> bool {
    let Ok(mut guard) = ring.lock() else {
        return false;
    };
    let now = Instant::now();
    guard.retain(|rec| now.duration_since(rec.at) < SELF_WRITE_TTL);
    guard.iter().any(|rec| rec.path == path && rec.hash == hash)
}

pub struct DocWatcher {
    _watcher: RecommendedWatcher,
    watched_dir: Mutex<Option<PathBuf>>,
    target_file: Arc<Mutex<Option<(PathBuf, PathBuf)>>>,
}

impl DocWatcher {
    pub fn new(app: AppHandle, self_write: SelfWriteRing) -> notify::Result<Self> {
        let target_file: Arc<Mutex<Option<(PathBuf, PathBuf)>>> = Arc::new(Mutex::new(None));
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
            let Some((logical_target, real_target)) = current else {
                return;
            };
            let logical_name = logical_target.file_name();
            let real_name = real_target.file_name();

            let matched = event.paths.iter().any(|p| {
                p == &logical_target
                    || p == &real_target
                    || (logical_name.is_some() && p.file_name() == logical_name)
                    || (real_name.is_some() && p.file_name() == real_name)
            });
            if matched {
                let _ = raw_tx.send(logical_target);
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
                if is_recent_self_write(&self_write, &pending_path, &hash) {
                    continue;
                }

                let mtime = async_file_mtime(&pending_path).await;
                let raw_clone = raw.clone();
                let scope_tag = pending_path.parent().and_then(scope_tag_for_dir);
                let Ok(rendered) = tokio::task::spawn_blocking(move || {
                    render_markdown_with_scope(&raw_clone, scope_tag.as_deref())
                })
                .await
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
        let resolved = file.map(|p| {
            let real = std::fs::canonicalize(p).unwrap_or_else(|_| p.to_path_buf());
            (p.to_path_buf(), real)
        });
        if let Ok(mut guard) = self.target_file.lock() {
            *guard = resolved.clone();
        }
        let next_dir = resolved
            .as_ref()
            .and_then(|(_, real)| real.parent())
            .map(Path::to_path_buf);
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

pub async fn async_file_mtime(path: &Path) -> u64 {
    tokio::fs::metadata(path)
        .await
        .ok()
        .and_then(|m| m.modified().ok())
        .and_then(|t| t.duration_since(std::time::UNIX_EPOCH).ok())
        .map(|d| d.as_millis() as u64)
        .unwrap_or(0)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn recent_self_writes_suppress_multiple_rapid_saves() {
        let ring: SelfWriteRing = Arc::new(Mutex::new(VecDeque::new()));
        let p = PathBuf::from("/tmp/doc.md");
        record_self_write(&ring, p.clone(), "hash1".to_string());
        record_self_write(&ring, p.clone(), "hash2".to_string());

        assert!(is_recent_self_write(&ring, &p, "hash1"));
        assert!(is_recent_self_write(&ring, &p, "hash2"));
        assert!(!is_recent_self_write(&ring, &p, "external_hash3"));
        assert!(!is_recent_self_write(&ring, Path::new("/tmp/other.md"), "hash1"));
    }
}
