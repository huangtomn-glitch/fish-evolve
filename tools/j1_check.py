#!/usr/bin/env python3
"""j1_check.py —— glb 鱼「口裂/下颌开合（uJaw）」验收（真实 index.html，CDP headless + ANGLE Metal）。

用法（仓库根目录已起 http 服务，如 `python3 -m http.server 8932 --bind 127.0.0.1`）:
  python3 tools/j1_check.py                 # 桌面 1440×900：闭/张口对比图 + 全状态驱动实测
  python3 tools/j1_check.py --mobile        # 390×844：同一套（?lite 自动走 assets/fish_m）零报错
  python3 tools/j1_check.py --kinds grouper,clown,tuna,angler,puffer,shark   # 逐种差分（默认 6 种）

做了什么（全部在真实游戏页面里）：
  A. 静止对比（停 rAF，用游戏自己的后处理管线渲染）：把一条 glb 鱼摆在镜头前，只改 f.jaw.value 0→1，
     逐像素差分（阈值 Σ|ΔRGB|>24）：diffPct（全屏）、headPx/rearPx（头端 45% 以左/右的差异像素）→ 证明只动头端；
     存 shots2/j1_mouth_closed.png / shots2/j1_mouth_open.png（默认 grouper）+ shots2/j1_mouth_pair.png（头部裁切拼图）。
  B. 真实主循环（不覆盖 rAF）：采样 player.f.jaw.value 曲线 —— 普通游动 / 贴近可吃目标 <0.55m / 进食咀嚼 /
     被咬微张 / NPC 猎食追猎(HUNT) / npcEat 掠食者咀嚼，并核对两条鱼的 uJaw uniform 互相独立。
"""
import argparse, asyncio, base64, json, os, subprocess, sys, urllib.request

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.dirname(HERE)
CHROME = os.environ.get("CHROME") or os.path.expanduser(
    "~/.hermes/tools/chromium-1208/chrome-mac-arm64/Google Chrome for Testing.app/Contents/MacOS/Google Chrome for Testing")
EXTRA = ["--use-angle=metal", "--ignore-gpu-blocklist", "--enable-gpu-rasterization"]
PAIR_KIND = "grouper"
KINDS6 = ["grouper", "clown", "tuna", "angler", "puffer", "shark"]

