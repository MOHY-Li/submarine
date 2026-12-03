# 更新日志 · Changelog

本项目遵循 [语义化版本 (SemVer)](https://semver.org/lang/zh-CN/)。

## [0.2.2] - 2026-12-03

### Windows 完整适配
- **Windows 应用内一键自更新**：支持后台静默检测、自动下载 `Submarine-v*-windows-x64.exe`、`certutil` SHA-256 严格校验、免 UAC 静默覆盖安装并自动重启续潜；全部后台调用配置 `CREATE_NO_WINDOW`，无黑框闪烁。
- **Windows 原生体验与中文安装包**：NSIS 安装程序默认支持简体中文/英文（`currentUser` 免管理员权限、自动关联 `.md`/`.markdown`/`.mdx`）；原生枚举 Windows 注册表（HKLM/HKCU）已安装系统字体；前端快捷键提示自动切换为 `Ctrl` / `Alt` / `Shift`；系统根目录保护新增 `USERPROFILE`、`AppData`、`Windows`、`Program Files`。
- **Windows 一键 PowerShell 安装与终端 `sub` 命令**：新增 `scripts/install.ps1` 与 `scripts/sub.ps1`，支持 `irm ... | iex` 一键安装及终端 `sub README.md` / `sub --version` / `sub update`。

## [0.2.1] - 2026-12-03

### 体验优化
- **无需进入设置的直达更新体验**：
  - 启动 2.5 秒后自动静默检测（10 分钟冷却 + 每 4 小时后台复检），发现新版本时直接在主窗口右上角浮出半透明更新卡片并支持一键「立即更新」，无需打开设置弹窗。
  - 若先点击「稍后再说」，顶栏右侧会保留极简 `↑ vX.Y.Z` 胶囊随时唤回（无更新时完全隐藏，保持界面纯净）。
  - 点击顶部菜单栏 `Submarine → 检查更新…` 或 `⌘K` 检查更新时原地提示结果，不再强行弹出设置窗口。

## [0.2.0] - 2026-12-03

### 新增
- **版本管理与自动更新**：
  - 应用内「设置 → 检查更新」与菜单栏 `潜水艇 → 检查更新…`，启动 4 秒后按 12 小时间隔静默检测新版本并在右上角 `⚙` 显示轻提示点。
  - macOS 支持一键下载、SHA-256 校验、原子备份替换 `/Applications/Submarine.app` 并自动重启（失败自动回滚）。
  - 终端命令新增 `sub --version` 与 `sub update`（支持 `--check` / `--force`）。
  - 新增统一发版脚本（`make bump V=x.y.z` / `make release V=x.y.z` / `make release-local`）、一键安装脚本 `scripts/install.sh` 与 GitHub Actions 自动跨平台 Release 工作流。
- **潜水艇专属能力**：声呐扫频跨文件全文搜索（`⌘⇧F`）、探照灯深潜模式（`z` / `Alt+Z`）、航海坐标自动续潜记忆。
- **分层侧栏导航**：左上「大纲 ⇄ 索引」弹簧滑动切换（自动提取待办、Mermaid 图表、图片、表格与代码块），左下固定贴底「文件」工作区库。
- **排印与字体体系**：五档潜艇主题（含跟随系统 Auto），原生枚举本机全部系统字体（正文与代码独立可选，支持编程连字开关）。
- **极致性能**：Rust `comrak` 单遍 AST 渲染 + 异步 `subasset://` 本地资源协议 + 图片懒加载，长文与多表格保持 60fps 滚动。
