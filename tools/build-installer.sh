#!/usr/bin/env bash
# Packages the company edition's installer as dist/verifai-company-<version>.zip,
# taking the version from company/extension/manifest.json.
#
#   bash tools/build-installer.sh
#
# Builds the extension with tools/build.js first (core + company), then adds the
# installer scripts. Replaces any earlier zip in dist/; older builds are in git
# history, so numbered copies are never kept. Files are included by name, so dev
# material (tests, tools, docs) can never reach what end users download.
set -euo pipefail
ROOT="$(cd "$(dirname "$0")/.." && pwd)"
VERSION="$(node -p "require('$ROOT/company/extension/manifest.json').version")"
node "$ROOT/tools/build.js" company >/dev/null

STAGE="$(mktemp -d)"
trap 'rm -rf "$STAGE"' EXIT
PKG="$STAGE/verifai-company-installer"
mkdir -p "$PKG"
cp -R "$ROOT/build/company" "$PKG/extension"
for f in README-INSTALL.txt install.sh install-windows.ps1 Install-ShadowAIGuard.bat Install-ShadowAIGuard.command; do
  cp "$ROOT/company/installer/$f" "$PKG/"
done
find "$STAGE" -name .DS_Store -delete
chmod +x "$PKG/install.sh" "$PKG/Install-ShadowAIGuard.command"

mkdir -p "$ROOT/dist"
rm -f "$ROOT"/dist/*.zip
OUT="$ROOT/dist/verifai-company-$VERSION.zip"
(cd "$STAGE" && zip -rqX "$OUT" verifai-company-installer)
echo "wrote dist/$(basename "$OUT")"
