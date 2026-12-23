// 深海进化 · 写实海底材质/几何库 DSF.Flora
// 自包含：程序化 canvas 贴图 + 代码几何，不加载任何外部资源。
// 用法：const F = DSF.Flora.init({ mobile: false, renderer: renderer });
//   F.mat.rock / F.mat.kelp / F.mat.coral.{branch,brain,table,fan,tube,anemone,soft}
//   F.geo.rock[4] / F.geo.kelp[3] / F.geo.coral.<type>[1..2]
//   F.setTime(t) 驱动海带/海葵/软珊瑚/海扇的顶点摆动；F.dispose() 释放。
window.DSF = window.DSF || {};
(function () {
  'use strict';

  const TAU = Math.PI * 2;
  const clamp01 = (v) => (v < 0 ? 0 : v > 1 ? 1 : v);
  const lerp = (a, b, t) => a + (b - a) * t;
  const sstep = (a, b, x) => { const t = clamp01((x - a) / (b - a)); return t * t * (3 - 2 * t); };

  // ============================================================ 随机 / 噪声
  function mulberry(seed) {
    let t = (seed >>> 0) || 1;
    return function () {
      t = (t + 0x6D2B79F5) >>> 0;
      let r = Math.imul(t ^ (t >>> 15), 1 | t);
      r ^= r + Math.imul(r ^ (r >>> 7), 61 | r);
      return ((r ^ (r >>> 14)) >>> 0) / 4294967296;
    };
  }
  function makeNoise(rnd) {
    const P = new Uint8Array(512), RV = new Float32Array(256);
    for (let i = 0; i < 256; i++) { P[i] = i; RV[i] = rnd(); }
    for (let i = 255; i > 0; i--) { const j = Math.floor(rnd() * (i + 1)); const t = P[i]; P[i] = P[j]; P[j] = t; }
    for (let i = 0; i < 256; i++) P[256 + i] = P[i];
    const noise = (x, y) => {
      const ix = Math.floor(x), iy = Math.floor(y), fx = x - ix, fy = y - iy;
      const ux = fx * fx * (3 - 2 * fx), uy = fy * fy * (3 - 2 * fy);
      const xi = ix & 255, yi = iy & 255;
      const a = RV[P[(P[xi] + yi) & 255]], b = RV[P[(P[xi + 1] + yi) & 255]];
      const c = RV[P[(P[xi] + yi + 1) & 255]], d = RV[P[(P[xi + 1] + yi + 1) & 255]];
      return a + (b - a) * ux + (c - a) * uy + (a - b - c + d) * ux * uy;
    };
    const fbm = (x, y, oct) => {
      let s = 0, amp = 0.5, nrm = 0; const o = oct || 4;
      for (let i = 0; i < o; i++) { s += noise(x, y) * amp; nrm += amp; x = x * 2.03 + 17.3; y = y * 2.01 - 9.1; amp *= 0.5; }
      return s / nrm;
    };
    return { noise, fbm };
  }
  const GN = makeNoise(mulberry(20260301));   // 几何位移用（确定性）

  // ============================================================ canvas 工具
  function mkCanvas(w, h) { const c = document.createElement('canvas'); c.width = w; c.height = h; return c; }
  // 2D 上下文统一走 CPU 后备（willReadFrequently）：本库只做一次性烘焙 + getImageData，免 GPU 画布回读同步
  function ctx2d(c) { return c.getContext('2d', { willReadFrequently: true }); }
  function rgb(hex) { return [(hex >> 16) & 255, (hex >> 8) & 255, hex & 255]; }
  function css(c, a) { return 'rgba(' + (c[0] | 0) + ',' + (c[1] | 0) + ',' + (c[2] | 0) + ',' + (a === undefined ? 1 : a).toFixed(3) + ')'; }

  // 小网格随机色块 → 双线性平滑放大（廉价 fbm 层）
  function noiseTile(w, h, cols, c0, c1, rnd) {
    const s = mkCanvas(cols, cols), sx = ctx2d(s), img = sx.createImageData(cols, cols), d = img.data;
    const a = rgb(c0), b = rgb(c1);
    for (let i = 0; i < cols * cols; i++) {
      const t = rnd();
      d[i * 4] = a[0] + (b[0] - a[0]) * t; d[i * 4 + 1] = a[1] + (b[1] - a[1]) * t; d[i * 4 + 2] = a[2] + (b[2] - a[2]) * t; d[i * 4 + 3] = 255;
    }
    sx.putImageData(img, 0, 0);
    const o = mkCanvas(w, h), ox = ctx2d(o);
    ox.imageSmoothingEnabled = true; ox.imageSmoothingQuality = 'high';
    ox.drawImage(s, 0, 0, w, h);
    return o;
  }
  function blob(ctx, x, y, r, c, a) {
    const g = ctx.createRadialGradient(x, y, 0, x, y, r);
    g.addColorStop(0, css(c, a)); g.addColorStop(0.55, css(c, a * 0.55)); g.addColorStop(1, css(c, 0));
    ctx.fillStyle = g; ctx.beginPath(); ctx.arc(x, y, r, 0, TAU); ctx.fill();
  }

  // ============================================================ 岩石贴图（颜色 + bump）
  // 512：fbm 多调底色（灰蓝/褐赭/暗绿/石灰）+ 裂缝/层理 + 孔洞麻点 + 藻膜 + 藤壶
  function buildRockTex(S, rnd) {
    const rt = (window.__rt = window.__rt || {}), _r0 = nowMs();
    const rtm = (k) => { rt[k] = Math.round((nowMs() - _r0) * 10) / 10; };
    const cC = mkCanvas(S, S), xC = ctx2d(cC);
    const cB = mkCanvas(S, S), xB = ctx2d(cB);
    const u = S / 512;
    xC.fillStyle = '#7a7468'; xC.fillRect(0, 0, S, S);
    xB.fillStyle = '#7e7e7e'; xB.fillRect(0, 0, S, S);

    const layer = (ctx, cols, c0, c1, alpha, mode) => {
      const t = noiseTile(S, S, cols, c0, c1, rnd);
      ctx.save(); ctx.globalAlpha = alpha; ctx.globalCompositeOperation = mode || 'source-over';
      ctx.drawImage(t, 0, 0); ctx.restore();
    };
    // 大块调色（自然灰褐 / 暗绿 / 紫灰珊瑚藻）
    layer(xC, 4, 0x4a4a44, 0x958c7a, 0.58);
    layer(xC, 8, 0x6c5a44, 0xb29e7c, 0.40);
    layer(xC, 7, 0x4a5a44, 0x7e8e64, 0.32);
    layer(xC, 13, 0xa6a292, 0xcac2ac, 0.30);
    // 分形明暗
    layer(xC, 21, 0x000000, 0xffffff, 0.34, 'overlay');
    layer(xC, 47, 0x000000, 0xffffff, 0.28, 'overlay');
    layer(xC, 103, 0x000000, 0xffffff, 0.20, 'overlay');
    // bump 中频（加强中频坑洞起伏）
    layer(xB, 9, 0x000000, 0xffffff, 0.62, 'overlay');
    layer(xB, 23, 0x000000, 0xffffff, 0.50, 'overlay');
    layer(xB, 61, 0x000000, 0xffffff, 0.42, 'overlay');
    layer(xB, 131, 0x000000, 0xffffff, 0.26, 'overlay');
    rtm('layers');

    const walk = (x0, y0, ang, steps, step, wob) => {
      const pts = [[x0, y0]]; let a = ang, px = x0, py = y0;
      for (let i = 0; i < steps; i++) { a += (rnd() - 0.5) * wob; px += Math.cos(a) * step; py += Math.sin(a) * step; pts.push([px, py]); }
      return pts;
    };
    // 裂缝：颜色（暗缝 + 受光棱）与 bump 同步
    const crack = (pts, lw, a) => {
      for (let pass = 0; pass < 2; pass++) {
        const ctx = pass ? xC : xB, off = (pass ? 1.0 : 1.6) * u;
        ctx.lineJoin = 'round'; ctx.lineCap = 'round';
        ctx.strokeStyle = pass ? 'rgba(214,203,182,' + (a * 0.30).toFixed(3) + ')' : 'rgba(215,215,215,' + (a * 0.45).toFixed(3) + ')';
        ctx.lineWidth = lw * 1.12 * u;
        ctx.beginPath();
        for (let i = 0; i < pts.length; i++) { const X = pts[i][0] * u + off, Y = pts[i][1] * u + off * 1.15; i ? ctx.lineTo(X, Y) : ctx.moveTo(X, Y); }
        ctx.stroke();
        ctx.strokeStyle = pass ? 'rgba(12,10,9,' + a.toFixed(3) + ')' : 'rgba(8,8,8,' + a.toFixed(3) + ')';
        ctx.lineWidth = lw * (pass ? 0.95 : 1.12) * u;
        ctx.beginPath();
        for (let i = 0; i < pts.length; i++) { const X = pts[i][0] * u, Y = pts[i][1] * u; i ? ctx.lineTo(X, Y) : ctx.moveTo(X, Y); }
        ctx.stroke();
      }
    };
    // 主裂缝（带分叉）
    for (let i = 0; i < 18; i++) {
      const ang = rnd() * TAU, len = 40 + rnd() * 150, steps = Math.round(len / 6);
      const pts = walk(rnd() * 512, rnd() * 512, ang, steps, 6, 0.42);
      crack(pts, 0.9 + rnd() * 1.5, 0.42 + rnd() * 0.33);
      if (rnd() < 0.62) {
        const p = pts[Math.floor(steps * (0.3 + rnd() * 0.4))];
        crack(walk(p[0], p[1], ang + (rnd() < 0.5 ? 1 : -1) * (0.5 + rnd() * 0.6), Math.round(steps * 0.45), 5.5, 0.5), 0.7 + rnd() * 0.7, 0.3 + rnd() * 0.25);
      }
    }
    // 细裂纹
    for (let i = 0; i < 40; i++) crack(walk(rnd() * 512, rnd() * 512, rnd() * TAU, 5 + Math.floor(rnd() * 10), 5, 0.55), 0.55 + rnd() * 0.5, 0.2 + rnd() * 0.2);
    rtm('cracks');

    // 层理线（长波纹 + 亮边台阶）
    for (let i = 0; i < 15; i++) {
      const ang = (rnd() - 0.5) * 0.42 + (rnd() < 0.3 ? 1.2 : 0);
      const pts = walk(rnd() * 512 - 60, rnd() * 512, ang, 46, 6.5, 0.13);
      const a1 = 0.10 + rnd() * 0.16, w1 = 1.2 + rnd() * 2.4, w2 = 1 + rnd() * 1.6;
      for (let pass = 0; pass < 2; pass++) {
        const ctx = pass ? xC : xB;
        ctx.lineJoin = 'round';
        ctx.strokeStyle = pass ? 'rgba(22,20,17,' + a1.toFixed(3) + ')' : 'rgba(40,40,40,0.34)';
        ctx.lineWidth = w1 * u;
        ctx.beginPath();
        for (let k = 0; k < pts.length; k++) { const X = pts[k][0] * u, Y = (pts[k][1] + (pass ? 0 : 1.2)) * u; k ? ctx.lineTo(X, Y) : ctx.moveTo(X, Y); }
        ctx.stroke();
        ctx.strokeStyle = pass ? 'rgba(206,196,176,0.13)' : 'rgba(190,190,190,0.30)';
        ctx.lineWidth = w2 * u;
        ctx.beginPath();
        for (let k = 0; k < pts.length; k++) { const X = pts[k][0] * u, Y = (pts[k][1] - 2.2) * u; k ? ctx.lineTo(X, Y) : ctx.moveTo(X, Y); }
        ctx.stroke();
      }
    }

    rtm('strata');

    // 孔洞 / 麻点（暗坑 + 受光边）
    const dot = (px, py, r, a) => {
      xC.fillStyle = 'rgba(' + (18 + rnd() * 18 | 0) + ',' + (16 + rnd() * 14 | 0) + ',' + (12 + rnd() * 8 | 0) + ',' + a.toFixed(3) + ')';
      xC.beginPath(); xC.arc(px, py, r, 0, TAU); xC.fill();
      xC.fillStyle = 'rgba(222,212,192,' + (a * 0.42).toFixed(3) + ')';
      xC.beginPath(); xC.arc(px - r * 0.45, py - r * 0.45, Math.max(0.4, r * 0.3), 0, TAU); xC.fill();
      xB.fillStyle = 'rgba(14,14,14,' + Math.min(1, a * 1.3).toFixed(3) + ')';
      xB.beginPath(); xB.arc(px, py, r, 0, TAU); xB.fill();
      xB.fillStyle = 'rgba(226,226,226,' + Math.min(1, a * 0.8).toFixed(3) + ')';
      xB.beginPath(); xB.arc(px + r * 0.5, py + r * 0.5, Math.max(0.4, r * 0.34), 0, TAU); xB.fill();
    };
    for (let i = 0; i < 1100; i++) dot(rnd() * S, rnd() * S, (0.4 + Math.pow(rnd(), 2) * 2.4) * u, 0.22 + rnd() * 0.4);
    for (let i = 0; i < 14; i++) {
      const cx = rnd() * S, cy = rnd() * S, n = 6 + Math.floor(rnd() * 14);
      for (let k = 0; k < n; k++) { const a = rnd() * TAU, d = Math.pow(rnd(), 0.7) * 26 * u; dot(cx + Math.cos(a) * d, cy + Math.sin(a) * d, (0.6 + rnd() * 2.2) * u, 0.35 + rnd() * 0.35); }
    }
    rtm('pores');

    // 藤壶群（浅色壳环 + 暗孔）
    for (let c = 0; c < 17; c++) {
      const gx = rnd() * S, gy = rnd() * S, n = 3 + Math.floor(rnd() * 6);
      for (let i = 0; i < n; i++) {
        const a = rnd() * TAU, d = rnd() * 20 * u, px = gx + Math.cos(a) * d, py = gy + Math.sin(a) * d, r = (1.6 + rnd() * 2.6) * u;
        xC.fillStyle = 'rgba(186,178,158,' + (0.3 + rnd() * 0.2).toFixed(3) + ')'; xC.beginPath(); xC.arc(px, py, r, 0, TAU); xC.fill();
        xC.strokeStyle = 'rgba(228,220,200,0.55)'; xC.lineWidth = Math.max(0.6, 0.8 * u); xC.beginPath(); xC.arc(px, py, r * 0.95, 0, TAU); xC.stroke();
        xC.fillStyle = 'rgba(26,22,18,0.72)'; xC.beginPath(); xC.arc(px, py, r * 0.3, 0, TAU); xC.fill();
        xB.fillStyle = 'rgba(225,225,225,0.6)'; xB.beginPath(); xB.arc(px, py, r, 0, TAU); xB.fill();
        xB.fillStyle = 'rgba(30,30,30,0.8)'; xB.beginPath(); xB.arc(px, py, r * 0.32, 0, TAU); xB.fill();
      }
    }
    rtm('barn');
    // 藻膜 / 苔藓 / 珊瑚藻色斑（更自然：暗绿苔 + 紫灰珊瑚藻 + 斑驳小点）
    for (let i = 0; i < 26; i++) blob(xC, rnd() * S, rnd() * S, (24 + rnd() * 72) * u, rnd() < 0.6 ? [52, 68, 40] : [86, 96, 56], 0.12 + rnd() * 0.17);
    for (let i = 0; i < 12; i++) blob(xC, rnd() * S, rnd() * S, (20 + rnd() * 52) * u, rnd() < 0.5 ? [126, 102, 122] : [108, 94, 112], 0.12 + rnd() * 0.12);
    for (let i = 0; i < 520; i++) {
      xC.fillStyle = 'rgba(' + (48 + rnd() * 38 | 0) + ',' + (74 + rnd() * 32 | 0) + ',' + (36 + rnd() * 18 | 0) + ',' + (0.14 + rnd() * 0.24).toFixed(3) + ')';
      xC.beginPath(); xC.arc(rnd() * S, rnd() * S, (0.5 + rnd() * 1.6) * u, 0, TAU); xC.fill();
    }
    for (let i = 0; i < 300; i++) {
      xC.fillStyle = rnd() < 0.5 ? 'rgba(' + (128 + rnd() * 26 | 0) + ',' + (102 + rnd() * 20 | 0) + ',' + (122 + rnd() * 22 | 0) + ',' + (0.12 + rnd() * 0.2).toFixed(3) + ')' : 'rgba(' + (180 + rnd() * 40 | 0) + ',' + (172 + rnd() * 36 | 0) + ',' + (150 + rnd() * 30 | 0) + ',' + (0.10 + rnd() * 0.18).toFixed(3) + ')';
      xC.beginPath(); xC.arc(rnd() * S, rnd() * S, (0.5 + rnd() * 1.5) * u, 0, TAU); xC.fill();
    }

    // 细颗粒（逐像素）：颜色 + bump 共用
    rtm('blobs');
    const img = xC.getImageData(0, 0, S, S), d = img.data;
    const bimg = xB.getImageData(0, 0, S, S), bd = bimg.data;
    const f = 9.5 / u;
    for (let y = 0; y < S; y++) {
      for (let x = 0; x < S; x++) {
        const k = (y * S + x) * 4;
        const nx = x / S * f, ny = y / S * f;
        const n = GN.noise(nx, ny) * 0.62 + GN.noise(nx * 2.7 + 5.1, ny * 2.7 - 2.3) * 0.38;
        const sp = rnd() - 0.5;
        const g = 1.12 + 0.22 * n + 0.2 * sp;
        d[k] = Math.min(255, d[k] * g + (n - 0.5) * 14 + 8);
        d[k + 1] = Math.min(255, d[k + 1] * g + (n - 0.5) * 6 + 4);
        d[k + 2] = Math.min(255, d[k + 2] * g + (0.5 - n) * 12);
        const gb = (n - 0.5) * 46 + sp * 26;
        bd[k] = Math.max(0, Math.min(255, bd[k] + gb));
        bd[k + 1] = bd[k]; bd[k + 2] = bd[k];
      }
    }
    xC.putImageData(img, 0, 0); xB.putImageData(bimg, 0, 0);
    rtm('grain'); rt.S = S;
    return { map: cC, bump: cB };
  }

  // ============================================================ 海带叶片贴图（颜色 + bump + alpha）
  function buildKelpTex(W, H, rnd) {
    const cC = mkCanvas(W, H), x = ctx2d(cC);
    const cB = mkCanvas(W, H), b = ctx2d(cB);
    const cA = mkCanvas(W, H), a = ctx2d(cA);
    const cx = W * 0.5, bw = W / 256, bh = H / 512;
    // 颜色：画布底 = 基部(v=0)，画布顶 = 叶尖(v=1)
    const g = x.createLinearGradient(0, H, 0, 0);
    g.addColorStop(0, '#203014'); g.addColorStop(0.14, '#33471f'); g.addColorStop(0.34, '#556529');
    g.addColorStop(0.52, '#6d7a33'); g.addColorStop(0.68, '#828c3e'); g.addColorStop(0.86, '#9aa14c'); g.addColorStop(1, '#b3af62');
    x.fillStyle = g; x.fillRect(0, 0, W, H);
    const g2 = x.createLinearGradient(0, H * 0.72, 0, H * 0.36);
    g2.addColorStop(0, 'rgba(92,70,34,0)'); g2.addColorStop(0.5, 'rgba(98,74,36,0.42)'); g2.addColorStop(1, 'rgba(92,70,34,0)');
    x.fillStyle = g2; x.fillRect(0, H * 0.36, W, H * 0.36);
    const tone = (c0, c1, cols, alpha) => { const t = noiseTile(W, H, cols, c0, c1, rnd); x.save(); x.globalAlpha = alpha; x.drawImage(t, 0, 0); x.restore(); };
    tone(0x16240f, 0x949e4c, 5, 0.40);
    tone(0x2e441c, 0x808e42, 13, 0.32);
    tone(0x000000, 0xffffff, 27, 0.24);
    // bump 底
    b.fillStyle = '#787878'; b.fillRect(0, 0, W, H);
    for (const [cols, al] of [[9, 0.5], [33, 0.4]]) { const t = noiseTile(W, H, cols, 0x000000, 0xffffff, rnd); b.save(); b.globalAlpha = al; b.globalCompositeOperation = 'overlay'; b.drawImage(t, 0, 0); b.restore(); }

    // 中脉（自基部向叶尖收窄）
    const ribHW = (t) => W * (0.064 - 0.052 * t);
    const ribPath = (ctx) => {
      ctx.beginPath();
      for (let i = 0; i <= 26; i++) { const t = i / 26, Y = H * (1 - t), X = cx - ribHW(t); i ? ctx.lineTo(X, Y) : ctx.moveTo(X, Y); }
      for (let i = 26; i >= 0; i--) ctx.lineTo(cx + ribHW(i / 26), H * (1 - i / 26));
      ctx.closePath();
    };
    x.save(); ribPath(x); x.clip();
    const mg = x.createLinearGradient(cx - W * 0.07, 0, cx + W * 0.07, 0);
    mg.addColorStop(0, 'rgba(8,16,6,0)'); mg.addColorStop(0.18, 'rgba(8,16,6,0.58)'); mg.addColorStop(0.36, 'rgba(168,170,100,0.34)');
    mg.addColorStop(0.5, 'rgba(230,224,156,0.60)'); mg.addColorStop(0.64, 'rgba(168,170,100,0.30)'); mg.addColorStop(0.82, 'rgba(8,16,6,0.58)');
    mg.addColorStop(1, 'rgba(8,16,6,0)');
    x.fillStyle = mg; x.fillRect(0, 0, W, H); x.restore();
    b.save(); ribPath(b); b.clip();
    const bg = b.createLinearGradient(cx - W * 0.07, 0, cx + W * 0.07, 0);
    bg.addColorStop(0, '#5c5c5c'); bg.addColorStop(0.2, '#3c3c3c'); bg.addColorStop(0.5, '#d2d2d2'); bg.addColorStop(0.8, '#3c3c3c'); bg.addColorStop(1, '#5c5c5c');
    b.fillStyle = bg; b.fillRect(0, 0, W, H); b.restore();

    // 侧脉（向叶尖方向弯）
    const stroke = (ctx, style, lw, x0, y0, x1, y1, x2, y2) => { ctx.strokeStyle = style; ctx.lineWidth = lw; ctx.beginPath(); ctx.moveTo(x0, y0); ctx.quadraticCurveTo(x1, y1, x2, y2); ctx.stroke(); };
    x.lineCap = 'round'; b.lineCap = 'round';
    for (let t = 0.06; t < 0.95; t += 0.03 + rnd() * 0.012) {
      const y0 = H * (1 - t);
      for (let si = 0; si < 2; si++) {
        const side = si ? 1 : -1, hw0 = W * (0.064 - 0.052 * t), x0 = cx + side * hw0 * 0.8;
        const rise = H * (0.03 + 0.05 * (1 - t)) * (0.7 + rnd() * 0.6);
        const x1 = cx + side * W * (0.24 + rnd() * 0.06), y1 = y0 - rise * 0.35;
        const x2 = cx + side * W * (0.47 + rnd() * 0.06), y2 = y0 - rise * 1.25;
        stroke(x, 'rgba(10,16,6,0.26)', 1.5 * bw, x0, y0, x1, y1, x2, y2);
        stroke(x, 'rgba(196,196,124,0.22)', 0.8 * bw, x0 + 0.8 * bw, y0 - 0.8 * bh, x1 + 0.8 * bw, y1 - 0.8 * bh, x2 + 0.8 * bw, y2 - 0.8 * bh);
        stroke(b, 'rgba(20,20,20,0.40)', 1.4 * bw, x0, y0, x1, y1, x2, y2);
        stroke(b, 'rgba(210,210,210,0.26)', 0.8 * bw, x0 + 0.8 * bw, y0, x1 + 0.8 * bw, y1, x2 + 0.8 * bw, y2);
        if (rnd() < 0.5) {
          const mx = lerp(x0, x2, 0.55), my = lerp(y0, y2, 0.62) - rise * 0.1;
          stroke(x, 'rgba(196,196,124,0.14)', 0.7 * bw, mx, my, mx + side * 4 * bw, my - rise * 0.2, cx + side * W * (0.44 + rnd() * 0.06), my - rise * (0.45 + rnd() * 0.3));
        }
      }
    }
    // 纵向细纹
    for (let i = 0; i < 44; i++) {
      const X = cx + (rnd() - 0.5) * W * 0.9, wob = (rnd() - 0.5) * 6 * bw;
      stroke(x, rnd() < 0.5 ? 'rgba(200,200,130,0.08)' : 'rgba(10,16,6,0.13)', (0.6 + rnd() * 0.8) * bw, X, H * 0.985, X + wob, H * 0.5, X + wob * 0.4, H * 0.04);
    }
    // 叶缘压暗
    for (const [xg0, xg1] of [[0, W * 0.16], [W, W * 0.84]]) {
      const eg = x.createLinearGradient(xg0, 0, xg1, 0);
      eg.addColorStop(0, 'rgba(8,14,6,0.58)'); eg.addColorStop(0.45, 'rgba(8,14,6,0.16)'); eg.addColorStop(1, 'rgba(8,14,6,0)');
      x.fillStyle = eg; x.fillRect(Math.min(xg0, xg1), 0, Math.abs(xg1 - xg0), H);
      const eb = b.createLinearGradient(xg0, 0, xg1, 0);
      eb.addColorStop(0, '#383838'); eb.addColorStop(0.5, '#666666'); eb.addColorStop(1, '#787878');
      b.fillStyle = eb; b.fillRect(Math.min(xg0, xg1), 0, Math.abs(xg1 - xg0), H);
    }
    // 斑驳 / 小斑点
    for (let i = 0; i < 28; i++) {
      const c = rnd() < 0.5 ? [32, 28, 12] : [72, 52, 24], px = rnd() * W, py = rnd() * H, r = (10 + rnd() * 46) * bw;
      blob(x, px, py, r, c, 0.12 + rnd() * 0.22); blob(b, px, py, r, [70, 70, 70], 0.18);
    }
    for (let i = 0; i < 14; i++) blob(x, rnd() * W, rnd() * H, (5 + rnd() * 18) * bw, [196, 196, 122], 0.10 + rnd() * 0.14);
    for (let i = 0; i < 230; i++) {
      const px = rnd() * W, py = rnd() * H, r = (0.5 + rnd() * 2.2) * bw;
      x.fillStyle = rnd() < 0.7 ? 'rgba(16,20,8,' + (0.2 + rnd() * 0.35).toFixed(3) + ')' : 'rgba(198,198,140,' + (0.15 + rnd() * 0.22).toFixed(3) + ')';
      x.beginPath(); x.ellipse(px, py, r, r * (1 + rnd()), 0, 0, TAU); x.fill();
    }

    // 整体提亮（贴图与顶点色相乘，需预留余量，保证水下橄榄绿可读；偏自然黄绿不再荧光）
    x.save(); x.globalCompositeOperation = 'lighter'; x.fillStyle = 'rgba(52,58,22,0.56)'; x.fillRect(0, 0, W, H); x.restore();

    // ---- alpha：两侧不规则缺刻 + 叶尖圆角 + 破洞
    a.fillStyle = '#ffffff'; a.fillRect(0, 0, W, H);
    const mkEdge = () => {
      const notches = [], n = 8 + Math.floor(rnd() * 4);
      for (let i = 0; i < n; i++) notches.push({ y: H * (0.05 + rnd() * 0.85), w: H * (0.012 + rnd() * 0.03), d: W * (0.02 + rnd() * 0.13) });
      notches.push({ y: 0, w: H * 0.10, d: W * 0.18 });
      notches.push({ y: H, w: H * 0.035, d: W * 0.10 });
      const ph = rnd() * 10, wa = W * (0.006 + rnd() * 0.01);
      return (y) => {
        let ins = W * 0.010 + wa * Math.sin(y / H * 37 + ph) + wa * 0.6 * Math.sin(y / H * 89 + ph * 2.3);
        for (let i = 0; i < notches.length; i++) { const dy = (y - notches[i].y) / notches[i].w; ins += notches[i].d * Math.exp(-dy * dy); }
        return ins;
      };
    };
    const eL = mkEdge(), eR = mkEdge();
    a.fillStyle = '#000000';
    a.beginPath(); a.moveTo(0, 0); for (let y = 0; y <= H; y += H / 110) a.lineTo(eL(y), y); a.lineTo(0, H); a.closePath(); a.fill();
    a.beginPath(); a.moveTo(W, 0); for (let y = 0; y <= H; y += H / 110) a.lineTo(W - eR(y), y); a.lineTo(W, H); a.closePath(); a.fill();
    for (let i = 0; i < 5; i++) {
      const side = rnd() < 0.5 ? -1 : 1, py = H * (0.12 + rnd() * 0.72), px = cx + side * W * (0.15 + rnd() * 0.24), rr = W * (0.018 + rnd() * 0.045);
      a.beginPath();
      for (let k = 0; k < 10; k++) { const ang = k / 10 * TAU, rk = rr * (0.5 + rnd() * 0.85); const X = px + Math.cos(ang) * rk * 0.85, Y = py + Math.sin(ang) * rk * 1.9; k ? a.lineTo(X, Y) : a.moveTo(X, Y); }
      a.closePath(); a.fill();
    }
    for (let i = 0; i < 20; i++) { const side = rnd() < 0.5 ? -1 : 1, px = cx + side * W * (0.22 + rnd() * 0.24), py = H * (0.1 + rnd() * 0.82); a.beginPath(); a.arc(px, py, W * (0.004 + rnd() * 0.007), 0, TAU); a.fill(); }
    return { map: cC, bump: cB, alpha: cA };
  }

  // ============================================================ 珊瑚细节贴图（颜色 × 顶点色 + bump + 法线）
  // striate：纵向细棱 + 珊瑚虫孔 + 斑驳；pore：海绵孔洞 + 颗粒 + 斑驳；maze：脑珊瑚迷宫沟回（u/v 双向平铺）
  // 512 细节 + 由高度场计算的切线空间法线贴图（与 bump 同源，光照更立体）
  function buildCoralTex(kind, S, rnd) {
    const cM = mkCanvas(S, S), cB = mkCanvas(S, S), cN = mkCanvas(S, S);
    const xm = ctx2d(cM), xb = ctx2d(cB), xn = ctx2d(cN);
    const im = xm.createImageData(S, S), ib = xb.createImageData(S, S), inn = xn.createImageData(S, S);
    const dm = im.data, db = ib.data, dn = inn.data, N = makeNoise(rnd);
    const hgtA = new Float32Array(S * S);
    const G1 = 18, G2 = 36;
    const pores1 = new Float32Array(G1 * G1 * 3), pores2 = new Float32Array(G2 * G2 * 3);
    for (let i = 0; i < G1 * G1; i++) { pores1[i * 3] = 0.5 + (rnd() - 0.5) * 0.36; pores1[i * 3 + 1] = 0.5 + (rnd() - 0.5) * 0.36; pores1[i * 3 + 2] = 0.11 + rnd() * 0.13; }
    for (let i = 0; i < G2 * G2; i++) { pores2[i * 3] = 0.5 + (rnd() - 0.5) * 0.4; pores2[i * 3 + 1] = 0.5 + (rnd() - 0.5) * 0.4; pores2[i * 3 + 2] = 0.12 + rnd() * 0.14; }
    const cellPore = (tbl, G, u, v) => {
      const gx = u * G, gy = v * G, cxi = Math.floor(gx) % G, cyi = Math.floor(gy) % G, lu = gx - Math.floor(gx), lv = gy - Math.floor(gy);
      const i = (cyi * G + cxi) * 3, dx = lu - tbl[i], dy = lv - tbl[i + 1], rad = tbl[i + 2];
      const d = Math.sqrt(dx * dx + dy * dy);
      return d >= rad ? 0 : 1 - sstep(rad * 0.45, rad, d);
    };
    for (let y = 0; y < S; y++) {
      const vv = y / S;
      for (let x = 0; x < S; x++) {
        const uu = x / S, k = (y * S + x) * 4;
        const n1 = N.noise(uu * 44, vv * 44), n2 = N.noise(uu * 110 + 3.1, vv * 110 - 1.7);
        const n3 = N.fbm(uu * 9 + 2.7, vv * 9 - 4.3, 2), n4 = N.noise(uu * 31 - 1.3, vv * 31 + 5.9);
        const p1 = cellPore(pores1, G1, uu, vv), p2 = cellPore(pores2, G2, uu, vv);
        let val, hgt;
        if (kind === 'striate') {
          const s1 = 0.5 + 0.5 * Math.sin(TAU * uu * 22 + 1.5 * Math.sin(TAU * vv * 2 + 0.6));
          const s2 = 0.5 + 0.5 * Math.sin(TAU * uu * 7 + 2.1 * Math.sin(TAU * vv * 3 + TAU * uu * 2));
          const low = 0.5 + 0.5 * Math.sin(TAU * vv * 2 + 1.3 * Math.sin(TAU * uu * 3 + 0.9));
          val = 0.79 + 0.12 * s1 + 0.08 * s2 + 0.05 * (low - 0.5) + 0.09 * (n1 - 0.5) + 0.10 * (n3 - 0.5) + 0.05 * (n4 - 0.5) - 0.42 * p1 - 0.15 * p2;
          hgt = 0.52 + 0.27 * s1 + 0.15 * s2 + 0.12 * (n2 - 0.5) + 0.08 * (n4 - 0.5) - 0.58 * p1 - 0.22 * p2;
        } else if (kind === 'pore') {
          const low = 0.5 + 0.5 * Math.sin(TAU * (uu * 2 + 0.3 * Math.sin(TAU * vv * 2)) + 1.2 * Math.sin(TAU * vv * 3));
          val = 0.83 + 0.08 * (low - 0.5) + 0.10 * (n1 - 0.5) + 0.11 * (n3 - 0.5) + 0.05 * (n4 - 0.5) - 0.48 * p1 - 0.17 * p2;
          hgt = 0.55 + 0.14 * (low - 0.5) + 0.13 * (n2 - 0.5) + 0.10 * (n4 - 0.5) - 0.64 * p1 - 0.24 * p2;
        } else {
          const U = uu * TAU, V = vv * TAU;
          const w1 = Math.sin(U * 2 + 1.25 * Math.sin(V + 0.8 * Math.sin(U)));
          const w2 = Math.sin(V * 3 + 1.15 * Math.sin(U * 2 + 0.9 * Math.sin(V * 2 + 0.4)));
          const f1 = Math.sin(U * 5 + 2.4 * w1 + 1.2 * w2 + 0.6 * Math.sin(V * 2));
          const f2 = Math.sin(V * 4 + 2.0 * w2 + 1.0 * w1 + 0.7 * Math.sin(U * 3));
          const r1 = Math.pow(Math.abs(f1), 0.55), r2 = Math.pow(Math.abs(f2), 0.6);
          const m = sstep(-0.35, 0.35, Math.sin(U + 0.7 * Math.sin(V * 2) + 1.1 * Math.sin(U * 2 + V)));
          const h = r1 * (1 - m) + r2 * m;
          val = 0.31 + 0.63 * h + 0.07 * (n1 - 0.5) + 0.08 * (n3 - 0.5) - 0.30 * p2;
          hgt = 0.06 + 0.92 * h + 0.05 * (n2 - 0.5) + 0.06 * (n4 - 0.5) - 0.4 * p2;
        }
        val = clamp01(val); hgt = clamp01(hgt);
        hgtA[y * S + x] = hgt;
        dm[k] = val * 255; dm[k + 1] = val * 246; dm[k + 2] = val * 236; dm[k + 3] = 255;
        db[k] = hgt * 255; db[k + 1] = hgt * 255; db[k + 2] = hgt * 255; db[k + 3] = 255;
      }
    }
    // 法线：高度场中心差分 → 切线空间法线（+X 右 / +Y 上，canvas y 向下需翻转 Y）
    const K = kind === 'maze' ? 2.4 : 3.2;
    for (let y = 0; y < S; y++) {
      const ym = y > 0 ? y - 1 : 0, yp = y < S - 1 ? y + 1 : S - 1;
      for (let x = 0; x < S; x++) {
        const xm = x > 0 ? x - 1 : 0, xp = x < S - 1 ? x + 1 : S - 1;
        const dx = (hgtA[y * S + xp] - hgtA[y * S + xm]) * 0.5;
        const dy = (hgtA[yp * S + x] - hgtA[ym * S + x]) * 0.5;
        let nx = -dx * K, ny = dy * K, nz = 1;
        const l = Math.hypot(nx, ny, nz) || 1;
        nx /= l; ny /= l; nz /= l;
        const k = (y * S + x) * 4;
        dn[k] = (nx * 0.5 + 0.5) * 255; dn[k + 1] = (ny * 0.5 + 0.5) * 255; dn[k + 2] = (nz * 0.5 + 0.5) * 255; dn[k + 3] = 255;
      }
    }
    xm.putImageData(im, 0, 0); xb.putImageData(ib, 0, 0); xn.putImageData(inn, 0, 0);
    return { map: cM, bump: cB, normal: cN };
  }

  // ============================================================ 几何构建工具
  const V3 = (x, y, z) => new THREE.Vector3(x, y, z);
  function norm(v) { const l = Math.hypot(v.x, v.y, v.z) || 1e-9; v.x /= l; v.y /= l; v.z /= l; return v; }
  function cross(a, b) { return new THREE.Vector3(a.y * b.z - a.z * b.y, a.z * b.x - a.x * b.z, a.x * b.y - a.y * b.x); }
  const C = (hex) => new THREE.Color(hex);
  // 颜色插值：a/b 可为 THREE.Color 或 [r,g,b]（线性空间）
  function mixC(a, b, t, out) {
    const ar = a.r !== undefined ? a.r : a[0], ag = a.r !== undefined ? a.g : a[1], ab = a.r !== undefined ? a.b : a[2];
    const br = b.r !== undefined ? b.r : b[0], bg = b.r !== undefined ? b.g : b[1], bb = b.r !== undefined ? b.b : b[2];
    out[0] = ar + (br - ar) * t; out[1] = ag + (bg - ag) * t; out[2] = ab + (bb - ab) * t; return out;
  }

  function GB() { this.p = []; this.n = []; this.u = []; this.c = []; this.s = []; this.i = []; this.nv = 0; }
  GB.prototype.v = function (x, y, z, nx, ny, nz, u, v, r, g, b, sw) {
    this.p.push(x, y, z); this.n.push(nx, ny, nz); this.u.push(u, v); this.c.push(r, g, b); this.s.push(sw || 0);
    return this.nv++;
  };
  GB.prototype.t = function (a, b, c) { this.i.push(a, b, c); };
  GB.prototype.geo = function () {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.p, 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(this.n, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(this.u, 2));
    g.setAttribute('color', new THREE.Float32BufferAttribute(this.c, 3));
    g.setAttribute('aSway', new THREE.Float32BufferAttribute(this.s, 1));
    g.setIndex(new THREE.Uint32BufferAttribute(this.i, 1));
    g.computeBoundingBox(); g.computeBoundingSphere();
    return g;
  };

  // 沿折线生成平滑锥管（解析法线；支持翻转内壁 / 锥形帽 / 半球圆帽 / 起点封口）
  // colFn(i, t) → [r,g,b]；sway(i, t) → 摆动权重
  function addTube(gb, pts, radii, sides, colFn, opt) {
    opt = opt || {};
    const n = pts.length; if (n < 2) return;
    const T = [];
    for (let i = 0; i < n; i++) {
      const a = pts[Math.max(0, i - 1)], b = pts[Math.min(n - 1, i + 1)];
      T.push(norm(V3(b.x - a.x, b.y - a.y, b.z - a.z)));
    }
    let R = opt.ref ? opt.ref.clone() : V3(0, 0, 1);
    if (Math.abs(T[0].dot(R)) > 0.9) R.set(1, 0, 0);
    R.sub(T[0].clone().multiplyScalar(R.dot(T[0]))); norm(R);
    const flip = !!opt.flip, uRep = opt.uRep || 1, vScale = opt.vScale || 1;
    const twist = opt.twist || 0, swayFn = opt.sway || null;
    const arcL = [0]; for (let i = 1; i < n; i++) arcL.push(arcL[i - 1] + pts[i].distanceTo(pts[i - 1]));
    const base = gb.nv, row = sides + 1;
    let lastB = null;
    for (let i = 0; i < n; i++) {
      const t = T[i];
      R.sub(t.clone().multiplyScalar(R.dot(t))); norm(R);
      const B = cross(t, R);
      const tF = i / (n - 1), col = colFn ? colFn(i, tF) : [1, 1, 1], sw = swayFn ? swayFn(i, tF) : 0;
      const rr = radii[Math.min(i, radii.length - 1)], tw = twist * tF;
      for (let j = 0; j <= sides; j++) {
        const a = (j / sides) * TAU + tw, ca = Math.cos(a), sa = Math.sin(a);
        const dx = R.x * ca + B.x * sa, dy = R.y * ca + B.y * sa, dz = R.z * ca + B.z * sa;
        gb.v(pts[i].x + dx * rr, pts[i].y + dy * rr, pts[i].z + dz * rr, flip ? -dx : dx, flip ? -dy : dy, flip ? -dz : dz, (j / sides) * uRep, arcL[i] * vScale, col[0], col[1], col[2], sw);
      }
      lastB = B;
    }
    for (let i = 0; i < n - 1; i++) for (let j = 0; j < sides; j++) {
      const a = base + i * row + j, b = a + 1, c = a + row, d = c + 1;
      if (flip) { gb.t(a, c, b); gb.t(b, c, d); } else { gb.t(a, b, c); gb.t(b, d, c); }
    }
    const bridge = (r0, r1) => { for (let j = 0; j < sides; j++) { const a = r0 + j, b = a + 1, c = r1 + j, d = c + 1; if (flip) { gb.t(a, c, b); gb.t(b, c, d); } else { gb.t(a, b, c); gb.t(b, d, c); } } };
    if (opt.capStart) {
      const t0 = T[0], p0 = pts[0], col0 = colFn ? colFn(0, 0) : [1, 1, 1], sw0 = swayFn ? swayFn(0, 0) : 0, sn = flip ? 1 : -1;
      const nb = gb.v(p0.x, p0.y, p0.z, t0.x * sn, t0.y * sn, t0.z * sn, 0.5 * uRep, 0, col0[0], col0[1], col0[2], sw0);
      for (let j = 0; j < sides; j++) { const a = base + j, b = a + 1; if (flip) gb.t(a, b, nb); else gb.t(a, nb, b); }
    }
    const colEnd = colFn ? colFn(n - 1, 1) : [1, 1, 1], swEnd = swayFn ? swayFn(n - 1, 1) : 0;
    const texT = T[n - 1], pEnd = pts[n - 1], rEnd = radii[radii.length - 1], vEnd = arcL[n - 1] * vScale;
    const ringAt = (offset, rad, bumpN) => {
      const nb = gb.nv;
      for (let j = 0; j <= sides; j++) {
        const a = (j / sides) * TAU + twist, ca = Math.cos(a), sa = Math.sin(a);
        const dx = R.x * ca + lastB.x * sa, dy = R.y * ca + lastB.y * sa, dz = R.z * ca + lastB.z * sa;
        let nx = dx, ny = dy, nz = dz;
        if (bumpN) { const cb = Math.cos(bumpN), sb = Math.sin(bumpN); nx = dx * cb + texT.x * sb; ny = dy * cb + texT.y * sb; nz = dz * cb + texT.z * sb; }
        if (flip) { nx = -nx; ny = -ny; nz = -nz; }
        gb.v(pEnd.x + texT.x * offset + dx * rad, pEnd.y + texT.y * offset + dy * rad, pEnd.z + texT.z * offset + dz * rad, nx, ny, nz, (j / sides) * uRep, vEnd + offset * vScale, colEnd[0], colEnd[1], colEnd[2], swEnd);
      }
      return nb;
    };
    const fan = (r0, offset, uv, flipFan) => {
      const sn = flip ? -1 : 1;
      const nb = gb.v(pEnd.x + texT.x * offset, pEnd.y + texT.y * offset, pEnd.z + texT.z * offset, texT.x * sn, texT.y * sn, texT.z * sn, 0.5 * uRep, uv, colEnd[0], colEnd[1], colEnd[2], swEnd);
      for (let j = 0; j < sides; j++) { const a = r0 + j, b = a + 1; if (flipFan) gb.t(a, nb, b); else gb.t(a, b, nb); }
    };
    const lastRing = base + (n - 1) * row;
    if (opt.capEnd === 'cone') fan(lastRing, rEnd * 0.9, vEnd + rEnd * 0.9 * vScale, flip);
    else if (opt.capEnd === 'round') {
      const r1 = ringAt(rEnd * Math.sin(0.60), rEnd * Math.cos(0.60), 0.60);
      bridge(lastRing, r1);
      const r2 = ringAt(rEnd * Math.sin(1.15), rEnd * Math.cos(1.15), 1.15);
      bridge(r1, r2);
      fan(r2, rEnd, vEnd + rEnd * vScale, flip);
    }
  }

  // 半球基座（解析椭球法线），底部在 cy
  function addDome(gb, cx, cy, cz, radius, height, sectors, rings, colFn, swFn) {
    const cA = colFn(0, 1, 0, 0), swA = swFn ? swFn(0, 0) : 0;
    const apex = gb.v(cx, cy + height, cz, 0, 1, 0, 0.5, 1, cA[0], cA[1], cA[2], swA);
    const rs = [];
    // 环 k=0..rings：k=0 为贴地底环（ph=0，半径最大），k 越大越高越窄；顶端收于 apex
    for (let k = 0; k <= rings; k++) {
      const ph = (k / (rings + 1)) * Math.PI * 0.5, sp = Math.sin(ph), cp = Math.cos(ph);
      rs.push(gb.nv);
      for (let j = 0; j <= sectors; j++) {
        const a = (j / sectors) * TAU, ca = Math.cos(a), sa = Math.sin(a);
        const nx = ca * cp / radius, ny = sp / height, nz = sa * cp / radius, l = Math.hypot(nx, ny, nz) || 1;
        const c = colFn(ca * cp, sp, sa * cp, k / rings), sw = swFn ? swFn(cp, k / rings) : 0;
        gb.v(cx + ca * cp * radius, cy + sp * height, cz + sa * cp * radius, nx / l, ny / l, nz / l, j / sectors, 0.5 + 0.5 * sp, c[0], c[1], c[2], sw);
      }
    }
    const top = rs[rings];
    for (let j = 0; j < sectors; j++) gb.t(top + j, apex, top + j + 1);
    // 罩体环由下向上（k 越大越高、越窄）：外向绕序 (底, 顶, 底) —— 与 brain 的环序相反
    for (let k = 0; k < rings; k++) for (let j = 0; j < sectors; j++) {
      const a = rs[k] + j, b = a + 1, c = rs[k + 1] + j, d = c + 1;
      gb.t(a, c, b); gb.t(b, c, d);
    }
  }

  // 几何自检：三角面 / NaN / 零法线 / 退化面 / 绕序与法线是否一致 / 包围盒
  function checkGeo(g) {
    const p = g.attributes.position, n = g.attributes.normal, idx = g.index;
    const tri = (idx ? idx.count : p.count) / 3;
    let nan = 0, deg = 0, flipped = 0, zeroN = 0, nonUnit = 0, badUv = 0, badCol = 0, maxAbs = 0;
    for (let i = 0; i < p.count; i++) {
      const x = p.getX(i), y = p.getY(i), z = p.getZ(i), a = n.getX(i), b = n.getY(i), c = n.getZ(i);
      if (!isFinite(x + y + z) || !isFinite(a + b + c)) nan++;
      const nl = Math.hypot(a, b, c);
      if (nl < 1e-6) zeroN++; else if (Math.abs(nl - 1) > 0.05) nonUnit++;
      maxAbs = Math.max(maxAbs, Math.abs(x), Math.abs(y), Math.abs(z));
      if (g.attributes.uv) { const u = g.attributes.uv.getX(i), v = g.attributes.uv.getY(i); if (!isFinite(u + v)) badUv++; }
      if (g.attributes.color) { const r = g.attributes.color.getX(i), gg = g.attributes.color.getY(i), bb = g.attributes.color.getZ(i); if (!isFinite(r + gg + bb)) badCol++; }
    }
    const ia = (k) => (idx ? idx.getX(k) : k);
    for (let t = 0; t < tri; t++) {
      const i0 = ia(t * 3), i1 = ia(t * 3 + 1), i2 = ia(t * 3 + 2);
      const ax = p.getX(i0), ay = p.getY(i0), az = p.getZ(i0);
      const e1x = p.getX(i1) - ax, e1y = p.getY(i1) - ay, e1z = p.getZ(i1) - az;
      const e2x = p.getX(i2) - ax, e2y = p.getY(i2) - ay, e2z = p.getZ(i2) - az;
      const gx = e1y * e2z - e1z * e2y, gy = e1z * e2x - e1x * e2z, gz = e1x * e2y - e1y * e2x;
      if (Math.hypot(gx, gy, gz) < 1e-10) { deg++; continue; }
      const nx = n.getX(i0) + n.getX(i1) + n.getX(i2), ny = n.getY(i0) + n.getY(i1) + n.getY(i2), nz = n.getZ(i0) + n.getZ(i1) + n.getZ(i2);
      if (gx * nx + gy * ny + gz * nz < 0) flipped++;
    }
    g.computeBoundingBox(); const bb = g.boundingBox;
    return {
      tris: tri, verts: p.count, nan: nan, zeroN: zeroN, nonUnit: nonUnit, degenerate: deg, flipped: flipped, badUv: badUv, badCol: badCol,
      bbox: [bb.min.x, bb.min.y, bb.min.z, bb.max.x, bb.max.y, bb.max.z].map((v) => Math.round(v * 1000) / 1000),
      hasSway: !!g.attributes.aSway, hasColor: !!g.attributes.color, hasUv: !!g.attributes.uv
    };
  }

  function weldNormals(g) {
    const p = g.attributes.position, n = g.attributes.normal, map = new Map();
    for (let i = 0; i < p.count; i++) {
      const k = Math.round(p.getX(i) * 1e4) + ',' + Math.round(p.getY(i) * 1e4) + ',' + Math.round(p.getZ(i) * 1e4);
      let e = map.get(k); if (!e) { e = [0, 0, 0, []]; map.set(k, e); }
      e[0] += n.getX(i); e[1] += n.getY(i); e[2] += n.getZ(i); e[3].push(i);
    }
    map.forEach((e) => { const l = Math.hypot(e[0], e[1], e[2]) || 1; for (let q = 0; q < e[3].length; q++) n.setXYZ(e[3][q], e[0] / l, e[1] / l, e[2] / l); });
    n.needsUpdate = true;
  }
  // 球体类几何收尾：剔除退化三角（极点）、重算法线并按位置焊接（消除接缝/极点法线断裂）
  function cleanSphereGeo(g) {
    const idx = g.index, p = g.attributes.position, out = [];
    if (idx) {
      const same = (i, j) => Math.abs(p.getX(i) - p.getX(j)) + Math.abs(p.getY(i) - p.getY(j)) + Math.abs(p.getZ(i) - p.getZ(j)) < 1e-9;
      for (let t = 0; t < idx.count; t += 3) {
        const a = idx.getX(t), b = idx.getX(t + 1), c = idx.getX(t + 2);
        if (same(a, b) || same(b, c) || same(a, c)) continue;
        out.push(a, b, c);
      }
      g.setIndex(out);
    }
    g.computeVertexNormals(); weldNormals(g);
    g.computeBoundingBox(); g.computeBoundingSphere();
    return g;
  }

  // ============================================================ 岩石几何（4 种形体，单位半径≈1，中心原点）
  // 色值已预留贴图相乘的余量（贴图均值≈0.6 sRGB，顶点色偏亮）
  const ROCK_PAL = {
    dark: C(0x6c665c), mid: C(0xbfb29c), light: C(0xe2d8c2), slate: C(0x8c9592), brown: C(0xbe9c76),
    moss: C(0x6e7c48), moss2: C(0xa2a666), coralline: C(0x93798e), coralline2: C(0xb6a0b2), barnacle: C(0xece2cc), sand: C(0xdcc8a0),
  };
  const _rc1 = new THREE.Color(), _rc2 = new THREE.Color();
  function rockVertexColor(px, py, pz, nx, ny, nz, ao, seed) {
    const up = clamp01(ny * 0.5 + 0.5), hn = clamp01(py * 0.5 + 0.5);
    const n1 = GN.fbm(px * 1.25 + seed * 0.37, pz * 1.25 + py * 0.9 + seed * 0.11, 3);
    const n2 = GN.fbm(px * 2.6 - seed * 0.21, py * 2.6 + pz * 1.4 + seed * 0.53, 3);
    const n3 = GN.fbm(px * 6.3 + pz * 2.1 + seed, py * 6.3 - pz * 1.3 - seed * 0.7, 2);
    const n4 = GN.noise(px * 13 + seed * 2.1, py * 13 + pz * 9 - seed);
    _rc1.copy(ROCK_PAL.dark).lerp(ROCK_PAL.mid, clamp01(0.25 + 0.62 * n1));
    _rc1.lerp(ROCK_PAL.slate, clamp01((0.5 - n2) * 1.3) * 0.5);
    _rc1.lerp(ROCK_PAL.brown, clamp01((n2 - 0.45) * 1.6) * 0.6);
    _rc1.lerp(ROCK_PAL.light, sstep(0.56, 0.82, n1 * 0.6 + n3 * 0.45) * 0.5);
    // 藻膜 / 苔藓（向上 + 噪声成片，暗绿苔）
    const moss = sstep(0.42, 0.72, n2 * 0.66 + up * 0.42 + n3 * 0.18 - 0.08) * (0.35 + 0.5 * up);
    _rc2.copy(ROCK_PAL.moss).lerp(ROCK_PAL.moss2, clamp01(n4 * 0.9 + 0.1));
    _rc1.lerp(_rc2, clamp01(moss * 0.88));
    // 珊瑚藻紫灰斑（更明显）
    const cor = sstep(0.66, 0.88, GN.fbm(px * 3.0 + seed * 3.3 + 7.1, py * 2.4 + pz * 3.0 + 2.2, 2)) * (0.4 + 0.4 * up);
    _rc1.lerp(_rc2.copy(ROCK_PAL.coralline).lerp(ROCK_PAL.coralline2, n4), clamp01(cor) * 0.72);
    // 藤壶白斑
    const bar = sstep(0.70, 0.86, GN.noise(px * 9.3 + seed * 1.7, pz * 9.3 + py * 7.1 + seed)) * sstep(0.25, 0.7, up);
    _rc1.lerp(ROCK_PAL.barnacle, bar * 0.5);
    // 细斑驳（中高频明暗颗粒）
    const spk = GN.noise(px * 27 + pz * 11 + seed * 3.1, py * 27 - pz * 7 - seed * 1.3);
    // 烘焙 AO：凹缝/底部暗，顶面亮
    _rc1.multiplyScalar((0.80 + 0.30 * ao) * (0.84 + 0.26 * up) * (0.88 + 0.10 * n4 + 0.12 * spk));
    // 底部沾沙
    _rc1.lerp(ROCK_PAL.sand, sstep(0.22, 0.0, hn) * 0.45 * (0.6 + 0.4 * n1));
    return _rc1;
  }

  function makeRockGeo(seed, W, H, rnd) {
    const g = new THREE.SphereGeometry(1, W, H);
    const p = g.attributes.position;
    const cuts = [], nCuts = 6 + Math.floor(rnd() * 3);
    for (let k = 0; k < nCuts; k++) {
      const a = rnd() * TAU, b = (rnd() - 0.35) * 1.1;
      const nx = Math.cos(a) * Math.cos(b), ny = Math.sin(b) + 0.15, nz = Math.sin(a) * Math.cos(b), l = Math.hypot(nx, ny, nz) || 1;
      cuts.push([nx / l, ny / l, nz / l, 0.58 + rnd() * 0.3]);
    }
    const sy = 0.68 + rnd() * 0.2, sx = 0.82 + rnd() * 0.3, sz = 0.82 + rnd() * 0.3, lean = (rnd() - 0.5) * 0.34;
    const ao = new Float32Array(p.count);
    for (let i = 0; i < p.count; i++) {
      const px = p.getX(i), py = p.getY(i), pz = p.getZ(i);
      const d1 = GN.fbm(px * 1.15 + seed * 0.37 + 4.1, py * 1.15 - pz * 0.8 + seed * 0.13, 3);
      const d2 = GN.fbm(px * 2.7 + pz * 1.9 + seed * 0.71, py * 2.7 - pz * 1.1 + seed * 0.29, 3);
      const d3 = GN.fbm(px * 5.9 - py * 2.2 + seed * 1.13, pz * 5.9 + py * 3.3 + seed * 0.47, 2);
      const d4 = GN.fbm(px * 11.5 + py * 4.1 - seed * 0.53, pz * 11.5 - py * 6.3 + seed * 0.89, 2) - 0.5;
      let d = 1 + 0.34 * (d1 - 0.5) + 0.18 * (d2 - 0.5) + 0.06 * (d3 - 0.5) + 0.03 * d4;
      // 层理台阶 / 凹槽（加强，多一层细台阶）
      d -= 0.075 * Math.pow(Math.max(0, Math.sin(py * 5.6 + d1 * 4.2 + seed * 1.9)), 6);
      d -= 0.065 * Math.pow(Math.max(0, Math.sin(py * 9.7 - d2 * 4.0 + seed * 0.8)), 8);
      d -= 0.024 * Math.pow(Math.max(0, Math.sin(py * 15.3 + d2 * 5.1 + seed * 1.4)), 10);
      // 风化凹坑（成片，更深）
      if (d3 + 0.5 * d4 < 0.44) d -= (0.44 - (d3 + 0.5 * d4)) * 0.34;
      // 底部宽 / 顶部略窄 + 倾斜不对称
      const hf = 1.0 - 0.20 * py;
      let x = px * d * hf * sx + lean * py * py;
      let z = pz * d * hf * sz - lean * 0.4 * py * py;
      let y = py * d * sy;
      for (let k = 0; k < cuts.length; k++) {
        const c = cuts[k], dd = x * c[0] + y * c[1] + z * c[2] - c[3];
        if (dd > 0) { x -= c[0] * dd * 0.86; y -= c[1] * dd * 0.86; z -= c[2] * dd * 0.86; }
      }
      p.setXYZ(i, x, y, z);
      ao[i] = clamp01((d - 0.80) / 0.36);
    }
    let mx = 1e-6, my = 1e-6, mz = 1e-6;
    for (let i = 0; i < p.count; i++) { mx = Math.max(mx, Math.abs(p.getX(i))); my = Math.max(my, Math.abs(p.getY(i))); mz = Math.max(mz, Math.abs(p.getZ(i))); }
    for (let i = 0; i < p.count; i++) p.setXYZ(i, p.getX(i) / mx, p.getY(i) / my, p.getZ(i) / mz);
    cleanSphereGeo(g);
    const nn = g.attributes.normal, col = new Float32Array(p.count * 3);
    for (let i = 0; i < p.count; i++) {
      const c = rockVertexColor(p.getX(i), p.getY(i), p.getZ(i), nn.getX(i), nn.getY(i), nn.getZ(i), ao[i], seed);
      col[i * 3] = c.r; col[i * 3 + 1] = c.g; col[i * 3 + 2] = c.b;
    }
    g.setAttribute('color', new THREE.BufferAttribute(col, 3));
    g.computeBoundingBox(); g.computeBoundingSphere();
    return g;
  }

  // ============================================================ 海带叶片几何（3 种变体：高 1、宽≈0.2、UV 0..1）
  const KELP_PAL = { root: C(0x30401c), mid: C(0x67733a), tip: C(0x948d4a) };   // r8：暗黄绿/褐（去亮黄）
  const _kc1 = new THREE.Color();
  function makeKelpGeo(variant, seed) {
    const rows = [20, 22, 24][variant], cols = 6, rnd = mulberry(seed), ph = rnd() * TAU;   // r8：更多段/更细横向分段 → 弯曲渐细叶
    const center = (t) => {
      if (variant === 0) return [0.10 * Math.sin(t * 3.0 + ph) * t - 0.04 * t, t, 0.06 * Math.sin(t * 2.3 + ph) * t];
      if (variant === 1) { const b = 0.36 * t * t - 0.03 * t; return [b * Math.cos(ph * 0.2), t - 0.10 * t * t * t, b * Math.sin(ph * 0.2) * 0.6 + 0.04 * Math.sin(t * 2.0)]; }
      return [0.15 * Math.sin(t * 1.9 + ph) * t, t - 0.04 * t * t * t, 0.13 * t * t];
    };
    const twist = (t) => (variant === 0 ? 0.5 * Math.sin(t * 2.4 + ph) + 0.5 * t : variant === 1 ? 0.9 * t + 0.35 * Math.sin(t * 4.0) : 2.3 * t + 0.5 * Math.sin(t * 3.0));
    const halfW = (t) => 0.102 * (0.20 + 0.94 * Math.sin(Math.PI * Math.pow(t, 0.80))) * (1 + 0.14 * Math.sin(t * 14 + ph * 2)) * (1 - 0.44 * sstep(0.70, 1, t));
    const ruffleA = variant === 2 ? 0.052 : 0.022;
    const pos = [], uv = [], col = [], sw = [], idx = [];
    for (let i = 0; i <= rows; i++) {
      const t = i / rows, c = center(t), tx = twist(t), hw = halfW(t);
      const c2 = center(Math.min(1, t + 0.01)), c1 = center(Math.max(0, t - 0.01));
      const T = norm(V3(c2[0] - c1[0], c2[1] - c1[1], c2[2] - c1[2]));
      let A = V3(Math.cos(tx), 0.22 * Math.sin(t * 3.2 + ph + tx), Math.sin(tx)); norm(A);
      let B = cross(A, T); norm(B);
      A = cross(T, B); norm(A);
      const cm = t < 0.5 ? _kc1.copy(KELP_PAL.root).lerp(KELP_PAL.mid, t / 0.5) : _kc1.copy(KELP_PAL.mid).lerp(KELP_PAL.tip, (t - 0.5) / 0.5);
      for (let j = 0; j <= cols; j++) {
        const u = j / cols, s = (u - 0.5) * 2;
        const rr = Math.sin(t * 19 + ph * 3 + (s > 0 ? 1.7 : 0)) * ruffleA * Math.pow(Math.abs(s), 1.35) * (0.35 + 0.65 * t);
        const cup = 0.028 * (s * s - 0.35) * (0.35 + 0.65 * Math.sin(Math.PI * t));
        const lat = s * hw, off = rr + cup;
        pos.push(c[0] + A.x * lat + B.x * off, c[1] + A.y * lat + B.y * off + 0.006 * Math.sin(t * 17 + s * 1.5 + ph), c[2] + A.z * lat + B.z * off);
        uv.push(u, t);
        const edge = Math.abs(s), ribK = Math.max(0, 1 - edge * 3.2), k = 1.0 + 0.16 * ribK - 0.22 * edge * edge + (rnd() - 0.5) * 0.06;
        col.push(clamp01(cm.r * k + 0.018 * ribK + 0.012 * edge), clamp01(cm.g * k + 0.034 * ribK), clamp01(cm.b * k + 0.006 * edge));
        sw.push(Math.pow(t, 1.6));
      }
    }
    for (let i = 0; i < rows; i++) for (let j = 0; j < cols; j++) {
      const a = i * (cols + 1) + j, b = a + 1, c = a + cols + 1, d = c + 1;
      idx.push(a, b, c, b, d, c);
    }
    // y 归一化到 0..1（底在 y=0）
    let y0 = 1e9, y1 = -1e9;
    for (let i = 0; i < pos.length; i += 3) { y0 = Math.min(y0, pos[i + 1]); y1 = Math.max(y1, pos[i + 1]); }
    const ys = 1 / (y1 - y0);
    for (let i = 0; i < pos.length; i += 3) pos[i + 1] = (pos[i + 1] - y0) * ys;
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
    g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
    g.setAttribute('aSway', new THREE.Float32BufferAttribute(sw, 1));
    g.setIndex(idx);
    g.computeVertexNormals();
    g.computeBoundingBox(); g.computeBoundingSphere();
    return g;
  }

  // ============================================================ 珊瑚通用：调色板 / 生长路径
  // 饱和度 ×0.8：把荧光色压向自然珊瑚色（粉/橙/紫/赭/暗红），保留明度层次
  function CS(hex) {
    const c = C(hex), l = 0.2126 * c.r + 0.7152 * c.g + 0.0722 * c.b;
    return new THREE.Color(lerp(l, c.r, 0.8), lerp(l, c.g, 0.8), lerp(l, c.b, 0.8));
  }
  // v9：珊瑚多色系（粉/橙/紫/青绿/黄/红/蓝），根部暗色保留、枝尖更亮更饱和；深浅对比靠 dark→mid→tip 渐变
  const CORAL_PAL = {
    branchA: { dark: CS(0x5a2e40), mid: CS(0xc45a7c), tip: CS(0xffd2c8) },
    branchB: { dark: CS(0x5c3a20), mid: CS(0xc47a3e), tip: CS(0xffd8a8) },
    brainA: { groove: CS(0x38342a), ridge: CS(0xc8a86a), base: CS(0x6a5b4a) },
    brainB: { groove: CS(0x3a2e28), ridge: CS(0xd08a5e), base: CS(0x7a5746) },
    tableA: { dark: CS(0x4c3430), mid: CS(0xa8745e), rim: CS(0xe8b890), under: CS(0xc0a890) },
    tableB: { dark: CS(0x3a2440), mid: CS(0x8a4a9a), rim: CS(0xd6a4e6), under: CS(0xa282b0) },   // v11：青绿 → 紫（青绿不再一色）
    fanA: { dark: CS(0x4a2228), mid: CS(0xa83c30), tip: CS(0xf08058) },
    fanB: { dark: CS(0x3e2a46), mid: CS(0x8a44a0), tip: CS(0xd098e0) },
    tubeA: { dark: CS(0x3a2a44), mid: CS(0x8a5aa8), lip: CS(0xe6c0e8), inner: CS(0x150c16), inner2: CS(0x241626) },
    tubeB: { dark: CS(0x4a2e28), mid: CS(0xc4622e), lip: CS(0xf6c890), inner: CS(0x1a0e0c), inner2: CS(0x2a1812) },
    anemoA: { col0: CS(0x4a2a30), col1: CS(0x9a3e50), disc: CS(0xc87a88), t0: CS(0xd08090), t1: CS(0xffdce0) },
    anemoB: { col0: CS(0x36324a), col1: CS(0x6a5aa8), disc: CS(0xa890d0), t0: CS(0xa890d8), t1: CS(0xf0dcff) },
    softA: { dark: CS(0x5a2c3e), mid: CS(0xb8506a), tip: CS(0xf6c0b8) },
    softB: { dark: CS(0x5e4a2e), mid: CS(0xcc9440), tip: CS(0xffe6a8) },
  };
  function scaleGB(gb, s) { for (let i = 0; i < gb.p.length; i++) gb.p[i] *= s; }
  function childDir(d, az, tilt) {
    const u = Math.abs(d.y) < 0.9 ? V3(0, 1, 0) : V3(1, 0, 0);
    u.sub(d.clone().multiplyScalar(u.dot(d))); norm(u);
    const v = cross(d, u), c = Math.cos(tilt), s = Math.sin(tilt), ca = Math.cos(az), sa = Math.sin(az);
    return norm(V3(d.x * c + (u.x * ca + v.x * sa) * s, d.y * c + (u.y * ca + v.y * sa) * s, d.z * c + (u.z * ca + v.z * sa) * s));
  }
  function growPath(rnd, p0, dir, len, segs, bend, jitter) {
    const pts = [p0.clone()], d = dir.clone().normalize(), p = p0.clone();
    for (let i = 0; i < segs; i++) {
      d.x += bend.x + (rnd() - 0.5) * jitter; d.y += bend.y + (rnd() - 0.5) * jitter; d.z += bend.z + (rnd() - 0.5) * jitter; d.normalize();
      p.addScaledVector(d, len / segs); pts.push(p.clone());
    }
    return { pts, dir: d, end: p };
  }
  function pathDir(path, idx) {
    const n = path.pts.length, a = path.pts[Math.max(0, idx - 1)], b = path.pts[Math.min(n - 1, idx + 1)];
    return norm(V3(b.x - a.x, b.y - a.y, b.z - a.z));
  }

  // ---- 鹿角珊瑚（主干 + 3 主枝 + 6 次枝 + 12 细枝 + 12 末梢小叉，枝更细密、枝尖浅色）
  function makeBranchGeo(variant, seed) {
    const gb = new GB(), rnd = mulberry(seed), pal = variant === 0 ? CORAL_PAL.branchA : CORAL_PAL.branchB;
    const colAt = (depth, t) => {
      const a = mixC(pal.dark, pal.mid, clamp01(0.16 + 0.3 * depth + 0.42 * t), [0, 0, 0]);
      const k = depth >= 4 ? 0.30 + 0.70 * sstep(0.05, 0.95, t) : depth === 3 ? 0.14 + 0.86 * sstep(0.1, 1.0, t) : 0.55 * sstep(0.6, 1.0, t);
      return mixC(a, pal.tip, clamp01(k), a);
    };
    addDome(gb, 0, 0, 0, 0.27, 0.15, 9, 2, (nx, ny, nz, v) => mixC(pal.dark, pal.mid, 0.1 + 0.22 * v, [0, 0, 0]), null);
    const leanA = (rnd() - 0.5) * 0.5, leanB = (rnd() - 0.5) * 0.5;
    const trunk = growPath(rnd, V3(0, 0.07, 0), norm(V3(leanA, 1, leanB)), 0.33 + rnd() * 0.06, 4, V3(0, 0.05, 0), 0.14);
    addTube(gb, trunk.pts, [0.098, 0.093, 0.088, 0.082, 0.076], 6, (i, t) => colAt(0, t), { vScale: 2.2, capEnd: 'cone' });
    const nPrim = 3;
    for (let k = 0; k < nPrim; k++) {
      const pi = k === 0 ? 2 : 3 + Math.min(1, k - 1);
      const p0 = trunk.pts[pi];
      const d0 = childDir(pathDir(trunk, pi), k * (TAU / nPrim) + (rnd() - 0.5) * 0.8 + (variant ? 0.7 : 0), 0.66 + rnd() * 0.3);
      const path = growPath(rnd, p0.clone().addScaledVector(d0, -0.02), d0, 0.30 + rnd() * 0.07, 4, V3(0, 0.045, 0), 0.13);
      addTube(gb, path.pts, [0.066, 0.061, 0.055, 0.047, 0.038], 6, (i, t) => colAt(1, t), { vScale: 2.4 });
      for (let s = 0; s < 2; s++) {
        const si = s === 0 ? 2 : 4;
        const sd = childDir(pathDir(path, si), rnd() * TAU, 0.46 + rnd() * 0.3);
        const p2 = growPath(rnd, path.pts[si].clone(), sd, 0.20 + rnd() * 0.05, 3, V3(0, 0.05, 0), 0.15);
        addTube(gb, p2.pts, [0.039, 0.035, 0.029, 0.022], 5, (i, t) => colAt(2, t), { vScale: 2.6 });
        for (let q = 0; q < 2; q++) {
          const qi = q === 0 ? 2 : 3;
          const qd = childDir(pathDir(p2, qi), rnd() * TAU, 0.42 + rnd() * 0.32);
          const p3 = growPath(rnd, p2.pts[qi].clone(), qd, 0.11 + rnd() * 0.045, 2, V3(0, 0.06, 0), 0.14);
          addTube(gb, p3.pts, [0.021, 0.016, 0.0105], 4, (i, t) => colAt(3, t), { vScale: 3.0, capEnd: 'cone' });
          // 第四级末梢小叉（更细、更浅色，增加枝尖密度）
          const ti = rnd() < 0.5 ? 1 : 2;
          const td = childDir(pathDir(p3, ti), rnd() * TAU, 0.38 + rnd() * 0.34);
          const p4 = growPath(rnd, p3.pts[ti].clone(), td, 0.075 + rnd() * 0.035, 2, V3(0, 0.055, 0), 0.14);
          addTube(gb, p4.pts, [0.0125, 0.009, 0.005], 3, (i, t) => colAt(4, t), { vScale: 3.4, capEnd: 'cone' });
        }
      }
    }
    // 归一化：最高点 = 1，底部保持 y=0
    let ymax = 0;
    for (let i = 1; i < gb.p.length; i += 3) ymax = Math.max(ymax, gb.p[i]);
    scaleGB(gb, 1 / ymax);
    return gb.geo();
  }

  // 通用顶点/索引收集器（法线由 computeVertexNormals + 焊接近似计算，用于盘状/半球壳体）
  function MB() { this.pos = []; this.uv = []; this.col = []; this.idx = []; }
  MB.prototype.v = function (x, y, z, u, v, c) { this.pos.push(x, y, z); this.uv.push(u, v); this.col.push(c[0], c[1], c[2]); return this.pos.length / 3 - 1; };
  MB.prototype.t = function (a, b, c) { this.idx.push(a, b, c); };
  MB.prototype.geo = function () {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.pos, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(this.uv, 2));
    g.setAttribute('color', new THREE.Float32BufferAttribute(this.col, 3));
    g.setAttribute('aSway', new THREE.Float32BufferAttribute(new Float32Array(this.pos.length / 3), 1));
    g.setIndex(this.idx);
    g.computeVertexNormals(); if (this.weld !== false) weldNormals(g);
    g.computeBoundingBox(); g.computeBoundingSphere();
    return g;
  };
  // 无接缝重环的管（供 MB 使用：j 取 0..sides-1，用取模闭合，法线连续）
  function mbTube(mb, pts, radii, sides, colFn, vScale) {
    const n = pts.length, T = [];
    for (let i = 0; i < n; i++) { const a = pts[Math.max(0, i - 1)], b = pts[Math.min(n - 1, i + 1)]; T.push(norm(V3(b.x - a.x, b.y - a.y, b.z - a.z))); }
    let R = Math.abs(T[0].z) > 0.9 ? V3(1, 0, 0) : V3(0, 0, 1);
    R.sub(T[0].clone().multiplyScalar(R.dot(T[0]))); norm(R);
    const base = mb.pos.length / 3, arc = [0];
    for (let i = 1; i < n; i++) arc.push(arc[i - 1] + pts[i].distanceTo(pts[i - 1]));
    for (let i = 0; i < n; i++) {
      const t = T[i]; R.sub(t.clone().multiplyScalar(R.dot(t))); norm(R);
      const B = cross(t, R), c = colFn(i, i / (n - 1)), rr = radii[Math.min(i, radii.length - 1)];
      for (let j = 0; j < sides; j++) {
        const a = (j / sides) * TAU, ca = Math.cos(a), sa = Math.sin(a);
        mb.v(pts[i].x + (R.x * ca + B.x * sa) * rr, pts[i].y + (R.y * ca + B.y * sa) * rr, pts[i].z + (R.z * ca + B.z * sa) * rr, j / sides, arc[i] * (vScale || 2), c);
      }
    }
    for (let i = 0; i < n - 1; i++) for (let j = 0; j < sides; j++) {
      const j2 = (j + 1) % sides, a = base + i * sides + j, b = base + i * sides + j2, c = a + sides, d = base + (i + 1) * sides + j2;
      mb.t(a, b, c); mb.t(b, d, c);
    }
  }
  // 珊瑚顶点色后处理：斑驳（中高频噪声明暗/冷暖起伏）+ 顶点 AO（根部压暗 + 朝下表面压暗；保持 aSway / 顶点数不变）
  function mottleCoral(g, seed) {
    const p = g.attributes.position, c = g.attributes.color, nn = g.attributes.normal, n = p.count;
    if (!c) return;
    for (let i = 0; i < n; i++) {
      const x = p.getX(i), y = p.getY(i), z = p.getZ(i);
      const n1 = GN.fbm(x * 5.2 + seed * 0.71 + 1.3, z * 5.2 + y * 4.1 - seed * 0.37, 2);
      const n2 = GN.noise(x * 21 + y * 13 + seed, z * 21 - y * 9 - seed * 0.5);
      const n3 = GN.noise(x * 7 - z * 9 + seed * 1.7, y * 15 + seed * 0.9);
      const n4 = GN.noise(x * 3.1 + seed * 0.43, z * 3.1 + y * 5.7 - seed * 0.19);
      // 顶点 AO：根部（y 自沙面起 0→0.30）压暗更深；朝下表面（法线 y<0）再压暗，模拟环境遮蔽
      const rootK = 0.54 + 0.46 * sstep(0.0, 0.30, y);
      const ny = nn ? nn.getY(i) : 0;
      const aoN = 0.84 + 0.16 * sstep(-0.60, 0.40, ny);
      // 斑驳加强：低频明暗 1±0.39(n1-0.5)、中频颗粒 ±0.21(n2-0.5)、冷暖漂移 ±0.20（1.04 补整体亮度）
      const k = 1.04 * rootK * aoN * (1 + 0.78 * (n1 - 0.5)) * (1 + 0.42 * (n2 - 0.5));
      const warm = (n3 - 0.5) * 0.22 + (n4 - 0.5) * 0.18;
      const r = c.getX(i) * k * (1 + warm);
      const gg = c.getY(i) * k * (1 + warm * 0.35);
      const b = c.getZ(i) * k * (1 - warm * 0.85);
      c.setXYZ(i, clamp01(r), clamp01(gg), clamp01(b));
    }
    c.needsUpdate = true;
  }

  // ---- 脑珊瑚（半球壳 + 低频沟壑位移，沟回更深；迷宫细纹由贴图/bump+法线呈现）
  function makeBrainGeo(variant, seed) {
    const W = variant === 0 ? 22 : 24, H = variant === 0 ? 11 : 12;
    const rnd = mulberry(seed), pal = variant === 0 ? CORAL_PAL.brainA : CORAL_PAL.brainB;
    const sx = 1.0, sz = 0.86 + rnd() * 0.08, sy = 0.60 + rnd() * 0.08, ph1 = rnd() * TAU;
    const mb = new MB(), meta = [];
    const dispAt = (u, v, a) => {
      const urn = u * TAU * 3, vrn = v * TAU * 2;
      const n1 = GN.fbm(u * 3.0 + seed * 0.7, v * 3.0 + seed * 0.3, 2);
      const w1 = Math.sin(urn * 2 + 1.5 * Math.sin(vrn + 1.6 * Math.sin(urn * 0.5 + 1.0)));
      const f = Math.sin(urn * 5 + 2.4 * w1 + 1.2 * Math.sin(vrn * 1.5 + 0.6 * Math.sin(urn * 2)));
      const grv = clamp01(Math.pow(1 - Math.abs(f), 2.3) * 1.4 - 0.2 * (1 - v));
      const f2 = Math.sin(urn * 9 + 2.0 * w1 + 1.4 * Math.sin(vrn * 2 + 0.5));
      const grv2 = clamp01(Math.pow(1 - Math.abs(f2), 3.0) * 1.3 - 0.25);
      const r = 1 + 0.11 * (n1 - 0.5) - 0.068 * grv - 0.018 * grv2 + 0.03 * Math.sin(a * 3 + ph1) * (1 - v) + 0.02 * Math.sin(a * 5 + ph1 * 2);
      return [r, clamp01(grv + 0.35 * grv2)];
    };
    const put = (u, v, a, phi) => {
      // phi 为自北极起算的极角：水平半径 = sin(phi)，高度 = cos(phi)
      const d = dispAt(u, v, a), r = d[0], sp = Math.sin(phi), cp = Math.cos(phi), ca = Math.cos(a), sa = Math.sin(a);
      mb.v(ca * sp * r * sx, cp * r * sy + 0.035, sa * sp * r * sz, u, v, [0, 0, 0]);
      meta.push([d[1], v, u]);
    };
    const dA = dispAt(0, 1, 0.3);
    mb.v(0, dA[0] * sy + 0.035, 0, 0, 1, [0, 0, 0]); meta.push([dA[1], 1, 0]);
    const rs = [];
    for (let k = 1; k <= H; k++) {
      const phi = (k / H) * Math.PI * 0.5, v = 1 - k / H;
      rs.push(mb.pos.length / 3);
      for (let j = 0; j <= W; j++) { const u = j / W; put(u, v, u * TAU, phi); }
    }
    const botC = mb.v(0, -0.025, 0, 0.5, 0, [0, 0, 0]); meta.push([0.3, 0, 0.5]);
    for (let j = 0; j < W; j++) mb.t(rs[0] + j, 0, rs[0] + j + 1);
    for (let k = 0; k < H - 1; k++) for (let j = 0; j < W; j++) {
      const a = rs[k] + j, b = a + 1, c = rs[k + 1] + j, d = c + 1;
      mb.t(a, b, c); mb.t(b, d, c);
    }
    const rl = rs[H - 1];
    // 底盖独立平环（不与侧壁共用顶点，深沟壑也不会让底盖法线翻转）
    const br = mb.pos.length / 3;
    for (let j = 0; j <= W; j++) {
      const u = j / W, a = u * TAU;
      mb.v(Math.cos(a) * 0.86 * sx, -0.025, Math.sin(a) * 0.86 * sz, u, 0, [0, 0, 0]);
      meta.push([0.3, 0, u]);
    }
    for (let j = 0; j < W; j++) {
      const j2 = (j + 1) % W;
      mb.t(rl + j, rl + j2, br + j); mb.t(rl + j2, br + j2, br + j);
      mb.t(br + j, br + j2, botC);
    }
    for (let i = 0; i < meta.length; i++) {
      const grv = meta[i][0], v = meta[i][1], u = meta[i][2];
      const c = mixC(pal.ridge, pal.groove, clamp01(grv * 0.92 + 0.06), [0, 0, 0]);
      const patch = GN.fbm(u * 5 + seed * 0.3, v * 4 + seed * 0.4, 2);
      const kBase = clamp01((0.34 - v) * 2.2) * 0.7 + clamp01((patch - 0.56) * 2.0) * 0.35;
      c[0] += (pal.base.r - c[0]) * kBase; c[1] += (pal.base.g - c[1]) * kBase; c[2] += (pal.base.b - c[2]) * kBase;
      const ao = (0.62 + 0.40 * sstep(0.0, 0.42, v) + 0.06 * sstep(0.8, 1.0, v)) * (0.92 + 0.16 * patch);
      mb.col[i * 3] = c[0] * ao; mb.col[i * 3 + 1] = c[1] * ao; mb.col[i * 3 + 2] = c[2] * ao;
    }
    return mb.geo();
  }

  // ---- 桌状珊瑚：波浪边层叠盘 + 短柄
  function addPlate(mb, cx, cy, cz, radius, thick, rings, sectors, rnd, pal, opt) {
    opt = opt || {};
    const ph1 = rnd() * TAU, ph2 = rnd() * TAU, ph3 = rnd() * TAU;
    const ridgeN = opt.ridges || 0, ridgeAmp = ridgeN ? thick * 0.85 : 0, domeH = opt.dome || 0.05 * radius;
    const rimR = (a) => radius * (1 + 0.17 * Math.sin(a * 3 + ph1) + 0.10 * Math.sin(a * 5 + ph2) + 0.055 * Math.sin(a * 9 + ph3) + 0.025 * Math.sin(a * 14 + ph2 * 1.7));
    const rimLift = (a) => radius * (0.125 * Math.sin(a * 2 + ph2) + 0.07 * Math.sin(a * 4 + ph1) + 0.025 * Math.sin(a * 7 + ph3));
    const ridgeV = (a, rf) => (ridgeN ? 0.5 + 0.5 * Math.cos(a * ridgeN + ph1 + rf * 1.2) : 0);
    const yTop = (rf, a) => cy + domeH * rf * rf + rimLift(a) * rf * rf * rf + ridgeAmp * ridgeV(a, rf) * Math.pow(rf, 1.3);
    const yBot = (rf, a) => yTop(rf, a) - thick * (1 - 0.86 * rf * rf);
    const colTop = (rf, a, dx, dz) => {
      const c = mixC(pal.dark, pal.mid, clamp01(0.18 + 0.58 * rf), [0, 0, 0]);
      const rg = ridgeV(a, rf), m = GN.noise(dx * 5.5 + ph1, dz * 5.5 + ph2);
      const k = 0.24 * rg + 0.62 * sstep(0.80, 1.0, rf);
      c[0] += (pal.rim.r - c[0]) * k; c[1] += (pal.rim.g - c[1]) * k; c[2] += (pal.rim.b - c[2]) * k;
      const s = 0.86 + 0.26 * m;
      return [c[0] * s, c[1] * s, c[2] * s];
    };
    const colBot = (rf, a, dx, dz) => {
      const rg = ridgeV(a, rf), m = GN.noise(dx * 6.5 + ph2, dz * 6.5 + ph3);
      const c = [pal.under.r * (0.55 + 0.42 * rf) * (0.86 + 0.2 * m), pal.under.g * (0.55 + 0.42 * rf) * (0.86 + 0.2 * m), pal.under.b * (0.55 + 0.42 * rf) * (0.86 + 0.2 * m)];
      const k = 0.3 * (1 - rg) * (1 - rf * 0.6);
      c[0] += (pal.mid.r * 0.6 - c[0]) * k; c[1] += (pal.mid.g * 0.6 - c[1]) * k; c[2] += (pal.mid.b * 0.6 - c[2]) * k;
      return c;
    };
    const uvOf = (dx, dz) => [0.5 + 0.5 * dx / radius, 0.5 + 0.5 * dz / radius];
    const topC = mb.v(cx, yTop(0, 0), cz, 0.5, 0.5, colTop(0.001, 0, 0, 0));
    const topR = [], botR = [];
    // 环上不复制接缝顶点（索引取模闭合）→ 法线连续；盘缘再用独立环做硬边
    for (let i = 1; i <= rings; i++) {
      const rf = i / rings; topR.push(mb.pos.length / 3);
      for (let j = 0; j < sectors; j++) {
        const a = (j / sectors) * TAU, R = rimR(a) * rf, dx = Math.cos(a) * R, dz = Math.sin(a) * R, uv = uvOf(dx, dz);
        mb.v(cx + dx, yTop(rf, a), cz + dz, uv[0], uv[1], colTop(rf, a, dx, dz));
      }
    }
    const botC = mb.v(cx, yBot(0, 0), cz, 0.5, 0.5, colBot(0.001, 0, 0, 0));
    for (let i = 1; i <= rings; i++) {
      const rf = i / rings; botR.push(mb.pos.length / 3);
      for (let j = 0; j < sectors; j++) {
        const a = (j / sectors) * TAU, R = rimR(a) * rf, dx = Math.cos(a) * R, dz = Math.sin(a) * R, uv = uvOf(dx, dz);
        mb.v(cx + dx, yBot(rf, a), cz + dz, uv[0], uv[1], colBot(rf, a, dx, dz));
      }
    }
    // 盘缘独立顶点环（顶缘 / 底缘），使盘缘得到水平外向的硬边法线
    const rimT = mb.pos.length / 3, rimB = rimT + sectors;
    for (let j = 0; j < sectors; j++) {
      const a = (j / sectors) * TAU, R = rimR(a), dx = Math.cos(a) * R, dz = Math.sin(a) * R, uv = uvOf(dx, dz);
      mb.v(cx + dx, yTop(1, a), cz + dz, uv[0], uv[1], colTop(1, a, dx, dz));
    }
    for (let j = 0; j < sectors; j++) {
      const a = (j / sectors) * TAU, R = rimR(a), dx = Math.cos(a) * R, dz = Math.sin(a) * R, uv = uvOf(dx, dz);
      mb.v(cx + dx, yBot(1, a), cz + dz, uv[0], uv[1], colBot(1, a, dx, dz));
    }
    const nx1 = (j) => (j + 1) % sectors;
    for (let j = 0; j < sectors; j++) {
      const j2 = nx1(j);
      mb.t(topC, topR[0] + j2, topR[0] + j);
      mb.t(botC, botR[0] + j, botR[0] + j2);
      mb.t(rimT + j, rimT + j2, rimB + j2); mb.t(rimT + j, rimB + j2, rimB + j);
    }
    for (let i = 0; i < rings - 1; i++) for (let j = 0; j < sectors; j++) {
      const j2 = nx1(j);
      const a = topR[i] + j, b = topR[i] + j2, c = topR[i + 1] + j, d = topR[i + 1] + j2;
      mb.t(a, b, c); mb.t(b, d, c);
      const e = botR[i] + j, f = botR[i] + j2, g = botR[i + 1] + j, h = botR[i + 1] + j2;
      mb.t(e, g, f); mb.t(f, g, h);
    }
  }
  function makeTableGeo(variant, seed) {
    const mb = new MB(), rnd = mulberry(seed), pal = variant === 0 ? CORAL_PAL.tableA : CORAL_PAL.tableB;
    mb.weld = false;
    const stemH = 0.28 + rnd() * 0.08, plateR = 0.78 + rnd() * 0.08;
    // 短柄
    const sp = [V3(0, 0, 0), V3((rnd() - 0.5) * 0.05, stemH * 0.5, (rnd() - 0.5) * 0.05), V3((rnd() - 0.5) * 0.08, stemH + 0.06, (rnd() - 0.5) * 0.08)];
    mbTube(mb, sp, [0.20, 0.15, 0.115], 9, (i, t) => mixC(pal.dark, pal.mid, 0.12 + 0.42 * t, [0, 0, 0]), 2.2);
    // 主盘
    const tiltX = (rnd() - 0.5) * 0.12, tiltZ = (rnd() - 0.5) * 0.12;
    addPlate(mb, 0.02, stemH, 0, plateR, 0.075, 3, 18, rnd, pal, { ridges: 14, dome: 0.05 * plateR });
    // 上层小盘
    addPlate(mb, (rnd() - 0.5) * 0.34, stemH + 0.105 + tiltX, (rnd() - 0.5) * 0.3, plateR * 0.56, 0.062, 2, 14, rnd, pal, { ridges: 10, dome: 0.06 * plateR });
    if (tiltZ > 0.03) addPlate(mb, -(rnd() * 0.3 + 0.1), stemH + 0.02, (rnd() - 0.5) * 0.42, plateR * 0.46, 0.055, 2, 12, rnd, pal, { ridges: 9, dome: 0.03 });
    return mb.geo();
  }

  // ---- 海扇（放射分叉细枝 + 横联小枝；平面略有起伏）
  function makeFanGeo(variant, seed) {
    const gb = new GB(), rnd = mulberry(seed), pal = variant === 0 ? CORAL_PAL.fanA : CORAL_PAL.fanB;
    const cdir = (ang, zj) => norm(V3(Math.sin(ang), Math.cos(ang), zj));
    const colAt = (depth, t) => {
      const a = mixC(pal.dark, pal.mid, clamp01(0.08 + 0.2 * depth + 0.3 * t), [0, 0, 0]);
      return mixC(a, pal.tip, clamp01(depth >= 3 ? 0.3 + 0.7 * t : 0.28 * t), a);
    };
    addDome(gb, 0, 0, 0, 0.075, 0.05, 7, 2, (nx, ny, nz, v) => mixC(pal.dark, pal.mid, 0.1 + 0.2 * v, [0, 0, 0]), null);
    const byDepth = [[], [], [], [], []];
    const branch = (p0, ang, len, depth, radIn, radOut) => {
      const segs = depth === 0 ? 3 : depth <= 2 ? 2 : 1, sides = depth <= 1 ? 5 : depth === 2 ? 4 : 3;
      const zj = (rnd() - 0.5) * 0.10, pts = [p0.clone()];
      let a = ang, p = p0.clone();
      for (let i = 0; i < segs; i++) {
        a += (rnd() - 0.5) * 0.2 - Math.sign(ang) * 0.035;
        p = p.clone().addScaledVector(cdir(a, zj + (rnd() - 0.5) * 0.06), len / segs); pts.push(p);
      }
      const radii = pts.map((_, i) => lerp(radIn, radOut, i / segs));
      addTube(gb, pts, radii, sides, (i, t) => colAt(depth, t), { vScale: 4.5, capEnd: depth === 4 ? 'cone' : undefined });
      const node = { pts, ang: a, kids: [], depth };
      byDepth[depth].push(node);
      if (depth < 4) {
        const spread = (variant ? 0.36 : 0.42) + rnd() * 0.16;
        for (let q = 0; q < 2; q++) node.kids.push(branch(pts[pts.length - 1], a + (q ? 1 : -1) * spread + (rnd() - 0.5) * 0.12, len * (0.74 + rnd() * 0.08), depth + 1, radOut, radOut * 0.72));
      }
      return node;
    };
    branch(V3(0, 0.03, 0), 0, 0.18, 0, 0.030, 0.025);
    // 横联小枝（同父两侧子枝之间）
    const ptAt = (node, frac) => {
      const pts = node.pts, f = clamp01(frac) * (pts.length - 1), i = Math.min(pts.length - 2, Math.floor(f));
      return pts[i].clone().lerp(pts[i + 1], f - i);
    };
    for (let d = 0; d <= 3; d++) for (let n = 0; n < byDepth[d].length; n++) {
      const node = byDepth[d][n];
      if (node.kids.length !== 2) continue;
      const a = ptAt(node.kids[0], 0.62), b = ptAt(node.kids[1], 0.58), dd = a.distanceTo(b);
      if (dd < 0.05) continue;
      const mid = a.clone().lerp(b, 0.5);
      mid.y -= Math.min(0.01 + rnd() * 0.01, dd * 0.16);
      addTube(gb, [a, mid, b], [0.0056, 0.005, 0.0056], 3, (i, t) => colAt(d + 1, 0.6), { vScale: 4 });
    }
    // 堂兄弟枝间横联（相邻父枝的子枝两两相连）→ 网格更密
    for (let d = 2; d <= 4; d++) {
      const arr = byDepth[d];
      for (let n = 1; n + 1 < arr.length; n += 2) {
        const a = ptAt(arr[n], 0.42 + rnd() * 0.12), b = ptAt(arr[n + 1], 0.40 + rnd() * 0.12), dd = a.distanceTo(b);
        if (dd < 0.045 || dd > 0.24) continue;
        const mid = a.clone().lerp(b, 0.5);
        mid.y -= Math.min(0.012 + rnd() * 0.01, dd * 0.18);
        addTube(gb, [a, mid, b], [0.0046, 0.004, 0.0046], 3, (i, t) => colAt(d, 0.55), { vScale: 4 });
      }
    }
    // 归一化：高 = 1，宽不超 1
    let ymax = 0, xmax = 0;
    for (let i = 0; i < gb.p.length; i += 3) { ymax = Math.max(ymax, gb.p[i + 1]); xmax = Math.max(xmax, Math.abs(gb.p[i])); }
    scaleGB(gb, 1 / Math.max(ymax, xmax));
    return gb.geo();
  }

  // ---- 管状海绵（一簇细长 swept 管：微曲外壁 + 外翻厚唇 + 暗内壁 + 腔底）
  function makeTubeClusterGeo(variant, seed) {
    const gb = new GB(), rnd = mulberry(seed), pal = variant === 0 ? CORAL_PAL.tubeA : CORAL_PAL.tubeB;
    // r8：8 棱直圆柱 → 13 棱、5 段弯曲路径（根细口阔、沿长微鼓、顶端外翻厚唇）
    const nT = variant === 0 ? 5 : 6, sides = 16;
    addDome(gb, 0, 0, 0, 0.27, 0.12, 14, 2, (nx, ny, nz, v) => mixC(pal.dark, pal.mid, 0.06 + 0.22 * v, [0, 0, 0]), null);
    for (let k = 0; k < nT; k++) {
      const ang = k * (TAU / nT) + (rnd() - 0.5) * 0.5 + (variant ? 0.4 : 0), r0 = 0.05 + rnd() * 0.05;
      const bx = Math.cos(ang) * r0, bz = Math.sin(ang) * r0, h = 0.46 + rnd() * 0.28 + (k === 0 ? 0.16 : 0);
      const leanA = ang + (rnd() - 0.5) * 0.8, lean = (0.16 + rnd() * 0.30) * h;
      const wobA = leanA + 1.2 + rnd() * 0.8, wob = (0.04 + rnd() * 0.06) * h;
      const rB = 0.045 + rnd() * 0.018, rT = rB * (1.32 + rnd() * 0.20);
      const NS = 5, pts = [], radii = [];
      for (let q = 0; q <= NS; q++) {
        const t = q / NS, bend = Math.pow(t, 1.6), wv = Math.sin(t * 3.4 + k * 1.7) * wob * t;
        pts.push(V3(bx + Math.cos(leanA) * lean * bend + Math.cos(wobA) * wv, 0.02 + h * t, bz + Math.sin(leanA) * lean * bend + Math.sin(wobA) * wv));
        radii.push(rB * (0.92 + 0.42 * Math.pow(t, 1.4)) * (1 + 0.08 * Math.sin(t * Math.PI + k)));
      }
      radii[NS] = rT;
      const colOut = (i, t) => mixC(pal.dark, pal.mid, clamp01(0.10 + 0.62 * t + 0.08 * Math.sin(i * 1.7 + k)), [0, 0, 0]);
      addTube(gb, pts, radii, sides, colOut, { vScale: 2.2, capStart: true });
      const e = pts[NS], pv = pts[NS - 1], tW = norm(e.clone().sub(pv));
      const rEnd = radii[NS];
      // 厚唇：外翻 → 顶缘
      const lipA = e.clone().addScaledVector(tW, -0.03), lipB = e.clone().addScaledVector(tW, 0.011), lipC = e.clone().addScaledVector(tW, 0.032);
      addTube(gb, [lipA, lipB, lipC], [rEnd, rEnd * 1.17, rEnd * 0.93], sides, (i, t) => mixC(pal.mid, pal.lip, 0.25 + 0.75 * t, [0, 0, 0]), { vScale: 3.2 });
      // 内壁（翻转，暗）+ 腔底
      const iA = lipC.clone().addScaledVector(tW, -0.004), iB = e.clone().addScaledVector(tW, -0.11), iC = e.clone().addScaledVector(tW, -0.28);
      addTube(gb, [iA, iB, iC], [rEnd * 0.88, rEnd * 0.72, rEnd * 0.42], sides, (i, t) => mixC(pal.inner2, pal.inner, t, [0, 0, 0]), { flip: true, vScale: 1.6, capEnd: 'cone' });
    }
    let ymax = 0;
    for (let i = 1; i < gb.p.length; i += 3) ymax = Math.max(ymax, gb.p[i]);
    scaleGB(gb, 1 / ymax);
    return gb.geo();
  }

  // ---- 海葵（柱状基座 + 口盘 + 两圈胖触手；基座固定、触手随高度摆动）
  function makeAnemoneGeo(variant, seed) {
    const gb = new GB(), rnd = mulberry(seed), pal = variant === 0 ? CORAL_PAL.anemoA : CORAL_PAL.anemoB;
    const S = 16, colH = 0.21 + rnd() * 0.04;
    const prof = [[0.285, 0.0], [0.34, 0.06 + rnd() * 0.02], [0.335, colH * 0.68], [0.295, colH]];
    const rs = [];
    for (let k = 0; k < prof.length; k++) {
      const rr = prof[k][0], yy = prof[k][1];
      const k0 = prof[Math.max(0, k - 1)], k1 = prof[Math.min(prof.length - 1, k + 1)];
      const slope = -(k1[0] - k0[0]) / Math.max(1e-4, k1[1] - k0[1]);
      rs.push(gb.nv);
      for (let j = 0; j <= S; j++) {
        const a = (j / S) * TAU, rib = 1 + 0.055 * Math.cos(a * 8 + seed * 0.3) + 0.03 * Math.sin(a * 3 + seed * 0.7);
        const R = rr * rib, ca = Math.cos(a), sa = Math.sin(a), l = Math.hypot(1, slope);
        const t = k / (prof.length - 1), c = mixC(pal.col0, pal.col1, clamp01(t * 0.9 + 0.12 * Math.cos(a * 8 + seed * 0.3)), [0, 0, 0]);
        gb.v(ca * R, yy, sa * R, ca / l, slope / l, sa / l, (j / S) * 2, t * 1.1, c[0], c[1], c[2], 0);
      }
    }
    // 环序为 (cos, sin) 逆时针（自 +Y 俯视）：底环→顶环的外向绕序为 (顶,顶,底)
    for (let k = 0; k < prof.length - 1; k++) for (let j = 0; j < S; j++) {
      const a = rs[k] + j, b = a + 1, c = rs[k + 1] + j, d = c + 1;
      gb.t(c, d, a); gb.t(d, b, a);
    }
    const bc = gb.v(0, -0.004, 0, 0, -1, 0, 0.5, 0, pal.col0.r * 0.5, pal.col0.g * 0.5, pal.col0.b * 0.5, 0);
    for (let j = 0; j < S; j++) gb.t(rs[0] + j, rs[0] + j + 1, bc);
    const topR = rs[prof.length - 1];
    const dc = gb.v(0, colH + 0.025, 0, 0, 1, 0, 0.5, 0.7, pal.disc.r * 0.8, pal.disc.g * 0.8, pal.disc.b * 0.8, 0);
    for (let j = 0; j < S; j++) gb.t(dc, topR + j + 1, topR + j);
    // r8：触手更多更细更短、自然弯 —— 内圈 9 根（近直立）+ 外圈 16 根（外展下垂卷曲）；5 段 5 棱
    const ringsDef = [
      { n: 9, rb: 0.085, tilt: 0.22, bend: 0.50, len: 0.27, sc: 0.72, sw: 0.8 },
      { n: 16, rb: 0.205, tilt: 0.64, bend: 0.92, len: 0.34, sc: 0.62, sw: 1.0 },
    ];
    for (let rd = 0; rd < ringsDef.length; rd++) {
      const R = ringsDef[rd];
      for (let k = 0; k < R.n; k++) {
        const a = (k / R.n) * TAU + rd * 0.5 + (rnd() - 0.5) * 0.34, ca = Math.cos(a), sa = Math.sin(a), tAx = -sa, tAz = ca;
        const p0 = V3(ca * R.rb, colH + 0.005, sa * R.rb);
        const len = R.len * (0.82 + rnd() * 0.34), tilt0 = R.tilt + (rnd() - 0.5) * 0.2, bend = R.bend * (0.75 + rnd() * 0.5), tw = (rnd() - 0.5) * 0.6;
        const segs = 4, pts = [p0.clone()];
        let p = p0.clone(), th = tilt0;
        for (let i = 0; i < segs; i++) {
          th += bend / segs;
          const d = norm(V3(ca * Math.sin(th) + tAx * tw * (i + 1) * 0.09, Math.cos(th), sa * Math.sin(th) + tAz * tw * (i + 1) * 0.09));
          p = p.clone().addScaledVector(d, len / segs); pts.push(p);
        }
        const r0 = 0.030 * R.sc * (0.85 + rnd() * 0.3), radii = [r0, r0 * 1.08, r0 * 0.95, r0 * 0.66, r0 * 0.28];
        const cA = mixC(pal.t0, pal.t1, rd ? 0.06 : 0.22, [0, 0, 0]), cB = mixC(pal.t0, pal.t1, 0.95, [0, 0, 0]);
        addTube(gb, pts, radii, 6, (i, t) => mixC(cA, cB, Math.pow(t, 1.3), [0, 0, 0]), {
          vScale: 1.6, capEnd: 'cone',
          sway: (i, t) => Math.pow(t, 1.6) * R.sw * (0.75 + 0.25 * R.sc),
        });
      }
    }
    return gb.geo();
  }

  // ---- 软珊瑚（variant 0：树状肉枝；variant 1：手指状簇；随高度摆动）
  function makeSoftGeo(variant, seed) {
    const gb = new GB(), rnd = mulberry(seed), pal = variant === 0 ? CORAL_PAL.softA : CORAL_PAL.softB;
    const colAt = (t, lift) => {
      const a = mixC(pal.dark, pal.mid, clamp01(0.1 + 0.7 * t + (lift || 0)), [0, 0, 0]);
      return mixC(a, pal.tip, clamp01(sstep(0.5, 1.0, t) * 0.85 + (lift || 0)), a);
    };
    const swayOf = (pts) => (i) => Math.pow(clamp01(pts[i].y / 0.95), 2.0);
    const domeCol = (nx, ny, nz, v) => mixC(pal.dark, pal.mid, 0.05 + 0.2 * v, [0, 0, 0]);
    if (variant === 0) {
      addDome(gb, 0, 0, 0, 0.17, 0.10, 8, 2, domeCol, null);
      const trunk = growPath(rnd, V3(0, 0.04, 0), norm(V3((rnd() - 0.5) * 0.25, 1, (rnd() - 0.5) * 0.25)), 0.24, 3, V3(0, 0.06, 0), 0.12);
      addTube(gb, trunk.pts, [0.088, 0.086, 0.08, 0.07], 6, (i, t) => colAt(t * 0.5, 0), { vScale: 2.2, sway: swayOf(trunk.pts) });
      const limbs = [];
      for (let k = 0; k < 3; k++) {
        const idx = k === 0 ? 2 : 3, p0 = trunk.pts[idx];
        const az = k === 2 ? 0 : k * 2.1 + rnd() * 0.8;
        const d0 = childDir(pathDir(trunk, idx), az, k === 2 ? 0.25 : 0.72 + rnd() * 0.18);
        const path = growPath(rnd, p0.clone(), d0, 0.30 + rnd() * 0.07, 3, V3(0, 0.07, 0), 0.12);
        addTube(gb, path.pts, [0.068, 0.064, 0.058, 0.048], 6, (i, t) => colAt(0.35 + 0.35 * t, 0), { vScale: 2.4, sway: swayOf(path.pts) });
        limbs.push(path);
      }
      for (let li = 0; li < limbs.length; li++) {
        const path = limbs[li];
        for (let q = 0; q < 2; q++) {
          const idx = q === 0 ? 2 : 3;
          const d0 = childDir(pathDir(path, idx), rnd() * TAU, 0.32 + rnd() * 0.26);
          const fp = growPath(rnd, path.pts[idx].clone(), d0, 0.16 + rnd() * 0.07, 2, V3(0, 0.08, 0), 0.12);
          addTube(gb, fp.pts, [0.05, 0.05, 0.043], 5, (i, t) => colAt(0.62 + 0.38 * t, 0.05 * t), { vScale: 2.8, capEnd: 'round', sway: swayOf(fp.pts) });
        }
      }
    } else {
      addDome(gb, 0, 0, 0, 0.24, 0.11, 10, 2, domeCol, null);
      const nF = 6;
      for (let k = 0; k < nF; k++) {
        const a = (k / nF) * TAU + (rnd() - 0.5) * 0.5, rb = 0.035 + rnd() * 0.07;
        const p0 = V3(Math.cos(a) * rb, 0.05, Math.sin(a) * rb);
        const d0 = childDir(V3(0, 1, 0), a, k === 0 ? 0.12 : 0.22 + rnd() * 0.42);
        const len = k === 0 ? 0.7 : 0.48 + rnd() * 0.2;
        const fp = growPath(rnd, p0, d0, len, 3, V3(0, 0.06, 0), 0.1);
        const r0 = 0.078 + rnd() * 0.016;
        addTube(gb, fp.pts, [r0, r0 * 1.1, r0 * 0.98, r0 * 0.8], 6, (i, t) => colAt(t, 0.08 * t), { vScale: 2.0, capEnd: 'round', sway: swayOf(fp.pts) });
      }
    }
    let ymax = 0;
    for (let i = 1; i < gb.p.length; i += 3) ymax = Math.max(ymax, gb.p[i]);
    scaleGB(gb, 1 / ymax);
    return gb.geo();
  }

  // ============================================================ 材质 / 摆动注入
  function nowMs() { return (typeof performance !== 'undefined' && performance.now) ? performance.now() : Date.now(); }

  // 顶点摆动（onBeforeCompile）：兼容 InstancedMesh（实例位置作为相位），摆幅由几何 aSway 控制（根部 0 → 尖端 1）
  function swayInject(mat, uTime, amp, key) {
    mat.onBeforeCompile = (sh) => {
      sh.uniforms.uTime = uTime;
      sh.vertexShader = sh.vertexShader
        .replace('#include <common>', '#include <common>\nuniform float uTime;\nattribute float aSway;')
        .replace('#include <begin_vertex>', [
          '#include <begin_vertex>',
          'float fPh = 0.0;',
          '#ifdef USE_INSTANCING',
          '  fPh = instanceMatrix[3].x * 0.73 + instanceMatrix[3].z * 0.91 + instanceMatrix[3].y * 0.37;',
          '#endif',
          'float fSw = aSway;',
          'float fW = uTime * 1.05 + fPh + transformed.y * 2.3;',
          'transformed.x += (sin(fW) * ' + amp.toFixed(4) + ' + sin(fW * 2.17 + 1.7) * ' + (amp * 0.3).toFixed(4) + ') * fSw;',
          'transformed.z += cos(fW * 0.83 + 0.6) * ' + (amp * 0.55).toFixed(4) + ' * fSw;',
          'transformed.y += sin(fW * 1.6 + 0.9) * ' + (amp * 0.12).toFixed(4) + ' * fSw;'
        ].join('\n'));
    };
    mat.customProgramCacheKey = () => 'flora_sway_' + key + '_' + amp.toFixed(3);
    return mat;
  }

  function makeMat(o) {
    const m = new THREE.MeshStandardMaterial({
      map: o.map || null, bumpMap: o.bump || null, bumpScale: o.bumpScale !== undefined ? o.bumpScale : 0.4,
      alphaMap: o.alpha || null, alphaTest: o.alpha ? 0.5 : 0, transparent: false,
      roughness: o.roughness, metalness: 0.0, vertexColors: true,
      side: o.doubleSide ? THREE.DoubleSide : THREE.FrontSide,
      envMapIntensity: o.envI !== undefined ? o.envI : 0.45,
    });
    if (o.normal) { m.normalMap = o.normal; const ns = o.normalScale !== undefined ? o.normalScale : 1; m.normalScale.set(ns, ns); }
    m.name = 'flora_' + o.name;
    m.userData.baseHex = 0; m.userData.baseEm = 0; m.userData.flora = o.name;
    return m;
  }

  let cached = null;

  // ============================================================ 构建（只跑一次）
  function build(opts) {
    const mobile = !!opts.mobile, renderer = opts.renderer || null;
    const t0 = nowMs(), part = {};
    const mark = (k) => { part[k] = Math.round((nowMs() - t0) * 10) / 10; };
    let maxAniso = 1;
    try { if (renderer && renderer.capabilities && renderer.capabilities.getMaxAnisotropy) maxAniso = Math.min(4, renderer.capabilities.getMaxAnisotropy() || 1); } catch (e) { maxAniso = 1; }
    const R = mobile ? 256 : 512, KS = mobile ? 128 : 256, C = mobile ? 128 : 512;
    const uTime = { value: 0 }, disposables = [];

    // ---- 贴图
    const rockDoc = buildRockTex(R, mulberry(101)); mark('rockTex');
    const kelpDoc = buildKelpTex(KS, KS * 2, mulberry(202)); mark('kelpTex');
    const csDoc = buildCoralTex('striate', C, mulberry(303));
    const cpDoc = buildCoralTex('pore', C, mulberry(404));
    const cmDoc = buildCoralTex('maze', C, mulberry(505)); mark('coralTex');

    const mkTex = (cv, srgb, rep, clamp) => {
      const t = new THREE.CanvasTexture(cv);
      t.wrapS = t.wrapT = clamp ? THREE.ClampToEdgeWrapping : THREE.RepeatWrapping;
      if (srgb) t.colorSpace = THREE.SRGBColorSpace;
      if (rep) t.repeat.set(rep[0], rep[1]);
      t.anisotropy = maxAniso; t.needsUpdate = true;
      disposables.push(t);
      return t;
    };
    const set = (doc, rep) => ({ map: mkTex(doc.map, true, rep), bump: mkTex(doc.bump, false, rep), normal: mkTex(doc.normal, false, rep) });

    // ---- 材质（metalness 0、无清漆；roughness 0.6~0.9；全部顶点色；珊瑚加法线贴图）
    const matRock = makeMat({ name: 'rock', map: mkTex(rockDoc.map, true), bump: mkTex(rockDoc.bump, false), bumpScale: 0.62, roughness: 0.85, envI: 0.38 });
    const matKelp = swayInject(makeMat({
      name: 'kelp', map: mkTex(kelpDoc.map, true, null, true), bump: mkTex(kelpDoc.bump, false, null, true),
      alpha: mkTex(kelpDoc.alpha, false, null, true), bumpScale: 0.6, roughness: 0.6, doubleSide: true, envI: 0.5,
    }), uTime, 0.095, 'kelp');
    const tBranch = set(csDoc, [1, 1]), tFan = set(csDoc, [1.6, 1.2]), tTable = set(cpDoc, [1.5, 1.5]);
    const tTube = set(cpDoc, [1.2, 1.2]), tAnem = set(cpDoc, [1.1, 1.2]), tSoft = set(cpDoc, [1.4, 1.4]), tBrain = set(cmDoc, [3, 2]);
    const mBranch = makeMat({ name: 'coral_branch', map: tBranch.map, bump: tBranch.bump, normal: tBranch.normal, normalScale: 0.95, bumpScale: 0.26, roughness: 0.78 });
    const mBrain = makeMat({ name: 'coral_brain', map: tBrain.map, bump: tBrain.bump, normal: tBrain.normal, normalScale: 1.1, bumpScale: 0.30, roughness: 0.82 });
    const mTable = makeMat({ name: 'coral_table', map: tTable.map, bump: tTable.bump, normal: tTable.normal, normalScale: 0.95, bumpScale: 0.26, roughness: 0.8 });
    const mFan = makeMat({ name: 'coral_fan', map: tFan.map, bump: tFan.bump, normal: tFan.normal, normalScale: 0.85, bumpScale: 0.22, roughness: 0.74 });
    const mTube = makeMat({ name: 'coral_tube', map: tTube.map, bump: tTube.bump, normal: tTube.normal, normalScale: 1.0, bumpScale: 0.28, roughness: 0.86 });
    const mAnemone = swayInject(makeMat({ name: 'coral_anemone', map: tAnem.map, bump: tAnem.bump, normal: tAnem.normal, normalScale: 0.85, bumpScale: 0.22, roughness: 0.72 }), uTime, 0.05, 'anemone');
    const mSoft = swayInject(makeMat({ name: 'coral_soft', map: tSoft.map, bump: tSoft.bump, normal: tSoft.normal, normalScale: 0.9, bumpScale: 0.24, roughness: 0.68 }), uTime, 0.045, 'soft');
    const mats = [matRock, matKelp, mBranch, mBrain, mTable, mFan, mTube, mAnemone, mSoft];
    for (let i = 0; i < mats.length; i++) disposables.push(mats[i]);
    mark('materials');

    // ---- 几何
    const geoRock = [
      makeRockGeo(11.3, 30, 19, mulberry(11)), makeRockGeo(27.9, 30, 21, mulberry(22)),
      makeRockGeo(4.7, 32, 21, mulberry(33)), makeRockGeo(63.1, 30, 23, mulberry(44)),
    ]; mark('geoRock');
    const geoKelp = [makeKelpGeo(0, 5.1), makeKelpGeo(1, 9.3), makeKelpGeo(2, 17.7)]; mark('geoKelp');
    const geoCoral = {
      branch: [makeBranchGeo(0, 3.1), makeBranchGeo(1, 8.7)],
      brain: [makeBrainGeo(0, 2.2), makeBrainGeo(1, 6.4)],
      table: [makeTableGeo(0, 1.9), makeTableGeo(1, 5.3)],
      fan: [makeFanGeo(0, 4.4), makeFanGeo(1, 7.6)],
      tube: [makeTubeClusterGeo(0, 2.8), makeTubeClusterGeo(1, 9.1)],
      anemone: [makeAnemoneGeo(0, 3.6), makeAnemoneGeo(1, 6.9)],
      soft: [makeSoftGeo(0, 1.4), makeSoftGeo(1, 8.2)],
    }; mark('geoCoral');
    // 顶点色斑驳 + 根部压暗（7 类珊瑚统一后处理，不增顶点、不动 aSway）
    let mSeed = 1.7;
    for (const k in geoCoral) for (let i = 0; i < geoCoral[k].length; i++) mottleCoral(geoCoral[k][i], mSeed += 3.3);
    for (let i = 0; i < geoRock.length; i++) disposables.push(geoRock[i]);
    for (let i = 0; i < geoKelp.length; i++) disposables.push(geoKelp[i]);
    for (const k in geoCoral) for (let i = 0; i < geoCoral[k].length; i++) disposables.push(geoCoral[k][i]);

    const msBuild = Math.round((nowMs() - t0) * 10) / 10;
    const F = {
      mat: { rock: matRock, kelp: matKelp, coral: { branch: mBranch, brain: mBrain, table: mTable, fan: mFan, tube: mTube, anemone: mAnemone, soft: mSoft } },
      geo: { rock: geoRock, kelp: geoKelp, coral: geoCoral },
      mobile: mobile, uTime: uTime, time: 0,
      setTime: function (t) { uTime.value = +t || 0; F.time = uTime.value; },
      dispose: function () { disposeF(F); },
      stats: null,
    };

    // ---- 三角面统计 + 自检
    let total = 0;
    const ck = { rock: [], kelp: [], coral: {} }, tris = {};
    const addStat = (name, g, bucket) => {
      const c = checkGeo(g); bucket.push(c); total += c.tris;
      (tris[name] = tris[name] || []).push(c.tris);
    };
    for (let i = 0; i < geoRock.length; i++) addStat('rock', geoRock[i], ck.rock);
    for (let i = 0; i < geoKelp.length; i++) addStat('kelp', geoKelp[i], ck.kelp);
    for (const k in geoCoral) { ck.coral[k] = []; for (let i = 0; i < geoCoral[k].length; i++) addStat('coral.' + k, geoCoral[k][i], ck.coral[k]); }
    F.stats = { ms: msBuild, msTotal: Math.round((nowMs() - t0) * 10) / 10, parts: part, tris: tris, totalTris: total, checks: ck };
    F._disposables = disposables;
    return F;
  }

  function summarizeChecks(F) {
    if (!F || !F.stats) return null;
    const ck = F.stats.checks, bad = [];
    const scan = (name, arr) => { for (let i = 0; i < arr.length; i++) { const c = arr[i]; if (c.nan || c.zeroN || c.nonUnit || c.degenerate || c.flipped || c.badUv || c.badCol) bad.push({ geo: name + '[' + i + ']', nan: c.nan, zeroN: c.zeroN, nonUnit: c.nonUnit, deg: c.degenerate, flipped: c.flipped, badUv: c.badUv, badCol: c.badCol }); } };
    scan('rock', ck.rock); scan('kelp', ck.kelp);
    for (const k in ck.coral) scan('coral.' + k, ck.coral[k]);
    return { ok: bad.length === 0, bad: bad, tris: F.stats.tris, totalTris: F.stats.totalTris, ms: F.stats.ms, msTotal: F.stats.msTotal, parts: F.stats.parts };
  }

  function disposeF(F) {
    if (!F) return;
    const list = F._disposables || [];
    for (let i = 0; i < list.length; i++) { try { list[i].dispose(); } catch (e) {} }
    F._disposables = [];
    if (cached === F) cached = null;
  }

  // ============================================================ 对外接口
  function init(opts) {
    if (cached) return cached;
    opts = opts || {};
    cached = build({ mobile: !!opts.mobile, renderer: opts.renderer || null });
    return cached;
  }

  window.DSF.Flora = {
    version: '1.0',
    init: init,
    check: summarizeChecks,
    stats: function () { return cached ? summarizeChecks(cached) : null; },
    get instance() { return cached; },
    _dbg: {
      rock: function (S, seed) { return buildRockTex(S || 512, mulberry(seed || 1)); },
      kelp: function (W, H, seed) { return buildKelpTex(W || 256, H || 512, mulberry(seed || 1)); },
      coral: function (kind, S, seed) { return buildCoralTex(kind || 'pore', S || 256, mulberry(seed || 1)); },
      branch: function (v, s) { return makeBranchGeo(v || 0, s || 3.1); },
      brain: function (v, s) { return makeBrainGeo(v || 0, s || 2.2); },
      table: function (v, s) { return makeTableGeo(v || 0, s || 1.9); },
      fan: function (v, s) { return makeFanGeo(v || 0, s || 4.4); },
      tube: function (v, s) { return makeTubeClusterGeo(v || 0, s || 2.8); },
      anemone: function (v, s) { return makeAnemoneGeo(v || 0, s || 3.6); },
      soft: function (v, s) { return makeSoftGeo(v || 0, s || 1.4); },
      checkGeo: checkGeo,
    },
  };
})();
