#!/usr/bin/env python3
"""build_exotic.py —— 异形海洋动物资产管线（bpy 4.2 headless）

用法（无头运行）:
  Blender -b -P tools/blender/build_exotic.py -- all
  Blender -b -P tools/blender/build_exotic.py -- turtle manta jelly octopus
  Blender -b -P tools/blender/build_exotic.py -- all --dry          # 只打印面数/分组，不烘焙
  Blender -b -P tools/blender/build_exotic.py -- crab --fast --no-preview

9 种「非普通鱼形」海洋动物：turtle / manta / stingray / jelly / octopus / squid / seahorse / crab / shrimp。
每个种类做的事:
  1. 参数化程序化几何（Ellipsoid / 变径扫掠管 / 闭合薄壳 shell / 旋转体 revolve 等原语拼出，头朝 +x，up +z）
     → 高模（密网格 + Subsurf 1）与低模（独立密度，≤6000 三角）共享同一套解析参数
  2. 程序化材质（Object 坐标驱动，无需 UV；每部位一个材质槽 body/fin/tail/eye/ring）：底色斑纹 + 鳞/斑点 + bump
  3. Cycles CPU 烘焙 1024² BaseColor / Roughness / Tangent Normal → assets/fish/<kind>_{basecolor,roughness,normal}.png
  4. 低模 smart UV + 挂烘焙贴图（可用 alpha 的槽位用独立半透明烘焙材质，BLEND + 双面）
  5. 骨架：每种类自定义骨骼（root + 局部骨：鳍/翼/腕/尾/螯/步足…），顶点组在建模时按部件直接写入（≤2 骨/点）
     → Armature 修改器 → 导出带 skin 的 GLB assets/fish/<kind>.glb
  6. Cycles 预览渲染 960×720 → assets/fish/<kind>_preview.png
  7. 汇总写 assets/fish/build_report_exotic.json

不改 build_fish.py / fish.js / main.js / index.html。
"""
import bpy
import bmesh
import json
import math
import os
import sys
import time

from mathutils import Vector

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.dirname(os.path.dirname(HERE))
OUT_DIR = os.path.join(ROOT, "assets", "fish")
if HERE not in sys.path:
    sys.path.insert(0, HERE)
import env_common as ec  # noqa: E402


# ----------------------------------------------------------------------------- 基础数学

def clamp(x, a=0.0, b=1.0):
    return a if x < a else (b if x > b else x)


def lerp(a, b, t):
    return a + (b - a) * t


def srgb(r, g, b):
    def f(c):
        return c / 12.92 if c <= 0.04045 else ((c + 0.055) / 1.055) ** 2.4
    return (f(r), f(g), f(b), 1.0)


def rot_to(d):
    """绕 +z 极轴的旋转矩阵，使极轴指向 d（给眼球定向）。"""
    return Vector((0.0, 0.0, 1.0)).rotation_difference(Vector(d).normalized()).to_matrix()


# ----------------------------------------------------------------------------- 程序化材质节点构造器

class NB:
    """Principled BSDF 节点图小工具：Object 坐标驱动，全部返回 socket（可直接接 finish）。"""

    def __init__(self, name, rough=0.5, spec=0.35):
        m = bpy.data.materials.new(name)
        m.use_nodes = True
        self.mat = m
        self.nt = m.node_tree
        self.b = self.nt.nodes["Principled BSDF"]
        self.b.inputs["Metallic"].default_value = 0.0
        self.b.inputs["Roughness"].default_value = rough
        try:
            self.b.inputs["Specular IOR Level"].default_value = spec
        except Exception:
            pass
        tc = self.nt.nodes.new("ShaderNodeTexCoord")
        self.obj = tc.outputs["Object"]
        sep = self.nt.nodes.new("ShaderNodeSeparateXYZ")
        self.nt.links.new(self.obj, sep.inputs["Vector"])
        self.x, self.y, self.z = sep.outputs[0], sep.outputs[1], sep.outputs[2]

    def normal_xyz(self):
        g = self.nt.nodes.new("ShaderNodeNewGeometry")
        s = self.nt.nodes.new("ShaderNodeSeparateXYZ")
        self.nt.links.new(g.outputs["Normal"], s.inputs["Vector"])
        return s.outputs[0], s.outputs[1], s.outputs[2]

    def _in(self, inp, v):
        if v is None:
            return
        if isinstance(v, (int, float)):
            inp.default_value = float(v)
        elif isinstance(v, (tuple, list)):
            inp.default_value = tuple(v)
        else:
            self.nt.links.new(v, inp)

    def _si(self, node, name, val):
        if name in node.inputs:
            self._in(node.inputs[name], val)

    # --- 标量运算
    def m(self, op, a, b=None, c=None, clamp_=False):
        n = self.nt.nodes.new("ShaderNodeMath")
        n.operation = op
        n.use_clamp = clamp_
        self._in(n.inputs[0], a)
        if b is not None:
            self._in(n.inputs[1], b)
        if c is not None:
            self._in(n.inputs[2], c)
        return n.outputs[0]

    def add(self, a, b):
        return self.m("ADD", a, b)

    def sub(self, a, b):
        return self.m("SUBTRACT", a, b)

    def mul(self, a, b):
        return self.m("MULTIPLY", a, b)

    def div(self, a, b):
        return self.m("DIVIDE", a, b)

    def pow_(self, a, b):
        return self.m("POWER", a, b)

    def fract(self, a):
        return self.m("FRACT", a)

    def abs_(self, a):
        return self.m("ABSOLUTE", a)

    def sqrt(self, a):
        return self.m("SQRT", a)

    def max_(self, a, b):
        return self.m("MAXIMUM", a, b)

    def min_(self, a, b):
        return self.m("MINIMUM", a, b)

    def clamp01(self, a):
        return self.m("MINIMUM", self.m("MAXIMUM", a, 0.0), 1.0)

    def sstep(self, e0, e1, v):
        """smoothstep(e0→e1)（e0 可大于 e1 表示反向）。"""
        t = self.m("DIVIDE", self.sub(v, e0), float(e1 - e0), clamp_=True)
        return self.mul(self.mul(t, t), self.sub(3.0, self.mul(t, 2.0)))

    def comb(self, x, y, z):
        n = self.nt.nodes.new("ShaderNodeCombineXYZ")
        self._in(n.inputs[0], x)
        self._in(n.inputs[1], y)
        self._in(n.inputs[2], z)
        return n.outputs[0]

    # --- 纹理
    def noise(self, v, scale=4.0, detail=3.0, rough=0.55, dist=0.0):
        n = self.nt.nodes.new("ShaderNodeTexNoise")
        self._si(n, "Vector", v)
        self._si(n, "Scale", scale)
        self._si(n, "Detail", detail)
        self._si(n, "Roughness", rough)
        self._si(n, "Distortion", dist)
        return n.outputs["Fac"]

    def voro(self, v, scale=6.0, feature="F1", out="Distance", rand=1.0):
        n = self.nt.nodes.new("ShaderNodeTexVoronoi")
        n.feature = feature
        self._si(n, "Vector", v)
        self._si(n, "Scale", scale)
        self._si(n, "Randomness", rand)
        return n.outputs[out]

    # --- 颜色
    def ramp(self, fac, stops):
        n = self.nt.nodes.new("ShaderNodeValToRGB")
        el = n.color_ramp.elements
        while len(el) > 1:
            el.remove(el[-1])
        el[0].position = stops[0][0]
        el[0].color = (*stops[0][1][:3], 1.0)
        for pos, c in stops[1:]:
            e = el.new(pos)
            e.color = (*c[:3], 1.0)
        self._in(n.inputs["Fac"], fac)
        return n.outputs["Color"]

    def mix(self, fac, a, b):
        n = self.nt.nodes.new("ShaderNodeMixRGB")
        self._in(n.inputs["Fac"], fac)
        self._in(n.inputs["Color1"], a)
        self._in(n.inputs["Color2"], b)
        return n.outputs["Color"]

    def finish(self, col=None, rough=None, height=None, bstr=0.5, bdist=0.01):
        if col is not None:
            self._in(self.b.inputs["Base Color"], col)
        if rough is not None:
            self._in(self.b.inputs["Roughness"], rough)
        if height is not None:
            bp = self.nt.nodes.new("ShaderNodeBump")
            bp.inputs["Strength"].default_value = bstr
            bp.inputs["Distance"].default_value = bdist
            self._in(bp.inputs["Height"], height)
            self.nt.links.new(bp.outputs["Normal"], self.b.inputs["Normal"])
        return self.mat


def make_plain_mat(name, color=(0.5, 0.5, 0.5, 1.0), rough=0.5):
    m = bpy.data.materials.new(name)
    m.use_nodes = True
    b = m.node_tree.nodes["Principled BSDF"]
    b.inputs["Base Color"].default_value = color
    b.inputs["Roughness"].default_value = rough
    return m


# ----------------------------------------------------------------------------- 网格累加器（带权重）

MAT_KEYS = ["body", "fin", "tail", "eye", "ring"]
MI = {k: i for i, k in enumerate(MAT_KEYS)}


class ExMB:
    """收集顶点/面/材质槽/每顶点权重字典，最后一次性 from_pydata + 写顶点组。"""

    def __init__(self):
        self.v = []
        self.w = []
        self.f = []
        self.m = []

    def vert(self, co, wg="root"):
        if isinstance(wg, str):
            wg = {wg: 1.0}
        self.v.append((float(co[0]), float(co[1]), float(co[2])))
        self.w.append({k: float(x) for k, x in wg.items()})
        return len(self.v) - 1

    def face(self, ids, mat):
        out = []
        for i in ids:
            if not out or out[-1] != i:
                out.append(i)
        if len(out) > 1 and out[0] == out[-1]:
            out.pop()
        if len(out) < 3:
            return
        self.f.append(tuple(out))
        self.m.append(MI[mat])

    def grid(self, ids, mat, flip=False):
        for i in range(len(ids) - 1):
            for j in range(len(ids[0]) - 1):
                q = (ids[i][j], ids[i][j + 1], ids[i + 1][j + 1], ids[i + 1][j])
                self.face(q[::-1] if flip else q, mat)

    def to_object(self, name, mats):
        me = bpy.data.meshes.new(name)
        me.from_pydata(self.v, [], self.f)
        me.update()
        for p, mi in zip(me.polygons, self.m):
            p.material_index = mi
        bm = bmesh.new()
        bm.from_mesh(me)
        bmesh.ops.recalc_face_normals(bm, faces=list(bm.faces))
        bm.to_mesh(me)
        bm.free()
        ob = bpy.data.objects.new(name, me)
        bpy.context.scene.collection.objects.link(ob)
        for m in mats:
            ob.data.materials.append(m)
        gdata = {}
        for i, wg in enumerate(self.w):
            tot = sum(w for w in wg.values() if w > 0.0)
            if tot <= 0.0:
                gdata.setdefault("root", []).append((i, 1.0))
                continue
            for g, w in wg.items():
                if w > 1e-4:
                    gdata.setdefault(g, []).append((i, w / tot))
        for g, items in gdata.items():
            vg = ob.vertex_groups.new(name=g)
            for i, w in items:
                vg.add([i], w, "REPLACE")
        return ob


# ----------------------------------------------------------------------------- 原语

def ellipsoid(mb, c, r, mat, wg, seg=10, rings=6, rot=None):
    """椭球（极轴 +z，可 rot 定向）。r 为标量或 (rx, ry, rz)。"""
    if isinstance(r, (int, float)):
        r = (r, r, r)
    c = Vector(c)

    def P(x, y, z):
        v = Vector((x * r[0], y * r[1], z * r[2]))
        if rot is not None:
            v = rot @ v
        return c + v

    rows = []
    for i in range(1, rings):
        th = math.pi * i / rings
        sz, sr = math.cos(th), math.sin(th)
        rows.append([mb.vert(P(sr * math.cos(2 * math.pi * s / seg), sr * math.sin(2 * math.pi * s / seg), sz), wg)
                     for s in range(seg)])
    top = mb.vert(P(0, 0, 1), wg)
    bot = mb.vert(P(0, 0, -1), wg)
    for i in range(len(rows) - 1):
        for s in range(seg):
            s2 = (s + 1) % seg
            mb.face((rows[i][s], rows[i][s2], rows[i + 1][s2], rows[i + 1][s]), mat)
    for s in range(seg):
        s2 = (s + 1) % seg
        mb.face((top, rows[0][s2], rows[0][s]), mat)
        mb.face((bot, rows[-1][s2], rows[-1][s]), mat)


