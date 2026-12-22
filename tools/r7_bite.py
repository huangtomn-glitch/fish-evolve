#!/usr/bin/env python3
"""r7_bite.py —— r7 验收：真实张嘴咬合四阶段逐帧 + uJaw/lunge/puff 曲线 + 血雾颜色均值 + NPC 掠食者曲线。

真实 index.html + CDP headless（ANGLE Metal）。停 rAF 后手动按 0.04s 子步推进（游戏 dt 上限 0.05），每 0.08s 截一帧共 10 帧：
  f00 e≈0.00 预备大张 → f01 .08 → f02 .16 扑咬合口 → f03 .24 闭合/咀嚼 → f04 .32 → f05 .40 咀嚼② → f06 .48 吞下 → f07 .56 喉部膨大 → f08 .64 → f09 .72
用法（仓库根目录起 http 服务）：
  python3 tools/r7_bite.py --url http://127.0.0.1:8837/index.html?q=high [--mobile] [--tag ""]
输出：shots2/r7_bite_f00..f09.png + shots2/r7_bite_strip.png + shots2/r7_bite.json（手机：r7_bite_m_*）。
"""
import argparse, asyncio, base64, json, os, subprocess, sys, time, urllib.request

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.dirname(HERE)
CHROME = os.environ.get("CHROME") or os.path.expanduser(
    "~/.hermes/tools/chromium-1208/chrome-mac-arm64/Google Chrome for Testing.app/Contents/MacOS/Google Chrome for Testing")
EXTRA = ["--use-angle=metal", "--ignore-gpu-blocklist", "--enable-gpu-rasterization"]

PREP_JS = r"""(async () => {
  const E = window.__evo, P = E.player, s = ms => new Promise(r => setTimeout(r, ms));
  E.startGame(); await s(500);
  E.game.spawnT = 1e9; E.game.pickupT = 1e9; E.game.eventT = 1e9;
  for (let i = 0; i < 12 && P.f && P.f.kind !== 'grouper'; i++) { E.evolve(); await s(140); }
  await s(1700);                                    // 等 evoZoom（1s）结束 + 相机稳定
  for (const f of E.fishSys.list.slice()) if (f !== P.f) E.fishSys.remove(f);
  const g0 = E.spawnAt('grouper', 1, P.x - 30, P.y, 1, P.z);
  const c0 = E.spawnAt('clown', 1, P.x - 46, P.y + 1, 1, P.z);
  await s(1000);
  const prewarm = { grouper: !!(g0 && g0.glb), clown: !!(c0 && c0.glb) };
  if (g0) E.fishSys.remove(g0); if (c0) E.fishSys.remove(c0);
  for (const f of E.fishSys.list.slice()) if (f !== P.f) E.fishSys.remove(f);
  P.invuln = 1e9; P.x = 26; P.z = 16; P.y = E.env.seabedY(26, 16) + 5.2; P.vx = P.vy = P.vz = 0; P.yaw = 0; P.dir = 1; P.tilt = 0;
  E.cam.mode = 'orbit'; E.cam.yaw = 0.42; E.cam.pitch = 0.14; E.cam.userDist = 0.58; E.cam.lx = P.x; E.cam.ly = P.y; E.cam.lz = P.z;
  await s(800);
  return JSON.stringify({ kind: P.f.kind, len: +P.len.toFixed(3), glb: !!P.f.glb, jaw: !!P.f.jaw,
    biteU: !!(P.f.glb && P.f.glb.wave && P.f.glb.wave.bite), waveKeys: P.f.glb ? Object.keys(P.f.glb.wave) : [],
    prewarm: prewarm, p: [P.x, +P.y.toFixed(2), P.z], camDist: +E.cam.dist.toFixed(2) });
})()"""

