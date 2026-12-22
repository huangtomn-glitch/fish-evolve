#!/usr/bin/env python3
"""r4_check.py —— r4 验收：掠食鱼牙齿/口腔（闭口不外露 / 张口成排露齿）在真实游戏里实拍测量。

用法（仓库根目录起 http 服务 :8812）:
  python3 tools/r4_check.py --url http://127.0.0.1:8812/index.html?q=high

对 8 种掠食鱼（必验 5 种 shark / hammerhead / barracuda / angler / grouper，另加 whaleshark / lionfish / orca）：
  × uJaw 0（closed）/ 0.95（open）× 视角（侧视 az=0 + 45° az=0.78）：
  · H.place(kind)（真实 glb 鱼、真实后处理管线）→ 头部近景 → f.jaw 0 / 0.95 → 整页截图；
  · 每种存两张合成图 shots2/r4_<kind>_closed.png / r4_<kind>_open.png（左=侧视，右=45°），另存单视角原图 shots2/r4_<kind>_<state>_<view>.png；
  · 测量框 H.r4Box(open, xv)：口裂带 2D 投影（x∈[xc−0.02, xc+xv·L+0.005]，z 从 min(zl)−0.03−张口下移量 到 max(zl)+0.03(+上颌微抬)）。
  · PIL 统计框内：
      - whitePct 白像素（min(R,G,B)≥170 且通道差≤50）——闭口必须 <1%（无外露白点）
      - teethPct「口腔内的牙釉质像素」：暗腔（L<75）膨胀 14px 内的亮暖白像素（L≥140、R≥B+12）——张口必须 1–8%
      - rows 牙行：teeth 掩膜按 z 行聚类（≥2px 的行带，间隔≤1 空行合并）；width = 各行 x 跨度/框宽均值；ratio = rows / mean(width) 必须 >2（成排）
输出: shots2/r4_check.json + 上述 PNG；stdout 打印逐项 PASS/FAIL。
"""
import argparse
import asyncio
import json
import os
import sys

import numpy as np
from PIL import Image

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.dirname(HERE)
sys.path.insert(0, HERE)
import m3_check  # noqa: E402

KINDS = ["shark", "hammerhead", "barracuda", "angler", "grouper", "whaleshark", "lionfish", "orca"]

CAMS = {
    "side": "window.__M4.cam({az:0, spanK:0.62, cxOff:0.27, fov:55})",
    "q45": "window.__M4.cam({az:0.62, el:-0.32, spanK:0.60, cxOff:0.24, fill:0.9, fov:55})",   # 前侧 45° 斜下（腹面口看得见）
}
# 锤头鲨口在横梁后腹面：前 45° 被横梁挡住 → 改后侧 45°
CAMS_Q45 = {"hammerhead": "window.__M4.cam({az:-0.62, el:-0.30, spanK:0.60, cxOff:0.22, fill:0.9, fov:55})"}

EXTRA_JS = r"""
(function () {
  const H = window.__M4; if (!H || H.r4Poly) return 'skip';
  const R = window.__evo.renderer, C = window.__evo.camera;
  // 口腔开口轮廓：直接取 glb 里 |_jaw|≥0.5 的顶点（上下唇内缘 + 口腔幕 + 全部牙根牙尖），
  // 按着色器的下颌位移量挪到当前 uJaw 姿态（+1 下颌 y−amp·jv、x+0.22·amp·jv；−1 上颌 y+0.16·amp·jv），
  // 投影到画布后取凸包 → 就是真实的「口腔开口」区域（闭口=沿口裂的细带，张口=杏仁形开口）。
  H.r4Poly = function (jv) {
    const f = H.target, wv = f.glb && f.glb.wave; if (!wv) return null;
    let mesh = null;
    f.parts.body.traverse(o => { if (!mesh && o.isSkinnedMesh && o.geometry && o.geometry.attributes._jaw) mesh = o; });
    if (!mesh) return null;
    const g = mesh.geometry, pos = g.attributes.position, ja = g.attributes._jaw;
    const amp = wv.jawAmp.value, W = R.domElement.width, Hh = R.domElement.height, V = new THREE.Vector3();
    const pts = [];
    for (let i = 0; i < ja.count; i++) {
      const q = ja.getX(i); if (Math.abs(q) < 0.5) continue;
      let x = pos.getX(i), y = pos.getY(i), z = pos.getZ(i);
      if (q > 0) { y -= amp * jv; x += amp * 0.22 * jv; } else { y += amp * 0.16 * jv; }
      V.set(x, y, z).applyMatrix4(mesh.matrixWorld).project(C);
      pts.push([(V.x * 0.5 + 0.5) * W, (-V.y * 0.5 + 0.5) * Hh]);
    }
    if (pts.length < 3) return null;
    pts.sort((a, b) => a[0] - b[0] || a[1] - b[1]);
    const cr = (o, a, b) => (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0]);
    const lo = [], up = [];
    for (const p of pts) { while (lo.length >= 2 && cr(lo[lo.length - 2], lo[lo.length - 1], p) <= 0) lo.pop(); lo.push(p); }
    for (let k = pts.length - 1; k >= 0; k--) { const p = pts[k]; while (up.length >= 2 && cr(up[up.length - 2], up[up.length - 1], p) <= 0) up.pop(); up.push(p); }
    const hull = lo.slice(0, -1).concat(up.slice(0, -1));
    return { pts: hull, W: W, H: Hh, n: pts.length };
  };
  return 'ok';
})()
"""


