// 深海进化 · 场景 v3：写实海底世界
// 组成：深浅水体穹顶 + 指数雾 + 雾幕层、斜射体积光柱（合并 1 draw）、细沙波纹/颗粒/鹅卵石/贝壳、
// 棱角岩层礁石（顶点色斑驳：青苔/珊瑚藻/石灰斑）+ 接触暗影、鹿角/桌状/脑/扇/管状海绵/海葵/海胆/海星、
// 带状海带（顶点摆动着色器，整体合并）、前景剪影海带、8 根礁石塔（covers 语义不变）、
// 海床焦散（着色器注入沙地/岩石/珊瑚材质）、气泡与海洋雪（GPU 漂移）、爆发气泡池。
window.DSF = window.DSF || {};
  // r3：glb 高模活石模式（与 zones.js ENVGLB 同一开关；gltf_loader.js 在 env.js 之前加载）
  // 旧低模岩石（核心礁石带 20 块 + 8 根掩体礁石塔 + 扩展层 72 块礁石丘）不再生成本地几何，
  // 槽位经 env.rockSlots / glowWorld.rockSlots 暴露给 zones.js，由 Blender 活石 glb 实例顶替；
  // ?envglb=0 时整套回退旧程序化低模岩石（与旧版逐位一致）。
  function rockGlbOn() {
    try {
      if (window.DSF_GLB_ENV === false || window.DSF_GLB_ENV === 0 || window.DSF_GLB_ENV === '0') return false;
      if (typeof location !== 'undefined' && location.search) {
        const q = new URLSearchParams(location.search).get('envglb');
        if (q === '0' || q === 'off' || q === 'false') return false;
      }
    } catch (e) { /* ignore */ }
    return !!(window.THREE && THREE.GLTFLoader);
  }

