#!/usr/bin/env bash
# Packages the end-user installer as dist/verifai-soc-installer-<version>.zip,
# taking the version from extension/manifest.json.
#
#   bash tools/build-installer.sh
#
# Replaces any earlier installer zip in dist/. Older builds are in git history,
# so numbered copies are never kept. Files are INCLUDED by name rather than
# excluded, so a new dev file (tests, tools, docs) can never leak into what end
# users download.
set -euo pipefail
ROOT="$(cd "$(dirname "$0")/.." && pwd)"
VERSION="$(node -p "require('$ROOT/extension/manifest.json').version")"
STAGE="$(mktemp -d)"
trap 'rm -rf "$STAGE"' EXIT

PKG="$STAGE/verifai-soc-installer"
mkdir -p "$PKG"
cp -R "$ROOT/extension" "$PKG/"
for f in README-INSTALL.txt install.sh install-windows.ps1 Install-ShadowAIGuard.bat Install-ShadowAIGuard.command; do
  cp "$ROOT/$f" "$PKG/"
done
find "$STAGE" -name .DS_Store -delete
chmod +x "$PKG/install.sh" "$PKG/Install-ShadowAIGuard.command"

mkdir -p "$ROOT/dist"
rm -f "$ROOT"/dist/verifai-soc-installer*.zip
OUT="$ROOT/dist/verifai-soc-installer-$VERSION.zip"
(cd "$STAGE" && zip -rqX "$OUT" verifai-soc-installer)
echo "wrote dist/$(basename "$OUT")"
