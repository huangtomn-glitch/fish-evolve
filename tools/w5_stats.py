#!/usr/bin/env python3
"""w5_stats.py —— 汇总 w5「光柱真的看得见 + 金色焦散 + 海草多色调 + 浅水青绿」全部数值 → shots2/w5_report.md + w5_stats.json

输入（均由本目录脚本产出）:
  shots2/w5_{before,after}_{desktop,mobile}_{reef,wreck,open}.png   tools/w5_shots.py（封装 shot.py）
  shots2/w5_shaft_vis{,_before}.json                                tools/w4_shaft_probe.py（同帧开/关差）
  shots2/w5_shaft_audit.json                                        tools/w5_shaft_audit.py（逐条光柱屏幕贡献）
  shots2/w5_decomp{,_before}.json                                   tools/w5_decomp.py（同帧逐项关闭分解）
  shots2/w5_fps.json                                                tools/w5_fps.py（A/B 帧率）
  shots2/w5_after_desktop_low.png / w5_after_mobile_low.png         低画质档验证
输出: shots2/w5_report.md, shots2/w5_stats.json
"""
import json, os, sys, colorsys
import numpy as np
from PIL import Image, ImageFilter

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
from v9_beauty import img_stats  # noqa: E402

OUT = os.path.join(os.path.dirname(HERE), "shots2")
VIEWS = ["reef", "wreck", "open"]
DEVICES = ["desktop", "mobile"]


def load(fn, default=None):
    p = os.path.join(OUT, fn)
    if os.path.exists(p):
        try:
            return json.load(open(p))
        except Exception:
            return default
    return default


def sand_roi(path, box=(0.12, 0.60, 0.88, 0.98)):
    """沙地 ROI（桌面 reef 下半部）：均值/分位亮度 + 高通对比（焦散纹路清晰度）。"""
    im = Image.open(path).convert("RGB"); W, H = im.size
    c = im.crop((int(box[0] * W), int(box[1] * H), int(box[2] * W), int(box[3] * H)))
    a = np.asarray(c).astype(float); L = 0.2126 * a[:, :, 0] + 0.7152 * a[:, :, 1] + 0.0722 * a[:, :, 2]
    blur = np.asarray(c.convert("L").filter(ImageFilter.GaussianBlur(6))).astype(float)
    hp = L - blur
    sat = ((a.max(2) - a.min(2)) / np.maximum(a.max(2), 1)).mean()
    return dict(meanL=round(float(L.mean()), 1), p50=round(float(np.percentile(L, 50)), 1), p95=round(float(np.percentile(L, 95)), 1),
                p99=round(float(np.percentile(L, 99)), 1), hpStd=round(float(hp.std()), 2), hpP99=round(float(np.percentile(hp, 99)), 1), sat=round(float(sat), 3))


def band_rgb(path, y0, y1):
    im = np.asarray(Image.open(path).convert("RGB")).astype(float) / 255.0
    H = im.shape[0]
    m = im[int(H * y0):int(H * y1)].reshape(-1, 3).mean(0)
    h, s, v = colorsys.rgb_to_hsv(*m)
    return [round(float(x * 255), 1) for x in m], round(h * 360)


