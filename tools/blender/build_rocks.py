#!/usr/bin/env python3
"""build_rocks.py — 高细节「珊瑚礁活石」4 种（reef_rock_a..d）：metaball 多瓣高模 → 多层位移 → 烘基色/法线/AO → 低模 GLB。

用法（Blender 4.2 无头）:
  $BL -b -P tools/blender/build_rocks.py -- all
  $BL -b -P tools/blender/build_rocks.py -- reef_rock_a reef_rock_d
  $BL -b -P tools/blender/build_rocks.py -- all --dry      # 只建几何、打印三角数/包围盒
  $BL -b -P tools/blender/build_rocks.py -- all --fast     # 512 贴图 / 低采样（调参）

4 种形体（原点 = 底面中心，z=0 落地面；包围盒 max(x,y) 宽 = 1.0，游戏里按 sc 米缩放）:
  reef_rock_a  多瓣团块（bommie）：5~7 个融合大瓣 + 上叠小瓣 + 前侧凹洞，宽扁（高≈0.62）
  reef_rock_b  海蚀拱：两根石柱 + 顶梁 + 后侧岩体，中部沿 y 向贯通的拱洞（高≈0.86）
  reef_rock_c  层状台阶：4 层压扁岩板错叠 + 侧翼扶壁（高≈0.62）
  reef_rock_d  尖峰礁柱：宽基座 + 渐收的 4 级柱身 + 侧翼礁瓣（高≈1.02）
高模 = metaball(ELLIPSOID 正/负元素) 转网格（res≈0.020）→ 沿法线叠 5 层位移：
  大尺度起伏 / 沉积层理台阶 / 两级 Voronoi 裂缝 / 成片生物侵蚀孔（Voronoi F1）/ 细颗粒湍流。
材质（Object 坐标程序化）: 沙黄底 → 暖灰石灰岩 → 浅色珊瑚钙质顶；暗水渍斑驳 / 浅钙斑 / 赭石斑 /
  顶面绿藻苔藓 / 侧面珊瑚藻紫粉斑 / 侵蚀孔黑点 / 暗裂缝 / 细颗粒；Noise 高度 → Bump（进法线烘焙）。
低模 2700~3100 三角（Decimate Collapse），Smart UV，烘 1024² Normal + BaseColor(+AO 乘入)（AO 另存），
glTF 内嵌 basecolor+normal 两张 PNG；预览图 <kind>_preview.png；build_report.json 里按 kind 记一条。
"""
import sys
import os
import math
import time
import json
import random

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.dirname(os.path.dirname(HERE))
OUT_DIR = os.path.join(ROOT, "assets", "env")
if HERE not in sys.path:
    sys.path.insert(0, HERE)

import bpy
import bmesh
import numpy as np
from mathutils import Vector, Quaternion
from mathutils import noise as mnoise

import env_common as EC
import build_coral as BC          # 复用预览棚（setup_studio / render_preview）与 clamp/smoothstep
from build_exotic import NB, srgb  # Object 坐标程序化材质节点小工具

KINDS = ["reef_rock_a", "reef_rock_b", "reef_rock_c", "reef_rock_d", "reef_rock_e", "reef_rock_f", "reef_rock_g"]
ZH = {"reef_rock_a": "活石 A（多瓣团块）", "reef_rock_b": "活石 B（海蚀拱）", "reef_rock_c": "活石 C（层状台阶）", "reef_rock_d": "活石 D（尖峰礁柱）",
      "reef_rock_e": "活石 E（平顶礁台）", "reef_rock_f": "活石 F（碎礁堆）", "reef_rock_g": "活石 G（海蚀礁柱）"}
TARGET_LO = {"reef_rock_a": 2900, "reef_rock_b": 3100, "reef_rock_c": 2700, "reef_rock_d": 3000,
             "reef_rock_e": 2600, "reef_rock_f": 2500, "reef_rock_g": 3000}
AO_FLOOR = 0.30
ASPECT = 0.568                    # metaball ELLIPSOID（stiffness 2.0 / threshold 0.6）可见半径 ≈ 0.568 × radius × size
Z_STRETCH = {"reef_rock_a": 0.60, "reef_rock_b": 0.86, "reef_rock_c": 0.62, "reef_rock_d": 1.02,
             "reef_rock_e": 0.50, "reef_rock_f": 0.60, "reef_rock_g": 1.55}   # 归一宽后的目标高（归一后按 z 拉伸）
WIDTH = {"reef_rock_g": 0.82}     # max(x,y) 归一宽（默认 1.0）；g 为细高海蚀柱，宽 0.82 × 高 1.55

clamp = BC.clamp
smoothstep = BC.smoothstep

