#!/usr/bin/env python3
"""r4_scan.py —— 材质射线扫描（Blender 里直接量低模）：闭口 / 张口（uJaw 0.95）时从侧面打正交射线，
统计第一击材质是 tooth / maw / body 的占比。

为什么需要它：游戏实拍（tools/r4_check.py）里「闭口白像素」会被浅色口鼻皮肤（鲨鱼白腹/喉、鲈鱼奶黄唇、
狮子鱼红白鳍条）污染 → 闭口是否「露出牙」用几何射线扫描最准（tooth% = 牙齿在侧视轮廓里露出的面积占比）；
张口则是「暗腔里的奶白牙釉像素」占比，实拍可靠。

用法（仓库根目录）:
  Blender -b -P tools/r4_scan.py            # 写 shots2/r4_scan.json
  Blender -b -P tools/r4_scan.py -- shark    # 只扫指定种，打印到 stdout

射线框：x∈[xc+0.02, x1]（口裂可见段），z∈[zl−0.14·H, zl+0.16·H]，60×60 条，从 +y 方向（体侧）打向 −y。
形变与 fish.js 顶点着色器一致（_jaw 刚性跟颌 + 体表 smoothstep，_fin 不随颌、口角后 1.0~1.30 淡出）。
"""
import json
import os
import sys

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.dirname(HERE)
sys.path.insert(0, os.path.join(HERE, "blender"))
import bpy  # noqa: E402
from mathutils import Vector  # noqa: E402
from mathutils.bvhtree import BVHTree  # noqa: E402
import build_fish as bf  # noqa: E402
import build_fish_more as bfm  # noqa: E402

KINDS = ["shark", "hammerhead", "whaleshark", "barracuda", "angler", "grouper", "lionfish", "orca"]
# 与 fish.js GLB_JAW_AMP 一致（uJaw=1 时下颌下移 × 体长）
AMP = {"shark": 0.085, "hammerhead": 0.085, "whaleshark": 0.080, "angler": 0.085,
       "barracuda": 0.070, "grouper": 0.065, "lionfish": 0.062, "orca": 0.062}
MI = bf.MI


def ss(a, b, x):
    t = bf.clamp((x - a) / (b - a)) if b != a else 0.0
    return t * t * (3.0 - 2.0 * t)


def scan(kind, sp, jv, nx=60, nz=60):
    cfg = json.loads(json.dumps(sp))
    cfg["name"] = kind
    bf.prepare_cfg(cfg)
    bpy.ops.wm.read_factory_settings(use_empty=True)
    mats = [bf.make_plain_mat("m%d" % i, (0.4, 0.4, 0.4, 1), 0.5) for i in range(len(bf.MAT_KEYS))]
    obj = bf.build_object(cfg, bf.DENS_LO, kind, mats, target_max_tris=6000)
    me = obj.data
    jaw = [0.0] * len(me.vertices); me.attributes["_jaw"].data.foreach_get("value", jaw)
    fin = [0.0] * len(me.vertices); me.attributes["_fin"].data.foreach_get("value", fin)
    mp = cfg["mouth"]["p"]
    x1, L = mp["x1"], mp["L"]
    xs = [v.co.x for v in me.vertices]
    zs = [v.co.z for v in me.vertices]
    jopen = max(0.008, (max(zs) - min(zs)) * 0.5 * 0.11)
    amp = (max(xs) - min(xs)) * AMP[kind]
    rest = [(v.co.x, v.co.y, v.co.z) for v in me.vertices]
    polys = [tuple(p.vertices) for p in me.polygons]
    mats_idx = [p.material_index for p in me.polygons]
    V = []
    for i, (x, y, z) in enumerate(rest):
        raw = (x1 - x) / L
        tc = bf.clamp(raw, 0.0, 1.7)
        zl = mp["zm"] + mp["slope"] * (x - x1) + mp["rise"] * (tc ** 1.8)
        s = z - zl
        jw = 1.0 - ss(1.0, 1.30, raw)
        jlo = ss(0.0, jopen, -s)
        jup = ss(0.0, jopen * 0.8, s)
        fj = 0.0 if (fin[i] > 0.5 and abs(jaw[i]) < 0.5) else 1.0
        qa = jaw[i]
        tj = 1.0 if abs(qa) > 0.5 else 0.0
        jloW = (jlo * (1.0 - tj) + max(qa, 0.0) * tj) * jw * fj
        jupW = (jup * (1.0 - tj) + max(-qa, 0.0) * tj) * jw * fj
        V.append((x + jloW * amp * 0.22 * jv, y, z - jloW * amp * jv + jupW * amp * 0.16 * jv))
    tree = BVHTree.FromPolygons(V, polys)
    cnt = {"body": 0, "maw": 0, "tooth": 0, "other": 0}
    cols, rows = set(), []
    H = cfg["H"]
    xa, xb = mp["xc"] + 0.02, mp["x1"]
    n = nx * nz
    for i in range(nx):
        x = xa + (xb - xa) * (i + 0.5) / nx
        zl = bf.maw_zline(mp, x)
        for j in range(nz):
            z = zl - 0.14 * H + (0.30 * H) * (j + 0.5) / nz
            loc, nrm, idx, dist = tree.ray_cast(Vector((x, 1.0, z)), Vector((0.0, -1.0, 0.0)))
            if loc is None:
                cnt["other"] += 1
                continue
            mi = mats_idx[idx]
            k = "tooth" if mi == MI["tooth"] else ("maw" if mi == MI["maw"] else ("body" if mi == MI["body"] else "other"))
            cnt[k] += 1
            if k == "tooth":
                cols.add(i)
                rows.append((x, z))
    return {"body": round(100.0 * cnt["body"] / n, 2), "maw": round(100.0 * cnt["maw"] / n, 2),
            "tooth": round(100.0 * cnt["tooth"] / n, 2), "toothCols": len(cols), "nx": nx}


def main():
    argv = sys.argv[sys.argv.index("--") + 1:] if "--" in sys.argv else []
    kinds = [k for k in argv if k in KINDS] or KINDS
    S = dict(bf.SPECIES); S.update(bfm.SPECIES_MORE)
    out = {"kinds": {}}
    for k in kinds:
        r = {"closed": scan(k, S[k], 0.0), "open": scan(k, S[k], 0.95)}
        out["kinds"][k] = r
        print("[scan] %-11s closed tooth %5.2f%% (cols %d) | open tooth %5.2f%% (cols %d) rowsZ %.3f" % (
            k, r["closed"]["tooth"], r["closed"]["toothCols"], r["open"]["tooth"], r["open"]["toothCols"],
            0.0))
    if not argv:
        p = os.path.join(ROOT, "shots2", "r4_scan.json")
        os.makedirs(os.path.dirname(p), exist_ok=True)
        json.dump(out, open(p, "w", encoding="utf-8"), ensure_ascii=False, indent=1)
        print("saved", p)


if __name__ == "__main__":
    main()
