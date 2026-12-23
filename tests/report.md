# fish-evolve 统一测试报告

- 时间：2026-12-23 12:06:29；分支 `fish/c6` @ `e8f9929`
- 运行：`tests/run_tests.py --only WORLD-008,WORLD-010`（选择 --only WORLD-008,WORLD-010）
- 耗时：**341.9s**；基础 URL：`http://127.0.0.1:61549/index.html`
- 汇总：**2 用例** — PASS **1** · FAIL **1** · KNOWN_FAIL **0** · SKIP **0**
- 注：同一工具一次运行产出的多条用例共享该工具耗时；子报告/截图在 `tests/artifacts/run-*/`（未入库）。

## 分类统计

| 类别 | 总数 | PASS | FAIL | KNOWN_FAIL | SKIP |
|---|---:|---:|---:|---:|---:|
| world | 2 | 1 | 1 | 0 | 0 |

## 当前失败项（FAIL）

- **WORLD-008** 探针岩石/硬质珊瑚碰撞不穿模（r3+v5.10+v6.1）：穷举可见石头+硬质珊瑚覆盖 + stage0/14/20 撞石撞珊瑚 + 鼻/尾端点 + dash 防隧穿 + 手机（world/browser）— 穷举审计 262 块（活石 80/glb 礁石 14/flora 中石 1/glb 硬质珊瑚 22/flora 硬质珊瑚 145）：无碰撞石头=0；s0 stage0 len=1.6m rb=0.74 hh=0.31：8 块/4 种/24 次，最大穿透=0m，最小间隙=1m；s14 stage14 len=9.08m rb=4.18 hh=5.91：12 块/6 种/24 次，最大穿透=0m，最小间隙=4.26m；flora 2 向 maxPen=0m；coral 2 向 maxPen=0m；硬质珊瑚 20 次/7 类/stage [0, 14, 20]：maxPen=0m，鼻尾端点=0m，minGap=0.96m；原地转身 ×3（stage14/20 硬质珊瑚+活石）：鼻/尾端点=0；dash ×12（s0/s14/s20 水平+斜俯冲+硬质珊瑚）maxPen=0 鼻尾端点=0 子步=41；push0 live=0 coral=0 flora=0 glbcoral=0 floracoral=0；俯冲落顶 maxPen=0 minAbove=0.01；掠食者 reef_rock_c fl=2.16 穿透=0m 状态=['ALERT', 'HUNT'] 位移=1.33m 最近=8.18m/9.47m；glb 礁石 14/14 有分层碰撞；glb 硬质珊瑚 22/22 有分层碰撞；手机审计 128 块（活石 37/礁石 8/flora 1/glb 硬质珊瑚 10/flora 硬质珊瑚 72）无碰撞=0；手机 390×844：6 次/2 块，最大穿透=0m，最小间隙=0.96m，glb 礁石 8/8；fps=13.3 | FAIL: 活石分层碰撞 77/80

## 已知失败 / 既有工具问题（KNOWN_FAIL，不计入 FAIL）

无。

## 用例明细

| ID | 类别 | 级别 | 模式 | 状态 | 耗时(s) | 证据 |
|---|---|---|---|---|---:|---|
| WORLD-008 | world | high | browser | **FAIL** | 211.85 | 穷举审计 262 块（活石 80/glb 礁石 14/flora 中石 1/glb 硬质珊瑚 22/flora 硬质珊瑚 145）：无碰撞石头=0；s0 stage0 len=1.6m rb=0.74 hh=0.31：8 块/4 种/24 次，最大穿透=0m，最小间隙=1m；s14 stage14 len=9.08m rb=4.18 hh=5.91：12 块/6 种/24 次，最大穿透=0m，最小间隙=4.26m；flora 2 向 maxPen=0m；coral 2 向 maxPen=0m；硬质珊瑚 20 ... |
| WORLD-010 | world | high | browser | **PASS** | 129.78 | desktop: 279 块全量（视觉 262+沉船 17；单层保守 262、vBad=0）逐块 27900 路径 PASS 279/279 maxBody=0.0001 maxTip=0.0081 子步=31538；真实网格 786 点/0 命中；相机 25 点/400 帧入柱=0m 遮挡=0m 离沙=1.87m；mobile: 145 块全量（视觉 128+沉船 17；单层保守 128、vBad=0）逐块 5800 路径 PASS 145/145 maxBody=0 maxTip=0.0003 子步=59... |