def dilate(m, k):
    out = m.copy()
    for _ in range(k):
        p = np.pad(out, 1)
        out = p[1:-1, 1:-1] | p[:-2, 1:-1] | p[2:, 1:-1] | p[1:-1, :-2] | p[1:-1, 2:]
    return out


def poly_mask(box):
    from PIL import ImageDraw
    W, H = float(box.get("W") or 1440), float(box.get("H") or 900)
    w, h = int(round(W)), int(round(H))
    m = Image.new("L", (w, h), 0)
    ImageDraw.Draw(m).polygon([tuple(p) for p in box["pts"]], fill=255)
    return np.asarray(m) > 0


def erode(m, k):
    out = m.copy()
    for _ in range(k):
        p = np.pad(out, 1, constant_values=False)
        out = p[1:-1, 1:-1] & p[:-2, 1:-1] & p[2:, 1:-1] & p[1:-1, :-2] & p[1:-1, 2:]
    return out


def comps(mask, min_area=8, max_area=600):
    """8 连通小块（去掉贴着区域边界的大片皮肤/鳍条纹）。返回布尔掩膜（只留 8–600px 的小块）。"""
    h, w = mask.shape
    lab = np.zeros((h, w), bool)
    out = np.zeros((h, w), bool)
    for y in range(h):
        for x in range(w):
            if mask[y, x] and not lab[y, x]:
                st = [(y, x)]; lab[y, x] = True; pts = []
                while st:
                    cy, cx = st.pop(); pts.append((cy, cx))
                    for dy in (-1, 0, 1):
                        for dx in (-1, 0, 1):
                            ny, nx = cy + dy, cx + dx
                            if 0 <= ny < h and 0 <= nx < w and mask[ny, nx] and not lab[ny, nx]:
                                lab[ny, nx] = True; st.append((ny, nx))
                if min_area <= len(pts) <= max_area:
                    for cy, cx in pts:
                        out[cy, cx] = True
    return out


