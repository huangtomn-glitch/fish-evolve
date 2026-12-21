/* wreck.js — 程序化 18 世纪木质帆船沉骸（DSF.buildWreck）
   零构建、非模块；依赖全局 THREE r160 与 window.DSF。
   接口：DSF.buildWreck({ mobile }) -> { group, solids:[{x,z,r,top}], update(t), tris }
   坐标（group 当地）：船头 +x，全长约 30.7（x∈[-15.2,15.5]），船体宽约 10（倒桅/破帆伸到 z≈+11.8），
   最低点 y≈-1.3，最高点（主桅断桩）y≈9.8。
   船体自带 24° 横倾并整体下沉 0.95：y=0 即沙面，龙骨中段约在 y=-0.95，低舷（+z 一侧）半埋在 y<0，
   所以 env 里把 group 直接放在海床面（y=海床高度）即得"斜倒在沙里、半埋"的效果（想埋更深再整体下沉即可）。
   solids 与 group 当地坐标一致（已按横倾/下沉换算）。 */
(function () {
  'use strict';
  window.DSF = window.DSF || {};
  const TAU = Math.PI * 2;
  const clamp = (v, a, b) => v < a ? a : (v > b ? b : v);
  const lerp = (a, b, t) => a + (b - a) * t;
  function smoothstep(e0, e1, x) { const t = clamp((x - e0) / (e1 - e0), 0, 1); return t * t * (3 - 2 * t); }
  let _seed = 20261218;
  function rnd() { _seed = (_seed * 1664525 + 1013904223) >>> 0; return _seed / 4294967296; }
  function rr(a, b) { return a + (b - a) * rnd(); }

  // ---------- 值噪声 / fbm ----------
  function h2(ix, iy) {
    let n = (ix * 374761393 + iy * 668265263) | 0;
    n = (n ^ (n >>> 13)) | 0; n = (n * 1274126177) | 0;
    return ((n ^ (n >>> 16)) >>> 0) / 4294967295;
  }
  function vn(x, y) {
    const ix = Math.floor(x), iy = Math.floor(y);
    let fx = x - ix, fy = y - iy;
    fx = fx * fx * (3 - 2 * fx); fy = fy * fy * (3 - 2 * fy);
    const a = h2(ix, iy), b = h2(ix + 1, iy), c = h2(ix, iy + 1), d = h2(ix + 1, iy + 1);
    return a + (b - a) * fx + (c - a) * fy + (a - b - c + d) * fx * fy;
  }
  function fbm(x, y, o) {
    let s = 0, a = 0.5, n = 0;
    for (let i = 0; i < o; i++) { s += a * vn(x, y); n += a; x = x * 2.03 + 7.1; y = y * 2.03 + 3.7; a *= 0.5; }
    return s / n;
  }

  // ---------- canvas 贴图（全程序化，无外部图片） ----------
  function cnv(w, h) { const c = document.createElement('canvas'); c.width = w; c.height = h; return c; }
  function toTex(c, srgb) {
    const t = new THREE.CanvasTexture(c);
    t.wrapS = t.wrapT = THREE.RepeatWrapping;
    t.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace;
    t.anisotropy = 4;
    return t;
  }

  // 木板贴图：rows 块板横向排布（v 方向），木纹沿 u 方向；含板缝/钉子/木节/裂纹/污渍/灰化/青苔
  function woodCanvas(o) {
    const S = o.size, c = cnv(S, S), x = c.getContext('2d');
    const b = cnv(S, S), bx = b.getContext('2d');
    const img = x.createImageData(S, S), d = img.data, bi = bx.createImageData(S, S), bd = bi.data;
    const rows = o.rows, ph = S / rows, base = o.base;
    const rowT = [];
    for (let r = 0; r < rows; r++) rowT.push({ t: 0.80 + 0.38 * rnd(), m: rnd(), rj: rnd() });
    for (let py = 0; py < S; py++) {
      const r = Math.min(rows - 1, Math.floor(py / ph)), rt = rowT[r], fy = (py - r * ph) / ph, v = py / S;
      for (let px = 0; px < S; px++) {
        const u = px / S;
        const gr = fbm(u * 2.4 + r * 11.3 + rt.rj * 7, fy * 22 + r * 3.7, 4);
        const gr2 = vn(u * 46 + r * 5.3, fy * 5.5 + r * 1.7);
        const blot = fbm(u * 4.5 + 3.1, v * 4.5 + r * 2.9, 3);
        const edge = Math.min(fy, 1 - fy);
        const seam = smoothstep(0.0, 0.035, edge);
        let tone = rt.t * (0.80 + 0.34 * gr + 0.14 * (gr2 - 0.5)) * (0.90 + 0.20 * blot);
        tone *= 0.38 + 0.62 * seam;
        let R = base[0] * tone, G = base[1] * tone, B = base[2] * tone;
        const wth = smoothstep(0.42, 0.75, fbm(u * 3.1 + 17.3, v * 3.1 + 5.2, 3)) * o.grey;
        R += (150 - R) * wth * 0.8; G += (146 - G) * wth * 0.8; B += (132 - B) * wth * 0.8;
        const ms = smoothstep(0.50, 0.74, fbm(u * 5.0 + r * 3.3, v * 5.0 + 9.2, 4) + (rt.m - 0.5) * 0.12) * o.moss;
        R += (52 - R) * ms; G += (74 - G) * ms; B += (36 - B) * ms;
        // 沿板缝（每块板下缘）的潮湿/青苔生长带
        const band = (1 - smoothstep(0.0, 0.15, fy)) * o.band;
        R += (46 - R) * band; G += (70 - G) * band; B += (38 - B) * band;
        const st = smoothstep(0.58, 0.86, fbm(u * 7.7 + 31.1, v * 7.7 + 1.3, 3)) * 0.5;
        R *= 1 - st * 0.55; G *= 1 - st * 0.55; B *= 1 - st * 0.48;
        const k = (py * S + px) * 4;
        d[k] = clamp(R, 0, 255); d[k + 1] = clamp(G, 0, 255); d[k + 2] = clamp(B, 0, 255); d[k + 3] = 255;
        const hgt = 128 + (gr - 0.5) * 80 + (gr2 - 0.5) * 34 - (1 - seam) * 96 + (blot - 0.5) * 22;
        const hb = clamp(hgt, 0, 255);
        bd[k] = hb; bd[k + 1] = hb; bd[k + 2] = hb; bd[k + 3] = 255;
      }
    }
    x.putImageData(img, 0, 0); bx.putImageData(bi, 0, 0);
    // 2D 叠加：对接缝、钉眼（锈迹）、木节、裂纹
    for (let r = 0; r < rows; r++) {
      const y0 = r * ph;
      for (let j = 0; j < 2; j++) {
        const jx = Math.round((r * 0.29 + j * 0.5 + rr(0.02, 0.16)) * S) % S;
        x.fillStyle = 'rgba(12,9,6,0.88)'; x.fillRect(jx - 1.5, y0, 3, ph);
        const g = x.createLinearGradient(jx - 16, 0, jx + 16, 0);
        g.addColorStop(0, 'rgba(8,6,4,0)'); g.addColorStop(0.5, 'rgba(8,6,4,0.36)'); g.addColorStop(1, 'rgba(8,6,4,0)');
        x.fillStyle = g; x.fillRect(jx - 16, y0, 32, ph);
        bx.fillStyle = 'rgba(20,20,20,0.9)'; bx.fillRect(jx - 2, y0, 4, ph);
        for (const sx of [-8, 8]) for (const fy of [0.24, 0.76]) {
          const nx = jx + sx, ny = y0 + ph * fy;
          const halo = x.createRadialGradient(nx, ny, 0, nx, ny, 9);
          halo.addColorStop(0, 'rgba(30,18,10,0.55)'); halo.addColorStop(1, 'rgba(30,18,10,0)');
          x.fillStyle = halo; x.beginPath(); x.arc(nx, ny, 9, 0, TAU); x.fill();
          x.fillStyle = 'rgba(22,16,12,0.95)'; x.beginPath(); x.arc(nx, ny, 2.4, 0, TAU); x.fill();
          x.fillStyle = 'rgba(150,130,105,0.5)'; x.beginPath(); x.arc(nx - 0.8, ny - 0.8, 0.9, 0, TAU); x.fill();
          const stg = x.createLinearGradient(0, ny, 0, ny + 26);
          stg.addColorStop(0, 'rgba(92,48,22,0.30)'); stg.addColorStop(1, 'rgba(92,48,22,0)');
          x.fillStyle = stg; x.fillRect(nx - 2, ny, 4, 26);
          bx.fillStyle = 'rgba(255,255,255,0.5)'; bx.beginPath(); bx.arc(nx, ny, 2.6, 0, TAU); bx.fill();
          bx.fillStyle = 'rgba(10,10,10,0.9)'; bx.beginPath(); bx.arc(nx, ny, 1.3, 0, TAU); bx.fill();
        }
      }
      if (rnd() < 0.85) {
        const kx = rr(0.1, 0.9) * S, ky = y0 + ph * rr(0.3, 0.7);
        for (let q = 0; q < 3; q++) {
          x.strokeStyle = 'rgba(18,12,8,' + (0.5 - q * 0.12) + ')'; x.lineWidth = 1.4;
          x.beginPath(); x.ellipse(kx, ky, 11 - q * 3.4, 5 - q * 1.5, 0, 0, TAU); x.stroke();
        }
        x.fillStyle = 'rgba(16,10,6,0.8)'; x.beginPath(); x.ellipse(kx, ky, 3.5, 1.8, 0, 0, TAU); x.fill();
        bx.fillStyle = 'rgba(70,70,70,0.5)'; bx.beginPath(); bx.ellipse(kx, ky, 9, 4, 0, 0, TAU); bx.fill();
      }
    }
    for (let i = 0; i < 22 * rows; i++) {
      const r = Math.floor(rnd() * rows), y0 = r * ph;
      let cx2 = rnd() * S, cy2 = y0 + rr(0.12, 0.88) * ph;
      const len = rr(18, 90), dark = rnd() < 0.65;
      const sx0 = cx2;
      x.strokeStyle = dark ? 'rgba(14,10,6,' + rr(0.25, 0.5) + ')' : 'rgba(150,128,100,' + rr(0.08, 0.18) + ')';
      x.lineWidth = rr(0.7, 1.6); x.beginPath(); x.moveTo(cx2, cy2);
      for (let q = 0; q < 4; q++) { cx2 += len / 4; cy2 += rr(-2.2, 2.2); x.lineTo(cx2, cy2); }
      x.stroke();
      if (dark) {
        bx.strokeStyle = 'rgba(40,40,40,0.5)'; bx.lineWidth = 1.2;
        bx.beginPath(); bx.moveTo(sx0, cy2); bx.lineTo(cx2, cy2); bx.stroke();
      }
    }
    return { c: c, b: b };
  }

  // 帆布贴图：污灰白底 + 拼缝/缩帆带/补丁 + 破洞（alpha=0）
  function sailCanvas() {
    const S = 512, c = cnv(S, S), x = c.getContext('2d');
    const b = cnv(S, S), bx = b.getContext('2d');
    const img = x.createImageData(S, S), d = img.data, bi = bx.createImageData(S, S), bd = bi.data;
    for (let py = 0; py < S; py++) for (let px = 0; px < S; px++) {
      const u = px / S, v = py / S;
      const n1 = fbm(u * 4 + 1.7, v * 4 + 6.1, 4), n2 = vn(u * 90, v * 8);
      let t = 0.84 + 0.34 * (n1 - 0.5) + 0.10 * (n2 - 0.5);
      const stain = smoothstep(0.52, 0.8, fbm(u * 3 + 21, v * 3 + 4, 3));
      let R = 200 * t, G = 191 * t, B = 168 * t;
      R *= 1 - stain * 0.32; G *= 1 - stain * 0.36; B *= 1 - stain * 0.44;
      const mg = smoothstep(0.60, 0.86, fbm(u * 6 + 7, v * 6 + 13, 3)) * 0.55;
      R += (112 - R) * mg * 0.7; G += (120 - G) * mg * 0.7; B += (88 - B) * mg * 0.7;
      const k = (py * S + px) * 4;
      d[k] = clamp(R, 0, 255); d[k + 1] = clamp(G, 0, 255); d[k + 2] = clamp(B, 0, 255); d[k + 3] = 255;
      const hb = clamp(128 + 55 * (fbm(u * 9 + 3, v * 9 + 7, 3) - 0.5) + 26 * Math.sin((u + v) * 46 + 5 * fbm(u * 4, v * 4, 2)), 0, 255);
      bd[k] = hb; bd[k + 1] = hb; bd[k + 2] = hb; bd[k + 3] = 255;
    }
    x.putImageData(img, 0, 0); bx.putImageData(bi, 0, 0);
    // 拼缝（竖）+ 锁边针脚
    for (let sx = 64; sx < S; sx += 64) {
      const g = x.createLinearGradient(sx - 6, 0, sx + 6, 0);
      g.addColorStop(0, 'rgba(80,72,56,0)'); g.addColorStop(0.5, 'rgba(70,62,46,0.45)'); g.addColorStop(1, 'rgba(80,72,56,0)');
      x.fillStyle = g; x.fillRect(sx - 6, 0, 12, S);
      for (let y = 0; y < S; y += 9) { x.fillStyle = 'rgba(64,56,42,0.5)'; x.fillRect(sx - 4, y, 8, 2.5); }
      bx.fillStyle = 'rgba(70,70,70,0.6)'; bx.fillRect(sx - 1, 0, 2, S);
    }
    // 缩帆带
    for (const ry of [S * 0.28, S * 0.62]) {
      x.fillStyle = 'rgba(96,86,66,0.22)'; x.fillRect(0, ry - 8, S, 16);
      for (let sx = 0; sx < S; sx += 12) { x.fillStyle = 'rgba(60,52,38,0.42)'; x.fillRect(sx, ry - 2, 3, 4); }
    }
    // 补丁 + 缝线
    for (let i = 0; i < 5; i++) {
      const px2 = rr(0, S - 90), py2 = rr(0, S - 80), w = rr(46, 88), h = rr(40, 72);
      x.fillStyle = 'rgba(' + Math.round(rr(140, 185)) + ',' + Math.round(rr(132, 172)) + ',' + Math.round(rr(108, 140)) + ',0.5)';
      x.fillRect(px2, py2, w, h);
      x.strokeStyle = 'rgba(52,44,32,0.6)'; x.lineWidth = 1.5; x.setLineDash([5, 4]);
      x.strokeRect(px2 + 3, py2 + 3, w - 6, h - 6); x.setLineDash([]);
      bx.fillStyle = 'rgba(175,175,175,0.3)'; bx.fillRect(px2, py2, w, h);
    }
    // 破洞（擦掉 alpha）
    x.globalCompositeOperation = 'destination-out';
    function hole(cx, cy, r) {
      x.beginPath();
      const n = 12;
      for (let i = 0; i <= n; i++) {
        const a = i / n * TAU, rad = r * (0.62 + 0.5 * vn(Math.cos(a) * 2.3 + cx, Math.sin(a) * 2.3 + cy));
        const X = cx + Math.cos(a) * rad * 1.25, Y = cy + Math.sin(a) * rad;
        if (i === 0) x.moveTo(X, Y); else x.lineTo(X, Y);
      }
      x.closePath(); x.fillStyle = 'rgba(0,0,0,1)'; x.fill();
    }
    hole(S * 0.30, S * 0.42, 46); hole(S * 0.72, S * 0.66, 34); hole(S * 0.55, S * 0.24, 20);
    for (let i = 0; i < 28; i++) hole(rnd() * S, rnd() * S, rr(3, 11));
    x.globalCompositeOperation = 'source-over';
    return { c: c, b: b };
  }

  // 金属：暗铁 + 锈斑 + 点蚀
  function metalCanvas() {
    const S = 256, c = cnv(S, S), x = c.getContext('2d'), b = cnv(S, S), bx = b.getContext('2d');
    const img = x.createImageData(S, S), d = img.data, bi = bx.createImageData(S, S), bd = bi.data;
    for (let py = 0; py < S; py++) for (let px = 0; px < S; px++) {
      const u = px / S, v = py / S;
      const n1 = fbm(u * 5 + 2.3, v * 5 + 8.1, 4), n2 = fbm(u * 13 + 9.7, v * 13 + 1.4, 3), sp = vn(u * 70, v * 70);
      const rust = smoothstep(0.46, 0.70, n1 + (n2 - 0.5) * 0.25);
      let R = 64 + 96 * rust + 26 * (n2 - 0.5) + (sp > 0.86 ? -30 : 0);
      let G = 58 + 26 * rust + 22 * (n2 - 0.5) + (sp > 0.86 ? -26 : 0);
      let B = 52 - 22 * rust + 20 * (n2 - 0.5) + (sp > 0.86 ? -22 : 0);
      // 锈斑偏橙
      R += rust * 28 * n2; G += rust * 6 * n2;
      const k = (py * S + px) * 4;
      d[k] = clamp(R, 0, 255); d[k + 1] = clamp(G, 0, 255); d[k + 2] = clamp(B, 0, 255); d[k + 3] = 255;
      const hb = clamp(128 + (n2 - 0.5) * 120 + (sp - 0.5) * 60 - rust * 26, 0, 255);
      bd[k] = hb; bd[k + 1] = hb; bd[k + 2] = hb; bd[k + 3] = 255;
    }
    x.putImageData(img, 0, 0); bx.putImageData(bi, 0, 0);
    return { c: c, b: b };
  }

  // 缆绳：斜向捻股纹
  function ropeCanvas() {
    const S = 128, c = cnv(S, S), x = c.getContext('2d'), b = cnv(S, S), bx = b.getContext('2d');
    const img = x.createImageData(S, S), d = img.data, bi = bx.createImageData(S, S), bd = bi.data;
    for (let py = 0; py < S; py++) for (let px = 0; px < S; px++) {
      const u = px / S, v = py / S;
      let t = u * 4 + v * 2 + 0.12 * Math.sin(v * TAU);
      t = t - Math.floor(t);
      const strand = Math.pow(Math.abs(Math.sin(t * Math.PI)), 0.6);
      const n = fbm(u * 18, v * 18, 3);
      const k2 = 0.62 + 0.5 * strand * (0.8 + 0.4 * n);
      const k = (py * S + px) * 4;
      d[k] = clamp(132 * k2, 0, 255); d[k + 1] = clamp(112 * k2, 0, 255); d[k + 2] = clamp(84 * k2, 0, 255); d[k + 3] = 255;
      const hb = clamp(40 + strand * 170, 0, 255);
      bd[k] = hb; bd[k + 1] = hb; bd[k + 2] = hb; bd[k + 3] = 255;
    }
    x.putImageData(img, 0, 0); bx.putImageData(bi, 0, 0);
    return { c: c, b: b };
  }

  // 藤壶/牡蛎壳：灰白带环肋与斑点
  function shellCanvas() {
    const S = 128, c = cnv(S, S), x = c.getContext('2d');
    const img = x.createImageData(S, S), d = img.data;
    for (let py = 0; py < S; py++) for (let px = 0; px < S; px++) {
      const u = px / S, v = py / S;
      const ring = 0.5 + 0.5 * Math.sin(v * 46 + 4 * fbm(u * 4, v * 4, 2));
      const n = fbm(u * 9 + 1.1, v * 9 + 2.2, 4);
      const t = 0.62 + 0.22 * ring + 0.3 * (n - 0.5);
      const k = (py * S + px) * 4;
      d[k] = clamp(186 * t, 0, 255); d[k + 1] = clamp(180 * t, 0, 255); d[k + 2] = clamp(158 * t, 0, 255); d[k + 3] = 255;
    }
    x.putImageData(img, 0, 0);
    return { c: c, b: null };
  }

  // 海藻/青苔：橄榄绿斑驳
  function algaeCanvas() {
    const S = 128, c = cnv(S, S), x = c.getContext('2d');
    const img = x.createImageData(S, S), d = img.data;
    for (let py = 0; py < S; py++) for (let px = 0; px < S; px++) {
      const u = px / S, v = py / S;
      const n = fbm(u * 6 + 4.1, v * 6 + 0.3, 4), n2 = fbm(u * 20 + 1.3, v * 20 + 6.4, 2), rib = 0.5 + 0.5 * Math.sin((u + 0.06 * Math.sin(v * 9)) * TAU * 5);
      const t = 0.75 + 0.45 * (n - 0.5) + 0.25 * (n2 - 0.5);
      const k = (py * S + px) * 4;
      d[k] = clamp((44 + 46 * rib * (0.5 + n)) * t, 0, 255);
      d[k + 1] = clamp((66 + 62 * rib * (0.5 + n)) * t, 0, 255);
      d[k + 2] = clamp((30 + 30 * rib) * t, 0, 255); d[k + 3] = 255;
    }
    x.putImageData(img, 0, 0);
    return { c: c, b: null };
  }

  let _TEX = null;
  function getTextures() {
    if (_TEX) return _TEX;
    const T = {};
    const hw = woodCanvas({ size: 512, rows: 4, base: [146, 114, 84], grey: 0.46, moss: 0.40, band: 0.55 });
    T.hull = { map: toTex(hw.c, true), bump: toTex(hw.b, false) };
    const dw = woodCanvas({ size: 512, rows: 5, base: [166, 142, 110], grey: 0.58, moss: 0.16, band: 0.25 });
    T.deck = { map: toTex(dw.c, true), bump: toTex(dw.b, false) };
    const rw = woodCanvas({ size: 256, rows: 3, base: [104, 80, 58], grey: 0.14, moss: 0.5, band: 0.6 });
    T.rib = { map: toTex(rw.c, true), bump: toTex(rw.b, false) };
    const sw = sailCanvas(); T.sail = { map: toTex(sw.c, true), bump: toTex(sw.b, false) };
    const mw = metalCanvas(); T.metal = { map: toTex(mw.c, true), bump: toTex(mw.b, false) };
    const rw2 = ropeCanvas(); T.rope = { map: toTex(rw2.c, true), bump: toTex(rw2.b, false) };
    T.shell = { map: toTex(shellCanvas().c, true), bump: null };
    T.algae = { map: toTex(algaeCanvas().c, true), bump: null };
    _TEX = T;
    return T;
  }

  // ---------- 几何袋：所有小几何按材质合并，最终每个材质 1 个 Mesh ----------
  function Bag() { this.p = []; this.n = []; this.u = []; }
  function P3(a) { return [a[0], a[1], a[2]]; }

  // 四边形（自动按参考朝向纠正绕序；可带逐顶点平滑法线）
  Bag.prototype.quad = function (a, b, c, d, n, uv, hint) {
    let hx, hy, hz;
    if (n) {
      hx = n[0][0] + n[1][0] + n[2][0] + n[3][0];
      hy = n[0][1] + n[1][1] + n[2][1] + n[3][1];
      hz = n[0][2] + n[1][2] + n[2][2] + n[3][2];
    } else { hx = hint[0]; hy = hint[1]; hz = hint[2]; }
    let ux = b[0] - a[0], uy = b[1] - a[1], uz = b[2] - a[2];
    let vx = c[0] - a[0], vy = c[1] - a[1], vz = c[2] - a[2];
    let fx = uy * vz - uz * vy, fy = uz * vx - ux * vz, fz = ux * vy - uy * vx;
    const ll = Math.sqrt(fx * fx + fy * fy + fz * fz);
    if (ll < 1e-10) return;
    let flip = (fx * hx + fy * hy + fz * hz) < 0;
    if (flip) {
      const t = b; b = d; d = t;
      if (n) { const tn = n[1]; n[1] = n[3]; n[3] = tn; }
      if (uv) { const tu = uv[1]; uv[1] = uv[3]; uv[3] = tu; }
    }
    const fnx = (flip ? -fx : fx) / ll, fny = (flip ? -fy : fy) / ll, fnz = (flip ? -fz : fz) / ll;
    const pa = [a, b, c, d], uva = uv || [[0, 0], [1, 0], [1, 1], [0, 1]];
    for (let t = 0; t < 2; t++) {
      const k0 = t === 0 ? 0 : 0, k1 = t === 0 ? 1 : 2, k2 = 2;
      const ks = t === 0 ? [0, 1, 2] : [0, 2, 3];
      for (let q = 0; q < 3; q++) {
        const k = ks[q], p = pa[k];
        this.p.push(p[0], p[1], p[2]);
        if (n) { const nn = n[k]; this.n.push(nn[0], nn[1], nn[2]); } else this.n.push(fnx, fny, fnz);
        this.u.push(uva[k][0], uva[k][1]);
      }
    }
  };

  // 三角（自带朝向参考）
  Bag.prototype.tri = function (a, b, c, hint, uv) {
    const ux = b[0] - a[0], uy = b[1] - a[1], uz = b[2] - a[2];
    const vx = c[0] - a[0], vy = c[1] - a[1], vz = c[2] - a[2];
    let fx = uy * vz - uz * vy, fy = uz * vx - ux * vz, fz = ux * vy - uy * vx;
    const ll = Math.sqrt(fx * fx + fy * fy + fz * fz);
    if (ll < 1e-10) return;
    if (fx * hint[0] + fy * hint[1] + fz * hint[2] < 0) { const t = b; b = c; c = t; if (uv) { const tu = uv[1]; uv[1] = uv[2]; uv[2] = tu; } fx = -fx; fy = -fy; fz = -fz; }
    const pa = [a, b, c], uva = uv || [[0, 0], [1, 0], [0.5, 1]];
    for (let k = 0; k < 3; k++) {
      this.p.push(pa[k][0], pa[k][1], pa[k][2]);
      this.n.push(fx / ll, fy / ll, fz / ll);
      this.u.push(uva[k][0], uva[k][1]);
    }
  };

  const _nm = new THREE.Matrix3(), _tp = new THREE.Vector3(), _tn = new THREE.Vector3();
  // 把 THREE 几何并入袋：m 变换矩阵（不传为单位阵），uvS/uvO 缩放与偏移
  Bag.prototype.geo = function (geom, m, uvS, uvO) {
    const g = geom.index ? geom.toNonIndexed() : geom;
    const pa = g.attributes.position.array, na = g.attributes.normal ? g.attributes.normal.array : null;
    const ua = g.attributes.uv ? g.attributes.uv.array : null;
    const cnt = pa.length / 3;
    const mm = m || _ID;
    _nm.getNormalMatrix(mm);
    const su = uvS ? uvS[0] : 1, sv = uvS ? uvS[1] : 1, ou = uvO ? uvO[0] : 0, ov = uvO ? uvO[1] : 0;
    for (let i = 0; i < cnt; i++) {
      _tp.set(pa[i * 3], pa[i * 3 + 1], pa[i * 3 + 2]).applyMatrix4(mm);
      this.p.push(_tp.x, _tp.y, _tp.z);
      if (na) {
        _tn.set(na[i * 3], na[i * 3 + 1], na[i * 3 + 2]).applyMatrix3(_nm);
        const l = _tn.length() || 1;
        this.n.push(_tn.x / l, _tn.y / l, _tn.z / l);
      } else this.n.push(0, 1, 0);
      if (ua) this.u.push(ua[i * 2] * su + ou, ua[i * 2 + 1] * sv + ov);
      else this.u.push(0, 0);
    }
    if (g !== geom) g.dispose();
    geom.dispose();
  };

  const _ID = new THREE.Matrix4();
  const _q = new THREE.Quaternion(), _e = new THREE.Euler(), _s3 = new THREE.Vector3(), _p3 = new THREE.Vector3(), _yUp = new THREE.Vector3(0, 1, 0);

  // 变换矩阵：位置 + 欧拉（YXZ：先滚转 rx，再俯仰 rz，再偏航 ry）+ 缩放
  function M(px, py, pz, rx, ry, rz, sx, sy, sz) {
    _e.set(rx || 0, ry || 0, rz || 0, 'YXZ');
    _q.setFromEuler(_e);
    _s3.set(sx === undefined ? 1 : sx, sy === undefined ? 1 : sy, sz === undefined ? 1 : sz);
    _p3.set(px, py, pz);
    return new THREE.Matrix4().compose(_p3, _q, _s3);
  }

  // 两点之间的方梁（截面 w×h）
  function beam(bag, p0, p1, w, h, uv, uoff, pre) {
    const dx = p1[0] - p0[0], dy = p1[1] - p0[1], dz = p1[2] - p0[2];
    const len = Math.hypot(dx, dy, dz) || 1e-4;
    const g = new THREE.BoxGeometry(len, h, w);
    const m = M((p0[0] + p1[0]) / 2, (p0[1] + p1[1]) / 2, (p0[2] + p1[2]) / 2, 0, Math.atan2(-dz, dx), Math.asin(clamp(dy / len, -1, 1)));
    if (pre) m.premultiply(pre);
    bag.geo(g, m, uv, uoff);
  }

  // 两点之间的圆柱/圆台
  function addCyl(bag, p0, p1, r0, r1, seg, uv, pre, closed, open) {
    const dx = p1[0] - p0[0], dy = p1[1] - p0[1], dz = p1[2] - p0[2];
    const len = Math.hypot(dx, dy, dz) || 1e-4;
    const g = new THREE.CylinderGeometry(r1, r0, len, Math.max(3, seg), 1, open === undefined ? !closed : open);
    const q = new THREE.Quaternion().setFromUnitVectors(_yUp, new THREE.Vector3(dx / len, dy / len, dz / len));
    const m = new THREE.Matrix4().compose(new THREE.Vector3((p0[0] + p1[0]) / 2, (p0[1] + p1[1]) / 2, (p0[2] + p1[2]) / 2), q, new THREE.Vector3(1, 1, 1));
    if (pre) m.premultiply(pre);
    bag.geo(g, m, uv);
  }

  // 开口尖锥（木刺 / 藤壶）
  function addSpike(bag, p, dir, len, w, seg, uv, pre) {
    const g = new THREE.ConeGeometry(w, len, seg || 4, 1, true);
    const d = new THREE.Vector3(dir[0], dir[1], dir[2]).normalize();
    const q = new THREE.Quaternion().setFromUnitVectors(_yUp, d);
    const m = new THREE.Matrix4().compose(new THREE.Vector3(p[0] + d.x * len / 2, p[1] + d.y * len / 2, p[2] + d.z * len / 2), q, new THREE.Vector3(1, 1, 1));
    if (pre) m.premultiply(pre);
    bag.geo(g, m, uv);
  }

  // 悬链线点列（局部坐标，重力向下）
  function catenary(p0, p1, sag, n, endDrop) {
    n = n || 9;
    const out = [];
    for (let i = 0; i <= n; i++) {
      const t = i / n, k = 4 * t * (1 - t);
      out.push([lerp(p0[0], p1[0], t), lerp(p0[1], p1[1], t) - sag * k - (endDrop || 0) * Math.pow(Math.abs(2 * t - 1), 3), lerp(p0[2], p1[2], t)]);
    }
    return out;
  }

  // 沿点列的细管（缆绳）
  function ropeTube(bag, pts, r, radial, tub, uvV) {
    if (!pts || pts.length < 2) return;
    const curve = new THREE.CatmullRomCurve3(pts.map(p => new THREE.Vector3(p[0], p[1], p[2])));
    const len = curve.getLength();
    const g = new THREE.TubeGeometry(curve, tub || Math.max(6, pts.length * 2), r, radial || 4, false);
    bag.geo(g, _ID, [len / 0.5, uvV || 1]);
  }

  // ---------- 船体曲面（直立船体空间；整体再绕 x 轴横倾 HEEL） ----------
  const X0 = -15.0, X1 = 13.7, HL = X1 - X0, BEAM = 5.0, NF = 11;
  // 横倾 24°（低舷 +z 沉入沙里）+ 整体下沉 SINK：y=0 为沙面，龙骨中段约在 y=-0.95
  const HEEL = 24 * Math.PI / 180, SINK = 0.95;
  const ROLL = new THREE.Matrix4().makeTranslation(0, -SINK, 0).multiply(new THREE.Matrix4().makeRotationX(HEEL));
  function xS(s) { return X0 + s * HL; }
  function sX(x) { return (x - X0) / HL; }
  function RW(x, y, z) { const v = new THREE.Vector3(x, y, z).applyMatrix4(ROLL); return [v.x, v.y, v.z]; }
  function halfBeam(s) {
    s = clamp(s, 0, 1);
    if (s < 0.30) return 3.5 + 1.5 * smoothstep(0, 0.30, s);
    if (s < 0.62) return BEAM;
    const f = (1 - s) / 0.38;
    return 0.10 + (BEAM - 0.10) * Math.pow(f, 0.68);
  }
  function sheerY(s) { s = clamp(s, 0, 1); return 4.15 + 2.65 * (1 - smoothstep(0, 0.34, s)) + 1.3 * smoothstep(0.68, 1.0, s); }
  function keelY(s) {
    s = clamp(s, 0, 1); let y = 0;
    if (s < 0.10) y += 1.35 * Math.pow(1 - s / 0.10, 2.2);
    if (s > 0.80) y += 5.3 * Math.pow((s - 0.80) / 0.20, 2.3);
    return y;
  }
  function hullPt(s, u, side) {
    s = clamp(s, 0.0004, 0.9996); u = clamp(u, 0, 1);
    const b = halfBeam(s), h = sheerY(s), k = keelY(s);
    const zz = b * Math.pow(1 - Math.pow(1 - u, 1.6), 0.82);
    const yy = k + (h - k) * Math.pow(u, 0.92);
    return [X0 + s * HL, yy, zz * side];
  }
  // 外法线：n = (0, -dz*side, dy*side)（du=(0,dy,dz)）
  function hullN(s, u, side) {
    const e = 0.004;
    const a = hullPt(s, clamp(u + e, 0, 1), side), b = hullPt(s, clamp(u - e, 0, 1), side);
    const dy = a[1] - b[1], dz = a[2] - b[2];
    let ny = -dz * side, nz = dy * side;
    const l = Math.hypot(ny, nz);
    if (l < 1e-8) return [0, 0, side];
    return [0, ny / l, nz / l];
  }
  function hullT(s, u, side) {
    const e = 0.006;
    const a = hullPt(s, clamp(u - e, 0, 1), side), b = hullPt(s, clamp(u + e, 0, 1), side);
    const dx = b[0] - a[0], dy = b[1] - a[1], dz = b[2] - a[2], l = Math.hypot(dx, dy, dz) || 1;
    return [dx / l, dy / l, dz / l];
  }
  // 站位 s 处、高度 y 的船壳半宽
  function hullZAtY(s, y) {
    const h = sheerY(s), k = keelY(s);
    if (y <= k) return 0;
    const u = Math.pow(clamp((y - k) / Math.max(0.05, h - k), 0, 1), 1 / 0.92);
    return halfBeam(s) * Math.pow(1 - Math.pow(1 - u, 1.6), 0.82);
  }

  // 船壳缺板/破洞/炮门判定：side, 板条号 k, x
  function plankHole(side, k, x) {
    if (side < 0) {   // 高舷（-z）是展示面：大破口 + 炮门 + 船尾缺板
      if (k >= 2 && k <= 5) { const lim = -2.6 + (5 - k) * 0.42 + (k - 2) * 0.22; if (x > -6.7 && x < lim) return true; }
      if (k >= 2 && k <= 4 && x > 5.4 && x < 8.2 - (k - 2) * 0.6) return true;
      if (k >= 6 && k <= 8 && x > -11.6 && x < -8.4) return true;
      if (k >= 7 && k <= 8 && (Math.abs(x + 4.4) < 0.48 || Math.abs(x - 0.6) < 0.48 || Math.abs(x - 5.2) < 0.48)) return true;
      if (k >= 0 && k <= 1 && x > 9.4 && x < 11.4) return true;
    } else {          // 低舷（+z）大半埋进沙里，只在上部留几处缺板
      if (k >= 8 && k <= 9 && x > -7.2 && x < -4.2) return true;
      if (k >= 9 && k <= 10 && x > 2.4 && x < 5.0) return true;
      if (k >= 7 && k <= 8 && Math.abs(x - 6.4) < 0.48) return true;
      if (k >= 9 && k <= 10 && x > -12.4 && x < -10.6) return true;
    }
    return false;
  }

  // 一条船壳板：外表面（平滑法线）+ 两条厚度边 + 端面
  function addHullPlank(bag, side, s0, s1, u0, u1, thick, v0, v1, uOff) {
    const segs = Math.max(1, Math.round((s1 - s0) * HL / 1.05));
    const U = (s, u, off) => {
      const uu = clamp(u, 0.0005, 0.9995);
      const p = hullPt(s, uu, side), n = hullN(s, uu, side);
      const o = off === undefined ? thick : off;
      return [p[0] + n[0] * o, p[1] + n[1] * o, p[2] + n[2] * o];
    };
    for (let i = 0; i < segs; i++) {
      const sa = lerp(s0, s1, i / segs), sb = lerp(s0, s1, (i + 1) / segs);
      const ua = uOff + (sa - s0) * HL / 4.4, ub = uOff + (sb - s0) * HL / 4.4;
      const na = hullN(sa, clamp(u0, 0.0005, 0.9995), side), nb = hullN(sb, clamp(u0, 0.0005, 0.9995), side);
      const nc = hullN(sb, clamp(u1, 0.0005, 0.9995), side), nd = hullN(sa, clamp(u1, 0.0005, 0.9995), side);
      bag.quad(U(sa, u0), U(sb, u0), U(sb, u1), U(sa, u1), [na, nb, nc, nd],
        [[ua, v1], [ub, v1], [ub, v0], [ua, v0]]);
      // 两长边（厚度面）
      const duA = hullT(sa, u0, side), duB = hullT(sb, u1, side);
      bag.quad(U(sa, u0), U(sb, u0), U(sb, u0, 0.006), U(sa, u0, 0.006), null,
        [[ua, v0 + 0.02], [ub, v0 + 0.02], [ub, v0], [ua, v0]], [-duA[0], -duA[1], -duA[2]]);
      bag.quad(U(sa, u1), U(sb, u1), U(sb, u1, 0.006), U(sa, u1, 0.006), null,
        [[ua, v1 - 0.02], [ub, v1 - 0.02], [ub, v1], [ua, v1]], duB);
    }
    // 端面
    bag.quad(U(s0, u0), U(s0, u1), U(s0, u1, 0.006), U(s0, u0, 0.006), null,
      [[v0, 0], [v1, 0], [v1, 0.05], [v0, 0.05]], [-1, 0, 0]);
    bag.quad(U(s1, u0), U(s1, u1), U(s1, u1, 0.006), U(s1, u0, 0.006), null,
      [[v0, 0], [v1, 0], [v1, 0.05], [v0, 0.05]], [1, 0, 0]);
  }

  function buildHullPlanks(B, O) {
    const gap = 0.007, thick = 0.055;
    for (const side of [1, -1]) {
      for (let k = 0; k < NF; k++) {
        const u0 = k / NF + gap, u1 = (k + 1) / NF - gap;
        let x = -14.93;
        while (x < 13.38) {
          let xe = Math.min(13.5, x + rr(2.8, 5.0));
          if (plankHole(side, k, (x + xe) / 2)) { x = xe + rr(0.02, 0.12); continue; }
          for (let q = 1; q <= 10; q++) {
            const xx = x + (xe - x) * q / 10;
            if (plankHole(side, k, xx)) { xe = x + (xe - x) * (q - 1) / 10; break; }
          }
          if (xe - x < 0.8) { x = xe + rr(0.05, 0.2); continue; }
          const ragA = plankHole(side, k, x - 0.2), ragB = plankHole(side, k, xe + 0.2);
          const v0 = (k % 4) / 4, v1 = v0 + 0.25;
          addHullPlank(B.hull, side, sX(x), sX(xe), u0, u1, thick, v0, v1, rnd() * 9);
          // 断口木刺
          if (ragB && rnd() < 0.85) {
            const s = sX(xe) - 0.006, u = rr(u0, u1), p = hullPt(s, u, side), n = hullN(s, u, side);
            addSpike(B.hull, [p[0] + n[0] * 0.03, p[1] + n[1] * 0.03, p[2] + n[2] * 0.03],
              [1, rr(-0.5, 0.15), n[2] * 0.35 * side], rr(0.22, 0.55), rr(0.035, 0.07), 4, [0.2, 0.06], ROLL);
          }
          if (ragA && rnd() < 0.6) {
            const s = sX(x) + 0.006, u = rr(u0, u1), p = hullPt(s, u, side), n = hullN(s, u, side);
            addSpike(B.hull, [p[0] + n[0] * 0.03, p[1] + n[1] * 0.03, p[2] + n[2] * 0.03],
              [-1, rr(-0.5, 0.15), n[2] * 0.35 * side], rr(0.2, 0.45), rr(0.035, 0.065), 4, [0.2, 0.06], ROLL);
          }
          x = xe + (ragB ? 0.05 : 0.035);
        }
      }
    }
  }

  function buildKeelStem(B) {
    beam(B.rib, [X0 + 0.06, -0.15, 0], [xS(0.79), -0.15, 0], 0.36, 0.36, [6.2, 0.33], [0.2, 0], ROLL);
    let prev = [xS(0.785), keelY(0.785) - 0.05, 0];
    for (let i = 1; i <= 5; i++) {
      const s = lerp(0.785, 0.993, i / 5);
      const cur = [xS(s), keelY(s) - 0.02, 0];
      beam(B.rib, prev, cur, 0.38, 0.46, [1.0, 0.33], [i * 0.4, 0], ROLL);
      prev = cur;
    }
    beam(B.rib, [X0 + 0.08, 0.02, 0], [X0 + 0.08, 1.55, 0], 0.42, 0.44, [1.2, 0.33], [0.6, 0], ROLL);
  }

  // 一根肋材（船壳内侧），v 方向跨一根贴图板条
  function addRib(bag, side, s, uEnd, w, th, v0, v1, uOff, segs) {
    const dw = w / HL;
    const IN = (ss, u, off) => {
      const uu = clamp(u, 0.0006, 0.9994);
      const p = hullPt(ss, uu, side), n = hullN(ss, uu, side);
      const o = 0.06 + off;
      return [p[0] - n[0] * o, p[1] - n[1] * o, p[2] - n[2] * o, n];
    };
    const NEG = (q) => [-q[3][0], -q[3][1], -q[3][2]];
    for (let i = 0; i < segs; i++) {
      const ua = lerp(0.004, uEnd, i / segs), ub = lerp(0.004, uEnd, (i + 1) / segs);
      const A = IN(s - dw, ua, th), B = IN(s - dw, ub, th), C = IN(s + dw, ub, th), D = IN(s + dw, ua, th);
      const uaU = uOff + ua * 3.2, ubU = uOff + ub * 3.2;
      // 内侧面（朝船内）
      bag.quad(P3(A), P3(B), P3(C), P3(D), [NEG(A), NEG(B), NEG(C), NEG(D)], [[uaU, v1], [ubU, v1], [ubU, v0], [uaU, v0]]);
      // 两侧面
      const A0 = IN(s - dw, ua, 0), B0 = IN(s - dw, ub, 0);
      bag.quad(P3(A0), P3(B0), P3(B), P3(A), null, [[uaU, v1], [ubU, v1], [ubU, v1 + 0.06], [uaU, v1 + 0.06]], [-1, 0, 0]);
      const C0 = IN(s + dw, ub, 0), D0 = IN(s + dw, ua, 0);
      bag.quad(P3(C0), P3(D0), P3(D), P3(C), null, [[ubU, v1], [uaU, v1], [uaU, v1 + 0.06], [ubU, v1 + 0.06]], [1, 0, 0]);
    }
    if (uEnd < 0.995) {
      const a = IN(s - dw, uEnd, 0), b = IN(s + dw, uEnd, 0), c = IN(s + dw, uEnd, th), d = IN(s - dw, uEnd, th);
      const tn = hullT(s, uEnd, side);
      bag.quad(P3(a), P3(b), P3(c), P3(d), null, [[v1, 0], [v0, 0], [v0, 0.06], [v1, 0.06]], tn);
      // 断口木刺（朝舷外上方）
      if (uEnd > 0.25) {
        const pm = IN(s, uEnd, th * 0.5);
        addSpike(bag, [pm[0], pm[1], pm[2]], [-pm[3][0] + rr(-0.3, 0.3), 1, -pm[3][2]], rr(0.2, 0.45), rr(0.04, 0.07), 4, [0.25, 0.25], ROLL);
      }
    }
  }

  // 船壳内衬（深色，封住板缝并在破洞外露出船内壁）
  function addLiner(B, side, O) {
    const NU = NF, NS = O.mobile ? 18 : 34, off = 0.05;
    for (let j = 0; j < NU; j++) {
      const u0 = j / NU, u1 = (j + 1) / NU;
      for (let i = 0; i < NS; i++) {
        const s0 = lerp(0.006, 0.988, i / NS), s1 = lerp(0.006, 0.988, (i + 1) / NS);
        const xm = xS((s0 + s1) / 2);
        if (plankHole(side, j, xm)) continue;
        const Q = [];
        for (const su of [[s0, u0], [s1, u0], [s1, u1], [s0, u1]]) {
          const p = hullPt(su[0], su[1], side), n = hullN(su[0], su[1], side);
          Q.push([p[0] - n[0] * off, p[1] - n[1] * off, p[2] - n[2] * off, [-n[0], -n[1], -n[2]]]);
        }
        const su0 = xS(s0) / 3.0 + (j % 3) * 0.41, su1 = xS(s1) / 3.0 + (j % 3) * 0.41;
        const va = (j % 3) / 3, vb = va + 1 / 3;
        bagQuadLiner(B.rib, Q, [su0, su1, su1, su0], [va, va, vb, vb]);
      }
    }
  }
  function bagQuadLiner(bag, Q, us, vs) {
    bag.quad(P3(Q[0]), P3(Q[1]), P3(Q[2]), P3(Q[3]), [Q[0][3], Q[1][3], Q[2][3], Q[3][3]],
      [[us[0], vs[0]], [us[1], vs[1]], [us[2], vs[2]], [us[3], vs[3]]]);
  }

  function buildRibs(B, O) {
    const step = 1.72, w = 0.27, th = 0.22, segs = O.mobile ? 6 : 11;
    let idx = 0;
    for (let x = -14.1; x <= 13.2; x += step, idx++) {
      const s = sX(x);
      for (const side of [1, -1]) {
        let uEnd = 1.0;
        // 船尾断掉几根
        if (x < -10.2 && rnd() < 0.45) uEnd = rr(0.32, 0.62);
        // 随机缺 2 根
        if ((idx === 6 || idx === 13) && side > 0) continue;
        if (x > 12.4) uEnd = 0.82;
        const v0 = (idx % 3) / 3, v1 = v0 + 1 / 3;
        addRib(B.rib, side, s, uEnd, w, th, v0, v1, rnd() * 4, segs);
        // 断肋上残留的碎片
      }
    }
    addLiner(B, 1, O);
    addLiner(B, -1, O);
  }

  // 甲板：在 [xa,xb]×[-z,z] 内按船壳宽度裁板的横向木板
  function deckXRange(y, zAbs, xa, xb) {
    let first = null, last = null;
    const N = 72;
    for (let i = 0; i <= N; i++) {
      const x = lerp(xa, xb, i / N);
      if (hullZAtY(sX(x), y) - 0.10 > zAbs) { if (first === null) first = x; last = x; }
    }
    return first === null ? null : [first, last];
  }

  function addDeckPlanks(B, O, y, xa, xb, holes, th) {
    const pw = 0.42, gap = 0.028, rowN = 5;
    let lane = 0;
    for (let z = -5.35 + pw / 2; z <= 5.35 - pw / 2; z += pw + gap, lane++) {
      const rg = deckXRange(y, Math.abs(z), xa, xb);
      if (!rg || rg[1] - rg[0] < 0.5) continue;
      const v0 = (lane % rowN) / rowN;
      let x = rg[0] + 0.03;
      let dropped = false;
      while (x < rg[1] - 0.25) {
        let xe = Math.min(rg[1], x + rr(3.0, 5.2));
        let skip = false, cut = null;
        for (const h of holes) {
          if (z + pw / 2 > h.z0 && z - pw / 2 < h.z1 && xe > h.x0 && x < h.x1) {
            if (x < h.x0 - 0.2) cut = h.x0 - rr(0.03, 0.14);
            else if (x >= h.x0 - 0.2 && x < h.x1) { x = h.x1 + rr(0.02, 0.12); skip = true; }
          }
        }
        if (skip) continue;
        if (cut !== null) { if (cut - x > 0.35) xe = cut; else { x = xe + 0.04; continue; } }
        if (xe - x < 0.35) { x = xe + 0.04; continue; }
        const len = xe - x;
        const g = new THREE.BoxGeometry(len, th, pw - 0.014);
        B.deck.geo(g, ROLL.clone().multiply(M((x + xe) / 2, y - th / 2 - rr(0, 0.012), z, 0, 0, rr(-0.004, 0.004))), [len / 4.4, 0.2], [rnd() * 5, v0]);
        x = xe + 0.04;
      }
      // 洞口边塌落/斜插的断板
      if (!dropped && holes.length && rnd() < (O.mobile ? 0.12 : 0.22)) {
        for (const h of holes) {
          if (z > h.z0 - 0.6 && z < h.z1 + 0.6 && h.x1 - h.x0 > 1.4) {
            const bx = rr(h.x0 + 0.3, h.x1 - 0.3), ln = rr(1.5, 2.4), ang = rr(-0.6, 0.6);
            const p0 = [bx, y - 0.02, z];
            const p1 = [bx + Math.cos(ang) * ln * 0.45, y - rr(0.7, 1.5), z + Math.sin(ang) * ln];
            beam(B.deck, p0, p1, pw - 0.04, th, [ln / 4.4, 0.2], [rnd() * 5, v0], ROLL);
            dropped = true;
            break;
          }
        }
      }
    }
  }

  // 甲板下横梁（深色肋木袋）
  function addDeckBeams(B, y, xa, xb, xs) {
    for (const x of xs) {
      const s = sX(x), w = hullZAtY(s, y) - 0.12;
      if (w < 0.5) continue;
      beam(B.rib, [x, y - 0.2, -w], [x, y - 0.2, w], 0.24, 0.28, [w / 1.6, 0.3], [rnd(), 0], ROLL);
    }
  }

  // 甲板高低落差处的舱壁（横板）
  function addStepWall(B, x, y0, y1, rows) {
    const s = sX(x), bh = (y1 - y0) / rows;
    for (let i = 0; i < rows; i++) {
      const yc = y0 + bh * (i + 0.5);
      const w = hullZAtY(s, Math.min(y1 - 0.02, yc)) - 0.06;
      if (w < 0.3) continue;
      const g = new THREE.BoxGeometry(0.12, bh - 0.025, w * 2);
      B.hull.geo(g, ROLL.clone().multiply(M(x, yc, 0)), [w * 2 / 4.4, 0.25], [rnd() * 3, (i % 4) / 4]);
    }
  }

  function buildDecks(B, O) {
    // 主甲板
    const yD = 3.35, th = 0.1;
    addDeckPlanks(B, O, yD, -8.98, 8.40, [{ x0: -3.4, x1: -0.9, z0: -1.7, z1: 0.5 }, { x0: 2.3, x1: 3.7, z0: 1.0, z1: 2.5 }], th);
    addDeckBeams(B, yD, -8.9, 8.3, [-8.3, -6.5, -4.7, -2.9, -1.1, 0.7, 2.5, 4.3, 6.1, 7.9]);
    // 部分下层甲板（破口/甲板破洞看进去有层次）
    for (let zi = -5; zi <= 5; zi++) {
      const z = zi * 0.46 + 0.1;
      const rg = deckXRange(1.55, Math.abs(z), -7.5, 8.0);
      if (!rg || rg[1] - rg[0] < 2.0) continue;
      let x = rg[0];
      while (x < rg[1] - 0.6) {
        const xe = Math.min(rg[1], x + rr(2.6, 4.2));
        if (fbm(x * 0.31 + 3.3, z * 0.7 + 1.1, 2) > 0.36) {
          const len = xe - x;
          B.rib.geo(new THREE.BoxGeometry(len, 0.09, 0.42), ROLL.clone().multiply(M((x + xe) / 2, 1.55, z)), [len / 2.6, 0.33], [rnd() * 4, 0]);
        }
        x = xe + 0.05;
      }
    }
    // 尾楼甲板（quarterdeck）
    addDeckPlanks(B, O, 4.95, -14.86, -9.0, [{ x0: -12.6, x1: -11.2, z0: 0.6, z1: 1.9 }], th);
    addDeckBeams(B, 4.95, -14.8, -9.1, [-14.2, -12.4, -10.6, -9.4]);
    // 艉楼甲板（poop）
    addDeckPlanks(B, O, 6.0, -14.86, -11.3, [], th);
    addDeckBeams(B, 6.0, -14.8, -11.4, [-14.1, -12.6, -11.6]);
    // 艏楼甲板（forecastle）
    addDeckPlanks(B, O, 4.5, 8.42, 12.55, [{ x0: 9.9, x1: 11.0, z0: -1.6, z1: -0.4 }], th);
    addDeckBeams(B, 4.5, 8.5, 12.4, [9.0, 10.6, 12.0]);
    // 舱壁
    addStepWall(B, -8.96, 3.3, 4.95, 4);
    addStepWall(B, -11.26, 4.9, 6.0, 3);
    addStepWall(B, 8.44, 3.3, 4.5, 3);
  }

  // 舷侧排水孔：一排小黑方孔（贴在船壳外表面）
  function buildScuppers(B) {
    const h = 0.11, w = 0.26;
    for (const side of [-1, 1]) {
      const uu = side < 0 ? 0.875 : 0.93;
      const xs = side < 0 ? 14 : 9;
      for (let i = 0; i < xs; i++) {
        const x = lerp(-8.6, 6.4, i / (xs - 1)) + (side > 0 ? 1.2 : 0);
        const s = sX(x);
        if (plankHole(side, Math.min(NF - 1, Math.floor(uu * NF)), x)) continue;
        const p = hullPt(s, uu, side), n = hullN(s, uu, side), t = hullT(s, uu, side), o = 0.068;
        const q = (du, dy) => RW(p[0] + n[0] * o + t[0] * du, p[1] + n[1] * o + t[1] * du + dy, p[2] + n[2] * o + t[2] * du);
        const nr = new THREE.Vector3(n[0], n[1], n[2]).applyMatrix4(new THREE.Matrix4().extractRotation(ROLL)).toArray();
        B.glass.quad(q(-w / 2, -h / 2), q(w / 2, -h / 2), q(w / 2, h / 2), q(-w / 2, h / 2), null, [[0, 0], [1, 0], [1, 1], [0, 1]], nr);
      }
    }
  }

  // 船尾封板（横板）+ 船尾窗
  function buildTransom(B, O) {
    const s = 0.004, k = keelY(s), h = sheerY(s);
    let lane = 0;
    for (let y = k + 0.2; y < h - 0.2; y += 0.345, lane++) {
      const yc = y + 0.16, zmax = hullZAtY(s, yc) - 0.04;
      if (zmax < 0.22) continue;
      const g = new THREE.BoxGeometry(0.11, 0.33, zmax * 2);
      B.hull.geo(g, ROLL.clone().multiply(M(X0 + 0.075, yc, 0)), [zmax * 2 / 4.4, 0.25], [rnd() * 2, (lane % 4) / 4]);
    }
    // 三扇方窗（带格栅）
    const xf = X0 - 0.025, cy = 5.5, hw = 0.76, hh = 1.0;
    for (const cz of [-1.62, 0, 1.62]) {
      const wood = (sx, sy, sz, ox, oy, oz) => {
        const g = new THREE.BoxGeometry(sx, sy, sz);
        B.hull.geo(g, ROLL.clone().multiply(M(xf - 0.05 + ox, cy + oy, cz + oz)), [Math.max(sx, sy, sz) / 2.0, 0.25], [rnd() * 3, rnd() * 0.75]);
      };
      const fr = 0.12, dp = 0.16;
      wood(dp, hh + fr * 2, fr, 0, 0, -(hw / 2 + fr / 2));
      wood(dp, hh + fr * 2, fr, 0, 0, (hw / 2 + fr / 2));
      wood(dp, fr, hw, 0, (hh / 2 + fr / 2), 0);
      wood(dp + 0.06, fr, hw + 0.24, 0.01, -(hh / 2 + fr / 2), 0);
      wood(dp + 0.03, fr * 0.9, hw + 0.3, 0, (hh / 2 + fr * 1.55), 0);
      wood(0.06, 0.05, hw, -0.035, 0, 0);
      wood(0.06, 0.05, hw, -0.035, 0.28, 0);
      wood(0.06, hh, 0.05, -0.035, 0, 0);
      const gl = new THREE.PlaneGeometry(hw, hh);
      B.glass.geo(gl, ROLL.clone().multiply(M(xf + 0.03, cy, cz, 0, -Math.PI / 2, 0)));
    }
    // 船尾灯柱（断掉的艉灯）
    const lx = X0 + 0.3, ly = sheerY(0.01) + 0.1, lz = 0;
    beam(B.rib, [lx, ly, lz], [lx - 0.15, ly + 0.95, lz], 0.14, 0.14, [0.5, 0.33], [0.2, 0], ROLL);
    const g1 = new THREE.BoxGeometry(0.34, 0.08, 0.34);
    B.rib.geo(g1, ROLL.clone().multiply(M(lx - 0.16, ly + 1.0, lz)), [0.2, 0.2]);
    for (const [ox, oz] of [[-0.13, -0.13], [0.13, -0.13], [0.13, 0.13], [-0.13, 0.13]]) {
      beam(B.metal, [lx - 0.16 + ox, ly + 1.0, lz + oz], [lx - 0.16 + ox * 1.15, ly + 1.42, lz + oz * 1.15], 0.035, 0.035, [0.3, 0.3], [0, 0], ROLL);
    }
    addSpike(B.rib, [lx - 0.16, ly + 1.42, lz], [0.1, 1, 0.05], 0.26, 0.24, 4, [0.2, 0.2], ROLL);
    const gg = new THREE.CylinderGeometry(0.11, 0.13, 0.36, 6, 1, true);
    B.glass.geo(gg, ROLL.clone().multiply(M(lx - 0.16, ly + 1.2, lz)));
  }

  // 舷墙顶扶手（沿舷缘的压顶梁，局部断缺）
  function buildCapRail(B) {
    const N = 40;
    for (const side of [1, -1]) {
      let prev = null;
      for (let i = 0; i <= N; i++) {
        const s = lerp(0.012, 0.988, i / N);
        const p = hullPt(s, 1.0, side), n = hullN(s, 1.0, side);
        const cur = [p[0] - n[0] * 0.16, p[1] + 0.05, p[2] - Math.sign(n[2]) * 0.2];
        // 断缺：主桅附近被砸断的一段
        const broken = (side > 0 && cur[0] > 7.6 && cur[0] < 9.6) || (side > 0 && cur[0] < -13.4 && cur[0] > -14.4);
        if (prev && !broken) beam(B.hull, prev, cur, 0.44, 0.15, [Math.hypot(cur[0] - prev[0], cur[2] - prev[2]) / 4.4, 0.25], [rnd() * 3, rnd() * 0.75], ROLL);
        if (broken && prev && prev[0] !== undefined) {
          // 断口处翘起的短木头
          beam(B.hull, cur, [cur[0] + 0.35, cur[1] + rr(0.05, 0.3), cur[2] + rr(-0.15, 0.15)], 0.4, 0.13, [0.3, 0.25], [rnd(), 0.25], ROLL);
        }
        prev = cur;
      }
    }
  }

  // 尾楼/艉楼栏杆：立柱 + 扶手
  function buildRails(B, O) {
    const step = O.mobile ? 0.72 : 0.5;
    function sideRail(s0, s1) {
      const n = Math.max(3, Math.round((s1 - s0) * HL / step));
      for (const side of [1, -1]) {
        let prev = null, prevBroken = true;
        for (let i = 0; i <= n; i++) {
          const s = lerp(s0, s1, i / n);
          const z = side * (halfBeam(s) - 0.14), x = xS(s);
          const y0 = sheerY(s) + 0.13, hgt = 0.70;
          const broken = rnd() < 0.16;
          if (!broken) {
            const g = new THREE.BoxGeometry(0.078, hgt, 0.078);
            B.hull.geo(g, ROLL.clone().multiply(M(x, y0 + hgt / 2, z, 0, 0, rr(-0.05, 0.05))), [0.2, 0.25], [rnd(), rnd() * 0.5]);
          }
          const cur = [x, y0 + hgt, z];
          if (prev && !broken && !prevBroken) beam(B.hull, prev, cur, 0.12, 0.085, [0.5, 0.25], [rnd() * 3, rnd() * 0.5], ROLL);
          prev = cur; prevBroken = broken;
        }
      }
    }
    sideRail(0.035, 0.212);   // 尾楼
    sideRail(0.012, 0.128);   // 艉楼
    // 艉部横向栏杆（taffrail）
    let prev = null, prevBroken = true;
    const y0 = sheerY(0.006) + 0.13, hgt = 0.72;
    for (let z = -3.25; z <= 3.26; z += step) {
      const broken = rnd() < 0.2;
      if (!broken) {
        const g = new THREE.BoxGeometry(0.08, hgt, 0.08);
        B.hull.geo(g, ROLL.clone().multiply(M(X0 + 0.14, y0 + hgt / 2, z, rr(-0.05, 0.05), 0, 0)), [0.2, 0.25], [rnd(), rnd() * 0.5]);
      }
      const cur = [X0 + 0.14, y0 + hgt, z];
      if (prev && !broken && !prevBroken) beam(B.hull, prev, cur, 0.13, 0.09, [0.5, 0.25], [rnd() * 3, rnd() * 0.5], ROLL);
      prev = cur; prevBroken = broken;
    }
  }

  // ---------- 桅杆 / 帆桁 ----------
  function addRing(bag, p, dir, R, tube, radSeg, tubSeg, uv, pre) {
    const g = new THREE.TorusGeometry(R, tube, radSeg, tubSeg);
    g.rotateX(Math.PI / 2);
    const q = new THREE.Quaternion().setFromUnitVectors(_yUp, new THREE.Vector3(dir[0], dir[1], dir[2]).normalize());
    const m = new THREE.Matrix4().compose(new THREE.Vector3(p[0], p[1], p[2]), q, new THREE.Vector3(1, 1, 1));
    if (pre) m.premultiply(pre);
    bag.geo(g, m, uv);
  }

  function buildMasts(B, O) {
    const seg = O.mobile ? 8 : 12;
    // ===== 主桅下段（断桩，微后倾）=====
    const mb = [-1.0, 3.2, 0], mt = [-1.55, 11.0, 0];
    const mastX = (y) => lerp(mb[0], mt[0], (y - mb[1]) / (mt[1] - mb[1]));
    const mastR = (y) => lerp(0.47, 0.33, (y - mb[1]) / (mt[1] - mb[1]));
    addCyl(B.hull, mb, mt, 0.47, 0.33, seg, [1.2, 1.8], ROLL, true);
    for (let i = 0; i < (O.mobile ? 5 : 10); i++) {
      const a = rr(0, TAU), r = rr(0.03, 0.3);
      addSpike(B.hull, [mt[0] + Math.cos(a) * r, mt[1] - 0.08, mt[2] + Math.sin(a) * r],
        [Math.cos(a) * 0.22, 1, Math.sin(a) * 0.22], rr(0.3, 0.95), rr(0.05, 0.1), 4, [0.3, 0.25], ROLL);
    }
    const mdir = [mt[0] - mb[0], mt[1] - mb[1], 0];
    for (const hy of [4.0, 5.4, 6.8, 8.1, 9.4, 10.4]) {
      addRing(B.metal, [mastX(hy), hy, 0], mdir, mastR(hy) + 0.022, 0.042, 4, O.mobile ? 8 : 12, [2, 1], ROLL);
    }
    // 桅楼（瞭望斗）：平台 + 横担 + 围栏（局部断缺）
    const topY = 9.15, tx = mastX(topY);
    const gPlat = new THREE.CylinderGeometry(1.15, 1.0, 0.11, O.mobile ? 10 : 16, 1);
    B.hull.geo(gPlat, ROLL.clone().multiply(M(tx, topY, 0)), [1.7, 0.25], [rnd(), 0.5]);
    beam(B.rib, [tx, topY - 0.17, -1.32], [tx, topY - 0.17, 1.32], 0.18, 0.18, [1.4, 0.3], [rnd(), 0], ROLL);
    beam(B.rib, [tx - 1.32, topY - 0.15, 0], [tx + 1.32, topY - 0.15, 0], 0.18, 0.18, [1.4, 0.3], [rnd(), 0], ROLL);
    const nPost = O.mobile ? 8 : 12;
    let pv = null, pvB = true;
    for (let i = 0; i <= nPost; i++) {
      const a = i / nPost * TAU, px = tx + Math.cos(a) * 1.03, pz = Math.sin(a) * 1.03;
      const broken = i === 2 || i === 3 || rnd() < 0.13;
      if (!broken) {
        const g = new THREE.BoxGeometry(0.065, 0.62, 0.065);
        B.hull.geo(g, ROLL.clone().multiply(M(px, topY + 0.37, pz, 0, 0, rr(-0.06, 0.06))), [0.2, 0.25], [rnd(), rnd() * 0.5]);
      }
      const cur = [px, topY + 0.69, pz];
      if (pv && !broken && !pvB) beam(B.hull, pv, cur, 0.09, 0.075, [0.42, 0.25], [rnd(), 0.25], ROLL);
      pv = cur; pvB = broken;
    }
    // ===== 倒下的主桅上段：断口 T → 埋进低舷沙里 Bf（局部坐标）=====
    const T = RW(mt[0] - 0.02, mt[1] - 0.2, 0.1);
    const Bf = [-0.4, 0.12, 9.3];
    const dF = new THREE.Vector3(Bf[0] - T[0], Bf[1] - T[1], Bf[2] - T[2]);
    const lenF = dF.length(); dF.normalize();
    const fPt = (t) => [T[0] + dF.x * lenF * t, T[1] + dF.y * lenF * t, T[2] + dF.z * lenF * t];
    const NSEG = O.mobile ? 4 : 6;
    for (let i = 0; i < NSEG; i++) {
      const t0 = i / NSEG, t1 = (i + 1) / NSEG;
      addCyl(B.hull, fPt(t0), fPt(t1), lerp(0.33, 0.2, t0), lerp(0.33, 0.2, t1), Math.max(6, seg - 2), [1.4, 1.2], null, i === NSEG - 1);
    }
    for (const tt of [0.12, 0.34, 0.56]) {
      addRing(B.metal, fPt(tt), [dF.x, dF.y, dF.z], lerp(0.33, 0.2, tt) + 0.022, 0.042, 4, O.mobile ? 8 : 12, [2, 1]);
    }
    for (let i = 0; i < (O.mobile ? 3 : 6); i++) {
      const a = rr(0, TAU), r = rr(0.03, 0.26);
      addSpike(B.hull, [T[0] + r * Math.cos(a), T[1] + r * Math.sin(a) * 0.3, T[2] + r * Math.sin(a)],
        [-dF.x * 0.3 + Math.cos(a) * 0.5, 1, -dF.z * 0.3 + Math.sin(a) * 0.5], rr(0.3, 0.7), rr(0.05, 0.085), 4, [0.3, 0.25]);
    }
    // 横桁：搭在倒桅上，两端垂到沙面
    const yc = fPt(0.78);
    const E1 = [-4.4, 0.22, 7.1], E2 = [3.4, 0.2, 9.3];
    const Ctl = [2 * yc[0] - 0.5 * (E1[0] + E2[0]), 2 * yc[1] - 0.5 * (E1[1] + E2[1]), 2 * yc[2] - 0.5 * (E1[2] + E2[2])];
    const yardPt = (t) => {
      const a = (1 - t) * (1 - t), b = 2 * (1 - t) * t, c = t * t;
      return [a * E1[0] + b * Ctl[0] + c * E2[0], a * E1[1] + b * Ctl[1] + c * E2[1], a * E1[2] + b * Ctl[2] + c * E2[2]];
    };
    const yr = (t) => 0.12 + 0.07 * Math.sin(t * Math.PI);
    const NY = O.mobile ? 6 : 9;
    for (let i = 0; i < NY; i++) {
      const t0 = i / NY, t1 = (i + 1) / NY;
      addCyl(B.hull, yardPt(t0), yardPt(t1), yr(t0), yr(t1), Math.max(6, seg - 2), [1.0, 0.8], null, i === 0 || i === NY - 1);
    }
    // ===== 前桅断桩 =====
    addCyl(B.hull, [8.45, 4.45, 0], [8.33, 6.65, 0], 0.36, 0.3, Math.max(6, seg - 2), [1.0, 1.1], ROLL, true);
    for (let i = 0; i < (O.mobile ? 4 : 7); i++) {
      const a = rr(0, TAU), r = rr(0.02, 0.24);
      addSpike(B.hull, [8.33 + Math.cos(a) * r, 6.58, Math.sin(a) * r], [Math.cos(a) * 0.25, 1, Math.sin(a) * 0.25], rr(0.25, 0.7), rr(0.04, 0.08), 4, [0.3, 0.25], ROLL);
    }
    addRing(B.metal, [8.42, 5.25, 0], [8.33 - 8.45, 2.2, 0], 0.37, 0.038, 4, O.mobile ? 8 : 12, [2, 1], ROLL);
    addRing(B.metal, [8.38, 6.0, 0], [8.33 - 8.45, 2.2, 0], 0.33, 0.036, 4, O.mobile ? 8 : 12, [2, 1], ROLL);
    // 前桅上的残桁（挂破帆用）
    addCyl(B.hull, [8.52, 6.12, -1.2], [8.56, 6.16, 0.85], 0.085, 0.065, 6, [1.0, 0.6], ROLL, true);
    // ===== 后桅断桩 =====
    addCyl(B.hull, [-11.75, 5.95, 0], [-11.62, 7.75, 0], 0.26, 0.21, Math.max(6, seg - 4), [0.8, 0.9], ROLL, true);
    for (let i = 0; i < 5; i++) {
      const a = rr(0, TAU), r = rr(0.02, 0.17);
      addSpike(B.hull, [-11.62 + Math.cos(a) * r, 7.7, Math.sin(a) * r], [Math.cos(a) * 0.25, 1, Math.sin(a) * 0.25], rr(0.2, 0.5), rr(0.03, 0.06), 4, [0.25, 0.25], ROLL);
    }
    addRing(B.metal, [-11.7, 6.85, 0], [0.13, 1.8, 0], 0.255, 0.032, 4, O.mobile ? 8 : 10, [1.5, 1], ROLL);
    // ===== 船首斜桅（断折）=====
    addCyl(B.hull, [12.05, 5.02, 0], [15.2, 6.3, 0], 0.27, 0.19, Math.max(6, seg - 2), [1.4, 0.8], ROLL, false);
    for (let i = 0; i < 5; i++) {
      addSpike(B.hull, [15.16, 6.28, rr(-0.12, 0.12)], [0.86 + rr(-0.2, 0.2), 0.5 + rr(-0.3, 0.3), rr(-0.25, 0.25)], rr(0.2, 0.5), rr(0.03, 0.06), 4, [0.3, 0.25], ROLL);
    }
    addRing(B.metal, [13.2, 5.5, 0], [1, 0.43, 0], 0.27, 0.035, 4, O.mobile ? 8 : 10, [1.5, 1], ROLL);
    // ===== 船首像：破浪材 + 卷饰 =====
    beam(B.hull, [13.0, 5.42, 0], [13.62, 5.92, 0], 0.3, 0.32, [0.5, 0.25], [0.1, 0.25], ROLL);
    const gT = new THREE.TorusGeometry(0.3, 0.11, 5, 9, Math.PI * 1.5);
    B.hull.geo(gT, ROLL.clone().multiply(M(13.62, 5.98, 0, 0, 0, 0.5)), [0.7, 0.3]);
    const gS = new THREE.SphereGeometry(0.24, 8, 6);
    B.hull.geo(gS, ROLL.clone().multiply(M(13.82, 6.2, 0, 0, 0, 0, 1.25, 0.9, 0.8)), [0.5, 0.3]);
    return { T: T, fPt: fPt, lenF: lenF, dF: dF, yardPt: yardPt, yc: yc, E1: E1, E2: E2, mb: mb, mt: mt, mastX: mastX, mastR: mastR, topY: topY };
  }

  // ---------- 帆 ----------
  function addCloth(bag, nu, nv, posFn, uvFn, cutFn) {
    const P = [];
    for (let j = 0; j <= nv; j++) { P.push([]); for (let i = 0; i <= nu; i++) P[j].push(posFn(i / nu, j / nv)); }
    for (let j = 0; j < nv; j++) for (let i = 0; i < nu; i++) {
      if (cutFn && cutFn((i + 0.5) / nu, (j + 0.5) / nv, i, j)) continue;
      const p0 = P[j][i], p1 = P[j][i + 1], p2 = P[j + 1][i + 1], p3 = P[j + 1][i];
      const ux = p1[0] - p0[0], uy = p1[1] - p0[1], uz = p1[2] - p0[2];
      const vx = p3[0] - p0[0], vy = p3[1] - p0[1], vz = p3[2] - p0[2];
      const nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx;
      if (Math.abs(nx) + Math.abs(ny) + Math.abs(nz) < 1e-9) continue;
      bag.quad(p0, p1, p2, p3, null,
        [uvFn(i / nu, j / nv), uvFn((i + 1) / nu, j / nv), uvFn((i + 1) / nu, (j + 1) / nv), uvFn(i / nu, (j + 1) / nv)],
        [nx, ny, nz]);
    }
  }

  function buildSails(B, O, mk) {
    const yardPt = mk.yardPt;
    // 1) 搭在倒下横桁上的大破帆（静态）：顶边挂桁，向 +z 滑落到沙面
    const nu = O.mobile ? 12 : 24, nv = O.mobile ? 8 : 16;
    addCloth(B.sail, nu, nv, function (a, b) {
      const aa = 0.02 + a * 0.96;
      const yp = yardPt(aa);
      const s1 = smoothstep(0.0, 0.62, b), s2 = smoothstep(0.45, 1.0, b);
      const fold = Math.sin(a * 21 + b * 2.5 + 0.7) * 0.17 * Math.sin(Math.min(1, b * 1.6) * Math.PI) + Math.sin(a * 9 - b * 4) * 0.09;
      const y = lerp(yp[1], 0.07, s1) + fold * (1 - s2 * 0.65) + 0.05 * Math.abs(Math.sin(a * 26 + 1.3)) * s2;
      const z = yp[2] + b * 2.7 + 0.4 * Math.sin(a * 7 + b * 3) * b;
      const x = yp[0] + b * 0.8 + 0.4 * Math.sin(a * 13 + 0.5) * Math.sin(b * Math.PI);
      return [x, y, z];
    }, function (a, b) { return [a * 1.7, b * 1.3]; }, function (a, b, i, j) {
      if (i === 0 && j > nv * 0.45) return true;
      if (j === nv - 1 && fbm(a * 12, 2.2, 2) < 0.56) return true;
      if ((i === nu - 1 || i === 1) && fbm(a * 5 + 9, b * 8, 2) < 0.42) return true;
      const edge = Math.min(a, 1 - a, 1 - b);
      return edge < 0.17 && fbm(a * 9 + 3.1, b * 9 + 1.7, 2) < 0.48;
    });
    // 2) 前桅残桁上的破帆条（静态）
    const A0 = RW(8.52, 6.1, -1.15), A1 = RW(8.56, 6.14, 0.82);
    addCloth(B.sail, O.mobile ? 6 : 9, O.mobile ? 5 : 7, function (a, b) {
      const px = lerp(A0[0], A1[0], a), py = lerp(A0[1], A1[1], a), pz = lerp(A0[2], A1[2], a);
      const drop = lerp(1.5, 0.7, a) * (0.82 + 0.3 * Math.sin(a * 7.3));
      const fold = Math.sin(a * 15 + b * 2.2) * 0.1 * b;
      return [px + fold * 0.4, py - drop * b, pz + Math.sin(b * Math.PI) * 0.26 + fold];
    }, function (a, b) { return [a * 1.2, 0.3 + b * 0.7]; }, function (a, b, i, j) {
      if (j === nv0(O) - 1 && fbm(a * 10 + 1.1, 4.4, 2) < 0.5) return true;
      if (i === 0 && b > 0.5) return true;
      return false;
    });
    // 3) 断口处垂挂的破帆（动态，几何相对 pivot）
    const L0 = mk.fPt(0.04), L1 = mk.fPt(0.42);
    const piv = new THREE.Vector3((L0[0] + L1[0]) / 2, (L0[1] + L1[1]) / 2 - 0.9, (L0[2] + L1[2]) / 2 + 0.3);
    const lu = O.mobile ? 9 : 18, lv = O.mobile ? 7 : 13;
    addCloth(B.loose, lu, lv, function (a, b) {
      const px = lerp(L0[0], L1[0], a), py = lerp(L0[1], L1[1], a), pz = lerp(L0[2], L1[2], a);
      const drop = lerp(3.1, 1.0, a) * (0.86 + 0.22 * Math.sin(a * 9 + 0.6));
      const fold = Math.sin(a * 13 + b * 2.6 + 0.5) * 0.2 * b + Math.sin(a * 5.1 - b * 3.3) * 0.1 * b;
      return [px + fold * 0.55 - piv.x, py - drop * b - piv.y, pz + (0.45 * Math.sin(b * Math.PI) + fold) - piv.z];
    }, function (a, b) { return [a * 1.3 + 0.4, b * 1.2 + 0.2]; }, function (a, b, i, j) {
      if (i === lu - 1 && j > lv * 0.35) return true;
      if (j === lv - 1 && fbm(a * 11 + 5.5, 1.3, 2) < 0.55) return true;
      if (i === 0 && b > 0.55) return true;
      return false;
    });
    // 4) 挂在左舷舷墙外侧的碎帆（静态）
    const P0 = RW(1.6, 4.18, -4.92), P1 = RW(3.5, 4.18, -4.92);
    addCloth(B.sail, O.mobile ? 4 : 6, O.mobile ? 4 : 5, function (a, b) {
      const px = lerp(P0[0], P1[0], a), py = lerp(P0[1], P1[1], a) - (0.8 + 0.3 * Math.sin(a * 6)) * b;
      const pz = lerp(P0[2], P1[2], a) - 0.14 - 0.2 * Math.sin(b * Math.PI) - 0.08 * Math.sin(a * 9 + b * 2);
      return [px, py, pz];
    }, function (a, b) { return [a * 0.9, 0.5 + b * 0.45]; }, function (a, b, i, j) {
      return j > 2 && fbm(a * 9 + 2.2, 1.1, 2) < 0.5;
    });
    return piv;
  }
  function nv0(O) { return O.mobile ? 5 : 7; }

  // ---------- 缆绳 ----------
  function buildRopes(B, O, mk) {
    const rad = O.mobile ? 3 : 4;
    const tub = O.mobile ? 7 : 14;
    const R = (pts, r) => ropeTube(B.rope, pts, r || 0.036, rad, tub);
    const stay = (a, b, sag, endDrop) => R(catenary(a, b, sag, 9, endDrop));
    const mt = mk.mt;
    const topS = RW(mt[0] + 0.04, mt[1] - 0.5, 0);
    // 主桅断桩顶 → 各舷 / 首 / 尾
    stay(topS, RW(4.6, 4.6, -4.6), 1.3);
    stay(topS, RW(8.6, 5.0, -3.4), 1.9);
    stay(topS, RW(-5.5, 4.3, -4.8), 1.2);
    stay(topS, RW(-10.6, 6.3, -4.2), 1.7);
    stay(topS, RW(13.3, 5.55, 0), 1.5);
    stay(topS, RW(-14.7, 7.4, 0), 2.2, 0.6);
    stay(RW(mk.mastX(7.7) + 0.04, 7.7, -0.36), RW(-11.6, 7.0, -3.7), 0.9);
    stay(RW(mk.mastX(6.2) + 0.04, 6.2, -0.4), RW(-8.6, 5.0, -4.7), 0.8);
    // 侧支索 + 绳梯（高舷 -z）
    const t1 = RW(mk.mastX(8.3), 8.3, -0.34), t2 = RW(mk.mastX(8.05), 8.05, -0.3);
    const r1 = RW(-4.9, 4.25, -4.82), r2 = RW(-3.1, 4.2, -4.88), r3 = RW(-1.3, 4.15, -4.92);
    R(catenary(t1, r1, 0.05, 6)); R(catenary(t1, r2, 0.05, 6)); R(catenary(t2, r3, 0.05, 6));
    const sh = [[t1, r1], [t1, r2], [t2, r3]];
    for (let k = 0; k < 7; k++) {
      const f = 0.12 + k * 0.125;
      const pts = sh.map((p) => [lerp(p[0][0], p[1][0], f), lerp(p[0][1], p[1][1], f) - 0.02, lerp(p[0][2], p[1][2], f)]);
      R([pts[0], pts[1]], 0.024); R([pts[1], pts[2]], 0.024);
    }
    // 倒桅缆绳
    const f1 = mk.fPt(0.2), f2 = mk.fPt(0.5), f3 = mk.fPt(0.7), f4 = mk.fPt(0.32);
    R(catenary(f1, RW(-5.0, 4.4, -4.7), 0.9));
    R(catenary(f2, RW(4.8, 4.6, -4.6), 0.6));
    R(catenary(f1, RW(-11.9, 6.8, -3.3), 1.5));
    R(catenary(f3, [f3[0] + 2.4, 0.07, f3[2] - 1.0], 0.35, 0.05));
    R(catenary(f4, [f4[0] - 2.6, 0.06, f4[2] + 1.7], 0.5));
    R(catenary([topS[0], topS[1] - 0.2, topS[2]], [topS[0] + 1.5, 0.05, topS[2] + 2.6], 0.8));
    // 前桅 / 后桅 / 斜桅
    const ft = RW(8.36, 6.45, 0.05);
    R(catenary(ft, RW(5.6, 4.45, 4.2), 0.7));
    R(catenary(ft, RW(12.4, 5.3, -2.4), 0.5));
    R(catenary(ft, RW(2.4, 4.3, -4.8), 0.9));
    R(catenary(RW(14.2, 5.95, 0), RW(12.0, 5.2, -1.3), 0.3));
    R(catenary(RW(12.5, 5.3, -0.9), RW(11.35, 4.95, -2.1), 0.22));
    stay(RW(mk.mastX(9.0) - 1.05, 9.0, -0.2), RW(8.42, 6.6, 0.15), 1.1);
    const mz = RW(-11.7, 7.4, 0.05);
    R(catenary(mz, RW(-13.7, 7.3, -3.0), 0.4));
    R(catenary(mz, RW(-9.9, 5.5, -4.3), 0.6));
    R(catenary(mz, RW(-11.6, 6.4, 0.2), 1.5));
  }

  // ---------- 锚 + 锚链 ----------
  function polyLen(pts) { let s = 0; for (let i = 0; i < pts.length - 1; i++) s += Math.hypot(pts[i + 1][0] - pts[i][0], pts[i + 1][1] - pts[i][1], pts[i + 1][2] - pts[i][2]); return s; }
  function polyPt(pts, d) {
    for (let i = 0; i < pts.length - 1; i++) {
      const a = pts[i], b = pts[i + 1], L = Math.hypot(b[0] - a[0], b[1] - a[1], b[2] - a[2]);
      if (d <= L || i === pts.length - 2) { const t = clamp(d / (L || 1), 0, 1); return [lerp(a[0], b[0], t), lerp(a[1], b[1], t), lerp(a[2], b[2], t)]; }
      d -= L;
    }
    return pts[pts.length - 1];
  }
  function addChain(bag, pts, step, R, tubeR, seg, tub) {
    const L = polyLen(pts), n = Math.max(2, Math.round(L / step));
    const T = new THREE.Vector3(), Bv = new THREE.Vector3(), Nv = new THREE.Vector3(), ref = new THREE.Vector3();
    for (let k = 0; k < n; k++) {
      const d = (k + 0.5) * L / n;
      const p0 = polyPt(pts, d - 0.05), p1 = polyPt(pts, d + 0.05);
      T.set(p1[0] - p0[0], p1[1] - p0[1], p1[2] - p0[2]).normalize();
      if (k % 2 === 0) ref.set(0, 0, 1); else ref.set(0.25, 0.2, 1);
      Bv.crossVectors(T, ref).normalize();
      Nv.crossVectors(Bv, T).normalize();
      const c = polyPt(pts, d);
      const m = new THREE.Matrix4().makeBasis(T.clone().multiplyScalar(1.5), Nv.clone().multiplyScalar(0.78), Bv.clone());
      m.setPosition(c[0], c[1], c[2]);
      bag.geo(new THREE.TorusGeometry(R, tubeR, seg, tub), m, [2, 1]);
    }
  }

  function buildAnchor(B, O) {
    const top = RW(11.9, 4.85, -2.15);
    const AM = new THREE.Matrix4().compose(new THREE.Vector3(top[0], top[1] + 0.1, top[2] - 0.28),
      new THREE.Quaternion().setFromEuler(new THREE.Euler(0.17, 0.35, 0.1, 'YXZ')), new THREE.Vector3(1, 1, 1));
    const seg = O.mobile ? 6 : 10;
    B.metal.geo(new THREE.TorusGeometry(0.26, 0.06, 5, O.mobile ? 8 : 12), AM.clone().multiply(M(0, 0.02, 0)));
    addCyl(B.metal, [0, -0.22, 0], [0, -4.15, 0], 0.11, 0.13, seg, [1.8, 1.8], AM, true);
    addCyl(B.rib, [-0.95, -0.62, 0], [0.95, -0.62, 0], 0.085, 0.085, 7, [1.6, 0.33], AM, true);
    addCyl(B.metal, [-0.2, -0.62, 0], [0.2, -0.62, 0], 0.14, 0.14, 8, [0.6, 0.6], AM, true);
    for (const sx of [-0.8, 0.8]) addCyl(B.metal, [sx - 0.04, -0.62, 0], [sx + 0.04, -0.62, 0], 0.105, 0.105, 6, [0.4, 0.4], AM, true);
    B.metal.geo(new THREE.SphereGeometry(0.25, 8, 6), AM.clone().multiply(M(0, -4.18, 0, 0, 0, 0, 1.25, 0.95, 1.0)), [1.4, 0.9]);
    for (const sgn of [-1, 1]) {
      const pts = [];
      for (let i = 0; i <= 8; i++) {
        const a = (i / 8) * 1.25;
        pts.push([sgn * Math.sin(a) * 0.95, -4.16 + (1 - Math.cos(a)) * 1.08, 0]);
      }
      const curve = new THREE.CatmullRomCurve3(pts.map(p => new THREE.Vector3(p[0], p[1], p[2])));
      B.metal.geo(new THREE.TubeGeometry(curve, O.mobile ? 6 : 9, 0.105, 5, false), AM.clone(), [2.6, 1]);
      const e = pts[8];
      B.metal.geo(new THREE.BoxGeometry(0.7, 0.6, 0.075), AM.clone().multiply(M(e[0] + sgn * 0.14, e[1] + 0.16, 0, 0, 0, sgn * -0.4)), [0.8, 0.8]);
      addSpike(B.metal, [e[0] + sgn * 0.34, e[1] + 0.4, 0], [sgn * 0.55, 1, 0], 0.32, 0.15, 4, [0.3, 0.3], AM);
    }
    // 锚链：锚环 → 首部舷墙的锚链孔，再垂一小段
    const hawse = RW(11.5, 5.25, -1.35);
    const ring = [top[0], top[1] + 0.42, top[2] - 0.36];
    addChain(B.metal, catenary(ring, hawse, 0.22, 6), 0.14, 0.075, 0.027, 4, O.mobile ? 6 : 7);
    addChain(B.metal, catenary(hawse, RW(11.25, 4.6, -2.55), 0.05, 4), 0.14, 0.075, 0.027, 4, O.mobile ? 6 : 7);
    addChain(B.metal, [ring, [ring[0] + 0.08, ring[1] - 0.5, ring[2] + 0.2], [ring[0] + 0.2, ring[1] - 1.0, ring[2] + 0.36]], 0.14, 0.075, 0.027, 4, O.mobile ? 6 : 7);
  }

  // ---------- 火炮 ----------
  function cannonProfile() {
    return [[0.001, 0], [0.08, 0], [0.055, 0.09], [0.185, 0.18], [0.18, 0.4], [0.16, 0.95], [0.15, 1.36],
      [0.185, 1.47], [0.18, 1.62], [0.115, 1.62], [0.105, 1.45], [0.001, 1.45]].map(p => new THREE.Vector2(p[0], p[1]));
  }
  function addCannon(B, p, yaw, pitch, s, carriage, pre, O, carrYaw) {
    const base = M(p[0], p[1], p[2], Math.PI / 2 - pitch, yaw, 0, s, s, s);
    if (pre) base.premultiply(pre);
    B.metal.geo(new THREE.LatheGeometry(cannonProfile(), O.mobile ? 8 : 12), base, [2, 2.4]);
    if (carriage) {
      const cy = carrYaw || 0;
      // 炮架（与炮管同一局部空间，前方 = +z）
      const ck = (sx, sy, sz, ox, oy, oz) => {
        B.hull.geo(new THREE.BoxGeometry(sx, sy, sz), base.clone().multiply(M(ox, oy, oz)), [Math.max(sx, sz) / 2.2, 0.25], [rnd() * 2, rnd() * 0.5]);
      };
      ck(0.075, 0.3, 1.0, -0.2, -0.06, -0.2); ck(0.075, 0.3, 1.0, 0.2, -0.06, -0.2);
      ck(0.5, 0.09, 0.9, 0, -0.2, -0.25);
      for (const wx of [-0.27, 0.27]) for (const wz of [-0.58, 0.18]) {
        addCyl(B.metal, [wx - 0.045, -0.29, wz], [wx + 0.045, -0.29, wz], 0.16, 0.16, 8, [0.8, 0.8], base, true);
      }
    }
  }
  function buildCannons(B, O) {
    // 高舷（-z）三处炮门伸出的炮管
    for (const gx of [-4.4, 0.6, 5.2]) {
      addCannon(B, [gx, 3.06, -3.85], Math.PI, 0, 1.15, gx === 0.6, ROLL, O);
    }
    // 尾楼甲板上一尊（带炮架）
    addCannon(B, [-12.2, 5.28, -0.9], Math.PI + 0.12, -0.04, 1.02, true, ROLL, O);
    // 掉在沙面（+z 低舷侧）的一尊
    addCannon(B, [3.2, 0.34, 8.7], 1.95, 0.02, 1.2, false, null, O);
    beam(B.rib, [2.0, 0.16, 9.3], [3.3, 0.1, 9.6], 0.5, 0.14, [0.9, 0.33], [rnd(), 0]);
  }

  // ---------- 木桶 / 箱子 / 舱口 / 梯子 ----------
  function addBarrel(B, p, rx, ry, rz, r, h, pre, openTop, O) {
    const base = M(p[0], p[1], p[2], rx, ry, rz);
    if (pre) base.premultiply(pre);
    const pts = [[0.001, 0], [r * 0.80, 0], [r * 0.93, h * 0.22], [r, h * 0.5], [r * 0.93, h * 0.78], [r * 0.80, h], [r * 0.77, h]].map(q => new THREE.Vector2(q[0], q[1]));
    B.hull.geo(new THREE.LatheGeometry(pts, O.mobile ? 9 : 12), base, [2, 0.5], [rnd(), rnd() * 0.75]);
    if (!openTop) B.rib.geo(new THREE.CircleGeometry(r * 0.78, O.mobile ? 9 : 12), base.clone().multiply(M(0, h + 0.002, 0, -Math.PI / 2, 0, 0)), [1.6, 1]);
    B.rib.geo(new THREE.CircleGeometry(r * 0.78, O.mobile ? 9 : 12), base.clone().multiply(M(0, -0.002, 0, Math.PI / 2, 0, 0)), [1.6, 1]);
    for (const t of [0.14, 0.5, 0.86]) {
      const R2 = (t === 0.5 ? r : r * 0.905) + 0.016;
      addRing(B.metal, [0, h * t, 0], [0, 1, 0], R2, 0.027, 4, O.mobile ? 8 : 12, [2, 1], base);
    }
  }
  function addCrate(B, p, sx, sy, sz, rx, ry, rz, pre, lidOpen, O) {
    const base = M(p[0], p[1], p[2], rx, ry, rz);
    if (pre) base.premultiply(pre);
    B.hull.geo(new THREE.BoxGeometry(sx, sy, sz), base, [sx / 1.5, 0.25], [rnd(), rnd() * 0.75]);
    const t = 0.075;
    for (const yy of [-sy / 2 + t / 2, sy / 2 - t / 2]) {
      for (const zz of [-sz / 2 - t * 0.25, sz / 2 + t * 0.25]) B.rib.geo(new THREE.BoxGeometry(sx + 0.05, t, t), base.clone().multiply(M(0, yy, zz)), [sx / 1.6, 0.33]);
      for (const xx of [-sx / 2 - t * 0.25, sx / 2 + t * 0.25]) B.rib.geo(new THREE.BoxGeometry(t, t, sz + 0.05), base.clone().multiply(M(xx, yy, 0)), [sz / 1.6, 0.33]);
    }
    const ang = lidOpen ? rr(0.3, 0.65) : 0;
    const yOff = 0.045 * Math.cos(ang) + (sz / 2) * Math.sin(ang);
    const zOff = -(0.045) * Math.sin(ang) + (sz / 2) * Math.cos(ang);
    B.rib.geo(new THREE.BoxGeometry(sx + 0.08, 0.075, sz + 0.08), base.clone().multiply(M(0, sy / 2 + yOff, -sz / 2 + zOff, -ang, 0, 0)), [sx / 1.6, 0.33], [rnd(), 0.33]);
    B.rib.geo(new THREE.BoxGeometry(sx + 0.09, 0.045, 0.07), base.clone().multiply(M(0, sy / 2 + yOff + 0.05, -sz / 2 + zOff, -ang, 0, 0)), [sx / 1.6, 0.33]);
  }
  function addHatch(B, xa, xb, za, zb, y) {
    beam(B.rib, [xa, y + 0.09, za], [xb, y + 0.09, za], 0.16, 0.18, [(xb - xa) / 1.4, 0.33], [rnd(), 0], ROLL);
    beam(B.rib, [xa, y + 0.09, zb], [xb, y + 0.09, zb], 0.16, 0.18, [(xb - xa) / 1.4, 0.33], [rnd(), 0], ROLL);
    beam(B.rib, [xa, y + 0.09, za], [xa, y + 0.09, zb], 0.16, 0.18, [(zb - za) / 1.4, 0.33], [rnd(), 0], ROLL);
    beam(B.rib, [xb, y + 0.09, za], [xb, y + 0.09, zb], 0.16, 0.18, [(zb - za) / 1.4, 0.33], [rnd(), 0], ROLL);
    const nx = Math.round((xb - xa) / 0.32);
    for (let i = 1; i < nx; i++) {
      if (fbm(i * 1.7, 3.1, 2) < 0.3) continue;
      const x = lerp(xa, xb, i / nx);
      B.rib.geo(new THREE.BoxGeometry(0.07, 0.06, zb - za - 0.1), ROLL.clone().multiply(M(x, y + 0.07, (za + zb) / 2)), [1.2, 0.33], [rnd(), 0]);
    }
    const nz = Math.round((zb - za) / 0.42);
    for (let i = 1; i < nz; i++) {
      const z = lerp(za, zb, i / nz);
      B.rib.geo(new THREE.BoxGeometry(xb - xa - 0.1, 0.05, 0.06), ROLL.clone().multiply(M((xa + xb) / 2, y + 0.11, z)), [0.7, 0.33], [rnd(), 0]);
    }
  }
  function buildProps(B, O) {
    // 木桶
    addBarrel(B, [-6.9, 3.36, 1.55], 0, 0.4, 0, 0.4, 1.0, ROLL, false, O);
    addBarrel(B, [-5.6, 3.36, -1.1], 0.06, 1.1, 0.04, 0.36, 0.92, ROLL, false, O);
    addBarrel(B, [-8.0, 3.8, -0.5], Math.PI / 2, 0.5, 0.1, 0.4, 1.0, ROLL, true, O);
    addBarrel(B, [6.3, 0.06, 7.3], Math.PI / 2 - 0.06, 0.9, 0, 0.42, 1.05, null, true, O);
    addBarrel(B, [-12.3, 4.96, -1.0], 0.05, 0.2, 0.03, 0.36, 0.9, ROLL, false, O);
    // 箱子
    addCrate(B, [-7.4, 3.35 + 0.42, -2.0], 0.95, 0.8, 0.9, 0, 0.3, 0, ROLL, false, O);
    addCrate(B, [-4.6, 3.35 + 0.36, 2.55], 0.82, 0.7, 0.72, 0, -0.45, 0, ROLL, true, O);
    addCrate(B, [7.5, 0.36, 8.4], 0.92, 0.72, 0.8, 0, 0.6, 0, null, true, O);
    addCrate(B, [-13.2, 4.95 + 0.33, 1.3], 0.8, 0.64, 0.76, 0, 0.2, 0, ROLL, true, O);
    addCrate(B, [-6.2, 0.34, 7.7], 0.85, 0.7, 0.8, 0.45, 0.9, 0.75, null, false, O);
    addCrate(B, [2.9, 3.35 + 0.3, 2.9], 0.62, 0.58, 0.62, 0.5, 0.5, 0.15, ROLL, true, O);
    // 舱口格栅
    addHatch(B, 4.1, 5.9, -3.5, -1.7, 3.35);
    // 主桅底部的桅座圈
    addRing(B.rib, [-1.02, 3.42, 0], [0, 1, 0], 0.62, 0.1, 5, 14, [2.4, 1], ROLL);
    // 尾楼甲板的绞盘
    addCyl(B.hull, [-10.4, 4.95, 0.3], [-10.4, 5.5, 0.3], 0.3, 0.26, 10, [1.2, 0.5], ROLL, true);
    addCyl(B.hull, [-10.4, 5.5, 0.3], [-10.4, 5.95, 0.3], 0.18, 0.2, 8, [0.8, 0.4], ROLL, true);
    for (let i = 0; i < 4; i++) {
      const a = i / 4 * Math.PI + 0.4;
      beam(B.rib, [-10.4 - Math.cos(a) * 0.75, 5.86, 0.3 - Math.sin(a) * 0.75], [-10.4 + Math.cos(a) * 0.75, 5.86, 0.3 + Math.sin(a) * 0.75], 0.09, 0.09, [1.2, 0.33], [rnd(), 0], ROLL);
    }
    // 尾楼前的破梯子
    for (const zz of [1.15, 2.05]) {
      beam(B.hull, [-8.52, 3.42, zz], [-9.02, 5.0, zz], 0.08, 0.1, [1.5, 0.25], [rnd(), 0.25], ROLL);
    }
    for (let i = 0; i < 5; i++) {
      const t = 0.12 + i * 0.17;
      beam(B.hull, [lerp(-8.52, -9.02, t), lerp(3.42, 5.0, t), 1.15], [lerp(-8.52, -9.02, t), lerp(3.42, 5.0, t), 2.05], 0.07, 0.055, [0.8, 0.25], [rnd(), 0.5], ROLL);
    }
    // 盘起来的缆绳
    addRing(B.rope, [1.3, 3.44, 1.9], [0, 1, 0], 0.3, 0.075, 5, 10, [3.6, 1], ROLL);
    addRing(B.rope, [-2.4, 3.44, -2.7], [0, 1, 0], 0.34, 0.08, 5, 10, [3.6, 1], ROLL);
    addRing(B.rope, [1.45, 3.52, 1.95], [0, 1, 0], 0.22, 0.07, 5, 10, [2.6, 1], ROLL);
  }

  // ---------- 海生物附着 ----------
  function algaeStrand(bag, base, len, w, phase, segs, up) {
    const dir = up ? 1 : -1;
    const P = [];
    for (let i = 0; i <= segs; i++) {
      const t = i / segs;
      const sway = Math.sin(phase + t * 3.2) * len * 0.17 * t;
      const sway2 = Math.cos(phase * 1.7 + t * 2.4) * len * 0.1 * t;
      P.push([base[0] + sway, base[1] + dir * len * t, base[2] + sway2]);
    }
    for (let i = 0; i < segs; i++) {
      const t0 = i / segs, t1 = (i + 1) / segs;
      const w0 = w * (1 - 0.72 * t0), w1 = w * (1 - 0.72 * t1);
      const a = P[i], b = P[i + 1];
      bag.quad([a[0] - w0 * 0.5, a[1], a[2]], [a[0] + w0 * 0.5, a[1], a[2]], [b[0] + w1 * 0.5, b[1], b[2]], [b[0] - w1 * 0.5, b[1], b[2]],
        null, [[0, t0 * 2.2], [1, t0 * 2.2], [1, t1 * 2.2], [0, t1 * 2.2]], [0, 0, 1]);
    }
  }
  function buildFouling(B, O) {
    const nB = O.mobile ? 50 : 185;
    for (let i = 0; i < nB; i++) {
      const side = rnd() < 0.68 ? -1 : 1;
      const s = rr(0.05, 0.93), u = side < 0 ? rr(0.14, 0.8) : rr(0.72, 0.97);
      if (plankHole(side, Math.min(NF - 1, Math.floor(u * NF)), xS(s))) continue;
      const cnt = 1 + Math.floor(rnd() * 3);
      for (let j = 0; j < cnt; j++) {
        const pp = hullPt(s + rr(-0.3, 0.3) / HL, u + rr(-0.02, 0.02), side), nn = hullN(s, u, side);
        addSpike(B.shell, [pp[0] + nn[0] * 0.03, pp[1] + nn[1] * 0.03, pp[2] + nn[2] * 0.03],
          [nn[0] + rr(-0.35, 0.35), nn[1] + rr(-0.2, 0.4), nn[2] + rr(-0.35, 0.35)], rr(0.05, 0.15), rr(0.05, 0.12), 5, [0.6, 0.6], ROLL);
      }
    }
    const nO = O.mobile ? 10 : 36;
    for (let i = 0; i < nO; i++) {
      const side = rnd() < 0.62 ? -1 : 1;
      const s = rr(0.08, 0.9), u = side < 0 ? rr(0.25, 0.78) : rr(0.8, 0.98);
      if (plankHole(side, Math.min(NF - 1, Math.floor(u * NF)), xS(s))) continue;
      const p = hullPt(s, u, side), n = hullN(s, u, side);
      const q = new THREE.Quaternion().setFromUnitVectors(_yUp, new THREE.Vector3(n[0], n[1], n[2]));
      const m = new THREE.Matrix4().compose(new THREE.Vector3(p[0] + n[0] * 0.05, p[1] + n[1] * 0.05, p[2] + n[2] * 0.05), q,
        new THREE.Vector3(rr(0.9, 1.5), 0.45, rr(0.9, 1.5)));
      m.premultiply(ROLL);
      B.shell.geo(new THREE.SphereGeometry(rr(0.1, 0.21), 6, 4), m, [1.6, 1.6]);
    }
    // 甲板/破口附近的牡蛎壳
    for (let i = 0; i < (O.mobile ? 3 : 9); i++) {
      const x = rr(-8.2, 7.8), y = 3.36, z = rr(-3.6, 3.6);
      if (hullZAtY(sX(x), y) - 0.3 < Math.abs(z)) continue;
      const m = M(x, y + 0.04, z, rr(-0.2, 0.2), rr(0, 3), rr(-0.2, 0.2), rr(0.9, 1.4), 0.4, rr(0.9, 1.4));
      m.premultiply(ROLL);
      B.shell.geo(new THREE.SphereGeometry(rr(0.1, 0.18), 6, 4), m, [1.5, 1.5]);
    }
    // 挂在船壳上的海藻
    const nA = O.mobile ? 14 : 44;
    for (let i = 0; i < nA; i++) {
      const side = rnd() < 0.62 ? -1 : 1;
      const s = rr(0.08, 0.9), u = side < 0 ? rr(0.4, 0.95) : rr(0.82, 0.99);
      const p = hullPt(s, u, side), n = hullN(s, u, side);
      const a = RW(p[0] + n[0] * 0.05, p[1] + n[1] * 0.05, p[2] + n[2] * 0.05);
      if (a[1] < 0.25) continue;
      algaeStrand(B.algae, a, Math.min(rr(0.45, 1.7), a[1] - 0.05), rr(0.07, 0.16), rr(0, TAU), O.mobile ? 3 : 5, false);
    }
    // 沙面上的海带
    const nK = O.mobile ? 9 : 26;
    for (let i = 0; i < nK; i++) {
      const side = rnd() < 0.65 ? 1 : -1;
      const x = rr(-13, 12), z = side > 0 ? rr(6.9, 10.5) : rr(-10.5, -3.4);
      algaeStrand(B.algae, [x, 0, z], rr(0.9, 2.3), rr(0.1, 0.22), rr(0, TAU), O.mobile ? 4 : 6, true);
    }
  }

  // ---------- 散落残骸（沙面） ----------
  function buildDebris(B, O) {
    const n = O.mobile ? 8 : 26;
    for (let i = 0; i < n; i++) {
      const side = rnd() < 0.62 ? 1 : -1;
      let x = rr(-13.5, 13.0);
      const z = side > 0 ? rr(6.9, 9.8) : rr(-9.0, -3.4);
      if (side < 0 && x < 6.5 && x > -9.5) continue;
      if (side > 0 && x > -5.5 && x < 4.6) x += 8.6;   // 避开倒桅/破帆那一片
      const ang = rr(0, TAU), len = rr(1.2, 3.4), w = rr(0.25, 0.45), h = rr(0.07, 0.14);
      beam(B.hull, [x, 0.03 + rr(0, 0.06), z], [x + Math.cos(ang) * len, 0.02 + rr(0, 0.05) + rr(-0.05, 0.25), z + Math.sin(ang) * len],
        w, h, [len / 4.4, 0.25], [rnd() * 4, rnd() * 0.75]);
    }
    for (let i = 0; i < (O.mobile ? 2 : 5); i++) {
      const x = rr(-11, 11), z = rr(7.0, 9.2), ang = rr(0, TAU), len = rr(1.4, 2.6);
      beam(B.rib, [x, 0.1, z], [x + Math.cos(ang) * len, 0.08, z + Math.sin(ang) * len], 0.26, 0.26, [len / 1.8, 0.33], [rnd(), 0]);
    }
  }

  // ---------- 碰撞圆柱（纯数值，不依赖建模型）----------
  // 与 group 当地坐标一致（已按横倾/下沉换算）：10 段船体 + 主桅 + 前/后桅断桩 + 倒桅 4 点，共 17 个。
  // buildWreck 与 zones.js 的 glb 沉船接入共用同一套 → 换模型不改碰撞。
  DSF.wreckSolids = function () {
    const rd = (v) => +v.toFixed(2);
    const solids = [];
    for (const x of [-14.3, -12.4, -10.4, -7.8, -4.4, -1.0, 2.4, 5.8, 8.8, 11.4]) {
      const s = sX(x);
      const pl = RW(x, sheerY(s), -halfBeam(s)), pr = RW(x, sheerY(s), halfBeam(s));
      solids.push({ x: rd(x), z: rd((pl[2] + pr[2]) / 2), r: rd(Math.abs(pr[2] - pl[2]) / 2), top: rd(Math.max(pl[1], pr[1])) });
    }
    const mb = [-1.0, 3.2, 0], mt = [-1.55, 11.0, 0];           // 主桅基座/顶（与 buildMasts 一致）
    const mbase = RW(mb[0], mb[1], 0), mtop = RW(mt[0], mt[1] - 0.4, 0);
    solids.push({ x: rd(mbase[0]), z: rd(mbase[2]), r: 0.8, top: rd(mtop[1]) });
    const fmb = RW(8.42, 4.5, 0);
    solids.push({ x: rd(fmb[0]), z: rd(fmb[2]), r: 0.6, top: rd(RW(8.35, 6.5, 0)[1]) });
    const mzb = RW(-11.7, 6.0, 0);
    solids.push({ x: rd(mzb[0]), z: rd(mzb[2]), r: 0.5, top: rd(RW(-11.65, 7.7, 0)[1]) });
    // 倒下的主桅上段：断口 T → 埋沙点 Bf=[-0.4,0.12,9.3] 取 4 点
    const T = RW(mt[0] - 0.02, mt[1] - 0.2, 0.1), Bf = [-0.4, 0.12, 9.3];
    const dx = Bf[0] - T[0], dy = Bf[1] - T[1], dz = Bf[2] - T[2];
    for (const tt of [0.2, 0.45, 0.7, 0.9]) {
      solids.push({ x: rd(T[0] + dx * tt), z: rd(T[2] + dz * tt), r: 0.55, top: rd(T[1] + dy * tt + 0.3) });
    }
    return solids;
  };

  // ---------- 组装 ----------
  DSF.buildWreck = function (opts) {
    opts = opts || {};
    const t0 = (typeof performance !== 'undefined' && performance.now) ? performance.now() : Date.now();
    _seed = 20261218;
    const O = { mobile: !!opts.mobile };
    const T = getTextures();
    const B = { hull: new Bag(), rib: new Bag(), deck: new Bag(), metal: new Bag(), sail: new Bag(), loose: new Bag(), rope: new Bag(), shell: new Bag(), algae: new Bag(), glass: new Bag() };

    buildHullPlanks(B, O);
    buildKeelStem(B);
    buildRibs(B, O);
    buildDecks(B, O);
    buildTransom(B, O);
    buildCapRail(B);
    buildScuppers(B);
    buildRails(B, O);
    const mk = buildMasts(B, O);
    const piv = buildSails(B, O, mk);
    buildRopes(B, O, mk);
    buildAnchor(B, O);
    buildCannons(B, O);
    buildProps(B, O);
    buildFouling(B, O);
    buildDebris(B, O);

    // 清理：去掉退化/非有限顶点（保险）
    let nanRemoved = 0;
    for (const k in B) {
      const bag = B[k];
      for (let i = bag.p.length / 9 - 1; i >= 0; i--) {
        let bad = false;
        for (let j = 0; j < 9; j++) if (!isFinite(bag.p[i * 9 + j])) { bad = true; break; }
        if (!bad) for (let j = 0; j < 9; j++) if (!isFinite(bag.n[i * 9 + j])) { bad = true; break; }
        if (bad) {
          bag.p.splice(i * 9, 9); bag.n.splice(i * 9, 9); bag.u.splice(i * 6, 6); nanRemoved++;
        }
      }
    }

    const matHull = new THREE.MeshStandardMaterial({ map: T.hull.map, bumpMap: T.hull.bump, bumpScale: 0.05, roughness: 0.93, metalness: 0.03, side: THREE.DoubleSide });
    const matRib = new THREE.MeshStandardMaterial({ map: T.rib.map, bumpMap: T.rib.bump, bumpScale: 0.04, roughness: 0.95, metalness: 0.02, side: THREE.DoubleSide });
    const matDeck = new THREE.MeshStandardMaterial({ map: T.deck.map, bumpMap: T.deck.bump, bumpScale: 0.04, roughness: 0.94, metalness: 0.02, side: THREE.DoubleSide });
    const matMetal = new THREE.MeshStandardMaterial({ map: T.metal.map, bumpMap: T.metal.bump, bumpScale: 0.03, roughness: 0.72, metalness: 0.15, side: THREE.DoubleSide });
    const matSail = new THREE.MeshStandardMaterial({ map: T.sail.map, bumpMap: T.sail.bump, bumpScale: 0.03, roughness: 0.96, metalness: 0.0, side: THREE.DoubleSide, transparent: true, opacity: 0.88, alphaTest: 0.22 });
    const matRope = new THREE.MeshStandardMaterial({ map: T.rope.map, bumpMap: T.rope.bump, bumpScale: 0.02, roughness: 0.95, metalness: 0.0 });
    const matShell = new THREE.MeshStandardMaterial({ map: T.shell.map, roughness: 0.85, metalness: 0.02, side: THREE.DoubleSide });
    const matAlgae = new THREE.MeshStandardMaterial({ map: T.algae.map, roughness: 0.9, metalness: 0.0, side: THREE.DoubleSide });
    const matGlass = new THREE.MeshStandardMaterial({ color: 0x0c1e20, roughness: 0.25, metalness: 0.1 });

    const group = new THREE.Group();
    group.name = 'wreck';
    let tris = 0, meshes = 0;
    const triCounts = {};
    const mkMesh = (bag, mat, name, parent) => {
      if (!bag.p.length) return null;
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(bag.p), 3));
      g.setAttribute('normal', new THREE.BufferAttribute(new Float32Array(bag.n), 3));
      g.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(bag.u), 2));
      g.computeBoundingBox(); g.computeBoundingSphere();
      const m = new THREE.Mesh(g, mat);
      m.name = name;
      (parent || group).add(m);
      const tc = bag.p.length / 9;
      tris += tc; meshes++; triCounts[name] = tc;
      return m;
    };
    mkMesh(B.hull, matHull, 'wreckWood');
    mkMesh(B.rib, matRib, 'wreckTimber');
    mkMesh(B.deck, matDeck, 'wreckDeck');
    mkMesh(B.metal, matMetal, 'wreckMetal');
    mkMesh(B.sail, matSail, 'wreckSail');
    mkMesh(B.rope, matRope, 'wreckRope');
    mkMesh(B.shell, matShell, 'wreckShell');
    mkMesh(B.algae, matAlgae, 'wreckAlgae');
    mkMesh(B.glass, matGlass, 'wreckGlass');
    const pivot = new THREE.Group();
    pivot.name = 'wreckLoosePivot';
    pivot.position.copy(piv);
    group.add(pivot);
    mkMesh(B.loose, matSail, 'wreckLooseSail', pivot);

    function update(t) {
      t = t || 0;
      pivot.rotation.z = Math.sin(t * 0.62) * 0.035 + Math.sin(t * 1.13 + 0.7) * 0.012;
      pivot.rotation.x = Math.sin(t * 0.47 + 1.1) * 0.05;
      pivot.rotation.y = Math.sin(t * 0.39 + 0.3) * 0.03;
    }

    // 碰撞近似：竖直圆柱（与 group 当地坐标一致）；与 DSF.wreckSolids 同源（glb 沉船接入也用它）
    const solids = DSF.wreckSolids();
    const rd = (v) => +v.toFixed(2);

    group.updateMatrixWorld(true);
    const box = new THREE.Box3().setFromObject(group);
    const t1 = (typeof performance !== 'undefined' && performance.now) ? performance.now() : Date.now();
    return {
      group: group, solids: solids, update: update, tris: tris,
      diag: { meshes: meshes, triCounts: triCounts, nanRemoved: nanRemoved, ms: Math.round(t1 - t0), mobile: O.mobile,
        box: { min: box.min.toArray().map(rd), max: box.max.toArray().map(rd) } }
    };
  };
})();
