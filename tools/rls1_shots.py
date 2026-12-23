#!/usr/bin/env python3
"""rls1 实拍：开始页 / 游戏内 / 结算面板 / 排行榜（桌面 1280×800 + 手机 390×844）。

  python3 tools/rls1_shots.py                # 自起静态服务 + mock API，输出 shots2/rls1_{start,play,over,board}_{desktop,mobile}.png
  python3 tools/rls1_shots.py --base http://127.0.0.1:8961   # 复用已启动的静态服务
输出 shots2/rls1_shots.json（无 #btn-lb / 无 #zone-lock / 5 区全开 / 入口可开 / console 错误）。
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

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
sys.path.insert(0, os.path.join(ROOT, "tools"))
sys.path.insert(0, os.path.join(ROOT, "tests"))
from f1_regression import Browser  # noqa: E402
from lb_mock import LbMock  # noqa: E402

SHOTS = os.path.join(ROOT, "shots2")
NAME = "深海旅人#2026"

JS_WAIT_BOOT = ("(async () => { const t0 = performance.now(); while (performance.now() - t0 < 60000) {"
                " if (window.__evo && window.__zones && (window.__glbReady + window.__glbFailed) >= 34) return true;"
                " await new Promise(r => setTimeout(r, 200)); } return false; })()")

JS_START = r"""(async () => {
  const $ = (id) => document.getElementById(id), sleep = (ms) => new Promise(r => setTimeout(r, ms));
  if (!$('name-card').classList.contains('hidden')) {
    $('name-input').value = '__NAME__'; $('name-input').dispatchEvent(new Event('input', { bubbles: true }));
    $('btn-name-ok').click(); await sleep(200);
  }
  await sleep(300);
  return JSON.stringify({ cardHidden: $('name-card').classList.contains('hidden'), startVisible: !$('start').classList.contains('hidden'),
    startLb: !!$('btn-lb-start'), inGameLb: !!$('btn-lb'), zones: window.__evo.zoneState().map(z => ({ n: z.name, need: z.need, u: z.unlocked })) });
})()"""

JS_PLAY = r"""(async () => {
  const $ = (id) => document.getElementById(id), E = window.__evo, sleep = (ms) => new Promise(r => setTimeout(r, ms));
  $('btn-start').click(); await sleep(3300);
  return JSON.stringify({ started: E.game.started, inGameLb: !!$('btn-lb'), lbCount: document.querySelectorAll('#btn-lb').length,
    zoneLockShow: $('zone-lock').classList.contains('show'), zoneLockText: $('zone-lock').textContent,
    hudHasLock: (document.getElementById('hud').textContent || '').indexOf('🔒') >= 0, cur: $('zone-cur').textContent,
    zones: E.zoneState().map(z => ({ n: z.name, need: z.need, u: z.unlocked })) });
})()"""

JS_OVER = r"""(async () => {
  const $ = (id) => document.getElementById(id), E = window.__evo, sleep = (ms) => new Promise(r => setTimeout(r, ms));
  E.player.eaten = 12; E.player.bestCombo = 5; E.evolve(); E.evolve(); await sleep(320);
  E.player.score = 4321; await sleep(160);
  E.showOver(); await sleep(900);
  return JSON.stringify({ overVisible: !$('over').classList.contains('hidden'), overLb: !!$('btn-lb-over'),
    inGameLb: !!$('btn-lb'), score: $('o-score').textContent, rank: $('o-rank').textContent });
})()"""

JS_BOARD = r"""(async () => {
  const $ = (id) => document.getElementById(id), sleep = (ms) => new Promise(r => setTimeout(r, ms));
  $('btn-lb-over').click(); await sleep(800);
  const rows = [...document.querySelectorAll('#lb-body tr')];
  return JSON.stringify({ visible: !$('lb').classList.contains('hidden'), rows: rows.length, status: $('lb-status').textContent });
})()"""


class Quiet(http.server.SimpleHTTPRequestHandler):
    def log_message(self, *a):
        pass


def start_static():
    h = functools.partial(Quiet, directory=ROOT)
    srv = socketserver.ThreadingTCPServer(("127.0.0.1", 0), h)
    srv.daemon_threads = True
    threading.Thread(target=srv.serve_forever, daemon=True).start()
    return srv, srv.server_address[1]


async def run_device(mock, base, w, h, dev):
    b = Browser(w, h, f"rls1-shots-{dev}")
    await b.start()
    rec = {"device": dev, "view": [w, h], "shots": []}
    try:
        url = base + "?q=high&lb=" + mock.url.replace(":", "%3A").replace("/", "%2F")
        await b.goto(url)
        rec["boot"] = await b.ev(JS_WAIT_BOOT)
        await asyncio.sleep(0.9)
        rec["start"] = await b.ev(JS_START.replace("__NAME__", NAME))
        p = os.path.join(SHOTS, f"rls1_start_{dev}.png"); await b.shot(p); rec["shots"].append(os.path.basename(p))
        rec["play"] = await b.ev(JS_PLAY)
        p = os.path.join(SHOTS, f"rls1_play_{dev}.png"); await b.shot(p); rec["shots"].append(os.path.basename(p))
        rec["over"] = await b.ev(JS_OVER)
        p = os.path.join(SHOTS, f"rls1_over_{dev}.png"); await b.shot(p); rec["shots"].append(os.path.basename(p))
        rec["board"] = await b.ev(JS_BOARD)
        p = os.path.join(SHOTS, f"rls1_board_{dev}.png"); await b.shot(p); rec["shots"].append(os.path.basename(p))
        rec["errors"] = {"cdp": b.errs, "console": [e for e in b.console_errors if "Failed to load resource" not in e]}
    finally:
        await b.close()
    return rec


async def main_async(args):
    os.makedirs(SHOTS, exist_ok=True)
    srv = None
    if args.base:
        base = args.base.rstrip("/") + "/index.html"
    else:
        srv, port = start_static()
        base = f"http://127.0.0.1:{port}/index.html"
    report = {"when": time.strftime("%Y-%m-%d %H:%M:%S"), "base": base, "devices": []}
    for dev, w, h in (("desktop", 1280, 800), ("mobile", 390, 844)):
        mock = LbMock(seed=True)
        mock.start()
        try:
            rec = await run_device(mock, base, w, h, dev)
        finally:
            mock.stop()
        report["devices"].append(rec)
        print(f"[{dev}] startLb={rec['start'].get('startLb')} inGameLb={rec['play'].get('inGameLb')} "
              f"zoneLockShow={rec['play'].get('zoneLockShow')} zones={[(z['n'], z['need'], z['u']) for z in rec['play'].get('zones', [])]} "
              f"overLb={rec['over'].get('overLb')} boardRows={rec['board'].get('rows')} errors={rec['errors']}", flush=True)
    if srv:
        srv.shutdown()
    json.dump(report, open(os.path.join(SHOTS, "rls1_shots.json"), "w"), ensure_ascii=False, indent=1)
    return 0


if __name__ == "__main__":
    ap = argparse.ArgumentParser()
    ap.add_argument("--base", default="")
    a = ap.parse_args()
    sys.exit(asyncio.run(main_async(a)))
