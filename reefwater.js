/* reefwater.js —— 水面 / 光柱（经典脚本 / 依赖全局 THREE）
   水面参考 ocean.html 的自定义海水方案，按「水下仰视」重做：
     · 6 组 Gerstner 波顶点位移 + 像素级解析切线/副法线法线（同组参数；片段 3 次不动点迭代做 Gerstner 逆映射求基准点 q，网格 48/64/96 只影响位移轮廓）
     · 三层滚动 FBM 中心差分微观法线（exp(-dist*0.011) 距离衰减；三档 1/2/3 层）
     · 共享程序化天空 getSkyColor（天顶/地平线渐变 + 太阳米氏光晕/日盘 + 云层；三档 1/2/3 层）
     · 从水下看：Snell 窗（折射率 1.333，真实菲涅尔 F0≈0.02，临界角外全反射）、波峰翡翠绿 SSS、浪尖白沫
     · GGX 双高光（粗糙度随距离增粗防闪烁，只在 Snell 窗内受菲涅尔调制）
     · 末尾 #include <tonemapping_fragment>/<colorspace_fragment>（渲染到 RT 时为空操作，最终由 post 的 ACES 吃）
   光柱：宽度/亮度沿用 v4.1 调低后的参数；每根光柱由所在位置的水面波高（同组 Gerstner 参数 CPU 求值）+ 噪声驱动涨落/摆动
   DSF.addReefWater(scene, renderer, { surfaceY, mobile, tier }) -> { group, update(t, camera), setQuality(tier, waterPreset), info() } */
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
        uDeepSide: { value: new THREE.Color(0.018, 0.085, 0.120) },
        uSssCol: { value: new THREE.Color(0.020, 0.40, 0.15) },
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

    // ---- 体积光柱（加色面片，围着核心珊瑚礁散布；亮度沿用 v4.1 调低后的参数，由所在位置水面波高涨落）
    function makeShaftMat(phase, tint, power) {
      return new THREE.ShaderMaterial({
        transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide, fog: false,
        uniforms: { uTime: uTime, uPhase: { value: phase }, uPower: { value: power }, uCrest: { value: 0.5 }, uColor: { value: new THREE.Color(tint) } },
        vertexShader: 'varying vec2 vUv; varying float vFade; void main(){ vUv = uv; vec4 mv = modelViewMatrix * vec4(position, 1.0); float d = -mv.z; vFade = (1.0 - smoothstep(26.0, 200.0, d)) * smoothstep(1.0, 9.0, d); gl_Position = projectionMatrix * mv; }',
        fragmentShader: [
          'varying vec2 vUv; varying float vFade; uniform float uTime, uPhase, uPower, uCrest; uniform vec3 uColor;',
          'void main(){',
          '  float t = uTime;',
          '  float x = vUv.x - 0.5;',
          '  // 水流推动的缓慢摆动：两个频率叠加，随高度略有相位差（uCrest = 上方水面波峰活跃度，摆动幅度随之变化）',
          '  float swK = 0.75 + 0.5 * uCrest;',
          '  float sway = (0.085 * sin(t * 0.16 + uPhase + vUv.y * 3.0) + 0.040 * sin(t * 0.27 + uPhase * 1.7 + vUv.y * 5.8)) * swK;',
          '  float xx = x + sway * (0.35 + 0.65 * vUv.y);',
          '  // 宽而柔的外层光幕（大范围柔边，低强度）',
          '  float wide = (1.0 - smoothstep(0.04, 0.50, abs(xx))) * 0.26;',
          '  // 主束：单一宽高斯（σ≈0.29 面片宽），两侧自然衰减；不再有窄亮芯',
          '  float bx = xx - 0.055 * sin(t * 0.13 + uPhase * 0.6);',
          '  float mid = exp(-bx * bx * 6.0) * 0.52;',
          '  float s = wide + mid;',
          '  // 沿光束：顶部（水面）最亮，向下渐隐散开',
          '  float along = smoothstep(0.0, 0.22, vUv.y) * (1.0 - smoothstep(0.54, 1.0, vUv.y));',
          '  float shimmer = 0.84 + 0.16 * sin(t * 0.8 + vUv.y * 7.0 + uPhase + x * 9.0 + uCrest * 1.6);',
          '  float breathe = 0.65 + 0.35 * sin(t * 0.19 + uPhase * 2.6);',
          '  float a = s * along * shimmer * breathe * vFade * uPower * 0.30;',
          '  // 越靠近水面越偏暖（v9 多加一点浅金），深处保持青蓝；波峰活跃时顶部略暖',
          '  vec3 col = mix(uColor, vec3(1.0, 0.94, 0.80), (0.16 + 0.14 * uCrest) * smoothstep(0.25, 0.95, vUv.y));',
          '  gl_FragColor = vec4(col * a, a);',
          '}'
        ].join('\n')
      });
    }
    const shafts = [];
    const N_SH = MOBILE ? 6 : 18;    // v9：光柱数量 5/14 → 6/18，分三档宽度（宽光幕 / 中束 / 窄亮芯）叠层次，总亮度不升
    const H = 30;
    for (let i = 0; i < N_SH; i++) {
      const cls = i % 3;
      const w = cls === 0 ? 12 + (i % 4) * 3.2 : cls === 1 ? 7.5 + (i % 3) * 2.0 : 4.0 + (i % 3) * 1.5;
      const pw = cls === 0 ? 0.64 : cls === 1 ? 0.80 : 0.92;
      const tint = cls === 0 ? 0x7fd6ea : cls === 1 ? 0xa4e4e0 : 0xc6ecdc;
      const mat = makeShaftMat(i * 0.618, tint, pw);
      const m = new THREE.Mesh(new THREE.PlaneGeometry(w, H), mat);
      const a = (i / N_SH) * Math.PI * 2 + 0.4, r = 9 + (i * 7.3) % 42;
      m.position.set(Math.cos(a) * r, SY - H * 0.5 + 1.0, Math.sin(a) * r - 6);
      m.rotation.y = -a + Math.PI / 2 + (i % 2 ? 0.35 : -0.3);
      m.userData.baseYaw = m.rotation.y; m.userData.basePower = pw;
      m.frustumCulled = false; m.renderOrder = 4;
      group.add(m); shafts.push(m);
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
