<div align="center">

<img src="./docs/assets/submarine-logo.svg" alt="Submarine Logo" width="88" height="88" />

# 潜水艇 · Submarine

**潜水沉浸阅读，上浮精准打击**

极简、原生、高性能的跨平台本地 Markdown 阅读与编辑器

<p>
  <a href="https://github.com/MOHY-Li/submarine/releases/latest">
    <img src="https://img.shields.io/github/v/release/MOHY-Li/submarine?style=flat-square&label=Release&color=0ea5e9" alt="Latest Release" />
  </a>
  <a href="./LICENSE">
    <img src="https://img.shields.io/badge/License-MIT-22c55e?style=flat-square" alt="MIT License" />
  </a>
  <img src="https://img.shields.io/badge/macOS-8.3%20MiB-1e293b?style=flat-square&logo=apple&logoColor=white" alt="macOS 8.3 MiB" />
  <img src="https://img.shields.io/badge/Windows-4.1%20MiB-1e293b?style=flat-square&logo=windows&logoColor=38bdf8" alt="Windows 4.1 MiB" />
  <img src="https://img.shields.io/badge/Rust%20%2B%20Tauri%20v2-60fps-f97316?style=flat-square&logo=rust&logoColor=white" alt="Rust + Tauri v2" />
</p>

<p>
  <a href="#-安装与更新">一键安装</a> ·
  <a href="#-界面预览">界面预览</a> ·
  <a href="#-为什么是潜水艇">设计理念</a> ·
  <a href="#-核心亮点">核心亮点</a> ·
  <a href="#-性能实测">性能实测</a> ·
  <a href="#-高频快捷键">快捷键</a> ·
  <a href="#-架构与数据流">架构设计</a> ·
  <a href="./CHANGELOG.md">更新日志</a>
</p>

<br />

<img src="./docs/assets/preview-abyss.png" alt="潜水艇 Abyss 深海沉浸阅读界面" width="100%" />

<sub>Abyss 深海主题 · 潜水沉浸阅读 · 左侧「大纲 ⇄ 索引」与贴底向上展开「文件」栏 · 右下角潜深计与航行三态拨杆</sub>

</div>

---

## 🧭 为什么是潜水艇

市面上大多数 Markdown 工具往往走向两极：重型知识库体积动辄数百 MB、强绑定私有库与同步；通用代码 IDE 虽然能改源码，但阅读长文排印粗糙、界面噪音多。

**潜水艇** 专注中间那块最干净的场景——**「以读为主、随时精准落刀」**：

| 维度 | 潜水艇 · Submarine | 传统 Electron 编辑器 | 通用代码 IDE |
| :--- | :--- | :--- | :--- |
| **安装包体量** | **Windows 4.1 MiB / macOS 8.3 MiB** | 150 – 350 MiB | 300+ MiB |
| **引擎与渲染** | Rust `comrak` 单遍 AST + 零 UI 框架原生 TS/CSS | Chromium + React/Vue 运行时 | Electron + 扩展宿主 |
| **长文性能** | 1 MB 解析 **~19.8 ms**，万级表格稳 **60 fps** | 随插件与文档长度衰减 | 预览刷新常卡顿或跳滚动 |
| **文件侵入性** | **零侵入**（不建库、不写隐藏目录、保护软链接） | 常生成私有配置目录 | 依赖工作区配置 |
| **读改体验** | 沉浸潜读，双击或点 `⌖` 瞬切分屏并双向同步滚动 | 偏向纯写作或所见即所得 | 阅读质感弱、界面干扰多 |

---

## 🖼️ 界面预览

<table>
  <tr>
    <td width="50%" valign="top">
      <img src="./docs/assets/preview-abyss.png" alt="潜水模式 · 沉浸阅读" />
      <p align="center"><b>潜水模式 · 沉浸阅读</b><br/><sub>出版级排印、Shiki 语法高亮、航海坐标自动续潜、准星 <code>⌖</code> 随行</sub></p>
    </td>
    <td width="50%" valign="top">
      <img src="./docs/assets/preview-split.png" alt="潜望模式 · 双向同步分屏" />
      <p align="center"><b>潜望模式 · 双向同步分屏</b><br/><sub>CodeMirror 6 + Vim、<code>data-line</code> 双向平滑同步滚动、停笔自动落盘</sub></p>
    </td>
  </tr>
</table>

---

## ✨ 核心亮点

### 1. 航行三态与精准打击
- **潜水（`p` / `⌘1`）**：沉浸式阅读。顶部 2px 声呐进度线与右下角悬浮潜深计（`00m`–`100m`）静默随行，点击潜深计平滑浮回水面；阅读态可直接点击勾选 `- [ ]` / `- [x]` 待办并同步写回磁盘。
- **潜望（`s` / `⌘2` / `⌘E`）**：左右可调分屏精准打击，支持基于 `data-line` 锚点的 **双向平滑同步滚动**（编辑侧与预览侧任意滚动均精准跟随且互锁防抖）。悬停段落点击左侧准星 `⌖`、双击段落、或 `⌘K` 输入 `:行号`，瞬间锁定对应源码行。
- **上浮（`e` / `⌘3`）**：全屏专注写作。无保存按钮，停笔 `600ms` 及切窗/失焦静默原子落盘（保留软链接不断裂，并对中文 IME 做防闪烁隔离）；随时按 `Alt + V` 热切换原生级 **Vim 模式**（支持 `:w` / `:q` / `:wq` / `:sp`）。

