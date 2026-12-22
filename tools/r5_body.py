#!/usr/bin/env python3
"""r5_body.py —— r5 鱼类柔韧度验收：连续 S 形行波 / 头部稳定 / 幅度包络 / 随速 / 胸鳍 1:2 与静止扇动 / 转弯弯身 / 4 帧差分。

真实 index.html + CDP headless（ANGLE Metal）；停 rAF 手推相位（FS.wagGlb，dt=undefined 外部相位）扫一个周期：
  1) 顶视（海豚用侧视，竖向拍尾）正交渲染：鱼体网格（隐藏 _fin 鳍网格）→ 逐列亮度质心 = 体表侧移中心线
     → 沿躯干 11 个 x 站位（u = 吻 0 → 尾柄）取 z（海豚取 y）序列；另用 CPU 复算（applyBoneTransform + 同一着色器公式）
     对同一 11 站位 + 尾鳍尖（_fin=5, _tip>0.85）+ 左右胸鳍（_fin=1, _tip>0.65）采样，GPU/CPU 互校。
  2) Python 拟合：每站位正弦幅/相位/R²；相位- u 线性回归 → 波长 λ；包络（头 <0.03L、尾柄 ~0.10L、尾鳍尖 >0.10L）。
  3) 速率：dt=1/60 单步 → 体波角速度 / 鳍相位角速度（巡游应 1:2；停/近停体波 0、鳍 1.9 rad/s 缓扇）；dt 无关。
  4) 转弯：yawV=2/3 → 弯身角、尾端侧移、逐骨弯身梯度（弧）+ 尾相偏。
  5) 4 帧差分（θ=0/π2/π/3π2，游戏后处理管线侧视）：鱼体/尾区/鳍区像素变化率；另存 r5_body_t0/t1/t2.png。

用法（仓库根目录起 http 服务 :8811）：
  TMPDIR=/tmp/r5tmp python3 tools/r5_body.py --tag after
  TMPDIR=/tmp/r5tmp python3 tools/r5_body.py --tag after --mobile
"""
import argparse, asyncio, base64, json, math, os, sys

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.dirname(HERE)
sys.path.insert(0, HERE)
from m3_check import Browser, wait_ready  # noqa: E402

KINDS = ["clown", "tuna", "shark", "dolphin", "wrasse"]
SPEEDS = [0.77, 1.10, 1.265]          # spdK → spd = (k-0.55)/0.55 = 0.4 / 1.0 / 1.3（慢游 / 巡游 / 冲刺）

