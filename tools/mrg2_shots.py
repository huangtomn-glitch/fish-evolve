#!/usr/bin/env python3
"""mrg2 合并实拍 + 自检：开始页（人次行 / 成就入口）、游戏内（今日任务条 + A 组道具行 + 成就横幅）、成就面板。

  python3 tools/mrg2_shots.py                # 自起静态服务 + mock API，输出 shots2/mrg2_{start,game,ach}_{desktop,mobile}.png
  python3 tools/mrg2_shots.py --base http://127.0.0.1:8961
输出 shots2/mrg2_report.json（各屏文案 / rect / 重叠 / console 错误）。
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
sys.path.insert(0, os.path.join(ROOT, "tests"))
sys.path.insert(0, os.path.join(ROOT, "tools"))
from f1_regression import Browser  # noqa: E402
from lb_mock import LbMock  # noqa: E402
import probes  # noqa: E402

SHOTS = os.path.join(ROOT, "shots2")
NAME = "深海旅人#2026"

GP_SHOT_HELPERS = r"""
window.__m2Rect = (id) => { const e = document.getElementById(id); if (!e) return null; const cs = getComputedStyle(e), r = e.getBoundingClientRect();
  return { x: +r.x.toFixed(1), y: +r.y.toFixed(1), w: +r.width.toFixed(1), h: +r.height.toFixed(1), vis: cs.display !== 'none' && cs.visibility !== 'hidden' && +cs.opacity >= 0.05 && r.width > 2 && r.height > 2 }; };
