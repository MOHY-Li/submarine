mod render;
mod updater;
mod watcher;

use std::collections::{HashSet, VecDeque};
use std::path::{Component, Path, PathBuf};
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::{Arc, Mutex};
use std::time::{SystemTime, UNIX_EPOCH};

use serde::Serialize;
use tauri::http::{Response as HttpResponse, StatusCode, header};
use tauri::menu::{MenuBuilder, MenuItemBuilder, PredefinedMenuItem, SubmenuBuilder};
use tauri::{AppHandle, Emitter, Manager, State};
#[cfg(target_os = "macos")]
use tauri::RunEvent;
use tauri_plugin_dialog::DialogExt;

use crate::render::{
    RenderedDoc, fnv1a64_hex, percent_decode, render_markdown_with_scope, scope_tag_for_dir,
};
use crate::watcher::{DocWatcher, SelfWriteRing, async_file_mtime, record_self_write};

const VERSION: &str = env!("CARGO_PKG_VERSION");

const WELCOME_DOC: &str = r#"---
title: 潜水艇 · Submarine
subtitle: 潜水沉浸阅读 · 上浮精准打击
tags: [Markdown, Rust, Tauri, Vim]
---

# 潜水艇 · Submarine

> [!TIP] 欢迎登艇
> 直接把任意 `.md` 文件**拖进窗口**，或按 `⌘O` 打开本地文档；也可双击 Finder 中的 `.md` 文件直接启动潜水艇。

**潜水艇**是一款坚持「少就是多」的跨平台独立桌面 Markdown 阅读与编辑器：Rust 原生承载 `comrak` 渲染与目录监听，零 UI 框架前端专攻排版质感与无延迟交互。

## 航行哲学

- **潜水（`p` / `⌘1`）**：沉浸式阅读。顶部 2px 声呐进度线与等宽潜深计 `00m`–`100m` 静默随行，侧栏支持原地一键开合。
- **潜望（`s` / `⌘2` / `⌘E`）**：精准打击分屏。滑过任意段落左侧点击准星 `⌖`、双击段落、或按 `⌘K` 输入 `:行号`，瞬间上浮锁定对应源码行并同步声呐追踪轨。
- **上浮（`e` / `⌘3`）**：全屏专注写作。无保存按钮，停笔 650ms 静默原子落盘；按 `Alt + V` 随时热切换 **Vim 模式**（支持 `:w` / `:q` / `:wq` / `:sp`）。

## 流程图与图表（点击可放大缩放）

```mermaid
flowchart LR
    A["拖入 / ⌘O 打开文档"] --> B["Rust comrak 原生解析"]
    B --> C{"三档弹簧拨片"}
    C -->|"潜水 p"| D["沉浸排印 + 固定大纲"]
    C -->|"潜望 ⌘E"| E["CodeMirror 6 + Vim"]
    E -->|"110ms 实时"| B
    E -->|"650ms 自动落盘"| F["同目录原子保存"]
```

```mermaid
sequenceDiagram
    participant E as 外部编辑器
    participant W as Rust notify 监听
    participant S as Submarine 原生窗口
    E->>W: 原子替换保存
    W->>W: 85ms 防抖 + comrak 渲染
    W-->>S: 原生事件推送 HTML + TOC
    S->>S: morphdom 局部更新（零闪烁保滚动）
```

## 代码高亮与数学公式

```rust
use comrak::{Arena, Options, parse_document};

pub fn parse_ast_nodes(input: &str) -> usize {
    let arena = Arena::new();
    let root = parse_document(&arena, input, &Options::default());
    root.descendants().count()
}
```

行内公式如欧拉恒等式 $e^{i\pi} + 1 = 0$，以及独立公式块：

$$
\mathcal{L}(\theta) = -\frac{1}{N}\sum_{i=1}^{N} \log p_\theta(y_i \mid x_i)
$$

## 常用快捷键

| 快捷键 | 作用域 | 说明 |
|---|---|---|
| `⌘/Ctrl + O` | 全局 | 打开本地 Markdown 文件（或直接拖入窗口） |
| `⌘/Ctrl + E` | 全局 | `潜水 ⇄ 潜望` 单手一键瞬切 |
| `⌘/Ctrl + [` / `]` | 全局 | 逐档下潜 / 上浮 |
| `⌘/Ctrl + B` | 全局 | 展开 / 收起左侧固定侧栏 |
| `Alt + V` | 全局 | 开启 / 关闭编辑器 Vim 模式 |
| `Alt + T` | 全局 | 循环切换 Abyss / Surface / Logbook / Trench 主题 |
| `⌘/Ctrl + K` | 全局 | 潜望雷达命令面板（支持 `:行号` 精准上浮） |
| `⌘/Ctrl + /` 或 `?` | 全局 / 潜水 | 查看完整快捷键速查 |
"#;

