#!/usr/bin/env python3
"""stk1_gap.py —— 邻石缝探针（WORLD-014）：相邻石头对之间「能不能过 / 会不会卡 / 穿不穿石」。

口径（与 tools/stk1_gap_js.js 一致）：
  · 相邻石头对：zones 视觉块里的石头类（活石 reef_rock_* / glb 礁石 rock_a,rock_b / flora 中石），
    圆心距 < refR_i + refR_j + 2.5m（refR = 世界顶点最大水平半径×1.03，与构建版本无关）；桌面 95 块 → 42 对；
  · 每对 × 阶段 0 / 14：取玩家巡航高度 y 与竖直带 [y−H/2, y+H/2]，
    视觉缝宽 g = 两块世界顶点在带内的最小水平间距；玩家直径 D = 2×0.30L = 0.6L（新碰撞横向半宽）；
    真窄 = g < 0.9D；应可过 = g ≥ 1.15D（中间灰区）；
  · 把鱼放到带内最近顶点对中点 m（缝中间），朝 ±缝法向按住前进 3s（window.__c5Sweep，与 updatePlayer 同一套：
    椭球/胶囊圆链 0.30L + 鼻尾 0.12L + 多层轮廓圆柱 + 子步 + 迭代 + wedge escape）；
    穿缝 = 沿前进方向越过 m 线 ≥0.5L 且横向在 ±(g/2+0.15L) 内；
    卡死 = 任意 ≥0.4s 窗口位移 <0.5m；trapped = 没穿过去且从终点沿来路后退 0.8s 也退不出来；
    穿刺 = 真实视觉鱼体（parts.W/len 椭圆圆链）对该两块 16 带视觉剖面穿透 >0.05m；
  · clutter：缝口/出口被第三方碰撞体占住（如 c6 远景剪影大圆柱 / 缝里长着别的珊瑚）→ 单列，不参与判定。

用法：python3 tools/stk1_gap.py                  # 桌面 + 手机，写 shots2/stk1_gap.md/.json
      python3 tools/stk1_gap.py --root <dir>     # 对另一份工作树（如修复前的 checkout）跑同一探针
      python3 tools/stk1_gap.py --corals         # 把硬珊瑚也纳入（672 对，仅参考）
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
ROOT0 = os.path.dirname(HERE)
sys.path.insert(0, HERE)
from f1_regression import Browser  # noqa: E402

OUT_DIR = os.path.join(ROOT0, "shots2")


class H(http.server.SimpleHTTPRequestHandler):
    def log_message(self, *a):
        pass


class Q(socketserver.ThreadingTCPServer):
    allow_reuse_address = True


def serve(root):
    srv = Q(("127.0.0.1", 0), functools.partial(H, directory=root))
    threading.Thread(target=srv.serve_forever, daemon=True).start()
    return srv, srv.server_address[1]


async def wait_boot(b, timeout=90):
    t = 0.0
    while t < timeout:
        ok = await b.ev("!!(window.__evo && window.__zones && (window.__glbReady + window.__glbFailed) >= (window.__glbTotal || 38) "
                        "&& window.__envGlb && (window.__envGlb.ready + window.__envGlb.failed) >= (window.__envGlb.total || 11))")
        if ok is True:
            return True
        await asyncio.sleep(0.25)
        t += 0.25
    return False


async def run_one(base, w, h, q, cfg, tag, js):
    b = Browser(w, h, tag)
    await b.start()
    try:
        await b.goto(base + "?q=" + q)
        boot = await wait_boot(b)
        await asyncio.sleep(0.6)
        await b.ev("window.__stk1cfg = " + json.dumps(cfg))
        t0 = time.time()
        res = await b.ev(js)
        el = round(time.time() - t0, 1)
        errs = list(b.errs) + list(b.console_errors)
        if not isinstance(res, dict):
            res = {"err": str(res)[:400]}
        return {"boot": boot, "res": res, "elapsed": el, "errors": errs[:6]}
    finally:
        await b.close()


def rowsum(s):
    return ("pass {pass} / fakeBlocked {fakeBlocked} / trueNarrow {trueNarrow} / gray {grayBlocked} / clutter {clutter} / "
            "stuck {stuck}（pass 途中卡窗 {stuckFake}、真窄 {stuckNarrow}） / trapped {trapped} / 穿刺 {penetrate}（max {penMax}m） / wedge {wedge}").format(**s)


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--root", default=ROOT0)
    ap.add_argument("--no-mobile", action="store_true")
    ap.add_argument("--corals", action="store_true")
    ap.add_argument("--out", default=os.path.join(OUT_DIR, "stk1_gap.md"))
    ap.add_argument("--tag", default="")
    a = ap.parse_args()
    os.makedirs(OUT_DIR, exist_ok=True)
    js = open(os.path.join(HERE, "stk1_gap_js.js"), encoding="utf-8").read()
    srv, port = serve(a.root)
    base = f"http://127.0.0.1:{port}/index.html"
    cfg = {"stages": [0, 14], "summary": True}
    if a.corals:
        cfg["corals"] = True
    t0 = time.time()
    d = asyncio.run(run_one(base, 1280, 800, "high", cfg, "stk1-gap-d", js))
    print("desktop boot", d["boot"], "elapsed", d["elapsed"], "errors", d["errors"])
    m = None
    if not a.no_mobile:
        m = asyncio.run(run_one(base, 390, 844, "medium", cfg, "stk1-gap-m", js))
        print("mobile boot", m["boot"], "elapsed", m["elapsed"], "errors", m["errors"])
    L = ["# stk1 邻石缝探针（WORLD-014）—— 两块石头之间：能过 / 会卡 / 穿石", ""]
    L.append("- 生成：python3 tools/stk1_gap.py（%s）%s" % (time.strftime("%Y-%m-%d %H:%M:%S"), (" [root=%s]" % a.root) if a.root != ROOT0 else ""))
    L.append("- 口径：相邻石对（活石/glb 礁石/flora 中石；圆心距 < refR_i+refR_j+2.5m）；每对 × 阶段 0/14：把鱼放到带内最近顶点对中点，"
             "朝 ±缝法向按住前进 3s（与 updatePlayer 同一套：椭球/胶囊圆链 0.30L + 鼻尾 0.12L + 多层轮廓圆柱 + 子步 + 迭代 + wedge escape）；"
             "视觉缝宽 g = 两块世界顶点在玩家竖直带内的最小水平间距，玩家直径 D = 0.6L；真窄 g<0.9D、应可过 g≥1.15D；"
             "穿缝 = 越过缝线 ≥0.5L 且横向在 ±(g/2+0.15L)；卡死 = 任意 ≥0.4s 窗口位移 <0.5m；trapped = 既没穿过、从终点沿来路后退 0.8s 也退不出来；"
             "穿刺 = 真实视觉鱼体对两块 16 带视觉剖面穿透 >0.05m；clutter = 缝口/出口被第三方碰撞体占住（不参与判定）。")
    L.append("")
    for nm, x in (("桌面 1280×800 ?q=high", d), ("手机 390×844 ?q=medium", m)):
        if x is None:
            continue
        rr = x["res"] or {}
        sm = rr.get("summary") or {}
        L.append("## %s" % nm)
        L.append("")
        L.append("- boot=%s；耗时 %ss（探针 %sms）；错误：%s" % (x["boot"], x["elapsed"], rr.get("ms"), x["errors"] or "无"))
        L.append("- 石头块 %s / 相邻石对 %s%s" % ((rr.get("meta") or {}).get("visual"), (rr.get("meta") or {}).get("pairsAll"), "（含硬珊瑚）" if a.corals else ""))
        for stg in (sm.get("stages") or []):
            s = (sm.get("byStage") or {}).get(str(stg)) or {}
            L.append("- 阶段 %s：%s" % (stg, rowsum(s)))
        L.append("")
    L.append("- 总耗时：%ss" % round(time.time() - t0, 1))
    with open(a.out, "w", encoding="utf-8") as f:
        f.write("\n".join(L) + "\n")
    json.dump({"desktop": d, "mobile": m}, open(os.path.splitext(a.out)[0] + ".json", "w", encoding="utf-8"), ensure_ascii=False, indent=1)
    print("saved", a.out)
    ok = True
    for nm, x in (("desktop", d), ("mobile", m)):
        if x is None:
            continue
        rr = x["res"] or {}
        for stg, s in ((rr.get("summary") or {}).get("byStage") or {}).items():
            print(nm, "stage", stg, rowsum(s))
            if not x["boot"] or x["errors"] or s.get("fakeBlocked", 1) or s.get("trapped", 1) or s.get("penetrate", 1) or s.get("stuckFake", 1):
                ok = False
    return 0 if ok else 1


if __name__ == "__main__":
    sys.exit(main())