def sweep(mb, pts, radii, mat, wg, sides=8, up=(0, 0, 1)):
    """沿折线扫掠椭圆截面管（两端 ngon 封口）。
    radii[i] = (r_side, r_up) 或标量；wg = 单值 / 每点 list / callable(i, p)。"""
    pts = [Vector(p) for p in pts]
    n = len(pts)
    upv0 = Vector(up).normalized()
    rows = []
    for i in range(n):
        a = pts[max(i - 1, 0)]
        b = pts[min(i + 1, n - 1)]
        t = b - a
        if t.length < 1e-9:
            t = Vector((1, 0, 0))
        t.normalize()
        u = upv0
        if abs(t.dot(u)) > 0.97:
            u = Vector((0, 1, 0)) if abs(t.y) < 0.9 else Vector((1, 0, 0))
        s_ax = u.cross(t).normalized()
        v_ax = t.cross(s_ax).normalized()
        rr = radii[i]
        ry, rz = (rr, rr) if isinstance(rr, (int, float)) else rr
        w = wg(i, pts[i]) if callable(wg) else (wg[i] if isinstance(wg, list) else wg)
        row = []
        for k in range(sides):
            th = 2 * math.pi * k / sides
            row.append(mb.vert(pts[i] + s_ax * (ry * math.cos(th)) + v_ax * (rz * math.sin(th)), w))
        rows.append(row)
    for i in range(n - 1):
        for k in range(sides):
            k2 = (k + 1) % sides
            mb.face((rows[i][k], rows[i][k2], rows[i + 1][k2], rows[i + 1][k]), mat)
    mb.face(tuple(rows[0]), mat)
    mb.face(tuple(rows[-1][::-1]), mat)


def shell(mb, top, bot, mat, wg_fn):
    """闭合薄壳：top/bot 同拓扑二维点阵；厚度为 0 的边界共享顶点 + 自动缝合边缘。"""
    ni, nj = len(top), len(top[0])
    T = [[None] * nj for _ in range(ni)]
    B = [[None] * nj for _ in range(ni)]
    for i in range(ni):
        for j in range(nj):
            pt = Vector(top[i][j])
            pb = Vector(bot[i][j])
            wg = wg_fn(pt, i, j)
            T[i][j] = mb.vert(pt, wg)
            B[i][j] = T[i][j] if (pt - pb).length < 1e-7 else mb.vert(pb, wg)
    for i in range(ni - 1):
        for j in range(nj - 1):
            mb.face((T[i][j], T[i + 1][j], T[i + 1][j + 1], T[i][j + 1]), mat)
            mb.face((B[i][j], B[i][j + 1], B[i + 1][j + 1], B[i + 1][j]), mat)

    def rim(a, b):
        if T[a[0]][a[1]] == B[a[0]][a[1]] and T[b[0]][b[1]] == B[b[0]][b[1]]:
            return
        mb.face((T[a[0]][a[1]], T[b[0]][b[1]], B[b[0]][b[1]], B[a[0]][a[1]]), mat)

    for j in range(nj - 1):
        rim((0, j), (0, j + 1))
        rim((ni - 1, j), (ni - 1, j + 1))
    for i in range(ni - 1):
        rim((i, 0), (i + 1, 0))
        rim((i, nj - 1), (i + 1, nj - 1))


def revolve(mb, profile, mat, wg, seg=16, center=(0.0, 0.0), flute=None):
    """绕 z 轴旋转 profile=[(r, z), ...]（首尾 r=0 为极点，闭合）。flute(phi, r, z)->(r, z)。"""
    cx, cy = center
    cols = []
    for (r, z) in profile:
        if r < 1e-6:
            cols.append(mb.vert((cx, cy, z), wg))
        else:
            row = []
            for k in range(seg):
                phi = 2 * math.pi * k / seg
                rr, zz = flute(phi, r, z) if flute else (r, z)
                row.append(mb.vert((cx + rr * math.cos(phi), cy + rr * math.sin(phi), zz), wg))
            cols.append(row)
    for i in range(len(cols) - 1):
        A, B = cols[i], cols[i + 1]
        if isinstance(A, int) and isinstance(B, list):
            for k in range(seg):
                mb.face((A, B[k], B[(k + 1) % seg]), mat)
        elif isinstance(A, list) and isinstance(B, int):
            for k in range(seg):
                mb.face((A[k], A[(k + 1) % seg], B), mat)
        elif isinstance(A, list) and isinstance(B, list):
            for k in range(seg):
                k2 = (k + 1) % seg
                mb.face((A[k], A[k2], B[k2], B[k]), mat)


def wing_wg(y, sd_edges, bnames):
    """按 |y| 分段线性混合：bnames = [root 以外沿展向的骨名或 None...]，sd_edges 为分段边界。
    例：bnames=['wing_%s1','wing_%s2','wing_%s3'] 时按 edges=[e0,e1,e2,e3] 混合 root→1→2→3。"""
    a = abs(y)
    sd = "L" if y >= 0 else "R"
    names = [None if b is None else (b % sd if "%s" in b else b) for b in bnames]
    e = sd_edges
    if a <= e[0]:
        return {"root": 1.0}
    for k in range(len(names)):
        if a <= e[k + 1]:
            f = (a - e[k]) / max(e[k + 1] - e[k], 1e-6)
            prev = "root" if k == 0 else names[k - 1]
            return {prev: 1.0 - f, names[k]: f}
    return {names[-1]: 1.0}


# ----------------------------------------------------------------------------- 重采样工具

def cr_pts(ctrl, n):
    """Catmull-Rom 重采样折线控制点 ctrl → n+1 点。"""
    out = []
    m = len(ctrl) - 1
    for i in range(n + 1):
        u = i / n * m
        k = min(int(u), m - 1)
        t = u - k
        p0 = Vector(ctrl[max(k - 1, 0)])
        p1 = Vector(ctrl[k])
        p2 = Vector(ctrl[k + 1])
        p3 = Vector(ctrl[min(k + 2, m)])
        v = 0.5 * ((2 * p1) + (-p0 + p2) * t + (2 * p0 - 5 * p1 + 4 * p2 - p3) * t * t
                   + (-p0 + 3 * p1 - 3 * p2 + p3) * t * t * t)
        out.append(tuple(v))
    return out


def lerp_radii(radii, n):
    m = len(radii) - 1
    out = []
    for i in range(n + 1):
        u = i / n * m
        k = min(int(u), m - 1)
        t = u - k
        a, b = radii[k], radii[k + 1]
        if isinstance(a, (int, float)):
            a = (a, a)
        if isinstance(b, (int, float)):
            b = (b, b)
        out.append((lerp(a[0], b[0], t), lerp(a[1], b[1], t)))
    return out


def resample_wg(wg_ctrl, n):
    """权重控制点 list（每项 dict 或 str）按位置线性混合采样 n+1 份。"""
    m = len(wg_ctrl) - 1
    norm = []
    for w in wg_ctrl:
        if isinstance(w, str):
            w = {w: 1.0}
        norm.append(w)
    out = []
    for i in range(n + 1):
        u = i / n * m
        k = min(int(u), m - 1)
        t = u - k
        d = {}
        for g, w in norm[k].items():
            d[g] = d.get(g, 0.0) + w * (1.0 - t)
        for g, w in norm[k + 1].items():
            d[g] = d.get(g, 0.0) + w * t
        out.append({g: w for g, w in d.items() if w > 1e-4})
    return out


# ----------------------------------------------------------------------------- 1. 绿海龟 turtle

def geo_turtle(hi):
    mb = ExMB()
    # ---- 心形背甲穹顶（fin 槽：放射盾片材质）
    nt, ns = (28, 20) if hi else (16, 13)
    top, bot = [], []
    for i in range(nt + 1):
        t = i / nt
        x = 0.27 - 0.66 * t
        hw = max(0.27 * (math.sin(math.pi * (t ** 0.78)) ** 0.60), 0.0025)
        hh = max(0.158 * (math.sin(math.pi * (t ** 0.85)) ** 0.55), 0.0012)
        rt_, rb_ = [], []
        for j in range(ns + 1):
            s = -1.0 + 2.0 * j / ns
            q = math.sqrt(max(0.0, 1.0 - s * s))
            rt_.append((x, s * hw, 0.015 + hh * q * (1.0 - 0.22 * s * s)))
            rb_.append((x, s * hw, 0.015 - max(0.040 * q * (math.sin(math.pi * t) ** 0.35), 0.0010)))
        top.append(rt_)
        bot.append(rb_)
    shell(mb, top, bot, "fin", lambda p, i, j: "root")

    # ---- 腹甲（tail 槽：黄白盾片）
    ellipsoid(mb, (-0.06, 0.0, -0.020), (0.285, 0.215, 0.052), "tail", "root",
              seg=24 if hi else 18, rings=12 if hi else 9)

    # ---- 颈 + 头 + 吻（body 槽，随 neck 骨）
    n = 12 if hi else 6
    neck_c = [(0.17, 0, 0.025), (0.24, 0, 0.040), (0.31, 0, 0.058), (0.375, 0, 0.070)]
    sweep(mb, cr_pts(neck_c, n), lerp_radii([(0.072, 0.060), (0.058, 0.052), (0.052, 0.048), (0.050, 0.046)], n),
          "body", "neck", sides=14 if hi else 10)
    ellipsoid(mb, (0.412, 0.0, 0.086), (0.076, 0.052, 0.050), "body", "neck", seg=20 if hi else 16, rings=11 if hi else 8)
    ellipsoid(mb, (0.474, 0.0, 0.072), (0.038, 0.035, 0.031), "body", "neck", seg=14 if hi else 10, rings=8 if hi else 5)
    for sd in (1.0, -1.0):
        ellipsoid(mb, (0.438, sd * 0.041, 0.108), 0.0138, "eye", "neck", seg=12 if hi else 8, rings=7 if hi else 5,
                  rot=rot_to((0.25, sd * 0.90, 0.35)))

    # ---- 前鳍（长桨，后掠；flipper_L / flipper_R）
    for sd in (1.0, -1.0):
        wg = "flipper_L" if sd > 0 else "flipper_R"
        n = 12 if hi else 8
        ctrl = [(0.155, sd * 0.195, 0.012), (0.128, sd * 0.270, 0.000), (0.070, sd * 0.340, -0.012),
                (-0.005, sd * 0.385, -0.020), (-0.078, sd * 0.392, -0.022), (-0.135, sd * 0.362, -0.016)]
        radii = [(0.050, 0.032), (0.064, 0.028), (0.068, 0.022), (0.060, 0.017), (0.044, 0.012), (0.024, 0.008), (0.004, 0.003)]
        sweep(mb, cr_pts(ctrl, n), lerp_radii(radii, n), "body", wg, sides=12 if hi else 9, up=(0, 0, 1))

    # ---- 后鳍（短圆桨；hind_L / hind_R）
    for sd in (1.0, -1.0):
        wg = "hind_L" if sd > 0 else "hind_R"
        n = 10 if hi else 7
        ctrl = [(-0.295, sd * 0.110, -0.010), (-0.355, sd * 0.165, -0.014), (-0.425, sd * 0.178, -0.018),
                (-0.482, sd * 0.148, -0.014)]
        radii = [(0.042, 0.024), (0.056, 0.020), (0.050, 0.015), (0.030, 0.009), (0.005, 0.003)]
        sweep(mb, cr_pts(ctrl, n), lerp_radii(radii, n), "body", wg, sides=10 if hi else 8, up=(0, 0, 1))

    # ---- 短尾
    n = 8 if hi else 5
    sweep(mb, cr_pts([(-0.365, 0, 0.0), (-0.435, 0, -0.004), (-0.525, 0, -0.012)], n),
          lerp_radii([(0.046, 0.036), (0.028, 0.022), (0.006, 0.005)], n), "body", "root",
          sides=10 if hi else 8, up=(0, 0, 1))
    return mb


BONES_TURTLE = [
    ("root", (-0.08, 0, 0.02), (0.10, 0, 0.02), None),
    ("neck", (0.165, 0, 0.028), (0.375, 0, 0.070), "root"),
    ("flipper_L", (0.155, 0.195, 0.012), (0.0, 0.385, -0.020), "root"),
    ("flipper_R", (0.155, -0.195, 0.012), (0.0, -0.385, -0.020), "root"),
    ("hind_L", (-0.295, 0.110, -0.010), (-0.425, 0.178, -0.018), "root"),
    ("hind_R", (-0.295, -0.110, -0.010), (-0.425, -0.178, -0.018), "root"),
]


# ----------------------------------------------------------------------------- 2. 蝠鲼 manta

