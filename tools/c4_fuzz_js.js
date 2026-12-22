(async (cfg) => {
  const E = window.__evo, P = E.player, Z = window.__zones;
  const sleep = (ms) => new Promise(r => setTimeout(r, ms));
  if (!E.game.started) { E.startGame(); await sleep(500); }
  P.invuln = 1e9; P.hp = P.maxHp;
  const rnd = (() => { let a = (cfg.seed || 12345) | 0; return () => { a |= 0; a = a + 0x6D2B79F5 | 0; let t = Math.imul(a ^ a >>> 15, 1 | a); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; }; })();
  const solids = E.solids;

  // ---- 可视硬网格三角形（真实渲染的石头/硬珊瑚；视觉穿透判定：3 向射线奇偶 + 最近面距离） ----
  const TG = { v: [], id: [], grid: new Map(), cell: 4, n: 0, idk: [], uid: 0 };
  function addTriMesh(geo, mat4, kind, uid) {
    const pa = geo && geo.attributes && geo.attributes.position; if (!pa) return;
    const idx = geo.index, ia = idx ? idx.array : null, nt = ia ? (ia.length / 3 | 0) : (pa.count / 3 | 0);
    const a = new THREE.Vector3(), b = new THREE.Vector3(), c = new THREE.Vector3();
    for (let t = 0; t < nt; t++) {
      const i0 = ia ? ia[t * 3] : t * 3, i1 = ia ? ia[t * 3 + 1] : t * 3 + 1, i2 = ia ? ia[t * 3 + 2] : t * 3 + 2;
      a.fromBufferAttribute(pa, i0).applyMatrix4(mat4);
      b.fromBufferAttribute(pa, i1).applyMatrix4(mat4);
      c.fromBufferAttribute(pa, i2).applyMatrix4(mat4);
      const ti = TG.n++, o = ti * 9;
      TG.v[o] = a.x; TG.v[o + 1] = a.y; TG.v[o + 2] = a.z; TG.v[o + 3] = b.x; TG.v[o + 4] = b.y; TG.v[o + 5] = b.z; TG.v[o + 6] = c.x; TG.v[o + 7] = c.y; TG.v[o + 8] = c.z;
      TG.id[ti] = uid;
      const x0 = Math.min(a.x, b.x, c.x), x1 = Math.max(a.x, b.x, c.x), z0 = Math.min(a.z, b.z, c.z), z1 = Math.max(a.z, b.z, c.z);
      const cs = TG.cell;
      for (let ix = Math.floor(x0 / cs); ix <= Math.floor(x1 / cs); ix++) for (let iz = Math.floor(z0 / cs); iz <= Math.floor(z1 / cs); iz++) {
        const k = ix + ',' + iz; let arr = TG.grid.get(k); if (!arr) { arr = []; TG.grid.set(k, arr); } arr.push(ti);
      }
    }
  }
  function newUid(kind) { const u = TG.uid++; TG.idk[u] = kind; return u; }
  (function buildTriGrid() {
    const _m = new THREE.Matrix4(), _p = new THREE.Vector3(), _q = new THREE.Quaternion(), _s = new THREE.Vector3();
    E.scene.traverse(o => {
      const eg = o.userData && o.userData.envGlb;
      if (o.isInstancedMesh) {
        const mn = (o.material && o.material.name) || '';
        if (typeof eg === 'string' && /^reef_rock_/.test(eg)) {
          for (let i = 0; i < o.count; i++) { o.getMatrixAt(i, _m); _m.decompose(_p, _q, _s); if (Math.max(_s.x, _s.y, _s.z) < 0.05) continue; _m.premultiply(o.matrixWorld); addTriMesh(o.geometry, _m, eg, newUid(eg)); }
        } else if (/^flora_coral_(branch|brain|table|tube)$/.test(mn)) {
          for (let i = 0; i < o.count; i++) { o.getMatrixAt(i, _m); _m.decompose(_p, _q, _s); if (Math.max(_s.x, _s.y, _s.z) < 0.05) continue; if (Math.max(_s.x, _s.z) < 0.6) continue; _m.premultiply(o.matrixWorld); addTriMesh(o.geometry, _m, mn.slice(12), newUid(mn.slice(12))); }
        } else if (mn === 'flora_rock') {
          for (let i = 0; i < o.count; i++) { o.getMatrixAt(i, _m); _m.decompose(_p, _q, _s); if (Math.max(_s.x, _s.y, _s.z) < 0.05) continue; if (Math.max(_s.x, _s.z) < 0.5) continue; _m.premultiply(o.matrixWorld); addTriMesh(o.geometry, _m, 'flora_rock', newUid('flora_rock')); }
        }
      } else if (eg === 'staghorn' || eg === 'brain' || eg === 'table' || eg === 'seafan' || eg === 'rock_a' || eg === 'rock_b') {
        o.updateMatrixWorld(true);
        const uid = newUid(eg), meshes = []; o.traverse(mm => { if (mm.isMesh && mm.geometry) meshes.push(mm); });
        for (const mm of meshes) addTriMesh(mm.geometry, mm.matrixWorld, eg, uid);
      }
    });
  })();
  function rayOdd(px, py, pz, dx, dy, dz, maxT) {
    const cs = TG.cell, seen = new Set(), cnt = new Map();
    let cx = px, cz = pz;
    for (let t = 0; t <= maxT; t += cs * 0.45) {
      const x = px + dx * t, z = pz + dz * t;
      const key = Math.floor(x / cs) + ',' + Math.floor(z / cs);
      const arr = TG.grid.get(key);
      if (arr) for (let k = 0; k < arr.length; k++) {
        const ti = arr[k]; if (seen.has(ti)) continue; seen.add(ti);
        const o = ti * 9;
        const ax = TG.v[o], ay = TG.v[o + 1], az = TG.v[o + 2], bx = TG.v[o + 3], by = TG.v[o + 4], bz = TG.v[o + 5], cx2 = TG.v[o + 6], cy2 = TG.v[o + 7], cz2 = TG.v[o + 8];
        const e1x = bx - ax, e1y = by - ay, e1z = bz - az, e2x = cx2 - ax, e2y = cy2 - ay, e2z = cz2 - az;
        const hx = dy * e2z - dz * e2y, hy = dz * e2x - dx * e2z, hz = dx * e2y - dy * e2x;
        const det = e1x * hx + e1y * hy + e1z * hz; if (Math.abs(det) < 1e-9) continue;
        const inv = 1 / det, sx = px - ax, sy = py - ay, sz = pz - az;
        const u = (sx * hx + sy * hy + sz * hz) * inv; if (u < -1e-4 || u > 1.0001) continue;
        const qx = sy * e1z - sz * e1y, qy = sz * e1x - sx * e1z, qz = sx * e1y - sy * e1x;
        const v = (dx * qx + dy * qy + dz * qz) * inv; if (v < -1e-4 || u + v > 1.0001) continue;
        const tt = (e2x * qx + e2y * qy + e2z * qz) * inv; if (tt > 0.02 && tt < maxT) {
          const uid = TG.id[ti]; let c = cnt.get(uid); if (!c) { c = { n: 0, t: tt }; cnt.set(uid, c); } c.n++; if (tt < c.t) c.t = tt;
        }
      }
    }
    const odd = [];
    cnt.forEach((c, uid) => { if (c.n & 1) odd.push(uid); });
    return odd;
  }
  let _visKind = '';
  function visDepthAt(px, py, pz) {
    if (!(TG.n > 0)) return 0;
    const cs = TG.cell;
    // nearest triangle distance (any side) within 2m; if none → not near surface
    let dmin = 1e9;
    const ix0 = Math.floor((px - 1.5) / cs), ix1 = Math.floor((px + 1.5) / cs), iz0 = Math.floor((pz - 1.5) / cs), iz1 = Math.floor((pz + 1.5) / cs);
    for (let ix = ix0; ix <= ix1; ix++) for (let iz = iz0; iz <= iz1; iz++) {
      const arr = TG.grid.get(ix + ',' + iz); if (!arr) continue;
      for (let k = 0; k < arr.length; k++) {
        const o = arr[k] * 9;
        const ax = TG.v[o], ay = TG.v[o + 1], az = TG.v[o + 2], bx = TG.v[o + 3], by = TG.v[o + 4], bz = TG.v[o + 5], cx = TG.v[o + 6], cy = TG.v[o + 7], cz = TG.v[o + 8];
        if (py > Math.max(ay, by, cy) + 2 || py < Math.min(ay, by, cy) - 2) continue;
        const abx = bx - ax, aby = by - ay, abz = bz - az, acx = cx - ax, acy = cy - ay, acz = cz - az;
        const apx = px - ax, apy = py - ay, apz = pz - az;
        const d1 = abx * apx + aby * apy + abz * apz, d2 = acx * apx + acy * apy + acz * apz;
        let qx, qy, qz;
        if (d1 <= 0 && d2 <= 0) { qx = ax; qy = ay; qz = az; }
        else {
          const bpx = px - bx, bpy = py - by, bpz = pz - bz;
          const d3 = abx * bpx + aby * bpy + abz * bpz, d4 = acx * bpx + acy * bpy + acz * bpz;
          if (d3 >= 0 && d4 <= d3) { qx = bx; qy = by; qz = bz; }
          else {
            const vc = d1 * d4 - d3 * d2;
            if (vc <= 0 && d1 >= 0 && d3 <= 0) { const v = d1 / (d1 - d3); qx = ax + abx * v; qy = ay + aby * v; qz = az + abz * v; }
            else {
              const cpx = px - cx, cpy = py - cy, cpz = pz - cz;
              const d5 = abx * cpx + aby * cpy + abz * cpz, d6 = acx * cpx + acy * cpy + acz * cpz;
              if (d6 >= 0 && d5 <= d6) { qx = cx; qy = cy; qz = cz; }
              else {
                const vb = d5 * d2 - d1 * d6;
                if (vb <= 0 && d2 >= 0 && d6 <= 0) { const w = d2 / (d2 - d6); qx = ax + acx * w; qy = ay + acy * w; qz = az + acz * w; }
                else {
                  const va = d3 * d6 - d5 * d4;
                  if (va <= 0 && (d4 - d3) >= 0 && (d5 - d6) >= 0) { const w = (d4 - d3) / ((d4 - d3) + (d5 - d6)); qx = bx + (cx - bx) * w; qy = by + (cy - by) * w; qz = bz + (cz - bz) * w; }
                  else { const den = 1 / (va + vb + vc); const v = vb * den, w = vc * den; qx = ax + abx * v + acx * w; qy = ay + aby * v + acy * w; qz = az + abz * v + acz * w; }
                }
              }
            }
          }
        }
        const dx = px - qx, dy = py - qy, dz = pz - qz, d2p = dx * dx + dy * dy + dz * dz;
        if (d2p < dmin) dmin = d2p;
      }
    }
    dmin = Math.sqrt(dmin);
    if (dmin > 1.5) { _visKind = ''; return 0; }
    const dirs = [[0.31, 0.90, 0.30], [-0.52, 0.78, 0.35], [0.15, 0.85, -0.5]];
    const votes = new Map();
    for (let q = 0; q < dirs.length; q++) {
      const d = dirs[q], l = Math.hypot(d[0], d[1], d[2]);
      const odd = rayOdd(px, py, pz, d[0] / l, d[1] / l, d[2] / l, 26);
      for (const uid of odd) votes.set(uid, (votes.get(uid) || 0) + 1);
    }
    let bestUid = -1, bv = 0;
    votes.forEach((v, uid) => { if (v > bv) { bv = v; bestUid = uid; } });
    if (bv >= 2) { _visKind = TG.idk[bestUid] || ''; return Math.max(0.02, dmin); }
    _visKind = ''; return 0;
  }
  function layersOf(s) { return (s.layers && s.layers.length) ? s.layers : [{ x: s.x, z: s.z, y0: (s.y0 !== undefined ? s.y0 : -1e9), y1: (s.top !== undefined ? s.top : 1e9), r: s.r }]; }
  // outer 2D distance to a solid (min over layers)
  function solidDist2D(s, x, z) { let best = 1e9; const Ls = layersOf(s); for (let k = 0; k < Ls.length; k++) { const L = Ls[k]; const d = Math.hypot(x - L.x, z - L.z) - L.r; if (d < best) best = d; } return best; }
  function bodyDims() {
    const f = P.f;
    const sc = (f && f.scale) || 1;
    const H = (f && f.parts && f.parts.H) ? f.parts.H * sc : P.len * 0.4;
    const Lloc = (f && f.parts && f.parts.len) ? f.parts.len : ((f && f.len) || P.len / sc);
    const Hloc = (f && f.parts && f.parts.H) ? f.parts.H : ((f && f.len)|| P.len/sc) * 0.4;
    const Wloc = (f && f.parts && f.parts.W) ? f.parts.W : Lloc * 0.25;
    return { rb: P.len * 0.46, hh: H * 0.5, Lloc: Lloc, Hloc: Hloc, Wloc: Wloc, sc: sc };
  }
  function solidPen(x, y, z, rb, hh) {
    let mp = 0, who = null;
    for (let i = 0; i < solids.length; i++) {
      const s = solids[i];
      if (Math.abs(s.x - x) > rb + (s.r || 0) + 6 || Math.abs(s.z - z) > rb + (s.r || 0) + 6) continue;
      const Ls = layersOf(s);
      for (let k = 0; k < Ls.length; k++) {
        const L = Ls[k];
        if (y - hh >= L.y1 || y + hh <= L.y0) continue;
        const p = L.r + rb - Math.hypot(x - L.x, z - L.z);
        if (p > mp) { mp = p; who = { i: i, k: k, x: +L.x.toFixed(1), z: +L.z.toFixed(1), r: +L.r.toFixed(2), y0: +L.y0.toFixed(1), y1: +L.y1.toFixed(1), hard: s.hardCoral || s.hardFlora || (s.layers && s.layers.length ? 'layers' : 'cyl') }; }
      }
    }
    return { pen: mp, who: who };
  }
  // rendered root tips (captures r7 lunge offset)
  const _v = new THREE.Vector3();
  function rootPoint(lx, ly, lz) {
    const f = P.f; _v.set(lx, ly, lz);
    if (f && f.root) f.root.localToWorld(_v); else _v.set(P.x + lx, P.y + ly, P.z + lz);
    return _v;
  }
  function tipPen(dims) {
    // rendered root tips (captures r7 lunge root offset) + shader head stretch 0.15*bu.x*L
    const f = P.f, L = P.len, tr = 0.04 * P.len;
    const bu = (f && f.glb && f.glb.wave && f.glb.wave.bite) ? f.glb.wave.bite.value.x : 0;
    const pts = [[0.5 * dims.Lloc, 0, 0], [-0.5 * dims.Lloc, 0, 0]];
    let mp = 0, who = null;
    if (f && f.root) f.root.updateMatrixWorld(true);
    for (let q = 0; q < pts.length; q++) {
      const w = rootPoint(pts[q][0], pts[q][1], pts[q][2]);
      const r = solidPen(w.x, w.y, w.z, tr, tr);
      if (r.pen > mp) { mp = r.pen; who = Object.assign({ pt: q === 0 ? 'nose' : 'tail', wx: +w.x.toFixed(2), wy: +w.y.toFixed(2), wz: +w.z.toFixed(2) }, r.who || {}); }
    }
    if (Math.abs(bu) > 1e-3 && f && f.root) {
      const ax = new THREE.Vector3(1, 0, 0).applyQuaternion(f.root.quaternion);
      const ext = 0.5 * L + 0.15 * bu * L;
      const ex = f.root.position.x + ax.x * ext, ey = f.root.position.y + ax.y * ext, ez = f.root.position.z + ax.z * ext;
      const r = solidPen(ex, ey, ez, tr, tr);
      if (r.pen > mp) { mp = r.pen; who = Object.assign({ pt: 'lunge-ext', wx: +ex.toFixed(2), wy: +ey.toFixed(2), wz: +ez.toFixed(2) }, r.who || {}); }
      const rt = solidPen(f.root.position.x - ax.x * 0.5 * L, f.root.position.y - ax.y * 0.5 * L, f.root.position.z - ax.z * 0.5 * L, tr, tr);
      if (rt.pen > mp) { mp = rt.pen; who = Object.assign({ pt: 'tail2' }, rt.who || {}); }
    }
    return { pen: mp, who: who };
  }
  function visPen(dims) {
    const f = P.f; if (!f || !f.root) return { pen: 0, who: null };
    const L = dims.Lloc, H = dims.Hloc, W = dims.Wloc;
    const pts = [[0.5 * L, 0, 0], [0.32 * L, 0.18 * H, 0], [0, 0, 0], [-0.32 * L, 0, 0], [-0.5 * L, 0, 0], [0.10 * L, 0.44 * H, 0], [0.10 * L, -0.44 * H, 0], [0, 0, 0.36 * W], [0, 0, -0.36 * W]];
    let mp = 0, who = null;
    for (let q = 0; q < pts.length; q++) {
      const w = rootPoint(pts[q][0], pts[q][1], pts[q][2]);
      const d = visDepthAt(w.x, w.y, w.z);
      if (d > mp) { mp = d; who = { hard: 'mesh', kind: _visKind, x: +w.x.toFixed(1), y: +w.y.toFixed(1), z: +w.z.toFixed(1) }; }
    }
    return { pen: mp, who: who };
  }
  function pickPoint(zn) {
    for (let t = 0; t < 400; t++) {
      const a = rnd() * 6.2832, d = Math.sqrt(rnd()) * zn.r * 0.95;
      const x = zn.x + Math.cos(a) * d, z = zn.z + Math.sin(a) * d;
      if (Math.abs(x) > E.WORLD.halfW - 3 || Math.abs(z) > E.WORLD.halfD - 3) continue;
      let dmin = 1e9;
      for (let i = 0; i < solids.length; i++) {
        const s = solids[i];
        if (Math.abs(s.x - x) > 40 || Math.abs(s.z - z) > 40) continue;
        const dd = solidDist2D(s, x, z);
        if (dd < dmin) dmin = dd;
      }
      if (dmin >= 3 && dmin <= 10) return { x: x, z: z, dist: dmin };
    }
    return null;
  }
  function dispatch(k, down) {
    window.dispatchEvent(new KeyboardEvent(down ? 'keydown' : 'keyup', { key: k, code: k === ' ' ? 'Space' : 'Key' + k.toUpperCase(), bubbles: true }));
  }
  const KEYS = ['w', 's', 'a', 'd', 'q', 'e'];
  const held = {};
  function releaseAll() { for (const k of KEYS) if (held[k]) { dispatch(k, false); held[k] = false; } }
  function clearNearFish() {
    try {
      const list = E.fishSys.list.slice();
      for (const f of list) {
        if (f === P.f) continue;
        if (Math.hypot(f.x - P.x, f.z - P.z) < 70) E.fishSys.remove(f);
      }
    } catch (e) {}
  }
  function setStage(st) {
    while (P.stage < st) { E.evolve(); }
    P.invuln = 1e9; P.hp = P.maxHp;
  }
  const out = { events: [], points: [], cfg: cfg };
  const zones = Z.zones;
  const zlist = cfg.zones || [0, 1, 2, 3, 4];
  const stages = cfg.stages || [0, 8, 14, 20, 26];
  const perZone = cfg.perZone || 30, holdMs = cfg.holdMs || 4000;
  // group points by stage so we evolve only a few times
  const plan = [];
  for (let si = 0; si < stages.length; si++) for (let zi = 0; zi < zlist.length; zi++) for (let k = 0; k < Math.ceil(perZone / stages.length); k++) plan.push({ stage: stages[si], zi: zlist[zi], k: k });
  // shuffle within each stage to avoid zone locality bias
  let curStage = -1;
  const t0all = performance.now();
  for (let pi = 0; pi < plan.length; pi++) {
    const it = plan[pi];
    if (it.stage !== curStage) { setStage(it.stage); curStage = it.stage; }
    P.xp = 0;
    const zn = zones[it.zi];
    const pt = pickPoint(zn);
    if (!pt) { out.points.push({ zone: it.zi, stage: curStage, err: 'no point' }); continue; }
    // teleport
    clearNearFish();
    P.x = pt.x; P.z = pt.z;
    const floor = E.playerMinY(P.x, P.z);
    const yMax = E.WORLD.yMax - 2;
    const y = Math.min(yMax, floor + 0.1 + rnd() * Math.max(2, Math.min(10, 6 + rnd() * 6)));
    P.y = y;
    P.vx = P.vy = P.vz = 0; P.yaw = rnd() * 6.2832; P.stamina = 100; P.dashT = 0; P.dashCd = 0;
    P.invuln = 1e9; P.hp = P.maxHp;
    P.tilt = 0;
    // settle 1 frame so root sync
    await new Promise(r => requestAnimationFrame(r));
    const dims = bodyDims();
    const rec = { zone: it.zi, stage: curStage, len: +P.len.toFixed(2), x0: +P.x.toFixed(2), y0: +P.y.toFixed(2), z0: +P.z.toFixed(2), dist: +pt.dist.toFixed(2), rb: +dims.rb.toFixed(2), hh: +dims.hh.toFixed(2) };
    let maxPen = 0, maxTip = 0, maxVis = 0, maxTot = 0, nframe = 0, badFrames = 0, worst = null, maxY = -1e9, minY = 1e9, moved = 0;
    const sx = P.x, sy = P.y, sz = P.z;
    const t0 = performance.now();
    let nextKeyT = 0, keyInt = 220 + rnd() * 300;
    let f0 = null;
    const sample = () => {
      const d = bodyDims();
      const cp = solidPen(P.x, P.y, P.z, d.rb, d.hh);
      const tp = tipPen(d);
      const vp = visPen(d);
      const tot = Math.max(cp.pen, tp.pen, vp.pen);
      nframe++;
      if (cp.pen > maxPen) maxPen = cp.pen;
      if (tp.pen > maxTip) maxTip = tp.pen;
      if (vp.pen > maxVis) maxVis = vp.pen;
      if (tot > maxTot) { maxTot = tot; worst = { t: Math.round(performance.now() - t0), px: +P.x.toFixed(2), py: +P.y.toFixed(2), pz: +P.z.toFixed(2), yaw: +P.yaw.toFixed(2), body: +cp.pen.toFixed(2), tip: +tp.pen.toFixed(2), vis: +vp.pen.toFixed(2), who: cp.who || tp.who || vp.who, keys: Object.keys(held).filter(k => held[k]).join('') }; }
      if (tot > 0.02) {
        badFrames++;
        if (out.events.length < 400) out.events.push({ z: it.zi, stage: curStage, pi: pi, t: Math.round(performance.now() - t0), px: +P.x.toFixed(2), py: +P.y.toFixed(2), pz: +P.z.toFixed(2), body: +cp.pen.toFixed(2), tip: +tp.pen.toFixed(2), vis: +vp.pen.toFixed(2), who: cp.who || tp.who || vp.who, keys: Object.keys(held).filter(k => held[k]).join('') });
      }
      if (P.y > maxY) maxY = P.y; if (P.y < minY) minY = P.y;
      const mv = Math.hypot(P.x - sx, P.y - sy, P.z - sz); if (mv > moved) moved = mv;
    };
    const loop = () => {
      if (performance.now() - t0 >= holdMs) { done = true; return; }
      sample();
      const tn = performance.now() - t0;
      if (tn >= nextKeyT) {
        nextKeyT = tn + keyInt; keyInt = 180 + rnd() * 340;
        releaseAll();
        const r = rnd();
        if (r < 0.72) { held.w = true; }
        if (r > 0.9) { held.s = true; }
        if (rnd() < 0.42) { if (rnd() < 0.5) held.q = true; else held.e = true; }
        if (rnd() < 0.38) { if (rnd() < 0.5) held.a = true; else held.d = true; }
        for (const k of KEYS) if (held[k]) dispatch(k, true);
        if (rnd() < 0.16) { P.stamina = 100; if (P.dashCd <= 0) { dispatch(' ', true); setTimeout(() => dispatch(' ', false), 40); } }
        P.invuln = 1e9; P.xp = 0; P.hp = P.maxHp;
        if (rnd() < 0.25) clearNearFish();
        if (cfg.bite !== false && P.f && rnd() < 0.45) P.f._biteT = 0.66;
      }
      requestAnimationFrame(loop);
    };
    let done = false;
    requestAnimationFrame(loop);
    while (!done) await sleep(30);
    releaseAll();
    rec.maxPen = +maxPen.toFixed(3); rec.maxTip = +maxTip.toFixed(3); rec.maxVis = +maxVis.toFixed(3); rec.maxTot = +maxTot.toFixed(3);
    rec.frames = nframe; rec.badFrames = badFrames; rec.worst = worst; rec.moved = +moved.toFixed(1);
    rec.yRange = [+minY.toFixed(1), +maxY.toFixed(1)];
    rec.end = [+P.x.toFixed(1), +P.y.toFixed(1), +P.z.toFixed(1)];
    out.points.push(rec);
    await sleep(20);
  }
  out.ms = Math.round(performance.now() - t0all);
  out.pointsN = out.points.length;
  out.badPoints = out.points.filter(p => p.badFrames > 0).length;
  out.maxPen = Math.max.apply(null, out.points.map(p => p.maxTot || 0));
  out.tri = TG.n; out.triGrid = TG.grid.size;
  out.errs = (window.__errs || []).slice(0, 5);
  return JSON.stringify(out);
})(window.__fuzzCfg)
