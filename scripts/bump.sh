#!/usr/bin/env bash
set -euo pipefail

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd -P)"

usage() {
  echo "用法: $0 <X.Y.Z>" >&2
  echo "示例: $0 0.2.1" >&2
  exit 1
}

[[ $# -eq 1 ]] || usage

VER="${1#v}"
VER="${VER#V}"

if [[ ! "$VER" =~ ^[0-9]+\.[0-9]+\.[0-9]+$ ]]; then
  echo "错误: 版本号必须符合语义化版本 X.Y.Z（收到: $1）" >&2
  exit 1
fi

CARGO_TOML="$ROOT/src-tauri/Cargo.toml"
TAURI_CONF="$ROOT/src-tauri/tauri.conf.json"
UI_PKG="$ROOT/ui/package.json"
CHANGELOG="$ROOT/CHANGELOG.md"

python3 - "$VER" "$CARGO_TOML" "$TAURI_CONF" "$UI_PKG" "$CHANGELOG" <<'PY'
import datetime
import json
import re
import sys
from pathlib import Path

ver, cargo_path, tauri_path, pkg_path, changelog_path = sys.argv[1:]

# 1. Update [package] version in src-tauri/Cargo.toml
cargo_file = Path(cargo_path)
cargo_text = cargo_file.read_text(encoding="utf-8")
new_cargo, count = re.subn(
    r'(?ms)^(\[package\].*?^version\s*=\s*")([^"]+)(")',
    rf'\g<1>{ver}\g<3>',
    cargo_text,
    count=1,
)
if count != 1:
    raise SystemExit("未能在 src-tauri/Cargo.toml 的 [package] 段找到 version 字段")
cargo_file.write_text(new_cargo, encoding="utf-8")

# 2. Update version in src-tauri/tauri.conf.json
tauri_file = Path(tauri_path)
tauri_text = tauri_file.read_text(encoding="utf-8")
new_tauri, count = re.subn(
    r'("version"\s*:\s*")([^"]+)(")',
    rf'\g<1>{ver}\g<3>',
    tauri_text,
    count=1,
)
if count != 1:
    raise SystemExit("未能在 src-tauri/tauri.conf.json 找到 version 字段")
json.loads(new_tauri)
tauri_file.write_text(new_tauri, encoding="utf-8")

# 3. Update version in ui/package.json
pkg_file = Path(pkg_path)
pkg_text = pkg_file.read_text(encoding="utf-8")
new_pkg, count = re.subn(
    r'("version"\s*:\s*")([^"]+)(")',
    rf'\g<1>{ver}\g<3>',
    pkg_text,
    count=1,
)
if count != 1:
    raise SystemExit("未能在 ui/package.json 找到 version 字段")
json.loads(new_pkg)
pkg_file.write_text(new_pkg, encoding="utf-8")

# 4. Ensure CHANGELOG.md has an entry for this version
cl_file = Path(changelog_path)
if cl_file.exists():
    cl_text = cl_file.read_text(encoding="utf-8")
    if f"## [{ver}]" not in cl_text:
        today = datetime.date.today().isoformat()
        stub = f"\n## [{ver}] - {today}\n\n### 变更\n- 待补充更新说明\n"
        marker = re.search(r'^## \[', cl_text, flags=re.M)
        if marker:
            idx = marker.start()
            cl_text = cl_text[:idx].rstrip() + "\n" + stub + "\n" + cl_text[idx:]
        else:
            cl_text = cl_text.rstrip() + "\n" + stub
        cl_file.write_text(cl_text, encoding="utf-8")
        print(f"已在 CHANGELOG.md 插入 ## [{ver}] 模板段，请按需补充说明。")
PY

if command -v cargo >/dev/null 2>&1; then
  cargo update --manifest-path "$CARGO_TOML" --workspace --offline >/dev/null 2>&1 \
    || cargo metadata --manifest-path "$CARGO_TOML" --format-version 1 >/dev/null
fi

echo "✓ 版本号已同步为 v$VER:"
echo "  - src-tauri/Cargo.toml"
echo "  - src-tauri/tauri.conf.json"
echo "  - ui/package.json"
echo "  - src-tauri/Cargo.lock"