def geo_manta(hi):
    mb = ExMB()
    NS, NC = (30, 16) if hi else (18, 11)
    W = 1.20

    def plan(s):
        mid = 0.03 - 0.10 * s * s
        half = max(0.5 * (0.74 - 0.28 * s * s) * ((1.0 - s * s) ** 0.42), 0.010)
        return mid, half

    top, bot = [], []
    for i in range(NS + 1):
        s = -1.0 + 2.0 * i / NS
        mid, half = plan(s)
        T = 0.085 * ((1 - s * s) ** 0.85) + 0.045 * ((1 - s * s) ** 3.0)
        rt_, rb_ = [], []
        for j in range(NC + 1):
            c = j / NC
            x = mid - half + 2 * half * c
            p = (math.sin(math.pi * c) ** 0.6) * (1 - 0.35 * c)
            bulge = 0.026 * math.exp(-(s * W / 0.17) ** 2) * (math.sin(math.pi * c) ** 0.6)
            rt_.append((x, s * W, p * T * 0.62 + bulge))
            rb_.append((x, s * W, -p * T * 0.38))
        top.append(rt_)
        bot.append(rb_)
    wg_wing = lambda p, i, j: wing_wg(p.y, (0.04, 0.40, 0.80, 1.20), ["wing_%s1", "wing_%s2", "wing_%s3"])
    shell(mb, top, bot, "body", wg_wing)

    # ---- 头鳍（两条卷曲的头叶）
    for sd in (1.0, -1.0):
        n = 10 if hi else 6
        ctrl = [(0.30, sd * 0.090, 0.036), (0.375, sd * 0.130, 0.032), (0.455, sd * 0.150, 0.020), (0.505, sd * 0.136, 0.006)]
        radii = [(0.028, 0.030), (0.036, 0.027), (0.032, 0.018), (0.018, 0.008), (0.004, 0.002)]
        sweep(mb, cr_pts(ctrl, n), lerp_radii(radii, n), "body", "root", sides=12 if hi else 8, up=(0, 0, 1))

    # ---- 眼
    for sd in (1.0, -1.0):
        ellipsoid(mb, (0.332, sd * 0.146, 0.046), 0.019, "eye", "root", seg=12 if hi else 10, rings=7 if hi else 5,
                  rot=rot_to((0.30, sd * 0.60, 0.75)))

    # ---- 鞭尾（tail1/tail2）
    n = 12 if hi else 8
    sweep(mb, cr_pts([(-0.295, 0, 0.004), (-0.40, 0, 0.006), (-0.50, 0, 0.009), (-0.615, 0, 0.014)], n),
          lerp_radii([(0.034, 0.027), (0.019, 0.016), (0.010, 0.009), (0.0025, 0.0025)], n),
          "body", resample_wg(["tail1", {"tail1": 0.5, "tail2": 0.5}, "tail2"], n),
          sides=10 if hi else 8, up=(0, 0, 1))
    # 尾基小背鳍
    n = 5 if hi else 3
    sweep(mb, cr_pts([(-0.262, 0, 0.030), (-0.300, 0, 0.076)], n),
          lerp_radii([(0.050, 0.009), (0.010, 0.004)], n), "fin", "root", sides=8 if hi else 6, up=(0, 0, 1))
    return mb


BONES_MANTA = [
    ("root", (0.02, 0, 0.0), (0.10, 0, 0.0), None),
    ("wing_L1", (0.02, 0.04, 0.0), (0.00, 0.40, 0.0), "root"),
    ("wing_L2", (0.00, 0.40, 0.0), (-0.04, 0.80, 0.0), "wing_L1"),
    ("wing_L3", (-0.04, 0.80, 0.0), (-0.10, 1.20, 0.0), "wing_L2"),
    ("wing_R1", (0.02, -0.04, 0.0), (0.00, -0.40, 0.0), "root"),
    ("wing_R2", (0.00, -0.40, 0.0), (-0.04, -0.80, 0.0), "wing_R1"),
    ("wing_R3", (-0.04, -0.80, 0.0), (-0.10, -1.20, 0.0), "wing_R2"),
    ("tail1", (-0.30, 0, 0.005), (-0.46, 0, 0.008), "root"),
    ("tail2", (-0.46, 0, 0.008), (-0.615, 0, 0.014), "tail1"),
]


# ----------------------------------------------------------------------------- 3. 刺鳐 stingray

def geo_stingray(hi):
    mb = ExMB()
    NS, NJ = (28, 18) if hi else (20, 14)
    X0, X1, XW, HW = -0.34, 0.36, -0.02, 0.50
    tw = (XW - X0) / (X1 - X0)

    def hw_at(t):
        if t <= tw:
            u = t / tw
            return HW * (math.sin(math.pi * 0.5 * u) ** 0.85)
        u = (t - tw) / (1 - tw)
        return HW * (math.cos(math.pi * 0.5 * u) ** 0.95)

    top, bot = [], []
    for i in range(NS + 1):
        t = i / NS
        x = X0 + (X1 - X0) * t
        hw = max(hw_at(t), 0.008)
        T = 0.078 * (math.sin(math.pi * (0.025 + 0.95 * t)) ** 0.45)
        rt_, rb_ = [], []
        for j in range(NJ + 1):
            s = -1.0 + 2.0 * j / NJ
            q = math.sqrt(max(0.0, 1.0 - s * s))
            rt_.append((x, s * hw, T * 0.62 * q))
            rb_.append((x, s * hw, -T * 0.40 * q))
        top.append(rt_)
        bot.append(rb_)
    wg_wing = lambda p, i, j: wing_wg(p.y, (0.04, 0.27, 0.50), ["wing_%s1", "wing_%s2"])
    shell(mb, top, bot, "body", wg_wing)

    for sd in (1.0, -1.0):
        ellipsoid(mb, (0.130, sd * 0.077, 0.043), 0.0175, "eye", "root", seg=12 if hi else 10, rings=7 if hi else 5,
                  rot=rot_to((0.30, sd * 0.50, 0.80)))

    # r6：鞭尾加长 —— 体盘长 0.70（x∈[-0.34, 0.36]），尾自盘后 -0.34 伸到 -1.46 = 1.12 = 1.60× 体盘长（真实蓝斑条尾魟 1.5–2×）
    n = 22 if hi else 12
    sweep(mb, cr_pts([(-0.32, 0, 0.002), (-0.62, 0, 0.010), (-0.98, 0, 0.026), (-1.30, 0.010, 0.044), (-1.46, 0.022, 0.052)], n),
          lerp_radii([(0.044, 0.032), (0.030, 0.022), (0.015, 0.011), (0.009, 0.007), (0.0022, 0.0022)], n),
          "body", resample_wg(["tail1", {"tail1": 0.45, "tail2": 0.55}, "tail2"], n),
          sides=10 if hi else 8, up=(0, 0, 1))
    # 尾基背鳍褶
    n = 5 if hi else 3
    sweep(mb, cr_pts([(-0.352, 0, 0.022), (-0.40, 0, 0.050)], n),
          lerp_radii([(0.036, 0.008), (0.006, 0.003)], n), "body", "tail1", sides=8 if hi else 5, up=(0, 0, 1))
    return mb


BONES_STINGRAY = [
    ("root", (0.0, 0, 0.0), (0.08, 0, 0.0), None),
    ("wing_L1", (0.0, 0.04, 0.0), (0.0, 0.27, 0.0), "root"),
    ("wing_L2", (0.0, 0.27, 0.0), (0.0, 0.50, 0.0), "wing_L1"),
    ("wing_R1", (0.0, -0.04, 0.0), (0.0, -0.27, 0.0), "root"),
    ("wing_R2", (0.0, -0.27, 0.0), (0.0, -0.50, 0.0), "wing_R1"),
    ("tail1", (-0.32, 0, 0.002), (-0.80, 0, 0.018), "root"),
    ("tail2", (-0.80, 0, 0.018), (-1.46, 0.022, 0.052), "tail1"),
]


# ----------------------------------------------------------------------------- 4. 水母 jelly

TENT_BONES = ["tentA", "tentB", "tentC", "tentD"]


def jelly_bell_profile(sub=1):
    """伞盖轮廓（外伞顶→伞缘→内伞顶）控制点做 Catmull-Rom 细分（每段插 sub 个点）。
    lo：33 环 × 48 段，伞缘 8 瓣浪边每瓣 6 段；hi：同 33 环 × 72 段（烘焙源）。"""
    ctrl = [(0.0, 0.465), (0.09, 0.457), (0.18, 0.428), (0.26, 0.372), (0.32, 0.296), (0.355, 0.213),
            (0.362, 0.148), (0.345, 0.090), (0.312, 0.062), (0.296, 0.070), (0.312, 0.105), (0.332, 0.160),
            (0.322, 0.232), (0.272, 0.312), (0.195, 0.372), (0.098, 0.404), (0.0, 0.414)]
    if sub <= 0:
        return ctrl
    out = [ctrl[0]]
    n = len(ctrl)
    for i in range(n - 1):
        p0 = ctrl[max(i - 1, 0)]
        p1 = ctrl[i]
        p2 = ctrl[i + 1]
        p3 = ctrl[min(i + 2, n - 1)]
        m1 = (0.5 * (p2[0] - p0[0]), 0.5 * (p2[1] - p0[1])) if i > 0 else (0.0, 0.0)
        m2 = (0.5 * (p3[0] - p1[0]), 0.5 * (p3[1] - p1[1])) if i + 1 < n - 1 else (0.0, 0.0)
        for j in range(1, sub + 1):
            t = j / (sub + 1.0)
            t2 = t * t
            t3 = t2 * t
            h00 = 2 * t3 - 3 * t2 + 1
            h10 = t3 - 2 * t2 + t
            h01 = -2 * t3 + 3 * t2
            h11 = t3 - t2
            r = h00 * p1[0] + h10 * m1[0] + h01 * p2[0] + h11 * m2[0]
            z = h00 * p1[1] + h10 * m1[1] + h01 * p2[1] + h11 * m2[1]
            out.append((max(0.0, r), z))
    out.append(ctrl[-1])
    return out


def geo_jelly(hi):
    mb = ExMB()
    seg = 72 if hi else 48          # lo 从 22 → 48 段：8 瓣浪边每瓣 6 段，伞缘不再折线化
    prof = jelly_bell_profile(1)    # 17 控制点 → 33 环（外伞 + 内伞）

    def flute(phi, r, z):
        k = clamp((0.20 - z) / 0.14)
        return r * (1.0 + 0.026 * math.sin(8.0 * phi) * k), z + 0.008 * math.sin(8.0 * phi + 0.6) * k

    revolve(mb, prof, "body", "root", seg=seg, flute=flute)

    # ---- 内伞核心（ring 槽：暖粉橙）
    ellipsoid(mb, (0.0, 0.0, 0.312), (0.150, 0.150, 0.085), "ring", "root",
              seg=22 if hi else 16, rings=11 if hi else 9)

    # ---- 口腕 8 条（fin 槽：淡粉紫，4 长 4 短）
    for k in range(8):
        ang = math.radians(22.5 + 45.0 * k)
        cx, cy = math.cos(ang), math.sin(ang)
        long_ = (k % 2 == 0)
        if long_:
            rz_ = [(0.050, 0.285), (0.078, 0.235), (0.060, 0.185), (0.090, 0.130), (0.070, 0.070), (0.095, 0.000), (0.075, -0.075)]
            rr_ = [0.036, 0.046, 0.035, 0.042, 0.032, 0.028, 0.010]
        else:
            rz_ = [(0.050, 0.285), (0.078, 0.240), (0.062, 0.195), (0.088, 0.150), (0.072, 0.108)]
            rr_ = [0.036, 0.044, 0.034, 0.030, 0.010]
        ctrl = [(r * cx, r * cy, z) for (r, z) in rz_]
        n = 12 if hi else 9
        sweep(mb, cr_pts(ctrl, n), lerp_radii(rr_, n), "fin", "root", sides=10 if hi else 8, up=(0, 0, 1))

    # ---- 16 条细触手（按象限归 4 根触手骨）
    n = 9 if hi else 6
    for k in range(16):
        ang = 2 * math.pi * (k + 0.5) / 16.0
        q = int((ang / (math.pi * 0.5)) % 4.0)
        wg = TENT_BONES[q]
        long_ = (k % 2 == 0)
        L = 0.52 if long_ else 0.20
        r0, z0 = 0.338, 0.085
        ctrl = []
        for u in (0.0, 0.25, 0.5, 0.75, 1.0):
            rr = r0 + (0.015 + 0.040 * u) * u + 0.018 * math.sin(7.0 * u + k * 1.3) * u
            aa = ang + 0.30 * u * u
            ctrl.append((rr * math.cos(aa), rr * math.sin(aa), z0 - L * (u ** 0.95)))
        radii = [(0.0125 * ((1 - u) ** 0.55) + 0.0028) for u in [i / 4 for i in range(5)]]
        sweep(mb, cr_pts(ctrl, n), lerp_radii(radii, n), "fin", wg, sides=6 if hi else 5, up=(0, 0, 1))
    return mb


BONES_JELLY = [
    ("root", (0.0, 0.0, 0.10), (0.0, 0.0, 0.32), None),
    ("tentA", (0.17, 0.17, 0.070), (0.20, 0.20, -0.30), "root"),
    ("tentB", (-0.17, 0.17, 0.070), (-0.20, 0.20, -0.30), "root"),
    ("tentC", (-0.17, -0.17, 0.070), (-0.20, -0.20, -0.30), "root"),
    ("tentD", (0.17, -0.17, 0.070), (0.20, -0.20, -0.30), "root"),
]


# ----------------------------------------------------------------------------- 5. 章鱼 octopus

OCT_ANG = [22.5 + 45.0 * k for k in range(8)]
OCT_LEN = [0.40, 0.34, 0.44, 0.30, 0.37, 0.29, 0.42, 0.33]
OCT_LAT = [0.05, -0.06, 0.07, -0.05, 0.06, -0.07, 0.05, -0.055]


