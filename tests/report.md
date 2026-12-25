# fish-evolve 统一测试报告

- 时间：2026-12-25 13:31:31；分支 `fish/stk1` @ `dc9a314`
- 运行：`tests/run_tests.py --only WORLD-011`（选择 --only WORLD-011）
- 耗时：**829.4s**；基础 URL：`http://127.0.0.1:62209/index.html`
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
| WORLD-011 | world | high | browser | **PASS** | 829.27 | desktop: 硬网格 1196 块/476147 三角 {'envcoral': 775, 'far': 38, 'crystal': 120, 'rock': 95, 'hcor': 167, 'wreck': 1}；实游 15 点（['canyon', 'coral', 'core', 'kelp', 'wreck'] 区，阶段 [0, 10, 20]，到点 8/15，7299 帧/87480 点检）；命中 鱼=0 相机=0 遮挡=0；最小间隙 鱼=0.56 相机=1.5292 离沙=4.5058；m... |
