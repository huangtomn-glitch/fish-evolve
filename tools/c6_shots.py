#!/usr/bin/env python3
"""c6_shots.py —— 用户视角截图（修复后）：「玩家背靠沉船 / 大石」时相机不穿进石内壁、鱼在屏、中心无石内壁遮屏。

桌面 1280×800 ?q=high → shots2/c6_back_desktop.png  （黄尾笛鲷 stage5 背靠沉船：真实沉船体素碰撞 + 相机最终防遮挡）
手机 390×844 ?q=medium → shots2/c6_back_mobile.png  （背靠核心礁大石：相机在石体一侧被保守体/整线防遮挡拉近）
另输出诊断 JSON（相机位置/入柱/鱼屏幕投影/中心射线遮挡/中心区像素统计）。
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

PREP_COMMON = r"""
  const E = window.__evo, P = E.player, S = E.solids, T = THREE;
  const sleep = (ms) => new Promise(r => setTimeout(r, ms));
  if (!E.game.started) { E.startGame(); await sleep(500); }
  P.invuln = 1e9; P.hp = P.maxHp;
  while (P.stage < 5) E.evolve();          // 黄尾笛鲷（与用户截图同阶段）
  await sleep(350);
  P.invuln = 1e9; P.hp = P.maxHp; P.xp = 0;
  const Lof = (s) => (s.layers && s.layers.length) ? s.layers[0] : { x: s.x, z: s.z, r: s.r, y0: (s.y0 !== undefined ? s.y0 : -1e9), y1: (s.top !== undefined ? s.top : 999) };
  const f = P.f, sc = (f && f.scale) || 1;
  const H = (f && f.parts && f.parts.H) ? f.parts.H * sc : P.len * 0.4;
  const rb = P.len * 0.46, hh = H * 0.5;
"""
PREP_TAIL = r"""
  let bestA = 0, bestGap = -1e9;
  for (let ak = 0; ak < 24; ak++) {
    const a = ak / 24 * Math.PI * 2;
    const tx = b.x + Math.cos(a) * (b.r + rb + gap0), tz = b.z + Math.sin(a) * (b.r + rb + gap0);
    const ty = Math.max(E.playerMinY(tx, tz) + 0.15, Math.min(b.yTop, b.y1 - 0.05), b.yFloor === undefined ? -1e9 : b.yFloor);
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
  const px = b.x + ca * (b.r + rb + gap0), pz = b.z + sa * (b.r + rb + gap0);
  const py = Math.max(E.playerMinY(px, pz) + 0.15, Math.min(b.yTop, b.y1 - 0.05), b.yFloor === undefined ? -1e9 : b.yFloor);
  P.x = px; P.z = pz; P.y = py; P.vx = P.vy = P.vz = 0; P.tilt = 0;
  P.yaw = Math.atan2(-sa, ca);              // 面朝外 = 背靠石/沉船
  P.invuln = 1e9; P.hp = P.maxHp; P.xp = 0;
  const cam = E.cam;
  cam.mode = 'follow'; cam.manualT = 1e9; cam.pitch = 0.10; cam.userDist = 1;
  cam.yaw = P.yaw - Math.PI / 2;            // 相机在鱼尾后方 = 朝石/沉船方向（旧版这里会钻进石体）
  cam.occ = undefined; cam._ocx = undefined;
  cam.lx = px; cam.ly = py; cam.lz = pz;
  cam.dist = cam.baseDist || cam.dist;
  for (let i = 0; i < 10; i++) { cam.manualT = 1e9; cam.yaw = P.yaw - Math.PI / 2; await new Promise(r => requestAnimationFrame(r)); }
  return JSON.stringify({ stage: P.stage, len: +P.len.toFixed(2), rock: { x: +b.x.toFixed(1), z: +b.z.toFixed(1), r: +b.r.toFixed(2), top: +b.y1.toFixed(1), kind: b.kind }, player: [+px.toFixed(2), +py.toFixed(2), +pz.toFixed(2)], clear: +bestGap.toFixed(2), camYaw: +cam.yaw.toFixed(2) });
})()"""

# 桌面：背靠沉船（取船体体素碰撞里最高的一格：桅杆/帆桁一带；贴船壳外侧悬停，镜头在鱼尾-船体之间）
PREP_WRECK = "(async () => {" + PREP_COMMON + r"""
  const cs = S.filter(s => s.c6 === 'wreck');
  cs.sort((a, b) => b.top - a.top);
  let b = null;
  for (const s of cs) {
    // 选船壳/甲板边一带（top 在 -4.2..-2.6m：水线以上船壳/甲板/栏杆）且靠近船体中心（非断桅远端）
    if (s.top > -2.6 || s.top < -4.2) continue;
    if (Math.hypot(s.x - 38, s.z - 55) > 9) continue;
    b = { s: s, x: s.x, z: s.z, r: s.r, y0: -1e9, y1: s.top, yTop: s.top - 0.25, kind: 'wreck-cell' };
    break;
  }
  const gap0 = 0.10;
