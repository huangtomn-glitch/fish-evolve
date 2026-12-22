# fish-evolve 统一测试报告

- 时间：2026-12-22 08:52:56；分支 `fish/v10` @ `2a58044`
- 运行：`tests/run_tests.py --all`（选择 --all）
- 耗时：**616.0s**；基础 URL：`http://127.0.0.1:49471/index.html`
- 汇总：**65 用例** — PASS **65** · FAIL **0** · KNOWN_FAIL **0** · SKIP **0**
- 注：同一工具一次运行产出的多条用例共享该工具耗时；子报告/截图在 `tests/artifacts/run-*/`（未入库）。

## 分类统计

| 类别 | 总数 | PASS | FAIL | KNOWN_FAIL | SKIP |
|---|---:|---:|---:|---:|---:|
| ai | 6 | 6 | 0 | 0 | 0 |
| asset | 9 | 9 | 0 | 0 | 0 |
| boot | 5 | 5 | 0 | 0 | 0 |
| combat | 5 | 5 | 0 | 0 | 0 |
| evolve | 2 | 2 | 0 | 0 | 0 |
| mobile | 3 | 3 | 0 | 0 | 0 |
| perf | 1 | 1 | 0 | 0 | 0 |
| quality | 3 | 3 | 0 | 0 | 0 |
| static | 15 | 15 | 0 | 0 | 0 |
| ui | 5 | 5 | 0 | 0 | 0 |
| visual | 4 | 4 | 0 | 0 | 0 |
| world | 7 | 7 | 0 | 0 | 0 |

## 当前失败项（FAIL）

无。

## 已知失败 / 既有工具问题（KNOWN_FAIL，不计入 FAIL）

无。

## 用例明细