(function () {
  'use strict';

  // ============================================================ 噪声与工具
  function hash(x, y) { const h = Math.sin(x * 127.1 + y * 311.7) * 43758.5453123; return h - Math.floor(h); }
  function noise2(x, y) {
    const ix = Math.floor(x), iy = Math.floor(y), fx = x - ix, fy = y - iy;
    const ux = fx * fx * (3 - 2 * fx), uy = fy * fy * (3 - 2 * fy);
    const a = hash(ix, iy), b = hash(ix + 1, iy), c = hash(ix, iy + 1), d = hash(ix + 1, iy + 1);
    return a + (b - a) * ux + (c - a) * uy + (a - b - c + d) * ux * uy;
  }
  function fbm(x, y) {
    return noise2(x, y) * 0.5 + noise2(x * 2.03, y * 2.01) * 0.25 + noise2(x * 4.1, y * 4.07) * 0.15 + noise2(x * 8.3, y * 8.1) * 0.1;
  }
  function clamp01(v) { return v < 0 ? 0 : v > 1 ? 1 : v; }
  function sstep(a, b, x) { const t = clamp01((x - a) / (b - a)); return t * t * (3 - 2 * t); }
  const TAU = Math.PI * 2;

  // 海床高度：大沙丘 + 细起伏 + 中央浅沟 + 几处浅坑（沙地网格、物体、小地图共用）
  const SEABED_Y = -7.6;
  function seabedY(x, z) {
    const dune = (noise2(x * 0.05 + 3.1, z * 0.065 - 1.7) - 0.5) * 2.5
               + (noise2(x * 0.13 + 0.4, z * 0.15 + 5.2) - 0.5) * 1.15;
    const fine = (noise2(x * 0.42 + 2.0, z * 0.38 + 0.6) - 0.5) * 0.34;
    const trench = -Math.exp(-Math.pow(x / 15, 2)) * 0.45 * (0.65 + 0.35 * noise2(z * 0.08 + 1.3, 2.2));
    const pit1 = -0.5 * Math.exp(-(Math.pow((x + 12) / 2.8, 2) + Math.pow((z + 8) / 2.4, 2)));
    const pit2 = -0.42 * Math.exp(-(Math.pow((x - 18) / 3.2, 2) + Math.pow((z + 5) / 2.8, 2)));
    const pit3 = -0.4 * Math.exp(-(Math.pow((x - 3) / 2.6, 2) + Math.pow((z + 12) / 2.2, 2)));
    return SEABED_Y + dune + fine + trench + pit1 + pit2 + pit3;
  }

  // ============================================================ 小工具（THREE）
  const IDENT = new THREE.Matrix4();
  const _v = new THREE.Vector3(), _n = new THREE.Vector3(), _nm = new THREE.Matrix3();
  const V3 = (x, y, z) => new THREE.Vector3(x, y, z);
  const quatY = (dir) => new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir.clone().normalize());
  function trs(x, y, z, rx, ry, rz, sx, sy, sz) {
    return new THREE.Matrix4().compose(
      V3(x, y, z),
      new THREE.Quaternion().setFromEuler(new THREE.Euler(rx || 0, ry || 0, rz || 0)),
      V3(sx === undefined ? 1 : sx, sy === undefined ? 1 : sy, sz === undefined ? 1 : sz)
    );
  }
  const C = (hex) => new THREE.Color(hex);

  // 合并几何（带顶点色；支持 part.color / 源几何 color / part.colorFn(lx,ly,lz)）
  // v7.6：每 part 可带 meta（对象名/类别/支撑参数）→ 记到 out.userData.parts = [{i0,n,...meta}]（顶点区间），
  //       供悬浮审计探针按真实世界顶点逐实例复核（tools/surface_audit_js.js）。
  function mergeParts(parts) {
    const pos = [], nor = [], col = [], meta = [];
    let off = 0;
    for (const part of parts) {
      const src = part.geo;
      const g = src.index ? src.toNonIndexed() : src;
      const p = g.attributes.position, n = g.attributes.normal, ca = g.attributes.color;
      if (part.meta) meta.push(Object.assign({ i0: off, n: p.count }, part.meta));
      off += p.count;
      const m = part.matrix || IDENT;
      _nm.getNormalMatrix(m);
      const pc = part.color, fn = part.colorFn;
      for (let i = 0; i < p.count; i++) {
        const lx = p.getX(i), ly = p.getY(i), lz = p.getZ(i);
        _v.set(lx, ly, lz).applyMatrix4(m); pos.push(_v.x, _v.y, _v.z);
        _n.set(n.getX(i), n.getY(i), n.getZ(i)).applyMatrix3(_nm).normalize(); nor.push(_n.x, _n.y, _n.z);
        if (fn) { const c = fn(lx, ly, lz); col.push(c.r, c.g, c.b); }
        else if (ca) {
          const r = ca.getX(i), gg = ca.getY(i), b = ca.getZ(i);
          if (pc) col.push(r * pc.r, gg * pc.g, b * pc.b); else col.push(r, gg, b);
        } else if (pc) col.push(pc.r, pc.g, pc.b);
        else col.push(1, 1, 1);
      }
      if (g !== src) g.dispose();
    }
    const out = new THREE.BufferGeometry();
    out.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    out.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
    out.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
    out.computeBoundingSphere();
    if (meta.length) out.userData.parts = meta;
    return out;
  }

  // 轻量几何构建器（管状分枝等，直接写数组，免去大量小几何）
  function makeBuilder() { return { p: [], n: [], c: [] }; }
  function finishBuilder(B) {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(B.p, 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(B.n, 3));
    g.setAttribute('color', new THREE.Float32BufferAttribute(B.c, 3));
    return g;
  }
  function addTubeGeo(B, x0, y0, z0, x1, y1, z1, r0, r1, sides, c0, c1, o) {
    o = o || {};
    const P = B.p, N = B.n, Cc = B.c;
    let ax = x1 - x0, ay = y1 - y0, az = z1 - z0;
    let len = Math.sqrt(ax * ax + ay * ay + az * az);
    if (len < 1e-5) { len = 1e-5; ax = 0; ay = 1e-5; az = 0; }
    const tx = ax / len, ty = ay / len, tz = az / len;
    let ux, uy, uz;
    if (Math.abs(ty) < 0.9) { ux = -tz; uy = 0; uz = tx; } else { ux = 1; uy = 0; uz = 0; }
    const ul = Math.sqrt(ux * ux + uy * uy + uz * uz) || 1; ux /= ul; uy /= ul; uz /= ul;
    const vx = ty * uz - tz * uy, vy = tz * ux - tx * uz, vz = tx * uy - ty * ux;
    const slope = o.noSlope ? 0 : (r0 - r1) / len;
    const inward = !!o.inward;
    const pA = [], pB = [], nrm = [];
    for (let i = 0; i <= sides; i++) {
      const a = i / sides * TAU, ca = Math.cos(a), sa = Math.sin(a);
      const nx = ux * ca + vx * sa, ny = uy * ca + vy * sa, nz = uz * ca + vz * sa;
      const mx = nx + tx * slope, my = ny + ty * slope, mz = nz + tz * slope;
      const nl = Math.sqrt(mx * mx + my * my + mz * mz) || 1;
      nrm.push([mx / nl, my / nl, mz / nl]);
      pA.push([x0 + nx * r0, y0 + ny * r0, z0 + nz * r0]);
      pB.push([x1 + nx * r1, y1 + ny * r1, z1 + nz * r1]);
    }
    const k = inward ? -1 : 1;
    const put = (p, n, c) => { P.push(p[0], p[1], p[2]); N.push(n[0] * k, n[1] * k, n[2] * k); Cc.push(c.r, c.g, c.b); };
    for (let i = 0; i < sides; i++) {
      if (!inward) {
        put(pA[i], nrm[i], c0); put(pA[i + 1], nrm[i + 1], c0); put(pB[i], nrm[i], c1);
        put(pA[i + 1], nrm[i + 1], c0); put(pB[i + 1], nrm[i + 1], c1); put(pB[i], nrm[i], c1);
      } else {
        put(pA[i], nrm[i], c0); put(pB[i], nrm[i], c1); put(pA[i + 1], nrm[i + 1], c0);
        put(pA[i + 1], nrm[i + 1], c0); put(pB[i], nrm[i], c1); put(pB[i + 1], nrm[i + 1], c1);
      }
    }
    if (o.cap) {
      const cn = [-tx, -ty, -tz];
      const tip = [x1, y1, z1];
      for (let i = 0; i < sides; i++) {
        if (!inward) {
          put(pB[i], cn, c1); put(pB[i + 1], cn, c1); put(tip, cn, c1);
        } else {
          put(pB[i], cn, c1); put(tip, cn, c1); put(pB[i + 1], cn, c1);
        }
      }
    }
  }

  // r8：多段弯曲细管（swept tube，buildEnvironment 作用域副本）—— 沿折线做平行移动标架、解析法线（含锥度斜率），可 inward 翻转 / 端面封口
  function bSweep(B, pts, radii, sides, colFn, o) {
    o = o || {};
    const n = pts.length; if (n < 2) return;
    const P = B.p, N = B.n, Cc = B.c, sgn = o.inward ? -1 : 1;
    const T = [];
    for (let i = 0; i < n; i++) {
      const a = pts[Math.max(0, i - 1)], b = pts[Math.min(n - 1, i + 1)];
      let tx = b[0] - a[0], ty = b[1] - a[1], tz = b[2] - a[2];
      const l = Math.sqrt(tx * tx + ty * ty + tz * tz) || 1;
      T.push([tx / l, ty / l, tz / l]);
    }
    let R = Math.abs(T[0][0]) < 0.85 ? [1, 0, 0] : [0, 0, 1];
    let d0 = R[0] * T[0][0] + R[1] * T[0][1] + R[2] * T[0][2];
    R = [R[0] - T[0][0] * d0, R[1] - T[0][1] * d0, R[2] - T[0][2] * d0];
    let rl = Math.sqrt(R[0] * R[0] + R[1] * R[1] + R[2] * R[2]) || 1;
    R = [R[0] / rl, R[1] / rl, R[2] / rl];
    const rings = [];
    for (let i = 0; i < n; i++) {
      const t = T[i];
      const dt = R[0] * t[0] + R[1] * t[1] + R[2] * t[2];
      R = [R[0] - t[0] * dt, R[1] - t[1] * dt, R[2] - t[2] * dt];
      rl = Math.sqrt(R[0] * R[0] + R[1] * R[1] + R[2] * R[2]) || 1;
      R = [R[0] / rl, R[1] / rl, R[2] / rl];
      const Bv = [t[1] * R[2] - t[2] * R[1], t[2] * R[0] - t[0] * R[2], t[0] * R[1] - t[1] * R[0]];
      const i0 = Math.max(0, i - 1), i1 = Math.min(n - 1, i + 1);
      const sx = pts[i1][0] - pts[i0][0], sy = pts[i1][1] - pts[i0][1], sz = pts[i1][2] - pts[i0][2];
      const sl = Math.sqrt(sx * sx + sy * sy + sz * sz) || 1;
      const slope = (radii[i1] - radii[i0]) / sl;
      const ring = [];
      for (let j = 0; j < sides; j++) {
        const a = j / sides * TAU, ca = Math.cos(a), sa = Math.sin(a);
        const rx = R[0] * ca + Bv[0] * sa, ry = R[1] * ca + Bv[1] * sa, rz = R[2] * ca + Bv[2] * sa;
        let nx = rx - t[0] * slope, ny = ry - t[1] * slope, nz = rz - t[2] * slope;
        const nl = Math.sqrt(nx * nx + ny * ny + nz * nz) || 1;
        ring.push([pts[i][0] + rx * radii[i], pts[i][1] + ry * radii[i], pts[i][2] + rz * radii[i], nx / nl * sgn, ny / nl * sgn, nz / nl * sgn]);
      }
      rings.push(ring);
    }
    const cAt = (i) => (colFn ? colFn(i, n > 1 ? i / (n - 1) : 0) : C(0xffffff));
    const put = (q, c) => { P.push(q[0], q[1], q[2]); N.push(q[3], q[4], q[5]); Cc.push(c.r, c.g, c.b); };
    for (let i = 0; i < n - 1; i++) {
      const A = rings[i], Bb = rings[i + 1], ca = cAt(i), cb = cAt(i + 1);
      for (let j = 0; j < sides; j++) {
        const j2 = (j + 1) % sides, a0 = A[j], a1 = A[j2], b0 = Bb[j], b1 = Bb[j2];
        if (!o.inward) { put(a0, ca); put(a1, ca); put(b0, cb); put(a1, ca); put(b1, cb); put(b0, cb); }
        else { put(a0, ca); put(b0, cb); put(a1, ca); put(a1, ca); put(b0, cb); put(b1, cb); }
      }
    }
    if (o.capEnd) {
      const ring = rings[n - 1], c = cAt(n - 1), t = T[n - 1], e = pts[n - 1], s = o.inward ? 1 : -1;
      const ctr = [e[0], e[1], e[2], t[0] * s, t[1] * s, t[2] * s];
      for (let j = 0; j < sides; j++) {
        const a0 = ring[j], a1 = ring[(j + 1) % sides];
        if (!o.inward) { put(a0, c); put(a1, c); put(ctr, c); } else { put(a0, c); put(ctr, c); put(a1, c); }
      }
    }
  }
  // ============================================================ 主入口
  // ========== v7.6 严格贴沙（WORLD-013）：底部环 9 点 对 sandH → 下压 maxGap + margin ==========
  //   口径 = 探针 tools/surface_audit_js.js（与 zones.js seatY / WORLD-012 同源，但作用在「世界坐标顶点」上）：
  //     底部环 = 世界顶点中 y <= minY + max(0.012, 3%高) 的一圈；环心 = 这圈 xz 包围盒中心；R = 圈上顶点到环心最大水平距离；
  //     9 点 = 环心 + 8 方位（每 45°）；每点 y = 该方位上底部环顶点的真实 y（方位最接近者，dot>=0.5；无则 minY）；
  //     gap = y − sandH(x,z)；maxGap = max(9 点 gap)。摆放时下压 maxGap + margin（clamp 0.8m）。
  //   margin：贴面装饰 0.05（略嵌入）/ 根类（海草·海扇·海带）0.06~0.10（根必须插入沙面 ≥0.05m）。
  const _seatV = new THREE.Vector3(), _seatT = new THREE.Matrix4(), _seatW = [];
  function seatGapRange(P, i0, n, sb) {
    let y0 = 1e9, y1 = -1e9;
    for (let i = i0; i < i0 + n; i++) { const y = P[i * 3 + 1]; if (y < y0) y0 = y; if (y > y1) y1 = y; }
    const yb = y0 + Math.max(0.012, 0.03 * (y1 - y0));
    let x0 = 1e9, x1 = -1e9, z0 = 1e9, z1 = -1e9;
    for (let i = i0; i < i0 + n; i++) { if (P[i * 3 + 1] > yb) continue; const x = P[i * 3], z = P[i * 3 + 2]; if (x < x0) x0 = x; if (x > x1) x1 = x; if (z < z0) z0 = z; if (z > z1) z1 = z; }
    const cx = (x0 + x1) / 2, cz = (z0 + z1) / 2;
    let R = 0;
    for (let i = i0; i < i0 + n; i++) { if (P[i * 3 + 1] > yb) continue; const d = Math.hypot(P[i * 3] - cx, P[i * 3 + 2] - cz); if (d > R) R = d; }
    let mg = -1e9;
    for (let k = 0; k < 9; k++) {
      const a = (k - 1) * Math.PI / 4, ca = Math.cos(a), sa = Math.sin(a);
      const sx = cx + (k ? ca * R : 0), sz = cz + (k ? sa * R : 0);
      let y = y0;
      if (k) {
        let bestDot = -2;
        for (let i = i0; i < i0 + n; i++) {
          if (P[i * 3 + 1] > yb) continue;
          const dx = P[i * 3] - cx, dz = P[i * 3 + 2] - cz, dl = Math.hypot(dx, dz);
          if (dl < R * 0.35) continue;
          const dot = (dx * ca + dz * sa) / (dl || 1);
          if (dot > bestDot) { bestDot = dot; y = P[i * 3 + 1]; }
        }
        if (bestDot < 0.5) y = y0;
      }
      const g = y - sb(sx, sz); if (g > mg) mg = g;
    }
    return mg;
  }
  function seatDy(geo, mtx, margin, maxSink, sb) {
    const pa = geo.attributes.position, n = pa.count;
    _seatW.length = 0;
    for (let i = 0; i < n; i++) { _seatV.fromBufferAttribute(pa, i).applyMatrix4(mtx); _seatW.push(_seatV.x, _seatV.y, _seatV.z); }
    const need = seatGapRange(_seatW, 0, n, sb) + (margin === undefined ? 0.05 : margin);
    if (need <= 0) return 0;
    return Math.min(need, maxSink === undefined ? 0.8 : maxSink);
  }
  // 就地下压矩阵（世界 -Y 平移）→ 返回同一 mtx
  function seatMtxS(geo, mtx, margin, maxSink, sb) {
    const dy = seatDy(geo, mtx, margin, maxSink, sb);
    if (dy > 0) { _seatT.makeTranslation(0, -dy, 0); mtx.premultiply(_seatT); }
    return mtx;
  }
  // 海带/海草缓冲（世界坐标直写、无矩阵）：按 meta 顶点区间逐叶求 9 点 gap → 压顶点 y
  function seatBufS(buf, marginOf, sb) {
    if (!buf.meta) return;
    const P = buf.pos;
    for (let pi = 0; pi < buf.meta.length; pi++) {
      const pt = buf.meta[pi], i0 = pt.i0, n = pt.n, mg0 = marginOf ? marginOf(pt.k) : 0.06;
      const mg = seatGapRange(P, i0, n, sb);
      const dy = Math.min(Math.max(0, mg + mg0), 0.8);
      if (dy > 1e-4) for (let i = i0; i < i0 + n; i++) P[i * 3 + 1] -= dy;
    }
  }
  // 共享给 addGlowWorld（第二个 IIFE 同文件但不同作用域）
  window.DSF._seat = { seatMtxS: seatMtxS, seatBufS: seatBufS };
  window.DSF.buildEnvironment = function (scene, renderer, opts) {
    const W = Math.max(24, (opts && opts.halfW) || 46);
    const DEPTH = Math.max(20, (opts && opts.halfD) || 30);
    const SW = (opts && opts.sandHalfW) || W;       // 沙地覆盖半径（可大于核心礁石带）
    const SD = (opts && opts.sandHalfD) || DEPTH;
    const PORTRAIT = window.innerWidth / Math.max(1, window.innerHeight) < 0.8;
    const MOBILE = PORTRAIT || /Android|iPhone|iPad|iPod|Mobile/i.test(navigator.userAgent);
    const uTime = { value: 0 };
    const updaters = [];
    const solids = [];      // 碰撞体：{x,z,r,top} 圆柱（鱼不能游进石头）

    // ---- 配色（整体低饱和自然海色）
    // w4 清澈透亮：中浅水更清透的蔚蓝、背景底色不再发黑（main 每帧按深度覆盖 scene.fog.color）
    scene.fog = new THREE.FogExp2(0x1fa4d2, 0.0022);
    scene.background = new THREE.Color(0x0b2f52);

    // ============================================================ 背景穹顶（水色随深度/方向渐变 + 水体浑浊感）
    const backdropMat = new THREE.ShaderMaterial({
      side: THREE.BackSide, depthWrite: false, fog: false,
      uniforms: { uTime: uTime },
      vertexShader: [
        'varying vec3 vDir;',
        'void main(){ vDir = position - cameraPosition; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }'
      ].join('\n'),
      fragmentShader: [
        'varying vec3 vDir; uniform float uTime;',
        'float h21(vec2 p){ return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }',
        'float vn(vec2 p){ vec2 i = floor(p), f = fract(p); vec2 u = f * f * (3.0 - 2.0 * f);',
        '  return mix(mix(h21(i), h21(i + vec2(1.0, 0.0)), u.x), mix(h21(i + vec2(0.0, 1.0)), h21(i + vec2(1.0, 1.0)), u.x), u.y); }',
        'void main(){',
        '  vec3 d = normalize(vDir);',
        '  float h = d.y;',
        '  // w4 清澈热带海域：深蓝(底) → 中蓝 → 亮青蓝(上) 至少 3 层明显渐变，整体提亮但仍留深蓝层次',
        '  vec3 abyss = vec3(0.0055, 0.0230, 0.0860);',
        '  vec3 deep  = vec3(0.0100, 0.0640, 0.1660);',
        '  vec3 mid   = vec3(0.0190, 0.1480, 0.2820);',
        '  vec3 hi    = vec3(0.0360, 0.2620, 0.3220);',
        '  vec3 top   = vec3(0.0820, 0.4050, 0.3860);',
        '  vec3 col = mix(abyss, deep, smoothstep(-0.78, -0.32, h));',
        '  col = mix(col, mid, smoothstep(-0.32, 0.00, h));',
        '  col = mix(col, hi,  smoothstep(-0.02, 0.40, h));',
        '  col = mix(col, top, smoothstep(0.36, 0.95, h));',
        '  vec2 sp = d.xz / max(0.28, abs(d.y) + 0.38);',
        '  float murk = vn(sp * 2.1 + vec2(uTime * 0.020, 0.0)) * 0.62 + vn(sp * 4.8 - vec2(0.0, uTime * 0.014) + 3.1) * 0.38;',
        '  col *= 0.88 + 0.26 * murk * smoothstep(-0.45, 0.5, h);',
        '  vec3 sunDir = normalize(vec3(0.06, 0.72, -0.68));',
        '  float s = max(dot(d, sunDir), 0.0);',
        '  col += vec3(0.090, 0.240, 0.240) * pow(s, 3.0) * 0.9;',
        '  col += vec3(0.170, 0.420, 0.400) * pow(s, 20.0) * 0.6;',
        '  col += vec3(0.240, 0.230, 0.110) * pow(s, 14.0) * 0.50;   // v9：太阳方向暖金透光核（收紧角度，避免整片泛白）',
        '  vec2 sp2 = d.xz / max(0.20, d.y + 0.16);',
        '  float w1 = sin(sp2.x * 4.0 + uTime * 0.19 + sin(sp2.y * 2.0 + uTime * 0.10) * 1.7);',
        '  float w2 = sin(sp2.y * 3.2 - uTime * 0.15 + sin(sp2.x * 1.6 - uTime * 0.07) * 1.5);',
        '  float surf = smoothstep(0.30, 0.82, h) * pow(max(0.0, w1 * w2 * 0.5 + 0.45), 4.0);',
        '  col += vec3(0.040, 0.135, 0.130) * surf;',
        '  col += (h21(gl_FragCoord.xy) - 0.5) * 0.005;',
        '  gl_FragColor = vec4(max(col, 0.0), 1.0);',
        '}'
      ].join('\n')
    });
    scene.add(new THREE.Mesh(new THREE.SphereGeometry(170, 36, 22), backdropMat));

    // ============================================================ 灯光
    // w4：天光/补光一轮 +10~20%，让水面下更「透亮」（main 每帧按深度覆盖强度）
    const hemi = new THREE.HemisphereLight(0xd9f4ff, 0x2c5a6a, 1.32);
    scene.add(hemi);
    const sun = new THREE.DirectionalLight(0xfff3dc, 2.74);
    sun.position.set(8, 30, 12);
    scene.add(sun);
    const rim = new THREE.DirectionalLight(0x4cb4ea, 0.72);
    rim.position.set(-18, 9, -20);
    scene.add(rim);
    const fill = new THREE.DirectionalLight(0x6cbad2, 0.40);
    fill.position.set(0, -6, 14);
    scene.add(fill);

    // 环境贴图（给材质一点水体反光）
    try {
      const pm = new THREE.PMREMGenerator(renderer);
      const envScene = new THREE.Scene();
      envScene.add(new THREE.Mesh(new THREE.SphereGeometry(10, 16, 12), backdropMat));
      const glow = new THREE.Mesh(new THREE.PlaneGeometry(7, 4), new THREE.MeshBasicMaterial({ color: 0xa8e8ee, side: THREE.DoubleSide }));
      glow.position.set(0, 8.5, 0); glow.rotation.x = Math.PI / 2;
      envScene.add(glow);
      scene.environment = pm.fromScene(envScene, 0.05).texture;
      pm.dispose();
    } catch (e) { /* ignore */ }

    // ============================================================ 焦散（注入标准材质，随海床/岩石表面走）
    const CA_ITER = MOBILE ? 3 : 4;
    const causticFn = [
      'float causticNet(vec2 uv, float time){',
      '  vec2 p = mod(uv * 6.28318, 6.28318) - 250.0;',
      '  vec2 i = p; float c = 1.0; float inten = 0.005;',
      '  for (int n = 0; n < ' + CA_ITER + '; n++) {',
      '    float t = time * (1.0 - (3.5 / float(n + 1)));',
      '    i = p + vec2(cos(t - i.x) + sin(t + i.y), sin(t - i.y) + cos(t + i.x));',
      '    c += 1.0 / length(vec2(p.x / (sin(i.x + t) / inten), p.y / (cos(i.y + t) / inten)));',
      '  }',
      '  c /= float(' + CA_ITER + '); c = 1.17 - pow(c, 1.4);',
      '  return pow(abs(c), 6.6);',   // w5：8.0→6.6 纹路更粗更清楚（焦散网从「淡纹」变成清楚的亮网）
      '}'
    ].join('\n');
    function addCaustics(mat, strength) {
      mat.onBeforeCompile = (sh) => {
        sh.uniforms.uTime = uTime;
        sh.vertexShader = 'varying vec3 vWPos;\nvarying vec3 vWNrm;\nvarying float vWDist;\n' + sh.vertexShader.replace(
          '#include <begin_vertex>',
          [
            '#include <begin_vertex>',
            'vWPos = (modelMatrix * vec4(transformed, 1.0)).xyz;',
            'vWNrm = normalize(mat3(modelMatrix) * normal);',
            'vWDist = distance(vWPos, cameraPosition);'
          ].join('\n')
        );
        sh.fragmentShader = 'varying vec3 vWPos;\nvarying vec3 vWNrm;\nvarying float vWDist;\nuniform float uTime;\n' + causticFn + '\n' + sh.fragmentShader.replace(
          '#include <tonemapping_fragment>',
          [
            '{',
            '  float ca = causticNet(vWPos.xz * 0.091, uTime * 0.40 + 3.0);',   // w5：0.118→0.091 尺度 ×1.3
            '  float upM = clamp(vWNrm.y, 0.0, 1.0);',
            '  float df = 1.0 - smoothstep(16.0, 110.0, vWDist);',   // w5：中远景也保留焦散
            '  gl_FragColor.rgb += vec3(0.86, 0.70, 0.34) * min(ca, 2.2) * (0.10 + 0.90 * upM * upM) * ' + strength.toFixed(3) + ' * df;   // w5：金色焦散（更金 + 厚纹 + 尺度 ×1.3；沙地/礁石/珊瑚可见）',
            '}',
            '#include <tonemapping_fragment>'
          ].join('\n')
        );
      };
      mat.customProgramCacheKey = () => 'caustic_' + strength;
    }

    // ============================================================ 沙地贴图（细沙波纹法线 + 颗粒/斑点颜色）
    const sandTex = (() => {
      const S = MOBILE ? 256 : 384;
      const H = new Float32Array(S * S);
      for (let j = 0; j < S; j++) for (let i = 0; i < S; i++) {
        const u = i / S, v = j / S;
        const warp = Math.sin(u * TAU + Math.sin(v * TAU) * 1.5) * 1.5 + Math.sin(v * TAU * 2 + 1.2) * 0.8;
        const ripple = Math.pow(Math.sin((v * 6 + warp * 0.20 + u * 0.7) * TAU) * 0.5 + 0.5, 1.25);
        H[j * S + i] = clamp01(ripple * 0.62 + fbm(i * 0.03, j * 0.03) * 0.22 + hash(i * 0.37, j * 0.37) * 0.16);
      }
      const dc = document.createElement('canvas'); dc.width = dc.height = S;
      const dx = dc.getContext('2d'); const dimg = dx.createImageData(S, S);
      const nc = document.createElement('canvas'); nc.width = nc.height = S;
      const nx = nc.getContext('2d'); const nimg = nx.createImageData(S, S);
      for (let j = 0; j < S; j++) for (let i = 0; i < S; i++) {
        const p = (j * S + i) * 4, h = H[j * S + i];
        const hR = H[j * S + ((i + 1) % S)], hD = H[((j + 1) % S) * S + i];
        const ddx = (hR - h) * 6.5, ddy = (hD - h) * 6.5;
        const len = Math.sqrt(ddx * ddx + ddy * ddy + 1);
        nimg.data[p] = (-ddx / len * 0.5 + 0.5) * 255;
        nimg.data[p + 1] = (ddy / len * 0.5 + 0.5) * 255;
        nimg.data[p + 2] = (1 / len * 0.5 + 0.5) * 255;
        nimg.data[p + 3] = 255;
        // 颜色：沙黄 + 波纹明暗 + 暗斑（有机碎屑）+ 亮/暗砂粒
        const sh = 0.80 + 0.30 * (h - 0.5);
        const blotch = fbm(i * 0.018 + 7.0, j * 0.018 - 3.0);
        const speck = hash(i * 1.73, j * 2.31);
        let r = 240 * sh, g = 202 * sh, b = 148 * sh;
        const dark = sstep(0.58, 0.80, blotch) * 0.42;
        r = r * (1 - dark) + 156 * dark; g = g * (1 - dark) + 128 * dark; b = b * (1 - dark) + 88 * dark;
        if (speck > 0.965) { r *= 0.58; g *= 0.58; b *= 0.58; }
        else if (speck < 0.035) { r = r * 0.6 + 240 * 0.4; g = g * 0.6 + 230 * 0.4; b = b * 0.6 + 205 * 0.4; }
        dimg.data[p] = Math.min(255, r); dimg.data[p + 1] = Math.min(255, g); dimg.data[p + 2] = Math.min(255, b); dimg.data[p + 3] = 255;
      }
      dx.putImageData(dimg, 0, 0); nx.putImageData(nimg, 0, 0);
      const map = new THREE.CanvasTexture(dc); map.wrapS = map.wrapT = THREE.RepeatWrapping; map.repeat.set(15 * SW / W, 9 * SD / DEPTH); map.anisotropy = 4;
      if ('colorSpace' in map) map.colorSpace = THREE.SRGBColorSpace;
      const nmap = new THREE.CanvasTexture(nc); nmap.wrapS = nmap.wrapT = THREE.RepeatWrapping; nmap.repeat.set(15 * SW / W, 9 * SD / DEPTH); nmap.anisotropy = 4;
      return { map, nmap };
    })();

    const sandStations = (() => {
      const geo = new THREE.PlaneGeometry(SW * 2 + 72, SD * 2 + 64, (opts && opts.sandSegX) || (MOBILE ? 84 : 120), (opts && opts.sandSegY) || (MOBILE ? 34 : 56));
      geo.rotateX(-Math.PI / 2);
      const sp = geo.attributes.position;
      const col = new Float32Array(sp.count * 3);
      for (let i = 0; i < sp.count; i++) {
        const x = sp.getX(i), z = sp.getZ(i);
        sp.setZ(i, z);
        const y = seabedY(x, z);
        sp.setY(i, y);
        const dune = noise2(x * 0.05 + 3.1, z * 0.065 - 1.7) - 0.5;
        const n = fbm(x * 0.16 + 2.2, z * 0.16 - 1.1);
        const patch = sstep(0.52, 0.76, fbm(x * 0.085 - 4.0, z * 0.10 + 3.0));
        let shade = 1.02 + 0.42 * dune + 0.32 * (n - 0.5) + 0.06 * (y - SEABED_Y);
        // 有机碎屑/藻膜暗斑：偏灰绿
        let r = shade * 1.03 * (1 - patch * 0.32), g = shade * 0.99 * (1 - patch * 0.22), b = shade * 0.91 * (1 - patch * 0.42);
        col[i * 3] = r; col[i * 3 + 1] = g; col[i * 3 + 2] = b;
      }
      geo.setAttribute('color', new THREE.BufferAttribute(col, 3));
      geo.computeVertexNormals();
      return geo;
    })();
    const sandMat = new THREE.MeshStandardMaterial({
      vertexColors: true, map: sandTex.map, normalMap: sandTex.nmap, normalScale: new THREE.Vector2(1.55, 1.55),
      roughness: 0.96, metalness: 0.0, envMapIntensity: 0.22, color: 0xfff4e4,
    });
    addCaustics(sandMat, 1.86);   // w5：沙地金色光斑 +24%（1.50→1.86；叠加 6.6 次幂厚纹 + 1.3× 尺度后整体亮/大面积明显）
    const sandMesh = new THREE.Mesh(sandStations, sandMat);
    sandMesh.userData.dsfHard = 'terrain';   // c6：真实网格探针用 env.seabedY（=真实沙面采样器）做地形高度场
    scene.add(sandMesh);

    // ============================================================ 岩石绘制
    const PK = {
      dark: C(0x27363a), base: C(0x62726f), light: C(0x9aa39a),
      moss: C(0x42542a), moss2: C(0x646f38), coralline: C(0x86506a), coralline2: C(0xa87488),
      sand: C(0xc0b088), lime: C(0xa8aa9c),
    };
    const _c1 = new THREE.Color(), _c2 = new THREE.Color();
    function paintRock(x, y, z, nx, ny, nz, r, seed, out, hn) {
      const px = x / r, py = y / r, pz = z / r;
      const n1 = fbm(px * 1.9 + seed, pz * 1.9 + py * 1.2 + seed * 0.37);
      const n2 = fbm(px * 4.3 - seed * 1.1, py * 4.3 + pz * 2.2 + seed);
      const n3 = noise2(px * 11 + seed * 2.1, pz * 11 + py * 7 - seed);
      const up = clamp01(ny * 0.5 + 0.5);
      const band = 0.5 + 0.5 * Math.sin(py * 9.0 + n1 * 3.4 + seed * 2.0);
      const t = clamp01(0.26 + 0.50 * n1 + 0.18 * (n2 - 0.5) + 0.10 * band);
      out.copy(PK.dark).lerp(PK.base, t);
      out.multiplyScalar(0.72 + 0.46 * n3 + 0.22 * (n2 - 0.5));
      // 石灰白斑
      out.lerp(PK.lime, sstep(0.58, 0.84, n1 * 0.65 + n2 * 0.45) * 0.5);
      // 青苔 / 藻类（顶面多）
      const moss = sstep(0.40, 0.72, n2 * 0.72 + up * 0.34 + n1 * 0.16) * (0.30 + 0.55 * up);
      out.lerp(_c2.copy(PK.moss).lerp(PK.moss2, n3), clamp01(moss));
      // 珊瑚藻紫红/粉斑
      const cor = sstep(0.70, 0.90, fbm(px * 3.1 + seed * 3.3 + 7.1, py * 2.4 + pz * 3.1 + 2.2)) * (0.45 + 0.45 * up);
      out.lerp(_c2.copy(PK.coralline).lerp(PK.coralline2, n3), clamp01(cor) * 0.72);
      // 烘焙 AO：底部与背面暗，顶面亮
      out.multiplyScalar((0.54 + 0.56 * sstep(0.0, 0.55, hn)) * (0.60 + 0.54 * up));
      // 底部沾沙
      out.lerp(PK.sand, sstep(0.24, 0.0, hn) * 0.5 * (0.6 + 0.4 * n1));
    }

    const ROCK_DET = MOBILE ? 1 : 2;
    function rockGeo(r, seed, o) {
      o = o || {};
      const det = o.det !== undefined ? o.det : ROCK_DET;
      const g = new THREE.IcosahedronGeometry(r, det);
      const p = g.attributes.position;
      const NC = o.cuts !== undefined ? o.cuts : 6;
      const cuts = [];
      for (let k = 0; k < NC; k++) {
        const a = hash(seed + k * 1.7, 1.3) * TAU;
        const b = (hash(seed + k * 2.1, 2.9) - 0.30) * 0.95;
        const nx = Math.cos(a) * Math.cos(b), ny = Math.sin(b) + 0.12, nz = Math.sin(a) * Math.cos(b);
        const l = Math.hypot(nx, ny, nz) || 1;
        cuts.push([nx / l, ny / l, nz / l, r * (0.58 + hash(seed + k * 3.3, 4.7) * 0.36)]);
      }
      const sy = o.sy !== undefined ? o.sy : (0.60 + hash(seed, 5.5) * 0.26);
      for (let i = 0; i < p.count; i++) {
        let x = p.getX(i), y = p.getY(i), z = p.getZ(i);
        const nx = x / r, ny = y / r, nz = z / r;
        const n1 = fbm(nx * 1.5 + seed, nz * 1.5 + ny * 0.9 + seed * 0.6);
        const n2 = fbm(nx * 3.4 - seed, ny * 3.4 + nz * 1.8 + seed * 1.3);
        const d = 0.76 + 0.46 * n1 + 0.18 * (n2 - 0.5);
        x *= d; y *= d; z *= d;
        const band = Math.sin(ny * 8.5 + seed * 2.2 + n1 * 3.2);
        const notch = 1 - 0.055 * Math.pow(Math.max(0, band), 3);
        x *= notch; z *= notch;
        for (let k = 0; k < cuts.length; k++) {
          const c = cuts[k];
          const dd = x * c[0] + y * c[1] * 1.15 + z * c[2] - c[3];
          if (dd > 0) { x -= c[0] * dd * 0.94; y -= c[1] * dd * 0.94; z -= c[2] * dd * 0.94; }
        }
        y *= sy;
        p.setXYZ(i, x, y, z);
      }
      g.computeVertexNormals();
      const n = g.attributes.normal;
      const col = new Float32Array(p.count * 3);
      for (let i = 0; i < p.count; i++) {
        const yy = p.getY(i);
        paintRock(p.getX(i), yy, p.getZ(i), n.getX(i), n.getY(i), n.getZ(i), r, seed, _c1, clamp01(yy / (r * sy) * 0.5 + 0.5));
        col[i * 3] = _c1.r; col[i * 3 + 1] = _c1.g; col[i * 3 + 2] = _c1.b;
      }
      g.setAttribute('color', new THREE.BufferAttribute(col, 3));
      return g;
    }

    // 礁石塔（前景掩体）：不规则棱角 + 层理台阶 + 平面切削，底埋沙中
    function pillarGeo(r, h, seed) {
      const g = new THREE.CylinderGeometry(r * 0.58, r * 1.10, h, 16, MOBILE ? 7 : 10, false).toNonIndexed();
      const p = g.attributes.position;
      const cuts = [];
      for (let k = 0; k < 7; k++) {
        const a = hash(seed + k * 1.9, 1.3) * TAU;
        const tilt = (hash(seed + k * 2.7, 2.9) - 0.30) * 0.5;
        const nx = Math.cos(a), nz = Math.sin(a), ny = tilt;
        const l = Math.hypot(nx, ny, nz) || 1;
        cuts.push([nx / l, ny / l, nz / l, r * (0.70 + hash(seed + k * 3.4, 4.4) * 0.30)]);
      }
      for (let i = 0; i < p.count; i++) {
        let x = p.getX(i), y = p.getY(i), z = p.getZ(i);
        const t = clamp01(y / h + 0.5);
        const ang = Math.atan2(z, x), ca = Math.cos(ang), sa = Math.sin(ang);
        const dy = y; // 原始局部 y，用于层理
        const strata = Math.sin(t * 15.0 + seed * 4.0 + fbm(ca + seed, t * 2.2 + seed * 0.7) * 2.6);
        const ledge = Math.pow(0.5 + 0.5 * strata, 3.0) * 0.17 - 0.075;
        const n1 = fbm(ca * 1.5 + seed, sa * 1.5 + t * 3.2 + seed * 0.6);
        const n2 = fbm(ca * 3.6 - seed, t * 6.5 + sa * 2.0 + seed * 1.9);
        const rr = 0.80 + 0.40 * n1 + 0.14 * (n2 - 0.5) + ledge;
        const waist = 0.88 + 0.16 * Math.sin(t * Math.PI) + 0.10 * Math.sin(t * 7.0 + seed * 2.0);
        let nx = x * rr * waist, nz = z * rr * waist, ny = dy;
        const tw = 0.14 * t + seed;
        const cs = Math.cos(tw), sn = Math.sin(tw);
        const rx = nx * cs - nz * sn, rz = nx * sn + nz * cs;
        nx = rx; nz = rz;
        for (let k = 0; k < cuts.length; k++) {
          const c = cuts[k];
          const dd = nx * c[0] + ny * c[1] + nz * c[2] - c[3];
          if (dd > 0) { nx -= c[0] * dd; ny -= c[1] * dd; nz -= c[2] * dd; }
        }
        nx += Math.sin(t * 2.0 + seed) * r * 0.12;
        nz += Math.cos(t * 1.7 + seed * 1.3) * r * 0.08;
        p.setXYZ(i, nx, y, nz);
      }
      g.computeVertexNormals();
      const n = g.attributes.normal, p2 = g.attributes.position;
      const col = new Float32Array(p2.count * 3);
      for (let i = 0; i < p2.count; i++) {
        const hn = clamp01(p2.getY(i) / h + 0.5);
        paintRock(p2.getX(i), p2.getY(i), p2.getZ(i), n.getX(i), n.getY(i), n.getZ(i), r, seed, _c1, hn);
        col[i * 3] = _c1.r; col[i * 3 + 1] = _c1.g; col[i * 3 + 2] = _c1.b;
      }
      g.setAttribute('color', new THREE.BufferAttribute(col, 3));
      g.translate(0, h / 2, 0); // 底部 y=0
      return g;
    }

    // ============================================================ 珊瑚/生物调色板（v9：紫/粉/橙/黄/绿/红/蓝紫 多色系，根部暗保留）
    const PAL = [
      { dark: C(0x5e2340), mid: C(0xc24e7e), tip: C(0xffb2ce), pale: C(0xffe2ec) }, // 珊瑚粉
      { dark: C(0x6e2c10), mid: C(0xd8661e), tip: C(0xffb66c), pale: C(0xffe2bc) }, // 橙
      { dark: C(0x35205e), mid: C(0x7244b8), tip: C(0xc2a0f0), pale: C(0xeae0ff) }, // 紫
      { dark: C(0x14463e), mid: C(0x2a9a80), tip: C(0x86e6c8), pale: C(0xd8fff0) }, // 青绿
      { dark: C(0x5c4a10), mid: C(0xd2a224), tip: C(0xffe070), pale: C(0xfff6c8) }, // 黄
      { dark: C(0x661c1c), mid: C(0xc03a2e), tip: C(0xff8a68), pale: C(0xffcdb4) }, // 红
      { dark: C(0x1c2f6e), mid: C(0x4660c0), tip: C(0x9ab4ff), pale: C(0xd8e4ff) }, // 蓝紫
      { dark: C(0x5c1a46), mid: C(0xd0468e), tip: C(0xffb0dc), pale: C(0xffe4f2) }, // v11：品红（原嫩绿，去绿一色）
      { dark: C(0x7a1f4a), mid: C(0xe0559a), tip: C(0xffc0e0), pale: C(0xffe8f4) }, // w5：桃红
      { dark: C(0x16485e), mid: C(0x36a2cc), tip: C(0xa8e8ff), pale: C(0xe0f8ff) }, // w5：海蓝
    ];
    // v11：管状海绵专用调色板 —— 不再借珊瑚 PAL（去掉荧光青绿/嫩绿），改海藻绿 / 棕紫 / 赭 / 灰粉，饱和度更低
    const SPONGE_PALS = [
      { dark: C(0x2b3320), mid: C(0x63703c), tip: C(0xb4b274), pale: C(0xdfd8a8) }, // 海藻绿
      { dark: C(0x2e2429), mid: C(0x6e5668), tip: C(0xc2a6b8), pale: C(0xe6d6de) }, // 棕紫
      { dark: C(0x352718), mid: C(0x7e5e34), tip: C(0xd4ac74), pale: C(0xf0d6ae) }, // 赭
      { dark: C(0x34242c), mid: C(0x845266), tip: C(0xdfaab4), pale: C(0xf2d6dc) }, // 灰粉
    ];
    const FAN_PAL = [
      { dark: C(0x5a2428), mid: C(0xb04438), tip: C(0xf08a68) },
      { dark: C(0x3c2444), mid: C(0x7a44a8), tip: C(0xc79ae0) },
      { dark: C(0x5a4220), mid: C(0xbb8a2a), tip: C(0xf2ce76) },
      { dark: C(0x4a2a2a), mid: C(0x9a4a3a), tip: C(0xe08a60) },
      { dark: C(0x1e3e52), mid: C(0x3a80b0), tip: C(0x8cc8f0) },
      { dark: C(0x5a2a4e), mid: C(0xb8508e), tip: C(0xf0a6cc) },
    ];

    const coralParts = [];   // 合并为单个 mesh（海葵基座/海胆/海星/藻斑等软体装饰 + 未走硬碰撞的软体）
    const hardCoralParts = [];   // c6：硬质珊瑚（鹿角/脑/桌面/管状海绵）独立合并网格 → 真实网格探针可分离检测 + 每条全高保守圆柱
    const _hcv = new THREE.Vector3();   // c6：硬珊瑚保守圆柱顶点量测临时向量（须在铺塔顶附生珊瑚前已初始化）
    const fanParts = [];     // 合并为单个 alpha 扇面 mesh
    const ROCK_GLB = rockGlbOn();   // r3: true → 不生成本地低模岩石几何，只记录槽位（zones.js 用 glb 活石顶替）
    const rockSlots = { cores: [], covers: [], total: 0 };
    const rockParts = [];    // 合并为单个岩石 mesh（含 8 根礁石塔）；ROCK_GLB 时不填充
    const shadows = [];      // 接触暗影
    const anemoneList = [];  // 海葵触手实例
    const pebbleList = [];
    const shellList = [];
    const kelpBuf = { pos: [], col: [], ph: [], ak: [], idx: [], count: 0 };
    const fgKelpBuf = { pos: [], col: [], ph: [], ak: [], idx: [], count: 0 };

    function addShadow(x, z, r, k) {
      if (shadows.length < (MOBILE ? 110 : 200)) shadows.push([x, z, r, k === undefined ? 1 : k]);
    }

    // ---- 鹿角珊瑚（细分枝：枝干暗、枝尖浅）
    function branchCoralGeo(scale, seed, pal) {
      const B = makeBuilder();
      const maxD = MOBILE ? 2 : 3;
      const grow = (px, py, pz, dx, dy, dz, len, rad, depth) => {
        const ex = px + dx * len, ey = py + dy * len, ez = pz + dz * len;
        const cA = pal.dark.clone().lerp(pal.mid, clamp01(0.12 + depth * 0.26));
        const cB = pal.mid.clone().lerp(pal.tip, clamp01(0.25 + depth * 0.28));
        addTubeGeo(B, px, py, pz, ex, ey, ez, rad, rad * 0.76, 4, cA, cB, { cap: depth >= maxD });
        if (depth >= maxD) {
          // 浅色枝尖小帽
          addTubeGeo(B, ex, ey, ez, ex + dx * rad * 1.6, ey + dy * rad * 1.6, ez + dz * rad * 1.6, rad * 0.74, rad * 0.22, 4, cB, pal.pale, {});
          return;
        }
        const n = depth === 0 ? 3 : 2;
        for (let k = 0; k < n; k++) {
          const a = (k / n) * TAU + hash(seed + k, depth * 1.7) * 1.8 + depth * 0.9;
          const tilt = 0.52 + hash(seed * 1.3 + k, depth + 2.3) * 0.48;
          let nx = dx + Math.cos(a) * tilt, ny = dy + 0.42, nz = dz + Math.sin(a) * tilt;
          const l = Math.hypot(nx, ny, nz) || 1;
          grow(ex, ey, ez, nx / l, ny / l, nz / l, len * (0.64 + hash(k, seed + depth) * 0.16), rad * 0.68, depth + 1);
        }
      };
      let sx = (hash(seed, 1.3) - 0.5) * 0.28, sz = (hash(seed, 2.7) - 0.5) * 0.28;
      const sl = Math.hypot(sx, 1, sz);
      grow(0, 0, 0, sx / sl, 1 / sl, sz / sl, scale * 0.72, scale * 0.155, 0);
      return finishBuilder(B);
    }

    // ---- 脑珊瑚（沟回迷宫纹理球，沟暗脊浅）
    function brainCoralGeo(r, seed, pal) {
      const g = new THREE.SphereGeometry(r, MOBILE ? 12 : 18, MOBILE ? 9 : 12);
      const p = g.attributes.position, col = new Float32Array(p.count * 3);
      const base = pal.mid.clone().lerp(pal.tip, 0.35);
      for (let i = 0; i < p.count; i++) {
        const x = p.getX(i), y = p.getY(i), z = p.getZ(i);
        const nx = x / r, ny = y / r, nz = z / r;
        const w1 = Math.sin(ny * 3.4 + seed * 1.7 + Math.sin(nz * 2.6) * 0.9);
        const w2 = Math.sin(nz * 3.0 + seed * 0.9 + Math.sin(nx * 2.8) * 0.8);
        const maze = Math.sin(nx * 8.5 + w1 * 1.7) * Math.sin(nz * 8.5 + w2 * 1.6 + Math.sin(ny * 3.2) * 1.1 + seed);
        const groove = maze * 0.5 + 0.5; // 高=沟
        const k = 1 - 0.085 * Math.pow(groove, 1.7) + 0.035 * (noise2(nx * 6 + seed, nz * 6 + ny * 3) - 0.5);
        p.setXYZ(i, x * k, y * k * 0.70, z * k);
        const c = base.clone().lerp(_c1.copy(pal.dark).multiplyScalar(0.55), Math.pow(groove, 1.25) * 0.88);
        c.multiplyScalar(0.86 + 0.30 * (noise2(nx * 9 + seed * 2, ny * 9 + nz * 5) - 0.5));
        col[i * 3] = c.r; col[i * 3 + 1] = c.g; col[i * 3 + 2] = c.b;
      }
      g.setAttribute('color', new THREE.BufferAttribute(col, 3));
      g.computeVertexNormals();
      return g;
    }

    // ---- 桌状珊瑚（层叠不规则盘 + 放射脊）
    function tableCoralGeo(scale, seed, pal) {
      const parts = [];
      const mkPlate = (rad, th, shade, seed2) => {
        const g = new THREE.CylinderGeometry(rad, rad * 0.84, th, MOBILE ? 14 : 20, 2);
        const p = g.attributes.position, col = new Float32Array(p.count * 3);
        for (let i = 0; i < p.count; i++) {
          let x = p.getX(i), y = p.getY(i), z = p.getZ(i);
          const a = Math.atan2(z, x), d = Math.hypot(x, z) / rad;
          const rim = 1 + 0.13 * Math.sin(a * 5 + seed2) + 0.07 * Math.sin(a * 9 - seed2 * 2.1) + 0.05 * Math.sin(a * 15 + seed2 * 3);
          const lift = 0.11 * rad * Math.pow(d, 3) * (0.6 + 0.4 * Math.sin(a * 4 + seed2)) - 0.05 * rad * d * d;
          p.setXYZ(i, x * rim, y * (y > 0 ? 1.2 : 0.9) + (y > 0 ? lift : lift * 0.2), z * rim);
          const ridge = 0.5 + 0.5 * Math.sin(a * 22 + seed2);
          const c = pal.dark.clone().lerp(pal.mid, clamp01(0.3 + 0.55 * d)).lerp(pal.tip, clamp01(0.32 * ridge + 0.45 * d * d));
          if (y < 0) c.lerp(C(0xbfae92), 0.42);
          c.multiplyScalar(shade);
          col[i * 3] = c.r; col[i * 3 + 1] = c.g; col[i * 3 + 2] = c.b;
        }
        g.setAttribute('color', new THREE.BufferAttribute(col, 3));
        g.computeVertexNormals();
        return g;
      };
      const stem = new THREE.CylinderGeometry(0.24 * scale, 0.48 * scale, 0.95 * scale, 9, 1);
      parts.push({ geo: stem, matrix: trs(0, 0.42 * scale, 0, 0, seed, 0), color: pal.dark.clone().multiplyScalar(0.8) });
      parts.push({ geo: mkPlate(1.22 * scale, 0.16 * scale, 0.95, seed), matrix: trs(0.05 * scale, 0.92 * scale, 0, 0, seed, 0) });
      parts.push({ geo: mkPlate(0.82 * scale, 0.14 * scale, 1.05, seed * 2.3), matrix: trs(-0.26 * scale, 1.12 * scale, 0.10 * scale, 0.04, seed * 2.3, -0.05) });
      return mergeParts(parts);
    }

    // ---- 管状海绵（成簇细长 swept 管：微曲 + 渐放 + 厚唇开口 + 暗内壁）
    function tubeSpongeGeo(scale, seed, pal) {
      const B = makeBuilder();
      // r8：直圆柱硬棱 → 沿曲线扫掠的细管（6 段、12 棱、半径沿长渐变 + 中段微鼓 + 顶端外翻厚唇）
      const n = 5 + Math.floor(hash(seed, 10) * 3);
      for (let i = 0; i < n; i++) {
        const h = (0.44 + hash(i, seed + 1) * 0.9) * scale;
        const rr = (0.095 + hash(i, seed + 2) * 0.05) * scale;
        const ang = i * 2.1 + seed + hash(i, seed + 8) * 0.9, rad = (0.17 + hash(i, seed + 5) * 0.18) * scale;
        const bx = Math.cos(ang) * rad, bz = Math.sin(ang) * rad;
        const leanA = hash(i, seed + 3) * TAU, lean = (0.20 + hash(i, seed + 4) * 0.48) * h;
        const wobA = leanA + 1.3 + hash(i, seed + 9) * 0.9, wob = (0.10 + hash(i, seed + 7) * 0.14) * h;
        const cBot = pal.dark.clone().multiplyScalar(0.85);
        const cTop = pal.mid.clone().lerp(pal.tip, hash(i, seed + 6) * 0.55);
        const pts = [], radii = [], NS = 5;
        for (let q = 0; q <= NS; q++) {
          const t = q / NS, bend = Math.pow(t, 1.7), wv = Math.sin(t * 3.1 + i * 1.7) * wob * t;
          pts.push([
            bx + Math.cos(leanA) * lean * bend + Math.cos(wobA) * wv,
            -0.12 * scale + (h + 0.12 * scale) * t,
            bz + Math.sin(leanA) * lean * bend + Math.sin(wobA) * wv,
          ]);
          radii.push(rr * (0.58 + 0.50 * t) * (1 + 0.10 * Math.sin(t * Math.PI + i)));
        }
        bSweep(B, pts, radii, 12, (q, t) => cBot.clone().lerp(cTop, Math.pow(t, 1.2)), {});
        const e = pts[NS], pv = pts[NS - 1];
        let dx = e[0] - pv[0], dy = e[1] - pv[1], dz = e[2] - pv[2];
        const dl = Math.sqrt(dx * dx + dy * dy + dz * dz) || 1; dx /= dl; dy /= dl; dz /= dl;
        const rT = radii[NS], at = (off, r) => [e[0] + dx * off, e[1] + dy * off, e[2] + dz * off];
        // 厚唇：外翻 → 顶缘 → 内翻
        bSweep(B, [at(-0.03 * scale, rT * 1.0), at(0.012 * scale, rT * 1.17), at(0.034 * scale, rT * 0.95)],
          [rT * 1.0, rT * 1.17, rT * 0.95], 12,
          (q, t) => pal.mid.clone().lerp(pal.pale, 0.35 + 0.65 * t), {});
        // 内壁（反向，暗）+ 腔底
        const dep = Math.min(h * 0.62, rr * 6.5);
        bSweep(B, [at(0.02 * scale, rT * 0.86), at(-dep * 0.55, rT * 0.60), at(-dep, rT * 0.30)],
          [rT * 0.86, rT * 0.60, rT * 0.30], 12,
          (q, t) => C(0x140b11).lerp(C(0x1e1218), t), { inward: true, capEnd: true });
      }
      return finishBuilder(B);
    }

    // ---- 海葵基座（外套膜色带）
    function anemoneBaseGeo(scale, seed, pal) {
      const g = new THREE.CylinderGeometry(0.30 * scale, 0.46 * scale, 0.36 * scale, 14, 2);
      const p = g.attributes.position, col = new Float32Array(p.count * 3);
      for (let i = 0; i < p.count; i++) {
        let x = p.getX(i), y = p.getY(i), z = p.getZ(i);
        const a = Math.atan2(z, x), t = clamp01(y / (0.36 * scale) + 0.5);
        const stripe = 0.5 + 0.5 * Math.sin(a * 16 + seed);
        const bulge = 1 + 0.08 * Math.sin(t * 3.0 + seed) + 0.06 * Math.sin(a * 5 + seed);
        p.setXYZ(i, x * bulge, y, z * bulge);
        const c = pal.dark.clone().lerp(pal.mid, 0.25 + 0.45 * t).lerp(pal.pale, stripe * 0.18 * t);
        c.multiplyScalar(0.75 + 0.35 * t);
        col[i * 3] = c.r; col[i * 3 + 1] = c.g; col[i * 3 + 2] = c.b;
      }
      g.setAttribute('color', new THREE.BufferAttribute(col, 3));
      g.computeVertexNormals();
      g.translate(0, 0.17 * scale, 0);
      return g;
    }

    // ---- 海胆（球体 + 刺）
    function urchinGeo(r, seed) {
      const parts = [{ geo: new THREE.SphereGeometry(r, 10, 7), matrix: trs(0, r * 0.70, 0), color: C(0x1c1424) }];
      const spike = new THREE.ConeGeometry(r * 0.10, r * 2.2, 4);
      spike.translate(0, r * 1.1, 0);
      for (let i = 0; i < (MOBILE ? 22 : 34); i++) {
        const y = 1 - (i / 33) * 2, rr = Math.sqrt(Math.max(0, 1 - y * y)), th = i * 2.39996;
        const d = V3(Math.cos(th) * rr, Math.max(-0.4, y), Math.sin(th) * rr).normalize();
        const pos = d.clone().multiplyScalar(r * 0.85); pos.y += r * 0.70;
        parts.push({
          geo: spike,
          matrix: new THREE.Matrix4().compose(pos, quatY(d), V3(1, 0.75 + hash(i, seed) * 0.55, 1)),
          color: C(0x201a2c).lerp(C(0x5a4a72), hash(i, seed + 2) * 0.7),
        });
      }
      return mergeParts(parts);
    }

    // ---- 海星（五臂穹顶）
    function starfishGeo(r, seed, blue) {
      const rings = 4, segs = 20;
      const pos = [], col = [], idx = [];
      const cA = blue ? C(0x2f5a8a) : C(0x9a4326);
      const cB = blue ? C(0x7fa8c8) : C(0xd88a4e);
      const cEdge = blue ? C(0x1c3550) : C(0x5c2418);
      const cDot = blue ? C(0xc8dce8) : C(0xe8d6b0);
      const pushV = (x, y, z, fr) => {
        pos.push(x, y, z);
        let c = cA.clone().lerp(cB, clamp01(0.35 + 0.5 * (1 - fr)));
        const bump = noise2(x * 7 + seed, z * 7 - seed);
        if (bump > 0.58) c.lerp(cDot, 0.5 * sstep(0.58, 0.78, bump));
        if (fr > 0.65) c.lerp(cEdge, (fr - 0.65) * 1.5 * 0.6);
        c.multiplyScalar(0.8 + 0.3 * (1 - fr * 0.5));
        col.push(c.r, c.g, c.b);
      };
      pushV(0, r * 0.18, 0, 0);
      for (let ri = 1; ri <= rings; ri++) {
        const fr = ri / rings;
        for (let si = 0; si < segs; si++) {
          const a = si / segs * TAU;
          const starR = r * (0.30 + 0.70 * Math.pow(Math.abs(Math.cos(a * 2.5)), 1.6));
          const rad = starR * fr;
          const x = Math.cos(a) * rad, z = Math.sin(a) * rad;
          const dome = r * (0.17 * (1 - fr * fr) + 0.06 * Math.pow(Math.abs(Math.cos(a * 2.5)), 2.0) * (1 - fr * 0.5));
          pushV(x, dome, z, fr);
        }
      }
      for (let si = 0; si < segs; si++) {
        const s2 = (si + 1) % segs;
        idx.push(0, 1 + s2, 1 + si);
      }
      for (let ri = 1; ri < rings; ri++) {
        const o0 = 1 + (ri - 1) * segs, o1 = 1 + ri * segs;
        for (let si = 0; si < segs; si++) {
          const s2 = (si + 1) % segs;
          idx.push(o0 + si, o0 + s2, o1 + si);
          idx.push(o0 + s2, o1 + s2, o1 + si);
        }
      }
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
      g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
      g.setIndex(idx);
      g.computeVertexNormals();
      // 确保法线朝上
      const nar = g.attributes.normal.array;
      if (nar[1] < 0) {
        const ia = g.index.array;
        for (let i = 0; i < ia.length; i += 3) { const t = ia[i + 1]; ia[i + 1] = ia[i + 2]; ia[i + 2] = t; }
        g.computeVertexNormals();
      }
      return g;
    }

    // ---- 扇珊瑚（alpha 纹理，合并成一个 mesh）
    const fanTex = (() => {
      const S = MOBILE ? 192 : 256;
      const c = document.createElement('canvas'); c.width = c.height = S;
      const x = c.getContext('2d');
      x.clearRect(0, 0, S, S);
      x.lineCap = 'round';
      const branch = (x0, y0, ang, len, w, depth) => {
        const x1 = x0 + Math.cos(ang) * len, y1 = y0 - Math.sin(ang) * len;
        x.strokeStyle = 'rgba(255,255,255,0.93)'; x.lineWidth = Math.max(1, w);
        x.beginPath(); x.moveTo(x0, y0); x.lineTo(x1, y1); x.stroke();
        if (depth > 0) {
          branch(x1, y1, ang + 0.30 + hash(x1, y1) * 0.14, len * 0.74, w * 0.72, depth - 1);
          branch(x1, y1, ang - 0.30 - hash(y1, x1) * 0.14, len * 0.74, w * 0.72, depth - 1);
          if (depth > 1) branch(x1, y1, ang + (hash(x0, y1) - 0.5) * 0.25, len * 0.66, w * 0.62, depth - 1);
        }
      };
      branch(S * 0.5, S * 0.97, Math.PI / 2, S * 0.20, S * 0.030, 4);
      branch(S * 0.5, S * 0.97, Math.PI / 2 + 0.52, S * 0.16, S * 0.022, 3);
      branch(S * 0.5, S * 0.97, Math.PI / 2 - 0.52, S * 0.16, S * 0.022, 3);
      // 横脉
      x.strokeStyle = 'rgba(255,255,255,0.38)'; x.lineWidth = 1.2;
      for (let i = 0; i < 40; i++) {
        const a = Math.PI * (0.10 + 0.80 * hash(i, 3)), r0 = S * (0.10 + hash(i, 4) * 0.20), r1 = r0 + S * (0.05 + hash(i, 5) * 0.10);
        x.beginPath();
        x.moveTo(S * 0.5 + Math.cos(a) * r0, S * 0.97 - Math.sin(a) * r0);
        x.lineTo(S * 0.5 + Math.cos(a + 0.22) * r1, S * 0.97 - Math.sin(a + 0.22) * r1);
        x.stroke();
      }
      // 水螅体小点
      x.fillStyle = 'rgba(255,255,255,0.55)';
      for (let i = 0; i < 170; i++) {
        const a = Math.PI * (0.06 + 0.88 * hash(i, 11)), rr = S * Math.sqrt(hash(i, 12)) * 0.42;
        x.beginPath();
        x.arc(S * 0.5 + Math.cos(a) * rr, S * 0.97 - Math.sin(a) * rr, 1.1 + hash(i, 13) * 1.1, 0, TAU);
        x.fill();
      }
      const t = new THREE.CanvasTexture(c);
      if ('colorSpace' in t) t.colorSpace = THREE.SRGBColorSpace;
      t.anisotropy = 4;
      return t;
    })();
    const unitFan = new THREE.PlaneGeometry(1, 1, 1, 2);
    unitFan.translate(0, 0.55, 0);

    function addFan(x, y, z, sc, seed, palIdx, rotOverride, onCover) {
      const pal = palIdx !== undefined ? FAN_PAL[palIdx % FAN_PAL.length] : FAN_PAL[Math.floor(hash(seed, 8.3) * FAN_PAL.length)];
      const rot = rotOverride !== undefined ? rotOverride : hash(seed, 3.3) * TAU;
      fanParts.push({
        geo: unitFan,
        meta: onCover ? { k: 'env.fan', on: 'cover' } : { k: 'env.fan' },
        // v7.6：扇面本地底边在 +0.05（unitFan translate 0.55）→ 旧版整体悬空 0.05~0.25m；底部 9 点 maxGap 下压 + 根插沙 0.06m
        matrix: onCover ? trs(x, y, z, (hash(seed, 2.2) - 0.5) * 0.22, rot, (hash(seed, 4.4) - 0.5) * 0.16, 2.0 * sc, 1.9 * sc, 1)
          : seatMtxS(unitFan, trs(x, y, z, (hash(seed, 2.2) - 0.5) * 0.22, rot, (hash(seed, 4.4) - 0.5) * 0.16, 2.0 * sc, 1.9 * sc, 1), 0.10, 0.8, seabedY),
        colorFn: (lx, ly) => pal.dark.clone().lerp(pal.mid, clamp01(ly * 1.3)).lerp(pal.tip, clamp01((ly - 0.45) * 1.4)),
      });
      addShadow(x, z, sc * 0.8, 0.7);
    }

    function addAnemone(x, y, z, sc, seed, pal) {
      coralParts.push({ geo: anemoneBaseGeo(sc, seed, pal), matrix: trs(x, y, z, 0, hash(seed, 1.1) * TAU, 0), meta: { k: 'env.anemone' } });
      const N = MOBILE ? 18 : 30;
      for (let i = 0; i < N; i++) {
        const a = i * 2.39996 + seed;
        const rr = (0.05 + 0.22 * Math.sqrt((i + 0.5) / N)) * sc;
        const tilt = 0.22 + hash(i, seed + 3) * 0.78;
        const lenS = sc * (0.46 + hash(i, seed + 4) * 0.34);
        const dir = V3(Math.cos(a) * tilt, 1, Math.sin(a) * tilt).normalize();
        const q = quatY(dir);
        q.multiply(new THREE.Quaternion().setFromAxisAngle(V3(0, 1, 0), hash(i, seed + 5) * TAU));
        anemoneList.push({
          x: x + Math.cos(a) * rr, y: y + 0.30 * sc, z: z + Math.sin(a) * rr, q, s: lenS,
          tint: pal.tip.clone().lerp(pal.pale, hash(i, seed + 6) * 0.55),
        });
      }
      addShadow(x, z, sc * 1.1, 0.8);
    }

    // ---- 海带/海草叶片构建（带 aPhase/aK 摆动着色器属性）
    const KC = {
      kelpRoot: C(0x152414), kelpMid: C(0x3a5624), kelpTip: C(0x868b40),
      grassRoot: C(0x1a2a12), grassMid: C(0x486026), grassTip: C(0xa09a4c),
      fgRoot: C(0x020a08), fgMid: C(0x06150f), fgTip: C(0x0b2418),
    };
    // w5：海草 4 色调（原先只有单绿）—— 黄绿 / 深绿→亮绿 / 橄榄金 / 青绿（海草床），每丛按种子取一种
    const GRASS_PALS = [
      { r: C(0x1a2a12), m: C(0x486026), t: C(0xa09a4c) },   // 黄绿（原）
      { r: C(0x0f2a16), m: C(0x2b7030), t: C(0x7fce58) },   // 深绿 → 亮绿
      { r: C(0x1f2a10), m: C(0x5e6a20), t: C(0xd2b64e) },   // 橄榄金
      { r: C(0x1c2e10), m: C(0x557a26), t: C(0xc4d05c) },   // v11：嫩黄绿（原青绿，海草转黄绿/橄榄系）
    ];
    // w5：海带 3 色调（深橄榄 / 褐绿 / 亮青绿）
    const KELP_PALS = [
      { r: C(0x152414), m: C(0x3a5624), t: C(0x868b40) },
      { r: C(0x14220f), m: C(0x4a5a1e), t: C(0xa89a44) },
      { r: C(0x0f2420), m: C(0x256048), t: C(0x74b86c) },
    ];
    const _bladeC = new THREE.Color();
    function addBlade(buf, x, y, z, rotY, h, w, seed, cols, rows, cRoot, cMid, cTip, shade, meta) {
      // r8：直边矩形片 → 弯曲渐细多段叶（根窄→中段最宽→尾尖收尖；弧度 + 扭转 + 叶缘起伏 + 中脉高光）
      const base = buf.count;
      const cs = Math.cos(rotY), sn = Math.sin(rotY);
      const nCols = Math.max(4, cols) + 1;
      if (meta) (buf.meta || (buf.meta = [])).push(Object.assign({ i0: base, n: (rows + 1) * nCols }, meta));
      for (let i = 0; i <= rows; i++) {
        const t = i / rows;
        // 叶形宽度曲线：基部 0.62 → 中段 1.0 → 尾尖 0.03（有收放，非矩形）
        let wf = 0.62 + 0.38 * Math.sin(Math.min(1, t / 0.20) * Math.PI * 0.5);
        wf *= 1 - 0.97 * Math.pow(Math.max(0, (t - 0.48) / 0.52), 1.3);
        wf *= 0.90 + 0.16 * Math.sin(t * 13.0 + seed * 2.3);
        const halfW = w * 0.5 * wf;
        const twist = seed * 1.7 + t * 2.5 + Math.sin(t * 3.6 + seed) * 0.8;
        const twc = Math.cos(twist), tws = Math.sin(twist);
        const bendX = Math.sin(t * 2.4 + seed) * 0.15 * h * Math.pow(t, 1.3) + 0.10 * h * t * t;
        const bendZ = Math.cos(t * 1.9 + seed * 1.5) * 0.09 * h * Math.pow(t, 1.25);
        for (let j = 0; j < nCols; j++) {
          const u = (j / (nCols - 1)) * 2 - 1, edge = Math.abs(u);
          const x0 = u * halfW * (1 + 0.08 * Math.sin(t * 17 + seed * 2.0 + u * 1.3));
          const cup = (1 - edge * edge) * 0.14 * w * (0.25 + 0.75 * t);
          const ruffle = Math.sin(t * 22 + seed * 2.2 + (u > 0 ? 0 : 1.7)) * 0.26 * w * Math.pow(edge, 1.5) * (0.3 + 0.7 * t);
          const z0 = cup + ruffle - 0.03 * w;
          const lx = x0 * twc - z0 * tws, lz = x0 * tws + z0 * twc;
          buf.pos.push(
            x + lx * cs - lz * sn + bendX,
            y + t * h + 0.012 * h * Math.sin(t * 11 + seed),
            z + lx * sn + lz * cs + bendZ
          );
          if (t < 0.42) _bladeC.copy(cRoot).lerp(cMid, t / 0.42);
          else _bladeC.copy(cMid).lerp(cTip, (t - 0.42) / 0.58);
          const rib = 1 - edge * edge;
          const m = (shade || 1) * (0.80 + 0.16 * rib + 0.14 * Math.pow(t, 1.4))
            * (0.86 + 0.24 * noise2(t * 6 + seed * 3, u * 1.8 + seed)) * (1 - 0.10 * edge);
          buf.col.push(_bladeC.r * m, _bladeC.g * m, _bladeC.b * m);
          buf.ph.push(seed * 2.4);
          buf.ak.push(Math.pow(t, 1.35));
        }
        if (i < rows) for (let j = 0; j < nCols - 1; j++) {
          const a = base + i * nCols + j, b2 = a + 1, c = a + nCols, d = c + 1;
          buf.idx.push(a, c, b2, b2, c, d);
        }
      }
      buf.count += (rows + 1) * nCols;
    }
    function addKelpCluster(cx, cz, nBlades, hMin, hMax, wMin, wMax, seedBase, dark) {
      const kp = KELP_PALS[Math.floor(hash(seedBase, 27) * KELP_PALS.length)];
      for (let k = 0; k < nBlades; k++) {
        const x = cx + (hash(seedBase + k, 11) - 0.5) * 1.7;
        const z = cz + (hash(seedBase + k, 12) - 0.5) * 1.5;
        const h = (hMin + hash(seedBase + k, 13) * (hMax - hMin)) * 1.2;     // w5：高度 +20%
        const w = (wMin + hash(seedBase + k, 14) * (wMax - wMin)) * 0.95;    // r8：宽度回落（叶片本身渐细）
        const segs = h > 4 ? 13 : 9;
        const seed = seedBase * 1.3 + k * 2.7;
        const shade = 0.8 + hash(seedBase + k, 15) * 0.4;
        if (dark) addBlade(fgKelpBuf, x, seabedY(x, z) - 0.4, z, hash(seed, 2) * 6.28, h, w, seed, 4, segs, KC.fgRoot, KC.fgMid, KC.fgTip, 1, { k: 'env.fgkelp' });
        else addBlade(kelpBuf, x, seabedY(x, z) - 0.35, z, hash(seed, 2) * 6.28, h, w, seed, 4, segs, kp.r, kp.m, kp.t, shade, { k: 'env.kelp' });
      }
    }
    function addGrassTuft(cx, cz, n, hMin, hMax, seedBase) {
      const gp = GRASS_PALS[Math.floor(hash(seedBase, 26) * GRASS_PALS.length)];
      // r8：每簇 6~10 片、长短不齐、细长多段叶（根 0.06~0.10m → 尾尖）
      const cnt = Math.max(6, Math.min(10, n));
      for (let k = 0; k < cnt; k++) {
        const x = cx + (hash(seedBase + k, 21) - 0.5) * 1.05;
        const z = cz + (hash(seedBase + k, 22) - 0.5) * 0.95;
        const hh = hMin + (0.35 + 0.65 * hash(seedBase + k, 23)) * (hMax - hMin);
        const h = hh * 1.2;
        const seed = seedBase * 1.7 + k * 1.9;
        addBlade(kelpBuf, x, seabedY(x, z) - 0.1, z, hash(seed, 2) * 6.28, h, 0.105 + hash(seedBase + k, 24) * 0.055, seed, 4, 8,
          gp.r, gp.m, gp.t, 0.85 + hash(seedBase + k, 25) * 0.35, { k: 'env.grass' });
      }
    }

    // ============================================================ 布置：礁石（含 8 根 cover 礁石塔）
    const ROCK_N = MOBILE ? 10 : 20;
    for (let i = 0; i < ROCK_N; i++) {
      const x = -W - 3 + (i + 0.5) / ROCK_N * (2 * W + 6) + (hash(i, 11) - 0.5) * 3.4;
      const z = -25 + hash(i, 12) * 17; // -25 .. -8
      const r = 1.2 + hash(i, 13) * 2.6;
      const seed = i * 1.7 + 0.3;
      const sy = 0.60 + hash(seed, 5.5) * 0.26;
      const y = seabedY(x, z) + r * sy * 0.30;
      const top = y + r * sy * 1.05;
      if (ROCK_GLB) {
        rockSlots.cores.push({ i: i, x: x, z: z, y: y, r: r, sy: sy, top: top, solid: solids.length });
        rockSlots.total++;
      } else {
        rockParts.push({ geo: rockGeo(r, seed, { sy }), matrix: trs(x, y, z, (hash(i, 3) - 0.5) * 0.25, hash(i, 14) * TAU, (hash(i, 15) - 0.5) * 0.18), meta: { k: 'env.rock' } });
        addShadow(x, z, r * 1.75, 1);
        // 伴生小石块
        if (hash(i, 16) > 0.35) {
          const r2 = r * (0.32 + hash(i, 17) * 0.28);
          const x2 = x + (hash(i, 18) - 0.5) * r * 2.6, z2 = z + (hash(i, 19) - 0.3) * r * 1.6;
          rockParts.push({ geo: rockGeo(r2, seed + 5.3, { sy: 0.7 }), matrix: trs(x2, seabedY(x2, z2) + r2 * 0.16, z2, 0, hash(i, 20) * TAU, 0), meta: { k: 'env.rock' } });
          addShadow(x2, z2, r2 * 1.8, 0.8);
        }
      }
      solids.push({ x, z, r: r * 1.05, top: top });   // 碰撞槽位保持不变（zones.js 顶替时按新活石实测包围盒原地更新 r/top）
      // 岩石根部海草/藻团
      if (hash(i, 21) > 0.4) addGrassTuft(x + (hash(i, 22) - 0.5) * r * 2.0, z + r * 0.7, 7, 0.55, 1.35, i * 7 + 31);
    }

    // 8 根前景掩体礁石塔（covers 语义：{x,z,r,top}，玩家躲其后）
    const covers = [];
    const coverDefs = [
      [-39, 3.0, 2.5, 1.6], [-27.5, 2.8, 2.1, 0.2], [-16, 3.1, 2.7, 3.2], [-4.5, 2.9, 2.2, 0.9],
      [7.5, 3.0, 2.6, 2.9], [19.5, 2.8, 2.1, 0.5], [30.5, 3.1, 2.7, 3.4], [41, 2.9, 2.3, 1.3],
    ];
    coverDefs.forEach(([cx, cz, origR, origTop], i) => {
      const r = PORTRAIT ? origR * 0.78 : origR;
      const top = PORTRAIT ? origTop * 0.84 : origTop;
      const baseY = seabedY(cx, cz) - 0.9;
      const h = top - baseY;
      const seed = i * 1.7 + 0.6;
      const capR = r * (0.50 + hash(i, 8) * 0.14);
      if (ROCK_GLB) {
        rockSlots.total++;
      } else {
        // 主塔
        rockParts.push({ geo: pillarGeo(r, h, seed), matrix: trs(cx, baseY, cz, 0, i * 0.9 + 0.4, 0, 1 + (hash(i, 6) - 0.5) * 0.18, 1, 0.86 + hash(i, 7) * 0.2), meta: { k: 'env.rock' } });
        addShadow(cx, cz, r * 2.3, 1);
        // 底部伴生巨石
        for (let k = 0; k < 2; k++) {
          const a = hash(i, 30 + k) * TAU;
          const bx = cx + Math.cos(a) * r * (0.95 + hash(i, 32 + k) * 0.45);
          const bz = cz + Math.sin(a) * r * 0.75;
          const br = r * (0.44 + hash(i, 34 + k) * 0.26);
          rockParts.push({ geo: rockGeo(br, seed + 7 + k * 2.3, { sy: 0.72 }), matrix: trs(bx, seabedY(bx, bz) + br * 0.2, bz, 0, hash(i, 36 + k) * TAU, 0), meta: { k: 'env.rock' } });
          addShadow(bx, bz, br * 1.7, 0.85);
        }
        // 塔顶石帽
        rockParts.push({ geo: rockGeo(capR, seed + 3.3, { sy: 0.68 }), matrix: trs(cx + (hash(i, 3) - 0.5) * r * 0.35, top - capR * 0.12, cz - 0.1, 0, hash(i, 9) * TAU, 0), meta: { k: 'env.rock' } });
      }
      // c6：cover 槽位先于 envcoral 入 solids（cover 索引 < envcoral 索引；否则 WORLD-008 的 cover 槽位会指到无 layers 的 envcoral 柱）
      covers.push({ x: cx, z: cz, r, top });
      solids.push({ x: cx, z: cz, r: r * 0.95, top });
      if (ROCK_GLB) rockSlots.covers.push({ i: i, x: cx, z: cz, r: r, top: top, baseY: baseY, h: h, capR: capR, solid: solids.length - 1 });   // c6：指向本塔 cover 圆柱
      // 顶部附生：扇珊瑚 + 鹿角/管状海绵（pushHard → envcoral 保守圆柱，排在本塔 cover 圆柱之后入 solids）
      // fixqa WORLD-013：掩体塔被 glb 海蚀礁柱（reef_rock_g）顶替后，柱顶比旧石帽窄得多（顶层半径 0.69~0.89m）——
      //   扇珊瑚旧位置 cx−0.34r（离轴 0.85m）在柱肩外悬空 1.4~6m（探针 gap 4.4~6.2m）。改为柱心附近（±0.06r）、
      //   尺寸随塔 r 缩放（≤0.78×），底环完全落在 glb 顶层凸包内且根部埋入 0.2m 左右 → 视觉贴顶、探针根插/悬浮 0。
      addFan(cx + (hash(i, 12) - 0.5) * r * 0.12, top + capR * 0.35, cz + (hash(i, 13) - 0.5) * r * 0.12,
        (0.62 + hash(i, 10) * 0.22) * (r / 2.65) * 0.78, seed + 1.1, i % FAN_PAL.length, (hash(i, 11) - 0.5) * 0.5, true);   // 掩体塔顶附生（在石顶，不贴沙）
      const palTop = PAL[(i + 1) % PAL.length];
      pushHard({ geo: tubeSpongeGeo(0.62 + hash(i, 14) * 0.25, seed + 4.4, SPONGE_PALS[i % SPONGE_PALS.length]), matrix: trs(cx + r * 0.18, top + capR * 0.45, cz - 0.35, 0, hash(i, 15) * TAU, 0), meta: { k: 'env.hard', t: 'tube', on: 'cover' } });
      pushHard({ geo: branchCoralGeo(0.62 + hash(i, 16) * 0.25, seed + 6.6, PAL[(i + 2) % PAL.length]), matrix: trs(cx - r * 0.22, top + capR * 0.42, cz - 0.25, 0, hash(i, 17) * TAU, 0), meta: { k: 'env.hard', t: 'branch', on: 'cover' } });
      // 塔脚海带/海草
      addKelpCluster(cx + r * 0.95, cz + 0.2, 2, 3.6, 5.6, 0.46, 0.62, i * 5 + 71, false);
      addGrassTuft(cx - r * 0.8, cz + 0.5, 8, 0.55, 1.4, i * 9 + 91);
      addGrassTuft(cx + r * 0.75, cz - 0.3, 7, 0.5, 1.25, i * 9 + 97);
    });

    // ============================================================ 布置：珊瑚站位
    // c6：硬质珊瑚（鹿角/脑/桌面/管状海绵）→ 独立硬网格 + 按真实世界顶点求全高保守圆柱（与 zones/flora 硬珊瑚同一口径，_hcv 在文件上方已声明）
    function hardCoralSolid(geo, matrix) {
      const pa = geo && geo.attributes && geo.attributes.position; if (!pa) return;
      const cx = matrix.elements[12], cz = matrix.elements[14];
      let mr = 0, top = -1e9, bot = 1e9;
      for (let i = 0; i < pa.count; i++) {
        _hcv.fromBufferAttribute(pa, i).applyMatrix4(matrix);
        const d = Math.hypot(_hcv.x - cx, _hcv.z - cz); if (d > mr) mr = d;
        if (_hcv.y > top) top = _hcv.y; if (_hcv.y < bot) bot = _hcv.y;
      }
      solids.push({ x: cx, z: cz, r: mr * 1.03 + 0.03, top: top + 0.47, y0: bot - 0.45, c6: 'envcoral', envCoral: true });   // ±0.45：zones 会按真实沙面整体抬升网格（≤0.3m）
    }
    function pushHard(part) {
      if (!(part.meta && part.meta.on)) seatMtxS(part.geo, part.matrix, 0.02, 0.8, seabedY);   // v7.6 贴沙：底部 9 点 maxGap 下压（cover 顶面装饰不动）
      hardCoralParts.push(part); hardCoralSolid(part.geo, part.matrix);
    }
    function placeCoralStation(x, z, kind, sc, seed) {
      const pal = PAL[Math.floor(hash(seed, 5.7) * PAL.length)];
      const y = seabedY(x, z);
      const rot = hash(seed, 9.1) * TAU;
      if (kind === 0) {
        pushHard({ geo: branchCoralGeo(sc, seed, pal), matrix: trs(x, y - 0.08, z, 0, rot, 0), meta: { k: 'env.hard', t: 'branch' } });
        addShadow(x, z, sc * 0.95, 0.9);
      } else if (kind === 1) {
        const r = 0.62 * sc;
        pushHard({ geo: brainCoralGeo(r, seed, pal), matrix: trs(x, y + r * 0.34, z, 0, rot, 0), meta: { k: 'env.hard', t: 'brain' } });
        addShadow(x, z, r * 1.55, 0.9);
      } else if (kind === 2) {
        pushHard({ geo: tableCoralGeo(sc, seed, pal), matrix: trs(x, y - 0.05, z, 0, rot, 0), meta: { k: 'env.hard', t: 'table' } });
        addShadow(x, z, sc * 1.5, 0.85);
      } else if (kind === 3) {
        addFan(x, y - 0.05, z, sc * 1.0, seed, Math.floor(hash(seed, 6.1) * FAN_PAL.length));
      } else if (kind === 4) {
        pushHard({ geo: tubeSpongeGeo(sc, seed, SPONGE_PALS[Math.floor(hash(seed, 5.9) * SPONGE_PALS.length)]), matrix: trs(x, y - 0.05, z, 0, rot, 0), meta: { k: 'env.hard', t: 'tube' } });
        addShadow(x, z, sc * 0.85, 0.85);
      } else if (kind === 5) {
        addAnemone(x, y - 0.02, z, sc, seed, pal);
      } else {
        // 小型组合：管状海绵 + 鹿角小枝
        pushHard({ geo: tubeSpongeGeo(sc * 0.7, seed + 1.2, SPONGE_PALS[Math.floor(hash(seed, 6.9) * SPONGE_PALS.length)]), matrix: trs(x, y - 0.04, z, 0, rot, 0), meta: { k: 'env.hard', t: 'tube' } });
        pushHard({ geo: branchCoralGeo(sc * 0.5, seed + 3.4, PAL[(Math.floor(seed) + 1) % PAL.length]), matrix: trs(x + sc * 0.55, y - 0.05, z + sc * 0.2, 0, rot * 1.7, 0), meta: { k: 'env.hard', t: 'branch' } });
        addShadow(x, z, sc * 0.9, 0.8);
      }
    }
    const CORAL_N = MOBILE ? 15 : 34;                       // w5：32→34（+6%）/ 手机 14→15
    for (let i = 0; i < CORAL_N; i++) {
      const x = -W + 1.5 + (i + 0.5) / CORAL_N * (2 * W - 3) + (hash(i, 31) - 0.5) * 4.5;
      const z = -17.5 + hash(i, 32) * 12.5;
      const sc = 0.8 + hash(i, 33) * 0.9;
      placeCoralStation(x, z, i % 7, sc, i * 3.1 + 0.7);
    }
    // 岩石旁/沙地上的补充小珊瑚丛
    for (let i = 0; i < (MOBILE ? 7 : 14); i++) {              // w5：12→14 丛小珊瑚（补充层次）
      const x = -W + (i + 0.5) / (MOBILE ? 7 : 14) * (2 * W) + (hash(i, 51) - 0.5) * 5;
      const z = -15 + hash(i, 52) * 10;
      const sc = 0.55 + hash(i, 53) * 0.5;
      placeCoralStation(x, z, (i + 3) % 6, sc, i * 4.7 + 13);
    }

    // 海胆 / 海星（趴在沙上）
    const ECHINO_N = MOBILE ? 4 : 10;
    for (let i = 0; i < ECHINO_N; i++) {
      const x = -W + 2 + (i + 0.5) / ECHINO_N * (2 * W - 4) + (hash(i, 41) - 0.5) * 6;
      const z = -13 + hash(i, 42) * 9.5;
      const y = seabedY(x, z);
      if (i % 2 === 0) {
        const r = 0.26 + hash(i, 43) * 0.16;
        coralParts.push({ geo: urchinGeo(r, i * 1.3), matrix: trs(x, y + 0.02, z, (hash(i, 44) - 0.5) * 0.3, hash(i, 45) * TAU, 0), meta: { k: 'env.urchin' } });
        addShadow(x, z, r * 2.2, 0.85);
      } else {
        const r = 0.42 + hash(i, 44) * 0.26;
        coralParts.push({ geo: starfishGeo(r, i * 2.1, i % 5 === 3), matrix: trs(x, y + 0.03, z, (hash(i, 46) - 0.5) * 0.2, hash(i, 45) * TAU, (hash(i, 47) - 0.5) * 0.2), meta: { k: 'env.starfish' } });
        addShadow(x, z, r * 1.5, 0.7);
      }
    }
    // 礁石表面的藻类/海绵薄层斑块（贴片球）
    for (let i = 0; i < (MOBILE ? 4 : 8); i++) {
      const x = -W + 3 + (i + 0.5) / (MOBILE ? 4 : 8) * (2 * W - 6) + (hash(i, 61) - 0.5) * 5;
      const z = -18 + hash(i, 62) * 12;
      const r = 0.5 + hash(i, 63) * 0.7;
      const pal = PAL[(i + 4) % PAL.length];
      const g = new THREE.SphereGeometry(r, 10, 6);
      const gp = g.attributes.position, gcol = new Float32Array(gp.count * 3);
      for (let k = 0; k < gp.count; k++) {
        const nx = gp.getX(k) / r, ny = gp.getY(k) / r, nz = gp.getZ(k) / r;
        const kk = 0.82 + 0.32 * noise2(nx * 3 + i, nz * 3 + ny * 2);
        gp.setXYZ(k, gp.getX(k) * kk, gp.getY(k) * kk * 0.26, gp.getZ(k) * kk);
        const c = pal.dark.clone().lerp(pal.mid, 0.4 + 0.4 * noise2(nx * 5 + i, nz * 5));
        gcol[k * 3] = c.r; gcol[k * 3 + 1] = c.g; gcol[k * 3 + 2] = c.b;
      }
      g.setAttribute('color', new THREE.BufferAttribute(gcol, 3));
      g.computeVertexNormals();
      coralParts.push({ geo: g, matrix: trs(x, seabedY(x, z) + 0.04, z, 0, hash(i, 64) * TAU, 0), meta: { k: 'env.patch' } });
      addShadow(x, z, r * 1.4, 0.6);
    }

    // ============================================================ 布置：海带 / 海草 / 前景剪影海带
    const KELP_N = MOBILE ? 11 : 27;                        // w5：22→27（+23%）/ 手机 10→11
    for (let i = 0; i < KELP_N; i++) {
      const cx = -W + (i + 0.5) / KELP_N * 2 * W + (hash(i, 21) - 0.5) * 6;
      const cz = -19.5 + hash(i, 22) * 12.5;
      const blades = hash(i, 23) > 0.45 ? 3 : 2;
      addKelpCluster(cx, cz, blades, 4.4, 9.2, 0.5, 0.78, i * 6 + 3, false);
    }
    // 前景深色剪影海带（增强纵深/遮挡）
    for (let i = 0; i < (MOBILE ? 5 : 7); i++) {
      const cx = -W - 4 + (i + 0.5) / (MOBILE ? 5 : 7) * (2 * W + 16) + (hash(i, 67) - 0.5) * 4;
      const cz = 5.4 + hash(i, 68) * 3.2;
      addKelpCluster(cx, cz, 2, 8.5, 12.0, 0.8, 1.15, i * 7 + 41, true);
    }
    // 海草丛（沙地上成丛）
    const GRASS_N = MOBILE ? 18 : 45;                       // w5：36→45（+25%）/ 手机 16→18
    for (let i = 0; i < GRASS_N; i++) {
      const cx = -W + (i + 0.5) / GRASS_N * 2 * W + (hash(i, 81) - 0.5) * 5;
      const cz = -15 + hash(i, 82) * 12;
      addGrassTuft(cx, cz, 6 + Math.floor(hash(i, 83) * 5), 0.55, 1.5, i * 11 + 7);
    }

    // ============================================================ 合并成网格
    // 岩石（含 8 塔）
    const rockMat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.93, metalness: 0.0, envMapIntensity: 0.35 });
    addCaustics(rockMat, 0.94);
    if (rockParts.length) {               // ROCK_GLB：本地低模岩石全部改由 glb 活石顶替 → 不建合并网格
      const rockMesh = new THREE.Mesh(mergeParts(rockParts), rockMat);
      scene.add(rockMesh);
    }

    // 珊瑚/生物静态部分
    const coralMat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.74, metalness: 0.0, envMapIntensity: 0.42 });
    addCaustics(coralMat, 0.56);
    // v7.6 贴沙：软体装饰（海葵基座 / 海胆 / 海星 / 藻斑）底部 9 点 maxGap 下压（斜坡·倾斜姿态不再翘边）
    for (let i = 0; i < coralParts.length; i++) { const pt = coralParts[i]; if (!(pt.meta && pt.meta.on)) seatMtxS(pt.geo, pt.matrix, 0.02, 0.8, seabedY); }
    const coralMesh = new THREE.Mesh(mergeParts(coralParts), coralMat);
    scene.add(coralMesh);
    // c6：硬质珊瑚独立网格（真实网格探针把「硬」与 海葵/海胆/海星/藻斑 等软体装饰分开；软网格不参与碰撞判定）
    if (hardCoralParts.length) {
      const hardCoralMesh = new THREE.Mesh(mergeParts(hardCoralParts), coralMat);
      hardCoralMesh.userData.dsfHard = 'envcoral';
      scene.add(hardCoralMesh);
    }

    // 扇珊瑚
    const fanMat = new THREE.MeshStandardMaterial({
      map: fanTex, vertexColors: true, alphaTest: 0.26, side: THREE.DoubleSide,
      roughness: 0.82, metalness: 0.0, envMapIntensity: 0.35,
    });
    fanMat.onBeforeCompile = (sh) => {
      sh.uniforms.uTime = uTime;
      sh.vertexShader = 'uniform float uTime;\n' + sh.vertexShader.replace('#include <begin_vertex>', [
        '#include <begin_vertex>',
        'float fsw = uv.y * uv.y;',
        'transformed.x += sin(uTime * 0.85 + position.x * 1.4 + position.z * 0.9) * 0.07 * fsw;',
        'transformed.z += cos(uTime * 0.70 + position.x * 1.1) * 0.05 * fsw;'
      ].join('\n'));
    };
    const fanMesh = new THREE.Mesh(mergeParts(fanParts), fanMat);
    scene.add(fanMesh);

    // 海葵触手（InstancedMesh + 摆动 + 实例色）
    const tentacleGeo = (() => {
      // r8：3 段 5 棱粗触手 → 6 段 6 棱细长弯触手（更细、弯得更自然）
      const B = makeBuilder();
      const segs = 6, sides = 6;
      let px = 0, py = 0, pz = 0, th = 0;
      for (let s = 0; s < segs; s++) {
        const t0 = s / segs, t1 = (s + 1) / segs;
        th += 0.10 + 0.14 * t1;
        let ex = Math.sin(th), ey = Math.cos(th), ez = Math.sin(t1 * 2.6) * 0.18;
        const l = Math.hypot(ex, ey, ez) || 1; ex /= l; ey /= l; ez /= l;
        const len = 0.25 / segs * 1.0;
        const r0 = 0.050 * (1 - t0 * 0.62), r1 = 0.050 * (1 - t1 * 0.72);
        const c0 = C(0xffffff).multiplyScalar(0.52 + 0.55 * t0), c1 = C(0xffffff).multiplyScalar(0.52 + 0.55 * t1);
        addTubeGeo(B, px, py, pz, px + ex * len, py + ey * len, pz + ez * len, r0, r1, sides, c0, c1, { cap: s === segs - 1, noSlope: false });
        px += ex * len; py += ey * len; pz += ez * len;
      }
      return finishBuilder(B);
    })();
    const PHI = 1.618033988749895;
    const tentMat = new THREE.MeshStandardMaterial({
      vertexColors: true, roughness: 0.52, metalness: 0.0, side: THREE.DoubleSide,
      emissive: 0x2a0f1c, emissiveIntensity: 0.28, envMapIntensity: 0.3,
    });
    tentMat.onBeforeCompile = (sh) => {
      sh.uniforms.uTime = uTime;
      sh.vertexShader = 'uniform float uTime;\n' + sh.vertexShader.replace('#include <begin_vertex>', [
        '#include <begin_vertex>',
        '#ifdef USE_INSTANCING',
        '  float tk = position.y * position.y;',
        '  float tph = instanceMatrix[3].x * 0.9 + instanceMatrix[3].z * 0.7;',
        '  transformed.x += sin(uTime * 1.75 + tph + position.y * 2.6) * 0.34 * tk;',
        '  transformed.z += cos(uTime * 1.42 + tph * 1.31 + position.y * 2.1) * 0.26 * tk;',
        '#endif'
      ].join('\n'));
    };
    let tentMesh = null;
    if (anemoneList.length) {
      tentMesh = new THREE.InstancedMesh(tentacleGeo, tentMat, anemoneList.length);
      const m4 = new THREE.Matrix4();
      for (let i = 0; i < anemoneList.length; i++) {
        const a = anemoneList[i];
        m4.compose(V3(a.x, a.y, a.z), a.q, V3(a.s, a.s * 1.05, a.s));
        tentMesh.setMatrixAt(i, m4);
        tentMesh.setColorAt(i, a.tint);
      }
      tentMesh.instanceMatrix.needsUpdate = true;
      if (tentMesh.instanceColor) tentMesh.instanceColor.needsUpdate = true;
      tentMesh.frustumCulled = false;
      scene.add(tentMesh);
    }

    // 海带合并网格（顶点摆动）
    function buildKelpMesh(buf, material) {
      if (!buf.pos.length) return null;
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.Float32BufferAttribute(buf.pos, 3));
      g.setAttribute('color', new THREE.Float32BufferAttribute(buf.col, 3));
      g.setAttribute('aPhase', new THREE.Float32BufferAttribute(buf.ph, 1));
      g.setAttribute('aK', new THREE.Float32BufferAttribute(buf.ak, 1));
      g.setIndex(buf.idx);
      g.computeVertexNormals();
      if (buf.meta) g.userData.parts = buf.meta;
      const m = new THREE.Mesh(g, material);
      m.frustumCulled = false;
      scene.add(m);
      return m;
    }
    function addKelpSway(mat, amp) {
      mat.onBeforeCompile = (sh) => {
        sh.uniforms.uTime = uTime;
        sh.vertexShader = 'uniform float uTime;\nattribute float aPhase;\nattribute float aK;\n' + sh.vertexShader.replace('#include <begin_vertex>', [
          '#include <begin_vertex>',
          'float kk = aK * aK;',
          'float s1 = sin(uTime * 0.62 + aPhase + aK * 2.9) * ' + amp.toFixed(2) + ' + sin(uTime * 1.45 + aPhase * 1.9 + aK * 4.4) * ' + (amp * 0.32).toFixed(2) + ';',
          'transformed.x += s1 * kk;',
          'transformed.z += cos(uTime * 0.47 + aPhase * 1.2 + aK * 2.3) * ' + (amp * 0.42).toFixed(2) + ' * kk;',
          'transformed.x += sin(uTime * 2.3 + aPhase * 2.7 + transformed.y * 3.2) * 0.07 * aK;',
          'transformed.z += cos(uTime * 1.9 + aPhase * 3.1 + transformed.y * 2.4) * 0.05 * aK;'
        ].join('\n'));
      };
      mat.customProgramCacheKey = () => 'kelp_' + amp;
    }
    const kelpMat = new THREE.MeshStandardMaterial({
      vertexColors: true, roughness: 0.56, metalness: 0.0, side: THREE.DoubleSide,
      emissive: 0x0a1e0d, emissiveIntensity: 0.34, envMapIntensity: 0.3,
    });
    addKelpSway(kelpMat, 1.25);
    seatBufS(kelpBuf, (k) => (k === 'env.grass' ? 0.085 : 0.06), seabedY);   // v7.6：逐叶底部 9 点 maxGap 下压 → 根插沙 ≥0.05m（海草 0.085：叶基有斜边）
    buildKelpMesh(kelpBuf, kelpMat);

    const fgKelpMat = new THREE.MeshBasicMaterial({ vertexColors: true, fog: true, side: THREE.DoubleSide });
    addKelpSway(fgKelpMat, 1.1);
    seatBufS(fgKelpBuf, () => 0.06, seabedY);
    buildKelpMesh(fgKelpBuf, fgKelpMat);

    // ============================================================ 接触暗影（InstancedMesh，贴海床）
    if (shadows.length) {
      const sc = document.createElement('canvas'); sc.width = sc.height = 128;
      const sx = sc.getContext('2d');
      const sg = sx.createRadialGradient(64, 64, 2, 64, 64, 62);
      sg.addColorStop(0, 'rgba(255,255,255,0.92)');
      sg.addColorStop(0.35, 'rgba(255,255,255,0.66)');
      sg.addColorStop(0.7, 'rgba(255,255,255,0.20)');
      sg.addColorStop(1, 'rgba(255,255,255,0)');
      sx.fillStyle = sg; sx.fillRect(0, 0, 128, 128);
      const shTex = new THREE.CanvasTexture(sc);
      const shMat = new THREE.MeshBasicMaterial({
        map: shTex, transparent: true, depthWrite: false, color: 0x03101a, opacity: 0.72,
        polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2,
      });
      const shMesh = new THREE.InstancedMesh(new THREE.PlaneGeometry(1, 1), shMat, shadows.length);
      const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), upZ = new THREE.Vector3(0, 0, 1);
      const nrm = new THREE.Vector3();
      for (let i = 0; i < shadows.length; i++) {
        const [x, z, r, k] = shadows[i];
        const e = 0.45;
        const hx = seabedY(x + e, z) - seabedY(x - e, z);
        const hz = seabedY(x, z + e) - seabedY(x, z - e);
        nrm.set(-hx / (2 * e), 1, -hz / (2 * e)).normalize();
        q.setFromUnitVectors(upZ, nrm);
        const p = V3(x, seabedY(x, z), z).addScaledVector(nrm, 0.04);
        m4.compose(p, q, V3(r * 2.0, r * 2.0, 1));
        shMesh.setMatrixAt(i, m4);
        shMesh.setColorAt(i, new THREE.Color(1, 1, 1).multiplyScalar(k));
      }
      shMesh.instanceMatrix.needsUpdate = true;
      if (shMesh.instanceColor) shMesh.instanceColor.needsUpdate = true;
      shMesh.renderOrder = 1;
      shMesh.frustumCulled = false;
      scene.add(shMesh);
    }

    // ============================================================ 鹅卵石 / 贝壳碎片（InstancedMesh）
    {
      const N_PEB = MOBILE ? 60 : 120;
      const pebGeo = rockGeo(1, 3.7, { det: 0, cuts: 4, sy: 0.72 });
      const pebMat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.88, metalness: 0.0, envMapIntensity: 0.3 });
      const pebMesh = new THREE.InstancedMesh(pebGeo, pebMat, N_PEB);
      pebMesh.name = 'envPebbles';   // v7.6：探针按名字审计（WORLD-013）
      const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), e = new THREE.Euler();
      const tints = [C(0xffffff), C(0xb9ae98), C(0x9aa4a4), C(0xc4a8a0), C(0x8a8f80)];
      for (let i = 0; i < N_PEB; i++) {
        const x = -W - 4 + hash(i, 101) * (2 * W + 8);
        const z = -22 + hash(i, 102) * 26;
        const s = 0.06 + Math.pow(hash(i, 103), 1.6) * 0.26;
        const y = seabedY(x, z) + s * 0.28;
        e.set(hash(i, 104) * 2, hash(i, 105) * TAU, hash(i, 106) * 2);
        q.setFromEuler(e);
        m4.compose(V3(x, y, z), q, V3(s, s * (0.55 + hash(i, 107) * 0.4), s * (0.75 + hash(i, 108) * 0.4)));
        seatMtxS(pebGeo, m4, 0.04, 0.4, seabedY);   // v7.6 贴沙：旋转的小石子底部 9 点 maxGap 下压（旧版 73/108 悬浮，最大 0.38m）
        pebMesh.setMatrixAt(i, m4);
        pebMesh.setColorAt(i, tints[Math.floor(hash(i, 109) * tints.length)]);
      }
      pebMesh.instanceMatrix.needsUpdate = true;
      if (pebMesh.instanceColor) pebMesh.instanceColor.needsUpdate = true;
      pebMesh.frustumCulled = false;
      scene.add(pebMesh);

      const N_SH = MOBILE ? 18 : 40;
      const shGeo = new THREE.SphereGeometry(1, 7, 3, 0, TAU, 0, Math.PI * 0.55);
      const shMat = new THREE.MeshStandardMaterial({ color: 0xe2d6bc, roughness: 0.62, metalness: 0.0, envMapIntensity: 0.45, side: THREE.DoubleSide });
      const shMesh = new THREE.InstancedMesh(shGeo, shMat, N_SH);
      shMesh.name = 'envShells';   // v7.6：探针按名字审计（WORLD-013）
      const stints = [C(0xe8dcc4), C(0xd8c2aa), C(0xcdb4b8), C(0xbfc4bc)];
      for (let i = 0; i < N_SH; i++) {
        const x = -W - 2 + hash(i, 111) * (2 * W + 4);
        const z = -20 + hash(i, 112) * 22;
        const s = 0.14 + hash(i, 113) * 0.16;
        e.set((hash(i, 114) - 0.5) * 0.4, hash(i, 115) * TAU, (hash(i, 116) - 0.5) * 0.4);
        q.setFromEuler(e);
        m4.compose(V3(x, seabedY(x, z) + 0.03, z), q, V3(s, s * 0.42, s * 0.8));
        seatMtxS(shGeo, m4, 0.04, 0.4, seabedY);    // v7.6 贴沙：贝壳平底旧版离沙 +0.03 且倾斜翘边（12/40 悬浮，最大 0.20m）
        shMesh.setMatrixAt(i, m4);
        shMesh.setColorAt(i, stints[Math.floor(hash(i, 117) * stints.length)]);
      }
      shMesh.instanceMatrix.needsUpdate = true;
      if (shMesh.instanceColor) shMesh.instanceColor.needsUpdate = true;
      shMesh.frustumCulled = false;
      scene.add(shMesh);
    }

    // ============================================================ 体积光柱（合并 1 draw，软边 + 随深度衰减 + 缓慢摆动）
    {
      const pos = [], uv = [], aOp = [], aPh = [], idx = [];
      const addRay = (x, z, w, h, tilt, op, phase) => {
        const base = pos.length / 3;
        const cs = Math.cos(tilt), sn = Math.sin(tilt);
        const corners = [[-w / 2, 0, 0, 1], [w / 2, 0, 1, 1], [w / 2, -h, 1, 0], [-w / 2, -h, 0, 0]];
        for (const c of corners) {
          const rx = c[0] * cs - c[1] * sn, ry = c[0] * sn + c[1] * cs;
          pos.push(x + rx, 26 + ry, z);
          uv.push(c[2], c[3]);
          aOp.push(op); aPh.push(phase);
        }
        idx.push(base, base + 3, base + 2, base, base + 2, base + 1);
      };
      const NR = MOBILE ? 8 : 14;
      for (let i = 0; i < NR; i++) {
        const x = -W - 6 + (i + 0.5) / NR * (2 * W + 12) + (hash(i, 9) - 0.5) * 4;
        addRay(x, -19 + hash(i, 4) * 12, 3.6 + hash(i, 5) * 5.2, 42, (hash(i, 7) - 0.5) * 0.42, 0.075 + hash(i, 6) * 0.075, i * 1.9);
      }
      const NF = MOBILE ? 2 : 4;
      for (let i = 0; i < NF; i++) {
        const x = -W + (i + 0.5) / NF * 2 * W + (hash(i, 71) - 0.5) * 8;
        addRay(x, 3.2 + hash(i, 72) * 3.2, 4.2 + hash(i, 73) * 3.0, 40, (hash(i, 75) - 0.5) * 0.3, 0.03 + hash(i, 74) * 0.03, i * 2.7 + 40);
      }
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
      g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
      g.setAttribute('aOp', new THREE.Float32BufferAttribute(aOp, 1));
      g.setAttribute('aPhase', new THREE.Float32BufferAttribute(aPh, 1));
      g.setIndex(idx);
      const mat = new THREE.ShaderMaterial({
        transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide, fog: false,
        uniforms: { uTime: uTime, uColor: { value: new THREE.Color(0x9fdfe8) } },
        vertexShader: [
          'attribute float aOp; attribute float aPhase;',
          'varying vec2 vUv; varying float vOp; varying float vPh; uniform float uTime;',
          'void main(){',
          '  vUv = uv; vOp = aOp; vPh = aPhase;',
          '  vec3 p = position;',
          '  p.x += sin(uTime * 0.13 + aPhase * 1.7) * 2.2 * (1.0 - uv.y) + sin(uTime * 0.31 + aPhase) * 0.5 * uv.y;',
          '  gl_Position = projectionMatrix * modelViewMatrix * vec4(p, 1.0);',
          '}'
        ].join('\n'),
        fragmentShader: [
          'varying vec2 vUv; varying float vOp; varying float vPh; uniform float uTime; uniform vec3 uColor;',
          'void main(){',
          '  float u = vUv.x;',
          '  float edge = smoothstep(0.0, 0.34, u) * (1.0 - smoothstep(0.66, 1.0, u));',
          '  float st = 0.5 + 0.5 * sin(u * 11.0 + sin(uTime * 0.10 + vPh) * 1.9 + vPh * 3.1) * sin(u * 5.3 - uTime * 0.07 + vPh * 1.3);',
          '  float fall = pow(clamp(vUv.y, 0.0, 1.0), 1.45) * smoothstep(0.0, 0.20, vUv.y) * (1.0 - smoothstep(0.80, 1.0, vUv.y));',
          '  float a = edge * fall * (0.30 + 0.70 * st) * vOp;',
          '  gl_FragColor = vec4(uColor, a);',
          '}'
        ].join('\n')
      });
      const rayMesh = new THREE.Mesh(g, mat);
      rayMesh.renderOrder = 3;
      rayMesh.frustumCulled = false;
      scene.add(rayMesh);
    }

    // ============================================================ 水体雾幕（多层，纵深融合 + 海洋雪）
    {
      const pos = [], uv = [], aOp = [], idx = [];
      const layers = MOBILE ? [
        { z: -10.5, op: 0.16 },
        { z: -18.5, op: 0.27 },
        { z: -27.5, op: 0.42 },
      ] : [
        { z: -10.5, op: 0.20 },
        { z: -18.5, op: 0.34 },
        { z: -27.5, op: 0.52 },
        { z: -37.5, op: 0.62 },   // 第 4 层更深的雾幕：远景轮廓更溶进雾里
      ];
      for (const L of layers) {
        const base = pos.length / 3;
        const hw = W + 46, y0 = -9.5, y1 = 24;
        pos.push(-hw, y1, L.z, hw, y1, L.z, hw, y0, L.z, -hw, y0, L.z);
        uv.push(0, 1, 1, 1, 1, 0, 0, 0);
        aOp.push(L.op, L.op, L.op, L.op);
        idx.push(base, base + 3, base + 2, base, base + 2, base + 1);
      }
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
      g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
      g.setAttribute('aOp', new THREE.Float32BufferAttribute(aOp, 1));
      g.setIndex(idx);
      const mat = new THREE.ShaderMaterial({
        transparent: true, depthWrite: false, side: THREE.DoubleSide, fog: false,
        uniforms: { uTime: uTime, uColor: { value: C(0x1c5f78) } },   // w4：雾幕从暗 teal 提到亮青蓝（远景不再发黑）
        vertexShader: 'varying vec2 vUv; varying float vOp; attribute float aOp; void main(){ vUv = uv; vOp = aOp; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
        fragmentShader: [
          'varying vec2 vUv; varying float vOp; uniform float uTime; uniform vec3 uColor;',
          'void main(){',
          '  float yF = 1.0 - smoothstep(0.10, 0.88, vUv.y);',
          '  float band = 0.84 + 0.16 * sin(vUv.x * 11.0 + uTime * 0.06 + sin(vUv.x * 4.0 - uTime * 0.04) * 2.0);',
          '  float a = yF * yF * vOp * band * 0.62;',
          '  gl_FragColor = vec4(uColor, a);',
          '}'
        ].join('\n')
      });
      const fogMesh = new THREE.Mesh(g, mat);
      fogMesh.renderOrder = 2;
      fogMesh.frustumCulled = false;
      scene.add(fogMesh);
    }

    // ============================================================ 远景剪影（雾里淡出；四面都有，任何朝向都能看到远景海底轮廓）
    {
      const farParts = [];
      const NF = MOBILE ? 6 : 11;
      const cLow = C(0x081821), cHi = C(0x18323d);
      // B-01/B-02：剪影环原按旧 180×128 核心带（W=90 / DEPTH=64）生成，4 倍海域（halfW 180 / halfD 128）后
      //   |z|≈32–42 / |x|≈100–120 的剪影岩全落进海藻森林/珊瑚花园（13 块）并压住花/海带。
      //   现改为真·远景：南北排 |z|∈[halfD+40, halfD+76]=168..204，东西列 |x|∈[halfW+16, halfW+34]=196..214，
      //   并逐块避让 5 个可玩区（距区心 ≥ r区 + 岩半径 + 10m），落在区内的剪影不生成；剪影已出可玩边界（±178.5/±126.5），
      //   不再产生碰撞体（B-01 空气墙 / C-01 平顶瞬移的根源），相机/碰撞列表也少 30~38 个大圆柱。
      const FAR_ZC = [[40, 54, 42], [-108, 36, 50], [108, -54, 46], [-4, -92, 60], [0, -6, 30]];
      const FAR_HW = 180, FAR_HD = 128;
      const farClear = (x, z, rad) => { for (let q = 0; q < FAR_ZC.length; q++) { const c = FAR_ZC[q]; if (Math.hypot(x - c[0], z - c[1]) < c[2] + rad + 10) return false; } return true; };
      const addFar = (x, z, seed) => {
        const r = 4 + hash(seed, 92) * 5.5;
        if (!farClear(x, z, r * 1.3)) return;   // 落在可玩区 / 区心 60m 内 → 不生成（其内 flora 不再被埋，B-02 同时消除）
        const g = new THREE.IcosahedronGeometry(1, 1);
        const p = g.attributes.position;
        for (let k = 0; k < p.count; k++) {
          const px = p.getX(k), py = p.getY(k), pz = p.getZ(k);
          const kk = 0.72 + 0.55 * fbm(px * 1.7 + seed, pz * 1.7 + py * 1.2);
          p.setXYZ(k, px * kk, py * kk * 1.35, pz * kk);
        }
        g.computeVertexNormals();
        const col = new Float32Array(p.count * 3);
        for (let k = 0; k < p.count; k++) {
          const c = cLow.clone().lerp(cHi, clamp01(p.getY(k) * 0.6 + 0.5));
          col[k * 3] = c.r; col[k * 3 + 1] = c.g; col[k * 3 + 2] = c.b;
        }
        g.setAttribute('color', new THREE.BufferAttribute(col, 3));
        farParts.push({ geo: g, matrix: trs(x, seabedY(x, z) + r * 0.35, z, 0, hash(seed, 94) * TAU, 0, r, r, r * 0.85) });
      };
      for (let i = 0; i < NF; i++) {
        const t = -FAR_HW - 6 + (i + 0.5) / NF * (2 * FAR_HW + 12) + (hash(i, 91) - 0.5) * 10;
        const dep = FAR_HD + 40 + hash(i, 93) * 36;
        addFar(t, -dep, i);                                                     // 北（开场方向：真·远景）
        addFar(t, dep, i + 40);                                                 // 南
      }
      const ND = MOBILE ? 4 : 8;
      for (let i = 0; i < ND; i++) {
        const t = -FAR_HD - 8 + (i + 0.5) / ND * (2 * FAR_HD + 16) + (hash(i, 95) - 0.5) * 8;
        const off = FAR_HW + 16 + hash(i, 96) * 18;
        addFar(-off, t, i + 80);                                                // 西
        addFar(off, t, i + 120);                                                // 东
      }
      const farMat = new THREE.MeshBasicMaterial({ vertexColors: true, fog: true });
      const farMesh = new THREE.Mesh(mergeParts(farParts), farMat);
      farMesh.renderOrder = 0;
      farMesh.userData.dsfHard = 'far';
      scene.add(farMesh);
    }

    // ============================================================ 气泡 / 海洋雪 / 爆发气泡池
    function bubbleTexture() {
      const c = document.createElement('canvas'); c.width = 64; c.height = 64;
      const x = c.getContext('2d');
      const g = x.createRadialGradient(32, 32, 2, 32, 32, 30);
      g.addColorStop(0, 'rgba(160,215,235,0.03)');
      g.addColorStop(0.60, 'rgba(160,220,240,0.10)');
      g.addColorStop(0.82, 'rgba(215,245,252,0.70)');
      g.addColorStop(1, 'rgba(255,255,255,0)');
      x.fillStyle = g; x.beginPath(); x.arc(32, 32, 30, 0, TAU); x.fill();
      x.fillStyle = 'rgba(255,255,255,0.88)'; x.beginPath(); x.arc(22, 21, 5, 0, TAU); x.fill();
      x.fillStyle = 'rgba(255,255,255,0.40)'; x.beginPath(); x.arc(40, 42, 3, 0, TAU); x.fill();
      return new THREE.CanvasTexture(c);
    }
    const bubTex = bubbleTexture();
    const pixelRatio = { value: Math.min(window.devicePixelRatio || 1, 1.5) };   // 点精灵尺寸基准：上限 1.5（手机上 dpr 2~3 时不再把白点放大 2 倍）

    function makePoints(n, opacity, tex, additive) {
      const geo = new THREE.BufferGeometry();
      const pos = new Float32Array(n * 3), sz = new Float32Array(n), seed = new Float32Array(n);
      geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
      geo.setAttribute('aSize', new THREE.BufferAttribute(sz, 1));
      geo.setAttribute('aSeed', new THREE.BufferAttribute(seed, 1));
      const mat = new THREE.ShaderMaterial({
        transparent: true, depthWrite: false, blending: additive ? THREE.AdditiveBlending : THREE.NormalBlending, fog: false,
        uniforms: { uMap: { value: tex }, uOpacity: { value: opacity }, uPixelRatio: pixelRatio },
        vertexShader: [
          'attribute float aSize; attribute float aSeed; varying float vFade; uniform float uPixelRatio;',
          'void main(){ vec4 mv = modelViewMatrix * vec4(position, 1.0); vFade = 0.55 + 0.45 * sin(aSeed * 6.0);',
          '  gl_PointSize = aSize * uPixelRatio * (260.0 / max(1.0, -mv.z)); gl_Position = projectionMatrix * mv; }'
        ].join('\n'),
        fragmentShader: [
          'uniform sampler2D uMap; uniform float uOpacity; varying float vFade;',
          'void main(){ vec4 c = texture2D(uMap, gl_PointCoord); gl_FragColor = vec4(c.rgb, c.a * uOpacity * vFade); }'
        ].join('\n')
      });
      const pts = new THREE.Points(geo, mat);
      pts.frustumCulled = false;
      pts.renderOrder = 4;
      scene.add(pts);
      return { pts, geo, pos, sz, seed, n };
    }

    // 环境气泡（从海床升起）
    const bubbles = makePoints(MOBILE ? 30 : 56, 0.24, bubTex, true);
    bubbles.geo.visible = false;   // 气泡圈去掉
    const bData = [];
    for (let i = 0; i < bubbles.n; i++) {
      const x = (Math.random() - 0.5) * (W * 2 + 8), z = -20 + Math.random() * 26;
      const y = seabedY(x, z) + Math.random() * 22;
      bData.push({ x, y, z, sp: 0.45 + Math.random() * 1.0, ph: Math.random() * TAU, amp: 0.14 + Math.random() * 0.3, sz: 2.0 + Math.random() * 3.6 });
      bubbles.sz[i] = bData[i].sz; bubbles.seed[i] = bData[i].ph;
    }
    updaters.push((t, dt) => {
      for (let i = 0; i < bubbles.n; i++) {
        const b = bData[i];
        b.y += b.sp * dt;
        if (b.y > 22) { b.y = seabedY(b.x, b.z) + 0.2; b.x = (Math.random() - 0.5) * (W * 2 + 8); b.z = -20 + Math.random() * 26; }
        bubbles.pos[i * 3] = b.x + Math.sin(t * 1.4 + b.ph) * b.amp;
        bubbles.pos[i * 3 + 1] = b.y;
        bubbles.pos[i * 3 + 2] = b.z;
      }
      bubbles.geo.attributes.position.needsUpdate = true;
    });

    // 海洋雪（GPU 漂移，远处小点）
    {
      const n = MOBILE ? 90 : 180;
      const pos = new Float32Array(n * 3), sz = new Float32Array(n), seed = new Float32Array(n);
      for (let i = 0; i < n; i++) {
        pos[i * 3] = (Math.random() - 0.5) * (W * 2 + 12);
        pos[i * 3 + 1] = Math.random() * 28;
        pos[i * 3 + 2] = -23 + Math.random() * 31;
        sz[i] = 0.8 + Math.random() * 1.6;
        seed[i] = Math.random();
      }
      const geo = new THREE.BufferGeometry();
      geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
      geo.setAttribute('aSize', new THREE.BufferAttribute(sz, 1));
      geo.setAttribute('aSeed', new THREE.BufferAttribute(seed, 1));
      const mat = new THREE.ShaderMaterial({
        transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, fog: false,
        uniforms: { uTime: uTime, uPixelRatio: pixelRatio, uColor: { value: new THREE.Color(0x9fd6e4) } },   // w4：海雪提亮（被阳光照亮的颗粒）
        vertexShader: [
          'attribute float aSize; attribute float aSeed; uniform float uTime; uniform float uPixelRatio; varying float vA;',
          'void main(){',
          '  vec3 p = position;',
          '  p.y = -7.5 + mod(position.y - uTime * (0.14 + aSeed * 0.20), 28.0);',
          '  p.x += sin(uTime * 0.16 + aSeed * 41.0) * 1.2;',
          '  p.z += cos(uTime * 0.12 + aSeed * 23.0) * 0.7;',
          '  vec4 mv = modelViewMatrix * vec4(p, 1.0);',
          '  float dist = -mv.z;',
          '  vA = (0.35 + 0.65 * (0.5 + 0.5 * sin(uTime * (0.5 + aSeed) + aSeed * 30.0))) * smoothstep(1.5, 5.0, dist);',
          '  float tw = smoothstep(0.80, 1.0, fract(aSeed * 7.31)) * pow(0.5 + 0.5 * sin(uTime * (1.6 + aSeed * 2.6) + aSeed * 57.0), 6.0);   // w4：少量闪烁点（像被光照亮的浮尘）',
          '  vA *= 0.88 + 1.35 * tw;',
          '  gl_PointSize = min(aSize * uPixelRatio * (70.0 / max(2.5, dist)), 3.5 * uPixelRatio);',   // 海雪只做细小颗粒：限最大直径（约 3.5 CSS px）
          '  gl_Position = projectionMatrix * mv;',
          '}'
        ].join('\n'),
        fragmentShader: [
          'uniform vec3 uColor; uniform float uOpacity; varying float vA;',
          'void main(){ vec2 d = gl_PointCoord - 0.5; float r = length(d); float a = (1.0 - smoothstep(0.05, 0.5, r)) * vA; gl_FragColor = vec4(uColor, a * 0.30); }'
        ].join('\n')
      });
      const pts = new THREE.Points(geo, mat);
      pts.frustumCulled = false;
      pts.renderOrder = 4;
      scene.add(pts);
    }

    // 爆发气泡池（bubbleBurst 复用同一 Points，1 draw）
    const BURST_N = 96;
    const burstGeo = new THREE.BufferGeometry();
    const burstPos = new Float32Array(BURST_N * 3);
    const burstSize = new Float32Array(BURST_N);
    const burstSeed = new Float32Array(BURST_N);
    burstGeo.setAttribute('position', new THREE.BufferAttribute(burstPos, 3));
    burstGeo.setAttribute('aSize', new THREE.BufferAttribute(burstSize, 1));
    burstGeo.setAttribute('aSeed', new THREE.BufferAttribute(burstSeed, 1));
    const burstMat = new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, fog: false,
      uniforms: { uMap: { value: bubTex }, uOpacity: { value: 0.9 }, uPixelRatio: pixelRatio },
      vertexShader: [
        'attribute float aSize; attribute float aSeed; varying float vFade; uniform float uPixelRatio;',
        'void main(){',
        '  if (aSize <= 0.001) { gl_Position = vec4(2.0, 2.0, 2.0, 1.0); gl_PointSize = 0.0; vFade = 0.0; return; }',
        '  vec4 mv = modelViewMatrix * vec4(position, 1.0);',
        '  vFade = 1.0;',
        '  gl_PointSize = aSize * uPixelRatio * (300.0 / max(1.0, -mv.z));',
        '  gl_Position = projectionMatrix * mv;',
        '}'
      ].join('\n'),
      fragmentShader: 'uniform sampler2D uMap; uniform float uOpacity; varying float vFade; void main(){ vec4 c = texture2D(uMap, gl_PointCoord); gl_FragColor = vec4(c.rgb, c.a * uOpacity * vFade); }'
    });
    const burstPts = new THREE.Points(burstGeo, burstMat);
    burstPts.frustumCulled = false;
    burstPts.renderOrder = 5;
    scene.add(burstPts);
    const burstPool = [];
    for (let i = 0; i < BURST_N; i++) burstPool.push({ life: 0, max: 1, vx: 0, vy: 0, vz: 0, base: 0, active: false });
    let burstCursor = 0;
    function bubbleBurst(x, y, z, n) { return;   // 气泡爆发（光圈效果）关闭
      const count = Math.min(n || 10, 24);
      for (let k = 0; k < count; k++) {
        let slot = -1;
        for (let t = 0; t < BURST_N; t++) {
          const idx = (burstCursor + t) % BURST_N;
          if (!burstPool[idx].active) { slot = idx; burstCursor = idx + 1; break; }
        }
        if (slot < 0) { slot = burstCursor % BURST_N; burstCursor++; }
        const b = burstPool[slot];
        b.active = true; b.life = 0; b.max = 0.85 + Math.random() * 0.55;
        b.vx = (Math.random() - 0.5) * 1.7; b.vy = 0.8 + Math.random() * 2.2; b.vz = (Math.random() - 0.5) * 1.3;
        b.base = 3.5 + Math.random() * 8.5;
        burstPos[slot * 3] = x + (Math.random() - 0.5) * 0.45;
        burstPos[slot * 3 + 1] = y + (Math.random() - 0.5) * 0.45;
        burstPos[slot * 3 + 2] = z + (Math.random() - 0.5) * 0.45;
        burstSeed[slot] = Math.random() * TAU;
        burstSize[slot] = b.base;
      }
      burstGeo.attributes.position.needsUpdate = true;
      burstGeo.attributes.aSize.needsUpdate = true;
    }

    // ============================================================ v9 美丽度：沙丁鱼群（GPU 实例化绕礁盘巡游，1 draw）+ 礁盘气泡串
    // 顶点着色器里按 aOrb(theta0, rx, rz, speed) 沿椭圆轨道游动，aSeed(yOff, bobAmp, scale, phase) 控制高低/大小；
    // 不占 CPU、不参与玩法/碰撞/AI（纯装饰），画质档通过 instanceCount / drawRange 降级。
    const schoolList = [];
    const beauty = { fish: 0, fishMax: 0, bubbles: 0, bubblesMax: 0, schools: 0 };
    function buildFishSchool(cx, cy, cz, N, r0, r1, h0, h1, seed) {
      const FR = [
        [0.52, 0, 0], [0.10, 0.135, 0], [0.10, -0.135, 0], [0.10, 0, 0.075], [0.10, 0, -0.075],
        [-0.36, 0.040, 0], [-0.36, -0.040, 0], [-0.36, 0, 0.022], [-0.36, 0, -0.022],
        [-0.70, 0.16, 0], [-0.70, -0.16, 0], [-0.60, 0, 0],
      ];
      const FI = [0, 1, 3, 0, 3, 2, 0, 2, 4, 0, 4, 1, 1, 5, 7, 1, 7, 3, 3, 7, 6, 3, 6, 2, 2, 6, 8, 2, 8, 4, 4, 8, 5, 4, 5, 1, 5, 9, 11, 5, 11, 6, 6, 11, 10];
      const g = new THREE.InstancedBufferGeometry();
      const pos = new Float32Array(FR.length * 3);
      for (let i = 0; i < FR.length; i++) { pos[i * 3] = FR[i][0]; pos[i * 3 + 1] = FR[i][1]; pos[i * 3 + 2] = FR[i][2]; }
      g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
      g.setIndex(FI);
      const orb = new Float32Array(N * 4), sd = new Float32Array(N * 4);
      const hsh = (a, b) => { const v = Math.sin(a * 127.1 + b * 311.7 + seed * 74.7) * 43758.5453123; return v - Math.floor(v); };
      for (let i = 0; i < N; i++) {
        const inner = i < Math.floor(N * 0.38);           // 内圈一半逆流，外圈顺流 → 两股鱼群交错
        const rr = r0 + Math.pow(hsh(i, 1.3), 0.8) * (r1 - r0) * (inner ? 0.55 : 1.0);
        const sp = (0.15 + hsh(i, 2.7) * 0.16) * (inner ? -1.25 : 1);
        orb[i * 4] = hsh(i, 3.1) * 6.2832; orb[i * 4 + 1] = rr * (0.92 + 0.16 * hsh(i, 3.9)); orb[i * 4 + 2] = rr * (0.78 + 0.2 * hsh(i, 4.6)); orb[i * 4 + 3] = sp;
        sd[i * 4] = h0 + (hsh(i, 5.2) * 2 - 1) * h1; sd[i * 4 + 1] = 0.18 + hsh(i, 6.1) * 0.5; sd[i * 4 + 2] = 0.46 + hsh(i, 7.3) * 0.34; sd[i * 4 + 3] = hsh(i, 8.2) * 6.2832;
      }
      g.setAttribute('aOrb', new THREE.InstancedBufferAttribute(orb, 4));
      g.setAttribute('aSeed', new THREE.InstancedBufferAttribute(sd, 4));
      g.instanceCount = N;
      const mat = new THREE.ShaderMaterial({
        transparent: true, depthWrite: true, side: THREE.DoubleSide, fog: false,
        uniforms: { uTime: uTime, uCenter: { value: new THREE.Vector3(cx, cy, cz) }, uTint: { value: new THREE.Color(1.0, 0.99, 0.97) } },
        vertexShader: [
          'attribute vec4 aOrb; attribute vec4 aSeed;',
          'uniform float uTime; uniform vec3 uCenter;',
          'varying vec3 vLocal; varying float vDist;',
          'void main(){',
          '  float th = aOrb.x + uTime * aOrb.w;',
          '  vec3 c = uCenter + vec3(cos(th) * aOrb.y, aSeed.x + sin(uTime * 0.55 + aSeed.w) * aSeed.y, sin(th) * aOrb.z);',
          '  vec3 fwd = normalize(vec3(-sin(th) * aOrb.y, 0.14 * cos(uTime * 0.55 + aSeed.w) * aSeed.y, cos(th) * aOrb.z));',
          '  vec3 side = normalize(cross(fwd, vec3(0.0, 1.0, 0.0)));',
          '  vec3 up = cross(side, fwd);',
          '  vec3 lp = position * aSeed.z;',
          '  float wgt = 1.0 - smoothstep(-0.7, 0.2, position.x);',
          '  lp.z += sin(uTime * 7.5 + aSeed.w * 4.0 - position.x * 6.5) * 0.09 * wgt * aSeed.z;',
          '  vec3 wp = c + fwd * lp.x + up * lp.y + side * lp.z;',
          '  vLocal = position;',
          '  vec4 mv = viewMatrix * vec4(wp, 1.0);',
          '  vDist = -mv.z;',
          '  gl_Position = projectionMatrix * mv;',
          '}'
        ].join('\n'),
        fragmentShader: [
          'uniform vec3 uTint; varying vec3 vLocal; varying float vDist;',
          'void main(){',
          '  float up = smoothstep(-0.12, 0.13, vLocal.y);',
          '  vec3 col = mix(vec3(0.86, 0.95, 1.0), vec3(0.09, 0.21, 0.40), up);            // 银白腹 → 钢蓝背',
          '  float stripe = exp(-pow((vLocal.y + 0.012) * 20.0, 2.0)) * smoothstep(-0.42, 0.36, vLocal.x);',
          '  col = mix(col, vec3(0.62, 0.86, 1.0) * 1.3, stripe * 0.55);                   // 蓝银侧线',
          '  col *= uTint;',
          '  float a = smoothstep(0.5, 2.4, vDist) * (1.0 - smoothstep(40.0, 60.0, vDist));',
          '  if (a < 0.02) discard;',
          '  gl_FragColor = vec4(col, a);',
          '}'
        ].join('\n')
      });
      const mesh = new THREE.Mesh(g, mat);
      mesh.frustumCulled = false; mesh.renderOrder = 3; mesh.name = 'sardineSchool';
      scene.add(mesh);
      schoolList.push({ geo: g, mesh: mesh, n: N });
      return mesh;
    }
    {
      // 礁盘主鱼群（核心珊瑚礁环流）+ 沉船小鱼群
      buildFishSchool(0, seabedY(0, -6) + 4.7, -6, MOBILE ? 26 : 46, 5.5, 13.0, 0.2, 1.35, 1.7);
      buildFishSchool(36.5, seabedY(36.5, 48.5) + 4.3, 48.5, MOBILE ? 14 : 30, 4.0, 7.6, 0.15, 1.0, 4.3);
    }

    // 礁盘气泡串（3 个泉眼，GPU 点精灵向上循环，1 draw；低画质 drawRange=0）
    const bubPts = (() => {
      const VENTS = [[-3.4, -9.0], [4.6, -9.8], [1.4, -2.2], [33.2, 47.2]];
      const PER = MOBILE ? 3 : 6;
      const N = VENTS.length * PER;
      const pos = new Float32Array(N * 3), sd = new Float32Array(N * 4), sz = new Float32Array(N);
      let k = 0;
      for (let v = 0; v < VENTS.length; v++) {
        const vx = VENTS[v][0], vz = VENTS[v][1], vy = seabedY(vx, vz) + 0.25;
        for (let i = 0; i < PER; i++, k++) {
          pos[k * 3] = vx + (hash(v * 7.1 + i, 3.3) - 0.5) * 0.5; pos[k * 3 + 1] = vy; pos[k * 3 + 2] = vz + (hash(v * 3.7 + i, 8.1) - 0.5) * 0.5;
          sd[k * 4] = (i / PER) + hash(i, v + 2.2) * 0.08; sd[k * 4 + 1] = 0.11 + hash(i, v + 4.4) * 0.06; sd[k * 4 + 2] = 0.10 + hash(i, v + 6.6) * 0.16;
          sd[k * 4 + 3] = 0.75 + hash(i, v + 9.9) * 0.6;
          sz[k] = 0.9 + hash(i, v + 12.5) * 0.9;
        }
      }
      const geo = new THREE.BufferGeometry();
      geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
      geo.setAttribute('aSeed', new THREE.BufferAttribute(sd, 4));
      geo.setAttribute('aSize', new THREE.BufferAttribute(sz, 1));
      const mat = new THREE.ShaderMaterial({
        transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, fog: false,
        uniforms: { uMap: { value: bubTex }, uTime: uTime, uPixelRatio: pixelRatio, uRise: { value: 9.5 } },
        vertexShader: [
          'attribute vec4 aSeed; attribute float aSize; uniform float uTime, uPixelRatio, uRise; varying float vA;',
          'void main(){',
          '  float k = fract(aSeed.x + uTime * aSeed.y);',
          '  vec3 p = position + vec3(sin(uTime * 1.4 + aSeed.x * 31.0) * aSeed.z * (0.3 + k) + sin(k * 8.0 + aSeed.x * 13.0) * aSeed.z, k * uRise, cos(uTime * 1.1 + aSeed.x * 17.0) * aSeed.z * (0.25 + k));',
          '  vec4 mv = modelViewMatrix * vec4(p, 1.0);',
          '  float dist = -mv.z;',
          '  vA = smoothstep(0.0, 0.05, k) * (1.0 - smoothstep(0.72, 1.0, k)) * smoothstep(1.2, 3.0, dist);',
          '  gl_PointSize = min((aSize + 2.6 * k) * uPixelRatio * (120.0 / max(1.5, dist)), 22.0 * uPixelRatio);',
          '  gl_Position = projectionMatrix * mv;',
          '}'
        ].join('\n'),
        fragmentShader: 'uniform sampler2D uMap; varying float vA; void main(){ vec4 c = texture2D(uMap, gl_PointCoord); gl_FragColor = vec4(c.rgb * 1.15, c.a * vA * 0.85); }'
      });
      const pts = new THREE.Points(geo, mat);
      pts.frustumCulled = false; pts.renderOrder = 4; pts.name = 'bubbleVents';
      scene.add(pts);
      return { pts: pts, geo: geo, n: N };
    })();
    function setBeauty(fishK, bubK) {
      fishK = Math.max(0, Math.min(1, fishK === undefined ? 1 : fishK));
      bubK = Math.max(0, Math.min(1, bubK === undefined ? 1 : bubK));
      let fc = 0, fm = 0;
      for (let i = 0; i < schoolList.length; i++) {
        const s = schoolList[i]; const c = Math.round(s.n * fishK);
        s.geo.instanceCount = c; s.mesh.visible = c > 0; fc += c; fm += s.n;
      }
      const bc = Math.round(bubPts.n * bubK);
      bubPts.geo.setDrawRange(0, bc); bubPts.pts.visible = bc > 0;
      beauty.fish = fc; beauty.fishMax = fm; beauty.bubbles = bc; beauty.bubblesMax = bubPts.n; beauty.schools = schoolList.length;
      return beauty;
    }
    function beautyInfo() { return beauty; }
    setBeauty(1, 1);

    // ============================================================ 每帧更新
    return {
      update(t, dt) {
        uTime.value = t;
        for (let ui = 0; ui < updaters.length; ui++) updaters[ui](t, dt);   // 索引循环：避免每帧 for..of 迭代器
        let burstDirty = false;
        for (let i = 0; i < BURST_N; i++) {
          const b = burstPool[i];
          if (!b.active) continue;
          b.life += dt;
          const k = b.life / b.max;
          if (k >= 1) {
            b.active = false; burstSize[i] = 0; burstDirty = true;
            continue;
          }
          b.vy += 0.9 * dt;
          burstPos[i * 3] += b.vx * dt;
          burstPos[i * 3 + 1] += b.vy * dt;
          burstPos[i * 3 + 2] += b.vz * dt;
          burstSize[i] = b.base * (1 - k) * (1 - k);
          burstDirty = true;
        }
        if (burstDirty) {
          burstGeo.attributes.position.needsUpdate = true;
          burstGeo.attributes.aSize.needsUpdate = true;
        }
      },
      bubbleBurst, seabedY, SEABED_Y, covers, solids, setBeauty, beautyInfo,
      rockSlots, rockGlb: ROCK_GLB,       // r3：旧低模岩石槽位（zones.js 据此摆 glb 活石）；rockGlb=false 时 rockSlots 为空
      lights: { hemi, sun, rim, fill },   // 暴露灯光给 main.js 做深度驱动的明暗（浅处亮 / 深处暗）
    };
  };
})();

