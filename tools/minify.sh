#!/bin/sh
# 压缩 JS 到 min/：服务端内联首页与浏览器动态加载都优先使用 min/ 下压缩版（首屏体积约 -40%）
# 用法：sh tools/minify.sh   （改了 fish.js/env.js/main.js/zones.js/flora.js/wreck.js/audio.js 后重跑）
cd "$(dirname "$0")/.." || exit 1
TERSER="${TERSER:-$HOME/agent-lab/tools/min/node_modules/.bin/terser}"
[ -x "$TERSER" ] || { echo "no terser at $TERSER"; exit 1; }
mkdir -p min
for f in audio.js env.js reefwater.js fish.js main.js zones.js flora.js wreck.js gltf_loader.js; do
  [ -f "$f" ] || continue
  "$TERSER" "$f" -c -m -o "min/$f" || { echo "terser fail $f"; exit 1; }
done
echo "minified: $(ls min | tr '\n' ' ')"