# ----------------------------------------------------------------------------- 形体定义
# lobes: (x, y, z, ax, ay, az) 可见半轴；negs: (x, y, z, ax, ay, az) 负元素（挖洞/凹槽）
SPECS = {
    "reef_rock_a": {               # 多瓣团块 bommie：宽扁、5 大瓣融合 + 上叠小瓣
        "seed": 3, "off": (1.7, 0.4, 2.1), "res": 0.019, "disp": 1.0, "green": 0.72, "pink": 0.66, "dark": 0.50,
        "lobes": [
            (0.00, 0.00, 0.02, 0.46, 0.42, 0.33),
            (-0.36, 0.10, -0.05, 0.33, 0.30, 0.25),
            (0.36, 0.13, -0.03, 0.32, 0.29, 0.24),
            (0.08, -0.34, -0.03, 0.32, 0.28, 0.23),
            (-0.15, -0.25, 0.21, 0.26, 0.24, 0.21),
            (0.19, 0.21, 0.19, 0.23, 0.22, 0.19),
            (0.43, -0.17, 0.05, 0.20, 0.20, 0.17),
            (-0.30, -0.12, 0.22, 0.15, 0.15, 0.13),
            (0.02, 0.38, 0.07, 0.19, 0.17, 0.16),
        ],
        "negs": [
            (-0.12, 0.36, 0.20, 0.17, 0.20, 0.15),      # 前侧瓣间凹洞
            (0.30, -0.30, 0.20, 0.14, 0.15, 0.13),      # 右前小凹
            (-0.02, -0.05, 0.40, 0.15, 0.14, 0.12),     # 顶部碗状凹
            (-0.40, 0.24, 0.16, 0.12, 0.12, 0.11),
        ],
    },
    "reef_rock_b": {               # 海蚀拱：两柱 + 顶梁 + 后壁，中部沿 y 贯通拱洞
        "seed": 7, "off": (4.1, 2.3, 0.7), "res": 0.019, "disp": 1.0, "green": 0.62, "pink": 0.68, "dark": 0.52,
        "lobes": [
            (-0.31, 0.00, 0.02, 0.27, 0.31, 0.44),
            (0.31, 0.00, 0.00, 0.27, 0.29, 0.40),
            (0.00, 0.03, 0.33, 0.45, 0.27, 0.21),
            (0.02, 0.30, -0.04, 0.36, 0.22, 0.30),
            (-0.34, -0.16, -0.10, 0.22, 0.20, 0.16),
            (-0.36, -0.10, 0.28, 0.16, 0.16, 0.15),
            (0.36, -0.12, 0.24, 0.15, 0.15, 0.15),
            (0.30, -0.20, -0.14, 0.18, 0.17, 0.14),
        ],
        "negs": [
            (0.00, 0.08, -0.01, 0.150, 0.60, 0.185),    # 拱洞（沿 y 前后贯通，底到近沙面）
            (0.30, -0.32, 0.34, 0.11, 0.11, 0.10),      # 右柱肩凹
            (-0.02, 0.40, 0.34, 0.14, 0.12, 0.11),      # 后壁顶部凹
            (0.02, -0.40, 0.34, 0.12, 0.12, 0.10),      # 顶梁前缘小凹
        ],
    },
    "reef_rock_c": {               # 层状台阶：4 层压扁岩板错叠 + 侧翼
        "seed": 11, "off": (2.6, 5.2, 1.4), "res": 0.019, "disp": 1.05, "green": 0.68, "pink": 0.62, "dark": 0.52,
        "lobes": [
            (-0.04, 0.00, -0.11, 0.47, 0.41, 0.22),
            (0.07, 0.03, 0.08, 0.38, 0.34, 0.17),
            (-0.09, -0.04, 0.24, 0.28, 0.25, 0.14),
            (0.10, 0.02, 0.37, 0.17, 0.16, 0.11),
            (0.38, -0.16, -0.12, 0.26, 0.24, 0.20),
            (-0.35, 0.17, -0.13, 0.22, 0.22, 0.18),
            (0.10, 0.27, -0.09, 0.24, 0.22, 0.17),
            (-0.16, -0.34, -0.10, 0.21, 0.19, 0.16),
        ],
        "negs": [
            (0.17, -0.27, 0.07, 0.15, 0.16, 0.12),
            (-0.31, -0.19, 0.13, 0.13, 0.13, 0.11),
            (0.26, 0.20, 0.26, 0.12, 0.12, 0.10),
            (-0.02, 0.05, 0.50, 0.10, 0.10, 0.09),
        ],
    },
    "reef_rock_d": {               # 尖峰礁柱：宽基座 + 4 级渐收柱身 + 侧翼
        "seed": 17, "off": (3.3, 1.1, 4.6), "res": 0.019, "disp": 1.0, "green": 0.60, "pink": 0.70, "dark": 0.50,
        "lobes": [
            (0.00, 0.00, -0.12, 0.42, 0.36, 0.30),
            (0.05, 0.02, 0.14, 0.28, 0.26, 0.25),
            (-0.04, 0.04, 0.37, 0.19, 0.18, 0.20),
            (0.03, 0.00, 0.56, 0.11, 0.10, 0.13),
            (0.35, -0.18, -0.13, 0.26, 0.24, 0.20),
            (-0.33, 0.16, -0.13, 0.24, 0.22, 0.18),
            (0.22, 0.27, -0.11, 0.21, 0.19, 0.16),
            (-0.12, -0.33, -0.12, 0.20, 0.18, 0.15),
            (0.09, -0.03, 0.44, 0.10, 0.10, 0.12),
        ],
        "negs": [
            (-0.22, -0.27, 0.08, 0.14, 0.14, 0.13),
            (0.27, 0.05, 0.22, 0.11, 0.11, 0.12),
            (-0.06, 0.22, 0.44, 0.09, 0.09, 0.10),
            (0.02, 0.02, 0.68, 0.07, 0.07, 0.08),
        ],
    },
    "reef_rock_e": {               # 平顶礁台：宽扁底座 + 两层错叠礁板 + 侧翼扶壁（高≈0.50）
        "seed": 23, "off": (5.2, 3.7, 0.9), "res": 0.019, "disp": 1.0, "green": 0.74, "pink": 0.60, "dark": 0.46,
        "lobes": [
            (0.00, 0.00, -0.08, 0.50, 0.44, 0.24),
            (0.02, -0.02, 0.10, 0.40, 0.36, 0.16),
            (-0.04, 0.03, 0.22, 0.30, 0.27, 0.10),
            (0.42, -0.20, -0.09, 0.22, 0.20, 0.16),
            (-0.40, 0.18, -0.09, 0.21, 0.20, 0.15),
            (0.10, 0.34, -0.07, 0.22, 0.19, 0.14),
            (-0.18, -0.32, -0.08, 0.20, 0.18, 0.14),
        ],
        "negs": [
            (0.30, 0.12, 0.04, 0.15, 0.15, 0.12),       # 右侧底切凹洞
            (-0.28, -0.18, 0.12, 0.14, 0.14, 0.10),     # 左后缺口
            (0.02, 0.05, 0.35, 0.13, 0.12, 0.08),       # 顶面浅潮池
            (-0.10, 0.30, 0.16, 0.11, 0.11, 0.09),      # 前缘断口
        ],
    },
    "reef_rock_f": {               # 碎礁堆：9 块大小不一的棱角碎礁在基部融合成堆（高≈0.60）
        "seed": 29, "off": (2.2, 6.1, 3.4), "res": 0.018, "disp": 1.15, "green": 0.58, "pink": 0.66, "dark": 0.56,
        "lobes": [
            (0.00, 0.00, 0.00, 0.26, 0.24, 0.24),
            (-0.32, 0.05, -0.10, 0.22, 0.19, 0.18),
            (0.30, 0.12, -0.08, 0.22, 0.19, 0.19),
            (0.06, -0.32, -0.09, 0.20, 0.20, 0.17),
            (-0.16, 0.30, -0.12, 0.19, 0.17, 0.15),
            (0.40, -0.22, -0.13, 0.18, 0.16, 0.15),
            (-0.40, -0.24, -0.14, 0.17, 0.15, 0.14),
            (0.10, 0.16, 0.15, 0.17, 0.15, 0.16),
            (-0.10, -0.10, 0.17, 0.15, 0.14, 0.15),
        ],
        "negs": [
            (0.24, -0.10, 0.12, 0.10, 0.13, 0.13),      # 碎块间深缝
            (-0.26, -0.16, 0.10, 0.10, 0.12, 0.11),
            (0.02, 0.36, 0.10, 0.10, 0.10, 0.11),
            (-0.02, -0.02, 0.34, 0.09, 0.09, 0.08),
        ],
    },
    "reef_rock_g": {               # 海蚀礁柱：宽基座 + 渐收柱身 + 侧翼礁肩（宽 0.82 × 高 1.55，替换 8 根掩体石柱）
        "seed": 31, "off": (3.8, 0.6, 5.4), "res": 0.019, "disp": 1.0, "green": 0.64, "pink": 0.70, "dark": 0.48,
        "lobes": [
            (0.00, 0.00, -0.38, 0.44, 0.38, 0.32),
            (0.03, 0.02, -0.06, 0.30, 0.27, 0.30),
            (-0.03, 0.01, 0.26, 0.22, 0.20, 0.27),
            (0.02, 0.00, 0.56, 0.16, 0.15, 0.24),
            (0.00, 0.01, 0.82, 0.11, 0.10, 0.26),
            (0.24, -0.12, -0.30, 0.20, 0.18, 0.15),
            (-0.24, 0.12, -0.28, 0.18, 0.17, 0.14),
            (0.15, 0.20, -0.32, 0.16, 0.15, 0.13),
            (-0.10, -0.22, -0.33, 0.15, 0.14, 0.12),
            (0.17, -0.05, 0.22, 0.10, 0.10, 0.13),
            (-0.14, 0.08, 0.40, 0.09, 0.09, 0.12),
        ],
        "negs": [
            (-0.18, -0.20, 0.02, 0.13, 0.13, 0.16),     # 柱身左侧凹槽
            (0.22, 0.10, 0.32, 0.10, 0.10, 0.12),       # 右侧腰凹
            (-0.02, 0.20, 0.64, 0.08, 0.08, 0.11),      # 柱颈缺口
            (0.03, 0.00, 1.04, 0.07, 0.07, 0.09),       # 柱顶残蚀
            (-0.10, 0.05, -0.10, 0.11, 0.11, 0.12),     # 基部侧洞
        ],
    },
}