HARNESS = r"""
(function () {
  if (window.__J1) return 'already';
  const E = window.__evo, R = E.renderer, C = E.camera, S = E.scene, P = E.post, FS = E.fishSys, PL = E.player;
  window.requestAnimationFrame = function () { return 0; };
  const H = window.__J1 = { t: 10 };
  H.render = function (t) {
    t = t === undefined ? H.t : t;
    const pu = P.mat.uniforms;
    pu.uTime.value = t; pu.uWobble.value = 1; pu.uNear.value = C.near; pu.uFar.value = C.far;
    C.updateMatrixWorld(true);
    pu.uProjInv.value.copy(C.projectionMatrixInverse); pu.uCamWorld.value.copy(C.matrixWorld);
    R.setRenderTarget(P.rt); R.render(S, C); R.setRenderTarget(null);
    R.render(P.scene2, P.cam2);
  };
  H.grab = function () {
    const cv = R.domElement, c = document.createElement('canvas');
    c.width = cv.width; c.height = cv.height;
    const x = c.getContext('2d', { willReadFrequently: true });
    x.drawImage(cv, 0, 0);
    return x.getImageData(0, 0, c.width, c.height);
  };
  H.place = function (kind, opt) {
    opt = opt || {};
    for (const f of FS.list.slice()) { if (!PL.f || f !== PL.f) FS.remove(f); }
    if (!PL.f) return { err: 'no player fish' };
    PL.x = 0; PL.y = 2; PL.z = 0; PL.vx = 0; PL.vy = 0; PL.vz = 0; PL.yaw = 0; PL.dir = 1; PL.tilt = 0;
    PL.f.root.position.set(0, 2, 0); PL.f.root.rotation.set(0, 0, 0); PL.f.root.visible = true;
    const sp = FS.SPECIES[kind], sc = opt.scale || 1, L = sp.len * sc, gap = opt.gap === undefined ? 0.45 : opt.gap;
    const tx = 0.65 + gap + L / 2;
    const f = FS.spawn(kind, { x: tx, y: 2, z: 0, dir: 1, scale: sc });
    if (!f) return { err: 'spawn fail' };
    f.speed = 0; f.baseSpeed = 0; f.wobA = 0; f.wobZ = 0; f.wobF = 0; f.dir = 1; f.visYaw = 0; f.yawV = 0; f.bankV = 0;
    f.phase = 1.1; f.laneY = 2; f.laneZ = 0; f.y = 2; f.z = 0; f.x = tx;
    H.target = f;
    FS.update(H.t, 0);
    f.root.position.set(tx, 2, 0); f.root.updateMatrixWorld(true);
    return { kind: kind, glb: !!f.glb, jawUniform: !!f.jaw, hasWave: !!(f.glb && f.glb.wave), tx: tx, len: L,
      jawGeo: f.glb && f.glb.wave ? f.glb.wave.jawGeo.value.toArray() : null,
      jawAmp: f.glb && f.glb.wave ? f.glb.wave.jawAmp.value : null,
      bodyBox: f.glb && f.glb.wave ? null : 'n/a' };
  };
  H.cam = function (opt) {
    opt = opt || {};
    const f = H.target, x0 = 0.15, x1 = f ? f.x + f.len / 2 + 0.05 : 1.5;
    const span = x1 - x0, cx = (x0 + x1) / 2, cy = 2 + (opt.dy || 0), az = opt.az || 0, fov = opt.fov || 40;
    C.fov = fov; C.aspect = window.innerWidth / window.innerHeight; C.updateProjectionMatrix();
    const th = Math.tan(fov * Math.PI / 360) * C.aspect, fill = opt.fill || 0.86;
    const d = (span / 2) / (th * fill) * (opt.dmul || 1);
    C.position.set(cx + Math.sin(az) * d, cy + (opt.el === undefined ? 0.04 : opt.el) * d, Math.cos(az) * d);
    C.lookAt(cx, cy, 0); C.updateMatrixWorld(true);
    return { cx: cx, cy: cy, d: d };
  };
  // 只改 f.jaw.value 0→1 的逐像素差分；順便按鱼体投影切出头端 45%（u>0.55 对应根坐标 x > -L/2+0.55L）
  H.jawProbe = function (thr) {
    thr = thr === undefined ? 24 : thr;
    const f = H.target; if (!f || !f.jaw) return { err: 'no jaw' };
    // 画布读回偶发拿到同一帧（diff=0，手机页 6 种里偶发 1~2 种）→ 每帧多渲染一次 + 全分辨率校验 diff（>thr 的像素数），
    // 为 0 就整个重来，最多 4 次（v10：原「每 97 像素抽样 >0」的判据会被 1~2px 抗锯齿差异骗过，导致 diffPx=0 仍不复重试）
    let a, b;
    for (let attempt = 0; attempt < 4; attempt++) {
      f.jaw.value = 0; H.render(); H.render(); a = H.grab();
      f.jaw.value = 1; H.render(); H.render(); b = H.grab();
      let dd0 = 0; const d0 = a.data, e0 = b.data;
      for (let k = 0; k < d0.length; k += 4) {
        if (Math.abs(d0[k] - e0[k]) + Math.abs(d0[k + 1] - e0[k + 1]) + Math.abs(d0[k + 2] - e0[k + 2]) > thr) { dd0++; if (dd0 > 301) break; }
      }
      if (dd0 > 300) break;
    }
    f.jaw.value = 0; H.render();
    const W = a.width, Hh = a.height, d = a.data, e = b.data, V = new THREE.Vector3();
    V.set(f.x + f.len / 2, 2, 0).project(C); const headX = (V.x * 0.5 + 0.5) * W;
    V.set(f.x - f.len / 2, 2, 0).project(C); const tailX = (V.x * 0.5 + 0.5) * W;
    const split = tailX + (headX - tailX) * 0.55;
    let cnt = 0, headCnt = 0, rearCnt = 0, x0 = W, x1 = -1, y0 = Hh, y1 = -1, darker = 0, brighter = 0;
    for (let y = 0; y < Hh; y++) for (let x = 0; x < W; x++) {
      const k = (y * W + x) * 4;
      const df = Math.abs(d[k] - e[k]) + Math.abs(d[k + 1] - e[k + 1]) + Math.abs(d[k + 2] - e[k + 2]);
      if (df > thr) {
        cnt++; if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y;
        if (x >= split) headCnt++; else rearCnt++;
        const la = d[k] * 0.2126 + d[k + 1] * 0.7152 + d[k + 2] * 0.0722, lb = e[k] * 0.2126 + e[k + 1] * 0.7152 + e[k + 2] * 0.0722;
        if (lb < la - 18) darker++; else if (lb > la + 18) brighter++;
      }
    }
    return { W: W, H: Hh, diffPx: cnt, diffPct: +(100 * cnt / (W * Hh)).toFixed(3), headPx: headCnt, rearPx: rearCnt, darkerPx: darker, brighterPx: brighter,
      bbox: [x0, y0, x1, y1], headX: Math.round(headX), tailX: Math.round(tailX), splitX: Math.round(split), thr: thr };
  };
  H.setJaw = function (v) { if (H.target && H.target.jaw) H.target.jaw.value = v; H.render(); };
  return 'ok';
})()
"""