def oct_arm_point(k, u):
    phi = math.radians(OCT_ANG[k])
    cx, cy = math.cos(phi), math.sin(phi)
    tx, ty = -cy, cx
    L, A = OCT_LEN[k], OCT_LAT[k]
    r = 0.062 + L * (u ** 0.92)
    lat = A * math.sin(math.pi * 1.15 * u + 0.4 * k) * (u ** 0.8)
    zz = -0.018 - 0.075 * math.sin(math.pi * min(u * 0.9, 1.0)) + 0.030 * u * u
    return (0.05 + r * cx + lat * tx, r * cy + lat * ty, zz)


def oct_arm_wg(k, u):
    if u < 0.36:
        return {"arm%d_1" % (k + 1): 1.0}
    if u < 0.64:
        f = (u - 0.36) / 0.28
        return {"arm%d_1" % (k + 1): 1.0 - f, "arm%d_2" % (k + 1): f}
    return {"arm%d_2" % (k + 1): 1.0}


def geo_octopus(hi):
    mb = ExMB()
    sg = 24 if hi else 14
    # 外套膜（圆鼓 + 后端球囊）
    ellipsoid(mb, (-0.215, 0.0, 0.045), (0.165, 0.126, 0.118), "body", "root", seg=sg, rings=14 if hi else 8)
    ellipsoid(mb, (-0.322, 0.0, 0.060), (0.078, 0.072, 0.064), "body", "root", seg=sg - 4, rings=10 if hi else 6)
    # 头 + 腕冠
    ellipsoid(mb, (-0.045, 0.0, 0.028), (0.105, 0.100, 0.088), "body", "head", seg=sg, rings=14 if hi else 8)
    ellipsoid(mb, (0.048, 0.0, -0.012), (0.086, 0.096, 0.056), "body", "head", seg=sg - 4, rings=10 if hi else 6)
    for sd in (1.0, -1.0):
        ellipsoid(mb, (0.012, sd * 0.079, 0.074), (0.031, 0.031, 0.029), "eye", "head", seg=16 if hi else 9, rings=9 if hi else 5,
                  rot=rot_to((0.35, sd * 0.80, 0.45)))

    uu_hi = [0.0, 0.12, 0.25, 0.38, 0.5, 0.62, 0.75, 0.87, 1.0]
    uu_lo = [0.0, 0.16, 0.33, 0.5, 0.66, 0.83, 1.0]
    uu = uu_hi if hi else uu_lo
    for k in range(8):
        pts = [oct_arm_point(k, u) for u in uu]
        radii = [0.042 * ((1 - u) ** 0.85) + 0.0045 for u in uu]
        wgs = [oct_arm_wg(k, u) for u in uu]
        sweep(mb, pts, radii, "body", wgs, sides=12 if hi else 7, up=(0, 0, 1))
        # 吸盘（腹侧单排，tail 槽）
        ns = 8 if hi else 6
        for q in range(ns):
            u = 0.14 + 0.60 * q / max(ns - 1, 1)
            px, py, zz = oct_arm_point(k, u)
            ar = 0.042 * ((1 - u) ** 0.85) + 0.0045
            sr = max(ar * 0.60, 0.006)
            ellipsoid(mb, (px, py, zz - ar * 0.86), (sr, sr, sr * 0.52), "tail", oct_arm_wg(k, u),
                      seg=6 if hi else 5, rings=4 if hi else 3)
    return mb


BONES_OCTOPUS = [("root", (-0.20, 0, 0.04), (-0.32, 0, 0.05), None),
                 ("head", (-0.10, 0, 0.03), (0.05, 0, 0.02), "root")]
for _k in range(8):
    _p0 = oct_arm_point(_k, 0.0)
    _pm = oct_arm_point(_k, 0.5)
    _p1 = oct_arm_point(_k, 1.0)
    BONES_OCTOPUS.append(("arm%d_1" % (_k + 1), _p0, _pm, "head"))
    BONES_OCTOPUS.append(("arm%d_2" % (_k + 1), _pm, _p1, "arm%d_1" % (_k + 1)))


# ----------------------------------------------------------------------------- 6. 鱿鱼 squid

def geo_squid(hi):
    mb = ExMB()
    sg = 20 if hi else 14
    xs = [-0.45, -0.415, -0.36, -0.29, -0.21, -0.13, -0.05, 0.03, 0.09, 0.125]
    rs = [(0.005, 0.005), (0.018, 0.020), (0.038, 0.042), (0.058, 0.064), (0.074, 0.081), (0.084, 0.092),
          (0.088, 0.096), (0.086, 0.093), (0.078, 0.084), (0.070, 0.076)]
    if not hi:
        xs = [-0.45, -0.40, -0.33, -0.24, -0.14, -0.04, 0.05, 0.125]
        rs = [(0.005, 0.005), (0.020, 0.022), (0.042, 0.046), (0.062, 0.068), (0.080, 0.088), (0.088, 0.096), (0.084, 0.090), (0.072, 0.078)]
    sweep(mb, [(x, 0.0, 0.0) for x in xs], rs, "body", "mantle", sides=sg, up=(0, 0, 1))

    # 菱形尾鳍（fin 槽）
    for sd in (1.0, -1.0):
        NS, NC = (7, 7) if hi else (5, 5)
        top, bot = [], []
        for i in range(NS + 1):
            s = i / NS
            y = sd * (0.035 + (0.205 - 0.035) * s)
            cx = -0.325 - 0.035 * s
            hc = max(0.145 * ((1.0 - s) ** 0.80) * (1.0 - 0.18 * s), 0.010)
            rt_, rb_ = [], []
            for j in range(NC + 1):
                c = j / NC
                x = cx + (2 * c - 1) * hc
                th = 0.012 * (1.0 - s * 0.92) * (0.15 + math.sin(math.pi * c)) if i < NS else 0.0
                rt_.append((x, y, th))
                rb_.append((x, y, -th))
            top.append(rt_)
            bot.append(rb_)
        shell(mb, top, bot, "fin", lambda p, i, j, n=("fin_L" if sd > 0 else "fin_R"): n)

    ellipsoid(mb, (0.180, 0.0, 0.0), (0.075, 0.072, 0.070), "body", "root", seg=sg, rings=12 if hi else 9)
    for sd in (1.0, -1.0):
        ellipsoid(mb, (0.195, sd * 0.058, 0.010), 0.034, "eye", "root", seg=16 if hi else 12, rings=9 if hi else 6,
                  rot=rot_to((0.25, sd * 0.90, 0.20)))

    # 8 条短腕（arms 骨）
    uu = [0.0, 0.22, 0.45, 0.68, 0.86, 1.0] if hi else [0.0, 0.25, 0.5, 0.75, 1.0]
    for k in range(8):
        ph = math.radians(22.5 + 45.0 * k)
        cy, cz = math.cos(ph), math.sin(ph)
        pts, radii = [], []
        for u in uu:
            x = 0.235 + 0.185 * u
            rr = 0.042 + 0.052 * (u ** 0.7) + 0.010 * math.sin(math.pi * u)
            pts.append((x, rr * cy * 0.95, rr * cz - 0.012 * u))
            radii.append(0.025 * ((1 - u) ** 0.8) + 0.004)
        sweep(mb, pts, radii, "body", "arms", sides=10 if hi else 8, up=(0, 0, 1))

    # 2 条长触腕（tent_L / tent_R）
    for sd in (1.0, -1.0):
        n = 10 if hi else 8
        ctrl = [(0.225, sd * 0.040, -0.038), (0.30, sd * 0.070, -0.048), (0.38, sd * 0.086, -0.044),
                (0.445, sd * 0.092, -0.038), (0.50, sd * 0.090, -0.032), (0.548, sd * 0.086, -0.030)]
        radii = [0.016, 0.013, 0.011, 0.014, 0.022, 0.023, 0.004]
        sweep(mb, cr_pts(ctrl, n), lerp_radii(radii, n), "body", "tent_L" if sd > 0 else "tent_R",
              sides=10 if hi else 8, up=(0, 0, 1))
    return mb


BONES_SQUID = [
    ("root", (0.0, 0, 0.0), (0.08, 0, 0.0), None),
    ("mantle", (0.12, 0, 0.0), (-0.44, 0, 0.0), "root"),
    ("fin_L", (-0.27, 0.04, 0.0), (-0.35, 0.205, 0.0), "root"),
    ("fin_R", (-0.27, -0.04, 0.0), (-0.35, -0.205, 0.0), "root"),
    ("arms", (0.235, 0, 0.0), (0.42, 0, 0.0), "root"),
    ("tent_L", (0.225, 0.04, -0.038), (0.52, 0.09, -0.032), "root"),
    ("tent_R", (0.225, -0.04, -0.038), (0.52, -0.09, -0.032), "root"),
]


# ----------------------------------------------------------------------------- 7. 海马 seahorse

SEA_C = (-0.030, -0.330)


def sea_spiral(t):
    """t=0 尾尖（卷在里）→ t=1 尾根。"""
    th = math.radians(395.0 - 300.0 * t)
    R = 0.024 + 0.091 * t
    return (SEA_C[0] + R * math.cos(th), 0.0, SEA_C[1] + R * math.sin(th))


def sea_spiral_tube(t):
    return 0.010 + (0.044 - 0.010) * (t ** 0.85)


def sea_spiral_wg(t):
    def bl(a, b, f):
        return {a: 1.0 - f, b: f}
    if t < 0.30:
        return {"tail_3": 1.0}
    if t < 0.42:
        return bl("tail_3", "tail_2", (t - 0.30) / 0.12)
    if t < 0.62:
        return {"tail_2": 1.0}
    if t < 0.74:
        return bl("tail_2", "tail_1", (t - 0.62) / 0.12)
    if t < 0.86:
        return {"tail_1": 1.0}
    return bl("tail_1", "root", (t - 0.86) / 0.14)


SEA_TRUNK = [(-0.045, 0.0, -0.225, 0.042), (-0.075, 0.0, -0.180, 0.058), (-0.072, 0.0, -0.130, 0.078),
             (-0.042, 0.0, -0.085, 0.092), (0.002, 0.0, -0.045, 0.080), (0.020, 0.0, 0.000, 0.062),
             (0.006, 0.0, 0.050, 0.050), (-0.020, 0.0, 0.100, 0.044), (-0.035, 0.0, 0.150, 0.046),
             (-0.030, 0.0, 0.192, 0.056), (0.005, 0.0, 0.222, 0.062), (0.045, 0.0, 0.230, 0.060),
             (0.085, 0.0, 0.212, 0.044), (0.115, 0.0, 0.198, 0.024), (0.165, 0.0, 0.190, 0.017),
             (0.215, 0.0, 0.186, 0.019), (0.232, 0.0, 0.185, 0.007)]


def geo_seahorse(hi):
    mb = ExMB()
    nsp = 18 if hi else 11
    pts, radii, wgs = [], [], []
    for i in range(nsp + 1):
        t = i / nsp * 0.985
        pts.append(sea_spiral(t))
        r = sea_spiral_tube(t)
        radii.append((r, r * 0.74))
        wgs.append(sea_spiral_wg(t))
    for (x, y, z, r) in SEA_TRUNK:
        pts.append((x, y, z))
        radii.append((r, r * 0.72))
        wgs.append("root" if z < 0.175 else "head")
    sweep(mb, pts, radii, "body", wgs, sides=20 if hi else 14, up=(0, 1, 0))

    # 头顶冠（3 根小棘）
    for (p0, p1, r0) in [((0.032, 0, 0.270), (0.004, 0, 0.348), 0.020),
                         ((0.052, 0, 0.278), (0.050, 0, 0.342), 0.016),
                         ((0.072, 0, 0.268), (0.090, 0, 0.318), 0.012)]:
        n = 4 if hi else 3
        sweep(mb, cr_pts([p0, ((p0[0] + p1[0]) * 0.5, 0, (p0[2] + p1[2]) * 0.5 + 0.004), p1], n),
              lerp_radii([(r0, r0 * 0.8), (0.0025, 0.0025)], n), "body", "head", sides=8 if hi else 7, up=(0, 1, 0))

    # 眼
    for sd in (1.0, -1.0):
        ellipsoid(mb, (0.055, sd * 0.046, 0.238), 0.0145, "eye", "head", seg=12 if hi else 9, rings=7 if hi else 5,
                  rot=rot_to((0.30, sd * 0.85, 0.30)))

    # 背鳍（fin 槽，扇面薄壳）
    NR, NC = (10, 8) if hi else (8, 6)
    top, bot = [], []
    for i in range(NR + 1):
        fi = i / NR
        zi = 0.068 - 0.112 * fi
        env = math.sin(math.pi * clamp((zi + 0.056) / 0.140)) ** 0.65
        bx = -0.038 + 1.6 * (zi - 0.010) ** 2
        rt_, rb_ = [], []
        for j in range(NC + 1):
            fj = j / NC
            x = bx - 0.072 * fj * (0.40 + 0.60 * env)
            ty = 0.0055 * math.sin(math.pi * fi) * (1.0 - fj)
            rt_.append((x, ty, zi))
            rb_.append((x, -ty, zi))
        top.append(rt_)
        bot.append(rb_)
    shell(mb, top, bot, "fin", lambda p, i, j: "fin")
    return mb


