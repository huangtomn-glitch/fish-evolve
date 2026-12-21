#!/usr/bin/env python3
"""build_wreck.py — 18 世纪木质沉船环境资产（Blender 4.2 无头 / bpy）。

流程：参数化高模（肋骨 / 船壳板+破洞 / 甲板 / 尾楼栏杆 / 断桅+倒桅 / 破帆 / 缆绳 / 锚+锚链 / 火炮 / 木桶箱子 / 附着物）
      → 程序化材质（木纹污渍+青苔水线带+AO）→ Cycles Selected→Active 烘 2048² BaseColor / Normal / Roughness / AO
      → AO 乘入基色 → 低模（≤30k 三角，smart_project UV）GLB → Cycles 预览渲染。

用法（Blender 4.2 无头）：
  $BL -b -P tools/blender/build_wreck.py -- [--res 2048] [--bake-samples 8] [--preview-samples 56] [--fast] [--dry]
                                            [--no-preview] [--views a,b] [--pv-res 1440x810]
坐标系：Blender Z-up；x=船长（+x 船头），y=船宽（y>0 高舷露出沙面，y<0 低舷埋沙），z=高度（z=0 沙面）。
船体在「直立船体空间」建造（与 wreck.js 同一套 halfBeam/sheerY/keelY 型线），最后统一乘
  ROLL = Translate(0,0,-SINK) · RotX(+HEEL)   （HEEL=24°，SINK=0.95，与 wreck.js 的 24° 横倾 / 下沉 0.95 一致）
→ 与游戏 wreck.js 同一姿态约定：glb 原点放在海床面即可，低舷半埋在沙里。
导出：assets/env/wreck.glb + wreck_{basecolor,normal,roughness,ao}.png + wreck_preview.png / wreck_preview_b.png
"""
import sys
import os
import math
import time
import json

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.dirname(os.path.dirname(HERE))
OUT_DIR = os.path.join(ROOT, "assets", "env")
if HERE not in sys.path:
    sys.path.insert(0, HERE)

import bpy
import numpy as np
from mathutils import Vector, Matrix, Euler
from mathutils import noise as mnoise

import env_common as EC

# ============================================================================= 基本数学
IDENT = Matrix.Identity(4)
X0, X1 = -15.0, 13.7          # 船尾 / 船头 x（与 wreck.js 相同）
HL = X1 - X0
BEAM = 5.0
HEEL = math.radians(24.0)
SINK = 0.95
ROLL_M = Matrix.Translation((0.0, 0.0, -SINK)) @ Matrix.Rotation(HEEL, 4, "X")
HI_SIDE, LO_SIDE = -1, 1       # side=-1 → 高舷（y>0，露出沙面）；side=+1 → 低舷（y<0，埋沙）

M_HULL, M_TIMBER, M_DECK, M_IRON, M_SAIL, M_ROPE, M_FOUL, M_ALGAE, M_GLASS, M_DARK = range(10)
MAT_NAMES = ["wood_hull", "wood_timber", "wood_deck", "iron", "sail", "rope", "fouling", "algae", "glass", "inner_dark"]

CUR = {}   # 当前密度参数（给 add_box / add_sweep 等原语读 warp / sub）
AO_FLOOR = 0.46   # AO 乘进基色时的下限（occ = AO_FLOOR + (1-AO_FLOOR)*ao），避免整体压得太黑


def clamp(x, a=0.0, b=1.0):
    return a if x < a else (b if x > b else x)


def lerp(a, b, t):
    return a + (b - a) * t


def smoothstep(a, b, x):
    t = clamp((x - a) / (b - a))
    return t * t * (3.0 - 2.0 * t)


def hash01(i, j=0, k=0):
    n = math.sin(i * 12.9898 + j * 78.233 + k * 37.719) * 43758.5453
    return n - math.floor(n)


def vnoise2(x, y):
    ix = math.floor(x)
    iy = math.floor(y)
    fx = x - ix
    fy = y - iy
    fx = fx * fx * (3 - 2 * fx)
    fy = fy * fy * (3 - 2 * fy)
    a = hash01(ix, iy)
    b = hash01(ix + 1, iy)
    c = hash01(ix, iy + 1)
    d = hash01(ix + 1, iy + 1)
    return a + (b - a) * fx + (c - a) * fy + (a - b - c + d) * fx * fy


def fbm(x, y, octaves=2):
    v = 0.0
    amp = 0.5
    for _ in range(octaves):
        v += amp * vnoise2(x, y)
        x = x * 2.03 + 11.7
        y = y * 2.03 + 5.3
        amp *= 0.5
    return v


# ============================================================================= 船体型线（同 wreck.js）
def half_beam(s):
    s = clamp(s)
    if s < 0.30:
        return 3.5 + 1.5 * smoothstep(0, 0.30, s)
    if s < 0.62:
        return BEAM
    f = (1 - s) / 0.38
    return 0.10 + (BEAM - 0.10) * (f ** 0.68)


def sheer_y(s):
    s = clamp(s)
    return 4.15 + 2.65 * (1 - smoothstep(0, 0.34, s)) + 1.3 * smoothstep(0.68, 1.0, s)


def keel_y(s):
    s = clamp(s)
    y = 0.0
    if s < 0.10:
        y += 1.35 * (1 - s / 0.10) ** 2.2
    if s > 0.80:
        y += 5.3 * ((s - 0.80) / 0.20) ** 2.3
    return y


def sX(x):
    return (x - X0) / HL


def hull_pt(s, u, side):
    """船壳外表面：s∈[0,1] 沿船长，u∈[0,1] 龙骨→舷缘。返回直立空间 Blender 坐标（y = -zz*side）。"""
    s = clamp(s, 0.0004, 0.9996)
    u = clamp(u)
    b = half_beam(s)
    h = sheer_y(s)
    k = keel_y(s)
    zz = b * (1 - (1 - u) ** 1.6) ** 0.82
    yy = k + (h - k) * (u ** 0.92)
    return Vector((X0 + s * HL, -zz * side, yy))


def hull_n(s, u, side):
    e = 0.004
    a = hull_pt(s, min(1.0, u + e), side)
    b = hull_pt(s, max(0.0, u - e), side)
    n = Vector((0.0, -side * (a.z - b.z), -(a.y - b.y)))
    if n.length < 1e-9:
        return Vector((0.0, -side, 0.0))
    return n.normalized()


def hull_z_at_y(s, y):
    """站在 s 处、高度 y 的船壳半宽（外表面）。"""
    k = keel_y(s)
    h = sheer_y(s)
    u = clamp((y - k) / max(1e-4, h - k)) ** (1.0 / 0.92)
    return half_beam(s) * (1 - (1 - u) ** 1.6) ** 0.82


def T3(x, y, z):
    """wreck.js 直立空间坐标 (x, 上, 侧) → 本脚本直立空间 Blender (x, -侧, 上)。"""
    return Vector((x, -z, y))


# ============================================================================= 网格累积器
class MB:
    """三角/四边形累积器。所有面都带参考方向 ref，自动纠正绕序（法线朝外 / 朝观察侧）。
    xf=None 时用 self.xf（本脚本自建 MB 的 self.xf=None，所有原语都显式传 xf）。"""

    def __init__(self, xf=None, mat=None):
        self.v = []
        self.f = []
        self.fm = []
        self.fs = []
        self.xf = xf
        self.mat = mat
        self.marks = []

    def mark(self, name):
        self.marks.append((name, len(self.f)))

    def _m(self, xf):
        return self.xf if xf is None else xf

    def _p(self, p, m):
        if m is None:
            return (float(p[0]), float(p[1]), float(p[2]))
        q = m @ Vector((p[0], p[1], p[2]))
        return (q.x, q.y, q.z)

    def _r(self, r, m):
        rv = Vector(r)
        if m is None:
            return rv
        return m.to_3x3() @ rv

    def quad(self, a, b, c, d, ref, mat, xf=None, smooth=True):
        m = self._m(xf)
        A, B, C, D = Vector(a), Vector(b), Vector(c), Vector(d)
        n = (B - A).cross(C - A)
        if n.length < 1e-10:
            n = (C - A).cross(D - A)
        if n.dot(self._r(ref, m)) < 0.0:
            b, d = d, b
        i0 = len(self.v)
        self.v.append(self._p(a, m))
        self.v.append(self._p(b, m))
        self.v.append(self._p(c, m))
        self.v.append(self._p(d, m))
        self.f.append((i0, i0 + 1, i0 + 2, i0 + 3))
        self.fm.append(0 if self.mat is not None else mat)
        self.fs.append(smooth)

    def tri(self, a, b, c, ref, mat, xf=None, smooth=True):
        m = self._m(xf)
        A, B, C = Vector(a), Vector(b), Vector(c)
        n = (B - A).cross(C - A)
        if n.dot(self._r(ref, m)) < 0.0:
            b, c = c, b
        i0 = len(self.v)
        self.v.append(self._p(a, m))
        self.v.append(self._p(b, m))
        self.v.append(self._p(c, m))
        self.f.append((i0, i0 + 1, i0 + 2))
        self.fm.append(0 if self.mat is not None else mat)
        self.fs.append(smooth)

    def tri_count(self):
        return sum(len(f) - 2 for f in self.f)

    def part_tris(self):
        out = []
        for i, (name, fi) in enumerate(self.marks):
            fj = self.marks[i + 1][1] if i + 1 < len(self.marks) else len(self.f)
            out.append((name, sum(len(f) - 2 for f in self.f[fi:fj])))
        return out


# ============================================================================= 几何原语
def add_sweep(mb, pts, ups, w, h, mat, xf=ROLL_M, caps=True, warp=0.0, seed=0):
    """沿折线扫矩形截面：宽 w 沿 (t×up)，厚 h 沿 up。pts / ups 已采样。"""
    n = len(pts)
    P = [Vector(p) for p in pts]
    U = [Vector(u) for u in ups] if isinstance(ups, list) else [Vector(ups)] * n
    rings = []
    for i in range(n):
        if i == 0:
            t = P[1] - P[0]
        elif i == n - 1:
            t = P[-1] - P[-2]
        else:
            t = P[i + 1] - P[i - 1]
        if t.length < 1e-9:
            t = Vector((1, 0, 0))
        t = t.normalized()
        up = U[i].normalized() if U[i].length > 1e-9 else Vector((0, 0, 1))
        sd = t.cross(up)
        if sd.length < 1e-6:
            sd = t.cross(Vector((1, 0, 0)))
            if sd.length < 1e-6:
                sd = t.cross(Vector((0, 1, 0)))
        sd.normalize()
        u2 = sd.cross(t)
        ww, hh = w, h
        cx = cy = 0.0
        if warp:
            ww = w * (1.0 + warp * (hash01(seed * 131 + i * 7, 1.7) - 0.5))
            hh = h * (1.0 + warp * (hash01(seed * 71 + i * 13 + 5, 2.3) - 0.5))
            cx = warp * w * 0.5 * (hash01(seed * 17 + i * 3 + 1, 3.1) - 0.5)
            cy = warp * h * 0.5 * (hash01(seed * 37 + i * 11 + 2, 4.7) - 0.5)
        c = P[i] + sd * cx + u2 * cy
        rings.append(([c - sd * ww / 2 - u2 * hh / 2, c + sd * ww / 2 - u2 * hh / 2,
                       c + sd * ww / 2 + u2 * hh / 2, c - sd * ww / 2 + u2 * hh / 2], c, t))
    for i in range(n - 1):
        r0, c0, _ = rings[i]
        r1, c1, _ = rings[i + 1]
        for k in range(4):
            a, b = r0[k], r0[(k + 1) % 4]
            c, d = r1[(k + 1) % 4], r1[k]
            mb.quad(a, b, c, d, (a + b) * 0.5 - (c0 + c1) * 0.5, mat, xf)
    if caps:
        r0, c0, t0 = rings[0]
        r1, c1, t1 = rings[-1]
        mb.quad(r0[0], r0[1], r0[2], r0[3], -t0, mat, xf)
        mb.quad(r1[0], r1[1], r1[2], r1[3], t1, mat, xf)


def add_box(mb, center, size, mat, xf=None, rot=None, sub=None, warp=None, seed=0):
    """长方体：local x 为长边；rot=(rx,ry,rz) 欧拉在其自身局部系旋转；sub 段细分 + warp 让高模有木料歪斜。"""
    if sub is None:
        sub = CUR.get("box_sub", 1)
    if warp is None:
        warp = CUR.get("warp", 0.0)
    L = size[0]
    pts = [((i / sub - 0.5) * L, 0.0, 0.0) for i in range(sub + 1)]
    ups = [(0.0, 0.0, 1.0)] * (sub + 1)
    frame = Matrix.Translation(Vector(center))
    if rot is not None:
        frame = frame @ Euler(rot, "XYZ").to_matrix().to_4x4()
    if xf is None:
        xf = ROLL_M
    frame = xf @ frame
    add_sweep(mb, pts, ups, size[1], size[2], mat, xf=frame, caps=True, warp=warp, seed=seed)


def add_tube(mb, pts, radii, sides, mat, xf=ROLL_M, cap0=True, cap1=True, phase=0.0):
    """沿折线的锥形圆管（平行输运标架）。radii: 标量或每点半径列表。"""
    n = len(pts)
    P = [Vector(p) for p in pts]
    R = [float(radii)] * n if isinstance(radii, (int, float)) else list(radii)
    T = []
    for i in range(n):
        if i == 0:
            t = P[1] - P[0]
        elif i == n - 1:
            t = P[-1] - P[-2]
        else:
            t = P[i + 1] - P[i - 1]
        T.append(t.normalized() if t.length > 1e-9 else Vector((1, 0, 0)))
    ref = Vector((0, 0, 1)) if abs(T[0].z) < 0.9 else Vector((1, 0, 0))
    nrm = (ref - T[0] * ref.dot(T[0])).normalized()
    rings = []
    for i in range(n):
        if i > 0:
            nn = nrm - T[i] * nrm.dot(T[i])
            if nn.length < 1e-5:
                rr = Vector((0, 0, 1)) if abs(T[i].z) < 0.9 else Vector((1, 0, 0))
                nn = rr - T[i] * rr.dot(T[i])
            nrm = nn.normalized()
        b = T[i].cross(nrm)
        rings.append(([P[i] + (nrm * math.cos(phase + 2 * math.pi * k / sides) + b * math.sin(phase + 2 * math.pi * k / sides)) * R[i]
                       for k in range(sides)], P[i], T[i]))
    for i in range(n - 1):
        r0, c0, _ = rings[i]
        r1, c1, _ = rings[i + 1]
        for k in range(sides):
            k2 = (k + 1) % sides
            a, b, c, d = r0[k], r0[k2], r1[k2], r1[k]
            mb.quad(a, b, c, d, (a + b) * 0.5 - (c0 + c1) * 0.5, mat, xf)
    if cap0:
        r0, c0, t0 = rings[0]
        for k in range(sides):
            mb.tri(c0, r0[k], r0[(k + 1) % sides], -t0, mat, xf, smooth=False)
    if cap1:
        r1, c1, t1 = rings[-1]
        for k in range(sides):
            mb.tri(c1, r1[k], r1[(k + 1) % sides], t1, mat, xf, smooth=False)


