#!/usr/bin/env python3
"""mrg3 实拍（gp3 + gp4 合并后）：模式 chips（开始页）/ 深海巨兽 + 4 新种同屏（桌面 + 手机）。

  python3 tools/mrg3_shots.py                # 自起静态服务 → shots2/mrg3_boss.png / mrg3_boss_mobile.png / mrg3_modes.png / mrg3_modes_mobile.png
输出 shots2/mrg3_report.json（HUD rect / 重叠审计 / 巨兽血条 / 新鱼状态 / console 错误）。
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
  const $ = __p3$, sleep = __p3sleep, E = window.__evo, P = E.player, G = E.game, B = E.boss, F = E.fishSys;
  const arena = __p3arena(E);
  E.mode.set('classic');
  E.startGame(); await sleep(380);
  for (const f of F.list.slice()) if (f !== P.f) F.remove(f);
  G.spawnT = 1e9; G.predT = 1e9; G.pickupT = 1e9; G.eventT = 1e9; G.safeT = 0;
  G.gardenT = 1e9; G.lanternT = 1e9; G.giantT = 1e9;
  P.x = arena.x; P.z = arena.z; P.y = E.env.seabedY(arena.x, arena.z) + 5.0; P.vx = P.vy = P.vz = 0; P.invuln = 1e9; P.hp = P.maxHp; P.stamina = 100;
  P.score = 5680; P.eaten = 12;
  for (let i = 0; i < 8; i++) { E.evolve(); await sleep(45); }
  P.invuln = 1e9; P.hp = P.maxHp; P.score = 5680; P.eaten = 12; P.yaw = 0;
  B.setNextT(999); B.schedule(0.05); await sleep(250);
  B.setChargeCd(999); B.placeAhead(13);
  B.setHp(Math.max(2, B.state().maxHp - 3));          // 血条留 ~2/3 更直观
  // gp4 新种同屏：剑鱼（左前）/ 座头鲸（右前远处巡游）/ 灯笼鱼群（右前）/ 花园鳗群（前方沙地）
  const sw = E.spawnAt('swordfish', 0.95, P.x + 8.5, P.y + 1.6, 1, P.z + 3.6);
  if (sw) { sw.wobA = 0.05; sw.wobZ = 0.05; }
  const hb = E.spawnAt('humpback', 0.72, P.x + 17, P.y + 4.2, -1, P.z - 7.5);
  if (hb) { hb._cruise = true; hb._packN = 0; }
  E.eco.spawnLanternShoal(P.x + 10.5, P.y + 0.6, P.z + 2.2, 6);
  E.eco.spawnGardenCluster(P.x + 11.5, P.z + 5.0, 14);
  { const hm = $('hud-me'); if (hm) { hm.classList.add('show'); $('hud-nick').textContent = '深海旅人#1234'; $('hud-rank').textContent = '#12'; } }
  await sleep(2600);                                   // 相机自动跟到鱼尾后方 + 花园鳗伸出
  const s = B.state();
  const newKinds = ['swordfish', 'lantern', 'humpback', 'gardeneel'];
  return JSON.stringify({ mode: E.mode.state().id, boss: { phase: s.phase, kind: s.kind, name: s.name, hp: s.hp, maxHp: s.maxHp, fl: s.f && s.f.fl, f: s.f, bar: s.bar, life: s.life },
    newFish: newKinds.map((k) => ({ k, n: F.list.filter((f) => f.kind === k && f.state === 'swim').length, glb: F.list.some((f) => f.kind === k && f.glb) })),
    garden: E.eco.garden().length, lantern: E.eco.lantern().length,
    hud: __p3audit(__p3HudIds.concat(['boss-bar'])), toast: $('toast').textContent });
})()"""