HARNESS = r"""
(function () {
  if (window.__R5) return 'already';
  const E = window.__evo, R = E.renderer, C = E.camera, S = E.scene, P = E.post, FS = E.fishSys, PL = E.player;
  window.requestAnimationFrame = function () { return 0; };
  const H = window.__R5 = { t: 10, W: 512, Hh: 256 };
  const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
  const smoothstep = (a, b, x) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
  H.camO = new THREE.OrthographicCamera(-0.7, 0.7, 0.35, -0.35, 0.05, 30);
  H.rt = new THREE.WebGLRenderTarget(H.W, H.Hh, { minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter, depthBuffer: true });
  H.buf = new Uint8Array(H.W * H.Hh * 4);
  H.scene = new THREE.Scene();
  H.scene.background = new THREE.Color(0x000000);
  H.scene.add(new THREE.AmbientLight(0xffffff, 2.5));
  const dl = new THREE.DirectionalLight(0xffffff, 2.0); dl.position.set(0.3, 10, 0.5); H.scene.add(dl);

  // ---- 游戏后处理管线渲染（同 m3_check）----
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

  // ---- 放一条 glb 鱼；收集躯干/鳍网格与静止包围盒 ----
  H.place = function (kind) {
    for (const f of FS.list.slice()) if (!PL.f || f !== PL.f) FS.remove(f);
    if (!PL.f) return { err: 'no player' };
    PL.f.root.visible = false;
    PL.x = 0; PL.y = 2; PL.z = 0; PL.vx = PL.vy = PL.vz = 0; PL.yaw = 0; PL.dir = 1;
    PL.f.root.position.set(0, 2, 0);
    const f = FS.spawn(kind, { x: 0, y: 2, z: 0, dir: 1, scale: 1 });
    if (!f) return { err: 'spawn fail' };
    f.speed = 0; f.baseSpeed = 0; f.wobA = 0; f.wobZ = 0; f.wobF = 0; f.dir = 1; f.visYaw = 0; f.yawV = 0; f.bankV = 0; f.pitchV = 0; f.turnV = 0;
    f.phase = 0; f.laneY = 2; f.laneZ = 0; f.y = 2; f.z = 0; f.x = 0;
    f._wPh = undefined; f._finPh = undefined; f._bendS = 0;
    if (f.jaw) f.jaw.value = 0;
    f.root.position.set(0, 2, 0); f.root.rotation.set(0, 0, 0); f.root.scale.setScalar(1); f.root.visible = true;
    H.target = f; H.parent = f.root.parent;
    H.body = []; H.fins = [];
    f.root.traverse(o => {
      if (!o.isMesh) return;
      o.frustumCulled = false;
      const mat = Array.isArray(o.material) ? o.material[0] : o.material;
      if (/_fin$/i.test((mat && mat.name) || '')) H.fins.push(o); else H.body.push(o);
    });
    if (!f.glb || !f.glb.wave) return { err: 'no glb/wave', kind: kind };
    // 全身 / 躯干 静止包围盒（模型局部坐标）
    const bb = new THREE.Box3();
    for (const m of H.body.concat(H.fins)) { m.geometry.computeBoundingBox(); bb.union(m.geometry.boundingBox); }
    H.modelL = bb.max.x - bb.min.x; H.wx0 = bb.max.x; H.wxInv = 1 / Math.max(0.05, H.modelL);
    const tb = new THREE.Box3(); for (const m of H.body) tb.union(m.geometry.boundingBox);
    H.tx0 = tb.min.x; H.tx1 = tb.max.x;
    H.k = f.len / H.modelL;
    H.uf = (H.wx0 - H.tx1) * H.wxInv; H.ub = (H.wx0 - H.tx0) * H.wxInv;
    // 竖向拍尾（海豚/虎鲸）由 wagGlb 写的 uWaveV 判定（FS.SWIM 未导出）
    H.L = f.len; H.hw = 0.72 * f.len; H.hh = 0.36 * f.len;
    H.buckets = null;
    f.state = 'player';
    FS.wagGlb(f, 0, 1.1, undefined);
    H.hv = f.glb.wave.vert.value > 0.5;
    // 正交相机：水平鱼顶视（屏幕 x=+X，屏幕 y 向下=+Z）；竖向拍尾（海豚）侧视（屏幕 x=+X，屏幕 y 向上=+Y）
    const co = H.camO;
    if (H.hv) { co.position.set(0, 2, 6); co.up.set(0, 1, 0); co.lookAt(0, 2, 0); }
    else { co.position.set(0, 6, 0); co.up.set(0, 0, -1); co.lookAt(0, 0, 0); }
    co.left = -H.hw; co.right = H.hw; co.top = H.hh; co.bottom = -H.hh; co.near = 0.05; co.far = 30; co.updateProjectionMatrix(); co.updateMatrixWorld(true);
    return { kind: kind, glb: true, len: +f.len.toFixed(3), modelL: +H.modelL.toFixed(3), k: +H.k.toFixed(3),
      uf: +H.uf.toFixed(3), ub: +H.ub.toFixed(3), vertical: H.hv, nBody: H.body.length, nFins: H.fins.length,
      hasWave: true, hasWaveX: !!f.glb.wave.waveX, hasWaveK: !!f.glb.wave.waveK };
  };

  // ---- 着色器体波（与 GLSL 逐项一致；只用 uniform 值）----
  H.bodyWave = function (x, y, z) {
    const w = H.target.glb.wave;
    const u = clamp((w.waveX.value.x - x) * w.waveX.value.y, 0, 1);
    const env = 0.1429 + 0.8571 * u * u * Math.sqrt(u);
    let d = Math.sin(w.phase.value - u * w.waveK.value) * w.amp.value * env;
    d -= 0.1071 * w.amp.value * (1 - smoothstep(0.0, 0.30, u)) * Math.sin(w.phase.value + 0.9);
    return d;
  };
  H.finExtra = function (v, fr, tp) {   // 返回 [dx,dy,dz]（鳍区附加形变；与 GLSL 一致）
    const w = H.target.glb.wave, fx = w.fin.value.x, fph = w.fin.value.y;
    if (fr > 0.5 && fr < 1.5) {
      const sd = v.z > 0 ? 0 : Math.PI, fa = fph + sd - v.x * 2.2;
      return [fx * 0.62 * tp * Math.sin(fa), fx * 0.22 * tp * Math.sin(fa + 1.1), (v.z > 0 ? 1 : (v.z < 0 ? -1 : 0)) * fx * 0.46 * tp * Math.cos(fa)];
    }
    if (fr >= 4.5) {
      const u = clamp((w.waveX.value.x - v.x) * w.waveX.value.y, 0, 1);
      const td = fx * 0.85 * tp * Math.sin(w.phase.value - u * w.waveK.value - tp * 0.9);
      return w.vert.value > 0.5 ? [0, td, 0] : [0, 0, td];
    }
    return [0, 0, 0];
  };

  // ---- 顶/侧视正交栅格：隐藏鳍网格（只留躯干），读回 RT，逐列亮度质心 ----
  H.top = function () {
    const f = H.target;
    for (const m of H.fins) m.visible = false;
    H.scene.add(f.root);
    R.setRenderTarget(H.rt);
    R.render(H.scene, H.camO);
    R.setRenderTarget(null);
    R.readRenderTargetPixels(H.rt, 0, 0, H.W, H.Hh, H.buf);
    if (H.parent) H.parent.add(f.root);
    for (const m of H.fins) m.visible = true;
  };
  H.stationQ = function (wx) {
    const W = H.W, Hh = H.Hh, buf = H.buf;
    const c0 = Math.round((wx + H.hw) / (2 * H.hw) * W - 0.5);
    const half = Math.max(1, Math.round(0.012 * H.L / (2 * H.hw) * W));
    let sw = 0, sq = 0, n = 0;
    for (let c = Math.max(0, c0 - half); c <= Math.min(W - 1, c0 + half); c++) {
      for (let r = 0; r < Hh; r++) {
        const k2 = (r * W + c) * 4;
        const lum = 0.2126 * buf[k2] + 0.7152 * buf[k2 + 1] + 0.0722 * buf[k2 + 2];
        if (lum > 30) {
          const q = H.hv ? (-H.hh + (r + 0.5) / Hh * 2 * H.hh) : (H.hh - (r + 0.5) / Hh * 2 * H.hh);
          sw += lum; sq += lum * q; n++;
        }
      }
    }
    return n > 0 ? { q: sq / sw, n: n } : null;
  };

  // ---- 24 相位扫一个周期：11 个 x 站位（GPU 躯干轮廓 + CPU 同站/尾鳍尖/胸鳍）----
  H.sweep = function (kind, spdK, nPh) {
    nPh = nPh || 24;
    const f = H.target, g = f.glb; if (!g || !g.wave) return { err: 'no glb' };
    const us = [], xs = [];
    for (let i = 0; i < 11; i++) { const u = H.uf + (H.ub - H.uf) * i / 10; us.push(u); xs.push(H.wx0 - u * H.modelL); }
    if (!H.buckets) {
      const gb = H.buckets = { st: us.map(() => []), tail: [], pl: [], pr: [] };
      for (const m of H.body) {
        const pos = m.geometry.attributes.position;
        for (let i = 0; i < pos.count; i++) {
          const u = (H.wx0 - pos.getX(i)) * H.wxInv;
          const t = (u - H.uf) / (H.ub - H.uf) * 10, si = Math.round(t);
          if (si >= 0 && si <= 10 && Math.abs(t - si) < 0.45) gb.st[si].push([m, i]);
        }
      }
      for (const m of H.fins) {
        const pos = m.geometry.attributes.position, fa = m.geometry.attributes._fin, tp = m.geometry.attributes._tip;
        if (!fa) continue;
        for (let i = 0; i < pos.count; i++) {
          const fr = fa.getX(i), t = tp ? tp.getX(i) : 0;
          if (fr > 4.5 && t > 0.85) gb.tail.push([m, i]);
          else if (fr > 0.5 && fr < 1.5 && t > 0.65) (pos.getZ(i) > 0 ? gb.pl : gb.pr).push([m, i]);
        }
      }
    }
    const gb = H.buckets, V = new THREE.Vector3();
    const seriesG = us.map(() => []), seriesC = us.map(() => []);
    const tailC = [], pectLx = [], pectRx = [], pectLz = [], pectRz = [];
    for (let ip = 0; ip < nPh; ip++) {
      const ph = 2 * Math.PI * ip / nPh;
      f.state = 'player'; f.yawV = 0; f._bendS = undefined; f._wPh = undefined; f._finPh = undefined;
      FS.wagGlb(f, ph, spdK, undefined);
      f.root.updateMatrixWorld(true);
      // CPU：躯干 11 站（法向 = 侧向 z / 竖向 y）
      for (let s = 0; s < 11; s++) {
        let sq = 0, n = 0;
        for (const q of gb.st[s]) {
          const m = q[0], i = q[1];
          V.fromBufferAttribute(m.geometry.attributes.position, i);
          m.applyBoneTransform(i, V);
          const d = H.bodyWave(V.x, V.y, V.z);
          sq += (H.hv ? V.y + d : V.z + d); n++;
        }
        seriesC[s].push(n ? sq / n : 0);
      }
      // 尾鳍尖（_fin=5, _tip>0.85）
      {
        let sq = 0, n = 0;
        for (const q of gb.tail) {
          const m = q[0], i = q[1];
          V.fromBufferAttribute(m.geometry.attributes.position, i);
          m.applyBoneTransform(i, V);
          const tp = m.geometry.attributes._tip.getX(i);
          const d = H.bodyWave(V.x, V.y, V.z);
          const ex = H.finExtra(V, 5, tp);
          sq += (H.hv ? V.y + d + ex[1] : V.z + d + ex[2]); n++;
        }
        tailC.push(n ? sq / n : 0);
      }
      // 左右胸鳍外侧点（_fin=1, _tip>0.65）：x 位移（前后划：左右应交替 ≈ π）、z 位移（外侧扫）
      for (const [arr, ox, oz] of [[gb.pl, pectLx, pectLz], [gb.pr, pectRx, pectRz]]) {
        let sx = 0, sz = 0, n = 0;
        for (const q of arr) {
          const m = q[0], i = q[1];
          V.fromBufferAttribute(m.geometry.attributes.position, i);
          m.applyBoneTransform(i, V);
          const tp = m.geometry.attributes._tip.getX(i);
          const ex = H.finExtra(V, 1, tp);
          sx += ex[0]; sz += ex[2]; n++;
        }
        ox.push(n ? sx / n : 0); oz.push(n ? sz / n : 0);
      }
      // GPU 躯干轮廓
      H.top();
      for (let s = 0; s < 11; s++) {
        const m = H.stationQ(xs[s] * H.k);
        seriesG[s].push(m ? m.q : null);
      }
    }
    return { us: us.map(v => +v.toFixed(4)), spdK: spdK, ampU: +g.wave.amp.value.toFixed(5), finU: +g.wave.fin.value.x.toFixed(5),
      kU: +g.wave.waveK.value.toFixed(3), vertU: g.wave.vert.value,
      seriesG: seriesG, seriesC: seriesC.map(s => s.map(v => +v.toFixed(5))), tailC: tailC.map(v => +v.toFixed(5)),
      pectLx: pectLx.map(v => +v.toFixed(5)), pectRx: pectRx.map(v => +v.toFixed(5)),
      pectLz: pectLz.map(v => +v.toFixed(5)), pectRz: pectRz.map(v => +v.toFixed(5)) };
  };

  // ---- 相位速率 / 鳍:体波比 / dt 无关 ----
  H.rateProbe = function (kind, spdK) {
    const f = H.target, g = f.glb; f.state = 'player'; if (f.jaw) f.jaw.value = 0;
    f.yawV = 0; f._bendS = 0;
    const one = (dt, n) => { f._wPh = 0; f._finPh = 0; for (let i = 0; i < n; i++) FS.wagGlb(f, 0, spdK, dt); return [f._wPh, f._finPh, g.wave.amp.value, g.wave.fin.value.x]; };
    const a = one(1 / 60, 1), a60 = one(1 / 60, 60), b = one(1 / 20, 20), c = one(0.1, 10), d = one(1 / 24, 24);
    const spd = Math.max(0, Math.min(2.5, (spdK - 0.55) / 0.55));
    return { kind: kind, spdK: spdK, spd: +spd.toFixed(3), bodyRate: +(a[0] * 60).toFixed(4), finRate: +(a[1] * 60).toFixed(4),
      ratio: +(a[1] / Math.max(1e-9, a[0])).toFixed(3), amp: +a[2].toFixed(5), finA: +a[3].toFixed(5),
      ph60: +a60[0].toFixed(4), ph20: +b[0].toFixed(4), ph10: +c[0].toFixed(4), ph24: +d[0].toFixed(4),
      fin60: +a60[1].toFixed(4), fin20: +b[1].toFixed(4), fin10: +c[1].toFixed(4), fin24: +d[1].toFixed(4) };
  };

  // ---- 转弯弯身：逐骨累计偏航（弧）+ 尾端侧移 + 尾相偏 ----
  H.bendProbe = function (yv) {
    yv = yv === undefined ? 2.0 : yv;
    const f = H.target, g = f.glb; f.state = 'player'; if (f.jaw) f.jaw.value = 0;
    const v = new THREE.Vector3(), nb = g.bones.length;
    f.yawV = 0; f._bendS = 0; f._wPh = undefined; f._finPh = undefined; FS.wagGlb(f, 0, 1.1, undefined);
    f.root.updateMatrixWorld(true); g.bones[nb - 1].getWorldPosition(v); const z0 = v.z, x0 = v.x;
    const bp0 = []; for (let i = 0; i < nb; i++) { g.bones[i].getWorldPosition(v); bp0.push([v.x, v.z]); }
    f.yawV = yv; f._bendS = undefined; f._wPh = undefined; f._finPh = undefined; FS.wagGlb(f, 0, 1.1, undefined);
    f.root.updateMatrixWorld(true);
    const bp1 = []; for (let i = 0; i < nb; i++) { g.bones[i].getWorldPosition(v); bp1.push([v.x, v.z]); }
    g.bones[nb - 1].getWorldPosition(v);
    const r = { yawV: yv, bendS: +(f._bendS || 0).toFixed(4), thBias: +((f._bendS || 0) * 2.6).toFixed(3),
      tailDz: +((v.z - z0) / f.len).toFixed(4), tailDx: +((v.x - x0) / f.len).toFixed(4),
      midDz: +((bp1[Math.floor(nb / 2)][1] - bp0[Math.floor(nb / 2)][1]) / f.len).toFixed(4),
      boneDz: bp1.map((p, i) => +((p[1] - bp0[i][1]) / f.len).toFixed(4)) };
    f.yawV = 0; f._bendS = 0; f._wPh = undefined; f._finPh = undefined; FS.wagGlb(f, 0, 1.1, undefined);
    return r;
  };

  // ---- 4 帧差分（θ=0/π2/π/3π2）：鱼体 / 尾区（后 38%）/ 前区 / 鳍区 ----
  H.frameDiff = function (phis) {
    const f = H.target; if (f.jaw) f.jaw.value = 0;
    f.state = 'player'; f.yawV = 0; f._bendS = 0; f._wPh = undefined; f._finPh = undefined;
    const frames = [];
    for (let i = 0; i < phis.length; i++) { FS.wagGlb(f, phis[i], 1.1, undefined); H.render(); frames.push(H.grab()); }
    for (const m of H.fins) m.visible = false; H.render(); const noFin = H.grab(); for (const m of H.fins) m.visible = true;
    f.root.visible = false; H.render(); const noFish = H.grab(); f.root.visible = true; H.render();
    const W = frames[0].width, Hh = frames[0].height, f0 = frames[0].data, nf = noFish.data, nfin = noFin.data;
    const V = new THREE.Vector3(); V.set(f.x - f.len * 0.12, 2, 0).project(C); const splitX = (V.x * 0.5 + 0.5) * W;
    V.set(f.x + f.len * 0.12, 2, 0).project(C); const frontX = (V.x * 0.5 + 0.5) * W;
    const fishM = new Uint8Array(W * Hh), finM = new Uint8Array(W * Hh);
    let fishPx = 0, finMaskPx = 0, tailMask = 0, frontMask = 0, finFront = 0;
    for (let p = 0, j = 0; p < W * Hh; p++, j += 4) {
      const d = Math.abs(f0[j] - nf[j]) + Math.abs(f0[j + 1] - nf[j + 1]) + Math.abs(f0[j + 2] - nf[j + 2]);
      if (d > 12) {
        fishM[p] = 1; fishPx++;
        const x = p % W;
        if (x < splitX) tailMask++; else if (x > frontX) frontMask++;
      }
      const df = Math.abs(f0[j] - nfin[j]) + Math.abs(f0[j + 1] - nfin[j + 1]) + Math.abs(f0[j + 2] - nfin[j + 2]);
      if (df > 24 && fishM[p]) { finM[p] = 1; finMaskPx++; if ((p % W) > frontX) finFront++; }
    }
    const pairs = [];
    for (let k = 0; k + 1 < frames.length; k++) {
      const A = frames[k].data, B = frames[k + 1].data;
      let all = 0, fin = 0, tail = 0, front = 0;
      for (let p = 0, j = 0; p < W * Hh; p++, j += 4) {
        const d = Math.abs(A[j] - B[j]) + Math.abs(A[j + 1] - B[j + 1]) + Math.abs(A[j + 2] - B[j + 2]);
        if (d > 24 && fishM[p]) {
          all++; if (finM[p]) fin++;
          const x = p % W; if (x < splitX) tail++; else if (x > frontX) front++;
        }
      }
      pairs.push({ allPct: +(100 * all / Math.max(1, fishPx)).toFixed(2), tailPct: +(100 * tail / Math.max(1, tailMask)).toFixed(2),
        frontPct: +(100 * front / Math.max(1, frontMask)).toFixed(2), finPct: +(100 * fin / Math.max(1, finMaskPx)).toFixed(2) });
    }
    return { W: W, H: Hh, fishPx: fishPx, finMaskPx: finMaskPx, finFrontPx: finFront, tailMask: tailMask, frontMask: frontMask,
      splitX: Math.round(splitX), frontX: Math.round(frontX), pairs: pairs };
  };
  // ---- 真实主循环手推：FS.update(t, 1/60) 推 1.2s，核对体波/鳍相位速率（dt 积分路径与速度联动）----
  H.updateCheck = function (kind, secs) {
    secs = secs || 1.2;
    const f = H.target, sp = FS.SPECIES[kind];
    const refSp = Math.max(0.8, ((sp.speed[0] + sp.speed[1]) * 0.5) * (f.scale || 1));
    PL.x = 0; PL.y = 2; PL.z = 0; PL.vx = PL.vy = PL.vz = 0; PL.alive = true; PL.hp = PL.maxHp = 1e9;
    E.game.spawnT = 1e9; E.game.predT = 1e9; E.game.eventT = 1e9; E.game.pickupT = 1e9; E.game.safeT = 1e9;
    f.state = 'swim'; f.speed = f.baseSpeed = refSp; f.ai = 'IDLE'; f.aiT = 0; f.x = 0; f.y = 2; f.z = 0; f.laneY = 2; f.laneZ = 0;
    f._wPh = undefined; f._finPh = undefined; f._alerted = false; f.ai = 'IDLE';
    const dt = 1 / 60, n = Math.round(secs / dt); let t = 100, w0 = null, f0 = null, err = null;
    const g = f.glb, V = new THREE.Vector3(), tailS = [], midS = [];
    const gb = H.buckets;
    const sampleTail = () => {           // 尾鳍尖体表平均位移（同 sweep：skinning + 体波 + 尾鳍滞后）
      if (!gb) return 0;
      let sq = 0, cn = 0;
      for (const q of gb.tail) {
        const m = q[0], i = q[1];
        V.fromBufferAttribute(m.geometry.attributes.position, i);
        m.applyBoneTransform(i, V);
        const tp = m.geometry.attributes._tip.getX(i);
        const d = H.bodyWave(V.x, V.y, V.z), ex = H.finExtra(V, 5, tp);
        sq += (H.hv ? V.y + d + ex[1] : V.z + d + ex[2]); cn++;
      }
      return cn ? sq / cn : 0;
    };
    const sampleMid = () => {
      if (!gb) return 0;
      let sq = 0, cn = 0;
      for (const q of gb.st[5]) {
        const m = q[0], i = q[1];
        V.fromBufferAttribute(m.geometry.attributes.position, i);
        m.applyBoneTransform(i, V);
        const d = H.bodyWave(V.x, V.y, V.z);
        sq += (H.hv ? V.y + d : V.z + d); cn++;
      }
      return cn ? sq / cn : 0;
    };
    try {
      for (let i = 0; i < n; i++) {
        t += dt; FS.update(t, dt);
        if (i === 4) { w0 = f._wPh; f0 = f._finPh; }
        tailS.push(+sampleTail().toFixed(5)); midS.push(+sampleMid().toFixed(5));
      }
    } catch (e) { err = String(e && e.stack || e); }
    const r = { kind: kind, err: err, steps: n, x: +f.x.toFixed(3), y: +f.y.toFixed(3), speed: f.speed === undefined ? null : +f.speed.toFixed(3), refSp: +refSp.toFixed(3), tailZ: tailS, midZ: midS };
    if (w0 !== null && f._wPh !== undefined && f._finPh !== undefined) {
      r.bodyRate = +((f._wPh - w0) / ((n - 4) * dt)).toFixed(3);
      r.finRate = +((f._finPh - f0) / ((n - 4) * dt)).toFixed(3);
      r.ratio = +(r.finRate / Math.max(1e-9, r.bodyRate)).toFixed(3);
      r.amp = f.glb && f.glb.wave ? +f.glb.wave.amp.value.toFixed(4) : null;
      r.finA = f.glb && f.glb.wave && f.glb.wave.fin ? +f.glb.wave.fin.value.x.toFixed(4) : null;
    }
    return r;
  };
  return 'ok';
})()
"""