REAL_JS = r"""
(async function () {
  const E = window.__evo, P = E.player, FS = E.fishSys;
  const sleep = ms => new Promise(r => setTimeout(r, ms));
  const out = { err0: [] };
  const jawOf = f => (f && f.jaw) ? +f.jaw.value.toFixed(3) : null;
  const samp = (fn, ms, step) => new Promise(res => { const a = []; const t0 = performance.now(); const tick = () => { a.push(fn()); if (performance.now() - t0 < ms) requestAnimationFrame(tick); else res(a); }; requestAnimationFrame(tick); });   // 每帧采样（headless 下 setTimeout 被节流到 ~180ms，rAF 仍 60fps）
  // 清场（保留玩家鱼）：避免随机游来的可吃鱼干扰「普通游动」采样
  for (const f of FS.list.slice()) if (f !== P.f) FS.remove(f);
  E.game.spawnT = 1e9; E.game.predT = 1e9;   // 采样「普通游动」基线期间暂停刷鱼（手机上刷鱼点离玩家很近，会直接触发张嘴待咬）
  // v10：同时停掉道具/随机事件 —— REAL_JS 全程 8s+，开局 5s 后随机刷的护盾走到静止玩家身上会让第 4 步 E.bite 被护盾挡掉
  //      （predMax 0.84→0.18~0.29、playerMax 0.2→0.01 的间歇性假失败）
  E.game.pickupT = 1e9; E.game.eventT = 1e9;
  for (const p of E.pickups.splice(0)) { E.scene.remove(p.sp); E.scene.remove(p.ring); }
  await sleep(1400);                         // 等开局几秒内由开场小鱼触发的咀嚼尾巴完全衰减回呼吸

  out.playerKind = P.f ? P.f.kind : null; out.playerGlb = !!(P.f && P.f.glb); out.playerJaw = !!(P.f && P.f.jaw); out.playerLen = +P.len.toFixed(2);
  out.jawGeo = P.f && P.f.glb && P.f.glb.wave ? P.f.glb.wave.jawGeo.value.toArray().map(v => +v.toFixed(4)) : null;
  out.jawAmp = P.f && P.f.glb && P.f.glb.wave ? +P.f.glb.wave.jawAmp.value.toFixed(4) : null;
  out.glBase = window.__glbBase;
  // 1) 普通游动：0~0.08 微呼吸
  { const a = await samp(() => jawOf(P.f), 1100, 25); out.swim = { min: Math.min(...a), max: Math.max(...a), mean: +(a.reduce((x, y) => x + y, 0) / a.length).toFixed(3), n: a.length }; }   // 全程暂停刷鱼（spawnT=1e9）→ 后面各步触发源唯一
  // 2) 即将咬中（静止可吃猎物放在咬中半径外 0.2m，持续处于「张嘴待咬」带内）：玩家鱼 uJaw → ~0.9
  const spd = FS.SPECIES['sardine'];
  const sc = +(P.len * 0.92 / spd.len * 0.62).toFixed(3);
  const flPrey = spd.len * sc;
  const biteR = P.len * 0.44 + flPrey * 0.12 + 0.06;
  const prey = FS.spawn('sardine', { x: P.x + biteR + 0.2, y: P.y, z: P.z, dir: 1, scale: sc });
  const pin = () => { prey._spd = 0; prey.speed = 0; prey.baseSpeed = 0; prey.dash = 0; prey.wobA = 0; prey.wobZ = 0; prey.y = P.y; prey.z = P.z; prey.laneY = P.y; prey.laneZ = P.z; };
  pin();
  const dNow = () => +Math.hypot(prey.x - P.x, prey.y - P.y, prey.z - P.z).toFixed(3);
  { const d0 = dNow();
    const a = await samp(() => { pin(); return jawOf(P.f); }, 1000, 25);
    out.near = { biteR: +biteR.toFixed(3), d0: d0, dEnd: dNow(), preyState: prey.state, min: Math.min(...a), max: Math.max(...a), last: a[a.length - 1], n: a.length }; }
  // 3) 进食瞬间：__evo.eat(prey) → _biteT=0.66 → 0.92 保持 0.22s → 咬合① → 再张开 → 咀嚼② → 余势
  { const d = dNow(); E.eat(prey, flPrey);
    const a = await samp(() => jawOf(P.f), 1100, 16);
    out.eat = { dBefore: d, max: Math.max(...a), min: Math.min(...a), atStart: a[0], late: a[a.length - 1], series: a.filter((_, i) => i % 3 === 0) }; }
  await sleep(500);
  out.afterEat = jawOf(P.f);
  // 4) 被咬微张 + 掠食者咬中咀嚼：直接调 __evo.bite（bitePlayer）
  { P.hp = P.maxHp = 9999; P.invuln = 0;
    const pred = E.spawnAt('grouper', 1.5, P.x + 1.6, P.y, -1, P.z);
    const fl = pred.len * (pred.scale || 1);
    const before = { player: jawOf(P.f), pred: jawOf(pred) };
    E.bite(pred, fl);
    const a = await samp(() => ({ p: jawOf(P.f), q: jawOf(pred), soft: P.f._jawSoft || 0 }), 700, 20);
    out.bite = { before: before, playerMax: Math.max(...a.map(x => x.p)), playerMin: Math.min(...a.map(x => x.p)),
      predMax: Math.max(...a.map(x => x.q)), predMin: Math.min(...a.map(x => x.q)),
      predSeries: a.filter((_, i) => i % 3 === 0).map(x => x.q), playerSeries: a.filter((_, i) => i % 3 === 0).map(x => x.p) };
    FS.remove(pred); }
  await sleep(300);
  // 5) NPC 掠食者追猎（HUNT）：1.6m 外放一条更大的 grouper，让它发现玩家 → ai=HUNT，uJaw 0.25+0.15·sin
  { P.invuln = 0; P.hp = P.maxHp = 9999;
    const pred = E.spawnAt('grouper', 1.6, P.x + 2.6, P.y, -1, P.z);
    pred._spd = pred.baseSpeed; pred._chasing = false; pred._chaseT = 0;
    const a = await samp(() => ({ q: jawOf(pred), ai: pred.ai, ch: !!pred._chasing }), 1400, 25);
    const qs = a.map(x => x.q).filter(v => v !== null);
    out.hunt = { ais: [...new Set(a.map(x => x.ai))], chasing: a.some(x => x.ch), max: Math.max(...qs), min: Math.min(...qs), n: qs.length,
      series: a.filter((_, i) => i % 3 === 0).map(x => x.q) };
    FS.remove(pred); }
  // 6) npcEat：掠食者吞下 NPC 猎物 → pred._biteT → 掠食者咀嚼
  { const pred = E.spawnAt('grouper', 1.2, P.x + 6, P.y, 1, P.z);
    const pre2 = FS.spawn('sardine', { x: P.x + 6.3, y: P.y, z: P.z, dir: 1, scale: 0.5 });
    const ok = E.npcEat(pre2, pred);
    const a = await samp(() => jawOf(pred), 900, 16);
    out.npcEat = { ok: ok, max: Math.max(...a), min: Math.min(...a), series: a.filter((_, i) => i % 3 === 0) };
    FS.remove(pred); }
  // 7) 独立的 uJaw：两条同种鱼各自一份 uniform 对象，改 A 不影响 B
  { const a = FS.spawn('clown', { x: P.x + 4, y: P.y + 1, z: P.z, dir: 1, scale: 1 });
    const b = FS.spawn('clown', { x: P.x + 5.2, y: P.y + 1, z: P.z, dir: 1, scale: 1 });
    const same = a.jaw === b.jaw; a.jaw.value = 0.77;
    out.indep = { sameObject: same, a: a.jaw.value, b: b.jaw.value, mats: a.parts.mats.length }; FS.remove(a); FS.remove(b); }
  out.errs = window.__errs || [];
  return out;
})()
"""