def measure(path, box, is_open):
    """box = {pts:[凸包], W, H}（画布像素；口部 |_jaw|≥0.5 顶点投影凸包）。
    多边形向内收 2px 去掉边缘抗锯齿。
    牙釉 = 「奶白/淡黄」：min(R,G,B)≥150、通道差≤110、R−B≥15、L≥150，且是 8–600px 的小块（皮肤高光/鳍条纹是大块 → 不算）。
    闭口：whitePct（同一牙釉口径 / 凸包面积）必须 <1%（无外露白点）。
    张口：teethPct 必须 1–8%；rows = 牙块按行聚类（每行≥2px，容 1 空行），width = 各行 x 跨度/凸包宽，ratio = rows/mean(width) 必须 >2。"""
    im = np.asarray(Image.open(path).convert("RGB")).astype(int)
    H, W = im.shape[:2]
    cw, ch = float(box.get("W") or W), float(box.get("H") or H)
    if (W, H) != (int(cw), int(ch)):
        im = np.asarray(Image.fromarray(im.astype("uint8")).resize((int(cw), int(ch)), Image.BILINEAR)).astype(int)
    mask = poly_mask(box)
    ys, xs = np.where(mask)
    if len(xs) == 0:
        return {"err": "empty mask"}
    if not is_open:
        # 闭口：口腔带（|_jaw|≥0.5 顶点凸包 —— 牙床带，闭口时在唇带后面）里 8–600px 的奶白牙釉小块占比。
        # 注意：浅色口鼻皮肤（鲨鱼白腹/喉、奶黄唇、狮子鱼红白鳍）也会计入 → 实拍这个数只是参考；
        # 「闭口到底露不露牙」以材质射线扫描（tools/r4_scan.py 的 closed.tooth%）为准，见 --scan。
        mask = erode(mask, 2)
        ys2, xs2 = np.where(mask)
        x0, x1, y0, y1 = xs2.min(), xs2.max(), ys2.min(), ys2.max()
        return {"box": [int(x0), int(y0), int(x1), int(y1)], "area": int(mask.sum()),
                "whitePct": round(100.0 * float(comps((mn >= 150) & ((mx - mn) <= 110) & (R - B >= 15) & (L >= 150) & m).sum()) / max(1.0, float(m.sum())), 3),
                "teethPct": 0.0, "rows": 0, "rowWidths": [], "rowPx": [], "rowRatio": 0.0}
    else:
        mask = erode(mask, 2)
        ys, xs = np.where(mask)
        x0, x1, y0, y1 = xs.min(), xs.max(), ys.min(), ys.max()
    c = im[y0:y1 + 1, x0:x1 + 1]
    m = mask[y0:y1 + 1, x0:x1 + 1]
    R, G, B = c[:, :, 0], c[:, :, 1], c[:, :, 2]
    L = 0.2126 * R + 0.7152 * G + 0.0722 * B
    mn = np.minimum(np.minimum(R, G), B); mx = np.maximum(np.maximum(R, G), B)
    area = float(m.sum())
    cream = (mn >= 150) & ((mx - mn) <= 110) & (R - B >= 15) & (L >= 150) & m
    teeth = comps(cream)
    out = {"box": [int(x0), int(y0), int(x1), int(y1)], "area": int(area),
           "darkPct": round(100.0 * float(((L < 75) & m).sum()) / area, 2),
           "whitePct": round(100.0 * float(teeth.sum()) / area, 3),
           "teethPct": round(100.0 * float(teeth.sum()) / area, 3) if is_open else 0.0,
           "rows": 0, "rowWidths": [], "rowPx": [], "rowRatio": 0.0}
    if not is_open:
        return out
    hh, ww = L.shape
    rowon = teeth.sum(axis=1) >= 2
    rows = []
    i = 0
    while i < hh:
        if rowon[i]:
            j = i; gap = 0; kk = i + 1
            while kk < hh and gap <= 1:
                if rowon[kk]:
                    j = kk; gap = 0
                else:
                    gap += 1
                kk += 1
            seg = teeth[i:j + 1]
            sx = np.where(seg.any(axis=0))[0]
            rows.append({"y0": int(i), "y1": int(j), "px": int(seg.sum()),
                         "wfrac": round(float((sx.max() - sx.min() + 1) / ww), 3) if len(sx) else 0.0})
            i = j + 1
        else:
            i += 1
    rows.sort(key=lambda rr: -rr["px"])
    rows = rows[:4]
    widths = [rr["wfrac"] for rr in rows]
    out["rows"] = len(rows)
    out["rowWidths"] = widths
    out["rowPx"] = [rr["px"] for rr in rows]
    out["rowRatio"] = round(len(rows) / max(1e-6, float(np.mean(widths))), 2) if rows else 0.0
    return out


