#!/usr/bin/env python3
"""build_coral.py — 珊瑚（鹿角 / 脑 / 海扇 / 桌形）+ 礁石 2 种：高模 → 烘 1024 基色/法线/AO → 低模（各 ≤1500 三角）GLB + Cycles 预览。

用法（Blender 4.2 无头）：
  $BL -b -P tools/blender/build_coral.py -- all                 # 6 种全量
  $BL -b -P tools/blender/build_coral.py -- staghorn brain      # 指定种类
  $BL -b -P tools/blender/build_coral.py -- all --fast          # 512 贴图 / 低采样（调参）
  $BL -b -P tools/blender/build_coral.py -- rock_a --dry        # 只建几何、打印三角数
产物（assets/env/）：<kind>.glb + <kind>_{basecolor,normal,ao}.png + <kind>_preview.png；build_report.json 里按 kind 记一条。
约定：原点在底部中心（z=0 为落地面），Blender Z-up，导出 glTF Y-up；尺寸约 0.9~1.4 m。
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
from mathutils import Vector, Matrix, Euler
from mathutils import noise as mnoise

import env_common as EC

KINDS = ["staghorn", "brain", "seafan", "table", "rock_a", "rock_b"]
ZH = {"staghorn": "鹿角珊瑚 Acropora", "brain": "脑珊瑚 Diploria", "seafan": "海扇 Gorgonia", "table": "桌形珊瑚 Acropora hyacinthus",
      "rock_a": "礁石 A（圆钝）", "rock_b": "礁石 B（嶙峋）"}
TARGET_LO = 1450      # 低模三角上限（≤1500）
AO_FLOOR = 0.34


def clamp(x, a=0.0, b=1.0):
    return a if x < a else (b if x > b else x)


def lerp(a, b, t):
    return a + (b - a) * t


def smoothstep(a, b, x):
    t = clamp((x - a) / (b - a))
    return t * t * (3.0 - 2.0 * t)


def TAU():
    return 2.0 * math.pi


# ============================================================================= 网格工具
def make_obj(name, verts, faces, mat=None, smooth=True):
    me = bpy.data.meshes.new(name)
    me.from_pydata(verts, [], faces)
    me.update()
    if mat is not None:
        me.materials.append(mat)
    if smooth:
        for p in me.polygons:
            p.use_smooth = True
    o = bpy.data.objects.new(name, me)
    bpy.context.scene.collection.objects.link(o)
    return o


def obj_from_bm(name, bm, mat=None, smooth=True):
    me = bpy.data.meshes.new(name)
    bm.to_mesh(me)
    bm.free()
    if mat is not None:
        me.materials.append(mat)
    if smooth:
        for p in me.polygons:
            p.use_smooth = True
    o = bpy.data.objects.new(name, me)
    bpy.context.scene.collection.objects.link(o)
    return o


def bbox(obj):
    xs = [v.co.x for v in obj.data.vertices]
    ys = [v.co.y for v in obj.data.vertices]
    zs = [v.co.z for v in obj.data.vertices]
    return Vector((min(xs), min(ys), min(zs))), Vector((max(xs), max(ys), max(zs)))


def normalize_obj(obj, width=None, height=None, center_xy=True, z0=0.0):
    """把物体按目标宽度（或高度）缩放，底部落在 z=z0，xy 居中（只动网格顶点）。"""
    mn, mx = bbox(obj)
    sx, sy, sz = mx.x - mn.x, mx.y - mn.y, mx.z - mn.z
    s = 1.0
    if width is not None:
        s = width / max(sx, sy)
    if height is not None:
        s = min(s, height / max(1e-6, sz)) if width is not None else height / max(1e-6, sz)
    cx = (mn.x + mx.x) * 0.5 if center_xy else 0.0
    cy = (mn.y + mx.y) * 0.5 if center_xy else 0.0
    for v in obj.data.vertices:
        v.co = Vector(((v.co.x - cx) * s, (v.co.y - cy) * s, (v.co.z - mn.z) * s + z0))
    obj.data.update()
    return s


def displace_normals(obj, amp, freq, octaves=3, hard=False):
    me = obj.data
    nrm = [Vector(n.vector) for n in me.vertex_normals]
    cos = [v.co.copy() for v in me.vertices]
    for i, v in enumerate(me.vertices):
        p = cos[i]
        d = mnoise.turbulence(p * freq, octaves, hard)
        v.co = p + nrm[i] * (amp * (d - 0.45))
    me.update()


def decimate_copy(hi, target_tris, name):
    lo = hi.copy()
    lo.data = hi.data.copy()
    lo.name = name
    lo.data.name = name
    bpy.context.scene.collection.objects.link(lo)
    n = EC.tri_count(lo)
    if n > target_tris:
        m = lo.modifiers.new("Decimate", "DECIMATE")
        m.decimate_type = "COLLAPSE"
        m.ratio = float(target_tris) / float(n)
        m.use_collapse_triangulate = True
        EC.apply_modifier(lo, "Decimate")
    return lo


# ============================================================================= 鹿角珊瑚（metaball 融合枝干）
def build_staghorn_hi(seed=7, res=0.009):
    """metaball 枝干链：球半径 = 可见半径 / 0.62（Calibrated：stiffness 2.0/threshold 0.6 时等值面半径≈0.62R），
    球间距 ≤ 0.55R 保证枝干连续融合；转网格后按 res 的多边形化精细度得到 3~6 万三角高模。"""
    rng = random.Random(seed)
    mb = bpy.data.metaballs.new("staghorn_mb")
    mb.resolution = res
    mb.render_resolution = res
    mb.threshold = 0.6
    ob = bpy.data.objects.new("staghorn_mbobj", mb)
    bpy.context.scene.collection.objects.link(ob)
    els = mb.elements

    def ball(p, r_vis, st=2.0):
        e = els.new()
        e.co = Vector(p)
        e.radius = float(r_vis / 0.62)
        e.stiffness = st

    def perp_of(d, az):
        d = d.normalized()
        a = Vector((1, 0, 0)) if abs(d.x) < 0.9 else Vector((0, 1, 0))
        u = (a - d * a.dot(d)).normalized()
        w = d.cross(u)
        return (u * math.cos(az) + w * math.sin(az)).normalized()

    count = [0]

    def grow(p0, dv, length, rv0, rv1, depth):
        dv = dv.normalized()
        nb_ = max(1, int(round(length / (0.55 * (rv0 + rv1) * 0.5 / 0.62 * 0.5))))
        p = Vector(p0)
        for i in range(1, nb_ + 1):
            t = i / nb_
            dv = (dv + Vector((rng.uniform(-0.09, 0.09), rng.uniform(-0.09, 0.09), 0.07))).normalized()
            st = dv * (length / nb_)
            p = p + Vector((st.x * 1.9, st.y * 1.9, st.z))     # 横向拉伸：鹿角珊瑚丛状摊开（自然高宽比 ≈ 1:1.15）
            ball(p, lerp(rv0, rv1, t))
            count[0] += 1
        if depth >= 5 or rv1 < 0.020:
            return
        nb = 2 if rng.random() < 0.64 else 3
        for k in range(nb):
            ang = rng.uniform(0.42, 0.95)
            az = rng.uniform(0, TAU())
            nd = (dv * math.cos(ang) + perp_of(dv, az) * math.sin(ang) + Vector((0, 0, 0.13))).normalized()
            grow(p, nd, length * rng.uniform(0.60, 0.78), rv1 * 0.93, max(0.016, rv1 * 0.68), depth + 1)

    grow(Vector((0.0, 0.0, 0.03)), Vector((0.04, 0.02, 1.0)), 0.27, 0.095, 0.078, 0)
    bpy.context.view_layer.update()
    EC.select_only([ob])
    bpy.context.view_layer.objects.active = ob
    bpy.ops.object.convert(target="MESH")
    o = bpy.context.view_layer.objects.active
    o.name = "staghorn_hi"
    o.data.name = "staghorn_hi"
    o.data.materials.clear()
    return o, count[0]


# ============================================================================= 脑珊瑚（椭球 + Voronoi 沟槽）
def build_brain_hi(seed=11):
    bm = bmesh.new()
    bmesh.ops.create_uvsphere(bm, u_segments=132, v_segments=76, radius=1.0)
    bm.verts.ensure_lookup_table()
    for v in bm.verts:
        p = v.co.copy()
        sx, sy, sz = 0.62, 0.56, 0.46
        # 蹲伏的半球：上半鼓起，下半压扁
        k = 1.0 if p.z >= 0 else 0.52
        q = Vector((p.x * sx, p.y * sy, p.z * sz * k))
        # 脑纹沟槽：Voronoi F2-F1
        vs = Vector((p.x, p.y, p.z * 1.2)) * 5.4
        dist, _pts = mnoise.voronoi(vs, distance_metric="DISTANCE", exponent=2.3)
        d = dist[1] - dist[0]
        groove = smoothstep(0.0, 0.15, d)                 # 0 在沟底 → 1 在脊顶
        mult = 1.0 - 0.115 * (1.0 - groove)
        mult += 0.055 * mnoise.fractal(p * 1.5 + Vector((seed, 0, 0)), 1.0, 2.0, 3)
        mult += 0.014 * mnoise.noise(p * 16.0)
        q = q * mult
        v.co = q
    o = obj_from_bm("brain_hi", bm)
    return o


# ============================================================================= 海扇（平面二叉分枝 + 吻合枝）
def fan_skeleton(seed=5):
    rng = random.Random(seed)
    segs = []

    def grow(p0, ang, length, r0, r1, depth):
        dx, dz = math.sin(ang), math.cos(ang)
        p1 = p0 + Vector((dx * length * 1.36, rng.uniform(-0.005, 0.005), dz * length))
        segs.append((p0.copy(), p1.copy(), r0, r1))
        if depth >= 5 or r1 < 0.0040:
            return
        n = 2 if rng.random() < 0.78 else 3
        spread = rng.uniform(0.40, 0.66)
        for k in range(n):
            da = spread * ((k - (n - 1) / 2.0) * 1.35 + rng.uniform(-0.25, 0.25))
            na = ang * 0.88 + da + rng.uniform(-0.07, 0.07)
            if abs(na) > 1.16:
                na = math.copysign(1.16 - rng.uniform(0.0, 0.08), na)
            grow(p1, na, length * rng.uniform(0.80, 0.92), r1 * 0.95, max(0.0038, r1 * 0.74), depth + 1)

    grow(Vector((0.0, 0.0, 0.0)), 0.0, 0.13, 0.032, 0.027, 0)
    # 吻合枝：把相距较近的枝条节点连起来（海扇的网状脉络）
    pts = []
    for i, (a, b, r0, r1) in enumerate(segs):
        if r1 < 0.008:
            pts.append((i, b, r1))
    links = []
    used = set()
    for i in range(len(pts)):
        for j in range(i + 1, len(pts)):
            ia, pa, ra = pts[i]
            ib, pb, rb = pts[j]
            if abs(ia - ib) < 4 or ia in used or ib in used:
                continue
            d = (pa - pb).length
            if 0.030 < d < 0.075 and rng.random() < 0.6:
                links.append((pa.copy(), pb.copy(), 0.5 * min(ra, rb)))
                used.add(ia)
                used.add(ib)
    return segs, links


def tube_geo(verts, faces, p0, p1, r0, r1, sides, phase=0.0):
    axis = (p1 - p0)
    if axis.length < 1e-9:
        return
    axis.normalize()
    ref = Vector((0, 1, 0)) if abs(axis.y) < 0.9 else Vector((1, 0, 0))
    u = (ref - axis * ref.dot(axis)).normalized()
    w = axis.cross(u)
    i0 = len(verts)
    for k in range(sides):
        a = phase + TAU() * k / sides
        d = u * math.cos(a) + w * math.sin(a)
        verts.append(tuple(p0 + d * r0))
        verts.append(tuple(p1 + d * r1))
    for k in range(sides):
        k2 = (k + 1) % sides
        faces.append((i0 + 2 * k, i0 + 2 * k2, i0 + 2 * k2 + 1, i0 + 2 * k + 1))


def build_fan_hi(seed=5):
    segs, links = fan_skeleton(seed)
    verts, faces = [], []
    for i, (a, b, r0, r1) in enumerate(segs):
        tube_geo(verts, faces, a, b, r0, r1, 8, phase=0.13 * i)
    for (a, b, r) in links:
        tube_geo(verts, faces, a, b, r, r, 6, phase=0.0)
    o = make_obj("seafan_hi", verts, faces)
    return o, len(segs), len(links)


def build_fan_lo(seed=5):
    """低模：同一骨架、4 边形截面（半径 0.72× 骨架，落在的高模管内），1.45k 三角以内。"""
    segs, links = fan_skeleton(seed)
    verts, faces = [], []
    for i, (a, b, r0, r1) in enumerate(segs):
        tube_geo(verts, faces, a, b, r0 * 0.72, r1 * 0.72, 4, phase=0.13 * i)
    for (a, b, r) in links:
        tube_geo(verts, faces, a, b, r * 0.6, r * 0.6, 3, phase=0.0)
    return make_obj("seafan_lo", verts, faces)


# ============================================================================= 桌形珊瑚（极坐标板 + 底脊 + 茎干）
def build_table_hi(seed=3):
    NT, NR = 128, 30
    R0, H = 0.64, 0.58

    def rim(th):
        return R0 * (1.0 + 0.085 * math.sin(3 * th + 0.7) + 0.055 * math.sin(7 * th + 2.1) + 0.03 * math.sin(11 * th + 0.3))

    def ztop(rf, th):
        z = H + 0.085 * rf ** 2.4 - 0.035 * (1 - rf ** 2) + 0.016 * math.sin(rf * 24 + 2.0 * math.sin(3 * th)) + 0.011 * math.sin(th * 26 + rf * 4)
        z += 0.022 * mnoise.fractal(Vector((rf * 2.2, math.cos(th) * 1.4, math.sin(th) * 1.4)) + Vector((seed, 0, 0)), 1.0, 2.0, 3)
        return z

    def thick(rf, th):
        return 0.022 + 0.11 * (1 - rf) ** 1.6 + 0.008 * math.sin(th * 22 + 1.0) * (0.3 + rf)

    verts, faces = [], []
    top_i = [[0] * NT for _ in range(NR + 1)]
    bot_i = [[0] * NT for _ in range(NR + 1)]
    for j in range(1, NR + 1):
        rf = j / NR
        for i in range(NT):
            th = TAU() * i / NT
            r = rim(th) * rf
            x, y = r * math.cos(th), r * math.sin(th)
            zt = ztop(rf, th)
            top_i[j][i] = len(verts)
            verts.append((x, y, zt))
            zb = zt - thick(rf, th) - 0.012 * math.sin(th * 9 + rf * 6)
            bot_i[j][i] = len(verts)
            verts.append((x, y, zb))
    # 顶心 / 底心
    ctop = len(verts)
    verts.append((0.0, 0.0, ztop(0.0, 0.0)))
    cbot = len(verts)
    verts.append((0.0, 0.0, ztop(0.0, 0.0) - thick(0.0, 0.0)))
    for i in range(NT):
        i2 = (i + 1) % NT
        faces.append((ctop, top_i[1][i], top_i[1][i2]))
        faces.append((cbot, bot_i[1][i2], bot_i[1][i]))
        for j in range(1, NR):
            faces.append((top_i[j][i], top_i[j + 1][i], top_i[j + 1][i2], top_i[j][i2]))
            faces.append((bot_i[j][i], bot_i[j][i2], bot_i[j + 1][i2], bot_i[j + 1][i]))
        # 板缘
        faces.append((top_i[NR][i], bot_i[NR][i], bot_i[NR][i2], top_i[NR][i2]))
    # 茎干（底喇叭口 + 细腰 + 顶部喇叭）
    sides = 22
    prof = [(0.34, 0.0), (0.30, 0.035), (0.205, 0.10), (0.155, 0.22), (0.17, 0.36), (0.26, 0.47), (0.33, 0.53)]
    rings = []
    for (rr, zz) in prof:
        ring = []
        for k in range(sides):
            a = TAU() * k / sides
            wob = 1.0 + 0.07 * math.sin(a * 3 + zz * 9) + 0.04 * math.sin(a * 5 + 1.3)
            ring.append(len(verts))
            verts.append((rr * wob * math.cos(a), rr * wob * math.sin(a), zz + 0.015 * math.sin(a * 4 + zz * 6)))
        rings.append(ring)
    for r in range(len(rings) - 1):
        for k in range(sides):
            k2 = (k + 1) % sides
            faces.append((rings[r][k], rings[r + 1][k], rings[r + 1][k2], rings[r][k2]))
    # 茎底封口
    cbase = len(verts)
    verts.append((0.0, 0.0, 0.0))
    for k in range(sides):
        faces.append((cbase, rings[0][(k + 1) % sides], rings[0][k]))
    o = make_obj("table_hi", verts, faces)
    return o


# ============================================================================= 礁石
def build_rock_hi(kind, seed=1):
    bm = bmesh.new()
    bmesh.ops.create_icosphere(bm, subdivisions=6, radius=1.0)
    bm.verts.ensure_lookup_table()
    off = Vector((seed * 1.7, seed * 0.9, seed * 0.3))
    for v in bm.verts:
        p = v.co.copy()
        if kind == "rock_a":
            d = 1.0 + 0.30 * mnoise.fractal(p * 1.25 + off, 1.0, 2.0, 4) + 0.11 * (mnoise.turbulence(p * 3.4 + off, 3, False) - 0.45)
            d += 0.035 * (mnoise.turbulence(p * 9.0, 2, False) - 0.45)
            s = Vector((0.80, 0.68, 0.52))
        else:
            d = 1.0 + 0.42 * (mnoise.turbulence(p * 1.05 + off, 2, True) - 0.38) + 0.16 * (mnoise.turbulence(p * 3.0 + off, 3, True) - 0.42)
            d += 0.04 * (mnoise.turbulence(p * 8.0, 2, True) - 0.45)
            s = Vector((0.62, 0.58, 0.86))
        q = Vector((p.x * s.x, p.y * s.y, p.z * s.z)) * d
        # 底部压平（落在沙里）
        floor = -0.30 * s.z
        if q.z < floor:
            q.z = floor + (q.z - floor) * 0.10
        v.co = q
    o = obj_from_bm(kind + "_hi", bm)
    return o


# ============================================================================= 材质（Object 坐标高度渐变 + 噪声斑驳 + 顶面藻类 + 程序化 bump）
def _mat(name):
    m = bpy.data.materials.new(name)
    m.use_nodes = True
    nt = m.node_tree
    nt.nodes.clear()
    out = nt.nodes.new("ShaderNodeOutputMaterial")
    out.location = (900, 0)
    b = nt.nodes.new("ShaderNodeBsdfPrincipled")
    b.location = (620, 0)
    nt.links.new(b.outputs["BSDF"], out.inputs["Surface"])
    return m, nt, b


def _inp(node, name, val):
    s = node.inputs[name]
    if isinstance(val, (tuple, list)):
        v = tuple(val)
        if len(v) == 3 and len(s.default_value) == 4:
            v = v + (1.0,)
        s.default_value = v
    else:
        s.default_value = val


def _node(nt, typ, x, y, **inp):
    n = nt.nodes.new(typ)
    n.location = (x, y)
    for k, v in inp.items():
        if k.startswith("p_"):
            setattr(n, k[2:], v)
            continue
        try:
            _inp(n, k.replace("_", " "), v)
        except KeyError:
            setattr(n, k, v)
    return n


def mat_gradient(name, stops, zmax, noise_amt=0.40, cnoise=(0.22, 0.2, 0.12), noise_scale=3.2, noise_lo=0.36, noise_hi=0.68,
                 bump_scale=26.0, bump=0.5, bump_d=0.03, rough=0.84, up_amt=0.0, cup=((0.35, 0.85), (0.12, 0.17, 0.055)),
                 metallic=0.0):
    """stops: [(pos 0..1, (r,g,b)), ...] 按 Object Z 的高度渐变；cup: (法线朝上阈值区间, 顶面覆盖色)。"""
    m, nt, b = _mat(name)
    tc = _node(nt, "ShaderNodeTexCoord", -1050, 0)
    sep = _node(nt, "ShaderNodeSeparateXYZ", -850, 140)
    nt.links.new(tc.outputs["Object"], sep.inputs["Vector"])
    mr = _node(nt, "ShaderNodeMapRange", -650, 140, From_Min=0.0, From_Max=zmax, To_Min=0.0, To_Max=1.0)
    nt.links.new(sep.outputs["Z"], mr.inputs["Value"])
    rp = nt.nodes.new("ShaderNodeValToRGB")
    rp.location = (-440, 140)
    el = rp.color_ramp.elements
    while len(el) > 1:
        el.remove(el[-1])
    el[0].position = stops[0][0]
    el[0].color = (*stops[0][1], 1.0)
    for pos, col in stops[1:]:
        e = el.new(pos)
        e.color = (*col, 1.0)
    nt.links.new(mr.outputs["Result"], rp.inputs["Fac"])
    # 噪声斑驳
    mp = _node(nt, "ShaderNodeMapping", -850, -140, Scale=(noise_scale, noise_scale, noise_scale))
    nt.links.new(tc.outputs["Object"], mp.inputs["Vector"])
    n1 = _node(nt, "ShaderNodeTexNoise", -650, -140, Scale=1.0, Detail=7.0, Roughness=0.62, Distortion=0.45)
    nt.links.new(mp.outputs["Vector"], n1.inputs["Vector"])
    r1 = nt.nodes.new("ShaderNodeValToRGB")
    r1.location = (-440, -140)
    r1.color_ramp.elements[0].position = noise_lo
    r1.color_ramp.elements[0].color = (0, 0, 0, 1)
    r1.color_ramp.elements[1].position = noise_hi
    r1.color_ramp.elements[1].color = (1, 1, 1, 1)
    nt.links.new(n1.outputs["Fac"], r1.inputs["Fac"])
    m1 = _node(nt, "ShaderNodeMath", -230, -140, operation="MULTIPLY", p_use_clamp=True)
    nt.links.new(r1.outputs["Color"], m1.inputs[0])
    m1.inputs[1].default_value = noise_amt
    mx1 = nt.nodes.new("ShaderNodeMixRGB")
    mx1.location = (-20, 60)
    mx1.inputs["Color2"].default_value = (*cnoise, 1.0)
    nt.links.new(rp.outputs["Color"], mx1.inputs["Color1"])
    nt.links.new(m1.outputs["Value"], mx1.inputs["Fac"])
    col_out = mx1.outputs["Color"]
    if up_amt > 0.0:
        geo = _node(nt, "ShaderNodeNewGeometry", -850, -420)
        sn = _node(nt, "ShaderNodeSeparateXYZ", -650, -420)
        nt.links.new(geo.outputs["Normal"], sn.inputs["Vector"])
        mu = _node(nt, "ShaderNodeMapRange", -440, -420, From_Min=cup[0][0], From_Max=cup[0][1], To_Min=0.0, To_Max=1.0)
        nt.links.new(sn.outputs["Z"], mu.inputs["Value"])
        mu2 = _node(nt, "ShaderNodeMath", -230, -420, operation="MULTIPLY", p_use_clamp=True)
        nt.links.new(mu.outputs["Result"], mu2.inputs[0])
        nt.links.new(r1.outputs["Color"], mu2.inputs[1])
        mu3 = _node(nt, "ShaderNodeMath", -40, -420, operation="MULTIPLY", p_use_clamp=True)
        nt.links.new(mu2.outputs["Value"], mu3.inputs[0])
        mu3.inputs[1].default_value = up_amt
        mx2 = nt.nodes.new("ShaderNodeMixRGB")
        mx2.location = (200, 60)
        mx2.inputs["Color2"].default_value = (*cup[1], 1.0)
        nt.links.new(col_out, mx2.inputs["Color1"])
        nt.links.new(mu3.outputs["Value"], mx2.inputs["Fac"])
        col_out = mx2.outputs["Color"]
    nt.links.new(col_out, b.inputs["Base Color"])
    b.inputs["Roughness"].default_value = rough
    b.inputs["Metallic"].default_value = metallic
    mp2 = _node(nt, "ShaderNodeMapping", -850, -700, Scale=(bump_scale, bump_scale, bump_scale))
    nt.links.new(tc.outputs["Object"], mp2.inputs["Vector"])
    n2 = _node(nt, "ShaderNodeTexNoise", -650, -700, Scale=1.0, Detail=6.0, Roughness=0.7)
    nt.links.new(mp2.outputs["Vector"], n2.inputs["Vector"])
    bp = _node(nt, "ShaderNodeBump", 360, -260, Strength=bump, Distance=bump_d)
    nt.links.new(n2.outputs["Fac"], bp.inputs["Height"])
    nt.links.new(bp.outputs["Normal"], b.inputs["Normal"])
    return m


def hi_material(kind):
    if kind == "staghorn":
        return mat_gradient("staghorn_mat", [(0.0, (0.10, 0.075, 0.045)), (0.30, (0.28, 0.20, 0.11)), (0.62, (0.50, 0.39, 0.21)),
                                             (0.86, (0.74, 0.67, 0.47)), (1.0, (0.86, 0.83, 0.70))], zmax=1.05,
                            noise_amt=0.42, cnoise=(0.30, 0.24, 0.14), noise_scale=3.0, bump_scale=22.0, bump=0.55)
    if kind == "brain":
        return mat_gradient("brain_mat", [(0.0, (0.13, 0.11, 0.05)), (0.45, (0.30, 0.27, 0.11)), (0.8, (0.40, 0.35, 0.15)),
                                          (1.0, (0.46, 0.40, 0.17))], zmax=0.62,
                            noise_amt=0.5, cnoise=(0.19, 0.19, 0.075), noise_scale=2.4, bump_scale=30.0, bump=0.6)
    if kind == "seafan":
        return mat_gradient("seafan_mat", [(0.0, (0.22, 0.04, 0.07)), (0.4, (0.44, 0.09, 0.13)), (0.75, (0.60, 0.17, 0.16)),
                                           (1.0, (0.80, 0.42, 0.28))], zmax=0.95,
                            noise_amt=0.30, cnoise=(0.30, 0.08, 0.10), noise_scale=4.0, bump_scale=34.0, bump=0.35, bump_d=0.012, rough=0.8)
    if kind == "table":
        return mat_gradient("table_mat", [(0.0, (0.26, 0.20, 0.11)), (0.35, (0.36, 0.29, 0.16)), (0.72, (0.50, 0.42, 0.23)),
                                          (0.92, (0.66, 0.58, 0.37)), (1.0, (0.80, 0.74, 0.56))], zmax=0.72,
                            noise_amt=0.38, cnoise=(0.28, 0.24, 0.13), noise_scale=3.4, bump_scale=22.0, bump=0.55)
    if kind == "rock_a":
        return mat_gradient("rock_a_mat", [(0.0, (0.12, 0.115, 0.10)), (0.45, (0.23, 0.215, 0.185)), (0.8, (0.30, 0.28, 0.235)),
                                           (1.0, (0.38, 0.35, 0.30))], zmax=0.70,
                            noise_amt=0.55, cnoise=(0.13, 0.125, 0.10), noise_scale=2.6, bump_scale=16.0, bump=0.7, bump_d=0.05, rough=0.9,
                            up_amt=0.75, cup=((0.30, 0.80), (0.115, 0.145, 0.05)))
    return mat_gradient("rock_b_mat", [(0.0, (0.11, 0.105, 0.09)), (0.45, (0.21, 0.20, 0.175)), (0.8, (0.29, 0.27, 0.23)),
                                       (1.0, (0.36, 0.34, 0.29))], zmax=1.05,
                        noise_amt=0.5, cnoise=(0.12, 0.115, 0.095), noise_scale=2.2, bump_scale=15.0, bump=0.7, bump_d=0.05, rough=0.9,
                        up_amt=0.65, cup=((0.30, 0.80), (0.11, 0.14, 0.05)))


# ============================================================================= 预览棚（沙地 + 深青渐变世界 + 三盏面光）
def _mat_sand():
    m, nt, b = _mat("StudioSand")
    tc = _node(nt, "ShaderNodeTexCoord", -800, 0)
    mp = _node(nt, "ShaderNodeMapping", -620, 80, Scale=(1.6, 1.6, 1.6))
    nt.links.new(tc.outputs["Object"], mp.inputs["Vector"])
    n1 = _node(nt, "ShaderNodeTexNoise", -440, 80, Scale=1.0, Detail=5.0, Roughness=0.6)
    nt.links.new(mp.outputs["Vector"], n1.inputs["Vector"])
    r1 = nt.nodes.new("ShaderNodeValToRGB")
    r1.location = (-260, 80)
    r1.color_ramp.elements[0].position = 0.34
    r1.color_ramp.elements[0].color = (0.15, 0.14, 0.092, 1.0)
    r1.color_ramp.elements[1].position = 0.68
    r1.color_ramp.elements[1].color = (0.265, 0.235, 0.15, 1.0)
    nt.links.new(n1.outputs["Fac"], r1.inputs["Fac"])
    nt.links.new(r1.outputs["Color"], b.inputs["Base Color"])
    b.inputs["Roughness"].default_value = 1.0
    mp2 = _node(nt, "ShaderNodeMapping", -620, -240, Scale=(9.0, 9.0, 9.0))
    nt.links.new(tc.outputs["Object"], mp2.inputs["Vector"])
    n2 = _node(nt, "ShaderNodeTexNoise", -440, -240, Scale=1.0, Detail=5.0, Roughness=0.6)
    nt.links.new(mp2.outputs["Vector"], n2.inputs["Vector"])
    bp = _node(nt, "ShaderNodeBump", 200, -240, Strength=0.5, Distance=0.03)
    nt.links.new(n2.outputs["Fac"], bp.inputs["Height"])
    nt.links.new(bp.outputs["Normal"], b.inputs["Normal"])
    return m


def setup_studio(scene):
    sm = _mat_sand()
    me = bpy.data.meshes.new("StudioGround")
    me.from_pydata([(-40, -40, 0), (40, -40, 0), (40, 40, 0), (-40, 40, 0)], [], [(0, 1, 2, 3)])
    me.update()
    me.materials.append(sm)
    o = bpy.data.objects.new("StudioGround", me)
    scene.collection.objects.link(o)
    w = bpy.data.worlds.new("StudioSea")
    scene.world = w
    w.use_nodes = True
    nt = w.node_tree
    nt.nodes.clear()
    out = nt.nodes.new("ShaderNodeOutputWorld")
    bg = nt.nodes.new("ShaderNodeBackground")
    bg.inputs["Strength"].default_value = 1.0
    tcw = nt.nodes.new("ShaderNodeTexCoord")
    sep = nt.nodes.new("ShaderNodeSeparateXYZ")
    rw = nt.nodes.new("ShaderNodeValToRGB")
    rw.color_ramp.elements[0].position = 0.30
    rw.color_ramp.elements[0].color = (0.004, 0.014, 0.020, 1)
    rw.color_ramp.elements[1].position = 0.72
    rw.color_ramp.elements[1].color = (0.035, 0.135, 0.155, 1)
    nt.links.new(tcw.outputs["Generated"], sep.inputs["Vector"])
    nt.links.new(sep.outputs["Z"], rw.inputs["Fac"])
    nt.links.new(rw.outputs["Color"], bg.inputs["Color"])
    nt.links.new(bg.outputs["Background"], out.inputs["Surface"])

    def area(name, loc, target, energy, size, color):
        ld = bpy.data.lights.new(name, "AREA")
        ld.energy = energy
        ld.size = size
        ld.color = color
        lo = bpy.data.objects.new(name, ld)
        scene.collection.objects.link(lo)
        lo.location = Vector(loc)
        lo.rotation_euler = (Vector(target) - Vector(loc)).to_track_quat("-Z", "Y").to_euler()
        return lo

    area("St_Key", (2.4, 2.9, 3.4), (0, 0, 0.45), 260.0, 2.2, (1.0, 0.96, 0.86))
    area("St_Fill", (-3.0, 2.2, 1.8), (0, 0, 0.4), 85.0, 2.6, (0.50, 0.78, 1.0))
    area("St_Rim", (-0.8, -3.0, 2.0), (0, 0, 0.5), 130.0, 1.6, (0.62, 0.9, 1.0))
    cam_d = bpy.data.cameras.new("StudioCam")
    cam_d.lens = 55.0
    cam_d.sensor_width = 36.0
    cam = bpy.data.objects.new("StudioCam", cam_d)
    scene.collection.objects.link(cam)
    scene.camera = cam
    return cam


def render_preview(scene, cam, out_path, az_deg=32.0, el_deg=14.0, dist=3.3, target=(0.0, 0.0, 0.42), samples=32, res=(800, 600), exposure=0.25):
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
    for vt, look in (("AgX", "AgX - Medium High Contrast"), ("Filmic", "Medium High Contrast"), ("Standard", "None")):
        try:
            scene.view_settings.view_transform = vt
            scene.view_settings.look = look
            break
        except Exception:
            continue
    scene.view_settings.exposure = exposure
    az, el = math.radians(az_deg), math.radians(el_deg)
    tg = Vector(target)
    cam.location = tg + Vector((dist * math.cos(el) * math.sin(az), dist * math.cos(el) * math.cos(az), dist * math.sin(el)))
    cam.rotation_euler = (tg - cam.location).to_track_quat("-Z", "Y").to_euler()
    scene.render.filepath = out_path
    t0 = time.time()
    bpy.ops.render.render(write_still=True)
    return time.time() - t0


# ============================================================================= 单资产流程
def build_asset(kind, args):
    t_all = time.time()
    scene = EC.reset_scene()
    scene.cycles.device = "CPU"
    report = {"kind": kind, "zh": ZH[kind], "res": args.res, "steps": {}}

    # --- 高模
    t0 = time.time()
    lo_parametric = None
    if kind == "staghorn":
        hi, nballs = build_staghorn_hi()
        report["metaballs"] = nballs
        displace_normals(hi, 0.007, 11.0, 2)
        normalize_obj(hi, width=1.22, height=1.02)
        report["build_notes"] = "metaball 枝干链（%d 球）→ 网格 → 法线湍流位移" % nballs
    elif kind == "brain":
        hi = build_brain_hi()
        normalize_obj(hi, width=1.18, height=0.52)
        report["build_notes"] = "132×76 UV 球椭球化 + Voronoi F2-F1 沟槽位移"
    elif kind == "seafan":
        hi, nseg, nlink = build_fan_hi()
        m = hi.modifiers.new("Subsurf", "SUBSURF")
        m.levels = 2
        m.render_levels = 2
        EC.apply_modifier(hi, "Subsurf")
        displace_normals(hi, 0.0025, 30.0, 2)
        normalize_obj(hi, width=1.25, height=1.02)
        lo_parametric = build_fan_lo()
        normalize_obj(lo_parametric, width=1.25, height=1.02)
        report["fan_segments"] = nseg
        report["fan_links"] = nlink
        report["build_notes"] = "平面二叉分枝 %d 段 + 吻合枝 %d 条，8 边管 + Subsurf1；低模同一骨架 4 边管" % (nseg, nlink)
    elif kind == "table":
        hi = build_table_hi()
        displace_normals(hi, 0.006, 14.0, 2)
        normalize_obj(hi, width=1.30)
        report["build_notes"] = "极坐标板 128×30 + 底脊 + 茎干"
    else:
        hi = build_rock_hi(kind, seed=3 if kind == "rock_a" else 8)
        normalize_obj(hi, width=1.35 if kind == "rock_a" else 1.05, height=0.95 if kind == "rock_a" else 1.25)
        report["build_notes"] = "icosphere subdiv5 + 湍流位移（%s）" % ("低频软湍流" if kind == "rock_a" else "硬湍流棱脊")
    hi.name = kind + "_hi"
    hi.data.name = kind + "_hi"
    hi.data.materials.clear()
    hi_mat = hi_material(kind)
    hi.data.materials.append(hi_mat)
    for p in hi.data.polygons:
        p.use_smooth = True
    report["hi_tris"] = EC.tri_count(hi)
    report["steps"]["hi_build_s"] = round(time.time() - t0, 2)
    print("[%s] hi tris=%d (%.1fs)" % (kind, report["hi_tris"], report["steps"]["hi_build_s"]))
    if args.dry:
        lo = lo_parametric if lo_parametric is not None else decimate_copy(hi, TARGET_LO, kind + "_lo")
        report["lo_tris"] = EC.tri_count(lo)
        mn, mx = bbox(lo)
        report["bbox"] = {"min": [round(v, 3) for v in mn], "max": [round(v, 3) for v in mx]}
        print("[%s] DRY lo tris=%d bbox=%s" % (kind, report["lo_tris"], report["bbox"]))
        EC.save_report(os.path.join(OUT_DIR, "build_report.json"), kind, report)
        return report

    # --- 低模
    t0 = time.time()
    tmp_mat = bpy.data.materials.new(kind + "_lo_tmp")
    tmp_mat.use_nodes = True
    if lo_parametric is not None:
        lo = lo_parametric
        lo.name = kind + "_lo"
        lo.data.materials.clear()
        lo.data.materials.append(tmp_mat)
    else:
        lo = decimate_copy(hi, TARGET_LO, kind + "_lo")
        lo.data.materials.clear()
        lo.data.materials.append(tmp_mat)
    for p in lo.data.polygons:
        p.use_smooth = True
        p.material_index = 0
    report["lo_tris"] = EC.tri_count(lo)
    report["lo_verts"] = len(lo.data.vertices)
    mn, mx = bbox(lo)
    report["bbox"] = {"min": [round(v, 3) for v in mn], "max": [round(v, 3) for v in mx]}
    report["steps"]["lo_build_s"] = round(time.time() - t0, 2)
    if report["lo_tris"] > 1500:
        raise SystemExit("[%s] LO TRIS OVER BUDGET: %d > 1500" % (kind, report["lo_tris"]))
    print("[%s] lo tris=%d bbox=%s" % (kind, report["lo_tris"], report["bbox"]))

    # --- UV
    t0 = time.time()
    report["uv_method"] = EC.smart_uv(lo, angle=66.0, margin=0.012)
    report["uv"] = EC.uv_bounds(lo)
    report["steps"]["uv_s"] = round(time.time() - t0, 2)

    # --- 烘焙
    paths = {k: os.path.join(OUT_DIR, "%s_%s.png" % (kind, k)) for k in ("basecolor", "normal", "ao")}
    cage = 0.06 if kind != "seafan" else 0.035
    maxray = 0.30
    bt = {}
    bt["normal"] = EC.bake_channel(lo, hi, tmp_mat, args.res, args.bake_samples, "NORMAL", paths["normal"], "Non-Color", margin=12, cage=cage, max_ray=maxray)
    bt["basecolor"] = EC.bake_channel(lo, hi, tmp_mat, args.res, args.bake_samples, "DIFFUSE", paths["basecolor"], "sRGB", margin=12, cage=cage, max_ray=maxray)
    bt["ao"] = EC.bake_channel(lo, hi, tmp_mat, args.res, max(args.bake_samples, 6), "AO", paths["ao"], "Non-Color", margin=12, cage=cage, max_ray=maxray, ao_dist=0.55)
    report["bake_s"] = {k: round(v, 2) for k, v in bt.items()}
    report["bake_total_s"] = round(sum(bt.values()), 2)
    report["ao_mul"] = EC.multiply_ao(paths["basecolor"], paths["ao"], floor=AO_FLOOR, gamma=1.0)
    report["texture_res"] = args.res
    report["textures"] = {k: os.path.getsize(v) for k, v in paths.items()}
    print("[%s] bake %s  ao_mul %s" % (kind, report["bake_s"], report["ao_mul"]))

    # --- 低模材质 + GLB
    lo.data.materials.clear()
    baked = EC.make_baked_mat(kind + "_baked", paths, normal_strength=1.1, double_sided=True)
    lo.data.materials.append(baked)
    for p in lo.data.polygons:
        p.material_index = 0
    glb = os.path.join(OUT_DIR, "%s.glb" % kind)
    hi.hide_render = True
    hi.hide_viewport = True
    report["glb_bytes"] = EC.export_glb([lo], glb)
    s = EC.glb_summary(glb)
    report["glb"] = {k: s[k] for k in ("file", "bytes", "tris", "meshes", "primitives", "attrs", "materials", "images", "nan", "nodes")}
    report["steps"]["export_s"] = round(time.time() - t0, 2)
    print("[%s] glb %.2f MB tris=%d images=%s" % (kind, report["glb_bytes"] / 1e6, s["tris"], [im["name"] for im in s["images"]]))

    # --- 预览
    if not args.no_preview:
        t0 = time.time()
        cam = setup_studio(scene)
        out = os.path.join(OUT_DIR, "%s_preview.png" % kind)
        dist = 3.3 if kind not in ("rock_b", "seafan") else 3.4
        dt = render_preview(scene, cam, out, az_deg=32.0, el_deg=13.0, dist=dist, target=(0.0, 0.0, 0.42 if kind != "rock_b" else 0.55),
                            samples=args.preview_samples, res=args.pv_res)
        report["preview"] = os.path.basename(out)
        report["preview_s"] = round(dt, 1)
        report["steps"]["preview_s"] = round(time.time() - t0, 1)
        print("[%s] preview %.1fs" % (kind, dt))

    report["total_s"] = round(time.time() - t_all, 2)
    EC.save_report(os.path.join(OUT_DIR, "build_report.json"), kind, report)
    print("[DONE] " + json.dumps({k: v for k, v in report.items() if k not in ("glb",)}, ensure_ascii=False))
    return report


class Args:
    def __init__(self):
        self.kinds = []
        self.res = 1024
        self.bake_samples = 8
        self.preview_samples = 32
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
        a.kinds = ["staghorn", "brain"]
    return a


def main():
    argv = sys.argv[sys.argv.index("--") + 1:] if "--" in sys.argv else []
    args = parse_args(argv)
    os.makedirs(OUT_DIR, exist_ok=True)
    for k in args.kinds:
        build_asset(k, args)


if __name__ == "__main__":
    main()