window.__m2Audit = (ids) => { const out = {}; for (const id of ids) { const r = window.__m2Rect(id); if (r && r.vis) out[id] = r; }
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

HUD_IDS = "['daily','hud-tl','hud-tr','hud-me','cover-plays','lock-info','move-pad','zoom-pad','btn-dash','btn-stealth','mm-wrap','gp-buffs']"

JS_START = r"""JSON.stringify((() => {
  const $ = (id) => document.getElementById(id), E = window.__evo;
  const cp = $('cover-plays'), a = $('btn-ach-start'), l = $('btn-lb-start');
  const r = (e) => { if (!e) return null; const b = e.getBoundingClientRect(); return [+b.x.toFixed(1), +b.y.toFixed(1), +b.width.toFixed(1), +b.height.toFixed(1)]; };
  return { cardHidden: $('name-card').classList.contains('hidden'), startVisible: !$('start').classList.contains('hidden'),
    plays: cp ? { hidden: cp.classList.contains('hidden'), text: cp.textContent.replace(/\s+/g, ' ').trim(), rect: r(cp) } : null,
    achBtn: a ? { text: a.textContent.replace(/\s+/g, ' ').trim(), vis: !!__m2Rect('btn-ach-start') } : null,
    lbBtn: l ? { text: l.textContent.replace(/\s+/g, ' ').trim(), vis: !!__m2Rect('btn-lb-start') } : null,
    inGameLb: !!$('btn-lb'), inGameAch: document.querySelectorAll('#hud button').length,
    audit: __m2Audit(['cover-plays','btn-start','btn-lb-start','btn-ach-start','cover-ver']), errs: window.__errs || [] };
})())"""

JS_GAME = r"""(async () => {
  const $ = (id) => document.getElementById(id), E = window.__evo, P = E.player, sleep = (ms) => new Promise(r => setTimeout(r, ms));
  $('btn-start').click(); await sleep(1200);
  for (const f of E.fishSys.list.slice()) if (f !== P.f) E.fishSys.remove(f);
  E.game.spawnT = 1e9; E.game.pickupT = 1e9; E.game.eventT = 1e9; E.game.predT = 1e9;
  await sleep(400);
  P.invuln = 1e9; P.hp = P.maxHp; P.stamina = 100;
  E.daily.setSlots(['eat15', 'dash600', 'combo5']);
  E.daily.bump('eat', 6); E.daily.bump('dash', 214); E.daily.bump('combo', 3);
  E.gp.applyPickupEff('ink'); E.gp.applyPickupEff('magnet');     // A 组：HUD 道具行（墨汁 / 磁力）
  if (E.daily.state().folded) $('daily-head').click();            // 展开今日任务
  for (let i = 0; i < 5; i++) E.evolve();                         // 形态 5 → 成就横幅
  P.score = 1480;
  await sleep(260);
  return { started: E.game.started, folded: E.daily.state().folded, slots: E.daily.state().slots,
    banner: E.ach.banner(), ach: Object.keys(E.ach.state().unlocked),
    dailyText: $('daily').textContent.replace(/\s+/g, ' ').trim(), gpBuffText: $('gp-buffs').textContent.replace(/\s+/g, ' ').trim(),
    hud: __m2Audit(__HUD_IDS__), errs: window.__errs || [] };
})()"""

JS_ACH = r"""(async () => {
  const $ = (id) => document.getElementById(id), E = window.__evo, sleep = (ms) => new Promise(r => setTimeout(r, ms));
  E.showOver(); await sleep(350);
  const btn = $('btn-ach-over'), btn2 = $('btn-lb-over');
  const bt = btn ? btn.textContent.replace(/\s+/g, ' ').trim() : '';
  if (btn) btn.click(); await sleep(400);
  const pn = document.querySelector('.ach-panel').getBoundingClientRect(), sc = document.querySelector('.ach-scroll');
  return { overVisible: !$('over').classList.contains('hidden'), overAchBtn: bt, overLbBtn: !!btn2,
    panelInView: pn.x >= -0.5 && pn.y >= -0.5 && pn.right <= innerWidth + 0.5 && pn.bottom <= innerHeight + 0.5,
    progress: $('ach-progress').textContent, items: document.querySelectorAll('#ach-grid .ach-item').length,
    on: document.querySelectorAll('#ach-grid .ach-item.on').length, cols: getComputedStyle($('ach-grid')).gridTemplateColumns.split(' ').length,
    scroll: { cw: sc.clientWidth, sw: sc.scrollWidth }, scrollW: document.documentElement.scrollWidth, vw: innerWidth, errs: window.__errs || [] };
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


async def run_device(base, w, h, dev):
    mock = LbMock(seed=True)
    mock.start()
    b = Browser(w, h, f"mrg2-shots-{dev}")
    rec = {"device": dev, "view": [w, h], "shots": []}
    await b.start()
    try:
        url = base + "?q=" + ("high" if dev == "desktop" else "medium") + "&lb=" + mock.url.replace(":", "%3A").replace("/", "%2F")
        await b.goto(url)
        rec["boot"] = await probes._wait_boot(b)
        await asyncio.sleep(0.9)
        await b.ev(GP_SHOT_HELPERS + "; 1")
        # 跳过昵称卡（登记昵称 → 开始页显示人次行）
        await b.ev(r"""(async () => { const $ = (id) => document.getElementById(id), sleep = (ms) => new Promise(r => setTimeout(r, ms));
          if (!$('name-card').classList.contains('hidden')) { $('name-input').value = '__NAME__'; $('name-input').dispatchEvent(new Event('input', { bubbles: true })); $('btn-name-ok').click(); await sleep(400); }
          return true; })()""".replace("__NAME__", NAME))
        await asyncio.sleep(0.5)
        rec["start"] = await b.ev(JS_START)
        p = os.path.join(SHOTS, f"mrg2_start_{dev}.png"); await b.shot(p); rec["shots"].append(os.path.basename(p))
        rec["game"] = await b.ev(GP_SHOT_HELPERS + ";(async () => JSON.stringify(await (" + JS_GAME.replace("__HUD_IDS__", HUD_IDS) + ")))()")
        await asyncio.sleep(0.3)
        p = os.path.join(SHOTS, f"mrg2_game_{dev}.png"); await b.shot(p); rec["shots"].append(os.path.basename(p))
        rec["ach"] = await b.ev(GP_SHOT_HELPERS + ";(async () => JSON.stringify(await (" + JS_ACH + ")))()")
        await asyncio.sleep(0.3)
        p = os.path.join(SHOTS, f"mrg2_ach_{dev}.png"); await b.shot(p); rec["shots"].append(os.path.basename(p))
        rec["errors"] = {"cdp": b.errs, "console": [e for e in b.console_errors if "Failed to load resource" not in e]}
    finally:
        await b.close()
        mock.stop()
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
        rec = await run_device(base, w, h, dev)
        report["devices"].append(rec)
        print(f"[{dev}] start.plays={(rec['start'].get('plays') or {}).get('text')} achBtn={(rec['start'].get('achBtn') or {}).get('text')} "
              f"inGameLb={rec['start'].get('inGameLb')} | game={rec['game'].get('dailyText')} gpBuffs={rec['game'].get('gpBuffText')} "
              f"banner={(rec['game'].get('banner') or {}).get('name')} hudOverlaps={rec['game'].get('hud', {}).get('overlaps')} "
              f"| ach={rec['ach'].get('progress')} items={rec['ach'].get('items')} on={rec['ach'].get('on')} "
              f"overBtn={rec['ach'].get('overAchBtn')} errors={rec['errors']}", flush=True)
    if srv:
        srv.shutdown()
    json.dump(report, open(os.path.join(SHOTS, "mrg2_report.json"), "w"), ensure_ascii=False, indent=1)
    return 0


if __name__ == "__main__":
    ap = argparse.ArgumentParser()
    ap.add_argument("--base", default="")
    a = ap.parse_args()
    sys.exit(asyncio.run(main_async(a)))
