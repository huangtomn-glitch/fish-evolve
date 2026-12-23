#!/usr/bin/env python3
"""st1 实拍：开始页底部的游玩人次一行（桌面 1280×800 + 手机 390×844）。

  python3 tools/st1_shots.py                              # 自起静态服务 + mock 排行榜/人次 API
  python3 tools/st1_shots.py --base http://127.0.0.1:8961 # 复用已启动的静态服务
输出 shots2/st1_start_{desktop,mobile}.png（gitignore）；shots2/st1_report.json（文案 / rect / 视口 / 滚动宽 / 重叠 / 错误）。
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

JS_FLOW = r"""(async () => {
  const $ = (id) => document.getElementById(id), sleep = (ms) => new Promise(r => setTimeout(r, ms));
  const ov = (a, b) => { const x = Math.min(a.right, b.right) - Math.max(a.left, b.left), y = Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top);
    return (x > 1 && y > 1) ? [+x.toFixed(1), +y.toFixed(1)] : null; };
  const card = $('name-card');
  const cardShown = !card.classList.contains('hidden');
  if (cardShown) {
    $('name-input').value = '__NAME__'; $('name-input').dispatchEvent(new Event('input', { bubbles: true }));
    $('btn-name-ok').click(); await sleep(800);
  }
  const cp = $('cover-plays'), r = cp.getBoundingClientRect();
  const ver = document.querySelector('.cover-ver');
  return JSON.stringify({ cardShown, cardHidden: card.classList.contains('hidden'), text: cp.textContent,
    hidden: cp.classList.contains('hidden'), display: getComputedStyle(cp).display,
    rect: [Math.round(r.x), Math.round(r.y), Math.round(r.width), Math.round(r.height)],
    inView: r.x >= -0.5 && r.y >= -0.5 && r.right <= innerWidth + 0.5 && r.bottom <= innerHeight + 0.5,
    overlapCta: ov(r, document.querySelector('.cover-cta').getBoundingClientRect()),
    overlapTips: ov(r, document.querySelector('.cover-tips').getBoundingClientRect()),
    overlapVer: getComputedStyle(ver).display === 'none' ? null : ov(r, ver.getBoundingClientRect()),
    scrollW: document.documentElement.scrollWidth, vw: innerWidth, vh: innerHeight,
    plays: window.__evo.lb.plays(), errs: window.__errs || [] });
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
    b = Browser(w, h, f"st1-shots-{dev}")
    await b.start()
    rec = {"device": dev, "view": [w, h]}
    try:
        await b.goto(f"{base}?q=high&lb={mock.url.replace(':', '%3A').replace('/', '%2F')}")
        rec["boot"] = await b.ev(JS_WAIT_BOOT)
        await asyncio.sleep(0.9)
        rec["flow"] = await b.ev(JS_FLOW.replace("__NAME__", NAME))
        await asyncio.sleep(0.35)
        rec["shot"] = os.path.join(SHOTS, f"st1_start_{dev}.png")
        await b.shot(rec["shot"])
        rec["errors"] = {"cdp": b.errs, "console": [e for e in b.console_errors if not any(s in e for s in ("Failed to load resource",))]}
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
        fl = rec["flow"] if isinstance(rec["flow"], dict) else {}
        print(f"[{dev}] text={fl.get('text')!r} rect={fl.get('rect')} inView={fl.get('inView')} "
              f"scrollW={fl.get('scrollW')}/{fl.get('vw')} overlaps={fl.get('overlapCta')},{fl.get('overlapTips')},{fl.get('overlapVer')} "
              f"shot={rec['shot']} errors={rec['errors']}", flush=True)
    if srv:
        srv.shutdown()
    json.dump(report, open(os.path.join(SHOTS, "st1_report.json"), "w"), ensure_ascii=False, indent=1)
    return 0


if __name__ == "__main__":
    ap = argparse.ArgumentParser()
    ap.add_argument("--base", default="")
    a = ap.parse_args()
    sys.exit(asyncio.run(main_async(a)))
