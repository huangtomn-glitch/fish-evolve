// cam1 相机跟头探针（真实游戏、真实 KeyboardEvent / PointerEvent）：测 ↺/↻ 转向与 ▲+↺ 时相机 azimuth 是否跟鱼头同向同幅；
// 拖拽自由视角 2s 内不被抢、松手后渐回；锁定目标仍看目标；手机六键长按同样。
// 由 tools/cam1_probe.py 注入 window.__cam1Cfg 后调用。只读游戏状态 + 派发真实输入事件，不改游戏内部状态（除传送/进化/清鱼/相机模式复位）。
(async (cfg) => {
  'use strict';
  const E = window.__evo, P = E.player, G = E.game, W = E.WORLD, cam = E.cam;
  const sleep = (ms) => new Promise(r => setTimeout(r, ms));
  const raf = () => new Promise(r => requestAnimationFrame(r));
  const wrap = (a) => { while (a > Math.PI) a -= Math.PI * 2; while (a < -Math.PI) a += Math.PI * 2; return a; };
  const r2 = (v, n) => (v === null || v === undefined || !isFinite(v)) ? null : +(+v).toFixed(n === undefined ? 3 : n);
  const out = { stages: [], mobile: null, errors: [], cfg: cfg || {}, view: [window.innerWidth, window.innerHeight] };
  if (!G.started) { E.startGame(); await sleep(700); }

  const held = new Set();
  const dispatch = (k, down) => window.dispatchEvent(new KeyboardEvent(down ? 'keydown' : 'keyup', { key: k, code: k === ' ' ? 'Space' : 'Key' + k.toUpperCase(), bubbles: true }));
  const press = (k) => { if (!held.has(k)) { held.add(k); dispatch(k, true); } };
  const release = (k) => { if (held.has(k)) { held.delete(k); dispatch(k, false); } };
  const releaseAll = () => { for (const k of Array.from(held)) release(k); };
  const btnOf = (k) => document.querySelector('#move-pad button[data-k="' + k + '"]');
  const btnDown = (k) => { const b = btnOf(k); if (b) b.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, cancelable: true, pointerId: 7, pointerType: 'touch' })); };
  const btnUp = (k) => { const b = btnOf(k); if (b) b.dispatchEvent(new PointerEvent('pointerup', { bubbles: true, cancelable: true, pointerId: 7, pointerType: 'touch' })); };
  const btnUpAll = () => { document.querySelectorAll('#move-pad button').forEach((b) => { b.dispatchEvent(new PointerEvent('pointerup', { bubbles: true, cancelable: true, pointerId: 7, pointerType: 'touch' })); b.dispatchEvent(new PointerEvent('pointercancel', { bubbles: true, cancelable: true, pointerId: 7, pointerType: 'touch' })); }); };

  const quiesce = () => { G.spawnT = 1e9; G.predT = 1e9; G.eventT = 1e9; G.pickupT = 1e9; P.invuln = 1e9; P.hp = P.maxHp; P.xp = 0; P.stamina = P.maxStamina; };
  const clearFish = (rad) => { const list = E.fishSys.list.slice(); for (const f of list) if (f !== P.f && Math.hypot(f.x - P.x, f.z - P.z) < (rad || 200)) E.fishSys.remove(f); };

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

  // 相机方位（绕注视点的真实几何 azimuth：camera.position 相对 lookAt 点的水平角）
  const lookP = () => ({ x: cam.lx + cam.foX, y: cam.ly + cam.foY, z: cam.lz + cam.foZ });
  const azGeo = () => { const L = lookP(); return Math.atan2(E.camera.position.x - L.x, E.camera.position.z - L.z); };
  const wantYaw = () => (P.yaw || 0) - Math.PI / 2;                       // 鱼尾正后方
  const lag = () => wrap(cam.yaw - wantYaw());
  const snap = () => ({ t: r2(G.time, 2), yaw: r2(wrap(P.yaw)), camYaw: r2(wrap(cam.yaw)), az: r2(wrap(azGeo())), lag: r2(lag()), x: r2(P.x, 2), y: r2(P.y, 2), z: r2(P.z, 2) });

  async function putAt(x, z, y, yaw) {
    releaseAll(); btnUpAll();
    quiesce();
    P.x = x; P.z = z; P.y = y; P.vx = P.vy = P.vz = 0; P.yaw = yaw || 0; P.tilt = 0;
    P.dashT = 0; P.dashCd = 0; P.chomp = 0; P.grow = 0; P.hitFlash = 0;
    clearFish(260);
    await raf(); quiesce(); clearFish(260);
    await raf(); quiesce(); clearFish(260);
  }

  // 等相机跟上鱼尾（跟随视角已生效且 lag 收敛），返回收敛耗时；超时返回 null
  async function settleFollow(maxT) {
    const t0 = G.time;
    while (G.time - t0 < (maxT || 3.5)) {
      await raf(); quiesce();
      if (Math.abs(lag()) < 0.05 && Math.abs(wrap(cam.yaw - azGeo())) < 0.12) return r2(G.time - t0, 2);
    }
    return null;
  }

  // 行进中采样：pressFn 按下，跑 dur（game.time 秒），releaseFn 松开；逐帧累加（解卷绕）yaw / camYaw / 几何 azimuth 的变化
  async function turnRun(pressFn, releaseFn, dur) {
    pressFn();
    const s0 = snap();
    const t0 = G.time;
    let n = 0, dyaw = 0, dcam = 0, daz = 0, lagMax = 0;
    let py = P.yaw, pc = cam.yaw, pa = azGeo();
    for (let i = 0; i < 600; i++) {
      await raf(); quiesce(); n++;
      dyaw += wrap(P.yaw - py); py = P.yaw;
      dcam += wrap(cam.yaw - pc); pc = cam.yaw;
      const a = azGeo(); daz += wrap(a - pa); pa = a;
      lagMax = Math.max(lagMax, Math.abs(lag()));
      if (G.time - t0 >= dur) break;
    }
    releaseFn();
    const s1 = snap();
    // 松手后不按键，等相机追平（最多 3s）
    const tc = G.time; let convT = null;
    for (let i = 0; i < 400; i++) { await raf(); quiesce(); const l = Math.abs(lag()); if (l < 0.12) { convT = G.time - tc; break; } if (G.time - tc > 3.0) break; }
    return {
      dur: r2(s1.t - s0.t, 2), frames: n, s0: s0, s1: s1,
      dyaw: r2(dyaw), dcamYaw: r2(dcam), dazGeo: r2(daz),
      ratioCam: dyaw !== 0 ? r2(dcam / dyaw, 3) : null, ratioAz: dyaw !== 0 ? r2(daz / dyaw, 3) : null,
      sameDir: !!(dyaw * dcam > 0), convT: r2(convT, 2), lagAfter: r2(lag()), lagMaxDuring: r2(lagMax),
    };
  }

  async function runStage(stage, isMobile) {
    while (P.stage < stage) { E.evolve(); await sleep(70); }
    await sleep(1500); quiesce(); E.setStealth(false); E.setLock(null); clearFish(300);
    const stObj = E.STAGES[P.stage], L = P.len, f = P.f, sc = f.scale || 1, parts = f.parts || {};
    const H = parts.H ? parts.H * sc : L * 0.4, hh = Math.max(0.05, H * 0.5);
    const spot = quietSpot(P.stage);
    const yOpen = Math.min(W.yMax - 3.5, Math.max(24, E.playerMinY(spot.x, spot.z) + hh + 3));
    const rec = { stage: P.stage, kind: stObj.kind, len: r2(L), mobile: !!isMobile };

    // 跟随视角复位（不改 yaw 值，让它自己收敛）
    cam.mode = 'follow'; cam.userDist = 1; cam.manualT = -9; cam.pitch = 0.15;

    // ---------- A: 只按 ↺ 1.0s（原地转）----------
    await putAt(spot.x, spot.z, yOpen, 0);
    rec.settleA = await settleFollow(4.0);
    rec.A_turnOnly = await turnRun(() => { if (isMobile) btnDown('tl'); else press('a'); },
      () => { if (isMobile) btnUp('tl'); else release('a'); }, 1.0);

    // ---------- A2: 只按 ↻ 1.0s（反向，防转反）----------
    await putAt(spot.x, spot.z, yOpen, 0);
    rec.settleA2 = await settleFollow(4.0);
    rec.A2_turnRight = await turnRun(() => { if (isMobile) btnDown('tr'); else press('d'); },
      () => { if (isMobile) btnUp('tr'); else release('d'); }, 1.0);

    // ---------- B: ▲ + ↺ 1.0s（前进中转向）----------
    await putAt(spot.x, spot.z, yOpen, 0);
    rec.settleB = await settleFollow(4.0);
    rec.B_fwTurn = await turnRun(() => { if (isMobile) { btnDown('fw'); btnDown('tl'); } else { press('w'); press('a'); } },
      () => { if (isMobile) { btnUpAll(); } else { release('w'); release('a'); } }, 1.0);
    rec.B_fwTurn.disp = r2(Math.hypot(rec.B_fwTurn.s1.x - rec.B_fwTurn.s0.x, rec.B_fwTurn.s1.z - rec.B_fwTurn.s0.z), 2);

    // ---------- C: 拖拽自由视角：拖拽中不抢，松手 2s 内不抢，之后渐回 ----------
    await putAt(spot.x, spot.z, yOpen, 0);
    rec.settleC = await settleFollow(4.0);
    {
      const cv = E.renderer.domElement, rc = cv.getBoundingClientRect();
      const cx = rc.left + rc.width * 0.5, cy = rc.top + rc.height * 0.5;
      const ev = (type, x, y, extra) => cv.dispatchEvent(new PointerEvent(type, Object.assign({ bubbles: true, cancelable: true, pointerId: 41, pointerType: 'mouse', button: 2, buttons: 2, clientX: x, clientY: y }, extra || {})));
      const s0 = snap();
      ev('pointerdown', cx, cy);
      let expect = 0;
      for (let i = 1; i <= 8; i++) { await raf(); quiesce(); ev('pointermove', cx + i * 18, cy); expect -= 18 * 0.0026; }   // cam2：灵敏度 0.006→0.0026（−57%）
      for (let j = 0; j < 5; j++) await raf();                        // cam2：拖拽增量带指数阻尼（不硬跟），多等几帧让待应用量落定再量
      const sMid = snap();
      ev('pointerup', cx + 8 * 18, cy, { buttons: 0 });
      const sRel = snap();
      const tRel = G.time;
      const marks = [];
      let maxDrift = 0;
      for (let i = 0; i < 400; i++) {
        await raf(); quiesce();
        const el = G.time - tRel;
        const drift = wrap(cam.yaw - sRel.camYaw);
        if (el <= 2.0 && Math.abs(drift) > Math.abs(maxDrift)) maxDrift = drift;
        if (marks.length < 4 && el >= (marks.length + 1) * 0.5) marks.push({ t: r2(el, 2), camYaw: r2(wrap(cam.yaw)), drift: r2(drift) });
        if (el >= 2.0 && Math.abs(lag()) < 0.12) { marks.push({ t: r2(el, 2), camYaw: r2(wrap(cam.yaw)), back: true }); break; }
        if (el > 9.0) { marks.push({ t: r2(el, 2), camYaw: r2(wrap(cam.yaw)), back: false }); break; }
      }
      rec.C_dragFree = {
        before: s0, during8: sMid, release: sRel,
        dragCamDelta: r2(wrap(sMid.camYaw - s0.camYaw)), dragExpect: r2(expect),
        driftWithin2s: r2(maxDrift), marks: marks,
        backLagEnd: r2(lag()), backLagAbs: r2(Math.abs(lag())),
      };
    }

    // ---------- D: 锁定目标：仍看目标（追上目标方向游 + 相机在鱼尾后方看向目标）----------
    await putAt(spot.x, spot.z, yOpen, 0);
    rec.settleD = await settleFollow(4.0);
    {
      const ang = 0.6, R0 = 18;
      const tx = P.x + Math.cos(ang) * R0, tz = P.z - Math.sin(ang) * R0;
      const lf = E.spawnAt('sardine', 1, tx, yOpen, 1, tz);
      const d0 = Math.hypot(lf.x - P.x, lf.z - P.z);
      E.setLock(lf);
      const t0 = G.time; let camToTgt = null, lagMax = 0;
      for (let i = 0; i < 500; i++) {
        await raf(); quiesce();
        if (lf.state === 'swim') {
          // 相机水平视线方向与「注视点→锁定目标」水平方向的夹角
          const L = lookP();
          const a1 = Math.atan2(E.camera.position.x - L.x, E.camera.position.z - L.z);
          const a2 = Math.atan2(lf.x - L.x, lf.z - L.z);
          camToTgt = Math.abs(wrap(a1 + Math.PI - a2));
          lagMax = Math.max(lagMax, Math.abs(lag()));
        }
        if (G.time - t0 >= 1.5) break;
      }
      const d1 = lf.state === 'swim' ? Math.hypot(lf.x - P.x, lf.z - P.z) : d0;
      rec.D_lock = { d0: r2(d0, 2), d1: r2(d1, 2), closer: d1 < d0 - 0.5, camBehindToTargetRad: r2(camToTgt), lagMax: r2(lagMax, 2), lockAlive: lf.state === 'swim' };
      E.setLock(null);
      if (lf && lf.state === 'swim') E.fishSys.remove(lf);
    }

    // ---------- F: orbit（固定视角）不跟鱼头；切回 follow 恢复跟随 ----------
    await putAt(spot.x, spot.z, yOpen, 0);
    rec.settleF = await settleFollow(4.0);
    {
      if (window.__setCamMode) window.__setCamMode('orbit'); else cam.mode = 'orbit';
      await raf(); quiesce();
      const y0 = P.yaw, c0 = cam.yaw;
      if (isMobile) btnDown('tl'); else press('a');
      const t0 = G.time;
      for (let i = 0; i < 300; i++) { await raf(); quiesce(); if (G.time - t0 >= 0.6) break; }
      if (isMobile) btnUp('tl'); else release('a');
      const dyO = wrap(P.yaw - y0), dcO = wrap(cam.yaw - c0);
      rec.F_orbit = { dyaw: r2(dyO), dcamYaw: r2(dcO), stayedFree: Math.abs(dcO) < 0.02 && Math.abs(dyO) > 0.2 };
      if (window.__setCamMode) window.__setCamMode('follow'); else cam.mode = 'follow';
      rec.F_backToFollow = await settleFollow(4.0);
    }

    // ---------- G: 俯仰键 r 不冻结方位跟随（改前 manualT 会把跟随拖住 1.2s+）----------
    await putAt(spot.x, spot.z, yOpen, 0);
    rec.settleG = await settleFollow(4.0);
    {
      const p0 = cam.pitch;
      press('r'); await raf(); release('r');
      const pitchChanged = cam.pitch - p0;
      rec.G_pitchThenTurn = await turnRun(() => { if (isMobile) btnDown('tl'); else press('a'); },
        () => { if (isMobile) btnUp('tl'); else release('a'); }, 1.0);
      rec.G_pitchThenTurn.pitchDelta = r2(pitchChanged, 3);
    }

    // ---------- E: 手机六键长按（每键 0.4s）----------
    if (isMobile) {
      const keys = ['tl', 'tr', 'fw', 'bk', 'u', 'd'];
      const six = {};
      for (const k of keys) {
        await putAt(spot.x, spot.z, yOpen, 0);
        await settleFollow(3.0);
        btnDown(k);
        const s0 = snap();
        const t0 = G.time;
        for (let i = 0; i < 200; i++) { await raf(); quiesce(); if (G.time - t0 >= 0.4) break; }
        btnUp(k);
        const s1 = snap();
        six[k] = { dx: r2(s1.x - s0.x, 2), dy: r2(s1.y - s0.y, 2), dz: r2(s1.z - s0.z, 2), dyaw: r2(wrap(s1.yaw - s0.yaw)), dcamYaw: r2(wrap(s1.camYaw - s0.camYaw)) };
        await raf(); btnUpAll();
      }
      rec.E_sixKeys = six;
    }
    return rec;
  }

  const stages = cfg.stages || [];
  for (let i = 0; i < stages.length; i++) {
    out.stages.push(await runStage(stages[i], !!cfg.mobile));
    await sleep(150);
  }

  // ================= 手机：双指拖拽（触摸自由视角）=================
  if (cfg.mobile && cfg.touchDrag) {
    await sleep(300);
    while (P.stage > (cfg.touchDragStage || 0)) { /* not needed */ break; }
    const sid = P.stage;
    const spot = quietSpot(P.stage);
    const f = P.f, sc = f.scale || 1, parts = f.parts || {};
    const H = parts.H ? parts.H * sc : P.len * 0.4;
    const yOpen = Math.min(W.yMax - 3.5, Math.max(24, E.playerMinY(spot.x, spot.z) + H * 0.5 + 3));
    cam.mode = 'follow'; cam.userDist = 1; cam.manualT = -9;
    await putAt(spot.x, spot.z, yOpen, 0);
    await settleFollow(4.0);
    const cv = E.renderer.domElement, rc = cv.getBoundingClientRect();
    const cx = rc.left + rc.width * 0.5, cy = rc.top + rc.height * 0.5;
    const ev = (type, id, x, y) => cv.dispatchEvent(new PointerEvent(type, { bubbles: true, cancelable: true, pointerId: id, pointerType: 'touch', button: 0, buttons: 1, clientX: x, clientY: y }));
    const s0 = snap();
    ev('pointerdown', 51, cx - 40, cy); await raf();
    ev('pointerdown', 52, cx + 40, cy); await raf();
    for (let i = 1; i <= 6; i++) { await raf(); quiesce(); ev('pointermove', 52, cx + 40 + i * 18, cy); }
    const sMid = snap();
    ev('pointerup', 52, cx + 40 + 6 * 18, cy); ev('pointerup', 51, cx - 40, cy);
    const sRel = snap(); const tRel = G.time; let maxDrift = 0, backT = null;
    for (let i = 0; i < 400; i++) {
      await raf(); quiesce(); const el = G.time - tRel; const dr = wrap(cam.yaw - sRel.camYaw);
      if (el <= 2.0 && Math.abs(dr) > Math.abs(maxDrift)) maxDrift = dr;
      if (el >= 2.0 && Math.abs(lag()) < 0.12) { backT = el; break; }
      if (el > 9.0) break;
    }
    out.mobile = { stage: sid, touchDrag: { dragCamDelta: r2(wrap(sMid.camYaw - s0.camYaw)), driftWithin2s: r2(maxDrift), backT: r2(backT, 2), lagEnd: r2(lag()) } };
  }

  out.errors = (window.__errs || []).slice(0, 10);
  return JSON.stringify(out);
})(window.__cam1Cfg || {});
