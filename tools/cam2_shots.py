#!/usr/bin/env python3
"""cam2 实拍：跟随视角 vs 第一人称（鱼头 POV）—— 桌面 1280×800 + 手机 390×844。

  python3 tools/cam2_shots.py                # 自起静态服务 → shots2/cam2_{follow,fp}_{desktop,mobile}.png + shots2/cam2_shots.json
  python3 tools/cam2_shots.py --base URL     # 复用已启动的静态服务

每台设备同一会话内：先拍「跟随（第三人称）」→ 按切视角键（__nextCamMode）0.35s 过渡后拍「第一人称」（相机在鱼头、自身隐藏、准星显示）。
只读/复位取景 + 传送到空旷浅水点；不改玩法数值。
"""
import argparse
import asyncio
import base64
import functools
import http.server
import json
import os
import socketserver
import sys
import threading

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
sys.path.insert(0, os.path.join(ROOT, "tests"))
sys.path.insert(0, os.path.join(ROOT, "tools"))
from f1_regression import Browser  # noqa: E402

SHOTS = os.path.join(ROOT, "shots2")


class Quiet(http.server.SimpleHTTPRequestHandler):
    def log_message(self, *a):
        pass


def start_static():
    h = functools.partial(Quiet, directory=ROOT)
    srv = socketserver.ThreadingTCPServer(("127.0.0.1", 0), h)
    srv.daemon_threads = True
    threading.Thread(target=srv.serve_forever, daemon=True).start()
    return srv, srv.server_address[1]


PREP_JS = r"""(async () => {
  const $ = (id) => document.getElementById(id), E = window.__evo, P = E.player, G = E.game, W = E.WORLD, C = window.__camCtl, cam = E.cam;
  const sleep = (ms) => new Promise(r => setTimeout(r, ms));
  const raf = () => new Promise(r => requestAnimationFrame(r));
  if ($('name-card') && !$('name-card').classList.contains('hidden')) { const s = $('btn-name-skip'); if (s) s.click(); }
  await sleep(150);
  if (!G.started) E.startGame();
  await sleep(500);
  for (const f of E.fishSys.list.slice()) if (f !== P.f) E.fishSys.remove(f);
  G.spawnT = 1e9; G.pickupT = 1e9; G.eventT = 1e9; G.predT = 1e9; G.safeT = 0; G.dynNextT = 1e9;
  P.invuln = 1e9; P.hp = P.maxHp; P.stamina = P.maxStamina;
  while (P.stage < 3) { E.evolve(); await sleep(80); }
  await sleep(400);
  // 空旷浅水点（与探针同口径：离所有碰撞体最远、沙面 ≤0.5m）
  const zs = E.zoneList() || []; let best = null;
  for (let x = -W.halfW + 26; x <= W.halfW - 26; x += 8) for (let z = -W.halfD + 26; z <= W.halfD - 26; z += 8) {
    let ok = true;
    for (const zn of zs) { if (E.zoneNeed(zn) > P.stage && Math.hypot(x - zn.x, z - zn.z) < zn.r + 14) { ok = false; break; } }
    if (!ok) continue;
    let dmin = 1e9;
    for (const s of E.solids) { if (Math.abs(s.x - x) > 80 || Math.abs(s.z - z) > 80) continue; const d = Math.hypot(s.x - x, s.z - z) - s.r; if (d < dmin) dmin = d; }
    const sb = E.env.seabedY(x, z);
    if (sb > 0.5) continue;
    if (!best || dmin > best.clear) best = { x: x, z: z, clear: dmin };
  }
  const sp = best || { x: 0, z: 0 };
  const sc = P.f.scale || 1, parts = P.f.parts || {}; const H = parts.H ? parts.H * sc : P.len * 0.4;
  P.x = sp.x; P.z = sp.z; P.y = Math.min(W.yMax - 3.5, Math.max(16, E.playerMinY(sp.x, sp.z) + H * 0.5 + 3.2)); P.vx = P.vy = P.vz = 0; P.yaw = 0; P.tilt = 0;
  cam.userDist = 1;
  while (C.mode() !== 'follow') C.next();
  for (let i = 0; i < 400; i++) { await raf(); G.spawnT = 1e9; G.pickupT = 1e9; G.eventT = 1e9; G.predT = 1e9; if (Math.abs(cam.yaw - (P.yaw - Math.PI / 2)) < 0.02 && cam.fpK === 0) break; }
  for (let i = 0; i < 60; i++) { await raf(); }
  return JSON.stringify({ stage: P.stage, len: +P.len.toFixed(2), mode: C.mode(), camYaw: +cam.yaw.toFixed(3), dist: +cam.dist.toFixed(2), spot: [+sp.x.toFixed(0), +sp.z.toFixed(0)], fov: +E.camera.fov.toFixed(1) });
})()"""

