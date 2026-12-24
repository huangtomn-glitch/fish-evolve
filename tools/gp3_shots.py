#!/usr/bin/env python3
"""GP-3 实拍 + 自检：深海巨兽首领战（桌面 / 手机）与三种游戏模式开始页（桌面 / 手机）。

  python3 tools/gp3_shots.py                 # 自起静态服务 → shots2/gp3_boss.png、shots2/gp3_modes.png（另附 *_mobile.png）
  python3 tools/gp3_shots.py --base http://127.0.0.1:8961
输出 shots2/gp3_report.json（HUD rect / 重叠审计 / 巨兽血条 / 模式 chip 状态 / console 错误）。
截图只做视觉留档；断言以 DOM rect / 状态 / 审计为准（不依赖肉眼）。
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


JS_MODES = probes.GP3_SHARED + r"""(async () => {
  const $ = __p3$, sleep = __p3sleep, E = window.__evo;
  if (!$('name-card').classList.contains('hidden')) $('btn-name-skip').click();
  await sleep(200);
  document.querySelector('#mode-pick .mode-chip[data-mode="survival"]').click();
  await sleep(300);
  return JSON.stringify({ mode: E.mode.id(), saved: E.mode.state().saved, desc: $('mode-desc').textContent,
    chips: [...document.querySelectorAll('#mode-pick .mode-chip')].map(b => ({ d: b.getAttribute('data-mode'), on: b.classList.contains('on'), t: b.textContent.trim() })),
    audit: __p3audit(['btn-start', 'btn-lb-start', 'btn-ach-start', 'mode-pick', 'mode-desc', 'cover-tips']) });
})()"""

JS_BOSS = probes.GP3_SHARED + r"""(async () => {
  const $ = __p3$, sleep = __p3sleep, E = window.__evo, P = E.player, G = E.game, B = E.boss;
  const arena = __p3arena(E);
  E.mode.set('classic');
  E.startGame(); await sleep(380);
  for (const f of E.fishSys.list.slice()) if (f !== P.f) E.fishSys.remove(f);
  G.spawnT = 1e9; G.predT = 1e9; G.pickupT = 1e9; G.eventT = 1e9; G.safeT = 0;
  P.x = arena.x; P.z = arena.z; P.y = E.env.seabedY(arena.x, arena.z) + 5.0; P.vx = P.vy = P.vz = 0; P.invuln = 1e9; P.hp = P.maxHp; P.stamina = 100;
  P.score = 5680; P.eaten = 12;
  for (let i = 0; i < 8; i++) { E.evolve(); await sleep(45); }
  P.invuln = 1e9; P.hp = P.maxHp; P.score = 5680; P.eaten = 12; P.yaw = 0;
  B.setNextT(999); B.schedule(0.05); await sleep(250);
  B.setChargeCd(999); B.placeAhead(11);
  B.setHp(Math.max(2, B.state().maxHp - 3));          // 血条留 ~2/3 更直观
  { const hm = $('hud-me'); if (hm) { hm.classList.add('show'); $('hud-nick').textContent = '深海旅人#1234'; $('hud-rank').textContent = '#12'; } }
  await sleep(2400);                                   // 相机自动跟到鱼尾后方，巨兽在正前方
  const s = B.state();
  return JSON.stringify({ mode: E.mode.state().id, boss: { phase: s.phase, kind: s.kind, name: s.name, hp: s.hp, maxHp: s.maxHp, fl: s.f && s.f.fl, f: s.f, bar: s.bar, life: s.life },
    hud: __p3audit(__p3HudIds.concat(['boss-bar'])), toast: $('toast').textContent });
})()"""

JS_MODES_M = JS_MODES
JS_BOSS_M = probes.GP3_SHARED + r"""(async () => {
  const $ = __p3$, sleep = __p3sleep, E = window.__evo, P = E.player, G = E.game, B = E.boss;
  const arena = __p3arena(E);
  E.mode.set('classic');
  E.startGame(); await sleep(380);
  for (const f of E.fishSys.list.slice()) if (f !== P.f) E.fishSys.remove(f);
  G.spawnT = 1e9; G.predT = 1e9; G.pickupT = 1e9; G.eventT = 1e9; G.safeT = 0;
  P.x = arena.x; P.z = arena.z; P.y = E.env.seabedY(arena.x, arena.z) + 5.0; P.vx = P.vy = P.vz = 0; P.invuln = 1e9; P.hp = P.maxHp; P.stamina = 100;
  for (let i = 0; i < 8; i++) { E.evolve(); await sleep(45); }
  P.invuln = 1e9; P.hp = P.maxHp; P.score = 5680; P.eaten = 12; P.yaw = 0;
  B.setNextT(999); B.schedule(0.05); await sleep(250);
  B.setChargeCd(999); B.placeAhead(10);
  B.setHp(Math.max(2, B.state().maxHp - 3));
  await sleep(2400);
  const s = B.state();
  return JSON.stringify({ mode: E.mode.state().id, boss: { phase: s.phase, kind: s.kind, name: s.name, hp: s.hp, maxHp: s.maxHp, fl: s.f && s.f.fl, bar: s.bar, life: s.life },
    hud: __p3audit(__p3HudIds.concat(['boss-bar'])), toast: $('toast').textContent });
})()"""


def img_stats(path, rect=None):
    """截图基础像素统计（非黑比例 / 平均亮度 / 可选区域平均色）— 仅用于自检留档。"""
    try:
        from PIL import Image
    except Exception:
        return {"err": "no PIL"}
    im = Image.open(path).convert("RGB")
    w, h = im.size
    px = im.resize((96, 60)).load()
    tot = 96 * 60
    lum = 0.0
    dark = 0
    for y in range(60):
        for x in range(96):
            r, g, b = px[x, y]
            l = 0.2126 * r + 0.7152 * g + 0.0722 * b
            lum += l
            if l < 14:
                dark += 1
    out = {"size": [w, h], "meanL": round(lum / tot, 1), "darkPct": round(dark * 100.0 / tot, 1)}
    if rect:
        x, y, rw, rh = [int(v) for v in rect]
        x = max(0, min(w - 1, x)); y = max(0, min(h - 1, y)); rw = max(1, min(w - x, rw)); rh = max(1, min(h - y, rh))
        crop = im.crop((x, y, x + rw, y + rh)).resize((40, 12)).load()
        rs = gs = bs = 0
        warm = 0
        for yy in range(12):
            for xx in range(40):
                r, g, b = crop[xx, yy]
                rs += r; gs += g; bs += b
                if r > g + 14 and r > b + 14 and r > 90:
                    warm += 1
        n = 40 * 12
        out["region"] = {"rect": [x, y, rw, rh], "meanRGB": [round(rs / n), round(gs / n), round(bs / n)], "warmPct": round(warm * 100.0 / n, 1)}
    return out


async def main_async(args):
    os.makedirs(SHOTS, exist_ok=True)
    srv = None
    if args.base:
        base = args.base.rstrip("/") + "/index.html"
    else:
        srv, port = start_static()
        base = f"http://127.0.0.1:{port}/index.html"
    url = base + "?q=high&lb=" + urllib.parse.quote(OFF, safe="")
    rep = {"when": time.strftime("%Y-%m-%d %H:%M:%S"), "base": base, "shots": {}, "devices": {}}

    # ---- 桌面 ----
    b = Browser(1280, 800, "gp3-shots-desktop")
    await b.start()
    try:
        await b.goto(url)
        await probes._wait_boot(b)
        await asyncio.sleep(0.9)
        rep["devices"]["desktop_modes"] = await b.ev(JS_MODES)
        await asyncio.sleep(0.35)
        p = os.path.join(SHOTS, "gp3_modes.png")
        await b.shot(p)
        rep["shots"]["gp3_modes.png"] = {"stats": img_stats(p, ((320, 400, 640, 320)))}
        rep["devices"]["desktop_modes"]["errors"] = {"cdp": b.errs, "console": b.console_errors[:5]}
        rep["devices"]["desktop_boss"] = await b.ev(JS_BOSS)
        await asyncio.sleep(0.25)
        p = os.path.join(SHOTS, "gp3_boss.png")
        await b.shot(p)
        rep["shots"]["gp3_boss.png"] = {"stats": img_stats(p, (460, 12, 360, 42))}
        rep["devices"]["desktop_boss"]["errors"] = {"cdp": b.errs, "console": b.console_errors[:5]}
        print("[desktop] modes:", rep["devices"]["desktop_modes"].get("mode"), rep["devices"]["desktop_modes"].get("saved"),
              "| boss:", rep["devices"]["desktop_boss"].get("boss", {}).get("name"), "bar=", rep["devices"]["desktop_boss"].get("boss", {}).get("bar", {}).get("show"),
              "| overlaps=", rep["devices"]["desktop_boss"].get("hud", {}).get("overlaps"), flush=True)
    finally:
        await b.close()

    # ---- 手机 ----
    b = Browser(390, 844, "gp3-shots-mobile")
    await b.start()
    try:
        await b.goto(url)
        await probes._wait_boot(b)
        await asyncio.sleep(0.9)
        rep["devices"]["mobile_modes"] = await b.ev(JS_MODES_M)
        await asyncio.sleep(0.35)
        p = os.path.join(SHOTS, "gp3_modes_mobile.png")
        await b.shot(p)
        rep["shots"]["gp3_modes_mobile.png"] = {"stats": img_stats(p, (0, 400, 390, 360))}
        rep["devices"]["mobile_modes"]["errors"] = {"cdp": b.errs, "console": b.console_errors[:5]}
        rep["devices"]["mobile_boss"] = await b.ev(JS_BOSS_M)
        await asyncio.sleep(0.25)
        p = os.path.join(SHOTS, "gp3_boss_mobile.png")
        await b.shot(p)
        rep["shots"]["gp3_boss_mobile.png"] = {"stats": img_stats(p, (51, 10, 289, 42))}
        rep["devices"]["mobile_boss"]["errors"] = {"cdp": b.errs, "console": b.console_errors[:5]}
        print("[mobile] modes:", rep["devices"]["mobile_modes"].get("mode"), "| boss:", rep["devices"]["mobile_boss"].get("boss", {}).get("name"),
              "bar=", rep["devices"]["mobile_boss"].get("boss", {}).get("bar", {}).get("show"),
              "| overlaps=", rep["devices"]["mobile_boss"].get("hud", {}).get("overlaps"), flush=True)
    finally:
        await b.close()

    if srv:
        srv.shutdown()
    json.dump(rep, open(os.path.join(SHOTS, "gp3_report.json"), "w"), ensure_ascii=False, indent=1)
    return 0


if __name__ == "__main__":
    ap = argparse.ArgumentParser()
    ap.add_argument("--base", default="")
    a = ap.parse_args()
    sys.exit(asyncio.run(main_async(a)))
