#!/usr/bin/env bash
# VerifAI Security Operations Center - macOS / Linux installer for Chrome, Edge, Brave, Chromium
set -e
HERE="$(cd "$(dirname "$0")" && pwd)"
SRC="$HERE/extension"
DEST="${SHADOWAI_DEST:-$HOME/.shadow-ai-guard/extension}"
echo "== VerifAI Security Operations Center installer =="
[ -f "$SRC/manifest.json" ] || { echo "ERROR: 'extension' folder not found next to installer."; exit 1; }
mkdir -p "$DEST" && cp -R "$SRC/." "$DEST/"
echo "[OK] Extension files copied to $DEST"

found=0
launch() { # name, binary, extensions page
  echo "[OK] $1 found: $2"
  found=$((found+1))
  if [ -z "$SHADOWAI_NO_LAUNCH" ]; then nohup "$2" --load-extension="$DEST" "$3" >/dev/null 2>&1 & fi
}
if [ "$(uname)" = "Darwin" ]; then
  for pair in "Google Chrome|/Applications/Google Chrome.app/Contents/MacOS/Google Chrome|chrome://extensions" \
              "Microsoft Edge|/Applications/Microsoft Edge.app/Contents/MacOS/Microsoft Edge|edge://extensions" \
              "Brave|/Applications/Brave Browser.app/Contents/MacOS/Brave Browser|brave://extensions"; do
    IFS='|' read -r n b p <<<"$pair"; [ -x "$b" ] && launch "$n" "$b" "$p" || echo "[--] $n not found"
  done
  open "$DEST" || true
else
  for pair in "Google Chrome|google-chrome|chrome://extensions" "Microsoft Edge|microsoft-edge|edge://extensions" \
              "Brave|brave-browser|brave://extensions" "Chromium|chromium-browser|chrome://extensions"; do
    IFS='|' read -r n b p <<<"$pair"; command -v "$b" >/dev/null 2>&1 && launch "$n" "$(command -v "$b")" "$p" || echo "[--] $n ($b) not found"
  done
fi
[ $found -gt 0 ] || { echo "No supported browser found."; exit 1; }
echo
echo "If the extension is not listed on the extensions page:"
echo "  1. Turn ON 'Developer mode'  2. Click 'Load unpacked'  3. Choose: $DEST"
echo "Done."