# ============================================================================= 高模：metaball → 网格
def add_element(els, x, y, z, ax, ay, az, negative=False):
    am = max(ax, ay, az)
    e = els.new()
    e.type = "ELLIPSOID"
    e.co = (x, y, z)
    e.radius = am / ASPECT
    e.stiffness = 2.0
    e.size_x, e.size_y, e.size_z = ax / am, ay / am, az / am
    e.use_negative = negative
    return e


def build_rock_hi(kind):
    spec = SPECS[kind]
    mb = bpy.data.metaballs.new(kind + "_mb")
    mb.resolution = spec["res"]
    mb.render_resolution = spec["res"]
    mb.threshold = 0.6
    ob = bpy.data.objects.new(kind + "_mbobj", mb)
    bpy.context.scene.collection.objects.link(ob)
    els = mb.elements
    for (x, y, z, ax, ay, az) in spec["lobes"]:
        add_element(els, x, y, z, ax, ay, az, False)
    for (x, y, z, ax, ay, az) in spec["negs"]:
        add_element(els, x, y, z, ax, ay, az, True)
    bpy.context.view_layer.update()
    EC.select_only([ob])
    bpy.context.view_layer.objects.active = ob
    bpy.ops.object.convert(target="MESH")
    o = bpy.context.view_layer.objects.active
    o.name = kind + "_hi"
    o.data.name = kind + "_hi"
    o.data.materials.clear()
    return o


