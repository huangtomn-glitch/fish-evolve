#!/usr/bin/env python3
"""m3_check.py —— m3 验收：掠食者口部（口腔+牙齿+uJaw 张口）+ glb 鱼游动活力（体波/弯身/鳍划水）。

真实 index.html + CDP headless（ANGLE Metal）。用法（仓库根目录起 http 服务 :8811）:
  python3 tools/m3_check.py --tag after                 # 桌面 1440×900 ?q=high
  python3 tools/m3_check.py --tag after --mobile        # 390×844 ?q=medium&lite=1（fish_m）
  python3 tools/m3_check.py --tag before --kinds wrasse,clown,shark,dolphin

做三件事（全部在真实游戏里、用游戏自己的后处理管线渲染）：
  A. 嘴：H.place(kind) 把一条 glb 鱼摆在镜头前 → 只改 f.jaw.value 0 / 0.95 → 画布像素差分
     （头端 headPx / 体后 rearPx）；鲨鱼类存 closed/open PNG → PIL 统计「口腔框内亮白像素占比」；
  B. 鳍：固定 uJaw，按相位 0/1.2/2.4/3.6 调 FS.wagGlb → 4 帧画布差分，鳍材质网格隐藏帧当鳍区掩膜 →
     逐对帧「鳍区像素变化率」；另存两帧 PNG（m3_fish_t0/t1）；
  C. 波：24 相位扫一个周期 → 各骨侧向摆幅（体长比）+ 正弦拟合 R²；转向 yawV=2 → 尾端侧移/弯身角；
     dt 无关与 4.5 rad/s 封顶（1/60×60 / 1/20×20 / 0.1×10 走 1s 后相位一致）。
输出: shots2/m3_<tag>_<device>.json + shots2/m3_shark_mouth_*.png（桌面）/ m3_*_mobile.png + shots2/m3_fish_t0/t1.png
"""
import argparse, asyncio, base64, json, os, subprocess, sys, urllib.request

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.dirname(HERE)
CHROME = os.environ.get("CHROME") or os.path.expanduser(
    "~/.hermes/tools/chromium-1208/chrome-mac-arm64/Google Chrome for Testing.app/Contents/MacOS/Google Chrome for Testing")
EXTRA = ["--use-angle=metal", "--ignore-gpu-blocklist", "--enable-gpu-rasterization"]
KINDS = ["wrasse", "clown", "shark", "dolphin"]