def add_spike(mb, base, dirv, length, radius, sides, mat, xf=ROLL_M):
    """开口尖锥（木刺 / 藤壶）：底环 + 尖。"""
    dv = Vector(dirv).normalized()
    ref = Vector((0, 0, 1)) if abs(dv.z) < 0.9 else Vector((1, 0, 0))
    ax = (ref - dv * ref.dot(dv)).normalized()
    ay = dv.cross(ax)
    b = Vector(base)
    apex = b + dv * length
    ring = [b + (ax * math.cos(2 * math.pi * k / sides) + ay * math.sin(2 * math.pi * k / sides)) * radius for k in range(sides)]
    for k in range(sides):
        k2 = (k + 1) % sides
        mb.tri(ring[k], ring[k2], apex, (ring[k] + ring[k2]) * 0.5 - b, mat, xf, smooth=False)
    for k in range(sides):
        k2 = (k + 1) % sides
        mb.tri(b, ring[k], ring[k2], -dv, mat, xf, smooth=False)


def add_torus(mb, center, axis, R, r, rad_seg, tub_seg, mat, xf=ROLL_M, ax_hint=None, sx=1.0, sy=1.0):
    """圆环：axis=环轴；ax_hint 指定环内 x 轴（用于椭圆链环），sx/sy 为环内 x/y 缩放。"""
    axis = Vector(axis).normalized()
    h = Vector(ax_hint) if ax_hint is not None else (Vector((1, 0, 0)) if abs(axis.x) < 0.9 else Vector((0, 1, 0)))
    x = h - axis * h.dot(axis)
    if x.length < 1e-6:
        h = Vector((0, 1, 0)) if abs(axis.y) < 0.9 else Vector((0, 0, 1))
        x = h - axis * h.dot(axis)
    x.normalize()
    y = axis.cross(x)
    c0 = Vector(center)
    rings = []
    for i in range(tub_seg):
        th = 2 * math.pi * i / tub_seg
        cx = x * (math.cos(th) * R * sx) + y * (math.sin(th) * R * sy)
        out = (x * (math.cos(th) * sx) + y * (math.sin(th) * sy)).normalized()
        rings.append(([c0 + cx + out * (math.cos(2 * math.pi * j / rad_seg) * r) * sx + axis * (math.sin(2 * math.pi * j / rad_seg) * r * sy)
                       for j in range(rad_seg)], out))
    for i in range(tub_seg):
        ra, oa = rings[i]
        rb, ob = rings[(i + 1) % tub_seg]
        for j in range(rad_seg):
            j2 = (j + 1) % rad_seg
            mb.quad(ra[j], ra[j2], rb[j2], rb[j], (ra[j] + rb[j2]) * 0.5 - (c0 + (ra[j] + rb[j2]) * 0.5 - c0) * 0.0 - c0 if False else oa + ob, mat, xf)


def add_lathe(mb, profile, sides, mat, frame, phase=0.0, smooth=True):
    """回转体：profile=[(r, h), ...] 绕局部 z 轴；frame 把局部 (x,y,z) 映到世界。"""
    rings = []
    for (r, h) in profile:
        rings.append((r, h, [Vector((r * math.cos(phase + 2 * math.pi * k / sides), r * math.sin(phase + 2 * math.pi * k / sides), h)) for k in range(sides)],
                      [Vector((math.cos(phase + 2 * math.pi * k / sides), math.sin(phase + 2 * math.pi * k / sides), 0.0)) for k in range(sides)]))
    for i in range(len(profile) - 1):
        r0, h0, ring0, rad0 = rings[i]
        r1, h1, ring1, rad1 = rings[i + 1]
        for k in range(sides):
            k2 = (k + 1) % sides
            a, b, c, d = ring0[k], ring0[k2], ring1[k2], ring1[k]
            ref = (rad0[k] + rad0[k2]) * 0.5
            if h1 < h0:
                ref = ref - Vector((0, 0, 1)) * 1.0 if r0 < 1e-3 else ref
            if r0 < 1e-3 and r1 < 1e-3:
                continue
            if r0 < 1e-3:
                mb.tri(a, b, c, ref, mat, frame, smooth)
            elif r1 < 1e-3:
                mb.tri(a, b, d, ref, mat, frame, smooth)
            else:
                mb.quad(a, b, c, d, ref, mat, frame, smooth)


def frame_axis(origin, zdir, xhint=None):
    z = Vector(zdir).normalized()
    if xhint is None:
        xhint = Vector((1, 0, 0)) if abs(z.x) < 0.9 else Vector((0, 1, 0))
    x = Vector(xhint) - z * Vector(xhint).dot(z)
    if x.length < 1e-6:
        h = Vector((0, 1, 0)) if abs(z.y) < 0.9 else Vector((1, 0, 0))
        x = h - z * h.dot(z)
    x.normalize()
    y = z.cross(x)
    return Matrix(((x.x, y.x, z.x, origin[0]), (x.y, y.y, z.y, origin[1]), (x.z, y.z, z.z, origin[2]), (0, 0, 0, 1)))


def frame_euler(origin, rot=(0, 0, 0)):
    f = Matrix.Translation(Vector(origin))
    if rot != (0, 0, 0):
        f = f @ Euler(rot, "XYZ").to_matrix().to_4x4()
    return f


def catenary(p0, p1, sag, n=10, end_drop=0.0):
    """抛物线下垂（中点最大 sag）；end_drop 让末端沿 -z 再多掉一点。"""
    p0 = Vector(p0)
    p1 = Vector(p1)
    pts = []
    for i in range(n + 1):
        t = i / n
        p = p0.lerp(p1, t)
        p.z -= sag * 4 * t * (1 - t) + end_drop * t
        pts.append(p)
    return pts


def add_cloth(mb, ncu, ncv, sub, pos_fn, keep_fn, mat, xf=IDENT):
    """布片：ncu×ncv 粗格（破洞判定按粗格，hi/lo 共用），每格再 sub×sub 细分（hi 细节）。"""
    N = ncu * sub
    M = ncv * sub
    P = [[pos_fn(i / N, j / M) for i in range(N + 1)] for j in range(M + 1)]
    for cj in range(ncv):
        for ci in range(ncu):
            if not keep_fn(ci, cj):
                continue
            for sj in range(sub):
                for si in range(sub):
                    i = ci * sub + si
                    j = cj * sub + sj
                    a, b, c, d = P[j][i], P[j][i + 1], P[j + 1][i + 1], P[j + 1][i]
                    da = b - a
                    db = d - a
                    ref = da.cross(db)
                    if ref.length < 1e-12:
                        ref = Vector((0, 0, 1))
                    mb.quad(a, b, c, d, ref, mat, xf)


# ============================================================================= 缺板 / 破洞掩码（hi/lo 共用同一 20 格 × 12 列网格 → 洞口严丝合缝）
NCELL = 20
NSTRAKE = 12
# (side, k0, k1, c0, c1) 大破洞矩形：高舷（-1）几个大破口 + 低舷（1）两个
RECTS = [
    (-1, 3, 6, 2, 5),      # 高舷舯前大破口（约 5.7m × 1.4m）
    (-1, 7, 9, 12, 14),    # 高舷近船首破口
    (-1, 4, 5, 17, 18),    # 高舷首柱附近
    (-1, 9, 10, 8, 9),     # 高舷上缘小破口
    (-1, 2, 3, 10, 11),    # 高舷舭部
    (1, 4, 6, 8, 10),      # 低舷（埋沙侧）破口
    (1, 8, 9, 3, 4),
    (1, 2, 3, 14, 15),
]
# 炮门：高舷第 8 列（u 0.667..0.75 → 高约 2.86..3.2）三个格子打穿，让炮管真的从炮门伸出
GUNPORTS = {(-1, 8, 7), (-1, 8, 10), (-1, 8, 14)}


def _in_rect(side, k, c):
    for (sd, k0, k1, c0, c1) in RECTS:
        if sd == side and k0 <= k <= k1 and c0 <= c <= c1:
            return True
    return False


def is_hole(side, k, c):
    if (side, k, c) in GUNPORTS:
        return True
    if k < 0 or k >= NSTRAKE or c < 0 or c >= NCELL:
        return False
    if _in_rect(side, k, c):
        return True
    # 破口边缘的毛边：相邻格属于矩形时，约 42% 也掉
    for dk, dc in ((1, 0), (-1, 0), (0, 1), (0, -1)):
        if _in_rect(side, k + dk, c + dc) and hash01(side * 131 + k * 17, c * 29 + dk * 3, dc + 5) < 0.42:
            return True
    # 零星缺板：上缘（舷墙）更严重
    h = hash01(side * 57 + k * 31, c * 13 + 7)
    if k >= 10 and h < 0.07:
        return True
    if k >= 3 and h < 0.02:
        return True
    return False


