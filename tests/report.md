# fish-evolve 统一测试报告

- 时间：2026-12-22 03:05:44；分支 `fish/f2` @ `9394cbd`
- 运行：`tests/run_tests.py --only COMBAT-004 --base-url http://127.0.0.1:8955/index.html`（选择 --only COMBAT-004）
- 耗时：**20.7s**；基础 URL：`http://127.0.0.1:8955/index.html`
- 汇总：**1 用例** — PASS **1** · FAIL **0** · KNOWN_FAIL **0** · SKIP **0**
- 注：同一工具一次运行产出的多条用例共享该工具耗时；子报告/截图在 `tests/artifacts/run-*/`（未入库）。

## 分类统计

| 类别 | 总数 | PASS | FAIL | KNOWN_FAIL | SKIP |
|---|---:|---:|---:|---:|---:|
| combat | 1 | 1 | 0 | 0 | 0 |

## 当前失败项（FAIL）

无。

## 已知失败 / 既有工具问题（KNOWN_FAIL，不计入 FAIL）

无。

## 用例明细

| ID | 类别 | 级别 | 模式 | 状态 | 耗时(s) | 证据 |
|---|---|---|---|---|---:|---|
| COMBAT-004 | combat | high | browser | **PASS** | 20.67 | stills 6 种仅头端差分; 手机弱项(≤1)=['angler']; near.max=0.916; eat=0.92→0.305; afterEat=0.081; bite.predMax=0.836; npcEat.max=0.836; indep=True; checks 6/6 |