HARNESS = r"""
(function () {
  if (window.__M3) return 'already';
  const E = window.__evo, R = E.renderer, C = E.camera, S = E.scene, P = E.post, FS = E.fishSys, PL = E.player;
  window.requestAnimationFrame = function () { return 0; };
  const H = window.__M3 = { t: 10 };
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
    for (const f of FS.list.slice()) if (!PL.f || f !== PL.f) FS.remove(f);
    if (!PL.f) return { err: 'no player fish' };
    PL.f.root.visible = false;                       // 只留目标鱼
    PL.x = 0; PL.y = 2; PL.z = 0; PL.vx = 0; PL.vy = 0; PL.vz = 0; PL.yaw = 0; PL.dir = 1; PL.tilt = 0;
    PL.f.root.position.set(0, 2, 0);
    const sp = FS.SPECIES[kind], sc = opt.scale || 1, L = sp.len * sc;
    const tx = 0.0;
    const f = FS.spawn(kind, { x: tx, y: 2, z: 0, dir: 1, scale: sc });
    if (!f) return { err: 'spawn fail' };
    f.speed = 0; f.baseSpeed = 0; f.wobA = 0; f.wobZ = 0; f.wobF = 0; f.dir = 1; f.visYaw = 0; f.yawV = 0; f.bankV = 0;
    f.phase = 1.1; f.laneY = 2; f.laneZ = 0; f.y = 2; f.z = 0; f.x = tx;
    H.target = f;
    FS.update(H.t, 0);
    f.root.position.set(tx, 2, 0); f.root.updateMatrixWorld(true);
    const wv = f.glb && f.glb.wave;
    return { kind: kind, glb: !!f.glb, jawUniform: !!f.jaw, hasWave: !!wv, len: L, x: tx,
      jawAmp: wv && wv.jawAmp ? +wv.jawAmp.value.toFixed(4) : null,
      jawX: wv && wv.jawX ? wv.jawX.value.toArray().map(v => +v.toFixed(4)) : null,
      jawLine: wv && wv.jawLine ? wv.jawLine.value.toArray().map(v => +v.toFixed(4)) : null,
      finAttr: !!(f.parts.body && H.finMesh(f)) };
  };
  H.finMesh = function (f) {
    let fm = null;
    f.parts.body.traverse(o => {
      if (fm || !o.isSkinnedMesh) return;
      const nm = (Array.isArray(o.material) ? o.material[0] : o.material).name || '';
      if (/_fin$/i.test(nm)) fm = o;
    });
    return fm;
  };
  H.cam = function (opt) {
    opt = opt || {};
    const f = H.target, L = f.len * (f.scale || 1);
    const span = L * (opt.spanK || 1.18), cx = f.x + L * (opt.cxOff || 0), cy = 2 + (opt.dy || 0), az = opt.az || 0, fov = opt.fov || 38;
    C.fov = fov; C.aspect = window.innerWidth / window.innerHeight; C.updateProjectionMatrix();
    const th = Math.tan(fov * Math.PI / 360) * C.aspect, fill = opt.fill || 0.88;
    const d = (span / 2) / (th * fill) * (opt.dmul || 1);
    C.position.set(cx + Math.sin(az) * d, cy + (opt.el === undefined ? 0.05 : opt.el) * d, Math.cos(az) * d);
    C.lookAt(cx, cy, 0); C.updateMatrixWorld(true);
    f.root.updateMatrixWorld(true);
    return { cx: +cx.toFixed(3), cy: cy, d: +d.toFixed(3) };
  };
  H.setJaw = function (v, t) { if (H.target && H.target.jaw) H.target.jaw.value = v; H.render(t); };
  // 口腔框（模型空间 → 屏幕像素）：有 jawline（真实口裂）按 uJawLine/uJawX 投影，否则退回 jawGeo 头端带
  H.mouthBox = function () {
    const f = H.target, wv = f.glb && f.glb.wave; if (!wv) return null;
    const V = new THREE.Vector3(); let xa, xb, ya, yb, za, zb;
    const jx = wv.jawX ? wv.jawX.value : { x: 0, y: 0 }, jl = wv.jawLine ? wv.jawLine.value : null, jg = wv.jawGeo.value;
    if (jl && jx.y > 0) {
      xa = jx.x - 0.02; xb = jl.w + 0.01;
      const zl0 = jl.x, zl1 = jl.x + jl.y * (jx.x - jl.w) + jl.z;
      ya = Math.min(zl0, zl1) - 0.065; yb = Math.max(zl0, zl1) + 0.050;
      za = -0.075; zb = 0.075;
    } else {
      xa = jg.x + 0.52 * jg.y; xb = jg.x + jg.y; ya = jg.z - 0.5 * jg.w; yb = jg.z + 0.25 * jg.w; za = -0.075; zb = 0.075;
    }
    const W = R.domElement.width, Hh = R.domElement.height, mb = f.parts.body.matrixWorld;
    let x0 = W, y0 = Hh, x1 = -1, y1 = -1;
    for (const X of [xa, xb]) for (const Y of [ya, yb]) for (const Z of [za, zb]) {
      V.set(X, Y, Z).applyMatrix4(mb).project(C);
      const px = (V.x * 0.5 + 0.5) * W, py = (-V.y * 0.5 + 0.5) * Hh;
      if (px < x0) x0 = px; if (px > x1) x1 = px; if (py < y0) y0 = py; if (py > y1) y1 = py;
    }
    x0 = Math.max(0, Math.floor(x0)); y0 = Math.max(0, Math.floor(y0)); x1 = Math.min(W - 1, Math.ceil(x1)); y1 = Math.min(Hh - 1, Math.ceil(y1));
    return { x0: x0, y0: y0, x1: x1, y1: y1, W: W, H: Hh };
  };
  // uJaw 0 → jv 的逐像素差分（头端/体后切分同 j1：体后 45% 必须为 0）
  H.jawProbe = function (thr, jv) {
    thr = thr === undefined ? 24 : thr; jv = jv === undefined ? 0.95 : jv;
    const f = H.target; if (!f || !f.jaw) return { err: 'no jaw' };
    let a, b;
    for (let attempt = 0; attempt < 4; attempt++) {
      f.jaw.value = 0; H.render(); H.render(); a = H.grab();
      f.jaw.value = jv; H.render(); H.render(); b = H.grab();
      let dd = 0; const d0 = a.data, e0 = b.data;
      for (let k = 0; k < d0.length; k += 4) { if (Math.abs(d0[k] - e0[k]) + Math.abs(d0[k + 1] - e0[k + 1]) + Math.abs(d0[k + 2] - e0[k + 2]) > thr) { dd++; if (dd > 301) break; } }
      if (dd > 300) break;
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
    return { W: W, H: Hh, diffPx: cnt, diffPct: +(100 * cnt / (W * Hh)).toFixed(3), headPx: headCnt, rearPx: rearCnt,
      darkerPx: darker, brighterPx: brighter, bbox: [x0, y0, x1, y1], splitX: Math.round(split), thr: thr, jaw: jv };
  };
  // 鳍/体波 4 帧差分：固定 jaw，phis = [0,1.2,2.4,3.6] 逐帧 wagGlb(外部相位) → 画布 grab；
  // 鳍区掩膜 = 「鳍材质网格可见 vs 隐藏」差分像素（第 0 帧）
  H.finProbe = function (opt) {
    opt = opt || {};
    const f = H.target, g = f.glb; if (!g) return { err: 'no glb' };
    const thr = opt.thr === undefined ? 24 : opt.thr;
    if (f.jaw) f.jaw.value = 0;
    f.yawV = 0; f._bendS = 0;
    const phis = opt.phis || [0, 1.2, 2.4, 3.6];
    const fm = H.finMesh(f);
    const frames = [];
    for (let k = 0; k < phis.length; k++) {
      f._wPh = undefined; FS.wagGlb(f, phis[k], 1.0); H.render();
      frames.push(H.grab());
    }
    // 掩膜：鳍网格隐藏帧 vs 第 0 帧
    if (fm) fm.visible = false; H.render(); const noFin = H.grab(); if (fm) fm.visible = true;
    H.render();
    const W = frames[0].width, Hh = frames[0].height, m0 = frames[0].data, nf = noFin.data;
    const mask = new Uint8Array(W * Hh); let maskPx = 0;
    for (let p = 0, k = 0; p < W * Hh; p++, k += 4) {
      if (Math.abs(m0[k] - nf[k]) + Math.abs(m0[k + 1] - nf[k + 1]) + Math.abs(m0[k + 2] - nf[k + 2]) > thr) { mask[p] = 1; maskPx++; }
    }
    const pairs = [];
    // 前段区（胸鳍/腹鳍所在，体波幅 _wx² 很小）：屏幕 x > 鱼体 62% 处（投影前 38% 体长）为界
    const V = new THREE.Vector3(); V.set(f.x + f.len * 0.12, 2, 0).project(C); const splitX = (V.x * 0.5 + 0.5) * W;
    let fmFront = 0; for (let y = 0; y < Hh; y++) for (let x = Math.ceil(splitX); x < W; x++) if (mask[y * W + x]) fmFront++;
    for (let k = 0; k + 1 < frames.length; k++) {
      const A = frames[k].data, B = frames[k + 1].data;
      let all = 0, fin = 0, front = 0;
      for (let p = 0, j = 0; p < W * Hh; p++, j += 4) {
        const df = Math.abs(A[j] - B[j]) + Math.abs(A[j + 1] - B[j + 1]) + Math.abs(A[j + 2] - B[j + 2]);
        if (df > thr) { all++; if (mask[p]) { fin++; if ((p % W) >= splitX) front++; } }
      }
      pairs.push({ allPx: all, allPct: +(100 * all / (W * Hh)).toFixed(3), finPx: fin, finPct: +(100 * fin / Math.max(1, maskPx)).toFixed(2),
        frontPx: front, frontPct: +(100 * front / Math.max(1, fmFront)).toFixed(2) });
    }
    // 独立鳍驱动证据：固定体波相位，仅 鳍幅 0 ↔ 名义值（uFin.x）差分（旧版无 uFin → 0）
    let finOnlyPx = 0, finOnlyMaskPx = 0, hasFinU = !!(g.wave && g.wave.fin);
    if (hasFinU) {
      f._wPh = undefined; FS.wagGlb(f, phis[0], 1.0); const nom = g.wave.fin.value.x;
      g.wave.fin.value.x = 0; H.render(); const F0 = H.grab();
      g.wave.fin.value.x = nom; H.render(); const F1 = H.grab();
      for (let p = 0, j = 0; p < W * Hh; p++, j += 4) {
        const df = Math.abs(F0.data[j] - F1.data[j]) + Math.abs(F0.data[j + 1] - F1.data[j + 1]) + Math.abs(F0.data[j + 2] - F1.data[j + 2]);
        if (df > thr) { finOnlyPx++; if (mask[p]) finOnlyMaskPx++; }
      }
    }
    return { W: W, H: Hh, finMesh: !!fm, finMaskPx: maskPx, finMaskPct: +(100 * maskPx / (W * Hh)).toFixed(2), finFrontPx: fmFront, phis: phis,
      hasFinU: hasFinU, finOnlyPx: finOnlyPx, finOnlyPct: +(100 * finOnlyPx / (W * Hh)).toFixed(3), finOnlyMaskPct: +(100 * finOnlyMaskPx / Math.max(1, maskPx)).toFixed(2),
      pairs: pairs, finPctMin: Math.min.apply(null, pairs.map(p => p.finPct)), frontPctMin: Math.min.apply(null, pairs.map(p => p.frontPct)),
      hasAttr: !!(fm && fm.geometry.attributes && fm.geometry.attributes._fin && fm.geometry.attributes._jaw) };
  };
  // 24 相位扫一个周期：各骨侧向（vertical 种类用竖直）摆幅（÷ 体长）+ 正弦拟合 R²
  H.waveProbe = function () {
    const f = H.target, g = f.glb; if (!g) return { err: 'no glb' };
    const swp = FS.SWIM ? (FS.SWIM[f.kind] || {}) : {};
    const vert = f.kind === 'dolphin' || f.kind === 'orca';
    if (f.jaw) f.jaw.value = 0;
    f.yawV = 0; f._bendS = 0;
    const N = 24, nb = g.bones.length, ser = [], v = new THREE.Vector3();
    for (let i = 0; i < nb; i++) ser.push([]);
    for (let i = 0; i < N; i++) {
      f._wPh = undefined; FS.wagGlb(f, 2 * Math.PI * i / N, 1.0); f.root.updateMatrixWorld(true);
      for (let b = 0; b < nb; b++) { g.bones[b].getWorldPosition(v); ser[b].push(vert ? v.y : v.z); }
    }
    const out = [];
    for (let b = 0; b < nb; b++) {
      const z = ser[b]; let mean = 0; for (let i = 0; i < N; i++) mean += z[i] / N;
      let mn = 1e9, mx = -1e9, a = 0, c = 0, ss = 0;
      for (let i = 0; i < N; i++) {
        const th = 2 * Math.PI * i / N, d = z[i] - mean;
        if (z[i] < mn) mn = z[i]; if (z[i] > mx) mx = z[i];
        a += d * Math.sin(th) * 2 / N; c += d * Math.cos(th) * 2 / N; ss += d * d;
      }
      let sse = 0; for (let i = 0; i < N; i++) { const th = 2 * Math.PI * i / N, fit = a * Math.sin(th) + c * Math.cos(th), r = (z[i] - mean) - fit; sse += r * r; }
      out.push({ name: g.bones[b].name, amp: +((mx - mn) / 2 / f.len).toFixed(4), r2: +(1 - sse / Math.max(1e-12, ss)).toFixed(3), ph: +Math.atan2(c, a).toFixed(2) });
    }
    const amp = out.map(o => o.amp);
    return { vert: vert, len: +f.len.toFixed(2), bones: out, tailAmp: amp[amp.length - 1], headAmp: amp[0], midAmp: amp[Math.floor(nb / 2)],
      mono: amp.every((v2, i) => i === 0 || v2 >= amp[i - 1] - 1e-3), r2min: Math.min.apply(null, out.map(o => o.r2)) };
  };
  // 转向弯身：yawV=2 → 尾端侧移（体长比）与 _bendS
  H.bendProbe = function (yv) {
    yv = yv === undefined ? 2.0 : yv;
    const f = H.target, g = f.glb; if (!g) return { err: 'no glb' };
    if (f.jaw) f.jaw.value = 0;
    const v = new THREE.Vector3(), nb = g.bones.length;
    f.yawV = 0; f._bendS = 0; f._wPh = undefined; FS.wagGlb(f, 0, 1.0);
    f.root.updateMatrixWorld(true); g.bones[nb - 1].getWorldPosition(v); const z0 = v.z, x0 = v.x;
    f.yawV = yv; f._bendS = undefined; f._wPh = undefined; FS.wagGlb(f, 0, 1.0);
    f.root.updateMatrixWorld(true); g.bones[nb - 1].getWorldPosition(v);
    const r = { bendS: +(f._bendS || 0).toFixed(4), tailDz: +((v.z - z0) / f.len).toFixed(4), tailDx: +((v.x - x0) / f.len).toFixed(4) };
    f.yawV = 0; f._bendS = 0; return r;
  };
  // dt 无关 + 封顶：1s 内分别用 dt=1/60×60 / 1/20×20 / 0.1×10 推 _wPh，比相位增量；spd=2.5 看 rate 封顶
  H.dtProbe = function (spdk) {
    spdk = spdk === undefined ? 1.0 : spdk;
    const f = H.target, g = f.glb; if (!g) return { err: 'no glb' };
    if (f.jaw) f.jaw.value = 0;
    const run = (dt, n) => { f._wPh = 0; for (let i = 0; i < n; i++) FS.wagGlb(f, 0, spdk, dt); return f._wPh; };
    const a = run(1 / 60, 60), b = run(1 / 20, 20), c = run(0.1, 10), d = run(1 / 24, 24);
    return { spdK: spdk, ph60: +a.toFixed(4), ph20: +b.toFixed(4), ph10: +c.toFixed(4), ph24: +d.toFixed(4), maxDiff: +Math.max(Math.abs(a - b), Math.abs(a - c), Math.abs(a - d)).toFixed(4) };
  };
  return 'ok';
})()
"""


