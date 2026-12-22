#!/usr/bin/env python3
"""s2_check.py —— 游戏内（真实 index.html）34 种 glb 鱼验收：尾鳍可见性（fin 像素差分）+ 身体行波采样 + 验收图。

用法（仓库根目录已起 http 服务，例如 `python3 -m http.server 8932 --bind 127.0.0.1`）:
  python3 tools/s2_check.py                          # 34 种逐条侧视截图 shots2/s2_<kind>.png + 指标
  python3 tools/s2_check.py --lite                   # 手机精简版 assets/fish_m（?lite=1）
  python3 tools/s2_check.py --composite              # 另外拍 6 种典型鱼 侧视+45° 拼成 shots2/s2_check.png
  python3 tools/s2_check.py --anim                   # 身体行波骨骼采样（0.5 s 内 6 骨局部转角 / 尾尖横摆 / 转向弯身）
  python3 tools/s2_check.py --kinds clown,tuna       # 只跑指定鱼种

做了什么（全部在真实游戏页面里，用真实 fishSys.spawn / update / 后处理管线）：
  1. 开局后停掉主循环（覆盖 requestAnimationFrame），玩家鱼留在左侧、目标鱼种 spawn 到右侧朝 +X；
  2. 侧视/45° 相机手动取景（玩家尾 → 目标鱼吻端），用游戏自己的后处理管线渲染并截图；
  3. 「raw 渲染」下隐藏目标鱼的鳍 SkinnedMesh 再显示 → 逐像素差分得到鳍的屏幕覆盖：
     tailPx（体后 x0 以左的鳍像素）、tailLenPx（尾鳍屏幕长度）、tailMaxColH/bodyMaxH（尾鳍最高列 vs 身体最高列）；
  4. --anim：对 fishSys.update(t, 1/60) 采样 0.5 s，量 6 根骨骼四元数相对 rest 的最大转角（头小尾大）、
     尾骨/头骨的横向摆幅、以及 yawV=6 rad/s 时尾端弯身位移与松手后的衰减。

依赖：websockets；拼图需要 Pillow。Chrome 路径可用环境变量 CHROME 覆盖。
"""
import argparse, asyncio, base64, json, os, subprocess, sys, time, urllib.request

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.dirname(HERE)
CHROME = os.environ.get("CHROME") or os.path.expanduser(
    "~/.hermes/tools/chromium-1208/chrome-mac-arm64/Google Chrome for Testing.app/Contents/MacOS/Google Chrome for Testing")
KINDS = ['clown', 'tang', 'tuna', 'sardine', 'butterfly', 'angel', 'yellowtail', 'snapper', 'grouper', 'lionfish', 'puffer', 'dolphin', 'shark', 'wrasse', 'parrot', 'triggerfish', 'mahi', 'barracuda', 'golden', 'eel', 'angler', 'sunfish', 'hammerhead', 'whaleshark', 'orca', 'turtle', 'manta', 'stingray', 'jelly', 'octopus', 'squid', 'seahorse', 'crab', 'shrimp']
CHECK6 = ['sardine', 'clown', 'butterfly', 'wrasse', 'grouper', 'tuna']