def bbox_arr(co):
    return co.min(axis=0), co.max(axis=0)


def displace_layers(hi, spec):
    """沿法线叠加 5 层位移（单位 = metaball 原坐标，整体宽 ~1.1）。直接改 mesh 顶点。"""
    me = hi.data
    n = len(me.vertices)
    co = np.empty(n * 3, dtype=np.float32)
    me.vertices.foreach_get("co", co)
    co = co.reshape(-1, 3).astype(np.float64)
    nr = np.empty(n * 3, dtype=np.float32)
    me.vertex_normals.foreach_get("vector", nr)
    nr = nr.reshape(-1, 3).astype(np.float64)
    off = Vector(spec["off"])
    off2 = Vector((spec["off"][1] * 1.37 + 3.1, spec["off"][2] * 0.91 + 1.7, spec["off"][0] * 1.13 + 5.3))
    off3 = Vector((spec["off"][2] * 1.77 + 0.9, spec["off"][0] * 0.63 + 2.9, spec["off"][1] * 1.41 + 4.1))
    zmin, zmax = float(co[:, 2].min()), float(co[:, 2].max())
    zspan = max(1e-6, zmax - zmin)
    out = np.empty_like(co)
    vor = mnoise.voronoi
    fr = mnoise.fractal
    nz = mnoise.noise
    tb = mnoise.turbulence
    for i in range(n):
        x, y, z = float(co[i, 0]), float(co[i, 1]), float(co[i, 2])
        p = Vector((x, y, z))
        zn = (z - zmin) / zspan                                    # 0 底 → 1 顶
        d = 0.0
        # 1) 大尺度不规则（瓣间起伏、一侧隆起）
        d += 0.070 * (fr(p * 1.15 + off, 1.0, 2.0, 3) - 0.48)
        d += 0.030 * (fr(p * 2.1 + off2, 1.0, 2.0, 2) - 0.48)
        # 2) 沉积层理台阶（z 向，随噪声扭曲；底部层厚更明显）
        warp = nz(p * 1.7 + off2)
        d -= (0.036 - 0.016 * zn) * (max(0.0, math.sin(z * 21.0 + warp * 5.5 + spec["seed"])) ** 6)
        d -= 0.018 * (max(0.0, math.sin(z * 41.0 + warp * 8.0 + 1.3)) ** 8)
        # 3) Voronoi 裂缝（两级：主裂缝 + 细裂纹）
        v1 = vor(p * 2.5 + off, distance_metric="DISTANCE")
        d -= 0.050 * (1.0 - smoothstep(0.0, 0.11, v1[0][1] - v1[0][0]))
        v2 = vor(p * 5.2 + off2, distance_metric="DISTANCE")
        d -= 0.026 * (1.0 - smoothstep(0.0, 0.085, v2[0][1] - v2[0][0]))
        # 4) 成片生物侵蚀孔（Voronoi F1 小凹坑，低频噪声门控）
        gate = smoothstep(0.46, 0.62, nz(p * 2.2 + off3))
        if gate > 0.001:
            d1 = vor(p * 9.5 + off2, distance_metric="DISTANCE")[0][0]
            d -= 0.040 * gate * (1.0 - smoothstep(0.08, 0.30, d1))
            d2 = vor(p * 17.0 + off3, distance_metric="DISTANCE")[0][0]
            d -= 0.022 * (1.0 - smoothstep(0.10, 0.26, d2))
        # 5) 细颗粒湍流
        d += 0.012 * (tb(p * 13.0 + off2, 2, False) - 0.45)
        out[i, 0] = x + nr[i, 0] * d
        out[i, 1] = y + nr[i, 1] * d
        out[i, 2] = z + nr[i, 2] * d
    me.vertices.foreach_set("co", out.astype(np.float32).ravel())
    me.update()