HARNESS = r"""
(function () {
  if (window.__R7) return 'already';
  const R = window.__R7 = { t: 0, t0: 0 };
  window.requestAnimationFrame = function (cb) { window.__r7cb = cb; return 0; };
  R.step = function (dt) {
    const cb = window.__r7cb; if (!cb) return false;
    window.__r7cb = null;
    if (!R.t0) R.t0 = performance.now();
    R.t += dt * 1000;
    cb(R.t0 + R.t);
    return !!window.__r7cb;
  };
  R.sample = function () {
    const E = window.__evo, P = E.player, f = P.f, w = f && f.glb && f.glb.wave, b = w && w.bite ? w.bite.value : null;
    const pre = window.__prey;
    return {
      t: +R.t.toFixed(3), biteT: f ? +(+f._biteT || 0).toFixed(3) : null, jaw: f && f.jaw ? +f.jaw.value.toFixed(3) : null,
      lunge: b ? +b.x.toFixed(3) : null, puff: b ? +b.y.toFixed(3) : null, gill: b ? +b.z.toFixed(3) : null,
      rootOffL: f ? +((f.root.position.x - P.x) / Math.max(0.001, P.len)).toFixed(4) : null,
      kick: +(P.biteKick || 0).toFixed(3), chomp: +(P.chomp || 0).toFixed(3), halfH: +E.view.halfH.toFixed(3),
      prey: pre && pre.root ? { scale: +(pre.root.scale.x / (pre.scale || 1)).toFixed(3), rotZ: +pre.root.rotation.z.toFixed(3),
        flash: +(pre.flash || 0).toFixed(3), state: pre.state, d: +Math.hypot(pre.x - P.x, pre.y - P.y, pre.z - P.z).toFixed(3) } : null,
      fx: E.fxInfo()
    };
  };
  R.pinStep = function (dt) {
    const E = window.__evo, P = E.player, pin = window.__pin;
    if (pin) {
      P.x = pin.px; P.y = pin.py; P.z = pin.pz; P.vx = P.vy = P.vz = 0; P.yaw = 0; P.dir = 1; P.tilt = 0;
      if (pin.prey) {
        const f = pin.prey;
        f.x = pin.qx; f.y = pin.py; f.z = pin.pz; f.laneY = pin.py; f.laneZ = pin.pz; f.speed = 0; f.baseSpeed = 0; f.dir = 1; f.visYaw = 0;
        f.root.position.set(f.x, f.y, f.z); f.root.rotation.set(0, 0, 0);
      }
    }
    R.step(dt);
    return R.sample();
  };
  R.mouthBox = function () {
    const E = window.__evo, P = E.player, V = new THREE.Vector3();
    const yaw = P.yaw || 0, L = P.len, fx = Math.cos(yaw), fz = -Math.sin(yaw);
    const xs = [], ys = [];
    for (let k = 0; k <= 4; k++) for (let j = -1; j <= 1; j++) {
      const d = L * (0.18 + 0.30 * k), off = j * L * 0.26;
      V.set(P.x + fx * d - fz * off, P.y + off * 0.8, P.z + fz * d + fx * off).project(E.camera);
      xs.push(V.x * 0.5 + 0.5); ys.push(-V.y * 0.5 + 0.5);
    }
    const x0 = Math.max(0, Math.min(...xs) - 0.05), x1 = Math.min(1, Math.max(...xs) + 0.05);
    const y0 = Math.max(0, Math.min(...ys) - 0.06), y1 = Math.min(1, Math.max(...ys) + 0.06);
    return { x0: +x0.toFixed(3), y0: +y0.toFixed(3), x1: +x1.toFixed(3), y1: +y1.toFixed(3) };
  };
  R.npcSample = function () {
    const N = window.__npc; if (!N) return null;
    const p = N.pred, q = N.prey, w = p.glb && p.glb.wave, b = w && w.bite ? w.bite.value : null;
    return { biteT: +(+p._biteT || 0).toFixed(3), jaw: p.jaw ? +p.jaw.value.toFixed(3) : null,
      lunge: b ? +b.x.toFixed(3) : null, puff: b ? +b.y.toFixed(3) : null, gill: b ? +b.z.toFixed(3) : null,
      preyScale: +q.root.scale.x.toFixed(3), preyRotZ: +q.root.rotation.z.toFixed(3), preyFlash: +(q.flash || 0).toFixed(3),
      preyState: q.state, fx: N.E.fxInfo() };
  };
  return 'ok';
})()
"""


