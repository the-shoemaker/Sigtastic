#!/bin/sh
# Checks, builds and packs a release into ~/Library/Caches/Sigtastic-build. Commit first: the source package is made from HEAD.
set -e
cd "$(dirname "$0")/.."
OUT="$HOME/Library/Caches/Sigtastic-build"
VERSION=$(node -p "require('./package.json').version")
NAME="$OUT/sigtastic-$VERSION"
mkdir -p "$OUT"
npm run check
npm run build
if [ -n "$(git status --porcelain)" ]; then echo "Commit everything first (.output/firefox-mv2 is in git too)." >&2; exit 1; fi
for file in "$NAME-firefox.xpi" "$NAME-chrome.zip" "$NAME-source.zip"; do [ ! -e "$file" ] || rm "$file"; done
(cd .output/firefox-mv2 && zip -qrX "$NAME-firefox.xpi" . -x '*.DS_Store')
(cd .output/chrome-mv3 && zip -qrX "$NAME-chrome.zip" . -x '*.DS_Store')
git archive --format=zip -o "$NAME-source.zip" HEAD
ls -l "$NAME"-*
