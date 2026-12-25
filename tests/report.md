# fish-evolve 统一测试报告

- 时间：2026-12-26 07:37:10；分支 `fish/fixqa3` @ `c8ab67c`
- 运行：`tests/run_tests.py --only LB-002`（选择 --only LB-002）
- 耗时：**85.7s**；基础 URL：`http://127.0.0.1:53626/index.html`
- 汇总：**1 用例** — PASS **1** · FAIL **0** · KNOWN_FAIL **0** · SKIP **0**
- 注：同一工具一次运行产出的多条用例共享该工具耗时；子报告/截图在 `tests/artifacts/run-*/`（未入库）。

## 分类统计

| 类别 | 总数 | PASS | FAIL | KNOWN_FAIL | SKIP |
|---|---:|---:|---:|---:|---:|
| leaderboard | 1 | 1 | 0 | 0 | 0 |

## 当前失败项（FAIL）

无。

## 已知失败 / 既有工具问题（KNOWN_FAIL，不计入 FAIL）

无。

## 用例明细

| ID | 类别 | 级别 | 模式 | 状态 | 耗时(s) | 证据 |
|---|---|---|---|---|---:|---|
| LB-002 | leaderboard | high | browser | **PASS** | 85.27 | desktop: 登记卡→存「深海测试员#2026」(uuid)→刷新不再弹→开始页排行榜可开→HUD 昵称(游戏内无 #btn-lb)→改名卡 Esc→结算 榜位#6/共7人→POST 1 次(含 OPTIONS 预检)→排行榜 7 行(meIdx 5；体长榜#1=星砂拾贝人 meIdx 6)→切回得分榜→刷新→关闭/结算入口重开/Esc；HUD 重叠=0、scrollW≤vw；mobile: 登记卡→存「深海测试员#2026」(uuid)→刷新不再弹→开始页排行榜可开→HUD 昵称(游戏内无 #btn-l... |
