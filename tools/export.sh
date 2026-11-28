#!/usr/bin/env bash
# Gera dist/blocky-land.zip com tudo que é preciso para rodar (sem node_modules: rode `npm ci` no destino).
set -euo pipefail
cd "$(dirname "$0")/.."
node tools/check.mjs
rm -rf dist && mkdir -p dist/blocky-land
tar --exclude=node_modules --exclude=data --exclude=prints --exclude=dist --exclude=.git --exclude='*.log' -cf - . | tar -xf - -C dist/blocky-land
(cd dist && zip -qr blocky-land.zip blocky-land)
echo "ok: dist/blocky-land.zip ($(du -h dist/blocky-land.zip | cut -f1))"