// ============================================================
// 立体海域扩展 + 生物荧光（发光）生态
// DSF.addGlowWorld(scene, renderer, env, {halfW, halfD})
// 把礁石 / 海带 / 珊瑚 / 发光晶簇 / 发光珊瑚 / 发光浮游生物 铺满整个 3D 海域，
// 四面八方（前后左右上下）都有景，并让海里到处有会发光的东西。
// ============================================================
window.DSF.addGlowWorld = function (scene, renderer, env, opts) {
  opts = opts || {};
  const W = opts.halfW || 60, D = opts.halfD || 40;
  const MOBILE = window.innerWidth / Math.max(1, window.innerHeight) < 0.8 || /Android|iPhone|iPad|iPod|Mobile/i.test(navigator.userAgent);
  const seabedY = env.seabedY;
  const TAU = Math.PI * 2;
  const hash = (x, y) => { const h = Math.sin(x * 127.1 + y * 311.7) * 43758.5453123; return h - Math.floor(h); };
  const _seat = window.DSF._seat || {};
  const seatMtxS = _seat.seatMtxS, seatBufS = _seat.seatBufS;   // 共享贴沙助手（env.js 首段 IIFE 导出）
  const C = (hex) => new THREE.Color(hex);
  const group = new THREE.Group(); group.name = 'glowWorld'; scene.add(group);
  const updaters = [];
  const solids = [];
  const ROCK_GLB = rockGlbOn();     // r3：true → 扩展层 72 块低模礁石丘改由 zones.js 的 glb 活石顶替（只剩槽位）
  const rockSlots = [];             // {i, x, z, y, r, scy, rz, top}（旧礁石丘椭球参数；与旧几何逐位同源）

  // ---------- 合并带顶点色的几何 ----------
  function mergeParts(parts) {
    let total = 0; const prepared = []; const meta = [];
    let off = 0;
    for (const p of parts) {
      let g = p.geo.index ? p.geo.toNonIndexed() : p.geo.clone();
      if (p.matrix) g.applyMatrix4(p.matrix);
      const n = g.attributes.position.count;
      if (p.meta) meta.push(Object.assign({ i0: off, n: n }, p.meta));
      off += n;
      const col = new Float32Array(n * 3);
      if (p.color) { for (let i = 0; i < n; i++) { col[i * 3] = p.color.r; col[i * 3 + 1] = p.color.g; col[i * 3 + 2] = p.color.b; } }
      else if (g.attributes.color) col.set(g.attributes.color.array);
      else col.fill(1);
      g.setAttribute('color', new THREE.BufferAttribute(col, 3));
      prepared.push(g); total += n;
    }
    const pos = new Float32Array(total * 3), nor = new Float32Array(total * 3), col = new Float32Array(total * 3);
    let o = 0;
    for (const g of prepared) {
      const n = g.attributes.position.count;
      pos.set(g.attributes.position.array, o * 3);
      if (g.attributes.normal) nor.set(g.attributes.normal.array, o * 3);
      col.set(g.attributes.color.array, o * 3);
      o += n;
    }
    const out = new THREE.BufferGeometry();
    out.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    out.setAttribute('normal', new THREE.BufferAttribute(nor, 3));
    out.setAttribute('color', new THREE.BufferAttribute(col, 3));
    if (meta.length) out.userData.parts = meta;
    return out;
  }
  const seatMtx = (geo, mtx, margin, maxSink) => seatMtxS(geo, mtx, margin, maxSink, seabedY);   // 本模块沙面采样器（env.seabedY）
  const seatBuf = (buf, marginOf) => seatBufS(buf, marginOf, seabedY);
  const _p = new THREE.Vector3(), _q = new THREE.Quaternion(), _e = new THREE.Euler(), _s = new THREE.Vector3();
  function mat4(x, y, z, rx, ry, rz, sx, sy, sz) {
    _p.set(x, y, z); _e.set(rx || 0, ry || 0, rz || 0); _q.setFromEuler(_e);
    const ux = sx === undefined ? 1 : sx;
    _s.set(ux, sy === undefined ? ux : sy, sz === undefined ? ux : sz);
    return new THREE.Matrix4().compose(_p, _q, _s);
  }
  // 在椭圆海域内随机撒点
  function scatterPoint(i, seed, scale) {
    const a = hash(i * 1.7 + seed, 3.3) * TAU, r = Math.sqrt(hash(i * 2.3 + seed, 9.1)) * (scale || 0.94);
    return { x: Math.cos(a) * r * W, z: Math.sin(a) * r * D };
  }

  // ========== 真实海底形态工具（平滑噪声 / 管状与带状几何 / 贴面摆放） ==========
  function noise2(x, y) {
    const ix = Math.floor(x), iy = Math.floor(y), fx = x - ix, fy = y - iy;
    const ux = fx * fx * (3 - 2 * fx), uy = fy * fy * (3 - 2 * fy);
    const a = hash(ix, iy), b = hash(ix + 1, iy), c = hash(ix, iy + 1), d = hash(ix + 1, iy + 1);
    return a + (b - a) * ux + (c - a) * uy + (a - b - c + d) * ux * uy;
  }
  const clamp01 = (v) => (v < 0 ? 0 : v > 1 ? 1 : v);
  const sstepL = (a, b, x) => { const t = clamp01((x - a) / (b - a)); return t * t * (3 - 2 * t); };

  // 轻量几何构建器（非索引，直接写 position / normal / color 数组）
  function mkB() { return { p: [], n: [], c: [] }; }
  function bFinish(B) {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(B.p, 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(B.n, 3));
    g.setAttribute('color', new THREE.Float32BufferAttribute(B.c, 3));
    g.computeBoundingSphere();
    return g;
  }
  // 圆管段（枝干/触手/管状海绵），可选 inward（内壁）与 cap（封口）
  function bTube(B, x0, y0, z0, x1, y1, z1, r0, r1, sides, c0, c1, o) {
    o = o || {};
    let ax = x1 - x0, ay = y1 - y0, az = z1 - z0;
    let L = Math.sqrt(ax * ax + ay * ay + az * az);
    if (L < 1e-5) { L = 1e-5; ax = 0; ay = 1e-5; az = 0; }
    ax /= L; ay /= L; az /= L;
    let ux, uy, uz;
    if (Math.abs(ay) < 0.9) { ux = -az; uy = 0; uz = ax; } else { ux = 1; uy = 0; uz = 0; }
    const ul = Math.sqrt(ux * ux + uy * uy + uz * uz) || 1; ux /= ul; uy /= ul; uz /= ul;
    const vx = ay * uz - az * uy, vy = az * ux - ax * uz, vz = ax * uy - ay * ux;
    const P = B.p, N = B.n, Cc = B.c;
    const k = o.inward ? -1 : 1;
    const ring = (x, y, z, r) => {
      const arr = [];
      for (let i = 0; i <= sides; i++) {
        const a = i / sides * TAU, ca = Math.cos(a), sa = Math.sin(a);
        const nx = ux * ca + vx * sa, ny = uy * ca + vy * sa, nz = uz * ca + vz * sa;
        arr.push([x + nx * r, y + ny * r, z + nz * r, nx * k, ny * k, nz * k]);
      }
      return arr;
    };
    const A = ring(x0, y0, z0, r0), Bb = ring(x1, y1, z1, r1);
    const push = (q, c) => { P.push(q[0], q[1], q[2]); N.push(q[3], q[4], q[5]); Cc.push(c.r, c.g, c.b); };
    for (let i = 0; i < sides; i++) {
      const a0 = A[i], a1 = A[i + 1], b0 = Bb[i], b1 = Bb[i + 1];
      if (!o.inward) {
        push(a0, c0); push(a1, c0); push(b0, c1);
        push(a1, c0); push(b1, c1); push(b0, c1);
      } else {
        push(a0, c0); push(b0, c1); push(a1, c0);
        push(a1, c0); push(b0, c1); push(b1, c1);
      }
    }
    if (o.cap) {
      const cx3 = [x1, y1, z1, ax * k, ay * k, az * k];
      for (let i = 0; i < sides; i++) {
        push(Bb[i], c1); push(Bb[i + 1], c1); push(cx3, c1);
      }
    }
  }

  // r8：多段弯曲细管（swept tube）—— 沿折线做平行移动标架、解析法线（含锥度斜率），可 inward 翻转 / 端面封口
  function bSweep(B, pts, radii, sides, colFn, o) {
    o = o || {};
    const n = pts.length; if (n < 2) return;
    const P = B.p, N = B.n, Cc = B.c, sgn = o.inward ? -1 : 1;
    const T = [];
    for (let i = 0; i < n; i++) {
      const a = pts[Math.max(0, i - 1)], b = pts[Math.min(n - 1, i + 1)];
      let tx = b[0] - a[0], ty = b[1] - a[1], tz = b[2] - a[2];
      const l = Math.sqrt(tx * tx + ty * ty + tz * tz) || 1;
      T.push([tx / l, ty / l, tz / l]);
    }
    let R = Math.abs(T[0][0]) < 0.85 ? [1, 0, 0] : [0, 0, 1];
    let d0 = R[0] * T[0][0] + R[1] * T[0][1] + R[2] * T[0][2];
    R = [R[0] - T[0][0] * d0, R[1] - T[0][1] * d0, R[2] - T[0][2] * d0];
    let rl = Math.sqrt(R[0] * R[0] + R[1] * R[1] + R[2] * R[2]) || 1;
    R = [R[0] / rl, R[1] / rl, R[2] / rl];
    const rings = [];
    for (let i = 0; i < n; i++) {
      const t = T[i];
      const dt = R[0] * t[0] + R[1] * t[1] + R[2] * t[2];
      R = [R[0] - t[0] * dt, R[1] - t[1] * dt, R[2] - t[2] * dt];
      rl = Math.sqrt(R[0] * R[0] + R[1] * R[1] + R[2] * R[2]) || 1;
      R = [R[0] / rl, R[1] / rl, R[2] / rl];
      const Bv = [t[1] * R[2] - t[2] * R[1], t[2] * R[0] - t[0] * R[2], t[0] * R[1] - t[1] * R[0]];
      const i0 = Math.max(0, i - 1), i1 = Math.min(n - 1, i + 1);
      const sx = pts[i1][0] - pts[i0][0], sy = pts[i1][1] - pts[i0][1], sz = pts[i1][2] - pts[i0][2];
      const sl = Math.sqrt(sx * sx + sy * sy + sz * sz) || 1;
      const slope = (radii[i1] - radii[i0]) / sl;
      const ring = [];
      for (let j = 0; j < sides; j++) {
        const a = j / sides * TAU, ca = Math.cos(a), sa = Math.sin(a);
        const rx = R[0] * ca + Bv[0] * sa, ry = R[1] * ca + Bv[1] * sa, rz = R[2] * ca + Bv[2] * sa;
        let nx = rx - t[0] * slope, ny = ry - t[1] * slope, nz = rz - t[2] * slope;
        const nl = Math.sqrt(nx * nx + ny * ny + nz * nz) || 1;
        ring.push([pts[i][0] + rx * radii[i], pts[i][1] + ry * radii[i], pts[i][2] + rz * radii[i], nx / nl * sgn, ny / nl * sgn, nz / nl * sgn]);
      }
      rings.push(ring);
    }
    const cAt = (i) => (colFn ? colFn(i, n > 1 ? i / (n - 1) : 0) : C(0xffffff));
    const put = (q, c) => { P.push(q[0], q[1], q[2]); N.push(q[3], q[4], q[5]); Cc.push(c.r, c.g, c.b); };
    for (let i = 0; i < n - 1; i++) {
      const A = rings[i], Bb = rings[i + 1], ca = cAt(i), cb = cAt(i + 1);
      for (let j = 0; j < sides; j++) {
        const j2 = (j + 1) % sides, a0 = A[j], a1 = A[j2], b0 = Bb[j], b1 = Bb[j2];
        if (!o.inward) { put(a0, ca); put(a1, ca); put(b0, cb); put(a1, ca); put(b1, cb); put(b0, cb); }
        else { put(a0, ca); put(b0, cb); put(a1, ca); put(a1, ca); put(b0, cb); put(b1, cb); }
      }
    }
    if (o.capEnd) {
      const ring = rings[n - 1], c = cAt(n - 1), t = T[n - 1], e = pts[n - 1], s = o.inward ? 1 : -1;
      const ctr = [e[0], e[1], e[2], t[0] * s, t[1] * s, t[2] * s];
      for (let j = 0; j < sides; j++) {
        const a0 = ring[j], a1 = ring[(j + 1) % sides];
        if (!o.inward) { put(a0, c); put(a1, c); put(ctr, c); } else { put(a0, c); put(ctr, c); put(a1, c); }
      }
    }
  }

  // 带状叶片（海草/海带）：沿 +y 生长，弧形弯曲/下垂、扭转、叶缘波浪、中脉两侧明暗
  function ribbonGeo(o) {
    const rows = o.rows, cols = o.cols;
    const S = new Array((rows + 1) * (cols + 1));
    const cxs = new Float32Array(rows + 1), cys = new Float32Array(rows + 1), czs = new Float32Array(rows + 1);
    const ds = o.h / rows;
    const bend = o.bend === undefined ? 0.6 : o.bend;
    const bpow = o.bendPow || 1.25;
    let cx = 0, cy = 0, cz = 0;
    for (let r = 0; r <= rows; r++) {
      if (r > 0) {
        const vm = (r - 0.5) / rows;
        const ang = bend * Math.pow(vm, bpow);
        cx += Math.sin(ang) * ds;
        cy += Math.cos(ang) * ds;
        cz += Math.sin(vm * 3.7 + o.seed * 2.1) * (o.wobble || 0) * ds;
      }
      cxs[r] = cx; cys[r] = cy; czs[r] = cz;
    }
    for (let r = 0; r <= rows; r++) {
      const v = r / rows;
      const w = o.w * (v < 0.3 ? 0.52 + 0.48 * (v / 0.3) : 1 - (o.tipTaper === undefined ? 0.55 : o.tipTaper) * sstepL(0.4, 1, v)) * (1 + 0.17 * Math.sin(v * 7.2 + o.seed * 2.1)) * (1 - 0.25 * sstepL(0.82, 1, v));
      const tw = (o.twist || 0) * v;
      const ct = Math.cos(tw), st = Math.sin(tw);
      for (let cc = 0; cc <= cols; cc++) {
        const u = cc / cols * 2 - 1;
        const edge = Math.abs(u);
        const ruf = Math.sin(v * (o.ruffleFreq || 7) + o.seed * 3.7 + (u > 0 ? 0 : 1.9));
        const lx = u * w * 0.5 + Math.sign(u) * ruf * (o.ruffle || 0.12) * w * 0.5 * (0.25 + 0.75 * edge);
        const lz = Math.sin(v * 5.2 + u * 1.8 + o.seed) * w * (o.waveZ || 0.16) * (0.2 + 0.8 * v) + ruf * edge * w * 0.1;
        const X = cxs[r] + lx * ct + lz * st;
        const Y = cys[r];
        const Z = czs[r] + lz * ct - lx * st + (o.bendZ || 0) * o.h * v * v;
        const c = o.cRoot.clone().lerp(o.cMid, sstepL(0.0, 0.42, v)).lerp(o.cTip, sstepL(0.42, 1, v));
        let sh = 1 + (o.sideShade || 0.18) * u * 0.5;
        if (o.midrib) sh += o.midrib * (1 - Math.min(1, Math.abs(u) * 1.8));
        if (o.edgeShade) sh += o.edgeShade * edge;
        c.multiplyScalar(sh);
        S[r * (cols + 1) + cc] = { x: X, y: Y, z: Z, c: c };
      }
    }
    const NRM = new Array(S.length);
    for (let r = 0; r <= rows; r++) {
      for (let cc = 0; cc <= cols; cc++) {
        const a = S[r * (cols + 1) + Math.min(cols, cc + 1)], b = S[r * (cols + 1) + Math.max(0, cc - 1)];
        const c = S[Math.min(rows, r + 1) * (cols + 1) + cc], d = S[Math.max(0, r - 1) * (cols + 1) + cc];
        const ux = a.x - b.x, uy = a.y - b.y, uz = a.z - b.z;
        const vx = c.x - d.x, vy = c.y - d.y, vz = c.z - d.z;
        let nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx;
        const l = Math.sqrt(nx * nx + ny * ny + nz * nz) || 1;
        NRM[r * (cols + 1) + cc] = [nx / l, ny / l, nz / l];
      }
    }
    const B = mkB();
    const pushV = (i) => { const q = S[i], n = NRM[i]; B.p.push(q.x, q.y, q.z); B.n.push(n[0], n[1], n[2]); B.c.push(q.c.r, q.c.g, q.c.b); };
    for (let r = 0; r < rows; r++) {
      for (let cc = 0; cc < cols; cc++) {
        const i0 = r * (cols + 1) + cc, i1 = i0 + 1, i2 = i0 + cols + 1, i3 = i2 + 1;
        pushV(i0); pushV(i1); pushV(i2);
        pushV(i1); pushV(i3); pushV(i2);
      }
    }
    return bFinish(B);
  }

  // 以法线为 +Y 的摆放矩阵（hint 为局部 +X 期望朝向；yaw / 洋流方向）
  const _vN = new THREE.Vector3(), _vR = new THREE.Vector3(), _vF = new THREE.Vector3();
  function basisUp(x, y, z, nx, ny, nz, hx, hz) {
    _vN.set(nx, ny, nz).normalize();
    const d = hx * _vN.x + hz * _vN.z;
    _vR.set(hx - _vN.x * d, -_vN.y * d, hz - _vN.z * d);
    if (_vR.lengthSq() < 1e-4) {
      if (Math.abs(_vN.x) < 0.8) _vR.set(1, 0, 0); else _vR.set(0, 0, 1);
      _vR.sub(_vF.copy(_vN).multiplyScalar(_vR.dot(_vN)));
    }
    _vR.normalize();
    _vF.crossVectors(_vR, _vN).normalize();
    const m = new THREE.Matrix4().makeBasis(_vR, _vN, _vF);
    m.setPosition(x, y, z);
    return m;
  }
  function matUp(x, y, z, nx, ny, nz, yaw) {
    const ang = yaw || 0;
    return basisUp(x, y, z, nx, ny, nz, Math.cos(ang), Math.sin(ang));
  }
  function matCurrent(x, y, z, nx, ny, nz, hx, hz, jitter) {
    const ang = Math.atan2(hz || 0, hx || 1) + (jitter || 0);
    return basisUp(x, y, z, nx, ny, nz, Math.cos(ang), Math.sin(ang));
  }

  // 珊瑚/藻类调色板（暗部枝干 → 中段 → 浅色枝尖 / 极浅）
  const CORAL_PALS = [
    { dark: C(0x6e2a48), mid: C(0xc25a86), tip: C(0xffc0d4), pale: C(0xffe4ec) }, // 粉
    { dark: C(0x7a3418), mid: C(0xdc7638), tip: C(0xffc890), pale: C(0xffe8cc) }, // 橙
    { dark: C(0x35245c), mid: C(0x7656b8), tip: C(0xd2bcff), pale: C(0xeee4ff) }, // 紫
    { dark: C(0x145048), mid: C(0x3aa894), tip: C(0xa8f2de), pale: C(0xe0fff4) }, // 青绿
    { dark: C(0x5c4a14), mid: C(0xd2ae3c), tip: C(0xfff0ac), pale: C(0xfffbe0) }, // 黄
    { dark: C(0x5c1c1c), mid: C(0xb84036), tip: C(0xffa084), pale: C(0xffd8c8) }, // 红
    { dark: C(0x1a3560), mid: C(0x4672b4), tip: C(0xb4d4ff), pale: C(0xe0eeff) }, // 蓝
  ];
  const MOSS_TONES = [
    [C(0x1f4a2a), C(0x4f8a44)], [C(0x2a4a3a), C(0x5a9460)], [C(0x3a2f52), C(0x6c5a8a)], [C(0x2e5248), C(0x5c9a82)],
  ];
  // v11：管状海绵专用调色板（海藻绿 / 棕紫 / 赭 / 灰粉；去荧光青绿）
  const SPONGE_PALS = [
    { dark: C(0x2b3320), mid: C(0x63703c), tip: C(0xb4b274), pale: C(0xdfd8a8) },
    { dark: C(0x2e2429), mid: C(0x6e5668), tip: C(0xc2a6b8), pale: C(0xe6d6de) },
    { dark: C(0x352718), mid: C(0x7e5e34), tip: C(0xd4ac74), pale: C(0xf0d6ae) },
    { dark: C(0x34242c), mid: C(0x845266), tip: C(0xdfaab4), pale: C(0xf2d6dc) },
  ];
  // v11：海草保绿但向黄绿 / 橄榄偏（2 绿 + 1 黄绿 + 1 橄榄，亮度压低去荧光）
  const GRASS_PALS = [
    [C(0x173a20), C(0x3a7a3e), C(0x84b45e)],
    [C(0x22361a), C(0x4e7a34), C(0x98bc5c)],
    [C(0x263a16), C(0x5c8232), C(0xb0c86a)],
    [C(0x3a2414), C(0x7a5a2c), C(0xc0a060)],
  ];

  // ---- 鹿角珊瑚：细长分叉枝（2~3 级叉，枝干暗、枝尖浅色束） ----
  function staghornGeo(scale, seed, pal, sides, maxD) {
    const B = mkB();
    const sd = sides || 4;
    const md = maxD === undefined ? 2 : maxD;
    const grow = (px, py, pz, dx, dy, dz, len, rad, depth) => {
      const ex = px + dx * len, ey = py + dy * len, ez = pz + dz * len;
      const cA = pal.dark.clone().lerp(pal.mid, clamp01(0.18 + depth * 0.26));
      const cB = pal.mid.clone().lerp(pal.tip, clamp01(0.22 + depth * 0.3));
      bTube(B, px, py, pz, ex, ey, ez, rad, rad * 0.78, sd, cA, cB, {});
      if (depth >= md) {
        bTube(B, ex, ey, ez, ex + dx * rad * 2.6, ey + dy * rad * 2.6, ez + dz * rad * 2.6, rad * 0.78, rad * 0.2, sd, cB, pal.pale, {});
        return;
      }
      const n = depth === 0 ? 2 : 2;
      for (let k = 0; k < n; k++) {
        const a = (k / n) * TAU + hash(seed + k * 1.7, depth * 2.1 + 1.3) * 2.2 + depth * 1.15;
        const tilt = 0.5 + hash(seed * 1.3 + k, depth + 2.3) * 0.5;
        let nx = dx + Math.cos(a) * tilt, ny = dy + 0.4, nz = dz + Math.sin(a) * tilt;
        const l = Math.sqrt(nx * nx + ny * ny + nz * nz) || 1;
        grow(ex, ey, ez, nx / l, ny / l, nz / l, len * (0.62 + hash(k, seed + depth) * 0.16), rad * 0.68, depth + 1);
      }
    };
    const nt = MOBILE ? 2 : 2 + (hash(seed, 7.7) > 0.55 ? 1 : 0);
    for (let t = 0; t < nt; t++) {
      const a = (t / nt) * TAU + hash(seed + t, 3.1) * 1.6;
      const lean = 0.18 + hash(seed + t, 4.4) * 0.26;
      let dx = Math.cos(a) * lean, dz = Math.sin(a) * lean, dy = 1;
      const l = Math.sqrt(dx * dx + dy * dy + dz * dz) || 1;
      grow(Math.cos(a) * scale * 0.10, 0, Math.sin(a) * scale * 0.10, dx / l, dy / l, dz / l,
        scale * (0.46 + hash(seed + t, 5.5) * 0.2), scale * 0.085, 0);
    }
    return bFinish(B);
  }

  // ---- 脑珊瑚：半球 + 沟回迷宫纹（沟暗脊浅） ----
  function brainGeo(scale, seed, pal) {
    const g = new THREE.SphereGeometry(1, MOBILE ? 9 : 13, MOBILE ? 6 : 9);
    const p = g.attributes.position, col = new Float32Array(p.count * 3);
    const base = pal.mid.clone().lerp(pal.tip, 0.3);
    const cG = pal.dark.clone().multiplyScalar(0.48);
    const cc = new THREE.Color();
    for (let i = 0; i < p.count; i++) {
      const x = p.getX(i), y = p.getY(i), z = p.getZ(i);
      const w1 = Math.sin(y * 3.6 + seed * 1.7 + Math.sin(z * 2.8) * 0.9);
      const w2 = Math.sin(z * 3.2 + seed * 0.9 + Math.sin(x * 2.6) * 0.8);
      const maze = Math.sin(x * 8.2 + w1 * 1.7) * Math.sin(z * 8.2 + w2 * 1.6 + Math.sin(y * 3.2) * 1.1 + seed);
      const groove = clamp01(maze * 0.5 + 0.5);
      const k = 1 - 0.10 * Math.pow(groove, 1.6) + 0.05 * (noise2(x * 5.3 + seed, z * 5.1 + y * 2.7) - 0.5);
      p.setXYZ(i, x * k * scale, (y * k * 0.66 + 0.34) * scale, z * k * scale);
      cc.copy(base).lerp(cG, Math.pow(groove, 1.2) * 0.85);
      cc.multiplyScalar(0.86 + 0.28 * (noise2(x * 7.1 + seed * 2, y * 7.3 + z * 4.1) - 0.5));
      col[i * 3] = cc.r; col[i * 3 + 1] = cc.g; col[i * 3 + 2] = cc.b;
    }
    g.setAttribute('color', new THREE.BufferAttribute(col, 3));
    g.computeVertexNormals();
    return g;
  }

  // ---- 桌状珊瑚：层叠扁盘（波浪边缘 + 放射脊 + 短柄） ----
  function tableGeo(scale, seed, pal) {
    const parts = [];
    const mkPlate = (rad, th, shade, seed2, yy) => {
      const g = new THREE.CylinderGeometry(rad, rad * 0.86, th, MOBILE ? 11 : 16, 1, false);
      const p = g.attributes.position, col = new Float32Array(p.count * 3);
      const cc = new THREE.Color();
      for (let i = 0; i < p.count; i++) {
        const x = p.getX(i), y = p.getY(i), z = p.getZ(i);
        const a = Math.atan2(z, x), d = Math.min(1, Math.hypot(x, z) / rad);
        const rim = 1 + 0.14 * Math.sin(a * 5 + seed2) + 0.07 * Math.sin(a * 9 - seed2 * 2.1) + 0.05 * Math.sin(a * 15 + seed2 * 3);
        const lift = 0.12 * rad * Math.pow(d, 3) * (0.6 + 0.4 * Math.sin(a * 4 + seed2)) - 0.04 * rad * d * d;
        p.setXYZ(i, x * rim, y * (y > 0 ? 1.1 : 1) + (y > 0 ? lift : lift * 0.25), z * rim);
        const ridge = 0.5 + 0.5 * Math.sin(a * 24 + seed2);
        cc.copy(pal.dark).lerp(pal.mid, clamp01(0.25 + 0.6 * d)).lerp(pal.tip, clamp01(0.34 * ridge + 0.45 * d * d));
        if (y < 0) cc.lerp(C(0xb7a88e), 0.35);
        cc.multiplyScalar(shade);
        col[i * 3] = cc.r; col[i * 3 + 1] = cc.g; col[i * 3 + 2] = cc.b;
      }
      g.setAttribute('color', new THREE.BufferAttribute(col, 3));
      g.computeVertexNormals();
      return { geo: g, matrix: mat4(0, yy, 0, 0, seed2, 0) };
    };
    parts.push({
      geo: new THREE.CylinderGeometry(0.22 * scale, 0.44 * scale, 0.9 * scale, MOBILE ? 7 : 9, 1),
      color: pal.dark.clone().multiplyScalar(0.78), matrix: mat4(0, 0.34 * scale, 0, 0, seed, 0),
    });
    parts.push(mkPlate(1.16 * scale, 0.14 * scale, 0.92, seed, 0.86 * scale));
    parts.push(mkPlate(0.76 * scale, 0.13 * scale, 1.04, seed * 2.3, 1.08 * scale));
    return mergeParts(parts);
  }

  // ---- 海扇：平面放射细枝网（枝上再分叉） ----
  function fanGeo(scale, seed, pal) {
    const B = mkB();
    const nRib = MOBILE ? 7 : 9;
    const spread = 1.12;
    const twBase = pal.dark.clone().multiplyScalar(0.9);
    for (let i = 0; i < nRib; i++) {
      const t = (i / (nRib - 1) - 0.5) * 2;
      const ang0 = t * spread + (hash(seed + i, 2.2) - 0.5) * 0.14;
      const len = scale * (0.74 + 0.26 * Math.cos(t * 1.15)) * (0.82 + hash(seed + i, 4.1) * 0.28);
      const bow = (hash(seed + i, 6.3) - 0.5) * 0.18 * scale;
      const bx = Math.sin(t * 0.5) * scale * 0.12, by = 0.04 * scale;
      const pt = (u) => {
        const a = ang0 + 0.10 * t * u;
        return [bx + Math.sin(a) * len * u, by + Math.cos(a) * len * u, Math.sin(u * Math.PI) * bow];
      };
      const r0 = scale * 0.038, r1 = scale * 0.02;
      const cA = twBase.clone().lerp(pal.mid, 0.35);
      const cB = pal.mid.clone().lerp(pal.tip, 0.45);
      const q0 = pt(0), q1 = pt(0.55), q2 = pt(1);
      bTube(B, q0[0], q0[1], q0[2], q1[0], q1[1], q1[2], r0, r0 * 0.72, 3, cA, cB, {});
      bTube(B, q1[0], q1[1], q1[2], q2[0], q2[1], q2[2], r0 * 0.72, r1, 3, cB, pal.pale, {});
      for (let k = 0; k < 2; k++) {
        const u = 0.38 + k * 0.28 + hash(seed + i * 3 + k, 7.1) * 0.08;
        const p0 = pt(u);
        const sgn = ((i + k) % 2) ? 1 : -1;
        const a2 = ang0 + sgn * (0.42 + hash(seed + i + k, 8.2) * 0.22);
        const l2 = (1 - u) * len * (0.55 + hash(seed + i * 2 + k, 9.5) * 0.25);
        bTube(B, p0[0], p0[1], p0[2], p0[0] + Math.sin(a2) * l2, p0[1] + Math.cos(a2) * l2, p0[2] + bow * 0.2, r1 * 0.9, r1 * 0.38, 3, cB, pal.tip, {});
      }
    }
    return bFinish(B);
  }

  // ---- 管状海绵：一簇细长 swept 管（微曲 + 中段微鼓 + 顶口外翻厚唇 + 暗内壁） ----
  function spongeGeo(scale, seed, pal) {
    const B = mkB();
    // r8：直圆柱 9 棱 → 6 段 swept 管 12 棱；半径根细口阔、沿长微鼓
    const n = MOBILE ? 4 : 5;
    for (let i = 0; i < n; i++) {
      const h = (0.44 + hash(i, seed + 1) * 0.86) * scale;
      const rr = (0.092 + hash(i, seed + 2) * 0.05) * scale;
      const ang = i * 2.1 + seed + hash(i, seed + 8) * 0.9, rad = (0.16 + hash(i, seed + 5) * 0.2) * scale;
      const bxx = Math.cos(ang) * rad, bzz = Math.sin(ang) * rad;
      const leanA = hash(i, seed + 3) * TAU, lean = (0.22 + hash(i, seed + 4) * 0.5) * h;
      const wobA = leanA + 1.4 + hash(i, seed + 9) * 0.9, wob = (0.10 + hash(i, seed + 7) * 0.15) * h;
      const cBot = pal.dark.clone().multiplyScalar(0.82);
      const cTop = pal.mid.clone().lerp(pal.tip, hash(i, seed + 6) * 0.5);
      const pts = [], radii = [], NS = 5;
      for (let q = 0; q <= NS; q++) {
        const t = q / NS, bend = Math.pow(t, 1.7), wv = Math.sin(t * 3.1 + i * 1.7) * wob * t;
        pts.push([
          bxx + Math.cos(leanA) * lean * bend + Math.cos(wobA) * wv,
          -0.12 * scale + (h + 0.12 * scale) * t,
          bzz + Math.sin(leanA) * lean * bend + Math.sin(wobA) * wv,
        ]);
        radii.push(rr * (0.58 + 0.50 * t) * (1 + 0.10 * Math.sin(t * Math.PI + i)));
      }
      bSweep(B, pts, radii, MOBILE ? 9 : 12, (q, t) => cBot.clone().lerp(cTop, Math.pow(t, 1.2)), {});
      const e = pts[NS], pv = pts[NS - 1];
      let dx = e[0] - pv[0], dy = e[1] - pv[1], dz = e[2] - pv[2];
      const dl = Math.sqrt(dx * dx + dy * dy + dz * dz) || 1; dx /= dl; dy /= dl; dz /= dl;
      const rT = radii[NS], at = (off, r) => [e[0] + dx * off, e[1] + dy * off, e[2] + dz * off];
      bSweep(B, [at(-0.03 * scale, rT * 1.0), at(0.012 * scale, rT * 1.17), at(0.034 * scale, rT * 0.95)],
        [rT * 1.0, rT * 1.17, rT * 0.95], MOBILE ? 9 : 12,
        (q, t) => pal.mid.clone().lerp(pal.pale, 0.35 + 0.65 * t), {});
      const dep = Math.min(h * 0.62, rr * 6.5);
      bSweep(B, [at(0.02 * scale, rT * 0.86), at(-dep * 0.55, rT * 0.60), at(-dep, rT * 0.30)],
        [rT * 0.86, rT * 0.60, rT * 0.30], MOBILE ? 9 : 12,
        (q, t) => C(0x140c12).lerp(C(0x1d1219), t), { inward: true, capEnd: true });
    }
    return bFinish(B);
  }

  // ---- 海葵：基座 + 两圈短肥胖触手 ----
  function anemoneGeo(scale, seed, pal) {
    const parts = [];
    const colBase = new THREE.CylinderGeometry(0.30 * scale, 0.46 * scale, 0.40 * scale, MOBILE ? 8 : 11, 1);
    const bp = colBase.attributes.position, bc = new Float32Array(bp.count * 3);
    const cc = new THREE.Color();
    for (let i = 0; i < bp.count; i++) {
      const x = bp.getX(i), y = bp.getY(i), z = bp.getZ(i);
      const a = Math.atan2(z, x), t = clamp01(y / (0.40 * scale) + 0.5);
      const stripe = 0.5 + 0.5 * Math.sin(a * 14 + seed);
      const bulge = 1 + 0.08 * Math.sin(t * 3.0 + seed) + 0.05 * Math.sin(a * 5 + seed);
      bp.setXYZ(i, x * bulge, y, z * bulge);
      cc.copy(pal.dark).lerp(pal.mid, 0.25 + 0.45 * t).lerp(pal.pale, stripe * 0.16 * t);
      bc[i * 3] = cc.r; bc[i * 3 + 1] = cc.g; bc[i * 3 + 2] = cc.b;
    }
    colBase.setAttribute('color', new THREE.BufferAttribute(bc, 3));
    colBase.computeVertexNormals();
    parts.push({ geo: colBase, matrix: mat4(0, 0.16 * scale, 0) });
    const B = mkB();
    // r8：胖短触手 12 根 → 更多更细更短的弯曲 swept 触手（外圈 13~15 / 内圈 8~9，5 段自然下垂卷曲）
    const rings = [[MOBILE ? 9 : 13, 0.27, 0.62], [MOBILE ? 5 : 8, 0.135, 0.30]];
    for (const rg of rings) {
      const cnt = rg[0], rr = rg[1], tilt = rg[2];
      for (let k = 0; k < cnt; k++) {
        const a = k / cnt * TAU + hash(seed + k * 7, 2.4) * 0.5 + rr * 9;
        const ca = Math.cos(a), sa = Math.sin(a), tAx = -sa, tAz = ca;
        const len = scale * (0.26 + hash(seed + k * 1.3, 5.6) * 0.20);
        const bend = 0.55 + hash(seed + k * 3.1, 6.2) * 0.55, tw = (hash(seed + k, 9.4) - 0.5) * 0.7;
        const r0 = scale * (0.030 + hash(seed + k * 2.3, 4.8) * 0.012);
        const NS = 4, pts = [], radii = [];
        let px = ca * rr * scale, py = 0.32 * scale, pz = sa * rr * scale, th = tilt + (hash(seed + k, 7.1) - 0.5) * 0.2;
        pts.push([px, py, pz]); radii.push(r0);
        for (let q = 1; q <= NS; q++) {
          th += bend / NS;
          const ox = ca * Math.sin(th) + tAx * tw * q * 0.08, oz = sa * Math.sin(th) + tAz * tw * q * 0.08, oy = Math.cos(th);
          const l = Math.hypot(ox, oy, oz) || 1;
          px += ox / l * len / NS; py += oy / l * len / NS; pz += oz / l * len / NS;
          pts.push([px, py, pz]);
          radii.push(r0 * [1, 1.02, 0.86, 0.58, 0.24][q]);
        }
        const c0 = pal.mid.clone().lerp(pal.tip, 0.35);
        bSweep(B, pts, radii, MOBILE ? 4 : 5, (q, t) => c0.clone().lerp(pal.pale, Math.pow(t, 1.4)), {});
      }
    }
    parts.push({ geo: bFinish(B) });
    return mergeParts(parts);
  }

  // ---- 苔藓 / 珊瑚藻 / 藤壶斑块：压扁半球 + 细碎凸起 ----
  function patchGeo(r, seed, cols) {
    const parts = [];
    const g = new THREE.SphereGeometry(1, MOBILE ? 6 : 8, MOBILE ? 3 : 4, 0, TAU, 0, Math.PI * 0.52);
    const p = g.attributes.position, col = new Float32Array(p.count * 3);
    const cc = new THREE.Color();
    for (let i = 0; i < p.count; i++) {
      const x = p.getX(i), y = p.getY(i), z = p.getZ(i);
      const lump = 1 + 0.28 * (noise2(x * 3.1 + seed, z * 3.3 - seed) - 0.5);
      const yy = Math.max(0, y) * (0.22 + 0.16 * noise2(x * 4.3 + seed, z * 4.1));
      p.setXYZ(i, x * lump * r, yy * r, z * lump * r);
      cc.copy(cols[0]).lerp(cols[1], noise2(x * 6.1 + seed, z * 5.7 + 3.1));
      cc.multiplyScalar(0.72 + 0.45 * noise2(x * 2.2 + seed, z * 2.6 + y * 2.0));
      col[i * 3] = cc.r; col[i * 3 + 1] = cc.g; col[i * 3 + 2] = cc.b;
    }
    g.setAttribute('color', new THREE.BufferAttribute(col, 3));
    g.computeVertexNormals();
    parts.push({ geo: g });
    const B = mkB();
    const nub = MOBILE ? 5 : 7;
    for (let k = 0; k < nub; k++) {
      const a = hash(seed + k, 1.1) * TAU, rr = r * (0.18 + 0.72 * hash(seed + k, 2.7));
      const bx = Math.cos(a) * rr, bz = Math.sin(a) * rr;
      const by = r * 0.2 * Math.sqrt(Math.max(0, 1 - (rr / r) * (rr / r)));
      const nr = r * (0.07 + 0.05 * hash(seed + k, 3.9));
      const nh = nr * (1.1 + hash(seed + k, 4.8));
      bTube(B, bx, by - nr * 0.4, bz, bx + (hash(seed + k, 6.1) - 0.5) * nr, by + nh, bz + (hash(seed + k, 7.3) - 0.5) * nr,
        nr, nr * 0.42, 4, cols[1].clone().multiplyScalar(0.75), cols[1].clone().multiplyScalar(1.12), {});
    }
    parts.push({ geo: bFinish(B) });
    return mergeParts(parts);
  }

  // ---------- 1) 礁石丘（铺满 3D，更自然的平滑层状礁石）----------
  // r3：ROCK_GLB 时不再生成本地低模礁石丘（72 块），只按原公式记录槽位（x/z/r/scy/rz/top）供 zones.js 摆活石；
  // 旧槽位里没被活石顶替的（远离四区/开阔视野）直接不生成（含碰撞），rng/布局与旧版逐位一致（hash 公式未改）。
  const rockInfos = [];
  (function rocks() {
    const N = MOBILE ? 40 : 72;
    if (ROCK_GLB) {
      for (let i = 0; i < N; i++) {
        const q = scatterPoint(i, 11.3);
        const r = 2.2 + hash(i, 4.4) * 5.2;
        const scy = r * (0.55 + hash(i, 9) * 0.5);
        const y = seabedY(q.x, q.z) + r * 0.06;
        const rz = r * (0.8 + hash(i, 5) * 0.4);
        rockSlots.push({ i: i, x: q.x, z: q.z, y: y, r: r, scy: scy, rz: rz, top: y + scy * 0.88 });
      }
      return;
    }
    // 平滑细分球体礁石：低频不规则轮廓 + 中频起伏 + 水平层理 + 底宽顶窄
    const mkVariant = (seed) => {
      const g = new THREE.SphereGeometry(1, MOBILE ? 12 : 16, MOBILE ? 8 : 11);
      const p = g.attributes.position;
      const ph = seed * 2.13;
      for (let i = 0; i < p.count; i++) {
        const x = p.getX(i), y = p.getY(i), z = p.getZ(i);
        const n1 = noise2(x * 1.6 + ph + 11.3, z * 1.5 + y * 0.9 + ph * 0.7);
        const n2 = noise2(x * 3.4 - ph + 4.7, z * 3.1 + y * 1.7 + ph);
        const n3 = noise2(x * 7.2 + ph * 2, z * 6.8 - y * 2.1 + 2.9);
        let rad = 0.86 + 0.26 * (n1 - 0.5) + 0.12 * (n2 - 0.5) + 0.045 * (n3 - 0.5);
        rad *= 1 + 0.055 * Math.sin(y * 8.5 + n1 * 5 + ph) * (0.35 + 0.65 * Math.abs(y));
        const prof = 1.07 - 0.17 * y; // 底宽顶窄
        let yy = y;
        if (yy < -0.45) yy = -0.45 + (yy + 0.45) * 0.42; // 底部压平收口
        p.setXYZ(i, x * rad * prof, yy * rad * 0.92, z * rad * prof);
      }
      g.computeVertexNormals();
      return g;
    };
    const variants = [];
    const vN = MOBILE ? 2 : 4;
    for (let v = 0; v < vN; v++) variants.push(mkVariant(v * 3.17 + 1.1));

    const parts = [];
    const cMoss = C(0x43663a), cPurp = C(0x6b5a72), cWarm = C(0x9a8c66);
    const cc = new THREE.Color();
    for (let i = 0; i < N; i++) {
      const q = scatterPoint(i, 11.3);
      const r = 2.2 + hash(i, 4.4) * 5.2;
      const scy = r * (0.55 + hash(i, 9) * 0.5);
      const y = seabedY(q.x, q.z) + r * 0.06;
      const g = variants[i % vN].clone();
      const arr = g.attributes.position, col = new Float32Array(arr.count * 3);
      const t = hash(i, 8.8), seedC = i * 1.93 + 0.7;
      const cBase = C(0x4f5e60).lerp(C(0x80786a), t);
      for (let k = 0; k < arr.count; k++) {
        const lx = arr.getX(k), ly = arr.getY(k), lz = arr.getZ(k);
        const mossN = noise2(lx * 2.6 + seedC, lz * 2.4 + ly * 1.8 + seedC * 0.5);
        const patchN = noise2(lx * 4.8 - seedC + 5.2, lz * 5.1 + ly * 2.2);
        const crev = noise2(lx * 6.5 + seedC * 2, lz * 6.1 - ly * 3.1);
        cc.copy(cBase).multiplyScalar(0.72 + 0.2 * Math.max(0, ly + 0.4) + 0.18 * crev);
        cc.lerp(cMoss, sstepL(0.56, 0.8, mossN) * 0.62 * (0.45 + 0.55 * Math.max(0, ly + 0.25)));
        cc.lerp(cPurp, sstepL(0.62, 0.86, patchN) * 0.42);
        cc.lerp(cWarm, sstepL(0.25, 0.9, ly) * 0.26);
        col[k * 3] = cc.r; col[k * 3 + 1] = cc.g; col[k * 3 + 2] = cc.b;
      }
      g.setAttribute('color', new THREE.BufferAttribute(col, 3));
      const rz = r * (0.8 + hash(i, 5) * 0.4);
      parts.push({ geo: g, matrix: mat4(q.x, y, q.z, (hash(i, 2) - 0.5) * 0.28, hash(i, 6) * TAU, (hash(i, 7) - 0.5) * 0.22, r, scy, rz) });
      solids.push({ x: q.x, z: q.z, r: r * 0.82, top: y + scy * 0.88 });
      rockInfos.push({ x: q.x, y: y, z: q.z, rx: r, ry: scy, rz: rz });
    }
    const mesh = new THREE.Mesh(mergeParts(parts), new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.94, metalness: 0.02, envMapIntensity: 0.34 }));
    group.add(mesh);
  })();

  // ---------- 2) 海带林（宽长条带、弯曲下垂、叶缘波浪、中脉两侧明暗）----------
  (function kelp() {
    const parts = [];
    const N = MOBILE ? 30 : 46;
    for (let i = 0; i < N; i++) {
      const q = scatterPoint(i, 21.7);
      // v11：v5.5 实拍「荧光绿方块柱子」真因 —— glowWorld 的宽海带条带（低模平面片）4.6~11.4m 高 × 0.6~1.1m 宽、
      //     黄绿高亮色，从侧面看就是一排竖着的亮矩形板（堆叠在礁石后面）。改细长叶片（宽 0.24~0.42m）+ 强弯曲/扭转
      //     + 更深橄榄绿，每丛多几片、总丛数略减。
      const blades = MOBILE ? 4 + Math.floor(hash(i, 3.3) * 2) : 5 + Math.floor(hash(i, 3.3) * 3);
      for (let k = 0; k < blades; k++) {
        const h = 3.4 + hash(i * 3 + k, 6.6) * 4.4;
        const w = 0.24 + hash(i * 5 + k, 4.4) * 0.18;
        const seed = i * 2.7 + k * 3.1 + 0.5;
        // r8：宽叶 → 中脉 + 波浪缘的垂坠多段叶（深橄榄/褐黄，非矩形；宽有收放）
        const geo = ribbonGeo({
          h: h, w: w, rows: MOBILE ? 9 : 15, cols: 5,
          bend: 0.95 + hash(i + k, 9.9) * 0.75,
          bendPow: 1.10 + hash(i * 2 + k, 5.5) * 0.32,
          bendZ: (hash(i * 3 + k, 8.2) - 0.5) * 0.36,
          wobble: 0.62,
          twist: (hash(i * 3 + k, 8.8) - 0.5) * 2.2,
          ruffle: 0.24, ruffleFreq: 11, waveZ: 0.2,
          tipTaper: 0.95, sideShade: 0.22, midrib: 0.46,
          seed: seed,
          cRoot: C(0x1b2311), cMid: C(0x37431d), cTip: C(0x6a6f36),
        });
        const a = hash(i * 5 + k, 4.1) * TAU, rr = hash(i * 7 + k, 2.2) * 1.3;
        const bx = q.x + Math.cos(a) * rr, bz = q.z + Math.sin(a) * rr;
        // 弯曲方向对齐洋流 (+X, 略偏 -Z)
        const yaw = 0.32 + (hash(i + k, 1.1) - 0.5) * 1.0;
        // v7.6：底部 9 点 maxGap 下压（根插沙 ≥0.05m）——不再固定 −0.25 靠运气
        parts.push({ geo: geo, matrix: seatMtx(geo, mat4(bx, seabedY(bx, bz) - 0.25, bz, 0, yaw, (hash(i * 2 + k, 3.7) - 0.5) * 0.2, 1, 1, 1), 0.06), meta: { k: 'gw.kelp' } });
      }
    }
    const mesh = new THREE.Mesh(mergeParts(parts), new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.85, metalness: 0.0, side: THREE.DoubleSide, envMapIntensity: 0.3 }));
    group.add(mesh);
    // 顶点摆动
    const uT = { value: 0 };
    mesh.material.onBeforeCompile = (sh) => {
      sh.uniforms.uKelpT = uT;
      sh.vertexShader = 'uniform float uKelpT;\n' + sh.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\n  float kh = max(0.0, transformed.y) / 8.0;\n  transformed.x += sin(uKelpT * 0.9 + transformed.z * 0.15 + transformed.y * 0.35) * 0.55 * kh * kh;');
    };
    updaters.push((T) => { uT.value = T; });
  })();

  // ---------- 3) 会发光的珊瑚丛（细枝分叉，模拟生物荧光）----------
  (function glowCoral() {
    const parts = [];
    const N = MOBILE ? 20 : 32;
    const bright = [C(0x63f2ff), C(0x8f7bff), C(0x66ffb0), C(0xff7ad0), C(0xffd36a)];
    for (let i = 0; i < N; i++) {
      const q = scatterPoint(i, 31.1);
      const baseY = seabedY(q.x, q.z);
      const b = bright[Math.floor(hash(i, 5.5) * bright.length)];
      const pal = {
        dark: b.clone().multiplyScalar(0.28),
        mid: b.clone().multiplyScalar(0.62),
        tip: b.clone().lerp(C(0xffffff), 0.25),
        pale: b.clone().lerp(C(0xffffff), 0.7),
      };
      const sc = 1.15 + hash(i, 6.7) * 0.85;
      const geo = staghornGeo(sc, i * 3.7 + 1.3, pal, 3, 2);
      const a = hash(i, 8.1) * TAU, rr = hash(i, 9.4) * 0.5;
      parts.push({ geo: geo, matrix: seatMtx(geo, mat4(q.x + Math.cos(a) * rr, baseY - 0.15, q.z + Math.sin(a) * rr, 0, hash(i, 4.2) * TAU, 0, 1, 1, 1), 0.05), meta: { k: 'gw.glowcoral' } });
    }
    const mesh = new THREE.Mesh(mergeParts(parts), new THREE.MeshBasicMaterial({ vertexColors: true, transparent: true, opacity: 0.92, toneMapped: false }));
    group.add(mesh);
  })();

  // ---------- 4) 发光晶簇（海底霓虹水晶，带光晕）----------
  (function crystals() {
    const parts = [];
    const N = MOBILE ? 12 : 20;
    const cols = [C(0x7ff2ff), C(0xb48cff), C(0x7dffc4), C(0xffd27a), C(0xff8ad8)];
    const shard = new THREE.ConeGeometry(0.28, 1, 4, 1, false);
    shard.translate(0, 0.5, 0);
    const haloPos = [];
    const _crv = new THREE.Vector3();
    for (let i = 0; i < N; i++) {
      const q = scatterPoint(i, 41.9);
      const baseY = seabedY(q.x, q.z);
      const col = cols[Math.floor(hash(i, 2.9) * cols.length)];
      const ns = 4 + Math.floor(hash(i, 8.2) * 4);
      let cR = 0, cTop = -1e9;
      for (let k = 0; k < ns; k++) {
        const a = hash(i * 4 + k, 1.5) * TAU, tilt = 0.15 + hash(i * 2 + k, 6.2) * 0.55;
        const h = 1.2 + hash(i + k, 9.3) * 3.4;
        const mtx = seatMtx(shard, mat4(q.x + Math.cos(a) * 0.5, baseY - 0.1, q.z + Math.sin(a) * 0.5, Math.sin(a) * tilt, hash(k, i) * TAU, Math.cos(a) * tilt, 0.5 + 0.5 * hash(i, k), h, 0.5), 0.05);
        parts.push({ geo: shard, color: col.clone().multiplyScalar(0.7 + 0.45 * hash(k, i)), matrix: mtx, meta: { k: 'gw.crystal', c: i } });
        // c6：发光晶簇 = 可见硬装饰：按该簇全部碎片真实顶点求保守圆柱（+0.45 顶余量：zones 会按沙面整体抬升网格）
        const cpa = shard.attributes.position;
        for (let vi = 0; vi < cpa.count; vi++) { _crv.fromBufferAttribute(cpa, vi).applyMatrix4(mtx); const hr = Math.hypot(_crv.x - q.x, _crv.z - q.z); if (hr > cR) cR = hr; if (_crv.y > cTop) cTop = _crv.y; }
      }
      solids.push({ x: q.x, z: q.z, r: cR * 1.03 + 0.03, top: cTop + 0.47, c6: 'crystal', crystal: true });
      haloPos.push({ x: q.x, y: baseY + 1.4, z: q.z, c: col, s: 3.6 + hash(i, 3.1) * 3.2 });
    }
    const mesh = new THREE.Mesh(mergeParts(parts), new THREE.MeshBasicMaterial({ vertexColors: true, toneMapped: false }));
    mesh.userData.dsfHard = 'crystal';
    group.add(mesh);
    // 光晕 sprite
    const tex = (() => {
      const c = document.createElement('canvas'); c.width = c.height = 128; const x = c.getContext('2d');
      const g = x.createRadialGradient(64, 64, 2, 64, 64, 64);
      g.addColorStop(0, 'rgba(255,255,255,0.85)'); g.addColorStop(0.35, 'rgba(255,255,255,0.3)'); g.addColorStop(1, 'rgba(255,255,255,0)');
      x.fillStyle = g; x.fillRect(0, 0, 128, 128);
      return new THREE.CanvasTexture(c);
    })();
    haloPos.forEach((h, i) => {
      const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex, color: h.c, transparent: true, opacity: 0.5, blending: THREE.AdditiveBlending, depthWrite: false }));
      // 光晕 sprite 已去掉（只保留水晶本体）
      sp.visible = false;
    });
  })();

  // ---------- 5) 发光浮游生物 / 光球（三层加色混合点云）----------
  function glowCloud(count, size, palette, spreadY, seed, driftUp, opacity) {
    const pos = new Float32Array(count * 3), col = new Float32Array(count * 3);
    const base = [];
    for (let i = 0; i < count; i++) {
      const q = scatterPoint(i, seed);
      const y = seabedY(q.x, q.z) + 0.6 + hash(i * 3 + seed, 5.5) * spreadY;
      pos[i * 3] = q.x; pos[i * 3 + 1] = y; pos[i * 3 + 2] = q.z;
      const c = palette[Math.floor(hash(i, seed + 2.2) * palette.length)];
      col[i * 3] = c.r; col[i * 3 + 1] = c.g; col[i * 3 + 2] = c.b;
      base.push({ x: q.x, y, z: q.z, ph: hash(i, 4.4) * TAU, sp: 0.3 + hash(i, 6.6) * 0.7 });
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    g.setAttribute('color', new THREE.BufferAttribute(col, 3));
    const tex = glowCloud._tex || (glowCloud._tex = (() => {
      const c = document.createElement('canvas'); c.width = c.height = 64; const x = c.getContext('2d');
      const gr = x.createRadialGradient(32, 32, 0, 32, 32, 32);
      gr.addColorStop(0, 'rgba(255,255,255,1)'); gr.addColorStop(0.25, 'rgba(255,255,255,0.75)'); gr.addColorStop(0.6, 'rgba(255,255,255,0.18)'); gr.addColorStop(1, 'rgba(255,255,255,0)');
      x.fillStyle = gr; x.fillRect(0, 0, 64, 64);
      return new THREE.CanvasTexture(c);
    })());
    const mat = new THREE.PointsMaterial({ size, map: tex, vertexColors: true, transparent: true, opacity: opacity === undefined ? 0.9 : opacity, blending: THREE.AdditiveBlending, depthWrite: false, sizeAttenuation: true });
    mat.toneMapped = false;
    const pts = new THREE.Points(g, mat);
    group.add(pts);
    const arr = g.attributes.position;
    updaters.push((T, dt) => {
      for (let i = 0; i < count; i++) {
        const b = base[i];
        let y = b.y + Math.sin(T * b.sp + b.ph) * 0.5;
        if (driftUp) { y += ((T * 0.35 * b.sp + b.ph * 3) % spreadY); }
        arr.setXYZ(i, b.x + Math.sin(T * 0.3 * b.sp + b.ph * 2) * 0.8, y, b.z + Math.cos(T * 0.25 * b.sp + b.ph) * 0.8);
      }
      arr.needsUpdate = true;
    });
    return pts;
  }
  const PAL_CYAN = [C(0x7ff8ff), C(0x62e6ff), C(0xd6fbff), C(0x8affd6), C(0x9fd0ff)];
  glowCloud(MOBILE ? 90 : 160, 0.20, [C(0xa8fff2), C(0xffffff), C(0x8ef0ff)], 26, 71.1, true, 0.28);    // 只有细小的浮游微粒（去掉大光球/中光点那些光斑）

  // ---------- 6) 海床上的发光藻斑（呼吸式明暗）----------
  // 海床发光藻斑（圆形光圈）已移除：用户觉得丑

  // ---------- 7) 会发光的水母群（单纯氛围，无碰撞）----------
  // 氛围发光水母（半圆光斑）已移除


  // ---------- 8) 礁石脚装饰：真实珊瑚 / 海扇 / 管状海绵 / 海葵 / 苔藓藻斑 / 海草（v7.6 全部贴沙） ----------
  //   v7.6（WORLD-013）：旧版把装饰挂在 env.solids 的「椭球近似」上（还把硬珊瑚圆柱、远海剪影也当石头），椭球是虚的 ——
  //   glb 活石真实轮廓比椭球窄/低/偏 → 挂件悬在水里（桌面实测 49 件底部 9 点 maxGap>0.06m，最大 11m）。
  //   现在只在礁石脚（礁石轮廓外 1.22~1.85×r 的沙面环形落点）种装饰：每个部件按底部 9 点 maxGap 下压贴沙
  //   （珊瑚/海葵/海绵/苔藓 0.02~0.03m，海扇/海草根 0.06m → 根插入沙面 ≥0.05m），探针 surface_audit 逐部件复核 0 悬浮。
  (function rockDecor() {
    const parts = [];
    const COVERS = (env && env.covers) ? env.covers : [];
    const isCover = (so) => COVERS.some((c) => Math.abs(c.x - so.x) < 0.6 && Math.abs(c.z - so.z) < 0.6);

    function addCoralItem(x, z, size, seed, id, si) {
      // v11：管状海绵（id 4）改专用低饱和海绵色板，不再落到青绿/嫩绿珊瑚色
      const pal = id === 4 ? SPONGE_PALS[Math.floor(hash(seed, 14.4) * SPONGE_PALS.length)] : CORAL_PALS[Math.floor(hash(seed, 4.4) * CORAL_PALS.length)];
      let geo;
      if (id === 0) geo = staghornGeo(size * 0.78, seed + 0.7, pal, 4, 2);
      else if (id === 1) geo = brainGeo(size * 0.60, seed + 1.1, pal);
      else if (id === 2) geo = tableGeo(size * 0.60, seed + 1.5, pal);
      else if (id === 3) geo = fanGeo(size * 0.95, seed + 1.9, pal);
      else if (id === 4) geo = spongeGeo(size * 0.76, seed + 2.3, pal);
      else geo = anemoneGeo(size * 0.62, seed + 2.7, pal);
      // 落点沙面 → 底部 9 点 maxGap 下压贴沙（海扇 id 3 根插 0.06m，其余 0.03m）
      const mtx = seatMtxS(geo, matUp(x, seabedY(x, z), z, 0, 1, 0, hash(seed, 6.3) * TAU), id === 3 ? 0.10 : 0.05, 0.8, seabedY);
      parts.push({ geo: geo, matrix: mtx, meta: { k: 'rd.coral', t: id, ac: 'base', ri: si, rt: id === 3 ? 1 : 0 } });
    }

    function addGrass(x, z, size, seed, nb, gp, si) {
      // v11：v5.5 实拍「荧光绿方块柱子」真因之一 —— 这里的海草 ribbon 被 baseSize 放大成 5~7m 高、1m 宽的平板，
      //     从侧面看就是竖着的绿色矩形柱。改为细窄叶片（高 ≤2m、宽 5~30cm）+ 每丛多几片，不再是「柱子」
      for (let k = 0; k < nb; k++) {
        const h = size * (0.62 + hash(seed + k, 2.9) * 0.62);
        const w = size * (0.14 + hash(seed + k, 3.3) * 0.08);
        const geo = ribbonGeo({
          h: h, w: w, rows: MOBILE ? 7 : 11, cols: 4,
          bend: 0.62 + hash(seed + k, 4.1) * 0.6, bendPow: 1.3,
          twist: (hash(seed + k, 7.6) - 0.5) * 1.5,
          ruffle: 0.22, ruffleFreq: 9.5, waveZ: 0.15,
          tipTaper: 0.95, sideShade: 0.18, midrib: 0.2,
          seed: seed + k * 1.37,
          cRoot: gp[0].clone(), cMid: gp[1].clone(), cTip: gp[2].clone(),
        });
        const oa = hash(seed + k, 8.1) * TAU, rr = size * 0.2;
        const px = x + Math.cos(oa) * rr, pz = z + Math.sin(oa) * rr;
        const bx = (hash(seed + k, 9.4) - 0.5) * 0.45, bz = (hash(seed + k, 10.2) - 0.5) * 0.45;
        // 每片叶自己的沙面落点 → 底部 9 点 maxGap 下压 + 根插 0.06m
        const mtx = seatMtxS(geo, matCurrent(px, seabedY(px, pz), pz, bx, 1, bz, 0.95, -0.32, (hash(seed + k, 11.3) - 0.5) * 0.8), 0.075, 0.8, seabedY);
        parts.push({ geo: geo, matrix: mtx, meta: { k: 'rd.grass', ac: 'base', ri: si } });
      }
    }

    function decorateBase(cx, cz, rad, si) {
      // 礁石脚沙面环形落点：rad = 礁石水平半径；落点 1.22~1.85×rad（在礁石轮廓之外 → 不埋进石里、不悬空）
      const seed = si * 2.31 + 1.7;
      const baseSize = Math.max(0.62, Math.min(2.05, rad * 0.4));
      const pool = [];
      // 珊瑚概率 ~0.68（偶尔两种）
      if (hash(seed, 2.2) < 0.68) {
        const id = Math.floor(hash(seed, 3.1) * 6);
        pool.push({ t: 'coral', id: id, s: 0.85 + hash(seed, 3.4) * 0.35 });
        if (hash(seed, 3.7) < 0.3) pool.push({ t: 'coral', id: (id + 1 + Math.floor(hash(seed, 4.6) * 5)) % 6, s: 0.68 + hash(seed, 4.1) * 0.28 });
      }
      if (hash(seed, 5.4) < 0.58) pool.push({ t: 'grass' });
      if (hash(seed, 6.8) < 0.62) pool.push({ t: 'moss' });
      if (!pool.length) pool.push(hash(seed, 7.9) < 0.5 ? { t: 'moss' } : { t: 'grass' });
      // 打乱后取 1~3 种
      for (let i = pool.length - 1; i > 0; i--) {
        const j = Math.floor(hash(seed + i * 3.3, 8.1) * (i + 1));
        const tmp = pool[i]; pool[i] = pool[j]; pool[j] = tmp;
      }
      const want = 1 + Math.floor(hash(seed, 9.7) * 2.6);
      const items = pool.slice(0, want);
      let nCoral = 0, nGrass = 0;
      for (const it of items) {
        if (it.t === 'coral') {
          const a = hash(seed + nCoral * 7.7 + 11.3, 1.4) * TAU, d = rad * (1.28 + 0.5 * hash(seed + nCoral * 3.1 + 5.5, 2.8));
          addCoralItem(cx + Math.cos(a) * d, cz + Math.sin(a) * d, baseSize * it.s * (nCoral === 0 ? 1 : 0.78), seed + nCoral * 13.1 + 5.5, it.id, si);
          nCoral++;
        } else if (it.t === 'moss') {
          const np = 1 + Math.floor(hash(seed, 12.1) * 2.2);
          for (let k = 0; k < np; k++) {
            const a = hash(seed + k * 4.4 + 21.1, 1.4) * TAU, d = rad * (1.22 + 0.5 * hash(seed + k * 2.7 + 4.2, 2.8));
            const x = cx + Math.cos(a) * d, z = cz + Math.sin(a) * d;
            const tone = MOSS_TONES[Math.floor(hash(seed + k, 13.3) * MOSS_TONES.length)];
            const pr = baseSize * (0.45 + hash(seed + k, 14.6) * 0.42);
            const geo = patchGeo(pr, seed + k * 2.3, tone);
            parts.push({ geo: geo, matrix: seatMtxS(geo, matUp(x, seabedY(x, z), z, 0, 1, 0, hash(seed + k, 15.1) * TAU), 0.04, 0.8, seabedY), meta: { k: 'rd.moss', ac: 'base', ri: si } });
          }
        } else {
          const nt = 1 + Math.floor(hash(seed, 16.2) * 2.0);
          for (let k = 0; k < nt; k++) {
            const a = hash(seed + k * 5.1 + 31.3, 1.4) * TAU, d = rad * (1.30 + 0.55 * hash(seed + k * 2.3 + 7.7, 2.8));
            const x = cx + Math.cos(a) * d, z = cz + Math.sin(a) * d;
            const gp = GRASS_PALS[Math.floor(hash(seed + k + nGrass, 17.4) * GRASS_PALS.length)];
            addGrass(x, z, baseSize * (0.52 + hash(seed + k, 18.7) * 0.22), seed + k * 9.1 + 3.3, MOBILE ? 6 : 8, gp, si);
          }
          nGrass++;
        }
      }
    }

    // A) 扩展层礁石丘槽位（仅 ?envglb=0 回退模式有真实低模石丘；glb 模式 rockInfos 为空）
    let si = 0;
    for (const ri of rockInfos) { decorateBase(ri.x, ri.z, ri.rx, si); si++; }
    // B) env 自带礁石（20 块核心礁 + 回退模式 8 根塔）：只装饰「礁石」类实体。
    //    掩体塔（covers）已有 buildEnvironment 的顶部附生 → 跳过；硬珊瑚 / 水晶 / 远海剪影 / 沉船 一律不再挂装饰（旧版把它们的圆柱当石头 → 挂件悬空）
    const envSolids = (env && env.solids) ? env.solids : [];
    for (let qi = 0; qi < envSolids.length; qi++) {
      const so = envSolids[qi];
      if (isCover(so)) continue;
      if (so.envCoral || so.far || so.crystal || so.c6) continue;
      decorateBase(so.x, so.z, so.r, si); si++;
    }
    const mesh = new THREE.Mesh(mergeParts(parts), new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.88, metalness: 0.0, side: THREE.DoubleSide, envMapIntensity: 0.3 }));
    group.add(mesh);
  })();

  return {
    group: group,
    solids: solids,
    rockSlots: rockSlots, rockGlb: ROCK_GLB,   // r3：旧低模礁石丘槽位（zones.js 顶替用）；glb 模式 solids 为空（由 zones 按新活石重建）
    update: function (T, dt) { for (let i = 0; i < updaters.length; i++) updaters[i](T, dt); },
  };
};