BONES_SEAHORSE = [
    ("root", (-0.050, 0, -0.225), (-0.018, 0, 0.060), None),
    ("head", (-0.028, 0, 0.190), (0.100, 0, 0.200), "root"),
    ("fin", (-0.042, 0, 0.010), (-0.115, 0, 0.030), "root"),
    ("tail_1", sea_spiral(1.0), sea_spiral(0.72), "root"),
    ("tail_2", sea_spiral(0.72), sea_spiral(0.45), "tail_1"),
    ("tail_3", sea_spiral(0.45), sea_spiral(0.0), "tail_2"),
]


# ----------------------------------------------------------------------------- 8. 螃蟹 crab

CRAB_LEG_X = [0.060, -0.040, -0.140, -0.240]


def crab_hw(t):
    return 0.36 * (math.sin(math.pi * (t ** 1.05)) ** 0.50)


def geo_crab(hi):
    mb = ExMB()
    NT, NS = (22, 15) if hi else (14, 11)
    top, bot = [], []
    for i in range(NT + 1):
        t = i / NT
        x = -0.36 + 0.60 * t
        hw = max(crab_hw(t), 0.008)
        hh = 0.115 * (math.sin(math.pi * (0.03 + 0.94 * t)) ** 0.42)
        hb = 0.040 * (math.sin(math.pi * (0.03 + 0.94 * t)) ** 0.35)
        rt_, rb_ = [], []
        for j in range(NS + 1):
            s = -1.0 + 2.0 * j / NS
            q = math.sqrt(max(0.0, 1.0 - s * s))
            rt_.append((x, s * hw, 0.012 + hh * q * (1.0 - 0.18 * s * s)))
            rb_.append((x, s * hw, 0.012 - hb * q))
        top.append(rt_)
        bot.append(rb_)
    shell(mb, top, bot, "body", lambda p, i, j: "root")

    # 前侧齿（每侧 4 枚）
    for sd in (1.0, -1.0):
        for (t, dx, dy) in [(0.80, 0.030, 0.030), (0.865, 0.026, 0.036), (0.92, 0.020, 0.040), (0.965, 0.014, 0.042)]:
            x0 = -0.36 + 0.60 * t
            hw = crab_hw(t)
            n = 4 if hi else 2
            p0 = (x0, sd * hw * 0.88, 0.020)
            p1 = (x0 + dx * 0.6, sd * (hw + dy * 0.6), 0.026)
            p2 = (x0 + dx, sd * (hw + dy), 0.022)
            sweep(mb, cr_pts([p0, p1, p2], n), lerp_radii([(0.020, 0.016), (0.0018, 0.0018)], n),
                  "body", "root", sides=8 if hi else 5, up=(0, 0, 1))

    # 眼柄 + 眼
    for sd in (1.0, -1.0):
        n = 5 if hi else 2
        sweep(mb, cr_pts([(0.185, sd * 0.090, 0.062), (0.215, sd * 0.100, 0.100), (0.238, sd * 0.104, 0.128)], n),
              lerp_radii([(0.019, 0.019), (0.014, 0.014), (0.013, 0.013)], n), "body", "root",
              sides=8 if hi else 6, up=(0, 0, 1))
        ellipsoid(mb, (0.247, sd * 0.105, 0.136), 0.022, "eye", "root", seg=14 if hi else 9, rings=8 if hi else 5,
                  rot=rot_to((0.55, sd * 0.35, 0.65)))

    # 螯 + 4 对步足
    for sd in (1.0, -1.0):
        wgc = "claw_L" if sd > 0 else "claw_R"
        n = 8 if hi else 4
        sweep(mb, cr_pts([(0.085, sd * 0.285, -0.012), (0.155, sd * 0.385, -0.004),
                          (0.235, sd * 0.435, 0.006), (0.320, sd * 0.395, 0.012)], n),
              lerp_radii([(0.034, 0.030), (0.042, 0.036), (0.046, 0.040), (0.048, 0.044)], n),
              "body", wgc, sides=14 if hi else 9, up=(0, 0, 1))
        ellipsoid(mb, (0.392, sd * 0.305, 0.014), (0.078, 0.062, 0.048), "body", wgc,
                  seg=16 if hi else 11, rings=9 if hi else 6)
        n = 6 if hi else 3
        sweep(mb, cr_pts([(0.435, sd * 0.285, 0.006), (0.490, sd * 0.232, 0.004), (0.512, sd * 0.168, 0.004)], n),
              lerp_radii([(0.036, 0.028), (0.026, 0.020), (0.004, 0.004)], n), "body", wgc,
              sides=12 if hi else 7, up=(0, 0, 1))
        sweep(mb, cr_pts([(0.418, sd * 0.255, 0.042), (0.478, sd * 0.205, 0.043), (0.506, sd * 0.150, 0.040)], n),
              lerp_radii([(0.030, 0.022), (0.021, 0.016), (0.004, 0.004)], n), "body", wgc,
              sides=12 if hi else 7, up=(0, 0, 1))
        wgl = "leg_L" if sd > 0 else "leg_R"
        for li, xb in enumerate(CRAB_LEG_X):
            tt = (xb + 0.36) / 0.60
            yb = crab_hw(tt) * 0.90
            sx = 0.012 * (li - 1.5)
            ctrl = [(xb, sd * yb, -0.004), (xb - 0.010 + sx, sd * (yb + 0.085), 0.048),
                    (xb - 0.022 + sx, sd * (yb + 0.150), 0.024), (xb - 0.040 + sx, sd * (yb + 0.175), -0.095)]
            n = 8 if hi else 4
            sweep(mb, cr_pts(ctrl, n), lerp_radii([(0.020, 0.018), (0.024, 0.021), (0.017, 0.015), (0.004, 0.003)], n),
                  "body", wgl, sides=10 if hi else 6, up=(0, 0, 1))
    return mb


BONES_CRAB = [
    ("root", (-0.05, 0, 0.03), (0.10, 0, 0.03), None),
    ("claw_L", (0.100, 0.290, -0.010), (0.440, 0.270, 0.014), "root"),
    ("claw_R", (0.100, -0.290, -0.010), (0.440, -0.270, 0.014), "root"),
    ("leg_L", (0.0, 0.290, 0.0), (-0.140, 0.420, -0.020), "root"),
    ("leg_R", (0.0, -0.290, 0.0), (-0.140, -0.420, -0.020), "root"),
]


# ----------------------------------------------------------------------------- 9. 虾 shrimp

# 体节 (x, z, r)：r 为基准半径 —— 2026-12 返工：整体 ×(1.36 宽, 1.42 高)，腹部拱起略加高，0.9m 游戏尺寸下轮廓清晰
SHRIMP_SPINE = [(0.42, 0.060, 0.026), (0.36, 0.055, 0.056), (0.27, 0.044, 0.068), (0.17, 0.036, 0.072),
                (0.07, 0.040, 0.070), (-0.03, 0.064, 0.066), (-0.13, 0.097, 0.060), (-0.23, 0.112, 0.052),
                (-0.32, 0.086, 0.042), (-0.39, 0.034, 0.030), (-0.43, -0.010, 0.018)]
SHRIMP_RW, SHRIMP_RH = 1.36, 1.42   # 左右 / 上下 增粗倍数


def geo_shrimp(hi):
    mb = ExMB()
    SG = 16 if hi else 12
    wgc = ["head", "head", "head", "head", "root", "root", "abd_1", "abd_1", "abd_2", "abd_2", "abd_2"]
    n = 18 if hi else 16
    pts = cr_pts([(x, 0.0, z) for (x, z, r) in SHRIMP_SPINE], n)
    radii = lerp_radii([(r * SHRIMP_RW, r * SHRIMP_RH) for (x, z, r) in SHRIMP_SPINE], n)
    wgs = resample_wg(wgc, n)
    sweep(mb, pts, radii, "body", wgs, sides=SG, up=(0, 0, 1))

    # 额剑（rostrum）：随头增粗上移（头背 z≈0.134），基部埋入头背
    n = 6 if hi else 5
    sweep(mb, cr_pts([(0.335, 0, 0.124), (0.43, 0, 0.136), (0.512, 0, 0.124)], n),
          lerp_radii([(0.027, 0.016), (0.020, 0.011), (0.004, 0.0025)], n), "body", "head",
          sides=10 if hi else 7, up=(0, 0, 1))

    # 长触须 ×2（展开 ×1.30，配合增粗的体）
    for sd in (1.0, -1.0):
        n = 16 if hi else 10
        ctrl = [(0.40, sd * 0.043, 0.078), (0.47, sd * 0.100, 0.096), (0.50, sd * 0.172, 0.086),
                (0.46, sd * 0.251, 0.056), (0.36, sd * 0.310, 0.028), (0.22, sd * 0.346, 0.010)]
        sweep(mb, cr_pts(ctrl, n), lerp_radii([0.008, 0.007, 0.006, 0.005, 0.0035, 0.0018], n), "fin", "head",
              sides=8 if hi else 6, up=(0, 0, 1))

    # 尾扇（3 叶，fin 槽）：展宽 ×1.25、加长 ×1.06
    base = Vector((-0.415, 0.0, -0.006))
    for (dx, dy, L, hw0) in [(-1.0, 0.0, 0.126, 0.047), (-0.89, 0.46, 0.117, 0.044), (-0.89, -0.46, 0.117, 0.044)]:
        d = Vector((dx, dy, -0.06)).normalized()
        perp = Vector((-d.y, d.x, 0.0)).normalized()
        up_ = d.cross(perp).normalized()
        NU = 6 if hi else 5
        NV = 6 if hi else 6
        top, bot = [], []
        for i in range(NU + 1):
            u = i / NU
            hw = max(hw0 * (math.sin(math.pi * (0.28 + 0.72 * u)) ** 0.7), 0.003)
            rt_, rb_ = [], []
            for j in range(NV + 1):
                v = -1.0 + 2.0 * j / NV
                th = 0.0065 * (1.0 - u * 0.85) * (0.25 + math.cos(math.pi * 0.5 * v)) if i < NU else 0.0
                p = base + d * (L * u) + perp * (v * hw)
                rt_.append(tuple(p + up_ * th))
                rb_.append(tuple(p - up_ * th))
            top.append(rt_)
            bot.append(rb_)
        shell(mb, top, bot, "fin", lambda p, i, j: "tailfan")

    # 5 对足（腹侧）：随体增粗加长加粗，末端伸到体下 0.12~0.13
    for sd in (1.0, -1.0):
        for (xb, z0) in [(0.25, 0.000), (0.18, -0.005), (0.11, -0.004), (0.04, 0.000), (-0.03, 0.008)]:
            n = 4 if hi else 3
            sweep(mb, cr_pts([(xb, sd * 0.032, z0), (xb - 0.026, sd * 0.058, z0 - 0.074), (xb - 0.060, sd * 0.064, z0 - 0.131)], n),
                  lerp_radii([0.014, 0.010, 0.0035], n), "body", "head" if xb > 0.06 else "root",
                  sides=8 if hi else 6, up=(0, 0, 1))

    # 眼：随头增粗外移上移到体表（头半宽 0.079 / 半高 0.074）
    for sd in (1.0, -1.0):
        ellipsoid(mb, (0.402, sd * 0.060, 0.110), 0.026, "eye", "head", seg=14 if hi else 10, rings=8 if hi else 5,
                  rot=rot_to((0.45, sd * 0.72, 0.45)))
    return mb


BONES_SHRIMP = [
    ("root", (-0.03, 0, 0.050), (0.10, 0, 0.042), None),
    ("head", (0.10, 0, 0.040), (0.42, 0, 0.060), "root"),
    ("abd_1", (-0.03, 0, 0.056), (-0.20, 0, 0.094), "root"),
    ("abd_2", (-0.20, 0, 0.094), (-0.43, 0, -0.010), "abd_1"),
    ("tailfan", (-0.43, 0, -0.010), (-0.54, 0, -0.020), "abd_2"),
]


GEO = {"turtle": geo_turtle, "manta": geo_manta, "stingray": geo_stingray, "jelly": geo_jelly, "octopus": geo_octopus,
       "squid": geo_squid, "seahorse": geo_seahorse, "crab": geo_crab, "shrimp": geo_shrimp}
BONES = {"turtle": BONES_TURTLE, "manta": BONES_MANTA, "stingray": BONES_STINGRAY, "jelly": BONES_JELLY,
         "octopus": BONES_OCTOPUS, "squid": BONES_SQUID, "seahorse": BONES_SEAHORSE, "crab": BONES_CRAB,
         "shrimp": BONES_SHRIMP}

