#!/usr/bin/env python3
"""c5_every_rock.py —— 逐块全量碰撞验收（不抽样）：场景中每一块石头/硬珊瑚/沉船碰撞柱。

对每一块（桌面 262 / 手机 128；旧 17 根沉船粗柱已删，沉船体素碰撞由 WORLD-011 c6 验收）：
  · 视觉顶点审计：按该块真实渲染几何世界顶点（含倾斜/非均匀缩放）核对全高保守圆柱（R = 最大水平半径×1.03）是否包住全部顶点；
  · 扫掠：阶段 0/8/14/20/26（手机 0/14）× 8 水平方向（常速 + dash×2.15 低帧率 dt=0.05 触发子步）
          + 上方俯冲 + 下方上浮 + 原地旋转 360°（俯仰 0 / 0.55）—— 用与 updatePlayer 同一套 resolveEntitySolids
          （中心球 0.46L、半高 H/2、鼻/尾 ±0.5L 端点球 0.04L、渲染摆头 0.07、子步/缝隙兜底、顶部可越过）；
  · 每步独立测量鱼体中心球 + 鼻/尾端点对目标保守圆柱的穿透（<=0.01m）与最小间隙；
  · 真实三角网格 point-in-mesh（3 向射线奇偶）判定该块轨迹最贴近石面的采样点（中心/鼻/尾）是否入石（0 命中）。
  · 相机：每区 5 块大石 → 玩家背靠大石、相机真实 rAF 转 360°：相机不进入任一圆柱（3D）、不低沙面+0.3、
          屏幕中心射线不命中石头/硬珊瑚网格内壁（遮挡 0）。

输出：shots2/c5_every_rock.md（每块一行，全部 PASS/FAIL）+ shots2/c5_every_rock.json
用法：python3 tools/c5_every_rock.py            # 全量桌面 + 手机 + 相机
      python3 tools/c5_every_rock.py --quick    # 桌面/手机扫掠全量（相机每区 2 点、16 步）
"""
import argparse
import asyncio
import functools
import http.server
import json
import os
import socketserver
import sys
import threading
import time

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.dirname(HERE)
sys.path.insert(0, HERE)
from f1_regression import Browser  # noqa: E402

OUT_DIR = os.path.join(ROOT, "shots2")


def serve(root):
    class H(http.server.SimpleHTTPRequestHandler):
        def log_message(self, *a):
            pass

    class Q(socketserver.ThreadingTCPServer):
        allow_reuse_address = True

    srv = Q(("127.0.0.1", 0), functools.partial(H, directory=root))
    threading.Thread(target=srv.serve_forever, daemon=True).start()
    return srv, srv.server_address[1]


async def wait_boot(b, timeout=80):
    t = 0.0
    while t < timeout:
        ok = await b.ev("!!(window.__evo && window.__zones && (window.__glbReady + window.__glbFailed) >= 34 "
                        "&& window.__envGlb && (window.__envGlb.ready + window.__envGlb.failed) >= (window.__envGlb.total || 11))")
        if ok is True:
            return True
        await asyncio.sleep(0.25)
        t += 0.25
    return False


async def run_one(base, w, h, q, cfg, tag):
    b = Browser(w, h, tag)
    await b.start()
    try:
        await b.goto(base + "?q=" + q)
        boot = await wait_boot(b)
        await asyncio.sleep(0.6)
        await b.ev("window.__c5cfg = " + json.dumps(cfg))
        t0 = time.time()
        res = await b.ev(JS)
        el = round(time.time() - t0, 1)
        errs = list(b.errs) + list(b.console_errors)
        if not isinstance(res, dict):
            res = {"err": str(res)[:400]}
        return {"boot": boot, "res": res, "elapsed": el, "errors": errs[:6]}
    finally:
        await b.close()


def fmt_num(x, nd=2):
    if x is None:
        return "-"
    if isinstance(x, float):
        return f"{x:.{nd}f}"
    return str(x)


