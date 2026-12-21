#!/usr/bin/env python3
"""把 three@0.160.0 的 ESM 版 examples/jsm/loaders/GLTFLoader.js 转成经典脚本（挂到 THREE.GLTFLoader）。

用法:
  npm pack three@0.160.0 && tar xzf three-0.160.0.tgz
  python3 tools/blender/make_gltfloader_classic.py package/examples/jsm tools/blender/third_party/GLTFLoader.js

只做机械变换：import {...} from 'three' -> const {...} = THREE; 内联 BufferGeometryUtils.toTrianglesDrawMode；export { GLTFLoader } -> THREE.GLTFLoader = GLTFLoader。
"""
import re
import sys

src_dir, out_path = sys.argv[1], sys.argv[2]
loader = open(src_dir + "/loaders/GLTFLoader.js", encoding="utf-8").read()
utils = open(src_dir + "/utils/BufferGeometryUtils.js", encoding="utf-8").read()

m = re.search(r"^import \{([^}]*)\} from 'three';", loader, re.M)
names = [n.strip() for n in m.group(1).split(",") if n.strip()]
body = loader[: m.start()] + loader[m.end():]
body = body.replace("import { toTrianglesDrawMode } from '../utils/BufferGeometryUtils.js';", "")
body = body.replace("export { GLTFLoader };", "THREE.GLTFLoader = GLTFLoader;")

# 取 BufferGeometryUtils.js 里的 toTrianglesDrawMode 函数体
start = utils.index("function toTrianglesDrawMode( geometry, drawMode ) {")
# 函数结尾：从 start 起按花括号配平
i = utils.index("{", start)
depth = 0
for j in range(i, len(utils)):
    if utils[j] == "{":
        depth += 1
    elif utils[j] == "}":
        depth -= 1
        if depth == 0:
            end = j + 1
            break
tri_fn = utils[start:end]

out = (
    "/* GLTFLoader r160 (three@0.160.0 examples/jsm/loaders/GLTFLoader.js) —— 经典脚本版，机械转换而来，勿手改。\n"
    "   生成: tools/blender/make_gltfloader_classic.py ；依赖全局 THREE (lib/three.min.js) */\n"
    "(function () {\n"
    "'use strict';\n"
    "const {\n\t" + ",\n\t".join(names) + "\n} = THREE;\n\n"
    + tri_fn + "\n\n"
    + body + "\n})();\n"
)
open(out_path, "w", encoding="utf-8").write(out)
print("wrote", out_path, len(out), "bytes,", len(names), "imports")