# ============================================================================= 部件：船壳
def build_keel(mb, D):
    # 龙骨（沿 keel 线的方梁，随首尾上翘）
    n = D["keel_segs"]
    pts, ups = [], []
    for i in range(n + 1):
        s = lerp(0.004, 0.992, i / n)
        pts.append(Vector((X0 + s * HL, 0.0, keel_y(s) - 0.18)))
    for i in range(n + 1):
        a = pts[max(0, i - 1)]
        b = pts[min(n, i + 1)]
        t = (b - a).normalized()
        ups.append(Vector((-t.z, 0.0, t.x)).normalized())
    add_sweep(mb, pts, ups, 0.44, 0.54, M_HULL, warp=D["warp"], seed=3)
    # 艏柱：沿首部型线从龙骨到舷缘
    ns = max(4, n // 3)
    pts, ups = [], []
    for i in range(ns + 1):
        u = lerp(0.0, 0.995, i / ns)
        p = hull_pt(0.997, u, 0) + Vector((0.03, 0.0, 0.0))
        pts.append(p)
        ups.append(Vector((1.0, 0.0, 0.0)))
    add_sweep(mb, pts, ups, 0.36, 0.52, M_HULL, warp=D["warp"], seed=5)
    # 艉柱
    pts = [Vector((X0 + 0.02, 0.0, keel_y(0.004) - 0.1)), Vector((X0 - 0.06, 0.0, keel_y(0.004) + 1.2)), Vector((X0 - 0.06, 0.0, sheer_y(0.004) - 0.4))]
    add_sweep(mb, pts, [(1.0, 0.0, 0.0)] * 3, 0.34, 0.5, M_HULL, warp=D["warp"], seed=7)


def build_planks(mb, D):
    sub_s = D["hull_sub_s"]
    sub_u = D["hull_sub_u"]
    thick = 0.10
    gap = 0.009
    for side in (HI_SIDE, LO_SIDE):
        for k in range(NSTRAKE):
            u0 = k / NSTRAKE + gap * 0.5
            u1 = (k + 1) / NSTRAKE - gap * 0.5
            for c in range(NCELL):
                if is_hole(side, k, c):
                    continue
                s0 = c / NCELL
                s1 = (c + 1) / NCELL
                # 外表面
                for i in range(sub_s):
                    sa = lerp(s0, s1, i / sub_s)
                    sb = lerp(s0, s1, (i + 1) / sub_s)
                    for j in range(sub_u):
                        ua = lerp(u0, u1, j / sub_u)
                        ub = lerp(u0, u1, (j + 1) / sub_u)
                        pa = hull_pt(sa, ua, side)
                        pb = hull_pt(sb, ua, side)
                        pc = hull_pt(sb, ub, side)
                        pd = hull_pt(sa, ub, side)
                        mb.quad(pa, pb, pc, pd, hull_n((sa + sb) / 2, (ua + ub) / 2, side), M_HULL)
                # 两条长边的板厚断面（板缝）
                for (ue, sgn) in ((u0, -1.0), (u1, 1.0)):
                    um = clamp(ue + sgn * 0.004, 0.004, 0.996)
                    a = hull_pt(s0, ue, side)
                    b = hull_pt(s1, ue, side)
                    na = hull_n(s0, um, side)
                    nb = hull_n(s1, um, side)
                    du = hull_pt(s0, min(1.0, ue + 0.01), side) - hull_pt(s0, max(0.0, ue - 0.01), side)
                    ref = du * sgn
                    if ref.length < 1e-9:
                        ref = na
                    mb.quad(a, b, b - nb * thick, a - na * thick, ref, M_HULL, smooth=False)
                # 断口处的端面（邻格是洞 / 或舷缘端）
                for (se, dc, sgn) in ((s0, -1, -1.0), (s1, 1, 1.0)):
                    nb_c = c + dc
                    if 0 <= nb_c < NCELL and is_hole(side, k, nb_c):
                        a = hull_pt(se, u0, side)
                        b = hull_pt(se, u1, side)
                        nrm = hull_n(se, (u0 + u1) / 2, side)
                        mb.quad(a, b, b - nrm * thick, a - nrm * thick, Vector((sgn, 0.0, 0.0)), M_HULL, smooth=False)


def _liner_knot(s, kq, side, off):
    """内衬点：在 12 边形环向型线上线性内插（kq∈[0,12]），再沿法线内缩 off —— 保证低模内衬不会穿出船壳板。"""
    k0 = int(math.floor(kq))
    k1 = min(NSTRAKE, k0 + 1)
    f = kq - k0
    p0 = hull_pt(s, k0 / NSTRAKE, side) - hull_n(s, k0 / NSTRAKE, side) * off
    p1 = hull_pt(s, k1 / NSTRAKE, side) - hull_n(s, k1 / NSTRAKE, side) * off
    return p0.lerp(p1, f)


def build_liner(mb, D):
    rows = D["liner_rows"]      # 环向分段（kq 步长 = 12/rows）
    cstep = D["liner_cstep"]
    off = 0.42
    for side in (HI_SIDE, LO_SIDE):
        for c in range(0, NCELL, cstep):
            kc = min(NSTRAKE - 1, int(((c + cstep * 0.5) / NCELL) * NSTRAKE))
            if _in_rect(side, kc, c + cstep // 2) or _in_rect(side, kc, c):
                continue
            s0 = c / NCELL
            s1 = min(1.0, (c + cstep) / NCELL)
            for j in range(rows):
                q0 = 12.0 * j / rows
                q1 = 12.0 * (j + 1) / rows
                a = _liner_knot(s0, q0, side, off)
                b = _liner_knot(s1, q0, side, off)
                cpt = _liner_knot(s1, q1, side, off)
                d = _liner_knot(s0, q1, side, off)
                # 朝船内（-n）
                ref = -hull_n((s0 + s1) / 2, clamp((q0 + q1) / 24.0, 0.05, 0.95), side)
                mb.quad(a, b, cpt, d, ref, M_DARK)


def build_ribs(mb, D):
    nseg = D["rib_segs"]
    nx = D["rib_n"]
    xs = [lerp(-14.05, 13.15, i / (nx - 1)) for i in range(nx)]
    for idx, x in enumerate(xs):
        s = sX(x)
        for side in (HI_SIDE, LO_SIDE):
            u_end = 0.975
            # 船尾几根断肋
            if s < 0.2 and hash01(idx, side + 3, 9) < 0.45:
                u_end = 0.42 + 0.3 * hash01(idx, side + 5, 11)
            if s > 0.9:
                u_end = 0.80
            # 随机缺 2 根（高舷）
            if side == HI_SIDE and idx in (5, 11):
                continue
            pts, ups = [], []
            for i in range(nseg + 1):
                u = lerp(0.035, u_end, i / nseg)
                n = hull_n(s, u, side)
                pts.append(hull_pt(s, u, side) - n * 0.24)
                ups.append(-n)
            add_sweep(mb, pts, ups, 0.27, 0.28, M_TIMBER, warp=D["warp"], seed=idx * 3 + (0 if side < 0 else 1))


def build_transom(mb, D):
    s = 0.004
    k = keel_y(s)
    h = sheer_y(s)
    y = k + 0.22
    lane = 0
    while y < h - 0.18:
        zc = y + 0.165
        w = hull_z_at_y(s, min(h - 0.05, y + 0.33)) + 0.02
        if w > 0.25:
            add_box(mb, (X0 + 0.055, 0.0, zc), (0.15, 2 * w, 0.325), M_HULL, xf=ROLL_M, sub=D["box_sub"], warp=D["warp"], seed=40 + lane)
        y += 0.35
        lane += 1
    # 船尾窗（3 扇）：窗框 4 条 + 中梃 + 暗玻璃
    xf = X0 - 0.035
    for cz in (-1.62, 0.0, 1.62):
        cy = 5.48
        hw, hh = 0.72, 0.98
        fr = 0.13
        dp = 0.16
        for (oy, oz, sy, sz) in ((0.0, -(hw / 2 + fr / 2), dp, hh + fr * 2), (0.0, (hw / 2 + fr / 2), dp, hh + fr * 2),
                                 ((hh / 2 + fr / 2), 0.0, hw + fr * 2, dp), (-(hh / 2 + fr / 2), 0.0, hw + fr * 2, dp)):
            # 注意：这里的 oy 是高度偏移（blender z），oz 是横向（blender y）
            add_box(mb, (xf, cz + oz, cy + oy), (dp, sy, sz), M_HULL, xf=ROLL_M, sub=1, warp=D["warp"] * 0.5, seed=77)
        add_box(mb, (xf - 0.03, cz, cy), (0.06, 0.055, hw + 0.05), M_TIMBER, xf=ROLL_M, sub=1)
        add_box(mb, (xf - 0.03, cz, cy + 0.3), (0.06, hw, 0.055), M_TIMBER, xf=ROLL_M, sub=1)
        add_box(mb, (xf - 0.03, cz, cy - 0.3), (0.06, hw, 0.055), M_TIMBER, xf=ROLL_M, sub=1)
        add_box(mb, (xf + 0.01, cz, cy), (0.03, hw, hh), M_GLASS, xf=ROLL_M, sub=1)
    # 艉楼灯柱（断掉的艉灯）
    lx = X0 + 0.28
    ly = sheer_y(0.006) + 0.12
    add_sweep(mb, [Vector((lx, 0, ly)), Vector((lx - 0.14, 0, ly + 0.95))], (0, 1, 0), 0.15, 0.15, M_TIMBER, warp=D["warp"])
    add_box(mb, (lx - 0.15, 0, ly + 1.0), (0.32, 0.32, 0.08), M_TIMBER, xf=ROLL_M, sub=1)


def build_caprail(mb, D):
    nseg = D["cap_segs"]
    gaps_hi = [(0.628, 0.672), (0.845, 0.876)]
    for side in (HI_SIDE, LO_SIDE):
        run = []
        runs = []
        for i in range(nseg + 1):
            s = lerp(0.014, 0.988, i / nseg)
            p = hull_pt(s, 1.0, side)
            p = Vector((p.x, p.y * 0.985, p.z + 0.09))
            skip = False
            if side == HI_SIDE:
                for (g0, g1) in gaps_hi:
                    if g0 <= s <= g1:
                        skip = True
                if hash01(i, 23) < 0.05:
                    skip = True
            if skip:
                if len(run) >= 2:
                    runs.append(run)
                run = []
            else:
                run.append(p)
        if len(run) >= 2:
            runs.append(run)
        for run in runs:
            add_sweep(mb, run, (0, 0, 1), 0.46, 0.16, M_HULL, warp=D["warp"], seed=int(run[0].x * 7))


# ============================================================================= 部件：甲板
def _deck_w(z, x):
    return hull_z_at_y(sX(x), z) - 0.14


def add_deck(mb, D, z, xa, xb, holes, pw=0.50, gap=0.035, th=0.10, seed=0):
    lane = 0
    y = -BEAM + pw * 0.5 + 0.05
    while y <= BEAM - pw * 0.5 - 0.05 + 1e-6:
        x_first, x_last = None, None
        NX = 44
        for i in range(NX + 1):
            x = lerp(xa, xb, i / NX)
            if _deck_w(z, x) > abs(y) + pw * 0.35:
                if x_first is None:
                    x_first = x
                x_last = x
        if x_first is None or x_last - x_first < 0.75:
            y += pw + gap
            lane += 1
            continue
        x = x_first + 0.02
        while x < x_last - 0.25:
            L = 2.2 + 1.9 * hash01(lane * 7 + seed, int(x * 3.1))
            xe = min(x_last, x + L)
            cut = None
            for (hx0, hx1, hy0, hy1) in holes:
                if y + pw * 0.5 > hy0 and y - pw * 0.5 < hy1 and xe > hx0 and x < hx1:
                    if x < hx0 - 0.3:
                        xe = min(xe, hx0 - 0.05)
                        cut = True
                    else:
                        x = hx1 + 0.05
                        cut = "skip"
                        break
            if cut == "skip":
                continue
            if xe - x < 0.32:
                x = xe + 0.05
                continue
            add_box(mb, ((x + xe) * 0.5, y, z - th * 0.5 - 0.006 * hash01(lane, int(x * 5.3))), (xe - x - 0.03, pw - 0.014, th), M_DECK,
                    xf=ROLL_M, sub=D["plank_sub"], warp=D["warp"], seed=lane * 13 + int(x * 2.7))
            x = xe + 0.035
        y += pw + gap
        lane += 1


def add_deck_beams(mb, D, z, xs, w=0.22, h=0.26):
    for x in xs:
        ww = _deck_w(z, x) - 0.02
        if ww < 0.6:
            continue
        add_box(mb, (x, 0.0, z - 0.10 - h * 0.5), (w, 2 * ww, h), M_TIMBER, xf=ROLL_M, sub=D["box_sub"], warp=D["warp"], seed=int(x * 3))


def add_stepwall(mb, D, x, y0, y1, rows):
    bh = (y1 - y0) / rows
    for i in range(rows):
        yc = y0 + bh * (i + 0.5)
        w = hull_z_at_y(sX(x), min(y1 - 0.03, yc)) - 0.08
        if w < 0.4:
            continue
        add_box(mb, (x, 0.0, yc), (0.12, 2 * w, bh - 0.025), M_HULL, xf=ROLL_M, sub=D["box_sub"], warp=D["warp"], seed=int(x * 5) + i)


def build_decks(mb, D):
    zD, th = 3.35, 0.10
    # 主甲板（2 个破洞）
    add_deck(mb, D, zD, -8.98, 8.40, [(-3.4, -0.9, -0.5, 1.7), (2.3, 3.7, -2.5, -1.0)], th=th, seed=1)
    add_deck_beams(mb, D, zD, [-8.3, -6.5, -4.7, -2.9, -1.1, 0.7, 2.5, 4.3, 6.1, 7.9])
    # 下层甲板（破洞里看到的暗层，断续）
    for li in range(6):
        yy = -3.3 + li * 1.25
        for xi in range(5):
            xx = -7.2 + xi * 3.0
            if fbm(xx * 0.3 + 3.3, yy * 0.7 + 1.1, 2) > 0.40:
                add_box(mb, (xx + 1.45, yy, 1.50), (2.95, 0.48, 0.09), M_TIMBER, xf=ROLL_M, sub=D["box_sub"], warp=D["warp"], seed=li * 5 + xi)
    # 尾楼 / 艉楼 / 艏楼
    add_deck(mb, D, 4.95, -14.86, -9.00, [(-12.6, -11.2, -1.9, -0.6)], th=th, seed=2)
    add_deck_beams(mb, D, 4.95, [-14.2, -12.4, -10.6, -9.4])
    add_deck(mb, D, 6.00, -14.86, -11.30, [], th=th, seed=3)
    add_deck_beams(mb, D, 6.00, [-14.1, -12.6, -11.6])
    add_deck(mb, D, 4.50, 8.42, 12.55, [(9.9, 11.0, 0.4, 1.6)], th=th, seed=4)
    add_deck_beams(mb, D, 4.50, [9.0, 10.6, 12.0])
    # 舱壁
    add_stepwall(mb, D, -8.96, 3.30, 4.95, 4)
    add_stepwall(mb, D, -11.26, 4.90, 6.00, 3)
    add_stepwall(mb, D, 8.44, 3.30, 4.50, 3)
    # 舱口格栅（主甲板高舷一侧）
    hx0, hx1, hy0, hy1, hz = 4.1, 5.9, 1.7, 3.5, 3.35
    for (ax, ay, bx, by) in ((hx0, hy0, hx1, hy0), (hx0, hy1, hx1, hy1), (hx0, hy0, hx0, hy1), (hx1, hy0, hx1, hy1)):
        add_sweep(mb, [Vector((ax, ay, hz + 0.09)), Vector((bx, by, hz + 0.09))], (0, 0, 1), 0.16, 0.18, M_TIMBER, warp=D["warp"], seed=91)
    for i in range(1, 6):
        xx = lerp(hx0 + 0.14, hx1 - 0.14, i / 6)
        add_box(mb, (xx, (hy0 + hy1) * 0.5, hz + 0.08), (0.07, hy1 - hy0 - 0.1, 0.06), M_TIMBER, xf=ROLL_M, sub=1)
    for i in range(1, 4):
        yy = lerp(hy0 + 0.16, hy1 - 0.16, i / 4)
        add_box(mb, ((hx0 + hx1) * 0.5, yy, hz + 0.115), (hx1 - hx0 - 0.1, 0.06, 0.05), M_TIMBER, xf=ROLL_M, sub=1)


# ============================================================================= 部件：栏杆
def build_rails(mb, D):
    hgt = 0.70
    for (s0, s1) in ((0.035, 0.212), (0.012, 0.128)):
        for side in (HI_SIDE, LO_SIDE):
            n = max(3, int(round((s1 - s0) * HL / 0.56)))
            prev = None
            prev_ok = False
            for i in range(n + 1):
                s = lerp(s0, s1, i / n)
                x = X0 + s * HL
                yy = -side * (half_beam(s) - 0.16)
                y0 = sheer_y(s) + 0.17
                broken = hash01(i * 3 + 1, side + 7, s * 19) < 0.17
                cur = Vector((x, yy, y0 + hgt))
                if not broken:
                    add_box(mb, (x, yy, y0 + hgt * 0.5), (0.085, 0.085, hgt), M_HULL, xf=ROLL_M, sub=D["box_sub"], warp=D["warp"], seed=i * 3 + (0 if side < 0 else 50))
                    if prev is not None and prev_ok:
                        add_sweep(mb, [prev, cur], (0, 0, 1), 0.13, 0.09, M_HULL, warp=D["warp"], seed=i + 70)
                    prev = cur
                    prev_ok = True
                else:
                    prev_ok = False
                    prev = cur
    # 艉部横向栏杆（taffrail）
    y0 = sheer_y(0.006) + 0.17
    prev = None
    prev_ok = False
    ny = 11
    for i in range(ny + 1):
        yy = lerp(-3.25, 3.25, i / ny)
        broken = hash01(i * 5 + 2, 31) < 0.2
        cur = Vector((X0 + 0.16, yy, y0 + hgt))
        if not broken:
            add_box(mb, (X0 + 0.16, yy, y0 + hgt * 0.5), (0.085, 0.085, hgt), M_HULL, xf=ROLL_M, sub=D["box_sub"], warp=D["warp"], seed=140 + i)
            if prev is not None and prev_ok:
                add_sweep(mb, [prev, cur], (0, 0, 1), 0.13, 0.09, M_HULL, warp=D["warp"], seed=160 + i)
            prev = cur
            prev_ok = True
        else:
            prev_ok = False
            prev = cur


# ============================================================================= 部件：桅杆 / 帆桁
def build_masts(mb, D):
    cyl = D["cyl"]
    tor_rad, tor_tub = D["torus_rad"], D["torus_tub"]
    ns = D["spike_n"]
    box_sub, warp = D["box_sub"], D["warp"]

    mb_pt = Vector((-1.0, 0.0, 3.2))
    mt_pt = Vector((-1.55, 0.0, 11.0))
    mdir = (mt_pt - mb_pt).normalized()

    def mastx(z):
        return lerp(mb_pt.x, mt_pt.x, (z - mb_pt.z) / (mt_pt.z - mb_pt.z))

    def mastr(z):
        return lerp(0.47, 0.33, (z - mb_pt.z) / (mt_pt.z - mb_pt.z))

    # ---- 主桅下段（断桩）
    add_tube(mb, [mb_pt, mb_pt.lerp(mt_pt, 0.5), mt_pt], [0.48, 0.405, 0.33], cyl, M_HULL, cap0=False, cap1=False)
    for i in range(ns):
        a = 2 * math.pi * (i + 0.37) / ns
        rr = 0.05 + 0.24 * hash01(i, 3)
        base = mt_pt + Vector((math.cos(a) * rr, math.sin(a) * rr, -0.07))
        dv = Vector((math.cos(a) * 0.25, math.sin(a) * 0.25, 1.0))
        add_spike(mb, base, dv, 0.32 + 0.68 * hash01(i, 7), 0.048 + 0.055 * hash01(i, 11), 4, M_HULL)
    for z in (4.0, 5.4, 6.8, 8.1, 9.42, 10.42):
        add_torus(mb, Vector((mastx(z), 0.0, z)), mdir, mastr(z) + 0.025, 0.042, tor_rad, tor_tub, M_IRON)
    # 桅楼平台 + 横担 + 围栏
    top_z = 9.15
    tx = mastx(top_z)
    add_tube(mb, [Vector((tx, 0.0, top_z - 0.07)), Vector((tx, 0.0, top_z + 0.04)), Vector((tx, 0.0, top_z + 0.06))],
             [1.02, 1.16, 0.95], D["plat_sides"], M_HULL, cap0=True, cap1=True)
    add_box(mb, (tx, 0.0, top_z - 0.19), (2.7, 0.19, 0.19), M_TIMBER, xf=ROLL_M, sub=box_sub, warp=warp, seed=201)
    add_box(mb, (tx, 0.0, top_z - 0.20), (0.19, 2.7, 0.19), M_TIMBER, xf=ROLL_M, sub=box_sub, warp=warp, seed=202)
    npp = D["rail_posts"]
    prev = None
    prev_ok = False
    for i in range(npp + 1):
        a = 2 * math.pi * i / npp
        px, py = tx + math.cos(a) * 1.03, math.sin(a) * 1.03
        broken = i in (2, 3) or hash01(i, 21) < 0.13
        cur = Vector((px, py, top_z + 0.72))
        if not broken:
            add_box(mb, (px, py, top_z + 0.38), (0.065, 0.065, 0.62), M_HULL, xf=ROLL_M, sub=1, warp=warp * 0.5, seed=210 + i)
            if prev is not None and prev_ok:
                add_sweep(mb, [prev, cur], (0, 0, 1), 0.09, 0.075, M_HULL)
            prev = cur
            prev_ok = True
        else:
            prev_ok = False
            prev = cur

    # ---- 倒下的主桅上段（终态空间）：从断口 T 倒向低舷沙面 Bf
    T = ROLL_M @ Vector((mt_pt.x - 0.02, -0.10, mt_pt.z - 0.2))
    Bf = Vector((-0.4, -9.3, 0.13))
    dF = (Bf - T)
    lenF = dF.length
    dF.normalize()

    def fPt(t):
        return T + dF * lenF * t

    nseg = D["fall_segs"]
    pts = [fPt(i / nseg) for i in range(nseg + 1)]
    rad = [lerp(0.33, 0.20, i / nseg) for i in range(nseg + 1)]
    add_tube(mb, pts, rad, cyl, M_HULL, xf=IDENT, cap0=False, cap1=True)
    for tt in (0.12, 0.34, 0.56):
        add_torus(mb, fPt(tt), dF, lerp(0.33, 0.20, tt) + 0.025, 0.042, tor_rad, tor_tub, M_IRON, xf=IDENT)
    for i in range(ns):
        a = 2 * math.pi * (i + 0.13) / ns
        rr = 0.04 + 0.2 * hash01(i, 31)
        base = T + Vector((math.cos(a) * rr, -math.sin(a) * rr, 0.3 * math.sin(a) * rr))
        dv = Vector((-dF.x * 0.3 + math.cos(a) * 0.5, dF.z * 0.3 - math.sin(a) * 0.5, 1.0))
        add_spike(mb, base, dv, 0.3 + 0.42 * hash01(i, 37), 0.045 + 0.04 * hash01(i, 41), 4, M_HULL, xf=IDENT)
    # 横桁：搭在倒桅上，两端垂到沙面（二次贝塞尔）
    yc = fPt(0.78)
    E1 = Vector((-4.4, -7.1, 0.22))
    E2 = Vector((3.4, -9.3, 0.20))
    Ctl = 2 * yc - 0.5 * (E1 + E2)

    def yardPt(t):
        return (1 - t) ** 2 * E1 + 2 * (1 - t) * t * Ctl + t ** 2 * E2

    NY = D["yard_segs"]
    pts = [yardPt(i / NY) for i in range(NY + 1)]
    rad = [0.12 + 0.07 * math.sin((i / NY) * math.pi) for i in range(NY + 1)]
    add_tube(mb, pts, rad, max(6, cyl - 2), M_HULL, xf=IDENT, cap0=True, cap1=True)

    # ---- 前桅断桩 + 残桁
    fp0 = Vector((8.45, 0.0, 4.45))
    fp1 = Vector((8.33, 0.0, 6.65))
    add_tube(mb, [fp0, fp0.lerp(fp1, 0.5), fp1], [0.36, 0.33, 0.30], cyl, M_HULL, cap0=False, cap1=False)
    for i in range(ns):
        a = 2 * math.pi * (i + 0.21) / ns
        rr = 0.03 + 0.21 * hash01(i, 51)
        base = fp1 + Vector((math.cos(a) * rr, math.sin(a) * rr, -0.07))
        add_spike(mb, base, Vector((math.cos(a) * 0.25, math.sin(a) * 0.25, 1.0)), 0.26 + 0.46 * hash01(i, 53), 0.04 + 0.04 * hash01(i, 55), 4, M_HULL)
    for z in (5.25, 6.0):
        add_torus(mb, Vector((lerp(fp0.x, fp1.x, (z - fp0.z) / (fp1.z - fp0.z)), 0.0, z)), fp1 - fp0, 0.345, 0.036, tor_rad, tor_tub, M_IRON)
    add_tube(mb, [Vector((8.52, 1.2, 6.12)), Vector((8.55, 0.15, 6.14)), Vector((8.56, -0.86, 6.16))], [0.088, 0.08, 0.062], D["cyl_small"], M_HULL, cap0=True, cap1=True)

    # ---- 后桅断桩
    mp0 = Vector((-11.75, 0.0, 5.95))
    mp1 = Vector((-11.62, 0.0, 7.75))
    add_tube(mb, [mp0, mp1], [0.26, 0.21], max(6, cyl - 2), M_HULL, cap0=False, cap1=False)
    for i in range(max(4, ns - 2)):
        a = 2 * math.pi * (i + 0.4) / max(4, ns - 2)
        rr = 0.02 + 0.17 * hash01(i, 61)
        base = mp1 + Vector((math.cos(a) * rr, math.sin(a) * rr, -0.06))
        add_spike(mb, base, Vector((math.cos(a) * 0.25, math.sin(a) * 0.25, 1.0)), 0.2 + 0.34 * hash01(i, 63), 0.03 + 0.032 * hash01(i, 65), 4, M_HULL)
    add_torus(mb, Vector((-11.68, 0.0, 6.85)), mp1 - mp0, 0.26, 0.034, tor_rad, tor_tub, M_IRON)

    # ---- 船首斜桅
    bs0 = Vector((12.05, 0.0, 5.02))
    bs1 = Vector((15.2, 0.0, 6.3))
    add_tube(mb, [bs0, bs0.lerp(bs1, 0.5), bs1], [0.27, 0.23, 0.185], max(6, cyl - 2), M_HULL, cap0=False, cap1=False)
    for i in range(max(4, ns - 2)):
        a = 2 * math.pi * (i + 0.1) / max(4, ns - 2)
        base = bs1 + Vector((-0.04, math.cos(a) * 0.1, math.sin(a) * 0.1))
        add_spike(mb, base, Vector((0.86, math.cos(a) * 0.3, 0.5 + math.sin(a) * 0.3)), 0.22 + 0.34 * hash01(i, 71), 0.03 + 0.032 * hash01(i, 73), 4, M_HULL)
    add_torus(mb, bs0.lerp(bs1, 0.47), bs1 - bs0, 0.25, 0.036, tor_rad, tor_tub, M_IRON)

    return dict(mastx=mastx, mastr=mastr, mt=mt_pt, T=T, fPt=fPt, dF=dF, lenF=lenF, yardPt=yardPt, top_z=top_z, tx=tx)


# ============================================================================= 部件：破帆
def build_sails(mb, D, MM):
    sub = D["sail_sub"]
    yardPt = MM["yardPt"]

    # 1) 搭在倒桅横桁上的大破帆（终态空间）
    ncu, ncv = 12, 8

    def pos1(a, b):
        aa = 0.02 + a * 0.96
        yp = yardPt(aa)
        s1 = smoothstep(0.0, 0.62, b)
        s2 = smoothstep(0.45, 1.0, b)
        fold = math.sin(a * 21 + b * 2.5 + 0.7) * 0.17 * math.sin(min(1.0, b * 1.6) * math.pi) + math.sin(a * 9 - b * 4) * 0.09
        up = lerp(yp.z, 0.09, s1) + fold * (1 - s2 * 0.65) + 0.05 * abs(math.sin(a * 26 + 1.3)) * s2
        zb = yp.y - (b * 2.7 + 0.4 * math.sin(a * 7 + b * 3) * b)
        xx = yp.x + b * 0.8 + 0.4 * math.sin(a * 13 + 0.5) * math.sin(b * math.pi)
        return Vector((xx, zb, max(0.06, up)))

    def keep1(ci, cj):
        a = (ci + 0.5) / ncu
        b = (cj + 0.5) / ncv
        if ci == 0 and cj > ncv * 0.45:
            return False
        if cj == ncv - 1 and fbm(a * 12, 2.2, 2) < 0.56:
            return False
        if (ci == ncu - 1 or ci == 1) and fbm(a * 5 + 9, b * 8, 2) < 0.42:
            return False
        edge = min(a, 1 - a, 1 - b)
        if edge < 0.17 and fbm(a * 9 + 3.1, b * 9 + 1.7, 2) < 0.48:
            return False
        return True

    add_cloth(mb, ncu, ncv, sub, pos1, keep1, M_SAIL, xf=IDENT)

    # 2) 前桅残桁上的破帆条（直立空间）
    ncu, ncv = 6, 5
    A0 = Vector((8.52, 1.15, 6.10))
    A1 = Vector((8.56, -0.82, 6.14))

    def pos2(a, b):
        p = A0.lerp(A1, a)
        drop = lerp(1.5, 0.7, a) * (0.82 + 0.3 * math.sin(a * 7.3))
        fold = math.sin(a * 15 + b * 2.2) * 0.1 * b
        return Vector((p.x + fold * 0.4, p.y - (math.sin(b * math.pi) * 0.26 + fold), p.z - drop * b))

    def keep2(ci, cj):
        a = (ci + 0.5) / ncu
        b = (cj + 0.5) / ncv
        if cj == ncv - 1 and fbm(a * 10 + 1.1, 4.4, 2) < 0.5:
            return False
        if ci == 0 and b > 0.5:
            return False
        return True

    add_cloth(mb, ncu, ncv, sub, pos2, keep2, M_SAIL, xf=ROLL_M)

    # 3) 倒桅断口垂挂的破帆（终态空间）
    ncu, ncv = 8, 6
    L0 = MM["fPt"](0.04)
    L1 = MM["fPt"](0.42)

    def pos3(a, b):
        p = L0.lerp(L1, a)
        drop = lerp(3.1, 1.0, a) * (0.86 + 0.22 * math.sin(a * 9 + 0.6))
        fold = math.sin(a * 13 + b * 2.6 + 0.5) * 0.2 * b + math.sin(a * 5.1 - b * 3.3) * 0.1 * b
        return Vector((p.x + fold * 0.55, p.y - (0.45 * math.sin(b * math.pi) + fold), max(0.08, p.z - drop * b)))

    def keep3(ci, cj):
        a = (ci + 0.5) / ncu
        b = (cj + 0.5) / ncv
        if ci == ncu - 1 and cj > ncv * 0.35:
            return False
        if cj == ncv - 1 and fbm(a * 11 + 5.5, 1.3, 2) < 0.55:
            return False
        if ci == 0 and b > 0.55:
            return False
        return True

    add_cloth(mb, ncu, ncv, sub, pos3, keep3, M_SAIL, xf=IDENT)

    # 4) 挂在左舷（高舷）舷墙外侧的碎帆（直立空间）
    ncu, ncv = 6, 4

    def pos4(a, b):
        return Vector((lerp(1.6, 3.5, a), 4.92 + 0.13 + 0.2 * math.sin(b * math.pi) + 0.08 * math.sin(a * 9 + b * 2),
                       4.18 - (0.8 + 0.3 * math.sin(a * 6)) * b))

    def keep4(ci, cj):
        a = (ci + 0.5) / ncu
        return not (cj > 2 and fbm(a * 9 + 2.2, 1.1, 2) < 0.5)

    add_cloth(mb, ncu, ncv, sub, pos4, keep4, M_SAIL, xf=ROLL_M)


# ============================================================================= 部件：缆绳
def build_ropes(mb, D, MM):
    rad = D["rope_rad"]
    seg = D["rope_seg"]
    rstat = D["rope_r"]
    mastx, mt = MM["mastx"], MM["mt"]

    def stay(a, b, sag, end_drop=0.0, pre=None, r=None):
        pts = catenary(a, b, sag, seg, end_drop)
        add_tube(mb, pts, r if r else rstat, rad, M_ROPE, xf=ROLL_M if pre is None else pre)

    topS = Vector((mastx(10.5) + 0.04, 0.0, 10.5))
    stay(topS, T3(4.6, 4.6, -4.6), 1.3)
    stay(topS, T3(8.6, 5.0, -3.4), 1.9)
    stay(topS, T3(-5.5, 4.3, -4.8), 1.2)
    stay(topS, T3(-10.6, 6.3, -4.2), 1.7)
    stay(topS, T3(13.3, 5.55, 0.0), 1.5)
    stay(topS, T3(-14.7, 7.4, 0.0), 2.2, 0.6)
    stay(T3(mastx(7.7) + 0.04, 7.7, -0.36), T3(-11.6, 7.0, -3.7), 0.9)
    stay(T3(mastx(6.2) + 0.04, 6.2, -0.4), T3(-8.6, 5.0, -4.7), 0.8)
    # 高舷侧支索 + 绳梯（横索）
    t1 = T3(mastx(8.3), 8.3, -0.34)
    t2 = T3(mastx(8.05), 8.05, -0.30)
    r1 = T3(-4.9, 4.25, -4.82)
    r2 = T3(-3.1, 4.2, -4.88)
    r3 = T3(-1.3, 4.15, -4.92)
    for (a, b) in ((t1, r1), (t1, r2), (t2, r3)):
        stay(a, b, 0.05, 0.0, r=rstat * 0.8)
    sh = [(t1, r1), (t1, r2), (t2, r3)]
    for k in range(7):
        f = 0.12 + k * 0.125
        pts = [Vector((lerp(a.x, b.x, f), lerp(a.y, b.y, f), lerp(a.z, b.z, f) - 0.02)) for (a, b) in sh]
        add_tube(mb, [pts[0], pts[1]], 0.022, D["rat_rad"], M_ROPE, xf=ROLL_M, cap0=False, cap1=False)
        add_tube(mb, [pts[1], pts[2]], 0.022, D["rat_rad"], M_ROPE, xf=ROLL_M, cap0=False, cap1=False)
    # 倒桅缆绳（终态空间）
    f1 = MM["fPt"](0.2)
    f2 = MM["fPt"](0.5)
    f3 = MM["fPt"](0.7)
    f4 = MM["fPt"](0.32)
    stay(f1, ROLL_M @ T3(-5.0, 4.4, -4.7), 0.9, pre=IDENT)
    stay(f2, ROLL_M @ T3(4.8, 4.6, -4.6), 0.6, pre=IDENT)
    stay(f1, ROLL_M @ T3(-11.9, 6.8, -3.3), 1.5, pre=IDENT)
    stay(f3, Vector((f3.x + 2.4, f3.y + 1.0, 0.08)), 0.35, pre=IDENT)
    stay(f4, Vector((f4.x - 2.6, f4.y - 1.7, 0.08)), 0.5, pre=IDENT)
    S = ROLL_M @ topS
    stay(Vector((S.x, S.y, S.z - 0.2)), Vector((S.x + 1.5, S.y - 2.6, 0.07)), 0.8, pre=IDENT)
    # 前桅
    ft = T3(8.36, 6.45, 0.05)
    stay(ft, T3(5.6, 4.45, 4.2), 0.7)
    stay(ft, T3(12.4, 5.3, -2.4), 0.5)
    stay(ft, T3(2.4, 4.3, -4.8), 0.9)
    stay(T3(14.2, 5.95, 0.0), T3(12.0, 5.2, -1.3), 0.3)
    stay(T3(12.5, 5.3, -0.9), T3(11.35, 4.95, -2.1), 0.22)
    stay(T3(mastx(9.0) - 1.05, 9.0, -0.2), T3(8.42, 6.6, 0.15), 1.1)
    # 后桅
    mz = T3(-11.7, 7.4, 0.05)
    stay(mz, T3(-13.7, 7.3, -3.0), 0.4)
    stay(mz, T3(-9.9, 5.5, -4.3), 0.6)
    stay(mz, T3(-11.6, 6.4, 0.2), 1.5)


# ============================================================================= 部件：锚 + 锚链
def add_chain(mb, pts, step, R, r, rad, tub, mat, xf=IDENT):
    """沿折线排椭圆链环（相邻环交替 90°）。"""
    seglen = [(pts[i + 1] - pts[i]).length for i in range(len(pts) - 1)]
    total = sum(seglen)
    n = max(2, int(round(total / step)))

    def at(d):
        d = clamp(d, 0.0, total)
        acc = 0.0
        for i, L in enumerate(seglen):
            if d <= acc + L or i == len(seglen) - 1:
                t = (d - acc) / max(1e-6, L)
                return pts[i].lerp(pts[i + 1], clamp(t))
            acc += L
        return pts[-1]

    for k in range(n):
        d = (k + 0.5) * total / n
        c = at(d)
        tg = (at(d + 0.08) - at(d - 0.08))
        if tg.length < 1e-6:
            tg = pts[1] - pts[0]
        tg.normalize()
        ref = Vector((0, 0, 1)) if k % 2 == 0 else Vector((0.25, 0.2, 1.0))
        b = tg.cross(ref)
        if b.length < 1e-6:
            b = tg.cross(Vector((1, 0, 0)))
        b.normalize()
        nv = b.cross(tg)
        add_torus(mb, c, b, R, r, rad, tub, mat, xf=xf, ax_hint=tg, sx=1.5, sy=0.78)


def build_anchor(mb, D):
    """锚躺在船首外侧的沙面上（高舷 y>0 露出侧），锚链从锚环垂到沙面再牵着走向艏部。"""
    crown = Vector((11.0, 3.15, 0.20))
    dirv = Vector((0.80, 0.45, 0.34)).normalized()
    F = frame_axis(crown, dirv, xhint=Vector((0.45, -0.86, 0.0)))
    sides = D["anchor_sides"]
    # 锚冠
    add_tube(mb, [Vector((0, 0, -0.22)), Vector((0, 0, 0.02)), Vector((0, 0, 0.22))], [0.07, 0.26, 0.13], sides, M_IRON, xf=F)
    # 锚干
    add_tube(mb, [Vector((0, 0, 0.12)), Vector((0, 0, 2.1)), Vector((0, 0, 4.05))], [0.135, 0.122, 0.108], sides, M_IRON, xf=F)
    # 锚环
    add_torus(mb, Vector((0, 0, 4.30)), Vector((1, 0, 0)), 0.26, 0.062, D["torus_rad"], D["torus_tub"], M_IRON, xf=F)
    # 锚横杆（木）
    add_tube(mb, [Vector((-0.98, 0, 3.48)), Vector((0, 0, 3.5)), Vector((0.98, 0, 3.48))], [0.085, 0.10, 0.085], max(6, sides - 2), M_TIMBER, xf=F)
    # 锚臂 + 锚爪
    for sgn in (-1, 1):
        pts = []
        for i in range(9):
            a = 1.25 * i / 8
            pts.append(Vector((sgn * math.sin(a) * 0.95, 0.0, (1 - math.cos(a)) * 1.02)))
        add_tube(mb, pts, [0.12, 0.115, 0.11, 0.105, 0.10, 0.095, 0.088, 0.08, 0.06], max(6, sides - 2), M_IRON, xf=F)
        e = pts[-1]
        add_box(mb, (e.x + sgn * 0.13, e.y, e.z + 0.17), (0.70, 0.085, 0.62), M_IRON, xf=F, rot=(0, sgn * -0.42, 0), sub=1, warp=0.0)
        add_spike(mb, Vector((e.x + sgn * 0.36, e.y, e.z + 0.42)), Vector((sgn * 0.55, 0.0, 1.0)), 0.34, 0.15, 4, M_IRON, xf=F)
    # 锚链：锚环 → 沙面 → 船首方向
    ring_c = F @ Vector((0, 0, 4.30)) + Vector((0.0, 0.0, 0.28))
    land = Vector((ring_c.x + 0.45, ring_c.y + 0.55, 0.10))
    hawse = ROLL_M @ hull_pt(0.865, 0.90, HI_SIDE) + Vector((0.0, 0.12, 0.0))
    CR, Cr, Cstep = 0.12, 0.036, 0.30
    add_chain(mb, catenary(ring_c, land, 0.30, 6, 0.0), Cstep, CR, Cr, D["chain_rad"], D["chain_tub"], M_IRON)
    add_chain(mb, [land, Vector((hawse.x + 0.55, hawse.y + 0.75, 0.09)), Vector((hawse.x + 0.18, hawse.y + 0.34, 1.6)),
                   Vector((hawse.x + 0.02, hawse.y + 0.12, 3.3)), hawse], Cstep, CR, Cr, D["chain_rad"], D["chain_tub"], M_IRON)
    return ring_c


# ============================================================================= 部件：火炮 / 木桶 / 箱子
def add_cannon(mb, p, dirv, s=1.1, carriage=False, pre=None, prof=None, D=None):
    D = D or CUR
    F = (pre if pre is not None else IDENT) @ frame_axis(p, dirv)
    prof = prof if prof else [(0.001, 0.0), (0.085, 0.0), (0.062, 0.10), (0.19, 0.20), (0.185, 0.42), (0.165, 0.95),
                              (0.152, 1.34), (0.19, 1.46), (0.185, 1.62), (0.118, 1.62), (0.108, 1.45), (0.001, 1.45)]
    prof = [(r * s, h * s) for r, h in prof]
    add_lathe(mb, prof, D["cannon_sides"], M_IRON, F)
    if carriage:
        # 炮架：局部系 z=炮口方向；up_l = 局部系里的世界上方向
        up_l = F.to_3x3().transposed() @ Vector((0.0, 0.0, 1.0))

        def L(x, up_off, zc):
            return Vector((x, up_l.y * up_off + up_l.x * 0.0, zc + up_l.z * up_off))

        for sx_ in (-0.215, 0.215):
            add_box(mb, L(sx_, -0.08, -0.28), (0.075, 0.34, 1.05), M_HULL, xf=F, sub=1, warp=0.0)
        add_box(mb, L(0.0, -0.28, -0.32), (0.56, 0.10, 0.95), M_HULL, xf=F, sub=1, warp=0.0)
        for wx in (-0.27, 0.27):
            for wz in (-0.62, 0.2):
                add_tube(mb, [L(wx - 0.055, -0.40, wz), L(wx + 0.055, -0.40, wz)], 0.17, D["truck_sides"], M_IRON, xf=F)


def build_cannons(mb, D):
    s_ = D["cannon_s"]
    for gx in (-4.5, 0.85, 5.7):
        add_cannon(mb, Vector((gx, 3.62, 3.02)), Vector((0.0, 1.0, 0.0)), s=s_, carriage=(gx == 0.85), pre=ROLL_M, prof=D["cannon_prof"], D=D)
    # 尾楼甲板上一尊（带炮架，朝高舷外）
    add_cannon(mb, Vector((-12.2, 0.45, 5.26)), Vector((0.1, 1.0, -0.04)), s=s_ * 0.9, carriage=True, pre=ROLL_M, prof=D["cannon_prof"], D=D)
    # 掉在低舷沙面上的一尊（终态空间，无炮架）
    add_cannon(mb, Vector((5.5, -8.1, 0.40)), Vector((0.93, 0.37, 0.07)), s=s_ * 1.05, carriage=False, pre=IDENT, prof=D["cannon_prof"], D=D)


def add_barrel(mb, p, rot, r, h, sides=None, xf=ROLL_M):
    sides = sides or max(8, D_CUR_SIDES())
    F = xf @ frame_euler(p, rot)
    prof = [(0.001, 0.0), (0.80 * r, 0.0), (0.93 * r, 0.22 * h), (r, 0.5 * h), (0.93 * r, 0.78 * h), (0.80 * r, h), (0.001, h)]
    add_lathe(mb, prof, sides, M_HULL, F)
    for t, rho in ((0.14, 0.905), (0.5, 1.0), (0.86, 0.905)):
        add_torus(mb, Vector((0, 0, h * t)), Vector((0, 0, 1)), r * rho + 0.014, 0.028, CUR.get("hoop_rad", 4), CUR.get("hoop_tub", 7), M_IRON, xf=F)


def D_CUR_SIDES():
    return CUR.get("barrel_sides", 10)


def add_crate(mb, p, size, yaw=0.0, tilt=0.0, xf=ROLL_M, seed=0):
    F = xf @ frame_euler(p, (tilt, 0.0, yaw))
    sx, sy, sz = size
    add_box(mb, (0.0, 0.0, sz * 0.5), (sx, sy, sz), M_HULL, xf=F, sub=CUR.get("box_sub", 1), warp=CUR.get("warp", 0.0), seed=seed)
    t = 0.07
    for ox, oy in ((-sx / 2, -sy / 2), (sx / 2, -sy / 2), (-sx / 2, sy / 2), (sx / 2, sy / 2)):
        add_box(mb, (ox, oy, sz * 0.5), (t, t, sz + 0.05), M_TIMBER, xf=F, sub=1, warp=0.0)
    for oz in (t * 0.55, sz - t * 0.55):
        add_box(mb, (0.0, -sy / 2 - 0.02, oz), (sx + 0.07, t, t + 0.012), M_TIMBER, xf=F, sub=1, warp=0.0)
        add_box(mb, (0.0, sy / 2 + 0.02, oz), (sx + 0.07, t, t + 0.012), M_TIMBER, xf=F, sub=1, warp=0.0)


def build_props(mb, D):
    # 木桶（直立空间；三只立放 + 一只躺放）
    add_barrel(mb, (-6.9, -1.55, 3.35), (0, 0, 0.4), 0.40, 1.0)
    add_barrel(mb, (-5.6, 1.10, 3.35), (0.05, 0, 1.1), 0.36, 0.92)
    add_barrel(mb, (-8.0, 0.50, 3.35), (math.pi / 2 - 0.05, 0.3, 0.1), 0.40, 1.0)
    add_barrel(mb, (-12.3, 1.0, 4.95), (0.04, 0, 0.2), 0.36, 0.9)
    # 箱子
    add_crate(mb, (-7.4, 2.0, 3.35), (0.95, 0.80, 0.90), yaw=0.3, seed=301)
    add_crate(mb, (-4.6, -2.55, 3.35), (0.82, 0.70, 0.72), yaw=-0.45, seed=302)
    add_crate(mb, (-13.2, -1.3, 4.95), (0.80, 0.64, 0.76), yaw=0.2, seed=303)
    add_crate(mb, (2.9, -2.9, 3.35), (0.62, 0.58, 0.62), yaw=0.15, seed=304)
    # 尾楼前的破梯子
    for yy in (-1.15, -2.05):
        add_sweep(mb, [Vector((-8.52, yy, 3.42)), Vector((-9.02, yy, 5.0))], (0, 0, 1), 0.09, 0.11, M_HULL, warp=D["warp"], seed=311)
        for i in range(5):
            t = 0.14 + i * 0.17
            add_box(mb, (lerp(-8.52, -9.02, t), yy, lerp(3.42, 5.0, t)), (0.08, 0.92, 0.06), M_HULL, xf=ROLL_M, sub=1, warp=D["warp"] * 0.5, seed=320 + i)
    # 尾楼的绞盘
    add_tube(mb, [Vector((-10.4, -0.3, 4.95)), Vector((-10.4, -0.3, 5.5)), Vector((-10.4, -0.3, 5.95))], [0.30, 0.28, 0.2], max(8, D["cyl"] - 2), M_HULL, cap0=False, cap1=True)
    for i in range(4):
        a = i / 4 * math.pi + 0.4
        add_sweep(mb, [Vector((-10.4 - math.cos(a) * 0.78, -0.3 - math.sin(a) * 0.78, 5.86)), Vector((-10.4 + math.cos(a) * 0.78, -0.3 + math.sin(a) * 0.78, 5.86))],
                  (0, 0, 1), 0.09, 0.09, M_TIMBER)


# ============================================================================= 部件：附着物 / 残骸
def build_fouling(mb, D):
    # 藤壶簇：高舷水线附近（烘完后 z∈[0.05,1.45] 的船壳）
    ncl = D["barnacle_n"]
    placed = 0
    i = 0
    while placed < ncl and i < 600:
        i += 1
        s = 0.04 + 0.92 * hash01(i, 5.3)
        u = 0.16 + 0.52 * hash01(i, 9.7)
        p0 = hull_pt(s, u, HI_SIDE)
        n = hull_n(s, u, HI_SIDE)
        pf = ROLL_M @ p0
        if not (0.06 < pf.z < 1.45):
            continue
        placed += 1
        nb = 3 + int(hash01(i, 13.1) * 3)
        for j in range(nb):
            a = 2 * math.pi * hash01(i * 7 + j, 17.3)
            rr = 0.03 + 0.15 * hash01(i * 5 + j, 19.9)
            # 切向偏移（船壳的 up 方向近似）
            up = Vector((0.0, 0.0, 1.0))
            tg = n.cross(up)
            if tg.length < 1e-6:
                tg = Vector((1, 0, 0))
            tg.normalize()
            base = p0 + n * 0.028 + tg * (math.cos(a) * rr) + up * (math.sin(a) * rr)
            dv = (n + tg * (math.cos(a) * 0.5) + up * (math.sin(a) * 0.6)).normalized()
            add_spike(mb, base, dv, 0.05 + 0.11 * hash01(i * 3 + j, 23.1), 0.035 + 0.06 * hash01(i + j * 3, 29.3), 3, M_FOUL)

    # 海藻条带：从高舷舷缘/栏杆垂下来（终态空间，朝世界 -z 垂）
    n_alg = D["algae_n"]
    for i in range(n_alg):
        s = 0.03 + 0.94 * hash01(i, 101.3)
        p = ROLL_M @ hull_pt(s, 1.0, HI_SIDE)
        p = p + Vector((0.0, 0.0, -0.02))
        L = 0.32 + 0.9 * hash01(i, 103.7)
        yaw = 6.2832 * hash01(i, 107.1)
        tx = Vector((math.cos(yaw), math.sin(yaw), 0.0)) * 0.5
        prevL = prevR = None
        nsegm = 3
        for j in range(nsegm + 1):
            t = j / nsegm
            w = 0.075 * (1.0 - 0.72 * t)
            sw = Vector((math.sin(yaw + 1.3) * 0.16 * t * math.sin(t * 4 + i), math.cos(yaw) * 0.12 * t, 0.0))
            c = p + Vector((0.0, 0.0, -L * t)) + sw
            if c.z < 0.03:
                c.z = 0.03
            Lp = c - tx * w
            Rp = c + tx * w
            if j > 0:
                mb.quad(prevL, prevR, Rp, Lp, Vector((tx.y, -tx.x, 0.2)), M_ALGAE)
            prevL, prevR = Lp, Rp
    # 沙面上的海藻团（薄片）
    for i in range(D["algae_mats"]):
        cx = lerp(-12, 10, hash01(i, 131.3))
        cy = -(5.6 + 5.0 * hash01(i, 137.9))
        r = 0.25 + 0.35 * hash01(i, 139.1)
        yaw = 6.2832 * hash01(i, 149.3)
        prevL = prevR = None
        for j in range(4):
            t = j / 3.0
            w = r * math.sin(math.pi * (0.15 + 0.7 * t)) + 0.04
            c = Vector((cx + math.cos(yaw) * r * (t - 0.5), cy + math.sin(yaw) * r * (t - 0.5), 0.035 + 0.03 * math.sin(t * 5 + i)))
            tx = Vector((-math.sin(yaw), math.cos(yaw), 0.0)) * w
            Lp = c - tx
            Rp = c + tx
            if j > 0:
                mb.quad(prevL, prevR, Rp, Lp, Vector((0, 0, 1)), M_ALGAE)
            prevL, prevR = Lp, Rp


def build_debris(mb, D):
    # 沙面上的断板 / 木料（终态空间）
    for i in range(D["debris_n"]):
        if i < D["debris_n"] * 0.75:
            x = lerp(-11.5, 8.5, hash01(i, 201.7))
            yy = -(6.3 + 4.4 * hash01(i, 203.1))
        else:
            x = lerp(8.5, 13.5, hash01(i, 205.3))
            yy = lerp(0.8, 5.2, hash01(i, 207.7))
        yaw = 6.2832 * hash01(i, 211.9)
        L = 1.2 + 1.9 * hash01(i, 213.1)
        W = 0.24 + 0.14 * hash01(i, 215.3)
        add_box(mb, (x, yy, 0.05 + 0.04 * hash01(i, 217.7)), (L, W, 0.085), M_HULL, xf=IDENT,
                rot=(0.10 * (hash01(i, 219.1) - 0.5), 0.0, yaw), sub=CUR.get("box_sub", 1), warp=CUR.get("warp", 0.0), seed=500 + i)
    # 两根折断的桅杆段
    add_tube(mb, [Vector((-9.6, -6.9, 0.14)), Vector((-7.6, -7.3, 0.19)), Vector((-5.6, -7.6, 0.16))], [0.24, 0.21, 0.16], max(6, D["cyl"] - 2), M_HULL, xf=IDENT, cap0=True, cap1=False)
    add_tube(mb, [Vector((6.6, -10.6, 0.13)), Vector((8.4, -9.9, 0.18))], [0.19, 0.15], max(6, D["cyl"] - 2), M_HULL, xf=IDENT, cap0=True, cap1=True)
    # 断肋残段（弯的）
    for k, (bx, by, yaw) in enumerate(((-2.4, -6.6, 0.5), (4.4, -6.9, 2.2))):
        pts = []
        for i in range(5):
            t = i / 4.0
            a = -0.5 + t * 1.0
            pts.append(Vector((bx + math.cos(yaw) * t * 1.6 - math.sin(yaw) * 0.25 * math.sin(a * 2.2),
                               by + math.sin(yaw) * t * 1.6 + 0.25 * math.sin(a * 2.2),
                               0.16 + 0.16 * math.sin(t * 2.4))))
        ups = [Vector((0, 0, 1))] * 5
        add_sweep(mb, pts, ups, 0.24, 0.2, M_TIMBER, xf=IDENT, warp=CUR.get("warp", 0.0), seed=600 + k)


# ============================================================================= 组装
def build_wreck(mb, D):
    mb.mark("keel_stem")
    build_keel(mb, D)
    mb.mark("hull_planks")
    build_planks(mb, D)
    mb.mark("liner")
    build_liner(mb, D)
    mb.mark("ribs")
    build_ribs(mb, D)
    mb.mark("transom")
    build_transom(mb, D)
    mb.mark("caprail")
    build_caprail(mb, D)
    mb.mark("decks")
    build_decks(mb, D)
    mb.mark("rails")
    build_rails(mb, D)
    mb.mark("masts")
    MM = build_masts(mb, D)
    mb.mark("sails")
    build_sails(mb, D, MM)
    mb.mark("ropes")
    build_ropes(mb, D, MM)
    mb.mark("anchor_chain")
    build_anchor(mb, D)
    mb.mark("cannons")
    build_cannons(mb, D)
    mb.mark("props")
    build_props(mb, D)
    mb.mark("fouling")
    build_fouling(mb, D)
    mb.mark("debris")
    build_debris(mb, D)
    mb.mark("end")
    return MM


# ============================================================================= 密度表
D_HI = dict(
    hull_sub_s=4, hull_sub_u=3, box_sub=3, plank_sub=2, warp=0.085,
    keel_segs=40, rib_segs=22, rib_n=14, liner_rows=12, liner_cstep=1,
    transom_segs=1, cap_segs=70, cyl=14, cyl_small=10, plat_sides=20, spike_n=9, rail_posts=14,
    fall_segs=10, yard_segs=12, sail_sub=3,
    rope_rad=8, rope_seg=22, rope_r=0.036, rat_rad=5,
    chain_rad=6, chain_tub=10, anchor_sides=14, torus_rad=6, torus_tub=16,
    cannon_sides=18, truck_sides=12, cannon_s=1.15,
    cannon_prof=[(0.001, 0.0), (0.085, 0.0), (0.062, 0.10), (0.19, 0.20), (0.185, 0.42), (0.165, 0.95),
                 (0.152, 1.34), (0.19, 1.46), (0.185, 1.62), (0.118, 1.62), (0.108, 1.45), (0.001, 1.45)],
    barrel_sides=26, hoop_rad=6, hoop_tub=14,
    barnacle_n=46, algae_n=26, algae_mats=8, debris_n=14,
)
D_LO = dict(
    hull_sub_s=1, hull_sub_u=1, box_sub=1, plank_sub=1, warp=0.0,
    keel_segs=8, rib_segs=5, rib_n=14, liner_rows=4, liner_cstep=2,
    transom_segs=1, cap_segs=16, cyl=7, cyl_small=6, plat_sides=10, spike_n=5, rail_posts=9,
    fall_segs=6, yard_segs=7, sail_sub=1,
    rope_rad=4, rope_seg=5, rope_r=0.038, rat_rad=3,
    chain_rad=4, chain_tub=5, anchor_sides=7, torus_rad=4, torus_tub=7,
    cannon_sides=9, truck_sides=7, cannon_s=1.15,
    cannon_prof=[(0.001, 0.0), (0.085, 0.0), (0.19, 0.2), (0.18, 0.42), (0.16, 1.0), (0.19, 1.46), (0.12, 1.62), (0.108, 1.45), (0.001, 1.45)],
    barrel_sides=10, hoop_rad=4, hoop_tub=6,
    barnacle_n=26, algae_n=16, algae_mats=5, debris_n=12,
)


def build_mesh_obj(name, D, mats, low=False, sharp_angle=62.0):
    global CUR
    CUR = D
    mb = MB(mat=0 if low else None)
    build_wreck(mb, D)
    me = bpy.data.meshes.new(name)
    me.from_pydata(mb.v, [], mb.f)
    me.update()
    for m in mats:
        me.materials.append(m)
    me.polygons.foreach_set("material_index", mb.fm)
    me.polygons.foreach_set("use_smooth", mb.fs)
    me.update()
    try:
        me.set_sharp_from_angle(angle=math.radians(sharp_angle))
    except Exception as e:
        print("[mesh] set_sharp_from_angle failed:", e)
    obj = bpy.data.objects.new(name, me)
    bpy.context.scene.collection.objects.link(obj)
    return obj, mb


def displace_obj(obj, amp, freq, octaves=3):
    """高模沿法线加湍流位移（给法线烘焙提供木料起伏/手作感）。"""
    me = obj.data
    nrm = me.vertex_normals
    cos = [v.co.copy() for v in me.vertices]
    for i, v in enumerate(me.vertices):
        p = cos[i]
        d = mnoise.turbulence(p * freq, octaves, False)
        v.co = p + Vector(nrm[i].vector) * (amp * d)
    me.update()


# ============================================================================= 程序化材质（只用于高模烘焙源）
def _mat(name):
    m = bpy.data.materials.new(name)
    m.use_nodes = True
    nt = m.node_tree
    nt.nodes.clear()
    out = nt.nodes.new("ShaderNodeOutputMaterial")
    out.location = (1200, 0)
    b = nt.nodes.new("ShaderNodeBsdfPrincipled")
    b.location = (900, 0)
    nt.links.new(b.outputs["BSDF"], out.inputs["Surface"])
    return m, nt, b


def _setin(node, name, val):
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
            _setin(n, k.replace("_", " "), v)
        except KeyError:            # 不是输入口就是节点属性（如 operation / wave_type）
            setattr(n, k, v)
    return n


def _ramp(nt, x, y, p0, p1):
    r = nt.nodes.new("ShaderNodeValToRGB")
    r.location = (x, y)
    r.color_ramp.elements[0].position = p0
    r.color_ramp.elements[0].color = (0, 0, 0, 1)
    r.color_ramp.elements[1].position = p1
    r.color_ramp.elements[1].color = (1, 1, 1, 1)
    return r


def _mix(nt, x, y, blend="MIX"):
    m = nt.nodes.new("ShaderNodeMixRGB")
    m.location = (x, y)
    m.blend_type = blend
    return m


def mat_wood(name, cl, cd, grain=(0.18, 2.8, 2.8), rough=0.86, moss_zone=(0.0, 1.7), moss_amt=0.7,
             cmoss=(0.115, 0.165, 0.055), stain_amt=0.55, cstain=(0.60, 0.52, 0.44), bump=0.45, up_moss=0.0):
    m, nt, b = _mat(name)
    tc = _node(nt, "ShaderNodeTexCoord", -1250, 0)
    mp = _node(nt, "ShaderNodeMapping", -1040, 160, Scale=grain)
    nt.links.new(tc.outputs["Object"], mp.inputs["Vector"])
    n1 = _node(nt, "ShaderNodeTexNoise", -840, 160, Scale=1.0, Detail=9.0, Roughness=0.62, Distortion=0.5)
    nt.links.new(mp.outputs["Vector"], n1.inputs["Vector"])
    r1 = _ramp(nt, -620, 160, 0.36, 0.68)
    nt.links.new(n1.outputs["Fac"], r1.inputs["Fac"])
    mix1 = _mix(nt, -360, 200)
    mix1.inputs["Color1"].default_value = (*cd, 1.0)
    mix1.inputs["Color2"].default_value = (*cl, 1.0)
    nt.links.new(r1.outputs["Color"], mix1.inputs["Fac"])
    # 大块污渍
    mp2 = _node(nt, "ShaderNodeMapping", -1040, -140, Scale=(0.40, 0.40, 0.40))
    nt.links.new(tc.outputs["Object"], mp2.inputs["Vector"])
    n2 = _node(nt, "ShaderNodeTexNoise", -840, -140, Scale=1.0, Detail=4.0, Roughness=0.55)
    nt.links.new(mp2.outputs["Vector"], n2.inputs["Vector"])
    r2 = _ramp(nt, -620, -140, 0.42, 0.66)
    nt.links.new(n2.outputs["Fac"], r2.inputs["Fac"])
    mix2 = _mix(nt, -100, 120, "MULTIPLY")
    mix2.inputs["Fac"].default_value = stain_amt
    mix2.inputs["Color2"].default_value = (*cstain, 1.0)
    nt.links.new(mix1.outputs["Color"], mix2.inputs["Color1"])
    nt.links.new(r2.outputs["Color"], mix2.inputs["Fac"]) if False else None
    # 高度青苔带（Object Z）+ 噪声斑块
    sep = _node(nt, "ShaderNodeSeparateXYZ", -1040, -420)
    nt.links.new(tc.outputs["Object"], sep.inputs["Vector"])
    mr = _node(nt, "ShaderNodeMapRange", -840, -420, From_Min=moss_zone[0], From_Max=moss_zone[1], To_Min=1.0, To_Max=0.0)
    nt.links.new(sep.outputs["Z"], mr.inputs["Value"])
    n3 = _node(nt, "ShaderNodeTexNoise", -840, -640, Scale=1.15, Detail=6.0, Roughness=0.6, Distortion=0.4)
    nt.links.new(tc.outputs["Object"], n3.inputs["Vector"])
    r3 = _ramp(nt, -620, -640, 0.38, 0.62)
    nt.links.new(n3.outputs["Fac"], r3.inputs["Fac"])
    mul = _node(nt, "ShaderNodeMath", -420, -480, operation="MULTIPLY")
    nt.links.new(mr.outputs["Result"], mul.inputs[0])
    nt.links.new(r3.outputs["Color"], mul.inputs[1])
    mul2 = _node(nt, "ShaderNodeMath", -240, -480, operation="MULTIPLY", p_use_clamp=True)
    nt.links.new(mul.outputs["Value"], mul2.inputs[0])
    mul2.inputs[1].default_value = moss_amt
    mossfac = mul2.outputs["Value"]
    if up_moss > 0.0:
        # 水平面朝上的地方也长青苔（甲板 / 平台）
        geo = _node(nt, "ShaderNodeNewGeometry", -1040, -840)
        sn = _node(nt, "ShaderNodeSeparateXYZ", -840, -840)
        nt.links.new(geo.outputs["Normal"], sn.inputs["Vector"])
        mu = _node(nt, "ShaderNodeMapRange", -620, -840, From_Min=0.35, From_Max=0.9, To_Min=0.0, To_Max=1.0)
        nt.links.new(sn.outputs["Z"], mu.inputs["Value"])
        mm = _node(nt, "ShaderNodeMath", -420, -840, operation="MULTIPLY", p_use_clamp=True)
        nt.links.new(mu.outputs["Result"], mm.inputs[0])
        mm.inputs[1].default_value = up_moss
        ma = _node(nt, "ShaderNodeMath", -60, -560, operation="MAXIMUM", p_use_clamp=True)
        nt.links.new(mossfac, ma.inputs[0])
        nt.links.new(mm.outputs["Value"], ma.inputs[1])
        mossfac = ma.outputs["Value"]
    mix3 = _mix(nt, 240, 120)
    mix3.inputs["Color2"].default_value = (*cmoss, 1.0)
    nt.links.new(mix2.outputs["Color"], mix3.inputs["Color1"])
    nt.links.new(mossfac, mix3.inputs["Fac"])
    nt.links.new(mix3.outputs["Color"], b.inputs["Base Color"])
    rr_ = _node(nt, "ShaderNodeMapRange", 240, -200, From_Min=0.0, From_Max=1.0, To_Min=rough - 0.03, To_Max=min(1.0, rough + 0.09))
    nt.links.new(mossfac, rr_.inputs["Value"])
    nt.links.new(rr_.outputs["Result"], b.inputs["Roughness"])
    mp4 = _node(nt, "ShaderNodeMapping", -1040, -1080, Scale=(grain[0] * 2.6, grain[1] * 2.6, grain[2] * 2.6))
    nt.links.new(tc.outputs["Object"], mp4.inputs["Vector"])
    n4 = _node(nt, "ShaderNodeTexNoise", -840, -1080, Scale=1.0, Detail=6.0, Roughness=0.7)
    nt.links.new(mp4.outputs["Vector"], n4.inputs["Vector"])
    bp = _node(nt, "ShaderNodeBump", 600, -260, Strength=bump, Distance=0.06)
    nt.links.new(n4.outputs["Fac"], bp.inputs["Height"])
    nt.links.new(bp.outputs["Normal"], b.inputs["Normal"])
    return m


def mat_simple(name, c1, c2, scale=5.0, rough=(0.55, 0.92), bump=0.45, metallic=0.0, bump_scale=22.0, r0=0.38, r1=0.64, bump_d=0.04):
    m, nt, b = _mat(name)
    tc = _node(nt, "ShaderNodeTexCoord", -900, 0)
    mp = _node(nt, "ShaderNodeMapping", -700, 100, Scale=(scale, scale, scale))
    nt.links.new(tc.outputs["Object"], mp.inputs["Vector"])
    n1 = _node(nt, "ShaderNodeTexNoise", -500, 140, Scale=1.0, Detail=8.0, Roughness=0.62, Distortion=0.4)
    nt.links.new(mp.outputs["Vector"], n1.inputs["Vector"])
    r = _ramp(nt, -300, 140, r0, r1)
    nt.links.new(n1.outputs["Fac"], r.inputs["Fac"])
    mx = _mix(nt, -60, 140)
    mx.inputs["Color1"].default_value = (*c1, 1.0)
    mx.inputs["Color2"].default_value = (*c2, 1.0)
    nt.links.new(r.outputs["Color"], mx.inputs["Fac"])
    nt.links.new(mx.outputs["Color"], b.inputs["Base Color"])
    rr_ = _node(nt, "ShaderNodeMapRange", 240, -160, From_Min=0.0, From_Max=1.0, To_Min=rough[0], To_Max=rough[1])
    nt.links.new(r.outputs["Color"], rr_.inputs["Value"])
    nt.links.new(rr_.outputs["Result"], b.inputs["Roughness"])
    b.inputs["Metallic"].default_value = metallic
    mp2 = _node(nt, "ShaderNodeMapping", -700, -260, Scale=(bump_scale, bump_scale, bump_scale))
    nt.links.new(tc.outputs["Object"], mp2.inputs["Vector"])
    n2 = _node(nt, "ShaderNodeTexNoise", -500, -260, Scale=1.0, Detail=6.0, Roughness=0.7)
    nt.links.new(mp2.outputs["Vector"], n2.inputs["Vector"])
    bp = _node(nt, "ShaderNodeBump", 560, -260, Strength=bump, Distance=bump_d)
    nt.links.new(n2.outputs["Fac"], bp.inputs["Height"])
    nt.links.new(bp.outputs["Normal"], b.inputs["Normal"])
    return m


def mat_sail(name):
    m, nt, b = _mat(name)
    tc = _node(nt, "ShaderNodeTexCoord", -1100, 0)
    # 帆布底色 + 大块污渍
    mp = _node(nt, "ShaderNodeMapping", -900, 160, Scale=(0.55, 0.55, 0.55))
    nt.links.new(tc.outputs["Object"], mp.inputs["Vector"])
    n1 = _node(nt, "ShaderNodeTexNoise", -700, 160, Scale=1.0, Detail=5.0, Roughness=0.6, Distortion=0.5)
    nt.links.new(mp.outputs["Vector"], n1.inputs["Vector"])
    r1 = _ramp(nt, -500, 160, 0.36, 0.66)
    nt.links.new(n1.outputs["Fac"], r1.inputs["Fac"])
    mx1 = _mix(nt, -260, 200)
    mx1.inputs["Color1"].default_value = (0.50, 0.455, 0.365, 1.0)
    mx1.inputs["Color2"].default_value = (0.235, 0.215, 0.155, 1.0)
    nt.links.new(r1.outputs["Color"], mx1.inputs["Fac"])
    # 拼缝：Wave bands 沿 X
    wv = _node(nt, "ShaderNodeTexWave", -700, -140, Scale=1.6, Distortion=0.8, Detail=2.0, Detail_Scale=1.4, p_wave_type="BANDS", p_bands_direction="X")
    mp2 = _node(nt, "ShaderNodeMapping", -900, -140)
    nt.links.new(tc.outputs["Object"], mp2.inputs["Vector"])
    nt.links.new(mp2.outputs["Vector"], wv.inputs["Vector"])
    r2 = _ramp(nt, -500, -140, 0.03, 0.16)
    nt.links.new(wv.outputs["Fac"], r2.inputs["Fac"])
    mx2 = _mix(nt, 0, 140, "MIX")
    mx2.inputs["Color2"].default_value = (0.30, 0.27, 0.2, 1.0)
    mx2.inputs["Fac"].default_value = 0.0
    nt.links.new(mx1.outputs["Color"], mx2.inputs["Color1"])
    nt.links.new(r2.outputs["Color"], mx2.inputs["Fac"])
    # 霉绿斑
    mp3 = _node(nt, "ShaderNodeMapping", -900, -440, Scale=(1.7, 1.7, 1.7))
    nt.links.new(tc.outputs["Object"], mp3.inputs["Vector"])
    n3 = _node(nt, "ShaderNodeTexNoise", -700, -440, Scale=1.0, Detail=6.0, Roughness=0.65, Distortion=0.6)
    nt.links.new(mp3.outputs["Vector"], n3.inputs["Vector"])
    r3 = _ramp(nt, -500, -440, 0.46, 0.68)
    nt.links.new(n3.outputs["Fac"], r3.inputs["Fac"])
    mx3 = _mix(nt, 260, 120)
    mx3.inputs["Color2"].default_value = (0.15, 0.185, 0.095, 1.0)
    nt.links.new(mx2.outputs["Color"], mx3.inputs["Color1"])
    m3 = _node(nt, "ShaderNodeMath", 40, -300, operation="MULTIPLY", p_use_clamp=True)
    nt.links.new(r3.outputs["Color"], m3.inputs[0])
    m3.inputs[1].default_value = 0.65
    nt.links.new(m3.outputs["Value"], mx3.inputs["Fac"])
    nt.links.new(mx3.outputs["Color"], b.inputs["Base Color"])
    b.inputs["Roughness"].default_value = 0.96
    mp4 = _node(nt, "ShaderNodeMapping", -900, -760, Scale=(9.0, 9.0, 9.0))
    nt.links.new(tc.outputs["Object"], mp4.inputs["Vector"])
    n4 = _node(nt, "ShaderNodeTexNoise", -700, -760, Scale=1.0, Detail=6.0, Roughness=0.7)
    nt.links.new(mp4.outputs["Vector"], n4.inputs["Vector"])
    bp = _node(nt, "ShaderNodeBump", 600, -260, Strength=0.4, Distance=0.03)
    nt.links.new(n4.outputs["Fac"], bp.inputs["Height"])
    nt.links.new(bp.outputs["Normal"], b.inputs["Normal"])
    return m


def make_hi_materials():
    mats = {}
    mats[M_HULL] = mat_wood("wreck_wood_hull", (0.40, 0.305, 0.19), (0.13, 0.093, 0.057), grain=(0.16, 2.6, 2.6),
                            rough=0.86, moss_zone=(0.05, 1.9), moss_amt=0.85, bump=0.5, up_moss=0.25)
    mats[M_TIMBER] = mat_wood("wreck_wood_timber", (0.345, 0.25, 0.15), (0.108, 0.077, 0.048), grain=(2.6, 2.6, 0.16),
                              rough=0.88, moss_zone=(0.0, 1.3), moss_amt=0.6, bump=0.45, up_moss=0.3)
    mats[M_DECK] = mat_wood("wreck_wood_deck", (0.47, 0.365, 0.235), (0.19, 0.143, 0.09), grain=(0.2, 3.2, 3.2),
                            rough=0.85, moss_zone=(0.2, 2.0), moss_amt=0.55, cmoss=(0.09, 0.13, 0.05), bump=0.4, up_moss=0.45)
    mats[M_DARK] = mat_wood("wreck_wood_inner", (0.05, 0.04, 0.03), (0.014, 0.011, 0.009), grain=(0.5, 1.6, 1.6),
                            rough=0.95, moss_zone=(0.0, 0.0), moss_amt=0.0, stain_amt=0.35, bump=0.3)
    mats[M_IRON] = mat_simple("wreck_iron", (0.24, 0.105, 0.04), (0.052, 0.048, 0.043), scale=4.5, rough=(0.58, 0.9), bump=0.5, metallic=0.3, bump_scale=18.0)
    mats[M_SAIL] = mat_sail("wreck_sail")
    mats[M_ROPE] = mat_simple("wreck_rope", (0.30, 0.245, 0.16), (0.135, 0.105, 0.065), scale=14.0, rough=(0.88, 0.97), bump=0.5, bump_scale=40.0)
    mats[M_FOUL] = mat_simple("wreck_fouling", (0.42, 0.40, 0.35), (0.17, 0.175, 0.14), scale=9.0, rough=(0.7, 0.95), bump=0.6, bump_scale=42.0, bump_d=0.02)
    mats[M_ALGAE] = mat_simple("wreck_algae", (0.075, 0.125, 0.038), (0.20, 0.20, 0.065), scale=3.5, rough=(0.72, 0.9), bump=0.35, bump_scale=26.0, bump_d=0.02)
    gl = bpy.data.materials.new("wreck_glass")
    gl.use_nodes = True
    bs = gl.node_tree.nodes["Principled BSDF"]
    bs.inputs["Base Color"].default_value = (0.012, 0.022, 0.028, 1.0)
    bs.inputs["Roughness"].default_value = 0.22
    mats[M_GLASS] = gl
    return [mats[i] for i in range(len(MAT_NAMES))]


# ============================================================================= 预览渲染（Cycles：沙地 + 沙堆 + 三盏面光 + 深青渐变世界）
def _make_plane(name, size, mat):
    me = bpy.data.meshes.new(name)
    h = size * 0.5
    me.from_pydata([(-h, -h, 0), (h, -h, 0), (h, h, 0), (-h, h, 0)], [], [(0, 1, 2, 3)])
    me.update()
    me.materials.append(mat)
    o = bpy.data.objects.new(name, me)
    bpy.context.scene.collection.objects.link(o)
    return o


def _make_mound(name, loc, scale, mat, seg=40, rings=20):
    import bmesh
    bm = bmesh.new()
    bmesh.ops.create_uvsphere(bm, u_segments=seg, v_segments=rings, radius=1.0)
    me = bpy.data.meshes.new(name)
    bm.to_mesh(me)
    bm.free()
    for p in me.polygons:
        p.use_smooth = True
    me.materials.append(mat)
    o = bpy.data.objects.new(name, me)
    o.location = loc
    o.scale = scale
    bpy.context.scene.collection.objects.link(o)
    return o


def setup_preview_scene(scene):
    # 沙地材质（程序化噪声 + 波纹凹凸）
    sm = bpy.data.materials.new("PreviewSand")
    sm.use_nodes = True
    nt = sm.node_tree
    b = nt.nodes["Principled BSDF"]
    tc = _node(nt, "ShaderNodeTexCoord", -900, 0)
    mp = _node(nt, "ShaderNodeMapping", -700, 120, Scale=(0.10, 0.10, 0.10))
    nt.links.new(tc.outputs["Object"], mp.inputs["Vector"])
    n1 = _node(nt, "ShaderNodeTexNoise", -500, 160, Scale=1.0, Detail=5.0, Roughness=0.6, Distortion=0.3)
    nt.links.new(mp.outputs["Vector"], n1.inputs["Vector"])
    r1 = _ramp(nt, -300, 160, 0.34, 0.68)
    nt.links.new(n1.outputs["Fac"], r1.inputs["Fac"])
    mx = _mix(nt, -60, 160)
    mx.inputs["Color1"].default_value = (0.15, 0.14, 0.092, 1.0)
    mx.inputs["Color2"].default_value = (0.265, 0.235, 0.15, 1.0)
    nt.links.new(r1.outputs["Color"], mx.inputs["Fac"])
    nt.links.new(mx.outputs["Color"], b.inputs["Base Color"])
    b.inputs["Roughness"].default_value = 1.0
    mp2 = _node(nt, "ShaderNodeMapping", -700, -260, Scale=(1.4, 3.2, 1.4))
    nt.links.new(tc.outputs["Object"], mp2.inputs["Vector"])
    n2 = _node(nt, "ShaderNodeTexNoise", -500, -260, Scale=1.0, Detail=4.0, Roughness=0.55, Distortion=1.2)
    nt.links.new(mp2.outputs["Vector"], n2.inputs["Vector"])
    bp = _node(nt, "ShaderNodeBump", 300, -260, Strength=0.5, Distance=0.25)
    nt.links.new(n2.outputs["Fac"], bp.inputs["Height"])
    nt.links.new(bp.outputs["Normal"], b.inputs["Normal"])
    _make_plane("PreviewSandPlane", 260.0, sm)
    # 低舷侧堆沙（把埋沙那半盖住，看起来像半埋在沙里）
    mounds = [(-9.6, -4.4, 4.4, 1.5, 0.80), (-2.6, -5.1, 5.2, 1.5, 0.86), (4.6, -4.9, 4.8, 1.45, 0.78),
              (10.0, -3.7, 3.0, 1.35, 0.62), (-14.0, -3.4, 2.6, 1.3, 0.62), (7.5, -6.4, 3.2, 1.2, 0.5)]
    for i, (x, y, sx, sy, sz) in enumerate(mounds):
        _make_mound("PreviewMound%d" % i, (x, y, -sz * 0.42), (sx, sy, sz), sm)
    # 世界：竖向渐变（上亮青绿 → 下深黑青）
    w = bpy.data.worlds.new("PreviewSea")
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
    # 灯
    def area(name, loc, target, energy, size, color):
        ld = bpy.data.lights.new(name, "AREA")
        ld.energy = energy
        ld.size = size
        ld.color = color
        o = bpy.data.objects.new(name, ld)
        bpy.context.scene.collection.objects.link(o)
        o.location = Vector(loc)
        o.rotation_euler = (Vector(target) - Vector(loc)).to_track_quat("-Z", "Y").to_euler()
        return o

    area("PV_Key", (16.0, 20.0, 26.0), (0.0, 0.0, 2.0), 11000.0, 14.0, (1.0, 0.96, 0.86))
    area("PV_Fill", (-22.0, 16.0, 14.0), (0.0, 0.0, 2.0), 4200.0, 18.0, (0.50, 0.78, 1.0))
    area("PV_Rim", (-4.0, -22.0, 12.0), (0.0, 0.0, 3.0), 6000.0, 10.0, (0.62, 0.9, 1.0))
    area("PV_Top", (2.0, 2.0, 30.0), (0.0, 0.0, 0.0), 2200.0, 30.0, (0.55, 0.85, 0.95))


def render_view(scene, cam, view, out_path, samples=48, res=(1440, 810)):
    """view = dict(el, az, dist, tx, ty, tz)（度 / 米；az 从 +y 高舷方向起算，朝 +x 为正）。"""
    el = math.radians(view.get("el", 13.0))
    az = math.radians(view.get("az", 36.0))
    dist = view.get("dist", 46.0)
    tg = Vector((view.get("tx", 0.5), view.get("ty", 0.0), view.get("tz", 3.0)))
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
    scene.view_settings.exposure = 0.22
    cam.data.lens = 40.0
    cam.data.sensor_width = 36.0
    cam.location = tg + Vector((dist * math.cos(el) * math.sin(az), dist * math.cos(el) * math.cos(az), dist * math.sin(el)))
    cam.rotation_euler = (tg - cam.location).to_track_quat("-Z", "Y").to_euler()
    scene.render.filepath = out_path
    t0 = time.time()
    bpy.ops.render.render(write_still=True)
    return time.time() - t0


def render_silhouette(scene, cam, view, out_path, res=(900, 500)):
    """纯轮廓图（film_transparent，隐藏沙地/沙堆，1 采样不降噪）：给 imgstat 的 alpha ASCII 做形状检查。"""
    hidden = []
    for o in scene.objects:
        if o.name.startswith("Preview") and o.type == "MESH":
            o.hide_render = True
            hidden.append(o)
    scene.render.film_transparent = True
    scene.cycles.samples = 1
    scene.cycles.use_denoising = False
    scene.cycles.use_adaptive_sampling = False
    scene.render.resolution_x, scene.render.resolution_y = res
    scene.render.resolution_percentage = 100
    scene.render.image_settings.file_format = "PNG"
    scene.render.image_settings.color_mode = "RGBA"
    el = math.radians(view.get("el", 13.0))
    az = math.radians(view.get("az", 36.0))
    dist = view.get("dist", 46.0)
    tg = Vector((view.get("tx", 0.5), view.get("ty", 0.0), view.get("tz", 3.0)))
    cam.location = tg + Vector((dist * math.cos(el) * math.sin(az), dist * math.cos(el) * math.cos(az), dist * math.sin(el)))
    cam.rotation_euler = (tg - cam.location).to_track_quat("-Z", "Y").to_euler()
    scene.render.filepath = out_path
    bpy.ops.render.render(write_still=True)
    for o in hidden:
        o.hide_render = False
    scene.render.film_transparent = False
    scene.cycles.use_denoising = True
    scene.cycles.use_adaptive_sampling = True
    scene.render.image_settings.color_mode = "RGB"


# ============================================================================= 主流程
VIEWS = {
    "a": dict(el=12.0, az=34.0, dist=45.0, tx=0.5, ty=-0.3, tz=3.4),     # 3/4 船首 · 高舷（露出侧）
    "b": dict(el=15.0, az=146.0, dist=53.0, tx=0.5, ty=-1.0, tz=2.2),   # 3/4 船首 · 低舷（倒桅 + 破帆 + 沙堆）
    "s": dict(el=2.0, az=0.0, dist=48.0, tx=0.5, ty=0.0, tz=3.6),       # 正侧视（高舷）
    "t": dict(el=62.0, az=20.0, dist=58.0, tx=0.5, ty=-0.5, tz=2.0),    # 俯视
    "l": dict(el=6.0, az=180.0, dist=48.0, tx=0.5, ty=-2.0, tz=2.4),    # 低舷正侧（埋沙侧）
}


def main():
    argv = sys.argv[sys.argv.index("--") + 1:] if "--" in sys.argv else []
    res = 2048
    bake_samples = 8
    preview_samples = 48
    fast = False
    dry = False
    no_preview = False
    views = ["a", "b"]
    pv_res = (1440, 810)
    silhouette = False
    i = 0
    while i < len(argv):
        a = argv[i]
        if a == "--res":
            i += 1
            res = int(argv[i])
        elif a == "--bake-samples":
            i += 1
            bake_samples = int(argv[i])
        elif a == "--preview-samples":
            i += 1
            preview_samples = int(argv[i])
        elif a == "--fast":
            fast = True
        elif a == "--dry":
            dry = True
        elif a == "--no-preview":
            no_preview = True
        elif a == "--views":
            i += 1
            views = [v.strip() for v in argv[i].split(",") if v.strip()]
        elif a == "--silhouette":
            silhouette = True
        elif a == "--pv-res":
            i += 1
            pv_res = tuple(int(v) for v in argv[i].split("x"))
        i += 1
    if fast:
        res = min(res, 512)
        bake_samples = min(bake_samples, 3)
        preview_samples = min(preview_samples, 10)
        pv_res = (min(pv_res[0], 960), min(pv_res[1], 540))
    os.makedirs(OUT_DIR, exist_ok=True)
    t_all = time.time()
    scene = EC.reset_scene()
    sc = scene
    sc.cycles.device = "CPU"
    report = {"asset": "wreck", "res": res, "steps": {}}

    # --- 高模
    t0 = time.time()
    hi_mats = make_hi_materials()
    hi, mb_hi = build_mesh_obj("wreck_hi", D_HI, hi_mats, low=False, sharp_angle=48.0)
    report["hi_tris_raw"] = EC.tri_count(hi)
    report["hi_parts"] = dict(mb_hi.part_tris())
    if not dry:
        displace_obj(hi, amp=0.022, freq=2.2, octaves=3)
    report["steps"]["hi_build_s"] = round(time.time() - t0, 2)
    print("[wreck] hi tris=%d parts=%s" % (EC.tri_count(hi), report["hi_parts"]))

    # --- 低模
    t0 = time.time()
    tmp_mat = bpy.data.materials.new("wreck_lo_tmp")
    tmp_mat.use_nodes = True
    lo, mb_lo = build_mesh_obj("wreck_lo", D_LO, [tmp_mat], low=True, sharp_angle=64.0)
    report["lo_tris"] = EC.tri_count(lo)
    report["lo_verts"] = len(lo.data.vertices)
    report["lo_parts"] = dict(mb_lo.part_tris())
    report["steps"]["lo_build_s"] = round(time.time() - t0, 2)
    print("[wreck] lo tris=%d parts=%s" % (report["lo_tris"], report["lo_parts"]))
    if report["lo_tris"] > 30000:
        raise SystemExit("[wreck] LO TRIS OVER BUDGET: %d > 30000" % report["lo_tris"])
    if dry:
        print("[wreck] DRY RUN done in %.1fs" % (time.time() - t_all))
        return

    # --- UV
    t0 = time.time()
    report["uv_method"] = EC.smart_uv(lo, angle=66.0, margin=0.006)
    report["uv"] = EC.uv_bounds(lo)
    report["steps"]["uv_s"] = round(time.time() - t0, 2)
    print("[wreck] uv", report["uv_method"], report["uv"], "%.1fs" % report["steps"]["uv_s"])

    # --- 烘焙
    paths = {k: os.path.join(OUT_DIR, "wreck_%s.png" % k) for k in ("basecolor", "normal", "roughness", "ao")}
    bt = {}
    bt["normal"] = EC.bake_channel(lo, hi, tmp_mat, res, bake_samples, "NORMAL", paths["normal"], "Non-Color", margin=18, cage=0.14, max_ray=0.5)
    print("[wreck] bake normal %.1fs" % bt["normal"])
    bt["basecolor"] = EC.bake_channel(lo, hi, tmp_mat, res, bake_samples, "DIFFUSE", paths["basecolor"], "sRGB", margin=18, cage=0.14, max_ray=0.5)
    print("[wreck] bake basecolor %.1fs" % bt["basecolor"])
    bt["roughness"] = EC.bake_channel(lo, hi, tmp_mat, res, bake_samples, "ROUGHNESS", paths["roughness"], "Non-Color", margin=18, cage=0.14, max_ray=0.5)
    print("[wreck] bake roughness %.1fs" % bt["roughness"])
    bt["ao"] = EC.bake_channel(lo, hi, tmp_mat, res, max(bake_samples, 6), "AO", paths["ao"], "Non-Color", margin=18, cage=0.14, max_ray=0.5, ao_dist=2.6)
    print("[wreck] bake ao %.1fs" % bt["ao"])
    report["bake_s"] = {k: round(v, 2) for k, v in bt.items()}
    report["bake_total_s"] = round(sum(bt.values()), 2)
    # AO 乘进基色（linear 空间）
    t0 = time.time()
    report["ao_mul"] = EC.multiply_ao(paths["basecolor"], paths["ao"], floor=AO_FLOOR, gamma=1.0)
    report["steps"]["ao_mul_s"] = round(time.time() - t0, 2)
    print("[wreck] ao %s  mul %.1fs" % (report["ao_mul"], report["steps"]["ao_mul_s"]))

    # --- 低模最终材质
    lo.data.materials.clear()
    baked = EC.make_baked_mat("wreck_baked", paths, normal_strength=1.15, double_sided=True)
    lo.data.materials.append(baked)
    for p in lo.data.polygons:
        p.material_index = 0

    # --- 导出 GLB（只导低模）
    glb = os.path.join(OUT_DIR, "wreck.glb")
    hi.hide_render = True
    hi.hide_viewport = True
    report["glb_bytes"] = EC.export_glb([lo], glb)
    s = EC.glb_summary(glb)
    report["glb"] = {k: s[k] for k in ("file", "bytes", "tris", "meshes", "primitives", "attrs", "materials", "images", "nan", "nodes")}
    report["textures"] = {k: os.path.getsize(v) for k, v in paths.items()}
    report["texture_res"] = {"basecolor": res, "normal": res, "roughness": res, "ao": res}
    print("[wreck] glb %.2f MB  tris(glb)=%d  mats=%d  images=%s" % (report["glb_bytes"] / 1e6, s["tris"], len(s["materials"]), [im["name"] for im in s["images"]]))

    # --- 预览（Cycles）
    if not no_preview:
        t0 = time.time()
        setup_preview_scene(sc)
        cam_d = bpy.data.cameras.new("PreviewCam")
        cam = bpy.data.objects.new("PreviewCam", cam_d)
        sc.collection.objects.link(cam)
        sc.camera = cam
        report["previews"] = {}
        if silhouette:
            for vk in views:
                render_silhouette(sc, cam, VIEWS[vk], os.path.join(OUT_DIR, "wreck_sil_%s.png" % vk), res=(900, 520))
        for vi, vk in enumerate(views):
            out = os.path.join(OUT_DIR, "wreck_preview.png" if vi == 0 else "wreck_preview_%s.png" % vk)
            dt = render_view(sc, cam, VIEWS[vk], out, samples=preview_samples, res=pv_res)
            report["previews"][os.path.basename(out)] = round(dt, 1)
            print("[wreck] preview %s %.1fs" % (os.path.basename(out), dt))

    report["total_s"] = round(time.time() - t_all, 2)
    EC.save_report(os.path.join(OUT_DIR, "build_report.json"), "wreck", report)
    print("[DONE] " + json.dumps({k: v for k, v in report.items() if k not in ("hi_parts", "lo_parts")}, ensure_ascii=False))


if __name__ == "__main__":
    main()
