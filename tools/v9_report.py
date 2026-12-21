#!/usr/bin/env python3
"""v9_report.py —— 读取 shots2/v9_stats.json + v9_{before,after}_{desktop,mobile}.json + v9_fps.json，生成 shots2/v9_report.md"""
import json, os

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
S = os.path.join(ROOT, "shots2")
stats = json.load(open(os.path.join(S, "v9_stats.json")))
fps = json.load(open(os.path.join(S, "v9_fps.json"))) if os.path.exists(os.path.join(S, "v9_fps.json")) else {}
VIEWS = [("reef", "核心珊瑚礁"), ("wreck", "沉船区"), ("open", "开阔水域仰视")]
DEVS = [("desktop", "桌面 1280×800 ?q=high"), ("mobile", "手机 390×844 ?q=medium")]


def g(tag, dev, v):
    return stats[f"v9_{tag}_{dev}_{v}.png"]


def pct(x):
    return f"{x * 100:.2f}%"


out = []
A = out.append
A("# v9 美丽度专项 · before / after 对比报告\n")
A("- 采集脚本：`tools/v9_beauty.py`（真实 `index.html`，Chrome for Testing headless + ANGLE Metal，CDP 截图）")
A("- `before` = `origin/main` @ 3bb53fc（HEAD，v4.8）；`after` = 本分支 `fish/v9` 工作区")
A("- 机位（or `__evo.cam` 轨道相机，玩家位置固定）：`reef` 核心珊瑚礁 (0, floor+2.6, -5) yaw −90° pitch 0.17；`wreck` 沉船区 (29, floor+2.6, 45) yaw −2.30 pitch 0.14；`open` 开阔水域 (62, 19.5, 22) pitch −0.27（镜头自下向上看水面/光柱）")
A("- 每张图在玩家周围额外 `spawnAt` 固定点缀鱼（同 before/after），减少随机刷鱼带来的差异；HUD 保留（玩家实际看到的样子）")
A("- 指标（全图像素，2px 步长）：均值 RGB、均值亮度 L、亮度标准差 stdL（对比度）、HSV 平均饱和度 sat、Hasler–Süsstrunk colorfulness、近白占比（R,G,B 全部 ≥235）、亮部 L≥240、暗部 L<16、色相桶（warm h<60°/≥330°、green 60–160°、cyan 160–200°、blue 200–265°、purple 265–330°，只统计饱和差 ≥34 且最大值 ≥60 的像素）\n")

A("## 1. 六张图指标（before → after）\n")
A("| 设备/机位 | 均值 RGB | 均值亮度 L | 对比度 stdL | 饱和度 sat | colorfulness | 近白占比 | 暗部<16 |")
A("|---|---|---|---|---|---|---|---|")
for dev, _ in DEVS:
    for v, vn in VIEWS:
        b, a = g("before", dev, v), g("after", dev, v)
        A(f"| {dev} · {vn} | {b['meanRGB']} → {a['meanRGB']} | {b['meanL']} → **{a['meanL']}** ({a['meanL'] / b['meanL'] * 100 - 100:+.1f}%) | {b['stdL']} → {a['stdL']} | {b['sat']} → **{a['sat']}** | {b['colorfulness']} → **{a['colorfulness']}** | {pct(b['nearWhite'])} → {pct(a['nearWhite'])} | {pct(b['dark16'])} → {pct(a['dark16'])} |")
A("")
A("### 汇总（6 张图平均 / 最大）\n")
A("| 指标 | before | after |")
A("|---|---|---|")
for key, fn in (("均值亮度 L", "mean"), ("对比度 stdL", "mean"), ("饱和度 sat", "mean"), ("colorfulness", "mean")):
    k = {"均值亮度 L": "meanL", "对比度 stdL": "stdL", "饱和度 sat": "sat", "colorfulness": "colorfulness"}[key]
    bv = sum(g("before", d, v)[k] for d, _ in DEVS for v, _ in VIEWS) / 6
    av = sum(g("after", d, v)[k] for d, _ in DEVS for v, _ in VIEWS) / 6
    A(f"| {key} | {bv:.2f} | **{av:.2f}** ({av / bv * 100 - 100:+.1f}%) |")
bw = max(g("before", d, v)["nearWhite"] for d, _ in DEVS for v, _ in VIEWS)
aw = max(g("after", d, v)["nearWhite"] for d, _ in DEVS for v, _ in VIEWS)
A(f"| 近白占比（最大值） | {pct(bw)} | **{pct(aw)}**（限值 ≤ 1%） |")
bd = max(g("before", d, v)["dark16"] for d, _ in DEVS for v, _ in VIEWS)
ad = max(g("after", d, v)["dark16"] for d, _ in DEVS for v, _ in VIEWS)
A(f"| 暗部<16（最大值） | {pct(bd)} | {pct(ad)} |")
A("")

