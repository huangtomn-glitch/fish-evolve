# w4：水体清澈透亮 + 可见丁达尔光 —— 指标报告（分支 fish/w4）

采集：`tools/w4_shots.py`（封装 `~/agent-lab/fuyu-qingting/tools/shot.py`，headless Chrome for Testing + ANGLE Metal，TMPDIR=/tmp/w4tmp），桌面 1280×800 `?q=high` / 手机 390×844 `?q=medium`，机位与 v9 相同（reef 核心珊瑚礁 / wreck 沉船区 / open 开阔水域仰视），每张图在机位设定后 2.6s 截取，全程零 console/page 报错。before = 当前 HEAD（v5.1，含 v9），after = 本分支。

## 1. 画面指标（6 对 before/after）

| 组 | 画面 | 均值亮度 L | 对比 stdL | 饱和 sat | colorfulness | 近白% | 暗部<16% | 均值 RGB |
|---|---|---|---|---|---|---|---|---|
| before | desktop/reef | 103.2 | 59.8 | 0.541 | 52.09 | 0.01 | 0.02 | (88.0, 108.6, 94.1) |
| after | desktop/reef | 111.7 | 56.1 | 0.594 | 65.34 | 0.01 | 0.00 | (87.6, 119.4, 106.2) |
| **Δ** | desktop/reef | **+8.5** (+8.2%) | -3.7 | +0.053 | +13.2 | — | — | |
| before | desktop/wreck | 59.5 | 37.3 | 0.497 | 29.35 | 0.01 | 0.21 | (40.0, 64.9, 63.2) |
| after | desktop/wreck | 63.0 | 38.0 | 0.585 | 37.44 | 0.01 | 0.05 | (36.9, 70.0, 70.9) |
| **Δ** | desktop/wreck | **+3.5** (+5.9%) | +0.7 | +0.088 | +8.1 | — | — | |
| before | desktop/open | 104.1 | 22.2 | 0.656 | 73.68 | 0.01 | 0.00 | (49.3, 117.1, 136.7) |
| after | desktop/open | 113.2 | 23.3 | 0.757 | 97.06 | 0.01 | 0.00 | (39.6, 130.8, 155.8) |
| **Δ** | desktop/open | **+9.1** (+8.7%) | +1.1 | +0.101 | +23.4 | — | — | |
| before | mobile/reef | 104.2 | 57.4 | 0.556 | 57.26 | 0.04 | 0.01 | (92.2, 108.7, 94.4) |
| after | mobile/reef | 110.3 | 54.6 | 0.597 | 68.11 | 0.04 | 0.01 | (92.3, 116.5, 102.3) |
| **Δ** | mobile/reef | **+6.1** (+5.9%) | -2.8 | +0.041 | +10.9 | — | — | |
| before | mobile/wreck | 72.3 | 59.3 | 0.519 | 37.28 | 0.04 | 0.34 | (57.6, 76.7, 71.9) |
| after | mobile/wreck | 73.3 | 58.3 | 0.591 | 44.16 | 0.04 | 0.24 | (54.8, 78.6, 75.1) |
| **Δ** | mobile/wreck | **+1.0** (+1.4%) | -1.0 | +0.072 | +6.9 | — | — | |
| before | mobile/open | 101.4 | 32.8 | 0.624 | 65.45 | 0.04 | 0.01 | (53.6, 112.8, 128.9) |
| after | mobile/open | 108.4 | 31.9 | 0.716 | 85.21 | 0.04 | 0.01 | (45.0, 123.7, 144.4) |
| **Δ** | mobile/open | **+7.0** (+6.9%) | -0.9 | +0.092 | +19.8 | — | — | |

### 汇总（6 图平均 / 极值）

| 指标 | before | after |
|---|---|---|
| meanL 平均 | 90.78 | 96.65 |
| stdL 平均 | 44.80 | 43.70 |
| sat 平均 | 0.57 | 0.64 |
| colorfulness 平均 | 52.52 | 66.22 |
| nearWhite 最大 | 0.04% | 0.04% |
| dark16 最大 | 0.34% | 0.24% |

low 档（`?q=low`，reef 机位，仅验证降级不崩且仍比 v9 亮）：桌面 meanL 105.8 / sat 0.562 / 近白 0.01% / 暗部 0.02%；手机 meanL 108.8 / sat 0.578 / 近白 0.04% / 暗部 0.01%。

## 2. 光柱（丁达尔光）在常规机位是否看得见 —— 同帧开/关差测（`tools/w4_shaft_probe.py`）

方法：同一帧内先只渲染当前档可见的光柱→截图，再全部隐藏→重渲染截图（不推进时间，排除动画噪声），统计被光柱加色提亮的像素（≥3/255 亮度）占比、全屏平均提亮、最大提亮。差图 `shots2/w4_shaftdiff_{before,after}_{device}_{view}.png`（ΔL×8）。

