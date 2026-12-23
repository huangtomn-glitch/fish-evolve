#!/usr/bin/env python3
"""c6_mesh.py —— 真实渲染网格实游验收（WORLD-011，零传送；以 Mesh 三角为唯一真相，不看 solids）。

流程（每平台一个会话）：
  · 启动 index.html（桌面 1280×800 ?q=high；手机 390×844 ?q=medium），等全部 glb 就绪；
  · 注册「全部可见硬网格」三角（世界坐标，连通分量分块）：dsfHard 标记的 envcoral/env 硬珊瑚、far 远景剪影石、crystal 晶簇
    + zones 活石/glb 礁石与硬珊瑚 + flora 硬珊瑚/小石 + wreckGlb 沉船；软体装饰/海带/海草/海扇/海葵/海胆/海星/鱼/水面/光柱/天空跳过（skipped 计数）；
  · 只发真实输入：PointerEvent（按住拖拽=虚拟摇杆/右键拖拽转视角）+ KeyboardEvent（W/S/A/D/Q/E/空格冲刺）；
    P.x/P.y/P.z 不赋值（零传送）；E.evolve() 只按阶段升级（正常游戏 API）；P.invuln 保持以免被吃；
  · 选点：5 区各按体积取 perZone 个「相距 ≥6m 的大块」（沉船区含 3 个体素高点＝船头/中/船尾），阶段 0/10/20（stage0 只到已解锁区）；
    每点：真实操作游到净空悬停点 → holdMs 随机按键/冲刺/右键拖拽；
  · 每帧（含赶路）：
      1) 鱼体 12 采样点（真实 root.matrixWorld）：本帧位移线段穿越任一硬三角 → fish-cross；最近三角 ≤0.012m → fish-touch；
         3 向射线奇偶（≥2 票）落在闭合块内 → fish-inside（沉船非闭合：cross/touch）；
      2) 相机：最近硬三角 <0.2m → cam-near/cam-surface；连续帧穿越 → cam-cross；奇偶在内 → cam-inside；低于真实沙面 <0.2m → cam-terrain*；
      3) 相机→玩家中心视线：硬三角首个交点或沙脊 < 距离-0.08m → occl；
  · 输出命中清单（区/对象/阶段/位置/类型）+ 逐点记录 + 统计 → shots2/c6_mesh_report.{md,json}。

用法：
  python3 tools/c6_mesh.py                         # 全量：桌面+手机 5 区×8 点 × 6s × 阶段 0/10/20（约 40~60 分钟）
  python3 tools/c6_mesh.py --per-zone 2 --hold 3000
  python3 tools/c6_mesh.py --quick                 # 快速自检：每区 1 点 × 1.2s × 阶段 0/10/20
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
JS = open(os.path.join(HERE, "c6_mesh_js.js"), encoding="utf-8").read()


def serve(root):
    class H(http.server.SimpleHTTPRequestHandler):
        def log_message(self, *a):
            pass

    class Q(socketserver.ThreadingTCPServer):
        allow_reuse_address = True

    srv = Q(("127.0.0.1", 0), functools.partial(H, directory=root))
    threading.Thread(target=srv.serve_forever, daemon=True).start()
    return srv, srv.server_address[1]


async def wait_boot(b, timeout=90):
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
        await asyncio.sleep(0.5)
        await b.ev("window.__c6cfg = " + json.dumps(cfg))
        t0 = time.time()
        res = await b.ev(JS)
        el = round(time.time() - t0, 1)
        errs = list(b.errs) + list(b.console_errors)
        if not isinstance(res, dict):
            res = {"err": str(res)[:400]}
        return {"boot": boot, "res": res, "elapsed": el, "errors": errs[:6]}
    finally:
        await b.close()


def summarize(nm, x):
    rr = x.get("res") or {}
    h = rr.get("hits") or {}
    me = rr.get("mesh") or {}
    pts = rr.get("points") or []
    return {
        "platform": nm, "boot": x.get("boot"), "elapsed_s": x.get("elapsed"),
        "mesh": {"objects": me.get("objects"), "tris": me.get("tris"), "byKind": me.get("byKind"), "trisByKind": me.get("trisByKind")},
        "skipped": rr.get("skipped"), "cfg": rr.get("cfg"),
        "points": len(pts), "navOk": sum(1 for p in pts if p.get("navOk")), "pointsByStageZone": rr.get("pointsByStageZone"),
        "frames": rr.get("frames"), "sampleChecks": rr.get("sampleChecks"),
        "hits": {"total": h.get("total"), "byType": h.get("byType"), "byKind": h.get("byKind"), "byZone": h.get("byZone"), "byStage": h.get("byStage")},
        "hitEvents": (h.get("events") or [])[:60],
        "minima": rr.get("minima"), "fpsBefore": rr.get("fpsBefore"), "fpsAfter": rr.get("fpsAfter"),
        "errors": (rr.get("errors") or []) + (x.get("errors") or []),
    }


def write_report(results, args, out_json, out_md):
    os.makedirs(OUT_DIR, exist_ok=True)
    json.dump({"when": time.strftime("%Y-%m-%d %H:%M:%S"), "args": vars(args), "results": results}, open(out_json, "w"), ensure_ascii=False, indent=1)
    L = ["# c6 真实渲染网格实游报告（WORLD-011）", "",
         f"- 时间：{time.strftime('%Y-%m-%d %H:%M:%S')}；参数：perZone={args.per_zone} holdMs={args.hold} stages={args.stages}", ""]
    for r in results:
        if not r:
            continue
        h = r["hits"]
        L.append(f"## {r['platform']}  ")
        L.append(f"- 硬网格：{r['mesh']['objects']} 块 / {r['mesh']['tris']} 三角（{r['mesh']['byKind']}）；三角 {r['mesh']['trisByKind']}")
        L.append(f"- 实游：{r['points']} 点（到点 {r['navOk']}） 阶段/区 {r['pointsByStageZone']}；{r['frames']} 帧 / {r['sampleChecks']} 点检；耗时 {r['elapsed_s']}s")
        L.append(f"- 命中：**{h['total']}**（byType {h['byType']}；byKind {h['byKind']}；byZone {h['byZone']}；byStage {h['byStage']}）")
        L.append(f"- 最小间隙：{r['minima']}；errors={r['errors'][:3]}")
        for e in r["hitEvents"][:24]:
            L.append(f"  - `{e.get('type')}` {e.get('obj')} zone={e.get('zone')} stage={e.get('stage')} pt={e.get('pt')} pos={e.get('pos')} dmin={e.get('dmin')} extra={e.get('extra')}")
        L.append("")
    open(out_md, "w").write("\n".join(L))


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--per-zone", type=int, default=8)
    ap.add_argument("--hold", type=int, default=6000)
    ap.add_argument("--stages", default="0,10,20")
    ap.add_argument("--desktop-only", action="store_true")
    ap.add_argument("--mobile-only", action="store_true")
    ap.add_argument("--quick", action="store_true", help="每区 1 点 × 1.2s × 0/10/20（快速自检）")
    a = ap.parse_args()
    if a.quick:
        a.per_zone, a.hold = 1, 1200
    stages = [int(x) for x in a.stages.split(",") if x.strip() != ""]
    srv, port = serve(ROOT)
    base = f"http://127.0.0.1:{port}/index.html"
    results = []
    try:
        if not a.mobile_only:
            cfg = {"perZone": a.per_zone, "holdMs": a.hold, "stages": stages, "navTimeout": 40000, "seed": 20261223, "doFps": True, "parity": True, "label": "c6-desktop"}
            x = asyncio.run(run_one(base, 1280, 800, "high", cfg, "c6-mesh-d"))
            results.append(summarize("desktop", x))
            print("desktop:", results[-1]["hits"]["total"], "hits", results[-1]["points"], "pts", results[-1]["elapsed_s"], "s")
        if not a.desktop_only:
            cfg = {"perZone": a.per_zone, "holdMs": a.hold, "stages": stages, "navTimeout": 40000, "seed": 7, "doFps": True, "parity": True, "label": "c6-mobile"}
            x = asyncio.run(run_one(base, 390, 844, "medium", cfg, "c6-mesh-m"))
            results.append(summarize("mobile", x))
            print("mobile:", results[-1]["hits"]["total"], "hits", results[-1]["points"], "pts", results[-1]["elapsed_s"], "s")
    finally:
        srv.shutdown()
    out_json = os.path.join(OUT_DIR, "c6_mesh_report.json")
    out_md = os.path.join(OUT_DIR, "c6_mesh_report.md")
    write_report(results, a, out_json, out_md)
    print("wrote", out_md)


if __name__ == "__main__":
    main()
