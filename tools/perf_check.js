// tools/perf_check.js —— 可重复的性能基准脚本（供 shot.py --js 执行；不改游戏逻辑）
//
// 用法（在仓库根目录，例如 worktree）：
//   ~/venvs/agent-stack/bin/python ~/agent-lab/fuyu-qingting/tools/shot.py \
//     "file://$PWD/index.html" shots2/s3_perf_1920x1080.png --w 1920 --h 1080 --wait 9000 \
//     --js "$(cat tools/perf_check.js)" --wait2 500
// 无帧率限制参考值：SHOT_EXTRA="--disable-frame-rate-limit --disable-gpu-vsync" 再跑一次。
//
// 流程：__evo.startGame() → 等 1.5s 预热 → 测 3s rAF 帧数（fps）并读 __evo.countCalls() /
//       renderer.info / qualityInfo() → 依次 setQuality('high'|'medium'|'low') 各测 2s fps
//       → 恢复初始档位 → 返回一条 JSON 字符串（< 1500 字符，适配 shot.py 的打印截断）。
(async () => {
  const evo = window.__evo;
  if (!evo || !evo.startGame) return JSON.stringify({ error: 'no __evo' });
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  const r1 = (v) => Math.round(v * 10) / 10;

  // 测 ms 毫秒内 rAF 回调次数 → { fps, frames, ms }；rAF 被节流/暂停时有兜底，不会挂死
  const measure = (ms) => new Promise((resolve) => {
    let n = 0, done = false; const t0 = performance.now();
    const fin = () => {
      if (done) return; done = true;
      const el = performance.now() - t0;
      resolve({ fps: r1(n * 1000 / el), frames: n, ms: Math.round(el) });
    };
    const tick = () => { n++; if (performance.now() - t0 >= ms) fin(); else requestAnimationFrame(tick); };
    requestAnimationFrame(tick);
    setTimeout(fin, ms * 3 + 500);
  });

  const q0 = evo.qualityInfo();
  evo.startGame();
  if (evo.player) evo.player.invuln = 9999;   // 仅测试态：基准期间玩家无敌，避免被咬死导致场景中途变化
  await sleep(1500);

  // 3s 基准：同时让 renderer.info 跨帧累积（autoReset=false：场景 + 后期每帧两趟渲染都计入）
  const info = evo.renderer.info, prevAuto = info.autoReset;
  info.autoReset = false; info.reset();
  const base = await measure(3000);
  const R = info.render, nf = Math.max(1, base.frames);
  const perFrame = {
    calls: r1(R.calls / nf), tris: Math.round(R.triangles / nf),
    points: Math.round(R.points / nf), lines: Math.round(R.lines / nf),
  };
  info.autoReset = prevAuto; info.reset();
  const mem = { geo: info.memory.geometries, tex: info.memory.textures, prog: info.programs ? info.programs.length : -1 };
  const cc = evo.countCalls();
  const q1 = evo.qualityInfo();

  // 三档扫描（各 2s）
  const tiers = {};
  for (const t of ['high', 'medium', 'low']) {
    evo.setQuality(t, 'perf');
    await sleep(300);                       // 让新档位的 pixelRatio / 后期参数生效稳定
    tiers[t] = (await measure(2000)).fps;
  }
  evo.setQuality(q0.tier, q0.source);       // 恢复初始档位与来源（截图即该设备默认画质）
  await sleep(500);

  return JSON.stringify({
    vp: window.innerWidth + 'x' + window.innerHeight, dpr: window.devicePixelRatio,
    q0: { tier: q0.tier, src: q0.source, pr: q0.pixelRatio, rays: q0.uRays, dof: q0.uDof, shafts: q0.shaftsVisible + '/' + q0.shafts, parts: q0.envParticlesDrawn + '/' + q0.envParticles },
    q1: q1.tier + '/' + q1.source,
    fps: base.fps, frames: base.frames, ms: base.ms,
    calls: cc, render: perFrame, mem: mem, tiers: tiers, restore: q0.tier,
  });
})()
