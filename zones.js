/* zones.js — 4 倍海域分区装饰（沉船沙地 / 海藻森林 / 珊瑚花园 / 深海岩廊 / 核心珊瑚礁）
   依赖：DSF.Flora（flora.js：岩石/海带/珊瑚写实库）、DSF.buildWreck（wreck.js：程序化沉船，回退用）、
        DSF.wreckSolids（wreck.js：沉船碰撞圆柱，纯数值）、THREE.GLTFLoader（gltf_loader.js，可选）
   暴露：DSF.buildZones(scene, env, {halfW, halfD, mobile}) -> {group, solids, update, zones, envGlb, rockPlan, hiddenProcRocks}
        DSF.envGlb.info() / window.__envGlb —— Blender 环境 glb 加载进度与结果
   Blender glb（桌面 assets/env/*.glb；手机 assets/env_m/*.glb 精简版）：沉船 wreck.glb（16.7k 三角）+ 珊瑚/礁石 6 种（staghorn/brain/seafan/table/rock_a/rock_b）
   + 高模活石 7 种（reef_rock_a..g，2500~3100 三角 / 1024 贴图，env_m 512 JPEG）：r3 起全量顶替旧低模岩石——
   隐藏 zones 5 区全部尺度≥1.2 的旧岩石实例（缩 0 埋地，移除对应 solids）、env.js 核心礁石带 20 槽位 / 8 根掩体礁柱 / 扩展层 72 块礁石丘（env 只给槽位），
   摆 80 个（桌面）/ 37 个（手机）2.2~9m 活石（核心礁 28 / 花园 18 / 沉船 8 / 开阔 10 / 岩廊 10 / 海藻 6 桌面；手机 18/8/4/4/2/1）。
   v6.1 碰撞：glb 硬质珊瑚 brain/table/staghorn（桌面 22 / 手机 10）与 flora 程序化硬质珊瑚 branch/brain/table/tube（水平尺度≥0.6m；桌面 145 / 手机 72）
   逐实例按世界顶点轮廓补 2~4 层圆柱（16 带剖面×1.02，含倾斜/非均匀缩放）；seafan、海草、anemone、soft、fan 保持可穿。
   异步加载不阻塞开局：先按原程序化逻辑建好场景与碰撞，glb 到货后再加入 group（按分区 visible 裁剪）；
   沉船加载失败 → 回退 DSF.buildWreck；珊瑚/礁石加载失败 → 保留原程序化实例（没有半成品）。
   手机/窄屏（UA 手机或 min(innerWidth,innerHeight)<600）默认加载 assets/env_m/（贴图 wreck 1024²、珊瑚 512²，JPEG，总 ~4.8MB），
   某个文件失败先回退 assets/env/<kind>.glb，再失败才走程序化；桌面始终 assets/env/ 不变。
   开关：URL ?envglb=0（或 window.DSF_GLB_ENV=false）整体关闭 → 完全走原程序化（buildWreck + Flora）；
        ?envglb=1（或 DSF_GLB_ENV=true）手机也强制走全量 assets/env/（与旧版一致）。 */
