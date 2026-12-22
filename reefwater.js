/* reefwater.js —— 水面 / 光柱（经典脚本 / 依赖全局 THREE）
   水面参考 ocean.html 的自定义海水方案，按「水下仰视」重做：
     · 6 组 Gerstner 波顶点位移 + 像素级解析切线/副法线法线（同组参数；片段 3 次不动点迭代做 Gerstner 逆映射求基准点 q，网格 48/64/96 只影响位移轮廓）
     · 三层滚动 FBM 中心差分微观法线（exp(-dist*0.011) 距离衰减；三档 1/2/3 层）
     · 共享程序化天空 getSkyColor（天顶/地平线渐变 + 太阳米氏光晕/日盘 + 云层；三档 1/2/3 层）
     · 从水下看：Snell 窗（折射率 1.333，真实菲涅尔 F0≈0.02，临界角外全反射）、波峰翡翠绿 SSS、浪尖白沫
     · GGX 双高光（粗糙度随距离增粗防闪烁，只在 Snell 窗内受菲涅尔调制）
     · 末尾 #include <tonemapping_fragment>/<colorspace_fragment>（渲染到 RT 时为空操作，最终由 post 的 ACES 吃）
   光柱（w5）：3 条近玩家 45° 大斜束（自水面斜射到沙面 + 落点柔光斑 pool，顶点按 seabedY 贴合沙丘）+ 2 条宽光幕 + 沉船 3 条斜束 + 14 条环散布；
    每根光柱由所在位置的水面波高（同组 Gerstner 参数 CPU 求值）+ 噪声驱动涨落/摆动；斜束平面由「落沙点 (tx,tz) + 倾角 tilt」反算（顶端贴水面、底端贴沙面）
   DSF.addReefWater(scene, renderer, { surfaceY, mobile, tier, seabedY }) -> { group, update(t, camera), setQuality(tier, waterPreset), info() } */
