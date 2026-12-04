---
title: 潜水艇 · Submarine
tags: [Rust, Tauri, Markdown, Vim, Cross-Platform]
license: MIT
---

# 潜水艇 · Submarine

极简、原生、高性能的跨平台 Markdown 阅读与编辑器 —— **潜水沉浸阅读，上浮精准打击**。

> [!TIP] 设计哲学 · 少就是多
> Rust + Tauri v2 原生单应用（macOS `.app` 仅约 **8.2 MiB**），后端承载 `comrak` AST 渲染、父目录监听、异步本地资源协议与跨文件全文检索引擎；前端零 UI 框架（原生 TypeScript + 原生 CSS），所有重型能力（Shiki / KaTeX / Mermaid / CodeMirror 6 + Vim）按需懒加载。

## 安装与更新

### macOS 一键安装（Apple Silicon / Intel）

从 [GitHub Releases](https://github.com/MOHY-Li/submarine/releases) 下载最新正式版并自动完成 SHA-256 校验，安装 `/Applications/Submarine.app` 与终端命令 `sub`：

```bash
curl -fsSL https://raw.githubusercontent.com/MOHY-Li/submarine/main/scripts/install.sh | bash
```

### Windows 安装（Windows 10 / 11 · x64）

- **直接下载安装包（推荐）**：前往 [GitHub Releases](https://github.com/MOHY-Li/submarine/releases/latest) 下载 `Submarine-v*-windows-x64.exe`（约 **4.1 MiB**，简体中文 NSIS 安装程序，免管理员权限，自动关联 `.md` / `.markdown` / `.mdx` 文件）。
- **PowerShell 一键安装（含终端 `sub` 命令）**：

```powershell
irm https://raw.githubusercontent.com/MOHY-Li/submarine/main/scripts/install.ps1 | iex
```

### 检查与一键更新

- **自动感知 + 桌面直达更新**：启动后自动在后台检测新版本，发现更新时直接在窗口右上角浮出更新卡片（并在顶栏右侧显示 `↑ vX.Y.Z` 胶囊），无需打开设置即可一键完成 SHA-256 校验、原子替换并自动重启续潜。
- **随时手动检查**：直接点击顶部菜单栏 `Submarine → 检查更新…` 或按 `⌘K` 输入「检查更新」，原地静默提示或直接弹出更新卡片（不强制打开设置）。
- **终端更新**：

```bash
sub --version          # 查看当前版本
sub update --check     # 仅检查新版本
sub update             # 一键校验并更新到最新 Release
```

### 从源码构建与发版

```bash
# 1. 安装前端依赖（首次）
cd ui && npm install && cd ..

# 2. 运行测试与类型检查
make test

# 3. 构建原生桌面应用（macOS .app / Windows .exe / Linux AppImage）
make app

# 4. macOS 一键入坞安装到 /Applications 并配置终端 sub 命令
make install

# 5. 终端随时潜入任意文档或目录
sub README.md
sub -s ./notes.md        # 潜望分屏模式
sub -e ./notes.md        # 上浮编辑模式

# 6. 发布新版本（同步三处版本号 → 跑测试 → 打 Tag 推送触发 GitHub Actions 全平台发版）
make release V=0.2.1
# 或仅同步版本号（不提交、不打 Tag）：make bump V=0.2.1
# 或在本地构建当前版本 macOS 包并直接上传 Release：make release-local
```

## 核心特性

### 航行三态与精准打击
- **潜水（`p` / `⌘1`）**：沉浸式阅读。顶部 2px 声呐进度线与右下角悬浮潜深计（`00m`–`100m`）静默随行；支持一键点击潜深计浮回水面，阅读态可直接勾选 `- [ ]`/`- [x]` 待办自动落盘。
- **潜望（`s` / `⌘2` / `⌘E`）**：左右可调分屏精准打击，支持**双向平滑同步滚动**。悬停任意段落左侧点击准星 `⌖`、双击段落、或按 `⌘K` 输入 `:行号`，瞬间锁定对应源码行并同步声呐光标追踪轨。
- **上浮（`e` / `⌘3`）**：全屏专注写作。停笔 600ms 及切窗/失焦自动原子落盘（保留软链接不断裂），支持 `⌘V` 粘贴截图或拖入图片自动写入 `./assets/` 并插图，按 `Alt + V` 随时热切换原生级 **Vim 模式**（支持 `:w` / `:q` / `:wq` / `:sp`）。

### 潜水艇专属能力
- **声呐扫频 · 跨文件全文搜索（`⌘⇧F`）**：Rust 原生毫秒级扫描已添加文件夹、文件与当前目录内所有 `.md` 文档，实时高亮上下文片段，回车或点击直达目标文件与精准行号。
- **探照灯深潜模式（`z` / `Alt + Z`）**：柔和退暗非当前段落与代码行，只点亮视线或光标所在块，阅读与写作双向聚焦。
- **航海坐标续潜**：自动记忆上次打开的文档与每篇文档的潜深进度（LRU 持久化），重启或切回长文自动恢复上次阅读位置。
- **分层侧栏导航**：左上「**大纲 ⇄ 索引**」弹簧滑动切换（自动提取当前文档的待办、Mermaid 图表、图片、表格与代码块，支持点击与滚动双向高亮）；左下「**文件**」区固定贴底，点 `+` 可添加文件或文件夹并支持拖放。

### 排印、主题与富内容
- **五档潜艇主题**：`Auto 自动昼夜`（实时跟随系统深浅色）、`Abyss 深海`、`Surface 海面`、`Logbook 航海日志`、`Trench 海沟极夜`。
- **完整字体体系**：内置无衬线 / 衬线 / 楷体 / `Maple Mono` / 等宽预设，并原生枚举本机全部已安装字体（正文与代码/编辑器独立选择，支持编程连字开关）。
- **富内容按需增强**：Shiki 细粒度语法高亮、KaTeX 数学公式、Mermaid 图表（点击进入可缩放拖拽灯箱）、GitHub/Obsidian Callout、YAML Frontmatter 元信息条与图片灯箱。

## 架构与数据流

```mermaid
flowchart LR
    A["本地 .md / 文件夹 / sub CLI"] --> B["Rust comrak 单遍 AST"]
    B --> C{"三档弹簧拨杆"}
    C -->|"潜水 p"| D["出版级排印 + 大纲/索引"]
    C -->|"潜望 ⌘E"| E["CodeMirror 6 + Vim"]
    E -->|"自适应防抖"| B
    E -->|"650ms 自动落盘"| F["同目录原子写入"]
    F --> A
```

```mermaid
sequenceDiagram
    participant E as 外部编辑器
    participant W as Rust notify 父目录监听
    participant S as Submarine 原生窗口
    E->>W: 原子替换保存
    W->>W: 85ms 防抖 + comrak 解析 + 索引提取
    W-->>S: Tauri 原生事件推送 HTML + TOC + Index
    S->>S: morphdom 局部更新（零闪烁保滚动）
```

## 性能实测（Apple Silicon · macOS WKWebView）

- **Rust 解析吞吐**：1 MB（16,155 行）长文约 **20 ms**（`~48 MB/s`，严格线性无衰减）；100 张表格（24,000 单元格）约 **12.4 ms**（`0.12 ms/表`）；300 张图片约 **0.78 ms**（全部自动注入 `loading="lazy" decoding="async"` + 异步 `subasset://` 协议）。
- **WKWebView 渲染与滚动**：600 KB 长文、24,000 单元格多表格、200 张本地 PNG 图集实测连续滚动均保持 **60fps 满帧（`16.7 ms` 均帧耗）**。

## 数学公式（KaTeX）

支持行内公式如 $e^{i\pi} + 1 = 0$，以及独立公式块：

$$
\mathcal{L}(\theta) = -\frac{1}{N}\sum_{i=1}^{N} \log p_\theta(y_i \mid x_i)
$$

## 常用快捷键

| 快捷键 | 作用域 | 说明 |
|---|---|---|
| `⌘/Ctrl + ,` | 全局 | 打开偏好设置 |
| `⌘/Ctrl + O` / `⌘/Ctrl + ⌥ + O` | 全局 | 添加本地文件 / 添加本地文件夹 |
| `⌘/Ctrl + K` | 全局 | 潜望雷达命令面板（支持 `:行号` 精准上浮直达） |
| `⌘/Ctrl + ⇧ + F` | 全局 | 声呐扫频 · 跨文件全文搜索 |
| `⌘/Ctrl + \` | 全局 | 展开 / 收起左侧侧栏 |
| `⌘/Ctrl + ⇧ + O` / `I` / `E` | 全局 | 切换「大纲」 / 「索引」 / 折展「文件」区 |
| `⌘/Ctrl + E` | 全局 | `潜水 ⇄ 潜望` 单手瞬切 |
| `⌘/Ctrl + [` / `]` | 全局 | 逐档下潜 / 上浮（`潜水 ↔ 潜望 ↔ 上浮`） |
| `⌘/Ctrl + 1 / 2 / 3` | 全局 | 直达潜水 / 潜望 / 上浮 |
| `Alt + V` / `Alt + T` / `Alt + Z` | 全局 | 开关 Vim / 切换主题 / 开关探照灯深潜 |
| `p` / `s` / `e` / `z` | 潜水 | 切潜水 / 潜望 / 上浮 / 探照灯深潜 |
| `j` `k` `d` `u` `gg` `G`、`[` `]` | 潜水 | 类 Vim 潜读滚动与章节跳转 |
| `/` 或 `⌘/Ctrl + F` | 潜水 | 页内高亮搜索（`n` / `N` 上下跳转） |
| 双击段落 / 点击左侧 `⌖` | 潜水 | 瞬间上浮至潜望分屏并精准锁定对应源码行 |

## 版本里程碑

- [ ] Rust `comrak` 原生渲染 + Tauri v2 跨平台桌面壳
- [x] 潜水 / 潜望 / 上浮三态弹簧拨杆与精准打击编辑
- [x] 左上「大纲 ⇄ 索引」滑动切换 + 左下固定文件库
- [x] 声呐跨文件全文搜索、探照灯深潜与航海坐标续潜
- [x] macOS `/Applications` 入坞安装与终端 `sub` CLI
- [x] 语义化版本管理、应用内/CLI 一键安全自更新与 GitHub Actions 自动发版

## 开源协议 / License

本项目基于 **[MIT License](./LICENSE)** 开源，欢迎自由使用、修改与分发。

Copyright © 2026 MOHY-Li.
