#!/usr/bin/env python3
"""r1_fish_m.py —— 手机 390×844 + ?lite=1（assets/fish_m 512 贴图）34 种 glb 逐条游戏内实拍 + 贴图/像素体检 + 4 列拼图。

流程（真实 index.html，走 fishSys.spawn / 游戏后处理管线）：
  1. 390×844 打开 index.html?lite=1，等 34 种 glb 到货（window.__glbReady+__glbFailed>=34，确认 __glbLite=true / base=assets/fish_m/）；
  2. startGame 后停主循环，复用 tools/s2_check.py 的 HARNESS：place(kind) 生成目标鱼 + 隐藏玩家鱼，
     相机按目标鱼体长单独居中取景（fov 40，鱼宽占屏 ~80%），逐条截图 shots2/r1_fish_m/<kind>.png（390×844）；
  3. 每条量：目标鱼可见/隐藏帧差轮廓（silhouette）；轮廓内平均 RGB、暗块占比（L<14）、饱和度、梯度/Laplacian 清晰度；
     遍历材质：贴图是否存在、贴图 image 宽高（应为 512×512）、是否有无贴图材质；
  4. 再以 ?lite=0 同尺寸同机位对拍（full 1024/2048 贴图），比较清晰度与颜色：确认 512 贴图在 390 屏上不掉档；
  5. 拼图 shots2/r1_fish_m_all.png：4 列 × 9 行，每格 390×390 中心裁切（鱼居中）→ 260×260 + 标签。

用法: python3 tools/r1_fish_m.py [--url http://127.0.0.1:8932/index.html] [--out shots2]
"""
import argparse, asyncio, base64, json, os, subprocess, sys, time, urllib.request

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.dirname(HERE)
sys.path.insert(0, HERE)
from r1_env_check import Browser  # noqa: E402
from s2_check import HARNESS, KINDS  # noqa: E402

PROBE = r"""
(function (kind) {
  const H = window.__S2, E = window.__evo, C = E.camera, f = H.target;
  // 目标鱼居中取景（393 屏：按体长定距，鱼宽占屏 ~80%）
  C.fov = 40; C.aspect = window.innerWidth / Math.max(1, window.innerHeight); C.updateProjectionMatrix();
  const halfW = Math.tan(20 * Math.PI / 180) * C.aspect;
  const d = (f.len * 0.5 / 0.80) / halfW;
  C.position.set(f.x, 2 + 0.03 * d, d); C.lookAt(f.x, 2, 0); C.updateMatrixWorld(true);
  const P = E.player; if (P && P.f && P.f.root) P.f.root.visible = false;
  // v10：env.js 的前景海带带（MeshBasicMaterial + aK/aPhase 顶点摆动，横在 z≈6~10）会挡在 r1 侧视机位（z≈8~9）前面
  //   → 部分体长（clown 8.55 / wrasse …）整条鱼被海带叶遮成 0 像素（baseline 也偶发 clown+wrasse 0）。测量时隐藏它。
  for (const o of E.scene.children) {
    if (o.isMesh && o.material && o.material.isMeshBasicMaterial && o.geometry && o.geometry.attributes && o.geometry.attributes.aK) o.visible = false;
  }
  const mk = H.sil(26);
  // 轮廓内像素统计
  const im = H._img, m = H._mask, W = im.width, Hh = im.height, dd = im.data;
  let n = 0, r = 0, g = 0, b = 0, s = 0, s2 = 0, dark = 0, bright = 0, sat = 0, grad = 0, lap = 0, lapN = 0;
  const hist = new Uint8Array(4096);
  const L = (x, y) => { const k = (y * W + x) * 4; return 0.2126 * dd[k] + 0.7152 * dd[k + 1] + 0.0722 * dd[k + 2]; };
  for (let y = 2; y < Hh - 2; y++) for (let x = 2; x < W - 2; x++) {
    const i = y * W + x; if (!m[i]) continue;
    const k = i * 4, R = dd[k], G = dd[k + 1], B = dd[k + 2], l = 0.2126 * R + 0.7152 * G + 0.0722 * B;
    n++; r += R; g += G; b += B; s += l; s2 += l * l;
    if (l < 14) dark++; if (l > 225) bright++;
    const mx = Math.max(R, G, B), mn = Math.min(R, G, B); sat += (mx - mn) / Math.max(1, mx);
    hist[((R >> 4) << 8) | ((G >> 4) << 4) | (B >> 4)]++;
    const gx = L(x + 1, y) - L(x - 1, y), gy = L(x, y + 1) - L(x, y - 1);
    grad += Math.hypot(gx, gy) * 0.5;
    const lp = 4 * l - L(x - 1, y) - L(x + 1, y) - L(x, y - 1) - L(x, y + 1); lap += lp * lp; lapN++;
  }
  let colors = 0; for (let k = 0; k < 4096; k++) if (hist[k] > 2) colors++;
  const mean = s / Math.max(1, n), sd = Math.sqrt(Math.max(0, s2 / Math.max(1, n) - mean * mean));
  // 材质 / 贴图体检
  const mats = []; let noMap = 0;
  f.root.traverse(o => {
    if (!o.isMesh && !o.isSkinnedMesh) return;
    const ms = Array.isArray(o.material) ? o.material : [o.material];
    for (const mt of ms) {
      if (!mt) continue;
      const im2 = mt.map && mt.map.image; const nm = mt.name || '';
      const tw = im2 ? (im2.width || im2.videoWidth || 0) : 0, th = im2 ? (im2.height || im2.videoHeight || 0) : 0;
      mats.push({ m: nm, map: !!mt.map, tex: tw ? [tw, th] : null, tr: !!mt.transparent, op: mt.opacity === undefined ? 1 : +mt.opacity.toFixed(2), col: mt.color ? '#' + mt.color.getHexString() : null });
      if (!mt.map && !mt.transparent && !/glow|eye/i.test(nm)) noMap++;
    }
  });
  // 可见性轮廓内是否把「玩家鱼」隐藏干净
  return JSON.stringify({
    kind: kind, len: +f.len.toFixed(2), glb: !!f.glb, bones: f.glb ? f.glb.bones.length : 0,
    sil: { px: mk.cnt, bbox: [mk.x0, mk.y0, mk.x1, mk.y1], w: mk.x1 - mk.x0, h: mk.y1 - mk.y0 },
    px: { n: n, rgb: [Math.round(r / Math.max(1, n)), Math.round(g / Math.max(1, n)), Math.round(b / Math.max(1, n))],
          meanL: +mean.toFixed(1), sdL: +sd.toFixed(1), darkFrac: +(dark / Math.max(1, n)).toFixed(3), brightFrac: +(bright / Math.max(1, n)).toFixed(3),
          sat: +(sat / Math.max(1, n)).toFixed(3), grad: +(grad / Math.max(1, n)).toFixed(2), lapVar: +(lap / Math.max(1, lapN)).toFixed(1), colors: colors },
    mats: mats, noMap: noMap,
  });
})(KIND)
"""