(function () {
  DSF.addReefWater = function (scene, renderer, opts) {
    opts = opts || {};
    const SY = opts.surfaceY !== undefined ? opts.surfaceY : 29.4;
    const MOBILE = !!opts.mobile;
    const group = new THREE.Group(); group.name = 'reefwater';
    const SUN = new THREE.Vector3(0.30, 0.88, 0.36).normalize();
    const uTime = { value: 0 };
    const TAU = Math.PI * 2;

    // ---- 6 组 Gerstner 波（lam 波长 m / amp 振幅 m / dir 方向角 / steep=Q*k*A；Σsteep=0.70<1 克制避免自交）
    // Σamp = 0.85m：波谷最低 SY-0.85，相机限制在 SY-0.9 仍在所有波谷之下（不会穿到水面上）
    const WAVE_DEF = [
      { lam: 140, amp: 0.320, dir: 0.55, steep: 0.15, ph: 0.0 },
      { lam: 92,  amp: 0.210, dir: 0.98, steep: 0.14, ph: 1.7 },
      { lam: 62,  amp: 0.140, dir: 0.18, steep: 0.13, ph: 4.1 },
      { lam: 42,  amp: 0.090, dir: 1.35, steep: 0.11, ph: 2.6 },
      { lam: 29,  amp: 0.055, dir: -0.30, steep: 0.09, ph: 5.3 },
      { lam: 20,  amp: 0.035, dir: 0.72, steep: 0.08, ph: 0.9 },
    ];
    const WAVES = WAVE_DEF.map(w => {
      const k = TAU / w.lam, om = Math.sqrt(9.81 * k), q = w.steep / (k * w.amp);
      return { k: k, om: om, ph: w.ph, dx: Math.cos(w.dir), dz: Math.sin(w.dir), amp: w.amp, q: q };
    });
    const AMP_SUM = WAVES.reduce((s, w) => s + w.amp, 0);
    const uWA = WAVES.map(w => new THREE.Vector4(w.dx, w.dz, w.amp, w.q));   // dir.x, dir.z, amp, Q
    const uWF = WAVES.map(w => new THREE.Vector4(w.k, w.om, w.ph, 0));        // k, omega, phase
    // CPU 同参求值（光柱涨落用）：返回 -1..1
    function waveHeightAt(x, z, t) {
      let h = 0;
      for (let i = 0; i < WAVES.length; i++) { const w = WAVES[i]; h += w.amp * Math.sin(w.k * (w.dx * x + w.dz * z) - w.om * t + w.ph); }
      return h / AMP_SUM;
    }

    // ---- 三档画质：水面网格 / 微法线层数 / 云层数（手机：网格封顶 48、微法线≤2 层、云≤2 层）
    const WQ = {
      low:    { grid: 48, micro: 1, cloud: 1 },
      medium: { grid: 64, micro: 2, cloud: 2 },
      high:   { grid: 96, micro: 3, cloud: 3 },
    };
    function resolveQuality(tier, w) {
      const t = String(tier || '').toLowerCase();
      const ok = !!WQ[t];
      const base = (w && w.grid) ? w : WQ[ok ? t : (MOBILE ? 'medium' : 'high')];
      let grid = base.grid | 0, micro = base.micro | 0, cloud = base.cloud | 0;
      if (MOBILE) { grid = Math.min(grid, 48); micro = Math.min(micro, 2); cloud = Math.min(cloud, 2); }
      return { tier: ok ? t : (MOBILE ? 'medium' : 'high'), grid: grid, micro: micro, cloud: cloud };
    }
    let quality = resolveQuality(opts.tier, opts.water);

    const PLANE = 560;
    function makeSurfGeo(grid) {
      const g = new THREE.PlaneGeometry(PLANE, PLANE, grid, grid);
      g.rotateX(-Math.PI / 2);
      g.deleteAttribute('normal'); g.deleteAttribute('uv');
      return g;
    }

    // ---- 水面材质
    const surfMat = new THREE.ShaderMaterial({
      side: THREE.BackSide, transparent: true, depthWrite: false, fog: false,   // 只从水下（背面）可见
      defines: { MICRO_LAYERS: quality.micro, CLOUD_LAYERS: quality.cloud, MICRO_OCT: 2 },
      uniforms: {
        uTime: uTime, uSun: { value: SUN },
        uSunCol: { value: new THREE.Color(1.0, 0.86, 0.62) },
        uDeepDark: { value: new THREE.Color(0.004, 0.020, 0.040) },
        uDeepSide: { value: new THREE.Color(0.028, 0.090, 0.166) },   // w5：水下全反射侧光偏亮青蓝（远处水面反光更蓝紫）
        uSssCol: { value: new THREE.Color(0.032, 0.52, 0.23) },        // w5：波峰翡翠绿 SSS +30%（浅水更亮青绿）
        uFoamCol: { value: new THREE.Color(0.55, 0.72, 0.70) },
        uFade: { value: 1 }, uSurge: { value: 1 }, uCloudAmt: { value: 1 }, uMicroAmp: { value: 2.0 }, uAmpSum: { value: AMP_SUM },
        uWA: { value: uWA }, uWF: { value: uWF },
      },
      vertexShader: [
        'uniform float uTime;',
        'uniform vec4 uWA[6];',
        'uniform vec4 uWF[6];',
        'varying vec3 vW;',
        'void main(){',
        '  vec3 p = position; vec2 q = p.xz;',
        '  float h = 0.0; vec2 disp = vec2(0.0);',
        '  for (int i = 0; i < 6; i++) {',
        '    vec4 a = uWA[i]; vec4 f = uWF[i];',
        '    float ph = f.x * dot(a.xy, q) - f.y * uTime + f.z;',
        '    h += a.z * sin(ph);',
        '    disp += a.xy * (a.w * a.z * cos(ph));',
        '  }',
        '  p.y += h; p.xz += disp;',
        '  vec4 wp = modelMatrix * vec4(p, 1.0);',
        '  vW = wp.xyz;',
        '  gl_Position = projectionMatrix * viewMatrix * wp;',
        '}'
      ].join('\n'),
      fragmentShader: [
        'uniform float uTime, uFade, uMicroAmp, uSurge, uCloudAmt, uAmpSum;',
        'uniform vec3 uSun, uSunCol, uDeepDark, uDeepSide, uSssCol, uFoamCol;',
        'uniform vec4 uWA[6];',
        'uniform vec4 uWF[6];',
        'varying vec3 vW;',
        'float h21(vec2 p){ p = fract(p * vec2(127.1, 311.7)); p += dot(p, p + 34.53); return fract(p.x * p.y); }',
        'float vn(vec2 p){ vec2 i = floor(p), f = fract(p); vec2 u = f * f * (3.0 - 2.0 * f);',
        '  return mix(mix(h21(i), h21(i + vec2(1.0, 0.0)), u.x), mix(h21(i + vec2(0.0, 1.0)), h21(i + vec2(1.0, 1.0)), u.x), u.y); }',
        'float fbmM(vec2 p){ float s = 0.0, a = 0.5; for (int i = 0; i < MICRO_OCT; i++) { s += a * vn(p); p = p * 2.07 + vec2(11.3, 7.7); a *= 0.5; } return s / (1.0 - 1.0 / pow(2.0, float(MICRO_OCT))); }',
        '#if CLOUD_LAYERS > 0',
        'float fbmC(vec2 p){ float s = 0.0, a = 0.5; for (int i = 0; i < CLOUD_LAYERS; i++) { s += a * vn(p); p = p * 2.03 + vec2(5.1, 1.7); a *= 0.5; } return s / (1.0 - 1.0 / pow(2.0, float(CLOUD_LAYERS))); }',
        '#endif',
        '// 共享：程序化天空（水下只取朝上方向 d.y>0；天顶/地平线渐变 + 太阳米氏光晕/日盘 + 程序化云层）',
        'vec3 getSkyColor(vec3 d){',
        '  d = normalize(d);',
        '  float y = clamp(d.y, 0.0, 1.0);',
        '  vec3 col = mix(vec3(0.200, 0.450, 0.560), vec3(0.024, 0.155, 0.360), pow(y, 0.50));',
        '  float mu = max(dot(d, uSun), 0.0);',
        '  col += vec3(1.00, 0.74, 0.46) * pow(mu, 6.0) * 0.22;',
        '  col += vec3(1.00, 0.84, 0.58) * pow(mu, 64.0) * 0.55;',
        '  col += vec3(2.60, 2.35, 1.75) * smoothstep(0.99930, 0.99978, mu);',
        '#if CLOUD_LAYERS > 0',
        '  vec2 cp = d.xz / max(d.y, 0.06) * 0.9 + vec2(uTime * 0.010, uTime * 0.006);',
        '  float c = fbmC(cp);',
        '  float cov = smoothstep(0.50, 0.76, c) * smoothstep(0.0, 0.14, d.y) * uCloudAmt;',
        '  vec3 cc = mix(vec3(0.58, 0.66, 0.72), vec3(0.28, 0.40, 0.52), smoothstep(0.55, 0.92, c));',
        '  col = mix(col, cc, cov * 0.55);',
        '#endif',
        '  return col;',
        '}',
        '// 三层滚动 FBM 中心差分微观法线梯度（exp(-dist*0.011) 距离衰减）',
        'vec2 microGrad(vec2 p, float t, float dist){',
        '  vec2 g = vec2(0.0);',
        '  const float e = 0.12;',
        '  {',
        '    vec2 q = p * 0.085 + vec2(t * 0.030, t * 0.016);',
        '    float h0 = fbmM(q), hx = fbmM(q + vec2(e, 0.0)), hz = fbmM(q + vec2(0.0, e));',
        '    g += vec2(hx - h0, hz - h0) * (0.085 / e);',
        '  }',
        '#if MICRO_LAYERS > 1',
        '  {',
        '    vec2 q = p * 0.31 + vec2(-t * 0.052 + 3.7, t * 0.041 - 2.1);',
        '    float h0 = fbmM(q), hx = fbmM(q + vec2(e, 0.0)), hz = fbmM(q + vec2(0.0, e));',
        '    g += vec2(hx - h0, hz - h0) * (0.31 / e) * 0.50;',
        '  }',
        '#endif',
        '#if MICRO_LAYERS > 2',
        '  {',
        '    vec2 q = p * 0.95 + vec2(t * 0.085 + 1.3, -t * 0.072 + 4.9);',
        '    float h0 = fbmM(q), hx = fbmM(q + vec2(e, 0.0)), hz = fbmM(q + vec2(0.0, e));',
        '    g += vec2(hx - h0, hz - h0) * (0.95 / e) * 0.24;',
        '  }',
        '#endif',
        '  return g * exp(-dist * 0.011);',
        '}',
        'float ggxD(float NoH, float a2){ float d = NoH * NoH * (a2 - 1.0) + 1.0; return a2 / (3.14159 * d * d + 1e-5); }',
        'void main(){',
        '  vec2 p = vW.xz;',
        '  // 0) Gerstner 逆映射（3 次不动点迭代）：顶点位移把基准点 q 推到 q+D(q)=p（片段拿到的是位移后的世界 xz），',
        '  //    反解 q：q0 = p，q_{n+1} = p − D(q_n)，D(q) = Σ dir·Q·A·cos(phase(q))（与顶点着色器同参）。',
        '  //    Σ Q·k·A = 0.70 < 1 → 迭代收敛（|Δq| 每轮约 ×0.7）；实测 3 次后残余 max 0.41 m / mean 0.02 m（0 次即位移后 xz：max 7.3 m / mean 2.5 m）。',
        '  vec2 q = p;',
        '  for (int it = 0; it < 3; it++) {',
        '    vec2 dq = vec2(0.0);',
        '    for (int i = 0; i < 6; i++) {',
        '      vec4 a = uWA[i]; vec4 f = uWF[i];',
        '      float ph = f.x * dot(a.xy, q) - f.y * uTime + f.z;',
        '      dq += a.xy * (a.w * a.z * cos(ph));',
        '    }',
        '    q = p - dq;',
        '  }',
        '  // 1) 宏波浪解析切线/副法线（6 波与顶点位移同参；相位取逆映射后的基准点 q，片段求值，法线不随网格分辨率变粗）',
        '  float h = 0.0;',
        '  float jxx = 1.0, jzz = 1.0, jxz = 0.0, hyx = 0.0, hyz = 0.0;',
        '  for (int i = 0; i < 6; i++) {',
        '    vec4 a = uWA[i]; vec4 f = uWF[i];',
        '    float ph = f.x * dot(a.xy, q) - f.y * uTime + f.z;',
        '    float s = sin(ph), c = cos(ph);',
        '    float ka = f.x * a.z, qka = a.w * ka;',
        '    h += a.z * s;',
        '    hyx += ka * a.x * c; hyz += ka * a.y * c;',
        '    jxx -= qka * a.x * a.x * s; jzz -= qka * a.y * a.y * s; jxz -= qka * a.x * a.y * s;',
        '  }',
        '  vec3 T = vec3(jxx, hyx, jxz), B = vec3(jxz, hyz, jzz);',
        '  // 2) 微观涟漪法线（以高度梯度叠加到切线/副法线上）',
        '  float dist = distance(cameraPosition, vW);',
        '  vec2 mg = microGrad(p, uTime, dist) * uMicroAmp;',
        '  T.y += mg.x; B.y += mg.y;',
        '  vec3 N = normalize(cross(B, T));',
        '  // 3) 从水下看：折射（Snell 窗）/ 全反射 + 真实菲涅尔（F0≈0.02）',
        '  vec3 V = normalize(cameraPosition - vW);       // 表面 → 相机（水下，朝下）',
        '  vec3 nD = -N;',
        '  float cosI = clamp(dot(nD, V), 0.0, 1.0);',
        '  float eta = 1.333;',
        '  float sinT2 = eta * eta * (1.0 - cosI * cosI);',
        '  float F = 1.0; vec3 refr = vec3(0.0, 1.0, 0.0);',
        '  if (sinT2 < 1.0) {',
        '    float cosT = sqrt(1.0 - sinT2);',
        '    float rs = (eta * cosI - cosT) / (eta * cosI + cosT);',
        '    float rp = (cosI - eta * cosT) / (cosI + eta * cosT);',
        '    F = 0.5 * (rs * rs + rp * rp);',
        '    refr = refract(-V, nD, eta);                 // 进入空气后的方向',
        '  }',
        '  vec3 skyC = getSkyColor(refr);                 // Snell 窗里透出的天空（含云/日盘）',
        '  vec3 R = reflect(-V, N);                       // 全反射：反射回水下的方向',
        '  float side = clamp(1.0 - abs(R.y), 0.0, 1.0);',
        '  vec3 reflC = mix(uDeepDark, uDeepSide, side * side);',
        '  vec3 col = mix(skyC, reflC, F);',
        '  float win = 1.0 - smoothstep(0.35, 0.95, F);   // Snell 窗内（折射透出天空）',
        '  // 4) 波峰次表面散射（翡翠绿透光）+ 浪尖白沫（从下方看）',
        '  float hN = h / uAmpSum;',
        '  float crest = smoothstep(0.40, 0.95, hN);',
        '  float toward = pow(clamp(dot(-V, uSun), 0.0, 1.0), 1.5);',
        '  col += uSssCol * (crest * crest * (0.40 + 0.60 * toward) * (0.90 + 0.20 * uSurge) * (0.35 + 0.65 * win));',
        '  vec2 fp = p * 0.22 + vec2(uTime * 0.030, -uTime * 0.018);',
        '  float fn = fbmM(fp);',
        '  float fn2 = vn(p * 1.30 - vec2(uTime * 0.050, uTime * 0.030));',
        '  float foam = smoothstep(0.55, 0.92, hN) * smoothstep(0.52, 0.74, fn * 0.72 + fn2 * 0.28 + 0.10 * hN);',
        '  foam *= (0.75 + 0.25 * uSurge);',
        '  col = mix(col, uFoamCol * (0.72 + 0.50 * fn), foam * 0.46);',
        '  // 5) 太阳高光：GGX 双高光（宽瓣粗糙度随距离增粗防闪烁），只在 Snell 窗内、受菲涅尔调制',
        '  vec3 H = normalize(V + uSun);',
        '  float NoH = max(dot(N, H), 0.0);',
        '  float rough = mix(0.045, 0.22, clamp(dist / 140.0, 0.0, 1.0));',
        '  float D1 = ggxD(NoH, pow(rough * rough, 2.0));',
        '  float rb = rough * 2.8;',
        '  float D2 = ggxD(NoH, pow(rb * rb, 2.0));',
        '  float spec = min((D1 * 0.55 + D2 * 0.10) * F, 1.6) * 0.22 * win;',
        '  col += uSunCol * spec;',
        '  // 6) 远景轻微预混水体色（深度雾/低饱和由 post 的 uFogCol 完成）',
        '  col = mix(col, uDeepSide * 0.9, smoothstep(90.0, 260.0, dist) * 0.25);',
        '  gl_FragColor = vec4(max(col, 0.0), 0.94 * uFade);',
        '  #include <tonemapping_fragment>',
        '  #include <colorspace_fragment>',
        '}'
      ].join('\n')
    });
    const surf = new THREE.Mesh(makeSurfGeo(quality.grid), surfMat);
    surf.position.y = SY; surf.frustumCulled = false; surf.renderOrder = 5;
    group.add(surf);

    // ---- 体积光柱（加色面片）—— w5「光柱真的看得见」：
    //   · 近玩家 3 条 45° 大斜束（reef 常规第三人称机位正前方，自水面斜射到沙面，落点各 1 枚柔光斑）
    //   · 2 条宽光幕（顶光帘）+ 沉船区 3 条斜束 + 环散布 14 条
    //   · 斜束平面由「落沙点 (tx,tz) + 倾角 tilt」反算：高 h=(SY−沙面)/cos(tilt)，顶端贴水面、底端贴沙面
    //   · 光斑 pool 贴沙面（顶点按 seabedY 起伏），与光柱同 renderOrder=4 → 画质档 / 开关探针一起裁
    //   · 亮度靠「分宽窄多束」叠加（单束屏幕内 a≈0.03–0.11），不发白
    function makeShaftMat(phase, tint, power, isWide) {
      return new THREE.ShaderMaterial({
        transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide, fog: false,
        uniforms: { uTime: uTime, uPhase: { value: phase }, uPower: { value: power }, uCrest: { value: 0.5 }, uWide: { value: isWide ? 1 : 0 }, uColor: { value: new THREE.Color(tint) } },
        vertexShader: 'varying vec2 vUv; varying float vFade; void main(){ vUv = uv; vec4 mv = modelViewMatrix * vec4(position, 1.0); float d = -mv.z; vFade = (1.0 - smoothstep(60.0, 230.0, d)) * smoothstep(0.8, 4.5, d); gl_Position = projectionMatrix * mv; }',
        fragmentShader: [
          'varying vec2 vUv; varying float vFade; uniform float uTime, uPhase, uPower, uCrest, uWide; uniform vec3 uColor;',
          'void main(){',
          '  // 斜束面片很大且近端贴近视锥：插值出来的 uv 会略微越界（vUv.y<0），pow(负数, 0.62) 在 Metal 上是 NaN，',
          '  // NaN 经加色混合写进 HDR 目标后把后处理污染成 1px 黑色斜线 —— 先在入口把 uv 夹回 [0,1]',
          '  float ux = clamp(vUv.x, 0.0, 1.0), uy = clamp(vUv.y, 0.0, 1.0);',
          '  float t = uTime;',
          '  float x = ux - 0.5;',
          '  // 水流推动的缓慢摆动：两个频率叠加，随高度略有相位差；宽光幕摆得更慢（低频）',
          '  float swK = (0.75 + 0.5 * uCrest) * mix(1.0, 0.55, uWide);',
          '  float sway = (0.085 * sin(t * mix(0.16, 0.07, uWide) + uPhase + uy * 3.0) + 0.040 * sin(t * mix(0.27, 0.11, uWide) + uPhase * 1.7 + uy * 5.8)) * swK;',
          '  float xx = x + sway * (0.35 + 0.65 * uy);',
          '  // 宽而柔的外层光幕（大范围柔边，低强度）',
          '  float wide = (1.0 - smoothstep(0.02, mix(0.50, 0.58, uWide), abs(xx))) * mix(0.26, 0.20, uWide);',
          '  // 主束：宽高斯（宽光幕更平更柔，像一整片从水面垂下的光帘）',
          '  float bx = xx - 0.055 * sin(t * 0.13 + uPhase * 0.6);',
          '  float mid = exp(-bx * bx * mix(6.0, 3.0, uWide)) * mix(0.52, 0.36, uWide);',
          '  float s = wide + mid;',
          '  // 沿光束：顶部（水面）柔边后最亮，向下缓慢衰减一直到海底（uv.y=1 水面 / 0 海底），不再在半空断掉',
          '  float topSoft = 1.0 - smoothstep(0.975, 1.0, uy);',
          '  float along = smoothstep(0.0, 0.030, uy) * topSoft * (0.32 + 0.68 * pow(uy, 0.62));',
          '  float shimmer = 0.84 + 0.16 * sin(t * mix(0.8, 0.30, uWide) + uPhase + uy * 7.0 + x * mix(9.0, 3.5, uWide) + uCrest * 1.6);',
          '  float breathe = 0.65 + 0.35 * sin(t * mix(0.19, 0.10, uWide) + uPhase * 2.6);',
          '  float a = s * along * shimmer * breathe * vFade * uPower * 0.30;',
          '  // 越靠近水面越偏暖（浅金），深处保持青蓝；波峰活跃时顶部略暖',
          '  vec3 col = mix(uColor, vec3(1.0, 0.94, 0.80), (0.18 + 0.14 * uCrest) * smoothstep(0.28, 0.96, uy));',
          '  gl_FragColor = vec4(col, a);   // w4：加色混合按 col·a 线性叠加（旧写法 col*a 的 alpha 又被乘一次，弱束几乎看不见）',
          '}'
        ].join('\n')
      });
    }
    // 落沙光斑（pool）：贴沙面的加色柔光圆盘（w5 新增；与光柱同组、同 renderOrder）
    function makePoolMat(phase, tint, power) {
      return new THREE.ShaderMaterial({
        transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide, fog: false,
        uniforms: { uTime: uTime, uPhase: { value: phase }, uPower: { value: power }, uColor: { value: new THREE.Color(tint) } },
        vertexShader: 'varying vec2 vUv; varying float vFade; void main(){ vUv = uv; vec4 mv = modelViewMatrix * vec4(position, 1.0); float d = -mv.z; vFade = (1.0 - smoothstep(64.0, 200.0, d)) * smoothstep(1.0, 4.5, d); gl_Position = projectionMatrix * mv; }',
        fragmentShader: [
          'varying vec2 vUv; varying float vFade; uniform float uTime, uPhase, uPower; uniform vec3 uColor;',
          'void main(){',
          '  vec2 q = (vUv - 0.5) * 2.0;',
          '  float r = length(q);',
          '  float core = exp(-r * r * 3.6);',
          '  float halo = (1.0 - smoothstep(0.08, 1.0, r)) * 0.34;',
          '  float sh = 0.80 + 0.20 * sin(uTime * 0.85 + uPhase + r * 6.0 + q.x * 2.6);',
          '  float a = (core + halo) * sh * vFade * uPower * 0.30;',
          '  vec3 col = mix(uColor, vec3(1.0, 0.95, 0.80), 0.34);',
          '  gl_FragColor = vec4(col, a);',
          '}'
        ].join('\n')
      });
    }
    function makePoolGeo(r, x, z) {
      const g = new THREE.PlaneGeometry(r * 2, r * 2, 8, 8);
      g.rotateX(-Math.PI / 2);
      const pos = g.attributes.position, y0 = SAND(x, z);
      for (let i = 0; i < pos.count; i++) pos.setY(i, SAND(x + pos.getX(i), z + pos.getZ(i)) - y0);
      return g;
    }

    const shafts = [];
    const SAND = (typeof opts.seabedY === 'function') ? opts.seabedY : function (x, z) { return SY - 37.0; };
    const H = 44;                               // 竖直光柱长度：水面 SY → SY-44（穿过海底被深度裁掉，视觉上一直落到沙面）
    const SY_MID = SY - H * 0.5;
    const DEFS = [];
    // 0-2) 近玩家 45° 大斜束（tx/tz=落沙点，tilt=平面内倾角 rad，pool=落点光斑半径 m）
    //   reef 常规机位（yaw −π/2 朝 +X）：tilt>0 → 画面右上斜向左下；tilt<0 → 左上斜向右下
    // v10：落沙点整体前移 —— 开局俯仰 0.30 时近处沙地落在画面下缘之外（x<~10 看不到），
    //      前移后 3 条 hero 斜束的落点光斑都落在开局可见的前方沙地（桌面 x 16~18 / 手机 x 12~16）；
    //      w5 reef 常规机位（0,−5 朝 +X）仍收在画面中央（见 shots2/v10_report.md 逐条审计）
    if (MOBILE) {
      DEFS.push({ tx: 12.0, tz: -4.0, tilt: -0.20, w: 5.4, pw: 0.58, tint: 0xd9f8e2, ry: Math.PI / 2 + 0.05, hero: 1, pool: 2.2 });
      DEFS.push({ tx: 16.0, tz: -2.0, tilt: 0.16, w: 6.4, pw: 0.52, tint: 0xbef2f6, ry: Math.PI / 2 - 0.04, hero: 1, pool: 2.0 });
      DEFS.push({ tx: 12.0, tz: 2.0, tilt: -0.22, w: 5.4, pw: 0.62, tint: 0xb0eef4, ry: Math.PI / 2 - 0.06, hero: 1, pool: 2.0 });
    } else {
      DEFS.push({ tx: 16.0, tz: -6.0, tilt: 0.62, w: 7.8, pw: 0.50, tint: 0xd9f8e2, ry: Math.PI / 2 + 0.16, hero: 1, pool: 3.1 });
      DEFS.push({ tx: 18.0, tz: -2.0, tilt: -0.54, w: 6.6, pw: 0.48, tint: 0xbef2f6, ry: Math.PI / 2 - 0.14, hero: 1, pool: 2.9 });
      DEFS.push({ tx: 16.0, tz: 8.0, tilt: 0.42, w: 6.8, pw: 0.68, tint: 0xb0eef4, ry: Math.PI / 2 + 0.24, hero: 1, pool: 2.5 });
    }
    // 3-4) 更宽的顶光幕（低频 shimmer，像整片从水面垂下的光帘）：桌面 2 条，手机 1 条（控 overdraw）
    DEFS.push({ x: 17.0, z: -7.0, w: MOBILE ? 20.0 : 26.0, pw: MOBILE ? 0.60 : 0.62, tint: 0x8fdaf0, wide: 1, ry: Math.PI / 2 - 0.12, tiltZ: -0.05 });
    if (!MOBILE) DEFS.push({ x: 11.0, z: -17.0, w: 22.0, pw: 0.54, tint: 0x80d2ee, wide: 1, ry: Math.PI / 2 + 0.42, tiltZ: 0.04 });
    // 5-7) 沉船区（(29,45) 附近，沉船机位可见）：桌面 3 条 / 手机 2 条，也改成斜束 + 落点光斑
    DEFS.push({ tx: 28.6, tz: 48.4, tilt: -0.34, w: 8.0, pw: 0.52, tint: 0x9ee4e4, ry: 0.84, pool: 2.6 });
    DEFS.push({ tx: 33.0, tz: 46.0, tilt: 0.22, w: 9.0, pw: 0.52, tint: 0x8fe0ec, ry: 0.84, pool: 2.4 });   // w5：船壳破口可见的沙地（raycast 探针选址）
    if (!MOBILE) DEFS.push({ tx: 31.0, tz: 47.5, tilt: -0.18, w: 7.0, pw: 0.46, tint: 0xb6eef0, ry: 0.84, pool: 2.0 });
    // 8+) 核心礁盘环散布（原 18 根的分布，宽度 ×1.25、功率略降以控总量）
    const N_RING = MOBILE ? 5 : 14;
    for (let i = 0; i < N_RING; i++) {
      const cls = i % 3;
      const w = (cls === 0 ? 12 + (i % 4) * 3.2 : cls === 1 ? 7.5 + (i % 3) * 2.0 : 4.0 + (i % 3) * 1.5) * 1.25;
      const pw = cls === 0 ? 0.15 : cls === 1 ? 0.20 : 0.23;
      const tint = cls === 0 ? 0x7fd6ea : cls === 1 ? 0xa4e4e0 : 0xc6ecdc;
      const a = (i / N_RING) * Math.PI * 2 + 0.9, r = 9 + (i * 7.3) % 44;
      DEFS.push({ x: Math.cos(a) * r, z: Math.sin(a) * r - 6, w: w, pw: pw, tint: tint, wide: 0, ry: -a + Math.PI / 2 + (i % 2 ? 0.35 : -0.3), tiltZ: 0 });
    }
    const N_SH = DEFS.length;                   // 子节点合计：桌面 28（3 斜束+2 宽幕+3 沉船斜束+14 环+6 光斑）/ 手机 16（3 斜束+1 宽幕+2 沉船+5 环+5 光斑）
    for (let i = 0; i < N_SH; i++) {
      const d = DEFS[i];
      let h = H, px = d.x, pz = d.z, py = SY_MID;
      if (d.tx !== undefined) {                 // 斜束：顶端贴水面、底端贴沙面
        const sand = SAND(d.tx, d.tz), tl = d.tilt || 0;
        h = Math.max(10, (SY - sand) / Math.max(0.35, Math.cos(tl)));
        px = d.tx - h * 0.5 * Math.sin(tl) * Math.cos(d.ry);
        pz = d.tz + h * 0.5 * Math.sin(tl) * Math.sin(d.ry);
        py = SY - h * 0.5 * Math.cos(tl);
      }
      const mat = makeShaftMat(i * 0.618, d.tint, d.pw, d.wide);
      const m = new THREE.Mesh(new THREE.PlaneGeometry(d.w, h), mat);
      m.position.set(px, py, pz);
      m.rotation.y = d.ry; const rz = d.tiltZ || d.tilt || 0; if (rz) m.rotation.z = rz;
      m.userData.baseYaw = m.rotation.y; m.userData.basePower = d.pw; m.userData.hero = d.hero || 0;
      m.frustumCulled = false; m.renderOrder = 4;
      group.add(m); shafts.push(m);
      if (d.pool) {                             // 落沙光斑（与光柱同 renderOrder → 探针/画质档一起裁）
        const pm = new THREE.Mesh(makePoolGeo(d.pool, d.tx, d.tz), makePoolMat(i * 0.77 + 0.3, d.tint, d.pw * (MOBILE ? 0.70 : 0.86)));
        pm.position.set(d.tx, SAND(d.tx, d.tz) + (MOBILE ? 0.72 : 0.50), d.tz);   // v10：抬高 0.10→0.50/0.72（沙地网格比解析 seabedY 粗，手机仅 3.6×6.5m/格，会把光斑埋进沙里）
        pm.frustumCulled = false; pm.renderOrder = 4;
        pm.userData.pool = 1; pm.userData.basePower = d.pw * (MOBILE ? 0.70 : 0.86);
        group.add(pm); shafts.push(pm);
      }
    }
    scene.add(group);

    function info() {
      return { tier: quality.tier, grid: quality.grid, micro: quality.micro, cloud: quality.cloud, vertices: (quality.grid + 1) * (quality.grid + 1), plane: PLANE, mobile: MOBILE };
    }
    function setQuality(tier, w) {
      const q = resolveQuality(tier, w);
      if (q.grid !== quality.grid) { const g = makeSurfGeo(q.grid); surf.geometry.dispose(); surf.geometry = g; }
      let re = false;
      if (q.micro !== quality.micro) { surfMat.defines.MICRO_LAYERS = q.micro; re = true; }
      if (q.cloud !== quality.cloud) { surfMat.defines.CLOUD_LAYERS = q.cloud; re = true; }
      if (re) surfMat.needsUpdate = true;
      quality = q;
      return info();
    }

    return {
      group: group, sun: SUN, info: info, setQuality: setQuality,
      update: function (t, camera) {
        uTime.value = t;
        // 相机不出水面：高过水面时水面双面面片会铺满整屏亮白；同时贴水面时把水面淡出
        var cy = camera ? camera.position.y : SY - 5;
        if (camera && cy > SY - 0.9) { camera.position.y = SY - 0.9; cy = SY - 0.9; }
        var st = Math.max(0, Math.min(1, (cy - (SY - 2.0)) / ((SY - 0.45) - (SY - 2.0))));
        var fade = 1 - st * st * (3 - 2 * st);
        surfMat.uniforms.uFade.value = fade;
        surf.visible = fade > 0.004;
        // 水面波峰/涨落驱动：全局涌动系数 → 水面 SSS/白沫/云层微动；每根光柱按所在位置波高 + 噪声调制亮度/摆动
        var surge = 0.5 + 0.5 * Math.sin(t * 0.23 + 0.7);
        surfMat.uniforms.uSurge.value = surge;
        surfMat.uniforms.uCloudAmt.value = 0.85 + 0.25 * surge;
        for (var i = 0; i < shafts.length; i++) {
          var s = shafts[i], ph = i * 0.618;
          if (s.userData.pool) {                                            // 落沙光斑：随波峰缓慢呼吸，不摆动
            var pa = 0.76 + 0.20 * Math.sin(t * 0.55 + i * 1.9) + 0.10 * Math.sin(t * 0.21 + i * 0.7);
            s.material.uniforms.uPower.value = (s.userData.basePower || 0.5) * pa;
            continue;
          }
          var hv = waveHeightAt(s.position.x, s.position.z, t);            // -1..1（与顶点位移同一组 Gerstner 参数）
          var crest01 = 0.5 + 0.5 * hv;
          var nz = 0.5 + 0.5 * Math.sin(t * 0.11 * (1 + (i % 3) * 0.17) + i * 1.7);
          var act = 0.65 * crest01 + 0.35 * nz;                            // 0..1，均值≈0.5
          s.rotation.y = s.userData.baseYaw + Math.sin(t * 0.07 + i) * 0.22 * (0.7 + 0.6 * hv);
          s.material.uniforms.uPower.value = (s.userData.basePower || 0.8) * (0.74 + 0.37 * act);   // 均值 0.925 = 基线幅度；v9 按各自档位基准功率加权
          s.material.uniforms.uCrest.value = act;
        }
      }
    };
  };
})();