def fit_sin(series, nph=24):
    """y(θ_k)=a sinθ + c cosθ + mean → amp, phase, R²"""
    n = len(series)
    ys = [s for s in series if s is not None]
    if len(ys) < n:
        return None
    m = sum(ys) / n
    y0 = [v - m for v in ys]
    a = 2 * sum(y0[k] * math.sin(2 * math.pi * k / n) for k in range(n)) / n
    c = 2 * sum(y0[k] * math.cos(2 * math.pi * k / n) for k in range(n)) / n
    amp = math.hypot(a, c)
    ph = math.atan2(c, a)
    sse = sum((y0[k] - (a * math.sin(2 * math.pi * k / n) + c * math.cos(2 * math.pi * k / n))) ** 2 for k in range(n))
    ss = sum(v * v for v in y0) or 1e-12
    return {"amp": amp, "ph": ph, "r2": max(0.0, 1 - sse / ss)}


def linreg(xs, ys):
    n = len(xs); mx = sum(xs) / n; my = sum(ys) / n
    sxx = sum((x - mx) ** 2 for x in xs) or 1e-12
    b = sum((xs[i] - mx) * (ys[i] - my) for i in range(n)) / sxx
    a = my - b * mx
    sst = sum((y - my) ** 2 for y in ys) or 1e-12
    sse = sum((ys[i] - (a + b * xs[i])) ** 2 for i in range(n))
    return a, b, max(0.0, 1 - sse / sst)