def finalize_bounds(hi, width=1.0, floor_frac=0.085, target_h=None):
    """底部压平进沙面 + xy 居中 + max(x,y) 宽归一到 width + 底面落 z=0（+可选 z 拉伸到 target_h）。返回 (w, h, d)。"""
    me = hi.data
    n = len(me.vertices)
    co = np.empty(n * 3, dtype=np.float32)
    me.vertices.foreach_get("co", co)
    co = co.reshape(-1, 3).astype(np.float64)
    mn, mx = bbox_arr(co)
    zf = mn[2] + floor_frac * (mx[2] - mn[2])
    m = co[:, 2] < zf
    co[m, 2] = zf + (co[m, 2] - zf) * 0.14
    mn, mx = bbox_arr(co)
    s = width / max(mx[0] - mn[0], mx[1] - mn[1])
    cx, cy = (mn[0] + mx[0]) * 0.5, (mn[1] + mx[1]) * 0.5
    co[:, 0] = (co[:, 0] - cx) * s
    co[:, 1] = (co[:, 1] - cy) * s
    co[:, 2] = (co[:, 2] - mn[2]) * s
    if target_h:
        co[:, 2] *= target_h / max(1e-6, float(co[:, 2].max()))
    me.vertices.foreach_set("co", co.astype(np.float32).ravel())
    me.update()
    mn, mx = bbox_arr(co)
    return float(mx[0] - mn[0]), float(mx[2] - mn[2]), float(mx[1] - mn[1])


def shape_probe(hi, rows=9, cols=13):
    """俯视高度图（自顶向下射线命中 z）+ 拱洞探针（沿 y 穿过中心的水平射线）。返回字符串。"""
    from mathutils.bvhtree import BVHTree
    me = hi.data
    verts = [v.co.copy() for v in me.vertices]
    polys = [tuple(p.vertices) for p in me.polygons]
    bvh = BVHTree.FromPolygons(verts, polys)
    mn = Vector((min(v.x for v in verts), min(v.y for v in verts), min(v.z for v in verts)))
    mx = Vector((max(v.x for v in verts), max(v.y for v in verts), max(v.z for v in verts)))
    lines = []
    for j in range(rows):
        y = mn.y + (mx.y - mn.y) * (j + 0.5) / rows
        s = ""
        for i in range(cols):
            x = mn.x + (mx.x - mn.x) * (i + 0.5) / cols
            loc, nrm, idx, dist = bvh.ray_cast(Vector((x, y, mx.z + 1.0)), Vector((0, 0, -1)))
            if loc is None:
                s += " "
            else:
                k = (loc.z - mn.z) / max(1e-6, mx.z - mn.z)
                s += " .:-=+*#%@"[min(9, int(k * 9.99))]
        lines.append(s)
    # 拱洞：沿 +Y 射线在 (x=0, z=0.18h/0.30h/0.42h) 是否穿过（0 命中 = 贯通洞）
    tunnel = []
    for zf in (0.14, 0.22, 0.30, 0.38, 0.46):
        z = mn.z + (mx.z - mn.z) * zf
        loc, nrm, idx, dist = bvh.ray_cast(Vector((0.0, mn.y - 1.0, z)), Vector((0, 1, 0)))
        tunnel.append("open" if loc is None else "hit@%.2f" % (loc.y - mn.y))
    return "\n".join(lines) + "\ntunnel(y, x=0): " + " ".join(tunnel)


