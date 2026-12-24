/* surface_audit_js.js —— 全场景静态装饰贴地审计（v7.6 · WORLD-013）
 *
 * 覆盖 ground_audit（WORLD-012）之外的全部静态装饰：env 合并网格（硬珊瑚/海葵/海胆/海星/藻斑/海扇/海带/海草/前景剪影海带/礁石）、
 * glowWorld 合并网格（海带叶 / 发光珊瑚 / 水晶 / 礁石装饰：珊瑚·海扇·管海绵·苔藓·海草）、zones flora 实例（rock 不计）。
 * 每个「部件」= env.js mergeParts/addBlade 记录的顶点区间（geometry.userData.parts），探针从合并缓冲里取真实世界顶点：
 *   · 底部环：y <= minY + max(0.012, 3% 高度) 的顶点 → 环心+最大水平半径 R；
 *   · 9 点：环心 + 8 方位；每点取该方位上底部环顶点的真实 y（无则 minY）→ gap = y − 支撑面高度(x,z)；
 *   · 支撑面 = max(沙面 sandH(x,z), 石面)：石面取自 E.solids —— zones/glb 多层圆柱（layers 取 y1<=底+0.35 的覆盖层顶）、
 *     旧 {x,z,r,top} 圆柱；rockDecor 另有锚定椭球（rk=[cx,cy,cz,rx,ry,rz,si]，env 装饰时所用的石面近似）→ 取椭球面高。
 *   · maxGap = max(9 点 gap)；> gap 阈值(0.06m) 记悬浮；root 类（海带/海草/海扇，k 末段含 kelp/grass/fan）另要求 maxGap <= -0.045
 *     （根必须插入沙面/石面 ≥0.05m）。
 * 返回 JSON 字符串。cfg: window.__surfCfg = { gap: 0.06, all: false, only: '' }
 */