class Browser:
    def __init__(self, w, h, tag):
        self.w, self.h, self.tag = w, h, tag

    async def start(self):
        import websockets
        self.ws_mod = websockets
        prof = os.environ.get("TMPDIR", "/tmp") + f"/r7-bite-profile-{self.tag}"
        subprocess.run(["pkill", "-f", f"user-data-dir={prof}"], capture_output=True)
        subprocess.run(["rm", "-rf", prof], capture_output=True)
        self.proc = subprocess.Popen([
            CHROME, "--remote-debugging-port=0", "--no-first-run", "--no-default-browser-check", "--disable-extensions",
            "--disable-background-networking", "--disable-component-update", "--disable-sync", "--metrics-recording-only",
            "--password-store=basic", "--use-mock-keychain", f"--user-data-dir={prof}", f"--window-size={self.w},{self.h}",
            "--hide-scrollbars", "--force-device-scale-factor=1", "--headless=new", "about:blank",
        ] + EXTRA, stdout=subprocess.DEVNULL, stderr=subprocess.PIPE)
        tabs = port = None
        for _ in range(160):
            try:
                port = open(prof + "/DevToolsActivePort").read().split()[0]
                tabs = json.loads(urllib.request.urlopen(f"http://127.0.0.1:{port}/json", timeout=2).read())
                break
            except Exception:
                await asyncio.sleep(0.25)
        if not tabs:
            raise RuntimeError("chrome debug port never opened")
        page = [t for t in tabs if t["type"] == "page"][0]
        self.ws = await self.ws_mod.connect(page["webSocketDebuggerUrl"], max_size=200_000_000)
        self.mid, self.errs = 0, []
        await self.call("Runtime.enable"); await self.call("Page.enable")
        await self.call("Page.addScriptToEvaluateOnNewDocument",
                        source="window.__errs=[]; addEventListener('error', function(e){ window.__errs.push(String(e.message)+' @'+e.lineno+':'+e.colno); });")
        await self.call("Emulation.setDeviceMetricsOverride", width=self.w, height=self.h, deviceScaleFactor=1, mobile=False)

    async def goto(self, url):
        await self.call("Page.navigate", url=url)

    async def call(self, method, **params):
        self.mid += 1; mid = self.mid
        await self.ws.send(json.dumps({"id": mid, "method": method, "params": params}))
        while True:
            m = json.loads(await self.ws.recv())
            if m.get("id") == mid:
                if "error" in m: raise RuntimeError(m["error"])
                return m["result"]
            if m.get("method") == "Runtime.exceptionThrown":
                ed = m["params"].get("exceptionDetails", {})
                e = str(ed.get("exception", {}).get("description", ed.get("text", "?"))).split("\n")[0]
                if e not in self.errs: self.errs.append(e[:400])
            if m.get("method") == "Runtime.consoleAPICalled" and m["params"]["type"] == "error":
                e = "console.error: " + " ".join(str(x.get("value", x.get("description")))[:160] for x in m["params"]["args"])
                if e not in self.errs: self.errs.append(e)

    async def ev(self, expr):
        r = await self.call("Runtime.evaluate", expression=expr, awaitPromise=True, returnByValue=True)
        if "exceptionDetails" in r:
            return "JSERR: " + str(r["exceptionDetails"].get("exception", {}).get("description", "?"))[:600]
        return r["result"].get("value", r["result"].get("description"))

    async def shot(self, path):
        s = await self.call("Page.captureScreenshot", format="png")
        open(path, "wb").write(base64.b64decode(s["data"]))

    async def close(self):
        try: await self.ws.close()
        except Exception: pass
        if getattr(self, "proc", None):
            self.proc.terminate()
            try: self.proc.wait(5)
            except Exception: self.proc.kill()


