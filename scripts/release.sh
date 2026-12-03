#!/usr/bin/env bash
set -euo pipefail

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd -P)"
cd "$ROOT"

usage() {
  cat <<'EOF' >&2
用法:
  scripts/release.sh <X.Y.Z>    同步版本、运行测试、提交并推送 Tag vX.Y.Z（触发 GitHub Actions 全平台发版）
  scripts/release.sh --local    本地构建当前版本 macOS 安装包并直接上传到 GitHub Release
EOF
  exit 1
}

read_version() {
  python3 -c 'import json; print(json.load(open("src-tauri/tauri.conf.json"))["version"])'
}

extract_changelog_notes() {
  local ver="$1"
  python3 - "$ver" "$ROOT/CHANGELOG.md" <<'PY'
import re, sys
from pathlib import Path

ver, path = sys.argv[1], Path(sys.argv[2])
if not path.exists():
    sys.exit(0)
text = path.read_text(encoding="utf-8")
m = re.search(rf'^## \[{re.escape(ver)}\][^\n]*\n(.*?)(?=^## \[|\Z)', text, flags=re.M | re.S)
if m:
    print(m.group(1).strip())
PY
}

release_local() {
  if [[ "$(uname -s)" != "Darwin" ]]; then
    echo "错误: --local 模式仅支持 macOS 本地打包" >&2
    exit 1
  fi
  command -v gh >/dev/null 2>&1 || { echo "错误: 需要先安装并登录 gh CLI" >&2; exit 1; }

  local ver tag arch dist_dir asset_name tarball sums notes_file
  ver="$(read_version)"
  tag="v${ver}"
  case "$(uname -m)" in
    arm64|aarch64) arch="arm64" ;;
    x86_64|amd64)  arch="x64" ;;
    *) arch="$(uname -m)" ;;
  esac

  echo "==> 构建 Submarine ${tag} (macos-${arch})…"
  make app

  dist_dir="$ROOT/release-dist"
  rm -rf "$dist_dir"
  mkdir -p "$dist_dir"

  asset_name="Submarine-${tag}-macos-${arch}.tar.gz"
  tarball="$dist_dir/$asset_name"
  sums="$dist_dir/SHA256SUMS.txt"

  echo "==> 打包 ${asset_name}…"
  COPYFILE_DISABLE=1 tar -czf "$tarball" -C "$ROOT/src-tauri/target/release/bundle/macos" Submarine.app
  (cd "$dist_dir" && shasum -a 256 "$asset_name" > SHA256SUMS.txt)

  notes_file="$dist_dir/RELEASE_NOTES.md"
  extract_changelog_notes "$ver" > "$notes_file"

  if ! git rev-parse "$tag" >/dev/null 2>&1; then
    echo "==> 创建本地 Tag ${tag} 并推送到 origin…"
    git tag -a "$tag" -m "Release ${tag}"
  fi
  git push origin "$tag"

  if gh release view "$tag" >/dev/null 2>&1; then
    echo "==> 更新已有 GitHub Release ${tag} 资产…"
    gh release upload "$tag" "$tarball" "$sums" --clobber
  else
    echo "==> 创建 GitHub Release ${tag}…"
    if [[ -s "$notes_file" ]]; then
      gh release create "$tag" "$tarball" "$sums" \
        --title "Submarine ${tag}" \
        --notes-file "$notes_file"
    else
      gh release create "$tag" "$tarball" "$sums" \
        --title "Submarine ${tag}" \
        --generate-notes
    fi
  fi

  echo "✓ 发布完成: https://github.com/MOHY-Li/submarine/releases/tag/${tag}"
}

release_tag() {
  local ver="${1#v}"
  ver="${ver#V}"
  if [[ ! "$ver" =~ ^[0-9]+\.[0-9]+\.[0-9]+$ ]]; then
    echo "错误: 版本号必须符合 X.Y.Z（收到: $1）" >&2
    exit 1
  fi
  local tag="v${ver}"

  if [[ -n "$(git status --porcelain)" ]]; then
    echo "错误: 工作区存在未提交改动，请先提交后再执行发版。" >&2
    exit 1
  fi
  if git rev-parse "$tag" >/dev/null 2>&1; then
    echo "错误: Tag ${tag} 已存在。" >&2
    exit 1
  fi

  "$ROOT/scripts/bump.sh" "$ver"
  make test

  git add src-tauri/Cargo.toml src-tauri/Cargo.lock src-tauri/tauri.conf.json ui/package.json CHANGELOG.md
  git commit -m "chore(release): ${tag}"
  git tag -a "$tag" -m "Release ${tag}"
  git push origin main
  git push origin "$tag"

  echo "✓ 已推送 ${tag}，GitHub Actions 将自动构建全平台安装包并发布 Release。"
  echo "  查看进度: https://github.com/MOHY-Li/submarine/actions"
}

[[ $# -eq 1 ]] || usage
case "$1" in
  --local) release_local ;;
  -h|--help) usage ;;
  *) release_tag "$1" ;;
esac