(async () => {
  const E = window.__evo, sleep = (ms) => new Promise(r => setTimeout(r, ms));
  const cfg = window.__surfCfg || {};
  const TH = cfg.gap !== undefined ? cfg.gap : 0.06;
  const ROOT_SINK = 0.045;                 // root 类 maxGap 必须 <= -0.045（实际下压 ≥0.05 + 余量）
  const STONE_TOL = 0.35;                  // 只把「底以下 0.35m 内」的石面当支撑（防旁边高石把贴地物遮成不悬浮）
  if (!E.game.started) { E.startGame(); await sleep(500); }
  const sb = (x, z) => E.env.seabedY(x, z);
  const SOLIDS = E.solids || [];
  const out = { errors: [], byKind: {}, total: 0, float: 0, rootBad: 0, meshes: [], list: [], worst: [] };

  // ---- 沙面基准自检：射线 vs env.seabedY（与 WORLD-012 同口径，防基准漂移）----
  {
    let sand = null;
    E.scene.traverse(o => {
      if (sand || !o.isMesh || o.isInstancedMesh || !o.geometry || !o.geometry.attributes || !o.geometry.attributes.position) return;
      if (o.parent && o.parent.name === 'reefwater') return;
      if (o.geometry.attributes.position.count < 3000) return;
      if (!o.geometry.boundingBox) o.geometry.computeBoundingBox();
      const bb = o.geometry.boundingBox;
      if (bb.max.y < 0 && bb.max.x - bb.min.x > 300 && bb.max.z - bb.min.z > 200) sand = o;
    });
    const rc = new THREE.Raycaster(), down = new THREE.Vector3(0, -1, 0);
    let maxd = 0, n = 0;
    for (let i = 0; i < 60; i++) {
      const x = ((i * 37.7) % 320) - 160, z = ((i * 53.1) % 230) - 115;
      rc.set(new THREE.Vector3(x, 20, z), down);
      const h = sand ? rc.intersectObject(sand, false) : [];
      if (!h.length) continue;
      const dd = Math.abs(sb(x, z) - h[0].point.y); if (dd > maxd) maxd = dd; n++;
    }
    out.sand = { n: n, maxDiff: +maxd.toFixed(4) };
  }
  // ---- 石面支撑高度：layers 多层圆柱 + 旧 {x,z,r,top}；far 剪影不计 ----
  const _sd = {};
  // 支撑面口径：zones/glb 多层圆柱（layers，实测轮廓）；env 硬珊瑚/水晶圆柱的 top 含 +0.47 余量 → 减掉；
  //   far 外海剪影（装饰，不贴沙）不作支撑；沉船体不作支撑。
  const topOf = (s) => (s.envCoral || s.crystal) ? (s.top || 0) - 0.47 : (s.top || 0);
  function stoneAt(x, z, yRef, tol) {
    const TL = tol === undefined ? STONE_TOL : tol;
    let best = -1e9, bi = -1;
    for (let i = 0; i < SOLIDS.length; i++) {
      const s = SOLIDS[i];
      if (s.far || s.wreck || s.ship) continue;
      const dx = x - s.x, dz = z - s.z, rr0 = s.r || 0;
      if (dx * dx + dz * dz > (rr0 + 5) * (rr0 + 5)) continue;
      if (s.layers) {
        for (let l = 0; l < s.layers.length; l++) {
          const L = s.layers[l];
          if (L.y1 > yRef + TL) continue;
          const ddx = x - L.x, ddz = z - L.z;
          if (ddx * ddx + ddz * ddz <= L.r * L.r && L.y1 > best) { best = L.y1; bi = i; }
        }
      } else {
        const tp = topOf(s);
        if (tp > yRef + TL) continue;
        if (dx * dx + dz * dz <= rr0 * rr0 && tp > best) { best = tp; bi = i; }
      }
    }
    _sd.i = bi; return best;
  }
  // ---- 锚定椭球面高（rockDecor rk） ----
  function ellipAt(rk, x, z) {
    if (!rk) return -1e9;
    const dx = (x - rk[0]) / rk[3], dz = (z - rk[2]) / rk[5];
    const q = 1 - dx * dx - dz * dz;
    if (q <= 0) return -1e9;
    return rk[1] + rk[4] * Math.sqrt(q);
  }

  const isRootKind = (k) => /(^|\.)(kelp|fgkelp|grass|fan|seagrass)$/.test(k) || /kelp|grass|fan/.test(k.split('.').pop());
  out.byAnchor = {};
  function addKind(k) { return out.byKind[k] || (out.byKind[k] = { n: 0, float: 0, rootBad: 0, maxGap: -1e9, minGap: 1e9, maxGapStone: -1e9, sumGap: 0, root: isRootKind(k) }); }

  // ---- 每个部件的底部 9 点评估（世界顶点） ----
  const V = [];
  function evalPart(k, pos, i0, n, rk, meshLabel, stoneTol) {
    // 1) minY/maxY + 收集底部环顶点
    let minY = 1e9, maxY = -1e9;
    for (let i = i0; i < i0 + n; i++) {
      const y = pos[i * 3 + 1];
      if (y < minY) minY = y; if (y > maxY) maxY = y;
    }
    const h = maxY - minY;
    if (h < 0.02) return null;
    const band = Math.max(0.012, 0.03 * h), yb = minY + band;
    let x0 = 1e9, x1 = -1e9, z0 = 1e9, z1 = -1e9, cnt = 0;
    for (let i = i0; i < i0 + n; i++) {
      if (pos[i * 3 + 1] > yb) continue;
      const x = pos[i * 3], z = pos[i * 3 + 2];
      if (x < x0) x0 = x; if (x > x1) x1 = x; if (z < z0) z0 = z; if (z > z1) z1 = z; cnt++;
    }
    if (!cnt) return null;
    const cx = (x0 + x1) / 2, cz = (z0 + z1) / 2;
    let R = 0;
    for (let i = i0; i < i0 + n; i++) {
      if (pos[i * 3 + 1] > yb) continue;
      const d = Math.hypot(pos[i * 3] - cx, pos[i * 3 + 2] - cz); if (d > R) R = d;
    }
    // 2) 9 点
    let maxGap = -1e9, minGap = 1e9, cGap = 0, maxGapStone = -1e9, si = -1, onStone = false;
    for (let k9 = 0; k9 < 9; k9++) {
      const a = (k9 - 1) * Math.PI / 4, ca = Math.cos(a), sa = Math.sin(a);
      const sx = cx + (k9 ? ca * R : 0), sz = cz + (k9 ? sa * R : 0);
      // 该方位上底部环顶点的真实 y（找方位最接近的环顶点）
      let y = minY, bestDot = -2;
      if (k9) {
        for (let i = i0; i < i0 + n; i++) {
          const vy = pos[i * 3 + 1]; if (vy > yb) continue;
          const dx = pos[i * 3] - cx, dz = pos[i * 3 + 2] - cz, dl = Math.hypot(dx, dz);
          if (dl < R * 0.35) continue;
          const dot = (dx * ca + dz * sa) / (dl || 1);
          if (dot > bestDot) { bestDot = dot; y = vy; }
        }
        if (bestDot < 0.5) y = minY;
      }
      const sand = sb(sx, sz);
      const ell = ellipAt(rk, sx, sz);
      const st = stoneAt(sx, sz, Math.max(y, minY), stoneTol);
      const sup = Math.max(sand, ell, st);
      const g = y - sup;
      if (g > maxGap) maxGap = g; if (g < minGap) minGap = g;
      if (k9 === 0) cGap = y - sand;
      const gs = y - Math.max(sand, st);
      if (gs > maxGapStone) maxGapStone = gs;
      if (ell > -1e8 || st > sand + 0.02) onStone = true;
      si = _sd.i;
    }
    return { cx: cx, cz: cz, R: R, h: h, maxGap: maxGap, minGap: minGap, cGap: cGap, maxGapStone: maxGapStone, onStone: onStone, si: si };
  }

  const MESHES = [];
  E.scene.traverse(o => {
    if (o.isMesh && o.geometry && o.geometry.userData && o.geometry.userData.parts && o.geometry.userData.parts.length) MESHES.push(o);
  });
  const only = cfg.only || '';
  for (const m of MESHES) {
    const parts = m.geometry.userData.parts;
    const pos = m.geometry.attributes.position.array;
    m.updateMatrixWorld(true);
    const idm = Math.abs(m.matrixWorld.elements[0] - 1) < 1e-6 && Math.abs(m.matrixWorld.elements[5] - 1) < 1e-6 && Math.abs(m.matrixWorld.elements[10] - 1) < 1e-6 && m.matrixWorld.elements[12] === 0 && m.matrixWorld.elements[13] === 0 && m.matrixWorld.elements[14] === 0;
    if (!idm) continue;      // 仅世界=本地 的合并网格（env / glowWorld 都是 scene 直挂）
    let nf = 0;
    for (let pi = 0; pi < parts.length; pi++) {
      const p = parts[pi], k = p.k || 'unknown';
      if (only && k.indexOf(only) < 0) continue;
      const r = evalPart(k, pos, p.i0, p.n, p.rk || null, m.userData ? m.userData.label : '', p.on === 'cover' ? 2.5 : undefined);
      if (!r) continue;
      const s = addKind(k); s.n++;
      out.total++;
      { const ak = p.ac || (p.rk ? (p.rk[7] || 'rock') : (p.k || '').split('.')[0]);
        const aa = out.byAnchor[ak] || (out.byAnchor[ak] = { n: 0, float: 0, maxGap: -1e9 });
        aa.n++; if (r.maxGap > aa.maxGap) aa.maxGap = r.maxGap; if (r.maxGap > TH) aa.float++; }
      const root = !!p.rt || isRootKind(k);
      const bad = r.maxGap > TH, rbad = root && r.maxGap > -ROOT_SINK;
      if (r.maxGap > s.maxGap) s.maxGap = r.maxGap; if (r.minGap < s.minGap) s.minGap = r.minGap;
      if (r.maxGapStone > s.maxGapStone) s.maxGapStone = r.maxGapStone;
      s.sumGap += r.maxGap;
      const rec = { k: k, x: +r.cx.toFixed(2), z: +r.cz.toFixed(2), R: +r.R.toFixed(2), h: +r.h.toFixed(2), maxGap: +r.maxGap.toFixed(3), cGap: +r.cGap.toFixed(3), stone: +r.maxGapStone.toFixed(3), onS: r.onStone, si: p.rk ? p.rk[6] : -1, ac: p.ac || (p.rk ? p.rk[7] || 'rock' : ''), soi: p.rk ? p.rk[8] : -1, t: p.t !== undefined ? p.t : -1, rt: p.rt ? 1 : 0 };
      if (bad) { out.float++; s.float++; nf++; if (out.list.length < 500) out.list.push(rec); }
      if (rbad) { out.rootBad++; s.rootBad++; if (!bad && out.list.length < 500) out.list.push(rec); }
      if (cfg.all) (out.all || (out.all = [])).push(rec);
      if (out.worst.length < 30 || r.maxGap > out.worst[out.worst.length - 1].maxGap) {
        out.worst.push(rec); out.worst.sort((a, b) => b.maxGap - a.maxGap); if (out.worst.length > 30) out.worst.pop();
      }
    }
    out.meshes.push({ verts: m.geometry.attributes.position.count, parts: parts.length, float: nf, ud: Object.keys(m.userData || {}) });
  }
  // ---------- 3) zones 实例：flora InstancedMesh（kelp / coral.*）与 glb 珊瑚（staghorn/brain/seafan/table）----------
  //    与 WORLD-012（ground_audit）同口径的本地底部环 9 点 × 实例矩阵；支撑面含石面（layers）。
  //    单独归到 zone.* 类（WORLD-012 已断言 maxGap<=0.06；这里复核在被石面「抬高」判定下仍为 0 悬浮）。
  const _ringCache = new Map();
  function ringOfPa(pa) {
    let r = _ringCache.get(pa); if (r) return r;
    const n = pa.count; let y0 = 1e9, y1 = -1e9;
    for (let i = 0; i < n; i++) { const y = pa.getY(i); if (y < y0) y0 = y; if (y > y1) y1 = y; }
    const yb = y0 + Math.max(0.012, 0.03 * (y1 - y0));
    let x0 = 1e9, x1 = -1e9, z0 = 1e9, z1 = -1e9;
    for (let i = 0; i < n; i++) { if (pa.getY(i) > yb) continue; const x = pa.getX(i), z = pa.getZ(i); if (x < x0) x0 = x; if (x > x1) x1 = x; if (z < z0) z0 = z; if (z > z1) z1 = z; }
    const cx = (x0 + x1) / 2, cz = (z0 + z1) / 2; let R = 0;
    for (let i = 0; i < n; i++) { if (pa.getY(i) > yb) continue; const d = Math.hypot(pa.getX(i) - cx, pa.getZ(i) - cz); if (d > R) R = d; }
    // 9 点各自的本地 y：环心 y0；8 方位取该方位底部环顶点的真实 y（与合并网格部件同口径）
    const ys = [y0];
    for (let k = 1; k < 9; k++) {
      const a = (k - 1) * Math.PI / 4, ca = Math.cos(a), sa = Math.sin(a);
      let y = y0, bestDot = -2;
      for (let i = 0; i < n; i++) {
        if (pa.getY(i) > yb) continue;
        const dx = pa.getX(i) - cx, dz = pa.getZ(i) - cz, dl = Math.hypot(dx, dz);
        if (dl < R * 0.35) continue;
        const dot = (dx * ca + dz * sa) / (dl || 1);
        if (dot > bestDot) { bestDot = dot; y = pa.getY(i); }
      }
      ys.push(bestDot < 0.5 ? y0 : y);
    }
    r = { cx: cx, y0: y0, cz: cz, R: R, ys: ys }; _ringCache.set(pa, r);
    return r;
  }
  const _im = new THREE.Matrix4(), _mw = new THREE.Matrix4(), _iv = new THREE.Vector3();
  function record(k, r, extra) {
    const s = addKind(k); s.n++; out.total++;
    const root = s.root || isRootKind(k);
    const bad = r.maxGap > TH, rbad = root && r.maxGap > -ROOT_SINK;
    if (r.maxGap > s.maxGap) s.maxGap = r.maxGap; if (r.minGap < s.minGap) s.minGap = r.minGap;
    if (r.maxGapStone > s.maxGapStone) s.maxGapStone = r.maxGapStone;
    s.sumGap += r.maxGap;
    const rec = Object.assign({ k: k, x: +r.cx.toFixed(2), z: +r.cz.toFixed(2), R: +r.R.toFixed(2), h: +(r.h || 0).toFixed(2), maxGap: +r.maxGap.toFixed(3), cGap: +r.cGap.toFixed(3), stone: +r.maxGapStone.toFixed(3) }, extra || {});
    if (bad) { out.float++; s.float++; if (out.list.length < 500) out.list.push(rec); }
    if (rbad) { out.rootBad++; s.rootBad++; if (!bad && out.list.length < 500) out.list.push(rec); }
    if (cfg.all) (out.all || (out.all = [])).push(rec);
    if (out.worst.length < 30 || r.maxGap > out.worst[out.worst.length - 1].maxGap) {
      out.worst.push(rec); out.worst.sort((a, b) => b.maxGap - a.maxGap); if (out.worst.length > 30) out.worst.pop();
    }
  }
  function evalInstM(k, ring, mtx, px, py, pz, extra, dirY) {
    let maxGap = -1e9, minGap = 1e9, cGap = 0, maxGapStone = -1e9;
    for (let k9 = 0; k9 < 9; k9++) {
      const a = (k9 - 1) * Math.PI / 4;
      _iv.set(ring.cx + (k9 ? Math.cos(a) * ring.R : 0), (dirY && ring.ys) ? ring.ys[k9] : ring.y0, ring.cz + (k9 ? Math.sin(a) * ring.R : 0)).applyMatrix4(mtx);
      const y = _iv.y, sand = sb(_iv.x, _iv.z), st = stoneAt(_iv.x, _iv.z, y), sup = Math.max(sand, st);
      const g = y - sup; if (g > maxGap) maxGap = g; if (g < minGap) minGap = g; if (k9 === 0) cGap = y - sand;
      const gs = y - Math.max(sand, st); if (gs > maxGapStone) maxGapStone = gs;
    }
    record(k, { cx: px, cz: pz, R: ring.R, h: 0, maxGap: maxGap, minGap: minGap, cGap: cGap, maxGapStone: maxGapStone }, extra);
  }
  E.scene.traverse(o => {
    if (!o.isInstancedMesh || !o.count) return;
    const mn = (o.material && o.material.name) || '';
    let kd = '';
    if (mn === 'flora_kelp') kd = 'zone.flora.kelp';
    else if (/^flora_coral_/.test(mn)) kd = 'zone.flora.coral.' + mn.slice(12);
    else if (o.userData && o.userData.envGlb && (o.userData.envGlb === 'staghorn' || o.userData.envGlb === 'brain' || o.userData.envGlb === 'seafan' || o.userData.envGlb === 'table')) kd = 'zone.glb.' + o.userData.envGlb;
    if (!kd) return;
    o.updateWorldMatrix(true, false);
    const ring = ringOfPa(o.geometry.attributes.position);
    for (let i = 0; i < o.count; i++) {
      o.getMatrixAt(i, _im);
      if (Math.abs(_im.elements[0]) + Math.abs(_im.elements[5]) + Math.abs(_im.elements[10]) < 0.05) continue;
      _mw.multiplyMatrices(o.matrixWorld, _im);
      evalInstM(kd, ring, _mw, _im.elements[12], _im.elements[14], _im.elements[13], { ud: o.userData && o.userData.zone !== undefined ? o.userData.zone : -1 });
    }
  });
  // env 小石子 / 贝壳（InstancedMesh，env.js 具名 envPebbles / envShells）
  E.scene.traverse(o => {
    if (!o.isInstancedMesh || !o.count || !(o.name === 'envPebbles' || o.name === 'envShells')) return;
    const kd = o.name === 'envPebbles' ? 'env.pebble' : 'env.shell';
    o.updateWorldMatrix(true, false);
    const ring = ringOfPa(o.geometry.attributes.position);
    for (let i = 0; i < o.count; i++) {
      o.getMatrixAt(i, _im);
      if (Math.abs(_im.elements[0]) + Math.abs(_im.elements[5]) + Math.abs(_im.elements[10]) < 0.05) continue;
      _mw.multiplyMatrices(o.matrixWorld, _im);
      evalInstM(kd, ring, _mw, _im.elements[12], _im.elements[14], _im.elements[13], {}, true);   // 石子/贝壳：逐方位取底部环顶点真实 y（更严）
    }
  });
  // glb 珊瑚非实例化 wrap（envglb_*，兼容路径）
  {
    const GLBK = { staghorn: 1, brain: 1, seafan: 1, table: 1 };
    const wraps = [];
    E.scene.traverse(o => { if (!o.isInstancedMesh && o.userData && GLBK[o.userData.envGlb] && !o.isMesh) wraps.push(o); });
    for (const w of wraps) {
      w.updateMatrixWorld(true);
      let ring = null;
      w.traverse(p2 => { if (ring || !p2.isMesh || !p2.geometry) return; ring = ringOfPa(p2.geometry.attributes.position); });
      if (!ring) continue;
      evalInstM('zone.glb.' + w.userData.envGlb, ring, w.matrixWorld, w.position.x, w.position.z, w.position.y, { ud: w.userData.zone !== undefined ? w.userData.zone : -1 });
    }
  }
  for (const k in out.byKind) { const s = out.byKind[k]; s.maxGap = +s.maxGap.toFixed(3); s.minGap = +s.minGap.toFixed(3); s.maxGapStone = +s.maxGapStone.toFixed(3); s.avgGap = +(s.sumGap / Math.max(1, s.n)).toFixed(3); delete s.sumGap; }
  out.errors = (window.__errs || []).slice(0, 6);
  return JSON.stringify(out);
})()