(function () {
  function mulberry(a) { return function () { a |= 0; a = a + 0x6D2B79F5 | 0; let t = Math.imul(a ^ a >>> 15, 1 | a); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; }; }

  // ============================================================ Blender 环境 glb：开关 / 进度 / 画质阴影
  const ENV_DIR = 'assets/env/';
  const ENV_DIR_LITE = 'assets/env_m/';
  const ENV_KINDS = ['wreck', 'staghorn', 'brain', 'seafan', 'table', 'rock_a', 'rock_b', 'reef_rock_a', 'reef_rock_b', 'reef_rock_c', 'reef_rock_d', 'reef_rock_e', 'reef_rock_f', 'reef_rock_g'];
  const ENV_CORAL_KINDS = ['staghorn', 'brain', 'seafan', 'table', 'rock_a', 'rock_b'];
  const HARD_CORAL_KINDS = { staghorn: 1, brain: 1, table: 1 };   // v6.1：硬质珊瑚（鹿角/脑/桌形）→ 按视觉轮廓建碰撞；seafan 薄扇保持可穿
  const FLORA_HARD_KINDS = { branch: 1, brain: 1, table: 1, tube: 1 };   // flora 程序化硬质珊瑚（≥0.6m 逐实例补圆柱）；海草/anemone/soft/fan 保持可穿
  const ROCK_PROFILE_NB = 16;
  const ENV_ROCK_KINDS = ['reef_rock_a', 'reef_rock_b', 'reef_rock_c', 'reef_rock_d', 'reef_rock_e', 'reef_rock_f', 'reef_rock_g'];   // 高模活石 7 种（build_rocks.py；e 平顶礁台 / f 碎礁堆 / g 海蚀礁柱）
  const WRECK_ROT_Y = -0.62, WRECK_ROT_Z = 0.1;     // 与旧代码一致：group.rotation.y=-0.62, rotation.z=0.1
  const ENVGLB = {
    started: false, enabled: false, state: {}, ready: 0, failed: 0, total: ENV_KINDS.length,
    instances: 0, plan: 0, planItems: [], rockPlan: 0, rockPlanItems: [], hiddenProc: 0, procBig: 0, procBigHidden: 0, procBigShrunk: 0,
    procRockTotal: 0, procRockHidden: 0, procRockSmall: 0, hiddenByZone: {}, glbRockByGroup: {}, glbRockHiddenOld: {},
    ms: {}, wreckOk: false, wreckMs: -1, tier: '', shadows: { cast: false, receive: false }, err: '', wreckFallback: false,
    base: '', lite: false, fallback: 0, dir: {}, foreground: null,
  };
  window.__envGlb = ENVGLB;
  function envNow() { return (typeof performance !== 'undefined' && performance.now) ? performance.now() : Date.now(); }
  function envAllMark() {   // v6.1：__perfT.envAll = 14 个环境 glb 全部结束时刻
    try {
      if (window.__perfT && ENVGLB.ready + ENVGLB.failed >= ENVGLB.total && window.__perfT.envAll == null) window.__perfT.envAll = Math.round(envNow());
    } catch (e) { /* ignore */ }
  }
  function envParam() {
    try { if (typeof location !== 'undefined' && location.search) return new URLSearchParams(location.search).get('envglb') || ''; } catch (e) { /* ignore */ }
    return '';
  }
  function envIsMobile() {
    return /Android|iPhone|iPad|iPod|Mobile/i.test(navigator.userAgent || '') || (typeof window !== 'undefined' && Math.min(window.innerWidth || 999, window.innerHeight || 999) < 600);
  }
  function envForceFull() {   // ?envglb=1 / DSF_GLB_ENV=true：手机也强制全量 assets/env（与旧版行为一致）
    var q = envParam();
    return q === '1' || q === 'on' || q === 'true' || window.DSF_GLB_ENV === true;
  }
  function envGlbOn() {
    var q = envParam();
    if (q === '0' || q === 'off' || q === 'false') return false;
    if (window.DSF_GLB_ENV === false || window.DSF_GLB_ENV === 0 || window.DSF_GLB_ENV === '0') return false;
    // 手机默认也加载（精简版 env_m ~4.8MB，七文件并行）；桌面默认全量 env；?envglb=0 关闭 / ?envglb=1 强制全量
    return !!(window.THREE && THREE.GLTFLoader);
  }
  function envDir() { return (envIsMobile() && !envForceFull()) ? ENV_DIR_LITE : ENV_DIR; }
  // 沉船碰撞等效兜底（仅在 wreck.js 没有 DSF.wreckSolids 时用）：船体沿长 22m、r≈3.5 分 8 段 + 主桅 r=1.2
  function wreckEqSolids() {
    const out = [];
    for (let i = 0; i < 8; i++) out.push({ x: -11 + i * (22 / 7), z: 0, r: 3.5, top: 8.5 });
    out.push({ x: -1.0, z: 0, r: 1.2, top: 10.4 });
    return out;
  }
  DSF.envGlb = {
    kinds: ENV_KINDS.slice(),
    enabled: () => envGlbOn(),
    info: () => ({
      enabled: ENVGLB.enabled, state: Object.assign({}, ENVGLB.state), ready: ENVGLB.ready, failed: ENVGLB.failed, total: ENVGLB.total,
      instances: ENVGLB.instances, plan: ENVGLB.plan, rockPlan: ENVGLB.rockPlan, hiddenProc: ENVGLB.hiddenProc, procBig: ENVGLB.procBig, procBigHidden: ENVGLB.procBigHidden, procBigShrunk: ENVGLB.procBigShrunk,
      procRockTotal: ENVGLB.procRockTotal, procRockHidden: ENVGLB.procRockHidden, procRockSmall: ENVGLB.procRockSmall, hiddenByZone: Object.assign({}, ENVGLB.hiddenByZone), glbRockByGroup: Object.assign({}, ENVGLB.glbRockByGroup), glbRockHiddenOld: Object.assign({}, ENVGLB.glbRockHiddenOld),
      ms: Object.assign({}, ENVGLB.ms), wreckOk: ENVGLB.wreckOk, wreckMs: ENVGLB.wreckMs,
      wreckFallback: ENVGLB.wreckFallback, tier: ENVGLB.tier, shadows: Object.assign({}, ENVGLB.shadows), err: ENVGLB.err,
      base: ENVGLB.base, lite: ENVGLB.lite, fallback: ENVGLB.fallback, dir: Object.assign({}, ENVGLB.dir),
      foreground: ENVGLB.foreground ? Object.assign({}, ENVGLB.foreground) : null,
      seat: ENVGLB.seat ? { n: ENVGLB.seat.n, adj: ENVGLB.seat.adj, maxSink: ENVGLB.seat.maxSink, overflow: ENVGLB.seat.overflow.slice(0, 8) } : null,
    }),
  };

  DSF.buildZones = function (scene, env, opts) {
    opts = opts || {};
    const HW = opts.halfW || 180, HD = opts.halfD || 128, MOBILE = !!opts.mobile;
    if (typeof DSF.Flora === 'undefined' || !DSF.Flora) return null;
    const F = DSF.Flora.init({ mobile: MOBILE });
    const group = new THREE.Group(); group.name = 'zones';
    const solids = [], updaters = [];
    const flora = { kelp: [], coral: [], rock: [] };   // 植被/礁石实例坐标（供隐蔽地形加成判定；不新增任何渲染）
    const GLB_ON = envGlbOn();
    ENVGLB.enabled = GLB_ON; ENVGLB.started = GLB_ON; ENVGLB.ready = 0; ENVGLB.failed = 0; ENVGLB.instances = 0; ENVGLB.plan = 0;
    ENVGLB.ms = {}; ENVGLB.wreckOk = false; ENVGLB.wreckMs = -1; ENVGLB.tier = ''; ENVGLB.err = ''; ENVGLB.wreckFallback = false;
    ENVGLB.state = {}; ENVGLB.planItems = []; ENVGLB.rockPlan = 0; ENVGLB.rockPlanItems = []; ENVGLB.hiddenProc = 0; ENVGLB.procBig = 0; ENVGLB.procBigHidden = 0; ENVGLB.procBigShrunk = 0; ENVGLB.dir = {}; ENVGLB.fallback = 0;
    ENVGLB.procRockTotal = 0; ENVGLB.procRockHidden = 0; ENVGLB.procRockSmall = 0; ENVGLB.hiddenByZone = {}; ENVGLB.glbRockByGroup = {}; ENVGLB.glbRockHiddenOld = {};
    ENVGLB.base = GLB_ON ? (envDir() === ENV_DIR_LITE ? 'env_m' : 'env') : ''; ENVGLB.lite = ENVGLB.base === 'env_m';
    ENVGLB.foreground = null;
    if (!GLB_ON) for (const k of ENV_KINDS) ENVGLB.state[k] = 'off';
    // 画质档 → glb 阴影：high 投+受；medium 只受；low 全关（与 __evo.setQuality 联动，update 里检测档位变化）
    const glbShadowRoots = [];
    function qualityTier() {
      try { if (window.__evo && typeof __evo.qualityInfo === 'function') { const q = __evo.qualityInfo(); if (q && q.tier) return q.tier; } } catch (e) { /* ignore */ }
      return MOBILE ? 'medium' : 'high';
    }
    function applyGlbShadows() {
      const t = qualityTier(), cast = t === 'high', receive = t !== 'low';
      ENVGLB.tier = t; ENVGLB.shadows = { cast: cast, receive: receive };
      for (let i = 0; i < glbShadowRoots.length; i++) glbShadowRoots[i].traverse(o => { if (o.isMesh) { o.castShadow = cast; o.receiveShadow = receive; } });
    }
    const rng = mulberry(20261218);
    const rr = (a, b) => a + rng() * (b - a);
    // ============================================================ v6.4 地面基准：真实渲染沙地网格高度
    //   env.seabedY 是解析函数；渲染沙地是粗网格线性插值（手机 110×44 段，格距约 4.2×8.0m）→ 解析高度与画面沙面差可达 0.2~0.4m，
    //   贴着 seabedY 摆的珊瑚/海草/活石/玩家与鱼底在丘顶/洼地会悬空或陷沙。这里直接读场景里的沙地网格（逐三角形精确插值）建采样器：
    //   · zones/flora/glb 实例 y 一律改用采样高度；· env.seabedY 替换为采样器（main 的玩家/鱼贴地、镜头避障、拾取物同步用真实沙面）；
    //   · env/glowWorld 已烘焙合并网格（沙地珊瑚站位/海草/礁石装饰）逐顶点按 (采样−解析) 对齐沙面。
    const sb0 = env.seabedY;
    let sandH = sb0, sandMeshRef = null;
    (function buildSandSampler() {
      let mesh = null;
      scene.traverse(o => {
        if (mesh || !o.isMesh || o.isInstancedMesh || !o.geometry || !o.geometry.attributes || !o.geometry.attributes.position) return;
        if (o.parent && o.parent.name === 'reefwater') return;
        if (o.geometry.attributes.position.count < 3000) return;
        if (!o.geometry.boundingBox) o.geometry.computeBoundingBox();
        const bb = o.geometry.boundingBox;
        if (bb.max.y < 0 && bb.max.x - bb.min.x > 300 && bb.max.z - bb.min.z > 200) mesh = o;
      });
      if (!mesh) return;
      sandMeshRef = mesh;
      mesh.updateMatrixWorld(true);
      const mw = mesh.matrixWorld, geo = mesh.geometry, pa = geo.attributes.position, n = pa.count, me = mw.elements;
      const haveMw = !!(me[12] || me[13] || me[14] || me[0] !== 1 || me[5] !== 1 || me[10] !== 1);
      const gx = new Float32Array(n), gy = new Float32Array(n), gz = new Float32Array(n);
      let x0 = 1e9, x1 = -1e9, z0 = 1e9, z1 = -1e9;
      const v = new THREE.Vector3();
      for (let i = 0; i < n; i++) {
        v.fromBufferAttribute(pa, i); if (haveMw) v.applyMatrix4(mw);
        gx[i] = v.x; gy[i] = v.y; gz[i] = v.z;
        if (v.x < x0) x0 = v.x; if (v.x > x1) x1 = v.x; if (v.z < z0) z0 = v.z; if (v.z > z1) z1 = v.z;
      }
      const ux = new Set(), uz = new Set();
      for (let i = 0; i < n; i++) { ux.add(Math.round(gx[i] * 1000)); uz.add(Math.round(gz[i] * 1000)); }
      const NX = ux.size, NZ = uz.size;
      if (NX < 2 || NZ < 2) return;
      const dx = (x1 - x0) / (NX - 1), dz = (z1 - z0) / (NZ - 1);
      if (!(dx > 0) || !(dz > 0)) return;
      const H = new Float32Array(NX * NZ), vix = new Int16Array(n), viz = new Int16Array(n);
      for (let i = 0; i < n; i++) {
        let ix = Math.round((gx[i] - x0) / dx), iz = Math.round((gz[i] - z0) / dz);
        ix = ix < 0 ? 0 : ix >= NX ? NX - 1 : ix; iz = iz < 0 ? 0 : iz >= NZ ? NZ - 1 : iz;
        vix[i] = ix; viz[i] = iz; H[ix * NZ + iz] = gy[i];
      }
      const cells = new Array((NX - 1) * (NZ - 1));
      const putTri = (a, b, c) => {
        const ax = vix[a], az = viz[a], bx = vix[b], bz = viz[b], cx2 = vix[c], cz2 = viz[c];
        const mi = Math.min(ax, bx, cx2), mj = Math.min(az, bz, cz2);
        if (mi < 0 || mj < 0 || mi >= NX - 1 || mj >= NZ - 1) return;
        const k = mi * (NZ - 1) + mj; let arr = cells[k]; if (!arr) arr = cells[k] = [];
        arr.push(ax, az, bx, bz, cx2, cz2);
      };
      const idx = geo.index;
      if (idx) { const ia = idx.array; for (let t = 0; t + 2 < ia.length; t += 3) putTri(ia[t], ia[t + 1], ia[t + 2]); }
      else for (let t = 0; t + 2 < n; t += 3) putTri(t, t + 1, t + 2);
      sandH = function (x, z) {
        if (!(x >= x0 && x <= x1 && z >= z0 && z <= z1)) return sb0(x, z);
        const fx = (x - x0) / dx, fz = (z - z0) / dz;
        let ci = Math.floor(fx), cj = Math.floor(fz);
        if (ci < 0) ci = 0; else if (ci > NX - 2) ci = NX - 2;
        if (cj < 0) cj = 0; else if (cj > NZ - 2) cj = NZ - 2;
        const arr = cells[ci * (NZ - 1) + cj];
        if (arr) for (let k = 0; k + 5 < arr.length; k += 6) {
          const ax = arr[k], az = arr[k + 1], bx = arr[k + 2], bz = arr[k + 3], cx2 = arr[k + 4], cz2 = arr[k + 5];
          const den = (bz - cz2) * (ax - cx2) + (cx2 - bx) * (az - cz2);
          if (Math.abs(den) < 1e-9) continue;
          const w0 = ((bz - cz2) * (fx - cx2) + (cx2 - bx) * (fz - cz2)) / den;
          const w1 = ((cz2 - az) * (fx - cx2) + (ax - cx2) * (fz - cz2)) / den;
          const w2 = 1 - w0 - w1;
          if (w0 >= -1e-4 && w1 >= -1e-4 && w2 >= -1e-4) return w0 * H[ax * NZ + az] + w1 * H[bx * NZ + bz] + w2 * H[cx2 * NZ + cz2];
        }
        const tx = Math.max(0, Math.min(1, fx - ci)), tz = Math.max(0, Math.min(1, fz - cj));
        const h00 = H[ci * NZ + cj], h10 = H[(ci + 1) * NZ + cj], h01 = H[ci * NZ + cj + 1], h11 = H[(ci + 1) * NZ + cj + 1];
        return (h00 * (1 - tx) + h10 * tx) * (1 - tz) + (h01 * (1 - tx) + h11 * tx) * tz;
      };
      // env/glowWorld 已烘焙的合并网格（珊瑚站位/海带/海草/礁石附着装饰）：逐顶点按地形差对齐到真实沙面（0.5m 网格缓存 delta）
      const dCache = new Map();
      const deltaAt = (x, z) => {
        const k = Math.round(x * 2) + ',' + Math.round(z * 2);
        let d = dCache.get(k); if (d === undefined) { d = sandH(x, z) - sb0(x, z); dCache.set(k, d); }
        return d;
      };
      const fixList = [];
      scene.traverse(o => {
        if (!o.isMesh || o.isInstancedMesh || o.geometry === geo) return;
        if (o.parent !== scene && !(o.parent && o.parent.name === 'glowWorld')) return;
        const m = o.material; if (!m || !m.vertexColors) return;
        const p2 = o.geometry && o.geometry.attributes && o.geometry.attributes.position; if (!p2) return;
        fixList.push([p2, m, o]);
      });
      for (let fi = 0; fi < fixList.length; fi++) {
        const p2 = fixList[fi][0]; let ch = false;
        for (let i = 0; i < p2.count; i++) {
          const d = deltaAt(p2.getX(i), p2.getZ(i));
          if (Math.abs(d) > 1e-4) { p2.setY(i, p2.getY(i) + d); ch = true; }
        }
        if (ch) { p2.needsUpdate = true; }
      }
      // ===== v7.6（WORLD-013）：env/glowWorld 每个记录部件（geometry.userData.parts）按「真实沙面 sandH」再做一次底部 9 点 maxGap 贴地 =====
      //   env 烘焙期只能对解析 seabedY 贴地；渲染沙面是粗网格插值（与解析差 0.1~0.4m，山丘/洼地最明显）→ 逐顶点 delta 对齐后，
      //   大部件（海扇 R~1.5m）两侧 delta 不同仍会翘边（桌面实测 1 件 0.11m）。这里对每个部件做一次 9 点 maxGap 下压（贴地口径同探针）：
      //   delta 之后 gap = y − sandH；下压 gap + margin（贴面 0.05 / 根类 kelp|grass|fan 0.06 → 根插沙 ≥0.05m），clamp 0.8m。
      //   meta.on === 'cover'（掩体塔顶附生，在石顶不在沙面）跳过。
      function partGap9(P, i0, n) {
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
          const g = y - sandH(sx, sz); if (g > mg) mg = g;
        }
        return mg;
      }
      for (let fi = 0; fi < fixList.length; fi++) {
        const p2 = fixList[fi][0], o = fixList[fi][2];
        const parts = o && o.geometry && o.geometry.userData && o.geometry.userData.parts;
        if (!parts || !parts.length) continue;
        const P = p2.array || p2; let ch = false;
        for (let pi = 0; pi < parts.length; pi++) {
          const pt = parts[pi]; if (!pt || !pt.n || pt.on === 'cover') continue;
          const root = pt.rt || /kelp|grass|fan/.test(pt.k || '');
          const margin = root ? 0.06 : 0.05;
          const dy = Math.min(Math.max(0, partGap9(P, pt.i0, pt.n) + margin), 0.8);
          if (dy > 1e-3) { for (let i = pt.i0; i < pt.i0 + pt.n; i++) P[i * 3 + 1] -= dy; ch = true; }
        }
        if (ch) p2.needsUpdate = true;
      }
      // ===== v7.6：env 的小石子 / 贝壳（InstancedMesh，env.js 具名 envPebbles / envShells）按真实沙面 sandH 贴地 =====
      //   它们不在上面的合并网格 fixList 里（那次逐顶点 delta 对齐只处理非实例化网格）→ 烘焙期对解析 seabedY 贴的石子，
      //   渲染沙面和解析差 0.1~0.4m 就会整体悬空（桌面实测 73/108 石子、12/40 贝壳，最大 0.38m）。这里逐实例底部 9 点 maxGap 下压。
      {
        const ringCache2 = new Map();
        const ring2 = (pa) => {
          let r = ringCache2.get(pa); if (r) return r;
          const n = pa.count; let y0 = 1e9, y1 = -1e9;
          for (let i = 0; i < n; i++) { const y = pa.getY(i); if (y < y0) y0 = y; if (y > y1) y1 = y; }
          const yb = y0 + Math.max(0.012, 0.03 * (y1 - y0));
          let x0 = 1e9, x1 = -1e9, z0 = 1e9, z1 = -1e9;
          for (let i = 0; i < n; i++) { if (pa.getY(i) > yb) continue; const x = pa.getX(i), z = pa.getZ(i); if (x < x0) x0 = x; if (x > x1) x1 = x; if (z < z0) z0 = z; if (z > z1) z1 = z; }
          const cx = (x0 + x1) / 2, cz = (z0 + z1) / 2; let R = 0;
          for (let i = 0; i < n; i++) { if (pa.getY(i) > yb) continue; const d = Math.hypot(pa.getX(i) - cx, pa.getZ(i) - cz); if (d > R) R = d; }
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
          r = { cx: cx, cz: cz, R: R, ys: ys }; ringCache2.set(pa, r);
          return r;
        };
        const m4 = new THREE.Matrix4(), mm = new THREE.Matrix4(), vv = new THREE.Vector3();
        scene.traverse(o => {
          if (!o.isInstancedMesh || !o.count || !(o.name === 'envPebbles' || o.name === 'envShells')) return;
          o.updateWorldMatrix(true, false);
          const ring = ring2(o.geometry.attributes.position);
          let ch = false;
          for (let i = 0; i < o.count; i++) {
            o.getMatrixAt(i, m4);
            if (Math.abs(m4.elements[0]) + Math.abs(m4.elements[5]) + Math.abs(m4.elements[10]) < 0.05) continue;
            mm.multiplyMatrices(o.matrixWorld, m4);
            let mg = -1e9;
            for (let k = 0; k < 9; k++) {
              const a = (k - 1) * Math.PI / 4;
              vv.set(ring.cx + (k ? Math.cos(a) * ring.R : 0), ring.ys[k], ring.cz + (k ? Math.sin(a) * ring.R : 0)).applyMatrix4(mm);
              const g = vv.y - sandH(vv.x, vv.z); if (g > mg) mg = g;
            }
            const dy = Math.min(Math.max(0, mg + 0.04), 0.4);
            if (dy > 1e-3) { m4.elements[13] -= dy; o.setMatrixAt(i, m4); ch = true; }
          }
          if (ch) o.instanceMatrix.needsUpdate = true;
        });
      }
    })();
    if (sandMeshRef) env.seabedY = sandH;
    env.sandY = sandH; window.__sandY = sandH;
    const sb = (x, z) => env.seabedY(x, z);
    // ============================================================ v7.4 严格贴地座位（WORLD-012）
    //   c4 只比「包围盒底中心 vs 沙面」，斜坡/起伏处中心贴地但一侧翘起的实例漏检（桌面 106/670、手机 48/312 实测）。
    //   这里与 tests 严格探针同一口径：取几何底部环（本地 y<=minY+3%高度 的顶点）的环心+8 方位圆周 = 9 个本地采样点，
    //   乘以实例世界矩阵（含倾斜/非均匀缩放/rotY），maxGap = max(pointY − sandH(x,z))。
    //   摆放时把 y 下压 maxGap + 0.02m（斜坡高侧对齐沙面、低侧略嵌入）；最多下压 0.6m，超出记 overflow（疑似位置错）。
    const SEAT_MARGIN = 0.02, SEAT_MAX_SINK = 0.6;
    ENVGLB.seat = { n: 0, adj: 0, maxSink: 0, overflow: [] };
    const seatRingCache = new Map();
    function ringOfFlat(flat) {
      const n = flat.length / 3 | 0;
      let y0 = 1e9, y1 = -1e9;
      for (let i = 0; i < n; i++) { const y = flat[i * 3 + 1]; if (y < y0) y0 = y; if (y > y1) y1 = y; }
      const yb = y0 + Math.max(0.012, 0.03 * (y1 - y0));
      let x0 = 1e9, x1 = -1e9, z0 = 1e9, z1 = -1e9;
      for (let i = 0; i < n; i++) {
        if (flat[i * 3 + 1] > yb) continue;
        const x = flat[i * 3], z = flat[i * 3 + 2];
        if (x < x0) x0 = x; if (x > x1) x1 = x; if (z < z0) z0 = z; if (z > z1) z1 = z;
      }
      const cx = (x0 + x1) / 2, cz = (z0 + z1) / 2;
      let R = 0;
      for (let i = 0; i < n; i++) {
        if (flat[i * 3 + 1] > yb) continue;
        const d = Math.hypot(flat[i * 3] - cx, flat[i * 3 + 2] - cz); if (d > R) R = d;
      }
      return { cx: cx, y0: y0, cz: cz, R: R };
    }
    function seatRingGeo(geo) {
      let r = seatRingCache.get(geo);
      if (r) return r;
      const pa = geo.attributes.position, n = pa.count, flat = new Float32Array(n * 3);
      for (let i = 0; i < n; i++) { flat[i * 3] = pa.getX(i); flat[i * 3 + 1] = pa.getY(i); flat[i * 3 + 2] = pa.getZ(i); }
      r = ringOfFlat(flat); seatRingCache.set(geo, r);
      return r;
    }
    function seatMaxGap(ring, x, y, z, sx, sy, sz, rotY, tx, tz, order) {
      E.set(tx, rotY, tz, order || 'YXZ'); Q.setFromEuler(E);
      M.compose(V.set(x, y, z), Q, SC.set(sx, sy, sz));
      let mg = -1e9;
      for (let k = 0; k < 9; k++) {
        const a = (k - 1) * Math.PI / 4;
        V.set(ring.cx + (k ? Math.cos(a) * ring.R : 0), ring.y0, ring.cz + (k ? Math.sin(a) * ring.R : 0)).applyMatrix4(M);
        const g = V.y - sb(V.x, V.z); if (g > mg) mg = g;
      }
      return mg;
    }
    function seatY(ring, x, y, z, sx, sy, sz, rotY, tx, tz, order, margin) {
      const g = seatMaxGap(ring, x, y, z, sx, sy, sz, rotY, tx, tz, order), need = g + (margin === undefined ? SEAT_MARGIN : margin);
      ENVGLB.seat.n++;
      if (need <= 0) return y;
      let dy = need, over = false;
      if (dy > SEAT_MAX_SINK) { dy = SEAT_MAX_SINK; over = true; }
      ENVGLB.seat.adj++; if (dy > ENVGLB.seat.maxSink) ENVGLB.seat.maxSink = +dy.toFixed(3);
      if (over) ENVGLB.seat.overflow.push({ x: +(+x).toFixed(1), z: +(+z).toFixed(1), gap: +g.toFixed(3), max: SEAT_MAX_SINK });
      return y - dy;
    }
    const CELL = 96;
    const buckets = new Map();
    let curZone = 0;   // 当前正在布置的分区编号（进 bucket key + userData，用于按区裁剪）
    const M = new THREE.Matrix4(), Q = new THREE.Quaternion(), E = new THREE.Euler(), V = new THREE.Vector3(), SC = new THREE.Vector3();

    // 按 (品种, 区块) 收集实例：每个区块一个 InstancedMesh，可被视锥剔除（大图不卡）
    function push(key, geo, mat, x, y, z, sx, sy, sz, rotY, tiltX, tiltZ, tint, tag) {
      const k = curZone + '|' + key + '|' + Math.floor((x + HW) / CELL) + ',' + Math.floor((z + HD) / CELL);
      let b = buckets.get(k);
      if (!b) { b = { geo, mat, items: [] }; buckets.set(k, b); }
      const item = [x, y, z, sx, sy, sz, rotY, tiltX, tiltZ, tint || 0xffffff];   // [10]=hidden, [11]=tag（'fg'=v10 前景环带，仅审计分类，不参与渲染判定）
      if (tag) item[11] = tag;
      b.items.push(item);
      return item;
    }
    const procRocks = [];   // 程序化礁石实例记录（供高模 glb 活石「顶替 + 隐藏重叠旧石」用；idx 10 = 1 → 实例隐藏）
    // stk1：按真实轮廓的分层圆柱（替代 c5 全高单层）—— 世界顶点按高度分 3~6 带（相邻层上下重叠 0.25m），
    //   每层 r = 该高度带内顶点最大水平半径 ×margin（×1.02）；层 y 范围覆盖全部顶点（底向下/顶向上取整）。
    //   细长石/珊瑚顶部/底部收窄能反映出来（不再用全高最大值把石间缝填满）；同一 xz 心（硬质珊瑚 = 世界轮廓包围盒中心，礁石类 = 实例原点）。
    //   顶点覆盖：每个顶点 y 必落入某带 → 该层 r ≥ 该顶点水平距离 → 视觉网格全部被至少一层包住（vBad=0）。
    const PROFILE_OVERLAP = 0.25;
    // 带内点集的最小包围圆（Nayuki 随机增量：O(n) 期望；固定顺序保证确定性）
    function mecOfBand(flat, ids) {
      const n = ids.length;
      const P = ids.slice().sort((a, b) => (((a + 1) * 2654435761) >>> 0) % 9973 - (((b + 1) * 2654435761) >>> 0) % 9973);
      let cx = flat[P[0] * 3], cz = flat[P[0] * 3 + 2], r2 = 0;
      const inC = (i) => { const dx = flat[i * 3] - cx, dz = flat[i * 3 + 2] - cz; return dx * dx + dz * dz <= r2 + 1e-9; };
      for (let i = 1; i < n; i++) {
        if (inC(P[i])) continue;
        const ax = flat[P[i] * 3], az = flat[P[i] * 3 + 2];
        cx = ax; cz = az; r2 = 0;
        for (let j = 0; j < i; j++) {
          if (inC(P[j])) continue;
          const bx = flat[P[j] * 3], bz = flat[P[j] * 3 + 2];
          cx = (ax + bx) * 0.5; cz = (az + bz) * 0.5; r2 = ((ax - bx) * (ax - bx) + (az - bz) * (az - bz)) * 0.25;
          for (let k = 0; k < j; k++) {
            if (inC(P[k])) continue;
            const px = flat[P[k] * 3], pz = flat[P[k] * 3 + 2];
            const d = 2 * (ax * (bz - pz) + bx * (pz - az) + px * (az - bz));
            if (Math.abs(d) < 1e-9) {
              const d1 = (ax - bx) * (ax - bx) + (az - bz) * (az - bz), d2 = (ax - px) * (ax - px) + (az - pz) * (az - pz), d3 = (bx - px) * (bx - px) + (bz - pz) * (bz - pz);
              if (d1 >= d2 && d1 >= d3) { cx = (ax + bx) * 0.5; cz = (az + bz) * 0.5; r2 = d1 * 0.25; }
              else if (d2 >= d3) { cx = (ax + px) * 0.5; cz = (az + pz) * 0.5; r2 = d2 * 0.25; }
              else { cx = (bx + px) * 0.5; cz = (bz + pz) * 0.5; r2 = d3 * 0.25; }
            } else {
              const a2 = ax * ax + az * az, b2 = bx * bx + bz * bz, p2 = px * px + pz * pz;
              cx = (a2 * (bz - pz) + b2 * (pz - az) + p2 * (az - bz)) / d;
              cz = (a2 * (px - bx) + b2 * (ax - px) + p2 * (bx - ax)) / d;
              const dx = ax - cx, dz = az - cz; r2 = dx * dx + dz * dz;
            }
          }
        }
      }
      return { x: cx, z: cz, r: Math.sqrt(r2) };
    }
    function conservativeCylinder(worldFlat, ox, oz, margin, centerMode) {
      const n = worldFlat.length / 3 | 0;
      if (!n) return null;
      let x0 = 1e9, x1 = -1e9, y0 = 1e9, y1 = -1e9, z0 = 1e9, z1 = -1e9;
      for (let i = 0; i < n; i++) {
        const vx = worldFlat[i * 3], vy = worldFlat[i * 3 + 1], vz = worldFlat[i * 3 + 2];
        if (vx < x0) x0 = vx; if (vx > x1) x1 = vx;
        if (vy < y0) y0 = vy; if (vy > y1) y1 = vy;
        if (vz < z0) z0 = vz; if (vz > z1) z1 = vz;
      }
      const x = centerMode === 'bbox' ? +((x0 + x1) * 0.5).toFixed(2) : +ox.toFixed(2);
      const z = centerMode === 'bbox' ? +((z0 + z1) * 0.5).toFixed(2) : +oz.toFixed(2);
      const span = Math.max(1e-4, y1 - y0);
      let maxR = 0;
      for (let i = 0; i < n; i++) { const d = Math.hypot(worldFlat[i * 3] - x, worldFlat[i * 3 + 2] - z); if (d > maxR) maxR = d; }
      // 层数 3~6：按高度（每层 ~0.9m）取，越高层越多（上限 6、下限 3）—— 带宽越窄，层半径越贴近该高度真实轮廓
      const N = Math.max(3, Math.min(6, Math.ceil(span / 0.9)));
      const yy0 = Math.floor(y0 * 100) / 100, yy1 = Math.ceil(y1 * 100) / 100;
      const layers = [];
      let rMax = 0;
      const ceil2 = (v) => Math.ceil(v * 100) / 100;
      const idx = [];   // 当前高度带内的顶点下标（复用）
      for (let l = 0; l < N; l++) {
        const ea = y0 + span * l / N, eb = y0 + span * (l + 1) / N;
        // 相邻层上下各外扩 overlap/2 → 相邻两层重叠 0.25m；首层下探到 yy0、末层上探到 yy1
        let ly0 = l === 0 ? yy0 : Math.floor((ea - PROFILE_OVERLAP * 0.5) * 100) / 100;
        let ly1 = l === N - 1 ? yy1 : Math.ceil((eb + PROFILE_OVERLAP * 0.5) * 100) / 100;
        if (ly0 < yy0) ly0 = yy0; if (ly1 > yy1) ly1 = yy1;
        let mr = 0; idx.length = 0;
        for (let i = 0; i < n; i++) {
          const vy = worldFlat[i * 3 + 1]; if (vy < ly0 - 0.001 || vy > ly1 + 0.001) continue;
          idx.push(i);
          const d = Math.hypot(worldFlat[i * 3] - x, worldFlat[i * 3 + 2] - z); if (d > mr) mr = d;
        }
        // fixqa B-03：层基准圆 = 该高度带顶点的「最小包围圆 MEC」（旧：以固定 xz 心、带内最大半径×1.02 → 不对称块窄侧胖 0.3–0.5m，
        //   珊瑚花园 岩石×桌面珊瑚 视觉缝 1.3–1.6m 但碰撞缝 0.64m）。MEC 仍包住带内全部顶点（审计 vBad=0），只是没有多余膨胀。
        const baseC = idx.length >= 8 ? mecOfBand(worldFlat, idx) : { x: x, z: z, r: mr * margin };
        const lr0 = Math.ceil((baseC.r + 0.02) * 100) / 100;
        const bx0 = idx.length >= 8 ? +baseC.x.toFixed(2) : x, bz0 = idx.length >= 8 ? +baseC.z.toFixed(2) : z;
        // 递归 2 分（最多 4 簇）：沿主轴按投影中位数分两半；子圆必须「不超出基准圆」（dist(子圆心,基准心)+r ≤ R基准−0.02）
        //   → 任意方向都不比基准圆胖，只在真实收窄的方向变贴；不满足就保留基准圆（圆盘类形状自然不拆）。
        let split = null;
        if (idx.length >= 12) {
          let parts = [{ ids: idx.slice(), c: { x: bx0, z: bz0, r: lr0 } }];
          for (let pass = 0; pass < 2; pass++) {
            const nextParts = [];
            for (let pi = 0; pi < parts.length; pi++) {
              const part = parts[pi], hs = part.ids, c0 = part.c;
              if (hs.length < 12 || c0.r < 0.5) { nextParts.push(part); continue; }
              let mx = 0, mz = 0;
              for (let q = 0; q < hs.length; q++) { mx += worldFlat[hs[q] * 3]; mz += worldFlat[hs[q] * 3 + 2]; }
              mx /= hs.length; mz /= hs.length;
              let cxx = 0, cxz = 0, czz = 0;
              for (let q = 0; q < hs.length; q++) { const dx = worldFlat[hs[q] * 3] - mx, dz = worldFlat[hs[q] * 3 + 2] - mz; cxx += dx * dx; cxz += dx * dz; czz += dz * dz; }
              const ang = 0.5 * Math.atan2(2 * cxz, cxx - czz), ax = Math.cos(ang), az = Math.sin(ang);
              const prj = new Array(hs.length);
              for (let q = 0; q < hs.length; q++) prj[q] = worldFlat[hs[q] * 3] * ax + worldFlat[hs[q] * 3 + 2] * az;
              const sorted = prj.slice().sort((a, b) => a - b), med = sorted[sorted.length >> 1];
              const qa = [], qb = [];
              for (let q = 0; q < hs.length; q++) (prj[q] < med ? qa : qb).push(hs[q]);
              if (qa.length < 4 || qb.length < 4) { nextParts.push(part); continue; }
              const ca = mecOfBand(worldFlat, qa), cb = mecOfBand(worldFlat, qb);
              const outA = Math.hypot(ca.x - bx0, ca.z - bz0) + ca.r, outB = Math.hypot(cb.x - bx0, cb.z - bz0) + cb.r;
              if (Math.max(outA, outB) <= lr0 + 0.005 && Math.max(ca.r, cb.r) < c0.r - 0.06) { nextParts.push({ ids: qa, c: ca }); nextParts.push({ ids: qb, c: cb }); }
              else nextParts.push(part);
            }
            parts = nextParts;
          }
          if (parts.length > 1) split = parts.map(q => q.c);
        }
        if (split) {
          for (let h = 0; h < split.length; h++) {
            const c = split[h], lx = +c.x.toFixed(2), lz = +c.z.toFixed(2), lr = Math.ceil((c.r + 0.02) * 100) / 100;
            const reach = lr + Math.hypot(lx - x, lz - z);
            if (reach > rMax) rMax = reach;
            layers.push({ x: lx, z: lz, y0: ly0, y1: ly1, r: lr });
          }
        } else {
          const reach = lr0 + Math.hypot(bx0 - x, bz0 - z);
          if (reach > rMax) rMax = reach;
          layers.push({ x: bx0, z: bz0, y0: ly0, y1: ly1, r: lr0 });
        }
      }
      return { x: x, z: z, r: +rMax.toFixed(2), y0: yy0, top: yy1, layers: layers };
    }
    // v6.1：世界空间视觉轮廓 → 多层圆柱（顶点全部经实例矩阵后按世界高度分带；含倾斜/非均匀缩放 → 轮廓严格包含视觉）
    //   供 flora 硬质珊瑚实例与 glb 硬质珊瑚复用（与活石 rockProfile 同一套 16 带剖面；半径 ×margin）
    function worldProfileSolids(worldFlat, ox, oz, margin) {
      const pr = rockProfile(worldFlat);
      const layers = [];
      let reach = 0, top = -1e9, bot = 1e9;
      for (let li = 0; li < pr.layers.length; li++) {
        const pl = pr.layers[li], lr = +(pl.r * margin).toFixed(2);
        layers.push({ x: +pr.cx.toFixed(2), z: +pr.cz.toFixed(2), y0: +pl.y0.toFixed(2), y1: +pl.y1.toFixed(2), r: lr });
        const q = lr + Math.hypot(pr.cx - ox, pr.cz - oz);   // 含层心偏移的等效半径：空间哈希不漏查
        if (q > reach) reach = q;
        if (pl.y1 > top) top = pl.y1;
        if (pl.y0 < bot) bot = pl.y0;
      }
      return { layers: layers, r: +reach.toFixed(2), y0: +bot.toFixed(2), top: +top.toFixed(2) };
    }
    // 程序化珊瑚几何的局部顶点缓存（每个几何体只取一次）
    const coralFlatCache = new Map();
    function coralFlatOf(geo) {
      let fl = coralFlatCache.get(geo);
      if (fl !== undefined) return fl;
      try {
        const pa = geo.attributes.position, n = pa.count;
        fl = new Float32Array(n * 3);
        for (let i = 0; i < n; i++) { fl[i * 3] = pa.getX(i); fl[i * 3 + 1] = pa.getY(i); fl[i * 3 + 2] = pa.getZ(i); }
      } catch (e) { fl = null; }
      coralFlatCache.set(geo, fl);
      return fl;
    }
    function worldFlatOf(localFlat, mat) {   // 局部顶点 → 世界顶点（实例矩阵，含倾斜/缩放）
      const n = localFlat.length / 3 | 0, out = new Float32Array(n * 3);
      for (let i = 0; i < n; i++) {
        V.set(localFlat[i * 3], localFlat[i * 3 + 1], localFlat[i * 3 + 2]).applyMatrix4(mat);
        out[i * 3] = V.x; out[i * 3 + 1] = V.y; out[i * 3 + 2] = V.z;
      }
      return out;
    }
    function addRock(x, z, sc, o) {
      o = o || {};
      const v = Math.floor(rng() * F.geo.rock.length) % F.geo.rock.length;
      const sy = o.sy || rr(0.62, 1.08), y = sb(x, z) + sc * sy * (o.sink !== undefined ? o.sink : 0.28);
      const tint = [0xffffff, 0xe6e2d2, 0xd2dcd8, 0xcfd6c2, 0xe2d2c2][Math.floor(rng() * 5)];
      const sx = sc * rr(0.85, 1.15), sz = sc * rr(0.85, 1.15);
      const item = push('rock' + v, F.geo.rock[v], F.mat.rock, x, y, z, sx, sc * sy, sz, rng() * 6.28, rr(-0.12, 0.12), rr(-0.12, 0.12), tint);
      procRocks.push({ zone: curZone, x: x, z: z, y: y, sc: sc, r: Math.max(sx, sz), item: item, hidden: false, v: v });
      flora.rock.push({ x: x, z: z, r: Math.max(sx, sz) });
      if (sc >= 1.6 && !o.noSolid) { const so = { x: x, z: z, r: Math.max(sx, sz) * (sc < 2.4 ? 0.80 : 0.96), top: y + sc * sy * 0.98 }; solids.push(so); procRocks[procRocks.length - 1].solid = so; }   // 占位半径（保持既有布局判定）；最终碰撞在全部布置完成后统一重建为全高保守圆柱（c5）
      return y;
    }
    function addKelpCluster(cx, cz, n, hMin, hMax, tag) {
      const gs = F.geo.kelp;
      flora.kelp.push({ x: cx, z: cz, r: 1.6 });
      for (let i = 0; i < n; i++) {
        const a = rng() * 6.28, d = rng() * 1.3;
        const x = cx + Math.cos(a) * d, z = cz + Math.sin(a) * d;
        const h = rr(hMin, hMax), w = h * 0.40;
        const v = Math.floor(rng() * gs.length) % gs.length;
        const tint = [0xffffff, 0xe2eccf, 0xd2e0b6, 0xcfd9a8][Math.floor(rng() * 4)];
        const rotY = rng() * 6.28, tx = rr(-0.16, 0.16), tz = rr(-0.16, 0.16);   // rng 顺序与旧版一致：rotY→tiltX→tiltZ
        const y = seatY(seatRingGeo(gs[v]), x, sb(x, z) - 0.25, z, w, h, w, rotY, tx, tz);
        push('kelp' + v, gs[v], F.mat.kelp, x, y, z, w, h, w, rotY, tx, tz, tint, tag);
      }
    }
    const CORAL_KINDS = ['branch', 'brain', 'table', 'fan', 'tube', 'anemone', 'soft'];
    // v11：珊瑚主色板（紫 / 品红 / 橙 / 粉 / 黄 / 红 / 蓝紫 轮换；青绿 + 黄绿各 1，占 12.5%）—— 去「青一色」
    const CORAL_TINTS = [
      0xff7ab8, 0xffa05a, 0xc28cff, 0xffe066, 0xff7060, 0xffa8cc, 0x8a9cff, 0xf58ce0,
      0xffc070, 0xd9b8ff, 0xff8a70, 0xfff08a, 0x9d8cff, 0xffc490, 0x6fe6d2, 0xc2e67a,
    ];
    function addCoral(x, z, sc, kind, tintHex, tag) {
      const k = kind || CORAL_KINDS[Math.floor(rng() * CORAL_KINDS.length)];
      const gs = F.geo.coral[k]; if (!gs || !gs.length) return;
      const v = Math.floor(rng() * gs.length) % gs.length;
      const mat = F.mat.coral[k];
      const tint = tintHex || CORAL_TINTS[Math.floor(rng() * CORAL_TINTS.length)];   // v11：原 10 色粉彩（薄荷/浅蓝/白占 40%）→ 16 色紫/橙/粉/黄/红/蓝紫主调
      const sy = sc * rr(0.85, 1.25), rotY = rng() * 6.28, tx = rr(-0.22, 0.22), tz = rr(-0.22, 0.22);   // rng 顺序与旧版一致
      // 严格贴地：底部 9 点 maxGap 下压；海扇（fan）根必须插入沙面/石面 ≥0.05m → margin 0.07（v7.6）
      const y = seatY(seatRingGeo(gs[v]), x, sb(x, z) - 0.05, z, sc, sy, sc, rotY, tx, tz, undefined, k === 'fan' ? 0.07 : undefined);
      push('coral' + k + v, gs[v], mat, x, y, z, sc, sy, sc, rotY, tx, tz, tint, tag);
      flora.coral.push({ x: x, z: z, r: sc, fg: tag === 'fg', kind: k });
    }

    // ============================================================ 分区
    const zones = [];

    const zoneRocks = {};   // 珊瑚花园(2) / 核心珊瑚礁(4) 的程序化礁石基座坐标，供 glb 主力实例散布用
    let wreckPending = null;
    curZone = 0;
    // 1) 沉船沙地：沉船在 (40,54)，装饰集中在它周围 40m 内（沙地 + 散石 + 小海草 + 海葵）
    {
      const wx = 40, wz = 54;
      const wy = sb(wx, wz) - 1.25;                 // 与旧代码一致：海床面下沉 1.25
      const placeWreck = (o) => { o.position.set(wx, wy, wz); o.rotation.y = WRECK_ROT_Y; o.rotation.z = WRECK_ROT_Z; };
      const addWreckSolids = (list) => {            // 旧 solids 在 group 当地坐标（已按横倾/下沉换算），按 rotY 转到世界
        const cs = Math.cos(WRECK_ROT_Y), sn = Math.sin(WRECK_ROT_Y);
        for (const so of (list || [])) {
          const lx = so.x * cs + so.z * sn, lz = -so.x * sn + so.z * cs;
          solids.push({ x: wx + lx, z: wz + lz, r: so.r, top: wy + (so.top || 6) });
        }
      };
      const buildProcWreck = () => {                // 回退：旧程序化沉船（?envglb=0，或 wreck.glb 加载失败）
        if (typeof DSF.buildWreck !== 'function') return null;
        const w = DSF.buildWreck({ mobile: MOBILE });
        placeWreck(w.group); group.add(w.group); updaters.push(w.update);
        return w;
      };
      if (!GLB_ON) {
        const w = buildProcWreck();
        if (w) addWreckSolids(w.solids);
      } else {
        // 不建旧模型，碰撞直接取 wreck.js 同一套圆柱（DSF.wreckSolids 与 buildWreck().solids 完全一致）；
        // 万一没有该函数则用 8 段船体 r=3.5 + 主桅 r=1.2 等效兜底
        addWreckSolids(typeof DSF.wreckSolids === 'function' ? DSF.wreckSolids() : wreckEqSolids());
        wreckPending = { wx, wy, wz, buildProcWreck };
      }
      const inW = () => [wx + rr(-38, 38), wz + rr(-34, 34)];
      const nR = MOBILE ? 8 : 14;
      for (let i = 0; i < nR; i++) { const [x, z] = inW(); if (Math.hypot(x - wx, z - wz) < 12) continue; addRock(x, z, rr(0.8, 3.2)); }
      const nK = MOBILE ? 5 : 8;
      for (let i = 0; i < nK; i++) { const [x, z] = inW(); addKelpCluster(x, z, 2 + Math.floor(rng() * 2), 2.5, 6.0); }
      const nC = MOBILE ? 6 : 10;
      for (let i = 0; i < nC; i++) { const [x, z] = inW(); addCoral(x, z, rr(1.0, 2.4), ['anemone', 'soft', 'branch', 'tube'][Math.floor(rng() * 4)]); }
      zones.push({ name: '沉船沙地', x: wx, z: wz, r: 42, kind: 'wreck' });
    }

    curZone = 1;
    // 2) 海藻森林：核心区 (-108, 36) 半径 ~46m 的高大海带林，成簇长在礁石基座上
    {
      const cx0 = -108, cz0 = 36;
      const nCl = MOBILE ? 18 : 40;
      for (let i = 0; i < nCl; i++) {
        const a = rng() * 6.28, d = Math.pow(rng(), 0.72) * 46;
        const cx = cx0 + Math.cos(a) * d, cz = cz0 + Math.sin(a) * d * 1.1;
        if (rng() < 0.7) addRock(cx, cz, rr(1.2, 2.8), { sy: rr(0.5, 0.8) });
        addKelpCluster(cx + rr(-0.8, 0.8), cz + rr(-0.8, 0.8), 3 + Math.floor(rng() * 2), 10, 19);
        if (rng() < 0.35) addKelpCluster(cx + rr(-2.2, 2.2), cz + rr(-2.2, 2.2), 2, 8, 13);
      }
      const nS = MOBILE ? 12 : 26;
      for (let i = 0; i < nS; i++) {
        const a = rng() * 6.28, d = Math.pow(rng(), 0.6) * 44;
        addCoral(cx0 + Math.cos(a) * d, cz0 + Math.sin(a) * d * 1.1, rr(0.9, 2.2), ['soft', 'soft', 'fan', 'anemone'][Math.floor(rng() * 4)]);
      }
      zones.push({ name: '海藻森林', x: cx0, z: cz0, r: 50, kind: 'kelp' });
    }

    curZone = 2;
    // 3) 珊瑚花园：核心区 (108, -54) 半径 ~44m，围绕礁石基座成片长满各类珊瑚
    {
      const cx0 = 108, cz0 = -54;
      const nR = MOBILE ? 8 : 18;
      const rocks = [];
      for (let i = 0; i < nR; i++) {
        const a = rng() * 6.28, d = Math.pow(rng(), 0.7) * 40;
        const x = cx0 + Math.cos(a) * d, z = cz0 + Math.sin(a) * d;
        addRock(x, z, rr(1.4, 4.0), { sy: rr(0.55, 0.95) });
        rocks.push([x, z]);
      }
      zoneRocks[2] = rocks;
      const nC = MOBILE ? 40 : 76;
      const kindsAll = ['branch', 'brain', 'table', 'fan', 'tube', 'anemone', 'soft'];
      for (let i = 0; i < nC; i++) {
        const rc = rocks[Math.floor(rng() * rocks.length)];
        const a = rng() * 6.28, d = Math.pow(rng(), 0.8) * 4.2;
        addCoral(rc[0] + Math.cos(a) * d, rc[1] + Math.sin(a) * d, rr(1.0, 2.9), kindsAll[Math.floor(rng() * kindsAll.length)]);
      }
      const nK = MOBILE ? 8 : 16;
      for (let i = 0; i < nK; i++) {
        const a = rng() * 6.28, d = Math.pow(rng(), 0.7) * 42;
        addKelpCluster(cx0 + Math.cos(a) * d, cz0 + Math.sin(a) * d, 3, 4, 9);
      }
      zones.push({ name: '珊瑚花园', x: cx0, z: cz0, r: 46, kind: 'coral' });
    }

    curZone = 3;
    // 4) 深海岩廊：核心区 (-6, -92) 一带的巨石/石柱群 + 稀疏软珊瑚与海带
    {
      const cx0 = -4, cz0 = -92;
      const nR = MOBILE ? 12 : 24;
      for (let i = 0; i < nR; i++) {
        const a = rng() * 6.28, d = Math.pow(rng(), 0.7) * 58;
        const big = rng() < 0.42;
        const sc = big ? rr(5.5, 10.5) : rr(2.2, 5.0);
        const x = cx0 + Math.cos(a) * d * 1.25, z = cz0 + Math.sin(a) * d * 0.8;
        addRock(x, z, sc, { sy: big ? rr(1.1, 1.9) : rr(0.7, 1.2), sink: 0.22 });
        if (big && rng() < 0.5) addRock(x + rr(-3, 3), z + rr(-3, 3), sc * rr(0.45, 0.7), { sy: rr(0.8, 1.4), noSolid: true });
      }
      const nS = MOBILE ? 12 : 26;
      for (let i = 0; i < nS; i++) {
        const a = rng() * 6.28, d = Math.pow(rng(), 0.6) * 56;
        addCoral(cx0 + Math.cos(a) * d * 1.2, cz0 + Math.sin(a) * d * 0.8, rr(1.2, 2.8), ['soft', 'fan', 'anemone', 'tube'][Math.floor(rng() * 4)]);
      }
      const nK = MOBILE ? 6 : 14;
      for (let i = 0; i < nK; i++) {
        const a = rng() * 6.28, d = Math.pow(rng(), 0.6) * 56;
        addKelpCluster(cx0 + Math.cos(a) * d * 1.2, cz0 + Math.sin(a) * d * 0.8, 3, 5, 11);
      }
      zones.push({ name: '深海岩廊', x: cx0, z: cz0, r: 60, kind: 'canyon' });
    }

    // 5) 核心珊瑚礁：出生点周围 (0,-6) 半径 30m —— 把「珊瑚礁」场景直接放进游戏开局眼前
    {
      curZone = 4;
      const cx0 = 0, cz0 = -6;
      const nR = MOBILE ? 10 : 22;
      const rocks = [];
      for (let i = 0; i < nR; i++) {
        const a = rng() * 6.28, d = 3 + Math.pow(rng(), 0.75) * 26;
        const x = cx0 + Math.cos(a) * d, z = cz0 + Math.sin(a) * d * 0.85;
        addRock(x, z, rr(1.2, 3.4), { sy: rr(0.5, 0.9) });
        rocks.push([x, z]);
      }
      zoneRocks[4] = rocks;
      const nC = MOBILE ? 54 : 116;
      const kindsAll = ['branch', 'branch', 'brain', 'table', 'fan', 'tube', 'anemone', 'soft', 'soft'];
      for (let i = 0; i < nC; i++) {
        const rc = rocks[Math.floor(rng() * rocks.length)];
        const a = rng() * 6.28, d = Math.pow(rng(), 0.85) * 4.0;
        addCoral(rc[0] + Math.cos(a) * d, rc[1] + Math.sin(a) * d, rr(1.0, 2.7), kindsAll[Math.floor(rng() * kindsAll.length)]);
      }
      const nK = MOBILE ? 6 : 12;
      for (let i = 0; i < nK; i++) {
        const a = rng() * 6.28, d = 6 + Math.pow(rng(), 0.7) * 24;
        addKelpCluster(cx0 + Math.cos(a) * d, cz0 + Math.sin(a) * d * 0.85, 3, 4, 10);
      }
      zones.push({ name: '核心珊瑚礁', x: cx0, z: cz0, r: 30, kind: 'core' });
    }

    // ============================================================ Blender glb 珊瑚/礁石「主力」实例（规划）
    // 现有程序化布置（含 rng 序列）完全不变；这里用后续 rng 在核心珊瑚礁(4) 与珊瑚花园(2) 里再放一批 glb 主力实例：
    // 6 种 × 两区合计 43 个（桌面；每区 3~4 个/种）/ 手机 22 个；贴地 y=seabedY、随机朝向 + 轻微倾斜、尺度 1.5~4m。
    // 加载失败/未到货：照常玩 —— 程序化实例本来就没删。
    const glbPlan = [];
    if (GLB_ON) {
      const COUNTS = MOBILE
        ? { 2: [2, 2, 2, 1, 2, 2], 4: [2, 2, 2, 1, 2, 2] }
        : { 2: [4, 4, 4, 3, 4, 4], 4: [4, 4, 3, 3, 3, 3] };
      const ZC = { 2: [108, -54], 4: [0, -6] };
      const tooClose = (x, z, r) => {          // 与既有碰撞圆柱（沉船/大石）留间距，glb 礁石不叠进大石里
        for (let i = 0; i < solids.length; i++) {
          const s = solids[i], dx = x - s.x, dz = z - s.z, sr = s.r + r;
          if (dx * dx + dz * dz < sr * sr) return true;
        }
        return false;
      };
      for (const zk of [2, 4]) {
        const rocks = zoneRocks[zk] || [], cc = ZC[zk];
        for (let ki = 0; ki < ENV_CORAL_KINDS.length; ki++) {
          const kind = ENV_CORAL_KINDS[ki], isRock = kind === 'rock_a' || kind === 'rock_b';
          const n = COUNTS[zk][ki];
          for (let i = 0; i < n; i++) {
            let x = cc[0], z = cc[1];
            const sc = isRock ? rr(1.6, 4.0) : rr(1.5, 3.2);
            for (let tries = 0; tries < 12; tries++) {    // 与 addCoral 同分布：随机礁石锚点 + 4.2m 内幂律半径
              const rc = rocks[Math.floor(rng() * rocks.length)] || cc;
              const a = rng() * 6.2832, d = Math.pow(rng(), 0.8) * 4.2;
              x = rc[0] + Math.cos(a) * d; z = rc[1] + Math.sin(a) * d;
              if (Math.abs(x) > HW - 2 || Math.abs(z) > HD - 2) continue;
              if (isRock && tooClose(x, z, sc * 0.55)) continue;
              break;
            }
            glbPlan.push({
              kind: kind, zone: zk, isRock: isRock, sc: +sc.toFixed(3),
              x: +x.toFixed(2), z: +z.toFixed(2), y: +sb(x, z).toFixed(3),
              rotY: +(rng() * 6.2832).toFixed(3), tiltX: +rr(-0.07, 0.07).toFixed(3), tiltZ: +rr(-0.07, 0.07).toFixed(3),
            });
          }
        }
      }
      ENVGLB.plan = glbPlan.length;
      ENVGLB.planItems = glbPlan;      // 调试/验收：每个 glb 实例的 {kind, zone, x, y, z, rotY, sc}
    }

    // ============================================================ Blender glb 高模活石：全量顶替旧低模大石/石柱（r3）
    // 旧程序化低模岩石（zones.js 里 addRock 的 flora 岩石实例：5 区共 107 个尺度≥1.2，另有 2 个 <1.2 的小石保留）
    // + env.js 的核心礁石带 20 块、8 根掩体礁石塔、扩展层 72 块礁石丘（env.js 在 glb 模式下不再生成低模几何，只暴露槽位）
    // → 全部由 Blender 高模活石 glb（a..g 7 种）顶替：
    //   核心礁 20 槽位 + 8 掩体柱（g，按 cover r/top 定尺，柱高对齐原塔顶）/ 珊瑚花园 18 / 沉船 8 / 开阔水域散布 10 / 深海岩廊 10 / 海藻森林 6
    //   桌面 80 个；手机（env_m）37 个（10+8 / 8 / 4 / 4 / 2 / 1）。
    // 贴地：y = seabedY − box.min.y·sc·sy − 0.06·sc；碰撞：核心槽位/掩体柱原地复用 env.solids 条目、其余新活石规划期占位 1 条
    //       （数量不变），glb 到货后按网格顶点视觉轮廓生成 2~4 层圆柱（每层 r = 该高度带最大水平半径×1.02，y 覆盖视觉底~顶）；
    //       被隐藏旧石的 zones.solids 同步移除（无隐形碰撞）。glb 珊瑚礁石 rock_a/rock_b 同样规划期占位、到货原地更新（main 才收得到）。
    // rng：全部在既有 glbPlan 之后取数 → 旧程序化布局/珊瑚 glb 布局逐位不变。
    const glbRockPlan = [], hiddenProcRocks = [];
    const ROCK_RATIO = { reef_rock_a: 0.60, reef_rock_b: 0.86, reef_rock_c: 0.62, reef_rock_d: 1.02, reef_rock_e: 0.50, reef_rock_f: 0.60, reef_rock_g: 1.55 };
    const ROCK_WIDTH = { reef_rock_g: 0.82 };     // g 海蚀礁柱：宽 0.82 × 高 1.55（glb 实测包围盒）
    if (GLB_ON) {
      const RC = MOBILE
        ? { covers: 8, garden: 8, wreck: 4, open: 4, canyon: 2, kelp: 1 }
        : { covers: 8, garden: 18, wreck: 8, open: 10, canyon: 10, kelp: 6 };
      const RS = (env && env.rockSlots) ? env.rockSlots : { cores: [], covers: [] };
      const GS = (opts && opts.glowSlots) ? opts.glowSlots : [];

      // ---- 1) 先隐藏全部旧低模岩石实例（尺度 ≥1.2；<1.2 的小石保留）并移除其 zones.solids（无隐形碰撞）
      let procTotal = 0, procHidden = 0, procSmall = 0;
      const hidByZone = {};
      const smallKeep = [];   // 保留可见的 <1.2 小石（v5.10：≥0.5 的补实体圆柱，杜绝「能钻进中石」）
      for (let i = 0; i < procRocks.length; i++) {
        const p = procRocks[i];
        procTotal++;
        if (p.sc < 1.2 && Math.max(p.item[3], p.item[5]) < 1.2) { procSmall++; smallKeep.push(p); continue; }   // 仅留 <1.2 的小石（尺寸按实际矩阵缩放判定）
        if (!p.hidden) { p.hidden = true; p.item[10] = 1; }
        if (p.solid) p.solid.__rm = true;
        procHidden++;
        hidByZone['z' + p.zone] = (hidByZone['z' + p.zone] || 0) + 1;
        hiddenProcRocks.push({ zone: p.zone, x: p.x, z: p.z, sc: p.sc, r: p.r });
      }
      for (let i = solids.length - 1; i >= 0; i--) if (solids[i].__rm) solids.splice(i, 1);
      const tooCloseSolids = solids.slice();     // 现存碰撞（沉船 17 根；被隐藏旧石的已移除）——活石不叠进去

      // ---- 2) 规划新活石
      const chosen = [];      // 已摆活石 {x, z, r}
      const zoneOf = (x, z) => { let bi = 4, bv = 1e9; for (let i = 0; i < zones.length; i++) { const z0 = zones[i], v = Math.hypot(x - z0.x, z - z0.z) / z0.r; if (v < bv) { bv = v; bi = i; } } return bi; };
      const farFromChosen = (x, z, r, k) => { for (let i = 0; i < chosen.length; i++) { const q = chosen[i]; if (Math.hypot(q.x - x, q.z - z) < (q.r + r) * k) return false; } return true; };
      const addLive = (grp, kind, x, z, sc, sy, o2) => {
        o2 = o2 || {};
        const w = (ROCK_WIDTH[kind] || 1.0) * sc;
        const it = {
          grp: grp, kind: kind, zone: zoneOf(x, z), x: +x.toFixed(2), z: +z.toFixed(2), y: +sb(x, z).toFixed(3), sc: +sc.toFixed(3), sy: +(sy || 1).toFixed(3),
          rotY: +(rng() * 6.2832).toFixed(3), tiltX: +(o2.tx !== undefined ? o2.tx : rr(-0.03, 0.03)).toFixed(3), tiltZ: +(o2.tz !== undefined ? o2.tz : rr(-0.03, 0.03)).toFixed(3),
          w: +w.toFixed(2), gap: 0, top: 0, r: 0, h: 0, wd: 0, dd: 0, envSolid: (o2.envSolid !== undefined ? o2.envSolid : -2),
        };
        glbRockPlan.push(it);
        chosen.push({ x: x, z: z, r: w * 0.5 });
        return it;
      };
      const scatter = (cc, dMax, count, o2) => {
        o2 = o2 || {};
        const out = [];
        for (let tries = 0; tries < count * 30 && out.length < count; tries++) {
          const a = rng() * 6.2832, d = Math.sqrt(rng()) * dMax;
          const x = cc[0] + Math.cos(a) * d, z = cc[1] + Math.sin(a) * d;
          if (Math.abs(x) > HW - 6 || Math.abs(z) > HD - 6) continue;
          if (Math.hypot(x, z) < 8.5) continue;                                 // 出生点 8m 内不摆
          if (Math.hypot(x - 40, z - 54) < 12.5) continue;                      // 沉船本体
          if (!farFromChosen(x, z, 1.0, o2.k || 0.62)) continue;
          let bad = false;
          for (let i = 0; i < tooCloseSolids.length; i++) { const so = tooCloseSolids[i]; if (Math.hypot(x - so.x, z - so.z) < so.r + 1.4) { bad = true; break; } }
          if (bad) continue;
          out.push([x, z]);
        }
        return out;
      };

      // 2.1 掩体礁柱 8 根（核心礁）：槽位 = env.rockSlots.covers；g 柱宽 = 2·r·1.04（贴合原碰撞/隐蔽半径），柱顶 ≈ 原石帽顶（top + 0.58·capR）
      for (let i = 0; i < RS.covers.length && i < RC.covers; i++) {
        const c = RS.covers[i], gw = ROCK_WIDTH.reef_rock_g;
        const sc = (2 * c.r * 1.04) / gw;
        const targetTop = c.top + 0.58 * c.capR;
        const sy = Math.max(0.85, (targetTop - (sb(c.x, c.z) - 0.06 * sc)) / (ROCK_RATIO.reef_rock_g * sc));
        addLive('cover', 'reef_rock_g', c.x, c.z, sc, sy, { envSolid: c.solid, tx: 0, tz: 0 });
      }
      // 2.2 核心礁石带（env.rockSlots.cores，桌面 20 / 手机 10）：原地顶替（碰撞条目沿用 env.solids[c.solid]，只改 r/top）
      {
        const kinds = ['reef_rock_a', 'reef_rock_c', 'reef_rock_e', 'reef_rock_f', 'reef_rock_c', 'reef_rock_a', 'reef_rock_f', 'reef_rock_e'];
        for (let i = 0; i < RS.cores.length; i++) {
          const c = RS.cores[i];
          const sc = Math.max(2.6, Math.min(7.2, 2 * c.r * 1.06));
          const kind = kinds[(i * 3 + 1) % kinds.length];
          const hOld = Math.max(0.8, c.top - sb(c.x, c.z));
          const sy = Math.max(0.9, Math.min(1.35, (hOld * 1.06) / (ROCK_RATIO[kind] * sc)));
          addLive('core', kind, c.x, c.z, sc, sy, { envSolid: c.solid });
        }
      }
      // 2.3 珊瑚花园 18（手机 8）：锚点 = 原花园礁石基座（procRocks zone 2，尺度≥1.2）原地放大；不足则区心补撒
      {
        const kinds = ['reef_rock_a', 'reef_rock_b', 'reef_rock_c', 'reef_rock_e', 'reef_rock_d', 'reef_rock_f', 'reef_rock_c', 'reef_rock_e'];
        const anch = [];
        for (let i = 0; i < procRocks.length; i++) { const p = procRocks[i]; if (p.zone === 2 && p.sc >= 1.2) anch.push(p); }
        anch.sort((a, b) => b.sc - a.sc || Math.hypot(a.x - 108, a.z + 54) - Math.hypot(b.x - 108, b.z + 54));
        let n = 0;
        for (let i = 0; i < anch.length && n < RC.garden; i++) {
          const p = anch[i];
          const sc = Math.max(3.1, Math.min(7.6, 2 * p.r * 1.04));
          if (!farFromChosen(p.x, p.z, sc * 0.5, 0.55)) continue;
          addLive('garden', kinds[n % kinds.length], p.x, p.z, sc, 1);
          n++;
        }
        if (n < RC.garden) {
          const ex = scatter([108, -54], 38, RC.garden - n, { k: 0.62 });
          for (let i = 0; i < ex.length; i++) { addLive('garden', kinds[(n + i) % kinds.length], ex[i][0], ex[i][1], rr(3.4, 6.2), 1); n++; }
        }
      }
      // 2.4 沉船 8（手机 4）：先取原沉船区大礁石锚点（zone 0, 尺度≥1.2, 离船体 ≥12m，按尺度大优先——即 r2 换过的那批位置），再用船头/船侧附近的扩展层礁石丘槽位（10~40m）补足
      {
        const kinds = ['reef_rock_c', 'reef_rock_a', 'reef_rock_e', 'reef_rock_f', 'reef_rock_b'];
        const anch = [];
        for (let i = 0; i < procRocks.length; i++) { const p = procRocks[i]; if (p.zone === 0 && p.sc >= 1.2 && Math.hypot(p.x - 40, p.z - 54) >= 12) anch.push({ x: p.x, z: p.z, r: p.r, sc: p.sc }); }
        anch.sort((a, b) => b.sc - a.sc);
        const anchors = anch.slice(0, MOBILE ? 2 : 6);
        const gl = [];
        for (let i = 0; i < GS.length; i++) { const g = GS[i]; const d = Math.hypot(g.x - 40, g.z - 54); if (d >= 10 && d <= 40) gl.push({ x: g.x, z: g.z, r: g.r, sc: 0, d: d }); }
        gl.sort((a, b) => a.d - b.d);
        for (let i = 0; i < gl.length; i++) anchors.push(gl[i]);
        let n = 0;
        for (let i = 0; i < anchors.length && n < RC.wreck; i++) {
          const p = anchors[i], sc = Math.max(3.0, Math.min(7.2, 2 * p.r * 1.04));
          if (!farFromChosen(p.x, p.z, sc * 0.5, 0.58)) continue;
          let bad = false;
          for (let k = 0; k < tooCloseSolids.length; k++) { const so = tooCloseSolids[k]; if (Math.hypot(p.x - so.x, p.z - so.z) < so.r + sc * 0.42) { bad = true; break; } }
          if (bad) continue;
          addLive('wreck', kinds[n % kinds.length], p.x, p.z, sc, 1);
          n++;
        }
      }
      // 2.5 开阔水域散布 10（手机 4）：扩展层礁石丘槽位（远离五区中心 / 出生点 8.5m / 沉船 12.5m），大而扁的礁台/礁堆优先
      {
        const kinds = ['reef_rock_e', 'reef_rock_f', 'reef_rock_e', 'reef_rock_a', 'reef_rock_c'];
        const ZC = [[40, 54, 46], [-108, 36, 52], [108, -54, 50], [-4, -92, 62], [0, -6, 34]];
        const cand = [];
        for (let i = 0; i < GS.length; i++) {
          const g = GS[i];
          if (Math.abs(g.x) > HW - 8 || Math.abs(g.z) > HD - 8) continue;
          if (Math.hypot(g.x, g.z) < 8.5) continue;
          if (Math.hypot(g.x - 40, g.z - 54) < 12.5) continue;
          let inZone = false;
          for (let k = 0; k < ZC.length; k++) if (Math.hypot(g.x - ZC[k][0], g.z - ZC[k][1]) < ZC[k][2]) { inZone = true; break; }
          if (inZone) continue;
          cand.push(g);
        }
        cand.sort((a, b) => b.r - a.r);
        let n = 0;
        for (let i = 0; i < cand.length && n < RC.open; i++) {
          const g = cand[i], sc = Math.max(2.8, Math.min(9.0, 2 * g.r * (0.58 + 0.38 * rng())));
          if (!farFromChosen(g.x, g.z, sc * 0.5, 0.62)) continue;
          addLive('open', kinds[n % kinds.length], g.x, g.z, sc, 1);
          n++;
        }
        if (n < RC.open) {
          const ex = scatter([60, 14], 26, RC.open - n, { k: 0.62 });
          for (let i = 0; i < ex.length; i++) { addLive('open', kinds[(n + i) % kinds.length], ex[i][0], ex[i][1], rr(3.2, 7.0), 1); n++; }
        }
      }
      // 2.6 深海岩廊 10（手机 2）：原 5.5~10.5m 礁柱锚点里挑大的，用 g（海蚀礁柱）/d（尖峰礁柱）等高柱体顶替
      {
        const kinds = ['reef_rock_g', 'reef_rock_d', 'reef_rock_g', 'reef_rock_b', 'reef_rock_g'];
        const anch = [];
        for (let i = 0; i < procRocks.length; i++) { const p = procRocks[i]; if (p.zone === 3 && p.sc >= 1.2) anch.push(p); }
        anch.sort((a, b) => b.sc - a.sc || Math.hypot(a.x + 4, a.z + 92) - Math.hypot(b.x + 4, b.z + 92));
        let n = 0;
        for (let i = 0; i < anch.length && n < RC.canyon; i++) {
          const p = anch[i];
          const kind = kinds[n % kinds.length];
          const sc = Math.max(4.6, Math.min(9.0, 2 * p.r * (kind === 'reef_rock_g' ? 0.62 : 0.72) * (0.82 + 0.24 * rng())));
          if (!farFromChosen(p.x, p.z, sc * 0.5, 0.55)) continue;
          addLive('canyon', kind, p.x, p.z, sc, 1);
          n++;
        }
      }
      // 2.7 海藻森林 6（手机 1）：原海带礁石基座锚点（zone 1）挑大的原地放大
      {
        const kinds = ['reef_rock_a', 'reef_rock_c', 'reef_rock_f', 'reef_rock_e', 'reef_rock_a', 'reef_rock_c'];
        const anch = [];
        for (let i = 0; i < procRocks.length; i++) { const p = procRocks[i]; if (p.zone === 1 && p.sc >= 1.2) anch.push(p); }
        anch.sort((a, b) => b.sc - a.sc);
        let n = 0;
        for (let i = 0; i < anch.length && n < RC.kelp; i++) {
          const p = anch[i], sc = Math.max(2.9, Math.min(6.4, 2 * p.r * 1.04));
          if (!farFromChosen(p.x, p.z, sc * 0.5, 0.55)) continue;
          addLive('kelp', kinds[n % kinds.length], p.x, p.z, sc, 1);
          n++;
        }
      }

      // 非槽位新活石：规划期先占位 1 个碰撞圆柱（main.js 在建 zones 时已按引用拷走 zones.solids → 必须同步 push），
      // glb 到货后 addRockInstances 用实测包围盒原地改 r/top（无隐形/错位碰撞）
      for (let i = 0; i < glbRockPlan.length; i++) {
        const p = glbRockPlan[i];
        if (p.envSolid >= 0 || p.grp === 'cover') continue;
        const so = { x: p.x, z: p.z, r: +(0.42 * p.sc).toFixed(2), top: +(sb(p.x, p.z) + ROCK_RATIO[p.kind] * p.sc * (p.sy || 1) * 0.95).toFixed(2), y0: +(sb(p.x, p.z) - 2).toFixed(2), placeholder: true };
        solids.push(so); p.solidRef = so;
      }
      // glb 珊瑚礁石（rock_a/rock_b）也同步占位：main.js 在 __buildZones 返回时按引用拷走 zones.solids，
      // 异步 addGlbInstances 再 push 的新条目 main 看不到（r3 后这 14 块可见石头无碰撞）→ 改为规划期占位、到货原地更新
      for (let i = 0; i < glbPlan.length; i++) {
        const p = glbPlan[i];
        if (!p.isRock) continue;
        const so = { x: p.x, z: p.z, r: +(0.5 * p.sc * 0.95).toFixed(2), top: +(p.y + 0.9 * p.sc).toFixed(2), y0: +(p.y - 1).toFixed(2), placeholder: true };
        solids.push(so); p.solidRef = so;
      }
      // v5.10：被保留可见的 <1.2 小石（r3 时只给 sc≥1.6 建过 solids → 中石无碰撞，玩家可钻进）按 flora 岩石几何顶点再补圆柱。
      // 阈值 0.5m（<0.5 视为卵石不挡鱼）；放在全部 glb 规划之后 → 既有活石/礁石布局与 rng 逐位不变。
      if (smallKeep.length) {
        for (let i = 0; i < smallKeep.length; i++) {
          const p = smallKeep[i];
          const sx = Math.abs(p.item[3]), sz = Math.abs(p.item[5]);
          if (Math.max(sx, sz) < 0.5) continue;                       // <0.5 视为卵石不挡鱼
          // c5：与渲染实例同一矩阵的世界顶点 → 全高保守圆柱（含倾斜/非均匀缩放，×1.03）
          let con = null;
          try {
            E.set(p.item[7], p.item[6], p.item[8], 'YXZ'); Q.setFromEuler(E);
            M.compose(V.set(p.item[0], p.item[1], p.item[2]), Q, SC.set(p.item[3], p.item[4], p.item[5]));
            const rg = F.geo.rock[p.v]; if (!rg.boundingBox) rg.computeBoundingBox();
            const rbb = rg.boundingBox;
            V.set((rbb.min.x + rbb.max.x) * 0.5, 0, (rbb.min.z + rbb.max.z) * 0.5).applyMatrix4(M);
            con = conservativeCylinder(worldFlatOf(coralFlatOf(rg), M), V.x, V.z, 1.02);
          } catch (e) { con = null; }
          if (con) solids.push({ x: con.x, z: con.z, r: con.r, top: con.top, y0: con.y0, layers: con.layers, smallKeep: true, conservative: true, ox: +p.x.toFixed(2), oz: +p.z.toFixed(2), visG: F.geo.rock[p.v], visM: M.clone(), visMat: F.mat.rock });
        }
      }
      ENVGLB.rockPlan = glbRockPlan.length; ENVGLB.rockPlanItems = glbRockPlan;
      ENVGLB.hiddenProc = procHidden;
      ENVGLB.procRockTotal = procTotal; ENVGLB.procRockHidden = procHidden; ENVGLB.procRockSmall = procSmall; ENVGLB.hiddenByZone = hidByZone;
      ENVGLB.procBig = procTotal; ENVGLB.procBigHidden = procHidden; ENVGLB.procBigShrunk = 0;
      const gBy = {}; for (let i = 0; i < glbRockPlan.length; i++) gBy[glbRockPlan[i].grp] = (gBy[glbRockPlan[i].grp] || 0) + 1;
      ENVGLB.glbRockByGroup = gBy;
      ENVGLB.glbRockHiddenOld = { envCoreRocks: RS.cores.length, envCovers: RS.covers.length, glowRocks: (GS ? GS.length : 0) };
      ENVGLB.planItems = glbPlan;
    }

    // ============================================================ v10 前景装饰层（第一眼）：出生点 6~22m 环带
    //   · 珊瑚 +40%（桌面 116→+48；手机 54→+16）、海草 +30%（桌面 12→+4 簇；手机 6→+1 簇）
    //   · 前方 12m 视角走廊（x∈[-1,12.5], |z|<3.6）留空，不挡视线不遮玩家；6m 内同样不摆
    //   · 与 reefwater.js 3 条 hero 斜束落点保持 ≥3.2m 距离，避免珊瑚盖住落沙光斑
    //   · 独立 rngF：既有 5 区 / glb 布局与碰撞完全不变；珊瑚只进 flora.coral（隐蔽地形），不新增碰撞
    {
      curZone = 4;
      const rngF = mulberry(20261222);
      const fr = (a, b) => a + rngF() * (b - a);
      const SPAWN_R0 = 6, SPAWN_R1 = 22, CORRIDOR_X = 12.5, CORRIDOR_HW = 3.6;
      const POOLS = MOBILE ? [[12.0, -4.0], [16.0, -2.0], [12.0, 2.0]] : [[16.0, -6.0], [18.0, -2.0], [16.0, 8.0]];
      const inCorridor = (x, z) => (x > -1.0 && x < CORRIDOR_X && Math.abs(z) < CORRIDOR_HW);
      const clearSolids = (x, z, pad) => {
        for (let i = 0; i < solids.length; i++) { const s = solids[i], dx = x - s.x, dz = z - s.z, rr2 = s.r + pad; if (dx * dx + dz * dz < rr2 * rr2) return false; }
        return true;
      };
      const clearPools = (x, z, pad) => {
        for (let i = 0; i < POOLS.length; i++) { const dx = x - POOLS[i][0], dz = z - POOLS[i][1], rr2 = pad; if (dx * dx + dz * dz < rr2 * rr2) return false; }
        return true;
      };
      const pick = (pad, frontBias) => {
        for (let t = 0; t < 60; t++) {
          // 70% 落在前方 ±66° 扇区（镜头看得到的框架），30% 全环，保证环带围住出生点
          const a = (rngF() < frontBias) ? fr(-1.15, 1.15) : rngF() * 6.2832;
          const d = Math.sqrt(fr(SPAWN_R0 * SPAWN_R0, SPAWN_R1 * SPAWN_R1));
          const x = Math.cos(a) * d, z = Math.sin(a) * d;
          if (Math.abs(x) > HW - 6 || Math.abs(z) > HD - 6) continue;
          if (inCorridor(x, z) || !clearPools(x, z, pad) || !clearSolids(x, z, pad)) continue;
          return [x, z, d];
        }
        return null;
      };
      const VIVID = CORAL_TINTS;   // v11：与主色板同一套 16 色（紫/品红/橙/粉/黄/红/蓝紫 + 2 冷色），前景环带不再偏薄荷/浅蓝
      const RING_KINDS = ['branch', 'branch', 'table', 'fan', 'brain', 'tube', 'anemone', 'soft', 'soft'];
      const nFC = MOBILE ? 16 : 48, placed = [];
      for (let i = 0; i < nFC; i++) {
        let p = null;
        for (let t = 0; t < 14 && !p; t++) {
          const q = pick(4.0, 0.7);
          if (!q) continue;
          let ok = true;
          for (let k = 0; k < placed.length; k++) if (Math.hypot(q[0] - placed[k][0], q[1] - placed[k][1]) < 2.1) { ok = false; break; }
          if (ok) p = q;
        }
        if (!p) continue;
        placed.push(p);
        addCoral(p[0], p[1], MOBILE ? fr(0.9, 1.9) : fr(1.05, 2.35), RING_KINDS[Math.floor(rngF() * RING_KINDS.length)], VIVID[Math.floor(rngF() * VIVID.length)], 'fg');
      }
      const nFK = MOBILE ? 1 : 4, kelpPlaced = [];
      for (let i = 0; i < nFK; i++) {
        for (let t = 0; t < 24; t++) {
          const a = (rngF() < 0.75) ? fr(-1.05, 1.05) : rngF() * 6.2832;
          const d = fr(8, SPAWN_R1);
          const x = Math.cos(a) * d, z = Math.sin(a) * d;
          if (inCorridor(x, z) || !clearPools(x, z, 5.2) || !clearSolids(x, z, 2.0)) continue;
          let ok = true;
          for (let k = 0; k < kelpPlaced.length; k++) if (Math.hypot(x - kelpPlaced[k][0], z - kelpPlaced[k][1]) < 5) { ok = false; break; }
          if (!ok) continue;
          kelpPlaced.push([x, z]);
          addKelpCluster(x, z, MOBILE ? 2 : 3, MOBILE ? 3.0 : 3.2, MOBILE ? 5.5 : 6.4, 'fg');
          break;
        }
      }
      ENVGLB.foreground = { ring: [SPAWN_R0, SPAWN_R1], corridor: { x: [-1.0, CORRIDOR_X], hw: CORRIDOR_HW }, coral: placed.length, kelp: kelpPlaced.length };
    }

    // ============================================================ v6.1 glb 硬质珊瑚碰撞占位（放在前景布置之后 → 不改 rngF 布局）
    //   glb 硬质珊瑚（staghorn/brain/table，桌面 22 / 手机 12）规划期先占 1 条圆柱（main 在 buildZones 返回时按引用拷走 zones.solids）；
    //   到货后 addGlbInstances 按视觉轮廓多层圆柱原地更新。seafan 薄扇保持可穿。
    if (GLB_ON) {
      for (let i = 0; i < glbPlan.length; i++) {
        const p = glbPlan[i];
        if (!HARD_CORAL_KINDS[p.kind]) continue;
        const so = { x: p.x, z: p.z, r: +(0.45 * p.sc).toFixed(2), top: +(p.y + 0.8 * p.sc).toFixed(2), y0: +(p.y - 0.5).toFixed(2), placeholder: true, hardCoral: p.kind };
        solids.push(so); p.solidRef = so;
      }
    }

    // ============================================================ 实例化
    let inst = 0;
    for (const [key, b] of buckets.entries()) {
      const mesh = new THREE.InstancedMesh(b.geo, b.mat, b.items.length);
      mesh.frustumCulled = true;
      const col = new THREE.Color();
      const bcol = key.split('|'), bkind = bcol.length > 1 ? bcol[1] : '';
      const coralKind = bkind.indexOf('coral') === 0 ? bkind.slice(5).replace(/\d+$/, '') : '';
      const hardFlora = FLORA_HARD_KINDS[coralKind] === 1;
      const cFlat = hardFlora ? coralFlatOf(b.geo) : null;
      for (let i = 0; i < b.items.length; i++) {
        const it = b.items[i];
        if (it[10]) {                       // 被 glb 高模活石顶替的旧低模大石：实例缩 0 并埋到地下 500m（visible=false 等价；solids 不变）
          E.set(0, 0, 0, 'YXZ'); Q.setFromEuler(E);
          M.compose(V.set(it[0], it[1] - 500, it[2]), Q, SC.set(0.0001, 0.0001, 0.0001));
          mesh.setMatrixAt(i, M);
          col.setHex(0xffffff); mesh.setColorAt(i, col);
          continue;
        }
        E.set(it[7], it[6], it[8], 'YXZ');
        Q.setFromEuler(E);
        M.compose(V.set(it[0], it[1], it[2]), Q, SC.set(it[3], it[4], it[5]));
        mesh.setMatrixAt(i, M);
        col.setHex(it[9]); mesh.setColorAt(i, col);
        if (it[11] === 'fg') (mesh.userData.fgIdx || (mesh.userData.fgIdx = [])).push(i);   // v10 前景环带实例（严格贴地审计单列）
        // v6.1：flora 硬质珊瑚（branch/brain/table/tube，水平尺度 ≥0.6m）逐实例补全高保守圆柱（世界顶点最大水平半径×1.03，含倾斜/缩放）
        if (cFlat && Math.max(Math.abs(it[3]), Math.abs(it[5])) >= 0.6) {
          let con = null;
          try { con = conservativeCylinder(worldFlatOf(cFlat, M), it[0], it[2], 1.02, 'bbox'); } catch (e) { con = null; }
          if (con) solids.push({ x: con.x, z: con.z, r: con.r, top: con.top, y0: con.y0, layers: con.layers, hardFlora: coralKind, conservative: true, ox: +it[0].toFixed(2), oz: +it[2].toFixed(2), visG: b.geo, visM: M.clone(), visMat: b.mat });
        }
      }
      mesh.instanceMatrix.needsUpdate = true;
      if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
      if (mesh.computeBoundingSphere) mesh.computeBoundingSphere();
      mesh.matrixAutoUpdate = false;
      mesh.userData.zone = parseInt(key.split('|')[0], 10);
      group.add(mesh);
      inst += b.items.length;
    }
    // c5：GLB 关闭/失败回退时仍保留的程序化大石 —— 在全部布置完成后统一重建为全高保守圆柱（不影响既有布局/rng/避让判定）
    for (let i = 0; i < procRocks.length; i++) {
      const p = procRocks[i]; if (p.hidden || !p.solid) continue;
      try {
        E.set(p.item[7], p.item[6], p.item[8], 'YXZ'); Q.setFromEuler(E);
        M.compose(V.set(p.item[0], p.item[1], p.item[2]), Q, SC.set(p.item[3], p.item[4], p.item[5]));
        const rg = F.geo.rock[p.v]; if (!rg.boundingBox) rg.computeBoundingBox();
        const rbb = rg.boundingBox;
        V.set((rbb.min.x + rbb.max.x) * 0.5, 0, (rbb.min.z + rbb.max.z) * 0.5).applyMatrix4(M);
        const con = conservativeCylinder(worldFlatOf(coralFlatOf(rg), M), V.x, V.z, 1.02);
        if (con) {
          const so = p.solid; so.x = con.x; so.z = con.z; so.r = con.r; so.top = con.top; so.y0 = con.y0; so.layers = con.layers; so.conservative = true;
          so.ox = +p.x.toFixed(2); so.oz = +p.z.toFixed(2);
          so.visG = F.geo.rock[p.v]; so.visM = M.clone(); so.visMat = F.mat.rock;
        }
      } catch (e) { /* keep old placeholder */ }
    }
    scene.add(group);
    if (env) { env.zones = zones; }

    // ============================================================ glb 异步加载 + 到货后实例化（不阻塞开局）
    const glbZoneGroups = {};
    const GLB_ZONE_NAMES = ['glbWreckRocks', 'glbKelpRocks', 'glbCoralGarden', 'glbCanyonRocks', 'glbCoreReef'];
    for (const zk of [0, 1, 2, 3, 4]) {
      const g = new THREE.Group();
      g.name = GLB_ZONE_NAMES[zk];
      g.userData.zone = zk;                    // 与 InstancedMesh 一样按分区裁剪（update 里 group.children 循环）
      glbZoneGroups[zk] = g;
    }
    let glbAttached = false;
    function attachGlbZone() {
      if (glbAttached) return; glbAttached = true;
      for (const zk of [0, 1, 2, 3, 4]) group.add(glbZoneGroups[zk]);
    }
    function tuneGlbMaterials(src) {            // 共享材质只改一次（clone 共享引用）：贴图各向异性 + 环境反射强度同鱼 glb
      src.traverse(o => {
        if (!o.isMesh) return;
        const ms = Array.isArray(o.material) ? o.material : [o.material];
        for (let i = 0; i < ms.length; i++) {
          const m = ms[i]; if (!m) continue;
          if (m.envMapIntensity !== undefined) m.envMapIntensity = 0.8;
          if (m.map) m.map.anisotropy = 4;
        }
      });
    }
    // 活石视觉轮廓剖面（r3 碰撞修复）：按网格顶点逐高度带量包围盒中心的水平半径 → 2~4 段圆柱（每段 r = 该高度带视觉半径，含 ±1 细带余量）。
    // 高柱（g/d，aspect≥1.35）4 层，中等 3 层，扁平（e/a 等）2 层；层 y 范围 = 视觉模型底~顶（不缩水）。
    function rockProfile(flat) {
      const n = flat.length / 3 | 0;
      let x0 = 1e9, x1 = -1e9, y0 = 1e9, y1 = -1e9, z0 = 1e9, z1 = -1e9;
      for (let i = 0; i < n; i++) {
        const x = flat[i * 3], y = flat[i * 3 + 1], z = flat[i * 3 + 2];
        if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; if (z < z0) z0 = z; if (z > z1) z1 = z;
      }
      const cx = (x0 + x1) / 2, cz = (z0 + z1) / 2, span = Math.max(1e-4, y1 - y0), NB = ROCK_PROFILE_NB;
      const band = new Float32Array(NB);
      for (let i = 0; i < n; i++) {
        let b = Math.floor((flat[i * 3 + 1] - y0) / span * NB); if (b < 0) b = 0; else if (b >= NB) b = NB - 1;
        const r = Math.hypot(flat[i * 3] - cx, flat[i * 3 + 2] - cz);
        if (r > band[b]) band[b] = r;
      }
      for (let b = 0; b < NB; b++) if (!band[b]) band[b] = Math.max(b ? band[b - 1] : 0, b + 1 < NB ? band[b + 1] : 0);
      const asp = span / Math.max(1e-4, Math.max(x1 - x0, z1 - z0));
      const L = asp >= 1.35 ? 4 : asp >= 0.6 ? 3 : 2;
      const layers = [];
      for (let l = 0; l < L; l++) {
        const b0 = Math.floor(l * NB / L), b1 = Math.ceil((l + 1) * NB / L);   // 上下各多带 1 条细带：覆盖跨带三角面
        let r = 0;
        for (let b = Math.max(0, b0 - 2); b < Math.min(NB, b1 + 2); b++) if (band[b] > r) r = band[b];
        layers.push({ y0: y0 + span * l / L, y1: y0 + span * (l + 1) / L, r: r });
      }
      return { cx: cx, cz: cz, y0: y0, y1: y1, x0: x0, x1: x1, z0: z0, z1: z1, layers: layers, maxR: Math.max.apply(null, layers.map(q => q.r)) };
    }
    function flatFromSrc(src) {
      src.updateMatrixWorld(true);
      const flat = [], v = new THREE.Vector3();
      src.traverse(o => {
        if (!o.isMesh || !o.geometry || !o.geometry.attributes || !o.geometry.attributes.position) return;
        const pa = o.geometry.attributes.position;
        for (let i = 0; i < pa.count; i++) { v.fromBufferAttribute(pa, i).applyMatrix4(o.matrixWorld); flat.push(v.x, v.y, v.z); }
      });
      return new Float32Array(flat);
    }
    function flatLocalOf(root) {       // 顶点 → root 本地空间（去掉 root.matrixWorld；供 glb 珊瑚底部环）
      root.updateMatrixWorld(true);
      const inv = new THREE.Matrix4().copy(root.matrixWorld).invert(), m = new THREE.Matrix4(), v = new THREE.Vector3(), flat = [];
      root.traverse(o => {
        if (!o.isMesh || !o.geometry || !o.geometry.attributes || !o.geometry.attributes.position) return;
        const pa = o.geometry.attributes.position;
        m.multiplyMatrices(inv, o.matrixWorld);
        for (let i = 0; i < pa.count; i++) { v.fromBufferAttribute(pa, i).applyMatrix4(m); flat.push(v.x, v.y, v.z); }
      });
      return new Float32Array(flat);
    }
    function addGlbInstances(kind, gltf) {
      const src = gltf.scene || (gltf.scenes && gltf.scenes[0]);
      if (!src) throw new Error(kind + '.glb: no scene');
      src.updateMatrixWorld(true);
      tuneGlbMaterials(src);
      const box = new THREE.Box3().setFromObject(src), size = box.getSize(new THREE.Vector3());
      // glb 珊瑚（staghorn/brain/seafan/table）与 v6.1 硬质珊瑚（staghorn/brain/table）：都量视觉轮廓剖面 → 多层圆柱碰撞
      const hardCoral = HARD_CORAL_KINDS[kind] === 1;
      let rprof = null;
      if (kind === 'rock_a' || kind === 'rock_b' || hardCoral) { try { rprof = rockProfile(flatFromSrc(src)); } catch (e) { rprof = null; } }
      // v7.4 严格贴地：src 根空间（= wrap 本地空间）的底部环 → 每实例 9 点 maxGap 下压（含 tilt/scale）；rock_a/rock_b 不在本审计范围
      const glbIsCoral = !(kind === 'rock_a' || kind === 'rock_b');
      let glbSeatRing = null;
      if (glbIsCoral) { try { glbSeatRing = ringOfFlat(flatLocalOf(src)); } catch (e) { glbSeatRing = null; } }
      const items = glbPlan.filter(p => p.kind === kind);
      for (let i = 0; i < items.length; i++) {
        const p = items[i];
        // gltf_loader.js 没有 Object3D 的 clone 助手 → root.clone(true)：深拷贝层级，geometry/material 共享
        const inst = src.clone(true);
        const wrap = new THREE.Group();
        wrap.name = 'envglb_' + kind + '_' + p.zone + '_' + i;
        // 贴地：按包围盒底部对齐沙面（y=seabedY - box.min.y*sc），再略压入沙面（抵消 ±0.07rad 倾斜抬起的边缘）
        const sink = (p.isRock ? 0.06 : 0.035) * p.sc;
        let wy = p.y - box.min.y * p.sc - sink;
        if (glbSeatRing && !p.isRock) wy = seatY(glbSeatRing, p.x, wy, p.z, p.sc, p.sc, p.sc, p.rotY, p.tiltX, p.tiltZ, 'XYZ');   // wrap.rotation 默认 XYZ 序
        wrap.position.set(p.x, wy, p.z);
        wrap.rotation.set(p.tiltX, p.rotY, p.tiltZ);
        wrap.scale.setScalar(p.sc);
        wrap.userData.envGlb = kind; wrap.userData.zone = p.zone;
        wrap.add(inst);
        glbZoneGroups[p.zone].add(wrap);
        glbShadowRoots.push(wrap);
        if (p.isRock) {                        // glb 珊瑚礁石碰撞：规划期已占位（p.solidRef），这里按世界顶点全高保守圆柱原地更新
          wrap.updateMatrixWorld(true);
          let con = null;
          try {
            // 局部包围盒中心经 wrap 矩阵 → 视觉剖面中心（与旧视觉剖面/探针 c0 同轴）
            V.set((box.min.x + box.max.x) * 0.5, 0, (box.min.z + box.max.z) * 0.5).applyMatrix4(wrap.matrixWorld);
            const rcx = V.x, rcz = V.z;
            con = conservativeCylinder(flatFromSrc(wrap), rcx, rcz, 1.02, 'origin');
          } catch (e) { con = null; }
          if (!con) {
            const rr = Math.ceil(Math.max(size.x, size.z) * 0.5 * p.sc * 1.03 * 100) / 100;
            const tt0 = Math.floor((wrap.position.y + box.min.y * p.sc) * 100) / 100;
            const tt1 = Math.ceil((wrap.position.y + box.max.y * p.sc) * 100) / 100;
            con = { x: +p.x.toFixed(2), z: +p.z.toFixed(2), r: rr, y0: tt0, top: tt1, layers: [{ x: +p.x.toFixed(2), z: +p.z.toFixed(2), y0: tt0, y1: tt1, r: rr }] };
          }
          const applyCon = (so) => { so.x = con.x; so.z = con.z; so.r = con.r; so.top = con.top; so.y0 = con.y0; so.layers = con.layers; so.placeholder = false; so.conservative = true; so.vis = wrap; so.ox = +p.x.toFixed(2); so.oz = +p.z.toFixed(2); };
          if (p.solidRef) applyCon(p.solidRef);
          else solids.push({ x: con.x, z: con.z, r: con.r, top: con.top, y0: con.y0, layers: con.layers, conservative: true, vis: wrap, ox: +p.x.toFixed(2), oz: +p.z.toFixed(2) });
        } else if (hardCoral) {                // v6.1：glb 硬质珊瑚（规划期已占位 p.solidRef）按世界顶点全高保守圆柱原地更新（×1.03）
          wrap.updateMatrixWorld(true);
          let con = null;
          try { con = conservativeCylinder(flatFromSrc(wrap), p.x, p.z, 1.02, 'bbox'); } catch (e) { con = null; }
          if (!con) {
            const rr = Math.ceil(Math.max(size.x, size.z) * 0.5 * p.sc * 1.03 * 100) / 100;
            const tt0 = Math.floor((wrap.position.y + box.min.y * p.sc) * 100) / 100;
            const tt1 = Math.ceil((wrap.position.y + box.max.y * p.sc) * 100) / 100;
            con = { x: +p.x.toFixed(2), z: +p.z.toFixed(2), r: rr, y0: tt0, top: tt1, layers: [{ x: +p.x.toFixed(2), z: +p.z.toFixed(2), y0: tt0, y1: tt1, r: rr }] };
          }
          if (p.solidRef) { const so = p.solidRef; so.x = con.x; so.z = con.z; so.r = con.r; so.top = con.top; so.y0 = con.y0; so.layers = con.layers; so.placeholder = false; so.conservative = true; so.vis = wrap; so.ox = +p.x.toFixed(2); so.oz = +p.z.toFixed(2); }
          else solids.push({ x: con.x, z: con.z, r: con.r, top: con.top, y0: con.y0, layers: con.layers, hardCoral: kind, conservative: true, vis: wrap, ox: +p.x.toFixed(2), oz: +p.z.toFixed(2) });
        }
        ENVGLB.instances++;
      }
      attachGlbZone();
      applyGlbShadows();
    }
    function addRockInstances(kind, gltf) {     // 高模活石（r3）：每 (kind, 分区) 一个 InstancedMesh（7 种 × 分区 → ~12 draw call，替代逐块 clone）
      const src = gltf.scene || (gltf.scenes && gltf.scenes[0]);
      if (!src) throw new Error(kind + '.glb: no scene');
      src.updateMatrixWorld(true);
      tuneGlbMaterials(src);
      let mesh0 = null;
      src.traverse(o => { if (o.isMesh && !mesh0) mesh0 = o; });
      if (!mesh0) throw new Error(kind + '.glb: no mesh');
      const geo = mesh0.geometry.clone();
      geo.applyMatrix4(mesh0.matrixWorld);       // 烘进 glTF 轴向转换（Z-up→Y-up）：单位空间里 y=高、底面 y≈0、xz 居中
      geo.computeBoundingBox();
      const gmin = geo.boundingBox.min, gmax = geo.boundingBox.max;
      // 视觉轮廓剖面（单位空间）：每层圆柱半径取该高度带顶点最大水平半径 → 碰撞不缩水（旧 0.80×bbox 半宽会让人/鱼进石头）
      let prof = null;
      try {
        const pa = geo.attributes.position, flat = new Float32Array(pa.count * 3);
        for (let i = 0; i < pa.count; i++) { flat[i * 3] = pa.getX(i); flat[i * 3 + 1] = pa.getY(i); flat[i * 3 + 2] = pa.getZ(i); }
        prof = rockProfile(flat);
      } catch (e) { prof = null; }
      const corners = [];
      for (let k = 0; k < 8; k++) corners.push(new THREE.Vector3(k & 1 ? gmax.x : gmin.x, k & 2 ? gmax.y : gmin.y, k & 4 ? gmax.z : gmin.z));
      const mat = mesh0.material;
      // v12：海蚀礁柱 reef_rock_g 在青蓝天光/环境反射下棕褐贴图整体发青绿（开局中央石柱上部 40~50px 亮青绿块）→ 材质偏暖压深 + 降环境反射
      if (kind === 'reef_rock_g' && mat && mat.color) { mat.color.setRGB(1.0, 0.68, 0.60); mat.envMapIntensity = 0.30; }
      const items = glbRockPlan.filter(p => p.kind === kind);
      const byZone = {};
      for (let i = 0; i < items.length; i++) { const p = items[i]; (byZone[p.zone] = byZone[p.zone] || []).push(p); }
      for (const zk in byZone) {
        const list = byZone[zk];
        const im = new THREE.InstancedMesh(geo, mat, list.length);
        im.name = 'envRockInst_' + kind + '_z' + zk;
        im.userData.envGlb = kind; im.userData.zone = +zk; im.userData.sc = list[0].sc;
        im.frustumCulled = true;
        for (let i = 0; i < list.length; i++) {
          const p = list[i], syv = p.sy || 1;
          const sink = 0.06 * p.sc;              // 压入沙面 6%·sc（> ±0.03rad 倾斜/拉伸最多抬起 ~0.02·sc → 贴地余量恒 ≤0）
          E.set(p.tiltX, p.rotY, p.tiltZ, 'YXZ'); Q.setFromEuler(E);
          M.compose(V.set(p.x, p.y - gmin.y * p.sc * syv - sink, p.z), Q, SC.set(p.sc, p.sc * syv, p.sc));
          im.setMatrixAt(i, M);
          // 实测世界包围盒（含倾斜/竖向拉伸）→ 贴地余量 / 顶高 / 碰撞半径
          let y0 = 1e9, y1 = -1e9, x0 = 1e9, x1 = -1e9, z0 = 1e9, z1 = -1e9;
          for (let k = 0; k < 8; k++) {
            V.copy(corners[k]).applyMatrix4(M);
            if (V.y < y0) y0 = V.y; if (V.y > y1) y1 = V.y;
            if (V.x < x0) x0 = V.x; if (V.x > x1) x1 = V.x;
            if (V.z < z0) z0 = V.z; if (V.z > z1) z1 = V.z;
          }
          p.gap = +(y0 - p.y).toFixed(3); p.top = +y1.toFixed(2); p.h = +(y1 - y0).toFixed(2);
          p.wd = +(x1 - x0).toFixed(2); p.dd = +(z1 - z0).toFixed(2);
          // c5：全高保守圆柱（世界顶点最大水平半径×1.03，底~顶全覆盖；不再按高度分带收缩半径）
          const con0 = (() => {
            try {
              V.set((gmin.x + gmax.x) * 0.5, 0, (gmin.z + gmax.z) * 0.5).applyMatrix4(M);
              const rcx = V.x, rcz = V.z;
              return conservativeCylinder(worldFlatOf(coralFlatOf(geo), M), rcx, rcz, 1.02);
            } catch (e) { return null; }
          })();
          // 顶/底含 bbox 角点（倾斜时略高于顶点极值）：与旧分层/探针 rk.y1（世界 bbox 顶）同口径，俯冲落顶不低于石顶
          const con = con0;
          if (con) {
            const yy0b = Math.floor(y0 * 100) / 100, yy1b = Math.ceil(y1 * 100) / 100;
            if (yy0b < con.y0) { const b0 = con.y0; con.y0 = yy0b; for (let q = 0; q < con.layers.length; q++) if (con.layers[q].y0 <= b0 + 1e-6) con.layers[q].y0 = yy0b; }   // fixqa：同带子圆一起外扩
            if (yy1b > con.top) { const t0 = con.top; con.top = yy1b; for (let q = 0; q < con.layers.length; q++) if (con.layers[q].y1 >= t0 - 1e-6) con.layers[q].y1 = yy1b; }   // stk1：多层 → 只有最顶层向上扩
          }
          let layers = con ? con.layers : null, maxR = con ? con.r : 0, botY = con ? con.y0 : y0, topY = con ? con.top : y1;
          p.layers = layers;
          p.r = +(maxR || Math.max(p.wd, p.dd) * 0.5 * 0.95).toFixed(2);
          if (con) { p.top = con.top; }
          const top = con ? con.top : +topY.toFixed(2), bot = con ? con.y0 : +botY.toFixed(2);
          const sx0 = con ? con.x : +p.x.toFixed(2), sz0 = con ? con.z : +p.z.toFixed(2);
          const rr0 = con ? con.r : p.r;
          const setSolid = (so) => {
            so.x = sx0; so.z = sz0; so.r = rr0; so.top = top; so.y0 = bot; so.layers = layers; so.placeholder = false; so.conservative = !!con;
            so.ox = +p.x.toFixed(2); so.oz = +p.z.toFixed(2);
            so.visG = geo; so.visM = M.clone(); so.visMat = mat;
          };
          if (p.envSolid >= 0 && env && env.solids && env.solids[p.envSolid]) {
            const es = env.solids[p.envSolid];     // 核心槽位 / 掩体柱：原地更新（数量不变，位置=活石位置）
            setSolid(es); es.live = kind;
          } else if (p.solidRef) {
            setSolid(p.solidRef);                  // 规划期占位的碰撞圆柱 → 实测多层值
          }
          flora.rock.push({ x: p.x, z: p.z, r: p.r });                  // 隐蔽地形判定：活石周边算礁石
          ENVGLB.instances++;
        }
        im.instanceMatrix.needsUpdate = true;
        if (im.computeBoundingSphere) im.computeBoundingSphere();
        im.matrixAutoUpdate = false;
        glbZoneGroups[+zk].add(im);
        glbShadowRoots.push(im);
      }
      attachGlbZone();
      applyGlbShadows();
    }
    function wreckGlbFallback() {               // wreck.glb 失败 → 回退旧程序化沉船（碰撞已按 wreckSolids 建好，同一套）
      if (!wreckPending || wreckPending.fallbackDone) return;
      wreckPending.fallbackDone = true;
      try { const w = wreckPending.buildProcWreck(); if (w) ENVGLB.wreckFallback = true; } catch (e) { ENVGLB.err = String(e && e.message || e); }
    }
    // fixqa A-02/A-03：沉船碰撞从「3m 全高体素圆柱（每格 r=2.2、无 y0/y1 —— 整船变空气墙、鱼停在 2–4m 悬空柱顶）」改为真实网格的 3D 体素轮廓：
    //   xz 1.0m 柱格 × 0.6m 高度带：对每个三角形求它与柱格的交集（2D SAT 判交 + 矩形裁剪，y 随边插值），
    //   只把真正穿过的 (柱格, 高度带) 记为占据；每带半径 r = 交集多边形顶点到柱心的最大水平距离 + 0.03（贴船壳的保守下界，≤ 半对角线 0.74）；
    //   同柱相邻且半径相近的高度带合并成一层 → 每柱 1 个 solid（layers 数组，x/z 同柱心），约 400 柱 / 900 层。
    //   → 船壳侧面/甲板/船尾楼/桅杆/帆桁按真实高度挡（鱼能贴壳、能进无几何的舱内、能停在可见甲板/桅顶），不再有空气墙/悬空柱顶。
    function addWreckVoxelSolids(wrap) {
      const CELL = 1.0, YB = 0.6, PAD = 0.03, EQ = 0.04;
      const cols = new Map();     // "ix,iz" → { ix, iz, bands: Map(iy → maxR) }
      const A = new THREE.Vector3();
      function triSq(ax, az, bx, bz, cx, cz, x0, z0, x1, z1) {
        const axs = [[0, 1], [1, 0], [az - bz, bx - ax], [bz - cz, cx - bx], [cz - az, ax - cx]];
        for (let k = 0; k < 5; k++) {
          const nx = axs[k][0], nz = axs[k][1]; if (nx === 0 && nz === 0) continue;
          const t0 = ax * nx + az * nz, t1 = bx * nx + bz * nz, t2 = cx * nx + cz * nz;
          const s0 = x0 * nx + z0 * nz, s1 = x1 * nx + z0 * nz, s2 = x1 * nx + z1 * nz, s3 = x0 * nx + z1 * nz;
          if (Math.max(t0, t1, t2) < Math.min(s0, s1, s2, s3) - 1e-9 || Math.max(s0, s1, s2, s3) < Math.min(t0, t1, t2) - 1e-9) return false;
        }
        return true;
      }
      function clipPoly(tri, x0, z0, x1, z1) {   // 三角形 ∩ 方格（Sutherland–Hodgman，xz；y 线性插值）
        let poly = tri;
        const planes = [[0, x0, 1], [0, x1, -1], [2, z0, 1], [2, z1, -1]];
        for (let q = 0; q < 4 && poly.length; q++) {
          const ax = planes[q][0], val = planes[q][1], sg = planes[q][2], out = [];
          for (let i = 0; i < poly.length; i++) {
            const a = poly[i], b = poly[(i + 1) % poly.length];
            const fa = (a[ax] - val) * sg, fb = (b[ax] - val) * sg;
            if (fa >= 0) out.push(a);
            if ((fa >= 0) !== (fb >= 0)) { const t = fa / (fa - fb); out.push([a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t]); }
          }
          poly = out;
        }
        return poly.length ? poly : null;
      }
      wrap.updateMatrixWorld(true);
      wrap.traverse(mm => {
        if (!mm.isMesh || !mm.geometry || !mm.geometry.attributes || !mm.geometry.attributes.position) return;
        const g = mm.geometry, pa = g.attributes.position, idx = g.index, nt = (idx ? idx.count : pa.count) / 3 | 0;
        for (let t = 0; t < nt; t++) {
          const tri = [];
          for (let k = 0; k < 3; k++) { const ii = idx ? idx.getX(t * 3 + k) : t * 3 + k; A.fromBufferAttribute(pa, ii).applyMatrix4(mm.matrixWorld); tri.push([A.x, A.y, A.z]); }
          const ix0 = Math.floor(Math.min(tri[0][0], tri[1][0], tri[2][0]) / CELL), ix1 = Math.floor(Math.max(tri[0][0], tri[1][0], tri[2][0]) / CELL);
          const iz0 = Math.floor(Math.min(tri[0][2], tri[1][2], tri[2][2]) / CELL), iz1 = Math.floor(Math.max(tri[0][2], tri[1][2], tri[2][2]) / CELL);
          for (let ix = ix0; ix <= ix1; ix++) for (let iz = iz0; iz <= iz1; iz++) {
            const x0 = ix * CELL, x1 = x0 + CELL, z0 = iz * CELL, z1 = z0 + CELL;
            if (!triSq(tri[0][0], tri[0][2], tri[1][0], tri[1][2], tri[2][0], tri[2][2], x0, z0, x1, z1)) continue;
            const poly = clipPoly(tri, x0, z0, x1, z1); if (!poly) continue;
            const cx = x0 + CELL * 0.5, cz = z0 + CELL * 0.5;
            let rmax = 0, ymin = 1e9, ymax = -1e9;
            for (let i = 0; i < poly.length; i++) { const p = poly[i], d = Math.hypot(p[0] - cx, p[2] - cz); if (d > rmax) rmax = d; if (p[1] < ymin) ymin = p[1]; if (p[1] > ymax) ymax = p[1]; }
            const key = ix + ',' + iz; let cm = cols.get(key); if (!cm) { cm = { ix: ix, iz: iz, bands: new Map() }; cols.set(key, cm); }
            for (let iy = Math.floor(ymin / YB); iy <= Math.floor(ymax / YB); iy++) { const old = cm.bands.get(iy); if (old === undefined || rmax > old) cm.bands.set(iy, rmax); }
          }
        }
      });
      const add = [];
      cols.forEach(cm => {
        const cx = (cm.ix + 0.5) * CELL, cz = (cm.iz + 0.5) * CELL;
        const iys = Array.from(cm.bands.keys()).sort((a, b) => a - b);
        const runs = [];
        for (let i = 0; i < iys.length; i++) {
          const iy = iys[i], r = Math.min(0.75, cm.bands.get(iy) + PAD);
          const last = runs.length ? runs[runs.length - 1] : null;
          if (last && iy === last.iy1 + 1 && Math.abs(r - last.r) <= EQ) last.iy1 = iy;
          else runs.push({ iy0: iy, iy1: iy, r: r });
        }
        const layers = []; let rAll = 0, y0All = 1e9, y1All = -1e9;
        for (let i = 0; i < runs.length; i++) {
          const q = runs[i], lr = +q.r.toFixed(2), ly0 = +(q.iy0 * YB).toFixed(2), ly1 = +((q.iy1 + 1) * YB).toFixed(2);
          layers.push({ x: +cx.toFixed(2), z: +cz.toFixed(2), r: lr, y0: ly0, y1: ly1 });
          if (lr > rAll) rAll = lr; if (ly0 < y0All) y0All = ly0; if (ly1 > y1All) y1All = ly1;
        }
        add.push({ x: +cx.toFixed(2), z: +cz.toFixed(2), r: +rAll.toFixed(2), y0: +y0All.toFixed(2), top: +y1All.toFixed(2), layers: layers, c6: 'wreck', wreck: true, conservative: true });
      });
      if (!add.length) return 0;
      for (let i = 0; i < add.length; i++) solids.push(add[i]);
      try { if (typeof window.__addSolids === 'function') window.__addSolids(add); } catch (e) {}
      ENVGLB.wreckSolids = add.length;
      return add.length;
    }
    function addWreckGlb(gltf) {
      const src = gltf.scene || (gltf.scenes && gltf.scenes[0]);
      if (!src) throw new Error('wreck.glb: no scene');
      src.name = 'wreckGlbModel';
      tuneGlbMaterials(src);
      const wrap = new THREE.Group();
      wrap.name = 'wreckGlb'; wrap.userData.zone = 0;            // 与分区同一套距离裁剪
      wrap.position.set(wreckPending.wx, wreckPending.wy, wreckPending.wz);   // 旧：wy = seabedY - 1.25
      wrap.rotation.set(0, WRECK_ROT_Y, WRECK_ROT_Z);           // 旧：rotY=-0.62, rotZ=0.1
      wrap.add(src);
      glbShadowRoots.push(wrap);
      applyGlbShadows();
      group.add(wrap);
      try { addWreckVoxelSolids(wrap); } catch (e) { ENVGLB.wreckSolidErr = String(e && e.message || e); }   // c6：真实网格体素碰撞
      ENVGLB.wreckOk = true; ENVGLB.wreckMs = ENVGLB.ms.wreck;
    }
    function loadEnvGlb(kind, t0, onOk, onDone) {
      ENVGLB.state[kind] = 'loading';
      const fail = () => {
        ENVGLB.ms[kind] = Math.round(envNow() - t0);
        ENVGLB.failed++; ENVGLB.state[kind] = 'fail';
        if (kind === 'wreck') wreckGlbFallback();
        envAllMark(); if (onDone) onDone();
      };
      const attempt = (dir, retried) => {
        try {
          new THREE.GLTFLoader().load(dir + kind + '.glb', (gltf) => {
            ENVGLB.ms[kind] = Math.round(envNow() - t0);
            try { onOk(gltf); ENVGLB.ready++; ENVGLB.state[kind] = 'ok'; ENVGLB.dir[kind] = dir; envAllMark(); if (onDone) onDone(); }
            catch (e) {
              ENVGLB.failed++; ENVGLB.state[kind] = 'fail'; ENVGLB.err = String(e && e.message || e);
              if (kind === 'wreck') wreckGlbFallback();
              envAllMark(); if (onDone) onDone();
            }
          }, undefined, () => {
            // env_m 精简版失败 → 回退全量 assets/env/<kind>.glb 再试一次；仍失败才判 fail
            if (dir === ENV_DIR_LITE) { ENVGLB.fallback++; attempt(ENV_DIR, true); return; }
            fail();
          });
        } catch (e) {
          if (dir === ENV_DIR_LITE) { ENVGLB.fallback++; attempt(ENV_DIR, true); return; }
          ENVGLB.err = String(e && e.message || e);
          fail();
        }
      };
      attempt(ENVGLB.lite ? ENV_DIR_LITE : ENV_DIR, false);
    }
    if (GLB_ON) {
      const t0 = envNow();
      const jobs = [];
      if (wreckPending) jobs.push(['wreck', addWreckGlb]);
      for (const kind of ENV_CORAL_KINDS) jobs.push([kind, (gltf) => addGlbInstances(kind, gltf)]);
      for (const kind of ENV_ROCK_KINDS) jobs.push([kind, (gltf) => addRockInstances(kind, gltf)]);
      // v6.1 启动优化：环境 glb 等优先鱼（前 10）到货后再开始（最多等 9s）——避免 8MB 环境抢 4G 带宽拖慢优先鱼；
      // 有界并发 4（wreck 排第一，随后 3 个），load 完成/失败立即补位
      let envStarted = false;
      const startEnv = () => {
        if (envStarted) return;
        envStarted = true;
        let next = 0, active = 0;
        const pump = () => {
          while (active < 4 && next < jobs.length) {
            const j = jobs[next++]; active++;
            loadEnvGlb(j[0], t0, j[1], () => { active--; pump(); });
          }
        };
        pump();
      };
      const envWaitT0 = envNow();
      const envWait = () => {
        if (envStarted) return;
        const st = window.__glbState || {};
        const pendingFish = Object.keys(st).some((k) => st[k] === 'queued' || st[k] === 'loading');
        const r = window.__glbReady | 0, f = window.__glbFailed | 0, tot = window.__glbTotal || 34;
        if (!pendingFish || r >= 10 || (r + f) >= tot || (envNow() - envWaitT0) > 30000) { startEnv(); return; }
        setTimeout(envWait, 120);
      };
      envWait();
    }

    return {
      group: group, solids: solids, zones: zones, flora: flora, instances: inst, meshes: buckets.size, glbPlan: glbPlan.length,
      rockPlan: glbRockPlan, hiddenProcRocks: hiddenProcRocks, rockGroups: ENVGLB.glbRockByGroup,
      envGlb: () => DSF.envGlb.info(),
      update: function (t, dt, camera) {
        if (F.setTime) F.setTime(t);
        for (let i = 0; i < updaters.length; i++) if (updaters[i]) updaters[i](t);
        if (glbShadowRoots.length && ENVGLB.tier !== qualityTier()) applyGlbShadows();   // 画质档切换 → glb 阴影同步
        if (camera) {
          const cx = camera.position.x, cz = camera.position.z;
          for (let i = 0; i < group.children.length; i++) {
            const m = group.children[i], z = zones[m.userData.zone];
            if (!z) continue;
            const dx = cx - z.x, dz = cz - z.z;
            m.visible = (dx * dx + dz * dz) < (z.r + 40) * (z.r + 40);
          }
        }
      },
    };
  };
})();
