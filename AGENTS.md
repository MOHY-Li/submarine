# Submarine（潜水艇）开发与发布规范

> 跨平台（macOS + Windows）Markdown 阅读与编辑器，采用 Rust + Tauri 2 核心与轻量前端（`ui/`）。

## 工程与交互红线

- **轻快克制**：坚持“少就是多”，所有外观特效（包括苹果风 Liquid Glass 与透明度调节）不得引起长文档、多表格或多图片渲染的性能衰减。
- **侧栏与布局铁律**：大纲固定左上角，文件/已打开文件夹固定左下角向上展开，避免文件夹内容过多顶掉已打开文件；侧栏展开按钮须与 macOS 红绿灯垂直对齐；状态切换采用简洁右下角悬浮态，不做多余保存按钮。
- **跨平台兼容**：任何本地路径、图片资源加载、快捷键与发版构建需同时兼顾 macOS 与 Windows。

## 验证与本地安装

- 测试与类型检查：`make test`（`cargo test --manifest-path src-tauri/Cargo.toml` + `cd ui && npm run typecheck`）
- 本机安装：`make install`（脚本已内置 `lsregister -u` 注销并删除 `src-tauri/target/release/bundle/macos/Submarine.app`，避免系统出现两份重复的 `Submarine.app`）。
- 发版须同步更新 `CHANGELOG.md` 与 SemVer tag。