#[derive(Debug, Clone)]
enum DocSource {
    File(PathBuf),
    Virtual {
        name: String,
        base_dir: PathBuf,
        content: String,
        readonly: bool,
    },
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
struct AppConfig {
    initial_mode: String,
    initial_theme: Option<String>,
    initial_glass: Option<bool>,
    version: String,
    platform: String,
}

#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
struct DocResponse {
    path: String,
    name: String,
    base_dir: String,
    raw: String,
    mtime: u64,
    readonly: bool,
    exists: bool,
    rendered: RenderedDoc,
    config: AppConfig,
}

#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
struct SaveResponse {
    path: String,
    mtime: u64,
    rendered: RenderedDoc,
}

#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
struct DocListEntry {
    path: String,
    rel_path: String,
    name: String,
}

#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
struct PathInfo {
    path: String,
    name: String,
    is_dir: bool,
    exists: bool,
}

#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
struct SearchHit {
    path: String,
    file_name: String,
    rel_path: String,
    line: usize,
    before: String,
    matched: String,
    after: String,
}

struct DesktopState {
    root_dir: Mutex<PathBuf>,
    current: Mutex<DocSource>,
    opened_files: Mutex<HashSet<PathBuf>>,
    watcher: Mutex<Option<DocWatcher>>,
    self_write: SelfWriteRing,
    save_lock: tokio::sync::Mutex<()>,
    frontend_ready: AtomicBool,
    config: AppConfig,
}

#[tauri::command]
async fn read_doc(
    state: State<'_, DesktopState>,
    path: Option<String>,
) -> Result<DocResponse, String> {
    state.frontend_ready.store(true, Ordering::Release);
    let config = state.config.clone();

    if let Some(req_path) = path.filter(|s| !s.trim().is_empty()) {
        let base_dir = current_base_dir(&state);
        let resolved = resolve_doc_path(&base_dir, &req_path);
        let final_path = if resolved.is_dir() {
            find_first_markdown(&resolved)
                .ok_or_else(|| "该目录下暂未找到 Markdown 文件".to_string())?
        } else {
            resolved
        };

        let exists = final_path.exists();
        let raw = if exists {
            tokio::fs::read_to_string(&final_path)
                .await
                .map_err(|e| format!("读取文件失败: {e}"))?
        } else {
            let title = final_path
                .file_stem()
                .and_then(|s| s.to_str())
                .unwrap_or("Untitled");
            format!("# {title}\n\n")
        };

        let mtime = if exists {
            async_file_mtime(&final_path).await
        } else {
            0
        };
        let raw_for_render = raw.clone();
        let scope_tag = final_path.parent().and_then(scope_tag_for_dir);
        let rendered = tokio::task::spawn_blocking(move || {
            render_markdown_with_scope(&raw_for_render, scope_tag.as_deref())
        })
        .await
        .map_err(|e| format!("渲染失败: {e}"))?;

        // Commit shared state only after reading and rendering succeed.
        if let Some(parent) = final_path.parent() {
            if let Ok(mut root) = state.root_dir.lock() {
                *root = parent.to_path_buf();
            }
        }
        if let Ok(mut cur) = state.current.lock() {
            *cur = DocSource::File(final_path.clone());
        }
        if let Ok(mut opened) = state.opened_files.lock() {
            opened.insert(normalize_path(&final_path));
        }
        if let Ok(mut w) = state.watcher.lock() {
            if let Some(watcher) = w.as_mut() {
                watcher.watch_file(Some(&final_path));
            }
        }

        let base_dir_str = final_path
            .parent()
            .map(|p| p.to_string_lossy().into_owned())
            .unwrap_or_default();
        let name = final_path
            .file_name()
            .map(|n| n.to_string_lossy().into_owned())
            .unwrap_or_else(|| "Untitled.md".to_string());

        return Ok(DocResponse {
            path: final_path.to_string_lossy().into_owned(),
            name,
            base_dir: base_dir_str,
            raw,
            mtime,
            readonly: false,
            exists,
            rendered,
            config,
        });
    }

    let source = state
        .current
        .lock()
        .map_err(|_| "State lock poisoned".to_string())?
        .clone();

    match source {
        DocSource::File(path) => {
            if let Ok(mut opened) = state.opened_files.lock() {
                opened.insert(normalize_path(&path));
            }
            let exists = path.exists();
            let raw = if exists {
                tokio::fs::read_to_string(&path)
                    .await
                    .map_err(|e| format!("读取文件失败: {e}"))?
            } else {
                let title = path
                    .file_stem()
                    .and_then(|s| s.to_str())
                    .unwrap_or("Untitled");
                format!("# {title}\n\n")
            };

            let mtime = if exists {
                async_file_mtime(&path).await
            } else {
                0
            };
            let base_dir = path
                .parent()
                .map(|p| p.to_string_lossy().into_owned())
                .unwrap_or_default();
            let name = path
                .file_name()
                .map(|n| n.to_string_lossy().into_owned())
                .unwrap_or_else(|| "Untitled.md".to_string());

            let raw_for_render = raw.clone();
            let scope_tag = path.parent().and_then(scope_tag_for_dir);
            let rendered = tokio::task::spawn_blocking(move || {
                render_markdown_with_scope(&raw_for_render, scope_tag.as_deref())
            })
            .await
            .map_err(|e| format!("渲染失败: {e}"))?;

            Ok(DocResponse {
                path: path.to_string_lossy().into_owned(),
                name,
                base_dir,
                raw,
                mtime,
                readonly: false,
                exists,
                rendered,
                config,
            })
        }
        DocSource::Virtual {
            name,
            base_dir,
            content,
            readonly,
        } => {
            let raw_for_render = content.clone();
            let scope_tag = scope_tag_for_dir(&base_dir);
            let rendered = tokio::task::spawn_blocking(move || {
                render_markdown_with_scope(&raw_for_render, scope_tag.as_deref())
            })
            .await
            .map_err(|e| format!("渲染失败: {e}"))?;

            Ok(DocResponse {
                path: name.clone(),
                name,
                base_dir: base_dir.to_string_lossy().into_owned(),
                raw: content,
                mtime: 0,
                readonly,
                exists: false,
                rendered,
                config,
            })
        }
    }
}

#[tauri::command]
async fn render_preview(
    state: State<'_, DesktopState>,
    raw: String,
) -> Result<RenderedDoc, String> {
    let scope_tag = scope_tag_for_dir(&current_base_dir(&state));
    tokio::task::spawn_blocking(move || render_markdown_with_scope(&raw, scope_tag.as_deref()))
        .await
        .map_err(|e| format!("渲染失败: {e}"))
}

#[tauri::command]
async fn save_doc(
    state: State<'_, DesktopState>,
    path: String,
    content: String,
) -> Result<SaveResponse, String> {
    let _save_guard = state.save_lock.lock().await;

    let current_file = {
        let cur = state
            .current
            .lock()
            .map_err(|_| "State lock poisoned".to_string())?
            .clone();
        match cur {
            DocSource::File(p) => Some(p),
            DocSource::Virtual { .. } => None,
        }
    };

    let target = if path.trim().is_empty() {
        current_file
            .clone()
            .ok_or_else(|| "内置指南为只读文档，请拖入或打开本地 .md 文件".to_string())?
    } else {
        let req = normalize_path(Path::new(&path));
        let matches_current = current_file
            .as_ref()
            .is_some_and(|p| normalize_path(p) == req);
        let was_opened = state
            .opened_files
            .lock()
            .ok()
            .is_some_and(|set| set.contains(&req));
        if !matches_current && !was_opened {
            return Err("目标文件路径未在当前会话中打开，拒绝写入".to_string());
        }
        req
    };

    let hash = fnv1a64_hex(content.as_bytes());
    let real_target = resolve_write_target(&target);
    record_self_write(&state.self_write, target.clone(), hash.clone());
    if real_target != target {
        record_self_write(&state.self_write, real_target, hash);
    }

    atomic_write(&target, content.as_bytes())
        .await
        .map_err(|e| format!("保存失败: {e}"))?;

    let still_current = state.current.lock().ok().is_some_and(|cur| match &*cur {
        DocSource::File(p) => normalize_path(p) == normalize_path(&target),
        DocSource::Virtual { .. } => false,
    });
    if still_current {
        if let Ok(mut w) = state.watcher.lock() {
            if let Some(watcher) = w.as_mut() {
                watcher.watch_file(Some(&target));
            }
        }
    }

    let mtime = async_file_mtime(&target).await;
    let scope_tag = target.parent().and_then(scope_tag_for_dir);
    let rendered = tokio::task::spawn_blocking(move || {
        render_markdown_with_scope(&content, scope_tag.as_deref())
    })
    .await
    .map_err(|e| format!("渲染失败: {e}"))?;

    Ok(SaveResponse {
        path: target.to_string_lossy().into_owned(),
        mtime,
        rendered,
    })
}

#[tauri::command]
async fn list_docs(
    state: State<'_, DesktopState>,
    dir: Option<String>,
) -> Result<Vec<DocListEntry>, String> {
    // Never scan disk when viewing the built-in virtual guide.
    let is_virtual = state
        .current
        .lock()
        .ok()
        .is_some_and(|g| matches!(*g, DocSource::Virtual { .. }));
    if is_virtual && dir.as_deref().unwrap_or("").trim().is_empty() {
        return Ok(Vec::new());
    }

    let base_dir = dir
        .filter(|s| !s.trim().is_empty())
        .map(PathBuf::from)
        .unwrap_or_else(|| current_base_dir(&state));
    if base_dir.as_os_str().is_empty() {
        return Ok(Vec::new());
    }
    let normalized = normalize_path(&base_dir);
    if is_broad_system_dir(&normalized) {
        return Ok(Vec::new());
    }

    tokio::task::spawn_blocking(move || {
        let mut results = Vec::new();
        let mut visited = HashSet::new();
        collect_markdown_files(&normalized, &normalized, 0, 2, 250, &mut visited, &mut results);
        results.sort_by(|a, b| a.rel_path.cmp(&b.rel_path));
        results
    })
    .await
    .map_err(|e| format!("扫描目录失败: {e}"))
}

#[tauri::command]
async fn search_docs(
    state: State<'_, DesktopState>,
    query: String,
    dirs: Vec<String>,
    files: Vec<String>,
) -> Result<Vec<SearchHit>, String> {
    let trimmed = query.trim().to_string();
    if trimmed.is_empty() {
        return Ok(Vec::new());
    }

    let current_source = state.current.lock().ok().map(|g| g.clone());
    let cur_base = current_base_dir(&state);

    tokio::task::spawn_blocking(move || {
        const MAX_FILES: usize = 400;
        const MAX_FILE_BYTES: u64 = 4 * 1024 * 1024;
        const MAX_TOTAL_HITS: usize = 80;
        const MAX_HITS_PER_FILE: usize = 6;

        let mut seen_paths: HashSet<PathBuf> = HashSet::new();
        let mut targets: Vec<(PathBuf, String, String)> = Vec::new();

        let mut push_file = |p: PathBuf, rel: String| {
            if targets.len() >= MAX_FILES {
                return;
            }
            let norm = normalize_path(&p);
            if !seen_paths.insert(norm.clone()) {
                return;
            }
            let name = norm
                .file_name()
                .map(|n| n.to_string_lossy().into_owned())
                .unwrap_or_else(|| rel.clone());
            targets.push((norm, name, rel));
        };

        // 1. Prioritize explicitly added folders
        for dir_str in dirs {
            let dir = normalize_path(Path::new(&dir_str));
            if dir.as_os_str().is_empty() || !dir.is_dir() || is_broad_system_dir(&dir) {
                continue;
            }
            let root_name = dir
                .file_name()
                .map(|n| n.to_string_lossy().into_owned())
                .unwrap_or_default();
            let mut entries = Vec::new();
            let mut visited = HashSet::new();
            collect_markdown_files(&dir, &dir, 0, 3, MAX_FILES, &mut visited, &mut entries);
            entries.sort_by(|a, b| a.rel_path.cmp(&b.rel_path));
            for e in entries {
                let rel = if root_name.is_empty() {
                    e.rel_path
                } else {
                    format!("{root_name}/{}", e.rel_path)
                };
                push_file(PathBuf::from(e.path), rel);
            }
        }

        // 2. Explicitly added standalone files
        for file_str in files {
            let p = normalize_path(Path::new(&file_str));
            if p.is_file() {
                let rel = p
                    .file_name()
                    .map(|n| n.to_string_lossy().into_owned())
                    .unwrap_or_else(|| file_str.clone());
                push_file(p, rel);
            }
        }

        // 3. Current active file & its directory (if real file on disk)
        if let Some(DocSource::File(cur_file)) = current_source {
            if cur_file.is_file() {
                let rel = cur_file
                    .file_name()
                    .map(|n| n.to_string_lossy().into_owned())
                    .unwrap_or_default();
                push_file(cur_file, rel);
            }
            let base_norm = normalize_path(&cur_base);
            if !base_norm.as_os_str().is_empty()
                && base_norm.is_dir()
                && !is_broad_system_dir(&base_norm)
            {
                let mut entries = Vec::new();
                let mut visited = HashSet::new();
                collect_markdown_files(
                    &base_norm,
                    &base_norm,
                    0,
                    2,
                    MAX_FILES,
                    &mut visited,
                    &mut entries,
                );
                entries.sort_by(|a, b| a.rel_path.cmp(&b.rel_path));
                for e in entries {
                    push_file(PathBuf::from(e.path), e.rel_path);
                }
            }
        }

        let mut hits = Vec::new();
        for (path, file_name, rel_path) in targets {
            if hits.len() >= MAX_TOTAL_HITS {
                break;
            }
            let Ok(meta) = std::fs::metadata(&path) else {
                continue;
            };
            if meta.len() > MAX_FILE_BYTES {
                continue;
            }
            let Ok(content) = std::fs::read_to_string(&path) else {
                continue;
            };
            let path_str = path.to_string_lossy().into_owned();
            let remaining = MAX_TOTAL_HITS - hits.len();
            let cap = remaining.min(MAX_HITS_PER_FILE);
            search_in_text(&path_str, &file_name, &rel_path, &content, &trimmed, cap, &mut hits);
        }
        hits
    })
    .await
    .map_err(|e| format!("跨文件搜索失败: {e}"))
}

fn search_in_text(
    path: &str,
    file_name: &str,
    rel_path: &str,
    content: &str,
    query: &str,
    max_hits: usize,
    out: &mut Vec<SearchHit>,
) {
    let q_lower = query.to_lowercase();
    let q_chars: Vec<char> = q_lower.chars().collect();
    if q_chars.is_empty() {
        return;
    }

    let mut found = 0usize;
    for (idx, raw_line) in content.lines().enumerate() {
        if found >= max_hits {
            break;
        }
        let line_trimmed = raw_line.trim();
        if line_trimmed.is_empty() {
            continue;
        }
        let line_lower = line_trimmed.to_lowercase();
        if !line_lower.contains(&q_lower) {
            continue;
        }

        // Compute safe char-level before / matched / after window around the match.
        let orig_chars: Vec<char> = line_trimmed.chars().collect();
        let lower_chars: Vec<char> = orig_chars
            .iter()
            .map(|c| c.to_lowercase().next().unwrap_or(*c))
            .collect();
        let match_pos = lower_chars
            .windows(q_chars.len())
            .position(|w| w == q_chars.as_slice());

        let (before, matched, after) = if let Some(pos) = match_pos {
            let end = (pos + q_chars.len()).min(orig_chars.len());
            let win_start = pos.saturating_sub(24);
            let win_end = (end + 36).min(orig_chars.len());
            let mut b: String = orig_chars[win_start..pos].iter().collect();
            if win_start > 0 {
                b.insert(0, '…');
            }
            let m: String = orig_chars[pos..end].iter().collect();
            let mut a: String = orig_chars[end..win_end].iter().collect();
            if win_end < orig_chars.len() {
                a.push('…');
            }
            (b, m, a)
        } else {
            let cap = orig_chars.len().min(72);
            let s: String = orig_chars[..cap].iter().collect();
            (s, String::new(), String::new())
        };

        out.push(SearchHit {
            path: path.to_string(),
            file_name: file_name.to_string(),
            rel_path: rel_path.to_string(),
            line: idx + 1,
            before,
            matched,
            after,
        });
        found += 1;
    }
}

fn is_broad_system_dir(path: &Path) -> bool {
    if path.parent().is_none() {
        return true;
    }
    if let Some(parent) = path.parent() {
        if parent.parent().is_none() {
            if let Some(top) = path.file_name().and_then(|n| n.to_str()) {
                let lower = top.to_ascii_lowercase();
                if matches!(
                    lower.as_str(),
                    "windows"
                        | "program files"
                        | "program files (x86)"
                        | "programdata"
                        | "$recycle.bin"
                        | "system volume information"
                ) {
                    return true;
                }
            }
        }
    }
    let home_env = std::env::var_os("HOME").or_else(|| std::env::var_os("USERPROFILE"));
    if let Some(home) = home_env.map(PathBuf::from) {
        let home_norm = normalize_path(&home);
        if path == home_norm {
            return true;
        }
        // Avoid scanning top-level macOS TCC / Windows AppData folders directly as a broad root.
        for guarded in [
            "Library",
            "Pictures",
            "Movies",
            "Music",
            "Applications",
            "AppData",
        ] {
            if path == home_norm.join(guarded) {
                return true;
            }
        }
    }
    false
}

#[tauri::command]
async fn pick_doc_file(app: AppHandle) -> Result<Option<String>, String> {
    let (tx, rx) = tokio::sync::oneshot::channel();
    app.dialog()
        .file()
        .add_filter("Markdown", &["md", "markdown", "mdx", "txt"])
        .pick_file(move |file| {
            let picked = file.and_then(|f| f.into_path().ok());
            let _ = tx.send(picked.map(|p| p.to_string_lossy().into_owned()));
        });
    rx.await.map_err(|_| "取消选择".to_string())
}

#[tauri::command]
async fn pick_doc_folder(app: AppHandle) -> Result<Option<String>, String> {
    let (tx, rx) = tokio::sync::oneshot::channel();
    app.dialog().file().pick_folder(move |folder| {
        let picked = folder.and_then(|f| f.into_path().ok());
        let _ = tx.send(picked);
    });
    let picked = rx.await.map_err(|_| "取消选择".to_string())?;
    if let Some(dir) = picked {
        let norm = normalize_path(&dir);
        if is_broad_system_dir(&norm) {
            return Err("请选择具体子文件夹，避免扫描系统根目录或主目录".to_string());
        }
        return Ok(Some(norm.to_string_lossy().into_owned()));
    }
    Ok(None)
}

#[tauri::command]
async fn create_doc_file(
    app: AppHandle,
    state: State<'_, DesktopState>,
) -> Result<Option<String>, String> {
    let base_dir = current_base_dir(&state);
    let (tx, rx) = tokio::sync::oneshot::channel();
    let mut dialog = app
        .dialog()
        .file()
        .set_file_name("untitled.md")
        .add_filter("Markdown", &["md", "markdown"]);
    if !base_dir.as_os_str().is_empty() && base_dir.is_dir() {
        dialog = dialog.set_directory(&base_dir);
    }
    dialog.save_file(move |file| {
        let picked = file.and_then(|f| f.into_path().ok());
        let _ = tx.send(picked);
    });
    let Some(mut target) = rx.await.map_err(|_| "取消新建".to_string())? else {
        return Ok(None);
    };
    if target.extension().is_none() {
        target.set_extension("md");
    }
    let norm = normalize_path(&target);
    if !norm.exists() {
        let title = norm
            .file_stem()
            .and_then(|s| s.to_str())
            .filter(|s| !s.trim().is_empty())
            .unwrap_or("Untitled");
        let initial = format!("# {title}\n\n");
        atomic_write(&norm, initial.as_bytes())
            .await
            .map_err(|e| format!("创建文件失败: {e}"))?;
    }
    Ok(Some(norm.to_string_lossy().into_owned()))
}

fn normalize_image_ext(raw_ext: &str) -> Result<&'static str, String> {
    let clean = raw_ext.trim().trim_start_matches('.').to_ascii_lowercase();
    match clean.as_str() {
        "png" => Ok("png"),
        "jpg" | "jpeg" => Ok("jpg"),
        "gif" => Ok("gif"),
        "webp" => Ok("webp"),
        "svg" => Ok("svg"),
        "avif" => Ok("avif"),
        _ => Err(format!("不支持的图片格式: {raw_ext}")),
    }
}