### 2. 潜水艇专属能力
- **声呐扫频 · 跨文件全文搜索（`⌘⇧F`）**：Rust 原生毫秒级扫描已添加文件夹、文件与当前目录内全部 `.md` 文档，高亮上下文片段，一键直达目标文件与精确行号。
- **探照灯深潜模式（`z` / `Alt + Z`）**：柔和退暗非当前段落与代码行，只点亮视线或光标所在块，阅读与写作双向聚焦。
- **航海坐标续潜**：自动记忆上次打开文档与每篇长文的潜深进度（LRU 持久化），重启或切回长文自动续潜到上次阅读位置。
- **分层侧栏导航**：左上「**大纲 ⇄ 索引**」弹簧滑动切换（自动提取文内待办、Mermaid 图表、图片、表格与代码块，点击与滚动双向高亮）；左下「**文件**」与打开的文件夹固定贴底向上展开，开合原地不追鼠标。

### 3. 无摩擦的本地工作流闭环
- **截图 / 拖图即插**：编辑或分屏态按 `⌘V` 粘贴剪贴板截图，或直接把图片拖进窗口，自动校验并原子写入当前文档同目录 `./assets/`（重名自动去重；已在同目录则直接相对引用），随即插入 Markdown 图片并实时渲染。
- **轻量文件操作**：`+` 菜单与 `⌘N` 一键新建 Markdown 文档；`⌘K` 支持在访达 / 资源管理器中定位当前文件与复制路径；坚持不做破坏性文件删除/移动。
- **外部编辑无闪烁热同步**：Rust `notify` 父目录监听 + 8 条环形自写去重缓存 + `morphdom` 局部更新，配合外部编辑器或 AI Agent 写文档时无闪烁实时刷新并保持当前滚动位置。
- **排印与富内容按需增强**：五档潜艇主题（`Auto` 跟随系统昼夜 / `Abyss` / `Surface` / `Logbook` / `Trench`）、原生枚举本机全部系统字体与编程连字开关；Shiki 高亮、KaTeX 数学公式、Mermaid 图表（点击进入可缩放拖拽灯箱）、GitHub/Obsidian Callout 与图片灯箱均按需懒加载。

---

## 📦 安装与更新

### 各平台正式版下载