# ============================================================================= 材质（高模程序化：烘进基色/法线）
def rock_hi_material(name, height, spec):
    n = NB(name, rough=0.90, spec=0.22)
    zn = n.clamp01(n.div(n.z, max(0.05, height)))
    nz = n.noise(n.obj, 1.7, detail=5.0, rough=0.62, dist=0.3)
    nm = n.noise(n.obj, 4.2, detail=4.0, rough=0.62)
    nf = n.noise(n.obj, 11.0, detail=3.0, rough=0.6)
    nx, ny, nvz = n.normal_xyz()
    # 基底：沙黄底 → 暖灰石灰岩 → 浅色珊瑚钙质顶
    col = n.ramp(zn, [(0.00, srgb(0.55, 0.44, 0.30)), (0.18, srgb(0.66, 0.55, 0.39)), (0.42, srgb(0.58, 0.54, 0.43)),
                      (0.72, srgb(0.70, 0.66, 0.53)), (1.00, srgb(0.84, 0.81, 0.69))])
    # 暗水渍斑驳
    col = n.mix(n.mul(n.sstep(0.40, 0.72, nz), spec["dark"]), col, srgb(0.26, 0.24, 0.19))
    # 浅色钙质 / 藤壶斑
    col = n.mix(n.mul(n.sstep(0.58, 0.78, nm), 0.55), col, srgb(0.90, 0.86, 0.74))
    # 赭石 / 锈黄斑
    col = n.mix(n.mul(n.sstep(0.60, 0.78, n.noise(n.obj, 2.6, detail=3.0)), 0.45), col, srgb(0.72, 0.52, 0.28))
    # 绿藻 / 苔藓：朝上表面 × 噪声成片（明显绿色渐变：暗墨绿 ↔ 黄绿）
    up = n.sstep(0.05, 0.72, nvz)
    gm = n.mul(n.mul(up, n.sstep(0.34, 0.60, nm)), spec["green"])
    gcol = n.mix(n.sstep(0.35, 0.65, nf), srgb(0.13, 0.33, 0.07), srgb(0.42, 0.56, 0.16))
    col = n.mix(gm, col, gcol)
    # 珊瑚藻紫粉斑：侧壁（|n.z| 小）成片，带噪声边界
    side = n.sstep(0.80, 0.20, n.abs_(nvz))
    pm = n.mul(n.mul(side, n.sstep(0.42, 0.62, n.noise(n.obj, 3.1, detail=4.0, rough=0.6))), spec["pink"])
    pcol = n.mix(n.sstep(0.40, 0.70, nf), srgb(0.58, 0.26, 0.42), srgb(0.90, 0.56, 0.70))
    col = n.mix(pm, col, pcol)
    # 生物侵蚀孔（Voronoi F1 小孔，成片）+ 暗裂缝（DISTANCE_TO_EDGE 细线）
    d1 = n.voro(n.obj, 15.0, "F1", "Distance")
    pit = n.mul(n.sstep(0.27, 0.10, d1), n.sstep(0.40, 0.60, nm))
    col = n.mix(n.mul(pit, 0.82), col, srgb(0.10, 0.09, 0.07))
    edge = n.voro(n.obj, 4.4, "DISTANCE_TO_EDGE", "Distance")
    crk = n.mul(n.sstep(0.050, 0.005, edge), n.mul(n.sstep(0.30, 0.55, nm), 0.62))
    col = n.mix(crk, col, srgb(0.10, 0.09, 0.07))
    # 细颗粒明暗
    col = n.mix(n.mul(nf, 0.18), col, srgb(0.14, 0.12, 0.09))
    height = n.add(n.add(n.mul(nz, 0.32), n.mul(nm, 0.32)),
                   n.add(n.mul(n.noise(n.obj, 27.0, detail=3.0), 0.55), n.mul(pit, -0.75)))
    n.finish(col, rough=0.90, height=height, bstr=0.62, bdist=0.012)
    return n.mat