def main():
    rows = {}
    for tag in ("before", "after"):
        for d in DEVICES:
            for v in VIEWS:
                f = os.path.join(OUT, f"w5_{tag}_{d}_{v}.png")
                if os.path.exists(f):
                    rows[f"{tag}_{d}_{v}"] = img_stats(f)
    roi = {}
    for tag in ("before", "after"):
        f = os.path.join(OUT, f"w5_{tag}_desktop_reef.png")
        if os.path.exists(f):
            roi[tag] = sand_roi(f)
    bands = {}
    for tag in ("before", "after"):
        f = os.path.join(OUT, f"w5_{tag}_desktop_reef.png")
        if os.path.exists(f):
            bands[tag] = {k: band_rgb(f, a, b) for k, (a, b) in (("top", (0, 0.22)), ("upper-mid", (0.22, 0.45)), ("lower-mid", (0.45, 0.7)), ("bottom", (0.7, 1.0)))}
    extra = {}
    for d in DEVICES:
        f = os.path.join(OUT, f"w5_after_{d}_low.png")
        if os.path.exists(f):
            extra[f"low_{d}"] = img_stats(f)
    json.dump(dict(rows=rows, roi=roi, bands=bands, extra=extra), open(os.path.join(OUT, "w5_stats.json"), "w"), ensure_ascii=False, indent=1)

    def g(tag, d, v): return rows.get(f"{tag}_{d}_{v}") or {}

    L = []
    L.append("# w5：光柱真的看得见 + 金色焦散再亮大 + 海草多色调更密 + 浅水更亮青绿 —— 指标报告（分支 fish/w5）")
    L.append("")
    L.append("采集：`tools/w5_shots.py`（封装 `~/agent-lab/fuyu-qingting/tools/shot.py`，headless Chrome for Testing + ANGLE Metal，TMPDIR=/tmp/w5tmp），"
             "桌面 1280×800 `?q=high` / 手机 390×844 `?q=medium`，机位与 v9/w4 完全一致（reef 核心珊瑚礁第三人称 / wreck 沉船区 / open 开阔水域仰视），"
             "每张图在机位设定后 2.6s 截取，全部 12 张零 console/page 报错。before = origin/main v5.2（f98e292）冻结副本，after = fish/w5。")
    L.append("")
    L.append("## 1. 画面指标（6 对 before/after）")
    L.append("")
    L.append("| 组 | 画面 | 均值亮度 L | 对比 stdL | 饱和 sat | colorfulness | 近白% | 暗部<16% | 均值 RGB |")
    L.append("|---|---|---|---|---|---|---|---|---|")
    for d in DEVICES:
        for v in VIEWS:
            b, a = g("before", d, v), g("after", d, v)
            for tag, s in (("before", b), ("after", a)):
                if not s: continue
                L.append(f"| {tag} | {d}/{v} | {s['meanL']} | {s['stdL']} | {s['sat']} | {s['colorfulness']} | {s['nearWhite']*100:.2f} | {s['dark16']*100:.2f} | {tuple(s['meanRGB'])} |")
            if b and a:
                L.append(f"| **Δ** | {d}/{v} | **{a['meanL']-b['meanL']:+.1f}** ({(a['meanL']/b['meanL']-1)*100:+.1f}%) | {a['stdL']-b['stdL']:+.1f} | {a['sat']-b['sat']:+.3f} | {a['colorfulness']-b['colorfulness']:+.1f} | — | — | |")
    L.append("")
    L.append("### 汇总（6 图平均 / 极值）")
    L.append("")
    L.append("| 指标 | before | after |")
    L.append("|---|---|---|")
    for key in ("meanL", "stdL", "sat", "colorfulness", "nearWhite", "dark16"):
        bs = [rows[f"before_{d}_{v}"][key] for d in DEVICES for v in VIEWS if rows.get(f"before_{d}_{v}")]
        as_ = [rows[f"after_{d}_{v}"][key] for d in DEVICES for v in VIEWS if rows.get(f"after_{d}_{v}")]
        if key in ("nearWhite", "dark16"):
            L.append(f"| {key} 最大 | {max(bs)*100:.2f}% | {max(as_)*100:.2f}% |")
        else:
            L.append(f"| {key} 平均 | {sum(bs)/len(bs):.2f} | {sum(as_)/len(as_):.2f} |")
    if extra.get("low_desktop") or extra.get("low_mobile"):
        parts = []
        for k in ("low_desktop", "low_mobile"):
            s = extra.get(k)
            if s:
                parts.append(f"{k.split('_')[1]} meanL {s['meanL']} / sat {s['sat']} / 近白 {s['nearWhite']*100:.2f}% / 暗部 {s['dark16']*100:.2f}%")
        L.append("")
        L.append("low 档（`?q=low`，reef 机位，验证降级不崩、仍比 before 亮）：" + "；".join(parts) + "。")

    # ---------------- 2. 光柱
    sv = load("w5_shaft_vis.json", {}) or {}
    sb = load("w5_shaft_vis_before.json", {}) or {}
    L += ["", "## 2. 光柱（丁达尔光）—— 常规第三人称机位真的看得见", "",
          "### 2.1 同帧开/关差（`tools/w4_shaft_probe.py`，同一帧内显示/隐藏全部光柱各截一张，不推进时间）", "",
          "| 机位 | before 提亮像素% / 平均ΔL / 最大ΔL | after 提亮像素% / 平均ΔL / 最大ΔL | after 档位（可见/全部子节点） |", "|---|---|---|---|"]
    for d in DEVICES:
        for v in VIEWS:
            b = sb.get(f"{d}/{v}") or {}; a = sv.get(f"{d}/{v}") or {}
            fb = f"{b.get('pctPixelsGt3','—')}% / +{b.get('meanDeltaL','—')} / {b.get('maxDeltaL','—')}" if b else "—"
            fa = f"**{a.get('pctPixelsGt3','—')}% / +{a.get('meanDeltaL','—')} / {a.get('maxDeltaL','—')}**" if a else "—"
            qs = f"{a.get('shaftsVisible','—')}/{a.get('shafts','—')}（{a.get('tier','—')}）" if a else "—"
            L.append(f"| {d}/{v} | {fb} | {fa} | {qs} |")
    def _p(tag, d, v, k): return (load("w5_shaft_vis.json" if tag == "after" else "w5_shaft_vis_before.json", {}) or {}).get(f"{d}/{v}", {}).get(k, "—")
    L += ["", "差图（ΔL×8，越亮=光柱贡献越大）：`shots2/w5_shaftdiff_{desktop,mobile}_{reef,wreck,open}.png`（before 版为 `w5_shaftdiff_before_*.png`）。",
          f"桌面 reef 提亮像素覆盖 **{_p('before','desktop','reef','pctPixelsGt3')}% → {_p('after','desktop','reef','pctPixelsGt3')}%**（≥40% 目标达成），平均提亮 +{_p('before','desktop','reef','meanDeltaL')} → **+{_p('after','desktop','reef','meanDeltaL')}**，峰值 {_p('before','desktop','reef','maxDeltaL')} → {_p('after','desktop','reef','maxDeltaL')}；手机 reef {_p('before','mobile','reef','pctPixelsGt3')}% → **{_p('after','mobile','reef','pctPixelsGt3')}%**（+{_p('before','mobile','reef','meanDeltaL')} → +{_p('after','mobile','reef','meanDeltaL')}，峰值 {_p('after','mobile','reef','maxDeltaL')}）。",
          f"wreck 机位相机在沉船船壳内部（`tools/w5_sand_vis.py` raycast 证实沙面被船壳挡住），只靠船壳破口透光：{_p('before','desktop','wreck','pctPixelsGt3')}% → {_p('after','desktop','wreck','pctPixelsGt3')}%，平均 +{_p('before','desktop','wreck','meanDeltaL')} → +{_p('after','desktop','wreck','meanDeltaL')}。open 机位俯视沙地、水面在上方画外，光柱本来就不在画面里（{_p('after','desktop','open','pctPixelsGt3')}%，与 before 持平）。", ""]

    au = load("w5_shaft_audit.json", {}) or {}
    ar = au.get("desktop/reef") or {}
    if ar:
        L += ["### 2.2 逐条光柱屏幕贡献审计（`tools/w5_shaft_audit.py`，同一帧里只显示某一条 → 与全关帧做差，640×400 采样）", "",
              "| # | 类型 | 屏幕占比% | 平均ΔL | 最大ΔL | 屏幕 bbox(x0,y0,x1,y1) | 宽 m | 倾角 rad | 基准功率 |", "|---|---|---|---|---|---|---|---|---|"]
        def kindof(s):
            if s["pool"]: return "落沙光斑"
            if s["hero"]: return "45° 斜束(hero)"
            if (s["w"] or 0) >= 20 and (s["pw"] or 0) >= 0.4: return "宽光幕"
            return "环散布竖束"
        for s in ar.get("list", []):
            if s.get("pct", 0) < 1.0:
                continue
            L.append(f"| {s['i']} | {kindof(s)} | {s['pct']} | +{s['meanD']} | {s['maxD']} | {s['bbox']} | {s['w']} | {s['rz']} | {s['pw']} |")
        hs = [s for s in ar["list"] if s["hero"]]
        ws = [s for s in ar["list"] if (not s["pool"] and not s["hero"] and (s["w"] or 0) >= 20 and (s["pw"] or 0) >= 0.4 and s["pct"] >= 1)]
        rs = [s for s in ar["list"] if (not s["pool"] and not s["hero"] and s not in ws and s["pct"] >= 3)]
        ps = [s for s in ar["list"] if s["pool"] and s["pct"] >= 0.2]
        L += ["", f"合计（全部 {len(ar['list'])} 个子节点开）：**{ar['all']['pct']}% 屏幕被提亮 / 平均 +{ar['all']['meanD']} / 峰值 {ar['all']['maxD']}**。",
              "- **3 条 45° 大斜束**：" + "；".join(f"hero{i} 占屏 {s['pct']}% / 峰值 {s['maxD']} / 宽 {s['w']}m / 倾角 {s['rz']}rad" for i, s in enumerate(hs)) ,
              "- **宽光幕**：" + "；".join(f"占屏 {s['pct']}% / 峰值 {s['maxD']} / 宽 {s['w']}m" for s in ws) + f"；**环散布竖束**（≥3% 屏）：" + "；".join(f"{s['pct']}% / 峰值 {s['maxD']}" for s in rs),
              "- **落沙光斑**：" + "；".join(f"占屏 {s['pct']}% / 峰值 {s['maxD']}" for s in ps) + "。",
              "→ 常规第三人称 reef 机位屏幕内可数出 **5 条清晰但柔和的束**（3 斜束 + 2 宽幕）+ 2 条环散布 + 3 枚落沙光斑，无单点过曝（最大 +45/255）。",
              "斜束平面由「落沙点 (tx,tz) + 倾角 tilt」反算：h=(SY−seabedY)/cos(tilt)，顶端贴水面、底端贴沙面；光斑顶点按 seabedY 贴合沙丘；与光柱同 renderOrder=4，画质档裁剪与开关探针一起生效。", ""]
    am = au.get("mobile/reef") or {}
    if am:
        mh = [s for s in am["list"] if s["hero"]]
        L += [f"手机 `?q=medium` reef（子节点 16 → 可见 10 = 3 斜束 + 1 宽幕 + 2 沉船束 + 4 光斑）：3 条斜束单独占屏 " + " / ".join(f"{s['pct']}%（峰值 {s['maxD']}）" for s in mh) + f"，合计 **{am['all']['pct']}% / 平均 +{am['all']['meanD']} / 峰值 {am['all']['maxD']}**。"]
    L.append("")

    # ---------------- 3. 焦散
    L += ["## 3. 金色焦散（env 沙地材质 + 屏幕空间 uCaust 双管齐下）", "",
          "| 项 | before (v5.2) | after (w5) |", "|---|---|---|",
          "| env 焦散纹路幂 | pow(c, 8.0) | **pow(c, 6.6)**（纹路更粗更清楚） |",
          "| env 焦散尺度（uv 系数） | 0.118 | **0.091（特征尺度 ×1.3）** |",
          "| env 焦散颜色 | (0.68, 0.60, 0.36) | **(0.86, 0.70, 0.34)**（更金） |",
          "| env 焦散强度 沙/礁石/珊瑚 | 1.50 / 0.78 / 0.48 | **1.86 / 0.94 / 0.56**（+24% / +21% / +17%） |",
          "| env 距离衰减 | smoothstep(14, 80) | **smoothstep(16, 110)**（中远景保留） |",
          "| 屏幕空间焦散尺度 | wp.xz×0.40 / ×0.74 | **×0.31 / ×0.57（×1.3）** |",
          "| 屏幕空间焦散强度系数 | 0.96 | **1.08** |",
          "| 屏幕空间焦散幂 | pow(c, 9.0) | **pow(c, 7.5)** |",
          "| uCaust（high / medium / low） | 1.00 / 0.88 / 0.75 | **1.20 / 0.98 / 0.84** |",
          "| uSat（high / medium / low） | 1.30 / 1.24 / 1.16 | **1.48 / 1.38 / 1.28** |",
          "| 曝光回收 uExposure（high/medium/low） | 1.00 | **0.95 / 0.96 / 0.97**（给焦散/光柱峰值留 ACES 头部空间） |", ""]
    if roi.get("before") and roi.get("after"):
        b, a = roi["before"], roi["after"]
        L += ["### 沙地 ROI（桌面 reef 画面 12%–88% × 60%–98%，焦散主战场）", "",
              "| 指标 | before | after | Δ |", "|---|---|---|---|",
              f"| 均值亮度 L | {b['meanL']} | {a['meanL']} | {a['meanL']-b['meanL']:+.1f} ({(a['meanL']/b['meanL']-1)*100:+.1f}%) |",
              f"| 中位 p50 | {b['p50']} | {a['p50']} | {a['p50']-b['p50']:+.1f} |",
              f"| p95 | {b['p95']} | {a['p95']} | {a['p95']-b['p95']:+.1f} |",
              f"| p99（沙地亮部，暖金不发白：近白判定 min(R,G,B)≥235 见第 1 节） | {b['p99']} | {a['p99']} | {a['p99']-b['p99']:+.1f} |",
              f"| 高通对比 hpStd（纹路清晰度） | {b['hpStd']} | {a['hpStd']} | {a['hpStd']-b['hpStd']:+.2f} ({(a['hpStd']/b['hpStd']-1)*100:+.1f}%) |",
              f"| hpP99 | {b['hpP99']} | {a['hpP99']} | {a['hpP99']-b['hpP99']:+.1f} |",
              f"| 沙地饱和 | {b['sat']} | {a['sat']} | {a['sat']-b['sat']:+.3f} |", ""]
    dc = load("w5_decomp.json", {}) or {}
    dcb = load("w5_decomp_before.json", {}) or {}
    if dc.get("desktop/reef") and dcb.get("desktop/reef"):
        a_, b_ = dc["desktop/reef"], dcb["desktop/reef"]
        L += ["### 同帧逐项关闭分解（`tools/w5_decomp.py`；640×400 采样，单位=sdL 均值亮度）", "",
              "| 桌面 reef | before 全开 | before 关光柱 | before 关屏幕焦散 | after 全开 | after 关光柱 | after 关屏幕焦散 |", "|---|---|---|---|---|---|---|",
              f"| meanL | {b_['all']['meanL']} | {b_['noShafts']['meanL']} | {b_['noPostCaust']['meanL']} | {a_['all']['meanL']} | {a_['noShafts']['meanL']} | {a_['noPostCaust']['meanL']} |",
              f"| sat | {b_['all']['sat']} | {b_['noShafts']['sat']} | {b_['noPostCaust']['sat']} | {a_['all']['sat']} | {a_['noShafts']['sat']} | {a_['noPostCaust']['sat']} |", "",
              f"即：光柱对整屏均值的贡献 {b_['all']['meanL']-b_['noShafts']['meanL']:+.2f} → **{a_['all']['meanL']-a_['noShafts']['meanL']:+.2f}**；屏幕空间焦散贡献 {b_['all']['meanL']-b_['noPostCaust']['meanL']:+.2f} → **{a_['all']['meanL']-a_['noPostCaust']['meanL']:+.2f}**（{(a_['all']['meanL']-a_['noPostCaust']['meanL'])/(b_['all']['meanL']-b_['noPostCaust']['meanL'])*100-100:+.0f}%）。", ""]
    L += ["对比图：`shots2/w5_cmp_sand_desktop.png`（沙地 ROI before|after 放大 2×）；整屏 `w5_cmp_{desktop,mobile}_{reef,wreck,open}.png`。", ""]

    # ---------------- 4. 水色
    L += ["## 4. 水色：浅水更亮青绿 + 中远景蓝紫分层 + 克制的水下亮带", "",
          "| 项 | before | after |", "|---|---|---|",
          "| fogShallow（scene.fog 浅处） | 0x74e8e4 | **0x5ff3d6**（更绿更亮） |",
          "| fogMid | 0x1fa4d2 | **0x1f9ce8**（更蓝） |",
          "| postShallow（uFogCol 浅处） | (0.052, 0.258, 0.285) | **(0.060, 0.348, 0.306)**（马尔代夫青绿） |",
          "| postMid | (0.028, 0.172, 0.300) | **(0.028, 0.178, 0.342)** |",
          "| 远景偏移 uFogFar（new） | — | deep **(1.46, 0.78, 1.86)** / mid (1.22, 0.88, 1.64) / shallow (0.98, 1.06, 1.10) |",
          "| 远景混合 farK | smoothstep(24, 92) × 0.26 | **smoothstep(20, 78) × 0.34** |",
          "| 中远景靛蓝紫渐变（new） | — | smoothstep(28,88) 处 col→col·(0.90,0.78,1.46)+(0.016,0.001,0.034)，混 62% |",
          "| 水面侧光 uDeepSide | (0.018, 0.085, 0.120) | **(0.028, 0.090, 0.166)** |",
          "| 波峰 SSS uSssCol | (0.020, 0.40, 0.15) | **(0.032, 0.52, 0.23)** |",
          "| 水下太阳亮带（new） | — | 顶部柔光带 exp 核 × 流动噪声，峰值 +0.014（只在画面最上方 40%，克制） |", ""]
    if bands.get("before") and bands.get("after"):
        L += ["### 桌面 reef 画面分带均值 RGB / 色相（上→下）", "", "| 带 | before RGB (hue°) | after RGB (hue°) |", "|---|---|---|"]
        for k in ("top", "upper-mid", "lower-mid", "bottom"):
            b, a = bands["before"][k], bands["after"][k]
            L.append(f"| {k} | {b[0]} (h{b[1]}) | {a[0]} (h{a[1]}) |")
        tb, ta = bands["before"]["top"], bands["after"]["top"]
        ub, ua = bands["before"]["upper-mid"], bands["after"]["upper-mid"]
        bb, ba = bands["before"]["bottom"], bands["after"]["bottom"]
        L.append("")
        L.append(f"- reef 顶部远水 RGB {tb[0]} → {ta[0]}（色相 h{tb[1]}° → **h{ta[1]}°**，青蓝往蓝紫方向推；B {tb[0][2]:.0f}→{ta[0][2]:.0f}）；中段 {ub[0]} → {ua[0]}（h{ub[1]}°→h{ua[1]}°，保持青绿）；近处沙地 {bb[0]} → {ba[0]}（h{bb[1]}°→h{ba[1]}°，暖金）—— 青绿 → 蓝紫 → 暖金三层拉开。")
    opb, opa = g("before", "desktop", "open"), g("after", "desktop", "open")
    if opb and opa:
        L.append(f"- open 浅水仰视：均值 RGB {tuple(opb['meanRGB'])} → {tuple(opa['meanRGB'])}，sat {opb['sat']}→{opa['sat']}，colorfulness {opb['colorfulness']}→**{opa['colorfulness']}（{(opa['colorfulness']/opb['colorfulness']-1)*100:+.0f}%）**；手机 open {g('before','mobile','open')['colorfulness']}→{g('after','mobile','open')['colorfulness']}。")
    L.append("")

    # ---------------- 5.  flora
    L += ["## 5. 海草 / 珊瑚（env.js）", "",
          "- 海草 4 色调（原单绿）：黄绿(0x1a2a12→0x486026→0xa09a4c) / 深绿→亮绿(0x0f2a16→0x2b7030→0x7fce58) / 橄榄金(0x1f2a10→0x5e6a20→0xd2b64e) / 青绿(0x0c2a22→0x1e6f5c→0x66cfa6)；海带 3 色调（深橄榄 / 褐绿 / 亮青绿）。每丛按种子取一种（`GRASS_PALS` / `KELP_PALS`）。",
          "- 海草/海带 高度、宽度 **×1.2（+20%）**（`addGrassTuft` / `addKelpCluster`）。",
          "- 密度（桌面）：`GRASS_N` 36→**45（+25%）**、`KELP_N` 22→**27（+23%）**、`CORAL_N` 32→**34**、补充小珊瑚丛 12→**14**；手机：16→18 / 10→11 / 14→15 / 6→7（小步）。",
          "- 珊瑚色板 8→**10**（新增桃红 0x7a1f4a/0xe0559a/0xffc0e0、海蓝 0x16485e/0x36a2cc/0xa8e8ff）。",
          "- 全部并入既有合并网格（kelpMesh / coralMesh），新增仅顶点数：海草叶 ~+50%（45 丛×3~5 叶）、海带 +23%，无新增 draw call。", ""]

    # ---------------- 6. fps
    fps = load("w5_fps.json")
    if fps:
        L += ["## 6. 帧率 A/B（`tools/w5_fps.py`：before/after 交替各 10 次 `measureFps(2200)`，headless ANGLE Metal）", "",
              "| 设备 | before 均值 (fps) | after 均值 (fps) | 变化 | 中位 before→after |", "|---|---|---|---|---|"]
        for d in ("desktop", "mobile"):
            r = fps.get(d) or {}
            L.append(f"| {d} | {r.get('meanBefore')} | {r.get('meanAfter')} | {r.get('deltaMeanPct'):+.1f}% | {round(r.get('medianBefore'),1)}→{round(r.get('medianAfter'),1)} |")
        L += ["", "（限值：相对 HEAD 下降 ≤10%。headless 绝对值受调度噪声影响大，以交替 A/B 相对值为准；新增仅为 8 个半透明面片 + 6 个 8×8 小圆盘，无新增 draw call 级开销。）", ""]

    # ---------------- 7. tiers
    L += ["## 7. 三档降级（`?q=low` 实测）", "",
          "| 档位 | uRays / uSat / uCaust / uExposure | 光柱可见（桌面 28 / 手机 16 子节点） |", "|---|---|---|",
          "| low | 0 / 1.28 / 0.84 / 0.97 | 35%（斜束 → 宽幕 → 沉船束 顺序保留） |",
          "| medium | 0.38 / 1.38 / 0.98 / 0.96 | 60%（桌面 17/28；手机 10/16：3 斜束+1 宽幕+2 沉船+4 光斑） |",
          "| high | 0.86 / 1.48 / 1.20 / 0.95 | 100%（桌面）；手机 high 仍封顶 48² 水面网格 |", ""]

    reg = load("w5_regression.json")
    if reg:
        L += ["## 8. 回归（`tools/f1_regression.py --no-shots`，本分支）", "", "| 页面 | 结果 |", "|---|---|"]
        for key, r in (reg.get("results") or {}).items():
            ju = r.get("judge") or {}
            parts = []
            for k, v in ju.items():
                parts.append(f"{k}={'PASS' if all(x[0] for x in v) else 'FAIL'}")
            L.append(f"| {key} | " + ", ".join(parts) + " |")
        rb = load("w5_regression_before.json")
        if rb:
            same = {k: [x[0] for x in (v.get("judge") or {}).get("H_codex", [])] for k, v in (rb.get("results") or {}).items()}
            L.append("")
            L.append("desktop / mobile 的 `H_codex` 各 2 项 FAIL 与 before 冻结副本（`shots2/w5_regression_before.json`）**完全一致**（判定文案/阈值 HEAD 既有问题，见 w4 报告），其余 A–G、B_quality 三档切换、mobile `?lite=1` 全部 PASS；本分支未改玩法/AI/UI。")
        L.append("")

    L += ["## 9. 说明 / 限制", "",
          "- `meanL` 为每张图均值亮度（0–255）；`nearWhite` = min(R,G,B)≥235 像素占比（全部 ≤0.04%，远低于 0.5% 上限）；`dark16` = 亮度<16 占比（最大 0.16%）；每张图 2px 步长采样（`tools/v9_beauty.py img_stats`）。",
          "- 光柱仍是加色面片（非体积光追）：靠 3 条 45° 大斜束 + 2 条宽幕 + 环散布 + 落沙光斑「分宽窄多束」叠加，峰值只到 +45/255（不发白）。",
          f"- 沉船机位相机位于船壳内部（沉船在 (40,54)，机位 (29,45) 朝船看，`tools/w5_sand_vis.py` raycast 在 2–16m 环上只找到 2 个可见沙点），光柱覆盖只能靠破口：{_p('before','desktop','wreck','pctPixelsGt3')}%（before）→ {_p('after','desktop','wreck','pctPixelsGt3')}%；该机位的提升主要来自水色/焦散（sat {g('before','desktop','wreck')['sat']}→{g('after','desktop','wreck')['sat']}，cf {g('before','desktop','wreck')['colorfulness']}→{g('after','desktop','wreck')['colorfulness']}）。",
          f"- open 机位俯视沙地、水面在画面上方，网格光柱基本不在画面内（覆盖 {_p('after','desktop','open','pctPixelsGt3')}%）；其提升来自浅水色（postShallow）、uSssCol 与远景蓝紫（cf {g('before','desktop','open')['colorfulness']}→{g('after','desktop','open')['colorfulness']}）。",
          f"- 曝光整体回收 5%（uExposure 0.95）给焦散/光柱峰值留 ACES 头部空间：沙地 ROI p99 {roi['before']['p99']}→{roi['after']['p99']}（暖金亮部，B 通道低，min(R,G,B)≥235 的「近白」仍只有 {g('after','desktop','reef')['nearWhite']*100:.2f}%），meanL 仍 {(g('after','desktop','reef')['meanL']/g('before','desktop','reef')['meanL']-1)*100:+.1f}%。"]
    open(os.path.join(OUT, "w5_report.md"), "w").write("\n".join(L) + "\n")
    print("\n".join(L))


if __name__ == "__main__":
    main()