JS_MODES_M = JS_MODES
JS_BOSS_M = probes.GP3_SHARED + r"""(async () => {
  const $ = __p3$, sleep = __p3sleep, E = window.__evo, P = E.player, G = E.game, B = E.boss, F = E.fishSys;
  const arena = __p3arena(E);
  E.mode.set('classic');
  E.startGame(); await sleep(380);
  for (const f of F.list.slice()) if (f !== P.f) F.remove(f);
  G.spawnT = 1e9; G.predT = 1e9; G.pickupT = 1e9; G.eventT = 1e9; G.safeT = 0;
  G.gardenT = 1e9; G.lanternT = 1e9; G.giantT = 1e9;
  P.x = arena.x; P.z = arena.z; P.y = E.env.seabedY(arena.x, arena.z) + 5.0; P.vx = P.vy = P.vz = 0; P.invuln = 1e9; P.hp = P.maxHp; P.stamina = 100;
  for (let i = 0; i < 8; i++) { E.evolve(); await sleep(45); }
  P.invuln = 1e9; P.hp = P.maxHp; P.score = 5680; P.eaten = 12; P.yaw = 0;
  B.setNextT(999); B.schedule(0.05); await sleep(250);
  B.setChargeCd(999); B.placeAhead(12);
  B.setHp(Math.max(2, B.state().maxHp - 3));
  const sw = E.spawnAt('swordfish', 0.95, P.x + 8.5, P.y + 1.6, 1, P.z + 3.6);
  if (sw) { sw.wobA = 0.05; sw.wobZ = 0.05; }
  const hb = E.spawnAt('humpback', 0.72, P.x + 16, P.y + 4.2, -1, P.z - 7.0);
  if (hb) { hb._cruise = true; hb._packN = 0; }
  E.eco.spawnLanternShoal(P.x + 10.0, P.y + 0.6, P.z + 2.2, 6);
  E.eco.spawnGardenCluster(P.x + 11.0, P.z + 4.6, 14);
  await sleep(2600);
  const s = B.state();
  const newKinds = ['swordfish', 'lantern', 'humpback', 'gardeneel'];
  return JSON.stringify({ mode: E.mode.state().id, boss: { phase: s.phase, kind: s.kind, name: s.name, hp: s.hp, maxHp: s.maxHp, fl: s.f && s.f.fl, bar: s.bar, life: s.life },
    newFish: newKinds.map((k) => ({ k, n: F.list.filter((f) => f.kind === k && f.state === 'swim').length, glb: F.list.some((f) => f.kind === k && f.glb) })),
    garden: E.eco.garden().length, lantern: E.eco.lantern().length,
    hud: __p3audit(__p3HudIds.concat(['boss-bar'])), toast: $('toast').textContent });
})()"""


def img_stats(path, rect=None):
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


async def shoot(b, url, dev, size):
    pw, ph = size
    await b.goto(url)
    await probes._wait_boot(b)
    await asyncio.sleep(0.9)
    modes = await b.ev(JS_MODES)
    await asyncio.sleep(0.35)
    p = os.path.join(SHOTS, f"mrg3_modes{'_mobile' if dev == 'mobile' else ''}.png")
    await b.shot(p)
    rep["shots"][os.path.basename(p)] = {"stats": img_stats(p, (0, 400 if ph > 700 else 300, pw, 360))}
    modes["errors"] = {"cdp": b.errs, "console": b.console_errors[:5]}
    rep["devices"][f"{dev}_modes"] = modes
    boss = await b.ev(JS_BOSS_M if dev == "mobile" else JS_BOSS)
    await asyncio.sleep(0.25)
    p = os.path.join(SHOTS, f"mrg3_boss{'_mobile' if dev == 'mobile' else ''}.png")
    await b.shot(p)
    bb = boss.get("boss", {}).get("bar") or {}
    rep["shots"][os.path.basename(p)] = {"stats": img_stats(p, (bb.get("rect") or [0, 0, 0, 0]))}
    boss["errors"] = {"cdp": b.errs, "console": b.console_errors[:5]}
    rep["devices"][f"{dev}_boss"] = boss
    print(f"[{dev}] modes: {modes.get('mode')} saved={modes.get('saved')} | boss: {boss.get('boss', {}).get('name')} bar={bb.get('show')}"
          f" | newFish={boss.get('newFish')} | overlaps={boss.get('hud', {}).get('overlaps')}", flush=True)


async def main_async(args):
    global rep
    os.makedirs(SHOTS, exist_ok=True)
    srv = None
    if args.base:
        base = args.base.rstrip("/") + "/index.html"
    else:
        srv, port = start_static()
        base = f"http://127.0.0.1:{port}/index.html"
    url = base + "?q=high&lb=" + urllib.parse.quote(OFF, safe="")
    rep = {"when": time.strftime("%Y-%m-%d %H:%M:%S"), "base": base, "shots": {}, "devices": {}}

    for dev, size in (("desktop", (1280, 800)), ("mobile", (390, 844))):
        b = Browser(size[0], size[1], f"mrg3-shots-{dev}")
        await b.start()
        try:
            await shoot(b, url, dev, size)
        finally:
            await b.close()

    if srv:
        srv.shutdown()
    json.dump(rep, open(os.path.join(SHOTS, "mrg3_report.json"), "w"), ensure_ascii=False, indent=1)
    return 0


if __name__ == "__main__":
    ap = argparse.ArgumentParser()
    ap.add_argument("--base", default="")
    a = ap.parse_args()
    sys.exit(asyncio.run(main_async(a)))