fn sanitize_asset_stem(raw: &str) -> String {
    let mut out = String::new();
    for ch in raw.chars() {
        if ch.is_alphanumeric() || matches!(ch, '-' | '_') {
            out.push(ch);
        } else if ch.is_whitespace() || ch == '.' {
            out.push('-');
        }
        if out.chars().count() >= 48 {
            break;
        }
    }
    let trimmed = out.trim_matches('-').to_string();
    if trimmed.is_empty() {
        "image".to_string()
    } else {
        trimmed
    }
}

async fn write_image_to_assets(
    doc_dir: &Path,
    bytes: &[u8],
    preferred_stem: Option<&str>,
    raw_ext: &str,
) -> Result<String, String> {
    const MAX_IMAGE_BYTES: usize = 25 * 1024 * 1024;
    if bytes.is_empty() {
        return Err("图片数据为空".to_string());
    }
    if bytes.len() > MAX_IMAGE_BYTES {
        return Err("图片超过 25 MB 上限".to_string());
    }
    let ext = normalize_image_ext(raw_ext)?;
    let assets_dir = doc_dir.join("assets");
    tokio::fs::create_dir_all(&assets_dir)
        .await
        .map_err(|e| format!("创建 assets 目录失败: {e}"))?;

    let base_stem = match preferred_stem {
        Some(s) if !s.trim().is_empty() => sanitize_asset_stem(s),
        _ => {
            let secs = SystemTime::now()
                .duration_since(UNIX_EPOCH)
                .map(|d| d.as_secs())
                .unwrap_or(0);
            let hash = &fnv1a64_hex(bytes)[..6];
            format!("img-{secs}-{hash}")
        }
    };

    let mut filename = format!("{base_stem}.{ext}");
    let mut dest = assets_dir.join(&filename);
    let mut idx = 1usize;
    while dest.exists() {
        filename = format!("{base_stem}-{idx}.{ext}");
        dest = assets_dir.join(&filename);
        idx += 1;
        if idx > 999 {
            return Err("无法生成唯一图片文件名".to_string());
        }
    }

    atomic_write(&dest, bytes)
        .await
        .map_err(|e| format!("写入图片失败: {e}"))?;
    Ok(format!("assets/{filename}"))
}