def table(res):
    rows = res.get("rows") or []
    blocks = {b["bid"]: b for b in (res.get("blocks") or [])}
    L = ["| id | zone | kind | class | x | z | y0..top | R | scale | vBad | maxBody | maxTip | maxAny | minGap | nsub | meshPts | meshHits | 结果 |",
         "|---:|---:|---|---|---:|---:|---|---:|---|---:|---:|---:|---:|---:|---:|---:|---:|---|"]
    for r in rows:
        b = blocks.get(r["bid"], {})
        sc = b.get("scale") or []
        scs = "×".join(str(s) for s in sc[:2]) if sc else "-"
        L.append("| {bid} | {zone} | {kind} | {cls} | {x} | {z} | {y0}..{top} | {r} | {sc} | {vbad} | {mb} | {mt} | {ma} | {mg} | {ns} | {mp} | {mh} | {ok} |".format(
            bid=r["bid"], zone=r["zone"], kind=r["kind"], cls=r["cls"], x=r["x"], z=r["z"], y0=r["y0"], top=r["top"], r=r["r"], sc=scs,
            vbad=r["vBad"], mb=fmt_num(r["maxBody"], 3), mt=fmt_num(r["maxTip"], 3), ma=fmt_num(r.get("maxAny"), 3), mg=fmt_num(r["minGap"], 3), ns=r["nsub"],
            mp=r["meshPts"], mh=r["meshHits"], ok="PASS" if r["pass"] else "FAIL"))
    return L