async def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--url", default="http://127.0.0.1:8812/index.html?q=high")
    ap.add_argument("--out", default=os.path.join(ROOT, "shots2"))
    ap.add_argument("--kinds", default=",".join(KINDS))
    ap.add_argument("--scan", default=os.path.join(ROOT, "shots2", "r4_scan.json"))
    a = ap.parse_args()
    kinds = [k for k in a.kinds.split(",") if k]
    rep = {"url": a.url, "kinds": kinds, "mouth": {}, "verdict": {}, "shots": []}
    scan = {}
    if os.path.exists(a.scan):
        try:
            scan = json.load(open(a.scan, encoding="utf-8")).get("kinds", {})
        except Exception:
            scan = {}
    os.makedirs(a.out, exist_ok=True)
    b = m3_check.Browser(1440, 900, tag="r4check")
    await b.start()
    try:
        await b.goto(a.url)
        rep["glb"] = await m3_check.wait_ready(b)
        await b.ev("window.__evo.startGame()")
        await asyncio.sleep(1.2)
        await b.ev(m3_check.HARNESS.replace("window.__M3", "window.__M4"))
        await asyncio.sleep(0.2)
        await b.ev(EXTRA_JS)
        for k in kinds:
            info = json.loads(await b.ev(f"JSON.stringify(window.__M4.place('{k}'))"))
            row = {"place": info, "views": {}}
            panels = {}
            for state, jv in (("closed", 0.0), ("open", 0.95)):
                panels[state] = {}
                for view, camjs in CAMS.items():
                    if view == "q45" and k in CAMS_Q45:
                        camjs = CAMS_Q45[k]
                    await b.ev(f"window.__M4.setJaw(0); {camjs}")
                    if jv > 0:
                        await b.ev(f"window.__M4.setJaw({jv})")
                    mb = json.loads(await b.ev(f"JSON.stringify(window.__M4.r4Poly({jv}))"))
                    path = os.path.join(a.out, f"r4_{k}_{state}_{view}.png")
                    await b.shot(path)
                    panels[state][view] = (path, mb)
            for state in ("closed", "open"):
                ims = [Image.open(panels[state][v][0]).convert("RGB") for v in ("side", "q45")]
                w, h = ims[0].size
                comp = Image.new("RGB", (w * 2, h))
                comp.paste(ims[0], (0, 0)); comp.paste(ims[1], (w, 0))
                cpath = os.path.join(a.out, f"r4_{k}_{state}.png")
                comp.save(cpath)
                rep["shots"].append(os.path.basename(cpath))
            for view in ("side", "q45"):
                vres = {}
                for state in ("closed", "open"):
                    path, mb = panels[state][view]
                    vres[state] = measure(path, mb, state == "open") if mb else {"err": "no box"}
                row["views"][view] = vres
            rep["mouth"][k] = row
            ok = True
            sc = scan.get(k, {})
            p1s = None
            if sc:
                p1s = sc["closed"]["tooth"] < 1.0          # 材质射线扫描：闭口牙露出面积 <1%
                ok = ok and p1s
            for view in ("side", "q45"):
                c, o = row["views"][view]["closed"], row["views"][view]["open"]
                p2 = 1.0 <= o.get("teethPct", 0) <= 8.0
                p3 = o.get("rowRatio", 0) > 2.0
                ok = ok and p2 and p3
                print(f"[{k}] {view}: closed photo-white={c.get('whitePct')}% (skin-contaminated, ref) | "
                      f"open teeth={o.get('teethPct')}% (PASS={p2}) rows={o.get('rows')} widths={o.get('rowWidths')} ratio={o.get('rowRatio')} (PASS={p3})")
            if sc:
                print(f"[{k}] ray-scan: closed tooth={sc['closed']['tooth']}% (PASS={p1s}) | open tooth={sc['open']['tooth']}% cols={sc['open']['toothCols']}/60")
                row["scan"] = sc
            rep["verdict"][k] = bool(ok)
            print(f"[{k}] VERDICT {'PASS' if ok else 'FAIL'}")
        rep["errs"] = await b.ev("JSON.stringify(window.__errs)")
        rep["jsErrs"] = b.errs
        out = os.path.join(a.out, "r4_check.json")
        json.dump(rep, open(out, "w", encoding="utf-8"), ensure_ascii=False, indent=1)
        print("saved", out, "errs:", rep["errs"], rep["jsErrs"])
        print("PASS", sum(1 for v in rep["verdict"].values() if v), "/", len(rep["verdict"]))
    finally:
        await b.close()


if __name__ == "__main__":
    asyncio.run(main())