| ID | 类别 | 级别 | 模式 | 状态 | 耗时(s) | 证据 |
|---|---|---|---|---|---:|---|
| STATIC-001 | static | high | auto | **PASS** | 0.43 | 17/17 node --check OK（9 root + 8 min） |
| STATIC-002 | static | high | auto | **PASS** | 0.0 | fish 34/34, fish_m 34/34, GLB_KINDS 34; 合计 77.9MB → 29.8MB (-61.7%) |
| STATIC-003 | static | high | auto | **PASS** | 0.0 | env 14/14, env_m 14/14; env_m 合计 7.84MB (<8.5MB), 源 37.49MB |
| STATIC-004 | static | high | auto | **PASS** | 0.03 | 34/34 OK, 0 FAIL; tris 1314..5500; rc=0 |
| STATIC-005 | static | high | auto | **PASS** | 0.02 | 14/14 OK, 0 CHECK; rc=0 |
| STATIC-006 | static | high | auto | **PASS** | 1.06 | rc=0; 最大 octopus.glb 1.15 MB；最小 stingray.glb 0.44 MB / 校验通过：34 个 |
| STATIC-007 | static | high | auto | **PASS** | 0.37 | rc=0; 合计 14 个: 39.31 MB -> 8.22 MB  (-79.1%) / env_m 目录 .glb 总大小: 8.22 MB（目标 < 8.50 MB） / 校验通过：14 个 |
| STATIC-008 | static | high | auto | **PASS** | 1.3 | 8/8 min 与源重压逐字节一致 |
| STATIC-009 | static | medium | auto | **PASS** | 0.03 | SPECIES 34/34, zh 唯一 34, 26 个规范化改名 (26); species_audit rc=0 (34 species) |
| STATIC-010 | static | medium | auto | **PASS** | 0.0 | hammerhead z/x=0.407; shrimp(y,z)=[0.325, 0.696]; triggerfish y/x=0.73 z/x=0.272; jelly tris=4096; OK |
| STATIC-011 | static | high | auto | **PASS** | 0.0 | fetch()+loader.parse()+串行队列+fish_m 回退 均在 |
| STATIC-012 | static | medium | auto | **PASS** | 0.0 | script 7 个均存在; 锚点 9 个; 无？？？ |
| STATIC-013 | static | medium | auto | **PASS** | 0.0 | 17 个文件（9 源 + 8 min）全部字面量 smoothstep 满足 edge0 < edge1 |
| STATIC-014 | static | medium | auto | **PASS** | 0.0 | 逆映射/6 波/Snell 天空/SSS 均在 |
| STATIC-015 | static | low | auto | **PASS** | 0.0 | PRED_EDIBLE_K=1.02 vs 图鉴/UI predThr=1.02 |
| BOOT-001 | boot | high | browser | **PASS** | 49.42 | 7/7 子项; ✔ 启动等待 3.16s; ✔ __glbReady=34 failed=0 base=assets/fish/ lite=False; ✔ __envGlb 14/14 ok failed=0 base=env state={'wreck': 'ok', 'staghorn': 'ok', 'brain': 'ok', 'seafan': 'ok', 'table': 'ok', 'rock_a': 'ok', 'rock_b': 'ok', 'reef_rock_a': 'ok', 're... |
| BOOT-002 | boot | high | browser | **PASS** | 49.42 | 6/6 子项; ✔ started=True alive=True stage=0 pStage=沙丁鱼; ✔ ui nameOk=True modelOk=True nextOk=True noQm=True next=下一形态：小丑鱼; ✔ 页面文本问号 0; ✔ hud=True startHidden=True; ✔ 玩家 glb={'glb': True, 'jaw': True, 'skin': 'sardine'}; ✔ 零报错 cdp=[] consoleErrors=0 pageErrors... |
| QUALITY-001 | quality | high | browser | **PASS** | 49.42 | 5/5 子项; ✔ low: tier=low pr=0.6 db=[768, 480] rays=0 dof=0.35 shafts=10/28 water=48/1/1 exp=(48, 1, 1); ✔ medium: tier=medium pr=0.8 db=[1024, 640] rays=0.38 dof=0.6 shafts=17/28 water=64/2/2 exp=(64, 2, 2); ✔ high: tier=high pr=1 db=[1280, 800] rays=0.86 do... |
| EVOLVE-001 | evolve | high | browser | **PASS** | 49.42 | 8/8 子项; ✔ stage 0→26 共 27 行; ✔ kind 与 STAGE_SEQ 一致（bad=[]）; ✔ HUD 当前形态名=STAGES 名（bad=[]）; ✔ HUD 下一形态名一致（bad=[]）; ✔ 模型 kind=UI 名 kind（bad=[]）; ✔ player.len=STAGES.len（bad=[]）; ✔ 无「？」（bad=[]）; ✔ 零报错 cdp=[] consoleErrors=0 pageErrors=[] warnings=2 |
| COMBAT-001 | combat | high | browser | **PASS** | 49.42 | 7/7 子项; ✔ eat: eaten 0→1 xp 0→1 score +21; ✔ eat 后 _biteT=0.66; ✔ 进食 uJaw: 静息 0.035 → max 0.826 → min 0.032（张口→咬合）; ✔ bite: hp 100→78 invuln=1.1; ✔ bite: 玩家 _jawSoft=0.4 掠食者 _biteT=0.66 predJawUniform=True; ✔ 掠食者 uJaw: 0.032 → max 0.789; ✔ 零报错 cdp=[] consol... |
| WORLD-001 | world | high | browser | **PASS** | 49.42 | 13/13 子项; ✔ setStealth(true) → True; ✔ 系数: open terrainK=0.9 speedK low/mid/high=0.75/1/1.25; ✔ 低速 detectK kelp/coral/open=0.417/0.536/0.833（全部 <1，隐蔽比不隐蔽更难被发现）; ✔ 全部 9 格 detectK≤1（高速也不比不隐蔽 7.2m 更差）: kelp/low=0.417, kelp/mid=0.556, kelp/high=0.694, coral/low... |
| WORLD-002 | world | high | browser | **PASS** | 49.42 | 8/8 子项; ✔ stage1 放入海藻森林 → dist=51.5 r=50 inside=False; ✔ 提示: lockShow=True text=🔒 海藻森林 · 此海域需进化到第 4 形态解锁 near=海藻森林; ✔ unlocked=False alive=True cur=🌊 当前海域：开阔海域 zoneAt=None; ✔ 向圆心游 1.4s 仍被挡: pushDist=53.23 pushInside=False pushAlive=True pushLockShow=True; ✔... |
| AI-001 | ai | high | browser | **PASS** | 49.42 | 5/5 子项; ✔ npcEat=3 (游戏内 10.02s / 墙钟 21.6s) kinds={'triggerfish>parrot': 2, 'squid>mahi': 1}; ✔ badTargets=0 npcHunts=7 npcFlee=15; ✔ 玩家未被误吞: alive=True state=player stage=0 fishN=16; ✔ npcEat(player.f) 拒绝: ret=False badDelta=1 stateAfter=player; ✔ 零报错 cdp=[... |
| UI-001 | ui | medium | browser | **PASS** | 49.42 | 10/10 子项; ✔ 打开: {'isOpen': True, 'hidden': False}; ✔ 34 卡: cards=34 labels={'可吃': 11, '看个体': 11, '危险': 12}; ✔ 判定(stage0, 1.6m): 沙丁鱼=可吃; 小丑鱼=可吃; 龙胆石斑鱼=看个体; 大白鲨=危险; 虎鲸=危险; 海月水母=危险; ✔ 阶段 chips=20 分区=5; ✔ 布局: overflowX=0 panel=[280, 48, 1000, 752] close=[943, 6... |
| BOOT-003 | boot | high | browser | **PASS** | 45.58 | 7/7 子项; ✔ 启动等待 2.73s; ✔ __glbReady=34 failed=0 base=assets/fish_m/ lite=True; ✔ __envGlb 14/14 ok failed=0 base=env_m state={'wreck': 'ok', 'staghorn': 'ok', 'brain': 'ok', 'seafan': 'ok', 'table': 'ok', 'rock_a': 'ok', 'rock_b': 'ok', 'reef_rock_a': 'ok', ... |
| BOOT-004 | boot | high | browser | **PASS** | 45.58 | 6/6 子项; ✔ started=True alive=True stage=0 pStage=沙丁鱼; ✔ ui nameOk=True modelOk=True nextOk=True noQm=True next=下一形态：小丑鱼; ✔ 页面文本问号 0; ✔ hud=True startHidden=True; ✔ 玩家 glb={'glb': True, 'jaw': True, 'skin': 'sardine'}; ✔ 零报错 cdp=[] consoleErrors=0 pageErrors... |
| QUALITY-002 | quality | high | browser | **PASS** | 45.58 | 5/5 子项; ✔ low: tier=low pr=0.6 db=[234, 506] rays=0 dof=0.35 shafts=6/16 water=48/1/1 exp=(48, 1, 1); ✔ medium: tier=medium pr=0.8 db=[312, 675] rays=0.38 dof=0.6 shafts=10/16 water=48/2/2 exp=(48, 2, 2); ✔ high: tier=high pr=1 db=[390, 844] rays=0.86 dof=1... |
| EVOLVE-002 | evolve | high | browser | **PASS** | 45.58 | 8/8 子项; ✔ stage 0→26 共 27 行; ✔ kind 与 STAGE_SEQ 一致（bad=[]）; ✔ HUD 当前形态名=STAGES 名（bad=[]）; ✔ HUD 下一形态名一致（bad=[]）; ✔ 模型 kind=UI 名 kind（bad=[]）; ✔ player.len=STAGES.len（bad=[]）; ✔ 无「？」（bad=[]）; ✔ 零报错 cdp=[] consoleErrors=0 pageErrors=[] warnings=2 |
| COMBAT-002 | combat | high | browser | **PASS** | 45.58 | 7/7 子项; ✔ eat: eaten 0→1 xp 0→1 score +21; ✔ eat 后 _biteT=0.66; ✔ 进食 uJaw: 静息 0.015 → max 0.824 → min 0.01（张口→咬合）; ✔ bite: hp 100→78 invuln=1.1; ✔ bite: 玩家 _jawSoft=0.4 掠食者 _biteT=0.66 predJawUniform=True; ✔ 掠食者 uJaw: 0.047 → max 0.813; ✔ 零报错 cdp=[] console... |
| WORLD-003 | world | high | browser | **PASS** | 45.58 | 13/13 子项; ✔ setStealth(true) → True; ✔ 系数: open terrainK=0.9 speedK low/mid/high=0.75/1/1.25; ✔ 低速 detectK kelp/coral/open=0.417/0.536/0.833（全部 <1，隐蔽比不隐蔽更难被发现）; ✔ 全部 9 格 detectK≤1（高速也不比不隐蔽 7.2m 更差）: kelp/low=0.417, kelp/mid=0.556, kelp/high=0.694, coral/low... |
| WORLD-004 | world | high | browser | **PASS** | 45.58 | 8/8 子项; ✔ stage1 放入海藻森林 → dist=51.5 r=50 inside=False; ✔ 提示: lockShow=True text=🔒 海藻森林 · 此海域需进化到第 4 形态解锁 near=海藻森林; ✔ unlocked=False alive=True cur=🌊 当前海域：开阔海域 zoneAt=None; ✔ 向圆心游 1.4s 仍被挡: pushDist=52.11 pushInside=False pushAlive=True pushLockShow=True; ✔... |
| AI-002 | ai | high | browser | **PASS** | 45.58 | 5/5 子项; ✔ npcEat=3 (游戏内 10.05s / 墙钟 19s) kinds={'grouper>yellowtail': 1, 'grouper>angel': 1, 'squid>tuna': 1}; ✔ badTargets=0 npcHunts=14 npcFlee=27; ✔ 玩家未被误吞: alive=True state=player stage=0 fishN=18; ✔ npcEat(player.f) 拒绝: ret=False badDelta=1 stateAfter=... |
| UI-002 | ui | medium | browser | **PASS** | 45.58 | 10/10 子项; ✔ 打开: {'isOpen': True, 'hidden': False}; ✔ 34 卡: cards=34 labels={'可吃': 11, '看个体': 11, '危险': 12}; ✔ 判定(stage0, 1.6m): 沙丁鱼=可吃; 小丑鱼=可吃; 龙胆石斑鱼=看个体; 大白鲨=危险; 虎鲸=危险; 海月水母=危险; ✔ 阶段 chips=20 分区=5; ✔ 布局: overflowX=0 panel=[12, 42, 378, 802] close=[307, 79,... |
| BOOT-005 | boot | high | browser | **PASS** | 5.28 | 7/7 子项; ✔ 启动等待 2.73s; ✔ __glbReady=34 failed=0 base=assets/fish_m/ lite=True; ✔ __envGlb 14/14 ok failed=0 base=env_m state={'wreck': 'ok', 'staghorn': 'ok', 'brain': 'ok', 'seafan': 'ok', 'table': 'ok', 'rock_a': 'ok', 'rock_b': 'ok', 'reef_rock_a': 'ok', ... |
| MOBILE-001 | mobile | high | browser | **PASS** | 5.28 | 7/7 子项; ✔ lite=True glbBase=assets/fish_m/ glbReady=34 failed=0; ✔ env base=env_m ready=14/14 state={'wreck': 'ok', 'staghorn': 'ok', 'brain': 'ok', 'seafan': 'ok', 'table': 'ok', 'rock_a': 'ok', 'rock_b': 'ok', 'reef_rock_a': 'ok', 'reef_rock_b': 'ok', 're... |
| COMBAT-003 | combat | high | browser | **PASS** | 19.36 | stills 6 种仅头端差分; near.max=0.904; eat=0.918→0.448; afterEat=0.13; bite.predMax=0.823; npcEat.max=0.816; indep=True; checks 6/6 |
| COMBAT-004 | combat | high | browser | **PASS** | 20.21 | stills 6 种仅头端差分; 手机弱项(≤1)=['angler']; near.max=0.913; eat=0.919→0.46; afterEat=0.129; bite.predMax=0.837; npcEat.max=0.816; indep=True; checks 6/6 |
| ASSET-001 | asset | high | browser | **PASS** | 8.75 | 8/8 行; 鳍/尾像素达标 |
| ASSET-002 | asset | high | browser | **PASS** | 20.28 | 34/34 行; fin/tail/体波/海豚尾叶 全部达标; anim 9 条 |
| AI-003 | ai | high | browser | **PASS** | 78.74 | 80/80 项; errs=0 |
| AI-004 | ai | high | browser | **PASS** | 78.74 | 182/182 项; errs=0 |
| WORLD-005 | world | high | browser | **PASS** | 78.74 | 50/50 项; errs=0 |
| AI-005 | ai | high | browser | **PASS** | 43.77 | 83/83 项; errs=0 |
| ASSET-003 | asset | medium | browser | **PASS** | 63.52 | base=env_m ready=14/14 failed=0 instances=59 fallback=0 files=14 errs=0 |
| ASSET-004 | asset | medium | browser | **PASS** | 63.52 | base= ready=0/14 failed=0 instances=0 fallback=0 files=0 errs=0 |
| MOBILE-002 | mobile | medium | browser | **PASS** | 63.52 | base=env ready=14/14 failed=0 instances=59 fallback=0 files=14 errs=0 |
| MOBILE-003 | mobile | high | browser | **PASS** | 63.52 | base=env_m ready=14/14 failed=0 instances=59 fallback=14 files=28 errs=0 |
| ASSET-005 | asset | medium | browser | **PASS** | 63.52 | base=env ready=14/14 failed=0 instances=123 fallback=0 files=14 errs=0 |
| VISUAL-001 | visual | high | browser | **PASS** | 21.61 | desktop/reef: 提亮 33.4% 均ΔL 3.11 最大ΔL 57; desktop/wreck: 提亮 25.5% 均ΔL 3.83 最大ΔL 59; mobile/reef: 提亮 22.1% 均ΔL 2.61 最大ΔL 37; mobile/wreck: 提亮 23.8% 均ΔL 3.37 最大ΔL 29 |
| VISUAL-002 | visual | medium | browser | **PASS** | 53.96 | reef: L=116.5 sat=0.668 cf=82.79; wreck: L=72.7 sat=0.632 cf=45.74; open: L=135.1 sat=0.641 cf=91.71; fpsMedian=14.9; errs=0 |
| VISUAL-003 | visual | medium | browser | **PASS** | 53.96 | reef: L=124.2 sat=0.634 cf=87.59; wreck: L=76.7 sat=0.622 cf=47.43; open: L=129.1 sat=0.686 cf=91.78; fpsMedian=11.1; errs=0 |
| ASSET-006 | asset | medium | browser | **PASS** | 61.89 | env 14/14 base=env instances=123 rockPlan=80 hiddenProc=108 rockGap(rockPlan)=-0.185 errs=0; jelly mats additive .45/.60, tris=4096, cover=None |
| ASSET-007 | asset | high | browser | **PASS** | 61.89 | env 14/14 base=env_m instances=59 rockPlan=37 hiddenProc=49 rockGap(rockPlan)=-0.192 errs=0 |
| ASSET-008 | asset | medium | browser | **PASS** | 24.57 | lite 34/34 full 34/34; problems=0; lapRatioMedian=1.04; errs=[]/[] |
| ASSET-009 | asset | low | browser | **PASS** | 3.98 | 页面 13/13 PASS; 失败: 无; 页面就绪时 glbReady=16/34（等 KINDS 13 种 __glbState=ok/fail 后测量）; 34/34 时 puffer/dolphin/shark state=ok |
| UI-003 | ui | high | browser | **PASS** | 24.21 | 可见块=['hud-tl', 'hud-tr', 'hidden-tag', 'zone-lock', 'combo-tag', 'toast', 'lock-info', 'move-pad', 'zoom-pad', 'btn-dash', 'btn-stealth', 'mm-wrap']; overlaps=[]; outOfView=[]; scrollW=390/390 |
| UI-004 | ui | high | browser | **PASS** | 24.21 | stage0(1.6m): 沙丁鱼=可吃 小丑鱼=可吃 海月水母=危险 大白鲨=危险 龙胆石斑鱼=看个体; stage8(4.31m): 海月水母=可吃 大白鲨=看个体; cards=34 |
| QUALITY-003 | quality | high | browser | **PASS** | 24.21 | stage0 sardine baseDist=5.58 foY=1.59; stage8 parrot baseDist=17.39 foY=4.24; stage14 sunfish baseDist=46 foY=11.54 |
| WORLD-006 | world | high | browser | **PASS** | 24.21 | stage0 sardine gap min/last=0/0 (n=23, y=-7.66, floor=-7.66); stage14 sunfish len=9.08 gap min/last=0/0 |
| COMBAT-005 | combat | medium | browser | **PASS** | 24.21 | eaten+1; 镜头逐帧最大位移 base=0.1134 vs eat=0.0333; 吃后最大偏移=0.1134; uWobble=1 |
| VISUAL-004 | visual | high | browser | **PASS** | 8.76 | reef 机位 cam=[-5.54, -4.77, -5] dist=5.62 tier=high；画面左下 150..700×300..780 近黑像素(L<20)=113 (0.04%；v5.3 坏时 1186，修后只剩 HUD 文字 ~64) |
| UI-005 | ui | medium | browser | **PASS** | 22.77 | 390x844 tl-b=245px 可见块=12 重叠对=0；360x640 tl-b=201px 可见块=11 重叠对=0；844x390 tl-b=156px 可见块=12 重叠对=0；1280x800 tl-b=238px 可见块=12 重叠对=0 |
| WORLD-007 | world | high | browser | **PASS** | 35.64 | 6 条同点小丑鱼 3s 后 minD=1.66m / 体长 2.3m = 0.72（d0=0） |
| AI-006 | ai | high | browser | **PASS** | 35.64 | fl=2.16(1.35×) states=['ALERT', 'HUNT', 'ATTACK', 'ESCAPE']; bites=6 hp 100→64 minD=1.41 biteR=1.44 maxRest=1 sense=10.28m |
| PERF-001 | perf | medium | browser | **PASS** | 35.64 | fps=[12.1, 13.7] median=12.899999999999999; callsApprox=137; trisApprox=365525; tier=high shafts=28 water=96 uRays=0.86 |
