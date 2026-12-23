#!/usr/bin/env python3
"""LB-1 实拍 + 流程自检：昵称登记卡 / 游戏内昵称 / 结算榜位 / 排行榜面板（桌面 1280×800 + 手机 390×844）。

  python3 tools/lb1_shots.py                # 自起静态服务 + mock API，输出 shots2/lb1_{login,board}_{desktop,mobile}.png
  python3 tools/lb1_shots.py --base http://127.0.0.1:8961   # 复用已启动的静态服务
输出 shots2/lb1_report.json（各屏文案 / rect / 重叠 / 行数 / console 错误）。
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

JS_CARD = r"""JSON.stringify((() => {
  const c = document.getElementById('name-card'); const r = c.querySelector('.panel').getBoundingClientRect();
  return { visible: !c.classList.contains('hidden'), title: document.getElementById('name-title').textContent,
    ok: document.getElementById('btn-name-ok').textContent, rect: [Math.round(r.x), Math.round(r.y), Math.round(r.width), Math.round(r.height)],
    inView: r.x >= 0 && r.y >= 0 && r.right <= innerWidth + 0.5 && r.bottom <= innerHeight + 0.5,
    scrollW: document.documentElement.scrollWidth, vw: innerWidth, active: document.activeElement && document.activeElement.id };
})())"""

JS_FLOW = r"""(async () => {
  const $ = (id) => document.getElementById(id), E = window.__evo, sleep = (ms) => new Promise(r => setTimeout(r, ms));
  const inp = $('name-input'); inp.value = '__NAME__'; inp.dispatchEvent(new Event('input', { bubbles: true }));
  $('btn-name-ok').click(); await sleep(120);
  const saved = JSON.parse(localStorage.getItem('fish_evo.player.v1') || 'null');
  const cardGone = $('name-card').classList.contains('hidden');
  $('btn-start').click(); await sleep(3300);   // 等开场 hint（手机 2.6s 淡出）走完再量 HUD
  const hudMe = $('hud-me'); const hmr = hudMe.getBoundingClientRect();
  const hud = { show: hudMe.classList.contains('show'), nick: $('hud-nick').textContent, rank: $('hud-rank').textContent,
    rect: [Math.round(hmr.x), Math.round(hmr.y), Math.round(hmr.width), Math.round(hmr.height)],
    display: getComputedStyle(hudMe).display };
  E.player.eaten = 12; E.player.bestCombo = 5; E.evolve(); E.evolve(); await sleep(320);
  E.player.score = 4321; await sleep(160);
  const rec = E.lb.record();
  E.showOver(); await sleep(900);
  const over = { visible: !$('over').classList.contains('hidden'), score: $('o-score').textContent, best: $('o-best').textContent,
    rank: $('o-rank').textContent, hist: E.lb.hist().length };
  $('btn-lb-over').click(); await sleep(700);
  return JSON.stringify({ saved, cardGone, rec, hud, over, lb: await lbDiag(), errs: window.__errs || [] });
})()"""

JS_BOARD_DIAG = r"""(() => {
  const $ = (id) => document.getElementById(id), rows = [...document.querySelectorAll('#lb-body tr')];
  const pn = document.querySelector('.lb-panel').getBoundingClientRect();
  const sc = $('lb-scroll');
  const me = rows.find(r => r.classList.contains('me'));
  const rect = (id) => { const e = $(id); if (!e) return null; const r = e.getBoundingClientRect(); const cs = getComputedStyle(e);
    return { x: +r.x.toFixed(1), y: +r.y.toFixed(1), w: +r.width.toFixed(1), h: +r.height.toFixed(1), vis: cs.display !== 'none' && r.width > 2 }; };
  const ids = ['hud-tl', 'hud-tr', 'hud-me', 'btn-lb', 'hidden-tag', 'zone-lock', 'combo-tag', 'toast', 'hint', 'lock-info',
               'move-pad', 'zoom-pad', 'btn-dash', 'btn-stealth', 'mm-wrap'];
  const out = {}; for (const id of ids) { const r = rect(id); if (r && r.vis) out[id] = r; }
  const keys = Object.keys(out), overlaps = [];
  for (let i = 0; i < keys.length; i++) for (let j = i + 1; j < keys.length; j++) {
    const a = out[keys[i]], b = out[keys[j]], ea = $(keys[i]), eb = $(keys[j]);
    if (ea.contains(eb) || eb.contains(ea)) continue;
    const ox = Math.min(a.x + a.w, b.x + b.w) - Math.max(a.x, b.x), oy = Math.min(a.y + a.h, b.y + b.h) - Math.max(a.y, b.y);
    if (ox > 1 && oy > 1) overlaps.push([keys[i], keys[j], +ox.toFixed(1), +oy.toFixed(1)]);
  }
  return JSON.stringify({
    tab: $('lb-tab-score').classList.contains('on') ? 'score' : ($('lb-tab-len').classList.contains('on') ? 'len' : '?'),
    rows: rows.length, first: rows[0] ? rows[0].textContent : null, meRow: me ? me.textContent : null, meIndex: rows.indexOf(me),
    status: $('lb-status').textContent, meInfo: $('lb-me').textContent,
    panel: [Math.round(pn.x), Math.round(pn.y), Math.round(pn.width), Math.round(pn.height)],
    panelInView: pn.x >= -0.5 && pn.y >= -0.5 && pn.right <= innerWidth + 0.5 && pn.bottom <= innerHeight + 0.5,
    scroll: { cw: sc.clientWidth, sw: sc.scrollWidth, ch: sc.clientHeight, sh: sc.scrollHeight },
    scrollW: document.documentElement.scrollWidth, scrollH: document.documentElement.scrollHeight, vw: innerWidth, vh: innerHeight,
    hud: out, overlaps,
    tableText: [...document.querySelectorAll('#lb-table thead th')].map(t => t.textContent).join('|'),
  });
})()"""

JS_AFTER_BOARD = r"""(async () => {
  const $ = (id) => document.getElementById(id), sleep = (ms) => new Promise(r => setTimeout(r, ms));
  const d1 = await lbDiag();
  // 体长榜
  $('lb-tab-len').click(); await sleep(200);
  const d2 = await lbDiag();
  // 刷新
  $('lb-refresh').click(); await sleep(500);
  const d3 = await lbDiag();
  // Esc 关闭
  window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true })); await sleep(150);
  const closed = $('lb').classList.contains('hidden');
  // 改名：点右上角昵称胶囊 → 改 → 保存
  $('hud-me').click(); await sleep(200);
  const reOpen = { card: !$('name-card').classList.contains('hidden'), title: $('name-title').textContent, ok: $('btn-name-ok').textContent, val: $('name-input').value };
  $('name-input').value = '深海_改名#77'; $('name-input').dispatchEvent(new Event('input', { bubbles: true }));
  $('btn-name-ok').click(); await sleep(500);
  const renamed = { nick: $('hud-nick').textContent, saved: JSON.parse(localStorage.getItem('fish_evo.player.v1') || 'null') };
  return JSON.stringify({ score: d1, len: d2, afterRefresh: d3, closed, reOpen, renamed, errs: window.__errs || [] });
})()"""

# 把多个诊断函数塞进页面（只读，不改游戏）
JS_HELPERS = r"""
window.lbDiag = () => JSON.parse((function () {
  const $ = (id) => document.getElementById(id), rows = [...document.querySelectorAll('#lb-body tr')];
  const pn = document.querySelector('.lb-panel').getBoundingClientRect();
  const sc = $('lb-scroll');
  const me = rows.find(r => r.classList.contains('me'));
  const rect = (id) => { const e = $(id); if (!e) return null; const r = e.getBoundingClientRect(); const cs = getComputedStyle(e);
    return { x: +r.x.toFixed(1), y: +r.y.toFixed(1), w: +r.width.toFixed(1), h: +r.height.toFixed(1),
      vis: cs.display !== 'none' && cs.visibility !== 'hidden' && +cs.opacity >= 0.05 && r.width > 2 && r.height > 2 }; };
  const ids = ['hud-tl', 'hud-tr', 'hud-me', 'btn-lb', 'hidden-tag', 'zone-lock', 'combo-tag', 'toast', 'hint', 'lock-info',
               'move-pad', 'zoom-pad', 'btn-dash', 'btn-stealth', 'mm-wrap'];
  const out = {}; for (const id of ids) { const r = rect(id); if (r && r.vis) out[id] = r; }
  const keys = Object.keys(out), overlaps = [];
  for (let i = 0; i < keys.length; i++) for (let j = i + 1; j < keys.length; j++) {
    const a = out[keys[i]], b = out[keys[j]], ea = $(keys[i]), eb = $(keys[j]);
    if (ea.contains(eb) || eb.contains(ea)) continue;
    const ox = Math.min(a.x + a.w, b.x + b.w) - Math.max(a.x, b.x), oy = Math.min(a.y + a.h, b.y + b.h) - Math.max(a.y, b.y);
    if (ox > 1 && oy > 1) overlaps.push([keys[i], keys[j], +ox.toFixed(1), +oy.toFixed(1)]);
  }
  return JSON.stringify({
    tab: $('lb-tab-score').classList.contains('on') ? 'score' : ($('lb-tab-len').classList.contains('on') ? 'len' : '?'),
    rows: rows.length, first: rows[0] ? rows[0].textContent : null, meRow: me ? me.textContent : null, meIndex: rows.indexOf(me),
    status: $('lb-status').textContent, meInfo: $('lb-me').textContent,
    panel: [Math.round(pn.x), Math.round(pn.y), Math.round(pn.width), Math.round(pn.height)],
    panelInView: pn.x >= -0.5 && pn.y >= -0.5 && pn.right <= innerWidth + 0.5 && pn.bottom <= innerHeight + 0.5,
    scroll: { cw: sc.clientWidth, sw: sc.scrollWidth, ch: sc.clientHeight, sh: sc.scrollHeight },
    scrollW: document.documentElement.scrollWidth, scrollH: document.documentElement.scrollHeight, vw: innerWidth, vh: innerHeight,
    hud: out, overlaps, errs: window.__errs || [],
  });
})());
"""


class Quiet(http.server.SimpleHTTPRequestHandler):
    def log_message(self, *a):
        pass


def start_static():
    h = functools.partial(Quiet, directory=ROOT)
    srv = socketserver.ThreadingTCPServer(("127.0.0.1", 0), h)
    srv.daemon_threads = True
    threading.Thread(target=srv.serve_forever, daemon=True).start()
    return srv, srv.server_address[1]


async def run_device(mock, base, w, h, dev, out):
    b = Browser(w, h, f"lb1-shots-{dev}")
    await b.start()
    rec = {"device": dev, "view": [w, h]}
    try:
        await b.goto(f"{base}?q=high&lb={mock.url.replace(':', '%3A').replace('/', '%2F')}")
        rec["boot"] = await b.ev(JS_WAIT_BOOT)
        await asyncio.sleep(0.9)
        await b.ev(JS_HELPERS + "; 1")
        rec["login"] = await b.ev(JS_CARD)
        if rec["login"].get("visible"):
            await b.shot(os.path.join(out, f"lb1_login_{dev}.png"))
        rec["flow"] = await b.ev(JS_FLOW.replace("__NAME__", NAME))
        await b.shot(os.path.join(out, f"lb1_board_{dev}.png"))
        rec["after"] = await b.ev(JS_AFTER_BOARD)
        rec["errors"] = {"cdp": b.errs, "console": [e for e in b.console_errors if not any(s in e for s in ("Failed to load resource",))]}
        rec["mockPosts"] = [p["body"] for p in mock.posts]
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
            rec = await run_device(mock, base, w, h, dev, SHOTS)
        finally:
            mock.stop()
        report["devices"].append(rec)
        print(f"[{dev}] login.visible={rec['login'].get('visible')} rows={rec['flow'].get('lb', {}).get('rows') if isinstance(rec.get('flow'), dict) else '?'} "
              f"overlaps={(rec['flow'].get('lb') or {}).get('overlaps') if isinstance(rec.get('flow'), dict) else '?'} errors={rec['errors']}", flush=True)
    if srv:
        srv.shutdown()
    json.dump(report, open(os.path.join(SHOTS, "lb1_report.json"), "w"), ensure_ascii=False, indent=1)
    return 0


if __name__ == "__main__":
    ap = argparse.ArgumentParser()
    ap.add_argument("--base", default="")
    a = ap.parse_args()
    sys.exit(asyncio.run(main_async(a)))