HARNESS = r"""
(function () {
  if (window.__S2) return 'already';
  const E = window.__evo, R = E.renderer, C = E.camera, S = E.scene, P = E.post, FS = E.fishSys, PL = E.player;
  window.requestAnimationFrame = function () { return 0; };   // stop the game loop after the in-flight frame
  const H = window.__S2 = { t: 10, raw: false };
  H.render = function (t) {
    t = t === undefined ? H.t : t;
    if (H.raw) { C.updateMatrixWorld(true); R.setRenderTarget(null); R.render(S, C); return; }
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
  // 玩家鱼固定左侧 (0,2,0)，目标鱼种 spawn 到其右侧 gap 处、朝 +X
  H.place = function (kind, opt) {
    opt = opt || {};
    for (const f of FS.list.slice()) { if (!PL.f || f !== PL.f) FS.remove(f); }
    if (!PL.f) return { err: 'no player fish' };
    PL.x = 0; PL.y = 2; PL.z = 0; PL.vx = 0; PL.vy = 0; PL.vz = 0; PL.yaw = 0; PL.dir = 1; PL.tilt = 0;
    PL.f.root.position.set(0, 2, 0); PL.f.root.rotation.set(0, 0, 0); PL.f.root.visible = true;
    const sp = FS.SPECIES[kind], sc = opt.scale || 1, L = sp.len * sc, gap = opt.gap === undefined ? 1.0 : opt.gap;
    const tx = 0.65 + gap + L / 2;
    const f = FS.spawn(kind, { x: tx, y: 2, z: 0, dir: 1, scale: sc });
    if (!f) return { err: 'spawn fail' };
    f.speed = 0; f.baseSpeed = 0; f.wobA = 0; f.wobZ = 0; f.wobF = 0; f.dir = 1; f.visYaw = 0; f.yawV = 0; f.bankV = 0;
    f.phase = opt.phase === undefined ? 1.1 : opt.phase;
    f.laneY = 2; f.laneZ = 0; f.y = 2; f.z = 0; f.x = tx;
    H.target = f;
    FS.update(H.t, 0);
    f.root.position.set(tx, 2, 0); f.root.updateMatrixWorld(true);
    return { kind: kind, len: L, tx: tx, glb: !!f.glb, bones: f.glb ? f.glb.bones.length : 0 };
  };
  // 相机取景：包住玩家尾(-0.65) → 目标鱼吻端；az=0 正侧视，az=0.72 前 45°
  H.cam = function (opt) {
    opt = opt || {};
    const f = H.target, x0 = -0.65, x1 = f ? f.x + f.len / 2 : 1.5;
    const span = x1 - x0, cx = (x0 + x1) / 2, cy = 2 + (opt.dy || 0), az = opt.az || 0, fov = opt.fov || 40;
    C.fov = fov; C.aspect = window.innerWidth / window.innerHeight; C.updateProjectionMatrix();
    const th = Math.tan(fov * Math.PI / 360) * C.aspect, fill = opt.fill || 0.82;
    const d = (span / 2) / (th * fill) * (opt.dmul || 1);
    C.position.set(cx + Math.sin(az) * d, cy + (opt.el === undefined ? 0.06 : opt.el) * d, Math.cos(az) * d);
    C.lookAt(cx, cy, 0); C.updateMatrixWorld(true);
    return { cx: cx, cy: cy, d: d };
  };
  // 目标鱼「可见 vs 隐藏」帧差轮廓
  H.sil = function (thr) {
    thr = thr === undefined ? 30 : thr;
    const f = H.target;
    const W0 = R.domElement.width, H0 = R.domElement.height;
    let a, b, mask, x0, x1, y0, y1, cnt;
    // 可见性轮廓 = 「显示目标帧」-「隐藏目标帧」。WebGL 画布 drawImage 读回在个别帧会拿到同一帧（轮廓 0 像素，
    // 手机 390×844 上 34 种里偶发 4~6 种）→ 每帧多渲染一次 + 轮廓为 0 时整段重试（v10：2 次→5 次，实测 2 次仍偶发 6 种全 0）
    for (let attempt = 0; attempt < 5; attempt++) {
      f.root.visible = true; H.render(); H.render(); a = H.grab();
      f.root.visible = false; H.render(); H.render(); b = H.grab();
      const W = a.width, Hh = a.height, d = a.data, e = b.data;
      mask = new Uint8Array(W * Hh); x0 = W; x1 = -1; y0 = Hh; y1 = -1; cnt = 0;
      for (let y = 0; y < Hh; y++) for (let x = 0; x < W; x++) {
        const k = (y * W + x) * 4;
        const df = Math.abs(d[k] - e[k]) + Math.abs(d[k + 1] - e[k + 1]) + Math.abs(d[k + 2] - e[k + 2]);
        if (df > thr) { mask[y * W + x] = 1; cnt++; if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; }
      }
      if (cnt > 0 || attempt === 4) break;
    }
    f.root.visible = true;
    H._img = a; H._bg = b; H._mask = mask; H._mk = { W: W0, H: H0, x0: x0, x1: x1, y0: y0, y1: y1, cnt: cnt };
    return H._mk;
  };
  // 鳍像素探针（raw 渲染）：隐藏鳍材质网格 → 差分得到鳍覆盖，按身体投影后缘 (bodyX[0]) 切出尾鳍像素
  H.finProbe = function (thr) {
    thr = thr === undefined ? 24 : thr;
    const keep = H.raw; H.raw = true;
    const f = H.target; let fins = [], bodies = [];
    f.root.traverse(o => {
      if (!o.isSkinnedMesh) return;
      const m = o.material, nm = (m && m.name) || '';
      if ((m && m.transparent) || /_fin|fin_/.test(nm)) fins.push(o); else bodies.push(o);
    });
    // v10：鳍/尾像素探针只量目标鱼本身 —— 临时隐藏环境（礁石/珊瑚/海草/水面/粒子等，灯光保留）。
    // 出生点 6~22m 前景装饰环带加密后，侧视机位（z≈+6~12）背后可能正好有两丛珊瑚/海草把尾鳍挡住
    // （实测 shark tailPx 22785→0）；把环境从差分帧里排除后，量到的就是尾鳍自身像素，不再受场景遮挡影响。
    const envHide = [];
    for (const o of S.children) { if (o !== f.root && !o.isLight && o.visible) { o.visible = false; envHide.push(o); } }
    for (const m of fins) m.visible = false; H.render(); const b = H.grab();
    for (const m of fins) m.visible = true; H.render(); const a = H.grab();
    for (const o of envHide) o.visible = true;
    const W = a.width, Hh = a.height, d = a.data, e = b.data;
    const V = new THREE.Vector3(); let bx0 = 1e9, bx1 = -1e9, by0 = 1e9, by1 = -1e9;
    for (const o of bodies) {
      const pa = o.geometry.attributes.position;
      for (let k = 0; k < pa.count; k += 2) {
        o.getVertexPosition(k, V); V.applyMatrix4(o.matrixWorld); V.project(C);
        const sx = (V.x * 0.5 + 0.5) * W, sy = (-V.y * 0.5 + 0.5) * Hh;
        if (sx < bx0) bx0 = sx; if (sx > bx1) bx1 = sx; if (sy < by0) by0 = sy; if (sy > by1) by1 = sy;
      }
    }
    const cols = new Int32Array(W), bcols = new Int32Array(W);
    let cnt = 0, tailPx = 0, x0 = W, x1 = -1, y0 = Hh, y1 = -1;
    for (let y = 0; y < Hh; y++) for (let x = 0; x < W; x++) {
      const k = (y * W + x) * 4;
      const df = Math.abs(d[k] - e[k]) + Math.abs(d[k + 1] - e[k + 1]) + Math.abs(d[k + 2] - e[k + 2]);
      if (df > thr) { cnt++; cols[x]++; if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; if (x < bx0 - 1) tailPx++; }
      if (df > 30 && x >= bx0 - 1 && x <= bx1 + 1) bcols[x]++;
    }
    function maxIn(arr, a2, b2) { let m = 0; for (let i = Math.max(0, a2 | 0); i <= Math.min(W - 1, b2 | 0); i++) if (arr[i] > m) m = arr[i]; return m; }
    H.raw = keep;
    return {
      finMeshes: fins.length, finPx: cnt, tailPx: tailPx,
      bodyX: [Math.round(bx0), Math.round(bx1)], finX0: x0, finX1: x1,
      fishW: Math.round(bx1 - Math.min(x0, bx0)), tailLenPx: Math.round(Math.max(0, bx0 - x0)),
      tailMaxColH: maxIn(cols, x0, bx0 - 2), bodyMaxH: maxIn(bcols, bx0, bx1),
      tailLenPct: +(100 * Math.max(0, bx0 - x0) / Math.max(1, bx1 - Math.min(x0, bx0))).toFixed(1),
      tailHratio: +(maxIn(cols, x0, bx0 - 2) / Math.max(1, maxIn(bcols, bx0, bx1))).toFixed(2),
      tailPxPerLen: +(tailPx / Math.max(1, bx1 - bx0)).toFixed(1),
    };
  };
  return 'ok';
})()
"""