async def wait_ready(b):
    for _ in range(160):
        r = await b.ev("!!(window.__evo && (window.__glbReady + window.__glbFailed) >= 34)")
        if r is True: break
        await asyncio.sleep(0.5)
    return json.loads(await b.ev("JSON.stringify({ready: window.__glbReady, failed: window.__glbFailed, evo: !!window.__evo})"))


def make_strip(frames, out, cols=5, w0=640):
    from PIL import Image
    ims = [Image.open(p).convert("RGB") for p in frames]
    ims = [im.resize((w0, int(im.height * w0 / im.width)), Image.LANCZOS) for im in ims]
    hh = ims[0].height
    rows = (len(ims) + cols - 1) // cols
    strip = Image.new("RGB", (cols * w0, rows * hh), (10, 14, 18))
    for i, im in enumerate(ims):
        strip.paste(im, ((i % cols) * w0, (i // cols) * hh))
    strip.save(out)
    return strip.size


def reddish_stats(path, box=None):
    """红雾像素统计：R 明显大于 G/B 且不刺眼的暗红像素 → 均值 RGB / 饱和度。"""
    from PIL import Image
    import numpy as np
    im = np.asarray(Image.open(path).convert("RGB")).astype(np.float32)
    if box:
        x0, y0, x1, y1 = box
        im = im[int(y0 * im.shape[0]):int(y1 * im.shape[0]), int(x0 * im.shape[1]):int(x1 * im.shape[1])]
    R, G, B = im[:, :, 0], im[:, :, 1], im[:, :, 2]
    mx = np.maximum(np.maximum(R, G), B); mn = np.minimum(np.minimum(R, G), B)
    sat = np.where(mx > 0, (mx - mn) / np.maximum(mx, 1), 0)
    mask = (R > G * 1.22 + 6) & (R > B * 1.22 + 6) & (R > 34) & (R < 200) & (G < 110)
    n = int(mask.sum())
    if n == 0:
        return {"px": 0}
    c = im[mask]; s = sat[mask]
    return {"px": n, "pct": round(100.0 * n / (im.shape[0] * im.shape[1]), 3),
            "meanRGB": [round(float(v), 1) for v in c.mean(axis=0)],
            "meanSat": round(float(s.mean()), 3), "p90Sat": round(float(np.percentile(s, 90)), 3),
            "hex": "#%02x%02x%02x" % tuple(int(v) for v in c.mean(axis=0))}


async def run(a, mobile):
    dev = "mobile" if mobile else "desktop"
    w, h = (390, 844) if mobile else (1280, 800)
    sfx = "m_" if mobile else ""
    url = a.url if not mobile else (a.url + ("&" if "?" in a.url else "?") + "lite=1")
    rep = {"device": dev, "view": [w, h], "url": url, "frames": [], "curve": [], "npc": None}
    paths = []
    b = Browser(w, h, tag=f"r7bite-{dev}-{a.tag}")
    await b.start()
    try:
        await b.goto(url)
        rep["glb"] = await wait_ready(b)
        if await b.ev("!!window.__evo") is not True:
            raise SystemExit("no boot: " + str(await b.ev("JSON.stringify(window.__errs)")))
        rep["prep"] = json.loads(await b.ev(PREP_JS))
        await b.ev(HARNESS)
        # 停 rAF 后先触发一次真实帧（headless 只在需要时出帧）：让游戏 loop 用新 rAF 重新登记自己
        warm_p = os.path.join(os.environ.get("TMPDIR", "/tmp"), f"_r7_warm_{sfx}.png")
        await b.shot(warm_p)
        await asyncio.sleep(0.35)
        r0 = await b.ev("window.__R7.step(0.004)")
        for _ in range(10):
            if r0 is True: break
            await b.shot(warm_p); await asyncio.sleep(0.25)
            r0 = await b.ev("window.__R7.step(0.004)")
        if r0 is not True:
            raise SystemExit("rAF freeze: loop callback never captured")
        # 相机/姿态稳定（0.04×36 = 1.44s 游戏时间）
        for _ in range(36):
            await b.ev("window.__R7.pinStep(0.04)")
        # 生成猎物 clown（近咬半径外 0.12m → near 待咬：大张 + 后仰蓄力 + 鳃盖外张）
        setup = await b.ev(r"""(() => {
          const E = window.__evo, P = E.player;
          const fl = E.fishSys.SPECIES.clown.len;
          const R = P.len * 0.44 + fl * 0.12 + 0.06;
          const fx = P.x + R + 0.12;
          const prey = E.spawnAt('clown', 1, fx, P.y, 1, P.z);
          window.__prey = prey; window.__npc = null;
          window.__pin = { px: P.x, py: P.y, pz: P.z, qx: fx, prey: prey };
          return JSON.stringify({ R: +R.toFixed(3), preyX: +fx.toFixed(3), preyGlb: !!(prey && prey.glb), preyKind: prey && prey.kind });
        })()""")
        rep["setup"] = json.loads(setup)
        hold = []
        for _ in range(30):
            sm = json.loads(await b.ev("JSON.stringify(window.__R7.pinStep(0.04))"))
            hold.append(sm)
            if sm["jaw"] is not None and sm["jaw"] >= 0.93 and sm["lunge"] is not None and sm["lunge"] <= -0.9 and sm["gill"] >= 0.8:
                break
        rep["hold"] = hold[-1]
        rep["mouthBox"] = json.loads(await b.ev("JSON.stringify(window.__R7.mouthBox())"))
        rep["holdTap"] = [round(v, 3) for v in [hold[-1]["jaw"], hold[-1]["lunge"], hold[-1]["gill"]]]
        # 预备帧（吃之前的大张蓄力）
        pre_png = os.path.join(a.out, f"r7_bite_{sfx}pre.png")
        await b.shot(pre_png); rep["preframe"] = pre_png
        # 触发进食：prey 被咬中（闪白 / 挣扎 / 缩小 + 血雾 / 鳞片 / 气泡 / 水纹）
        await b.ev("(() => { const E = window.__evo, P = E.player; const r = E.eat(window.__prey); window.__pin.prey = null; return r; })()")
        c0 = json.loads(await b.ev("JSON.stringify(window.__R7.sample())")); c0["i"] = 0
        rep["curve"].append(c0)
        f0 = os.path.join(a.out, f"r7_bite_{sfx}f00.png")
        await b.shot(f0); paths.append(f0)
        for i in range(1, 10):
            for _ in range(2):   # 2 × 0.04s = 0.08s / 帧
                sm = json.loads(await b.ev("JSON.stringify(window.__R7.pinStep(0.04))"))
                sm["i"] = i; rep["curve"].append(sm)
            p = os.path.join(a.out, f"r7_bite_{sfx}f{i:02d}.png")
            await b.shot(p); paths.append(p)
        for _ in range(12):      # 走完剩余时间（到 e>1.1s）：回呼吸 / 特效消散
            sm = json.loads(await b.ev("JSON.stringify(window.__R7.pinStep(0.04))")); sm["i"] = 10
            rep["curve"].append(sm)
        rep["after"] = rep["curve"][-1]
        rep["fxMax"] = max(c["fx"]["active"] for c in rep["curve"])
        rep["fxInfoAfter"] = rep["after"]["fx"]
        # ---- NPC 掠食者（grouper 吃 clown）：uJaw/lunge/puff 曲线 + 猎物缩小/闪白 ----
        npc0 = await b.ev(r"""(() => {
          const E = window.__evo, P = E.player;
          const pred = E.spawnAt('grouper', 1.0, P.x + 18, P.y, 1, P.z);
          const prey = E.spawnAt('clown', 0.8, P.x + 21.2, P.y, 1, P.z);
          pred._biteT = 0; pred.visYaw = 0; pred.dir = 1; pred.speed = 0; pred.baseSpeed = 0;
          window.__npc = { pred: pred, prey: prey, E: E };
          window.__R7.step(0.04); window.__R7.step(0.04);
          const j0 = pred.jaw ? +pred.jaw.value.toFixed(3) : null;
          const ok = E.npcEat(prey, pred);
          return JSON.stringify({ ok: ok, jaw0: j0, predGlb: !!pred.glb, preyGlb: !!prey.glb, biteT: +pred._biteT.toFixed(3), bad: window.__eco.badTargets });
        })()""")
        rep["npc"] = {"start": json.loads(npc0), "series": []}
        for _ in range(24):
            await b.ev("window.__R7.step(0.04)")
            rep["npc"]["series"].append(json.loads(await b.ev("JSON.stringify(window.__R7.npcSample())")))
        rep["errs"] = await b.ev("JSON.stringify(window.__errs)")
        rep["jsErrs"] = b.errs[:5]
    finally:
        await b.close()
    # ---- 拼图 + 血雾颜色 ----
    strips = {}
    strip_p = os.path.join(a.out, f"r7_bite_{sfx}strip.png")
    strips[dev] = make_strip(paths, strip_p, 5, 390 if mobile else 640)
    rep["strip"] = strip_p
    # 红雾颜色均值（f02 / f03 帧）：相对 f00 的红像素增量 + 均值 RGB/饱和度
    mb = rep.get("mouthBox")
    box = (mb["x0"], mb["y0"], mb["x1"], mb["y1"]) if mb else None
    rep["mistColor"] = {
        "f00_crop": reddish_stats(paths[0], box), "f02_crop": reddish_stats(paths[2], box),
        "f03_crop": reddish_stats(paths[3], box), "f05_crop": reddish_stats(paths[5], box),
        "f00_full": reddish_stats(paths[0]), "f03_full": reddish_stats(paths[3]),
    }
    rep["frames"] = paths
    return rep


async def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--url", default="http://127.0.0.1:8837/index.html?q=high")
    ap.add_argument("--out", default=os.path.join(ROOT, "shots2"))
    ap.add_argument("--tag", default="r7")
    ap.add_argument("--mobile", action="store_true")
    a = ap.parse_args()
    os.makedirs(a.out, exist_ok=True)
    t0 = time.time()
    rep = await run(a, a.mobile)
    out_json = os.path.join(a.out, "r7_bite_mobile.json" if a.mobile else "r7_bite.json")
    json.dump(rep, open(out_json, "w"), ensure_ascii=False, indent=1)
    print("saved:", out_json, "strip:", rep.get("strip"), "dur=%.1fs" % (time.time() - t0))
    print("prep:", json.dumps(rep.get("prep"), ensure_ascii=False))
    print("hold:", json.dumps(rep.get("hold"), ensure_ascii=False))
    cv = rep["curve"]
    key = lambda c: (c["biteT"], c["jaw"], c["lunge"], c["puff"], c["gill"], c["rootOffL"])
    print("curve(n=%d):" % len(cv))
    for c in cv:
        print("  i=%s t=%.0fms biteT=%s jaw=%s lunge=%s puff=%s gill=%s rootOffL=%s kick=%s prey=%s fx=%s %s %s" % (
            c.get("i"), c["t"], c["biteT"], c["jaw"], c["lunge"], c["puff"], c["gill"], c["rootOffL"], c["kick"],
            json.dumps(c["prey"]), c["fx"]["active"], c["fx"].get("mistRGB"), c["fx"].get("mistOp")))
    print("mouthBox:", json.dumps(rep.get("mouthBox")))
    print("mistColor:", json.dumps(rep.get("mistColor")))
    print("npc start:", json.dumps(rep["npc"]["start"]))
    for c in rep["npc"]["series"]:
        print("  npc biteT=%s jaw=%s lunge=%s puff=%s gill=%s preyScale=%s preyRotZ=%s flash=%s state=%s" % (
            c["biteT"], c["jaw"], c["lunge"], c["puff"], c["gill"], c["preyScale"], c["preyRotZ"], c["preyFlash"], c["preyState"]))
    print("errs:", rep.get("errs"), "jsErrs:", rep.get("jsErrs"))


if __name__ == "__main__":
    asyncio.run(main())
