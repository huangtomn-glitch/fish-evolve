/* zones.js — 4 倍海域分区装饰（沉船沙地 / 海藻森林 / 珊瑚花园 / 深海岩廊 / 核心珊瑚礁）
   依赖：DSF.Flora（flora.js：岩石/海带/珊瑚写实库）、DSF.buildWreck（wreck.js：程序化沉船，回退用）、
        DSF.wreckSolids（wreck.js：沉船碰撞圆柱，纯数值）、THREE.GLTFLoader（gltf_loader.js，可选）
   暴露：DSF.buildZones(scene, env, {halfW, halfD, mobile}) -> {group, solids, update, zones, envGlb}
        DSF.envGlb.info() / window.__envGlb —— Blender 环境 glb 加载进度与结果
   Blender glb（桌面 assets/env/*.glb；手机 assets/env_m/*.glb 精简版）：沉船 wreck.glb（16.7k 三角）+ 珊瑚/礁石 6 种（staghorn/brain/seafan/table/rock_a/rock_b）。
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
  const ENV_KINDS = ['wreck', 'staghorn', 'brain', 'seafan', 'table', 'rock_a', 'rock_b'];
  const ENV_CORAL_KINDS = ['staghorn', 'brain', 'seafan', 'table', 'rock_a', 'rock_b'];
  const WRECK_ROT_Y = -0.62, WRECK_ROT_Z = 0.1;     // 与旧代码一致：group.rotation.y=-0.62, rotation.z=0.1
  const ENVGLB = {
    started: false, enabled: false, state: {}, ready: 0, failed: 0, total: ENV_KINDS.length,
    instances: 0, plan: 0, planItems: [], ms: {}, wreckOk: false, wreckMs: -1, tier: '', shadows: { cast: false, receive: false }, err: '', wreckFallback: false,
    base: '', lite: false, fallback: 0, dir: {},
  };
  window.__envGlb = ENVGLB;
  function envNow() { return (typeof performance !== 'undefined' && performance.now) ? performance.now() : Date.now(); }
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
      instances: ENVGLB.instances, plan: ENVGLB.plan, ms: Object.assign({}, ENVGLB.ms), wreckOk: ENVGLB.wreckOk, wreckMs: ENVGLB.wreckMs,
      wreckFallback: ENVGLB.wreckFallback, tier: ENVGLB.tier, shadows: Object.assign({}, ENVGLB.shadows), err: ENVGLB.err,
      base: ENVGLB.base, lite: ENVGLB.lite, fallback: ENVGLB.fallback, dir: Object.assign({}, ENVGLB.dir),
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
    ENVGLB.state = {}; ENVGLB.planItems = []; ENVGLB.dir = {}; ENVGLB.fallback = 0;
    ENVGLB.base = GLB_ON ? (envDir() === ENV_DIR_LITE ? 'env_m' : 'env') : ''; ENVGLB.lite = ENVGLB.base === 'env_m';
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
    const sb = (x, z) => env.seabedY(x, z);
    const CELL = 96;
    const buckets = new Map();
    let curZone = 0;   // 当前正在布置的分区编号（进 bucket key + userData，用于按区裁剪）
    const M = new THREE.Matrix4(), Q = new THREE.Quaternion(), E = new THREE.Euler(), V = new THREE.Vector3(), SC = new THREE.Vector3();

    // 按 (品种, 区块) 收集实例：每个区块一个 InstancedMesh，可被视锥剔除（大图不卡）
    function push(key, geo, mat, x, y, z, sx, sy, sz, rotY, tiltX, tiltZ, tint) {
      const k = curZone + '|' + key + '|' + Math.floor((x + HW) / CELL) + ',' + Math.floor((z + HD) / CELL);
      let b = buckets.get(k);
      if (!b) { b = { geo, mat, items: [] }; buckets.set(k, b); }
      b.items.push([x, y, z, sx, sy, sz, rotY, tiltX, tiltZ, tint || 0xffffff]);
    }
    function addRock(x, z, sc, o) {
      o = o || {};
      const v = Math.floor(rng() * F.geo.rock.length) % F.geo.rock.length;
      const sy = o.sy || rr(0.62, 1.08), y = sb(x, z) + sc * sy * (o.sink !== undefined ? o.sink : 0.28);
      const tint = [0xffffff, 0xe6e2d2, 0xd2dcd8, 0xcfd6c2, 0xe2d2c2][Math.floor(rng() * 5)];
      const sx = sc * rr(0.85, 1.15), sz = sc * rr(0.85, 1.15);
      push('rock' + v, F.geo.rock[v], F.mat.rock, x, y, z, sx, sc * sy, sz, rng() * 6.28, rr(-0.12, 0.12), rr(-0.12, 0.12), tint);
      flora.rock.push({ x: x, z: z, r: Math.max(sx, sz) });
      if (sc >= 1.6 && !o.noSolid) solids.push({ x: x, z: z, r: Math.max(sx, sz) * (sc < 2.4 ? 0.80 : 0.96), top: y + sc * sy * 0.98 });   // 大石 0.96×实际水平缩放（贴面不穿）；小石 0.8× 留出石缝可过
      return y;
    }
    function addKelpCluster(cx, cz, n, hMin, hMax) {
      const gs = F.geo.kelp;
      flora.kelp.push({ x: cx, z: cz, r: 1.6 });
      for (let i = 0; i < n; i++) {
        const a = rng() * 6.28, d = rng() * 1.3;
        const x = cx + Math.cos(a) * d, z = cz + Math.sin(a) * d;
        const h = rr(hMin, hMax), w = h * 0.40;
        const v = Math.floor(rng() * gs.length) % gs.length;
        const tint = [0xffffff, 0xe2eccf, 0xd2e0b6, 0xcfd9a8][Math.floor(rng() * 4)];
        push('kelp' + v, gs[v], F.mat.kelp, x, sb(x, z) - 0.25, z, w, h, w, rng() * 6.28, rr(-0.16, 0.16), rr(-0.16, 0.16), tint);
      }
    }
    const CORAL_KINDS = ['branch', 'brain', 'table', 'fan', 'tube', 'anemone', 'soft'];
    function addCoral(x, z, sc, kind) {
      const k = kind || CORAL_KINDS[Math.floor(rng() * CORAL_KINDS.length)];
      const gs = F.geo.coral[k]; if (!gs || !gs.length) return;
      const v = Math.floor(rng() * gs.length) % gs.length;
      const mat = F.mat.coral[k];
      const tint = [0xffffff, 0xffd4e2, 0xffe0c2, 0xe6d2ff, 0xc8f4e0, 0xfff0a8, 0xffc6b4, 0xd0e4ff, 0xf0d0ff, 0xc2ffe6][Math.floor(rng() * 10)];   // v9：珊瑚多色调（粉/橙/紫/青绿/黄/红/蓝/品红/薄荷），原白模仍保留
      push('coral' + k + v, gs[v], mat, x, sb(x, z) - 0.05, z, sc, sc * rr(0.85, 1.25), sc, rng() * 6.28, rr(-0.22, 0.22), rr(-0.22, 0.22), tint);
      flora.coral.push({ x: x, z: z, r: sc });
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

    // ============================================================ 实例化
    let inst = 0;
    for (const [key, b] of buckets.entries()) {
      const mesh = new THREE.InstancedMesh(b.geo, b.mat, b.items.length);
      mesh.frustumCulled = true;
      const col = new THREE.Color();
      for (let i = 0; i < b.items.length; i++) {
        const it = b.items[i];
        E.set(it[7], it[6], it[8], 'YXZ');
        Q.setFromEuler(E);
        M.compose(V.set(it[0], it[1], it[2]), Q, SC.set(it[3], it[4], it[5]));
        mesh.setMatrixAt(i, M);
        col.setHex(it[9]); mesh.setColorAt(i, col);
      }
      mesh.instanceMatrix.needsUpdate = true;
      if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
      if (mesh.computeBoundingSphere) mesh.computeBoundingSphere();
      mesh.matrixAutoUpdate = false;
      mesh.userData.zone = parseInt(key.split('|')[0], 10);
      group.add(mesh);
      inst += b.items.length;
    }
    scene.add(group);
    if (env) { env.zones = zones; }

    // ============================================================ glb 异步加载 + 到货后实例化（不阻塞开局）
    const glbZoneGroups = {};
    for (const zk of [2, 4]) {
      const g = new THREE.Group();
      g.name = zk === 2 ? 'glbCoralGarden' : 'glbCoreReef';
      g.userData.zone = zk;                    // 与 InstancedMesh 一样按分区裁剪（update 里 group.children 循环）
      glbZoneGroups[zk] = g;
    }
    let glbAttached = false;
    function attachGlbZone() {
      if (glbAttached) return; glbAttached = true;
      group.add(glbZoneGroups[2]); group.add(glbZoneGroups[4]);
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
    function addGlbInstances(kind, gltf) {
      const src = gltf.scene || (gltf.scenes && gltf.scenes[0]);
      if (!src) throw new Error(kind + '.glb: no scene');
      src.updateMatrixWorld(true);
      tuneGlbMaterials(src);
      const box = new THREE.Box3().setFromObject(src), size = box.getSize(new THREE.Vector3());
      const items = glbPlan.filter(p => p.kind === kind);
      for (let i = 0; i < items.length; i++) {
        const p = items[i];
        // gltf_loader.js 没有 Object3D 的 clone 助手 → root.clone(true)：深拷贝层级，geometry/material 共享
        const inst = src.clone(true);
        const wrap = new THREE.Group();
        wrap.name = 'envglb_' + kind + '_' + p.zone + '_' + i;
        // 贴地：按包围盒底部对齐沙面（y=seabedY - box.min.y*sc），再略压入沙面（抵消 ±0.07rad 倾斜抬起的边缘）
        const sink = (p.isRock ? 0.06 : 0.035) * p.sc;
        wrap.position.set(p.x, p.y - box.min.y * p.sc - sink, p.z);
        wrap.rotation.set(p.tiltX, p.rotY, p.tiltZ);
        wrap.scale.setScalar(p.sc);
        wrap.userData.envGlb = kind; wrap.userData.zone = p.zone;
        wrap.add(inst);
        glbZoneGroups[p.zone].add(wrap);
        glbShadowRoots.push(wrap);
        if (p.isRock) {                        // 与 addRock 一致：大石加碰撞（按 glb 实际包围盒，略收 0.82 留缝）
          solids.push({ x: p.x, z: p.z, r: Math.max(size.x, size.z) * 0.5 * p.sc * 0.82, top: wrap.position.y + size.y * p.sc * 0.92 });
        }
        ENVGLB.instances++;
      }
      attachGlbZone();
      applyGlbShadows();
    }
    function wreckGlbFallback() {               // wreck.glb 失败 → 回退旧程序化沉船（碰撞已按 wreckSolids 建好，同一套）
      if (!wreckPending || wreckPending.fallbackDone) return;
      wreckPending.fallbackDone = true;
      try { const w = wreckPending.buildProcWreck(); if (w) ENVGLB.wreckFallback = true; } catch (e) { ENVGLB.err = String(e && e.message || e); }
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
      ENVGLB.wreckOk = true; ENVGLB.wreckMs = ENVGLB.ms.wreck;
    }
    function loadEnvGlb(kind, t0, onOk) {
      ENVGLB.state[kind] = 'loading';
      const fail = () => {
        ENVGLB.ms[kind] = Math.round(envNow() - t0);
        ENVGLB.failed++; ENVGLB.state[kind] = 'fail';
        if (kind === 'wreck') wreckGlbFallback();
      };
      const attempt = (dir, retried) => {
        try {
          new THREE.GLTFLoader().load(dir + kind + '.glb', (gltf) => {
            ENVGLB.ms[kind] = Math.round(envNow() - t0);
            try { onOk(gltf); ENVGLB.ready++; ENVGLB.state[kind] = 'ok'; ENVGLB.dir[kind] = dir; }
            catch (e) {
              ENVGLB.failed++; ENVGLB.state[kind] = 'fail'; ENVGLB.err = String(e && e.message || e);
              if (kind === 'wreck') wreckGlbFallback();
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
      if (wreckPending) loadEnvGlb('wreck', t0, addWreckGlb);
      for (const kind of ENV_CORAL_KINDS) loadEnvGlb(kind, t0, (gltf) => addGlbInstances(kind, gltf));
    }

    return {
      group: group, solids: solids, zones: zones, flora: flora, instances: inst, meshes: buckets.size, glbPlan: glbPlan.length,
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