class Browser:
    def __init__(self, w=1440, h=900, tag="j1"):
        self.w, self.h = w, h
        self.prof = os.environ.get("TMPDIR", "/tmp") + f"/j1-check-profile-{tag}"

    async def start(self):
        import websockets
        prof = self.prof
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
                tabs = json.loads(urllib.request.urlopen(f"http://127.0.0.1:{port}/json", timeout=2).read()); break
            except Exception:
                await asyncio.sleep(0.25)
        if not tabs: raise RuntimeError("chrome debug port never opened")
        page = [t for t in tabs if t["type"] == "page"][0]
        self.ws = await websockets.connect(page["webSocketDebuggerUrl"], max_size=200_000_000)
        self.mid, self.errs = 0, []
        await self.call("Runtime.enable"); await self.call("Page.enable")
        await self.call("Page.addScriptToEvaluateOnNewDocument", source="window.__errs=[]; addEventListener('error', function(e){ window.__errs.push(String(e.message)+' @'+e.lineno+':'+e.colno); });")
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
                e = str(m["params"].get("exceptionDetails", {}).get("exception", {}).get("description", "?")).split("\n")[0]
                if e not in self.errs: self.errs.append(e[:400])
            if m.get("method") == "Runtime.consoleAPICalled" and m["params"]["type"] == "error":
                e = "console.error: " + " ".join(str(x.get("value", x.get("description")))[:160] for x in m["params"]["args"])
                if e not in self.errs: self.errs.append(e)

    async def ev(self, expr):
        r = await self.call("Runtime.evaluate", expression=expr, awaitPromise=True, returnByValue=True)
        if "exceptionDetails" in r:
            return "JSERR: " + str(r["exceptionDetails"].get("exception", {}).get("description", "?"))[:500]
        v = r["result"].get("value", r["result"].get("description"))
        return json.dumps(v, ensure_ascii=False) if isinstance(v, (dict, list)) else v

    async def shot(self, path):
        s = await self.call("Page.captureScreenshot", format="png")
        open(path, "wb").write(base64.b64decode(s["data"]))

    async def close(self):
        try: await self.ws.close()
        except Exception: pass
        if self.proc:
            self.proc.terminate()
            try: self.proc.wait(5)
            except Exception: self.proc.kill()