fn active_doc_dir(state: &DesktopState) -> Result<PathBuf, String> {
    let cur = state
        .current
        .lock()
        .map_err(|_| "State lock poisoned".to_string())?
        .clone();
    match cur {
        DocSource::File(p) => p
            .parent()
            .map(Path::to_path_buf)
            .ok_or_else(|| "无法定位当前文档所在目录".to_string()),
        DocSource::Virtual { .. } => {
            Err("当前为只读内置指南，请先打开或新建本地 .md 文档后再插入图片".to_string())
        }
    }
}

#[tauri::command]
async fn save_pasted_image(
    state: State<'_, DesktopState>,
    bytes: Vec<u8>,
    ext: String,
) -> Result<String, String> {
    let doc_dir = active_doc_dir(&state)?;
    write_image_to_assets(&doc_dir, &bytes, None, &ext).await
}

#[tauri::command]
async fn import_image_file(
    state: State<'_, DesktopState>,
    source_path: String,
) -> Result<String, String> {
    let doc_dir = active_doc_dir(&state)?;
    let src = normalize_path(Path::new(&source_path));
    if !src.is_file() {
        return Err("拖入的图片文件不存在".to_string());
    }
    let ext = src
        .extension()
        .and_then(|e| e.to_str())
        .ok_or_else(|| "无法识别图片扩展名".to_string())?;
    let _ = normalize_image_ext(ext)?;

    // If the image is already inside the current document directory, link it directly without duplicating.
    let doc_dir_norm = normalize_path(&doc_dir);
    if let Ok(rel) = src.strip_prefix(&doc_dir_norm) {
        let rel_str = rel.to_string_lossy().replace('\\', "/");
        if !rel_str.is_empty() && !rel_str.starts_with("..") {
            return Ok(rel_str);
        }
    }

    let meta = tokio::fs::metadata(&src)
        .await
        .map_err(|e| format!("读取图片信息失败: {e}"))?;
    if meta.len() > 25 * 1024 * 1024 {
        return Err("图片超过 25 MB 上限".to_string());
    }
    let bytes = tokio::fs::read(&src)
        .await
        .map_err(|e| format!("读取图片失败: {e}"))?;
    let stem = src.file_stem().and_then(|s| s.to_str());
    write_image_to_assets(&doc_dir, &bytes, stem, ext).await
}

#[tauri::command]
fn reveal_in_folder(path: String) -> Result<(), String> {
    let p = normalize_path(Path::new(&path));
    if !p.exists() {
        return Err("文件不存在".to_string());
    }
    #[cfg(target_os = "macos")]
    let status = std::process::Command::new("open").arg("-R").arg(&p).status();
    #[cfg(target_os = "windows")]
    let status = std::process::Command::new("explorer")
        .arg("/select,")
        .arg(&p)
        .status();
    #[cfg(target_os = "linux")]
    let status = {
        let dir = p.parent().unwrap_or_else(|| Path::new("."));
        std::process::Command::new("xdg-open").arg(dir).status()
    };

    status
        .map_err(|e| format!("打开文件管理器失败: {e}"))
        .and_then(|s| {
            // Windows explorer.exe often exits with code 1 even on success.
            if s.success() || cfg!(target_os = "windows") {
                Ok(())
            } else {
                Err("打开文件管理器失败".to_string())
            }
        })
}

#[tauri::command]
fn inspect_path(path: String) -> PathInfo {
    let p = normalize_path(Path::new(&path));
    let name = p
        .file_name()
        .map(|n| n.to_string_lossy().into_owned())
        .unwrap_or_else(|| path.clone());
    PathInfo {
        path: p.to_string_lossy().into_owned(),
        name,
        is_dir: p.is_dir(),
        exists: p.exists(),
    }
}

#[tauri::command]
async fn list_system_fonts() -> Result<Vec<String>, String> {
    tokio::task::spawn_blocking(collect_system_fonts)
        .await
        .map_err(|e| format!("读取系统字体失败: {e}"))
}

#[tauri::command]
async fn check_update() -> Result<updater::UpdateInfo, String> {
    tokio::task::spawn_blocking(|| updater::check_latest_release(VERSION))
        .await
        .map_err(|e| format!("检查更新任务异常: {e}"))?
}

#[tauri::command]
async fn install_update(
    app: AppHandle,
    asset_url: String,
    asset_name: String,
    checksum_url: Option<String>,
) -> Result<String, String> {
    let target = tokio::task::spawn_blocking(move || {
        updater::install_update_blocking(&asset_url, &asset_name, checksum_url.as_deref())
    })
    .await
    .map_err(|e| format!("更新安装任务异常: {e}"))??;

    #[cfg(target_os = "macos")]
    {
        updater::schedule_macos_relaunch(&target);
        let handle = app.clone();
        tauri::async_runtime::spawn(async move {
            tokio::time::sleep(std::time::Duration::from_millis(250)).await;
            handle.exit(0);
        });
    }
    #[cfg(target_os = "windows")]
    {
        updater::schedule_windows_relaunch(&target);
        let handle = app.clone();
        tauri::async_runtime::spawn(async move {
            tokio::time::sleep(std::time::Duration::from_millis(250)).await;
            handle.exit(0);
        });
    }
    #[cfg(not(any(target_os = "macos", target_os = "windows")))]
    let _ = app;

    Ok(target.to_string_lossy().into_owned())
}

#[tauri::command]
fn open_external_url(url: String) -> Result<(), String> {
    updater::open_external_url(&url)
}

fn opaque_window_bg_for_theme(resolved_theme: &str) -> tauri::window::Color {
    match resolved_theme {
        "surface" => tauri::window::Color(247, 249, 250, 255),
        "logbook" => tauri::window::Color(249, 246, 240, 255),
        "trench" => tauri::window::Color(8, 11, 15, 255),
        _ => tauri::window::Color(11, 18, 24, 255),
    }
}

fn native_theme_for_choice(theme_choice: &str, resolved_theme: &str) -> Option<tauri::Theme> {
    if theme_choice == "auto" {
        return None;
    }
    match resolved_theme {
        "surface" | "logbook" => Some(tauri::Theme::Light),
        _ => Some(tauri::Theme::Dark),
    }
}