def unwrap(ph):
    out = [ph[0]]
    for i in range(1, len(ph)):
        d = ph[i] - ph[i - 1]
        while d > math.pi: d -= 2 * math.pi
        while d < -math.pi: d += 2 * math.pi
        out.append(out[-1] + d)
    return out


def analyze_kind(kind, sw, rate, lenL, modelL, is_vert):
    """返回 {speed: {stations, tail, wave, envelope}}"""
    res = {}
    for si, (spdK, r) in enumerate(zip(SPEEDS, sw)):
        us = r["us"]; nph = len(r["seriesG"][0])
        st = []
        for i, u in enumerate(us):
            g = fit_sin(r["seriesG"][i], nph)
            c = fit_sin(r["seriesC"][i], nph)
            if g is None:
                continue
            st.append({"u": u, "gpuAmp": g["amp"] / lenL, "gpuPh": g["ph"], "gpuR2": g["r2"],
                       "cpuAmp": c["amp"] / modelL, "cpuPh": c["ph"], "cpuR2": c["r2"],
                       "gpuZ": r["seriesG"][i][0], "cpuZ": r["seriesC"][i][0]})
        # CPU 与 GPU 互校（第一个相位处的位移差 / 幅值差，单位 L）
        dif = [abs(s["gpuZ"] / lenL - s["cpuZ"] / modelL) for s in st]
        amp_dif = [abs(s["gpuAmp"] - s["cpuAmp"]) for s in st]
        phs = unwrap([s["cpuPh"] for s in st])
        a, b, r2lin = linreg(us[:len(phs)], phs)
        k = -b
        # 行波区（u≥0.2，避开头部反相区）相位- u 线性回归
        wcs = [i for i, u in enumerate(us[:len(phs)]) if u >= 0.2]
        aw, bw, r2w = linreg([us[i] for i in wcs], [phs[i] for i in wcs])
        kw = -bw
        tail = fit_sin(r["tailC"], nph)
        pl = fit_sin(r["pectLx"], nph); pr = fit_sin(r["pectRx"], nph)
        pzl = fit_sin(r["pectLz"], nph); pzr = fit_sin(r["pectRz"], nph)
        # 胸鳍前后划相位差（左右交替应 ≈ π）
        dph = abs(math.atan2(math.sin(pl["ph"] - pr["ph"]), math.cos(pl["ph"] - pr["ph"]))) if pl and pr else None
        res[str(spdK)] = {
            "spdK": spdK, "spd": rate[si]["spd"], "us": us, "stations": st,
            "cpuGpuMaxDiff": max(dif) if dif else None, "cpuGpuAmpMaxDiff": max(amp_dif) if amp_dif else None,
            "phaseSlope": b, "kFit": kw, "kFitAll": k, "lambda": (2 * math.pi / kw) if kw > 1e-6 else None,
            "phaseLinR2": r2w, "phaseLinR2All": r2lin,
            "headAmp": st[0]["cpuAmp"] if st else None, "tailAmp": tail["amp"] / modelL if tail else None,
            "tailPh": tail["ph"] if tail else None, "tailR2": tail["r2"] if tail else None,
            "r2min": min(s["cpuR2"] for s in st) if st else None,
            "pectAmpL": pl["amp"] / modelL if pl else None, "pectAmpR": pr["amp"] / modelL if pr else None,
            "pectPhaseDiff": dph,
            "pectZamp": ((pzl["amp"] + pzr["amp"]) / (2 * modelL)) if pzl and pzr else None,
            "rate": rate[si], "tailLagRad": (abs(math.atan2(math.sin(tail["ph"] - st[-1]["cpuPh"]), math.cos(tail["ph"] - st[-1]["cpuPh"]))) if tail and st else None),
        }
    return res