# ----------------------------------------------------------------------------- 材质

def _unused(name, rough=0.5, col=(0.45, 0.45, 0.45, 1.0)):
    return make_plain_mat(name, col, rough)


def _eye_mat(name, dirn, iris=(0.75, 0.55, 0.18), iris2=(0.95, 0.80, 0.35), dark=(0.02, 0.016, 0.014), rough=0.10):
    """眼球材质：用几何法线朝向来分 黑瞳 / 虹膜 / 高光虹膜环 / 暗边（左右眼共用，靠 |ny|）。"""
    n = NB(name, rough=rough, spec=0.5)
    nx, ny, nz = n.normal_xyz()
    v = Vector(dirn).normalized()
    f = n.add(n.add(n.mul(nx, v.x), n.mul(n.abs_(ny), v.y)), n.mul(nz, v.z))
    col = n.mix(n.sstep(0.30, 0.62, f), srgb(*dark), srgb(*iris))
    col = n.mix(n.sstep(0.62, 0.80, f), col, srgb(*iris2))
    col = n.mix(n.sstep(0.90, 0.955, f), col, srgb(*dark))
    n.finish(col, rough=rough)
    return n.mat


def mats_turtle(name):
    # body：橄榄绿鳞皮（背深、喉腹浅黄）
    n = NB(name + "_skin", rough=0.55)
    seam = n.sstep(0.085, 0.015, n.voro(n.obj, 46.0, "DISTANCE_TO_EDGE", "Distance"))
    cell = n.noise(n.obj, 9.0, detail=4.0, rough=0.6)
    col = n.mix(n.sstep(0.40, 0.62, cell), srgb(0.20, 0.26, 0.13), srgb(0.36, 0.40, 0.20))
    col = n.mix(n.mul(seam, 0.85), col, srgb(0.07, 0.09, 0.05))
    col = n.mix(n.sstep(-0.02, -0.075, n.z), col, srgb(0.72, 0.66, 0.38))
    n.finish(col, rough=0.55, height=n.sub(1.0, seam), bstr=0.6, bdist=0.010)
    body = n.mat
    # fin：背甲（放射盾片）
    n = NB(name + "_shell", rough=0.42)
    dx = n.sub(n.x, -0.06)
    dy = n.y
    r = n.sqrt(n.add(n.mul(dx, dx), n.mul(dy, dy)))
    ang = n.m("ARCTAN2", dy, dx)
    fa = n.fract(n.add(n.mul(ang, 5.0 / math.pi), 0.5))
    ta = n.sub(1.0, n.abs_(n.sub(n.mul(fa, 2.0), 1.0)))
    seam_a = n.sstep(0.80, 0.985, ta)
    fr = n.fract(n.mul(r, 1.0 / 0.062))
    tr = n.sub(1.0, n.abs_(n.sub(n.mul(fr, 2.0), 1.0)))
    seam_r = n.mul(n.sstep(0.78, 0.98, tr), n.sstep(0.03, 0.09, r))
    seam = n.max_(seam_a, seam_r)
    st = n.noise(n.comb(n.mul(r, 9.0), n.mul(ang, 1.6), 0.0), 1.0, detail=3.0, rough=0.5)
    col = n.mix(n.sstep(0.42, 0.60, st), srgb(0.25, 0.28, 0.11), srgb(0.50, 0.30, 0.10))
    col = n.mix(n.mul(n.sstep(0.62, 0.78, st), 0.7), col, srgb(0.68, 0.46, 0.17))
    col = n.mix(n.mul(seam, 0.92), col, srgb(0.06, 0.05, 0.025))
    n.finish(col, rough=0.42, height=n.add(n.sub(1.0, seam), n.mul(st, 0.25)), bstr=0.9, bdist=0.012)
    shell_ = n.mat
    # tail：腹甲（黄白盾片）
    n = NB(name + "_plastron", rough=0.5)
    gx = n.abs_(n.sub(n.mul(n.fract(n.mul(n.add(n.x, 0.06), 13.0)), 2.0), 1.0))
    gy = n.abs_(n.sub(n.mul(n.fract(n.mul(n.add(n.y, n.mul(n.add(n.x, 0.06), 0.5)), 17.0)), 2.0), 1.0))
    sm = n.max_(n.sstep(0.88, 0.99, gx), n.sstep(0.88, 0.99, gy))
    col = n.mix(n.mul(sm, 0.75), srgb(0.90, 0.85, 0.64), srgb(0.60, 0.52, 0.34))
    n.finish(col, rough=0.5, height=n.sub(1.0, sm), bstr=0.6, bdist=0.008)
    plast = n.mat
    eye = _eye_mat(name + "_eye", (0.25, 0.90, 0.35), iris=(0.55, 0.40, 0.12), iris2=(0.82, 0.64, 0.22))
    return [body, shell_, plast, eye, _unused(name + "_ring")]


def mats_manta(name):
    n = NB(name + "_body", rough=0.40)
    n1 = n.noise(n.obj, 5.0, detail=4.0, rough=0.6)
    dors = n.mix(n.sstep(0.45, 0.68, n1), srgb(0.035, 0.055, 0.10), srgb(0.09, 0.13, 0.19))
    dors = n.mix(n.mul(n.sstep(0.80, 1.18, n.abs_(n.y)), 0.5), dors, srgb(0.12, 0.15, 0.20))
    ax = n.div(n.sub(n.x, 0.15), 0.115)
    ay = n.div(n.sub(n.abs_(n.y), 0.27), 0.070)
    dd = n.sqrt(n.add(n.mul(ax, ax), n.mul(ay, ay)))
    dors = n.mix(n.mul(n.sstep(1.05, 0.45, dd), 0.93), dors, srgb(0.90, 0.91, 0.90))
    vent = n.mix(n.sstep(0.50, 0.68, n.noise(n.obj, 7.0, detail=3.0)), srgb(0.74, 0.78, 0.82), srgb(0.22, 0.26, 0.32))
    col = n.mix(n.sstep(-0.012, 0.012, n.z), vent, dors)
    n.finish(col, rough=n.add(0.36, n.mul(n1, 0.10)), height=n.noise(n.obj, 42.0, detail=2.0), bstr=0.25, bdist=0.004)
    fin = make_plain_mat(name + "_fin", srgb(0.05, 0.075, 0.12), 0.42)
    eye = _eye_mat(name + "_eye", (0.30, 0.60, 0.75), iris=(0.10, 0.12, 0.16), iris2=(0.45, 0.50, 0.56))
    return [n.mat, fin, _unused(name + "_tail"), eye, _unused(name + "_ring")]


def mats_stingray(name):
    n = NB(name + "_body", rough=0.5)
    n1 = n.noise(n.obj, 4.5, detail=4.0, rough=0.6)
    top = n.mix(n.sstep(0.40, 0.64, n1), srgb(0.34, 0.31, 0.20), srgb(0.58, 0.52, 0.36))
    d = n.voro(n.obj, 8.0, "F1", "Distance")
    gate = n.sstep(0.50, 0.60, n.noise(n.obj, 4.0, detail=1.0))
    topm = n.sstep(0.004, 0.016, n.z)
    radm = n.mul(n.sstep(0.47, 0.36, n.abs_(n.y)), n.sstep(0.32, 0.24, n.x))
    dot = n.mul(n.mul(n.sstep(0.26, 0.16, d), gate), n.mul(topm, radm))
    blue = n.mix(n.sstep(0.16, 0.05, d), srgb(0.12, 0.40, 0.86), srgb(0.50, 0.76, 0.98))
    top = n.mix(dot, top, blue)
    top = n.mix(n.mul(n.sstep(0.30, 0.48, n.abs_(n.y)), 0.35), top, srgb(0.62, 0.56, 0.40))
    vent = n.mix(n.sstep(0.45, 0.65, n1), srgb(0.90, 0.88, 0.83), srgb(0.70, 0.68, 0.62))
    col = n.mix(n.sstep(-0.010, 0.010, n.z), vent, top)
    n.finish(col, rough=0.5, height=n.noise(n.obj, 40.0, detail=2.0), bstr=0.3, bdist=0.005)
    eye = _eye_mat(name + "_eye", (0.30, 0.50, 0.80), iris=(0.10, 0.11, 0.12), iris2=(0.45, 0.46, 0.42))
    return [n.mat, _unused(name + "_fin"), _unused(name + "_tail"), eye, _unused(name + "_ring")]


def mats_jelly(name):
    n = NB(name + "_bell", rough=0.16, spec=0.5)
    r = n.sqrt(n.add(n.mul(n.x, n.x), n.mul(n.y, n.y)))
    ang = n.m("ARCTAN2", n.y, n.x)
    f = n.fract(n.add(n.mul(ang, 16.0 / (2.0 * math.pi)), 0.5))
    tri = n.sub(1.0, n.abs_(n.sub(n.mul(f, 2.0), 1.0)))
    canal = n.mul(n.sstep(0.955, 0.995, tri), n.mul(n.sstep(0.04, 0.10, r), n.sstep(0.10, 0.16, n.z)))
    n1 = n.noise(n.obj, 6.0, detail=3.0)
    # 浅蓝白透亮色（原 0.42/0.72/0.90 偏深蓝，叠加 0.72 alpha + 不写深度后发暗发灰）
    col = n.mix(n.sstep(0.35, 0.70, n1), srgb(0.62, 0.85, 0.97), srgb(0.84, 0.95, 1.0))
    col = n.mix(n.mul(canal, 0.65), col, srgb(0.96, 0.99, 1.0))
    col = n.mix(n.mul(n.sstep(0.145, 0.075, n.z), 0.75), col, srgb(0.88, 0.85, 0.99))
    col = n.mix(n.mul(n.sstep(0.405, 0.46, n.z), 0.5), col, srgb(0.92, 0.98, 1.0))
    n.finish(col, rough=0.16, height=n.noise(n.obj, 16.0, detail=2.0), bstr=0.15, bdist=0.004)
    bell = n.mat
    n = NB(name + "_oral", rough=0.20, spec=0.5)
    col = n.mix(n.sstep(0.20, 0.29, n.z), srgb(0.97, 0.90, 0.99), srgb(0.88, 0.82, 0.98))
    col = n.mix(n.mul(n.sstep(0.06, -0.06, n.z), 0.6), col, srgb(0.98, 0.94, 1.0))
    n.finish(col, rough=0.20, height=n.noise(n.obj, 30.0, detail=2.0), bstr=0.2, bdist=0.004)
    oral = n.mat
    n = NB(name + "_core", rough=0.35)
    col = n.mix(n.sstep(0.35, 0.65, n.noise(n.obj, 14.0, detail=2.0)), srgb(0.97, 0.58, 0.62), srgb(1.0, 0.80, 0.78))
    n.finish(col, rough=0.35)
    core = n.mat
    return [bell, oral, _unused(name + "_tail"), _unused(name + "_eye"), core]


def mats_octopus(name):
    n = NB(name + "_body", rough=0.45)
    n1 = n.noise(n.obj, 6.5, detail=4.0, rough=0.6)
    col = n.mix(n.sstep(0.42, 0.64, n1), srgb(0.42, 0.14, 0.09), srgb(0.64, 0.27, 0.18))
    pale = n.mul(n.sstep(0.60, 0.70, n.noise(n.obj, 11.0, detail=3.0)), 0.85)
    col = n.mix(pale, col, srgb(0.86, 0.64, 0.52))
    d = n.voro(n.obj, 34.0, "F1", "Distance")
    dk = n.mul(n.sstep(0.20, 0.07, d), n.sstep(0.40, 0.55, n.noise(n.obj, 8.0, detail=2.0)))
    col = n.mix(n.mul(dk, 0.75), col, srgb(0.22, 0.07, 0.05))
    col = n.mix(n.mul(n.sstep(0.22, 0.46, n.x), 0.55), col, srgb(0.88, 0.60, 0.46))
    n.finish(col, rough=0.45, height=n.add(n.mul(n1, 0.5), n.noise(n.obj, 38.0, detail=2.0)), bstr=0.5, bdist=0.006)
    body = n.mat
    n = NB(name + "_sucker", rough=0.40)
    col = n.mix(n.sstep(0.35, 0.65, n.noise(n.obj, 20.0, detail=2.0)), srgb(0.88, 0.72, 0.62), srgb(0.98, 0.90, 0.84))
    n.finish(col, rough=0.40)
    sucker = n.mat
    eye = _eye_mat(name + "_eye", (0.35, 0.80, 0.45), iris=(0.80, 0.58, 0.14), iris2=(0.98, 0.82, 0.32), dark=(0.025, 0.018, 0.012))
    return [body, _unused(name + "_fin"), sucker, eye, _unused(name + "_ring")]