""" + PREP_TAIL

# 手机：背靠核心礁大石（core 区内最大的活石/硬珊瑚）
PREP_ROCK = "(async () => {" + PREP_COMMON + r"""
  let b = null;
  for (const s of S) {
    const L = Lof(s);
    if (!s.layers || !s.layers.length || s.c6) continue;      // c5 全高保守圆柱（活石/glb 石/硬珊瑚/小石）
    if (s.x * s.x + s.z * s.z > 60 * 60) continue;
    if (L.r < 2.2) continue;
    const zn = E.zoneAt ? E.zoneAt(s.x, s.z) : null;
    if (zn && (E.ZONE_STAGE[zn.kind] || 0) > P.stage) continue;
    const hgt = L.y1 - L.y0;
    if (!b || hgt * Math.min(L.r, 6) > b.score) { b = { s: s, x: L.x, z: L.z, r: L.r, y0: L.y0, y1: L.y1, yTop: Math.min((L.y0 + L.y1) * 0.55, L.y1 - 0.1), kind: s.hardCoral || s.hardFlora || s.live || 'layer', score: hgt * Math.min(L.r, 6) }; }
  }
  const gap0 = 0.05;
""" + PREP_TAIL

DIAG_JS = r"""(() => {
  const E = window.__evo, P = E.player, S = E.solids, T = THREE;
  const c = E.camera, cp = c.position, cam = E.cam;
  const Lof = (s) => (s.layers && s.layers.length) ? s.layers[0] : { x: s.x, z: s.z, r: s.r, y0: (s.y0 !== undefined ? s.y0 : -1e9), y1: (s.top !== undefined ? s.top : 999) };
  let maxIn = 0, minGap = 1e9, who = null;
  for (let i = 0; i < S.length; i++) {
    const q = Lof(S[i]);
    if (cp.y < q.y0 - 0.02 || cp.y > q.y1 + 0.02) continue;
    const hd = Math.hypot(cp.x - q.x, cp.z - q.z), pen = q.r - hd, gap = hd - q.r;
    if (pen > maxIn) { maxIn = pen; who = { i: i, kind: S[i].c6 || S[i].hardCoral || S[i].hardFlora || S[i].live || (S[i].layers ? 'layer' : 'cyl'), r: q.r, hd: +hd.toFixed(2) }; }
    if (gap < minGap) minGap = gap;
  }
  const pv = new T.Vector3(P.x, P.y, P.z).project(c);
  const ndc = [+pv.x.toFixed(2), +pv.y.toFixed(2), +pv.z.toFixed(3)];
  const sandGap = cp.y - E.env.seabedY(cp.x, cp.z);
  const dir = new T.Vector3(); c.getWorldDirection(dir);
  const ray = new T.Raycaster(cp.clone(), dir.clone(), 0.05, 120);
  ray.camera = c;
  const dPl = Math.hypot(cp.x - P.x, cp.y - P.y, cp.z - P.z);
  // 屏幕中心 9 条射线（中心+8 邻域 1°）对全场景硬网格（dsfHard + zones + wreck）取最近交点
  let firstAny = null;
  for (let k = 0; k < 9; k++) {
    const ox = (k % 3 - 1) * 0.03, oy = ((k / 3 | 0) - 1) * 0.03;
    const d2 = dir.clone(); d2.x += ox; d2.y += oy; d2.normalize();
    ray.set(cp.clone(), d2);
    const h = ray.intersectObject(E.scene, true).filter(x => { let o = x.object; while (o) { if (o.userData && (o.userData.dsfHard || o.userData.envGlb || o.name === 'wreck_lo' || o.name === 'envRockInst' || /^envRockInst_/.test(o.name || ''))) return true; if (o.isInstancedMesh && o.material && /^flora_(rock|coral_(branch|brain|table|tube))/.test(o.material.name || '')) return true; o = o.parent; } return false; });
    if (h.length && (!firstAny || h[0].distance < firstAny.distance)) firstAny = h[0];
  }
  let fk = null;
  if (firstAny) { let o = firstAny.object; while (o && !fk) { if (o.userData && o.userData.envGlb) fk = o.userData.envGlb; else if (o.userData && o.userData.dsfHard) fk = o.userData.dsfHard; else if (o.material && o.material.name) fk = o.material.name; o = o.parent; } fk = fk || firstAny.object.name || 'mesh'; }
  return JSON.stringify({ playerNow: [+P.x.toFixed(2), +P.y.toFixed(2), +P.z.toFixed(2)], yaw: +P.yaw.toFixed(2), camYawNow: +cam.yaw.toFixed(2), camPos: [+cp.x.toFixed(2), +cp.y.toFixed(2), +cp.z.toFixed(2)], distToPlayer: +dPl.toFixed(2),
    camIn: +maxIn.toFixed(3), minGap: +minGap.toFixed(2), who: who, sandGap: +sandGap.toFixed(2),
    fishNdc: ndc, fishOnScreen: Math.abs(pv.x) < 0.95 && Math.abs(pv.y) < 0.95 && pv.z < 1,
    centerRayFirst: firstAny ? { d: +firstAny.distance.toFixed(2), kind: fk, beforeFish: firstAny.distance < dPl - 0.5 } : null,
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


async def shoot(base, w, h, q, out, tag, prep_js):
    b = Browser(w, h, tag)
    await b.start()
    try:
        await b.goto(base + "?q=" + q)
        boot = await wait_boot(b)
        await asyncio.sleep(0.6)
        prep = await b.ev(prep_js)
        await asyncio.sleep(1.2)
        await b.ev("(() => { const E=window.__evo; E.cam.manualT=1e9; E.cam.yaw = E.player.yaw - Math.PI/2; return 1; })()")
        await asyncio.sleep(0.3)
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
    for nm, w, h, q, prep in (("desktop", 1280, 800, "high", PREP_WRECK), ("mobile", 390, 844, "medium", PREP_ROCK)):
        out = os.path.join(OUT, f"c6_back_{nm}.png")
        r = asyncio.run(shoot(base, w, h, q, out, "c6-shot-" + nm, prep))
        res[nm] = r
        print(nm, json.dumps({k: r[k] for k in ("boot", "prep", "diag", "errors")}, ensure_ascii=False))
    with open(os.path.join(OUT, "c6_back.json"), "w") as f:
        json.dump(res, f, ensure_ascii=False, indent=1)
    stats = {}
    try:
        from PIL import Image
        for nm in res:
            p = res[nm]["out"]
            im = Image.open(p).convert("RGB")
            W, H = im.size
            px = im.load()
            x0, x1, y0, y1 = int(W * 0.3), int(W * 0.7), int(H * 0.3), int(H * 0.7)
            n = dark = 0
            s = 0.0
            for y in range(y0, y1, 3):
                for x in range(x0, x1, 3):
                    r, g, b = px[x, y]
                    L = 0.2126 * r + 0.7152 * g + 0.0722 * b
                    s += L
                    n += 1
                    if L < 18:
                        dark += 1
            stats[nm] = {"centerMeanL": round(s / n, 1), "centerDark18": round(dark / n, 3), "size": [W, H]}
            print(nm, "center meanL=%.1f dark<18=%.3f" % (s / n, dark / n))
    except Exception as e:  # noqa: BLE001
        print("pil stats err", e)
    with open(os.path.join(OUT, "c6_back.json"), "w") as f:
        json.dump({"res": res, "stats": stats}, f, ensure_ascii=False, indent=1)
    bad = False
    for nm, r in res.items():
        d = r.get("diag") or {}
        if not r.get("boot") or r.get("errors") or d.get("camIn", 9) > 0.02 or (d.get("centerRayFirst") or {}).get("beforeFish") or not d.get("fishOnScreen"):
            print("SHOT CHECK FAIL", nm, json.dumps(d, ensure_ascii=False)[:400])
            bad = True
    print("OK" if not bad else "BAD")


if __name__ == "__main__":
    main()