async def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--url", default="http://127.0.0.1:8811/index.html?q=high")
    ap.add_argument("--out", default=os.path.join(ROOT, "shots2"))
    ap.add_argument("--kinds", default=",".join(KINDS))
    ap.add_argument("--tag", default="after")
    ap.add_argument("--mobile", action="store_true")
    ap.add_argument("--no-shots", action="store_true")
    a = ap.parse_args()
    dev = "mobile" if a.mobile else "desktop"
    w, h = (390, 844) if a.mobile else (1440, 900)
    url = a.url
    kinds = [k for k in a.kinds.split(",") if k]
    rep = {"view": [w, h], "device": dev, "url": url, "kinds": kinds, "place": {}, "sweep": {}, "analyze": {},
           "rate": {}, "bend": {}, "frames": {}, "shots": [], "errs": None}
    os.makedirs(a.out, exist_ok=True)
    b = Browser(w, h, tag=f"r5-{a.tag}-{dev}")
    await b.start()
    try:
        await b.goto(url)
        rep["glb"] = await wait_ready(b)
        if await b.ev("!!window.__evo") is not True:
            raise SystemExit("no boot: " + str(await b.ev("window.__errs")))
        await b.ev("window.__evo.startGame()")
        await asyncio.sleep(1.4)
        await b.ev(HARNESS); await asyncio.sleep(0.2)
        for kind in kinds:
            info = json.loads(await b.ev(f"JSON.stringify(window.__R5.place('{kind}'))"))
            rep["place"][kind] = info
            if info.get("err"):
                continue
            await b.ev("window.__R5.cam({az:0, spanK:1.14})")
            # 4 帧差分（鳍/尾区）
            fpi = [0.0, math.pi / 2, math.pi, 3 * math.pi / 2]
            rep["frames"][kind] = json.loads(await b.ev(f"JSON.stringify(window.__R5.frameDiff({json.dumps(fpi)}))"))
            # 速率（3 档速度）
            rr = []
            for sk in SPEEDS:
                rr.append(json.loads(await b.ev(f"JSON.stringify(window.__R5.rateProbe('{kind}', {sk}))")))
            rep["rate"][kind] = rr
            rep.setdefault("idle", {})[kind] = json.loads(await b.ev(f"JSON.stringify(window.__R5.rateProbe('{kind}', 0.55))"))
            # 弯身（yawV=2 与 3）
            rep["bend"][kind] = [json.loads(await b.ev(f"JSON.stringify(window.__R5.bendProbe({yv}))")) for yv in (2.0, 3.0)]
            # 相位扫（3 档速度）
            sw = []
            for sk in SPEEDS:
                sw.append(json.loads(await b.ev(f"JSON.stringify(window.__R5.sweep('{kind}', {sk}, 24))")))
            rep["sweep"][kind] = sw
            rep["analyze"][kind] = analyze_kind(kind, sw, rr, info["len"], info["modelL"], info["vertical"])
            upd = rep.setdefault("update", {})
            upd[kind] = json.loads(await b.ev(f"JSON.stringify(window.__R5.updateCheck('{kind}', 1.2))"))
            u = upd[kind]
            if u.get("tailZ") and len(u["tailZ"]) > 12 and u.get("bodyRate"):
                z = u["tailZ"]; d2 = [abs(z[i + 1] - 2 * z[i] + z[i - 1]) for i in range(1, len(z) - 1)]
                amp_m = (max(z) - min(z)) / 2
                w = u["bodyRate"]; dt = 1 / 60
                u["tailAmpMeas"] = amp_m; u["tailD2Mean"] = sum(d2) / len(d2)
                u["tailD2Theory"] = amp_m * w * w * dt * dt * 2 / math.pi
                u["smoothRatio"] = (sum(d2) / len(d2)) / max(1e-12, u["tailD2Theory"])
                u["tailD2MaxNorm"] = max(d2) / max(1e-12, amp_m * w * w * dt * dt)
            print(f"[{kind}] placed {info.get('vertical')} len={info.get('len')} place={json.dumps(info, ensure_ascii=False)[:170]}")
            for sk, r in zip(SPEEDS, sw):
                an = rep["analyze"][kind][str(sk)]
                print(f"   spdK={sk} spd={an['spd']:.2f} head={an['headAmp']:.4f}L tail={an['tailAmp']:.4f}L r2min={an['r2min']:.4f} "
                      f"k={an['kFit']:.2f} lambda={an['lambda']:.2f}L phR2={an['phaseLinR2']:.3f} ampU={r['ampU']} gpu-cpu={an['cpuGpuAmpMaxDiff']:.4f} "
                      f"tailLag={an['tailLagRad']:.2f} pectPhDiff={an['pectPhaseDiff']:.2f} pectZ={an['pectZamp']:.4f}")
            print(f"   rate: " + " | ".join(f"spd{r['spd']:.2f} body={r['bodyRate']:.2f} fin={r['finRate']:.2f} ratio={r['ratio']:.2f} amp={r['amp']:.4f} finA={r['finA']:.4f} dtmax={max(abs(r['ph60']-r['ph20']),abs(r['ph60']-r['ph10']),abs(r['ph60']-r['ph24'])):.4f}" for r in rr))
            print(f"   bend: " + " | ".join(f"yv{b['yawV']} bend={b['bendS']:+.3f} tailDz={b['tailDz']:+.3f}L midDz={b['midDz']:+.3f}L bias={b['thBias']:+.2f}" for b in rep["bend"][kind]))
            fr = rep["frames"][kind]
            print(f"   frames: finMask={fr['finMaskPx']} pairs=" + " ".join(f"[all{p['allPct']:.1f} tail{p['tailPct']:.1f} front{p['frontPct']:.1f} fin{p['finPct']:.1f}]" for p in fr["pairs"]))
            u = rep['update'][kind]
            print(f"   update: rate body={u.get('bodyRate')} fin={u.get('finRate')} ratio={u.get('ratio')} amp={u.get('amp')} finA={u.get('finA')} tailAmp={round(u.get('tailAmpMeas',0),4)} d2ratio={round(u.get('smoothRatio',0),3)} d2maxNorm={round(u.get('tailD2MaxNorm',0),2)} err={u.get('err')}")
            idl = rep["idle"][kind]
            print(f"   idle(spd=0): bodyRate={idl['bodyRate']} finRate={idl['finRate']} amp={idl['amp']} finA={idl['finA']}")
        # 对比图：clown 侧视 3 相位（t0/t1/t2）
        if not a.no_shots and "clown" in kinds:
            await b.ev("window.__R5.place('clown')")
            await b.ev("window.__R5.cam({az:0, spanK:1.12})")
            for i, ph in enumerate([0.0, 1.05, 2.1]):
                await b.ev(f"(()=>{{const f=window.__R5.target; f.state='player'; f.yawV=0; f._bendS=0; f._wPh=undefined; f._finPh=undefined; window.__evo.fishSys.wagGlb(f,{ph},1.1,undefined); window.__R5.render();}})()")
                p = os.path.join(a.out, f"r5_body_t{i}{'_mobile' if a.mobile else ''}.png")
                await b.shot(p); rep["shots"].append(p)
        rep["errs"] = await b.ev("JSON.stringify(window.__errs)")
        rep["jsErrs"] = b.errs
        out = os.path.join(a.out, f"r5_{a.tag}_{dev}.json")
        json.dump(rep, open(out, "w", encoding="utf-8"), ensure_ascii=False, indent=1)
        print("saved", out)
        print("errs:", rep["errs"], rep["jsErrs"])
    finally:
        await b.close()


if __name__ == "__main__":
    asyncio.run(main())