def mats_squid(name):
    n = NB(name + "_body", rough=0.34)
    up = n.sstep(-0.02, 0.05, n.z)
    col = n.mix(n.mul(up, 0.72), srgb(0.93, 0.88, 0.84), srgb(0.78, 0.61, 0.54))
    d1 = n.voro(n.obj, 15.0, "F1", "Distance")
    g1 = n.sstep(0.46, 0.60, n.noise(n.obj, 5.0, detail=2.0))
    sp1 = n.mul(n.sstep(0.24, 0.12, d1), g1)
    col = n.mix(n.mul(sp1, 0.72), col, srgb(0.60, 0.40, 0.36))
    d2 = n.voro(n.obj, 42.0, "F1", "Distance")
    sp2 = n.mul(n.sstep(0.26, 0.14, d2), n.sstep(0.42, 0.60, n.noise(n.obj, 9.0, detail=2.0)))
    col = n.mix(n.mul(sp2, 0.50), col, srgb(0.72, 0.52, 0.46))
    col = n.mix(n.mul(n.sstep(0.24, 0.40, n.x), 0.45), col, srgb(0.90, 0.68, 0.64))
    n.finish(col, rough=0.34, height=n.noise(n.obj, 30.0, detail=2.0), bstr=0.22, bdist=0.004)
    body = n.mat
    n = NB(name + "_fin", rough=0.30, spec=0.4)
    col = n.mix(n.sstep(0.30, 0.65, n.noise(n.obj, 12.0, detail=2.0)), srgb(0.84, 0.70, 0.68), srgb(0.95, 0.85, 0.82))
    n.finish(col, rough=0.30, height=n.noise(n.obj, 36.0, detail=2.0), bstr=0.2, bdist=0.003)
    fin = n.mat
    eye = _eye_mat(name + "_eye", (0.25, 0.90, 0.20), iris=(0.14, 0.16, 0.20), iris2=(0.52, 0.62, 0.72), dark=(0.01, 0.01, 0.014))
    return [body, fin, _unused(name + "_tail"), eye, _unused(name + "_ring")]


def mats_seahorse(name):
    n = NB(name + "_body", rough=0.42)
    nz = n.noise(n.obj, 6.0, detail=2.0)
    f = n.fract(n.add(n.mul(n.add(n.z, 0.46), 1.0 / 0.085), n.mul(n.sub(nz, 0.5), 0.35)))
    tri = n.sub(1.0, n.abs_(n.sub(n.mul(f, 2.0), 1.0)))
    band = n.sstep(0.52, 0.94, tri)
    col = n.mix(n.sstep(0.35, 0.65, n.noise(n.obj, 8.0, detail=3.0)), srgb(0.95, 0.72, 0.20), srgb(0.99, 0.84, 0.42))
    col = n.mix(n.mul(band, 0.80), col, srgb(0.66, 0.32, 0.06))
    d = n.voro(n.obj, 30.0, "F1", "Distance")
    dot = n.mul(n.sstep(0.22, 0.10, d), n.sstep(0.52, 0.62, n.noise(n.obj, 14.0, detail=2.0)))
    col = n.mix(n.mul(dot, 0.60), col, srgb(1.0, 0.92, 0.62))
    seams = n.sstep(0.10, 0.02, n.voro(n.obj, 42.0, "DISTANCE_TO_EDGE", "Distance"))
    col = n.mix(n.mul(seams, 0.38), col, srgb(0.50, 0.26, 0.05))
    n.finish(col, rough=0.42, height=n.add(n.sub(1.0, seams), n.mul(n.sub(1.0, band), 0.4)), bstr=0.55, bdist=0.007)
    body = n.mat
    n = NB(name + "_fin", rough=0.34)
    col = n.mix(n.sstep(0.52, 0.94, tri), srgb(0.99, 0.88, 0.55), srgb(0.92, 0.62, 0.20))
    n.finish(col, rough=0.34, height=n.noise(n.obj, 40.0, detail=2.0), bstr=0.25, bdist=0.003)
    fin = n.mat
    eye = _eye_mat(name + "_eye", (0.30, 0.85, 0.30), iris=(0.78, 0.56, 0.16), iris2=(0.98, 0.82, 0.34))
    return [body, fin, _unused(name + "_tail"), eye, _unused(name + "_ring")]


def mats_crab(name):
    n = NB(name + "_body", rough=0.42)
    n1 = n.noise(n.obj, 5.0, detail=4.0, rough=0.62)
    col = n.mix(n.sstep(0.40, 0.64, n1), srgb(0.22, 0.30, 0.24), srgb(0.46, 0.33, 0.20))
    col = n.mix(n.mul(n.sstep(0.56, 0.70, n.noise(n.obj, 8.5, detail=3.0)), 0.8), col, srgb(0.58, 0.26, 0.13))
    d = n.voro(n.obj, 26.0, "F1", "Distance")
    dot = n.mul(n.sstep(0.20, 0.08, d), n.sstep(0.48, 0.60, n.noise(n.obj, 12.0, detail=2.0)))
    col = n.mix(n.mul(n.mul(dot, n.sstep(0.03, 0.07, n.z)), 0.7), col, srgb(0.88, 0.82, 0.62))
    col = n.mix(n.sstep(0.0, -0.02, n.z), col, srgb(0.84, 0.72, 0.52))
    tip = n.max_(n.sstep(0.42, 0.50, n.x), n.sstep(0.36, 0.44, n.abs_(n.y)))
    col = n.mix(n.mul(tip, 0.45), col, srgb(0.50, 0.16, 0.09))
    hb = n.add(n.noise(n.obj, 34.0, detail=2.0), n.mul(n.sstep(0.30, 0.05, n.voro(n.obj, 44.0, "F1", "Distance")), 0.8))
    n.finish(col, rough=0.42, height=hb, bstr=0.55, bdist=0.006)
    eye = _eye_mat(name + "_eye", (0.55, 0.35, 0.65), iris=(0.06, 0.06, 0.07), iris2=(0.30, 0.32, 0.34), dark=(0.012, 0.012, 0.016))
    return [n.mat, _unused(name + "_fin"), _unused(name + "_tail"), eye, _unused(name + "_ring")]


def mats_shrimp(name):
    n = NB(name + "_body", rough=0.30)
    nz = n.noise(n.obj, 7.0, detail=2.0)
    f = n.fract(n.add(n.mul(n.add(n.x, 0.44), 1.0 / 0.095), n.mul(n.sub(nz, 0.5), 0.25)))
    tri = n.sub(1.0, n.abs_(n.sub(n.mul(f, 2.0), 1.0)))
    seam = n.sstep(0.80, 0.97, tri)
    # 体色：橙粉底 → 加深；红褐分节条纹加宽加浓；腹面只留轻微浅色；深红褐斑点
    col = n.mix(n.sstep(0.40, 0.66, n.noise(n.obj, 5.5, detail=3.0)), srgb(0.84, 0.36, 0.22), srgb(0.94, 0.52, 0.34))
    col = n.mix(n.mul(seam, 0.88), col, srgb(0.46, 0.13, 0.08))
    col = n.mix(n.mul(n.sstep(0.0, 0.03, n.z), 0.28), col, srgb(0.98, 0.74, 0.56))
    d = n.voro(n.obj, 36.0, "F1", "Distance")
    dp = n.mul(n.sstep(0.20, 0.08, d), n.sstep(0.50, 0.62, n.noise(n.obj, 10.0, detail=2.0)))
    col = n.mix(n.mul(dp, 0.6), col, srgb(0.62, 0.20, 0.12))
    n.finish(col, rough=0.34, height=n.add(n.sub(1.0, seam), n.mul(nz, 0.3)), bstr=0.6, bdist=0.006)
    body = n.mat
    n = NB(name + "_fin", rough=0.30, spec=0.4)
    col = n.mix(n.sstep(0.35, 0.65, n.noise(n.obj, 9.0, detail=2.0)), srgb(0.86, 0.34, 0.20), srgb(0.96, 0.56, 0.38))
    n.finish(col, rough=0.30, height=n.noise(n.obj, 30.0, detail=2.0), bstr=0.2, bdist=0.003)
    fin = n.mat
    eye = _eye_mat(name + "_eye", (0.45, 0.72, 0.45), iris=(0.05, 0.05, 0.06), iris2=(0.26, 0.28, 0.32), dark=(0.01, 0.01, 0.012))
    return [body, fin, _unused(name + "_tail"), eye, _unused(name + "_ring")]


# ----------------------------------------------------------------------------- 种类表

SPECS = {
    "turtle": {"zh": "绿海龟", "en": "Green sea turtle", "geo": geo_turtle, "mats": mats_turtle, "bones": BONES_TURTLE,
               "alpha": {}, "cam": (1.50, -1.35, 0.55), "target": (0.0, 0.0, 0.03)},
    "manta": {"zh": "蝠鲼", "en": "Manta ray", "geo": geo_manta, "mats": mats_manta, "bones": BONES_MANTA,
              "alpha": {}, "cam": (3.30, -1.50, 2.70), "target": (0.0, 0.0, 0.0)},
    "stingray": {"zh": "刺鳐", "en": "Stingray", "geo": geo_stingray, "mats": mats_stingray, "bones": BONES_STINGRAY,
                 "alpha": {}, "cam": (2.45, -2.72, 1.62), "target": (-0.52, 0.0, 0.02)},
    "jelly": {"zh": "水母", "en": "Jellyfish", "geo": geo_jelly, "mats": mats_jelly, "bones": BONES_JELLY,
              "alpha": {"body": 0.45, "fin": 0.60}, "cam": (1.92, -1.82, 0.42), "target": (0.0, 0.0, 0.02)},
    "octopus": {"zh": "章鱼", "en": "Octopus", "geo": geo_octopus, "mats": mats_octopus, "bones": BONES_OCTOPUS,
                "alpha": {}, "cam": (1.30, -1.25, 1.05), "target": (0.04, 0.0, -0.01)},
    "squid": {"zh": "鱿鱼", "en": "Squid", "geo": geo_squid, "mats": mats_squid, "bones": BONES_SQUID,
              "alpha": {"fin": 0.84}, "cam": (1.45, -1.25, 0.60), "target": (0.02, 0.0, 0.0)},
    "seahorse": {"zh": "海马", "en": "Seahorse", "geo": geo_seahorse, "mats": mats_seahorse, "bones": BONES_SEAHORSE,
                 "alpha": {"fin": 0.80}, "cam": (1.44, -2.16, 0.32), "target": (0.03, 0.0, -0.05), "scale": 1.25},
    "crab": {"zh": "螃蟹", "en": "Crab", "geo": geo_crab, "mats": mats_crab, "bones": BONES_CRAB,
             "alpha": {}, "cam": (1.38, -1.38, 1.55), "target": (0.06, 0.0, 0.0)},
    "shrimp": {"zh": "虾", "en": "Shrimp", "geo": geo_shrimp, "mats": mats_shrimp, "bones": BONES_SHRIMP,
               "alpha": {"body": 0.98, "fin": 0.94}, "cam": (1.58, -1.46, 0.62), "target": (0.0, 0.0, 0.03)},
}

# ----------------------------------------------------------------------------- 物体 / 骨架 / 导出 / 预览

def make_object(kind, hi, mats):
    spec = SPECS[kind]
    mb = spec["geo"](hi)
    bones = set(b[0] for b in spec["bones"])
    used = set()
    for wg in mb.w:
        used.update(wg.keys())
    missing = used - bones
    if missing:
        raise RuntimeError("[%s] 顶点组 %s 没有对应骨骼 %s" % (kind, sorted(missing), sorted(bones)))
    sc = spec.get("scale", 1.0)
    if sc != 1.0:
        mb.v = [(x * sc, y * sc, z * sc) for (x, y, z) in mb.v]
    ob = mb.to_object("%s_%s" % (kind, "hi" if hi else "lo"), mats)
    if hi:
        m = ob.modifiers.new("Subsurf", "SUBSURF")
        m.levels = 1
        m.render_levels = 1
        ec.apply_modifier(ob, "Subsurf")
    # 三角化 ngon 封口（管端盖）：四边面保留，>4 边面切三角，保证切线空间可计算 / glTF 切线导出
    bm = bmesh.new()
    bm.from_mesh(ob.data)
    ng = [f for f in bm.faces if len(f.verts) > 4]
    if ng:
        bmesh.ops.triangulate(bm, faces=ng, quad_method="BEAUTY", ngon_method="BEAUTY")
    bm.to_mesh(ob.data)
    bm.free()
    me = ob.data
    for p in me.polygons:
        p.use_smooth = True
    try:
        me.set_sharp_from_angle(angle=math.radians(62))
    except Exception:
        pass
    return ob


