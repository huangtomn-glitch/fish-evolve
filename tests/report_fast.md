# fish-evolve 统一测试报告

- 时间：2026-12-22 02:04:49；分支 `fish/t2` @ `f98e292`
- 运行：`tests/run_tests.py --fast`（选择 --fast）
- 耗时：**76.7s**；基础 URL：`http://127.0.0.1:54043/index.html`
- 汇总：**26 用例** — PASS **23** · FAIL **1** · KNOWN_FAIL **2** · SKIP **0**
- 注：同一工具一次运行产出的多条用例共享该工具耗时；子报告/截图在 `tests/artifacts/run-*/`（未入库）。

## 分类统计

| 类别 | 总数 | PASS | FAIL | KNOWN_FAIL | SKIP |
|---|---:|---:|---:|---:|---:|
| ai | 1 | 1 | 0 | 0 | 0 |
| asset | 1 | 1 | 0 | 0 | 0 |
| boot | 2 | 2 | 0 | 0 | 0 |
| combat | 2 | 2 | 0 | 0 | 0 |
| evolve | 1 | 1 | 0 | 0 | 0 |
| quality | 1 | 1 | 0 | 0 | 0 |
| static | 15 | 13 | 1 | 1 | 0 |
| ui | 1 | 0 | 0 | 1 | 0 |
| world | 2 | 2 | 0 | 0 | 0 |

## 当前失败项（FAIL）

- **STATIC-013** smoothstep 参数顺序扫描（历史反序白雾/白线）（static/auto）— GLSL 规范 smoothstep 要求 edge0<edge1；发现 2 处反序（未定义行为，历史白雾/白线问题同源）: env.js:1579 smoothstep(0.2, -0.7,...); wreck.js:74 smoothstep(0.15, 0.0,...)

## 已知失败 / 既有工具问题（KNOWN_FAIL，不计入 FAIL）

- **STATIC-015** 图鉴危险阈值与掠食者可猎阈值一致（1.08 vs 1.02） — PRED_EDIBLE_K=1.02 vs 图鉴/UI predThr=1.08 → 不一致（差 0.06）：1.02~1.08× 玩家体长的鱼，图鉴标『看个体/不可吃』但掠食者 AI 会扑咬（d1 已知取舍）
  - 原因：d1 已知取舍：PRED_EDIBLE_K=1.02（掠食者 AI），图鉴/UI predThr=1.08 未同步；1.02~1.08 区间图鉴标『看个体/不可吃』但会被扑咬。
- **UI-001** f1 桌面图鉴：34 卡/标签/布局/开关/阈值翻转（旧采样键失效） — 8/10 子项; ✔ 打开: {'isOpen': True, 'hidden': False}; ✔ 34 卡: cards=34 labels={'可吃': 11, '看个体': 11, '危险': 12}; ✘ 判定(stage0, 1.6m): 沙丁鱼=可吃; 小丑鱼=可吃; 虎鲸=危险; ✔ 阶段 chips=20 分区=5; ✔ 布局: overflowX=0 panel=[280, 48, 1000, 752] close=[943, 63, 983, 103] inView=True/True cols=4; ✔ 列数 cols=4 viewport=[1280, 800]; ✔ 问号 codex=0 body=0; ✔ 关/再开/再关: closed={'isOpen': False, 'hidden': True} reopened=True closed2=True; ✘ 成长后按玩家实际长度阈值翻转: stage=8 len=4.31 水母 None→None 鲨鱼→None 沙丁鱼→可吃; ✔ 零报错/零着色器警告 cdp=[] consoleErrors=0 pageErrors=[] warnings=2 badWarnings=[]
  - 原因：f1_regression.py 图鉴采样键仍是改名前的 水母/鲨鱼/石斑鱼；t1 改名后 zh=海月水母/大白鲨/龙胆石斑鱼 → 两项判定取不到值（工具未同步，非游戏逻辑失败）。阈值翻转另由 UI-004 探针按 kind 验证。

## 用例明细