class Browser:
    def __init__(self, w=1440, h=900, tag="m3"):
        self.w, self.h = w, h
        self.prof = os.environ.get("TMPDIR", "/tmp") + f"/m3-check-profile-{tag}"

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


def pil_white(path, box, thr=24, closed_path=None):
    """PIL 像素统计：box 内亮白像素（min(R,G,B)>=170 且 max-min<=50）占比（%）。"""
    from PIL import Image
    import numpy as np
    im = np.asarray(Image.open(path).convert("RGB")).astype(np.int16)
    H, W = im.shape[:2]
    # box 是画布像素坐标（canvas 分辨率），页面截图可能是 CSS 像素（手机 canvas 0.8×）→ 按比例换算到截图坐标
    bw, bh = float(box.get("W") or W), float(box.get("H") or H)
    x0 = max(0, int(round(box["x0"] / bw * W))); x1 = min(W - 1, int(round(box["x1"] / bw * W)))
    y0 = max(0, int(round(box["y0"] / bh * H))); y1 = min(H - 1, int(round(box["y1"] / bh * H)))
    c = im[y0:y1 + 1, x0:x1 + 1]
    if c.size == 0: return {"err": "empty box"}
    mn = c.min(axis=2); mx = c.max(axis=2)
    L = 0.2126 * c[:, :, 0] + 0.7152 * c[:, :, 1] + 0.0722 * c[:, :, 2]
    white = (mn >= 170) & ((mx - mn) <= 50)
    bright = (L >= 190) & ((mx - mn) <= 75) & (mn >= 110)     # 水下偏青光的牙釉质（手机 medium 档）仍计入
    area = c.shape[0] * c.shape[1]
    out = {"box": [int(x0), int(y0), int(x1), int(y1)], "boxArea": int(area), "whitePx": int(white.sum()),
           "whitePct": round(100.0 * float(white.sum()) / area, 3),
           "brightPx": int(bright.sum()), "brightPct": round(100.0 * float(bright.sum()) / area, 3),
           "meanRGB": [int(v) for v in c.reshape(-1, 3).mean(axis=0)]}
    dark = (mx <= 70)
    out["darkPx"] = int(dark.sum()); out["darkPct"] = round(100.0 * float(dark.sum()) / area, 3)
    if closed_path:
        im0 = np.asarray(Image.open(closed_path).convert("RGB")).astype(np.int16)
        c0 = im0[y0:y1 + 1, x0:x1 + 1]
        mn0 = c0.min(axis=2); mx0 = c0.max(axis=2)
        L0 = 0.2126 * c0[:, :, 0] + 0.7152 * c0[:, :, 1] + 0.0722 * c0[:, :, 2]
        w0 = (mn0 >= 170) & ((mx0 - mn0) <= 50)
        b0 = (L0 >= 190) & ((mx0 - mn0) <= 75) & (mn0 >= 110)
        d0 = (mx0 <= 70)
        out["closedWhitePx"] = int(w0.sum()); out["closedWhitePct"] = round(100.0 * float(w0.sum()) / area, 3)
        out["closedBrightPx"] = int(b0.sum()); out["closedBrightPct"] = round(100.0 * float(b0.sum()) / area, 3)
        out["closedDarkPx"] = int(d0.sum()); out["closedDarkPct"] = round(100.0 * float(d0.sum()) / area, 3)
    return out


