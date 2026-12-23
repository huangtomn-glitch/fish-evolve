#!/usr/bin/env python3
"""cam1_probe.py —— 相机跟头探针（真实页面 + 真实键盘/pointer 事件 + GPU headless Chrome）

用法（仓库根目录）:
  python3 tools/cam1_probe.py --tag before [--mobile] [--shots]
输出:
  shots2/cam1_probe_<tag>.json  原始数据（stage 0/20 桌面 + 手机 390×844）
  shots2/cam1_probe_<tag>.md    实测表
  --shots: shots2/cam1_turn.png（2×2：stage0 直行前 / 按↺1.0s 后 / stage20 同）
测什么（真实 index.html?q=high，停刷鱼/事件，按 game.time 计时）:
  A  turnOnly  : 只按 ↺ 1.0s → 玩家 yaw 变化 vs 相机 cam.yaw / 几何 azimuth 变化（同向？比例？）+ 松手追平时间
  A2 turnRight : 只按 ↻ 1.0s（反向，防转反）
  B  fwTurn    : ▲+↺ 1.0s（前进中转向）同样量比例 + 位移
  C  dragFree  : 真实右键拖拽 → 拖拽中不被抢 / 松手 2s 内自由视角漂移 / 之后渐回追平
  D  lock      : 锁定 18m 外目标 → 追近 + 相机在鱼尾后方看向目标（夹角）
  E  sixKeys   : 手机六键（↺ ↻ ▲ ▼ 升 降）长按 0.4s 各自响应
  mobile touchDrag: 双指拖拽 2s 内不被抢、之后渐回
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

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.dirname(HERE)
sys.path.insert(0, HERE)
sys.path.insert(0, os.path.join(ROOT, "tests"))
from f1_regression import Browser  # noqa: E402


def serve(root):
    class H(http.server.SimpleHTTPRequestHandler):
        def log_message(self, *a):
            pass
    handler = functools.partial(H, directory=root)

    class Q(socketserver.ThreadingTCPServer):
        allow_reuse_address = True
    srv = Q(("127.0.0.1", 0), handler)
    threading.Thread(target=srv.serve_forever, daemon=True).start()
    return srv, srv.server_address[1]


async def wait_boot(b, timeout=80):
    t = 0.0
    while t < timeout:
        ok = await b.ev("!!(window.__evo && window.__zones && (window.__glbReady + window.__glbFailed) >= 34 "
                        "&& window.__envGlb && (window.__envGlb.ready + window.__envGlb.failed) >= (window.__envGlb.total || 11))")
        if ok is True:
            return True
        await asyncio.sleep(0.25)
        t += 0.25
    return False


async def run_session(base, js, cfg, tag, w, h, q):
    b = Browser(w, h, "cam1-" + tag)
    await b.start()
    try:
        await b.goto(base + "?q=" + q)
        boot = await wait_boot(b)
        await asyncio.sleep(1.0)
        await b.ev("window.__cam1Cfg = " + json.dumps(cfg))
        t0 = time.time()
        res = await b.ev(js)
        el = round(time.time() - t0, 1)
        if not isinstance(res, dict):
            res = {"__err": str(res)[:500]}
        errs = list(b.errs) + list(b.console_errors)
        try:
            pe = await b.ev("JSON.stringify(window.__errs||[])")
            if isinstance(pe, str):
                pe = json.loads(pe)
            errs += list(pe or [])
        except Exception:
            pass
        return {"boot": boot, "elapsed": el, "res": res, "errors": errs[:12]}
    finally:
        try:
            await b.close()
        except Exception:
            pass


def fmt(v):
    if v is None:
        return "—"
    if isinstance(v, float):
        return f"{v:.2f}".rstrip("0").rstrip(".")
    return str(v)


def pct(v):
    return "—" if v is None else f"{v:+.0%}"


def turn_row(st, ln, name, r):
    if not r:
        return []
    return ["| {} | {} | {} | {} | {} | {} | {} | {} | {} | {} | {}".format(
        st, fmt(ln), name, fmt(r.get("dyaw")), fmt(r.get("dcamYaw")), fmt(r.get("dazGeo")),
        pct(r.get("ratioCam")), pct(r.get("ratioAz")), "是" if r.get("sameDir") else "否",
        fmt(r.get("convT")), fmt(r.get("lagMaxDuring")))]


def md_table(stages):
    L = ["| stage | len | 测试 | Δyaw | ΔcamYaw | Δazimuth(几何) | Δcam/Δyaw | Δaz/Δyaw | 同向 | 松手追平(s) | 按住时最大滞后(rad) |",
         "|---|---|---|---|---|---|---|---|---|---|---|"]
    for s in stages:
        st = s.get("stage")
        ln = s.get("len")
        L += turn_row(st, ln, "A 只按↺ 1.0s", s.get("A_turnOnly"))
        L += turn_row(st, ln, "A2 只按↻ 1.0s", s.get("A2_turnRight"))
        br = s.get("B_fwTurn")
        if br:
            L += turn_row(st, ln, "B ▲+↺ 1.0s", br)
            L.append("| {} | {} | B 位移(m) | {} |".format(st, fmt(ln), fmt(br.get("disp"))))
        d = s.get("C_dragFree")
        if d:
            L.append("| {} | {} | C 拖拽 Δcam={} (期望 {}) / 2s 内漂移={} / 松手后返回 lag={} | | | | | | | | | {} |".format(
                st, fmt(ln), fmt(d.get("dragCamDelta")), fmt(d.get("dragExpect")), fmt(d.get("driftWithin2s")), fmt(d.get("backLagAbs")), ""))
        lk = s.get("D_lock")
        if lk:
            L.append("| {} | {} | D 锁定: 距离 {}→{} 追近={} 相机看目标夹角={}rad 跟随最大滞后={} | | | | | | | | | {} |".format(
                st, fmt(ln), fmt(lk.get("d0")), fmt(lk.get("d1")), "是" if lk.get("closer") else "否",
                fmt(lk.get("camBehindToTargetRad")), fmt(lk.get("lagMax")), ""))
        fo = s.get("F_orbit")
        if fo:
            L.append("| {} | {} | F 固定视角(orbit)按↺ 0.6s: Δyaw={} ΔcamYaw={} 视角保持自由={} / 切回跟随追平={}s | | | | | | | | | {} |".format(
                st, fmt(ln), fmt(fo.get("dyaw")), fmt(fo.get("dcamYaw")), "是" if fo.get("stayedFree") else "否", fmt(s.get("F_backToFollow")), ""))
        gt = s.get("G_pitchThenTurn")
        if gt:
            L += turn_row(st, ln, "G 按r调俯仰(Δpitch=%s)后立刻↺ 1.0s" % fmt(gt.get("pitchDelta")), gt)
        sk = s.get("E_sixKeys")
        if sk:
            L.append("| {} | {} | E 六键: {} | | | | | | | | | {} |".format(
                st, fmt(ln), json.dumps(sk, ensure_ascii=False), ""))
    return "\n".join(L)


async def run_shots(base, tag):
    """2×2 前后图：stage0 / stage20，直行静止（before）→ 按住 ↺ 1.0s 后（after）。"""
    from PIL import Image, ImageDraw
    import io as _io
    shots_js_setup = r"""
    (async (cfg) => {
      const E = window.__evo, P = E.player, G = E.game, W = E.WORLD, cam = E.cam;
      const sleep = (ms) => new Promise(r => setTimeout(r, ms));
      const raf = () => new Promise(r => requestAnimationFrame(r));
      if (!G.started) { E.startGame(); await sleep(700); }
      while (P.stage < cfg.stage) { E.evolve(); await sleep(70); }
      await sleep(1500);
      G.spawnT = 1e9; G.predT = 1e9; G.eventT = 1e9; G.pickupT = 1e9; P.invuln = 1e9; P.hp = P.maxHp;
      for (const f of E.fishSys.list.slice()) if (f !== P.f) E.fishSys.remove(f);
      const zs = E.zoneList() || []; let best = null, bs = null;
      for (let x = -W.halfW + 26; x <= W.halfW - 26; x += 8) for (let z = -W.halfD + 26; z <= W.halfD - 26; z += 8) {
        let ok = true;
        for (const zn of zs) { if (E.zoneNeed(zn) > P.stage && Math.hypot(x - zn.x, z - zn.z) < zn.r + 14) { ok = false; break; } }
        if (!ok) continue;
        let dmin = 1e9;
        for (const s of E.solids) { if (Math.abs(s.x - x) > 80 || Math.abs(s.z - z) > 80) continue; const d = Math.hypot(s.x - x, s.z - z) - s.r; if (d < dmin) dmin = d; }
        const c = { x: x, z: z, clear: dmin, sb: E.env.seabedY(x, z) };
        if (!best || dmin > best.clear) best = c;
        if (c.sb <= 0.5 && (!bs || dmin > bs.clear)) bs = c;
      }
      const sp = bs || best;
      const sc = P.f.scale || 1, parts = P.f.parts || {}; const H = parts.H ? parts.H * sc : P.len * 0.4;
      const y = Math.min(W.yMax - 3.5, Math.max(24, E.playerMinY(sp.x, sp.z) + H * 0.5 + 3));
      P.x = sp.x; P.z = sp.z; P.y = y; P.vx = P.vy = P.vz = 0; P.yaw = 0; P.tilt = 0;
      cam.mode = 'follow'; cam.userDist = 1; cam.manualT = -9; cam.pitch = 0.15;
      for (let i = 0; i < 300; i++) { await raf(); G.spawnT = 1e9; G.predT = 1e9; G.eventT = 1e9; G.pickupT = 1e9;
        const want = P.yaw - Math.PI / 2; let d = cam.yaw - want; while (d > Math.PI) d -= 2 * Math.PI; while (d < -Math.PI) d += 2 * Math.PI;
        if (Math.abs(d) < 0.03) break; }
      return JSON.stringify({ yaw: +P.yaw.toFixed(3), camYaw: +cam.yaw.toFixed(3) });
    })(window.__cam1ShotsCfg || {})
    """
    shots_js_turn = r"""
    (async () => {
      const E = window.__evo, P = E.player, G = E.game, cam = E.cam;
      const raf = () => new Promise(r => requestAnimationFrame(r));
      const yaw0 = P.yaw, cam0 = cam.yaw, t0 = G.time;
      window.dispatchEvent(new KeyboardEvent('keydown', { key: 'a', code: 'KeyA', bubbles: true }));
      for (let i = 0; i < 400; i++) { await raf(); G.spawnT = 1e9; G.predT = 1e9; G.eventT = 1e9; G.pickupT = 1e9; if (G.time - t0 >= 1.0) break; }
      window.dispatchEvent(new KeyboardEvent('keyup', { key: 'a', code: 'KeyA', bubbles: true }));
      return JSON.stringify({ dyaw: +(P.yaw - yaw0).toFixed(3), dcam: +(cam.yaw - cam0).toFixed(3), yaw: +P.yaw.toFixed(3), camYaw: +cam.yaw.toFixed(3) });
    })()
    """
    b = Browser(1280, 800, "cam1-shots-" + tag)
    await b.start()
    imgs = []
    try:
        await b.goto(base + "?q=high")
        await wait_boot(b)
        await asyncio.sleep(1.0)
        for st in (0, 20):
            await b.ev("window.__cam1ShotsCfg = " + json.dumps({"stage": st}))
            r1 = await b.ev(shots_js_setup)
            print("shots setup stage%d: %s" % (st, r1), flush=True)
            await asyncio.sleep(0.4)
            s1 = await b.call("Page.captureScreenshot", format="png")
            imgs.append(("stage%d before" % st, s1["data"]))
            r2 = await b.ev(shots_js_turn)
            print("shots turn  stage%d: %s" % (st, r2), flush=True)
            await asyncio.sleep(0.25)
            s2 = await b.call("Page.captureScreenshot", format="png")
            imgs.append(("stage%d after ↺ 1.0s  %s" % (st, r2), s2["data"]))
        errs = list(b.errs) + list(b.console_errors)
        print("shots errors:", errs[:5])
    finally:
        try:
            await b.close()
        except Exception:
            pass
    tiles = []
    for cap, d in imgs:
        im = Image.open(_io.BytesIO(__import__("base64").b64decode(d))).convert("RGB")
        dr = ImageDraw.Draw(im)
        dr.rectangle([0, 0, 620, 26], fill=(0, 0, 0))
        dr.text((8, 7), cap, fill=(255, 255, 255))
        tiles.append(im)
    w, h = tiles[0].size
    sheet = Image.new("RGB", (w * 2, h * 2))
    for i, im in enumerate(tiles):
        sheet.paste(im, ((i % 2) * w, (i // 2) * h))
    out = os.path.join(ROOT, "shots2", "cam1_turn.png")
    os.makedirs(os.path.dirname(out), exist_ok=True)
    sheet.save(out)
    for i, (cap, _) in enumerate(imgs):
        im = tiles[i]
        im.save(os.path.join(ROOT, "shots2", "cam1_turn_%d.png" % i))
    print("saved:", out)


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--tag", default="before")
    ap.add_argument("--stages", default="0,20")
    ap.add_argument("--mobile", action="store_true")
    ap.add_argument("--mobile-stages", default="0,20")
    ap.add_argument("--desktop-only", action="store_true")
    ap.add_argument("--mobile-only", action="store_true")
    ap.add_argument("--shots", action="store_true")
    ap.add_argument("--shots-only", action="store_true")
    ap.add_argument("--out", default=None)
    a = ap.parse_args()
    out = a.out or os.path.join(ROOT, "shots2", "cam1_probe_%s.json" % a.tag)
    js = open(os.path.join(HERE, "cam1_probe_js.js"), encoding="utf-8").read()
    srv, port = serve(ROOT)
    base = "http://127.0.0.1:%d/index.html" % port
    stages = [int(x) for x in a.stages.split(",") if x.strip() != ""]
    mstages = [int(x) for x in a.mobile_stages.split(",") if x.strip() != ""]
    data = {"tag": a.tag, "stages": [], "mobile": None, "sessions": []}
    try:
        if a.shots or a.shots_only:
            asyncio.run(run_shots(base, a.tag))
        if a.shots_only:
            return
        if not a.mobile_only:
            cfg = {"stages": stages, "mobile": False}
            print("desktop session start (stages=%s)..." % stages, flush=True)
            r = asyncio.run(run_session(base, js, cfg, a.tag + "-d", 1280, 800, "high"))
            print("desktop session done in %ss boot=%s errors=%s" % (r.get("elapsed"), r.get("boot"), r.get("errors")), flush=True)
            res = r["res"]
            data["stages"] = res.get("stages") or []
            data["sessions"].append({"kind": "desktop", "boot": r.get("boot"), "elapsed": r.get("elapsed"), "errors": r.get("errors"), "res_err": res.get("__err")})
            if res.get("__err"):
                print("DESKTOP ERR:", res.get("__err"), flush=True)
        if a.mobile:
            cfg = {"stages": mstages, "mobile": True, "touchDrag": True, "touchDragStage": 0}
            print("mobile session start (stages=%s)..." % mstages, flush=True)
            r = asyncio.run(run_session(base, js, cfg, a.tag + "-m", 390, 844, "medium"))
            print("mobile session done in %ss boot=%s errors=%s" % (r.get("elapsed"), r.get("boot"), r.get("errors")), flush=True)
            res = r["res"]
            data["mobile"] = {"stages": res.get("stages"), "touchDrag": (res.get("mobile") or {}).get("touchDrag")}
            data["sessions"].append({"kind": "mobile", "boot": r.get("boot"), "elapsed": r.get("elapsed"), "errors": r.get("errors"), "res_err": res.get("__err")})
            if res.get("__err"):
                print("MOBILE ERR:", res.get("__err"), flush=True)
    finally:
        srv.shutdown()
    os.makedirs(os.path.dirname(out), exist_ok=True)
    json.dump(data, open(out, "w", encoding="utf-8"), ensure_ascii=False, indent=1)
    md = "# cam1 probe (%s)\n\n" % a.tag + md_table(data["stages"])
    if data.get("mobile"):
        md += "\n\n## mobile (390×844)\n\n" + md_table(data["mobile"].get("stages") or [])
        md += "\n\ntouchDrag: `" + json.dumps(data["mobile"].get("touchDrag"), ensure_ascii=False) + "`"
    open(out[:-5] + ".md", "w", encoding="utf-8").write(md + "\n")
    print(md)
    print("saved:", out, flush=True)


if __name__ == "__main__":
    main()