ANIM_JS = r"""
(function(kind, seconds) {
  const S2 = window.__S2, FS = window.__evo.fishSys, f = S2.target;
  const rest = f.glb.restQ, bones = f.glb.bones;
  const V = new THREE.Vector3(), step = 1/60, n = Math.round(seconds / step);
  const maxAng = new Array(bones.length).fill(0), rec = { tail: [], head: [] };
  const ph0 = f._wPh === undefined ? f.phase : f._wPh;
  function loc(b) { b.getWorldPosition(V); f.root.worldToLocal(V); return [V.x, V.y, V.z]; }
  for (let i = 0; i < n; i++) {
    FS.update(S2.t + i * step, step);
    for (let k = 0; k < bones.length; k++) {
      const q = bones[k].quaternion, r = rest[k];
      const d = Math.abs(q.x*r.x + q.y*r.y + q.z*r.z + q.w*r.w);
      const ang = 2 * Math.acos(Math.min(1, d)); if (ang > maxAng[k]) maxAng[k] = ang;
    }
    f.root.updateMatrixWorld(true);
    rec.tail.push(loc(bones[bones.length-1])); rec.head.push(loc(bones[1]));
  }
  const ph1 = f._wPh;
  function rng(a, idx) { let mn = 1e9, mx = -1e9; for (const p of a) { if (p[idx] < mn) mn = p[idx]; if (p[idx] > mx) mx = p[idx]; } return +(mx - mn).toFixed(4); }
  const phFreeze = f._wPh; f.yawV = 0; f._bendS = 0; FS.update(S2.t, 0); f.root.updateMatrixWorld(true);
  const z0 = loc(bones[bones.length-1])[2];
  f.yawV = 6; for (let i = 0; i < 30; i++) { f._wPh = phFreeze; FS.update(S2.t, 1/60); }
  f.root.updateMatrixWorld(true);
  const z1 = loc(bones[bones.length-1])[2];
  let steps = 0; while (steps < 150) { f.yawV = 0; f._wPh = phFreeze; FS.update(S2.t, 1/60); steps++; if (Math.abs(f._bendS || 0) < 0.02) break; }
  f.yawV = 0; f._bendS = 0; f._wPh = f.phase;
  return { kind: kind, len: +f.len.toFixed(2), waveRadPerS: +((ph1 - ph0) / seconds).toFixed(2),
    boneAmpDeg: maxAng.map(v => +(v * 180 / Math.PI).toFixed(2)),
    tailSwingZ: rng(rec.tail, 2), headSwingZ: rng(rec.head, 2), tailSwingY: rng(rec.tail, 1),
    swingRatioTailHead: +(rng(rec.tail, 2) / Math.max(1e-4, rng(rec.head, 2))).toFixed(1),
    turnBendTailZ: +(z1 - z0).toFixed(4), bendReleaseSteps: steps, bendAfter: +(f._bendS || 0).toFixed(4),
    shaderWave: !!(f.glb.wave) };
})(KIND, SECONDS)
"""


