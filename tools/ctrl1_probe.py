#!/usr/bin/env python3
"""ctrl1_probe.py —— 大形/巨型鱼方向操控量化探针（真实页面 + 真实键盘/pointer 事件 + GPU headless Chrome）

用法（仓库根目录）:
  python3 tools/ctrl1_probe.py --tag before
  python3 tools/ctrl1_probe.py --tag after --mobile
输出:
  shots2/ctrl1_probe_<tag>.json   原始数据（stage 0/8/14/20/26 + 手机六键）
  shots2/ctrl1_probe_<tag>.md     基线/优化数据表
测什么（每阶段，空水域 y≈26 无石无鱼 + 贴近最大礁石）:
  turnOnly  按住 ↺ 180° 时间 / 角速度 / 位移（原地可转）
  fwTurn    前进+↺ 180° 时间 / 路径圆半径 / 运动学半径 (v/ω) / ÷体长
  coast     加速到 90% 时间 / 松手降到 20% 时间 / 0.8s 速度比 / 滑行距离 / 松手后朝向漂移
  brake     全速按 ▼ 降到 15% 时间
  rock      最大礁石旁：只按↺ / 前进+↺ / 先顶石再前进+↺ 的转角、净空变化、是否脱困
  camera    baseDist / 取景占比 / 顶边 / 屏内 / 跟随 180° 追上时间
  sanity    w/s/q/e/转向+上浮/dash/stealth/lock 响应
  mobile    六键 pointer 长按：↺ 180° 时间、▲+↺、升/降/▼、松开一键不影响另一键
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
sys.path.insert(0, os.path.join(ROOT, "tests"))
from f1_regression import Browser  # noqa: E402


def serve(root):
    class H(http.server.SimpleHTTPRequestHandler):
        def log_message(self, *a):
            pass
    handler = functools.partial(H, directory=root)

    class Q(socketserver.ThreadingTCPServer):
        allow_reuse_address = True
    srv = Q(("127.0.0.1", 0), handler)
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


async def run_session(base, js, cfg, tag, w, h, q):
    b = Browser(w, h, "ctrl1-" + tag)
    await b.start()
    try:
        await b.goto(base + "?q=" + q)
        boot = await wait_boot(b)
        await asyncio.sleep(1.0)
        await b.ev("window.__ctrl1Cfg = " + json.dumps(cfg))
        t0 = time.time()
        res = await b.ev(js)
        el = round(time.time() - t0, 1)
        if not isinstance(res, dict):
            res = {"__err": str(res)[:500]}
        errs = list(b.errs) + list(b.console_errors)
        try:
            pe = await b.ev("JSON.stringify(window.__errs||[])")
            if isinstance(pe, str):
                pe = json.loads(pe)
            errs += list(pe or [])
        except Exception:
            pass
        return {"boot": boot, "elapsed": el, "res": res, "errors": errs[:12]}
    finally:
        try:
            await b.close()
        except Exception:
            pass


def fmt(v):
    if v is None:
        return "—"
    if isinstance(v, float):
        return f"{v:.2f}".rstrip("0").rstrip(".")
    return str(v)


def md_table(data):
    L = []
    L.append("| stage | kind | len(m) | 只按↺ 180°(s) | ↺ ω(rad/s) | 原地位移(m) | w+↺ 180°(s) | 路径R/L | 运动学R/L | 松手→20%(s) | 0.8s速度比 | 滑行距离(m) | 靠石: 贴石切向转离 ΔgapMax/yaw | 靠石: 顶石后 w+↺ ΔgapMax/yaw | 相机 dist | 占屏高 | 顶边 | 跟随180°(s) |")
    L.append("|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|")
    for s in data:
        to = s.get("turnOnly") or {}
        ft = s.get("fwTurn") or {}
        co = s.get("coast") or {}
        rk = s.get("rock") or {}
        d = rk.get("D_pushThenTurn") or {}
        tg = rk.get("C_tangentTurnAway") or {}
        bb = rk.get("B_fwTurn") or {}
        cam = s.get("camera") or {}
        def gx(o):
            if not o:
                return "—"
            return "{}/{}".format(fmt(o.get("gapMax")), fmt(o.get("yawCum")))
        L.append("| {} | {} | {} | {} | {} | {} | {} | {} | {} | {} | {} | {} | {} | {} | {} | {} | {} | {} |".format(
            s.get("stage"), s.get("kind"), fmt(s.get("len")), fmt(to.get("t180")), fmt(to.get("wMed")), fmt(to.get("disp")),
            fmt(ft.get("t180")), fmt(ft.get("pathROverL")), fmt(ft.get("kinROverL")), fmt(co.get("tTo20pct")), fmt(co.get("vFracAt08")), fmt(co.get("distTo20")),
            gx(tg), gx(d),
            fmt(cam.get("dist")), fmt(cam.get("frac")), fmt(cam.get("top")), fmt(cam.get("follow180_t"))))
    return "\n".join(L)


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--tag", default="before")
    ap.add_argument("--stages", default="0,8,14,20,26")
    ap.add_argument("--mobile", action="store_true")
    ap.add_argument("--mobile-stages", default="0,20")
    ap.add_argument("--only", default=None, help="传给探针 JS 的 cfg.only（如 camera：只测相机）")
    ap.add_argument("--desktop", action="store_true", help="跑桌面阶段（默认跑；--mobile-only 时跳过）")
    ap.add_argument("--mobile-only", action="store_true")
    ap.add_argument("--out", default=None)
    a = ap.parse_args()
    out = a.out or os.path.join(ROOT, "shots2", "ctrl1_probe_%s.json" % a.tag)
    js = open(os.path.join(HERE, "ctrl1_probe_js.js"), encoding="utf-8").read()
    srv, port = serve(ROOT)
    base = "http://127.0.0.1:%d/index.html" % port
    stages = [int(x) for x in a.stages.split(",") if x.strip() != ""]
    mstages = [int(x) for x in a.mobile_stages.split(",") if x.strip() != ""]
    alive = os.path.exists(out)
    data = json.load(open(out, encoding="utf-8")) if alive else {"tag": a.tag, "stages": [], "mobile": None, "sessions": []}
    data["tag"] = a.tag
    data.setdefault("stages", [])
    data.setdefault("sessions", [])
    data["sessions"] = [s for s in data["sessions"] if not ((a.mobile_only and s.get("kind") == "mobile") or ((not a.mobile_only) and s.get("kind") == "desktop"))]
    try:
        if not a.mobile_only:
            cfg = {"stages": stages, "mobile": False}
            if a.only:
                cfg["only"] = a.only
            print("desktop session start (stages=%s)..." % stages, flush=True)
            r = asyncio.run(run_session(base, js, cfg, a.tag + "-d", 1280, 800, "high"))
            print("desktop session done in %ss boot=%s errors=%s" % (r.get("elapsed"), r.get("boot"), r.get("errors")), flush=True)
            res = r["res"]
            data["stages"] = res.get("stages") or []
            data["sessions"].append({"kind": "desktop", "boot": r.get("boot"), "elapsed": r.get("elapsed"), "errors": r.get("errors"), "res_err": res.get("__err")})
            if res.get("__err"):
                print("DESKTOP ERR:", res.get("__err"), flush=True)
            if res.get("errors"):
                data["sessions"][-1]["page_errors"] = res.get("errors")
        if a.mobile or a.mobile_only:
            cfg = {"stages": [], "mobile": True, "mobileStages": mstages}
            print("mobile session start (stages=%s)..." % mstages, flush=True)
            r = asyncio.run(run_session(base, js, cfg, a.tag + "-m", 390, 844, "medium"))
            print("mobile session done in %ss boot=%s errors=%s" % (r.get("elapsed"), r.get("boot"), r.get("errors")), flush=True)
            res = r["res"]
            data["mobile"] = res.get("mobile")
            data["sessions"].append({"kind": "mobile", "boot": r.get("boot"), "elapsed": r.get("elapsed"), "errors": r.get("errors"), "res_err": res.get("__err")})
            if res.get("__err"):
                print("MOBILE ERR:", res.get("__err"), flush=True)
    finally:
        srv.shutdown()
    os.makedirs(os.path.dirname(out), exist_ok=True)
    json.dump(data, open(out, "w", encoding="utf-8"), ensure_ascii=False, indent=1)
    md = "# ctrl1 probe (%s)\n\n" % a.tag + md_table(data["stages"])
    if data.get("mobile"):
        md += "\n\n## mobile\n\n```json\n" + json.dumps(data["mobile"], ensure_ascii=False, indent=1) + "\n```"
    open(out[:-5] + ".md", "w", encoding="utf-8").write(md + "\n")
    print(md)
    print("saved:", out, flush=True)


if __name__ == "__main__":
    main()
