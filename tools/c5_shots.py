#!/usr/bin/env python3
"""c5_shots.py —— 真实页面截图：玩家背靠大石 + 镜头转到石侧（旧版会穿进石内壁）。

桌面 1280×800 ?q=high → shots2/c5_cam_back_desktop.png
手机 390×844 ?q=medium → shots2/c5_cam_back_mobile.png
同时输出诊断 JSON（相机位置/入柱/鱼屏幕投影/中心射线遮挡/截图中心区像素统计）。
"""
import asyncio
import functools
import http.server
import json
import os
import socketserver
import sys
import threading

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.dirname(HERE)
sys.path.insert(0, HERE)
from f1_regression import Browser  # noqa: E402

OUT = os.path.join(ROOT, "shots2")

PREP_JS = r"""(async () => {
  const E = window.__evo, P = E.player, S = E.solids, T = THREE;
  const sleep = (ms) => new Promise(r => setTimeout(r, ms));
  if (!E.game.started) { E.startGame(); await sleep(500); }
  P.invuln = 1e9; P.hp = P.maxHp;
  while (P.stage < 5) E.evolve();          // 黄尾笛鲷（与用户截图同阶段）
  await sleep(350);
  P.invuln = 1e9; P.hp = P.maxHp;
  const Lof = (s) => (s.layers && s.layers.length) ? s.layers[0] : { x: s.x, z: s.z, r: s.r, y0: (s.y0 !== undefined ? s.y0 : -1e9), y1: (s.top !== undefined ? s.top : 999) };
  const f = P.f, sc = (f && f.scale) || 1;
  const H = (f && f.parts && f.parts.H) ? f.parts.H * sc : P.len * 0.4;
  const rb = P.len * 0.46, hh = H * 0.5;
  // 选一块大石（优先 zone 4 核心礁 / zone 0 沉船区，stage5 均已解锁）；选四周最空的方向真背靠
  let b = null;
  for (const s of S) {
    const L = Lof(s);
    if (!s.layers || !s.layers.length) continue;
    if (s.x * s.x + s.z * s.z > 95 * 95) continue;
    if (L.r < 2.5) continue;
    const zn = E.zoneAt ? E.zoneAt(s.x, s.z) : null;
    if (zn && (E.ZONE_STAGE[zn.kind] || 0) > P.stage) continue;      // 未解锁区会被软边界推走
    const hgt = L.y1 - L.y0;
    // 选又高又大的礁柱/大石（相机低角度时最容易被它挡住/穿入）
    if (!b || hgt * Math.min(L.r, 6) > b.score) b = { s: s, x: L.x, z: L.z, r: L.r, y0: L.y0, y1: L.y1, score: hgt * Math.min(L.r, 6) };
  }
  let bestA = 0, bestGap = -1e9;
  for (let ak = 0; ak < 24; ak++) {
    const a = ak / 24 * Math.PI * 2;
    const tx = b.x + Math.cos(a) * (b.r + rb + 0.05), tz = b.z + Math.sin(a) * (b.r + rb + 0.05);
    const ty = Math.max(E.playerMinY(tx, tz) + 0.1, Math.min((b.y0 + b.y1) * 0.5, b.y1 - 0.1));
    let mg = 1e9;
    for (const s of S) {
      if (s === b.s) continue;
      const q = Lof(s);
      if (ty - hh >= q.y1 || ty + hh <= q.y0) continue;
      const g = Math.hypot(tx - q.x, tz - q.z) - q.r - rb; if (g < mg) mg = g;
    }
    if (mg > bestGap) { bestGap = mg; bestA = a; }
  }
  const a = bestA, ca = Math.cos(a), sa = Math.sin(a);
  const px = b.x + ca * (b.r + rb + 0.05), pz = b.z + sa * (b.r + rb + 0.05);
  const py = Math.max(E.playerMinY(px, pz) + 0.1, Math.min((b.y0 + b.y1) * 0.5, b.y1 - 0.1));
  P.x = px; P.z = pz; P.y = py; P.vx = P.vy = P.vz = 0; P.tilt = 0;
  P.yaw = Math.atan2(-sa, ca);              // 面朝外 = 背靠大石
  P.invuln = 1e9; P.hp = P.maxHp; P.xp = 0;
  const cam = E.cam;
  cam.mode = 'follow'; cam.manualT = 1e9; cam.pitch = 0.08; cam.userDist = 1;
  cam.yaw = P.yaw - Math.PI / 2;            // 相机在鱼尾后方 = 朝石心方向（旧版这里会钻进石体）
  cam.occ = undefined; cam._ocx = undefined;
  cam.lx = px; cam.ly = py; cam.lz = pz;
  cam.dist = cam.baseDist || cam.dist;
  for (let i = 0; i < 8; i++) { cam.manualT = 1e9; cam.yaw = P.yaw - Math.PI / 2; await new Promise(r => requestAnimationFrame(r)); }
  window.__c5shot = { b: b, px: px, py: py, pz: pz, rb: rb, yaw: P.yaw, camYaw: cam.yaw };
  return JSON.stringify({ stage: P.stage, len: +P.len.toFixed(2), rock: { x: +b.x.toFixed(1), z: +b.z.toFixed(1), r: +b.r.toFixed(2), top: +b.y1.toFixed(1) }, player: [+px.toFixed(2), +py.toFixed(2), +pz.toFixed(2)], clear: +bestGap.toFixed(2), camYaw: +cam.yaw.toFixed(2) });
})()"""