class Browser:
    def __init__(self, w=1440, h=900):
        self.w, self.h = w, h
        self.prof = os.environ.get("TMPDIR", "/tmp") + "/s2-check-profile"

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
        ], stdout=subprocess.DEVNULL, stderr=subprocess.PIPE)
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
            return "JSERR: " + str(r["exceptionDetails"].get("exception", {}).get("description", "?"))[:400]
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


async def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--url", default="http://127.0.0.1:8932/index.html?q=high")
    ap.add_argument("--out", default=os.path.join(ROOT, "shots2"))
    ap.add_argument("--lite", action="store_true", help="append &lite=1 (assets/fish_m)")
    ap.add_argument("--kinds", default="")
    ap.add_argument("--tag", default="")
    ap.add_argument("--w", type=int, default=1440); ap.add_argument("--h", type=int, default=900)
    ap.add_argument("--composite", action="store_true")
    ap.add_argument("--anim", action="store_true")
    a = ap.parse_args()
    os.makedirs(a.out, exist_ok=True)
    url = a.url + ("&lite=1" if a.lite else "")
    kinds = a.kinds.split(",") if a.kinds else KINDS
    b = Browser(a.w, a.h); await b.start()
    try:
        await b.goto(url)
        t0 = 0
        while t0 < 60:
            if await b.ev("!!(window.__evo && window.__glbReady + window.__glbFailed >= 34)") is True: break
            await asyncio.sleep(0.5); t0 += 0.5
        if await b.ev("!!window.__evo") is not True: raise SystemExit("game did not boot: " + str(await b.ev("window.__errs")))
        await b.ev("window.__evo.startGame()"); await asyncio.sleep(0.7)
        await b.ev(HARNESS); await asyncio.sleep(0.2)
        rows = []
        for k in kinds:
            await b.ev(f"window.__S2.place('{k}')")
            await b.ev("window.__S2.cam({az:0, fill:0.84})")
            await b.ev("window.__S2.raw = true")
            d = json.loads(await b.ev("JSON.stringify(window.__S2.finProbe(24))"))
            await b.ev("window.__S2.raw = false; window.__S2.cam({az:0, fill:0.84}); window.__S2.render()")
            d["kind"] = k
            await b.shot(os.path.join(a.out, f"s2{a.tag}_{k}.png"))
            rows.append(d)
            print(json.dumps(d, ensure_ascii=False), flush=True)
        anim = []
        if a.anim:
            for k in (CHECK6 + ['puffer', 'sunfish', 'dolphin']):
                await b.ev(f"window.__S2.place('{k}', {{phase: 0.35}})")
                r = await b.ev(ANIM_JS.replace("KIND", json.dumps(k)).replace("SECONDS", "0.5"))
                print("ANIM", r, flush=True); anim.append(json.loads(r) if r.startswith("{") else r)
        parts = []
        if a.composite:
            pdir = os.path.join(a.out, "s2_check_parts"); os.makedirs(pdir, exist_ok=True)
            for k in CHECK6:
                for view, camjs in (("side", "window.__S2.cam({az:0, fill:0.84})"), ("q45", "window.__S2.cam({az:0.72, fill:0.8})")):
                    await b.ev(f"window.__S2.place('{k}', {{phase: 1.1}})")
                    await b.ev(camjs)
                    await b.ev("window.__S2.render()")
                    p = os.path.join(pdir, f"{k}_{view}.png"); await b.shot(p); parts.append((k, view, p))
            compose(parts, os.path.join(a.out, "s2_check.png"))
        print("errors:", b.errs or "none")
        json.dump({"kinds": rows, "anim": anim, "errors": b.errs}, open(os.path.join(a.out, f"s2{a.tag}_report.json"), "w"), ensure_ascii=False, indent=1)
    finally:
        await b.close()


def compose(parts, out_path, cell=(720, 450), cols=4):
    """6 鱼 × (侧视, 45°) → 4 列 × 3 行拼图，左上角标 kind/view。"""
    try:
        from PIL import Image, ImageDraw
    except Exception as e:  # Pillow 缺失时跳过拼图
        print("compose skipped (no Pillow):", e); return
    rows = (len(parts) + cols - 1) // cols
    sheet = Image.new("RGB", (cols * cell[0], rows * cell[1]), (4, 16, 26))
    dr = ImageDraw.Draw(sheet)
    for i, (kind, view, p) in enumerate(parts):
        im = Image.open(p).convert("RGB").resize(cell, getattr(Image, "LANCZOS", Image.BICUBIC))
        x, y = (i % cols) * cell[0], (i // cols) * cell[1]
        sheet.paste(im, (x, y))
        dr.rectangle([x, y, x + 150, y + 20], fill=(0, 0, 0))
        dr.text((x + 6, y + 5), f"{kind} / {view}", fill=(220, 250, 255))
    sheet.save(out_path)
    print("composite:", out_path, sheet.size)


if __name__ == "__main__":
    asyncio.run(main())
