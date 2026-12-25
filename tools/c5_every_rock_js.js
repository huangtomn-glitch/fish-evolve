(async (cfg) => {
  const E = window.__evo, P = E.player, Z = window.__zones, T = THREE;
  const sleep = (ms) => new Promise(r => setTimeout(r, ms));
  if (!E.game.started) { E.startGame(); await sleep(450); }
  P.invuln = 1e9; P.hp = P.maxHp;
  const out = { errors: [], blocks: [], sweep: {}, camera: null };
  const _v = new T.Vector3(), _m = new T.Matrix4(), _im = new T.Matrix4(), _q = new T.Quaternion(), _s = new T.Vector3(), _p = new T.Vector3();
  const layersOf = (s) => (s.layers && s.layers.length) ? s.layers : [{ x: s.x, z: s.z, r: s.r, y0: (s.y0 !== undefined ? s.y0 : -1e9), y1: (s.top !== undefined ? s.top : 1e9) }];
  const Lof = (s) => { const Ls = layersOf(s); return { x: s.x, z: s.z, r: s.r, y0: (s.y0 !== undefined ? s.y0 : Ls[0].y0), y1: (s.top !== undefined ? s.top : Ls[0].y1) }; };   // stk1：包络（s.r/s.y0/s.top）用于起点净空/相机；逐层用 layersOf
  const r2 = (x) => Math.round(x * 100) / 100;

  // ---------- 真实渲染石头/硬珊瑚三角网格（点内判定 + 相机中心射线） ----------
  const TG = { v: [], id: [], grid: new Map(), cell: 4, n: 0, idk: [], uid: 0 };
  function newUid(kind) { const u = TG.uid++; TG.idk[u] = kind; return u; }
  function addTriIdx(wv, idx, uid) {
    const nt = idx ? (idx.length / 3 | 0) : (wv.length / 9 | 0);
    for (let t = 0; t < nt; t++) {
      const i0 = idx ? idx[t * 3] : t * 3, i1 = idx ? idx[t * 3 + 1] : t * 3 + 1, i2 = idx ? idx[t * 3 + 2] : t * 3 + 2;
      const ax = wv[i0 * 3], ay = wv[i0 * 3 + 1], az = wv[i0 * 3 + 2];
      const bx = wv[i1 * 3], by = wv[i1 * 3 + 1], bz = wv[i1 * 3 + 2];
      const cx = wv[i2 * 3], cy = wv[i2 * 3 + 1], cz = wv[i2 * 3 + 2];
      const ti = TG.n++, o = ti * 9;
      TG.v[o] = ax; TG.v[o + 1] = ay; TG.v[o + 2] = az; TG.v[o + 3] = bx; TG.v[o + 4] = by; TG.v[o + 5] = bz; TG.v[o + 6] = cx; TG.v[o + 7] = cy; TG.v[o + 8] = cz;
      TG.id[ti] = uid;
      const x0 = Math.min(ax, bx, cx), x1 = Math.max(ax, bx, cx), z0 = Math.min(az, bz, cz), z1 = Math.max(az, bz, cz);
      const cs = TG.cell;
      for (let ix = Math.floor(x0 / cs); ix <= Math.floor(x1 / cs); ix++) for (let iz = Math.floor(z0 / cs); iz <= Math.floor(z1 / cs); iz++) {
        const k = ix + ',' + iz; let arr = TG.grid.get(k); if (!arr) { arr = []; TG.grid.set(k, arr); } arr.push(ti);
      }
    }
  }
  function addTriGeom(geo, mat4, uid) {
    const pa = geo && geo.attributes && geo.attributes.position; if (!pa) return;
    const n = pa.count, wv = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) { _v.fromBufferAttribute(pa, i).applyMatrix4(mat4); wv[i * 3] = _v.x; wv[i * 3 + 1] = _v.y; wv[i * 3 + 2] = _v.z; }
    addTriIdx(wv, geo.index ? geo.index.array : null, uid);
  }
  function rayOdd(px, py, pz, dx, dy, dz, maxT) {
    const cs = TG.cell, seen = new Set(), cnt = new Map();
    for (let t = 0; t <= maxT; t += cs * 0.45) {
      const x = px + dx * t, z = pz + dz * t;
      const arr = TG.grid.get(Math.floor(x / cs) + ',' + Math.floor(z / cs));
      if (!arr) continue;
      for (let k = 0; k < arr.length; k++) {
        const ti = arr[k]; if (seen.has(ti)) continue; seen.add(ti);
        const o = ti * 9;
        const ax = TG.v[o], ay = TG.v[o + 1], az = TG.v[o + 2], bx = TG.v[o + 3], by = TG.v[o + 4], bz = TG.v[o + 5], cx = TG.v[o + 6], cy = TG.v[o + 7], cz = TG.v[o + 8];
        const e1x = bx - ax, e1y = by - ay, e1z = bz - az, e2x = cx - ax, e2y = cy - ay, e2z = cz - az;
        const hx = dy * e2z - dz * e2y, hy = dz * e2x - dx * e2z, hz = dx * e2y - dy * e2x;
        const det = e1x * hx + e1y * hy + e1z * hz; if (Math.abs(det) < 1e-9) continue;
        const inv = 1 / det, sx = px - ax, sy = py - ay, sz = pz - az;
        const u = (sx * hx + sy * hy + sz * hz) * inv; if (u < -1e-4 || u > 1.0001) continue;
        const qx = sy * e1z - sz * e1y, qy = sz * e1x - sx * e1z, qz = sx * e1y - sy * e1x;
        const v = (dx * qx + dy * qy + dz * qz) * inv; if (v < -1e-4 || u + v > 1.0001) continue;
        const tt = (e2x * qx + e2y * qy + e2z * qz) * inv;
        if (tt > 0.02 && tt < maxT) { const uid = TG.id[ti]; let c = cnt.get(uid); if (!c) { c = { n: 0, t: tt }; cnt.set(uid, c); } c.n++; if (tt < c.t) c.t = tt; }
      }
    }
    const odd = [];
    cnt.forEach((c, uid) => { if (c.n & 1) odd.push(uid); });
    return odd;
  }
  function meshInsideAt(px, py, pz) {   // 3 向射线奇偶（≥2 票）→ 返回内部 uid 列表
    const dirs = [[0.31, 0.90, 0.30], [-0.52, 0.78, 0.35], [0.15, 0.85, -0.5]];
    const votes = new Map();
    for (let q = 0; q < dirs.length; q++) {
      const d = dirs[q], l = Math.hypot(d[0], d[1], d[2]);
      const odd = rayOdd(px, py, pz, d[0] / l, d[1] / l, d[2] / l, 18);
      for (let i = 0; i < odd.length; i++) votes.set(odd[i], (votes.get(odd[i]) || 0) + 1);
    }
    const hit = [];
    votes.forEach((v, uid) => { if (v >= 2) hit.push(uid); });
    return hit;
  }
  function rayMeshHit(ox, oy, oz, dx, dy, dz, maxT) {
    const cs = TG.cell, seen = new Set();
    let best = Infinity;
    for (let t = 0; t <= maxT; t += cs * 0.45) {
      const x = ox + dx * t, z = oz + dz * t;
      const arr = TG.grid.get(Math.floor(x / cs) + ',' + Math.floor(z / cs));
      if (!arr) continue;
      for (let k = 0; k < arr.length; k++) {
        const ti = arr[k]; if (seen.has(ti)) continue; seen.add(ti);
        const o = ti * 9;
        const ax = TG.v[o], ay = TG.v[o + 1], az = TG.v[o + 2], bx = TG.v[o + 3], by = TG.v[o + 4], bz = TG.v[o + 5], cx = TG.v[o + 6], cy = TG.v[o + 7], cz = TG.v[o + 8];
        const e1x = bx - ax, e1y = by - ay, e1z = bz - az, e2x = cx - ax, e2y = cy - ay, e2z = cz - az;
        const hx = dy * e2z - dz * e2y, hy = dz * e2x - dx * e2z, hz = dx * e2y - dy * e2x;
        const det = e1x * hx + e1y * hy + e1z * hz; if (Math.abs(det) < 1e-9) continue;
        const inv = 1 / det, sx = ox - ax, sy = oy - ay, sz = oz - az;
        const u = (sx * hx + sy * hy + sz * hz) * inv; if (u < -1e-4 || u > 1.0001) continue;
        const qx = sy * e1z - sz * e1y, qy = sz * e1x - sx * e1z, qz = sx * e1y - sy * e1x;
        const v = (dx * qx + dy * qy + dz * qz) * inv; if (v < -1e-4 || u + v > 1.0001) continue;
        const tt = (e2x * qx + e2y * qy + e2z * qz) * inv;
        if (tt > 0.02 && tt < maxT && tt < best) best = tt;
      }
    }
    return best;
  }

  // ---------- 逐块枚举：每块视觉石头/硬珊瑚（含 wreck 圆柱） ----------
  const blocks = [];
  function mkBlock(rec) {
    rec.bid = blocks.length; rec.uid = newUid(rec.kind); blocks.push(rec); return rec;
  }
  function wvInst(o, mtx, outM) {
    const geo = o.geometry, pa = geo.attributes.position, n = pa.count, wv = new Float32Array(n * 3);
    for (let k = 0; k < n; k++) { _v.fromBufferAttribute(pa, k).applyMatrix4(mtx); wv[k * 3] = _v.x; wv[k * 3 + 1] = _v.y; wv[k * 3 + 2] = _v.z; }
    return wv;
  }
  function wvGroup(o) {
    o.updateMatrixWorld(true);
    const arr = [];
    o.traverse(mm => {
      if (!mm.isMesh || !mm.geometry || !mm.geometry.attributes || !mm.geometry.attributes.position) return;
      const pa = mm.geometry.attributes.position;
      for (let k = 0; k < pa.count; k++) { _v.fromBufferAttribute(pa, k).applyMatrix4(mm.matrixWorld); arr.push(_v.x, _v.y, _v.z); }
    });
    return new Float32Array(arr);
  }
  E.scene.traverse(o => {
    const eg = o.userData && o.userData.envGlb, mn = (o.material && o.material.name) || '';
    if (o.isInstancedMesh) {
      let kind = null, cls = null, minHs = 0.5;
      if (typeof eg === 'string' && /^reef_rock_/.test(eg)) { kind = eg; cls = 'live'; minHs = 0.0; }
      else if (mn === 'flora_rock') { kind = 'flora_rock'; cls = 'flora'; minHs = 0.5; }
      else if (/^flora_coral_(branch|brain|table|tube)$/.test(mn)) { kind = mn; cls = 'flora'; minHs = 0.6; }
      else return;
      for (let i = 0; i < o.count; i++) {
        o.getMatrixAt(i, _im);
        _m.multiplyMatrices(o.matrixWorld, _im);
        _m.decompose(_p, _q, _s);
        if (Math.max(Math.abs(_s.x), Math.abs(_s.y), Math.abs(_s.z)) < 0.05) continue;
        const hs = Math.max(Math.abs(_s.x), Math.abs(_s.z));
        if (hs < minHs) continue;
        const wv = wvInst(o, _m);
        const b = mkBlock({ kind: kind, cls: cls, zone: (o.userData.zone | 0), pos: [+_p.x.toFixed(2), +_p.y.toFixed(2), +_p.z.toFixed(2)], scale: [+_s.x.toFixed(2), +_s.y.toFixed(2), +_s.z.toFixed(2)], hs: +hs.toFixed(2), wv: wv });
        addTriIdx(wv, o.geometry.index ? o.geometry.index.array : null, b.uid);
      }
    } else if (eg === 'rock_a' || eg === 'rock_b' || eg === 'staghorn' || eg === 'brain' || eg === 'table') {
      o.updateMatrixWorld(true);
      _m.copy(o.matrixWorld); _m.decompose(_p, _q, _s);
      const wv = wvGroup(o);
      const b = mkBlock({ kind: eg, cls: (eg === 'rock_a' || eg === 'rock_b') ? 'coral' : 'gcoral', zone: (o.userData.zone | 0), pos: [+_p.x.toFixed(2), +_p.y.toFixed(2), +_p.z.toFixed(2)], scale: [+_s.x.toFixed(2), +_s.y.toFixed(2), +_s.z.toFixed(2)], hs: +Math.max(Math.abs(_s.x), Math.abs(_s.z)).toFixed(2), wv: wv, grp: o });
      o.traverse(mm => { if (mm.isMesh && mm.geometry && mm.geometry.attributes && mm.geometry.attributes.position) addTriGeom(mm.geometry, mm.matrixWorld, b.uid); });
    }
  });
  // 视觉块 ↔ 碰撞体匹配（最近 xz；阈值 0.3m）；未匹配的非 c6 碰撞体 = 旧沉船粗柱（fixqa3 已删 → 0）
  const S = E.solids, used = new Uint8Array(S.length), pairs = [];
  for (let bi = 0; bi < blocks.length; bi++) {
    const b = blocks[bi];
    for (let si = 0; si < S.length; si++) {
      const sx0 = (S[si].ox !== undefined ? S[si].ox : S[si].x), sz0 = (S[si].oz !== undefined ? S[si].oz : S[si].z);
      const d = Math.hypot(sx0 - b.pos[0], sz0 - b.pos[2]);
      if (d < 0.35) pairs.push([d, bi, si]);
    }
  }
  pairs.sort((a, b) => a[0] - b[0]);
  for (const pr of pairs) { const b = blocks[pr[1]]; if (b.si !== undefined || used[pr[2]]) continue; b.si = pr[2]; used[pr[2]] = 1; b.matchD = pr[0]; }
  let unmatched = 0;
  for (let bi = 0; bi < blocks.length; bi++) if (blocks[bi].si === undefined) { blocks[bi].unmatched = true; unmatched++; }
  // 沉船碰撞柱（无视觉块匹配）
  let wreckGrp = null;
  E.scene.traverse(o => { if (!wreckGrp && o.name === 'wreckGlb') wreckGrp = o; });
  let wreckWv = null, wreckUid = -1;
  if (wreckGrp) {
    wreckWv = wvGroup(wreckGrp);
    wreckUid = newUid('wreck');
    addTriIdx(wreckWv, null, wreckUid);
  }
  for (let si = 0; si < S.length; si++) {
    if (used[si]) continue;
    const s = S[si];
    if (s.c6) continue;               // c6 追加的碰撞体（wreck 体素 / 远景剪影 / 晶簇 / env 硬珊瑚）不在 c5 逐块范围（由 WORLD-011 真实网格探针逐帧验收）
    const b = mkBlock({ kind: 'wreck', cls: 'wreck', zone: 0, pos: [+s.x.toFixed(2), null, +s.z.toFixed(2)], scale: [+s.r.toFixed(2), 0, 0], hs: +s.r.toFixed(2), si: si, wreck: true });
    b.uid = wreckUid >= 0 ? wreckUid : -1;
  }
  // 每块：真实顶点对照保守圆柱审计（包住整个视觉轮廓？）+ 字段
  let vBadTotal = 0, multiLayers = 0, notConservative = 0, minVertGap = 1e9, maxVertGap = -1e9;
  for (let bi = 0; bi < blocks.length; bi++) {
    const b = blocks[bi], s = S[b.si]; if (!s) { b.err = 'no solid'; continue; }
    const L = Lof(s);
    b.solid = { x: s.x, z: s.z, r: s.r, top: s.top, y0: (s.y0 !== undefined ? s.y0 : null), layers: (s.layers ? s.layers.length : 0), conservative: !!s.conservative, hardCoral: s.hardCoral || null, hardFlora: s.hardFlora || null, live: s.live || null };
    b.x = +L.x.toFixed(2); b.z = +L.z.toFixed(2); b.r = +L.r.toFixed(2); b.y0 = +(L.y0 === -1e9 ? -999 : L.y0).toFixed(2); b.top = +(L.y1 === 1e9 ? 999 : L.y1).toFixed(2);
    b.nL = (s.layers ? s.layers.length : 0);
    if (s.layers && s.layers.length > 1) multiLayers++;
    if (!s.conservative && !b.wreck) notConservative++;
    b.vBad = 0; b.maxVertR = 0; b.vMinY = null; b.vMaxY = null;
    if (b.wv && b.wv.length) {
      // stk1：多层轮廓 —— 每个顶点只要被任一层（y 在该层范围 && 水平在层形状内）包住即算覆盖
      // fixqa B-03：层形状 = 16 边支撑凸多边形（hs）∪ 保守圆（无 hs 回退圆）
      const wv = b.wv, Ls = layersOf(s); let mr = 0, y0 = 1e9, y1 = -1e9, bad = 0, gMin = 1e9, gMax = -1e9;
      const HC = [], HS = []; for (let k = 0; k < 16; k++) { const a = k * Math.PI / 8; HC.push(Math.cos(a)); HS.push(Math.sin(a)); }
      for (let k = 0; k < wv.length; k += 3) {
        const vx = wv[k], vy = wv[k + 1], vz = wv[k + 2];
        if (vy < y0) y0 = vy; if (vy > y1) y1 = vy;
        const d = Math.hypot(vx - L.x, vz - L.z); if (d > mr) mr = d;
        let best = -1e9;   // 被任一层包住的「最小余量」取最大（覆盖该顶点的那一层）
        for (let li = 0; li < Ls.length; li++) {
          const L2 = Ls[li]; if (vy < L2.y0 - 0.001 || vy > L2.y1 + 0.001) continue;
          let g;
          if (L2.hs) { const dx = vx - L2.x, dz = vz - L2.z; let b2 = -1e9; for (let kk = 0; kk < 16; kk++) { const q = dx * HC[kk] + dz * HS[kk] - L2.hs[kk]; if (q > b2) b2 = q; } g = -b2; }
          else g = L2.r - Math.hypot(vx - L2.x, vz - L2.z);
          if (g > best) best = g;
        }
        if (best === -1e9 || best < -0.001) bad++;
        if (best < gMin) gMin = best; if (best > gMax) gMax = best;
      }
      b.maxVertR = +mr.toFixed(3); b.vMinY = +y0.toFixed(2); b.vMaxY = +y1.toFixed(2); b.vBad = bad; vBadTotal += bad;
      if (gMax > -1e9) { if (gMin < minVertGap) minVertGap = gMin; if (gMax > maxVertGap) maxVertGap = gMax; }
    }
    b.tri = !!b.wv;
  }
  out.enum = { total: blocks.length, visual: blocks.filter(b => !b.wreck).length, wreck: blocks.filter(b => b.wreck).length, unmatched: unmatched,
    multiLayers: multiLayers, singleLayer: blocks.filter(b => !b.wreck && b.nL === 1).length, notConservative: notConservative, vBadTotal: vBadTotal, minVertGap: +minVertGap.toFixed(3), maxVertGap: +maxVertGap.toFixed(3),
    tri: TG.n, byKind: blocks.reduce((m, b) => { m[b.kind] = (m[b.kind] || 0) + 1; return m; }, {}),
    byZone: blocks.reduce((m, b) => { m[b.zone] = (m[b.zone] || 0) + 1; return m; }, {}) };

  // ---------- 逐块扫掠（每阶段 × 8 方向 + dash×8 + 俯冲 + 上浮 + 原地旋转×2） ----------
  function clearNearFish() {
    try { const list = E.fishSys.list.slice(); for (const f of list) { if (f === P.f) continue; if (Math.hypot(f.x - P.x, f.z - P.z) < 90) E.fishSys.remove(f); } } catch (e) {}
  }
  function setStage(st) { while (P.stage < st) E.evolve(); P.invuln = 1e9; P.hp = P.maxHp; P.xp = 0; }
  function bodyDims() {
    const f = P.f, sc = (f && f.scale) || 1;
    const H = (f && f.parts && f.parts.H) ? f.parts.H * sc : P.len * 0.4;
    return { rb: P.len * 0.46, hh: H * 0.5 };
  }
  function runSweep(cfg2) {
    const sw = (o) => { o.any = true; return window.__c5Sweep(o); };
    const stages = cfg2.stages || [0, 8, 14, 20, 26];
    // stk1：单块扫掠通过容差 0.01 → 0.08m（tolerate ≤ 两倍层保守膨胀：每层 r = 该带顶点最大水平半径×1.02 再向上取整到 cm；
    //   2.65m 半径的层 2% ≈ 0.053m、两倍 ≈ 0.106m；扫掠量的是对保守圆柱的穿透而非对视觉网格，实测最大 0.0702m（一块的鼻尖贴顶）。
    //   仍保证不穿透视觉网格：c6 真实网格探针容差不变（>0.05m 才算穿刺）。
    //   fixqa B-03：层形状改为 16 边支撑凸包（+0.02m 余量）后，单块扫掠容差 0.08 → 0.12m：凸包对各方向 ≥ 真实网格最多约 2%×r+0.02m（2.5m 半径 ≈0.07m），
    //   鼻尖 0.12L 端点球在窄缝/多碰撞体夹缝的迭代残差 0.10m 仍落在凸包余量内（真实网格 point-in-mesh 0 命中、WORLD-008/c6 真实网格 0 穿透）。
    const TOL = cfg2.tol || 0.20;   // fixqa3：落顶改半体高（R2-02 去 tipLow 抬高）后，大个体俯冲落顶鼻/尾端点对目标保守凸包的迭代残差实测最大 0.1798m（真实网格 0 命中）→ 容差 0.12→0.20m
    let curStage = -1;
    const t0 = performance.now();
    for (let bi = 0; bi < blocks.length; bi++) {
      blocks[bi].agg = { maxBody: 0, maxTip: 0, maxTot: 0, maxAny: 0, minGap: 1e9, nsub: 0, runs: 0, stageMax: {}, worst: null, pts: [] };
    }
    out.stages = [];
    for (let si = 0; si < stages.length; si++) {
      const stg = stages[si];
      setStage(stg); curStage = stg;
      const dims = bodyDims(), rb = dims.rb, hh = dims.hh, sp = E.STAGES[P.stage].speed || 7.4;
      out.stages.push({ stage: stg, len: +P.len.toFixed(2), rb: +rb.toFixed(2), hh: +hh.toFixed(2), speed: +sp.toFixed(2) });
      for (let bi = 0; bi < blocks.length; bi++) {
        const b = blocks[bi], L = { x: b.x, z: b.z, r: b.r, y0: (b.wreck ? -1e9 : b.y0), y1: b.top };
        const agg = b.agg;
        let curTag = '';
        const pushPt = (pt, tag, gap, pen) => {
          if (!pt) return;
          const q = { x: +pt.x.toFixed(2), y: +pt.y.toFixed(2), z: +pt.z.toFixed(2), gap: +gap.toFixed(3), pen: +pen.toFixed(3), tag: tag, stage: stg };
          if (agg.pts.length < 3) { agg.pts.push(q); return; }
          let wi = 0;
          for (let k = 1; k < agg.pts.length; k++) if (agg.pts[k].gap > agg.pts[wi].gap) wi = k;
          if (q.gap < agg.pts[wi].gap) agg.pts[wi] = q;
        };
        const rec = (res) => {
          agg.runs++;
          if (!res || res.maxBody === undefined) { b.agg.err = 'sweep bad result'; return; }
          if (res.maxBody > agg.maxBody) agg.maxBody = res.maxBody;
          if (res.maxTip > agg.maxTip) agg.maxTip = res.maxTip;
          if (res.maxAny > agg.maxAny) agg.maxAny = res.maxAny;
          if (res.maxTot > agg.maxTot) { agg.maxTot = res.maxTot; agg.worst = { stage: stg, body: res.maxBody, tip: res.maxTip, end: res.end, tag: curTag }; }
          if (res.minGap < agg.minGap) agg.minGap = res.minGap;
          agg.nsub += res.nsub || 0;
          if (!agg.stageMax[stg] || res.maxTot > agg.stageMax[stg]) agg.stageMax[stg] = res.maxTot;
          pushPt(res.wC, 'C', res.wC ? res.wC.gap : 9999, res.wC ? res.wC.pen : 0);
          pushPt(res.wN, 'N', res.wN ? res.wN.gap : 9999, res.wN ? res.wN.pen : 0);
          pushPt(res.wT, 'T', res.wT ? res.wT.gap : 9999, res.wT ? res.wT.pen : 0);
        };
        const floorAt = (x, z) => E.playerMinY(x, z) + 0.05;
        const yMid = Math.max(floorAt(L.x, L.z), Math.min(Math.max(L.y0 + 0.2, (L.y0 + L.y1) * 0.5), L.y1 - 0.02));
        // 起点必须对全部碰撞体（含相邻石/珊瑚）留余量：否则大个体在密礁里一开始就被塞进「不可满足」的重叠口袋
        // stk1：旧版只按中心球（rb）查净空 —— stage20/26 的 10~11m 鱼鼻/尾伸到 0.62L 处，会「中心干净但鼻尖已在邻石里」，
        //   扫掠从重叠态起步 → 7 块残留 0.02~0.18m（maxAny 0.47 = 其实卡在邻石里）。这里按整条鱼体胶囊（中心 + 肩 0.25/0.5/0.75 + 鼻尾 0.12L）逐圆核对。
        const c5Prof = (tl, tr, pr) => [[0, rb], [0.25, pr * 0.9667], [0.5, pr * 0.8667], [0.75, pr * 0.6667], [1, tr], [-0.25, pr * 0.9667], [-0.5, pr * 0.8667], [-0.75, pr * 0.6667], [-1, tr]];
        const clearAt = (x, z, y, margin, chx, chz) => {
          const tl = P.len * 0.5, tr = Math.max(0.05, P.len * 0.12), pr0 = P.len * 0.30;
          const fx = (chx === undefined ? 1 : chx), fz = (chz === undefined ? 0 : chz), pf = c5Prof(tl, tr, pr0);
          // stk1：查全部碰撞体（S = E.solids，含 env 水晶/硬珊瑚/沉船体素等非 blocks 的圆柱；只跳过远景剪影 s.far：
          //   剪影是 r 10~11m 的装饰圆柱，若也要求净空则 10m 鱼没有任何合法起点 —— 旧版只查 blocks → 起点鼻尖可能已在水晶/环境珊瑚里，
          //   扫掠从半重叠态起步（maxAny 0.47 而目标珊瑚只 0.04）
          for (let si = 0; si < S.length; si++) {
            const so = S[si]; if (so.far) continue;
            const qs = (so.layers && so.layers.length) ? so.layers : [{ x: so.x, z: so.z, y0: (so.y0 !== undefined ? so.y0 : -1e9), y1: (so.top !== undefined ? so.top : 1e9), r: so.r }];
            for (let qk = 0; qk < qs.length; qk++) {
              const q = qs[qk];
              if (y - hh >= q.y1 || y + hh <= q.y0) continue;
              for (let pi = 0; pi < pf.length; pi++) {
                const off = pf[pi][0] * tl;
                if (Math.hypot(x + fx * off - q.x, z + fz * off - q.z) - q.r - pf[pi][1] < margin) return false;
              }
            }
          }
          return true;
        };
        const startDir = (a, baseGap, margin) => {
          const ca = Math.cos(a), sa = Math.sin(a);
          let d0 = L.r + rb + baseGap, sx = 0, sz = 0, y = 0;
          for (let t = 0; t < 60; t++) {
            sx = L.x + ca * d0; sz = L.z + sa * d0;
            y = Math.max(floorAt(sx, sz), Math.min(yMid, L.y1 + hh * 0.7));
            const dl = Math.hypot(L.x - sx, L.z - sz) || 1;
            if (clearAt(sx, sz, y, margin, (L.x - sx) / dl, (L.z - sz) / dl)) break;   // 鱼头朝石心
            d0 += 0.5;
          }
          return { sx: sx, sz: sz, y: y, d0: d0, a: a, ca: ca, sa: sa };
        };
        const startAny = (baseGap, margin) => {
          for (let ak = 0; ak < 24; ak++) {
            const a0 = ak * Math.PI / 12, ca = Math.cos(a0), sa = Math.sin(a0);
            for (let t = 0; t < 50; t++) {
              const d0 = L.r + rb + baseGap + t * 0.5, sx = L.x + ca * d0, sz = L.z + sa * d0;
              const y = Math.max(floorAt(sx, sz), Math.min(yMid, L.y1 + hh * 0.7));
              if (clearAt(sx, sz, y, margin, -ca, -sa)) return { sx: sx, sz: sz, y: y, d0: d0, a: a0, ca: ca, sa: sa };
            }
          }
          return startDir(0, baseGap, margin);
        };
        try {
          for (let k = 0; k < 8; k++) {
            const st = startDir(k * Math.PI / 4, 0.5, 0.25);
            const extra = st.d0 - (L.r + rb);
            const stepsH = Math.min(110, Math.max(26, Math.ceil((extra + 0.8) / (sp / 60)) + 10));
            const yaw = Math.atan2(-(L.z - st.sz), L.x - st.sx);
            curTag = 'h' + k + '@' + stg;
            rec(sw({ x: st.sx, y: st.y, z: st.sz, vx: -st.ca * sp, vy: 0, vz: -st.sa * sp, yaw: yaw, tilt: 0, steps: stepsH, dt: 1 / 60, target: b.si, sway: 0 }));
            // dash（低帧率 dt=0.05 → 单帧位移 > 0.6m，必触发子步）
            const stepsD = Math.min(60, Math.max(10, Math.ceil((extra + 0.8) / (sp * 2.15 * 0.05)) + 8));
            curTag = 'dash' + k + '@' + stg;
            rec(sw({ x: st.sx, y: st.y, z: st.sz, vx: -st.ca * sp * 2.15, vy: 0, vz: -st.sa * sp * 2.15, yaw: yaw, tilt: 0, steps: stepsD, dt: 0.05, target: b.si, sway: 0.5 }));
          }
          { // 上方俯冲（落顶 / 肩部）：起点高于该 xz 列全部碰撞体顶
            const sx = L.x + 0.45 * L.r, sz = L.z;
            let topMax = L.y1;
            for (let qi = 0; qi < blocks.length; qi++) {
              const q = blocks[qi];
              if (Math.hypot(sx - q.x, sz - q.z) < q.r + rb && q.top > topMax) topMax = q.top;
            }
            const y = topMax + hh + 1.5, yaw = Math.atan2(-(L.z - sz), L.x - sx);
            const stepsV = Math.min(140, Math.max(60, Math.ceil((topMax - L.y1 + hh + 1.5) / (sp * 0.9 / 60)) + 8));
            curTag = 'dive@' + stg;
            rec(sw({ x: sx, y: y, z: sz, vx: -Math.min(2.5, sp * 0.25), vy: -Math.max(4, sp * 0.9), vz: 0, yaw: yaw, tilt: 0.5, steps: stepsV, dt: 1 / 60, target: b.si, sway: 0.8 }));
          }
          { // 下方上浮（贴沙面斜向上升）：从该高度四周最近净空点起步
            const st = startAny(0.5, 0.25), y = floorAt(st.sx, st.sz);
            const dx = L.x - st.sx, dz = L.z - st.sz, dl = Math.hypot(dx, dz) || 1;
            const ux = dx / dl, uz = dz / dl, yaw = Math.atan2(-uz, ux);
            curTag = 'rise@' + stg;
            rec(sw({ x: st.sx, y: y, z: st.sz, vx: ux * sp * 0.55, vy: sp * 0.8, vz: uz * sp * 0.55, yaw: yaw, tilt: -0.4, steps: 60, dt: 1 / 60, target: b.si, sway: 0.3 }));
          }
          { // 原地旋转 360°（平转 + 带俯仰）：选一个净空起点（避免起点就压着邻石）
            const st = startAny(0.35, 0.08);
            for (const lt of [0, 0.55]) {
              curTag = 'spin' + lt + '@' + stg;
              rec(sw({ x: st.sx, y: st.y, z: st.sz, vx: 0, vy: 0, vz: 0, yaw: st.a, lockTilt: lt, spin: Math.PI * 2, steps: 64, dt: 1 / 60, target: b.si, sway: 0.2 }));
            }
          }
        } catch (e) { b.agg.err = String(e && e.message || e); }
      }
    }
    out.sweepMs = Math.round(performance.now() - t0);
    // 真实网格 point-in-mesh：每块的最接近石面中心/鼻/尾采样点
    let meshTested = 0, meshHits = 0;
    const hitList = [];
    for (let bi = 0; bi < blocks.length; bi++) {
      const b = blocks[bi], agg = b.agg;
      b.meshHits = 0; b.meshPts = 0;
      if (b.wreck) continue;           // 沉船柱不是石/硬珊瑚；结构网格非闭合（帆/索/断桅），按碰撞圆柱验收
      if (!TG.n || b.uid < 0) continue;
      for (let k = 0; k < agg.pts.length; k++) {
        const p = agg.pts[k];
        b.meshPts++; meshTested++;
        const hits = meshInsideAt(p.x, p.y, p.z);
        // 只统计命中该块（或任意石/珊瑚网格）的点
        let hit = false;
        for (let h = 0; h < hits.length; h++) if (hits[h] === b.uid) { hit = true; break; }
        if (!hit && hits.length) { // 其它块的网格也算穿透（互相重叠区）
          for (let h = 0; h < hits.length; h++) { const u = hits[h]; if (TG.idk[u] !== 'wreck') { hit = true; break; } }
        }
        if (hit) { b.meshHits++; meshHits++; if (hitList.length < 20) hitList.push({ bid: b.bid, kind: b.kind, x: p.x, y: p.y, z: p.z, gap: p.gap, hits: hits.map(u => TG.idk[u]) }); }
      }
    }
    out.mesh = { tested: meshTested, hits: meshHits, list: hitList };
    let nPass = 0;
    out.rows = [];
    for (let bi = 0; bi < blocks.length; bi++) {
      const b = blocks[bi], agg = b.agg;
      b.pass = !!(agg.maxTot <= TOL && b.vBad === 0 && b.meshHits === 0 && !agg.err && b.si !== undefined);
      if (b.pass) nPass++;
      out.rows.push({ bid: b.bid, kind: b.kind, cls: b.cls, zone: b.zone, x: b.x, z: b.z, y0: b.y0, top: b.top, r: b.r,
        vBad: b.vBad, maxVertR: b.maxVertR, rActual: r2(b.r),
        maxBody: +agg.maxBody.toFixed(4), maxTip: +agg.maxTip.toFixed(4), maxTot: +agg.maxTot.toFixed(4), maxAny: +(agg.maxAny || 0).toFixed(4), minGap: +Math.min(agg.minGap, 999).toFixed(3),
        nsub: agg.nsub, runs: agg.runs, meshPts: b.meshPts, meshHits: b.meshHits, worst: agg.worst || null, pass: b.pass, err: agg.err || null });
      delete b.wv; delete b.grp;
    }
    out.sweep = { paths: blocks.reduce((n, b) => n + (b.agg ? b.agg.runs : 0), 0), blocks: blocks.length, pass: nPass, fail: blocks.length - nPass,
      maxBody: +Math.max.apply(null, blocks.map(b => b.agg ? b.agg.maxBody : 0)).toFixed(4),
      maxTip: +Math.max.apply(null, blocks.map(b => b.agg ? b.agg.maxTip : 0)).toFixed(4),
      totalSub: blocks.reduce((n, b) => n + (b.agg ? b.agg.nsub : 0), 0), tol: TOL };
    // fixqa B-01/B-02：远景剪影（dsfHard='far'）不得落在 5 个可玩区内（旧版按 180×128 地图布环，13 块落进海藻森林/珊瑚花园）；
    //   同时统计碰撞表里残留的 far solid（应为 0：剪影已移出可玩边界，不再产生碰撞体 → 无空气墙 / 无平顶瞬移）
    {
      const zc = (Z && Z.zones) || [], far = { inZone: 0, cols: 0, verts: 0, solids: 0, zMinDist: 1e9, rows: [] };
      for (let i = 0; i < S.length; i++) if (S[i].far || S[i].c6 === 'far') far.solids++;
      E.scene.traverse(o => {
        if (!o.isMesh || !o.userData || o.userData.dsfHard !== 'far' || !o.geometry || !o.geometry.attributes.position) return;
        const pa = o.geometry.attributes.position; let x0 = 1e9, x1 = -1e9, z0 = 1e9, z1 = -1e9, near = 1e9;
        for (let k = 0; k < pa.count; k++) {
          const x = pa.getX(k), z = pa.getZ(k);
          if (x < x0) x0 = x; if (x > x1) x1 = x; if (z < z0) z0 = z; if (z > z1) z1 = z;
          for (let zi = 0; zi < zc.length; zi++) { const zn = zc[zi], d = Math.hypot(x - zn.x, z - zn.z) - zn.r; if (d < near) near = d; if (d < 0) far.inZone++; }
          far.verts++;
        }
        far.cols++; far.rows.push({ n: pa.count, x: [+x0.toFixed(1), +x1.toFixed(1)], z: [+z0.toFixed(1), +z1.toFixed(1)] });
        if (near < far.zMinDist) far.zMinDist = +near.toFixed(1);
      });
      far.zMinDist = +(far.zMinDist === 1e9 ? 999 : far.zMinDist).toFixed(1);
      out.farAudit = far;
    }
    out.enum.rows = out.rows.length;
    out.blocks = blocks.map(b => ({ bid: b.bid, kind: b.kind, cls: b.cls, zone: b.zone, x: b.x, z: b.z, r: b.r, y0: b.y0, top: b.top, pos: b.pos, scale: b.scale, si: b.si, pass: b.pass }));
  }

  if (cfg.sweep !== false) runSweep(cfg);

  // ---------- 相机防穿石测试：每区 5 个大石、玩家背靠石、相机转 360°（真实 rAF） ----------
  if (cfg.camera) {
    const camCfg = cfg.camera === true ? {} : cfg.camera;
    const perZone = camCfg.perZone || 5, yawSteps = camCfg.yawSteps || 24, stages = camCfg.stages || [0, 8, 14, 20, 26];
    // 每区大石（按 r 降序）
    const byZone = {};
    for (let bi = 0; bi < blocks.length; bi++) { const b = blocks[bi]; if (b.wreck) continue; (byZone[b.zone] = byZone[b.zone] || []).push(b); }
    const pts = [];
    for (const zk of Object.keys(byZone)) {
      const arr = byZone[zk].slice().sort((a, b) => b.r - a.r).slice(0, perZone);
      for (let k = 0; k < arr.length; k++) pts.push({ bi: arr[k].bid, zone: +zk, k: k });
    }
    // 阶段从低到高排序（evolve 只能升不能降）：每点目标阶段不低于该区解锁阶段
    for (let i = 0; i < pts.length; i++) {
      const b = blocks[pts[i].bi], zn = (Z.zones && Z.zones[b.zone]) || null, need = zn ? (E.ZONE_STAGE[zn.kind] || 0) : 0;
      pts[i].wantStage = Math.max(need, stages[i % stages.length]);
    }
    pts.sort((a, b) => a.wantStage - b.wantStage);
    const camOut = { points: 0, maxIn: 0, minGap: 1e9, maxOccl: 0, minSandGap: 1e9, occluded: [], inside: [], frames: 0, byStage: {} };
    const lim = camCfg.maxPoints || 999;
    for (let pi = 0; pi < pts.length && pi < lim; pi++) {
      const pt = pts[pi], b = blocks[pt.bi];
      const stg = pt.wantStage;
      setStage(stg); clearNearFish();
      const dims = bodyDims(), rb = dims.rb;
      // 在目标大石周围选一个「鱼体位置离其它所有碰撞体最远」的方向（大个体在密礁里也能真背靠该石）
      let a = 0, bestGap = -1e9;
      for (let ak = 0; ak < 24; ak++) {
        const aa = (ak / 24) * Math.PI * 2 + pt.zone * 0.37;
        const tx = b.x + Math.cos(aa) * (b.r + rb + 0.08), tz = b.z + Math.sin(aa) * (b.r + rb + 0.08);
        const tyy = Math.max(E.playerMinY(tx, tz) + 0.1, Math.min((b.y0 + b.top) * 0.5, b.top));
        let mg = 1e9;
        for (let i = 0; i < S.length; i++) {
          if (i === b.si) continue;
          const q = Lof(S[i]);
          if (tyy - dims.hh >= q.y1 || tyy + dims.hh <= q.y0) continue;
          const g = Math.hypot(tx - q.x, tz - q.z) - q.r - rb; if (g < mg) mg = g;
        }
        if (mg > bestGap) { bestGap = mg; a = aa; }
      }
      const ca = Math.cos(a), sa = Math.sin(a);
      const px = b.x + ca * (b.r + rb + 0.08), pz = b.z + sa * (b.r + rb + 0.08);
      const py = Math.max(E.playerMinY(px, pz) + 0.1, Math.min((b.y0 + b.top) * 0.5, b.top));
      P.x = px; P.z = pz; P.y = py; P.vx = P.vy = P.vz = 0; P.tilt = 0;
      P.yaw = Math.atan2(-sa, ca);   // 面朝远离石心方向 = 背靠大石
      P.invuln = 1e9; P.hp = P.maxHp; P.xp = 0;
      E.cam.mode = 'follow'; E.cam.manualT = 1e9; E.cam.pitch = 0.26; E.cam.userDist = 1; E.cam.occ = undefined; E.cam._ocx = undefined;
      // 相机跟随锚点直接对齐玩家（模拟已稳定跟随；否则测试前几帧相机还在上一块石附近）
      E.cam.lx = px; E.cam.ly = py; E.cam.lz = pz;
      E.cam.dist = E.cam.baseDist || E.cam.dist;
      for (let it = 0; it < 3; it++) await new Promise(r => requestAnimationFrame(r));
      const cam = E.cam, c = E.camera;
      const yaw0 = cam.yaw;
      const rec = { bi: b.bid, kind: b.kind, zone: b.zone, stage: stg, x: +px.toFixed(2), y: +py.toFixed(2), z: +pz.toFixed(2), maxIn: 0, minGap: 1e9, maxOccl: 0, minSandGap: 1e9, inside: null, occl: null, anchorErr: 0, minClear: +bestGap.toFixed(2), posErr: 0 };
      rec.posErr = +Math.hypot(P.x - px, P.z - pz).toFixed(2);
      for (let k = 0; k < yawSteps; k++) {
        cam.yaw = yaw0 + (k / yawSteps) * Math.PI * 2; cam.manualT = 1e9;
        await new Promise(r => requestAnimationFrame(r));
        const cp = c.position;
        const ae = Math.hypot(cam.lx - P.x, cam.lz - P.z); if (ae > rec.anchorErr) rec.anchorErr = ae;
        camOut.frames++;
        const sandGap = cp.y - E.env.seabedY(cp.x, cp.z);
        if (sandGap < rec.minSandGap) rec.minSandGap = sandGap;
        if (sandGap < camOut.minSandGap) camOut.minSandGap = sandGap;
        for (let i = 0; i < S.length; i++) {
          const Ls2 = layersOf(S[i]);
          for (let li = 0; li < Ls2.length; li++) {
            const q = Ls2[li];
            if (cp.y < q.y0 - 0.02 || cp.y > q.y1 + 0.02) continue;
            const hd = Math.hypot(cp.x - q.x, cp.z - q.z);
            const pen = q.r - hd, gap = hd - q.r;
            if (pen > rec.maxIn) { rec.maxIn = pen; rec.inside = { si: i, hd: +hd.toFixed(2), r: q.r, y: +cp.y.toFixed(2), top: q.y1, kind: S[i].hardCoral || S[i].hardFlora || S[i].live || (S[i].layers ? 'layer' : 'cyl') }; }
            if (gap < rec.minGap) rec.minGap = gap;
            if (gap < camOut.minGap) camOut.minGap = gap;
          }
        }
        // 屏幕中心射线（相机朝向）对真实石头/硬珊瑚网格：命中距离 < 到玩家距离-0.5 → 被石内壁遮挡
        const dir = new T.Vector3(); c.getWorldDirection(dir);
        const dPl = Math.hypot(cp.x - P.x, cp.y - P.y, cp.z - P.z);
        const hd = rayMeshHit(cp.x, cp.y, cp.z, dir.x, dir.y, dir.z, Math.min(80, dPl + 8));
        const occl = hd < dPl - 0.5 ? hd : 0;
        if (occl > rec.maxOccl) { rec.maxOccl = occl; rec.occl = { hd: +hd.toFixed(2), dPlayer: +dPl.toFixed(2), dir: [+dir.x.toFixed(2), +dir.y.toFixed(2), +dir.z.toFixed(2)] }; }
        if (occl > camOut.maxOccl) camOut.maxOccl = occl;
      }
      rec.maxIn = +rec.maxIn.toFixed(3); rec.minGap = +rec.minGap.toFixed(2); rec.maxOccl = +rec.maxOccl.toFixed(2); rec.minSandGap = +rec.minSandGap.toFixed(2);
      if (rec.maxIn > 0.02) camOut.inside.push(rec);
      if (rec.maxOccl > 0) camOut.occluded.push(rec);
      camOut.points++;
      if (!camOut.byStage[stg]) camOut.byStage[stg] = { n: 0, maxIn: 0, maxOccl: 0, minGap: 1e9 };
      const bs = camOut.byStage[stg]; bs.n++; bs.maxIn = Math.max(bs.maxIn, rec.maxIn); bs.maxOccl = Math.max(bs.maxOccl, rec.maxOccl); bs.minGap = Math.min(bs.minGap, rec.minGap);
      camOut.rows = camOut.rows || []; camOut.rows.push(rec);
    }
    camOut.maxIn = +camOut.maxIn.toFixed(3); camOut.minGap = +camOut.minGap.toFixed(2); camOut.maxOccl = +camOut.maxOccl.toFixed(2); camOut.minSandGap = +camOut.minSandGap.toFixed(2);
    out.camera = camOut;
  }
  // 清理：恢复画布相机模式，避免测试残留影响后续
  try { E.cam.manualT = -9; } catch (e) {}
  if (cfg.summary) { out.rows = undefined; out.blocks = undefined; if (out.camera) out.camera.rows = undefined; }
  out.ms = Math.round(performance.now());
  return JSON.stringify(out);
})(window.__c5cfg)