# ============================================================================= 单资产流程
def build_asset(kind, args):
    t_all = time.time()
    spec = SPECS[kind]
    scene = EC.reset_scene()
    scene.cycles.device = "CPU"
    report = {"kind": kind, "zh": ZH[kind], "res": args.res, "steps": {}}
    target_lo = TARGET_LO[kind]

    # --- 高模：metaball 多瓣 → 5 层位移 → 底部压平/归一
    t0 = time.time()
    hi = build_rock_hi(kind)
    n_lobe = len(spec["lobes"]) + len(spec["negs"])
    report["metaballs"] = {"lobes": len(spec["lobes"]), "negs": len(spec["negs"])}
    report["hi_tris_raw"] = EC.tri_count(hi)
    displace_layers(hi, spec)
    w, h, dpt = finalize_bounds(hi, width=WIDTH.get(kind, 1.0), target_h=Z_STRETCH[kind])
    for p in hi.data.polygons:
        p.use_smooth = True
    hi.name = kind + "_hi"
    hi.data.name = kind + "_hi"
    hi.data.materials.clear()
    hi.data.materials.append(rock_hi_material(kind + "_hi_mat", h, spec))
    report["hi_tris"] = EC.tri_count(hi)
    report["size_whd"] = [round(w, 3), round(h, 3), round(dpt, 3)]
    report["steps"]["hi_build_s"] = round(time.time() - t0, 2)
    report["build_notes"] = ("metaball %d 正 + %d 负元素 → 网格 %d 三角 → 位移(大尺度+层理+Voronoi 双级裂缝+侵蚀孔+细湍流) "
                             "→ 底压平/归一宽 %.2f、高 %.2f → %d 三角" % (len(spec["lobes"]), len(spec["negs"]), report["hi_tris_raw"], w, h, report["hi_tris"]))
    print("[%s] hi tris=%d (raw %d, %.1fs) size w/h/d=%.3f/%.3f/%.3f" % (kind, report["hi_tris"], report["hi_tris_raw"], report["steps"]["hi_build_s"], w, h, dpt))

    # --- 低模
    t0 = time.time()
    tmp_mat = bpy.data.materials.new(kind + "_lo_tmp")
    tmp_mat.use_nodes = True
    lo = BC.decimate_copy(hi, target_lo, kind + "_lo")
    lo.data.materials.clear()
    lo.data.materials.append(tmp_mat)
    for p in lo.data.polygons:
        p.use_smooth = True
        p.material_index = 0
    report["lo_tris"] = EC.tri_count(lo)
    report["lo_verts"] = len(lo.data.vertices)
    co = np.empty(len(lo.data.vertices) * 3, dtype=np.float32)
    lo.data.vertices.foreach_get("co", co)
    co = co.reshape(-1, 3)
    report["bbox"] = {"min": [round(float(v), 3) for v in co.min(axis=0)], "max": [round(float(v), 3) for v in co.max(axis=0)]}
    report["steps"]["lo_build_s"] = round(time.time() - t0, 2)
    print("[%s] lo tris=%d bbox=%s" % (kind, report["lo_tris"], report["bbox"]))

    # --- UV
    t0 = time.time()
    report["uv_method"] = EC.smart_uv(lo, angle=66.0, margin=0.012)
    report["uv"] = EC.uv_bounds(lo)
    report["steps"]["uv_s"] = round(time.time() - t0, 2)

    # --- 烘焙
    paths = {k: os.path.join(OUT_DIR, "%s_%s.png" % (kind, k)) for k in ("basecolor", "normal", "ao")}
    bt = {}
    bt["normal"] = EC.bake_channel(lo, hi, tmp_mat, args.res, args.bake_samples, "NORMAL", paths["normal"], "Non-Color", margin=12, cage=0.05, max_ray=0.25)
    bt["basecolor"] = EC.bake_channel(lo, hi, tmp_mat, args.res, args.bake_samples, "DIFFUSE", paths["basecolor"], "sRGB", margin=12, cage=0.05, max_ray=0.25)
    bt["ao"] = EC.bake_channel(lo, hi, tmp_mat, args.res, max(args.bake_samples, 6), "AO", paths["ao"], "Non-Color", margin=12, cage=0.05, max_ray=0.25, ao_dist=0.55)
    report["bake_s"] = {k: round(v, 2) for k, v in bt.items()}
    report["bake_total_s"] = round(sum(bt.values()), 2)
    report["ao_mul"] = EC.multiply_ao(paths["basecolor"], paths["ao"], floor=AO_FLOOR, gamma=1.0)
    report["texture_res"] = args.res
    report["textures"] = {k: os.path.getsize(v) for k, v in paths.items()}
    print("[%s] bake %s ao_mul %s" % (kind, report["bake_s"], report["ao_mul"]))

    # --- 低模材质 + GLB
    lo.data.materials.clear()
    baked = EC.make_baked_mat(kind + "_baked", paths, normal_strength=1.35, double_sided=True)
    b = baked.node_tree.nodes["Principled BSDF"]
    b.inputs["Roughness"].default_value = 0.88
    try:
        b.inputs["Specular IOR Level"].default_value = 0.28
    except Exception:
        pass
    lo.data.materials.append(baked)
    for p in lo.data.polygons:
        p.material_index = 0
    glb = os.path.join(OUT_DIR, "%s.glb" % kind)
    hi.hide_render = True
    hi.hide_viewport = True
    report["glb_bytes"] = EC.export_glb([lo], glb)
    s = EC.glb_summary(glb)
    report["glb"] = {k: s[k] for k in ("file", "bytes", "tris", "meshes", "primitives", "attrs", "materials", "images", "nan", "nodes")}
    print("[%s] glb %.2f MB tris=%d images=%s" % (kind, report["glb_bytes"] / 1e6, s["tris"], [im["name"] for im in s["images"]]))

    # --- 预览
    if not args.no_preview:
        t0 = time.time()
        cam = BC.setup_studio(scene)
        out = os.path.join(OUT_DIR, "%s_preview.png" % kind)
        dist = 3.6 if kind == "reef_rock_g" else (3.1 if kind == "reef_rock_d" else 2.55)
        dt = BC.render_preview(scene, cam, out, az_deg=32.0, el_deg=15.0, dist=dist, target=(0.0, 0.0, h * 0.46),
                               samples=args.preview_samples, res=args.pv_res)
        report["preview"] = os.path.basename(out)
        report["preview_s"] = round(dt, 1)
        report["steps"]["preview_s"] = round(time.time() - t0, 1)
        print("[%s] preview %.1fs" % (kind, dt))

    report["total_s"] = round(time.time() - t_all, 2)
    EC.save_report(os.path.join(OUT_DIR, "build_report.json"), kind, report)
    print("[DONE] " + json.dumps({k: v for k, v in report.items() if k != "glb"}, ensure_ascii=False))
    return report