fn build_glass_effects(
    resolved_theme: &str,
    clear_style: bool,
) -> Option<tauri::utils::config::WindowEffectsConfig> {
    #[cfg(target_os = "macos")]
    {
        use tauri::window::{Color, Effect, EffectState, EffectsBuilder};
        let glass_effect = if clear_style {
            Effect::LiquidGlassClear
        } else {
            Effect::LiquidGlassRegular
        };
        let mut builder = EffectsBuilder::new()
            .effects([glass_effect, Effect::UnderWindowBackground])
            .state(EffectState::FollowsWindowActiveState)
            .interactive(false);
        // Keep tint ultra-subtle (or none) so native Apple Liquid Glass preserves crisp refraction.
        if !clear_style {
            if resolved_theme == "logbook" {
                builder = builder.color(Color(248, 240, 226, 36));
            } else if resolved_theme == "trench" {
                builder = builder.color(Color(6, 10, 16, 34));
            }
        }
        Some(builder.build())
    }
    #[cfg(target_os = "windows")]
    {
        use tauri::window::{Color, Effect, EffectsBuilder};
        let tint = match (resolved_theme, clear_style) {
            ("surface", true) => Color(247, 249, 250, 110),
            ("surface", false) => Color(247, 249, 250, 178),
            ("logbook", true) => Color(249, 246, 240, 120),
            ("logbook", false) => Color(249, 246, 240, 192),
            ("trench", true) => Color(8, 11, 15, 116),
            ("trench", false) => Color(8, 11, 15, 198),
            (_, true) => Color(11, 18, 24, 108),
            (_, false) => Color(11, 18, 24, 184),
        };
        Some(
            EffectsBuilder::new()
                .effects([Effect::Acrylic])
                .color(tint)
                .build(),
        )
    }
    #[cfg(not(any(target_os = "macos", target_os = "windows")))]
    {
        let _ = (resolved_theme, clear_style);
        None
    }
}

#[tauri::command]
fn set_window_glass(
    window: tauri::WebviewWindow,
    enabled: bool,
    theme_choice: String,
    resolved_theme: String,
    clear_style: Option<bool>,
) -> Result<bool, String> {
    let _ = window.set_theme(native_theme_for_choice(&theme_choice, &resolved_theme));
    if enabled {
        if let Some(effects) = build_glass_effects(&resolved_theme, clear_style.unwrap_or(false)) {
            let _ = window.set_background_color(Some(tauri::window::Color(0, 0, 0, 0)));
            window
                .set_effects(Some(effects))
                .map_err(|e| format!("启用液态玻璃材质失败: {e}"))?;
            return Ok(true);
        }
    }
    let _ = window.set_effects(None);
    let _ = window.set_background_color(Some(opaque_window_bg_for_theme(&resolved_theme)));
    Ok(false)
}

#[cfg(target_os = "macos")]
fn collect_system_fonts() -> Vec<String> {
    use std::collections::BTreeSet;
    use std::ffi::{CStr, c_char, c_void};

    type CFArrayRef = *const c_void;
    type CFStringRef = *const c_void;
    const K_CF_STRING_ENCODING_UTF8: u32 = 0x0800_0100;

    #[link(name = "CoreText", kind = "framework")]
    unsafe extern "C" {
        fn CTFontManagerCopyAvailableFontFamilyNames() -> CFArrayRef;
    }

    #[link(name = "CoreFoundation", kind = "framework")]
    unsafe extern "C" {
        fn CFArrayGetCount(the_array: CFArrayRef) -> isize;
        fn CFArrayGetValueAtIndex(the_array: CFArrayRef, idx: isize) -> *const c_void;
        fn CFStringGetCString(
            the_string: CFStringRef,
            buffer: *mut c_char,
            buffer_size: isize,
            encoding: u32,
        ) -> bool;
        fn CFRelease(cf: *const c_void);
    }

    let mut set = BTreeSet::new();
    unsafe {
        let arr = CTFontManagerCopyAvailableFontFamilyNames();
        if arr.is_null() {
            return Vec::new();
        }
        let count = CFArrayGetCount(arr);
        let mut buf = [0u8; 256];
        for i in 0..count {
            let item = CFArrayGetValueAtIndex(arr, i);
            if item.is_null() {
                continue;
            }
            if CFStringGetCString(
                item,
                buf.as_mut_ptr() as *mut c_char,
                buf.len() as isize,
                K_CF_STRING_ENCODING_UTF8,
            ) {
                if let Ok(name) = CStr::from_ptr(buf.as_ptr() as *const c_char).to_str() {
                    let trimmed = name.trim();
                    if !trimmed.is_empty() && !trimmed.starts_with('.') {
                        set.insert(trimmed.to_string());
                    }
                }
            }
        }
        CFRelease(arr);
    }
    set.into_iter().collect()
}

#[cfg(target_os = "linux")]
fn collect_system_fonts() -> Vec<String> {
    use std::collections::BTreeSet;
    let Ok(out) = std::process::Command::new("fc-list")
        .args([":", "family"])
        .output()
    else {
        return Vec::new();
    };
    let mut set = BTreeSet::new();
    for line in String::from_utf8_lossy(&out.stdout).lines() {
        for part in line.split(',') {
            let t = part.trim();
            if !t.is_empty() {
                set.insert(t.to_string());
            }
        }
    }
    set.into_iter().collect()
}

#[cfg(any(target_os = "windows", test))]
fn parse_windows_reg_fonts(raw: &str) -> Vec<String> {
    use std::collections::BTreeSet;
    const STYLE_SUFFIXES: &[&str] = &[
        "regular",
        "bold",
        "italic",
        "oblique",
        "light",
        "medium",
        "semibold",
        "semilight",
        "demibold",
        "extrabold",
        "extralight",
        "ultralight",
        "black",
        "heavy",
        "thin",
        "condensed",
        "narrow",
        "normal",
    ];
    let mut set = BTreeSet::new();
    for line in raw.lines() {
        let Some((left, _)) = line.split_once("REG_SZ") else {
            continue;
        };
        let mut entry = left.trim();
        if entry.is_empty() {
            continue;
        }
        // Strip trailing "(TrueType)", "(OpenType)", "(All res)", etc.
        if let Some(paren_idx) = entry.rfind('(') {
            if entry.ends_with(')') {
                entry = entry[..paren_idx].trim();
            }
        }
        for part in entry.split('&') {
            let mut words: Vec<&str> = part.split_whitespace().collect();
            while words.len() > 1 {
                let last = words.last().unwrap().to_ascii_lowercase();
                if STYLE_SUFFIXES.contains(&last.as_str()) {
                    words.pop();
                } else {
                    break;
                }
            }
            let family = words.join(" ");
            if !family.is_empty() && !family.starts_with('@') {
                set.insert(family);
            }
        }
    }
    set.into_iter().collect()
}

#[cfg(target_os = "windows")]
fn collect_system_fonts() -> Vec<String> {
    use std::collections::BTreeSet;
    use std::os::windows::process::CommandExt;
    const CREATE_NO_WINDOW: u32 = 0x0800_0000;

    let mut set = BTreeSet::new();
    for key in [
        r"HKLM\SOFTWARE\Microsoft\Windows NT\CurrentVersion\Fonts",
        r"HKCU\SOFTWARE\Microsoft\Windows NT\CurrentVersion\Fonts",
    ] {
        if let Ok(out) = std::process::Command::new("reg")
            .args(["query", key])
            .creation_flags(CREATE_NO_WINDOW)
            .output()
        {
            if out.status.success() {
                let raw = String::from_utf8_lossy(&out.stdout);
                for f in parse_windows_reg_fonts(&raw) {
                    set.insert(f);
                }
            }
        }
    }
    if set.is_empty() {
        return vec![
            "Maple Mono NF CN",
            "JetBrains Mono",
            "Cascadia Code",
            "Microsoft YaHei UI",
            "Segoe UI",
            "Georgia",
            "Consolas",
        ]
        .into_iter()
        .map(String::from)
        .collect();
    }
    set.into_iter().collect()
}

#[cfg(not(any(target_os = "macos", target_os = "linux", target_os = "windows")))]
fn collect_system_fonts() -> Vec<String> {
    vec![
        "Maple Mono NF CN",
        "JetBrains Mono",
        "Cascadia Code",
        "Microsoft YaHei UI",
        "Segoe UI",
        "Georgia",
        "Consolas",
    ]
    .into_iter()
    .map(String::from)
    .collect()
}

fn current_base_dir(state: &DesktopState) -> PathBuf {
    let fallback = state
        .root_dir
        .lock()
        .ok()
        .map(|g| g.clone())
        .unwrap_or_else(|| PathBuf::from("."));
    state
        .current
        .lock()
        .ok()
        .map(|g| match &*g {
            DocSource::File(p) => p.parent().map(Path::to_path_buf).unwrap_or(fallback.clone()),
            DocSource::Virtual { base_dir, .. } => base_dir.clone(),
        })
        .unwrap_or(fallback)
}

fn resolve_doc_path(base_dir: &Path, req_path: &str) -> PathBuf {
    let cleaned = req_path.replace('\\', "/");
    let p = Path::new(&cleaned);
    let joined = if p.is_absolute() {
        p.to_path_buf()
    } else {
        base_dir.join(p)
    };
    normalize_path(&joined)
}

