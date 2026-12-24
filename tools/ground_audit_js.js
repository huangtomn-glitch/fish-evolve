/* ground_audit_js.js —— 严格贴地审计（WORLD-012）：每个珊瑚/海葵/管海绵/海草实例的「底部 9 点」对真实沙面
 *
 * 口径（比 c4 的中心点 bbox 判定更严）：
 *   · 取几何「底部圆周」：本地顶点中 y <= minY + band 的底部环（band = max(0.012, 3% 高度)），
 *     环心 = 这些顶点 xz 包围盒中心，R = 环上顶点到环心的最大水平距离；
 *   · 9 个本地采样点 = 环心 + 8 方位（每 45°）圆周点，全部乘以实例世界矩阵（含倾斜 / 非均匀缩放 / rotY）→ 世界点；
 *   · gap_i = worldY_i − E.env.seabedY(worldX_i, worldZ_i)；maxGap = max(gap_i)（>0.06m 记悬浮）；
 *   · 分类：glb 珊瑚（staghorn/brain/seafan/table）/ flora InstancedMesh（coral.* 与 kelp）/ v10 前景环带（'fg'，单列）。
 * 返回 JSON 字符串。cfg: { gap: 0.06, all: false }
 */
(async () => {
  const E = window.__evo, sleep = (ms) => new Promise(r => setTimeout(r, ms));
  const cfg = window.__groundCfg || {};
  const TH = cfg.gap !== undefined ? cfg.gap : 0.06;
  if (!E.game.started) { E.startGame(); await sleep(500); }
  const sb = (x, z) => E.env.seabedY(x, z);
  const out = { errors: [], sand: {}, summary: {}, list: [], worst: [], total: 0, float: 0 };

  // 沙面基准自检：射线 vs env.seabedY（与 c4 同口径，防基准漂移）
  {
    let sand = null;
    E.scene.traverse(o => {
      if (sand || !o.isMesh || o.isInstancedMesh || !o.geometry || !o.geometry.attributes || !o.geometry.attributes.position) return;
      if (o.parent && o.parent.name === 'reefwater') return;
      if (o.geometry.attributes.position.count < 3000) return;
      if (!o.geometry.boundingBox) o.geometry.computeBoundingBox();
      const bb = o.geometry.boundingBox;
      if (bb.max.y < 0 && bb.max.x - bb.min.x > 300 && bb.max.z - bb.min.z > 200) sand = o;
    });
    const rc = new THREE.Raycaster(), down = new THREE.Vector3(0, -1, 0);
    let maxd = 0, n = 0;
    for (let i = 0; i < 60; i++) {
      const x = ((i * 37.7) % 320) - 160, z = ((i * 53.1) % 230) - 115;
      rc.set(new THREE.Vector3(x, 20, z), down);
      const h = sand ? rc.intersectObject(sand, false) : [];
      if (!h.length) continue;
      const d = Math.abs(sb(x, z) - h[0].point.y); if (d > maxd) maxd = d; n++;
    }
    out.sand = { n: n, maxDiff: +maxd.toFixed(4), hasSampler: typeof window.__sandY === 'function' };
  }

  const _v = new THREE.Vector3(), _m = new THREE.Matrix4(), _im = new THREE.Matrix4();
  // ---- 本地底部圆环：输入 flat 顶点数组（本地坐标）→ { cx, y0, cz, R, h, n }
  function ringOfFlat(flat) {
    const n = flat.length / 3 | 0;
    let y0 = 1e9, y1 = -1e9;
    for (let i = 0; i < n; i++) { const y = flat[i * 3 + 1]; if (y < y0) y0 = y; if (y > y1) y1 = y; }
    const band = Math.max(0.012, 0.03 * (y1 - y0));
    const yb = y0 + band;
    let x0 = 1e9, x1 = -1e9, z0 = 1e9, z1 = -1e9, cnt = 0;
    for (let i = 0; i < n; i++) {
      if (flat[i * 3 + 1] > yb) continue;
      const x = flat[i * 3], z = flat[i * 3 + 2];
      if (x < x0) x0 = x; if (x > x1) x1 = x; if (z < z0) z0 = z; if (z > z1) z1 = z; cnt++;
    }
    const cx = (x0 + x1) / 2, cz = (z0 + z1) / 2;
    let R = 0;
    for (let i = 0; i < n; i++) {
      if (flat[i * 3 + 1] > yb) continue;
      const d = Math.hypot(flat[i * 3] - cx, flat[i * 3 + 2] - cz); if (d > R) R = d;
    }
    return { cx: cx, y0: y0, cz: cz, R: R, h: y1 - y0, n: cnt, band: band };
  }
  const ringCache = new Map();
  function ringOfGeo(geo) {
    let r = ringCache.get(geo);
    if (r) return r;
    const pa = geo.attributes.position, n = pa.count, flat = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) { flat[i * 3] = pa.getX(i); flat[i * 3 + 1] = pa.getY(i); flat[i * 3 + 2] = pa.getZ(i); }
    r = ringOfFlat(flat); ringCache.set(geo, r);
    return r;
  }
  function flatOfWrap(wrap) {       // wrap 本地空间（含 glb 内部节点变换，去掉 wrap 自身世界矩阵）
    wrap.updateMatrixWorld(true);
    const inv = new THREE.Matrix4().copy(wrap.matrixWorld).invert();
    const arr = [];
    wrap.traverse(o => {
      if (!o.isMesh || !o.geometry || !o.geometry.attributes || !o.geometry.attributes.position) return;
      const pa = o.geometry.attributes.position;
      const m = new THREE.Matrix4().multiplyMatrices(inv, o.matrixWorld);
      for (let i = 0; i < pa.count; i++) { _v.fromBufferAttribute(pa, i).applyMatrix4(m); arr.push(_v.x, _v.y, _v.z); }
    });
    return new Float32Array(arr);
  }
  const by = {};       // cat -> { n, float, maxGap, minGap, maxSink }
  function addCat(cat) { return by[cat] || (by[cat] = { n: 0, float: 0, maxGap: -1e9, minGap: 1e9 }); }
  function evalInstance(cat, kind, zone, ring, mw, px, py, pz) {
    let maxGap = -1e9, minGap = 1e9, cGap = 0, maxDir = 0;
    for (let k = 0; k < 9; k++) {
      const a = (k - 1) * Math.PI / 4;
      const lx = ring.cx + (k ? Math.cos(a) * ring.R : 0);
      const lz = ring.cz + (k ? Math.sin(a) * ring.R : 0);
      _v.set(lx, ring.y0, lz).applyMatrix4(mw);
      const g = _v.y - sb(_v.x, _v.z);
      if (g > maxGap) { maxGap = g; maxDir = k; }
      if (g < minGap) minGap = g;
      if (k === 0) cGap = g;
    }
    const s = addCat(cat); s.n++;
    if (maxGap > s.maxGap) s.maxGap = maxGap;
    if (minGap < s.minGap) s.minGap = minGap;
    out.total++;
    const rec = {
      cat: cat, kind: kind, zone: zone, x: +px.toFixed(2), y: +py.toFixed(2), z: +pz.toFixed(2),
      R: +ring.R.toFixed(3), maxGap: +maxGap.toFixed(3), centerGap: +cGap.toFixed(3), minGap: +minGap.toFixed(3),
      dir: maxDir, float: maxGap > TH,
    };
    if (maxGap > TH) { out.float++; s.float++; if (out.list.length < 400) out.list.push(rec); }
    if (cfg.all) (out.all || (out.all = [])).push(rec);
    if (out.worst.length < 25 || maxGap > out.worst[out.worst.length - 1].maxGap) {
      out.worst.push(rec); out.worst.sort((a, b) => b.maxGap - a.maxGap); if (out.worst.length > 25) out.worst.pop();
    }
    return rec;
  }

  // ---------- 1) flora InstancedMesh：coral.* / kelp（含 v10 前景环带 'fg' 单列） ----------
  E.scene.traverse(o => {
    const mn = (o.material && o.material.name) || '';
    if (!o.isInstancedMesh || !o.count) return;
    let kind = '';
    if (mn === 'flora_kelp') kind = 'kelp';
    else if (/^flora_coral_/.test(mn)) kind = mn.slice(12);
    if (!kind) return;
    o.updateWorldMatrix(true, false);
    const ring = ringOfGeo(o.geometry);
    const fg = new Set((o.userData && o.userData.fgIdx) || []);
    const zone = (o.userData && o.userData.zone);
    for (let i = 0; i < o.count; i++) {
      o.getMatrixAt(i, _im);
      if (Math.abs(_im.elements[0]) + Math.abs(_im.elements[5]) + Math.abs(_im.elements[10]) < 0.05) continue;   // 隐藏低模石
      _m.multiplyMatrices(o.matrixWorld, _im);
      const isFg = fg.has(i);
      const cat = (isFg ? 'fg:' : 'flora:') + (kind === 'kelp' ? 'kelp' : 'coral.' + kind);
      evalInstance(cat, kind, zone, ring, _m, _im.elements[12], _im.elements[13], _im.elements[14]);
    }
  });

  // ---------- 2) glb 珊瑚（staghorn/brain/seafan/table）：wrap 本地底部环 → wrap.matrixWorld ----------
  const GLB_KINDS = { staghorn: 1, brain: 1, seafan: 1, table: 1 };
  E.scene.traverse(o => {
    if (o.isInstancedMesh || !(o.userData && GLB_KINDS[o.userData.envGlb])) return;
    if (o.name && o.name.indexOf('envglb_') !== 0) return;
    o.updateMatrixWorld(true);
    const flat = flatOfWrap(o);
    const ring = ringOfFlat(flat);
    const k = o.userData.envGlb;
    evalInstance('glb:' + k, k, o.userData.zone, ring, o.matrixWorld, o.position.x, o.position.y, o.position.z);
  });

  for (const k in by) {
    const s = by[k];
    s.maxGap = +s.maxGap.toFixed(3); s.minGap = +s.minGap.toFixed(3);
  }
  out.summary = by;
  out.seat = (window.__envGlb && window.__envGlb.seat) ? window.__envGlb.seat : null;   // zones 摆放期 seatY 统计（adj/maxSink/overflow）
  out.worst = out.worst.map(r => ({ cat: r.cat, zone: r.zone, x: r.x, z: r.z, R: r.R, maxGap: r.maxGap, centerGap: r.centerGap, minGap: r.minGap, dir: r.dir }));
  out.errors = (window.__errs || []).slice(0, 6);
  return JSON.stringify(out);
})()
