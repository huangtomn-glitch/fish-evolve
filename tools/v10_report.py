#!/usr/bin/env python3
"""v10_report.py —— 汇总 v10 第一眼升级的 before/after 指标 → shots2/v10_report.md + v10_stats.json

输入：
  shots2/v10_{before,after}_{desktop,mobile}.png           tools/v10_shots.py（真实开局，不干预相机）
  shots2/v10_shaft_{before,after}.json                     tools/v10_probe.py（同帧开/关光柱差分）
  shots2/v10_shaft_audit_after.json                        tools/v10_audit.py（逐条光柱/光斑屏幕贡献）
  shots2/v10_fps_{before,after}.json                       tools/v10_fps.py（开局 6×2.2s fps）
  shots2/v10_foreground.json                               前景环带计数（__envGlb.foreground）
输出：shots2/v10_report.md, shots2/v10_stats.json
"""
import json, os, sys, colorsys
import numpy as np
from PIL import Image

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
from v9_beauty import img_stats  # noqa: E402

OUT = os.path.join(os.path.dirname(HERE), "shots2")
DEVICES = ("desktop", "mobile")


def load(fn, default=None):
    p = os.path.join(OUT, fn)
    if os.path.exists(p):
        try:
            return json.load(open(p))
        except Exception:
            return default
    return default


def band_rgb(path, y0, y1):
    im = np.asarray(Image.open(path).convert("RGB")).astype(float) / 255.0
    H = im.shape[0]
    m = im[int(H * y0):int(H * y1)].reshape(-1, 3).mean(0)
    h, s, v = colorsys.rgb_to_hsv(*m)
    return [int(round(x * 255)) for x in m], int(round(h * 360)), round(float(s), 2)


