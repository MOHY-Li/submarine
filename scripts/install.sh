#!/usr/bin/env bash
set -euo pipefail

# One-line macOS installer & updater for Submarine (潜水艇)
# Usage:
#   curl -fsSL https://raw.githubusercontent.com/MOHY-Li/submarine/main/scripts/install.sh | bash

if [[ "$(uname -s)" != "Darwin" ]]; then
  echo "当前脚本仅支持 macOS；Windows / Linux 请前往 https://github.com/MOHY-Li/submarine/releases 下载。" >&2
  exit 1
fi

REPO="MOHY-Li/submarine"
API_URL="https://api.github.com/repos/${REPO}/releases/latest"
APP="/Applications/Submarine.app"
BIN_DIR="$HOME/.local/bin"

case "$(uname -m)" in
  arm64|aarch64) ARCH="arm64" ;;
  x86_64|amd64)  ARCH="x64" ;;
  *)
    echo "暂不支持的架构: $(uname -m)" >&2
    exit 1
    ;;
esac

SUFFIX="macos-${ARCH}.tar.gz"
TMP="$(mktemp -d "${TMPDIR:-/tmp}/submarine-install.XXXXXX")"
trap 'rm -rf "${TMP:-}"' EXIT

echo "正在获取 Submarine (潜水艇) 最新版本…"
JSON_FILE="$TMP/release.json"
curl -fsSL --max-time 15 \
  -H "Accept: application/vnd.github+json" \
  -H "User-Agent: Submarine-Installer" \
  -o "$JSON_FILE" "$API_URL"

PARSED="$(/usr/bin/osascript -l JavaScript - "$JSON_FILE" "$SUFFIX" <<'JXA'
ObjC.import('Foundation');
function run(argv) {
  var raw = $.NSString.stringWithContentsOfFileEncodingError(argv[0], $.NSUTF8StringEncoding, null);
  if (!raw || raw.isNil()) return 'ERR\t读取失败';
  var data = JSON.parse(raw.js);
  if (data.message) return 'ERR\t' + data.message;
  var tag = String(data.tag_name || '');
  var ver = tag.replace(/^[vV]/, '');
  var suffix = argv[1];
  var assetName = '', assetUrl = '', sumUrl = '';
  var assets = data.assets || [];
  for (var i = 0; i < assets.length; i++) {
    var a = assets[i];
    var name = String(a.name || '');
    var url = String(a.browser_download_url || '');
    if (name.endsWith(suffix)) { assetName = name; assetUrl = url; }
    else if (name === 'SHA256SUMS.txt') { sumUrl = url; }
  }
  return ['OK', tag, ver, assetName, assetUrl, sumUrl].join('\t');
}
JXA
)"

IFS=$'\t' read -r STATUS TAG VER ASSET_NAME ASSET_URL SUM_URL <<<"$PARSED"
if [[ "$STATUS" != "OK" || -z "$ASSET_URL" ]]; then
  echo "获取安装包失败（${TAG:-未找到 macos-${ARCH} 资产}），请前往 https://github.com/${REPO}/releases" >&2
  exit 1
fi

case "$ASSET_URL" in
  https://github.com/MOHY-Li/submarine/*|\
  https://objects.githubusercontent.com/*|\
  https://release-assets.githubusercontent.com/*) ;;
  *) echo "拒绝从非官方地址下载: $ASSET_URL" >&2; exit 1 ;;
esac

TARBALL="$TMP/$ASSET_NAME"
echo "正在下载 Submarine ${TAG} (${ASSET_NAME})…"
curl -fL --progress-bar --max-time 180 -o "$TARBALL" "$ASSET_URL"

if [[ -n "$SUM_URL" ]]; then
  curl -fsSL --max-time 20 -o "$TMP/SHA256SUMS.txt" "$SUM_URL"
  EXPECTED="$(awk -v name="$ASSET_NAME" '{
    f=$2; sub(/^\*/, "", f); sub(/^\.\//, "", f);
    if (f == name) { print tolower($1); exit }
  }' "$TMP/SHA256SUMS.txt")"
  ACTUAL="$(shasum -a 256 "$TARBALL" | awk '{print tolower($1)}')"
  if [[ -z "$EXPECTED" || "$ACTUAL" != "$EXPECTED" ]]; then
    echo "SHA-256 校验失败，已中止安装。" >&2
    exit 1
  fi
  echo "✓ SHA-256 校验通过"
fi

mkdir -p "$TMP/extract"
tar -xzf "$TARBALL" -C "$TMP/extract"
NEW_APP="$TMP/extract/Submarine.app"
xattr -cr "$NEW_APP" 2>/dev/null || true
codesign -v --deep --strict "$NEW_APP" 2>/dev/null || codesign --force --deep --sign - "$NEW_APP" >/dev/null 2>&1 || true

pkill -TERM -f "Submarine.app/Contents/MacOS/submarine" 2>/dev/null || true
sleep 0.2

BACKUP="${APP}.updating-bak"
rm -rf "$BACKUP"
HAD_OLD=0
if [[ -d "$APP" ]]; then
  HAD_OLD=1
  mv "$APP" "$BACKUP"
fi

if ditto "$NEW_APP" "$APP"; then
  [[ "$HAD_OLD" -eq 1 ]] && rm -rf "$BACKUP"
else
  rm -rf "$APP"
  [[ "$HAD_OLD" -eq 1 ]] && mv "$BACKUP" "$APP"
  echo "安装失败，已回滚原版本。" >&2
  exit 1
fi

mkdir -p "$BIN_DIR"
CLI_URL="https://raw.githubusercontent.com/${REPO}/${TAG}/scripts/sub"
if curl -fsSL --max-time 15 -o "$TMP/sub" "$CLI_URL" && bash -n "$TMP/sub"; then
  install -m 755 "$TMP/sub" "$BIN_DIR/sub"
fi

echo ""
echo "✓ 已安装 Submarine (潜水艇) v${VER} 到 ${APP}"
echo "✓ 已安装终端命令到 ${BIN_DIR}/sub"
case ":$PATH:" in
  *":$BIN_DIR:"*) ;;
  *) echo "提示: 请将 export PATH=\"\$HOME/.local/bin:\$PATH\" 加入 ~/.zshrc 以使用 sub 命令。" ;;
esac
echo "后续更新可直接在应用内点「检查更新」，或在终端运行: sub update"
