// cam2 / GP-009 相机探针：拖拽降敏 + 阻尼（不硬跟）+ 跟随阻尼 followK + 视角循环（跟随 → 第一人称 → 环绕）+ 平滑切换
// + 第一人称（鱼头 POV：相机在鱼头、隐藏自身、可环视、松手缓回中、不穿石/仍走 camResolvePosition+camFinalGuard）。
// 真实页面 + 真实 KeyboardEvent / PointerEvent / 按钮 click；只读 __evo/__camCtl 状态，不改玩法数值（仅复位取景/传送/清鱼/暂停刷鱼）。
(async () => {
  'use strict';
  const E = window.__evo, P = E.player, G = E.game, W = E.WORLD, cam = E.cam, C = window.__camCtl, C3 = E.camera;
  const sleep = (ms) => new Promise(r => setTimeout(r, ms));
  const raf = () => new Promise(r => requestAnimationFrame(r));
  const wrap = (a) => { while (a > Math.PI) a -= Math.PI * 2; while (a < -Math.PI) a += Math.PI * 2; return a; };
  const r = (v, n) => (v === null || v === undefined || !isFinite(v)) ? null : +(+v).toFixed(n === undefined ? 3 : n);
  const out = { view: [innerWidth, innerHeight], mobile: !!window.__camProbeCfg.mobile, consts: {}, errors: [], T: {} };
  const _tm = (k, t0) => { out.T[k] = +(performance.now() - t0).toFixed(0); };
  const $ = (id) => document.getElementById(id);
  let _t = performance.now();
  if (!G.started) { E.startGame(); await sleep(700); }
  _tm('setup', _t); _t = performance.now();
  const quiesce = () => { G.spawnT = 1e9; G.predT = 1e9; G.eventT = 1e9; G.pickupT = 1e9; P.invuln = 1e9; P.hp = P.maxHp; P.xp = 0; P.stamina = P.maxStamina; G.gardenT = 1e9; G.lanternT = 1e9; G.giantT = 1e9; };
  const clearFish = () => { for (const f of E.fishSys.list.slice()) if (f !== P.f) E.fishSys.remove(f); };
  const kd = (k) => window.dispatchEvent(new KeyboardEvent('keydown', { key: k, code: 'Key' + k.toUpperCase(), bubbles: true }));
  const ku = (k) => window.dispatchEvent(new KeyboardEvent('keyup', { key: k, code: 'Key' + k.toUpperCase(), bubbles: true }));
  const hold = async (k, dur, tick) => {
    const t0 = G.time; kd(k);
    for (let i = 0; i < 900; i++) { await raf(); quiesce(); if (tick) tick(); if (G.time - t0 >= dur) break; }
    ku(k);
  };
  const lookYaw = () => { const v = new THREE.Vector3(); C3.getWorldDirection(v); return Math.atan2(-v.z, v.x); };
  const dirVec = () => { const v = new THREE.Vector3(); C3.getWorldDirection(v); return [v.x, v.y, v.z]; };
  const quietSpot = () => {
    const zs = E.zoneList() || []; let best = null;
    for (let x = -W.halfW + 26; x <= W.halfW - 26; x += 8) for (let z = -W.halfD + 26; z <= W.halfD - 26; z += 8) {
      let ok = true;
      for (const zn of zs) { if (E.zoneNeed(zn) > P.stage && Math.hypot(x - zn.x, z - zn.z) < zn.r + 14) { ok = false; break; } }
      if (!ok) continue;
      let dmin = 1e9;
      for (const s of E.solids) { if (Math.abs(s.x - x) > 80 || Math.abs(s.z - z) > 80) continue; const d = Math.hypot(s.x - x, s.z - z) - s.r; if (d < dmin) dmin = d; }
      if (!best || dmin > best.clear) best = { x: x, z: z, clear: dmin };
    }
    return best || { x: 0, z: 0, clear: 0 };
  };
  const spot = quietSpot();
  const bodyH = () => { const sc = P.f.scale || 1, parts = P.f.parts || {}; return parts.H ? parts.H * sc : P.len * 0.4; };
  const yOpen = Math.min(W.yMax - 3.5, Math.max(24, E.playerMinY(spot.x, spot.z) + bodyH() * 0.5 + 3));
  // 期望鱼头（与 main.js fpHeadPos 独立同式：体前 0.42L、背高 +0.1H，含渲染俯仰 tilt）
  const headPos = () => {
    const tl = P.tilt || 0, yaw = P.yaw || 0, ct = Math.cos(tl), st = Math.sin(tl), cy = Math.cos(yaw), sy = Math.sin(yaw);
    const d = 0.42 * P.len, h = 0.10 * bodyH();
    return [P.x + ct * cy * d - st * cy * h, P.y + st * d + ct * h, P.z - ct * sy * d + st * sy * h];
  };
  const headErr = () => { const h = headPos(); return Math.hypot(C3.position.x - h[0], C3.position.y - h[1], C3.position.z - h[2]); };
  const viewDirY = () => Math.max(-1.35, Math.min(1.35, cam.tilt + (P.tilt || 0) * 0.5));
  const expectDir = () => { const yv = (P.yaw || 0) + cam.pan, pv = viewDirY(), cp = Math.cos(pv); return [Math.cos(yv) * cp, Math.sin(pv), -Math.sin(yv) * cp]; };
  const dirErr = () => { const d = dirVec(), e = expectDir(); return Math.acos(Math.max(-1, Math.min(1, d[0] * e[0] + d[1] * e[1] + d[2] * e[2]))); };
  const cv = E.renderer.domElement;
  const rect = () => cv.getBoundingClientRect();
  const pev = (type, id, x, y, extra) => cv.dispatchEvent(new PointerEvent(type, Object.assign({ bubbles: true, cancelable: true, pointerId: id, pointerType: 'mouse', button: 2, buttons: 2, clientX: x, clientY: y }, extra || {})));
  const put = async (yaw, x, z, y) => {
    clearFish(); quiesce();
    P.x = x === undefined ? spot.x : x; P.z = z === undefined ? spot.z : z; P.y = y === undefined ? yOpen : y;
    P.vx = P.vy = P.vz = 0; P.yaw = yaw || 0; P.tilt = 0; P.dashT = 0; P.chomp = 0; P.biteKick = 0;
    cam.manualT = -9; cam.dQy = 0; cam.dQp = 0; cam.dzX = 0; cam.dzY = 0; cam.pitchGoal = null;
    await raf(); quiesce(); clearFish();
    await raf(); quiesce(); clearFish();
  };
  const settleAnchor = async (maxT) => {   // 等第三人称锚点（cam.lx/ly/lz，dt*4.5 平滑）追上鱼（传送后必等，否则把锚点追赶算进过渡步长）
    const t0 = G.time;
    while (G.time - t0 < (maxT || 3.0)) { await raf(); quiesce(); if (Math.hypot(cam.lx - P.x, cam.ly - P.y, cam.lz - P.z) < 0.08) return r(G.time - t0, 2); }
    return null;
  };
  const settleMode = async (maxT) => {   // 等 fpK 落到当前模式目标（0=第三人称 / 1=第一人称）
    const t0 = G.time, tgt = C.mode() === 'fp' ? 1 : 0;
    while (G.time - t0 < (maxT || 2.5)) { await raf(); quiesce(); if (cam.fpK === tgt) return r(G.time - t0, 2); }
    return null;
  };
  const settleFollow = async (maxT) => {
    const t0 = G.time;
    while (G.time - t0 < (maxT || 4.0)) { await raf(); quiesce(); if (Math.abs(wrap(cam.yaw - ((P.yaw || 0) - Math.PI / 2))) < 0.03) return r(G.time - t0, 2); }
    return null;
  };
  const camFovTgt = () => { const a = innerWidth / Math.max(1, innerHeight); return a < 0.8 ? 78 : 72; };
  let pid = 300;

  out.consts = JSON.parse(JSON.stringify(C.consts));
  out.consts.modes = C.modes.slice();

  // ===================== A. follow：↺ 1.0s 相机/鱼 yaw 比（followK 6.0→3.6/3.2） =====================
  { let n = 0; while (C.mode() !== 'follow' && n++ < 4) C.next(); }   // 保证从 follow 开始
  await put(0); await settleFollow(4.0);
  {
    let dy = 0, dc = 0, py = P.yaw, pc = cam.yaw, lagMax = 0; const t0 = G.time;
    kd('a');
    for (let i = 0; i < 600; i++) { await raf(); quiesce(); dy += wrap(P.yaw - py); py = P.yaw; dc += wrap(cam.yaw - pc); pc = cam.yaw; lagMax = Math.max(lagMax, Math.abs(wrap(cam.yaw - ((P.yaw || 0) - Math.PI / 2)))); if (G.time - t0 >= 1.0) break; }
    ku('a');
    const tc = G.time; let convT = null;
    for (let i = 0; i < 400; i++) { await raf(); quiesce(); if (Math.abs(wrap(cam.yaw - ((P.yaw || 0) - Math.PI / 2))) < 0.12) { convT = G.time - tc; break; } if (G.time - tc > 4) break; }
    out.A_followTurn = { dyaw: r(dy), dcamYaw: r(dc), ratio: r(dc / dy), sameDir: dy * dc > 0, lagMax: r(lagMax), convT: r(convT, 2) };
  }

  _tm('A', _t); _t = performance.now();
  // ===================== B. 拖拽灵敏度：200px → 转角（旧 0.006 rad/px = 1.2 rad） =====================
  await put(0); await settleFollow(4.0);
  {
    const rc = rect(), cx = rc.left + rc.width * 0.5, cy = rc.top + rc.height * 0.5;
    const c0 = cam.yaw, id = ++pid;
    pev('pointerdown', id, cx, cy);
    for (let i = 1; i <= 10; i++) { await raf(); quiesce(); pev('pointermove', id, cx + i * 20, cy); }
    for (let j = 0; j < 8; j++) await raf();
    const mid = cam.yaw;
    pev('pointerup', id, cx + 200, cy, { buttons: 0 });
    for (let j = 0; j < 12; j++) await raf();
    const tot = wrap(cam.yaw - c0);
    await sleep(120);
    const tot2 = wrap(cam.yaw - c0);
    out.B_drag = { px: 200, dragCamDelta: r(tot), afterRelease: r(tot2), radPerPx: r(Math.abs(tot) / 200, 5), oldRadPerPx: 0.006, oldDelta: 1.2,
      reducePct: r(1 - Math.abs(tot) / 1.2, 3), pendingEnd: r(Math.hypot(cam.dQy || 0, cam.dQp || 0), 5), mid: r(mid - c0) };
  }
  // B2. 单次 40px 冲激：第一帧只吃掉 <85%（指数阻尼，不硬跟），≥2 帧才到 90%
  {
    const rc = rect(), cx = rc.left + rc.width * 0.5, cy = rc.top + rc.height * 0.5;
    cam.manualT = -9; await raf(); quiesce();
    const c0 = cam.yaw, id = ++pid, target = 40 * 0.0026;
    pev('pointerdown', id, cx, cy);
    await raf(); quiesce();
    pev('pointermove', id, cx + 40, cy);
    const ys = [];
    for (let i = 0; i < 12; i++) { await raf(); quiesce(); ys.push(wrap(cam.yaw - c0)); }
    pev('pointerup', id, cx + 40, cy, { buttons: 0 });
    let n90 = 0; for (let i = 0; i < ys.length; i++) { if (Math.abs(ys[i]) >= 0.9 * target) { n90 = i + 1; break; } }
    out.B2_impulse = { raw: r(target), first: r(ys[0]), total: r(ys[ys.length - 1]), firstRatio: r(Math.abs(ys[0]) / target, 3), framesTo90: n90, frames: ys.map(v => r(v, 4)) };
  }

  _tm('B', _t); _t = performance.now();
  // ===================== C. 60 帧抖动输入（手抖式 22/6px 交替）：cam yaw 二阶差 vs 硬跟基线 =====================
  await put(0); await settleFollow(4.0);
  {
    const rc = rect(), cx = rc.left + rc.width * 0.5, cy = rc.top + rc.height * 0.5, id = ++pid;
    const dxs = []; for (let i = 0; i < 60; i++) dxs.push(i % 2 ? 6 : 22);
    let hardD2 = 0; for (let i = 1; i < 60; i++) hardD2 += Math.abs(0.006 * (dxs[i] - dxs[i - 1])); hardD2 /= 59;
    const ys = [], c0 = cam.yaw; let px = 0, i60 = 0;
    pev('pointerdown', id, cx, cy);
    await new Promise((resolve) => {
      const step = () => {
        ys.push(wrap(cam.yaw - c0));
        if (i60 >= 60) { resolve(); return; }
        px += dxs[i60]; i60++;
        pev('pointermove', id, cx + px, cy);
        requestAnimationFrame(step);
      };
      requestAnimationFrame(step);
    });
    pev('pointerup', id, cx + px, cy, { buttons: 0 });
    const d1 = []; for (let i = 1; i < ys.length; i++) d1.push(ys[i] - ys[i - 1]);
    let d2 = 0; for (let i = 1; i < d1.length; i++) d2 += Math.abs(d1[i] - d1[i - 1]); d2 /= (d1.length - 1);
    const mean = d1.reduce((a, b) => a + b, 0) / d1.length;
    const sd = Math.sqrt(d1.reduce((a, b) => a + (b - mean) * (b - mean), 0) / d1.length);
    out.C_smooth60 = { frames: 60, meanAbsD2: r(d2, 5), hardMeanAbsD2: r(hardD2, 5), d2Ratio: r(d2 / hardD2, 3), stepCV: r(sd / Math.abs(mean), 3), meanStep: r(mean, 4), d1: d1.slice(0, 20).map(v => r(v, 4)) };
  }

  _tm('C', _t); _t = performance.now();
  // ===================== D. 视角循环（按钮 click / c / v）：follow → fp → orbit → follow =====================
  await put(0); await settleFollow(4.0);
  {
    const seq = [], btn = $('btn-cam');
    const st = () => ({ mode: C.mode(), btn: btn ? btn.textContent : '', on: btn ? btn.classList.contains('on') : null });
    seq.push(st());
    btn.click(); await raf(); seq.push(st());
    btn.click(); await raf(); seq.push(st());
    btn.click(); await raf(); seq.push(st());
    kd('c'); await raf(); seq.push(st());
    kd('c'); await raf(); seq.push(st());
    kd('v'); await raf(); seq.push(st());
    kd('v'); await raf(); seq.push(st());
    out.D_cycle = { seq: seq, modes: C.modes.slice() };
    while (C.mode() !== 'follow') C.next();     // 收尾：回到 follow 并等过渡走完（fpK=0），避免残留半程混合影响下面的测量
    out.D_cycle.settle = await settleMode(2.5);
    out.D_cycle.fpK = cam.fpK;
  }

  _tm('D', _t); _t = performance.now();
  // ===================== E. 过渡：follow → fp（0.3s 平滑，无瞬跳） =====================
  while (C.mode() !== 'follow') C.next();
  await put(0); await settleMode(2.5); await settleFollow(4.0); await settleAnchor(3.0);
  {
    const p0 = C3.position.clone(), f0 = C3.fov, t0 = G.time;
    C.next();
    const rec = [];
    for (let i = 0; i < 44; i++) { await raf(); quiesce(); rec.push({ x: C3.position.x, y: C3.position.y, z: C3.position.z, fov: C3.fov, k: cam.fpK, t: G.time - t0 }); if (i > 8 && cam.fpK === 1) break; }
    let prev = { x: p0.x, y: p0.y, z: p0.z, fov: f0 }, maxStep = 0, maxDfov = 0, nMid = 0, durT = null;
    const total = Math.hypot(rec[rec.length - 1].x - p0.x, rec[rec.length - 1].y - p0.y, rec[rec.length - 1].z - p0.z);
    for (const s of rec) {
      maxStep = Math.max(maxStep, Math.hypot(s.x - prev.x, s.y - prev.y, s.z - prev.z)); maxDfov = Math.max(maxDfov, Math.abs(s.fov - prev.fov)); prev = s;
      if (s.k > 0 && s.k < 1) nMid++;
      if (durT === null && s.k >= 1) durT = s.t;
    }
    const cs = C.state();
    out.E_toFp = { mode: cs.mode, btn: cs.btn, fov0: r(f0, 2), fovEnd: r(rec[rec.length - 1].fov, 2), fovTgt: r(camFovTgt(), 2),
      pathLen: r(total, 3), maxStep: r(maxStep, 3), maxStepRel: r(maxStep / Math.max(0.001, total), 3), maxDfov: r(maxDfov, 2), nMid: nMid, durT: r(durT, 3),
      headErr: r(headErr(), 4), dirErr: r(dirErr(), 4), selfHidden: cs.selfHidden, rootVisible: P.f.root.visible, cross: cs.cross, meOff: $('me').classList.contains('off'), fpK: cs.fpK };
  }

  _tm('E', _t); _t = performance.now();
  // ===================== F. 第一人称：相机在鱼头 / 隐藏自身 / 准星 / FOV =====================
  {
    const cs = C.state(), h = headPos();
    out.F_fp = { mode: cs.mode, fp: cs.fp, fpK: cs.fpK, fov: r(C3.fov, 2), headErr: r(headErr(), 4), dirErr: r(dirErr(), 4), selfHidden: cs.selfHidden,
      rootVisible: P.f.root.visible, cross: cs.cross, btn: cs.btn, camDist: r(Math.hypot(C3.position.x - P.x, C3.position.y - P.y, C3.position.z - P.z), 3),
      aimLen: r(0.42 * P.len, 3), expectHead: [r(h[0], 2), r(h[1], 2), r(h[2], 2)], camPos: [r(C3.position.x, 2), r(C3.position.y, 2), r(C3.position.z, 2)] };
  }
  _tm('F', _t); _t = performance.now();
  // ===================== G. 第一人称转向/升降：视线跟着鱼头走 =====================
  {
    let dy = 0, py = P.yaw, dc = 0, pc = lookYaw(), headMax = 0; const t0 = G.time;
    kd('a');
    for (let i = 0; i < 300; i++) { await raf(); quiesce(); dy += wrap(P.yaw - py); py = P.yaw; const ly = lookYaw(); dc += wrap(ly - pc); pc = ly; headMax = Math.max(headMax, headErr()); if (G.time - t0 >= 0.5) break; }
    ku('a');
    const y0 = P.y, t1 = G.time; let upMax = 0;
    kd('q');
    for (let i = 0; i < 300; i++) { await raf(); quiesce(); upMax = Math.max(upMax, headErr()); if (G.time - t1 >= 0.45) break; }
    ku('q');
    out.G_fpTurn = { dyaw: r(dy), dcamYaw: r(dc), ratio: r(dc / dy), headErrMax: r(headMax, 4), dy: r(P.y - y0, 3), headErrMaxUp: r(upMax, 4), tilt: r(P.tilt, 3) };
  }
  _tm('G', _t); _t = performance.now();
  // ===================== H. 第一人称环视：拖拽 pan/tilt（不改鱼朝向）+ 松手 hold 后缓回中 =====================
  {
    const rc = rect(), cx = rc.left + rc.width * 0.5, cy = rc.top + rc.height * 0.5, id = ++pid;
    const y0 = P.yaw, p0 = cam.pan, t0 = cam.tilt, head0 = headErr();
    pev('pointerdown', id, cx, cy);
    for (let i = 1; i <= 6; i++) { await raf(); quiesce(); pev('pointermove', id, cx + i * 15, cy); }
    for (let j = 0; j < 6; j++) await raf();
    const pan1 = cam.pan, dirErrMid = dirErr(), headMid = headErr();
    const dbgMid = { camY: r(C3.position.y, 2), headY: r(headPos()[1], 2), vy: r(P.vy, 2), tilt: r(P.tilt, 3), gN: cam.guardN, pN: cam.fpN };
    pev('pointerup', id, cx + 90, cy, { buttons: 0 });
    const tRel = G.time; let panHold = null, panEnd = null, dirAfter = dirErr();
    for (let i = 0; i < 500; i++) {
      await raf(); quiesce(); const el = G.time - tRel;
      if (panHold === null && el >= 0.75) panHold = cam.pan;
      if (el >= 2.5) { panEnd = cam.pan; break; }
    }
    const dyaw = wrap(P.yaw - y0);
    // 俯仰限位：向下拖 400px 再向上 800px
    const id2 = ++pid;
    pev('pointerdown', id2, cx, cy);
    for (let i = 1; i <= 12; i++) { await raf(); quiesce(); pev('pointermove', id2, cx, cy + i * 80); }
    for (let j = 0; j < 8; j++) await raf();
    const tiltDown = cam.tilt;
    for (let i = 1; i <= 24; i++) { await raf(); quiesce(); pev('pointermove', id2, cx, cy + 960 - i * 80); }
    for (let j = 0; j < 8; j++) await raf();
    const tiltUp = cam.tilt;
    pev('pointerup', id2, cx, cy - 960, { buttons: 0 });
    out.H_fpDrag = { panDelta: r(pan1 - p0), expectPan: r(-6 * 15 * 0.0026), yawChanged: r(dyaw), headErr0: r(head0, 3), headErrMid: r(headMid, 4), dbgMid: dbgMid, dirErrMid: r(dirErrMid, 4),
      panHold08: r(panHold), panEnd32: r(panEnd), tiltDown: r(tiltDown), tiltUp: r(tiltUp), tiltMin: C.consts.CAM_FP.tiltMin, tiltMax: C.consts.CAM_FP.tiltMax, dirErrAfter: r(dirAfter, 4) };
  }
  _tm('H', _t); _t = performance.now();
  // ===================== I. 第一人称贴石：不穿石（camResolvePosition 小半径推离 + camFinalGuard 仍每帧调用） =====================
  {
    const solids = E.solids.filter(s => s.r >= 2.0).sort((a, b) => b.r - a.r).slice(0, 4);
    const rocks = [];
    let frames = 0, inside = 0, under = 0, minGap = 1e9, guard0 = cam.guardN || 0, fpN0 = cam.fpN || 0, nearOk = 0, tried = 0;
    for (const s of solids) {
      const L = (s.layers && s.layers.length) ? s.layers[0] : s;
      const top = L.y1 !== undefined ? L.y1 : (s.top !== undefined ? s.top : E.env.seabedY(s.x, s.z) + 6);
      const y0r = L.y0 !== undefined ? L.y0 : E.env.seabedY(s.x, s.z);
      let placed = false;
      for (let k = 0; k < 8 && !placed; k++) {
        const ang = k * 0.7853981634 + 0.31;
        const dist = s.r + 0.46 * P.len + 0.7;
        const x = s.x + Math.cos(ang) * dist, z = s.z + Math.sin(ang) * dist;
        if (Math.abs(x) > W.halfW - 4 || Math.abs(z) > W.halfD - 4) continue;
        const y = Math.min(W.yMax - 3.5, Math.max(E.playerMinY(x, z) + 0.05, Math.min(top - 1.2, Math.max(y0r + 1.2, (y0r + top) * 0.5))));
        if (y < E.playerMinY(x, z) || y > W.yMax - 1.2) continue;
        if (y > top + 0.5) continue;
        tried++;
        let gn = 0; while (C.mode() !== 'fp' && gn++ < 4) C.next();
        await put(Math.atan2(-(s.z - z), s.x - x), x, z, y);    // 面朝石心（前向 = (cos yaw, −sin yaw)）
        for (let i = 0; i < 60; i++) { await raf(); quiesce(); if (cam.fpK === 1) break; }
        const t0 = G.time; let f0 = 0, in0 = 0, un0 = 0, mg = 1e9, hm = 0;
        kd('w');
        for (let i = 0; i < 200; i++) {
          await raf(); quiesce(); f0++;
          const cp = C3.position;
          for (const q of E.solids) {
            const Q = (q.layers && q.layers.length) ? q.layers[0] : q;
            const dd = Math.hypot(cp.x - Q.x, cp.z - Q.z), yy0 = Q.y0 !== undefined ? Q.y0 : -1e9, yy1 = Q.y1 !== undefined ? Q.y1 : (q.top !== undefined ? q.top : 1e9);
            if (cp.y > yy0 - 0.02 && cp.y < yy1 + 0.02) { mg = Math.min(mg, dd - Q.r); if (dd < Q.r - 0.02) in0++; }
          }
          if (cp.y < E.env.seabedY(cp.x, cp.z) + 0.12) un0++;
          hm = Math.max(hm, headErr());
          if (G.time - t0 >= 0.8) break;
        }
        ku('w');
        frames += f0; inside += in0; under += un0; minGap = Math.min(minGap, mg);
        const dNear = Math.hypot(P.x - s.x, P.z - s.z) - s.r;
        if (dNear < 0.46 * P.len + 1.0) nearOk++;
        rocks.push({ r: r(s.r, 1), frames: f0, dNear: r(dNear, 2), minGap: r(mg, 3), inside: in0, headErrMax: r(hm, 3) });
        placed = true;
      }
      if (!placed) rocks.push({ r: r(s.r, 1), skipped: 1 });
    }
    out.I_fpRocks = { rocks: rocks, frames: frames, inside: inside, under: under, minGap: r(minGap, 3), guardPulls: (cam.guardN || 0) - guard0, fpGuardFrames: (cam.fpN || 0) - fpN0, nearOk: nearOk, tried: tried, fpK: r(cam.fpK, 2), mode: C.mode() };
  }

  _tm('I', _t); _t = performance.now();
  // ===================== J. 退出第一人称：平滑回到第三人称（fp→orbit→follow）+ 自身恢复显示 =====================
  {
    await put(0); await settleFollow(4.0); await settleAnchor(3.0);
    while (C.mode() !== 'fp') C.next();
    await settleMode(2.5);
    const p0 = C3.position.clone(), f0 = C3.fov, t0 = G.time;
    const dbg = { dist: r(cam.dist, 2), base: r(cam.baseDist, 2), occ: r(cam.occ, 2), yaw: r(cam.yaw, 2), pitch: r(cam.pitch, 2), fpK: cam.fpK };
    const nx = C.next();                        // fp → orbit
    const rec = [];
    for (let i = 0; i < 44; i++) { await raf(); quiesce(); rec.push({ x: C3.position.x, y: C3.position.y, z: C3.position.z, fov: C3.fov, k: cam.fpK, t: G.time - t0 }); if (i > 8 && cam.fpK === 0) break; }
    let prev = { x: p0.x, y: p0.y, z: p0.z, fov: f0 }, maxStep = 0, maxDfov = 0, nMid = 0, durT = null;
    const total = Math.hypot(rec[rec.length - 1].x - p0.x, rec[rec.length - 1].y - p0.y, rec[rec.length - 1].z - p0.z);
    for (const s of rec) { maxStep = Math.max(maxStep, Math.hypot(s.x - prev.x, s.y - prev.y, s.z - prev.z)); maxDfov = Math.max(maxDfov, Math.abs(s.fov - prev.fov)); prev = s; if (s.k > 0 && s.k < 1) nMid++; if (durT === null && s.k <= 0) durT = s.t; }
    const cs = C.state();
    out.J_back = { nx: nx, dbg: dbg, mode: cs.mode, btn: cs.btn, fov0: r(f0, 2), fovEnd: r(rec[rec.length - 1].fov, 2), maxStepRel: r(maxStep / Math.max(0.001, total), 3), pathLen: r(total, 3), maxDfov: r(maxDfov, 2), nMid: nMid, durT: r(durT, 3), fpK: cs.fpK,
      rootVisible: P.f.root.visible, selfHidden: cs.selfHidden, cross: cs.cross, meOff: $('me').classList.contains('off'), lag: r(wrap(cam.yaw - ((P.yaw || 0) - Math.PI / 2))) };
    // orbit → follow：方位回到鱼尾后方、自身恢复显示
    const nx2 = C.next();
    const t1 = G.time; let lagAbs = 9;
    for (let i = 0; i < 300; i++) { await raf(); quiesce(); lagAbs = Math.abs(wrap(cam.yaw - ((P.yaw || 0) - Math.PI / 2))); if (lagAbs < 0.08 || G.time - t1 > 4.0) break; }
    out.J_back2 = { nx: nx2, mode: C.mode(), lagAbs: r(lagAbs, 3), rootVisible: P.f.root.visible, cross: C.state().cross, fov: r(C3.fov, 2), btn: C.state().btn };
  }

  _tm('J', _t); _t = performance.now();
  // ===================== K. HUD：第一人称按钮（长文案）在视口内、与其它 HUD 不重叠（手机 390×844 / 桌面） =====================
  {
    while (C.mode() !== 'fp') C.next();
    for (let i = 0; i < 40; i++) { await raf(); quiesce(); if (cam.fpK === 1) break; }
    const ids = ['hud-tl', 'hud-tr', 'zoom-pad', 'btn-cam', 'move-pad', 'btn-dash', 'btn-stealth', 'mm-wrap'];
    const rs = {}; for (const id of ids) { const e = $(id); if (!e) continue; const b = e.getBoundingClientRect(); const cs = getComputedStyle(e); if (cs.display === 'none') continue; rs[id] = { x: +b.x.toFixed(1), y: +b.y.toFixed(1), w: +b.width.toFixed(1), h: +b.height.toFixed(1) }; }
    const ov = []; const isAnc = (a, b) => { const ea = $(a), eb = $(b); return ea.contains(eb) || eb.contains(ea); };
    const keys = Object.keys(rs);
    for (let i = 0; i < keys.length; i++) for (let j = i + 1; j < keys.length; j++) {
      if (isAnc(keys[i], keys[j])) continue;
      const a = rs[keys[i]], b = rs[keys[j]];
      const ox = Math.min(a.x + a.w, b.x + b.w) - Math.max(a.x, b.x), oy = Math.min(a.y + a.h, b.y + b.h) - Math.max(a.y, b.y);
      if (ox > 1 && oy > 1) ov.push([keys[i], keys[j], +ox.toFixed(1), +oy.toFixed(1)]);
    }
    const oov = []; for (const k of keys) { const a = rs[k]; if (a.x < -0.5 || a.y < -0.5 || a.x + a.w > innerWidth + 0.5 || a.y + a.h > innerHeight + 0.5) oov.push(k); }
    out.K_hud = { btn: C.state().btn, rects: rs, overlaps: ov, outOfView: oov, scrollW: document.documentElement.scrollWidth, vw: innerWidth, vh: innerHeight };
    while (C.mode() !== 'follow') C.next();
    for (let i = 0; i < 40; i++) { await raf(); quiesce(); if (cam.fpK === 0) break; }
  }
  _tm('K', _t); _t = performance.now();
  out.errors = (window.__errs || []).slice(0, 10);
  return JSON.stringify(out);
})()
