// 深海进化 · 大鱼吃小鱼（3D）：你从一条小丑鱼开始，吃掉比自己小的鱼长大、进化成更大的鱼；遇到大鱼会被咬掉血
window.DSF = window.DSF || {};
(function () {
  'use strict';
  const DSF = window.DSF, audio = DSF.audio;
  const $ = (id) => document.getElementById(id);
  const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
  const rand = (a, b) => a + Math.random() * (b - a);
  const TAU = Math.PI * 2;
  const SAVE_KEY = 'dsf.evolve.v1';

  // ---------- 进化形态（20 个预设形态，之后继续出“远古”形态；v4.5：4 大进化阶段 + 真实鱼名明示，不再用 ？？？） ----------
  const STAGE_SEQ = ['sardine', 'clown', 'butterfly', 'tang', 'wrasse', 'yellowtail', 'snapper', 'triggerfish', 'parrot', 'lionfish', 'grouper', 'mahi', 'barracuda', 'tuna', 'sunfish', 'manta', 'hammerhead', 'whaleshark', 'shark', 'orca'];
  // 4 大进化阶段：按 STAGE_SEQ 的真实鱼种分组（7 / 5 / 4 / 4 = 20 个预设形态），不改成长数值
  const EVO_PHASES = [
    { id: 1, name: '第一阶段 · 小型鱼', short: '小型鱼', from: 0, to: 6 },
    { id: 2, name: '第二阶段 · 中型鱼', short: '中型鱼', from: 7, to: 11 },
    { id: 3, name: '第三阶段 · 大型掠食者', short: '大型掠食者', from: 12, to: 15 },
    { id: 4, name: '第四阶段 · 顶级掠食者', short: '顶级掠食者', from: 16, to: 19 },
  ];
  function evoPhase(i) {
    for (let k = 0; k < EVO_PHASES.length; k++) { const p = EVO_PHASES[k]; if (i >= p.from && i <= p.to) return p; }
    return EVO_PHASES[EVO_PHASES.length - 1];
  }
  const STAGES = [];
  function makeStage(i) {
    const kind = STAGE_SEQ[i % STAGE_SEQ.length];
    const sp = fishSys.SPECIES[kind];
    const targetLen = Math.min(9.4, 1.6 * Math.pow(1.132, i)) + Math.max(0, i - 14) * 0.12;   // 远古形态继续缓慢变大（永不封顶）
    const cyc = Math.floor(i / STAGE_SEQ.length);
    const ph = cyc > 0 ? EVO_PHASES[EVO_PHASES.length - 1] : evoPhase(i);
    const zh = sp.zh || sp.name;
    return {
      kind, zh, name: (cyc > 0 ? '远古·' : '') + zh,
      form: (cyc > 0 ? '远古 · ' : '') + ph.name, phase: ph.id, phaseName: ph.name, phaseShort: ph.short,
      scale: targetLen / sp.len, len: targetLen, need: Math.round(4 + i * 1.25),
      hp: 100 + i * 20, speed: 7.2 + Math.min(2.4, i * 0.1) + Math.max(0, i - 24) * 0.012,   // 每个阶段都严格变快
    };
  }
  function stageLen(st) { return st.len || (st.scale * fishSys.SPECIES[st.kind].len); }
  function stageAt(i) { while (STAGES.length <= i) STAGES.push(makeStage(STAGES.length)); return STAGES[i]; }
  const PREY_POOL = ['sardine', 'shrimp', 'seahorse', 'clown', 'tang', 'yellowtail', 'butterfly', 'angel', 'wrasse', 'triggerfish', 'snapper', 'lionfish', 'parrot', 'sunfish', 'eel', 'grouper', 'tuna', 'barracuda', 'mahi', 'squid', 'crab', 'octopus', 'lantern'];
  const PRED_POOL = ['crab', 'angler', 'turtle', 'parrot', 'grouper', 'tuna', 'barracuda', 'lionfish', 'mahi', 'manta', 'stingray', 'hammerhead', 'sunfish', 'eel', 'squid', 'octopus', 'dolphin', 'shark', 'orca', 'whaleshark', 'swordfish'];
  // 名称以 fish.js SPECIES[kind].zh 为准（此处仅作无 SPECIES 时的兜底；v4.9 t1 物种审核已统一）
  const FISH_NAME = {
    crab: '青蟹', octopus: '真蛸', squid: '枪乌贼', seahorse: '海马', shrimp: '日本囊对虾', dolphin: '宽吻海豚',
    angler: '角鮟鱇', turtle: '绿海龟', tuna: '蓝鳍金枪鱼', manta: '双吻前口蝠鲼', shark: '大白鲨', golden: '金鳞鱼', puffer: '东方鲀', jelly: '海月水母',
    butterfly: '鞍斑蝴蝶鱼', angel: '半环刺盖鱼', parrot: '青点鹦嘴鱼', grouper: '龙胆石斑鱼', barracuda: '大魣',
    sardine: '沙丁鱼', snapper: '红笛鲷', wrasse: '新月锦鱼', lionfish: '翱翔蓑鲉', triggerfish: '花斑拟鳞鲀', mahi: '鲯鳅',
    sunfish: '翻车鲀', eel: '海鳗', whaleshark: '鲸鲨', orca: '虎鲸', hammerhead: '无沟双髻鲨', stingray: '蓝斑条尾魟',
    tang: '蓝唐王鱼', yellowtail: '黄尾笛鲷', clown: '小丑鱼',
    swordfish: '剑鱼', lantern: '灯笼鱼', humpback: '座头鲸', gardeneel: '花园鳗',
  };

  // ---------- 渲染 ----------
  const canvas = $('scene');
  const IS_MOBILE = /Android|iPhone|iPad|iPod|Mobile/i.test(navigator.userAgent) || window.innerWidth / Math.max(1, window.innerHeight) < 0.8;
  // iOS / iPadOS（含 iPad 的桌面 UA：MacIntel + 多点触控）：Safari 在 WebGL canvas 上方合成大面积 backdrop-filter 会整屏黑/残留模糊（进游戏看不见画面）
  // → 给 <html> 加 .no-bf，index.html 里的 html.no-bf 规则关闭全部 backdrop-filter（渐变+高光保留毛玻璃观感）
  const IS_IOS = /iPhone|iPad|iPod/i.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
  if (IS_IOS) document.documentElement.classList.add('no-bf');
  // 画质三档：?q=low|medium|high（默认 auto：桌面 high / 手机 medium）；__evo.setQuality('low'|'medium'|'high')
  const Q_PARAM = (location.search.match(/[?&]q=(low|medium|high)(?:&|$)/i) || [])[1];
  const QUALITY = { tier: '', source: '' };
  const Q_PRESET = {
    // v9 美丽度：sat=后期饱和度倍率 / ca=边缘色散 / caust=焦散强度 / fishK=鱼群比例 / bubK=气泡串比例（都按档降级）
    // w4 清澈透亮：sat 再抬一点、屏幕空间光柱后期略增（high 0.75→0.86、medium 0.30→0.38），低档仍关
    low:    { prK: 0.6, rays: 0,   dofK: 0.35, shaftsK: 0.35, partsK: 0.30, sat: 1.33, ca: 0.0, caust: 0.84, exp: 0.97, fishK: 0.25, bubK: 0.0,  water: { grid: 48, micro: 1, cloud: 1 } },
    medium: { prK: 0.8, rays: 0.10, dofK: 0.6,  shaftsK: 0.60, partsK: 0.60, sat: 1.54, ca: 0.5, caust: 0.98, exp: 0.99, fishK: 0.5,  bubK: 0.6,  water: { grid: 64, micro: 2, cloud: 2 } },
    high:   { prK: 1.0, rays: 0.20, dofK: 1.0,  shaftsK: 1.0,  partsK: 1.0,  sat: 1.66, ca: 1.0, caust: 1.20, exp: 1.00, fishK: 1.0,  bubK: 1.0,  water: { grid: 96, micro: 3, cloud: 3 } },
  };
  const Q_BASE_PR = Math.min(window.devicePixelRatio || 1, IS_MOBILE ? 1.35 : 2);
  let renderer;
  try {
    renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
  } catch (e) {
    if (window.__errShow) window.__errShow('这台设备/浏览器没法启动 WebGL2（3D 渲染需要它）：' + (e && e.message || e));
    throw e;
  }
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, IS_MOBILE ? 1.35 : 2));
  if ('outputColorSpace' in renderer) renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.34;

  // ---------- 后期处理：水下折射 / 色散 / 柔光 / 暗角 ----------
  const _sunV = new THREE.Vector3(); const _reefSun = new THREE.Vector3(0.30, 0.88, 0.36).normalize();
  const post = (function () {
    const isGL2 = renderer.capabilities && renderer.capabilities.isWebGL2;
    const HDR = isGL2 && renderer.extensions && renderer.extensions.has('EXT_color_buffer_float');
    const rt = new THREE.WebGLRenderTarget(4, 4, { depthBuffer: true, stencilBuffer: false, samples: isGL2 ? 2 : 0, type: HDR ? THREE.HalfFloatType : THREE.UnsignedByteType });
    rt.texture.minFilter = THREE.LinearFilter; rt.texture.magFilter = THREE.LinearFilter;
    const depthTex = new THREE.DepthTexture(4, 4); depthTex.type = THREE.UnsignedIntType;
    rt.depthTexture = depthTex;
    const mat = new THREE.ShaderMaterial({
      depthTest: false, depthWrite: false,
      uniforms: {
        tScene: { value: rt.texture }, tDepth: { value: depthTex }, uTexel: { value: new THREE.Vector2(1 / 1024, 1 / 768) }, uTime: { value: 0 }, uWobble: { value: 1 },
        uNear: { value: 0.1 }, uFar: { value: 520 }, uProjInv: { value: new THREE.Matrix4() }, uCamWorld: { value: new THREE.Matrix4() },
        uSunUv: { value: new THREE.Vector2(0.5, 0.85) }, uSunVis: { value: 0 }, uRays: { value: IS_MOBILE ? 0 : 1 }, uCaust: { value: IS_MOBILE ? 0.7 : 1 }, uExposure: { value: 1.0 },
        uSat: { value: 1.16 }, uCA: { value: 1.0 },   // v9：后期饱和度 / 边缘色散（按画质档写）
        uDof: { value: IS_MOBILE ? 0.55 : 1.0 }, uFogCol: { value: new THREE.Color(0.024, 0.150, 0.262) }, uFogFar: { value: new THREE.Color(0.86, 1.0, 1.50) }   // uFogCol：随深度变化的雾色；uFogFar：远景雾色偏移（w5 蓝紫分层 / 浅水转青绿）
      },
      vertexShader: 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }',
      fragmentShader: [
        'precision highp float;',
        'varying vec2 vUv;',
        'uniform sampler2D tScene, tDepth;',
        'uniform vec2 uSunUv, uTexel;',
        'uniform float uTime, uWobble, uNear, uFar, uSunVis, uRays, uCaust, uExposure, uDof, uSat, uCA;',
        'uniform mat4 uProjInv, uCamWorld;',
        'uniform vec3 uFogCol, uFogFar;',
        'float lum(vec3 c){ return dot(c, vec3(0.299, 0.587, 0.114)); }',
        'vec3 aces(vec3 x){ return clamp((x * (2.51 * x + 0.03)) / (x * (2.43 * x + 0.59) + 0.14), 0.0, 1.0); }',
        'float h21(vec2 p){ return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }',
        'float vnoise(vec2 p){ vec2 i = floor(p), f = fract(p); vec2 u = f * f * (3.0 - 2.0 * f);',
        '  return mix(mix(h21(i), h21(i + vec2(1.0, 0.0)), u.x), mix(h21(i + vec2(0.0, 1.0)), h21(i + vec2(1.0, 1.0)), u.x), u.y); }',
        'float caustic(vec2 uv, float t){',
        '  vec2 p = mod(uv * 6.28318, 6.28318) - 250.0;',
        '  vec2 i = p; float c = 1.0; const float inten = 0.005;',
        '  for (int n = 0; n < 4; n++) {',
        '    float tt = t * (1.0 - (3.5 / float(n + 1)));',
        '    i = p + vec2(cos(tt - i.x) + sin(tt + i.y), sin(tt - i.y) + cos(tt + i.x));',
        '    c += 1.0 / length(vec2(p.x / (sin(i.x + tt) / inten), p.y / (cos(i.y + tt) / inten)));',
        '  }',
        '  c /= 4.0; c = 1.17 - pow(c, 1.4);',
        '  return pow(abs(c), 7.5);',
        '}',
        'float linZ(float d){ return (2.0 * uNear * uFar) / ((uFar + uNear) - (d * 2.0 - 1.0) * (uFar - uNear)); }',
        'void main(){',
        '  vec2 uv = vUv;',
        '  float z0 = linZ(texture2D(tDepth, uv).x);',
        '  float edge = smoothstep(0.22, 0.95, distance(uv, vec2(0.5)));',
        '  vec2 wob = vec2(sin(uv.y * 21.0 + uTime * 1.15) + sin(uv.y * 8.0 - uTime * 0.7) + 0.6 * sin(uv.x * 13.0 + uTime * 0.5),',
        '                  cos(uv.x * 18.0 + uTime * 0.95) + 0.8 * sin(uv.x * 7.0 - uTime * 0.6)) * 0.00042;',
        '  vec2 uvr = uv + wob * uWobble * (0.5 + edge * 1.4) * smoothstep(0.0, 12.0, z0);',
        '  float dsc = texture2D(tDepth, uvr).x;',
        '  float dist = min(linZ(dsc), 150.0);',
        '  vec3 raw = texture2D(tScene, uvr).rgb;',
        '  // v9 边缘色散：只对画面外缘做个位采样（中/低画质 uCA 降为 0.5/0），不糊中心',
        '  if (uCA > 0.01) {',
        '    vec2 cab = (uv - 0.5) * (0.0032 * uCA * edge * edge);',
        '    raw.r = texture2D(tScene, uvr + cab).r;',
        '    raw.b = texture2D(tScene, uvr - cab).b;',
        '  }',
        '  float farK = smoothstep(20.0, 78.0, dist);',   // w5：远景蓝紫层提前一点起来（24..92 → 20..78）
        '  // 远景景深：圆形散景核（8 tap，只混远景；对焦区保持锐利；手机由 uDof 收小半径）',
        '  if (farK > 0.01) {',
        '    float rad = uDof * (1.5 + 3.6 * farK);',
        '    vec3 acc = raw; float wsum = 1.0;',
        '    for (int i = 0; i < 8; i++) {',
        '      float fi = float(i);',
        '      float ang = fi * 2.3999632 + 0.7;',
        '      float rr = sqrt((fi + 0.5) / 8.0);',
        '      vec2 off = vec2(cos(ang), sin(ang)) * rr * rad * uTexel;',
        '      vec3 sp = texture2D(tScene, uvr + off).rgb;',
        '      float w = 0.6 + 0.8 * lum(sp);',
        '      acc += sp * w; wsum += w;',
        '    }',
        '    raw = mix(raw, acc / wsum, farK * 0.72);',
        '  }',
        '  vec3 col = raw;',
        '  // w4：水体 inscatter 略提高（0.0042→0.0045）+ 红通道多衰减一点 → 远处更清透的青蓝空气透视；远山/远景仍留层次',
        '  vec3 trans = exp(-dist * vec3(0.020, 0.0106, 0.0080));',
        '  float inscatter = 1.0 - exp(-dist * 0.0034);',
        '  col = col * trans + uFogCol * inscatter;',
        '  if (uCaust > 0.0 && dsc < 0.99995) {',
        '    vec2 tx = vec2(1.5 / 1280.0, 1.5 / 720.0);',
        '    vec4 nd = vec4(uvr * 2.0 - 1.0, dsc * 2.0 - 1.0, 1.0);',
        '    vec4 vp = uProjInv * nd; vp /= vp.w;',
        '    vec3 wp = (uCamWorld * vec4(vp.xyz, 1.0)).xyz;',
        '    float ddx = texture2D(tDepth, uvr + vec2(tx.x, 0.0)).x;',
        '    float ddy = texture2D(tDepth, uvr + vec2(0.0, tx.y)).x;',
        '    vec4 nx = uProjInv * vec4((uvr + vec2(tx.x, 0.0)) * 2.0 - 1.0, ddx * 2.0 - 1.0, 1.0); nx /= nx.w;',
        '    vec3 wpx = (uCamWorld * vec4(nx.xyz, 1.0)).xyz;',
        '    vec4 ny = uProjInv * vec4((uvr + vec2(0.0, tx.y)) * 2.0 - 1.0, ddy * 2.0 - 1.0, 1.0); ny /= ny.w;',
        '    vec3 wpy = (uCamWorld * vec4(ny.xyz, 1.0)).xyz;',
        '    vec3 nrm = normalize(cross(wpx - wp, wpy - wp));',
        '    float upMask = smoothstep(0.35, 0.8, abs(nrm.y));',
        '    float dK = exp(wp.y * 0.045);',
        '    float cA = caustic(wp.xz * 0.31, uTime * 0.5);',
        '    float cB = caustic(wp.xz * 0.57 + vec2(7.3, 2.1), uTime * 0.4 + 1.7);',
        '    float cau = (cA * 0.95 + cB * 0.30) * upMask * dK;',
        '    col += vec3(1.0, 0.90, 0.62) * cau * (0.22 + 0.50 * lum(col)) * 1.08 * uCaust;   // w5：尺度 ×1.3（0.40/0.74→0.31/0.57）+ 亮度 +12% + 更金（另靠 uCaust 1.0→1.20 与更粗纹路）',
        '  }',
        '  if (uRays > 0.01 && uSunVis > 0.001) {',
        '    vec2 dir = (uSunUv - uv) * 0.62; vec2 suv = uv; vec3 acc = vec3(0.0); float wsum = 0.0;',
        '    for (int i = 0; i < 22; i++) {',
        '      suv += dir / 22.0;',
        '      vec3 sc = texture2D(tScene, clamp(suv, 0.001, 0.999)).rgb;',
        '      float sz = linZ(texture2D(tDepth, clamp(suv, 0.001, 0.999)).x);',
        '      float farMask = smoothstep(22.0, 60.0, sz);',
        '      float w = 1.0 - float(i) / 22.0;',
        '      acc += sc * farMask * w * (0.5 + 0.9 * lum(sc)); wsum += w;',
        '    }',
        '    acc /= wsum;',
        '    float fall = exp(-length(uv - uSunUv) * 2.2);',
        '    vec3 rayCol = mix(vec3(0.66, 0.95, 1.0), vec3(1.0, 0.93, 0.78), clamp(0.25 + 0.75 * fall, 0.0, 1.0));   // 光柱近太阳暖金、远处青蓝',
        '    col += acc * rayCol * uRays * uSunVis * (0.35 + 0.65 * fall) * 2.18;',
        '  }',
        '  // w5：水下太阳亮带 —— 顶部中心柔光带（缓慢流动、克制），像阳光自水面上方漫射下来',
        '  {',
        '    vec2 gp = (uv - vec2(0.5, 1.05)) * vec2(0.90, 0.66);',
        '    float band = exp(-dot(gp, gp) * 4.6);',
        '    float bn = 0.68 + 0.32 * vnoise(vec2(uv.x * 4.6 + uTime * 0.07, uv.y * 2.6 - uTime * 0.05));',
        '    col += vec3(0.50, 0.90, 0.82) * band * bn * 0.014 * smoothstep(0.60, 0.96, uv.y);   // 只亮画面最上方一带（不洗中景）',
        '  }',
        '  // w5：中远景蓝紫分层 —— 远层往靛蓝紫推（近景青绿不动），比靠雾色混合更能拉开青→蓝→紫的层次',
        '  { float fvB = smoothstep(28.0, 88.0, dist); col = mix(col, col * vec3(0.90, 0.78, 1.46) + vec3(0.016, 0.001, 0.034), fvB * 0.62); }',
        '  // 远景：向蓝雾色渐层（保住青绿层次，远山/远水偏清澈蓝，不再沉进暗 navy）',
        '  col = mix(col, mix(vec3(lum(col)), col, 0.58), farK * 0.85);',
        '  col = mix(uFogCol * uFogFar, col, 1.0 - farK * 0.34);   // w5：远层蓝紫（uFogFar 随深度：深处偏蓝紫 / 浅处转青绿）',
        '  // v9/w4 近景提亮：贴近镜头的礁石/珊瑚提亮并偏暖一丁点（1.075→1.12），拉开前后层次',
        '  float nearK = 1.0 - smoothstep(5.0, 24.0, dist);',
        '  col *= mix(vec3(1.0), vec3(1.03, 1.02, 0.99), nearK);',
        '  // 水下蓝绿暗角（颜色化：边缘沉入深蓝而不是压黑；w4 略收一点保持通透）',
        '  float v = 1.0 - smoothstep(0.32, 1.18, distance(uv, vec2(0.50, 0.47)));',
        '  col *= mix(vec3(0.84, 0.92, 0.97), vec3(1.0), v);',
        '  col *= uExposure;',
        '  col = aces(col);',
        '  col = pow(max(col, 0.0), vec3(1.0 / 2.2));',
        '  // 水体流动：两层缓慢滚动的噪声叠在画面上，做轻微明暗起伏 + 微光',
        '  float fl1 = vnoise(vec2(uv.x * 4.6 + uTime * 0.030, uv.y * 3.1 - uTime * 0.024));',
        '  float fl2 = vnoise(vec2(uv.x * 9.2 - uTime * 0.046 + 4.7, uv.y * 5.8 + uTime * 0.038 + 1.3));',
        '  float flow = fl1 * 0.62 + fl2 * 0.38;',
        '  float flowK = 1.0 - 0.35 * farK;',
        '  col *= 1.0 + (flow - 0.5) * 0.085 * flowK;',
        '  col += vec3(0.014, 0.021, 0.024) * smoothstep(0.55, 0.95, flow) * flowK;',
        '  // 自然电影感调色：青绿/靛蓝暗部 + 暖金高光（克制的分离色调）',
        '  float lg = lum(col);',
        '  vec3 shadowTint = vec3(0.95, 1.016, 1.016);',
        '  vec3 highTint = vec3(1.06, 1.02, 0.925);',
        '  col *= mix(shadowTint, highTint, smoothstep(0.08, 0.72, lg));',
        '  col = mix(vec3(lum(col)), col, uSat);',
        '  col = mix(col, col * col * (3.0 - 2.0 * col), 0.32);',
        '  // 暗部托底：蓝靛微抬，暗处不死黑也不发灰',
        '  col += vec3(0.004, 0.010, 0.024) * (1.0 - smoothstep(0.02, 0.32, lum(col)));',
        '  col = clamp(col, 0.0, 1.0);',
        '  float g = fract(sin(dot(uv * vec2(1234.5, 5678.9) + uTime, vec2(12.9898, 78.233))) * 43758.5453);',
        '  col += (g - 0.5) * 0.012;',
        '  gl_FragColor = vec4(col, 1.0);',
        '}'
      ].join('\n')
    });
    const scene2 = new THREE.Scene();
    const cam2 = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
    scene2.add(new THREE.Mesh(new THREE.PlaneGeometry(2, 2), mat));
    return { rt, mat, scene2, cam2 };
  })();
  function resizePost() {
    const pr = renderer.getPixelRatio();
    post.rt.setSize(Math.max(2, Math.floor(window.innerWidth * pr)), Math.max(2, Math.floor(window.innerHeight * pr)));
    post.mat.uniforms.uTexel.value.set(1 / Math.max(2, window.innerWidth * pr), 1 / Math.max(2, window.innerHeight * pr));
  }
  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(46, 1, 0.1, 520);
  window.__bootT = { t0: performance.now(), marks: {} };
  const WORLD = { halfW: 180, halfD: 128, yMin: -8.2, yMax: 30 };   // 4 倍立体海域：360 宽 × 256 深 × 38 高（礁石园 / 沉船沙地 / 海藻森林 / 珊瑚花园 / 深海岩廊）
  window.__bootT.marks.beforeEnv = performance.now();
  const env = DSF.buildEnvironment(scene, renderer, { halfW: 90, halfD: 64, sandHalfW: 198, sandHalfD: 144, sandSegX: IS_MOBILE ? 110 : 230, sandSegY: IS_MOBILE ? 44 : 120 });   // 核心礁石带 180×128，沙地铺满整张 4 倍地图
  window.__bootT.marks.env = performance.now();
  const reefWater = (typeof DSF.addReefWater === 'function') ? DSF.addReefWater(scene, renderer, { surfaceY: WORLD.yMax - 0.8, mobile: IS_MOBILE, tier: (Q_PARAM || '').toLowerCase() || (IS_MOBILE ? 'medium' : 'high'), seabedY: env.seabedY }) : null;

  // ---------- 深度环境色（每帧按 player.y ∈ [-8..30] 驱动：浅处偏青亮、深处偏深蓝暗） ----------
  // 三档锚点：deep(-8) → mid(2) → shallow(30)；同时驱动 scene.fog、后期 uFogCol、天光/太阳强度与曝光。
  const DEPTH_FX = {
    yDeep: -8, yMid: 2, yShallow: 30,
    // w4 清澈透亮：雾色三层从「暗 navy/teal」提到「亮青蓝→中蓝→深蓝」—— deep 仍是深蓝但不再发黑、mid 是清澈蔚蓝、shallow 是热带亮青
    fogDeep: new THREE.Color(0x0d4670), fogMid: new THREE.Color(0x20b9c8), fogShallow: new THREE.Color(0x74ffe2),
    postDeep: new THREE.Color(0.016, 0.104, 0.156), postMid: new THREE.Color(0.038, 0.199, 0.222), postShallow: new THREE.Color(0.085, 0.410, 0.350),   // v10：中景观感从深蓝推向青绿/蓝绿（G/B≈0.86），浅水提亮更通透；深处仍保留蓝调
    // w5：远景偏移（uFogFar）—— 深处偏蓝紫（中远景蓝紫分层）/ 浅处保持马尔代夫青绿
    farDeep: new THREE.Color(1.46, 0.78, 1.86), farMid: new THREE.Color(1.22, 0.88, 1.64), farShallow: new THREE.Color(0.98, 1.06, 1.10),
    farCur: new THREE.Color(), fogCur: new THREE.Color(), postCur: new THREE.Color(),
    hemi: [0.88, 1.32, 1.60], sun: [1.45, 2.74, 3.18], exp: [1.28, 1.39, 1.42], rim: [0.58, 0.72, 0.86], fill: [0.28, 0.40, 0.46],
    lastY: 1e9, lit: !!(env && env.lights && env.lights.sun),
  };
  function updateDepthEnv(y) {
    const D = DEPTH_FX;
    if (Math.abs(y - D.lastY) < 0.03) return;
    D.lastY = y;
    let t, i0, i1;
    if (y <= D.yMid) { t = clamp((y - D.yDeep) / (D.yMid - D.yDeep), 0, 1); i0 = 0; i1 = 1; D.fogCur.copy(D.fogDeep).lerp(D.fogMid, t * t * (3 - 2 * t)); D.postCur.copy(D.postDeep).lerp(D.postMid, t * t * (3 - 2 * t)); D.farCur.copy(D.farDeep).lerp(D.farMid, t * t * (3 - 2 * t)); }
    else { t = clamp((y - D.yMid) / (D.yShallow - D.yMid), 0, 1); i0 = 1; i1 = 2; D.fogCur.copy(D.fogMid).lerp(D.fogShallow, t * t * (3 - 2 * t)); D.postCur.copy(D.postMid).lerp(D.postShallow, t * t * (3 - 2 * t)); D.farCur.copy(D.farMid).lerp(D.farShallow, t * t * (3 - 2 * t)); }
    const s = t * t * (3 - 2 * t);
    if (scene.fog) {
      scene.fog.color.copy(D.fogCur);
      const kd = clamp((y - D.yDeep) / (D.yShallow - D.yDeep), 0, 1);   // 整体深度 0..1：越深雾越浓一点
      scene.fog.density = 0.0034 - 0.0016 * kd;
    }
    post.mat.uniforms.uFogCol.value.copy(D.postCur);
    post.mat.uniforms.uFogFar.value.copy(D.farCur);
    if (D.lit) {
      const L = env.lights;
      if (L.hemi) L.hemi.intensity = D.hemi[i0] + (D.hemi[i1] - D.hemi[i0]) * s;
      L.sun.intensity = D.sun[i0] + (D.sun[i1] - D.sun[i0]) * s;
      if (L.rim) L.rim.intensity = D.rim[i0] + (D.rim[i1] - D.rim[i0]) * s;
      if (L.fill) L.fill.intensity = D.fill[i0] + (D.fill[i1] - D.fill[i0]) * s;
      renderer.toneMappingExposure = D.exp[i0] + (D.exp[i1] - D.exp[i0]) * s;   // 浅处更亮、深处更暗
    }
  }

  // ---------- 画质三档：?q=low|medium|high / __evo.setQuality() / 持续 4s fps<28 自动降级（仅 auto 档位） ----------
  const LOWFX = { on: false, reason: '' };
  let envParticleSys = [];   // 环境粒子（海洋雪 / 发光浮游微粒）：按画质档位裁剪 drawRange
  function collectEnvParticles() {
    envParticleSys = [];
    scene.traverse((o) => {
      if (!o.isPoints || !o.geometry || !o.geometry.attributes || !o.geometry.attributes.position) return;
      const m = o.material || {};
      const isGlow = !!m.isPointsMaterial;                                        // addGlowWorld 发光浮游微粒
      const isSnow = !!(m.uniforms && m.uniforms.uColor && m.uniforms.uTime);     // env.js 海洋雪
      if (isGlow || isSnow) envParticleSys.push({ pts: o, n: o.geometry.attributes.position.count });
    });
    return envParticleSys.length;
  }
  function applyQuality(tier, source) {
    tier = String(tier || '').toLowerCase();
    if (!Q_PRESET[tier]) tier = IS_MOBILE ? 'medium' : 'high';
    QUALITY.tier = tier; QUALITY.source = source || 'manual';
    const p = Q_PRESET[tier];
    renderer.setPixelRatio(Math.max(0.5, Q_BASE_PR * p.prK));
    renderer.setSize(window.innerWidth, window.innerHeight, false);
    post.mat.uniforms.uRays.value = p.rays;          // 体积光柱后期强度（0 = 关闭 22 次采样循环）
    post.mat.uniforms.uDof.value = p.dofK;            // 远景散景半径
    post.mat.uniforms.uSat.value = p.sat;             // v9：调色饱和度倍率
    post.mat.uniforms.uCA.value = p.ca;               // v9：边缘色散（low 关闭）
    post.mat.uniforms.uCaust.value = p.caust;         // v9：后期焦散强度
    post.mat.uniforms.uExposure.value = p.exp || 1.0;   // w5：整体曝光回收一点（0.95），给焦散/光柱高光留 ACES 头部空间（不发白）
    if (env && env.setBeauty) env.setBeauty(p.fishK, p.bubK);   // v9：沙丁鱼群 / 气泡串按档缩放
    resizePost();
    if (reefWater && reefWater.group) {               // 光柱可见数量
      const shafts = [];
      const ch = reefWater.group.children;
      for (let i = 0; i < ch.length; i++) if (ch[i].renderOrder === 4) shafts.push(ch[i]);
      const vis = tier === 'high' ? shafts.length : Math.max(1, Math.round(shafts.length * p.shaftsK));
      for (let i = 0; i < shafts.length; i++) shafts[i].visible = i < vis;
    }
    if (reefWater && reefWater.setQuality) reefWater.setQuality(tier, p.water);   // 水面网格细分 / 微法线层数 / 云层按档降级
    for (const e of envParticleSys) {
      const g = e.pts.geometry;
      if (g.setDrawRange) g.setDrawRange(0, tier === 'high' ? e.n : Math.max(1, Math.round(e.n * p.partsK)));
    }
    LOWFX.on = tier === 'low'; LOWFX.reason = QUALITY.source;
    return qualityInfo();
  }
  function qualityInfo() {
    let shafts = 0, shaftVis = 0;
    if (reefWater && reefWater.group) { const ch = reefWater.group.children; for (let i = 0; i < ch.length; i++) if (ch[i].renderOrder === 4) { shafts++; if (ch[i].visible) shaftVis++; } }
    let pn = 0, pd = 0;
    for (const e of envParticleSys) { pn += e.n; const dr = e.pts.geometry.drawRange; pd += (dr && isFinite(dr.count)) ? Math.min(e.n, dr.count) : e.n; }
    const buf = renderer.getDrawingBufferSize(new THREE.Vector2());
    return { tier: QUALITY.tier, source: QUALITY.source, pixelRatio: renderer.getPixelRatio(), uRays: post.mat.uniforms.uRays.value, uDof: post.mat.uniforms.uDof.value, uSat: post.mat.uniforms.uSat.value, uCA: post.mat.uniforms.uCA.value, uCaust: post.mat.uniforms.uCaust.value, beauty: (env && env.beautyInfo) ? env.beautyInfo() : null, shafts: shafts, shaftsVisible: shaftVis, envParticles: pn, envParticlesDrawn: pd, water: (reefWater && reefWater.info) ? reefWater.info() : null, basePR: Q_BASE_PR, urlParam: Q_PARAM || null, drawingBuffer: [Math.round(buf.x), Math.round(buf.y)], rtSize: [post.rt.width, post.rt.height], viewport: [window.innerWidth, window.innerHeight], devicePixelRatio: window.devicePixelRatio || 1 };
  }
  function applyLowFx(reason) {   // 兼容旧接口：等价于把画质切到 low
    if (QUALITY.tier === 'low' && LOWFX.on) return false;
    applyQuality('low', reason || 'manual');
    return true;
  }
  function lowFxInfo() { return Object.assign({ on: QUALITY.tier === 'low', reason: LOWFX.reason }, qualityInfo()); }

  const fishSys = DSF.createFishSystem(scene);
  fishSys.bounds.floorY = (x, z) => env.seabedY(x, z);   // 贴地保护：NPC 鱼 y 下限用真实海床高度(x,z)（fish.js floorMinY）
  window.__bootT.marks.fishSys = performance.now();
  for (let i = 0; i < 20; i++) STAGES.push(makeStage(i));
  const glowTex = fishSys.GLOW_TEX;
  const glowWorld = (typeof DSF.addGlowWorld === 'function') ? DSF.addGlowWorld(scene, renderer, env, { halfW: 90, halfD: 64 }) : null;
  window.__bootT.marks.glow = performance.now();
  let zones = null;   // 4 倍海域扩展区（flora.js / wreck.js / zones.js 延迟加载后再建，不拖慢首屏）
  window.__buildZones = function () {
    if (zones || typeof DSF.buildZones !== 'function') return false;
    try {
      zones = DSF.buildZones(scene, env, { halfW: WORLD.halfW, halfD: WORLD.halfD, mobile: IS_MOBILE, glowSlots: (glowWorld && glowWorld.rockSlots) ? glowWorld.rockSlots : [] });   // r3: 扩展层礁石丘槽位 → glb 活石顶替
      if (zones && zones.solids) for (const s of zones.solids) solids.push(s);
      window.__zones = zones; window.__bootT.marks.zones = performance.now();
      return true;
    } catch (e) { window.__zoneErr = String(e && e.stack || e); return false; }
  };
  // c6：zones 的 glb 沉船到货后按真实船壳网格生成的体素保守圆柱 → 追加进主碰撞表（buildZones 返回时只拷走当时的 solids）
  window.__addSolids = function (list) {
    if (!list || !list.length) return 0;
    let n = 0; for (let i = 0; i < list.length; i++) if (solids.indexOf(list[i]) < 0) { solids.push(list[i]); n++; }
    if (n) { solidGrid = null; solidGridN = -1; }
    return n;
  };

  const view = { halfW: 16, halfH: 10 };
  // 360° 环绕镜头：yaw=水平绕玩家，pitch=俯仰，dist=距离；右键/双指拖动可转视角，鱼游动时镜头缓慢跟到鱼尾后方
  const cam = { yaw: 0, pitch: 0.26, dist: 19, lx: 0, ly: 1.2, lz: 0, manualT: -9, mode: 'follow', foX: 0, foY: 0, foZ: 0, fitM: 0,
    pan: 0, tilt: 0, fpK: 0, dQy: 0, dQp: 0, dzX: 0, dzY: 0, pitchGoal: null, guardN: 0, fpN: 0 };
  // follow=鱼尾后方的第三人称视角；fp=第一人称（鱼头 POV）；orbit=固定方位环绕
  // cam2（鱼头 POV + 降敏）：yaw/pitch/dist 是第三人称环绕参数；pan/tilt 是第一人称相对鱼头的环视偏移（rad）；
  //   fpK=第一人称混合系数(0..1，切视角时在 CAM_TRANS 内线性过渡，相机位置/注视点/FOV 全程连续)；dQy/dQp=拖拽待应用增量（指数阻尼消费）；dzX/dzY=死区累计(px)。
  const CAM_FREE_HOLD = 2.0;   // cam1：自由拖拽视角的保留时长——拖拽进行中 + 松手后 2s 内不抢视角，之后自动渐回鱼尾后方
  const CAM_MODES = ['follow', 'fp', 'orbit'];   // cam2：视角循环顺序 跟随 → 第一人称 → 环绕
  const CAM_TRANS = 0.30;      // cam2：切视角过渡时长(s)（相机位置/朝向/FOV 在 0.3s 内平滑过渡，不硬切）
  const CAM_PITCH_MIN = -0.25, CAM_PITCH_MAX = 1.05;
  // cam2：拖拽灵敏度（像素→弧度）。旧值 0.006 / 0.004（双指 0.008 / 0.005）→ 降 57%（鼠标）/ 57.5%（触摸双指）
  const CAM_SENS = { yaw: 0.0026, pitch: 0.0017, yawT: 0.0034, pitchT: 0.0021 };
  const CAM_DRAG_DEAD = 1.2;     // 拖拽死区：累计位移 < 1.2px 的手抖/触摸抖动不产生转角
  const CAM_DRAG_SMOOTH = 26;    // 拖拽增量的指数阻尼速率(/s)：时间常数 ~38ms，不硬跟（逐帧平滑消费）
  // cam2：第一人称（鱼头 POV）：相机在鱼头（体前 0.42L、背高 +0.1H），朝向 = 鱼朝向 + 拖拽 pan/tilt；
  //   FOV 72（竖屏 78）；拖拽环视 ±1.9rad / 俯仰 −0.95..+0.95rad；松手 hold(1.2s) 后按 recenter(2.4/s) 缓回正中；鱼俯仰按 tiltFollow 带动视线。
  const CAM_FP = { headL: 0.42, headH: 0.10, fov: 72, fovTall: 78, panMax: 1.9, tiltMin: -0.95, tiltMax: 0.95, hold: 1.2, recenter: 2.4, tiltFollow: 0.5, pushPad: 0.12 };
  // 自适应取景（第三人称追尾）：不再用固定距离——按玩家鱼体高（glb bbox.y × scale，或程序化 parts.H × scale）/体长与当前 FOV 反解相机距离，
  // 使鱼包围盒占屏幕高度 ≈ frac，并把注视点抬到鱼上方使包围盒整体落在屏幕下 1/3（顶边 ≥ topY 屏高），不挡画面中心。
  // ctrl1：frac 随体长 5m→10m 从 0.25 抬到 0.31（大个体更近更清楚），maxDist 46→42；被 maxDist 夹住时重解抬升，底边留 3% 不出屏、仍在下 2/3（高身型鱼保留 46m）。
  const CAM_FIT = { frac: 0.25, fracBig: 0.06, bigLen0: 5.0, bigLenSpan: 5.0, topY: 0.68, minDist: 3.0, maxDist: 42, maxDistTall: 46 };
  function fishBodyBox(f) {
    // 返回玩家鱼的静止姿态包围盒（世界尺寸；root.scale 已乘进去）
    let L = 2.5, H = 1.5, W = 0.6;
    if (f) {
      const sc = f.scale || 1, parts = f.parts || {};
      L = (parts.len || f.len || 2.5) * sc;
      H = (parts.H || 0.6 * L) * sc;
      W = (parts.W || 0.25 * L) * sc;
    }
    return { L: L, H: H, W: W };
  }
  // 反解（相机后上方视角，pitch=俯角）：鱼局部盒 x∈±L/2（沿体长）、y∈±H/2（竖直），相机在鱼后上方、注视点在鱼前上方轴上。
  // 返回 r=相机到注视点距离（= 注视点在鱼深度的轴上距离），m=注视点沿画面"上"方向抬离鱼心的距离；
  // lift=true（第三人称追尾）：包围盒投影占屏高 frac 且顶边在 topY（整体落在下 1/3）；lift=false（orbit 居中）：占屏高 frac、垂直居中（m=0）。
  function camFit(pitch, fovDeg, box, lift) {
    const t = Math.tan(fovDeg * 3.141592653589793 / 360), cp = Math.cos(pitch), sp = Math.sin(pitch);
    const topNdc = 1 - 2 * CAM_FIT.topY;
    const bigK = Math.max(0, Math.min(1, (box.L - CAM_FIT.bigLen0) / CAM_FIT.bigLenSpan));
    const frac = CAM_FIT.frac + CAM_FIT.fracBig * bigK;                 // 0.25（≤5m）→ 0.31（≥10m）
    const hx = box.L * 0.5, hy = box.H * 0.5;
    const proj = (r, m) => {
      let top = -1e9, bot = 1e9;
      for (let a = 0; a < 2; a++) for (let b = 0; b < 2; b++) {
        const x = a ? hx : -hx, y = b ? hy : -hy;
        const nd = (x * sp + y * cp - m) / (t * Math.max(0.25, r + x * cp - y * sp));
        if (nd > top) top = nd; if (nd < bot) bot = nd;
      }
      return { top: top, bot: bot };
    };
    let r = box.H * cp / (2 * t * frac) + box.L * 0.5, m = 0;
    for (let it = 0; it < 6; it++) {
      const tb = proj(r, m);
      r *= (tb.top - tb.bot) * 0.5 / frac;
      if (lift) m += ((tb.top + tb.bot) * 0.5 - (topNdc - frac)) * t * r;
    }
    const maxR = (box.H > box.L * 0.8) ? CAM_FIT.maxDistTall : CAM_FIT.maxDist;   // 高身型（翻车鲀 H≈1.3L）：保持原 46m 取景，不因 maxDist 变小而放大
    if (r > maxR) {
      // 距离被上限夹住 → 改按实际距离重解注视点抬升：优先顶边 topY，放不下则底边停在下缘 3% 处（留摆动余量：鱼完整在屏、仍处于下 2/3）
      r = maxR;
      for (let it = 0; it < 12; it++) {
        const tb = proj(r, m), hf = (tb.top - tb.bot) * 0.5;
        const topTgt = Math.max(topNdc, -0.94 + 2 * hf);
        m += ((tb.top + tb.bot) * 0.5 - (topTgt - hf)) * t * r;
      }
    }
    return { r: Math.max(0.5, r), m: lift ? Math.max(0, m) : 0, frac: frac };
  }
  function camPosUpdate() {
    const cp = Math.cos(cam.pitch), sp = Math.sin(cam.pitch);
    const lx = cam.lx + cam.foX, ly = cam.ly + cam.foY, lz = cam.lz + cam.foZ;   // 注视点 = 跟随锚点 + 取景抬升
    camera.position.set(lx + Math.sin(cam.yaw) * cp * cam.dist, ly + sp * cam.dist, lz + Math.cos(cam.yaw) * cp * cam.dist);
    camera.lookAt(lx, ly, lz);
  }
  // cam2：FOV —— 第三人称基础 44（竖屏 58）↔ 第一人称 72（竖屏 78），随 fpK 连续变化（切视角不会瞬跳）
  function camFovFor(a, fpK) {
    const base = a < 0.8 ? 58 : 44, fp = a < 0.8 ? CAM_FP.fovTall : CAM_FP.fov;
    return base + (fp - base) * clamp(fpK || 0, 0, 1);
  }
  // ---------- cam2：第一人称（鱼头 POV）----------
  // 鱼头世界坐标：体前 headL·L（沿鱼前向，含渲染俯仰 tilt）+ 背高 headH·H（沿鱼背向上）。与 player.f.root.rotation(yaw, tilt) 同一套轴：
  //   前向 = (cos tilt·cos yaw, sin tilt, −cos tilt·sin yaw)；背上 = (−sin tilt·cos yaw, cos tilt, sin tilt·sin yaw)
  function fpEyeH() {
    const H = playerHalfH() * 2;
    return H > 0.01 ? H : (player.len || 2.5) * 0.36;
  }
  function fpHeadPos(o) {
    const yaw = player.yaw || 0, tl = player.tilt || 0;
    const ct = Math.cos(tl), st = Math.sin(tl), cy = Math.cos(yaw), sy = Math.sin(yaw);
    const d = CAM_FP.headL * (player.len || 2.5), h = CAM_FP.headH * fpEyeH();
    o.set(player.x + ct * cy * d - st * cy * h, player.y + st * d + ct * h, player.z - ct * sy * d + st * sy * h);
    return o;
  }
  // 第一人称视线方向：鱼朝向 yaw + 拖拽 pan；俯仰 = 拖拽 tilt + 鱼俯仰 tilt × tiltFollow（转弯/升降时视角跟着鱼头走）
  function fpViewDir(o) {
    const yv = (player.yaw || 0) + cam.pan;
    const pv = clamp(cam.tilt + (player.tilt || 0) * CAM_FP.tiltFollow, -1.35, 1.35);
    const cp = Math.cos(pv);
    o.set(Math.cos(yv) * cp, Math.sin(pv), -Math.sin(yv) * cp);
    return o;
  }
  const _fpPos = new THREE.Vector3(), _fpLook = new THREE.Vector3(), _fpDir = new THREE.Vector3(), _fpThird = new THREE.Vector3();
  function camFpBlend(fpK) {
    // 调用前 camera 已是第三人称位置（经 camResolvePosition + camFinalGuard）；本函数把「位置 / 注视点 / FOV」按 smoothstep(fpK) 连续插到第一人称，
    // 过渡结束（fpK=1）＝ 相机恰在鱼头；之后仍执行 camResolvePosition + camFinalGuard（防穿石/入沙），并用小推离半径避免贴石时被横向弹开。
    _fpThird.copy(camera.position);
    const lx = cam.lx + cam.foX, ly = cam.ly + cam.foY, lz = cam.lz + cam.foZ;
    fpHeadPos(_fpPos); fpViewDir(_fpDir);
    _fpLook.copy(_fpPos).addScaledVector(_fpDir, 12);
    const e = fpK * fpK * (3 - 2 * fpK);
    camera.position.set(_fpThird.x + (_fpPos.x - _fpThird.x) * e, _fpThird.y + (_fpPos.y - _fpThird.y) * e, _fpThird.z + (_fpPos.z - _fpThird.z) * e);
    _fpLook.x = lx + (_fpLook.x - lx) * e; _fpLook.y = ly + (_fpLook.y - ly) * e; _fpLook.z = lz + (_fpLook.z - lz) * e;
    camera.lookAt(_fpLook.x, _fpLook.y, _fpLook.z);
    if (game.started) {
      cam.fpN = (cam.fpN || 0) + 1;   // 第一人称帧计数（探针核对：每帧都过 camResolvePosition + camFinalGuard）
      camResolvePosition(_fpLook.x, _fpLook.y, _fpLook.z, CAM_FP.pushPad);
      camFinalGuard(_fpLook.x, _fpLook.y, _fpLook.z, true);
    }
    const fovW = camFovFor(window.innerWidth / Math.max(1, window.innerHeight), fpK);
    if (Math.abs(camera.fov - fovW) > 0.002) { camera.fov = fovW; camera.updateProjectionMatrix(); }
  }
  function applyCamera() {
    const a = window.innerWidth / Math.max(1, window.innerHeight);
    camera.aspect = a;
    camera.fov = camFovFor(a, cam.fpK);
    let plen = 2, pf = null; try { plen = player.len || 2; pf = player.f; } catch (e) {}   // 初始调用时 player 还没定义
    if (pf) {
      const fit = camFit(cam.pitch, camera.fov, fishBodyBox(pf), cam.mode === 'follow');
      const r = Math.max(CAM_FIT.minDist, fit.r);
      cam.baseDist = r; cam.fitM = fit.m * (r / fit.r);
    } else {
      const fk = cam.mode === 'follow' ? 0.6 * clamp(0.8 + plen * 0.09, 0.8, 2.4) : 1;   // 开局前（无玩家鱼）：沿用旧取景
      cam.baseDist = (a < 0.8 ? 17 : 19.5) * fk; cam.fitM = 0;
    }
    cam.foX = cam.foY = cam.foZ = 0;
    cam.userDist = cam.userDist || 1; cam.dist = cam.baseDist * cam.userDist;
    camera.updateProjectionMatrix();
    const halfH = Math.tan(THREE.MathUtils.degToRad(camera.fov) / 2) * cam.dist;
    view.halfH = halfH; view.halfW = halfH * a;
    fishSys.bounds.halfW = WORLD.halfW + 8;
    fishSys.bounds.halfD = WORLD.halfD + 8;
    fishSys.bounds.yMin = WORLD.yMin - 1.2;
    fishSys.bounds.yMax = WORLD.yMax + 1.2;
    camPosUpdate();
  }
  applyCamera();
  const XMIN = () => -WORLD.halfW + 1.5, XMAX = () => WORLD.halfW - 1.5;
  const YMIN = WORLD.yMin, YMAX = () => WORLD.yMax;
  const covers = env.covers || [];
  const solids = (env.solids || []).concat(glowWorld && glowWorld.solids ? glowWorld.solids : []);   // 所有礁石/船体的碰撞圆柱（zones 加载后再 push）
  // ---------- 碰撞体查询：多层圆柱 + 空间哈希（玩家 / 掠食者 / NPC 共用一套） ----------
  // solid：旧 {x,z,r,top}（y 从 -∞ 到 top）；r3 活石 {x,z,r,top,y0,layers:[{x,z,y0,y1,r}]}（沿视觉轮廓 2~4 层圆柱，覆盖底~顶）
  // 鱼体 = 半径 len×0.46、半高 parts.H×scale/2 的包围球（与鱼-鱼分离 / 探针同口径）；身体下缘高于层顶才可越过。
  const SOLID_CELL = 24;                       // 24m 网格：最大石半径 ~5m + 最大鱼体半径 ~4.2m，3×3 网格足够
  let solidGrid = null, solidGridN = -1, solidGridMaxR = 0;
  function ensureSolidGrid() {
    if (solidGrid && solidGridN === solids.length) return solidGrid;
    const g = new Map(); let mr = 0;
    for (let i = 0; i < solids.length; i++) {
      const s = solids[i]; if (s.r > mr) mr = s.r;
      const k = Math.floor(s.x / SOLID_CELL) + ',' + Math.floor(s.z / SOLID_CELL);
      let a = g.get(k); if (!a) { a = []; g.set(k, a); } a.push(s);
    }
    solidGrid = g; solidGridN = solids.length; solidGridMaxR = mr; return g;
  }
  const _nearSolids = [];
  function collectNearSolids(x, z, bodyR) {
    const g = ensureSolidGrid();
    const span = Math.max(1, Math.ceil((solidGridMaxR * 1.25 + bodyR) / SOLID_CELL));
    const cx = Math.floor(x / SOLID_CELL), cz = Math.floor(z / SOLID_CELL);
    _nearSolids.length = 0;
    for (let ix = cx - span; ix <= cx + span; ix++) for (let iz = cz - span; iz <= cz + span; iz++) {
      const a = g.get(ix + ',' + iz); if (a) for (let i = 0; i < a.length; i++) _nearSolids.push(a[i]);
    }
    return _nearSolids;
  }
  // 把实体 o {x,y,z,vx,vz} 从单个碰撞体推出；命中时写 o._hitNx/_hitNz（最近一次法线，供 NPC 正面撞石掉头判定）
  // stk1：鱼体不再用 0.46L 大球 —— 水平剖面 = 沿航向排布的一串圆（椭球/胶囊近似）：中心半宽 0.30L，向鼻/尾 ±0.5L 收到 0.12L；
  //   BODY_PROFILE = [沿航向偏移/tipLen, 半径/bodyR]（±1 = 鼻/尾端点由 tipR 单独检测，含俯仰 tilt 的实际高度）。
  //   → 视觉宽度≈碰撞宽度（缝能过）；中心+肩+鼻尾多点检测 + 子步 + 迭代 → 不穿石。
  const BODY_PROFILE = [[0, 1], [0.25, 0.9667], [0.5, 0.8667], [0.75, 0.6667]];
  function pushTipOut(cx, cz, rad, hs, o, hx, hz, tipLen, tipR, sinT, y0, y1) {
    let hit = false;
    const sy = sinT || 0, cs = Math.sqrt(Math.max(0, 1 - sy * sy));   // v8.2：俯仰时端点水平投影 = tipLen·cos(tilt)（fuzz 抓到深俯冲鼻尖缩短后更靠内撞侧珊瑚）
    for (let sg = -1; sg <= 1; sg += 2) {
      const ty = o.y + sg * sy * tipLen;
      if (y0 !== undefined && (ty - tipR >= y1 || ty + tipR <= y0)) continue;
      const ox = hx * cs * tipLen * sg, oz = hz * cs * tipLen * sg;
      if (pushShape(cx, cz, rad, hs, o, tipR, ox, oz)) hit = true;
    }
    return hit;
  }
  // 水平圆推挤：圆心 (cx,cz)、半径 rr 的碰撞圆 vs 实体中心 o（刚体平移）
  function pushOutCircle(cx, cz, rr, o) {
    const dx = o.x - cx, dz = o.z - cz, d2 = dx * dx + dz * dz;
    if (d2 >= rr * rr) return false;
    const d = Math.sqrt(d2), ux = d > 1e-4 ? dx / d : 1, uz = d > 1e-4 ? dz / d : 0, push = rr - d;
    fixTake(o, ux * push, 0, uz * push);
    if (o.vx !== undefined) { const vn = o.vx * ux + o.vz * uz; if (vn < 0) { o.vx -= vn * ux; o.vz -= vn * uz; } }
    o._hitNx = ux; o._hitNz = uz;
    o._hnX = (o._hnX || 0) + ux; o._hnZ = (o._hnZ || 0) + uz;
    return true;
  }
  // fixqa B-03：层支撑凸多边形（16 边，hs[k] 为方向 k 的半平面高度；圆 x/z/r 仍作包络/相机/顶停靠口径）。
  //   shapeGap：有符号间隙（<0 = 穿透），并把推出法线写入 _hsNx/_hsNz；无 hs 时退化为圆（Math.hypot）。
  const HSN = 16, _hsC = new Float64Array(HSN), _hsS = new Float64Array(HSN);
  for (let k = 0; k < HSN; k++) { const a = k * Math.PI * 2 / HSN; _hsC[k] = Math.cos(a); _hsS[k] = Math.sin(a); }
  let _hsNx = 1, _hsNz = 0;
  function shapeGap(px, pz, Lx, Lz, Lr, hs, rad) {
    const dx = px - Lx, dz = pz - Lz;
    if (hs) {
      const rr = Lr + rad, d2 = dx * dx + dz * dz;
      if (d2 >= rr * rr) {   // 快速排除：在包络圆外 → 一定在多边形外（多数调用走这里，O(1)）
        const d = Math.sqrt(d2); _hsNx = d > 1e-6 ? dx / d : 1; _hsNz = d > 1e-6 ? dz / d : 0;
        return d - rr;
      }
      let best = -1e30, bk = 0;
      for (let k = 0; k < HSN; k++) { const d = dx * _hsC[k] + dz * _hsS[k] - hs[k]; if (d > best) { best = d; bk = k; } }
      _hsNx = _hsC[bk]; _hsNz = _hsS[bk];
      return best - rad;
    }
    const d = Math.hypot(dx, dz);
    if (d > 1e-6) { _hsNx = dx / d; _hsNz = dz / d; } else { _hsNx = 1; _hsNz = 0; }
    return d - Lr - rad;
  }
  // fixqa4 A-03/R3-02：沉船落顶 y —— 从「可见船体网格」正上方 (x,z) 向下射线取真实表面（旧版用体素柱顶 Ly1：
  //   0.6m 高度带取整 + 1m 格角上的桅/桁/栏杆三角面把整格 top 抬高 0.6–2.4m → 鱼停在甲板破洞/空腔上方 0.7–4.75m）。
  //   只在鱼心所在柱格内（pushOutSolid 里先判 |dx|,|dz| ≤ 0.52m，≈ 实际接触，≤0.52L）求射线；结果按 xz 量化缓存（沉船静态）。
  // fixqa5 R4-04：旧 0.25m 量化 → 甲板斜坡/台阶/舱底上 hover 残差 0.10–0.15m。改：缓存网格 0.1m + 1 次调用同格记忆；
  //   落顶（pushOutSolid 落点分支）用 1mm 记忆的精确射线 wreckTopExact → 落点 y = 真实表面 + 半体高 + 0.01，hover ≤0.05m。
  const _wreckTopCache = new Map();
  let _wreckRoot = null, _wreckTried = -1e9, _wreckBox = null;
  let _wtLastKey = '', _wtLastVal = null;     // 同格连续调用记忆（pushOutSolid 多轮/多实体同帧复用）
  let _wtExKey = '', _wtExVal = null;         // wreckTopExact 1mm 记忆（静止/按 E 保持时零开销）
  function ensureWreckRoot() {
    if (_wreckRoot) return true;
    if (performance.now() - _wreckTried < 1500) return false;
    _wreckTried = performance.now();
    try {
      _wreckRoot = scene.getObjectByName('wreckGlb') || null;
      if (_wreckRoot) { const bb = new THREE.Box3().setFromObject(_wreckRoot); _wreckBox = { x0: bb.min.x - 1, x1: bb.max.x + 1, y0: bb.min.y - 1, y1: bb.max.y + 1, z0: bb.min.z - 1, z1: bb.max.z + 1 }; }
    } catch (e) { _wreckRoot = null; }
    return !!_wreckRoot;
  }
  function wreckRayTopRaw(x, z) {
    _camRay.set(_camO.set(x, 60, z), _camD.set(0, -1, 0)); _camRay.near = 0; _camRay.far = 140;
    let hits = null;
    try { hits = _camRay.intersectObject(_wreckRoot, true); } catch (e) { hits = null; }
    return (hits && hits.length) ? hits[0].point.y : null;
  }
  function wreckTopAt(x, z) {
    if (!ensureWreckRoot()) return null;
    if (_wreckBox && (x < _wreckBox.x0 || x > _wreckBox.x1 || z < _wreckBox.z0 || z > _wreckBox.z1)) return null;
    const key = Math.round(x * 10) + ',' + Math.round(z * 10);
    if (key === _wtLastKey) return _wtLastVal;
    let v = _wreckTopCache.get(key);
    if (v === undefined) {
      v = wreckRayTopRaw(x, z);
      if (_wreckTopCache.size > 24000) _wreckTopCache.clear();
      _wreckTopCache.set(key, v);
    }
    _wtLastKey = key; _wtLastVal = v;
    return v;
  }
  // 落点精测：不量化（1mm 记忆），仅在真正落顶/贴顶时调用（每帧最多 1 次真实射线 ≈0.6ms，静止时为 0）
  function wreckTopExact(x, z) {
    if (!ensureWreckRoot()) return null;
    const key = Math.round(x * 1000) + ',' + Math.round(z * 1000);
    if (key === _wtExKey) return _wtExVal;
    const v = wreckRayTopRaw(x, z);
    _wtExKey = key; _wtExVal = v;
    return v;
  }
  // 鱼心所在沉船柱格的可见船体顶（不在柱格内 → null）。俯冲（vy<0）时用：正下方有落顶面 → 忽略桅/桁/栏杆的横向推出（只做垂直修正）
  // 俯冲（vy<0）时鱼心正下方可见船体顶（不在沉船包围盒内 → null，O(1) 粗筛）
  function wreckRayAt(o) {
    if (o.vy === undefined || !(o.vy < -1e-4)) return null;
    if (_wreckBox && (o.x < _wreckBox.x0 || o.x > _wreckBox.x1 || o.z < _wreckBox.z0 || o.z > _wreckBox.z1)) return null;
    return wreckTopAt(o.x, o.z);
  }
  // fixqa5 R4-01：贴顶判据 —— 旧版只认「落点 1.5m 内 + 水平速 <0.8」（沉船旧 5 点成立；旧 5 点外 17 落点中 10 个被 0.9m/帧 横推 1.4–12.9m，受击/离开落点 >1.5m 也恢复横推滑坡）。
  //   沉船顶改用真实可见船顶：鱼腹在 wreckTopAt(x,z) ±0.3m 内 + 垂直速度 ≤0 + 近 0.2s 未主动游走（平移输入）→ 贴顶（不依赖落点）。
  //   贴顶/俯冲后 1s 内（topHold）沉船层一律不做水平推出（受击击退、主动游走离开、滑落都不再恢复传送带）；solidPenAt 同口径跳过沉船层。
  //   礁石/硬珊瑚（_landHs）与 NPC 仍走原落点判据（1.5m / 0.8m/s / hs 凸包 6cm）。
  const WRECK_TOP_TOL = 0.3, PERCH_SWIM_HOLD = 0.2, TOP_GRACE_T = 1.0;
  function wreckTopNow(o, halfH) {
    const wty = wreckTopExact(o.x, o.z);   // R4-04/R4-01：贴顶判据用不量化精确射线（1mm 记忆；0.1m 网格在洞缘/台阶会把邻点值当本点 → 误判非贴顶 → 恢复横推）
    if (wty === null) return false;
    const hh = halfH !== undefined ? halfH : (o._landH || 0);
    const d = (o.y - hh) - wty;
    return d >= -WRECK_TOP_TOL && d <= WRECK_TOP_TOL && (o.vy || 0) <= 1e-3;
  }
  // fixqa5 R4-01：贴顶时刻刷新 —— ① 在可见船顶；② 或贴顶后 6s 内被击退/抬起、滞留在沉船上方且未主动游走、几乎静止（受击后悬停被宽胶囊横推滑走 → 继续按贴顶不横推，直到再主动游走 1s 后恢复）。
  const TOP_REST_T = 6.0;
  function topHoldRefresh(o) {
    if (wreckTopNow(o, playerHalfH())) return true;
    if (o._topT === undefined || (T - o._topT) >= TOP_REST_T) return false;
    if ((o._swimT || -1e9) > T - PERCH_SWIM_HOLD) return false;
    if (Math.hypot(o.vx || 0, o.vy || 0, o.vz || 0) >= 1.0) return false;
    return wreckTopAt(o.x, o.z) !== null;
  }
  function perchedNow(o, halfH) {
    const hh = halfH !== undefined ? halfH : (o._landH || 0);
    if (o === player && wreckTopNow(o, hh) && !((o._swimT || -1e9) > T - PERCH_SWIM_HOLD)) return true;   // R4-01：真实船顶（近帧未主动游走）
    if (o._landY === undefined) return false;
    if (Math.hypot(o.vx || 0, o.vz || 0) >= 0.8) return false;
    const gap = o.y - (o._landH || 0) - o._landY;
    if (!(gap > -0.6 && gap < 0.25)) return false;
    if (o._landX !== undefined && Math.hypot(o.x - o._landX, o.z - o._landZ) > 1.5) return false;   // 离开落点 1.5m 外不再算贴顶
    if (o._landHs) {   // 礁石/硬珊瑚：鱼心滑出落顶层支撑凸包（>6cm）即不再算贴顶（继续普通碰撞，俯冲/滑落不残留尖端穿透）
      const dx = o.x - o._landLx, dz = o.z - o._landLz;
      let best = -1e30;
      for (let k = 0; k < HSN; k++) { const d = dx * _hsC[k] + dz * _hsS[k] - o._landHs[k]; if (d > best) best = d; }
      if (best > 0.06) return false;
    }
    return true;
  }
  function pushShape(Lx, Lz, Lr, hs, o, rad, offx, offz) {
    const g = shapeGap(o.x + (offx || 0), o.z + (offz || 0), Lx, Lz, Lr, hs, rad);
    if (g >= 0) return false;
    const push = -g, nx = _hsNx, nz = _hsNz;
    fixTake(o, nx * push, 0, nz * push);
    if (o.vx !== undefined) { const vn = o.vx * nx + o.vz * nz; if (vn < 0) { o.vx -= vn * nx; o.vz -= vn * nz; } }
    o._hitNx = nx; o._hitNz = nz;
    o._hnX = (o._hnX || 0) + nx; o._hnZ = (o._hnZ || 0) + nz;
    return true;
  }
  function pushOutSolid(s, o, bodyR, halfH, hx, hz, tipLen, tipR, sinT) {
    let hit = false;
    const hasTip = tipLen > 0, sy = sinT || 0, cs = Math.sqrt(Math.max(0, 1 - sy * sy));
    const layers = (s.layers && s.layers.length) ? s.layers : null;
    // fixqa4 A-03/R3-02：沉船体素柱 —— 落顶只在「鱼心所在柱格」内（|dx|,|dz| ≤ 0.52m，真实接触；旧版包络圆 Lr+bodyR 半径 2.0–3.8m 会取邻柱最高 top）
    //   且俯冲向下 + 鱼腹从上方贴近可见表面（ray 命中 y=ty，鱼腹在 ty 上方 0..reach）；落点 = ty + 半体高 + 0.01。
    //   俯冲期间对沉船各层不做横向推出（只做垂直修正 / 中心真嵌入），否则 8m 下潜途中宽胶囊被 2–3m 外的桅/栏杆/邻柱横推偏位，落到桅顶。
    const wty = bodyR > 0 ? wreckRayAt(o) : null;   // 鱼心正下方可见船体顶（按 xz 缓存 + 包围盒粗筛）
    if (s.wreck && !s.far && (o.vy || 0) < -1e-4) {
      const dxw = o.x - s.x, dzw = o.z - s.z;
      if (dxw > -0.52 && dxw < 0.52 && dzw > -0.52 && dzw < 0.52) {   // 落顶只在鱼心所在柱格（真实接触，≤0.52L）
        // fixqa5 R4-04：落点 y 用不量化的精确射线（1mm 记忆）→ 停稳后鱼腹离可见面 0.01m（旧 0.25m 量化残差 0.10–0.15m）；
        //   用精确值判空/落顶（0.1m 网格缓存靠洞缘时可能把邻点值当本点）
        const wtyL = wreckTopExact(o.x, o.z);
        if (wtyL !== null) {
          const clear = o.y - halfH - wtyL, reach = 0.08 + (-o.vy) * 0.06;   // reach：当帧下落量（dt≤0.05 → 1.2×fall）+ 8cm
          if (clear <= reach && clear >= -0.6) {
            if (Math.abs(clear - 0.01) > 0.001) fixTake(o, 0, wtyL + halfH + 0.01 - o.y, 0);
            o.vy = 0; o._hitTop = true; o._landY = wtyL; o._landH = halfH; o._landX = o.x; o._landZ = o.z; o._landHs = null; hit = true; return hit;
          }
        }
      }
    }
    const perched = perchedNow(o, halfH);
    // fixqa5 R4-01/R4-02：贴顶/俯冲后 1s 内（topHold：受击击退、主动游走离开、滑落都算）沉船层不做任何水平推出 —— 旧版一离开贴顶宽胶囊对邻柱侧推恢复 → 0.9m/帧 传送带。
    const topHold = o === player && o._topT !== undefined && (T - o._topT) < TOP_GRACE_T;
    const wdive = !s.far && wty !== null && (o.y - halfH) >= wty - 0.6;   // 俯冲落顶途中：鱼腹在正下方可见面之上
    const one = (Lx, Lz, Lr, Ly0, Ly1, topLayer, hs) => {   // 实体层/单圆柱统一处理
      let tipV = false;
      if (perched) {
        // 贴顶：只允许垂直修正（落顶层落顶分支在上面）。
        if (topLayer && !s.wreck && o.y >= Ly1 && o.vy !== undefined && o.vy < -1e-4 && !s.far) {
          const _dxT = o.x - Lx, _dzT = o.z - Lz;
          const _rrT = hs ? Lr + bodyR : Lr;   // fixqa4：无 hs 的单层（晶体/环境珊瑚）= Lr，不再 +bodyR；hs 分层礁石/硬珊瑚保持 Lr+bodyR（WORLD-010 俯冲路径口径）
          const _clrT = o.y - halfH - Ly1, _rchT = 0.08 + (-o.vy) * 0.06;   // fixqa5 R4-01：只在鱼腹贴近层顶才停靠（与下面非贴顶分支同口径）
          if (_clrT <= _rchT && _clrT >= -0.6 && _dxT * _dxT + _dzT * _dzT < _rrT * _rrT) {
            fixTake(o, 0, Ly1 + halfH + 0.01 - o.y, 0);
            o.vy = 0; o._hitTop = true; o._landY = Ly1; o._landH = halfH; o._landX = o.x; o._landZ = o.z; o._landHs = hs || null; o._landLx = Lx; o._landLz = Lz; hit = true; return;
          }
        }
        return;   // 贴顶：只允许垂直修正（落顶层落顶已做）；不做任何水平推出（R3-01：静止按住 E 不再被宽胶囊/邻柱横推）
      }
      if (topHold && !s.far) {
        // fixqa5 R4-01/R4-02：贴顶/俯冲后 1s 内不做水平推出（位置/速度都不动 → 不再被 0.9m/帧 传送带推走）：
        //   沉船层直接返回（上方落顶分支仍生效）；非沉船层只保留「从上方贴近层顶」的垂直落顶，其余不横推（否则甲板旁晶体/礁石侧推让鱼离开时斜飘 1m）。
        if (!s.wreck && topLayer && o.y >= Ly1 && o.vy !== undefined && o.vy < -1e-4) {
          const _dxG = o.x - Lx, _dzG = o.z - Lz, _rrG = hs ? Lr + bodyR : Lr;
          const _clrG = o.y - halfH - Ly1, _rchG = 0.08 + (-o.vy) * 0.06;
          if (_clrG <= _rchG && _clrG >= -0.6 && _dxG * _dxG + _dzG * _dzG < _rrG * _rrG) {
            fixTake(o, 0, Ly1 + halfH + 0.01 - o.y, 0);
            o.vy = 0; o._hitTop = true; o._landY = Ly1; o._landH = halfH; o._landX = o.x; o._landZ = o.z; o._landHs = hs || null; o._landLx = Lx; o._landLz = Lz; hit = true;
          }
        }
        return;
      }
      if (wdive) {   // 俯冲落顶途中：沉船层一律不做横向推出（只由上面的落顶分支做垂直修正）；非沉船层仅在鱼心不在其正上方（超出 Lr）时忽略（宽胶囊侧向重叠不算），中心在其上仍按普通碰撞/落顶
        if (s.wreck) return;
        const ddx = o.x - Lx, ddz = o.z - Lz, rr = Lr + 0.05;
        if (ddx * ddx + ddz * ddz > rr * rr) return;
      }
      if (hasTip) {
        const ny = o.y + sy * tipLen, ty = o.y - sy * tipLen;
        tipV = !(ny - tipR >= Ly1 || ny + tipR <= Ly0) || !(ty - tipR >= Ly1 || ty + tipR <= Ly0);
        if (tipV && pushTipOut(Lx, Lz, Lr, hs, o, hx, hz, tipLen, tipR, sy, Ly0, Ly1)) hit = true;
      }
      const bodyV = !(o.y - halfH >= Ly1 || o.y + halfH <= Ly0);   // 身体完全高于/低于该层 → 不碰（高于石顶可越过）
      if (!bodyV || !(bodyR > 0)) return;
      if (topLayer && !s.wreck && o.y >= Ly1 && o.vy !== undefined && o.vy < -1e-4) {   // 从上方俯冲（向下速度）到石顶：抬到顶面以上可停在石顶；水平/上浮则按侧面推出
        // stk1：仅当鱼体中心真的在该层水平范围内（centroid 距 < Lr + bodyR）才停靠，且 far 远景剪影（r 10~11m 巨型平顶）一律不停靠。
        //   旧版无水平判断：同一 24m 网格里任何顶层顶面低于当前高度的圆柱都会把鱼「放」到它顶上（o.y = Ly1+halfH，瞬移 + vy=0），
        //   c6 实游在 z=-9 一带被 far 剪影放到 10.2m 悬空平面上再也下不来（到点 0/15、离沙 13.5m）。+0.01 余量避免停在层顶时被量到贴顶穿透。
        // fixqa3：顶停靠保持原口径（包络圆 Lr + bodyR 内即可停；A-03 实测会停在可见甲板/邻格顶上方 ≤0.6m 的层顶，不再悬空 1.5–4m）。
        //   若改成 hs 凸包严格包含，大头鱼俯冲时鼻尖先顶到下层船壳被横推 → 滑离甲板落进舱底；故不改。
        // fixqa5 R4-01：只在鱼腹贴近层顶（clear ∈ [−0.6, 0.08+(−vy)·0.06]，与沉船落顶同口径）才停靠 —— 旧版 o.y≥Ly1 即从任意高度把包络圆内的鱼吸到层顶：
        //   沉船甲板 (34,47) 下方 (35.12,44.55) 分层礁石顶 −4.0（包络 +bodyR 5.55m 覆盖该点）把 s26 从 y≈0.4 一帧帧吸到 −1.0（甲板下 1m），随后被该礁石横推 3.5m 台阶滑走。
        const _dxT = o.x - Lx, _dzT = o.z - Lz;
        const _rrT = hs ? Lr + bodyR : Lr;   // fixqa4 A-03：无 hs 单层（晶体/环境珊瑚）= Lr（旧版 +bodyR 让 4m 外晶体接住甲板上的鱼）；hs 分层礁石保持 Lr+bodyR
        const _clrT = o.y - halfH - Ly1, _rchT = 0.08 + (-o.vy) * 0.06;
        if (!s.far && _clrT <= _rchT && _clrT >= -0.6 && _dxT * _dxT + _dzT * _dzT < _rrT * _rrT) {
          // fixqa3 R2-02：落顶净空只用半体高（旧版按俯仰 tipLow 抬高落点：深俯冲 10m 鱼 tipLow≈5.7m → 落点被抬到石顶上方 5.7m，按住 E 在 1.09↔3.81 无限弹跳）
          // fixqa3 R2-01：落顶位移同样记入每帧总位移预算（超出部分下一帧继续贴顶）
          fixTake(o, 0, Ly1 + halfH + 0.01 - o.y, 0);
          o.vy = 0; o._hitTop = true; o._landY = Ly1; o._landH = halfH; o._landX = o.x; o._landZ = o.z; o._landHs = hs || null; o._landLx = Lx; o._landLz = Lz; hit = true; return;
        }
      }
      for (let k = 0; k < BODY_PROFILE.length; k++) {
        const u = BODY_PROFILE[k][0], rk = bodyR * BODY_PROFILE[k][1];
        if (u === 0) { if (pushShape(Lx, Lz, Lr, hs, o, rk, 0, 0)) hit = true; continue; }
        for (let sg = -1; sg <= 1; sg += 2) {
          const off = sg * u * tipLen * cs;
          if (pushShape(Lx, Lz, Lr, hs, o, rk, hx * off, hz * off)) hit = true;
        }
      }
    };
    if (layers) {
      for (let k = 0; k < layers.length; k++) {
        const L = layers[k];
        one(L.x, L.z, L.r, L.y0, L.y1, k === layers.length - 1, L.hs);
      }
    } else {
      const y0 = s.y0 !== undefined ? s.y0 : -1e9, y1 = s.top !== undefined ? s.top : 1e9;
      one(s.x, s.z, s.r, y0, y1, true, s.hs);
    }
    return hit;
  }
  function solidBodyHalfH(f) {
    const sc = (f && f.scale) || 1;
    const h = (f && f.parts && f.parts.H) ? f.parts.H : ((f && f.len) || 1) * 0.4;
    return h * 0.5 * sc;
  }
  // 迭代推出：最多 6 轮（v8.2：硬质珊瑚让礁石密度升高，3 轮在密集珊瑚丛里对大鱼不够 → 6 轮；无命中提前结束）
  // v5.10 子步防隧穿：冲刺（2.15× 速度）在低帧率 dt=0.05 下单帧位移可达 ~1.0m，一步从石缘跨过薄层/细顶会被推到另一侧。
  //   本帧位移 > 0.6m（且 ≤ 8m，超过视为传送/瞬移不重放）时按 ≤0.6m 拆 2~4 步，从上一位置逐段前进并每段推出。
  //   prev 由调用方给（玩家=积分前位置；NPC=fishSys.update 前快照）→ 测试/重置里的瞬移不会被当成高速运动。
  const SOLID_SUBSTEP = 0.6, SOLID_SUBMAX = 4, SOLID_REPLAY_MAX = 8;
  // 只读穿透深度（用于异形缝隙兜底搜索）：与 pushOutSolid 同口径（沿航向圆链 BODY_PROFILE + 鼻/尾端点）
  function solidPenAt(o, bodyR, halfH, hx, hz, tipLen, tipR, sinT) {
    let mp = 0;
    const sy = sinT || 0, cs = Math.sqrt(Math.max(0, 1 - sy * sy));
    const perched = perchedNow(o, halfH);   // fixqa4 A-03/R2-01：贴顶时宽体胶囊 vs 桅/栏杆/晶体的横向重叠不算穿透（只认中心真嵌入，与 pushOutSolid 同口径）
    const topHold = o === player && o._topT !== undefined && (T - o._topT) < TOP_GRACE_T;   // fixqa5 R4-01：贴顶后 1s 内沉船层不计穿透（不触发 escape/wedge 横推）
    const near = collectNearSolids(o.x, o.z, bodyR);
    for (let i = 0; i < near.length; i++) {
      const s = near[i], Ls = (s.layers && s.layers.length) ? s.layers : [{ x: s.x, z: s.z, y0: (s.y0 !== undefined ? s.y0 : -1e9), y1: (s.top !== undefined ? s.top : 1e9), r: s.r, hs: s.hs }];
      if (topHold && !s.far) continue;   // fixqa5 R4-01/R4-02：贴顶后 1s 内任何固体都不计穿透（不触发 escapeSolids/wedge 横推/脱困；等 topHold 结束自然恢复）
      const wdy = (!perched && !s.far) ? wreckRayAt(o) : null;
      const wd = wdy !== null && (o.y - halfH) >= wdy - 0.6;
      for (let k = 0; k < Ls.length; k++) {
        const L = Ls[k];
        if (perched && !s.far) {
          // fixqa5 R4-01：沉船贴顶 = 鱼心在可见船顶表面（贴顶判据已用 ±0.3m 真实船顶射线）；体素柱凸包在 1m 格角会把邻柱高阶高估到鱼心 →「中心嵌入」是假阳性
          //   （曾触发 escapeSolids 把贴顶的鱼 0.9m/步拖走：(34,47) 落顶后被 3.5m 滑到 (34.98,50.33)）。贴顶态沉船层不做穿透判定。
          if (s.wreck && o === player) continue;
          if (!(L.hs && L.y1 > (o._landY === undefined ? -1e9 : o._landY) + 0.3)) continue;
          let best = -1e30;
          const ddx = o.x - L.x, ddz = o.z - L.z;
          for (let q = 0; q < HSN; q++) { const d = ddx * _hsC[q] + ddz * _hsS[q] - L.hs[q]; if (d > best) best = d; }
          if (-best > mp) mp = -best;
          continue;
        }
        if (wd) {   // 俯冲落顶途中：沉船层不计穿透；非沉船层中心不在其正上方时不计（与 pushOutSolid 的 wdive 同口径）
          if (s.wreck) continue;
          const ddx = o.x - L.x, ddz = o.z - L.z, rr = L.r + 0.05;
          if (ddx * ddx + ddz * ddz > rr * rr) continue;
        }
        const bodyV = !(o.y - halfH >= L.y1 || o.y + halfH <= L.y0);
        if (bodyV && bodyR > 0) {
          for (let q = 0; q < BODY_PROFILE.length; q++) {
            const u = BODY_PROFILE[q][0], rad = bodyR * BODY_PROFILE[q][1];
            if (u === 0) { const g = shapeGap(o.x, o.z, L.x, L.z, L.r, L.hs, rad); if (-g > mp) mp = -g; continue; }
            for (let sg = -1; sg <= 1; sg += 2) {
              const off = sg * u * tipLen * cs;
              const g = shapeGap(o.x + hx * off, o.z + hz * off, L.x, L.z, L.r, L.hs, rad); if (-g > mp) mp = -g;
            }
          }
        }
        if (tipLen > 0) {
          for (let sg = -1; sg <= 1; sg += 2) {
            const ty = o.y + sg * sy * tipLen;
            if (ty - tipR >= L.y1 || ty + tipR <= L.y0) continue;
            const g = shapeGap(o.x + hx * cs * tipLen * sg, o.z + hz * cs * tipLen * sg, L.x, L.z, L.r, L.hs, tipR); if (-g > mp) mp = -g;
          }
        }
      }
    }
    return mp;
  }
  // v8.2 缝隙兜底：大个体（stage14+ 体长 9~11m，碰撞球半径 4.2~5m）在两根礁柱/珊瑚之间会被径向推出 A→B 来回弹（间距比鱼体直径窄 0.2m），
  //   6~10 轮径向迭代卡在 0.02~0.1m 残留穿透。这里在常规推出后仍有余量时，沿 24 个方向 + 向上逐小步找「总穿透最小」的落点（切线滑出窄缝/爬顶），
  //   只移动刚好够的小步（≤1m/轮，共 ≤8 轮），不改变正常非卡住路径。
  const _penTry = { x: 0, y: 0, z: 0 };
  // fixqa A-04：escapeSolids「向上越层顶」单帧抬升限速 ≤ FIX_STEP —— 旧版 y = Ly1 + halfH 一帧可抬 10.8m 上礁顶（非玩家操作）；
  //   水平候选保持 v8.2 语义（WORLD-010 逐块 sweep 依赖它在同一帧解出深/浅缝隙残余，容差 0.08m）；垂直抬升超过 0.6m/帧时不做该候选。
  const FIX_STEP = 0.6;
  // fixqa3 A-04/R2-01/R2-02/R2-05：位置修正统一入口 —— pushOutSolid 侧推/落顶、escapeSolids 候选、wedge 脱困都经 fixTake 改坐标；
  //   解算器本身保持 v8.2 全量推出（接触精度/多轮收敛不变），帧末在 updatePlayer 里对「积分后位置→解算结果」的净修正向量统一限速
  //   （min(1.0m, max(0.6m, 0.35L))，满足 ≤max(0.6,0.35L) 口径）；超出部分不丢弃，残余穿透下一帧继续解算（跨帧累加）。
  function fixTake(o, dx, dy, dz) { o.x += dx; o.y += dy; o.z += dz; return true; }
  function escapeSolids(o, bodyR, halfH, hx, hz, tipLen, tipR, sinT, nHit) {
    for (let it = 0; it < 14; it++) {
      const cur = solidPenAt(o, bodyR, halfH, hx, hz, tipLen, tipR, sinT);
      if (cur <= 0.004) return;
      const step = Math.min(1.0, Math.max(0.18, cur + 0.06));
      let bx = o.x, by = o.y, bz = o.z, bp = cur;
      _penTry.y = o.y;
      for (let a = 0; a < 24; a++) {
        const ang = a * Math.PI / 12, cx = Math.cos(ang), cz = Math.sin(ang);
        for (let d = 0; d < 5; d++) {
          // c5：两柱重叠的楔形口袋内小步无更优落点 → 再试 0.6 / 1.0 / 1.6m 外侧落点，避免 cm 级残留
          const rr = d === 0 ? step : d === 1 ? step * 1.9 : d === 2 ? Math.max(0.6, step * 3) : d === 3 ? Math.max(1.0, step * 5) : Math.max(1.6, step * 8);
          _penTry.x = o.x + cx * rr; _penTry.z = o.z + cz * rr;
          const p = solidPenAt(_penTry, bodyR, halfH, hx, hz, tipLen, tipR, sinT);
          if (p < bp) { bp = p; bx = _penTry.x; bz = _penTry.z; }
        }
      }
      {   // 向上越过当前压住的层顶（大个体从礁柱/珊瑚上方过去）
        let top = -1e9;
        const near = collectNearSolids(o.x, o.z, bodyR);
        for (let i = 0; i < near.length; i++) {
          const s = near[i], Ls = (s.layers && s.layers.length) ? s.layers : [{ x: s.x, z: s.z, y0: (s.y0 !== undefined ? s.y0 : -1e9), y1: (s.top !== undefined ? s.top : 1e9), r: s.r }];
          for (let k = 0; k < Ls.length; k++) {
            const L = Ls[k];
            if (o.y - halfH >= L.y1 || o.y + halfH <= L.y0) continue;
            // stk1：仅当本帧被 ≥2 个碰撞体同时阻挡（夹缝/楔形口袋：大个体被两侧石/珊瑚夹住，鼻尖也压着）才允许按胶囊鼻尖 reach（+tipLen）向上越层顶；
            //   单一石头（c6 实游下潜撞石，1 个 solid）只按 v8.2 身体半径判 —— 否则鼻尖一碰石就被抬到石顶：c6 实游到点 0/15、离沙 13.5m 下不来。
            //   远景剪影（s.far）巨型圆柱（r 10~11m / top 9.5~11m）始终禁止爬顶。
            const reach = L.r + bodyR + (nHit >= 2 ? tipLen : 0) + 0.05;
            if (!s.far && Math.hypot(o.x - L.x, o.z - L.z) < reach && L.y1 > top) top = L.y1;
          }
        }
        // fixqa3 A-04/R2-05：向上越层顶仍限 ≤FIX_STEP=0.6m/帧、且去掉旧版 cur>0.12 分支（曾一帧 +3.02m 直升礁顶）；净修正限速在帧末统一做
        if (top > -1e8 && top + halfH + 0.02 - o.y <= FIX_STEP) {
          _penTry.x = o.x; _penTry.z = o.z; _penTry.y = top + halfH + 0.02;
          const p = solidPenAt(_penTry, bodyR, halfH, hx, hz, tipLen, tipR, sinT);
          if (p < bp - 0.02) { bp = p; bx = _penTry.x; by = _penTry.y; bz = _penTry.z; }
        }
      }
      if (bp >= cur - 0.002) return;
      fixTake(o, bx - o.x, by - o.y, bz - o.z);
    }
  }
  // stk1：楔形卡死脱困 —— 本帧被 ≥2 个碰撞体同时阻挡且迭代后仍重叠 / 位移几乎为 0 时：
  //   沿接触法线合成方向（推离方向）为主方向，16 方向 × 3 距 螺旋搜索 R=1.0L 内最近自由点（穿透 ≤0.004）；
  //   找到 → 朝它平滑平移（每帧 ≤0.15L，不瞬移）后再常规推出收敛；找不到 → 沿来路回退到上一帧位置（真窄/被围）。
  const WEDGE_R = 1.0, WEDGE_MAXSTEP = 0.15;
  function wedgeEscape(o, bodyR, halfH, hx, hz, tipLen, tipR, sinT, px, py, pz) {
    const L = tipLen * 2, R = WEDGE_R * L;
    const cur = solidPenAt(o, bodyR, halfH, hx, hz, tipLen, tipR, sinT);
    let a0 = Math.atan2(o._hnZ || 0, o._hnX || 0);
    if (!o._hnX && !o._hnZ) a0 = Math.atan2(o._hitNz || 0, o._hitNx || 1);
    let bx = 0, bz = 0, bd = 0, free = false, mbx = 0, mbz = 0, mbd = 0, mbp = 1e9;
    // stk1：3 档距离太粗（R/3=3.4m 对 0.18m 的鼻/肩接触太远）→ 0.1/0.2/0.35/0.5/0.75/1.0 L 逐档找最近自由点
    const dists = [R * 0.1, R * 0.2, R * 0.35, R * 0.5, R * 0.75, R];
    for (let di = 0; di < dists.length && !free; di++) {
      const rr = dists[di];
      for (let k = 0; k < 16; k++) {
        const sg = (k & 1) ? 1 : -1, ang = a0 + sg * Math.ceil(k / 2) * Math.PI / 8;
        const cx = o.x + Math.cos(ang) * rr, cz = o.z + Math.sin(ang) * rr;
        _penTry.x = cx; _penTry.y = o.y; _penTry.z = cz;
        const pp = solidPenAt(_penTry, bodyR, halfH, hx, hz, tipLen, tipR, sinT);
        if (pp <= 0.004) { bx = cx; bz = cz; bd = rr; free = true; break; }
        if (pp < mbp) { mbp = pp; mbx = cx; mbz = cz; mbd = rr; }   // 无自由点时的最好落点（最不重叠）
      }
    }
    if (!free) {
      if (mbp < cur - 0.01) { bx = mbx; bz = mbz; bd = mbd; }   // stk1：真窄口袋也被围死时，朝「最不重叠」探查点挪 —— 旧版直接回退上一帧（本身也穿透）→ 永远卡在残余穿透
      else {                                       // 真窄：回退到上一帧位置
        if (px !== undefined) { o.x = px; o.y = py; o.z = pz; o._wedgeBack = (o._wedgeBack || 0) + 1; }
        return false;
      }
    }
    const dx = bx - o.x, dz = bz - o.z, dd = Math.hypot(dx, dz) || 1;
    const st = Math.min(dd, WEDGE_MAXSTEP * L);
    const ox = o.x, oz = o.z;
    fixTake(o, dx / dd * st, 0, dz / dd * st);
    _penTry.x = o.x; _penTry.y = o.y; _penTry.z = o.z;
    if (solidPenAt(_penTry, bodyR, halfH, hx, hz, tipLen, tipR, sinT) > cur + 0.01) { o.x = ox; o.z = oz; }   // 别推得更糟
    o._wedgeN = (o._wedgeN || 0) + 1;
    return true;
  }
  function resolveEntitySolids(o, bodyR, halfH, px, py, pz, hx, hz, tipLen, tipR, sinT) {
    let any = false, steps = 1;
    const tx = o.x, ty = o.y, tz = o.z;
    const hitIds = [];
    o._hnX = 0; o._hnZ = 0;
    if (px !== undefined) {
      const mx = tx - px, my = ty - py, mz = tz - pz;
      const dist = Math.sqrt(mx * mx + my * my + mz * mz);
      if (dist > SOLID_SUBSTEP && dist <= SOLID_REPLAY_MAX) steps = Math.min(SOLID_SUBMAX, Math.ceil(dist / SOLID_SUBSTEP));
    }
    const passAll = () => {
      let moved = false;
      const near = collectNearSolids(o.x, o.z, bodyR);
      for (let i = 0; i < near.length; i++) {
        if (pushOutSolid(near[i], o, bodyR, halfH, hx, hz, tipLen, tipR, sinT)) {
          moved = true; any = true;
          if (hitIds.length < 8 && hitIds.indexOf(near[i]) < 0) hitIds.push(near[i]);
        }
      }
      return moved;
    };
    if (steps > 1) {
      const ss = window.__solSub || (window.__solSub = { n: 0, maxSteps: 1 });   // 调试：子步触发计数（探针验证 dash 真的走了子步）
      ss.n++; if (steps > ss.maxSteps) ss.maxSteps = steps;
      const dx = (tx - px) / steps, dy = (ty - py) / steps, dz = (tz - pz) / steps;
      o.x = px; o.y = py; o.z = pz;
      for (let st = 1; st <= steps; st++) {
        o.x += dx; o.y += dy; o.z += dz;              // 从上一子步解算后的位置继续前进（被推出后不会重置回石内）
        for (let pass = 0; pass < 14; pass++) if (!passAll()) break;
      }
    } else {
      for (let pass = 0; pass < 14; pass++) if (!passAll()) break;
    }
    if (any && bodyR > 0) {
      escapeSolids(o, bodyR, halfH, hx, hz, tipLen, tipR, sinT, hitIds.length);   // 仅鱼体解算（tip-only 复检 bodyR=0 不做缝隙搜索，避免把中心拖进石）
      for (let pass = 0; pass < 8; pass++) if (!passAll()) break;  // c5：缝隙兜底后再常规推出 8 轮（交替投影收敛尾差）
      // stk1：防卡 wedge escape —— ≥2 个碰撞体同时阻挡 且（迭代后仍重叠 或 本帧位移 < 意图 25%）
      if (hitIds.length >= 2) {
        const rem = solidPenAt(o, bodyR, halfH, hx, hz, tipLen, tipR, sinT);
        const intend = px !== undefined ? Math.hypot(tx - px, tz - pz) : 0;
        const actual = Math.hypot(o.x - tx, o.z - tz);
        const stalled = intend > 0.04 && actual < 0.25 * intend;
        if (rem > 0.006 || stalled) {
          if (wedgeEscape(o, bodyR, halfH, hx, hz, tipLen, tipR, sinT, px, py, pz)) {
            for (let pass = 0; pass < 8; pass++) if (!passAll()) break;
          }
        }
      }
    }
    return any;
  }
  // ---------- c5 测试钩子：逐石全量扫掠（仅测试调用，不参与正常帧循环） ----------
  // 与 updatePlayer 同一套：积分子步/俯仰 tilt/渲染朝向摆头 0.07/鼻尾端点球（0.04L）/resolveEntitySolids（含 escapeSolids 兜底）。
  // 每步用独立几何公式测量「目标保守圆柱 vs 鱼体中心球+半高 / 渲染鼻尾端点」的最大穿透与最小间隙，
  // 并带回最接近石面的中心/鼻/尾采样点（供真实三角网格 point-in-mesh 判定）。
  const _c5e = new THREE.Euler(), _c5v = new THREE.Vector3();
  window.__c5Sweep = function (cfg) {
    const L = player.len || 2, pr = L * 0.30, hh = playerHalfH();
    const tr = Math.max(0.05, L * 0.12), tipLen = L * 0.5;
    const dt = cfg.dt || 1 / 60, steps = cfg.steps || 30;
    const o = { x: cfg.x, y: cfg.y, z: cfg.z, vx: cfg.vx || 0, vy: cfg.vy || 0, vz: cfg.vz || 0,
      tilt: cfg.lockTilt !== undefined ? cfg.lockTilt : (cfg.tilt || 0) };
    let yaw = cfg.yaw || 0;
    const s = (cfg.target >= 0 && solids[cfg.target]) ? solids[cfg.target] : null;
    const sL = s ? ((s.layers && s.layers.length) ? s.layers : [{ x: s.x, z: s.z, y0: (s.y0 !== undefined ? s.y0 : -1e9), y1: (s.top !== undefined ? s.top : 1e9), r: s.r }]) : null;
    const sub0 = (window.__solSub && window.__solSub.n) || 0;
    let maxBody = 0, maxTip = 0, minGap = 1e9, maxAny = 0;
    let wC = null, wN = null, wT = null;
    const track = cfg.track ? [] : null;   // stk1：可选轨迹采样（每步 [x,y,z]，供邻石缝探针）
    const bodyAt = (x, y, z, bhx, bhz) => {   // stk1：与碰撞同口径的圆链（中心 + 肩 0.25/0.5/0.75 tipLen）
      let pen = 0, gap = 1e9;
      const csb = Math.sqrt(Math.max(0, 1 - Math.sin(o.tilt) * Math.sin(o.tilt)));
      for (let k = 0; k < sL.length; k++) {
        const q = sL[k];
        if (y - hh >= q.y1 || y + hh <= q.y0) continue;
        for (let c = 0; c < BODY_PROFILE.length; c++) {
          const u = BODY_PROFILE[c][0], rad = pr * BODY_PROFILE[c][1];
          const n = u === 0 ? 1 : 2;
          for (let sgn = 0; sgn < n; sgn++) {
            const off = u === 0 ? 0 : (sgn ? 1 : -1) * u * tipLen * csb;
            const g = shapeGap(x + bhx * off, z + bhz * off, q.x, q.z, q.r, q.hs, rad);
            if (-g > pen) pen = -g; if (g < gap) gap = g;
          }
        }
      }
      return { pen: pen, gap: gap };
    };
    const ptAt = (x, y, z, rad) => {
      let pen = 0, gap = 1e9;
      for (let k = 0; k < sL.length; k++) {
        const q = sL[k];
        if (y + rad <= q.y0 || y - rad >= q.y1) continue;
        const g = shapeGap(x, z, q.x, q.z, q.r, q.hs, rad);
        if (-g > pen) pen = -g; if (g < gap) gap = g;
      }
      return { pen: pen, gap: gap };
    };
    for (let it = 0; it < steps; it++) {
      if (cfg.spin) yaw += cfg.spin * dt;
      if (cfg.lockTilt === undefined) {
        const ht = Math.hypot(o.vx, o.vz);
        const tt = clamp(Math.atan2(o.vy, Math.max(1.4, ht)), -0.95, 0.95);
        o.tilt += (tt - o.tilt) * Math.min(1, dt * 9);
      }
      const px = o.x, py = o.y, pz = o.z;
      o.x += o.vx * dt; o.y += o.vy * dt; o.z += o.vz * dt;
      if (cfg.floor !== false) { const fl = playerMinY(o.x, o.z); if (o.y < fl) { o.y = fl; if (o.vy < 0) o.vy = 0; } }
      const hx = Math.cos(yaw), hz = -Math.sin(yaw), sy = Math.sin(o.tilt);
      resolveEntitySolids(o, pr, hh, px, py, pz, hx, hz, tipLen, tr, sy);
      const tyaw = yaw + Math.sin((cfg.sway || 0) + it * 0.41) * 0.07;
      resolveEntitySolids(o, pr, hh, undefined, undefined, undefined, Math.cos(tyaw), -Math.sin(tyaw), tipLen, tr, sy);
      if (cfg.any) { const ap = solidPenAt(o, pr, hh, Math.cos(tyaw), -Math.sin(tyaw), tipLen, tr, sy); if (ap > maxAny) maxAny = ap; }
      if (track && (it & 1) === 0) track.push(+o.x.toFixed(3), +o.y.toFixed(3), +o.z.toFixed(3));
      if (s) {
        const b = bodyAt(o.x, o.y, o.z, Math.cos(tyaw), -Math.sin(tyaw));
        if (b.pen > maxBody) maxBody = b.pen;
        if (b.gap < minGap) minGap = b.gap;
        if (!wC || b.gap < wC.gap) wC = { x: o.x, y: o.y, z: o.z, gap: b.gap, pen: b.pen };
        let stepTip = 0;
        for (let sg = -1; sg <= 1; sg += 2) {
          _c5e.set(0, tyaw, o.tilt, 'XYZ');
          _c5v.set(sg * tipLen, 0, 0).applyEuler(_c5e);
          const tx = o.x + _c5v.x, ty = o.y + _c5v.y, tz = o.z + _c5v.z;
          const tp = ptAt(tx, ty, tz, tr);
          if (tp.pen > maxTip) maxTip = tp.pen;
          if (tp.pen > stepTip) stepTip = tp.pen;
          if (tp.gap < minGap) minGap = tp.gap;
          const w = { x: tx, y: ty, z: tz, gap: tp.gap, pen: tp.pen };
          if (sg > 0) { if (!wN || w.gap < wN.gap) wN = w; } else { if (!wT || w.gap < wT.gap) wT = w; }
        }
      }
    }
    return {
      maxBody: +maxBody.toFixed(4), maxTip: +maxTip.toFixed(4), maxTot: +Math.max(maxBody, maxTip).toFixed(4),
      maxAny: +maxAny.toFixed(4),
      minGap: +Math.min(minGap, 9999).toFixed(4),
      nsub: ((window.__solSub && window.__solSub.n) || 0) - sub0,
      end: [+o.x.toFixed(2), +o.y.toFixed(2), +o.z.toFixed(2)],
      wC: wC, wN: wN, wT: wT,
      track: track || undefined,
      wedge: o._wedgeN || 0, wedgeBack: o._wedgeBack || 0
    };
  };
  // v8.2：r7 咬合 lunge 视觉前伸限幅——driveJaw（fish.js）对 root 叠 translateX ≤0.16L（后仰 −0.06L）并叠加顶点着色器头拉伸 ≤0.15L，
  //   逻辑碰撞（±0.5L 端点）通过后渲染鼻尖仍可能伸进石/硬珊瑚（大个体 0.16L≈1.6m）。这里按当前 uBite.x 检查渲染鼻/尾点，
  //   超界就把 uBite.x 按比例收回到刚好不穿（同步 root 位置）→ 动画仍真实，但只在空间够时前扑。
  const _lungeAxis = new THREE.Vector3();
  function tipPointPen(x, y, z, r) {
    let mp = 0;
    for (let i = 0; i < solids.length; i++) {
      const s = solids[i]; if (Math.abs(s.x - x) > r + (s.r || 0) + 4 || Math.abs(s.z - z) > r + (s.r || 0) + 4) continue;
      const Ls = (s.layers && s.layers.length) ? s.layers : [{ x: s.x, z: s.z, y0: (s.y0 !== undefined ? s.y0 : -1e9), y1: (s.top !== undefined ? s.top : 1e9), r: s.r }];
      for (let k = 0; k < Ls.length; k++) {
        const L = Ls[k]; if (y - r >= L.y1 || y + r <= L.y0) continue;
        const p = -shapeGap(x, z, L.x, L.z, L.r, L.hs, r); if (p > mp) mp = p;
      }
    }
    return mp;
  }
  function clampBiteLunge(f, bx, by, bz) {
    if (!f || !f.glb || !f.glb.wave || !f.glb.wave.bite) return;
    const bu = f.glb.wave.bite.value, bx0 = bu.x;
    if (!(Math.abs(bx0) > 1e-3)) return;
    const L = (f.len || 1) * (f.scale || 1), tipR = Math.max(0.05, L * 0.12);
    if (!(L > 1e-3)) return;
    _lungeAxis.set(1, 0, 0).applyQuaternion(f.root.quaternion);
    const penAt = (b) => {
      const off = (b >= 0 ? 0.16 : 0.06) * b * L;
      const nose = 0.5 * L + 0.15 * b * L, tail = -0.5 * L;     // 着色器头拉伸 ≤0.15·b·L（fish.js r7 uBite.x）；尾端不拉伸
      let mp = 0, d;
      d = off + nose; mp = Math.max(mp, tipPointPen(bx + _lungeAxis.x * d, by + _lungeAxis.y * d, bz + _lungeAxis.z * d, tipR));
      d = off + tail; mp = Math.max(mp, tipPointPen(bx + _lungeAxis.x * d, by + _lungeAxis.y * d, bz + _lungeAxis.z * d, tipR));
      return mp;
    };
    if (penAt(bx0) <= 0.002) return;
    let lo = 0, hi = 1;
    for (let it = 0; it < 10; it++) { const mid = (lo + hi) * 0.5; if (penAt(bx0 * mid) <= 0.002) lo = mid; else hi = mid; }
    const nb = bx0 * lo;
    bu.x = nb;
    const o0 = (bx0 >= 0 ? 0.16 : 0.06) * bx0 * L, o1 = (nb >= 0 ? 0.16 : 0.06) * nb * L;
    f.root.position.x += _lungeAxis.x * (o1 - o0);
    f.root.position.y += _lungeAxis.y * (o1 - o0);
    f.root.position.z += _lungeAxis.z * (o1 - o0);
  }
  // ---------- c5 相机防穿石：解析保守圆柱求交 + 可疑区域真实网格 raycast + 位置推出/沙面抬升 ----------
  // 视线：注视点(look) → 相机方向 u。沿视线找最早进入任一保守圆柱（实际半径）的 t，相机距离 = t − 0.4（最小 1.5m）。
  // 可疑近失（线段 2D 最近距 < r+2.2 且高度接近）再做真实网格 raycast 复核（保守圆柱已包住网格，属双保险）。
  // 相机位置若落在任一圆柱 r+0.5 内（3D）→ 水平径向推出；低于沙面+0.3 → 抬升。主循环里「快进慢出」平滑。
  const CAM_COL_PAD = 0.4, CAM_COL_MIN = 1.5, CAM_PUSH_PAD = 0.5, CAM_SAND_MIN = 0.3;
  const _camRay = new THREE.Raycaster();
  const _camO = new THREE.Vector3(), _camD = new THREE.Vector3();
  const _camTmpMesh = new THREE.Mesh();
  const _camMat = new THREE.MeshBasicMaterial({ side: THREE.DoubleSide });
  // stk1：多层圆柱（3~6 层）—— 相机对所有层取最早相交/逐层推出（不再只看 layers[0]）
  function camSolidLayers(s) {
    if (s.layers && s.layers.length) return s.layers;
    return [{ x: s.x, z: s.z, r: s.r, y0: (s.y0 !== undefined ? s.y0 : -1e9), y1: (s.top !== undefined ? s.top : 1e9) }];
  }
  function camSegCylT(ox, oy, oz, ux, uy, uz, maxT, s) {
    const Ls = camSolidLayers(s);
    let best = maxT;
    const a = ux * ux + uz * uz;
    for (let li = 0; li < Ls.length; li++) {
      const L = Ls[li], R = L.r;
      const dx = ox - L.x, dz = oz - L.z;
      let t0, t1;
      if (L.hs) {
        // fixqa4 N-05/R3-03：相机遮挡改用层的 16 向支撑凸包 hs（SAT/半平面裁剪）——旧版用包络圆：hs 碰撞让 stage0 鱼心停在「包络圆内、hs 外」时射线起点在圆内 → tHit=0 → 相机坍缩 0.9m 钉住。
        //   现在允许相机位于包络圆内但 hs 凸包外。起点已在凸包内（鱼/注视点贴着凸包，罕见）的层跳过，交给 camFinalGuard（以鱼心为起点）兜底，避免 tHit=0。
        t0 = -1e9; t1 = 1e9;
        let miss = false;
        for (let k = 0; k < HSN; k++) {
          const nx = _hsC[k], nz = _hsS[k];
          const ua = nx * ux + nz * uz, b = nx * dx + nz * dz - L.hs[k];
          if (ua > 1e-9) { const tk = -b / ua; if (tk < t1) t1 = tk; }
          else if (ua < -1e-9) { const tk = -b / ua; if (tk > t0) t0 = tk; }
          else if (b > 0) { miss = true; break; }
          if (t0 > t1) { miss = true; break; }
        }
        if (miss || t0 <= 0) continue;   // 无交 / 起点在凸包内（跳过）
      } else {
        const b = 2 * (dx * ux + dz * uz), c = dx * dx + dz * dz - R * R;
        if (a > 1e-9) {
          let disc = b * b - 4 * a * c; if (disc < 0) continue;
          disc = Math.sqrt(disc);
          t0 = (-b - disc) / (2 * a); t1 = (-b + disc) / (2 * a);
        } else {
          if (c > 0) continue;
          t0 = -1e9; t1 = 1e9;
        }
      }
      let ty0, ty1;
      if (Math.abs(uy) > 1e-9) {
        ty0 = (L.y0 - oy) / uy; ty1 = (L.y1 - oy) / uy;
        if (ty0 > ty1) { const q = ty0; ty0 = ty1; ty1 = q; }
      } else {
        if (oy < L.y0 || oy > L.y1) continue;
        ty0 = -1e9; ty1 = 1e9;
      }
      const ts = Math.max(t0, ty0, 0), te = Math.min(t1, ty1, best);
      if (te > ts && ts < best) best = ts;
    }
    return best;
  }
  function camSolidMeshHit(s, ox, oy, oz, ux, uy, uz, maxT) {
    _camRay.set(_camO.set(ox, oy, oz), _camD.set(ux, uy, uz));
    _camRay.near = 0; _camRay.far = maxT;
    try {
      if (s.vis) {
        s.vis.updateMatrixWorld(true);
        const hits = _camRay.intersectObject(s.vis, true);
        if (hits.length) return hits[0].distance;
      } else if (s.visG) {
        _camTmpMesh.geometry = s.visG; _camTmpMesh.material = s.visMat || _camMat;
        _camTmpMesh.matrixAutoUpdate = false;
        _camTmpMesh.matrix.copy(s.visM); _camTmpMesh.matrixWorld.copy(s.visM);
        const hits = _camRay.intersectObject(_camTmpMesh, false);
        if (hits.length) return hits[0].distance;
      }
    } catch (e) { /* ignore */ }
    return Infinity;
  }
  function camMaxDist(ox, oy, oz, ux, uy, uz, maxT) {
    let lim = maxT;
    for (let i = 0; i < solids.length; i++) {
      const t = camSegCylT(ox, oy, oz, ux, uy, uz, lim, solids[i]);
      if (t < lim) lim = Math.max(0, t - CAM_COL_PAD);
    }
    // 可疑近失：真实网格 raycast 复核
    for (let i = 0; i < solids.length; i++) {
      const s = solids[i]; if (!s.vis && !s.visG) continue;
      const Ls = camSolidLayers(s), a = ux * ux + uz * uz;
      let near = false;
      for (let li = 0; li < Ls.length && !near; li++) {
        const L = Ls[li];
        const dx = ox - L.x, dz = oz - L.z;
        let tca = a > 1e-9 ? -(dx * ux + dz * uz) / a : 0;
        tca = Math.max(0, Math.min(lim, tca));
        const qx = ox + ux * tca - L.x, qz = oz + uz * tca - L.z, yq = oy + uy * tca;
        if (Math.hypot(qx, qz) <= L.r + 2.2 + CAM_COL_PAD && yq >= L.y0 - 2.0 && yq <= L.y1 + 2.0) near = true;
      }
      if (!near) continue;
      const mh = camSolidMeshHit(s, ox, oy, oz, ux, uy, uz, lim);
      if (mh < lim) lim = Math.max(0, mh - CAM_COL_PAD);
    }
    return Math.max(0, lim);
  }
  const CAM_BOUND_PAD = 0.6, CAM_BOUND_INSET = 1.5, CAM_BOUND_MAXK = 2.0, CAM_BOUND_MAXHK = 1.5;
  // fixqa5 R4-03：边界相机平滑 + 滞回 —— v8.2 每帧把机位硬切到边界目标（顶墙转身/离边界单帧 17–34m 跳、阈值附近 5m 抖动、面朝内整条带恒 2L 鱼骤大 1.9–2.7×）。
  //   · 目标机位沿用 v8.2 几何（沿锚点→相机视线缩到边界内侧 1.5m + 抬升；紧贴时以鱼心为锚收到水平 ≤1.5L / 3D ≤2L）；
  //   · 机位 = lerp(理想 boom 机位, 目标, w)，w 一阶平滑（τ=0.25s）→ 进/出边界都是 0.25–1s 连续过渡，不单帧跳；
  //   · 滞回：沿视线到边界的可用距离 < 2.5L 才进入「收紧 2L」（cam.bndTight），≥ 3.2L 才退出 —— 面朝内时 2.5–3.8L 带内按可用距离连续收，不再整带 2L；
  //   · 逐帧机位位移限速 ≤ min(4.5m, 0.12·当前距)（≤ 口径上限 6m / 0.15·dist）；离开边界时冻结上一帧目标偏移（随锚点移动）让 w→0 平滑回 boom。
  const CAM_BND_TAU = 0.25, CAM_BND_IN = 2.5, CAM_BND_OUT = 3.2, CAM_BND_STEP = 4.5, CAM_BND_STEPK = 0.12;
  function camBoundFit(lx, ly, lz, dt) {
    const p = camera.position;
    const bx = WORLD.halfW + 8 - CAM_BOUND_PAD - CAM_BOUND_INSET, bz = WORLD.halfD + 8 - CAM_BOUND_PAD - CAM_BOUND_INSET;
    const dx = p.x - lx, dz = p.z - lz;
    if (Math.hypot(dx, dz) < 1e-4) return false;
    let s = 1;
    if (p.x > bx && dx > 1e-6) s = Math.min(s, (bx - lx) / dx); else if (p.x < -bx && dx < -1e-6) s = Math.min(s, (-bx - lx) / dx);
    if (p.z > bz && dz > 1e-6) s = Math.min(s, (bz - lz) / dz); else if (p.z < -bz && dz < -1e-6) s = Math.min(s, (-bz - lz) / dz);
    const dist = Math.hypot(dx, p.y - ly, dz), L = player.len || 2;
    const dAvail = dist * Math.max(0, Math.min(1, s));   // 沿锚点→相机视线到边界（内侧）的可用距离
    if (!cam.bndTight && dAvail < CAM_BND_IN * L) cam.bndTight = true;         // 滞回：进入 2.5L
    else if (cam.bndTight && dAvail >= CAM_BND_OUT * L) cam.bndTight = false;  // 退出 3.2L
    const hit = s < 0.999, want = hit || cam.bndTight;
    const w0 = cam.bndW || 0;
    if (!want && w0 <= 0.002) { cam.bndW = 0; return false; }
    if (want) {
      let nx = p.x, ny = p.y, nz = p.z;
      if (hit) {
        const ss = Math.max(0.05, s), raise = Math.min(16, dist * (1 - ss) * 0.7);
        nx = lx + dx * ss; ny = ly + (p.y - ly) * ss + raise; nz = lz + dz * ss;
      }
      if (cam.bndTight) {   // 贴边收紧：以鱼心为锚，水平 ≤1.5L、3D ≤2L（方向不变）
        const emaxH = CAM_BOUND_MAXHK * L, emax3 = CAM_BOUND_MAXK * L;
        let hx = nx - player.x, hz = nz - player.z, hd = Math.hypot(hx, hz);
        if (hd > emaxH) { const k = emaxH / hd; nx = player.x + hx * k; nz = player.z + hz * k; }
        const ax = nx - player.x, ay = ny - player.y, az = nz - player.z, d3 = Math.hypot(ax, ay, az);
        if (d3 > emax3) { const k = emax3 / d3; nx = player.x + ax * k; ny = player.y + ay * k; nz = player.z + az * k; }
      }
      cam.bndOX = nx - lx; cam.bndOY = ny - ly; cam.bndOZ = nz - lz;   // 目标偏移（离开边界时冻结、随锚点移动）
    }
    const tx = lx + (cam.bndOX || 0), ty = ly + (cam.bndOY || 0), tz = lz + (cam.bndOZ || 0);
    let w = w0 + ((want ? 1 : 0) - w0) * (1 - Math.exp(-(dt || 0.016) / CAM_BND_TAU));
    if (w < 0.002 && !want) { cam.bndW = 0; cam.bndHas = false; return false; }
    cam.bndW = w;
    let qx = p.x + (tx - p.x) * w, qy = p.y + (ty - p.y) * w, qz = p.z + (tz - p.z) * w;
    // 过渡期间机位也不越出边界内侧（旧版 R2-04：机位钉在边界平面；这里只做越界钳制，沿平面的滑移由下面的逐帧限速平滑）
    qx = Math.max(-bx, Math.min(bx, qx)); qz = Math.max(-bz, Math.min(bz, qz));
    // 逐帧机位位移限速（相对上一帧最终机位 ≤ min(4.5m, 0.12·当前距)）：紧贴边界时目标点沿边界平面随镜头方位快速滑动（顶墙转身），不限速就会单帧跳 18–25m
    if (cam.bndHas) {
      const sx = qx - cam.bndPX, sy = qy - cam.bndPY, sz = qz - cam.bndPZ, sm = Math.hypot(sx, sy, sz);
      const cap = Math.min(CAM_BND_STEP, CAM_BND_STEPK * Math.max(1, dist));
      if (sm > cap) { const k2 = cap / sm; qx = cam.bndPX + sx * k2; qy = cam.bndPY + sy * k2; qz = cam.bndPZ + sz * k2; }
    }
    cam.bndPX = qx; cam.bndPY = qy; cam.bndPZ = qz; cam.bndHas = true;
    p.set(qx, qy, qz);
    {   // 注视点：w 从原注视点（锚点+抬升）过渡到「鱼 + 少量抬升」（边界拉近/收顶后原注视点会把鱼压出画面底部）
      const dc = Math.hypot(qx - player.x, qy - player.y, qz - player.z);
      const py2 = player.y + Math.min(Math.max(0, ly - player.y), 0.2 * dc);
      camera.lookAt(lx + (player.x - lx) * w, ly + (py2 - ly) * w, lz + (player.z - lz) * w);
    }
    cam.boundN = (cam.boundN || 0) + 1;
    cam.boundK = +s.toFixed(3);
    cam.boundW = +w.toFixed(3);
    return true;
  }
  function camResolvePosition(lx, ly, lz, pushPad) {
    const p = camera.position;
    const pad = pushPad === undefined ? CAM_PUSH_PAD : pushPad;   // cam2：第一人称用更小的推离半径（0.12）避免贴石时被横向弹开
    for (let it = 0; it < 3; it++) {
      let moved = false;
      for (let i = 0; i < solids.length; i++) {
        const Ls = camSolidLayers(solids[i]);
        for (let li = 0; li < Ls.length; li++) {
          const L = Ls[li];
          const dx = p.x - L.x, dz = p.z - L.z, dd = Math.hypot(dx, dz), rr = L.r + pad;
          if (dd < rr && p.y > L.y0 - CAM_PUSH_PAD && p.y < L.y1 + CAM_PUSH_PAD) {
            const ux = dd > 1e-4 ? dx / dd : 1, uz = dd > 1e-4 ? dz / dd : 0;
            p.x = L.x + ux * rr; p.z = L.z + uz * rr; moved = true;
          }
        }
      }
      const minY = env.seabedY(p.x, p.z) + CAM_SAND_MIN;
      if (p.y < minY) { p.y = minY; moved = true; }
      if (!moved) break;
    }
    camera.lookAt(lx, ly, lz);
  }
  // ---------- c6 相机最终防遮挡（真实网格真相的保守代理）：相机更新/推出之后，对「玩家中心→相机」整条线求交 ----------
  //   · 保守圆柱（全高石/硬珊瑚/沉船柱 + wreck 体素 + 远景剪影 + 晶簇）：任一被线段最早穿入 → 交点前 0.35m；
  //   · 地形（env.seabedY = zones 的真实沙面网格采样器）：线段每 0.3m 采样低于沙面 -2cm → 首个交点前 0.35m；
  //   · 相机被拉到交点前仍贴沙（<0.12m）→ 抬到沙面 +0.12m；最后重新 lookAt 注视点。
  //   为什么不 raycast 全部真实三角：全场景 40 万三角/帧逐网格 raycast 太贵；碰撞圆柱是按真实顶点求的保守外接体（探针逐帧核对 mesh 命中=0），
  //   圆柱/地形求交比三角 raycast 更保守（更早停下），几何上保证视线不穿任何硬网格。
  const CAM_GUARD_PAD = 0.35, CAM_GUARD_MIN = 0.62;
  // 玩家中心 → 方向 (ux,uy,uz) 的净空距离（保守圆柱 + 分段沙面采样）：相机防遮挡 / 回退选位共用
  function camRayLim(ox, oy, oz, ux, uy, uz, maxT) {
    let tHit = maxT;
    for (let i = 0; i < solids.length; i++) {
      const t = camSegCylT(ox, oy, oz, ux, uy, uz, tHit, solids[i]);
      if (t < tHit) tHit = t;
    }
    if (typeof env.seabedY === 'function') {
      const n = Math.min(200, Math.ceil(tHit / 0.3));
      for (let i = 1; i <= n; i++) {
        const t = i * 0.3; if (t >= tHit) break;
        if (oy + uy * t < env.seabedY(ox + ux * t, oz + uz * t) - 0.02) { tHit = t; break; }
      }
    }
    return tHit;
  }
  // fixqa A-01：相机被拉近到 d 后，按实际距离重算追尾取景抬升并 lookAt（旧版固定注视点 → 拉近后鱼整条出画）
  function camLookFor(d) {
    const lift = cam.liftOnNow ? cam.fitMNow * Math.min(1.2, d / Math.max(0.01, cam.fitRNow || 1)) : 0;
    const foP = Math.sin(cam.pitch || 0), foC = Math.cos(cam.pitch || 0);
    const yaw = player.yaw || 0, fwx = Math.cos(yaw), fwz = -Math.sin(yaw);
    camera.lookAt(cam.lx + fwx * lift * foP, cam.ly + lift * foC, cam.lz + fwz * lift * foP);
  }
  // fixqa A-01：障碍离鱼 < 最小相机距时的回退选位 —— 先抬高仰角、再左右绕（各 4×8 档），取第一条 ≥ d1 净空的方向
  function camFallbackDir(ux, uy, uz, d1) {
    const el = Math.max(-1.2, Math.min(1.35, Math.asin(Math.max(-1, Math.min(1, uy)))));
    const az = Math.atan2(ux, uz);
    const DE = [0.35, 0.7, 1.0, 1.25], DA = [0, 0.5, -0.5, 1.0, -1.0, 1.6, -1.6, 3.1416];
    for (let i = 0; i < DE.length; i++) for (let j = 0; j < DA.length; j++) {
      const e2 = Math.min(1.45, el + DE[i]), a2 = az + DA[j];
      const cx = Math.sin(a2) * Math.cos(e2), cy = Math.sin(e2), cz = Math.cos(a2) * Math.cos(e2);
      if (camRayLim(player.x, player.y, player.z, cx, cy, cz, d1) >= d1 - 0.05) return [cx, cy, cz];
    }
    return null;
  }
  function camFinalGuard(lx, ly, lz, fpMode) {
    const p = camera.position;
    let dx = p.x - player.x, dy = p.y - player.y, dz = p.z - player.z;
    let dist = Math.hypot(dx, dy, dz);
    if (fpMode) {   // 第一人称（camFpBlend）：相机在鱼头，不做最小距抬升，只防视线被拉穿
      if (!(dist > 0.05)) return;
      const ux = dx / dist, uy = dy / dist, uz = dz / dist;
      const tHit = camRayLim(player.x, player.y, player.z, ux, uy, uz, dist);
      if (tHit < dist - 0.02) {
        const nd = Math.max(CAM_GUARD_MIN, tHit - CAM_GUARD_PAD);
        p.set(player.x + ux * nd, player.y + uy * nd, player.z + uz * nd);
        if (typeof env.seabedY === 'function') { const minY = env.seabedY(p.x, p.z) + 0.12; if (p.y < minY) p.y = minY; }
        camera.lookAt(lx, ly, lz);
        cam.guardN = (cam.guardN || 0) + 1;
      }
      return;
    }
    if (dist < 0.05) { dx = 0; dy = 1; dz = 0; dist = 0.05; }
    let ux = dx / dist, uy = dy / dist, uz = dz / dist;
    const L = player.len || 2;
    const minD = Math.max(0.9, Math.min(0.45 * L, 4.5));   // 相机最小距：≥0.9m 或 0.45L（上限 4.5m）——不再贴脸到 0.17L
    let changed = false;
    if (dist < minD) {   // 被 camResolvePosition 横向推近 / 上一帧贴脸：先沿当前方向拉回到 minD
      dist = minD; changed = true;
    }
    const tHit = camRayLim(player.x, player.y, player.z, ux, uy, uz, dist);
    let nd = dist, alt = false;
    if (tHit < dist - 0.02) {
      nd = Math.max(minD, tHit - CAM_GUARD_PAD);
      if (tHit - CAM_GUARD_PAD < minD) {         // 障碍离鱼 < minD（贴礁/贴船）：不再硬贴脸 → 抬高/侧移回退
        const d1 = Math.max(minD, dist * 0.75);
        const fb = camFallbackDir(ux, uy, uz, d1);
        if (fb) { ux = fb[0]; uy = fb[1]; uz = fb[2]; nd = d1; alt = true; }
        else nd = minD;
      }
      changed = true;
    }
    if (!changed) { if (cam._guardWas) { cam._guardWas = false; } return; }
    cam._guardWas = true;
    p.set(player.x + ux * nd, player.y + uy * nd, player.z + uz * nd);
    if (typeof env.seabedY === 'function') { const minY = env.seabedY(p.x, p.z) + 0.12; if (p.y < minY) p.y = minY; }
    camLookFor(alt ? nd : Math.min(nd, dist));   // 立即按实际距离重算取景抬升 + lookAt
    cam.guardN = (cam.guardN || 0) + 1;   // cam2：防遮挡实际生效计数（探针核对第一人称/第三人称都还在守）
  }
  const isFinal = () => false;   // 形态无尽：永远可以继续进化
  // A 组：巨力珠（powerT）→ 可吞 1.45× 体长的鱼（弱化狂暴；狂暴仍是 ×1.6 优先）。平时数值不变。
  const preyThr = () => {
    if (player.frenzyT > 0) return player.len * (isFinal() ? 1.04 : 0.92) * 1.6;
    if (player.powerT > 0) return Math.max(player.len * (isFinal() ? 1.04 : 0.92), player.len * 1.45);
    return player.len * (isFinal() ? 1.04 : 0.92);
  };
  const predThr = () => player.len * (isFinal() ? 999 : 1.02);   // 与掠食者 PRED_EDIBLE_K=1.02 统一（锁定/小地图『可吃/危险』阈值 = AI 可猎阈值）
  function coverAt(x, y, z) { const pad = Math.max(1.5, (player.len || 2) * 0.6); for (const c of covers) { const dx = x - c.x, dz = z - c.z, rr = c.r + pad; if (dx * dx + dz * dz < rr * rr && y < c.top + 0.6) return c; } return null; }   // 贴近礁石塔的一圈就算隐蔽（碰撞会把鱼推到塔边）

  // ---------- 生态事件计数（NPC 互食 / 小鱼逃散；自动化验收读取） ----------
  window.__eco = { npcEat: 0, npcHunts: 0, npcFlee: 0, badTargets: 0, npcEatKinds: {}, packSpawns: 0, packN: 0, gardenClusters: 0, lanternShoals: 0, flockPanics: 0 };

  // ---------- 隐蔽：地形 / 速度 → 被掠食者发现的距离倍率 ----------
  // 隐蔽系数 terrainK：海藻（海藻森林区域 或 海带丛 6m 内）×1.8；珊瑚/礁石 ×1.4；开阔水域 ×0.9。
  // 速度倍率 speedK：静止/低速 ×0.75、中速 ×1.0、高速 ×1.25；被探测距离倍率 detectK = min(1, speedK / terrainK)（clamp 0.2~1）
  // → 隐蔽永远不比不隐蔽（7.2m）更容易被发现；开阔水域中/高速回到未隐蔽的 7.2m，海藻/珊瑚礁里高速仍更隐蔽（5.0 / 6.4m）。
  function stealthTerrainAt(x, z) {
    const zs = (zones && zones.zones) || (env && env.zones);
    if (zs) {
      for (let i = 0; i < zs.length; i++) {
        const zn = zs[i];
        if (zn.kind !== 'kelp') continue;
        const dx = x - zn.x, dz = z - zn.z;
        if (dx * dx + dz * dz < zn.r * zn.r) return { kind: 'kelp', k: STEALTH_TERRAIN_K.kelp };
      }
    }
    const fl = zones && zones.flora;
    if (fl) {
      if (fl.kelp) for (let i = 0; i < fl.kelp.length; i++) {
        const c = fl.kelp[i], dx = x - c.x, dz = z - c.z;
        if (dx * dx + dz * dz < 6 * 6) return { kind: 'kelp', k: STEALTH_TERRAIN_K.kelp };
      }
      if (fl.coral) for (let i = 0; i < fl.coral.length; i++) {
        const c = fl.coral[i], dx = x - c.x, dz = z - c.z, rr = 3.2 + (c.r || 0);
        if (dx * dx + dz * dz < rr * rr) return { kind: 'coral', k: STEALTH_TERRAIN_K.coral };
      }
      if (fl.rock) for (let i = 0; i < fl.rock.length; i++) {
        const c = fl.rock[i], dx = x - c.x, dz = z - c.z, rr = 2.6 + (c.r || 0);
        if (dx * dx + dz * dz < rr * rr) return { kind: 'coral', k: STEALTH_TERRAIN_K.coral };
      }
    }
    for (let i = 0; i < covers.length; i++) {   // 8 根前景礁石塔附近同样算礁石
      const c = covers[i], dx = x - c.x, dz = z - c.z, rr = c.r + 6;
      if (dx * dx + dz * dz < rr * rr) return { kind: 'coral', k: STEALTH_TERRAIN_K.coral };
    }
    return { kind: 'open', k: STEALTH_TERRAIN_K.open };
  }
  // 每次 updatePlayer（开启隐蔽时）刷新：地形最多 0.12s 查一次，速度倍率每帧算
  function refreshStealthInfo(force) {
    if (!player.stealth) { player.stealthDetect = 1; return 1; }
    if (force || !player.stealthTerrain || T - (player.stealthT || -9) > 0.12) {
      const tr = stealthTerrainAt(player.x, player.z);
      player.stealthTerrain = tr.kind; player.stealthTerrainK = tr.k;
      player.stealthT = T;
    }
    const st = STAGES[player.stage];
    const sp = Math.hypot(player.vx, player.vy, player.vz);
    const ratio = sp / Math.max(0.5, st.speed);
    player.stealthSpeedK = (player.dashT > 0 || ratio >= 0.7) ? STEALTH_SPEED_HIGH : (ratio < 0.25 ? STEALTH_SPEED_LOW : 1.0);
    player.stealthDetect = clamp(Math.min(1, player.stealthSpeedK / Math.max(0.01, player.stealthTerrainK)), 0.2, 1);   // 上限 1：隐蔽绝不比不隐蔽更易被发现
    return player.stealthDetect;
  }
  function senseK() {                       // 被掠食者发现的距离倍率：隐蔽（地形/速度）× 墨汁 0.25 —— 取更强，不相乘（不叠加）
    let k = player.stealth ? (player.stealthDetect || 1) : 1;
    if (player.inkT > 0) k = Math.min(k, 0.25);
    return k;
  }
  function stealthSenseRadius() {
    return STEALTH_BASE_SENSE * senseK();
  }
  function setStealth(on, reason) {
    on = !!on;
    if (on === !!player.stealth) return false;
    if (on) {
      if (!game.started || !player.alive) return false;
      if (player.stamina <= 0.5) { toast('体力不足 · 无法开启隐蔽'); audio.click(); return false; }
      player.stealth = true; player.stealthT = 0; refreshStealthInfo(true);
      toast(reason || '🫥 隐蔽：每秒 -10 体力 · 海藻/珊瑚礁更隐蔽 · 静止/低速最隐蔽，高速在开阔水域会暴露');
      audio.click();
    } else {
      player.stealth = false; player.stealthDetect = 1;
      if (reason) { toast(reason); audio.click(); }
    }
    const sb = $('btn-stealth'); if (sb) sb.classList.toggle('on', !!player.stealth);
    hudDirty = true;
    return true;
  }

  // ---------- 海域分区：rls1 起取消分级解锁，全部区域初始开放（保留分区数据 / 当前海域名 / 小地图着色与名称） ----------
  function zoneList() { return (zones && zones.zones) || (env && env.zones) || null; }
  function zoneNeed(zn) { return ZONE_STAGE[zn.kind] || 0; }
  function zoneUnlocked(zn) { return true; }   // rls1：不再按形态/阶段限制进入任何海域
  function zoneAt(x, z) {        // 包含该点的最小圆（核心珊瑚礁 r30 优先于岩廊 r60 的边缘重叠）
    const zs = zoneList(); if (!zs) return null;
    let best = null;
    for (let i = 0; i < zs.length; i++) {
      const zn = zs[i], dx = x - zn.x, dz = z - zn.z;
      if (dx * dx + dz * dz <= zn.r * zn.r && (!best || zn.r < best.r)) best = zn;
    }
    return best;
  }
  function takeNewZoneUnlocks() {   // rls1：全部区域初始开放 → 不再有"新解锁"提示
    return [];
  }
  function zoneState() {
    const zs = zoneList() || [];
    const cur = player.alive ? zoneAt(player.x, player.z) : null;
    return zs.map((zn) => ({
      name: zn.name, kind: zn.kind, need: zoneNeed(zn), needForm: zoneNeed(zn) + 1, unlocked: zoneUnlocked(zn), r: zn.r,
      dist: +Math.hypot(player.x - zn.x, player.z - zn.z).toFixed(1), current: zn === cur,
    }));
  }

  // ---------- 状态 ----------
  const player = {
    f: null, stage: 0, hp: 100, maxHp: 100, len: 2.5, x: 0, y: 1.6, z: 0, vx: 0, vy: 0, vz: 0, yaw: 0, dir: 1, tilt: 0,
    eaten: 0, xp: 0, need: STAGES[0].need, invuln: 0, dashT: 0, dashCd: 0, alive: false, score: 0, bubbleT: 0, hitFlash: 0, grow: 0, glowT: 0, hurtT: 0,
    combo: 0, comboT: 0, bestCombo: 0, chomp: 0, shieldT: 0, frenzyT: 0, hidden: false,
    inkT: 0, magnetT: 0, vitalT: 0, powerT: 0, _inkMats: null,   // A 组道具计时：墨汁隐身 / 磁力珠 / 活力气泡 / 巨力珠
    stealth: false, stealthDetect: 1, stealthTerrain: 'open', stealthTerrainK: 0.9, stealthSpeedK: 1, stealthT: 0,
    stamina: 100, maxStamina: 100, trailT: 0,
  };
  const DASH_COST = 25, DASH_MIN_STAMINA = 15, STAMINA_REGEN = 12;   // 冲刺耗 25 体力；体力 ≥15 才能冲刺；非冲刺时每秒回 12
  // ---------- 隐蔽技能完整版：开启后持续耗体力；地形/速度决定被探测距离；冲刺/啃咬/被咬自动解除 ----------
  const STEALTH_DRAIN = 10;                                 // 隐蔽每秒消耗体力
  const STEALTH_BASE_SENSE = 7.2;                           // 掠食者原本的发现距离（未隐蔽）
  const STEALTH_TERRAIN_K = { kelp: 1.8, coral: 1.4, open: 0.9 };   // 隐蔽系数：海藻 ×1.8 / 珊瑚礁石 ×1.4 / 开阔 ×0.9
  const STEALTH_SPEED_LOW = 0.75, STEALTH_SPEED_HIGH = 1.25;  // 被探测距离倍率：静止/低速 ×0.75、中速 ×1.0、高速 ×1.25
  // ---------- 海域分区（rls1：取消分级解锁，全部区域初始开放；保留 ZONE_STAGE 数据且阈值全 0 以便旧探针读取） ----------
  const ZONE_STAGE = { wreck: 0, kelp: 0, coral: 0, canyon: 0, core: 0 };
  // ---------- A 组新增参数：新道具 / 动态事件 / 冲刺撞击（全部只增不改） ----------
  const INK_K = 0.25;                                         // 墨汁隐身：掠食者探测距离 ×0.25（3.5s，不耗体力，不与隐蔽叠加）
  const MAGNET_R = 12;                                        // 磁力珠：吸引 12m 内可吃小鱼（6s）
  const DASH_STUN_T = 1.8, DASH_STUN_K = 2.2;                 // 冲刺撞击：比玩家大且 ≤2.2× 的掠食者眩晕 1.8s
  const CUR_FORCE = 6.0, CUR_K = 0.38;                        // 洋流：持续推力 6 m/s²；顺流 maxv ×1.38 / 逆流 ×0.62
  const cur = { on: false, x: 0, z: 0 };                      // 当前洋流向量（单位向量，x/z 平面）
  function curFactor(vx, vz) {                                // 洋流速度上限系数：顺流加速 / 逆流减速 / 静止=1
    if (!cur.on) return 1;
    const sp = Math.hypot(vx, vz);
    if (sp < 0.2) return 1;
    return 1 + CUR_K * clamp((vx * cur.x + vz * cur.z) / sp, -1, 1);
  }
  const ZONE_COLOR = { wreck: [222, 170, 102], kelp: [79, 208, 122], coral: [255, 127, 159], canyon: [127, 140, 255], core: [95, 224, 224] };
  // ---------- C 组（gp3）：游戏模式（经典 / 生存 / 限时冲刺）—— 默认经典：所有倍率 1 / 计时 0 → 与旧行为逐位一致 ----------
  const MODE_KEY = 'fish_evo.mode.v1', MODE_BEST_KEY = 'fish_evo.mode.best.v1';
  const MODES = {
    classic: { name: '经典', desc: '经典：原汁原味，无时限自由进化', predK: 1, safe: 5.0, scoreK: 1, tideEvery: 0, dynGapK: 1, timed: 0 },
    survival: { name: '生存', desc: '生存：掠食者刷新 ×1.8 · 安全期 2s · 每 30s 掠食者潮 · 得分 ×1.5', predK: 1.8, safe: 2.0, scoreK: 1.5, tideEvery: 30, dynGapK: 2, timed: 0 },
    timed: { name: '限时冲刺', desc: '限时冲刺：90 秒内吃 / 进化 / 得分，结束结算最佳纪录', predK: 1, safe: 5.0, scoreK: 1, tideEvery: 0, dynGapK: 1, timed: 90 },
  };
  const MODE = { id: 'classic', best: { classic: 0, survival: 0, timed: 0 } };
  try { const m = JSON.parse(localStorage.getItem(MODE_KEY) || 'null'); if (m && MODES[m.mode]) MODE.id = m.mode; } catch (e) { /* ignore */ }
  try { const b = JSON.parse(localStorage.getItem(MODE_BEST_KEY) || 'null'); if (b && typeof b === 'object') for (const k of Object.keys(MODE.best)) if (Number.isFinite(b[k]) && b[k] > 0) MODE.best[k] = Math.round(b[k]); } catch (e) { /* ignore */ }
  function modeCfg() { return MODES[game.modeId] || MODES.classic; }     // 本局配置（开局时锁定；经典全部为 1/0）
  function scoreK() { return modeCfg().scoreK; }
  function saveMode() { try { localStorage.setItem(MODE_KEY, JSON.stringify({ v: 1, mode: MODE.id })); } catch (e) { /* ignore */ } }
  function saveModeBest() { try { localStorage.setItem(MODE_BEST_KEY, JSON.stringify(MODE.best)); } catch (e) { /* ignore */ } }
  // ---------- C 组（gp3）：深海巨兽首领（体型 = 现有大型鱼体长 ×1.8 + 暗色 + 微光；不新建模型） ----------
  const BOSS_KINDS = [
    { kind: 'whaleshark', name: '深海巨兽·鲸鲨', base: 9.0 },
    { kind: 'orca', name: '深海巨兽·虎鲸', base: 8.2 },
    { kind: 'shark', name: '深海巨兽·大白鲨', base: 7.4 },
    { kind: 'squid', name: '深海巨兽·大王乌贼', base: 5.5 },
  ];
  const BOSS = {
    scaleK: 1.8, warnLead: 3, firstDelay: [60, 90], randDelay: [90, 150], maxPerRun: 2, life: 45, hpRange: [6, 10],
    speedK: 1.08, chargeSpeedK: 1.75, chargeCd: 6.0, chargeWarn: 1.2, chargeDur: 1.1, chargeHit: 0.20, chargeRangeK: 0.36,
    dashHitCd: 0.55, dashRangeK: 0.45, rewardScore: 3000, rewardXp: 3,
  };
  const boss = { phase: 'idle', kind: null, name: '', t: 0, lead: 0, nextT: rand(90, 150), count: 0, armed8: false, hp: 0, maxHp: 0, life: 0,
    f: null, glow: null, charge: 'none', chargeT: 0, chargeCd: 0, dashHitCd: 0, hitCd: 0, flashT: 0, lastKill: null, lastLeave: null };
  const game = { started: false, time: 0, best: 0, shake: 0, spawnT: 0, predT: 2.4, safeT: 0, overT: -1, punch: 0, eventT: 14, pickupT: 7, evoZoomT: 0, evoZoomBase: null,
    modeId: 'classic', timedLeft: 0, modeTideT: 0, gardenT: 1.5, lanternT: 2.0, giantT: 30 };
  try { const s = JSON.parse(localStorage.getItem(SAVE_KEY) || 'null'); if (s && Number.isFinite(s.best)) game.best = s.best; } catch (e) { /* ignore */ }
  game.modeId = MODE.id;

  // ---------- 玩家鱼 ----------
  function makePlayerFish() {
    const st = STAGES[player.stage];
    if (player.f) { const old = player.f; player.f = null; fishSys.remove(old); }
    const f = fishSys.spawn(st.kind, { x: player.x, y: player.y, z: player.z, dir: player.dir, scale: st.scale });
    f.state = 'player'; f.catchR = 999; f.root.rotation.order = 'YXZ';
    player.f = f;
    player._inkMats = []; if (player.inkT > 0) applyInkVisual();   // 墨汁隐身中进化/换体：新鱼体继续半透明
    player.len = fishSys.SPECIES[st.kind].len * st.scale;
    player.y = Math.max(player.y, playerMinY(player.x, player.z));   // 换体（进化/开局）：新鱼体更高 → 抬高到沙面以上
    player._landY = undefined; player._landH = undefined; player._landHs = null;   // fixqa5：换体后旧落点半体高/hs 失效（贴顶判据用实时船顶射线，不依赖落点）
  }
  function resetPlayer() {
    player.stage = 0; player.maxHp = STAGES[0].hp; player.hp = player.maxHp;
    player.x = 0; player.y = 1.6; player.z = 0; player.vx = 0; player.vy = 0; player.vz = 0; player.yaw = 0; player.dir = 1; player.tilt = 0; player.turnV = 0; target.set(0, 1.6, 0); pointer.has = false;
    player.eaten = 0; player.xp = 0; player.need = STAGES[0].need; player.invuln = 1.4; player.dashT = 0; player.dashCd = 0;
    player.score = 0; player.alive = true; player.hitFlash = 0; player.bubbleT = 0;
    player.combo = 0; player.comboT = 0; player.bestCombo = 0; player.chomp = 0; player.shieldT = 0; player.frenzyT = 0; player.hidden = false;
    player.inkT = 0; player.magnetT = 0; player.vitalT = 0; player.powerT = 0; player._inkMats = [];   // A 组道具计时清零
    player.biteKick = 0;
    player.stealth = false; player.stealthDetect = 1; player.stealthTerrain = 'open'; player.stealthTerrainK = 0.9; player.stealthSpeedK = 1; player.stealthT = 0;
    player._nearLocked = null; player._lockToastT = -99;
    player._landY = undefined; player._landH = undefined; player._landX = undefined; player._landZ = undefined; player._landHs = null; player._topT = undefined; player._swimT = undefined;   // fixqa5：贴顶/落点状态清零（新一局）
    gpRun = { zones: {} }; gpDashAcc = 0;                      // v8.2 B：本局到过的海域 / 冲刺累计清零
    if (ACH.stats) ACH.stats.cleanCur = 0;                     // 新的一局：无伤进化连击重新计
    if (DAILY.loaded) { DAILY.accAlive = 0; DAILY.accDash = 0; DAILY.pendXp = 0; }
    if (window.__eco) { window.__eco.npcEat = 0; window.__eco.npcHunts = 0; window.__eco.npcFlee = 0; window.__eco.badTargets = 0; window.__eco.npcEatKinds = {}; window.__eco.packSpawns = 0; window.__eco.packN = 0; window.__eco.gardenClusters = 0; window.__eco.lanternShoals = 0; window.__eco.flockPanics = 0; }
    if ($('btn-stealth')) $('btn-stealth').classList.remove('on');
    player.stamina = player.maxStamina = 100; player.trailT = 0;
    makePlayerFish();
  }

  // ---------- 刷鱼 ----------
  function spawnFish(kind, scale, o) {
    o = o || {};
    let dir = Math.random() < 0.5 ? 1 : -1;
    let x = cam.lx - dir * (view.halfW + 1.8 + rand(0, 2.2));
    let z = o.z !== undefined ? o.z : clamp(cam.lz + rand(-view.halfW * 0.95, view.halfW * 0.95), -WORLD.halfD + 3, WORLD.halfD - 3);
    if (Math.abs(x) > WORLD.halfW - 1) { dir = -dir; x = clamp(cam.lx - dir * (view.halfW + 1.8 + rand(0, 2.2)), -WORLD.halfW + 1, WORLD.halfW - 1); }
    if (o.near) {                                  // 玩家附近 9~18m 刷出（朝玩家方向游来）：让掠食者真的出现在附近，而不是只在屏幕边缘随机游走
      const sd = Math.random() < 0.5 ? 1 : -1, ang = rand(-0.55, 0.55), dd = rand(9, 18);
      x = clamp(player.x + sd * dd * Math.cos(ang), -WORLD.halfW + 2, WORLD.halfW - 2);
      z = clamp(player.z + dd * Math.sin(ang), -WORLD.halfD + 3, WORLD.halfD - 3);
      dir = sd > 0 ? -1 : 1;
    }
    const floorY = env.seabedY(x, z) + 0.8;
    const yMin = Math.max(floorY, cam.ly - view.halfH * 0.85), yMax = Math.min(WORLD.yMax - 0.8, cam.ly + view.halfH * 0.85);
    const y = o.y !== undefined ? clamp(o.y, floorY, WORLD.yMax - 0.8) : rand(Math.min(yMin, Math.max(floorY, yMax - 1)), Math.max(yMin + 1, yMax));
    for (let k = 0; k < 3; k++) {
      let hit = null;
      for (const s of solids) { if (y > s.top) continue; const dx = x - s.x, dz = z - s.z, rr = s.r + 3; if (dx * dx + dz * dz < rr * rr) { hit = s; break; } }
      if (!hit) break;
      const dx = x - hit.x, dz = z - hit.z, d = Math.hypot(dx, dz) || 0.001;
      x = hit.x + dx / d * (hit.r + 3.5); z = hit.z + dz / d * (hit.r + 3.5);
    }
    const f = fishSys.spawn(kind, { x, y, z, dir, scale });
    if (!f) return null;
    f._spd = f.baseSpeed; f._chasing = false; f._chaseT = 0; f._restT = 0;
    f.catchR = f.len * scale * 0.5 + 0.2;
    f.wobF = rand(0.9, 1.9);                       // 游动更活跃：弧线游而不是直线
    f.wobA = Math.min(f.wobA, 0.85); f.wobZ = Math.min(f.wobZ, 0.4);
    return f;
  }
  const _preyCands = [];   // 复用缓冲：刷鱼时挑选鱼种不再每次新建数组
  function spawnPrey(atY) {
    const target = player.len * rand(0.3, 0.86);
    const cands = _preyCands; cands.length = 0;
    for (const k of PREY_POOL) {
      const base = fishSys.SPECIES[k].len;
      if (base >= target * 0.55 && base <= Math.max(4.6, player.len * 2.6)) cands.push(k);
    }
    const kind = cands.length ? cands[Math.floor(Math.random() * cands.length)] : 'clown';
    const base = fishSys.SPECIES[kind].len;
    const scale = clamp(target / base, 0.26, 1.05);
    return spawnFish(kind, scale, { y: atY });
  }
  // 肉食性掠食者（狮/梭/鳗/鲨/锤头/石斑/笛鲷/扳机/虎鲸/鲸鲨/鮟鱇/金枪/鲯鳅/海豚/鱿/章鱼）优先；体型匹配不上才回退整池（蟹/龟/鹦嘴/蝠鲼/鳐/翻车鱼）
  const PRED_HUNTERS = ['angler', 'grouper', 'tuna', 'barracuda', 'lionfish', 'mahi', 'hammerhead', 'eel', 'squid', 'octopus', 'dolphin', 'shark', 'orca', 'whaleshark', 'snapper', 'triggerfish', 'swordfish'];
  // D 组·掠食者群猎：虎鲸 / 大白鲨 / 双髻鲨 出现时 20% 概率带 1–2 条同种同伴（小群）一起追（同伴 _packLeader 指向头鱼，
  // 头鱼 _chasing 时同伴在 34m 内可直接“跟追”——见 updateFishAI 的 canSee；头鱼 _packN 记录同伴数供验收）
  const PACK_KINDS = ['orca', 'shark', 'hammerhead'];
  // D 组·通用定点刷鱼（花园鳗群 / 灯笼鱼群 / 座头鲸 / 群猎同伴）：显式坐标 + 与 spawnFish 相同的巡游初值
  function ecoSpawnAt(kind, x, y, z, scale, dir) {
    const f = fishSys.spawn(kind, { x, y, z, dir: dir !== undefined ? dir : (Math.random() < 0.5 ? 1 : -1), scale: scale || 1 });
    if (!f) return null;
    const floorY = env.seabedY(x, z) + 0.8;
    f.y = Math.max(y, floorY); f.laneY = f.y;
    f._spd = f.baseSpeed; f._chasing = false; f._chaseT = 0; f._restT = 0;
    f.catchR = f.len * (scale || 1) * 0.5 + 0.2;
    f.wobF = rand(0.9, 1.9); f.wobA = Math.min(f.wobA, 0.85); f.wobZ = Math.min(f.wobZ, 0.4);
    f.root.position.set(f.x, f.y, f.z);
    return f;
  }
  // D 组·花园鳗群：cx,cz 附近 3.2m 沙面成簇 12–20 条（避开礁石/硬珊瑚），全部贴沙直立（fish.js 花园鳗分支驱动），无碰撞/可穿
  function spawnGardenCluster(cx, cz, n) {
    const want = Math.min(20, Math.max(12, n || (12 + Math.floor(Math.random() * 9))));
    const made = [];
    for (let k = 0; k < want * 3 && made.length < want; k++) {
      const x = cx + rand(-3.2, 3.2), z = cz + rand(-3.2, 3.2);
      if (Math.abs(x) > WORLD.halfW - 4 || Math.abs(z) > WORLD.halfD - 4) continue;
      let ok = true;
      for (const s of solids) { const dx = x - s.x, dz = z - s.z, rr = s.r + 0.9; if (dx * dx + dz * dz < rr * rr) { ok = false; break; } }
      if (!ok) continue;
      const yb = env.seabedY(x, z);
      const f = fishSys.spawn('gardeneel', { x, y: yb + 0.7, z, dir: 1, scale: rand(0.82, 1.18) });
      if (!f) continue;
      f.catchR = 0.3;
      f._garden = { baseX: x, baseZ: z, baseY: yb, ph: rand(0, 6.28), expose: rand(0.52, 0.80), rise: 0, yaw: rand(-0.30, 0.30), swayA: rand(0.07, 0.14), swayB: rand(0.03, 0.07), swayW: rand(0.75, 1.15) };
      f.laneY = f.y; f.laneZ = z; f._spd = 0; f.baseSpeed = 0; f.speed = 0;
      made.push(f);
    }
    window.__eco.gardenClusters++;
    return made;
  }
  // D 组·灯笼鱼群：深海岩廊成群（4–7 条，发光点由 fish.js 挂在钓球处，靠近更亮）
  function spawnLanternShoal(cx, cy, cz, n) {
    const want = Math.min(8, Math.max(3, n || (4 + Math.floor(Math.random() * 4))));
    const made = [];
    for (let k = 0; k < want; k++) {
      const x = cx + rand(-3.6, 3.6), z = cz + rand(-3.6, 3.6), y = cy + rand(-1.1, 1.1);
      if (Math.abs(x) > WORLD.halfW - 4 || Math.abs(z) > WORLD.halfD - 4) continue;
      const yb = env.seabedY(x, z);
      const f = ecoSpawnAt('lantern', x, Math.max(y, yb + 1.2), z, rand(0.72, 1.05));
      if (f) made.push(f);
    }
    window.__eco.lanternShoals++;
    return made;
  }
  // D 组·座头鲸：偶尔从玩家 14–24m 外缓缓游过（_cruise 巡游：不追人，撞上才咬；体型 ≥ 鲸鲨/虎鲸，需大后期才能吃）
  function spawnHumpback() {
    const side = Math.random() < 0.5 ? 1 : -1, ang = rand(-0.5, 0.5), dist = rand(14, 24);
    const x = clamp(player.x + side * dist * Math.cos(ang), -WORLD.halfW + 8, WORLD.halfW - 8);
    const z = clamp(player.z + dist * Math.sin(ang), -WORLD.halfD + 8, WORLD.halfD - 8);
    const y = clamp(player.y + rand(0.6, 3.2), env.seabedY(x, z) + 3.2, WORLD.yMax - 3.2);
    const f = ecoSpawnAt('humpback', x, y, z, rand(0.72, 0.95), side > 0 ? -1 : 1);
    if (f) { f._cruise = true; f._packN = 0; }
    return f;
  }
  function spawnPredator() {
    const target = player.len * rand(1.16, 1.72);
    let best = null, bestD = 99, bestH = null, bestHD = 99;
    for (const k of PRED_POOL) {
      const sc = target / fishSys.SPECIES[k].len;
      if (sc >= 0.5 && sc <= 1.55) {
        const dd = Math.abs(Math.log(sc));
        if (dd < bestD) { bestD = dd; best = k; }
        if (PRED_HUNTERS.indexOf(k) >= 0 && dd < bestHD) { bestHD = dd; bestH = k; }
      }
    }
    if (bestH && Math.random() < 0.72) best = bestH;          // 肉食性占比 ~72%：有可匹配的肉食种时优先，其余仍保留龟/蝠鲼/翻车鱼等
    if (!best || bestD > 90) best = target > fishSys.SPECIES.manta.len ? 'orca' : 'tuna';
    const scale = clamp(target / fishSys.SPECIES[best].len, 0.5, 1.7);
    const p = spawnFish(best, scale, { y: clamp(player.y + rand(-2.4, 2.4), fishSys.bounds.yMin + 0.8, fishSys.bounds.yMax - 0.6), pred: true, near: true });
    if (p && PACK_KINDS.indexOf(best) >= 0 && Math.random() < 0.2) {   // D 组·群猎：20% 带 1–2 条同种同伴
      const n = 1 + (Math.random() < 0.5 ? 1 : 0);
      let made = 0;
      for (let k = 0; k < n; k++) {
        const px = clamp(p.x + (k ? 3.2 : -3.2) + rand(-1.2, 1.2), -WORLD.halfW + 2, WORLD.halfW - 2);
        const pz = clamp(p.z + (k ? 2.4 : -2.4) + rand(-1.2, 1.2), -WORLD.halfD + 3, WORLD.halfD - 3);
        const py = clamp(p.y + rand(-1.0, 1.0), env.seabedY(px, pz) + 1.6, WORLD.yMax - 1.0);
        const q = ecoSpawnAt(best, px, py, pz, clamp(Math.max(scale * rand(0.86, 0.98), (player.len * 1.06) / fishSys.SPECIES[best].len), 0.5, 1.7), p.dir);
        if (!q) continue;
        q._packLeader = p; q._packN = 0; made++;
      }
      if (made) { p._packN = made; window.__eco.packSpawns++; window.__eco.packN += made; }
    }
    return p;
  }
  // （原 preyList/predList 的 filter 每次调用都新建数组；刷鱼判断改为下方 updateSpawner 里的计数循环）

  // ---------- 输入 ----------
  const pointer = { sx: window.innerWidth * 0.5, sy: window.innerHeight * 0.42, has: false, down: false, lastMove: 0, dx0: 0, dy0: 0, t0: 0, moved: 0 };
  let lock = null;      // 锁定的追踪目标（点一下鱼）
  const target = new THREE.Vector3(0, 1.6, 0.6);
  const raycaster = new THREE.Raycaster();
  const _camDir = new THREE.Vector3(), _aimPlane = new THREE.Plane(), _pv = new THREE.Vector3(), _pv2 = new THREE.Vector3();
  function updateTarget() {
    if (lock) {
      if (lock.state === 'swim' && lock.root && lock.root.parent) { target.set(lock.x, lock.y, lock.z); return; }
      lock = null; updateLockInfo(true);
    }
    const active = pointer.has && (pointer.down || performance.now() - pointer.lastMove < 700);
    if (!active) { target.set(player.x, player.y, player.z); return; }
    // 3D 虚拟摇杆式方向：屏幕中心 = 朝镜头水平前方游（前进）；往上推 = 上浮；往左右推 = 边前进边转向；转镜头后同理。
    const px = (pointer.sx / window.innerWidth) * 2 - 1;            // -1 左 .. +1 右
    const py = -((pointer.sy / window.innerHeight) * 2 - 1);        // -1 下 .. +1 上
    const effYaw = cam.mode === 'fp' ? ((player.yaw || 0) + cam.pan - Math.PI / 2) : cam.yaw;   // cam2：第一人称按鱼头视角（yaw+pan）映射屏幕方位
    const cyw = Math.cos(effYaw), syw = Math.sin(effYaw);
    const fwX = -syw, fwZ = -cyw;                                    // 镜头水平前向
    const rtX = cyw, rtZ = -syw;                                     // 镜头右向
    let dx = fwX + rtX * px * 1.25, dy = py * 1.25, dz = fwZ + rtZ * px * 1.25;
    const l = Math.hypot(dx, dy, dz) || 1;
    dx /= l; dy /= l; dz /= l;
    target.set(player.x + dx * 6, player.y + dy * 6, player.z + dz * 6);
  }
  // 指针状态：swimId = 发起游动的那根指针；第二根手指按下立即转为双指转视角/缩放，不再驱动游动
  let camDrag = null; const touches = new Map(); let pinchD = 0; let swimId = null;
  let camGesture = false;   // cam2：双指转视角手势进行中（松手瞬间重新起算 2s 自由保持）
  let coastT = 0; const COAST_T = 0.9;   // 松手后的滑行惯性时长（速度缓降，不立即停）
  const setPointer = (e) => { if (touches.size >= 2) return; pointer.sx = e.clientX; pointer.sy = e.clientY; pointer.has = true; pointer.lastMove = performance.now(); updateTarget(); };
  function setUserDist(v) {
    cam.userDist = clamp(v, 0.55, 1.9);
    cam.baseDist = cam.baseDist || 19.5;
  }
  canvas.addEventListener('contextmenu', (e) => e.preventDefault());
  // v5.9.1：WebGL context 丢失兜底（iOS Safari 切后台/内存回收时常见 → canvas 变空白）。three 自己会 preventDefault 并在 restored 时重建；
  // 这里再加一层保险：2.5s 内没恢复且已在游戏中 → 自动刷新一次（30s 内只自动刷一次，避免循环）。
  let glLostT = 0;
  canvas.addEventListener('webglcontextlost', (e) => {
    e.preventDefault();
    if (!game.started) return;
    clearTimeout(glLostT);
    glLostT = setTimeout(() => {
      try {
        const last = +(sessionStorage.getItem('fe_glReload') || 0);
        if (Date.now() - last > 30000) { sessionStorage.setItem('fe_glReload', String(Date.now())); location.reload(); }
      } catch (err) { /* ignore */ }
    }, 2500);
  }, false);
  canvas.addEventListener('webglcontextrestored', () => { clearTimeout(glLostT); if (game.started) toast('画面已恢复'); }, false);
  canvas.addEventListener('pointerdown', (e) => {
    if (e.target !== canvas) return;
    touches.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (e.button === 2 || e.shiftKey) {             // 右键 / Shift 拖动 = 转视角，不驱动游动
      camDrag = { x: e.clientX, y: e.clientY, id: e.pointerId };
      if (swimId === e.pointerId) swimId = null;
      pointer.down = false; pointer.has = false;
      return;
    }
    if (touches.size >= 2) {                         // 第二根手指：取消游动，进入双指手势
      if (swimId != null) { swimId = null; pointer.down = false; pointer.has = false; updateTarget(); }
      pinchD = 0;
      return;
    }
    coastT = 0;                                      // 再次按下：结束滑行，立即接管方向
    swimId = e.pointerId; pointer.down = true; pointer.dx0 = e.clientX; pointer.dy0 = e.clientY; pointer.t0 = performance.now(); pointer.moved = 0; setPointer(e);
  });
  canvas.addEventListener('pointermove', (e) => {
    if (camDrag && e.pointerId === camDrag.id) {
      camApplyDrag(e.clientX - camDrag.x, e.clientY - camDrag.y, e.pointerType === 'touch');
      camDrag.x = e.clientX; camDrag.y = e.clientY; cam.manualT = T;
      return;
    }
    const prev = touches.get(e.pointerId);
    if (prev) {
      if (touches.size >= 2) {                       // 双指：拖动 = 转视角，张合 = 拉近/拉远（不驱动游动）
        let other = null;
        touches.forEach((t, id) => { if (id !== e.pointerId) other = t; });
        if (other) {
          const curD = Math.hypot(e.clientX - other.x, e.clientY - other.y);
          if (pinchD > 0 && curD > 4 && Math.abs(curD - pinchD) > 2) setUserDist(cam.userDist * (pinchD / curD));
          pinchD = curD;
        }
        camApplyDrag(e.clientX - prev.x, e.clientY - prev.y, true);   // cam2：双指转视角同样降敏 57% + 死区 + 阻尼
        cam.manualT = T; camGesture = true;
        touches.set(e.pointerId, { x: e.clientX, y: e.clientY });
        return;
      }
      touches.set(e.pointerId, { x: e.clientX, y: e.clientY });
    }
    if (e.pointerType === 'mouse' && !pointer.down && e.buttons === 0) {   // 桌面：鼠标悬停指向游动（保留旧行为）
      if (touches.size === 0) setPointer(e);
      return;
    }
    if (e.pointerId !== swimId) return;              // 只有发起游动的那根指针驱动游动
    if (pointer.down) pointer.moved = Math.max(pointer.moved, Math.hypot(e.clientX - pointer.dx0, e.clientY - pointer.dy0));
    if (pointer.moved > 16 && lock) { lock = null; updateLockInfo(true); }
    setPointer(e);
  });
  // cam2：相机手势（右键/Shift 拖拽 或 双指转视角）结束的那一刻重新起算 CAM_FREE_HOLD(2s)——按住不动一会儿再松手也足 2s 自由保持
  const _endTouch = (e) => {
    const wasDrag = !!(camDrag && camDrag.id === e.pointerId);
    touches.delete(e.pointerId); if (touches.size < 2) pinchD = 0;
    if (wasDrag) camDrag = null;
    if (wasDrag || (camGesture && touches.size < 2)) cam.manualT = T;
    if (touches.size < 2) camGesture = false;
  };
  canvas.addEventListener('wheel', (e) => { e.preventDefault(); setUserDist(cam.userDist * (e.deltaY > 0 ? 1.08 : 0.926)); }, { passive: false });
  // cam2：拖拽 → 相机转角。像素→弧度系数降 57%（0.006→0.0026 / 0.004→0.0017；双指 0.008→0.0034 / 0.005→0.0021），
  // 累计位移 < 1.2px 的手抖进死区不生效；结果写入 dQy/dQp（待应用增量），由主循环按指数阻尼逐帧消费（不硬跟），
  // follow/orbit 落到 cam.yaw/cam.pitch，第一人称落到 cam.pan/cam.tilt（环视，不影响鱼朝向）。
  function camApplyDrag(dx, dy, touch) {
    cam.dzX += dx; cam.dzY += dy;
    if (Math.abs(cam.dzX) >= CAM_DRAG_DEAD) { cam.dQy -= cam.dzX * (touch ? CAM_SENS.yawT : CAM_SENS.yaw); cam.dzX = 0; }
    if (Math.abs(cam.dzY) >= CAM_DRAG_DEAD) { cam.dQp += cam.dzY * (touch ? CAM_SENS.pitchT : CAM_SENS.pitch); cam.dzY = 0; }
    cam.pitchGoal = null;
  }
  function camModeLabel(m) { return m === 'fp' ? '👁 第一视角' : m === 'orbit' ? '🎥 固定' : '🎥 跟随'; }
  function setCamMode(m, quiet) {
    if (CAM_MODES.indexOf(m) < 0) m = 'follow';
    const prev = cam.mode;
    if (m === prev) { const b0 = $('btn-cam'); if (b0) b0.textContent = camModeLabel(m); return; }
    cam.mode = m; cam.manualT = -9;
    // cam2：不硬切——俯仰改为缓变到目标（~0.3s）；相机位置/朝向/FOV 由主循环的 fpK 混合在 CAM_TRANS(0.3s) 内过渡
    cam.pitchGoal = m === 'follow' ? 0.15 : m === 'orbit' ? 0.26 : null;
    cam.dQy = 0; cam.dQp = 0; cam.dzX = 0; cam.dzY = 0;            // 丢弃切换前未消费的拖拽增量
    if (m === 'fp') { cam.pan = 0; cam.tilt = 0; }                  // 进入第一人称：从鱼头正前方开始
    else if (prev === 'fp') { cam.yaw = (player.yaw || 0) - Math.PI / 2; }   // 离开第一人称：第三人称从鱼尾正后方起（过渡=从鱼头往回拉）
    const hudEl = $('hud'); if (hudEl) hudEl.classList.toggle('fp', m === 'fp');   // 准星只在第一人称显示
    const b = $('btn-cam'); if (b) { b.textContent = camModeLabel(m); b.classList.toggle('on', m !== 'orbit'); }
    if (!quiet) toast(m === 'follow' ? '🎥 跟随视角：镜头跟在鱼尾后方' : m === 'fp' ? '👁 第一人称：鱼头视角 · 拖拽可环视' : '🎥 环绕视角：镜头方位自己拖');
  }
  window.__setCamMode = setCamMode;
  window.__camCtl = {
    modes: CAM_MODES, consts: { CAM_TRANS: CAM_TRANS, CAM_SENS: CAM_SENS, CAM_DRAG_DEAD: CAM_DRAG_DEAD, CAM_DRAG_SMOOTH: CAM_DRAG_SMOOTH, CAM_FP: CAM_FP, CAM_FREE_HOLD: CAM_FREE_HOLD },
    mode: () => cam.mode,
    next: () => { camNextMode(); return cam.mode; },
    state: () => ({ mode: cam.mode, yaw: +cam.yaw.toFixed(4), pitch: +cam.pitch.toFixed(4), dist: +cam.dist.toFixed(3), pan: +cam.pan.toFixed(4), tilt: +cam.tilt.toFixed(4),
      fpK: +cam.fpK.toFixed(3), fp: cam.mode === 'fp', fov: +camera.fov.toFixed(2), pGoal: cam.pitchGoal,
      selfHidden: camSelfHidden(), cross: (() => { const e = $('fp-cross'); return !!e && getComputedStyle(e).display !== 'none'; })(),
      btn: ($('btn-cam') || {}).textContent || '', guardN: cam.guardN || 0,
      qy: +cam.dQy.toFixed(4), qp: +cam.dQp.toFixed(4), head: (() => { const v = fpHeadPos(new THREE.Vector3()); return [+v.x.toFixed(3), +v.y.toFixed(3), +v.z.toFixed(3)]; })(),
      dir: (() => { const v = fpViewDir(new THREE.Vector3()); return [+v.x.toFixed(4), +v.y.toFixed(4), +v.z.toFixed(4)]; })() }),
  };
  // cam2：视角循环 跟随 → 第一人称 → 环绕 → 跟随（按钮 / C 键 / V 键）
  function camNextMode() { const i = CAM_MODES.indexOf(cam.mode); setCamMode(CAM_MODES[(i + 1) % CAM_MODES.length]); }
  window.__nextCamMode = camNextMode;
  function camSelfHidden() { return cam.mode === 'fp' || cam.fpK > 0.5; }   // 第一人称（及过渡后半段）隐藏玩家自身模型，避免穿模
  if ($('btn-cam')) $('btn-cam').onclick = (e) => { e.stopPropagation(); camNextMode(); };
  $('btn-zoom-in').onclick = (e) => { e.stopPropagation(); setUserDist(cam.userDist * 0.85); };
  $('btn-zoom-out').onclick = (e) => { e.stopPropagation(); setUserDist(cam.userDist / 0.85); };
  // HUD 按钮上的按下事件一律不传给画面（按钮与 canvas 互不触发）
  ['btn-cam', 'btn-zoom-in', 'btn-zoom-out', 'btn-sound', 'btn-dash', 'btn-stealth'].forEach((id) => { const b = $(id); if (b) b.addEventListener('pointerdown', (e) => e.stopPropagation()); });
  canvas.addEventListener('pointerup', (e) => {
    const owns = (e.pointerId === swimId) || (swimId == null && pointer.down);
    const wasDown = pointer.down && owns, quick = performance.now() - pointer.t0 < 320 && pointer.moved < 14;
    if (owns) {
      swimId = null; pointer.down = false; pointer.has = false; updateTarget();
      if (wasDown && !quick && game.started && player.alive) coastT = COAST_T;   // 松开：保留速度惯性滑行（缓降）
    }
    _endTouch(e);
    if (wasDown && quick && game.started && player.alive) {
      coastT = 0;
      if (lock) { lock = null; updateLockInfo(true); }            // 有锁定时的轻点 = 取消锁定
      else if (!tryLockAt(e.clientX, e.clientY)) dash();
    }
  });
  canvas.addEventListener('pointercancel', (e) => {
    if (e.pointerId === swimId || (swimId == null && pointer.down)) { swimId = null; pointer.down = false; pointer.has = false; updateTarget(); }
    _endTouch(e);
  });
  canvas.addEventListener('pointerleave', (e) => { if (e.pointerType !== 'touch') _endTouch(e); });
  // 点一下屏幕上的动物 → 锁定追踪它（射线到鱼心的距离与鱼半径比较）
  function tryLockAt(sx, sy) {
    raycaster.setFromCamera({ x: (sx / window.innerWidth) * 2 - 1, y: -(sy / window.innerHeight) * 2 + 1 }, camera);
    let best = null, bestT = 1e9;
    for (const f of fishSys.list) {
      if (f.state !== 'swim' || f === player.f) continue;
      const rad = Math.max(1.0, f.len * (f.scale || 1) * 0.55);
      _pv.set(f.x, f.y, f.z);
      const t = _pv2.copy(_pv).sub(raycaster.ray.origin).dot(raycaster.ray.direction);
      if (t < 0.5) continue;
      const d = raycaster.ray.distanceToPoint(_pv);
      if (d < rad && t < bestT) { bestT = t; best = f; }
    }
    if (best) {
      lock = best; audio.click(); updateLockInfo(true);
      const canEat = best.len * (best.scale || 1) <= preyThr();
      toast('🎯 锁定追踪：' + (best.sp.zh || best.sp.name) + (canEat ? '' : '（它比你大，先躲开/长大后吃）') + ' · 轻点取消');
      return true;
    }
    return false;
  }
  const keys = {};
  const KEYMAP = { arrowleft: 'tl', a: 'tl', arrowright: 'tr', d: 'tr', arrowup: 'fw', w: 'fw', arrowdown: 'bk', s: 'bk', z: 'fw', x: 'bk', q: 'u', e: 'd' };
  window.addEventListener('keydown', (e) => {
    if (lbKeyGuard(e)) return;                                 // v8.2：昵称输入卡打开时不触发 W/A/S/D/H 等游戏按键
    const k = e.key.toLowerCase();
    if (KEYMAP[k]) { keys[KEYMAP[k]] = true; if (k.startsWith('arrow')) e.preventDefault(); }
    if (e.key === ' ') { e.preventDefault(); if (game.started) dash(); }
    else if (k === '=' || k === '+') setUserDist(cam.userDist * 0.88);
    else if (k === '-') setUserDist(cam.userDist / 0.88);
    else if (k === 'c' || k === 'v') { camNextMode(); }                   // cam2：切视角循环 跟随 → 第一人称 → 环绕
    else if (k === 'r') { if (cam.mode === 'fp') { cam.tilt = clamp(cam.tilt + 0.06, CAM_FP.tiltMin, CAM_FP.tiltMax); cam.manualT = T; } else { cam.pitch = clamp(cam.pitch + 0.07, CAM_PITCH_MIN, CAM_PITCH_MAX); cam.pitchGoal = null; } }
    else if (k === 'f') { if (cam.mode === 'fp') { cam.tilt = clamp(cam.tilt - 0.06, CAM_FP.tiltMin, CAM_FP.tiltMax); cam.manualT = T; } else { cam.pitch = clamp(cam.pitch - 0.07, CAM_PITCH_MIN, CAM_PITCH_MAX); cam.pitchGoal = null; } }   // cam1：只调俯仰、不再触发 manualT（否则会连带暂停方位跟随 2s）
    else if (k === 'm') toggleMute();
    else if (k === 'h') { if (game.started) setStealth(!player.stealth); }
  });
  window.addEventListener('keyup', (e) => { const k = e.key.toLowerCase(); if (KEYMAP[k]) keys[KEYMAP[k]] = false; });
  window.addEventListener('blur', () => { keys.l = keys.r = keys.u = keys.d = keys.fw = keys.bk = keys.tl = keys.tr = false; pointer.down = false; pointer.has = false; swimId = null; touches.clear(); pinchD = 0; camDrag = null; coastT = 0; });
  // 屏幕上的方向按钮：▲前进 ▼后退 ↺左转 ↻右转（按住生效；只改按键状态，不触发画面游动/视角/缩放）
  [...document.querySelectorAll('#move-pad button')].forEach(b => {
    const k = b.dataset.k;
    const on = (e) => { e.preventDefault(); e.stopPropagation(); keys[k] = true; b.classList.add('press'); };
    const off = (e) => { if (e) { e.preventDefault(); e.stopPropagation(); } keys[k] = false; b.classList.remove('press'); };
    b.addEventListener('pointerdown', on); b.addEventListener('pointerup', off); b.addEventListener('pointerleave', off); b.addEventListener('pointercancel', off);
    b.addEventListener('contextmenu', (e) => e.preventDefault());
  });

  let dashWarnT = -9;
  function dash() {
    if (!player.alive || !game.started || player.dashCd > 0) return;
    const vital = player.vitalT > 0;                          // A 组·活力气泡：冲刺不耗体力 + 冷却减半（0.9s）
    if (!vital && player.stamina < DASH_MIN_STAMINA) {
      if (game.time - dashWarnT > 1.2) { dashWarnT = game.time; toast('体力不足 · 等体力回到 15 再冲刺'); audio.click(); }
      return;
    }
    coastT = 0;
    if (player.stealth) setStealth(false, '🫥 冲刺攻击，隐蔽解除');   // 主动攻击（冲刺）自动解除隐蔽
    if (!vital) player.stamina = Math.max(0, player.stamina - DASH_COST);
    player.dashT = 0.3; player.dashCd = vital ? 0.9 : 1.8; player.invuln = Math.max(player.invuln, 0.4); player.trailT = 0.05;
    gpOnDash();                                                // v8.2 B：冲刺次数（成就）
    audio.click(); audio.bubble();
    env.bubbleBurst(player.x, player.y, player.z, 6);
    spawnDashGhost();
    const el = $('btn-dash'); el.classList.remove('cool'); void el.offsetWidth; el.classList.add('cool');
    hudDirty = true;
  }

  // ---------- 冲刺残影：player.f 身后的淡青色半透明精灵，0.25s 淡出，最多 10 个 ----------
  const ghostTex = (() => {
    const c = document.createElement('canvas'); c.width = 128; c.height = 64; const x = c.getContext('2d');
    x.save(); x.translate(64, 32); x.scale(1, 0.5);
    const g = x.createRadialGradient(0, 0, 4, 0, 0, 58);
    g.addColorStop(0, 'rgba(228, 255, 255, 0.95)'); g.addColorStop(0.45, 'rgba(126, 232, 250, 0.62)'); g.addColorStop(1, 'rgba(126, 232, 250, 0)');
    x.fillStyle = g; x.beginPath(); x.arc(0, 0, 58, 0, TAU); x.fill(); x.restore();
    return new THREE.CanvasTexture(c);
  })();
  const ghosts = [];
  function removeGhost(i) { const g = ghosts[i]; if (!g) return; scene.remove(g.s); g.s.material.dispose(); ghosts.splice(i, 1); }
  function spawnDashGhost() {
    if (!player.f) return;
    while (ghosts.length >= 10) removeGhost(0);
    const mat = new THREE.SpriteMaterial({ map: ghostTex, color: 0x9ff3ff, transparent: true, opacity: 0.55, depthWrite: false });
    const sp = new THREE.Sprite(mat);
    const sc = Math.max(0.9, (player.len || 2) * 0.95);
    const hx = Math.cos(player.yaw || 0), hz = -Math.sin(player.yaw || 0);
    const back = (player.len || 2) * 0.38;
    sp.position.set(player.x - hx * back, player.y, player.z - hz * back);
    sp.scale.set(sc, sc * 0.46, 1);
    sp.renderOrder = 18;
    scene.add(sp);
    ghosts.push({ s: sp, t: 0, life: 0.25, sc });
  }
  function updateGhosts(dt) {
    for (let i = ghosts.length - 1; i >= 0; i--) {
      const g = ghosts[i]; g.t += dt; const k = g.t / g.life;
      g.s.material.opacity = 0.55 * Math.max(0, 1 - k);
      const grow = 1 + 0.16 * k;
      g.s.scale.set(g.sc * grow, g.sc * 0.46 * grow, 1);
      if (k >= 1) removeGhost(i);
    }
  }

  // ---------- 进化粒子：青/金柔光精灵向外炸开（0.9s 内淡出） ----------
  const evoTex = (() => {
    const c = document.createElement('canvas'); c.width = c.height = 64; const x = c.getContext('2d');
    const g = x.createRadialGradient(32, 32, 1, 32, 32, 31);
    g.addColorStop(0, 'rgba(255,255,255,1)'); g.addColorStop(0.4, 'rgba(255,255,255,0.55)'); g.addColorStop(1, 'rgba(255,255,255,0)');
    x.fillStyle = g; x.fillRect(0, 0, 64, 64); return new THREE.CanvasTexture(c);
  })();
  const evoParts = [];
  function evoBurst(x, y, z, n, gold) {
    const cnt = n || 24;
    for (let i = 0; i < cnt && evoParts.length < 48; i++) {
      const mat = new THREE.SpriteMaterial({ map: evoTex, color: (gold || i % 3 === 0) ? 0xffd166 : 0x8ff0ff, transparent: true, opacity: 0.9, depthWrite: false, blending: THREE.AdditiveBlending });
      const sp = new THREE.Sprite(mat);
      const a = Math.random() * TAU, cp = Math.random() * 2 - 1, sp2 = Math.sqrt(Math.max(0, 1 - cp * cp));
      const spd = 2.2 + Math.random() * 3.2;
      const sc = 0.35 + Math.random() * 0.75;
      sp.position.set(x + Math.cos(a) * sp2 * 0.4, y + cp * 0.4, z + Math.sin(a) * sp2 * 0.4);
      sp.scale.setScalar(sc); sp.renderOrder = 22; scene.add(sp);
      evoParts.push({ s: sp, vx: Math.cos(a) * sp2 * spd, vy: cp * spd * 0.8 + 0.6, vz: Math.sin(a) * sp2 * spd, t: 0, life: 0.65 + Math.random() * 0.35, sc });
    }
  }
  function updateEvoParts(dt) {
    for (let i = evoParts.length - 1; i >= 0; i--) {
      const p = evoParts[i]; p.t += dt; const k = p.t / p.life;
      p.s.position.x += p.vx * dt; p.s.position.y += p.vy * dt; p.s.position.z += p.vz * dt;
      p.vx *= Math.pow(0.08, dt); p.vz *= Math.pow(0.08, dt); p.vy = p.vy * Math.pow(0.25, dt) + 0.5 * dt;
      p.s.scale.setScalar(p.sc * (1 + k * 0.9));
      p.s.material.opacity = Math.max(0, 0.92 * (1 - k * k));
      if (k >= 1) { scene.remove(p.s); p.s.material.dispose(); evoParts.splice(i, 1); }
    }
  }

  // ---------- 飘字 / 特效 ----------
  const _ftV = new THREE.Vector3();   // 复用：飘字投影不再每次 new
  function floatText(txt, x, y, z, cls) {
    const v = _ftV.set(x, y, z).project(camera);
    if (v.z > 1) return;
    const el = document.createElement('div');
    el.className = 'float' + (cls ? ' ' + cls : '');
    el.textContent = txt;
    el.style.left = (v.x * 0.5 + 0.5) * window.innerWidth + 'px';
    el.style.top = (-v.y * 0.5 + 0.5) * window.innerHeight + 'px';
    $('fx').appendChild(el);
    setTimeout(() => el.remove(), 1100);
  }
  let toastTimer = 0;
  function toast(msg) {
    const el = $('toast'); el.textContent = msg; el.classList.add('show');
    // 警告条出现即收起操作提示条（手机窄屏二者共用状态卡下方同一位置，避免叠在一起）
    const h = $('hint'); if (h && !h.classList.contains('gone')) { h.classList.add('gone'); clearTimeout(hintTimer); }
    clearTimeout(toastTimer); toastTimer = setTimeout(() => el.classList.remove('show'), 1800);
  }
  const rings = [];
  const ringGeo = new THREE.TorusGeometry(1, 0.05, 6, 44);
  function ringAt(x, y, z, color, R) { return; }
  function ringAt_off(x, y, z, color, R) {
    const m = new THREE.Mesh(ringGeo, new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0.9, blending: THREE.AdditiveBlending, depthWrite: false }));
    m.position.set(x, y, z); scene.add(m); rings.push({ m, t: 0, R: R || 6 });
  }
  function updateRings(dt) {
    for (let i = rings.length - 1; i >= 0; i--) {
      const r = rings[i]; r.t += dt; const k = r.t / 0.55;
      r.m.scale.setScalar(r.R * (0.15 + 0.95 * (1 - Math.pow(1 - k, 2))));
      r.m.material.opacity = 0.85 * Math.pow(1 - k, 1.5);
      if (k >= 1) { scene.remove(r.m); r.m.material.dispose(); rings.splice(i, 1); }
    }
  }

  // 玩家鱼 y 下限：真实沙面高度(x,z) + 到体底的距离（体高一半×scale）+ 0.15 缓冲（不再用常量 WORLD.yMin）
  function playerMinY(x, z) {
    const f = player.f, st = STAGES[player.stage];
    const sc = (f && f.scale) || (st && st.scale) || 1;
    // parts.H / player.len 都是「已含当前形态 scale」的完整体高；但下面的公式还要再乘 sc，
    // 所以 f==null（死亡/结算帧，player.f 已清空）走回退分支时先除回 scale=1，避免 scale 被乘两次（p1 L3：stage20 读数 8.48 vs 真实 -5.3）
    const h = (f && f.parts && f.parts.H) ? f.parts.H : (player.len * 0.4) / sc;
    return env.seabedY(x, z) + h * 0.5 * sc + 0.15;
  }
  function playerHalfH() {   // 玩家鱼体半高（世界单位）= parts.H × scale / 2（与 playerMinY 同一口径）
    const f = player.f;
    const sc = (f && f.scale) || 1;
    const h = (f && f.parts && f.parts.H) ? f.parts.H : (player.len * 0.4) / sc;
    return h * 0.5 * sc;
  }
  // ---------- 玩家移动 ----------
  // ctrl1：体型相关转向模型（航向由输入主导，不再被速度方向每帧覆盖）
  //   · ω(len)=5.8→2.8 rad/s（体长 2.5m→9.5m 线性下降，巨型保底 2.8）：180° 约 0.6s（小）~1.2s（巨）
  //   · 转向角速度一阶加速 τ=0.07→0.13s；松手立即停转（不过冲）；只按 ↺/↻ = 原地转向（不再自动前进）
  //   · 转向辅助（同时前进）：前进速度上限最多 −22%（满舵），水平速度方向以 1.3ω 抓向航向（尾扫切向）
  //   · 滑行/松手阻尼随体型收敛（滑行 1.5→2.4/s，非滑行 3.0→3.6/s；小鱼不变）
  const _yaWrap = (a) => { while (a > Math.PI) a -= Math.PI * 2; while (a < -Math.PI) a += Math.PI * 2; return a; };
  function updatePlayer(dt) {
    const st = STAGES[player.stage];
    const pvx0 = player.x, pvy0 = player.y, pvz0 = player.z;   // 本帧积分前位置 → 礁石碰撞子步重放起点（防冲刺隧穿）
    updateTarget();
    let ax = 0, ay = 0, az = 0, pd = 99;
    const ky = (keys.u ? 1 : 0) - (keys.d ? 1 : 0);
    const turnIn = (keys.tl ? 1 : 0) - (keys.tr ? 1 : 0);
    const kbdCtrl = !!(keys.fw || keys.bk || turnIn);          // 键盘方向控制（含转向）：航向由输入主导
    const sizeK = Math.max(0, Math.min(1, ((player.len || 2.5) - 2.5) / 7.0));
    const turnOmega = 5.8 - 3.0 * sizeK;                       // 5.8（小）→ 2.8（巨型保底）
    const turnTau = 0.07 + 0.06 * sizeK;                       // 转向加速时间常数 0.07→0.13s（≤0.25s）
    if (turnIn) {
      const want = turnIn * turnOmega, tv = player.turnV || 0;
      player.turnV = tv + (want - tv) * (1 - Math.exp(-dt / turnTau));
      player.yaw = (player.yaw || 0) + player.turnV * dt;
    } else player.turnV = 0;                                   // 松手即停转（不过冲）
    const turnMag = Math.min(1, Math.abs(player.turnV || 0) / turnOmega);
    const pActive = pointer.has && (pointer.down || performance.now() - pointer.lastMove < 700);
    if (coastT > 0 && (pActive || keys.fw || keys.bk || keys.tl || keys.tr || keys.u || keys.d || lock)) coastT = 0;   // 有输入立即结束滑行
    const coasting = coastT > 0;
    if (coastT > 0) coastT = Math.max(0, coastT - dt);
    const cyw = Math.cos(cam.yaw), syw = Math.sin(cam.yaw);
    const hx = Math.cos(player.yaw || 0), hz = -Math.sin(player.yaw || 0);
    if (kbdCtrl) {
      // ▲▼ 沿鱼头方向前进/后退（只按 ↺/↻ = 原地转向）；同时按 Q/E 可斜升斜降
      const fwdIn = (keys.fw || keys.bk) ? (keys.bk && !keys.fw ? -0.65 : 1) : 0;
      ax = hx * fwdIn; az = hz * fwdIn; ay = ky * 0.8;
      const l = Math.hypot(ax, ay, az) || 1; ax /= l; ay /= l; az /= l;
    } else if (ky) {
      ay = ky;                                                              // 只按升降 = 原地升/降
    } else if (lock && lock.state === 'swim') {
      // 追踪锁定目标：直线追过去（会跟着它跑，不受镜头方向影响）
      const dx = lock.x - player.x, dy = lock.y - player.y, dz = lock.z - player.z, d = Math.hypot(dx, dy, dz);
      pd = d;
      if (d > 0.25) { ax = dx / d; ay = dy / d; az = dz / d; }
    } else if (pActive) {
      // updateTarget() 已把 target 算好（屏幕方位映射），下面走通用分支
      const dx = target.x - player.x, dy = target.y - player.y, dz = target.z - player.z, d = Math.hypot(dx, dy, dz);
      pd = d;
      if (d > 0.3) { const k = Math.min(1, d / 3.0); ax = dx / d * k; ay = dy / d * k; az = dz / d * k; }
    } else {
      pd = 99;   // 无输入：不再朝玩家自身位置“急刹”，松手后靠惯性滑行、阻力缓降到停
    }
    const boost = player.dashT > 0 ? 1 : 0;
    const acc = (30 + boost * 80) * (st.speed / 7.4);
    player.vx += ax * acc * dt; player.vy += ay * acc * dt; player.vz += az * acc * dt;
    const closeK = (pd < 1.8 || lock) ? Math.max(0, 1 - pd / (lock ? 2.6 : 1.8)) : 0;
    const dragBase = coasting ? 1.5 + 0.9 * sizeK : 3.0 + 0.6 * sizeK;
    const drag = Math.exp(-(dragBase + closeK * 9) * dt);                  // 滑行中阻力更小（小鱼 1.5/3.0 不变；大个体收敛更快）
    player.vx *= drag; player.vy *= drag; player.vz *= drag;
    if (cur.on && !perchedNow(player, playerHalfH())) { player.vx += cur.x * CUR_FORCE * dt; player.vz += cur.z * CUR_FORCE * dt; }   // A 组·洋流：持续推力（静置也会被推着走）；fixqa4：贴顶停稳时不被洋流横推（落顶按住 E 不滑坡）
    // fixqa5 R4-01：主动游走 = 平移输入（W/S/Q/E/鼠标/触摸/锁定追击）；仅 A/D 原地转向不算（贴顶转向不退出贴顶）
    if (keys.fw || keys.bk || keys.u || keys.d || pActive || (lock && lock.state === 'swim')) player._swimT = T;
    const maxv = st.speed * (player.dashT > 0 ? 2.15 : (player.frenzyT > 0 ? 1.18 : 1)) * curFactor(player.vx, player.vz);   // 洋流：顺流 ×1.38 / 逆流 ×0.62
    // 转向辅助：前进中转向 → 前进速度上限降 15–25%（满舵 22%），水平速度方向以 1.3ω 抓向航向（尾扫切向）
    const thrustOn = kbdCtrl && (keys.fw || keys.bk) && !(keys.bk && !keys.fw);
    const maxvEff = (thrustOn && turnMag > 0.05) ? maxv * (1 - 0.22 * turnMag) : maxv;
    const sp = Math.hypot(player.vx, player.vy, player.vz);
    if (sp > maxvEff) { const k = maxvEff / sp; player.vx *= k; player.vy *= k; player.vz *= k; }
    if (kbdCtrl && !(keys.bk && !keys.fw)) {
      const hs = Math.hypot(player.vx, player.vz);
      if (hs > 0.25) {
        const curA = Math.atan2(-player.vz, player.vx);
        const diff = _yaWrap((player.yaw || 0) - curA);
        if (Math.abs(diff) < 2.0) {
          const grip = turnOmega * (0.35 + 0.95 * turnMag);               // 直行 0.35ω 对齐；满舵 1.3ω 抓地
          const stepA = Math.min(Math.abs(diff), grip * dt) * (diff >= 0 ? 1 : -1);
          const na = curA + stepA;
          player.vx = Math.cos(na) * hs; player.vz = -Math.sin(na) * hs;
        }
      }
    }
    // 立体边界：前后左右上下都是实的（海床由 seabedY 决定，海面 yMax）
    player.x = clamp(player.x + player.vx * dt, -WORLD.halfW + 1.5, WORLD.halfW - 1.5);
    player.z = clamp(player.z + player.vz * dt, -WORLD.halfD + 1.5, WORLD.halfD - 1.5);
    const floor = playerMinY(player.x, player.z);
    player.y = clamp(player.y + player.vy * dt, floor, WORLD.yMax - 0.8);
    if (player.y <= floor + 0.01 && player.vy < 0) player.vy = 0;
    if (player.y >= WORLD.yMax - 0.81 && player.vy > 0) player.vy = 0;
    // rls1：取消海域解锁限制——不再有软边界推出/锁定 toast；保留 _nearLocked 字段（恒 null）供旧探针与内部数据读取
    player._nearLocked = null;
    // 礁石柱：不能穿过柱芯；躲进石柱后面 → 隐蔽（大鱼看不见你）
    for (const c of covers) {
      if (player.y < c.top - 0.2) {
        const dx = player.x - c.x, dz = player.z - c.z, dd = Math.hypot(dx, dz) || 0.001;
        if (dd < c.r * 0.5) {
          const kk = c.r * 0.5 / dd;
          player.x = c.x + dx * kk; player.z = c.z + dz * kk;
          if (player.vx * dx + player.vz * dz < 0) { player.vx *= 0.15; player.vz *= 0.15; }
        }
      }
    }
    // 石头实体碰撞（所有礁石/活石/礁石丘/沉船）：鱼体包围球（半径 len×0.46、半高 parts.H×scale/2）不穿模；
    // 活石按视觉轮廓 2~4 层圆柱逐层挡（侧面、俯冲都挡），身体下缘高于石顶才可越过；贴面滑行；迭代推出（A 石推 B 石不互穿）
    const pr = player.len * 0.30;              // stk1：鱼体横向碰撞半径（椭球/胶囊近似：侧向 0.30L，鼻/尾端点 0.12L；不再用 0.46L 大球）
    const fixOX = player.x, fixOY = player.y, fixOZ = player.z;   // fixqa3：积分后位置（本帧净修正的基准点）
    player._onTopPrev = !!player._hitTop; player._hitTop = false;   // fixqa4：上帧落顶状态 → 本帧贴顶判定（perchedNow）；本帧落顶重新置位
    player.tilt += (clamp(Math.atan2(player.vy, Math.max(1.4, Math.hypot(player.vx, player.vz))), -0.95, 0.95) - player.tilt) * Math.min(1, dt * 9);   // v8.2：先定本帧渲染俯仰，端点按倾角算实际高度（horiz 在后面才声明，这里直接算速度模长）
    const tipSin = Math.sin(player.tilt || 0);
    {
      const pyaw = player.yaw || 0, phx = Math.cos(pyaw), phz = -Math.sin(pyaw);
      resolveEntitySolids(player, pr, playerHalfH(), pvx0, pvy0, pvz0, phx, phz, player.len * 0.5, Math.max(0.05, player.len * 0.12), tipSin);   // v8.2 鼻/尾端点同样不入石（0.12L）
    }
    // 石体碰撞/礁石滑开可能把玩家推到更浅的沙面上：按新位置再夹一次，保证鱼体不穿沙
    {
      const floor2 = playerMinY(player.x, player.z);
      if (player.y < floor2) { player.y = floor2; if (player.vy < 0) player.vy = 0; }
    }
    // fixqa5 R4-01：在可见船顶（鱼腹 wreckTopAt ±0.3m、vy≤0）→ 刷新贴顶时刻；贴顶后 1s 内（含受击击退/离开）沉船层不横推
    if (topHoldRefresh(player)) player._topT = T;
    player.hidden = !!coverAt(player.x, player.y + player.len * 0.05, player.z);   // 物理掩体（礁石塔）：大鱼完全看不见
    if (player.stealth) refreshStealthInfo(); else player.stealthDetect = 1;      // 隐蔽技能：刷新地形/速度 → 探测距离倍率
    if (player.comboT > 0) { player.comboT -= dt; if (player.comboT <= 0) { player.comboT = 0; player.combo = 0; } }
    if (player.chomp > 0) player.chomp = Math.max(0, player.chomp - dt / 0.22);
    if (player.biteKick > 0) player.biteKick = Math.max(0, player.biteKick - dt / 0.08);   // r7：咬中 0.08s 微后拉 2%（相机轻冲击）
    if (player.grow > 0) player.grow = Math.max(0, player.grow - dt / 0.5);
    if (player.glowT > 0) { player.glowT -= dt; if (player.glowT <= 0 && player.f) fishSys.setFlash(player.f, false); }
    if (player.hurtT > 0) { player.hurtT -= dt; if (player.hurtT <= 0 && player.f) fishSys.setFlash(player.f, false); }
    if (player.dashT > 0) {
      player.trailT -= dt;
      if (player.trailT <= 0) { player.trailT = 0.05; spawnDashGhost(); }
      player.dashT -= dt;
    } else if (player.stealth) {
      player.stamina -= STEALTH_DRAIN * dt;                      // 隐蔽持续耗体力 10/s
      if (player.stamina <= 0) { player.stamina = 0; setStealth(false, '🫥 体力耗尽，隐蔽解除'); }
    } else player.stamina = Math.min(player.maxStamina, player.stamina + STAMINA_REGEN * dt);
    if (player.dashCd > 0) player.dashCd = Math.max(0, player.dashCd - dt);
    if (player.invuln > 0) player.invuln -= dt;
    if (player.hitFlash > 0) player.hitFlash -= dt;
    const horiz = Math.hypot(player.vx, player.vz);
    if (horiz > 0.7) player.dir = player.vx >= 0 ? 1 : -1;
    if (!kbdCtrl && horiz > 0.7) {
      // 非键盘航向控制（鼠标/触摸/锁定/纯升降/松手滑行）：沿用旧行为，鱼头跟速度方向；倒退滑行（速度与朝向相反）不回写，避免松手后掉头
      const velYaw = Math.atan2(-player.vz, player.vx);
      const followVel = pActive || !!ky || !!(lock && lock.state === 'swim') || Math.abs(_yaWrap(velYaw - (player.yaw || 0))) < Math.PI * 0.5;
      if (followVel) player.yaw = velYaw;
    }
    // v8.2：渲染朝向（速度方向回写 yaw）定稿后，再按最终朝向核对鼻/尾端点（±0.5L）——拐弯/贴石滑行时尖端不入石
    // v8.2：用「渲染朝向」= yaw + 摆头 ±0.07rad（root.rotation.y 同款）核对：大个体 5m 半长 × 0.07rad ≈ 0.35m 摆头位移，按逻辑 yaw 核对会漏
    {
      const _sw = 5.2 + sp * 0.9, tyaw = (player.yaw || 0) + Math.sin(game.time * _sw * 0.5 + 0.3) * 0.07;
      resolveEntitySolids(player, pr, playerHalfH(), undefined, undefined, undefined, Math.cos(tyaw), -Math.sin(tyaw), player.len * 0.5, Math.max(0.05, player.len * 0.12), tipSin);
      // fixqa A-07：朝向复检推出可能改 x/z（贴沙时到更高沙面）→ 再夹一次沙面，鱼腹不再入沙（旧版只在第一次解算后夹）
      const floor3 = playerMinY(player.x, player.z);
      if (player.y < floor3) { player.y = floor3; if (player.vy < 0) player.vy = 0; }
      // fixqa5 R4-01：朝向复检后仍在可见船顶 → 再刷新一次贴顶时刻（刚落顶/贴顶当帧就生效）
      if (topHoldRefresh(player)) player._topT = T;
      // fixqa5 R4-02：贴顶后 1s 内横向修正限速 ≤0.15m/帧（残余推出清零、不跨帧累积成 0.9m/帧 传送带；垂直落顶不受影响）
      if (player._topT !== undefined && (T - player._topT) < TOP_GRACE_T) {
        const hcx = player.x - fixOX, hcz = player.z - fixOZ, hcm = Math.hypot(hcx, hcz);
        if (hcm > 0.15) { const hk = 0.15 / hcm; player.x = fixOX + hcx * hk; player.z = fixOZ + hcz * hk; }
      }
      // fixqa3 A-04/R2-01/R2-02/R2-05：解算完成后按「本帧净位置修正」限速 —— 从积分后位置 (fixOX..) 到当前解算结果的位移若 > 预算
      //   （min(1.5m, max(0.6m, 0.35L))，满足 ≤max(0.6,0.35L) 口径），按同方向等比缩回预算内；残余穿透下一帧继续解。
      //   （解算器内部不再被逐 primitive 预算饿死：鼻/尾端点、多轮推出都先完整解算，再对净修正统一限速 → WORLD-008 接触精度不变）
      {
        const dxc = player.x - fixOX, dyc = player.y - fixOY, dzc = player.z - fixOZ;
        const mag = Math.hypot(dxc, dyc, dzc), budget = Math.min(0.9, Math.max(0.6, 0.35 * player.len));
        const ix = fixOX - pvx0, iy = fixOY - pvy0, iz = fixOZ - pvz0;   // 本帧积分位移（prev → 积分后位置）
        player._fixUse = mag;
        let exempt = false;
        if (mag > budget) {
          if (player.dashT > 0) exempt = true;                                        // 冲刺帧（2.15× 速度 + 子步防隧穿）：解算器保持全量推出，不限速
          else if (!keys.fw && !keys.bk && !keys.u && !keys.d && !keys.tl && !keys.tr && Math.hypot(player.vx, player.vy, player.vz) < 0.3) {
            // 传送/刷新入石心（无按键 + 静止 + 深嵌 >1m，正常游动残留 ≤ 每帧预算）→ 本帧解除限速一次推出（WORLD-008 传送入石心用例）
            // fixqa5 R4-01：豁免要求「鱼心圆 0.30L」深嵌 >1m 且重叠层顶不低过鱼心 0.1m —— 旧版用整条宽胶囊（solidPenAt），受击击退后悬停在甲板上方时鼻尖/体侧顶到桅/栏杆也判深嵌 → 豁免单帧弹 2.3–5.7m（N-06 帧预算漏洞同族）
            const pt = { x: fixOX, y: fixOY, z: fixOZ };
            let pre = 0, topNear = -1e9;
            { const phh2 = playerHalfH(), nearP = collectNearSolids(pt.x, pt.z, pr);
              for (let i = 0; i < nearP.length; i++) {
                const s2 = nearP[i]; if (s2.far) continue;
                const Ls2 = (s2.layers && s2.layers.length) ? s2.layers : [{ x: s2.x, z: s2.z, y0: (s2.y0 !== undefined ? s2.y0 : -1e9), y1: (s2.top !== undefined ? s2.top : 1e9), r: s2.r, hs: s2.hs }];
                for (let k = 0; k < Ls2.length; k++) { const L2 = Ls2[k]; if (pt.y - phh2 >= L2.y1 || pt.y + phh2 <= L2.y0) continue; const g2 = shapeGap(pt.x, pt.z, L2.x, L2.z, L2.r, L2.hs, pr); if (g2 < 0) { if (-g2 > pre) pre = -g2; if (L2.y1 > topNear) topNear = L2.y1; } }
              }
            }
            if (pre > 1.0 && topNear >= pt.y - 0.1) exempt = true;
          }
        }
        player._fixClamp = (mag > budget && !exempt) ? (player._fixClamp || 0) + 1 : (player._fixClamp || 0);
        if (mag > 0 && !exempt) {
          // fixqa4 R2-01/N-04：预算 = 整帧位移 |积分 + 修正| ≤ min(0.9m, max(0.6m, 0.35L))（旧版只限「修正 ≤1.0m」→ 再叠加当帧积分位移，落顶/楔形脱困单帧 1.02–1.28m）。
          //   解 |I + a·C|² ≤ b² 求 a（I=积分位移、C=净修正）：反向（撞墙被推回，2·I·C<0）时 a≈1 全量解算不产生残余穿透；
          //   同向（落顶/脱困与积分同向）时 a 自动缩到剩余预算 → 单帧位移恒 ≤ b。
          const i2 = ix * ix + iy * iy + iz * iz, c2 = mag * mag, ci = ix * dxc + iy * dyc + iz * dzc;
          if (i2 + c2 + 2 * ci > budget * budget + 1e-9) {
            const disc = ci * ci - c2 * (i2 - budget * budget);
            let a = disc >= 0 ? (-ci + Math.sqrt(disc)) / c2 : 0;
            a = Math.max(0, Math.min(1, a));
            player.x = fixOX + dxc * a; player.y = fixOY + dyc * a; player.z = fixOZ + dzc * a;
            const fl3 = playerMinY(player.x, player.z); if (player.y < fl3) player.y = fl3;
            player.x = clamp(player.x, -WORLD.halfW + 1.5, WORLD.halfW - 1.5); player.z = clamp(player.z, -WORLD.halfD + 1.5, WORLD.halfD - 1.5);
          }
        }
      }
    }
    const f = player.f;
    if (f) {
      f.x = player.x; f.y = player.y; f.z = player.z;
      const sw = 5.2 + sp * 0.9, tp = game.time * sw;
      const ampT = 0.34 + 0.36 * Math.min(1, sp / maxv);
      f.root.position.set(player.x, player.y, player.z);
      f.root.rotation.set(0, player.yaw + Math.sin(tp * 0.5 + 0.3) * 0.07, player.tilt);
      const gs = player.grow > 0 ? 0.13 * Math.sin(player.grow * Math.PI * 2.0) : 0;     // 吃掉后轻微弹一下
      f.root.scale.set(st.scale * (1 + 0.16 * player.chomp + gs), st.scale * (1 - 0.14 * player.chomp + gs * 0.6), st.scale * (1 + 0.16 * player.chomp + gs));
      if (f.swim && f.swim.ampU) {
        if (!f.swimAmpBase) f.swimAmpBase = f.swim.ampU.value;
        f.swim.ampU.value = f.swimAmpBase * (0.55 + 0.55 * Math.min(1.05, sp / Math.max(1, maxv)));
      }
      if (f.parts.tail) { f.parts.tail.rotation.y = Math.sin(tp) * Math.min(0.95, ampT * 1.35); f.parts.tail.rotation.z = Math.sin(tp + 0.9) * ampT * 0.85; }
      // glb 骨骼鱼（玩家）：同 NPC 的 S 形身体行波；玩家偏航角速度 → f.yawV，转弯时躯干向内侧弯 0.12 rad
      if (f.glb) {
        const _py = player.yaw, _py0 = (f._pyaw === undefined ? _py : f._pyaw);
        let _dy = _py - _py0; while (_dy > Math.PI) _dy -= Math.PI * 2; while (_dy < -Math.PI) _dy += Math.PI * 2;
        f._pyaw = _py; f.yawV = _dy / Math.max(0.001, dt);
        f.flapBase = f.flapBase || 5; f.flapK = 1;
        if (fishSys.wagGlb) fishSys.wagGlb(f, tp + f.phase, 0.55 + 0.55 * Math.min(1.05, sp / Math.max(1, maxv)), dt);
        if (fishSys.driveJaw) { fishSys.driveJaw(f, T, dt, player.dashT > 0); clampBiteLunge(f, player.x, player.y, player.z); }   // j1 玩家鱼口裂；r7 lunge 视觉限幅
      }
      if (f.parts.fins) { const fins = f.parts.fins; for (let k = 0; k < fins.length; k++) fins[k].rotation.z = Math.sin(game.time * sw * 0.8 + k * 1.6) * 0.2; }
      if (f.parts.flippers) { const flp = f.parts.flippers; for (let k = 0; k < flp.length; k++) flp[k].piv.rotation.x = flp[k].side * Math.sin(game.time * 3.0 + k * 1.1) * 0.4; }
    }
    player.bubbleT -= dt;
    if (sp > 3.4 && player.bubbleT <= 0) { player.bubbleT = 0.17; env.bubbleBurst(player.x - player.dir * player.len * 0.35, player.y - 0.25, player.z, 1); }
    if (player.dashT > 0) gpDashAcc += Math.hypot(player.x - pvx0, player.y - pvy0, player.z - pvz0);   // v8.2 B：冲刺距离（每日任务）
  }

  // ---------- 大鱼吃小鱼：AI 行为 + 吃 / 被咬 ----------
  let warnT = -99;
  let angerToastT = -99;               // 「它被激怒了！」独立 5s 节流（同 warnT 规则；不与「被盯上了」互相吞提示）
  let stunToastT = -99;                // A 组：冲刺撞晕掠食者提示 1.5s 节流
  const _aiList = [], _sepList = [];   // 复用缓冲：避免每帧 slice/filter 分配新数组
  // v3.3 行为状态机：只在现有 AI 条件上分层打标签，不改任何数值/碰撞/捕获逻辑
  const AI_DWELL = 0.3;                // 最小驻留时间(s)：防抖动
  const AI_PRI = { IDLE: 0, SCHOOLING: 1, ALERT: 2, HUNT: 2, SEARCH: 2, ESCAPE: 4, FLEE: 4, ATTACK: 4, EAT: 5 };
  // ---------- d1 掠食者主动猎杀玩家 ----------
  // 原实现的三处硬伤：① 追击速度 = 玩家阶段速度 × 0.76~0.88（永远追不上正常游动的玩家）；② 4s 或 10.5m 就放弃并 ESCAPE 游走（只会在 7.2m 内重新发现）；
  // ③ 发现距离固定 7.2m。→ 玩家只要在游动就几乎不会被咬。现在：体型 ≥ 玩家 1.02× 的掠食者发现即 ALERT→CHASE→ATTACK，追丢后在最后目击点 SEARCH 2.5s 再回巡逻。
  const PRED_EDIBLE_K = 1.02;            // 掠食者把玩家当猎物：掠食者体长 > 玩家 ×1.02（原 1.08；0.92~1.08 之间的鱼以前只领地驱赶）
  const PRED_ALERT_T = 0.4;              // ALERT 警戒（发现→转身）时长
  const PRED_CHASE_T = 8.0;              // 单次追击最长时间（原 4.0s）
  const PRED_LOSE_DIST = 14.0;           // 追丢距离（原 10.5m）
  const PRED_SEARCH_T = 2.5;             // 追丢后在最后目击点 SEARCH 的时长（2~3s）
  const PRED_REST_T = 1.0;               // 咬中后的冷却（原 1.6s）
  const PRED_REST_AFTER_SEARCH = 0.9;    // SEARCH 无果回巡逻前的短暂冷却
  function predVision(fl) { return clamp(8.2 + fl * 1.0, 8.2, 13.5); }   // 掠食者对玩家的发现距离：体型越大看得越远（原固定 7.2m）
  function predSenseRange(fl) { return Math.max(STEALTH_BASE_SENSE, predVision(fl)) * senseK(); }   // 隐蔽（地形/速度倍率）/ 墨汁（×0.25）→ 取更强不叠加
  function setAI(f, want) {
    if (f.ai === undefined) { f.ai = 'IDLE'; f.aiT = 0; }
    if (f.ai === want) return;
    if (f.aiT < AI_DWELL && AI_PRI[want] <= AI_PRI[f.ai]) return;   // 驻留期内只允许升级到更高优先级（如 FLEE/ATTACK/ESCAPE）
    f.ai = want; f.aiT = 0;
  }
  const FISH_LOD_D2 = 70 * 70;         // 远景 LOD：离玩家 > 70m 的 NPC 鱼隐藏（雾里已看不清）
  const FISH_LOD_SHOW_D2 = 66 * 66;    // n2 滞回：< 66m 才重新显示（防止在 70m 边界反复消隐/出现）
  // 渲染端降 draw call（只切 visible，不改模型/行为/碰撞/捕获；玩家鱼与近景鱼完全不动）：
  //  LOD1 中远（>16m 进，<12m 出）：只隐藏纯装饰小件（包围球半径 < 主体 12% 的 Mesh：眼珠/高光/小棘等），保轮廓；
  //  LOD2 远（>38m 进，<30m 出）：只保留主体 Mesh + 尾，鳍/眼等全部小件隐藏（每条省 10~35 次 draw call）。
  // 注：updateSpawner 会在水平距离 view.halfW+26 外回收 NPC 鱼（1280×800 开局约 33m；大鱼阶段镜头拉远后 ~44m），
  //     所以 38m 档主要在大体型/宽屏生效，16m 档让常规 1280×800 鱼群也有实际收益。
  const FISH_LOD_TINY_ON_D2 = 16 * 16, FISH_LOD_TINY_OFF_D2 = 12 * 12;
  const FISH_LOD_FAR_ON_D2 = 38 * 38, FISH_LOD_FAR_OFF_D2 = 30 * 30;
  const FISH_LOD_TINY_R = 0.12;
  function fishLodInfo(f) {
    if (f._lodInfo) return f._lodInfo;
    // 主体：body 子树第一个 Mesh（各 builder 的主体）+ 包围球最大的 Mesh（分节/大鳍型）；尾子树全部保留
    const body = f.parts.body || f.root;
    let first = null, big = null, bigR = 0;
    body.traverse((o) => {
      if (!o.isMesh) return;
      if (!first) first = o;
      const g = o.geometry;
      if (!g.boundingSphere) g.computeBoundingSphere();
      const r = (g.boundingSphere ? g.boundingSphere.radius : 0) * Math.max(Math.abs(o.scale.x), Math.abs(o.scale.y), Math.abs(o.scale.z));
      if (r > bigR) { bigR = r; big = o; }
    });
    const keep = new Set();
    if (first) keep.add(first);
    if (big) keep.add(big);
    if (f.parts.tail) f.parts.tail.traverse((o) => { if (o.isMesh) keep.add(o); });
    const all = [], tiny = [], rest = [];
    f.root.traverse((o) => {
      if (!o.isMesh) return;
      all.push(o);
      if (keep.has(o)) return;
      const g = o.geometry;
      if (!g.boundingSphere) g.computeBoundingSphere();
      const r = (g.boundingSphere ? g.boundingSphere.radius : 0) * Math.max(Math.abs(o.scale.x), Math.abs(o.scale.y), Math.abs(o.scale.z));
      if (r < bigR * FISH_LOD_TINY_R) tiny.push(o); else rest.push(o);
    });
    f._lodInfo = { all, tiny, rest };
    return f._lodInfo;
  }
  function applyFishLod(f, tier) {
    const inf = fishLodInfo(f);
    for (let i = 0; i < inf.all.length; i++) inf.all[i].visible = true;
    if (tier >= 1) for (let i = 0; i < inf.tiny.length; i++) inf.tiny[i].visible = false;
    if (tier >= 2) for (let i = 0; i < inf.rest.length; i++) inf.rest[i].visible = false;
  }
  // ---------- NPC 互食（大鱼吃小鱼）：每 0.3s 采样分桶，不在每帧做 O(n²) ----------
  const NPC_EAT_THR = 0.92;       // 可吃 iff 目标长度 <= 掠食者长度 × 0.92（与玩家 preyThr 同规则）
  const NPC_MIN_HUNTER = 1.2;     // 太小的鱼（虾/沙丁/幼鱼）不猎食，避免生态被清空
  let ecoT = 0;
  function npcVision(fl) { return clamp(6.5 + fl * 1.2, 6.5, 22); }   // visionRange：体型越大看得越远
  function npcCanEat(pred, prey) {
    if (!pred || !prey || pred === prey) return false;
    if (pred._boss || prey._boss) return false;                  // C 组：深海巨兽不被 NPC 吃、也不吃 NPC
    if (pred.state !== 'swim' || prey.state !== 'swim') return false;
    if (prey === player.f) return false;                         // 只吃 state==='swim' 的 NPC，绝不吃玩家
    if (pred.kind === prey.kind) return false;
    if (!prey.root || !prey.root.parent) return false;
    const pfl = pred.len * (pred.scale || 1), tfl = prey.len * (prey.scale || 1);
    if (tfl > pfl * NPC_EAT_THR) return false;
    if (lock === prey) return false;                             // 不抢玩家锁定的猎物
    const dx = prey.x - player.x, dy = prey.y - player.y, dz = prey.z - player.z;
    if (dx * dx + dy * dy + dz * dz < 1.0) return false;         // 目标在玩家 1.0m 内 → 让给玩家
    return true;
  }
  function _npcPosY(f) { return f.laneY !== undefined ? f.laneY : f.y; }
  function _npcPosZ(f) { return f.laneZ !== undefined ? f.laneZ : f.z; }
  // ---- n2：dt 无关平滑 + 朝向迟滞（修「一抖一抖」：低帧/贴脸时 dir 逐帧反号 → visYaw/bank 来回抽） ----
  function steerLane(f, ty, tz, rY, rZ, dt) {    // n2：lane 追踪带速度状态（6/s 加速）→ 位移 C1 连续，不在一帧内从 0 跳到 3.6 m/s
    const wy = Math.max(-rY, Math.min(rY, (ty - f.laneY) * rY));
    const wz = Math.max(-rZ, Math.min(rZ, (tz - f.laneZ) * rZ));
    const k = 1 - Math.exp(-6 * dt);
    f._vLy = (f._vLy || 0) + (wy - (f._vLy || 0)) * k;
    f._vLz = (f._vLz || 0) + (wz - (f._vLz || 0)) * k;
    f.laneY += f._vLy * dt; f.laneZ += f._vLz * dt;
    f._steered = true;
  }
  function faceDir(f, want, side, dead) {        // 只有目标明确在另一侧(>dead)且掉头冷却(0.28s)结束才反向
    if (want === f.dir) return;
    if ((f._dirCd || 0) > 0 || Math.abs(side) < dead) return;
    f.dir = want; f._dirCd = 0.28;
  }
  function refreshNpcEco() {
    const list = fishSys.list, n = list.length;
    const sense = stealthSenseRadius();
    for (let i = 0; i < n; i++) {
      const a = list[i];
      if (a.state !== 'swim' || a === player.f) { a._hunt = null; a._npcThreat = null; continue; }
      if (a._boss) { a._hunt = null; a._npcThreat = null; continue; }   // C 组：深海巨兽不参与 NPC 互食
      if (a._garden) { a._hunt = null; a._npcThreat = null; continue; }   // D 组：花园鳗不捕猎也不被 NPC 捕猎（贴沙静态群）
      const afl = a.len * (a.scale || 1);
      // 1) 分桶：较大的 NPC 在 visionRange 内找最近的可吃小 NPC（_huntCd 每帧在 updateFishAI 里递减）
      if (a._chasing || (a._counterT || 0) > 0 || afl < NPC_MIN_HUNTER) { a._hunt = null; }
      else {
        const ax = a.x, ay = _npcPosY(a), az = _npcPosZ(a);
        const pdx = ax - player.x, pdy = ay - player.y, pdz = az - player.z, pd = Math.hypot(pdx, pdy, pdz);
        const isPrey = player.alive && afl <= preyThr();
        const isPred = player.alive && afl > player.len * PRED_EDIBLE_K && !isFinal();
        if ((isPrey && pd < 3.6) || (isPred && pd < Math.max(6.5, sense + 1.3))) a._hunt = null;   // 玩家优先
        else {
          const vis = npcVision(afl), vis2 = vis * vis;
          let best = null, bestD2 = vis2;
          for (let j = 0; j < n; j++) {
            const b = list[j];
            if (b === a || b._garden || !npcCanEat(a, b)) continue;
            const dx = b.x - ax, dy = _npcPosY(b) - ay, dz = _npcPosZ(b) - az, d2 = dx * dx + dy * dy + dz * dz;
            if (d2 < bestD2) { bestD2 = d2; best = b; }
          }
          if (best && a._hunt && a._hunt !== best) {      // n2 猎物锁定滞回：原猎物仍可吃、在视野内且不比最近候选远 35% → 沿用（0.3s 采样不再在两只猎物间来回换目标 → 追向每 0.3s 反号）
            const ph = a._hunt;
            if (ph.state === 'swim' && ph.root && ph.root.parent && npcCanEat(a, ph)) {
              const pdx = ph.x - ax, pdy = _npcPosY(ph) - ay, pdz = _npcPosZ(ph) - az, pd2 = pdx * pdx + pdy * pdy + pdz * pdz;
              if (pd2 < vis2 && pd2 < bestD2 * 1.35) { best = ph; bestD2 = pd2; }
            }
          }
          if (best) {
            if (a._hunt !== best) { a._hunt = best; a._huntT = 0; window.__eco.npcHunts++; }
          } else if (a._hunt) a._hunt = null;
        }
      }
      // 2) 小鱼感知附近更大的掠食 NPC → _npcThreat（供 flee 复用）
      let bestT = null, bestTD2 = 6.5 * 6.5;
      if (afl < 6) {
        const ay2 = _npcPosY(a), az2 = _npcPosZ(a);
        for (let j = 0; j < n; j++) {
          const p = list[j];
          if (p === a || p === player.f || p.state !== 'swim' || !p.root || !p.root.parent) continue;
          if (p.kind === a.kind) continue;
          const pfl = p.len * (p.scale || 1);
          if (afl > pfl * NPC_EAT_THR) continue;                  // p 吃不了 a，不算威胁
          const dx = p.x - a.x, dy = _npcPosY(p) - ay2, dz = _npcPosZ(p) - az2, d2 = dx * dx + dy * dy + dz * dz;
          if (d2 < bestTD2) { bestTD2 = d2; bestT = p; }
        }
        if (bestT && a._npcThreat && a._npcThreat.f && a._npcThreat.f !== bestT) {   // n2 威胁锁定滞回：旧威胁仍有效且不比最近候选远 16% → 沿用（防 0.3s 采样在两条威胁间切换 → 逃跑 dir 每 0.3s 反号）
          const pf = a._npcThreat.f;
          if (pf.state === 'swim' && pf.root && pf.root.parent && pf.kind !== a.kind) {
            const pfl = pf.len * (pf.scale || 1);
            if (pfl >= afl / NPC_EAT_THR) {
              const pdx = pf.x - a.x, pdy = _npcPosY(pf) - ay2, pdz = _npcPosZ(pf) - az2, pd2 = pdx * pdx + pdy * pdy + pdz * pdz;
              if (pd2 < 6.5 * 6.5 && pd2 < bestTD2 * 1.35) { bestT = pf; bestTD2 = pd2; }
            }
          }
        }
      }
      a._npcThreat = bestT ? { f: bestT, d: Math.sqrt(bestTD2) } : null;
    }
  }
  function npcEat(prey, pred) {
    if (!prey || !pred || prey === player.f || prey.state !== 'swim' || !prey.root || !prey.root.parent) { window.__eco.badTargets++; return false; }
    if (lock === prey) { lock = null; updateLockInfo(true); }
    prey.state = 'caught'; prey.caughtT = 0; prey.speed = 1.2; prey.baseSpeed = 0; prey._eatenBy = pred;
    pred._biteT = Math.max(pred._biteT || 0, 0.66);              // j1 掠食者咬中 → 0.92↔0.2 咀嚼（0.66s 窗口）
    if (prey._hunt) prey._hunt = null;
    // 掠食者微微成长（相对初始体型封顶 +18%；不改变玩家进化/经验/分数）
    if (!pred._scale0) pred._scale0 = pred.scale || 1;
    pred.scale = Math.min(pred._scale0 * 1.18, (pred.scale || 1) * 1.03);
    if (!pred.kind || pred.kind !== 'puffer') pred.root.scale.setScalar(pred.scale);
    pred._npcEats = (pred._npcEats || 0) + 1;
    window.__eco.npcEat++;
    const key = pred.kind + '>' + prey.kind;
    window.__eco.npcEatKinds[key] = (window.__eco.npcEatKinds[key] || 0) + 1;
    const pfl = pred.len * pred.scale, tfl = prey.len * (prey.scale || 1);
    prey.flash = 0.08; fishSys.setFlash(prey, true);           // r7：被咬中闪白 0.08s → 挣扎摆动 → 被吸入口部缩小
    { const _pyaw = pred.visYaw === undefined ? (pred.dir > 0 ? 0 : Math.PI) : pred.visYaw;
      biteFx(pred.x + Math.cos(_pyaw) * pfl * 0.42, pred.y + pfl * 0.01, pred.z - Math.sin(_pyaw) * pfl * 0.42, _pyaw, pfl, prey); }
    floatText('吞', pred.x, pred.y + pfl * 0.45, pred.z);
    audio.capture(clamp(tfl / 1.8, 0.3, 1.2));
    hudDirty = true;
    return true;
  }

  // NPC 撞石解析（在 fishSys.update 之后调用 → 修正的是最终渲染位置，不会出现「AI 帧碰撞后被游动位移推进石头」的瞬态）：
  // 与玩家同一套多层圆柱 + 鱼体包围球（0.46×体长 + 0.06 余量、半高 parts.H×scale/2）+ 近处空间哈希；
  // n2 行为保留：正对石心（法线切向小）→ 掉头并锁 0.5s；斜擦只滑不反号。
  function resolveNpcSolids() {
    const list = fishSys.list;
    for (let i = 0; i < list.length; i++) {
      const f = list[i];
      if (f.state !== 'swim' || f === player.f || f._boss) continue;   // C 组：巨兽不做 NPC 石头推挤（避免巨型身体被卡在礁石间）
      if (f._garden) { f._hitNx = 0; f._hitNz = 0; f._hitTop = false; continue; }   // D 组：花园鳗贴沙直立、无碰撞/可穿
      const fl = f.len * (f.scale || 1), nbodyR = fl * 0.30 + 0.05, nhalfH = solidBodyHalfH(f);   // stk1：同玩家口径（侧向 0.30L，鼻尾 0.12L）
      const zWob = f.z - (f.laneZ !== undefined ? f.laneZ : f.z);   // f.z 含 sin 摆动项 → 碰撞后回写 laneZ 时扣掉，视觉位置=f.z 不反弹
      f._hitNx = 0; f._hitNz = 0; f._hitTop = false;
      const fyaw = (f.visYaw === undefined ? (f.dir > 0 ? 0 : Math.PI) : f.visYaw), fhx = Math.cos(fyaw), fhz = -Math.sin(fyaw);
      clampBiteLunge(f, f.x, f.y, f.z);                                // v8.2：NPC 咬合 lunge 视觉前伸同样限幅（不把鼻/尾推进石）
      if (resolveEntitySolids(f, nbodyR, nhalfH, f._px0, f._py0, f._pz0, fhx, fhz, fl * 0.5, Math.max(0.05, fl * 0.12), 0)) {
        f.laneZ = f.z - zWob;
        if (f._hitTop) f.laneY = f.y;                                 // 从上方落到石顶：锁在顶面以上
        if (!f._hitTop && Math.abs(f._hitNz) < 0.4 && Math.abs(f._hitNx) > 0.15) {   // 正面撞石（切向分量小）→ 掉头，锁 0.5s
          faceDir(f, f._hitNx >= 0 ? 1 : -1, f._hitNx, 0.15);
          f._dirCd = Math.max(f._dirCd || 0, 0.5);
        }
        if (f.root) f.root.position.set(f.x, f.y, f.z);               // 同步本帧渲染位置
      }
    }
  }
  function updateFishAI(dt) {
    const list = fishSys.list;
    ecoT -= dt;
    if (ecoT <= 0) { ecoT = 0.3; refreshNpcEco(); }   // 0.3s 采样一次（n≤40，O(n²) 约 1600 次，可忽略）
    // 远景/中远 LOD：只在这里控制 NPC 鱼（玩家鱼由主循环里的无敌闪烁逻辑控制，跳过）
    for (let i = 0; i < list.length; i++) {
      const f = list[i];
      if (f === player.f) continue;
      const ldx = f.x - player.x, ldy = f.y - player.y, ldz = f.z - player.z;
      const d2 = ldx * ldx + ldy * ldy + ldz * ldz;
      const far = f._lodFar ? d2 > FISH_LOD_SHOW_D2 : d2 > FISH_LOD_D2;
      if (far !== !!f._lodFar) { f._lodFar = far; f.root.visible = !far; }
      if (far) continue;
      let tier = f._lodTier || 0;
      if (f.state !== 'swim') {                       // 被吞/非游动状态：始终全显
        if (tier !== 0) { f._lodTier = 0; applyFishLod(f, 0); }
        continue;
      }
      let nxt = tier;
      if (tier === 0) { if (d2 > FISH_LOD_FAR_ON_D2) nxt = 2; else if (d2 > FISH_LOD_TINY_ON_D2) nxt = 1; }
      else if (tier === 1) { if (d2 > FISH_LOD_FAR_ON_D2) nxt = 2; else if (d2 < FISH_LOD_TINY_OFF_D2) nxt = 0; }
      else if (d2 < FISH_LOD_FAR_OFF_D2) nxt = d2 > FISH_LOD_TINY_ON_D2 ? 1 : 0;
      if (nxt !== tier) { f._lodTier = nxt; applyFishLod(f, nxt); }
    }
    _aiList.length = 0;
    for (let i = 0; i < list.length; i++) _aiList.push(list[i]);
    // 同种邻鱼探测（10m 内）→ SCHOOLING 判定用
    for (let i = 0; i < _aiList.length; i++) {
      const a = _aiList[i]; let nb = false;
      for (let j = 0; j < _aiList.length; j++) {
        if (j === i) continue;
        const b = _aiList[j];
        if (b.kind !== a.kind) continue;
        const ndx = b.x - a.x, ndy = b.y - a.y, ndz = b.z - a.z;
        if (ndx * ndx + ndy * ndy + ndz * ndz <= 100) { nb = true; break; }
      }
      a._nb = nb;
    }
    for (let ii = 0; ii < _aiList.length; ii++) {
      const f = _aiList[ii];
      if (f.state !== 'swim' || f === player.f || f._boss) continue;   // C 组：深海巨兽走 updateBoss 专用 AI，不进通用掠食/猎物/互食分支
      const fl = f.len * f.scale;
      const dx = f.x - player.x, dy = f.y - player.y, dz = f.z - player.z, d = Math.hypot(dx, dy, dz);
      if (f._seedT > 0) f._seedT -= dt;            // D 组·群惊种子计时（被直接威胁 → 0.45s 内有效，供 fish.js boids 100ms 桶读取）
      if (f._magnet) f._magnet = false;            // D 组：磁力吸取标记每帧由猎物分支重写（非猎物/磁力结束即复位）
      // ---- D 组·花园鳗：沙中直立的静态群（不追不吃不逃）；玩家靠近 3m 缩回沙里（快收 7/s），离开后慢慢伸出（0.9/s）
      if (f._garden) {
        const gd = f._garden;
        const dn = Math.hypot(dx, dz);
        const want = (player.alive && dn < 3.0) ? 0.05 : 1;
        if (gd.rise === undefined) gd.rise = 0;
        const kr = want < gd.rise ? 7.0 : 1.4;
        gd.rise += (want - gd.rise) * (1 - Math.exp(-kr * dt));
        if (Math.abs(gd.rise - want) < 0.01) gd.rise = want;
        const hid = gd.rise < 0.5;
        if (hid && gd.rose) { gd.rose = false; window.__eco.gardenHides = (window.__eco.gardenHides || 0) + 1; }   // 真正“缩回”(先伸出过) 才计数
        if (!hid && gd.rise > 0.35) gd.rose = true;
        f.baseSpeed = 0; f.speed = 0; f._alerted = false; f._chasing = false; f._hunt = null;
        setAI(f, hid ? 'FLEE' : (f._nb ? 'SCHOOLING' : 'IDLE'));
        if (player.alive && gd.rise > 0.55 && d < player.len * 0.44 + fl * 0.12 + 0.06) eatFish(f, fl);   // 露头时贴脸才能吃（缩回沙里吃不到）
        continue;
      }
      // ---- D 组·灯笼鱼：发光点亮度随玩家距离（2.5m 内最亮 → 12m 外回到微光）；写入 f._glowK 由 fish.js 逐帧应用到发光球
      if (f.kind === 'lantern') { const gk = clamp(1 - (d - 2.5) / 9.5, 0, 1); f._glowK = gk * gk * (3 - 2 * gk); }
      // ---- NPC 互食：暂停进食 → 追猎更小 NPC（玩家优先；不抢玩家 1.0m 内 / 已锁定的猎物） ----
      if (f._huntCd > 0) f._huntCd -= dt;
      if (f._eatPause > 0) f._eatPause -= dt;
      if (f._restT > 0) f._restT -= dt;              // 咬后冷却 / 搜索后冷却：所有行为分支都计时（原先只在掠食分支里减，鱼转去捕食 NPC 时会冻结）
      if (f._counterCd > 0) f._counterCd -= dt;
      if (f._dirCd > 0) f._dirCd -= dt;              // n2：掉头冷却计时
      if (f._stunCd > 0) f._stunCd -= dt;            // A 组：冲刺撞击冷却（防同一次冲刺反复触发）
      if (f._hunt && (f._hunt.state !== 'swim' || !f._hunt.root || !f._hunt.root.parent)) { f._hunt = null; f._huntT = 0; }
      // ---- A 组·冲刺撞击（GP-003）：冲刺中撞到「比玩家大且 ≤2.2×」的掠食者 → 眩晕 1.8s（停追/僵住）；撞小鱼 / >2.2× 的大鱼 / 石头不生效 ----
      if (player.alive && player.dashT > 0 && !(f._stunT > 0) && !(f._stunCd > 0) && fl > player.len && fl <= player.len * DASH_STUN_K && d < (player.len + fl) * 0.45) {
        f._stunT = DASH_STUN_T; f._stunCd = 0.8; f._chasing = false; f._counterT = 0; f._alertT = 0; f._searchT = 0; f._hunt = null; f.dash = 0;
        f._stunN = (f._stunN || 0) + 1;
        env.bubbleBurst(f.x, f.y, f.z, 8);
        floatText('眩晕!', f.x, f.y + fl * 0.4, f.z, 'big');
        audio.hit();
        if (game.time - stunToastT > 1.5) { stunToastT = game.time; toast('💥 撞晕了' + (f.sp.zh || f.sp.name) + '！眩晕 ' + DASH_STUN_T + ' 秒'); }
      }
      const senseR = predSenseRange(fl);   // 掠食者发现距离：按体型 8.2~13.5m × 隐蔽/墨汁倍率（≤1）
      const playerThreatens = player.alive && ((fl <= preyThr() && d < 3.4) || (!player.hidden && !isFinal() && fl > player.len * PRED_EDIBLE_K && d < Math.max(6.5, senseR + 0.6)));
      const hunting = !!(f._hunt && !playerThreatens && !f._chasing && !(f._counterT > 0));
      if (f._stunT > 0) {                            // 眩晕：原地僵住（baseSpeed=0 → 速度平滑降到 0）、停追、不反击；巨力珠/狂暴下贴嘴可吞
        f._stunT -= dt;
        f._chasing = false; f._counterT = 0; f._alertT = 0; f._searchT = 0; f._hunt = null; f._huntT = 0;
        f.baseSpeed = 0; f.dash = 0; f._alerted = false; f._fleeHold = 0;
        setAI(f, 'IDLE');
        if (f._stunT <= 0) { f._stunT = 0; f._restT = Math.max(f._restT || 0, PRED_REST_T * 0.5); f._stunCd = 0.3; }
        if (player.alive && fl <= preyThr() && d < player.len * 0.44 + fl * 0.12 + 0.06) eatFish(f, fl);
      } else if (f._storm && !(player.magnetT > 0)) { // ---- A 组·鱼群风暴：绕中心点转圈（不追不吃不逃；玩家靠近照常可吃） ----
        const sv = f._storm;
        sv.a += sv.w * dt;
        const tx = sv.cx + Math.cos(sv.a) * sv.r, tz = sv.cz + Math.sin(sv.a) * sv.r, ty = sv.cy + Math.sin(sv.a * 1.6 + f.phase) * 1.1;
        const hx = tx - f.x;
        if (Math.abs(hx) > 0.5) f.dir = hx >= 0 ? 1 : -1;
        steerLane(f, ty, tz, 5.0, 5.0, dt);
        f.baseSpeed = (f._spd || 1) * 0.95; f.dash = 0; f._alerted = false; f._juke = false; f._fleeHold = 0;
        setAI(f, 'SCHOOLING');
        if (player.alive && fl <= preyThr() && d < player.len * 0.44 + fl * 0.12 + 0.06) eatFish(f, fl);
      } else if (f._eatPause > 0) {                  // 刚吞下 NPC 猎物：短暂停留（缓速 0.25×）
        f.baseSpeed = f._spd * 0.25; setAI(f, 'IDLE');
      } else if (hunting) {
        const t = f._hunt, tfl = t.len * (t.scale || 1);
        if (!npcCanEat(f, t)) { f._hunt = null; f._huntT = 0; }
        else {
          const hdx = t.x - f.x, hdy = _npcPosY(t) - f.laneY, hdz = _npcPosZ(t) - f.laneZ, hd = Math.hypot(hdx, hdy, hdz);
          f._huntT = (f._huntT || 0) + dt;
          faceDir(f, hdx >= 0 ? 1 : -1, hdx, 0.45);             // n2 迟滞+冷却：贴脸/低帧不再每帧左右反号
          steerLane(f, _npcPosY(t), _npcPosZ(t), 3.6, 3.6, dt);
          if (f._burstCd > 0) f._burstCd -= dt;
          if (hd < 4.5 && (f._burstCd || 0) <= 0) { f.dash = Math.max(f.dash || 0, 0.34); f._burstCd = 1.8; }   // 追近爆发扑咬
          f.baseSpeed = Math.min(10, f._spd * 2.5);   // 捕猎冲刺：巡游 2.5×（封顶 10m/s）；prey 受惊逃跑 1.85× 自身巡游速，快鱼仍能逃掉
          setAI(f, hd < 2.2 ? 'ATTACK' : 'HUNT');
          if (hd < fl * 0.30 + tfl * 0.32 + 0.55) f._biteT = Math.max(f._biteT || 0, 0.66);   // j1 掠食者贴近猎物：张嘴啃咬（uJaw→~0.9；0.66 与 fish.js GLB_JAW_BITE_T 一致）
          if (hd < fl * 0.30 + tfl * 0.32 + 0.32) { npcEat(t, f); f._hunt = null; f._huntT = 0; f._eatPause = 0.9; f.baseSpeed = f._spd * 0.25; }
          else if (f._huntT > 5.0 || hd > npcVision(fl) * 1.5) { f._hunt = null; f._huntT = 0; f._huntCd = 1.2; }
        }
      } else if (fl <= preyThr()) {                  // 猎物：靠近就跑（玩家或更大的 NPC 谁近躲谁；NPC 威胁逃得更快）
        if (f._counterT) f._counterT = 0;
        const nt = f._npcThreat;
        const npcClose = !!(nt && nt.d < 4.6 && nt.f && nt.f.state === 'swim' && nt.f.root && nt.f.root.parent);
        const magnet = player.alive && player.magnetT > 0 && d <= MAGNET_R;   // A 组·磁力珠：12m 内可吃小鱼被缓缓吸向玩家
        f._magnet = magnet;          // D 组：被磁力吸引的鱼不参与鱼群聚合/分离（否则分离推力会抵消吸引，吞不到）
        if (magnet) {
          f._alerted = false; f._juke = false; f._fleeHold = 0; f._npcFleeing = false;
          const hx = player.x - f.x;
          faceDir(f, hx >= 0 ? 1 : -1, hx, 0.2);
          steerLane(f, player.y, player.z, 1.7, 1.7, dt);
          f.baseSpeed = f._spd * 0.55; f.dash = 0;
          setAI(f, 'IDLE');
        } else if (d < 3.2 || npcClose) {
          const fromNpc = npcClose && (d >= 3.2 || nt.d < d);
          f._seedT = 0.45;                           // D 组·群惊种子：被玩家/NPC 直接威胁 → 0.45s 内同种同伴（fish.js boids 桶）读到并一起逃散
          const away = fromNpc ? (f.x - nt.f.x) : dx;
          const fleeDir = away >= 0 ? 1 : -1;   // 远离威胁的方向
          f.baseSpeed = f._spd * (fromNpc ? 1.85 : 1.55);
          f._panicFlee = false;
          if (!f._alerted) {
            f._alerted = true; f._juke = false;
            f.dir = fleeDir; f._dirCd = 0.28;                          // 初惊：立即逃离（不经冷却），随后 0.28s 内不再反号
            // 中型猎物（> 0.6 玩家长）：30% 概率不直线逃，而是反向冲刺 0.25s 折返穿过玩家、改变逃跑方向；小鱼只逃
            if (!fromNpc && fl > player.len * 0.6 && Math.random() < 0.3) { f._juke = true; f.dir = -fleeDir; f.dash = Math.max(f.dash || 0, 0.25); }
            else f.dash = Math.max(f.dash || 0, fromNpc ? 0.36 : 0.28);   // 受惊瞬间窜一下（NPC 威胁更快）
          } else if (!fromNpc && f._juke && f.dash > 0) f.dir = -fleeDir;   // 反向冲刺期间：继续朝玩家折返
          else { f._juke = false; faceDir(f, fleeDir, away, 0.5); }        // n2：持续逃跑迟滞+冷却（威胁在正上/正下或刚掉头时不左右抽）
          f._fleeHold = 1.5;                         // 逃离后保持 FLEE 标签 1.5s 再回 IDLE
          setAI(f, 'FLEE');
        } else if (f.sp.school && f._flockAlert && player.alive) {
          // D 组·群惊：4.5m 内同种同伴正在逃（fish.js boids 100ms 桶写 _flockAlert）→ 整群一起逃散，威胁过去后自动重新聚集
          f.baseSpeed = f._spd * 1.45; f._fleeHold = 1.2;
          f._panicFlee = true;                 // 经群惊连锁逃跑 → 不再当「种子」（只有玩家贴脸直接触发的才算种子，威胁消失连锁即停）
          const hx = f.x - player.x;
          if (!f._alerted) {
            f._alerted = true; f._juke = false; f.dir = hx >= 0 ? 1 : -1; f._dirCd = 0.3;
            f.dash = Math.max(f.dash || 0, 0.20);
            window.__eco.flockPanics++;
          } else faceDir(f, hx >= 0 ? 1 : -1, hx, 0.5);
          setAI(f, 'FLEE');
        } else { f.baseSpeed = f._spd; f._alerted = false; f._panicFlee = false; f._juke = false;
          if (f._fleeHold > 0) { f._fleeHold -= dt; setAI(f, 'FLEE'); }
          else if (player.alive && d < 4.5) setAI(f, 'ALERT');                  // 发现玩家：警觉短暂停留（驻留 0.3s）
          else setAI(f, f._nb ? 'SCHOOLING' : 'IDLE');
        }
        if (!magnet) {
          if (npcClose && !f._npcFleeing) { f._npcFleeing = true; window.__eco.npcFlee++; }
          else if (!npcClose) f._npcFleeing = false;
        }
        if (player.alive && player.f && d < 0.55) player.f._biteT = Math.max(player.f._biteT || 0, 0.66);   // j1 贴近可吃目标 <0.55m：玩家鱼张嘴待咬
        if (player.alive && player.f && d < player.len * 0.44 + fl * 0.12 + 0.06 + 0.35) player.f._biteT = Math.max(player.f._biteT || 0, 0.66);   // j1 距咬中半径 0.35m 内：提前张口（0.66 与 fish.js GLB_JAW_BITE_T 一致；续期 → uJaw→~0.9）
        if (player.alive && d < player.len * 0.44 + fl * 0.12 + 0.06) eatFish(f, fl);
      } else if (!isFinal() && fl > player.len * PRED_EDIBLE_K) {   // 掠食者：看到可吃玩家就 ALERT→CHASE→ATTACK；追丢 SEARCH 2.5s 再回巡逻
        const pDash = player.dashT > 0;
        const packFollow = !!(f._packLeader && f._packLeader._chasing && d < 34);   // D 组·群猎：头鱼在追 → 同伴 34m 内跟追（仍需 no hidden/safeT 等条件）
        const canSee = player.alive && !player.hidden && !(f._restT > 0) && game.safeT <= 0 && (d < senseR || packFollow);   // 开局安全期 / 冷却中 / 躲进石头后 / 隐蔽超出探测距离 → 看不见
        // 反击触发：正在追玩家时被玩家冲刺撞到（贴身），或被体型 ≥ 它 0.9 倍的玩家冲刺吓到 → 1.6s 掉头猛扑
        if ((f._counterT || 0) <= 0 && (f._counterCd || 0) <= 0 && f._chasing && !f._cruise && pDash &&
            (d < (player.len + fl) * 0.45 || player.len >= fl * 0.9)) {
          f._counterT = 1.6; f._burstCd = 0; f._chaseT = 0; f.dash = Math.max(f.dash || 0, 0.3);
          if (game.time - angerToastT > 5) { angerToastT = game.time; toast('它被激怒了！'); }   // 同 warnT 的 5s 节流，避免刷屏
        }
        if (f._counterT > 0) {                        // 反击期：不逃，转身加速扑向玩家（标 ATTACK）
          f._counterT -= dt;
          faceDir(f, dx >= 0 ? -1 : 1, dx, 0.45);
          steerLane(f, player.y, player.z, 2.1, 1.5, dt);
          f.baseSpeed = f._spd * 1.2;
          if (player.alive && d < player.len * 0.28 + fl * 0.32 + 0.3) bitePlayer(f, fl);
          setAI(f, 'ATTACK');
          if (f._restT > 0 || !f._chasing) { f._counterT = 0; f._counterCd = 2.5; }   // 反击中咬到了（bitePlayer 会置 _restT/_chasing）→ 结束反击
          else if (f._counterT <= 0) { f._counterT = 0; f._counterCd = 2.5; f._chasing = false; f._chaseT = 0; f._restT = Math.max(f._restT, 0.8); gpOnDodge(f); }   // 反击结束：冷却 2.5s + 暂退 0.8s（ESCAPE）
        } else if (f._cruise) {                       // 巡游鲨鱼：直线路过，不追人，撞上就咬
          f.baseSpeed = f._spd;
          if (player.alive && d < player.len * 0.28 + fl * 0.32 + 0.3) bitePlayer(f, fl);
          setAI(f, 'IDLE');
        } else if (f._chasing) {
          // ---- 追迹 / 追丢搜索（SEARCH）----
          if ((f._searchT || 0) > 0 || !canSee) {
            if ((f._searchT || 0) > 0) f._searchT -= dt;
            else { f._searchT = PRED_SEARCH_T - dt; f._chaseT = 0; f.dash = 0; }   // 刚丢失目标（隐蔽/躲石头后/冲出视野）→ 进入 SEARCH，不立即放弃
            if (f._searchT > PRED_SEARCH_T - 0.8 && canSee && d < 2.2) {   // 玩家就在最后目击点贴脸处 → 重新咬住（其余情况老实搜完 2.5s 再回巡逻）
              f._searchT = 0; f._chaseT = 0; f._burstCd = 0;
            } else if (f._searchT <= 0) {             // 搜完没找到 → 短暂冷却后回巡逻
              f._chasing = false; f._searchT = 0; f._restT = PRED_REST_AFTER_SEARCH;
              gpOnDodge(f);                           // v8.2 B：甩掉一次掠食者追击（每日任务/成就）
              f.baseSpeed = f._spd; setAI(f, 'IDLE');
            } else {                                   // SEARCH：朝最后目击点游、左右张望
              const lx = f._lastX === undefined ? player.x : f._lastX;
              const ly = f._lastY === undefined ? player.y : f._lastY;
              const lz = f._lastZ === undefined ? player.z : f._lastZ;
              const hx = lx - f.x;
              if (Math.abs(hx) > 0.8) faceDir(f, hx >= 0 ? 1 : -1, hx, 0.8);
              else faceDir(f, Math.sin(game.time * 3.2 + (f.phase || 0)) >= 0 ? 1 : -1, 1, 0);
              steerLane(f, ly, lz, 2.0, 1.6, dt);
              f.baseSpeed = f._spd * 1.6;
              setAI(f, 'SEARCH');
            }
          } else {
            // 看得见：咬住不放（比玩家全速略慢 → 一直往前游能慢慢拉开；贴近略快 + 周期爆发 → 要用冲刺/隐蔽/绕石甩掉）
            f._chaseT += dt;
            f._lastX = player.x; f._lastY = player.y; f._lastZ = player.z;
            if (f._burstCd > 0) f._burstCd -= dt;
            if (d < 5.5 && (f._burstCd || 0) <= 0) { f.dash = Math.max(f.dash || 0, 0.34); f._burstCd = 2.2; }   // 掠食者短距爆发
            faceDir(f, dx >= 0 ? -1 : 1, dx, 0.45);
            steerLane(f, player.y, player.z, 2.4, 1.8, dt);
            f.baseSpeed = STAGES[player.stage].speed * (d < 4.5 ? 1.06 : 0.96);
            if (d < player.len * 0.28 + fl * 0.32 + 0.3) bitePlayer(f, fl);
            if (f._chasing) {                          // 没咬中（bitePlayer 会置 _chasing=false / _restT=1.0）
              if (d > PRED_LOSE_DIST || f._chaseT > PRED_CHASE_T) { f._searchT = PRED_SEARCH_T; f._chaseT = 0; f.dash = 0; setAI(f, 'SEARCH'); }
              else setAI(f, d < 3.6 ? 'ATTACK' : 'HUNT');   // 贴近 <3.6m 爆发=ATTACK，追迹中=HUNT
            }
          }
        } else if (canSee) {                           // 发现可吃玩家：ALERT 短暂警觉/转身 → CHASE
          if (!((f._alertT || 0) > 0)) {
            f._alertT = PRED_ALERT_T; f._chaseT = 0; f._searchT = 0;
            f.dash = Math.max(f.dash || 0, 0.16);
            if (game.time - warnT > 5) { warnT = game.time; toast('⚠ 被' + (f.sp.zh || f.sp.name) + '盯上了！往远处游或冲刺甩掉它'); audio.warn(); }
          }
          f._alertT -= dt;
          faceDir(f, dx >= 0 ? -1 : 1, dx, 0.45);
          steerLane(f, player.y, player.z, 1.6, 1.2, dt);
          f.baseSpeed = f._spd * 0.8;
          f._lastX = player.x; f._lastY = player.y; f._lastZ = player.z;
          setAI(f, 'ALERT');
          if (f._alertT <= 0) { f._alertT = 0; f._chasing = true; f._chaseT = 0; f._searchT = 0; }
        } else {
          if (f._chasing) { f._chasing = false; f._searchT = 0; gpOnDodge(f); }   // 追丢/冷却中/玩家躲好 → 结束追击
          f._alertT = 0;
          f.baseSpeed = f._spd;
          if (f._restT > 0) { faceDir(f, dx >= 0 ? 1 : -1, dx, 0.45); setAI(f, 'ESCAPE'); }   // 咬完/被甩掉：游开恢复，结束回 IDLE
          else setAI(f, 'IDLE');
        }
      } else {
        // 中型鱼领地意识：待在出生点附近，玩家贴脸逗留超过 1.2s 就会回头驱赶（加速冲向玩家，撞到只顶开不咬）
        f.baseSpeed = f._spd;
        if (f._homeX === undefined) { f._homeX = f.x; f._homeZ = f.z; f._terrT = 0; f._terrCd = 0; }
        if (f._terrCd > 0) f._terrCd -= dt;
        const hd = Math.hypot(player.x - f._homeX, player.z - f._homeZ);
        if (player.alive && hd < 6.5 && d < 7 && f._terrCd <= 0) {
          f._terrT += dt;
          if (f._terrT > 1.2) { f._terrCd = 4.0; f._terrT = 0; f.dash = 0.45; floatText('领地!', f.x, f.y + f.len * 0.45, f.z); }
        } else f._terrT = Math.max(0, f._terrT - dt * 0.6);
        if (f._terrCd > 3.2) { faceDir(f, dx >= 0 ? -1 : 1, dx, 0.45); f.baseSpeed = f._spd * 1.35; }
        // 状态标签：领地驱赶=ATTACK；玩家更大且贴近=潜在危险 ALERT；有同种邻鱼=SCHOOLING；否则 IDLE
        if (f._terrCd > 3.2) setAI(f, 'ATTACK');
        else if (player.alive && player.len > fl && d < 4.5) setAI(f, 'ALERT');
        else if (player.alive && !player.hidden && d < 4.5) {
          // 不可吃的更大鱼（0.92~1.02× 玩家）：看到玩家 → 转身、缓慢逼近示威（ALERT，只顶不咬；在出生点逗留 >1.2s 才升级为 ATTACK 驱赶）
          faceDir(f, dx >= 0 ? -1 : 1, dx, 0.45); f.baseSpeed = f._spd * (d > 3.2 ? 1.15 : 0.85);
          setAI(f, 'ALERT');
        }
        else setAI(f, f._nb ? 'SCHOOLING' : 'IDLE');
      }
      if (!f._steered) {                                   // n2：不在追踪分支 → lane 速度状态指数回落（下次切入不残留）
        const dk = Math.exp(-6 * dt);
        f._vLy = (f._vLy || 0) * dk; f._vLz = (f._vLz || 0) * dk;
      }
      f._steered = false;
    }
    // 鱼与鱼之间不要叠在一起/穿模：互相推开（并稍微错开高度与水深）
    _sepList.length = 0;
    for (let i = 0; i < list.length; i++) { const f = list[i]; if (f.state === 'swim' && f !== player.f && !f._boss) _sepList.push(f); }
    const sepList = _sepList;
    for (let i = 0; i < sepList.length; i++) {
      const a = sepList[i], sa = a.scale || 1, ra = a.len * sa * 0.46;
      for (let j = i + 1; j < sepList.length; j++) {
        const b = sepList[j], sb = b.scale || 1, rb = b.len * sb * 0.46;
        const dx = b.x - a.x, dz = (b.laneZ !== undefined ? b.laneZ : b.z) - (a.laneZ !== undefined ? a.laneZ : a.z);
        const need = ra + rb;
        if (Math.abs(dx) > need || Math.abs(dz) > need) continue;
        const dy = b.laneY - a.laneY;
        const d = Math.hypot(dx, dy, dz);
        if (d < need) {
          // n2 软分离：指数趋近（3.2/s，dt 无关）+ 双向各半，重叠量连续变化 → 不再每帧硬顶出速度阶跃/来回反推
          // v10：完全同点（d≈0，例如同帧刷出多条同点鱼）原来被 d>0.001 跳过 → 永远叠在一起；改按 (i,j) 取确定性方向推开
          let ux, uy, uz;
          if (d > 0.001) { ux = dx / d; uy = dy / d; uz = dz / d; }
          else {
            const ang = i * 2.3999632 + j * 1.6180339, c = Math.cos(ang), sn = Math.sin(ang);
            ux = c * 0.55; uy = 0.35 * sn; uz = sn; const n = Math.hypot(ux, uy, uz) || 1; ux /= n; uy /= n; uz /= n;
          }
          const push = (need - d) * (1 - Math.exp(-3.2 * dt));
          a.laneY -= uy * push * 0.7; b.laneY += uy * push * 0.7;
          a.laneZ -= uz * push; b.laneZ += uz * push;
          a.x -= ux * push * 0.5; b.x += ux * push * 0.5;
          a.laneY = Math.max(a.laneY, fishSys.floorMinY(a, a.x, a.laneZ !== undefined ? a.laneZ : a.z));
          b.laneY = Math.max(b.laneY, fishSys.floorMinY(b, b.x, b.laneZ !== undefined ? b.laneZ : b.z));
        }
      }
      // 中立鱼也不能穿过玩家；可吃/危险鱼交给吃/咬逻辑
      if (player.alive) {
        const fl = a.len * sa;
        if (fl > preyThr()) {
          const dx = a.x - player.x, dz = (a.laneZ !== undefined ? a.laneZ : a.z) - player.z, dy = a.laneY - player.y;
          // 正在扑咬的掠食者：防重叠环只保持到「咬中半径」内侧一点。原 0.46×掠食者体长 + 0.44×玩家长 的环在体型大时比咬中半径还大
          // （stage8：环 4.5m > 咬中 3.3m）→ 大鱼被顶在嘴够不着的地方，永远咬不到玩家。
          const biteR = player.len * 0.28 + fl * 0.32 + 0.3;
          const lunging = (a._chasing || (a._counterT || 0) > 0) && !a._cruise && fl > player.len * PRED_EDIBLE_K;
          const need = lunging ? Math.min(ra + player.len * 0.44, biteR - 0.1) : ra + player.len * 0.44;
          const d = Math.hypot(dx, dy, dz);
          if (d < need && d > 0.001) {
            const push = need - d;
            a.laneY += dy / d * push * 0.8; a.laneZ += dz / d * push; a.x += dx / d * push * 0.6;
          }
        }
      }
      // 也别钻到海床下面去：y 下限 = 沙面 + 体高一半×scale + 0.15（与 fish.js 游动 clamp 同一公式）
      a.laneY = Math.max(a.laneY, fishSys.floorMinY(a, a.x, a.laneZ !== undefined ? a.laneZ : a.z));
    }
  }
  function eatFish(f, fl) {
    if (!isFinite(fl)) fl = f.len * (f.scale || 1);   // 兜底：自动化脚本按 README 调 __evo.eat(f) 不传 fl 时也不出 NaN
    if (player.stealth) setStealth(false, '🫥 主动啃咬，隐蔽解除');   // 主动攻击（啃咬）自动解除隐蔽
    f.state = 'caught'; f.caughtT = 0; f.speed = 1.2; f.baseSpeed = 0;
    if (lock === f) { lock = null; updateLockInfo(true); }
    player.eaten += 1; player.xp += 1;
    player.combo = player.comboT > 0 ? player.combo + 1 : 1;
    player.comboT = 2.6;
    if (player.combo > player.bestCombo) player.bestCombo = player.combo;
    const cmult = 1 + Math.min(player.combo - 1, 15) * 0.15;
    const gain = Math.round((Math.round(fl * 12) + 10) * cmult * scoreK());   // C 组：生存模式得分 ×1.5（经典 ×1 → 与原式逐位相同）
    player.score += gain;
    gpOnEat(f, fl);                                            // v8.2 B：每日任务/成就（只读事件 + 记录）
    player.hp = Math.min(player.maxHp, player.hp + 1);
    player.chomp = 1;                                          // 咬合挤压
    player.biteKick = 1;                                       // r7：咬中 0.08s 微后拉 2%（相机轻冲击）
    if (player.f) player.f._biteT = 0.66;                     // r7 四阶段咬合 0.66s 窗口（预备→扑咬→咀嚼→吞下）
    player.grow = 1;                                           // 成长弹性缩放
    // r7：掠食者本身不再整身闪白（写实：只让猎物闪白 + 血雾/鳞片/水纹反馈）；保留 grow 弹性与 chomp 挤压
    player.glowT = 0;
    f.flash = 0.08; fishSys.setFlash(f, true);                 // r7 猎物被咬中瞬间闪白 0.08s → 挣扎摆动 → 被吸入口部缩小
    // r7 真实咬合特效：暗红血雾云团 + 鳞片碎屑 + 气泡簇 + 水纹冲击（替代旧星爆 sprite / 塑料肉块）
    { const _yaw = player.yaw || 0, _mx = player.x + Math.cos(_yaw) * player.len * 0.40, _mz = player.z - Math.sin(_yaw) * player.len * 0.40;
      biteFx(_mx, player.y + player.len * 0.01, _mz, _yaw, player.len, f); }
    floatText('+' + gain, f.x, f.y + 0.5, f.z, fl > player.len * 0.55 ? 'big' : '');
    floatText('+1 经验 ' + Math.min(player.xp, player.need) + '/' + player.need, f.x, f.y + 0.02, f.z, 'xp');   // 经验飘字（真实 xp 进度）
    audio.capture(clamp(fl / 1.6, 0.35, 1.8));
    if (player.combo >= 2) { audio.combo(player.combo); showComboTag(); }
    if (player.xp >= player.need) evolve();
    hudDirty = true;
  }
  function evolve() {
    player.stage += 1;
    while (player.stage >= STAGES.length) STAGES.push(makeStage(STAGES.length));
    const st = STAGES[player.stage];
    player.xp = 0; player.need = st.need; player.maxHp = st.hp;
    player.hp = Math.min(player.maxHp, player.hp + Math.round(st.hp * 0.35));
    player.invuln = Math.max(player.invuln, 1.4);
    player.score += Math.round(200 * scoreK());                // C 组：生存模式得分 ×1.5（经典 200 不变）
    makePlayerFish();
    const fl = $('flash'); fl.classList.remove('go'); void fl.offsetWidth; fl.classList.add('go');
    const ev = $('evolve');
    $('ev-name').textContent = st.name;
    $('ev-sub').textContent = st.phaseName + ' · 体型 ' + stageLen(st).toFixed(1) + 'm · 生命 ' + st.hp + ' · 速度 ' + st.speed.toFixed(1);
    ev.classList.remove('hidden'); void ev.offsetWidth;
    ev.style.animation = 'none'; void ev.offsetWidth; ev.style.animation = '';
    clearTimeout(evolveTimer); evolveTimer = setTimeout(() => ev.classList.add('hidden'), 1200);   // fixqa E-04：1.9s → 1.2s（与 CSS evA 同步，少遮 HUD）
    $('hint').classList.add('gone');
    audio.jackpot();
    env.bubbleBurst(player.x, player.y, player.z, 48);
    evoBurst(player.x, player.y, player.z, 28);
    if (game.evoZoomBase == null) game.evoZoomBase = cam.userDist;
    game.evoZoomT = 1.0;
    ringAt(player.x, player.y, player.z, (player.stage + 1) % STAGE_SEQ.length === 0 ? 0xffd166 : 0x7ff0ff, 7);
    toast('进化！你现在是 ' + st.name);
    if (player.stage === STAGE_SEQ.length - 1) {         // 走完 20 形态食物链（虎鲸）：清场庆祝；之后是「远古·XX」继续变大的无尽阶段
      for (const f of fishSys.list.slice()) {
        if (f.state === 'swim' && f.len * f.scale >= player.len * 1.0) { env.bubbleBurst(f.x, f.y, f.z, 10); fishSys.remove(f); }
      }
      toast('👑 海洋食物链顶端！再进化 → 远古形态');
    }
    gpOnEvolve();                                              // v8.2 B：每日任务/成就（进化计数/无伤连击/形态成就）
    if (player.stage >= 8 && !boss.armed8 && boss.count === 0 && boss.phase === 'idle') {   // C 组：首次进化到 stage≥8 → 60–90s 后深海巨兽来袭
      boss.armed8 = true; boss.nextT = rand(BOSS.firstDelay[0], BOSS.firstDelay[1]);
    }
    hudDirty = true;
  }
  let evolveTimer = 0;
  function bitePlayer(f, fl) {
    if (player.invuln > 0 || !player.alive) return;
    f._bitAt = game.time;                                      // v8.2 B：被咬到不算「甩掉追击」
    if (player.stealth) setStealth(false, '🫥 受到攻击，隐蔽解除');   // 被咬/受击自动解除隐蔽
    if (player.shieldT > 0) {                       // 护盾挡一次
      player.shieldT = Math.max(0, player.shieldT - 1.5); player.invuln = 0.9;
      const dx = player.x - f.x, dy = player.y - f.y, dz = player.z - f.z, d = Math.hypot(dx, dy, dz) || 1;
      player.vx = dx / d * 12; player.vy = dy / d * 9; player.vz = dz / d * 12;
      game.shake = 0.12;
    player.hurtT = 0.22; if (player.f) fishSys.setFlash(player.f, true); ringAt(player.x, player.y, player.z, 0x7ff0ff, 3.5);
      audio.warn(); floatText('护盾!', player.x, player.y + player.len * 0.35, player.z);
      hudDirty = true;
      return;
    }
    const dmg = clamp(Math.round(fl * 3.0), 6, 30);
    player.hp -= dmg; player.invuln = 1.1; player.hitFlash = 1.1;
    gpOnHurt();                                                // v8.2 B：受伤 → 无伤进化连击清零
    const dx = player.x - f.x, dy = player.y - f.y, dz = player.z - f.z, d = Math.hypot(dx, dy, dz) || 1;
    player.vx = dx / d * 17; player.vy = dy / d * 13; player.vz = dz / d * 17;
    // 咬完把掠食者推到玩家身体之外并暂时放弃（避免它穿过玩家身体、也避免连续咬导致一直抖）
    const rr = (player.len + fl) * 0.58;
    f.x = player.x - dx / d * rr; f.laneY = f.y = player.y - dy / d * rr; f.laneZ = f.z = player.z - dz / d * rr;
    f.dir = dx >= 0 ? -1 : 1; f._restT = PRED_REST_T; f._chasing = false; f.dash = 0; f._burstCd = 1.2; f._searchT = 0; f._alertT = 0; f._chaseT = 0;
    f._biteT = Math.max(f._biteT || 0, 0.66);                 // j1 掠食者咬中 → 咀嚼
    if (player.f) player.f._jawSoft = Math.max(player.f._jawSoft || 0, 0.40);   // j1 玩家被咬 → 微张嘴
    game.shake = 0.16;
    const hurt = $('hurt'); hurt.classList.remove('on'); void hurt.offsetWidth; hurt.classList.add('on');
    audio.hit(); audio.warn();
    floatText('-' + dmg + '  HP ' + Math.max(0, player.hp), player.x, player.y + player.len * 0.35, player.z, 'red');
    { const _pyaw = f.visYaw === undefined ? (f.dir > 0 ? 0 : Math.PI) : f.visYaw;   // r7：掠食者咬中玩家 → 真实咬合特效从掠食者口部喷出
      biteFx(f.x + Math.cos(_pyaw) * fl * 0.42, f.y + fl * 0.01, f.z - Math.sin(_pyaw) * fl * 0.42, _pyaw, fl, player.f); }
    player.biteKick = Math.max(player.biteKick || 0, 0.8);     // r7：被咬瞬间 0.08s 微后拉
    if (player.hp <= 0) { bloodPuff(player.x, player.y, player.z, 5, 1.4); meatChunks(player.x, player.y, player.z, 5, 1.3); }
    env.bubbleBurst(player.x, player.y, player.z, 8);
    hudDirty = true;
    if (player.hp <= 0) die();
  }
  function die() {
    player.alive = false; player.hp = 0;
    if (player.f) { player.f.state = 'caught'; player.f.caughtT = 0; player.f.speed = 0.6; player.f.baseSpeed = 0; }
    player.f = null;
    game.overT = 0.8; game.shake = 0.45;
    audio.bomb();
    hudDirty = true;
  }

  // ---------- r7 捕食咬合特效（真实向：暗红柔和血雾云团 / 鳞片碎屑 / 气泡簇 / 水纹冲击；全部池化） ----------
  // 预算：桌面活跃上限 ≤72（雾 24 + 鳞片 20 + 气泡 24 + 水纹 4，远低于 120 上限），手机约半（12/10/12/4）；
  // 所有 sprite/mesh 首次创建后进自由池复用（稳态 0 new / 0 dispose，只改 position/scale/opacity/color），对帧率影响 <10%。
  const FX_MOBILE = IS_MOBILE;
  const FX_MIST_MAX = FX_MOBILE ? 12 : 24;
  const FX_FLAKE_MAX = FX_MOBILE ? 10 : 20;
  const FX_BUB_MAX = FX_MOBILE ? 12 : 24;
  const FX_SHOCK_MAX = 4;
  const FX_ACTIVE_MAX = 120;
  // 猎物体色（鳞片碎屑取色）：按鱼种近似主色，缺省银灰
  const PREY_HEX = { clown: 0xe06a22, tang: 0x2f6fbf, yellowtail: 0xd9c24a, butterfly: 0xdcc98c, angel: 0xc9b25a, parrot: 0x3f9a86, grouper: 0x8a6a4a, snapper: 0xc4504a, wrasse: 0x4f8f7a, lionfish: 0xb04a3c, triggerfish: 0xc8873c, sardine: 0xb9c6cc, tuna: 0x5f7f9a, barracuda: 0x7f939c, mahi: 0x3fa07a, sunfish: 0x9fb0a8, shark: 0x7f8c94, whaleshark: 0x6f8f9f, hammerhead: 0x8a9299, orca: 0x2a2f36, turtle: 0x6f8a4a, puffer: 0xb9a35a, angler: 0x5a4a3c, crab: 0xb5562f, octopus: 0xb0605a, squid: 0xc79a8a, shrimp: 0xc98a6a, dolphin: 0x7a8a96, eel: 0x6b7a55, jelly: 0xb8cfe0, manta: 0x3c4650, stingray: 0x6a7a86, golden: 0xd9a63c, seahorse: 0xc99a4a };
  function preyHex(prey) { return (prey && PREY_HEX[prey.kind]) || 0x9aa8b0; }

  // ---- 血雾：柔和云团纹理（白色 alpha，材质 color 染成 #5a1014→#8f1d22 低饱和暗红） ----
  function makeMistTex(seed) {
    const c = document.createElement('canvas'); c.width = c.height = 128; const x = c.getContext('2d');
    let s = seed * 9301 + 49297;
    const rnd = () => { s = (s * 9301 + 49297) % 233280; return s / 233280; };
    for (let i = 0; i < 12; i++) {
      const a = rnd() * TAU, r = i === 0 ? 0 : 12 + rnd() * 28;
      const cx = 64 + Math.cos(a) * r, cy = 64 + Math.sin(a) * r * 0.82, rr = i === 0 ? 46 : 18 + rnd() * 26;
      const g = x.createRadialGradient(cx, cy, 0, cx, cy, rr);
      g.addColorStop(0, 'rgba(255,255,255,' + (i === 0 ? 0.60 : 0.34) + ')');
      g.addColorStop(0.5, 'rgba(255,255,255,' + (i === 0 ? 0.30 : 0.16) + ')');
      g.addColorStop(1, 'rgba(255,255,255,0)');
      x.fillStyle = g; x.beginPath(); x.arc(cx, cy, rr, 0, TAU); x.fill();
    }
    return new THREE.CanvasTexture(c);
  }
  const mistTexs = [makeMistTex(1), makeMistTex(2), makeMistTex(3)];
  const MIST_C0 = new THREE.Color(0x5a1014), MIST_C1 = new THREE.Color(0x8f1d22), _fxC = new THREE.Color();
  const mists = [], mistFree = [];
  function allocMist() {
    if (mistFree.length) { const o = mistFree.pop(); mists.push(o); return o; }
    if (mists.length >= FX_MIST_MAX) { const o = mists.shift(); mists.push(o); return o; }   // 回收最旧并放回队尾（仍留在 mists 里被更新）
    const mat = new THREE.SpriteMaterial({ map: mistTexs[0], transparent: true, opacity: 0, depthWrite: false, depthTest: true, color: 0xffffff });
    const sp = new THREE.Sprite(mat); sp.visible = false; sp.renderOrder = 17; scene.add(sp);
    const o = { s: sp, t: 0, life: 1, size0: 0.3, size1: 0.8, peak: 0.25, vx: 0, vy: 0, vz: 0, drag: 0.4, up: 0.2, rotV: 0, sway: 0.06, ph: 0 };
    mists.push(o); return o;
  }
  function spawnMist(x, y, z, vx, vy, vz, size0, size1, peak, life, ck) {
    const o = allocMist(); const mat = o.s.material;
    mat.map = mistTexs[(Math.random() * mistTexs.length) | 0];
    mat.color.copy(MIST_C0).lerp(MIST_C1, ck === undefined ? Math.random() : ck);
    mat.rotation = Math.random() * TAU; mat.opacity = 0;   // 只换贴图/染色/旋转，不触发材质重编译
    o.s.position.set(x, y, z); o.s.scale.setScalar(size0); o.s.visible = true;
    o.t = 0; o.life = life; o.size0 = size0; o.size1 = size1; o.peak = peak;
    o.vx = vx; o.vy = vy; o.vz = vz; o.drag = 0.45 + Math.random() * 0.5; o.up = 0.10 + Math.random() * 0.16;
    o.rotV = (Math.random() - 0.5) * 0.5; o.sway = 0.05 + Math.random() * 0.07; o.ph = Math.random() * TAU;
    return o;
  }

  // ---- 鳞片碎屑：小薄片（3~8cm）旋转散射 + 逐渐下沉 ----
  const flakeGeo = new THREE.PlaneGeometry(1, 0.66);
  const flakes = [], flakeFree = [];
  function allocFlake() {
    if (flakeFree.length) { const o = flakeFree.pop(); flakes.push(o); return o; }
    if (flakes.length >= FX_FLAKE_MAX) { const o = flakes.shift(); flakes.push(o); return o; }
    const m = new THREE.Mesh(flakeGeo, new THREE.MeshStandardMaterial({ color: 0x9aa8b0, roughness: 0.5, metalness: 0.25, side: THREE.DoubleSide, transparent: true, opacity: 1, depthWrite: true }));
    m.visible = false; scene.add(m);
    const o = { m, t: 0, life: 1, sz: 0.05, vx: 0, vy: 0, vz: 0, rx: 0, ry: 0, rz: 0 };
    flakes.push(o); return o;
  }
  function spawnFlake(x, y, z, hex, vx, vy, vz, sz, life) {
    const o = allocFlake(); const m = o.m;
    m.material.color.setHex(hex); m.position.set(x, y, z);
    m.rotation.set(Math.random() * TAU, Math.random() * TAU, Math.random() * TAU);
    m.scale.set(sz, sz, sz); m.visible = true;
    o.t = 0; o.life = life; o.sz = sz; o.vx = vx; o.vy = vy; o.vz = vz;
    o.rx = (Math.random() - 0.5) * 16; o.ry = (Math.random() - 0.5) * 16; o.rz = (Math.random() - 0.5) * 16;
    return o;
  }

  // ---- 气泡：口部/鳃裂喷出的一簇（大小不一、上飘带摇摆） ----
  const bubTex = (() => {
    const c = document.createElement('canvas'); c.width = c.height = 64; const x = c.getContext('2d');
    const g = x.createRadialGradient(32, 32, 18, 32, 32, 31);
    g.addColorStop(0, 'rgba(255,255,255,0)'); g.addColorStop(0.72, 'rgba(214,240,250,0.10)'); g.addColorStop(0.92, 'rgba(236,250,255,0.78)'); g.addColorStop(1, 'rgba(236,250,255,0)');
    x.fillStyle = g; x.beginPath(); x.arc(32, 32, 31, 0, TAU); x.fill();
    const h = x.createRadialGradient(23, 21, 0, 23, 21, 9);
    h.addColorStop(0, 'rgba(255,255,255,0.85)'); h.addColorStop(1, 'rgba(255,255,255,0)');
    x.fillStyle = h; x.beginPath(); x.arc(23, 21, 9, 0, TAU); x.fill();
    return new THREE.CanvasTexture(c);
  })();
  const bubs = [], bubFree = [];
  function allocBub() {
    if (bubFree.length) { const o = bubFree.pop(); bubs.push(o); return o; }
    if (bubs.length >= FX_BUB_MAX) { const o = bubs.shift(); bubs.push(o); return o; }
    const mat = new THREE.SpriteMaterial({ map: bubTex, transparent: true, opacity: 0, depthWrite: false, depthTest: true, color: 0xdff2ff });
    const sp = new THREE.Sprite(mat); sp.visible = false; sp.renderOrder = 16; scene.add(sp);
    const o = { s: sp, t: 0, life: 1, sz: 0.05, vx: 0, vy: 0, vz: 0, sw: 0.1, ph: 0 };
    bubs.push(o); return o;
  }
  function spawnBub(x, y, z, vx, vy, vz, sz, life) {
    const o = allocBub(); o.s.material.opacity = 0;
    o.s.position.set(x, y, z); o.s.scale.setScalar(sz); o.s.visible = true;
    o.t = 0; o.life = life; o.sz = sz; o.vx = vx; o.vy = vy; o.vz = vz;
    o.sw = 0.06 + Math.random() * 0.10; o.ph = Math.random() * TAU;
    return o;
  }

  // ---- 水纹冲击：咬合瞬间一圈很淡的环形折射波（平面环形 alpha 0.12，0.35s 扩散到 2L） ----
  const shockGeo = new THREE.RingGeometry(0.80, 1.0, 48, 1);
  const shocks = [];
  for (let i = 0; i < FX_SHOCK_MAX; i++) {
    const m = new THREE.Mesh(shockGeo, new THREE.MeshBasicMaterial({ color: 0xd6edf4, transparent: true, opacity: 0, depthWrite: false, depthTest: true, side: THREE.DoubleSide }));
    m.visible = false; m.renderOrder = 15; scene.add(m);
    shocks.push({ m, on: false, t: 0, L: 1 });
  }
  function waterShock(x, y, z, L) {
    let sh = null;
    for (let i = 0; i < shocks.length; i++) if (!shocks[i].on) { sh = shocks[i]; break; }
    if (!sh) sh = shocks[0];                                       // 全忙则复用第一个（0.35s 极短）
    sh.on = true; sh.t = 0; sh.L = L; sh.m.visible = true;
    sh.m.position.set(x, y, z); sh.m.scale.setScalar(L * 0.4);
    sh.m.material.opacity = 0; sh.m.quaternion.copy(camera.quaternion);
    return sh;
  }

  // ---- 对外发射器 ----
  // 血雾（通用）：n 团柔和暗红云团从 (x,y,z) 缓慢扩散 + 上飘；size 为参考体长尺度
  function bloodPuff(x, y, z, n, size) {
    const cnt = Math.max(1, Math.min(FX_MOBILE ? 4 : 6, Math.round(n * (FX_MOBILE ? 0.7 : 0.9))));
    for (let i = 0; i < cnt; i++) {
      const s0 = Math.max(0.18, size * (0.26 + Math.random() * 0.20));
      spawnMist(x + (Math.random() - 0.5) * size * 0.5, y + (Math.random() - 0.5) * size * 0.4, z + (Math.random() - 0.5) * size * 0.5,
        (Math.random() - 0.5) * 0.7, 0.10 + Math.random() * 0.22, (Math.random() - 0.5) * 0.7,
        s0, s0 * (1.7 + Math.random() * 0.5), 0.18 + Math.random() * 0.15, 1.2 + Math.random() * 0.5, Math.random());
    }
  }
  // 鳞片碎屑爆发（6~8 片桌面 / 4~5 片手机；3~8cm；取自猎物体色）
  function scalesBurst(x, y, z, yaw, hex, n, L) {
    const fx = Math.cos(yaw), fz = -Math.sin(yaw);
    const k = clamp(L * 0.34, 0.9, 1.35);
    for (let i = 0; i < n; i++) {
      const sz = (0.030 + Math.random() * 0.045) * k;
      const fwd = 0.5 + Math.random() * 1.4, sd = (Math.random() - 0.5) * 1.5;
      spawnFlake(x + fx * L * 0.08 + (Math.random() - 0.5) * 0.12, y + (Math.random() - 0.5) * 0.10 + L * 0.02, z + fz * L * 0.08 + (Math.random() - 0.5) * 0.12,
        hex, fx * fwd - fz * sd, 0.25 + Math.random() * 0.8, fz * fwd + fx * sd, sz, 1.7 + Math.random() * 0.7);
    }
  }
  // 气泡簇（3~8 个，大小不一，上飘 + 轻摇摆）
  function bubblesBurst(x, y, z, yaw, n, L) {
    const fx = Math.cos(yaw), fz = -Math.sin(yaw);
    for (let i = 0; i < n; i++) {
      const sz = 0.026 + Math.random() * 0.060;
      const fwd = 0.15 + Math.random() * 0.55, sd = (Math.random() - 0.5) * 0.6;
      spawnBub(x + fx * L * 0.06 + (Math.random() - 0.5) * 0.10, y + (Math.random() - 0.5) * 0.10, z + fz * L * 0.06 + (Math.random() - 0.5) * 0.10,
        fx * fwd - fz * sd, 0.25 + Math.random() * 0.55, fz * fwd + fx * sd, sz, 1.3 + Math.random() * 0.9);
    }
  }
  // 一次捕食咬合的全套真实特效（口部位置 x,y,z；yaw 朝向；L 掠食者体长；prey 用于取鳞片色）
  function biteFx(x, y, z, yaw, L, prey) {
    const fx = Math.cos(yaw), fz = -Math.sin(yaw);
    // 水纹冲击：口前一圈极淡环形折射波（0.35s → 2L）
    waterShock(x + fx * L * 0.18, y + L * 0.01, z + fz * L * 0.18, L);
    // 血雾：口部向前喷出（4~6 团；初径 0.24~0.40L → 扩到 0.50~0.80L；峰值透明度 0.18~0.35；1.3~1.8s 消散）
    const nm = FX_MOBILE ? 4 : 6;
    for (let i = 0; i < nm; i++) {
      const sp = 0.45 + Math.random() * 1.0, s0 = L * (0.25 + Math.random() * 0.17);
      spawnMist(x + fx * L * (0.10 + Math.random() * 0.20) + (Math.random() - 0.5) * L * 0.14,
        y + L * (Math.random() - 0.5) * 0.12,
        z + fz * L * (0.10 + Math.random() * 0.20) + (Math.random() - 0.5) * L * 0.14,
        fx * sp + (Math.random() - 0.5) * 0.30, 0.06 + Math.random() * 0.20, fz * sp + (Math.random() - 0.5) * 0.30,
        s0, L * (0.52 + Math.random() * 0.28), 0.20 + Math.random() * 0.15, 1.3 + Math.random() * 0.5, Math.random());
    }
    // 鳞片碎屑：6~10 片（手机 5），3~8cm，取自猎物体色
    scalesBurst(x, y, z, yaw, preyHex(prey), FX_MOBILE ? 5 : 8, L);
    // 气泡簇：3~8 个（手机 4）
    bubblesBurst(x, y, z, yaw, FX_MOBILE ? 4 : 6, L);
  }
  // 兼容旧接口（__evo.chompFx）：不再画卡通星爆，改为咬合水纹 + 气泡
  function chompFx(x, y, dir, size) {
    const yaw = dir < 0 ? Math.PI : 0;
    waterShock(x, y, player.z, size * 2.0);
    bubblesBurst(x, y, player.z, yaw, FX_MOBILE ? 3 : 5, size * 2.0);
  }
  // 旧肉块接口 → 少量暗色鳞片/肉屑（向下沉）
  function meatChunks(x, y, z, n, k) {
    const cnt = FX_MOBILE ? Math.min(4, n) : Math.min(8, n + 1);
    for (let i = 0; i < cnt; i++) {
      const sz = k * (0.030 + Math.random() * 0.04);
      spawnFlake(x + (Math.random() - 0.5) * 0.3, y + (Math.random() - 0.5) * 0.25, z + (Math.random() - 0.5) * 0.3, i & 1 ? 0x6e2f2a : 0x8a3a32,
        (Math.random() - 0.5) * 1.8, 0.5 + Math.random() * 1.2, (Math.random() - 0.5) * 1.8, sz, 1.5 + Math.random() * 0.6);
    }
  }
  function updateChomps(dt) { /* r7：旧星爆 sprite 已移除，全部特效走 updateFx 池 */ }
  function updateFx(dt) {
    // 血雾云团：缓慢扩张 + 上飘 + 淡出
    for (let i = mists.length - 1; i >= 0; i--) {
      const m = mists[i]; m.t += dt; const k = m.t / m.life;
      if (k >= 1) { m.s.visible = false; mists.splice(i, 1); mistFree.push(m); continue; }
      const sz = m.size0 + (m.size1 - m.size0) * (1 - Math.pow(1 - k, 2.2));
      m.s.scale.setScalar(sz);
      m.s.material.opacity = m.peak * Math.min(1, m.t / 0.12) * Math.pow(1 - k, 1.35);
      const dg = Math.pow(0.25, dt);
      m.vx *= dg; m.vz *= dg; m.vy = m.vy * Math.pow(0.55, dt) + m.up * dt;
      m.s.position.x += m.vx * dt + Math.sin(m.t * 1.7 + m.ph) * m.sway * dt;
      m.s.position.y += m.vy * dt;
      m.s.position.z += m.vz * dt + Math.cos(m.t * 1.3 + m.ph) * m.sway * dt;
      m.s.material.rotation += m.rotV * dt;
    }
    // 鳞片：散射翻滚 + 逐渐下沉（水体阻尼）
    for (let i = flakes.length - 1; i >= 0; i--) {
      const c = flakes[i]; c.t += dt;
      if (c.t >= c.life) { c.m.visible = false; flakes.splice(i, 1); flakeFree.push(c); continue; }
      c.vy -= 2.1 * dt; c.vy = Math.max(-0.55, c.vy);
      const dg = Math.pow(0.22, dt); c.vx *= dg; c.vz *= dg;
      c.m.position.x += c.vx * dt; c.m.position.y += c.vy * dt; c.m.position.z += c.vz * dt;
      c.m.rotation.x += c.rx * dt; c.m.rotation.y += c.ry * dt; c.m.rotation.z += c.rz * dt;
      const fade = Math.min(1, (c.life - c.t) / 0.45);
      c.m.scale.setScalar(c.sz * Math.max(0.05, fade));
    }
    // 气泡：上浮加速 + 左右摇摆 + 到水面/寿命消散
    for (let i = bubs.length - 1; i >= 0; i--) {
      const b = bubs[i]; b.t += dt; const k = b.t / b.life;
      if (k >= 1) { b.s.visible = false; bubs.splice(i, 1); bubFree.push(b); continue; }
      b.vy = Math.min(1.7, b.vy + 0.85 * dt);
      const dg = Math.pow(0.5, dt); b.vx *= dg; b.vz *= dg;
      b.s.position.x += b.vx * dt + Math.sin(b.t * 3.1 + b.ph) * b.sw * dt;
      b.s.position.y += b.vy * dt;
      b.s.position.z += b.vz * dt + Math.cos(b.t * 2.6 + b.ph) * b.sw * dt;
      b.s.scale.setScalar(b.sz * (1 + 0.15 * k));
      b.s.material.opacity = 0.55 * Math.min(1, b.t / 0.08) * Math.pow(1 - k, 1.2);
    }
    // 水纹冲击环：面向镜头、0.35s 扩散到 2L、alpha 0.12 淡出
    for (let i = 0; i < shocks.length; i++) {
      const sh = shocks[i]; if (!sh.on) continue;
      sh.t += dt; const k = sh.t / 0.35;
      if (k >= 1) { sh.on = false; sh.m.visible = false; sh.m.material.opacity = 0; continue; }
      const e = 1 - Math.pow(1 - k, 2.4);
      sh.m.scale.setScalar(sh.L * (0.4 + 1.6 * e));
      sh.m.material.opacity = 0.12 * Math.pow(1 - k, 1.25);
      sh.m.quaternion.copy(camera.quaternion);
    }
  }
  function fxInfo() {
    let act = mists.length + flakes.length + bubs.length;
    for (let i = 0; i < shocks.length; i++) if (shocks[i].on) act++;
    // 血雾颜色/透明度实测（当前活跃云团按 material.opacity 加权）
    let mr = 0, mg = 0, mb = 0, mo = 0, omin = 1, omax = 0;
    for (let i = 0; i < mists.length; i++) {
      const mat = mists[i].s.material, op = mat.opacity, hx = mat.color.getHex();
      const c = [(hx >> 16) & 255, (hx >> 8) & 255, hx & 255];
      mr += c[0] * op; mg += c[1] * op; mb += c[2] * op; mo += op;
      if (op < omin) omin = op; if (op > omax) omax = op;
    }
    return { mist: mists.length, flake: flakes.length, bub: bubs.length, shock: shocks.length, active: act, max: FX_ACTIVE_MAX, mobile: !!FX_MOBILE,
      mistRGB: mo > 0.001 ? [Math.round(mr / mo), Math.round(mg / mo), Math.round(mb / mo)] : null,
      mistOp: mists.length ? [+omin.toFixed(3), +omax.toFixed(3), +(mo / mists.length).toFixed(3)] : null };
  }

  // ---------- 道具：护盾 / 狂暴 / 珍珠 ＋ A 组新增：墨汁隐身 / 磁力珠 / 活力气泡 / 巨力珠 ----------
  const PICKUPS = {
    shield: { icon: '🛡', color: 0x6fe6ff },
    frenzy: { icon: '⚡', color: 0xffd166 },
    pearl: { icon: '❤', color: 0xff8fb0 },
    ink: { icon: '🦑', color: 0xb08cff, dur: 3.5, tip: '🦑 墨汁隐身 3.5 秒：掠食者探测距离 ×0.25，不耗体力，不与隐蔽叠加' },
    magnet: { icon: '🧲', color: 0xff6f61, dur: 6, tip: '🧲 磁力珠 6 秒：附近 12m 内可吃的小鱼会游向你，可一次连吞多条' },
    vital: { icon: '🫧', color: 0x7dffb0, dur: 6, tip: '🫧 活力气泡 6 秒：冲刺不耗体力，冷却减半' },
    power: { icon: '💪', color: 0xff9f1c, dur: 5, tip: '💪 巨力珠 5 秒：能吞下比自己大（1.45× 体长）的鱼' },
  };
  function pickupTexture(type) {
    const c = document.createElement('canvas'); c.width = c.height = 128; const x = c.getContext('2d');
    const col = PICKUPS[type].color;
    const g = x.createRadialGradient(64, 64, 4, 64, 64, 62);
    g.addColorStop(0, 'rgba(255,255,255,0.98)'); g.addColorStop(0.42, 'rgba(' + ((col >> 16) & 255) + ',' + ((col >> 8) & 255) + ',' + (col & 255) + ',0.62)'); g.addColorStop(1, 'rgba(255,255,255,0)');
    x.fillStyle = g; x.beginPath(); x.arc(64, 64, 62, 0, TAU); x.fill();
    x.font = '62px "Apple Color Emoji","Segoe UI Emoji","Noto Color Emoji",sans-serif'; x.textAlign = 'center'; x.textBaseline = 'middle';
    x.fillStyle = '#ffffff'; x.fillText(PICKUPS[type].icon, 64, 70);
    return new THREE.CanvasTexture(c);
  }
  Object.keys(PICKUPS).forEach(k => { PICKUPS[k].tex = pickupTexture(k); });
  const pickups = [];
  const PICKUP_TYPES = ['shield', 'frenzy', 'pearl', 'ink', 'magnet', 'vital', 'power'];
  const PICKUP_TYPES_NEW = ['ink', 'magnet', 'vital', 'power'];
  const PICKUP_MAX = IS_MOBILE ? 5 : 8;          // 活跃上限（≤12；手机减量）
  const pickupPool = [];                          // 精灵池：过期/拾取后 sprite 回收复用（稳态不新建材质）
  const pickupRingStub = () => ({ position: new THREE.Vector3(), rotation: { x: 0, z: 0 }, scale: { setScalar() {} }, material: { opacity: 1, dispose() {} }, geometry: { dispose() {} }, remove() {} });
  function removePickupAt(i) {
    const p = pickups[i]; if (!p) return;
    scene.remove(p.sp);
    if (pickupPool.length < PICKUP_MAX) pickupPool.push(p.sp);
    pickups.splice(i, 1);
  }
  function clearPickups() { for (let i = pickups.length - 1; i >= 0; i--) removePickupAt(i); }
  function spawnPickup(type) {
    type = type || PICKUP_TYPES[Math.floor(Math.random() * PICKUP_TYPES.length)];
    const def = PICKUPS[type]; if (!def) return null;
    if (pickups.length >= PICKUP_MAX) return null;      // 活跃上限（桌面 8 / 手机 5）
    const x = clamp(cam.lx + rand(-view.halfW * 0.6, view.halfW * 0.6), -WORLD.halfW + 3, WORLD.halfW - 3);
    const z = clamp(cam.lz + rand(-view.halfW * 0.5, view.halfW * 0.5), -WORLD.halfD + 3, WORLD.halfD - 3);
    const y = clamp(cam.ly + rand(-view.halfH * 0.42, view.halfH * 0.42), env.seabedY(x, z) + 2.0, WORLD.yMax - 1.5);
    const sp = pickupPool.pop() || new THREE.Sprite(new THREE.SpriteMaterial({ transparent: true, depthWrite: false }));
    sp.material.map = def.tex; sp.material.opacity = 0.95; sp.material.needsUpdate = true;
    sp.scale.setScalar(1.9); sp.position.set(x, y, z); sp.renderOrder = 12; scene.add(sp);
    for (const s of solids) { if (y > s.top) continue; const dx = x - s.x, dz = z - s.z, rr = s.r + 1.5; if (dx * dx + dz * dz < rr * rr) { const d = Math.hypot(dx, dz) || 0.001; sp.position.set(s.x + dx / d * rr, y, s.z + dz / d * rr); } }
    const p = { type, sp, ring: pickupRingStub(), x: sp.position.x, y, z: sp.position.z, t: 0, ph: Math.random() * 6.28 };
    pickups.push(p); return p;
  }
  // 墨汁隐身：玩家鱼体所有材质临时半透明（只动玩家自己那条鱼的独立材质；到期/换体还原）
  function applyInkVisual() {
    const f = player.f; if (!f || !f.parts) return;
    restoreInkVisual();
    const arr = [];
    for (const m of (f.parts.mats || [])) {
      if (!m || m.isShaderMaterial || m.opacity === undefined) continue;
      if (arr.some(r => r.m === m)) continue;
      arr.push({ m, transparent: !!m.transparent, op: m.opacity, dw: !!m.depthWrite });
      m.transparent = true; m.opacity = Math.min(m.opacity, 0.3); m.depthWrite = false; m.needsUpdate = true;
    }
    player._inkMats = arr;
  }
  function restoreInkVisual() {
    const arr = player._inkMats || [];
    for (const r of arr) { r.m.transparent = r.transparent; r.m.opacity = r.op; r.m.depthWrite = r.dw; r.m.needsUpdate = true; }
    player._inkMats = [];
  }
  function inkOpacityNow() {
    const f = player.f; if (!f || !f.parts) return 1;
    let mx = 0; for (const m of (f.parts.mats || [])) { if (m && m.opacity !== undefined && m.opacity > mx) mx = m.opacity; }
    return +mx.toFixed(3);
  }
  // 直接施加 A 组 4 种新道具效果（applyPickup 与自动化调试共用）
  function applyPickupEff(type) {
    if (type === 'ink') {
      player.inkT = PICKUPS.ink.dur;
      if (player.stealth) setStealth(false);            // 不叠加：墨汁更强且不耗体力 → 收起隐蔽
      applyInkVisual();
      floatText('隐身!', player.x, player.y + player.len * 0.35, player.z);
    } else if (type === 'magnet') player.magnetT = PICKUPS.magnet.dur;
    else if (type === 'vital') player.vitalT = PICKUPS.vital.dur;
    else if (type === 'power') player.powerT = PICKUPS.power.dur;
    else return false;
    toast(PICKUPS[type].tip);
    hudDirty = true;
    return true;
  }
  function applyPickup(p) {
    const def = PICKUPS[p.type]; if (!def) return;
    if (p.type === 'shield') { player.shieldT = 6; toast('🛡 护盾 6 秒：大鱼咬你不掉血'); }
    else if (p.type === 'frenzy') { player.frenzyT = 6; toast('⚡ 狂暴 6 秒：能吃比自己大一圈的鱼，游得更快'); }
    else if (p.type === 'pearl') { player.hp = Math.min(player.maxHp, player.hp + 40); toast('❤ 珍珠：生命 +40'); floatText('+40', player.x, player.y + player.len * 0.4, 0.6, 'big'); }
    else applyPickupEff(p.type);
    audio.jackpot(); env.bubbleBurst(p.x, p.y, p.z, 10); ringAt(p.x, p.y, p.z, def.color, 3.6);
    hudDirty = true;
  }
  function updatePickups(dt) {
    if (game.started && player.alive) {
      game.pickupT -= dt;
      if (game.pickupT <= 0) { game.pickupT = rand(8, 13); if (pickups.length < 2) spawnPickup(); }
    }
    for (let i = pickups.length - 1; i >= 0; i--) {
      const p = pickups[i]; p.t += dt;
      p.sp.position.y = p.y + Math.sin(p.t * 2.2 + p.ph) * 0.28;
      p.sp.material.opacity = 0.82 + 0.14 * Math.sin(p.t * 4 + p.ph);
      const d = Math.hypot(player.x - p.x, player.y - p.sp.position.y, player.z - p.z);
      if (game.started && player.alive && d < player.len * 0.42 + 1.15) { applyPickup(p); removePickupAt(i); continue; }
      if (p.t > 18) removePickupAt(i);
    }
    if (player.shieldT > 0) player.shieldT = Math.max(0, player.shieldT - dt);
    if (player.frenzyT > 0) player.frenzyT = Math.max(0, player.frenzyT - dt);
    if (player.inkT > 0) { player.inkT = Math.max(0, player.inkT - dt); if (player.inkT <= 0) { restoreInkVisual(); toast('🦑 墨汁隐身结束'); } }
    if (player.magnetT > 0) player.magnetT = Math.max(0, player.magnetT - dt);
    if (player.vitalT > 0) player.vitalT = Math.max(0, player.vitalT - dt);
    if (player.powerT > 0) player.powerT = Math.max(0, player.powerT - dt);
  }
  // 玩家投在海床上的影子
  const shadowTex = (() => {
    const c = document.createElement('canvas'); c.width = c.height = 64; const x = c.getContext('2d');
    const g = x.createRadialGradient(32, 32, 2, 32, 32, 32);
    g.addColorStop(0, 'rgba(0,0,0,0.6)'); g.addColorStop(0.55, 'rgba(0,0,0,0.3)'); g.addColorStop(1, 'rgba(0,0,0,0)');
    x.fillStyle = g; x.fillRect(0, 0, 64, 64); return new THREE.CanvasTexture(c);
  })();
  const playerShadow = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), new THREE.MeshBasicMaterial({ map: shadowTex, transparent: true, depthWrite: false, opacity: 0.8 }));
  playerShadow.rotation.x = -Math.PI / 2; playerShadow.visible = false; scene.add(playerShadow);
  // 护盾光环
  const shieldRing = new THREE.Mesh(new THREE.TorusGeometry(1, 0.045, 6, 40), new THREE.MeshBasicMaterial({ color: 0x7ff0ff, transparent: true, opacity: 0.6, blending: THREE.AdditiveBlending, depthWrite: false }));
  shieldRing.visible = false; scene.add(shieldRing);

  // ---------- 随机事件：鱼群迁徙 / 鲨鱼巡游 ----------
  function updateEvents(dt) {
    if (!(game.started && player.alive)) return;
    game.eventT -= dt;
    if (game.eventT > 0) return;
    game.eventT = rand(13, 20);
    if (Math.random() < 0.55) {
      const dir = Math.random() < 0.5 ? 1 : -1;
      const y0 = clamp(cam.ly + rand(-view.halfH * 0.3, view.halfH * 0.28), WORLD.yMin + 2, WORLD.yMax - 2.5);
      const x0 = cam.lx - dir * (view.halfW + 2.2);
      const n = 7 + Math.floor(Math.random() * 4);
      for (let i = 0; i < n; i++) {
        const f = spawnPrey(clamp(y0 + rand(-1.5, 1.5), WORLD.yMin + 0.8, WORLD.yMax - 0.8));
        if (f) { f.x = x0 - dir * i * rand(1.0, 1.6); f.laneY = clamp(y0 + rand(-1.5, 1.5), WORLD.yMin + 0.8, WORLD.yMax - 0.8); f.y = f.laneY; f.dir = dir; }
      }
      toast('🐟 鱼群来啦！快吃'); audio.bubble();
    } else if (!isFinal() && player.stage >= 1) {
      const scale = clamp(player.len * 1.85 / fishSys.SPECIES.shark.len, 0.55, 1.0);
      const f = spawnFish('shark', scale, { y: clamp(cam.ly + rand(-2, 2), WORLD.yMin + 1.6, WORLD.yMax - 1.6) });
      if (f) { f._cruise = true; toast('🦈 鲨鱼巡游！别撞上它'); audio.shark(); }
    } else game.eventT = 6;
  }

  // ---------- A 组·动态事件：鱼群风暴 / 掠食者潮 / 洋流 / 宝箱 ----------
  //  随机每 35–70s 一个（同时至多 1 个），持续 12–20s；触发前 toast 预警 2s（掠食者潮 6s：「⚠ 掠食者潮来了」）。
  //  兼容：既有自动化把 game.eventT 设为 1e9 静默随机事件 → 动态事件自动排程一并暂停（用 __evo.gp.forceDyn 仍可手动触发）。
  const DYN_GAP = [35, 70], DYN_DUR = [12, 20], DYN_WARN_LEAD = 2, DYN_TIDE_LEAD = 6;
  const DYN_TYPES = ['storm', 'tide', 'current', 'chest'];
  const DYN_WARN = {
    storm: '🌀 2 秒后：鱼群风暴将出现在附近海域',
    tide: '⚠ 掠食者潮来了',
    current: '🌊 2 秒后：洋流将至，留意流向',
    chest: '💎 2 秒后：宝箱将在附近海域出现',
  };
  const STORM_R = 7.2;                                    // 鱼群绕圈半径（±随机）
  const dyn = { phase: 'idle', type: null, t: 0, dur: 0, lead: 0, nextT: rand(DYN_GAP[0], DYN_GAP[1]), data: null };
  const chest = { grp: null, lid: null, glow: null, active: false, opened: false, openT: 0, x: 0, y: 0, z: 0, r: 1.45, zone: '' };

  function dynPickZone(prefer) {                          // 优先 prefer 类型且离玩家 ≤45m 的海域，否则最近的可进海域
    const zs = (zoneList() || []).filter((z) => zoneUnlocked(z));
    if (!zs.length) return null;
    let best = null, bd = 1e9;
    for (const z of zs) {
      const dd = Math.hypot(z.x - player.x, z.z - player.z) - z.r;
      if (prefer && z.kind === prefer && dd < 45) return z;
      if (dd < bd) { bd = dd; best = z; }
    }
    return best;
  }
  function dynNearPoint(zn, minR, maxR) {                 // 玩家附近一点（玩家在/贴近该海域时夹在半径 0.85r 内；玩家在海域外时仍以玩家为中心）
    const a = rand(0, TAU), dd = rand(minR, maxR);
    let x = player.x + Math.cos(a) * dd, z = player.z + Math.sin(a) * dd;
    if (zn) {
      const pIn = Math.hypot(player.x - zn.x, player.z - zn.z) <= zn.r + 6;
      const dx = x - zn.x, dz = z - zn.z, r2 = Math.hypot(dx, dz) || 0.001;
      if (pIn && r2 > zn.r * 0.85) { const k = zn.r * 0.85 / r2; x = zn.x + dx * k; z = zn.z + dz * k; }
    }
    return { x: clamp(x, -WORLD.halfW + 5, WORLD.halfW - 5), z: clamp(z, -WORLD.halfD + 5, WORLD.halfD - 5) };
  }
  function dynPushOutSolids(x, z, y, pad) {
    for (let k = 0; k < 3; k++) {
      let hit = null;
      for (const s of solids) { if (y > s.top) continue; const dx = x - s.x, dz = z - s.z, rr = s.r + pad; if (dx * dx + dz * dz < rr * rr) { hit = s; break; } }
      if (!hit) break;
      const dx = x - hit.x, dz = z - hit.z, dd = Math.hypot(dx, dz) || 0.001;
      x = hit.x + dx / dd * (hit.r + pad); z = hit.z + dz / dd * (hit.r + pad);
    }
    return { x, z };
  }
  function makeChest() {                                  // 宝箱模型（只建一次，复用）：木箱 + 金箍 + 盖子（可开）+ 金色柔光
    const g = new THREE.Group();
    const wood = new THREE.MeshStandardMaterial({ color: 0x7a4a22, roughness: 0.82, metalness: 0.08 });
    const woodD = new THREE.MeshStandardMaterial({ color: 0x55301a, roughness: 0.86, metalness: 0.06 });
    const gold = new THREE.MeshStandardMaterial({ color: 0xffc94a, roughness: 0.32, metalness: 0.85, emissive: 0x6b4200, emissiveIntensity: 0.35 });
    const base = new THREE.Mesh(new THREE.BoxGeometry(2.0, 0.85, 1.25), wood); base.position.y = 0.425; g.add(base);
    const foot = new THREE.Mesh(new THREE.BoxGeometry(2.14, 0.16, 1.38), woodD); foot.position.y = 0.08; g.add(foot);
    for (const sx of [-0.78, 0.78]) { const b = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.92, 1.31), gold); b.position.set(sx, 0.46, 0); g.add(b); }
    const lock = new THREE.Mesh(new THREE.BoxGeometry(0.34, 0.36, 0.12), gold); lock.position.set(0, 0.78, 0.64); g.add(lock);
    const lid = new THREE.Group(); lid.position.set(0, 0.85, -0.625); g.add(lid);
    const lidBox = new THREE.Mesh(new THREE.BoxGeometry(2.1, 0.42, 1.3), wood); lidBox.position.set(0, 0.21, 0.65); lid.add(lidBox);
    for (const sx of [-0.78, 0.78]) { const b = new THREE.Mesh(new THREE.BoxGeometry(0.17, 0.46, 1.34), gold); b.position.set(sx, 0.21, 0.65); lid.add(b); }
    const lidTop = new THREE.Mesh(new THREE.BoxGeometry(2.16, 0.1, 1.36), gold); lidTop.position.set(0, 0.43, 0.65); lid.add(lidTop);
    const glow = new THREE.Sprite(new THREE.SpriteMaterial({ map: evoTex, color: 0xffd166, transparent: true, opacity: 0.3, depthWrite: false, blending: THREE.AdditiveBlending }));
    glow.scale.setScalar(5.5); glow.position.set(0, 0.9, 0); glow.renderOrder = 15; g.add(glow);
    g.visible = false; scene.add(g);
    chest.grp = g; chest.lid = lid; chest.glow = glow;
  }
  function chestInfo() {
    if (!chest.active) return { active: false, opened: false, x: 0, y: 0, z: 0, zone: '', dist: -1, lid: 0 };
    return { active: true, opened: chest.opened, openT: +chest.openT.toFixed(2), x: +chest.x.toFixed(2), y: +chest.y.toFixed(2), z: +chest.z.toFixed(2),
      zone: chest.zone || '', dist: +Math.hypot(player.x - chest.x, player.z - chest.z).toFixed(2), lid: chest.lid ? +chest.lid.rotation.x.toFixed(2) : 0, r: chest.r };
  }
  function spawnChest() {
    if (!chest.grp) makeChest();
    const zn = dynPickZone('wreck');
    // gp4 修：旧实现 6 次尝试后仍可能把箱子放进硬珊瑚里（dynPushOutSolids 3 轮推不出去；核心珊瑚礁尤其密），
    // 玩家从 1.9m 被碰撞推走就永远开不了箱。改为 24 个候选里取「到最近固体间隙最大」的一点，≥3.2m 提前收手。
    let bestPt = null, bestClear = -1e9;
    for (let k = 0; k < 24; k++) {
      const pt = dynNearPoint(zn, 8, 13);
      const yb = env.seabedY(pt.x, pt.z) + 0.5;                 // 以沙面高度判断石头是否挡路（top 是世界 y）
      const half = dynPushOutSolids(pt.x, pt.z, yb, 3.6);       // 箱体四周留 3.6m 空圈（玩家绕到任一侧都能贴近开启）
      let cl = 1e9;
      for (const s of solids) { if (yb > s.top) continue; const dx = half.x - s.x, dz = half.z - s.z, dd = Math.hypot(dx, dz) - s.r; if (dd < cl) cl = dd; }
      if (cl > bestClear) { bestClear = cl; bestPt = half; }
      if (cl >= 3.2) break;
    }
    const x = bestPt.x, z = bestPt.z, y = env.seabedY(x, z) + 0.12;
    const zz = zoneAt(x, z);
    chest.x = x; chest.y = y; chest.z = z; chest.active = true; chest.opened = false; chest.openT = 0;
    chest.zone = zz ? zz.name : '开阔海域';
    chest.grp.position.set(x, y, z); chest.grp.rotation.y = rand(0, TAU);
    chest.lid.rotation.x = 0; chest.glow.material.opacity = 0.3; chest.grp.visible = true;
    return chest.zone;
  }
  function openChest() {
    if (!chest.active || chest.opened) return;
    chest.opened = true; chest.openT = 0;
    const sc = Math.round(rand(400, 1200) * scoreK()), xpGain = 1 + (Math.random() < 0.35 ? 1 : 0);   // +分数（400–1200 × 模式得分倍率） +1 次进化经验（35% 额外 +1）
    player.score += sc; player.xp += xpGain;
    floatText('+' + sc, chest.x, chest.y + 1.9, chest.z, 'big');
    floatText('+' + xpGain + ' 经验', chest.x, chest.y + 1.45, chest.z, 'xp');
    env.bubbleBurst(chest.x, chest.y + 0.8, chest.z, 26);
    evoBurst(chest.x, chest.y + 0.9, chest.z, 18);
    ringAt(chest.x, chest.y + 0.8, chest.z, 0xffd166, 4.2);
    audio.jackpot();
    if (dyn.data) { dyn.data.opened = true; dyn.data.score = sc; dyn.data.xp = xpGain; }
    if (player.xp >= player.need) evolve();
    hudDirty = true;
  }
  function updateChest(dt) {
    if (!chest.active) return;
    if (chest.opened) {                                   // 已开启：盖子翻起 + 金光淡出 2.6s 后收起
      chest.openT += dt;
      if (chest.lid) chest.lid.rotation.x += (-1.15 - chest.lid.rotation.x) * Math.min(1, dt * 7);
      if (chest.glow) chest.glow.material.opacity = Math.max(0.04, 0.55 - chest.openT * 0.25);
      if (chest.openT > 2.6) { chest.active = false; chest.grp.visible = false; }
      return;
    }
    if (chest.glow) chest.glow.material.opacity = 0.26 + 0.14 * Math.sin(T * 3.2);
    const dx = player.x - chest.x, dz = player.z - chest.z, d = Math.hypot(dx, dz) || 0.001;
    const rr = chest.r + player.len * 0.3;                // 重 3m 静态物：把玩家挡在外侧，贴上即开启
    if (player.alive && player.y < chest.y + 1.8 && d < rr) {
      const ux = dx / d, uz = dz / d;
      player.x = chest.x + ux * rr; player.z = chest.z + uz * rr;
      const vn = player.vx * ux + player.vz * uz; if (vn < 0) { player.vx -= vn * ux; player.vz -= vn * uz; }
      openChest();
    }
  }
  function dynSchedule(type, lead) {
    if (type === 'tide' && boss.phase !== 'idle') { dyn.nextT = rand(3, 6); return false; }   // C 组：与深海巨兽互斥（同时只一个）
    dyn.phase = 'warn'; dyn.type = type;
    dyn.lead = lead === undefined || lead === null ? (type === 'tide' ? DYN_TIDE_LEAD : DYN_WARN_LEAD) : lead; dyn.t = dyn.lead;
    toast(DYN_WARN[type] || '⚠ 异动将至'); audio.warn();
    return true;
  }
  function dynStart(type) {
    if (type === 'tide' && boss.phase !== 'idle') return false;   // C 组：深海巨兽在场/预警时不出掠食者潮
    if (dyn.phase === 'active') dynEnd(true);
    dyn.type = type; dyn.phase = 'active'; dyn.t = 0; dyn.dur = rand(DYN_DUR[0], DYN_DUR[1]); dyn.data = null;
    if (type === 'storm') {
      const zn = dynPickZone();
      const pt = dynNearPoint(zn, 8, 13);
      const cx = pt.x, cz = pt.z, cy = clamp(player.y + rand(-1.0, 1.5), env.seabedY(cx, cz) + 2.4, WORLD.yMax - 3);
      const n = IS_MOBILE ? 24 + Math.floor(Math.random() * 11) : 30 + Math.floor(Math.random() * 21);   // 桌面 30–50 / 手机 24–34
      let made = 0;
      for (let i = 0; i < n; i++) {
        const rr0 = STORM_R + rand(-1.6, 2.4), a = rand(0, TAU);
        const fy = clamp(cy + rand(-1.8, 1.8), env.seabedY(cx, cz) + 1.4, WORLD.yMax - 1.2);
        const f = spawnPrey(fy); if (!f) continue;
        const q = dynPushOutSolids(clamp(cx + Math.cos(a) * rr0, -WORLD.halfW + 2, WORLD.halfW - 2), clamp(cz + Math.sin(a) * rr0, -WORLD.halfD + 2, WORLD.halfD - 2), fy, 1.6);
        f.x = q.x; f.laneZ = f.z = q.z; f.laneY = f.y = fy;
        f.dir = Math.random() < 0.5 ? 1 : -1; f._dirCd = 0; f._alerted = false; f._juke = false;
        f._storm = { cx, cz, cy, r: rr0, a, w: rand(0.5, 0.85) * (Math.random() < 0.5 ? 1 : -1) };
        made++;
      }
      const zn2 = zoneAt(cx, cz);
      dyn.data = { zone: zn2 ? zn2.name : (zn ? zn.name : '开阔海域'), n: made, cx, cz, cy };
      toast('🌀 鱼群风暴！' + (zn2 ? zn2.name : '附近海域') + '出现旋转鱼群，冲进去吃'); audio.bubble();
    } else if (type === 'tide') {
      let made = 0;
      const tideMax = clamp(view.halfW + 24, 20.5, 30);      // 手机窄视口：回收半径 = view.halfW+26，保证 3 只都在回收线内（桌面 20–30m）
      for (let i = 0; i < 3; i++) {
        const f = spawnPredator(); if (!f) continue;
        const a = rand(0, TAU), dd = rand(20, tideMax);
        let q = dynPushOutSolids(clamp(player.x + Math.cos(a) * dd, -WORLD.halfW + 4, WORLD.halfW - 4), clamp(player.z + Math.sin(a) * dd, -WORLD.halfD + 4, WORLD.halfD - 4), player.y, 2.5);
        { const qd = Math.hypot(q.x - player.x, q.z - player.z); if (qd > tideMax) { const kq = tideMax / qd; q = { x: player.x + (q.x - player.x) * kq, z: player.z + (q.z - player.z) * kq }; } }
        const y = clamp(player.y + rand(-2.5, 2.5), env.seabedY(q.x, q.z) + 2.0, WORLD.yMax - 1.6);
        f.x = q.x; f.laneZ = f.z = q.z; f.laneY = f.y = y;
        f.dir = player.x >= q.x ? 1 : -1; f.visYaw = f.dir > 0 ? 0 : Math.PI; f._tide = true;
        made++;
      }
      dyn.data = { n: made };
      toast('🦈 掠食者潮！' + made + ' 只掠食者正在逼近，注意躲避'); audio.shark();
    } else if (type === 'current') {
      const a = rand(0, TAU);
      cur.on = true; cur.x = Math.cos(a); cur.z = Math.sin(a);
      dyn.data = { x: cur.x, z: cur.z };
      toast('🌊 洋流来了！顺流游更快、逆流游更慢（看左下角箭头）'); audio.bubble();
    } else if (type === 'chest') {
      const zoneName = spawnChest();
      dyn.data = { zone: zoneName, opened: false };
      toast('💎 宝箱出现了！在' + zoneName + '附近（' + Math.round(chest.x) + ', ' + Math.round(chest.z) + '），碰触开启'); audio.jackpot();
    }
  }
  function dynEnd(quiet) {
    const wasActive = dyn.phase === 'active', type = dyn.type;
    if (type === 'storm' || wasActive) for (const f of fishSys.list) if (f._storm) { f._storm = null; f._alerted = false; }
    cur.on = false; cur.x = 0; cur.z = 0;
    if (chest.active) { chest.active = false; chest.opened = false; if (chest.grp) chest.grp.visible = false; if (chest.lid) chest.lid.rotation.x = 0; }
    if (!quiet && wasActive) {
      if (type === 'storm') toast('🌀 鱼群风暴平息了');
      else if (type === 'current') toast('🌊 洋流消退了');
      else if (type === 'chest') toast('💎 宝箱沉入沙中');
    }
    dyn.phase = 'idle'; dyn.type = null; dyn.t = 0; dyn.dur = 0; dyn.data = null; dyn.lead = 0;
    dyn.nextT = rand(DYN_GAP[0], DYN_GAP[1]) * modeCfg().dynGapK;   // 生存模式其它事件频率减半（经典 ×1 不变）
  }
  function dynReset() { dynEnd(true); dyn.nextT = rand(DYN_GAP[0], DYN_GAP[1]) * modeCfg().dynGapK; }
  function updateDynEvents(dt) {
    if (!(game.started && player.alive)) { if (dyn.phase === 'active') dynEnd(true); return; }
    const _mc = modeCfg();
    if (_mc.tideEvery) {                                  // C 组·生存模式：每 30s 一次掠食者潮（与巨兽互斥，占用则 3s 后再来）
      game.modeTideT -= dt;
      if (game.modeTideT <= 0) {
        if (dyn.phase === 'idle' && boss.phase === 'idle') { dynStart('tide'); game.modeTideT = _mc.tideEvery; }
        else game.modeTideT = 3;
      }
    }
    if (dyn.phase === 'active') {
      dyn.t += dt;
      if (dyn.type === 'chest') updateChest(dt);
      if (dyn.t >= dyn.dur) dynEnd(false);
      return;
    }
    if (dyn.phase === 'warn') { dyn.t -= dt; if (dyn.t <= 0) dynStart(dyn.type); return; }
    if (game.eventT > 1e8) return;                        // 兼容：既有自动化静默事件（eventT=1e9）→ 不自动排程
    dyn.nextT -= dt;
    if (dyn.nextT <= 0) {
      let ty = DYN_TYPES[Math.floor(Math.random() * DYN_TYPES.length)];
      if (ty === 'tide' && boss.phase !== 'idle') ty = Math.random() < 0.5 ? 'storm' : (Math.random() < 0.5 ? 'current' : 'chest');   // 巨兽在场 → 改抽其它事件
      dynSchedule(ty);
    }
  }

  // ---------- C 组（gp3）·深海巨兽（首领事件）：预警 3s → 出现 45s → 冲刺撞击扣血 / 狂暴·巨力吞杀 → 奖励 / 自行离去 ----------
  //  与掠食者潮互斥（同时只一个）；每局至多 2 次；首次进化到 stage≥8 后 60–90s 触发，否则随机 90–150s 一次；不改任何既有数值。
  let bossQuakeTimer = 0;
  function bossBusy() { return boss.phase !== 'idle'; }
  function bossReset() {
    if (boss.f) { try { fishSys.remove(boss.f); } catch (e) { /* ignore */ } }
    if (boss.glow) { if (boss.glow.parent) boss.glow.parent.remove(boss.glow); if (boss.glow.material) boss.glow.material.dispose(); }
    boss.phase = 'idle'; boss.kind = null; boss.name = ''; boss.t = 0; boss.lead = 0; boss.nextT = rand(BOSS.randDelay[0], BOSS.randDelay[1]);
    boss.count = 0; boss.armed8 = false; boss.hp = 0; boss.maxHp = 0; boss.life = 0; boss.f = null; boss.glow = null;
    boss.charge = 'none'; boss.chargeT = 0; boss.chargeCd = 0; boss.dashHitCd = 0; boss.hitCd = 0; boss.flashT = 0; boss.lastKill = null; boss.lastLeave = null;
    syncBossHud();
  }
  function bossSchedule(lead) {
    if (boss.phase !== 'idle' || boss.count >= BOSS.maxPerRun) return false;
    if (dyn.phase !== 'idle' && dyn.type === 'tide') { boss.nextT = Math.max(boss.nextT, 3); return false; }   // 掠食者潮期间不刷巨兽（互斥）
    boss.phase = 'warn'; boss.lead = lead === undefined || lead === null ? BOSS.warnLead : Math.max(0, lead); boss.t = boss.lead; boss.kind = null; boss.name = '';
    toast('⚠ ' + (boss.lead >= 1 ? Math.ceil(boss.lead) + ' 秒后：' : '') + '深海巨兽正在逼近…');
    audio.warn();
    syncBossHud(); hudDirty = true;
    return true;
  }
  function bossSpawn() {
    if (boss.phase !== 'warn') return false;
    const def = BOSS_KINDS[Math.floor(Math.random() * BOSS_KINDS.length)];
    const sp = fishSys.SPECIES[def.kind];
    const scale = def.base * BOSS.scaleK / sp.len;
    const ang = rand(0, TAU), dist = rand(17, 24);
    let x = clamp(player.x + Math.cos(ang) * dist, -WORLD.halfW + 6, WORLD.halfW - 6);
    let z = clamp(player.z + Math.sin(ang) * dist, -WORLD.halfD + 6, WORLD.halfD - 6);
    const y = clamp(player.y + rand(-2, 2), env.seabedY(x, z) + 5, WORLD.yMax - 3);
    const q = dynPushOutSolids(x, z, y, 6);
    x = q.x; z = q.z;
    const f = fishSys.spawn(def.kind, { x: x, y: y, z: z, dir: player.x >= x ? 1 : -1, scale: scale });
    if (!f) { boss.phase = 'idle'; boss.nextT = 3; return false; }
    f._boss = true; f._bossName = def.name; f._spd = f.baseSpeed; f._chasing = false; f._restT = 0; f._hunt = null; f._npcThreat = null; f._alerted = false;
    f.wobA = 0.12; f.wobZ = 0.12; f.catchR = f.len * scale * 0.5; f._dirCd = 0;
    for (const m of (f.parts.mats || [])) {                    // 暗色变体（每条鱼材质独立）+ 微光
      if (m.color) m.color.multiplyScalar(0.58);
      if (m.emissive) { m.emissive.setHex(0x2a1640); m.emissiveIntensity = 0.22; if (m.userData) { m.userData.baseHex = 0x2a1640; m.userData.baseEm = 0.22; } }
    }
    const glow = new THREE.Sprite(new THREE.SpriteMaterial({ map: evoTex, color: 0x9a6bff, transparent: true, opacity: 0.24, depthWrite: false, blending: THREE.AdditiveBlending }));
    glow.scale.setScalar(f.len * scale * 1.5); glow.renderOrder = 14;
    f.root.add(glow);
    boss.f = f; boss.glow = glow; boss.kind = def.kind; boss.name = def.name;
    boss.maxHp = boss.hp = Math.floor(rand(BOSS.hpRange[0], BOSS.hpRange[1] + 1));   // 6–10 点
    boss.life = BOSS.life; boss.t = boss.life; boss.phase = 'active'; boss.count += 1;
    boss.charge = 'none'; boss.chargeT = 0; boss.chargeCd = rand(4.5, 7.0); boss.dashHitCd = 0; boss.hitCd = 0; boss.flashT = 0;
    if (boss.count >= BOSS.maxPerRun) boss.nextT = 1e9;
    toast('🌊 ' + def.name + ' 出现了！冲刺撞击它，或在狂暴/巨力下吞掉它');
    audio.shark();
    env.bubbleBurst(f.x, f.y, f.z, 30);
    syncBossHud(); hudDirty = true;
    return true;
  }
  function bossDespawn(quiet, reason) {
    const wasActive = boss.phase === 'active';
    if (boss.f) { try { fishSys.remove(boss.f); } catch (e) { /* ignore */ } }
    if (boss.glow) { if (boss.glow.parent) boss.glow.parent.remove(boss.glow); if (boss.glow.material) boss.glow.material.dispose(); }
    boss.f = null; boss.glow = null; boss.phase = 'idle'; boss.kind = null; boss.name = ''; boss.t = 0; boss.lead = 0;
    boss.charge = 'none'; boss.chargeT = 0; boss.hp = 0; boss.maxHp = 0; boss.life = 0;
    if (wasActive && reason === 'leave') { boss.lastLeave = { at: +game.time.toFixed(2), by: 'timeout' }; if (!quiet) toast('🌊 深海巨兽离去了'); }
    if (boss.count < BOSS.maxPerRun) boss.nextT = rand(BOSS.randDelay[0], BOSS.randDelay[1]); else boss.nextT = 1e9;
    syncBossHud(); hudDirty = true;
  }
  function bossKill(reason) {
    if (boss.phase !== 'active' || !boss.f) return false;
    const f = boss.f, x = f.x, y = f.y, z = f.z, fl = f.len * f.scale;
    const scAdd = Math.round(BOSS.rewardScore * scoreK());
    player.score += scAdd; player.xp += BOSS.rewardXp;
    if (reason === 'eat') player.eaten += 1;
    floatText('+' + scAdd, x, y + fl * 0.28, z, 'big');
    floatText('+' + BOSS.rewardXp + ' 经验', x, y + fl * 0.2, z, 'xp');
    env.bubbleBurst(x, y, z, 46);
    evoBurst(x, y, z, 36, true);                               // 金色粒子
    ringAt(x, y, z, 0xffd166, 6.5);
    game.shake = 0.2;
    const scEl = $('scene'); if (scEl) { scEl.classList.remove('boss-quake'); void scEl.offsetWidth; scEl.classList.add('boss-quake'); clearTimeout(bossQuakeTimer); bossQuakeTimer = setTimeout(() => scEl.classList.remove('boss-quake'), 520); }
    toast('🏆 击杀深海巨兽');
    audio.jackpot(); audio.hit();
    boss.lastKill = { reason: reason, score: scAdd, xp: BOSS.rewardXp, kind: boss.kind, name: boss.name, at: +game.time.toFixed(2), fl: +fl.toFixed(2), gold: true, quake: true };
    if (boss.f) { try { fishSys.remove(boss.f); } catch (e) { /* ignore */ } }
    if (boss.glow) { if (boss.glow.parent) boss.glow.parent.remove(boss.glow); if (boss.glow.material) boss.glow.material.dispose(); }
    boss.f = null; boss.glow = null; boss.phase = 'idle'; boss.kind = null; boss.name = ''; boss.t = 0; boss.lead = 0; boss.hp = 0; boss.maxHp = 0; boss.life = 0; boss.charge = 'none'; boss.chargeT = 0;
    boss.nextT = boss.count < BOSS.maxPerRun ? rand(BOSS.randDelay[0], BOSS.randDelay[1]) : 1e9;
    syncBossHud(); hudDirty = true;
    if (player.xp >= player.need) evolve();
    return true;
  }
  function bossHitPlayer(f, fl, d, dx, dy, dz) {
    if (player.invuln > 0 || !player.alive) return;
    boss.hitCd = 1.2;
    if (player.stealth) setStealth(false, '🫥 受到攻击，隐蔽解除');
    if (player.shieldT > 0) {                                   // 护盾挡一次（与 bitePlayer 同规则）
      player.shieldT = Math.max(0, player.shieldT - 1.5); player.invuln = 0.9;
      const dd = d || 1; player.vx = dx / dd * 12; player.vy = dy / dd * 9; player.vz = dz / dd * 12;
      player.hurtT = 0.22; if (player.f) fishSys.setFlash(player.f, true); ringAt(player.x, player.y, player.z, 0x7ff0ff, 3.5);
      audio.warn(); floatText('护盾!', player.x, player.y + player.len * 0.35, player.z); hudDirty = true;
      return;
    }
    const dmg = Math.max(6, Math.round(player.maxHp * BOSS.chargeHit));   // 被冲撞：扣 20% 最大生命
    player.hp -= dmg; player.invuln = 1.1; player.hitFlash = 1.1;
    gpOnHurt();
    const dd = d || 1;
    player.vx = dx / dd * 17; player.vy = dy / dd * 13; player.vz = dz / dd * 17;
    player.biteKick = Math.max(player.biteKick || 0, 0.8);
    game.shake = 0.16;
    const hurt = $('hurt'); hurt.classList.remove('on'); void hurt.offsetWidth; hurt.classList.add('on');
    audio.hit(); audio.warn();
    floatText('-' + dmg + '  HP ' + Math.max(0, player.hp), player.x, player.y + player.len * 0.35, player.z, 'red');
    env.bubbleBurst(player.x, player.y, player.z, 10);
    hudDirty = true;
    if (player.hp <= 0) die();
  }
  function bossPlaceAhead(dist, side) {                        // 测试/调试：把巨兽放到玩家正前方 dist 米（±x 轴向，同高度；不跳过任何战斗判定）
    const f = boss.f; if (!f) return null;
    const x = clamp(player.x + (side === -1 ? -dist : dist), -WORLD.halfW + 6, WORLD.halfW - 6);
    const z = clamp(player.z, -WORLD.halfD + 6, WORLD.halfD - 6);
    const y = clamp(player.y, env.seabedY(x, z) + 3, WORLD.yMax - 3);
    f.x = x; f.z = f.laneZ = z; f.y = f.laneY = y; f._lyPrev = y; f._dirCd = 0;
    f.dir = player.x >= x ? 1 : -1; f.visYaw = f.dir > 0 ? 0 : Math.PI; f.speed = f.baseSpeed;
    f.root.position.set(f.x, f.y, f.z);
    return { x: +f.x.toFixed(2), y: +f.y.toFixed(2), z: +f.z.toFixed(2), dist: +Math.hypot(f.x - player.x, f.y - player.y, f.z - player.z).toFixed(2) };
  }
  function updateBoss(dt) {
    if (!(game.started && player.alive)) { if (boss.phase !== 'idle') bossDespawn(true, 'quiet'); return; }
    if (boss.phase === 'idle') {
      if (boss.count >= BOSS.maxPerRun || game.eventT > 1e8) return;   // 兼容：既有自动化静默随机事件（eventT=1e9）→ 巨兽自动排程也暂停（schedule/force 仍可手动触发）
      boss.nextT -= dt;
      if (boss.nextT <= 0) bossSchedule();
      return;
    }
    if (boss.phase === 'warn') { boss.t -= dt; if (boss.t <= 0) bossSpawn(); return; }
    const f = boss.f;
    if (!f || f.state !== 'swim' || fishSys.list.indexOf(f) < 0) { bossDespawn(true, 'lost'); return; }   // 被外部移除（调试/清场）→ 安静收场
    const fl = f.len * f.scale, spd = STAGES[player.stage].speed;
    const dx = f.x - player.x, dy = f.y - player.y, dz = f.z - player.z, d = Math.hypot(dx, dy, dz);
    if (f._dirCd > 0) f._dirCd -= dt;
    boss.life -= dt; boss.t = Math.max(0, boss.life);
    if (boss.dashHitCd > 0) boss.dashHitCd -= dt;
    if (boss.hitCd > 0) boss.hitCd -= dt;
    if (boss.flashT > 0) { boss.flashT -= dt; if (boss.flashT <= 0) fishSys.setFlash(f, false); }
    if (boss.life <= 0) { bossDespawn(false, 'leave'); return; }
    if (boss.glow) boss.glow.material.opacity = 0.2 + 0.08 * Math.sin(T * 3.1) + (boss.charge === 'warn' ? 0.16 : 0);
    // 周期性冲撞：warn 1.2s 蓄力预警 → charge 1.1s 高速冲撞 → rest 0.9s → 冷却 6s(±0.8)
    if (boss.charge === 'none') {
      boss.chargeCd -= dt;
      if (boss.chargeCd <= 0 && d < 24) { boss.charge = 'warn'; boss.chargeT = BOSS.chargeWarn; toast('⚠ 深海巨兽蓄力冲撞！快冲刺躲开'); audio.warn(); }
    } else if (boss.charge === 'warn') {
      boss.chargeT -= dt; if (boss.chargeT <= 0) { boss.charge = 'charge'; boss.chargeT = BOSS.chargeDur; }
    } else if (boss.charge === 'charge') {
      boss.chargeT -= dt; if (boss.chargeT <= 0) { boss.charge = 'rest'; boss.chargeT = 0.9; }
    } else {
      boss.chargeT -= dt; if (boss.chargeT <= 0) { boss.charge = 'none'; boss.chargeCd = BOSS.chargeCd + rand(-0.8, 0.8); }
    }
    const hx = player.x - f.x;
    faceDir(f, hx >= 0 ? 1 : -1, hx, 0.7);
    if (boss.charge === 'charge') {
      steerLane(f, player.y, player.z, 6.5, 6.0, dt);
      f.baseSpeed = spd * BOSS.chargeSpeedK; f.dash = 0;
      if (player.alive && boss.hitCd <= 0 && d < (player.len + fl) * BOSS.chargeRangeK) bossHitPlayer(f, fl, d, dx, dy, dz);
    } else {
      steerLane(f, player.y, player.z, 4.2, 4.2, dt);
      f.baseSpeed = spd * BOSS.speedK * (boss.charge === 'warn' ? 0.55 : 1);   // 略快于玩家巡游 ×1.08，远慢于玩家冲刺 ×2.15
    }
    // 玩家冲刺撞击：每次扣 1 点（共 6–10 点）
    if (player.alive && player.dashT > 0 && boss.dashHitCd <= 0 && d < (player.len + fl) * BOSS.dashRangeK) {
      boss.dashHitCd = BOSS.dashHitCd; boss.flashT = 0.12; fishSys.setFlash(f, true);
      boss.hp -= 1; boss.hitCd = Math.max(boss.hitCd, 0.3);
      floatText('-1', f.x, f.y + fl * 0.32, f.z, 'big');
      env.bubbleBurst(f.x, f.y, f.z, 10);
      ringAt(f.x, f.y, f.z, 0xffd166, 3.2);
      audio.hit();
      syncBossHud(); hudDirty = true;
      if (boss.hp <= 0) { bossKill('dash'); return; }
    }
    // 狂暴 / 巨力：贴上即吞掉 → 直接击杀
    if (player.alive && (player.frenzyT > 0 || player.powerT > 0) && d < (player.len + fl) * BOSS.dashRangeK) { bossKill('eat'); return; }
    // 巨兽身体挡住玩家：非冲撞只推开、不扣血（冲撞期不推 → 让「撞到扣 20%」先于推挤生效；无敌帧/自动化 invuln=1e9 时也不推，避免干扰碰撞类测试）
    const pushR = (player.len + fl) * 0.40;
    if (player.alive && boss.charge !== 'charge' && player.invuln <= 0 && d > 0.001 && d < pushR) {
      // fixqa3 R2-03：旧版按重叠深度每帧推 0.6m → 巨兽贴着玩家追时变成「传送带」（stage21 原地 9s 被搬 47.7m，再按 S 又 13.6m）。
      //   ① 只响应实际靠近：巨兽沿法线朝玩家的相对速度 closing>0 才推，且单帧推挤量 ≤ closing·dt（不会被巨兽带着平移）；
      //   ② 一次接触的总推挤预算 cap = min(6m, 1.5×max(player.len, fl))：用完后改为沿切线滑向巨兽侧面（不再沿法线被搬）；
      //   ③ 兜底：从本次接触起点算起位移 ≥ 7.5m 即停止推挤（非冲撞重叠不扣血，巨兽自行游过）。
      if (boss._pushOx === undefined || T - boss._pushT > 0.5) { boss._pushOx = player.x; boss._pushOz = player.z; boss.pushAcc = 0; }
      const nx = dx / d, nz = dz / d;                                  // 巨兽 → 玩家
      let fvx = f.dir * f.speed, fvz = 0;
      if (boss._fpx !== undefined && dt > 1e-4) { fvx = (f.x - boss._fpx) / dt; fvz = (f.z - boss._fpz) / dt; }
      const closing = (fvx - player.vx) * nx + (fvz - player.vz) * nz;   // 相对法向靠近速度（>0 = 巨兽正在压向玩家）
      const cap = Math.min(6, 1.5 * Math.max(player.len, fl));
      const fromOrigin = Math.hypot(player.x - boss._pushOx, player.z - boss._pushOz);
      if (closing > 0.05 && fromOrigin < 7.5) {
        let amt = Math.min(0.6, pushR - d, closing * dt + 0.002);
        if (boss.pushAcc + amt > cap) {
          let tx = -nz, tz = nx;
          if (player.vx * tx + player.vz * tz < -0.01) { tx = -tx; tz = -tz; }
          player.x = clamp(player.x + tx * amt, -WORLD.halfW + 1.5, WORLD.halfW - 1.5);
          player.z = clamp(player.z + tz * amt, -WORLD.halfD + 1.5, WORLD.halfD - 1.5);
        } else {
          boss.pushAcc += amt;
          player.x = clamp(player.x - nx * amt, -WORLD.halfW + 1.5, WORLD.halfW - 1.5);
          player.z = clamp(player.z - nz * amt, -WORLD.halfD + 1.5, WORLD.halfD - 1.5);
        }
        if (player.vx * dx + player.vz * dz < 0) { player.vx *= 0.3; player.vz *= 0.3; }
      }
      boss._pushT = T;
    } else if (boss._pushT !== undefined && T - boss._pushT > 0.5) { boss._pushOx = undefined; }
    boss._fpx = f.x; boss._fpz = f.z;
  }

  // ---------- 连吃提示 ----------
  let comboTimer = 0;
  function showComboTag() {
    const el = $('combo-tag');
    el.innerHTML = '连吃 ×' + player.combo + '<small>得分 ×' + (1 + Math.min(player.combo - 1, 15) * 0.15).toFixed(2) + '</small>';
    el.classList.add('show'); el.classList.remove('pop'); void el.offsetWidth; el.classList.add('pop');
    clearTimeout(comboTimer); comboTimer = setTimeout(() => el.classList.remove('show'), 2000);
  }

  // ---------- HUD ----------
  let hudDirty = true, hudT = 0;
  // 顶部状态卡底边 → CSS 变量 --tl-b：窄屏下 toast / hint / hidden-tag / lock-info 依次排在状态卡下方，不再遮挡 HP 条/体力条/徽章
  const hudTlEl = $('hud-tl');
  let hudTlB = -1;
  function syncHudTop() {
    if (!hudTlEl) return;
    const b = Math.round(hudTlEl.offsetTop + hudTlEl.offsetHeight);   // 布局盒（不含入场 translate 动画/transform），--tl-b 不会在面板入场时抖一下
    if (b > 0 && b !== hudTlB) { hudTlB = b; document.documentElement.style.setProperty('--tl-b', b + 'px'); }
  }
  // C 组（gp3）：深海巨兽血条（HUD 顶部居中：名字 + 细长条 + 无视对象 pointer-events:none）
  function syncBossHud() {
    const el = $('boss-bar'); if (!el) return;
    const on = !!(boss.phase === 'active' && boss.f);
    el.classList.toggle('show', on);
    const hudEl = $('hud'); if (hudEl) hudEl.classList.toggle('has-boss', on);
    if (on) {
      const nm = $('boss-name'), hp = $('boss-hp'), fill = $('boss-fill');
      if (nm) nm.textContent = boss.name || '深海巨兽';
      if (hp) hp.textContent = boss.hp + ' / ' + boss.maxHp;
      if (fill) fill.style.width = (clamp(boss.hp / Math.max(1, boss.maxHp), 0, 1) * 100).toFixed(1) + '%';
      el.classList.toggle('low', boss.hp / Math.max(1, boss.maxHp) <= 0.34);
      el.classList.toggle('charging', boss.charge === 'warn' || boss.charge === 'charge');
    } else el.classList.remove('low', 'charging');
  }
  window.addEventListener('resize', syncHudTop);
  if (window.ResizeObserver) { try { new ResizeObserver(syncHudTop).observe(hudTlEl); } catch (e) {} }
  const HINT_NARROW = '(max-width: 860px)';
  function hintMs() { return (window.matchMedia && window.matchMedia(HINT_NARROW).matches) ? 2600 : 8000; }   // 手机窄屏：操作说明 2.6s 后自动淡出
  function updateHUD() {
    const st = STAGES[player.stage];
    const curPh = evoPhase(Math.min(player.stage, STAGE_SEQ.length - 1));
    const nxtPh = evoPhase(Math.min(player.stage + 1, STAGE_SEQ.length - 1));
    $('p-stage').textContent = st.name;
    $('p-stage').title = st.kind + ' · ' + st.name;
    $('p-form').textContent = '阶段' + curPh.id + ' · ' + curPh.short;
    $('hpfill').style.width = clamp(player.hp / player.maxHp * 100, 0, 100) + '%';
    $('hptext').textContent = Math.max(0, Math.round(player.hp));
    const sta = clamp(player.stamina, 0, player.maxStamina);
    $('stfill').style.width = (sta / player.maxStamina * 100) + '%';
    $('stfill').classList.toggle('low', sta < DASH_MIN_STAMINA);
    $('sttext').textContent = String(Math.round(sta));
    $('xp-label').textContent = '进化 ' + player.xp + ' / ' + player.need;
    $('xp-next').textContent = '下一形态：？？？';
    $('xpfill').style.width = clamp(player.xp / player.need * 100, 0, 100) + '%';
    const left = Math.max(0, player.need - player.xp);
    const hintEl = $('xp-hint');
    if (hintEl) hintEl.textContent = left <= 0 ? '已攒满经验，再吞 1 条即进化' : '还差 ' + left + ' 次捕食（' + left + ' 经验）可进化';
    const unlockEl = $('xp-unlock');
    if (unlockEl) {
      const isPhaseUp = nxtPh.id !== curPh.id && player.stage < STAGE_SEQ.length;
      unlockEl.textContent = isPhaseUp ? '▲ 进阶 ' + nxtPh.name : '';   // 只提示跨阶段，不剧透下一形态/能力
      unlockEl.classList.toggle('phase', isPhaseUp);
    }
    $('buffs').innerHTML = (player.shieldT > 0 ? '<span class="buff">🛡 ' + player.shieldT.toFixed(1) + 's</span>' : '') + (player.frenzyT > 0 ? '<span class="buff">⚡ ' + player.frenzyT.toFixed(1) + 's</span>' : '');
    // A 组·新道具小图标行（≤4 个，带剩余秒数）
    const gpb = $('gp-buffs');
    if (gpb) {
      let gh = '';
      if (player.inkT > 0) gh += '<span class="gb ink">🦑 ' + player.inkT.toFixed(1) + 's</span>';
      if (player.magnetT > 0) gh += '<span class="gb magnet">🧲 ' + player.magnetT.toFixed(1) + 's</span>';
      if (player.vitalT > 0) gh += '<span class="gb vital">🫧 ' + player.vitalT.toFixed(1) + 's</span>';
      if (player.powerT > 0) gh += '<span class="gb power">💪 ' + player.powerT.toFixed(1) + 's</span>';
      if (gpb._gh !== gh) { gpb.innerHTML = gh; gpb._gh = gh; }
    }
    // A 组·洋流方向小箭头（小地图右上角，随镜头朝向旋转；0°=屏幕上方）
    const ca = $('cur-arrow');
    if (ca) {
      ca.classList.toggle('show', cur.on);
      if (cur.on) {
        const cy2 = Math.cos(cam.yaw), sy2 = Math.sin(cam.yaw);
        const sx2 = cur.x * cy2 - cur.z * sy2, sf2 = -cur.x * sy2 - cur.z * cy2;   // 屏幕右向 / 屏幕前向分量
        const ic = $('cur-arrow-ic'); if (ic) ic.style.transform = 'rotate(' + (Math.atan2(sx2, sf2) * 180 / Math.PI).toFixed(0) + 'deg)';
        const sc2 = $('cur-arrow-sec'); if (sc2) { const leftS = Math.max(0, Math.ceil(dyn.dur - dyn.t)); sc2.textContent = (dyn.phase === 'active' ? leftS : 0) + 's'; }
      }
    }
    $('hidden-tag').classList.toggle('show', !!(player.stealth || player.hidden) && game.started && player.alive);
    if (game.started && player.alive) {
      const ht = $('hidden-tag');
      if (player.stealth) {
        const tn = player.stealthTerrain === 'kelp' ? '海藻' : (player.stealthTerrain === 'coral' ? '珊瑚/礁石' : '开阔水域');
        const tK = player.stealthTerrainK || 0.9;
        const dR = STEALTH_BASE_SENSE * (player.stealthDetect || 1);
        ht.textContent = '🫥 隐蔽中 · 体力 -10/s · 约 ' + Math.max(0, Math.ceil(player.stamina / STEALTH_DRAIN)) + 's · ' + tn + ' ×' + tK.toFixed(1) + ' · 被察觉约 ' + dR.toFixed(1) + 'm';
      } else if (player.hidden) ht.textContent = '🫥 掩体中 · 大鱼看不见你';
    }
    const zc = $('zone-cur');
    if (zc) {
      const curZ = zoneAt(player.x, player.z);
      zc.innerHTML = '🌊 当前海域：<b>' + (curZ ? curZ.name : '开阔海域') + '</b>';
    }
    const zl = $('zone-lock');   // rls1：取消海域解锁 → 锁定提示永不显示
    if (zl) zl.classList.remove('show');
    const sbtn = $('btn-stealth');
    if (sbtn) { sbtn.classList.toggle('on', !!player.stealth); sbtn.classList.toggle('low', player.stamina < STEALTH_DRAIN); }
    $('eaten').textContent = String(player.eaten);
    $('score').textContent = Math.round(player.score).toLocaleString('en-US');
    const db = $('btn-dash');
    db.classList.toggle('ready', player.dashCd <= 0 && player.stamina >= DASH_MIN_STAMINA);
    db.style.opacity = player.dashCd > 0 ? String(0.5 + 0.5 * (1 - player.dashCd / 1.8)) : (player.stamina >= DASH_MIN_STAMINA ? '1' : '0.55');
    // C 组：巨兽血条 + 限时冲刺倒计时胶囊（顶部居中；经典模式不显示计时）
    syncBossHud();
    const mt = $('mode-timer');
    if (mt) {
      const mc = modeCfg(), show = !!(game.started && mc.timed);
      mt.classList.toggle('show', show);
      if (show) {
        const left = Math.max(0, Math.ceil(mc.timed - game.time));
        const secEl = $('mode-timer-sec'); if (secEl) secEl.textContent = String(left);
        mt.classList.toggle('low', left <= 10);
      }
      const hudEl = $('hud'); if (hudEl) hudEl.classList.toggle('has-mode-timer', show);
    }
    syncHudTop();
  }

  // ---------- 锁定目标信息标签：🎯 名称 · 距离 m · 可吃/危险（锁定变化时立即刷新 + 每 0.2s 刷新） ----------
  let lockSig = '', lockInfoT = 0;
  function updateLockInfo(force) {
    const el = $('lock-info'); if (!el) return;
    let text = '', cls = '';
    if (lock && lock.state === 'swim' && lock.root && lock.root.parent && game.started && player.alive) {
      const fl = lock.len * (lock.scale || 1);
      const dist = Math.hypot(lock.x - player.x, lock.y - player.y, lock.z - player.z);
      const edible = fl <= preyThr();
      const danger = !edible && !isFinal() && fl > player.len * PRED_EDIBLE_K;
      text = '🎯 ' + (lock.sp.zh || lock.sp.name) + ' · ' + dist.toFixed(1) + 'm · ' + (edible ? '可吃' : (danger ? '危险' : '不可吃'));
      cls = edible ? 'eat' : (danger ? 'danger' : '');
    }
    const sig = cls + '|' + text;
    if (!force && sig === lockSig) return;
    lockSig = sig;
    el.textContent = text;
    el.className = text ? ('show' + (cls ? ' ' + cls : '')) : '';
  }
  function toggleMute() {
    audio.setMuted(!audio.isMuted());
    const off = audio.isMuted();
    $('btn-sound').textContent = off ? '🔇' : '🔊';
    $('btn-sound').classList.toggle('off', off);
  }

  // ---------- 开始 / 结束 ----------
  function startGame() {
    lbNameClose();                                             // v8.2：任何入口开局都收起昵称登记卡（自动/脚本直接 startGame 也不会留遮罩）
    lbPlayPing();                                              // v8.2：真正开局 → 静默上报 1 次人次（未登录不发；失败不阻断）
    for (const f of fishSys.list.slice()) fishSys.remove(f);
    resetPlayer();
    clearPickups();
    game.modeId = MODE.id;                                       // C 组：本局模式开局锁定（经典 / 生存 / 限时冲刺）
    const _mc = modeCfg();
    bossReset();
    dynReset();
    game.started = true; game.time = 0; game.overT = -1; game.spawnT = 0.1; game.predT = 5.0 / _mc.predK; game.shake = 0;
    game.safeT = _mc.safe;                                     // 开局安全期：经典 5s；生存模式 2s（期间掠食者不主动猎杀，第一条掠食者在安全期结束时/前刷出）
    game.modeTideT = _mc.tideEvery; game.timedLeft = _mc.timed;
    game.punch = 0; game.evoZoomT = 0; game.evoZoomBase = null; cam.evoK = 1; game.eventT = rand(11, 15); game.pickupT = 5;
    game.gardenT = 1.5; game.lanternT = 2.0; game.giantT = rand(26, 42);       // D 组·生态：花园鳗群 / 灯笼鱼群 / 座头鲸 计时
    // v5.9.1：开始页彻底退出渲染与命中（.hidden=display:none!important + inline display:none + aria-hidden），
    // 且 #start 已无 backdrop-filter —— 避免 iOS Safari 遗留合成层把进入游戏后的画面盖黑/糊住
    const stEl = $('start');
    if (stEl) { stEl.classList.add('hidden'); stEl.style.display = 'none'; stEl.setAttribute('aria-hidden', 'true'); }
    $('over').classList.add('hidden'); $('hud').classList.remove('hidden');
    $('evolve').classList.add('hidden');
    // fixqa4 N-03：开机欢迎 toast 仍在显示时（手机窄屏与 hint 同槽 tl-b+8）先不亮 hint，等 toast 收起（1.8s）后再显示，避免整块重叠
    {
      const _hintShow = () => { const ab = $('ach-banner'); if (ab && ab.classList.contains('show')) { hintTimer = setTimeout(_hintShow, 400); return; } $('hint').classList.remove('gone'); clearTimeout(hintTimer); hintTimer = setTimeout(() => $('hint').classList.add('gone'), hintMs()); };   // 成就横幅显示中先不亮 hint（N-03）
      clearTimeout(hintTimer);
      if ($('toast').classList.contains('show')) hintTimer = setTimeout(_hintShow, 2150); else _hintShow();   // toast 1.8s + 0.25s 淡出后再显示
    }
    audio.ensure(); audio.resume(); audio.startAmbient(); audio.click();
    // 开场：几条能在眼前吃的鱼
    cam.lx = 0; cam.ly = 1.2; cam.lz = 0; cam.yaw = -Math.PI / 2; cam.pitch = 0.32; cam.userDist = 1; cam.manualT = -9; cam.pan = 0; cam.tilt = 0; cam.dQy = 0; cam.dQp = 0; cam.dzX = 0; cam.dzY = 0; cam.pitchGoal = null; lock = null; updateLockInfo(true);   // v10：开局俯仰 0.24→0.30；v12：0.30→0.32（抬头一点，光柱落点/中段不被前景植物挡住；玩家仍自主控制）
    cam.bndTight = false; cam.bndW = 0; cam.bndOX = cam.bndOY = cam.bndOZ = 0; cam.bndHas = false; cam.bndPX = cam.bndPY = cam.bndPZ = 0;   // fixqa5 R4-03：新一局清空边界相机平滑/滞回状态
    for (let i = 0; i < 6; i++) {
      const f = spawnPrey(clamp(player.y + rand(-2.2, 2.6), -2, 5));
      if (f) { f.x = cam.lx + rand(-view.halfW * 0.7, view.halfW * 0.7); f.laneY = f.y; }
    }
    hudDirty = true; updateHUD();
    if (window.__perfT && window.__perfT.gameStart == null) window.__perfT.gameStart = Math.round(performance.now());
  }
  let hintTimer = 0;
  function showOver(reason) {
    game.started = false;
    { const mtEl = $('mode-timer'); if (mtEl) mtEl.classList.remove('show', 'low'); const hudEl = $('hud'); if (hudEl) hudEl.classList.remove('has-mode-timer'); }   // C 组：结算立即收起倒计时胶囊（不依赖下一帧 HUD 刷新）
    $('o-eaten').textContent = String(player.eaten);
    $('o-form').textContent = STAGES[player.stage].name;
    $('o-score').textContent = Math.round(player.score).toLocaleString('en-US');
    const mc = modeCfg(), timedUp = reason === 'time' && mc.timed > 0;
    const tEl = $('over-title'), kEl = $('over-kicker');
    if (tEl) tEl.textContent = timedUp ? '时间到！' : '你被吃掉了…';
    if (kEl) kEl.textContent = timedUp ? 'TIME UP' : 'GAME OVER';
    let modeBest;
    if (game.modeId === 'classic') {                           // 经典：完全沿用旧逻辑（game.best / SAVE_KEY）
      if (player.score > game.best) {
        game.best = Math.round(player.score);
        try { localStorage.setItem(SAVE_KEY, JSON.stringify({ best: game.best })); } catch (e) { /* ignore */ }
      }
      modeBest = game.best;
      if (modeBest > MODE.best.classic) { MODE.best.classic = Math.round(modeBest); saveModeBest(); }
    } else {                                                   // 生存 / 限时：按模式各记最佳纪录
      if (player.score > MODE.best[game.modeId]) { MODE.best[game.modeId] = Math.round(player.score); saveModeBest(); }
      modeBest = MODE.best[game.modeId];
    }
    $('o-best').textContent = Math.round(modeBest).toLocaleString('en-US');
    const om = $('o-mode'); if (om) om.textContent = '模式：' + mc.name + ' · 最佳纪录 ' + Math.round(modeBest).toLocaleString('en-US');
    $('over').classList.remove('hidden');
    lbOnGameOver();                                            // v8.2：记本机历史 + 自动 POST 成绩（失败静默，面板显示离线）
    gpOnGameOver();                                            // v8.2 B：成就/每日任务落盘 + 结算时再核一次
  }

  // ---------- 刷鱼节奏 ----------
  function updateSpawner(dt) {
    game.time += dt;
    const _mc = modeCfg();
    if (_mc.timed && game.time >= _mc.timed) { game.time = _mc.timed; showOver('time'); return; }   // C 组·限时冲刺：90 秒到点结算（不判死）
    // 离镜头太远的鱼回收，世界不会越积越多
    for (let i = fishSys.list.length - 1; i >= 0; i--) {
      const f = fishSys.list[i];
      if (f.state === 'swim' && (Math.hypot(f.x - player.x, f.z - player.z) > view.halfW + 26 || f.y > WORLD.yMax + 3 || f.y < env.seabedY(f.x, f.z) - 4)) fishSys.remove(f);
    }
    const R = view.halfW + 9;
    if (game.safeT > 0) game.safeT = Math.max(0, game.safeT - dt);
    game.spawnT -= dt;
    if (game.spawnT <= 0) {
      game.spawnT = rand(0.4, 0.85);
      let preyNear = 0;
      const thr = preyThr(), R2 = R * R;
      for (let i = 0; i < fishSys.list.length; i++) {
        const f = fishSys.list[i];
        if (f.state !== 'swim' || f.len * f.scale > thr) continue;
        const fx = f.x - player.x, fz = f.z - player.z;
        if (fx * fx + fz * fz < R2) preyNear++;
      }
      if (preyNear < 9) spawnPrey();
    }
    game.predT -= dt;
    if (game.predT <= 0 && game.safeT <= 0) {
      game.predT = rand(4.2, 6.5) / _mc.predK;   // 原 5.5~8.5s → 4.2~6.5s；C 组·生存模式再 ÷1.8（刷新频率 ×1.8；经典 ÷1 不变）
      let preds = 0;   // 只数「能猎杀玩家」的掠食者（体长 > 玩家 ×1.02），上限 3 条，避免满屏掠食者
      for (let i = 0; i < fishSys.list.length; i++) {
        const f = fishSys.list[i];
        if (f.state === 'swim' && f.len * f.scale > player.len * PRED_EDIBLE_K) preds++;
      }
      if (preds < 3) {
        const p = spawnPredator();
        if (p && (p.kind === 'shark' || p.kind === 'manta')) toast('⚠ ' + (p.sp.zh || p.sp.name) + ' 正在附近游弋');
      }
    }
    // ---- D 组·生态刷鱼（与既有 spawnT/predT 静音约定一致：spawnT>1e8 时整块跳过，探针不受影响）----
    if (game.spawnT < 1e8 && player.alive) {
      const zNow = zoneAt(player.x, player.z), zk = zNow ? zNow.kind : null;
      game.gardenT -= dt;
      if (game.gardenT <= 0) {
        game.gardenT = 1.6;
        if ((zk === 'coral' || zk === 'wreck') && game.safeT <= 0) {    // 花园鳗：珊瑚花园 / 沉船沙地，成簇 12–20 条
          let gN = 0, gFar = 1e9;
          for (let i = 0; i < fishSys.list.length; i++) {
            const f = fishSys.list[i];
            if (!f._garden || f.state !== 'swim') continue;
            const dd = Math.hypot(f.x - player.x, f.z - player.z);
            if (dd < 45) gN++;
            if (dd < gFar) gFar = dd;
          }
          if (gN < 14 && gFar > 16 && fishSys.list.length < 150) {
            for (let k = 0; k < 10; k++) {
              const a = rand(0, 6.283), rr = rand(10, 19);
              const cx = player.x + Math.cos(a) * rr, cz = player.z + Math.sin(a) * rr;
              if (Math.abs(cx) > WORLD.halfW - 7 || Math.abs(cz) > WORLD.halfD - 7) continue;
              const z2 = zoneAt(cx, cz);
              if (!z2 || (z2.kind !== 'coral' && z2.kind !== 'wreck')) continue;
              let clear = true;
              for (const s of solids) { const dx = cx - s.x, dz = cz - s.z, q = s.r + 4.2; if (dx * dx + dz * dz < q * q) { clear = false; break; } }
              if (!clear) continue;
              spawnGardenCluster(cx, cz);
              break;
            }
          }
        }
      }
      game.lanternT -= dt;
      if (game.lanternT <= 0) {
        game.lanternT = 2.4;
        if (zk === 'canyon' && game.safeT <= 0) {                       // 灯笼鱼：深海岩廊成群（4–7 条发光点）
          let n = 0, near = 1e9;
          for (let i = 0; i < fishSys.list.length; i++) {
            const f = fishSys.list[i];
            if (f.kind !== 'lantern' || f.state !== 'swim') continue;
            const dd = Math.hypot(f.x - player.x, f.z - player.z);
            if (dd < 40) n++;
            if (dd < near) near = dd;
          }
          if (n < 14 && near > 13 && fishSys.list.length < 150) {
            for (let k = 0; k < 6; k++) {
              const a = rand(0, 6.283), rr = rand(9, 17);
              const cx = player.x + Math.cos(a) * rr, cz = player.z + Math.sin(a) * rr;
              if (Math.abs(cx) > WORLD.halfW - 8 || Math.abs(cz) > WORLD.halfD - 8) continue;
              const z2 = zoneAt(cx, cz);
              if (!z2 || z2.kind !== 'canyon') continue;
              const cy = clamp(env.seabedY(cx, cz) + rand(3.0, 7.0), WORLD.yMin + 3, WORLD.yMax - 3);
              spawnLanternShoal(cx, cy, cz);
              break;
            }
          }
        }
      }
      game.giantT -= dt;
      if (game.giantT <= 0) {
        game.giantT = rand(40, 66);
        if (game.safeT <= 0) {
          let hb = 0;
          for (let i = 0; i < fishSys.list.length; i++) if (fishSys.list[i].kind === 'humpback' && fishSys.list[i].state === 'swim') hb++;
          if (hb < 1 && fishSys.list.length < 150) spawnHumpback();     // 座头鲸：偶尔路过的巨兽（巡游）
        }
      }
    }
  }

  // ---------- 海域地图（小地图） ----------
  const mm = $('minimap'), mctx = mm.getContext('2d');
  let mmT = 0;
  const _mm = { W: 0, H: 0, s: 1 };   // 小地图投影复用（MX/MY 提到 drawMinimap 外，避免每次新建闭包）
  const MX = (x) => _mm.W / 2 + x * _mm.s, MY = (z) => _mm.H / 2 + z * _mm.s;
  function drawMinimap() {
    const W = mm.width, H = mm.height;
    const wx = WORLD.halfW, wz = WORLD.halfD;
    const s = _mm.s = Math.min((W - 8) / (wx * 2), (H - 8) / (wz * 2));
    _mm.W = W; _mm.H = H;
    mctx.clearRect(0, 0, W, H);
    const g = mctx.createLinearGradient(0, 0, 0, H);
    g.addColorStop(0, 'rgba(18,86,124,0.55)'); g.addColorStop(1, 'rgba(4,24,40,0.78)');
    mctx.fillStyle = g; mctx.fillRect(0, 0, W, H);
    // 海域边界（俯视：横向 x，纵向 z）
    mctx.strokeStyle = 'rgba(150,215,235,0.4)'; mctx.lineWidth = 1.5;
    mctx.strokeRect(MX(-wx), MY(-wz), wx * 2 * s, wz * 2 * s);
    // 海域分区（rls1：全部区域初始开放）—— 各自颜色 + 名称（当前所在区加亮描边），不再有灰色虚线/🔒 标记
    {
      const zs = zoneList();
      const curZ = player.alive ? zoneAt(player.x, player.z) : null;
      if (zs) for (let zi = 0; zi < zs.length; zi++) {
        const zn = zs[zi], cx = MX(zn.x), cy = MY(zn.z), rr = zn.r * s;
        if (cx + rr < 0 || cx - rr > W || cy + rr < 0 || cy - rr > H) continue;
        const col = ZONE_COLOR[zn.kind] || [160, 200, 220], isCur = zn === curZ;
        mctx.beginPath(); mctx.arc(cx, cy, rr, 0, TAU);
        mctx.fillStyle = 'rgba(' + col[0] + ',' + col[1] + ',' + col[2] + ',' + (isCur ? 0.28 : 0.15) + ')'; mctx.fill();
        mctx.strokeStyle = 'rgba(' + col[0] + ',' + col[1] + ',' + col[2] + ',' + (isCur ? 0.98 : 0.62) + ')'; mctx.lineWidth = isCur ? 2.6 : 1.4; mctx.stroke();
        mctx.textAlign = 'center'; mctx.textBaseline = 'middle';
        mctx.font = 'bold 15px -apple-system, "PingFang SC", "Microsoft YaHei", sans-serif';
        mctx.fillStyle = 'rgba(' + col[0] + ',' + col[1] + ',' + col[2] + ',' + (isCur ? 1 : 0.85) + ')';
        mctx.fillText(zn.name, cx, cy - (isCur ? 6 : 0));
        if (isCur) { mctx.font = 'bold 11px -apple-system, "PingFang SC", sans-serif'; mctx.fillStyle = 'rgba(255,238,180,0.95)'; mctx.fillText('● 当前', cx, cy + 10); }
      }
    }
    // 礁石柱
    for (const c of covers) {
      mctx.fillStyle = 'rgba(20,60,80,0.95)'; mctx.beginPath(); mctx.arc(MX(c.x), MY(c.z), Math.max(3.5, c.r * s * 0.95), 0, TAU); mctx.fill();
      mctx.strokeStyle = 'rgba(126,200,230,0.4)'; mctx.stroke();
    }
    // 道具
    for (const p of pickups) { mctx.fillStyle = '#b6ffb0'; mctx.beginPath(); mctx.arc(MX(p.x), MY(p.z), 3.2, 0, TAU); mctx.fill(); }
    // 鱼点
    for (const f of fishSys.list) {
      if (f.state !== 'swim') continue;
      const fl = f.len * f.scale, px = MX(f.x), py = MY(f.z);
      if (fl <= preyThr()) {
        mctx.fillStyle = 'rgba(150,238,255,0.85)'; mctx.beginPath(); mctx.arc(px, py, 2.4, 0, TAU); mctx.fill();
      } else if (!isFinal() && fl > player.len * PRED_EDIBLE_K) {
        const pulse = f._chasing ? (0.65 + 0.35 * Math.sin(game.time * 9)) : 0.8;
        mctx.fillStyle = 'rgba(255,92,108,' + pulse.toFixed(2) + ')';
        mctx.beginPath(); mctx.arc(px, py, 5, 0, TAU); mctx.fill();
        mctx.strokeStyle = 'rgba(255,150,160,0.6)'; mctx.lineWidth = 1.4; mctx.beginPath(); mctx.arc(px, py, 8, 0, TAU); mctx.stroke();
      } else { mctx.fillStyle = 'rgba(210,225,232,0.55)'; mctx.beginPath(); mctx.arc(px, py, 3, 0, TAU); mctx.fill(); }
    }
    // 玩家：位置 + 朝向箭头 + 镜头朝向
    if (player.alive) {
      const px = MX(player.x), py = MY(player.z);
      const hx = Math.cos(player.yaw || 0), hz = -Math.sin(player.yaw || 0);
      mctx.strokeStyle = 'rgba(180,240,255,0.45)'; mctx.lineWidth = 1.4; mctx.beginPath(); mctx.moveTo(px, py);
      mctx.lineTo(px - Math.sin(cam.yaw) * 24, py - Math.cos(cam.yaw) * 24); mctx.stroke();
      mctx.strokeStyle = '#ffd166'; mctx.lineWidth = 2.6; mctx.beginPath(); mctx.moveTo(px, py); mctx.lineTo(px + hx * 15, py + hz * 15); mctx.stroke();
      mctx.fillStyle = '#ffd166'; mctx.beginPath(); mctx.arc(px, py, 5, 0, TAU); mctx.fill();
      mctx.strokeStyle = 'rgba(255,255,255,0.95)'; mctx.lineWidth = 1.8; mctx.beginPath(); mctx.arc(px, py, 7.6, 0, TAU); mctx.stroke();
    }
  }

  // ---------- 主循环 ----------
  let last = performance.now(), T = 0;
  const _mv = new THREE.Vector3();
  // ---------- 帧率监视（自动降级用） ----------
  const PERF = { acc: 0, frames: 0, win: 60, lowT: 0 };
  function measureFps(ms) {
    ms = Math.max(300, ms || 1500);
    return new Promise((resolve) => {
      let n = 0; const t0 = performance.now();
      const tick = () => { n++; const el = performance.now() - t0; if (el >= ms) resolve(Math.round(n * 10000 / el) / 10); else requestAnimationFrame(tick); };
      requestAnimationFrame(tick);
    });
  }

  // ---------- 每种动物头顶的名字标签 ----------
  const labelPool = [], labelLayer = $('labels'), _lv = new THREE.Vector3(), meEl = $('me');
  // 标签计算的复用缓冲（避免每帧新建数组/对象/闭包）
  const _lblItems = [], _lblVis = [], _lblPlacedX = [], _lblPlacedY = [];
  const _lblCls = [];   // 类名查表：避免每帧给每个可见标签拼新字符串
  for (let k = 0; k < 16; k++) _lblCls.push('fl-label' + ((k & 1) ? ' pred' : ((k & 2) ? ' prey' : '')) + ((k & 4) ? ' far' : '') + ((k & 8) ? ' lock' : ''));
  let _lblHintCache = null, _lblHb = 0, _lblHbT = -9;
  function _lblCmp(a, b) { const A = _lblItems[a], B = _lblItems[b]; return (A.far ? 1 : 0) - (B.far ? 1 : 0) || A.y - B.y; }
  function ensureLabels(n) {
    while (labelPool.length < n) {
      const d = document.createElement('div'); d.className = 'fl-label'; d.style.display = 'none';
      labelLayer.appendChild(d); labelPool.push(d);
    }
  }
  function updateLabels() {
    if (!labelLayer) return;
    const list = fishSys.list;
    if (list.length + 2 > labelPool.length) ensureLabels(list.length + 2);
    let ni = 0;
    const W = window.innerWidth, H = window.innerHeight;
    for (let i = 0; i < list.length; i++) {
      const f = list[i];
      if (f.state !== 'swim' || f === player.f) continue;
      const sc = f.scale || 1;
      _lv.set(f.x, f.y + Math.max(0.45, f.len * sc * 0.46), f.z).project(camera);
      if (_lv.z > 1 || _lv.x < -1.05 || _lv.x > 1.05 || _lv.y < -1.05 || _lv.y > 1.05) continue;
      const ddx = f.x - player.x, ddy = f.y - player.y, ddz = f.z - player.z;
      const dist = Math.sqrt(ddx * ddx + ddy * ddy + ddz * ddz);
      if (dist > 20) continue;
      let it = _lblItems[ni];
      if (!it) { it = { x: 0, y: 0, name: '', lock: false, big: false, small: false, far: false }; _lblItems[ni] = it; }
      ni++;
      it.x = (_lv.x * 0.5 + 0.5) * W; it.y = (-_lv.y * 0.5 + 0.5) * H;
      // 同一段文字只拼一次（距离按米取整变化 / 锁定状态变化时才重建），避免每帧给每条鱼新建字符串
      const dm = dist <= 16 ? Math.max(1, Math.round(dist)) : 0, lk = f === lock;
      if (f._lblDm !== dm || f._lblLk !== lk) {
        f._lblDm = dm; f._lblLk = lk;
        f._lblName = (lk ? '🎯 ' : '') + (f._boss ? (f._bossName || '深海巨兽') : (f.sp.zh || f.sp.name)) + (dm ? ' ' + dm + 'm' : '');
      }
      it.name = f._lblName;
      it.lock = lk; it.big = f.len * sc > player.len * 1.12; it.small = f.len * sc < player.len * 0.9; it.far = dist > 15;
    }
    // 同屏标签过多时做简单的避让：竖向错开 + 只保留离玩家最近的 6 个（先按 far / y 排）
    // 只保留不在 HUD 安全带里的标签（避开顶部信息栏与底部小地图/按钮）；hint 位置 0.5s 采样一次，避免每帧强制回流
    if (!_lblHintCache) _lblHintCache = $('hint');
    if (T - _lblHbT > 0.5) { _lblHbT = T; _lblHb = _lblHintCache ? _lblHintCache.getBoundingClientRect().bottom : 0; }
    const hb = _lblHb;
    const topSafe = Math.max(W < 800 ? 176 : 92, hb + 8), botSafe = H - 100;
    _lblVis.length = 0;
    const liEl = $('lock-info'); const liR = (liEl && liEl.classList.contains('show')) ? liEl.getBoundingClientRect() : null;
    for (let i = 0; i < ni; i++) { const it = _lblItems[i]; if (it.y > topSafe && it.y < botSafe && !(liR && it.x > liR.left - 12 && it.x < liR.right + 12 && it.y > liR.top - 12 && it.y < liR.bottom + 16)) { it.x = clamp(it.x, 56, W - 56); _lblVis.push(i); } }
    _lblVis.sort(_lblCmp);
    if (_lblVis.length > 6) _lblVis.length = 6;
    let np = 0, k = 0;
    for (let vi = 0; vi < _lblVis.length; vi++) {
      const it = _lblItems[_lblVis[vi]];
      let y = it.y;
      for (let guard = 0; guard < 12; guard++) {
        let hit = false;
        for (let p = 0; p < np; p++) { if (Math.abs(_lblPlacedX[p] - it.x) < 64 && Math.abs(_lblPlacedY[p] - y) < 17) { y = _lblPlacedY[p] - 18; hit = true; break; } }
        if (!hit) break;
      }
      _lblPlacedX[np] = it.x; _lblPlacedY[np] = y; np++;
      const d = labelPool[k++];
      if (d.style.display !== 'block') d.style.display = 'block';
      d.style.left = it.x.toFixed(1) + 'px';
      d.style.top = y.toFixed(1) + 'px';
      if (d.textContent !== it.name) d.textContent = it.name;
      const cls = _lblCls[(it.big ? 1 : 0) | (it.small ? 2 : 0) | (it.far ? 4 : 0) | (it.lock ? 8 : 0)];
      if (d.className !== cls) d.className = cls;
    }
    for (; k < labelPool.length; k++) if (labelPool[k].style.display !== 'none') labelPool[k].style.display = 'none';
  }

  function loop(now) {
    requestAnimationFrame(loop);
    const rawDt = (now - last) / 1000;
    const dt = Math.min(0.05, Math.max(0.0005, rawDt)); last = now; T += dt;
    // 性能自动降级：0.5s 窗口统计帧率；fps 连续 4s < 28 → 切低画质（只执行一次）
    if (rawDt > 0.5) { PERF.acc = 0; PERF.frames = 0; PERF.lowT = 0; }           // 切后台 / 窗口被遮挡被节流 / 长停顿：重新计时
    else if (rawDt > 0) {
      PERF.acc += rawDt; PERF.frames++;
      if (PERF.acc >= 0.5) {
        PERF.win = Math.round(PERF.frames * 10 / PERF.acc) / 10;
        if (QUALITY.source === 'auto' && !document.hidden) {
          if (PERF.win < 28) { PERF.lowT += PERF.acc; if (PERF.lowT >= 4.0) applyQuality('low', 'auto-fallback'); }
          else PERF.lowT = 0;
        }
        PERF.acc = 0; PERF.frames = 0;
      }
    }
    if (game.started && player.alive) {
      updatePlayer(dt);
      updateSpawner(dt);
      updateFishAI(dt);
    }
    updateBoss(dt);                                            // C 组：深海巨兽（预警/出现/冲撞/血条/离去；未开局或死亡时安静收场）
    if (game.overT > 0) { game.overT -= dt; if (game.overT <= 0) showOver(); }
    // cam2：拖拽待应用增量的指数阻尼消费（不硬跟）——follow/orbit 落到 cam.yaw/cam.pitch，第一人称落到 cam.pan/cam.tilt（环视）
    if (cam.dQy !== 0 || cam.dQp !== 0) {
      const kd = 1 - Math.exp(-dt * CAM_DRAG_SMOOTH);
      const sy0 = cam.dQy * kd, sp0 = cam.dQp * kd;
      cam.dQy -= sy0; cam.dQp -= sp0;
      if (Math.abs(cam.dQy) < 1e-5) cam.dQy = 0;
      if (Math.abs(cam.dQp) < 1e-5) cam.dQp = 0;
      if (cam.mode === 'fp') {
        cam.pan = clamp(cam.pan + sy0, -CAM_FP.panMax, CAM_FP.panMax);
        cam.tilt = clamp(cam.tilt - sp0, CAM_FP.tiltMin, CAM_FP.tiltMax);
      } else {
        cam.yaw += sy0;
        cam.pitch = clamp(cam.pitch + sp0, CAM_PITCH_MIN, CAM_PITCH_MAX);
      }
    }
    // cam2：切视角俯仰缓变（~0.3s 到位，不硬切）+ 第一人称混合系数 fpK 线性过渡（CAM_TRANS 内完成，位置/朝向/FOV 连续）
    if (cam.pitchGoal != null) {
      cam.pitch += (cam.pitchGoal - cam.pitch) * (1 - Math.exp(-dt * 12));
      if (Math.abs(cam.pitchGoal - cam.pitch) < 0.002) { cam.pitch = cam.pitchGoal; cam.pitchGoal = null; }
    }
    { const fpT = cam.mode === 'fp' ? 1 : 0; if (cam.fpK !== fpT) { cam.fpK = fpT > cam.fpK ? Math.min(1, cam.fpK + dt / CAM_TRANS) : Math.max(0, cam.fpK - dt / CAM_TRANS); if (Math.abs(cam.fpK - fpT) < 1e-3) cam.fpK = fpT; } }   // 收尾吸附：几步累加的小数残差（如 0.9999999）直接落到 0/1，FOV 才能精确到 72/78 与 44/58
    // 360° 环绕相机：平滑跟随玩家；鱼游动时（3 秒没手动转视角）镜头缓慢绕到鱼尾后方
    {
      const k = Math.min(1, dt * 4.5);
      const tx = player.x, ty = player.y, tz = player.z;   // 锚点=鱼心（取景抬升由 cam.fo* 负责；刷鱼/视口换算仍用锚点）
      cam.lx += (tx - cam.lx) * k; cam.ly += (ty - cam.ly) * k; cam.lz += (tz - cam.lz) * k;
      // cam1：跟随视角（follow）相机方位始终跟着鱼头走（含 ↺/↻ 原地转向、▲+↺ 游动转向）——目标 cam.yaw = player.yaw − π/2（鱼尾正后方，看向鱼头）；
      //   cam2：指数阻尼 6.0→3.6/s（≤5m）→ 3.2/s（≥10m 大个体），大角度转向不再猛甩；拖拽/双指手势进行中 + 松手后 CAM_FREE_HOLD(2s) 内保持自由视角不抢，之后自动渐回；
      //   锁定目标时不特殊处理：鱼头朝目标游，镜头在鱼尾后方自然看着目标。
      if (cam.mode === 'follow' && game.started && player.alive && !camDrag && touches.size < 2 && T - cam.manualT > CAM_FREE_HOLD) {
        const want = (player.yaw || 0) - Math.PI / 2;          // 镜头摆在鱼尾正后方，看向鱼头方向（与玩家 yaw 同向变化）
        let d = want - cam.yaw; while (d > Math.PI) d -= Math.PI * 2; while (d < -Math.PI) d += Math.PI * 2;
        const followK = 3.6 - 0.4 * Math.max(0, Math.min(1, ((player.len || 2.5) - 5.0) / 5.0));   // 3.6（≤5m）→ 3.2/s（≥10m）
        cam.yaw += d * (1 - Math.exp(-dt * followK));
      }
      // cam2：第一人称环视（pan/tilt）松手 hold(1.2s) 后缓回正中（轻微自动回中；不改变鱼朝向，也不影响转向）
      if (cam.mode === 'fp' && game.started && player.alive && !camDrag && touches.size < 2 && T - cam.manualT > CAM_FP.hold && (cam.pan !== 0 || cam.tilt !== 0)) {
        const kr = 1 - Math.exp(-dt * CAM_FP.recenter);
        cam.pan -= cam.pan * kr; cam.tilt -= cam.tilt * kr;
        if (Math.abs(cam.pan) < 1e-4) cam.pan = 0;
        if (Math.abs(cam.tilt) < 1e-4) cam.tilt = 0;
      }
      if (game.evoZoomT > 0) {
        // 进化短促拉近：1 秒内按 sin 脉冲只缩 cam.userDist（不改 FOV、不抖屏、不扭曲），结束原样回弹
        game.evoZoomT = Math.max(0, game.evoZoomT - dt);
        if (game.evoZoomBase == null) game.evoZoomBase = cam.userDist;
        const ek = clamp(1 - game.evoZoomT, 0, 1);
        cam.evoK = 1 - 0.22 * Math.sin(ek * Math.PI);
        cam.userDist = clamp(game.evoZoomBase * cam.evoK, 0.55, 1.9);
        if (game.evoZoomT <= 0) { cam.userDist = game.evoZoomBase; game.evoZoomBase = null; cam.evoK = 1; }
      }
      // 自适应取景：每帧按当前玩家鱼体高/体长、FOV、pitch 反解距离与注视点抬升（换形态/转视角/缩放立即跟上）
      const pf = player.f;
      let fitR = 0, fitM = 0;
      if (pf) {
        const fit = camFit(cam.pitch, camera.fov, fishBodyBox(pf), cam.mode === 'follow');
        fitR = Math.max(CAM_FIT.minDist, fit.r); fitM = fit.m * (fitR / fit.r);
        cam.baseDist = fitR;
      }
      cam.dist += ((cam.baseDist || cam.dist) * cam.userDist - cam.dist) * Math.min(1, dt * 8);
      let sx = 0, sy = 0;
      if (game.shake > 0) {
        game.shake = Math.max(0, game.shake - dt * 3.4);
        const s = 0;   // 不抖镜头
        sx = Math.sin(T * 64) * s; sy = Math.sin(T * 73) * s;
      }
      if (game.punch > 0) game.punch = Math.max(0, game.punch - dt * 3.4);
      // 追尾取景抬升（预置）：注视点抬到鱼上方 m，鱼在画面里落到下 1/3；orbit 不抬（鱼居中）
      const foP = Math.sin(cam.pitch), foC = Math.cos(cam.pitch);
      const fwx = Math.cos(player.yaw || 0), fwz = -Math.sin(player.yaw || 0);
      const liftOn = !!(pf && fitR > 0 && cam.mode === 'follow');
      const mPre = liftOn ? fitM * (cam.dist / fitR) : 0;
      cam.foX = fwx * mPre * foP; cam.foY = mPre * foC; cam.foZ = fwz * mPre * foP;
      cam.fitRNow = fitR; cam.fitMNow = fitM; cam.liftOnNow = liftOn;   // fixqa A-01：camFinalGuard 拉近后按同参数重算取景
      // c5 镜头避障（解析保守圆柱 + 可疑区域真实网格 raycast）：从注视点→相机视线求最早交点，拉近到交点前 0.4m（最小 1.5m）；
      //   障碍出现「快进」（立即不越过交点，绝不穿入），障碍消失「慢出」（dt×2 平滑拉远）→ 不每帧跳。
      let effDist = cam.dist * (1 + ((player && player.dashT > 0) ? 0.09 : 0) - ((player && player.chomp > 0) ? 0.035 * player.chomp : 0) + ((player && player.biteKick > 0) ? 0.02 * Math.sin(Math.min(1, player.biteKick) * Math.PI) : 0));   // r7：咬中 0.08s 微后拉 2%
      if (game.started) {
        if (cam._ocx === undefined || Math.hypot(cam.lx - cam._ocx, cam.lz - cam._ocz) > 15) { cam.occ = undefined; cam._ocx = cam.lx; cam._ocz = cam.lz; }
        const cpp = Math.cos(cam.pitch), spp = Math.sin(cam.pitch);
        const ux = Math.sin(cam.yaw) * cpp, uy = spp, uz = Math.cos(cam.yaw) * cpp;
        const ox = cam.lx + cam.foX, oy = cam.ly + cam.foY, oz = cam.lz + cam.foZ;
        const lim = camMaxDist(ox, oy, oz, ux, uy, uz, effDist);
        const camWant = Math.max(CAM_COL_MIN, Math.min(effDist, lim));
        if (cam.occ === undefined || cam.occ > effDist * 1.5) cam.occ = camWant;
        if (camWant < cam.occ) cam.occ = camWant;                                   // 快进：阻挡立即生效
        else cam.occ += (camWant - cam.occ) * Math.min(1, dt * 2.0);                // 慢出
        cam.occ = Math.min(cam.occ, camWant);
        cam.occLim = camWant; cam.occDist = cam.occ;
        effDist = cam.occ;
      } else { cam.occ = undefined; }
      const d0 = cam.dist; cam.dist = effDist;
      // 抬升随实际（缩放/避障/冲刺后）距离同比缩放：鱼始终停在屏幕下 1/3 同一位置，缩放只改变鱼的大小
      const mFin = liftOn ? fitM * (effDist / fitR) : 0;
      cam.foX = fwx * mFin * foP; cam.foY = mFin * foC; cam.foZ = fwz * mFin * foP;
      const thF = Math.tan(camera.fov * Math.PI / 360);
      view.halfH = thF * effDist; view.halfW = view.halfH * (window.innerWidth / Math.max(1, window.innerHeight));
      camPosUpdate();
      if (game.started) camResolvePosition(cam.lx + cam.foX, cam.ly + cam.foY, cam.lz + cam.foZ);   // 相机在圆柱 r+0.5 内推出 / 低于沙面+0.3 抬升
      if (game.started) camFinalGuard(cam.lx + cam.foX, cam.ly + cam.foY, cam.lz + cam.foZ);       // c6：玩家中心→相机整线防遮挡（圆柱+地形），被挡拉到第一交点前 0.35m
      if (game.started) { if (camBoundFit(cam.lx + cam.foX, cam.ly + cam.foY, cam.lz + cam.foZ, dt)) camFinalGuard(cam.lx + cam.foX, cam.ly + cam.foY, cam.lz + cam.foZ); }   // fixqa3 R2-04：边界处拉近+抬升；fixqa5 R4-03：平滑 τ=0.25s + 滞回 2.5L/3.2L + 逐帧限速 ≤min(6m,0.15·dist)
      cam.dist = d0;
      camera.position.x += sx; camera.position.y += sy;
      if (cam.fpK > 0) camFpBlend(cam.fpK);   // cam2：第一人称（fpK→1 相机在鱼头；过渡中与第三人称位置/注视点/FOV 连续混合）
      else { const fovB = camFovFor(window.innerWidth / Math.max(1, window.innerHeight), 0); if (Math.abs(camera.fov - fovB) > 0.002) { camera.fov = fovB; camera.updateProjectionMatrix(); } }   // 离开第一人称：FOV 精确回到第三人称基准（fpK 归 0 那帧不留尾巴）
    }
    updatePickups(dt);
    updateEvents(dt);
    updateDynEvents(dt);
    updateChomps(dt);
    updateGhosts(dt);
    updateEvoParts(dt);
    updateFx(dt);
    playerShadow.visible = !!(game.started && player.alive) && !camSelfHidden();   // cam2：第一人称隐藏自身/影子
    if (playerShadow.visible) {
      const ss = player.len * 1.15;
      playerShadow.position.set(player.x, env.seabedY(player.x, player.z) + 0.12, player.z);
      playerShadow.scale.set(ss, ss * 0.45, 1);
      playerShadow.material.opacity = 0.5 + 0.2 * player.hidden - (player.stealth ? 0.14 : 0);
    }
    shieldRing.visible = false;   // 去掉护盾光圈（HUD 里已有 🛡 计时）
    if (shieldRing.visible) {
      shieldRing.position.set(player.x, player.y, player.z);
      shieldRing.scale.setScalar(player.len * 0.62);
      shieldRing.rotation.set(Math.PI / 2 * 0.6, T * 1.2, T * 1.8);
      shieldRing.material.opacity = 0.42 + 0.28 * Math.sin(T * 6);
    }
    for (let i = 0; i < fishSys.list.length; i++) { const sf = fishSys.list[i]; sf._px0 = sf.x; sf._py0 = sf.y; sf._pz0 = sf.z; }   // NPC 子步重放起点
    fishSys.update(T, dt);
    resolveNpcSolids();
    // 被吞的鱼贴到嘴边并收缩：不再从玩家身体里穿过去
    for (let ci = 0; ci < fishSys.list.length; ci++) {
      const cf = fishSys.list[ci];
      if (cf.state !== 'caught') continue;
      if (cf._eatenBy) continue;   // 被 NPC 吞掉的鱼：走 fishSys 自己的 caught 动画，不贴到玩家嘴边
      const ck = Math.min(1, cf.caughtT / 0.34);
      const md = player.len * 0.46 * (1 - ck * 0.55);
      cf.root.position.set(player.x + Math.cos(player.yaw || 0) * md, player.y - player.len * 0.02, player.z - Math.sin(player.yaw || 0) * md);
      cf.root.scale.setScalar(Math.max(0.02, (cf.scale || 1) * (1 - ck * ck)));
    }
    updateRings(dt);
    env.update(T, dt);
    if (glowWorld) glowWorld.update(T, dt);
    if (window.__zones && window.__zones.update) window.__zones.update(T, dt, camera);
    if (reefWater) reefWater.update(T, camera);
    if (player.f && player.f.state === 'player') player.f.root.visible = !camSelfHidden() && !(player.invuln > 0 && player.hitFlash > 0 && Math.floor(T * 16) % 2 === 0);   // cam2：第一人称隐藏自身模型（不穿模）
    updateLabels();
    // 玩家头顶的小箭头
    if (game.started && player.alive && !camSelfHidden()) {
      _mv.set(player.x, player.y + player.len * 0.52, player.z).project(camera);
      meEl.classList.remove('off');
      meEl.style.left = (_mv.x * 0.5 + 0.5) * window.innerWidth + 'px';
      meEl.style.top = (-_mv.y * 0.5 + 0.5) * window.innerHeight + 'px';
    } else meEl.classList.add('off');
    lockInfoT -= dt;
    if (lockInfoT <= 0) { lockInfoT = 0.2; updateLockInfo(); }
    gpTick(dt);                                                // v8.2 B：每日任务/成就（每秒落盘、本局统计、槽位补位）
    hudT -= dt;
    if (hudDirty || hudT <= 0) { hudDirty = false; hudT = 0.1; updateHUD(); }
    mmT -= dt;
    if (mmT <= 0) { mmT = 0.12; drawMinimap(); }
    updateDepthEnv(player.y);   // 深度环境色：浅处偏青亮、深处偏深蓝暗
    renderer.setRenderTarget(post.rt);
    renderer.render(scene, camera);
    renderer.setRenderTarget(null);
    post.mat.uniforms.uTime.value = T;
    post.mat.uniforms.uWobble.value = 1;   // 不抖屏
    var pu = post.mat.uniforms;
    pu.uNear.value = camera.near; pu.uFar.value = camera.far;
    pu.uProjInv.value.copy(camera.projectionMatrixInverse); pu.uCamWorld.value.copy(camera.matrixWorld);
    _sunV.copy(camera.position).addScaledVector(_reefSun, 220); _sunV.project(camera);
    pu.uSunUv.value.set(_sunV.x * 0.5 + 0.5, _sunV.y * 0.5 + 0.5);
    pu.uSunVis.value = (_sunV.z < 1.0 && _sunV.z > -1.0) ? 1.0 : 0.0;
    renderer.render(post.scene2, post.cam2);
  }

  // ======================================================================
  // v8.2 排行榜 + 无密码昵称登记（fish/lb1）
  //  · 昵称：首次打开开始页弹轻量登记卡（1–16 字，可随机），确认后 localStorage 存 {id: 随机 uuid, name}；
  //    以后不再弹；游戏内右上角昵称胶囊（#hud-me）点开可改名。
  //  · 成绩：结算时自动 POST（失败静默），同时在本机 history 里留一份；API 不可达也能正常玩，面板回退本机榜并注明“离线”。
  //  · 人次（v8.2）：开局 startGame 时静默 POST /api/plays {id}（未登录不发；失败静默不阻断开局；同 id 同日后端幂等）；
  //    开始页底部与排行榜面板头部显示「🌊 已游玩 N 人次 · M 位探索者 · 今日 T」（千分位；离线隐藏，不报错）。
  //  · API：GET/POST https://…/fish-evolve/api/leaderboard 与 …/api/plays（?lb=<url> 或 window.__LB_API 覆盖，测试用；
  //    plays 默认由 leaderboard 地址推导同前缀 /plays，可用 ?plays=<url> 或 window.__PLAYS_API 单独覆盖）。
  //  · 不碰玩法/数值/碰撞；只读 player.score / stage / len / bestCombo。
  // ======================================================================
  const LB_API_DEFAULT = 'https://mac-mini.tail6d387b.ts.net/fish-evolve/api/leaderboard';
  const LB_PLAYS_DEFAULT = 'https://mac-mini.tail6d387b.ts.net/fish-evolve/api/plays';
  const LB_NAME_MAX = 16;
  const LB_KEYS = { player: 'fish_evo.player.v1', hist: 'fish_evo.history.v1', cache: 'fish_evo.lb.cache.v1' };
  const LB_RAND_A = ['深海', '珊瑚', '海藻', '月光', '潮汐', '珍珠', '微光', '海风', '星砂', '沉船', '浪花', '蓝调'];
  const LB_RAND_B = ['旅人', '游侠', '信使', '观测员', '潜行者', '拾贝人', '守望者', '漫游者'];
  const LB = {
    id: '', name: '', api: '', tab: 'score', status: 'idle',     // status: idle | online | offline
    entries: [], byLen: [], total: 0, myRank: 0, myScore: 0, opened: false,
    nameMode: 'first', hist: [], lastSubmit: null, seq: 0, bound: false, fetchedAt: 0, renameFrom: '',
    plays: null, playsApi: '', playsAt: 0,                           // plays: null=未加载/离线（不显示）
  };

  function lbApiBase() {
    const m = location.search.match(/[?&]lb=([^&]*)/);
    if (m && m[1]) { try { return decodeURIComponent(m[1]); } catch (e) { return m[1]; } }
    if (window.__LB_API) return String(window.__LB_API);
    if (/^(localhost|127\.0\.0\.1|\[::1\])$/.test(location.hostname)) return location.origin + '/fish-evolve/api/leaderboard';
    return LB_API_DEFAULT;
  }
  function lbUrl(extra) {
    if (!extra) return LB.api;
    return LB.api + (LB.api.indexOf('?') >= 0 ? '&' : '?') + extra;
  }
  function lbPlaysBase() {
    const m = location.search.match(/[?&]plays=([^&]*)/);
    if (m && m[1]) { try { return decodeURIComponent(m[1]); } catch (e) { return m[1]; } }
    if (window.__PLAYS_API) return String(window.__PLAYS_API);
    const lb = LB.api || lbApiBase();
    if (lb.slice(-12) === '/leaderboard') return lb.slice(0, -12) + '/plays';
    if (/^(localhost|127\.0\.0\.1|\[::1\])$/.test(location.hostname)) return location.origin + '/fish-evolve/api/plays';
    return LB_PLAYS_DEFAULT;
  }
  function lbUuid() {
    try { if (window.crypto && crypto.randomUUID) return crypto.randomUUID(); } catch (e) { /* ignore */ }
    let s = 'id-'; const a = 'abcdef0123456789';
    for (let i = 0; i < 24; i++) s += a[Math.floor(Math.random() * 16)];
    return s;
  }
  function lbCleanName(raw) {
    const s = String(raw == null ? '' : raw).replace(/<[^>]*>/g, '').replace(/[<>]/g, '')
      .replace(/[\u0000-\u001f\u007f-\u009f\u200b-\u200f\u202a-\u202e\u2060-\u206f\ufeff]/g, '')
      .replace(/\s+/g, ' ').trim();
    return Array.from(s).slice(0, LB_NAME_MAX).join('');
  }
  function lbNameKey(raw) {
    return String(raw == null ? '' : raw).replace(/\s+/g, ' ').trim().toLowerCase();
  }
  function lbRowBetter(a, b) {
    // 同一昵称（归一化后）保留哪条：分高 > 体长大 > 更早 ts > id 小（与后端 lb_dedupe 同口径）
    return (Number(a.score) || 0) - (Number(b.score) || 0) || (Number(a.len) || 0) - (Number(b.len) || 0)
      || -(Number(a.ts) || 0) + (Number(b.ts) || 0) || String(b.id || '').localeCompare(String(a.id || ''));
  }
  function lbDedupeByName(list) {
    // 防御性归并：即使后端返回旧数据（同名多条 / 大小写或空白差异），榜上也只留最高分的一条
    const best = new Map(), order = [];
    for (const e of list || []) {
      if (!e) continue;
      const k = lbNameKey(e.name) || ('#id:' + String(e.id || ''));
      const old = best.get(k);
      if (!old) { best.set(k, e); order.push(k); }
      else if (lbRowBetter(e, old) > 0) best.set(k, e);
    }
    return order.map((k) => best.get(k));
  }
  function lbRandomName() {
    const a = LB_RAND_A[Math.floor(Math.random() * LB_RAND_A.length)];
    const b = LB_RAND_B[Math.floor(Math.random() * LB_RAND_B.length)];
    return a + b + '#' + String(1000 + Math.floor(Math.random() * 9000));
  }
  function lbLsGet(key) {
    try { const v = localStorage.getItem(key); return v ? JSON.parse(v) : null; } catch (e) { return null; }
  }
  function lbLsSet(key, val) {
    try { localStorage.setItem(key, JSON.stringify(val)); return true; } catch (e) { return false; }
  }
  function lbLoadPlayer() {
    const p = lbLsGet(LB_KEYS.player);
    if (p && typeof p.id === 'string' && /^[A-Za-z0-9_-]{6,64}$/.test(p.id)) {
      LB.id = p.id; LB.name = lbCleanName(p.name) || '深海旅人';
      return true;
    }
    return false;
  }
  function lbSavePlayer() { lbLsSet(LB_KEYS.player, { id: LB.id, name: LB.name }); }
  function lbLoadHist() {
    const h = lbLsGet(LB_KEYS.hist);
    LB.hist = Array.isArray(h) ? h.filter((x) => x && Number.isFinite(Number(x.score))).slice(0, 20) : [];
  }
  function lbSaveHist() { lbLsSet(LB_KEYS.hist, LB.hist.slice(0, 20)); }
  function lbLoadCache() {
    const c = lbLsGet(LB_KEYS.cache);
    return (c && Array.isArray(c.entries)) ? c : null;
  }
  function lbRecord() {
    const st = STAGES[player.stage];
    const ph = evoPhase(Math.min(player.stage, STAGE_SEQ.length - 1));
    return { score: Math.max(0, Math.round(player.score || 0)), stage: player.stage,
             stageName: '阶段' + ph.id + ' · ' + ph.short, fish: st.name,
             len: Math.round((player.len || 0) * 100) / 100, bestCombo: player.bestCombo || 0 };
  }
  function lbOwnBest() {
    let best = null;
    for (const h of LB.hist) if (!best || (h.score || 0) > (best.score || 0)) best = h;
    return best;
  }
  function lbLocalEntries() {
    if (!LB.id || !LB.hist.length) return [];
    let best = null, maxLen = 0, lenRec = null;
    for (const h of LB.hist) {
      if (!best || (h.score || 0) > (best.score || 0)) best = h;
      if ((h.len || 0) > maxLen) { maxLen = h.len || 0; lenRec = h; }
    }
    if (!best) return [];
    return [Object.assign({}, best, {
      id: LB.id, name: LB.name || '深海旅人', score: Math.max(0, Math.round(best.score || 0)),
      len: maxLen || best.len || 0, ts: best.ts || Date.now(),
      fish: (lenRec && (lenRec.len || 0) > (best.len || 0)) ? lenRec.fish : best.fish,
    })];
  }
  function lbFetchJson(method, url, body) {
    return new Promise((resolve) => {
      let ac = null, tm = 0, done = false;
      const fin = (v) => { if (!done) { done = true; if (tm) clearTimeout(tm); resolve(v); } };
      try {
        ac = new AbortController();
        tm = setTimeout(() => { try { ac.abort(); } catch (e) { /* ignore */ } fin(null); }, 6000);
        const opt = { method: method, mode: 'cors', cache: 'no-store', signal: ac.signal };
        if (body !== undefined) { opt.headers = { 'Content-Type': 'application/json' }; opt.body = JSON.stringify(body); }
        fetch(url, opt).then((r) => r.json()).then((j) => fin(j && typeof j === 'object' ? j : null)).catch(() => fin(null));
      } catch (e) { fin(null); }
    });
  }
  function lbSubmit(rec, quiet) {
    if (!LB.id) return Promise.resolve(null);
    const body = { id: LB.id, name: rec.name || LB.name || '深海旅人', score: rec.score, stage: rec.stage, stageName: rec.stageName,
                   fish: rec.fish, len: rec.len, bestCombo: rec.bestCombo || 0 };
    return lbFetchJson('POST', LB.api, body).then((r) => {
      if (!r || r.ok !== true) { if (!quiet) LB.lastSubmit = null; return null; }
      if (quiet) return r;                                // 改名预检：只看服务端答复，不改榜位/HUD 状态
      LB.lastSubmit = r; LB.status = 'online';
      // fixqa D-01：改名在服务端被拒（name_taken / same_name_occupied）→ 回滚本地昵称（HUD/存档），不冒用别人的名字
      if ((r.reason === 'name_taken' || r.reason === 'same_name_occupied') && LB.name === body.name && LB.renameFrom) {
        const back = (r.reason === 'name_taken' && r.entry && r.entry.id === LB.id && r.entry.name) ? r.entry.name : LB.renameFrom;
        LB.name = back; LB.renameFrom = ''; lbSavePlayer(); lbSyncHud();
        toast('⚠️ 昵称「' + body.name + '」已被占用，已恢复原名「' + back + '」');
      }
      if (r.entry && r.entry.id === LB.id) {              // 榜上保留的是自己这条：同步榜位/最高分
        LB.myRank = Number(r.rank) || LB.myRank;
        LB.myScore = Number(r.entry.score) || rec.score;
      } else {                                            // 同名已被更高分占用：本次未上榜，不冒用别人的名次
        LB.myRank = 0; LB.myScore = rec.score;
      }
      LB.total = Number(r.total) || LB.total;
      lbSyncHud();
      return r;
    });
  }
  function lbFetch() {
    return lbFetchJson('GET', lbUrl(LB.id ? 'id=' + encodeURIComponent(LB.id) : '')).then((j) => {
      if (!j || j.ok !== true || !Array.isArray(j.entries)) { LB.status = 'offline'; return false; }
      LB.status = 'online';
      const rawEnts = j.entries, dedEnts = lbDedupeByName(rawEnts);
      const dupN = Math.max(0, rawEnts.length - dedEnts.length);
      LB.entries = dedEnts;
      LB.total = Math.max(dedEnts.length, (Number(j.total) || rawEnts.length) - dupN);
      LB.byLen = lbDedupeByName((Array.isArray(j.byLen) && j.byLen.length) ? j.byLen
        : rawEnts.slice().sort((a, b) => (Number(b.len) || 0) - (Number(a.len) || 0)));
      if (j.you && j.you.rank) { LB.myRank = Number(j.you.rank) || 0; if (j.you.entry) LB.myScore = Number(j.you.entry.score) || 0; }
      LB.fetchedAt = Date.now();
      lbLsSet(LB_KEYS.cache, { ts: LB.fetchedAt, entries: LB.entries.slice(0, 50), byLen: LB.byLen.slice(0, 50), total: LB.total });
      return true;
    });
  }
  function lbRefresh(showBusy) {
    const seq = ++LB.seq;
    const rb = $('lb-refresh');
    if (showBusy && rb) rb.classList.add('busy');
    return Promise.all([lbFetch(), lbFetchPlays()]).then((res) => {   // 刷新按钮同时刷新排行榜与人次
      const ok = res[0];
      if (seq !== LB.seq) return ok;
      if (rb) rb.classList.remove('busy');
      lbSyncHud();
      if (LB.opened) lbRender();
      return ok;
    });
  }
  // ---- v8.2 游玩人次：GET 拉统计 → 开始页底部 + 排行榜头部；POST 开局上报（同 id 同日由后端幂等） ----
  function lbPlaysText(s) {
    const f = (n) => Math.max(0, Math.round(Number(n) || 0)).toLocaleString('en-US');
    return '🌊 已游玩 ' + f(s.plays) + ' 人次 · ' + f(s.players) + ' 位探索者 · 今日 ' + f(s.today);
  }
  function lbRenderPlays() {
    const s = LB.plays;
    for (let i = 0; i < 2; i++) {
      const el = $(i ? 'lb-plays' : 'cover-plays'); if (!el) continue;
      if (!s) { el.classList.add('hidden'); el.textContent = ''; continue; }
      el.textContent = lbPlaysText(s);
      el.classList.remove('hidden');
    }
  }
  function lbSetPlays(j) {
    if (!j || j.ok !== true || !Number.isFinite(Number(j.plays))) return false;
    LB.plays = { plays: Number(j.plays) || 0, today: Number(j.today) || 0,
                 players: Number(j.players) || 0, days: Number(j.days) || 0 };
    LB.playsAt = Date.now();
    lbRenderPlays();
    return true;
  }
  function lbFetchPlays() {
    return lbFetchJson('GET', LB.playsApi || LB_PLAYS_DEFAULT).then((j) => {
      if (!lbSetPlays(j)) { LB.plays = null; lbRenderPlays(); return false; }   // 离线：隐藏整行，不报错
      return true;
    });
  }
  function lbPlayPing() {
    if (!LB.id) return Promise.resolve(null);                        // 未登录：不上报
    return lbFetchJson('POST', LB.playsApi || LB_PLAYS_DEFAULT, { id: LB.id }).then((r) => {
      if (r && r.ok === true) { lbSetPlays(r); return r; }
      return null;                                                   // 失败静默：不阻断开局
    });
  }
  function lbSyncHud() {
    const me = $('hud-me'); if (!me) return;
    if (!LB.id || !LB.name) { me.classList.remove('show'); return; }
    const av = $('hud-av'), nk = $('hud-nick'), rk = $('hud-rank');
    if (av) av.textContent = Array.from(LB.name)[0] || '鱼';
    if (nk) nk.textContent = LB.name;
    if (rk) rk.textContent = LB.myRank ? '#' + LB.myRank : (LB.status === 'offline' ? '离线' : '未上榜');
    me.classList.add('show');
    me.classList.toggle('off', LB.status === 'offline');
  }
  function lbSetRankText(txt, offline) {
    const el = $('o-rank'); if (!el) return;
    el.textContent = txt || '';
    el.classList.toggle('offline', !!offline);
  }
  function lbOnGameOver() {
    const bestNow = game.modeId === 'classic' ? game.best : (MODE.best[game.modeId] || 0);
    const bestTxt = Math.round(bestNow).toLocaleString('en-US');   // fixqa D-02：历史最高按本局模式取（生存/限时不再拿经典 game.best）
    if (!LB.id) { lbSetRankText('👤 未登记昵称 · 成绩只保存在本机（点右上角可登记）', true); return; }
    const rec = lbRecord();
    LB.hist.unshift(Object.assign({ ts: Date.now() }, rec));
    LB.hist = LB.hist.slice(0, 20);
    lbSaveHist();
    lbSetRankText('🏆 正在登记成绩…');
    lbSubmit(rec).then((r) => {
      if (r && r.reason === 'same_name_occupied') lbSetRankText('🏆 昵称「' + (LB.name || '') + '」已有更高分记录 · 本次未记入 · 共 ' + (r.total || 0) + ' 人');
      else if (r) lbSetRankText('🏆 榜位 #' + (r.rank || '—') + ' · 共 ' + (r.total || 0) + ' 人 · 历史最高 ' + bestTxt);
      else lbSetRankText('📴 离线 · 成绩已保存到本机 · 历史最高 ' + bestTxt, true);
    });
  }
  function lbNameCount() {
    const inp = $('name-input'), c = $('name-count'), err = $('name-err');
    if (!inp) return;
    const n = Array.from(lbCleanName(inp.value)).length;
    if (c) c.textContent = n + ' / ' + LB_NAME_MAX;
    if (err && n > 0) err.textContent = '';
  }
  function lbNameOpen(mode) {
    const card = $('name-card'); if (!card) return;
    LB.nameMode = mode === 'rename' ? 'rename' : 'first';
    const ren = LB.nameMode === 'rename';
    const k = $('name-kicker'), t = $('name-title'), ok = $('btn-name-ok'), sk = $('btn-name-skip'), inp = $('name-input'), err = $('name-err');
    if (k) k.textContent = ren ? 'DEEP SEA · 修改昵称' : 'DEEP SEA · 登记昵称';
    if (t) t.textContent = ren ? '改个名字' : '深海登记';
    if (ok) ok.textContent = ren ? '保存昵称' : '进入深海';
    if (sk) sk.classList.toggle('hidden', ren);
    if (err) err.textContent = '';
    if (inp) { inp.value = ren ? LB.name : ''; lbNameCount(); }
    card.classList.remove('hidden');
    setTimeout(() => { try { if (inp) { inp.focus(); inp.select(); } } catch (e) { /* ignore */ } }, 80);
  }
  function lbNameClose() { const c = $('name-card'); if (c) c.classList.add('hidden'); }
  function lbNameSkip() { lbNameClose(); toast('可以随时点右上角昵称登记，成绩会记入排行榜'); }
  function lbNameConfirm() {
    const inp = $('name-input'), err = $('name-err');
    const name = lbCleanName(inp ? inp.value : '');
    if (!name) {
      if (err) err.textContent = '昵称不能为空（1–16 个字符，不支持 < >）';
      if (inp) { try { inp.focus(); } catch (e) { /* ignore */ } }
      return false;
    }
    const oldName = LB.name || '';
    const ren = LB.nameMode === 'rename';
    if (!LB.id) LB.id = lbUuid();
    if (!ren || !oldName || name === oldName) {        // 首次登记 / 同名仅改写法
      LB.name = name; if (!ren) LB.renameFrom = '';
      lbSavePlayer(); lbNameClose(); lbSyncHud();
      if (ren) toast('✏️ 昵称已改为 ' + name);
      else toast('👋 欢迎，' + name + ' · 无需密码，成绩会自动登记');
      lbRefresh(false);
      return true;
    }
    // fixqa D-01/D-03：改名
    const commitRename = (nm, pending) => {
      LB.name = nm; LB.renameFrom = pending ? oldName : '';
      lbSavePlayer(); lbNameClose(); lbSyncHud();
      toast('✏️ 昵称已改为 ' + nm);
      lbRefresh(false);
    };
    {
      // ① 本地已加载榜单预检：同名属于别人 → 直接拒绝（不改本地名/HUD/存档）
      const norm = (s) => String(s || '').replace(/\s+/g, ' ').trim().toLowerCase();
      const k0 = norm(name), all = (LB.entries || []).concat(LB.byLen || []);
      for (let i = 0; i < all.length; i++) {
        const e = all[i];
        if (e && e.id !== LB.id && norm(e.name) === k0) {
          if (err) err.textContent = '昵称「' + name + '」已被占用，换一个试试';
          toast('⚠️ 昵称已被占用，未改名');
          return false;
        }
      }
      // ② 有本机成绩且在线：先让服务端确认（quiet：不动榜位/HUD）；name_taken / same_name_occupied → 保留旧名并在卡上提示
      const b0 = lbOwnBest();
      if (b0 && (b0.score || 0) > 0 && LB.status === 'online') {
        lbSubmit(Object.assign({}, b0, { name: name }), true).then((r) => {
          if (r && (r.reason === 'name_taken' || r.reason === 'same_name_occupied')) {
            if (err) err.textContent = '昵称「' + name + '」已被占用，换一个试试';
            toast('⚠️ 昵称已被占用，未改名');
            return;
          }
          commitRename(name, r === null);              // 网络失败：先本地生效，记下旧名待后续提交被拒时回滚
        });
        return true;
      }
      // ③ 无成绩 / 离线：只改本地，不提交 0 分记录（D-03）；记下旧名 → 以后真正提交被拒时 lbSubmit 自动回滚（D-01）
      commitRename(name, true);
      return true;
    }
  }
  function lbApplyTab() {
    const a = $('lb-tab-score'), b = $('lb-tab-len');
    if (a) { a.classList.toggle('on', LB.tab === 'score'); a.setAttribute('aria-selected', LB.tab === 'score' ? 'true' : 'false'); }
    if (b) { b.classList.toggle('on', LB.tab === 'len'); b.setAttribute('aria-selected', LB.tab === 'len' ? 'true' : 'false'); }
  }
  function lbRender() {
    const body = $('lb-body'); if (!body) return;
    lbRenderPlays();
    const offline = LB.status !== 'online';
    const tabLen = LB.tab === 'len';
    const key = tabLen ? 'len' : 'score';
    const cache = offline ? lbLoadCache() : null;
    let list;
    if (!offline) {
      list = (tabLen ? LB.byLen : LB.entries) || [];
    } else {
      const src = cache ? ((tabLen && cache.byLen && cache.byLen.length ? cache.byLen : cache.entries) || []) : [];
      const map = new Map();
      for (const e of src) if (e && e.id) map.set(e.id, e);
      for (const e of lbLocalEntries()) {
        const old = map.get(e.id);
        map.set(e.id, old ? Object.assign({}, e, {
          score: Math.max(Number(old.score) || 0, Number(e.score) || 0), len: Math.max(Number(old.len) || 0, Number(e.len) || 0),
          bestCombo: Math.max(Number(old.bestCombo) || 0, Number(e.bestCombo) || 0), ts: e.ts || old.ts,
        }) : e);
      }
      list = Array.from(map.values());
    }
    list = lbDedupeByName(list).slice().sort((a, b) => (Number(b[key]) || 0) - (Number(a[key]) || 0) || (Number(b.score) || 0) - (Number(a.score) || 0)
      || String(a.id).localeCompare(String(b.id))).slice(0, 50);
    body.textContent = '';
    const frag = document.createDocumentFragment();
    const medals = ['🥇', '🥈', '🥉'];
    let meShown = false;
    for (let i = 0; i < list.length; i++) {
      const e = list[i];
      const tr = document.createElement('tr');
      if (LB.id && e.id === LB.id && !meShown) { tr.className = 'me'; meShown = true; }   // 同名只留一条：只高亮一条
      const add = (cls, txt) => { const td = document.createElement('td'); td.className = cls; td.textContent = txt; tr.appendChild(td); };
      add('rk', i < 3 ? medals[i] : String(i + 1));
      add('name', String(e.name || '深海旅人'));
      add('sc', (Math.round(Number(e.score) || 0)).toLocaleString('en-US'));
      add('st', String(e.stageName || ('阶段' + ((Number(e.stage) || 0) + 1))));
      add('fish', String(e.fish || '—'));
      add('len', (Number(e.len) || 0).toFixed(1) + ' m');
      add('cb', '×' + (Number(e.bestCombo) || 0));
      frag.appendChild(tr);
    }
    body.appendChild(frag);
    const empty = $('lb-empty'), scroll = $('lb-scroll');
    if (empty) empty.classList.toggle('hidden', list.length > 0);
    if (scroll) scroll.classList.toggle('hidden', list.length === 0);
    const stEl = $('lb-status'), meEl = $('lb-me');
    if (stEl) {
      stEl.textContent = offline ? ('📴 离线 · 仅显示本机记录' + (cache ? ' / 上次缓存' : '')) : ('✅ 已连接 · 共 ' + LB.total + ' 人上榜');
      stEl.classList.toggle('offline', offline);
    }
    if (meEl) {
      if (!LB.id) meEl.textContent = '未登记昵称 · 仅本机';
      else {
        const own = offline ? lbOwnBest() : null;
        const best = LB.myScore || (own ? Number(own.score) || 0 : 0);
        const myIdx = offline ? -1 : list.findIndex((x) => x && x.id === LB.id);   // 榜位按归并后的名次
        const myRank = myIdx >= 0 ? myIdx + 1 : LB.myRank;
        meEl.textContent = '我：' + (LB.name || '深海旅人') + (best ? (' · 最好 ' + Math.round(best).toLocaleString('en-US') + ' 分') : '')
          + (offline ? ' · 离线仅本机' : (myRank ? (' · 第 ' + myRank + ' 名') : ' · 未上榜'));
      }
    }
  }
  function lbOpen(tab) {
    const el = $('lb'); if (!el) return;
    if (tab === 'score' || tab === 'len') LB.tab = tab;
    LB.opened = true;
    el.classList.remove('hidden');
    lbApplyTab();
    lbRender();
    lbRefresh(true);
  }
  function lbClose() {
    LB.opened = false;
    const el = $('lb'); if (el) el.classList.add('hidden');
  }
  function lbKeyGuard(e) {
    const nc = $('name-card');
    if (nc && !nc.classList.contains('hidden')) return true;        // 昵称输入中：W/A/S/D/H 不触发游戏操作
    const t = e && e.target;
    return !!(t && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA'));
  }
  function lbBind() {
    if (LB.bound) return;
    LB.bound = true;
    const on = (id, fn) => { const el = $(id); if (el) el.onclick = (e) => { if (e && e.stopPropagation) e.stopPropagation(); fn(e); }; };
    on('hud-me', () => lbNameOpen('rename'));
    on('btn-lb-start', () => lbOpen());
    on('btn-lb-over', () => lbOpen());
    on('lb-close', () => lbClose());
    on('lb-refresh', () => lbRefresh(true));
    on('lb-tab-score', () => { LB.tab = 'score'; lbApplyTab(); lbRender(); });
    on('lb-tab-len', () => { LB.tab = 'len'; lbApplyTab(); lbRender(); });
    on('btn-name-ok', () => lbNameConfirm());
    on('btn-name-skip', () => lbNameSkip());
    on('btn-name-rand', () => {
      const inp = $('name-input');
      if (inp) { inp.value = lbRandomName(); lbNameCount(); const err = $('name-err'); if (err) err.textContent = ''; }
    });
    const inp = $('name-input');
    if (inp) {
      inp.addEventListener('input', lbNameCount);
      inp.addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); lbNameConfirm(); } });
    }
    const lbEl = $('lb');
    if (lbEl) lbEl.addEventListener('pointerdown', (e) => { if (e.target === lbEl) lbClose(); });
    const ncEl = $('name-card');
    if (ncEl) ncEl.addEventListener('pointerdown', (e) => { if (e.target === ncEl && LB.nameMode === 'rename') lbNameClose(); });
    window.addEventListener('keydown', (e) => {
      if (e.key !== 'Escape' && e.key !== 'Esc') return;
      const lb = $('lb');
      if (lb && !lb.classList.contains('hidden')) { lbClose(); return; }
      const nc = $('name-card');
      if (nc && !nc.classList.contains('hidden')) { if (LB.nameMode === 'rename') lbNameClose(); else lbNameSkip(); }
    });
  }
  function lbInit() {
    LB.api = lbApiBase();
    LB.playsApi = lbPlaysBase();
    lbLoadHist();
    const has = lbLoadPlayer();
    lbBind();
    lbSyncHud();
    if (has) lbRefresh(false);
    else {
      lbFetchPlays();                                            // 开始页加载即拉人次（失败静默隐藏）
      setTimeout(() => {                                         // 首次打开：开始页上弹轻量登记卡（若已开局则不弹）
        const st = $('start');
        if (!LB.id && st && !st.classList.contains('hidden')) lbNameOpen('first');
      }, 420);
    }
  }

  // ======================================================================
  // v8.2 B（fish/gp2）：每日任务 + 长期成就 —— 只加目标/奖励/记录，不改已有数值/碰撞/模型
  //  · 每日任务：按本地日期 seed 从 12 个池子抽 3 个（同日同序、完成一个自动补下一个、跨日重置）；
  //    完成即给分数（+300~800）与进化经验 +1；localStorage['fish_evo.daily.v1']。
  //  · 成就：16 个长期目标（累计吞食 / 形态 / 单局得分 / 尝试鱼种 / 无伤进化 / 甩掉掠食者 / 顶级掠食者 / 踏遍五海 / 冲刺），
  //    达成弹横幅 + 音效，累计存 localStorage['fish_evo.ach.v1']；面板入口只在开始页与结算面板（游戏内不放按钮）。
  //  · 文案不剧透：只写机制与玩家在场景里已见过的物种；不出现下一形态名 / 路线 / 解锁能力预告。
  // ======================================================================
  const GP_DAILY_KEY = 'fish_evo.daily.v1', GP_ACH_KEY = 'fish_evo.ach.v1', GP_UI_KEY = 'fish_evo.daily.ui.v1';
  const GP_TASKS = [
    { id: 'eat15',   k: 'eat',    text: '吞食 15 条鱼',             target: 15,  reward: 300, mode: 'add' },
    { id: 'kinds3',  k: 'kinds',  text: '吞食 3 种不同的鱼',         target: 3,   reward: 400, mode: 'max' },
    { id: 'combo5',  k: 'combo',  text: '连击达到 ×5',               target: 5,   reward: 350, mode: 'max' },
    { id: 'combo8',  k: 'combo',  text: '连击达到 ×8',               target: 8,   reward: 500, mode: 'max' },
    { id: 'dash300', k: 'dash',   text: '累计冲刺 300m',             target: 300, reward: 450, mode: 'add' },
    { id: 'dash600', k: 'dash',   text: '累计冲刺 600m',             target: 600, reward: 600, mode: 'add' },
    { id: 'sneak2',  k: 'sneak',  text: '隐蔽时甩掉 2 次掠食者',     target: 2,   reward: 700, mode: 'add' },
    { id: 'dodge2',  k: 'dodge',  text: '甩掉 2 次掠食者追击',       target: 2,   reward: 450, mode: 'add' },
    { id: 'zones3',  k: 'zones',  text: '进入 3 个不同海域',         target: 3,   reward: 400, mode: 'max' },
    { id: 'big1',    k: 'big',    text: '吞下一条不小于自己的鱼',   target: 1,   reward: 800, mode: 'add' },
    { id: 'alive90', k: 'alive',  text: '累计存活 90 秒',            target: 90,  reward: 500, mode: 'add' },
    { id: 'evolve2', k: 'evolve', text: '完成 2 次进化',             target: 2,   reward: 500, mode: 'add' },
  ];
  const GP_TASK_BY_ID = {}; for (let i = 0; i < GP_TASKS.length; i++) GP_TASK_BY_ID[GP_TASKS[i].id] = GP_TASKS[i];
  const GP_ACH = [
    { id: 'eat10',     ic: '🍤', name: '大快朵颐',     desc: '累计吞食 10 条鱼',           stat: 'eaten',       goal: 10 },
    { id: 'eat100',    ic: '🐟', name: '深海饕客',     desc: '累计吞食 100 条鱼',          stat: 'eaten',       goal: 100 },
    { id: 'stage5',    ic: '🌱', name: '站稳脚跟',     desc: '进化到第 5 形态',            stat: 'stageN',      goal: 5 },
    { id: 'stage10',   ic: '🌊', name: '海域新贵',     desc: '进化到第 10 形态',           stat: 'stageN',      goal: 10 },
    { id: 'stage15',   ic: '🐋', name: '深海巨物',     desc: '进化到第 15 形态',           stat: 'stageN',      goal: 15 },
    { id: 'stage20',   ic: '👑', name: '食物链顶端',   desc: '进化到第 20 形态',           stat: 'stageN',      goal: 20 },
    { id: 'score1000', ic: '💯', name: '千分猎手',     desc: '单局得分达到 1,000',         stat: 'scoreBest',   goal: 1000 },
    { id: 'score5000', ic: '🏅', name: '五千分俱乐部', desc: '单局得分达到 5,000',         stat: 'scoreBest',   goal: 5000 },
    { id: 'sp10',      ic: '📖', name: '见多识广',     desc: '吞食过 10 种不同的鱼',       stat: 'speciesN',    goal: 10 },
    { id: 'sp20',      ic: '📚', name: '博物学家',     desc: '吞食过 20 种不同的鱼',       stat: 'speciesN',    goal: 20 },
    { id: 'sp34',      ic: '🧭', name: '全物种图鉴',   desc: '吞食过全部 34 种鱼',         stat: 'speciesN',    goal: 34 },
    { id: 'clean3',    ic: '✨', name: '无伤三连',     desc: '连续 3 次进化都没有被咬到',  stat: 'cleanBest',   goal: 3 },
    { id: 'dodge10',   ic: '💨', name: '金蝉脱壳',     desc: '累计甩掉 10 次掠食者追击',   stat: 'dodges',      goal: 10 },
    { id: 'dash100',   ic: '⚡', name: '冲刺健将',     desc: '累计冲刺 100 次',            stat: 'dashes',      goal: 100 },
    { id: 'apex',      ic: '🦈', name: '深海霸主',     desc: '吞下大白鲨、鲸鲨或虎鲸',      stat: 'flag:apex',   goal: 1 },
    { id: 'zones5',    ic: '🗺️', name: '踏遍五海',     desc: '一局内到过全部 5 个海域',    stat: 'flag:zones5', goal: 1 },
  ];
  const GP_ACH_BY_ID = {}; for (let i = 0; i < GP_ACH.length; i++) GP_ACH_BY_ID[GP_ACH[i].id] = GP_ACH[i];
  const GP_APEX = { shark: 1, whaleshark: 1, orca: 1 };
  const DAILY = { loaded: false, date: '', list: [], slots: [], serial: 0, kinds: [], zones: [], doneCount: 0, pendXp: 0,
    dirty: false, lastSave: 0, lastRender: 0, accAlive: 0, accDash: 0, folded: false };
  const ACH = { loaded: false, unlocked: {}, stats: null, queue: [], showing: false, dirty: false, lastSave: 0, bannerT1: 0, bannerT2: 0 };
  let gpRun = { zones: {} }, gpDashAcc = 0, gpLastCheck = -1;

  function gpLsGet(key) { try { const v = localStorage.getItem(key); return v ? JSON.parse(v) : null; } catch (e) { return null; } }
  function gpLsSet(key, val) { try { localStorage.setItem(key, JSON.stringify(val)); return true; } catch (e) { return false; } }
  function gpPad2(n) { return (n < 10 ? '0' : '') + n; }
  function gpDateStr(d) { return d.getFullYear() + '-' + gpPad2(d.getMonth() + 1) + '-' + gpPad2(d.getDate()); }
  function gpHash(s) { let h = 2166136261 >>> 0; for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); } return h >>> 0; }
  function gpRng(seed) {
    let a = seed >>> 0;
    return function () {
      a = (a + 0x6D2B79F5) >>> 0; let t = a;
      t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }
  function gpDailyPlan(dateStr) {          // 同一日期永远同一顺序（FNV 哈希日期 → mulberry32 → Fisher-Yates）
    const ids = GP_TASKS.map((t) => t.id), rnd = gpRng(gpHash('fish-evo-daily:' + dateStr));
    for (let i = ids.length - 1; i > 0; i--) { const j = Math.floor(rnd() * (i + 1)); const tmp = ids[i]; ids[i] = ids[j]; ids[j] = tmp; }
    return ids;
  }
  // ---------- 每日任务 ----------
  function gpDailySave(force) {
    const now = Date.now();
    if (!force && now - DAILY.lastSave < 900) { DAILY.dirty = true; return; }
    DAILY.lastSave = now; DAILY.dirty = false;
    const slots = [];
    for (let i = 0; i < DAILY.slots.length; i++) { const s = DAILY.slots[i]; slots.push({ id: s.id, prog: Math.round(s.prog * 10) / 10, done: !!s.done, doneAt: s.doneAt || 0 }); }
    gpLsSet(GP_DAILY_KEY, { v: 1, date: DAILY.date, list: DAILY.list, serial: DAILY.serial, doneCount: DAILY.doneCount,
      kinds: DAILY.kinds, zones: DAILY.zones, slots: slots });
  }
  function gpDailyReset(dateStr) {
    const list = gpDailyPlan(dateStr);
    DAILY.date = dateStr; DAILY.list = list; DAILY.serial = Math.min(3, list.length);
    DAILY.slots = list.slice(0, 3).map((id) => ({ id: id, prog: 0, done: false, doneAt: 0 }));
    DAILY.kinds = []; DAILY.zones = []; DAILY.doneCount = 0; DAILY.dirty = true; DAILY.lastSave = 0;
    gpDailySave(true);
    gpDailyRender(true);
  }
  function gpDailyLoad() {
    DAILY.loaded = true;
    const s = gpLsGet(GP_DAILY_KEY), today = gpDateStr(new Date());
    if (s && s.date === today && Array.isArray(s.slots) && s.slots.length) {
      DAILY.date = today;
      const list = (Array.isArray(s.list) ? s.list : []).filter((id) => GP_TASK_BY_ID[id]);
      DAILY.list = list.length >= 3 ? list : gpDailyPlan(today);
      DAILY.slots = [];
      for (let i = 0; i < s.slots.length && i < 3; i++) {
        const x = s.slots[i], def = x && GP_TASK_BY_ID[x.id];
        if (!def) continue;
        DAILY.slots.push({ id: x.id, prog: clamp(Number(x.prog) || 0, 0, def.target), done: !!x.done, doneAt: Number(x.doneAt) || 0 });
      }
      if (!DAILY.slots.length) for (let i = 0; i < 3; i++) DAILY.slots.push({ id: DAILY.list[i], prog: 0, done: false, doneAt: 0 });
      const ser = Number(s.serial);
      DAILY.serial = clamp(isFinite(ser) ? ser : 3, Math.min(3, DAILY.list.length), DAILY.list.length);
      DAILY.kinds = Array.isArray(s.kinds) ? s.kinds.filter((k) => typeof k === 'string') : [];
      DAILY.zones = Array.isArray(s.zones) ? s.zones.filter((k) => typeof k === 'string') : [];
      DAILY.doneCount = Math.max(0, Math.floor(Number(s.doneCount) || 0));
      return;
    }
    gpDailyReset(today);
  }
  function gpDailyEnsure() {
    if (!DAILY.loaded) gpDailyLoad();
    const today = gpDateStr(new Date());
    if (DAILY.date !== today) gpDailyReset(today);
    return DAILY;
  }
  function gpDailyComplete(slot, def) {
    slot.done = true; slot.prog = def.target; slot.doneAt = Date.now();
    DAILY.doneCount += 1; DAILY.dirty = true;
    if (game.started && player.alive) {
      player.score += def.reward;
      DAILY.pendXp = (DAILY.pendXp || 0) + 1;              // +1 经验在下一帧 gpTick 里入账（不改变本次吃鱼/进化调用内的 xp 语义）
      floatText('+' + def.reward + ' 分', player.x, player.y + (player.len || 2) * 0.46, player.z, 'big');
      toast('✅ 今日任务完成：' + def.text + ' · +' + def.reward + ' 分 · +1 经验');
      audio.jackpot();
      gpDailySave(true); gpDailyRender(true);
    } else {
      toast('✅ 今日任务完成：' + def.text);
      gpDailySave(true); gpDailyRender(true);
    }
  }
  function gpDailyBump(metric, n) {
    if (!DAILY.loaded || !DAILY.date) gpDailyEnsure();
    if (DAILY.date !== gpDateStr(new Date())) gpDailyEnsure();
    let changed = false;
    for (let i = 0; i < DAILY.slots.length; i++) {
      const slot = DAILY.slots[i]; if (slot.done) continue;
      const def = GP_TASK_BY_ID[slot.id]; if (!def || def.k !== metric) continue;
      let v = def.mode === 'max' ? Math.max(slot.prog, n) : slot.prog + n;
      if (v > def.target) v = def.target;
      if (v !== slot.prog) { slot.prog = v; changed = true; DAILY.dirty = true; if (v >= def.target) gpDailyComplete(slot, def); }
    }
    if (changed) { gpDailySave(false); gpDailyRender(false); }
  }
  function gpDailyRefill(now) {           // 完成的槽位 2.6s 后自动补当日池里下一个（不重复）；池用完则保留 ✓ 完成
    let changed = false;
    for (let i = 0; i < DAILY.slots.length; i++) {
      const slot = DAILY.slots[i];
      if (!slot.done || !slot.doneAt || now - slot.doneAt < 2600) continue;
      while (DAILY.serial < DAILY.list.length) {           // 跳过仍在槽位里的同 id 任务，避免同屏两个相同任务
        const nid = DAILY.list[DAILY.serial++];
        let dup = false;
        for (let j = 0; j < DAILY.slots.length; j++) if (j !== i && DAILY.slots[j].id === nid) { dup = true; break; }
        if (dup) continue;
        DAILY.slots[i] = { id: nid, prog: 0, done: false, doneAt: 0 };
        changed = true;
        break;
      }
    }
    if (changed) { DAILY.dirty = true; gpDailySave(true); gpDailyRender(true); }
  }
  function gpDailyRender(force) {
    const now = (window.performance && performance.now) ? performance.now() : Date.now();
    if (!force && now - DAILY.lastRender < 220) return;
    DAILY.lastRender = now;
    const listEl = $('daily-list'), cntEl = $('daily-count');
    if (!listEl) return;
    let h = '';
    for (let i = 0; i < DAILY.slots.length; i++) {
      const slot = DAILY.slots[i], def = GP_TASK_BY_ID[slot.id]; if (!def) continue;
      const pct = clamp(slot.prog / def.target * 100, 0, 100);
      const val = slot.done ? '✓ 完成' : (Math.round(slot.prog) + '/' + def.target);
      h += '<div class="dl-row' + (slot.done ? ' on' : '') + '"><span class="dl-name">' + def.text + '</span><span class="dl-num">' + val + '</span>'
        + '<span class="dl-bar"><b style="width:' + pct.toFixed(0) + '%"></b></span></div>';
    }
    if (listEl.innerHTML !== h) listEl.innerHTML = h;
    if (cntEl) cntEl.textContent = '✓' + DAILY.doneCount;
  }
  function gpDailySetFold(fold, save) {
    DAILY.folded = !!fold;
    const el = $('daily'), hb = $('daily-head'), fl = $('daily-fold');
    if (el) el.classList.toggle('folded', DAILY.folded);
    if (hb) hb.setAttribute('aria-expanded', DAILY.folded ? 'false' : 'true');
    if (fl) fl.textContent = DAILY.folded ? '▸' : '▾';
    if (save) gpLsSet(GP_UI_KEY, { fold: DAILY.folded ? 1 : 0 });
  }
  // ---------- 成就 ----------
  function gpAchDefaultStats() { return { eaten: 0, dashes: 0, dodges: 0, cleanCur: 0, cleanBest: 0, maxStage: 0, scoreBest: 0, species: {}, flags: {} }; }
  function gpAchLoad() {
    ACH.loaded = true; ACH.stats = gpAchDefaultStats(); ACH.unlocked = {};
    const s = gpLsGet(GP_ACH_KEY);
    if (s && typeof s === 'object') {
      if (s.unlocked && typeof s.unlocked === 'object') for (const id in s.unlocked) if (GP_ACH_BY_ID[id]) ACH.unlocked[id] = Number(s.unlocked[id]) || 1;
      const st = s.stats || {}, d = ACH.stats;
      d.eaten = Math.max(0, Math.floor(Number(st.eaten) || 0)); d.dashes = Math.max(0, Math.floor(Number(st.dashes) || 0));
      d.dodges = Math.max(0, Math.floor(Number(st.dodges) || 0)); d.cleanCur = Math.max(0, Math.floor(Number(st.cleanCur) || 0));
      d.cleanBest = Math.max(0, Math.floor(Number(st.cleanBest) || 0)); d.maxStage = Math.max(0, Math.floor(Number(st.maxStage) || 0));
      d.scoreBest = Math.max(0, Math.floor(Number(st.scoreBest) || 0));
      if (st.species && typeof st.species === 'object') for (const k in st.species) d.species[k] = Math.max(0, Math.floor(Number(st.species[k]) || 0));
      if (st.flags && typeof st.flags === 'object') for (const k in st.flags) if (st.flags[k]) d.flags[k] = 1;
    }
  }
  function gpAchSave(force) {
    const now = Date.now();
    if (!force && now - ACH.lastSave < 900) { ACH.dirty = true; return; }
    ACH.lastSave = now; ACH.dirty = false;
    gpLsSet(GP_ACH_KEY, { v: 1, unlocked: ACH.unlocked, stats: ACH.stats });
  }
  function gpAchProgress(def) {
    const st = ACH.stats;
    if (def.stat === 'flag:apex') return { cur: st.flags.apex ? 1 : 0, goal: 1 };
    if (def.stat === 'flag:zones5') return { cur: st.flags.zones5 ? 1 : 0, goal: 1 };
    if (def.stat === 'stageN') return { cur: clamp(st.maxStage + 1, 0, def.goal), goal: def.goal };
    if (def.stat === 'speciesN') return { cur: clamp(Object.keys(st.species).length, 0, def.goal), goal: def.goal };
    return { cur: clamp(Math.floor(Number(st[def.stat]) || 0), 0, def.goal), goal: def.goal };
  }
  function gpAchBannerNext() {
    if (ACH.showing || !ACH.queue.length) return;
    const id = ACH.queue.shift(), def = GP_ACH_BY_ID[id], el = $('ach-banner'), nm = $('ach-banner-name');
    if (!el || !def) { ACH.queue.length = 0; return; }
    ACH.showing = true;
    if (nm) nm.textContent = def.name;
    el.classList.add('show');
    // fixqa4 N-03：桌面成就横幅（12%+48px=144..178）与操作提示 hint（19%=152..189 @800h）竖叠 26px → 横幅显示期间先收起 hint，横幅收起后若提示计时未到点再恢复 1.1s
    if (window.matchMedia && window.matchMedia('(min-width: 1101px)').matches) {
      const h = $('hint');
      if (h) {
        if (!h.classList.contains('gone')) { h.classList.add('gone'); h.style.display = 'none'; clearTimeout(hintTimer); ACH.hintResume = 1100; }   // 立即隐藏（display:none，避免 0.6s 淡出与横幅淡入交叉可见）
        else if (!h.style.display) { h.style.display = 'none'; ACH.hintGoneHide = 1; }   // 正在淡出（evolve 等）：立即隐藏，横幅消失后恢复原 gone 状态
      }
    }
    clearTimeout(ACH.bannerT1); clearTimeout(ACH.bannerT2);
    ACH.bannerT1 = setTimeout(() => {
      el.classList.remove('show');
      if (ACH.hintResume || ACH.hintGoneHide) {
        const wasGone = !ACH.hintResume; ACH.hintResume = 0; ACH.hintGoneHide = 0; const h = $('hint');
        setTimeout(() => {   // 等横幅 0.25s 淡出结束再恢复提示
          if (h) { h.style.display = ''; if (!wasGone) { h.classList.remove('gone'); clearTimeout(hintTimer); hintTimer = setTimeout(() => h.classList.add('gone'), 1100); } }
        }, 320);
      }
      ACH.bannerT2 = setTimeout(() => { ACH.showing = false; gpAchBannerNext(); }, 320);
    }, 2400);
  }
  function gpAchUnlock(id) {
    const def = GP_ACH_BY_ID[id]; if (!def || ACH.unlocked[id]) return false;
    ACH.unlocked[id] = Date.now(); ACH.queue.push(id);
    gpAchSave(true); gpAchRenderPanel(); gpAchBadge(); audio.jackpot(); gpAchBannerNext();
    return true;
  }
  function gpAchCheck() {
    if (!ACH.loaded) gpAchLoad();
    for (let i = 0; i < GP_ACH.length; i++) {
      const def = GP_ACH[i]; if (ACH.unlocked[def.id]) continue;
      const pr = gpAchProgress(def);
      if (pr.cur >= pr.goal) gpAchUnlock(def.id);
    }
  }
  function gpAchBadge() {
    const els = document.querySelectorAll('.ach-btn-n'), n = Object.keys(ACH.unlocked).length, tot = GP_ACH.length;
    for (let i = 0; i < els.length; i++) els[i].textContent = n + '/' + tot;
  }
  function gpAchRenderPanel() {
    const grid = $('ach-grid'); if (!grid) return;
    if (!ACH.stats) gpAchLoad();
    let html = '', n = 0;
    for (let i = 0; i < GP_ACH.length; i++) {
      const def = GP_ACH[i], on = !!ACH.unlocked[def.id], pr = gpAchProgress(def);
      if (on) n++;
      const stTxt = on ? '✓ 已解锁' : (def.goal > 1 ? (pr.cur + '/' + pr.goal) : '未达成');
      html += '<div class="ach-item' + (on ? ' on' : '') + '" data-ach="' + def.id + '"><span class="ai-ic" aria-hidden="true">' + def.ic + '</span>'
        + '<span class="ai-tx"><span class="ai-name">' + def.name + '</span><span class="ai-desc">' + def.desc + '</span></span>'
        + '<span class="ai-st">' + stTxt + '</span></div>';
    }
    if (grid.innerHTML !== html) grid.innerHTML = html;
    const pe = $('ach-progress'); if (pe) pe.textContent = '已解锁 ' + n + ' / ' + GP_ACH.length;
  }
  function achOpen() { const el = $('ach'); if (!el) return; gpAchRenderPanel(); el.classList.remove('hidden'); }
  function achClose() { const el = $('ach'); if (el) el.classList.add('hidden'); }
  // ---------- 游戏事件钩子（只读事件 + 记录/发奖，不改原有数值与判定） ----------
  function gpOnEat(f, fl) {
    if (!ACH.loaded) gpAchLoad();
    const st = ACH.stats, kind = (f && f.kind) ? f.kind : '';
    st.eaten += 1;
    if (kind) { st.species[kind] = (st.species[kind] || 0) + 1; if (GP_APEX[kind]) st.flags.apex = 1; }
    if (player.score > st.scoreBest) st.scoreBest = Math.floor(player.score);
    ACH.dirty = true;
    gpAchCheck();
    if (!DAILY.loaded || !DAILY.date) gpDailyEnsure();
    gpDailyBump('eat', 1);
    if (kind && DAILY.kinds.indexOf(kind) < 0) { DAILY.kinds.push(kind); gpDailyBump('kinds', DAILY.kinds.length); }
    if (fl >= (player.len || 0)) gpDailyBump('big', 1);
    if (player.combo > 0) gpDailyBump('combo', player.combo);
    gpAchSave(false);
  }
  function gpOnEvolve() {
    if (!ACH.loaded) gpAchLoad();
    ACH.stats.cleanCur += 1;
    if (ACH.stats.cleanCur > ACH.stats.cleanBest) ACH.stats.cleanBest = ACH.stats.cleanCur;
    if (player.stage > ACH.stats.maxStage) ACH.stats.maxStage = player.stage;
    ACH.dirty = true;
    gpDailyBump('evolve', 1);
    gpAchCheck();
    gpAchSave(false);
  }
  function gpOnHurt() {
    if (!ACH.loaded) gpAchLoad();
    if (ACH.stats.cleanCur) { ACH.stats.cleanCur = 0; ACH.dirty = true; }
  }
  function gpOnDash() {
    if (!ACH.loaded) gpAchLoad();
    ACH.stats.dashes += 1; ACH.dirty = true;
    gpAchCheck(); gpAchSave(false);
  }
  function gpOnDodge(f) {                 // 掠食者放弃追击（追丢 SEARCH 结束 / 看不见 / 反击结束）且不是刚咬到
    if (!game.started || !player.alive) return;
    if (game.time - (f._bitAt === undefined ? -99 : f._bitAt) < 1.0) return;
    if (game.time - (f._dodgeT || -99) < 1.0) return;
    f._dodgeT = game.time;
    if (!ACH.loaded) gpAchLoad();
    ACH.stats.dodges += 1; ACH.dirty = true;
    gpDailyBump('dodge', 1);
    if (player.stealth) gpDailyBump('sneak', 1);
    gpAchCheck(); gpAchSave(false);
  }
  function gpOnGameOver() {
    if (!ACH.loaded) gpAchLoad();
    const st = ACH.stats;
    if (player.score > st.scoreBest) st.scoreBest = Math.floor(player.score);
    if (player.stage > st.maxStage) st.maxStage = player.stage;
    gpAchCheck(); gpAchSave(true);
    if (DAILY.loaded) { DAILY.accAlive = 0; DAILY.accDash = 0; DAILY.pendXp = 0; gpDailySave(true); }
  }
  function gpTick(dt) {
    if (!DAILY.loaded) gpDailyEnsure();
    if (!ACH.loaded) gpAchLoad();
    const now = Date.now();
    if (now - gpLastCheck > 1000) {       // 每秒一次：跨日重置 + 落盘节流
      gpLastCheck = now;
      const today = gpDateStr(new Date());
      if (DAILY.date !== today) gpDailyReset(today);
      if (DAILY.dirty) gpDailySave(false);
      if (ACH.dirty) gpAchSave(false);
    }
    if (game.started && player.alive) {
      const st = ACH.stats;
      if (player.stage > st.maxStage) { st.maxStage = player.stage; ACH.dirty = true; }
      const sc = Math.floor(player.score || 0);
      if (sc > st.scoreBest) { st.scoreBest = sc; ACH.dirty = true; }
      const zn = zoneList() ? zoneAt(player.x, player.z) : null;
      if (zn) {
        if (!gpRun.zones[zn.kind]) gpRun.zones[zn.kind] = 1;
        if (Object.keys(gpRun.zones).length >= 5 && !st.flags.zones5) { st.flags.zones5 = 1; ACH.dirty = true; }
        if (DAILY.zones.indexOf(zn.kind) < 0) { DAILY.zones.push(zn.kind); gpDailyBump('zones', DAILY.zones.length); }
      }
      gpAchCheck();
      DAILY.accAlive += dt;
      if (gpDashAcc > 0) { DAILY.accDash += gpDashAcc; gpDashAcc = 0; }
      if (DAILY.accAlive >= 0.4) { const a = DAILY.accAlive; DAILY.accAlive = 0; gpDailyBump('alive', a); }
      if (DAILY.accDash >= 0.4) { const d = DAILY.accDash; DAILY.accDash = 0; gpDailyBump('dash', d); }
      for (let g = 0; g < 4 && DAILY.pendXp > 0 && player.alive; g++) {   // 任务奖励经验：下一帧入账（可触发进化）
        DAILY.pendXp -= 1; player.xp += 1;
        if (player.xp >= player.need) evolve();
      }
    }
    gpDailyRefill(now);
    if (game.started) gpDailyRender(false);   // 节流（220ms）补渲染：短时间连续 bump 后 HUD 不滞后
    if (DAILY.dirty) gpDailySave(false);
    if (ACH.dirty) gpAchSave(false);
  }
  function gpInit() {
    gpAchLoad(); gpDailyEnsure();
    const ui = gpLsGet(GP_UI_KEY);
    let fold = (window.innerWidth <= 560 || window.innerHeight <= 520);   // 窄屏/矮屏默认收起（用户手动选择优先）
    if (ui && (ui.fold === 0 || ui.fold === 1)) fold = !!ui.fold;
    gpDailySetFold(fold, false);
    gpDailyRender(true); gpAchRenderPanel(); gpAchBadge();
    const dh = $('daily-head');
    if (dh) dh.onclick = (e) => { if (e && e.stopPropagation) e.stopPropagation(); gpDailySetFold(!DAILY.folded, true); };
    const onb = (id, fn) => { const el = $(id); if (el) el.onclick = (e) => { if (e && e.stopPropagation) e.stopPropagation(); fn(e); }; };
    onb('btn-ach-start', () => achOpen());
    onb('btn-ach-over', () => achOpen());
    onb('ach-close', () => achClose());
    const ae = $('ach');
    if (ae) ae.addEventListener('pointerdown', (e) => { if (e.target === ae) achClose(); });
    window.addEventListener('keydown', (e) => {
      if (e.key !== 'Escape' && e.key !== 'Esc') return;
      const a = $('ach'); if (a && !a.classList.contains('hidden')) achClose();
    });
    window.addEventListener('pagehide', () => { gpDailySave(true); gpAchSave(true); });
    document.addEventListener('visibilitychange', () => { if (document.hidden) { gpDailySave(true); gpAchSave(true); } });
  }

  // ---------- C 组（gp3）：开始页模式选择（小 chip；记住上次选择；开局后锁定） ----------
  function modeUiSync() {
    const pick = $('mode-pick');
    if (pick) for (const b of pick.querySelectorAll('.mode-chip')) {
      const on = b.getAttribute('data-mode') === MODE.id;
      b.classList.toggle('on', on); b.setAttribute('aria-checked', on ? 'true' : 'false');
    }
    const de = $('mode-desc'); if (de) de.textContent = (MODES[MODE.id] || MODES.classic).desc;
  }
  function setMode(id) {
    if (!MODES[id] || game.started) return false;              // 只在开始页可选（开局后锁定，避免中途改倍率）
    MODE.id = id; saveMode(); modeUiSync();
    return true;
  }
  function modeInit() {
    const pick = $('mode-pick');
    if (pick) for (const b of pick.querySelectorAll('.mode-chip')) b.onclick = (e) => { if (e && e.stopPropagation) e.stopPropagation(); setMode(b.getAttribute('data-mode')); };
    modeUiSync();
  }

  // ---------- 事件绑定 ----------
  $('btn-start').onclick = startGame;
  $('btn-again').onclick = startGame;
  $('btn-sound').onclick = toggleMute;
  $('btn-dash').onclick = (e) => { e.stopPropagation(); dash(); };
  if ($('btn-stealth')) $('btn-stealth').onclick = (e) => { e.stopPropagation(); setStealth(!player.stealth); };
  window.addEventListener('resize', () => { renderer.setSize(window.innerWidth, window.innerHeight, false); resizePost(); applyCamera(); });
  renderer.setSize(window.innerWidth, window.innerHeight, false);
  resizePost();
  updateHUD();
  lbInit();                                                    // v8.2：排行榜/昵称（读 localStorage、绑定按钮、首次弹登记卡、后台拉榜位）
  gpInit();                                                    // v8.2 B：每日任务/成就（读 localStorage、折叠默认、绑定开始页/结算入口）
  modeInit();                                                  // C 组：开始页模式 chip（经典 / 生存 / 限时冲刺；记住上次选择）
  collectEnvParticles();                                        // 收集海洋雪 / 发光浮游微粒（画质档位裁剪用）
  if (Q_PARAM) applyQuality(Q_PARAM, 'url');                    // ?q=low|medium|high
  else applyQuality(IS_MOBILE ? 'medium' : 'high', 'auto');     // 默认 auto：手机 medium / 桌面 high
  if (/[?&]lowfx=1(&|$)/.test(location.search)) applyQuality('low', 'url-lowfx');   // 旧参数兼容：?lowfx=1 等价 ?q=low
  requestAnimationFrame(loop);
  const startBtn = $('btn-start');
  if (startBtn) {
    startBtn.disabled = false;
    const st = startBtn.querySelector('.cta-t');   // 封面级 CTA：只换文案，保留箭头图标（SVG，不用「→」字符，避免与路线剧透检测混淆）
    if (st) st.textContent = '进入深海'; else startBtn.textContent = '进入深海';
  }
  { const eb = $('err'); if (eb && !eb.classList.contains('err')) { eb.style.display = 'none'; eb.textContent = ''; } }
  // v8.2 启动优化：首屏可点后再放行延后的 glb 解析（fetch 已在鱼/环境代码里并行跑），并记录可点时刻
  if (window.__perfT) window.__perfT.startClick = Math.round(performance.now());
  if (window.__glbWake) window.__glbWake();

  // ---------- 性能诊断：遍历 scene 统计可见 Mesh/InstancedMesh 数（近似 draw calls；不改正式渲染） ----------
  const _ccFrustum = new THREE.Frustum(), _ccMat = new THREE.Matrix4(), _ccSph = new THREE.Sphere();
  function countCalls() {
    camera.updateMatrixWorld();
    _ccMat.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse);
    _ccFrustum.setFromProjectionMatrix(_ccMat);
    scene.updateMatrixWorld(true);
    let meshes = 0, calls = 0, tris = 0;
    scene.traverseVisible((o) => {           // traverseVisible：跳过 visible=false 的整棵子树（含远鱼 LOD 隐藏的）
      if (!(o.isMesh || o.isPoints || o.isLine || o.isSprite)) return;
      if (o.isMesh && o.frustumCulled !== false) {   // 与渲染器一致的视锥剔除判断
        let bs;
        if (o.boundingSphere !== undefined) {        // InstancedMesh 自带包围球
          if (o.boundingSphere === null) o.computeBoundingSphere();
          bs = o.boundingSphere;
        } else {
          if (!o.geometry.boundingSphere) o.geometry.computeBoundingSphere();
          bs = o.geometry.boundingSphere;
        }
        _ccSph.copy(bs).applyMatrix4(o.matrixWorld);
        if (!_ccFrustum.intersectsSphere(_ccSph)) return;
      }
      if (o.isMesh) {
        meshes++;
        const g = o.geometry;
        if (g) {
          let t3 = (g.index ? g.index.count : (g.attributes && g.attributes.position ? g.attributes.position.count : 0)) / 3 | 0;
          if (o.isInstancedMesh) t3 *= o.count;
          tris += t3;
        }
        const mat = o.material;
        if (Array.isArray(mat)) calls += mat.length;
        else if (mat && mat.transparent === true && mat.side === THREE.DoubleSide && mat.forceSinglePass !== true) calls += 2;   // 透明双面：Three 分两趟画
        else calls += 1;
      } else calls += 1;
    });
    return { meshes, callsApprox: calls + 1, trisApprox: tris };   // +1：后期处理全屏 quad；trisApprox=可见网格近似三角数
  }

  // ---------- 调试 / 自动化句柄 ----------
  function evoAudit(full) {
    const sp = fishSys.SPECIES;
    const glbKinds = (window.DSF && DSF.glbFish && DSF.glbFish.kinds) || [];
    const rows = STAGES.map((st, i) => {
      const s = sp[st.kind];
      const zh = s ? (s.zh || s.name) : null;
      const nameOk = !!s && (st.name === zh || st.name === '远古·' + zh);
      const hasZh = !!s && !!s.zh;
      const glb = glbKinds.indexOf(st.kind) >= 0;
      return { i, kind: st.kind, name: st.name, zh, speciesExists: !!s, zhField: hasZh, nameOk, glb, phase: st.phase, form: st.form };
    });
    const presets = rows.filter(r => r.i < STAGE_SEQ.length);
    const ok = rows.filter(r => r.speciesExists && r.zhField && r.nameOk).length;
    const presetOk = presets.filter(r => r.speciesExists && r.zhField && r.nameOk && r.glb).length;
    const mismatches = rows.filter(r => !(r.speciesExists && r.zhField && r.nameOk && r.glb)).map(r => r.i + ':' + r.kind);
    const nxt = stageAt(player.stage + 1);
    const xpNextTxt = $('xp-next') ? $('xp-next').textContent : '';
    const ui = {
      pStage: $('p-stage').textContent, pForm: $('p-form').textContent,
      xpLabel: $('xp-label').textContent, xpNext: xpNextTxt,
      xpHint: $('xp-hint') ? $('xp-hint').textContent : '', xpUnlock: $('xp-unlock') ? $('xp-unlock').textContent : '',
      playerStage: player.stage, playerStageName: STAGES[player.stage].name, playerModelKind: player.f ? player.f.kind : null,
      nextName: nxt.name, nextKind: nxt.kind,
      uiNameMatchesStage: $('p-stage').textContent === STAGES[player.stage].name,
      uiModelMatchesStage: !!player.f && player.f.kind === STAGES[player.stage].kind,
      uiNextHidden: xpNextTxt === '下一形态：？？？',   // 不再向玩家展示下一形态名
      uiNoCodex: !$('btn-codex') && !$('codex') && !$('chain') && !$('start-chain'),
      uiNoUnlockSpoiler: (($('xp-unlock') ? $('xp-unlock').textContent : '') + ($('ev-sub') ? $('ev-sub').textContent : '')).indexOf('解锁能力') < 0,
    };
    const base = {
      preset: STAGE_SEQ.length, total: STAGES.length, ok, allOk: ok === STAGES.length,
      presetOk, presetAllOk: presetOk === STAGE_SEQ.length,
      phases: EVO_PHASES.map(p => ({ id: p.id, name: p.name, from: p.from, to: p.to, count: p.to - p.from + 1, stages: STAGE_SEQ.slice(p.from, p.to + 1).map(k => sp[k] ? (sp[k].zh || sp[k].name) : k) })),
      mismatches, ui,
    };
    if (full) base.rows = rows;
    return base;
  }
  window.__evoAudit = evoAudit;
  window.__evo = {
    player, game, fishSys, STAGES, camera, scene, renderer, env, zones, startGame, dash, WORLD, cam, view, post, reefWater,
    playerMinY: (x, z) => playerMinY(x === undefined ? player.x : x, z === undefined ? player.z : z),
    spawnAt: (kind, scale, x, y, dir, z) => {
      const f = fishSys.spawn(kind, { x, y, z: z === undefined ? player.z : z, dir: dir || 1, scale: scale || 1 });
      if (f) { f._spd = f.baseSpeed; f._chasing = false; f._chaseT = 0; f._restT = 0; f.catchR = f.len * (scale || 1) * 0.5 + 0.2; f.wobA = 0.05; f.wobZ = 0.05; f.wobF = 0.2; }
      return f;
    },
    setTarget: (x, y, z) => {
      pointer.has = true; pointer.down = true; pointer.lastMove = performance.now();
      const zz = z === undefined ? player.z : z;
      const v = new THREE.Vector3(x, y, zz).project(camera);
      pointer.sx = (v.x * 0.5 + 0.5) * window.innerWidth; pointer.sy = (-v.y * 0.5 + 0.5) * window.innerHeight;
      target.set(x, y, zz);
    },
    eat: eatFish, bite: bitePlayer, evolve, pickups, covers, solids, spawnPickup, applyPickup, chompFx, coverAt, fxInfo, biteFx,
    clearPickups, // A 组：清空场上道具（池化回收）
    // A 组·道具与动态事件（GP-001/002/003 自动化验收 + 截图脚本用）
    gp: {
      PICKUPS, PICKUP_TYPES, PICKUP_TYPES_NEW, PICKUP_MAX, pickups, DYN_TYPES, DYN_GAP, DYN_DUR, DYN_WARN_LEAD, DYN_TIDE_LEAD,
      spawnPickup, applyPickup, applyPickupEff, clearPickups,
      state: () => ({
        inkT: +player.inkT.toFixed(2), magnetT: +player.magnetT.toFixed(2), vitalT: +player.vitalT.toFixed(2), powerT: +player.powerT.toFixed(2),
        shieldT: +player.shieldT.toFixed(2), frenzyT: +player.frenzyT.toFixed(2), dashCd: +player.dashCd.toFixed(2), dashT: +player.dashT.toFixed(2),
        stamina: +player.stamina.toFixed(1), preyThr: +preyThr().toFixed(3), len: +player.len.toFixed(3), thrK: +(preyThr() / Math.max(0.01, player.len)).toFixed(3),
        senseK: +senseK().toFixed(3), sense: +predSenseRange(player.len * 1.3).toFixed(2), inkOpacity: inkOpacityNow(), inkMats: (player._inkMats || []).length,
      }),
      curFactor: (dx, dz) => +curFactor(dx, dz).toFixed(3),
      dyn: () => ({ phase: dyn.phase, type: dyn.type, t: +dyn.t.toFixed(2), dur: +dyn.dur.toFixed(2), lead: +dyn.lead.toFixed(2), nextT: +dyn.nextT.toFixed(2),
        cur: { on: cur.on, x: +cur.x.toFixed(3), z: +cur.z.toFixed(3) },
        data: dyn.data ? JSON.parse(JSON.stringify(dyn.data)) : null,
        chest: chestInfo(), storm: fishSys.list.filter((f) => f._storm).length, tide: fishSys.list.filter((f) => f._tide && f.state === 'swim').length }),
      setNext: (s) => { dyn.nextT = s; return dyn.nextT; },
      schedule: (t, lead) => { if (dyn.phase === 'active') dynEnd(true); dynSchedule(t, lead); return dyn.phase + ':' + dyn.type + ':' + dyn.lead; },
      forceDyn: (t) => { if (!DYN_TYPES.includes(t)) return null; dynStart(t); return dyn.type; },
      endDyn: (quiet) => { dynEnd(quiet !== false); return dyn.phase; },
      setDynT: (s) => { dyn.t = s; return dyn.t; },
      chest: () => chestInfo(),
      stormFish: () => fishSys.list.filter((f) => f._storm).map((f) => ({ kind: f.kind, x: +f.x.toFixed(2), y: +f.y.toFixed(2), z: +f.z.toFixed(2), fl: +(f.len * f.scale).toFixed(2), a: +f._storm.a.toFixed(3), w: +f._storm.w.toFixed(3), r: +f._storm.r.toFixed(2) })),
      stun: () => fishSys.list.filter((f) => (f._stunT || 0) > 0).map((f) => ({ kind: f.kind, fl: +(f.len * f.scale).toFixed(2), stunT: +f._stunT.toFixed(2), speed: +f.speed.toFixed(2), chasing: !!f._chasing, ai: f.ai })),
      stunT: DASH_STUN_T, stunK: DASH_STUN_K, magnetR: MAGNET_R, inkK: INK_K, curK: CUR_K, curForce: CUR_FORCE,
    },
    // C 组（gp3）：深海巨兽（首领事件）与游戏模式（GP-006 / GP-007 自动化验收 + 截图脚本用）
    boss: {
      consts: Object.assign({}, BOSS, { kinds: BOSS_KINDS.map((k) => ({ kind: k.kind, name: k.name, base: k.base })) }),
      state: () => ({
        phase: boss.phase, kind: boss.kind, name: boss.name, t: +boss.t.toFixed(2), lead: +boss.lead.toFixed(2), nextT: +boss.nextT.toFixed(2),
        count: boss.count, armed8: !!boss.armed8, hp: boss.hp, maxHp: boss.maxHp, life: +boss.life.toFixed(2),
        charge: boss.charge, chargeT: +boss.chargeT.toFixed(2), chargeCd: +boss.chargeCd.toFixed(2), dashHitCd: +boss.dashHitCd.toFixed(2), hitCd: +boss.hitCd.toFixed(2),
        f: boss.f && boss.f.state === 'swim' ? { kind: boss.f.kind, fl: +(boss.f.len * boss.f.scale).toFixed(2), x: +boss.f.x.toFixed(2), y: +boss.f.y.toFixed(2), z: +boss.f.z.toFixed(2),
          speed: +boss.f.speed.toFixed(2), baseSpeed: +boss.f.baseSpeed.toFixed(2), visYaw: +boss.f.visYaw.toFixed(2) } : null,
        lastKill: boss.lastKill ? Object.assign({}, boss.lastKill) : null, lastLeave: boss.lastLeave ? Object.assign({}, boss.lastLeave) : null,
        bar: (() => { const el = $('boss-bar'); if (!el) return null; const r = el.getBoundingClientRect();
          return { show: el.classList.contains('show'), name: $('boss-name') ? $('boss-name').textContent : '', hpText: $('boss-hp') ? $('boss-hp').textContent : '',
            fill: $('boss-fill') ? $('boss-fill').style.width : '', charging: el.classList.contains('charging'), low: el.classList.contains('low'),
            rect: [Math.round(r.x), Math.round(r.y), Math.round(r.width), Math.round(r.height)], inView: r.x >= -0.5 && r.y >= -0.5 && r.right <= innerWidth + 0.5 && r.bottom <= innerHeight + 0.5,
            hasClass: document.getElementById('hud').classList.contains('has-boss') }; })(),
      }),
      schedule: (lead) => bossSchedule(lead),
      force: (lead) => bossSchedule(lead === undefined ? 0.05 : lead),
      spawnNow: () => { if (boss.phase === 'idle' && boss.count < BOSS.maxPerRun) { if (bossSchedule(0.01)) return bossSpawn(); } return false; },
      despawn: (quiet) => { bossDespawn(quiet !== false, 'manual'); return boss.phase; },
      setNextT: (s) => { boss.nextT = s; return boss.nextT; },
      setLife: (s) => { boss.life = s; boss.t = s; return boss.life; },
      setChargeCd: (s) => { boss.chargeCd = s; return boss.chargeCd; },
      setHp: (n) => { if (boss.phase === 'active') { boss.hp = clamp(n, 1, boss.maxHp); syncBossHud(); } return boss.hp; },
      placeAhead: (dist, side) => bossPlaceAhead(dist, side),
      place: (x, z, y) => { if (!boss.f) return null; const f = boss.f; f.x = x; f.z = f.laneZ = z; f.y = f.laneY = y === undefined ? player.y : y; f._lyPrev = f.y; f._dirCd = 0;
        f.dir = player.x >= x ? 1 : -1; f.visYaw = f.dir > 0 ? 0 : Math.PI; f.speed = f.baseSpeed; f.root.position.set(f.x, f.y, f.z); return { x: f.x, y: f.y, z: f.z }; },
    },
    mode: {
      list: () => Object.keys(MODES).map((k) => ({ id: k, name: MODES[k].name, desc: MODES[k].desc, cfg: Object.assign({}, MODES[k]) })),
      id: () => MODE.id,
      set: (id) => setMode(id),
      cfg: () => Object.assign({}, modeCfg()),
      state: () => ({ id: MODE.id, runId: game.modeId, started: game.started, time: +game.time.toFixed(2), timedLeft: Math.max(0, +(modeCfg().timed - game.time).toFixed(2)),
        modeTideT: +game.modeTideT.toFixed(2), best: Object.assign({}, MODE.best), gameBest: game.best, saved: gpLsGet(MODE_KEY), savedBest: gpLsGet(MODE_BEST_KEY) }),
      predGap: () => [4.2 / modeCfg().predK, 6.5 / modeCfg().predK],
      scoreK: () => scoreK(),
      timedEnd: () => { if (game.started && modeCfg().timed) showOver('time'); return !game.started; },
    },
    getLock: () => lock, setLock: (f) => { lock = f || null; updateLockInfo(true); },
    ghosts, evoParts, updateLockInfo, spawnDashGhost, evoBurst,
    aliveFish: () => fishSys.list.filter(f => f.state === 'swim').length,
    preyThr: () => preyThr(),
    // 隐蔽技能（完整版）：开关 / 状态 / 纯函数地形判定
    setStealth: (on, reason) => setStealth(on, reason),
    toggleStealth: () => setStealth(!player.stealth),
    hideInfo: () => {
      const on = !!player.stealth, dk = on ? (player.stealthDetect || 1) : 1;
      return {
        on: on, inCover: !!player.hidden, active: on || !!player.hidden,
        terrain: player.stealthTerrain || 'open', terrainK: player.stealthTerrainK || 0.9, speedK: player.stealthSpeedK || 1,
        speed: +Math.hypot(player.vx, player.vy, player.vz).toFixed(2), stageSpeed: STAGES[player.stage].speed,
        detectK: +dk.toFixed(3), detectR: +(STEALTH_BASE_SENSE * dk).toFixed(2),
        stamina: +player.stamina.toFixed(2), drain: STEALTH_DRAIN, remain: +(player.stamina / STEALTH_DRAIN).toFixed(2),
      };
    },
    stealthTerrainAt: (x, z) => stealthTerrainAt(x === undefined ? player.x : x, z === undefined ? player.z : z),
    refreshStealthInfo: (force) => refreshStealthInfo(force),
    // 海域分区（rls1：全部区域初始开放）
    zoneList: () => zoneList(), zoneAt: (x, z) => zoneAt(x, z), zoneUnlocked: (zn) => zoneUnlocked(zn), zoneNeed: (zn) => zoneNeed(zn),
    zoneState: () => zoneState(), takeNewZoneUnlocks: () => takeNewZoneUnlocks(), ZONE_STAGE: ZONE_STAGE,
    // NPC 互食调试
    npcEat: (prey, pred) => npcEat(prey, pred), npcCanEat: (pred, prey) => npcCanEat(pred, prey), npcVision: (fl) => npcVision(fl), refreshNpcEco: () => refreshNpcEco(), npcEatInfo: () => window.__eco,
    // d1 掠食者主动猎杀：探测距离 / 安全期 / 单条掠食者状态（自动化验收读取）
    predSenseRange: (fl) => +predSenseRange(fl === undefined ? player.len * 1.3 : fl).toFixed(2),
    safeT: () => +game.safeT.toFixed(2),
    spawnPredator: () => spawnPredator(),
    predInfo: (f) => (f ? { ai: f.ai, chasing: !!f._chasing, alertT: +(f._alertT || 0).toFixed(2), searchT: +(f._searchT || 0).toFixed(2), restT: +(f._restT || 0).toFixed(2), speed: +f.speed.toFixed(2), base: +f.baseSpeed.toFixed(2), spd: +(f._spd || 0).toFixed(2) } : null),
    // D 组·生态（GP-008 验收用）：4 新种 + boids 群游 / 群惊 / 群猎 / 花园鳗 / 灯笼鱼 只读状态 + 定点刷出
    eco: {
      kinds: ['swordfish', 'lantern', 'humpback', 'gardeneel'], packKinds: PACK_KINDS,
      spawnGardenCluster, spawnLanternShoal, spawnHumpback,
      garden: () => fishSys.list.filter((f) => f._garden).map((f) => ({ x: +f._garden.baseX.toFixed(2), z: +f._garden.baseZ.toFixed(2), rise: +(f._garden.rise || 0).toFixed(2), y: +f.y.toFixed(2), ground: +f._garden.baseY.toFixed(2), ai: f.ai, len: +(f.len * f.scale).toFixed(2) })),
      lantern: () => fishSys.list.filter((f) => f.kind === 'lantern').map((f) => ({ glowK: +(f._glowK || 0).toFixed(2), core: f._glowCore ? +f._glowCore.material.opacity.toFixed(2) : null, halo: f._glowHalo ? +f._glowHalo.material.opacity.toFixed(2) : null, d: +Math.hypot(f.x - player.x, f.y - player.y, f.z - player.z).toFixed(2) })),
      flock: () => { const out = { n: 0, alertN: 0, flN: 0, alertFlag: 0, panics: window.__eco.flockPanics || 0 }; for (const f of fishSys.list) { if (f.state === 'swim' && f.sp.school) { out.n++; if (f._alerted) out.alertN++; if (f._fl) out.flN++; if (f._flockAlert) out.alertFlag++; } } return out; },
      pack: () => fishSys.list.filter((f) => f._packLeader).map((f) => ({ kind: f.kind, leaderChasing: !!f._packLeader._chasing, chasing: !!f._chasing, ai: f.ai })),
      counters: () => ({ packSpawns: window.__eco.packSpawns, packN: window.__eco.packN, gardenClusters: window.__eco.gardenClusters, gardenHides: window.__eco.gardenHides || 0, lanternShoals: window.__eco.lanternShoals, flockPanics: window.__eco.flockPanics }),
    },
    // 画质三档 / 低画质兼容开关 / 帧率 / 深度环境色状态（自动化与手机端可用）
    setQuality: (tier, source) => applyQuality(tier, source || 'manual'),
    qualityInfo,
    setLowFx: (on) => { if (on === false) return QUALITY.tier === 'low'; applyLowFx('manual'); return true; },
    lowFxInfo, measureFps,
    pointerState: () => ({ down: pointer.down, has: pointer.has, sx: pointer.sx, sy: pointer.sy, swimId, touches: touches.size, coastT: +coastT.toFixed(3) }),
    fps: () => PERF.win,
    perf: () => ({ win: PERF.win, acc: PERF.acc, frames: PERF.frames, lowT: PERF.lowT, hidden: document.hidden, vis: document.visibilityState }),
    countCalls,
    get info() { return countCalls(); },   // __evo.info → { meshes, callsApprox, trisApprox }
    audit: evoAudit, evoPhases: EVO_PHASES,
    depthEnv: () => ({ y: player.y, fogHex: '#' + scene.fog.color.getHexString(), fogDensity: scene.fog.density, uFogCol: post.mat.uniforms.uFogCol.value.toArray(), exposure: renderer.toneMappingExposure, sun: env.lights ? env.lights.sun.intensity : 0 }),
    // v8.2 排行榜 / 昵称（自动化验收用；只读状态 + 触发既有 UI/提交流程，不改玩法）
    showOver,
    lb: {
      state: () => ({ id: LB.id, name: LB.name, api: LB.api, tab: LB.tab, status: LB.status, total: LB.total, myRank: LB.myRank, myScore: LB.myScore,
                      entries: LB.entries.length, byLen: LB.byLen.length, opened: LB.opened, hist: LB.hist.length, lastSubmit: LB.lastSubmit }),
      open: (tab) => lbOpen(tab), close: () => lbClose(), refresh: () => lbRefresh(true),
      setName: (n) => { const c = lbCleanName(n); if (!c) return false; LB.name = c; if (!LB.id) LB.id = lbUuid(); lbSavePlayer(); lbSyncHud(); return true; },
      nameOpen: () => lbNameOpen('rename'), nameClose: () => lbNameClose(), nameSkip: () => lbNameSkip(),
      submit: (rec) => lbSubmit(rec || lbRecord()), record: () => lbRecord(), hist: () => LB.hist.slice(),
      localEntries: () => lbLocalEntries(), cache: () => lbLoadCache(), randomName: lbRandomName, cleanName: lbCleanName,
      plays: () => (LB.plays ? Object.assign({ api: LB.playsApi }, LB.plays) : null), playsApi: () => LB.playsApi,
      ping: () => lbPlayPing(), fetchPlays: () => lbFetchPlays(),
    },
    // v8.2 B 每日任务 / 成就（自动化验收用；只读状态 + 触发既有流程）
    daily: {
      state: () => JSON.parse(JSON.stringify({ date: DAILY.date, list: DAILY.list, serial: DAILY.serial, slots: DAILY.slots,
        kinds: DAILY.kinds, zones: DAILY.zones, doneCount: DAILY.doneCount, folded: !!DAILY.folded, saved: gpLsGet(GP_DAILY_KEY) })),
      pool: () => GP_TASKS.map((t) => ({ id: t.id, k: t.k, text: t.text, target: t.target, reward: t.reward, mode: t.mode })),
      plan: (dateStr) => gpDailyPlan(dateStr || gpDateStr(new Date())),
      today: () => gpDateStr(new Date()),
      bump: (k, n) => gpDailyBump(k, n === undefined ? 1 : n),
      fold: (f) => gpDailySetFold(f, true),
      setSlots: (ids) => {                                     // 测试/调试：把今日槽位换成指定池中任务（立即落盘）
        if (!DAILY.loaded) gpDailyEnsure();
        const today = gpDateStr(new Date());
        if (DAILY.date !== today) gpDailyReset(today);
        const out = [];
        for (let i = 0; i < ids.length && i < 3; i++) if (GP_TASK_BY_ID[ids[i]]) out.push(ids[i]);
        if (!out.length) return false;
        while (out.length < 3) out.push(DAILY.list[out.length]);
        DAILY.slots = out.map((id) => ({ id: id, prog: 0, done: false, doneAt: 0 }));
        DAILY.serial = Math.max(3, DAILY.slots.length); DAILY.doneCount = 0; DAILY.dirty = true;
        gpDailySave(true); gpDailyRender(true);
        return true;
      },
      refillNow: () => {                                       // 测试：让已完成槽位立刻补位（等价于等 2.6s）
        for (let i = 0; i < DAILY.slots.length; i++) if (DAILY.slots[i].done) DAILY.slots[i].doneAt = 1;
        gpDailyRefill(Date.now());
        return DAILY.slots;
      },
      flush: () => { gpDailySave(true); gpDailyRender(true); return DAILY.slots; },
    },
    ach: {
      state: () => ({ unlocked: ACH.unlocked, stats: ACH.stats, queue: ACH.queue.length, showing: ACH.showing }),
      defs: () => GP_ACH.map((d) => ({ id: d.id, name: d.name, desc: d.desc, ic: d.ic, goal: d.goal })),
      progress: () => GP_ACH.map((d) => { const p = gpAchProgress(d); return { id: d.id, cur: p.cur, goal: p.goal, on: !!ACH.unlocked[d.id] }; }),
      open: () => achOpen(), close: () => achClose(), check: () => gpAchCheck(), save: () => gpAchSave(true),
      banner: () => { const el = $('ach-banner'); return el ? { show: el.classList.contains('show'),
        name: $('ach-banner-name') ? $('ach-banner-name').textContent : '', rect: (() => { const r = el.getBoundingClientRect(); return [Math.round(r.x), Math.round(r.y), Math.round(r.width), Math.round(r.height)]; })() } : null; },
    },
  };
})();