def build_rig(kind, lo):
    spec = SPECS[kind]
    arm_data = bpy.data.armatures.new(kind + "_rig")
    arm = bpy.data.objects.new(kind + "_rig", arm_data)
    bpy.context.scene.collection.objects.link(arm)
    ec.select_only([arm])
    bpy.ops.object.mode_set(mode="EDIT")
    ebs = {}
    for (bn, head, tail, parent) in spec["bones"]:
        eb = arm_data.edit_bones.new(bn)
        sc = spec.get("scale", 1.0)
        eb.head = Vector(head) * sc
        eb.tail = Vector(tail) * sc
        eb.roll = 0.0
        if parent:
            eb.parent = ebs[parent]
            eb.use_connect = False
        ebs[bn] = eb
    bpy.ops.object.mode_set(mode="OBJECT")
    # 顶点组核对：每个骨骼都要有权重；没有权重的骨骼保留空组（仍作为 joint 导出）
    have = {vg.name for vg in lo.vertex_groups}
    counts = {}
    for v in lo.data.vertices:
        for g in v.groups:
            gname = lo.vertex_groups[g.group].name
            counts[gname] = counts.get(gname, 0) + 1
    for (bn, _, _, _) in spec["bones"]:
        if bn not in have:
            lo.vertex_groups.new(name=bn)
    lo.parent = arm
    lo.matrix_parent_inverse.identity()
    mod = lo.modifiers.new("Armature", "ARMATURE")
    mod.object = arm
    mod.use_vertex_groups = True
    arm.show_in_front = True
    stats = {"bones": len(spec["bones"]), "unweighted_verts": sum(1 for v in lo.data.vertices if not v.groups),
             "vert_counts": {b[0]: counts.get(b[0], 0) for b in spec["bones"]}}
    return arm, stats


def export_glb(lo, arm, path):
    ec.select_only([lo, arm])
    bpy.ops.export_scene.gltf(
        filepath=path, export_format="GLB", use_selection=True, export_apply=False,
        export_tangents=True, export_normals=True, export_texcoords=True,
        export_materials="EXPORT", export_image_format="AUTO", export_skins=True,
        export_cameras=False, export_lights=False, export_animations=False, export_yup=True,
    )
    return os.path.getsize(path)


def make_baked_alpha(name, paths, alpha, normal_strength=2.0):
    m = ec.make_baked_mat(name, paths, normal_strength=normal_strength, double_sided=True)
    b = m.node_tree.nodes["Principled BSDF"]
    b.inputs["Alpha"].default_value = alpha
    try:
        m.blend_method = "BLEND"
    except Exception:
        pass
    try:
        m.surface_render_method = "BLENDED"
    except Exception:
        pass
    m.use_backface_culling = False
    return m


def render_preview(kind, out_path, samples=24, res=(960, 720)):
    spec = SPECS[kind]
    scene = bpy.context.scene
    scene.render.engine = "CYCLES"
    scene.cycles.device = "CPU"
    scene.cycles.samples = samples
    scene.cycles.use_adaptive_sampling = True
    scene.cycles.adaptive_threshold = 0.02
    scene.cycles.use_denoising = True
    try:
        scene.cycles.denoiser = "OPENIMAGEDENOISE"
    except Exception:
        scene.cycles.use_denoising = False
    scene.render.resolution_x, scene.render.resolution_y = res
    scene.render.resolution_percentage = 100
    scene.render.film_transparent = False
    scene.render.image_settings.file_format = "PNG"
    scene.render.image_settings.color_mode = "RGB"
    for vt, look in (("Filmic", "Medium High Contrast"), ("AgX", "AgX - Medium High Contrast"), ("Standard", "None")):
        try:
            scene.view_settings.view_transform = vt
            scene.view_settings.look = look
            break
        except Exception:
            continue
    scene.view_settings.exposure = 0.05

    w = bpy.data.worlds.new("PreviewWorld")
    scene.world = w
    w.use_nodes = True
    bg = w.node_tree.nodes["Background"]
    bg.inputs["Color"].default_value = (0.008, 0.022, 0.034, 1.0)
    bg.inputs["Strength"].default_value = 0.9

    cam_d = bpy.data.cameras.new("PreviewCam")
    cam_d.lens = 62.0
    cam_d.sensor_width = 36.0
    cam = bpy.data.objects.new("PreviewCam", cam_d)
    scene.collection.objects.link(cam)
    scene.camera = cam
    cam.location = Vector(spec["cam"])
    target = Vector(spec.get("target", (0.0, 0.0, 0.0)))
    cam.rotation_euler = (target - cam.location).to_track_quat("-Z", "Y").to_euler()

    def area(name, loc, energy, size, color):
        ld = bpy.data.lights.new(name, "AREA")
        ld.energy = energy
        ld.size = size
        ld.color = color
        o = bpy.data.objects.new(name, ld)
        scene.collection.objects.link(o)
        o.location = Vector(loc)
        o.rotation_euler = (target - Vector(loc)).to_track_quat("-Z", "Y").to_euler()
        return o

    area("Key", (1.7, -1.9, 2.2), 320.0, 2.6, (1.0, 0.96, 0.90))
    area("Fill", (0.9, 2.3, 0.6), 130.0, 2.8, (0.55, 0.78, 1.0))
    area("Rim", (-2.1, -1.1, 1.6), 200.0, 1.6, (0.70, 0.88, 1.0))

    scene.render.filepath = out_path
    t0 = time.time()
    bpy.ops.render.render(write_still=True)
    return time.time() - t0


# ----------------------------------------------------------------------------- 单种类流程

def build_species(kind, args):
    t_all = time.time()
    spec = SPECS[kind]
    ec.reset_scene()
    bpy.context.scene.render.engine = "CYCLES"
    bpy.context.scene.cycles.device = "CPU"
    report = {"species": kind, "zh": spec["zh"], "en": spec["en"], "res": args.res, "steps": {}}

    # --- 高模
    t0 = time.time()
    hi = make_object(kind, True, spec["mats"](kind))
    hi.data.name = kind + "_hi"
    report["hi_tris"] = ec.tri_count(hi)
    report["steps"]["hi_build_s"] = round(time.time() - t0, 2)

    # --- 低模（独立密度，不加 Subsurf）
    t0 = time.time()
    lo = make_object(kind, False, [make_plain_mat("%s_lo_tmp_%d" % (kind, i), (0.5, 0.5, 0.5, 1.0), 0.5) for i in range(len(MAT_KEYS))])
    lo.data.name = kind + "_lo"
    report["lo_tris"] = ec.tri_count(lo)
    report["lo_verts"] = len(lo.data.vertices)
    bb = [lo.matrix_world @ Vector(c) for c in lo.bound_box]
    mn = [min(p[i] for p in bb) for i in range(3)]
    mx = [max(p[i] for p in bb) for i in range(3)]
    report["bbox"] = {"min": [round(v, 3) for v in mn], "max": [round(v, 3) for v in mx],
                      "size": [round(mx[i] - mn[i], 3) for i in range(3)]}
    report["uv_method"] = ec.smart_uv(lo, angle=72.0, margin=0.012)
    report["steps"]["lo_build_uv_s"] = round(time.time() - t0, 2)
    face_slot = [p.material_index for p in lo.data.polygons]
    report["slot_faces"] = {k: sum(1 for s in face_slot if s == i) for i, k in enumerate(MAT_KEYS)}
    print("[%s] hi tris=%d  lo tris=%d verts=%d  bbox=%s  uv=%s  slots=%s" % (
        kind, report["hi_tris"], report["lo_tris"], report["lo_verts"], report["bbox"]["size"], report["uv_method"], report["slot_faces"]))
    if args.dry:
        arm, rig_stats = build_rig(kind, lo)
        report["rig"] = rig_stats
        report["dry"] = True
        report["total_s"] = round(time.time() - t_all, 2)
        print("[%s][DRY] rig=%s" % (kind, json.dumps(rig_stats)))
        return report

    # --- 烘焙 1024² ×3
    paths = {
        "basecolor": os.path.join(OUT_DIR, "%s_basecolor.png" % kind),
        "normal": os.path.join(OUT_DIR, "%s_normal.png" % kind),
        "roughness": os.path.join(OUT_DIR, "%s_roughness.png" % kind),
    }
    lo_mat = make_plain_mat(kind + "_lo_bake_target", (0.5, 0.5, 0.5, 1.0), 0.5)
    lo.data.materials.clear()
    lo.data.materials.append(lo_mat)
    for p in lo.data.polygons:
        p.material_index = 0
    bt = {}
    bt["basecolor"] = ec.bake_channel(lo, hi, lo_mat, args.res, args.bake_samples, "DIFFUSE", paths["basecolor"], "sRGB",
                                      margin=16, cage=0.03, max_ray=0.10)
    bt["roughness"] = ec.bake_channel(lo, hi, lo_mat, args.res, args.bake_samples, "ROUGHNESS", paths["roughness"], "Non-Color",
                                      margin=16, cage=0.03, max_ray=0.10)
    bt["normal"] = ec.bake_channel(lo, hi, lo_mat, args.res, args.bake_samples, "NORMAL", paths["normal"], "Non-Color",
                                   margin=16, cage=0.03, max_ray=0.10)
    report["bake_s"] = {k: round(v, 2) for k, v in bt.items()}
    report["bake_total_s"] = round(sum(bt.values()), 2)
    print("[%s] bake %s" % (kind, report["bake_s"]))

    # --- 低模挂烘焙贴图（按槽位分配 不透明 / 半透明）
    ns = args.normal_strength
    baked = ec.make_baked_mat(kind + "_baked", paths, normal_strength=ns, double_sided=True)
    lo.data.materials.clear()
    lo.data.materials.append(baked)
    slot_to_idx = {i: 0 for i in range(len(MAT_KEYS))}
    for slot, a in spec["alpha"].items():
        m = make_baked_alpha("%s_baked_%s" % (kind, slot), paths, a, normal_strength=ns)
        lo.data.materials.append(m)
        slot_to_idx[MI[slot]] = len(lo.data.materials) - 1
    for p, s in zip(lo.data.polygons, face_slot):
        p.material_index = slot_to_idx[s]
    report["normal_strength"] = ns
    report["alpha"] = spec["alpha"]
    report["materials"] = [m.name for m in lo.data.materials]

    # --- 骨架 / 蒙皮
    t0 = time.time()
    arm, rig_stats = build_rig(kind, lo)
    report["steps"]["rig_s"] = round(time.time() - t0, 2)
    report["rig"] = rig_stats
    report["bones"] = [b[0] for b in spec["bones"]]
    print("[%s] rig %s" % (kind, json.dumps(rig_stats)))

    # --- 导出 GLB
    hi.hide_render = True
    hi.hide_viewport = True
    glb = os.path.join(OUT_DIR, "%s.glb" % kind)
    report["glb"] = os.path.basename(glb)
    report["glb_bytes"] = export_glb(lo, arm, glb)
    report["textures"] = {k: os.path.getsize(v) for k, v in paths.items()}
    report["texture_dims"] = {k: [bpy.data.images.load(v, check_existing=True).size[0], bpy.data.images.load(v, check_existing=True).size[1]] for k, v in paths.items()}
    print("[%s] glb %d bytes" % (kind, report["glb_bytes"]))

    # --- 预览
    if not args.no_preview:
        prev = os.path.join(OUT_DIR, "%s_preview.png" % kind)
        dt = render_preview(kind, prev, samples=args.preview_samples)
        report["preview"] = os.path.basename(prev)
        report["preview_bytes"] = os.path.getsize(prev)
        report["preview_s"] = round(dt, 2)
        print("[%s] preview %.1fs" % (kind, dt))

    report["total_s"] = round(time.time() - t_all, 2)
    return report


class Args:
    def __init__(self, argv):
        self.species = []
        self.res = 1024
        self.bake_samples = 8
        self.preview_samples = 24
        self.normal_strength = 2.0
        self.no_preview = False
        self.dry = False
        i = 0
        while i < len(argv):
            a = argv[i]
            if a in SPECS:
                self.species.append(a)
            elif a == "all":
                self.species = list(SPECS)
            elif a == "--res":
                i += 1
                self.res = int(argv[i])
            elif a == "--bake-samples":
                i += 1
                self.bake_samples = int(argv[i])
            elif a == "--preview-samples":
                i += 1
                self.preview_samples = int(argv[i])
            elif a == "--normal-strength":
                i += 1
                self.normal_strength = float(argv[i])
            elif a == "--no-preview":
                self.no_preview = True
            elif a == "--dry":
                self.dry = True
            elif a == "--fast":
                self.res = min(self.res, 512)
                self.bake_samples = min(self.bake_samples, 4)
                self.preview_samples = min(self.preview_samples, 10)
            i += 1
        if not self.species:
            self.species = list(SPECS)


def main():
    argv = sys.argv[sys.argv.index("--") + 1:] if "--" in sys.argv else []
    args = Args(argv)
    os.makedirs(OUT_DIR, exist_ok=True)
    reports = []
    for kind in args.species:
        rep = build_species(kind, args)
        reports.append(rep)
        print("[DONE]", json.dumps({k: v for k, v in rep.items() if k not in ("rig",)}, ensure_ascii=False))
    if not args.dry:
        rp = os.path.join(OUT_DIR, "build_report_exotic.json")
        old = {}
        if os.path.exists(rp):
            try:
                old = json.load(open(rp, encoding="utf-8"))
            except Exception:
                old = {}
        old.update({r["species"]: r for r in reports})
        json.dump(old, open(rp, "w", encoding="utf-8"), ensure_ascii=False, indent=2)
        print("REPORT", rp)


if __name__ == "__main__":
    main()