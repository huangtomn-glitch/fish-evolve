# fish-evolve 统一测试报告

- 时间：2026-12-26 06:13:53；分支 `fish/fixqa3` @ `f0f7333`
- 运行：`tests/run_tests.py --only WORLD-008`（选择 --only WORLD-008）
- 耗时：**287.1s**；基础 URL：`http://127.0.0.1:51935/index.html`
- 汇总：**1 用例** — PASS **1** · FAIL **0** · KNOWN_FAIL **0** · SKIP **0**
- 注：同一工具一次运行产出的多条用例共享该工具耗时；子报告/截图在 `tests/artifacts/run-*/`（未入库）。

## 分类统计

| 类别 | 总数 | PASS | FAIL | KNOWN_FAIL | SKIP |
|---|---:|---:|---:|---:|---:|
| world | 1 | 1 | 0 | 0 | 0 |

## 当前失败项（FAIL）

无。

## 已知失败 / 既有工具问题（KNOWN_FAIL，不计入 FAIL）

无。

## 用例明细

| ID | 类别 | 级别 | 模式 | 状态 | 耗时(s) | 证据 |
|---|---|---|---|---|---:|---|
| WORLD-008 | world | high | browser | **PASS** | 286.67 | 穷举审计 262 块（活石 80/glb 礁石 14/flora 中石 1/glb 硬质珊瑚 22/flora 硬质珊瑚 145）：无碰撞石头=0；s0 stage0 len=1.6m rb=0.48 hh=0.31：8 块/4 种/24 次，最大穿透=0m，最小间隙=0m；s14 stage14 len=9.08m rb=2.72 hh=5.91：12 块/6 种/24 次，最大穿透=0m，最小间隙=0.89m；flora 2 向 maxPen=0m；coral 2 向 maxPen=0m；硬质珊瑚 27 ... |