class Args:
    def __init__(self):
        self.kinds = []
        self.res = 1024
        self.bake_samples = 8
        self.preview_samples = 28
        self.pv_res = (800, 600)
        self.no_preview = False
        self.fast = False
        self.dry = False


def parse_args(argv):
    a = Args()
    i = 0
    while i < len(argv):
        v = argv[i]
        if v in KINDS:
            a.kinds.append(v)
        elif v == "all":
            a.kinds = list(KINDS)
        elif v == "--res":
            i += 1
            a.res = int(argv[i])
        elif v == "--bake-samples":
            i += 1
            a.bake_samples = int(argv[i])
        elif v == "--preview-samples":
            i += 1
            a.preview_samples = int(argv[i])
        elif v == "--fast":
            a.fast = True
        elif v == "--dry":
            a.dry = True
        elif v == "--no-preview":
            a.no_preview = True
        i += 1
    if a.fast:
        a.res = min(a.res, 512)
        a.bake_samples = min(a.bake_samples, 3)
        a.preview_samples = min(a.preview_samples, 10)
        a.pv_res = (640, 480)
    if not a.kinds:
        a.kinds = list(KINDS)
    return a


def dry_asset(kind):
    spec = SPECS[kind]
    t0 = time.time()
    EC.reset_scene()
    hi = build_rock_hi(kind)
    raw = EC.tri_count(hi)
    displace_layers(hi, spec)
    w, h, dpt = finalize_bounds(hi, width=WIDTH.get(kind, 1.0), target_h=Z_STRETCH[kind])
    tris = EC.tri_count(hi)
    lo = BC.decimate_copy(hi, TARGET_LO[kind], kind + "_lo_dry")
    print("[%s][DRY] raw=%d hi=%d lo=%d size w/h/d=%.3f/%.3f/%.3f (%.1fs)" % (kind, raw, tris, EC.tri_count(lo), w, h, dpt, time.time() - t0))
    print(shape_probe(lo))


def main():
    argv = sys.argv[sys.argv.index("--") + 1:] if "--" in sys.argv else []
    args = parse_args(argv)
    os.makedirs(OUT_DIR, exist_ok=True)
    if args.dry:
        for k in args.kinds:
            dry_asset(k)
        return
    for k in args.kinds:
        build_asset(k, args)


if __name__ == "__main__":
    main()
