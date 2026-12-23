#!/usr/bin/env python3
"""GP-2 实拍 + 自检：每日任务 HUD（桌面）/ 成就面板（手机），顺带记录 rect / 重叠 / 报错。

  python3 tools/gp2_shots.py                 # 自起静态服务，输出 shots2/gp2_desktop_tasks.png、shots2/gp2_mobile_ach.png
  python3 tools/gp2_shots.py --base http://127.0.0.1:8961
输出 shots2/gp2_report.json（各屏文案 / rect / 重叠 / console 错误）。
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
import urllib.parse

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
sys.path.insert(0, os.path.join(ROOT, "tests"))
sys.path.insert(0, os.path.join(ROOT, "tools"))
from f1_regression import Browser  # noqa: E402
import probes  # noqa: E402

SHOTS = os.path.join(ROOT, "shots2")
OFF = "http://127.0.0.1:59987/fish-evolve/api/leaderboard"


class Quiet(http.server.SimpleHTTPRequestHandler):
    def log_message(self, *a):
        pass


def start_static():
    h = functools.partial(Quiet, directory=ROOT)
    srv = socketserver.ThreadingTCPServer(("127.0.0.1", 0), h)
    srv.daemon_threads = True
    threading.Thread(target=srv.serve_forever, daemon=True).start()
    return srv, srv.server_address[1]


GP_SHOT_HELPERS = r"""
window.__gpsRect = (id) => { const e = document.getElementById(id); if (!e) return null; const cs = getComputedStyle(e), r = e.getBoundingClientRect();
  return { x: +r.x.toFixed(1), y: +r.y.toFixed(1), w: +r.width.toFixed(1), h: +r.height.toFixed(1), vis: cs.display !== 'none' && cs.visibility !== 'hidden' && +cs.opacity >= 0.05 && r.width > 2 && r.height > 2 }; };
window.__gpsAudit = (ids) => { const out = {}; for (const id of ids) { const r = window.__gpsRect(id); if (r && r.vis) out[id] = r; }
  const keys = Object.keys(out), overlaps = [];
  for (let i = 0; i < keys.length; i++) for (let j = i + 1; j < keys.length; j++) {
    const a = out[keys[i]], b = out[keys[j]], ea = document.getElementById(keys[i]), eb = document.getElementById(keys[j]);
    if (ea.contains(eb) || eb.contains(ea)) continue;
    const ox = Math.min(a.x + a.w, b.x + b.w) - Math.max(a.x, b.x), oy = Math.min(a.y + a.h, b.y + b.h) - Math.max(a.y, b.y);
    if (ox > 1 && oy > 1) overlaps.push([keys[i], keys[j], +ox.toFixed(1), +oy.toFixed(1)]); }
  const vw = innerWidth, vh = innerHeight, outOfView = [];
  for (const k of keys) { const a = out[k]; if (a.x < -0.5 || a.y < -0.5 || a.x + a.w > vw + 0.5 || a.y + a.h > vh + 0.5) outOfView.push(k); }
  return { rects: out, overlaps: overlaps, outOfView: outOfView, scrollW: document.documentElement.scrollWidth, vw: vw, vh: vh }; };
