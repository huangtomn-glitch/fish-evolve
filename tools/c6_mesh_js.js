(async (cfg) => {
  // =====================================================================================================
  // c6 真实渲染网格探针（WORLD-011）
  //   · 现实玩家操作：只用真实按键事件（W/S/A/D/Q/E/空格）+ 右键拖拽（PointerEvent）驱动；不写 P.x/P.y/P.z（无传送）。
  //   · 在 5 区各选 N 个石头/沉船/珊瑚附近点（各区按体积取最远间隔的大块），阶段 0/10/20（stage0 只到已解锁区），
  //     每点随机操控 holdMs（默认 6s）；随时用 E.evolve() 升阶段（正常游戏 API）。
  //   · 每帧对「整个场景所有可见硬网格三角」做 3 件事（真实 Mesh 三角为唯一真相，不看 solids）：
  //       1) 鱼体 12 采样点（真实 root.matrixWorld）：中心/鼻尾 ±0.5L/背腹 ±0.5H/侧向 ±0.3L/斜向 4 点/背前 1 点
  //          —— 与本帧上一位置连线穿越任一三角（segment-triangle）→ fish-cross；最近三角距离 ≤0.012m → fish-touch；
  //          3 向射线奇偶（≥2 票）落在闭合块内 → fish-inside（沉船为非闭合结构，用 cross/touch 判据）
  //       2) 相机：最近三角距离 <0.2m → cam-near；穿越三角（连续帧位移 ≤3m）→ cam-cross；奇偶在内 → cam-inside；
  //          相机低于真实沙面（env.seabedY=sandH 真实网格采样器）<0.2m → cam-terrain
  //       3) 相机→玩家中心视线：三角求交（首个交点 < 距离-0.08m）或沙脊（采样线低于沙面）→ occl
  //   · 硬网格集合（不依赖 solids）：用户标记 dsfHard（terrain/far/crystal/envcoral）+ zones 活石/glb 礁石与硬珊瑚
  //     + flora 硬珊瑚与小石 + wreckGlb 沉船；软体/植被/扇珊瑚/海葵/海胆/海星/藻斑/发光海带/水面/粒子/鱼/天空跳过。
  //   · 输出命中清单（区/对象/阶段/位置/类型）+ 逐点轨迹 + 统计；不修改游戏状态（除玩家操作与无敌/锁经验防误死）。
  // =====================================================================================================
  cfg = cfg || {};
  const E = window.__evo, P = E.player, Z = window.__zones, T = THREE;
  const sleep = (ms) => new Promise(r => setTimeout(r, ms));
  const CFG = Object.assign({ seed: 20261223, stages: [0, 10, 20], perZone: 8, holdMs: 6000, navTimeout: 30000, parity: true, doFps: true, label: '' }, cfg);
  const out = { probe: 'c6_mesh', cfg: { stages: CFG.stages, perZone: CFG.perZone, holdMs: CFG.holdMs, seed: CFG.seed, label: CFG.label },
    mesh: {}, skipped: {}, hits: { total: 0, byType: {}, byKind: {}, byZone: {}, byStage: {}, events: [] }, points: [], navFails: 0 };
  if (!E.game.started) { E.startGame(); await sleep(500); }
  P.invuln = 1e9; P.hp = P.maxHp; P.xp = 0;
  const rnd = (() => { let a = CFG.seed | 0; return () => { a |= 0; a = a + 0x6D2B79F5 | 0; let t = Math.imul(a ^ a >>> 15, 1 | a); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; }; })();
  const R2 = (v) => Math.round(v * 100) / 100;
  let fpsBefore = null, fpsAfter = null;
  if (CFG.doFps) { try { fpsBefore = await E.measureFps(900); } catch (e) {} }

  // ============================== 1) 硬网格三角注册表（世界坐标；分块 uid） ==============================
  const Cell = 1.5, GK = (ix, iz) => (ix + 400) * 2000 + (iz + 400);
  const TV = [], TUID = [], GG = new Map();
  const OBJ = []; let NUID = 0;
  const _va = new T.Vector3(), _vb = new T.Vector3(), _vc = new T.Vector3();
  function pushTri(ax, ay, az, bx, by, bz, cx, cy, cz, uid) {
    const ti = TUID.length; TV.push(ax, ay, az, bx, by, bz, cx, cy, cz); TUID.push(uid);
    const x0 = Math.min(ax, bx, cx), x1 = Math.max(ax, bx, cx), z0 = Math.min(az, bz, cz), z1 = Math.max(az, bz, cz);
    for (let ix = Math.floor(x0 / Cell); ix <= Math.floor(x1 / Cell); ix++) for (let iz = Math.floor(z0 / Cell); iz <= Math.floor(z1 / Cell); iz++) {
      const k = GK(ix, iz); let a = GG.get(k); if (!a) { a = []; GG.set(k, a); } a.push(ti);
    }
    return ti;
  }
  const _bb = new Float64Array(6);
  function bbReset() { _bb[0] = _bb[1] = _bb[2] = 1e9; _bb[3] = _bb[4] = _bb[5] = -1e9; }
  function bbAdd(x, y, z) { if (x < _bb[0]) _bb[0] = x; if (y < _bb[1]) _bb[1] = y; if (z < _bb[2]) _bb[2] = z; if (x > _bb[3]) _bb[3] = x; if (y > _bb[4]) _bb[4] = y; if (z > _bb[5]) _bb[5] = z; }
  function finishObj(o) {
    o.uid = NUID++; o.bb = Array.from(_bb);
    o.cx = (o.bb[0] + o.bb[3]) / 2; o.cz = (o.bb[2] + o.bb[5]) / 2; o.y0 = o.bb[1]; o.top = o.bb[4];
    let mr = 0; for (let i = 0; i < o.ti.length; i++) { const p = o.ti[i] * 9; for (let k = 0; k < 3; k++) { const d = Math.hypot(TV[p + k * 3] - o.cx, TV[p + k * 3 + 2] - o.cz); if (d > mr) mr = d; } }
    o.rad = mr; OBJ.push(o); return o;
  }
  // 单个网格（可选多 mesh 组）：全部三角归一个 uid（闭合单块：石头/硬珊瑚 glb 包）
  function addGroupObj(root, kind, label, closed, zoneHint) {
    const o = { uid: NUID, kind: kind, label: label, closed: !!closed, zone: zoneHint === undefined ? -1 : zoneHint, ti: [] }; bbReset();
    root.updateMatrixWorld(true);
    root.traverse(mm => {
      if (!mm.isMesh || !mm.geometry || !mm.geometry.attributes || !mm.geometry.attributes.position) return;
      const g = mm.geometry, pa = g.attributes.position, idx = g.index, nt = (idx ? idx.count : pa.count) / 3 | 0;
      for (let t = 0; t < nt; t++) {
        const i0 = idx ? idx.getX(t * 3) : t * 3, i1 = idx ? idx.getX(t * 3 + 1) : t * 3 + 1, i2 = idx ? idx.getX(t * 3 + 2) : t * 3 + 2;
        _va.fromBufferAttribute(pa, i0).applyMatrix4(mm.matrixWorld); _vb.fromBufferAttribute(pa, i1).applyMatrix4(mm.matrixWorld); _vc.fromBufferAttribute(pa, i2).applyMatrix4(mm.matrixWorld);
        bbAdd(_va.x, _va.y, _va.z); bbAdd(_vb.x, _vb.y, _vb.z); bbAdd(_vc.x, _vc.y, _vc.z);
        o.ti.push(pushTri(_va.x, _va.y, _va.z, _vb.x, _vb.y, _vb.z, _vc.x, _vc.y, _vc.z, o.uid));
      }
    });
    if (!o.ti.length) return null;
    return finishObj(o);
  }
  // InstancedMesh：逐实例一个 uid（按 c5 同口径过滤：隐藏实例/小装饰）
  function addInstanced(im, kind, minHs, label) {
    const mtx = new T.Matrix4(), mw = im.matrixWorld, pos = new T.Vector3(), q = new T.Quaternion(), sc = new T.Vector3();
    im.updateMatrixWorld(true);
    for (let i = 0; i < im.count; i++) {
      im.getMatrixAt(i, mtx); mtx.premultiply(mw); mtx.decompose(pos, q, sc);
      if (Math.max(Math.abs(sc.x), Math.abs(sc.y), Math.abs(sc.z)) < 0.05) continue;
      if (pos.y < -60) continue;                    // 埋地隐藏的旧石实例（y≈-508）不参与

      if (minHs > 0 && Math.max(Math.abs(sc.x), Math.abs(sc.z)) < minHs) continue;
      const o = { uid: NUID, kind: kind, label: label, closed: true, zone: (im.userData && im.userData.zone) | 0, ti: [] }; bbReset();
      const g = im.geometry, pa = g.attributes.position, idx = g.index, nt = (idx ? idx.count : pa.count) / 3 | 0;
      for (let t = 0; t < nt; t++) {
        const i0 = idx ? idx.getX(t * 3) : t * 3, i1 = idx ? idx.getX(t * 3 + 1) : t * 3 + 1, i2 = idx ? idx.getX(t * 3 + 2) : t * 3 + 2;
        _va.fromBufferAttribute(pa, i0).applyMatrix4(mtx); _vb.fromBufferAttribute(pa, i1).applyMatrix4(mtx); _vc.fromBufferAttribute(pa, i2).applyMatrix4(mtx);
        bbAdd(_va.x, _va.y, _va.z); bbAdd(_vb.x, _vb.y, _vb.z); bbAdd(_vc.x, _vc.y, _vc.z);
        o.ti.push(pushTri(_va.x, _va.y, _va.z, _vb.x, _vb.y, _vb.z, _vc.x, _vc.y, _vc.z, o.uid));
      }
      if (o.ti.length) finishObj(o);
    }
  }
  // 合并网格（远景剪影/硬珊瑚/晶簇）：按三角焊接（5mm 量化顶点）拆连通分量，每分量一个 uid
  function addMergedComponents(root, kind, label, closed) {
    const tris = [], parent = [], vmap = new Map();
    const find = (i) => { while (parent[i] !== i) { parent[i] = parent[parent[i]]; i = parent[i]; } return i; };
    const uni = (a, b) => { a = find(a); b = find(b); if (a !== b) parent[a] = b; };
    root.updateMatrixWorld(true);
    root.traverse(mm => {
      if (!mm.isMesh || !mm.geometry || !mm.geometry.attributes || !mm.geometry.attributes.position) return;
      const g = mm.geometry, pa = g.attributes.position, idx = g.index, nt = (idx ? idx.count : pa.count) / 3 | 0;
      for (let t = 0; t < nt; t++) {
        const ti = tris.length; parent.push(ti); const v = [0, 0, 0, 0, 0, 0, 0, 0, 0], keys = [];
        for (let k = 0; k < 3; k++) {
          const ii = idx ? idx.getX(t * 3 + k) : t * 3 + k;
          _va.fromBufferAttribute(pa, ii).applyMatrix4(mm.matrixWorld);
          v[k * 3] = _va.x; v[k * 3 + 1] = _va.y; v[k * 3 + 2] = _va.z;
          keys.push(Math.round(_va.x * 200) + ',' + Math.round(_va.y * 200) + ',' + Math.round(_va.z * 200));
        }
        tris.push(v);
        for (let k = 0; k < 3; k++) { const ex = vmap.get(keys[k]); if (ex !== undefined) uni(ti, ex); else vmap.set(keys[k], ti); }
      }
    });
    const comps = new Map();
    for (let i = 0; i < tris.length; i++) { const r = find(i); let c = comps.get(r); if (!c) { c = []; comps.set(r, c); } c.push(tris[i]); }
    let n = 0;
    comps.forEach(arr => {
      const o = { uid: NUID, kind: kind, label: label, closed: !!closed, zone: -1, ti: [] }; bbReset();
      for (const v of arr) { for (let k = 0; k < 3; k++) bbAdd(v[k * 3], v[k * 3 + 1], v[k * 3 + 2]);
        o.ti.push(pushTri(v[0], v[1], v[2], v[3], v[4], v[5], v[6], v[7], v[8], o.uid)); }
      finishObj(o); n++;
    });
    return n;
  }
  const ZL = (Z && Z.zones) || [];
  function zoneIdxContain(x, z) {
    let bi = -1, br = 1e9;
    for (let i = 0; i < ZL.length; i++) { const zn = ZL[i], dx = x - zn.x, dz = z - zn.z; if (dx * dx + dz * dz <= zn.r * zn.r && zn.r < br) { br = zn.r; bi = i; } }
    return bi;
  }
  function zoneIdxNear(x, z) {
    let bi = -1, bd = 1e9;
    for (let i = 0; i < ZL.length; i++) { const zn = ZL[i], d = Math.hypot(x - zn.x, z - zn.z) - zn.r; if (d < bd) { bd = d; bi = i; } }
    return bi;
  }
  const skipStat = {};
  const skipped = (why) => { skipStat[why] = (skipStat[why] || 0) + 1; };
  (function buildRegistry() {
    E.scene.updateMatrixWorld(true);
    const seenWraps = new Set();
    E.scene.traverse(o => {
      if (!o.isMesh) return;
      // 注：不按 visible 跳过 —— zones 会按镜头距离整组隐藏/显示（裁剪），全量注册所有区（含当前不可见的），
      //     埋地隐藏的旧石实例由 addInstanced 的 y<-60 跳过。
      const ud = o.userData || {};
      const eg0 = ud.envGlb;
      const mn = (o.material && o.material.name) || '';
      const tag = ud.dsfHard || '';
      if (tag === 'terrain') { skipped('terrain(heightfield)'); return; }
      if (tag === 'far' || tag === 'crystal' || tag === 'envcoral') { addMergedComponents(o, tag, tag + ':' + (o.name || tag), true); return; }
      if (o.isInstancedMesh) {
        if (typeof eg0 === 'string' && /^reef_rock_/.test(eg0)) { addInstanced(o, 'rock', 0, 'live:' + eg0); return; }
        if (mn === 'flora_rock') { addInstanced(o, 'rock', 0.5, 'flora_rock'); return; }
        if (/^flora_coral_(branch|brain|table|tube)$/.test(mn)) { addInstanced(o, 'hcor', 0.6, mn); return; }
        skipped('inst-soft:' + (mn || '?')); return;
      }
      // glb 包装（envglb_xxx）：沿父链找 userData.envGlb
      let wrap = o; while (wrap && !(wrap.userData && wrap.userData.envGlb)) wrap = wrap.parent;
      if (wrap && wrap.userData && wrap.userData.envGlb) {
        const eg = wrap.userData.envGlb;
        if (eg === 'rock_a' || eg === 'rock_b') { if (!seenWraps.has(wrap)) { seenWraps.add(wrap); addGroupObj(wrap, 'rock', 'glb:' + eg, true, (wrap.userData.zone | 0)); } return; }
        if (eg === 'staghorn' || eg === 'brain' || eg === 'table') { if (!seenWraps.has(wrap)) { seenWraps.add(wrap); addGroupObj(wrap, 'hcor', 'glb:' + eg, true, (wrap.userData.zone | 0)); } return; }
        if (eg === 'seafan') { skipped('seafan'); return; }
        return;
      }
      if (o.name === 'wreck_lo' || /wreck/i.test(o.name || '')) {
        if (!seenWraps.has(o)) { seenWraps.add(o); addGroupObj(o, 'wreck', 'wreckGlb', false, 0); }
        return;
      }
      skipped('soft/other:' + (mn || o.name || o.material && o.material.type || '?'));
    });
  })();
  const NTRI = TUID.length;
  for (const o of OBJ) { if (o.zone < 0) o.zone = zoneIdxContain(o.cx, o.cz); }
  out.mesh = { objects: OBJ.length, tris: NTRI, gridCells: GG.size, byKind: OBJ.reduce((m, o) => { m[o.kind] = (m[o.kind] || 0) + 1; return m; }, {}),
    trisByKind: (() => { const m = {}; for (const o of OBJ) { m[o.kind] = (m[o.kind] || 0) + o.ti.length; } return m; })() };
  out.skipped = skipStat;

  // ============================== 2) 几何查询（最近三角 / 线段穿越 / 射线首个交点 / 3 向奇偶） ==============================
  const QSEEN = new Set();
  function closestOnTri(px, py, pz, ax, ay, az, bx, by, bz, cx, cy, cz, out3) {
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
    out3[0] = qx; out3[1] = qy; out3[2] = qz;
    const dx = px - qx, dy = py - qy, dz = pz - qz; return dx * dx + dy * dy + dz * dz;
  }
  const _q = [0, 0, 0];
  // Möller–Trumbore：p + t·d (t∈(tMin,tMax))
  function rayTri(px, py, pz, dx, dy, dz, tMin, tMax, ax, ay, az, bx, by, bz, cx, cy, cz) {
    const e1x = bx - ax, e1y = by - ay, e1z = bz - az, e2x = cx - ax, e2y = cy - ay, e2z = cz - az;
    const hx = dy * e2z - dz * e2y, hy = dz * e2x - dx * e2z, hz = dx * e2y - dy * e2x;
    const det = e1x * hx + e1y * hy + e1z * hz; if (det > -1e-10 && det < 1e-10) return -1;
    const inv = 1 / det, sx = px - ax, sy = py - ay, sz = pz - az;
    const u = (sx * hx + sy * hy + sz * hz) * inv; if (u < -1e-4 || u > 1.0001) return -1;
    const qx = sy * e1z - sz * e1y, qy = sz * e1x - sx * e1z, qz = sx * e1y - sy * e1x;
    const v = (dx * qx + dy * qy + dz * qz) * inv; if (v < -1e-4 || u + v > 1.0001) return -1;
    const t = (e2x * qx + e2y * qy + e2z * qz) * inv;
    return (t > tMin && t < tMax) ? t : -1;
  }
  function probePoint(px, py, pz, ppx, ppy, ppz) {
    // 返回 {dmin, ti, uid, sign, crossTi, crossUid}；ppx!==undefined 时同时做 prev→cur 线段穿越
    const cx = Math.floor(px / Cell), cz = Math.floor(pz / Cell);
    let dmin2 = 1e18, bestTi = -1, crossTi = -1, crossMin = 1e9;
    const hasPrev = ppx !== undefined;
    const sdx = px - ppx, sdy = py - ppy, sdz = pz - ppz, sl2 = hasPrev ? sdx * sdx + sdy * sdy + sdz * sdz : 0;
    const segOK = hasPrev && sl2 > 1e-10 && sl2 < 2.25;
    QSEEN.clear();
    for (let ix = cx - 1; ix <= cx + 1; ix++) for (let iz = cz - 1; iz <= cz + 1; iz++) {
      const arr = GG.get(GK(ix, iz)); if (!arr) continue;
      for (let k = 0; k < arr.length; k++) {
        const ti = arr[k]; if (QSEEN.has(ti)) continue; QSEEN.add(ti);
        const o = ti * 9;
        const ay = TV[o + 1], by = TV[o + 4], cy = TV[o + 7];
        if (py > Math.max(ay, by, cy) + 1.7 || py < Math.min(ay, by, cy) - 1.7) continue;
        const d2 = closestOnTri(px, py, pz, TV[o], TV[o + 1], TV[o + 2], TV[o + 3], TV[o + 4], TV[o + 5], TV[o + 6], TV[o + 7], TV[o + 8], _q);
        if (d2 < dmin2) { dmin2 = d2; bestTi = ti; }
        if (segOK) {
          // 上方 y 粗筛（线段 y 范围 ±0.05）
          const symin = Math.min(py, ppy) - 0.06, symax = Math.max(py, ppy) + 0.06;
          if (Math.max(ay, by, cy) < symin || Math.min(ay, by, cy) > symax) continue;
          const tt = rayTri(ppx, ppy, ppz, sdx, sdy, sdz, 0.0004, 0.9996, TV[o], TV[o + 1], TV[o + 2], TV[o + 3], TV[o + 4], TV[o + 5], TV[o + 6], TV[o + 7], TV[o + 8]);
          if (tt >= 0 && tt < crossMin) { crossMin = tt; crossTi = ti; }
        }
      }
    }
    let sign = 0;
    if (bestTi >= 0) { const o = bestTi * 9; const ux = TV[o + 3] - TV[o], uy = TV[o + 4] - TV[o + 1], uz = TV[o + 5] - TV[o + 2], vx = TV[o + 6] - TV[o], vy = TV[o + 7] - TV[o + 1], vz = TV[o + 8] - TV[o + 2];
      const nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx; const nl = Math.hypot(nx, ny, nz) || 1;
      sign = ((px - _q[0]) * nx + (py - _q[1]) * ny + (pz - _q[2]) * nz) / nl; }
    return { dmin: Math.sqrt(dmin2), ti: bestTi, uid: bestTi >= 0 ? TUID[bestTi] : -1, sign: sign, crossTi: crossTi, crossUid: crossTi >= 0 ? TUID[crossTi] : -1 };
  }
  const PDIRS = [[0.31, 0.90, 0.30], [-0.52, 0.78, 0.35], [0.15, 0.85, -0.5]].map(d => { const l = Math.hypot(d[0], d[1], d[2]); return [d[0] / l, d[1] / l, d[2] / l]; });
  const _pseen = new Set(), _pcnt = new Int32Array(4096), _ptch = [];
  function parityInside(px, py, pz) {
    // 3 向射线奇偶（≥2 票）→ 返回「落在内部」的 uid 列表（仅对闭合块有意义）
    const votes = new Map();
    for (let di = 0; di < PDIRS.length; di++) {
      const d = PDIRS[di], dx = d[0], dy = d[1], dz = d[2];
      _pseen.clear(); for (const u of _ptch) _pcnt[u] = 0; _ptch.length = 0;
      const step = Cell * 0.45, maxT = 22;
      for (let t = 0; t <= maxT; t += step) {
        const x = px + dx * t, z = pz + dz * t;
        const arr = GG.get(GK(Math.floor(x / Cell), Math.floor(z / Cell))); if (!arr) continue;
        for (let k = 0; k < arr.length; k++) {
          const ti = arr[k]; if (_pseen.has(ti)) continue; _pseen.add(ti);
          const o = ti * 9;
          const tt = rayTri(px, py, pz, dx, dy, dz, 0.02, maxT, TV[o], TV[o + 1], TV[o + 2], TV[o + 3], TV[o + 4], TV[o + 5], TV[o + 6], TV[o + 7], TV[o + 8]);
          if (tt >= 0) { const u = TUID[ti]; if (u < _pcnt.length) { if (_pcnt[u] === 0) _ptch.push(u); _pcnt[u]++; } }
        }
      }
      for (const u of _ptch) if (_pcnt[u] & 1) votes.set(u, (votes.get(u) || 0) + 1);
    }
    const res = []; votes.forEach((v, u) => { if (v >= 2) res.push(u); }); return res;
  }
  function rayFirstHit(ox, oy, oz, ux, uy, uz, maxT) {
    let best = maxT, bestTi = -1; _pseen.clear(); const step = Cell * 0.45;
    for (let t = 0; t <= best; t += step) {
      const x = ox + ux * t, z = oz + uz * t;
      const arr = GG.get(GK(Math.floor(x / Cell), Math.floor(z / Cell))); if (!arr) continue;
      for (let k = 0; k < arr.length; k++) {
        const ti = arr[k]; if (_pseen.has(ti)) continue; _pseen.add(ti);
        const o = ti * 9;
        const tt = rayTri(ox, oy, oz, ux, uy, uz, 0.015, best, TV[o], TV[o + 1], TV[o + 2], TV[o + 3], TV[o + 4], TV[o + 5], TV[o + 6], TV[o + 7], TV[o + 8]);
        if (tt >= 0 && tt < best) { best = tt; bestTi = ti; }
      }
    }
    return { t: best, ti: bestTi };
  }

  // ============================== 3) 命中记录 ==============================
  const HZ = { total: 0, byType: {}, byKind: {}, byZone: {}, byStage: {}, events: [] };
  out.hits = HZ;
  const lastKey = {};
  function objName(uid) { const o = uid >= 0 ? OBJ[uid] : null; return o ? (o.kind + ':' + o.label + '#' + uid) : ('#' + uid); }
  function zoneTag(x, z) { const i = zoneIdxContain(x, z); if (i >= 0) return ZL[i].kind + '#' + i; const j = zoneIdxNear(x, z); return (j >= 0 ? 'near:' + ZL[j].kind + '#' + j : 'open'); }
  function recordHit(type, uid, pos, pt, extra, nowMs) {
    const key = type + '|' + uid + '|' + pt;
    if (lastKey[key] !== undefined && nowMs - lastKey[key] < 700) return;   // 同点同对象 0.7s 去重（计数仍记）
    lastKey[key] = nowMs;
    HZ.total++; HZ.byType[type] = (HZ.byType[type] || 0) + 1;
    const o = uid >= 0 ? OBJ[uid] : null; const kind = o ? o.kind : (type.indexOf('terrain') >= 0 ? 'terrain' : '?');
    HZ.byKind[kind] = (HZ.byKind[kind] || 0) + 1;
    HZ.byTypeKind = HZ.byTypeKind || {}; HZ.byTypeKind[type] = HZ.byTypeKind[type] || {}; HZ.byTypeKind[type][kind] = (HZ.byTypeKind[type][kind] || 0) + 1;
    const zt = zoneTag(pos[0] === undefined ? P.x : pos[0], pos[2] === undefined ? P.z : pos[2]);
    HZ.byZone[zt] = (HZ.byZone[zt] || 0) + 1;
    const st = 's' + P.stage; HZ.byStage[st] = (HZ.byStage[st] || 0) + 1;
    if (HZ.events.length < 240) HZ.events.push({ type: type, uid: uid, kind: kind, obj: objName(uid), zone: zt, stage: P.stage, t: Math.round(nowMs),
      pos: [R2(pos[0]), R2(pos[1]), R2(pos[2])], pt: pt, dmin: extra && extra.dmin !== undefined ? +extra.dmin.toFixed(3) : null,
      extra: extra ? JSON.parse(JSON.stringify(extra)) : null });
  }

  // ============================== 4) 每帧监视：鱼体 12 点 + 相机 + 遮挡 ==============================
  const NF = 12, PTS_L = [
    [0, 0, 0], [0.5, 0, 0], [-0.5, 0, 0], [0, 0.5, 0], [0, -0.5, 0], [0, 0, 0.28], [0, 0, -0.28],
    [0.3, 0, 0.2], [0.3, 0, -0.2], [-0.3, 0, 0.2], [-0.3, 0, -0.2], [0.25, 0.35, 0]
  ];
  const PTS_N = ['center', 'nose', 'tail', 'back', 'belly', 'left', 'right', 'noseL', 'noseR', 'tailL', 'tailR', 'dorsalMid'];
  const prevPts = new Float32Array(NF * 3); let havePrev = false, prevCam = null, monOn = false, frames = 0, resetT = 0;
  let minFishD = 1e9, minCamD = 1e9, minOcclGap = 1e9, minTerrainD = 1e9, sampleChecks = 0;
  const _w = new T.Vector3();
  function bodyLocal() {
    const f = P.f, sc = (f && f.scale) || 1;
    const Lloc = (f && f.parts && f.parts.len) ? f.parts.len : ((f && f.len) || P.len / sc);
    const Hloc = (f && f.parts && f.parts.H) ? f.parts.H : (Lloc * 0.4);
    return { L: Lloc, H: Hloc };
  }
  function checkFish(nowMs) {
    const f = P.f; if (!f || !f.root) { havePrev = false; return; }
    f.root.updateMatrixWorld(true);
    const dim = bodyLocal(); const m = f.root.matrixWorld.elements;
    const cur = new Float32Array(NF * 3);
    for (let i = 0; i < NF; i++) {
      const lx = PTS_L[i][0] * dim.L, ly = PTS_L[i][1] * dim.H, lz = PTS_L[i][2] * dim.L;
      cur[i * 3] = m[0] * lx + m[4] * ly + m[8] * lz + m[12];
      cur[i * 3 + 1] = m[1] * lx + m[5] * ly + m[9] * lz + m[13];
      cur[i * 3 + 2] = m[2] * lx + m[6] * ly + m[10] * lz + m[14];
    }
    if (resetT > 0) { resetT--; prevPts.set(cur); havePrev = true; return; }
    if (!havePrev) { prevPts.set(cur); havePrev = true; return; }
    for (let i = 0; i < NF; i++) {
      const x = cur[i * 3], y = cur[i * 3 + 1], z = cur[i * 3 + 2];
      const qx = prevPts[i * 3], qy = prevPts[i * 3 + 1], qz = prevPts[i * 3 + 2];
      // 大于 1.5m 的跳变（进化瞬间 resize 等）不做穿越判定
      const jump = Math.hypot(x - qx, y - qy, z - qz) > 1.5;
      const r = probePoint(x, y, z, jump ? undefined : qx, jump ? undefined : qy, jump ? undefined : qz);
      sampleChecks++;
      if (r.dmin < minFishD) minFishD = r.dmin;
      let type = null, uid = -1;
      if (!jump && r.crossTi >= 0) { type = 'fish-cross'; uid = r.crossUid; }
      else if (r.dmin <= 0.012) { type = 'fish-touch'; uid = r.uid; }
      else if (CFG.parity && r.dmin < 0.65 && ((frames + i) & 1) === 0) {
        const ins = parityInside(x, y, z);
        for (let k = 0; k < ins.length; k++) { const o = OBJ[ins[k]]; if (o && o.closed) { type = 'fish-inside'; uid = ins[k]; break; } }
      }
      if (type) recordHit(type, uid, [x, y, z], PTS_N[i], { dmin: r.dmin, sign: +r.sign.toFixed(3) }, nowMs);
    }
    prevPts.set(cur);
  }
  function checkCamera(nowMs) {
    const c = E.camera, cp = c.position;
    let moved = 0;
    if (prevCam) moved = Math.hypot(cp.x - prevCam.x, cp.y - prevCam.y, cp.z - prevCam.z);
    const cont = prevCam && moved > 0.02 && moved <= 3.5;
    const r = probePoint(cp.x, cp.y, cp.z, cont ? prevCam.x : undefined, cont ? prevCam.y : undefined, cont ? prevCam.z : undefined);
    let type = null, uid = -1, extra = { dmin: r.dmin };
    if (cont && r.crossTi >= 0) { type = 'cam-cross'; uid = r.crossUid; }
    else if (r.dmin < 0.2) { type = (r.dmin <= 0.012 ? 'cam-surface' : 'cam-near'); uid = r.uid; }
    if (!type && CFG.parity && r.dmin < 0.65 && (frames & 1) === 0) {
      const ins = parityInside(cp.x, cp.y, cp.z);
      for (let k = 0; k < ins.length; k++) { const o = OBJ[ins[k]]; if (o && o.closed) { type = 'cam-inside'; uid = ins[k]; break; } }
    }
    if (r.dmin < minCamD) minCamD = r.dmin;
    // 地形（真实沙面高度场：env.seabedY 已被 zones 替换为 sandH 真实网格采样器）
    if (typeof E.env.seabedY === 'function') {
      const td = cp.y - E.env.seabedY(cp.x, cp.z);
      if (td < minTerrainD) minTerrainD = td;
      if (td < 0.2 && !type) { type = (td <= 0 ? 'cam-terrain-inside' : 'cam-terrain-near'); extra.td = td; }
    }
    if (type) recordHit(type, uid, [cp.x, cp.y, cp.z], 'cam', extra, nowMs);
    // 相机→玩家中心：遮挡
    const ddx = cp.x - P.x, ddy = cp.y - P.y, ddz = cp.z - P.z; const dPl = Math.hypot(ddx, ddy, ddz);
    if (dPl > 0.8) {
      const ux = ddx / dPl, uy = ddy / dPl, uz = ddz / dPl;
      const rh = rayFirstHit(P.x, P.y, P.z, ux, uy, uz, dPl - 0.08);
      const th = rh.t;
      let terrT = dPl;
      if (typeof E.env.seabedY === 'function') {
        for (let t = 0.35; t < dPl - 0.08; t += 0.3) { const yy = P.y + uy * t; if (yy < E.env.seabedY(P.x + ux * t, P.z + uz * t) - 0.03) { terrT = t; break; } }
      }
      const first = Math.min(th, terrT);
      const gap = dPl - first;
      if (gap < minOcclGap) minOcclGap = gap;
      if (first < dPl - 0.08) {
        const terrainHit = terrT <= th;
        const hitUid = !terrainHit && rh.ti >= 0 ? TUID[rh.ti] : -1;
        recordHit('occl', hitUid, [P.x, P.y, P.z], terrainHit ? 'terrain' : 'mesh', { first: first, dPlayer: dPl, gap: gap, terrain: terrainHit }, nowMs);
      }
    }
    if (!prevCam) prevCam = { x: cp.x, y: cp.y, z: cp.z };
    else { prevCam.x = cp.x; prevCam.y = cp.y; prevCam.z = cp.z; }
  }
  let navBusy = false;
  function monFrame() {
    if (!monOn) return;
    frames++;
    const nowMs = performance.now();
    try { checkFish(nowMs); checkCamera(nowMs); } catch (e) { if (out.errors.length < 6) out.errors.push('mon: ' + String(e && e.message || e)); }
    requestAnimationFrame(monFrame);
  }

  // ============================== 5) 真实输入：按键 / 右键拖拽 / 自动航向 ==============================
  const KEYNAME = { fw: 'w', bk: 's', tl: 'a', tr: 'd', u: 'q', d: 'e' };
  const held = { fw: false, bk: false, tl: false, tr: false, u: false, d: false };
  function setKey(k, on) {
    if (held[k] === on) return; held[k] = on;
    window.dispatchEvent(new KeyboardEvent(on ? 'keydown' : 'keyup', { key: KEYNAME[k], bubbles: true }));
  }
  function releaseAll() { for (const k in held) if (held[k]) setKey(k, false); }
  function pressSpace() { window.dispatchEvent(new KeyboardEvent('keydown', { key: ' ', bubbles: true })); setTimeout(() => window.dispatchEvent(new KeyboardEvent('keyup', { key: ' ', bubbles: true })), 40); }
  const canvasEl = document.getElementById('scene') || (E.renderer && E.renderer.domElement);
  function dragCam(dx, dy) {
    if (!canvasEl) return;
    const x0 = window.innerWidth * 0.5, y0 = window.innerHeight * 0.5, n = 6, id = 4242;
    try {
      canvasEl.dispatchEvent(new PointerEvent('pointerdown', { pointerId: id, pointerType: 'mouse', isPrimary: true, button: 2, buttons: 2, clientX: x0, clientY: y0, bubbles: true }));
      for (let i = 1; i <= n; i++) canvasEl.dispatchEvent(new PointerEvent('pointermove', { pointerId: id, pointerType: 'mouse', isPrimary: true, button: -1, buttons: 2, clientX: x0 + dx * i / n, clientY: y0 + dy * i / n, bubbles: true }));
      canvasEl.dispatchEvent(new PointerEvent('pointerup', { pointerId: id, pointerType: 'mouse', isPrimary: true, button: 2, buttons: 0, clientX: x0 + dx, clientY: y0 + dy, bubbles: true }));
    } catch (e) {}
  }
  function clearNearFish() {
    try { const list = E.fishSys.list.slice(); for (const f of list) { if (f === P.f) continue; if (Math.hypot(f.x - P.x, f.z - P.z) < 65) E.fishSys.remove(f); } } catch (e) {}
  }
  const wrapPi = (a) => { while (a > Math.PI) a -= Math.PI * 2; while (a < -Math.PI) a += Math.PI * 2; return a; };
  // 真实「按住屏幕/鼠标拖动」：pointerdown → pointermove（虚拟摇杆：屏幕中心=镜头前方，左右=转向，上=上浮，下=下潜）
  let swimDown = false, swimSx = 0, swimSy = 0; const SWIM_ID = 7301;
  function pointerSwim(jx, jy) {
    const sx = (jx * 0.5 + 0.5) * window.innerWidth, sy = (0.5 - jy * 0.5) * window.innerHeight;
    if (!canvasEl) return;
    try {
      if (!swimDown) {
        swimDown = true;
        canvasEl.dispatchEvent(new PointerEvent('pointerdown', { pointerId: SWIM_ID, pointerType: 'mouse', isPrimary: true, button: 0, buttons: 1, clientX: sx, clientY: sy, bubbles: true }));
      } else if (Math.abs(sx - swimSx) > 1 || Math.abs(sy - swimSy) > 1) {
        canvasEl.dispatchEvent(new PointerEvent('pointermove', { pointerId: SWIM_ID, pointerType: 'mouse', isPrimary: true, button: -1, buttons: 1, clientX: sx, clientY: sy, bubbles: true }));
      }
    } catch (e) {}
    swimSx = sx; swimSy = sy;
  }
  function pointerUp() {
    if (!swimDown) return; swimDown = false;
    try { canvasEl.dispatchEvent(new PointerEvent('pointerup', { pointerId: SWIM_ID, pointerType: 'mouse', isPrimary: true, button: 0, buttons: 0, clientX: swimSx, clientY: swimSy, bubbles: true })); } catch (e) {}
  }
  async function navTo(tx, ty, tz, timeout) {
    releaseAll(); const t0 = performance.now(); let lastT = t0, lastD = 1e9, stuck = 0, close = false, pulseT = 0;
    while (performance.now() - t0 < timeout) {
      const dx = tx - P.x, dz0 = tz - P.z, dh = Math.hypot(dx, dz0);
      if ((dh < 1.0 && Math.abs(ty - P.y) < 0.75) || (dh < 1.3 && Math.abs(ty - P.y) < 0.9)) break;
      // 长距离巡游：先爬到巡航高度（15m，高于所有石/沉船/远景剪影顶），横向直飞不过石头；到目标 9m 内再下潜
      const gy = (dh > 9 && P.y < 14.2) ? Math.max(ty, Math.min(15, E.WORLD.yMax - 3)) : ty;
      const dy = gy - P.y, dist = Math.hypot(dx, dy, dz0);
      if (dh > 3.0) {
        // 远距：按下屏幕拖动（虚拟摇杆，镜头系）——屏幕中心=镜头前向，左右=转向，上/下=升/潜
        if (close) { releaseAll(); close = false; }
        const inv = 1 / (dist || 1), ux = dx * inv, uy = dy * inv, uz = dz0 * inv;
        const cyw = E.cam.yaw, sn = Math.sin(cyw), cs = Math.cos(cyw);
        const fX = -sn, fZ = -cs, rX = cs, rZ = -sn;
        const a = ux * fX + uz * fZ, b = ux * rX + uz * rZ;
        let jx, jy;
        if (a > 0.12) { const k = 1 / a; jx = b * k / 1.25; jy = uy * k / 1.25; }
        else { jx = (b >= 0 ? 1 : -1); jy = Math.max(-1, Math.min(1, uy * 1.6)); }
        jx = Math.max(-1, Math.min(1, jx)); jy = Math.max(-1, Math.min(1, jy));
        pointerSwim(jx, jy);
      } else {
        // 近距（≤3m）：松手，键盘脉冲精调（q/e 持续原地升降；w/a/d 110ms 脉冲避免惯性过冲）
        if (!close) { pointerUp(); releaseAll(); close = true; pulseT = 0; }
        setKey('u', ty - P.y > 0.35); setKey('d', ty - P.y < -0.35);
        const nowp = performance.now();
        if (dh > 0.95 && nowp >= pulseT) {
          pulseT = nowp + 240;
          setKey('fw', false); setKey('tl', false); setKey('tr', false);
          if (Math.abs(errOf(dx, dz0)) < 0.45) setKey('fw', true);
          else setKey(errOf(dx, dz0) > 0 ? 'tl' : 'tr', true);
          setTimeout(() => { setKey('fw', false); setKey('tl', false); setKey('tr', false); }, 110);
        } else if (dh <= 0.95) { setKey('fw', false); setKey('tl', false); setKey('tr', false); }
      }
      await sleep(50);
      P.invuln = 1e9; P.hp = P.maxHp; P.xp = 0;
      const dNow = Math.hypot(tx - P.x, tz - P.z);
      if (dNow < lastD - 0.3) { lastD = dNow; lastT = performance.now(); }
      else if (performance.now() - lastT > 2200) {
        if (stuck >= 5) break;                      // 多次卡住：放弃（点仍记录 navOk=false）
        // 卡住：松手 → 上浮越过（真实按键，直到高于目标/当前 5m）→ 小转向 → 继续
        pointerUp(); releaseAll(); await sleep(80);
        const yT = Math.min(E.WORLD.yMax - 2, Math.max(P.y + 5, ty + 2.5)), tR = performance.now();
        setKey('u', true);
        while (P.y < yT && performance.now() - tR < 2800) await sleep(60);
        setKey('u', false);
        const s = (stuck++ & 1) ? 'tl' : 'tr'; setKey(s, true); await sleep(320); setKey(s, false);
        lastT = performance.now(); lastD = 1e9; close = false;
      }
    }
    pointerUp(); releaseAll();
    return Math.hypot(tx - P.x, tz - P.z) < 1.9 && Math.abs(ty - P.y) < 1.6;
  }
  function errOf(dx, dz) { return wrapPi(Math.atan2(-dz, dx) - (P.yaw || 0)); }
  async function holdRandom(ms) {
    const t0 = performance.now(); releaseAll(); let nextT = 0, keyInt = 0;
    while (performance.now() - t0 < ms) {
      const tn = performance.now() - t0;
      if (tn >= nextT) {
        nextT = tn + keyInt; keyInt = 160 + rnd() * 300;
        releaseAll();
        const r = rnd();
        if (r < 0.74) setKey('fw', true);
        if (r > 0.90) setKey('bk', true);
        if (rnd() < 0.40) setKey(rnd() < 0.5 ? 'tl' : 'tr', true);
        if (rnd() < 0.42) setKey(rnd() < 0.5 ? 'u' : 'd', true);
        if (rnd() < 0.14) pressSpace();
        if (rnd() < 0.30) dragCam((rnd() - 0.5) * 240, (rnd() - 0.5) * 120);
        P.invuln = 1e9; P.hp = P.maxHp; P.xp = 0;
        if (rnd() < 0.5) clearNearFish();
      }
      await sleep(30);
    }
    releaseAll();
  }

  // ============================== 6) 选点：各区按大小 + 体积间隔选 8 个石头/沉船附近点 ==============================
  function buildAnchors() {
    const anchors = {};
    const perZone = Math.max(1, CFG.perZone | 0);
    for (let zi = 0; zi < ZL.length; zi++) {
      const cands = OBJ.filter(o => o.kind !== 'wreck' && o.zone === zi && o.rad >= 0.55)
        .sort((a, b) => b.rad - a.rad);
      const picked = [];
      if (zi === 0) {
        // 沉船：按 3m xz 格取 3 个高点格（船头/中/船尾），作为 3 个 anchor
        const w = OBJ.find(o => o.kind === 'wreck');
        if (w) {
          const hm = new Map();
          for (const ti of w.ti) { const p = ti * 9; for (let k = 0; k < 3; k++) { const x = TV[p + k * 3], y = TV[p + k * 3 + 1], z = TV[p + k * 3 + 2];
            const key = Math.floor(x / 3) + ',' + Math.floor(z / 3); const c = hm.get(key); if (!c) hm.set(key, { x: (Math.floor(x / 3) + 0.5) * 3, z: (Math.floor(z / 3) + 0.5) * 3, top: y, bot: y, n: 1 }); else { if (y > c.top) c.top = y; if (y < c.bot) c.bot = y; c.n++; } } }
          const cells = Array.from(hm.values()).filter(c => c.n >= 3 && c.top > -5.5).sort((a, b) => b.top - a.top);
          const wp = [];
          for (const c of cells) { if (wp.length >= 3) break; if (wp.every(q => Math.hypot(q.x - c.x, q.z - c.z) > 7)) wp.push({ x: c.x, z: c.z, rad: 1.5, y0: c.bot, y1: c.top, kind: 'wreck', label: 'wreck-cell', uid: w.uid, zone: 0 }); }
          for (const q of wp) picked.push(q);
        }
      }
      for (const o of cands) {
        if (picked.length >= perZone) break;
        if (picked.some(q => Math.hypot(q.x - o.cx, q.z - o.cz) < 6)) continue;
        picked.push({ x: o.cx, z: o.cz, rad: Math.min(o.rad, 9), y0: o.y0, y1: o.top, kind: o.kind, label: o.label, uid: o.uid, zone: zi });
      }
      // 不足则放宽间隔/降阈值补齐
      if (picked.length < perZone) {
        for (const o of OBJ.filter(o => o.kind !== 'wreck' && o.zone === zi && o.rad >= 0.3).sort((a, b) => b.rad - a.rad)) {
          if (picked.length >= perZone) break;
          if (picked.some(q => Math.hypot(q.x - o.cx, q.z - o.cz) < 2.5)) continue;
          picked.push({ x: o.cx, z: o.cz, rad: Math.min(o.rad, 9), y0: o.y0, y1: o.top, kind: o.kind, label: o.label, uid: o.uid, zone: zi });
        }
      }
      anchors[zi] = picked.slice(0, perZone);
    }
    return anchors;
  }
  function halfH() {
    const f = P.f, sc = (f && f.scale) || 1;
    const h = (f && f.parts && f.parts.H) ? f.parts.H : (P.len * 0.4) / sc;
    return h * 0.5 * sc;
  }
  const layersOf = (s) => (s.layers && s.layers.length) ? s.layers : [{ x: s.x, z: s.z, y0: (s.y0 !== undefined ? s.y0 : -1e9), y1: (s.top !== undefined ? s.top : 1e9), r: s.r }];
  function solidClear(x, y, z, rb, hh, margin) {
    for (let i = 0; i < E.solids.length; i++) {
      const s = E.solids[i]; if (Math.abs(s.x - x) > rb + (s.r || 0) + 12) continue;
      const Ls = layersOf(s);
      for (let k = 0; k < Ls.length; k++) { const L = Ls[k]; if (y - hh >= L.y1 + 0.2 || y + hh <= L.y0 - 0.2) continue; if (Math.hypot(x - L.x, z - L.z) < L.r + rb + margin) return false; }
    }
    return true;
  }
  function hoverPoint(a, rb, hh, seed) {
    // 在 anchor 周围找一个「对全部碰撞体都留 ≥0.4m 余量」的悬停点：24 个方向 × 由近到远扫描，取最近可达的净空点。
    //（仅用于导航目标；检测仍只看真实网格）
    for (let relax = 0; relax < 2; relax++) {
      const margin = relax === 0 ? 0.4 : 0.08, step = relax === 0 ? 0.7 : 0.4;
      let best = null;
      for (let k = 0; k < 24; k++) {
        const ang = (seed * 2.399963 + k * 0.2618) % 6.2832, ca = Math.cos(ang), sa = Math.sin(ang);
        for (let dd = a.rad + rb + 0.9; dd <= a.rad + rb + 15; dd += step) {
          const x = a.x + ca * dd, z = a.z + sa * dd;
          if (Math.abs(x) > E.WORLD.halfW - 3 || Math.abs(z) > E.WORLD.halfD - 3) break;
          const fl = E.playerMinY(x, z);
          let y = (isFinite(a.y0) && isFinite(a.y1)) ? (a.y0 + a.y1) * 0.5 : fl + 1.5;
          y = Math.max(fl + 0.25, Math.min(y, Math.min(E.WORLD.yMax - 2.0, a.y1 + hh + 0.6)));
          if (a.kind === 'wreck') y = Math.max(fl + 0.3, Math.min(y, a.y1 - hh * 0.3));
          if (solidClear(x, y, z, rb, hh, margin)) { if (!best || dd < best.dd) best = { x: x, y: y, z: z, ang: ang, dd: dd }; break; }
        }
        if (best && best.dd <= a.rad + rb + 1.4) break;
      }
      if (best) return best;
    }
    const fl = E.playerMinY(a.x, a.z); const ang = seed * 2.4, dd = a.rad + rb + 1.6;
    return { x: a.x + Math.cos(ang) * dd, y: Math.max(fl + 0.3, Math.min((a.y0 + a.y1) * 0.5, a.y1)), z: a.z + Math.sin(ang) * dd, ang: ang, dd: dd };
  }
  async function setStage(st) {
    while (P.stage < st) { E.evolve(); await sleep(40); }
    P.invuln = 1e9; P.hp = P.maxHp; P.xp = 0; resetT = 3;
  }

  // ============================== 7) 主循环：按阶段巡游 5 区，每点真实操作 + 每帧监视 ==============================
  const anchors = buildAnchors();
  out.mesh.anchors = Object.keys(anchors).reduce((m, k) => { m[k] = anchors[k].map(a => ({ kind: a.kind, label: a.label, x: R2(a.x), y1: R2(a.y1), rad: R2(a.rad) })); return m; }, {});
  releaseAll();
  monOn = true; requestAnimationFrame(monFrame);
  const tStart = performance.now();
  let ptsDone = 0; const pCounter = {};
  for (let si = 0; si < CFG.stages.length; si++) {
    const st = CFG.stages[si];
    await setStage(st);
    clearNearFish();
    // 未解锁区跳过（真实规则：stage < ZONE_STAGE[zone.kind] 时软边界推回）
    const order = ZL.map((zn, i) => ({ i: i, zn: zn, need: (E.ZONE_STAGE && E.ZONE_STAGE[zn.kind]) || 0, d: Math.hypot(P.x - zn.x, P.z - zn.z) }))
      .filter(q => q.need <= st).sort((a, b) => a.d - b.d);
    for (const q of order) {
      const zi = q.i, list = anchors[zi] || [];
      for (let k = 0; k < list.length; k++) {
        const a = list[k], rb = P.len * 0.46, hh = halfH();
        const hp = hoverPoint(a, rb, hh, (zi * 8 + k + 1) * 0.7 + si * 1.3 + P.stage);
        const t1 = performance.now();
        const ok = await navTo(hp.x, hp.y, hp.z, CFG.navTimeout || 30000);
        const t2 = performance.now();
        P.invuln = 1e9; P.hp = P.maxHp; P.xp = 0;
        await holdRandom(CFG.holdMs);
        ptsDone++;
        const key = 's' + P.stage + '/' + q.zn.kind;
        pCounter[key] = (pCounter[key] || 0) + 1;
        if (!ok) out.navFails++;
        out.points.push({ stage: P.stage, zone: zi, kind: q.zn.kind, k: k, anchor: a.kind + ':' + a.label + '#' + a.uid, ax: R2(a.x), az: R2(a.z),
          tx: R2(hp.x), ty: R2(hp.y), tz: R2(hp.z), navOk: ok, navMs: Math.round(t2 - t1), holdMs: CFG.holdMs,
          end: [R2(P.x), R2(P.y), R2(P.z)], len: R2(P.len) });
      }
    }
  }
  releaseAll(); monOn = false; await sleep(120);
  try { out.fpsBefore = fpsBefore; out.fpsAfter = await E.measureFps(900); } catch (e) {}
  out.ms = Math.round(performance.now() - tStart);
  out.frames = frames; out.sampleChecks = sampleChecks; out.monitorPoints = ptsDone; out.pointsByStageZone = pCounter;
  out.minima = { fishDmin: +minFishD.toFixed(4), camDmin: +minCamD.toFixed(4), camTerrainD: +minTerrainD.toFixed(4), occlGap: +(minOcclGap === 1e9 ? 999 : minOcclGap).toFixed(3) };
  out.errors = (window.__errs || []).slice(0, 8);
  out.finished = true;
  return JSON.stringify(out);
})(window.__c6cfg)
