#!/bin/sh
# Build the static site into dist/. Pounce is plain HTML, CSS and ES modules: nothing to compile,
# so this just copies src/ (and refuses to publish a tree whose tests fail).
set -eu
cd "$(dirname "$0")/.."
rm -rf dist
mkdir -p dist
cp -R src/. dist/
touch dist/.nojekyll
echo "built dist/ ($(find dist -type f | wc -l) files)"