前往 **[GitHub Releases](https://github.com/MOHY-Li/submarine/releases/latest)** 获取全部平台最新安装包及 `SHA256SUMS.txt` 校验清单：

| 平台 | 安装包 | 说明 |
| :--- | :--- | :--- |
| **macOS (Apple Silicon / Intel)** | `Submarine-v*-macos-arm64.tar.gz` / `macos-x64.tar.gz` | 约 **8.3 MiB**，原生 `.app` + 终端 `sub` 命令 |
| **Windows 10 / 11 (x64)** | `Submarine-v*-windows-x64.exe` | 约 **4.1 MiB**，简体中文 NSIS 免管理员安装、自动关联 `.md`、单实例防多开 |
| **Linux (x64)** | `Submarine-v*-linux-x64.AppImage` | 独立 AppImage，单实例防多开 |

### macOS 一键安装（推荐）

自动下载最新正式版、完成 SHA-256 校验，安装 `/Applications/Submarine.app` 与终端命令 `sub`：

```bash
curl -fsSL https://raw.githubusercontent.com/MOHY-Li/submarine/main/scripts/install.sh | bash
```

### Windows PowerShell 一键安装（含终端 `sub` 命令）

自动下载最新 Windows x64 安装包、完成 SHA-256 校验、免 UAC 静默安装并配置终端 `sub` 命令：

```powershell
irm https://raw.githubusercontent.com/MOHY-Li/submarine/main/scripts/install.ps1 | iex
```

### 自动检查与一键安全更新

- **免进设置直达更新**：启动后自动在后台检测新版本，发现更新时直接在窗口右上角浮出半透明更新卡片（并在顶栏保留极轻的 `↑ vX.Y.Z` 胶囊），macOS 与 Windows 均支持一键下载、`SHA256SUMS.txt` 严格校验、静默替换并自动重启续潜。
- **随时手动检查**：点击顶部菜单栏 `Submarine → 检查更新…` 或按 `⌘K` 输入「检查更新」，原地静默提示或直接弹出更新卡片。
- **终端 `sub` 命令**：

```bash
sub                      # 打开潜水艇（自动续潜上次文档）
sub README.md            # 打开指定 Markdown 文件或目录
sub -s ./notes.md        # 潜望分屏模式打开
sub -e ./notes.md        # 上浮全屏编辑模式打开
sub --version            # 查看当前安装版本
sub update               # 一键校验并更新到最新 Release（支持 --check）
```

---

## ⚡ 性能实测

以下数据来自 Apple Silicon macOS 真机 `--release` 基准测试（`cargo test --release perf_benchmark_suite -- --ignored --nocapture`）与原生 WKWebView 滚动帧率实测：

| 测试场景 | 规模 | Rust 渲染耗时 | 吞吐 / 帧率表现 |
| :--- | :--- | ---: | :--- |
| **常规技术文档** | 50 KB（821 行） | **1.05 ms** | 46.9 MB/s · 瞬开 |
| **超长文扩展性** | 1.0 MB（16,155 行） | **19.83 ms** | **49.3 MB/s**（严格线性无衰减） |
| **密集多表格** | 100 张表（24,000 单元格） | **12.33 ms** | `0.12 ms / 表` · **60 fps 满帧滚动** |
| **大量本地图片** | 300 张本地图 | **0.81 ms** | 自动 `loading="lazy"` + 异步 `subasset://` · **60 fps** |

---

## 🏗️ 架构与数据流

```mermaid
flowchart LR
    A["本地 .md / 文件夹 / sub CLI"] --> B["Rust comrak 单遍 AST"]
    B --> C{"三档航行拨杆"}
    C -->|"潜水 p"| D["出版级排印 + 大纲 / 索引"]
    C -->|"潜望 ⌘E"| E["CodeMirror 6 + Vim · 双向同步滚动"]
    E -->|"自适应防抖"| B
    E -->|"600ms / 失焦落盘"| F["保留软链的原子写入"]
    F --> A
```

```mermaid
sequenceDiagram
    participant E as 外部编辑器 / AI Agent
    participant W as Rust notify 父目录监听
    participant S as Submarine 原生窗口
    E->>W: 原子替换保存
    W->>W: 85ms 防抖 + 自写环形去重 + comrak 解析
    W-->>S: Tauri 原生事件推送 HTML + TOC + Index
    S->>S: morphdom 局部更新（零闪烁保滚动）
```

---

## ⌨️ 高频快捷键

> Windows / Linux 界面与快捷键提示会自动显示为 `Ctrl` / `Alt` / `Shift`。

| 快捷键 | 作用域 | 说明 |
| :--- | :--- | :--- |
| `⌘/Ctrl + K` | 全局 | 潜望雷达命令面板（搜命令/标题/文档、定位文件、输入 `:行号` 精准上浮） |
| `⌘/Ctrl + ⇧ + F` | 全局 | 声呐扫频 · 跨文件全文搜索 |
| `⌘/Ctrl + E` | 全局 | `潜水 ⇄ 潜望` 单手一键瞬切 |
| `⌘/Ctrl + N` / `O` / `⌥ + O` | 全局 | 新建文档 / 添加本地文件 / 添加本地文件夹 |
| `⌘/Ctrl + \` | 全局 | 展开 / 收起左侧侧栏 |
| `⌘/Ctrl + ⇧ + O` / `I` / `E` | 全局 | 切「大纲」 / 切「索引」 / 折展贴底「文件」抽屉 |
| `⌘/Ctrl + ,` | 全局 | 打开偏好设置 |
| `Alt + V` / `Alt + T` / `Alt + Z` | 全局 | 开关 Vim / 切换主题 / 开关探照灯深潜 |
| `Alt + ←` / `→` | 全局 | 文档浏览历史后退 / 前进 |
| `p` / `s` / `e` / `z` | 潜水 | 切潜水 / 潜望 / 上浮 / 探照灯深潜 |
| `j` `k` `d` `u` `gg` `G`、`[` `]` | 潜水 | 类 Vim 潜读滚动与章节跳转 |
| `/` 或 `⌘/Ctrl + F` | 潜水 | 页内高亮搜索（`n` / `N` 上下跳转） |
| 双击段落 / 点击左侧 `⌖` | 潜水 | 瞬间上浮至潜望分屏并精准锁定对应源码行 |
| `⌘/Ctrl + V` / 拖拽图片 | 潜望 / 上浮 | 自动写入 `./assets/` 并插入 Markdown 图片 |

---

<details>
<summary><b>🛠️ 从源码构建与维护者发版指南（点击展开）</b></summary>

<br />

```bash
# 1. 安装前端依赖（首次）
cd ui && npm install && cd ..

# 2. 运行全部测试（Rust 单测 + TypeScript 类型检查）
make test

# 3. 构建原生桌面应用（macOS .app / Windows NSIS .exe / Linux AppImage）
make app

# 4. macOS 一键安装到 /Applications 并配置终端 sub 命令（自动清理构建副本）
make install

# 5. 发布新版本（同步版本 → 跑测试 → 提交 → 打 Tag 推送触发 GitHub Actions 四平台自动发布）
make release V=0.3.1
```

</details>

---

## 📄 开源协议 · License

本项目基于 **[MIT License](./LICENSE)** 开源，欢迎自由使用、修改与分发。

<div align="center">
  <br />
  <sub>如果 <b>潜水艇 · Submarine</b> 让你的日常 Markdown 阅读与写作更安静顺手，欢迎点一颗 ⭐ Star！</sub>
  <br />
  <sub>Copyright © 2026 <a href="https://github.com/MOHY-Li">MOHY-Li</a></sub>
</div>