"""

JS_DESKTOP = r"""(async () => {
  const $ = (id) => document.getElementById(id), E = window.__evo, P = E.player, sleep = (ms) => new Promise(r => setTimeout(r, ms));
  if (!$('name-card').classList.contains('hidden')) $('btn-name-skip').click();
  await sleep(150);
  E.startGame();
  for (const f of E.fishSys.list.slice()) if (f !== P.f) E.fishSys.remove(f);
  E.game.spawnT = 1e9; E.game.pickupT = 1e9; E.game.eventT = 1e9; E.game.predT = 1e9;
  await sleep(400);
  P.invuln = 1e9; P.hp = P.maxHp; P.stamina = 100;
  E.daily.setSlots(['eat15', 'dash600', 'combo5']);
  E.daily.bump('eat', 6); E.daily.bump('dash', 214); E.daily.bump('combo', 3);
  for (let i = 0; i < 5; i++) E.evolve();     // 形态 5 → 解锁「站稳脚跟 / 无伤三连 / 千分猎手」，横幅依次弹
  P.score = 1480;
  await sleep(260);
  const hud = window.__gpsAudit(['daily', 'hud-tl', 'hud-tr', 'hud-me', 'btn-lb', 'lock-info', 'move-pad', 'zoom-pad', 'btn-dash', 'btn-stealth', 'mm-wrap']);
  return JSON.stringify({ folded: E.daily.state().folded, slots: E.daily.state().slots, banner: E.ach.banner(), hud: hud,
    ach: Object.keys(E.ach.state().unlocked), dailyText: $('daily').textContent.replace(/\s+/g, ' ').trim(),
    errs: window.__errs || [] });
})()"""

JS_MOBILE = r"""(async () => {
  const $ = (id) => document.getElementById(id), E = window.__evo, P = E.player, sleep = (ms) => new Promise(r => setTimeout(r, ms));
  if (!$('name-card').classList.contains('hidden')) $('btn-name-skip').click();
  await sleep(150);
  E.startGame();
  for (const f of E.fishSys.list.slice()) if (f !== P.f) E.fishSys.remove(f);
  E.game.spawnT = 1e9; E.game.pickupT = 1e9; E.game.eventT = 1e9; E.game.predT = 1e9;
  await sleep(400);
  P.invuln = 1e9; P.hp = P.maxHp;
  for (let i = 0; i < 10; i++) { const f = E.spawnAt('shrimp', 1, P.x + 2.2, P.y, 1, P.z); if (f) E.eat(f, f.len * f.scale); }
  for (let i = 0; i < 5; i++) E.evolve();
  await sleep(300);
  E.showOver(); await sleep(300);
  $('btn-ach-over').click(); await sleep(350);
  const pn = document.querySelector('.ach-panel').getBoundingClientRect(), sc = document.querySelector('.ach-scroll');
  return JSON.stringify({ panelInView: pn.x >= -0.5 && pn.y >= -0.5 && pn.right <= innerWidth + 0.5 && pn.bottom <= innerHeight + 0.5,
    progress: $('ach-progress').textContent, items: document.querySelectorAll('#ach-grid .ach-item').length,
    on: document.querySelectorAll('#ach-grid .ach-item.on').length, scroll: { cw: sc.clientWidth, sw: sc.scrollWidth },
    scrollW: document.documentElement.scrollWidth, vw: innerWidth, errs: window.__errs || [] });
})()"""


async def main_async(args):
    os.makedirs(SHOTS, exist_ok=True)
    srv = None
    if args.base:
        base = args.base.rstrip("/") + "/index.html"
    else:
        srv, port = start_static()
        base = f"http://127.0.0.1:{port}/index.html"
    url = base + "?q=high&lb=" + urllib.parse.quote(OFF, safe="")
    rep = {"when": time.strftime("%Y-%m-%d %H:%M:%S"), "base": base, "devices": {}}

    b = Browser(1280, 800, "gp2-shots-desktop")
    await b.start()
    try:
        await b.goto(url)
        await probes._wait_boot(b)
        await asyncio.sleep(0.9)
        await b.ev(GP_SHOT_HELPERS + "; 1")
        rep["devices"]["desktop"] = await b.ev(JS_DESKTOP)
        await asyncio.sleep(0.35)
        await b.shot(os.path.join(SHOTS, "gp2_desktop_tasks.png"))
        rep["devices"]["desktop"]["errors"] = {"cdp": b.errs, "console": b.console_errors[:5]}
        print("[desktop] banner=", rep["devices"]["desktop"].get("banner"), "overlaps=", rep["devices"]["desktop"].get("hud", {}).get("overlaps"), flush=True)
    finally:
        await b.close()

    b = Browser(390, 844, "gp2-shots-mobile")
    await b.start()
    try:
        await b.goto(url)
        await probes._wait_boot(b)
        await asyncio.sleep(0.9)
        rep["devices"]["mobile"] = await b.ev(JS_MOBILE)
        await asyncio.sleep(0.35)
        await b.shot(os.path.join(SHOTS, "gp2_mobile_ach.png"))
        rep["devices"]["mobile"]["errors"] = {"cdp": b.errs, "console": b.console_errors[:5]}
        print("[mobile] ", {k: rep["devices"]["mobile"].get(k) for k in ("progress", "items", "on", "panelInView", "scrollW", "vw")}, flush=True)
    finally:
        await b.close()

    if srv:
        srv.shutdown()
    json.dump(rep, open(os.path.join(SHOTS, "gp2_report.json"), "w"), ensure_ascii=False, indent=1)
    return 0


if __name__ == "__main__":
    ap = argparse.ArgumentParser()
    ap.add_argument("--base", default="")
    a = ap.parse_args()
    sys.exit(asyncio.run(main_async(a)))