fn is_within_allowed_scope(root_dir: &Path, base_dir: &Path, target: &Path) -> bool {
    let target_norm = normalize_path(target);
    let root_norm = normalize_path(root_dir);
    let base_norm = normalize_path(base_dir);
    if target_norm.starts_with(&root_norm) || target_norm.starts_with(&base_norm) {
        return true;
    }
    for anchor in [&root_norm, &base_norm] {
        if let Some(p1) = anchor.parent() {
            if p1.parent().is_some() && target_norm.starts_with(p1) {
                return true;
            }
            if let Some(p2) = p1.parent() {
                if p2.parent().is_some() && target_norm.starts_with(p2) {
                    return true;
                }
            }
        }
    }
    false
}

fn normalize_path(path: &Path) -> PathBuf {
    let mut out = PathBuf::new();
    for comp in path.components() {
        match comp {
            Component::CurDir => {}
            Component::ParentDir => {
                out.pop();
            }
            other => out.push(other.as_os_str()),
        }
    }
    out
}

fn resolve_write_target(path: &Path) -> PathBuf {
    if let Ok(meta) = std::fs::symlink_metadata(path) {
        if meta.file_type().is_symlink() {
            if let Ok(real) = std::fs::canonicalize(path) {
                return real;
            }
            if let Ok(link) = std::fs::read_link(path) {
                return if link.is_absolute() {
                    normalize_path(&link)
                } else {
                    normalize_path(&path.parent().unwrap_or_else(|| Path::new(".")).join(link))
                };
            }
        }
    }
    path.to_path_buf()
}

async fn atomic_write(path: &Path, bytes: &[u8]) -> std::io::Result<()> {
    let real_target = resolve_write_target(path);
    if let Some(parent) = real_target.parent() {
        if !parent.exists() {
            tokio::fs::create_dir_all(parent).await?;
        }
    }
    let nanos = SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map(|d| d.as_nanos())
        .unwrap_or(0);
    let tmp_name = format!(".submarine.{}.{nanos}.tmp", std::process::id());
    let tmp_path = real_target
        .parent()
        .unwrap_or_else(|| Path::new("."))
        .join(tmp_name);

    if let Err(err) = tokio::fs::write(&tmp_path, bytes).await {
        let _ = tokio::fs::remove_file(&tmp_path).await;
        return Err(err);
    }
    if let Err(err) = tokio::fs::rename(&tmp_path, &real_target).await {
        let _ = tokio::fs::remove_file(&tmp_path).await;
        tokio::fs::write(&real_target, bytes).await.map_err(|_| err)?;
    }
    Ok(())
}

fn collect_markdown_files(
    root: &Path,
    dir: &Path,
    depth: usize,
    max_depth: usize,
    limit: usize,
    visited: &mut HashSet<PathBuf>,
    out: &mut Vec<DocListEntry>,
) {
    if depth > max_depth || out.len() >= limit {
        return;
    }
    let Ok(canonical) = std::fs::canonicalize(dir) else {
        return;
    };
    if !visited.insert(canonical) {
        return;
    }
    let Ok(entries) = std::fs::read_dir(dir) else {
        return;
    };
    for entry in entries.flatten() {
        if out.len() >= limit {
            break;
        }
        let path = entry.path();
        let name = entry.file_name().to_string_lossy().into_owned();
        if name.starts_with('.')
            || matches!(
                name.as_str(),
                "node_modules"
                    | "target"
                    | "dist"
                    | "build"
                    | "__pycache__"
                    | "Library"
                    | "Pictures"
                    | "Movies"
                    | "Music"
                    | "Applications"
                    | "AppData"
                    | "$RECYCLE.BIN"
                    | "System Volume Information"
            )
        {
            continue;
        }
        if path.is_dir() {
            collect_markdown_files(root, &path, depth + 1, max_depth, limit, visited, out);
        } else if is_markdown_file(&path) {
            let rel = path
                .strip_prefix(root)
                .unwrap_or(&path)
                .to_string_lossy()
                .replace('\\', "/");
            out.push(DocListEntry {
                path: path.to_string_lossy().into_owned(),
                rel_path: rel,
                name,
            });
        }
    }
}

fn is_markdown_file(path: &Path) -> bool {
    path.extension()
        .and_then(|e| e.to_str())
        .is_some_and(|ext| matches!(ext.to_ascii_lowercase().as_str(), "md" | "markdown" | "mdx"))
}

fn find_first_markdown(dir: &Path) -> Option<PathBuf> {
    for preferred in ["README.md", "readme.md", "index.md", "INDEX.md"] {
        let p = dir.join(preferred);
        if p.is_file() {
            return Some(p);
        }
    }
    let mut candidates: Vec<PathBuf> = std::fs::read_dir(dir)
        .ok()?
        .flatten()
        .map(|e| e.path())
        .filter(|p| p.is_file() && is_markdown_file(p))
        .collect();
    candidates.sort();
    if let Some(first) = candidates.into_iter().next() {
        return Some(first);
    }
    if is_broad_system_dir(&normalize_path(dir)) {
        return None;
    }
    let mut nested = Vec::new();
    let mut visited = HashSet::new();
    collect_markdown_files(dir, dir, 0, 2, 32, &mut visited, &mut nested);
    nested.sort_by(|a, b| a.rel_path.cmp(&b.rel_path));
    nested.into_iter().next().map(|entry| PathBuf::from(entry.path))
}

fn parse_cli_args<I: IntoIterator<Item = String>>(
    args: I,
) -> (Option<String>, String, Option<String>, Option<bool>) {
    let mut target: Option<String> = None;
    let mut initial_mode = "preview".to_string();
    let mut initial_theme: Option<String> = None;
    let mut initial_glass: Option<bool> = None;

    let mut it = args.into_iter();
    while let Some(arg) = it.next() {
        if arg.starts_with("-psn_") {
            continue;
        }
        match arg.as_str() {
            "-e" | "--edit" => initial_mode = "edit".to_string(),
            "-s" | "--split" => initial_mode = "split".to_string(),
            "--theme" => {
                initial_theme = it.next();
            }
            "--glass" => {
                initial_glass = Some(true);
            }
            "--no-glass" => {
                initial_glass = Some(false);
            }
            other if !other.starts_with('-') => {
                if target.is_none() {
                    target = Some(other.to_string());
                }
            }
            _ => {}
        }
    }
    (target, initial_mode, initial_theme, initial_glass)
}

fn initial_source_from_args() -> (DocSource, PathBuf, String, Option<String>, Option<bool>) {
    let cwd = std::env::current_dir().unwrap_or_else(|_| PathBuf::from("."));
    let (target, initial_mode, initial_theme, initial_glass) =
        parse_cli_args(std::env::args().skip(1));

    if let Some(raw_target) = target {
        let abs = resolve_doc_path(&cwd, &raw_target);
        if abs.is_dir() {
            if let Some(found) = find_first_markdown(&abs) {
                return (
                    DocSource::File(found),
                    abs,
                    initial_mode,
                    initial_theme,
                    initial_glass,
                );
            }
            return (
                DocSource::Virtual {
                    name: "潜水艇指南.md".to_string(),
                    base_dir: abs.clone(),
                    content: WELCOME_DOC.to_string(),
                    readonly: true,
                },
                abs,
                initial_mode,
                initial_theme,
                initial_glass,
            );
        }
        let root = abs
            .parent()
            .map(Path::to_path_buf)
            .unwrap_or_else(|| cwd.clone());
        return (
            DocSource::File(abs),
            root,
            initial_mode,
            initial_theme,
            initial_glass,
        );
    }

    (
        DocSource::Virtual {
            name: "潜水艇指南.md".to_string(),
            base_dir: PathBuf::new(),
            content: WELCOME_DOC.to_string(),
            readonly: true,
        },
        PathBuf::new(),
        initial_mode,
        initial_theme,
        initial_glass,
    )
}

fn query_param(query: &str, key: &str) -> Option<String> {
    for pair in query.split('&') {
        if let Some((k, v)) = pair.split_once('=') {
            if k == key {
                return Some(percent_decode(v));
            }
        }
    }
    None
}