| 机位 | before 提亮像素% / 平均ΔL / 最大ΔL | after 提亮像素% / 平均ΔL / 最大ΔL | after 档位（可见/全部光柱） |
|---|---|---|---|
| desktop/reef | 0.0% / +0.0 / 1 | **27.6% / +3.1 / 25** | 20/20（high） |
| desktop/wreck | 0.0% / +0.0 / 0 | **20.8% / +1.12 / 36** | 20/20（high） |
| desktop/open | 0.0% / +0.05 / 2 | **2.4% / +0.21 / 8** | 20/20（high） |
| mobile/reef | 0.0% / +0.0 / 0 | **21.7% / +2.26 / 21** | 5/9（medium） |
| mobile/wreck | 0.0% / +0.0 / 0 | **17.0% / +1.07 / 14** | 5/9（medium） |
| mobile/open | 0.0% / +0.0 / 0 | **1.7% / +0.14 / 4** | 5/9（medium） |

## 3. 帧率 A/B（`tools/w4_fps.py`：before/after 交替各 15 次 `measureFps(2200)`，headless ANGLE Metal）

| 设备 | before 均值 (fps) | after 均值 (fps) | 变化 | 中位 before→after |
|---|---|---|---|---|
| desktop | 10.3 | 11.2 | +8.7% | 10.6→10.8 |
| mobile | 13.0 | 13.2 | +1.5% | 13→13.1 |

（限值：相对 HEAD 下降 ≤10%。headless 绝对值受调度噪声影响大，以交替 A/B 相对值为准。）

## 4. 三档降级（`__evo.setQuality` 实测，零报错）

| 档位 | 桌面 可见/全部光柱 | 桌面 uRays / uSat / uCaust / 水面网格 | 手机 可见/全部光柱 | 手机 uRays / uSat / uCaust / 水面网格 |
|---|---|---|---|---|
| low | 7/20 | 0 / 1.16 / 0.75 / 48 | 3/9 | 0 / 1.16 / 0.75 / 48 |
| medium | 12/20 | 0.38 / 1.24 / 0.88 / 64 | 5/9 | 0.38 / 1.24 / 0.88 / 48 |
| high | 20/20 | 0.86 / 1.30 / 1.00 / 96 | 9/9 | 0.86 / 1.30 / 1.00 / 48 |

手机 `?q=medium`：可见光柱 4→5 条（近玩家亮束 + 顶光幕 + 沉船束优先），亮度/饱和均明显变化（见第 1 节 mobile 行）；low 档仍保留 3 条+ 焦散 0.75 + sat 1.16。

## 5. 回归（`tools/f1_regression.py --no-shots`，本分支 `shots2/w4_regression.json|md`）

| 页面 | 结果 |
|---|---|
| desktop | A_boot=PASS, A_start=PASS, B_quality=PASS, C_evolve_chain=PASS, D_eat_bite_jaw=PASS, E_stealth=PASS, F_zone_unlock=PASS, G_npc_eco=PASS, H_codex=FAIL |
| mobile | A_boot=PASS, A_start=PASS, B_quality=PASS, C_evolve_chain=PASS, D_eat_bite_jaw=PASS, E_stealth=PASS, F_zone_unlock=PASS, G_npc_eco=PASS, H_codex=FAIL |
| mobile_lite | A_boot=PASS, I_lite_high_vertex=PASS |

H_codex（图鉴判定文案）2 项 FAIL 为 **HEAD 既有**（同一脚本对 HEAD worktree 跑出完全相同的结果），与本次改动无关；其余全部 PASS（含 B_quality 三档切换、零报错、移动端 `?lite=1`）。

## 6. 说明 / 限制

- `meanL` 是 6 张图各自的均值亮度（0–255）；`nearWhite` = min(R,G,B)≥235 的像素占比；`dark16` = 亮度 <16 的像素占比；每张图 2px 步长采样（`tools/v9_beauty.py img_stats`）。
- 均值亮度只对**桌面 reef** 给了 100–112 的目标：实测 103.2→111.7；饱和 0.541→0.594（目标 ≥0.56）；近白 0.01%（≤0.5%）；暗部 0.00%（≤0.5%）。
- 沉船区位于深水（y≈−4.5）且画面大部分被沉船/礁体占据，均值亮度只从 59.5→63.0；改善主要体现在远水/雾色（远处色相由暗 navy 变清澈蓝）与饱和（0.497→0.585）。
- headless Chrome 帧率绝对值（10–20fps）受调度噪声影响大，帧率结论以交替 A/B 相对值为准；未在真机手机 GPU 上测。
- 光柱仍是加色面片（非体积光追）；改为线性叠加（`vec4(col, a)`）后弱束才可见，同时把各束功率降到 0.13–0.36 控总量（近白 ≤0.04%）。
