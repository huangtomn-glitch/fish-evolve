# fish-evolve 统一测试报告

- 时间：2026-12-22 11:49:59；分支 `fish/v12` @ `e4eb4bc`
- 运行：`tests/run_tests.py --fast`（选择 --fast）
- 耗时：**79.0s**；基础 URL：`http://127.0.0.1:50407/index.html`
- 汇总：**26 用例** — PASS **26** · FAIL **0** · KNOWN_FAIL **0** · SKIP **0**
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
| static | 15 | 15 | 0 | 0 | 0 |
| ui | 1 | 1 | 0 | 0 | 0 |
| world | 2 | 2 | 0 | 0 | 0 |

## 当前失败项（FAIL）

无。

## 已知失败 / 既有工具问题（KNOWN_FAIL，不计入 FAIL）

无。

## 用例明细

| ID | 类别 | 级别 | 模式 | 状态 | 耗时(s) | 证据 |
|---|---|---|---|---|---:|---|
| STATIC-001 | static | high | auto | **PASS** | 0.36 | 17/17 node --check OK（9 root + 8 min） |
| STATIC-002 | static | high | auto | **PASS** | 0.0 | fish 34/34, fish_m 34/34, GLB_KINDS 34; 合计 80.0MB → 32.0MB (-60.0%) |
| STATIC-003 | static | high | auto | **PASS** | 0.0 | env 14/14, env_m 14/14; env_m 合计 7.84MB (<8.5MB), 源 37.49MB |
| STATIC-004 | static | high | auto | **PASS** | 0.02 | 34/34 OK, 0 FAIL; tris 1314..5976; rc=0 |
| STATIC-005 | static | high | auto | **PASS** | 0.02 | 14/14 OK, 0 CHECK; rc=0 |
| STATIC-006 | static | high | auto | **PASS** | 0.98 | rc=0; 最大 barracuda.glb 1.30 MB；最小 stingray.glb 0.44 MB / 校验通过：34 个 |
| STATIC-007 | static | high | auto | **PASS** | 0.34 | rc=0; 合计 14 个: 39.31 MB -> 8.22 MB  (-79.1%) / env_m 目录 .glb 总大小: 8.22 MB（目标 < 8.50 MB） / 校验通过：14 个 |
| STATIC-008 | static | high | auto | **PASS** | 1.12 | 8/8 min 与源重压逐字节一致 |
| STATIC-009 | static | medium | auto | **PASS** | 0.03 | SPECIES 34/34, zh 唯一 34, 26 个规范化改名 (26); species_audit rc=0 (34 species) |
| STATIC-010 | static | medium | auto | **PASS** | 0.0 | hammerhead z/x=0.407; shrimp(y,z)=[0.325, 0.696]; triggerfish y/x=0.73 z/x=0.272; jelly tris=4096; OK |
| STATIC-011 | static | high | auto | **PASS** | 0.0 | fetch()+loader.parse()+串行队列+fish_m 回退 均在 |
| STATIC-012 | static | medium | auto | **PASS** | 0.0 | script 7 个均存在; 锚点 9 个; 无？？？ |
| STATIC-013 | static | medium | auto | **PASS** | 0.0 | 17 个文件（9 源 + 8 min）全部字面量 smoothstep 满足 edge0 < edge1 |
| STATIC-014 | static | medium | auto | **PASS** | 0.0 | 逆映射/6 波/Snell 天空/SSS 均在 |
| STATIC-015 | static | low | auto | **PASS** | 0.0 | PRED_EDIBLE_K=1.02 vs 图鉴/UI predThr=1.02 |
| BOOT-001 | boot | high | browser | **PASS** | 44.89 | 7/7 子项; ✔ 启动等待 3.43s; ✔ __glbReady=34 failed=0 base=assets/fish/ lite=False; ✔ __envGlb 14/14 ok failed=0 base=env state={'wreck': 'ok', 'staghorn': 'ok', 'brain': 'ok', 'seafan': 'ok', 'table': 'ok', 'rock_a': 'ok', 'rock_b': 'ok', 'reef_rock_a': 'ok', 're... |
| BOOT-002 | boot | high | browser | **PASS** | 44.89 | 6/6 子项; ✔ started=True alive=True stage=0 pStage=沙丁鱼; ✔ ui nameOk=True modelOk=True nextOk=True noQm=True next=下一形态：小丑鱼; ✔ 页面文本问号 0; ✔ hud=True startHidden=True; ✔ 玩家 glb={'glb': True, 'jaw': True, 'skin': 'sardine'}; ✔ 零报错 cdp=[] consoleErrors=0 pageErrors... |
| QUALITY-001 | quality | high | browser | **PASS** | 44.89 | 5/5 子项; ✔ low: tier=low pr=0.6 db=[768, 480] rays=0 dof=0.35 shafts=10/28 water=48/1/1 exp=(48, 1, 1); ✔ medium: tier=medium pr=0.8 db=[1024, 640] rays=0.1 dof=0.6 shafts=17/28 water=64/2/2 exp=(64, 2, 2); ✔ high: tier=high pr=1 db=[1280, 800] rays=0.2 dof=... |
| EVOLVE-001 | evolve | high | browser | **PASS** | 44.89 | 8/8 子项; ✔ stage 0→26 共 27 行; ✔ kind 与 STAGE_SEQ 一致（bad=[]）; ✔ HUD 当前形态名=STAGES 名（bad=[]）; ✔ HUD 下一形态名一致（bad=[]）; ✔ 模型 kind=UI 名 kind（bad=[]）; ✔ player.len=STAGES.len（bad=[]）; ✔ 无「？」（bad=[]）; ✔ 零报错 cdp=[] consoleErrors=0 pageErrors=[] warnings=2 |
| COMBAT-001 | combat | high | browser | **PASS** | 44.89 | 7/7 子项; ✔ eat: eaten 0→1 xp 0→1 score +21; ✔ eat 后 _biteT=0.66; ✔ 进食 uJaw: 静息 0.007 → max 0.824 → min 0.005（张口→咬合）; ✔ bite: hp 100→78 invuln=1.1; ✔ bite: 玩家 _jawSoft=0.4 掠食者 _biteT=0.66 predJawUniform=True; ✔ 掠食者 uJaw: 0.017 → max 0.825; ✔ 零报错 cdp=[] consol... |
| WORLD-001 | world | high | browser | **PASS** | 44.89 | 13/13 子项; ✔ setStealth(true) → True; ✔ 系数: open terrainK=0.9 speedK low/mid/high=0.75/1/1.25; ✔ 低速 detectK kelp/coral/open=0.417/0.536/0.833（全部 <1，隐蔽比不隐蔽更难被发现）; ✔ 全部 9 格 detectK≤1（高速也不比不隐蔽 7.2m 更差）: kelp/low=0.417, kelp/mid=0.556, kelp/high=0.694, coral/low... |
| WORLD-002 | world | high | browser | **PASS** | 44.89 | 8/8 子项; ✔ stage1 放入海藻森林 → dist=51.5 r=50 inside=False; ✔ 提示: lockShow=True text=🔒 海藻森林 · 此海域需进化到第 4 形态解锁 near=海藻森林; ✔ unlocked=False alive=True cur=🌊 当前海域：开阔海域 zoneAt=None; ✔ 向圆心游 1.4s 仍被挡: pushDist=53.96 pushInside=False pushAlive=True pushLockShow=True; ✔... |
| AI-001 | ai | high | browser | **PASS** | 44.89 | 5/5 子项; ✔ npcEat=4 (游戏内 10.07s / 墙钟 17.3s) kinds={'tang>grouper': 1, 'tang>triggerfish': 1, 'lionfish>sunfish': 1, 'grouper>seahorse': 1}; ✔ badTargets=0 npcHunts=15 npcFlee=24; ✔ 玩家未被误吞: alive=True state=player stage=0 fishN=14; ✔ npcEat(player.f) 拒绝: ret=... |
| UI-001 | ui | medium | browser | **PASS** | 44.89 | 10/10 子项; ✔ 打开: {'isOpen': True, 'hidden': False}; ✔ 34 卡: cards=34 labels={'可吃': 11, '看个体': 11, '危险': 12}; ✔ 判定(stage0, 1.6m): 沙丁鱼=可吃; 小丑鱼=可吃; 龙胆石斑鱼=看个体; 大白鲨=危险; 虎鲸=危险; 海月水母=危险; ✔ 阶段 chips=20 分区=5; ✔ 布局: overflowX=0 panel=[280, 48, 1000, 752] close=[943, 6... |
| COMBAT-003 | combat | high | browser | **PASS** | 21.16 | stills 6 种仅头端差分; near.max=0.917; eat=0.92→0.401; afterEat=0.067; bite.predMax=0.816; npcEat.max=0.836; indep=True; checks 6/6 |
| ASSET-001 | asset | high | browser | **PASS** | 9.83 | 8/8 行; 鳍/尾像素达标 |