A("## 2. 色相分层（像素占比：warm / green / cyan / blue / purple）\n")
A("| 设备/机位 | before | after | 读法 |")
A("|---|---|---|---|")
for dev, _ in DEVS:
    for v, vn in VIEWS:
        b, a = g("before", dev, v), g("after", dev, v)
        fb = f"{b['hueWarm']}/{b['hueGreen']}/{b['hueCyan']}/{b['hueBlue']}/{b['huePurple']}"
        fa = f"{a['hueWarm']}/{a['hueGreen']}/{a['hueCyan']}/{a['hueBlue']}/{a['huePurple']}"
        note = {"reef": "顶部深蓝→中段青绿→底部金色沙滩；珊瑚粉/紫/黄占比上升",
                "wreck": "蓝青罩水 + 暖沙亮斑；暗部抬升偏青绿",
                "open": "仰视水面由纯青转向 青→蓝 两层，暖金太阳核"}[v]
        A(f"| {dev} · {vn} | {fb} | **{fa}** | {note} |")
A("")
A("注：`reef` 的 green 桶下降不是绿色变少——是原来偏黄绿的沙子（h≈80°）变成阳光暖金沙（h≈50°，计入 warm），青绿主色转入 cyan 桶（cyan+green 合计 31%→38%）。`purple` 在桌面 `reef` 首次出现（新增紫/蓝紫珊瑚）。\n")

A("## 3. 帧率（交替 A/B，同机同时段，`tools/v9_fps.py` → `shots2/v9_fps.json`）\n")
A("| 设备 | before 均值 fps | after 均值 fps | 变化 | 限值 |")
A("|---|---|---|---|---|")
for dev, _ in DEVS:
    if dev in fps:
        f = fps[dev]
        ok = "通过" if f["deltaMeanPct"] >= -15 else "超标"
        A(f"| {dev} | {f['meanBefore']} | {f['meanAfter']} | **{f['deltaMeanPct']:+.1f}%** | ≥ −15% {ok} |")
A("")
A("说明：headless Chrome 的 rAF 帧率绝对值受整机负载影响很大（同一份代码不同时段 13~26 fps 都出现过），所以帧率结论以「before / after 交替运行各 10 次 2.2s 采样」的均值对比为准；两轮独立 A/B 分别为 桌面 −0.4% / 手机 +1.1% 与 桌面 −2.7% / 手机 0.0%。`tools/v9_beauty.py` 同次运行内记录的单次 fps（before 24.0/26.1 vs after 14.1/13.5）差异来自采样时段不同，不代表代码回归。Draw call：桌面 high 139→142（+3：鱼群 ×2 + 气泡串 ×1），手机 medium 108→108。\n")

A("## 4. 三档画质（`?q=low|medium|high` 切换零报错；`__evo.qualityInfo()`）\n")
A("| 版本/设备/档位 | pixelRatio | uRays | uDof | uSat | uCA | uCaust | 沙丁鱼 | 气泡串 | 光柱(总/可见) | 水面网格 |")
A("|---|---|---|---|---|---|---|---|---|---|---|")


def _v(q, k):
    x = q.get(k)
    return "—" if x is None else x


for tag in ("before", "after"):
    for dev, _ in DEVS:
        j = json.load(open(os.path.join(S, f"v9_{tag}_{dev}.json")))
        for t in ("low", "medium", "high"):
            q = j["tiers"][t]
            fish = f"{q['fish']}/{q['fishMax']}" if q.get("fish") is not None else "—"
            bub = f"{q['bub']}/{q['bubMax']}" if q.get("bub") is not None else "—"
            sh = f"{q['shafts']}/{q['shaftsVisible']}" if q.get("shafts") is not None else "—"
            A(f"| {tag} {dev} {t} | {_v(q, 'pr')} | {_v(q, 'rays')} | {_v(q, 'dof')} | {_v(q, 'sat')} | {_v(q, 'ca')} | {_v(q, 'caust')} | {fish} | {bub} | {sh} | {_v(q, 'water')} |")
A("")
A("after 档位参数（`main.js` Q_PRESET + `env.js setBeauty`）：low `fishK 0.25 / bubK 0 / ca 0 / sat 1.06 / caust 0.75`；medium `0.5 / 0.6 / 0.5 / 1.12 / 0.88`；high `1 / 1 / 1 / 1.16 / 1`。光柱总数桌面 14→18、手机 5→6（可见数量继续按 shaftsK 裁剪）。\n")

A("## 5. 零报错\n")
for tag in ("before", "after"):
    for dev, _ in DEVS:
        j = json.load(open(os.path.join(S, f"v9_{tag}_{dev}.json")))
        A(f"- {tag} / {dev}: errors={j['errors']} pageErrors={j['pageErrors']}")