def img_diff_pil(a_path, b_path, thr=24):
    from PIL import Image
    import numpy as np
    A = np.asarray(Image.open(a_path).convert("RGB")).astype(np.int16)
    B = np.asarray(Image.open(b_path).convert("RGB")).astype(np.int16)
    if A.shape != B.shape: return {"err": f"shape {A.shape} vs {B.shape}"}
    df = np.abs(A - B).sum(axis=2)
    H, W = df.shape
    m = df > thr
    return {"diffPx": int(m.sum()), "diffPct": round(100 * float(m.sum()) / (W * H), 3)}


async def wait_ready(b):
    t0 = 0
    while t0 < 80:
        r = await b.ev("!!(window.__evo && (window.__glbReady + window.__glbFailed) >= 34)")
        if r is True: break
        await asyncio.sleep(0.5); t0 += 0.5
    return json.loads(await b.ev("JSON.stringify({ready: window.__glbReady, failed: window.__glbFailed, base: window.__glbBase, evo: !!window.__evo, errs: window.__errs})"))


async def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--url", default="http://127.0.0.1:8811/index.html?q=high")
    ap.add_argument("--out", default=os.path.join(ROOT, "shots2"))
    ap.add_argument("--kinds", default=",".join(KINDS))
    ap.add_argument("--tag", default="after")
    ap.add_argument("--mobile", action="store_true")
    ap.add_argument("--fps", type=int, default=0, help="开局后先测 N ms 帧率（不装 harness）")
    a = ap.parse_args()
    dev = "mobile" if a.mobile else "desktop"
    w, h = (390, 844) if a.mobile else (1440, 900)
    url = a.url
    if a.mobile and "lite=1" not in url:
        url += ("&" if "?" in url else "?") + "lite=1"
    kinds = [k for k in a.kinds.split(",") if k]
    rep = {"view": [w, h], "device": dev, "url": url, "kinds": kinds, "mouth": {}, "fins": {}, "wave": {}, "bend": {}, "dt": {}, "fps": None}
    os.makedirs(a.out, exist_ok=True)
    sfx = "_mobile" if a.mobile else ""
    b = Browser(w, h, tag=f"{a.tag}-{dev}")
    await b.start()
    try:
        await b.goto(url)
        rep["glb"] = await wait_ready(b)
        if await b.ev("!!window.__evo") is not True: raise SystemExit("no boot: " + str(await b.ev("window.__errs")))
        await b.ev("window.__evo.startGame()")
        await asyncio.sleep(1.2)
        if a.fps:
            rep["fps"] = await b.ev(f"window.__evo.measureFps({a.fps}).then(v => v)")
        await b.ev(HARNESS); await asyncio.sleep(0.2)
        # ---------- A. 嘴 ----------
        for k in kinds:
            info = json.loads(await b.ev(f"JSON.stringify(window.__M3.place('{k}'))"))
            await b.ev("window.__M3.cam({az:0, spanK:1.14})")                 # 整鱼侧视：uJaw 差分（rearPx 必须 0，与 j1 同口径）
            pr = json.loads(await b.ev("JSON.stringify(window.__M3.jawProbe(24, 0.95))"))
            await b.ev("window.__M3.cam({az:0, spanK:0.80, cxOff:0.22, fov:55})")     # 头部近景（口腔/牙在画面里够大：桌面/手机一致）
            mb = json.loads(await b.ev("JSON.stringify(window.__M3.mouthBox())"))
            row = {"place": info, "probe": pr, "mouthBox": mb, "white": {}}
            if k in ("shark", "hammerhead", "whaleshark", "barracuda", "angler", "grouper", "lionfish", "orca"):
                p0 = os.path.join(a.out, f"m3_{k}_mouth_closed{sfx}.png")
                p1 = os.path.join(a.out, f"m3_{k}_mouth_open{sfx}.png")
                await b.ev("window.__M3.setJaw(0)")
                await b.shot(p0)
                await b.ev("window.__M3.setJaw(0.95)")
                await b.shot(p1)
                row["white"]["side"] = pil_white(p1, mb, closed_path=p0) if mb else None
                if k == "shark":
                    # 45° 前侧视角
                    await b.ev("window.__M3.setJaw(0); window.__M3.cam({az:0.78, spanK:0.74, cxOff:0.20, fill:0.9, fov:55})")
                    mb45 = json.loads(await b.ev("JSON.stringify(window.__M3.mouthBox())"))
                    p2 = os.path.join(a.out, f"m3_{k}_mouth_closed_45{sfx}.png")
                    p3 = os.path.join(a.out, f"m3_{k}_mouth_open_45{sfx}.png")
                    await b.shot(p2)
                    await b.ev("window.__M3.setJaw(0.95)")
                    await b.shot(p3)
                    row["white"]["q45"] = pil_white(p3, mb45, closed_path=p2) if mb45 else None
                    await b.ev("window.__M3.cam({az:0, spanK:0.80, cxOff:0.22, fov:55}); window.__M3.setJaw(0)")
            rep["mouth"][k] = row
        # ---------- B/C. 鳍 + 波 + 弯身 + dt ----------
        for k in kinds:
            info = json.loads(await b.ev(f"JSON.stringify(window.__M3.place('{k}'))"))
            await b.ev("window.__M3.cam({az:0, spanK:1.14})")
            fp = json.loads(await b.ev("JSON.stringify(window.__M3.finProbe({}))"))
            rep["fins"][k] = fp
            if k == kinds[-1] or k == "shark":
                pf = "m3_fish" if k == "shark" else f"m3_fish_{k}"
                p0 = os.path.join(a.out, f"{pf}_t0{sfx}.png"); p1 = os.path.join(a.out, f"{pf}_t1{sfx}.png")
                await b.ev("window.__M3.setJaw(0); window.__M3.cam({az:0, spanK:1.14}); (()=>{const f=window.__M3.target; f._wPh=undefined; window.__evo.fishSys.wagGlb(f, 0.0, 1.0); window.__M3.render();})()")
                await b.shot(p0)
                await b.ev("(()=>{const f=window.__M3.target; f._wPh=undefined; window.__evo.fishSys.wagGlb(f, 1.2, 1.0); window.__M3.render();})()")
                await b.shot(p1)
                rep["fins"][k]["pngDiff"] = img_diff_pil(p0, p1)
            rep["wave"][k] = json.loads(await b.ev("JSON.stringify(window.__M3.waveProbe())"))
            rep["bend"][k] = json.loads(await b.ev("JSON.stringify(window.__M3.bendProbe(2.0))"))
            rep["dt"][k] = json.loads(await b.ev("JSON.stringify(window.__M3.dtProbe(1.0))"))
        rep["dtFast"] = json.loads(await b.ev("JSON.stringify(window.__M3.dtProbe(2.5))"))
        rep["errs"] = await b.ev("JSON.stringify(window.__errs)")
        rep["jsErrs"] = b.errs
        out = os.path.join(a.out, f"m3_{a.tag}_{dev}.json")
        json.dump(rep, open(out, "w", encoding="utf-8"), ensure_ascii=False, indent=1)
        print("saved", out)
        for k in kinds:
            m = rep["mouth"][k]; f = rep["fins"][k]; wv = rep["wave"][k]
            print(f"[{k}] jaw diffPx={m['probe'].get('diffPx')} headPx={m['probe'].get('headPx')} rearPx={m['probe'].get('rearPx')} white={json.dumps(m['white'], ensure_ascii=False)[:300]}")
            print(f"[{k}] finMaskPx={f.get('finMaskPx')} finPct={[p['finPct'] for p in f.get('pairs', [])]} frontPct={[p['frontPct'] for p in f.get('pairs', [])]} frontMin={f.get('frontPctMin')} finOnlyPx={f.get('finOnlyPx')} finOnlyPct={f.get('finOnlyPct')} finOnlyMaskPct={f.get('finOnlyMaskPct')} hasFinU={f.get('hasFinU')} hasAttr={f.get('hasAttr')}")
            print(f"[{k}] tailAmp={wv.get('tailAmp')} headAmp={wv.get('headAmp')} midAmp={wv.get('midAmp')} r2min={wv.get('r2min')} mono={wv.get('mono')} bend={rep['bend'][k]}")
        print("dt:", json.dumps(rep["dt"]), "dtFast:", json.dumps(rep["dtFast"]), "errs:", rep["errs"], rep["jsErrs"])
    finally:
        await b.close()


if __name__ == "__main__":
    asyncio.run(main())