async def collect(url, w, h, tag, out_dir, shots_prefix, wait_total=34, timeout=90):
    b = Browser(w, h, tag)
    await b.start()
    try:
        await b.goto(url)
        t0 = time.time()
        while time.time() - t0 < timeout:
            if await b.ev(f"!!(window.__evo && window.__glbReady + window.__glbFailed >= {wait_total})") is True: break
            await asyncio.sleep(0.4)
        glb_info = json.loads(await b.ev("JSON.stringify({ ready: window.__glbReady, failed: window.__glbFailed, lite: window.__glbLite, base: window.__glbBase, src: window.__glbSrc || null, urls: (window.__glbUrls || []).slice(0, 3) })"))
        await b.ev("window.__evo.startGame()"); await asyncio.sleep(0.6)
        await b.ev(HARNESS); await asyncio.sleep(0.2)
        await b.ev("(() => { for (const id of ['hud','me','labels','vignette','hurt','flash','hint','zone-lock','mm-wrap','zoom-pad','move-pad','btn-dash','btn-stealth','fx','toast','combo-tag','hidden-tag']) { const e=document.getElementById(id); if(e) e.style.display='none'; } })()")
        rows = []
        for k in KINDS:
            r = await b.ev(f"window.__S2.place('{k}')")
            if isinstance(r, str) and r.startswith("JSERR"):
                rows.append({"kind": k, "err": r}); continue
            await b.ev("window.__S2.render()")
            res = await b.ev(PROBE.replace("KIND", json.dumps(k)))
            d = json.loads(res) if isinstance(res, str) and res.startswith("{") else {"kind": k, "err": str(res)}
            await b.ev("window.__S2.render()")
            p = os.path.join(out_dir, f"{shots_prefix}{k}.png")
            await b.shot(p)
            d["shot"] = p
            rows.append(d)
            print(" ", k, d.get("err") or (f"sil={d['sil']['px']}px rgb={d['px']['rgb']} dark={d['px']['darkFrac']} lap={d['px']['lapVar']} grad={d['px']['grad']} tex={sorted(set(tuple(m['tex']) for m in d['mats'] if m['tex']))} noMap={d['noMap']}"), flush=True)
        return {"url": url, "glb": glb_info, "rows": rows, "errs": list(b.errs)}
    finally:
        await b.close()


