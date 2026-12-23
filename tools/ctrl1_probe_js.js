// ctrl1 操控探针（真实游戏、真实按键事件）：分阶段测转向 / 转弯半径 / 滑行 / 靠石挣脱 / 相机取景 / 基本键位。
// 由 tools/ctrl1_probe.py 注入 window.__ctrl1Cfg 后调用。只读游戏状态 + 派发真实 KeyboardEvent / PointerEvent，不改游戏内部状态（除传送/进化/清鱼）。
(async (cfg) => {
  'use strict';
  const E = window.__evo, P = E.player, G = E.game, W = E.WORLD;
  const sleep = (ms) => new Promise(r => setTimeout(r, ms));
  const raf = () => new Promise(r => requestAnimationFrame(r));
  const wrap = (a) => { while (a > Math.PI) a -= Math.PI * 2; while (a < -Math.PI) a += Math.PI * 2; return a; };
  const r2 = (v, n) => +(+v).toFixed(n === undefined ? 3 : n);
  const wrap2 = (a) => { while (a > Math.PI) a -= Math.PI * 2; while (a < -Math.PI) a += Math.PI * 2; return a; };
  const med = (arr) => { if (!arr.length) return null; const a = arr.slice().sort((x, y) => x - y); return a[(a.length - 1) >> 1]; };
  const out = { stages: [], mobile: null, errors: [], cfg: cfg || {}, view: [window.innerWidth, window.innerHeight] };
  if (!G.started) { E.startGame(); await sleep(700); }

  const held = new Set();
  const dispatch = (k, down) => window.dispatchEvent(new KeyboardEvent(down ? 'keydown' : 'keyup', { key: k, code: k === ' ' ? 'Space' : 'Key' + k.toUpperCase(), bubbles: true }));
  const press = (k) => { if (!held.has(k)) { held.add(k); dispatch(k, true); } };
  const release = (k) => { if (held.has(k)) { held.delete(k); dispatch(k, false); } };
  const releaseAll = () => { for (const k of Array.from(held)) release(k); for (const k of ['w', 'a', 's', 'd', 'q', 'e']) if (held.has(k)) release(k); };
  const btnOf = (k) => document.querySelector('#move-pad button[data-k="' + k + '"]');
  const btnDown = (k) => { const b = btnOf(k); if (b) b.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, cancelable: true, pointerId: 7, pointerType: 'touch' })); };
  const btnUpAll = () => { document.querySelectorAll('#move-pad button').forEach((b) => { b.dispatchEvent(new PointerEvent('pointerup', { bubbles: true, cancelable: true, pointerId: 7, pointerType: 'touch' })); b.dispatchEvent(new PointerEvent('pointercancel', { bubbles: true, cancelable: true, pointerId: 7, pointerType: 'touch' })); }); };

  const quiesce = () => { G.spawnT = 1e9; G.predT = 1e9; G.eventT = 1e9; G.pickupT = 1e9; P.invuln = 1e9; P.hp = P.maxHp; P.xp = 0; P.stamina = P.maxStamina; };
  const clearFish = (rad) => { const list = E.fishSys.list.slice(); for (const f of list) if (f !== P.f && Math.hypot(f.x - P.x, f.z - P.z) < (rad || 200)) E.fishSys.remove(f); };
  const layersOf = (s) => (s.layers && s.layers.length) ? s.layers : [{ x: s.x, z: s.z, y0: (s.y0 !== undefined ? s.y0 : -1e9), y1: (s.top !== undefined ? s.top : 1e9), r: s.r }];

  async function putAt(x, z, y, yaw) {
    releaseAll(); btnUpAll();
    quiesce();
    P.x = x; P.z = z; P.y = y; P.vx = P.vy = P.vz = 0; P.yaw = yaw || 0; P.tilt = 0;
    P.dashT = 0; P.dashCd = 0; P.chomp = 0; P.grow = 0; P.hitFlash = 0;
    clearFish(260);
    await raf(); quiesce(); clearFish(260);
    await raf(); quiesce(); clearFish(260);
  }

  // 真实按键序列采样：每个 rAF 记录一次（t=game.time 秒）
  async function runKeys(keysArr, maxT, stopFn, gapFn) {
    const t0 = G.time; let cum = 0, prev = P.yaw; const samples = [];
    for (const k of keysArr) press(k);
    let tStop = null, reason = 'timeout';
    while (true) {
      await raf(); quiesce();
      const el = G.time - t0;
      const dy = wrap(P.yaw - prev); cum += dy; prev = P.yaw;
      const sp = Math.hypot(P.vx, P.vy, P.vz);
      const s = { t: el, cum: cum, x: P.x, y: P.y, z: P.z, sp: sp, hsp: Math.hypot(P.vx, P.vz), dy: dy, yaw: P.yaw, gap: gapFn ? gapFn() : 0 };
      samples.push(s);
      if (stopFn) { const rr = stopFn(s, cum, el); if (rr) { tStop = el; reason = String(rr); break; } }
      if (el >= maxT) { reason = 'maxT'; break; }
    }
    releaseAll();
    return { samples: samples, tStop: tStop, reason: reason, cum: cum };
  }
  // 局部角速度（rad/s，游戏时间）
  function yawRates(samples) {
    const outw = [];
    for (let i = 1; i < samples.length; i++) {
      const dt = samples[i].t - samples[i - 1].t;
      if (dt > 1e-4) outw.push({ t: samples[i].t, w: samples[i].dy / dt, s: samples[i] });
    }
    return outw;
  }
  function speedAt(samples, t) {
    let best = null, bd = 1e9;
    for (const s of samples) { const d = Math.abs(s.t - t); if (d < bd) { bd = d; best = s; } }
    return best;
  }
  function posAtCum(samples, target, falling) {
    let prev = null;
    for (const s of samples) {
      const a = Math.abs(s.cum);
      if (prev && ((a - target) * (Math.abs(prev.cum) - target) <= 0)) {
        const t = (target - Math.abs(prev.cum)) / Math.max(1e-6, a - Math.abs(prev.cum));
        return { x: prev.x + (s.x - prev.x) * t, z: prev.z + (s.z - prev.z) * t };
      }
      prev = s;
    }
    return null;
  }
  function circR(p0, p1, p2) {
    if (!p0 || !p1 || !p2) return null;
    const ax = p0.x, az = p0.z, bx = p1.x, bz = p1.z, cx = p2.x, cz = p2.z;
    const d = 2 * (ax * (bz - cz) + bx * (cz - az) + cx * (az - bz));
    if (Math.abs(d) < 1e-6) return null;
    const ux = ((ax * ax + az * az) * (bz - cz) + (bx * bx + bz * bz) * (cz - az) + (cx * cx + cz * cz) * (az - bz)) / d;
    const uz = ((ax * ax + az * az) * (cx - bx) + (bx * bx + bz * bz) * (ax - cx) + (cx * cx + cz * cz) * (bx - ax)) / d;
    return Math.hypot(ax - ux, az - uz);
  }

  function quietSpot(stage) {
    const zs = E.zoneList() || [];
    let best = null, bestShallow = null;
    for (let x = -W.halfW + 26; x <= W.halfW - 26; x += 8) for (let z = -W.halfD + 26; z <= W.halfD - 26; z += 8) {
      let ok = true;
      for (const zn of zs) { const need = E.zoneNeed(zn); if (need > stage && Math.hypot(x - zn.x, z - zn.z) < zn.r + 14) { ok = false; break; } }
      if (!ok) continue;
      let dmin = 1e9;
      for (const s of E.solids) { if (Math.abs(s.x - x) > 80 || Math.abs(s.z - z) > 80) continue; const d = Math.hypot(s.x - x, s.z - z) - s.r; if (d < dmin) dmin = d; }
      const cand = { x: x, z: z, clear: dmin, sb: E.env.seabedY(x, z) };
      if (!best || dmin > best.clear) best = cand;
      if (cand.sb <= 0.5 && (!bestShallow || dmin > bestShallow.clear)) bestShallow = cand;
    }
    return bestShallow || best || { x: 0, z: 0, clear: 0, sb: 0 };
  }
  function bodyPen(x, y, z, rb, hh, skip) {
    let mp = 0, gap = 1e9, who = -1;
    for (let i = 0; i < E.solids.length; i++) {
      if (i === skip) continue;
      const s = E.solids[i];
      if (Math.abs(s.x - x) > 90 || Math.abs(s.z - z) > 90) continue;
      const Ls = layersOf(s);
      for (const L of Ls) {
        if (y - hh >= L.y1 || y + hh <= L.y0) continue;
        const g = Math.hypot(x - L.x, z - L.z) - L.r - rb;
        if (-g > mp) { mp = -g; who = i; }
        if (g < gap) gap = g;
      }
    }
    return { pen: mp, gap: gap, who: who };
  }
  function rockSpot(stage, rb, hh) {
    const zs = E.zoneList() || [];
    const cand = [];
    for (let i = 0; i < E.solids.length; i++) if ((E.solids[i].r || 0) >= 3.0) cand.push(i);
    cand.sort((a, b) => E.solids[b].r - E.solids[a].r);
    for (let ci = 0; ci < Math.min(90, cand.length); ci++) {
      const si = cand[ci], s = E.solids[si], Ls = layersOf(s);
      for (const L of Ls) {
        const yMid = Math.max((Math.max(L.y0, -50) + L.y1) / 2, 0);
        for (let a = 0; a < 16; a++) {
          const ang = a * Math.PI / 8, gap0 = 0.9;
          const px = L.x + Math.cos(ang) * (L.r + rb + gap0), pz = L.z + Math.sin(ang) * (L.r + rb + gap0);
          if (Math.abs(px) > W.halfW - 6 || Math.abs(pz) > W.halfD - 6) continue;
          let zok = true;
          for (const zn of zs) { if (E.zoneNeed(zn) > stage && Math.hypot(px - zn.x, pz - zn.z) < zn.r + 4) { zok = false; break; } }
          if (!zok) continue;
          const yy = Math.max(yMid, E.playerMinY(px, pz) + hh + 0.15);
          if (yy - hh >= L.y1 - 0.02 || yy + hh <= L.y0 + 0.02) continue;
          const b = bodyPen(px, yy, pz, rb, hh, si);
          if (b.pen > 0.001 || b.gap < 0.45) continue;
          const yaw = Math.atan2(-(L.z - pz), L.x - px);
          // 切向朝向：左转（yaw 增大）的转弯圆心在鱼的外侧（远离石心）
          const t1 = Math.atan2(-(L.x - px), -(L.z - pz));       // heading = (-sinθ, cosθ)
          const leftDot = (t) => (-Math.sin(t)) * (px - L.x) + (-Math.cos(t)) * (pz - L.z);
          const yawTan = leftDot(t1) > 0 ? t1 : wrap2(t1 + Math.PI);
          // 到目标石表面的净空（中心球）
          const gapT = (xx, zz) => { let g = 1e9; for (const Q of Ls) { const gq = Math.hypot(xx - Q.x, zz - Q.z) - Q.r - rb; if (gq < g) g = gq; } return g; };
          return { si: si, x: px, z: pz, y: yy, yaw: yaw, yawTan: yawTan, r: L.r, cx: L.x, cz: L.z, gap0: gapT(px, pz), clear: b.gap, top: L.y1, y0: L.y0, layers: Ls.length };
        }
      }
    }
    return null;
  }
  function gapTo(spot) {
    let g = 1e9;
    for (const Q of layersOf(E.solids[spot.si])) { const gq = Math.hypot(P.x - Q.x, P.z - Q.z) - Q.r - P.len * 0.46; if (gq < g) g = gq; }
    return g;
  }

  function fishBoxNdc() {
    const f = P.f; if (!f || !f.root) return null;
    const sc = f.scale || 1, parts = f.parts || {};
    const Ll = parts.len || f.len || (P.len / sc);          // root 局部尺寸（root.matrixWorld 已含 scale，不能再乘 sc）
    const Hl = parts.H || 0.6 * Ll;
    const Wl = parts.W || 0.25 * Ll;
    const L = Ll * sc, H = Hl * sc, Wd = Wl * sc;           // 世界尺寸（同 fishBodyBox 口径）
    f.root.updateMatrixWorld(true);
    const v = new THREE.Vector3();
    let minX = 1e9, maxX = -1e9, minY = 1e9, maxY = -1e9;
    for (let a = 0; a < 2; a++) for (let b = 0; b < 2; b++) for (let c = 0; c < 2; c++) {
      v.set((a ? 0.5 : -0.5) * Ll, (b ? 0.5 : -0.5) * Hl, (c ? 0.5 : -0.5) * Wl).applyMatrix4(f.root.matrixWorld).project(E.camera);
      const sx = v.x * 0.5 + 0.5, sy = -v.y * 0.5 + 0.5;
      if (sx < minX) minX = sx; if (sx > maxX) maxX = sx; if (sy < minY) minY = sy; if (sy > maxY) maxY = sy;
    }
    const pc = new THREE.Vector3(P.x, P.y, P.z).project(E.camera);
    return { L: L, H: H, W: Wd, x0: minX, x1: maxX, y0: minY, y1: maxY, frac: maxY - minY, fracW: maxX - minX, topFromTop: minY, botFromTop: maxY, cenNdc: [pc.x, pc.y], onScreen: minX > -1 && maxX < 1 && minY > -1 && maxY < 1 };
  }

  async function measureCamera(spot, yOpen, hh, yCam) {
    await putAt(spot.x, spot.z, yCam, 0);
    const cam = E.cam;
    cam.userDist = 1; cam.manualT = -9; cam.mode = 'follow';
    await sleep(2600); quiesce(); clearFish(260);
    await raf();
    const box = fishBoxNdc();
    const res = {
      mode: cam.mode, pitch: r2(cam.pitch), fov: r2(E.camera.fov, 2), baseDist: r2(cam.baseDist, 2), dist: r2(cam.dist, 2),
      occDist: r2(cam.occDist === undefined ? cam.dist : cam.occDist, 2), frac: box ? r2(box.frac) : null, fracW: box ? r2(box.fracW) : null,
      top: box ? r2(box.topFromTop) : null, bottom: box ? r2(box.botFromTop) : null, onScreen: box ? box.onScreen : null, cenNdc: box ? box.cenNdc.map(v => r2(v)) : null,
      box: box ? { L: r2(box.L, 2), H: r2(box.H, 2), W: r2(box.W, 2) } : null
    };
    // 相机跟随：原地把鱼头转 180°，量 cam.yaw 追到目标 ±0.15rad 的时间
    const yaw1 = P.yaw + Math.PI; P.yaw = yaw1;
    const t0 = G.time; let tFollow = null;
    for (let i = 0; i < 160; i++) {
      await raf(); quiesce();
      const d = Math.abs(wrap(cam.yaw - (yaw1 - Math.PI / 2)));
      if (d < 0.15) { tFollow = G.time - t0; break; }
    }
    res.follow180_t = tFollow === null ? null : r2(tFollow, 2);
    res.followLagAtStop = r2(Math.abs(wrap(cam.yaw - (yaw1 - Math.PI / 2))), 2);
    return res;
  }

  // ================= 分阶段 =================
  const stages = cfg.stages || [0, 8, 14, 20, 26];
  for (let si = 0; si < stages.length; si++) {
    const st = stages[si];
    while (P.stage < st) { E.evolve(); await sleep(70); }
    await sleep(1600);   // 进化缩放 1s + 横幅/闪光
    quiesce(); E.setStealth(false); E.setLock(null); clearFish(300);
    const stObj = E.STAGES[P.stage];
    const f = P.f, sc = f.scale || 1, parts = f.parts || {};
    const L = P.len;
    const H = parts.H ? parts.H * sc : L * 0.4;
    const hh = Math.max(0.05, H * 0.5), rb = L * 0.46;
    const spot = quietSpot(P.stage);
    const yOpen = Math.min(W.yMax - 3.5, Math.max(24, E.playerMinY(spot.x, spot.z) + hh + 3));
    const rec = { stage: P.stage, kind: stObj.kind, len: r2(L), H: r2(H), rb: r2(rb), speed: r2(stObj.speed, 2), spot: { x: r2(spot.x, 1), z: r2(spot.z, 1), clear: r2(spot.clear, 1), sb: r2(spot.sb, 1) }, yOpen: r2(yOpen, 1) };

    // 仅相机模式（调相机参数时快速复测）
    if (cfg.only === 'camera') {
      const yCam = E.playerMinY(spot.x, spot.z) + hh + 0.6;
      rec.yCam = r2(yCam, 2);
      rec.camera = await measureCamera(spot, yOpen, hh, yCam);
      out.stages.push(rec);
      await sleep(100);
      continue;
    }

    // --- 1) 原地按住 ↺（a）180° ---
    await putAt(spot.x, spot.z, yOpen, 0);
    const a1 = await runKeys(['a'], 4.0, (s, cum, el) => { if (Math.abs(cum) >= Math.PI) return '180'; if (el >= 1.4 && Math.abs(cum) < 0.35) return 'stalled'; return null; });
    const wr1 = yawRates(a1.samples);
    const t180a = a1.tStop;
    const midw = wr1.filter(o => t180a ? (o.t > 0.25 * t180a && o.t < 0.95 * t180a) : (o.t < 1.0)).map(o => Math.abs(o.w));
    const lastS = a1.samples[a1.samples.length - 1];
    rec.turnOnly = {
      t180: t180a === null ? null : r2(t180a, 2), reason: a1.reason, yawCum: r2(a1.cum), wMed: r2(med(midw) || 0), wMax: r2(Math.max.apply(null, midw.concat([0]))),
      disp: r2(Math.hypot(lastS.x - spot.x, lastS.z - spot.z), 2), dispOverL: r2(Math.hypot(lastS.x - spot.x, lastS.z - spot.z) / L, 2), vEnd: r2(lastS.sp, 2), samples: a1.samples.length
    };
    // 松手后是否还在转（残余）
    await sleep(260); rec.turnOnly.yawAfterRelease = r2(P.yaw - lastS.yaw, 3);

    // --- 2) 前进 + 左转（w+a）180°：时间 / 路径半径 / 运动学半径 ---
    await putAt(spot.x, spot.z, yOpen, 0);
    const a2 = await runKeys(['w', 'a'], 5.0, (s, cum, el) => { if (Math.abs(cum) >= Math.PI) return '180'; if (el >= 1.8 && Math.abs(cum) < 0.4) return 'stalled'; return null; });
    const last2 = a2.samples[a2.samples.length - 1];
    const wr2 = yawRates(a2.samples);
    const kin = wr2.filter(o => Math.abs(o.s.cum) > 0.5 && Math.abs(o.s.cum) < 2.8 && o.s.hsp > 0.55 * stObj.speed).map(o => o.s.hsp / Math.max(0.05, Math.abs(o.w)));
    const p0 = a2.samples[0]; const p9 = posAtCum(a2.samples, Math.PI / 2); const p180 = posAtCum(a2.samples, Math.PI);
    let pathR = (p9 && p180) ? circR(p0, p9, p180) : null;
    // 启动加速：速度到 90% 的时间（同一次 run 或单独）——用 speeds 采样
    rec.fwTurn = {
      t180: a2.tStop === null ? null : r2(a2.tStop, 2), reason: a2.reason, yawCum: r2(a2.cum),
      wMed: r2(med(wr2.filter(o => Math.abs(o.s.cum) > 0.6 && Math.abs(o.s.cum) < 2.9 && o.s.hsp > 0.5 * stObj.speed).map(o => Math.abs(o.w))) || 0),
      pathR: pathR === null ? null : r2(pathR, 2), pathROverL: pathR === null ? null : r2(pathR / L, 2),
      kinR: kin.length ? r2(med(kin), 2) : null, kinROverL: kin.length ? r2(med(kin) / L, 2) : null,
      vAt180: r2(last2.sp, 2), disp180: r2(Math.hypot(last2.x - spot.x, last2.z - spot.z), 2), samples: a2.samples.length
    };

    // --- 3) 加速 / 松手滑行（松手后 1.3s 连续采样：到 20% 时间、0.8s 速度比、滑行距离）---
    await putAt(spot.x, spot.z, yOpen, 0);
    const a3 = await runKeys(['w'], 3.2, (s) => s.sp >= 0.97 * stObj.speed ? 'max' : null);
    const tAcc = a3.tStop;
    let v0 = Math.hypot(P.vx, P.vy, P.vz), cs = { x: P.x, z: P.z };
    const a4 = await runKeys([], 1.3, null);
    let t20 = null, s20 = null;
    for (const s of a4.samples) if (s.sp <= 0.2 * v0) { t20 = s.t; s20 = s; break; }
    const s08 = speedAt(a4.samples, 0.8), s12 = speedAt(a4.samples, 1.2);
    rec.coast = {
      tAccel90: tAcc === null ? null : r2(tAcc, 2), v0: r2(v0, 2),
      tTo20pct: t20 === null ? null : r2(t20, 2),
      vFracAt08: s08 ? r2(s08.sp / Math.max(0.01, v0), 2) : null,
      distTo20: s20 ? r2(Math.hypot(s20.x - cs.x, s20.z - cs.z), 2) : null,
      distTo20OverL: s20 ? r2(Math.hypot(s20.x - cs.x, s20.z - cs.z) / L, 2) : null,
      distAt12: s12 ? r2(Math.hypot(s12.x - cs.x, s12.z - cs.z), 2) : null
    };
    // 滑行期间航向是否被速度方向改写（松手后 0.3s 朝向变化）
    await putAt(spot.x, spot.z, yOpen, 0);
    await runKeys(['w'], 2.6, (s) => s.sp >= 0.97 * stObj.speed ? 'max' : null);
    const yawRel = P.yaw;
    const a4b = await runKeys([], 1.0, null);
    const yawDrift = wrap(a4b.samples[a4b.samples.length - 1].yaw - yawRel);
    rec.coast.yawDriftAfterRelease = r2(yawDrift, 3);

    // --- 4) 刹车（全速按 s）---
    await putAt(spot.x, spot.z, yOpen, 0);
    await runKeys(['w'], 2.6, (s) => s.sp >= 0.97 * stObj.speed ? 'max' : null);
    const vb = Math.hypot(P.vx, P.vy, P.vz), xb = P.x, zb = P.z;
    const a5 = await runKeys(['s'], 1.6, (s) => s.sp <= 0.15 * vb ? 'slow' : null);
    const s5 = a5.samples[a5.samples.length - 1];
    rec.brake = { tTo15pct: a5.tStop === null ? null : r2(a5.tStop, 2), reason: a5.reason, dxAlong: r2(s5.x - xb, 2), yawEnd: r2(wrap(P.yaw), 2) };

    // --- 5) 靠石小空间：A 面朝石只按↺；B 面朝石 w+↺；C 沿石切向全速滑行时 w+↺（朝离开石的方向）；D 顶石 1.0s 再 w+↺ ---
    const rk = rockSpot(P.stage, rb, hh);
    if (rk) {
      const rrock = { rock: { r: r2(rk.r, 2), cx: r2(rk.cx, 1), cz: r2(rk.cz, 1), gap0: r2(rk.gap0, 2), clear: r2(rk.clear, 2) } };
      const gfn = () => gapTo(rk);
      // A: 面朝石，只按 ↺ 2.0s
      await putAt(rk.x, rk.z, rk.y, rk.yaw);
      let g0 = gfn();
      const rA = await runKeys(['a'], 2.0, null, gfn);
      const sA = rA.samples[rA.samples.length - 1];
      rrock.A_turnOnly = { yawCum: r2(rA.cum), gap0: r2(g0, 2), gapEnd: r2(gfn(), 2), gapMin: r2(Math.min.apply(null, rA.samples.map(s => s.gap)), 2), moved: r2(Math.hypot(sA.x - rk.x, sA.z - rk.z), 2), pushed: gfn() < g0 - 0.02, vEnd: r2(sA.sp, 2) };
      // B: 面朝石，w+↺ 2.5s
      await putAt(rk.x, rk.z, rk.y, rk.yaw);
      g0 = gfn();
      const rB = await runKeys(['w', 'a'], 2.5, null, gfn);
      const gB = gfn(); const sB = rB.samples[rB.samples.length - 1];
      const gBmax = Math.max.apply(null, rB.samples.map(s => s.gap));
      rrock.B_fwTurn = { yawCum: r2(rB.cum), gap0: r2(g0, 2), gapEnd: r2(gB, 2), gapGain: r2(gB - g0, 2), gapMax: r2(gBmax, 2), gapMin: r2(Math.min.apply(null, rB.samples.map(s => s.gap)), 2), moved: r2(Math.hypot(sB.x - rk.x, sB.z - rk.z), 2), escaped: (gBmax - g0) > 0.5, vEnd: r2(sB.sp, 2) };
      // C: 贴石切向、初速 0.9*speed，w+↺ 朝离开石的一侧转 2.5s
      await putAt(rk.x, rk.z, rk.y, rk.yawTan);
      g0 = gfn();
      P.vx = Math.cos(rk.yawTan) * 0.9 * stObj.speed; P.vz = -Math.sin(rk.yawTan) * 0.9 * stObj.speed;
      const rT = await runKeys(['w', 'a'], 2.5, null, gfn);
      const gT = gfn(); const sT = rT.samples[rT.samples.length - 1];
      const gTmax = Math.max.apply(null, rT.samples.map(s => s.gap));
      rrock.C_tangentTurnAway = { yawCum: r2(rT.cum), gap0: r2(g0, 2), gapEnd: r2(gT, 2), gapGain: r2(gT - g0, 2), gapMax: r2(gTmax, 2), gapMin: r2(Math.min.apply(null, rT.samples.map(s => s.gap)), 2), peeled: (gTmax - g0) > 0.5, moved: r2(Math.hypot(sT.x - rk.x, sT.z - rk.z), 2), vEnd: r2(sT.sp, 2) };
      // D: 顶石 1.0s（只按 w）再 w+↺ 2.2s
      await putAt(rk.x, rk.z, rk.y, rk.yaw);
      g0 = gfn();
      const rC1 = await runKeys(['w'], 1.0, null, gfn);
      const gC1 = gfn(); const xC1 = P.x, zC1 = P.z;
      const rC2 = await runKeys(['w', 'a'], 2.2, null, gfn);
      const gC2 = gfn(); const sC = rC2.samples[rC2.samples.length - 1];
      const gC2max = Math.max.apply(null, rC2.samples.map(s => s.gap));
      rrock.D_pushThenTurn = { yawCum: r2(rC2.cum), gap0: r2(g0, 2), gapAfterPush: r2(gC1, 2), gapEnd: r2(gC2, 2), gapGain: r2(gC2 - gC1, 2), gapMax: r2(gC2max, 2), movedAfter: r2(Math.hypot(sC.x - xC1, sC.z - zC1), 2), escaped: (gC2max - gC1) > 0.5, yawCumTotal: r2(rC1.cum + rC2.cum), yawWhilePushing: r2(rC1.cum), vEnd: r2(sC.sp, 2) };
      rec.rock = rrock;
    } else rec.rock = null;

    // --- 6) 相机（贴近真实玩法高度：沙面 + 半高 + 0.6m，避免相机被水面 clamp）---
    rec.yCam = r2(E.playerMinY(spot.x, spot.z) + hh + 0.6, 2);
    rec.camera = await measureCamera(spot, yOpen, hh, rec.yCam);

    // --- 7) 基本键位响应（w / s / q / e / dash / stealth）---
    await putAt(spot.x, spot.z, yOpen, 0);
    let x0 = P.x, y0 = P.y, z0 = P.z;
    await runKeys(['w'], 0.7, null); const fw = { dx: r2(P.x - x0, 2), v: r2(Math.hypot(P.vx, P.vy, P.vz), 2) };
    await putAt(spot.x, spot.z, yOpen, 0);
    x0 = P.x; await runKeys(['s'], 0.7, null); const bk = { dx: r2(P.x - x0, 2), v: r2(Math.hypot(P.vx, P.vy, P.vz), 2), yaw: r2(wrap(P.yaw), 2) };
    await putAt(spot.x, spot.z, yOpen, 0);
    y0 = P.y; await runKeys(['q'], 0.6, null); const upv = { dy: r2(P.y - y0, 2) };
    await putAt(spot.x, spot.z, yOpen, 0);
    y0 = P.y; await runKeys(['e'], 0.6, null); const dnv = { dy: r2(P.y - y0, 2) };
    // 转向时上升（q + a）
    await putAt(spot.x, spot.z, yOpen, 0);
    y0 = P.y; const rq = await runKeys(['q', 'a'], 0.8, null); const upTurn = { dy: r2(P.y - y0, 2), yawCum: r2(rq.cum) };
    rec.sanity = { fw: fw, bk: bk, up: upv, down: dnv, upTurn: upTurn };
    // 重新测 dash：真实空格键
    await putAt(spot.x, spot.z, yOpen, 0);
    P.stamina = P.maxStamina; P.dashCd = 0;
    press(' '); setTimeout(() => release(' '), 30);
    const a7 = await runKeys(['w'], 1.2, null);
    rec.sanity.dash = { vMax: r2(Math.max.apply(null, a7.samples.map(s => s.sp))), speed: r2(stObj.speed, 2), boosted: Math.max.apply(null, a7.samples.map(s => s.sp)) > 1.35 * stObj.speed };
    // stealth
    E.setStealth(true); await sleep(120); const hi = E.hideInfo(); E.setStealth(false);
    rec.sanity.stealth = { on: !!hi.on, staminaAfter: r2(E.player.stamina, 1) };
    // lock：刷一条正前方 14m 的鱼并锁定 1.2s
    await putAt(spot.x, spot.z, yOpen, 0);
    const lf = E.spawnAt('sardine', 1, spot.x + 14, yOpen, 1, spot.z); E.setLock(lf);
    const xl = P.x; await runKeys([], 1.2, null);
    rec.sanity.lock = { dx: r2(P.x - xl, 2), moved: Math.hypot(P.x - xl, P.z - spot.z) > 0.8 };
    E.setLock(null); if (lf) E.fishSys.remove(lf);

    out.stages.push(rec);
    await sleep(120);
  }

  // ================= 手机六键（pointer 长按）=================
  if (cfg.mobile) {
    const m = { stages: [] };
    const targets = cfg.mobileStages || [0, 20];
    for (let si = 0; si < targets.length; si++) {
      const st = targets[si];
      while (P.stage < st) { E.evolve(); await sleep(70); }
      await sleep(1500); quiesce(); E.setStealth(false); E.setLock(null); clearFish(300);
      const stObj = E.STAGES[P.stage], L = P.len, f = P.f, sc = f.scale || 1, parts = f.parts || {};
      const H = parts.H ? parts.H * sc : L * 0.4, hh = Math.max(0.05, H * 0.5), rb = L * 0.46;
      const spot = quietSpot(P.stage);
      const yOpen = Math.min(W.yMax - 3.5, Math.max(24, E.playerMinY(spot.x, spot.z) + hh + 3));
      const row = { stage: P.stage, kind: stObj.kind, len: r2(L), btns: 0 };
      row.btns = document.querySelectorAll('#move-pad button').length;
      // ↺ 长按 1.2s
      await putAt(spot.x, spot.z, yOpen, 0);
      const t0 = G.time; let cum = 0, prev = P.yaw;
      btnDown('tl');
      let t180 = null;
      for (let i = 0; i < 160; i++) { await raf(); quiesce(); cum += wrap(P.yaw - prev); prev = P.yaw; if (t180 === null && Math.abs(cum) >= Math.PI) t180 = G.time - t0; if (G.time - t0 > 2.2) break; }
      const pressedWhileDown = !!(btnOf('tl') && btnOf('tl').classList.contains('press'));
      btnUpAll(); await raf();
      const cumAfterUp0 = cum; await sleep(300); await raf();
      const cumAfterUp = cum + wrap(P.yaw - prev);
      row.tl = { t180: t180 === null ? null : r2(t180, 2), yawCum12: r2(cum), pressedClass: pressedWhileDown, residualAfterUp: r2(cumAfterUp - cumAfterUp0, 3), heldAfterUp: !!(btnOf('tl') && btnOf('tl').classList.contains('press')) };
      // ▲ + ↺ 同时长按 1.5s：前进转向
      await putAt(spot.x, spot.z, yOpen, 0);
      cum = 0; prev = P.yaw; const x0 = P.x, z0 = P.z;
      btnDown('fw'); btnDown('tl');
      const t1 = G.time; let vmaxM = 0;
      for (let i = 0; i < 140; i++) { await raf(); quiesce(); cum += wrap(P.yaw - prev); prev = P.yaw; vmaxM = Math.max(vmaxM, Math.hypot(P.vx, P.vz)); if (G.time - t1 > 1.5) break; }
      btnUpAll();
      row.fwTurn = { yawCum: r2(cum), vMax: r2(vmaxM, 2), speed: r2(stObj.speed, 2), disp: r2(Math.hypot(P.x - x0, P.z - z0), 2) };
      // 升 / 降 / ▼ 长按
      await putAt(spot.x, spot.z, yOpen, 0);
      let y0b = P.y; btnDown('u'); await sleep(600); await raf(); const dyU = P.y - y0b; btnUpAll();
      await putAt(spot.x, spot.z, yOpen, 0);
      y0b = P.y; btnDown('d'); await sleep(600); await raf(); const dyD = P.y - y0b; btnUpAll();
      await putAt(spot.x, spot.z, yOpen, 0);
      const x0b = P.x; btnDown('bk'); await sleep(600); await raf(); const dxBk = P.x - x0b; btnUpAll();
      row.up = { dy: r2(dyU, 2) }; row.down = { dy: r2(dyD, 2) }; row.bk = { dx: r2(dxBk, 2) };
      // 六键同时按不冲突：▲+↺ 松开 ↺ 后 ▲ 仍生效
      await putAt(spot.x, spot.z, yOpen, 0);
      btnDown('fw'); btnDown('tl'); await sleep(350);
      btnOf('tl').dispatchEvent(new PointerEvent('pointerup', { bubbles: true, cancelable: true, pointerId: 7, pointerType: 'touch' }));
      const x0c = P.x; await sleep(450); await raf(); const dxStill = P.x - x0c;
      btnUpAll();
      row.releaseOne = { stillForward: dxStill > 0.1, dx: r2(dxStill, 2) };
      m.stages.push(row);
      await sleep(100);
    }
    out.mobile = m;
  }

  out.errors = (window.__errs || []).slice(0, 10);
  return JSON.stringify(out);
})(window.__ctrl1Cfg || {});
