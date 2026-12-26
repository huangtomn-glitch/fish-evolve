# fish-evolve 统一测试报告

- 时间：2026-12-26 10:52:10；分支 `fish/fixqa4` @ `dff6e1a`
- 运行：`tests/run_tests.py --only STATIC-008,WORLD-014,UI-005,GP-009`（选择 --only STATIC-008,WORLD-014,UI-005,GP-009）
- 耗时：**133.0s**；基础 URL：`http://127.0.0.1:63876/index.html`
- 汇总：**4 用例** — PASS **4** · FAIL **0** · KNOWN_FAIL **0** · SKIP **0**
- 注：同一工具一次运行产出的多条用例共享该工具耗时；子报告/截图在 `tests/artifacts/run-*/`（未入库）。

## 分类统计

| 类别 | 总数 | PASS | FAIL | KNOWN_FAIL | SKIP |
|---|---:|---:|---:|---:|---:|
| quality | 1 | 1 | 0 | 0 | 0 |
| static | 1 | 1 | 0 | 0 | 0 |
| ui | 1 | 1 | 0 | 0 | 0 |
| world | 1 | 1 | 0 | 0 | 0 |

## 当前失败项（FAIL）

无。

## 已知失败 / 既有工具问题（KNOWN_FAIL，不计入 FAIL）

无。

## 用例明细

| ID | 类别 | 级别 | 模式 | 状态 | 耗时(s) | 证据 |
|---|---|---|---|---|---:|---|
| STATIC-008 | static | high | auto | **PASS** | 1.44 | 9/9 min 与源重压逐字节一致 |
| UI-005 | ui | medium | browser | **PASS** | 16.99 | 390x844 tl-b=183px 可见块=11 重叠对=0；360x640 tl-b=201px 可见块=10 重叠对=0；844x390 tl-b=156px 可见块=11 重叠对=0；1280x800 tl-b=189px 可见块=11 重叠对=0 |
| WORLD-014 | world | high | browser | **PASS** | 14.35 | desktop 阶段0：42 对（pass 16 / 假堵 0 / 真窄 6 / 灰 1 / clutter 19 / trapped 0 / stuckFake 5 / 穿刺 0 penMax=0m / wedge 0）；desktop 阶段14：42 对（pass 5 / 假堵 0 / 真窄 1 / 灰 0 / clutter 36 / trapped 0 / stuckFake 1 / 穿刺 0 penMax=0m / wedge 0）；mobile 阶段0：8 对（pass 1 / 假堵 0 / 真窄... |
| GP-009 | quality | high | browser | **PASS** | 100.13 | desktop: 拖拽 0.0026 rad/px（旧 0.006，−57%）200px→-0.52rad；阻尼 首帧0.352/3帧到90%；60帧二阶差 0.02542 vs 硬跟 0.096（0.265×）；follow 1s↺ 相机/鱼=0.743（滞后 1.438，追平 0.7s）；循环 follow→fp→orbit→follow…；过渡 切FP 0.3s/7帧 步长比 0.251 FOV 44→72；FP 相机在鱼头 误差 0m 朝向误差 0rad FOV 72 隐藏自身=True 准星=Tru... |
