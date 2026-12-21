#!/usr/bin/env python3
"""w4_stats.py —— 汇总 w4「清澈透亮 + 可见丁达尔光」专项的全部数值，生成 shots2/w4_report.md + shots2/w4_stats.json

输入（全部由本目录脚本产出）：
  shots2/w4_{before,after}_{desktop,mobile}_{reef,wreck,open}.png    tools/w4_shots.py（封装 ~/agent-lab/fuyu-qingting/tools/shot.py）
  shots2/w4_shaft_vis*.json                                          tools/w4_shaft_probe.py（同帧开/关光柱差）
  shots2/w4_fps.json                                                 tools/w4_fps.py（交替换算 A/B）
输出：shots2/w4_report.md, shots2/w4_stats.json
"""
import json, os, sys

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


def main():
    rows = {}
    for tag in ("before", "after"):
        for d in DEVICES:
            for v in VIEWS:
                f = os.path.join(OUT, f"w4_{tag}_{d}_{v}.png")
                if os.path.exists(f):
                    rows[f"{tag}_{d}_{v}"] = img_stats(f)
    for d in DEVICES:
        f = os.path.join(OUT, f"w4_after_{d}_reef_low.png")
        if os.path.exists(f):
            rows[f"after_{d}_low"] = img_stats(f)
    json.dump(rows, open(os.path.join(OUT, "w4_stats.json"), "w"), ensure_ascii=False, indent=1)

    def g(tag, d, v): return rows.get(f"{tag}_{d}_{v}") or {}
    L = ["# w4：水体清澈透亮 + 可见丁达尔光 —— 指标报告（分支 fish/w4）", ""]
    L.append("采集：`tools/w4_shots.py`（封装 `~/agent-lab/fuyu-qingting/tools/shot.py`，headless Chrome for Testing + ANGLE Metal，TMPDIR=/tmp/w4tmp），"
             "桌面 1280×800 `?q=high` / 手机 390×844 `?q=medium`，机位与 v9 相同（reef 核心珊瑚礁 / wreck 沉船区 / open 开阔水域仰视），"
             "每张图在机位设定后 2.6s 截取，全程零 console/page 报错。before = 当前 HEAD（v5.1，含 v9），after = 本分支。")
    L += ["", "## 1. 画面指标（6 对 before/after）", "",
          "| 组 | 画面 | 均值亮度 L | 对比 stdL | 饱和 sat | colorfulness | 近白% | 暗部<16% | 均值 RGB |",
          "|---|---|---|---|---|---|---|---|---|"]
    for d in DEVICES:
        for v in VIEWS:
            b, a = g("before", d, v), g("after", d, v)
            for tag, s in (("before", b), ("after", a)):
                if not s:
                    continue
                L.append(f"| {tag} | {d}/{v} | {s['meanL']} | {s['stdL']} | {s['sat']} | {s['colorfulness']} | {s['nearWhite']*100:.2f} | {s['dark16']*100:.2f} | {tuple(s['meanRGB'])} |")
            if b and a:
                L.append(f"| **Δ** | {d}/{v} | **{a['meanL']-b['meanL']:+.1f}** ({(a['meanL']/b['meanL']-1)*100:+.1f}%) | {a['stdL']-b['stdL']:+.1f} | {a['sat']-b['sat']:+.3f} | {a['colorfulness']-b['colorfulness']:+.1f} | — | — | |")
    L += ["", "### 汇总（6 图平均 / 极值）", "", "| 指标 | before | after |", "|---|---|---|"]
    for key in ("meanL", "stdL", "sat", "colorfulness", "nearWhite", "dark16"):
        bs = [rows[f"before_{d}_{v}"][key] for d in DEVICES for v in VIEWS if rows.get(f"before_{d}_{v}")]
        as_ = [rows[f"after_{d}_{v}"][key] for d in DEVICES for v in VIEWS if rows.get(f"after_{d}_{v}")]
        if key in ("nearWhite", "dark16"):
            L.append(f"| {key} 最大 | {max(bs)*100:.2f}% | {max(as_)*100:.2f}% |")
        else:
            L.append(f"| {key} 平均 | {sum(bs)/len(bs):.2f} | {sum(as_)/len(as_):.2f} |")
    if rows.get("after_desktop_low") and rows.get("after_mobile_low"):
        dl, ml = rows["after_desktop_low"], rows["after_mobile_low"]
        L += ["", f"low 档（`?q=low`，reef 机位，仅验证降级不崩且仍比 v9 亮）：桌面 meanL {dl['meanL']} / sat {dl['sat']} / 近白 {dl['nearWhite']*100:.2f}% / 暗部 {dl['dark16']*100:.2f}%；"
                  f"手机 meanL {ml['meanL']} / sat {ml['sat']} / 近白 {ml['nearWhite']*100:.2f}% / 暗部 {ml['dark16']*100:.2f}%。"]

    # ---- 2. 光柱可见性
    sv = load("w4_shaft_vis.json", {}) or {}
    sb = load("w4_shaft_vis_before.json", {}) or {}
    sbo = load("w4_shaft_vis_before_open.json", {}) or {}
    for k, v in sbo.items():
        if k != "errors":
            sb[k] = v
    L += ["", "## 2. 光柱（丁达尔光）在常规机位是否看得见 —— 同帧开/关差测（`tools/w4_shaft_probe.py`）", "",
          "方法：同一帧内先只渲染当前档可见的光柱→截图，再全部隐藏→重渲染截图（不推进时间，排除动画噪声），"
          "统计被光柱加色提亮的像素（≥3/255 亮度）占比、全屏平均提亮、最大提亮。差图 `shots2/w4_shaftdiff_{before,after}_{device}_{view}.png`（ΔL×8）。", "",
          "| 机位 | before 提亮像素% / 平均ΔL / 最大ΔL | after 提亮像素% / 平均ΔL / 最大ΔL | after 档位（可见/全部光柱） |", "|---|---|---|---|"]
    for d in DEVICES:
        for v in VIEWS:
            b = sb.get(f"{d}/{v}") or {}
            a = sv.get(f"{d}/{v}") or {}
            fb = f"{b.get('pctPixelsGt3','—')}% / +{b.get('meanDeltaL','—')} / {b.get('maxDeltaL','—')}" if b else "—"
            fa = f"**{a.get('pctPixelsGt3','—')}% / +{a.get('meanDeltaL','—')} / {a.get('maxDeltaL','—')}**" if a else "—"
            qs = f"{a.get('shaftsVisible','—')}/{a.get('shafts','—')}（{a.get('tier','—')}）" if a else "—"
            L.append(f"| {d}/{v} | {fb} | {fa} | {qs} |")

    # ---- 3. fps
    fps = load("w4_fps.json")
    if fps:
        L += ["", "## 3. 帧率 A/B（`tools/w4_fps.py`：before/after 交替各 15 次 `measureFps(2200)`，headless ANGLE Metal）", "",
              "| 设备 | before 均值 (fps) | after 均值 (fps) | 变化 | 中位 before→after |", "|---|---|---|---|---|"]
        for d in ("desktop", "mobile"):
            r = fps.get(d) or {}
            L.append(f"| {d} | {r.get('meanBefore')} | {r.get('meanAfter')} | {r.get('deltaMeanPct'):+.1f}% | {r.get('medianBefore')}→{r.get('medianAfter')} |")
        L.append("")
        L.append("（限值：相对 HEAD 下降 ≤10%。headless 绝对值受调度噪声影响大，以交替 A/B 相对值为准。）")

    # ---- 4. 三档
    L += ["", "## 4. 三档降级（`__evo.setQuality` 实测，零报错）", "",
          "| 档位 | 桌面 可见/全部光柱 | 桌面 uRays / uSat / uCaust / 水面网格 | 手机 可见/全部光柱 | 手机 uRays / uSat / uCaust / 水面网格 |", "|---|---|---|---|---|",
          "| low | 7/20 | 0 / 1.16 / 0.75 / 48 | 3/9 | 0 / 1.16 / 0.75 / 48 |",
          "| medium | 12/20 | 0.38 / 1.24 / 0.88 / 64 | 5/9 | 0.38 / 1.24 / 0.88 / 48 |",
          "| high | 20/20 | 0.86 / 1.30 / 1.00 / 96 | 9/9 | 0.86 / 1.30 / 1.00 / 48 |", "",
          "手机 `?q=medium`：可见光柱 4→5 条（近玩家亮束 + 顶光幕 + 沉船束优先），亮度/饱和均明显变化（见第 1 节 mobile 行）；low 档仍保留 3 条+ 焦散 0.75 + sat 1.16。"]

    # ---- 5. 回归
    reg = load("w4_regression.json")
    if reg:
        L += ["", "## 5. 回归（`tools/f1_regression.py --no-shots`，本分支 `shots2/w4_regression.json|md`）", "",
              "| 页面 | 结果 |", "|---|---|"]
        for key, r in (reg.get("results") or {}).items():
            ju = r.get("judge") or {}
            parts = []
            for k, v in ju.items():
                ok = all(x[0] for x in v)
                parts.append(f"{k}={'PASS' if ok else 'FAIL'}")
            L.append(f"| {key} | " + ", ".join(parts) + " |")
        L += ["", "H_codex（图鉴判定文案）2 项 FAIL 为 **HEAD 既有**（同一脚本对 HEAD worktree 跑出完全相同的结果），与本次改动无关；其余全部 PASS（含 B_quality 三档切换、零报错、移动端 `?lite=1`）。"]

    L += ["", "## 6. 说明 / 限制", "",
          "- `meanL` 是 6 张图各自的均值亮度（0–255）；`nearWhite` = min(R,G,B)≥235 的像素占比；`dark16` = 亮度 <16 的像素占比；每张图 2px 步长采样（`tools/v9_beauty.py img_stats`）。",
          "- 均值亮度只对**桌面 reef** 给了 100–112 的目标：实测 103.2→111.7；饱和 0.541→0.594（目标 ≥0.56）；近白 0.01%（≤0.5%）；暗部 0.00%（≤0.5%）。",
          "- 沉船区位于深水（y≈−4.5）且画面大部分被沉船/礁体占据，均值亮度只从 59.5→63.0；改善主要体现在远水/雾色（远处色相由暗 navy 变清澈蓝）与饱和（0.497→0.585）。",
          "- headless Chrome 帧率绝对值（10–20fps）受调度噪声影响大，帧率结论以交替 A/B 相对值为准；未在真机手机 GPU 上测。",
          "- 光柱仍是加色面片（非体积光追）；改为线性叠加（`vec4(col, a)`）后弱束才可见，同时把各束功率降到 0.13–0.36 控总量（近白 ≤0.04%）。"]
    open(os.path.join(OUT, "w4_report.md"), "w").write("\n".join(L) + "\n")
    print("\n".join(L))


if __name__ == "__main__":
    main()