A("")
A("## 6. 可视化验证（鱼群/气泡确实在画面里）\n")
A("- `__evo.scene` 中 `sardineSchool` ×2：instanceCount 46 + 30（桌面 high），材质着色器在 `renderer.info.programs` 中正常编译（41 个 program，无 WebGL 警告）； reef 机位下投影到视口内的鱼 13 条（距离 11–14.5m ≈ 20–35px 长），frustumCulled=false。`bubbleVents` drawRange=24 且 visible。")
A("")
A("## 7. 改动数值清单（详见 README「v9」一节）\n")
A("- `main.js` post：uExposure 0.96→1.0；uSat 1.07→1.16（low 1.06 / med 1.12）；uCA 边缘色散 0→1.0（med 0.5 / low 0）；焦散项 `0.62 × (0.82,1.0,0.95)` → `0.86 × (1.0,0.94,0.78)`（尺度 0.62/1.05 → 0.52/0.93，第二层 0.22→0.30）；光柱后期 2.2→2.05 且色带 `(0.78,0.99,1.0)` → 近太阳 `(1.0,0.92,0.76)` / 远处 `(0.6,0.94,1.0)`；远景去饱和 0.40→0.52 + 雾色 `(1.0,1.04,1.24)`（偏蓝紫）；暗角 `mix(0.82,1,0.82)` → `mix((0.70,0.84,0.92),1,v)`；新增加近景提亮 `× (1.075,1.06,0.99)`（nearK，5–24m）；分离色调 shadow `(0.925,1.015,1.05)`→`(0.91,1.02,1.06)`、high `(1.05,1.015,0.945)`→`(1.06,1.02,0.925)`；对比 S 曲线 0.14→0.20；暗部蓝靛托底 `+(0.004,0.010,0.024)`。")
A("- `main.js` DEPTH_FX：fogDeep/Mid/Shallow `0x06131f/0x1c7d9c/0x55c0d2` → `0x081a3a/0x1886b4/0x66d2d4`；postDeep/Mid/Shallow `(0.008,0.036,0.082)/(0.026,0.145,0.215)/(0.050,0.235,0.285)` → `(0.010,0.040,0.118)/(0.024,0.150,0.262)/(0.058,0.250,0.262)`；hemi 0.80/1.32/1.66→0.88/1.38/1.70；sun 1.35/2.85/3.40→1.45/2.94/3.42；exp 1.12/1.34/1.38→1.28/1.39/1.42；rim 0.46/0.62/0.74→0.54/0.68/0.80；fill 0.20/0.30/0.37→0.25/0.35/0.41。")
A("- `env.js`：background/fog 默认值 `0x061c29/0x1c7d9c` → `0x061a33/0x1886b4`；穹顶 abyss/deep/mid/hi/top 提高蓝通道（如 deep `(0.005,0.031,0.058)`→`(0.008,0.042,0.110)`）；太阳方向加暖金核 `(0.24,0.23,0.11)·pow(s,14)·0.5`；灯光色 hemi 0x234a58 地面 / rim 0x3fa8e0 / fill 0x62b0c8；焦散注入 `vec3(0.62,0.56,0.36)·min(ca,2.4)`（原 `(0.30,0.54,0.46)·min(ca,2.2)`），尺度 0.165→0.150，距离衰减 12–72→14–80，强度 sand 1.15→1.38 / rock 0.55→0.68 / coral 0.32→0.42；珊瑚 PAL 6→8 色（粉/橙/紫/青绿/黄/红/蓝紫/嫩绿，根部暗保留），FAN_PAL 4→6 色；新增 GPU 沙丁鱼群 ×2 + 气泡泉眼 ×4（`setBeauty/beautyInfo`）。")
A("- `reefwater.js`：光柱 N 5/14→6/18，三档宽度/功率（宽 0.64 / 中 0.80 / 窄 0.92，原 0.72/0.85），顶部暖色混合 `(1.0,0.97,0.90)×(0.10+0.10uCrest)` → `(1.0,0.94,0.80)×(0.16+0.14uCrest)`。")
A("- `flora.js` CORAL_PAL 14 组提饱和（根部暗色基本保留）；`zones.js` 程序化珊瑚 tint 6 种粉彩→10 种多色（粉/橙/紫/青绿/黄/红/蓝/品红/薄荷 + 白模）。")
A("- `min/*.js` 已用 `tools/minify.sh` 重压（terser 压缩/混淆，node --check 全部通过）。")
A("")
A("## 8. 限制\n")
A("- 帧率只在 headless Chrome（ANGLE Metal）上测，绝对值低（13–26 fps）且噪声大，未在真机手机 GPU 上测；结论依赖交替 A/B 相对值。")
A("- 沙丁鱼群是装饰性 GPU 实例（每群 15 三角形），不参与玩法/AI/碰撞，不加名字标签；低画质只保留 25%。")
A("- 焦散仍是屏幕空间近似（后期 + 材质注入各一套），不是真体积光追；强度已经「克制提升」以免沙地过曝。")
A("- 沉船区机位本来就处于深水（y≈−4.5），meanL 仍仅 59（桌面）/72（手机），属于「深海暗调」，没有强行拉亮到礁盘水平。")
A("- 近白占比用「R,G,B 全部 ≥235」定义；若用亮度 >245 口径数字会更小。")

open(os.path.join(S, "v9_report.md"), "w").write("\n".join(out) + "\n")
print("wrote", os.path.join(S, "v9_report.md"), len(out), "lines")