fn mime_for_path(path: &Path) -> &'static str {
    let ext = path
        .extension()
        .and_then(|e| e.to_str())
        .unwrap_or("")
        .to_ascii_lowercase();
    match ext.as_str() {
        "svg" => "image/svg+xml",
        "png" => "image/png",
        "jpg" | "jpeg" => "image/jpeg",
        "gif" => "image/gif",
        "webp" => "image/webp",
        "avif" => "image/avif",
        "ico" => "image/x-icon",
        "pdf" => "application/pdf",
        "mp4" => "video/mp4",
        "webm" => "video/webm",
        "woff" => "font/woff",
        "woff2" => "font/woff2",
        "ttf" => "font/ttf",
        "otf" => "font/otf",
        _ => "application/octet-stream",
    }
}

fn build_app_menu(app: &AppHandle) -> tauri::Result<tauri::menu::Menu<tauri::Wry>> {
    let open_item = MenuItemBuilder::with_id("open_file", "添加文件…")
        .accelerator("CmdOrCtrl+O")
        .build(app)?;

    let open_folder_item = MenuItemBuilder::with_id("open_folder", "添加文件夹…")
        .accelerator("CmdOrCtrl+Alt+O")
        .build(app)?;

    let settings_item = MenuItemBuilder::with_id("open_settings", "偏好设置…")
        .accelerator("CmdOrCtrl+,")
        .build(app)?;

    let check_update_item = MenuItemBuilder::with_id("check_update", "检查更新…").build(app)?;

    let file_menu = SubmenuBuilder::new(app, "文件")
        .item(&open_item)
        .item(&open_folder_item)
        .separator()
        .item(&PredefinedMenuItem::close_window(app, Some("关闭窗口"))?)
        .build()?;

    let edit_menu = SubmenuBuilder::new(app, "编辑")
        .item(&PredefinedMenuItem::undo(app, None)?)
        .item(&PredefinedMenuItem::redo(app, None)?)
        .separator()
        .item(&PredefinedMenuItem::cut(app, None)?)
        .item(&PredefinedMenuItem::copy(app, None)?)
        .item(&PredefinedMenuItem::paste(app, None)?)
        .item(&PredefinedMenuItem::select_all(app, None)?)
        .build()?;

    let window_menu = SubmenuBuilder::new(app, "窗口")
        .item(&PredefinedMenuItem::minimize(app, None)?)
        .item(&PredefinedMenuItem::maximize(app, None)?)
        .item(&PredefinedMenuItem::fullscreen(app, None)?)
        .build()?;

    let mut builder = MenuBuilder::new(app);
    #[cfg(target_os = "macos")]
    {
        let app_menu = SubmenuBuilder::new(app, "Submarine")
            .item(&PredefinedMenuItem::about(app, Some("关于潜水艇"), None)?)
            .item(&check_update_item)
            .separator()
            .item(&settings_item)
            .separator()
            .item(&PredefinedMenuItem::hide(app, None)?)
            .item(&PredefinedMenuItem::hide_others(app, None)?)
            .item(&PredefinedMenuItem::show_all(app, None)?)
            .separator()
            .item(&PredefinedMenuItem::quit(app, Some("退出潜水艇"))?)
            .build()?;
        builder = builder.item(&app_menu);
    }

    #[cfg(not(target_os = "macos"))]
    let file_menu = SubmenuBuilder::new(app, "文件")
        .item(&open_item)
        .item(&open_folder_item)
        .item(&settings_item)
        .item(&check_update_item)
        .separator()
        .item(&PredefinedMenuItem::close_window(app, Some("关闭窗口"))?)
        .build()?;

    builder
        .item(&file_menu)
        .item(&edit_menu)
        .item(&window_menu)
        .build()
}

