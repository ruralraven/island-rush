#!/usr/bin/env bash
# Builds a download (itch.io) version that works by double-clicking index.html, with no server.
# Browsers block ES module scripts on file://, so everything (game + vendored Three.js) is bundled
# into one classic script, game.js, loaded with a plain <script src>. The manifest link is dropped.
# Output: itch-build/   (the GitHub Pages version in this folder is not changed)
set -euo pipefail
cd "$(dirname "$0")"
OUT=itch-build
rm -rf "$OUT"
mkdir -p "$OUT/css" "$OUT/icons"
npx --yes esbuild js/main.js --bundle --format=iife --minify --target=es2018 --legal-comments=inline --outfile="$OUT/game.js"
cp css/style.css "$OUT/css/"
cp icons/* "$OUT/icons/"
# index.html: drop the manifest link, swap the module script for the classic bundle
sed -e '/rel="manifest"/d' \
    -e 's#<script type="module" src="js/main.js"></script>#<script src="game.js"></script>#' \
    index.html > "$OUT/index.html"
grep -q '<script src="game.js"></script>' "$OUT/index.html"
if grep -q 'type="module"' "$OUT/index.html"; then echo "module script still present" >&2; exit 1; fi
cat > "$OUT/README.txt" <<'TXT'
Island Rush - download version
Double-click index.html to play. No server or internet needed.
(Works in Chrome, Edge, Firefox and Safari.)
TXT
echo "Built $OUT/ ($(du -sh "$OUT" | cut -f1))"
