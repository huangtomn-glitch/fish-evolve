# fish-evolve 统一测试报告

- 时间：2026-12-26 05:20:33；分支 `fish/fixqa2` @ `a86282d`
- 运行：`tests/run_tests.py --only WORLD-012,WORLD-013,WORLD-014,UI-005,STATIC-008`（选择 --only WORLD-012,WORLD-013,WORLD-014,UI-005,STATIC-008）
- 耗时：**44.6s**；基础 URL：`http://127.0.0.1:53682/index.html`
- 汇总：**5 用例** — PASS **5** · FAIL **0** · KNOWN_FAIL **0** · SKIP **0**
- 注：同一工具一次运行产出的多条用例共享该工具耗时；子报告/截图在 `tests/artifacts/run-*/`（未入库）。

## 分类统计

| 类别 | 总数 | PASS | FAIL | KNOWN_FAIL | SKIP |
|---|---:|---:|---:|---:|---:|
| static | 1 | 1 | 0 | 0 | 0 |
| ui | 1 | 1 | 0 | 0 | 0 |
| world | 3 | 3 | 0 | 0 | 0 |

## 当前失败项（FAIL）

无。

## 已知失败 / 既有工具问题（KNOWN_FAIL，不计入 FAIL）

无。

## 用例明细

| ID | 类别 | 级别 | 模式 | 状态 | 耗时(s) | 证据 |
|---|---|---|---|---|---:|---|
| STATIC-008 | static | high | auto | **PASS** | 1.45 | 9/9 min 与源重压逐字节一致 |
| UI-005 | ui | medium | browser | **PASS** | 16.24 | 390x844 tl-b=183px 可见块=11 重叠对=0；360x640 tl-b=201px 可见块=10 重叠对=0；844x390 tl-b=156px 可见块=11 重叠对=0；1280x800 tl-b=189px 可见块=11 重叠对=0 |
| WORLD-012 | world | high | browser | **PASS** | 6.83 | desktop: 实例 670（glb 29 / fg 60 / flora 581；kelp 339；coral 7 类齐）底部9点 maxGap 最大=-0.009m，悬浮(>0.06)=0；seat 下压 284/670 实例 maxSink=0.6m overflow=1；mobile: 实例 312（glb 14 / fg 18 / flora 280；kelp 158；coral 7 类齐）底部9点 maxGap 最大=-0.02m，悬浮(>0.06)=0；seat 下压 121/312 实例 m... |
| WORLD-013 | world | high | browser | **PASS** | 7.12 | desktop: 部件 2120（29 类；env.hard 53 / env.fan 16 / 石子 108 贝壳 40 / hood kelp 275 / 水晶 120 / rd.coral 14 rd.grass 88 rd.moss 13 / zone.flora.kelp 339）底部9点 maxGap 最大=-0.02m；悬浮(>0.06)=0；根未插=0；锚定 rockbase/env/gw 悬浮=[0, 0, 0]；mobile: 部件 1078（29 类；env.hard 33 / env.... |
| WORLD-014 | world | high | browser | **PASS** | 12.87 | desktop 阶段0：42 对（pass 16 / 假堵 0 / 真窄 6 / 灰 1 / clutter 19 / trapped 0 / stuckFake 5 / 穿刺 0 penMax=0m / wedge 0）；desktop 阶段14：42 对（pass 5 / 假堵 0 / 真窄 1 / 灰 0 / clutter 36 / trapped 0 / stuckFake 1 / 穿刺 0 penMax=0m / wedge 0）；mobile 阶段0：8 对（pass 1 / 假堵 0 / 真窄... |