pub fn run() {
    let (initial_source, root_dir, initial_mode, initial_theme, initial_glass) =
        initial_source_from_args();
    let platform = std::env::consts::OS.to_string();
    let self_write: SelfWriteRing = Arc::new(Mutex::new(VecDeque::new()));
    let mut initial_opened = HashSet::new();
    if let DocSource::File(ref p) = initial_source {
        initial_opened.insert(normalize_path(p));
    }

    let builder = tauri::Builder::default();
    #[cfg(any(target_os = "windows", target_os = "linux"))]
    let builder = builder.plugin(tauri_plugin_single_instance::init(|app, args, cwd| {
        let (target_arg, _, _, _) = parse_cli_args(args.into_iter().skip(1));
        if let Some(raw_target) = target_arg {
            let base = if cwd.is_empty() {
                PathBuf::from(".")
            } else {
                PathBuf::from(&cwd)
            };
            let resolved = resolve_doc_path(&base, &raw_target);
            let final_path = if resolved.is_dir() {
                find_first_markdown(&resolved).unwrap_or(resolved)
            } else {
                resolved
            };
            let _ = app.emit("open_doc", final_path.to_string_lossy().into_owned());
        }
        if let Some(win) = app.get_webview_window("main") {
            let _ = win.unminimize();
            let _ = win.show();
            let _ = win.set_focus();
        }
    }));

    let app = builder
        .manage(DesktopState {
            root_dir: Mutex::new(root_dir),
            current: Mutex::new(initial_source),
            opened_files: Mutex::new(initial_opened),
            watcher: Mutex::new(None),
            self_write,
            save_lock: tokio::sync::Mutex::new(()),
            frontend_ready: AtomicBool::new(false),
            config: AppConfig {
                initial_mode,
                initial_theme,
                initial_glass,
                version: VERSION.to_string(),
                platform,
            },
        })
        .plugin(tauri_plugin_dialog::init())
        .register_asynchronous_uri_scheme_protocol("subasset", |ctx, request, responder| {
            let Some(state) = ctx.app_handle().try_state::<DesktopState>() else {
                responder.respond(
                    HttpResponse::builder()
                        .status(StatusCode::SERVICE_UNAVAILABLE)
                        .body(Vec::new())
                        .unwrap(),
                );
                return;
            };
            let query = request.uri().query().unwrap_or("");
            let Some(rel) = query_param(query, "p") else {
                responder.respond(
                    HttpResponse::builder()
                        .status(StatusCode::BAD_REQUEST)
                        .body(Vec::new())
                        .unwrap(),
                );
                return;
            };

            let base_dir = current_base_dir(&state);
            let root = state
                .root_dir
                .lock()
                .ok()
                .map(|g| g.clone())
                .unwrap_or_else(|| base_dir.clone());
            let target = resolve_doc_path(&base_dir, &rel);

            if !is_within_allowed_scope(&root, &base_dir, &target) {
                responder.respond(
                    HttpResponse::builder()
                        .status(StatusCode::FORBIDDEN)
                        .body(Vec::new())
                        .unwrap(),
                );
                return;
            }

            tauri::async_runtime::spawn(async move {
                let response = match tokio::fs::read(&target).await {
                    Ok(bytes) => HttpResponse::builder()
                        .status(StatusCode::OK)
                        .header(header::CONTENT_TYPE, mime_for_path(&target))
                        .header(header::CACHE_CONTROL, "no-store")
                        .header(header::ACCESS_CONTROL_ALLOW_ORIGIN, "*")
                        .body(bytes)
                        .unwrap(),
                    Err(_) => HttpResponse::builder()
                        .status(StatusCode::NOT_FOUND)
                        .body(Vec::new())
                        .unwrap(),
                };
                responder.respond(response);
            });
        })
        .setup(move |app| {
            let handle = app.handle().clone();
            if let Ok(menu) = build_app_menu(&handle) {
                let _ = app.set_menu(menu);
            }
            app.on_menu_event(|app_handle, event| match event.id().as_ref() {
                "open_file" => {
                    let _ = app_handle.emit("menu_open_file", ());
                }
                "open_folder" => {
                    let _ = app_handle.emit("menu_open_folder", ());
                }
                "open_settings" => {
                    let _ = app_handle.emit("menu_open_settings", ());
                }
                "check_update" => {
                    let _ = app_handle.emit("menu_check_update", ());
                }
                _ => {}
            });

            let state = app.state::<DesktopState>();
            let mut watcher =
                DocWatcher::new(handle.clone(), Arc::clone(&state.self_write)).ok();
            let active_file = state.current.lock().ok().and_then(|g| match &*g {
                DocSource::File(p) => Some(p.clone()),
                DocSource::Virtual { .. } => None,
            });
            if let (Some(w), Some(path)) = (watcher.as_mut(), active_file.as_ref()) {
                w.watch_file(Some(path));
            }
            if let Ok(mut w_slot) = state.watcher.lock() {
                *w_slot = watcher;
            }
            if let Some(win) = app.get_webview_window("main") {
                let _ = win.show();
                let _ = win.set_focus();
            }
            Ok(())
        })
        .invoke_handler(tauri::generate_handler![
            read_doc,
            render_preview,
            save_doc,
            list_docs,
            search_docs,
            pick_doc_file,
            pick_doc_folder,
            create_doc_file,
            save_pasted_image,
            import_image_file,
            reveal_in_folder,
            inspect_path,
            list_system_fonts,
            check_update,
            install_update,
            open_external_url,
            set_window_glass
        ])
        .build(tauri::generate_context!())
        .expect("failed to build Submarine app");

    app.run(|app_handle, event| {
        let _ = (&app_handle, &event);
        #[cfg(target_os = "macos")]
        if let RunEvent::Opened { urls } = event {
            if let Some(url) = urls.into_iter().next() {
                if let Ok(path) = url.to_file_path() {
                    let final_path = if path.is_dir() {
                        find_first_markdown(&path).unwrap_or(path)
                    } else {
                        path
                    };
                    // Only mutate shared state directly on cold start (before frontend calls read_doc);
                    // when already running, emit `open_doc` so the frontend flushes unsaved edits first.
                    if let Some(state) = app_handle.try_state::<DesktopState>() {
                        if !state.frontend_ready.load(Ordering::Acquire) {
                            if let Some(parent) = final_path.parent() {
                                if let Ok(mut root) = state.root_dir.lock() {
                                    *root = parent.to_path_buf();
                                }
                            }
                            if let Ok(mut cur) = state.current.lock() {
                                *cur = DocSource::File(final_path.clone());
                            }
                            if let Ok(mut opened) = state.opened_files.lock() {
                                opened.insert(normalize_path(&final_path));
                            }
                            if let Ok(mut w) = state.watcher.lock() {
                                if let Some(watcher) = w.as_mut() {
                                    watcher.watch_file(Some(&final_path));
                                }
                            }
                        }
                    }
                    let path_str = final_path.to_string_lossy().into_owned();
                    let _ = app_handle.emit("open_doc", path_str);
                    if let Some(win) = app_handle.get_webview_window("main") {
                        let _ = win.show();
                        let _ = win.set_focus();
                    }
                }
            }
        }
    });
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn scope_check_blocks_unrelated_system_paths() {
        let root = Path::new("/Users/demo/projects/notes");
        let base = Path::new("/Users/demo/projects/notes/sub");
        assert!(is_within_allowed_scope(
            root,
            base,
            Path::new("/Users/demo/projects/notes/sub/a.png")
        ));
        assert!(is_within_allowed_scope(
            root,
            base,
            Path::new("/Users/demo/projects/shared/logo.svg")
        ));
        assert!(!is_within_allowed_scope(
            root,
            base,
            Path::new("/etc/passwd")
        ));
    }

    #[test]
    fn broad_system_dir_guard_blocks_home_and_root() {
        assert!(is_broad_system_dir(Path::new("/")));
        if let Some(home) = std::env::var_os("HOME").map(PathBuf::from) {
            assert!(is_broad_system_dir(&home));
            assert!(is_broad_system_dir(&home.join("Library")));
            assert!(!is_broad_system_dir(&home.join("Desktop/Code/submarine")));
        }
    }

    #[test]
    fn system_fonts_discovery_works() {
        let fonts = collect_system_fonts();
        assert!(!fonts.is_empty());
    }

    #[test]
    fn windows_registry_fonts_parser_extracts_clean_families() {
        let sample = "\r\nHKEY_LOCAL_MACHINE\\SOFTWARE\\Microsoft\\Windows NT\\CurrentVersion\\Fonts\r\n\
            Maple Mono NF CN Regular (TrueType)    REG_SZ    MapleMono-NF-CN-Regular.ttf\r\n\
            Maple Mono NF CN Bold Italic (TrueType)    REG_SZ    MapleMono-NF-CN-BoldItalic.ttf\r\n\
            Microsoft YaHei & Microsoft YaHei UI (TrueType)    REG_SZ    msyh.ttc\r\n\
            Cascadia Code Regular (TrueType)    REG_SZ    CascadiaCode.ttf\r\n";
        let parsed = parse_windows_reg_fonts(sample);
        assert!(parsed.contains(&"Maple Mono NF CN".to_string()));
        assert!(parsed.contains(&"Microsoft YaHei".to_string()));
        assert!(parsed.contains(&"Microsoft YaHei UI".to_string()));
        assert!(parsed.contains(&"Cascadia Code".to_string()));
    }

    #[test]
    fn search_in_text_extracts_utf8_safe_snippets() {
        let content = "# 潜水艇航海日志\n\n这是一段包含 Submarine 声呐扫频测试的长句子，用来确认中文与英文混合检索时截断不会崩溃。\n第二行也有 submarine 匹配。\n";
        let mut hits = Vec::new();
        search_in_text("/tmp/log.md", "log.md", "notes/log.md", content, "submarine", 5, &mut hits);
        assert_eq!(hits.len(), 2);
        assert_eq!(hits[0].line, 3);
        assert_eq!(hits[0].matched, "Submarine");
        assert!(hits[0].before.contains("包含 "));
        assert!(hits[0].after.contains(" 声呐"));
        assert_eq!(hits[1].line, 4);
        assert_eq!(hits[1].matched, "submarine");
    }

    #[cfg(unix)]
    #[tokio::test]
    async fn atomic_write_preserves_symlink_and_updates_target() {
        use std::os::unix::fs::symlink;
        let dir = std::env::temp_dir().join(format!("sub-symlink-test-{}", std::process::id()));
        let _ = std::fs::remove_dir_all(&dir);
        std::fs::create_dir_all(&dir).unwrap();
        let real = dir.join("real.md");
        let link = dir.join("link.md");
        std::fs::write(&real, "old").unwrap();
        symlink(&real, &link).unwrap();

        atomic_write(&link, b"updated").await.unwrap();
        assert!(std::fs::symlink_metadata(&link).unwrap().file_type().is_symlink());
        assert_eq!(std::fs::read_to_string(&real).unwrap(), "updated");
        assert_eq!(std::fs::read_to_string(&link).unwrap(), "updated");
        let _ = std::fs::remove_dir_all(&dir);
    }

    #[tokio::test]
    async fn write_image_to_assets_validates_and_deduplicates() {
        let dir = std::env::temp_dir().join(format!("sub-assets-test-{}", std::process::id()));
        let _ = std::fs::remove_dir_all(&dir);
        std::fs::create_dir_all(&dir).unwrap();

        assert!(write_image_to_assets(&dir, b"abc", Some("bad"), "exe").await.is_err());
        assert!(write_image_to_assets(&dir, b"", Some("empty"), "png").await.is_err());

        let first = write_image_to_assets(&dir, b"\x89PNGdata1", Some("My Shot"), "png")
            .await
            .unwrap();
        assert_eq!(first, "assets/My-Shot.png");

        let second = write_image_to_assets(&dir, b"\x89PNGdata2", Some("My Shot"), "png")
            .await
            .unwrap();
        assert_eq!(second, "assets/My-Shot-1.png");
        assert_eq!(std::fs::read(dir.join(&second)).unwrap(), b"\x89PNGdata2");
        let _ = std::fs::remove_dir_all(&dir);
    }

    #[test]
    fn glass_theme_helpers_map_themes_cleanly() {
        assert_eq!(opaque_window_bg_for_theme("abyss"), tauri::window::Color(11, 18, 24, 255));
        assert_eq!(opaque_window_bg_for_theme("surface"), tauri::window::Color(247, 249, 250, 255));
        assert_eq!(opaque_window_bg_for_theme("logbook"), tauri::window::Color(249, 246, 240, 255));
        assert_eq!(opaque_window_bg_for_theme("trench"), tauri::window::Color(8, 11, 15, 255));

        assert_eq!(native_theme_for_choice("auto", "abyss"), None);
        assert_eq!(native_theme_for_choice("surface", "surface"), Some(tauri::Theme::Light));
        assert_eq!(native_theme_for_choice("logbook", "logbook"), Some(tauri::Theme::Light));
        assert_eq!(native_theme_for_choice("abyss", "abyss"), Some(tauri::Theme::Dark));
        assert_eq!(native_theme_for_choice("trench", "trench"), Some(tauri::Theme::Dark));

        #[cfg(target_os = "macos")]
        {
            let cfg = build_glass_effects("abyss", false).expect("macos regular glass");
            assert_eq!(cfg.effects.len(), 2);
            assert!(!cfg.interactive);
            assert!(cfg.radius.is_none());
            assert!(cfg.color.is_none());
            let warm = build_glass_effects("logbook", false).expect("macos warm glass");
            assert!(warm.color.is_some());
            let clear = build_glass_effects("logbook", true).expect("macos clear glass");
            assert_eq!(clear.effects[0], tauri::window::Effect::LiquidGlassClear);
            assert!(clear.color.is_none());
        }
    }
}
