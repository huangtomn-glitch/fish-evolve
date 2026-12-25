// 深海捕鱼 · 鱼群（写实版）：真鱼体型（车削体）、鳞片贴图、背深腹浅的保护色、半透明鳍
window.DSF = window.DSF || {};
(function () {
  'use strict';

  // ---------- 共享几何 ----------
  const U = {
    sph: new THREE.SphereGeometry(1, 20, 14),
    dome: new THREE.SphereGeometry(1, 20, 10, 0, Math.PI * 2, 0, Math.PI / 2),
    cone: new THREE.ConeGeometry(1, 1, 10),
    cyl: new THREE.CylinderGeometry(1, 1, 1, 8),
    box: new THREE.BoxGeometry(1, 1, 1),
    ring: (() => { const g = new THREE.TorusGeometry(1, 0.2, 6, 22); g.rotateY(Math.PI / 2); return g; })(),
  };

  function instanced(geo, mat, items) {
    const m = new THREE.InstancedMesh(geo, mat, items.length);
    const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), e = new THREE.Euler(), p = new THREE.Vector3(), sc = new THREE.Vector3();
    items.forEach((it, i) => {
      p.set(it.p[0], it.p[1], it.p[2]);
      e.set(it.r ? it.r[0] : 0, it.r ? it.r[1] : 0, it.r ? it.r[2] : 0);
      q.setFromEuler(e); sc.set(it.s[0], it.s[1], it.s[2]);
      m4.compose(p, q, sc); m.setMatrixAt(i, m4);
    });
    m.instanceMatrix.needsUpdate = true;
    return m;
  }
  const LOW = /Android|iPhone|iPad|Mobile/i.test(navigator.userAgent) && !/Macintosh/.test(navigator.userAgent);
  const SEG_N = LOW ? 56 : 72, SEG_R = LOW ? 24 : 30;
  const clamp01 = (v) => v < 0 ? 0 : v > 1 ? 1 : v;
  const sstep = (a, b, x) => { const t = clamp01((x - a) / (b - a)); return t * t * (3 - 2 * t); };
  function hash(x, y) { const h = Math.sin(x * 127.1 + y * 311.7) * 43758.5453123; return h - Math.floor(h); }
  function noise2(x, y) {
    const ix = Math.floor(x), iy = Math.floor(y), fx = x - ix, fy = y - iy;
    const ux = fx * fx * (3 - 2 * fx), uy = fy * fy * (3 - 2 * fy);
    return (hash(ix, iy) * (1 - ux) + hash(ix + 1, iy) * ux) * (1 - uy) + (hash(ix, iy + 1) * (1 - ux) + hash(ix + 1, iy + 1) * ux) * uy;
  }

  // ---------- 鳍的形状（单位坐标，根部在原点） ----------
  function shapeG(pts, axis) {
    const s = new THREE.Shape();
    s.moveTo(pts[0][0], pts[0][1]);
    for (let i = 1; i < pts.length; i++) s.lineTo(pts[i][0], pts[i][1]);
    s.closePath();
    const g = new THREE.ShapeGeometry(s);
    g.computeBoundingBox();
    const bb = g.boundingBox, uv = g.attributes.uv, pos = g.attributes.position;
    // UV：v 从鳍根（0）指到鳍尖（1），u 沿鳍根方向 —— 纹理里的“鳍条”就是沿 v 的细线
    let maxAbs = 1e-5;
    for (let i = 0; i < pos.count; i++) {
      const v = axis === 'x' ? -pos.getX(i) : pos.getY(i);
      if (v > maxAbs) maxAbs = v;
    }
    for (let i = 0; i < uv.count; i++) {
      const x = pos.getX(i), y = pos.getY(i);
      const v = axis === 'x' ? -x / maxAbs : y / maxAbs;
      const u = axis === 'x' ? (y - bb.min.y) / Math.max(1e-5, bb.max.y - bb.min.y) : (x - bb.min.x) / Math.max(1e-5, bb.max.x - bb.min.x);
      uv.setXY(i, u, Math.min(1, Math.max(0, v)));
    }
    return g;
  }
  // 半透明鳍膜 + 鳍条
  function makeFinTexture() {
    const S = 256, c = document.createElement('canvas'); c.width = c.height = S;
    const x = c.getContext('2d');
    // 连续鳍膜（整片有膜，不再是分开的三角形 → 不会出现“梳子/百叶窗”的透空缝）
    const grad = x.createLinearGradient(0, S, 0, 0);
    grad.addColorStop(0, 'rgba(255,255,255,1.0)');
    grad.addColorStop(0.55, 'rgba(255,255,255,0.95)');
    grad.addColorStop(1, 'rgba(255,255,255,0.84)');
    x.fillStyle = grad; x.fillRect(0, 0, S, S);
    // 鳍条：从鳍根向鳍尖放射的暗细线（真实鱼鳍的鳍条是略深色的骨条）+ 条的间隔处略亮
    const N = 24;
    for (let i = 0; i <= N; i++) {
      const u = i / N, px = u * S, tipX = S / 2 + (u - 0.5) * 22;
      x.strokeStyle = 'rgba(150,170,182,0.75)'; x.lineWidth = i % 3 === 0 ? 2.4 : 1.5;
      x.beginPath(); x.moveTo(px, S); x.lineTo(tipX, 0); x.stroke();
      x.strokeStyle = 'rgba(120,140,155,0.35)'; x.lineWidth = 0.9;
      x.beginPath(); x.moveTo(px + 3.5, S); x.lineTo(tipX + 3.5, 0); x.stroke();
    }
    const t = new THREE.CanvasTexture(c);
    t.wrapS = t.wrapT = THREE.ClampToEdgeWrapping;
    return t;
  }
  const FIN_TEX = makeFinTexture();
  // fixqa E-02：共享贴图登记（模板级贴图只上传一次；fishSys.remove() 只释放每鱼新建的克隆贴图，不动这些）
  const SHARED_TEX = new Set([FIN_TEX]);
  const FIN = {
    fork: shapeG([[0, 0.09], [-0.5, 0.48], [-0.92, 0.74], [-0.66, 0.24], [-0.55, 0], [-0.66, -0.24], [-0.92, -0.74], [-0.5, -0.48], [0, -0.09]], 'x'),
    crescent: shapeG([[0, 0.11], [-0.38, 0.6], [-0.95, 0.92], [-0.66, 0.3], [-0.52, 0], [-0.66, -0.3], [-0.95, -0.92], [-0.38, -0.6], [0, -0.11]], 'x'),
    sharkTail: shapeG([[0, 0.13], [-0.42, 0.62], [-0.9, 1.06], [-0.66, 0.42], [-0.55, 0], [-0.62, -0.34], [-0.78, -0.5], [-0.42, -0.1], [0, -0.1]], 'x'),
    round: shapeG([[0, 0.12], [-0.4, 0.42], [-0.72, 0.5], [-0.86, 0.2], [-0.8, 0], [-0.86, -0.2], [-0.72, -0.5], [-0.4, -0.42], [0, -0.12]], 'x'),
    long: shapeG([[0, 0.08], [-0.45, 0.5], [-1.15, 0.86], [-0.86, 0.3], [-0.62, 0], [-0.86, -0.3], [-1.15, -0.86], [-0.45, -0.5], [0, -0.08]], 'x'),
    dorsal: shapeG([[0, 0], [0.5, 0.02], [0.46, 0.36], [0.3, 0.58], [0.1, 0.46], [0.0, 0.2]], 'y'),
    dorsalTall: shapeG([[0, 0], [0.46, 0.03], [0.38, 0.5], [0.18, 0.86], [0.02, 0.45], [-0.04, 0.12]], 'y'),
    dorsalLong: shapeG([[0, 0], [0.62, 0.01], [0.56, 0.2], [0.36, 0.3], [0.14, 0.24], [0.0, 0.1]], 'y'),
    anal: shapeG([[0, 0], [0.42, 0.01], [0.36, 0.32], [0.2, 0.5], [0.02, 0.24]], 'y'),
    analLong: shapeG([[0, 0], [0.6, 0.01], [0.52, 0.2], [0.3, 0.3], [0.08, 0.2]], 'y'),
    pect: shapeG([[0, 0], [0.36, 0.14], [0.5, 0.44], [0.22, 0.6], [0.0, 0.3]], 'y'),
    pectLong: shapeG([[0, 0], [0.5, 0.1], [0.86, 0.4], [0.5, 0.5], [0.0, 0.28]], 'y'),
    pelvic: shapeG([[0, 0], [0.3, 0.12], [0.34, 0.36], [0.1, 0.4], [-0.04, 0.2]], 'y'),
    wing: shapeG([[0.5, 0], [0.18, 1.0], [-0.35, 1.18], [-0.62, 0.56], [-0.42, 0]], 'y'),
  };
  const WING_GEO = FIN.wing.clone().rotateX(Math.PI / 2);

  // ---------- 鳞片贴图（颜色 + 法线 + 粗糙度） ----------
  // 桌面 1024×512、手机 512×256（以前是 512² / 256²）。覆瓦状鳞片：每片有明暗/生长纹微差，
  // 叠细碎斑点与磨损（不是纯色块）；另烘一张粗糙度图（鳞心略光、鳞缘/磨损处更毛）→ 高光不再是一整片塑料膜。
  function makeScaleMaps(rows, cols) {
    const MOB = (typeof navigator !== 'undefined' && /Android|iPhone|iPad|iPod|Mobile/i.test(navigator.userAgent));
    const W = MOB ? 512 : 1024, H = MOB ? 256 : 512;      // 手机 512×256：生成快 4 倍、省内存
    const c = document.createElement('canvas'); c.width = W; c.height = H;
    const x = c.getContext('2d');
    x.fillStyle = '#c6c6c6'; x.fillRect(0, 0, W, H);
    const cw = W / cols, ch = H / rows;
    const sh = (v) => Math.max(0, Math.min(255, Math.round(v)));
    // 覆瓦状鳞片：从尾往头画，靠头的鳞片压住靠尾的 → 圆边朝尾
    for (let j = rows + 1; j >= -1; j--) {
      const off = (j & 1) ? 0.5 * cw : 0;
      for (let i = -1; i <= cols + 1; i++) {
        const cx = i * cw + off, cy = j * ch;
        const hs = hash(i * 1.37 + 3.1, j * 2.11 + 0.7);       // 每片鳞的明暗个体差
        const hs2 = hash(i * 0.71 + 11.3, j * 1.93 + 5.1);      // 每片鳞的生长纹/光泽个体差
        const k = 0.93 + 0.10 * hs;
        const hi = sh(255 * k), md = sh(238 * k), md2 = sh(204 * k), lo = sh((166 + 18 * hs2) * k);
        const g = x.createRadialGradient(cx + cw * 0.10 * (hs2 - 0.5), cy - ch * 0.52, Math.max(1, cw * 0.14), cx, cy - ch * 0.10, ch * 1.42);
        g.addColorStop(0, 'rgb(' + hi + ',' + hi + ',' + hi + ')');
        g.addColorStop(0.42, 'rgb(' + md + ',' + md + ',' + md + ')');
        g.addColorStop(0.78, 'rgb(' + md2 + ',' + md2 + ',' + md2 + ')');
        g.addColorStop(1, 'rgb(' + lo + ',' + lo + ',' + lo + ')');
        x.fillStyle = g;
        x.beginPath();
        x.moveTo(cx - cw * 0.66, cy - ch * 1.0);
        x.quadraticCurveTo(cx - cw * 0.66, cy + ch * 0.62, cx, cy + ch * 0.92);
        x.quadraticCurveTo(cx + cw * 0.66, cy + ch * 0.62, cx + cw * 0.66, cy - ch * 1.0);
        x.closePath(); x.fill();
        // 鳞片游离缘暗线（叠压阴影缝）
        x.strokeStyle = 'rgba(72,72,74,' + (0.28 + 0.20 * hs).toFixed(3) + ')';
        x.lineWidth = Math.max(1.1, cw * 0.06);
        x.beginPath();
        x.moveTo(cx - cw * 0.64, cy - ch * 0.5);
        x.quadraticCurveTo(cx - cw * 0.5, cy + ch * 0.62, cx, cy + ch * 0.92);
        x.quadraticCurveTo(cx + cw * 0.5, cy + ch * 0.62, cx + cw * 0.64, cy - ch * 0.5);
        x.stroke();
        // 部分鳞片：细生长纹（同心弧，一暗一亮）+ 鳞心一点亮
        if (hs2 > 0.42) {
          x.strokeStyle = 'rgba(108,110,112,0.24)'; x.lineWidth = Math.max(1, cw * 0.035);
          x.beginPath(); x.arc(cx, cy - ch * 0.72, ch * 0.84, Math.PI * 0.16, Math.PI * 0.84); x.stroke();
          x.strokeStyle = 'rgba(255,255,255,0.20)';
          x.beginPath(); x.arc(cx, cy - ch * 0.70, ch * 0.60, Math.PI * 0.22, Math.PI * 0.78); x.stroke();
        }
      }
    }
    // 细碎斑点（深/浅小点）+ 磨损：体表不是纯色块，近看有皮肉颗粒
    const nSp = MOB ? 1500 : 3800;
    for (let n = 0; n < nSp; n++) {
      const px = hash(n * 0.173 + 1.7, n * 0.311 + 0.9) * W, py = hash(n * 0.291 + 4.2, n * 0.113 + 2.3) * H;
      const rr = (0.5 + hash(n * 0.7, n * 1.3) * 1.7) * (MOB ? 0.75 : 1);
      const dark = hash(n * 1.1, n * 2.9) > 0.42;
      x.fillStyle = dark ? 'rgba(52,54,58,' + (0.10 + 0.16 * hash(n, 3.3)).toFixed(3) + ')' : 'rgba(255,255,255,' + (0.07 + 0.12 * hash(n, 5.1)).toFixed(3) + ')';
      x.beginPath(); x.arc(px, py, rr, 0, Math.PI * 2); x.fill();
    }
    // 磨损：几道很淡的短划痕
    for (let n = 0; n < 26; n++) {
      const px = hash(n * 2.3 + 0.4, n * 1.1 + 7.7) * W, py = hash(n * 0.9 + 5.2, n * 2.7 + 1.3) * H;
      const an = (hash(n * 1.7, n * 0.3) - 0.5) * 0.8, len = (6 + hash(n, 9.1) * 20) * (MOB ? 0.7 : 1);
      x.strokeStyle = 'rgba(236,236,232,' + (0.10 + 0.10 * hash(n, 2.2)).toFixed(3) + ')'; x.lineWidth = 1;
      x.beginPath(); x.moveTo(px, py); x.lineTo(px + Math.cos(an) * len, py + Math.sin(an) * len); x.stroke();
    }
    const map = new THREE.CanvasTexture(c);
    map.wrapS = map.wrapT = THREE.RepeatWrapping;
    map.anisotropy = 8;
    if ('colorSpace' in map) map.colorSpace = THREE.SRGBColorSpace;

    // 粗糙度图（线性灰阶）：每片鳞粗糙度不同，鳞心略光滑、鳞缘更毛，再叠一层细噪 → 高光被打散
    const rc = document.createElement('canvas'); rc.width = W; rc.height = H;
    const rx = rc.getContext('2d');
    rx.fillStyle = '#d6d6d6'; rx.fillRect(0, 0, W, H);
    for (let j = rows + 1; j >= -1; j--) {
      const off = (j & 1) ? 0.5 * cw : 0;
      for (let i = -1; i <= cols + 1; i++) {
        const cx = i * cw + off, cy = j * ch;
        const hv = 0.80 + 0.18 * hash(i * 1.9 + 4.4, j * 1.3 + 8.2);
        const hi = sh(255 * Math.min(1, hv + 0.06)), lo = sh(255 * Math.max(0, hv - 0.12));
        const g = rx.createRadialGradient(cx, cy - ch * 0.5, cw * 0.2, cx, cy - ch * 0.05, ch * 1.3);
        g.addColorStop(0, 'rgb(' + hi + ',' + hi + ',' + hi + ')');
        g.addColorStop(0.72, 'rgb(' + lo + ',' + lo + ',' + lo + ')');
        g.addColorStop(1, 'rgb(' + lo + ',' + lo + ',' + lo + ')');
        rx.fillStyle = g;
        rx.beginPath();
        rx.moveTo(cx - cw * 0.66, cy - ch * 1.0);
        rx.quadraticCurveTo(cx - cw * 0.66, cy + ch * 0.62, cx, cy + ch * 0.92);
        rx.quadraticCurveTo(cx + cw * 0.66, cy + ch * 0.62, cx + cw * 0.66, cy - ch * 1.0);
        rx.closePath(); rx.fill();
      }
    }
    const nR = MOB ? 900 : 2200;
    for (let n = 0; n < nR; n++) {
      const px = hash(n * 0.31 + 9.1, n * 0.73 + 2.2) * W, py = hash(n * 0.57 + 1.4, n * 0.19 + 6.8) * H;
      const rr = 0.6 + hash(n * 1.9, n * 0.4) * 1.8;
      rx.fillStyle = hash(n * 2.3, n * 1.2) > 0.5 ? 'rgba(255,255,255,0.18)' : 'rgba(118,118,118,0.20)';
      rx.beginPath(); rx.arc(px, py, rr, 0, Math.PI * 2); rx.fill();
    }
    const roughMap = new THREE.CanvasTexture(rc);
    roughMap.wrapS = roughMap.wrapT = THREE.RepeatWrapping;
    roughMap.anisotropy = 4;

    // 法线图：明度梯度求（按贴图尺寸归一 → 桌面/手机法线斜率一致）
    const img = x.getImageData(0, 0, W, H).data;
    const nc = document.createElement('canvas'); nc.width = W; nc.height = H;
    const nx = nc.getContext('2d'), nimg = nx.createImageData(W, H);
    const Hf = (i, j) => img[((((j % H) + H) % H) * W + (((i % W) + W) % W)) * 4] / 255;
    const kx = 2.2 * W / 512, ky = 2.2 * H / 512;
    for (let j = 0; j < H; j++) for (let i = 0; i < W; i++) {
      const dx = (Hf(i + 1, j) - Hf(i - 1, j)) * kx, dy = (Hf(i, j + 1) - Hf(i, j - 1)) * ky;
      const len = Math.sqrt(dx * dx + dy * dy + 1);
      const p = (j * W + i) * 4;
      nimg.data[p] = (-dx / len * 0.5 + 0.5) * 255;
      nimg.data[p + 1] = (dy / len * 0.5 + 0.5) * 255;
      nimg.data[p + 2] = (1 / len * 0.5 + 0.5) * 255;
      nimg.data[p + 3] = 255;
    }
    nx.putImageData(nimg, 0, 0);
    const normalMap = new THREE.CanvasTexture(nc);
    normalMap.wrapS = normalMap.wrapT = THREE.RepeatWrapping;
    normalMap.anisotropy = 8;
    return { map, normalMap, roughMap };
  }
  const SCALES = { fine: makeScaleMaps(34, 88), mid: makeScaleMaps(24, 64), large: makeScaleMaps(14, 40) };
  for (const k in SCALES) { SHARED_TEX.add(SCALES[k].map); SHARED_TEX.add(SCALES[k].normalMap); SHARED_TEX.add(SCALES[k].roughMap); }

  // ---------- 去卡通化：自然动物色 + 写实材质参数 ----------
  // 饱和度 ×0.85、明度 ×0.965：过橙/过饱和的体色往自然动物色收，白/黑与各鱼种花纹保留
  function natHex(hex, sat, lum) {
    sat = sat === undefined ? 0.85 : sat; lum = lum === undefined ? 0.965 : lum;
    const r = (hex >> 16) & 255, g = (hex >> 8) & 255, b = hex & 255;
    const L = 0.2126 * r + 0.7152 * g + 0.0722 * b;
    const R = Math.max(0, Math.min(255, Math.round((L + (r - L) * sat) * lum)));
    const G = Math.max(0, Math.min(255, Math.round((L + (g - L) * sat) * lum)));
    const B = Math.max(0, Math.min(255, Math.round((L + (b - L) * sat) * lum)));
    return (R << 16) | (G << 8) | B;
  }
  // '#rrggbb' / 0xrrggbb → 按系数变暗（眼贴图用）
  function shadeHex(hex, k) {
    const n = typeof hex === 'string' ? parseInt(hex.slice(1), 16) : hex;
    const r = Math.max(0, Math.min(255, Math.round(((n >> 16) & 255) * k)));
    const g = Math.max(0, Math.min(255, Math.round(((n >> 8) & 255) * k)));
    const b = Math.max(0, Math.min(255, Math.round((n & 255) * k)));
    return 'rgb(' + r + ',' + g + ',' + b + ')';
  }
  // 鱼体粗糙度：夹到 0.53~0.62（再乘 roughMap 平均 0.856 → 实际约 0.45~0.53）；金属度 ≤0.05
  const bodyRough = (v, d) => Math.max(0.53, Math.min(0.62, v === undefined ? d : v));
  const bodyMetal = (v, d) => Math.min(0.05, v === undefined ? d : v);

  // ---------- 光晕 ----------
  function glowTexture() {
    const c = document.createElement('canvas'); c.width = 128; c.height = 128;
    const x = c.getContext('2d');
    const g = x.createRadialGradient(64, 64, 0, 64, 64, 64);
    g.addColorStop(0, 'rgba(255,255,255,1)'); g.addColorStop(0.35, 'rgba(180,240,255,0.55)'); g.addColorStop(1, 'rgba(255,255,255,0)');
    x.fillStyle = g; x.fillRect(0, 0, 128, 128);
    return new THREE.CanvasTexture(c);
  }
  const GLOW_TEX = glowTexture();
  SHARED_TEX.add(GLOW_TEX);
  function glowSprite(hex, size, opacity) {
    const m = new THREE.SpriteMaterial({ map: GLOW_TEX, color: hex, blending: THREE.AdditiveBlending, transparent: true, depthWrite: false, opacity: opacity === undefined ? 0.8 : opacity });
    const s = new THREE.Sprite(m); s.scale.setScalar(size); return s;
  }

  // ---------- 鱼体：车削流线型躯干 ----------
  function fishProfile(o, n) {
    const pts = [], N = n || SEG_N;
    for (let i = 0; i <= N; i++) {
      const s = i / N;
      let r;
      if (s > o.maxPos) {
        const k = (s - o.maxPos) / (1 - o.maxPos);
        r = Math.pow(Math.cos(k * Math.PI / 2), o.nosePow);
      } else {
        const k = s / o.maxPos;
        r = o.peduncle + (1 - o.peduncle) * Math.pow(Math.sin(k * Math.PI / 2), o.tailPow);
      }
      pts.push(new THREE.Vector2(Math.max(0.004, r), s));
    }
    return pts;
  }
  function makeBodyGeo(o) {
    const L = o.L, H = o.H, W = o.W;
    const lathe = new THREE.LatheGeometry(fishProfile(o.profile, SEG_N), SEG_R);
    lathe.rotateZ(-Math.PI / 2);          // 轴 → +x（尾在 0、吻在 L）
    lathe.scale(L, H / 2, W / 2);          // 先按真实尺寸缩放（x=L，侧扁的椭圆截面）
    lathe.translate(-L / 2, 0, 0);         // 再居中：吻 +L/2，尾 -L/2
    // 背腹不对称：背隆起、腹部略收，截面上窄下宽（不再是一个上下对称的椭球 → 脱离“玩具感”）
    {
      const pp = lathe.attributes.position;
      for (let i = 0; i < pp.count; i++) {
        const y = pp.getY(i), z = pp.getZ(i);
        if (y > 0) pp.setY(i, y * 1.13); else pp.setY(i, y * 0.9);
        const k = 1 + (y > 0 ? -0.09 : 0.07) * Math.min(1, Math.abs(y) / (H * 0.5));
        pp.setZ(i, z * k);
      }
    }
    lathe.computeVertexNormals();
    // 保证法线朝外（车削体点序不同会让整个鱼身变成背面 → 发黑）
    {
      const p0 = lathe.attributes.position, n0 = lathe.attributes.normal;
      let score = 0;
      for (let i = 0; i < p0.count; i += 5) score += n0.getY(i) * p0.getY(i) + n0.getZ(i) * p0.getZ(i);
      if (score < 0) {
        const idx = lathe.index;
        if (idx) { for (let i = 0; i < idx.count; i += 3) { const a = idx.getX(i), c = idx.getX(i + 2); idx.setX(i, a); idx.setX(i + 2, c); } idx.needsUpdate = true; }
        lathe.computeVertexNormals();
      }
    }
    const pos = lathe.attributes.position, cnt = pos.count;
    const cols = new Float32Array(cnt * 3);
    const cBack = new THREE.Color(o.back), cMid = new THREE.Color(o.mid), cBelly = new THREE.Color(o.belly), tmp = new THREE.Color();
    for (let i = 0; i < cnt; i++) {
      const x = pos.getX(i), y = pos.getY(i), z = pos.getZ(i);
      const ny = y / (H * 0.5), sx = x / L + 0.5;
      tmp.copy(cBelly);
      tmp.lerp(cMid, sstep(-0.72, -0.08, ny));
      tmp.lerp(cBack, sstep(-0.05, 0.55, ny));
      if (o.pattern) {
        const pc = o.pattern(sx, ny, z / (W * 0.5));
        if (pc) tmp.lerp(pc.c, pc.m !== undefined ? pc.m : 1);
      }
      if (o.gill !== false && sx > o.gillX && sx < o.gillX + 0.03 && Math.abs(ny) < 0.66) tmp.multiplyScalar(o.gillDark || 0.58);
      if (o.gill !== false && sx > o.gillX + 0.03 && sx < o.gillX + 0.048 && Math.abs(ny) < 0.6) tmp.multiplyScalar(1.08);
      if (o.mouth !== false && sx > 0.855) {                                                  // 嘴：从吻尖向后下方弯的嘴缝（上唇略亮、缝内暗）
        const my = -0.10 - 0.30 * Math.min(1, (sx - 0.855) / 0.145);
        const d = Math.abs(ny - my);
        if (d < 0.045) tmp.multiplyScalar(0.42 + 0.58 * (d / 0.045));
        else if (ny > my && ny < my + 0.12) tmp.multiplyScalar(1.07);
      }
      if (o.lateral !== false && Math.abs(ny - 0.02) < 0.015 && sx > 0.2 && sx < 0.86) tmp.multiplyScalar(0.9);
      cols[i * 3] = tmp.r; cols[i * 3 + 1] = tmp.g; cols[i * 3 + 2] = tmp.b;
    }
    lathe.setAttribute('color', new THREE.BufferAttribute(cols, 3));
    return lathe;
  }
  function swimify(mat, shared, phase, freq, amp, L) {
    const uFreq = { value: freq };
    mat.userData.swimFreq = uFreq;      // 让 spawn 时可以把游动频率对齐尾鳍拍频
    const uPhase = { value: phase }; const uAmp = { value: amp };
    mat.userData.swim = { amp: amp, L: L, phase: uPhase, ampU: uAmp };
    mat.onBeforeCompile = (shader) => {
      shader.uniforms.uTime = shared.uTime;
      shader.uniforms.uPhase = uPhase;
      shader.uniforms.uFreq = uFreq;
      shader.uniforms.uAmp = uAmp;
      shader.uniforms.uLen = { value: L };
      shader.vertexShader = 'uniform float uTime;\nuniform float uPhase;\nuniform float uFreq;\nuniform float uAmp;\nuniform float uLen;\nvarying vec3 vWPosF;\n' + shader.vertexShader.replace('#include <begin_vertex>', [
        '#include <begin_vertex>',
        // 真鱼游动 = 身体左右(S 形)摆动：波从头(前)向尾(后)传递，幅度向尾端逐渐放大，头部几乎不动
        'float swimU = clamp(transformed.x / uLen + 0.5, 0.0, 1.0);',            // 0 尾尖 → 1 吻
        'float swimEnv = 0.03 + 0.97 * pow(1.0 - swimU, 1.9);',                  // 幅度向尾端放大（头几乎不动）
        'float swimPh = uTime * uFreq + uPhase + swimU * 2.9;',                  // 波从头向尾传递
        'float s1 = sin(swimPh);',
        'float tailK = pow(swimEnv, 1.7);',                                      // 尾部权重
        'transformed.z += s1 * uAmp * 5.2 * swimEnv;',                           // 身体左右 S 形摆动（真鱼推进，俯视/侧视都可见）
        'transformed.y += sin(swimPh + 1.15) * uAmp * 3.5 * swimEnv;',           // 同一列波在竖直方向的分量（侧面也看得见的 S 形起伏）
        'transformed.y += sin(swimPh * 2.0 + 0.6) * uAmp * 2.4 * tailK;',        // 尾鳍快速拍打（尾端更大）
        'transformed.x -= abs(s1) * uAmp * 1.0 * tailK * uLen * 0.2;',           // 摆到最侧时尾部略向前收（身体投影缩短，更像真鱼）
        'vWPosF = (modelMatrix * vec4(transformed, 1.0)).xyz;'
      ].join('\n'));
      // 鱼身/鳍上叠加水下焦散光网（随时间流动的亮斑），让所有鱼看起来更“在水里”、不像塑料
      shader.fragmentShader = 'uniform float uTime;\nvarying vec3 vWPosF;\n' + shader.fragmentShader
        .replace('#include <color_fragment>', [
          '#include <color_fragment>',
          '{',
          '  float ca1 = sin(vWPosF.x * 1.37 + vWPosF.y * 0.71 + uTime * 0.62 + sin(vWPosF.z * 1.1 + uTime * 0.37) * 1.7);',
          '  float ca2 = sin(vWPosF.z * 1.53 - vWPosF.y * 0.83 - uTime * 0.51 + sin(vWPosF.x * 1.2 + uTime * 0.43) * 1.5);',
          '  float ca = smoothstep(0.45, 1.0, ca1 * ca2 * 0.5 + 0.5);',
          '  diffuseColor.rgb *= 1.0 + ca * 0.30;',
          '}'
        ].join('\n'));
    };
    mat.customProgramCacheKey = () => 'realfish-swim';
  }

  // ---------- 通用写实鱼 ----------
  function buildGeneric(o, shared) {
    const L = o.L, H = L * o.hr, W = L * o.wr;
    const root = new THREE.Group(), body = new THREE.Group();
    root.add(body);
    const mats = [];
    const sc = SCALES[o.scale || 'mid'];
    const map = sc.map.clone(); map.needsUpdate = true; map.repeat.set(o.repU || 1, o.repV || 1);
    const nmap = sc.normalMap.clone(); nmap.needsUpdate = true; nmap.repeat.set(o.repU || 1, o.repV || 1);
    const rmap = sc.roughMap.clone(); rmap.needsUpdate = true; rmap.repeat.set(o.repU || 1, o.repV || 1);
    const bodyMat = new THREE.MeshPhysicalMaterial({
      vertexColors: true, map, normalMap: nmap, roughnessMap: rmap, normalScale: new THREE.Vector2((o.bump || 0.6) * 0.5, (o.bump || 0.6) * 0.5),
      roughness: bodyRough(o.rough, 0.58), metalness: bodyMetal(o.metal, 0.03),
      clearcoat: 0.08, clearcoatRoughness: 0.7, envMapIntensity: 0.72, emissive: 0x000000, emissiveIntensity: 0,
      sheen: (typeof navigator !== 'undefined' && /Android|iPhone|iPad|iPod|Mobile/i.test(navigator.userAgent)) ? 0 : 0.30, sheenRoughness: 0.66, sheenColor: new THREE.Color(natHex(o.belly)),
    });
    bodyMat.userData.baseHex = 0; bodyMat.userData.baseEm = 0;
    mats.push(bodyMat);
    swimify(bodyMat, shared, o.phase, o.freq || 2.8, o.amp || 0.085, L);

    const finMat = new THREE.MeshPhysicalMaterial({
      color: o.fin, map: FIN_TEX, side: THREE.DoubleSide, transparent: true, opacity: o.finOp || 0.94, roughness: 0.55, metalness: 0.0,
      clearcoat: 0.12, envMapIntensity: 0.55, depthWrite: true, emissive: 0x000000,
    });
    finMat.userData.baseHex = 0; finMat.userData.baseEm = 0;
    mats.push(finMat);

    const geo = makeBodyGeo({ L, H, W, back: o.back, mid: o.mid, belly: o.belly, pattern: o.pattern, profile: o.profile, gillX: o.gillX, gillDark: o.gillDark, lateral: o.lateral, gill: o.gill });
    body.add(new THREE.Mesh(geo, bodyMat));

    const tail = new THREE.Mesh(o.tailShape || FIN.fork, finMat);
    tail.scale.set(L * (o.tailSX || 0.5), L * (o.tailSY || 0.45), 1);
    tail.position.set(-L * 0.47, o.tailY || 0, 0);
    body.add(tail);

    if (o.dorsal !== false) {
      const d = new THREE.Mesh(o.dorsalShape || FIN.dorsal, finMat);
      d.scale.set(L * (o.dorsalSX || 0.34), L * (o.dorsalSY || 0.24), 1);
      d.position.set(L * (o.dorsalX === undefined ? 0.02 : o.dorsalX), H * 0.44, 0);
      body.add(d);
      if (o.dorsal2) {
        const d2 = new THREE.Mesh(FIN.dorsal, finMat);
        d2.scale.set(L * 0.2, L * 0.16, 1);
        d2.position.set(-L * 0.36, H * 0.3, 0);
        body.add(d2);
      }
    }
    if (o.anal !== false) {
      const a = new THREE.Mesh(o.analShape || FIN.anal, finMat);
      a.scale.set(L * (o.analSX || 0.26), -L * (o.analSY || 0.18), 1);
      a.position.set(-L * (o.analX === undefined ? 0.28 : o.analX), -H * 0.42, 0);
      body.add(a);
    }
    const fins = [];
    if (o.pect !== false) {
      [-1, 1].forEach(s => {
        const p = new THREE.Mesh(o.pectShape || FIN.pect, finMat);
        p.scale.set(L * (o.pectS || 0.3), L * (o.pectS || 0.3), 1);
        p.position.set(L * 0.22, -H * 0.12, s * W * 0.42);
        p.rotation.y = s * 1.15; p.rotation.x = s * 0.25;
        body.add(p); fins.push(p);
      });
    }
    if (o.pelvic) {
      [-1, 1].forEach(s => {
        const p = new THREE.Mesh(FIN.pelvic, finMat);
        p.scale.set(L * 0.15, -L * 0.12, 1);
        p.position.set(L * 0.06, -H * 0.36, s * W * 0.2);
        p.rotation.y = s * 0.4; p.rotation.x = 0.35;
        body.add(p);
      });
    }
    // 眼睛：银色/金色虹膜 + 黑瞳 + 一点高光（小眼睛；虹膜压暗 + 金色环，整体再缩 15%）
    const eyeR = L * (o.eye || 0.026) * 0.73;
    const mIris = new THREE.MeshStandardMaterial({ color: new THREE.Color(o.iris || 0xc9cfd2).multiplyScalar(0.42), roughness: 0.32, metalness: 0.12, envMapIntensity: 0.8 });
    const mRing = new THREE.MeshStandardMaterial({ color: 0xb8872f, roughness: 0.3, metalness: 0.45, envMapIntensity: 1.0 });
    const mPupil = new THREE.MeshBasicMaterial({ color: 0x030507 });
    const mShine = new THREE.MeshBasicMaterial({ color: 0xffffff });
    mats.push(mIris, mRing);
    [-1, 1].forEach(s => {
      const zc = s * W * 0.345;
      const iris = new THREE.Mesh(U.sph, mIris);
      iris.scale.set(eyeR * 0.55, eyeR, eyeR); iris.position.set(L * 0.335, H * 0.09, zc); body.add(iris);
      const ring = new THREE.Mesh(U.sph, mRing);
      ring.scale.set(eyeR * 0.36, eyeR * 0.60, eyeR * 0.48); ring.position.set(L * 0.349, H * 0.09, zc + s * eyeR * 0.20); body.add(ring);
      const pu = new THREE.Mesh(U.sph, mPupil);
      pu.scale.set(eyeR * 0.30, eyeR * 0.46, eyeR * 0.48); pu.position.set(L * 0.352, H * 0.09, zc + s * eyeR * 0.34); body.add(pu);
      const gl = new THREE.Mesh(U.sph, mShine);
      gl.scale.setScalar(eyeR * 0.10); gl.position.set(L * 0.362, H * 0.118, zc + s * eyeR * 0.58); body.add(gl);
    });
    return { root, body, tail, fins, mats, len: L, H, W, bodyMat };
  }

  const C = (hex) => new THREE.Color(hex);
  function bandPattern(bands) {
    return (sx, ny) => {
      for (const b of bands) {
        const d = Math.abs(sx - b.x) / b.w;
        if (d < 1) return { c: b.c, m: b.m * (1 - sstep(0.75, 1.0, d)) };
      }
      return null;
    };
  }
  function spotPattern(c, m, thresh, region) {
    return (sx, ny) => {
      if (region && (ny < region[0] || ny > region[1] || sx < region[2] || sx > region[3])) return null;
      return noise2(sx * 22, ny * 22) > thresh ? { c, m } : null;
    };
  }
  function blend(a, b) {
    return (sx, ny) => {
      const r = a(sx, ny), s = b(sx, ny);
      if (r && s) return { c: r.c.clone().lerp(s.c, 0.5), m: Math.max(r.m, s.m) };
      return r || s;
    };
  }


  // ---------- 写实鱼种局部工具（G3：沙丁鱼/狮子鱼/河豚/鮟鱇/海鳗） ----------
  const EYE_G = new THREE.SphereGeometry(1, 10, 8);
  const SHINE_G = new THREE.SphereGeometry(1, 5, 4);
  const CONE_G = new THREE.ConeGeometry(1, 1, 6, 1, true);
  const DOT_G = new THREE.CircleGeometry(1, 6);
  const LANTERN_GLOW_G = new THREE.SphereGeometry(1, 8, 6);   // D 组：灯笼鱼发光点（核心 + 光晕共用）
  const profR = (s, p) => {
    if (s > p.maxPos) {
      const k = Math.min(1, Math.max(0, (s - p.maxPos) / (1 - p.maxPos)));
      return Math.pow(Math.cos(k * Math.PI / 2), p.nosePow);
    }
    const k = Math.min(1, Math.max(0, s / p.maxPos));
    return p.peduncle + (1 - p.peduncle) * Math.pow(Math.sin(k * Math.PI / 2), p.tailPow);
  };
  function mkStd(mats, color, rough, metal) {
    const m = new THREE.MeshStandardMaterial({ color: color, roughness: rough === undefined ? 0.5 : rough, metalness: metal || 0 });
    m.userData.baseHex = 0; m.userData.baseEm = 0; mats.push(m);
    return m;
  }
  // 把 +y 方向的圆锥（CONE_G）转到任意方向 n 的 Euler（XYZ）
  function axisEuler(nx, ny, nz) {
    const l = Math.hypot(nx, ny, nz) || 1; nx /= l; ny /= l; nz /= l;
    const rz = -Math.asin(Math.max(-1, Math.min(1, nx)));
    const rx = Math.atan2(nz, ny);
    return [rx, 0, rz];
  }
  // 与 makeBodyGeo 同样的车削体 + 顶点色，但可控制网格分辨率与顶点变形
  function bodyGeoRes(o, N, R) {
    const L = o.L, H = o.H, W = o.W;
    const lathe = new THREE.LatheGeometry(fishProfile(o.profile, N), R);
    lathe.rotateZ(-Math.PI / 2);
    lathe.scale(L, H / 2, W / 2);
    lathe.translate(-L / 2, 0, 0);
    {
      const pp = lathe.attributes.position;
      for (let i = 0; i < pp.count; i++) {
        const y = pp.getY(i), z = pp.getZ(i);
        if (y > 0) pp.setY(i, y * 1.13); else pp.setY(i, y * 0.9);
        const k = 1 + (y > 0 ? -0.09 : 0.07) * Math.min(1, Math.abs(y) / (H * 0.5));
        pp.setZ(i, z * k);
      }
    }
    if (o.deform) o.deform(lathe.attributes.position, L, H, W);
    lathe.computeVertexNormals();
    {
      const p0 = lathe.attributes.position, n0 = lathe.attributes.normal;
      let score = 0;
      for (let i = 0; i < p0.count; i += 5) score += n0.getY(i) * p0.getY(i) + n0.getZ(i) * p0.getZ(i);
      if (score < 0) {
        const idx = lathe.index;
        if (idx) { for (let i = 0; i < idx.count; i += 3) { const a = idx.getX(i), c = idx.getX(i + 2); idx.setX(i, a); idx.setX(i + 2, c); } idx.needsUpdate = true; }
        lathe.computeVertexNormals();
      }
    }
    const pos = lathe.attributes.position, cnt = pos.count;
    const cols = new Float32Array(cnt * 3);
    const cBack = new THREE.Color(o.back), cMid = new THREE.Color(o.mid), cBelly = new THREE.Color(o.belly), tmp = new THREE.Color();
    for (let i = 0; i < cnt; i++) {
      const x = pos.getX(i), y = pos.getY(i), z = pos.getZ(i);
      const ny = y / (H * 0.5), sx = x / L + 0.5;
      tmp.copy(cBelly);
      tmp.lerp(cMid, sstep(-0.72, -0.08, ny));
      tmp.lerp(cBack, sstep(-0.05, 0.55, ny));
      if (o.pattern) {
        const pc = o.pattern(sx, ny, z / (W * 0.5));
        if (pc) tmp.lerp(pc.c, pc.m !== undefined ? pc.m : 1);
      }
      if (o.gill !== false && o.gillX && sx > o.gillX && sx < o.gillX + 0.03 && Math.abs(ny) < 0.66) tmp.multiplyScalar(o.gillDark || 0.58);
      if (o.gill !== false && o.gillX && sx > o.gillX + 0.03 && sx < o.gillX + 0.048 && Math.abs(ny) < 0.6) tmp.multiplyScalar(1.08);
      if (o.mouth !== false && sx > 0.89 && ny < 0.0 && ny > -0.46) tmp.multiplyScalar(0.52);
      if (o.mouth !== false && sx > 0.855 && sx < 0.885 && ny < -0.02 && ny > -0.38) tmp.multiplyScalar(1.06);
      if (o.lateral !== false && Math.abs(ny - 0.02) < 0.015 && sx > 0.2 && sx < 0.86) tmp.multiplyScalar(0.9);
      cols[i * 3] = tmp.r; cols[i * 3 + 1] = tmp.g; cols[i * 3 + 2] = tmp.b;
    }
    lathe.setAttribute('color', new THREE.BufferAttribute(cols, 3));
    return lathe;
  }
  // 通用鱼体基底（材质/游动 shader/车削体），不含任何鳍与眼
  function fishBase(o, sh) {
    const L = o.L, H = L * o.hr, W = L * o.wr;
    const root = new THREE.Group(), body = new THREE.Group();
    root.add(body);
    const mats = [];
    const sc = SCALES[o.scale || 'mid'];
    const map = sc.map.clone(); map.needsUpdate = true; map.repeat.set(o.repU || 1, o.repV || 1);
    const nmap = sc.normalMap.clone(); nmap.needsUpdate = true; nmap.repeat.set(o.repU || 1, o.repV || 1);
    const rmap = sc.roughMap.clone(); rmap.needsUpdate = true; rmap.repeat.set(o.repU || 1, o.repV || 1);
    const bodyMat = new THREE.MeshPhysicalMaterial({
      vertexColors: true, map: map, normalMap: nmap, roughnessMap: rmap,
      normalScale: new THREE.Vector2(o.bump === undefined ? 0.5 : o.bump, o.bump === undefined ? 0.5 : o.bump),
      roughness: bodyRough(o.rough, 0.58), metalness: bodyMetal(o.metal, 0.03),
      clearcoat: o.clearcoat === undefined ? 0.06 : Math.min(0.08, o.clearcoat), clearcoatRoughness: 0.72,
      envMapIntensity: o.env === undefined ? 0.7 : o.env, emissive: 0x000000, emissiveIntensity: 0,
    });
    bodyMat.userData.baseHex = 0; bodyMat.userData.baseEm = 0;
    mats.push(bodyMat);
    const phase = o.phase === undefined ? Math.random() * 6.28 : o.phase;
    const freq = o.freq || 2.8, amp = o.amp || 0.08;
    swimify(bodyMat, sh, phase, freq, amp, L);
    const finMat = new THREE.MeshPhysicalMaterial({
      color: o.fin, map: FIN_TEX, side: THREE.DoubleSide, transparent: true, opacity: o.finOp === undefined ? 0.93 : o.finOp,
      roughness: 0.55, metalness: 0.0, clearcoat: 0.08, envMapIntensity: 0.5, depthWrite: true, emissive: 0x000000,
    });
    finMat.userData.baseHex = 0; finMat.userData.baseEm = 0;
    mats.push(finMat);
    if (o.swimFin) swimify(finMat, sh, phase, freq, amp, L);
    const geo = bodyGeoRes({
      L: L, H: H, W: W, back: o.back, mid: o.mid, belly: o.belly, pattern: o.pattern, profile: o.profile,
      gillX: o.gillX, gillDark: o.gillDark, lateral: o.lateral, gill: o.gill, mouth: o.mouth, deform: o.deform,
    }, o.segN || 46, o.segR || 16);
    body.add(new THREE.Mesh(geo, bodyMat));
    return { root: root, body: body, tail: null, fins: [], mats: mats, len: L, H: H, W: W, bodyMat: bodyMat, finMat: finMat, phase: phase, freq: freq, amp: amp };
  }
  // 由鳍根（basePts）与鳍尖（tipPts）两条折线构成的连续鳍膜（UV: u 沿鳍根, v 根→尖，与 FIN_TEX 对齐）
  function finFanGeo(basePts, tipPts) {
    const n = basePts.length;
    const pos = [], uv = [], idx = [];
    for (let i = 0; i < n; i++) { pos.push(basePts[i][0], basePts[i][1], 0); uv.push(n > 1 ? i / (n - 1) : 0, 0); }
    for (let i = 0; i < n; i++) { pos.push(tipPts[i][0], tipPts[i][1], 0); uv.push(n > 1 ? i / (n - 1) : 0, 1); }
    for (let i = 0; i < n - 1; i++) {
      const b0 = i, b1 = i + 1, t0 = n + i, t1 = n + i + 1;
      idx.push(b0, t0, b1, b1, t0, t1);
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
    g.setIndex(idx); g.computeVertexNormals();
    return g;
  }
  // 眼睛：暗虹膜 + 金色环 + 黑瞳 + 小高光；比旧版缩小 15%
  function addEye(parts, cx, cy, cz, r, irisHex, o) {
    o = o || {};
    r *= 0.85;
    const body = parts.body, mats = parts.mats;
    const mIris = new THREE.MeshStandardMaterial({ color: new THREE.Color(irisHex).multiplyScalar(0.42), roughness: 0.34, metalness: 0.10, envMapIntensity: 0.7 });
    mIris.userData.baseHex = 0; mIris.userData.baseEm = 0; mats.push(mIris);
    const mRing = new THREE.MeshStandardMaterial({ color: 0xb8872f, roughness: 0.30, metalness: 0.45, envMapIntensity: 1.0 });
    mRing.userData.baseHex = 0; mRing.userData.baseEm = 0; mats.push(mRing);
    const mPup = new THREE.MeshBasicMaterial({ color: 0x030507 });
    const mSh = new THREE.MeshBasicMaterial({ color: 0xffffff });
    const depth = o.depth === undefined ? 0.62 : o.depth, pupK = (o.pupil === undefined ? 0.55 : o.pupil) * 0.8;
    [-1, 1].forEach(s => {
      const zc = s * cz;
      const iris = new THREE.Mesh(EYE_G, mIris);
      iris.scale.set(r * 0.55, r * (o.ry || 1), r * depth);
      iris.position.set(cx, cy, zc); body.add(iris);
      const ring = new THREE.Mesh(EYE_G, mRing);
      ring.scale.set(r * 0.55 * 0.72, r * (o.ry || 1) * 0.72, r * depth * 0.72);
      ring.position.set(cx, cy, zc + s * r * depth * 0.36); body.add(ring);
      const pu = new THREE.Mesh(EYE_G, mPup);
      pu.scale.set(r * 0.30, r * pupK, r * depth * 0.50);
      pu.position.set(cx + r * 0.05, cy, zc + s * r * depth * 0.52); body.add(pu);
      const gl = new THREE.Mesh(SHINE_G, mSh);
      gl.scale.setScalar(r * (o.shine || 0.15) * 0.7);
      gl.position.set(cx + r * 0.30, cy + r * 0.30, zc + s * r * (depth * 0.95 + 0.02)); body.add(gl);
    });
  }

  // ---------- g1：自拼写实体用的辅助（不改动 buildGeneric / swimify / FIN / SCALES） ----------
  // 单位扇面（尾鳍/胸鳍）：根部在原点，向 -x 伸展
  const G1_FAN_ROUND = shapeG([[0, 0.08], [-0.24, 0.34], [-0.58, 0.50], [-0.86, 0.40], [-0.97, 0.16], [-0.98, 0], [-0.97, -0.16], [-0.86, -0.40], [-0.58, -0.50], [-0.24, -0.34], [0, -0.08]], 'x');
  const G1_FAN_POINT = shapeG([[0, 0.07], [-0.30, 0.24], [-0.70, 0.36], [-1.06, 0.26], [-0.86, 0.04], [-0.92, -0.16], [-0.64, -0.30], [-0.28, -0.22], [0, -0.07]], 'x');

  // 车削半径（sx：0 尾 → 1 吻）
  function g1Prof(pr, s) {
    if (s <= 0) return pr.peduncle;
    if (s >= 1) return 0;
    if (s > pr.maxPos) {
      const k = (s - pr.maxPos) / (1 - pr.maxPos);
      return Math.pow(Math.max(0, Math.cos(k * Math.PI / 2)), pr.nosePow);
    }
    const k = s / pr.maxPos;
    return pr.peduncle + (1 - pr.peduncle) * Math.pow(Math.sin(k * Math.PI / 2), pr.tailPow);
  }
  function g1Poly(pts, x) {
    if (x <= pts[0][0]) return pts[0][1];
    for (let i = 0; i < pts.length - 1; i++) {
      const a = pts[i], b = pts[i + 1];
      if (x <= b[0]) return a[1] + (b[1] - a[1]) * (x - a[0]) / Math.max(1e-6, b[0] - a[0]);
    }
    return pts[pts.length - 1][1];
  }
  // 体表 z（ny 归一化 -1..1，超界返回 0）
  function g1SurfZ(rig, sx, ny) {
    const r = g1Prof(rig.profile, sx);
    return rig.W * 0.5 * Math.sqrt(Math.max(0, r * r - ny * ny));
  }
  // 车削体 + 顶点色（背腹不对称，颜色由 o.color 写）
  function g1BodyGeo(o) {
    const L = o.L, H = o.H, W = o.W, pr = o.profile;
    const pts = [];
    for (let i = 0; i <= SEG_N; i++) pts.push(new THREE.Vector2(Math.max(0.004, g1Prof(pr, i / SEG_N)), i / SEG_N));
    const g = new THREE.LatheGeometry(pts, SEG_R);
    g.rotateZ(-Math.PI / 2);
    g.scale(L, H / 2, W / 2);
    g.translate(-L / 2, 0, 0);
    const backH = o.backH || 1.04, bellyH = o.bellyH || 0.96;
    const p = g.attributes.position;
    for (let i = 0; i < p.count; i++) {
      const y = p.getY(i);
      if (y !== 0) p.setY(i, y * (y > 0 ? backH : bellyH));
    }
    g.computeVertexNormals();
    { // 法线朝外检查（与 makeBodyGeo 一致）
      const n0 = g.attributes.normal;
      let score = 0;
      for (let i = 0; i < p.count; i += 5) score += n0.getY(i) * p.getY(i) + n0.getZ(i) * p.getZ(i);
      if (score < 0) {
        const idx = g.index;
        if (idx) { for (let i = 0; i < idx.count; i += 3) { const a = idx.getX(i); idx.setX(i, idx.getX(i + 2)); idx.setX(i + 2, a); } idx.needsUpdate = true; }
        g.computeVertexNormals();
      }
    }
    const cols = new Float32Array(p.count * 3), c = new THREE.Color();
    for (let i = 0; i < p.count; i++) {
      const x = p.getX(i), y = p.getY(i), z = p.getZ(i);
      const sx = x / L + 0.5;
      const ny = y / (H * 0.5 * (y >= 0 ? backH : bellyH));
      o.color(sx, ny, z >= 0 ? 1 : -1, c, W > 0 ? z / (W * 0.5) : 0);
      cols[i * 3] = c.r; cols[i * 3 + 1] = c.g; cols[i * 3 + 2] = c.b;
    }
    g.setAttribute('color', new THREE.BufferAttribute(cols, 3));
    return g;
  }
  // 鱼体 + 材质（swimify 让身体游动摆动；鳍用同一坐标系的烘焙几何 + 同一 swimify → 与鱼身同步形变）
  function g1Rig(o, sh) {
    const L = o.L, H = o.H, W = o.W;
    const root = new THREE.Group(), body = new THREE.Group();
    root.add(body);
    const mats = [];
    const sc = SCALES[o.scale || 'mid'];
    const repU = o.repU || 1.2, repV = o.repV || 2.6;
    const map = sc.map.clone(); map.needsUpdate = true; map.repeat.set(repU, repV);
    const nmap = sc.normalMap.clone(); nmap.needsUpdate = true; nmap.repeat.set(repU, repV);
    const rmap = sc.roughMap.clone(); rmap.needsUpdate = true; rmap.repeat.set(repU, repV);
    const bodyMat = new THREE.MeshPhysicalMaterial({
      vertexColors: true, map, normalMap: nmap, roughnessMap: rmap, normalScale: new THREE.Vector2(o.bump || 0.45, o.bump || 0.45),
      roughness: bodyRough(o.rough, 0.58), metalness: bodyMetal(o.metal, 0.03),
      clearcoat: 0.07, clearcoatRoughness: 0.7, envMapIntensity: 0.72, emissive: 0x000000, emissiveIntensity: 0,
      sheen: (typeof navigator !== 'undefined' && /Android|iPhone|iPad|iPod|Mobile/i.test(navigator.userAgent)) ? 0 : 0.26,
      sheenRoughness: 0.66, sheenColor: new THREE.Color(natHex(o.belly || 0xffffff)),
    });
    bodyMat.userData.baseHex = 0; bodyMat.userData.baseEm = 0;
    const freq = o.freq || 2.8, amp = o.amp || 0.085;
    swimify(bodyMat, sh, o.phase, freq, amp, L);
    mats.push(bodyMat);
    body.add(new THREE.Mesh(g1BodyGeo(o), bodyMat));
    return { root, body, mats, bodyMat, L, H, W, len: L, profile: o.profile, backH: o.backH || 1.04, bellyH: o.bellyH || 0.96, phase: o.phase, freq, amp, sh };
  }
  // 鳍膜贴图：fn(u,v) → [r,g,b]（v=0 根部 → 1 边缘）；同时画鳍条暗线
  function g1Lerp3(a, b, t) {
    const k = t < 0 ? 0 : t > 1 ? 1 : t;
    return [a[0] + (b[0] - a[0]) * k, a[1] + (b[1] - a[1]) * k, a[2] + (b[2] - a[2]) * k];
  }
  function g1FinTex(fn, N) {
    const S = 128, cv = document.createElement('canvas'); cv.width = cv.height = S;
    const ctx = cv.getContext('2d'), img = ctx.createImageData(S, S);
    N = N || 18;
    for (let j = 0; j < S; j++) {
      const v = 1 - (j + 0.5) / S;
      for (let i = 0; i < S; i++) {
        const u = (i + 0.5) / S;
        const c = fn(u, v);
        const q = ((u * N + (1 - v) * 0.55) % 1 + 1) % 1;
        const d = Math.min(q, 1 - q);
        const k = d < 0.11 ? 0.72 + 0.28 * (d / 0.11) : 1;
        // 鳍膜颜色同样做自然动物色（饱和度 ×0.85、明度 ×0.965）；鳍条暗线（k）保留
        const Ll = 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2];
        const p = (j * S + i) * 4;
        img.data[p] = Math.min(255, (Ll + (c[0] - Ll) * 0.85) * 0.965 * k);
        img.data[p + 1] = Math.min(255, (Ll + (c[1] - Ll) * 0.85) * 0.965 * k);
        img.data[p + 2] = Math.min(255, (Ll + (c[2] - Ll) * 0.85) * 0.965 * k);
        img.data[p + 3] = 255;
      }
    }
    ctx.putImageData(img, 0, 0);
    const t = new THREE.CanvasTexture(cv);
    t.wrapS = t.wrapT = THREE.ClampToEdgeWrapping;
    if ('colorSpace' in t) t.colorSpace = THREE.SRGBColorSpace;
    return t;
  }
  function g1FinMat(tex, rig, opacity, extra) {
    const m = new THREE.MeshPhysicalMaterial(Object.assign({
      map: tex, side: THREE.DoubleSide, transparent: true, opacity: opacity === undefined ? 0.95 : opacity,
      roughness: 0.56, metalness: 0.02, clearcoat: 0.08, clearcoatRoughness: 0.62, envMapIntensity: 0.52,
      depthWrite: true, emissive: 0x000000, emissiveIntensity: 0,
    }, extra || {}));
    m.userData.baseHex = 0; m.userData.baseEm = 0;
    swimify(m, rig.sh, rig.phase, rig.freq, rig.amp, rig.L);
    rig.mats.push(m);
    return m;
  }
  // 沿体缘的长条鳍（背鳍/臀鳍）：baseFn 沿体表轮廓，outerFn 为鳍外缘；uv v=0 根 → 1 外缘
  function g1Ribbon(baseFn, outerFn, n) {
    n = n || 24;
    const pos = [], uv = [], idx = [];
    for (let i = 0; i <= n; i++) {
      const t = i / n, b = baseFn(t), o = outerFn(t);
      pos.push(b[0], b[1], 0, o[0], o[1], 0);
      uv.push(t, 0, t, 1);
      if (i < n) { const a = i * 2; idx.push(a, a + 1, a + 2, a + 2, a + 1, a + 3); }
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(pos), 3));
    g.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(uv), 2));
    g.setIndex(idx);
    g.computeVertexNormals();
    return g;
  }
  // 扇形尾鳍：tx 尾柄根部 x，th 根部半高，tLen 尾长，spread 上下展开角，flat 0.86≈圆尾 / 0.7≈平截
  function g1FanGeo(tx, th, tLen, spread, n, flat) {
    n = n || 22;
    const f = flat === undefined ? 0.87 : flat;
    return g1Ribbon(
      (t) => [tx, th * (1 - 2 * t)],
      (t) => {
        const a = Math.PI + (t - 0.5) * 2 * spread;
        const rr = tLen * (f + (1 - f) * Math.pow(Math.sin(Math.PI * t), 0.35));
        return [tx + Math.cos(a) * rr, Math.sin(a) * rr];
      }, n);
  }
  // 把单位鳍面烘焙进鱼体坐标系（鳍与鱼身同一坐标系 → swimify 同步摆动）
  function g1FinMesh(geoUnit, mat, o) {
    const g = geoUnit.clone();
    if (o.sx !== undefined) g.scale(o.sx, o.sy === undefined ? o.sx : o.sy, 1);
    if (o.rz) g.rotateZ(o.rz);
    if (o.rx) g.rotateX(o.rx);
    if (o.ry) g.rotateY(o.ry);
    g.translate(o.x || 0, o.y || 0, o.z || 0);
    g.computeVertexNormals();
    return new THREE.Mesh(g, mat);
  }
  // 眼睛：暗虹膜 + 金色环 + 黑瞳 + 小高光；比旧版缩小 15%（不卡通大眼）
  function g1Eye(rig, sx, ny, R, irisHex, opt) {
    opt = opt || {};
    const L = rig.L, H = rig.H;
    const x = (sx - 0.5) * L;
    const y = ny * H * 0.5 * (ny >= 0 ? rig.backH : rig.bellyH);
    const zs = g1SurfZ(rig, sx, ny);
    const rI = L * R * 0.85;
    const zc = zs * 0.95 + rI * 0.06;
    // 虹膜压暗（深褐/暗橄榄）；虹膜内一圈金色环（真实鱼眼的金圈）→ 黑瞳 → 一点白色高光
    const mIris = new THREE.MeshStandardMaterial({ color: new THREE.Color(irisHex).multiplyScalar(0.42), roughness: 0.34, metalness: 0.10, envMapIntensity: 0.7 });
    mIris.userData.baseHex = 0; mIris.userData.baseEm = 0; rig.mats.push(mIris);
    const mRing = new THREE.MeshStandardMaterial({ color: 0xb8872f, roughness: 0.30, metalness: 0.45, envMapIntensity: 1.0 });
    mRing.userData.baseHex = 0; mRing.userData.baseEm = 0; rig.mats.push(mRing);
    const mPupil = new THREE.MeshBasicMaterial({ color: opt.pupilHex || 0x030507 });
    const mShine = new THREE.MeshBasicMaterial({ color: 0xffffff });
    const pr = (opt.pupil || 0.62) * 0.78;
    [-1, 1].forEach((s) => {
      const iris = new THREE.Mesh(U.sph, mIris);
      iris.scale.set(rI, rI * (opt.ry || 1), rI * 0.42); iris.position.set(x, y, s * zc); rig.body.add(iris);
      const ring = new THREE.Mesh(U.sph, mRing);
      ring.scale.set(rI * 0.72, rI * 0.72 * (opt.ry || 1), rI * 0.30); ring.position.set(x + rI * 0.03, y, s * (zc + rI * 0.20)); rig.body.add(ring);
      const pu = new THREE.Mesh(U.sph, mPupil);
      pu.scale.set(rI * pr, rI * pr * (opt.ry || 1), rI * 0.20); pu.position.set(x + rI * 0.05, y, s * (zc + rI * 0.34)); rig.body.add(pu);
      const gl = new THREE.Mesh(U.sph, mShine);
      gl.scale.setScalar(rI * 0.11); gl.position.set(x + rI * 0.22, y + rI * 0.23, s * (zc + rI * 0.54)); rig.body.add(gl);
    });
  }
  // 贴在体表的小圆斑（合并成一张几何，随鱼身摆动）
  function g1DotPatches(rig, dots, rad, hex) {
    const L = rig.L, H = rig.H, W = rig.W, pr = rig.profile;
    const pos = [], idx = [], seg = 7;
    for (let n = 0; n < dots.length; n++) {
      const sx = dots[n][0], ny = dots[n][1], sc = dots[n][2] || 1;
      const r = g1Prof(pr, sx);
      if (Math.abs(ny) >= r * 0.94) continue;
      const sgnY = ny >= 0 ? 1 : -1;
      const hh = H * 0.5 * (sgnY > 0 ? rig.backH : rig.bellyH);
      const y = ny * hh, x = (sx - 0.5) * L;
      const zz = Math.sqrt(Math.max(0, r * r - ny * ny));
      const r0 = rad * L * sc;
      const aY = hh * r, bZ = W * 0.5 * r;
      [-1, 1].forEach((s) => {
        const z = s * W * 0.5 * zz;
        let nY = y / (aY * aY), nZ = z / (bZ * bZ);
        const nl = Math.hypot(nY, nZ) || 1; nY /= nl; nZ /= nl;
        const tY = -nZ, tZ = nY;
        const base = pos.length / 3;
        pos.push(x, y + nY * r0 * 0.05, z + nZ * r0 * 0.05);
        for (let k = 0; k < seg; k++) {
          const a = (k / seg) * Math.PI * 2, ox = Math.cos(a) * r0, ot = Math.sin(a) * r0;
          pos.push(x + ox, y + nY * r0 * 0.05 + tY * ot, z + nZ * r0 * 0.05 + tZ * ot);
        }
        for (let k = 0; k < seg; k++) idx.push(base, base + 1 + k, base + 1 + ((k + 1) % seg));
      });
    }
    if (!idx.length) return null;
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(pos), 3));
    g.setIndex(idx);
    g.computeVertexNormals();
    const m = new THREE.MeshPhysicalMaterial({ color: hex, side: THREE.DoubleSide, roughness: 0.26, metalness: 0.35, clearcoat: 0.7, clearcoatRoughness: 0.2, envMapIntensity: 1.35, emissive: 0x000000, emissiveIntensity: 0 });
    m.userData.baseHex = 0; m.userData.baseEm = 0;
    swimify(m, rig.sh, rig.phase, rig.freq, rig.amp, rig.L);
    rig.mats.push(m);
    const mesh = new THREE.Mesh(g, m);
    rig.body.add(mesh);
    return mesh;
  }

  // ---------- g1 体表贴图：逐像素按 (sx, ny) 调色，再叠乘鳞片明暗 ----------
  // 车削体 UV：u 绕体一周（u=0 为近侧体高中线，0.25 腹、0.5 远侧中线、0.75 背脊），v 从尾(0)→吻(1)
  // 所以像素 → sx = v，ny = -sin(2πu)。花纹（竖带/眼带/斑点/鳃盖线/嘴线）用贴图才有足够分辨率。
  const G1_SKIN = {};
  function g1C0(out, c) { out[0] = c[0]; out[1] = c[1]; out[2] = c[2]; }
  function g1C1(out, c, t) { if (t <= 0) return; if (t > 1) t = 1; out[0] += (c[0] - out[0]) * t; out[1] += (c[1] - out[1]) * t; out[2] += (c[2] - out[2]) * t; }
  function g1CK(out, k) { out[0] *= k; out[1] *= k; out[2] *= k; }
  function g1DistPoly(pts, x, y) {
    let best = 1e9;
    for (let i = 0; i < pts.length - 1; i++) {
      const ax = pts[i][0], ay = pts[i][1], dx = pts[i + 1][0] - ax, dy = pts[i + 1][1] - ay;
      const l2 = dx * dx + dy * dy || 1e-9;
      let t = ((x - ax) * dx + (y - ay) * dy) / l2; t = t < 0 ? 0 : t > 1 ? 1 : t;
      const ex = ax + dx * t - x, ey = ay + dy * t - y, d = ex * ex + ey * ey;
      if (d < best) best = d;
    }
    return Math.sqrt(best);
  }
  // 软边线覆盖（折线坐标已换算成体长 L 单位）
  function g1LineCov(pts, x, y, w, soft) {
    const d = g1DistPoly(pts, x, y);
    return 1 - sstep(Math.max(0, w - soft), w + soft, d);
  }
  // 轻量体表几何（控三角面）：与 g1BodyGeo 同形，但分段更少且不写顶点色（体表用贴图）
  function g1BodyLite(o, N, R) {
    const L = o.L, H = o.H, W = o.W, pr = o.profile, pts = [];
    for (let i = 0; i <= N; i++) pts.push(new THREE.Vector2(Math.max(0.004, g1Prof(pr, i / N)), i / N));
    const g = new THREE.LatheGeometry(pts, R);
    g.rotateZ(-Math.PI / 2); g.scale(L, H / 2, W / 2); g.translate(-L / 2, 0, 0);
    const backH = o.backH || 1.04, bellyH = o.bellyH || 0.96, p = g.attributes.position;
    for (let i = 0; i < p.count; i++) { const y = p.getY(i); if (y !== 0) p.setY(i, y * (y > 0 ? backH : bellyH)); }
    g.computeVertexNormals();
    const n0 = g.attributes.normal; let score = 0;
    for (let i = 0; i < p.count; i += 5) score += n0.getY(i) * p.getY(i) + n0.getZ(i) * p.getZ(i);
    if (score < 0) {
      const idx = g.index;
      for (let i = 0; i < idx.count; i += 3) { const a = idx.getX(i), c = idx.getX(i + 2); idx.setX(i, c); idx.setX(i + 2, a); }
      idx.needsUpdate = true; g.computeVertexNormals();
    }
    return g;
  }
  // 轻量眼睛（低段数球）：暗虹膜 + 金色环 + 黑瞳 + 一点白高光；整体比旧版缩小 15%，不卡通大眼
  const G1_EYE_L = new THREE.SphereGeometry(1, 16, 10), G1_SHINE_L = new THREE.SphereGeometry(1, 8, 6);
  function g1EyeLite(rig, sx, ny, R, irisHex, opt) {
    opt = opt || {};
    const L = rig.L, H = rig.H;
    const x = (sx - 0.5) * L, y = ny * H * 0.5 * (ny >= 0 ? rig.backH : rig.bellyH);
    const zs = g1SurfZ(rig, sx, ny), rI = L * R * 0.85, zc = zs * 0.95 + rI * 0.06;
    const ry = opt.ry || 1;
    // 虹膜颜色压暗（原色 ×0.42 线性）→ 不再是亮橙/亮蓝大眼珠；内圈金色环 + 黑瞳 + 小白高光
    const mIris = new THREE.MeshStandardMaterial({ color: new THREE.Color(irisHex).multiplyScalar(0.42), roughness: 0.34, metalness: 0.10, envMapIntensity: 0.7 });
    mIris.userData.baseHex = 0; mIris.userData.baseEm = 0; rig.mats.push(mIris);
    const mRing = new THREE.MeshStandardMaterial({ color: 0xb8872f, roughness: 0.30, metalness: 0.45, envMapIntensity: 1.0 });
    mRing.userData.baseHex = 0; mRing.userData.baseEm = 0; rig.mats.push(mRing);
    const mPupil = new THREE.MeshBasicMaterial({ color: opt.pupilHex || 0x030507 });
    const mShine = new THREE.MeshBasicMaterial({ color: 0xffffff });
    const pr = (opt.pupil || 0.62) * 0.78;
    [-1, 1].forEach((s) => {
      const iris = new THREE.Mesh(G1_EYE_L, mIris);
      iris.scale.set(rI, rI * ry, rI * 0.42); iris.position.set(x, y, s * zc); rig.body.add(iris);
      const ring = new THREE.Mesh(G1_EYE_L, mRing);
      ring.scale.set(rI * 0.72, rI * 0.72 * ry, rI * 0.30); ring.position.set(x + rI * 0.03, y, s * (zc + rI * 0.20)); rig.body.add(ring);
      const pu = new THREE.Mesh(G1_EYE_L, mPupil);
      pu.scale.set(rI * pr, rI * pr * ry, rI * 0.20); pu.position.set(x + rI * 0.05, y, s * (zc + rI * 0.34)); rig.body.add(pu);
      const gl = new THREE.Mesh(G1_SHINE_L, mShine);
      gl.scale.setScalar(rI * 0.11); gl.position.set(x + rI * 0.22, y + rI * 0.23, s * (zc + rI * 0.54)); rig.body.add(gl);
    });
  }
  // 给 rig 换上逐像素体表贴图（顶点色关闭），fn(sx, ny, out[0..2]=0..255 sRGB)
  // 逐像素再叠：反荫蔽（背深腹浅）+ 自然动物色（饱和度×0.85、明度×0.965）+ 细颗粒/稀疏斑点（不光滑色块）
  function g1Skin(rig, o, fn) {
    const W = 512, Hh = 1024, key = o.kind, repU = o.repU || 1.8, repV = o.repV || 3.2;
    if (o.lite) {   // 换成低分段体表几何（省三角面）
      const old = rig.body.children[0];
      old.geometry.dispose();
      old.geometry = g1BodyLite({ L: rig.L, H: rig.H, W: rig.W, profile: rig.profile, backH: rig.backH, bellyH: rig.bellyH }, o.lite[0], o.lite[1]);
    }
    let cv = G1_SKIN[key];
    if (!cv) {
      cv = document.createElement('canvas'); cv.width = W; cv.height = Hh;
      const ctx = cv.getContext('2d'), img = ctx.createImageData(W, Hh), d = img.data, out = [0, 0, 0];
      for (let j = 0; j < Hh; j++) {
        const sx = 1 - (j + 0.5) / Hh;
        for (let i = 0; i < W; i++) {
          const ny = -Math.sin(((i + 0.5) / W) * Math.PI * 2);
          fn(sx, ny, out);
          // 反荫蔽：背（ny>0）压深最多 10%，腹（ny<0）略提亮 2.5%
          const cs = 1 - 0.10 * sstep(0.05, 0.95, ny) + 0.025 * sstep(-0.10, -0.90, ny);
          // 细颗粒 + 稀疏深/浅斑点（2×2 像素块），让体表有皮肉质感而不是光滑色块
          const h1 = hash(i * 0.37 + 1.1, j * 0.41 + 3.3);
          const h2 = hash((i >> 1) * 0.53 + 7.1, (j >> 1) * 0.91 + 1.7);
          const kk = cs * (0.965 + 0.07 * h1) * (h2 > 0.986 ? 0.86 : (h2 < 0.012 ? 1.07 : 1));
          const r = out[0] * kk, g = out[1] * kk, b = out[2] * kk;
          const L = 0.2126 * r + 0.7152 * g + 0.0722 * b;
          const p = (j * W + i) * 4;
          d[p] = Math.max(0, Math.min(255, 0.965 * (L + (r - L) * 0.85)));
          d[p + 1] = Math.max(0, Math.min(255, 0.965 * (L + (g - L) * 0.85)));
          d[p + 2] = Math.max(0, Math.min(255, 0.965 * (L + (b - L) * 0.85)));
          d[p + 3] = 255;
        }
      }
      ctx.putImageData(img, 0, 0);
      // 叠乘鳞片明暗（与旧版 顶点色 × 鳞片贴图 同一观感；高分辨率鳞片贴图 → 细碎斑点/生长纹可见）
      const sm = SCALES[o.scale || 'fine'].map.image, tw = W / repU, th = Hh / repV;
      ctx.globalCompositeOperation = 'multiply';
      for (let ky = 0; ky < repV; ky++) for (let kx = 0; kx < repU; kx++) ctx.drawImage(sm, kx * tw - 1, ky * th - 1, tw + 2, th + 2);
      ctx.globalCompositeOperation = 'source-over';
      G1_SKIN[key] = cv;
    }
    const tex = new THREE.CanvasTexture(cv);
    tex.wrapS = THREE.RepeatWrapping; tex.wrapT = THREE.ClampToEdgeWrapping; tex.anisotropy = 8;
    if ('colorSpace' in tex) tex.colorSpace = THREE.SRGBColorSpace;
    rig.bodyMat.map = tex;
    rig.bodyMat.vertexColors = false;
    if (rig.bodyMat.roughnessMap) { rig.bodyMat.roughnessMap.repeat.set(repU, repV); rig.bodyMat.roughnessMap.needsUpdate = true; }
    rig.bodyMat.needsUpdate = true;
    rig.skinTex = tex;
    return tex;
  }

  // ---------- 各鱼种 ----------
  function buildBream(sp, sh) {
    // 真鲷（Pagrus major）：纺锤侧扁（体高≈0.46×体长）、背粉红 → 体侧银粉 → 腹乳白；
    // 背侧淡蓝小点（稀疏）；背鳍短粗硬棘连成一排（≤0.05L）+ 后段软条圆滑连续（略高于棘部）；
    // 尾浅叉扇形（叉深≈0.05L，叶端圆钝）；眼小（R≈0.028，金褐虹膜/黑瞳/眼神光）、
    // 眶下银白、鳃盖线/前鳃盖线清楚、钝圆吻 + 端位小口唇线
    const L = sp.len, H = L * 0.46, W = L * 0.17;
    const prof = { maxPos: 0.575, nosePow: 0.64, tailPow: 1.22, peduncle: 0.115 };
    const backH = 1.05, bellyH = 0.96;
    const hH = (ny) => H * 0.5 * (ny >= 0 ? backH : bellyH) / L;
    const GILL = [[0.738, 0.170], [0.760, 0.095], [0.769, 0.0], [0.760, -0.098], [0.736, -0.172]];
    const PREOP = [[0.716, 0.115], [0.730, 0.056], [0.735, 0.0], [0.730, -0.058], [0.716, -0.110]];
    const MOUTH = [[0.996, -0.011], [0.974, -0.018], [0.948, -0.026], [0.920, -0.033]];
    const LIP1 = [[0.994, -0.004], [0.972, -0.011], [0.946, -0.018], [0.919, -0.024]];
    const LIP2 = [[0.995, -0.017], [0.972, -0.026], [0.946, -0.034], [0.919, -0.041]];
    const LAT = [[0.80, 0.043], [0.64, 0.056], [0.46, 0.045], [0.28, 0.021], [0.12, 0.006]];
    const rig = g1Rig({
      L, H, W, profile: prof, backH, bellyH, phase: Math.random() * 6.28, freq: 5.0, amp: 0.060,
      scale: 'mid', repU: 1.3, repV: 3.0, bump: 0.46, rough: 0.28, metal: 0.05, belly: 0xfaf1e9,
      color: () => {},
    }, sh);
    rig.bodyMat.metalness = 0.02; rig.bodyMat.clearcoat = 0.06; rig.bodyMat.clearcoatRoughness = 0.7;
    g1Skin(rig, { kind: 'bream', scale: 'mid', repU: 1.3, repV: 3.0, lite: [48, 22] }, (sx, ny, c) => {
      const yl = ny * hH(ny);
      // 腹乳白 → 下腹银白微粉 → 体侧银粉 → 背侧粉红 → 背脊玫红（渐变过渡，不硬分带）
      g1C0(c, [255, 252, 247]);
      g1C1(c, [250, 233, 224], sstep(-0.92, -0.46, ny));
      g1C1(c, [247, 210, 203], sstep(-0.46, -0.06, ny));
      g1C1(c, [238, 168, 170], sstep(-0.06, 0.40, ny));
      g1C1(c, [215, 106, 118], sstep(0.40, 0.90, ny));
      g1C1(c, [198, 76, 96], 0.55 * sstep(0.80, 1.0, ny));
      // 体侧银光带（中段略亮的冷白，让“银粉”有金属感）
      g1C1(c, [255, 243, 240], 0.24 * sstep(-0.40, -0.06, ny) * (1 - sstep(0.04, 0.28, ny)) * sstep(0.05, 0.28, sx));
      // 额部/吻背偏红
      g1C1(c, [202, 62, 82], 0.42 * sstep(0.82, 0.97, sx) * sstep(0.10, 0.55, ny));
      // 背侧淡蓝小点（鳞心亮斑：稀疏、不刺眼，越靠背越明显）
      if (ny > 0.20 && sx > 0.12 && sx < 0.86) {
        const rowF = yl / 0.0270, rowI = Math.round(rowF);
        const q = sx / 0.0290 + (rowI & 1) * 0.5, qI = Math.round(q);
        const dd = Math.hypot((q - qI) * 0.0290, (rowF - rowI) * 0.0270);
        if (dd < 0.0046) {
          const hsh = hash(qI * 2.1 + 1.3, rowI * 1.9 + 4.7);
          const hsh2 = hash(qI * 0.7 + 9.1, rowI * 3.3 + 0.4);
          if (hsh > 0.46 && hsh2 < 0.20 + 0.50 * sstep(0.20, 0.52, ny)) {
            const wD = (1 - sstep(0.0024, 0.0044, dd)) * (0.55 + 0.45 * hsh2);
            if (wD > 0) g1C1(c, [92, 174, 240], 0.52 * wD);
          }
        }
      }
      // 鳃盖线 + 前鳃盖线（弧形暗线 + 后缘亮边）
      const dg = g1DistPoly(GILL, sx, yl);
      const wGill = 1 - sstep(0.003, 0.009, dg);
      if (wGill > 0) g1C1(c, [158, 66, 78], 0.68 * wGill);
      if (sx < 0.790) {
        const wHl = sstep(0.010, 0.015, dg) * (1 - sstep(0.019, 0.032, dg)) * sstep(0.788, 0.764, sx);
        if (wHl > 0) g1C1(c, [255, 238, 230], 0.40 * wHl);
      }
      const dp = g1DistPoly(PREOP, sx, yl);
      const wPre = 1 - sstep(0.0025, 0.0075, dp);
      if (wPre > 0) g1C1(c, [192, 98, 102], 0.36 * wPre);
      // 眶下银白（眼下新月形白斑，随眼缩小）
      const se = Math.hypot((sx - 0.842) / 0.046, (yl + 0.018) / 0.025);
      if (se < 1.12) g1C1(c, [255, 253, 248], 0.90 * (1 - sstep(0.78, 1.08, se)));
      // 端位小口：上下唇线 + 口裂（钝圆吻前端）
      if (sx > 0.90) {
        const wL1 = g1LineCov(LIP1, sx, yl, 0.0028, 0.0025);
        if (wL1 > 0) g1C1(c, [255, 242, 234], 0.52 * wL1);
        const wL2 = g1LineCov(LIP2, sx, yl, 0.0028, 0.0025);
        if (wL2 > 0) g1C1(c, [255, 238, 230], 0.46 * wL2);
        const wM = g1LineCov(MOUTH, sx, yl, 0.0032, 0.0026);
        if (wM > 0) g1C1(c, [118, 46, 56], 0.88 * wM);
      }
      // 鼻孔 / 眼窝暗环（随眼缩小）
      const dn = Math.hypot(sx - 0.905, yl - 0.030);
      if (dn < 0.007) g1C1(c, [150, 66, 74], 0.55 * (1 - sstep(0.0020, 0.0048, dn)));
      const de = Math.hypot(sx - 0.842, yl - hH(0.19) * 0.19);
      if (de > 0.028 && de < 0.046) g1C1(c, [172, 66, 80], 0.42 * sstep(0.028, 0.034, de) * (1 - sstep(0.038, 0.046, de)));
      // 侧线（微弯暗线）
      const wLat = g1LineCov(LAT, sx, yl, 0.0018, 0.0028);
      if (wLat > 0) g1CK(c, 1 - 0.16 * wLat);
      g1CK(c, 1 - 0.07 * sstep(0.90, 1.0, ny));
    });
    const topY = (sx) => H * 0.5 * backH * g1Prof(prof, sx) - 0.004 * L;
    const botY = (sx) => -H * 0.5 * bellyH * g1Prof(prof, sx) + 0.004 * L;
    // 鳍膜：粉红半透明、外缘偏深玫红（鳍条由贴图暗线表现）
    const finTex = g1FinTex((u, v) => {
      const base = g1Lerp3([244, 138, 140], [255, 196, 188], Math.min(1, v / 0.80));
      if (v < 0.78) return base;
      if (v < 0.89) return g1Lerp3(base, [214, 96, 112], (v - 0.78) / 0.11);
      return g1Lerp3([214, 96, 112], [190, 66, 86], (v - 0.89) / 0.11);
    }, 20);
    const pectTex = g1FinTex((u, v) => g1Lerp3([246, 178, 174], [230, 130, 134], Math.min(1, v / 0.9)), 14);
    const finMat = g1FinMat(finTex, rig, 0.88);
    const pectMat = g1FinMat(pectTex, rig, 0.60, { envMapIntensity: 0.36 });
    // 背鳍：一整条（前段 12 枚短粗硬棘连成一排，高≤0.05L；后段软条圆滑连续、略高于棘部，后端收尖）
    const D0 = 0.700, D1 = 0.105, TSP = 0.48, NSP = 12, SPCOLS = NSP * 5, SFCOLS = 22;
    const SFRAC = SPCOLS / (SPCOLS + SFCOLS);
    rig.body.add(new THREE.Mesh(g1Ribbon(
      (s) => {
        const t = s < SFRAC ? (s / SFRAC) * TSP : TSP + ((s - SFRAC) / (1 - SFRAC)) * (1 - TSP);
        const sx = D0 - (D0 - D1) * t;
        return [(sx - 0.5) * L, topY(sx)];
      },
      (s) => {
        const t = s < SFRAC ? (s / SFRAC) * TSP : TSP + ((s - SFRAC) / (1 - SFRAC)) * (1 - TSP);
        const sx = D0 - (D0 - D1) * t, bx = (sx - 0.5) * L, by = topY(sx);
        if (s < SFRAC) {
          const st = (s / SFRAC) * NSP, k = Math.min(1, st - Math.floor(st + 1e-7));
          const env = L * (0.047 - 0.007 * (t / TSP));       // 棘部外廓，≤0.05L
          const h = env * (0.42 + 0.58 * Math.pow(k, 0.62)); // 棘基宽厚（膜 0.42）→ 钝尖
          return [bx - L * 0.040 * t, by + h];
        }
        const u = (t - TSP) / (1 - TSP);
        let h = L * (0.017 + 0.038 * Math.pow(Math.max(0, Math.sin(Math.PI * Math.pow(u, 0.55))), 0.8));
        h *= 1 - 0.62 * sstep(0.82, 1.0, u);
        return [bx - L * (0.040 * TSP + 0.075 * Math.pow(u, 1.5)), by + h];
      }, SPCOLS + SFCOLS), finMat));
    // 臀鳍：前 3 短粗棘 + 后软条（圆滑连续）
    rig.body.add(new THREE.Mesh(g1Ribbon(
      (t) => { const sx = 0.345 - 0.048 * t; return [(sx - 0.5) * L, botY(sx)]; },
      (t) => {
        const sx = 0.345 - 0.048 * t;
        const st = t * 3, k = Math.min(1, st - Math.floor(st + 1e-7));
        const h = L * 0.050 * (0.45 + 0.55 * Math.pow(k, 0.60));
        return [(sx - 0.5) * L - L * 0.018 * t, botY(sx) - h];
      }, 15), finMat));
    rig.body.add(new THREE.Mesh(g1Ribbon(
      (t) => { const sx = 0.295 - 0.190 * t; return [(sx - 0.5) * L, botY(sx)]; },
      (t) => {
        const sx = 0.295 - 0.190 * t;
        let h = L * (0.018 + 0.036 * Math.pow(Math.max(0, Math.sin(Math.PI * Math.pow(t, 0.62))), 0.8));
        h *= 1 - 0.55 * sstep(0.84, 1.0, t);
        return [(sx - 0.5) * L - L * 0.058 * Math.pow(t, 1.5), botY(sx) - h];
      }, 22), finMat));
    // 尾鳍：浅叉扇形（叉深≈0.05L），上下叶端圆钝、后缘微凹
    const forkPts = [[0.02, 0.040], [-0.045, 0.092], [-0.105, 0.138], [-0.165, 0.170], [-0.212, 0.180],
      [-0.240, 0.176], [-0.258, 0.160], [-0.262, 0.140], [-0.250, 0.112], [-0.234, 0.078], [-0.222, 0.042], [-0.214, 0.014], [-0.212, 0.0],
      [-0.214, -0.014], [-0.222, -0.042], [-0.234, -0.078], [-0.250, -0.112], [-0.262, -0.140], [-0.258, -0.160], [-0.240, -0.176],
      [-0.212, -0.180], [-0.165, -0.170], [-0.105, -0.138], [-0.045, -0.092], [0.02, -0.040]];
    const tailGeo = shapeG(forkPts.map((p) => [p[0] * L, p[1] * L]), 'x');
    tailGeo.translate(-L * 0.455, 0, 0);
    tailGeo.computeVertexNormals();
    rig.body.add(new THREE.Mesh(tailGeo, finMat));
    // 胸鳍（长尖、淡粉半透明）/ 腹鳍
    const pSx = 0.680, pNy = -0.10;
    const pz = g1SurfZ(rig, pSx, pNy);
    const vSx = 0.60, vy = botY(vSx) - 0.004 * L;
    [-1, 1].forEach((s) => {
      rig.body.add(g1FinMesh(G1_FAN_POINT, pectMat, { sx: L * 0.305, sy: L * 0.215, ry: s * 0.34, x: (pSx - 0.5) * L, y: pNy * H * 0.5 * bellyH, z: s * (pz * 0.95 + L * 0.002) }));
      rig.body.add(g1FinMesh(G1_FAN_POINT, finMat, { sx: L * 0.215, sy: L * 0.150, rz: 1.08, ry: -s * 0.22, x: (vSx - 0.5) * L, y: vy, z: s * L * 0.036 }));
    });
    g1EyeLite(rig, 0.842, 0.19, 0.028, 0xd9b054, { pupil: 0.56 });
    return { root: rig.root, body: rig.body, tail: null, fins: [], mats: rig.mats, len: L, H, W, bodyMat: rig.bodyMat };
  }
  function buildClown(sp, sh) {
    // 小丑鱼（Amphiprion ocellaris）：长卵圆稍侧扁（体长≈2.15×体高）、鲜橙丝绒感底色；
    // 3 条带弧度/黑细边的白竖带（头后、体中、尾柄）；所有鳍橙色 + 黑边 + 细白外缘；
    // 背鳍前棘后软连成一条薄鳍；圆尾、圆臀鳍；头短圆、小口略下位带唇线；眼小（橙红虹膜/黑瞳/眼神光）
    const L = sp.len, H = L / 2.15, W = L * 0.16;
    const prof = { maxPos: 0.50, nosePow: 0.60, tailPow: 0.86, peduncle: 0.30 };
    const backH = 1.04, bellyH = 0.97;
    const hH = (ny) => H * 0.5 * (ny >= 0 ? backH : bellyH) / L;      // ny → 体长单位
    // 白竖带：x 中心、tilt 随体高倾斜、bow 弧度、hw 半宽、bw 黑边宽、topW 背侧加宽（中带背侧更宽且前突）
    const BARS = [
      { x: 0.752, tilt: 0.022, bow: 0.010, hw: 0.041, bw: 0.012, topW: 0.006 },
      { x: 0.470, tilt: 0.030, bow: 0.016, hw: 0.049, bw: 0.013, topW: 0.023 },
      { x: 0.168, tilt: 0.010, bow: 0.014, hw: 0.033, bw: 0.011, topW: 0.004 },
    ];
    const GILL = [[0.700, 0.076], [0.722, 0.044], [0.731, 0.0], [0.722, -0.046], [0.700, -0.080]];
    const MOUTH = [[0.998, -0.006], [0.976, -0.015], [0.952, -0.024], [0.932, -0.029]];
    const LIP1 = [[0.996, -0.001], [0.974, -0.009], [0.950, -0.017], [0.930, -0.021]];
    const LIP2 = [[0.996, -0.012], [0.974, -0.022], [0.950, -0.031], [0.930, -0.036]];
    const LAT = [[0.72, 0.030], [0.58, 0.046], [0.42, 0.044], [0.24, 0.026]];
    const rig = g1Rig({
      L, H, W, profile: prof, backH, bellyH, phase: Math.random() * 6.28, freq: 6.4, amp: 0.05,
      scale: 'fine', repU: 1.6, repV: 2.8, bump: 0.42, rough: 0.44, metal: 0.03, belly: 0xff8a30,
      color: () => {},
    }, sh);
    rig.bodyMat.metalness = 0.02; rig.bodyMat.clearcoat = 0.06; rig.bodyMat.clearcoatRoughness = 0.68;
    g1Skin(rig, { kind: 'clown', scale: 'fine', repU: 1.5, repV: 2.8, lite: [48, 22] }, (sx, ny, c) => {
      const yl = ny * hH(ny);
      // 鲜橙底：腹金黄橙 → 体侧鲜橙 → 背深橙红（丝绒感：靠粗糙度/微遮罩，不放高光）
      g1C0(c, [255, 170, 80]);
      g1C1(c, [255, 134, 38], sstep(-0.82, -0.10, ny));
      g1C1(c, [243, 104, 22], sstep(0.08, 0.78, ny));
      g1C1(c, [220, 82, 12], 0.55 * sstep(0.52, 1.0, ny));
      // 三条白竖带（白芯 + 干净黑细边；后缘黑边略粗）
      for (let i = 0; i < 3; i++) {
        const b = BARS[i];
        const xc = b.x + b.tilt * ny + b.bow * (ny * ny - 0.35);
        const hw = b.hw + b.topW * sstep(0.02, 0.72, ny);
        const dx = sx - xc, ad = dx < 0 ? -dx : dx;
        if (ad < hw + b.bw + 0.03) {
          const wW = 1 - sstep(hw - 0.004, hw + 0.003, ad);
          if (wW > 0) {
            g1C1(c, [255, 251, 243], 0.97 * wW);
            g1CK(c, 1 - 0.05 * wW * sstep(-0.25, -0.85, ny));
          }
          const bwS = b.bw * (dx < 0 ? 1.18 : 0.82);
          const wB = sstep(hw - 0.004, hw + 0.003, ad) * (1 - sstep(hw + bwS - 0.004, hw + bwS + 0.004, ad));
          if (wB > 0) g1C1(c, [13, 13, 16], 0.97 * wB);
        }
      }
      // 鳃盖线（弧形暗线 + 后缘亮边）
      const dg = g1DistPoly(GILL, sx, yl);
      const wGill = 1 - sstep(0.004, 0.011, dg);
      if (wGill > 0) g1C1(c, [178, 62, 8], 0.80 * wGill);
      if (sx < 0.742) {
        const wHl = sstep(0.012, 0.017, dg) * (1 - sstep(0.020, 0.032, dg)) * sstep(0.738, 0.714, sx);
        if (wHl > 0) g1C1(c, [255, 196, 112], 0.34 * wHl);
      }
      // 小口略下位：上下唇线 + 口裂
      if (sx > 0.90) {
        const wL1 = g1LineCov(LIP1, sx, yl, 0.0032, 0.003);
        if (wL1 > 0) g1C1(c, [255, 206, 138], 0.42 * wL1);
        const wL2 = g1LineCov(LIP2, sx, yl, 0.0032, 0.003);
        if (wL2 > 0) g1C1(c, [255, 196, 122], 0.38 * wL2);
        const wM = g1LineCov(MOUTH, sx, yl, 0.0036, 0.003);
        if (wM > 0) g1C1(c, [96, 30, 8], 0.88 * wM);
      }
      // 鼻孔
      const dn = Math.hypot(sx - 0.925, yl - 0.012);
      if (dn < 0.010) g1C1(c, [150, 52, 8], 0.7 * (1 - sstep(0.0035, 0.007, dn)));
      // 眼窝压暗环，让眼球坐进头里
      const de = Math.hypot(sx - 0.845, yl - 0.039);
      if (de > 0.030 && de < 0.062) g1C1(c, [196, 74, 12], 0.55 * sstep(0.030, 0.040, de) * (1 - sstep(0.046, 0.062, de)));
      // 淡侧线 / 背脊压暗
      const wLat = g1LineCov(LAT, sx, yl, 0.002, 0.003);
      if (wLat > 0) g1CK(c, 1 - 0.08 * wLat);
      g1CK(c, 1 - 0.08 * sstep(0.86, 1.0, ny));
    });
    const topY = (sx) => H * 0.5 * backH * g1Prof(prof, sx) - 0.004 * L;
    const botY = (sx) => -H * 0.5 * bellyH * g1Prof(prof, sx) + 0.004 * L;
    // 鳍膜：橙底 → 黑边 → 细白外缘；wedge 给背鳍用（体侧中带白楔形延伸进背鳍）
    const finFn = (u, v, wedge) => {
      let col = g1Lerp3([255, 164, 76], [255, 120, 34], Math.min(1, v / 0.84));
      if (v > 0.78) {
        if (v < 0.865) col = g1Lerp3(col, [15, 14, 15], (v - 0.78) / 0.085);
        else if (v < 0.952) col = [14, 13, 14];
        else col = g1Lerp3([14, 13, 14], [250, 244, 232], sstep(0.952, 0.978, v));
        return col;
      }
      if (wedge !== undefined) {
        const d = Math.abs(u - wedge), hw = 0.070 * Math.max(0, 1 - v / 0.70) + 0.004, bw = 0.020 * Math.max(0, 1 - v / 0.86) + 0.004;
        if (d < hw + bw + 0.02) {
          const vw = 1 - sstep(hw - 0.006, hw + 0.004, d);
          const vb = sstep(hw - 0.005, hw + 0.003, d) * (1 - sstep(hw + bw - 0.005, hw + bw + 0.004, d));
          if (vw > 0) col = g1Lerp3(col, [250, 245, 234], 0.96 * vw);
          if (vb > 0) col = g1Lerp3(col, [14, 13, 15], 0.96 * vb);
        }
      }
      return col;
    };
    const finMat = g1FinMat(g1FinTex((u, v) => finFn(u, v), 22), rig, 0.90);
    const dorsalMat = g1FinMat(g1FinTex((u, v) => finFn(u, v, 0.414), 22), rig, 0.90);
    const pectMat = g1FinMat(g1FinTex((u, v) => finFn(u, v), 20), rig, 0.58, { envMapIntensity: 0.36 });
    // 背鳍：一条连续薄鳍（前段棘部稍低 → 后段软条部高而圆，后缘圆角收在尾柄前）
    rig.body.add(new THREE.Mesh(g1Ribbon(
      (t) => { const sx = 0.762 - 0.70 * t; return [(sx - 0.5) * L, topY(sx)]; },
      (t) => {
        const sx = 0.762 - 0.70 * t;
        const env = Math.pow(sstep(0.0, 0.14, t), 0.60) * (1 - Math.pow(sstep(0.78, 1.0, t), 1.45)) * (0.72 + 0.28 * Math.sin(Math.PI * Math.pow(t, 0.86)));
        return [(sx - 0.5) * L - L * 0.085 * Math.pow(t, 1.7), topY(sx) + L * 0.120 * env];
      }, 30), dorsalMat));
    // 臀鳍（圆）
    rig.body.add(new THREE.Mesh(g1Ribbon(
      (t) => { const sx = 0.380 - 0.30 * t; return [(sx - 0.5) * L, botY(sx)]; },
      (t) => {
        const sx = 0.380 - 0.30 * t;
        const env = Math.pow(sstep(0.0, 0.18, t), 0.60) * (1 - Math.pow(sstep(0.74, 1.0, t), 1.55)) * (0.78 + 0.22 * Math.sin(Math.PI * Math.pow(t, 0.9)));
        return [(sx - 0.5) * L - L * 0.070 * Math.pow(t, 1.7), botY(sx) - L * 0.108 * env];
      }, 26), finMat));
    // 尾鳍（圆扇形）
    rig.body.add(new THREE.Mesh(g1FanGeo(-L * 0.452, L * 0.068, L * 0.285, 0.84, 28, 0.93), finMat));
    // 胸鳍（大圆扇、半透明橙）/ 腹鳍
    const pSx = 0.705, pNy = -0.10;
    const pz = g1SurfZ(rig, pSx, pNy);
    const vSx = 0.60, vy = botY(vSx) - 0.004 * L;
    [-1, 1].forEach((s) => {
      rig.body.add(g1FinMesh(G1_FAN_ROUND, pectMat, { sx: L * 0.255, sy: L * 0.235, ry: s * 0.42, x: (pSx - 0.5) * L, y: pNy * H * 0.5 * bellyH, z: s * (pz * 0.95 + L * 0.003) }));
      rig.body.add(g1FinMesh(G1_FAN_POINT, finMat, { sx: L * 0.205, sy: L * 0.155, rz: 1.10, ry: -s * 0.25, x: (vSx - 0.5) * L, y: vy, z: s * L * 0.032 }));
    });
    g1EyeLite(rig, 0.845, 0.16, 0.032, 0xf06e26, { pupil: 0.54 });
    return { root: rig.root, body: rig.body, tail: null, fins: [], mats: rig.mats, len: L, H, W, bodyMat: rig.bodyMat };
  }
  function buildTang(sp, sh) {
    // 蓝吊（Paracanthurus hepatus）：卵圆侧扁（体高≈0.48×体长）、宝蓝底；
    // 眼后到背鳍后部的黑色“调色板”斑（上缘亮蓝边、向后延伸到尾柄）；鲜黄三角尾（上下叶黑边）；
    // 背鳍/臀鳍蓝+黑边；胸鳍黄；眼小、鳃盖线/小口清楚；尾柄有白色小棘
    const L = sp.len, H = L * 0.48, W = L * 0.105;
    const prof = { maxPos: 0.56, nosePow: 0.82, tailPow: 0.78, peduncle: 0.17 };
    const backH = 1.06, bellyH = 0.97;
    const hH = (ny) => H * 0.5 * (ny >= 0 ? backH : bellyH) / L;
    // 黑色调色板斑：下缘 L(尾→吻) / 上缘 U（前端在眼后收成圆头）
    const palL = [[0.00, 0.12], [0.08, 0.07], [0.16, -0.02], [0.26, -0.10], [0.36, -0.15], [0.46, -0.16], [0.55, -0.12], [0.62, -0.02], [0.68, 0.10], [0.725, 0.22], [0.758, 0.33]];
    const palU = [[0.00, 0.76], [0.20, 0.76], [0.45, 0.75], [0.60, 0.74], [0.68, 0.71], [0.73, 0.62], [0.757, 0.50], [0.772, 0.40], [0.778, 0.34]];
    const GILL = [[0.768, 0.140], [0.786, 0.080], [0.794, 0.0], [0.786, -0.075], [0.766, -0.130]];
    const MOUTH = [[0.997, -0.004], [0.976, -0.010], [0.954, -0.013]];
    const LIP = [[0.994, 0.002], [0.974, -0.004], [0.952, -0.007]];
    const LAT = [[0.70, -0.035], [0.52, -0.050], [0.32, -0.030], [0.20, 0.010]];
    const rig = g1Rig({
      L, H, W, profile: prof, backH, bellyH, phase: Math.random() * 6.28, freq: 4.6, amp: 0.055,
      scale: 'fine', repU: 1.5, repV: 2.8, bump: 0.42, rough: 0.38, metal: 0.04, belly: 0x3a7ce8,
      color: () => {},
    }, sh);
    rig.bodyMat.metalness = 0.02; rig.bodyMat.clearcoat = 0.06; rig.bodyMat.clearcoatRoughness = 0.68;
    g1Skin(rig, { kind: 'tang', scale: 'fine', repU: 1.5, repV: 2.8, lite: [48, 22] }, (sx, ny, c) => {
      const yl = ny * hH(ny);
      // 宝蓝底：腹侧略亮 → 体侧宝蓝 → 背侧深宝蓝
      g1C0(c, [66, 142, 240]);
      g1C1(c, [38, 98, 224], sstep(-0.82, -0.10, ny));
      g1C1(c, [22, 64, 196], sstep(0.08, 0.78, ny));
      g1C1(c, [14, 42, 152], 0.55 * sstep(0.55, 1.0, ny));
      // 黑色调色板斑（下缘/上缘之间）+ 上缘亮蓝边
      if (sx < 0.792) {
        const lo = g1Poly(palL, sx), up = g1Poly(palU, sx);
        const dIn = Math.min(ny - lo, up - ny);
        const wCap = sstep(0.792, 0.766, sx);
        const wBlk = sstep(-0.010, 0.010, dIn) * wCap;
        // 上缘亮蓝（沿背侧，从尾柄到斑的前部）
        if (ny > up - 0.01) {
          const tUp = ny - up;
          const wBr = (1 - sstep(0.06, 0.20, tUp)) * sstep(-0.01, 0.01, tUp) * sstep(0.79, 0.74, sx);
          if (wBr > 0) g1C1(c, [96, 178, 255], 0.90 * wBr);
        }
        // 黑斑下缘一条很细的亮蓝线（黑→蓝的过渡亮边）
        const wEdge = sstep(-0.034, -0.014, ny - lo) * (1 - sstep(-0.012, -0.002, ny - lo)) * wCap;
        if (wEdge > 0) g1C1(c, [86, 162, 250], 0.40 * wEdge);
        if (wBlk > 0) g1C1(c, [8, 13, 24], 0.97 * wBlk);
      }
      // 鳃盖线（弧形暗线 + 后缘淡亮）
      const dg = g1DistPoly(GILL, sx, yl);
      const wGill = 1 - sstep(0.003, 0.009, dg);
      if (wGill > 0) g1C1(c, [8, 26, 88], 0.80 * wGill);
      if (sx < 0.805) {
        const wHl = sstep(0.010, 0.014, dg) * (1 - sstep(0.017, 0.028, dg)) * sstep(0.802, 0.782, sx);
        if (wHl > 0) g1C1(c, [110, 178, 255], 0.38 * wHl);
      }
      // 小口（端位）
      if (sx > 0.93) {
        const wL = g1LineCov(LIP, sx, yl, 0.0028, 0.0025);
        if (wL > 0) g1C1(c, [130, 190, 255], 0.45 * wL);
        const wM = g1LineCov(MOUTH, sx, yl, 0.0030, 0.0025);
        if (wM > 0) g1C1(c, [6, 16, 54], 0.88 * wM);
      }
      // 鼻孔 / 眼窝暗环
      const dn = Math.hypot(sx - 0.928, yl - 0.022);
      if (dn < 0.010) g1C1(c, [8, 24, 80], 0.6 * (1 - sstep(0.0030, 0.0065, dn)));
      const de = Math.hypot(sx - 0.855, yl - 0.048);
      if (de > 0.026 && de < 0.054) g1C1(c, [10, 30, 96], 0.5 * sstep(0.026, 0.034, de) * (1 - sstep(0.040, 0.054, de)));
      // 尾柄白色小棘（藏在沟里的手术刀状棘）
      const vSp = (1 - sstep(0.0030, 0.0060, Math.abs(yl - 0.006))) * sstep(0.052, 0.062, sx) * (1 - sstep(0.105, 0.120, sx));
      if (vSp > 0) g1C1(c, [176, 214, 250], 0.62 * vSp);
      // 淡侧线
      const wLat = g1LineCov(LAT, sx, yl, 0.002, 0.003);
      if (wLat > 0) g1CK(c, 1 - 0.10 * wLat);
      g1CK(c, 1 - 0.06 * sstep(0.88, 1.0, ny));
    });
    const topY = (sx) => H * 0.5 * backH * g1Prof(prof, sx) - 0.004 * L;
    const botY = (sx) => -H * 0.5 * bellyH * g1Prof(prof, sx) + 0.004 * L;
    // 背鳍/臀鳍：宝蓝 → 亮蓝细线 → 黑边（到鳍尖）
    const blueTex = g1FinTex((u, v) => {
      const base = g1Lerp3([46, 112, 236], [20, 62, 200], Math.min(1, v / 0.76));
      if (v < 0.74) return base;
      if (v < 0.82) return g1Lerp3(base, [104, 184, 255], (v - 0.74) / 0.08);
      if (v < 0.89) return g1Lerp3([104, 184, 255], [8, 12, 22], (v - 0.82) / 0.07);
      return [8, 12, 22];
    }, 20);
    // 尾鳍：鲜黄三角，上下叶 + 后缘黑边
    const tailTex = g1FinTex((u, v) => {
      let col = g1Lerp3([255, 228, 76], [255, 196, 16], Math.min(1, v / 0.85));
      const lobe = Math.max(1 - sstep(0.06, 0.26, u), sstep(0.74, 0.94, u));
      const wLobe = lobe * sstep(0.02, 0.22, v);
      const wEnd = sstep(0.84, 0.93, v);
      col = g1Lerp3(col, [10, 12, 16], 0.94 * Math.max(wLobe, wEnd * 0.9));
      return col;
    }, 16);
    const pectTex = g1FinTex((u, v) => g1Lerp3([255, 222, 96], [255, 190, 34], v / 0.9), 14);
    const finMat = g1FinMat(blueTex, rig, 0.90);
    const tailMat = g1FinMat(tailTex, rig, 0.94);
    const pectMat = g1FinMat(pectTex, rig, 0.56, { envMapIntensity: 0.36 });
    // 背鳍（长基底，前低后高，后缘收在尾柄上方）
    rig.body.add(new THREE.Mesh(g1Ribbon(
      (t) => { const sx = 0.748 - 0.675 * t; return [(sx - 0.5) * L, topY(sx)]; },
      (t) => {
        const sx = 0.748 - 0.675 * t;
        const env = Math.pow(sstep(0.0, 0.10, t), 0.55) * (1 - Math.pow(sstep(0.80, 1.0, t), 1.25)) * (0.76 + 0.24 * Math.sin(Math.PI * Math.pow(t, 0.9)));
        return [(sx - 0.5) * L - L * 0.10 * Math.pow(t, 1.6), topY(sx) + L * 0.112 * env];
      }, 30), finMat));
    // 臀鳍（起点在腹鳍后，同样后拖）
    rig.body.add(new THREE.Mesh(g1Ribbon(
      (t) => { const sx = 0.475 - 0.405 * t; return [(sx - 0.5) * L, botY(sx)]; },
      (t) => {
        const sx = 0.475 - 0.405 * t;
        const env = Math.pow(sstep(0.0, 0.14, t), 0.55) * (1 - Math.pow(sstep(0.80, 1.0, t), 1.3)) * (0.78 + 0.22 * Math.sin(Math.PI * Math.pow(t, 0.9)));
        return [(sx - 0.5) * L - L * 0.095 * Math.pow(t, 1.6), botY(sx) - L * 0.100 * env];
      }, 28), finMat));
    // 尾鳍（鲜黄、近截形）
    rig.body.add(new THREE.Mesh(g1FanGeo(-L * 0.455, L * 0.056, L * 0.285, 0.84, 26, 0.80), tailMat));
    // 胸鳍（黄、长尖半透明）/ 腹鳍（黄、尖）
    const pSx = 0.70, pNy = -0.06;
    const pz = g1SurfZ(rig, pSx, pNy);
    const vSx = 0.60, vy = botY(vSx) - 0.004 * L;
    [-1, 1].forEach((s) => {
      rig.body.add(g1FinMesh(G1_FAN_POINT, pectMat, { sx: L * 0.265, sy: L * 0.215, ry: s * 0.40, x: (pSx - 0.5) * L, y: pNy * H * 0.5 * bellyH, z: s * (pz * 0.94 + L * 0.002) }));
      rig.body.add(g1FinMesh(G1_FAN_POINT, tailMat, { sx: L * 0.175, sy: L * 0.145, rz: 1.12, ry: -s * 0.24, x: (vSx - 0.5) * L, y: vy, z: s * L * 0.028 }));
    });
    g1EyeLite(rig, 0.855, 0.19, 0.029, 0x44627f, { pupil: 0.62 });
    return { root: rig.root, body: rig.body, tail: null, fins: [], mats: rig.mats, len: L, H, W, bodyMat: rig.bodyMat };
  }
  function buildPuffer(sp, sh) {
    // 河豚：卵圆筒身（hr≈0.62 / wr≈0.55，不过圆）、背灰褐腹白（分界清楚、背部深色小点）、
    // 窄小硬喙嘴（上下两片 + 暗嘴缝）、背/体侧密布短刺（instanced）、小背/臀鳍、圆截尾、小眼有虹膜黑瞳
    const L = sp.len;
    const TOP = [[0, 0.085], [0.07, 0.165], [0.16, 0.235], [0.28, 0.290], [0.40, 0.315], [0.50, 0.320], [0.60, 0.308], [0.70, 0.268], [0.79, 0.208], [0.87, 0.148], [0.925, 0.086], [0.965, 0.058], [0.99, 0.040], [1, 0.032]];
    const BOT = [[0, -0.070], [0.07, -0.140], [0.16, -0.205], [0.28, -0.255], [0.40, -0.278], [0.50, -0.282], [0.60, -0.270], [0.70, -0.238], [0.79, -0.184], [0.87, -0.128], [0.925, -0.074], [0.965, -0.052], [0.99, -0.036], [1, -0.030]];
    const HW = [[0, 0.062], [0.07, 0.125], [0.16, 0.185], [0.28, 0.235], [0.40, 0.264], [0.50, 0.272], [0.60, 0.262], [0.70, 0.226], [0.79, 0.172], [0.87, 0.120], [0.925, 0.070], [0.965, 0.046], [0.99, 0.032], [1, 0.026]];
    const EYE = { s: 0.80, ny: 0.42, r: 0.036 };
    const wl = (s) => -0.15 + 0.022 * Math.sin(s * 15 + 0.6) + 0.012 * Math.sin(s * 37 + 2.4);   // 背腹分界（清楚）
    const PECT = shapeG([[0, 0.30], [-0.30, 0.42], [-0.70, 0.44], [-0.95, 0.26], [-1.0, 0.0], [-0.92, -0.26], [-0.66, -0.42], [-0.28, -0.40], [0, -0.28]], 'x');
    return RG4.make({
      key: 'c4puffer', L, top: TOP, bot: BOT, hw: HW, hr: 0.62, wr: 0.55, phase: Math.random() * 6.28, freq: 3.2, amp: 0.032,
      scale: 'fine', ns: [44, 26], bump: 0.32, rough: 0.62, metal: 0.04, env: 0.55, nx: 64, nr: 30,
      fin: 0x8b7e63, finColors: { main: 0x8b7e63, tail: 0x81745a },
      paint(P) {
        const c = P.c, W = P.W, Hh = P.H;
        let seed = 20260318; const rnd = () => { seed = (seed * 1664525 + 1013904223) >>> 0; return seed / 4294967296; };
        const blob = (s, ny, r, rgb, a) => {
          const gx = P.X(s), gy = P.Y(ny), rx = Math.max(1, r * W), ry = Math.max(1, r * Hh * 0.5 / P.k);
          const g = c.createRadialGradient(gx, gy, 0, gx, gy, rx);
          g.addColorStop(0, 'rgba(' + rgb + ',' + a.toFixed(3) + ')');
          g.addColorStop(0.6, 'rgba(' + rgb + ',' + (a * 0.68).toFixed(3) + ')');
          g.addColorStop(1, 'rgba(' + rgb + ',0)');
          c.save(); c.translate(gx, gy); c.scale(1, ry / rx); c.translate(-gx, -gy);
          c.fillStyle = g; c.fillRect(gx - rx, gy - rx, rx * 2, rx * 2); c.restore();
        };
        P.grad([[1, '#5b5445'], [0.75, '#665f4d'], [0.48, '#7d745d'], [0.22, '#988d73'], [0.05, '#c4bba1'], [-0.08, '#e9e4d5'], [-0.22, '#f7f4ec'], [-0.6, '#f8f5ee'], [-1, '#f1ede1']]);
        // 腹白整片铺满分界线以下（分界清楚），分界线本身略深
        c.save(); c.fillStyle = '#f7f4eb';
        c.beginPath(); c.moveTo(0, P.Y(wl(0)));
        for (let i = 0; i <= 120; i++) { const s = i / 120; c.lineTo(P.X(s), P.Y(wl(s))); }
        c.lineTo(W, Hh); c.lineTo(0, Hh); c.closePath(); c.fill(); c.restore();
        {
          const edge = []; for (let i = 0; i <= 120; i++) { const s = i / 120; edge.push([s, wl(s)]); }
          P.line(edge, 'rgba(98,88,66,0.55)', 0.005);
        }
        // 背部大块深/浅云斑（层次）
        for (let i = 0; i < 26; i++) { const s = 0.05 + rnd() * 0.88, lo = wl(s) + 0.10; blob(s, lo + rnd() * (0.95 - lo), 0.040 + rnd() * 0.070, '74,67,52', 0.22 + rnd() * 0.18); }
        for (let i = 0; i < 12; i++) { const s = 0.06 + rnd() * 0.86, lo = wl(s) + 0.14; blob(s, lo + rnd() * (0.92 - lo), 0.035 + rnd() * 0.050, '176,164,134', 0.20 + rnd() * 0.16); }
        // 背部深色小点（密）
        for (let i = 0; i < 320; i++) {
          const s = 0.06 + rnd() * 0.86, lo = wl(s) + 0.06, ny = lo + rnd() * (0.94 - lo);
          P.ell(s, ny, 0.0048 + rnd() * 0.0052, 'rgb(28,25,18)', 0.5 + rnd() * 0.4);
        }
        // 背脊略深
        P.band(0.04, 0.92, 1.0, 0.55, '44,40,30', 0.36, false);
        // 眼窝 / 胸鳍根 / 吻端
        P.ell(EYE.s, EYE.ny, 0.085, 'rgb(48,42,30)', 0.6);
        P.ell(EYE.s, EYE.ny, 0.058, 'rgb(128,110,68)', 0.4);
        P.ell(0.705, 0.02, 0.065, 'rgb(64,57,44)', 0.45);
        P.ell(0.975, 0.0, 0.07, 'rgb(44,38,26)', 0.6);
        // 腹侧极淡的小点（不破坏腹白）
        for (let i = 0; i < 26; i++) { const s = 0.08 + rnd() * 0.84; P.ell(s, -0.45 - rnd() * 0.42, 0.0035 + rnd() * 0.003, 'rgb(120,112,94)', 0.25 + rnd() * 0.2); }
      },
      eye: { s: EYE.s, ny: EYE.ny, r: EYE.r, depth: 0.62, zf: 0.90, iris: '#c9a44c', pupil: '#05070a', rim: '#3a3223' },
      strip: [
        { s0: 0.215, s1: 0.335, lf: 0.30, n: 12, m: 'main', h: [[0.215, 0], [0.245, 0.030], [0.275, 0.050], [0.305, 0.034], [0.335, 0]] },
        { s0: 0.200, s1: 0.325, lf: 0.30, n: 12, m: 'main', base: 'bot', h: [[0.200, 0], [0.232, 0.030], [0.262, 0.048], [0.295, 0.030], [0.325, 0]] },
      ],
      tail: { shape: 'fanRound', sx: 0.19, sy: 0.25, inset: 0.028, m: 'tail' },
      pects: [{ m: PECT, sx: 0.105, sy: 0.115, s: 0.705, ny: 0.02, zf: 0.84, yaw: 0.95, roll: 0.28, mat: 'main' }],
      extra(c2) {
        const L2 = c2.L;
        // 窄小喙状嘴：上下两片硬喙（角质感）+ 中间暗嘴缝
        const hornM = c2.mkStd(0xcbbe9c, { roughness: 0.32, metalness: 0.06, envMapIntensity: 0.85 });
        const hornL = c2.mkStd(0xb2a582, { roughness: 0.36, metalness: 0.06, envMapIntensity: 0.8 });
        const darkM = c2.mkStd(0x1a140d, { roughness: 0.55, metalness: 0.0 });
        const up = new THREE.Mesh(U.cone, hornM);
        up.scale.set(L2 * 0.030, L2 * 0.080, L2 * 0.040); up.rotation.z = -Math.PI / 2; up.position.set(L2 * 0.480, L2 * 0.014, 0); c2.body.add(up);
        const lo = new THREE.Mesh(U.cone, hornL);
        lo.scale.set(L2 * 0.024, L2 * 0.070, L2 * 0.034); lo.rotation.z = -Math.PI / 2; lo.position.set(L2 * 0.476, -L2 * 0.026, 0); c2.body.add(lo);
        const seam = new THREE.Mesh(EYE_G, darkM);
        seam.scale.set(L2 * 0.022, L2 * 0.006, L2 * 0.016); seam.position.set(L2 * 0.492, -L2 * 0.006, 0); c2.body.add(seam);
        // 短刺：背 / 体侧 / 腹 密布（instanced 小锥；随 root.scale 在膨大时一起放大）
        const spikeM = c2.mkStd(0xc6b895, { roughness: 0.55, metalness: 0.05, envMapIntensity: 0.7 });
        const items = [], rows = 22;
        const ex = -L2 * 0.5 + EYE.s * L2, ey = c2.by(EYE.s, EYE.ny);
        for (let i = 0; i < rows; i++) {
          const s0 = 0.10 + (i / (rows - 1)) * 0.78;
          const off = (i % 2) ? 15 : 0;
          for (let k = -5; k <= 6; k++) {
            const deg = k * 30 + off;
            if (deg > 180) continue;
            const a = deg * Math.PI / 180;
            const s = Math.max(0.06, Math.min(0.89, s0 + (hash(i * 3.1, k * 1.7) - 0.5) * 0.016));
            const aa = a + (hash(i * 5.7 + 2, k * 2.3 + 1) - 0.5) * 0.11;
            const cy = (c2.top(s) + c2.bot(s)) / 2, hh = (c2.top(s) - c2.bot(s)) / 2, w = c2.hw(s);
            const y = cy + hh * Math.cos(aa), z = w * Math.sin(aa);
            const x = -L2 * 0.5 + s * L2;
            if (Math.hypot(x - ex, y - ey) < L2 * 0.085) continue;
            let ny = Math.cos(aa) / Math.max(0.006 * L2, hh), nz = Math.sin(aa) / Math.max(0.004 * L2, w);
            const nl = Math.hypot(ny, nz) || 1; ny /= nl; nz /= nl;
            const len = L2 * 0.046, rad = L2 * 0.0122;
            items.push({ p: [x, y + ny * len * 0.42, z + nz * len * 0.42], r: axisEuler(0, ny, nz), s: [rad, len, rad] });
          }
        }
        c2.body.add(c2.instanced(CONE_G, spikeM, items));
      },
    }, sh);
  }
  function buildAngler(sp, sh) {
    // 鮟鱇鱼：头大且扁宽（前部低而宽 + 不规则轮廓）、口裂从体前 1/3 斜向上开（暗口腔 + 上唇 + 突出大下颌 + 显眼尖牙）、
    // 体表粗糙（rough 0.65）、灰褐/暗红/黑褐云斑 + 浅斑多层、腹白但斑驳、背鳍钓竿从额头弯向前方 + 发光球、短圆尾、胸鳍靠下
    const L = sp.len;
    const TOP = [[0, 0.030], [0.05, 0.040], [0.11, 0.056], [0.19, 0.072], [0.27, 0.092], [0.34, 0.104], [0.40, 0.096], [0.46, 0.114], [0.52, 0.130], [0.58, 0.142], [0.64, 0.134], [0.70, 0.128], [0.765, 0.136], [0.84, 0.128], [0.90, 0.102], [0.945, 0.072], [0.98, 0.036], [1, 0.0]];
    const BOT = [[0, -0.032], [0.05, -0.044], [0.11, -0.058], [0.19, -0.074], [0.27, -0.094], [0.34, -0.104], [0.40, -0.118], [0.46, -0.128], [0.52, -0.140], [0.58, -0.146], [0.64, -0.158], [0.70, -0.150], [0.765, -0.164], [0.84, -0.172], [0.90, -0.160], [0.945, -0.112], [0.975, -0.058], [0.992, -0.022], [1, 0.0]];
    const HW = [[0, 0.020], [0.06, 0.030], [0.14, 0.048], [0.24, 0.075], [0.34, 0.105], [0.44, 0.135], [0.54, 0.165], [0.64, 0.195], [0.74, 0.215], [0.82, 0.228], [0.90, 0.220], [0.945, 0.180], [0.98, 0.115], [1, 0.004]];
    const topC = RG4.curve(TOP, 1), botC = RG4.curve(BOT, 1);      // 以体长 L 为单位（ny 归一到 ±1）
    const cyF = (s) => (topC(s) + botC(s)) / 2, hhF = (s) => (topC(s) - botC(s)) / 2;
    // 口裂：角在体前 1/3（s≈0.71）的中低位、向吻端斜向上开到吻上；中段张开最宽
    const g0 = 0.715;
    const yU = (s) => -0.070 + 0.098 * Math.max(0, Math.min(1, (s - g0) / (0.995 - g0)));
    const wG = (s) => 0.020 + 0.040 * sstep(0.72, 0.86, s) - 0.030 * sstep(0.90, 0.995, s);
    const nyOf = (s, y) => Math.max(-0.97, Math.min(0.97, (y - cyF(s)) / Math.max(0.004, hhF(s))));
    const nyU = (s) => nyOf(s, yU(s)), nyL = (s) => nyOf(s, yU(s) - wG(s));
    const EYE = { s: 0.865, ny: 0.30, r: 0.024 };
    const bulbX = L * 0.555, bulbY = L * 0.40 * 0.68;      // = H*0.68（update 用 H*0.68 摆动发光球）
    return RG4.make({
      key: 'c4angler', L, top: TOP, bot: BOT, hw: HW, hr: 0.40, wr: 0.456, phase: Math.random() * 6.28, freq: 3.0, amp: 0.045,
      scale: 'fine', ns: [46, 24], bump: 1.0, rough: 0.65, metal: 0.05, env: 0.56, nx: 64, nr: 28,
      fin: 0x4c3d31, finColors: { main: 0x4c3d31, tail: 0x43362b },
      paint(P) {
        const c = P.c, W = P.W, Hh = P.H;
        let seed = 918273; const rnd = () => { seed = (seed * 1664525 + 1013904223) >>> 0; return seed / 4294967296; };
        const blob = (s, ny, r, rgb, a) => {
          const gx = P.X(s), gy = P.Y(ny), rx = Math.max(1, r * W), ry = Math.max(1, r * Hh * 0.5 / P.k);
          const g = c.createRadialGradient(gx, gy, 0, gx, gy, rx);
          g.addColorStop(0, 'rgba(' + rgb + ',' + a.toFixed(3) + ')');
          g.addColorStop(0.6, 'rgba(' + rgb + ',' + (a * 0.68).toFixed(3) + ')');
          g.addColorStop(1, 'rgba(' + rgb + ',0)');
          c.save(); c.translate(gx, gy); c.scale(1, ry / rx); c.translate(-gx, -gy);
          c.fillStyle = g; c.fillRect(gx - rx, gy - rx, rx * 2, rx * 2); c.restore();
        };
        P.grad([[1, '#3a2f26'], [0.78, '#4a3c30'], [0.55, '#5f4d3f'], [0.32, '#76614d'], [0.10, '#93806a'], [-0.12, '#b3a089'], [-0.36, '#cdbda3'], [-0.60, '#dcd0b8'], [-0.82, '#d3c5ab'], [-1, '#c2b298']]);
        // 背部：黑褐 / 暗红 / 灰褐 大云斑（多层）
        for (let i = 0; i < 48; i++) {
          const s = 0.03 + rnd() * 0.92, ny = -0.30 + rnd() * 1.25;
          blob(s, ny, 0.025 + rnd() * 0.065, ['30,23,17', '42,32,24', '84,40,26', '96,50,34'][Math.floor(rnd() * 4)], 0.24 + rnd() * 0.30);
        }
        // 浅斑（灰白/黄褐）
        for (let i = 0; i < 36; i++) {
          const s = 0.05 + rnd() * 0.9, ny = -0.20 + rnd() * 1.15;
          blob(s, ny, 0.014 + rnd() * 0.034, ['166,150,126', '140,122,96', '196,182,158'][Math.floor(rnd() * 3)], 0.22 + rnd() * 0.3);
        }
        // 碎斑 / 小点
        for (let i = 0; i < 420; i++) {
          const s = 0.02 + rnd() * 0.96, ny = -0.75 + rnd() * 1.7;
          P.ell(s, ny, 0.0022 + rnd() * 0.0052, rnd() < 0.62 ? 'rgb(26,20,15)' : 'rgb(205,190,164)', 0.25 + rnd() * 0.4);
        }
        // 腹白但不一白片：腹侧灰褐云团 + 斑驳点
        for (let i = 0; i < 30; i++) {
          const s = 0.05 + rnd() * 0.9, ny = -0.62 - rnd() * 0.36;
          blob(s, ny, 0.020 + rnd() * 0.045, ['134,118,96', '108,92,74', '166,150,128'][Math.floor(rnd() * 3)], 0.30 + rnd() * 0.30);
        }
        for (let i = 0; i < 70; i++) { const s = 0.05 + rnd() * 0.9, ny = -0.50 - rnd() * 0.46; P.ell(s, ny, 0.002 + rnd() * 0.004, 'rgb(96,82,66)', 0.3 + rnd() * 0.3); }
        // 背脊深色
        P.band(0.02, 0.97, 1.0, 0.55, '22,17,13', 0.34, false);
        // 头部暗红褐晕
        blob(0.80, 0.30, 0.15, '70,42,30', 0.30); blob(0.66, 0.35, 0.12, '36,27,20', 0.35);
        // 口裂：斜向上开的暗色楔形口腔
        c.save(); c.fillStyle = 'rgba(15,9,6,0.95)'; c.beginPath();
        c.moveTo(P.X(g0), P.Y(nyU(g0)));
        for (let i = 0; i <= 40; i++) { const s = g0 + (0.995 - g0) * i / 40; c.lineTo(P.X(s), P.Y(nyU(s))); }
        for (let i = 40; i >= 0; i--) { const s = g0 + (0.995 - g0) * i / 40; c.lineTo(P.X(s), P.Y(nyL(s))); }
        c.closePath(); c.fill(); c.restore();
        // 下颌（口裂以下到腹）略浅 + 口缘亮线
        c.save(); c.fillStyle = 'rgba(136,118,98,0.42)'; c.beginPath(); c.moveTo(P.X(0.66), P.Y(nyL(0.66)));
        for (let i = 0; i <= 40; i++) { const s = 0.66 + (0.995 - 0.66) * i / 40; c.lineTo(P.X(s), P.Y(nyL(s))); }
        c.lineTo(W, P.Y(-1)); c.lineTo(P.X(0.66), P.Y(-1)); c.closePath(); c.fill(); c.restore();
        {
          const upLine = [], loLine = [];
          for (let i = 0; i <= 30; i++) { const s = g0 + (0.995 - g0) * i / 30; upLine.push([s, nyU(s)]); loLine.push([s, nyL(s)]); }
          P.line(upLine, 'rgba(30,22,16,0.85)', 0.008);
          P.line(upLine.map(p => [p[0], p[1] + 0.07]), 'rgba(170,152,126,0.35)', 0.005);
          P.line(loLine, 'rgba(18,12,8,0.75)', 0.006);
          P.line(loLine.map(p => [p[0], p[1] - 0.08]), 'rgba(196,178,150,0.32)', 0.006);
        }
        // 喉内暗红舌面 + 吻端/口腔前部压暗（端盖取 ny≈0.5 处的颜色）
        blob(0.93, nyL(0.93) + 0.16, 0.05, '84,46,34', 0.40);
        P.ell(0.997, 0.45, 0.07, 'rgb(14,9,7)', 0.95);
        // 鳃裂（松弛弧线）/ 眼窝 / 胸鳍根
        P.line([[0.635, 0.45], [0.612, 0.15], [0.606, -0.25], [0.628, -0.55]], 'rgba(12,8,6,0.62)', 0.009);
        P.line([[0.645, 0.45], [0.622, 0.15], [0.616, -0.25], [0.638, -0.55]], 'rgba(150,130,108,0.30)', 0.005);
        P.ell(EYE.s, EYE.ny, 0.052, 'rgb(26,18,12)', 0.65);
        P.ell(EYE.s, EYE.ny, 0.036, 'rgb(120,96,52)', 0.5);
        P.ell(0.70, -0.62, 0.055, 'rgb(34,26,20)', 0.55);
      },
      eye: { s: EYE.s, ny: EYE.ny, r: EYE.r, depth: 0.60, zf: 0.86, iris: '#b89a50', pupil: '#05070a', rim: '#2a2018' },
      strip: [
        { s0: 0.14, s1: 0.28, lf: 0.45, n: 12, m: 'main', h: [[0.14, 0], [0.18, 0.045], [0.22, 0.065], [0.26, 0.045], [0.28, 0]] },
        { s0: 0.16, s1: 0.29, lf: 0.45, n: 12, m: 'main', base: 'bot', h: [[0.16, 0], [0.195, 0.040], [0.23, 0.058], [0.265, 0.040], [0.29, 0]] },
      ],
      tail: { shape: 'fanRound', sx: 0.165, sy: 0.15, inset: 0.02, m: 'tail' },
      pects: [{ m: 'fanRound', sx: 0.15, sy: 0.15, s: 0.70, ny: -0.52, zf: 0.88, yaw: 1.0, roll: 0.28, mat: 'main' }],
      extra(c2) {
        const L2 = c2.L;
        // 暗口腔（填在吻与下颌之间、向前伸出）+ 突出的大下颌（扁宽、向前下突）
        const mawM = c2.mkStd(0x130c08, { roughness: 0.7, metalness: 0.0, envMapIntensity: 0.3 });
        const maw = new THREE.Mesh(U.sph, mawM);
        maw.scale.set(L2 * 0.078, L2 * 0.038, L2 * 0.160); maw.position.set(L2 * 0.455, -L2 * 0.036, 0); maw.rotation.z = 0.20; c2.body.add(maw);
        const jawM = c2.mkStd(0x6a5847, { roughness: 0.6, metalness: 0.04, envMapIntensity: 0.55 });
        const jaw = new THREE.Mesh(U.sph, jawM);
        jaw.scale.set(L2 * 0.115, L2 * 0.052, L2 * 0.198); jaw.position.set(L2 * 0.425, -L2 * 0.108, 0); jaw.rotation.z = 0.18; c2.body.add(jaw);
        // 上下颌尖牙（instanced；下颌更长、前部最长）
        const toothM = c2.mkStd(0xf2ead6, { roughness: 0.30, metalness: 0.02, envMapIntensity: 0.9 });
        const items = [];
        for (let i = 0; i < 8; i++) {
          const s = 0.972 - i * 0.0225, fr = 1 - i / 8.5;
          const uy = c2.by(s, Math.max(-0.95, nyU(s) - 0.03));
          const ly = c2.by(s, Math.min(0.95, nyL(s) + 0.04));
          const x = -L2 * 0.5 + s * L2;
          const lenU = L2 * (0.038 + 0.020 * fr), lenL = L2 * (0.056 + 0.028 * fr);
          const rU = Math.max(-0.95, nyU(s) - 0.03), rL = Math.min(0.95, nyL(s) + 0.04);
          const zu = Math.max(0.012 * L2, c2.hw(s) * Math.sqrt(Math.max(0.05, 1 - rU * rU)) + 0.004 * L2);
          const zl = Math.max(0.012 * L2, c2.hw(s) * Math.sqrt(Math.max(0.05, 1 - rL * rL)) + 0.004 * L2);
          for (const sd of [-1, 1]) {
            items.push({ p: [x, uy - lenU * 0.34, sd * zu], r: axisEuler(sd * 0.20, -0.95, sd * 0.16), s: [L2 * 0.0072, lenU, L2 * 0.0072] });
            items.push({ p: [x - L2 * 0.012, ly + lenL * 0.32, sd * zl], r: axisEuler(sd * 0.26, 0.93, sd * 0.16), s: [L2 * 0.0078, lenL, L2 * 0.0078] });
          }
        }
        c2.body.add(c2.instanced(CONE_G, toothM, items));
        // 钓竿（illicium）：从额前向上、再向前弯到发光球（球心 y = H*0.68 供 update 摆动）
        const rodM = c2.mkStd(0x3d2f24, { roughness: 0.58, metalness: 0.03, envMapIntensity: 0.6 });
        const curve = new THREE.CatmullRomCurve3([
          new THREE.Vector3(L2 * 0.315, L2 * 0.108, 0),
          new THREE.Vector3(L2 * 0.345, L2 * 0.210, 0),
          new THREE.Vector3(L2 * 0.405, L2 * 0.292, 0),
          new THREE.Vector3(L2 * 0.490, L2 * 0.318, 0),
          new THREE.Vector3(L2 * 0.535, L2 * 0.298, 0),
          new THREE.Vector3(bulbX, bulbY, 0),
        ]);
        c2.body.add(new THREE.Mesh(new THREE.TubeGeometry(curve, 20, L2 * 0.0068, 5, false), rodM));
        const bulb = new THREE.Mesh(EYE_G, new THREE.MeshBasicMaterial({ color: 0xffeebd }));
        bulb.scale.setScalar(L2 * 0.050); bulb.position.set(bulbX, bulbY, 0); c2.body.add(bulb);
        const glow = glowSprite(0xffcf7a, L2 * 0.44, 0.7);
        glow.position.copy(bulb.position); c2.body.add(glow);
        c2.F.lure = { bulb: bulb, glow: glow };
      },
    }, sh);
  }
  // ---------- g5 写实大鱼专用小件 ----------
  const G5 = {
    sph: new THREE.SphereGeometry(1, 10, 7),
    sphLo: new THREE.SphereGeometry(1, 8, 5),
    cone: new THREE.ConeGeometry(1, 1, 8),
    cyl: new THREE.CylinderGeometry(1, 1, 1, 6),
  };
  const TAU = Math.PI * 2;
  function g5Mat(mats, m) { m.userData.baseHex = 0; m.userData.baseEm = 0; mats.push(m); return m; }
  function stdMat(mats, hex, rough, metal, extra) {
    const m = new THREE.MeshStandardMaterial(Object.assign({ color: hex, roughness: rough === undefined ? 0.5 : rough, metalness: metal === undefined ? 0.05 : metal, envMapIntensity: 0.8, emissive: 0, emissiveIntensity: 0 }, extra || {}));
    return g5Mat(mats, m);
  }
  function g5ProfR(pr, sx) {
    sx = clamp01(sx);
    if (sx > pr.maxPos) { const k = Math.min(1, (sx - pr.maxPos) / (1 - pr.maxPos)); return Math.pow(Math.cos(k * Math.PI / 2), pr.nosePow); }
    const k = sx / pr.maxPos; return pr.peduncle + (1 - pr.peduncle) * Math.pow(Math.sin(k * Math.PI / 2), pr.tailPow);
  }
  // 给 buildGeneric 的鱼身材质叠加一段逐像素花纹（物体坐标，比顶点色清晰）
  function wrapBodyMat(mat, key, L, H, W, glsl) {
    const prev = mat.onBeforeCompile;
    mat.onBeforeCompile = (shd, rnd) => {
      if (prev) prev(shd, rnd);
      shd.vertexShader = 'varying vec3 vBP;\n' + shd.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\n  vBP = position;');
      shd.fragmentShader = 'varying vec3 vBP;\nconst float PL = ' + L.toFixed(4) + ';\nconst float PH = ' + H.toFixed(4) + ';\nconst float PW = ' + W.toFixed(4) + ';\n' +
        shd.fragmentShader.replace('#include <color_fragment>', '#include <color_fragment>\n{\n' + glsl + '\n}');
    };
    mat.customProgramCacheKey = () => key;
    mat.needsUpdate = true;
  }
  // 修整鱼身前段形状（头宽扁/收窄等）：fn(t,y,z,x)->[y,z]
  function shapeHead(f, x0, x1, fn) {
    const g = f.body.children[0].geometry, p = g.attributes.position;
    for (let i = 0; i < p.count; i++) {
      const x = p.getX(i), t = sstep(x0, x1, x);
      if (t <= 0) continue;
      const r = fn(t, p.getY(i), p.getZ(i), x);
      p.setY(i, r[0]); p.setZ(i, r[1]);
    }
    g.computeVertexNormals();
  }
  function addEyes(f, L, pos, r, irisHex) {
    r *= 0.85;                                   // 统一缩小 15%
    const mE = stdMat(f.mats, 0x05080b, 0.18, 0.35);
    const mI = stdMat(f.mats, new THREE.Color(irisHex || 0x8a7a48).multiplyScalar(0.5), 0.34, 0.15);
    const mW = new THREE.MeshBasicMaterial({ color: 0xffffff });
    pos.forEach(p => {
      [-1, 1].forEach(sd => {
        const i = new THREE.Mesh(G5.sph, mI); i.scale.set(r, r, r * 0.60); i.position.set(p[0], p[1], sd * p[2]); f.body.add(i);
        const e = new THREE.Mesh(G5.sphLo, mE); e.scale.set(r * 0.62, r * 0.74, r * 0.36); e.position.set(p[0] + r * 0.16, p[1], sd * (p[2] + r * 0.34)); f.body.add(e);
        const w = new THREE.Mesh(G5.sphLo, mW); w.scale.setScalar(r * 0.15); w.position.set(p[0] + r * 0.30, p[1] + r * 0.30, sd * (p[2] + r * 0.52)); f.body.add(w);
      });
    });
  }
  function buildTurtle(sp, sh) {
    const L = sp.len;
    const root = new THREE.Group(), body = new THREE.Group(); root.add(body);
    const mats = [];
    const mk = (hex, ex) => g5Mat(mats, new THREE.MeshStandardMaterial(Object.assign({ color: hex, roughness: 0.68, metalness: 0.03, envMapIntensity: 0.75 }, ex || {})));
    const SA = L * 0.43, SB = L * 0.325, RIMY = -L * 0.02, HD = L * 0.30;   // 背甲长 0.86L，心形（前宽后窄）
    const edgeAt = (th) => { const c = Math.cos(th), s = Math.sin(th); return [SA * c, SB * s * (1 + 0.16 * c - 0.06 * c * c)]; };
    const bzAt = (ex) => Math.max(1e-4, SB * Math.sqrt(Math.max(0.02, 1 - ex * ex)) * (1 + 0.16 * ex - 0.06 * ex * ex));
    const domeY = (x, z) => {
      const ex = Math.max(-0.999, Math.min(0.999, x / SA));
      const bz = bzAt(ex);
      const rr = Math.min(1, Math.sqrt(ex * ex + (z / bz) * (z / bz)));
      return RIMY + HD * Math.pow(Math.cos(rr * Math.PI / 2), 0.70);
    };
    const mShell = mk(0xffffff, { roughness: 0.72, vertexColors: true });
    const mRim = mk(0x5b5a30, { roughness: 0.66 });
    const mBelly = mk(0xe6dcae, { roughness: 0.74 });
    const mSkin = mk(0x8a9460, { roughness: 0.72 });
    const mSkinD = mk(0x6e7849, { roughness: 0.72 });
    const mBeak = mk(0xc9b98a, { roughness: 0.5 });
    const mFlip = mk(0x7d8a55, { roughness: 0.70 });
    const mFlipD = mk(0x697545, { roughness: 0.70 });
    // ---- 背甲穹顶（顶点色同心生长纹：一圈圈橄榄绿褐） ----
    {
      const NT = 36, NR = 8, pos = [0, domeY(0, 0), 0], col = [], idx = [];
      const cA = C(0x3c4622), cB = C(0x566030), cC = C(0x2c3417), tmp = new THREE.Color();
      const pushCol = (x, z) => {
        const ex = Math.max(-0.999, Math.min(0.999, x / SA));
        const bz = bzAt(ex);
        const rr = Math.min(1, Math.sqrt(ex * ex + (z / bz) * (z / bz)));
        tmp.copy(cA).lerp(cC, 0.5 - 0.5 * Math.cos(rr * TAU * 2.0));
        tmp.lerp(cB, sstep(0.55, 1.0, rr) * 0.5);
        col.push(tmp.r, tmp.g, tmp.b);
      };
      pushCol(0, 0);
      for (let j = 1; j <= NR; j++) {
        for (let i = 0; i < NT; i++) {
          const th = (i / NT) * TAU, e = edgeAt(th), r = j / NR;
          const x = e[0] * r, z = e[1] * r;
          pos.push(x, domeY(x, z), z); pushCol(x, z);
        }
      }
      for (let i = 0; i < NT; i++) idx.push(0, 1 + i, 1 + (i + 1) % NT);
      for (let j = 1; j < NR; j++) {
        const a0 = 1 + (j - 1) * NT, b0 = 1 + j * NT;
        for (let i = 0; i < NT; i++) {
          const i2 = (i + 1) % NT;
          idx.push(a0 + i, b0 + i, a0 + i2, a0 + i2, b0 + i, b0 + i2);
        }
      }
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
      g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
      g.setIndex(idx); g.computeVertexNormals();
      const nr = g.attributes.normal; let sy = 0; for (let i = 0; i < nr.count; i += 3) sy += nr.getY(i);
      if (sy < 0) {
        const ia = g.index;
        for (let i = 0; i < ia.count; i += 3) { const t = ia.getX(i + 1); ia.setX(i + 1, ia.getX(i + 2)); ia.setX(i + 2, t); }
        ia.needsUpdate = true; g.computeVertexNormals();
      }
      body.add(new THREE.Mesh(g, mShell));
    }
    // 甲缘管（缘盾的圆边）
    {
      const pts = [];
      for (let i = 0; i < 36; i++) {
        const th = (i / 36) * TAU, e = edgeAt(th);
        pts.push(new THREE.Vector3(e[0], RIMY, e[1]));
      }
      const curve = new THREE.CatmullRomCurve3(pts, true);
      const tube = new THREE.Mesh(new THREE.TubeGeometry(curve, 44, L * 0.028, 6, true), mRim);
      body.add(tube);
    }
    // 腹甲（黄白）
    {
      const g = G5.sph.clone(); g.scale(SA * 0.86, L * 0.060, SB * 0.86); g.translate(0, -L * 0.082, 0);
      body.add(new THREE.Mesh(g, mBelly));
    }
    // ---- 盾片：低多边形放射纹小板（实例化）：5 椎盾 + 4×2 肋盾 + 24 缘盾 ----
    const plateGeo = (() => {
      const N = 12, ps = [], cs = [], ix = [];
      const push = (x, y, z, c) => { ps.push(x, y, z); cs.push(c, c, c); };
      push(0, 0.12, 0, 1.0);
      for (let ring = 0; ring < 2; ring++) {
        const rr = ring === 0 ? 0.52 : 1.0, yy = ring === 0 ? 0.075 : 0.0;
        for (let k = 0; k < N; k++) {
          const a = (k / N) * TAU + Math.PI / 12;
          const rad = rr * (0.86 + 0.14 * Math.cos(6 * a) * rr);
          const c = ring === 0 ? (0.78 + 0.18 * Math.cos(6 * a + 0.5)) : (0.44 + 0.14 * Math.cos(6 * a));
          push(Math.cos(a) * rad, yy, Math.sin(a) * rad, c);
        }
      }
      for (let k = 0; k < N; k++) ix.push(0, 1 + k, 1 + (k + 1) % N);
      for (let k = 0; k < N; k++) {
        const a0 = 1 + k, a1 = 1 + (k + 1) % N, b0 = 1 + N + k, b1 = 1 + N + (k + 1) % N;
        ix.push(a0, b0, a1, a1, b0, b1);
      }
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.Float32BufferAttribute(ps, 3));
      g.setAttribute('color', new THREE.Float32BufferAttribute(cs, 3));
      g.setIndex(ix); g.computeVertexNormals();
      const nr = g.attributes.normal; let sy = 0; for (let i = 0; i < nr.count; i++) sy += nr.getY(i);
      if (sy < 0) {
        const ia = g.index;
        for (let i = 0; i < ia.count; i += 3) { const t = ia.getX(i + 1); ia.setX(i + 1, ia.getX(i + 2)); ia.setX(i + 2, t); }
        ia.needsUpdate = true; g.computeVertexNormals();
      }
      return g;
    })();
    const mPlate = g5Mat(mats, new THREE.MeshStandardMaterial({ color: 0xffffff, vertexColors: true, roughness: 0.63, metalness: 0.04, envMapIntensity: 0.75 }));
    const scPal = [0x667434, 0x77833f, 0x858a48, 0x5b672f, 0x736f3b, 0x8f8f51, 0x525d2b];
    const scList = [];
    const placeOnDome = (x, z, sx, sy, sz, yaw) => {
      const e = L * 0.008;
      const y = domeY(x, z);
      const fx = (domeY(x + e, z) - domeY(x - e, z)) / (2 * e);
      const fz = (domeY(x, z + e) - domeY(x, z - e)) / (2 * e);
      const tx = new THREE.Vector3(1, fx, 0).normalize();
      const tz = new THREE.Vector3(0, fz, 1); tz.addScaledVector(tx, -tz.dot(tx)).normalize();
      const n = new THREE.Vector3().crossVectors(tz, tx).normalize();
      if (yaw) {
        const q = new THREE.Quaternion().setFromAxisAngle(n, yaw);
        tx.applyQuaternion(q); tz.applyQuaternion(q);
      }
      const m4 = new THREE.Matrix4();
      m4.makeBasis(tx.multiplyScalar(sx), n.multiplyScalar(sy), tz.multiplyScalar(sz));
      m4.setPosition(x, y + sy * 0.04, z);
      return m4;
    };
    const addScute = (x, z, sx, sy, sz, ci, yaw) => scList.push({ m: placeOnDome(x, z, sx, sy, sz, yaw || 0), c: scPal[((ci % scPal.length) + scPal.length) % scPal.length] });
    // 5 枚椎盾（中轴，前大后小）
    [-0.300, -0.150, 0, 0.150, 0.305].forEach((v, i) => addScute(L * v, 0, L * (0.078 - 0.006 * Math.abs(i - 2)), L * 0.044, L * 0.104, i));
    // 每侧 4 枚肋盾（沿甲侧，向外倾）
    [-1, 1].forEach(sd => {
      [-0.235, -0.080, 0.075, 0.228].forEach((v, i) => {
        const x = L * v, ex = x / SA;
        const w = bzAt(ex);
        addScute(x, sd * w * 0.60, L * 0.082, L * 0.042, w * 0.36, i + (sd > 0 ? 1 : 4));
      });
    });
    // 缘盾一圈（24 枚，沿甲缘均匀分布）
    {
      const NM = 24;
      for (let i = 0; i < NM; i++) {
        const th = (i / NM) * TAU, e = edgeAt(th);
        addScute(e[0] * 0.92, e[1] * 0.92, L * 0.046, L * 0.030, L * 0.054, i + 2, Math.atan2(e[1] * 0.92, e[0] * 0.92) + Math.PI / 2);
      }
    }
    const scuteM = new THREE.InstancedMesh(plateGeo, mPlate, scList.length);
    {
      const col = new THREE.Color();
      scList.forEach((it, i) => {
        scuteM.setMatrixAt(i, it.m); scuteM.setColorAt(i, col.setHex(it.c));
      });
      scuteM.instanceMatrix.needsUpdate = true;
      if (scuteM.instanceColor) scuteM.instanceColor.needsUpdate = true;
      body.add(scuteM);
    }
    // ---- 颈（粗短、略向上抬）+ 头 + 钝喙状嘴 ----
    const neck = new THREE.Mesh(G5.sph, mSkin);
    neck.scale.set(L * 0.105, L * 0.078, L * 0.082); neck.position.set(L * 0.430, -L * 0.008, 0); body.add(neck);
    const head = new THREE.Mesh(G5.sph, mSkinD);
    head.scale.set(L * 0.118, L * 0.086, L * 0.082); head.position.set(L * 0.540, L * 0.008, 0); body.add(head);
    // 吻端：钝喙（上喙略钩）
    const snout = new THREE.Mesh(G5.sphLo, mBeak);
    snout.scale.set(L * 0.050, L * 0.044, L * 0.050); snout.position.set(L * 0.618, -L * 0.004, 0); body.add(snout);
    const beakU = new THREE.Mesh(G5.cone, mBeak);
    beakU.scale.set(L * 0.034, L * 0.055, L * 0.046); beakU.rotation.z = -Math.PI / 2 - 0.12; beakU.position.set(L * 0.634, L * 0.002, 0); body.add(beakU);
    const mJaw = mk(0x4a462c, { roughness: 0.62 });
    const jaw = new THREE.Mesh(G5.sphLo, mJaw);
    jaw.scale.set(L * 0.046, L * 0.011, L * 0.038); jaw.position.set(L * 0.622, -L * 0.036, 0); body.add(jaw);
    g5EyeAt({ mats, body }, L * 0.588, L * 0.036, L * 0.068, L * 0.021, '#8a7a3e', '#040608', '#161409', 0.55);
    // ---- 鳍状肢：前肢长桨后掠（≈0.47L，向尖端收窄），后肢短桨 ----
    const flipGeo = (() => {
      const g = G5.sph.clone();
      const p = g.attributes.position;
      for (let i = 0; i < p.count; i++) {
        const x = p.getX(i), k = Math.max(0, -x);       // x=-1 为桨尖
        p.setZ(i, p.getZ(i) * (1 - 0.80 * k * k));
        p.setY(i, p.getY(i) * (1 - 0.55 * k * k));
      }
      g.computeVertexNormals();
      return g;
    })();
    const flippers = [];
    const mkFlip = (px, py, pz, sx, sy, sz, ox, yaw, mat) => {
      const piv = new THREE.Group(); piv.position.set(px, py, pz);
      const m = new THREE.Mesh(flipGeo, mat);
      m.scale.set(sx, sy, sz); m.position.set(ox, 0, 0); m.rotation.y = yaw;
      piv.add(m); body.add(piv);
      flippers.push({ piv, side: Math.sign(pz) });
    };
    [-1, 1].forEach(sd => {
      // 前肢：肩部在甲前侧，长桨向后内侧掠
      mkFlip(L * 0.175, -L * 0.050, sd * L * 0.245, L * 0.240, L * 0.021, L * 0.066, -L * 0.175, sd * 0.78, mFlip);
      // 后肢：尾部两侧的短桨
      mkFlip(-L * 0.285, -L * 0.058, sd * L * 0.150, L * 0.120, L * 0.019, L * 0.052, -L * 0.085, sd * 0.90, mFlipD);
    });
    // 短尾
    const tailPiv = new THREE.Group(); tailPiv.position.set(-L * 0.425, -L * 0.050, 0);
    const tg = G5.cone.clone(); tg.rotateZ(Math.PI / 2);
    const tail = new THREE.Mesh(tg, mSkinD);
    tail.scale.set(L * 0.125, L * 0.032, L * 0.032); tail.position.set(-L * 0.055, 0, 0);
    tailPiv.add(tail); body.add(tailPiv);
    return { root, body, tail: tailPiv, fins: [], flippers, mats, len: L, H: L * 0.42, W: L * 0.76 };
  }
  // ---------- 水母（海月水母类写实）：半球伞盖（透光）+ 伞缘 12 瓣 + 内伞 + 4 条褶皱口腕 + 丝状触手 + 4 个生殖腺环 ----------
  const AUX = { sphLo: new THREE.SphereGeometry(1, 12, 8) };

  // 伞盖旋转面：穹顶 + 伞缘 lobes 瓣波浪（kRad/yOff 用来再叠一层略小的内伞）
  function jellyDome(R, Hb, lobes, NU, NT, kRad, yOff, seed) {
    const sd = seed || 0, pos = [], uv = [], idx = [];
    for (let i = 0; i <= NU; i++) {
      const u = i / NU, th = u * 1.92, sR = Math.sin(th), cR = Math.cos(th);
      const rimK = sstep(0.40, 1.0, u);
      for (let j = 0; j <= NT; j++) {
        const phi = (j / NT) * Math.PI * 2;
        const lobe = Math.cos(lobes * phi + 0.22 * Math.sin(3 * phi + 0.6) + sd * 0.9);   // 瓣形略不规则（打破对称）
        const vary = 1 + 0.034 * Math.sin(2 * phi + 1.3 + sd) + 0.020 * Math.sin(5 * phi + 0.4 + sd * 2.1);
        const r = R * kRad * sR * vary * (1 + 0.060 * lobe * rimK);
        const y = Hb * ((cR + 0.342) / 1.342) - 0.070 * R * (0.5 - 0.5 * lobe) * rimK * (0.8 + 0.4 * Math.sin(phi * 2.0 + 0.7 + sd));
        pos.push(r * Math.cos(phi), y * kRad + yOff, r * Math.sin(phi));
        uv.push(j / NT, u);
      }
    }
    for (let i = 0; i < NU; i++) for (let j = 0; j < NT; j++) {
      const a = i * (NT + 1) + j, b = a + 1, c = a + NT + 1, d = c + 1;
      idx.push(a, c, b, b, c, d);
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
    g.setIndex(idx); g.computeVertexNormals();
    const n = g.attributes.normal;
    for (let j = 0; j <= NT; j++) n.setXYZ(j, 0, 1, 0);      // 伞顶极点（退化三角）法线朝上
    return g;
  }

  function buildJelly(sp, sh) {
    const L = sp.len, R = L * 0.440, Hb = L * 0.255;
    const root = new THREE.Group(), body = new THREE.Group(); root.add(body);
    const mats = [];
    const mk = (m, emHex, emI) => { m.userData.baseHex = emHex || 0; m.userData.baseEm = emI || 0; mats.push(m); return m; };

    // 柔和淡蓝青胶质：低饱和、低发光、无清漆（不要霓虹/塑料感）；外伞 / 内伞有色差（内伞略灰紫、更深）
    const mBell = mk(new THREE.MeshPhysicalMaterial({
      color: 0xacc7ca, transparent: true, opacity: 0.50, roughness: 0.52, metalness: 0.0, clearcoat: 0.0,
      transmission: 0.30, thickness: 0.45, ior: 1.33, attenuationColor: new THREE.Color(0x8fb0b8), attenuationDistance: 2.4,
      side: THREE.DoubleSide, depthWrite: false, emissive: 0x2a464e, emissiveIntensity: 0.08, envMapIntensity: 0.35, specularIntensity: 0.28,
    }), 0x2a464e, 0.08);
    const mInner = mk(new THREE.MeshStandardMaterial({ color: 0x92a3b2, transparent: true, opacity: 0.17, side: THREE.DoubleSide, depthWrite: false, roughness: 0.7, metalness: 0, emissive: 0x2b3a48, emissiveIntensity: 0.06 }), 0x2b3a48, 0.06);
    const mRim = mk(new THREE.MeshStandardMaterial({ color: 0xa6c2c6, transparent: true, opacity: 0.34, roughness: 0.55, metalness: 0, emissive: 0x2c444a, emissiveIntensity: 0.06, depthWrite: false }), 0x2c444a, 0.06);
    const mFlap = mk(new THREE.MeshStandardMaterial({ color: 0xb0ccd0, transparent: true, opacity: 0.46, side: THREE.DoubleSide, roughness: 0.55, metalness: 0, emissive: 0x2c444a, emissiveIntensity: 0.06, depthWrite: false }), 0x2c444a, 0.06);
    const mArm = mk(new THREE.MeshStandardMaterial({ color: 0xdad6cf, transparent: true, opacity: 0.46, side: THREE.DoubleSide, roughness: 0.62, metalness: 0, emissive: 0x2a3840, emissiveIntensity: 0.05, depthWrite: false }), 0x2a3840, 0.05);
    const mGonad = mk(new THREE.MeshStandardMaterial({ color: 0xbdaab3, transparent: true, opacity: 0.30, roughness: 0.62, metalness: 0, emissive: 0x231c24, emissiveIntensity: 0.04, depthWrite: false }), 0x231c24, 0.04);
    const mTent = mk(new THREE.MeshStandardMaterial({ color: 0xd2e2e2, transparent: true, opacity: 0.52, roughness: 0.55, metalness: 0, emissive: 0x263c44, emissiveIntensity: 0.05, depthWrite: false }), 0x263c44, 0.05);

    // 外伞 / 内伞（两层瓣形错开，略偏 → 半透明叠加出厚度，边缘不完全重合 → 不塑料、不对称）
    body.add(new THREE.Mesh(jellyDome(R, Hb, 12, 10, 48, 1.00, 0, 0), mBell));
    body.add(new THREE.Mesh(jellyDome(R, Hb, 12, 8, 48, 0.90, -0.040 * R, 1.7), mInner));
    // 伞缘环管（细，淡）
    { const rgs = new THREE.TorusGeometry(1, 0.024, 5, 40); rgs.rotateX(Math.PI / 2); const ring = new THREE.Mesh(rgs, mRim); ring.scale.setScalar(R * 0.935); ring.position.y = -0.024 * R; body.add(ring); }
    // 伞缘瓣（12 个，沿伞缘向外下方垂；随瓣形错开一点）
    { const lap = shapeG([[0, 0.026], [-0.036, 0.033], [-0.072, 0.022], [-0.09, 0], [-0.074, -0.02], [-0.034, -0.032], [0, -0.024]], 'x');
      const items = [];
      for (let k = 0; k < 12; k++) {
        const phi = k * Math.PI / 6 + (hash(k, 6.1) - 0.5) * 0.08;
        const rr = R * 0.935 * (1 + 0.034 * Math.sin(2 * phi + 1.3) + 0.02 * Math.sin(5 * phi + 0.4));
        items.push({ p: [Math.cos(phi) * rr, -0.024 * R, Math.sin(phi) * rr], r: [0, Math.PI - phi, 0.55 + 0.12 * hash(k, 8.3)], s: [L * (1.0 + 0.16 * hash(k, 3.7)), L * (1.0 + 0.16 * hash(k, 3.7)), L * 1.1] });
      }
      body.add(instanced(lap, mFlap, items)); }
    // 4 个生殖腺（缩小、更淡：低饱和灰紫马蹄环，藏在伞内中下部，不再是伞顶粉斑）
    { const gg = new THREE.TorusGeometry(1, 0.24, 5, 16, 4.4);
      const items = [];
      for (let k = 0; k < 4; k++) {
        const phi = k * Math.PI / 2 + 0.78, rr = R * 0.27;
        items.push({ p: [Math.cos(phi) * rr, Hb * 0.46, Math.sin(phi) * rr], r: [-Math.PI / 2, 0, -phi - 5.44], s: [R * 0.095, R * 0.095, R * 0.095] });
      }
      body.add(instanced(gg, mGonad, items)); }
    // 4 条褶皱口腕（带状，向下飘，两侧褶边更明显）
    const armGeo = (seed) => {
      const NS = 14, NW = 6, len = L * 0.70, w0 = L * 0.080;
      const pa = [], ia = [];
      for (let i = 0; i <= NS; i++) {
        const u = i / NS, y = -u * len;
        const flare = Math.pow(u, 1.5) * L * 0.15;
        const w = w0 * (0.62 + 0.80 * u);
        const sway = Math.sin(u * 3.6 + seed) * L * 0.045 * u;
        for (let j = 0; j <= NW; j++) {
          const t = j / NW - 0.5;
          const ruf = Math.sin(u * 12.0 + t * 5.0 + seed * 1.7) * L * 0.052 * (0.25 + 0.85 * u) * (0.4 + 1.2 * Math.abs(t));
          pa.push(flare + sway + ruf + Math.abs(t) * L * 0.022, y, t * w + Math.sin(u * 5.0 + seed) * L * 0.02 * u);
        }
      }
      for (let i = 0; i < NS; i++) for (let j = 0; j < NW; j++) {
        const a = i * (NW + 1) + j, b = a + 1, c = a + NW + 1, d = c + 1;
        ia.push(a, c, b, b, c, d);
      }
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.Float32BufferAttribute(pa, 3));
      g.setIndex(ia); g.computeVertexNormals();
      return g;
    };
    for (let k = 0; k < 4; k++) {
      const arm = new THREE.Mesh(armGeo(0.9 + k * 1.7), mArm);
      arm.position.set(0.028 * L, -0.025 * L, 0);
      arm.rotation.y = k * Math.PI / 2 + 0.5;
      body.add(arm);
    }
    { const man = new THREE.Mesh(AUX.sphLo, mArm); man.scale.set(0.075 * L, 0.105 * L, 0.075 * L); man.position.y = -0.025 * L; body.add(man); }
    // 一圈极细丝状触手（34 条，细锥/线；长短不一，近垂直下垂，轻微自然飘动）
    const TN = 34, tRad = L * 0.0025;
    const tc = new THREE.CatmullRomCurve3([
      new THREE.Vector3(0, 0, 0), new THREE.Vector3(0.034, -0.28, 0.022), new THREE.Vector3(-0.030, -0.55, -0.026),
      new THREE.Vector3(0.034, -0.80, 0.020), new THREE.Vector3(0, -1, 0),
    ]);
    const tentGeo = new THREE.TubeGeometry(tc, 8, tRad, 3, false);
    const tentM = new THREE.InstancedMesh(tentGeo, mTent, TN);
    const tents = [];
    for (let i = 0; i < TN; i++) {
      const phi = (i / TN) * Math.PI * 2 + (hash(i, 3.1) - 0.5) * 0.14;
      tents.push({
        phi, len: L * (0.86 + 0.54 * hash(i, 7.7)),
        ry: (hash(i, 5.5) - 0.5) * 1.4, lean: 0.012 + 0.050 * hash(i, 9.2),
        ph: hash(i, 2.3) * 6.28, spd: 0.70 + 0.40 * hash(i, 4.4),
      });
    }
    body.add(tentM);
    const setTent = (t, ph0) => {
      const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), qt = new THREE.Quaternion(), e = new THREE.Euler();
      const v = new THREE.Vector3(), sc = new THREE.Vector3(), ax = new THREE.Vector3();
      for (let i = 0; i < TN; i++) {
        const o = tents[i], tt = t * o.spd + o.ph + ph0;
        const sa = Math.sin(tt) * 0.070 + Math.sin(tt * 1.6 + 1.1) * 0.032;
        const sb = Math.cos(tt * 0.8 + 0.6) * 0.060;
        q.setFromEuler(e.set(sa, o.ry, sb));
        qt.setFromAxisAngle(ax.set(-Math.sin(o.phi), 0, Math.cos(o.phi)), o.lean + Math.sin(tt * 0.55) * 0.030);
        q.premultiply(qt);
        const rr = R * 0.90 * (1 + 0.03 * Math.sin(2 * o.phi + 1.3));
        v.set(Math.cos(o.phi) * rr, -0.026 * R, Math.sin(o.phi) * rr);
        sc.set(1, o.len, 1);
        m4.compose(v, q, sc);
        tentM.setMatrixAt(i, m4);
      }
      tentM.instanceMatrix.needsUpdate = true;
    };
    setTent(0, 0);
    return { root, body, mats, len: L, H: L * 0.95, W: L * 0.84, setTent, glow: null };
  }
  function buildManta(sp, sh) {
    const L = sp.len;
    const root = new THREE.Group(), body = new THREE.Group(); root.add(body);
    const mats = [];
    const phase = Math.random() * 6.28;
    const ZR = L * 0.10, SPAN = L * 1.12, WINGY = L * 0.20;   // 半翼展 1.12L → 总宽 2.24L
    // 翼面片元着色：背深蓝黑（脊部略亮）/ 肩部两块白-银斑 / 翼缘灰白；腹面白灰 + 5 对鳃裂 + 前端横口
    const fShader = (solid) => [
      'vec2 q = vec2(vMP.x, vMP.z) / PL;',
      'float az = abs(q.y);',
      solid ? 'float isTop = smoothstep(-0.012, 0.016, vMP.y / PL);' : 'float isTop = gl_FrontFacing ? 1.0 : 0.0;',
      // ---- 背：深蓝黑 ----
      'vec3 topC = vec3(0.014, 0.020, 0.030);',
      'topC += vec3(0.010, 0.014, 0.020) * (1.0 - smoothstep(0.0, 0.85, az));',
      'topC += vec3(0.010, 0.013, 0.016) * (0.5 + 0.5 * sin(q.x * 46.0 + az * 9.0)) * (1.0 - smoothstep(0.0, 1.0, az)) * 0.5;',
      // 肩部两块斜向白/银斑
      'vec2 sp = vec2(q.x - 0.255, az - 0.200);',
      'float ca1 = cos(0.66), sa1 = sin(0.66);',
      'sp = vec2(ca1 * sp.x - sa1 * sp.y, sa1 * sp.x + ca1 * sp.y);',
      'float pch = (1.0 - smoothstep(0.60, 1.0, length(vec2(sp.x / 0.150, sp.y / 0.058)))) * smoothstep(0.03, 0.09, az);',
      // 翼缘灰白（翼尖 0.86L 以外）
      'float edge = smoothstep(0.84, 1.10, az);',
      'vec3 topCol = mix(topC, vec3(0.34, 0.37, 0.39), edge * 0.80);',
      'topCol = mix(topCol, vec3(0.80, 0.84, 0.85), pch * 0.94);',
      // ---- 腹：白灰 ----
      'vec3 botC = vec3(0.76, 0.79, 0.78);',
      'botC *= 0.90 + 0.10 * (1.0 - smoothstep(0.0, 0.55, q.x));',
      'botC = mix(botC, vec3(0.54, 0.58, 0.58), edge * 0.80);',
      // 鳃裂 5 对（体盘前部，两列短弧线）
      'float gill = 0.0;',
      'gill += (1.0 - smoothstep(0.004, 0.011, abs(q.x - 0.170))) * smoothstep(0.030, 0.044, az) * (1.0 - smoothstep(0.100, 0.116, az));',
      'gill += (1.0 - smoothstep(0.004, 0.011, abs(q.x - 0.142))) * smoothstep(0.034, 0.048, az) * (1.0 - smoothstep(0.108, 0.124, az));',
      'gill += (1.0 - smoothstep(0.004, 0.011, abs(q.x - 0.114))) * smoothstep(0.036, 0.050, az) * (1.0 - smoothstep(0.112, 0.128, az));',
      'gill += (1.0 - smoothstep(0.004, 0.011, abs(q.x - 0.086))) * smoothstep(0.034, 0.048, az) * (1.0 - smoothstep(0.108, 0.124, az));',
      'gill += (1.0 - smoothstep(0.004, 0.011, abs(q.x - 0.058))) * smoothstep(0.030, 0.044, az) * (1.0 - smoothstep(0.100, 0.116, az));',
      'botC *= 1.0 - 0.58 * gill;',
      // 前端横口（头前下方的暗裂）
      'float mouth = (1.0 - smoothstep(0.012, 0.020, az)) * smoothstep(0.432, 0.452, q.x) * (1.0 - smoothstep(0.470, 0.486, q.x));',
      'botC = mix(botC, vec3(0.05, 0.07, 0.08), mouth * 0.9);',
      'diffuseColor.rgb = mix(botC, topCol, isTop);'
    ].join('\n');
    const mkDiscMat = (key, solid) => {
      const m = new THREE.MeshStandardMaterial({ color: 0xffffff, side: solid ? THREE.FrontSide : THREE.DoubleSide, roughness: 0.52, metalness: 0.08, envMapIntensity: 0.7, emissive: 0, emissiveIntensity: 0 });
      m.userData.baseHex = 0; m.userData.baseEm = 0; mats.push(m);
      m.onBeforeCompile = (shd) => {
        shd.uniforms.uTime = sh.uTime;
        shd.uniforms.uPhase = { value: phase };
        shd.vertexShader = 'uniform float uTime;\nuniform float uPhase;\nvarying vec3 vMP;\n' + shd.vertexShader.replace('#include <begin_vertex>', [
          '#include <begin_vertex>',
          'vMP = position;',
          'float wingK = smoothstep(' + (L * 0.16).toFixed(4) + ', ' + SPAN.toFixed(4) + ', abs(position.z));',
          'transformed.y += sin(uTime * 1.35 + uPhase - abs(position.z) * 2.4) * ' + (L * 0.035).toFixed(4) + ' * wingK;'
        ].join('\n'));
        shd.fragmentShader = 'varying vec3 vMP;\nconst float PL = ' + L.toFixed(4) + ';\nfloat g5h(vec2 p){ return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }\n' +
          shd.fragmentShader.replace('#include <color_fragment>', '#include <color_fragment>\n{\n' + fShader(solid) + '\n}');
      };
      m.customProgramCacheKey = () => key;
      return m;
    };
    const mDisc = mkDiscMat('g5-manta-disc', false);
    const mBody = mkDiscMat('g5-manta-body', true);
    // ---- 左右翼：菱形翼盘（前缘后掠、翼尖尖、后缘前凹、翼面中部厚前缘薄） ----
    const NS = 24, NC = 12;
    const xL = (u) => L * (0.455 - 0.740 * Math.pow(u, 1.10) - 0.040 * Math.pow(u, 4));   // 前缘
    const xT = (u) => L * (-0.400 + 0.075 * Math.pow(u, 2.20));                          // 后缘
    const yB = (u) => L * 0.020 * u * u;                                                 // 翼尖略上翘
    const yTh = (z) => L * (0.052 * Math.exp(-Math.pow(z / (0.50 * L), 2)) + 0.010);     // 中部厚（体盘处最厚）
    const makeWing = (sgn) => {
      const pos = new Float32Array((NS + 1) * (NC + 1) * 3);
      const idx = [];
      let k = 0;
      for (let i = 0; i <= NS; i++) {
        const u = i / NS;
        const z = ZR + u * (SPAN - ZR);
        const a = xT(u), b = xL(u);
        for (let j = 0; j <= NC; j++) {
          const s = j / NC;                       // 0 后缘 → 1 前缘
          const x = a + s * (b - a);
          const y = yB(u) + yTh(z) * Math.pow(Math.max(0, Math.sin(Math.PI * Math.pow(s, 0.78))), 0.80);
          pos[k++] = x; pos[k++] = y; pos[k++] = sgn * z;
        }
      }
      for (let i = 0; i < NS; i++) for (let j = 0; j < NC; j++) {
        const a = i * (NC + 1) + j, b = a + 1, c = a + NC + 1, d = c + 1;
        idx.push(a, c, b, b, c, d);
      }
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.BufferAttribute(pos, 3)); g.setIndex(idx); g.computeVertexNormals();
      const nr = g.attributes.normal; let sy = 0; for (let i = 0; i < nr.count; i += 5) sy += nr.getY(i);
      if (sy < 0) {
        const ia = g.index;
        for (let i = 0; i < ia.count; i += 3) { const t = ia.getX(i + 1); ia.setX(i + 1, ia.getX(i + 2)); ia.setX(i + 2, t); }
        ia.needsUpdate = true; g.computeVertexNormals();
      }
      return g;
    };
    const wings = [];
    [1, -1].forEach(sgn => {
      const m = new THREE.Mesh(makeWing(sgn), mDisc);
      body.add(m); wings.push({ mesh: m, s: sgn });
    });
    // ---- 中央躯干 + 头部（与翼面同材质花纹，坐标烘焙进几何体） ----
    const baked = (sx, sy, sz, tx, ty, tz) => {
      const g = G5.sph.clone(); g.scale(sx, sy, sz); g.translate(tx, ty, tz); return g;
    };
    body.add(new THREE.Mesh(baked(L * 0.44, L * 0.060, L * 0.20, L * 0.015, L * 0.008, 0), mBody));
    body.add(new THREE.Mesh(baked(L * 0.19, L * 0.052, L * 0.150, L * 0.350, L * 0.004, 0), mBody));
    // ---- 两个卷曲头鳍（头前两侧向前伸的“角”，分 3 段：前伸 → 前外 → 向下内卷） ----
    [-1, 1].forEach(sd => {
      const segs = [
        [0.070, 0.019, 0.028, 0.452, -0.004, 0.100, sd * 0.34, 0],
        [0.066, 0.018, 0.024, 0.530, -0.008, 0.128, sd * 0.12, -0.10],
        [0.048, 0.015, 0.019, 0.592, -0.020, 0.140, -sd * 0.28, -0.50],
        [0.030, 0.011, 0.014, 0.622, -0.040, 0.138, -sd * 0.50, -0.95],
      ];
      segs.forEach(sg => {
        const lg = G5.sphLo.clone();
        lg.scale(L * sg[0], L * sg[1], L * sg[2]);
        const m = new THREE.Mesh(lg, mBody);
        m.position.set(L * sg[3], L * sg[4], sd * L * sg[5]);
        m.rotation.y = sg[6]; m.rotation.z = sg[7];
        body.add(m);
      });
    });
    // 眼（头两侧，头鳍后上方）
    g5EyeAt({ mats, body }, L * 0.408, L * 0.034, L * 0.126, L * 0.0155, '#262d33', '#03060a', '#0c1318', 0.5);
    // ---- 小背鳍（尾基前的三角小鳍） ----
    {
      const mD = stdMat(mats, 0x161c22, 0.55, 0.08);
      const dg = shapeG([[0, 0], [-0.055, 0.004], [-0.040, 0.030], [-0.022, 0.048], [-0.006, 0.022]], 'y');
      const dm = new THREE.Mesh(dg, mD);
      dm.scale.set(L * 0.9, L * 0.9, 1); dm.position.set(-L * 0.385, L * 0.050, 0);
      body.add(dm);
    }
    // ---- 细长鞭尾（≈体长 1.0，向后，基部略粗） ----
    const tailPiv = new THREE.Group(); tailPiv.position.set(-L * 0.40, 0, 0);
    const mTail = stdMat(mats, 0x1a2027, 0.55, 0.06);
    const tg = G5.cone.clone(); tg.rotateZ(Math.PI / 2);   // 尖端朝 -x
    const tail = new THREE.Mesh(tg, mTail);
    tail.scale.set(L * 1.0, L * 0.017, L * 0.017);
    tail.position.set(-L * 0.50, 0, 0);
    tailPiv.add(tail);
    body.add(tailPiv);
    return { root, body, mats, len: L, H: WINGY, W: L * 2.24, tail: tailPiv, wings };
  }
  // ================= g4：写实大鱼（tuna / barracuda / mahi / golden / shark）=================
  // 本组只改这 5 个 builder + 下面这组本组私有的辅助函数；buildGeneric / swimify / FIN / SCALES 等共享函数原样不动。
  //  - 躯干：每物种给 背/腹轮廓 (top/bot) 与半宽 (hw) 控制点 → 自定义 UV 的车削体
  //          （u 沿体长 尾→吻；v 绕体一周 背→侧→腹→侧→背）；
  //  - 体色：每物种一张 canvas 贴图（先画“半张展开图”：x=s 尾→吻，y=背→腹，再上下镜像成左右两侧），按种类缓存后克隆；
  //  - 鳍：几何烘焙在鱼体坐标里、与鱼身共用同一套 swimify 参数 → 身体 S 形摆动时鳍根不离开鱼身；
  //  - 尾鳍：几何同样在体坐标里，但挂在尾柄 pivot 组（p.tail）下摆动 → 尾柄与尾鳍无缝。
  const RG4 = (() => {
    // 分段 Hermite 插值（控制点 [[s, v], ...]，s 递增；k 为单位换算）
    const curve = (pts, k) => {
      const n = pts.length, m = new Array(n);
      for (let i = 0; i < n; i++) {
        m[i] = i === 0 ? (pts[1][1] - pts[0][1]) / (pts[1][0] - pts[0][0])
          : i === n - 1 ? (pts[n - 1][1] - pts[n - 2][1]) / (pts[n - 1][0] - pts[n - 2][0])
            : (pts[i + 1][1] - pts[i - 1][1]) / (pts[i + 1][0] - pts[i - 1][0]);
      }
      return (s) => {
        if (s <= pts[0][0]) return pts[0][1] * k;
        if (s >= pts[n - 1][0]) return pts[n - 1][1] * k;
        let i = 0; while (i < n - 2 && s > pts[i + 1][0]) i++;
        const h = pts[i + 1][0] - pts[i][0], t = (s - pts[i][0]) / h;
        const m0 = m[i] * h, m1 = m[i + 1] * h, t2 = t * t, t3 = t2 * t;
        return ((2 * t3 - 3 * t2 + 1) * pts[i][1] + (t3 - 2 * t2 + t) * m0 + (-2 * t3 + 3 * t2) * pts[i + 1][1] + (t3 - t2) * m1) * k;
      };
    };

    // ---- 体色贴图 ----
    // draw(P)：在半张展开图（x: s 尾→吻；y: ny 背 1 → 腹 -1）上作画；P.k = 半体高 / 体长（用于把"世界圆"画成展开图上的椭圆）
    function mkMap(W, H, draw, k) {
      const Hh = H >> 1;
      const c0 = document.createElement('canvas'); c0.width = W; c0.height = Hh;
      const x = c0.getContext('2d');
      const X = (s) => s * W, Y = (ny) => (1 - ny) * 0.5 * Hh;
      const P = {
        c: x, W, H: Hh, k: k || 0.13, X, Y,
        // 沿体高（ny）的纵向渐变，铺满整张半图
        grad(items) {
          const g = x.createLinearGradient(0, 0, 0, Hh);
          for (const it of items) g.addColorStop(Math.max(0, Math.min(1, (1 - it[0]) * 0.5)), it[1]);
          x.fillStyle = g; x.fillRect(0, 0, W, Hh);
        },
        // 软边半透明色带（ny0 > ny1；aPeak 0..1；horizFade 两端水平渐隐）
        band(sx0, sx1, ny0, ny1, rgb, aPeak, horizFade) {
          const y0 = Y(ny0), y1 = Y(ny1), steps = 16;
          for (let i = 0; i < steps; i++) {
            const t = (i + 0.5) / steps;
            const hs = horizFade ? Math.pow(Math.sin(Math.PI * t), 0.5) : 1;
            const g = x.createLinearGradient(0, y0, 0, y1);
            g.addColorStop(0, 'rgba(' + rgb + ',0)');
            g.addColorStop(0.35, 'rgba(' + rgb + ',' + (aPeak * hs).toFixed(3) + ')');
            g.addColorStop(0.7, 'rgba(' + rgb + ',' + (aPeak * 0.85 * hs).toFixed(3) + ')');
            g.addColorStop(1, 'rgba(' + rgb + ',0)');
            const sa = sx0 + (sx1 - sx0) * i / steps, sb = sx0 + (sx1 - sx0) * (i + 1) / steps;
            x.fillStyle = g; x.fillRect(X(sa), y0, X(sb) - X(sa) + 1, y1 - y0);
          }
        },
        // 折线（pts [[s, ny], ...]），线宽 w 以体长 L 为单位
        line(pts, color, w, alpha) {
          x.save(); if (alpha !== undefined) x.globalAlpha = alpha;
          x.strokeStyle = color; x.lineCap = 'round'; x.lineJoin = 'round';
          x.lineWidth = Math.max(1, w * W);
          x.beginPath();
          pts.forEach((p, i) => { const px = X(p[0]), py = Y(p[1]); i ? x.lineTo(px, py) : x.moveTo(px, py); });
          x.stroke(); x.restore();
        },
        // 世界圆（r 以体长 L 为单位）投到展开图上的椭圆（仅填充）
        ell(s, ny, r, color, alpha) {
          x.save(); if (alpha !== undefined) x.globalAlpha = alpha;
          x.fillStyle = color;
          x.beginPath();
          x.ellipse(X(s), Y(ny), r * W, Math.max(1, r * Hh * 0.5 / P.k), 0, 0, Math.PI * 2);
          x.fill(); x.restore();
        },
        poly(pts, fill, alpha) {
          x.save(); if (alpha !== undefined) x.globalAlpha = alpha;
          x.fillStyle = fill; x.beginPath();
          pts.forEach((p, i) => { const px = X(p[0]), py = Y(p[1]); i ? x.lineTo(px, py) : x.moveTo(px, py); });
          x.closePath(); x.fill(); x.restore();
        },
      };
      draw(P);
      // 反荫蔽（背深腹浅）+ 自然动物色（饱和度 ×0.85、明度 ×0.965）+ 细颗粒/稀疏斑点：镜像前对半张图做一次像素处理
      {
        const im = x.getImageData(0, 0, W, Hh), d = im.data;
        for (let j = 0; j < Hh; j++) {
          const ny = 1 - 2 * (j + 0.5) / Hh;
          const cs = 1 - 0.09 * sstep(0.05, 0.95, ny) + 0.025 * sstep(-0.10, -0.90, ny);
          for (let i = 0; i < W; i++) {
            const p = (j * W + i) * 4;
            const h1 = hash(i * 0.37 + 2.1, j * 0.41 + 5.3);
            const h2 = hash((i >> 1) * 0.53 + 3.7, (j >> 1) * 0.91 + 9.1);
            const kk = cs * (0.97 + 0.06 * h1) * (h2 > 0.987 ? 0.88 : (h2 < 0.011 ? 1.06 : 1));
            const r = d[p] * kk, g = d[p + 1] * kk, b = d[p + 2] * kk;
            const L = 0.2126 * r + 0.7152 * g + 0.0722 * b;
            d[p] = Math.max(0, Math.min(255, 0.965 * (L + (r - L) * 0.85)));
            d[p + 1] = Math.max(0, Math.min(255, 0.965 * (L + (g - L) * 0.85)));
            d[p + 2] = Math.max(0, Math.min(255, 0.965 * (L + (b - L) * 0.85)));
          }
        }
        x.putImageData(im, 0, 0);
      }
      const c = document.createElement('canvas'); c.width = W; c.height = H;
      const x2 = c.getContext('2d');
      x2.drawImage(c0, 0, 0);
      x2.save(); x2.translate(0, H); x2.scale(1, -1); x2.drawImage(c0, 0, 0); x2.restore();
      const t = new THREE.CanvasTexture(c);
      t.flipY = false; t.wrapS = t.wrapT = THREE.ClampToEdgeWrapping; t.anisotropy = 4;
      if ('colorSpace' in t) t.colorSpace = THREE.SRGBColorSpace;
      return t;
    }
    const cache = {};
    const kindMap = (key, W, H, draw, k) => {
      if (!cache[key]) cache[key] = mkMap(W, H, draw, k);
      const t = cache[key].clone(); t.needsUpdate = true; return t;
    };

    // ---- 眼睛贴图：球极（v=1，canvas 底）= 正前方瞳孔，往回依次是金色环 / 暗虹膜 / 暗眼眶 ----
    const eyeCache = {};
    function eyeMap(key, iris, pupil, rim) {
      if (!eyeCache[key]) {
        const W = 96, H = 384, c = document.createElement('canvas'); c.width = W; c.height = H;
        const x = c.getContext('2d');
        x.fillStyle = rim; x.fillRect(0, 0, W, H);
        // 虹膜压暗（原色 ×0.62）+ 内圈金色环（暗金 → 亮金 → 暗金线），再黑瞳孔 + 一小点白高光
        const dark = shadeHex(iris, 0.62);
        const g = x.createLinearGradient(0, H * 0.50, 0, H * 0.90);
        g.addColorStop(0, rim); g.addColorStop(0.16, dark); g.addColorStop(0.50, dark);
        g.addColorStop(0.60, '#1a160f'); g.addColorStop(0.66, '#9c7428');
        g.addColorStop(0.76, '#d2a844'); g.addColorStop(0.83, '#7c5a1e');
        g.addColorStop(0.88, '#0c0b09');
        x.fillStyle = g; x.fillRect(0, H * 0.50, W, H * 0.40);
        x.globalAlpha = 0.20; x.strokeStyle = '#14120e'; x.lineWidth = 2;
        for (let i = 0; i < 24; i++) { const px = (i + 0.5) / 24 * W; x.beginPath(); x.moveTo(px, H * 0.54); x.lineTo(px, H * 0.66); x.stroke(); }
        x.globalAlpha = 1;
        // 黑色瞳孔
        x.fillStyle = pupil; x.fillRect(0, H * 0.875, W, H * 0.125);
        // 一点白色高光（很小，不卡通）
        const gl = x.createRadialGradient(W * 0.31, H * 0.915, 0, W * 0.31, H * 0.915, W * 0.15);
        gl.addColorStop(0, 'rgba(255,255,255,0.92)'); gl.addColorStop(0.55, 'rgba(255,255,255,0.42)'); gl.addColorStop(1, 'rgba(255,255,255,0)');
        x.fillStyle = gl; x.fillRect(W * 0.12, H * 0.89, W * 0.42, H * 0.075);
        const t = new THREE.CanvasTexture(c);
        t.flipY = false; t.wrapS = THREE.RepeatWrapping; t.wrapT = THREE.ClampToEdgeWrapping;
        if ('colorSpace' in t) t.colorSpace = THREE.SRGBColorSpace;
        eyeCache[key] = t;
      }
      const o = eyeCache[key].clone(); o.needsUpdate = true; return o;
    }

    // SCALES 贴图的 [rows(沿体长), cols(绕体周)]
    const SC_META = { fine: [34, 88], mid: [24, 64], large: [14, 40] };

    // ---- 躯干几何 ----
    function bodyGeo(o, L, top, bot, hw) {
      const NX = o.nx || 54, NR = o.nr || 20, sq = o.sq || 1, cols = NR + 1, rows = NX + 1;
      const pos = new Float32Array(rows * cols * 3), uv = new Float32Array(rows * cols * 2), nor = new Float32Array(rows * cols * 3);
      const MIDa = new Float32Array(rows);
      const MID = (i) => MIDa[i];
      for (let i = 0; i < rows; i++) {
        const u = i / NX, s = 0.5 - 0.5 * Math.cos(Math.PI * u);
        let yt = top(s), yb = bot(s);
        if (yt - yb < 0.008 * L) { const m = (yt + yb) / 2, h = 0.004 * L; yt = m + h; yb = m - h; }
        const mid = (yt + yb) / 2, half = (yt - yb) / 2, w = Math.max(0.0015 * L, hw(s));
        MIDa[i] = mid;
        for (let j = 0; j < cols; j++) {
          const t = j / NR, a = t * Math.PI * 2;
          let cyy = Math.cos(a), sz = Math.sin(a);
          if (sq !== 1) { cyy = Math.sign(cyy) * Math.pow(Math.abs(cyy), sq); sz = Math.sign(sz) * Math.pow(Math.abs(sz), sq); }
          const k = i * cols + j;
          pos[k * 3] = -L * 0.5 + s * L; pos[k * 3 + 1] = mid + half * cyy; pos[k * 3 + 2] = w * sz;
          uv[k * 2] = s; uv[k * 2 + 1] = t;
        }
      }
      // 法线：i 方向差分 × j 方向差分（j 首尾相接，背脊不留接缝）
      const P = (i, j) => { const k = (i * cols + ((j % NR) + NR) % NR) * 3; return [pos[k], pos[k + 1], pos[k + 2]]; };
      for (let i = 0; i < rows; i++) {
        const i0 = Math.max(0, i - 1), i1 = Math.min(rows - 1, i + 1);
        for (let j = 0; j < cols; j++) {
          const a = P(i1, j), b = P(i0, j), c = P(i, j + 1), d = P(i, j - 1);
          const ux = a[0] - b[0], uy = a[1] - b[1], uz = a[2] - b[2];
          const vx = c[0] - d[0], vy = c[1] - d[1], vz = c[2] - d[2];
          let nx = vy * uz - vz * uy, ny = vz * ux - vx * uz, nz = vx * uy - vy * ux;
          const l = Math.sqrt(nx * nx + ny * ny + nz * nz) || 1;
          const k = (i * cols + j) * 3;
          nor[k] = nx / l; nor[k + 1] = ny / l; nor[k + 2] = nz / l;
        }
      }
      // 尾端 / 吻端封口（中心点 + 扇形三角），避免尾鳍根部露洞
      const nV = rows * cols;
      const pos2 = new Float32Array((nV + 2) * 3), nor2 = new Float32Array((nV + 2) * 3), uv2 = new Float32Array((nV + 2) * 2);
      pos2.set(pos); nor2.set(nor); uv2.set(uv);
      const c0 = nV, c1 = nV + 1;
      pos2[c0 * 3] = pos[0]; pos2[c0 * 3 + 1] = MID(0); pos2[c0 * 3 + 2] = 0;
      pos2[c1 * 3] = pos[NX * cols * 3]; pos2[c1 * 3 + 1] = MID(NX); pos2[c1 * 3 + 2] = 0;
      nor2[c0 * 3] = -1; nor2[c1 * 3] = 1;
      uv2[c0 * 2] = 0; uv2[c0 * 2 + 1] = 0.5; uv2[c1 * 2] = 1; uv2[c1 * 2 + 1] = 0.5;
      const idx = new Uint16Array(NX * NR * 6 + NR * 6); let q = 0;
      for (let i = 0; i < NX; i++) for (let j = 0; j < NR; j++) {
        const a = i * cols + j, b = a + cols, d = a + 1, c = b + 1;
        idx[q++] = a; idx[q++] = d; idx[q++] = b; idx[q++] = b; idx[q++] = d; idx[q++] = c;
      }
      for (let j = 0; j < NR; j++) {
        idx[q++] = c0; idx[q++] = j + 1; idx[q++] = j;
        idx[q++] = c1; idx[q++] = NX * cols + j; idx[q++] = NX * cols + j + 1;
      }
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.BufferAttribute(pos2, 3));
      g.setAttribute('normal', new THREE.BufferAttribute(nor2, 3));
      g.setAttribute('uv', new THREE.BufferAttribute(uv2, 2));
      g.setIndex(new THREE.BufferAttribute(idx, 1));
      return g;
    }

    // ---- 贴背/贴腹的鳍：鳍根沿体表轮廓，可后掠（lean），几何直接烘焙在鱼体坐标里 ----
    function stripGeo(L, base, sign, s0, s1, hFn, lean, n, sink) {
      n = n || 20;
      const sk = sink === undefined ? 0.012 * L : sink;
      const pos = [], uv = [], idx = [];
      for (let i = 0; i <= n; i++) {
        const t = i / n, s = s0 + (s1 - s0) * t;
        const x = -L * 0.5 + s * L, y0 = base(s) - sign * sk, hh = Math.max(0, hFn(s));
        pos.push(x, y0, 0, x + (lean ? lean(s) : 0), base(s) + sign * hh, 0);
        uv.push(t, 0, t, 1);
      }
      for (let i = 0; i < n; i++) {
        const a = i * 2, b = a + 1, c = a + 2, d = a + 3;
        idx.push(a, c, b, b, c, d);
      }
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
      g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
      g.setIndex(idx); g.computeVertexNormals();
      return g;
    }

    // 合并若干几何（烘焙后的小件：离鳍、鳍条等）成一个 → 一次 draw call
    function mergeGeos(list) {
      const parts = []; let n = 0;
      for (const g of list) { const ng = g.index ? g.toNonIndexed() : g; parts.push(ng); n += ng.attributes.position.count; }
      const pos = new Float32Array(n * 3), uv = new Float32Array(n * 2);
      let o = 0;
      for (const g of parts) {
        pos.set(g.attributes.position.array, o * 3);
        if (g.attributes.uv) uv.set(g.attributes.uv.array, o * 2);
        o += g.attributes.position.count;
      }
      const m = new THREE.BufferGeometry();
      m.setAttribute('position', new THREE.BufferAttribute(pos, 3));
      m.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
      m.computeVertexNormals();
      return m;
    }

    // ---- 本组 5 种鱼用到的鳍形状（单位坐标，根部在原点；轴 'x' = 向尾伸展，'y' = 向上伸展）----
    const SH = {
      crescent: shapeG([[0, 0.26], [-0.20, 0.55], [-0.44, 0.84], [-0.70, 1.0], [-0.60, 0.74], [-0.50, 0.48], [-0.43, 0.22], [-0.40, 0.0], [-0.43, -0.22], [-0.50, -0.48], [-0.60, -0.74], [-0.70, -1.0], [-0.44, -0.84], [-0.20, -0.55], [0, -0.26]], 'x'),
      forkDeep: shapeG([[0, 0.36], [-0.22, 0.62], [-0.48, 0.86], [-0.78, 1.0], [-0.62, 0.72], [-0.50, 0.42], [-0.42, 0.14], [-0.38, 0.0], [-0.42, -0.14], [-0.50, -0.42], [-0.62, -0.72], [-0.78, -1.0], [-0.48, -0.86], [-0.22, -0.62], [0, -0.36]], 'x'),
      sharkTail: shapeG([[0, 0.20], [-0.34, 0.52], [-0.66, 0.84], [-0.92, 1.02], [-0.80, 0.74], [-0.66, 0.44], [-0.52, 0.12], [-0.46, -0.08], [-0.48, -0.26], [-0.58, -0.38], [-0.68, -0.50], [-0.46, -0.42], [-0.24, -0.18], [0, -0.20]], 'x'),
      fanRound: shapeG([[0, 0.53], [-0.28, 0.66], [-0.58, 0.80], [-0.84, 0.76], [-0.98, 0.50], [-1.0, 0.0], [-0.98, -0.50], [-0.84, -0.76], [-0.58, -0.80], [-0.28, -0.66], [0, -0.53]], 'x'),
      pectLong: shapeG([[0, 0.09], [-0.32, 0.12], [-0.70, 0.09], [-1.0, 0.0], [-0.74, -0.06], [-0.36, -0.07], [0, -0.08]], 'x'),
      pectShort: shapeG([[0, 0.08], [-0.34, 0.10], [-0.72, 0.05], [-0.96, -0.04], [-0.68, -0.07], [-0.32, -0.07], [0, -0.07]], 'x'),
      pelvic: shapeG([[0, 0.06], [-0.42, 0.08], [-0.86, -0.02], [-0.60, -0.10], [0, -0.075]], 'x'),
      finletD: shapeG([[0, 0], [-0.10, 0.02], [-0.16, 0.10], [-0.05, 0.115], [0.02, 0.05]], 'x'),
      finletV: shapeG([[0, 0], [-0.10, -0.02], [-0.16, -0.10], [-0.05, -0.115], [0.02, -0.05]], 'x'),
      keel: shapeG([[0.02, 0.020], [-0.11, 0.004], [-0.11, -0.004], [0.02, -0.020]], 'x'),
    };

    // ---- 组装一条鱼 ----
    function make(o, sh) {
      const L = o.L, H = L * o.hr, W = L * o.wr;
      const root = new THREE.Group(), body = new THREE.Group(); root.add(body);
      const mats = [];
      const top = curve(o.top, L), bot = curve(o.bot, L), hw = curve(o.hw, L);
      const cy = (s) => (top(s) + bot(s)) / 2, hh = (s) => Math.max(0.002 * L, (top(s) - bot(s)) / 2);
      const by = (s, ny) => cy(s) + hh(s) * ny;

      // 鱼身：体色贴图 + 鳞片法线（旋转 90° 让鳞片的游离缘朝尾）
      const nm = (() => {
        const t = SCALES[o.scale || 'mid'].normalMap.clone(); t.needsUpdate = true;
        const meta = SC_META[o.scale || 'mid'], ns = o.ns || [60, 30];
        t.center.set(0.5, 0.5); t.rotation = Math.PI / 2;
        t.repeat.set(ns[0] / meta[0], ns[1] / meta[1]);
        return t;
      })();
      const bmat = new THREE.MeshPhysicalMaterial({
        map: kindMap(o.key, o.texW || 1024, o.texH || 512, o.paint, o.hr / 2),
        normalMap: nm, normalScale: new THREE.Vector2(o.bump === undefined ? 0.5 : o.bump, o.bump === undefined ? 0.5 : o.bump),
        roughnessMap: (() => {
          const t = SCALES[o.scale || 'mid'].roughMap.clone(); t.needsUpdate = true;
          const meta = SC_META[o.scale || 'mid'], ns = o.ns || [60, 30];
          t.center.set(0.5, 0.5); t.rotation = Math.PI / 2;
          t.repeat.set(ns[0] / meta[0], ns[1] / meta[1]);
          return t;
        })(),
        roughness: bodyRough(o.rough, 0.58), metalness: bodyMetal(o.metal, 0.03),
        clearcoat: 0.05, clearcoatRoughness: 0.72, envMapIntensity: o.env || 0.85, emissive: 0x000000, emissiveIntensity: 0,
      });
      bmat.userData.baseHex = 0; bmat.userData.baseEm = 0; mats.push(bmat);
      const FREQ = o.freq || 2.9, AMP = o.amp || 0.06;
      swimify(bmat, sh, o.phase, FREQ, AMP, L);
      body.add(new THREE.Mesh(bodyGeo(o, L, top, bot, hw), bmat));

      // 材质
      const mkFin = (hex, rough) => {
        const m = new THREE.MeshPhysicalMaterial({
          color: natHex(hex), map: FIN_TEX, side: THREE.DoubleSide, roughness: rough === undefined ? 0.58 : rough, metalness: 0.02,
          clearcoat: 0.05, clearcoatRoughness: 0.65, envMapIntensity: 0.46, emissive: 0x000000,
        });
        m.userData.baseHex = 0; m.userData.baseEm = 0; mats.push(m);
        swimify(m, sh, o.phase, FREQ, AMP, L);   // 与鱼身同一位移 → 贴着鱼身的鳍随身体一起弯
        return m;
      };
      const mkStd = (hex, ex) => {
        const m = new THREE.MeshStandardMaterial(Object.assign({ color: hex, roughness: 0.42, metalness: 0.10, envMapIntensity: 0.7, emissive: 0x000000, emissiveIntensity: 0 }, ex || {}));
        m.userData.baseHex = 0; m.userData.baseEm = 0; mats.push(m); return m;
      };
      const fmat = {};
      // 胸鳍（light / pect 材质）半透明一点：能看到一点身后的水色与体侧
      const PECT_OP = { light: 0.84, pect: 0.85 };
      const FM = (name) => {
        if (!fmat[name]) {
          fmat[name] = mkFin((o.finColors && o.finColors[name]) || o.fin);
          if (PECT_OP[name]) { fmat[name].transparent = true; fmat[name].opacity = PECT_OP[name]; fmat[name].depthWrite = true; fmat[name].needsUpdate = true; }
        }
        return fmat[name];
      };
      const fins = [];

      // 贴背 / 贴腹的鳍（strip）
      (o.strip || []).forEach(st => {
        const hFn = curve(st.h, L), lf = st.lf === undefined ? 0.4 : st.lf;
        const g = stripGeo(L, st.base === 'bot' ? bot : top, st.base === 'bot' ? -1 : 1, st.s0, st.s1, hFn, lf > 0 ? (s) => -lf * hFn(s) : null, st.n || 20, st.sink);
        body.add(new THREE.Mesh(g, FM(st.m || 'main')));
      });

      // 尾鳍：pivot 组挂在尾柄
      let tail = null;
      if (o.tail) {
        const t = o.tail, px = -L * 0.5 + L * (t.inset === undefined ? 0.03 : t.inset), py = L * (t.y || 0);
        tail = new THREE.Group(); tail.position.set(px, py, 0);
        const tg = (typeof t.shape === 'string' ? SH[t.shape] : t.shape).clone();
        tg.scale(L * t.sx, L * t.sy, 1); tg.translate(px, py, 0);
        const tm = new THREE.Mesh(tg, FM(t.m || 'tail')); tm.position.set(-px, -py, 0);
        tail.add(tm); body.add(tail);
      }

      // 胸鳍（可小幅扇动，进 fins 数组）
      (o.pects || []).forEach(ps => {
        const shp = typeof ps.m === 'string' ? SH[ps.m] : ps.m;
        [-1, 1].forEach(sd => {
          const m = new THREE.Mesh(shp, FM(ps.mat || 'main'));
          m.scale.set(L * ps.sx, L * ps.sy, 1);
          const s = ps.s, ny = ps.ny === undefined ? -0.08 : ps.ny;
          m.position.set(-L * 0.5 + s * L, by(s, ny), sd * Math.max(0.004 * L, hw(s) * (ps.zf === undefined ? 0.86 : ps.zf) * Math.sqrt(Math.max(0.06, 1 - ny * ny))));
          m.rotation.y = sd * (ps.yaw === undefined ? 1.0 : ps.yaw);
          m.rotation.x = sd * (ps.roll === undefined ? 0.22 : ps.roll);
          body.add(m); fins.push(m);
        });
      });

      // 腹鳍等静态侧鳍
      (o.side || []).forEach(ps => {
        const shp = typeof ps.m === 'string' ? SH[ps.m] : ps.m;
        [-1, 1].forEach(sd => {
          const m = new THREE.Mesh(shp, FM(ps.mat || 'main'));
          m.scale.set(L * ps.sx, L * ps.sy, 1);
          const s = ps.s, ny = ps.ny === undefined ? -0.84 : ps.ny;
          m.position.set(-L * 0.5 + s * L, by(s, ny), sd * Math.max(0.003 * L, hw(s) * (ps.zf === undefined ? 0.74 : ps.zf) * Math.sqrt(Math.max(0.06, 1 - ny * ny))));
          m.rotation.y = sd * (ps.yaw === undefined ? 0.3 : ps.yaw);
          m.rotation.z = ps.rz === undefined ? 0.5 : ps.rz;
          m.rotation.x = sd * (ps.roll || 0);
          body.add(m);
        });
      });

      // 眼睛：一颗低面球贴眼睛贴图（球极朝外 = 瞳孔）；整体缩小 15%，不卡通大眼
      if (o.eye) {
        const eo = o.eye, es = eo.s, en = eo.ny, er = L * eo.r * 0.85;
        const em = new THREE.MeshPhysicalMaterial({ map: eyeMap(o.key, eo.iris, eo.pupil, eo.rim), roughness: 0.14, metalness: 0.06, clearcoat: 0.28, clearcoatRoughness: 0.08, envMapIntensity: 1.3 });
        em.userData.baseHex = 0; em.userData.baseEm = 0; mats.push(em);
        const gP = new THREE.SphereGeometry(1, 14, 9); gP.rotateX(Math.PI / 2);
        const gN = gP.clone().rotateX(Math.PI);
        const ez = hw(es) * Math.sqrt(Math.max(0.05, 1 - en * en));
        [-1, 1].forEach(sd => {
          const m = new THREE.Mesh(sd > 0 ? gP : gN, em);
          m.scale.set(er, er, er * (eo.depth || 0.62));
          // 缩 15% 后略微外推（+0.14·er），保证眼球露出体表的深度与旧版相当、不被体表吃掉
          m.position.set(-L * 0.5 + es * L, by(es, en), sd * (ez * (eo.zf === undefined ? 0.84 : eo.zf) + er * 0.14));
          body.add(m);
        });
      }

      const f = { root, body, tail, fins, mats, len: L, H, W, bodyMat: bmat };
      if (o.extra) o.extra({ body, mats, FM, mkStd, F: f, fins, L, H, W, top, bot, hw, by, mergeGeos, shapeG, instanced, U, glowSprite });
      return f;
    }

    return { curve, mkMap, kindMap, eyeMap, bodyGeo, stripGeo, mergeGeos, make, SH };
  })();

  // ---------- 1. 金枪鱼（蓝鳍/黄鳍）：流线纺锤 + 淡黄侧带 + 两背鳍 + 背腹两排黄离鳍 + 新月尾 ----------
  function buildTuna(sp, sh) {
    const L = sp.len;
    return RG4.make({
      key: 'tuna', L, hr: 0.275, wr: 0.235, phase: Math.random() * 6.28, freq: 3.0, amp: 0.055,
      scale: 'fine', ns: [64, 34], bump: 0.30, rough: 0.50, metal: 0.04, env: 0.85,
      top: [[0, 0.032], [0.05, 0.044], [0.14, 0.064], [0.30, 0.100], [0.46, 0.128], [0.58, 0.141], [0.68, 0.135], [0.78, 0.110], [0.86, 0.080], [0.92, 0.050], [0.97, 0.024], [1, 0.006]],
      bot: [[0, -0.034], [0.05, -0.046], [0.14, -0.066], [0.30, -0.100], [0.46, -0.126], [0.58, -0.137], [0.68, -0.128], [0.78, -0.104], [0.86, -0.078], [0.92, -0.050], [0.97, -0.026], [1, -0.006]],
      hw: [[0, 0.008], [0.08, 0.032], [0.18, 0.064], [0.32, 0.094], [0.48, 0.113], [0.60, 0.118], [0.70, 0.111], [0.80, 0.093], [0.88, 0.070], [0.94, 0.042], [0.98, 0.016], [1, 0.003]],
      fin: 0x1b3653, finColors: { main: 0x1b3653, tail: 0x172f4a, alt: 0xe0b737, light: 0x476d8c },
      paint(P) {
        P.grad([[1, '#05172d'], [0.80, '#0a2644'], [0.56, '#1b3f60'], [0.36, '#54758d'], [0.16, '#8fa6b6'], [-0.06, '#bdcbd4'], [-0.28, '#dbe4e9'], [-0.55, '#eef3f6'], [-0.82, '#fafcfc'], [-1, '#f2f6f8']]);
        // 肩部金属银光
        const gs = P.c.createRadialGradient(P.X(0.62), P.Y(0.18), 0, P.X(0.62), P.Y(0.18), 0.36 * P.W);
        gs.addColorStop(0, 'rgba(214,232,244,0.34)'); gs.addColorStop(0.55, 'rgba(196,218,234,0.12)'); gs.addColorStop(1, 'rgba(180,206,226,0)');
        P.c.fillStyle = gs; P.c.fillRect(0, 0, P.W, P.H);
        // 体侧淡黄带（黄鳍金枪鱼）
        P.band(0.16, 0.88, 0.26, -0.32, '236,200,84', 0.52, true);
        // 体侧银色纵亮带（纺锤体反光）
        P.band(0.10, 0.93, 0.30, 0.02, '226,238,246', 0.28, true);
        // 脊背压深蓝黑
        P.band(0.02, 0.97, 1.0, 0.52, '6,20,42', 0.55, false);
        // 侧线
        P.line([[0.16, 0.10], [0.32, 0.16], [0.48, 0.235], [0.62, 0.29], [0.74, 0.285], [0.84, 0.22]], 'rgba(228,236,242,0.42)', 0.006);
        P.line([[0.16, 0.085], [0.32, 0.145], [0.48, 0.22], [0.62, 0.275], [0.74, 0.27], [0.84, 0.205]], 'rgba(10,26,46,0.30)', 0.004);
        // 鳃盖 / 前鳃盖
        P.line([[0.790, 0.62], [0.826, 0.34], [0.838, 0.04], [0.826, -0.26], [0.792, -0.56]], 'rgba(6,18,34,0.62)', 0.010);
        P.line([[0.800, 0.62], [0.836, 0.34], [0.848, 0.04], [0.836, -0.26], [0.802, -0.56]], 'rgba(226,236,244,0.32)', 0.006);
        P.line([[0.856, 0.34], [0.872, 0.06], [0.864, -0.28]], 'rgba(6,18,34,0.28)', 0.006);
        // 嘴（短，下颌略突）
        P.line([[0.998, -0.02], [0.970, -0.09], [0.936, -0.135]], 'rgba(5,12,22,0.88)', 0.011);
        P.line([[0.936, -0.135], [0.910, -0.24], [0.902, -0.34]], 'rgba(5,12,22,0.38)', 0.008);
        P.line([[0.992, -0.07], [0.948, -0.19], [0.918, -0.33]], 'rgba(240,246,250,0.22)', 0.006);
        // 眼窝 / 鼻孔
        P.ell(0.866, 0.20, 0.038, 'rgba(6,20,38,0.62)');
        P.ell(0.866, 0.20, 0.030, 'rgba(150,176,196,0.28)');
        P.ell(0.935, 0.075, 0.007, 'rgba(6,16,30,0.7)');
      },
      eye: { s: 0.862, ny: 0.19, r: 0.0195, depth: 0.62, zf: 0.86, iris: '#b9c4c8', pupil: '#06080a', rim: '#2c3b48' },
      strip: [
        // 第一背鳍：距头约 0.3L
        { s0: 0.585, s1: 0.700, lf: 0.55, n: 18, m: 'main', h: [[0.585, 0], [0.610, 0.048], [0.635, 0.092], [0.660, 0.105], [0.682, 0.070], [0.696, 0.028], [0.700, 0]] },
        // 第二背鳍（靠尾）
        { s0: 0.270, s1: 0.360, lf: 0.60, n: 14, m: 'main', h: [[0.270, 0], [0.288, 0.036], [0.305, 0.062], [0.320, 0.066], [0.340, 0.040], [0.356, 0.012], [0.360, 0]] },
        // 臀鳍（与第二背鳍相对）
        { s0: 0.265, s1: 0.352, lf: 0.60, n: 14, m: 'main', base: 'bot', h: [[0.265, 0], [0.283, 0.038], [0.300, 0.060], [0.315, 0.062], [0.335, 0.038], [0.350, 0.012], [0.352, 0]] },
      ],
      tail: { shape: 'crescent', sx: 0.24, sy: 0.146, inset: 0.028, m: 'tail' },
      pects: [{ m: 'pectLong', sx: 0.24, sy: 0.22, s: 0.775, ny: -0.06, zf: 0.86, yaw: 0.95, roll: 0.26, mat: 'light' }],
      side: [{ m: 'pelvic', sx: 0.12, sy: 0.15, s: 0.655, ny: -0.86, zf: 0.75, yaw: 0.32, rz: 0.62, mat: 'main' }],
      extra(c) {
        const L = c.L, im = [];
        // 背、腹离鳍各 6 枚（合并成一个几何 → 一次 draw call，且和鱼身一样随身体弯）
        [0.238, 0.206, 0.174, 0.142, 0.110, 0.078].forEach((s, i) => {
          const k = 1 - i * 0.075, g = RG4.SH.finletD.clone();
          g.scale(L * 0.19 * k, L * 0.20 * k, 1); g.translate(-L * 0.5 + s * L, c.top(s) - 0.006 * L, 0); im.push(g);
        });
        [0.234, 0.202, 0.170, 0.138, 0.106, 0.074].forEach((s, i) => {
          const k = 1 - i * 0.075, g = RG4.SH.finletV.clone();
          g.scale(L * 0.19 * k, L * 0.20 * k, 1); g.translate(-L * 0.5 + s * L, c.bot(s) + 0.006 * L, 0); im.push(g);
        });
        c.body.add(new THREE.Mesh(c.mergeGeos(im), c.FM('alt')));
        // 尾柄侧棱
        [-1, 1].forEach(sd => {
          const g = RG4.SH.keel.clone(); g.scale(L, L, 1); g.rotateX(Math.PI / 2);
          g.translate(-L * 0.5 + 0.115 * L, 0, sd * c.hw(0.09) * 0.82);
          c.body.add(new THREE.Mesh(g, c.FM('main')));
        });
      },
    }, sh);
  }

  // ---------- 2. 梭鱼（大鳞魣）：极细长圆筒 + 20 条前斜暗带 + 下颌突出大嘴裂 + 两段背鳍相距很远 + 深叉尾 ----------
  function buildBarracuda(sp, sh) {
    const L = sp.len;
    return RG4.make({
      key: 'barracuda', L, hr: 0.132, wr: 0.088, phase: Math.random() * 6.28, freq: 3.3, amp: 0.050,
      scale: 'fine', ns: [88, 30], bump: 0.22, rough: 0.32, metal: 0.10, env: 1.05,
      top: [[0, 0.030], [0.06, 0.036], [0.20, 0.048], [0.40, 0.060], [0.62, 0.068], [0.72, 0.068], [0.80, 0.060], [0.88, 0.046], [0.94, 0.030], [0.975, 0.016], [1, 0.008]],
      bot: [[0, -0.032], [0.06, -0.038], [0.20, -0.050], [0.40, -0.060], [0.62, -0.064], [0.72, -0.062], [0.80, -0.054], [0.88, -0.040], [0.94, -0.026], [0.975, -0.012], [1, 0.004]],
      hw: [[0, 0.008], [0.08, 0.026], [0.25, 0.038], [0.45, 0.044], [0.65, 0.044], [0.78, 0.038], [0.88, 0.028], [0.95, 0.016], [0.99, 0.006], [1, 0.002]],
      fin: 0x53646c, finColors: { main: 0x53646c, tail: 0x47585f, alt: 0x6a7a80 },
      paint(P) {
        P.grad([[1, '#233644'], [0.80, '#324a59'], [0.55, '#587585'], [0.32, '#8ea7b5'], [0.12, '#bcced8'], [-0.10, '#dce7ec'], [-0.38, '#f0f5f7'], [-0.70, '#f8fbfc'], [-1, '#f2f6f8']]);
        const gs = P.c.createRadialGradient(P.X(0.56), P.Y(0.15), 0, P.X(0.56), P.Y(0.15), 0.42 * P.W);
        gs.addColorStop(0, 'rgba(216,236,244,0.30)'); gs.addColorStop(0.6, 'rgba(190,220,236,0.10)'); gs.addColorStop(1, 'rgba(180,210,230,0)');
        P.c.fillStyle = gs; P.c.fillRect(0, 0, P.W, P.H);
        // 20 条斜向暗色短横带（上端靠后、下端靠前 = 前斜下）
        for (let i = 0; i < 20; i++) {
          const sTop = 0.075 + i * 0.0345, sBot = sTop + 0.036;
          const w = 0.0076 + 0.0018 * Math.sin(i * 1.7), a = 0.40 + 0.14 * Math.sin(i * 2.3 + 0.4);
          P.c.save();
          P.c.globalAlpha = Math.max(0.14, a); P.c.strokeStyle = '#12202a'; P.c.lineCap = 'round'; P.c.lineWidth = w * P.W;
          P.c.beginPath(); P.c.moveTo(P.X(sTop), P.Y(0.68)); P.c.lineTo(P.X(sBot), P.Y(-0.14)); P.c.stroke();
          P.c.globalAlpha = Math.max(0.07, a * 0.5); P.c.lineWidth = w * 0.8 * P.W;
          P.c.beginPath(); P.c.moveTo(P.X(sBot - 0.01), P.Y(-0.14)); P.c.lineTo(P.X(sBot + 0.012), P.Y(-0.42)); P.c.stroke();
          P.c.restore();
        }
        // 侧线（明显：后半平直、前半略上拱）
        P.line([[0.14, 0.04], [0.30, 0.06], [0.50, 0.09], [0.68, 0.14], [0.80, 0.22], [0.86, 0.26]], 'rgba(20,32,40,0.55)', 0.008);
        P.line([[0.14, 0.02], [0.30, 0.04], [0.50, 0.07], [0.68, 0.12], [0.80, 0.20], [0.86, 0.24]], 'rgba(230,240,246,0.30)', 0.004);
        // 鳃盖
        P.line([[0.800, 0.58], [0.828, 0.30], [0.838, 0.02], [0.826, -0.28], [0.796, -0.56]], 'rgba(8,18,28,0.62)', 0.010);
        P.line([[0.808, 0.58], [0.836, 0.30], [0.846, 0.02], [0.834, -0.28], [0.804, -0.56]], 'rgba(228,238,244,0.34)', 0.006);
        // 大嘴裂（从吻端斜向下后方）
        P.line([[0.996, 0.04], [0.955, -0.06], [0.905, -0.20], [0.862, -0.34]], 'rgba(4,10,16,0.90)', 0.012);
        P.line([[0.905, -0.20], [0.880, -0.30], [0.868, -0.44]], 'rgba(4,10,16,0.35)', 0.008);
        // 眼窝 / 鼻孔
        P.ell(0.874, 0.17, 0.048, 'rgba(8,20,30,0.60)');
        P.ell(0.874, 0.17, 0.038, 'rgba(150,170,180,0.30)');
        P.ell(0.955, 0.12, 0.006, 'rgba(8,18,28,0.7)');
        P.band(0.93, 1.0, 0.55, 0.0, '16,30,44', 0.35, false);
      },
      eye: { s: 0.872, ny: 0.16, r: 0.026, depth: 0.62, zf: 0.86, iris: '#cdd2c0', pupil: '#05070a', rim: '#3a474e' },
      strip: [
        // 第一背鳍：体中部偏后（与第二背鳍相距很远）
        { s0: 0.375, s1: 0.470, lf: 0.55, n: 14, m: 'main', h: [[0.375, 0], [0.400, 0.050], [0.425, 0.086], [0.445, 0.072], [0.462, 0.030], [0.470, 0]] },
        // 第二背鳍：靠近尾
        { s0: 0.170, s1: 0.240, lf: 0.55, n: 12, m: 'main', h: [[0.170, 0], [0.192, 0.046], [0.212, 0.076], [0.228, 0.056], [0.240, 0]] },
        // 臀鳍
        { s0: 0.200, s1: 0.275, lf: 0.55, n: 12, m: 'main', base: 'bot', h: [[0.200, 0], [0.222, 0.044], [0.244, 0.070], [0.262, 0.050], [0.275, 0]] },
      ],
      tail: { shape: 'forkDeep', sx: 0.21, sy: 0.090, inset: 0.028, m: 'tail' },
      pects: [{ m: 'pectShort', sx: 0.15, sy: 0.17, s: 0.775, ny: -0.05, zf: 0.86, yaw: 0.95, roll: 0.24, mat: 'main' }],
      side: [{ m: 'pelvic', sx: 0.10, sy: 0.15, s: 0.530, ny: -0.86, zf: 0.75, yaw: 0.3, rz: 0.6, mat: 'main' }],
      extra(c) {
        const L = c.L;
        // 下颌突出（细长银锥，比上颌长一截、略上翘）
        const mJaw = c.mkStd(0x9db3bf, { roughness: 0.32, metalness: 0.10, envMapIntensity: 1.0 });
        const jaw = new THREE.Mesh(U.cone, mJaw);
        jaw.scale.set(L * 0.011, L * 0.125, L * 0.015); jaw.rotation.z = -(Math.PI / 2 - 0.08);
        jaw.position.set(L * 0.452, -L * 0.010, 0); c.body.add(jaw);
        // 尖牙：上颌朝下、下颌朝上几颗小白锥
        const mTooth = c.mkStd(0xf4f7f8, { roughness: 0.3, metalness: 0.0 });
        const mny = (s) => 0.03 - (0.998 - s) * 2.68;
        const items = [];
        for (let i = 0; i < 7; i++) {
          const s = 0.988 - i * 0.016, y = c.by(s, mny(s));
          items.push({ p: [-L * 0.5 + s * L, y - 0.008 * L, (i % 2 ? 1 : -1) * 0.008 * L], r: [0, 0, Math.PI], s: [L * 0.0058, L * 0.034, L * 0.0058] });
          if (i < 5) items.push({ p: [-L * 0.5 + (s - 0.008) * L, y - 0.030 * L, (i % 2 ? -1 : 1) * 0.008 * L], r: [0, 0, 0], s: [L * 0.0048, L * 0.028, L * 0.0048] });
        }
        c.body.add(c.instanced(new THREE.ConeGeometry(1, 1, 4, 1, true), mTooth, items));
      },
    }, sh);
  }

  // ---------- 3. 鲯鳅：前半高、前额高陡 + 蓝绿→金黄强渐变 + 体侧蓝点 + 从头到尾的长背鳍 + 长臀鳍 + 深叉月牙尾 ----------
  function buildMahi(sp, sh) {
    const L = sp.len;
    return RG4.make({
      key: 'mahi', L, hr: 0.175, wr: 0.090, phase: Math.random() * 6.28, freq: 3.0, amp: 0.052,
      scale: 'mid', ns: [42, 22], bump: 0.34, rough: 0.30, metal: 0.10, env: 1.05,
      // 前额高（s≈0.80~0.84 最高）→ s>0.85 急收成细长尖吻；体高整体 0.175L 不深
      top: [[0, 0.024], [0.05, 0.032], [0.12, 0.041], [0.25, 0.057], [0.42, 0.072], [0.58, 0.083], [0.70, 0.091], [0.80, 0.097], [0.84, 0.096], [0.87, 0.082], [0.90, 0.060], [0.925, 0.040], [0.95, 0.024], [0.975, 0.011], [0.992, 0.004], [1, 0.0015]],
      bot: [[0, -0.026], [0.05, -0.032], [0.12, -0.041], [0.25, -0.055], [0.42, -0.066], [0.58, -0.075], [0.70, -0.080], [0.80, -0.078], [0.85, -0.068], [0.885, -0.052], [0.915, -0.035], [0.945, -0.020], [0.97, -0.010], [0.99, -0.003], [1, 0.0]],
      hw: [[0, 0.007], [0.06, 0.015], [0.15, 0.023], [0.30, 0.031], [0.50, 0.036], [0.65, 0.036], [0.78, 0.033], [0.84, 0.026], [0.88, 0.017], [0.92, 0.010], [0.96, 0.005], [0.99, 0.002], [1, 0.001]],
      fin: 0x1e74b8, finColors: { main: 0x1e74b8, tail: 0x1a5aa6, alt: 0x2a9ac0, pect: 0x2f9490 },
      paint(P) {
        // 只保留蓝绿背 → 青绿 → 金腹的渐变（无任何蓝条/暗带）
        P.grad([[1, '#0c3c64'], [0.86, '#0d5176'], [0.68, '#0f6d84'], [0.50, '#158d8c'], [0.34, '#2ea884'], [0.18, '#86bd5c'], [0.04, '#e4c742'], [-0.16, '#f0ca3c'], [-0.42, '#f6d34a'], [-0.75, '#fae06a'], [-1, '#fbea80']]);
        // 体侧稀疏点状蓝斑（随机散布在青绿→金腹一侧，彼此分开、不排成列）
        let seed = 11;
        const rnd = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };
        for (let i = 0; i < 46; i++) {
          const s = 0.13 + rnd() * 0.68, ny = 0.42 - rnd() * 0.74;
          const r = 0.0040 + rnd() * 0.0020, a = 0.68 + rnd() * 0.26;
          P.ell(s, ny, r, 'rgba(14,84,198,' + a.toFixed(2) + ')');
        }
        // 侧线
        P.line([[0.14, 0.10], [0.34, 0.17], [0.52, 0.24], [0.68, 0.28], [0.80, 0.26], [0.85, 0.18]], 'rgba(16,70,110,0.38)', 0.006);
        // 鳃盖
        P.line([[0.786, 0.58], [0.818, 0.30], [0.830, 0.0], [0.816, -0.28], [0.782, -0.54]], 'rgba(8,36,66,0.55)', 0.010);
        P.line([[0.796, 0.58], [0.828, 0.30], [0.840, 0.0], [0.826, -0.28], [0.792, -0.54]], 'rgba(220,240,236,0.32)', 0.006);
        // 小口裂（尖吻前端下方、短）
        P.line([[0.995, -0.05], [0.978, -0.16], [0.960, -0.27], [0.942, -0.36]], 'rgba(6,14,26,0.88)', 0.008);
        P.line([[0.960, -0.27], [0.946, -0.42]], 'rgba(6,14,26,0.28)', 0.005);
        // 眼窝 / 鼻孔
        P.ell(0.878, 0.20, 0.036, 'rgba(10,36,58,0.55)');
        P.ell(0.878, 0.20, 0.028, 'rgba(190,200,150,0.25)');
        P.ell(0.952, 0.05, 0.0045, 'rgba(8,26,46,0.7)');
      },
      eye: { s: 0.878, ny: 0.20, r: 0.021, depth: 0.62, zf: 0.86, iris: '#d9b23c', pupil: '#05070a', rim: '#2e3a3c' },
      strip: [
        // 背鳍：从头顶后一直连到尾，前高后低平滑收尖（最高仅 0.066L，不像船帆）
        { s0: 0.060, s1: 0.858, lf: 0.42, n: 34, m: 'main', h: [[0.060, 0], [0.09, 0.010], [0.15, 0.020], [0.24, 0.029], [0.34, 0.037], [0.46, 0.046], [0.58, 0.054], [0.69, 0.060], [0.78, 0.065], [0.825, 0.066], [0.848, 0.052], [0.858, 0]] },
        // 长基底臀鳍（相应收低）
        { s0: 0.075, s1: 0.600, lf: 0.30, n: 26, m: 'alt', base: 'bot', h: [[0.075, 0], [0.12, 0.024], [0.22, 0.040], [0.35, 0.052], [0.47, 0.058], [0.56, 0.042], [0.588, 0.022], [0.600, 0]] },
      ],
      tail: { shape: 'crescent', sx: 0.30, sy: 0.235, inset: 0.028, m: 'tail' },
      pects: [{ m: 'pectLong', sx: 0.32, sy: 0.15, s: 0.785, ny: -0.06, zf: 0.86, yaw: 0.95, roll: 0.20, mat: 'pect' }],
      side: [{ m: 'pelvic', sx: 0.16, sy: 0.15, s: 0.690, ny: -0.86, zf: 0.75, yaw: 0.25, rz: 0.8, mat: 'alt' }],
    }, sh);
  }

  // ---------- 4. 金龙鱼（亚洲龙鱼）：带状侧扁 + 大鳞 5~6 排金属金 + 背臀鳍靠尾 + 圆扇尾 + 一对须 + 上翘大嘴 + 红边鳍 ----------
  function buildGolden(sp, sh) {
    const L = sp.len;
    return RG4.make({
      key: 'golden', L, hr: 0.138, wr: 0.050, phase: Math.random() * 6.28, freq: 2.9, amp: 0.052,
      scale: 'large', ns: [28, 12], bump: 0.78, rough: 0.32, metal: 0.10, env: 1.15,
      top: [[0, 0.048], [0.06, 0.054], [0.18, 0.060], [0.35, 0.065], [0.52, 0.068], [0.66, 0.070], [0.76, 0.070], [0.84, 0.067], [0.90, 0.060], [0.945, 0.052], [0.975, 0.044], [0.992, 0.032], [1, 0.022]],
      bot: [[0, -0.042], [0.06, -0.050], [0.18, -0.060], [0.35, -0.066], [0.52, -0.068], [0.66, -0.066], [0.76, -0.060], [0.84, -0.050], [0.90, -0.038], [0.945, -0.024], [0.975, -0.008], [0.992, 0.010], [1, 0.022]],
      hw: [[0, 0.006], [0.06, 0.012], [0.18, 0.019], [0.35, 0.024], [0.52, 0.026], [0.66, 0.026], [0.78, 0.023], [0.88, 0.018], [0.95, 0.011], [1, 0.002]],
      fin: 0xc45a26, finColors: { main: 0xc45a26, tail: 0xb8481f, alt: 0xd8703a },
      paint(P) {
        P.grad([[1, '#3e2306'], [0.86, '#6d400c'], [0.68, '#9e5f12'], [0.46, '#c98e22'], [0.22, '#dfac3a'], [0.00, '#ecc25a'], [-0.22, '#f0cd76'], [-0.50, '#f0d690'], [-0.80, '#f5e4ae'], [-1, '#eedd9e']]);
        // 大鳞片：头侧压住尾侧 → 从头往尾画（后画的靠尾，鳞片游离缘朝尾=画在左侧）
        const cols = 28, cw = 1 / cols, rows = 6, nyA = 0.88, nyB = -0.78, dh = (nyA - nyB) / rows;
        for (let k = 0; k < cols + 2; k++) {
          const s = 0.91 - k * cw;
          for (let r = 0; r < rows; r++) {
            const sc = s + ((r & 1) ? -cw * 0.5 : 0);
            if (sc < 0.03) continue;
            const ny = nyA - (r + 0.5) * dh;
            const xr = P.X(sc), xl = P.X(sc - cw * 1.12), yt = P.Y(ny + dh * 0.56), yb = P.Y(ny - dh * 0.56);
            const rad = (yb - yt) * 0.5;
            P.c.save();
            P.c.beginPath();
            P.c.moveTo(xr, yt); P.c.lineTo(xl + rad, yt);
            P.c.quadraticCurveTo(xl - rad * 0.45, (yt + yb) / 2, xl + rad, yb);
            P.c.lineTo(xr, yb); P.c.closePath();
            const gg = P.c.createLinearGradient(xl, 0, xr, 0);
            gg.addColorStop(0, 'rgba(255,238,168,0.72)'); gg.addColorStop(0.28, 'rgba(255,216,120,0.30)'); gg.addColorStop(0.74, 'rgba(54,26,0,0.44)'); gg.addColorStop(1, 'rgba(30,14,0,0.58)');
            P.c.fillStyle = gg; P.c.fill();
            // 亮缘（朝尾的游离缘）
            P.c.strokeStyle = 'rgba(255,246,200,0.92)'; P.c.lineWidth = Math.max(1.6, P.W * 0.0046);
            P.c.beginPath(); P.c.moveTo(xl + rad, yt); P.c.quadraticCurveTo(xl - rad * 0.45, (yt + yb) / 2, xl + rad, yb); P.c.stroke();
            // 鳞片之间的暗缝
            P.c.strokeStyle = 'rgba(48,22,2,0.68)'; P.c.lineWidth = Math.max(1.2, P.W * 0.0020);
            P.c.beginPath(); P.c.moveTo(xr, yt); P.c.lineTo(xl + rad, yt); P.c.moveTo(xr, yb); P.c.lineTo(xl + rad, yb); P.c.stroke();
            P.c.restore();
          }
        }
        // 背部压暗 / 腹缘提亮
        P.band(0.02, 0.97, 1.0, 0.55, '96,54,8', 0.42, false);
        // 鳃盖（像一块亮金属板）
        P.line([[0.800, 0.66], [0.835, 0.34], [0.848, 0.02], [0.834, -0.28], [0.800, -0.58]], 'rgba(84,44,6,0.62)', 0.010);
        P.line([[0.812, 0.66], [0.847, 0.34], [0.860, 0.02], [0.846, -0.28], [0.812, -0.58]], 'rgba(255,226,140,0.42)', 0.006);
        P.line([[0.868, 0.30], [0.882, 0.04], [0.872, -0.30]], 'rgba(84,44,6,0.35)', 0.006);
        // 上翘大嘴（吻端上翘）
        P.line([[0.998, 0.52], [0.974, 0.26], [0.948, 0.02], [0.915, -0.26], [0.884, -0.46]], 'rgba(30,12,0,0.92)', 0.012);
        P.line([[0.978, 0.34], [0.952, 0.14]], 'rgba(255,232,160,0.40)', 0.006);
        // 眼窝 / 鼻孔
        P.ell(0.885, 0.17, 0.046, 'rgba(60,30,4,0.60)');
        P.ell(0.885, 0.17, 0.035, 'rgba(255,220,130,0.32)');
        P.ell(0.976, 0.22, 0.006, 'rgba(40,18,0,0.8)');
      },
      eye: { s: 0.885, ny: 0.17, r: 0.028, depth: 0.62, zf: 0.86, iris: '#e2b02c', pupil: '#060606', rim: '#4a3410' },
      strip: [
        // 背鳍、臀鳍：位置很靠后（贴近尾柄）、彼此相对
        { s0: 0.045, s1: 0.262, lf: 0.25, n: 18, m: 'main', h: [[0.045, 0], [0.07, 0.030], [0.11, 0.050], [0.16, 0.056], [0.21, 0.044], [0.245, 0.022], [0.262, 0]] },
        { s0: 0.060, s1: 0.288, lf: 0.22, n: 18, m: 'alt', base: 'bot', h: [[0.060, 0], [0.085, 0.026], [0.13, 0.044], [0.18, 0.050], [0.23, 0.040], [0.265, 0.020], [0.288, 0]] },
      ],
      tail: { shape: 'fanRound', sx: 0.21, sy: 0.125, inset: 0.03, m: 'tail' },
      pects: [{ m: 'pectShort', sx: 0.10, sy: 0.13, s: 0.800, ny: -0.05, zf: 0.86, yaw: 0.9, roll: 0.2, mat: 'alt' }],
      side: [{ m: 'pelvic', sx: 0.16, sy: 0.16, s: 0.720, ny: -0.86, zf: 0.75, yaw: 0.3, rz: 0.9, mat: 'main' }],
      extra(c) {
        const L = c.L;
        const mGold = c.mkStd(0xd29c36, { roughness: 0.36, metalness: 0.10, envMapIntensity: 1.0 });
        // 上翘的尖吻突起
        const jaw = new THREE.Mesh(U.cone, mGold);
        jaw.scale.set(L * 0.009, L * 0.058, L * 0.011); jaw.rotation.z = -(Math.PI / 2 - 0.32);
        jaw.position.set(L * 0.478, L * 0.022, 0); c.body.add(jaw);
        // 一对长须（从下颌向前上方伸出，细圆柱，长 ≈0.15L）
        [-1, 1].forEach(sd => {
          const b = new THREE.Mesh(U.cyl, mGold);
          b.scale.set(L * 0.0030, L * 0.150, L * 0.0030);
          b.rotation.z = -(Math.PI / 2 - 0.34); b.rotation.x = sd * 0.16;
          b.position.set(L * 0.526, L * 0.015, sd * 0.007 * L);
          c.body.add(b);
        });
        // 金色光晕（update 里按 f.kind==='golden' 调 opacity）
        const glow = c.glowSprite(0xffc94a, L * 1.25, 0.3); glow.position.set(0, 0.02 * L, -0.16 * L); c.body.add(glow);
        c.F.glow = glow;
      },
    }, sh);
  }

  // ---------- 5. 鲨鱼（灰鲭鲨/大白鲨）：纺锤流线 + 波浪形背腹分界 + 大三角背鳍 + 大尖胸鳍 + 上叶长的歪尾 + 5 条鳃裂 + 吻尖嘴下 ----------
  function buildShark(sp, sh) {
    const L = sp.len;
    const mouthNy = (s) => -0.28 - (0.996 - s) * 1.1;
    // 上叶更长的歪尾（上叶尖延到 -1.00, 1.18）
    const tailShape = shapeG([[0, 0.20], [-0.32, 0.54], [-0.66, 0.90], [-1.00, 1.18], [-0.86, 0.88], [-0.70, 0.50], [-0.54, 0.14], [-0.46, -0.08], [-0.48, -0.24], [-0.58, -0.36], [-0.68, -0.48], [-0.46, -0.40], [-0.24, -0.16], [0, -0.20]], 'x');
    const f = RG4.make({
      key: 'shark', L, hr: 0.25, wr: 0.20, phase: Math.random() * 6.28, freq: 2.2, amp: 0.040,
      scale: 'fine', ns: [80, 44], bump: 0.46, rough: 0.60, metal: 0.03, env: 0.55,
      // 头前部拉长成锥形吻（0.79→1.0 逐渐收成细锥），额顶略低平
      top: [[0, 0.036], [0.05, 0.048], [0.14, 0.070], [0.28, 0.102], [0.42, 0.122], [0.55, 0.130], [0.64, 0.126], [0.72, 0.113], [0.79, 0.095], [0.84, 0.079], [0.885, 0.058], [0.925, 0.038], [0.96, 0.020], [0.985, 0.008], [1, 0.0]],
      bot: [[0, -0.042], [0.05, -0.050], [0.14, -0.068], [0.28, -0.094], [0.42, -0.108], [0.55, -0.116], [0.64, -0.112], [0.72, -0.102], [0.79, -0.088], [0.84, -0.074], [0.885, -0.054], [0.925, -0.036], [0.96, -0.018], [0.985, -0.007], [1, 0.0]],
      hw: [[0, 0.010], [0.06, 0.028], [0.16, 0.056], [0.30, 0.085], [0.45, 0.105], [0.56, 0.110], [0.66, 0.106], [0.75, 0.092], [0.82, 0.072], [0.88, 0.048], [0.93, 0.028], [0.97, 0.014], [0.99, 0.006], [1, 0.0015]],
      fin: 0x57697a, finColors: { main: 0x57697a, tail: 0x4d5f70, alt: 0x47586a, pect: 0x566879 },
      paint(P) {
        // 背灰蓝 → 侧灰 → 腹白
        P.grad([[1, '#34506b'], [0.80, '#405b74'], [0.56, '#546d81'], [0.34, '#697f90'], [0.16, '#8b9da9'], [-0.04, '#b3c0c8'], [-0.20, '#d8dfe2'], [-0.40, '#eef1f2'], [-0.80, '#f9fbfb'], [-1, '#f4f6f7']]);
        // 背脊压暗
        P.band(0.02, 0.97, 1.0, 0.58, '30,48,64', 0.42, false);
        // 体表斑驳：背部不规则深灰蓝斑块 + 较浅灰斑
        let seed = 23;
        const rnd = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };
        for (let i = 0; i < 46; i++) {
          const s = 0.09 + rnd() * 0.80, ny = 0.12 + rnd() * 0.80;
          const r = 0.016 + rnd() * 0.034;
          P.ell(s, ny, r, 'rgba(32,54,78,' + (0.10 + rnd() * 0.18).toFixed(2) + ')');
        }
        for (let i = 0; i < 26; i++) {
          const s = 0.10 + rnd() * 0.78, ny = 0.08 + rnd() * 0.66;
          const r = 0.012 + rnd() * 0.024;
          P.ell(s, ny, r, 'rgba(168,184,196,' + (0.10 + rnd() * 0.14).toFixed(2) + ')');
        }
        // 淡白小点（体侧中上部散布的浅色点）
        for (let i = 0; i < 90; i++) {
          const s = 0.10 + rnd() * 0.78, ny = -0.10 + rnd() * 0.66;
          const r = 0.0035 + rnd() * 0.007;
          P.ell(s, ny, r, 'rgba(230,239,244,' + (0.22 + rnd() * 0.26).toFixed(2) + ')');
        }
        // 背腹分界：不规则波浪线，以下是白腹
        const wl = (s) => -0.02 + 0.13 * Math.sin(s * 23 + 0.6) + 0.06 * Math.sin(s * 57 + 1.9) + 0.09 * s;
        P.c.save(); P.c.fillStyle = '#f2f5f6';
        P.c.beginPath(); P.c.moveTo(P.X(0), P.Y(wl(0)));
        for (let i = 0; i <= 120; i++) { const s = i / 120; P.c.lineTo(P.X(s), P.Y(wl(s))); }
        P.c.lineTo(P.W, P.H); P.c.lineTo(0, P.H); P.c.closePath(); P.c.fill();
        // 波浪线附近用几层半透明灰蓝描边柔化交界
        const layers = [[0.10, 0.22], [0.06, 0.34], [0.03, 0.5]];
        for (const ly of layers) {
          P.c.globalAlpha = ly[1]; P.c.strokeStyle = '#8ea3b0'; P.c.lineWidth = P.H * ly[0]; P.c.lineJoin = 'round'; P.c.lineCap = 'round';
          P.c.beginPath();
          for (let i = 0; i <= 120; i++) { const s = i / 120; const x = P.X(s), y = P.Y(wl(s)); i ? P.c.lineTo(x, y) : P.c.moveTo(x, y); }
          P.c.stroke();
        }
        P.c.restore();
        // 5 条鳃裂
        for (let i = 0; i < 5; i++) {
          const s = 0.836 - i * 0.0195;
          P.line([[s + 0.005, 0.42], [s - 0.003, 0.12], [s - 0.002, -0.26]], 'rgba(6,11,16,0.92)', 0.013);
          P.line([[s + 0.011, 0.42], [s + 0.003, 0.12], [s + 0.004, -0.26]], 'rgba(214,226,234,0.34)', 0.0055);
        }
        // 嘴：前下方口裂
        P.line([[0.996, mouthNy(0.996)], [0.965, mouthNy(0.965)], [0.930, mouthNy(0.930)], [0.895, mouthNy(0.895)]], 'rgba(4,8,12,0.95)', 0.020);
        P.line([[0.992, mouthNy(0.992) + 0.07], [0.962, mouthNy(0.962) + 0.07], [0.93, mouthNy(0.93) + 0.07]], 'rgba(232,240,244,0.32)', 0.006);
        // 眼（很小）/ 鼻孔 / 侧线 / 尾柄前凹
        P.ell(0.900, 0.10, 0.014, 'rgba(8,14,20,0.62)');
        P.ell(0.952, 0.05, 0.004, 'rgba(8,14,20,0.8)');
        P.line([[0.10, 0.06], [0.30, 0.10], [0.50, 0.13], [0.68, 0.14], [0.80, 0.10]], 'rgba(40,58,72,0.26)', 0.005);
        P.ell(0.045, 0.02, 0.012, 'rgba(10,16,22,0.7)');
      },
      eye: { s: 0.900, ny: 0.10, r: 0.0085, depth: 0.55, zf: 0.84, iris: '#070b10', pupil: '#000000', rim: '#04070a' },
      strip: [
        // 大三角背鳍（体中部）
        { s0: 0.420, s1: 0.575, lf: 0.45, n: 18, m: 'main', h: [[0.420, 0], [0.46, 0.055], [0.50, 0.105], [0.525, 0.134], [0.540, 0.130], [0.558, 0.070], [0.575, 0]] },
        // 背鳍后的背脊隆起（尾柄方向）
        { s0: 0.270, s1: 0.418, lf: 0.12, n: 10, m: 'main', h: [[0.270, 0], [0.30, 0.008], [0.34, 0.013], [0.375, 0.016], [0.40, 0.013], [0.418, 0]] },
        // 第二背鳍（小）
        { s0: 0.140, s1: 0.205, lf: 0.60, n: 10, m: 'main', h: [[0.140, 0], [0.155, 0.028], [0.172, 0.042], [0.190, 0.030], [0.205, 0]] },
        // 臀鳍（小，与第二背鳍相对）
        { s0: 0.155, s1: 0.215, lf: 0.60, n: 10, m: 'main', base: 'bot', h: [[0.155, 0], [0.170, 0.026], [0.188, 0.040], [0.203, 0.028], [0.215, 0]] },
      ],
      tail: { shape: tailShape, sx: 0.27, sy: 0.225, inset: 0.03, m: 'tail' },
      pects: [{ m: 'pectLong', sx: 0.48, sy: 0.215, s: 0.720, ny: -0.16, zf: 0.86, yaw: 1.05, roll: 0.30, mat: 'pect' }],
      side: [{ m: 'pelvic', sx: 0.13, sy: 0.20, s: 0.400, ny: -0.84, zf: 0.75, yaw: 0.3, rz: 0.8, mat: 'main' }],
      extra(c) {
        const L = c.L;
        // 粗糙皮肤：鱼身与鳍哑光（roughness 0.62、无清漆塑料感）
        ['main', 'tail', 'alt', 'pect'].forEach(k => {
          const m = c.FM(k); m.roughness = 0.62; m.metalness = 0.02;
          m.clearcoat = 0.02; m.clearcoatRoughness = 0.9; m.envMapIntensity = 0.42;
        });
        // 黑亮小眼：压低粗糙度、保留清漆与环境反射（湿眼）
        c.body.traverse(o => {
          if (o.isMesh && o.geometry && o.geometry.type === 'SphereGeometry' && o.material && o.material.map) {
            o.material.roughness = 0.07; o.material.clearcoat = 0.6; o.material.clearcoatRoughness = 0.06; o.material.envMapIntensity = 1.5;
          }
        });
        // 嘴里的暗腔（吻部变细，相应缩小）
        const mGum = c.mkStd(0x1a242c, { roughness: 0.75, metalness: 0.0 });
        const gum = new THREE.Mesh(U.sph, mGum);
        const gs = 0.952;
        gum.scale.set(L * 0.040, L * 0.010, L * 0.018); gum.position.set(-L * 0.5 + gs * L, c.by(gs, mouthNy(gs)) - 0.006 * L, 0); c.body.add(gum);
        // 一排白牙：上排朝下、下排朝上，沿嘴裂横向排开（吻窄，横向收窄）
        const mTooth = c.mkStd(0xf6f8f7, { roughness: 0.35, metalness: 0.0, envMapIntensity: 0.6 });
        const items = [];
        for (let i = 0; i < 9; i++) {
          const s = 0.982 - i * 0.010, y = c.by(s, mouthNy(s));
          items.push({ p: [-L * 0.5 + s * L, y - 0.0080 * L, (i - 4) * 0.0034 * L], r: [0, 0, Math.PI], s: [L * 0.0040, L * 0.016, L * 0.0040] });
          if (i < 8) items.push({ p: [-L * 0.5 + (s - 0.005) * L, y - 0.024 * L, (i - 3.5) * 0.0034 * L], r: [0, 0, 0], s: [L * 0.0034, L * 0.011, L * 0.0034] });
        }
        c.body.add(c.instanced(new THREE.ConeGeometry(1, 1, 4, 1, true), mTooth, items));
        // 尾柄侧棱
        [-1, 1].forEach(sd => {
          const g = RG4.SH.keel.clone(); g.scale(L * 1.2, L * 1.4, 1); g.rotateX(Math.PI / 2);
          g.translate(-L * 0.5 + 0.15 * L, 0, sd * c.hw(0.08) * 0.86);
          c.body.add(new THREE.Mesh(g, c.FM('main')));
        });
      },
    }, sh);
    // 鱼身粗糙皮肤（roughness 0.60 → 乘 roughMap 平均后约 0.51；clearcoat 0.03、metalness 0.03）
    f.bodyMat.roughness = 0.60; f.bodyMat.metalness = 0.03;
    f.bodyMat.clearcoat = 0.03; f.bodyMat.clearcoatRoughness = 0.85; f.bodyMat.envMapIntensity = 0.5;
    return f;
  }

  // ---------- 新增鱼种 ----------
  function buildButterfly(sp, sh) {
    // 蝴蝶鱼（Chaetodon 类，丝蝴蝶鱼型）：圆盘侧扁（体高≈1.12×体长）、短尖吻突出；
    // 黑色眼带穿眼；体侧前半乳白 + 后半亮黄大色块 + 后上方黑色眼斑（奶白晕）；
    // 背鳍/臀鳍连续长基底包住体后缘（黄底 + 黑色亚缘线 + 白外缘），尾截圆；鳞细；眼金褐虹膜
    const L = sp.len, H = L * 1.12, W = L * 0.075;
    const prof = { maxPos: 0.58, nosePow: 1.32, tailPow: 0.62, peduncle: 0.16 };
    const backH = 1.04, bellyH = 0.96;
    const hH = (ny) => H * 0.5 * (ny >= 0 ? backH : bellyH) / L;
    const GILL = [[0.722, 0.300], [0.742, 0.160], [0.750, 0.0], [0.742, -0.160], [0.720, -0.280]];
    const MOUTH = [[0.998, -0.006], [0.980, -0.013], [0.962, -0.018], [0.945, -0.021]];
    const LIP1 = [[0.996, 0.0], [0.978, -0.007], [0.960, -0.012], [0.944, -0.015]];
    const rig = g1Rig({
      L, H, W, profile: prof, backH, bellyH, phase: Math.random() * 6.28, freq: 6.2, amp: 0.038,
      scale: 'fine', repU: 1.4, repV: 3.4, bump: 0.30, rough: 0.40, metal: 0.04, belly: 0xfff3d8,
      color: () => {},
    }, sh);
    rig.bodyMat.metalness = 0.02; rig.bodyMat.clearcoat = 0.06; rig.bodyMat.clearcoatRoughness = 0.68;
    g1Skin(rig, { kind: 'butterfly', scale: 'fine', repU: 1.4, repV: 3.4, lite: [48, 22] }, (sx, ny, c) => {
      const yl = ny * hH(ny);
      // 前部乳白（腹侧微灰蓝阴影）+ 后部亮黄大色块（黄/白分界从背侧斜向后腹）
      g1C0(c, [248, 244, 232]);
      g1C1(c, [230, 233, 228], 0.65 * sstep(-0.25, -0.90, ny));
      // 吻部略黄
      g1C1(c, [255, 236, 176], 0.45 * sstep(0.90, 1.0, sx) * sstep(-0.15, 0.35, ny));
      const xb = 0.452 + 0.080 * ny;
      const wY = sstep(xb + 0.030, xb - 0.030, sx);
      if (wY > 0) {
        g1C1(c, [255, 212, 46], wY);
        g1C1(c, [255, 194, 28], wY * 0.55 * sstep(0.20, 0.95, ny));
        g1C1(c, [255, 228, 116], wY * 0.55 * sstep(-0.20, -0.90, ny));
      }
      // 黑色眼带（穿眼，略斜；带后缘细奶白边）
      const xbar = 0.828 + 0.020 * ny;
      const hw = 0.033 + 0.008 * (ny < 0 ? -ny : ny);
      const db = Math.abs(sx - xbar);
      if (db < hw + 0.030) {
        const wBar = 1 - sstep(hw - 0.004, hw + 0.004, db);
        const wHalo = sstep(hw + 0.004, hw + 0.012, db) * (1 - sstep(hw + 0.012, hw + 0.026, db));
        if (wHalo > 0 && sx < xbar) g1C1(c, [255, 251, 236], 0.55 * wHalo);
        if (wBar > 0) g1C1(c, [16, 15, 16], 0.96 * wBar);
      }
      // 后上方黑色眼斑（奶白晕 + 黑芯，避敌假眼）
      const oe = Math.hypot((sx - 0.196) / 0.046, (ny - 0.40) * hH(ny) / 0.080);
      if (oe < 1.55) {
        g1C1(c, [255, 244, 206], 0.80 * (1 - sstep(1.04, 1.50, oe)));
        g1C1(c, [14, 14, 16], 0.97 * (1 - sstep(0.84, 1.0, oe)));
      }
      // 鳃盖线（弧形暗线 + 后缘淡亮）
      const dg = g1DistPoly(GILL, sx, yl);
      const wGill = 1 - sstep(0.003, 0.009, dg);
      if (wGill > 0) g1C1(c, [150, 138, 110], 0.72 * wGill);
      if (sx < 0.760) {
        const wHl = sstep(0.011, 0.016, dg) * (1 - sstep(0.020, 0.034, dg)) * sstep(0.758, 0.735, sx);
        if (wHl > 0) g1C1(c, [255, 253, 244], 0.45 * wHl);
      }
      // 短尖吻的嘴（小口略下位：唇线 + 口裂）
      if (sx > 0.935) {
        const wL = g1LineCov(LIP1, sx, yl, 0.0028, 0.0025);
        if (wL > 0) g1C1(c, [255, 252, 240], 0.50 * wL);
        const wM = g1LineCov(MOUTH, sx, yl, 0.0030, 0.0025);
        if (wM > 0) g1C1(c, [52, 40, 28], 0.86 * wM);
      }
      // 鼻孔 / 眼窝暗环
      const dn = Math.hypot(sx - 0.930, yl - 0.036);
      if (dn < 0.010) g1C1(c, [110, 94, 66], 0.6 * (1 - sstep(0.0030, 0.0065, dn)));
      const de = Math.hypot(sx - 0.835, yl - 0.140);
      if (de > 0.044 && de < 0.075) g1C1(c, [22, 20, 20], 0.35 * sstep(0.044, 0.054, de) * (1 - sstep(0.060, 0.075, de)));
      g1CK(c, 1 - 0.06 * sstep(0.90, 1.0, ny));
    });
    const topY = (sx) => H * 0.5 * backH * g1Prof(prof, sx) - 0.004 * L;
    const botY = (sx) => -H * 0.5 * bellyH * g1Prof(prof, sx) + 0.004 * L;
    // 鳍膜：黄底（背鳍前段与体侧一样乳白）→ 黑色亚缘线 → 奶白外缘
    const finFn = (u, v, whiteFront) => {
      let col = g1Lerp3([255, 226, 112], [255, 202, 38], Math.min(1, v / 0.72));
      if (whiteFront !== undefined) {
        const wW = 1 - sstep(whiteFront - 0.07, whiteFront + 0.07, u);
        if (wW > 0) col = g1Lerp3(col, [247, 243, 230], 0.94 * wW);
      }
      if (v < 0.72) return col;
      if (v < 0.79) return g1Lerp3(col, [18, 17, 16], (v - 0.72) / 0.07);
      if (v < 0.902) return [17, 16, 15];
      return g1Lerp3([17, 16, 15], [255, 248, 228], sstep(0.902, 0.930, v));
    };
    const tailTex = g1FinTex((u, v) => {
      let col = g1Lerp3([255, 226, 90], [255, 198, 30], Math.min(1, v / 0.78));
      if (v < 0.76) return col;
      if (v < 0.83) return g1Lerp3(col, [18, 17, 16], (v - 0.76) / 0.07);
      if (v < 0.92) return [17, 16, 15];
      return g1Lerp3([17, 16, 15], [255, 248, 228], sstep(0.92, 0.945, v));
    }, 16);
    const pectTex = g1FinTex((u, v) => g1Lerp3([255, 250, 226], [255, 236, 176], v), 12);
    // 背鳍：乳白前段 + 黄色后段，软条部上有一块黑斑（假眼，带奶白晕）
    const dorsalFn = (u, v) => {
      let col = finFn(u, v, 0.46);
      if (v < 0.66) {
        const e = Math.hypot((u - 0.805) * 0.68 / 0.050, (v - 0.40) * 0.155 / 0.075);
        if (e < 1.6) {
          col = g1Lerp3(col, [255, 246, 214], 0.80 * (1 - sstep(1.05, 1.55, e)));
          col = g1Lerp3(col, [14, 14, 16], 0.95 * (1 - sstep(0.86, 1.02, e)));
        }
      }
      return col;
    };
    const finMat = g1FinMat(g1FinTex((u, v) => finFn(u, v), 20), rig, 0.88);
    const dorsalMat = g1FinMat(g1FinTex(dorsalFn, 22), rig, 0.88);
    const tailMat = g1FinMat(tailTex, rig, 0.90);
    const pectMat = g1FinMat(pectTex, rig, 0.46, { envMapIntensity: 0.36 });
    // 背鳍：长基底（棘部低 → 软条部高、后叶圆尖，包到尾柄上方）
    rig.body.add(new THREE.Mesh(g1Ribbon(
      (t) => { const sx = 0.746 - 0.68 * t; return [(sx - 0.5) * L, topY(sx)]; },
      (t) => {
        const sx = 0.746 - 0.68 * t;
        const env = Math.pow(sstep(0.0, 0.09, t), 0.50) * (0.30 + 0.70 * sstep(0.05, 0.70, t)) * (1 - Math.pow(sstep(0.84, 1.0, t), 1.10));
        return [(sx - 0.5) * L - L * 0.130 * Math.pow(t, 2.0), topY(sx) + L * 0.158 * env];
      }, 32), dorsalMat));
    // 臀鳍：包住腹后缘（后叶圆尖）
    rig.body.add(new THREE.Mesh(g1Ribbon(
      (t) => { const sx = 0.470 - 0.40 * t; return [(sx - 0.5) * L, botY(sx)]; },
      (t) => {
        const sx = 0.470 - 0.40 * t;
        const env = Math.pow(sstep(0.0, 0.11, t), 0.50) * (0.34 + 0.66 * sstep(0.06, 0.70, t)) * (1 - Math.pow(sstep(0.84, 1.0, t), 1.10));
        return [(sx - 0.5) * L - L * 0.115 * Math.pow(t, 2.0), botY(sx) - L * 0.140 * env];
      }, 30), finMat));
    // 尾鳍（截圆形、黄底黑带白缘）
    rig.body.add(new THREE.Mesh(g1FanGeo(-L * 0.468, L * 0.058, L * 0.205, 0.80, 22, 0.80), tailMat));
    // 胸鳍（透明小扇）/ 腹鳍（黄、尖）
    const pSx = 0.70, pNy = -0.02;
    const pz = g1SurfZ(rig, pSx, pNy);
    const vSx = 0.605, vy = botY(vSx) - 0.003 * L;
    [-1, 1].forEach((s) => {
      rig.body.add(g1FinMesh(G1_FAN_ROUND, pectMat, { sx: L * 0.185, sy: L * 0.175, ry: s * 0.36, x: (pSx - 0.5) * L, y: pNy * H * 0.5 * bellyH, z: s * (pz * 0.94 + L * 0.0015) }));
      rig.body.add(g1FinMesh(G1_FAN_POINT, tailMat, { sx: L * 0.235, sy: L * 0.155, rz: 1.10, ry: -s * 0.20, x: (vSx - 0.5) * L, y: vy, z: s * L * 0.022 }));
    });
    g1EyeLite(rig, 0.835, 0.24, 0.046, 0xd2a03c, { pupil: 0.62 });
    return { root: rig.root, body: rig.body, tail: null, fins: [], mats: rig.mats, len: L, H, W, bodyMat: rig.bodyMat };
  }
  function buildAngel(sp, sh) {
    // 神仙鱼（Pomacanthus 类）：侧扁高体（体高≈1.05×体长）、宝蓝底 + 黄色竖带（带深蓝描边、随体高收窄）；
    // 蓝区布满浅蓝细点纹；背鳍/臀鳍高且后段拖成尖（黄尖）；尾圆截形黄；鳃盖下缘小棘；嘴小、眼金褐虹膜
    const L = sp.len, H = L * 1.05, W = L * 0.070;
    const prof = { maxPos: 0.56, nosePow: 0.86, tailPow: 0.64, peduncle: 0.175 };
    const backH = 1.05, bellyH = 0.97;
    const hH = (ny) => H * 0.5 * (ny >= 0 ? backH : bellyH) / L;
    // 黄竖带：x 中心、hw 半宽、tilt 倾斜、bow 弧度、taper 上下收窄
    const BANDS = [
      { x: 0.800, hw: 0.025, tilt: -0.018, bow: 0.016, taper: 0.30 },  // 眼后头带
      { x: 0.628, hw: 0.034, tilt: 0.004, bow: 0.022, taper: 0.34 },
      { x: 0.462, hw: 0.042, tilt: 0.020, bow: 0.020, taper: 0.38 },
      { x: 0.290, hw: 0.034, tilt: 0.018, bow: 0.022, taper: 0.32 },
    ];
    const GILL = [[0.716, 0.270], [0.738, 0.145], [0.746, 0.0], [0.738, -0.150], [0.714, -0.270]];
    const MOUTH = [[0.997, -0.004], [0.978, -0.011], [0.958, -0.016]];
    const LIP1 = [[0.995, 0.003], [0.976, -0.004], [0.956, -0.009]];
    const rig = g1Rig({
      L, H, W, profile: prof, backH, bellyH, phase: Math.random() * 6.28, freq: 5.4, amp: 0.040,
      scale: 'fine', repU: 1.4, repV: 3.2, bump: 0.34, rough: 0.36, metal: 0.04, belly: 0x3a7cde,
      color: () => {},
    }, sh);
    rig.bodyMat.metalness = 0.02; rig.bodyMat.clearcoat = 0.06; rig.bodyMat.clearcoatRoughness = 0.68;
    g1Skin(rig, { kind: 'angel', scale: 'fine', repU: 1.4, repV: 3.2, lite: [48, 22] }, (sx, ny, c) => {
      const yl = ny * hH(ny);
      // 宝蓝底：腹侧略亮 → 体侧宝蓝 → 背侧深宝蓝
      g1C0(c, [58, 126, 228]);
      g1C1(c, [34, 96, 208], sstep(-0.80, -0.10, ny));
      g1C1(c, [22, 66, 172], sstep(0.08, 0.80, ny));
      // 黄色竖带（黄芯 + 深蓝描边；随 |ny| 收窄）
      let yw = 0;
      for (let i = 0; i < BANDS.length; i++) {
        const b = BANDS[i];
        const xc = b.x + b.tilt * ny + b.bow * (ny * ny - 0.35);
        const hw = b.hw * (1 - b.taper * ny * ny);
        const dx = sx - xc, ad = dx < 0 ? -dx : dx;
        if (ad < hw + 0.030) {
          const wBr = sstep(hw - 0.004, hw + 0.004, ad) * (1 - sstep(hw + 0.010, hw + 0.022, ad));
          if (wBr > 0) g1C1(c, [8, 24, 82], 0.72 * wBr);
          const wY = 1 - sstep(hw - 0.004, hw + 0.004, ad);
          if (wY > 0) {
            const ty = sstep(-0.85, 0.85, ny);
            if (ty > 0.5) g1C1(c, [255, 206, 44], wY * 0.96);
            else { g1C1(c, [255, 226, 92], wY * 0.96); }
            yw = Math.max(yw, wY);
          }
        }
      }
      // 蓝区细点纹（浅蓝小圆点，呈细密颗粒）
      if (yw < 0.98 && ny > -0.92) {
        const rowF = yl / 0.0320, rowI = Math.round(rowF);
        const q = sx / 0.0400 + (rowI & 1) * 0.5, qI = Math.round(q);
        const dd = Math.hypot((q - qI) * 0.0400, (rowF - rowI) * 0.0320);
        if (dd < 0.0135) {
          const hsh = hash(qI * 1.7 + 3.1, rowI * 2.3 + 5.7);
          if (hsh > 0.15) {
            const wD = (1 - sstep(0.0060, 0.0130, dd)) * (0.55 + 0.45 * hsh) * (1 - yw);
            if (wD > 0) g1C1(c, [150, 206, 255], 0.60 * wD);
          }
        }
      }
      // 鳃盖线（弧形暗线 + 后缘淡亮）
      const dg = g1DistPoly(GILL, sx, yl);
      const wGill = 1 - sstep(0.003, 0.009, dg);
      if (wGill > 0) g1C1(c, [6, 20, 70], 0.78 * wGill);
      if (sx < 0.756) {
        const wHl = sstep(0.010, 0.015, dg) * (1 - sstep(0.019, 0.032, dg)) * sstep(0.754, 0.730, sx);
        if (wHl > 0) g1C1(c, [150, 200, 255], 0.32 * wHl);
      }
      // 小口（端位，淡黄唇线）
      if (sx > 0.935) {
        const wL = g1LineCov(LIP1, sx, yl, 0.0028, 0.0025);
        if (wL > 0) g1C1(c, [255, 232, 150], 0.50 * wL);
        const wM = g1LineCov(MOUTH, sx, yl, 0.0030, 0.0025);
        if (wM > 0) g1C1(c, [6, 14, 40], 0.88 * wM);
      }
      // 鼻孔 / 眼窝暗环
      const dn = Math.hypot(sx - 0.926, yl - 0.030);
      if (dn < 0.010) g1C1(c, [8, 20, 66], 0.6 * (1 - sstep(0.0030, 0.0065, dn)));
      const de = Math.hypot(sx - 0.848, yl - hH(0.20) * 0.20);
      if (de > 0.038 && de < 0.066) g1C1(c, [8, 22, 72], 0.45 * sstep(0.038, 0.046, de) * (1 - sstep(0.052, 0.066, de)));
      g1CK(c, 1 - 0.06 * sstep(0.90, 1.0, ny));
    });
    const topY = (sx) => H * 0.5 * backH * g1Prof(prof, sx) - 0.004 * L;
    const botY = (sx) => -H * 0.5 * bellyH * g1Prof(prof, sx) + 0.004 * L;
    // 鳍膜：宝蓝底 + 与体侧对应的黄带（向鳍尖渐隐）+ 后段偏黄（拖尖）+ 深蓝边
    const mkFinTex = (x0, x1) => g1FinTex((u, v) => {
      const sx = x0 + (x1 - x0) * u;
      let col = g1Lerp3([38, 104, 222], [16, 48, 158], Math.min(1, v / 0.86));
      col = g1Lerp3(col, [255, 208, 48], 0.88 * sstep(0.72, 0.93, u));
      for (let i = 0; i < BANDS.length; i++) {
        const b = BANDS[i];
        const dd = Math.abs(sx - b.x) / (b.hw * 1.15 + 0.010);
        const wY = (1 - sstep(0.68, 0.96, dd)) * (1 - sstep(0.40, 0.64, v));
        if (wY > 0) col = g1Lerp3(col, [255, 214, 54], 0.92 * wY);
        const wB = sstep(0.96, 1.12, dd) * (1 - sstep(1.26, 1.50, dd)) * (1 - sstep(0.40, 0.64, v));
        if (wB > 0) col = g1Lerp3(col, [8, 24, 78], 0.75 * wB);
      }
      return g1Lerp3(col, [6, 18, 58], sstep(0.86, 0.96, v));
    }, 22);
    const tailTex = g1FinTex((u, v) => {
      let col = g1Lerp3([255, 220, 70], [255, 196, 34], Math.min(1, v / 0.86));
      col = g1Lerp3(col, [10, 26, 80], sstep(0.86, 0.97, v));
      return col;
    }, 16);
    const pectTex = g1FinTex((u, v) => g1Lerp3([214, 236, 255], [150, 196, 246], v), 12);
    const dMat = g1FinMat(mkFinTex(0.80, 0.075), rig, 0.92);
    const aMat = g1FinMat(mkFinTex(0.47, 0.09), rig, 0.92);
    const tMat = g1FinMat(tailTex, rig, 0.92);
    const pMat = g1FinMat(pectTex, rig, 0.55, { envMapIntensity: 0.36 });
    // 背鳍：高、后段拖成尖（超过尾柄伸到后方）
    rig.body.add(new THREE.Mesh(g1Ribbon(
      (t) => { const sx = 0.800 - 0.725 * t; return [(sx - 0.5) * L, topY(sx)]; },
      (t) => {
        const sx = 0.800 - 0.725 * t;
        const h = L * 0.185 * (0.24 + 0.76 * Math.pow(t, 0.90)) * Math.pow(sstep(0.0, 0.10, t), 0.45);
        return [(sx - 0.5) * L - L * 0.300 * Math.pow(t, 2.7), topY(sx) + h];
      }, 32), dMat));
    // 臀鳍：高、后下拖尖
    rig.body.add(new THREE.Mesh(g1Ribbon(
      (t) => { const sx = 0.470 - 0.38 * t; return [(sx - 0.5) * L, botY(sx)]; },
      (t) => {
        const sx = 0.470 - 0.38 * t;
        const h = L * 0.158 * (0.26 + 0.74 * Math.pow(t, 0.90)) * Math.pow(sstep(0.0, 0.12, t), 0.45);
        return [(sx - 0.5) * L - L * 0.225 * Math.pow(t, 2.5), botY(sx) - h];
      }, 30), aMat));
    // 尾鳍（黄、圆截形）
    rig.body.add(new THREE.Mesh(g1FanGeo(-L * 0.455, L * 0.058, L * 0.235, 0.80, 24, 0.82), tMat));
    // 胸鳍（淡蓝透明半扇）/ 腹鳍（黄、尖长）
    const pSx = 0.70, pNy = -0.02;
    const pz = g1SurfZ(rig, pSx, pNy);
    const vSx = 0.605, vy = botY(vSx) - 0.003 * L;
    [-1, 1].forEach((s) => {
      rig.body.add(g1FinMesh(G1_FAN_ROUND, pMat, { sx: L * 0.21, sy: L * 0.185, ry: s * 0.36, x: (pSx - 0.5) * L, y: pNy * H * 0.5 * bellyH, z: s * (pz * 0.94 + L * 0.0015) }));
      rig.body.add(g1FinMesh(G1_FAN_POINT, tMat, { sx: L * 0.25, sy: L * 0.175, rz: 1.10, ry: -s * 0.20, x: (vSx - 0.5) * L, y: vy, z: s * L * 0.024 }));
    });
    // 鳃盖下缘的小棘（前鳃盖棘，淡黄）
    const mSpine = new THREE.MeshStandardMaterial({ color: 0xffd85e, roughness: 0.38, metalness: 0.06, envMapIntensity: 1.1, emissive: 0x000000, emissiveIntensity: 0 });
    mSpine.userData.baseHex = 0; mSpine.userData.baseEm = 0; rig.mats.push(mSpine);
    const spineUnit = new THREE.ConeGeometry(1, 1, 7); spineUnit.rotateZ(Math.PI / 2);
    [[0.752, -0.42, 0.044], [0.732, -0.51, 0.034]].forEach((spp) => {
      const sx = spp[0], ny = spp[1], len = spp[2];
      const z = g1SurfZ(rig, sx, ny);
      [-1, 1].forEach((s) => {
        const m = new THREE.Mesh(spineUnit, mSpine);
        m.scale.set(L * len, L * 0.010, L * 0.010);
        m.position.set((sx - 0.5) * L - L * len * 0.5, ny * H * 0.5 * bellyH, s * z * 0.9);
        m.rotation.y = s * 0.42;
        rig.body.add(m);
      });
    });
    g1EyeLite(rig, 0.848, 0.20, 0.040, 0xe8b23c, { pupil: 0.60 });
    return { root: rig.root, body: rig.body, tail: null, fins: [], mats: rig.mats, len: L, H, W, bodyMat: rig.bodyMat };
  }
  // ---------- g2：隆头鱼/笛鲷/鹦嘴鱼/小丑炮弹/石斑鱼 共用小工具 ----------
  function g2Fin(f, shape, sx, sy, px, py, mat) {
    const m = new THREE.Mesh(shape, mat || f.mats[1]);
    m.scale.set(sx, sy, 1); m.position.set(px, py, 0); f.body.add(m); return m;
  }
  function g2Mat(f, hex, rough, metal) {
    const m = new THREE.MeshStandardMaterial({ color: hex, roughness: rough === undefined ? 0.45 : rough, metalness: metal === undefined ? 0.05 : metal });
    m.userData.baseHex = 0; m.userData.baseEm = 0; f.mats.push(m); return m;
  }
  function g2FinMat(f, hex, op) {
    const m = new THREE.MeshPhysicalMaterial({ color: hex, map: FIN_TEX, side: THREE.DoubleSide, transparent: true, opacity: op || 0.9, roughness: 0.5, metalness: 0.0, clearcoat: 0.1, envMapIntensity: 0.5, depthWrite: true, emissive: 0x000000 });
    m.userData.baseHex = 0; m.userData.baseEm = 0; f.mats.push(m); return m;
  }
  function g2Blob(f, mat, px, py, pz, sx, sy, sz, geo) {
    const m = new THREE.Mesh(geo || G2_SPH, mat);
    m.scale.set(sx, sy, sz); m.position.set(px, py, pz); f.body.add(m); return m;
  }
  // ---- g2 写实升级用的小工具（只服务上述 5 种鱼）----
  const G2_EYE = new THREE.SphereGeometry(1, 8, 6);        // 80 面：低面数眼球
  const G2_SPH = new THREE.SphereGeometry(1, 10, 8);       // 160 面：唇/颌等小体块
  const G2_SHINE = new THREE.OctahedronGeometry(1, 0);     // 8 面：眼部高光点
  const G2_TEX = {};
  function g2Cache(key, make) {
    if (!G2_TEX[key]) G2_TEX[key] = make();
    return G2_TEX[key];
  }
  // 侧投影体色贴图：fn(sx,ny) → [r,g,b]（sx:0 尾 → 1 吻；ny:-1 腹 → 1 背）；overlay(ctx,W,H) 叠画细线
  function g2Paint(key, W, Hh, fn, overlay) {
    return g2Cache('tex:' + key, () => {
      const cv = document.createElement('canvas'); cv.width = W; cv.height = Hh;
      const ctx = cv.getContext('2d');
      if (fn) {
        const img = ctx.createImageData(W, Hh), d = img.data;
        for (let j = 0; j < Hh; j++) {
          const ny = 1 - 2 * (j + 0.5) / Hh;
          for (let i = 0; i < W; i++) {
            const c = fn((i + 0.5) / W, ny);
            const p = (j * W + i) * 4;
            d[p] = c[0] < 0 ? 0 : c[0] > 255 ? 255 : c[0];
            d[p + 1] = c[1] < 0 ? 0 : c[1] > 255 ? 255 : c[1];
            d[p + 2] = c[2] < 0 ? 0 : c[2] > 255 ? 255 : c[2];
            d[p + 3] = 255;
          }
        }
        ctx.putImageData(img, 0, 0);
      }
      if (overlay) overlay(ctx, W, Hh);
      const t = new THREE.CanvasTexture(cv);
      t.wrapS = t.wrapT = THREE.ClampToEdgeWrapping;
      if ('colorSpace' in t) t.colorSpace = THREE.SRGBColorSpace;
      t.anisotropy = 4;
      return t;
    });
  }
  // 沿 ny 的分段色带：stops = [[ny,[r,g,b]], ...]（ny 升序）
  function g2Ramp(stops, t) {
    if (t <= stops[0][0]) return stops[0][1].slice();
    for (let i = 0; i < stops.length - 1; i++) {
      const a = stops[i], b = stops[i + 1];
      if (t <= b[0]) return g1Lerp3(a[1], b[1], (t - a[0]) / (b[0] - a[0]));
    }
    return stops[stops.length - 1][1].slice();
  }
  // 鳞片弧线：aspY 把画布纵向缩放成体表上的真实比例（2H/L），让鳞片在鱼身上是圆的
  function g2ScaleArcs(ctx, W, Hh, cols, rows, stroke, alpha, lw, aspY) {
    const ay = aspY === undefined ? 1 : aspY;
    ctx.save(); ctx.globalAlpha = alpha; ctx.strokeStyle = stroke; ctx.lineWidth = lw || 1.2;
    const cw = W / cols, ch = Hh / rows;
    for (let j = -1; j <= rows + 1; j++) {
      const off = (j & 1) ? cw * 0.5 : 0;
      for (let i = -1; i <= cols + 1; i++) {
        const cx = i * cw + off, cy = j * ch;
        ctx.save(); ctx.translate(cx, cy); ctx.scale(1, ay);
        ctx.beginPath(); ctx.arc(0, 0, cw * 0.56, 0.12 * Math.PI, 0.88 * Math.PI); ctx.stroke();
        ctx.restore();
      }
    }
    ctx.restore();
  }
  // 细胞网络（F2-F1）：背鳍网纹/网斑用；x,y 为实地长度单位
  function g2Cells(x, y, N) {
    const ix = Math.floor(x * N), iy = Math.floor(y * N);
    let f1 = 9, f2 = 9;
    for (let dj = -1; dj <= 1; dj++) for (let di = -1; di <= 1; di++) {
      const cx = ix + di, cy = iy + dj;
      const px = (cx + 0.16 + 0.68 * hash(cx * 1.71 + 3.1, cy * 2.33 + 1.7)) / N;
      const py = (cy + 0.16 + 0.68 * hash(cx * 2.93 + 5.1, cy * 1.37 + 7.7)) / N;
      const d = Math.hypot(x - px, y - py);
      if (d < f1) { f2 = f1; f1 = d; } else if (d < f2) f2 = d;
    }
    return f2 - f1;
  }
  // 把侧投影贴图装到鱼身（UV 改成 (sx, ny/2+1/2)；法线贴图仍是鳞片起伏）
  function g2Skin(f, tex, repU, repV) {
    const mesh = f.body.children[0];
    const g = mesh.geometry, p = g.attributes.position, uv = g.attributes.uv;
    const L = f.len, H = f.H;
    for (let i = 0; i < p.count; i++) {
      const sx = p.getX(i) / L + 0.5, y = p.getY(i);
      const ny = y / (H * 0.5 * (y >= 0 ? 1.13 : 0.9));
      uv.setXY(i, Math.max(0, Math.min(1, sx)), Math.max(0, Math.min(1, ny * 0.5 + 0.5)));
    }
    uv.needsUpdate = true;
    f.bodyMat.map = tex;
    if (f.bodyMat.normalMap) f.bodyMat.normalMap.repeat.set(repU === undefined ? 1 : repU, repV === undefined ? 1 : repV);
    f.bodyMat.needsUpdate = true;
  }
  // 低面数眼睛：小球虹膜 + 黑瞳 + 小高光；贴在体表、不超出体侧太多（无塑料高光）
  function g2Eye(f, sx, ny, R, irisHex, opt) {
    opt = opt || {};
    const L = f.len, H = f.H, W = f.W;
    const x = (sx - 0.5) * L;
    const y = ny * H * 0.5 * (ny >= 0 ? 1.13 : 0.9);
    const rr = profR(sx, f.prof);
    const zs = W * 0.5 * Math.sqrt(Math.max(0, rr * rr - ny * ny));
    const rI = L * R * 0.85;
    const zc = zs * 0.95 + rI * 0.16;   // 缩 15% 后略外推，眼球露出深度与旧版相当
    // 暗虹膜 + 金色环 + 黑瞳 + 小高光（整体缩 15%，不卡通大眼）
    const mIris = new THREE.MeshStandardMaterial({ color: new THREE.Color(irisHex).multiplyScalar(0.42), roughness: 0.34, metalness: 0.10, envMapIntensity: 0.7 });
    mIris.userData.baseHex = 0; mIris.userData.baseEm = 0; f.mats.push(mIris);
    const mRing = new THREE.MeshStandardMaterial({ color: 0xb8872f, roughness: 0.30, metalness: 0.45, envMapIntensity: 1.0 });
    mRing.userData.baseHex = 0; mRing.userData.baseEm = 0; f.mats.push(mRing);
    const mPup = new THREE.MeshBasicMaterial({ color: opt.pupilHex || 0x030507 });
    const mSh = new THREE.MeshBasicMaterial({ color: 0xffffff });
    const pr = (opt.pupil === undefined ? 0.58 : opt.pupil) * 0.78;
    [-1, 1].forEach((s) => {
      const iris = new THREE.Mesh(G2_EYE, mIris);
      iris.scale.set(rI * 0.92, rI, rI * 0.58); iris.position.set(x, y, s * zc); f.body.add(iris);
      const ring = new THREE.Mesh(G2_EYE, mRing);
      ring.scale.set(rI * 0.92 * 0.72, rI * 0.72, rI * 0.32); ring.position.set(x + rI * 0.03, y, s * (zc + rI * 0.28)); f.body.add(ring);
      const pu = new THREE.Mesh(G2_EYE, mPup);
      pu.scale.set(rI * 0.92 * pr, rI * pr, rI * 0.20); pu.position.set(x + rI * 0.05, y, s * (zc + rI * 0.42)); f.body.add(pu);
      const gl = new THREE.Mesh(G2_SHINE, mSh);
      gl.scale.setScalar(rI * 0.10); gl.position.set(x + rI * 0.20, y + rI * 0.22, s * (zc + rI * 0.56)); f.body.add(gl);
    });
  }
  // 鳍材质：缓存鳍膜贴图 + 与鱼身同样的游动形变（fishBase 版）
  function g2FinM(f, sh, key, fn, op, N) {
    const tex = g2Cache('fin:' + key, () => g1FinTex(fn, N || 18));
    return g1FinMat(tex, { sh: sh, phase: f.phase, freq: f.freq, amp: f.amp, L: f.len, mats: f.mats }, op);
  }
  // 沿体表的长条鳍（fishBase 版）：sx0(前) → sx1(后)；hFn(t,sx) 返回鳍高/L 或 [鳍高/L, 后倾/L]
  function g2RibbonFin(f, prof, sx0, sx1, hFn, up, mat, n) {
    const L = f.len, H = f.H, m = up > 0 ? 1 : -1;
    const top = (sx) => m * (H * 0.5) * (up > 0 ? 1.13 : 0.9) * profR(sx, prof);
    return new THREE.Mesh(g1Ribbon(
      (t) => { const sx = sx0 + (sx1 - sx0) * t; return [(sx - 0.5) * L, top(sx) - m * L * 0.006]; },
      (t) => {
        const sx = sx0 + (sx1 - sx0) * t, hv = hFn(t, sx);
        const h = Array.isArray(hv) ? hv[0] : hv, xs = Array.isArray(hv) ? hv[1] : 0;
        return [(sx - 0.5) * L - L * xs, top(sx) + m * L * h];
      },
      n || 22), mat);
  }
  // 尾鳍：烘焙进鱼体坐标（同一 swimify）
  function g2Tail(f, shape, sxS, syS, mat, xOff) {
    const L = f.len, g = shape.clone();
    g.scale(L * sxS, L * syS, 1);
    g.translate(-L * (xOff === undefined ? 0.47 : xOff), 0, 0);
    g.computeVertexNormals();
    const m = new THREE.Mesh(g, mat); f.body.add(m); return m;
  }
  // 胸鳍（左右一对，贴体侧）
  function g2Pect(f, prof, fanShape, mat, sx, ny, size, ry) {
    const L = f.len, H = f.H, W = f.W;
    const rr = profR(sx, prof);
    const z = W * 0.5 * Math.sqrt(Math.max(0, rr * rr - ny * ny));
    const y = ny * H * 0.5 * (ny >= 0 ? 1.13 : 0.9);
    [-1, 1].forEach((s) => {
      f.body.add(g1FinMesh(fanShape, mat, {
        sx: L * size, sy: L * size * 0.82, ry: s * (ry === undefined ? 0.42 : ry), rx: s * 0.16,
        x: (sx - 0.5) * L, y: y, z: s * (z * 0.95 + L * 0.002),
      }));
    });
  }
  // 腹鳍（左右一对，腹缘下方）
  function g2Pelvic(f, prof, mat, sx, size, rz, spread) {
    const L = f.len, H = f.H;
    const rr = profR(sx, prof);
    const yb = -(H * 0.5) * 0.9 * rr - L * 0.004;
    [-1, 1].forEach((s) => {
      f.body.add(g1FinMesh(G1_FAN_POINT, mat, {
        sx: L * size, sy: L * size * 0.8, rz: rz === undefined ? 1.05 : rz, ry: -s * (spread === undefined ? 0.22 : spread),
        x: (sx - 0.5) * L, y: yb, z: s * L * 0.026,
      }));
    });
  }
  // 挤压立体件（鹦鹉嘴喙）：pts 为 [x,y] 折线（实际长度单位），沿 z 居中
  function g2ExtrudeGeo(pts, depth, bevel) {
    const s = new THREE.Shape();
    s.moveTo(pts[0][0], pts[0][1]);
    for (let i = 1; i < pts.length; i++) s.lineTo(pts[i][0], pts[i][1]);
    s.closePath();
    const g = new THREE.ExtrudeGeometry(s, { depth: depth, bevelEnabled: true, bevelThickness: bevel, bevelSize: bevel, bevelSegments: 1, steps: 1, curveSegments: 2 });
    g.translate(0, 0, -depth / 2);
    return g;
  }
  // 与 makeBodyGeo 相同的体表轮廓（up>0 背侧、up<0 腹侧）
  function g2SurfY(prof, hr, L, sx, up) {
    const s = Math.max(0.015, Math.min(0.985, sx));
    let r;
    if (s > prof.maxPos) { const k = (s - prof.maxPos) / (1 - prof.maxPos); r = Math.pow(Math.max(0, Math.cos(k * Math.PI / 2)), prof.nosePow); }
    else { const k = s / prof.maxPos; r = prof.peduncle + (1 - prof.peduncle) * Math.pow(Math.max(0, Math.sin(k * Math.PI / 2)), prof.tailPow); }
    return (up > 0 ? 1.13 : -0.9) * 0.5 * L * hr * r;
  }
  // 沿背/腹轮廓生成的贴体鳍片（x0 前 → x1 后，hFn(t)=鳍高/H）；up<0 时返回镜像前的形状，用 g2Edge 放置
  function g2EdgeFin(prof, hr, L, x0, x1, hFn, up) {
    const pts = [], N = 10, m = up > 0 ? 1 : -1;
    for (let i = 0; i <= N; i++) {
      const t = i / N, x = x0 + (x1 - x0) * t;
      pts.push([x * L, m * (g2SurfY(prof, hr, L, 0.5 + x, up) + up * L * hr * hFn(t))]);
    }
    for (let i = N; i >= 0; i--) {
      const t = i / N, x = x0 + (x1 - x0) * t;
      pts.push([x * L, m * (g2SurfY(prof, hr, L, 0.5 + x, up) - up * L * 0.03)]);
    }
    return shapeG(pts, 'y');
  }
  function g2Edge(f, geo, up, mat) {
    const m = new THREE.Mesh(geo, mat || f.mats[1]);
    if (up < 0) m.scale.y = -1; f.body.add(m); return m;
  }
  function g2Spine(f, mat, px, py, len, r, rotZ, z) {
    const m = new THREE.Mesh(U.cone, mat);
    m.scale.set(r, len, r); m.position.set(px, py, z || 0); m.rotation.z = rotZ || 0; f.body.add(m); return m;
  }
  const G2 = {
    trunc: shapeG([[0, 0.11], [-0.36, 0.42], [-0.76, 0.52], [-0.88, 0.46], [-0.84, 0], [-0.88, -0.46], [-0.76, -0.52], [-0.36, -0.42], [0, -0.11]], 'x'),
    emarg: shapeG([[0, 0.12], [-0.36, 0.46], [-0.82, 0.62], [-0.68, 0.22], [-0.58, 0], [-0.68, -0.22], [-0.82, -0.62], [-0.36, -0.46], [0, -0.12]], 'x'),
    lobe: shapeG([[0, 0], [0.5, 0.01], [0.46, 0.22], [0.38, 0.4], [0.26, 0.46], [0.12, 0.38], [0.03, 0.2]], 'y'),
  };
  function buildParrot(sp, sh) {
    // 鹦嘴鱼：粗壮椭长（高≈0.35L）、头钝圆/额隆、上下两片硬喙齿板（鹦鹉嘴）、青绿底带粉紫黄渐变、大鳞带深色边、尾凹/月牙
    const L = sp.len, H = L * 0.35, W = L * 0.17;
    const prof = { maxPos: 0.50, nosePow: 0.52, tailPow: 0.86, peduncle: 0.165 };
    const f = fishBase({
      L: L, hr: 0.35, wr: 0.17, profile: prof, segN: 46, segR: 14, phase: Math.random() * 6.28, freq: 4.6, amp: 0.058,
      scale: 'large', repU: 1.0, repV: 1.0, bump: 0.9, rough: 0.36, metal: 0.05, clearcoat: 0.12, env: 0.82,
      back: 0xffffff, mid: 0xffffff, belly: 0xffffff, gill: false, mouth: false, lateral: false, fin: 0x2fa695, finOp: 0.86,
    }, sh);
    f.prof = prof;
    const tex = g2Paint('parrot', 512, 256, (sx, ny) => {
      // 青绿/蓝绿底：背深蓝绿 → 体侧青绿 → 腹淡黄白
      let c = g2Ramp([
        [-1.00, [240, 232, 204]],
        [-0.55, [232, 218, 168]],
        [-0.08, [124, 198, 168]],
        [0.20, [44, 168, 152]],
        [0.55, [22, 138, 138]],
        [0.85, [12, 100, 108]],
        [1.00, [8, 74, 86]],
      ], ny);
      // 体侧中后部大片柔和粉 / 粉紫渐变
      const p1 = Math.exp(-Math.pow((sx - 0.42) / 0.34, 2) - Math.pow((ny + 0.12) / 0.36, 2));
      c = g1Lerp3(c, [216, 142, 176], 0.62 * p1);
      const p2 = Math.exp(-Math.pow((sx - 0.60) / 0.26, 2) - Math.pow((ny - 0.34) / 0.26, 2));
      c = g1Lerp3(c, [152, 128, 196], 0.42 * p2);
      // 额部/吻部偏黄，尾柄腹侧偏黄
      const y1 = sstep(0.70, 0.90, sx) * sstep(-0.25, 0.35, ny);
      c = g1Lerp3(c, [226, 208, 112], 0.55 * y1);
      const y2 = Math.exp(-Math.pow((sx - 0.18) / 0.22, 2) - Math.pow((ny + 0.45) / 0.26, 2));
      c = g1Lerp3(c, [238, 214, 126], 0.50 * y2);
      // 细微明暗变化（不脏）
      c = g1Lerp3(c, [200, 236, 220], 0.08 * (noise2(sx * 6 + 1.2, ny * 5 + 2.2) - 0.5));
      return c;
    }, (ctx, Wc, Hc) => {
      const asp = 2 * H / L;
      // 大鳞 + 深色鳞缘（深边 + 浅芯）
      g2ScaleArcs(ctx, Wc, Hc, 20, 10, 'rgba(4,54,58,0.55)', 0.60, 2.4, asp);
      g2ScaleArcs(ctx, Wc, Hc, 20, 10, 'rgba(230,244,228,0.26)', 0.40, 1.2, asp);
      // 鳃盖后缘弧线
      ctx.save(); ctx.strokeStyle = 'rgba(4,48,52,0.55)'; ctx.lineWidth = 2.6;
      ctx.beginPath(); ctx.moveTo(0.72 * Wc, (0.5 - 0.58 * 0.5) * Hc);
      ctx.quadraticCurveTo(0.685 * Wc, (0.5 + 0.0 * 0.5) * Hc, 0.725 * Wc, (0.5 + 0.5 * 0.5) * Hc); ctx.stroke();
      ctx.strokeStyle = 'rgba(210,236,214,0.32)'; ctx.lineWidth = 1.6;
      ctx.beginPath(); ctx.moveTo(0.74 * Wc, (0.5 - 0.48 * 0.5) * Hc);
      ctx.quadraticCurveTo(0.708 * Wc, (0.5 + 0.02 * 0.5) * Hc, 0.745 * Wc, (0.5 + 0.44 * 0.5) * Hc); ctx.stroke();
      ctx.restore();
      // 喙床暗影（让喙板嵌进吻端）
      ctx.save(); ctx.fillStyle = 'rgba(6,52,52,0.42)';
      ctx.beginPath(); ctx.ellipse(0.925 * Wc, (0.5 + 0.10 * 0.5) * Hc, 26, 22 * asp, 0, 0, Math.PI * 2); ctx.fill();
      ctx.restore();
      // 眼周暗环
      const ex = 0.855 * Wc, ey = (0.5 - 0.26 * 0.5) * Hc;
      ctx.save(); ctx.strokeStyle = 'rgba(6,52,54,0.75)'; ctx.lineWidth = 4;
      ctx.beginPath(); ctx.ellipse(ex, ey, 0.039 * Wc, 0.039 * Wc * 0.72, 0, 0, Math.PI * 2); ctx.stroke();
      ctx.strokeStyle = 'rgba(236,170,108,0.55)'; ctx.lineWidth = 2;
      ctx.beginPath(); ctx.ellipse(ex, ey, 0.046 * Wc, 0.046 * Wc * 0.72, 0, 0, Math.PI * 2); ctx.stroke();
      ctx.restore();
    });
    g2Skin(f, tex, 1.0, 1.0);

    // 鳍：青绿半透明，外缘粉紫 + 黄边
    const finM = g2FinM(f, sh, 'parrot_main', (u, v) => {
      let b = g1Lerp3([48, 152, 142], [120, 196, 170], Math.min(1, v / 0.8));
      if (v > 0.70) b = g1Lerp3(b, [220, 148, 182], (v - 0.70) / 0.30);
      if (v > 0.90) b = g1Lerp3(b, [238, 206, 120], (v - 0.90) / 0.10);
      return b;
    }, 0.86, 18);
    const pectM = g2FinM(f, sh, 'parrot_pect', (u, v) => g1Lerp3([72, 172, 158], [226, 176, 196], v), 0.72, 14);

    // 长基底背鳍 / 臀鳍（沿体轮廓，软条圆）
    f.body.add(g2RibbonFin(f, prof, 0.74, 0.095, (t) => 0.070 + 0.045 * Math.sin(Math.PI * Math.pow(t, 0.78)), 1, finM, 26));
    f.body.add(g2RibbonFin(f, prof, 0.44, 0.095, (t) => 0.066 + 0.036 * Math.sin(Math.PI * Math.pow(t, 0.8)), -1, finM, 20));
    // 尾：凹形/月牙（上下叶稍突出）
    g2Tail(f, G2.emarg, 0.34, 0.27, finM, 0.468);
    // 胸鳍（大、圆）/ 腹鳍
    g2Pect(f, prof, G1_FAN_ROUND, pectM, 0.72, 0.0, 0.28, 0.40);
    g2Pelvic(f, prof, finM, 0.56, 0.17, 1.02, 0.22);

    // 硬喙：上下两片融合的齿板（上喙略前突盖住下喙，像鹦鹉嘴）
    const mLip = g2Mat(f, 0xdcd6ae, 0.34, 0.05);
    const mLow = g2Mat(f, 0xcfc79c, 0.34, 0.05);
    const mSeam = g2Mat(f, 0x1d3531, 0.5, 0.0);
    const scl = (a) => a.map(p => [p[0] * L, p[1] * L]);
    const bkU = g2ExtrudeGeo(scl([[0.00, 0.048], [0.060, 0.052], [0.098, 0.034], [0.112, 0.004], [0.104, -0.016], [0.070, -0.012], [0.030, -0.014], [0.00, -0.004]]), L * 0.056, L * 0.004);
    const bkL = g2ExtrudeGeo(scl([[0.00, -0.046], [0.058, -0.050], [0.090, -0.034], [0.100, -0.012], [0.084, -0.004], [0.050, -0.010], [0.020, -0.016], [0.00, -0.020]]), L * 0.048, L * 0.004);
    const mU = new THREE.Mesh(bkU, mLip); mU.position.set(L * 0.408, -L * 0.022, 0); f.body.add(mU);
    const mL = new THREE.Mesh(bkL, mLow); mL.position.set(L * 0.404, -L * 0.024, 0); f.body.add(mL);
    // 口内暗缝（藏在上喙盖下）
    g2Blob(f, mSeam, L * 0.465, -L * 0.028, 0, L * 0.032, L * 0.010, L * 0.040, G2_SPH);
    // 眼：琥珀橙，小、靠前上方
    g2Eye(f, 0.855, 0.26, 0.028, 0xd68c3e, { pupil: 0.56 });
    return { root: f.root, body: f.body, tail: null, fins: [], mats: f.mats, len: L, H: H, W: W, bodyMat: f.bodyMat };
  }
  function buildGrouper(sp, sh) {
    // 石斑鱼（青石斑/点带石斑）：体高厚实（高≈0.40L、宽≈0.15L）、头大（头长≈0.36L）额隆、下颌前突、口裂大达眼后、厚唇；
    // 灰褐棕绿底大块不规则深褐/黑褐云斑；背鳍 10 根粗短硬棘（≤0.05L）+ 圆软条；胸鳍大而圆；大眼；短圆尾
    const L = sp.len, H = L * 0.40, W = L * 0.15;
    const prof = { maxPos: 0.58, nosePow: 0.60, tailPow: 1.22, peduncle: 0.16 };
    const f = fishBase({
      L: L, hr: 0.40, wr: 0.15, profile: prof, segN: 48, segR: 16, phase: Math.random() * 6.28, freq: 3.2, amp: 0.060,
      scale: 'mid', repU: 1.0, repV: 1.0, bump: 0.55, rough: 0.36, metal: 0.05, clearcoat: 0.12, env: 0.80,
      back: 0xffffff, mid: 0xffffff, belly: 0xffffff, gill: false, mouth: false, lateral: false, fin: 0x5f5638, finOp: 0.90,
      deform: (pos) => {
        // 额部隆起：头顶前部（sx≈0.80）加高，形成石斑的厚额
        for (let i = 0; i < pos.count; i++) {
          const y = pos.getY(i);
          if (y <= 0) continue;
          const sx = pos.getX(i) / L + 0.5;
          const b = Math.exp(-Math.pow((sx - 0.80) / 0.085, 2));
          if (b < 0.01) continue;
          const w = Math.min(1, y / (H * 0.30));
          pos.setY(i, y + H * 0.10 * b * w);
        }
      },
    }, sh);
    f.prof = prof;
    const topY = (sx) => H * 0.5 * 1.13 * profR(sx, prof);
    const surfZ = (sx, ny) => W * 0.5 * Math.sqrt(Math.max(0, Math.pow(profR(sx, prof), 2) - ny * ny));
    const tex = g2Paint('grouper', 512, 256, (sx, ny) => {
      // 灰褐/棕绿底：背深、腹浅
      let c = g2Ramp([
        [-1.00, [206, 194, 158]], [-0.45, [172, 160, 126]], [-0.05, [140, 130, 98]],
        [0.42, [110, 105, 76]], [0.85, [84, 82, 58]], [1.00, [64, 63, 44]],
      ], ny);
      c = g1Lerp3(c, [106, 104, 70], 0.32 * noise2(sx * 3.6 + 1.1, ny * 2.8 + 2.4));
      // 域扭曲低频噪声 → 大块不规则深褐/黑褐云斑（低阈值、少碎块，不切碎）
      const wx = sx + 0.090 * (noise2(sx * 2.6 + 2.3, ny * 2.0 + 5.1) - 0.5);
      const wy = ny + 0.260 * (noise2(sx * 2.2 + 7.2, ny * 1.7 + 1.4) - 0.5);
      const n1 = noise2(wx * 3.3 + 0.4, wy * 2.5 + 3.1);
      const n2 = noise2(wx * 5.8 + 4.1, wy * 4.4 + 1.7);
      const bk1 = sstep(0.50, 0.60, n1);
      const bk2 = sstep(0.60, 0.68, n2);
      const dark = Math.max(0.92 * bk1, 0.80 * bk2 * (1 - 0.35 * bk1));
      c = g1Lerp3(c, [30, 25, 17], dark);
      // 云斑之间大块的浅灰褐/淡黄过渡（低频，不做碎点）
      const pale = sstep(0.56, 0.74, noise2(sx * 3.1 + 9.1, ny * 2.4 + 3.7));
      c = g1Lerp3(c, [188, 176, 136], pale * (1 - dark) * 0.45);
      if (ny > 0.70) c = g1Lerp3(c, [40, 39, 26], 0.40 * sstep(0.70, 0.98, ny));
      if (ny < -0.55) c = g1Lerp3(c, [196, 184, 150], 0.38 * sstep(-0.55, -0.95, ny));
      return c;
    }, (ctx, Wc, Hc) => {
      const asp = 2 * H / L;
      // 细鳞弧线（淡，不抢云斑）
      g2ScaleArcs(ctx, Wc, Hc, 40, 15, 'rgba(28,24,14,0.24)', 0.30, 1.0, asp);
      g2ScaleArcs(ctx, Wc, Hc, 40, 15, 'rgba(226,214,176,0.14)', 0.22, 0.8, asp);
      // 鳃盖后缘弧线（头长≈0.36L → 鳃盖后缘在 sx≈0.64，深线 + 亮边）
      ctx.save(); ctx.strokeStyle = 'rgba(22,18,12,0.78)'; ctx.lineWidth = 3.4;
      ctx.beginPath(); ctx.moveTo(0.642 * Wc, (0.5 - 0.60 * 0.5) * Hc);
      ctx.quadraticCurveTo(0.600 * Wc, (0.5 + 0.02 * 0.5) * Hc, 0.650 * Wc, (0.5 + 0.58 * 0.5) * Hc); ctx.stroke();
      ctx.strokeStyle = 'rgba(214,200,162,0.36)'; ctx.lineWidth = 1.9;
      ctx.beginPath(); ctx.moveTo(0.660 * Wc, (0.5 - 0.52 * 0.5) * Hc);
      ctx.quadraticCurveTo(0.622 * Wc, (0.5 + 0.02 * 0.5) * Hc, 0.668 * Wc, (0.5 + 0.52 * 0.5) * Hc); ctx.stroke();
      ctx.restore();
      // 口裂大：自吻尖斜向后下，后缘达眼后（sx≈0.75），厚上唇亮边
      ctx.save(); ctx.lineCap = 'round';
      ctx.strokeStyle = 'rgba(18,12,9,0.92)'; ctx.lineWidth = 4.4;
      ctx.beginPath(); ctx.moveTo(0.996 * Wc, (0.5 + 0.08 * 0.5) * Hc);
      ctx.quadraticCurveTo(0.885 * Wc, (0.5 + 0.17 * 0.5) * Hc, 0.752 * Wc, (0.5 + 0.24 * 0.5) * Hc); ctx.stroke();
      ctx.strokeStyle = 'rgba(216,200,160,0.58)'; ctx.lineWidth = 2.4;
      ctx.beginPath(); ctx.moveTo(0.985 * Wc, (0.5 + 0.005 * 0.5) * Hc);
      ctx.quadraticCurveTo(0.880 * Wc, (0.5 + 0.085 * 0.5) * Hc, 0.760 * Wc, (0.5 + 0.145 * 0.5) * Hc); ctx.stroke();
      ctx.restore();
      // 眼周暗环（眼心 sx 0.845, ny 0.26，大眼 R≈0.042L）
      const ex = 0.845 * Wc, ey = (0.5 - 0.26 * 0.5) * Hc;
      ctx.save(); ctx.strokeStyle = 'rgba(24,18,12,0.78)'; ctx.lineWidth = 5.0;
      ctx.beginPath(); ctx.ellipse(ex, ey, 0.054 * Wc, 0.054 * Wc * 0.92, 0, 0, Math.PI * 2); ctx.stroke();
      ctx.strokeStyle = 'rgba(198,160,78,0.50)'; ctx.lineWidth = 2.0;
      ctx.beginPath(); ctx.ellipse(ex, ey, 0.063 * Wc, 0.063 * Wc * 0.92, 0, 0, Math.PI * 2); ctx.stroke();
      ctx.restore();
    });
    g2Skin(f, tex, 1.0, 1.0);

    // 鳍：灰褐半透明，鳍缘略浅
    const finM = g2FinM(f, sh, 'grouper_main', (u, v) => {
      const b = g1Lerp3([70, 64, 42], [112, 102, 70], Math.min(1, v / 0.85));
      if (v < 0.82) return b;
      return g1Lerp3(b, [150, 138, 102], (v - 0.82) / 0.18);
    }, 0.91, 18);
    const pectM = g2FinM(f, sh, 'grouper_pect', (u, v) => g1Lerp3([90, 82, 56], [152, 140, 104], v), 0.86, 14);

    // 背鳍：前段 10 根粗短硬棘（高 ≤0.05L）+ 低棘间膜，后接圆软条
    f.body.add(g2RibbonFin(f, prof, 0.665, 0.385, (t) => {
      const sp = (t * 9) % 1;
      return 0.030 + 0.010 * sp;
    }, 1, finM, 22));
    f.body.add(g2RibbonFin(f, prof, 0.375, 0.045, (t) => 0.068 + 0.038 * Math.sin(Math.PI * Math.pow(t, 0.82)) - 0.006 * t, 1, finM, 22));
    const mSpine = g2Mat(f, 0x4c4630, 0.42, 0.05);
    for (let i = 0; i < 10; i++) {
      const t = i / 9, sx = 0.655 - t * 0.265, len = L * (0.050 - 0.009 * t), rot = 0.16;
      g2Spine(f, mSpine, (sx - 0.5) * L - 0.5 * len * Math.sin(rot), topY(sx) + 0.5 * len * Math.cos(rot) - 0.004 * L, len, L * 0.0125, rot);
    }
    // 臀鳍：前 3 粗短棘 + 圆软条
    for (let i = 0; i < 3; i++) {
      const sx = 0.300 - i * 0.034, len = L * (0.048 - i * 0.006), rot = 0.16;
      const yb = -H * 0.5 * 0.9 * profR(sx, prof);
      g2Spine(f, mSpine, (sx - 0.5) * L - 0.5 * len * Math.sin(rot), yb - 0.5 * len * Math.cos(rot) + 0.004 * L, len, L * 0.011, Math.PI - rot);
    }
    f.body.add(g2RibbonFin(f, prof, 0.325, 0.060, (t) => 0.062 + 0.028 * Math.sin(Math.PI * Math.pow(t, 0.82)), -1, finM, 18));
    // 尾：短圆尾
    g2Tail(f, FIN.round, 0.24, 0.30, finM, 0.470);
    // 胸鳍：大而圆，贴在鳃盖后方体侧
    {
      const pSx = 0.655, pNy = -0.09, rr = profR(pSx, prof);
      const z = W * 0.5 * Math.sqrt(Math.max(0, rr * rr - pNy * pNy));
      const y = pNy * H * 0.5 * 0.9;
      [-1, 1].forEach((s) => {
        f.body.add(g1FinMesh(G1_FAN_ROUND, pectM, {
          sx: L * 0.32, sy: L * 0.31, ry: s * 0.52, rx: s * 0.14,
          x: (pSx - 0.5) * L, y: y, z: s * (z * 0.92 + L * 0.004),
        }));
      });
    }
    // 腹鳍：胸鳍下方
    g2Pelvic(f, prof, finM, 0.60, 0.21, 1.05, 0.22);

    // 鳃盖后缘小棘（每侧 3 枚，朝后，位于鳃盖后缘 sx≈0.648）
    for (const s of [-1, 1]) for (let i = 0; i < 3; i++) {
      const sx = 0.646, ny = 0.04 - i * 0.15, len = L * 0.030, r = L * 0.008;
      const y = ny * H * 0.5 * (ny >= 0 ? 1.13 : 0.9);
      g2Spine(f, mSpine, (sx - 0.5) * L - 0.5 * len, y, len, r, Math.PI / 2, s * surfZ(sx, ny) * 0.92);
    }

    // 大嘴厚唇、下颌前突：厚上唇 + 伸出的厚下颌 + 口缝暗线
    const mJawU = g2Mat(f, 0xb0a479, 0.42, 0.05);
    const mJawL = g2Mat(f, 0x9c9069, 0.42, 0.05);
    const mDark = g2Mat(f, 0x221a12, 0.55, 0.0);
    g2Blob(f, mJawU, L * 0.464, -L * 0.032, 0, L * 0.044, L * 0.022, L * 0.060, G2_SPH);
    g2Blob(f, mJawL, L * 0.476, -L * 0.072, 0, L * 0.054, L * 0.028, L * 0.066, G2_SPH);
    g2Blob(f, mDark, L * 0.490, -L * 0.054, 0, L * 0.030, L * 0.008, L * 0.056, G2_SPH);
    // 大眼：金褐虹膜 + 大黑瞳，靠前上方
    g2Eye(f, 0.845, 0.26, 0.042, 0xcf9a3e, { pupil: 0.56 });
    return { root: f.root, body: f.body, tail: null, fins: [], mats: f.mats, len: L, H: H, W: W, bodyMat: f.bodyMat };
  }

  // ---------- 更多鱼种（v0.6）：沙丁鱼 / 笛鲷 / 隆头鱼 / 狮子鱼 / 小丑炮弹 / 鲯鳅 / 翻车鱼 / 海鳗 / 刺鳐 / 锤头鲨 / 鲸鲨 / 虎鲸 ----------
  function buildSardine(sp, sh) {
    // 沙丁鱼：细长侧扁（高≈0.20L）、背蓝绿、体侧银白腹白、侧线上一排蓝黑小点、体中部小三角背鳍、短臀鳍、深叉尾、小腹鳍、大眼
    const L = sp.len;
    const prof = { maxPos: 0.58, nosePow: 1.05, tailPow: 1.32, peduncle: 0.055 };
    const f = fishBase({
      L: L, hr: 0.205, wr: 0.092, scale: 'fine', repU: 1.3, repV: 3.8, bump: 0.26, rough: 0.36, metal: 0.06,
      clearcoat: 0.14, env: 0.9, amp: 0.075, freq: 3.6,
      back: 0x1b4d55, mid: 0xc2d3d8, belly: 0xf7fbfc, fin: 0x93a9b4, finOp: 0.88,
      profile: prof, segN: 46, segR: 16,
      gillX: 0.815, gillDark: 0.66, lateral: false, mouth: false,
      pattern: (sx, ny) => {
        if (sx > 0.905 && ny < 0.02 && ny > -0.42) return { c: C(0x182c34), m: 0.6 };
        if (ny < -0.52) return { c: C(0xfbfdfd), m: 0.45 };
        if (Math.abs(ny - 0.04) < 0.10 && sx > 0.10 && sx < 0.88) return { c: C(0xeef7fa), m: 0.34 };
        if (ny > 0.34) return { c: C(0x164049), m: 0.36 };
        if (ny > 0.12 && ryNoise(sx, ny) > 0.84) return { c: C(0x163b45), m: 0.42 };
        return null;
      },
    }, sh);
    const H = f.H, W = f.W;
    const top = (sx) => (H / 2) * profR(sx, prof) * 1.13;
    const bot = (sx) => -(H / 2) * profR(sx, prof) * 0.9;
    const hw = (sx) => (W / 2) * profR(sx, prof);
    function ryNoise(sx, ny) { return noise2(sx * 64 + 3.1, ny * 38 + 1.7); }
    // 深叉尾
    f.tail = new THREE.Mesh(FIN.fork, f.finMat);
    f.tail.scale.set(L * 0.31, L * 0.35, 1);
    f.tail.position.set(-L * 0.476, 0, 0);
    f.body.add(f.tail);
    // 背鳍：体中部单个小三角（前缘略高、后缘后掠）
    {
      const n = 5, base = [], tip = [], lens = [0.044, 0.086, 0.120, 0.128, 0.082];
      for (let i = 0; i < n; i++) {
        const sx = 0.462 + (i / (n - 1)) * 0.125;
        const x = (sx - 0.5) * L, y = top(sx) * 0.97, l = L * lens[i];
        base.push([x, y]); tip.push([x - l * 0.48, y + l * 0.92]);
      }
      f.body.add(new THREE.Mesh(finFanGeo(base, tip), f.finMat));
    }
    // 臀鳍：短小靠后
    {
      const n = 4, base = [], tip = [], lens = [0.034, 0.060, 0.066, 0.044];
      for (let i = 0; i < n; i++) {
        const sx = 0.155 + (i / (n - 1)) * 0.115;
        const x = (sx - 0.5) * L, y = bot(sx) * 0.97, l = L * lens[i];
        base.push([x, y]); tip.push([x - l * 0.46, y - l * 0.92]);
      }
      f.body.add(new THREE.Mesh(finFanGeo(base, tip), f.finMat));
    }
    // 腹鳍（小）
    {
      const sx = 0.505, x = (sx - 0.5) * L, y = bot(sx) * 0.98;
      const base = [[x + L * 0.022, y], [x, y], [x - L * 0.022, y]];
      const tip = [[x - L * 0.006, y - L * 0.056], [x - L * 0.026, y - L * 0.068], [x - L * 0.048, y - L * 0.042]];
      f.body.add(new THREE.Mesh(finFanGeo(base, tip), f.finMat));
    }
    // 胸鳍（体侧小扇、低置）
    [-1, 1].forEach(s => {
      const sx = 0.775, x = (sx - 0.5) * L + L * 0.015, y = -H * 0.06, z = s * hw(sx) * 0.86;
      const base = [[0, L * 0.018], [L * 0.004, 0], [0, -L * 0.018]];
      const tip = [[-L * 0.080, L * 0.060], [-L * 0.108, L * 0.004], [-L * 0.088, -L * 0.050]];
      const m = new THREE.Mesh(finFanGeo(base, tip), f.finMat);
      m.position.set(x, y, z); m.rotation.y = s * 0.40;
      f.body.add(m); f.fins.push(m);
    });
    // 脂鳍（极小）
    {
      const sx = 0.295, x = (sx - 0.5) * L, y = top(sx) * 0.98;
      const base = [[x + L * 0.02, y], [x, y], [x - L * 0.02, y]];
      const tip = [[x - L * 0.015, y + L * 0.030], [x - L * 0.028, y + L * 0.038], [x - L * 0.043, y + L * 0.026]];
      f.body.add(new THREE.Mesh(finFanGeo(base, tip), f.finMat));
    }
    // 体侧中上沿侧线的一排蓝黑小点（每侧 15 个）
    {
      const dotMat = mkStd(f.mats, 0x0d2430, 0.55, 0.02);
      const items = [];
      for (const s of [-1, 1]) for (let i = 0; i < 15; i++) {
        const sx = 0.14 + i * 0.049;
        const x = (sx - 0.5) * L;
        const ny = 0.135 + Math.sin(i * 0.85) * 0.018;
        const y = ny * (H / 2) * profR(sx, prof);
        const z = s * hw(sx) * Math.sqrt(Math.max(0.02, 1 - Math.pow(ny / 1.13, 2))) * 1.012;
        items.push({ p: [x, y, z], r: [0, s > 0 ? 0 : Math.PI, 0], s: [L * 0.0105, L * 0.0075, 1] });
      }
      f.body.add(instanced(DOT_G, dotMat, items));
    }
    addEye(f, L * 0.362, H * 0.095, hw(0.862) * 0.74, L * 0.036, 0xd4e2e6, { depth: 0.46, pupil: 0.52, shine: 0.16 });
    return f;
  }
  function buildSnapper(sp, sh) {
    // 笛鲷（红/紫红笛鲷）：纺锤侧扁（高≈0.38L）、背深红→体侧红粉→腹银白、背鳍前硬棘后软条带凹口、尾叉形、眼大眶周红、侧线清楚
    const L = sp.len, H = L * 0.38, W = L * 0.15;
    const prof = { maxPos: 0.60, nosePow: 1.02, tailPow: 1.12, peduncle: 0.145 };
    const f = fishBase({
      L: L, hr: 0.38, wr: 0.15, profile: prof, segN: 46, segR: 14, phase: Math.random() * 6.28, freq: 5.4, amp: 0.060,
      scale: 'mid', repU: 1.0, repV: 1.0, bump: 0.55, rough: 0.30, metal: 0.06, clearcoat: 0.14, env: 0.86,
      back: 0xffffff, mid: 0xffffff, belly: 0xffffff, gill: false, mouth: false, lateral: false, fin: 0xe06a68, finOp: 0.87,
    }, sh);
    f.prof = prof;
    const tex = g2Paint('snapper', 512, 256, (sx, ny) => {
      let c = g2Ramp([
        [-1.00, [250, 244, 236]],
        [-0.55, [246, 216, 208]],
        [-0.12, [238, 160, 158]],
        [0.22, [214, 84, 98]],
        [0.58, [166, 38, 54]],
        [0.88, [124, 20, 36]],
        [1.00, [102, 16, 30]],
      ], ny);
      // 体侧细碎淡金鳞光
      const sc = noise2(sx * 40 + 1.3, ny * 30 + 2.2);
      c = g1Lerp3(c, [255, 214, 190], 0.10 * (sc - 0.5) * (ny < 0.3 ? 1.5 : 0.6));
      // 头顶至吻部稍深红
      if (sx > 0.84) c = g1Lerp3(c, [170, 40, 54], 0.35 * sstep(0.84, 0.99, sx) * sstep(-0.2, 0.5, ny));
      // 腹部偏银白
      if (ny < -0.55) c = g1Lerp3(c, [252, 248, 242], 0.30);
      return c;
    }, (ctx, Wc, Hc) => {
      const asp = 2 * H / L;
      // 鳞片弧线（淡）
      g2ScaleArcs(ctx, Wc, Hc, 34, 13, 'rgba(120,26,40,0.32)', 0.40, 1.2, asp);
      g2ScaleArcs(ctx, Wc, Hc, 34, 13, 'rgba(255,210,200,0.22)', 0.30, 0.9, asp);
      // 侧线：一条清楚的浅色线（暗边 + 亮芯），自鳃盖后微弯到尾柄
      const ly = (sx) => 0.10 - 0.03 * Math.sin((sx - 0.16) / 0.68 * Math.PI) - 0.02 * (0.16 + 0.68 - sx) / 0.68;
      const strokeLL = (style, lw) => {
        ctx.save(); ctx.strokeStyle = style; ctx.lineWidth = lw; ctx.beginPath();
        for (let i = 0; i <= 48; i++) {
          const sx = 0.16 + 0.68 * i / 48, px = sx * Wc, py = (0.5 - ly(sx) * 0.5) * Hc;
          if (i) ctx.lineTo(px, py); else ctx.moveTo(px, py);
        }
        ctx.stroke(); ctx.restore();
      };
      strokeLL('rgba(110,26,38,0.45)', 3.0);
      strokeLL('rgba(255,228,220,0.78)', 1.4);
      // 鳃盖后缘弧线 + 亮边
      ctx.save(); ctx.strokeStyle = 'rgba(96,16,30,0.55)'; ctx.lineWidth = 2.6;
      ctx.beginPath(); ctx.moveTo(0.735 * Wc, (0.5 - 0.62 * 0.5) * Hc);
      ctx.quadraticCurveTo(0.70 * Wc, (0.5 - 0.02 * 0.5) * Hc, 0.742 * Wc, (0.5 + 0.50 * 0.5) * Hc); ctx.stroke();
      ctx.strokeStyle = 'rgba(255,190,180,0.35)'; ctx.lineWidth = 1.6;
      ctx.beginPath(); ctx.moveTo(0.755 * Wc, (0.5 - 0.50 * 0.5) * Hc);
      ctx.quadraticCurveTo(0.725 * Wc, (0.5 + 0.02 * 0.5) * Hc, 0.760 * Wc, (0.5 + 0.45 * 0.5) * Hc); ctx.stroke();
      ctx.restore();
      // 眼周红环（眼心 sx 0.855, ny 0.20）
      const ex = 0.855 * Wc, ey = (0.5 - 0.20 * 0.5) * Hc;
      ctx.save(); ctx.strokeStyle = 'rgba(198,44,48,0.92)'; ctx.lineWidth = 5;
      ctx.beginPath(); ctx.ellipse(ex, ey, 0.046 * Wc, 0.046 * Wc * 0.72, 0, 0, Math.PI * 2); ctx.stroke();
      ctx.strokeStyle = 'rgba(120,16,24,0.6)'; ctx.lineWidth = 2;
      ctx.beginPath(); ctx.ellipse(ex, ey, 0.054 * Wc, 0.054 * Wc * 0.72, 0, 0, Math.PI * 2); ctx.stroke();
      ctx.restore();
      // 口裂：自吻尖向后下的斜线（上唇亮边）
      ctx.save(); ctx.lineCap = 'round';
      ctx.strokeStyle = 'rgba(70,14,22,0.85)'; ctx.lineWidth = 3.2;
      ctx.beginPath(); ctx.moveTo(0.985 * Wc, (0.5 - 0.03 * 0.5) * Hc);
      ctx.quadraticCurveTo(0.90 * Wc, (0.5 + 0.12 * 0.5) * Hc, 0.845 * Wc, (0.5 + 0.34 * 0.5) * Hc); ctx.stroke();
      ctx.strokeStyle = 'rgba(255,190,176,0.55)'; ctx.lineWidth = 1.6;
      ctx.beginPath(); ctx.moveTo(0.975 * Wc, (0.5 - 0.10 * 0.5) * Hc);
      ctx.quadraticCurveTo(0.90 * Wc, (0.5 + 0.04 * 0.5) * Hc, 0.848 * Wc, (0.5 + 0.27 * 0.5) * Hc); ctx.stroke();
      ctx.restore();
    });
    g2Skin(f, tex, 1.0, 1.0);

    // 鳍：粉红半透明、外缘深红
    const finM = g2FinM(f, sh, 'snapper_main', (u, v) => {
      const b = g1Lerp3([228, 104, 108], [250, 168, 156], Math.min(1, v / 0.8));
      if (v < 0.82) return b;
      if (v < 0.93) return g1Lerp3(b, [176, 52, 70], (v - 0.82) / 0.11);
      return g1Lerp3([176, 52, 70], [146, 34, 54], (v - 0.93) / 0.07);
    }, 0.86, 20);
    const pectM = g2FinM(f, sh, 'snapper_pect', (u, v) => g1Lerp3([242, 146, 144], [252, 210, 200], v), 0.68, 14);
    // 背鳍前段硬棘（锯齿缘、棘尖后倾）与后段圆软条之间留凹口
    f.body.add(g2RibbonFin(f, prof, 0.735, 0.385, (t) => {
      const sp = (t * 10) % 1;
      return [0.092 * (0.56 + 0.44 * sp) * (1 - 0.18 * t), 0.020 * sp];
    }, 1, finM, 40));
    f.body.add(g2RibbonFin(f, prof, 0.365, 0.045, (t) => {
      return 0.098 + 0.052 * Math.sin(Math.PI * Math.pow(t, 0.72)) - 0.020 * t;
    }, 1, finM, 26));
    // 臀鳍：前 3 棘 + 后软条
    f.body.add(g2RibbonFin(f, prof, 0.40, 0.34, (t) => {
      const sp = (t * 3) % 1; return [0.070 * (0.6 + 0.4 * sp), 0.012 * sp];
    }, -1, finM, 12));
    f.body.add(g2RibbonFin(f, prof, 0.33, 0.10, (t) => 0.072 + 0.040 * Math.sin(Math.PI * Math.pow(t, 0.75)) - 0.014 * t, -1, finM, 20));
    // 尾：叉形
    g2Tail(f, FIN.fork, 0.38, 0.34, finM, 0.468);
    // 胸鳍（长尖）/ 腹鳍
    g2Pect(f, prof, G1_FAN_POINT, pectM, 0.69, -0.06, 0.30, 0.38);
    g2Pelvic(f, prof, finM, 0.59, 0.20, 1.05, 0.22);
    // 眼大、眶周红（纹理里画红环）；下唇略突出
    g2Eye(f, 0.855, 0.20, 0.036, 0xe0a23e, { pupil: 0.55 });
    const mLip = g2Mat(f, 0xf0b4a8, 0.45, 0.03);
    g2Blob(f, mLip, L * 0.470, -L * 0.022, 0, L * 0.028, L * 0.012, L * 0.026, G2_SPH);
    return { root: f.root, body: f.body, tail: null, fins: [], mats: f.mats, len: L, H: H, W: W, bodyMat: f.bodyMat };
  }
  function buildWrasse(sp, sh) {
    // 隆头鱼（锦鱼/青衣类）：长纺锤略侧扁（高≈0.30L）、尖吻厚唇、连续长背鳍（前棘后软）、长臀鳍、尾截、青绿底 + 沿体轴橙粉/玫红波纹
    const L = sp.len, H = L * 0.30, W = L * 0.125;
    const prof = { maxPos: 0.62, nosePow: 1.26, tailPow: 1.30, peduncle: 0.14 };
    const f = fishBase({
      L: L, hr: 0.30, wr: 0.125, profile: prof, segN: 46, segR: 14, phase: Math.random() * 6.28, freq: 6.0, amp: 0.062,
      scale: 'mid', repU: 1.0, repV: 1.0, bump: 0.75, rough: 0.34, metal: 0.05, clearcoat: 0.12, env: 0.82,
      back: 0xffffff, mid: 0xffffff, belly: 0xffffff, gill: false, mouth: false, lateral: false, fin: 0x2aa08a, finOp: 0.86,
    }, sh);
    f.prof = prof;
    const tex = g2Paint('wrasse', 512, 256, (sx, ny) => {
      let c = g2Ramp([
        [-1.00, [224, 242, 232]],
        [-0.62, [150, 220, 196]],
        [-0.20, [70, 196, 164]],
        [0.22, [30, 168, 144]],
        [0.62, [14, 116, 108]],
        [1.00, [7, 72, 76]],
      ], ny);
      // 沿体轴的波状纵带（方向性清楚、不碎不乱）
      const wy = ny - 0.055 * Math.sin(sx * 10.5 + 0.7) - 0.022 * Math.sin(sx * 23 + 1.9);
      const sn = noise2(sx * 16 + 2.3, ny * 2.4 + 0.5);
      const band = (c0, w, col, x0, x1, wob) => {
        const dd = Math.abs(wy - c0 - wob);
        const env = sstep(x0, x0 + 0.05, sx) * (1 - sstep(x1 - 0.04, x1, sx));
        const th = w * (0.72 + 0.56 * sn);
        const m = (1 - sstep(th * 0.55, th, dd)) * env;
        if (m > 0.001) c = g1Lerp3(c, col, m * 0.92);
      };
      band(0.52, 0.062, [244, 122, 96], 0.12, 0.86, 0.0);      // 上侧橙粉带
      band(0.20, 0.056, [236, 92, 126], 0.10, 0.88, 0.012);    // 体侧玫红带
      band(-0.14, 0.050, [252, 146, 84], 0.10, 0.76, -0.01);   // 下侧暖橙带
      band(-0.45, 0.030, [240, 110, 120], 0.18, 0.62, 0.0);    // 腹侧细玫带（较淡）
      // 背上缘细碎浅青点（提亮，不脏）
      if (ny > 0.62 && sx < 0.84 && noise2(sx * 34 + 1.2, ny * 30 + 4.1) > 0.66) c = g1Lerp3(c, [118, 226, 200], 0.35);
      // 头部眼后斜向颊纹
      if (sx > 0.70 && sx < 0.90) {
        const d1 = Math.abs((ny - 0.08) - (0.90 - sx) * 1.15);
        if (d1 < 0.028) c = g1Lerp3(c, [244, 128, 104], 0.85 * (1 - sstep(0.018, 0.028, d1)));
        const d2 = Math.abs((ny + 0.12) - (0.88 - sx) * 0.85);
        if (d2 < 0.024 && sx > 0.74) c = g1Lerp3(c, [248, 150, 96], 0.75 * (1 - sstep(0.014, 0.024, d2)));
      }
      // 吻端偏暖橙（厚唇周围）
      if (sx > 0.92) c = g1Lerp3(c, [244, 152, 118], 0.55 * sstep(0.92, 0.985, sx));
      return c;
    }, (ctx, Wc, Hc) => {
      const asp = 2 * H / L;
      // 明显的鳞片弧线（深边 + 浅芯）
      g2ScaleArcs(ctx, Wc, Hc, 30, 11, 'rgba(6,74,70,0.55)', 0.55, 1.5, asp);
      g2ScaleArcs(ctx, Wc, Hc, 30, 11, 'rgba(170,240,218,0.28)', 0.32, 1.0, asp);
      // 侧线（微弯，淡亮线）
      ctx.save(); ctx.strokeStyle = 'rgba(210,250,235,0.42)'; ctx.lineWidth = 1.6;
      ctx.beginPath();
      for (let i = 0; i <= 40; i++) {
        const sx = 0.16 + 0.64 * i / 40, ny = 0.10 - 0.02 * Math.sin(i / 40 * Math.PI);
        const px = sx * Wc, py = (0.5 - ny * 0.5) * Hc;
        if (i) ctx.lineTo(px, py); else ctx.moveTo(px, py);
      }
      ctx.stroke(); ctx.restore();
      // 鳃盖后缘弧线
      ctx.save(); ctx.strokeStyle = 'rgba(4,52,52,0.5)'; ctx.lineWidth = 2.2;
      ctx.beginPath(); ctx.moveTo(0.752 * Wc, (0.5 - 0.60 * 0.5) * Hc);
      ctx.quadraticCurveTo(0.722 * Wc, 0.5 * Hc, 0.760 * Wc, (0.5 + 0.52 * 0.5) * Hc); ctx.stroke();
      ctx.restore();
    });
    g2Skin(f, tex, 1.0, 1.0);

    // 鳍：青绿半透明 + 橙粉边（缓存贴图）
    const finM = g2FinM(f, sh, 'wrasse_main', (u, v) => {
      const b = g1Lerp3([52, 164, 146], [140, 220, 192], Math.min(1, v / 0.8));
      if (v < 0.78) return b;
      if (v < 0.9) return g1Lerp3(b, [244, 126, 112], (v - 0.78) / 0.12);
      return g1Lerp3([244, 126, 112], [246, 168, 122], (v - 0.9) / 0.1);
    }, 0.86, 18);
    const pectM = g2FinM(f, sh, 'wrasse_pect', (u, v) => g1Lerp3([96, 190, 172], [214, 236, 214], v), 0.72, 14);

    // 连续长基底背鳍：前段棘（锯齿轮廓、棘尖后倾），后段软条圆隆起
    f.body.add(g2RibbonFin(f, prof, 0.73, 0.065, (t) => {
      if (t < 0.42) {
        const sp = (t / 0.42 * 11) % 1;
        return [0.072 * (0.66 + 0.34 * sp), 0.014 * sp];
      }
      const q = (t - 0.42) / 0.58;
      return 0.078 + 0.042 * Math.sin(Math.PI * Math.pow(q, 0.75));
    }, 1, finM, 44));
    // 较长臀鳍：前缘小棘，后部圆
    f.body.add(g2RibbonFin(f, prof, 0.35, 0.09, (t) => {
      if (t < 0.3) { const sp = (t / 0.3 * 3) % 1; return [0.048 * (0.7 + 0.3 * sp), 0.008 * sp]; }
      const q = (t - 0.3) / 0.7;
      return 0.055 + 0.030 * Math.sin(Math.PI * Math.pow(q, 0.8));
    }, -1, finM, 26));
    // 尾：截形微圆
    g2Tail(f, G2.trunc, 0.31, 0.22, finM, 0.468);
    // 胸鳍 / 腹鳍
    g2Pect(f, prof, G1_FAN_POINT, pectM, 0.70, -0.02, 0.20, 0.40);
    g2Pelvic(f, prof, finM, 0.58, 0.16, 1.02, 0.22);
    // 尖吻厚唇：上下两片橙色小厚唇 + 口缝
    const mLip = g2Mat(f, 0xf08674, 0.42, 0.04);
    const mSeam = g2Mat(f, 0x1d3a36, 0.5, 0.0);
    g2Blob(f, mLip, L * 0.462, L * 0.011, 0, L * 0.034, L * 0.014, L * 0.026, G2_SPH);
    g2Blob(f, mLip, L * 0.455, -L * 0.012, 0, L * 0.032, L * 0.013, L * 0.024, G2_SPH);
    g2Blob(f, mSeam, L * 0.474, -L * 0.001, 0, L * 0.022, L * 0.004, L * 0.020, G2_SPH);
    // 眼：橙色虹膜，小、靠前上方
    g2Eye(f, 0.855, 0.20, 0.028, 0xe0843c, { pupil: 0.58 });
    return { root: f.root, body: f.body, tail: null, fins: [], mats: f.mats, len: L, H: H, W: W, bodyMat: f.bodyMat };
  }
  function buildLion(sp, sh) {
    // 狮子鱼（Pterois）：侧扁大头（高≈0.42L）、红棕与奶白相间 9 条竖带、12 根背鳍毒刺扇形带膜、14 根大扇形胸鳍、长腹鳍、圆尾、眼上触须、大而上翘的嘴
    const L = sp.len;
    const prof = { maxPos: 0.56, nosePow: 0.76, tailPow: 1.05, peduncle: 0.17 };
    const bands = [];
    for (let i = 0; i < 9; i++) {
      const sx = 0.095 + i * 0.098;
      const w = 0.022 + 0.008 * Math.sin(Math.PI * (i / 8) * 0.9 + 0.15);
      bands.push({ x: sx, w: w, c: C(0xf4e9d6), m: 0.94 });
    }
    const bandP = bandPattern(bands);
    const f = fishBase({
      L: L, hr: 0.42, wr: 0.105, scale: 'mid', repU: 1.2, repV: 2.6, bump: 0.35, rough: 0.46, metal: 0.04,
      clearcoat: 0.14, env: 0.72, amp: 0.055, freq: 2.6,
      back: 0x70231a, mid: 0xa63b27, belly: 0xe8c9a8, fin: 0xd8542f, finOp: 0.94,
      profile: prof, segN: 56, segR: 16,
      gillX: 0.80, gillDark: 0.8, lateral: false, mouth: false,
      pattern: (sx, ny) => {
        if (sx > 0.885 && ny < 0.07 && ny > -0.48) return { c: C(0x2c100c), m: 0.72 };
        const b = bandP(sx, ny);
        if (b) return b;
        if (ny > 0.42) return { c: C(0x5e1c14), m: 0.28 };
        return null;
      },
    }, sh);
    const H = f.H, W = f.W;
    const top = (sx) => (H / 2) * profR(sx, prof) * 1.13;
    const bot = (sx) => -(H / 2) * profR(sx, prof) * 0.9;
    const hw = (sx) => (W / 2) * profR(sx, prof);
    const spineMat = mkStd(f.mats, 0xf1e0c2, 0.5, 0.04);
    // 大而上翘的嘴：斜向暗色口裂 + 向前上突出的下颌 + 上唇
    {
      const mouthM = mkStd(f.mats, 0x2a0f0b, 0.6, 0);
      const lipM = mkStd(f.mats, 0xe3c7a5, 0.48, 0.03);
      const gape = new THREE.Mesh(EYE_G, mouthM);
      gape.scale.set(L * 0.032, H * 0.082, W * 0.34);
      gape.position.set(L * 0.476, -H * 0.085, 0); gape.rotation.z = 0.34;
      f.body.add(gape);
      const jaw = new THREE.Mesh(EYE_G, lipM);
      jaw.scale.set(L * 0.042, H * 0.030, W * 0.44);
      jaw.position.set(L * 0.462, -H * 0.170, 0); jaw.rotation.z = 0.26;
      f.body.add(jaw);
      const lip = new THREE.Mesh(EYE_G, lipM);
      lip.scale.set(L * 0.030, H * 0.020, W * 0.38);
      lip.position.set(L * 0.474, H * 0.005, 0); lip.rotation.z = 0.20;
      f.body.add(lip);
    }
    // 圆尾
    f.tail = new THREE.Mesh(FIN.round, f.finMat);
    f.tail.scale.set(L * 0.32, L * 0.35, 1);
    f.tail.position.set(-L * 0.475, 0, 0);
    f.body.add(f.tail);
    // 背鳍：12 根长毒刺呈扇形（中段最长）+ 刺间鳍膜
    {
      const n = 12, base = [], tipM = [], items = [];
      for (let i = 0; i < n; i++) {
        const t = i / (n - 1);
        const sx = 0.71 - t * 0.50;
        const x = (sx - 0.5) * L, y = top(sx) * 0.96;
        const a = -0.06 - t * 1.08;
        const len = H * (0.62 + 0.40 * Math.sin(Math.PI * Math.pow(t, 0.8)));
        const dx = Math.sin(a), dy = Math.cos(a);
        base.push([x, y]);
        tipM.push([x + dx * len * 0.86, y + dy * len * 0.86]);
        const e = axisEuler(dx, dy, 0);
        items.push({ p: [x + dx * len * 0.5, y + dy * len * 0.5, (i % 2 ? 1 : -1) * 0.005 * L], r: e, s: [L * 0.010, len, L * 0.010] });
      }
      f.body.add(new THREE.Mesh(finFanGeo(base, tipM), f.finMat));
      f.body.add(instanced(CONE_G, spineMat, items));
    }
    // 臀鳍：小扇形 + 几根刺
    {
      const n = 5, base = [], tip = [], items = [];
      for (let i = 0; i < n; i++) {
        const t = i / (n - 1);
        const sx = 0.26 - t * 0.16;
        const x = (sx - 0.5) * L, y = bot(sx) * 0.96;
        const a = -Math.PI * 0.60 + t * 0.5;
        const len = L * (0.20 - 0.05 * t);
        const dx = Math.cos(a), dy = Math.sin(a);
        base.push([x, y]); tip.push([x + dx * len, y + dy * len]);
        if (i < 4) {
          const l2 = len * 1.10;
          items.push({ p: [x + dx * l2 * 0.5, y + dy * l2 * 0.5, -0.004 * L], r: axisEuler(dx, dy, 0), s: [L * 0.008, l2, L * 0.008] });
        }
      }
      f.body.add(new THREE.Mesh(finFanGeo(base, tip), f.finMat));
      f.body.add(instanced(CONE_G, spineMat, items));
    }
    // 大扇形胸鳍：每侧 14 根长鳍条 + 鳍膜（整体成组随体侧转向）
    [-1, 1].forEach(s => {
      const n = 14, x0 = L * 0.245, y0 = -H * 0.04, z0 = s * hw(0.745) * 0.80;
      const base = [], tip = [], items = [];
      const grp = new THREE.Group();
      grp.position.set(x0, y0, z0); grp.rotation.y = s * 0.38;
      for (let i = 0; i < n; i++) {
        const t = i / (n - 1);
        const phi = (106 + t * 140) * Math.PI / 180;
        const l = L * (0.27 + 0.33 * Math.pow(Math.sin(Math.PI * t), 0.65));
        const bx = Math.cos(phi) * L * 0.035, by = (t - 0.5) * L * 0.13;
        base.push([bx, by]);
        tip.push([bx + Math.cos(phi) * l, by + Math.sin(phi) * l]);
        const lr = l * 1.06;
        items.push({ p: [bx + Math.cos(phi) * lr * 0.5, by + Math.sin(phi) * lr * 0.5, 0], r: axisEuler(Math.cos(phi), Math.sin(phi), 0), s: [L * 0.0036, lr, L * 0.0036] });
      }
      grp.add(new THREE.Mesh(finFanGeo(base, tip), f.finMat));
      grp.add(instanced(CONE_G, spineMat, items));
      f.body.add(grp); f.fins.push(grp);
    });
    // 长腹鳍（后掠）
    [-1, 1].forEach(s => {
      const n = 5, x0 = L * 0.13, y0 = -H * 0.42, z0 = s * hw(0.63) * 0.55;
      const base = [], tip = [];
      for (let i = 0; i < n; i++) {
        const t = i / (n - 1);
        const a = -2.02 + t * 0.52;
        const l = L * (0.33 - 0.06 * Math.abs(t - 0.5));
        const bx = (t - 0.5) * L * 0.05, by = (t - 0.5) * L * 0.025;
        base.push([bx, by]);
        tip.push([bx + Math.cos(a) * l, by + Math.sin(a) * l]);
      }
      const m = new THREE.Mesh(finFanGeo(base, tip), f.finMat);
      m.position.set(x0, y0, z0); m.rotation.y = s * 0.30;
      f.body.add(m);
    });
    // 眼上方触须状突起（每侧一根）
    {
      const tentM = mkStd(f.mats, 0xf0dfc6, 0.55, 0.02);
      const items = [];
      [-1, 1].forEach(s => {
        const zc = s * hw(0.80) * 0.70;
        const len = L * 0.10;
        const n = [0.22, 0.94, s * 0.26];
        items.push({ p: [L * 0.305 + n[0] * len * 0.4, H * 0.25 + n[1] * len * 0.5, zc + n[2] * len * 0.4], r: axisEuler(n[0], n[1], n[2]), s: [L * 0.009, len, L * 0.009] });
      });
      f.body.add(instanced(CONE_G, tentM, items));
    }
    addEye(f, L * 0.30, H * 0.17, hw(0.80) * 0.84, L * 0.036, 0xd39a3c, { depth: 0.48, pupil: 0.5, shine: 0.14 });
    return f;
  }
  function buildTrigger(sp, sh) {
    // 小丑炮弹（Balistoides conspicillum）：侧扁卵圆而高（高≈0.58L）、黑褐底、下半部大白圆斑（软边）、背部黄底黑网纹、背鳍前一根粗硬棘、厚唇齿外露、尾圆
    const L = sp.len, H = L * 0.58, W = L * 0.19;
    const prof = { maxPos: 0.54, nosePow: 0.60, tailPow: 0.78, peduncle: 0.155 };
    const f = fishBase({
      L: L, hr: 0.58, wr: 0.19, profile: prof, segN: 46, segR: 14, phase: Math.random() * 6.28, freq: 5.8, amp: 0.058,
      scale: 'mid', repU: 1.0, repV: 1.0, bump: 0.35, rough: 0.42, metal: 0.05, clearcoat: 0.10, env: 0.72,
      back: 0xffffff, mid: 0xffffff, belly: 0xffffff, gill: false, mouth: false, lateral: false, fin: 0x1e1813, finOp: 0.93,
    }, sh);
    f.prof = prof;
    const topY = (sx) => H * 0.5 * 1.13 * profR(sx, prof);
    const asp = 2 * H / L;
    // 体表实地纵向坐标（L 单位）：让圆斑在鱼身上是圆的
    const spots = [
      [0.64, -0.185, 0.055], [0.50, -0.200, 0.050], [0.35, -0.155, 0.048],
      [0.80, -0.135, 0.043], [0.25, -0.100, 0.040], [0.885, -0.075, 0.030],
    ];
    const tex = g2Paint('trigger', 512, 256, (sx, ny) => {
      const yp = ny * (H / L) * 0.5 * (ny >= 0 ? 1.13 : 0.9);   // 以体长 L 为单位的实地纵向坐标
      // 黑褐底（背深、腹略暖棕）
      let c = g2Ramp([[-1.0, [44, 35, 27]], [-0.3, [30, 24, 19]], [0.1, [24, 19, 15]], [1.0, [15, 12, 10]]], ny);
      const nz = noise2(sx * 18 + 2.1, ny * 16 + 4.2);
      c = g1Lerp3(c, [58, 46, 34], 0.22 * (nz - 0.5));
      // 背部黄色网纹区（黑网黄底），边界随体表起伏
      const wav = 0.016 * Math.sin(sx * 17 + 0.4);
      const mY = sstep(-0.005 + wav, 0.060 + wav, yp) * (1 - sstep(0.245 - wav, 0.300 - wav, yp)) * sstep(0.14, 0.21, sx) * (1 - sstep(0.80, 0.86, sx));
      if (mY > 0.01) {
        const cell = g2Cells(sx, yp, 21);
        const web = 1 - sstep(0.0022, 0.0055, cell);
        let yel = g1Lerp3([226, 168, 32], [244, 202, 66], noise2(sx * 11 + 0.7, ny * 9 + 1.3));
        yel = g1Lerp3(yel, [26, 19, 13], web * 0.95);
        c = g1Lerp3(c, yel, Math.min(1, mY * 1.25));
      }
      // 下半部大白圆斑（边缘软）
      for (let i = 0; i < spots.length; i++) {
        const s = spots[i], d = Math.hypot(sx - s[0], yp - s[1]) / s[2];
        if (d < 1.05) c = g1Lerp3(c, [246, 240, 226], (1 - sstep(0.70, 1.02, d)) * 0.96);
      }
      // 尾柄白带
      const wb = sstep(0.085, 0.098, sx) * (1 - sstep(0.128, 0.142, sx));
      if (wb > 0.01) c = g1Lerp3(c, [242, 234, 214], wb * 0.95);
      // 吻端/唇周淡黄（环绕口部）
      const sn = Math.max(
        sstep(0.86, 0.94, sx) * (1 - sstep(0.045, 0.095, Math.abs(yp + 0.028))),
        (1 - sstep(0.055, 0.095, Math.hypot((sx - 0.955) * 0.8, yp + 0.028))) * 0.85
      );
      if (sn > 0.01) c = g1Lerp3(c, [234, 206, 112], Math.min(0.9, sn * 0.85));
      return c;
    }, (ctx, Wc, Hc) => {
      // 眼周淡黄环（眼心 sx 0.80, ny 0.36）
      const ex = 0.80 * Wc, ey = (0.5 - 0.36 * 0.5) * Hc;
      ctx.save(); ctx.strokeStyle = 'rgba(236,210,132,0.85)'; ctx.lineWidth = 4;
      ctx.beginPath(); ctx.ellipse(ex, ey, 0.046 * Wc, 0.046 * Wc * 0.72, 0, 0, Math.PI * 2); ctx.stroke();
      ctx.strokeStyle = 'rgba(14,10,8,0.8)'; ctx.lineWidth = 2;
      ctx.beginPath(); ctx.ellipse(ex, ey, 0.037 * Wc, 0.037 * Wc * 0.72, 0, 0, Math.PI * 2); ctx.stroke();
      ctx.restore();
      // 鳃盖后缘弧线（淡）
      ctx.save(); ctx.strokeStyle = 'rgba(8,6,5,0.7)'; ctx.lineWidth = 2.6;
      ctx.beginPath(); ctx.moveTo(0.70 * Wc, (0.5 - 0.55 * 0.5) * Hc);
      ctx.quadraticCurveTo(0.665 * Wc, 0.5 * Hc, 0.705 * Wc, (0.5 + 0.5 * 0.5) * Hc); ctx.stroke();
      ctx.restore();
      // 小鳞片弧线（细、淡）
      g2ScaleArcs(ctx, Wc, Hc, 44, 17, 'rgba(0,0,0,0.30)', 0.30, 1.0, asp);
      // 口裂暗线
      ctx.save(); ctx.strokeStyle = 'rgba(12,8,6,0.85)'; ctx.lineWidth = 3;
      ctx.beginPath(); ctx.moveTo(0.975 * Wc, (0.5 + 0.02 * 0.5) * Hc); ctx.quadraticCurveTo(0.94 * Wc, (0.5 + 0.09 * 0.5) * Hc, 0.915 * Wc, (0.5 + 0.16 * 0.5) * Hc); ctx.stroke();
      ctx.restore();
    });
    g2Skin(f, tex, 1.0, 1.0);

    // 鳍：软背/臀/尾为黑褐底 + 黄白边；胸鳍淡金半透明
    const finM = g2FinM(f, sh, 'trigger_main', (u, v) => {
      const b = g1Lerp3([42, 33, 22], [88, 66, 36], Math.min(1, v / 0.7));
      if (v < 0.72) return b;
      if (v < 0.87) return g1Lerp3(b, [232, 190, 70], (v - 0.72) / 0.15);
      return g1Lerp3([232, 190, 70], [246, 232, 184], (v - 0.87) / 0.13);
    }, 0.92, 16);
    const pectM = g2FinM(f, sh, 'trigger_pect', (u, v) => g1Lerp3([72, 58, 36], [196, 162, 78], v), 0.68, 12);

    // 背鳍前一根粗硬棘（略后倾），基部有皮鞘
    const mSpine = g2Mat(f, 0x241c15, 0.48, 0.05);
    const spLen = L * 0.19, spRot = 0.30, sxSp = 0.25;
    g2Spine(f, mSpine, (sxSp - 0.5) * L - 0.5 * spLen * Math.sin(spRot), topY(sxSp) + 0.5 * spLen * Math.cos(spRot) - 0.012 * L, spLen, L * 0.024, spRot);
    g2Blob(f, g2Mat(f, 0x1c1611, 0.5, 0.04), (sxSp - 0.5) * L, topY(sxSp) - 0.006 * L, 0, L * 0.040, L * 0.022, L * 0.028, G2_SPH);
    // 软背鳍 / 臀鳍：靠后的长基底，圆软条
    f.body.add(g2RibbonFin(f, prof, 0.32, 0.055, (t) => 0.098 + 0.038 * Math.sin(Math.PI * Math.pow(t, 0.85)), 1, finM, 20));
    f.body.add(g2RibbonFin(f, prof, 0.32, 0.055, (t) => 0.095 + 0.036 * Math.sin(Math.PI * Math.pow(t, 0.85)), -1, finM, 20));
    // 尾：圆尾
    g2Tail(f, FIN.round, 0.34, 0.40, finM, 0.470);
    // 胸鳍 / 腹鳍
    g2Pect(f, prof, G1_FAN_ROUND, pectM, 0.67, 0.0, 0.21, 0.46);
    g2Pelvic(f, prof, finM, 0.58, 0.14, 1.05, 0.22);

    // 厚唇 + 外露齿：上下两片淡黄唇，中间露 2 上 + 2 下 白色小齿
    const mLipU = g2Mat(f, 0xe8d39c, 0.46, 0.04);
    const mLipL = g2Mat(f, 0xe0ca90, 0.46, 0.04);
    const mDark = g2Mat(f, 0x2a1710, 0.55, 0.0);
    const mTooth = g2Mat(f, 0xf6f2e4, 0.30, 0.02);
    g2Blob(f, mLipU, L * 0.470, -L * 0.014, 0, L * 0.031, L * 0.020, L * 0.044, G2_SPH);
    g2Blob(f, mLipL, L * 0.466, -L * 0.052, 0, L * 0.034, L * 0.021, L * 0.046, G2_SPH);
    g2Blob(f, mDark, L * 0.478, -L * 0.032, 0, L * 0.026, L * 0.012, L * 0.034, G2_SPH);
    for (const z of [-1, 1]) {
      g2Spine(f, mTooth, L * 0.500, -L * 0.022, L * 0.024, L * 0.007, Math.PI, z * L * 0.013);
      g2Spine(f, mTooth, L * 0.498, -L * 0.042, L * 0.020, L * 0.0065, 0, z * L * 0.011);
    }
    // 眼：小、靠上；琥珀橙虹膜
    g2Eye(f, 0.80, 0.36, 0.032, 0xe0a02c, { pupil: 0.56 });
    return { root: f.root, body: f.body, tail: null, fins: [], mats: f.mats, len: L, H: H, W: W, bodyMat: f.bodyMat };
  }
  let _eyeTex = null;
  function fishEyeTexture() {
    if (_eyeTex) return _eyeTex;
    const S = 128, c = document.createElement('canvas'); c.width = c.height = S;
    const x = c.getContext('2d');
    x.fillStyle = '#0d161b'; x.beginPath(); x.arc(64, 64, 64, 0, 6.2832); x.fill();                  // 眼眶暗环
    const g = x.createRadialGradient(60, 56, 8, 64, 64, 52);
    g.addColorStop(0, '#d5dfe1'); g.addColorStop(0.5, '#a4b6bc'); g.addColorStop(1, '#5d7078');
    x.fillStyle = g; x.beginPath(); x.arc(64, 64, 52, 0, 6.2832); x.fill();                           // 银灰虹膜
    x.fillStyle = '#06090c'; x.beginPath(); x.arc(64, 64, 31, 0, 6.2832); x.fill();                   // 黑瞳
    x.fillStyle = 'rgba(236,249,255,0.8)'; x.beginPath(); x.arc(50, 45, 9, 0, 6.2832); x.fill();      // 高光
    _eyeTex = new THREE.CanvasTexture(c);
    SHARED_TEX.add(_eyeTex);
    if ('colorSpace' in _eyeTex) _eyeTex.colorSpace = THREE.SRGBColorSpace;
    return _eyeTex;
  }

  function buildSunfish(sp, sh) {
    const L = sp.len, H = L * 1.00, W = L * 0.17;
    const root = new THREE.Group(), body = new THREE.Group(); root.add(body);
    const mats = [];
    const mk = (m) => { m.userData.baseHex = 0; m.userData.baseEm = 0; mats.push(m); return m; };

    // ---- 体色：背灰蓝 / 体侧银灰 / 腹银白 + 浅色云纹 + 斑驳浅斑/白点 + 背部暗斑 ----
    const cBack = C(0x4d6472), cMid = C(0x9dacb4), cBelly = C(0xf4f7f8), cPale = C(0xd2dfe4), cPale2 = C(0xeaf2f4), cDark = C(0x384a56);
    const tmpC = new THREE.Color();
    const colorAt = (s, ny) => {
      tmpC.copy(cBelly);
      tmpC.lerp(cMid, sstep(-0.62, -0.06, ny));
      tmpC.lerp(cBack, sstep(0.02, 0.60, ny));
      let a = sstep(0.50, 0.74, noise2(s * 5.4 + 3.7, ny * 4.6 + 2.1)) * sstep(-0.45, -0.02, ny);
      if (a > 0) tmpC.lerp(cPale, a * 0.58);
      let b = sstep(0.56, 0.72, noise2(s * 13.6 + 7.3, ny * 12.2 + 5.4)) * sstep(-0.34, 0.06, ny);
      if (b > 0) tmpC.lerp(cPale2, b * 0.70);
      let c = sstep(0.64, 0.80, noise2(s * 40.0 + 1.7, ny * 38.0 + 8.1)) * sstep(-0.55, -0.2, ny);
      if (c > 0) tmpC.lerp(cPale2, c * 0.40);
      let d = sstep(0.54, 0.74, noise2(s * 8.2 + 21.0, ny * 7.2 + 13.0)) * sstep(0.12, 0.55, ny);
      if (d > 0) tmpC.lerp(cDark, d * 0.40);
      return tmpC;
    };

    // ---- 躯干：高侧扁近圆盘（超椭圆截面旋转面，上下缘浑圆、两侧近平；后端平截 + 微凸盖，前端钝圆）----
    const hMax = H * 0.5, wMax = W * 0.5, xRear = -0.43 * L, xNose = 0.5 * L, sm = 0.46, qBack = 0.42;
    const halfH = (s) => { const q = s > sm ? (s - sm) / (1 - sm) : (sm - s) / (sm + qBack); return hMax * Math.pow(Math.max(0, 1 - q * q), 0.42); };
    const halfW = (s) => wMax * Math.pow(Math.max(0, halfH(s) / hMax), 0.5);
    const sxOfX = (x) => Math.max(0.0005, Math.min(0.9995, (x - xRear) / (xNose - xRear)));
    const surfZ = (x, y) => {   // 体表在 (x,y) 处的半宽（用于贴眼/胸鳍/鳃孔，避免浮在体外）
      const s = sxOfX(x), h = halfH(s), w = halfW(s);
      const t = Math.min(1, Math.abs(y) / Math.max(1e-6, h));
      const cc = Math.pow(t, 1 / 0.82), ss = Math.sqrt(Math.max(0, 1 - cc * cc));
      return w * Math.pow(ss, 0.82);
    };
    const topAt = (x) => halfH(sxOfX(x));
    const NS = 34, NT = 26, P = [], CL = [], UV = [], IX = [];
    for (let i = 0; i <= NS; i++) {
      const s = i / NS, x = xRear + (xNose - xRear) * s, h = halfH(s), w = halfW(s);
      for (let j = 0; j <= NT; j++) {
        const th = (j / NT) * Math.PI * 2, ct = Math.cos(th), st = Math.sin(th);
        const y = h * Math.sign(ct) * Math.pow(Math.abs(ct), 0.82);
        const z = w * Math.sign(st) * Math.pow(Math.abs(st), 0.82);
        P.push(x, y, z);
        const col = colorAt(s, Math.max(-1, Math.min(1, y / hMax)));
        CL.push(col.r, col.g, col.b);
        UV.push((j / NT) * 2, s * 1.7);
      }
    }
    const capI = P.length / 3;
    { const col = colorAt(0.02, 0.0); P.push(xRear - 0.03 * L, 0, 0); CL.push(col.r, col.g, col.b); UV.push(0.5, 0.02); }
    for (let i = 0; i < NS; i++) for (let j = 0; j < NT; j++) {
      const a = i * (NT + 1) + j, b = a + 1, c = a + NT + 1, d = c + 1;
      IX.push(a, b, c, b, d, c);
    }
    for (let j = 0; j < NT; j++) IX.push(capI, j + 1, j);
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(P, 3));
    geo.setAttribute('color', new THREE.Float32BufferAttribute(CL, 3));
    geo.setAttribute('uv', new THREE.Float32BufferAttribute(UV, 2));
    geo.setIndex(IX);
    geo.computeVertexNormals();
    { // 法线朝外校验（不对就整体翻面）
      const n = geo.attributes.normal, pp = geo.attributes.position;
      let sc = 0;
      for (let i = 0; i < pp.count; i += 9) sc += n.getY(i) * pp.getY(i) + n.getZ(i) * pp.getZ(i);
      if (sc < 0) {
        const ix = geo.index;
        for (let i = 0; i < ix.count; i += 3) { const a = ix.getX(i), c = ix.getX(i + 2); ix.setX(i, c); ix.setX(i + 2, a); }
        ix.needsUpdate = true; geo.computeVertexNormals();
      }
      for (let j = 0; j <= NT; j++) n.setXYZ(NS * (NT + 1) + j, 1, 0, 0);      // 吻端极点
    }

    const sc = SCALES.fine;
    const map = sc.map.clone(); map.needsUpdate = true;
    const nmap = sc.normalMap.clone(); nmap.needsUpdate = true;
    const bodyMat = new THREE.MeshPhysicalMaterial({
      vertexColors: true, map, normalMap: nmap, normalScale: new THREE.Vector2(0.34, 0.34),
      roughness: 0.82, metalness: 0.02, clearcoat: 0.04, clearcoatRoughness: 0.92, envMapIntensity: 0.5,
      emissive: 0x000000, emissiveIntensity: 0, sheen: 0.16, sheenRoughness: 0.85, sheenColor: new THREE.Color(0xe2ebee),
    });
    bodyMat.userData.baseHex = 0; bodyMat.userData.baseEm = 0; mats.push(bodyMat);
    swimify(bodyMat, sh, Math.random() * 6.28, 1.45, 0.026, L);
    body.add(new THREE.Mesh(geo, bodyMat));

    // ---- 鳍：背鳍 / 臀鳍（对称极高三角，沿体后部轮廓向上竖起）、舵鳍 clavus（后缘波浪）、小圆胸鳍 ----
    const finMat = mk(new THREE.MeshPhysicalMaterial({
      color: 0x9dabb3, map: FIN_TEX, side: THREE.DoubleSide, transparent: true, opacity: 0.94, roughness: 0.68, metalness: 0.0,
      clearcoat: 0.0, envMapIntensity: 0.4, depthWrite: true, emissive: 0x000000, emissiveIntensity: 0,
    }));
    // 三角鳍轮廓：鳍根贴体轮廓（前 → 后），鳍尖沿外缘（前 → 后）；鳍根在体后部（x 0.02L → -0.43L）
    const finXs = [0.02, -0.06, -0.14, -0.22, -0.30, -0.37, -0.43];
    const finTip = [[-0.020, 0.545], [-0.085, 0.605], [-0.160, 0.660], [-0.230, 0.690], [-0.300, 0.700], [-0.365, 0.688], [-0.420, 0.650]];
    const mkTriFin = (sgn) => {
      const px0 = -L * 0.205, py0 = sgn * L * 0.470;
      const basePts = finXs.map(x => [L * x - px0, sgn * (topAt(L * x) - L * 0.012) - py0]);
      const tipPts = finTip.map(p => [L * p[0] - px0, sgn * L * p[1] * (sgn > 0 ? 1 : 0.985) - py0]);
      const m = new THREE.Mesh(finFanGeo(basePts, tipPts), finMat);
      m.position.set(px0, py0, 0);
      body.add(m);
      return m;
    };
    const dorsal = mkTriFin(1), anal = mkTriFin(-1);
    // 舵鳍：贴在后端截面上，后缘 7 个波浪瓣（UV 沿 -x → 鳍条从根到波浪缘）
    const cpts = [[0, 0.435]];
    const CN = 34;
    for (let k = 0; k <= CN; k++) {
      const t = 0.955 - 1.91 * (k / CN), bulge = Math.pow(Math.max(0, 1 - t * t), 0.55);
      const lobe = Math.pow(Math.abs(Math.sin(t * Math.PI * 3.5)), 0.6);
      cpts.push([-(0.03 + 0.1 * bulge + 0.032 * lobe * (0.35 + 0.65 * bulge)), t * 0.435]);
    }
    cpts.push([0, -0.435]);
    const clav = new THREE.Mesh(shapeG(cpts, 'x'), finMat);
    clav.scale.set(L, L, 1); clav.position.set(-0.42 * L, 0, 0);
    body.add(clav);
    // 胸鳍：小而圆，位于体侧中部略偏下（贴在体表）
    const pectGeo = shapeG([[0, 0.05], [-0.055, 0.062], [-0.125, 0.048], [-0.17, 0.0], [-0.14, -0.042], [-0.06, -0.06], [0, -0.047]], 'x');
    const fins = [dorsal, anal];
    [-1, 1].forEach(sd => {
      const pf = new THREE.Mesh(pectGeo, finMat);
      pf.scale.set(L, L, 1);
      pf.position.set(0.10 * L, -0.06 * L, sd * (surfZ(0.10 * L, -0.06 * L) - L * 0.006));
      pf.rotation.y = sd * 0.95; pf.rotation.x = sd * 0.20;
      body.add(pf); fins.push(pf);
    });

    // ---- 眼：小圆、居中偏前（贴在体表）；低面数眼球 + 贴图虹膜盘（低光泽）----
    const eyeGeo = new THREE.CircleGeometry(1, 16);
    const mEyeBall = mk(new THREE.MeshStandardMaterial({ color: 0x12202a, roughness: 0.34, metalness: 0.05, envMapIntensity: 1.0 }));
    const eyeTex = fishEyeTexture().clone(); eyeTex.needsUpdate = true;
    const mEye = mk(new THREE.MeshBasicMaterial({ map: eyeTex }));
    const eyeR = L * 0.026, eyeX = 0.355 * L, eyeY = 0.045 * L, eyeZ = surfZ(eyeX, eyeY) - eyeR * 0.30;
    [-1, 1].forEach(sd => {
      const eb = new THREE.Mesh(AUX.sphLo, mEyeBall);
      eb.scale.set(eyeR * 0.95, eyeR, eyeR * 0.62);
      eb.position.set(eyeX, eyeY, sd * eyeZ);
      body.add(eb);
      const ed = new THREE.Mesh(eyeGeo, mEye);
      ed.scale.setScalar(eyeR * 0.86);
      ed.position.set(eyeX, eyeY, sd * (eyeZ + eyeR * 0.60));
      if (sd < 0) ed.rotation.y = Math.PI;
      body.add(ed);
    });

    // ---- 喙状小嘴（上下颌融合）+ 钝吻 ----
    const mBeak = mk(new THREE.MeshStandardMaterial({ color: 0xb2bfc4, roughness: 0.78, metalness: 0.02 }));
    const mSlot = mk(new THREE.MeshStandardMaterial({ color: 0x27323a, roughness: 0.85, metalness: 0.0 }));
    const snout = new THREE.Mesh(AUX.sphLo, mBeak);
    snout.scale.set(0.040 * L, 0.060 * L, 0.062 * L); snout.position.set(0.462 * L, -0.055 * L, 0);
    body.add(snout);
    const lipU = new THREE.Mesh(AUX.sphLo, mBeak);
    lipU.scale.set(0.024 * L, 0.026 * L, 0.048 * L); lipU.position.set(0.482 * L, -0.030 * L, 0);
    body.add(lipU);
    const lipL = new THREE.Mesh(AUX.sphLo, mBeak);
    lipL.scale.set(0.022 * L, 0.024 * L, 0.044 * L); lipL.position.set(0.479 * L, -0.082 * L, 0);
    body.add(lipL);
    const slot = new THREE.Mesh(AUX.sphLo, mSlot);
    slot.scale.set(0.020 * L, 0.012 * L, 0.042 * L); slot.position.set(0.492 * L, -0.056 * L, 0);
    body.add(slot);
    // 鳃孔（胸鳍基部前的小暗孔，贴体表）
    const gillM = mk(new THREE.MeshStandardMaterial({ color: 0x2c3c46, roughness: 0.9, metalness: 0.0 }));
    [-1, 1].forEach(sd => {
      const gx = 0.168 * L, gy = -0.035 * L;
      const gl = new THREE.Mesh(AUX.sphLo, gillM);
      gl.scale.set(0.020 * L, 0.034 * L, 0.008 * L);
      gl.position.set(gx, gy, sd * (surfZ(gx, gy) - L * 0.004));
      body.add(gl);
    });

    return { root, body, tail: null, fins, mats, len: L, H, W, bodyMat };
  }
  function buildEel(sp, sh) {
    // 海鳗：加粗（体高≈0.105L）、身体 S 形弯曲（沿体长正弦 y 偏移、尾段更弯——弯在几何里，swimify 照常叠加）、
    // 头明显更大（头长 0.16L）且口裂大、露尖牙、下颌前突；背/臀鳍高鳍裙（≈0.05L）连续连到尾；皮肤深色不规则云斑；无胸鳍无腹鳍
    const L = sp.len;
    const A0 = 0.055, PH = -2 * Math.PI * 0.15;
    const wav = (s) => A0 * (0.22 + 0.78 * Math.pow(1 - s, 1.15)) * Math.sin(2 * Math.PI * 1.15 * s + PH);
    const BT = [[0, 0.026], [0.04, 0.040], [0.10, 0.050], [0.20, 0.053], [0.32, 0.053], [0.45, 0.052], [0.58, 0.052], [0.70, 0.052], [0.78, 0.055], [0.84, 0.064], [0.88, 0.074], [0.92, 0.076], [0.955, 0.062], [0.985, 0.044], [1, 0.034]];
    const BB = [[0, -0.026], [0.04, -0.040], [0.10, -0.050], [0.20, -0.053], [0.32, -0.053], [0.45, -0.052], [0.58, -0.052], [0.70, -0.053], [0.78, -0.056], [0.84, -0.064], [0.88, -0.074], [0.92, -0.079], [0.955, -0.064], [0.985, -0.030], [1, -0.022]];
    const BH = [[0, 0.012], [0.04, 0.022], [0.10, 0.030], [0.20, 0.034], [0.32, 0.035], [0.45, 0.034], [0.58, 0.034], [0.70, 0.034], [0.78, 0.037], [0.84, 0.045], [0.88, 0.053], [0.92, 0.056], [0.955, 0.046], [0.985, 0.030], [1, 0.024]];
    const bt = RG4.curve(BT, 1), bb = RG4.curve(BB, 1), bh = RG4.curve(BH, 1);
    const TOP = [], BOT = [], HW = [];
    for (let i = 0; i <= 56; i++) { const s = i / 56, w = wav(s); TOP.push([s, bt(s) + w]); BOT.push([s, bb(s) + w]); HW.push([s, Math.max(0.002, bh(s))]); }
    const nyU = (s) => Math.max(-0.95, Math.min(0.95, -0.05 + (s - 0.84) / 0.15 * 0.44));
    const nyL = (s) => Math.max(-0.96, nyU(s) - 0.58);
    const EYE = { s: 0.895, ny: 0.28, r: 0.013 };
    return RG4.make({
      key: 'c4eel', L, top: TOP, bot: BOT, hw: HW, hr: 0.155, wr: 0.112, phase: Math.random() * 6.28, freq: 2.3, amp: 0.046,
      scale: 'fine', ns: [120, 18], bump: 0.40, rough: 0.42, metal: 0.05, env: 0.62, nx: 96, nr: 18,
      fin: 0x77714a, finColors: { main: 0x77714a, alt: 0x6a6540 },
      paint(P) {
        const c = P.c, W = P.W, Hh = P.H;
        let seed = 4711; const rnd = () => { seed = (seed * 1664525 + 1013904223) >>> 0; return seed / 4294967296; };
        const blob = (s, ny, r, rgb, a) => {
          const gx = P.X(s), gy = P.Y(ny), rx = Math.max(1, r * W), ry = Math.max(1, r * Hh * 0.5 / P.k);
          const g = c.createRadialGradient(gx, gy, 0, gx, gy, rx);
          g.addColorStop(0, 'rgba(' + rgb + ',' + a.toFixed(3) + ')');
          g.addColorStop(0.6, 'rgba(' + rgb + ',' + (a * 0.68).toFixed(3) + ')');
          g.addColorStop(1, 'rgba(' + rgb + ',0)');
          c.save(); c.translate(gx, gy); c.scale(1, ry / rx); c.translate(-gx, -gy);
          c.fillStyle = g; c.fillRect(gx - rx, gy - rx, rx * 2, rx * 2); c.restore();
        };
        P.grad([[1, '#3c3626'], [0.70, '#4e4832'], [0.42, '#665d3f'], [0.16, '#847a53'], [-0.05, '#a0956a'], [-0.30, '#bfb384'], [-0.62, '#d6cb9a'], [-1, '#c4b988']]);
        // 深色不规则云斑（多层、错落）
        for (let i = 0; i < 64; i++) {
          const s = 0.02 + rnd() * 0.94, ny = -0.55 + rnd() * 1.50;
          blob(s, ny, 0.010 + rnd() * 0.026, ['26,22,13', '34,29,16', '46,40,22'][Math.floor(rnd() * 3)], 0.30 + rnd() * 0.34);
        }
        // 浅黄/橄榄浅斑
        for (let i = 0; i < 34; i++) {
          const s = 0.02 + rnd() * 0.94, ny = -0.45 + rnd() * 1.30;
          blob(s, ny, 0.008 + rnd() * 0.020, ['170,158,112', '140,130,88'][Math.floor(rnd() * 2)], 0.25 + rnd() * 0.28);
        }
        // 细碎暗点
        for (let i = 0; i < 260; i++) { const s = 0.01 + rnd() * 0.97, ny = -0.80 + rnd() * 1.70; P.ell(s, ny, 0.0015 + rnd() * 0.003, 'rgb(24,20,12)', 0.30 + rnd() * 0.35); }
        // 背脊略深
        P.band(0.01, 0.83, 1.0, 0.50, '22,18,11', 0.40, false);
        // 鳃孔 / 眼窝
        P.line([[0.815, 0.42], [0.807, 0.14], [0.812, -0.16]], 'rgba(14,10,6,0.70)', 0.006);
        P.ell(EYE.s, EYE.ny, 0.032, 'rgb(28,23,13)', 0.65);
        // 口裂（大）：暗色楔形口腔
        c.save(); c.fillStyle = 'rgba(16,11,7,0.94)'; c.beginPath();
        c.moveTo(P.X(0.845), P.Y(nyU(0.845)));
        for (let i = 0; i <= 30; i++) { const s = 0.845 + (0.995 - 0.845) * i / 30; c.lineTo(P.X(s), P.Y(nyU(s))); }
        for (let i = 30; i >= 0; i--) { const s = 0.845 + (0.995 - 0.845) * i / 30; c.lineTo(P.X(s), P.Y(nyL(s))); }
        c.closePath(); c.fill(); c.restore();
        // 下颌前突：口裂以下略浅 + 口缘线
        c.save(); c.fillStyle = 'rgba(146,134,96,0.40)'; c.beginPath(); c.moveTo(P.X(0.80), P.Y(nyL(0.80)));
        for (let i = 0; i <= 30; i++) { const s = 0.80 + (0.995 - 0.80) * i / 30; c.lineTo(P.X(s), P.Y(nyL(s))); }
        c.lineTo(W, P.Y(-1)); c.lineTo(P.X(0.80), P.Y(-1)); c.closePath(); c.fill(); c.restore();
        {
          const upLine = [], loLine = [];
          for (let i = 0; i <= 24; i++) { const s = 0.845 + (0.995 - 0.845) * i / 24; upLine.push([s, nyU(s)]); loLine.push([s, nyL(s)]); }
          P.line(upLine, 'rgba(26,19,12,0.85)', 0.005);
          P.line(loLine, 'rgba(18,13,8,0.75)', 0.004);
          P.line(loLine.map(p => [p[0], p[1] - 0.07]), 'rgba(200,186,140,0.35)', 0.004);
        }
        // 喉内暗色 + 吻端面压暗（端盖取 ny≈0.5 处颜色）
        blob(0.93, nyL(0.93) + 0.14, 0.03, '70,40,28', 0.40);
        P.ell(0.996, 0.45, 0.06, 'rgb(15,10,7)', 0.92);
      },
      eye: { s: EYE.s, ny: EYE.ny, r: EYE.r, depth: 0.62, zf: 0.88, iris: '#c4ac66', pupil: '#05070a', rim: '#332b1c' },
      strip: [
        // 高背鳍鳍裙：头后（s≈0.78）一直连到尾尖，体高≈0.05L 连续
        { s0: 0.015, s1: 0.78, lf: 0.35, n: 44, m: 'main', h: [[0.015, 0.020], [0.05, 0.034], [0.10, 0.044], [0.20, 0.050], [0.35, 0.053], [0.50, 0.051], [0.62, 0.048], [0.70, 0.040], [0.76, 0.022], [0.78, 0]] },
        // 臀鳍鳍裙：连到尾
        { s0: 0.025, s1: 0.66, lf: 0.35, n: 40, m: 'main', base: 'bot', h: [[0.025, 0.016], [0.06, 0.028], [0.12, 0.036], [0.25, 0.042], [0.42, 0.043], [0.55, 0.038], [0.62, 0.024], [0.66, 0]] },
      ],
      extra(c2) {
        const L2 = c2.L;
        // 下颌前突（前下的大下颌，向前伸出吻端）
        const jawM = c2.mkStd(0x8d8257, { roughness: 0.44, metalness: 0.05, envMapIntensity: 0.7 });
        const jaw = new THREE.Mesh(U.sph, jawM);
        jaw.scale.set(L2 * 0.049, L2 * 0.020, L2 * 0.032); jaw.position.set(L2 * 0.478, -L2 * 0.030, 0); jaw.rotation.z = 0.06; c2.body.add(jaw);
        // 尖牙（instanced；上颌朝下、下颌朝上，前部长）
        const toothM = c2.mkStd(0xf1e8cf, { roughness: 0.30, metalness: 0.02, envMapIntensity: 0.9 });
        const items = [];
        for (let i = 0; i < 7; i++) {
          const s = 0.975 - i * 0.017, fr = 1 - i / 8;
          const nU = nyU(s), nL = nyL(s);
          const uy = c2.by(s, Math.max(-0.92, nU - 0.03)), ly = c2.by(s, Math.min(0.92, nL + 0.04));
          const x = -L2 * 0.5 + s * L2;
          const zu = Math.max(0.006 * L2, c2.hw(s) * Math.sqrt(Math.max(0.05, 1 - (nU - 0.03) * (nU - 0.03))) + 0.004 * L2);
          const zl = Math.max(0.006 * L2, c2.hw(s) * Math.sqrt(Math.max(0.05, 1 - (nL + 0.04) * (nL + 0.04))) + 0.004 * L2);
          const lenU = L2 * (0.030 + 0.018 * fr), lenL = L2 * (0.040 + 0.020 * fr);
          for (const sd of [-1, 1]) {
            items.push({ p: [x + L2 * 0.008, uy - lenU * 0.36, sd * zu], r: axisEuler(sd * 0.22, -0.95, sd * 0.16), s: [L2 * 0.0052, lenU, L2 * 0.0052] });
            items.push({ p: [x - L2 * 0.012, ly + lenL * 0.34, sd * zl], r: axisEuler(sd * 0.30, 0.93, sd * 0.16), s: [L2 * 0.0056, lenL, L2 * 0.0056] });
          }
        }
        c2.body.add(c2.instanced(CONE_G, toothM, items));
      },
    }, sh);
  }
  // G5 组自用的低面数眼（RG4 的眼贴图：瞳孔贴球极）+ 低金属/低清漆材质，不塑料
  function g5EyeAt(c, x, y, z, r, iris, pupil, rim, depth) {
    r *= 0.85;                                   // 统一缩小 15%
    z += r * 0.14;                               // 略外推，露出深度与旧版相当
    const key = 'g5eye-' + iris + pupil + rim;
    const em = new THREE.MeshStandardMaterial({ map: RG4.eyeMap(key, iris, pupil, rim), roughness: 0.22, metalness: 0.06, envMapIntensity: 2.2 });
    em.userData.baseHex = 0; em.userData.baseEm = 0; c.mats.push(em);
    const gP = new THREE.SphereGeometry(1, 12, 8); gP.rotateX(Math.PI / 2);
    const gN = gP.clone(); gN.rotateX(Math.PI);
    [-1, 1].forEach(sd => {
      const m = new THREE.Mesh(sd > 0 ? gP : gN, em);
      m.scale.set(r, r, r * (depth === undefined ? 0.62 : depth));
      m.position.set(x, y, sd * z);
      c.body.add(m);
    });
  }
  function g5Eye(c, s, ny, r, iris, pupil, rim, zf, depth) {
    const L = c.L;
    const ez = c.hw(s) * Math.sqrt(Math.max(0.05, 1 - ny * ny)) * (zf === undefined ? 0.92 : zf);
    g5EyeAt(c, -L * 0.5 + s * L, c.by(s, ny), ez, L * r, iris, pupil, rim, depth);
  }
  function buildWhaleShark(sp, sh) {
    const L = sp.len;
    // 鲸鲨：宽扁头 + 前端宽横口（吻钝）、体高≈0.22L；背深蓝灰 → 体侧浅 → 腹白；
    // 背上/体侧白色点阵 + 浅横纹（交错 → 棋盘状）；5 条大鳃裂靠前；高大三角背鳍在体后 1/3、第二背鳍小；胸鳍长、尾新月（上叶长）
    const PECT = shapeG([[0, 0.10], [-0.26, 0.135], [-0.58, 0.125], [-0.88, 0.07], [-1.0, -0.01], [-0.82, -0.055], [-0.48, -0.095], [-0.2, -0.115], [0, -0.11]], 'x');
    const TAIL = shapeG([[0, 0.17], [-0.26, 0.54], [-0.56, 0.88], [-0.84, 1.0], [-0.76, 0.76], [-0.62, 0.44], [-0.48, 0.14], [-0.42, -0.04], [-0.46, -0.26], [-0.56, -0.46], [-0.64, -0.62], [-0.44, -0.54], [-0.24, -0.28], [0, -0.17]], 'x');
    const f = RG4.make({
      key: 'whaleshark', L, hr: 0.22, wr: 0.19, phase: Math.random() * 6.28, freq: 1.9, amp: 0.042,
      scale: 'fine', ns: [72, 40], nx: 64, nr: 22, sq: 0.92, bump: 0.14, rough: 0.46, metal: 0.10, env: 0.85,
      top: [[0, 0.022], [0.04, 0.032], [0.10, 0.048], [0.20, 0.072], [0.32, 0.096], [0.45, 0.112], [0.55, 0.116], [0.65, 0.113], [0.75, 0.104], [0.83, 0.092], [0.88, 0.078], [0.92, 0.058], [0.96, 0.036], [0.985, 0.018], [1, 0.005]],
      bot: [[0, -0.018], [0.04, -0.026], [0.10, -0.040], [0.20, -0.062], [0.32, -0.084], [0.45, -0.098], [0.55, -0.104], [0.65, -0.102], [0.75, -0.096], [0.83, -0.086], [0.88, -0.072], [0.92, -0.056], [0.96, -0.038], [0.985, -0.024], [1, -0.010]],
      hw: [[0, 0.008], [0.04, 0.016], [0.10, 0.032], [0.20, 0.058], [0.32, 0.078], [0.45, 0.090], [0.55, 0.093], [0.65, 0.091], [0.75, 0.088], [0.83, 0.086], [0.88, 0.084], [0.92, 0.080], [0.955, 0.068], [0.98, 0.046], [1, 0.012]],
      fin: 0x2b4f66, finColors: { main: 0x2b4f66, tail: 0x27495f, pect: 0x2c5168 },
      paint(P) {
        // 背深蓝灰 → 体侧浅 → 腹白
        P.grad([[1, '#1b3a52'], [0.80, '#22465d'], [0.62, '#2a556c'], [0.44, '#3b6980'], [0.24, '#5e8a9e'], [0.06, '#95b0bb'], [-0.10, '#c6d5da'], [-0.28, '#e7edef'], [-0.55, '#f6f8f8'], [-1, '#fcfdfd']]);
        const c = P.c, ds = 0.0275, s0 = 0.035, NR = 8, NY0 = 0.97, DNY = 0.205;
        // 浅色横纹（沿体长每 0.0275L 一道，只画到体侧下部 —— 棋盘格子的“格线”）
        for (let i = 0; i <= 33; i++) {
          const s = s0 + (i + 0.5) * ds;
          if (s > 0.965) break;
          P.line([[s, 0.99], [s, 0.35], [s - 0.004, -0.10], [s, -0.42]], 'rgba(190,210,219,0.20)', 0.0062);
        }
        // 白色点阵（行间交错 0.5 列 → 棋盘状），越靠吻端越小
        for (let r = 0; r < NR; r++) {
          const ny = NY0 - r * DNY;
          for (let i = 0; i < 44; i++) {
            const s = s0 + (i + (r % 2) * 0.5) * ds;
            if (s > 0.955) break;
            const h1 = hash(i * 3.7 + 1.3, r * 5.1 + 2.7), h2 = hash(i * 7.3 + 4.1, r * 2.9 + 0.7);
            const rr = (0.0092 - 0.0030 * sstep(0.78, 0.95, s)) * (0.70 + 0.55 * h1);
            const nyy = ny + (h2 - 0.5) * 0.055;
            if (nyy < -0.44) continue;
            P.ell(s + (h1 - 0.5) * 0.006, nyy, rr, '#eef4f6', 0.90);
            P.ell(s + (h1 - 0.5) * 0.006, nyy + rr * 0.55, rr * 0.80, '#f8fbfc', 0.55);
          }
        }
        // 5 条大鳃裂（靠前、深色、略向后弯）+ 后缘亮边
        for (let i = 0; i < 5; i++) {
          const sg = 0.845 - i * 0.0272;
          P.line([[sg + 0.008, 0.44], [sg - 0.002, 0.14], [sg + 0.005, -0.24]], 'rgba(5,10,15,0.90)', 0.0125);
          P.line([[sg + 0.016, 0.42], [sg + 0.006, 0.12], [sg + 0.013, -0.22]], 'rgba(206,224,232,0.22)', 0.004);
        }
        // 侧线（很淡）+ 眼窝暗环
        P.line([[0.70, 0.06], [0.52, 0.10], [0.34, 0.09], [0.12, 0.035]], 'rgba(16,34,48,0.32)', 0.005);
        P.ell(0.932, 0.10, 0.020, 'rgba(8,18,26,0.55)', 0.8);
        // 宽横口：前端下位的暗口裂（上唇略前突）
        P.c.save();
        P.c.fillStyle = 'rgba(7,13,18,0.92)';
        P.c.beginPath();
        P.c.moveTo(P.X(0.972), P.Y(0.02)); P.c.lineTo(P.X(1.0), P.Y(0.02)); P.c.lineTo(P.X(1.0), P.Y(-0.80));
        P.c.lineTo(P.X(0.980), P.Y(-0.60)); P.c.quadraticCurveTo(P.X(0.966), P.Y(-0.28), P.X(0.972), P.Y(0.02));
        P.c.closePath(); P.c.fill(); P.c.restore();
        // 尾柄侧棱
        P.line([[0.20, 0.13], [0.08, 0.10], [0.015, 0.04]], 'rgba(18,40,56,0.45)', 0.010);
      },
      strip: [
        // 体后 1/3 的高大三角背鳍
        { s0: 0.252, s1: 0.408, lf: 0.55, n: 22, m: 'main', h: [[0.252, 0], [0.272, 0.032], [0.298, 0.061], [0.318, 0.077], [0.334, 0.080], [0.355, 0.064], [0.380, 0.030], [0.408, 0]] },
        // 小第二背鳍
        { s0: 0.092, s1: 0.150, lf: 0.6, n: 10, m: 'main', h: [[0.092, 0], [0.105, 0.014], [0.118, 0.023], [0.132, 0.016], [0.150, 0]] },
        // 小臀鳍（与第二背鳍相对）
        { s0: 0.098, s1: 0.156, lf: 0.6, n: 10, m: 'main', base: 'bot', h: [[0.098, 0], [0.112, 0.013], [0.125, 0.021], [0.140, 0.014], [0.156, 0]] },
      ],
      tail: { shape: TAIL, sx: 0.30, sy: 0.25, inset: 0.02, m: 'tail' },
      pects: [{ m: PECT, sx: 0.30, sy: 0.30, s: 0.715, ny: -0.30, zf: 0.90, yaw: 0.95, roll: 0.36, mat: 'pect' }],
      side: [{ m: 'pelvic', sx: 0.11, sy: 0.17, s: 0.330, ny: -0.80, zf: 0.78, yaw: 0.3, rz: 0.7, mat: 'main' }],
      extra(c) {
        // 宽横口（前端下位）：口腔暗面 + 浅色下唇 + 上唇缘
        const mMouth = c.mkStd(0x0a1218, { roughness: 0.62, metalness: 0.0 });
        const mLip = c.mkStd(0xa9bcc3, { roughness: 0.52, metalness: 0.04 });
        const mUp = c.mkStd(0x2b4a5e, { roughness: 0.5, metalness: 0.08 });
        const ms = new THREE.Mesh(G5.sph, mMouth);
        ms.scale.set(L * 0.026, L * 0.024, L * 0.072); ms.position.set(L * 0.470, c.by(0.972, -0.42), 0); ms.rotation.z = -0.25; c.body.add(ms);
        const lip = new THREE.Mesh(G5.sph, mLip);
        lip.scale.set(L * 0.028, L * 0.011, L * 0.066); lip.position.set(L * 0.474, c.by(0.975, -0.80), 0); c.body.add(lip);
        const upl = new THREE.Mesh(G5.sph, mUp);
        upl.scale.set(L * 0.030, L * 0.014, L * 0.070); upl.position.set(L * 0.466, c.by(0.960, 0.02), 0); c.body.add(upl);
        // 眼：头侧靠前的小眼
        g5Eye(c, 0.930, 0.10, 0.0125, '#3b4a52', '#04070a', '#101a20', 1.0, 0.6);
      },
    }, sh);
    return f;
  }
  function buildOrca(sp, sh) {
    const L = sp.len;
    // 虎鲸：粗壮流线（体高≈0.30L）；黑背白腹（白从胸/喉延到尾柄下侧）；眼后上方白椭圆斑；背鳍后灰鞍斑；侧腹淡灰斑；
    // 高三角背鳍；圆桨胸鳍；粗尾柄 + 宽尾叶；吻钝（圆melon、短嘴线）
    const PECT = shapeG([[0, 0.10], [-0.22, 0.14], [-0.52, 0.14], [-0.80, 0.08], [-0.94, -0.02], [-0.80, -0.10], [-0.48, -0.12], [-0.18, -0.11], [0, -0.09]], 'x');
    const TAIL = shapeG([[0, 0.14], [-0.22, 0.44], [-0.46, 0.70], [-0.62, 0.84], [-0.56, 0.58], [-0.46, 0.34], [-0.38, 0.14], [-0.34, 0.02], [-0.38, -0.14], [-0.46, -0.34], [-0.56, -0.58], [-0.62, -0.84], [-0.46, -0.70], [-0.22, -0.44], [0, -0.14]], 'x');
    const f = RG4.make({
      key: 'orca', L, hr: 0.30, wr: 0.22, phase: Math.random() * 6.28, freq: 1.7, amp: 0.036,
      scale: 'fine', ns: [60, 34], nx: 60, nr: 22, sq: 0.94, bump: 0.10, rough: 0.36, metal: 0.10, env: 0.95,
      top: [[0, 0.018], [0.03, 0.032], [0.08, 0.056], [0.16, 0.094], [0.26, 0.126], [0.38, 0.146], [0.48, 0.152], [0.58, 0.150], [0.68, 0.142], [0.77, 0.128], [0.85, 0.110], [0.91, 0.090], [0.955, 0.062], [0.985, 0.030], [1, 0.006]],
      bot: [[0, -0.014], [0.03, -0.026], [0.08, -0.050], [0.16, -0.084], [0.26, -0.112], [0.38, -0.130], [0.48, -0.140], [0.58, -0.140], [0.68, -0.133], [0.77, -0.120], [0.85, -0.102], [0.91, -0.082], [0.955, -0.060], [0.985, -0.034], [1, -0.010]],
      hw: [[0, 0.008], [0.03, 0.018], [0.08, 0.036], [0.16, 0.060], [0.26, 0.080], [0.38, 0.096], [0.48, 0.104], [0.58, 0.101], [0.68, 0.095], [0.77, 0.087], [0.85, 0.078], [0.91, 0.066], [0.955, 0.046], [1, 0.014]],
      fin: 0x0d1015, finColors: { main: 0x0d1015, tail: 0x0e1116, pect: 0x0e1117 },
      paint(P) {
        const c = P.c;
        P.grad([[1, '#171b21'], [0.72, '#0f1217'], [0.42, '#0c0f13'], [0.10, '#0b0d11'], [-0.30, '#0a0c10'], [-1, '#090b0e']]);
        // ---- 白腹：从喉/胸（前端上抬到下颌）延到尾柄下侧，中段最宽 ----
        const wb = RG4.curve([[0, -0.70], [0.05, -0.66], [0.10, -0.60], [0.16, -0.51], [0.24, -0.44], [0.33, -0.40], [0.45, -0.44], [0.58, -0.46], [0.70, -0.40], [0.80, -0.24], [0.88, -0.02], [0.94, 0.07], [0.98, 0.16], [1, 0.22]], 1);
        c.save();
        c.fillStyle = '#edf0f2';
        c.beginPath(); c.moveTo(P.X(0), P.Y(wb(0)));
        for (let i = 1; i <= 96; i++) { const s = i / 96; c.lineTo(P.X(s), P.Y(wb(s))); }
        c.lineTo(P.X(1), P.H); c.lineTo(0, P.H); c.closePath(); c.fill();
        // 软边（几次半透明描边把白/黑交界化开）
        for (const lw of [0.048, 0.028, 0.016, 0.008, 0.004]) {
          c.strokeStyle = 'rgba(237,240,242,' + (0.10 + 0.20 * (0.048 / lw) * 0.08).toFixed(2) + ')';
          c.lineWidth = lw * P.W; c.lineJoin = 'round'; c.lineCap = 'round';
          c.beginPath();
          for (let i = 0; i <= 96; i++) { const s = i / 96; const x = P.X(s), y = P.Y(wb(s)); i ? c.lineTo(x, y) : c.moveTo(x, y); }
          c.stroke();
        }
        c.restore();
        // 腹面淡灰过渡（白腹更自然，不是纯白块）
        P.band(0.02, 0.97, -0.55, -0.95, '196,202,208', 0.35, false);
        // ---- 背鳍后灰色鞍斑 ----
        c.save(); c.filter = 'blur(5px)';
        c.fillStyle = 'rgba(118,126,140,0.62)';
        c.beginPath(); c.ellipse(P.X(0.412), P.Y(0.80), 0.070 * P.W, 0.30 * P.H * 0.5, 0.28, 0, TAU); c.fill();
        // ---- 侧腹淡灰斑（眼斑后下方，很淡） ----
        c.fillStyle = 'rgba(96,104,118,0.34)';
        c.beginPath(); c.ellipse(P.X(0.615), P.Y(0.28), 0.105 * P.W, 0.17 * P.H * 0.5, 0.15, 0, TAU); c.fill();
        c.restore();
        // ---- 眼后上方白椭圆斑（前低后高，斜向后上） ----
        c.save();
        c.fillStyle = '#f1f3f4';
        c.beginPath(); c.ellipse(P.X(0.806), P.Y(0.455), 0.062 * P.W, 0.155 * P.H * 0.5, 0.34, 0, TAU); c.fill();
        c.restore();
        // ---- 嘴线（吻端 → 口角下弯）+ 下颌白区上缘 ----
        P.line([[0.998, -0.06], [0.975, -0.13], [0.94, -0.25], [0.905, -0.38], [0.885, -0.47]], 'rgba(6,8,10,0.85)', 0.007);
        P.line([[0.985, 0.05], [0.955, 0.0], [0.92, -0.10]], 'rgba(210,216,220,0.28)', 0.012);
        // 喷气孔（头顶前部小暗点）
        P.ell(0.905, 0.94, 0.012, 'rgba(4,6,8,0.8)', 0.9);
        // 尾柄侧棱 + 背部一道水光
        P.line([[0.22, 0.16], [0.09, 0.15], [0.015, 0.08]], 'rgba(40,46,56,0.55)', 0.014);
      },
      strip: [
        // 高三角背鳍（雄性更高，直立略后倾）
        { s0: 0.408, s1: 0.586, lf: 0.22, n: 26, m: 'main', h: [[0.408, 0], [0.430, 0.052], [0.458, 0.112], [0.488, 0.170], [0.514, 0.200], [0.534, 0.192], [0.552, 0.150], [0.568, 0.088], [0.586, 0]] },
      ],
      tail: { shape: TAIL, sx: 0.38, sy: 0.225, inset: 0.02, m: 'tail' },
      pects: [{ m: PECT, sx: 0.20, sy: 0.20, s: 0.712, ny: -0.34, zf: 0.88, yaw: 1.0, roll: 0.36, mat: 'pect' }],
      extra(c) {
        // 眼：眼斑前下方（黑底上一点深褐）
        g5Eye(c, 0.874, 0.12, 0.0130, '#2a2523', '#050608', '#0c0e11', 0.96, 0.62);
        // 下唇/下颌白缘：一条浅色细弧贴在吻下，嘴线更立体
        const mLip = c.mkStd(0xdfe4e7, { roughness: 0.5, metalness: 0.03 });
        [-1, 1].forEach(sd => {
          const lip = new THREE.Mesh(G5.sphLo, mLip);
          lip.scale.set(L * 0.050, L * 0.005, L * 0.008);
          lip.position.set(L * 0.415, c.by(0.94, -0.66), sd * c.hw(0.94) * 0.34);
          lip.rotation.y = -sd * 0.42; lip.rotation.z = 0.10;
          c.body.add(lip);
        });
      },
    }, sh);
    return f;
  }
  function buildHammerhead(sp, sh) {
    const L = sp.len;
    // 锤头鲨：纺锤体（高≈0.20L）；灰褐斑驳背 / 白腹；
    // 头翼 = 沿水平展向（z，与体轴 x 垂直）向两侧伸出的扁平翼：半展 0.26L（总宽≈0.52L）、弦长≈0.124L、厚≈0.06L，
    //   前缘略前凸（中段最前 x≈0.48L，翼端略前掠）、两端钝圆（后 10% 展向收圆）、翼端厚≈0.04L；
    //   两眼在翼端外侧（黑瞳 + 金环，朝侧向），鼻孔/嘴在头翼中央下方；翼后 5 条鳃裂；大三角背鳍 + 第二背鳍/臀鳍；上叶细长的尾（尾尖圆钝）
    const PECT = shapeG([[0, 0.10], [-0.24, 0.13], [-0.54, 0.11], [-0.84, 0.05], [-1.0, -0.02], [-0.80, -0.06], [-0.46, -0.085], [-0.18, -0.10], [0, -0.10]], 'x');
    const TAIL = shapeG([[0, 0.14], [-0.28, 0.44], [-0.56, 0.74], [-0.78, 0.91], [-0.895, 0.975], [-0.925, 0.985], [-0.935, 0.965], [-0.905, 0.915], [-0.82, 0.83], [-0.70, 0.62], [-0.585, 0.36], [-0.50, 0.14], [-0.455, -0.04], [-0.49, -0.21], [-0.585, -0.36], [-0.67, -0.48], [-0.47, -0.42], [-0.24, -0.19], [0, -0.15]], 'x');
    const HB = { hs: L * 0.260, cx: 0.418, sweep: 0.028, a: 0.062, b0: 0.030, taperA: 0.16, taperB: 0.30, uCap: 0.90, y0: 0.008 };
    const barPt = (u) => {
      const t = clamp01((Math.abs(u) - HB.uCap) / (1 - HB.uCap));
      const cap = Math.sqrt(Math.max(0, 1 - t * t));                 // 展向两端钝圆（后 10% 收圆）
      return { cap, xc: L * (HB.cx + HB.sweep * u * u), aRx: L * HB.a * (1 - HB.taperA * u * u) * cap, bRy: L * HB.b0 * (1 - HB.taperB * u * u) * cap };
    };
    const f = RG4.make({
      key: 'hammerhead', L, hr: 0.20, wr: 0.16, phase: Math.random() * 6.28, freq: 2.2, amp: 0.046,
      scale: 'fine', ns: [64, 36], nx: 60, nr: 22, sq: 0.96, bump: 0.16, rough: 0.44, metal: 0.10, env: 0.9,
      top: [[0, 0.022], [0.04, 0.030], [0.10, 0.048], [0.20, 0.072], [0.32, 0.092], [0.45, 0.104], [0.55, 0.106], [0.65, 0.102], [0.75, 0.090], [0.83, 0.076], [0.87, 0.062], [0.90, 0.044], [0.92, 0.022], [0.928, 0.004]],
      bot: [[0, -0.016], [0.04, -0.024], [0.10, -0.040], [0.20, -0.062], [0.32, -0.080], [0.45, -0.090], [0.55, -0.092], [0.65, -0.088], [0.75, -0.078], [0.83, -0.066], [0.87, -0.054], [0.90, -0.038], [0.92, -0.020], [0.928, -0.004]],
      hw: [[0, 0.008], [0.04, 0.016], [0.10, 0.030], [0.20, 0.050], [0.32, 0.066], [0.45, 0.076], [0.55, 0.080], [0.65, 0.078], [0.75, 0.070], [0.83, 0.062], [0.87, 0.054], [0.90, 0.044], [0.92, 0.028], [0.928, 0.006]],
      fin: 0x665f55, finColors: { main: 0x665f55, tail: 0x605a50, pect: 0x675f55 },
      paint(P) {
        const c = P.c;
        // 灰褐背 → 白腹（偏灰褐调，不偏绿）
        P.grad([[1, '#4b463d'], [0.80, '#575148'], [0.62, '#6a6358'], [0.44, '#807a6f'], [0.26, '#979185'], [0.08, '#b2ada2'], [-0.10, '#d0cdc4'], [-0.28, '#e7e6df'], [-0.55, '#f6f5f0'], [-1, '#fbfaf6']]);
        // 背部细碎斑驳（灰褐深浅不一，略密集）
        for (let i = 0; i < 170; i++) {
          const s = 0.05 + hash(i, 1.7) * 0.87, ny = -0.08 + hash(i, 4.3) * 0.98;
          const rr = 0.008 + 0.016 * hash(i, 9.1);
          P.ell(s, ny, rr, hash(i, 5.5) > 0.5 ? '#746c5e' : '#9c968a', 0.16 + 0.16 * hash(i, 3.3));
        }
        // 白腹（不规则分界）
        const wb = RG4.curve([[0, -0.30], [0.06, -0.25], [0.14, -0.20], [0.24, -0.16], [0.34, -0.14], [0.46, -0.16], [0.58, -0.22], [0.70, -0.30], [0.80, -0.40], [0.86, -0.48], [0.90, -0.56]], 1);
        c.save();
        c.fillStyle = '#f3f2ec';
        c.beginPath(); c.moveTo(P.X(0), P.Y(wb(0)));
        for (let i = 1; i <= 96; i++) { const s = i / 96; c.lineTo(P.X(s), P.Y(wb(s) + 0.018 * Math.sin(s * 34 + 0.7))); }
        c.lineTo(P.X(1), P.H); c.lineTo(0, P.H); c.closePath(); c.fill();
        for (const lw of [0.042, 0.024, 0.012, 0.006]) {
          c.strokeStyle = 'rgba(243,242,236,' + (0.12 + 0.16 * (0.042 / lw) * 0.08).toFixed(2) + ')';
          c.lineWidth = lw * P.W; c.lineJoin = 'round'; c.lineCap = 'round';
          c.beginPath();
          for (let i = 0; i <= 96; i++) { const s = i / 96; const x = P.X(s), y = P.Y(wb(s) + 0.018 * Math.sin(s * 34 + 0.7)); i ? c.lineTo(x, y) : c.moveTo(x, y); }
          c.stroke();
        }
        c.restore();
        // 5 条鳃裂（头翼后，最后一条紧靠胸鳍前）
        for (let i = 0; i < 5; i++) {
          const sg = 0.812 - i * 0.0255;
          P.line([[sg + 0.007, 0.42], [sg - 0.001, 0.14], [sg + 0.004, -0.16]], 'rgba(8,12,12,0.86)', 0.0095);
          P.line([[sg + 0.012, 0.40], [sg + 0.004, 0.12], [sg + 0.009, -0.14]], 'rgba(212,216,204,0.16)', 0.0035);
        }
        // 侧线（浅色） + 眼/鼻孔区（头翼由 3D 件承担，这里画颈部过渡）
        P.line([[0.86, 0.22], [0.62, 0.24], [0.36, 0.20], [0.12, 0.10]], 'rgba(58,54,46,0.34)', 0.005);
        P.line([[0.88, 0.30], [0.70, 0.32], [0.50, 0.30]], 'rgba(214,216,206,0.14)', 0.008);
        // 颈部背侧略暗（与头翼衔接）
        P.band(0.84, 0.94, 0.55, 0.98, '44,40,34', 0.30, false);
      },
      strip: [
        // 大三角背鳍（体中部，高 0.105L）
        { s0: 0.385, s1: 0.560, lf: 0.5, n: 22, m: 'main', h: [[0.385, 0], [0.405, 0.035], [0.435, 0.075], [0.465, 0.100], [0.490, 0.105], [0.512, 0.088], [0.535, 0.050], [0.560, 0]] },
        // 第二背鳍
        { s0: 0.132, s1: 0.192, lf: 0.6, n: 10, m: 'main', h: [[0.132, 0], [0.146, 0.018], [0.160, 0.028], [0.176, 0.020], [0.192, 0]] },
        // 臀鳍
        { s0: 0.148, s1: 0.206, lf: 0.6, n: 10, m: 'main', base: 'bot', h: [[0.148, 0], [0.162, 0.016], [0.176, 0.025], [0.192, 0.018], [0.206, 0]] },
      ],
      tail: { shape: TAIL, sx: 0.31, sy: 0.25, inset: 0.02, m: 'tail' },
      pects: [{ m: PECT, sx: 0.26, sy: 0.24, s: 0.700, ny: -0.32, zf: 0.90, yaw: 1.02, roll: 0.34, mat: 'pect' }],
      side: [{ m: 'pelvic', sx: 0.10, sy: 0.15, s: 0.360, ny: -0.82, zf: 0.78, yaw: 0.3, rz: 0.72, mat: 'main' }],
      extra(c) {
        // ---- 头翼：水平（z 展向）扁平翼，横截面（x-y）为扁超椭圆；两端 10% 展向钝圆收口 ----
        const NU = 36, NV = 18, pos = [], col = [], idx = [];
        const cTop = C(0x565045), cMid = C(0x8a8479), cBot = C(0xe7e5de), tmp = new THREE.Color();
        for (let i = 0; i <= NU; i++) {
          const s = -1 + 2 * i / NU;
          const u = Math.sign(s) * (1 - Math.pow(1 - Math.abs(s), 1.55));      // 翼端加密采样（钝圆更顺）
          const bp = barPt(u);
          for (let j = 0; j < NV; j++) {
            const a = (j / NV) * TAU, ca = Math.cos(a), sa = Math.sin(a);
            const x = bp.xc + bp.aRx * Math.sign(ca) * Math.pow(Math.abs(ca), 0.90);
            const y = L * HB.y0 + bp.bRy * Math.sign(sa) * Math.pow(Math.abs(sa), 0.90);
            pos.push(x, y, HB.hs * u);
            const ny = bp.bRy > 1e-7 ? (y - L * HB.y0) / bp.bRy : 0;
            tmp.copy(cBot); tmp.lerp(cMid, sstep(-0.72, 0.02, ny)); tmp.lerp(cTop, sstep(-0.02, 0.66, ny));
            tmp.multiplyScalar(0.86 + 0.28 * noise2(u * 4.3 + 5.1, a * 1.3 + 2.2));   // 灰褐斑驳
            col.push(tmp.r, tmp.g, tmp.b);
          }
        }
        for (let i = 0; i < NU; i++) for (let j = 0; j < NV; j++) {
          const a = i * NV + j, b = i * NV + (j + 1) % NV, cc = a + NV, dd = (i + 1) * NV + (j + 1) % NV;
          idx.push(a, b, cc, b, dd, cc);       // 外法线朝外（顶面朝上）
        }
        const bg = new THREE.BufferGeometry();
        bg.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
        bg.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
        bg.setIndex(idx); bg.computeVertexNormals();
        const mBar = new THREE.MeshPhysicalMaterial({ vertexColors: true, roughness: 0.46, metalness: 0.10, clearcoat: 0.16, clearcoatRoughness: 0.62, envMapIntensity: 0.85, emissive: 0, emissiveIntensity: 0 });
        mBar.userData.baseHex = 0; mBar.userData.baseEm = 0; c.mats.push(mBar);
        c.body.add(new THREE.Mesh(bg, mBar));
        // 两眼在翼端外侧（黑瞳 + 金环，瞳孔朝侧向 z）
        {
          const bp = barPt(0.99);
          g5EyeAt(c, bp.xc + bp.aRx * 0.05, L * HB.y0, HB.hs * 0.99, L * 0.0135, '#a58c46', '#04060a', '#2f2a18', 0.55);
        }
        // 头翼中央下方：小嘴缝 + 浅色唇缘（紧贴翼底，不悬空）
        const mMouth = c.mkStd(0x11191c, { roughness: 0.62, metalness: 0.0 });
        const mLip = c.mkStd(0xcbc8bd, { roughness: 0.55, metalness: 0.04 });
        const mo = new THREE.Mesh(G5.sphLo, mMouth);
        mo.scale.set(L * 0.016, L * 0.0045, L * 0.046); mo.position.set(L * 0.428, L * (HB.y0 - HB.b0 - 0.0015), 0); c.body.add(mo);
        const lp = new THREE.Mesh(G5.sphLo, mLip);
        lp.scale.set(L * 0.017, L * 0.0035, L * 0.042); lp.position.set(L * 0.429, L * (HB.y0 - HB.b0 + 0.0015), 0); c.body.add(lp);
        // 鼻孔（头翼中央下方两侧的小暗点）
        const mNos = c.mkStd(0x1d231f, { roughness: 0.7, metalness: 0 });
        const bpN = barPt(0.30);
        [-1, 1].forEach(sd => {
          const n = new THREE.Mesh(G5.sphLo, mNos);
          n.scale.set(L * 0.009, L * 0.0035, L * 0.006); n.position.set(bpN.xc + bpN.aRx * 0.50, L * HB.y0 - bpN.bRy + L * 0.001, sd * HB.hs * 0.30); c.body.add(n);
        });
      },
    }, sh);
    return f;
  }
  function buildStingray(sp, sh) {
    const L = sp.len;
    const root = new THREE.Group(), body = new THREE.Group(); root.add(body);
    const mats = [];
    const phase = Math.random() * 6.28;
    const CX = -L * 0.02, A_F = L * 0.52, A_B = L * 0.48, B = L * 0.50;   // 菱形薄盘：宽 1.0L、长 1.0L
    const rDisc = (th) => {
      const dx = Math.cos(th), dz = Math.sin(th);
      const a = dx >= 0 ? A_F : A_B;
      return 1 / Math.pow(Math.pow(Math.abs(dx) / a, 1.70) + Math.pow(Math.abs(dz) / B, 1.70), 1 / 1.70);
    };
    const domeY = (r, th) => {
      let y = L * 0.078 * Math.pow(Math.max(0, 1 - r * r), 0.80);
      y -= L * 0.034 * Math.pow(r, 3.2);
      y += L * 0.012 * Math.sin(th * 9.0 + 0.6) * sstep(0.50, 1.0, r);   // 盘缘波浪
      return y - L * 0.024;
    };
    // ---- 菱形薄盘（极坐标网格，单层双面：背棕褐+亮蓝/浅色小点 / 腹白 + 鳃裂/口） ----
    const NT = 40, NR = 9;
    const pos = [], idx = [];
    pos.push(CX, domeY(0, 0), 0);
    for (let j = 1; j <= NR; j++) {
      const r = j / NR;
      for (let i = 0; i < NT; i++) {
        const th = (i / NT) * TAU;
        const R = rDisc(th);
        pos.push(CX + r * R * Math.cos(th), domeY(r, th), r * R * Math.sin(th));
      }
    }
    for (let i = 0; i < NT; i++) idx.push(0, 1 + i, 1 + (i + 1) % NT);
    for (let j = 1; j < NR; j++) {
      const a0 = 1 + (j - 1) * NT, b0 = 1 + j * NT;
      for (let i = 0; i < NT; i++) {
        const i2 = (i + 1) % NT;
        idx.push(a0 + i, b0 + i, a0 + i2, a0 + i2, b0 + i, b0 + i2);
      }
    }
    const dg = new THREE.BufferGeometry();
    dg.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    dg.setIndex(idx); dg.computeVertexNormals();
    {
      const nrm = dg.attributes.normal; let sy = 0; for (let i = 0; i < nrm.count; i += 3) sy += nrm.getY(i);
      if (sy < 0) {
        const ia = dg.index;
        for (let i = 0; i < ia.count; i += 3) { const t = ia.getX(i + 1); ia.setX(i + 1, ia.getX(i + 2)); ia.setX(i + 2, t); }
        ia.needsUpdate = true; dg.computeVertexNormals();
      }
    }
    const mDisc = new THREE.MeshStandardMaterial({ color: 0xffffff, side: THREE.DoubleSide, roughness: 0.52, metalness: 0.06, envMapIntensity: 0.75, emissive: 0, emissiveIntensity: 0 });
    mDisc.userData.baseHex = 0; mDisc.userData.baseEm = 0; mats.push(mDisc);
    mDisc.onBeforeCompile = (shd) => {
      shd.uniforms.uTime = sh.uTime;
      shd.uniforms.uPhase = { value: phase };
      shd.vertexShader = 'uniform float uTime;\nuniform float uPhase;\nvarying vec3 vSP;\n' + shd.vertexShader.replace('#include <begin_vertex>', [
        '#include <begin_vertex>',
        'vSP = position;',
        'float rr0 = length(vec2(position.x, position.z)) / ' + L.toFixed(4) + ';',
        'transformed.y += sin(uTime * 2.1 + uPhase + position.z * 3.2 / ' + L.toFixed(4) + ' - position.x * 2.0 / ' + L.toFixed(4) + ') * ' + (L * 0.014).toFixed(4) + ' * smoothstep(0.16, 0.52, rr0);'
      ].join('\n'));
      shd.fragmentShader = 'varying vec3 vSP;\nconst float PL = ' + L.toFixed(4) + ';\nconst float CXC = ' + CX.toFixed(4) + ';\nfloat g5h(vec2 p){ return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }\n' + shd.fragmentShader.replace('#include <color_fragment>', [
        '#include <color_fragment>',
        '{',
        '  float isTop = gl_FrontFacing ? 1.0 : 0.0;',
        '  vec2 dq = vec2(vSP.x - CXC, vSP.z) / PL;',
        '  float az = abs(dq.y);',
        // 斑点网格（0.040L 一格，格内偏移）
        '  vec2 q = vec2(vSP.x, vSP.z) / (PL * 0.040);',
        '  vec2 cell = floor(q), f = fract(q) - 0.5;',
        '  float h = g5h(cell), h2 = g5h(cell + 17.3), h3 = g5h(cell * 1.7 + 3.1);',
        '  vec2 off = vec2(h2 - 0.5, h3 - 0.5) * 0.52;',
        '  float rad = 0.13 + 0.15 * h;',
        '  float dd = length(f - off);',
        '  float spot = (1.0 - smoothstep(rad, rad + 0.06, dd)) * step(0.24, h);',
        // 背：棕褐底 + 深浅斑驳 + 亮蓝/浅色小点
        '  vec3 brown = vec3(0.165, 0.112, 0.068);',
        '  brown *= 0.80 + 0.40 * g5h(cell * 0.63 + 5.7);',
        '  float blot = smoothstep(0.58, 0.80, g5h(floor(q * 0.23) + 9.1));',
        '  brown = mix(brown, vec3(0.085, 0.052, 0.028), blot * 0.55);',
        '  vec3 topC = brown;',
        '  topC = mix(topC, vec3(0.115, 0.075, 0.044), smoothstep(0.58, 0.98, length(vec2(dq.x / 0.52, dq.y / 0.50))) * 0.55);',
        '  vec3 spotC = mix(vec3(0.045, 0.24, 0.60), vec3(0.30, 0.68, 0.96), 1.0 - smoothstep(0.0, 0.62, dd / (rad + 0.05)));',
        '  topC = mix(topC, spotC, spot * 0.92);',
        // 腹：白 + 灰缘 + 5 对鳃裂 + 口 + 鼻孔
        '  vec3 botC = vec3(0.790, 0.790, 0.745);',
        '  float rr = length(vec2(dq.x / 0.52, dq.y / 0.50));',
        '  botC = mix(botC, vec3(0.56, 0.55, 0.51), smoothstep(0.72, 1.02, rr) * 0.82);',
        '  float gill = 0.0;',
        '  gill += (1.0 - smoothstep(0.004, 0.009, abs(dq.x - 0.190))) * smoothstep(0.026, 0.038, az) * (1.0 - smoothstep(0.082, 0.095, az));',
        '  gill += (1.0 - smoothstep(0.004, 0.009, abs(dq.x - 0.164))) * smoothstep(0.028, 0.040, az) * (1.0 - smoothstep(0.086, 0.099, az));',
        '  gill += (1.0 - smoothstep(0.004, 0.009, abs(dq.x - 0.138))) * smoothstep(0.028, 0.040, az) * (1.0 - smoothstep(0.086, 0.099, az));',
        '  gill += (1.0 - smoothstep(0.004, 0.009, abs(dq.x - 0.112))) * smoothstep(0.028, 0.040, az) * (1.0 - smoothstep(0.086, 0.099, az));',
        '  gill += (1.0 - smoothstep(0.004, 0.009, abs(dq.x - 0.086))) * smoothstep(0.026, 0.038, az) * (1.0 - smoothstep(0.082, 0.095, az));',
        '  botC *= 1.0 - 0.55 * gill;',
        '  float mouth = (1.0 - smoothstep(0.012, 0.022, az)) * smoothstep(0.415, 0.435, dq.x) * (1.0 - smoothstep(0.460, 0.482, dq.x));',
        '  botC = mix(botC, vec3(0.09, 0.07, 0.06), mouth * 0.85);',
        '  float nos = (1.0 - smoothstep(0.006, 0.012, abs(az - 0.035))) * smoothstep(0.345, 0.365, dq.x) * (1.0 - smoothstep(0.378, 0.392, dq.x));',
        '  botC = mix(botC, vec3(0.16, 0.13, 0.10), nos * 0.7);',
        '  diffuseColor.rgb = mix(botC, topC, isTop);',
        '}'
      ].join('\n'));
    };
    mDisc.customProgramCacheKey = () => 'g5-stingray-disc';
    body.add(new THREE.Mesh(dg, mDisc));
    // ---- 盘缘（有厚度的圆边，随盘缘波浪） ----
    {
      const pts = [];
      for (let i = 0; i < 40; i++) {
        const th = (i / 40) * TAU, R = rDisc(th);
        pts.push(new THREE.Vector3(CX + R * Math.cos(th), domeY(1, th) - L * 0.004, R * Math.sin(th)));
      }
      const curve = new THREE.CatmullRomCurve3(pts, true);
      const rim = new THREE.Mesh(new THREE.TubeGeometry(curve, 44, L * 0.017, 6, true), stdMat(mats, 0x4a3a28, 0.6, 0.05));
      body.add(rim);
    }
    // 眼睛（背侧靠前、隆起）+ 眼后喷水孔
    const surfAt = (x, z) => {
      const th = Math.atan2(z, x - CX);
      const R = rDisc(th);
      const r = Math.min(1, Math.hypot(x - CX, z) / R);
      return domeY(r, th);
    };
    const mBump = stdMat(mats, 0x4d3d2b, 0.5, 0.05);
    const mSpi = stdMat(mats, 0x1d1610, 0.6, 0.0);
    [-1, 1].forEach(sd => {
      const zz = sd * L * 0.100, ys = surfAt(L * 0.265, zz);
      const bump = new THREE.Mesh(G5.sphLo, mBump);
      bump.scale.set(L * 0.044, L * 0.030, L * 0.042); bump.position.set(L * 0.265, ys + L * 0.010, zz); body.add(bump);
      const sz = sd * L * 0.118, ysp = surfAt(L * 0.190, sz);
      const spi = new THREE.Mesh(G5.sphLo, mSpi);
      spi.scale.set(L * 0.024, L * 0.008, L * 0.014); spi.position.set(L * 0.190, ysp + L * 0.005, sz); body.add(spi);
    });
    g5EyeAt({ mats, body }, L * 0.262, surfAt(L * 0.265, L * 0.100) + L * 0.030, L * 0.100, L * 0.020, '#8f7a3c', '#040608', '#171208', 0.5);
    // 小腹鳍（尾基两侧的扁三角形桨）
    {
      const pg = shapeG([[0, 0.030], [-0.085, 0.050], [-0.150, 0.026], [-0.135, -0.020], [-0.070, -0.040], [0, -0.030]], 'x');
      pg.rotateX(-Math.PI / 2);
      [-1, 1].forEach(sd => {
        const pf = new THREE.Mesh(pg, mDisc);
        pf.scale.set(L, 1, L); pf.position.set(-L * 0.320, -L * 0.012, sd * L * 0.070);
        pf.rotation.y = sd * 0.42; pf.rotation.z = sd * 0.10;
        body.add(pf);
      });
    }
    // ---- 鞭尾（≈体长 1.3，自尾基渐细、略下弯）+ 2 根尾刺 ----
    const tailPiv = new THREE.Group(); tailPiv.position.set(-L * 0.44, -L * 0.010, 0);
    const mTail = stdMat(mats, 0x4e3f2e, 0.56, 0.05);
    const mSpine = stdMat(mats, 0xd9ccb0, 0.4, 0.10);
    const SEG = 12, TL = L * 1.30;
    let px = 0, py = 0;
    for (let i = 0; i < SEG; i++) {
      const segL = TL / SEG;
      const r0 = L * (0.024 - 0.00185 * i), r1 = L * (0.024 - 0.00185 * (i + 1));
      const ang = 0.008 + 0.0085 * i;         // 轻微下弯
      const cg = G5.cyl.clone();
      const seg = new THREE.Mesh(cg, mTail);
      seg.scale.set((r0 + r1) * 0.5, segL * 1.08, (r0 + r1) * 0.5);
      seg.rotation.z = Math.PI / 2 + ang;
      seg.position.set(px - Math.cos(ang) * segL * 0.5, py - Math.sin(ang) * segL * 0.5, 0);
      tailPiv.add(seg);
      px -= Math.cos(ang) * segL; py -= Math.sin(ang) * segL;
    }
    const sp1 = new THREE.Mesh(G5.cone, mSpine);
    sp1.scale.set(L * 0.017, L * 0.120, L * 0.008); sp1.rotation.z = 0.85; sp1.position.set(-L * 0.30, L * 0.030, 0); tailPiv.add(sp1);
    const sp2 = new THREE.Mesh(G5.cone, mSpine);
    sp2.scale.set(L * 0.013, L * 0.080, L * 0.006); sp2.rotation.z = 0.95; sp2.position.set(-L * 0.44, L * 0.006, 0); tailPiv.add(sp2);
    body.add(tailPiv);
    return { root, body, mats, len: L, H: L * 0.15, W: L * 1.06, tail: tailPiv };
  }

  // ---------- 图鉴数据（键名保持不变） ----------

  // ---------- 更多海洋动物（v1.0）：螃蟹/章鱼/鱿鱼/海马/虾/海豚 ----------
  // ---------- c1：写实海洋动物辅助（变径管 / 沿 x 车削 / 合并 / 顶点色） ----------
  const C1 = (() => {
    const UP = new THREE.Vector3(0, 1, 0);
    // 材质：低金属、无清漆（避免塑料感）；userData.baseHex/baseEm 供闪光逻辑还原
    function mat(mats, o) {
      o = o || {};
      const m = new THREE.MeshStandardMaterial({
        color: o.color === undefined ? 0xffffff : o.color, vertexColors: !!o.vc,
        roughness: o.rough === undefined ? 0.55 : o.rough, metalness: o.metal === undefined ? 0.04 : o.metal,
        envMapIntensity: o.env === undefined ? 0.85 : o.env,
        transparent: !!o.opacity && o.opacity < 1, opacity: o.opacity === undefined ? 1 : o.opacity,
        side: o.side || THREE.FrontSide, depthWrite: true,
      });
      if (o.map) m.map = o.map;
      m.userData.baseHex = 0; m.userData.baseEm = 0; mats.push(m); return m;
    }
    function hex(h) { const c = new THREE.Color(h); return [c.r, c.g, c.b]; }
    function mix(a, b, t) { t = t < 0 ? 0 : t > 1 ? 1 : t; return [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t]; }
    function paint(geo, fn) {
      const p = geo.attributes.position, n = geo.attributes.normal, arr = new Float32Array(p.count * 3);
      for (let i = 0; i < p.count; i++) {
        const c = fn(p.getX(i), p.getY(i), p.getZ(i), n ? n.getX(i) : 0, n ? n.getY(i) : 0, n ? n.getZ(i) : 1);
        if (Array.isArray(c)) { arr[i * 3] = c[0]; arr[i * 3 + 1] = c[1]; arr[i * 3 + 2] = c[2]; }
        else { arr[i * 3] = c.r; arr[i * 3 + 1] = c.g; arr[i * 3 + 2] = c.b; }
      }
      geo.setAttribute('color', new THREE.BufferAttribute(arr, 3)); return geo;
    }
    function tint(geo, c) { c = Array.isArray(c) ? c : hex(c); return paint(geo, () => c); }
    function xform(geo, pos, rot, scl) {
      const g = geo.clone(), m = new THREE.Matrix4();
      const s = scl == null ? [1, 1, 1] : (typeof scl === 'number' ? [scl, scl, scl] : scl);
      m.compose(new THREE.Vector3(pos ? pos[0] : 0, pos ? pos[1] : 0, pos ? pos[2] : 0),
        new THREE.Quaternion().setFromEuler(new THREE.Euler(rot ? rot[0] : 0, rot ? rot[1] : 0, rot ? rot[2] : 0)),
        new THREE.Vector3(s[0], s[1], s[2]));
      g.applyMatrix4(m); return g;
    }
    function merge(list) {
      const geos = list.map(g => g.index ? g.toNonIndexed() : g);
      let total = 0, hasCol = false;
      geos.forEach(g => { total += g.attributes.position.count; if (g.attributes.color) hasCol = true; });
      const pos = new Float32Array(total * 3), nor = new Float32Array(total * 3), uv = new Float32Array(total * 2), col = new Float32Array(total * 3);
      let o = 0;
      for (const g of geos) {
        const c = g.attributes.position.count;
        pos.set(g.attributes.position.array.subarray(0, c * 3), o * 3);
        if (g.attributes.normal) nor.set(g.attributes.normal.array.subarray(0, c * 3), o * 3);
        if (g.attributes.uv) uv.set(g.attributes.uv.array.subarray(0, c * 2), o * 2);
        if (g.attributes.color) col.set(g.attributes.color.array.subarray(0, c * 3), o * 3);
        else col.fill(1, o * 3, (o + c) * 3);
        o += c;
      }
      const out = new THREE.BufferGeometry();
      out.setAttribute('position', new THREE.BufferAttribute(pos, 3));
      out.setAttribute('normal', new THREE.BufferAttribute(nor, 3));
      out.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
      if (hasCol) out.setAttribute('color', new THREE.BufferAttribute(col, 3));
      return out;
    }
    // 锥台骨段：a→b，r0 起端半径、r1 末端半径
    function bone(a, b, r0, r1, seg) {
      const A = new THREE.Vector3(a[0], a[1], a[2]), B = new THREE.Vector3(b[0], b[1], b[2]);
      const d = new THREE.Vector3().subVectors(B, A), len = Math.max(1e-4, d.length());
      const g = new THREE.CylinderGeometry(r1, r0, len, seg || 6, 1);
      const q = new THREE.Quaternion().setFromUnitVectors(UP, d.clone().normalize());
      g.applyMatrix4(new THREE.Matrix4().compose(new THREE.Vector3().addVectors(A, B).multiplyScalar(0.5), q, new THREE.Vector3(1, 1, 1)));
      return g;
    }
    // 变径管：pts=[[x,y,z]...]、rad=[r...]；opt.color(s, ang, x,y,z, nx,ny,nz) 顶点色；两端自动封口
    function tube(pts, rad, seg, opt) {
      opt = opt || {}; seg = seg || 6;
      const n = pts.length, P = pts.map(p => new THREE.Vector3(p[0], p[1], p[2]));
      const T = P.map((p, i) => new THREE.Vector3().subVectors(P[Math.min(n - 1, i + 1)], P[Math.max(0, i - 1)]).normalize());
      const N = [], B = [];
      let nv = new THREE.Vector3(0, 1, 0); if (Math.abs(T[0].y) > 0.85) nv.set(1, 0, 0);
      N[0] = new THREE.Vector3().crossVectors(T[0], nv).normalize(); B[0] = new THREE.Vector3().crossVectors(T[0], N[0]);
      for (let i = 1; i < n; i++) {
        const v = N[i - 1].clone().addScaledVector(T[i], -N[i - 1].dot(T[i]));
        if (v.lengthSq() < 1e-8) v.copy(N[i - 1]); v.normalize(); N[i] = v; B[i] = new THREE.Vector3().crossVectors(T[i], v);
      }
      const pos = [], nor = [], uv = [], col = [], idx = [], ring = seg + 1;
      for (let i = 0; i < n; i++) {
        for (let j = 0; j <= seg; j++) {
          const a = j / seg * Math.PI * 2, ca = Math.cos(a), sa = Math.sin(a);
          const dx = N[i].x * ca + B[i].x * sa, dy = N[i].y * ca + B[i].y * sa, dz = N[i].z * ca + B[i].z * sa;
          const px = P[i].x + dx * rad[i], py = P[i].y + dy * rad[i], pz = P[i].z + dz * rad[i];
          pos.push(px, py, pz); nor.push(dx, dy, dz); uv.push(j / seg, i / (n - 1));
          if (opt.color) { const c = opt.color(i / (n - 1), a, px, py, pz, dx, dy, dz); col.push(c[0], c[1], c[2]); }
        }
      }
      for (let i = 0; i < n - 1; i++) for (let j = 0; j < seg; j++) {
        const a = i * ring + j, b = a + 1, c = a + ring, d = c + 1;
        idx.push(a, b, c, b, d, c);
      }
      const cap = (i, sign) => {
        const base = pos.length / 3, p = P[i], t = T[i], cc = opt.color ? opt.color(i / (n - 1), 0, p.x, p.y, p.z, t.x * sign, t.y * sign, t.z * sign) : null;
        pos.push(p.x, p.y, p.z); nor.push(t.x * sign, t.y * sign, t.z * sign); uv.push(0.5, 0.5);
        if (col.length) col.push(cc[0], cc[1], cc[2]);
        for (let j = 0; j <= seg; j++) {
          const k = (i * ring + j) * 3;
          pos.push(pos[k], pos[k + 1], pos[k + 2]); nor.push(t.x * sign, t.y * sign, t.z * sign); uv.push(j / seg, i / (n - 1));
          if (opt.color) { const c = opt.color(i / (n - 1), j / seg * Math.PI * 2, pos[k], pos[k + 1], pos[k + 2], t.x * sign, t.y * sign, t.z * sign); col.push(c[0], c[1], c[2]); }
        }
        for (let j = 0; j < seg; j++) { const a = base + 1 + j, b = a + 1; if (sign > 0) idx.push(base, a, b); else idx.push(base, b, a); }
      };
      if (opt.cap0 !== false) cap(0, -1);
      if (opt.cap1 !== false) cap(n - 1, 1);
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
      g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
      g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
      if (opt.color) g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
      g.setIndex(idx);
      return g;
    }
    // 沿 x 轴的车削体：prof=[[x, r, yc?], ...]（x 递增）；yc 为轴线高度偏移；opt.sz/opt.sy 截面压缩
    function lathe(prof, seg, opt) {
      opt = opt || {};
      const g = new THREE.LatheGeometry(prof.map(p => new THREE.Vector2(Math.max(1e-4, p[1]), p[0])), seg || 16);
      g.rotateZ(-Math.PI / 2);
      const xs = prof.map(p => p[0]), ys = prof.map(p => p[2] || 0), p = g.attributes.position;
      const at = (x) => {
        if (x <= xs[0]) return ys[0]; if (x >= xs[xs.length - 1]) return ys[ys.length - 1];
        for (let i = 1; i < xs.length; i++) if (x <= xs[i]) { const t = (x - xs[i - 1]) / (xs[i] - xs[i - 1]); return ys[i - 1] + (ys[i] - ys[i - 1]) * t; }
        return 0;
      };
      for (let i = 0; i < p.count; i++) {
        p.setY(i, (p.getY(i) + at(p.getX(i))) * (opt.sy || 1)); p.setZ(i, p.getZ(i) * (opt.sz || 1));
      }
      g.computeVertexNormals(); g.computeBoundingBox(); g.computeBoundingSphere();
      return g;
    }
    // 剖面控制点 [[x, r, yc?], ...]（x 递增）→ Catmull-Rom 细分成平滑剖面（供沿 x 车削用）
    function smoothProf(pts, sub) {
      sub = sub || 3;
      const n = pts.length, out = [], P = (i) => { const p = pts[Math.max(0, Math.min(n - 1, i))]; return [p[0], p[1], p[2] || 0]; };
      let lastX = -1e9;
      const cr = (a, b, c, d, t, t2, t3) => 0.5 * ((2 * b) + (-a + c) * t + (2 * a - 5 * b + 4 * c - d) * t2 + (-a + 3 * b - 3 * c + d) * t3);
      const push = (q) => { const x = Math.max(lastX + 1e-4, q[0]); lastX = x; out.push([x, Math.max(0.002, q[1]), q[2]]); };
      for (let i = 0; i < n - 1; i++) {
        const p0 = P(i - 1), p1 = P(i), p2 = P(i + 1), p3 = P(i + 2);
        for (let k = 0; k < sub; k++) {
          const t = k / sub, t2 = t * t, t3 = t2 * t;
          push([cr(p0[0], p1[0], p2[0], p3[0], t, t2, t3), cr(p0[1], p1[1], p2[1], p3[1], t, t2, t3), cr(p0[2], p1[2], p2[2], p3[2], t, t2, t3)]);
        }
      }
      push(P(n - 1));
      return out;
    }
    function put(parent, geo, m) { const mesh = new THREE.Mesh(geo, m); parent.add(mesh); return mesh; }
    return { mat, hex, mix, paint, tint, xform, merge, bone, tube, lathe, smoothProf, put };
  })();

  function mkLifeMat(mats, hex, rough, metal, emissive) {
    const m = new THREE.MeshStandardMaterial({ color: hex, roughness: rough === undefined ? 0.5 : rough, metalness: metal || 0.08, envMapIntensity: 0.8, emissive: emissive || 0, emissiveIntensity: emissive ? 0.35 : 0 });
    m.userData.baseHex = emissive || 0; m.userData.baseEm = emissive ? 0.35 : 0; mats.push(m); return m;
  }
  function buildCrab(sp) {
    // 螃蟹：横宽甲壳（宽 0.72L × 长 0.50L × 高 0.26L，前侧缘每侧 8 齿，背甲 H 形浅沟，红褐斑驳顶点色）
    //      + 一对大螯在身前两侧（螯掌饱满、两指张开清楚）+ 每侧 4 条分节步足扇形外展（共 8 条）+ 细小眼柄（柄粗 0.012L、眼径 0.02L）+ 深色小口器
    // 朝向：正面朝 +z（甲壳横宽沿 x，前后沿 z）——蟹本来就横着走，游戏里朝镜头方向横行也自然
    const L = sp.len;
    const root = new THREE.Group(), body = new THREE.Group(); root.add(body);
    const mats = [];
    const HX = C1.hex, T = C1.tint;
    const cRed = HX(0xa8542c), cOlive = HX(0x7d6b46), cBelly = HX(0x8a6a48), cLeg0 = HX(0x8a4626), cLeg1 = HX(0xa85e34), cTip = HX(0x2e1c14), cClaw = HX(0xb2582e), cBrown = HX(0x4a2e1c);
    const mShell = C1.mat(mats, { vc: true, rough: 0.42, metal: 0.03, env: 0.88 });
    const mLimb = C1.mat(mats, { vc: true, rough: 0.56, metal: 0.03, env: 0.65 });
    const mGroove = C1.mat(mats, { color: 0x3f2818, rough: 0.62, metal: 0.0 });
    const mTooth = C1.mat(mats, { color: 0xc7b593, rough: 0.42, metal: 0.03 });
    const mEye = new THREE.MeshBasicMaterial({ color: 0x06080a }), mGlint = new THREE.MeshBasicMaterial({ color: 0xdfe8ee });
    const Y0 = 0.10;
    body.scale.setScalar(L);   // 造型以 L=1 为单位设计，整体按体长缩放

    // 甲壳剖面：z → [半宽 w, 背高 h, 腹深 db]（z=+0.25 前缘，-0.25 后缘）→ 宽 0.72L × 长 0.50L × 高 0.26L
    const WS = [
      [-0.25, 0.145, 0.055, 0.020], [-0.215, 0.225, 0.090, 0.032], [-0.17, 0.297, 0.125, 0.046],
      [-0.11, 0.340, 0.158, 0.058], [-0.04, 0.360, 0.185, 0.068], [0.03, 0.360, 0.190, 0.070],
      [0.09, 0.350, 0.180, 0.062], [0.15, 0.320, 0.150, 0.048], [0.20, 0.265, 0.112, 0.034],
      [0.235, 0.205, 0.080, 0.024], [0.25, 0.145, 0.052, 0.016],
    ];
    const rowAt = (z) => {
      const n = WS.length;
      if (z <= WS[0][0]) return WS[0].slice(1);
      if (z >= WS[n - 1][0]) return WS[n - 1].slice(1);
      let i = 1; while (z > WS[i][0]) i++;
      const a = WS[i - 1], b = WS[i], t = (z - a[0]) / (b[0] - a[0]);
      return [a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t, a[3] + (b[3] - a[3]) * t];
    };
    const surfY = (x, z) => { const r = rowAt(z), u = Math.min(1, Math.abs(x) / Math.max(1e-4, r[0])); return Y0 + r[1] * Math.sqrt(Math.max(0, 1 - u * u)); };

    // ---- 背甲（参数曲面：横截面椭圆，背高腹浅，顶点色：背红褐→侧青褐→腹暗褐，两档斑驳） ----
    {
      const NZ = 27, NP = 30, pos = [], col = [], idx = [];
      for (let i = 0; i < NZ; i++) {
        const z = -0.25 + 0.5 * i / (NZ - 1), r = rowAt(z), w = r[0], h = r[1], db = r[2];
        for (let j = 0; j <= NP; j++) {
          const ph = -Math.PI + j / NP * Math.PI * 2, sp = Math.sin(ph), cp = Math.cos(ph);
          const x = w * sp, y = Y0 + (cp >= 0 ? h : db) * cp;
          pos.push(x, y, z);
          let c = C1.mix(cBelly, cRed, sstep(-0.45, 0.25, cp));
          c = C1.mix(c, cOlive, sstep(0.35, 0.92, Math.abs(sp)) * sstep(-0.15, 0.5, cp) * 0.8);
          let mott = (0.86 + 0.26 * noise2(x * 13 + 2.3, z * 13 + 0.7)) * (0.90 + 0.20 * noise2(x * 31 + 5.1, z * 27 + 1.9));
          mott *= 1 + 0.10 * sstep(0.08, 0.24, z) * (cp > 0 ? 1 : 0.4);   // 前缘偏亮
          col.push(c[0] * mott, c[1] * mott, c[2] * mott);
        }
      }
      const ring = NP + 1;
      for (let i = 0; i < NZ - 1; i++) for (let j = 0; j < NP; j++) {
        const a = i * ring + j, b = a + 1, c = a + ring, d = c + 1;
        idx.push(a, c, b, b, c, d);
      }
      // 前后封口（扇形），避免从前后看进壳里
      const cFront = pos.length / 3; pos.push(0, Y0 + 0.012, 0.251); col.push(cRed[0] * 0.9, cRed[1] * 0.9, cRed[2] * 0.9);
      const cBackC = pos.length / 3; pos.push(0, Y0 + 0.012, -0.251); col.push(cRed[0] * 0.75, cRed[1] * 0.75, cRed[2] * 0.75);
      for (let j = 0; j < NP; j++) {
        idx.push(cFront, (NZ - 1) * ring + j, (NZ - 1) * ring + j + 1);
        idx.push(cBackC, j + 1, j);
      }
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
      g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
      g.setIndex(idx); g.computeVertexNormals();
      C1.put(body, g, mShell);
    }

    // ---- 前侧缘齿（每侧 8 枚，沿前侧缘自前角向后排，扁锥朝外偏前） ----
    {
      const tg = new THREE.ConeGeometry(1, 1, 5); tg.rotateZ(-Math.PI / 2);
      const items = [];
      for (const sd of [-1, 1]) for (let k = 0; k < 8; k++) {
        const z = 0.238 - k * 0.031, w = rowAt(z)[0];
        items.push({ p: [sd * (w + 0.012), Y0 + 0.014, z], r: [0, sd > 0 ? -0.42 : Math.PI + 0.42, sd * -0.06], s: [0.064 - k * 0.002, 0.026, 0.036 - k * 0.0015] });
      }
      body.add(instanced(tg, mTooth, items));
    }

    // ---- 背甲分区浅沟（心/胃区 H 形沟 + 鳃沟 + 后缘沟） ----
    {
      const gs = [];
      const line = (pts) => gs.push(C1.tube(pts.map(p => [p[0], surfY(p[0], p[1]) - 0.001, p[1]]), pts.map(() => 0.005), 4));
      const mid = []; for (let k = 0; k <= 6; k++) mid.push([-0.14 + k * 0.0465, 0.02]);
      line(mid);
      for (const sx of [-1, 1]) {
        const s1 = []; for (let k = 0; k <= 4; k++) s1.push([sx * 0.095, 0.105 - k * 0.033]);
        line(s1);
        const s2 = []; for (let k = 0; k <= 4; k++) s2.push([sx * (0.16 + k * 0.032), 0.075 - k * 0.033]);
        line(s2);
      }
      const back = []; for (let k = 0; k <= 4; k++) back.push([-0.13 + k * 0.065, -0.20 + 0.014 * Math.sin(k / 4 * Math.PI)]);
      line(back);
      C1.put(body, C1.merge(gs), mGroove);
    }

    // ---- 眼柄（细小：柄粗 0.012L、眼径 0.02L）+ 深色小口器（无白团） ----
    {
      const gs = [];
      for (const sd of [-1, 1]) {
        gs.push(T(C1.bone([sd * 0.10, Y0 + 0.075, 0.195], [sd * 0.118, Y0 + 0.150, 0.238], 0.006, 0.005, 6), C1.mix(cOlive, cRed, 0.45)));
      }
      // 口器：三片深褐色小颚足（扁平小片，贴在前缘下方）
      gs.push(T(C1.xform(G5.sphLo, [0, Y0 - 0.045, 0.212], [0.35, 0, 0], [0.040, 0.030, 0.018]), cBrown));
      for (const sd of [-1, 1]) gs.push(T(C1.xform(G5.sphLo, [sd * 0.042, Y0 - 0.040, 0.206], [0.3, sd * 0.35, sd * 0.25], [0.026, 0.036, 0.016]), C1.mix(cBrown, cTip, 0.35)));
      gs.push(T(C1.xform(G5.sphLo, [0, Y0 - 0.052, 0.222], null, [0.010, 0.028, 0.010]), cTip));   // 口缝
      C1.put(body, C1.merge(gs), mLimb);
      for (const sd of [-1, 1]) {
        C1.put(body, C1.xform(G5.sphLo, [sd * 0.120, Y0 + 0.160, 0.246], null, 0.010), mEye);
        C1.put(body, C1.xform(G5.sphLo, [sd * 0.116, Y0 + 0.165, 0.254], null, 0.0034), mGlint);
      }
    }

    // ---- 一对大螯（在身体前方两侧；螯掌饱满 + 固定指 + 上举可动指 → 两指张开成 V 形） ----
    const claws = [];
    for (const sd of [-1, 1]) {
      const hip = [sd * 0.235, 0.075, 0.185], elbow = [sd * 0.335, 0.115, 0.265], wrist = [sd * 0.30, 0.105, 0.345];
      const palmC = [sd * 0.265, 0.10, 0.43];
      const pv = new THREE.Group(); pv.position.set(hip[0], hip[1], hip[2]); body.add(pv);
      const gs = [];
      gs.push(T(C1.bone(hip, elbow, 0.040, 0.032, 7), cLeg0));
      gs.push(T(C1.xform(G5.sphLo, elbow, null, 0.032), cLeg0));
      gs.push(T(C1.bone(elbow, wrist, 0.032, 0.033, 7), cLeg1));
      gs.push(T(C1.xform(G5.sph, palmC, [0.08, -sd * 0.22, 0], [0.066, 0.062, 0.10]), cClaw));      // 螯掌（饱满椭球，长轴沿 z）
      gs.push(T(C1.xform(G5.sphLo, [palmC[0] - sd * 0.010, palmC[1] + 0.028, palmC[2] - 0.02], null, [0.046, 0.046, 0.07]), cClaw));  // 掌部隆起
      // 固定指（下指）：自掌前下缘向前内
      gs.push(T(C1.bone([sd * 0.245, 0.075, 0.50], [sd * 0.215, 0.068, 0.565], 0.030, 0.018, 6), cClaw));
      gs.push(T(C1.bone([sd * 0.215, 0.068, 0.565], [sd * 0.19, 0.072, 0.615], 0.018, 0.005, 6), cTip));
      gs.push(T(C1.xform(G5.sphLo, [sd * 0.248, 0.076, 0.505], null, [0.032, 0.030, 0.032]), cClaw));
      const g = C1.merge(gs); g.translate(-hip[0], -hip[1], -hip[2]);
      C1.put(pv, g, mLimb);
      // 可动指（上指，独立枢轴，张开成 V 形）
      const dp = [sd * 0.243, 0.125, 0.50], dg = new THREE.Group(); dg.position.set(dp[0] - hip[0], dp[1] - hip[1], dp[2] - hip[2]); pv.add(dg);
      const dgs = [
        T(C1.xform(G5.sphLo, [0, 0, 0], null, 0.030), cClaw),
        T(C1.bone([0, 0, 0], [-sd * 0.012, 0.028, 0.062], 0.026, 0.017, 6), cClaw),
        T(C1.bone([-sd * 0.011, 0.030, 0.064], [-sd * 0.026, 0.058, 0.112], 0.017, 0.005, 6), cTip),
      ];
      C1.put(dg, C1.merge(dgs), mLimb);
      claws.push({ arm: pv, dac: dg, sd });
    }

    // ---- 4 对步足（每侧 4 条，扇形外展：前腿前伸、后腿后摆；长节上扬→腕节外折→掌节下折→指节尖触地） ----
    const legs = [];
    const LEGZ = [0.125, 0.045, -0.035, -0.115];
    const LEGA = [0.62, 0.20, -0.22, -0.62];        // 扇展角（前 +，后 -）
    const LEGR = [0.26, 0.34, 0.32, 0.25];          // 横向伸出长度
    for (const sd of [-1, 1]) for (let k = 0; k < 4; k++) {
      const z0 = LEGZ[k], w0 = rowAt(z0)[0];
      const sa = Math.sin(LEGA[k]), ca = Math.cos(LEGA[k]);
      const dx = sd * ca, dz = sa, r1 = LEGR[k];
      const P0 = [sd * (w0 * 0.88), Y0 - 0.035, z0];
      const P1 = [P0[0] + dx * r1 * 0.48, Y0 + 0.035, P0[2] + dz * r1 * 0.48];
      const P2 = [P1[0] + dx * r1 * 0.34, Y0 + 0.012, P1[2] + dz * r1 * 0.34];
      const P3 = [P2[0] + dx * r1 * 0.22, Y0 - 0.062, P2[2] + dz * r1 * 0.22];
      const P4 = [P3[0] + dx * r1 * 0.12, Y0 - 0.115, P3[2] + dz * r1 * 0.12];
      const gs = [
        T(C1.bone(P0, P1, 0.040, 0.033, 6), cLeg0),
        T(C1.bone(P1, P2, 0.033, 0.027, 6), cLeg0),
        T(C1.bone(P2, P3, 0.027, 0.019, 6), cLeg1),
        T(C1.bone(P3, P4, 0.019, 0.004, 6), cTip),
        T(C1.xform(G5.sphLo, P1, null, 0.033), cLeg0),
        T(C1.xform(G5.sphLo, P2, null, 0.027), cLeg0),
        T(C1.xform(G5.sphLo, P3, null, 0.019), cLeg1),
      ];
      const g = C1.merge(gs); g.translate(-P0[0], -P0[1], -P0[2]);
      const pv = new THREE.Group(); pv.position.set(P0[0], P0[1], P0[2]); body.add(pv);
      C1.put(pv, g, mLimb);
      legs.push({ g: pv, sd, k });
    }

    const anim = (t, phase) => {
      legs.forEach(l => {
        const s = Math.sin(t * 4.6 + l.k * 1.35 + (l.sd > 0 ? 0 : Math.PI) + phase);
        l.g.rotation.z = l.sd * s * 0.05;
        l.g.rotation.y = l.sd * Math.sin(t * 4.6 + l.k * 1.35 + (l.sd > 0 ? 0 : Math.PI) + phase + 1.2) * 0.06;
      });
      claws.forEach((c, i) => {
        c.arm.rotation.x = Math.sin(t * 1.5 + phase + i * 1.7) * 0.05;
        c.arm.rotation.y = Math.sin(t * 1.1 + phase + i) * 0.04;
        c.dac.rotation.x = 0.02 + 0.06 * (0.5 + 0.5 * Math.sin(t * 2.1 + phase + i * 2.1));
      });
    };
    return { root, body, tail: null, fins: [], mats, len: L, H: L * 0.34, W: L * 1.5, anim };
  }
  function buildOctopus(sp) {
    // 章鱼：圆鼓囊袋状外套膜（后端圆，背在头后）+ 头区与两眼（突出：虹膜+横裂瞳孔）+ 8 条细长弯曲腕自口周放射（粗细/长短不一，腕内侧吸盘列可见）+ 红褐斑驳体色；腕缓慢摆动
    const L = sp.len;
    const root = new THREE.Group(), body = new THREE.Group(); root.add(body);
    body.scale.setScalar(L);
    const mats = [];
    const HX = C1.hex;
    const cSkin = HX(0x8e4034), cPale = HX(0xd9b39b), cArm = HX(0x9a4a3a), cInner = HX(0xe6c8b6), cDark = HX(0x54241f);
    const mSkin = C1.mat(mats, { vc: true, rough: 0.50, metal: 0.02, env: 0.72 });
    const mArm = C1.mat(mats, { vc: true, rough: 0.50, metal: 0.02, env: 0.78 });
    const mSuck = C1.mat(mats, { color: 0xecd9cd, rough: 0.60, metal: 0.0, side: THREE.DoubleSide, env: 0.65 });
    const mIris = C1.mat(mats, { color: 0xd9b25c, rough: 0.28, metal: 0.1 });
    const mBall = new THREE.MeshBasicMaterial({ color: 0x0b0c0e }), mPupil = new THREE.MeshBasicMaterial({ color: 0x030405 });

    // ---- 外套膜（圆鼓囊袋，后端圆；背在头后，略上抬）+ 头区（前下方）----
    const ctrl = [
      [-0.335, 0.004, 0.064], [-0.328, 0.062, 0.064], [-0.310, 0.122, 0.060], [-0.280, 0.180, 0.055], [-0.240, 0.220, 0.050],
      [-0.195, 0.240, 0.044], [-0.150, 0.243, 0.036], [-0.105, 0.232, 0.026], [-0.068, 0.204, 0.016], [-0.038, 0.176, 0.008],
      [0.0, 0.166, 0.004], [0.04, 0.170, 0.002], [0.08, 0.158, -0.002], [0.115, 0.128, -0.006], [0.145, 0.090, -0.010], [0.16, 0.045, -0.012],
    ];
    const prof = C1.smoothProf(ctrl, 3);
    const skinCol = (x, y, z) => {
      // 三档斑驳：大块浅斑 + 中频暗斑 + 细颗粒
      const n1 = noise2(x * 7.5 + 2.3, y * 6.0 + z * 4.5 + 0.7);
      const n2 = noise2(x * 19 + 5.1, (y - z) * 14 + 1.3);
      const n3 = noise2(x * 47 + 1.9, (y + z) * 37 + 4.1);
      let c = C1.mix(cSkin, cPale, sstep(0.52, 0.80, n1) * 0.85);
      c = C1.mix(c, cDark, sstep(0.55, 0.85, n2) * 0.55);
      c = C1.mix(c, C1.mix(cSkin, cDark, 0.5), sstep(0.60, 0.90, n3) * 0.40);
      c = C1.mix(c, cPale, sstep(0.02, -0.20, y) * 0.35);   // 下缘偏浅
      const m = 0.90 + 0.18 * n2;
      return [c[0] * m, c[1] * m, c[2] * m];
    };
    {
      const g = C1.lathe(prof, 30, { sz: 0.95 });
      C1.paint(g, (x, y, z) => skinCol(x, y, z));
      C1.put(body, g, mSkin);
      // 眼上方的皮肤隆起（左右）
      for (const sd of [-1, 1]) {
        const eg = C1.paint(C1.xform(G5.sph, [0.04, 0.090, sd * 0.098], null, [0.082, 0.078, 0.066]), (x, y, z) => skinCol(x, y, z));
        C1.put(body, eg, mSkin);
      }
    }

    // ---- 两眼（突出：黑眼球 + 金色虹膜 + 横裂瞳孔）----
    for (const sd of [-1, 1]) {
      C1.put(body, C1.xform(G5.sph, [0.048, 0.096, sd * 0.140], null, 0.046), mBall);
      C1.put(body, C1.xform(G5.sph, [0.052, 0.097, sd * 0.174], null, [0.032, 0.030, 0.014]), mIris);
      C1.put(body, C1.xform(G5.sphLo, [0.058, 0.097, sd * 0.188], null, [0.024, 0.007, 0.006]), mPupil);
    }

    // ---- 8 条腕（自口周放射；细长、弯曲、长短不一；每条：根部粗→细尖，前伸外展后回弯下垂，横向 S 弯 + 垂向波动）----
    const arms = [];
    const RING_X = 0.085;
    const LENS = [0.78, 1.00, 0.86, 0.94, 0.72, 0.98, 0.90, 0.82];   // 长短不一
    for (let i = 0; i < 8; i++) {
      const a = i / 8 * Math.PI * 2 + Math.PI / 8;
      const ry = Math.cos(a), rz = Math.sin(a), ty = -rz, tz = ry;      // 径向 r̂=(0,ry,rz)，切向 t̂
      const La = 0.55 + 0.55 * LENS[i];                                 // 腕长 0.95 ~ 1.10
      const base = [RING_X, 0.004 + ry * 0.070, rz * 0.086];
      const reach = (s) => La * (0.82 * s - 0.26 * s * s);
      const fwd = (s) => La * (0.52 * s - 0.50 * s * s);
      const drop = (s) => -La * (0.14 * s + 0.16 * s * s);
      const sw = (s) => La * (0.16 * Math.sin(4.6 * s + i * 1.31) - 0.10 * Math.sin(i * 1.31)) * s;
      const at = (s) => {
        const rp = 0.086 + reach(s), w = sw(s);
        return [RING_X + fwd(s),
          0.004 + ry * (0.070 + (rp - 0.086) * 0.80) + ty * w + drop(s) + 0.05 * La * Math.sin(3.4 * s + i * 2.1) * s,
          rz * rp + tz * w];
      };
      const radAt = (s) => 0.005 + 0.026 * Math.pow(1 - s, 1.1) + 0.004 * (1 - s);
      const col = (s, ang, x, y, z, nx, ny, nz) => {
        const inner = Math.max(0, -(nx * ry + nz * rz));              // 朝身体轴的一侧略浅
        let c = C1.mix(cArm, cInner, sstep(0.15, 0.8, inner) * sstep(0.20, 0.55, s) * 0.75);
        const n = noise2(x * 16 + i * 3.7, z * 16 + y * 13);
        c = C1.mix(c, cPale, sstep(0.55, 0.82, n) * 0.5);
        c = C1.mix(c, cDark, sstep(0.60, 0.90, noise2(x * 34 + i, y * 30 + z * 24)) * 0.35);
        return c;
      };
      const NS = 14, pts = [], rad = [];
      for (let k = 0; k <= NS; k++) { const s = k / NS; pts.push(at(s)); rad.push(radAt(s)); }
      const g = C1.tube(pts, rad, 7, { color: col });
      g.translate(-base[0], -base[1], -base[2]);
      const pv = new THREE.Group(); pv.position.set(base[0], base[1], base[2]); body.add(pv);
      C1.put(pv, g, mArm);
      // 吸盘列（腕内侧：沿曲率凹侧排布，浅色小圆盘，instanced）
      const items = [], up = new THREE.Vector3(0, 0, 1), nrm = new THREE.Vector3();
      for (let k = 0; k < 14; k++) {
        const s = 0.08 + k * 0.062;
        if (s > 0.965) break;
        const P = at(s), P1 = at(Math.min(1, s + 0.02)), P0 = at(Math.max(0, s - 0.02));
        // 腕内侧 ≈ 二阶导的负方向（曲线凹侧）；退化时退回朝轴心
        const ddx = P1[0] - 2 * P[0] + P0[0], ddy = P1[1] - 2 * P[1] + P0[1], ddz = P1[2] - 2 * P[2] + P0[2];
        nrm.set(-ddx, -ddy * 0.35, -ddz);
        if (nrm.lengthSq() < 1e-12) nrm.set(-ry * 0.3, -0.8, -rz * 0.3);
        nrm.normalize();
        const rs = radAt(s), sr = Math.min(0.0135, rs * 0.62);
        const e = new THREE.Euler().setFromQuaternion(new THREE.Quaternion().setFromUnitVectors(up, nrm));
        items.push({ p: [P[0] - base[0] + nrm.x * (rs * 0.92 + 0.001), P[1] - base[1] + nrm.y * (rs * 0.92 + 0.001), P[2] - base[2] + nrm.z * (rs * 0.92 + 0.001)], r: [e.x, e.y, e.z], s: [sr, sr, 1] });
      }
      pv.add(instanced(new THREE.CircleGeometry(1, 7), mSuck, items));
      arms.push({ pv, i });
    }

    const anim = (t, phase) => {
      arms.forEach(ar => {
        const s = Math.sin(t * 0.80 + ar.i * 0.8 + phase), c2 = Math.cos(t * 0.65 + ar.i * 1.1 + phase);
        ar.pv.rotation.z = s * 0.10;
        ar.pv.rotation.y = c2 * 0.09;
        ar.pv.rotation.x = Math.sin(t * 0.55 + ar.i * 2.0 + phase) * 0.05;
      });
    };
    return { root, body, tail: null, fins: [], mats, len: L, H: L * 0.85, W: L * 1.0, anim };
  }
  function buildSquid(sp) {
    // 鱿鱼：长锥形外套膜（后端尖）+ 尾部两侧菱形游动鳍；头 + 两只大眼（银蓝虹膜）；8 短腕 + 2 特长触腕（带腕叶）；乳白/淡粉带褐斑、半透明；外套膜脉动喷水
    const L = sp.len;
    const root = new THREE.Group(), body = new THREE.Group(); root.add(body);
    body.scale.setScalar(L);
    const mats = [];
    const HX = C1.hex;
    const cBase = HX(0xf7dbce), cDark = HX(0xd0967e), cSpec = HX(0x7e4436), cArm = HX(0xf6ddd2), cArmIn = HX(0xdca597);
    const mBody = C1.mat(mats, { vc: true, rough: 0.38, metal: 0.02, opacity: 0.94, env: 0.95 });
    const mArm = C1.mat(mats, { vc: true, rough: 0.44, metal: 0.02, opacity: 0.95, env: 0.85 });
    const mFin = C1.mat(mats, { color: 0xe9d2c8, rough: 0.46, metal: 0.0, opacity: 0.9, side: THREE.DoubleSide, env: 0.8 });
    const mIris = C1.mat(mats, { color: 0xb9d0dc, rough: 0.18, metal: 0.25, env: 1.0 });
    const mPupil = new THREE.MeshBasicMaterial({ color: 0x04060a }), mGlint = new THREE.MeshBasicMaterial({ color: 0xeaf2f6 });
    const bodyCol = (x, y, z, nrm) => {
      const n = noise2(x * 26 + 1.9, y * 20 + z * 18 + 0.4), n2 = noise2(x * 11 + 4.3, y * 9 + 2.2);
      let c = C1.mix(cBase, cDark, 0.15 + 0.5 * sstep(-0.08, 0.1, y));
      c = C1.mix(c, cSpec, sstep(0.5, 0.74, n) * (0.6 + 0.35 * n2));
      const v = 0.94 + 0.1 * n2;
      return [c[0] * v, c[1] * v, c[2] * v];
    };

    // ---- 外套膜（锥形，后端尖；挂在 mg 组上做脉动：开口端固定，尖端伸缩） ----
    const mg = new THREE.Group(); mg.position.set(0.04, 0, 0); body.add(mg);
    {
      const prof = [[-0.52, 0.004, 0], [-0.48, 0.022, 0], [-0.42, 0.05, 0], [-0.34, 0.08, 0], [-0.26, 0.1, 0], [-0.18, 0.112, 0], [-0.1, 0.118, 0], [-0.04, 0.114, 0], [0.0, 0.104, 0]];
      const g = C1.lathe(prof, 16, { sz: 0.96 });
      C1.paint(g, (x, y, z) => bodyCol(x, y, z));
      g.translate(-0.04, 0, 0);
      C1.put(mg, g, mBody);
    }

    // ---- 菱形游动鳍（尾部两侧，水平） ----
    {
      const fgRaw = shapeG([[0.0, 0.015], [-0.06, 0.11], [-0.15, 0.155], [-0.235, 0.06], [-0.25, 0.0], [-0.07, 0.0]], 'x');
      const fg = fgRaw.clone().rotateX(-Math.PI / 2);
      for (const sd of [-1, 1]) {
        const f = C1.put(body, fg, mFin);
        f.position.set(-0.25, 0, 0); f.scale.set(0.95, 1, sd * 1.05);
      }
    }

    // ---- 头 ----
    {
      const hg = new THREE.SphereGeometry(1, 14, 10);
      C1.paint(hg, (x, y, z) => bodyCol(x * 0.1 + 0.085, y * 0.09, z * 0.1));
      const h = C1.put(body, hg, mBody); h.position.set(0.085, 0, 0); h.scale.set(0.1, 0.09, 0.1);
    }

    // ---- 两只大眼（银蓝虹膜 + 横暗瞳 + 高光） ----
    for (const sd of [-1, 1]) {
      C1.put(body, C1.xform(G5.sph, [0.098, 0.014, sd * 0.086], null, [0.064, 0.066, 0.056]), mIris);
      C1.put(body, C1.xform(G5.sphLo, [0.108, 0.014, sd * 0.132], null, [0.03, 0.013, 0.012]), mPupil);
      C1.put(body, C1.xform(G5.sphLo, [0.09, 0.036, sd * 0.134], null, 0.009), mGlint);
    }

    // ---- 8 条短腕（口周辐射，前伸，末端微弯） ----
    const pivots = [];
    for (let i = 0; i < 8; i++) {
      const a = i / 8 * Math.PI * 2 + Math.PI / 8, ry = Math.cos(a), rz = Math.sin(a), ty = -rz, tz = ry;
      const base = [0.152, ry * 0.045, rz * 0.045];
      const lenF = 0.88 + 0.2 * ((i * 29) % 5) / 5;
      const at = (s) => {
        const rr = 0.045 + (0.085 * Math.sin(Math.min(1, s * 1.1) * Math.PI / 2) + 0.02 * s) * lenF + 0.02 * Math.sin(s * 3 + i) * s;
        return [0.152 + 0.215 * lenF * (s - 0.18 * s * s), base[1] + ry * (rr - 0.045) + ty * 0.025 * Math.sin(s * 2.4 + i * 1.3) - 0.035 * Math.pow(s, 1.6), base[2] + rz * (rr - 0.045) + tz * 0.025 * Math.sin(s * 2.4 + i * 1.3)];
      };
      const NS = 6, pts = [], rad = [];
      for (let k = 0; k <= NS; k++) { const s = k / NS; pts.push(at(s)); rad.push(0.005 + 0.02 * Math.pow(1 - s, 0.95)); }
      const col = (s, ang, x, y, z, nx, ny, nz) => {
        const inner = Math.max(0, -(nx * ry + nz * rz));
        let c = C1.mix(cArm, cArmIn, sstep(0.3, 0.9, inner) * 0.7);
        c = C1.mix(c, cSpec, sstep(0.62, 0.82, noise2(x * 24 + i, y * 20 + z * 20)) * 0.6);
        return c;
      };
      const g = C1.tube(pts, rad, 6, { color: col });
      g.translate(-base[0], -base[1], -base[2]);
      const pv = new THREE.Group(); pv.position.set(base[0], base[1], base[2]); body.add(pv);
      C1.put(pv, g, mArm); pivots.push({ pv, i, ry, rz });
    }

    // ---- 2 条特长触腕（带腕叶，末端膨大） ----
    for (const sd of [-1, 1]) {
      const base = [0.156, -0.03, sd * 0.03];
      const at = (s) => [0.156 + 0.4 * (s - 0.05 * s * s), -0.03 - 0.055 * s + 0.03 * Math.sin(s * Math.PI), sd * (0.03 + 0.06 * s + 0.035 * Math.sin(s * 2.2))];
      const radAt = (s) => 0.006 + 0.013 * (1 - 0.6 * s) + 0.023 * Math.exp(-Math.pow((s - 0.86) / 0.065, 2));
      const NS = 15, pts = [], rad = [];
      for (let k = 0; k <= NS; k++) { const s = k / NS; pts.push(at(s)); rad.push(radAt(s)); }
      const col = (s, ang, x, y, z, nx, ny, nz) => {
        let c = C1.mix(cArm, cArmIn, 0.35);
        c = C1.mix(c, HX(0xd9a898), sstep(0.62, 0.82, noise2(x * 24 + sd, z * 20)) * 0.5);
        return C1.mix(c, cSpec, sstep(0.74, 0.95, s) * 0.35);
      };
      const g = C1.tube(pts, rad, 6, { color: col });
      g.translate(-base[0], -base[1], -base[2]);
      const pv = new THREE.Group(); pv.position.set(base[0], base[1], base[2]); body.add(pv);
      C1.put(pv, g, mArm); pivots.push({ pv, sd, tent: true });
    }

    const anim = (t, phase) => {
      const s = Math.sin(t * 2.3 + phase);
      mg.scale.set(1 - 0.07 * s, 1 + 0.085 * s, 1 + 0.085 * s);      // 外套膜脉动（喷水）
      for (const p of pivots) {
        if (p.tent) { p.pv.rotation.y = Math.sin(t * 1.3 + phase + p.sd) * 0.07; p.pv.rotation.z = p.sd * 0.02 + Math.sin(t * 1.7 + phase) * 0.04; }
        else { p.pv.rotation.z = Math.sin(t * 1.9 + p.i * 0.9 + phase) * 0.07; p.pv.rotation.y = Math.cos(t * 1.5 + p.i * 0.7 + phase) * 0.06; }
      }
    };
    return { root, body, tail: null, fins: [], mats, len: L, H: L * 0.25, W: L * 0.34, anim };
  }
  function buildSeahorse(sp) {
    // 海马：直立姿态（头向前弯 90°）+ 管状长吻 + 头顶冠 + 圆眼；躯干环状骨板、腹部膨大；5+ 节卷尾向腹侧卷曲；小透明背鳍快速扇动；黄橙带深浅环带
    const L = sp.len;
    const root = new THREE.Group(), body = new THREE.Group(); root.add(body);
    body.scale.setScalar(L);
    const mats = [];
    const HX = C1.hex;
    const cBase = HX(0xe8a63e), cDark = HX(0xa2612a), cBelly = HX(0xf6df9e), cHead = HX(0xd98f34);
    const mSkin = C1.mat(mats, { vc: true, rough: 0.52, metal: 0.03, env: 0.75 });
    const mCor = C1.mat(mats, { color: 0xb0702a, rough: 0.5, metal: 0.03 });
    const mFin = C1.mat(mats, { color: 0xf2c473, map: FIN_TEX, rough: 0.5, metal: 0.0, opacity: 0.66, side: THREE.DoubleSide, env: 0.7 });
    const mEye = new THREE.MeshBasicMaterial({ color: 0x08090b }), mIris = C1.mat(mats, { color: 0xd9a84a, rough: 0.3, metal: 0.1 }), mGlint = new THREE.MeshBasicMaterial({ color: 0xf0f4f6 });

    // 脊柱控制点 [x, y, 半径]：吻尖 → 头 → 颈 → 躯干（腹膨大）→ 卷尾（向腹侧 +x 卷曲）
    const CP = [
      [0.345, 0.322, 0.019], [0.325, 0.331, 0.014], [0.25, 0.352, 0.018], [0.185, 0.374, 0.026], [0.13, 0.386, 0.05], [0.06, 0.398, 0.072],
      [-0.02, 0.385, 0.072], [-0.045, 0.34, 0.048], [-0.045, 0.28, 0.042], [-0.05, 0.22, 0.062], [-0.04, 0.16, 0.085], [-0.02, 0.09, 0.092],
      [0.005, 0.03, 0.082], [0.01, -0.03, 0.062], [0.0, -0.09, 0.048], [-0.005, -0.15, 0.04], [0.0, -0.21, 0.034], [0.02, -0.265, 0.029],
      [0.06, -0.30, 0.025], [0.105, -0.30, 0.021], [0.135, -0.265, 0.018], [0.13, -0.225, 0.015], [0.105, -0.20, 0.012], [0.075, -0.21, 0.01],
      [0.06, -0.24, 0.007], [0.07, -0.265, 0.004],
    ];
    const curve = new THREE.CatmullRomCurve3(CP.map(p => new THREE.Vector3(p[0], p[1], 0)), false, 'centripetal');
    const radAt = (t) => {
      const u = Math.max(0, Math.min(CP.length - 1 - 1e-6, t * (CP.length - 1))), i = Math.floor(u), f = u - i;
      return CP[i][2] + (CP[i + 1][2] - CP[i][2]) * f;
    };
    const RINGS = 15;
    const ridge = (s) => Math.sin((s - 0.2) / 0.8 * Math.PI * 2 * RINGS);
    const mask = (s) => sstep(0.2, 0.28, s) * (1 - 0.45 * sstep(0.95, 1.0, s));

    // ---- 身体（变径管，躯干/尾部带环状骨板起伏；顶点色：黄橙 + 深浅环带 + 浅腹） ----
    {
      const N = 54, pts = [], rad = [];
      for (let k = 0; k < N; k++) {
        const s = k / (N - 1), P = curve.getPoint(s);
        pts.push([P.x, P.y, 0]);
        rad.push(radAt(s) * (1 + 0.055 * ridge(s) * mask(s) * sstep(0.02, 0.1, radAt(s))));
      }
      const col = (s, ang, x, y, z, nx, ny, nz) => {
        const rg = ridge(s), mk = mask(s);
        let c = C1.mix(cBase, cHead, (1 - sstep(0.12, 0.3, s)) * 0.7 + sstep(0.6, 0.8, s) * 0.45);
        c = C1.mix(c, cDark, sstep(0.05, 0.7, -rg) * 0.62 * mk);                          // 环带（沟处深）
        const belly = Math.max(0, nx) * sstep(0.25, 0.34, s) * (1 - sstep(0.64, 0.72, s));
        c = C1.mix(c, cBelly, belly * 0.8);                                               // 膨大腹部浅色
        const n = noise2(x * 15 + 0.7, y * 15 + 1.3);
        c = C1.mix(c, cDark, sstep(0.6, 0.86, n) * 0.3);
        return [c[0] * (0.94 + 0.1 * n), c[1] * (0.94 + 0.1 * n), c[2] * (0.94 + 0.1 * n)];
      };
      C1.put(body, C1.tube(pts, rad, 10, { color: col }), mSkin);
    }

    // ---- 头顶冠（小锥 + 3 个棘）+ 颊棘 ----
    {
      const gs = [
        C1.xform(G5.cone, [-0.015, 0.465, 0], [0, 0, 0.3], [0.026, 0.075, 0.03]),
        C1.xform(G5.cone, [-0.045, 0.452, 0.018], [0.2, 0, 0.7], [0.014, 0.045, 0.014]),
        C1.xform(G5.cone, [-0.045, 0.452, -0.018], [-0.2, 0, 0.7], [0.014, 0.045, 0.014]),
        C1.xform(G5.cone, [0.01, 0.462, 0], [0, 0, -0.25], [0.014, 0.04, 0.014]),
      ];
      C1.put(body, C1.merge(gs), mCor);
    }

    // ---- 眼（圆眼，位于头侧） ----
    for (const sd of [-1, 1]) {
      C1.put(body, C1.xform(G5.sphLo, [0.107, 0.392, sd * 0.045], null, 0.031), mEye);
      C1.put(body, C1.xform(G5.sphLo, [0.109, 0.392, sd * 0.057], null, [0.023, 0.023, 0.012]), mIris);
      C1.put(body, C1.xform(G5.sphLo, [0.111, 0.392, sd * 0.066], null, [0.012, 0.012, 0.007]), mEye);
      C1.put(body, C1.xform(G5.sphLo, [0.117, 0.401, sd * 0.068], null, 0.004), mGlint);
    }

    // ---- 背鳍（小而透明，挂在枢轴上快速扇动；位于躯干背面） ----
    const dfinP = new THREE.Group(); dfinP.position.set(-0.078, 0.115, 0); body.add(dfinP);
    {
      const dg = shapeG([[0, 0.5], [0, -0.5], [-0.42, -0.46], [-0.82, -0.18], [-1.0, 0.04], [-0.8, 0.34], [-0.42, 0.5]], 'x');
      const f = C1.put(dfinP, dg, mFin); f.scale.set(0.115, 0.16, 1); f.rotation.z = 0.1;
    }

    // ---- 胸鳍（头后两侧，小透明，慢速轻扇） ----
    const pfins = [];
    {
      const pg = shapeG([[0, 0.4], [0, -0.4], [-0.5, -0.3], [-0.95, 0.05], [-0.5, 0.32]], 'x');
      for (const sd of [-1, 1]) {
        const pv = new THREE.Group(); pv.position.set(0.03, 0.318, sd * 0.04); pv.rotation.y = sd * 0.9;
        const f = C1.put(pv, pg, mFin); f.scale.set(0.055, 0.06, 1);
        body.add(pv); pfins.push({ pv, sd });
      }
    }

    const anim = (t, phase) => {
      dfinP.rotation.y = Math.sin(t * 15 + phase) * 0.55;                 // 背鳍快速扇动
      pfins.forEach(p => { p.pv.rotation.y = p.sd * (0.9 + 0.35 * Math.sin(t * 9 + phase + p.sd)); });
      body.rotation.z = Math.sin(t * 1.2 + phase) * 0.03;
    };
    return { root, body, tail: null, fins: [], mats, len: L, H: L * 0.82, W: L * 0.4, anim };
  }
  function buildShrimp(sp) {
    // 虾：细长虾形（头胸甲 + 6 腹节呈弧形）+ 额剑前刺 + 两对长触须 + 尾扇（尾肢+尾节）+ 腹足（游泳足）+ 半透明淡粉橙 + 眼柄黑眼；游动：尾扇扇动 + 触须摆动
    const L = sp.len;
    const root = new THREE.Group(), body = new THREE.Group(); root.add(body);
    body.scale.setScalar(L);
    const mats = [];
    const HX = C1.hex;
    const cBase = HX(0xf8b090), cDeep = HX(0xd9724e), cSpec = HX(0xb84a32), cPale = HX(0xfbe2d0), cRos = HX(0xcc5c3c);
    const mShell = C1.mat(mats, { vc: true, rough: 0.36, metal: 0.02, opacity: 0.94, env: 0.95 });
    const mThin = C1.mat(mats, { color: 0xe9a78c, rough: 0.44, metal: 0.0, opacity: 0.88, side: THREE.DoubleSide, env: 0.85 });
    const mSwim = C1.mat(mats, { color: 0xf3c4ae, rough: 0.5, metal: 0.0, opacity: 0.82, side: THREE.DoubleSide, env: 0.8 });
    const mEye = new THREE.MeshBasicMaterial({ color: 0x05070a }), mGlint = new THREE.MeshBasicMaterial({ color: 0xe8f0f4 });

    const skinCol = (x, y, z) => {
      const n = noise2(x * 22 + 1.1, y * 20 + z * 16 + 0.5), n2 = noise2(x * 9 + 3.4, y * 8 + 0.8);
      let c = C1.mix(cBase, cDeep, 0.2 + 0.55 * sstep(-0.01, 0.06, y));           // 背侧偏深橙
      c = C1.mix(c, cPale, (1 - sstep(-0.07, -0.01, y)) * 0.5);                     // 腹侧浅
      c = C1.mix(c, cSpec, sstep(0.52, 0.76, n) * (0.5 + 0.4 * n2));                // 橙褐斑
      const v = 0.93 + 0.12 * n2;
      return [c[0] * v, c[1] * v, c[2] * v];
    };

    // ---- 头胸甲（沿 x 车削，侧扁） ----
    {
      const prof = [[-0.01, 0.07, 0.022], [0.03, 0.094, 0.022], [0.08, 0.103, 0.02], [0.14, 0.098, 0.018], [0.2, 0.083, 0.016], [0.25, 0.062, 0.015], [0.29, 0.042, 0.016], [0.315, 0.024, 0.02]];
      const g = C1.lathe(prof, 14, { sz: 0.8 });
      C1.paint(g, (x, y, z) => skinCol(x, y, z));
      C1.put(body, g, mShell);
    }

    // ---- 额剑（前刺，微上翘，背缘 3 小齿）+ 触角鳞 ----
    {
      const rg = C1.tube([[0.29, 0.042, 0], [0.35, 0.056, 0], [0.43, 0.068, 0], [0.5, 0.075, 0]], [0.024, 0.016, 0.008, 0.002], 5,
        { color: (s) => C1.mix(cRos, cDeep, s * 0.6) });
      C1.put(body, rg, mShell);
      const tg = [];
      for (let k = 0; k < 3; k++) {
        const x = 0.335 + k * 0.04, y = 0.056 + k * 0.011;
        tg.push(C1.tint(C1.xform(G5.cone, [x, y + 0.012, 0], [0, 0, -0.35], [0.008, 0.024 - k * 0.004, 0.006]), cRos));
      }
      C1.put(body, C1.merge(tg), mShell);
    }

    // ---- 6 腹节（沿弧线排列，后缘略收 → 分节感；顶点色） ----
    const SP = [[0.0, 0.022, 0.088], [-0.075, 0.016, 0.082], [-0.14, 0.004, 0.076], [-0.2, -0.016, 0.068], [-0.255, -0.04, 0.059], [-0.305, -0.066, 0.048], [-0.345, -0.085, 0.034]];
    {
      const gs = [];
      for (let i = 0; i < 6; i++) {
        const a = SP[i], b = SP[i + 1];
        const g = C1.bone([a[0], a[1], 0], [b[0] + 0.004, b[1], 0], a[2] * 1.03, b[2] * 0.96, 10);
        C1.tint(g, C1.mix(cBase, cDeep, 0.25 + 0.1 * (i % 2)));
        // 后缘暗线（体节间阴影）
        gs.push(C1.xform(C1.tint(C1.bone([b[0] + 0.002, b[1], 0], [b[0] - 0.012, b[1] + (b[1] - a[1]) * 0.1, 0], b[2] * 0.99, b[2] * 0.8, 10), cDeep), null, null, null));
        gs.push(g);
      }
      const g = C1.merge(gs);
      g.scale(1, 1, 0.84);                                                        // 侧扁
      const pa = g.attributes.position, ca = g.attributes.color;
      for (let i = 0; i < ca.count; i++) {
        const n = 0.9 + 0.16 * noise2(pa.getX(i) * 20 + 2.2, pa.getY(i) * 18 + 0.3);
        ca.setXYZ(i, ca.getX(i) * n, ca.getY(i) * n, ca.getZ(i) * n);
      }
      C1.put(body, g, mShell);
    }

    // ---- 腹足（5 对游泳足，半透明小扇，挂在腹节下方） ----
    {
      const sg = new THREE.SphereGeometry(1, 6, 4);
      const items = [];
      for (let i = 1; i <= 5; i++) {
        const a = SP[i], r = a[2] * 0.84;
        for (const sd of [-1, 1]) items.push({ p: [a[0] - 0.005, a[1] - r - 0.012, sd * 0.022], r: [0, 0, -0.55], s: [0.013, 0.042 - i * 0.004, 0.007] });
      }
      body.add(instanced(sg, mSwim, items));
    }

    // ---- 步足（头胸甲下方 4 对细足，折向前下） ----
    {
      const gs = [];
      for (let k = 0; k < 4; k++) for (const sd of [-1, 1]) {
        const x = 0.25 - k * 0.05, z = sd * 0.035;
        gs.push(C1.tint(C1.bone([x, 0.005, z], [x + 0.045, -0.055, z + sd * 0.03], 0.009, 0.006, 5), cDeep));
        gs.push(C1.tint(C1.bone([x + 0.045, -0.055, z + sd * 0.03], [x + 0.085, -0.115 - k * 0.005, z + sd * 0.025], 0.006, 0.0025, 5), cRos));
      }
      C1.put(body, C1.merge(gs), mShell);
    }

    // ---- 眼柄 + 黑眼 ----
    for (const sd of [-1, 1]) {
      C1.put(body, C1.xform(C1.tint(C1.bone([0.3, 0.045, sd * 0.032], [0.33, 0.074, sd * 0.058], 0.013, 0.011, 6), cDeep), null, null, null), mShell);
      C1.put(body, C1.xform(G5.sphLo, [0.336, 0.08, sd * 0.062], null, 0.029), mEye);
      C1.put(body, C1.xform(G5.sphLo, [0.347, 0.09, sd * 0.075], null, 0.006), mGlint);
    }

    // ---- 两对长触须（挂枢轴摆动） ----
    const ants = [];
    for (const sd of [-1, 1]) {
      // 长鞭状触角：前伸后扫过体背
      const base1 = [0.3, 0.032, sd * 0.036];
      const p1 = [[0.3, 0.032, sd * 0.036], [0.4, 0.07, sd * 0.07], [0.47, 0.105, sd * 0.12], [0.43, 0.14, sd * 0.18], [0.29, 0.145, sd * 0.22], [0.09, 0.115, sd * 0.24], [-0.09, 0.075, sd * 0.25]];
      const g1 = C1.tube(p1, [0.008, 0.007, 0.0065, 0.006, 0.005, 0.0035, 0.0015], 5);
      g1.translate(-base1[0], -base1[1], -base1[2]);
      const pv1 = new THREE.Group(); pv1.position.set(base1[0], base1[1], base1[2]); body.add(pv1);
      C1.put(pv1, g1, mThin); ants.push({ pv: pv1, sd, k: 1 });
      // 小触角（较短，末端分叉）
      const base2 = [0.3, 0.04, sd * 0.018];
      const gs2 = [];
      const q = [[0.3, 0.04, sd * 0.018], [0.4, 0.07, sd * 0.026], [0.5, 0.088, sd * 0.036], [0.57, 0.086, sd * 0.05]];
      gs2.push(C1.tube(q, [0.006, 0.005, 0.004, 0.0015], 4));
      gs2.push(C1.tube([[0.5, 0.088, sd * 0.036], [0.55, 0.105, sd * 0.06], [0.585, 0.112, sd * 0.085]], [0.004, 0.003, 0.0012], 4, { cap0: false }));
      const g2 = C1.merge(gs2); g2.translate(-base2[0], -base2[1], -base2[2]);
      const pv2 = new THREE.Group(); pv2.position.set(base2[0], base2[1], base2[2]); body.add(pv2);
      C1.put(pv2, g2, mThin); ants.push({ pv: pv2, sd, k: 2 });
    }

    // ---- 尾扇（尾节 + 2 对外侧尾肢，水平展开；挂在尾扇枢轴上） ----
    const fan = new THREE.Group(); fan.position.set(-0.345, -0.085, 0); body.add(fan);
    {
      const blade = shapeG([[0, 0.12], [-0.45, 0.17], [-0.88, 0.11], [-1.0, 0.0], [-0.88, -0.11], [-0.45, -0.17], [0, -0.12]], 'x').rotateX(-Math.PI / 2);
      const add = (rot, sx, sz, px, py) => {
        const m = C1.put(fan, blade, mThin); m.rotation.y = rot; m.scale.set(sx, 1, sz); m.position.set(px, py, 0);
      };
      add(0, 0.125, 0.075, 0.01, 0.0);                    // 尾节（中央）
      for (const sd of [-1, 1]) {
        add(sd * 0.34, 0.135, 0.085, 0.005, 0.004);
        add(sd * 0.72, 0.12, 0.08, -0.02, -0.004);
      }
    }

    const anim = (t, phase) => {
      ants.forEach(a => {
        a.pv.rotation.z = Math.sin(t * 2.6 + phase + a.sd * 0.8) * (a.k === 1 ? 0.07 : 0.11) + (a.k === 2 ? 0.06 : 0);
        a.pv.rotation.y = a.sd * Math.sin(t * 1.9 + phase + a.k) * 0.1;
      });
      fan.rotation.z = Math.sin(t * 6.5 + phase) * 0.2 - 0.04;      // 尾扇扇动
      fan.rotation.x = Math.sin(t * 3.2 + phase) * 0.08;
      body.rotation.z = Math.sin(t * 2.1 + phase) * 0.02;
    };
    return { root, body, tail: null, fins: [], mats, len: L, H: L * 0.3, W: L * 0.5, anim };
  }
  function buildDolphin(sp) {
    // 海豚（宽吻海豚）：流线纺锤体 + 明显圆凸额隆 + 短粗喙（长≈0.065L，基部宽≈0.037L，上下颌带嘴缝）+ 后弯镰形背鳍 + 尖桨胸鳍 + 细尾柄 + 水平实心尾叶
    // 体色：背深灰蓝 → 体侧银灰 → 腹白；多档斑驳 + 浅色抓痕 + 背部深色披风
    const L = sp.len;
    const root = new THREE.Group(), body = new THREE.Group(); root.add(body);
    body.scale.setScalar(L);
    const mats = [];
    const HX = C1.hex;
    const cBack = HX(0x2c4663), cFlank = HX(0x9cb1c0), cBelly = HX(0xf4f7f8), cPale = HX(0xc6d4dc), cFin0 = HX(0x36506a), cFin1 = HX(0x223549), cFinPale = HX(0x8ea2b0);
    // 剖面控制点 [x, r, yc]：尾柄 → 躯干最粗 → 额隆圆凸（头前上方鼓包）→ 喙基台阶 → 短粗喙
    const prof = C1.smoothProf([
      [-0.455, 0.009, 0.016], [-0.44, 0.019, 0.016], [-0.415, 0.028, 0.014], [-0.38, 0.040, 0.012], [-0.33, 0.056, 0.009],
      [-0.26, 0.075, 0.006], [-0.18, 0.094, 0.003], [-0.10, 0.108, 0.001], [-0.02, 0.117, 0.001], [0.06, 0.120, 0.003],
      [0.14, 0.115, 0.007], [0.20, 0.104, 0.012], [0.25, 0.093, 0.018], [0.285, 0.087, 0.028], [0.315, 0.085, 0.046],
      [0.34, 0.080, 0.055], [0.36, 0.069, 0.054], [0.385, 0.050, 0.043], [0.405, 0.039, 0.034], [0.422, 0.030, 0.023],
      [0.438, 0.022, 0.006], [0.447, 0.0185, -0.004], [0.466, 0.017, -0.007], [0.486, 0.0145, -0.009], [0.499, 0.008, -0.010],
    ], 3);
    const at = (x) => {
      if (x <= prof[0][0]) return prof[0].slice(1);
      if (x >= prof[prof.length - 1][0]) return prof[prof.length - 1].slice(1);
      let i = 1; while (x > prof[i][0]) i++;
      const a = prof[i - 1], b = prof[i], t = (x - a[0]) / (b[0] - a[0]);
      return [a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
    };
    const mSkin = C1.mat(mats, { vc: true, rough: 0.30, metal: 0.02, env: 0.95 });
    const mFin = C1.mat(mats, { vc: true, rough: 0.42, metal: 0.02, side: THREE.DoubleSide, env: 0.8 });
    const mFluke = C1.mat(mats, { vc: true, rough: 0.40, metal: 0.02, env: 0.82 });
    const mLine = C1.mat(mats, { color: 0x1c2833, rough: 0.7, metal: 0.0 });
    const mEye = new THREE.MeshBasicMaterial({ color: 0x05070a }), mGlint = new THREE.MeshBasicMaterial({ color: 0xe8f0f6 });

    // ---- 身体（沿 x 车削；顶点色：背灰蓝 → 侧银灰 → 腹白 + 三档斑驳 + 浅色抓痕 + 背部深色披风） ----
    {
      const g = C1.lathe(prof, 30, { sz: 0.94 });
      const scars = [[0.17, 0.40, 0.045, 0.055], [0.04, 0.32, 0.035, 0.060], [-0.13, 0.38, 0.050, 0.050], [0.25, -0.06, 0.045, 0.060], [-0.04, -0.12, 0.035, 0.040], [0.31, 0.28, 0.035, 0.040], [-0.24, 0.30, 0.040, 0.050]];
      C1.paint(g, (x, y, z) => {
        const r = at(x), t = Math.max(-1, Math.min(1, (y - r[1]) / Math.max(1e-4, r[0])));
        const tb = -0.20 + 0.36 * sstep(-0.02, 0.30, x) - 0.08 * sstep(-0.30, -0.455, x);
        let c = C1.mix(cFlank, cBack, sstep(0.06, 0.52, t));
        c = C1.mix(cBelly, c, sstep(tb - 0.12, tb + 0.14, t));
        // 斑驳：大块 / 中频 / 细颗粒 三档
        const a1 = noise2(x * 11 + 3.1, t * 3.6 + 1.7) - 0.5;
        const a2 = noise2(x * 29 + 7.7, t * 10.5 + 2.2) - 0.5;
        const a3 = noise2(x * 61 + 1.3, t * 22 + 5.5) - 0.5;
        const m = 1 + 0.20 * a1 + 0.13 * a2 + 0.07 * a3;
        c = [c[0] * m, c[1] * m, c[2] * m];
        // 背部更深、带深色小斑（披风）
        const cape = sstep(0.45, 1.0, t) * (0.45 + 0.55 * noise2(x * 17 + 9.2, t * 5.5 + 3.1));
        c = C1.mix(c, cFin1, cape * 0.35);
        // 浅色抓痕 / 疤
        for (const sc of scars) {
          const dx = (x - sc[0]) / sc[2], dt = (t - sc[1]) / sc[3], d = Math.sqrt(dx * dx + dt * dt);
          if (d < 1) c = C1.mix(c, cPale, (1 - d) * 0.55 * sstep(-0.2, 0.5, t));
        }
        return c;
      });
      C1.put(body, g, mSkin);
    }

    // ---- 嘴缝（喙两侧：自吻端向后上弯到口角；把上下颌分开）+ 气孔 ----
    {
      const gs = [];
      for (const sd of [-1, 1]) {
        const pts = [];
        for (let k = 0; k <= 7; k++) {
          const x = 0.498 - k * 0.0102, r = at(x);
          const yy = r[1] - 0.34 * r[0] + 0.020 * sstep(0.455, 0.425, x);
          pts.push([x, yy, sd * r[0] * 0.94 * 0.93]);
        }
        gs.push(C1.tube(pts, pts.map(() => 0.0024), 4));
      }
      C1.put(body, C1.merge(gs), mLine);
      // 气孔（额隆后顶的小暗斑）
      const r0 = at(0.315);
      C1.put(body, C1.xform(G5.sphLo, [0.315, r0[1] + r0[0] - 0.003, 0], [0, 0, -0.1], [0.016, 0.0035, 0.008]), mLine);
    }

    // ---- 眼（小，位于口角后上方） ----
    for (const sd of [-1, 1]) {
      const ex = 0.392, r = at(ex);
      const ey = r[1] - 0.14 * r[0], ez = sd * r[0] * 0.94 * 0.985;
      C1.put(body, C1.xform(G5.sphLo, [ex, ey, ez], null, [0.012, 0.011, 0.008]), mEye);
      C1.put(body, C1.xform(G5.sphLo, [ex + 0.006, ey + 0.004, sd * (ez + 0.005)], null, 0.0034), mGlint);
    }

    // ---- 背鳍（后弯镰形，基部宽，高约 0.2L；顶点色：基部深、上缘稍亮） ----
    {
      const dg = shapeG([[0.06, 0], [0.045, 0.22], [0.0, 0.5], [-0.14, 0.76], [-0.34, 0.93], [-0.56, 1.0], [-0.44, 0.82], [-0.4, 0.62], [-0.46, 0.42], [-0.62, 0.22], [-0.82, 0.08], [-1.0, 0]], 'y');
      C1.paint(dg, (x, y, z) => {
        let c = C1.mix(cFin1, cFin0, sstep(0.0, 0.55, y));
        const n = 0.9 + 0.2 * noise2(x * 7 + 2.2, y * 9 + 1.1);
        c = C1.mix(c, cBack, 0.25 * n);
        return [c[0] * n, c[1] * n, c[2] * n];
      });
      const d = C1.put(body, dg, mFin);
      d.position.set(0.03, 0.108, 0); d.scale.set(0.20, 0.20, 1);
    }

    // ---- 胸鳍（尖桨状，挂在枢轴上可微动） ----
    const pects = [];
    {
      const pg = shapeG([[0, 0.2], [0.02, 0.06], [-0.3, -0.06], [-0.72, -0.2], [-1.0, -0.42], [-0.86, -0.52], [-0.5, -0.46], [-0.18, -0.34], [-0.02, -0.2]], 'x');
      C1.paint(pg, (x, y, z) => {
        let c = C1.mix(cFin0, cFin1, sstep(-0.05, 0.2, y) * 0.6);
        c = C1.mix(c, cFinPale, sstep(-0.05, -0.45, x) * 0.35);
        const n = 0.92 + 0.16 * noise2(x * 8 + 1.4, y * 12 + 3.3);
        return [c[0] * n, c[1] * n, c[2] * n];
      });
      for (const sd of [-1, 1]) {
        const pv = new THREE.Group(); pv.position.set(0.25, -0.046, sd * 0.070);
        const bx = sd * 0.30; pv.rotation.x = bx; pv.rotation.y = sd * 0.55; pv.rotation.z = 0.34;
        const m = C1.put(pv, pg, mFin); m.scale.set(0.155, 0.19, 1);
        body.add(pv); pects.push(pv); pv.userData.bx = bx;
      }
    }

    // ---- 尾叶：实心水平桨叶（几何建在局部 XY 平面：X=前后弦、Y=展向、Z=厚度）
    //      update() 把尾枢轴静止置为 rotation.x = π/2 → 水平（Z=厚度对齐世界 Y、Y=展向对齐世界 Z）；
    //      上下拍动加在 rotation.y（Euler XYZ：π/2 之后 rotation.y 即绕世界横轴俯仰），尾叶始终保持水平 ----
    const tail = new THREE.Group(); tail.position.set(-0.415, 0.014, 0);
    {
      const half = [[0.012, 0], [-0.004, 0.034], [-0.03, 0.068], [-0.07, 0.096], [-0.11, 0.110], [-0.125, 0.098], [-0.10, 0.058], [-0.066, 0.024], [-0.04, 0]];
      const all = half.concat(half.slice(1, -1).reverse().map(p => [p[0], -p[1]]));
      const sh = new THREE.Shape(); sh.moveTo(all[0][0], all[0][1]);
      for (let k = 1; k < all.length; k++) sh.lineTo(all[k][0], all[k][1]);
      sh.closePath();
      const fg = new THREE.ExtrudeGeometry(sh, { depth: 0.012, bevelEnabled: true, bevelThickness: 0.004, bevelSize: 0.006, bevelSegments: 2, steps: 1, curveSegments: 1 });
      fg.translate(0, 0, -0.006);          // 厚度居中
      fg.scale(0.95, 0.95, 1);
      C1.paint(fg, (x, y, z) => {
        const k = sstep(0.008, -0.008, z);      // z>0 = 下面（浅）→ z<0 = 上面（深）
        let c = C1.mix(cFinPale, cBack, 0.32 + 0.55 * k);
        const n = 0.90 + 0.20 * noise2(x * 40 + 3.1, y * 40 + 7.7);
        return [c[0] * n, c[1] * n, c[2] * n];
      });
      C1.put(tail, fg, mFluke);
      // 尾柄→尾叶过渡（横向压扁的椭球，注意局部 Z 为厚度方向）
      const stub = C1.paint(C1.xform(G5.sphLo, [0, 0, 0], null, [0.045, 0.034, 0.013]), () => C1.mix(cBack, cFlank, 0.25));
      C1.put(tail, stub, mFin);
    }
    body.add(tail);

    const anim = (t, phase) => {
      const tp = t * (sp.flap || 3.2) * 0.6 + phase;
      // 尾叶上下拍（rotation.y，接在静止 π/2 之后 = 绕横轴俯仰）+ 尾柄滞后的连带波动 + 轻微左右摆
      tail.rotation.x = Math.PI / 2;
      tail.rotation.y = Math.sin(tp) * 0.45 + Math.sin(tp - 0.9) * 0.10;
      tail.rotation.z = Math.sin(tp + 1.3) * 0.06;
      body.rotation.y = -Math.sin(tp - 0.5) * 0.035;
      pects.forEach((p, i) => { p.rotation.x = p.userData.bx + Math.sin(t * 1.5 + phase + i * 2.1) * 0.11; });
    };
    return { root, body, tail, fins: [], mats, len: L, H: L * 0.43, W: L * 0.34, anim };
  }

  // ============================================================ Blender GLB 骨骼鱼（可选加载，不影响未匹配/未加载的鱼种）
  // 34 种带蒙皮的 glb（assets/fish/<kind>.glb，体长≈1.0、头朝 +X）。异步预加载不阻塞开局：
  // 加载成功且开关开启时，spawn() 用 glb 克隆（每条鱼独立骨骼/独立材质）替代程序化 build()；
  // 未加载完 / 加载失败 / 开关关闭 → 继续用原程序化模型（捕食距离、碰撞、经验值等全部不变）。
  // 开关：URL ?glb=0（或 window.DSF_GLB_FISH = false）整体关闭；运行时 DSF.glbFish.setEnabled(false/true)。
  // 进度：window.__glbReady（成功数 0..34）/ __glbFailed / __glbState[kind]='off'|'queued'|'loading'|'ok'|'fail'。
  // v3.9.1 加载优化：① 优先级队列 GLB_PRIORITY（开局形态 + 早期小猎物）先拉，其余按 GLB_KINDS 顺序；
  // ② spawn() 按需插队：spawn 到尚未开始加载的 glb 鱼种 → 立刻插到队首（下一次 glbPump 先拉它）；
  // ③ 手机端默认拉超精简版 assets/fish_xs/<kind>.glb（256 贴图 JPEG，~11MB；失败自动回退 fish_m 512 → fish 1024），
  //    桌面默认 assets/fish_m（512 PNG，~33MB），?lite=0 强制 1024 全量；?lite=1 强制 fish_m；?lite=xs 强制 fish_xs；
  // ④ v6.1 启动优化：fish.js 解析完即开始拉取（不等 main.js 建场景）；前 10 优先鱼并发 2、其余并发 3（去掉 30ms 间隔）；
  //    boot 期间只下载不解析（__glbWake 在 main.js 就绪后放行），避免抢主线程；进度打点 window.__perfT。
  const GLB_KINDS = ['clown', 'tang', 'tuna', 'sardine', 'butterfly', 'angel', 'yellowtail', 'snapper', 'grouper', 'lionfish', 'puffer', 'dolphin', 'shark', 'wrasse', 'parrot', 'triggerfish', 'mahi', 'barracuda', 'golden', 'eel', 'angler', 'sunfish', 'hammerhead', 'whaleshark', 'orca', 'turtle', 'manta', 'stingray', 'jelly', 'octopus', 'squid', 'seahorse', 'crab', 'shrimp', 'swordfish', 'lantern', 'humpback', 'gardeneel'];   // D 组（GP-008）：末尾追加 4 种新鱼（34→38）
  // 优先级：main.js STAGE_SEQ 开局形态（sardine→clown→butterfly→tang→wrasse→yellowtail→snapper→triggerfish…）+ PREY_POOL 早期小猎物（angel/shrimp）
  const GLB_PRIORITY = ['sardine', 'clown', 'butterfly', 'tang', 'yellowtail', 'angel', 'snapper', 'wrasse', 'shrimp', 'triggerfish'];
  const GLB_BASE_FULL = 'assets/fish/', GLB_BASE_LITE = 'assets/fish_m/', GLB_BASE_XS = 'assets/fish_xs/';
  let GLB_BASE = GLB_BASE_FULL;                                 // 当前默认前缀（由 ?lite / 设备决定；失败时逐级回退 fish_xs→fish_m→fish）
  const GLB_BONE_ORDER = ['bone_head', 'spine', 'spine2', 'tailbase', 'tail', 'tailfin'];   // 头 → 尾
  // v4.6 S 形身体行波：头 0.02 → 尾 0.28 rad 向尾端递增；每节相位滞后 0.62 rad（6 节累计 ~3.1 rad ≈ 半波）→ 头尾反相的 S 形
  // r5 连续 S 形行波：骨骼只带「脊柱曲率」分量（头 0.010 → 尾 0.100 rad，每节相位滞后 0.76 rad），
  // 体表位移的主要包络（头 0.02L → 尾柄 0.10L → 尾鳍尖 0.14L）由顶点着色器沿体长连续行波补足 → 骨段之间无折角，波沿体表光滑推进。
  const GLB_BONE_AMP = [0.003, 0.007, 0.012, 0.018, 0.026, 0.034];  // 每根骨骼行波摆幅（rad），头→尾递增（只带脊柱曲率；主体包络由着色器行波承担）
  const GLB_BONE_LAG = 0.76;                                    // 每节相位滞后（rad）：6 节 ≈ 0.87 个波长（λ≈1.2~1.4L）
  const GLB_WAVE_MAX = 4.5;                                     // 身体行波角速度上限（rad/s）：旧版小鱼 7~13 rad/s 摆太快，手机高反射鱼出虚影
  const GLB_TURN_BEND = 0.22;                                   // 转弯弯身：每节最大 0.22 rad（尾端加权，向转弯内侧；m3 0.16→0.22）
  const GLB_TURN_PHASE = 2.6;                                   // 转弯尾相偏：相位偏移 = 弯身角 × 2.6（rad/rad）→ 弯身时尾端滞后于弧线，形成 S 形
  const GLB_WAVE_S = 0.14;                                      // 顶点着色器行波包络尾端幅（体长比例；包络 0.02→0.10(尾柄)→0.14L）
  const GLB_WAVE_K = 5.0;                                       // 顶点行波波数（rad/体长）：k=5 → 波长 2π/5 ≈ 1.26L（要求 1.1~1.4L）
  const GLB_HEAD_A = 0.015;                                     // 头部微反向偏航幅（体长比例，与尾波反相，头保持稳定）
  const GLB_FIN_A = 0.055;                                      // 鳍区顶点驱动幅（glb 单位，× (0.35+0.65·kAmp)；胸鳍前后划 / 背臀鳍顺体波 / 尾鳍边缘滞后）
  const GLB_FIN_RATIO = 0.5;                                    // 胸鳍相位速度 = 体波角速度 × 0.5（胸鳍:尾频 = 1:2）
  const GLB_FIN_IDLE = 1.9;                                     // 停/慢游时胸鳍保底缓慢扇动（rad/s ≈ 0.30Hz；随 spd→1 淡出）
  const GLB_JAW_AMP = { shark: 0.085, hammerhead: 0.085, whaleshark: 0.080, angler: 0.085, barracuda: 0.070, grouper: 0.065, lionfish: 0.062, orca: 0.062 };   // uJaw=1 下颌下移（×体长）；掠食者张大嘴
  const GLB_JAW_AMP_DEF = 0.06;
  const GLB = { tpl: {}, started: false, disabled: false, active: false, queue: [], busy: 0, current: null, activeKinds: [], prioLeft: 0, lite: false, variant: 'full', src: {}, loader: null };
  const _glbQ = new THREE.Quaternion(), _glbWQ = new THREE.Quaternion();
  const _glbUp = new THREE.Vector3(0, 1, 0), _glbSide = new THREE.Vector3(0, 0, 1);

  window.__glbReady = 0;
  window.__glbTotal = GLB_KINDS.length;
  window.__glbFailed = 0;
  window.__glbState = {};
  window.__glbBase = GLB_BASE;
  window.__glbLite = false;
  window.__glbVariant = 'full';
  window.__glbUrls = [];        // 实际 fetch 过的 URL 序列（含回退链），便于自动化核对
  window.__glbQueue = GLB.queue;

  // ---- 启动性能打点（window.__perfT）：t0 由 index.html 首段内联脚本写入；这里补鱼/字节节点 ----
  window.__perfT = window.__perfT || {};
  function perfMark(k) { try { if (window.__perfT && window.__perfT[k] == null) window.__perfT[k] = Math.round(performance.now()); } catch (e) { /* ignore */ } }
  function perfBytes() {
    try {
      let n = 0;
      for (const r of performance.getEntriesByType('resource')) n += (r.transferSize || r.encodedBodySize || 0);
      return n;
    } catch (e) { return 0; }
  }
  // ---- 解析闸门：首屏 boot 期间只并行下载、不抢主线程解析；main.js 就绪后调用 __glbWake() 统一放行（5s 兜底） ----
  let glbGateOpen = false; const glbGateQ = [];
  window.__glbWake = function () {
    if (glbGateOpen) return;
    glbGateOpen = true;
    const q = glbGateQ.splice(0);
    for (const f of q) { try { f(); } catch (e) { /* ignore */ } }
  };
  try { setTimeout(function () { window.__glbWake(); }, 5000); } catch (e) { /* ignore */ }
  function glbAfterBoot(fn) {
    if (glbGateOpen || window.__evo) { fn(); return; }
    glbGateQ.push(fn);
  }

  function glbOn() {
    if (GLB.disabled) return false;
    if (typeof location !== 'undefined' && location.search) {
      const q = new URLSearchParams(location.search).get('glb');
      if (q === '0' || q === 'off' || q === 'false') return false;
    }
    if (window.DSF_GLB_FISH === false || window.DSF_GLB_FISH === 0 || window.DSF_GLB_FISH === '0') return false;
    return !!(window.THREE && THREE.GLTFLoader);
  }

  // 资产档位：?lite=xs(256 JPEG) / ?lite=1(512 PNG) / ?lite=0(1024 全量)；缺省手机→xs，桌面→m
  // 返回 'xs' | 'm' | 'full'（旧 glbLiteWanted 语义保留：非 full 即精简版）
  function glbVariantWanted() {
    try {
      const q = new URLSearchParams(location.search).get('lite');
      if (q === 'xs' || q === '256') return 'xs';
      if (q === '1' || q === 'true' || q === 'on') return 'm';
      if (q === '0' || q === 'false' || q === 'off') return 'full';
    } catch (e) { /* ignore */ }
    const ua = (typeof navigator !== 'undefined' && navigator.userAgent) || '';
    if (/Android|iPhone|iPad|iPod|Mobile|HarmonyOS/i.test(ua)) return 'xs';
    const w = (typeof window !== 'undefined' && (window.innerWidth || (document.documentElement && document.documentElement.clientWidth))) || 0;
    return w > 0 && w < 600 ? 'xs' : 'm';
  }

  // 记录模板：包围盒（缩放到 sp.len 用）、绑定姿势四元数、每根骨骼局部空间里的「世界竖直轴 / 侧向轴」
  function registerGlb(kind, gltf) {
    const src = gltf.scene;
    src.updateMatrixWorld(true);
    let skinned = null;
    const boneByName = {};
    src.traverse(o => {
      if (!skinned && o.isSkinnedMesh) skinned = o;
      if (o.isBone) boneByName[o.name] = o;
    });
    if (!skinned) throw new Error(kind + '.glb: no SkinnedMesh');
    // j1 口裂/下颌变形基准：取「躯干」SkinnedMesh（材质名不以 _fin 结尾）的几何包围盒 → 体长 x0..x1、口裂线高度、半体高。
    // （整场景包围盒含尾鳍/背鳍，x/y 跨度都偏大，不能直接当体轴；鱼形 glb 第 1 个 primitive 是躯干。）
    let bodyBox = null;
    src.traverse(o => {
      if (bodyBox || !o.isSkinnedMesh) return;
      const mm = Array.isArray(o.material) ? o.material[0] : o.material;
      if (mm && /_fin$/i.test(mm.name || '')) return;
      const bg = o.geometry; if (!bg.boundingBox) bg.computeBoundingBox();
      const bb = bg.boundingBox;
      if (bb && isFinite(bb.min.x) && bb.max.x - bb.min.x > 0.05) bodyBox = { x0: bb.min.x, x1: bb.max.x, yc: (bb.min.y + bb.max.y) * 0.5, hh: Math.max(1e-3, (bb.max.y - bb.min.y) * 0.5) };
    });
    const box = new THREE.Box3().setFromObject(src);
    let size = box.getSize(new THREE.Vector3()), center = box.getCenter(new THREE.Vector3());
    if (!(Math.max(size.x, size.y, size.z) > 0.2)) throw new Error(kind + '.glb: bad bbox');
    const bones = [];
    for (const n of GLB_BONE_ORDER) { const b = boneByName[n]; if (b) bones.push(b); }
    const _fishChain = bones.length > 0 && !!boneByName.bone_head && !!boneByName.tailfin;
    if (!bones.length) {   // 非鱼形（海龟/蝠鲼/水母/章鱼…）：用整副骨架的骨骼名，按骨架顺序驱动
      const sb = (skinned.skeleton && skinned.skeleton.bones) || [];
      for (const b of sb) bones.push(b);
      if (!bones.length) { src.traverse(o => { if (o.isBone) bones.push(o); }); }
      bones.sort((p, q) => (p.name < q.name ? -1 : p.name > q.name ? 1 : 0));
    }
    if (!bones.length) throw new Error(kind + '.glb: no bones');
    // ---- 朝向归一（按头→尾骨骼向量判定体长轴；当前 13 个 glb 体长均沿 +X，fixQ 为单位四元数不触发）----
    // 竖立（体长沿 Y）→ 绕 Z ±90°；体长沿 Z → 绕 Y ±90°；头朝 -X → 绕 Y 转 180°；修正后一律头朝 +X、高度沿 Y。
    const _hp = (boneByName.bone_head || bones[0]).getWorldPosition(new THREE.Vector3());
    const _tp = (boneByName.tailfin || bones[bones.length - 1]).getWorldPosition(new THREE.Vector3());
    const hv = _hp.sub(_tp);
    const ax = Math.abs(hv.x), ay = Math.abs(hv.y), az = Math.abs(hv.z);
    const fixQ = new THREE.Quaternion();
    if (ay > ax * 1.2 && ay >= az) fixQ.setFromAxisAngle(_glbSide, hv.y > 0 ? -Math.PI / 2 : Math.PI / 2);    // 竖立：±Y → +X
    else if (az > ax * 1.2 && az > ay) fixQ.setFromAxisAngle(_glbUp, hv.z > 0 ? Math.PI / 2 : -Math.PI / 2);  // 体长沿 Z：±Z → +X
    else if (hv.x < 0) fixQ.setFromAxisAngle(_glbUp, Math.PI);                                                // 头尾反向
    if (!_fishChain) fixQ.identity();   // 非鱼形骨架名不同，不做头尾朝向推断（按导出朝向：头朝 +X）
    const fixInv = fixQ.clone().invert();
    if (Math.abs(fixQ.w) < 0.999999) {        // 仅在有旋转时重算包围盒；无旋转保持原值（现有 13 种数值不变）
      const rb = new THREE.Box3(), cv = new THREE.Vector3();
      for (let i = 0; i < 8; i++) {
        cv.set(i & 1 ? box.max.x : box.min.x, i & 2 ? box.max.y : box.min.y, i & 4 ? box.max.z : box.min.z).applyQuaternion(fixQ);
        rb.expandByPoint(cv);
      }
      size = rb.getSize(size); center = rb.getCenter(center);
    }
    const _upF = _glbUp.clone().applyQuaternion(fixInv), _sideF = _glbSide.clone().applyQuaternion(fixInv);
    const _fwdF = new THREE.Vector3(1, 0, 0).applyQuaternion(fixInv);
    const restQ = [], axisUp = [], axisSide = [], amps = [], lag = [], exoAx = [];
    for (const b of bones) {
      b.getWorldQuaternion(_glbWQ);
      const inv = _glbWQ.clone().invert();
      axisUp.push(_upF.clone().applyQuaternion(inv).normalize());      // 绕它转 = 世界竖直轴左右摆尾（已补偿 fixQ）
      axisSide.push(_sideF.clone().applyQuaternion(inv).normalize());  // 绕它转 = 世界侧向轴上下拍（海豚）
      if (!_fishChain) {   // 异形骨架：记录绕世界 X/Y/Z 轴的骨骼局部轴（同 gltf_preview.html 的 ax.x/y/z）
        exoAx.push({
          x: _fwdF.clone().applyQuaternion(inv).normalize(),
          y: axisUp[axisUp.length - 1],
          z: axisSide[axisSide.length - 1],
        });
      }
      restQ.push(b.quaternion.clone());
      const ord = GLB_BONE_ORDER.indexOf(b.name);
      amps.push(GLB_BONE_AMP[ord >= 0 ? ord : 0]);
      lag.push((ord >= 0 ? ord : 0) * GLB_BONE_LAG);
    }
    // 异形骨架绑定姿势表：g.bone = {name → {bone, restQ, restP, restS, ax}}（模板里存值，克隆体在 buildGlbFish 里重建）
    let exoRest = null;
    if (!_fishChain) {
      exoRest = {};
      for (let i = 0; i < bones.length; i++) {
        const b = bones[i];
        exoRest[b.name] = { restQ: restQ[i].clone(), restP: b.position.clone(), restS: b.scale.clone(), ax: exoAx[i] };
      }
    }
    // m3 真实口部（掠食者）：Blender 在 lo 对象上写 extras.jawline = [zm, slope, rise, x1, xc, L]（glb 模型空间，Y 向上）
    // → 顶点着色器按真实口裂线 zl(x)=zm+slope*(x-x1)+rise*t^1.8 判上下颌（旧版只有 jawGeo 近似横线）
    let jawline = null;
    src.traverse(o => { if (!jawline && o.userData && o.userData.jawline && o.userData.jawline.length >= 6) jawline = o.userData.jawline; });
    src.traverse(o => {
      if (!o.isMesh) return;
      const ms = Array.isArray(o.material) ? o.material : [o.material];
      ms.forEach(m => { if (m && m.isMeshStandardMaterial) m.envMapIntensity = 0.85; });
    });
    GLB.tpl[kind] = { src, size, center, fixQ, boneNames: bones.map(b => b.name), restQ, axisUp, axisSide, amps, lag, exoRest, bodyBox,
      jaw: jawline ? { zm: jawline[0], slope: jawline[1], rise: jawline[2], x1: jawline[3], xc: jawline[4], L: jawline[5] } : null };
  }

  // 简化版 SkeletonUtils.clone：克隆层级后重建每个 SkinnedMesh 的 Skeleton（骨骼指向克隆体、共享 boneInverses），
  // 保证同种多条鱼骨骼互相独立（直接 Object3D.clone 会共享同一副骨架）。
  function cloneSkinned(src) {
    const srcOf = new Map(), cloneOf = new Map();
    const clone = src.clone(true);
    (function pair(a, b) {
      srcOf.set(b, a); cloneOf.set(a, b);
      for (let i = 0; i < a.children.length; i++) pair(a.children[i], b.children[i]);
    })(src, clone);
    clone.traverse(node => {
      if (!node.isSkinnedMesh) return;
      const s = srcOf.get(node);
      node.skeleton = s.skeleton.clone();
      node.bindMatrix.copy(s.bindMatrix);
      node.skeleton.bones = s.skeleton.bones.map(b => cloneOf.get(b) || b);
      node.bind(node.skeleton, node.bindMatrix);
    });
    return clone;
  }

  // 用已加载的 glb 模板造一条鱼；返回与程序化 build() 相同的结构（另带 glb:{bones,restQ,axisUp,axisSide,amps,lag}）
  function buildGlbFish(kind, sp) {
    const tpl = GLB.tpl[kind];
    if (!tpl) return null;
    const L = sp.len;
    const root = new THREE.Group();
    const model = cloneSkinned(tpl.src);
    // 每条鱼独立材质（setFlash 逐条闪烁；贴图/骨骼逆矩阵与模板共享 → remove() 不 dispose 贴图）
    const mats = [];
    let bodyMat = null;
    // 顶点着色器「身体行波」+「鳍区驱动」+「口裂/下颌开合」（只给鱼形 glb 材质注入；异形骨架（海龟/蝠鲼/水母…）不注入）
    // 每帧 uniform 由 wagGlb / driveJaw 写入（g.wave）；每条鱼独立一份 waveU（材质每条鱼 clone → uJaw 互不串改）
    // uJaw：0 = 闭口 → 1 = 大张；jawGeo = (躯干 x0, 躯干长, 口裂线 y, 半体高)（无 jawline 时的兜底）；
    // jawLine = (zm, slope, rise, x1) + jawX = (xc, L)：Blender extras 导出的真实口裂线（U 形：吻端→眼下方口角），
    //   tpl.jaw 为空（旧 glb）→ jawX.y=0 → 走旧 jawGeo 兜底（口裂暗带纯着色照旧）；
    // _jaw（顶点属性 −1 上颌/0 皮肤/+1 下颌：牙与口腔内壁跟随上下颌）、_fin（1 胸 2 腹 3 背 4 臀 5 尾）、_tip（0 鳍根→1 鳍缘）
    const tplJaw = tpl.jaw;
    const _bb = tpl.bodyBox;
    const _jawGeoZ = _bb ? _bb.yc - _bb.hh * 0.20 : tpl.center.y - tpl.size.y * 0.10;
    const waveU = !tpl.exoRest ? {
      phase: { value: 0 }, amp: { value: 0 }, vert: { value: 0 },
      jaw: { value: 0 },
      jawGeo: { value: new THREE.Vector4(
        _bb ? _bb.x0 : tpl.center.x - tpl.size.x * 0.5,
        _bb ? _bb.x1 - _bb.x0 : tpl.size.x,
        _jawGeoZ,
        _bb ? _bb.hh : tpl.size.y * 0.5) },
      jawLine: { value: tplJaw ? new THREE.Vector4(tplJaw.zm, tplJaw.slope, tplJaw.rise, tplJaw.x1)
                               : new THREE.Vector4(_jawGeoZ, 0, 0, _bb ? _bb.x1 : tpl.center.x + tpl.size.x * 0.5) },
      jawX: { value: tplJaw ? new THREE.Vector2(tplJaw.xc, Math.max(1e-4, tplJaw.L)) : new THREE.Vector2(0, 0) },
      jawOpen: { value: Math.max(0.008, (_bb ? _bb.hh : tpl.size.y * 0.5) * 0.11) },
      jawAmp: { value: tpl.size.x * (GLB_JAW_AMP[kind] || GLB_JAW_AMP_DEF) },
      bite: { value: new THREE.Vector3(0, 0, 0) },      // r7 四阶段咬合：x=头部前伸(+)/后仰蓄力(−)，y=喉部/前躯膨大，z=鳃盖外张+胸鳍前展
      fin: { value: new THREE.Vector3(0, 0, 0) },      // x = 鳍幅, y = 鳍相位
      fin: { value: new THREE.Vector3(0, 0, 0) },      // x = 鳍幅, y = 鳍相位（独立时钟）, z = 备用
      // r5：体长 u = (x_head − x)/L（整条鱼模型包围盒 x，头 +X）→ 行波按真实体长比例定位
      waveX: { value: new THREE.Vector2(tpl.center.x + tpl.size.x * 0.5, 1 / Math.max(0.05, tpl.size.x)) },
      waveK: { value: GLB_WAVE_K },
    } : null;
    function injectWave(c) {
      c.onBeforeCompile = function (shader) {
        shader.uniforms.uWavePhase = waveU.phase;
        shader.uniforms.uWaveAmp = waveU.amp;
        shader.uniforms.uWaveV = waveU.vert;
        shader.uniforms.uJaw = waveU.jaw;
        shader.uniforms.uJawGeo = waveU.jawGeo;
        shader.uniforms.uJawLine = waveU.jawLine;
        shader.uniforms.uJawX = waveU.jawX;
        shader.uniforms.uJawOpen = waveU.jawOpen;
        shader.uniforms.uJawAmp = waveU.jawAmp;
        shader.uniforms.uBite = waveU.bite;
        shader.uniforms.uFin = waveU.fin;
        shader.uniforms.uWaveX = waveU.waveX;
        shader.uniforms.uWaveK = waveU.waveK;
        shader.vertexShader = shader.vertexShader
          .replace('#include <common>', '#include <common>\nuniform float uWavePhase;\nuniform float uWaveAmp;\nuniform float uWaveV;\nuniform vec2 uWaveX;\nuniform float uWaveK;\nuniform float uJaw;\nuniform float uJawAmp;\nuniform float uJawOpen;\nuniform vec4 uJawGeo;\nuniform vec4 uJawLine;\nuniform vec2 uJawX;\nuniform vec3 uBite;\nuniform vec3 uFin;\nattribute float _jaw;\nattribute float _fin;\nattribute float _tip;\nvarying vec3 vJawP;')
          .replace('#include <skinning_vertex>', [
            '#include <skinning_vertex>',
            // ---- r5 连续行波：沿体长 u（吻 0 → 尾尖 1）侧移 A(u)·sin(θ − k·u)；A(u)=0.02+0.12·u^2.5 L（尾柄 u≈0.85 → 0.10L，尾鳍尖 0.14L）----
            '\tfloat _wu = clamp((uWaveX.x - transformed.x) * uWaveX.y, 0.0, 1.0);',
            '\tfloat _we = 0.1429 + 0.8571 * _wu * _wu * sqrt(_wu);',
            '\tfloat _wv = sin(uWavePhase - _wu * uWaveK) * uWaveAmp * _we;',
            '\tfloat _wh = 1.0 - smoothstep(0.0, 0.30, _wu);',                     // 头端权重（u=0 1 → u≥0.30 0）
            '\t_wv -= 0.1071 * uWaveAmp * _wh * sin(uWavePhase + 0.9);',            // GLB_HEAD_A/GLB_WAVE_S=0.015/0.14：头部微反向偏航 ±0.015L
            '\ttransformed.z += _wv * (1.0 - uWaveV);',
            '\ttransformed.y += _wv * uWaveV;',
            // ---- 鳍区顶点驱动（_fin 区域 / _tip 沿鳍 0→1）：无新骨骼，纯顶点形变 ----
            '\tfloat _fr = _fin;',
            '\tfloat _tp = clamp(_tip, 0.0, 1.0);',
            '\tfloat _uf = clamp((uWaveX.x - transformed.x) * uWaveX.y, 0.0, 1.0);',
            '\tif (_fr > 0.5) {',
            '\t  if (_fr < 1.5) {',                                   // 胸鳍：左右交替前后划（划桨）+ 外展/内收（独立鳍相位 uFin.y = 0.5×体波角速度）
            '\t    float _sd = transformed.z > 0.0 ? 0.0 : 3.14159265;',
            '\t    float _fa = uFin.y + _sd - transformed.x * 2.2;',
            '\t    transformed.x += uFin.x * 0.62 * _tp * sin(_fa);',
            '\t    transformed.z += sign(transformed.z) * uFin.x * 0.46 * _tp * cos(_fa);',
            '\t    transformed.y += uFin.x * 0.22 * _tp * sin(_fa + 1.1);',
            '\t    transformed.x += uBite.z * 0.055 * _tp;',                 // r7 蓄力/扑咬：胸鳍前展制动
            '\t    transformed.z += sign(transformed.z) * uBite.z * 0.038 * _tp;',
            '\t  } else if (_fr < 2.5) {',                            // 腹鳍：小幅交替划
            '\t    float _sd = transformed.z > 0.0 ? 0.0 : 3.14159265;',
            '\t    float _fa = uFin.y * 0.9 + _sd + 0.9;',
            '\t    transformed.x += uFin.x * 0.34 * _tp * sin(_fa);',
            '\t    transformed.z += sign(transformed.z) * uFin.x * 0.26 * _tp * cos(_fa);',
            '\t  } else if (_fr < 3.5) {',                            // 背鳍：顺体波行波（相位=体波相位 − k·u，尖端再滞后 1.3 rad）
            '\t    float _fa = uWavePhase - _uf * uWaveK - _tp * 1.3;',
            '\t    transformed.z += uFin.x * 0.55 * _tp * _tp * sin(_fa);',
            '\t    transformed.x += uFin.x * 0.18 * _tp * _tp * sin(_fa + 1.2);',
            '\t  } else if (_fr < 4.5) {',                            // 臀鳍：同背鳍（顺体波，轻相位差）
            '\t    transformed.z += uFin.x * 0.48 * _tp * _tp * sin(uWavePhase - _uf * uWaveK - _tp * 1.3 + 0.45);',
            '\t  } else {',                                            // 尾鳍：尾缘滞后加强（相位=体波在尾部的相位 − 0.9·tp；水平尾叶种类改竖拍）
            '\t    float _td = uFin.x * 0.85 * _tp * sin(uWavePhase - _uf * uWaveK - _tp * 0.9);',
            '\t    transformed.z += _td * (1.0 - uWaveV);',
            '\t    transformed.y += _td * uWaveV;',
            '\t  }',
            '\t}',
            // ---- 下颌/口裂开合：uJaw 0=闭 → 1=大张 ----
            '\tvec3 _jpre = transformed;',
            '\tvJawP = _jpre;',
            '\tfloat _jw = 0.0; float _jlo = 0.0; float _jup = 0.0;',
            '\tif (uJawX.y > 0.0) {',                                  // 真实口裂线：s = 距口裂线高度；口角后 1.0~1.30 段淡出（颚铰链）
            '\t  float _raw = (uJawLine.w - _jpre.x) / uJawX.y;',
            '\t  float _tc = clamp(_raw, 0.0, 1.7);',
            '\t  float _zl = uJawLine.x + uJawLine.y * (_jpre.x - uJawLine.w) + uJawLine.z * pow(_tc, 1.8);',
            '\t  float _s = _jpre.y - _zl;',
            '\t  _jw = 1.0 - smoothstep(1.0, 1.30, _raw);',
            '\t  _jlo = smoothstep(0.0, uJawOpen, -_s);',
            '\t  _jup = smoothstep(0.0, uJawOpen * 0.8, _s);',
            '\t} else {',                                              // 兜底：旧 jawGeo（头端 45% 一条横线）
            '\t  float _ju = (_jpre.x - uJawGeo.x) / uJawGeo.y;',
            '\t  _jw = smoothstep(0.55, 1.0, _ju);',
            '\t  float _jm = (_jpre.y - uJawGeo.z) / uJawGeo.w;',
            '\t  _jlo = smoothstep(0.0, 0.45, -_jm);',
            '\t  _jup = smoothstep(0.0, 0.50, _jm);',
            '\t}',
            '\tfloat _fj = (_fr > 0.5 && abs(_jaw) < 0.5) ? 0.0 : 1.0;',   // 鳍不随颚动；牙/口腔（|_jaw|≥0.5）按属性跟上下颌
            '\tfloat _qa = _jaw;',
            '\tfloat _tj = abs(_qa) > 0.5 ? 1.0 : 0.0;',               // r4 牙/口腔件：刚性跟随上下颌（不吃口裂线 smoothstep —— 否则牙尖跨线会被拉长）
            '\tfloat _jloW = mix(_jlo, max(_qa, 0.0), _tj) * _jw * _fj;',
            '\tfloat _jupW = mix(_jup, max(-_qa, 0.0), _tj) * _jw * _fj;',
            '\tfloat _jfr = smoothstep(0.72, 1.0, clamp((_jpre.x - uJawGeo.x) / max(uJawGeo.y, 1e-4), 0.0, 1.0));',   // r7：颏部（吻端）下压更多 → 弧形张口
            '\ttransformed.y -= _jloW * uJawAmp * uJaw * (0.78 + 0.34 * _jfr);',   // 下颌下移（张口主体）
            '\ttransformed.x += _jloW * uJawAmp * 0.22 * uJaw;',       // 下颌略向前探
            '\ttransformed.y += _jupW * uJawAmp * 0.17 * uJaw;',       // 上颌微抬
            '\ttransformed.z += sign(_jpre.z) * _jloW * abs(_jpre.z) * 0.55 * uJaw;',    // 下颌两侧外张 → 口裂张成弧形椭圆
            // ---- r7 四阶段咬合微动画（每条鱼独立 uBite：x 前伸/后仰，y 喉部膨大，z 鳃盖/胸鳍张开） ----
            '\tfloat _bu = clamp((_jpre.x - uJawGeo.x) / max(uJawGeo.y, 1e-4), 0.0, 1.0);',   // 0 尾 → 1 吻
            '\tfloat _hl = clamp(uBite.x, -1.0, 1.0);',
            '\tfloat _fwA = smoothstep(0.30, 0.96, _bu);',              // 前 2/3 参与后仰/前伸
            '\tfloat _fwB = smoothstep(0.62, 1.0, _bu);',               // 前 1/3 拉伸最明显
            '\ttransformed.x += _hl * uJawGeo.y * (0.045 * _fwA + 0.105 * _fwB);',   // 蓄力回缩(−) / 扑咬前伸拉伸(+)，≤0.15L
            '\ttransformed.y -= _hl * uJawGeo.w * 0.34 * _fwA;',        // 蓄力抬头后仰 / 扑咬压头咬下
            '\tfloat _pw = smoothstep(0.60, 0.80, _bu) * (1.0 - smoothstep(0.90, 0.99, _bu));',   // 喉/前躯 30%
            '\tfloat _pk = 0.065 * clamp(uBite.y, 0.0, 1.0) * _pw;',    // 吞下：沿法向 1.06× 膨出再回弹
            '\tfloat _cy = uJawGeo.z + 0.20 * uJawGeo.w;',
            '\ttransformed.y = _cy + (transformed.y - _cy) * (1.0 + _pk);',
            '\ttransformed.z *= (1.0 + _pk);',
            '\tfloat _gw = smoothstep(0.50, 0.61, _bu) * (1.0 - smoothstep(0.72, 0.84, _bu));',   // 鳃盖区（口角后）
            '\ttransformed.z *= (1.0 + 0.42 * clamp(uBite.z, 0.0, 1.0) * _gw);',     // 鳃盖外张
          ].join('\n'));
        // 口裂暗带：仅旧口裂（无真实口腔几何）保留 uJaw>0.3 沿口裂线的暗红纯着色彩绘；有 jawline 的掠食者用烘焙的 maw/牙几何
        shader.fragmentShader = shader.fragmentShader
          .replace('#include <common>', '#include <common>\nuniform float uJaw;\nuniform vec4 uJawGeo;\nuniform vec2 uJawX;\nvarying vec3 vJawP;')
          .replace('#include <color_fragment>', [
            '#include <color_fragment>',
            'if (uJawX.y <= 0.0) {',
            '  float _ju = (vJawP.x - uJawGeo.x) / uJawGeo.y;',
            '  float _fw = smoothstep(0.42, 0.74, _ju);',                       // 吻端权重（口角附近淡出）
            '  float _jm = (vJawP.y - uJawGeo.z) / uJawGeo.w;',
            '  float _band = 1.0 - smoothstep(0.02, 0.10 + 0.22 * _fw, abs(_jm));',   // 口裂带：吻端更宽
            '  float _op = smoothstep(0.30, 0.85, uJaw);',                      // uJaw≤0.3 不显，0.85 全显
            '  diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.075, 0.016, 0.02), _op * _fw * _band * 0.82);',
            '}',
          ].join('\n'));
      };
      c.customProgramCacheKey = function () { return 'dsfGlbFishWave'; };
    }
    model.traverse(o => {
      if (!o.isSkinnedMesh) return;
      const srcMats = Array.isArray(o.material) ? o.material : [o.material];
      const cloned = srcMats.map(m => {
        const c = m.clone();
        // glb 的 alphaMode=BLEND 材质被 GLTFLoader 设成 depthWrite=false：本场景里雾幕等 renderOrder=1 的透明层在其后绘制、
        // 会盖住不写深度的半透明面（虾 body .98/fin .94 曾几乎看不见）；与程序化鱼鳍（depthWrite:true）统一：近不透明（≥0.9）写深度
        if (c.transparent && c.opacity >= 0.9) c.depthWrite = true;
        // 水母：伞盖/口腕半透明（0.45/0.60）+ 双面 + 不写深度，普通 alpha 混合下前后层按绘制顺序乱叠 → 深蓝多面体；
        // 改加色混合（与绘制顺序无关，浅蓝白发亮透光），保留深度测试/雾
        if (kind === 'jelly' && c.transparent) { c.blending = THREE.AdditiveBlending; c.depthWrite = false; c.needsUpdate = true; }
        c.userData = Object.assign({}, m.userData, { glb: true, baseHex: c.emissive ? c.emissive.getHex() : 0, baseEm: c.emissiveIntensity || 0 });
        if (waveU && c.isMeshStandardMaterial) injectWave(c);
        mats.push(c);
        return c;
      });
      o.material = Array.isArray(o.material) ? cloned : cloned[0];
      if (!bodyMat) bodyMat = cloned[0];
      o.frustumCulled = false;        // 蒙皮包围球不随骨骼更新，关视锥剔除防止甩尾时整条被裁掉
    });
    if (!bodyMat) return null;
    // 缩放/朝向一致：按模板朝向归一 fixQ 摆正（现有 13 种为单位四元数），再把包围盒 x 跨度（体长）归一到 sp.len，
    // 并把包围盒中心对齐 root 原点（tpl.center 已是乘过 fixQ 后的中心；与程序化鱼 x∈[-L/2,L/2] 对齐）
    const k = L / tpl.size.x;
    model.quaternion.copy(tpl.fixQ);
    model.scale.setScalar(k);
    model.position.set(-tpl.center.x * k, -tpl.center.y * k, -tpl.center.z * k);
    root.add(model);
    // 克隆体上按名字找骨骼（头 → 尾），与模板数据同序
    const byName = {};
    model.traverse(o => { if (o.isBone) byName[o.name] = o; });
    const bones = [], restQ = [], axisUp = [], axisSide = [], amps = [], lag = [];
    for (let i = 0; i < tpl.boneNames.length; i++) {
      const b = byName[tpl.boneNames[i]];
      if (!b) continue;
      bones.push(b); restQ.push(tpl.restQ[i].clone()); axisUp.push(tpl.axisUp[i]); axisSide.push(tpl.axisSide[i]);
      amps.push(tpl.amps[i]); lag.push(tpl.lag[i]);
    }
    if (!bones.length) return null;
    // 异形骨架：按名建 g.bone = {name → {bone, restQ, restP, restS, ax}}（克隆体独立骨骼 + 模板绑定姿势）
    const exoBone = {};
    if (tpl.exoRest) {
      for (const n in tpl.exoRest) {
        const b = byName[n];
        if (b) exoBone[n] = { bone: b, restQ: tpl.exoRest[n].restQ.clone(), restP: tpl.exoRest[n].restP.clone(), restS: tpl.exoRest[n].restS.clone(), ax: tpl.exoRest[n].ax };
      }
    }
    return {
      root, body: model, tail: null, fins: [], mats, len: L, H: tpl.size.y * k, W: tpl.size.z * k, bodyMat,
      glb: { bones, restQ, axisUp, axisSide, amps, lag, bone: exoBone, exo: !!tpl.exoRest, wave: waveU },
    };
  }

  // 拉取并注册单个 kind：按 GLB_BASE 拉取，失败逐级回退（fish_xs → fish_m → fish 全量）；缺失(404/403)立即回退，其它错误重试 1 次
  function glbLoad(kind, onFinished) {
    if (!GLB.loader) GLB.loader = new THREE.GLTFLoader();
    const loader = GLB.loader;
    window.__glbState[kind] = 'loading';
    let cur = GLB_BASE, tried = 0;
    function attempt() {
      tried++;
      const url = cur + kind + '.glb';
      window.__glbUrls.push(url);
      fetch(url, { cache: 'force-cache' }).then(r => {
        if (!r.ok) { const e = new Error('HTTP ' + r.status); e.http = r.status; throw e; }
        return r.arrayBuffer();
      }).then(buf => {
        // 首屏 boot 期间先攒着：网络并行下载，但把 parse/贴图解码推迟到 __glbWake()（首屏可点后）再跑
        glbAfterBoot(function () {
          loader.parse(buf, cur, gltf => {
            try {
              registerGlb(kind, gltf); window.__glbReady++; window.__glbState[kind] = 'ok'; GLB.src[kind] = cur;
              if (window.__glbReady === 1) perfMark('firstFish');
              if (window.__glbReady === 10) perfMark('glb10');
              if (window.__glbReady + window.__glbFailed >= GLB_KINDS.length) finishAll();
            } catch (e) { fail(e); return; }
            onFinished();
          }, err => retry(err));
        });
      }).catch(err => retry(err));
    }
    function finishAll() {
      perfMark('allFish');
      const b = perfBytes();
      if (window.__perfT && window.__perfT.bytes == null) window.__perfT.bytes = b;
    }
    function retry(err) {
      const missing = err && (err.http === 404 || err.http === 403);
      if (cur === GLB_BASE_XS) {
        if (!missing && tried < 2) { setTimeout(attempt, 300); return; }   // 超精简版：缺失立即回退 512，其它错误重试 1 次
        cur = GLB_BASE_LITE; tried = 0; attempt(); return;
      }
      if (cur === GLB_BASE_LITE) {
        // 精简版：404/403 缺失 → 立即回退完整版；其它错误先重试 1 次再回退
        if (!missing && tried < 2) { setTimeout(attempt, 300); return; }
        cur = GLB_BASE_FULL; tried = 0; attempt(); return;
      }
      if (tried < 2) { setTimeout(attempt, 300); return; }   // 完整版失败重试 1 次（v3.9 行为不变）
      fail(err);
    }
    function fail(err) {
      window.__glbFailed++; window.__glbState[kind] = 'fail'; window.__glbErr = window.__glbErr || {};
      window.__glbErr[kind] = String(err && (err.message || err) || err).slice(0, 240);
      if (window.__glbReady + window.__glbFailed >= GLB_KINDS.length) finishAll();
      onFinished();
    }
    attempt();
  }

  // 有界并发队列泵：前 10 优先鱼并发 2（iOS Safari 高并发曾 Load failed），其余并发 3；完成立刻补位（无 30ms 间隔）；
  // 队首优先，所以 spawn 插队后下一次 glbPump 先拉它
  function glbPump() {
    if (!GLB.active) return;
    const maxC = GLB.prioLeft > 0 ? 2 : 3;
    while (GLB.busy < maxC && GLB.queue.length) {
      let kind = null;
      while (GLB.queue.length) {
        const k = GLB.queue.shift();
        const st = window.__glbState[k];
        if (st === 'ok' || st === 'fail' || st === 'loading') continue;
        kind = k; break;
      }
      if (!kind) break;
      GLB.busy++; GLB.current = kind; GLB.activeKinds.push(kind);
      if (GLB_PRIORITY.indexOf(kind) >= 0 && GLB.prioLeft > 0) GLB.prioLeft--;
      glbLoad(kind, (function (kd) {
        return function () {
          GLB.busy = Math.max(0, GLB.busy - 1);
          const i = GLB.activeKinds.indexOf(kd); if (i >= 0) GLB.activeKinds.splice(i, 1);
          GLB.current = GLB.activeKinds[GLB.activeKinds.length - 1] || null;
          glbPump();
        };
      })(kind));
    }
  }

  // 按需插队：spawn(kind) 时若该 glb 鱼种尚未开始加载（state 'off'/'queued'/不存在）→ 立刻插到队首；有空槽就立刻启动
  function glbNeed(kind) {
    if (!GLB.active || GLB_KINDS.indexOf(kind) < 0) return;
    const st = window.__glbState[kind];
    if (st === 'ok' || st === 'fail' || st === 'loading') return;   // 已加载 / 已失败（不重复重试）/ 正在拉
    const i = GLB.queue.indexOf(kind);
    if (i === 0) return;                                             // 已在队首（下一个就是它）
    if (i > 0) GLB.queue.splice(i, 1);
    else if (st && st !== 'off' && st !== 'queued') return;
    GLB.queue.unshift(kind);
    window.__glbState[kind] = 'queued';
    glbPump();
  }

  // 异步预加载 34 个 glb（不阻塞开局；单个失败只回退该鱼种）
  function preloadGlb() {
    if (GLB.started) return;
    GLB.started = true;
    for (const k of GLB_KINDS) window.__glbState[k] = 'off';   // 全部先标记未开始（失败/关闭时保持 'off'）
    if (!glbOn()) return;
    GLB.active = true;
    const variant = glbVariantWanted();
    GLB.variant = variant;
    GLB.lite = variant !== 'full';
    GLB_BASE = variant === 'xs' ? GLB_BASE_XS : (variant === 'm' ? GLB_BASE_LITE : GLB_BASE_FULL);
    window.__glbBase = GLB_BASE;
    window.__glbLite = GLB.lite;
    window.__glbVariant = variant;
    // 优先级队列：GLB_PRIORITY（开局形态 + 早期小猎物）排最前，其余按 GLB_KINDS 原顺序
    for (const k of GLB_PRIORITY) if (GLB_KINDS.indexOf(k) >= 0 && GLB.queue.indexOf(k) < 0) GLB.queue.push(k);
    for (const k of GLB_KINDS) if (GLB_PRIORITY.indexOf(k) < 0) GLB.queue.push(k);
    GLB.prioLeft = GLB_PRIORITY.length;
    for (const k of GLB.queue) window.__glbState[k] = 'queued';
    glbPump();
  }

  const SPECIES = {
    yellowtail: { zh: '黄尾笛鲷', name: '真鲷', len: 2.5, value: 2, hp: 1, speed: [2.4, 3.3], weight: 20, size: 1, build: buildBream, flap: 6.2, school: true },
    clown: { zh: '小丑鱼', name: '小丑鱼', len: 2.3, value: 3, hp: 1, speed: [1.9, 2.7], weight: 17, size: 1, build: buildClown, flap: 6.6, school: true },
    tang: { zh: '蓝唐王鱼', name: '蓝吊鱼', len: 2.4, value: 3, hp: 1, speed: [2.1, 2.9], weight: 16, size: 1, build: buildTang, flap: 6.0, school: true },
    jelly: { zh: '海月水母', name: '水母', len: 2.5, value: 6, hp: 1, speed: [0.32, 0.65], weight: 7, size: 2, build: buildJelly, flap: 0, big: true },
    puffer: { zh: '东方鲀', name: '河豚', len: 2.2, value: 12, hp: 2, speed: [0.95, 1.4], weight: 10, size: 2, build: buildPuffer, flap: 3.4, explode: 5.6 },
    angler: { zh: '角鮟鱇', name: '鮟鱇鱼', len: 2.8, value: 15, hp: 2, speed: [1.0, 1.5], weight: 10, size: 2, build: buildAngler, flap: 3.0 },
    turtle: { zh: '绿海龟', name: '绿海龟', len: 3.2, value: 25, hp: 3, speed: [0.8, 1.2], weight: 7, size: 2, build: buildTurtle, flap: 0 },
    tuna: { zh: '蓝鳍金枪鱼', name: '金枪鱼', len: 4.2, value: 35, hp: 3, speed: [1.6, 2.2], weight: 6, size: 3, build: buildTuna, flap: 5.0 },
    manta: { zh: '双吻前口蝠鲼', name: '蝠鲼', len: 6.0, value: 45, hp: 3, speed: [0.65, 0.95], weight: 4, size: 3, build: buildManta, flap: 1.6, big: true },
    golden: { zh: '金鳞鱼', name: '金龙鱼', len: 4.4, value: 100, hp: 4, speed: [1.8, 2.4], weight: 0, size: 3, build: buildGolden, flap: 5.5, rare: true },
    shark: { zh: '大白鲨', name: '鲨鱼', len: 7.4, value: 250, hp: 8, speed: [0.95, 1.35], weight: 0, size: 4, build: buildShark, flap: 2.2, boss: true },
    butterfly: { zh: '鞍斑蝴蝶鱼', name: '蝴蝶鱼', len: 1.9, value: 4, hp: 1, speed: [2.0, 2.8], weight: 0, size: 1, build: buildButterfly, flap: 6.4, school: true },
    angel: { zh: '半环刺盖鱼', name: '神仙鱼', len: 2.0, value: 5, hp: 1, speed: [1.7, 2.4], weight: 0, size: 1, build: buildAngel, flap: 5.6, school: true },
    parrot: { zh: '青点鹦嘴鱼', name: '鹦嘴鱼', len: 2.8, value: 18, hp: 2, speed: [1.4, 2.0], weight: 0, size: 2, build: buildParrot, flap: 4.6 },
    grouper: { zh: '龙胆石斑鱼', name: '石斑鱼', len: 3.6, value: 30, hp: 3, speed: [1.1, 1.6], weight: 0, size: 3, build: buildGrouper, flap: 3.2 },
    barracuda: { zh: '大魣', name: '梭鱼', len: 4.6, value: 40, hp: 3, speed: [2.2, 3.0], weight: 0, size: 3, build: buildBarracuda, flap: 7.0 },
    sardine: { zh: '沙丁鱼', name: '沙丁鱼', len: 1.3, value: 2, hp: 1, speed: [2.6, 3.4], weight: 0, size: 1, build: buildSardine, flap: 8.0, school: true },
    snapper: { zh: '红笛鲷', name: '笛鲷', len: 2.7, value: 15, hp: 2, speed: [1.9, 2.6], weight: 0, size: 2, build: buildSnapper, flap: 5.4, school: true },
    wrasse: { zh: '新月锦鱼', name: '隆头鱼', len: 2.3, value: 12, hp: 2, speed: [2.0, 2.8], weight: 0, size: 2, build: buildWrasse, flap: 6.0 },
    lionfish: { zh: '翱翔蓑鲉', name: '狮子鱼', len: 2.4, value: 20, hp: 2, speed: [1.2, 1.8], weight: 0, size: 2, build: buildLion, flap: 4.4 },
    triggerfish: { zh: '花斑拟鳞鲀', name: '小丑炮弹', len: 2.1, value: 14, hp: 2, speed: [1.8, 2.5], weight: 0, size: 2, build: buildTrigger, flap: 5.8 },
    mahi: { zh: '鲯鳅', name: '鲯鳅', len: 4.0, value: 45, hp: 3, speed: [2.2, 3.0], weight: 0, size: 3, build: buildMahi, flap: 5.6 },
    sunfish: { zh: '翻车鲀', name: '翻车鱼', len: 2.8, value: 30, hp: 3, speed: [0.9, 1.3], weight: 0, size: 3, build: buildSunfish, flap: 2.4 },
    eel: { zh: '海鳗', name: '海鳗', len: 3.6, value: 25, hp: 2, speed: [1.3, 1.9], weight: 0, size: 2, build: buildEel, flap: 3.6 },
    whaleshark: { zh: '鲸鲨', name: '鲸鲨', len: 9.0, value: 300, hp: 10, speed: [0.8, 1.1], weight: 0, size: 4, build: buildWhaleShark, flap: 1.8, boss: true },
    orca: { zh: '虎鲸', name: '虎鲸', len: 8.2, value: 320, hp: 10, speed: [1.4, 1.9], weight: 0, size: 4, build: buildOrca, flap: 2.0, boss: true },
    hammerhead: { zh: '无沟双髻鲨', name: '锤头鲨', len: 6.4, value: 180, hp: 6, speed: [1.1, 1.5], weight: 0, size: 4, build: buildHammerhead, flap: 2.4 },
    stingray: { zh: '蓝斑条尾魟', name: '刺鳐', len: 4.2, value: 60, hp: 3, speed: [0.7, 1.0], weight: 0, size: 3, build: buildStingray, flap: 1.6, big: true },
    crab: { zh: '青蟹', name: '螃蟹', len: 1.9, value: 8, hp: 1, speed: [0.5, 0.85], weight: 0, size: 2, build: buildCrab, flap: 3.0, noWag: true },
    octopus: { zh: '真蛸', name: '章鱼', len: 2.6, value: 18, hp: 2, speed: [0.45, 0.75], weight: 0, size: 2, build: buildOctopus, flap: 2.2, noWag: true },
    squid: { zh: '枪乌贼', name: '鱿鱼', len: 2.2, value: 12, hp: 1, speed: [1.3, 2.0], weight: 0, size: 2, build: buildSquid, flap: 4.0 },
    seahorse: { zh: '海马', name: '海马', len: 1.2, value: 10, hp: 1, speed: [0.45, 0.75], weight: 0, size: 1, build: buildSeahorse, flap: 9.0, noWag: true },
    shrimp: { zh: '日本囊对虾', name: '虾', len: 0.9, value: 3, hp: 1, speed: [1.8, 2.6], weight: 0, size: 1, build: buildShrimp, flap: 7.0, school: true },
    dolphin: { zh: '宽吻海豚', name: '海豚', len: 4.8, value: 60, hp: 4, speed: [2.4, 3.2], weight: 0, size: 3, build: buildDolphin, flap: 3.2 },
    // ---- D 组（GP-008）4 种新鱼（glb 主模型；程序化 fallback 复用近亲 builder，仅 glb 不可用时兜底） ----
    swordfish: { zh: '剑鱼', name: '剑鱼', len: 4.8, value: 70, hp: 3, speed: [2.9, 3.9], weight: 0, size: 3, build: buildBarracuda, flap: 7.2 },
    lantern: { zh: '灯笼鱼', name: '灯笼鱼', len: 1.6, value: 16, hp: 1, speed: [1.3, 1.9], weight: 0, size: 2, build: buildAngler, flap: 3.4, school: true },
    humpback: { zh: '座头鲸', name: '座头鲸', len: 11.0, value: 420, hp: 14, speed: [0.75, 1.05], weight: 0, size: 4, build: buildOrca, flap: 1.8, big: true, boss: true },
    gardeneel: { zh: '花园鳗', name: '花园鳗', len: 1.9, value: 8, hp: 1, speed: [0.0, 0.0], weight: 0, size: 1, build: buildEel, flap: 4.0, noWag: true },
  };
  // v4.9：zh 为规范简体中文名（t1 物种审核，UI/图鉴/自检一律读 SPECIES[kind].zh）；name 为历史字段，保持原值
  for (const _k in SPECIES) { if (!SPECIES[_k].zh) SPECIES[_k].zh = SPECIES[_k].name; }

  window.DSF.createFishSystem = function (scene) {
    const list = [];
    const bounds = { halfW: 16, yMin: -4.7, yMax: 8.3 };
    const shared = { uTime: { value: 0 } };
    // 可选：异步预加载 13 个 Blender 骨骼 glb（不阻塞开局；失败/未完成 → 该鱼种继续用程序化模型）
    preloadGlb();
    window.DSF.glbFish = {
      kinds: GLB_KINDS.slice(),
      priority: GLB_PRIORITY.slice(),
      enabled: () => glbOn(),
      setEnabled: (v) => { GLB.disabled = !v; return glbOn(); },
      base: () => GLB_BASE,
      info: () => ({ ready: window.__glbReady, total: GLB_KINDS.length, failed: window.__glbFailed, state: window.__glbState, loaded: Object.keys(GLB.tpl), disabled: GLB.disabled, base: GLB_BASE, lite: GLB.lite, variant: GLB.variant, src: GLB.src, current: GLB.current, active: GLB.busy, activeKinds: GLB.activeKinds.slice(), maxC: GLB.prioLeft > 0 ? 2 : 3, queue: GLB.queue.slice(0, 12), pending: GLB.queue.length, urls: window.__glbUrls.slice() }),
    };


  // ============================================================ 每种动物不同的游泳方式（body wave 幅度/频率、尾摆幅度、身体摆动、尾叶方向）
  //  ampK: 身体侧向行波幅度倍率（鳗形大、金枪鱼/鲨鱼小而僵、鲼/水母/龟几乎靠鳍）
  //  freqK: 摆尾频率倍率（金枪鱼/梭鱼快、鲸鲨/鳗慢）
  //  tailK: 尾（尾柄/尾鳍 pivot）摆动幅度倍率；0 = 无尾摆（鳗/海马/翻车鱼）
  //  wagK: 整体身体左右摆头幅度；vertical: 1 = 水平尾叶上下拍（海豚/虎鲸）
  const SWIM = {
    eel:        { ampK: 2.0,  freqK: 0.7,  tailK: 0,    wagK: 1.15 },   // 鳗形：全身大幅蛇形
    seahorse:   { ampK: 0,    freqK: 1.0,  tailK: 0,    wagK: 0.15 },   // 直立漂浮，靠背鳍高频抖动
    sunfish:    { ampK: 0.15, freqK: 0.75, tailK: 0,    wagK: 0.35 },   // 背鳍/臀鳍同相划水
    manta:      { ampK: 0.05, freqK: 0.5,  tailK: 0.12, wagK: 0.08 },   // 胸鳍翼状上下拍
    stingray:   { ampK: 0.08, freqK: 0.8,  tailK: 0.25, wagK: 0.22 },   // 体盘边缘起伏 + 尾鞭
    turtle:     { ampK: 0.0,  freqK: 0.4,  tailK: 0.08, wagK: 0.12 },   // 前肢桨划水
    jelly:      { ampK: 0.0,  freqK: 0.5,  tailK: 0,    wagK: 0.0 },    // 伞盖脉动
    crab:       { ampK: 0.0,  freqK: 1.0,  tailK: 0,    wagK: 0.2 },    // 横着爬
    octopus:    { ampK: 0.22, freqK: 0.55, tailK: 0,    wagK: 0.25 },   // 腕摆动 + 外套膜收缩
    squid:      { ampK: 0.12, freqK: 1.0,  tailK: 0,    wagK: 0.18 },   // 外套膜脉动喷水
    shrimp:     { ampK: 0.55, freqK: 1.9,  tailK: 0,    wagK: 0.55 },   // 腹足快扇 + 尾扇
    dolphin:    { ampK: 0.34, freqK: 0.85, tailK: 1.0,  wagK: 0.22, vertical: 1 },   // 尾叶上下拍
    orca:       { ampK: 0.42, freqK: 0.75, tailK: 1.0,  wagK: 0.3,  vertical: 1 },   // 尾叶上下拍、身体僵
    whaleshark: { ampK: 0.72, freqK: 0.5,  tailK: 0.8,  wagK: 0.5 },                 // 慢速全身大幅摆
    hammerhead: { ampK: 0.44, freqK: 1.05, tailK: 0.82, wagK: 0.34 },                // 中等、尾僵
    shark:      { ampK: 0.34, freqK: 1.18, tailK: 0.86, wagK: 0.26 },                // 尾硬侧摆
    tuna:       { ampK: 0.28, freqK: 1.4,  tailK: 0.82, wagK: 0.18 },                // 高速、身体僵、尾频高
    barracuda:  { ampK: 0.34, freqK: 1.45, tailK: 0.78, wagK: 0.2 },
    mahi:       { ampK: 0.55, freqK: 1.25, tailK: 0.86, wagK: 0.42 },
    golden:     { ampK: 0.78, freqK: 0.85, tailK: 0.88, wagK: 0.55 },                // 带状身体大波浪
    clown:      { ampK: 1.1,  freqK: 1.3,  tailK: 0.92, wagK: 1.1 },                 // 小体型、全身摆动明显
    tang:       { ampK: 0.85, freqK: 1.45, tailK: 0.88, wagK: 0.9 },
    butterfly:  { ampK: 0.95, freqK: 1.2,  tailK: 0.9,  wagK: 0.85 },
    angel:      { ampK: 0.85, freqK: 1.1,  tailK: 0.88, wagK: 0.75 },
    yellowtail: { ampK: 0.7,  freqK: 1.1,  tailK: 0.9,  wagK: 0.55 },
    sardine:    { ampK: 0.9,  freqK: 1.6,  tailK: 0.95, wagK: 0.85 },                // 小快鱼高频摆尾
    lionfish:   { ampK: 0.35, freqK: 0.65, tailK: 0.55, wagK: 0.3 },                 // 慢、靠大胸鳍滑
    puffer:     { ampK: 0.22, freqK: 1.1,  tailK: 0.5,  wagK: 0.3 },                 // 圆鼓身体不怎么弯
    angler:     { ampK: 0.55, freqK: 0.7,  tailK: 0.75, wagK: 0.5 },
    triggerfish:{ ampK: 0.48, freqK: 1.45, tailK: 0.85, wagK: 0.5 },
    parrot:     { ampK: 0.65, freqK: 1.05, tailK: 0.9,  wagK: 0.5 },
    grouper:    { ampK: 0.55, freqK: 0.9,  tailK: 0.85, wagK: 0.42 },
    snapper:    { ampK: 0.62, freqK: 1.15, tailK: 0.88, wagK: 0.5 },
    wrasse:     { ampK: 0.78, freqK: 1.2,  tailK: 0.9,  wagK: 0.62 },
    // D 组：剑鱼（高速僵硬尾、背鳍大）、灯笼鱼（短圆尾慢摆）、座头鲸（水平尾叶上下拍）、花园鳗（直立，自定义摆）
    swordfish:  { ampK: 0.30, freqK: 1.55, tailK: 0.82, wagK: 0.20 },
    lantern:    { ampK: 0.40, freqK: 0.85, tailK: 0.72, wagK: 0.40 },
    humpback:   { ampK: 0.42, freqK: 0.55, tailK: 0.88, wagK: 0.22, vertical: 1 },
    gardeneel:  { ampK: 0.45, freqK: 1.10, tailK: 0,    wagK: 0.35 },
  };

  // 姿态约束（n1）：pitch=垂直运动俯仰上限(rad)、roll=转弯侧倾上限(rad)、yawWob=摆头幅度倍率、fixedYaw=true 不随 dir 掉头
  // 按体型/习性分档：河豚/翻车鱼/刺鳐小角度；金枪鱼/海豚/虎鲸/鲨鱼/鲸鲨最大(±0.35 上限)；海马直立、螃蟹贴底、水母垂直 均不俯仰/侧倾
  const POSE = {
    default:    { pitch: 0.35, roll: 0.25, yawWob: 1 },
    puffer:     { pitch: 0.16, roll: 0.10 },
    sunfish:    { pitch: 0.15, roll: 0.12 },
    seahorse:   { pitch: 0,    roll: 0,    yawWob: 0.25 },          // 直立：只随 dir 缓慢转身 + 微摆
    crab:       { pitch: 0,    roll: 0,    yawWob: 0.4 },           // 贴底横爬：永远水平
    jelly:      { pitch: 0,    roll: 0,    yawWob: 0.2, fixedYaw: true },   // 垂直脉动：不掉头、不侧倾
    turtle:     { pitch: 0.18, roll: 0,    yawWob: 0.5 },           // 桨翼推进：不整体翻滚
    manta:      { pitch: 0.18, roll: 0,    yawWob: 0.35 },
    stingray:   { pitch: 0.15, roll: 0,    yawWob: 0.45 },
    octopus:    { pitch: 0.14, roll: 0,    yawWob: 0.45 },
    squid:      { pitch: 0.22, roll: 0.08, yawWob: 0.6 },
    shrimp:     { pitch: 0.28, roll: 0.12, yawWob: 0.7 },
    hammerhead: { pitch: 0.34, roll: 0.22 },
    whaleshark: { pitch: 0.32, roll: 0.20 },
    dolphin:    { pitch: 0.35, roll: 0.25 },
    humpback:   { pitch: 0.30, roll: 0.16, yawWob: 0.6 },      // D 组：鲸类慢速，俯仰/侧倾收小
    gardeneel:  { pitch: 0,    roll: 0,    yawWob: 0.2 },      // D 组：沙中直立（自定义分支驱动）
  };
  for (const _pk in POSE) { const _pd = POSE.default; if (POSE[_pk] !== _pd) for (const _dk in _pd) if (POSE[_pk][_dk] === undefined) POSE[_pk][_dk] = _pd[_dk]; }

    // 异形骨骼动画（参数照搬 tools/gltf_preview.html 的 EXO_ANIM；骨骼绕世界轴旋转、root/外套膜缩放）
    // t 为局部拍频相位：频率 ∝ f.flap（phase 按 f.freqK 折算回 f.flap 基准；蝠鲼/刺鳐按 f.flap*0.5），幅度 × spdK
    function exoReset(g) {
      for (const n in g.bone) { const e = g.bone[n]; e.bone.quaternion.copy(e.restQ); e.bone.scale.copy(e.restS); }
    }
    function exoRot(g, name, ch, ang) {
      const e = g.bone[name]; if (!e) return;
      _glbQ.setFromAxisAngle(e.ax[ch], ang);
      e.bone.quaternion.multiply(_glbQ);
    }
    function exoScale(g, name, sx, sy, sz) { const e = g.bone[name]; if (e) e.bone.scale.set(sx, sy, sz); }
    function wagExo(g, kind, t, k) {
      if (kind === 'turtle') {
        // 绿海龟：前鳍上下拍 + 水平划水，后鳍跟随，头颈轻摆
        const s = Math.sin(t), c = Math.cos(t), s2 = Math.sin(t + 1.5);
        exoRot(g, 'flipper_L', 'x', 0.50 * k * s); exoRot(g, 'flipper_L', 'y', 0.16 * k * c);
        exoRot(g, 'flipper_R', 'x', -0.50 * k * s); exoRot(g, 'flipper_R', 'y', -0.16 * k * c);
        exoRot(g, 'hind_L', 'x', 0.20 * k * s2); exoRot(g, 'hind_R', 'x', -0.20 * k * s2);
        exoRot(g, 'neck', 'y', 0.10 * k * Math.sin(t * (0.9 / 2.6)));
        return;
      }
      if (kind === 'manta') {
        // 蝠鲼：左右翼 3 节依次上下拍（幅度向翼尖增大、相位沿翼展递增），鞭尾轻摆
        const wA = [0.36, 0.42, 0.50];
        for (let j = 0; j < 3; j++) {
          const a = wA[j] * k * Math.sin(t - j * 0.55);
          exoRot(g, 'wing_L' + (j + 1), 'x', a); exoRot(g, 'wing_R' + (j + 1), 'x', -a);
        }
        const tt = t * (1.1 / 1.8);
        exoRot(g, 'tail1', 'y', 0.12 * k * Math.sin(tt)); exoRot(g, 'tail2', 'y', 0.18 * k * Math.sin(tt - 0.7));
        return;
      }
      if (kind === 'stingray') {
        // 刺鳐：体盘两节翼骨起伏，长鞭尾摆
        const wA = [0.24, 0.30];
        for (let j = 0; j < 2; j++) {
          const a = wA[j] * k * Math.sin(t - j * 0.6);
          exoRot(g, 'wing_L' + (j + 1), 'x', a); exoRot(g, 'wing_R' + (j + 1), 'x', -a);
        }
        const tt = t * (1.4 / 2.4);
        exoRot(g, 'tail1', 'y', 0.16 * k * Math.sin(tt)); exoRot(g, 'tail2', 'y', 0.24 * k * Math.sin(tt - 0.8));
        return;
      }
      if (kind === 'jelly') {
        // 水母：伞盖整体脉动（root 骨缩放 1±0.08）+ 4 象限触手摆动
        const p = Math.sin(t);
        exoScale(g, 'root', 1 - 0.06 * p * k, 1 + 0.08 * p * k, 1 - 0.06 * p * k);
        const nm = ['tentA', 'tentB', 'tentC', 'tentD'];
        for (let j = 0; j < 4; j++) {
          exoRot(g, nm[j], 'x', 0.16 * k * Math.sin(t * (1.3 / 2.2) + j * 1.6));
          exoRot(g, nm[j], 'z', 0.12 * k * Math.sin(t * (0.9 / 2.2) + j * 2.1 + 0.5));
        }
        return;
      }
      if (kind === 'octopus') {
        // 章鱼：8 条腕各 2 节缓摆 + 轻微上下，头轻摆
        for (let j = 1; j <= 8; j++) {
          const ph = j * 0.8;
          exoRot(g, 'arm' + j + '_1', 'z', 0.15 * k * Math.sin(t + ph));
          exoRot(g, 'arm' + j + '_2', 'z', 0.22 * k * Math.sin(t + ph - 0.7));
          exoRot(g, 'arm' + j + '_1', 'x', 0.06 * k * Math.sin(t * (1.1 / 1.5) + j));
        }
        exoRot(g, 'head', 'y', 0.06 * k * Math.sin(t * (0.9 / 1.5)));
        return;
      }
      if (kind === 'squid') {
        // 鱿鱼：外套膜脉动（mantle 骨缩放），尾鳍轻拍，短腕/长触腕摆
        const p = Math.sin(t);
        exoScale(g, 'mantle', 1 - 0.05 * p * k, 1 + 0.07 * p * k, 1 - 0.05 * p * k);
        exoRot(g, 'fin_L', 'x', 0.30 * k * Math.sin(t * (2.2 / 2.4))); exoRot(g, 'fin_R', 'x', -0.30 * k * Math.sin(t * (2.2 / 2.4)));
        exoRot(g, 'tent_L', 'z', 0.08 * k * Math.sin(t * (2.6 / 2.4))); exoRot(g, 'tent_R', 'z', -0.08 * k * Math.sin(t * (2.6 / 2.4)));
        exoRot(g, 'arms', 'y', 0.07 * k * Math.sin(t * (2.0 / 2.4)));
        return;
      }
      if (kind === 'seahorse') {
        // 海马：背鳍高频扇动（f.flap=9），卷尾 3 节微摆，头轻点（直立朝向沿用导出朝向，不改 root）
        exoRot(g, 'tail_1', 'y', 0.12 * k * Math.sin(t * (1.5 / 9)));
        exoRot(g, 'tail_2', 'y', 0.18 * k * Math.sin(t * (1.5 / 9) - 0.6));
        exoRot(g, 'tail_3', 'y', 0.24 * k * Math.sin(t * (1.5 / 9) - 1.2));
        exoRot(g, 'tail_2', 'z', 0.08 * k * Math.sin(t * (0.8 / 9)));
        exoRot(g, 'fin', 'y', 0.32 * k * Math.sin(t));
        exoRot(g, 'head', 'z', 0.07 * k * Math.sin(t * (1.1 / 9)));
        exoRot(g, 'head', 'y', 0.08 * k * Math.sin(t * (0.8 / 9)));
        return;
      }
      if (kind === 'crab') {
        // 螃蟹：双螯抬举/开合，左右步足交替（侧移步态），身体轻摇
        exoRot(g, 'claw_L', 'z', 0.20 * k * Math.sin(t * 0.5)); exoRot(g, 'claw_L', 'x', 0.14 * k * Math.sin(t * 0.5 + 0.4));
        exoRot(g, 'claw_R', 'z', -0.20 * k * Math.sin(t * 0.5 + 0.5)); exoRot(g, 'claw_R', 'x', -0.14 * k * Math.sin(t * 0.5 + 0.1));
        exoRot(g, 'leg_L', 'z', 0.12 * k * Math.sin(t)); exoRot(g, 'leg_R', 'z', -0.12 * k * Math.sin(t));
        exoRot(g, 'root', 'x', 0.045 * k * Math.sin(t * (1.4 / 3))); exoRot(g, 'root', 'y', 0.05 * k * Math.sin(t * (0.7 / 3)));
        return;
      }
      if (kind === 'shrimp') {
        // 虾：腹部两节 + 尾扇波形屈伸，头/根轻摆
        exoRot(g, 'head', 'y', 0.05 * k * Math.sin(t * (2.2 / 3.2)));
        exoRot(g, 'abd_1', 'z', 0.14 * k * Math.sin(t));
        exoRot(g, 'abd_2', 'z', 0.18 * k * Math.sin(t - 0.6));
        exoRot(g, 'tailfan', 'z', 0.22 * k * Math.sin(t - 1.1));
        exoRot(g, 'root', 'x', 0.05 * k * Math.sin(t * (1.6 / 3.2)));
        return;
      }
    }
    // glb 骨骼鱼「连续 S 形行波 + 转向弯身 + 鳍区顶点驱动」（v4.6 → n1 → m3 → r5 柔韧度重做）：
    //   · 行波（r5）：骨骼 quaternion = restQ · R(axis, A_i·kAmp·sin(θw − lag_i) + bend_i)，A_i 头 0.010 → 尾 0.100 rad、lag 0.76 rad/节
    //     （脊柱曲率分量）；体表侧移包络 A(u)=0.02+0.12·u^2.5 L（u=吻 0→尾尖 1）由顶点着色器连续行波 sin(θw − k·u)、k=5（λ≈1.26L）完成
    //     → 骨段之间没有折角，波动沿体表从吻向尾平滑传播；头端 0.02L + 微反向偏航 0.015L(反相) 保持稳定
    //   · θ：内部时钟 f._wPh，角速度 = 巡航拍频(2.2·freqK) × 实际速度比(spd)，封顶 GLB_WAVE_MAX=4.5 rad/s：
    //     慢游慢摆、冲刺(1.85×)/追猎(2.5×)快摆、停下(spd→0)渐停；幅度 kAmp 随速淡入（慢游 ≈0.4×、冲刺 ≈1.3×，追击再 ×1.2，封顶 1.9）
    //     相位只按 rate×dt 积分 → 与帧率/步长无关（1/60×60、1/20×20、0.1×10 走 1s 结果一致）
    //   · 幅度 kAmp：SWIM.ampK × 速度淡入(spd/0.9) × 追击系数（_alerted/FLEE/HUNT/ATTACK/dash → ×1.2）
    //   · 异形骨架：内部时钟 f._wPh = f.flapBase×mult（蝠鲼/刺鳐×0.5）× 速度比（封顶 max(基准,4.5)）；幅度 (0.45+0.55·min(1,spd))×追击系数
    //   · 转向：按 f.yawV 叠向转弯内侧的弧线弯身（每节最大 GLB_TURN_BEND=0.22 rad，尾端加权），f._bendS 平滑衰减；
    //     同步给行波相位加「尾相偏」θw = θ + bend·GLB_TURN_PHASE（弯身越大尾端越滞后于弧线 → S 形弧，而非整条鱼整体旋转）
    //   · 顶点着色器（g.wave）：身体行波 GLB_WAVE_S=0.14×kAmp（包络见上）；头端反相项 GLB_HEAD_A=0.015L；
    //     鳍区按 _fin/_tip 属性驱动（GLB_FIN_A=0.055×max(kAmp, 0.35·停/近停)，独立鳍相位 f._finPh 按 dt 积分）：
    //     胸鳍 θfin 速率 = 0.5×体波（胸鳍:尾频 = 1:2）+ 停/慢游保底 GLB_FIN_IDLE=1.9 rad/s（缓慢扇动）；左右交替前后划 + 外侧扫、
    //     腹鳍小幅交替、背/臀鳍顺体波行波（−k·u，尖端再滞后 1.3 rad）、尾鳍尾缘滞后 0.9 rad；_jaw 属性让牙/口腔随上下颌
    //   · SWIM.ampK：河豚(0.22)/翻车鱼(0.15)/狮子鱼(0.35) 只微动，鳗形放大；vertical（海豚/虎鲸）绕侧向轴上下拍
    //   · dt>0 推进内部时钟；dt=0 保持当前姿势；dt 未传（外部采样）→ 直接用 phase（鳍相位 = phase×0.5，保持 1:2）
    function wagGlb(f, phase, spdK, dt) {
      const g = f.glb; if (!g) return;
      const k = spdK === undefined ? 1 : spdK;
      const sp = f.sp || SPECIES[f.kind] || {};
      const refSp = Math.max(0.8, ((sp.speed ? (sp.speed[0] + sp.speed[1]) * 0.5 : 1.5)) * (f.scale || 1));   // 该种巡航速（中值×scale）
      // 速度比：NPC 用实际 f.speed / refSp；玩家（state='player'）用调用方 spdK 换算（main.js 的 spdK 0.55..1.13 ↔ 0..1.05 全速）
      // 摆姿/采样工具会把 speed 与 baseSpeed 都置 0（不是真停）→ 按 0.85 巡航给相位；真停（speed→0 且 baseSpeed>0）时 spd→0 尾渐停
      const spd = f.state === 'swim' && f.speed !== undefined
        ? (f.baseSpeed > 0 ? Math.max(0, Math.min(2.5, f.speed / refSp)) : 0.85)
        : Math.max(0, Math.min(2.5, (k - 0.55) / 0.55));
      const chase = (f._alerted || f.ai === 'FLEE' || f.ai === 'HUNT' || f.ai === 'ATTACK' || (f.dash || 0) > 0) ? 1.2 : 1;   // 被追/捕食：幅度 ×1.2
      const freqK = f.freqK || 1;
      if (g.exo) {   // 异形骨架：按种类驱动骨名映射（quaternion / scale）
        exoReset(g);
        const mult = (f.kind === 'manta' || f.kind === 'stingray') ? 0.5 : 1;      // 蝠鲼/刺鳐翼拍取 f.flap 基准的一半
        const baseT = Math.max(0.6, f.flapBase || 3.5) * mult;                     // 巡航相位速度(rad/s)：turtle 3.5 / manta 0.8 / jelly 3.5 / crab 3.0 / seahorse 9…
        if (f._wPh === undefined) f._wPh = (phase / freqK) * mult;
        if (dt !== undefined && dt > 0) f._wPh += Math.min(Math.max(baseT, GLB_WAVE_MAX), baseT * spd) * dt;   // 与速度同步；快拍异形不超过自身基准
        else if (dt === undefined) f._wPh = (phase / freqK) * mult;
        wagExo(g, f.kind, f._wPh, (0.45 + 0.55 * Math.min(1, spd)) * chase);
        return;
      }
      const swp = SWIM[f.kind] || {};
      const ampK = swp.ampK === undefined ? 1 : swp.ampK;
      const aK = (f.kind === 'puffer' || f.kind === 'sunfish' || f.kind === 'lionfish') ? ampK : Math.min(1.35, 0.72 + 0.32 * ampK);   // r5：仅河豚/翻车鱼/狮子鱼保持微动；其余鱼链种类统一到 0.83~1.35（原鲨/金枪/海豚 aK 0.28~0.34 太小 → 尾端摆幅不足 0.10L）
      const nominal = 2.2 * Math.max(0.6, Math.min(1.5, freqK));                 // 巡航相位速度(rad/s)：sardine 3.3 / tuna 3.1 / shark 2.6 / whaleshark 1.3
      const rate = Math.max(0, Math.min(GLB_WAVE_MAX, nominal * spd));           // 速度联动 + 4.5 rad/s 封顶（防虚影）；spd→0 尾渐停
      const kAmp = aK * Math.min(1.3, Math.max(0, spd)) * chase;                 // 幅度：随速线性（慢游 0.4×、巡游 1×、冲刺 1.3× 封顶；停下 0）× 追击系数 1.2
      const finIdle = Math.max(0, 1 - Math.min(1, spd / 0.35));               // 停/近停权重（spd≥0.35 归零 → 巡游/慢游严格 1:2）：胸鳍保底缓慢扇动
      if (dt !== undefined && dt > 0) {
        if (f._wPh === undefined) f._wPh = f.phase || 0;
        f._wPh += rate * dt;
        if (f._finPh === undefined) f._finPh = 0;
        f._finPh += Math.max(GLB_FIN_RATIO * rate, GLB_FIN_IDLE * finIdle) * dt;   // 胸鳍:尾频 = 1:2；停/慢游保底（相位积分，dt 无关）
      } else if (dt === undefined) {                                            // 外部直接喂相位（采样/预览）：原样使用
        f._wPh = phase;
        f._finPh = phase * GLB_FIN_RATIO;
      } else if (f._wPh === undefined) f._wPh = phase;                          // dt=0 首帧：定住当前相位
      const th = f._wPh;
      const finPh = f._finPh === undefined ? th * GLB_FIN_RATIO : f._finPh;
      const finAmpK = Math.max(kAmp, 0.35 * finIdle);                            // 随速缩放；停/近停保底 0.35（缓慢扇动）
      // 转向弯身：yawV>0（右转）→ 尾端向左（外侧）滞留 = 躯干向转弯内侧弯；yawV→0 按 dt*5.5 指数衰减
      const yv = f.yawV || 0;
      const bendTgt = Math.max(-GLB_TURN_BEND, Math.min(GLB_TURN_BEND, -yv * 0.085));
      if (dt !== undefined && dt > 0) f._bendS = (f._bendS || 0) + (bendTgt - (f._bendS || 0)) * (1 - Math.exp(-5.5 * dt));
      else if (dt === undefined) f._bendS = bendTgt;
      const bend = f._bendS || 0;
      const thW = th + bend * GLB_TURN_PHASE;                                   // 尾相偏：弯身时行波相位偏移 → S 形弧
      const ax = swp.vertical ? g.axisSide : g.axisUp;
      const n = g.bones.length;
      for (let i = 0; i < n; i++) {
        const w = n > 1 ? i / (n - 1) : 1;
        const ang = g.amps[i] * kAmp * Math.sin(thW - g.lag[i]);
        _glbQ.setFromAxisAngle(ax[i], ang);
        g.bones[i].quaternion.copy(g.restQ[i]).multiply(_glbQ);
        if (bend !== 0) {   // 弯身始终绕竖直轴（垂直拍尾的海豚/虎鲸也要能左右弯）
          _glbQ.setFromAxisAngle(g.axisUp[i], bend * (0.25 + 0.75 * w));
          g.bones[i].quaternion.multiply(_glbQ);
        }
      }
      if (g.wave) {   // 顶点着色器身体行波：与骨骼同相（θw），连续包络 → 骨段之间平滑无折角（不依赖骨骼数量）
        g.wave.phase.value = thW;
        g.wave.amp.value = GLB_WAVE_S * kAmp;
        g.wave.vert.value = swp.vertical ? 1 : 0;
        if (g.wave.fin) {   // 鳍区顶点驱动：幅度含停顿保底（0.35）；相位 = 独立鳍时钟（1:2 + 停/慢游缓扇）
          g.wave.fin.value.x = GLB_FIN_A * finAmpK;
          g.wave.fin.value.y = finPh;
        }
      }
    }

    // ---- r7 四阶段咬合微动画（glb 鱼；程序化鱼 f.jaw=null 直接跳过）----
    //   普通游动 0~0.08 微呼吸 · 冲刺/追猎（fast 或 ai=HUNT/ATTACK 或 dash）0.25+0.15·sin(t·8.5) · 被咬/受伤 _jawSoft 微张
    //   _biteT>0 的 0.66s 窗口（main.js 贴近可吃目标时每帧续期 → 停在 e≈0 预备段；eatFish/npcEat/bitePlayer 置 0.66 起跳）：
    //   ① 预备 e 0.00–0.10：大张 uJaw 0.97（上颚微抬 / 下颚下压 / 口裂张成弧形椭圆）+ 头后仰蓄力 + 鳃盖外张 / 胸鳍前展
    //   ② 扑咬 e 0.10–0.22（0.12s）：头部前伸拉伸 lunge(−1→+1) + 瞬间合口 0.97→0.05（下颚快提，26/s 快平滑）
    //   ③ 咬住/咀嚼 e 0.22–0.47（0.25s）：uJaw 0.05→0.35→0.05→0.35→0.05（2 次小幅咀嚼）
    //   ④ 吞下 e 0.47–0.66（0.19s）：uJaw 0.05→0.02 闭紧 + 喉部/前躯沿法向膨大 1.06× 回弹（uBite.y 0→1→0）
    //   uBite.x 另在 root 上叠前扑 ≤0.16L / 后仰 ≤0.06L 的临时偏移（调用方每帧先写 base 位置 → 不累积、不改碰撞）
    const GLB_JAW_BITE_T = 0.66;                                 // 咬合计时（s，与 main.js 的 _biteT 初值一致）
    const JAW_PREP_E = 0.10, JAW_SNAP_E = 0.22, JAW_CHEW_E = 0.47;   // 四阶段分界（e = 0.66 − _biteT）
    function jawBiteTarget(e) {                                  // 目标开合度（0=闭 → 1=大张）
      if (e < JAW_PREP_E) return 0.97;                           // ① 预备：大张待咬（near 续期停在本段）
      if (e < JAW_SNAP_E) {                                      // ② 扑咬合口：0.97 → 0.05（ease-out，0.12s）
        const k = (e - JAW_PREP_E) / (JAW_SNAP_E - JAW_PREP_E);
        return 0.97 - 0.92 * (1 - Math.pow(1 - k, 2.2));
      }
      if (e < JAW_CHEW_E) {                                      // ③ 咀嚼：0.05 → 0.35 → 0.05 → 0.35 → 0.05（2 次）
        const k = (e - JAW_SNAP_E) / (JAW_CHEW_E - JAW_SNAP_E);
        return 0.05 + 0.30 * Math.pow(Math.abs(Math.sin(k * Math.PI * 2)), 0.6);
      }
      return 0.05 - 0.03 * Math.min(1, ((e - JAW_CHEW_E) / (GLB_JAW_BITE_T - JAW_CHEW_E)) * 4);   // ④ 吞下：0.05 → 0.02 闭紧
    }
    function driveJaw(f, t, dt, fast) {
      const u = f.jaw; if (!u || !(dt > 0)) return;
      const wv = f.glb && f.glb.wave, bu = wv && wv.bite ? wv.bite.value : null;
      let tgt = 0.04 + 0.04 * Math.sin(t * 2.0 + f.phase);      // 呼吸：0~0.08
      if (fast || f.ai === 'HUNT' || f.ai === 'ATTACK' || (f.dash || 0) > 0) tgt = Math.max(tgt, 0.25 + 0.15 * Math.sin(t * 8.5 + f.phase));   // 冲刺/追猎：0.10~0.40
      if (f._jawSoft > 0) { f._jawSoft -= dt; tgt = Math.max(tgt, 0.22 + 0.05 * Math.sin(t * 11 + f.phase)); }   // 被咬/受伤：微张
      let lunge = 0, puff = 0, gill = 0, kR = 9;
      if (f._biteT > 0) {
        const e = Math.min(GLB_JAW_BITE_T, Math.max(0, GLB_JAW_BITE_T - f._biteT));
        f._biteT -= dt; if (f._biteT < 0) f._biteT = 0;
        tgt = jawBiteTarget(e);
        if (e < JAW_PREP_E) { lunge = -1; gill = 1; kR = 17; }   // ① 蓄力后仰 + 鳃盖外张 + 快速大张
        else if (e < JAW_SNAP_E) {                              // ② 扑咬：lunge −1→+1（ease-out）+ 合口
          const k = (e - JAW_PREP_E) / (JAW_SNAP_E - JAW_PREP_E);
          lunge = -1 + 2 * (1 - Math.pow(1 - k, 2.6)); gill = 1 - 0.55 * k; kR = 26;
        } else if (e < JAW_SNAP_E + 0.10) {                     // ③ 咬住回位（0.10s 内收掉 lunge/gill）
          const k = (e - JAW_SNAP_E) / 0.10;
          lunge = 1 - k; gill = 0.45 * (1 - k); kR = 14;
        } else if (e < JAW_CHEW_E) { kR = 22; }                 // ③ 咀嚼：跟手一点，看得见 0.05→0.35→0.1
        if (e >= JAW_CHEW_E) {                                  // ④ 吞下：喉部膨大 0→1→0（0.19s）
          const k = Math.max(0, Math.min(1, (e - JAW_CHEW_E) / (GLB_JAW_BITE_T - JAW_CHEW_E)));
          puff = Math.max(0, Math.sin(Math.PI * Math.pow(k, 0.85)));
          kR = 14;
        }
      }
      u.value += (tgt - u.value) * (1 - Math.exp(-kR * dt));
      if (bu) {
        bu.x += (lunge - bu.x) * (1 - Math.exp(-24 * dt));      // 前伸/后仰（快跟）
        bu.y += (puff - bu.y) * (1 - Math.exp(-20 * dt));       // 喉部膨大
        bu.z += (gill - bu.z) * (1 - Math.exp(-18 * dt));       // 鳃盖外张 / 胸鳍前展
        const L = f.len * (f.scale || 1);
        f.root.translateX((bu.x >= 0 ? 0.16 : 0.06) * bu.x * L);   // root 小幅临时偏移（≤0.16L；调用方每帧已写 base 位置 → 不累积）
      }
    }

    function spawn(kind, opts) {
      opts = opts || {};
      const sp = SPECIES[kind];
      if (!sp) return null;
      // 按需插队：还没轮到的 glb 鱼种被 spawn → 立刻提到队首优先加载（已加载/加载中/失败则无操作）
      glbNeed(kind);
      // glb 已加载且开关开启 → 用 glb 克隆；否则（或克隆异常）回退程序化 build()
      let built = null;
      if (glbOn() && GLB.tpl[kind]) {
        try { built = buildGlbFish(kind, sp); } catch (e) { built = null; }
      }
      if (!built) built = sp.build(sp, shared);
      const dir = opts.dir !== undefined ? opts.dir : (Math.random() < 0.5 ? 1 : -1);
      const laneZ = opts.z !== undefined ? opts.z : (-5.2 + Math.random() * 7.2);
      const y = opts.y !== undefined ? opts.y : (bounds.yMin + Math.random() * (bounds.yMax - bounds.yMin));
      const x = opts.x !== undefined ? opts.x : -dir * (bounds.halfW + 2.5 + Math.random() * 4.5);
      const f = {
        kind, sp, parts: built, root: built.root, len: built.len,
        glb: built.glb || null,      // glb 骨骼摇尾数据（非 glb 鱼为 null）
        jaw: built.glb && built.glb.wave ? built.glb.wave.jaw : null,   // glb 鱼口裂 uJaw uniform 引用（每条鱼独立；程序化鱼为 null）
        value: sp.value, hp: sp.hp, maxHp: sp.hp, dir,
        speed: sp.speed[0] + Math.random() * (sp.speed[1] - sp.speed[0]),
        baseSpeed: 0,
        x, y, z: laneZ, laneY: y, laneZ,
        wobF: 0.45 + Math.random() * 0.7, wobA: sp.big ? 0.2 + Math.random() * 0.3 : 0.25 + Math.random() * 0.45,   // 鱼多横向平游，上下起伏别太大
        wobZ: sp.big ? 0.25 : 0.3 + Math.random() * 0.45,
        phase: Math.random() * 6.28,
        flap: Math.max(0.6, sp.flap || 3.5),
        state: 'swim', flash: 0, flashOn: false, caughtT: 0, dash: 0, inflate: 0, inflateTarget: 0,
        catchR: built.len * 0.52 + 0.45,
        scale: opts.scale || 1,
        visYaw: dir > 0 ? 0 : Math.PI, turnV: 0, yawV: 0, bankV: 0,   // yawV=角速度（阻尼惯性），bankV=平滑侧倾
        pitchV: 0, _vyS: 0, _lyPrev: y, _head0: dir > 0 ? 0 : Math.PI,   // n1：平滑俯仰 / 垂向速度估计 / 上一帧 laneY / 初始朝向（水母不掉头）
        flapK: 1,
        _fleeZ: 0, _fleeYawT: 0, _fleeYaw: 0, _wasAlerted: false, _turnCd: 0,   // 受惊逃跑偏折 / 群居回头冷却
        _fl: null, _flockAlert: false, _panicFlee: false, _seedT: 0, _magnet: false, _glowK: 0.3, _garden: null,   // D 组：boids 快照 / 群惊（连锁标记）/ 直接威胁种子计时 / 磁力吸取中 / 灯笼发光强度 / 花园鳗（main.js 注入）
      };
      const swp = SWIM[kind] || {};
      f.freqK = swp.freqK || 1;
      f.flapBase = f.flap;                 // 基准拍频（冲刺/受惊只改 flapK 倍率，不动基准）
      f.swimClock = 0;                     // 拍频相位时钟（连续累计，频率切换不跳相）
      f.flapK = 1;
      f.swimMats = [];
      (built.mats || []).forEach(m => {
        if (m.userData && m.userData.swimFreq) { m.userData.swimFreq.value = f.flap * f.freqK; f.swimMats.push(m); }
        if (m.userData && m.userData.swim) {
          m.userData.swim.phase.value = f.phase;
          if (m.userData.swim.ampU) m.userData.swim.ampU.value = m.userData.swim.amp * (swp.ampK === undefined ? 1 : swp.ampK);
        }
      });
      f.swim = null;
      if (built.bodyMat && built.bodyMat.userData && built.bodyMat.userData.swim) f.swim = built.bodyMat.userData.swim;
      if (!f.swim) for (const m of (built.mats || [])) { if (m.userData && m.userData.swim) { f.swim = m.userData.swim; break; } }
      f.swimAmpBase = f.swim && f.swim.ampU ? f.swim.ampU.value : 0;
      // 鳍独立动画元数据：体侧胸鳍（安装角带 y 偏航）拍得快、幅度大；背鳍/臀鳍（体中线，rotation.y≈0）拍得慢、幅度小；每片相位/幅度各不相同
      f._finMeta = (built.fins || []).map((fin, k) => {
        const pect = Math.abs(fin.rotation.y || 0) > 0.3;
        return { fin, pect, ph: k * 1.6 + 0.4, amp: pect ? 0.24 + 0.03 * (k % 2) : 0.10 + 0.02 * (k % 2), spd: pect ? 1.65 : 0.45 };
      });
      // 异形基础姿态（n1）：螃蟹贴底横爬（上下起伏≈0，出生就贴地）；海马直立只微前行（起伏/横摆收小）
      if (kind === 'crab') { f.wobA = Math.min(f.wobA, 0.04); f.wobZ = Math.min(f.wobZ, 0.15); }
      if (kind === 'seahorse') { f.wobA = Math.min(f.wobA, 0.12); f.wobZ = Math.min(f.wobZ, 0.15); }
      const fy0 = floorMinY(f, x, laneZ);
      if (f.y < fy0 || kind === 'crab') { f.y = fy0; f.laneY = fy0; }
      f._lyPrev = f.y;
      f.baseSpeed = f.speed;
      f.root.position.set(x, f.y, laneZ);
      f.root.rotation.y = dir > 0 ? 0 : Math.PI;
      f.root.rotation.order = 'YZX';   // n1：先体轴俯仰(Z)/滚转(X) 后偏航(Y) → roll 恒绕鱼体纵轴、pitch 恒绕侧轴（旧 XYZ 在 yaw≠0/π 时 bank 会变成抬头/低头）
      if (kind === 'gardeneel') { f.root.rotation.order = 'ZYX'; f.root.rotation.set(0, 0, Math.PI / 2); f.speed = 0; f.baseSpeed = 0; }   // D 组：花园鳗默认直立姿态（ZYX：先直立再倾斜，自定义分支接管）
      f.root.scale.setScalar(f.scale);
      if (kind === 'lantern') {        // D 组·灯笼鱼：下颌发光钓球（glb 模型归一化后灯泡位于体长 x≈0.467L / y≈-0.197L，见 build 报告 bbox）
        const gm = new THREE.MeshBasicMaterial({ color: 0xffe3a0, transparent: true, opacity: 0.6, blending: THREE.AdditiveBlending, depthWrite: false });
        const core = new THREE.Mesh(LANTERN_GLOW_G, gm); core.position.set(f.len * 0.467, -f.len * 0.197, 0);
        const hal = new THREE.Mesh(LANTERN_GLOW_G, gm.clone()); hal.position.copy(core.position); hal.renderOrder = 1;
        const grp = new THREE.Group(); grp.add(core); grp.add(hal); f.root.add(grp);
        f._glowMesh = grp; f._glowCore = core; f._glowHalo = hal; f._glowK = 0.3;
      }
      scene.add(f.root);
      list.push(f);
      return f;
    }

    function remove(f) {
      const i = list.indexOf(f);
      if (i >= 0) list.splice(i, 1);
      scene.remove(f.root);
      if (f._glowCore) { f._glowCore.material.dispose(); f._glowHalo.material.dispose(); }   // D 组：灯笼鱼发光点材质（几何共享，不 dispose）
      const isGlb = !!(f.parts && f.parts.glb);
      (f.parts.mats || []).forEach(m => {
        if (m && m.userData && m.userData.glb) { m.dispose(); return; }   // glb 克隆材质：贴图与模板共享，只释放材质本身
        // fixqa E-02：释放该材质持有的全部贴图（旧版只 dispose map/normalMap → roughnessMap/眼贴图/发光贴图等每鱼新建的克隆全部泄漏，92→2180/6min）
        for (const k in m) {
          if (!/Map$/.test(k) || k === 'envMap') continue;
          const t = m[k];
          if (t && t.isTexture && !SHARED_TEX.has(t) && t.dispose) t.dispose();
        }
        m.dispose();
      });
      // fixqa E-02：程序化鱼几何逐鱼新建（旧版从不 dispose → geometries 103→163 / 每次 startGame +23）；glb 鱼几何与模板共享 → 不动
      //   （含少量模块级共享小几何如 G5.sph/FIN.*：three 会在下次渲染时自动重传，仅一次性小开销，换掉整类泄漏）
      if (!isGlb && f.root) f.root.traverse(o => { if (o.isMesh && o.geometry && o.geometry.dispose) o.geometry.dispose(); });
      // fixqa3 E-02/R2-06：glb 骨骼鱼的 SkinnedMesh.skeleton.clone() 每副骨架在首次渲染时懒建一张 boneTexture（DataTexture，~2 张/条）；
      //   旧版 remove() 只释放材质 → 每刷一条鱼 GPU 贴图 +2 永不回落（10 条 +20、6min +831%）。随鱼释放骨架（dispose 会删掉 boneTexture）。
      if (f.root) f.root.traverse(o => { if (o.isSkinnedMesh && o.skeleton && o.skeleton.dispose) o.skeleton.dispose(); });
    }

    function setFlash(f, on) {
      if (f.flashOn === on) return;
      f.flashOn = on;
      for (const m of (f.parts.mats || [])) {
        if (!m || !m.emissive || !m.userData) continue;   // 有些附加材质没有 emissive（如自定义 ShaderMaterial），跳过
        if (on) { m.emissive.setHex(0xffffff); m.emissiveIntensity = 0.75; }
        else { m.emissive.setHex(m.userData.baseHex || 0); m.emissiveIntensity = m.userData.baseEm || 0; }
      }
    }

    // 贴地保护：y 下限 = 海床高度(x,z) + 体高一半×scale + 0.15 缓冲（海床函数由 main.js 注入 bounds.floorY = env.seabedY）
    // 程序化鱼与 glb 鱼的 parts.H 都是 scale=1 时的完整体高（根节点在体心）
    function fishHalfH(f) {
      const h = (f.parts && f.parts.H) || (f.len || 1) * 0.4;
      return h * 0.5 * (f.scale || 1);
    }
    function floorMinY(f, x, z) {
      const fy = typeof bounds.floorY === 'function' ? bounds.floorY(x, z) : NaN;
      return isFinite(fy) ? fy + fishHalfH(f) + 0.15 : -Infinity;
    }

    // ---- D 组·鱼群 boids（同类 NPC 群游）：分离 / 对齐 / 聚合，100ms 分桶（每桶重算 a._fl，≤120 条参与）----
    //   100ms 快照：同种邻居（x±6m / y,z±3.2m）→ 群中心（聚合）· 邻居方向多数（对齐，见下方回头）· 过近邻居推开（分离，sepR≈0.95 体长）
    //   群惊：邻居里有人 _alerted（main.js 猎物分支置位）→ a._flockAlert=true，main.js 让 4.5m 内同种同伴一起逃散；
    //   受惊个体不参与聚合/对齐（让位给既有 flee），威胁消失后 _alerted 复位 → 重新聚回群中心。
    let _flT = -1;
    function flockUpdate(t) {
      if (t - _flT < 0.1) return;
      _flT = t;
      let ns = 0;
      for (let i = 0; i < list.length; i++) {
        const a = list[i];
        if (a.state !== 'swim' || !a.sp.school) continue;
        if (a._garden) { a._fl = null; a._flockAlert = false; continue; }
        if (ns >= 120) { a._fl = null; a._flockAlert = false; continue; }   // 上限 120 条参与 boids（其余照常游动）
        ns++;
        const al = a.len * (a.scale || 1);
        const sepR2 = Math.max(0.49, al * 0.95 * al * 0.95);
        let n = 0, cx = 0, cy = 0, cz = 0, sd = 0, sepZ = 0, sepY = 0, alert = 0;
        for (let j = 0; j < list.length; j++) {
          const b = list[j];
          if (b === a || b.state !== 'swim' || b.kind !== a.kind || b._garden) continue;
          const dx = b.x - a.x;
          if (dx > 9 || dx < -9) continue;
          const dy = b.laneY - a.laneY, dz = (b.laneZ !== undefined ? b.laneZ : b.z) - (a.laneZ !== undefined ? a.laneZ : a.z);
          if (dy > 9 || dy < -9 || dz > 9 || dz < -9) continue;
          if (dx <= 8 && dx >= -8 && dy <= 4 && dy >= -4 && dz <= 9 && dz >= -9) {
            n++; cx += b.x; cy += b.laneY; cz += (b.laneZ !== undefined ? b.laneZ : b.z); sd += b.dir;      // n2：群中心用 laneY（不含个体 wobble）
            if (b._seedT > 0) alert++;                     // 只统计「被玩家/NPC 直接威胁」的同伴（_seedT 由 main.js 置 0.45s，连锁逃跑者不算种子 → 威胁消失后链路自然停止）
          }
          const d2 = dx * dx + dy * dy + dz * dz;
          if (d2 < sepR2) {       // 分离：太近 → 沿 y/z 推开（距离平方反比，x 由各自速度差自然拉开；dz/dy 恰为 0 时按序号奇偶分向，不锁步）
            const w = (sepR2 - d2) / (sepR2 + 0.05), tie = ((i + j) & 1) ? 1 : -1;
            sepZ += (dz > 0 ? 1 : dz < 0 ? -1 : tie) * w; sepY += (dy > 0 ? 1 : dy < 0 ? -1 : -tie) * w;
          }
        }
        a._fl = n ? { n, cx: cx / n, cy: cy / n, cz: cz / n, sd, sepZ: Math.max(-1.5, Math.min(1.5, sepZ)), sepY: Math.max(-1.2, Math.min(1.2, sepY)), alert } : null;
        a._flockAlert = alert > 0;
      }
    }
    function update(t, dt) {
      shared.uTime.value = t;
      flockUpdate(t);
      // ---- 群居鱼（school 属性）：聚合 + 分离 + 对齐（用 100ms 快照 a._fl，逐帧只做指数缓动）
      for (let i = 0; i < list.length; i++) {
        const a = list[i];
        if (a.state !== 'swim' || !a.sp.school) continue;
        if (a._turnCd > 0) a._turnCd -= dt;
        const fl = a._fl;
        if (!fl || !fl.n) continue;
        const k = 1 - Math.exp(-(a._alerted ? 0.25 : 0.9) * dt);     // 聚合轻拉力（dt 无关指数）；受惊时松手让位给逃跑
        if (!a._alerted && !a._magnet) {       // 聚合：向群中心收拢（速率限幅 横 ≤2.4 m/s / 垂 ≤1.2 m/s → 大半径也稳、不瞬移）；磁力吸取中的鱼除外
          const kz = (fl.cz - a.laneZ) * k, ky = (fl.cy - a.laneY) * k, kx = 2.4 * dt, km = 1.2 * dt;
          a.laneZ += Math.max(-kx, Math.min(kx, kz));
          a.laneY += Math.max(-km, Math.min(km, ky));
        }
        if (!a._magnet && (fl.sepZ || fl.sepY)) {       // 分离：过近同伴 → 横向 2.0 m/s / 垂向 1.0 m/s 推开，不再叠模（磁力珠吸取中不推开，避免抵消吸引）
          const sk = 1 - Math.exp(-4.0 * dt);
          a.laneZ += fl.sepZ * 2.0 * sk;
          a.laneY += fl.sepY * 1.0 * sk;
        }
        if (fl.n >= 2 && !a._alerted && a._turnCd <= 0 && fl.sd * a.dir < 0 && (fl.cx - a.x) * a.dir < -1.2) {
          a.dir = -a.dir; a._turnCd = 1.4;      // 正游离群体且多数同伴方向相反 → 回头靠拢（对齐 + 聚合；转向由 visYaw 惯性平滑呈现）
        }
      }
      for (let i = list.length - 1; i >= 0; i--) {
        const f = list[i], p = f.parts, sp = f.sp;
        if (f.state === 'swim') {
          // v3.3 行为状态机：ai/aiT 由 main.js updateFishAI 维护，这里只累计驻留时间
          if (f.ai === undefined) { f.ai = 'IDLE'; f.aiT = 0; }
          f.aiT += dt;
          if (f._garden) {   // D 组·花园鳗：沙中直立（ZYX 欧拉：绕 Z 直立 + 两个方向慢摆），root 中心 = 沙基点 + 体轴×露出长度/2
            const gd = f._garden;
            const rise = gd.rise === undefined ? (gd.rise = 0) : gd.rise;
            const ex = Math.max(0.02, f.len * (f.scale || 1) * gd.expose * rise);      // 露出沙面的长度
            const sw = 0.35 + 0.65 * rise;
            const a1 = gd.swayA * Math.sin(t * gd.swayW + gd.ph) * sw;
            const a2 = gd.swayB * Math.sin(t * 0.63 + gd.ph * 1.7) * sw;
            const rz = Math.PI / 2 + a1, ry = gd.yaw + a2;
            const vx = -Math.sin(a1) * Math.cos(ry), vy = Math.cos(a1) * Math.cos(ry), vz = -Math.sin(ry);
            f.x = gd.baseX; f.z = gd.baseZ; f.y = gd.baseY + ex * 0.5 * vy; f.laneY = f.y; f.laneZ = gd.baseZ;
            f.root.position.set(gd.baseX + vx * ex * 0.5, gd.baseY + vy * ex * 0.5, gd.baseZ + vz * ex * 0.5);
            f.root.rotation.set(0, ry, rz);            // order ZYX（spawn 时设）：Rz(直立+前后摆) · Ry(侧向摆) · Rx
            f.swimClock += f.flapBase * 0.12 * dt;      // 慢相位（不驱动骨骼；仅保持字段连续）
            if (f.flash > 0) { f.flash -= dt; if (f.flash <= 0) { f.flash = 0; setFlash(f, false); } }
            continue;
          }
          // 加减速平滑：f.speed 向目标速度过渡（变化率 ≤ 12/s），受惊/冲刺爆发不再瞬变
          if (f.dash > 0) f.dash -= dt;
          const spdTgt = f.baseSpeed * (f.dash > 0 ? 1.85 : 1);
          const dvCap = 12 * dt;
          const dvWant = (spdTgt - f.speed) * (1 - Math.exp(-10 * dt));
          f.speed += Math.max(-dvCap, Math.min(dvCap, dvWant));
          // 摆尾/身体行波提频：高速（f.speed > baseSpeed×1.2，如冲刺 dash）时 swimFreq×1.3，否则回基准 f.flap*freqK
          const boostTgt = f.speed > f.baseSpeed * 1.2 ? 1.3 : 1;
          f.flapK += (boostTgt - f.flapK) * (1 - Math.exp(-12 * dt));
          const fq = f.flapBase * f.flapK * f.freqK;                 // 当前有效行波频率（基准 flapBase × 加速倍率 × 种类 freqK）
          f.swimClock += f.flapBase * f.flapK * dt;                  // 尾/鳍拍频时钟（按 flapBase*flapK 累计）
          for (let mi = 0; mi < f.swimMats.length; mi++) {
            const m = f.swimMats[mi];
            m.userData.swimFreq.value = fq;                          // uFreq：冲刺时 = 基准×1.3
            if (m.userData.swim && m.userData.swim.phase) m.userData.swim.phase.value = f.phase + f.swimClock * f.freqK - t * fq;   // 相位补偿：改频瞬间波形连续不跳
          }
          if (f.swim && f.swim.ampU && f.swimAmpBase) {
            const refSp = Math.max(0.8, ((sp.speed[0] + sp.speed[1]) * 0.5) * (f.scale || 1));
            f.swim.ampU.value = f.swimAmpBase * (0.5 + 0.62 * Math.min(1.75, f.speed / refSp));
          }
          // 受惊逃跑（小/中型鱼）：laneZ 随机横向偏折 + 偏航斜向扰动，不再只沿玩家 x 轴左右直线窜
          const canFlee = !sp.big && (sp.size || 1) <= 2;
          if (canFlee && f._alerted && !f._wasAlerted) {
            const zone = Math.min(20, (bounds.halfD || 10) - 3);
            f._fleeZ = Math.max(-zone, Math.min(zone, f.laneZ + (Math.random() < 0.5 ? -1 : 1) * (1.0 + Math.random() * 1.9)));
            f._fleeYawT = (Math.random() < 0.5 ? -1 : 1) * (0.2 + Math.random() * 0.3);
          }
          f._wasAlerted = !!f._alerted;
          if (canFlee && f._alerted) {
            // n2：横向折返也带速度状态（≤4.2 m/s、6/s 加速）→ 不再一帧横跳 0.5m（低帧闪现）
            const wZ = Math.max(-4.2, Math.min(4.2, (f._fleeZ - f.laneZ) * 4.2));
            f._vFleeZ = (f._vFleeZ || 0) + (wZ - (f._vFleeZ || 0)) * (1 - Math.exp(-6 * dt));
            f.laneZ += f._vFleeZ * dt;
            f._fleeYaw += (f._fleeYawT - f._fleeYaw) * (1 - Math.exp(-5 * dt));
          } else {
            f._fleeYaw += (0 - f._fleeYaw) * (1 - Math.exp(-2.2 * dt));
            if (f._vFleeZ) f._vFleeZ += (0 - f._vFleeZ) * (1 - Math.exp(-6 * dt));
          }
          // n2：位移沿平滑后的航向 visYaw（转向走弧线、速度连续）→ 不再 dir 一翻位置瞬间反向、身体还在慢慢转的“倒退一抖”
          const poseM = POSE[f.kind] || POSE.default;
          const moveYaw = poseM.fixedYaw ? (f.dir > 0 ? 0 : Math.PI) : (f.visYaw === undefined ? (f.dir > 0 ? 0 : Math.PI) : f.visYaw);
          f.x += Math.cos(moveYaw) * f.speed * dt;
          // 螃蟹贴底横爬（n1）：laneY 恒等于海床贴地下限（不随追逐/躲避上升），配合 wobA≈0.04 不再浮起
          if (f.kind === 'crab') f.laneY = floorMinY(f, f.x, f.laneZ);
          // z 轴 wobble 连续；垂直 wobble 幅度随距贴地下限的余量连续收小（n2：贴地平滑收幅，不再靠底部硬夹 laneY 回弹 → 方波式一抖一抖）
          if (!sp.big) f.z = f.laneZ + Math.sin(t * f.wobF * 0.6 + f.phase * 1.7) * f.wobZ;
          else f.z = f.laneZ + Math.sin(t * f.wobF * 0.5 + f.phase * 1.3) * f.wobZ;
          const fyMin = floorMinY(f, f.x, f.z);
          const clrLane = f.laneY - fyMin;
          const wobY = Math.min(f.wobA, Math.max(0, clrLane - 0.05));
          f._wobY = wobY; f._clrY = clrLane;
          f.y = f.laneY + (sp.big ? Math.sin(t * f.wobF * 0.7 + f.phase) : Math.sin(t * f.wobF + f.phase)) * wobY;
          f.root.position.set(f.x, f.y, f.z);
          const wob = Math.sin(t * f.wobF + f.phase);
          const swK = SWIM[f.kind] || {};
          const pose = POSE[f.kind] || POSE.default;
          const wagK = (swK.wagK === undefined ? 1 : swK.wagK) * pose.yawWob;
          // ---- n1 姿态 1) 航向平滑（不含摆头摆动）：目标 = dir 方向 + 受惊偏折；n2 改临界阻尼 P=3 ↔ 阻尼 12/s（2√(3·12)=12）→ 无过冲、不来回摆，全程 dt 无关指数 ----
          if (f.visYaw === undefined) f.visYaw = f.dir > 0 ? 0 : Math.PI;
          if (f._head0 === undefined) f._head0 = f.visYaw;
          const headTgt = pose.fixedYaw ? f._head0 : ((f.dir > 0 ? 0 : Math.PI) + f._fleeYaw);   // 水母不掉头（保持垂直脉动，不 180° 翻转）
          let dY = headTgt - f.visYaw; while (dY > Math.PI) dY -= Math.PI * 2; while (dY < -Math.PI) dY += Math.PI * 2;
          const sizeK = Math.min(1, f.len * (f.scale || 1) / 3.2);                 // 小鱼灵活、大物迟缓
          const turnRate = 8.6 - 5.6 * sizeK;                                       // rad/s：沙丁鱼≈6.3 · 金枪鱼≈4.2 · 鲨鱼/鲸≈3.0
          const rateLim = Math.min(turnRate, 0.19 / Math.max(0.001, dt));           // 每帧 yaw 步进 ≤0.19 rad（+摆头≤0.06 → 总 <0.25，低帧率也不瞬转）
          const wantV = Math.max(-rateLim, Math.min(rateLim, dY * 3.0));
          f.yawV += (wantV - f.yawV) * (1 - Math.exp(-12 * dt));
          if (f.yawV > rateLim) f.yawV = rateLim; else if (f.yawV < -rateLim) f.yawV = -rateLim;
          f.visYaw += f.yawV * dt; f.turnV = f.yawV;
          // 摆头摆动（体波/尾摆伴生）直接叠加到输出，不进入航向滤波 → 不会为追摆动目标而抖
          const yawWob = (wob * 0.085 + (sp.noWag ? 0 : -Math.sin(f.swimClock * 0.5 + f.phase + 0.5) * 0.16)) * wagK;
          f.root.rotation.y = f.visYaw + yawWob;
          // ---- 2) 垂直运动 → 俯仰：laneY 高度变化率（8/s，dt 无关指数）+ wobble 垂向速度×0.07；贴地余量不足自动收小，尾/吻不插沙 ----
          if (f._lyPrev === undefined) f._lyPrev = f.laneY;
          // n2：被推挤/硬夹造成的 laneY 突跳不进俯仰 —— 只信「合法」垂向运动（≤4 m/s），其余按本帧预算限幅
          const dLane = f.laneY - f._lyPrev;
          const dMax = 4.0 * dt + 0.004;
          const vyLane = Math.max(-2.5, Math.min(2.5, Math.max(-dMax, Math.min(dMax, dLane)) / Math.max(0.008, dt)));
          f._lyPrev = f.laneY;
          f._vyS = (f._vyS || 0) + (vyLane - (f._vyS || 0)) * (1 - Math.exp(-8 * dt));
          const vyWob = Math.cos(t * f.wobF + f.phase) * f.wobF * (f._wobY === undefined ? f.wobA : f._wobY);
          const clearY = f._clrY === undefined ? Math.max(0, f.laneY - floorMinY(f, f.x, f.z)) : f._clrY;   // 距贴地下限的余量（按 laneY，不含 wobble → 不随 wobble 抖）
          const halfLen = Math.max(0.35, f.len * (f.scale || 1) * 0.5);
          const pitchFloor = Math.asin(Math.max(0, Math.min(1, (0.10 + Math.max(0, clearY)) / halfLen)));   // 预留 0.10m 给体高/滚转投影
          const pitchLim = Math.max(0, Math.min(0.35, pose.pitch, pitchFloor));
          const vyP = f._vyS - Math.max(-0.05, Math.min(0.05, f._vyS));            // 0.05 m/s 死区：静止/微漂不起俯仰（平游更稳）
          const pitchTgt = Math.max(-pitchLim, Math.min(pitchLim, Math.atan2(vyP + vyWob * 0.07, Math.max(0.9, f.speed))));
          f.pitchV = (f.pitchV || 0) + (pitchTgt - (f.pitchV || 0)) * (1 - Math.exp(-6 * dt));
          f.pitchV = Math.max(-pitchLim, Math.min(pitchLim, f.pitchV));
          f.root.rotation.z = f.pitchV;
          // ---- 3) 转弯 → 向内侧倾（局部滚转绕鱼体纵轴，'YZX' 顺序下与朝向无关）；直游回正；贴地余量小自动收小 ----
          const rollLim = Math.max(0, Math.min(0.25, pose.roll)) * Math.max(0, Math.min(1, (clearY - 0.14) / 0.6));
          const bankT = Math.max(-rollLim, Math.min(rollLim, -f.yawV * 0.07));
          f.bankV += (bankT - f.bankV) * (1 - Math.exp(-6 * dt));
          f.bankV = Math.max(-rollLim, Math.min(rollLim, f.bankV));
          f.root.rotation.x = f.bankV;
          if (p.tail) {
            const tp = f.swimClock + f.phase;
            const tK = swK.tailK === undefined ? 1 : swK.tailK;
            if (swK.vertical) {   // 鲸豚类：水平尾叶上下拍（绕 z 轴俯仰）
              p.tail.rotation.x = 0; p.tail.rotation.y = Math.sin(tp) * 0.06; p.tail.rotation.z = Math.sin(tp) * (sp.big ? 0.42 : 0.55) * tK;
            } else {
              p.tail.rotation.y = Math.sin(tp) * (sp.big ? 0.6 : 0.95) * tK; p.tail.rotation.z = Math.sin(tp + 0.9) * (sp.big ? 0.16 : 0.32) * tK; p.tail.rotation.x = 0;
            }
            // 尾柄/尾鳍跟随身体行波（同一公式）：否则身体在扭动，尾巴却停在原地
            const bp = p.tail.userData._bp || (p.tail.userData._bp = p.tail.position.clone());
            const si = f.swim;
            if (si) {
              const Lw = si.L || f.len, ampw = si.ampU ? si.ampU.value : si.amp, u = Math.min(1, Math.max(0, bp.x / Lw + 0.5));
              const env = 0.03 + 0.97 * Math.pow(1 - u, 1.9), tk = Math.pow(env, 1.7);
              const swPh = f.swimClock * f.freqK + f.phase + u * 2.9 - 0.28, s1 = Math.sin(swPh);
              p.tail.position.set(
                bp.x - Math.abs(s1) * ampw * tk * Lw * 0.2,
                bp.y + Math.sin(swPh + 1.15) * ampw * 2.6 * env + Math.sin(swPh * 2 + 0.6) * ampw * 2.4 * tk,
                bp.z + s1 * ampw * 3.8 * env
              );
            }
          }
          if (f.kind === 'dolphin' && p.tail) {
            const tp = f.swimClock * 0.6 + f.phase; p.tail.rotation.x = Math.PI / 2; p.tail.rotation.y = Math.sin(tp) * 0.45; p.tail.rotation.z = 0;
            const bp2 = p.tail.userData._bp || (p.tail.userData._bp = p.tail.position.clone());
            const si2 = f.swim;
            if (si2) {
              const Lw = si2.L || f.len, ampw = si2.ampU ? si2.ampU.value : si2.amp, u = Math.min(1, Math.max(0, bp2.x / Lw + 0.5));
              const env = 0.03 + 0.97 * Math.pow(1 - u, 1.9), tk = Math.pow(env, 1.7);
              const swPh = f.swimClock * 0.6 + f.phase + u * 2.9, s1 = Math.sin(swPh);
              p.tail.position.set(bp2.x - Math.abs(s1) * ampw * tk * Lw * 0.2,
                bp2.y + Math.sin(swPh + 1.15) * ampw * 2.6 * env + Math.sin(swPh * 2 + 0.6) * ampw * 2.4 * tk,
                bp2.z + s1 * ampw * 3.8 * env);
            }
          }   // 尾叶静止水平；上下拍动绕横轴（π/2 之后的 rotation.y）
          if (f.glb) {   // Blender glb 骨骼鱼：p.tail 为 null → 上面两段尾叶支路自动绕过，改由 6 根骨骼做正弦摇尾
            const refSp = Math.max(0.8, ((sp.speed[0] + sp.speed[1]) * 0.5) * (f.scale || 1));
            wagGlb(f, f.phase + f.swimClock * f.freqK, 0.5 + 0.62 * Math.min(1.75, f.speed / refSp), dt);   // 幅度×速度系数；dt → 内部行波时钟（封顶 4.5 rad/s）
            if (f.jaw) driveJaw(f, t, dt, false);   // j1 口裂/下颌：呼吸 / 追猎张嘴 / 咬中咀嚼 / 受伤微张
          }
          if (f._finMeta) for (let k = 0; k < f._finMeta.length; k++) {
            const fm = f._finMeta[k];
            fm.fin.rotation.z = Math.sin(f.swimClock * fm.spd + f.phase + fm.ph) * fm.amp;    // 每片独立相位/幅度/速度：胸鳍快(1.65×)幅度大、背臀鳍慢(0.45×)幅度小；随 swimClock 同步提频
          }
          if (p.flippers) p.flippers.forEach((fl, k) => { fl.piv.rotation.x = fl.side * Math.sin(t * 1.7 + f.phase + k * 1.1) * 0.42; fl.piv.rotation.z = Math.sin(t * 1.7 + f.phase + k) * 0.1; });
          if (p.wings) p.wings.forEach(w => { w.mesh.rotation.x = -w.s * (0.26 + Math.sin(t * 1.35 + f.phase) * 0.22); });
          // 下面这些 p.body(=程序化 build 的 body 组，以 L=1 为基准) 的缩放/摇摆在 glb 鱼上会覆盖 model.scale=k（jelly 被缩成 1/3、刺鳐被压扁），glb 鱼改由 wagGlb 的 exo 骨骼动画驱动
          if (!f.glb && f.kind === 'manta' && p.body) p.body.rotation.x = (f.dir > 0 ? 1 : -1) * (0.24 + Math.sin(t * 0.55 + f.phase) * 0.1);   // 滑翔时轻微侧倾（随朝向翻转）
          if (!f.glb && f.kind === 'stingray' && p.body) { p.body.rotation.x = Math.sin(f.swimClock * 0.9 + f.phase) * 0.16; p.body.scale.y = 1 + Math.sin(f.swimClock * 0.9 + f.phase + 0.8) * 0.07; }   // 体盘起伏拍动
          if (!f.glb && f.kind === 'sunfish' && p.body) { p.body.rotation.z = Math.sin(f.swimClock * f.freqK * 0.7 + f.phase) * 0.06; }   // 翻车鱼：背臀鳍划水时轻微前后摇
          if (p.setTent) p.setTent(t, f.phase);
          if (p.anim) p.anim(t, f.phase, dt);
          if (p.lure) { p.lure.bulb.position.y = p.H * 0.68 + Math.sin(t * 2.2 + f.phase) * 0.07; p.lure.glow.position.y = p.lure.bulb.position.y; p.lure.glow.material.opacity = 0.5 + 0.3 * Math.sin(t * 3 + f.phase); }
          if (f.kind === 'jelly') {
            if (!f.glb) { const pulse = 1 + Math.sin(t * 2.0 + f.phase) * 0.07; p.body.scale.set(pulse, 2 - pulse, pulse); }   // glb 水母：伞盖脉动由 wagExo 的 root 骨缩放完成，不能覆盖 model.scale
            f.y += (Math.sin(t * 2.0 + f.phase) > 0.3 ? 0.32 : -0.14) * dt;
            f.root.position.y = f.y;
          }
          // 贴地保护（统一 clamp）：游动/追逐/进食后按当前位置沙面高度重夹，鱼体下缘 ≥ 沙面 + 0.15
          const minY = floorMinY(f, f.x, f.z);
          if (f.y < minY) { f.y = minY; if (f.laneY < minY) f.laneY = minY; f.root.position.y = minY; }
          if (p.glow) p.glow.material.opacity = (f.kind === 'golden' ? 0.26 : 0.3) + 0.12 * Math.sin(t * 2.4 + f.phase);
          if (f._glowMesh) {      // D 组·灯笼鱼：下颌钓球发光点（核心 + 光晕；_glowK 由 main.js 按玩家距离写入 → 靠近更亮）
            const gk = f._glowK === undefined ? 0.3 : f._glowK;
            const tw = 0.86 + 0.14 * Math.sin(t * 3.1 + f.phase);
            f._glowCore.material.opacity = Math.min(1, (0.42 + 0.58 * gk) * tw);
            f._glowHalo.material.opacity = Math.min(0.5, (0.07 + 0.40 * gk) * tw);
            f._glowMesh.scale.setScalar(0.86 + 0.5 * gk + 0.05 * Math.sin(t * 5.3 + f.phase));
            f._glowCore.scale.setScalar(f.len * 0.030);
            f._glowHalo.scale.setScalar(f.len * 0.095);
          }
          if (f.kind === 'puffer') {
            f.inflate += (f.inflateTarget - f.inflate) * Math.min(1, dt * 8);
            f.root.scale.setScalar(f.scale * (1 + f.inflate * 0.26));
          }
          if (Math.abs(f.x) > bounds.halfW + 8) { remove(f); continue; }
        } else if (f.state === 'caught') {
          if (f.ai !== 'EAT') { f.ai = 'EAT'; f.aiT = 0; }   // 被吞：EAT 事件态（无需持续）
          f.aiT += dt;
          f.caughtT += dt;
          const _pr = f._eatenBy;
          if (_pr && _pr.root && _pr.root.parent) {
            // r7 被 NPC 掠食者咬住：叼在口中挣扎摆动 → 被吸入口部缩小消失（0.42s，赶在掠食者「吞下」喉部膨大前）
            const k = Math.min(1, f.caughtT / 0.42);
            const hold = Math.min(1, k / 0.42);                 // 0→1：被咬住拉进口中
            const gulp = Math.max(0, (k - 0.42) / 0.58);        // 0→1：吸入口中消失
            const yaw = _pr.visYaw === undefined ? (f.dir > 0 ? 0 : Math.PI) : _pr.visYaw;
            const pl = _pr.len * (_pr.scale || 1);
            const md = pl * (0.52 - 0.24 * hold) * (1 - 0.55 * gulp);
            const st = Math.sin(f.caughtT * 44 + f.phase) * pl * 0.05 * (1 - gulp);
            const sv = Math.cos(f.caughtT * 39 + f.phase * 1.3) * pl * 0.04 * (1 - gulp);
            f.root.position.set(
              _pr.root.position.x + Math.cos(yaw) * md - Math.sin(yaw) * st,
              _pr.root.position.y + sv,
              _pr.root.position.z - Math.sin(yaw) * md - Math.cos(yaw) * st
            );
            f.root.rotation.set(0, yaw + Math.sin(f.caughtT * 31 + f.phase) * 0.6 * (1 - gulp), Math.sin(f.caughtT * 36 + f.phase) * 0.55 * (1 - gulp));
            f.root.scale.setScalar(Math.max(0.02, f.scale * (1 - 0.22 * hold) * (1 - gulp * gulp) * (1 + (f.inflate || 0) * 0.26)));
            if (k >= 1) { remove(f); continue; }
          } else {
            const k = f.caughtT / 0.34;
            if (f.speed > 0.1) { f.x += Math.sin(f.caughtT * 26 + f.phase) * 1.4 * dt; f.speed *= Math.pow(0.001, dt); }
            f.y += (2.6 + k * 2.2) * dt;
            f.root.position.set(f.x, f.y, f.z);
            f.root.rotation.z = Math.sin(f.caughtT * 24 + f.phase) * 0.35;
            f.root.rotation.y += dt * 5.5 * (f.dir || 1);
            const s = Math.max(0.02, (1 - k * k));
            f.root.scale.setScalar(f.scale * s * (1 + f.inflate * 0.26));
            if (k >= 1) { remove(f); continue; }
          }
        }
        if (f.flash > 0) {
          f.flash -= dt;
          if (f.flash <= 0) { f.flash = 0; setFlash(f, false); if (f.kind === 'puffer') f.inflateTarget = 0; }
        }
      }
    }

    return { SPECIES, list, spawn, remove, update, bounds, setFlash, GLOW_TEX, wagGlb, driveJaw, floorMinY, fishHalfH };
  };

  // 启动优化：fish.js 解析完即开始拉取优先 glb（不等 main.js 建完场景）；createFishSystem 里的 preloadGlb 因 GLB.started 直接返回
  try {
    if (typeof window !== 'undefined' && window.THREE && THREE.GLTFLoader && typeof fetch === 'function') preloadGlb();
  } catch (e) { /* ignore */ }
})();