DIAG_JS = r"""(() => {
  const E = window.__evo, P = E.player, S = E.solids, T = THREE;
  const c = E.camera, cp = c.position, cam = E.cam;
  const Lof = (s) => (s.layers && s.layers.length) ? s.layers[0] : { x: s.x, z: s.z, r: s.r, y0: (s.y0 !== undefined ? s.y0 : -1e9), y1: (s.top !== undefined ? s.top : 999) };
  let maxIn = 0, minGap = 1e9, who = null;
  for (let i = 0; i < S.length; i++) {
    const q = Lof(S[i]);
    if (cp.y < q.y0 - 0.02 || cp.y > q.y1 + 0.02) continue;
    const hd = Math.hypot(cp.x - q.x, cp.z - q.z), pen = q.r - hd, gap = hd - q.r;
    if (pen > maxIn) { maxIn = pen; who = { i: i, kind: S[i].hardCoral || S[i].hardFlora || S[i].live || (S[i].layers ? 'layer' : 'cyl'), r: q.r, hd: +hd.toFixed(2) }; }
    if (gap < minGap) minGap = gap;
  }
  const pv = new T.Vector3(P.x, P.y, P.z).project(c);
  const ndc = [+pv.x.toFixed(2), +pv.y.toFixed(2), +pv.z.toFixed(3)];
  const sandGap = cp.y - E.env.seabedY(cp.x, cp.z);
  // 屏幕中心射线：只对 zones 组（石/硬珊瑚/沉船）取最近交点
  const dir = new T.Vector3(); c.getWorldDirection(dir);
  const ray = new T.Raycaster(cp.clone(), dir.clone(), 0.05, 120);
  const zgrp = window.__zones.group; zgrp.updateMatrixWorld(true);
  const hits = ray.intersectObject(zgrp, true);
  const dPl = Math.hypot(cp.x - P.x, cp.y - P.y, cp.z - P.z);
  const first = hits.length ? hits[0] : null;
  let fk = null;
  if (first) { let o = first.object; while (o && !fk) { if (o.userData && o.userData.envGlb) fk = o.userData.envGlb; else if (o.material && o.material.name) fk = o.material.name; o = o.parent; } fk = fk || first.object.name || 'mesh'; }
  return JSON.stringify({ playerNow: [+P.x.toFixed(2), +P.y.toFixed(2), +P.z.toFixed(2)], yaw: +P.yaw.toFixed(2), camYawNow: +cam.yaw.toFixed(2), camPos: [+cp.x.toFixed(2), +cp.y.toFixed(2), +cp.z.toFixed(2)], distToPlayer: +dPl.toFixed(2),
    camIn: +maxIn.toFixed(3), minGap: +minGap.toFixed(2), who: who, sandGap: +sandGap.toFixed(2),
    fishNdc: ndc, fishOnScreen: Math.abs(pv.x) < 0.95 && Math.abs(pv.y) < 0.95 && pv.z < 1,
    centerRayFirst: first ? { d: +first.distance.toFixed(2), kind: fk, beforeFish: first.distance < dPl - 0.5 } : null,
    occLim: cam.occLim, occDist: cam.occDist, camDist: cam.dist });
})()"""