async def wait_ready(b, lite=False):
    t0 = 0
    while t0 < 70:
        r = await b.ev("!!(window.__evo && (window.__glbReady + window.__glbFailed) >= 34)")
        if r is True: break
        await asyncio.sleep(0.5); t0 += 0.5
    return await b.ev("JSON.stringify({ready: window.__glbReady, failed: window.__glbFailed, base: window.__glbBase, evo: !!window.__evo})")


def img_diff(a_path, b_path, thr=24):
    from PIL import Image
    import numpy as np
    A = np.asarray(Image.open(a_path).convert("RGB")).astype(np.int16)
    B = np.asarray(Image.open(b_path).convert("RGB")).astype(np.int16)
    if A.shape != B.shape: return {"err": f"shape {A.shape} vs {B.shape}"}
    df = np.abs(A - B).sum(axis=2)
    H, W = df.shape
    m = df > thr
    ys, xs = np.where(m)
    return {"W": W, "H": H, "diffPx": int(m.sum()), "diffPct": round(100 * float(m.sum()) / (W * H), 3),
            "anyDiffPct": round(100 * float((df > 0).sum()) / (W * H), 3),
            "bbox": [int(xs.min()), int(ys.min()), int(xs.max()), int(ys.max())] if len(xs) else None}


def compose_pair(closed, opened, out, zoom=1.3):
    """头部区域（右 50% 宽、纵向 12%~78% 高）上下拼图：闭口 / 张口。"""
    from PIL import Image
    a = Image.open(closed).convert("RGB"); b = Image.open(opened).convert("RGB")
    W, H = a.size
    box = (int(W * 0.50), int(H * 0.12), W, int(H * 0.78))
    ca, cb = a.crop(box), b.crop(box)
    cw, ch = ca.size
    nw, nh = int(cw * zoom), int(ch * zoom)
    LZ = getattr(Image, "LANCZOS", Image.BICUBIC)
    sheet = Image.new("RGB", (nw, nh * 2 + 6), (4, 16, 26))
    sheet.paste(ca.resize((nw, nh), LZ), (0, 0))
    sheet.paste(cb.resize((nw, nh), LZ), (0, nh + 6))
    sheet.save(out)
    return sheet.size