def compose(rows, out_path, cols=4, cell=260, crop=390):
    from PIL import Image, ImageDraw
    n = len(rows); rws = (n + cols - 1) // cols
    sheet = Image.new("RGB", (cols * cell, rws * (cell + 22)), (4, 16, 26))
    dr = ImageDraw.Draw(sheet)
    for i, r in enumerate(rows):
        x, y = (i % cols) * cell, (i // cols) * (cell + 22)
        try:
            im = Image.open(r["shot"]).convert("RGB")
            W, H = im.size
            cx, cy = W // 2, H // 2
            im = im.crop((cx - crop // 2, cy - crop // 2, cx + crop // 2, cy + crop // 2)).resize((cell, cell), Image.Resampling.LANCZOS)
            sheet.paste(im, (x, y))
        except Exception as e:
            dr.text((x + 6, y + 60), f"{r['kind']}: {e}", fill=(255, 120, 120))
        px = r.get("px") or {}
        bad = r.get("err") or px.get("darkFrac", 0) > 0.08 or (px.get("n", 0) < 80)
        col = (255, 170, 170) if bad else (225, 245, 255)
        lab = f"{r['kind']}  {px.get('n', 0)}px  L{px.get('meanL', '-')}" + ("  ⚠" if bad else "")
        dr.rectangle([x, y + cell, x + cell, y + cell + 22], fill=(0, 0, 0))
        dr.text((x + 6, y + cell + 5), lab, fill=col)
    sheet.save(out_path)
    print("composite:", out_path, sheet.size)


async def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--url", default="http://127.0.0.1:8932/index.html")
    ap.add_argument("--out", default=os.path.join(ROOT, "shots2"))
    a = ap.parse_args()
    os.makedirs(os.path.join(a.out, "r1_fish_m"), exist_ok=True)
    os.makedirs(os.path.join(a.out, "r1_fish_full"), exist_ok=True)
    lite = await collect(a.url + "?lite=1", 390, 844, "fishm", os.path.join(a.out, "r1_fish_m"), "r1_fish_m_")
    print("[lite] glb:", json.dumps(lite["glb"], ensure_ascii=False), "errs:", lite["errs"] or "none", flush=True)
    full = await collect(a.url + "?lite=0", 390, 844, "fishf", os.path.join(a.out, "r1_fish_full"), "r1_fish_f_")
    print("[full] glb:", json.dumps(full["glb"], ensure_ascii=False), "errs:", full["errs"] or "none", flush=True)
    # 对比 lite vs full
    fu = {r["kind"]: r for r in full["rows"]}
    cmp = []
    for r in lite["rows"]:
        f = fu.get(r["kind"], {})
        a_, b_ = r.get("px", {}), f.get("px", {})
        cmp.append({"kind": r["kind"], "liteLap": a_.get("lapVar"), "fullLap": b_.get("lapVar"),
                    "lapRatio": round(a_.get("lapVar", 0) / max(1e-6, b_.get("lapVar", 1)), 2) if a_ else None,
                    "liteGrad": a_.get("grad"), "fullGrad": b_.get("grad"),
                    "rgbDiff": sum(abs(x - y) for x, y in zip(a_.get("rgb", [0, 0, 0]), b_.get("rgb", [0, 0, 0]))) if a_ and b_ else None,
                    "darkDiff": round(a_.get("darkFrac", 0) - b_.get("darkFrac", 0), 3) if a_ and b_ else None})
    problems = []
    for r in lite["rows"]:
        px = r.get("px", {})
        if r.get("err"): problems.append((r["kind"], "err:" + str(r["err"])[:80]))
        if px.get("n", 0) < 80: problems.append((r["kind"], f"silhouette too small {px.get('n')}"))
        if px.get("darkFrac", 0) > 0.08: problems.append((r["kind"], f"dark block frac {px.get('darkFrac')}"))
        if r.get("noMap", 0) > 0: problems.append((r["kind"], f"{r['noMap']} opaque materials without map: {[m['m'] for m in r['mats'] if not m['map'] and not m['tr']]}"))
        for m in r.get("mats", []):
            if m["tex"] and max(m["tex"]) != 512: problems.append((r["kind"], f"tex {m['m']} {m['tex']} != 512"))
    sheet = os.path.join(a.out, "r1_fish_m_all.png")
    compose(lite["rows"], sheet)
    rep = {"lite": lite, "full": full, "compare": cmp, "problems": problems, "sheet": sheet,
           "summary": {"liteKinds": len(lite["rows"]), "fullKinds": len(full["rows"]),
                       "liteErrs": lite["errs"], "fullErrs": full["errs"],
                       "lapRatioMedian": sorted([c["lapRatio"] for c in cmp if c["lapRatio"] is not None])[len(cmp) // 2] if cmp else None}}
    json.dump(rep, open(os.path.join(a.out, "r1_fish_m_report.json"), "w"), ensure_ascii=False, indent=1)
    print("compare:", json.dumps(cmp, ensure_ascii=False))
    print("problems:", json.dumps(problems, ensure_ascii=False))
    print("summary:", json.dumps(rep["summary"], ensure_ascii=False))


if __name__ == "__main__":
    asyncio.run(main())