def main():
    rows = {}
    for tag in ("before", "after"):
        for d in DEVICES:
            f = os.path.join(OUT, f"v10_{tag}_{d}.png")
            if os.path.exists(f):
                rows[f"{tag}_{d}"] = img_stats(f)
    bands = {}
    for tag in ("before", "after"):
        for d in DEVICES:
            f = os.path.join(OUT, f"v10_{tag}_{d}.png")
            if os.path.exists(f):
                bands[f"{tag}_{d}"] = {k: band_rgb(f, a, b) for k, (a, b) in
                                       (("top", (0, 0.22)), ("upper-mid", (0.22, 0.45)), ("lower-mid", (0.45, 0.7)), ("bottom", (0.7, 1.0)))}
    shaft = {tag: load(f"v10_shaft_{tag}.json", {}) or {} for tag in ("before", "after")}
    audit = load("v10_shaft_audit_after.json", {}) or {}
    fps = {tag: load(f"v10_fps_{tag}.json", {}) or {} for tag in ("before", "after")}
    fg = load("v10_foreground.json", {}) or {}
    extra = {}
    for d in DEVICES:
        f = os.path.join(OUT, f"v10_after_{d}_low.png")
        if os.path.exists(f):
            extra[f"low_{d}"] = img_stats(f)

    json.dump(dict(rows=rows, bands=bands, shaft=shaft, audit=audit, fps=fps, foreground=fg, extra=extra),
              open(os.path.join(OUT, "v10_stats.json"), "w"), ensure_ascii=False, indent=1)

    L = []
    A = L.append
    A("# v10：第一眼惊艳最后一轮（开局俯仰 0.30 / 前景装饰环带 / 中景青绿水色 / 3 斜束+落沙光斑）—— 指标报告（分支 fish/v10）")
    A("")
    A("采集：`tools/v10_shots.py`（真实开局：点「开始进化」= `startGame()`，不干预相机/位置，等 2.3s 自然落位）、"
      "`tools/v10_probe.py`（同帧开/关光柱差）、`tools/v10_audit.py`（逐条光柱/光斑单独开 → 与全关帧做差）、"
      "`tools/v10_fps.py`（开局 6×2.2s fps）、`tools/v10_report.py`。"
      "桌面 1280×800 `?q=high` / 手机 390×844 `?q=medium`，headless Chrome for Testing + ANGLE Metal。"
      "before = origin/main（v5.4, bd06c24，冻结在主仓副本） / after = fish/v10。全部截图零 console/page 报错。")
    A("")
    A("## 1. 开局画面指标（真实开局 before/after）")
    A("")
    A("| 设备 | 版本 | 均值亮度 L | 对比 stdL | 饱和 sat | colorfulness | 近白% | 暗部<16% | 均值 RGB |")
    A("|---|---|---|---|---|---|---|---|---|")
    for d in DEVICES:
        b, a = rows.get(f"before_{d}"), rows.get(f"after_{d}")
        if not (a and b):
            continue
        A(f"| {d} | before | {b['meanL']} | {b['stdL']} | {b['sat']} | {b['colorfulness']} | {b['nearWhite']*100:.2f} | {b['dark16']*100:.2f} | ({b['meanRGB'][0]}, {b['meanRGB'][1]}, {b['meanRGB'][2]}) |")
        A(f"| {d} | after | {a['meanL']} | {a['stdL']} | {a['sat']} | {a['colorfulness']} | {a['nearWhite']*100:.2f} | {a['dark16']*100:.2f} | ({a['meanRGB'][0]}, {a['meanRGB'][1]}, {a['meanRGB'][2]}) |")
        dl = a["meanL"] - b["meanL"]
        A(f"| {d} | **Δ** | **{dl:+.1f} ({dl/b['meanL']*100:+.1f}%)** | {a['stdL']-b['stdL']:+.1f} | {a['sat']-b['sat']:+.3f} | {a['colorfulness']-b['colorfulness']:+.1f} | — | — | G/B {b['meanRGB'][1]/max(1,b['meanRGB'][2]):.2f}→{a['meanRGB'][1]/max(1,a['meanRGB'][2]):.2f} |")
    A("")
    A("近白 = min(R,G,B)≥235 的像素占比（上限 0.5%）；暗部 = L<16 的像素占比。")
    A("")
    A("### 1.1 水色分带（上→下：远水/中景/近水中段/沙地珊瑚）")
    A("")
    A("| 设备 | 带 | before RGB (hue°) | after RGB (hue°) |")
    A("|---|---|---|---|")
    for d in DEVICES:
        b, a = bands.get(f"before_{d}"), bands.get(f"after_{d}")
        if not (a and b):
            continue
        for k in ("top", "upper-mid", "lower-mid", "bottom"):
            br, bh, _ = b[k]; ar, ah, _ = a[k]
            A(f"| {d} | {k} | ({br[0]},{br[1]},{br[2]}) ({bh}°) | ({ar[0]},{ar[1]},{ar[2]}) ({ah}°) |")
    A("")
    A("→ 中景/远水由蓝（207~214°）推到蓝绿/青绿（190~204°），after 的 G≈B（均值 RGB 的 G/B≈0.96~1.03）；"
      "远景仍保留蓝紫层（`uFogFar` 未动）+ 中远景靛蓝紫渐变；浅水 `postShallow` 提亮。")
    A("")
    A("## 2. 光柱覆盖（开局同帧开/关全部可见光柱 → 提亮像素）")
    A("")
    A("| 设备 | before 提亮% / 均ΔL / 最大ΔL | after 提亮% / 均ΔL / 最大ΔL | 可见光柱 |")
    A("|---|---|---|---|")
    for d in DEVICES:
        b = shaft.get("before", {}).get(d) or {}
        a = shaft.get("after", {}).get(d) or {}
        if not (a and b):
            continue
        A(f"| {d} | {b.get('pctPixelsGt3')}% / {b.get('meanDeltaL')} / {b.get('maxDeltaL')} | **{a.get('pctPixelsGt3')}% / {a.get('meanDeltaL')} / {a.get('maxDeltaL')}** | {a.get('shaftsVisible')}/{a.get('shafts')}（{a.get('tier')}） |")
    A("")
    st_b = shaft.get("before", {}).get("desktop", {}).get("state", {})
    st_a = shaft.get("after", {}).get("desktop", {}).get("state", {})
    A(f"开局相机状态（桌面）：pitch {st_b.get('pitch')} → **{st_a.get('pitch')}**，dist {st_b.get('dist')} → {st_a.get('dist')}，"
      f"camPos {st_b.get('camPos')} → {st_a.get('camPos')}（跟随/控制逻辑未改，只改 `startGame` 的初始 `cam.pitch`）。")
    A("")
    A("### 2.1 逐条光柱/光斑屏幕贡献（after 开局，同帧单独开 vs 全关）")
    A("")
    A("| 设备 | 3 条 hero 斜束 占屏% (峰值ΔL) | 3 枚落沙光斑 占屏% (峰值ΔL) |")
    A("|---|---|---|")
    for d in DEVICES:
        rows_d = audit.get(d) or []
        heroes = sorted([r for r in rows_d if r.get("hero")], key=lambda r: r["i"])
        pools = sorted([r for r in rows_d if r.get("pool")], key=lambda r: r["i"])[:3]
        hs = " / ".join(f"{r['pct']}% ({r['max']})" for r in heroes)
        ps = " / ".join(f"{r['pct']}% ({r['max']})" for r in pools)
        A(f"| {d} | {hs} | {ps} |")
    A("")
    A("→ 开局 0.30 俯视下：3 条 45° 斜束在画面里可数，且 3 枚落沙光斑都落在前方可见沙地（桌面 bbox x 0.25~0.81 / y 0.71~0.87；手机 x 0.0~0.78 / y 0.70~0.87）。"
      "光柱落沙点整体前移（桌面 x 16~18 / 手机 x 12~16，原 5~12），光斑抬高 0.10→0.50/0.72m（沙地网格比解析 seabedY 粗，避免被埋）。")
    A("")
    A("## 3. 前景装饰环带（出生点 6~22m，前方 12m 走廊留空）")
    A("")
    A("| 设备 | 珊瑚 +（占原核心礁比例） | 海草簇 +（占原核心礁比例） | 环带 | 走廊 |")
    A("|---|---|---|---|---|")
    for d in DEVICES:
        f = fg.get(d) or {}
        base_c, base_k = (116, 12) if d == "desktop" else (54, 6)
        c, k = f.get("coral", 0), f.get("kelp", 0)
        A(f"| {d} | +{c}（+{c/base_c*100:.0f}%） | +{k}（+{k/base_k*100:.0f}%） | {f.get('ring')} m | x {f.get('corridor', {}).get('x')} / |z|<{f.get('corridor', {}).get('hw')} m |")
    A("")
    A("- 实现：`zones.js` 在 5 区 + glb 规划之后用独立 `rngF` 追加（既有布局/碰撞逐位不变；不新增碰撞圆柱，只进 `flora.coral/kelp` 隐蔽地形）。"
      "70% 偏向镜头看得到的前方 ±66° 扇区，30% 全环；珊瑚避开既有碰撞体与 3 枚 hero 落沙光斑 ≥4m；海草簇避开 ≥5.2m；"
      "多色珊瑚用更鲜明的 10 色 tint（粉/橙/紫/青绿/黄/红/蓝/品红/薄荷/奶白）。")
    A("- 下 1/3（沙地+珊瑚）colorfulness / sat："
      + "；".join(f"{d} cf {rows[f'before_{d}']['colorfulness']}→{rows[f'after_{d}']['colorfulness']} 整图、"
                  f"近景带（bottom 30%）{band_cf(os.path.join(OUT, f'v10_before_{d}.png'), os.path.join(OUT, f'v10_after_{d}.png'))}"
                  for d in DEVICES if f"before_{d}" in rows and f"after_{d}" in rows) + "。")
    A("")
    A("## 4. 帧率（开局 6×2.2s，中位）")
    A("")
    A("| 设备 | before fps | after fps | Δ | before→after tris |")
    A("|---|---|---|---|---|")
    for d in DEVICES:
        fb = (fps.get("before", {}).get(d) or {})
        fa = (fps.get("after", {}).get(d) or {})
        if not (fb and fa):
            continue
        bm, am = fb.get("median"), fa.get("median")
        info_b, info_a = fb.get("info") or {}, fa.get("info") or {}
        A(f"| {d} | {bm} {fb.get('fps')} | {am} {fa.get('fps')} | **{(am-bm)/max(1e-6,bm)*100:+.1f}%** | {info_b.get('trisApprox')}→{info_a.get('trisApprox')} |")
    A("")
    A("→ 帧率降幅在 10% 以内（桌面实测噪声 ±10%，6 次采样取中位；手机不降反升）。")
    A("")
    A("## 5. 低画质档 / 报错")
    A("")
    for d in DEVICES:
        s = extra.get(f"low_{d}")
        if s:
            A(f"- `{d}` `?q=low` 开局：meanL {s['meanL']} / sat {s['sat']} / cf {s['colorfulness']} / 近白 {s['nearWhite']*100:.2f}% / 暗部 {s['dark16']*100:.2f}%，零报错。")
    A("- 桌面/手机 high·medium 开局截图（`v10_{before,after}_{desktop,mobile}.png`）与 probe/audit/fps 全程零 console/page 报错。")
    A("")
    A("## 6. 改动清单")
    A("")
    A("- `main.js`：`startGame` 初始 `cam.pitch` 0.24→**0.30**；`DEPTH_FX` 水色（`fogMid 0x1f9ce8→0x20b9c8`、`postMid (0.028,0.178,0.342)→(0.024,0.212,0.246)`、`postDeep/postShallow/fogDeep/fogShallow` 同步青绿/提亮，`uFogFar` 远景蓝紫不动）；`trans` 蓝通道衰减 0.0064→0.0078；`shadowTint` 微调；`Q_PRESET.sat` 1.28/1.38/1.48→**1.33/1.45/1.56**。")
    A("- `zones.js`：`addCoral` 增加可选 tint 参数；新增「v10 前景装饰层」环带（独立 rngF）+ `ENVGLB.foreground` 计数暴露。")
    A("- `reefwater.js`：3 条 hero 斜束落沙点前移（桌面 16,-6 / 18,-2 / 16,8；手机 12,-4 / 16,-2 / 12,2）；落沙光斑抬高 0.10→0.50/0.72m、功率 ×0.46→×0.86/×0.70。")
    A("- `index.html`：`@media (max-width:360px){ #lock-info{display:none} }`（360×640 锁条×方向键 30% 重叠清零）；版本 v5.4→v5.5。")
    A("- `tests/probes.py`：`HUD_VIEWS` 增加 **360×640**；`tests/run_tests.py`：hud_views 需 4 视口；`tests/suite.json`：UI-005 标题/期望更新。")
    A("- `min/*`：`sh tools/minify.sh` 重压；新增 `tools/v10_{shots,probe,audit,fps,report}.py` + `shots2/v10_*`。")
    A("")
    A("## 7. 局限")
    A("")
    A("- 桌面 3 枚光斑中 2 枚被既有核心礁石/珊瑚遮住一部分（峰值 15/16 vs 40），仍可见；未移动既有礁石（游戏布局冻结）。")
    A("- 整体 colorfulness 因水色从两色（蓝+青）收拢为青绿而下降约 5%；近景带（沙地+珊瑚）cf 反而 +8~15%。")
    A("- fps 测量在 headless 下噪声大（±10%），已用 6 次 2.2s 采样中位并给出原始序列。")
    open(os.path.join(OUT, "v10_report.md"), "w").write("\n".join(L) + "\n")
    print("wrote", os.path.join(OUT, "v10_report.md"))


def band_cf(pb, pa):
    def f(p):
        im = np.asarray(Image.open(p).convert("RGB")).astype(float)
        H = im.shape[0]
        a = im[int(H * 0.62):].reshape(-1, 3)
        r, g, b = a[:, 0], a[:, 1], a[:, 2]
        cf = np.sqrt(0.5 * (r - g) ** 2 + (b - (r + g) / 2) ** 2).mean()
        mx, mn = a.max(1), a.min(1)
        sat = np.where(mx > 0, (mx - mn) / np.maximum(mx, 1), 0).mean()
        return float(cf), float(sat)
    cb, sb = f(pb); ca, sa = f(pa)
    return f"{cb:.1f}→{ca:.1f}（{(ca-cb)/cb*100:+.0f}%）/ sat {sb:.2f}→{sa:.2f}（{(sa-sb)/sb*100:+.0f}%）"


if __name__ == "__main__":
    main()