| ID | 类别 | 级别 | 模式 | 状态 | 耗时(s) | 证据 |
|---|---|---|---|---|---:|---|
| STATIC-001 | static | high | auto | **PASS** | 0.33 | 17/17 node --check OK（9 root + 8 min） |
| STATIC-002 | static | high | auto | **PASS** | 0.0 | fish 34/34, fish_m 34/34, GLB_KINDS 34; 合计 77.9MB → 29.8MB (-61.7%) |
| STATIC-003 | static | high | auto | **PASS** | 0.0 | env 11/11, env_m 11/11; env_m 合计 6.47MB (<8MB), 源 30.46MB |
| STATIC-004 | static | high | auto | **PASS** | 0.02 | 34/34 OK, 0 FAIL; tris 1314..5500; rc=0 |
| STATIC-005 | static | high | auto | **PASS** | 0.02 | 11/11 OK, 0 CHECK; rc=0 |
| STATIC-006 | static | high | auto | **PASS** | 0.98 | rc=0; 最大 octopus.glb 1.15 MB；最小 stingray.glb 0.44 MB / 校验通过：34 个 |
| STATIC-007 | static | high | auto | **PASS** | 0.29 | rc=0; 合计 11 个: 31.94 MB -> 6.79 MB  (-78.8%) / env_m 目录 .glb 总大小: 6.79 MB（目标 < 8.00 MB） / 校验通过：11 个 |
| STATIC-008 | static | high | auto | **PASS** | 1.12 | 8/8 min 与源重压逐字节一致 |
| STATIC-009 | static | medium | auto | **PASS** | 0.03 | SPECIES 34/34, zh 唯一 34, 26 个规范化改名 (26); species_audit rc=0 (34 species) |
| STATIC-010 | static | medium | auto | **PASS** | 0.0 | hammerhead z/x=0.407; shrimp(y,z)=[0.325, 0.696]; triggerfish y/x=0.73 z/x=0.272; jelly tris=4096; OK |
| STATIC-011 | static | high | auto | **PASS** | 0.0 | fetch()+loader.parse()+串行队列+fish_m 回退 均在 |
| STATIC-012 | static | medium | auto | **PASS** | 0.0 | script 7 个均存在; 锚点 9 个; 无？？？ |
| STATIC-013 | static | medium | auto | **FAIL** | 0.0 | GLSL 规范 smoothstep 要求 edge0<edge1；发现 2 处反序（未定义行为，历史白雾/白线问题同源）: env.js:1579 smoothstep(0.2, -0.7,...); wreck.js:74 smoothstep(0.15, 0.0,...) |
| STATIC-014 | static | medium | auto | **PASS** | 0.0 | 逆映射/6 波/Snell 天空/SSS 均在 |
| STATIC-015 | static | low | auto | **KNOWN_FAIL** | 0.0 | PRED_EDIBLE_K=1.02 vs 图鉴/UI predThr=1.08 → 不一致（差 0.06）：1.02~1.08× 玩家体长的鱼，图鉴标『看个体/不可吃』但掠食者 AI 会扑咬（d1 已知取舍） |
| BOOT-001 | boot | high | browser | **PASS** | 44.15 | 7/7 子项; ✔ 启动等待 3.44s; ✔ __glbReady=34 failed=0 base=assets/fish/ lite=False; ✔ __envGlb 11/11 ok failed=0 base=env state={'wreck': 'ok', 'staghorn': 'ok', 'brain': 'ok', 'seafan': 'ok', 'table': 'ok', 'rock_a': 'ok', 'rock_b': 'ok', 'reef_rock_a': 'ok', 're... |
| BOOT-002 | boot | high | browser | **PASS** | 44.15 | 6/6 子项; ✔ started=True alive=True stage=0 pStage=沙丁鱼; ✔ ui nameOk=True modelOk=True nextOk=True noQm=True next=下一形态：小丑鱼; ✔ 页面文本问号 0; ✔ hud=True startHidden=True; ✔ 玩家 glb={'glb': True, 'jaw': True, 'skin': 'sardine'}; ✔ 零报错 cdp=[] consoleErrors=0 pageErrors... |
| QUALITY-001 | quality | high | browser | **PASS** | 44.15 | 5/5 子项; ✔ low: tier=low pr=0.6 db=[768, 480] rays=0 dof=0.35 shafts=7/20 water=48/1/1 exp=(48, 1, 1); ✔ medium: tier=medium pr=0.8 db=[1024, 640] rays=0.38 dof=0.6 shafts=12/20 water=64/2/2 exp=(64, 2, 2); ✔ high: tier=high pr=1 db=[1280, 800] rays=0.86 dof... |
| EVOLVE-001 | evolve | high | browser | **PASS** | 44.15 | 8/8 子项; ✔ stage 0→26 共 27 行; ✔ kind 与 STAGE_SEQ 一致（bad=[]）; ✔ HUD 当前形态名=STAGES 名（bad=[]）; ✔ HUD 下一形态名一致（bad=[]）; ✔ 模型 kind=UI 名 kind（bad=[]）; ✔ player.len=STAGES.len（bad=[]）; ✔ 无「？」（bad=[]）; ✔ 零报错 cdp=[] consoleErrors=0 pageErrors=[] warnings=2 |
| COMBAT-001 | combat | high | browser | **PASS** | 44.15 | 7/7 子项; ✔ eat: eaten 0→1 xp 0→1 score +21; ✔ eat 后 _biteT=0.66; ✔ 进食 uJaw: 静息 0.001 → max 0.817 → min 0.001（张口→咬合）; ✔ bite: hp 100→78 invuln=1.1; ✔ bite: 玩家 _jawSoft=0.4 掠食者 _biteT=0.66 predJawUniform=True; ✔ 掠食者 uJaw: 0.033 → max 0.827; ✔ 零报错 cdp=[] consol... |
| WORLD-001 | world | high | browser | **PASS** | 44.15 | 13/13 子项; ✔ setStealth(true) → True; ✔ 系数: open terrainK=0.9 speedK low/mid/high=0.75/1/1.25; ✔ 低速 detectK kelp/coral/open=0.417/0.536/0.833（全部 <1，隐蔽比不隐蔽更难被发现）; ✔ 全部 9 格 detectK≤1（高速也不比不隐蔽 7.2m 更差）: kelp/low=0.417, kelp/mid=0.556, kelp/high=0.694, coral/low... |
| WORLD-002 | world | high | browser | **PASS** | 44.15 | 8/8 子项; ✔ stage1 放入海藻森林 → dist=51.5 r=50 inside=False; ✔ 提示: lockShow=True text=🔒 海藻森林 · 此海域需进化到第 4 形态解锁 near=海藻森林; ✔ unlocked=False alive=True cur=🌊 当前海域：开阔海域 zoneAt=None; ✔ 向圆心游 1.4s 仍被挡: pushDist=54.54 pushInside=False pushAlive=True pushLockShow=True; ✔... |
| AI-001 | ai | high | browser | **PASS** | 44.15 | 5/5 子项; ✔ npcEat=10 (游戏内 10.03s / 墙钟 15.6s) kinds={'grouper>tuna': 1, 'wrasse>angel': 1, 'tang>shrimp': 1, 'wrasse>tuna': 1, 'tang>triggerfish': 1, 'angel>octopus': 2, 'squid>tang': 1, 'angel>yellowtail': 1, 'wrasse>octopus': 1}; ✔ badTargets=0 npcHunts=28 ... |
| UI-001 | ui | medium | browser | **KNOWN_FAIL** | 44.15 | 8/10 子项; ✔ 打开: {'isOpen': True, 'hidden': False}; ✔ 34 卡: cards=34 labels={'可吃': 11, '看个体': 11, '危险': 12}; ✘ 判定(stage0, 1.6m): 沙丁鱼=可吃; 小丑鱼=可吃; 虎鲸=危险; ✔ 阶段 chips=20 分区=5; ✔ 布局: overflowX=0 panel=[280, 48, 1000, 752] close=[943, 63, 983, 103] inView=True/True... |
| COMBAT-003 | combat | high | browser | **PASS** | 19.6 | stills 6 种仅头端差分; near.max=0.915; eat=0.919→0.428; afterEat=0.093; bite.predMax=0.823; npcEat.max=0.837; indep=True; checks 6/6 |
| ASSET-001 | asset | high | browser | **PASS** | 9.7 | 8/8 行; 鳍/尾像素达标 |
