#!/usr/bin/env python3
"""ui2_shots.py —— v5.9 高级感 UI 实拍：开始页（封面）+ 游戏内 HUD，桌面 1280×800 / 手机 390×844，?q=high。

用法：python3 tools/ui2_shots.py [--base http://127.0.0.1:8765/index.html] [--out shots2]
输出：<out>/ui2_start_desktop.png、ui2_start_mobile.png、ui2_hud_desktop.png、ui2_hud_mobile.png
      并打印每张的零报错与关键 rect（开始页各块 / HUD 是否重叠）。
"""
import argparse
import asyncio
import json
import os
import sys
import threading
import time

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
sys.path.insert(0, os.path.join(ROOT, "tests"))
sys.path.insert(0, os.path.join(ROOT, "tools"))

from probes import HUD_JS, _errs, _wait_boot  # noqa: E402
from f1_regression import Browser  # noqa: E402

SHOT_VIEWS = [("desktop", 1280, 800), ("mobile", 390, 844)]

SUMMARY_JS = r"""(() => {
  const R = (id) => { const e = document.getElementById(id); if (!e) return null; const r = e.getBoundingClientRect(); return {x:+r.x.toFixed(1),y:+r.y.toFixed(1),w:+r.width.toFixed(1),h:+r.height.toFixed(1)}; };
  const btn = document.getElementById('btn-start');
  const en = document.querySelector('#start .ct-en');
  return JSON.stringify({ scrollW: document.documentElement.scrollWidth, vw: innerWidth, vh: innerHeight,
    btn: R('btn-start'), btnText: btn ? btn.textContent.replace(/\s+/g, ' ').trim() : null, btnDisabled: btn ? btn.disabled : null,
    en: en ? { w: +en.getBoundingClientRect().width.toFixed(1), font: getComputedStyle(en).fontFamily, size: getComputedStyle(en).fontSize,
               clip: getComputedStyle(en.querySelector('.ct-w1')).webkitBackgroundClip || getComputedStyle(en.querySelector('.ct-w1')).backgroundClip } : null,
    startBg: (() => { const cs = getComputedStyle(document.getElementById('start')); return { backdrop: cs.backdropFilter || cs.webkitBackdropFilter, bgColor: cs.backgroundColor }; })() });
})()"""


async def shoot(tag, w, h, base, out_dir):
    b = Browser(w, h, f"ui2-shot-{tag}")
    res = {"tag": tag, "view": [w, h], "errors": []}
    await b.start()
    try:
        await b.goto(base + "?q=high")
        res["boot"] = await _wait_boot(b)
        await asyncio.sleep(3.0)                      # 等开始页入场动画（≤1.4s）收尾 + 水面/光柱稳定
        res["start"] = await b.ev(SUMMARY_JS)
        await b.shot(os.path.join(out_dir, f"ui2_start_{tag}.png"))
        await b.ev("window.__evo.startGame()")
        await asyncio.sleep(1.5)                      # HUD 入场动画收尾；手机 hint 2.6s 内仍可见
        res["hud"] = await b.ev(HUD_JS)               # 只读几何（不改画面）
        await b.shot(os.path.join(out_dir, f"ui2_hud_{tag}.png"))
        res["errors"] = _errs(b)
    finally:
        await b.close()
    return res


async def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--base", default=None)
    ap.add_argument("--out", default=os.path.join(ROOT, "shots2"))
    a = ap.parse_args()
    base = a.base
    srv = None
    if not base:
        import http.server
        import socketserver

        class Q(http.server.SimpleHTTPRequestHandler):
            def __init__(self, *args, **kw):
                super().__init__(*args, directory=ROOT, **kw)

            def log_message(self, *args):
                pass

        srv = socketserver.ThreadingTCPServer(("127.0.0.1", 0), Q)
        srv.daemon_threads = True
        threading.Thread(target=srv.serve_forever, daemon=True).start()
        base = f"http://127.0.0.1:{srv.server_address[1]}/index.html"
    os.makedirs(a.out, exist_ok=True)
    t0 = time.time()
    out = []
    for tag, w, h in SHOT_VIEWS:
        r = await shoot(tag, w, h, base, a.out)
        out.append(r)
        st = r.get("start") or {}
        hd = r.get("hud") or {}
        print(f"[{tag} {w}x{h}] boot={r.get('boot')} errors={r.get('errors')}")
        print(f"   start: btn={st.get('btn')} text={st.get('btnText')!r} disabled={st.get('btnDisabled')} en={st.get('en')} scrollW={st.get('scrollW')}/{st.get('vw')}")
        print(f"   hud: tlB={hd.get('tlB')} overlaps={hd.get('overlaps')} outOfView={hd.get('outOfView')} scrollW={hd.get('scrollW')}")
    print("saved in", a.out, f"({round(time.time() - t0, 1)}s)")
    open(os.path.join(a.out, "ui2_shots.json"), "w").write(json.dumps(out, ensure_ascii=False, indent=1))
    if srv:
        srv.shutdown()


if __name__ == "__main__":
    asyncio.run(main())