TO_FP_JS = r"""(async () => {
  const E = window.__evo, P = E.player, G = E.game, C = window.__camCtl, cam = E.cam;
  const sleep = (ms) => new Promise(r => setTimeout(r, ms));
  const raf = () => new Promise(r => requestAnimationFrame(r));
  // 前方摆 4 条可吃小鱼（第一人称画面里看得见的近景）
  const yaw = P.yaw || 0, fx = Math.cos(yaw), fz = -Math.sin(yaw), rx = Math.sin(yaw), rz = Math.cos(yaw);
  const kinds = ['sardine', 'clown', 'tang', 'butterfly'];
  for (let i = 0; i < 4; i++) {
    const d = 7 + i * 2.4, off = (i - 1.5) * 1.9;
    const f = E.spawnAt(kinds[i], 1, P.x + fx * d + rx * off, P.y + (i % 2 ? 0.4 : -0.3), i % 2 ? -1 : 1, P.z + fz * d + rz * off);
    if (f) { f._spd = 0.2; f.baseSpeed = 0.2; }
  }
  C.next();                                 // follow → fp（0.3s 平滑过渡）
  for (let i = 0; i < 120; i++) { await raf(); G.spawnT = 1e9; G.pickupT = 1e9; G.eventT = 1e9; G.predT = 1e9; if (cam.fpK === 1) break; }
  for (let i = 0; i < 24; i++) { await raf(); }
  return JSON.stringify({ mode: C.mode(), fpK: cam.fpK, fov: +E.camera.fov.toFixed(1), selfHidden: C.state().selfHidden, rootVisible: P.f.root.visible, cross: C.state().cross, btn: C.state().btn });
})()"""


async def run(base, dev, w, h, q):
    out = {}
    b = Browser(w, h, "cam2-shots-" + dev)
    await b.start()
    try:
        await b.goto(base + "?q=" + q)
        t = 0.0
        while t < 90:
            ok = await b.ev("!!(window.__evo && window.__camCtl && (window.__glbReady + window.__glbFailed) >= (window.__glbTotal || 38) "
                            "&& window.__envGlb && (window.__envGlb.ready + window.__envGlb.failed) >= (window.__envGlb.total || 11))")
            if ok is True:
                break
            await asyncio.sleep(0.25)
            t += 0.25
        await asyncio.sleep(0.8)
        r1 = await b.ev(PREP_JS)
        await asyncio.sleep(0.5)
        s1 = await b.call("Page.captureScreenshot", format="png")
        open(os.path.join(SHOTS, "cam2_follow_%s.png" % dev), "wb").write(base64.b64decode(s1["data"]))
        r2 = await b.ev(TO_FP_JS)
        await asyncio.sleep(0.35)
        s2 = await b.call("Page.captureScreenshot", format="png")
        open(os.path.join(SHOTS, "cam2_fp_%s.png" % dev), "wb").write(base64.b64decode(s2["data"]))
        out[dev] = {"boot": t, "follow": r1, "fp": r2, "errors": (list(b.errs) + list(b.console_errors))[:6]}
        pe = await b.ev("JSON.stringify(window.__errs||[])")
        out[dev]["pageErrors"] = pe if isinstance(pe, list) else str(pe)[:300]
    finally:
        try:
            await b.close()
        except Exception:  # noqa: BLE001
            pass
    print(dev, json.dumps(out[dev], ensure_ascii=False)[:700], flush=True)
    return out


async def main(base):
    os.makedirs(SHOTS, exist_ok=True)
    srv = None
    if not base:
        srv, port = start_static()
        base = "http://127.0.0.1:%d/index.html" % port
    res = {}
    for dev, w, h, q in (("desktop", 1280, 800, "high"), ("mobile", 390, 844, "medium")):
        res[dev] = await run(base, dev, w, h, q)
    open(os.path.join(SHOTS, "cam2_shots.json"), "w", encoding="utf-8").write(json.dumps(res, ensure_ascii=False, indent=1))
    if srv:
        srv.shutdown()
    print("saved:", [os.path.join("shots2", f) for f in ("cam2_follow_desktop.png", "cam2_fp_desktop.png", "cam2_follow_mobile.png", "cam2_fp_mobile.png")])


if __name__ == "__main__":
    ap = argparse.ArgumentParser()
    ap.add_argument("--base", default=None)
    a = ap.parse_args()
    asyncio.run(main(a.base))
