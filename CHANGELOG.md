# 更新日志 · Changelog

本项目遵循 [语义化版本 (SemVer)](https://semver.org/lang/zh-CN/)。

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