async def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--url", default="http://127.0.0.1:8933/index.html?q=high")
    ap.add_argument("--out", default=os.path.join(ROOT, "shots2"))
    ap.add_argument("--kinds", default=",".join(KINDS6))
    ap.add_argument("--mobile", action="store_true")
    ap.add_argument("--w", type=int, default=0); ap.add_argument("--h", type=int, default=0)
    a = ap.parse_args()
    os.makedirs(a.out, exist_ok=True)
    w, h = (a.w or (390 if a.mobile else 1440)), (a.h or (844 if a.mobile else 900))
    tag = "m" if a.mobile else "d"
    url = a.url + ("&mobile=1" if "?" in a.url else "?mobile=1") if False else a.url
    kinds = [k for k in a.kinds.split(",") if k]
    rep = {"view": [w, h], "mobile": a.mobile, "url": url, "pairKind": PAIR_KIND, "stills": {}, "real": None}
    b = Browser(w, h, tag="m" if a.mobile else "d"); await b.start()
    try:
        await b.goto(url)
        rep["glb"] = json.loads(await wait_ready(b))
        if await b.ev("!!window.__evo") is not True: raise SystemExit("game did not boot: " + str(await b.ev("window.__errs")))
        await b.ev("window.__evo.startGame()"); await asyncio.sleep(0.6)
        # ---------- A. 静止对比：只改 uJaw 0→1 ----------
        await b.ev(HARNESS); await asyncio.sleep(0.15)
        for k in kinds:
            info = json.loads(await b.ev(f"JSON.stringify(window.__J1.place('{k}'))"))
            await b.ev("window.__J1.cam({az:0, fill:0.86})")
            pr = json.loads(await b.ev("JSON.stringify(window.__J1.jawProbe(24))"))
            row = {"place": info, "probe": pr}
            if k == PAIR_KIND or a.mobile:
                p0 = os.path.join(a.out, f"j1_mouth_closed{'_mobile' if a.mobile else ''}.png")
                p1 = os.path.join(a.out, f"j1_mouth_open{'_mobile' if a.mobile else ''}.png")
                await b.ev("window.__J1.cam({az:0, fill:0.86}); window.__J1.setJaw(0)")
                await b.shot(p0)
                await b.ev("window.__J1.setJaw(1)")
                await b.shot(p1)
                await b.ev("window.__J1.setJaw(0)")
                row["png"] = {"closed": os.path.relpath(p0, ROOT), "open": os.path.relpath(p1, ROOT), "pngDiff": img_diff(p0, p1, 24)}
                if k == PAIR_KIND and not a.mobile:
                    pp = os.path.join(a.out, "j1_mouth_pair.png")
                    row["png"]["pairSize"] = compose_pair(p0, p1, pp)
                    row["png"]["pair"] = os.path.relpath(pp, ROOT)
            rep["stills"][k] = row
            print("STILL", k, json.dumps({"diffPct": pr.get("diffPct"), "headPx": pr.get("headPx"), "rearPx": pr.get("rearPx"), "darkerPx": pr.get("darkerPx"), "brighterPx": pr.get("brighterPx"),
                  "jawAmp": info.get("jawAmp"), "jawGeo": [round(v, 3) for v in (info.get("jawGeo") or [])],
                  "pngDiffPct": row.get("png", {}).get("pngDiff", {}).get("diffPct")}, ensure_ascii=False), flush=True)
        print("errors(A):", b.errs or "none", flush=True)
        rep["errorsA"] = list(b.errs)
        # ---------- B. 真实主循环（重新加载，不覆盖 rAF） ----------
        await b.goto(url)
        rep["glb2"] = json.loads(await wait_ready(b))
        await b.ev("window.__evo.startGame()"); await asyncio.sleep(0.8)
        rep["real"] = json.loads(await b.ev(REAL_JS))
        print("REAL", json.dumps({k: (v if k not in ("eat", "hunt", "npcEat", "bite") else {kk: vv for kk, vv in v.items() if kk not in ("series", "predSeries", "playerSeries")}) for k, v in rep["real"].items() if k != "errs"}, ensure_ascii=False), flush=True)
        print("errors(B):", b.errs or "none", "| page:", (rep["real"] or {}).get("errs"), flush=True)
        rep["errorsB"] = list(b.errs) + list((rep["real"] or {}).get("errs") or [])
        json.dump(rep, open(os.path.join(a.out, f"j1_report{'_mobile' if a.mobile else ''}.json"), "w"), ensure_ascii=False, indent=1)
    finally:
        await b.close()


if __name__ == "__main__":
    asyncio.run(main())
