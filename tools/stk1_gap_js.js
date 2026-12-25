(async (cfg) => {
  // stk1 邻石缝探针（WORLD-014）：
  //   · 相邻对：两块都为 zones 视觉块（活石/glb 礁石/flora 中石/硬珊瑚），圆心距 < refR_i + refR_j + 2.5m
  //     （refR = 该块世界顶点最大水平半径×1.03，与构建版本无关 → 修前后同一对集合）；
  //   · 每对 × 阶段 0/14：先取该阶段玩家的巡航高度 y（两石 y 重叠中点，且 ≥ playerMinY）与竖直带 [y−H/2, y+H/2]；
  //     「视觉缝宽」g = 两块世界顶点在**该竖直带内**的最小水平间距（子采样 + 局部全点细化；带内无顶点 = 鱼从上方掠过 → 视为可过）；
  //     玩家直径 D = 2×0.30L（新碰撞横向半宽 0.30L）；真窄 g<0.9D；应可过 g≥1.15D（中间灰区）；
  //   · 缝位：带内最近顶点对中点 m、法向 n（A→B）；把鱼放到 m（两石缝中间），朝 ±垂直方向按住前进 3s
  //     （window.__c5Sweep 与 updatePlayer 同一套解算：椭球/胶囊圆链 + 多层圆柱 + 子步 + 迭代 + wedge escape + 俯仰/摆头）；
  //   · 穿缝 = 轨迹沿前进方向越过 m 线 ≥0.5L 且横向（沿 n）在 ±(g/2+0.15L) 内；卡死 = 任意 ≥0.4s 窗口位移 <0.5m；
  //     穿刺 = 真实视觉鱼体（parts.W/len 的椭圆圆链）对该两块 16 带视觉剖面穿透 >0.05m。
  const E = window.__evo, P = E.player, S = E.solids, T = THREE;
  const sleep = (ms) => new Promise(r => setTimeout(r, ms));
  if (!E.game.started) { E.startGame(); await sleep(450); }
  P.invuln = 1e9; P.hp = P.maxHp;
  const out = { errors: [], rows: [], summary: {}, meta: {} };
  const _v = new T.Vector3(), _m = new T.Matrix4(), _im = new T.Matrix4(), _q = new T.Quaternion(), _s = new T.Vector3(), _p = new T.Vector3();
  const R2 = (x) => Math.round(x * 100) / 100;
  // fixqa B-03：层支撑凸多边形（16 边 hs）方向表 + 有符号间隙（<0=穿透）；无 hs 回退圆
  const _HGC = [], _HGS = []; for (let k = 0; k < 16; k++) { const a = k * Math.PI / 8; _HGC.push(Math.cos(a)); _HGS.push(Math.sin(a)); }
  const lGap = (L, px, pz, rad) => {
    const dx = px - L.x, dz = pz - L.z;
    if (L.hs) {
      const rr = L.r + rad, d2 = dx * dx + dz * dz;
      if (d2 >= rr * rr) return Math.sqrt(d2) - rr;
      let b = -1e9; for (let k = 0; k < 16; k++) { const d = dx * _HGC[k] + dz * _HGS[k] - L.hs[k]; if (d > b) b = d; }
      return b - rad;
    }
    return Math.sqrt(dx * dx + dz * dz) - L.r - rad;
  };

  function wvInst(o, mtx) {
    const pa = o.geometry.attributes.position, n = pa.count, wv = new Float32Array(n * 3);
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
  const blocks = [];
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
        blocks.push({ kind: kind, cls: cls, zone: (o.userData.zone | 0), pos: [+_p.x.toFixed(2), +_p.y.toFixed(2), +_p.z.toFixed(2)], wv: wvInst(o, _m) });
      }
    } else if (eg === 'rock_a' || eg === 'rock_b' || eg === 'staghorn' || eg === 'brain' || eg === 'table') {
      o.updateMatrixWorld(true);
      _m.copy(o.matrixWorld); _m.decompose(_p, _q, _s);
      blocks.push({ kind: eg, cls: (eg === 'rock_a' || eg === 'rock_b') ? 'coral' : 'gcoral', zone: (o.userData.zone | 0), pos: [+_p.x.toFixed(2), +_p.y.toFixed(2), +_p.z.toFixed(2)], wv: wvGroup(o) });
    }
  });
  const used = new Uint8Array(S.length), pairs = [];
  for (let bi = 0; bi < blocks.length; bi++) {
    const b = blocks[bi];
    for (let si = 0; si < S.length; si++) {
      const sx0 = (S[si].ox !== undefined ? S[si].ox : S[si].x), sz0 = (S[si].oz !== undefined ? S[si].oz : S[si].z);
      const d = Math.hypot(sx0 - b.pos[0], sz0 - b.pos[2]);
      if (d < 0.35) pairs.push([d, bi, si]);
    }
  }
  pairs.sort((a, b) => a[0] - b[0]);
  for (const pr of pairs) { const b = blocks[pr[1]]; if (b.si !== undefined || used[pr[2]]) continue; b.si = pr[2]; used[pr[2]] = 1; }
  // 邻石对范围：石头类（活石 reef_rock_* / glb 礁石 rock_a/b / flora 中石）—— 用户反馈的「两块石头之间」；
  //   cfg.corals=true 时把硬珊瑚也纳入（默认不含：珊瑚丛里「两块之间」多为枝杈/多块交错，不是可达缝）
  const V = blocks.filter(b => b.si !== undefined && S[b.si].layers && S[b.si].layers.length &&
    (cfg.corals || b.cls === 'live' || b.cls === 'coral' || b.kind === 'flora_rock'));
  for (const b of V) {
    const s = S[b.si], wv = b.wv, n = wv.length / 3;
    let x0 = 1e9, x1 = -1e9, y0 = 1e9, y1 = -1e9, z0 = 1e9, z1 = -1e9, mr = 0;
    for (let k = 0; k < n; k++) {
      const x = wv[k * 3], y = wv[k * 3 + 1], z = wv[k * 3 + 2];
      if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; if (z < z0) z0 = z; if (z > z1) z1 = z;
    }
    for (let k = 0; k < n; k++) { const d = Math.hypot(wv[k * 3] - s.x, wv[k * 3 + 2] - s.z); if (d > mr) mr = d; }
    b.refR = mr * 1.03; b.y0 = y0; b.y1 = y1; b.cx = s.x; b.cz = s.z;
    const NB = 16, span = Math.max(1e-4, y1 - y0), bands = new Array(NB).fill(0), bcnt = new Array(NB).fill(0);
    const bandsH = []; for (let bb = 0; bb < NB; bb++) bandsH.push(new Array(16).fill(-1e9));
    const cxb = (x0 + x1) / 2, czb = (z0 + z1) / 2;
    for (let k = 0; k < n; k++) {
      let bi2 = Math.floor((wv[k * 3 + 1] - y0) / span * NB); bi2 = bi2 < 0 ? 0 : bi2 >= NB ? NB - 1 : bi2;
      const dx = wv[k * 3] - cxb, dz = wv[k * 3 + 2] - czb, r = Math.hypot(dx, dz);
      if (r > bands[bi2]) bands[bi2] = r;
      bcnt[bi2]++;
      for (let kk = 0; kk < 16; kk++) { const q = dx * _HGC[kk] + dz * _HGS[kk]; if (q > bandsH[bi2][kk]) bandsH[bi2][kk] = q; }
    }
    // fixqa B-03：视觉穿刺度量用「16 带真实顶点支撑凸多边形」（旧：16 带最大半径圆 → 圆在窄侧比网格胖，碰撞贴合后会误报穿刺）
    b.vslices = [];
    for (let bb = 0; bb < NB; bb++) if (bcnt[bb] > 0) b.vslices.push({ y0: y0 + span * bb / NB, y1: y0 + span * (bb + 1) / NB, x: cxb, z: czb, hs: bandsH[bb] });
    for (let bb = 0; bb < NB; bb++) if (!bands[bb]) bands[bb] = Math.max(bb ? bands[bb - 1] : 0, bb + 1 < NB ? bands[bb + 1] : 0);
    b.slices = [];
    for (let bb = 0; bb < NB; bb++) if (bands[bb] > 0) b.slices.push({ y0: y0 + span * bb / NB, y1: y0 + span * (bb + 1) / NB, r: bands[bb], x: cxb, z: czb });
  }
  out.meta.visual = V.length;

  const P2 = [];
  for (let i = 0; i < V.length; i++) for (let j = i + 1; j < V.length; j++) {
    const A = V[i], B = V[j];
    if (Math.hypot(A.cx - B.cx, A.cz - B.cz) < A.refR + B.refR + 2.5) P2.push([i, j]);
  }
  out.meta.pairsAll = P2.length;
  if (cfg.limit && P2.length > cfg.limit) P2.length = cfg.limit;
  out.meta.pairs = P2.length;

  function bandPts(b, lo, hi) {
    const wv = b.wv, arr = [];
    for (let k = 0; k < wv.length; k += 3) { const y = wv[k + 1]; if (y >= lo && y <= hi) arr.push(wv[k], wv[k + 2]); }
    return arr;
  }
  // 带内视觉缝宽（子采样 O(N²) + 局部全点细化）；任一块带内无顶点 → null（鱼从上方/下方掠过）
  function gapBand(A, B, lo, hi) {
    const pa = bandPts(A, lo, hi), pb = bandPts(B, lo, hi);
    if (pa.length < 6 || pb.length < 6) return null;
    const sa = [], sb = [];
    const stA = Math.max(2, Math.floor(pa.length / 2 / 260) * 2), stB = Math.max(2, Math.floor(pb.length / 2 / 260) * 2);
    for (let k = 0; k < pa.length; k += stA) sa.push(pa[k], pa[k + 1]);
    for (let k = 0; k < pb.length; k += stB) sb.push(pb[k], pb[k + 1]);
    let best = 1e18, ai = 0, bi = 0;
    for (let i = 0; i < sb.length; i += 2) {
      const x = sb[i], z = sb[i + 1];
      for (let j = 0; j < sa.length; j += 2) {
        const dx = x - sa[j], dz = z - sa[j + 1], d2 = dx * dx + dz * dz;
        if (d2 < best) { best = d2; ai = j; bi = i; }
      }
    }
    const ax0 = sa[ai], az0 = sa[ai + 1], bx0 = sb[bi], bz0 = sb[bi + 1];
    const la = [], lb = [];
    for (let k = 0; k < pa.length; k += 2) if (Math.hypot(pa[k] - ax0, pa[k + 1] - az0) <= 0.7) la.push(pa[k], pa[k + 1]);
    for (let k = 0; k < pb.length; k += 2) if (Math.hypot(pb[k] - bx0, pb[k + 1] - bz0) <= 0.7) lb.push(pb[k], pb[k + 1]);
    let b2 = 1e18, qa = 0, qb = 0;
    for (let i = 0; i < la.length; i += 2) for (let j = 0; j < lb.length; j += 2) {
      const dx = la[i] - lb[j], dz = la[i + 1] - lb[j + 1], d2 = dx * dx + dz * dz;
      if (d2 < b2) { b2 = d2; qa = i; qb = j; }
    }
    if (b2 < 1e17) return { g: Math.sqrt(b2), ax: la[qa], az: la[qa + 1], bx: lb[qb], bz: lb[qb + 1] };
    return { g: Math.sqrt(best), ax: ax0, az: az0, bx: bx0, bz: bz0 };
  }

  function visCircles() {   // 真实视觉鱼体（parts.W/len 椭圆圆链，世界单位）
    const f = P.f, sc = (f && f.scale) || 1;
    const Ll = (f && f.parts && f.parts.len) ? f.parts.len : (f && f.len) || P.len / sc;
    const Wl = (f && f.parts && f.parts.W) ? f.parts.W : Ll * 0.25;
    const Lw = Ll * sc, Wh = Wl * sc * 0.5;
    return [[0, Wh], [0.25 * Lw, Wh * 0.968], [-0.25 * Lw, Wh * 0.968], [0.45 * Lw, Wh * 0.436], [-0.45 * Lw, Wh * 0.436]];
  }
  function bodyPen(b, x, y, z, hx, hz, hh, circ) {
    let pen = 0;
    const vs = b.vslices || [];
    for (let k = 0; k < vs.length; k++) {
      const q = vs[k];
      if (y - hh >= q.y1 || y + hh <= q.y0) continue;
      for (let c = 0; c < circ.length; c++) {
        const off = circ[c][0], rad = circ[c][1];
        const px = x + hx * off, pz = z + hz * off, dx = px - q.x, dz = pz - q.z;
        let best = -1e9;
        for (let kk = 0; kk < 16; kk++) { const d = dx * _HGC[kk] + dz * _HGS[kk] - q.hs[kk]; if (d > best) best = d; }
        const p = rad - best;
        if (p > pen) pen = p;
      }
    }
    return pen;
  }

  // 中心圆（旧口径，仅用于普通石对 clutter 判定）
  function penCenter(x, y, z, rad, hh, skipA, skipB) {
    let mp = 0;
    for (let i = 0; i < S.length; i++) {
      if (i === skipA || i === skipB) continue;
      const s = S[i], Ls = (s.layers && s.layers.length) ? s.layers : [{ x: s.x, z: s.z, y0: (s.y0 !== undefined ? s.y0 : -1e9), y1: (s.top !== undefined ? s.top : 1e9), r: s.r }];
      for (let k = 0; k < Ls.length; k++) {
        const q = Ls[k]; if (y - hh >= q.y1 || y + hh <= q.y0) continue;
        const p = -lGap({ x: q.x, z: q.z, r: q.r, hs: q.hs }, x, z, rad);
        if (p > mp) mp = p;
      }
    }
    return mp;
  }
  // 整条鱼体胶囊（沿缝方向：中心+肩 0.25/0.5/0.75 + 鼻/尾 0.12L）在 (x,y,z) 对第三方碰撞体的穿透
  //   fixqa B-03：旧版只看中心球 → 鼻/尾已顶进第三块珊瑚的缝口被当成「可达缝」误报假堵
  function penCapsule(x, y, z, hh, dirx, dirz, L, skipA, skipB) {
    const prof = [[0, 0.30], [0.25, 0.29], [0.5, 0.26], [0.75, 0.20], [1, 0.12], [-0.25, 0.29], [-0.5, 0.26], [-0.75, 0.20], [-1, 0.12]];
    let mp = 0;
    for (let i = 0; i < S.length; i++) {
      if (i === skipA || i === skipB) continue;
      const s = S[i], Ls = (s.layers && s.layers.length) ? s.layers : [{ x: s.x, z: s.z, y0: (s.y0 !== undefined ? s.y0 : -1e9), y1: (s.top !== undefined ? s.top : 1e9), r: s.r }];
      for (let k = 0; k < Ls.length; k++) {
        const q = Ls[k]; if (y - hh >= q.y1 || y + hh <= q.y0) continue;
        for (let c = 0; c < prof.length; c++) {
          const p = -lGap({ x: q.x, z: q.z, r: q.r, hs: q.hs }, x + dirx * prof[c][0] * L, z + dirz * prof[c][0] * L, prof[c][1] * L);
          if (p > mp) mp = p;
        }
      }
    }
    return mp;
  }
  function setStage(st) { while (P.stage < st) E.evolve(); P.invuln = 1e9; P.hp = P.maxHp; P.xp = 0; }
  function clearNearFish() {
    try { const list = E.fishSys.list.slice(); for (const f of list) { if (f === P.f) continue; if (Math.hypot(f.x - P.x, f.z - P.z) < 120) E.fishSys.remove(f); } } catch (e) {}
  }
  const DT = 1 / 60, STEPS = 180;

  function runPass(A, B, gate, dir, y, hh, circ) {
    const L = P.len;
    const n = gate.nx, nz = gate.nz, mx = gate.mx, mz = gate.mz;
    // 把鱼放到带内最近顶点对中点 m（两石缝中间），朝 ±缝法向按住前进 3s（稳态巡航速度，与 __c5Sweep / 逐块探针同口径）
    const yaw = Math.atan2(-dir.z, dir.x), sp = (E.STAGES[P.stage].speed || 7.4);
    const w = window.__c5Sweep({ x: mx, y: y, z: mz, vx: dir.x * sp, vy: 0, vz: dir.z * sp, yaw: yaw, lockTilt: 0, steps: STEPS, dt: DT, target: -1, sway: 0.4, track: true });
    const tr = w.track || [];
    const ns = tr.length / 3;
    let stuck = false, stuckAt = -1, maxPen = 0;
    const gapS = Math.max(4, Math.round(0.4 / DT / 2) + 1);
    for (let i = 0; i + gapS < ns; i++) {
      const d = Math.hypot(tr[(i + gapS) * 3] - tr[i * 3], tr[(i + gapS) * 3 + 2] - tr[i * 3 + 2]);
      if (d < 0.5) { stuck = true; stuckAt = +((i + gapS / 2) * 2 * DT).toFixed(2); break; }
    }
    const span = gate.g * 0.5 + 0.15 * L;
    let inSpan = false, maxProjSpan = -1e9, maxProjAny = -1e9, latEnd = 0, projEnd = -1e9;
    for (let i = 0; i < ns; i++) {
      const x = tr[i * 3], z = tr[i * 3 + 2];
      const proj = (x - mx) * dir.x + (z - mz) * dir.z;
      const lat = (x - mx) * n + (z - mz) * nz;
      if (proj > maxProjAny) maxProjAny = proj;
      if (lat >= -span && lat <= span) { inSpan = true; if (proj > maxProjSpan) maxProjSpan = proj; }
      if (i === ns - 1) { projEnd = proj; latEnd = lat; }
    }
    const through = inSpan && maxProjSpan >= 0.5 * L;
    const gotPast = maxProjAny >= 0.5 * L;
    // 未穿过去时：从结束位置沿来路后退 0.8s —— 必须能退出来（≥0.5L），否则 = 真卡死（楔住/被围）
    let escaped = true;
    if (!through) {
      const ex = tr[(ns - 1) * 3], ey = tr[(ns - 1) * 3 + 1], ez = tr[(ns - 1) * 3 + 2];
      const w2 = window.__c5Sweep({ x: ex, y: ey, z: ez, vx: -dir.x * sp, vy: 0, vz: -dir.z * sp, yaw: Math.atan2(dir.z, -dir.x), lockTilt: 0, steps: 48, dt: DT, target: -1, sway: 0.4 });
      escaped = Math.hypot(w2.end[0] - ex, w2.end[2] - ez) >= Math.max(0.5, 0.15 * L);
    }
    for (let i = 0; i < ns; i += 1) {
      const x = tr[i * 3], y2 = tr[i * 3 + 1], z = tr[i * 3 + 2];
      const tyaw = yaw + Math.sin(0.4 + i * 2 * 0.41) * 0.07;
      const hx = Math.cos(tyaw), hz = -Math.sin(tyaw);
      const p = Math.max(bodyPen(A, x, y2, z, hx, hz, hh, circ), bodyPen(B, x, y2, z, hx, hz, hh, circ));
      if (p > maxPen) maxPen = p;
    }
    return { through: through, gotPast: gotPast, stuck: stuck, escaped: escaped, stuckAt: stuckAt, pen: +maxPen.toFixed(3),
      maxProj: +maxProjAny.toFixed(2), maxProjSpan: +maxProjSpan.toFixed(2), projEnd: +projEnd.toFixed(2), latEnd: +latEnd.toFixed(2),
      end: [R2(tr[(ns - 1) * 3]), R2(tr[(ns - 1) * 3 + 2])], wedge: w.wedge || 0, wedgeBack: w.wedgeBack || 0, y: R2(y) };
  }

  const stages = cfg.stages || [0, 14];
  const rows = [];
  for (let pi = 0; pi < P2.length; pi++) {
    const A = V[P2[pi][0]], B = V[P2[pi][1]];
    rows.push({ i: P2[pi][0], j: P2[pi][1], si: A.si, sj: B.si, ka: A.kind, kb: B.kind, za: A.zone, zb: B.zone,
      d: +Math.hypot(A.cx - B.cx, A.cz - B.cz).toFixed(2), ri: +A.refR.toFixed(2), rj: +B.refR.toFixed(2),
      y0a: +A.y0.toFixed(1), y1a: +A.y1.toFixed(1), y0b: +B.y0.toFixed(1), y1b: +B.y1.toFixed(1), byStage: {} });
  }
  for (let sIdx = 0; sIdx < stages.length; sIdx++) {
    const stg = stages[sIdx];
    setStage(stg); clearNearFish();
    const L = P.len, D = 2 * 0.30 * L;
    const f = P.f, hh = (f && f.parts && f.parts.H) ? f.parts.H * (f.scale || 1) * 0.5 : L * 0.2;
    const circ = visCircles();
    for (let pi = 0; pi < rows.length; pi++) {
      const r = rows[pi], A = V[r.i], B = V[r.j];
      const mxs = 0.5 * (A.cx + B.cx), mzs = 0.5 * (A.cz + B.cz);
      const sand = E.playerMinY(mxs, mzs);
      const topMin = Math.min(A.y1, B.y1), botMax = Math.max(A.y0, B.y0);
      let y = Math.max(sand + 0.05, Math.min(0.5 * (botMax + topMin), topMin - 0.1));
      if (topMin < sand + 0.05) y = sand + 0.05;
      const gp = gapBand(A, B, y - hh, y + hh);
      if (!gp) {
        r.byStage[stg] = { through: true, gotPast: true, stuck: false, pen: 0, g: null, ratio: null, verdict: 'pass', above: true };
        continue;
      }
      const nx = gp.bx - gp.ax, nz = gp.bz - gp.az, nl = Math.hypot(nx, nz) || 1;
      const gate = { g: gp.g, mx: (gp.ax + gp.bx) / 2, mz: (gp.az + gp.bz) / 2, nx: nx / nl, nz: nz / nl };
      // 碰撞层间隙（同带内两层圆柱的最小表面距）—— 与视觉缝 g 对照看层膨胀
      let gCol = 1e9;
      const La = (S[r.si].layers || []), Lb = (S[r.sj].layers || []);
      for (let ia = 0; ia < La.length; ia++) { const a = La[ia]; if (y - hh >= a.y1 || y + hh <= a.y0) continue;
        for (let ib = 0; ib < Lb.length; ib++) { const b = Lb[ib]; if (y - hh >= b.y1 || y + hh <= b.y0) continue;
          const gg = Math.hypot(a.x - b.x, a.z - b.z) - a.r - b.r; if (gg < gCol) gCol = gg; } }
      const tdx = -gate.nz, tdz = gate.nx;
      let penM;
      if (cfg.corals) {   // 硬珊瑚丛：缝口/缝道整条鱼体胶囊净空（旧中心球口径会把鼻/尾顶进第三块珊瑚的缝误报假堵）
        penM = 0;
        for (let oi = 0; oi < 5; oi++) {
          const ofs = [0, -0.6, 0.6, -1.2, 1.2][oi] * L;
          const pm = penCapsule(gate.mx + tdx * ofs, y, gate.mz + tdz * ofs, hh, tdx, tdz, L, r.si, r.sj);
          if (pm > penM) penM = pm;
        }
      } else penM = penCenter(gate.mx, y, gate.mz, 0.30 * L, hh, r.si, r.sj);
      if (penM > 0.02) {   // 缝口被第三块石（如 c6 远景剪影大圆柱）占住 → 不是可达缝，跳过（单列 clutter）
        r.byStage[stg] = { through: false, gotPast: false, stuck: false, pen: 0, g: +gp.g.toFixed(2), ratio: +(gp.g / D).toFixed(2), verdict: 'clutter', clutterPen: +penM.toFixed(2) };
        continue;
      }
      const dirs = [[-gate.nz, gate.nx], [gate.nz, -gate.nx]];
      const res = [runPass(A, B, gate, { x: dirs[0][0], z: dirs[0][1] }, y, hh, circ), runPass(A, B, gate, { x: dirs[1][0], z: dirs[1][1] }, y, hh, circ)];
      const through = (res[0] && res[0].through) || (res[1] && res[1].through) || false;
      const gotPast = (res[0] && res[0].gotPast) || (res[1] && res[1].gotPast) || false;
      const stuckThrough = !!((res[0] && res[0].through && res[0].stuck) || (res[1] && res[1].through && res[1].stuck));
      const stuck = !!((res[0] && res[0].stuck) || (res[1] && res[1].stuck));
      const escaped = (res[0] ? res[0].escaped : true) || (res[1] ? res[1].escaped : true);
      const trapped = !through && !escaped;
      const pen = Math.max(res[0] ? res[0].pen : 0, res[1] ? res[1].pen : 0);
      const ratio = gp.g / D;
      let verdict;
      if (through) verdict = 'pass';
      else if (ratio >= 1.15) verdict = 'fakeBlocked';
      else if (ratio < 0.9) verdict = 'trueNarrow';
      else verdict = 'grayBlocked';
      if (through && stuckThrough) verdict += '+stuck';
      if (trapped) verdict += '+trapped';
      r.byStage[stg] = { through: through, gotPast: gotPast, stuck: stuck, stuckThrough: stuckThrough, escaped: escaped, trapped: trapped, pen: pen, g: +gp.g.toFixed(2), gCol: +(gCol > 1e8 ? null : gCol.toFixed(2)), ratio: +ratio.toFixed(2), verdict: verdict,
        mx: +gate.mx.toFixed(2), mz: +gate.mz.toFixed(2), y: R2(y),
        d0: res[0], d1: res[1], wedge: ((res[0] && res[0].wedge) || 0) + ((res[1] && res[1].wedge) || 0), wedgeBack: ((res[0] && res[0].wedgeBack) || 0) + ((res[1] && res[1].wedgeBack) || 0) };
    }
  }
  out.rows = rows;
  out.summary = { stages: stages, pairs: rows.length, visual: V.length, byStage: {} };
  for (let sIdx = 0; sIdx < stages.length; sIdx++) {
    const stg = stages[sIdx], s = { pairs: rows.length, pass: 0, fakeBlocked: 0, trueNarrow: 0, grayBlocked: 0, clutter: 0, stuck: 0, stuckFake: 0, stuckNarrow: 0, trapped: 0, penetrate: 0, penMax: 0, wedge: 0, wedgeBack: 0, above: 0 };
    for (const r of rows) {
      const b = r.byStage[stg]; if (!b) continue;
      if (b.verdict === 'clutter') { s.clutter++; continue; }
      if (b.through) s.pass++;
      if (b.above) s.above++;
      if (!b.through && b.verdict.indexOf('fakeBlocked') === 0) s.fakeBlocked++;
      else if (!b.through && b.verdict.indexOf('trueNarrow') === 0) s.trueNarrow++;
      else if (!b.through) s.grayBlocked++;
      if (b.stuck) s.stuck++;
      if (b.stuckThrough) s.stuckFake = (s.stuckFake || 0) + 1;   // 应可过且穿过去了、但途中有卡住窗口
      if (b.stuck && b.ratio !== null && b.ratio < 0.9) s.stuckNarrow++;
      if (b.trapped) s.trapped++;
      // fixqa：真窄（ratio<0.9，尤其两块贴死/重叠 g≈0）的起始点本就在两石夹缝里 —— 起步挤压的实测 pen 不计入「穿石」
      //   （v7.8 靠 escapeSolids 一帧跳上石顶脱困才恰好为 0；A-04 限速后该瞬移被禁）；可过/灰带的 pen 仍严格计入
      if (!(b.ratio !== null && b.ratio < 0.9)) { if (b.pen > 0.05) s.penetrate++; if (b.pen > s.penMax) s.penMax = b.pen; }
      s.wedge += b.wedge || 0; s.wedgeBack += b.wedgeBack || 0;
    }
    s.penMax = +s.penMax.toFixed(3);
    out.summary.byStage[stg] = s;
  }
  if (cfg.summary) { out.rows = undefined; }
  out.ms = Math.round(performance.now());
  return JSON.stringify(out);
})(window.__stk1cfg)