def serve(root):
    class H(http.server.SimpleHTTPRequestHandler):
        def log_message(self, *a):
            pass

    class Q(socketserver.ThreadingTCPServer):
        allow_reuse_address = True

    srv = Q(("127.0.0.1", 0), functools.partial(H, directory=root))
    threading.Thread(target=srv.serve_forever, daemon=True).start()
    return srv, srv.server_address[1]


async def wait_boot(b):
    t = 0
    while t < 80:
        ok = await b.ev("!!(window.__evo && window.__zones && (window.__glbReady + window.__glbFailed) >= 34 && window.__envGlb && (window.__envGlb.ready + window.__envGlb.failed) >= (window.__envGlb.total || 11))")
        if ok is True:
            return True
        await asyncio.sleep(0.25)
        t += 0.25
    return False


async def shoot(base, w, h, q, out, tag):
    b = Browser(w, h, tag)
    await b.start()
    try:
        await b.goto(base + "?q=" + q)
        boot = await wait_boot(b)
        await asyncio.sleep(0.6)
        prep = await b.ev(PREP_JS)
        await asyncio.sleep(1.2)
        # 保持手动方位，避免 follow 自动回正
        await b.ev("(() => { const E=window.__evo; E.cam.manualT=1e9; E.cam.yaw = E.player.yaw - Math.PI/2; return 1; })()")
        await asyncio.sleep(0.25)
        diag = await b.ev(DIAG_JS)
        await b.shot(out)
        errs = list(b.errs) + list(b.console_errors)
        return {"boot": boot, "prep": prep, "diag": diag, "errors": errs[:5], "out": out}
    finally:
        await b.close()


def main():
    os.makedirs(OUT, exist_ok=True)
    srv, port = serve(ROOT)
    base = f"http://127.0.0.1:{port}/index.html"
    res = {}
    for nm, w, h, q in (("desktop", 1280, 800, "high"), ("mobile", 390, 844, "medium")):
        out = os.path.join(OUT, f"c5_cam_back_{nm}.png")
        r = asyncio.run(shoot(base, w, h, q, out, "c5-shot-" + nm))
        res[nm] = r
        print(nm, json.dumps({k: r[k] for k in ("boot", "prep", "diag", "errors")}, ensure_ascii=False))
    with open(os.path.join(OUT, "c5_cam_back.json"), "w") as f:
        json.dump(res, f, ensure_ascii=False, indent=1)
    try:
        from PIL import Image
        for nm in res:
            p = res[nm]["out"]
            im = Image.open(p).convert("RGB")
            W, H = im.size
            px = im.load()
            # 中心 40% 区域亮度/近黑占比（石内壁遮屏时近黑占比会明显升高）
            x0, x1, y0, y1 = int(W * 0.3), int(W * 0.7), int(H * 0.3), int(H * 0.7)
            n = dark = 0; s = 0.0
            for y in range(y0, y1, 3):
                for x in range(x0, x1, 3):
                    r, g, b = px[x, y]; L = 0.2126 * r + 0.7152 * g + 0.0722 * b
                    s += L; n += 1
                    if L < 18:
                        dark += 1
            print(nm, "center meanL=%.1f dark<18=%.3f" % (s / n, dark / n))
    except Exception as e:  # noqa: BLE001
        print("pil stats err", e)
    bad = False
    for nm, r in res.items():
        d = r.get("diag") or {}
        if not r.get("boot") or r.get("errors") or d.get("camIn", 9) > 0.02 or (d.get("centerRayFirst") or {}).get("beforeFish"):
            bad = True
    return 1 if bad else 0


if __name__ == "__main__":
    sys.exit(main())