def cam_block(cam):
    if not cam:
        return []
    L = ["", "### 相机防穿石（玩家背靠大石，360° 转镜头，真实 rAF）", "",
         "- 采样点：{pts}；帧数：{fr}；最大入柱={mi}m；最小间隙={mg}m；最小离沙={ms}m；中心射线遮挡={mo}m（{no} 点遮挡）。".format(
             pts=cam.get("points"), fr=cam.get("frames"), mi=cam.get("maxIn"), mg=cam.get("minGap"), ms=cam.get("minSandGap"),
             mo=cam.get("maxOccl"), no=len(cam.get("occluded") or [])),
         "", "| 块 | kind | zone | stage | 玩家位置 | maxIn | minGap | 遮挡 | 结果 |", "|---:|---|---:|---:|---|---:|---:|---:|---|"]
    for r in (cam.get("rows") or []):
        ok = "PASS" if (r.get("maxIn", 9) <= 0.02 and r.get("maxOccl", 9) <= 0.0) else "FAIL"
        L.append("| {bi} | {kind} | {zone} | {stage} | ({x},{y},{z}) | {mi} | {mg} | {oc} | {ok} |".format(
            bi=r["bi"], kind=r["kind"], zone=r["zone"], stage=r["stage"], x=r["x"], y=r["y"], z=r["z"],
            mi=r["maxIn"], mg=r["minGap"], oc=r["maxOccl"], ok=ok))
    return L


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--quick", action="store_true", help="相机每区 2 点、16 步")
    ap.add_argument("--no-mobile", action="store_true")
    ap.add_argument("--no-camera", action="store_true")
    ap.add_argument("--no-sweep", action="store_true")
    ap.add_argument("--out", default=os.path.join(OUT_DIR, "c5_every_rock.md"))
    a = ap.parse_args()
    os.makedirs(OUT_DIR, exist_ok=True)
    js = open(os.path.join(HERE, "c5_every_rock_js.js"), encoding="utf-8").read()
    global JS
    JS = js
    srv, port = serve(ROOT)
    base = f"http://127.0.0.1:{port}/index.html"
    per_zone = 2 if a.quick else 5
    yaw_steps = 16 if a.quick else 24
    cam_d = {"perZone": per_zone, "yawSteps": yaw_steps, "stages": [0, 8, 14, 20, 26]}
    cam_m = {"perZone": per_zone, "yawSteps": yaw_steps, "stages": [0, 14]}
    cfg_d = {"sweep": not a.no_sweep, "stages": [0, 8, 14, 20, 26], "tol": 0.08, "camera": None if a.no_camera else cam_d}
    cfg_m = {"sweep": not a.no_sweep, "stages": [0, 14], "tol": 0.08, "camera": None if a.no_camera else cam_m}
    t0 = time.time()
    def merge(a, b):
        if not a or not b:
            return a or b
        a = dict(a); res = dict(a.get("res") or {})
        rb = (b.get("res") or {})
        if rb.get("camera") is not None:
            res["camera"] = rb["camera"]
        a["res"] = res
        a["errors"] = (a.get("errors") or []) + (b.get("errors") or [])
        return a
    print("desktop sweep ...", flush=True)
    d = asyncio.run(run_one(base, 1280, 800, "high", {"sweep": not a.no_sweep, "stages": [0, 8, 14, 20, 26], "tol": 0.08, "camera": None}, "c5-every-desktop-s"))
    print("  boot", d["boot"], "elapsed", d["elapsed"], "ms", (d["res"] or {}).get("ms"), "errors", d["errors"])
    if not a.no_camera:
        print("desktop camera ...", flush=True)
        dc = asyncio.run(run_one(base, 1280, 800, "high", {"sweep": False, "camera": cam_d}, "c5-every-desktop-c"))
        print("  boot", dc["boot"], "elapsed", dc["elapsed"], "ms", (dc["res"] or {}).get("ms"), "errors", dc["errors"])
        d = merge(d, dc)
    m = None
    if not a.no_mobile:
        print("mobile sweep ...", flush=True)
        m = asyncio.run(run_one(base, 390, 844, "medium", {"sweep": not a.no_sweep, "stages": [0, 14], "tol": 0.08, "camera": None}, "c5-every-mobile-s"))
        print("  boot", m["boot"], "elapsed", m["elapsed"], "ms", (m["res"] or {}).get("ms"), "errors", m["errors"])
        if not a.no_camera:
            print("mobile camera ...", flush=True)
            mc = asyncio.run(run_one(base, 390, 844, "medium", {"sweep": False, "camera": cam_m}, "c5-every-mobile-c"))
            print("  boot", mc["boot"], "elapsed", mc["elapsed"], "ms", (mc["res"] or {}).get("ms"), "errors", mc["errors"])
            m = merge(m, mc)
    r = (d["res"] or {})
    L = []
    L.append("# c5 逐块岩石/硬珊瑚碰撞验收（全量，不抽样）")
    L.append("")
    L.append("- 生成：python3 tools/c5_every_rock.py（%s）" % time.strftime("%Y-%m-%d %H:%M:%S"))
    L.append("- 口径：每块石/硬珊瑚一条**全高保守圆柱**（同一 xz 心、底~顶全高、r = 世界顶点最大水平半径 ×1.03）；")
    L.append("  每块 × 阶段 0/8/14/20/26（手机 0/14）× 8 水平方向（常速 + dash 2.15×, dt=0.05 子步）+ 上方俯冲 + 下方上浮 + 原地旋转 360°（俯仰 0 / 0.55）；")
    L.append("  起点沿方向后退到对全部碰撞体（含相邻石/珊瑚）净空（避免把大鱼直接塞进重叠圆柱的不可满足口袋；俯冲从该列最高石顶上方开始）；")
    L.append("  鱼体中心球（0.46L、半高 H/2）+ 鼻/尾端点球（±0.5L, 0.04L, 含俯仰/摆头）对目标圆柱穿透 <= 0.01m（maxAny=对全部碰撞体的最大穿透，仅供参考，目标列 PASS 以目标块为准）；")
    L.append("  每块最贴近石面的 3 个采样点（中心/鼻/尾）对**真实渲染三角网格**做 3 向射线 point-in-mesh（0 命中）；")
    L.append("  同时按该块真实世界顶点（含倾斜/非均匀缩放）审计保守圆柱是否包住全部顶点（vBad=0）。")
    L.append("")
    for nm, x in (("桌面 1280×800 ?q=high", d), ("手机 390×844 ?q=medium", m)):
        if x is None:
            continue
        rr = x["res"] or {}
        sw = rr.get("sweep") or {}
        en = rr.get("enum") or {}
        ca = rr.get("camera") or {}
        L.append("## %s" % nm)
        L.append("")
        L.append("- boot=%s；耗时 %ss（探针 %sms）；错误：%s" % (x["boot"], x["elapsed"], rr.get("ms"), x["errors"] or "无"))
        L.append("- 块数：**%s**（视觉 %s + 沉船柱 %s；未匹配=%s）；分类 %s；分区 %s" % (
            en.get("total"), en.get("visual"), en.get("wreck"), en.get("unmatched"), json.dumps(en.get("byKind"), ensure_ascii=False), json.dumps(en.get("byZone"), ensure_ascii=False)))
        L.append("- 保守圆柱：单层=%s / 多层=%s；非保守=%s；真实顶点审计 vBad 合计=%s（半径余量 %s..%sm）" % (
            (en.get("visual") or 0) - (en.get("multiLayers") or 0), en.get("multiLayers"), en.get("notConservative"),
            en.get("vBadTotal"), en.get("minVertGap"), en.get("maxVertGap")))
        L.append("- 阶段：%s" % json.dumps(rr.get("stages"), ensure_ascii=False))
        L.append("- **扫掠路径 %s 条，PASS %s / FAIL %s**；maxBody=%s maxTip=%s；子步触发合计=%s；真实网格：%s 点测试 / %s 命中" % (
            sw.get("paths"), sw.get("pass"), sw.get("fail"), sw.get("maxBody"), sw.get("maxTip"), sw.get("totalSub"),
            (rr.get("mesh") or {}).get("tested"), (rr.get("mesh") or {}).get("hits")))
        if ca:
            L.append("- 相机：%s 点 / %s 帧；**最大入柱=%sm、最小间隙=%sm、最小离沙=%sm、中心射线遮挡=%sm（%s 点）**" % (
                ca.get("points"), ca.get("frames"), ca.get("maxIn"), ca.get("minGap"), ca.get("minSandGap"), ca.get("maxOccl"), len(ca.get("occluded") or [])))
        L.append("")
        if rr.get("rows"):
            L.append("### 逐块表（%s 块，全部列出）" % len(rr["rows"]))
            L.append("")
            L.extend(table(rr))
            L.append("")
        L.extend(cam_block(ca))
        L.append("")
    L.append("- 总耗时：%ss" % round(time.time() - t0, 1))
    with open(a.out, "w", encoding="utf-8") as f:
        f.write("\n".join(L) + "\n")
    raw = {"desktop": d, "mobile": m}
    with open(os.path.splitext(a.out)[0] + ".json", "w", encoding="utf-8") as f:
        json.dump(raw, f, ensure_ascii=False, indent=1)
    print("saved", a.out, "elapsed", round(time.time() - t0, 1))
    ok = True
    for nm, x in (("desktop", d), ("mobile", m)):
        if x is None:
            continue
        rr = x["res"] or {}
        sw = rr.get("sweep") or {}
        ca = rr.get("camera") or {}
        if not x["boot"] or x["errors"] or sw.get("fail") or not sw.get("paths"):
            ok = False
        if ca and (ca.get("maxIn", 1) > 0.02 or ca.get("maxOccl", 1) > 0):
            ok = False
        print(nm, "blocks", (rr.get("enum") or {}).get("total"), "pass", sw.get("pass"), "fail", sw.get("fail"),
              "camIn", ca.get("maxIn"), "camOccl", ca.get("maxOccl"))
    return 0 if ok else 1


if __name__ == "__main__":
    sys.exit(main())
