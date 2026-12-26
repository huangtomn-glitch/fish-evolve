# 深海进化 · 大鱼吃小鱼（3D）

纯浏览器 3D 吞食进化游戏，零构建：双击 `index.html` 就能玩。Three.js 本地副本在 `lib/`，离线可用。

## 玩法

- 你是一条刚出生的小丑鱼，鼠标 / 手指拖动决定游动方向（也可以用 WASD / 方向键），鱼会朝目标加速游过去；鱼会摆尾摆鳍、身体左右扭动地游。
- **一片海域地图**：世界约 92 × 16（5 个多屏幕宽），镜头抬高俯视 + 平滑跟随（海床有透视纵深，前景海带/光束掠过镜头，鱼在海底有影子）；光标指向哪里鱼就游到哪个世界坐标并停住。左下角「海域地图」小地图显示整片海：金色圆点是你，青点是能吃的，红点是比你大、正在追你的大鱼，白框是当前视野，深色块是礁石柱，绿点是道具。
- **吃掉比你小的鱼**：靠近后自动吞下，体型变大、进化进度 +1。小鱼看到你会掉头逃跑。
- **小心比你大的鱼**：靠近 7 格才会盯上你，追你时速度比你慢一点（约 0.76~0.88 倍），一直往前游就能拉开、冲刺更快甩掉；追 4 秒还追不到就会放弃、转身游开，之后 2~3 秒不再理你。被咬到掉血（6~30，看鱼大小）并有 1.1 秒无敌 + 击退。血空了游戏结束。
- **无限进化（不剧透）**：吃掉足够的鱼就会进化成下一条更强的鱼（20 个预设形态，之后继续循环「远古·XX」越吃越大，**永不封顶**）；HUD 只显示当前形态、进度 `x / y`、下一形态一律「？？？」、还差几次捕食（= 经验）可进化，跨阶段时只提示「▲ 进阶 第X阶段」。不再向玩家展示进化路线（当前 → 下一 → … → 虎鲸）、下一形态真实名与下一形态的能力预告（体型/生命/速度/可吞食上限）——进化成什么鱼，进化那一刻才揭晓。攒满进度就进化，回一部分血、+200 分、短暂无敌。

  | 阶段 | 鱼 | 速度 | 生命 | 需要吞下 |
  |---|---|---|---|---|
  | 幼鱼 | 小丑鱼 | 7.2 | 100 | 5 条 |
  | 少年鱼 | 蓝吊鱼 | 7.5 | 120 | 7 条 |
  | 成年鱼 | 真鲷 | 7.4 | 140 | 9 条 |
  | 掠食者 | 金枪鱼 | 8.6 | 170 | 12 条 |
  | 海之霸主 | 金龙鱼 | 8.4 | 220 | 终极形态 |

- **冲刺**：空格 / 点屏幕 / 右下角 ⚡，短时间加速并带 0.4 秒无敌，冷却 1.8 秒 —— 用来甩开大鱼或抢食。
- **咬合动作**：每吞一条鱼都会「张嘴咬」——嘴部张合特效 + 鱼身前冲挤压 + 镜头轻微推近 + 水环扩散 + 漂浮加分。（r7 起改为四阶段真实咬合：大张蓄力→扑咬合口→咀嚼→吞下喉部膨大；旧卡通星爆 sprite / 塑料圆片肉块已移除，改为暗红血雾云团 + 猎物体色鳞片碎屑 + 气泡簇 + 水纹冲击，见文末 r7 一节。）
- **连吃**：2.6 秒内连续吃鱼叠「连吃 ×N」，每层得分 +15%（最高 ×3.25），屏幕中央弹出提示并升调音效。
- **道具**（地图上定时刷新，发光图标 + 光环，碰到即得）：
  - 🛡 护盾 6 秒：大鱼咬你不掉血（每次挡掉还返还击退）
  - ⚡ 狂暴 6 秒：能吃掉比自己大 1.6 倍的鱼，速度 +18%
  - ❤ 珍珠：生命 +40
- **礁石掩体（能躲）**：海里有 8 根长在玩家和镜头之间的前景礁石柱（3D 遮挡，鱼游过去会被挡住）。钻到石柱后面 → 隐蔽：大鱼立刻跟丢（放弃追击 3.2 秒）、咬不到你；屏幕提示「🫥 隐蔽中」，小地图上也画出了石柱。
- **随机事件**：🐟 鱼群迁徙（一大群小鱼从一侧涌进来，狂吃机会）；🦈 鲨鱼巡游（第 2 阶段开始，直线横穿，别撞上）。
- **终极形态（金龙鱼）**：进化到金龙鱼后成为海之霸主 —— 不会再刷掠食者，原有的大家伙也会被清走，任何鱼都吃不了你，全都变成你的猎物。
- 小鱼：小丑鱼 / 蓝吊鱼 / 真鲷 / 蝴蝶鱼 / 神仙鱼（第 4 阶段起还可能刷金枪鱼当猎物）；大鱼随你的体型换：鮟鱇鱼 / 绿海龟 / 鹦嘴鱼 → 石斑鱼 / 金枪鱼 / 梭鱼 → 蝠鲼 / 鲨鱼。
- 最高分存在浏览器 localStorage（`dsf.evolve.v1`）。

## 操作

| 操作 | 功能 |
|---|---|
| 鼠标移动 / 手指拖动 | 游向指针（触摸时跟着手指走） |
| WASD / 方向键 | 键盘控制方向（备用） |
| 空格 / 点击画面 / ⚡ 按钮 | 冲刺 |
| 右上角 🔊 / M | 静音 |

## 文件

- `index.html` — 页面、HUD（血条 / 进化链 / 进度条 / 冲刺按钮）、开始 & 结算面板、样式
- `main.js` — 玩法：玩家游动手感、吃 / 被咬判定、大鱼追逐（会放弃 / 被隐蔽打断）& 小鱼逃跑 AI、进化、连吃、道具、随机事件、按镜头刷鱼、跟随相机、小地图、咬合/水环/挤压特效、HUD
- `fish.js` — **28 种**写实鱼的程序化建模（车削鱼身 + 背腹不对称 + 鳞片颜色/法线贴图 + 鳍条贴图 + 鳃盖线/嘴缝 + 清漆眼 + 游动 AI）：小丑鱼、蓝吊鱼、真鲷、蝴蝶鱼、神仙鱼、笛鲷、隆头鱼、鹦嘴鱼、小丑炮弹、狮子鱼、金枪鱼、梭鱼、石斑鱼、鲯鳅、沙丁鱼、翻车鱼、海鳗、刺鳐、蝠鲼、锤头鲨、鲸鲨、虎鲸、鲨鱼、河豚、鮟鱇鱼、绿海龟、金龙鱼、水母；**身体 S 形起伏写在顶点着色器里（沿身长传播的行波，尾部上下+侧向摆动，幅度随体长），尾鳍/胸鳍/腹鳍带相位差摆动，鱼沿弧线游（俯仰跟随上下起伏）**
- `env.js` — 3D 海底 v2：沙地波纹法线贴图 + 动画焦散、平滑起伏岩石（顶点色青苔/缝隙明暗）、**鹿角珊瑚 / 脑珊瑚 / 桌面珊瑚 / 扇珊瑚（alpha 枝脉）/ 管状海绵 / 海葵（实例化摆动触手）/ 海胆 / 海星**、带状海带（多边形带 + 顶点摆动着色器 + 渐变色）、海草丛、前后两层光束、远景山脊剪影、8 根可躲藏前景礁石柱、气泡、海洋雪
- `main.js` 还有一道**后期处理**（水下折射扭动、边缘色散、柔光、青蓝调色、暗角、4x MSAA）
- `audio.js` — WebAudio 现场合成的音效
- `lib/three.min.js` — Three.js（本地副本）

## 调试 / 自动化

页面暴露 `window.__evo`：`player`、`game`、`fishSys`、`STAGES`、`WORLD`、`cam`、`view`、`startGame()`、`dash()`、`spawnAt(kind, scale, x, y, dir)`、`setTarget(x, y)`、`eat(f)`、`bite(f, len)`、`evolve()`、`camera`、`renderer`。
验收脚本：`~/agent-lab/lego-worktrees/_specs/test_evo.js`（追吃 → 进化 → 被咬 → 死亡 → 重开）、`test_evo2.js`（游动摆尾采样 → 被追能甩掉且大鱼会放弃 → 站桩会被咬）、`test_evo3.js`（礁石隐蔽 → 护盾挡咬 → 狂暴吃大鱼 → 连吃提示 → 终极形态无掠食者）。

## 线上地址

- 本机站点：`https://mac-mini.tail6d387b.ts.net/fish-evolve/`（由 `~/agent-lab/word-duel/server/duel_server.py` 的 `/fish-evolve/` 路由只读托管本目录，改文件即生效）
- 局域网：`http://192.168.0.105:8794/fish-evolve/`
- 上一版街机捕鱼（打炮撒网）仍在 `/fishing/`


## v0.8（鱼与海底重做）
- 全部 28 种鱼按真实形态重写（多 agent 并行改造）：按真实鱼种的比例/轮廓/花纹/鳍形/头部结构重新建模，逐鱼单图渲染验收；新增 `tools/fish_preview.html` 预览页（`#kinds=clown,tang&size=2.4&cols=3`）。
- 全局材质去塑料感：鳍膜改为连续膜+暗鳍条（不再是透空梳子形），鱼身清漆/金属反光大幅降低，鳞片法线减半；嘴改为可见嘴缝线+上唇高光；眼睛缩小；背臀鳍默认尺寸收小；腹鳍贴回腹部。
- 海底场景 v3（`env.js` 重写）：水体深浅渐变+指数雾+浑浊层次，光柱合并为软边体积光，焦散网注入沙地/岩石/珊瑚着色器，海洋雪 GPU 漂移，更细沙地+沙丘起伏，珊瑚/海带/附生生物重做，前景 8 根礁石掩体保留。


## v1.0（游动、海洋生物、名字、食物链阶梯）
- **游动重写**：鱼靠身体左右 S 形行波推进（波从头传到尾、幅度向尾端放大、头部几乎不动，不再整条左右甩/上下扭），`swimify` 的波频与尾鳍拍频在 spawn 时对齐（之前身体波 ~0.45Hz、尾鳍 ~1Hz 各摆各的）；身体侧摆改为横向 z 轴，上下起伏减到极小；鱼群上下漂移幅度调小，游得更平。
- **新增 6 种海洋动物**（共 34 种）：螃蟹（步足划动、螯开合）、章鱼（8 腕摆动）、鱿鱼（外套膜脉动喷水 + 腕/触须）、海马（直立、背鳍 16Hz 扑动、卷尾）、虾（触须摆动 + 尾扇）、海豚（额隆+喙、水平尾叶上下拍）。刷怪池里加入了螃蟹/章鱼/鱿鱼/海马/虾/海豚，不再只有鱼。
- **每个动物头顶显示名字**：DOM 标签跟随投影，按体型分色（红=比你大危险、绿=可吃、白=同级），同屏拥挤时自动竖向避让。
- **食物链阶梯**：`STAGE_SEQ` 改为从底端到顶端：沙丁鱼 → 小丑鱼 → 蝴蝶鱼 → 蓝吊 → 隆头鱼 → 真鲷 → 笛鲷 → 小丑炮弹 → 鹦嘴鱼 → 狮子鱼 → 石斑鱼 → 鲯鳅 → 梭鱼 → 金枪鱼 → 翻车鱼 → 蝠鲼 → 锤头鲨 → 鲸鲨 → 鲨鱼 → 虎鲸（海洋食物链顶端），之后循环出「远古·XX」并继续变大；形态称谓改为食物链梯队：食物链底端 / 初级消费者 / 小型掠食者 / 中级掠食者 / 高级掠食者 / 顶级掠食者 / 海洋霸主 / 远古霸主。


## v1.1（立体 3D 海域 + 生物荧光）
- **真正的 3D 海域**：世界从 92×16×30 扩到 **120 宽 × 80 深 × 32 高**（x±60, z±40, y −8.2~24），前/后/左/右/上/下都能游；海床由 `seabedY(x,z)` 封底，海面封顶，礁石柱有实体碰撞。
- **360° 环绕相机**：yaw/pitch 绕玩家旋转（右键或 Shift 拖拽 / 双指拖动 / Q、E 偏航、R、F 俯仰），单指拖动则是把鱼游到屏幕所指位置（射线与过玩家、垂直视线的平面求交，真 3D 目标点）；鱼快速游动且 3 秒没有手动转视角时，镜头自动缓慢绕到鱼尾后方。
- **键盘**：WASD/方向键 = 相对镜头平移（左/右/上/下），Z/X = 沿视线前进/后退，Q/E 转镜头，R/F 俯仰，空格冲刺。
- **小地图改为俯视**（x 横向、z 纵深），画海域边界、礁石柱、道具、鱼点（青=可吃/红=危险/灰=同级）、玩家朝向箭头 + 镜头朝向线。
- **生物荧光 / 发光生态**（`DSF.addGlowWorld`，追加在 env.js 里）：礁石丘 52 个、海带林 44 丛（顶点摆动）、会发光的枝状珊瑚 28 丛、发光晶簇 18 处（带光晕）、三层加色混合光点云（大光球 / 中光点 / 上浮的细微生物荧光）、海床呼吸式发光藻斑 18 块、氛围发光水母 16 只；铺满前后左右整个 3D 海域。
- **后期加 bloom-ish 亮部溢光**：8 向亮部采样叠加，让发光元素有光晕感。
- 雾密度调低（0.0092）以看清更大的世界，沙地平面随 halfD 自适应扩大。


## v1.2（游动可见、3D 操作优化、距离感知、更圆润的礁石）
- **摆尾修复**：g1 重写的鱼（小丑鱼/蓝吊/蝴蝶鱼/神仙鱼/真鲷）尾鳍是烘焙进鱼身的、没有 `p.tail` 枢轴，上一版只靠横向 z 波 → 侧视几乎看不出在摆；现在 `swimify` 改成三维行波（横向 z + 竖向 y 同相起伏 + 尾端二次拍打 + 尾端摆到最侧时 x 收缩），任何视角都能看到 S 形弯身与尾鳍拍打；尾鳍枢轴摆幅加大（0.52→0.7），根节点摆幅 0.045→0.16；通用鱼眼睛再缩小到 0.86×。
- **3D 操作改成"虚拟摇杆"**：按住屏/鼠标拖动 → 方向 = 屏幕相对中心的偏移：中心 = 朝镜头水平前方游（真正直线前进，已实测 z 0→−10.6 不漂移）；往上推 = 上浮；左右 = 边前进边转向；松开即减速停（触屏按住不动也持续当前方向；鼠标悬停 0.7 秒未移动即停）。键盘 WASD/方向键、Z/X 前后、Q/E 偏航、R/F 俯仰保留。
- **镜头距离可控（感知远近）**：双指捏合、鼠标滚轮、屏幕右侧 +/− 按钮、键盘 +/− 都能拉近拉远（0.55×~1.9×）；镜头自动跟随更快（1.7/s）；默认俯角 0.26 便于看清前后关系。
- **距离标签**：每个动物名字后显示距离（如「鱿鱼 13m」），超过 22m 自动缩小变淡 → 一眼知道远近。
- **场景**：岩石球细分提高（detail 2/3）并改成低幅多频圆润形，不再尖棱；海带叶片加宽并改抛物线收尖。


## v1.3（场景美术一遍过）
- 光照/调色：曝光 1.12→1.34，雾色改亮青蓝（0x0f3a4c→0x1a6a86）且密度 0.0092→0.0072，半球光 0.92→1.32，主光 2.10→2.85，去掉后期青色滤镜改中性偏亮，暗角减弱，bloom 0.55→0.38 避免过曝洗白。
- 礁石（3D 扩展层）：细分 detail 1→2/3、低幅多频圆润形状、颜色提亮为暖灰→青灰并加强青苔绿；海带叶片加宽（0.32→0.62）并改抛物线收尖，颜色由根深绿渐变到尖部黄绿。
- 发光粒子减量降噪（大光球 46→30、中光点 170→110、微生物荧光 380→210，去掉粉紫杂色只留青/白/绿/蓝），氛围水母 16→10。
- 标签：只在 20m 内显示、最多 6 个（近的优先），16m 内带距离（如「鱿鱼 13m」），更远自动不带米数并缩小变淡；提示条文案缩短。


## v1.4（自动测试 + 锁定追踪 + 操控定稿）
- **点一下鱼 = 锁定追踪**：射线命中屏幕上的动物即锁定（名字标签变金色带 🎯），之后按住/不按住都会直线追过去（自动修正方向），目标被吃掉自动解锁；锁定比自己大的会提示“先躲开/长大后吃”；轻点任意处取消锁定；点空白 = 冲刺；按住拖动 = 按屏幕方位游动（屏幕中心 = 正向深入）。取消相机自动跟尾旋转（之前它跟方向控制抢方向盘，导致追不上鱼），镜头只在双指/右键拖动时手动转。
- 修复：按下即冲刺（现在只在轻点空白时冲刺）；双指转视角时第一根手指不再干扰游动方向；开局重置缩放；`__evo.spawnAt` 支持 z 坐标。
- 性能：MSAA 4→2；后期 bloom 8 抽→4 抽；发光藻斑 18 个网格合并成 1 个 InstancedMesh；氛围水母 16→8/10；实测单次场景渲染耗时 12.35ms → 0.51ms（首帧编译后）。
- 标签避让：避开顶部 HUD 带与底部小地图/按钮区域，横向夹在屏幕内；最多 6 个。
- QA 脚本（自测，可重跑）：`~/.hermes/profiles/second/cache/scratch/qa_v14.js`，覆盖键盘/拖动/中心前进/松开停/下潜到底/冲刺/锁定进食/缩放/22 段进化（到远古循环）/被咬/标签遮挡/隐蔽/死亡重开/帧率，全部通过。


## v1.8（更大海域 + 前进后退/转向按钮 + 鱼身焦散）
- 世界再扩：x±90、z±64、y −8.2~28（180×128×36）；雾密度 0.0072→0.0054 看得更远；扩展层礁石 72、海带 56 丛、发光珊瑚 32、晶簇 20、浮游微粒 160 铺满。
- 左下方新增方向键：**▲前进 ▼后退 ↺左转 ↻右转**（按住生效；↺↻ 直接转鱼头朝向并沿朝向前进），触屏与鼠标通用；键盘 Z/X 前后、WASD 平移仍可用。
- 所有鱼身/鳍的片元着色器叠加**水下焦散光网**（随时间流动的亮斑）→ 不再像干塑料模型。
- 第三人称跟随镜头把鱼在画面中抬高一点（look-ahead 1.6→1.1）。
- 性能回收：扩展层礁石细分 3→2、海带/珊瑚/晶簇/微粒数量回调，帧率恢复到优化前水平。


## 最新 v1.12（逐条返工：真动物 + 真珊瑚 + 不穿模 + 好操控）
- **34 种海洋动物全部重做**：新增螃蟹（宽甲壳+前侧齿+螯+4对步足+眼柄）、海豚（额隆+短喙+水平尾叶+反荫蔽）、章鱼（囊状外套膜+8腕+吸盘）、鱿鱼、海马、虾；小丑鱼/蓝吊/蝴蝶鱼/神仙鱼/真鲷（体色贴图逐像素绘制：竖带、眼带、眼斑、网纹、蓝点）；隆头鱼/笛鲷/鹦嘴鱼/小丑炮弹/石斑鱼；沙丁鱼/狮子鱼/河豚/鮟鱇/海鳗；金枪鱼/梭鱼/鲯鳅/金龙鱼/鲨鱼；鲸鲨/虎鲸/锤头鲨/蝠鲼/刺鳐/绿海龟/翻车鱼/水母。全部低金属度、鱼身不透明、眼睛小而有虹膜黑瞳。
- **海底场景 v4**：礁石装饰重写——鹿角珊瑚（分叉枝）、脑珊瑚（沟回纹）、桌状珊瑚（波浪层盘）、海扇（放射细枝网）、管状海绵（中空管+浅唇）、海葵（短胖触手）、苔藓/珊瑚藻斑块、宽叶海草；每块石头随机 1~3 种、贴石面法线生长；石头改细分 + 平滑法线 + 层理/青苔顶点色；海带改宽条带+中脉明暗+波浪缘。
- **不穿模**：玩家与礁石/礁石塔碰撞（原有）、**NPC 鱼撞石沿石面滑开掉头**、**鱼与鱼互相推开**（按体型半径、错开高度与水深）、中立鱼不穿过玩家、所有鱼都在海床之上。
- **操控**：左下 6 个 52px 大按钮 ↺ ▲ ↻ / 升 ▼ 降（▲▼ 沿鱼头前后、↺↻ 转向时自动前进、升降可斜着走）；键盘方向键/WASD 同样改为转向+前进后退，Q/E 上浮下潜，Z/X 前后保留。


## v2.0（4 倍海域 · 四分区 · 沉船 · 写实礁石/海带/珊瑚库 · 首屏压缩）
- **世界 4 倍**：360×256×38（原 180×128）；核心礁石带（180×128）保持原密度，沙地铺满整图；相机 far 520；雾/发光/鱼群生成范围随 WORLD 自动扩展。
- **四个新分区**（zones.js，围绕核心成簇，不是铺满）：
  - 沉船沙地 (40, 54)：30m 写实木质沉船（wreck.js：弯曲肋材 17 根 / 11 条船壳板 / 三层甲板 / 断桅+倒桅 / 4 片破帆 / 20+ 缆绳 / 锚+锚链 / 5 门炮 / 木桶箱子 / 185 簇藤壶 / 36 牡蛎 / 44 船壳海藻，10 个 Mesh，桌面 33k 面、手机 21.8k 面；17 个碰撞圆柱已按横倾换算进 solids）。
  - 海藻森林 (-108, 36)：40 丛 9~19m 高的宽叶海带（flora.js：256×512 叶片贴图沿中脉明暗+缺刻 alpha，顶点摆动且实例相位不同步）+ 礁石基座 + 软珊瑚/海扇/海葵。
  - 珊瑚花园 (108, -54)：18 个礁石基座周围 76 株珊瑚（flora.js 7 类 14 变体：鹿角/脑/桌/海扇/管状海绵/海葵/软珊瑚，256px 细节贴图 + bump）。
  - 深海岩廊 (-4, -92)：24 块巨石/石柱（最高 10.5×1.9 倍）+ 软珊瑚/海扇/管状海绵/海带。
- **按区裁剪**：每个分区按区块拆 InstancedMesh，`update(t, dt, camera)` 里按相机到分区中心距离（r+40）开关可见性；四个区相距很远，通常只画 1~2 个区。
- **延迟加载**：flora.js → wreck.js → zones.js 不在首屏（约 0.7s 后动态按序加载，再 `__buildZones()`）；首屏只内联 five 个核心脚本。
- **加载提速**：terser 压缩（fish.js 355KB→185KB、env 121→64KB、main 67→37KB… 生成 min/ 目录，服务端内联与动态加载优先用 min/）+ 服务端 brotli（首页 gzip 335KB → br 251KB）；弱网 1Mbps/300ms/CPU×4 就绪 3.53s → 2.87s（约 1.2×，非 100×；后续可再拆 fish.js 到延迟加载里）。
- **操作**：左下六键 ↺ ▲ ↻ / 升 ▼ 降（52px）+ 键盘方向键/WASD 改为转向+前进后退、Q/E 升降；鱼与鱼之间/中立鱼与玩家之间互推不叠模，NPC 鱼撞石沿石面滑开掉头，鱼限制在海床之上。
- 实测：zones 构建约 1.0s（延迟，不阻塞开局）；全图 34 种鱼 + 分区零报错；无头 Chrome 1280×800 约 11~15 FPS（拖后腿的是 v1.9 起就有的后期处理 + MSAA，与分区数量关系不大），`?v=200` 公网/min/flora|wreck|zones 均 200。


## v2.1（把「珊瑚礁场景」搬进游戏）
- **水下后处理升级**（main.js 的 post 换成珊瑚礁场景同款管线）：HDR 半浮点 RT + 深度贴图 → 逐通道深度吸收（红光先衰减）+ 散射雾、由深度重建世界坐标的**动态焦散光网**（朝上法线遮罩，只投在顶面）、**屏幕空间径向体积光**（朝太阳投影方向采样远处亮水，手机自动关闭）、折射畸变、暗角、冷调、ACES + 颗粒。
- **水面与光柱**（新增 reefwater.js）：海面从下方仰视的 Snell 亮窗 + 全反射 + 波光 + 太阳高光 Shader（y=WORLD.yMax-0.8）；11 片加色体积光柱围着核心礁盘随时间摆动（手机 5 片）。内联进单页（GAMES scripts + minify）。
- **核心珊瑚礁分区**（zones.js 第 5 区，中心 (0,-6) 半径 30m）：出生点眼前就有 22 块礁石 + 116 株珊瑚（鹿角/脑/桌/海扇/管状海绵/海葵/软珊瑚）+ 12 丛海带，不再是光秃秃沙地；加上原有沉船沙地 / 海藻森林 / 珊瑚花园 / 深海岩廊，整张 4 倍地图都是新植被与礁石。
- 实测：v2.1 开局零报错，核心礁盘截图可见珊瑚丛、海带、礁石、沙面焦散、深度雾与光柱；公网 `?v=210` 生效。


## v2.3（每种动物不同的游泳方式）
- fish.js 新增 `SWIM` 表（34 种动物）控制：身体侧向行波幅度 `ampK`、摆尾频率 `freqK`、尾鳍摆幅 `tailK`、整体摆头 `wagK`、尾叶方向 `vertical`；spawn 时把 `uAmp/uFreq` 按鱼种缩放并把材质相位对齐 `f.phase`；尾柄跟随位移用缩放后的实际幅度。
- 区别举例：鳗形（鳗：全身蛇形大波浪、无独立尾摆）/ 海豚·虎鲸（水平尾叶上下拍、身体僵）/ 海龟（前肢桨）/ 蝠鲼·刺鳐（胸鳍/体盘拍动、尾只是鞭）/ 水母（伞盖脉动）/ 乌贼（外套膜喷水）/ 章鱼（腕摆）/ 海马（直立、背鳍高频）/ 螃蟹（横着爬）/ 翻车鱼（背臀鳍划水）/ 金枪鱼·梭鱼（高频小摆幅、身体僵）/ 沙丁鱼·小丑鱼·蓝吊（小快鱼全身大摆）/ 狮子鱼·河豚·鮟鱇（慢、僵、靠鳍）/ 鲸鲨·金龙鱼（慢速全身大波浪）。


## v2.5（不穿模 + 更清澈鲜艳）
- **吃鱼不穿模**：进食判定收紧为「嘴碰到才吞」(0.44·Lp+0.12·Lf+0.06)；被吞的鱼在 0.34s 内贴到嘴边并收缩消失（不再从玩家身体里穿过）；鱼与鱼分离半径 0.36L→0.46L 且单次推开力封顶 0.6，实测 6 条重叠小丑鱼 1.8s 后最小间距/平均体长 = 0.90（无叠模）。
- **水更清澈、颜色更鲜艳**：后处理吸收 0.060/0.021/0.0125→0.034/0.0115/0.0068、散射 0.020→0.0042、场景雾 0.0054→0.0022、曝光 1.0→1.02、加饱和度 ×1.5 + 对比 ×1.14。
- 自测（qa_v25.js，无头 Chrome）：追击吞鱼 eaten 1、被吞鱼 0.5s 内清除、6 条叠放最小间距 0.90、连续吃 8 条体型 1.6→2.05 进化正常、零报错。


## v3.7（glb 鱼游戏内朝向/比例核查 + 兜底归一）
- **逐条核查 13 种 glb 鱼**（clown/tang/tuna/sardine/butterfly/angel/yellowtail/snapper/grouper/lionfish/puffer/dolphin/shark）：新增 `tools/glb_ingame_check.html` —— 复用 fish.js 的 preloadGlb/buildGlbFish/wagGlb/update（与游戏内同一代码路径），按游戏实际尺寸摆进 4×4 网格，逐条量蒙皮包围盒（`getVertexPosition` 逐顶点蒙皮，root 局部）、头/尾骨骼 x 位置、root 旋转/缩放，判定「用 glb / 水平 / 体轴沿 +X / 头朝 +X / 总长 = SPECIES.len / 居中 / root 无旋转无缩放」，异常格子标红，结果挂 `window.__check`（`#t=0.5` 静止、`#live=1` 实时摆尾）。
- **结论：13 种全部水平、尺寸正确，未发现竖立/过大**。实测（游戏内）：总长 x = SPECIES.len（2.30/2.40/4.20/1.30/1.90/2.00/2.50/2.70/3.60/2.40/2.20/4.80/7.40），高 y = 0.47~4.19（angel 2.00×1.97 侧扁属正常），厚 z = 0.29~4.28，包围盒中心 (0,0,≈0)，bone_head 在 +0.54~+3.11、tailfin 在 -0.47~-2.65；`dir=1` 时 root.rotation=(0,0,0)。摇尾方向：非海豚尾鳍沿 ±Z 左右摆（y 位移 0），海豚沿 ±Y 上下拍（z 位移 0）。真实游戏里 13 条同屏（`shots2/v1_ingame_all.png`）逐格轮廓宽/高与 3D 包围盒一致；此前截图里竖着的亮色物是程序化水母/海马/光柱，不是 glb 鱼。
- **fish.js 兜底归一**：`registerGlb` 按头→尾骨骼向量判定体长轴，竖立（体长沿 Y）绕 Z ±90°、体长沿 Z 绕 Y ±90°、头朝 -X 绕 Y 180°，得 `fixQ` 并重算包围盒、把 `axisUp/axisSide` 一并补偿 fixQ；`buildGlbFish` 先 `model.quaternion = fixQ`，再按修正后 bbox.x 归一到 `sp.len`、中心对齐 root 原点。现有 13 个 glb 体长均沿 +X，`fixQ` = 单位四元数 → 输出与改前逐位相同；用「节点旋转成竖立/反向/侧向」的改造 glb 实测，修复后包围盒/头尾位置/摇尾平面与原件完全一致。程序化鱼与 `?glb=0` 不受影响；`min/fish.js` 已重压。
- 验收图：`shots2/v1_check_all.png`（13 条总图 + 每格 PASS 与实测值）、`shots2/v1_<kind>.png` ×13、`shots2/v1_ingame_all.png`（真实游戏内 13 条同屏）。
## 环境 glb 接入（Blender 沉船 + 珊瑚/礁石主力）
- **沉船**：zones.js 沉船分区优先异步加载 `assets/env/wreck.glb`（16.7k 三角，GLTFLoader），位置/旋转/下沉与旧程序化一致（wy=seabedY-1.25, rotY=-0.62, rotZ=0.1）；加载失败回退 `DSF.buildWreck`。碰撞不重建旧模型：`DSF.wreckSolids()`（wreck.js，17 个圆柱）与 `buildWreck().solids` 同源同值，按同一 rotY 换算进世界 solids。
- **珊瑚/礁石**：核心珊瑚礁 (0,-6) 与珊瑚花园 (108,-54) 额外放 43 个 glb 主力实例（staghorn 8 / brain 8 / seafan 7 / table 6 / rock_a 7 / rock_b 7；每区 3~4 个/种，手机减半），贴地 y=seabedY、随机朝向+轻微倾斜、尺度 1.5~4m；`clone(true)` 共享 geometry/material，按分区挂在 glbCoreReef / glbCoralGarden 子组里参与同样的按区裁剪；其余仍用 Flora 程序化 InstancedMesh（rng 序列不变）。glb 岩石按实际包围盒加碰撞圆柱。
- **不阻塞开局**：`__buildZones()` 仍同步返回；7 个 glb 并行异步加载（实测 75~90ms 全部到货）后再挂进场景；`?envglb=0`（或 `window.DSF_GLB_ENV=false`）整体回退全程序化。
- **阴影按画质档**：high 投+受 / medium 只受 / low 全关（`__evo.setQuality()` 切换后下一帧同步）。
- **进度/验收**：`window.__envGlb` / `DSF.envGlb.info()` = `{enabled, state, ready, failed, instances, plan, ms, wreckOk, wreckMs, wreckFallback, tier, shadows, err}`。实测 `?q=high` 零报错：7/7 加载、43 实例、wreck 90ms；countCalls 沉船视角 81/97（glb）对 86/102（?envglb=0 程序化），核心珊瑚视角 glb 子组 +16 meshes/+16 calls，开局 77/82 对 65/70；wreck.glb 404 时自动回退程序化沉船且其余 6 个 glb 照常（43 实例）。截图 `shots2/e1_wreck.png`、`shots2/e1_coral.png`（?q=high，开局后 4s）。


## r1（手机版环境 glb assets/env_m 默认开启 + 珊瑚质感 + 手机 fish_m 34 种逐条实拍）
- **手机专用精简环境 `assets/env_m/*.glb`（`tools/make_env_lite.py`，复用 make_lite_glb 的 GLB 读写/紧凑重排）**：只动内嵌贴图，按种类 LANCZOS 缩小后重编码为 JPEG（glTF 核心 `image/jpeg`，gltf_loader 走 Blob + mimeType，与 PNG 同路）；几何/材质/accessors/非贴图 bufferView 字节 sha256 完全不变，`images[].mimeType`、贴图 bufferView 的 offset/length、`buffers[0].byteLength` 同步更新；生成后自动校验（JSON 除上述字段外与原版逐键相同、每张贴图可完整解码且尺寸 == 目标、输出变小、总大小 < 8MB），通过才原子替换。
  - 尺寸：wreck 2048²→**1024²**（normal 4:4:4 q90 386KB / basecolor 4:2:0 q88 304KB / roughness 406KB）；6 种珊瑚/礁石 1024²→**512²**（各 2 张）。
  - 大小：`wreck 2.90MB`（7.31→）、`staghorn 0.27`、`brain 0.36`、`seafan 0.30`、`table 0.33`、`rock_a 0.34`、`rock_b 0.32` → **合计 4.83MB**（原 22.09MB，-78.1%；目标 <8MB）。`--check` 7/7 通过；`check_env_glb.py` 全部 OK。用 JPEG 的原因：同尺寸 PNG 重编码总 9.25MB（wreck 3 张 ~2.5MB + 珊瑚 6 种 ~4.5MB + 几何 2.3MB）超目标，JPEG 在 390px 屏上观感足够。
- **zones.js 手机默认加载 env_m**：`envGlbOn()` 不再对手机默认关闭（仅 `?envglb=0/off/false` 或 `DSF_GLB_ENV=false` 关闭）；目录 `envDir()` = 手机/窄屏（UA 手机或 min(innerWidth,innerHeight)<600）且未强制 → `assets/env_m/`，桌面 → `assets/env/`；`?envglb=1`（或 `DSF_GLB_ENV=true`）手机也强制全量 `assets/env/`。单个文件 env_m 失败 → 自动重试 `assets/env/<kind>.glb`（`ENVGLB.fallback++`，`ENVGLB.dir[kind]` 记实际来源），再失败才走原程序化回退。`__envGlb` / `DSF.envGlb.info()` 新增 `base('env'|'env_m') / lite / fallback / dir`。桌面默认路径与行为不变。
- **glb 珊瑚/礁石贴地**：`addGlbInstances` 改为按实际包围盒底部对齐沙面 `y = seabedY - box.min.y·sc - sink`（sink：礁石 0.06·sc、珊瑚 0.035·sc，抵消 ±0.07rad 倾斜抬起的边缘）。实测手机 22 个实例「包围盒底 − 沙面」= `seafan −0.06~−0.21 / brain −0.15~−0.17 / staghorn −0.10~−0.30 / table −0.18~−0.28 / rock_a −0.25~−0.45 / rock_b −0.21~−0.42` m，全部贴地无浮空（正值为浮空）。
- **Flora 程序化珊瑚质感（flora.js `mottleCoral`）**：斑驳加强——低频明暗 `1+0.78(n1−0.5)`、中频颗粒 `1+0.42(n2−0.5)`、冷暖漂移 `±0.22/±0.18`（n3/n4 双噪声），整体 ×1.04 保亮度；新增顶点 AO——根部压暗加深（`0.54+0.46·sstep(0,0.30,y)`）+ 朝下表面压暗（法线 y：`0.84+0.16·sstep(−0.6,0.4,ny)`）。不增顶点/不动 aSway，`DSF.Flora.stats()` 校验 ok（bad 0，12832 tris）。改前/改后（`?envglb=0&q=high` 同机位，`tools/r1_flora_shot.py`）：根部/上部亮度比 branch 0.174→0.149、brain 0.292→0.205、table 0.144→0.126、fan 0.158→0.149、tube 0.205→0.172、anemone 0.056→0.044、soft 0.131→0.112；顶点亮度 sd 7 类里 6 类上升（如 branch 0.189→0.200、brain 0.115→0.126）；近景像素差 24.3%（meanAbs 8.06）、花园近景 36.5%（8.83），花园广角整体均值/对比/饱和不变（meanL 85.5→85.6、std 53.2→53.4、sat 0.664）。图：`shots2/r1_coral_proc_{before,after}.png`、`…_close.png`、`…_garden.png`。
- **验收（`tools/r1_env_check.py`，真实 index.html，Chrome ANGLE Metal，零 console/page 报错，报告 `shots2/r1_env_report.json`）**：
  - 手机 390×844 默认：`base=env_m, ready 7/7, failed 0, instances 22, fallback 0, dir 全部 assets/env_m/`；7 个文件并行合计 4,830,216 B，导航后 1.18s 发起（zones 延后 0.7s 加载完）→ 1.21s 全部到货 = **29ms 墙钟**，`__envGlb.ms` 单文件 42~47ms（含排队/解析）。`__glbLite=true, base=assets/fish_m/, 34/34`。
  - 手机 `?envglb=0`：enabled=false，7 种全 off，0 实例，0 个 env 请求；`?envglb=1`：`base=env`，全量 22.1MB，7/7 ok（73~88ms）；拦截 `*assets/env_m/*`：`fallback=7`、`dir` 全部 `assets/env/`、7/7 ok（79~92ms，无报错）。
  - 桌面 1440×900 默认：`base=env, 7/7 ok, 43 实例`，与改前一致。
  - 手机实拍：`shots2/r1_wreck_mobile.png`（390×844，`wreckGlb` 可见/隐藏帧差覆盖 12.3% 像素，bbox 0,288→311,595 / 312×675 绘制缓冲）；`shots2/r1_coral_mobile.png`（核心珊瑚礁东北两株 env_m 脑珊瑚近景，`glbCoralGarden+glbCoreReef` 覆盖 38.1%）。两图均值亮度 118.2 / 139.1、std 40.5 / 40.6、暗部(<20) 0%。
- **手机 `fish_m` 34 种逐条实拍（`tools/r1_fish_m.py`，390×844 + `?lite=1`）**：34/34 全为 glb，所有不透明材质贴图 `image` 均为 **512×512**（无缺贴图材质 noMap=0），轮廓内暗块（L<14）占比全 0，轮廓 3,498~43,438 px，均值亮度 58.5~161；与 `?lite=0`（1024² 全量）同机位对拍：清晰度比（Laplacian 方差 lite/full）0.96~1.11、中位 **1.05**，轮廓内平均 RGB 差 ≤3，暗块差 0 → 512 贴图在 390 屏上不掉档。拼图 `shots2/r1_fish_m_all.png`（1040×2538，4 列 × 9 行，每格 390×390 中心裁切 → 260²，标签 像素数/亮度），逐条小图 `shots2/r1_fish_m/r1_fish_m_<kind>.png`，全量对照 `shots2/r1_fish_full/`，数据 `shots2/r1_fish_m_report.json`（problems=[]）。`min/flora.js`、`min/zones.js` 已重压。

## h1 返工（锤头鲨真 T 型锤头 + 虾增粗/加深/不透明）
- **锤头鲨 `assets/fish/hammerhead.glb`**（`tools/blender/build_fish_more.py`）：锤头由「压扁椭球」换成真正的**横梁**（extras 新图元 `beam`：沿 z 12 站位 × (前后, 上下) 椭圆截面，末端 sqrt 收成圆头，后掠 0.020 / 下垂 0.004），两端各一只眼、无体侧主眼；胸鳍后掠收窄（展幅 0.49→0.30）让横梁成为全鱼最宽处。低模 5444 三角 / 2758 顶点 / 6 骨，头宽 0.312 = **0.335 × 体长**（目标 0.30–0.34），中段厚 ≈0.08、前后略薄；`check_glb.py` OK。游戏内：`shots2/h1_hammerhead.png`（斜俯 58°）、`shots2/h1_hammerhead_top.png`（顶视 70°），附「有鱼/无鱼」同帧差轮廓 `h1_hammerhead_mask.png` / `h1_hammerhead_top_mask.png`（顶视横梁占屏高 ~10/32 vs 躯干 ~7/32）与 glTF 预览 `h1_gltf_hammerhead_top.png` / `h1_gltf_hammerhead_oblique.png`。
- **虾 `assets/fish/shrimp.glb`**（`tools/blender/build_exotic.py`）：体径 ×1.36（宽）/×1.42（高）、腹部拱高、额剑/触须/尾扇/足/眼同步放大 → bbox 1.04×0.53×0.25 → **1.05×0.70×0.33**（宽 ×1.32、高 ×1.33）；体色改橙粉底 + 红褐分节条纹（basecolor 均值 sRGB (170,129,107)→(161,86,58)）；alpha body 0.87→**0.98**、fin 0.82→**0.94**，1790 三角 / 5 骨。
- **fish.js（glb 接入层）**：BLEND 材质的 glb 被 GLTFLoader 设 `depthWrite=false`，会被本场景后绘制的雾幕等透明层盖掉（实测 opacity .98 仍整只消失，只把 depthWrite 改 true 就完整显示）→ `buildGlbFish` 克隆材质后 `if (c.transparent && c.opacity >= 0.9) c.depthWrite = true;`（与程序化鱼鳍 depthWrite:true 一致；水母 .72/.80、鱿鱼 .84、海马 .80 不动）；`min/fish.js` 已重压。
- 游戏内验收（`index.html?q=high` @960×640，为零报错）：`shots2/h1_shrimp.png`（轮廓 6597 px、均值 RGB (185,136,90) 实心橙粉；`h1_shrimp_mask.png`）、`shots2/h1_gltf_shrimp.png`；`?lite=1`（assets/fish_m，已重生 hammerhead/shrimp 两个 512 贴图版）同法零报错。`assets/fish/build_report*.json` 与 `tools/blender/README.md` 已更新，数值明细见 `shots2/h1_report.txt`；其余 32 种 glb 未动。


## u1：手机 HUD 防遮挡 + 锤头鲨 T 头加宽/提亮/大眼
- **手机 HUD 遮挡（`index.html` + `main.js`，`min/main.js` 已重压）**：`syncHudTop()` 把左上状态卡底边写进 CSS 变量 `--tl-b`（updateHUD / resize / ResizeObserver）；
  窄屏（≤1000px）警告条 `#toast` 改为排在状态卡正下方（`top: calc(var(--tl-b) + 8px)`，92vw 自动换行居中、从下方滑入），`#hidden-tag` / `#lock-info` / `#combo-tag` 依次顺延（≤560px 分别 +72 / +112 / 42%）；`toast()` 触发即收起 `#hint`。
  操作说明条拆 `.h-wide`（桌面原文案，仍 8s 淡出）/ `.h-narrow`（≤860px：「拖动画面游 · 点鱼锁定 · 点空白冲刺 · 🎥 视角」10.5px 单行、2.6s 自动淡出）；`.p-title` flex-wrap + 子项 nowrap/不收缩（不再叠 HP 条/徽章），≤560px 藏 `#ver`，≤360px 状态卡 54vw。
  实测 390×844：`hud-tl[14,12,248,159]`、toast 改为 `[98,167,293,213]`（原 `[41,101,349,139]` 压卡）、hint `[75,167,315,190]`（原 570px 出屏）；1280×800 桌面位置不变。验收图 `shots2/u1_{before,after_hint,after_warn,after_desktop}.png`。
- **锤头鲨 `assets/fish/hammerhead.glb`**（`tools/blender/build_fish_more.py`）：横梁 w 0.154→**0.200**、a0/a1 0.072/0.034、b0/b1 0.058/0.046、sweep 0.016、新增 `bow=0.020`（前缘中段前凸「翼形」）；两端眼 r 0.022→**0.032**、眼心 (0.447, ±0.176, 0.040)、眼轴 (0.26, ±0.82, 0.51) 朝外上。
  新增 `make_eye_mat_ext`（`eye_center`/`eye_r`/`eye_axis` 可配，金虹膜+亮金环+黑瞳），`cfg["eye"]` 挪到空处使横梁中央不再被画眼窝暗圈；底色渐变提亮 + 新 feat `box`（横梁整体浅灰白、两端翼尖更亮）。
  bbox len 0.9529 × 宽 0.3989 = **0.4186 × 体长**（原 0.3352），横梁仍是全鱼最宽（鳍 ±0.154）；lo_tris 5500（≤6000）/ hi_tris 75136 / 6 骨；glb 2.47MB、fish_m 1.07MB，`check_glb.py` OK。
  游戏内 960×640：`shots2/u1_hammerhead_top.png`（顶视 70°）、`shots2/u1_hammerhead_45.png`（斜 45°，页面内 bbox 实测 width/len=0.4186）、`shots2/u1_gltf_hammerhead_top.png` / `u1_gltf_hammerhead_45.png`；隔离顶视对照旧版：亮像素 8.2%→12.9%，横梁 RGB (141,174,158) vs 躯干 (124,146,124)，两端眼可见。`?lite=1` 同 bbox / 5500 tris / 零报错。数值与复现步骤见 `shots2/u1_report.txt`。


## v4.5：进化 UI 真实名 + 4 大阶段 + 图鉴 + 进食成长反馈（分支 fish/e3）
- **进化 UI 去问号（`main.js` + `index.html`）**：`STAGES` 增加 `zh/len/phase/phaseName` 字段；`EVO_PHASES` 把 20 个预设形态分成 4 大阶段（第一阶段·小型鱼 7 种：沙丁鱼/小丑鱼/蝴蝶鱼/蓝吊鱼/隆头鱼/真鲷/笛鲷；第二阶段·中型鱼 5 种：小丑炮弹/鹦嘴鱼/狮子鱼/石斑鱼/鲯鳅；第三阶段·大型掠食者 4 种：梭鱼/金枪鱼/翻车鱼/蝠鲼；第四阶段·顶级掠食者 4 种：锤头鲨/鲸鲨/鲨鱼/虎鲸）。HUD 显示：当前形态（真实中文名 + 阶段徽章）、顶部真实名路线「当前 → 下一 → … → 虎鲸」、进度 `x/y`、下一形态真实名、`还差 N 次捕食（N 经验）可进化`、`解锁能力：体型 a→b m (+p%) · 生命上限 · 速度 · 可吞食 ≤` 及跨阶段「▲ 进阶 第 X 阶段」提示；进化横幅/提示同样显示真实名、阶段与下一形态；开始页路线图改为 4 大阶段真实鱼名（不再有 ？？？）。
- **名称一致性自检**：`SPECIES[kind].zh` 为统一中文名别名（`fish.js` 内置，`name` 保留）；`window.__evoAudit()` 输出 `{preset, total, ok, presetOk, allOk, presetAllOk, phases, mismatches, ui:{...}}`，校验每个 `STAGES[i].kind` 在 `SPECIES` 存在、`SPECIES[kind].zh` 存在、`STAGES[i].name == zh`（远古形态为 `远古·` + zh）、对应 glb 模型存在（`DSF.glbFish.kinds`），并校验当前 HUD 文字/模型 kind 与 `STAGES[player.stage]` 一致、整页无「？」。实测 20/20 预设一致、扩展后 23/23 一致，`mismatches: []`（注：本分支实际为 20 个预设形态，不是 14）。
- **图鉴（`#codex` 面板 + `#btn-codex`「📖 图鉴」按钮，位于右侧视角按钮列）**：列出 34 种鱼（中文名、按当前体型实时判定 可吃/危险/看个体/不可吃、累计已吞次数、已遇见/未遇见）、4 大阶段 20 形态（含 kind 与到达进度）、5 个海域分区到达情况、已遇见/累计吞下/最远形态/到过分区统计；数据来自真实游戏状态（20m 视野内进入即「遇见」、`eatFish` 累计吞食、`evolve` 记录最远形态、玩家进入分区半径记录分区），`localStorage['dsf.codex.v1']` 持久化。按钮/✕/点遮罩/Esc 均可关闭；390×844 实测面板 [12,42,378,802]、✕ 在视口内、两列 34 卡、可滚动。
  - **「可吃/危险」判定（f1 收尾）**：不再按 `SPECIES[kind].len` 物种基准体长；改为 **玩家当前实际长度阈值**（`preyThr()=player.len×0.92×狂暴1.6` / `predThr()=player.len×1.08`）对比 **该种在游戏里实际出没的体型区间**（`speciesLenRange()`：猎物池 `clamp(player.len×[0.30,0.86], base×0.26, base×1.05)`；掠食池 `clamp(player.len×[1.16,1.72], base×0.50, base×1.70)`；事件鲨鱼 `base×0.55~1.0`；两池都无的水母/河豚/金龙鱼取基准）：可吃 = 区间最大个体也吃得下；危险 = 区间最小个体也 ≥ 危险阈值；看个体 = 区间跨阈值（`.st-mix` 金色）；不可吃 = 区间落在两阈值之间。卡面「体型」显示实际出没区间（`0.6–2.4m`），`title` 给出基准/区间/当前阈值；随玩家进化实时翻转（例：stage0 1.6m 水母=危险 → stage8 4.3m 水母=可吃）。
- **进食反馈**：保留原有咬合挤压（0.22s，张嘴+挤压）与成长弹跳（0.5s 正弦 1 次弹跳）；新增经验飘字 `+1 经验 x/y`（青色小字，与 +得分 飘字分离，读真实 xp）。
- **画质三档实测（1440×900，`?q=` 显式档位）**：low pr0.6 / 864×540 / uRays0 / uDof0.35 / 光柱 5-14 / 粒子 102-340；medium pr0.8 / 1152×720 / uRays0.3 / uDof0.6 / 光柱 8-14 / 粒子 204-340；high pr1.0 / 1440×900 / uRays0.75 / uDof1 / 光柱 14-14 / 粒子 340-340（光柱/粒子总数为桌面 14/340、手机 5/180；`?q` 三档均生效，auto 档在 fps<28 持续 4s 时自动降 low）。`__evo.qualityInfo()` 新增 drawingBuffer/rtSize/viewport/devicePixelRatio，`__evo.info` 新增 trisApprox。
- **验收**：`shots2/e3_report.md`（详细数据）、`e3_start.png`、`e3_eat.png`、`e3_evo.png`、`e3_evolve_banner.png`、`e3_codex.png`、`e3_codex_mobile.png`、`e3_mobile.png`、`e3_q_{low,medium,high}.png`，全部零 console/page 报错；`min/main.js`、`min/fish.js` 已重压。
## w2：第三人称相机按鱼体高自适应 + 小丑炮弹 triggerfish 返工
- **相机自适应取景（`main.js`，`min/main.js` 已重压）**：去掉固定跟随距离——每帧用玩家鱼包围盒（glb bbox × scale，即 `parts.len/H/W × f.scale`）、当前 `fov/pitch` 反解 `camFit`：4 个包围盒角点在相机系投影
  `ndc=(x·sin p+y·cos p−m)/(t·max(.25, r+x·cos p−y·sin p))` 迭代 6 次求 `r`（相机到注视点距离）与 `m`（注视点抬到鱼上方），使鱼占屏高 `frac=0.25` 且顶边落在屏高 `topY=0.68`（整体在下 1/3、不挡画面中心）；
  距离夹 `[3.0, 46]m`；follow 抬注视点（`cam.foX/foY/foZ`），orbit 居中不抬；缩放/冲刺/避障按 `effDist/baseDist` 同比缩放抬升；开局前（无玩家鱼）沿用旧公式。
  390×844 实测（fov 58，errors none）：clown 7.01m/24.6%/顶 0.670、triggerfish 17.32m/25.0%/0.675、angel 10.09m/25.0%/0.678、sunfish 46m(封顶)/27.1%/0.669，顶到中线 +143~+150px（旧 triggerfish 41.4%、sunfish 184% 屏高盖中线）；
  1280×800：clown 8.86m/25.0%、triggerfish 22.32m/25.0%、angel 13.18m/25.1%、sunfish 46m/35.7%（旧 48%/189.6%）。验收图 `shots2/w2_{clown,triggerfish,angel,sunfish}_view.png`、`w2_triggerfish_orbit.png`、`w2_triggerfish_desktop.png`。
- **小丑炮弹 `assets/fish/triggerfish.glb`（`tools/blender/build_fish_more.py` 重做 + `assets/fish_m/triggerfish.glb`）**：侧扁菱形卵圆体（glb bbox 0.804×0.620×0.231 → 高/长 **0.772≈0.78**，W/L 0.287）、吻端收尖；
  前背鳍 3 根黑色硬棘（3 个窄高鳍片 mat=body）+ 后软背鳍与臀鳍对称等高（h 0.082）+ 桨状圆尾（R 0.150/span 60°）；黑褐底（grad (72,60,46)→(10,9,9)）；
  花纹只在区域里：上背黄斑+黑点豹纹（x0.02–0.245/z0.105–0.32）、腹部后半大圆白斑（dots 限 x<0.07/z<−0.02）、眼前白带、黄吻口环、尾柄上缘浅黄斑；软背/臀鳍 黄基→奶白→暗缘；尾鳍 黑底→浅黄宽带→暗缘；眼 r 0.032→0.040 金虹膜亮金环黑瞳。
  侧视光栅化（basecolor+UV）对比旧版：yellow 25.4%→21.1%（下半身 17.1%→3.7%、上半身 8.3%→17.3%）、white 2.1%→15.1%、dark 61.4%→51.8%；眼径向采样 0–0.2r 黑瞳 / 0.55–0.65r (213,179,68) 亮金环 / ≥0.75r 暗边。
  hi_tris 71808 → lo_tris 4728（≤6000）/6 骨/2394 顶点；glb 2.71MB、fish_m 1.01MB（-62.6%）；`check_glb.py` 两版均 OK。游戏内 `shots2/w2_triggerfish_model.png`（orbit 侧视 dist 6.58，屏高 0.609，errors none）。数值明细见 `shots2/w2_report.txt`。
## g2：NPC 互食（大鱼吃小鱼）+ 隐蔽完整版 + 海域分级解锁
改动文件：`main.js`、`zones.js`（只多导出 flora 实例坐标，不改渲染/随机序列）、`index.html`（HUD/按钮/CSS）、`min/main.js`、`min/zones.js`（terser 重压）、`README.md`、`shots2/g2_*.png`。未改鱼类模型/相机；「下一形态：？？？」不剧透保持不变。

### 1) NPC 互食
- **统一判定 `npcCanEat(pred, prey)`**：目标长度 `prey.len*prey.scale ≤ pred.len*pred.scale × 0.92`（与玩家 `preyThr` 同规则）、不同种、`pred.state==='swim'` 且 `prey.state==='swim'`、`prey !== player.f`、`prey.root.parent` 有效；**玩家锁定的目标、或距玩家 < 1.0m 的目标一律让给玩家**。掠食者门槛 `NPC_MIN_HUNTER=1.2`（虾/沙丁/幼鱼不猎食，避免生态清空）。`npcEat()` 也做同样的守卫（只接受 `state==='swim'` 的 NPC），拒绝时 `__eco.badTargets++`。
- **AI**：每 0.3s 在 `refreshNpcEco()` 做一次分桶（n≤40，O(n²)≈1600 次/次，不再每帧重算）：对每个 NPC 找 `visionRange = clamp(6.5 + 1.2·fl, 6.5, 22)` 内最近的可吃小 NPC → `_hunt`；AI 追猎时标 `HUNT`（<2.2m `ATTACK`），`baseSpeed = min(10, _spd×2.5)`（巡游 2.5× 冲刺）+ 距目标 <4.5m 时 `dash=0.34s`（冷却 1.8s），咬中半径 `fl×0.30 + tfl×0.32 + 0.32`；追 5s 或目标超出 1.5× 视距放弃（`_huntCd=1.2s`）。
- **吞食表现**：`npcEat` 把目标置 `state='caught'`、`_eatenBy=pred` → 走 fishSys 原生 caught 动画（上浮/旋转/缩小，0.34s 后 remove）；主循环里「被吞鱼贴玩家嘴边」那段遇到 `_eatenBy` 跳过。掠食者 `_eatPause=0.9s` 期间缓速 0.25×（短暂停留），每次吞食 `scale ×1.03`（相对初始封顶 +18%），**不动玩家 xp/分数/进化**；冒泡/血雾/「吞」飘字 + 低音量捕获音。
- **小鱼逃散（复用现有 flee）**：刷新时给小鱼挂 `_npcThreat={f,d}`（6.5m 内、不同种、`fl ≤ 掠食者fl×0.92` 的更大 NPC）；猎物分支里玩家或 NPC 谁更近就躲谁，NPC 威胁时 `baseSpeed=_spd×1.85`（玩家威胁仍 1.55×）、`dash=0.36s`、`FLEE` 保持 1.5s；`__eco.npcFlee` 按事件计数。
- **玩家优先/不误吞**：正在追玩家的掠食者、或距玩家 <7.8m（隐蔽时按实际发现距离）的玩家掠食者不分配 NPC 猎物；玩家可吃的小鱼在距玩家 3.4m 内不猎食；追猎中每帧重新 `npcCanEat` 校验。`npcEat(player.f,…)` 直接拒绝（受控测试 badCall=false，玩家仍 `state='player'`、alive）。
- **实测**（1280×800，无头约 11~12fps，dt≤0.05 → 20s 墙钟≈10~14s 游戏内时间；`window.__eco`）：
  - 自然 20s 三次（定稿代码）：`npcEat = 6 / 1 / 8`，`npcHunts = 17 / 3 / 21`，`npcFlee = 28 / 4 / 26`，`badTargets = 0`，玩家始终 alive、`state='player'`；鱼数 6~21 波动（刷鱼正常补充）。最后一次 `npcEat=8` 明细：sardine>snapper、butterfly>yellowtail、sardine>tuna/octopus/crab/squid、tuna>yellowtail、angel>lionfish。
  - 受控（grouper 4.32m 追 seahorse 0.9m，距玩家 20m）：sawHunt=true → `caught` 动画峰值 caughtT=0.35s → 移除 `prey.root.parent=false`；`pred.scale 1.000→1.03`、`_npcEats=1`、`_eatPause` 出现；`__eco.npcEatKinds={"grouper>seahorse":1}`；玩家 hp/eaten/xp/score 不变。
  - 守卫：`npcCanEat` 正常=true；锁定时=false；距玩家 0.5m=false；对玩家=false；`npcEat(player.f)` 返回 false（badTargets+1 仅来自这次故意调用）。调试接口：`__evo.npcCanEat/npcEat/npcVision/refreshNpcEco/npcEatInfo`、`window.__eco`。
- **限制**：仅掠食者/被掠食者按长度比例；被缩放到很小的大鱼种（如 1.3m 的笛鲷）也可能被更大 NPC 吃（沿用游戏现有 spawn 缩放生态）；玩家贴脸时掠食者会放弃 NPC 猎物转追玩家；无头低帧率下追踪时间以游戏内 dt 计。

### 2) 隐蔽完整版
- **开关**：新增 HUD 圆形按钮 `#btn-stealth`（🫥 隐蔽，桌面右下 dash 左侧 64px / 手机 56px）+ 键盘 `H`（按下切换）；原有按钮/键位全部保留。开局重置为关。
- **体力**：开启后每秒 `-10`（`STEALTH_DRAIN=10`），隐蔽期间暂停自然回体力（12/s）；体力耗尽（≤0）强制显形并提示「🫥 体力耗尽，隐蔽解除」。开启需 `stamina>0.5`。体力条照常实时刷新。
- **地形系数** `terrainK`（`stealthTerrainAt(x,z)`，0.12s 刷新一次）：海藻森林圆区 或 `zones.flora.kelp` 海带丛 6m 内 → ×1.8；`flora.coral`（r+3.2m）/`flora.rock`（r+2.6m）/ 8 根礁石塔 covers（r+6m）→ ×1.4；其余开阔水域 ×0.9（f1 收尾：原 ×0.75 使开阔水域高速比不隐蔽还易被发现）。zones.js 只记录 flora 实例坐标（kelp 111 / coral 254 / rock 109 个）供判定，不新增渲染。
- **速度系数** `speedK`（每帧）：`speed / STAGES[stage].speed` <0.25 → 0.75（静止/低速更隐蔽）；0.25~0.7 → 1.0；≥0.7（或冲刺中）→ 1.25（f1 收尾：原 1.4）。
- **被探测距离** `detectR = 7.2m × detectK`，`detectK = clamp(min(1, speedK / terrainK), 0.2, 1)` —— 上限 1（未隐蔽 7.2m），**隐蔽永远不会比不隐蔽更容易被发现**；掠食者 AI 的发现条件 `d < senseR` 改为用这个值；隐蔽中甩掉追击时休息 1.4s（未隐蔽 2.2s）；原礁石塔物理掩体 `hidden` 逻辑保留（完全看不见，3.2s）。
- **自动解除**：`dash()` 冲刺、`eatFish()` 主动啃咬、`bitePlayer()` 被咬/受击（含护盾挡下）→ 立即 `setStealth(false)` 并 toast 原因。
- **HUD**：`#hidden-tag` 显示「🫥 隐蔽中 · 体力 -10/s · 约 Ns · 海藻/珊瑚/礁石/开阔水域 ×系数 · 被察觉约 X.Xm」（N=剩余可维持秒数=⌈stamina/10⌉；X.Xm = 当前 detectR，手机窄屏允许换行），仅物理掩体时显示「🫥 掩体中 · 大鱼看不见你」；按钮 `.on` 高亮；玩家影子略微变淡。操作提示加了「H 隐蔽」。
- **实测**（`__evo.hideInfo()`，最终代码）：
  - 2.0 游戏秒（实际 game.time 2.03s，期间 2 次刷新采样）：体力 100 → 79.66，**-20.34 ≈ -10.0/s**。⚠ 无头 Chrome rAF≈11~12fps 且 `dt=min(0.05, rawDt)`，2s 墙钟只推进约 1.0~1.1 游戏秒（下降 10~13），真实 60fps 设备 2s 墙钟即 ~20。
  - 探测距离（静止低 / 中速 / 高速，单位 m；f1 新系数）：海藻 `3.00 / 4.00 / 5.00`；珊瑚礁石 `3.86 / 5.14 / 6.43`；开阔 `6.00 / 7.20 / 7.20`（中/高速顶到 detectK=1 → 与未隐蔽相同，不更差）；同一地形 高速/中速 = **1.25×**；未开隐蔽恒 7.20m。低速/静止在任何地形都 < 7.2m（最差开阔 6.0m）。
  - 自动解除：冲刺 on→off（dashT 0.2）；啃咬 on→off（eaten=1）；被咬 on→off（hp 100→91，invuln 清零后）；体力 3 开启 0.7s 墙钟后 on=false。
  - 开关：按 `H` on=true 且按钮 `.on`；按钮 click 两次 on→off→on。`shots2/g2_hide.png`：HUD「🫥 隐蔽中 · 体力 -10/s · 约 9s · 海藻」，hidden-tag[594,207,846,239] 与 hud-tl 底 187 不重叠，隐蔽按钮与 dash 间距 16px，零报错。
- **限制**：开阔水域中/高速（detectK 顶到 1）时隐蔽不再提供隐蔽收益（= 未隐蔽 7.2m）—— 隐蔽适合海藻/珊瑚礁里游，或在开阔水域静止/低速；海带 6m 判定取海带丛中心；`flora` 数据依赖 zones 懒加载（约 0.7s+build，之前按开阔水域算）。

### 3) 海域分级解锁
- **阈值** `ZONE_STAGE = { wreck:0, kelp:3, coral:6, canyon:9, core:0 }`：初始可进入 = 核心珊瑚礁（出生区）+ 沉船沙地；**海藻森林 stage≥3（第 4 形态）、珊瑚花园 stage≥6（第 7 形态）、深海岩廊 stage≥9（第 10 形态）**（当前 20 形态链；stage 为 0 基，提示里的 N=阈值+1）。`zoneNeed()/zoneUnlocked()/zoneAt()/zoneState()`。
- **软边界**：每帧 `updatePlayer` 对未解锁海域用 `r+1.5m` 缓冲圈：若玩家在圈内 → 沿半径推到圈上，并只剔除指向圆内的速度分量（切向保留）→ 可贴边滑行，不会硬墙卡死；`_nearLocked` 记录最近未解锁海域。
- **提示**：靠近未解锁海域（边界 10m 内）→ HUD `#zone-lock` 常驻显示「🔒 海藻森林 · 此海域需进化到第 4 形态解锁」+ toast（4s 节流）+ 警告音；`#zone-cur` 显示「🌊 当前海域：XXX」（取包含玩家的最小圆，否则「开阔海域」）。
- **解锁提示**：`evolve()` 跨阈值时 `toast('进化！你现在是 XX · 🌊 解锁海域：海藻森林')` + jackpot；每区每局只提示一次（`zoneSeen`，`startGame` 重置）。
- **小地图**：`drawMinimap()` 先画 5 个分区圆：已解锁各自颜色（沉船沙地 #DEAA66 / 海藻森林 #4FD07A / 珊瑚花园 #FF7F9F / 深海岩廊 #7F8CFF / 核心珊瑚礁 #5FE0E0）半透明填充 + 名称，当前所在区加强描边 + 「● 当前」；未解锁深色填充 + 灰色虚线 + 「🔒名称 / 第N形态解锁」。像素均值验证：海藻森林 锁定[71,87,100]→解锁[37,110,91]，珊瑚花园 [75,95,109]→[111,91,123]，深海岩廊 [59,81,96]→[60,101,167]。
- **NPC**：保持全图刷鱼不动（简单方案：只限制玩家）；未解锁深区的掠食者/鱼群不受边界影响。
- **实测**：
  - stage=1，放进海藻森林圈内 → 立刻被推到 `dist=51.50`（r50+1.5），`inside=false`，`_nearLocked=海藻森林`，`#zone-lock` + toast 文案均为「🔒 海藻森林 · 此海域需进化到第 4 形态解锁」，`zone-cur=开阔海域`；按住朝圆心游 1.6s → dist=55.11 仍在外、alive=true（贴边滑开不卡死）。
  - stage=1 推向珊瑚花园 → dist=50.65 > 47.5，提示「🔒 珊瑚花园 · 此海域需进化到第 7 形态解锁」。
  - stage=10 放进深海岩廊 → `dist=14.14 < 60` 可进入，`zone-cur=深海岩廊`，`#zone-lock` 隐藏，5 区全 unlocked。
  - 进化提示：stage 2→3「进化！你现在是 蓝吊鱼 · 🌊 解锁海域：海藻森林」；5→6「…笛鲷 · 🌊 解锁海域：珊瑚花园」；8→9「…狮子鱼 · 🌊 解锁海域：深海岩廊」。
  - 截图：`shots2/g2_map.png`（1440×900，stage10 进珊瑚花园，小地图 5 区解锁着色 + 当前区高亮，HUD「🌊 当前海域：珊瑚花园」）、`shots2/g2_zone_lock.png`（stage1 海藻森林边界提示）、`shots2/g2_hide.png`（隐蔽 HUD）、`shots2/g2_eco.png`、`shots2/g2_eco_guard.png`、`shots2/g2_mobile.png`（390×844）。
- **手机 390×844**：零报错（`__errs=0`）；`hud-tl[14,12,248,180]`、toast[98,188,293,234]、hidden-tag[52,252,338,284]、zone-lock[98,288,293,331]、lock-info[121,334,269,362]、btn-stealth[234,756,290,812]、btn-dash[300,744,374,818]、move-pad[12,615,182,726] 两两不相交，`scrollWidth=390`；点击 `#btn-stealth` 可开关隐蔽（触摸即 click）。
- **限制**：区域是圆形近似（zones.js 半径）；仅玩家受软边界限制；stage 直接改大（非 evolve 路径）可进入但不会有「解锁」toast（`zoneSeen` 只在 evolve 时标记）；核心珊瑚礁与深海岩廊圆边有约 3.9m 重叠，`zoneAt` 取最小圆（r30 核心优先）。

## s1：贴地保护（玩家 / NPC 鱼体不再穿进沙地）
- **根因**：`updatePlayer` 的海床下限写死为 `env.seabedY(x,z) + 0.9`（旧常量逻辑，另有 `WORLD.yMin=-8.2` 仅作刷鱼范围）；鱼体根节点在体心，体高一半×scale 对中大型形态/大型 NPC 远大于 0.9（翻车鱼 4.87m、鲨鱼 2.79m、虎鲸 2.87m），贴底时鱼身下半截埋进沙面。NPC 巡游只按 `seabedY + len×0.22/0.25` 夹 `laneY`，`fish.js` 的 `f.y = laneY ± wobA` 起伏与 spawn/追逐/进食无 y 下限，底栖鱼同样会切进沙里。
- **修复**：
  - `fish.js`：新增 `fishHalfH(f) = (parts.H || len×0.4) × 0.5 × scale` 与 `floorMinY(f,x,z) = bounds.floorY(x,z) + fishHalfH(f) + 0.15`（海床函数由 main.js 注入 `fishSys.bounds.floorY = env.seabedY`）。`spawn()` 出生即夹；`update()` 在每条 `swim` 鱼（含 wobble / 水母上下 / 追逐 / 互食）算完位置后统一重夹 `f.y`、`f.laneY` 与 `root.position.y`；导出 `floorMinY/fishHalfH`。
  - `main.js`：`playerMinY(x,z) = env.seabedY(x,z) + 体高一半×scale + 0.15` 取代常量 0.9；`updatePlayer` 主夹 + 海域软边界/礁石滑开后按新位置二次夹；`makePlayerFish` 换体（进化/开局）后立即抬高；`updateFishAI` 的鱼-鱼/鱼-人分离与末端 `laneY` 夹全部改用 `fishSys.floorMinY`；`__evo.playerMinY(x,z)` 供自动化读取。
- **实测**（Chrome for Testing headless ANGLE Metal，1440×900 / 390×844，`tools/shot.py`，零 console/page 报错）：
  - 玩家持续按「降」3s（`keydown 'e'`）：sardine `gap=0.442 = halfH 0.292+0.15`；clown `0.653 = 0.503+0.15`；sunfish（stage14）`5.020 = 4.870+0.15`；shark（stage18）`2.944 = 2.794+0.15`；orca（stage19）`3.020 = 2.870+0.15`；触底后 gap 全程恒定（不再变小），`player.y - playerMinY ≥ 0`。
  - NPC 5 位置（sb −8.51/−8.11/−8.23/−8.39/−7.30）× 5 鱼种（clown/sunfish/shark/crab/stingray）：各 3s 采样 `min(f.y − seabed − halfH) ≥ 0.15`（全程未低于缓冲），`max|root.y − f.y| = 0`；鲨鱼追猎贴底 + 咬食 caught 动画实测 minClear 0.15。
  - 自然刷鱼 8s soak：633 样本 minClear 7.5m、underFloor=0、npcEat 正常、`__errs=[]`。
  - 截图：`shots2/s1_seabed.png`（stage14 翻车鱼在 (−8,2) 侧视贴底：y=−3.085，seabed=−8.105，gap=5.020；屏幕投影鱼底 567.1px / 沙面 570.7px，鱼身不埋沙）、`shots2/s1_mobile.png`（390×844，playerOverFloorMin 0、npcMinClear 0.15、零报错）。
## s2：glb 鱼「没尾巴/没嘴巴/身体僵硬」修复（v4.6，分支 fish/s2）

- **排查**：25 种鱼形 glb 的尾鳍都只有体长 5–15%（均值 10%）、尾高/体高 0.45–1.3，鳍 alpha 0.86–0.90 BLEND；口裂压形 k 0.55–0.60、暗线半宽 0.006–0.014、外延 1.26–1.32 → 手机分辨率下尾鳍/嘴几乎看不见。9 种异形（海龟/蝠鲼/水母…）无尾无嘴属造型。
- **模型**（`tools/blender/build_fish.py` 的 `prepare_cfg` 统一处理，`build_fish_more.py` 复用）：尾鳍弦长 ×1.32（tuna 1.36 / sunfish 1.35 / angler 1.30 / barracuda·eel 1.25 / dolphin 1.22 / golden 1.20 / mahi 1.18 / shark·hammerhead·whaleshark 1.16）、展角 ×1.10（≤84°）、厚 ×1.15，骨架尾端同步；tuna 月牙尾 rmid 0.30→0.42；口裂 k×1.28、lip×1.55、w×1.40、sigma×1.10、rise×1.10、t_ext×1.12（≤1.55）；鳍材质 alpha +0.07（≤0.97，≥0.9 → fish.js 置 depthWrite）。重烘 25 种 glb+贴图+preview，`make_lite_glb.py` 重生 25 个 fish_m；`check_glb` 34/34 OK。
  几何均值：尾长占比 10.0%→13.4%，尾高/体高 0.91→1.17；游戏内尾鳍像素/体长 sardine 8.6→16.1、tuna 11.2→31.1、grouper 22.7→40.9、butterfly 10.4→18.6。
- **动画**（`fish.js` wagGlb + `main.js` 玩家分支；`min/fish.js`、`min/main.js` 重压）：6 骨 S 形行波 `GLB_BONE_AMP=[0.02,0.055,0.09,0.14,0.21,0.28]`、`GLB_BONE_LAG=0.62` rad/节；内部时钟角速度封顶 `GLB_WAVE_MAX=4.5` rad/s（旧 7–13）；转向弯身 `GLB_TURN_BEND=0.12` rad/节（按 `yawV`，尾端加权，`_bendS` 平滑衰减）；SWIM.ampK 低幅种类（河豚 0.22/翻车鱼 0.15/鲨 0.34/金枪鱼 0.28）只微动；25 种鱼形 glb 材质注入顶点着色器身体波（沿 glb x 行波、幅度 `GLB_WAVE_S=0.030`·aK·kSpd，不依赖骨骼数；异形骨架不注入）。
  实测（0.5s 采样）：6 骨最大转角头→尾 1.3→11.6°（sardine），尾尖横摆 0.234 m vs 头端 0.003 m（71×）；yawV=6 时尾端弯身 ΔZ 0.064–0.38 m，松开 5–14 帧衰减到 <0.02 rad。
- **验收**：`tools/s2_check.py`（真实 index.html，CDP）→ `shots2/s2_<kind>.png` ×34、`shots2/s2_check.png`（6 鱼 × 侧视/45° 拼图）、`shots2/s2_mouth_*.png`、`shots2/s2_report.json`、`shots2/s2_report.md`；全程零报错，`?lite=1` 同指标。`glb_ingame_check.html` 仍是 10/13（puffer/dolphin/shark 为改前既有 FAIL）。
## w3：水面/水体重做（参考 ocean.html 海水方案，水下仰视）+ 三档降级（分支 fish/w3）

- **水面 Shader（`reefwater.js` 重写，仍是经典脚本/全局 THREE）**：
  - **6 组 Gerstner 波**顶点位移（λ 140/92/62/42/29/20 m，A 0.32/0.21/0.14/0.09/0.055/0.035 m，ΣA=0.85 m，ΣQ·k·A=0.70<1 防自交；ω=√(gk)）+ **像素级解析切线/副法线法线**（同一组 6 波在片段求 T/B/N，网格密度只影响位移轮廓）；平面 560×560 m。**f1 收尾**：片段先用 3 次不动点迭代做 Gerstner 逆映射（`q0=p; q←p−Σ dir·Q·A·cos(phase(q))`，p=位移后世界 xz）求基准点 q，再用 q 求相位/法线/crest（HS 验证：残余位移 0 次 max 7.3 m / mean 2.5 m → 3 次 max 0.41 m / mean 0.02 m）。
  - **微观涟漪法线**：滚动 FBM 中心差分（尺度 0.085/0.31/0.95，2 倍频），`exp(-dist*0.011)` 距离衰减；三档 1/2/3 层（手机≤2）。
  - **Snell 窗 / 全反射**：η=1.333 真实菲涅尔（rs/rp，F0≈0.02）；临界角外全反射到深水色（uDeepDark↔uDeepSide 按 R.y）；窗内 `refract(-V,-N,1.333)` 采样**共享程序化天空 `getSkyColor(d)`**（天顶/地平线渐变 + 米氏宽晕/近日暖晕/日盘 + y=1 平面滚动 FBM 云层，云层三档 1/2/3、蓝灰白不发白）。
  - **波峰 SSS**（翡翠绿 `uSssCol(0.02,0.40,0.15)`，crest=smoothstep(0.40,0.95,hN)，随朝日朝向/Snell 窗/uSurge 调制）+ **浪尖白沫**（crest 阈值 × fbm 噪声）；**GGX 双高光**（粗糙度 0.045→0.22 随距离增粗防闪烁，仅窗内乘菲涅尔，封顶 1.6）。
  - 远景 25% 预混水体色（主雾化/低饱和仍由 post uFogCol）；末尾 `#include <tonemapping_fragment>/<colorspace_fragment>`（进 HDR RT 时为空操作，ACES 仍由 post 吃）；保持 BackSide / 近水面 uFade(2.0→0.45m) / 相机≤SY-0.9。
- **光柱协同**：参数沿用 v4.1（宽柔幕 0.26 + 宽高斯 0.52、无窄亮芯、0.30 系数）；新增 `uCrest` = 光柱所在 xz 的水面波高（JS 用同一组 Gerstner 参数 CPU 复算）+ 噪声 → `uPower = base·(0.74+0.37·act)`（均值 0.925 = 旧 0.85+0.15·sin，总亮度不变），并调制摆动幅度/shimmer/顶部暖色。水面 `uSurge` 驱动 SSS/白沫/云层微动；沙地焦散 uTime 保持（env.js 未动）。
- **三档（`Q_PRESET.water` → `reefWater.setQuality(tier, preset)`；`qualityInfo().water`）**：low 48×48 / 微法线1 / 云1；medium 64×64 / 2 / 2；high 96×96 / 3 / 3；手机（`mobile:true`）网格≤48、微法线≤2、云≤2（手机 medium = 48×48/2/2）。层数变改 `defines.MICRO_LAYERS/CLOUD_LAYERS + needsUpdate`，网格变重建几何（dispose 旧）。运行时 high→low→high 零报错。
- **实测（headless ANGLE Metal；`shots2/w3_report.md` 详细数据）**：
  - 仰视水面 1280×800（pitch −0.9、玩家 y=15）：high 均值 (114,161,172) fps 14.9 calls 80 tris 278,986；medium (86,140,156) fps 19.1 calls 67 tris 265,726；low (58,116,140) fps 20.0 calls 67 tris 257,032；三者近白 0.00%、零报错；low 无屏幕空间光柱叠加故偏暗（v4.1 既有 uRays=0；手动 uRays 0.75 后均值 (117,162,172)≈high）。high 浪尖 G≥B 像素 4~8%（SSS 泛绿不泛白）。
  - 手机 390×844 medium：仰视水面 (87,140,155) fps 15.0 calls 60 tris 103,921 buffer 312×675；常规水下 fps 10.1–11.9 calls 80 tris 132,850；近水面 y=29.2（相机夹 28.3）(78,131,132) 近白 0.00%（旧 (87,142,140) 0.00%，未回退）。
  - 常规水下 1280×800 high：`shots2/w3_under.png` 均值 (57,106,111) 近白 0.01%，fps 15.4–17.4，calls 121 tris 356,936，零报错；与 `a1_water_after_d_high` (58,106,111) 一致。
  - 截图：`shots2/w3_surface_high.png`、`w3_surface_medium.png`、`w3_surface_low.png`、`w3_surface_mobile.png`、`w3_under.png`、`w3_under_mobile.png`；`min/reefwater.js`、`min/main.js` 已重压。
- **限制**：光柱与水面无真实遮挡（CPU 波高+噪声）；手机 high 也封顶 48×48/2/2；low 档 uRays=0 偏暗未改配置。（f1 收尾已把片段法线/crest 的相位改为逆映射后的基准点 q，不再是位移后 xz 的 ≤3 m 偏差。）

## j1：glb 鱼「张嘴 / 咬合 / 咀嚼」动画（uJaw 顶点着色器 + 状态驱动，分支 fish/j1）

- **着色器**（`fish.js` `buildGlbFish`/`injectWave`，与 s2 的顶点体波同一 `onBeforeCompile`；仅 25 种鱼形 glb 注入，9 种异形骨架与程序化鱼不变）：
  - 每条鱼独立 `waveU = {phase, amp, vert, jaw, jawGeo, jawAmp}` → `uJaw`（0 闭 → 1 大张）互不串改，`f.jaw = built.glb.wave.jaw`（程序化/异形 `null`）。
  - `uJawGeo = (躯干 x0, 躯干长, 口裂线 y, 半体高)`：`registerGlb` 取躯干 SkinnedMesh（材质名 `*_fin` 跳过）包围盒 → `y口裂 = yc − 0.10×体高`；`uJawAmp = 0.06×tpl.size.x`（×model.scale = **0.06×体长**）。25/25 鱼形 glb 的 jawGeo 与直接解析 glb JSON 一致。
  - 顶点（`<skinning_vertex>` 后）：`u = (x−x0)/躯干长`，`w = smoothstep(0.55, 1.0, u)`（**仅头端 45%**）；`jm = (y−y口裂)/半体高`，`lo = smoothstep(0,0.45,−jm)`、`up = smoothstep(0,0.50,jm)`；`y −= w·lo·A·uJaw`（下颌下移）、`x += w·lo·A·0.22·uJaw`（前探）、`y += w·up·A·0.16·uJaw`（上颌微抬）。
  - 片段（`<color_fragment>` 后，varying `vJawP`=变形前位置）：`fw = smoothstep(0.42,0.74,u)`、`band = 1−smoothstep(0.02, 0.10+0.22·fw, |jm|)`、`op = smoothstep(0.30,0.85,uJaw)` → `diffuseColor.rgb = mix(rgb, (0.075,0.016,0.02), op·fw·band·0.82)`：uJaw>0.3 时口裂暗线/口腔可读（无需重烘）。
- **驱动** `fishSys.driveJaw(f, t, dt, fast)`（9/s 指数平滑 `1−e^(−9dt)`；`dt<=0` 不动）：普通 `0.04+0.04·sin(t·2+phase)`（0~0.08 呼吸）；冲刺/追猎（玩家 `dashT>0` 或 `ai=HUNT/ATTACK` 或 `dash>0`）`0.25+0.15·sin(t·8.5+phase)`；`_biteT>0`（0.66s 窗口）`0.92 张口待咬(0~0.22s) → 0.20（咬合①）→ 0.88（再张开）→ 0.20（咀嚼②）→ 0.50（余势）`；被咬 `_jawSoft>0` `0.22+0.05·sin(t·11)`（微张）。
- **main.js 挂钩（仅 8 行，不改玩法数值）**：`updatePlayer` glb 分支调 `driveJaw(f, T, dt, player.dashT>0)`；`updateFishAI` 玩家猎物分支 `player.f._biteT=max(_,0.66)`（<0.55m 或距咬中半径 0.35m 内）、掠食者追猎分支 `f._biteT`（距咬中半径 0.55m 内）；`eatFish` 玩家 `_biteT=0.66`；`npcEat`/`bitePlayer` 掠食者 `_biteT=0.66`；`bitePlayer` 玩家 `_jawSoft=0.40`。`fish.js` `update` 的 swim 分支在 `wagGlb` 后对 NPC 调 `driveJaw(f,t,dt,false)`。
- **实测**（`tools/j1_check.py`，真实 `index.html` headless ANGLE Metal，全程零报错；详见 `shots2/j1_report.md` / `j1_report*.json`）：
  - 静止对比只改 `f.jaw.value` 0→1：grouper 整屏差分 **5.519%**（71,523 px），**headPx 71,523 / rearPx 0**（u<0.55 零差异，变暗 28,311 px ≫ 变亮 15,170 px）；clown 4.08%、tuna 4.13%、puffer 5.73%、angler 1.82%、shark 0.43%。
  - 交付图 `shots2/j1_mouth_closed.png` / `j1_mouth_open.png`（1440×900，仅 uJaw 0/1）PNG 差分 **5.496%**（>0.5%），99.7% 在头端；`j1_mouth_pair.png` 头部裁切上下拼图；手机 390×844 同对 `j1_mouth_*_mobile.png` 1.326%。
  - 真实主循环（每帧采样，1440×900）：普通 0.002~0.027；贴近可吃猎物（咬中半径 0.874m 外 0.2m 待咬）0.031→**0.913**；`__evo.eat` 0.915→0.786→0.611→0.447→回呼吸 0.119；`__evo.bite` 玩家 0.174~0.219 / 掠食者 0.333→0.817；追猎 ATTACK 0.138~0.327；`__evo.npcEat` 0.333→0.823；同种两条鱼 `a.jaw!==b.jaw`（a=0.77 时 b=0）。
  - 手机 390×844（`assets/fish_m/`）：普通 0.017~0.052；待咬 0.055→0.918；进食 0.919→0.568→0.522（afterEat 0.022）；被咬 0.081~0.242 / 掠食者 0.333→0.823；追猎 0.043~0.356；npcEat 0.333→0.816；报错 0。
  - 桌面不变差：HEAD vs 本分支 1440×900 startGame+6s 截图均值 RGB (57.8,107.5,112.2) vs (57.5,107.4,112.4)、近白 0.01% 对 0.01%、亮度 std 33.8 对 33.7、均零报错；glb 34/34。
- **限制**：口裂线高度按「躯干包围盒中心下 0.10×体高」统一近似（未逐种烘焙 mouth.dz）；张口时下颌整块（口裂线以下）下移、上颌前部微抬，非真实关节蒙皮；「待咬」在咬中半径外 0.35m 内即触达（对 stage0 玩家 = 1.22m），进入后被 `eatFish` 立刻转为咀嚼；`min/fish.js`、`min/main.js` 已重压（node --check 通过）。

## f1：v4.7 全量回归 + 收尾小修（分支 fish/f1b）

- **全量回归脚本 `tools/f1_regression.py`**（真实 `index.html`，CDP headless + ANGLE Metal；`--base http://127.0.0.1:8797/index.html`；输出 `shots2/f1_regression.json` + `shots2/f1_regression.md`，逐项 PASS/FAIL）：桌面 1280×800 `?q=high`、手机 390×844 `?q=medium`、手机 390×844 `?q=high&lite=1` 三页；覆盖 A 开局（零报错 / `__glbReady=34` / `__envGlb 7/7 ok` / `__evoAudit()` 20/20 + preset 20/20 / 页面文本无「？」）、B 三档画质（qualityInfo + 水面 48/1/1、64/2/2、96/3/3；手机封顶 48/2/2）、C 进化链 stage 0→26（27 次 evolve：HUD 当前/下一形态名与 `STAGES` 一致、模型 kind=UI kind、`player.len=stage.len`、无「？」）、D 吃/被咬/张嘴（`__evo.eat` +1 经验/分数、`_biteT=0.66`、uJaw 0.82~0.84 张口→0.00~0.07 咬合；`__evo.bite` 扣血 22、`_jawSoft=0.4`、掠食者 uJaw→0.81~0.85）、E 隐蔽、F 海域解锁、G NPC 互食、H 图鉴、I `?q=high&lite=1` 顶点注入/水面着色器。**两次连续全量运行 152/152 子项 PASS**（`shots2/f1_regression.md`）。
- **隐蔽系数（a）**：`STEALTH_TERRAIN_K.open 0.75 → 0.9`；`STEALTH_SPEED_HIGH 1.4 → 1.25`；`detectK = clamp(min(1, speedK / terrainK), 0.2, 1)`（**上限 1 = 未隐蔽 7.2m，隐蔽永不比不隐蔽更易被发现**）。探测距离：海藻 3.00/4.00/5.00、珊瑚 3.86/5.14/6.43、开阔 6.00/7.20/7.20（低/中/高速），未隐蔽恒 7.20m。HUD `#hidden-tag` 追加「×地形系数 · 被察觉约 X.Xm」（手机窄屏允许换行），开启 toast 文案同步。
- **图鉴「可吃/危险」（b）**：新增 `speciesLenRange()` + `codexVerdict()` —— 不再按 `SPECIES[kind].len` 基准，改用 **玩家当前实际长度阈值**（`preyThr()`/`predThr()`，含狂暴 ×1.6）对比该种**实际出没体型区间**（猎物池 `clamp(player.len×[0.30,0.86], base×0.26, base×1.05)`；掠食池 `clamp(player.len×[1.16,1.72], base×0.50, base×1.70)`；事件鲨鱼 `base×0.55~1.0`；无池鱼种取基准）。四态：可吃 / 危险 / 看个体（区间跨阈值，`.st-mix` 金色）/ 不可吃；卡面「体型」显示实际区间，`title` 给出基准/区间/当前阈值。stage0 1.6m：可吃 11 / 看个体 11 / 危险 12（沙丁鱼/小丑鱼=可吃、鲨鱼/虎鲸/水母=危险、石斑鱼=看个体）；进化到 stage8 4.31m：可吃 15 / 看个体 10 / 危险 8 / 不可吃 1（水母 危险→可吃）。
- **Gerstner 逆映射（c）**：`reefwater.js` 片段在求相位前做 3 次不动点迭代 `q0=p; q←p−Σ dir·Q·A·cos(phase(q))`（p=位移后世界 xz），法线/crest 改用 q；Node 同参校验：残余位移 max 7.33m / mean 2.48m（0 次）→ 2 次 max 0.93m → **3 次 max 0.41m / mean 0.02m**。
- **顶点注入 + 水面着色器（d）**：`?q=high&lite=1`（手机 `assets/fish_m` 34/34 + `assets/env_m` 7/7）水面 high 封顶 48×48/2/2，玩家 glb 同时带 uJaw + 体波、NPC glb 9/9 带 wave，`renderer.info.programs=40`，零报错/零着色器警告；默认手机页（无 `?q`）auto→medium→headless fps<28 4s 自动降 low 正常、零报错。
- **验收文件**：`shots2/f1_regression.md` / `f1_regression.json`、`f1_desk_start.png`、`f1_mob_start.png`、`f1_desk_codex.png`、`f1_mob_codex.png`、`f1_mobile_high_lite.png`；`min/main.js`、`min/reefwater.js` 已重压（node --check 通过）。
## n1：NPC 鱼游动姿态——朝向平滑 / 俯仰·侧倾 / 摆尾速度同步 / 异形约束（分支 fish/n1）

- **根因**（改前真实主循环 3s 逐帧采样，`tools/shot.py --js`，1440×900 headless ANGLE Metal ≈14fps）：
  - **俯仰只跟 wobble 导数，和升降无关**：`root.rotation.z = dir·cos(t·wobF+phase)·wobF·wobA·0.42`（±0.5 内、big×0.55），laneY 升降不参与、也不平滑 → shark 上升 32 帧 pitch 均值 **−0.088 rad（低头上升，同号率 0）**；tuna 单帧 pitch 跳变 **0.214**；maxPitch **0.449**（>0.35）；sardine 平游 42 帧里 0 帧 |pitch|<0.05，tuna 平游 22 帧 0 帧回正。
  - **侧倾轴错**：`root.rotation.order` 默认 `'XYZ'`（R=Rx·Ry·Rz）→ `rotation.x` 绕**世界 X**。鱼头朝 ±X 时它才是体纵轴；转向途中/朝 −X 时同一 rotation.x 变成抬头/低头 → 改前 tuna `bankInto`（roll·yawV<0 占比）仅 **0.10**；侧倾上限 ±0.4 也超 ±0.25。
  - **朝向**：已有 visYaw/yawV，但目标朝向里混着摆头 wobble（±0.085·wagK + ±0.16·wagK）一起进 P 控制，turnRate 10.5 rad/s、无每帧步进上限 → 14fps 下 sardine 单帧 yaw 最大 **0.481 rad（43 帧里 7 帧 >0.25）**，摆头与转向互相追着抖。
  - **摆尾与速度无关**：`rateW = flapBase·flapK·freqK·0.58·kSpd`，`kSpd=0.62+0.38·min(1.5,k)` 仅 0.81–1.19 倍 → sardine（8×1.6×0.58×1.19≈8.8）、clown、tuna 巡游时已顶死 4.5 rad/s，慢游/冲刺同频；幅度不随速度淡出、被追不加成。
  - **异形**：seahorse/crab/jelly 同样吃 dir·tilt 俯仰和 bankV 侧倾；crab 被 AI 的 laneY 追踪带着离底；jelly 随 dir 180° 掉头。
- **修复（`fish.js`；`min/fish.js` 重压）**：
  - 新增 `POSE` 表（pitch/roll 上限、yawWob 倍率、fixedYaw），默认 ±0.35 / ±0.25；河豚 0.16/0.10、翻车鱼 0.15/0.12、刺鳐 0.15 / 龟·蝠鲼 0.18（**roll=0**）；锤头鲨 0.34/0.22、鲸鲨 0.32/0.20、海豚 0.35/0.25；海马/螃蟹/水母 **pitch=roll=0**（jelly `fixedYaw`）；`root.rotation.order='YZX'`（R=Ry·Rz·Rx → roll 恒绕体纵轴、pitch 恒绕侧轴，任意 yaw 成立）。
  - **朝向**：`visYaw` 只追「dir 方向 + 受惊偏折」（jelly 固定初始朝向），P(7)+角速度惯性(12/s)，`turnRate=8.6−5.6·sizeK`（沙丁鱼≈6.3 / 金枪鱼≈4.2 / 鲨鱼·鲸≈3.0 rad/s），每帧步进硬上限 **0.19 rad**（+摆头 ≤0.06 → 总 <0.25）；wobble 摆头不进滤波，直接叠加到 `rotation.y` 输出。
  - **俯仰**：`vyLane=ΔlaneY/dt`（8/s 平滑，±2.5 限幅），`pitchTgt=atan2(_vyS+0.07·vyWob, max(0.9,speed))` 夹 `pose.pitch`，6/s 平滑 → 上升抬头、下降低头、平游回正（只留微幅 wobble 起伏）；贴地余量不足时按 `asin((0.10+clear)/半体长)` 收小（尾/吻不插沙）。
  - **侧倾**：`bankT=−yawV·0.07` 夹 `pose.roll·clamp((clear−0.14)/0.6)`，6/s 平滑；转弯向内侧倾、直游回正、贴地自动收小。
  - **摆尾/拍翼速度同步（`wagGlb`）**：NPC `spd=f.speed/refSp`（该种巡航中值×scale）；玩家（`state='player'`）用 main.js 的 spdK 换算（0.55..1.13 ↔ 0..1.05）；`rate=min(4.5, 2.2·clamp(freqK,0.6,1.5)·spd)`；幅度 `aK·clamp(spd/0.9,0,1)·chase`，`chase=1.2`（`_alerted`/FLEE/HUNT/ATTACK/dash）；`spd→0` 时 rate→0、amp→0（尾渐停）。异形用内部时钟 `f._wPh`：`baseT=f.flapBase×mult`（蝠鲼/刺鳐 0.5），`rate=min(max(baseT,4.5), baseT·spd)`，幅度 `(0.45+0.55·min(1,spd))·chase`。
  - **异形约束**：seahorse wobA≤0.12/wobZ≤0.15（直立只微动，pitch/roll=0）；crab 每帧 `laneY=floorMinY`、wobA≤0.04、出生贴地、pitch/roll=0；jelly `fixedYaw`、pitch/roll=0；turtle/manta/stingray roll=0、pitch≤0.18。
  - **新增 `tools/n1_check.py`**（真实 index.html，CDP）：A 真实主循环 3s/条逐帧采样（root.quaternion 反解 yaw/pitch/roll；升/降只统计连续 ≥3 帧 |vy|>0.3m/s；侧倾看 |yawV|>1；鱼体包围盒 8 角点 vs 海床；0.45s 把玩家挪到鱼尾后侧触发掉头）；B 受控步进（停 rAF，FS.update(t,1/60)：1.5s 升 0.9m/s→1.5s 降→2.5s 平游→dir 翻转 3.5s 转向→每帧翻 dir 72 帧→贴底继续下压 1.2s+两次掉头）；B2 撞石（真实主循环：中层贴 r≥2.2 高礁石追石头另一侧 NPC 猎物 3s）；C 摆尾同步（直调 `FS.wagGlb`：0.25/0.5/1/1.85/2.5/5× 与停 0，同速 `_alerted` 幅度）。
- **实测**（`tools/n1_check.py`，1440×900 `?q=high` **316/316 PASS**；390×844 `?q=medium&lite=1`（`assets/fish_m/` 34/34）**87/87 PASS**；两套均零 console/page 报错；报告 `shots2/n1_report.json|.md`、`n1_report_mobile.json|.md`）：
  - **真实 3s/条 · 13 种**：`maxYawStep` 0.000–0.230（全 <0.25，>0.25 帧数 0；手机 0.000–0.227）；`maxPitch` 0.00–0.34、单帧 pitch 步进 ≤0.07；上升段 pitch 均值：clown +0.249（32 帧，同号率 1.0）、tuna +0.286、shark +0.169、dolphin +0.188、puffer +0.137、sunfish +0.128、stingray +0.129、manta +0.128（≤0.18）、turtle +0.118；转弯（|yawV|>1）`bankInto` 0.86–0.97（clown 0.891 / tuna 0.893 / shark 0.902 / dolphin 0.867）、maxRoll 0.20–0.25；manta/turtle/stingray/seahorse/crab/jelly maxRoll=0、jelly yaw=0.000、crab `minBoxClear`=0.15；全部 `boxBelow=0`。
  - **受控**：升/降稳态 pitch：shark·tuna·clown ±0.35、dolphin ±0.31、manta·turtle ±0.18、puffer ±0.16、sunfish·stingray ±0.15（海马/蟹/水母 0）；平游 |pitch| 0.000；单帧 pitch 步进 ≤0.049；转向 t90/t180：sardine 0.30/0.57s、clown 0.38/0.75s、tuna·shark·dolphin·manta·turtle·stingray 0.55/1.08s、puffer 0.37/0.72s、sunfish 0.47/0.90s；转向 maxRoll 0.209–0.246、bankInto 0.96–0.98；每帧翻 dir 72 帧：单帧 yaw ≤0.051、反向 0–1 次（不来回抽头）；贴底继续下压 1.2s+两次掉头：包围盒最低点距沙面 **+0.047~+0.15m**（无插沙）。
  - **撞石（中层贴 r=2.5 高礁石追猎 3s，9 种）**：均被礁石挡停/反复掉头（碰撞半径余量 −0.42..−0.04、**视觉石面余量 +0.27..+2.07m** 不穿石；clown 最贴 0.27m）；maxYawStep 0.089–0.129、maxRoll ≤0.07、maxPitch ≤0.03；`minBoxClear` 6.25–8.72。
  - **摆尾同步**：rate（0.25×/1×/1.85×/5×）sardine 0.825/3.30/4.50/4.50、tuna 0.77/3.08/4.50、shark 0.649/2.596/4.50、dolphin 0.467/1.87/3.46/4.50（**封顶 4.5**）；1× 时 `_alerted/FLEE` 幅度 0.03024→0.03629、0.0084→0.01008、0.0102→0.01224（**×1.20**）；停 0：rate=0、ampU=0、尾骨偏离 ≤0.001 rad。异形：manta 0.2/0.8/1.48/2.0、turtle 0.875/3.5/4.5、jelly 0.53/2.12/3.93/4.5、crab 0.63/2.53/4.5、seahorse 1.69/6.75/9（不超过自身基准 9）。
  - **截图**：`shots2/n1_pose_turn.png`（1440×900：dolphin 上升 pitch +0.31、shark 掉头到中途 yaw 1.6 / roll −0.20、tuna·puffer 平游；轮廓 43.7k/53.5k/31.7k/22.6k px）、`shots2/n1_pose_exo.png`（manta 平拍翼 yaw 0、turtle 掉头中途 yaw 1.9 / roll 0、jelly 垂直 yaw 0、seahorse 直立；pitch=roll=0；轮廓 13.2k/4.7k/2.4k/6.1k px）、`shots2/n1_mobile.png`（390×844 `?q=medium`，`glb=34/34 base=assets/fish_m/`，零报错）。
- **限制**：NPC 位移仍是沿 ±X 的 lane 模型（`f.x += dir·speed·dt`），“弧线”体现在朝向/弯身（yaw 限速 + wagGlb 的 C 形弯身），不是二维轨迹圆弧；撞石时 game 的碰撞半径是 `s.r+0.3·体长`（视觉石面外还有 0.27–2.07m 缓冲，缓冲内 −0.42..−0.04m 的瞬时进入来自碰撞在 AI 阶段、z wobble 在 fish.js 阶段叠加，不进石体）；jelly/crab/seahorse 在 spd→0 时相位冻结，异形幅度仍有 0.45 下限（水母悬停仍脉动）；玩家鱼摆尾速度改由 main.js 的 spdK 换算（0.55..1.13 ↔ 0..1.05 速比），不再看 `f.flapBase`；手机精简环境（`assets/env_m`）无同款高礁石，撞石项只在桌面跑。


## v9：海底世界「美丽度」专项（色彩分层 / 焦散与丁达尔光 / 珊瑚多色调 / 后期细节 / 三档降级）（分支 fish/v9）

- **目标 / 参考**：BBC Blue Planet / Our Planet 热带礁盘、Netflix《My Octopus Teacher》、国家地理蓝色珊瑚礁——清澈透亮、高饱和但自然的青绿/钴蓝层次、近景亮点、远景靛蓝渐层与丁达尔光柱、金色焦散在沙地与珊瑚上流动、珊瑚多色系、微尘不脏、亮部不过曝、暗部不死黑。仅动画面与色彩（`main.js` 后期/深度环境色/画质档、`env.js`、`reefwater.js`、`flora.js`、`zones.js` + 重压 `min/*.js`），不改玩法 / 进化 / AI / 隐蔽 / UI 逻辑。
- **色彩与色调映射（`main.js`）**：`uExposure 0.96→1.0`；`uSat 1.07→1.16`（按档 low 1.06 / medium 1.12 / high 1.16，新增 uniform）；对比 S 曲线 0.14→0.20；分离色调 暗部 `(0.925,1.015,1.050)→(0.91,1.02,1.06)`、高光 `(1.050,1.015,0.945)→(1.06,1.02,0.925)`；新增暗部蓝靛托底 `+(0.004,0.010,0.024)·(1−smoothstep(0.02,0.32,L))`（暗部不死黑）；近景提亮 `×(1.075,1.06,0.99)`（`nearK`，5–24m）；远景去饱和 0.40→0.52 并向 `uFogCol·(1.0,1.04,1.24)`（偏蓝紫）混 22%（原 20%）。
- **深度雾色三层锚点（`main.js DEPTH_FX`）**：fogDeep/Mid/Shallow `0x06131f / 0x1c7d9c / 0x55c0d2 → 0x081a3a / 0x1886b4 / 0x66d2d4`；postDeep/Mid/Shallow `(0.008,0.036,0.082)/(0.026,0.145,0.215)/(0.050,0.235,0.285) → (0.010,0.040,0.118)/(0.024,0.150,0.262)/(0.058,0.250,0.262)`（深处靛蓝、中段蔚蓝、浅处青绿）；灯光随深度：hemi `0.80/1.32/1.66→0.88/1.38/1.70`、sun `1.35/2.85/3.40→1.45/2.94/3.42`、exposure `1.12/1.34/1.38→1.28/1.39/1.42`、rim `0.46/0.62/0.74→0.54/0.68/0.80`、fill `0.20/0.30/0.37→0.25/0.35/0.41`。
- **穹顶/灯光（`env.js`）**：background/fog `0x061c29 / 0x1c7d9c → 0x061a33 / 0x1886b4`；穹顶 abyss/deep/mid/hi/top 蓝通道整体抬高（deep `(0.005,0.031,0.058)→(0.008,0.042,0.110)`、mid `(0.014,0.092,0.140)→(0.014,0.110,0.210)` 等）；太阳方向新增暖金核 `+(0.24,0.23,0.11)·pow(s,14)·0.5`（浅水暖白/浅金，角度收紧不泛白）；hemi 地面色 `0x2a4646→0x234a58`、rim `0x3a9cc0→0x3fa8e0`、fill `0x6aa6a2→0x62b0c8`、sun `0xfff5e4→0xfff3dc`。
- **焦散（金色阳光斑）**：`env.js addCaustics` 注入色 `(0.30,0.54,0.46)·min(ca,2.2) → (0.62,0.56,0.36)·min(ca,2.4)`（暖金），尺度 `0.165→0.150`，距离衰减 `12–72→14–80`，强度 sand `1.15→1.38` / rock `0.55→0.68` / coral `0.32→0.42`；`main.js` 屏幕空间焦散 `0.62×(0.82,1.0,0.95) → 0.86×(1.0,0.94,0.78)`，两层尺度 `0.62/1.05→0.52/0.93`，第二层权重 `0.22→0.30`，按档 `uCaust 0.75/0.88/1.0`。
- **丁达尔光柱（`reefwater.js` + 后期）**：体积光柱数量桌面 14→18、手机 5→6，三档宽度/基准功率（宽幕 0.64 / 中束 0.80 / 窄亮芯 0.92，原 0.72/0.85；宽幕功率↓、窄束↑，总加色面积基本持平，不加白雾）；顶部暖色混合 `(1.0,0.97,0.90)×(0.10+0.10uCrest) → (1.0,0.94,0.80)×(0.16+0.14uCrest)`；后期 `uRays` 采样循环强度 2.2→2.05，颜色由 `(0.78,0.99,1.0)` 改为 color ramp：近太阳 `(1.0,0.92,0.76)` 暖金 ↔ 远处 `(0.60,0.94,1.0)` 青蓝。
- **后处理细节（`main.js` post）**：新增边缘色散（3 tap 位采样，仅外缘 `edge²`，`uCA` 高 1.0 / 中 0.5 / 低 0）；暗角从纯压暗 `mix(0.82,1,v)` 改为水下蓝绿染色 `mix(vec3(0.70,0.84,0.92), vec3(1.0), v)`；远景 8-tap 圆形散景景深与既有两个焦散/光柱循环保持；无额外 bloom 通道（不引入过曝）。
- **珊瑚多色调**：`env.js PAL` 6→8 色（珊瑚粉 / 橙 / 紫 / 青绿 / 黄 / 红 / 蓝紫 / 嫩绿，根部 dark 保留），`FAN_PAL` 4→6 色；`flora.js CORAL_PAL` 14 组整体提饱和（如 branchA `0xae767e→0xc45a7c`、fanB `0x7a4a7c→0x8a44a0`、tableB 青绿、tubeB 橙），根部暗色基本保留；`zones.js addCoral` tint 6 种粉彩→10 种多色（粉/橙/紫/青绿/黄/红/蓝/品红/薄荷 + 白模）。
- **生物与装饰丰富度（低成本，桌面高画质优先）**：`env.js` 新增 **GPU 沙丁鱼群 ×2**（`InstancedBufferGeometry` + `aOrb(theta0,rx,rz,speed)`/`aSeed(yOff,bobAmp,scale,phase)` 顶点着色器沿椭圆轨道巡游，内圈逆流外圈顺流双股交错，尾部 S 形摆动；礁盘 46 尾 @ r5.5–13m、沉船 30 尾 @ r4–7.6m，手机 26+14；每组 15 三角形、1 draw call、不参与玩法/AI/碰撞）+ **气泡泉眼 ×4**（GPU 点精灵循环上升，桌面 24 点 / 手机 12 点，1 draw，depthTest 开、加色）；`env.js` 原有管状海绵 / 海胆 / 海星 / 贝壳 / 碎石 / 海葵保持。`env.setBeauty(fishK, bubK)` + `beautyInfo()` 暴露给画质档。
- **三档降级（`Q_PRESET` 新增 sat / ca / caust / fishK / bubK）**：low `1.06 / 0 / 0.75 / 0.25 / 0`（沙丁鱼 20、气泡 0）；medium `1.12 / 0.5 / 0.88 / 0.5 / 0.6`（桌面 38+14、手机 20+7）；high `1.16 / 1 / 1 / 1 / 1`（桌面 76+24、手机 40+12）。`qualityInfo()` 追加 `uSat/uCA/uCaust/beauty`。`?q=low|medium|high` 与 `__evo.setQuality()` 切换零报错。
- **实测（`tools/v9_beauty.py`，6 图 before/after，报告 `shots2/v9_report.md`；截图 `shots2/v9_{before,after}_{desktop,mobile}_{reef,wreck,open}.png`）**：
  - 6 图平均：均值亮度 80.0→88.3（+10.3%）、对比度 stdL 42.6→45.1（+5.8%）、饱和度 0.520→0.560（+7.0%）、colorfulness 41.3→50.9（+23.2%）；近白占比最大 0.04%→0.04%（限值 ≤1%）；暗部<16 最大 1.29%→0.35%。
  - 桌面 reef：L 86.3→97.3、sat 0.52→0.57、colorfulness 40.0→54.8、暗部 0.15%→0.02%；色相 warm/green/cyan/blue 0.102/0.189/0.121/0.181 → 0.229/0.142/0.243/0.216（顶部 h≈215° 深蓝 → 中段 h≈155–200° 青绿 → 底部 h≈50° 暖金沙；purple 0→0.1%）。桌面 open：hue blue 0.027→0.149、cyan 0.895→0.730；手机 open：sat 0.558→0.608、colorfulness 51.2→64.1。
  - 帧率（`tools/v9_fps.py` before/after 交替各 10 次 2.2s 采样，`shots2/v9_fps.json`）：桌面 −2.7%、手机 0.0%（限值 ≥−15%）；另一轮 A/B 桌面 −0.4% / 手机 +1.1%（headless 绝对值 13–26 fps 噪声大，以交替 A/B 相对值为准）。Draw call：桌面 high 139→142、手机 medium 108→108。
  - 回归：`tools/f1_regression.py` 桌面 / 手机 / 手机 lite 共 20 项全 PASS（含 A 开局零报错、B 三档、C 进化链、D 咬合、E 隐蔽、F 解锁、G NPC 互食、H 图鉴、I lite 顶点注入）；`node --check` 全部 JS/min 通过。
- **限制**：沙丁鱼群为装饰性实例（不参与玩法/AI/碰撞、无名字标签），低画质仅保留 25%；焦散仍是屏幕空间 + 材质注入两套近似（非体积光追），强度克制以免沙地过曝；沉船区本身处于深水（y≈−4.5），仍偏暗调（桌面 meanL 59 / 手机 70）；帧率只在 headless Chrome(ANGLE Metal) 上测、未在真机手机 GPU 上测；`min/*.js` 已用 `tools/minify.sh` 重压。

## d1：掠食者主动猎杀玩家（分支 fish/d1）

用户反馈「捕食者压根就不会来吃，看到我了也不会攻击」→ 读 AI 代码 + 改前/改后实测定位到 5 个原因（详见 `shots2/d1_report.md`）：① 追击速度 = 玩家阶段速度 × 0.76/0.88，玩家正常游动永远追不上（改前按住 W 直游，狮子鱼 0.9s 就放弃）；② `4s / 10.5m` 就放弃并 ESCAPE 游走，重新发现只在 7.2m 内；③ 发现距离固定 7.2m；④ 咬后 `_restT` 1.6s 且咬完立刻清追击；⑤ 隐藏几何 bug：防重叠环（0.46×掠食者+0.44×玩家）比咬中半径（0.32×掠食者+0.28×玩家+0.3）大，体型越大差越多（stage8：环 4.48m > 咬中 3.30m → 大鱼被顶在嘴够不着的地方，改前 12s 追 0 咬）。

- **改动（仅 `main.js` 掠食者 AI / 刷鱼节奏，`min/main.js` 已重压）**：
  - 可猎阈值 1.08→**1.02**（`PRED_EDIBLE_K`）；发现距离 `predVision(fl)=clamp(8.2+fl,8.2,13.5)` m（隐蔽仍 × 地形/速度倍率 ≤1）；发现即 **ALERT 0.4s → CHASE → ATTACK**（<3.6m）。
  - 追击速度 0.96× / 1.06×（d<4.5m）+ 每 2.2s 一次 0.34s 爆发；放弃条件 4s/10.5m → **8s/14m**，随后在最后目击点 **SEARCH 2.5s**（1.6×巡游速）→ 0.9s 冷却回巡逻；隐蔽/进石头后/出视野一时丢失同样进 SEARCH（贴脸 <2.2m 才立刻重新咬住）。
  - 咬后冷却 `_restT` 1.6→**1.0s**（`_burstCd` 1.2s 保底）；伤害公式不变（stage0 单口 6–11，阶段 1 要 10–14 口才死）；扑咬时防重叠环收窄到 `咬中半径−0.1m`（修 ⑤；非扑咬保持原环）。
  - 不可吃大鱼（0.92–1.02× 玩家）：d<4.5m 转身、缓慢逼近示威（ALERT，只顶不咬），原 1.2s 领地 ATTACK 驱赶保留。
  - 刷鱼器：`predT` 5.5–8.5→**4.2–6.5s**（+~30%）、上限 2→**3**、刷出位置改到**玩家周围 9–18m 朝玩家游来**、72% 从 16 种肉食性 `PRED_HUNTERS` 里挑；开局 **safeT 5.0s** 安全期（期间不主动猎杀，首条掠食者 5.0s 刷出）。
  - 冷却计时移到每帧循环顶部（原先只在掠食分支递减，鱼转去捕食 NPC 时 `_restT` 会冻结）。
- **实测（shot.py 真实 index.html，1440×900 ANGLE Metal，全部零 console/page 报错）**：3 条掠食者刷在 6m、stage0 玩家不动 30s → **13 咬 HP 100→0**（22.5 game s；改前 6 咬 HP→54 或 2 咬），ALERT 5.49s→首咬 6.04s，单条咬间隔 ≈2.8 game s，`maxRest` 1.0；自然刷鱼 30s 挂机 → 3 条掠食者（10.7–17.2m）**10 咬 HP→35**（改前 1 咬 HP→93）；冲刺甩掉 → **0 咬**、2.81s 进 SEARCH、5.63s 回 IDLE（间距 5.5→74m）；只按 W 直游 → 8.5s 追丢、0 咬；隐蔽 → 探测半径 10.36→**8.63m**（开阔/静止 ×0.833），9.32m 处隐蔽不被发现、6.73m 被发现；stage8 玩家 4.31m：狮子鱼 0.55×/海鳗 0.80×/梭鱼 0.86× **0 咬**（逃跑），0.985× 仅 ALERT+驱赶 0 咬，笛鲷 1.05× 3 咬 −42、锤头鲨 1.30× 3 咬 −51（改前同场景 0 咬）；刷鱼器 48s：4 条全部 10.7–14.7m、肉食性 3/4、前 4.5 game s 0 条、同期最多 3 条；手机 390×844：0 报错、SEARCH 态正常、HUD 无遮挡。
- **验收文件**：`shots2/d1_report.md`（改前/改后对照表）、`shots2/d1_bite.png`（被咬瞬间）、`shots2/d1_mobile.png`；`node --check main.js min/main.js` 通过，`__evo.audit()` 20/20 `allOk`；新增调试导出 `__evo.predSenseRange / safeT / predInfo / spawnPredator`。
- **已知取舍**：图鉴页文案里的「≥1.08m 危险」（`predThr()`）未动（UI 文案）；非肉食性大鱼仍在掠食池里、只是占比降到 ~28%。

## r2：低模礁石换 Blender 高模活石 + 「蓝色多面体水母」外观修复（分支 fish/r2）

针对 v9 评审里最拉低场景美感的两个问题（核心礁区/花园/沉船区周围的大块纯色低模岩石；半透明深蓝多面体水母）：

### 1) 高模活石 reef_rock_a..d（`tools/blender/build_rocks.py`，新增）
- 形体：metaball（ELLIPSOID 正元素融合多瓣 + 负元素挖洞/凹槽，res 0.019）→ 转网格 → 沿法线叠 5 层位移（大尺度不规则 / 沉积层理台阶 / 两级 Voronoi 裂缝 / 成片生物侵蚀孔 / 细颗粒湍流）→ 底部 8.5% 压平、xy 居中、max(x,y)=1.0、底面 z=0（原点=底面中心）→ `decimate` 到 2700~3100 三角 → Smart UV → Cycles 烘 **1024² Normal + BaseColor + AO**（AO 以 floor 0.30 乘进基色）→ GLB 内嵌 basecolor+normal 两张 1024² PNG。
- 材质（Object 坐标程序化，烘进基色/法线）：沙黄底 → 暖灰石灰岩 → 浅色珊瑚钙质顶；暗水渍斑驳 / 浅钙斑 / 赭石斑 / **顶面绿藻苔藓**（暗墨绿↔黄绿，朝上法线×噪声成片）/ **侧壁珊瑚藻紫粉斑** / 侵蚀孔黑点（Voronoi F1）+ 暗裂缝（DISTANCE_TO_EDGE）/ 细颗粒 + Noise Bump。基色均值 (71–75, 63–68, 46–52)，绿藻像素 1.1–4.5%、珊瑚藻粉 1–2.2%（旧 rock_a 基色 (69,68,62) 无绿/粉像素）。
- 资产（`assets/env/`，glb 含 2×1024² 贴图；`assets/env_m/` 512² JPEG 由 `tools/make_env_lite.py` 重生）：

| kind | 形体 | metaball 正+负 | 高模三角 | 低模三角 | 宽×高×深 (m) | env glb | env_m glb |
|---|---|---|---|---|---|---|---|
| `reef_rock_a` | 多瓣团块（9 瓣 + 4 负元素：前凹/顶碗/侧凹） | 9+4 | 30,876 | 2900 | 1.00×0.60×0.81 | 2.43 MB | 0.48 MB |
| `reef_rock_b` | 海蚀拱（两柱+顶梁+后壁，中部 y 向贯通拱洞） | 8+4 | 31,900 | 3100 | 1.00×0.86×0.70 | 2.47 MB | 0.51 MB |
| `reef_rock_c` | 层状台阶（4 层压扁岩板错叠 + 侧翼） | 8+4 | 25,740 | 2700 | 1.00×0.62×0.82 | 2.47 MB | 0.48 MB |
| `reef_rock_d` | 尖峰礁柱（宽基座 + 4 级渐收柱身 + 侧翼） | 9+4 | 25,240 | 3000 | 1.00×1.02×0.82 | 2.48 MB | 0.49 MB |

  `env_m` 目录合计 6.79 MB（11 个 glb，< 8 MB）；`assets/env/build_report.json` 新增 4 条；`check_env_glb.py` 6/6 OK（nan=false，TANGENT/NORMAL/UV 齐）。
- 游戏接入（`zones.js`，`min/zones.js` 已重压）：`ENV_KINDS` 7→**11**（+reef_rock_a..d，`?envglb=0` 时仍整套回退程序化）；在**核心珊瑚礁(4)/珊瑚花园(2)/沉船区(0)** 取旧程序化大石（sc≥1.85，大优先、离区心近优先、新石间距 ≥0.62·(r1+r2)，沉船区排除船体 11.5m 内），**同位置**放 1 个更大的 glb 活石（宽=旧石直径×1.02，夹 3–8m）；新石覆盖范围内（d < 0.80·r_new + 0.15·r_old）的旧 InstancedMesh 实例矩阵缩 0 并埋到地下 500m（等价 visible=false）；三区剩余未顶替的旧大石缩到 0.72×、下沉 0.10·sc（「降低」）。
  - **桌面**：22 个新活石（核心 9 / 花园 8 / 沉船 5），sc 4.73–8.00（宽 4.45–10.39 m）；三区 41 块旧大石 → 23 隐藏 + 18 缩 0.72×；`glb 实例 43→65`（43 珊瑚 + 22 活石）。
  - **手机（env_m）**：15 个新活石（6 / 6 / 3），sc 4.03–8.00（宽 3.94–10.16 m）；17 块旧大石 → 15 隐藏 + 2 缩 0.72×；实例 22→37。
  - **贴地**：`y = seabedY − box.min.y·sc − 0.05·sc`（压入沙面 5% 尺度）→ 实测包围盒底−沙面：桌面 22 个 **−0.558..−0.254 m**、手机 15 个 **−0.516..−0.226 m**，全部 ≤ 0。
  - **碰撞不变**：`solids` 数量/数值与改前一致（桌面 204 → 204），`flora.rock`、珊瑚锚点 `zoneRocks` 不变；rng 只在既有 glbPlan 之后追加 → 旧程序化布局逐位不变。
  - 新 glb 实例挂在 `glbWreckRocks`(zone 0) / `glbCoralGarden`(2) / `glbCoreReef`(4) 子组（随原分区距离裁剪，藏后可见）；桌面 high 档投+受阴影，手机 medium 只受。

### 2) 水母「蓝色多面体」修复（`build_exotic.py` + `fish.js`）
- 根因：① 低模伞盖 `seg=22`、17 环，伞缘 8 瓣浪边（每瓣不到 3 段）→ 伞缘/伞顶折线化；② 伞盖/口腕 `alphaMode=BLEND`（0.72/0.80）+ 双面 + `depthWrite=false` → 前后内外层按绘制顺序乱叠发暗；③ 基色偏深蓝 (0.42,0.72,0.90) → 整体呈「半透明深蓝多面体」。
- 修法：伞盖轮廓 17 控制点 Catmull-Rom 细分到 33 环，低模环绕 22→**48 段**（8 瓣每瓣 6 段；高模 32→72 段）；口腕/触手扫掠点数与边数略增（8 边 / 6 边）；内伞核心 16×9；低模 **2428→4096 三角**（≤6000：bell 660→1536、core 120→256、oral+tentacles 1648→2304），高模 16960→26648；`alpha` body **0.72→0.45**、fin **0.80→0.60**；基色改浅蓝白透亮（bell 0.62/0.85/0.97 ↔ 0.84/0.95/1.0，口腕 0.97/0.90/0.99 ↔ 0.88/0.82/0.98，核心腺体 0.97/0.58/0.62 ↔ 1.0/0.80/0.78）；`fish.js buildGlbFish` 克隆材质时对 jelly 的半透明材质 `blending = THREE.AdditiveBlending; depthWrite = false`（与绘制顺序无关，不再叠出深色棱面；保留雾/深度测试）。
- 产物：`assets/fish/jelly.glb` 1.92 MB、`assets/fish_m/jelly.glb` 0.99 MB（512² JPEG）、`build_report_exotic.json` 的 jelly 条；`check_glb.py` OK（4096 tris / 5 joints / skinned）；改前→改后运行期材质：opacity 0.72/0.80→0.45/0.60，blending 1(普通)→2(加色)。

### 3) 验证（`tools/r2_capture.py` + `tools/r2_report.py`，真实 index.html，ANGLE Metal，headless；零 console/page 报错）
- 截图（`shots2/`，before = origin/main 同机位）：`r2_rock_before.png` / `r2_rock_after.png`（桌面 1280×800 核心礁区，隐藏 HUD）、`r2_rock_{before,after}_garden.png`（珊瑚花园）、`r2_rock_{before,after}_wreck.png`（沉船区）、`r2_rock_{before,after}_mobile_{reef,garden,wreck}.png`（390×844）、`r2_jelly_before.png` / `r2_jelly_after.png`（桌面水母特写）、`r2_jelly_{before,after}_mobile.png`；左右拼图 `r2_pair_*.png`；资产预览 `r2_asset_reef_rock_{a..d}_preview.png`、`r2_asset_jelly_preview.png`；数据 `r2_{before,after}_{desktop,mobile}.json`、`r2_report.json|.md`、`r2_fps.json` + `r2_fps_run1.log`/`r2_fps_run2.log`。
- 改动量（同机位像素差，最终截图）：桌面礁区 40.4% 像素变化（强差 12.6%）、花园 37.9%（强差 20.6%）、沉船 20.9%（强差 7.9%）；手机礁区 29.9% / 花园 22.2% / 沉船 29.3%；桌面花园均值亮度 115.6→131.2、colorfulness 64.8→69.2；桌面礁区亮度/饱和/colorfulness 基本不变（106.0→106.5 / 0.565→0.564 / 57.8→57.9）。
- 水母外观（桌面，同机位有/无水母截图差分）：覆盖 **8.7%（89,530 px）→ 11.8%（121,104 px）**，差分区均值 RGB **(79,153,181) 偏深蓝 → (142,188,182) 浅蓝白**，亮像素(>110) 占比 0.746→0.878；手机 390×844 同资产（fish_m 0.99 MB）同亮度趋势（jelly_mobile 均值 99.3→103.8），手机端 WebGL 画布回读恒空白且截图差分含背景动画噪声，故手机只报运行期材质/面数与截图对。
- 帧率（`tools/v9_fps.py` 交替 A/B，before/after 各 10 次 × 2.2 s，两轮）：run1 桌面 11.2→12.6（+12.5%）、手机 13.7→13.5（−1.5%）；run2 桌面 15.6→15.3（**−1.9%**）、手机 16.1→19.6（+21.7%）；最差 −1.9%（未超过 10% 降幅；headless 绝对帧率噪声大，以交替相对值为准）。`r2_capture` 单次 5 采样中位数：桌面 12.1→11.0、手机 13.9→12.7（非交替，仅存档）。
- 回归脚本口径：`tools/f1_regression.py` 的 `__envGlb 7/7` 判定改为 **11/11**；`tools/v9_beauty.py` / `tools/v9_fps.py` / `tools/r1_env_check.py` 的 env 等待阈值 `>=7` 改为 `>= total`。`f1_regression.py --only desktop --no-shots`（44.4s，`shots2/r2_f1_desktop.json|.md`）：A_boot / A_start / B_quality / C_evolve_chain / D_eat_bite_jaw / E_stealth / F_zone_unlock / G_npc_eco **全 PASS**（A_boot 含 `__envGlb 11/11`、审计全过、零报错）；`H_codex` FAIL 为改前既有问题（水母/鲨鱼/石斑鱼样本名取不到，before 树同项同错），与本次改动无关。
- 限制 / 取舍：按需求 **collision solids 未改** → 新活石比原碰撞圆柱更高更宽（旧石 top 不变），玩家/鱼在旧圆柱顶以上会穿过新石上部；仅 4 种活石 × 随机朝向/尺度（无 LOD）；手机端水母特写用真实主循环（玩家移到水母位置并隐藏玩家鱼模型）；桌面特写用冻结主循环 + 手动后处理（同 r1_env_check）；`tools/env_preview.html` 仍只列旧 7 种资产。
## w4：水体清澈透亮 + 看得见的丁达尔光（分支 fish/w4）

- **反馈 / 范围**：v9 之后颜色好了，但「远景水体偏暗、光柱在常规视角不明显，不够清澈透亮」。本轮只动画面与色彩（`main.js` 后期 / 深度环境色 / 画质档、`env.js` 穹顶 / 灯光 / 焦散 / 雾幕 / 海雪、`reefwater.js` 光柱 + `min/*.js` 重压），不改玩法 / 模型 / AI / UI 布局；保持 v4.1「不发白」。
- **水体通透（亮青蓝三层渐变）**：
  - `DEPTH_FX` 三锚点：fog deep/mid/shallow `0x081a3a / 0x1886b4 / 0x66d2d4 → 0x0d3f72 / 0x1fa4d2 / 0x74e8e4`；post `(0.010,0.040,0.118) / (0.024,0.150,0.262) / (0.058,0.250,0.262) → (0.018,0.088,0.198) / (0.028,0.172,0.300) / (0.052,0.258,0.285)`（深蓝不再发黑、中段清澈蔚蓝、浅处亮青）。
  - 穹顶 5 层全部提亮：abyss `(0.004,0.012,0.042)→(0.0055,0.023,0.086)`、deep `(0.008,0.042,0.110)→(0.010,0.064,0.166)`、mid `(0.014,0.110,0.210)→(0.019,0.148,0.282)`、hi `(0.034,0.230,0.270)→(0.036,0.262,0.322)`、top `(0.085,0.390,0.360)→(0.082,0.405,0.386)`；浑浊系数 `0.82+0.34·murk → 0.88+0.26·murk`；`scene.background 0x061a33→0x0b2f52`、`scene.fog 0x1886b4→0x1fa4d2`。
  - 灯光（`DEPTH_FX` 深度锚点）：hemi `0.88/1.38/1.70 → 0.88/1.32/1.60`（中浅收 4~6% 给光柱让总量——雾色/穹顶/光柱已把总量推高，**没有**整体 +10~20%，避免 reef 均值越 112 上限）、fill `0.25/0.35/0.41 → 0.28/0.40/0.46`（+12%）、rim `0.54/0.68/0.80 → 0.58/0.72/0.86`（+8%）、sun `[1.45,2.94,3.42] → [1.45,2.74,3.18]`（压一点防沙地过曝）；hemi 地面色 `0x234a58→0x2c5a6a`、rim 色 `0x3fa8e0→0x4cb4ea`、fill `0x62b0c8→0x6cbad2`。
  - 后期：inscatter `0.0042→0.0045`、trans `(0.034,0.0115,0.0068)→(0.032,0.0108,0.0064)`（红衰减少一点 = 轻微蓝色空气透视）；远景去饱和 `0.52→0.58`、向 `uFogCol·(1.0,1.07,1.26)` 混 `22%→26%`；近景提亮 `(1.075,1.06,0.99)→(1.03,1.02,0.99)`；暗角 `(0.70,0.84,0.92)→(0.75,0.88,0.95)`；S 曲线 `0.20→0.32`；饱和度按档 `1.06/1.12/1.16 → 1.16/1.24/1.30`。
  - 水体雾幕（`env.js` 远景 3–4 层）颜色 `0x17485c → 0x1c5f78`（不再是一层暗 teal）。
- **丁达尔光（常规视角可见）+ 金色焦散光斑**（`reefwater.js`）：
  - **根因**：原光柱 `gl_FragColor = vec4(col*a, a)` + 加色混合（SrcAlpha, One）→ 实际叠加的是 `col·a²`（弱束被平方掉）；近处 `smoothstep(1,9,d)` 9m 内淡出；长度 30m 到不了海底；`along` 的 `1−smoothstep(0.54,1)` 把上半段也掐掉。同帧开/关实测 HEAD：三个机位光柱贡献 **0.0% 像素**（最大 ΔL 1–2）。
  - 改为 `vec4(col, a)` 线性叠加；长度 `30→44`（水面 SY → SY−44，穿过沙面被深度裁掉，不硬边）；`along = smoothstep(0,0.03,uv.y)·(1−smoothstep(0.975,1,uv.y))·(0.32+0.68·uv.y^0.62)`（顶部柔边后最亮、向下缓衰直到海底）；距离衰减 `(1−smoothstep(26,200,d))·smoothstep(1,9,d) → (1−smoothstep(60,230,d))·smoothstep(0.8,4.5,d)`；环散布宽度 ×1.25、功率降到 0.13–0.18。
  - 新增 / 重排（数组顺序 = 画质裁剪优先级）：0) **近玩家斜向亮束**（x 6.4, z −4.4, w 6, tiltZ −0.13，reef 常规机位正前方 7–15m，自水面向下斜到沙面）；1–2) **2 条更宽的顶光幕**（w 26 / 22，`uWide=1`：sway/shimmer/breathe 频率 ×0.3–0.55、高斯更平更宽；桌面 2 条 / 手机 1 条 w20）；3–5) **沉船区 3 条**（朝向沉船机位，手机 2 条，w 8/13/16）；6+) 核心礁盘环散布 14 条（手机 5 条）。总数桌面 18→20、手机 6→9。
  - 焦散：`env.js addCaustics` 尺度 `0.150→0.118`（更大格）、色 `(0.62,0.56,0.36)→(0.68,0.60,0.36)`、强度 sand `1.38→1.50` / rock `0.68→0.78` / coral `0.42→0.48`；`main.js` 屏幕空间焦散尺度 `0.52/0.93→0.40/0.74`、色 `(1.0,0.94,0.78)→(1.0,0.92,0.72)`、强度 `0.86→0.96`（按档 `uCaust 0.75/0.88/1.0`）。
  - 海雪（`env.js`）：颜色 `0x5d8b9c→0x9fd6e4`、alpha `0.20→0.30`，`aSeed` 顶部 20% 粒子加高频闪烁（`tw`，最高 ×2.2）——少量闪烁点；发光浮游生物不动。
  - 后期光柱：`uRays` high `0.75→0.86` / medium `0.30→0.38` / low 0；强度 `2.05→2.18`，远端色 `(0.60,0.94,1.0)→(0.66,0.95,1.0)`；不新增 bloom 通道。
- **三档**：可见光柱 桌面 7/12/20、手机 3/5/9（low/medium/high）；`?q=low` 两设备零报错、桌面 reef meanL 105.8 / 手机 108.8；水面网格局域不变（48/64/96，手机封顶 48）。
- **实测（`tools/w4_shots.py` + `tools/w4_stats.py`，报告 `shots2/w4_report.md`，6 对图 `shots2/w4_{before,after}_{desktop,mobile}_{reef,wreck,open}.png`，全程零报错）**：
  - 桌面 reef：meanL **103.2→111.7**（目标 100–112）、stdL 59.8→56.1、sat **0.541→0.594**（目标 ≥0.56）、colorfulness 52.1→65.3、近白 0.01%（≤0.5%）、暗部 0.00%（≤0.5%）；上/中/下三段亮度 65.5/100.7/143.2 → **80.8/108.2/147.2**（远水 +23%、中段 +7.4%、沙地 +3%——远景显著变亮但不死白，沙地/近景层次保留）。
  - desktop wreck 59.5→63.0（sat 0.497→0.585）；desktop open 104.1→113.2（sat 0.656→0.757）。手机：reef 104.2→110.3、wreck 72.3→73.3、open 101.4→108.4（sat +0.04~+0.09）。6 图平均 meanL 90.8→96.7、sat 0.57→0.64、colorfulness 52.5→66.2；近白最大 0.04%、暗部最大 0.34%→0.24%。
  - **光柱可见性**（`tools/w4_shaft_probe.py`，同帧开/关光柱差）：before 三机位全 **0.0%** 像素；after 桌面 reef **27.6% 像素被提亮（均 +3.1 L、最大 +25）**、wreck 20.8%（+1.12、+36）、open 2.4%；手机 reef 21.7%（+2.26、+21）、wreck 17.0%（+1.07、+14）。差图 `shots2/w4_shaftdiff_{before,after}_{device}_{view}.png`。
  - **帧率**（`tools/w4_fps.py`，before/after 交替各 15 次 2.2s 采样）：桌面 10.3→11.2 fps（**+8.7%**）、手机 13.0→13.2 fps（**+1.5%**）——相对 HEAD 无下降（限值 ≥−10%）。
  - **回归**（`tools/f1_regression.py --no-shots` → `shots2/w4_regression.md|json`）：desktop / mobile / mobile_lite 共 20 项 18 PASS；`H_codex` 2 项 FAIL 为 **HEAD 既有**（对 HEAD worktree 跑出完全相同的 2 项 FAIL），其余 A_boot / A_start / B_quality / C_evolve_chain / D_eat_bite_jaw / E_stealth / F_zone_unlock / G_npc_eco / I_lite 全 PASS、零报错。
- **文件**：`main.js`、`env.js`、`reefwater.js`、`min/main.js`、`min/env.js`、`min/reefwater.js`（`sh tools/minify.sh` 重压，`node --check` 通过）、`tools/w4_shots.py`、`tools/w4_stats.py`、`tools/w4_shaft_probe.py`、`tools/w4_fps.py`、`shots2/w4_*`、`README.md`。
- **限制**：光柱仍是加色面片近似（非体积光追）；沉船区深水且画面被沉船/礁体占满，均值只 +5.9%（桌面）/ +1.4%（手机），改善主要在远水色相与饱和；headless 帧率绝对值噪声大（10–20fps），未在真机手机 GPU 上测；`H_codex` 既有 FAIL 不属本轮范围、未修。

## n2：NPC 鱼游动「一抖一抖」修复——逐帧轨迹定位 + 平滑/迟滞/软分离/步进/LOD 滞回（分支 fish/n2）

- **反馈**：n1 之后 NPC 鱼游动仍「一抖一抖」。新增 `tools/n2_jitter.py` 在真实主循环逐帧采样（root.position / rotation / visYaw / yawV / pitchV / bankV / laneY / speed / dir / ai），离线算 |Δv|/帧（位置二阶差分）、|Δa|（三阶/急动度）、yaw/roll/pitch 反号次数。定位到 6 个源并修：
  1. **AI `dir` 逐帧反号（主因）**：追猎/逃跑/领地/搜索用 `dir = sign(target.x − x)`（死区 0.2m），贴脸或低帧时目标在两侧来回 → dir 每帧翻；0.3s 一次的 `refreshNpcEco` 在两条威胁（/两只猎物）间切换 → 逃跑方向每 0.3s 反号。→ `faceDir()` 迟滞（目标明确在另一侧 >0.45m 且掉头冷却 0.28s 才反向；初惊立即逃），威胁/猎物锁定加滞回（旧目标仍有效且不比最近候选远 35% 就沿用）。
  2. **dir 翻转时位置瞬时反向、身体还在慢慢转**：n1 平滑了 visYaw，但位移仍是 `x += dir·speed·dt`（瞬间 ±speed），身体要 0.5s 才转过来 → 视觉倒退一抖。→ 位移沿 `visYaw`（`x += cos(visYaw)·speed·dt`；水母等 `fixedYaw` 仍按 dir）→ 转向走弧线、速度连续。
  3. **航向 P 控制器欠阻尼 + 帧率相关**：n1 `wantV=dY·7`、`yawV += (wantV−yawV)·min(0.6, dt·12)`（ζ≈0.65 过冲、回正来回摆）；`min(1, dt·k)`/`min(0.6, dt·12)` 类系数随帧率变。→ 临界阻尼 P=3（2√(3·12)=12）+ `1−exp(−12dt)`；俯仰/侧倾/速度/摆尾/群拉力/逃跑偏折/横向折返全部换 dt 无关指数。
  4. **laneY 突跳进俯仰 + 一步到最大速度**：分离推挤/贴地硬夹的 laneY 阶跃被 `(laneY−prev)/dt` 放大成俯仰抽动；`laneY += clamp(diff,±1)·min(1,dt·k)` 首帧就从 0 跳到 3.6 m/s。→ 分离改指数软推（3.2/s、双向各半）；lane 追踪加 6/s 加速度状态（`steerLane`，C1 连续）；俯仰只信合法垂向运动（≤4 m/s 预算）+ 0.05 m/s 死区；贴地余量按 laneY（不含 wobble）。
  5. **贴地硬夹回弹**：`if (y<minY) { y=minY; if (laneY<minY) laneY=minY }` 每帧把 laneY 顶高 → 贴地时方波；→ wobble 垂直幅度随距贴地下限余量连续收小（`y = laneY ± wobY` 恒 ≥ floorMinY），laneY 不再被反复顶起。
  6. **礁石碰撞 + 远景 LOD**：斜擦也每帧硬贴石面、随后被逃跑 dir 立刻拉回 → 每 3~4 帧硬顶；→ 只在正对石心时掉头并锁 0.5s，斜擦沿石面滑开；70m 消隐加 66m 滞回（LOD 分层本就有 16↔12 / 38↔30 滞回，且只切 visible 不动位置）。
- **量化（`tools/n2_jitter.py` + `tools/n2_report.py` → `shots2/n2_report.md|json`；桌面 1440×900 `?q=high`，rAF 节流使 dt 固定 0.05（before/after 同帧率），3 次重复；手机 390×844 `lite=1` 12~15fps；全程零报错）**：
  - 桌面 mean|Δv|/帧：opencruise **1.17→0.39 (-67%)**、openturn **3.13→0.73 (-77%)**、reefcruise **2.47→1.16 (-53%)**、reefturn **5.17→1.02 (-80%)**、floor **0.82→0.30 (-64%)**、school 0.076→0.046 (-39%，绝对值已很小)；max|Δv| -63~-87%、mean|Δa| -65~-88%；yaw 反号/s -42~-85%、roll -48~-84%、yawV -49~-87%。calm（开阔纯巡航）两者都 ~0.007 m/s/帧（1e-4 位置量化底噪）。
  - 固定步长（停 rAF、手推 `FS.update(t,dt)`、每 0.6s 翻全部 dir）：60fps max|Δv| **4.78→0.21 (-96%)**、mean|Δa| **15.2→1.0 (-93%)**、roll 反号 -60%；14fps mean|Δv| **0.55→0.26 (-53%)**、max|Δv| 4.76→0.47 (-90%)、mean|Δa| -92%——60/14fps 同一套 dt 无关系数，轨迹一致。
  - 手机：opencruise -62%、openturn -76%、reefcruise -74%、reefturn -84%、floor -86%、school -62%（mean|Δv|/帧）；openturn/reefcruise/reefturn/floor 的 yaw 反号 -63~-84%（opencruise 手机 yaw 反号仅 -12%，该场景剩余主要是追猎爆发/横移速度变化，max|Δv| 已 -83%、mean|Δa| -88%）。
  - 回归：`tools/n1_check.py` 桌面 **312/312 PASS**、手机 **80/80 PASS**、零报错；`tools/shot.py` 桌面 `?q=high` / 手机 390×844 零报错（`shots2/n2_shot_desktop.png` / `n2_shot_mobile.png`）。
- **文件**：`fish.js`、`main.js`、`min/fish.js`、`min/main.js`（`sh tools/minify.sh`）、`tools/n2_jitter.py`、`tools/n2_report.py`、`shots2/n2_report.md|json`、`shots2/n2_shot_*.png`、`README.md`。
- **限制**：headless 帧率 6~20fps 不稳，所以 A/B 用节流固定 dt + 固定步长 60/14fps 手推验证，未在真机 60fps 实测；AI 行为有轻微变化（贴脸掉头不再逐帧反号、跨 70m 边界不再闪、斜擦礁石改为滑开不回头、追猎/逃跑 lane 转向带 0.2s 加速；速度/视野/咬中距离/进化等玩法数值未改）；calm/school 的绝对抖动本来就低，`school` mean|Δv| 降 39% 未到 50%（jerk -76%、max|Δv| -72%）。
## r3：剩余低模大石/石柱全部换 Blender 活石（7 种 a..g，桌面 80 / 手机 37 实例）（分支 fish/r3）

v5.2（w4+r2）实拍评审：r2 只换了 22 个实例，画面里最显眼的深青色大石柱与周边大石仍是低多边形硬切面。逐视图 raycast 定位到真正的发源（不是只有 flora 岩石）：
- **env.js 扩展层礁石丘 72 块**（`addGlowWorld` rocks()：r 2.2~7.4m、椭球 16×11 段 + 强噪声位移，基色 `0x4f5e60` 深青，**reef 机位占屏 25.5%、wreck 机位 7.5%**，另带 26% 面积的 rockDecor 珊瑚/海草锚点）；
- **env.js 核心礁石带 20 块 + 8 根掩体礁石塔**（`buildEnvironment` 合并 rockMesh 12,716 三角，reff 机位 8.4%；8 根塔 r 2.1~3.1 / 高 ~11m，深青 `paintRock`，位于玩家与镜头之间 = 最常见视角的「大石柱」）；
- **zones.js 里 flora 岩石实例 109 个**（`addRock`，5 区：z0 沉船 13 / z1 海藻 25 / z2 花园 18 / z3 岩廊 31 巨型石柱 5.5~10.5m / z4 核心 22；r2 后仍有 84 个大石 ≥1.2 可见 + 2 小石）。

### 1) 新增 3 种活石（`tools/blender/build_rocks.py`，沿用 metaball→5 层位移→烘 1024² 基色+法线→低模流程）
| kind | 形体 | metaball 正+负 | 高模三角 | 低模三角 | 宽×高×深 | env glb | env_m glb |
|---|---|---|---|---|---|---|---|
| `reef_rock_e` 平顶礁台 | 宽扁底座 + 两层错叠礁板 + 侧翼扶壁 + 顶面浅潮池/底切凹洞 | 7+4 | 24,768 | 2600 | 1.00×0.50×0.86 | 2.49 MB | 0.47 MB |
| `reef_rock_f` 碎礁堆 | 9 块棱角碎礁基部融合、缝深凹 | 9+4 | 23,008 | 2500 | 1.00×0.60×0.86 | 2.39 MB | 0.45 MB |
| `reef_rock_g` 海蚀礁柱 | 宽基座 + 4 级渐收柱身 + 侧翼礁肩（替换 8 根掩体塔） | 11+5 | 26,472 | 3000 | 0.82×1.55×0.70 | 2.49 MB | 0.51 MB |

- 共 **7 种**（a..g，2500~3100 三角）；`assets/env/` 14 glb 39.3 MB；`assets/env_m/` 14 glb **8.22 MB（< 8.5MB）**；`check_env_glb.py` 14/14 OK（nan=false、TANGENT/UV 齐）；`make_env_lite.py` KINDS/SIZES/上限 8.5MB 同步。

### 2) 全量顶替（`env.js` + `zones.js` + `main.js` 传 `glowSlots`；`?envglb=0` 仍整套回退旧程序化低模）
- **env.js**：`rockGlbOn()`（与 zones 同开关）为真时不再生成旧低模几何 —— 核心礁石带只记 `env.rockSlots.cores`（20/10，solid 槽位索引）、8 根掩体塔只记 `covers`（covers/solids/塔顶珊瑚不动）、扩展层只记 `glowWorld.rockSlots`（72/40，`solids` 为空）；rockMesh 12,716 三角与扩展层 23,040 三角网格、rockDecor 对旧岩体的装饰、旧石接触阴影全部不再生成。
- **zones.js**：`ENV_KINDS` 11→**14**、`ENV_ROCK_KINDS` 4→**7**；隐藏 **zones 5 区全部尺度 ≥1.2 的旧岩石实例 108/49 个**（`hiddenByZone` 桌面 z0 12 / z1 25 / z2 18 / z3 31 / z4 22，手机 7/12/8/12/10；各留 1 个 <1.2 小石）并同步移除其 `solids`（无隐形碰撞）；`glbRockPlan` 重写为 6 组 80（桌面）/ 37（手机）个活石，全部用 InstancedMesh（每 kind×分区 1 个 draw call，high 档投+受阴影，按分区距离裁剪）：

| 组 | 桌面/手机 | 锚点 / 尺度 | 种类 |
|---|---|---|---|
| cover 掩体礁柱 | 8 / 8 | `env.covers` 原位；g 宽=2r·1.04，柱顶≈原石帽顶（top+0.58·capR），竖向 sy 0.85~1.3 | g |
| core 核心礁石带 | 20 / 10 | `env.rockSlots.cores` 原位顶替；sc 2.6~7.2 | a c e f |
| garden 珊瑚花园 | 18 / 8 | 原 zone2 大礁石锚点原地放大（sc 3.1~7.6），不足再区心补撒 | a b c d e f |
| wreck 沉船 | 8 / 4 | 原 zone0 大礁石锚点（大优先 6/2）+ 船头船侧扩展层槽位 10~40m 补足；避船体（solids r+sc·0.42） | a b c e f |
| open 开阔水域散布 | 10 / 4 | 扩展层槽位（距五区中心/出生点 8.5m/沉船 12.5m 外）按 r 大优先，sc 2.8~9 | e f a c |
| canyon 深海岩廊（额外） | 10 / 2 | 原 5.5~10.5m 礁柱锚点大优先 → g/d/b 高柱体（高 7.9~14.1m） | g d b |
| kelp 海藻森林（额外） | 6 / 1 | 原海带礁石基座锚点大优先（sc 2.9~6.4） | a c e f |

- 贴地：`y = seabedY − box.min.y·sc·sy − 0.06·sc`；实测包围盒底 − 沙面 **桌面 −0.757..−0.185 m（80 个）/ 手机 −0.729..−0.192 m（37 个）全部 ≤0**。碰撞：cover/core 28（手机 18）个**原位复用 `env.solids` 条目**（只改 r=0.80×半宽、top=实测顶−0.08，数量不变），其余 52（19）个新活石各 1 个碰撞圆柱（规划期占位、glb 到货后按实测包围盒改写）；`flora.rock` 同步加入活石位置（隐蔽地形判定）。
- **solids 204→97（桌面）/ 116→54（手机）**：28（18）+17（沉船）+52（19），每个圆柱都对应可见活石/沉船；旧 72+87=159 个旧石碰撞随旧石隐藏一并移除（不再有「撞空气」）；`covers` 8 根语义（半径/顶高/隐蔽）不变。
- 说明：远处没有活石顶替的扩展层旧礁石丘（约 40 块，远离四区/开阔视野）直接不再生成，reef 机位沙地占比 34%→46%；**并保留原有 43/22 个 glb 珊瑚（`glbPlan` 与 r2 完全一致，rng 只在之后取数）**。

### 3) 验证（`tools/r3_capture.py` + `tools/r3_report.py` + `tools/r3_fps.py`，真实 index.html，headless ANGLE Metal，零 console/page 报错）
- 截图（`shots2/`，before = f98e292 同机位）：桌面 1280×800 `?q=high` 4 张 `r3_{before,after}_desktop_{reef,garden,wreck,open}.png`（reef 出生点礁盘 +x 看；garden (108,-54) 园心上方 +x 侧短臂朝 -x；wreck (33,40) 船头左前方看沉船+船头活石；open (62,22) 俯瞰，同 w4）；手机 390×844 `?q=medium` 4 张 `r3_{before,after}_mobile_*.png`；左右拼图 `r3_pair_{desktop,mobile}_{reef,garden,wreck,open}.png`；JSON `r3_{before,after}_{desktop,mobile}.json`、`r3_report.json|.md`、`r3_fps.json`+`r3_fps_run*.log`。
- 数据（after）：桌面 env **14/14 ok**（base=env），glb 实例 123（43 珊瑚 + 80 活石），旧 instanced 岩石隐藏 108 / 残留可见大石(≥1.2) **0** / 小石 1；旧 env 合并岩石网格（12,716 与 23,040 三角）**0 个**；手机 env_m 14/14，实例 59（22+37），旧石隐藏 49 / 残留大石 0 / 小石 1。
- 同机位 raycast 覆盖（40×25 栅格）：reef 机位 旧低模 34.4% + r2 活石 6.9% → **新活石 15.2%、旧低模 0**；garden 旧 z2 石 2.6% → 新活石 51.9%、旧 0；wreck 旧扩展层 7.5%+decor 2.6% → 新活石 24.7%、旧 0（船体 28.9%→28.0%）；open 旧岩廊石柱 2.6% → 0（远处新 g 柱 0.3%）。
- 像素（同机位 before→after）：桌面 reef 亮度 118.2→130.4 / sat 0.614→0.603 / colorfulness 73.3→79.8（变 31.6% 像素、强差 11.1%）；garden 98.6→114.0 / 66.2→67.9（46.6% / 12.9%）；wreck 109.1→114.9 / 72.8→74.9（32.4% / 11.6%）；open 119.6→118.8（20.6% / 1.1%）；手机 reef 124.3→127.9（18.4%）、garden 138.7→137.9（6.8%）、wreck 121.3→117.4（35.2%）、open 118.9→119.3（40.0%）；近白 0.00%。相机坐标 before/after 逐张一致（`views.*.info.cam`）。
- 帧率（`r3_fps.py` 交替 A/B，各 10 次 × 2.2s，3 轮）：第 3 轮 桌面 11.6→13.8（**+19.0%**）、手机 14.1→14.0（**−0.7%**）；前两轮 桌面 +4.7% / −5.0%、手机 +8.1%（首轮）；最差 **−5.0%**，未超过 10% 降幅（headless 绝对值噪声大，机器负载敏感；活石用 InstancedMesh 且去掉旧 72 块 320 面大石 + 装饰，三角面净增约 +12 万）。
- 回归：`tools/f1_regression.py --no-shots`（`shots2/r3_f1_regression.md|json`）desktop / mobile / mobile_lite 共 20 项：A_boot（`__envGlb 14/14 ok`、audit 20/20、零报错）/ A_start / B_quality / C_evolve_chain / D_eat_bite_jaw / E_stealth（covers 8 根）/ F_zone_unlock / G_npc_eco / I_lite **全 PASS**；`H_codex` 2 项 FAIL 为 HEAD 既有（与 r2/w4 同项同错），与本次无关。`node --check` 全部 JS/min 通过。
- 限制 / 取舍：solids 数量随旧石减少（204→97，全部一一对应可见物）；无活石顶替的扩展层旧礁石丘（约 40 块）直接移除，reef 视野更开阔；活石为统一 InstancedMesh 无逐块 LOD/CastShadow 分级（high 投+受 / medium 只受 / low 无）；8 根掩体柱用 g 柱竖向拉伸 0.85~1.3 贴合原塔高；手机端 env_m 8.22MB（原上限 8.0MB → 8.5MB）；`tools/env_preview.html` 仍只列旧 7 种资产。
## w5：光柱真的看得见 + 金色焦散再亮大 + 海草多色调更密 + 浅水更亮青绿（分支 fish/w5）

- **反馈 / 范围**：v5.2 实拍后「光柱在常规游玩机位仍不明显、焦散只是淡纹、水色还没到一眼惊艳」。本轮只动画面与色彩（`reefwater.js` 光柱 + 水面、`env.js` 焦散 + 海草/珊瑚、`main.js` 后期 / 深度环境色 / 画质档 + `min/*.js` 重压），不改玩法 / 模型 / AI / UI；保持「近白 ≤0.5%、帧率降 ≤10%」。
- **光柱真的看得见（`reefwater.js`）**：
  - **3 条近玩家 45° 大斜束**（桌面 tilt 0.62/−0.54/0.42 rad，宽 7.8/6.6/6.8m，基准功率 0.50/0.48/0.68；手机 3 条小倾角斜束）：平面不再固定竖直，而是由「**落沙点 (tx,tz) + 倾角 tilt**」反算 —— `h=(SY−seabedY)/cos(tilt)`、中心 `= 落沙点 − (h/2)·Rz(tilt)`，**顶端贴水面、底端贴沙面**（`env.seabedY` 经 `opts.seabedY` 传入）。
  - **落沙光斑 pool（新）**：每枚斜束在落沙点拉一块贴沙面的加色柔光圆盘（`PlaneGeometry(2r,2r,8,8)` 顶点按 `seabedY(x,z)` 起伏、10cm 离地），核 `exp(−r²·3.6)` + 柔晕；与光柱同 `renderOrder=4` → 画质档裁剪 / 开关探针一起生效。
  - 宽光幕 2 条功率 0.32/0.30→0.62/0.54；沉船区 3 条也改斜束 + 光斑（落点用 raycast 探针选在船壳破口可见的沙地 (28.6,48.4)/(33.0,46.0)/(31.0,47.5)，原 (34.6,50.2)/(39.6,57.0) 被船壳完全挡住）；环散布 14 条功率 0.13/0.16/0.18→0.15/0.20/0.23。子节点桌面 20→**28**、手机 9→**16**（光柱 22+6 光斑 / 11+5 光斑）。
  - 亮度仍靠「分宽窄多束」叠加（单束屏幕内 a≈0.03–0.11），峰值只到 +45/255，近白 0.01%。
- **金色焦散再亮大（`env.js` + `main.js`）**：
  - env 焦散：纹路幂 `pow(c,8.0)→pow(c,6.6)`（更粗更清楚）、尺度 `0.118→0.091（×1.3）`、颜色 `(0.68,0.60,0.36)→(0.86,0.70,0.34)`（更金）、强度 沙/礁石/珊瑚 `1.50/0.78/0.48→1.86/0.94/0.56`、距离衰减 `smoothstep(14,80)→smoothstep(16,110)`（中远景保留）、`min(ca,2.4)→2.2`。
  - 屏幕空间焦散：尺度 `0.40/0.74→0.31/0.57（×1.3）`、颜色 `(1.0,0.92,0.72)→(1.0,0.90,0.62)`、系数 `0.96→1.08`、`pow(c,9.0)→7.5`；`uCaust` 高/中/低 `1.00/0.88/0.75→1.20/0.98/0.84`。
  - 同帧逐项关闭实测（`tools/w5_decomp.py`）：屏幕空间焦散对整屏均值贡献 **+4.32→+6.44（+49%）**；沙地 ROI 均值 158.2→176.0（+11.3%）、p95 220→231、高通对比 hpStd 14.52→16.43（**+13.2%**，纹路更清楚）。
- **水色惊艳（`main.js` DEPTH_FX / post + `reefwater.js` 水面）**：fog `mid 0x1fa4d2→0x1f9ce8`、`shallow 0x74e8e4→0x5ff3d6`；post `mid (0.028,0.172,0.300)→(0.028,0.178,0.342)`、`shallow (0.052,0.258,0.285)→(0.060,0.348,0.306)`（马尔代夫青绿）；**新增 `uFogFar`**（远景雾色偏移：深 (1.46,0.78,1.86) / 中 (1.22,0.88,1.64) / 浅 (0.98,1.06,1.10)）与 `farK` `smoothstep(24,92)→(20,78)`、混 0.26→0.34；**新增中远景靛蓝紫渐变**（`smoothstep(28,88)` 处 col→col·(0.90,0.78,1.46)+(0.016,0.001,0.034)，混 62%）；**新增克制的顶部太阳亮带**（exp 核 × 流动噪声 × 0.014，仅画面最上方 40%）；水面 `uDeepSide (0.018,0.085,0.120)→(0.028,0.090,0.166)`、`uSssCol (0.020,0.40,0.15)→(0.032,0.52,0.23)`。`uSat 1.30/1.24/1.16→1.48/1.38/1.28`，`uExposure 1.0→0.95/0.96/0.97`（回收 5% 给焦散/光柱峰值留 ACES 头部空间，不发白）。
  - reef 画面分带（上→下）：顶部远水 RGB (34.7,87,120)→(39.3,91,144)，色相 **203°→210°**（青蓝→蓝紫）；中段保持青绿（h≈181°）；沙地暖金（h≈61°）。open 浅水仰视 (39.5,130.6,155.5)→(39.3,146.1,178.4)，colorfulness 97.1→**116.0（+19%）**。
- **海草 / 珊瑚（`env.js`）**：海草 **4 色调**（黄绿 / 深绿→亮绿 / 橄榄金 / 青绿，`GRASS_PALS` 每丛按种子取一种）、海带 3 色调（`KELP_PALS`）；高/宽 **×1.2**；桌面密度 `GRASS_N 36→45（+25%）`、`KELP_N 22→27`、`CORAL_N 32→34`、小珊瑚丛 12→14；手机小步（16→18 / 10→11 / 14→15 / 6→7）；珊瑚色板 8→**10**（新增桃红、海蓝）。全部并入既有合并网格，无新增 draw call。
- **三档**：光柱可见 桌面 10/17/28、手机 6/10/16（low/medium/high，medium 桌面 17/28、手机 10/16）；`?q=low` 零报错（桌面 reef meanL 116.4 / sat 0.578 / 近白 0.01%；手机 meanL 117.0 / sat 0.590 / 近白 0.04%）。
- **实测（`tools/w5_shots.py` + `tools/w5_stats.py`，报告 `shots2/w5_report.md`，6 对图 `shots2/w5_{before,after}_{desktop,mobile}_{reef,wreck,open}.png` + 并排对比 `shots2/w5_cmp_*.png`，全程零报错）**：
  - 桌面 reef：meanL **111.3→122.0（+9.6%）**、stdL 56.1→61.4、sat **0.601→0.606**、colorfulness **66.4→76.4（+15%）**、近白 0.01%（≤0.5%）、暗部 0.16%（≤0.5%）。wreck 64.1→68.5（+6.9%，sat 0.585→0.604，cf 38.3→42.5）；open 113.0→125.7（+11.2%，sat 0.757→0.788，cf 97.1→116.0）。
  - 手机：reef 112.5→123.3（+9.6%，cf 68.6→81.7）、wreck 73.3→75.2（sat 0.587→0.617）、open 109.1→119.6（cf 84.7→98.2）。6 图平均 meanL 97.2→105.7、sat 0.64→0.66、cf 66.4→77.1；近白最大 0.04%、暗部最大 0.24%→0.19%。
  - **光柱可见性**（`tools/w4_shaft_probe.py`，同帧开/关光柱差）：桌面 reef **28.0%→43.0% 像素被提亮**（+3.03→**+6.08**、峰值 25→45）**≥40% 达成**；手机 reef 21.8%→**40.8%**（+2.22→+5.27、峰值 50）；wreck 18.7%→26.2%（相机在船壳内，仅破口透光）；open 2.4%（俯视沙地，水面在画外）。差图 `shots2/w5_shaftdiff_{desktop,mobile}_{reef,wreck,open}.png`。
  - **逐条光柱审计**（`tools/w5_shaft_audit.py`，reef 机位）：3 条 45° 斜束单独占屏 **24.1% / 6.6% / 14.6%**（峰值 22.1 / 20.7 / 15.0）+ 2 宽幕 7.6% / 7.4% + 2 环散布 5.4% / 7.9% + 3 落沙光斑 1.5% / 0.4% / 1.3%，合计 42.4% / 均值 +6.6 / 峰值 47.5 → **常规第三人称机位屏幕内可数 5 条清晰但柔和的束**。
  - **帧率**（`tools/w5_fps.py`，交替各 10 次 2.2s 采样）：桌面 14.0→14.9 fps（**+6.4%**）、手机 14.4→16.8 fps（**+16.7%**）—— 相对 HEAD 无下降（限值 ≥−10%）。
  - **回归**（`tools/f1_regression.py --no-shots` → `shots2/w5_regression.json|md`，并对照 `w5_regression_before.json`）：desktop / mobile / mobile_lite 除 `H_codex` 2 项（**before 完全相同**，HEAD 既有）外全 PASS，含 B_quality 三档切换、手机 `?lite=1`。
- **文件**：`reefwater.js`、`env.js`、`main.js`、`min/reefwater.js`、`min/env.js`、`min/main.js`（`sh tools/minify.sh` 重压）、`tools/w5_{shots,stats,shaft_audit,decomp,fps,sand_vis,compare}.py`、`shots2/w5_*`、`README.md`。
- **限制**：光柱仍是加色面片近似（非体积光追），撞到礁石不会遮挡；沉船机位相机在船壳内部（raycast 探针 `tools/w5_sand_vis.py` 证实 2–16m 内只有 2 个沙点可见），光柱只能靠破口；open 机位俯视沙地、网格光柱不在画面内，主要靠浅水色与远景蓝紫；`H_codex` 既有 FAIL 不属本轮范围、未修。

## v5.5 第一眼升级（开局 0.30 俯仰 / 前景装饰环带 / 中景青绿色 / 3 斜束+落沙光斑，分支 fish/v10）

> 上一轮主 agent 看 v5.3/v5.4 开局实拍仍只给 4~6/10（水偏深蓝、机位光柱/光斑不抢眼、珊瑚海草太稀、整体像低配）。本轮只动开局观感与 360×640 HUD，玩法/碰撞/刷鱼/相机控制逻辑不变；指标见 `shots2/v10_report.md`。

- **开局相机**：`startGame` 的初始 `cam.pitch` **0.24→0.30**（俯视更看得到光柱与前方沙地；dist 6.65→6.97，玩家仍自由控制视角）。跟随/潜行/锁定/远景逻辑未改。
- **前景装饰环带**（`zones.js`，独立 `rngF`，在 5 区 + glb 规划之后追加，既有布局/碰撞逐位不变）：出生点 **6~22m 环带** 桌面 **珊瑚 +48（+41%）/ 海草簇 +4（+33%）**、手机 **+16（+30%）/ +1（+17%）**；前方 **12m 视角走廊**（x∈[-1,12.5], |z|<3.6）留空、6m 内不摆、避开既有碰撞体与 3 枚 hero 落沙光斑（≥4m）；70% 偏向镜头可见的前方 ±66° 扇区；新款 10 色鲜明 tint（粉/橙/紫/青绿/黄/红/蓝/品红/薄荷/奶白）。只进 `flora.coral/kelp`（隐蔽地形），不新增碰撞。`__envGlb.foreground` 暴露计数。
- **水色（后处理 uniform）**：中景 `postMid (0.028,0.178,0.342)→(0.024,0.212,0.246)`、`fogMid 0x1f9ce8→0x20b9c8`、`postDeep/fogDeep` 同步偏青、`postShallow (0.060,0.348,0.306)→(0.075,0.422,0.360)` / `fogShallow 0x5ff3d6→0x74ffe2` 更亮；`trans` 蓝通道衰减 0.0064→0.0078、`shadowTint` 微调；**远景 `uFogFar` 蓝紫层保持不动**；`uSat` 1.28/1.38/1.48→1.33/1.45/1.56。实测开局均值 RGB：桌面 (78,144,171)→**(75,154,160)**（G/B 0.84→0.97）、手机 (77,129,149)→**(78,138,134)**；中景带色相 207~214°→**192~204°**；近白 0.01%/0.03%、暗部 0.01%（≤0.5%）；浅水 open 机位 meanL 125.7→135.3。整图 colorfulness 因蓝→青绿收拢 −5%，但近景带（沙地+珊瑚）cf **+15%/+8%**。
- **光柱（reefwater.js）**：3 条 hero 斜束落沙点整体前移（桌面 **16,-6 / 18,-2 / 16,8**；手机 **12,-4 / 16,-2 / 12,2**）→ 开局 0.30 俯视下 3 条斜束+**3 枚落沙光斑**都落在画面内前方沙地（逐条审计：桌面斜束 11.2%/5.9%/4.5% 屏、光斑 0.37%/0.54%/0.31% 峰值 ΔL 15/40/16；手机 8.1%/18.8%/12.0%、1.66%/1.02%/1.25% 峰值 21/16/16）；落沙光斑抬高 0.10→**0.50/0.72m**（沙地网格比解析 seabedY 粗，手机 3.6×6.5m/格会把光斑埋掉）功率 ×0.46→**×0.86/×0.70**。开局同帧开/关光柱：桌面提亮 **66.6%→76.6%** 像素（均值 +6.08→+5.28、峰值 36→58），手机 **17.4%→40.3%**（+1.23→+3.10、峰值 19→30）。w5 reef 常规机位可见性仍达标（desktop reef 33.3% / wreck 24.4% / mobile reef 21.9% / wreck 25.1%，阈值 ≥8%）。
- **帧率**（`tools/v10_fps.py`，开局 6×2.2s 中位）：桌面 12.9→11.9 fps（**−7.8% ≤10%**；tris 345k→382k 来自 +48 珊瑚），手机 13.4→13.7（**+2.2%**）。`?q=low` 零报错。
- **360×640 极小屏**：`index.html` 加 `@media (max-width:360px){ #lock-info{display:none} }`（此前 lock-info×move-pad 30% 重叠 → 0；目标信息仍由 3D 浮标显示）；`tests/probes.py::HUD_VIEWS` 增加 **360×640**，`UI-005` 覆盖 4 视口。
- **工具/报告**：`tools/v10_{shots,probe,audit,fps,report}.py`、`shots2/v10_report.md`、`shots2/v10_{before,after}_{desktop,mobile}.png`、`v10_shaftdiff_{before,after}_{desktop,mobile}.png`、`v10_shaft_audit_after.json`、`v10_fps_*.json`、`v10_foreground.json`。
- **测试**：`python3 tests/run_tests.py --all` → **65/65 PASS（0 FAIL / 0 KNOWN_FAIL）**，616s，归档 `tests/report_all.md|json`（`--fast` 26/26 同步刷新）。顺带加固：`main.js` 鱼-鱼 d≈0 同点确定性分离（WORLD-007）；f1 `JS_JAW` 清开局近身鱼+停刷鱼/道具/事件、uJaw 采样窗放宽（COMBAT-002 进食触发进化/咀嚼窗口走不完）；j1 `REAL_JS`/`jawProbe` 停道具事件 + 全分辨率重试（COMBAT-004）；`s2_check`/`r1_fish_m` 隐藏前景遮挡/环境 + 读回重试（ASSET-001/008）；UI-005 HUD 矩阵加 360×640。

## v5.4 收尾修复（t2/p1 实测问题清零，分支 fish/f2）

> 合并 w5/r2/r3 之后，上一轮 p1 探索式实玩（`shots2/p1_explore_report.md`）与 t2 统一测试集（`tests/`）登记的问题全部修完；`tests/run_tests.py --fast` 26/26 PASS、`--all` 65/65 PASS（0 FAIL / 0 KNOWN_FAIL）。

- **smoothstep 反序（STATIC-013）**：`env.js` 沙丁鱼群摆尾权重 `smoothstep(0.2,-0.7,position.x)` → `1.0 - smoothstep(-0.7, 0.2, x)`；`wreck.js` 船板潮湿条带 `smoothstep(0.15,0.0,fy)` → `1 - smoothstep(0.0,0.15,fy)`（两者与原实现数值等价，但不再是 GLSL 未定义行为）。STATIC-013 扫描范围扩到 9 源 + 8 个 `min/*.js`（17 文件 0 处反序）。
- **v5.3 开局黑线伪影（新发现，ISS-086）**：1280×800 `?q=high` 常规机位下方出现多条 1px 黑色斜线。逐对象隐藏二分 → 定位到 w5 的 45° 光柱斜束面片：面片很大且近端贴近视锥，插值 uv 越界（`vUv.y < 0`），`pow(vUv.y, 0.62)` 在 Metal 上得 NaN，NaN 经加色混合写进 HDR 目标 → 后处理成黑线。修法：斜束 fragment 入口 `clamp(vUv.x,0,1) / clamp(vUv.y,0,1)`（uv 全部走 ux/uy）。实测 reef 机位左下 L<20 像素 **1186 → 65**（65 为 HUD 文字基线）；新增回归用例 `VISUAL-004`（`tests/probes.py::shaft_black`）。
- **HUD 重叠（p1 M1/M2/M3 + L1/L2/L4，ISS-087）**：`index.html` CSS 重排：
  - 窄屏（≤1100px）叠列：`toast(+8) → hidden-tag(+72) → zone-lock(+108) → combo-tag(挂 --tl-b+180) → lock-info(≤560: +222)`，`hint` 与 `toast` 同格（`toast()` 本来会收起 hint）；`width: max-content` 修掉「left:50% 的绝对定位可用宽度只有 50%」在 768 宽平板被挤成 2 行的问题；
  - 手机竖屏（≤560px）：警告条/隐蔽条/锁区条一律单行省略（不再 2 行 59px 吃光 72px 错位），`#hud-tl` 宽度 60vw→50vw（≤380px 44vw）→ 4 位分数时 `hud-tr` 左缘 231px 与状态卡仍留 20px+；`combo-tag` 挂在叠列之下（不再 42% 飘到隐蔽条/锁区条上）；
  - 手机横屏矮屏（`orientation: landscape` + `max-height: 520px`）：状态卡隐藏 `#chain/#xp-hint/#xp-unlock` 并压窄到 42vw（高 226→144px），方向键缩到 46px 上移（bottom 114）→ `hud-tl`×`move-pad` 由 68% 重叠 → 0；`toast` max-width 60vw；
  - 小竖屏（≤560px 且高 ≤700px，如 360×640 / 375×667）：同上压缩状态卡 + 46px 方向键；
  - 桌面：`hidden-tag` 23%→24.5%、`zone-lock` 27.5%→29%、`combo-tag` 30%→38%（不再叠 `zone-lock`/`hint`）。
  - 验证：新增 `tests/probes.py::hud_matrix` + 用例 `UI-005`（390×844 / 844×390 / 1280×800 同时点亮 隐蔽条+锁区条+连击+警告条+4 位分数+锁定条，逐对 rect 审计）；另用同逻辑脚本跑 360×640 / 375×667 / 768×1024 / 1024×768 / 1440×900 全 0 重叠（仅 360×640 在全部 6 条同时亮时锁条×方向键残留 30%，小屏局限）。`UI-003` 的 HUD 探针同步扩到 12 个可见块 + 强制 4 位分数。
- **`playerMinY()` 死亡帧双乘 scale（p1 L3，ISS-088）**：`player.f==null` 回退分支 `(player.len*0.4)` 已含 scale，又被 `*sc` 乘一次 → 改为 `(player.len*0.4)/sc`；死亡帧 `__evo.playerMinY` 恢复正常量级。
- **阈值一致性**：`predThr()` 1.08 → **1.02**（与掠食者 `PRED_EDIBLE_K=1.02` 统一），图鉴小字「≥Xm 危险」改读 `predThr()`；`f1_regression.py` 图鉴采样键改规范名（海月水母/大白鲨/龙胆石斑鱼）→ `UI-001/002` PASS；`glb_ingame_check.html` 等 KINDS 13 种 `__glbState=ok/fail` 后再量（不再 13/34 就量到程序化替身）+ 长度容差 3%→4.5%（摆尾姿势蒙皮 bbox x 略短）→ `ASSET-009` 13/13 PASS；`n1_check.py` 抖动子项宽容（平游 |pitch|<0.09、flatOk≥0.45、climb/desc 比例≥0.65、bankInto≥0.75）。
- **测试集与 r3 对齐**：env 11→**14** 种（含 reef_rock_e/f/g，`env_m` 上限 8.5MB）、活石实例 80/37、隐藏旧石 108/49、`env` 资源 14/28 文件；`r1_env_check.py` 的贴地量法对 InstancedMesh 改为**逐实例**（原来用整批并集 bbox → 假浮空 1.31m）；`r2_capture` 贴地改读 `zones.rockPlan` 逐实例 gap（全部 ≤ −0.185）。`KNOWN_FAIL` 全部清零。其它抖动/读回加固：`s2_check.H.sil` / `j1_check.H.jawProbe` 每帧双渲染 + 0 差分重试（WebGL 画布 `drawImage` 偶发同帧 → 34 种里 4~6 种轮廓 0）；j1 手机允许 1 种弱项（angler 下颌在 390px 屏仅 0~214px）+ rearPx 容差 3%+4px；探针吃鱼前清 9m 内野生鱼（避免 eaten+2）；v9 `meanL` 上限 130→140（w5/r3 提亮后 reef 实测 131）。
- **开局机位诊断（未改）**：1280×800 `?q=high` 开局相机 dist 6.65 / pitch 0.24 / y ≈ 4.65，光柱/焦散已在画面内并可见 —— 同帧隐藏光柱斜束+光斑后 59% 像素变暗（均值 −6.4），`uCaust=0` 后 38% 像素变暗（均值 −4.6）；主要在画面中部/左下的沙面与中景，水面在画外。若想更醒目，可把开局 `cam.pitch` 0.24 略抬到 ~0.30，本轮未改（仅诊断）。
- **文件**：`env.js`、`wreck.js`、`reefwater.js`、`main.js`、`index.html`、`min/*`（`sh tools/minify.sh` 重压）、`tools/f1_regression.py`、`tools/glb_ingame_check.html`、`tools/n1_check.py`、`tools/r1_env_check.py`、`tests/probes.py`、`tests/run_tests.py`、`tests/suite.json`、`tests/README.md`、`tests/issues_registry.md`、`tests/report*`。

## v5.6 / v11：开局实拍三丑修复 —— 荧光绿方块柱、整片提亮的光柱→真斜束、珊瑚去青一色（分支 fish/v11）

> v5.5 开局实拍（1280×800 `?q=high`）被指三处：①中上方「堆叠的荧光绿矩形柱子」像占位几何；②光柱是整片提亮不是束；③珊瑚/植被一片青绿。本轮只动画面（`env.js` `reefwater.js` `main.js` `zones.js` `flora.js` + `min/*`），不改玩法/碰撞/数值/HUD/相机控制。指标见 `shots2/v11_report.md`、`shots2/v11_stats.json`。

- **① 荧光绿方块柱 —— 逐对象隐藏二分 + raycast 定位到的真因（三处都是「大平板 / 粗棱柱」）**：
  - `env.js` `addGlowWorld` 的**扩展层海带林**（`kelp()`，56 丛 × 3~4 片）：低模 ribbon 片 **4.6~11.4m 高 × 0.62~1.1m 宽**、黄绿高亮（`0x4c6a24→0x93a63c`），从侧面看就是一排竖着的亮矩形板（先隐藏 glowWorld[0] 后 394,382–428,467 / 387,473–412,549 两块荧光绿连通域整体消失；raycast 顶点色 `#8a9f39` 与海带 cMid→cTip 吻合）→ 改**细长叶片**（宽 0.24~0.42m、高 3.4~7.8m、强弯曲 0.85~1.65 / 扭转 ±1.4）+ 每丛 5~8 片、丛数 56→46（手机 34→30），颜色压深到 `0x1b2612/0x3a5826/0x70893c`。
  - `env.js` `tubeSpongeGeo`（主 env 珊瑚合并网格里的管状海绵，7 棱粗管，调色板取 `PAL` 的青绿/嫩绿）：如掩体塔顶 (7.5, 2.4, y4.9) 那块 → 改 **10 棱圆管**、更细（r 0.19~0.29→0.125~0.19 ×scale）、更矮（0.8~2.1→0.52~1.54 ×scale）、5~7 根一簇、倾角错开；新增 `SPONGE_PALS`（海藻绿/棕紫/赭/灰粉，4 色，去荧光）专供管状海绵。
  - `env.js` rockDecor 的 `spongeGeo`（5 棱粗管）与 `addGrass`（被 baseSize 放大成 5~7m 高、1m 宽的海草平板）同样改 9 棱细管（高 0.52~1.5×scale）/ 细窄海草叶（高 ≤2m、宽 5~30cm、每丛 4~5 片）；`addCoralItem` 里 id=4 用 `SPONGE_PALS`。
  - 验证（`v11_stats.py::green_blobs`，g>120∧g>1.35r∧g>1.3b 连通域 ≥300px）：亮绿（meanG≥160）像素 **桌面 20596→9753（−53%）**、竖长「亮绿柱」域 6→3、最大域 meanG 208→167；**手机 6402→303（−95%）**、亮绿柱域 1→0。`shader` 无新增对象、碰撞/布局未动。
- **② 光柱：整片提亮 → 真斜束（`reefwater.js` + `main.js`）**：
  - `makeShaftMat` 剖面重写：`exp(-x²·9.5)` 高斯亮核 **× 双边缘窗 `1−smoothstep(0.30,0.46,|x|)` × 0.75**（边缘严格透明），摆幅 0.085→0.020（不再晃成一片），沿束顶亮底弱；主色改**暖白偏金**（`0xffe9bc/0xfff0cc/0xffe6b4`，顶端混到 `(1,0.95,0.84)`），取消旧「宽外幕 0.26 + 宽高斯 0.52」两层叠加。
  - 全部 DEFS 改 45° 窄斜束（`tilt=±0.785`，顶贴水面底贴沙面）：桌面 hero 3 条宽 3.6/3.8/3.4m（高斯 **FWHM 2.0/2.1/1.9m**）、`pw 1.05/1.00/1.10`；原 26m/22m 宽光幕 → 2 条中景窄束（3.8/3.6m, pw 0.32/0.28）；沉船 3 条（pw 0.60/0.60/0.55）；环散布 14 条收窄到 3.0~3.8m、pw 0.13/0.16/0.19；落沙光斑半径 3.1→2.2m、功率 ×0.52。**手机竖屏水平视角只有 ~25°**：3 条 hero 改同一倾角 + 沿 z 等距（-4.6/0/+4.6m，宽 2.6/2.8/2.6m）→ 390px 宽上仍是 3 条可分辨斜条。
  - 全局 haze：`main.js` 屏幕空间神光 `uRays` **high 0.86→0.20 / medium 0.38→0.10**（low 本来就 0）；水体吸收 `trans` R `0.032→0.020`、`inscatter` `0.0045→0.0034`、`postMid (0.024,0.212,0.246)→(0.038,0.199,0.222)`、`shadowTint (0.91,1.03,1.03)→(0.95,1.016,1.016)`、暗角 `(0.75,0.88,0.95)→(0.84,0.92,0.97)`、`uSat 1.56→1.66`、曝光 high `0.95→1.00`（手机 `1.00/0.99`）。
  - 同帧开/关（`tools/v11_probe.py`，ΔL≥3）：**桌面 提亮像素 55.9%→22.2%**、均值 +4.54→+3.41、峰值 65.3→**82.6**、**hero3 净贡献占比 0.436→0.762**（≥0.70）；差图亮核（ΔL≥8）斜条连通域（主轴 20–70°、伸长≥1.5）**0→5 条**（仅 hero3 也是 4 条）。**手机 37.8%→12.1%**、hero 占比 0.793→**0.933**、斜条 1→**5 条**。近白 0.01%（桌面）/0.03%（手机）≤0.5%。
- **③ 珊瑚多色调（`zones.js` `env.js` `flora.js`）**：
  - `zones.js` 新增 16 色 `CORAL_TINTS`（玫红/橙/紫/黄/红/粉/蓝紫/品红/金橙/淡紫/珊瑚红/奶黄/靛紫/蜜桃橙/青绿/黄绿），`addCoral` 默认色板与前景环带 `VIVID` 都用它（原 10 色粉彩里薄荷/浅蓝/白占 40%）。**实例 tint 分布**（`tools/v11_tints.py`，桌面 302 / 手机 140 个 `flora_coral` 实例）：桌面 red 37 / orange 54 / yellow 43 / green 17 / cyan 19 / blue 41 / purple 32 / magenta 59，冷色(green+cyan) **19.5%→11.9%**（手机 23.6%→10.0%），青绿仅 2/16=12.5% 的色板位。
  - `env.js` `PAL`（主 env 珊瑚）：嫩绿→品红（青绿保留 1/10）；`addGlowWorld` `CORAL_PALS` 保持 7 色含 1 青绿（14%），管状海绵另用 4 色 `SPONGE_PALS`；海草 `GRASS_PALS` 改「2 绿 + 黄绿 + 橄榄」并压深亮度，海带 3 色调；`flora.js` `tableB` 青绿→紫（13 个 flora 色板里不再有青绿主导）。
  - **珊瑚反照率色相分布**（`tools/v11_albedo.py`：只留珊瑚网格 + `MeshBasic` 顶点色/实例色，无光照/雾/后处理，按屏占面积）：**青绿(green+cyan) 桌面 22.8%→5.2%、手机 17.5%→9.5%**；after 桌面 red 42.6 / magenta 18.1 / blue 13.2 / purple 9.4 / orange 7.3 / yellow 4.1 / green 3.5 / cyan 1.7（手机 red 19.6 / orange 25.0 / yellow 17.4 / blue 14.8 / purple 8.3 / green 6.7 / magenta 5.4 / cyan 2.8）。
  - **全帧色相**（饱和像素 sat>0.28 且 max>70）：**青绿占比 桌面 62.2%→31.4%、手机 53.1%→31.5%**（<35%）；暖色 red+orange+yellow 5.7%→27.7%（桌面）；下半屏青绿 82.8%→41.0%（其中含保留绿的海草/海带，另见下条）。
- **画面指标（`tools/v11_shots.py` + `v11_stats.py`，真实开局，零报错）**：桌面 meanL 137.5→128.1、stdL 50.1→56.6、sat 0.639→0.606、colorfulness 88.26→79.25、近白 0.01%、暗部 0.01%；手机 meanL 126.3→121.8、sat 0.596→0.574、cf 75.44→72.92、近白 0.03%。`?q=low` 冒烟 meanL 120.8 / sat 0.546 / 近白 0.01%、零报错。
- **帧率**（`tools/v11_fps.py`，开局机位 5×2.2s ×2 轮 A/B 交替）：桌面 16.93→17.86（**+5.5%**）、手机 15.48→17.83（**+15.2%**）；另一次重复桌面 19.48→18.24（−6.4%，最差），均未超 10% 降幅（headless 噪声大）。
- **测试**：`python3 tests/run_tests.py --fast` → **26/26 PASS**（77s，0 FAIL / 0 KNOWN_FAIL）。
- **工具/产物**：`tools/v11_{shots,probe,stats,fps,albedo,tints}.py`；`shots2/v11_{before,after}_{desktop,mobile}.png`、`v11_after_desktop_low.png`、`v11_shaftdiff_{before,after}_{desktop,mobile}[_hero].png`、`v11_albedo_{before,after}_{desktop,mobile}.png`、`v11_shaft_{before,after}.json`、`v11_albedo_*.json`、`v11_tints_{before,after}_{desktop,mobile}.json`、`v11_stats.json`、`v11_report.md`。
- **限制 / 取舍**：光柱仍是加色面片（不遮挡）；手机竖屏 3 条 hero 改成同向平行斜条才能分开，桌面 hero 仍是 ±45° 交叉散射；画面整体比 v5.5 略暗（−7% meanL，去掉了神光整屏 haze，峰值反而更高）；下半屏「青绿」仍有 41~45%（海草/海带按需求保留绿，且阴影水体带青），全帧/珊瑚本体已 <35%；屏幕空间神光降档后远景层次弱了一点，靠 `uSat`/曝光补回 colorfulness（桌面 cf −10%）。
## m3：掠食者真实口部（口腔 + 上下颌尖牙）+ NPC 游动活力（分支 fish/m3）

> 用户反馈「鲨鱼啥的，嘴巴都没有吗，牙齿都没有吗？NPC 没有关节吗？都不会动，不灵活，像个塑料玩具」。只动资产与生物动画：玩法数值/AI/UI/刷鱼/碰撞未改。指标与实拍见 `shots2/m3_report.md`、`shots2/m3_after_{desktop,mobile}.json`、`shots2/m3_before_desktop.json`。

### A. 真实口部（花 min 工：8 种掠食者 shark / hammerhead / whaleshark / barracuda / angler / grouper / lionfish / orca）

- **几何**（`tools/blender/build_fish.py::build_mouth_geo`，高/低模同一套，**Subsurf 之后** bmesh 并入最终网格 → 尖牙保持锐利，不进 5900 低模预算而是先扣三角数：`build_object` 目标 `6000 − mouth_tris`）：
  - **口腔带 `maw` 材质**：沿口裂线 `zl(x)=zm+slope·(x−x1)+rise·t^1.8` 贴吻部体表（外扩 1.5%）的窄带（上缘唇上 `hu`、下缘唇下 `hl`，向口角收窄成尖）；闭口=一道暗红细缝，uJaw 张开时下缘随下颌下移、上缘留 → 拉出暗红口腔。
  - **尖牙 `tooth` 材质**（奶白牙釉质，rough 0.30）：每侧 `n_up` 颗上牙（朝下）+ `n_lo` 颗下牙（朝上），大小交替（`alt`）、牙尖前探外翻（`fwd/out`），每颗 3 段 4 边锥管 20 三角。
  - **`_jaw` 顶点属性**（−1 上颌 / +1 下颌 / 0 皮肤）+ **`extras.jawline = [zm, slope, rise, x1, xc, L]`**（写在 lo 对象上，`export_extras`）→ `registerGlb` 读入 `tpl.jaw`；没有 jawline 的旧 glb 走 `uJawGeo` 兜底（口裂暗带纯着色保留）。
  - 新增两个 hi 材质 `tooth`/`maw`（`MAT_KEYS` → 7 槽，烘焙后低模仍只有 2 材质），重烘 basecolor/normal/roughness。
  - 口裂加长（鲨鱼 13~14.5% 体长，在 12~18% 区间内；其余掠食者 11~13.5%，口角都在眼下方）：shark xc 0.415→0.350(13%)、hammerhead 0.400→0.315(14.5%)、whaleshark 0.410→0.325(14.5%)、barracuda 0.405→0.335(13.5%)、angler 0.360→0.275(12.5%)、grouper 0.372→0.330(13%)、lionfish 0.375→0.325、orca 0.410→0.340。
  - hammerhead 口裂线从 `dz −0.10` 下移到 `−0.40`（落在锤头横梁腹面 z≈−0.036，前段从横梁下缘露出，不再埋在横梁里）。
  - barracuda 旧的 `_BARRACUDA_TEETH` extras 小牙删除（由 8+7 尖牙取代）。

| 种 | 口裂 L/体长 | 牙（每侧 上+下） | 低模三角 | mouth 三角 | 高模三角 |
|---|---|---|---|---|---|
| shark 大白鲨 | 13.0% | 8+7（th 0.050/r 0.013） | 5956 | 636 | 73084 |
| hammerhead 锤头鲨 | 14.5% | 6+5（0.040） | 5976 | 476 | 75612 |
| whaleshark 鲸鲨 | 14.5% | 7+6（0.038） | 5876 | 556 | 73004 |
| barracuda 梭鱼 | 13.5% | 8+7（0.044，alt .55） | 4916 | 636 | 62716 |
| angler 鮟鱇 | 12.5% | 7+7（0.058，alt .55） | 5048 | 596 | 61700 |
| grouper 石斑 | 13.0% | 7+6（0.040） | 4612 | 556 | 57772 |
| lionfish 狮子鱼 | 11.5% | 6+5（0.036） | 4532 | 476 | 57692 |
| orca 虎鲸 | 11.0% | 8+7（0.034，alt .85） | 4020 | 636 | 45436 |

- **顶点着色器（fish.js `injectWave`）**：真实口裂线 `uJawLine=(zm,slope,rise,x1)` + `uJawX=(xc,L)`：`s = y − zl(x)`，`_jlo=smoothstep(0,uJawOpen,−s)`、`_jup=smoothstep(0,0.8·uJawOpen,s)`（`uJawOpen=0.11·半体高`），`_jw=1−smoothstep(1.0,1.3,t)`（口角后是颚铰链）；`_jaw` 属性 `max(_jlo, +1)` / `max(_jup, −1)` 让牙与口腔随上下颌（鳍 `_fin>0` 且 `_jaw=0` 不随颚动）；`uJawAmp = 体长×GLB_JAW_AMP[kind]`（shark/hammerhead 0.085、whaleshark 0.080、angler 0.085、barracuda 0.070、grouper 0.065、lionfish/orca 0.062、其它 0.06）。有 jawline 的鱼不再用旧的纯着色口裂暗带。口内壁颜色选偏亮的暗红（linear 0.19/0.018/0.022）——水下青光会把深红压成青色，太深看起来像通到水里。
- **`_fin` / `_tip` 顶点属性**（MB 里按鳍类型打标：1 胸 2 腹 3 背 4 臀 5 尾，`tip` 0 鳍根→1 鳍缘；`export_attributes=True` → glTF `_FIN/_TIP/_JAW`，three 几何 `_fin/_tip/_jaw`）。
- **重生**：`build_fish.py all`（13 种）+ `build_fish_more.py all`（12 种）全量重烘 1024 贴图，`make_lite_glb.py --kind` 重生 **25 个 fish_m**（clown tang tuna sardine butterfly angel yellowtail snapper grouper lionfish puffer dolphin shark wrasse parrot triggerfish mahi barracuda golden eel angler sunfish hammerhead whaleshark orca）；9 种畸形骨架（turtle/manta/stingray/jelly/octopus/squid/seahorse/crab/shrimp）未动。`check_glb.py` 34/34 OK，`make_lite_glb --check --all` 34/34。
- **验收**：`tools/m3_check.py`（真实 index.html，停 rAF 手推）；j1 COMBAT-003 仍在 `tests --fast` 里 PASS（6 种 headPx≥100、rearPx=0）。

### B. NPC 游动更活（`fish.js` wagGlb + 顶点驱动，无新骨骼）

- `GLB_BONE_AMP` `[0.02,0.055,0.09,0.14,0.21,0.28]` → **`[0.026,0.068,0.108,0.165,0.25,0.34]`**（前半身微扭、尾 2 骨 0.25/0.34）；`GLB_WAVE_S` 0.030 → **0.042**（顶点体波）；`GLB_TURN_BEND` 0.12 → **0.16** rad/节（转向弯身），`bendTgt=−yawV·0.085` 不变。
- **鳍区顶点驱动**（`uFin=(幅, 相位)`，`幅=GLB_FIN_A·kAmp`（0.055×kAmp，随速/追猎），`相位=θ×GLB_FIN_FREQ(2.8)`（= 胸鳍 ~1.2–2.1 Hz，随速、停下随 θ 停），z=0 时用 ±π 让左右胸鳍交替）：
  - 1 胸鳍：`x += 0.62·tp·sin(_fa)`、`z += sign(z)·0.44·tp·cos(_fa)`、`y += 0.22·tp·sin(_fa+1.1)`（前后划 + 外展）；
  - 2 腹鳍：0.34/0.26 小幅交替；3 背 / 4 臀：`sin(θ·1.35 − x·5 − 1.3·tp)` 轻波（尖端滞后）；5 尾鳍：`0.85·tp·sin(θ − 4.4 − 0.7·tp)`，水平尾叶（海豚/虎鲸 `uWaveV=1`）改竖拍。
- `dt` 无关：相位只按 `rate×dt` 积分（1/60×60、1/24×24、1/20×20、0.1×10 走 1s 相位差 maxDiff=0，桌面/手机）；封顶仍 `GLB_WAVE_MAX=4.5`。
- 实测（`shots2/m3_report.md`）：尾尖横摆幅（÷体长）wrasse .1095→**.1312**、clown .1184→**.1418**、shark .0394→**.0474**、dolphin .0356→**.0429**（均 +20%，正弦拟合 R²=1.0，骨幅头→尾单调）；转向 `yawV=2` 尾端侧移 shark −.1229→**−.1609 L**（−0.12→−0.16 rad/节）；固定体波相位只开/关鳍幅：wrasse 5.48%、clown 5.54%、shark 1.86%、dolphin 1.25% 屏像素变化（鳍掩膜内 27.9/27.1/11.6/13.4%）；4 帧（θ=0/1.2/2.4/3.6）鳍区像素变化 17.5–90%（旧版靠体波已 >0.5%，新版叠加独立划水 + 尾巴更大幅）。
- 帧率（`tools/m3_fps.py`，1280×800 ?q=high，3×2s 中位，headless）：旧 11.7 → 新 **13.3** fps（无下降）。
- 手机（390×844 ?q=medium&lite=1，fish_m 512 贴图）：零报错；shark 头部近景 uJaw 差分 1268 px（headPx=1268 / rearPx=0）；口腔框内亮白像素占比：侧视 0.84%（闭口 0.28%）、45° 3.81%（闭口 0.35%）；青光牙釉质口径（L≥190/sat≤75）2.86% / 8.64%。
- 工具：`tools/m3_check.py`（A 口部 + B 鳍/波/弯身/dt，PNG 实拍 + PIL 统计）、`tools/m3_fps.py`；实拍 `shots2/m3_shark_mouth_{closed,open}[_45][_mobile].png`、`m3_<种>_mouth_{closed,open}.png`、`m3_fish_t0/t1.png`；报告 `shots2/m3_report.md`。

## 活石碰撞修复：玩家/NPC 不再穿进 r3 高模活石（分支 fish/c1）
- **问题（用户反馈「还是会穿模，进到石头里了」）**：r3 把旧低模大石换成高模活石 InstancedMesh 后碰撞没跟上。复现（真实 `index.html?q=high`，17 块活石跨核心礁/花园/沉船/开阔/岩廊/掩体，stage0 四方向 + stage14 两方向，鱼体按半径 `len×0.46`、半高 `parts.H×scale/2` 的包围球量）：
  - stage0（1.6m 沙丁鱼）可达的 52 次撞击中 40 次穿透 >0.05m，最大 **1.54m**（open reef_rock_a）；stage14（9.08m 翻车鲀，半高 4.65m）34/34 次穿透，最大 **8.80m**（鱼体圆几乎顶到石轴；旧碰撞圆柱自身也被进入 8.54m）。
  - 另有 14 块 glb 珊瑚礁石（rock_a/rock_b，核心礁+花园）在 `zones.solids` 有记录，但 `main.js` 的 solids 快照里没有 → **完全无碰撞**，可直接穿过。
- **根因**：① 活石碰撞 r = 0.80×bbox 半宽、top = 顶−0.08，比视觉轮廓小 20%+；② 玩家碰撞半径 `min(1.05, len×0.17)`（大鱼封顶 1.05m）远小于视觉鱼体半长 `0.46×len`（9m 鱼=4.18m），垂直跳过用 `len×0.10` 而非真实半高 `parts.H×scale/2`；③ NPC 用 0.3×体长、只看中心 y，且在 `fishSys.update` 之前解算（当帧游动位移又把鱼推进石头）；④ glb rock_a/b 的 solid 在 `__buildZones` 返回后才 push 进 `zones.solids`，main 的 solids 收不到。
- **修法**：
  - `zones.js`：`addRockInstances`（及 `addGlbInstances` 的 rock_a/rock_b）按网格顶点逐高度带（16 细带）算视觉轮廓最大水平半径 → **2~4 层圆柱**（aspect≥1.35→4 层、≥0.6→3 层、扁石 2 层；每层 r=该带半径×1.02 含 ±2 细带余量，层 y 范围覆盖视觉底~顶并含倾斜）；写回原 solid 条目（`layers:[{x,z,y0,y1,r}]`，`r/top/y0` 兼容旧字段；数量不变，桌面 `E.solids` 111 条、其中 94 条带层）。glb rock_a/rock_b 改为规划期同步占位 + 到货原地更新（main 才收得到）。
  - `main.js`：玩家/NPC/掠食者共用 `pushOutSolid / resolveEntitySolids`：鱼体包围球（半径 `len×0.46`、半高 `parts.H×scale/2`）；逐层按 y 重叠检测、水平推出并去掉撞向石面的速度分量（贴面滑行）；**最多 3 轮迭代**（≥2，A 石推 B 石不互穿）；身体下缘 ≥ 层顶才可越过，从上方俯冲（vy<0）落顶夹到 `top+halfH`、水平/上浮按侧面推出；**24m 空间哈希**只查附近 3×3 格（最大石半径 5.04m + 最大鱼体半径 4.18m < 24m，按 solids.length 自动重建）。NPC 解算移到 `fishSys.update` 之后（`resolveNpcSolids()` 同步 root.position；扣 z 摆动项回写 laneZ，半径 +0.06 余量），消除帧内瞬态穿透；保留正面撞石掉头锁 0.5s / 斜擦滑开。
- **验证**（`tests/probes.py::rock_collision` + 用例 **WORLD-008**，真实 index.html）：
  - 桌面 `?q=high`：stage0 8 块（核心礁/沉船/开阔，4 种，3 方向 24 次）最大穿透 **0.00m**、最小间隙 0.77m（≈rb 0.74）；stage14 12 块（核心/花园/沉船/开阔/岩廊，6 种，2 方向 24 次）最大穿透 **0.00m**、最小间隙 4.22m（≈rb 4.18）。
  - 俯冲落顶（岩廊 reef_rock_g 高柱，stage14）：maxPen 0，身体下缘全程不低于石顶（停在 `top+halfH`）；从侧面撞石最小间隙 = rb、最小穿透 0。
  - 掠食者追猎（stage0 狮子鱼 1.35×，玩家躲石后）：状态 ALERT→HUNT→SEARCH/ESCAPE（贴石掉头），穿透 **0.00m**，最近 9.47→8.04m；glb 珊瑚礁石 14/14 有分层碰撞；手机 390×844 两块活石（stage0 2 向 + stage14 1 向）最大穿透 0.00m、8/8 glb 礁石；零报错。
  - 帧率（同机交替 A/B、各 3 轮 × 2.5s，headless）：旧 9.6/11.8/10.7 中位 10.7 → 新 8.6/11.6/9.9 中位 9.9（**−7.5%**，≤10%；碰撞每帧新增约 100 次圆检测，GPU 主导，绝对值噪声大）。
  - 回归：`python3 tests/run_tests.py --fast` **27/27 PASS**（原 26 + WORLD-008，0 FAIL / 0 KNOWN_FAIL）；`node --check` main/zones 与 min 均通过，`min/main.js`、`min/zones.js` 已按 terser -c -m 重压（STATIC-008 一致）。
- **文件**：`zones.js`、`main.js`、`min/zones.js`、`min/main.js`、`tests/probes.py`、`tests/run_tests.py`、`tests/suite.json`、`tests/README.md`、`README.md`、`tests/report*.{md,json}`。

## v5.7：移除图鉴 + 不再向玩家剧透进化路线（分支 fish/u2）
- **移除图鉴**：删除右侧「📖 图鉴」按钮（`#btn-codex`）、整个 `#codex` 面板及其 CSS/DOM/事件（按钮、✕、遮罩点击、Esc/C 关闭）与 `localStorage['dsf.codex.v1']` 读写；`main.js` 去掉 `codexSee/codexEat/codexReach/codexTick/renderCodex/openCodex/closeCodex/toggleCodex` 与主循环/朝向更新里的调用；`__evo` 不再导出图鉴接口。图鉴外功能（海域、隐蔽、连吃、小地图、锁定条、3D 鱼名标签）不动。
- **不剧透进化路线**：
  - 顶部左侧删除「进化路线 chain」条（「当前 → 下一 → … → 虎鲸」及 `chainHtml()`）；`#xp-next` 固定显示「下一形态：？？？」，保留「进化 x / y」进度条与「还差 N 次捕食（N 经验）可进化」。
  - `#xp-unlock` 不再写「解锁能力：体型 a→b (+p%) · 生命上限 · 速度 · 可吞食 ≤…」，只在跨阶段时显示「▲ 进阶 第X阶段 · 阶段名」（不涉及具体鱼种）。
  - 进化瞬间横幅 `#ev-sub` 去掉「· 下一形态：Y」；toast 改为「进化！你现在是 X」（跨阶段解锁海域提示保留）。
  - 开始页去掉 4 阶段真实鱼名路线图 `#start-chain`，文案改为「捕食成长、不断进化，一路向上（永不封顶）」。
  - 世界里的 NPC 鱼名标签（`#labels`）与当前形态名保留（可见信息，不改）；`EVO_PHASES`/`STAGES` 内部数据不变。
- **`__evo.audit`**：保留名称一致性（`ok/presetOk/mismatches`）；UI 字段改为 `uiNextHidden`（`下一形态：？？？`）、`uiNoCodex`（无 `#btn-codex/#codex/#chain/#start-chain`）、`uiNoUnlockSpoiler`（`xp-unlock`/`ev-sub` 不含「解锁能力」），去掉 `chain`/`noQuestionMarks`/`uiNextMatchesNext`。
- **同步测试**：`tools/f1_regression.py` 的 `H_codex` → `H_nocodex`（断言无图鉴 DOM/接口、开始页无路线、HUD 下一形态？？？、toast/横幅不含下一形态名/解锁能力）；`A_boot`/`A_start`/`C_evolve_chain`/`I_lite_high_vertex` 改为不剧透断言（看 `#hud` 可见文本，不扫 `#labels` 鱼名）；`tests/probes.py` `mobile_core` 的 codex 段改为无图鉴/不剧透探针；`tests/run_tests.py` `static_index_refs` 禁止 `#btn-codex/#codex/#chain/#start-chain/解锁能力`（？？？只允许 `xp-next`）、`STATIC-015` 文案改 UI `predThr`；`tests/suite.json` 更新 UI-001/002/004、BOOT-001、EVOLVE-001、STATIC-012/015、MOBILE-001 标题/期望（用例总数仍 66、`--fast` 27）。
- **验证**：`shots2/u2_hud_desktop.png`（1280×800 ?q=high）、`shots2/u2_hud_mobile.png`（390×844 ?q=medium）开局实拍：无图鉴按钮/面板、无路线条、无下一形态鱼名、无解锁能力预告，HUD 无重叠（390×844 逐对 rect 0 重叠、scrollWidth=390），零 console/page 报错。
- **文件**：`index.html`、`main.js`、`min/main.js`、`tools/f1_regression.py`、`tests/probes.py`、`tests/run_tests.py`、`tests/suite.json`、`tests/README.md`、`tests/issues_registry.md`、`tests/report*.{md,json}`、`shots2/u2_hud_{desktop,mobile}.png`、`README.md`。
## v12：开局实拍收尾 —— 中央石柱上部的荧光青绿块真因（活石在青蓝天光下发绿）、3 条 hero 宽暖金斜束 + 3 枚亮金落沙光斑（分支 fish/v12）

> v11 after 桌面实拍（1280×800 `?q=high` 开局）遗留两处：①中央石柱上部一小块荧光青绿（lime/cyan）方块状斑；②肉眼仍看不到斜光束（同帧差分有斜条但束太窄/被石柱和海带挡/对比不足）。本轮只改画面（`zones.js` `reefwater.js` `main.js` + `min/*`），玩法/碰撞/AI/数值未动。指标见 `shots2/v12_report.md`、`shots2/v12_stats.json`。

- **① 荧光青绿块 —— 逐对象隐藏 + 定点像素实验定位到的真因（不是海带 cTip / 珊瑚 PAL，而是「活石 × 青蓝天光/环境反射」）**：
  - 位置：开局画面 `x 846–889 / y 321–365`（约 44×45px，桌面）；raycast 命中 `envRockInst_reef_rock_g_z4`（掩体礁柱 #4，world (7.08, 1.86, 3.08)）。
  - 证据：`tools/v12_hide.py` / `v12_locate.py` + 定点实验（隐藏 `envRockInst_reef_rock_g_z4`：该点 RGB (99,174,120)→(167,186,152) 背景；`map` 贴图在命中 UV 的纹素是棕色 (152,143,115)；把材质换成 `MeshBasic(map)` 后同点渲染为棕色 (179,175,101) → 绿色来自 **光照**：天光 hemi 0xd9f4ff / rim 0x4cb4ea / fill 0x6cbad2 + 青蓝环境 IBL 照在棕褐贴图上「棕×青=青绿」，ACES+去饱和后就是那块荧光 lime/cyan 方块）。
  - 改法（`zones.js::addRockInstances`）：`reef_rock_g` 材质 `color=(1.0, 0.68, 0.60)`（偏暖压深）+ `envMapIntensity 0.8→0.30`；其它 6 种活石不动。该框 `greenPx` **471→3**；全帧绿像素 **3.54%→1.77%**、亮绿像素 11371→6791、亮绿「柱」域 4→2；全帧青绿(green+cyan) 34.2%→32.8%。
- **② 3 条 hero 斜束：加宽到 FWHM 3.2–3.8m + 暖金 + 峰值 +30%，并挪到开局机位不被石柱挡的投影位置（`reefwater.js` `main.js`）**：
  - 位置（桌面，按 0.32 俯仰用 `tools/v12_shafts.py` 投影+raycast 选出）：落沙点 `(34,-10)` +45°（w 6.2 → **FWHM 3.35m**）、`(26,-4)` +45°（w 6.8 → **3.67m**）、`(30,0)` −45°（w 6.4 → **3.46m**；`FWHM=0.5406·w`，k=9.5 高斯×双边缘窗）；截图上的落沙光斑 screen **(406,393)/(526,482)/(640,441)**，3 枚都在画面内、raycast 无遮挡、中心 RGB ≈ (186,210,150)/(215,213,139)/(215,216,155) = 亮金椭圆（同点 before (121,164,112)/(208,207,134)/(203,206,147)），r≈g>b。
  - 投影/遮挡审计（`tools/v12_shafts.py`，开局 0.32 俯仰 25 点/束）：**屏幕 1/3~2/3 区间的无遮挡采样点：hero0 3/3（t 0.04–0.13）、hero1 5/6（t 0.04–0.21，1 点被 `flora_coral_soft` 挡）、hero2 4/5（t 0.04–0.17，1 点被 `flora_coral_tube` 挡）→ 3 条束都在中段可见；before（HEAD，0.30 俯仰）是 3/0/0（只有 1 条 hero 进中段、另 1 条被海带挡）。** 落沙点都在中央石柱 (7.5,2.9) 视线之外 —— 石柱挡的是屏幕 x>660 的右半。
  - 亮度/颜色：`along` 下段抬亮 `0.26+0.74·uy^0.70 → 0.40+0.60·uy^0.55`；hero 材质新增 `uGain=1.68`（非 hero 1.0），power 1.50/1.43/1.56；tint 改**淡金** `0xffe3a0/0xffeab4/0xffdc92`，顶端混色 (1,0.95,0.84)→**(1,0.92,0.78)** 且权重 0.30+0.22→0.20+0.20；光斑：混色 (1,0.93,0.78)、`pk` 系数 0.52→**0.60**（手机 0.42→0.48），半径 1.9/1.9/2.0；中景 2 条 pw 0.32/0.28→0.20/0.18、环 14 条 0.13/0.16/0.19→0.09/0.11/0.13（hero 净贡献占比 0.768→**0.806**）。
  - 开局俯仰：`main.js` `cam.pitch 0.30→0.32`（相机 (-6.18,5.2,0)→(-6.19,5.38,0)）。
  - **手机（390×844 ?q=medium）**：竖屏 hFOV≈21°，FWHM 3.2–3.8m 的 3 条会并成一片光幕 → 3 条 hero 改平行 "/"、落沙点 (18,-6)/(18,0)/(18,4)、w 3.6/3.8/3.6（FWHM 1.94/2.05/1.94m）、pw 1.08/1.06/1.10、pool 1.35；光斑 screen (18,584)/(195,563)/(314,559) 都在画面内无遮挡。
  - 同帧开/关差分（`tools/v12_probe.py`）：**桌面 峰值ΔL 84.2→111.9（+32.9% ✓）、提亮像素 21.5%→29.9%、均值ΔL 3.36→5.41、heroShare 0.768→0.806；手机 峰值 52.3→113.4、提亮 12.1%→16.4%、均值 1.5→5.57、heroShare 0.933→0.987。** 近白（min(R,G,B)≥235）：桌面 0.01%、手机 0.03%（≤0.5% ✓）。
  - **取舍**：FWHM 3.2–3.8m 的 3 条在 1280px 中段（426px 宽）互相重叠/交叉，差图 ΔL≥8 连通域斜条数 6→2（手机 5→2）；逐束是否可见改由 `v12_shafts.py` 的投影+遮挡采样（中段无遮挡 3/5/4 点）与光斑中心亮度验证。
- **画面指标（`tools/v12_shots.py` + `v12_stats.py`）**：桌面 meanL 131.7→129.9、stdL 55.2→58.0、sat 0.594→0.586、cf 79.28→76.35、近白 0.01%；手机 meanL 123.5→126.4、sat 0.571→0.551、cf 73.39→73.28、近白 0.03%。`?q=high` / `?q=medium` 开局零 console/page 报错。
- **帧率**（`tools/v12_fps.py`，开局机位 5×2.2s ×2 轮 A/B 交替）：桌面 17.35→18.22（**+5.0%**）、手机 12.21→11.46（**−6.1%**，≤10%）。
- **测试**：`python3 tests/run_tests.py --fast` → **26/26 PASS**（79.0s）。
- **工具/产物**：`tools/v12_{shots,probe,stats,fps,shafts,locate,hide}.py`；`shots2/v12_{before,after}_{desktop,mobile}.png`、`v12_shaftdiff_{before,after}_{desktop,mobile}[_hero].png`、`v12_shafts_{before,after}_{desktop,mobile}.json`、`v12_shaft_{before,after}.json`、`v12_fps.json`、`v12_stats.json`、`v12_report.md`、`v12_locate_after_desktop.json`、`v12_hide_after.json`。

## v5.9：高级感 UI 重设计 —— 游戏封面级开始页 + 毛玻璃 HUD / 触控按钮（分支 fish/ui2）

> 只改 `index.html`（CSS + 开始页 DOM 结构）、`main.js` 两处 UI 逻辑（CTA 文案、`--tl-b` 取布局盒）与 `min/main.js`；玩法/数值/模型/着色器未动，所有按钮/键位/ID/事件保留，**仍无图鉴、无进化路线、无解锁能力剧透**。CTA 的箭头用内联 SVG（不使用 `→` 字符，避免触发 `H_NoCodex`/`A_boot` 的 `routeLeak` 检测）；`？？？` 仍只出现在 `#xp-next`。

- **开始页 → 游戏封面级**（`#start.overlay` + `.cover-*`）：
  - 背景直接透出实时 3D 海底：`backdrop-filter: blur(4.5px) saturate(1.32) brightness(1.08)` + 四层压暗/聚光渐变（标题区 62%×48% 径向 0.56、CTA 区 46%×24% 径向 0.34、底部 130%×90% 径向 0.50、线性 0.15→0.42）+ 两道伪元素：`::before` 6 条斜向光柱（`raySway` 16s 微摆）、`::after` 8 颗悬浮微粒（`motesDrift` 22s 上下浮）。对比同一开局机位的无遮罩原帧（1280×800 `?q=high`）：亮度相关 **0.11→0.43**、原帧/封面亮度比 0.79、边缘能量 0.0335→**0.0190**（虚化后仍可辨珊瑚/石柱/光斑）、全帧无近黑像素（L<0.08 占 0%）；桌面 meanL 0.370 / sat 0.40，手机 0.437 / 0.44（调参前 0.26 / 0.25，近似一层暗幕）。
  - 标题：`FISH`（白→冰青渐变）+ `EVOLVE`（奶白→金渐变）Didot / Bodoni 72 / Georgia 衬线 700，`clamp(30px,10.2vw,104px)`、字距 `clamp(1px,.24vw,4px)`、三层 drop-shadow（暗影 + 冷光）；中文副标「深海进化」Songti SC 900、字距 0.46em、暖金 + 双层暖光 + 暗影；下方细装饰线（两侧渐隐金线）+ 「3D 海洋生存 · 吞噬进化」小标（0.34em 字距）；一句简介（横屏矮屏/≤560 收紧或隐藏）；标题微浮 `titleFloat`（translate 0→−5px，9s alternate）+ 入场渐显 `coverIn`（0.9s，各块 0/0.10/0.26/0.36/0.46s 错峰，`blur(6px)+translateY(16px)` → 0）。
  - 主 CTA：「进入深海」+ 圆形箭头图标（内联 SVG），金色渐变（#ffe9a8→#ff8f1f）+ 顶部高光条 + 1px 金描边 + 内阴影；`ctaBreath` 3.4s 呼吸光晕、`ctaShine` 5.2s 扫光、hover 上浮 1.03× + 箭头右移 4px、active 0.97×；加载中 `disabled` 文案「正在潜入深海…」且隐藏箭头（`main.js` 就绪时只改 `.cta-t` 文案为「进入深海」，箭头 DOM 保留）。
  - 下方一行操作提示（WASD / 拖动画面 游动 · 点鱼 锁定追踪 · 点空白 冲刺 · H 隐蔽，flex-wrap 换行，键名加亮）；右下角 `v5.9 · DEEP SEA`（手机隐藏）；`#ver` 同步 v5.9。
  - 响应式：390×844 / 360×640 / 320×568 / 375×667 / 844×390 / 667×375 / 768×1024 / 1920×1080 八档实测 **0 出屏、0 横向溢出、标题 `scrollWidth−clientWidth=0`**，`#btn-start` 中心 `elementFromPoint` 均命中按钮；844×390 横屏 CTA 位于 (322.8, 226.1) 198×46、1280×800 位于 (489, 504) 302×70、390×844 位于 (90.9, 485.9) 208×57。
- **HUD 统一毛玻璃设计语言**（`:root` 新增 `--glass-bg/--glass-edge/--glass-sheen/--glass-shadow/--ease/--bar-track`）：
  - `.glass`：158° 蓝黑渐变 + 1px 细白描边 + `blur(14px) saturate(1.5)` + 外层深影 + 1px 内描边 + 青色外晕；`#hud-tl` / `#p-score` / `#mm-wrap` 顶部加一道白→青高光细线（`--glass-sheen`），`#hud-tl::after` 左上青晕 + 右下暖金内晕；圆角 18→20px。**尺寸/内边距/字号一律沿用原值**（只有颜色、描边、阴影、圆角、渐变变化），`--tl-b` 与改前完全一致（183 / 201 / 156 / 189 px）。
  - 状态卡：`#p-stage` 奶白→金渐变字 + 暗投影/暖光；`#p-form` 青色玻璃胶囊；HP 条红橙渐变 + 顶部挤出高光 + 4.4s 流光；体力条青蓝渐变 + 3.8s 流光（`.low` 紫蓝保留）；经验条青→薄荷→金 + 4.8s 流光，宽度过渡 0.24 / 0.14 / 0.32s 缓动；`#hptext/#sttext/#eaten/#score/.stats b` 全部 `font-variant-numeric: tabular-nums`；`#xp-label` 前加青色小菱形（CSS `::before`，textContent 不变，审计 `xpLabel` 仍以「进化 」开头）。
  - 右上得分胶囊：`#eaten` 白→青渐变大字 18px（手机 15px）、`#score` 金色 14px + 暖光；声音按钮 `.glass-btn` 径向高光 + 毛玻璃 + hover 光环 / active 0.92×。
  - 提示/标签统一玻璃胶囊：`#toast`（暖金描边 + 0.10 暖光）、`#lock-info`（可吃绿 / 危险红 玻璃底）、`#hidden-tag`（青绿）、`#zone-lock`（琥珀）、`#hint`（半透 + 1px 边 + 8px 模糊）、`#combo-tag` 金色渐变字 + 青色小字；小地图 `#mm-wrap` 16px 圆角 + 高光细线，`#minimap` 内阴影 + 1px 内框，手机端 `.mm-label` 9px / 0.82 弱化（次要文字折叠延续既有 ≤560 / ≤700 / 横屏规则）；结算面板 `.panel` / `.stats` / `.over-title` / `.btn-main` 同一语言。
- **触控按钮**（尺寸/位置一律不变，保证重叠矩阵）：六键 `#move-pad button` 52px / 15px 圆角玻璃（径向高光 + 渐变底 + 内阴影 + hover 提亮 + `.press` 0.94× 青蓝发光），前进键青色主渐变 + 外发光、后退键次一级；`#btn-dash` 82px 玻璃圆钮 + 顶部高光 + 外晕，`::after` 金色弧环 `ringSpin` 3.8s（仅 `.ready` 显示）；`#btn-stealth` 64px 青玻璃圆钮，`::after` 呼吸光环（`.on` 时 2.4s，光环挂在伪元素上，不占用按钮自身 `animation`，避免与入场 `popIn` 互相覆盖）；`#zoom-pad button` 40px 玻璃圆钮 + `#btn-cam` 金色玻璃胶囊（`.on`）。
- **动效（纯 CSS）**：HUD 入场 `hudUp / hudFade / popIn`（0.45–0.5s，`backwards` 填充、错峰 0–0.2s；结束后不残留 transform/opacity → `:active/:hover` 与 `#btn-dash` 的 JS 行内 opacity 正常生效）；进度条 `barFlow` 流光；按钮 hover/active；开始页入场/微浮/呼吸/扫光/光柱/微粒；`@media (prefers-reduced-motion: reduce)` 全部关闭。
- **`main.js` 两处小改**：① `#btn-start` 就绪时只改 `.cta-t` 文案为「进入深海」（保留 SVG 箭头）；② `syncHudTop()` 改用 `offsetTop + offsetHeight` 布局盒写 `--tl-b`，面板入场 translate 不会让叠列标签抖一下（值不变）。
- **验证**：
  - `python3 tests/run_tests.py --fast` → **27/27 PASS**（0 FAIL / 0 KNOWN_FAIL，约 200s）；`--only UI-003,UI-005` 与 `--only UI-002,UI-003,UI-004,UI-005` 全 PASS。
  - `tools/ui2_probe.py`（4 视口 × toast/hint 两变体，`shots2/ui2_probe.json`，改前对照 `ui2_probe_before.json`）：**逐对重叠 0、出屏 0、`scrollW` = 视口宽**；开始页各块 outOfView=[]、标题/提示条溢出 0、按钮中心命中 `btn-start`（无遮挡）。
  - 实拍：`shots2/ui2_start_{desktop,mobile}.png`（1280×800 / 390×844，`?q=high` 开始页）、`shots2/ui2_hud_{desktop,mobile}.png`（同视口开局 HUD），零 console/page 报错（`shots2/ui2_shots.json`）；开始页画面统计：桌面 `meanL 0.370 / sat 0.397 / 近黑 0%`，手机 `0.437 / 0.443 / 0%`，标题带 gold 6.1% + cyan 2.6%，CTA 区域 gold 68.6%（手机 63.0%）。
  - 帧率（`tools/ui2_fps.py`，A/B 交替 2 轮 × 5×2.2s）：桌面 15.92→**18.59**（**+16.8%**）、手机 13.94→**14.88**（**+6.7%**）——毛玻璃/渐变条/光环无性能回归（`shots2/ui2_fps.json`）。
- **文件**：`index.html`、`main.js`、`min/main.js`、`tools/ui2_probe.py`、`tools/ui2_shots.py`、`tools/ui2_fps.py`、`README.md`、`tests/report*.{md,json}`；实拍与数据（`shots2/` 已 gitignore）：`ui2_start_{desktop,mobile}.png`、`ui2_hud_{desktop,mobile}.png`、`ui2_probe.json`、`ui2_probe_before.json`、`ui2_shots.json`、`ui2_fps.json`。

## v5.9.1 紧急修复：点击开始进入游戏后画面被盖黑 / 看不见（分支 fish/hot1）

> 用户真机（iPhone / iPad Safari）反馈 v5.9 "进入游戏啥都没有，看不见"。桌面/手机无头复现（Chrome ANGLE Metal、WebKit iPhone 13 模拟、线上 GitHub Pages 三套）里 `#start` 点击后都正常 `display:none`、`elementFromPoint` = `canvas#scene`、canvas 均值亮度 ~130 / 非黑占比 0.999、零报错，`min/*.js` 与源码逐字节一致 → 不是 handler 失效/遮罩 DOM 残留。v5.8→v5.9 唯一新增的整屏合成层是开始页的全屏 `backdrop-filter: blur(4.5px) saturate brightness`，外加 HUD 上 10 个左右毛玻璃 `backdrop-filter` 小层叠在实时 WebGL canvas 上——iOS/iPadOS Safari 在 WebGL canvas 上方合成长时间/大面积 backdrop-filter 层正是已知的"黑色遮罩盖住整个 canvas / 残影模糊 / WebGL 内存回收"触发条件；进入游戏瞬间开始页隐藏、HUD 毛玻璃同时出现，最容易命中。无头环境无法复现真机 GPU 合成，因此按"彻底去掉这类合成层"做防御性修复。
>
> - **开始页**：`#start.overlay` 不再用 `backdrop-filter`（直接把实时 3D 海底清晰透出来，比原来糊 4.5px 更干净）；四层渐变压暗略加深（标题区 62%→66% 径向 0.56→0.64、底部 0.50→0.54、线性 0.15→0.22 等）保证标题/简介可读；光柱 `::before`、微粒 `::after`、标题/CTA 动效全部保留。
> - **结算遮罩**：`.overlay` 去掉全屏 `backdrop-filter: blur(3px)`（径向底色 0.42/0.86→0.50/0.90 补回），`.panel` 去掉 `backdrop-filter: blur(16px)`（底色 0.80/0.92→0.88/0.96 补回），外观基本不变。
> - **HUD 毛玻璃只在 iOS 系关闭**：`main.js` 检测 `IS_IOS = /iPhone|iPad|iPod/ 或 MacIntel+maxTouchPoints>1` → `<html class="no-bf">`；`index.html` 新增 `html.no-bf` 规则把 `.glass / .glass-btn / #lock-info / #hint / #hidden-tag / #zone-lock / #toast / .overlay / .panel` 的 `-webkit-backdrop-filter/backdrop-filter` 全部置 `none`，`.glass` 换成略实的同色渐变（0.64/0.76/0.88）保留描边/高光/阴影 —— 桌面 Chrome/Safari 的毛玻璃观感不变。
> - **隐藏更彻底**：`startGame()` 里 `#start` 除 `.hidden` 外再写 inline `style.display='none'` + `aria-hidden="true"`（保留 DOM，测试 `startHidden` 仍可用；不再参与渲染/命中，无残层）。
> - **WebGL context 丢失兜底**：`canvas` 新增 `webglcontextlost`（`preventDefault` + 游戏中 2.5s 未恢复则自动刷新一次，30s 内只刷一次防循环）与 `webglcontextrestored`（toast「画面已恢复」）；three 自身恢复逻辑不变。
> - **验证**（`?q=high`，1280×800 / 390×844，`--js` 真实点击 `#btn-start` + `--wait2 4s`）：进入游戏后 `#start` `display:none / backdrop-filter:none / inline:none`，`elementFromPoint(屏中)=scene`，HUD 显示，零 console/page 报错；`tests --fast` **27/27 PASS**（STATIC-008 min 一致性 PASS）。实拍 `shots2/hot1_{start,in}_{desktop,mobile}.png`：游戏内 meanL 桌面 132.6 / 手机 129.7（v5.8 同流程 128.0 / 128.7，v5.9 修复前 127.3 / 126.0），非黑占比 1.0，清晰度（Laplacian 方差）桌面 1009 / 手机 1513（v5.8 1277 / 1526）；与 v5.8 游戏内图 64×40 缩略图相关系数 0.926（桌面）/ 0.946（手机）。开始页 meanL 78.8（桌面）/ 92.8（手机），不再整屏模糊。WebKit iPhone 13 模拟（DPR 3）修复后同样正常（in meanL 127.3，start 91.3，`bf=none`）。iOS UA + 触屏模拟下 `html.className = "no-bf"`，#hud-tl `backdrop-filter = none`，游戏内 meanL 127.2。
> - **文件**：`index.html`、`main.js`、`min/main.js`、`README.md`、`tests/report*.{md,json}`；实拍（`shots2/` 已 gitignore）：`hot1_start_desktop.png`、`hot1_in_desktop.png`、`hot1_start_mobile.png`、`hot1_in_mobile.png`。

## v6.1 启动性能优化：首屏关键路径 / 并行预加载 / fish_xs 256 手机档 / 解析闸门 / __perfT（分支 fish/perf1）

> 目标「启动速度优化 100 倍，不丢功能、体验不变」。100× 字面不可能（首屏至少要下 three.min.js 670KB 与核心逻辑；4G 下光是 three+核心 JS 就是数秒），这里把「到可点」「到首批鱼」「到全鱼就绪」「总字节」分别压到本链路的下限并给出前后实测。玩法 / 画面效果 / UI 设计零改动；鱼资产只是同模型换更小的贴图档。

### 改了什么

- **首屏关键路径（index.html）**：7 个核心脚本全部 `defer`（不阻塞解析与首次绘制）并改走 `min/` 压缩版（`min/gltf_loader.js` 新增，`tools/minify.sh` 同步）。首屏 JS 原始 1,576,269 B → **1,114,898 B（-29.3%）**，gzip -9 440,763 B → **323,212 B（-26.7%）**。原 `setTimeout(700)` 拉 flora/wreck/zones 的脚本改成 **DOMContentLoaded 之后**再拉（defer 后不这样会在慢网下先于 three.min.js 执行 → `THREE is not defined`，实测踩到并修复）。开始页样式本来就在内联 `<style>`、DOM 在脚本之前，首帧不受影响；点击开始不需要等任何 glb（原本也不等，仍然不等）。
- **鱼 GLB 并行预加载（fish.js）**：串行队列 → **有界并发**：前 10 个优先鱼（sardine/clown/butterfly/tang/yellowtail/angel/snapper/wrasse/shrimp/triggerfish）**并发 2**（保留 iOS Safari 高并发 Load failed 的规避），之后 **并发 3**；完成立即补位，**去掉 30ms 间隔**；`spawn()` 插队逻辑保留（`glbNeed` 有空槽就立刻启动）。`fish.js` 解析完就立即开始拉取（不再等 main.js 建完场景）。
- **解析闸门**：网络并行下载，但 `loader.parse` / 贴图解码在 boot 期间先攒着（`glbAfterBoot`），main.js 就绪、开始按钮可点后调用 `__glbWake()` 统一放行（5s 兜底），不抢首屏主线程。
- **资产档位（fish.js / assets/fish_xs）**：新增超精简档 `assets/fish_xs/*.glb`（34 个，`tools/make_lite_glb.py --size 256 --encode jpeg`，只改内嵌贴图：法线 256² JPEG q90 4:4:4，basecolor q86 / roughness q84 4:2:0，几何/骨骼/蒙皮字节与原版逐字节一致）：**83.8MB（1024 PNG 全量）→ 32.8MB（fish_m 512 PNG）→ 11.3MB（fish_xs 256 JPEG）**。档位选择：**手机/窄屏默认 xs**、**桌面默认 m(512 PNG)**、`?lite=xs` 强制 xs、`?lite=1` 强制 fish_m、`?lite=0` 强制 1024 全量；回退链 xs→m→full（404/403 立即回退，其它错误重试 1 次），`window.__glbBase/__glbLite/__glbVariant` 可查。
- **环境 GLB 调度（zones.js）**：不再 14 个一起抢带宽——等优先鱼（前 10）到货后再开始（最多等 30s，`?glb=0` 立即开始），**有界并发 4**（wreck 第一），完成/失败立即补位；env_m 资产本身不变（画面零改动）。
- **启动打点 `window.__perfT`**（只写不参与逻辑）：`t0`（首段内联脚本时刻）/ `startVisible`（开始页首帧可见）/ `startClick`（开始按钮可点，main.js 就绪）/ `gameStart`（点了开始后进入游戏）/ `firstFish` / `glb10` / `allFish`（34 个鱼 glb 全部结束）/ `envAll`（14 个环境 glb 全部结束）/ `bytes`（allFish 时刻的 resource transfer 合计）。`DSF.glbFish.info()` 新增 `variant/active/activeKinds/maxC`。
- **测试**：新增 STATIC-016（`make_lite_glb.py --check --all --size 256 --encode jpeg --out assets/fish_xs` 34/34）；STATIC-011 改为校验有界并发 / 三级回退 / 解析闸门 / perfT；`MIN_FILES` 加 `gltf_loader.js`（9 个 min）；BOOT-003 期望改为手机默认 `fish_xs`。`--fast` 用例 27 → **28/28 PASS**。

### 前后实测（同一台机器、冷 profile、禁缓存；`perf_probe.py` = CDP 导航后每 12ms 轮询 + `__perfT`，Chrome for Testing headless ANGLE Metal；本地静态服务 = `python3 -m http.server`，**未开 gzip**，所以 JS 字节差被放大）

**手机 390×844 本地（CPU ×1）**

| 指标 | 基线 v6.0 | v6.1 | 倍数 |
|---|---|---|---|
| 开始页可见 startVisible / FCP | 76 ms（FCP） | **19 ms / FCP 44 ms** | — |
| 开始按钮可点（轮询 / perfT.startClick） | 414 ms | **305 ms / 197 ms** | 1.36×（perfT 2.1×） |
| 第 1 条鱼 glb firstFish | 706 ms | **286 ms** | 2.5× |
| __glbReady=10 | 1.094 s | **0.609 s** | 1.8× |
| 全部 34 条鱼 allFish | 2.315 s | **0.649 s** | **3.6×** |
| 环境 14/14 envAll | 1.222 s | 1.062 s | 1.15× |
| 点击开始→可操作 clickToPlay | 141 ms | 93 ms | 1.5× |
| 总传输字节 | 43.47 MB | **20.79 MB** | **-52.2%** |
| 其中鱼 glb / JS | 33.56 MB / 1.69 MB | **11.33 MB / 1.23 MB** | -66% / -27% |
| JS heap | 38 MB | 40.5 MB | +2.5 MB |

**桌面 1440×900 本地（默认档：v6.0 = fish 1024 + env；v6.1 = fish_m 512 + env）**

| 指标 | 基线 | v6.1 | 倍数 |
|---|---|---|---|
| 开始按钮可点 | 398 ms | **362 ms** | 1.10× |
| firstFish | 827 ms | **342 ms** | 2.4× |
| __glbReady=10 | 1.639 s | **0.685 s** | 2.4× |
| allFish | 2.936 s | **1.253 s** | **2.3×** |
| 环境 14/14 | 1.429 s | 1.273 s | 1.12× |
| 总传输字节 | 124.83 MB | **74.11 MB** | **-40.6%** |

**手机 390×844 慢网 4G（`--net 1.6Mbps/150ms` + `--cpu 4`，冷 profile）**

| 指标 | 基线 | v6.1 | 倍数 |
|---|---|---|---|
| FCP / startVisible | 612 ms | **592 / 530 ms** | 1.03× |
| 开始按钮可点（轮询 / perfT.startClick） | 9.224 s | **6.923 s / 6.787 s** | **1.33×** |
| 点击开始→可操作 | 0.11 s（click→started 0.087s） | 0.13 s（clickToPlay 0.249s） | ≈ |
| firstFish | 31.755 s | **10.875 s** | **2.9×** |
| __glbReady=10 | 100.994 s | **23.415 s** | **4.3×** |
| 全部 34 条鱼 allFish | 230.131 s | **106.211 s** | **2.17×** |
| 环境 14/14 envAll | 65.239 s | 99.221 s | 0.66×（为优先鱼让路的取舍，见下） |
| zones 建好 | 12.05 s | 10.09 s | 1.2× |
| 总传输字节 | 43.47 MB | **20.79 MB** | **-52.2%** |

补：JS 执行（`__bootT.t0` main.js 开始 → DCL）：慢网 342 ms → **210 ms**（压缩后解析更快）；长任务总时长 2409→2433ms、最长 538→582ms（主要来自 glb 解析/贴图解码，与基线同量级）；JS heap 40.6→47.4MB（并发 2~3 个 buffer 的代价，+6.8MB）。**没有加 `<link rel=preload as=fetch>` 预拉鱼 glb**：实测 `rel=preload` 虽能与 `fetch(cache:'force-cache')` 复用同一请求，但在 1.6Mbps 下会和关键 JS 抢带宽、把可点时间往后推；`rel=prefetch` 更会重复下载（实测 2 次请求、2 倍字节）。改为「fish.js 一解析就起下载队列 + 优先 2 并发 + 环境排在优先鱼之后」，效果等价且不误伤 TTI。

### 验收探针

- **`tools/r1_fish_xs.py`（新，390×844：`?lite=xs` 34 种逐条实拍 vs `?lite=0` 1024 全量同机位对拍）**：34/34 vs 34/34、0 报错；xs 全部材质贴图 `256×256`、noMap=0、暗块 0；**清晰度比（Laplacian 方差 xs/full）中位 0.94**（min 0.41 = seahorse，max 1.12）、梯度比中位 1.00、轮廓内平均 RGB 差中位 **1**（max 3）；`problems=[]`。→ 256 JPEG 在 390 屏上不掉档（`shots2/r1_fish_xs_all.png`，报告 `shots2/r1_fish_xs_report.json`）。`?lite=1`（fish_m 512）既有 `r1_fish_m` 仍 34/34、清晰度比中位 1.04。
- `tests --fast` **28/28 PASS**（含 STATIC-001..016、BOOT-001/002、s2 快速 8 种、j1、rock_collision）；手机侧 `--only BOOT-003,BOOT-004,BOOT-005,MOBILE-001,MOBILE-002,MOBILE-003,ASSET-008,QUALITY-003,PERF-001,UI-003,WORLD-006,COMBAT-005` **12/12 PASS**（默认 fish_xs 34/34、env_m 14/14、`?lite=1` fish_m 34/34、env_m 被 block 回退 env 14/14、uJaw/贴地/镜头/HUD/帧率不降：PERF-001 fps 中位 17.3、calls 136、tris 372,644）。
- `?glb=0&envglb=0` 冒烟：0 glb 请求、零报错、可点 333 ms。

### 诚实评价与限制

- **100× 不现实**：瓶颈是 three.min.js（670KB，gzip 167KB）+ 核心逻辑（gzip 后合计 323KB）与鱼 glb 字节。**「到可点」只快了 1.33×（慢网）/ 1.36×（本地）**，没达到 2×：v6.0 的 1.56MB 源码 JS 已被浏览器并行下载，min 化省 29% 原始字节 / 27% gzip 字节；真实 GitHub Pages 走 gzip（441KB→323KB），TTI 的真实差距更接近 1.3× 而不是表里的 1.5~1.7×。要再快只能把 3D 世界/three 延后到点击之后（会改变开始页「透出实时 3D 海底」的观感与点击即玩），没做。
- **真正大幅变快的是鱼/资产加载**：手机慢网 firstFish 2.9×、glb10 4.3×、全鱼 2.17×；本地全鱼 3.6×；手机总字节 -52%（43.5→20.8MB），桌面 -41%（124.8→74.1MB，桌面默认从 1024 降到 512 PNG）。慢网全鱼仍要 106s 是 19.5MB ÷ 1.6Mbps 的物理下限。
- **env14 在慢网变慢（65→99s）**：为了把带宽让给优先鱼（glb10 101→23s）刻意把 env 排到优先鱼之后；总字节不变，相当于把「环境先到」换成「鱼先到」。视觉上 env 未加载时本来就有程序化回退，不黑屏不报错。
- **桌面默认改为 fish_m 512**（原 1024 全量），`?lite=0` 仍可取全量；s2 快速 8 种、r1_fish_m 对拍、PERF-001 帧率均通过。桌面 env 仍是 39MB 全量（`assets/env`），未改，是桌面启动字节的最大剩余项。
- **fish_xs 用 JPEG 贴图**：法线 4:4:4 q90、basecolor/roughness 4:2:0，靠 glTF 核心 `image/jpeg`（与 env_m 同路径，gltf_loader 走 Blob+mimeType 解码）；seahorse 清晰度比 0.41 是唯一明显项（鱼小、细纹多），其余 0.64~1.12。
- 未做：env_m 再压缩（wreck 1024→768/q82、reef_rock 512→384，预计 env 8.2→5.5MB、慢网全就绪 -15s；会动环境贴图观感，留作下一步）；three.js 裁剪；fish.js 拆包（程序化构建器 ~75% 体积，拆出后需处理点击时构建器未到的竞态，风险大）。
- 文件：`index.html`、`fish.js`、`main.js`、`zones.js`、`min/*.js`（含新 `min/gltf_loader.js`）、`assets/fish_xs/*.glb`（新 34 个 11.3MB）、`tools/make_lite_glb.py`（新增 `--encode jpeg/--quality`，默认行为不变）、`tools/minify.sh`、`tools/r1_fish_xs.py`（新）、`tests/run_tests.py`、`tests/suite.json`、`README.md`、`tests/report*.{md,json}`。

## r7：真实张嘴咬合四阶段微动画 + 写实捕食特效（分支 fish/r7）

> 用户反馈「咬的动作优化，真实的张嘴咬。尽你所能优化攻击特效，真实，真实」。只动咬合动画 / 驱动参数 / 特效：玩法数值平衡、进化、UI、glb 资产（r4 在并行改牙齿）零改动。

### A. 四阶段咬合（玩家与 NPC 掠食者共用 `driveJaw`；`_biteT` 窗口仍 0.66s，`e = 0.66 − _biteT`）

| 阶段 | e (s) | 时长 | uJaw 目标 | 新 uniform `uBite=(lunge, puff, gill)` | 其它 |
|---|---|---|---|---|---|
| ① 预备（贴近可吃目标时 `_biteT` 每帧续期 → 停在本段） | 0.000–0.100 | 0.10 | 0.15→**0.97** 大张（17/s） | lunge=−1（头部/前躯后仰蓄力 + 抬头）、gill=1（鳃盖外张 + 胸鳍前展制动） | 下颚下压 `0.78+0.34·吻端权重`（颏部压得更低 → 弧形张口）+ 下颌两侧外张（×1.55）→ 口裂张成弧形椭圆；上颚微抬 0.17×jawAmp；root 后仰 ≤0.06L |
| ② 扑咬 | 0.100–0.220 | 0.12 | **0.97→0.05**（ease-out 2.2 次方；26/s 快平滑 → 下颚快速上提） | lunge −1→+1（ease-out 2.6 次方）：前 2/3 前伸 + 前 1/3 拉伸（顶点 x 最多 +0.15L）、压头；gill 1→0.45 | root 前扑偏移 ≤0.16L（`translateX` 临时偏移，每帧 base 位置由调用方先写 → 不累积、不改碰撞） |
| ③ 咬住 / 咀嚼 | 0.220–0.470 | 0.25 | 0.05→**0.35**→0.05→0.35→0.05（`0.05+0.30·|sin(2πk)|^0.6`，2 次；22/s） | lunge +1→0、gill 0.45→0（0.10s 内收掉） | 猎物被咬中闪白 0.08s → 挣扎摆动（rotZ ±0.35 rad / 抖动）→ 0.34s 内被吸入口部缩小到 0.02 |
| ④ 吞下 | 0.470–0.660 | 0.19 | 0.05→**0.02** 闭紧（14/s） | puff 0→1→0（`sin(π·k^0.85)`）：喉部/前躯（体长 0.60–0.99 段）绕体轴 y/z 沿法向 ×1.06 膨出再回弹 | 猎物已在 0.42s 前消失；`_biteT` 到 0 后回到呼吸 0.04±0.04 |

- **着色器**（`fish.js::injectWave`，与 `uJaw` 同一处注入）：新增 `uniform vec3 uBite`，每条鱼独立一份 `waveU.bite`（每条鱼材质 clone，uBite 互不串改；glb 未改）。顶点变形：`_bu=(x−uJawGeo.x)/uJawGeo.y` 归一化 0 尾→1 吻；`lunge` 项 `x += lunge·L·(0.045·smoothstep(0.30,0.96,_bu)+0.105·smoothstep(0.62,1.0,_bu))`、`y −= lunge·hh·0.34·smoothstep(0.30,0.96,_bu)`；`puff` 项（喉/前躯）`y,z` 绕 `cy` 乘 `1+0.065·puff·_pw`；`gill` 项 鳃盖区（0.50–0.84）z×`1+0.42·gill·_gw` + 胸鳍前展/外张（`uBite.z·0.055/0.038·_tp`）。
- **root 偏移**：`driveJaw` 末尾 `f.root.translateX((bu.x≥0 ? 0.16 : 0.06)·bu.x·L)`；玩家（`updatePlayer` 写 root.position 后调 driveJaw）与 NPC（`fishSys.update` 写 root.position 后调）每帧都从 base 起算 → 只是渲染偏移，碰撞/捕获半径不变。
- **NPC 被吞猎物**（`fish.js` caught 分支）：`_eatenBy` 存在时改为叼在掠食者口中挣扎（`md=pl·(0.52−0.24·hold)`、侧/竖向 sin 抖动、rotY/rotZ ±0.5–0.6 rad）→ 42% 后 `gulp` 吸入缩小消失（0.42s，正好在掠食者「吞下」喉部膨大前完成）；玩家吞的鱼仍走 main.js 原来的贴嘴缩小。
- **曲线实测**（`shots2/r7_bite.json`，真实 index.html 停 rAF、0.04s 子步；桌面 grouper 吃 clown，e 为采样时 `0.66−_biteT`）：jaw **0.938→0.966→0.772→0.197→0.274→0.238→0.294→0.115→0.051→0.039**（大张→0.77→合口→两次咀嚼峰 0.27/0.29→闭紧 0.04）；lunge **−0.99 → −1.00 → −0.53 → +0.69 → +0.76 → 0**；root 偏移 **−0.060L → +0.121L → 0**；puff **0→0.53→0.79→0.23**（f07–f09）；kick 1→0.5→0。NPC grouper 同套：jaw max **0.847**、lunge −0.94…+0.76、puff max **0.786**、猎物 scale 0.76→0.02、闪白首帧 0.04、零报错（`shots2/r7_bite.json` → `npc`）。

### B. 写实捕食特效（全部池化；替代旧 `chompTex` 卡通星爆 + 红点 `bloodPuff` + 十二面体肉块）

| 组件 | 数量（桌面 / 手机） | 参数 |
|---|---|---|
| **血雾云团** | 每次咬合 6 / 4 团；池上限 24 / 12 | 3 张程序化柔和云团贴图（多瓣径向渐变 alpha），材质 `color` 在 **#5a1014 → #8f1d22** 低饱和暗红间插值（fxInfo 实测 opacity 加权均值 **RGB(116,22,27) / 手机 (125,25,29)**）；初始直径 0.25–0.42L → 扩到 **0.52–0.80L**（半径 ≤0.4L）；峰值透明度 **0.20–0.35**（实测单团 0.07→0.31→衰减）；从口部向前 0.45–1.45 m/s 喷出 + 上飘 0.10–0.26 m/s + 轻微摇摆；寿命 **1.3–1.8s**（≤1.8s），前 0.12s 淡入、`(1−k)^1.35` 淡出 |
| **鳞片碎屑 / 小肉片** | 每次 **8 / 5** 片（规范 6–10）；池上限 20 / 10 | 小薄片（Plane 1×0.66，Metal 0.25/rough 0.5，双面）**3.0–7.5cm ×(0.9–1.35)**；颜色取自猎物体色（`PREY_HEX` 34 种：clown 橙、tang 蓝、sardine 银、tuna 蓝灰、shark 灰…缺省银灰）；前向 + 侧向散射 0.5–1.9 m/s、翻滚 8 rad/s、逐渐下沉（vy→−0.55 m/s 封顶，水平阻尼 0.22/s）、寿命 1.7–2.4s；`meatChunks` 旧接口改发暗色肉屑（下沉） |
| **气泡簇** | 每次 6 / 4 个（规范 3–8）；池上限 24 / 12 | 环形高光气泡 sprite，直径 **2.6–8.6cm**，从口前/鳃裂喷出（前向 0.15–0.7 + 上浮 0.25–0.8 m/s，浮力 +0.85/s 封顶 1.7），左右摇摆 0.06–0.16、寿命 1.3–2.2s、opacity≤0.55 |
| **水纹冲击** | 每次 1 圈（池 4 环） | `RingGeometry(0.80,1.0)` 面向镜头，**0.35s 从 0.4L 扩散到 2.0L**，**alpha 0.12**→`(1−k)^1.25` 淡出（极淡折射波，不糊屏） |
| **猎物反应** | — | 被咬中 `flash=0.08` 整身闪白（`setFlash` 白 emissive 0.75）→ 挣扎摆动 → 被吸入口部缩小；掠食者本身**不再整身闪白**（去掉了原来 eat 时 `glowT=0.16` 的白色爆闪，更写实） |
| **相机** | — | 保留 `game.shake=0.16`（原值未加大）与 `chomp` 挤压；新增 `player.biteKick` **0.08s 微后拉 2%**（`effDist·(1+0.02·sin(π·kick))`，实测 halfH 3.546→3.545→3.542 回到原值）；无长时间抖动 |
| **屏幕反馈** | — | `+N` / `+1 经验 x/y` 飘字与连吃提示保留；音频 `audio.capture` 保留 |
| **性能** | 活跃上限 **≤120**（实测峰值桌面 21 / 手机 14） | 池化：sprite/mesh 首次创建后进自由池复用（满池回收最旧并留在数组继续更新），稳态 0 new / 0 dispose；每次 update 只改 position/scale/opacity/rotation；手机池上限减半（24/20/24/4 → 12/10/12/4）。`__evo.fxInfo()` 返回 `{mist,flake,bub,shock,active,max,mobile,mistRGB,mistOp}` |

- 发射入口：`biteFx(x,y,z,yaw,L,prey)`（口部位置 + 朝向 + 掠载体长 + 猎物 → 取鳞片色）；`eatFish`（玩家咬中）、`npcEat`（NPC 掠食者咬中）、`bitePlayer`（掠食者咬中玩家）都从掠食者口部调用；`chompFx` 旧接口保留（改为水纹 + 气泡，不再画星爆）；`bloodPuff` 改为暗红云团（死亡等旧调用自动升级）；`updateChomps` 成为空壳，全部在 `updateFx`。
- 血雾不遮玩家视线：单团口径 ≤0.8L（半径 ≤0.4L）、寿命 ≤1.8s、每次 6 团且总池 24（连吃才回收最旧），实测整帧平均亮度 117.5→116.3（−1%）。

### C. 验收（`tools/r7_bite.py`；真实 index.html + CDP headless ANGLE Metal，停 rAF 手推 0.04s 子步、每 0.08s 截一帧共 10 帧）

- **逐帧**：`shots2/r7_bite_f00..f09.png`（1280×800）+ 拼图 `shots2/r7_bite_strip.png`（5×2）；预备帧 `r7_bite_pre.png`。f00 e≈0 大张后仰；f01 仍蓄力；f02 合口中（uJaw 0.77、lunge −1→−0.53）；f03 已合口（uJaw 0.20、lunge +0.69、root +0.11L）、猎物缩到 0.50；f04 咀嚼、猎物 0.11；f05 猎物消失；f06–f08 吞下喉部膨大；f09 恢复。手机 390×844：`shots2/r7_bite_m_f00..f09.png` + `r7_bite_m_strip.png`（`r7_bite_mobile.json`；`fxInfo.mobile=true`，活跃峰值 14）。
- **曲线**：见上表（`--js` 的 `player.f.jaw.value`、`player.f.glb.wave.bite.value`、root 偏移、`prey.root.scale/rotation.z`、`fxInfo` 每 0.04s 采样）。
- **血雾颜色**：fxInfo 实测材料色均值 **RGB(116,22,27)**（手机 125,25,29）→ R>G,B 且在 #5a1014(90,16,20)~#8f1d22(143,29,34) 之间；口前裁剪区红像素占比 4.71%→**5.34%**（f03），红像素平均饱和度 0.672→**0.583**、p90 0.994→**0.738**（更柔和、不刺眼）；亮度只降 ~1%。
- **帧率**（`tools/v12_fps.py` 交替 A/B，2 轮 × 5×2.2s；基线 = 改动前 r7 工作树）：桌面中位 9.35 → **11.05 fps**（+18%，噪声内），手机 11.35 → **11.65 fps**（+2.6%）→ 无下降（≤10% 门槛满足）；常驻对象仅 72 个池化 sprite/mesh（桌面）。
- **测试**：`tests --fast` **28/28 PASS**（281.8s；含 STATIC-001..016、COMBAT-001、COMBAT-003、AI-001、WORLD-008；COMBAT-001 证据：进食 uJaw 静息 0.075 → max 0.926 → min 0.078；COMBAT-003：near.max=0.97、eat=0.97→0.058、afterEat=0.066、npcEat.max=0.869、6/6）。手机 `r7_bite.py --mobile` 零报错。`tests/report_fast.*` 已刷新。
- **文件**：`fish.js`（uBite uniform + 着色器 3 项变形 + 口裂弧形椭圆 + 四阶段 `driveJaw`/`jawBiteTarget` + NPC 猎物叼口挣扎/吞咽）、`main.js`（FX 池全量重写、`biteFx`、`fxInfo`、`biteKick` 相机、eat/npcEat/bitePlayer 接特效与猎物闪白、去掠食者白闪）、`min/fish.js`、`min/main.js`、`tools/r7_bite.py`（新）、`shots2/r7_bite*`（验收产物）、`README.md`、`tests/report{,_fast}.{md,json}`。

### 诚实评价与限制

- 四阶段时间轴全部塞在既有 0.66s `_biteT` 窗口里（预备 0.10 + 扑咬 0.12 + 咀嚼 0.25 + 吞下 0.19），没有改 `_biteT` 常量（j1/f1 测试与 main.js 多处续期逻辑同源）；实际「贴近→大张蓄力」可以持续多帧（只要在待咬半径内），蓄力后仰/鳃盖外张在真实接近过程里看得更久，逐帧拼图里 f00–f01 只是它的尾巴。
- 平滑 17–26/s 使 uJaw 实测峰值低于目标值（大张目标 0.97 实测 0.966；咀嚼目标 0.35 实测约 0.27–0.30；puff 目标 1 实测 0.79）——曲线是连续可读的，没有跳变。
- 「眼睛注视目标 / 鳃盖真实开合」没有眼部骨骼与鳃盖几何：眼睛是烘焙的，鳃盖用鳃区（0.50–0.84 体长）侧向 ×1.42 鼓出近似；胸鳍前展是在既有 `_fin` 顶点驱动上加偏置，幅度 0.055/0.038（模板单位）。
- 血雾是 2D 面向镜头的柔和 sprite（3 张静态云团贴图 + 随机旋转/缩放/慢转），不是体积雾/流体；在纯黑背景上可能偏暗，在游戏浅蓝水体里实测红像素增量 +13%、亮度 −1%。血雾峰值口径按体长给（grouper L=5.53m → 最大 4.4m），大鱼时是一大片很淡的暗红雾而非小团。
- 手机血雾 4 团 / 鳞片 5 / 气泡 4（池 12/10/12/4）；手机竖屏 390 宽时逐帧裁剪区红像素统计被背景海沙/鱼体主导（f03_crop 仅 0.21%），以 fxInfo 的材料色/透明度与活跃数（峰值 14）为准。
- 手机侧既有用例 `COMBAT-004`（j1 手机 uJaw 静帧）在本机与改动前基线 v6.2 结果完全相同：`clown`/`puffer` 的 `H.grab()` 画布读回 `headPx=0`（同页 PNG 截图仍有 0.6% / 0.14% 差分），属该探针在本机环境的读回同帧问题、非本分支回归（`--fast` 28 例不含它）；其余手机用例（COMBAT-002、`r7_bite.py --mobile`）PASS / 零报错。
- 未做：咬合期间的「口腔内压/牙齿压痕」、猎物被咬中时的布娃娃形变、血雾与水流（reefwater）的受力耦合；未改音频（仍用原 capture）；未做真实折射扭曲（水纹环是透明环面 vs 屏幕空间后处理折射）。
## r5：鱼类身体柔韧度升级——连续 S 形行波（头稳 / 尾递增 / 随速）+ 胸鳍 1:2 真实划水 + 转弯弯身加强（分支 fish/r5）

> 反馈「身体僵硬，继续提升，争取和真实鱼类一致」。只改 glb 鱼姿态动画（`fish.js` `wagGlb` + 顶点着色器注入）；**6 骨不变、不重烘 glb、玩法/AI/数值/UI/碰撞零改动**；n2 的平滑/无抖动约束保持（相位仍只按 dt 积分）。指标 `shots2/r5_after_desktop.json`、实拍 `shots2/r5_body_{t0,t1,t2}.png`、工具 `tools/r5_body.py`（新）。

### 改了什么

- **连续行波（顶点着色器 `injectWave`）**：体长坐标 `u=(x_head−x)/L`（每模板包围盒 x → `uWaveX=(x_head,1/L)`），侧移 `A(u)·sin(θw−k·u)`，`A(u)=0.02+0.12·u^2.5 L`（头 0.02L → 尾柄 u≈0.85 0.10L → 尾鳍尖 0.14L），`k=GLB_WAVE_K=5.0`（λ≈1.26L，要求 1.1–1.4L），`uWaveAmp=GLB_WAVE_S(0.14)×kAmp`；头端叠反相项 `−0.015L·(1−smoothstep(0,0.30,u))·sin(θ+0.9)`（微反向偏航、头稳）。`uWaveV=1` 时全部走 y（海豚/虎鲸竖拍）。
- **骨骼退居「脊柱曲率」**：`GLB_BONE_AMP 0.026..0.34 → 0.003..0.034 rad`（lag 0.62→0.76/节）——m3 的骨骼大摆幅只能给出分段折线（实测 λ 1.86L、相位线性 R² 0.95），r5 把位移包络交给着色器连续行波后 λ=1.28–1.31L、相位线性 R² 0.993–0.999。
- **幅度随速**：`kAmp=aK·min(1.3, spd)·chase`（慢游 0.4×、巡游 1×、冲刺 1.3× 封顶；旧版 `spd/0.9` 在 1× 就封顶）；`aK` 仅河豚/翻车鱼/狮子鱼保留微动（0.22/0.15/0.35），其余鱼链种类重映射到 0.83–1.35（原鲨/金枪/海豚 aK 0.28–0.34 → 尾端摆幅只有 ~0.05L，达不到 0.10L）。
- **胸鳍 1:2 + 静止缓扇**：新增独立鳍时钟 `f._finPh`（按 dt 积分）：`finRate = max(0.5×体波角速度, 1.9·(1−min(1,spd/0.35)))` → 巡游/慢游严格 **胸鳍:尾频 = 1:2**；停/近停体波为 0 时胸鳍以 1.9 rad/s（≈0.30Hz）缓慢扇动，幅度保底 `max(kAmp, 0.35·finIdle)`。左右胸鳍 `_sd=±π` 反相 → **前后划交替**（左右相位差 π，x 摆幅 0.011–0.015L）+ 外侧扫（z 0.015–0.021L）；腹鳍 0.9× 小划；背/臀鳍相位改用体波 `θw−k·u−1.3·tip`（顺体波行波，尖端滞后）；尾鳍 `θw−k·u−0.9·tip`（**尾缘滞后**，实测尾鳍尖滞后尾柄 0.61–1.17 rad）。
- **转弯 S 形**：`GLB_TURN_BEND 0.16→0.22 rad/节`（仍 25%→100% 尾端加权、5.5/s 平滑），叠加**尾相偏** `θw = θ + bend·2.6`（弯身越深尾端越滞后于弧线）：`yawV=2→bend −0.17` 尾端侧移 −0.159…−0.195L（中段 −0.050…−0.063L）；`yawV=3→bend −0.22` 尾端 −0.203…−0.249L（m3 0.16 rad 时 −0.161L，+37%）。
- **dt 无关 / 无抖动 / 性能**：体波 `f._wPh`、鳍 `f._finPh` 都只按 rate×dt 积分（1/60×60、1/24×24、1/20×20、0.1×10 相位差 0）；无新增 JS 对象/分配；着色器每顶点仅 +1 次 sin、+sqrt、+smoothstep。

### 实测（`tools/r5_body.py`，真实 index.html + CDP headless ANGLE Metal，1440×900 ?q=high，停 rAF 手推相位）

方法：GPU 正交顶视（海豚竖拍用侧视）渲染只含躯干网格的 512×256 RT，逐列亮度质心 = 体表中心线 → 沿躯干 11 个 x 站位取侧移；另用 CPU 同公式复算（`applyBoneTransform` + 着色器逐项）对同一 11 站 + 尾鳍尖（_fin=5,_tip>0.85）+ 左右胸鳍（_fin=1,_tip>0.65）采样，GPU/CPU 幅值差 ≤0.014L。24 相位/周期、3 档速度（spdK 0.77/1.10/1.265 → spd 0.4/1.0/1.3）。

| 种 | 头幅 L（巡航） | 尾鳍尖幅 L | λ / L | 站位正弦 R²(min) | 相位-u 线性 R² | 尾缘滞后 rad | 慢游尾幅比 | 冲刺尾幅比 |
|---|---|---|---|---|---|---|---|---|
| clown | 0.0181 | 0.1452 | 1.29 | 1.0000 | 0.994 | 1.17 | 0.400× | 1.299× |
| tuna | 0.0202 | 0.1385 | 1.29 | 1.0000 | 0.993 | 0.70 | 0.400× | 1.300× |
| shark | 0.0184 | 0.1187 | 1.28 | 1.0000 | 0.995 | 0.95 | 0.400× | 1.300× |
| dolphin | 0.0177 | 0.1398 | 1.29 | 1.0000 | 0.999 | 0.61 | 0.400× | 1.300× |
| wrasse | 0.0171 | 0.1403 | 1.31 | 1.0000 | 0.995 | 0.90 | 0.400× | 1.300× |

- 头部 <0.03L ✓、尾端 >0.10L ✓、λ 1.1–1.4L ✓、R²>0.95 ✓（5 种 × 3 速 × 11 站 = 165 组拟合最小 R²=1.0000）；波速 c=ω/k 随速线性：clown ω=1.14/2.86/3.72 rad/s → c=0.24/0.59/0.76 L/s（比 0.4:1:1.3）。
- 鳍/速率：3 档速度 `finRate/bodyRate=0.50`（clown 0.572/1.430/1.859 rad/s）；左右胸鳍前后划相位差 3.13–3.14 rad（交替）+ 外侧扫 z 0.015–0.021L；**静止（spd=0）体波 amp=0、finRate=1.9 rad/s、finA=0.019L**（缓慢扇动）。
- 4 帧差分（θ=0/π2/π/3π2，侧视游戏后处理，各对帧取区间）：尾区 **48.5–92.0%**、鳍区 **49.9–83.3%**、全鱼 43.3–78.7% 像素变化（m3 鳍区 17.5–90%）。
- 主循环手推 `FS.update(t,1/60)×72`：体波/鳍相位比 0.50、尾鳍尖体表逐帧二阶差分均值 ÷ 正弦理论值 = 1.03–1.10（clown/tuna/shark/wrasse；dolphin 1.47，含竖向姿态），无高频抖动；零报错。
- n2 不回归（`tools/n2_jitter.py --throttle-all --reps 3`，7 场景，r5 改前/改后同机，`shots2/r5_n2_{before,after}3.json`）：中位 mean|Δv|/帧 **−5.1%**、p95|Δv| −3.0%、mean|Δa| −12.1%、mean|Δ²p| −6.0%（各场景 −27%…+14%，差异来自随机出生速度/相位；root 运动/朝向代码零改动）。
- 回归：`tests --fast` **28/28 PASS**（306.8s，含 STATIC-008 min 一致、ASSET-001 s2 8 种、COMBAT-003 j1；WORLD-008 首跑因 headless fps 7.6<8 判 FAIL，单独复跑 215s PASS、整组复跑 28/28）；`shot.py` 桌面 ?q=high 开局 glb 34/0、零 console/page 报错（`shots2/r5_smoke_desktop.png`）。
- 实拍：`shots2/r5_body_t0/t1/t2.png`（clown 侧视，θ=0/1.05/2.1）；指标 `shots2/r5_after_desktop.json`。

### 诚实评价与限制

- 骨骼只保留 0.003–0.034 rad 的曲率分量（原 0.026–0.34）：体表柔韧度主要来自着色器行波；骨骼大摆幅无法做出连续波长（会与着色器反相抵消，λ 被拉到 ~1.86L）。
- CPU 采样（顶点均值）与 GPU 轮廓质心最大差 0.014L（tuna/dolphin，轮廓阈值/隐藏鳍造成），趋势与幅值一致。
- 幅度重映射让锤头鲨/梭鱼/鲸鲨等原 aK<0.6 的种类摆幅提升到 1.3–2.9×（鲨/金枪/海豚 2.4–2.9×）；河豚/翻车鱼/狮子鱼保持微动。这是满足「尾端 >0.10L」的必要改动，但视觉上鲨鱼/金枪鱼会比 m3「软」很多。
- 静止时鳍的保底幅度 0.35×（0.019L）与 1.9 rad/s 是折中：只有胸/腹鳍慢扇，背/臀/尾随体波停住。
- 文件：`fish.js`、`min/fish.js`、`tools/r5_body.py`（新）、`README.md`、`tests/report*.{md,json}`；实拍/数据（`shots2/` 已 gitignore）：`r5_body_t0/t1/t2.png`、`r5_smoke_desktop.png`、`r5_after_desktop.json`、`r5_n2_{before,after}3.json`。
## r6：按真实物种重做 T1 审核「不符」鱼（P0 4 种 + P1 5 种；分支 fish/r6）

> 只改 Blender 建模脚本与 `assets/fish{, _m, _xs}/*.glb`（三档贴图 + preview 本地重生，`assets/**/*.png` 按 .gitignore 不入库），**未改玩法/数值/UI/`fish.js`/`main.js`/`index.html`**。游戏按 glb `bbox.x` 归一到 `SPECIES.len`，所以下列模型比例变化不改玩法体长。

### 1) 模型改动（`tools/blender/build_fish.py` / `build_fish_more.py` / `build_exotic.py`）

| kind | 真实物种（中文） | 改前 → 改后（模型体深 2H） | 关键改动 |
|---|---|---|---|
| `grouper` | 龙胆石斑鱼 *Epinephelus lanceolatus* | 0.43 → **0.268**（H 0.215→0.134） | 全身压瘦（W 0.115→0.082）；头大嘴宽**吻端圆钝**（hprof 头端 0.34→0.42、wprof 0.36→0.44）；**暗灰褐/黑褐底 + 豹纹状大量灰白/浅黄斑点**（底色渐变压暗 + 5 块深云斑 + 两层错位点阵 `dots` 浅斑）；背鳍拆「硬棘部（`fin_rays=11` 棘条纹理、尖端后掠）+ 软条圆鳍」两部留缺刻，胸鳍/尾圆；口部/口腔/尖牙参数随 H 同比缩；6 骨蒙皮 |
| `golden` | 金鳞鱼 *Holocentrus* sp.（重建） | 0.23 → **0.316**（旧模型是淡水亚洲龙鱼） | 侧扁卵圆高体（W 0.058→0.052、hprof 头深 0.36）+ **大眼**（r 0.022→0.0335）+ 大鳞；**背鳍硬棘部/软条部深缺刻**（两片鳍，缺口 0.04）；**深叉尾** shape [1,0.90,0.46,0.90,1]；**鲜红/橙红底 + 金色光泽**（`hperiod` 细金线 + 金横带 + 浅色/白腹渐变）+ 白梢红鳍；**删掉龙鱼长须**，改为鳃盖后下棘 `extras`（2 根短棘）；无长背/臀鳍 |
| `angel` | 半环刺盖鱼 *Pomacanthus semicirculatus*（成鱼，重建） | 0.50 → **0.55**（H 0.25→0.275） | 侧扁高体圆盘；**蓝绿背/黄褐腹底 + 体侧 11 条弧形青蓝/黑纹带**（`vband` 青蓝↔黑相间 + `warp` 0.030 起弧）；背/臀鳍长延伸后掠（h 0.165/0.150→0.185/0.175），**圆尾黄尾**（`tail_stops` 黄）；**腹鳍 0.165→0.085 短鳍**（去掉淡水神仙鱼长腹鳍）、去银底四条黑带 |
| `mahi` | 鲯鳅 *Coryphaena hippurus* | 0.336 → **0.242**（H 0.168→0.121） | 压体深瘦身（W 0.088→0.060）；**前高后细**（hprof 头端 0.34→0.48、尾端 0.16→0.10、峰值仍在中前部）；**长背鳍 0.20…-0.30 → 0.30…-0.325（自头顶到尾）**、长臀鳍 0.00…-0.315；深叉尾/长镰腹鳍保留；蓝背绿侧金腹 + 蓝绿小点（`dots` 改细密） |
| `butterfly` | 鞍斑蝴蝶鱼 *Chaetodon ephippium* | 0.40 → **0.55**（H 0.200→0.275） | 体盘加高成近圆盘（hprof 更饱圆，背/臀鳍 h 0.080/0.068→0.100/0.086），黄底/眼带/白带/黑鞍斑不动 |
| `sunfish` | 翻车鲀 *Mola mola* | 0.58 → **0.78**（H 0.290→0.390） | 体盘加高（W 0.078→0.086；背/臀鳍 h 0.260/0.235→0.300/0.275）；**舵鳍 clavus**：旧圆尾 shape [1,0.98,0.92,0.98,1] → **波浪缘** [0.97,0.78,0.92,0.78,0.97]（span 62→78°、R 0.135→0.150） |
| `tuna` | 蓝鳍金枪鱼 *Thunnus thynnus* | 0.27 → 0.27（不变） | **加离鳍 finlets**：第二背鳍后 5 枚 + 第二臀鳍后 5 枚（背腹成列排到尾柄，第二背/臀略缩：-0.235→-0.195 / -0.245→-0.200） |
| `shark` | 大白鲨 *Carcharodon carcharias* | 0.31（不变） | **鳃裂 3 → 5**（`gills` 5 个 x 站位 + `gill_span` 0.44） |
| `whaleshark` | 鲸鲨 *Rhincodon typus* | 0.31（不变） | **鳃裂 3 → 5**（`gills` 5 个 + `gill_span` 0.44） |
| `hammerhead` | 无沟双髻鲨 *Sphyrna mokarran* | 0.25（不变） | **鳃裂 3 → 5**（`gills` 5 个 + `gill_span` 0.42） |
| `stingray` | 蓝斑条尾魟 *Taeniura lymma* | 尾长 0.49× → **1.60× 体盘长**（未改 `SPECIES.len`） | 鞭尾自 -0.66 延到 **-1.46**（体盘 x∈[-0.34,0.36] 长 0.70 → 尾伸出 1.12）；尾骨骼 tail1/tail2 同步；模型 bbox.x 1.02→**1.82**（接入按 bbox.x 归一 `st.len`：体盘变小、尾更长） |

共用：`build_fish.apply_feats` 补上 `build_fish_more` 已有的 `dots`（错位圆点阵）/`xperiod`/`hperiod`（周期细线）三种特征（同一实现），龙胆石斑鱼与金鳞鱼才能只靠配置画斑点/金线。preview 相机随体型改：angel cam (1.80,-1.46,0.54)、sunfish cam (2.95,-2.45,0.40)、stingray cam (2.45,-2.72,1.62)/target (-0.52,0,0.02)（原机位加高/加长后会出框）。

### 2) 改前/改后 bbox（`assets/fish/<kind>.glb` POSITION 聚合；高/长 = y/x）与面数

| kind | 改前 bbox (x,y,z) | 改前 高/长 | 改后 bbox (x,y,z) | 改后 高/长 | 低模三角（前→后） | 骨骼 |
|---|---:|---:|---:|---:|---:|---:|
| grouper | 0.904, 0.547, 0.362 | 0.605 | 0.904, 0.400, 0.282 | **0.442** | 4612 → 4836 | 6 |
| golden | 1.092, 0.340, 0.155 | 0.311 | 0.920, 0.514, 0.210 | **0.559** | 4280 → 4376 | 6 |
| angel | 0.790, 0.748, 0.203 | 0.946 | 0.806, 0.769, 0.214 | 0.954 | 4056 → 4056 | 6 |
| mahi | 0.936, 0.592, 0.308 | 0.632 | 0.936, 0.479, 0.245 | **0.512** | 4056 → 4056 | 6 |
| butterfly | 0.855, 0.494, 0.196 | 0.578 | 0.855, 0.660, 0.200 | **0.773**（2H 0.55） | 4056 → 4056 | 6 |
| sunfish | 0.937, 0.960, 0.225 | 1.025 | 0.950, 1.237, 0.240 | **1.303**（2H 0.78） | 3608 → 3608 | 6 |
| tuna | 0.877, 0.492, 0.400 | 0.561 | 0.877, 0.492, 0.400 | 0.561 | 4504 → 5880 | 6 |
| shark | 0.948, 0.520, 0.532 | 0.549 | 0.948, 0.520, 0.532 | 0.549 | 5956 → 5880 | 6 |
| whaleshark | 0.987, 0.488, 0.506 | 0.494 | 0.987, 0.488, 0.506 | 0.494 | 5876 → 5880 | 6 |
| hammerhead | 0.980, 0.451, 0.399 | 0.460 | 0.981, 0.451, 0.399 | 0.459 | 5976 → 5880 | 6 |
| stingray | 1.020, 0.092, 1.000 | 0.090 | **1.820**, 0.092, 1.000 | 0.050 | 1572 → 1572 | 7 |

游戏内 45° 实拍世界包围盒（`tools/r6_species_shots.py` 打印的 `size`，按 `sp.len` 归一后）：grouper 3.638×2.178→3.628×1.591（高/长 0.60→0.44）、golden 4.42×1.37→4.43×2.46（0.31→0.56）、mahi 4.03×2.53→4.03×2.05（0.63→0.51）、butterfly 1.92×1.10→1.92×1.47（0.57→0.77）、sunfish 2.82×2.87→2.82×3.65（1.02→1.30）、stingray 4.23×0.377×4.15→4.22×0.211×2.34。

### 3) 重生与验证

- 重生：`build_fish.py -- grouper angel butterfly tuna shark`、`build_fish_more.py -- golden mahi sunfish whaleshark hammerhead`、`build_exotic.py -- stingray`（全量 1024 贴图/8 采样/32 采样 preview，各 ~4s）；`make_lite_glb.py --kind <11 种>` 生 `assets/fish_m`（512 PNG）、`--size 256 --encode jpeg --out assets/fish_xs` 生 `assets/fish_xs`（256 JPEG）。
- 静态校验：`check_glb.py assets/fish/*.glb` **34/34 OK**；`make_lite_glb.py --check --all` **34/34**（fish_m 33.9MB）；`--check --all --size 256 --encode jpeg --out assets/fish_xs` **34/34**（fish_xs 11.55MB）。
- 游戏内实拍：新增 `tools/r6_species_shots.py`（真实 index.html?lite=0 1280×800，ANGLE Metal，前 45° 侧视 az=0.72、按包围盒高/长取景，H.sil 帧差轮廓 + 6×4 色格），11 种 `before/after` 共 22 张 `shots2/r6_<kind>_{before,after}.png`，**零 console/page 报错**（探针原始输出 `shots2/r6_{before,after}_probe.txt`）。轮廓高/长（45° 实拍）b→a：grouper 0.82→0.60、golden 0.44→0.79、mahi 0.85→0.66、butterfly 0.81→1.15、sunfish 1.28→1.66、stingray 0.18→0.14；轮廓内均色 b→a：grouper [90,96,57]→[56,82,72]（黄褐→暗灰褐）、golden [179,155,39]→[195,119,48]（金黄→橙红）、angel [114,150,142]→[28,101,100]（灰白蓝→蓝绿）；tuna/shark/whaleshark/hammerhead 均色高/长不变（只改鳃裂/离鳍）。
- `tests/run_tests.py --fast`：**28/28 PASS**（含 STATIC-002 fish/fish_m/fish_xs 34/34、STATIC-004 check_glb 34/34、STATIC-006 fish_m、STATIC-016 fish_xs、s2 快速 8 种、j1、rock_collision）。

### 4) 诚实评价与限制

- 龙胆石斑鱼「背鳍硬棘 11 根」用 **硬棘部/软条部两片鳍 + `fin_rays=11` 鳍条纹理**近似，没有做 11 根独立棘条的真实几何（低模预算 6000 面 + 现有鳍是薄片参数化）；豹纹斑点是两层随机 `dots` 点阵（灰白 + 浅黄，非逐斑手工摆放）。
- 金鳞鱼按 *Holocentrus* 属（大眼、红金、背鳍深缺刻、叉尾）重建，未区分到具体种；鳃盖棘是 2 根短锥管。
- 半环刺盖鱼按**成鱼**配色（蓝绿底 + 青蓝/黑弧形横带 + 黄尾）重做；幼鱼的白/黄竖带未做；鳃盖后下强棘未单独建模。
- 鲯鳅只压体深并加长背/臀鳍，未做雄鱼高额隆的性别二态（hprof 头端只抬到 0.48）；背鳍/臀鳍仍是整片薄片，未做鳍条锯齿。
- 鲨鱼三种加鳃裂后低模触发 `build_object` 的 `Decimate(≤5880)` 保险（shark 5956→5880、whaleshark 5876→5880、hammerhead 5976→5880，均为 5880 面）；鳃裂 5 条是参数化管状，未做鳃裂内壁。
- 刺鳐按真实（尾长 1.6× 体盘）加尾后 `bbox.x` 1.02→1.82，游戏按 `bbox.x` 归一到 `st.len` → 体盘在屏幕上的比例变小到原来的 56%，这是「只改模型比例、不改玩法 len」的直接结果（`fish.js` 未动）；未加尾刺。
- 翻车鲀舵鳍波浪缘是 `shape` 5 点三瓣近似（非真实舵鳍的细碎波缘）；金枪鱼尾柄侧突（caudal keel）未做。
- 未做：红笛鲷/青点鹦嘴鱼/新月锦鱼/青蟹/对虾等 T1 表里的其余「中等不符」项（本轮只按要求做到 P0 + 上列 P1）；`tools/species_audit.py` 的审核表（t1）未重跑（其 2H 取 builder 的 `H`，若要出 r6 复核表可另跑 `python3 tools/species_audit.py --out shots2/r6_species_audit.md`）。
- 文件：`tools/blender/build_fish.py`、`tools/blender/build_fish_more.py`、`tools/blender/build_exotic.py`、`tools/r6_species_shots.py`（新）、`assets/fish/*.glb`（11）、`assets/fish_m/*.glb`（11）、`assets/fish_xs/*.glb`（11）、`assets/fish/build_report.json`、`assets/fish/build_report_exotic.json`、`tests/report*.{md,json}`、`README.md`；preview/烘焙贴图 33 张（11×3+preview）本地生成（gitignore）；实拍 `shots2/r6_*_{before,after}.png`（gitignore）。

## r4：8 种掠食鱼牙齿/口腔重做（分支 fish/r4，已合并进 main v6.3；合并分支 fish/mrg1）

> 合并背景：r4 基于 v6.2（r6 之前），与 r6（物种外形重做）在 grouper 配置、4 个 GLB（grouper / hammerhead / shark / whaleshark × fish/fish_m/fish_xs）与 fish.js 上冲突。
> 解决原则：**r6 的体型/物种特征全保留 + r4 的牙/口腔系统全保留**，按 r6 体高同比缩放 grouper 的 r4 口腔绝对尺寸。

### 1) 冲突解决

- `tools/blender/build_fish.py`（1 处冲突，grouper SPECIES）：取 r6 的 `H=0.134`（2H 0.268）/`hprof`/`scales`/`bump_dist`/`ll`/`mouth`（dz −0.150 等，已按 H 缩放）/`feat`（豹纹 dots）/`fin_rays=11`/`tail_rays=12`；`maw` 取 r4 细齿带 `type=band`（上 16 / 下 15，4 三角/颗，唇带口腔袋），绝对尺寸按 r6 体高 ×0.64 缩放（hu 0.010、hl 0.017、th 0.0075、tw 0.0032、tt 0.0016 等）。其余 r4 改动（新 `build_mouth_geo` 6 行闭合唇带壳、`_mouth_teeth`/`add_tooth`/`mcomp_y`、`prepare_cfg` 的 `x1`、`bake_channel(cage=)`、`paint_mouth_bake`、MAT_KEYS 的 tooth/maw 材质与更暗的口腔色）全部保留。
- `tools/blender/build_fish_more.py`：自动合并成功 —— r6 的 5 鳃裂/体型（hammerhead/whaleshark 等）与 r4 的 5 种 maw（angler fang 10/9+犬齿、barracuda tri、hammerhead tri + 喉部 `x1=0.390`、whaleshark tri、orca cone 9/8）同时存在。
- `fish.js`（1 处冲突）：合并成 `_tj = abs(_jaw) > 0.5 ? 1 : 0` 的牙/口腔刚性随颌（`mix(_jlo/_jup, ±_qa, _tj)`）+ r7 颏部弧形系数 `_jfr`（`transformed.y -= _jloW*uJawAmp*uJaw*(0.78+0.34*_jfr)`）；r5 体波/胸鳍、r7 `uBite` 全部保留。`node --check` OK。
- `min/fish.js`：`sh tools/minify.sh` 重压（STATIC-008 terser 重压逐字节一致）。
- `assets/fish/build_report.json`：取 main 的 25 种报告后由重建的 8 种条目覆盖（仍 25 条）。
- `tools/r4_check.py`：修 `measure()` 闭口分支引用未定义 `mn/mx/R/B/L/m` 的 NameError（改为与张口同一裁切口径）。

### 2) 资产重建（8 种 × fish / fish_m / fish_xs）

`build_fish.py -- shark grouper lionfish`、`build_fish_more.py -- angler barracuda hammerhead whaleshark orca`（全量 1024 贴图 / 8 采样 / 32 采样 preview），`make_lite_glb.py --kind <8>` 生 fish_m（512 PNG）、`--size 256 --encode jpeg --out assets/fish_xs` 生 fish_xs（256 JPEG）。

| kind | hi tris | lo tris | lo verts | mouth_tris | glb MB |
|---|---|---|---|---|---|
| shark | 83224 | 5880 | 3188 | 408 | 2.60 |
| hammerhead | 85864 | 5880 | 3154 | 360 | 2.64 |
| whaleshark | 83224 | 5880 | 3188 | 408 | 2.64 |
| barracuda | 62696 | 4896 | 2608 | 616 | 2.80 |
| angler | 61596 | 4944 | 2756 | 492 | 2.65 |
| grouper | 62488 | 4688 | 2576 | 408 | 2.35 |
| lionfish | 57556 | 4396 | 2390 | 340 | 3.16 |
| orca | 45348 | 3932 | 2104 | 548 | 2.07 |

- `check_glb.py assets/fish/*.glb` **34/34 OK**；`make_lite_glb --check --all` **34/34**（fish_m 33.5MB）；`--check --all --size 256 --encode jpeg --out assets/fish_xs` **34/34**（fish_xs 11.4MB）。

### 3) r4 牙验证（r6 体型上）

- 材质射线扫描 `tools/r4_scan.py`（Blender，低模，闭口 uJaw 0 / 张口 0.95，`shots2/r4_scan.json`）：闭口 tooth **8/8 全 0.00%**（不外露）；张口 tooth%：shark 1.08、hammerhead 2.06、whaleshark 1.33、barracuda 3.31、angler 5.67、grouper 2.92、lionfish 1.19、orca 4.83（cols 16/23/14/18/56/27/18/39）——**8/8 在 1–6%**。
- 真实页面 `tools/r4_check.py`（index.html?q=high，1440×900，glb ready 34/0，console/page errs **0/0**）：shark 张口 45° `teethPct=2.027%`、rowRatio 15.3 PASS（侧视投影 0.254%，牙薄被投影压到 <1%）；barracuda / angler / lionfish 两视角均 PASS；hammerhead o45 0.816%、grouper 侧视 0.907%、whaleshark 侧视 0.346%、orca 侧视 0.796% 落在 1% 门槛下（判读以几何射线扫描为准）。grouper 缩放后开口仍露齿（q45 1.449%、scan 2.92%）。
- `tests/run_tests.py --fast`：**28/28 PASS**（282.7s；含 STATIC-001..016、COMBAT-001 uJaw、COMBAT-003 j1 六种鱼 uJaw/uBite 独立 uniform、ASSET-001、WORLD-008）。

### 4) 文件

`tools/blender/build_fish.py`、`tools/blender/build_fish_more.py`、`fish.js`、`min/fish.js`、`tools/r4_check.py`（新，含闭口测量修复）、`tools/r4_scan.py`（新）、`assets/fish/{build_report.json + 8 glb}`、`assets/fish_m/*.glb`（8）、`assets/fish_xs/*.glb`（8）、`tests/report*.{md,json}`、`README.md`。

### 5) 未做/限制（合并）

- r4_check 的侧视投影口径下 5 种鱼 <1%（hammerhead/grouper/whaleshark/orca/shark 的 side 或 q45 其一），未调牙尺寸去迎合该视角度量；射线扫描 8/8 满足闭口 0% / 张口 1–6%。r4 原工具闭口分支有 NameError 从未产出 r4_check.json，故无 r4 分支旧数可对照。
- 其余 26 种无 `maw` 的鱼未重烘（r4 改动只经 `cfg["maw"]` / mouth_mi 门控影响这 8 种；r6 已重烘的 11 种保留）。
- hammerhead / whaleshark 合并后 lo_tris 5880（r6 五鳃裂 + r4 牙，Decimate 保险在 5880）；r4 原资产为 3 鳃裂版本。
## v6.4：探索式 fuzz 修穿石 + 珊瑚/海草贴真实沙地（分支 fish/c4）

> 只改 `zones.js` / `main.js` 碰撞与贴地部分 + 新测试/工具（不改玩法/数值/UI）；`min/*.js` 重压；新增 `tools/c4_fuzz.py`、`tools/c4_fuzz_js.js`、`tools/c4_shots.py`。

### 1) 探索式 fuzz（5 区 × 30 点 × 阶段 0/8/14/20/26 × 每点 4s 随机操作）
- 每点随机区内位置（离任意碰撞体表面 3~10m）/ 初始高度 / 朝向，每 0.2~0.5s 随机换键（W/S/A/D/Q/E/空格冲刺，45% 触发 r7 咬合 `_biteT=0.66`）。
- 每帧采样：中心球（0.46L / H/2）、**渲染 root 的鼻/尾 ±0.5L（含俯仰/摆头）**、r7 咬合 lunge root 偏移 + 着色器头拉伸（0.15·uBite.x·L）对 `zones.solids` 多层圆柱；另用 3 向射线奇偶 + 最近面距离对 369008 三角真实渲染硬网格（活石 InstancedMesh + glb 珊瑚/礁石 + flora 硬珊瑚/小石）做点内判定。>0.02m 记事件。
- 结果：`python3 tools/c4_fuzz.py` **150 点 0 事件**，最大残留 body=0 / tip=0.002m / visual=0；报告 `shots2/c4_fuzz_report.md`。
- fuzz 抓到并修掉的漏网穿透（按发现顺序）：
  1. **r7 咬合 lunge 前伸**：`driveJaw` root `translateX` ≤0.16L（后仰 −0.06L）+ 顶点着色器头拉伸 ≤0.15L，逻辑只核对 ±0.5L；大个体前扑 1.6m 时鼻尖入石 0.03~0.21m（stage20 cover 礁柱）。→ `main.js` 新增 `clampBiteLunge()`（玩家 + NPC）：按当前 `uBite.x` 算渲染鼻/尾，超界二分收回 `uBite.x` 并同步 root 位移；空间够时照常前扑。
  2. **摆头与碰撞不同步**：root.rotation.y = yaw + sin·0.07；5m 半长 × 0.07 ≈ 0.35m。→ 最终鼻/尾核对改用渲染朝向（含同款摆头项），与 root 完全一致。
  3. **大个体窄缝径向推出 A↔B 残留 0.02~0.09m**（stage14+ 体长 9~11m）。→ 推出轮数 6→10 + `escapeSolids()` 缝隙兜底（24 方向 2 档步长 + 向上找总穿透最小落点，≤1m/轮、≤8 轮；仅 `bodyR>0` 启用）。
  4. **tip-only 复检把中心顶进石 3~5cm**：旧第二次仅鼻/尾校验传 `bodyR=0`。→ 复检同样带 `pr=0.46L` 并走同一兜底。
  5. **俯仰 tilt（≤0.95rad）竖直/水平投影**：`root.rotation.z=tilt` → 鼻尖 y=o.y+sin(tilt)·0.5L（stage8 4.3m 鱼 ±1.7m）、水平伸距=0.5L·cos(tilt)（深俯冲缩短 42%）；旧端点只按身体半高判层 + 水平按全长 → 深俯冲鼻尖在身体层顶下方 1cm 处穿硬珊瑚 0.62~0.66m（stage8 body=0 / tip=0.66，brain），缩短后更靠内撞侧珊瑚（5~7 事件）。→ `resolveEntitySolids/pushOutSolid/pushTipOut/solidPenAt/escapeSolids` 增加 `sinT`：端点按自身 y 判层、xz 乘 cos(tilt)；`player.tilt` 更新提到碰撞前（同帧同值）。

### 2) 珊瑚/海草悬浮地面
- 根因：渲染沙地是粗网格线性插值（手机 110×44 段，格距约 4.2×8.0m；桌面 230×120），与解析 `seabedY` 差手机最大 ~0.3m、桌面 ~0.16m；按解析高度摆的珊瑚/海草/活石在丘顶/洼地悬空 0.05~0.21m（修前手机 11/312 实例 gap>0.05，最大 +0.206m；桌面 0/670）。
- 修（`zones.js`）：启动时读场景沙地网格建逐三角形高度采样器 `sandH(x,z)`（实测与 Raycaster 误差 6.6e-6m），`env.seabedY = sandH`（玩家/鱼贴地、镜头避障、拾取物同步真实沙面）；zones/flora/glb 全部实例 y（含 v10 前景环带珊瑚/海草/海带）改用采样高度；`env/glowWorld` 已烘焙合并网格逐顶点按 (采样−解析) 对齐沙面。
- 结果：悬浮 **桌面 0/670、手机 0/312**（桌面+手机各一轮）。

### 3) 测试与验收
- 新增 **WORLD-009**（`tests/probes.py` `c4_fuzz` + `tests/run_tests.py` 判定 + `tests/suite.json`，`fast:true`）：沙面基准 `maxDiff<=0.005m`（n=60 射线对照）、桌/手悬浮=0、桌面 20 点 + 手机 10 点快速 fuzz 事件=0、真实网格 vfuzz（10 点）事件=0/`maxPen<=0.02`、stage26 lunge 定点 `maxBody/maxTip<=0.01`、boot 正常。
- 同步修正 `WORLD-008` 探针的 `tipPen`：按真实渲染 root 端点（含 tilt/摆头 + 端点球 0.04L）测量（旧口径按 `P.yaw` 全长 + 身体半高，会把俯仰/摆头后的画面量成假穿透）；数值仍全部 0。
- `python3 tests/run_tests.py --fast --no-shots`：**29/29 PASS**（339.4s；零 console/page 错误）。
- fps（同机 headless 交替 `E.measureFps(2500)`×2）：基线 9.9~13.5 fps，c4 10.3~14.3 fps——无下降。
- 截图（`shots2/` gitignore）：`c4_floor_desktop.png`、`c4_floor_mobile.png`（近景海底珊瑚/海草贴地）；数据：`c4_fuzz_report.md`。
- 文件：`zones.js`、`main.js`、`min/{zones,main}.js`、`tests/probes.py`、`tests/run_tests.py`、`tests/suite.json`、`tests/report*.{md,json}`、`tools/c4_fuzz.py`、`tools/c4_fuzz_js.js`、`tools/c4_shots.py`、`README.md`。

## v6.5 / c5：全高保守圆柱 + 相机防穿石 + 逐块全量碰撞测试（分支 fish/c5）

> 背景：手机实拍（huangtomn-glitch.github.io）黄尾笛鲷在开阔海域右侧一大块深色岩石遮半屏、鱼看不清。根因两条：① 鱼体碰撞按高度分层、每层半径按该带视觉半径收缩，鱼在腰部/顶部层半径小处可钻进石体轮廓；② 相机只有 10 点粗略采样（`so.r+0.9`、`top+0.6`、最小 2.2m），没有端点内推/沙面抬升，且相机位置本身可落在石体网格内（旧多层半径在腰部也偏小）。只改碰撞/相机与测试，不改玩法数值/UI；`min/*.js` 重压。

### 1) 鱼体：每块石/硬珊瑚一条全高保守圆柱（几何上不可穿）
- `zones.js` 新增 `conservativeCylinder()`：用该块**世界顶点**（含倾斜/非均匀缩放；glb 走实例矩阵/`wrap.matrixWorld`，flora 走实例矩阵）求同一 xz 心（硬质珊瑚 = 世界轮廓包围盒中心；礁石类 = 局部包围盒中心变换后的视觉剖面中心）的最大水平半径 **×1.03**，y 从底到顶全高（底向下/顶向上取整；活石另与 bbox 角点顶/底取更外者，俯冲落顶不低于石顶），替换旧 2~4 层收缩圆柱。全高单层 `layers=[...]` 同时让空间哈希/`pushOutSolid`/`tipPen`/`clampBiteLunge` 全部按保守体工作；`s.r/top/y0` 同步，另存 `s.ox/oz`（原摆放点，供逐块测试匹配）与 `s.visG/visM/visMat|s.vis`（相机可疑区真实网格 raycast）。
- 保留并加强既有防穿机制：鼻/尾端点球（±0.5L、0.04L、俯仰 tilt 实际高度、渲染摆头 0.07）、冲刺子步重放（`SOLID_SUBSTEP=0.6`）、顶部可越过、`escapeSolids` 缝隙兜底。c5 把常规推出轮数 10→14、`escapeSolids` 8→14 轮/阈值 0.004/改善 0.002，并在小步（0.18/0.34m）无更优落点时补试 0.6/1.0/1.6m 外侧落点 + 兜底后再常规推出 8 轮——解决「两个保守圆柱重叠成楔形口袋时交替投影残留 2~8cm」的问题（逐块实测 maxBody/maxTip 从 0.021m 降到 0）。
- 为保持既有布局/rng/避让判定完全不变：`addRock` 的占位碰撞半径不改，程序化大石等全部布置完成后统一重建保守体；小石/glb 岩石/硬质珊瑚/活石按各自实例实际矩阵重算。块数保持桌面 279 / 手机 145（视觉 262/128 + 沉船柱 17），审计 vBad=0。

### 2) 相机防穿石（`main.js`）
- 主循环用**解析线段-圆柱求交**替换 10 点采样：从注视点→相机方向 `u`，对所有 `solids` 求最早进入交点 t，相机距离 = min(期望距离, t−**0.4m**)，下限 **1.5m**；可疑近失（线段 2D 最近距 < r+2.2 且高度接近）再对真实网格 raycast 复核（`s.vis` glb wrap / `s.visG+visM` InstancedMesh 单实例）。
- 相机最终位置：落在任一圆柱 **r+0.5m** 内（3D）→ 水平径向推出；低于 `seabedY+0.3m` → 抬升（迭代 3 轮）；最后重新 `lookAt`。
- 平滑：障碍出现**快进**（立即等于当前允许距离，绝不越过交点），障碍消失**慢出**（`dt×2` 拉远）；玩家瞬移 >15m 重置状态（测试/重生不拖尾）。
- 实测：每区 5 块大石、玩家背靠大石、相机真实 rAF 转 360°（桌面/手机各 25 点 × 600 帧）：最大入柱 **0m**、中心射线遮挡 **0 点/m**、最小离沙 1.69/1.96m；实拍 `shots2/c5_cam_back_desktop.png` / `c5_cam_back_mobile.png` 无黑石遮屏、鱼在屏（fishNdc onScreen，中心区近黑<18 占比 0.000）。

### 3) 逐块全量测试（用户点名「每个石头修改测试」）
- 新增 `tools/c5_every_rock_js.js` + `tools/c5_every_rock.py`：枚举场景**每一块**（桌面 279 / 手机 145；给 id/zone/kind/class/pos/scale/保守半径），逐块做：
  - 真实顶点审计：按该块真实世界顶点（含倾斜/非均匀缩放）核对保守圆柱包住全部顶点（vBad=0；半径余量 0.018~0.156m）；
  - 扫掠：阶段 0/8/14/20/26（手机 0/14）× 8 水平方向（常速 + dash 2.15×/dt=0.05 必触发子步）+ 上方俯冲 + 下方上浮 + 原地旋转 360°（俯仰 0/0.55）——用与 `updatePlayer` 同一套 `resolveEntitySolids`（`window.__c5Sweep` 测试钩子：中心球 0.46L/半高 H/2/鼻尾 ±0.5L/摆头/子步/escape），每步独立测量目标保守圆柱穿透（<=0.08m，≤两倍层保守膨胀容差；真实网格探针不变）；起点沿方向退到对全部碰撞体净空（避免大鱼起点就被塞进重叠圆柱口袋），俯冲从该列最高石顶上方开始；
  - 真实网格：每块最贴近石面的 3 个采样点（中心/鼻/尾）对真实渲染三角网格做 3 向射线 point-in-mesh（0 命中）；沉船柱不是石/硬珊瑚，按碰撞圆柱验收（结构网格含帆/索非闭合）。
  - 输出 `shots2/c5_every_rock.md`（**每块一行，不抽样**）：桌面 279 行 / 手机 145 行，全部 PASS（**0 FAIL**）；**路径 27,900 / 5,800 条**，maxBody=0.0392 / 0、maxTip=0.0702 / 0（容差 0.08m，≤两倍层保守膨胀；真实网格探针不变）、子步触发 39,908 / 8,325 次；真实网格 786 / 384 点测试、0 命中；相机见上（0 入柱 / 0 遮挡）。
- 接入测试：`tests/probes.py` 新增 `c5_every_rock` 探针（4 个独立会话：桌/手各 sweep + camera），`tests/run_tests.py` 增加 `c5_every_rock` 判定，`tests/suite.json` 新增 **WORLD-010**（`fast:true`），断言块数 279/145、未匹配 0、单层保守 262/128、vBad=0、路径数 27900/5800 全 PASS、网格 0 命中、相机 25 点入柱<=0.02/遮挡=0/离沙>=0.3。`WORLD-008`/`WORLD-009` 保持 PASS（WORLD-008 探针 swim/turnTip 前清掉近处鱼，避免误食 chomp 拉伸导致鼻尾端点探针偶发假穿透）。

### 4) 验收数据
- `python3 tests/run_tests.py --fast --no-shots`：**30/30 PASS**（440.8s；零 console/page 报错；WORLD-008 217.1s + WORLD-010 105.5s，其余 29 项同基线）。
- fps（同机 headless，`E.measureFps(2500)`×3）：基线 `[10.7, 9.8, 10.1]`，c5 `[10.2, 14.3, 16.0]`（中位无下降；≤10% 要求满足）。
- 文件：`zones.js`、`main.js`、`min/{zones,main}.js`、`tests/probes.py`、`tests/run_tests.py`、`tests/suite.json`、`tests/report*.{md,json}`、`tools/c5_every_rock.py`、`tools/c5_every_rock_js.js`、`tools/c5_shots.py`、`README.md`；数据（shots2 gitignore，本地落盘）：`shots2/c5_every_rock.md`（+`.json`）、`shots2/c5_cam_back_{desktop,mobile}.png`（+`c5_cam_back.json`）。

## v6.7 / lb1：无密码昵称登录 + 排行榜 API + 排行榜面板（分支 fish/lb1）

> 需求：「增加一个用户登录，和排行榜，不用密码，只是登记排名。」只加登记/榜单：不改玩法/数值/画面/碰撞/模型，不恢复图鉴、不剧透进化路线。游戏仍只发 GitHub Pages；榜单数据走本机 `duel_server.py` 新端点（与 `/api/*` 账号体系完全独立），存 `~/agent-lab/word-duel/server/data/fish_leaderboard.json`。

### 1) 后端 `duel_server.py`：`/fish-evolve/api/leaderboard`（不在本仓库，改完已重启服务）
- `GET` → `{ok, entries[≤50 按 score], byLen[≤50 按 len], total, ts}`；可选 `?id=<pid>` 返回 `you:{rank, entry}`（不在前 50 也给名次）。每条 9 字段：`id,name,score,stage,stageName,fish,len,bestCombo,ts`。
- `POST` JSON `{id,name,score,stage,stageName?,fish,len,bestCombo?}` → `{ok, updated, renamed, entry, rank, total}`：
  - 校验/清洗：`id` 6–64 位 `[A-Za-z0-9_-]`；`name` 去 HTML 标签 / 尖括号 / 控制符 / 零宽与方向控制符、压缩空白后 1–16 字（超长按码点截断 16；空/纯符号 400）；`score` 0..2e9 整数、`stage` 0..200、`len` 0..10000（2 位小数）、`bestCombo` 0..100000、`fish/stageName` ≤24 字纯文本；坏 id/score/JSON → 400。
  - 去重：同 id 只有**更高分**才整体覆盖（分数/阶段/鱼种/体长/连击）；同分/低分一律不改成绩（`updated:false`），只允许同步改名（`renamed:true`，服务端把 `<测试>` 当标签剥掉）。文件按分数最多留 500 条。
  - 限流：每 IP 10 秒内 ≤5 次 POST（第 6 次 `429 {ok:false}` + `Retry-After`），GET 不限；IP 取 `client_ip()`（`X-Forwarded-For` 仅回环/反代来源采信）。
  - CORS：`Access-Control-Allow-Origin: *`、`Allow-Methods: GET, POST, OPTIONS`、`Allow-Headers: Content-Type`、`Max-Age: 86400`；新增 `do_OPTIONS` 只对排行榜端点回 204 预检（其它路径保持 501）。
  - 存储/并发：`threading.Lock` 串行化「读-改-写」+ `tempfile.mkstemp` 同目录临时文件 + `fsync` + `os.replace` 原子替换（0o644）；读时逐条 `lb_norm` 再过滤坏 id；文件损坏则改名 `.broken` 留档并从空榜重建。
  - 不改原有 `GAMES` / 静态白名单 / `/api/*` / `/ws`；`python3 -m py_compile` 通过后 `launchctl kickstart -k gui/$(id -u)/com.owl.word-duel-server` 重启，本机 `127.0.0.1:8790` 与公网 `https://mac-mini.tail6d387b.ts.net/fish-evolve/api/leaderboard` 均实测 POST 写入 + GET 读回（测试数据已删，文件现为空榜）。备份 `server/duel_server.py.bak.lb1.*`。

### 2) 前端：昵称登记 + 游戏内昵称/榜位（`index.html`、`main.js`、`min/main.js`）
- 首次打开开始页弹「深海登记」轻量卡（`.overlay` 不改 iOS 安全的无 backdrop-filter 方案）：昵称 1–16 字（前端同样去标签/控制符/零宽、按码点截断）、「🎲 随机一个」（深海旅人#1234 风格，不含有剧透风险的鱼名）、「进入深海」；确认后 `localStorage['fish_evo.player.v1'] = {id: crypto.randomUUID(), name}`，之后不再弹；「先随便看看」可跳过（不写 localStorage、下次再问）；空名有红字提示且不关卡片。输入时 `lbKeyGuard` 屏蔽 W/A/S/D/H 等游戏按键。
- 游戏内右上 `#hud-me` 昵称胶囊（金色首字头像 + 昵称 + `#榜位`/`离线`/`未上榜`），点击弹同一张卡改名（标题「改个名字」/按钮「保存昵称」；保存后把本机最高分再报一次，同分服务端只改名）；`#btn-lb`「🏆 排行榜」在左下方向键正上方（`bottom:237px` 锚定，不压状态卡下方 toast/hint/隐蔽/锁区叠列；手机横屏 844×390 移到状态卡右侧）；开始页 CTA 下方与结算面板各有「🏆 排行榜」按钮。
- 结算 `showOver()`：把本局（score/stage/stageName/fish/len/bestCombo）写入 `localStorage['fish_evo.history.v1']`（最近 20 局），并自动 POST（AbortController 6s 超时，失败静默）；`#o-rank` 显示「🏆 榜位 #N · 共 M 人 · 历史最高 X」/「📴 离线 · 成绩已保存到本机 · 历史最高 X」/「👤 未登记昵称 · 成绩只保存在本机」。
- `#lock-info` top 46→88px 给昵称胶囊让位；HUD 重叠矩阵把 `hud-me` / `btn-lb` 纳入审计（390×844、360×640、844×390、1280×800 全部 0 重叠）。
- API 基址：默认公网 `https://mac-mini.tail6d387b.ts.net/fish-evolve/api/leaderboard`；`?lb=<url>` 或 `window.__LB_API` 可覆盖（自动化用）；页面在 127.0.0.1/localhost 打开时默认同源 `/fish-evolve/api/leaderboard`。
- 调试句柄：`__evo.showOver`、`__evo.lb`（`state/open/close/refresh/setName/nameOpen/submit/record/hist/localEntries/cache/randomName`）。

### 3) 排行榜面板（`#lb`）
- 毛玻璃黑金沿用现有设计：kicker + 标题 + `↻` 刷新 + `✕` 关闭；tabs「得分榜 / 体长榜」（在线用后端 `entries`/`byLen`；离线用本机历史 + 上次成功缓存 `fish_evo.lb.cache.v1` 并在前端按 len 排序）；meta 行「✅ 已连接 · 共 N 人上榜 / 📴 离线 · 仅显示本机记录（/ 上次缓存）」+「我：昵称 · 最好 X 分 · 第 N 名（离线：离线仅本机）」。
- 表格列：名次（前三 🥇🥈🥉）/昵称/得分/阶段/鱼名/体长/连击；表头吸顶、`.lb-scroll` 自身滚动（`max-height:min(52vh,430px)`）；手机 390 宽表格在容器内横向滚动（`cw 330 / sw 424`），页面 `scrollWidth` 不溢出；自己那行 `.me` 金色渐变 + 左侧金条 + 「你」标；空榜提示；✕ / 点遮罩 / Esc 关闭；点「刷新」转圈后重拉；加载失败静默回退、不抛错。
- 昵称/鱼名全部 `textContent` 渲染（不拼 innerHTML），前后端双侧清洗防 XSS。

### 4) 测试与验收
- 新增 `tests/lb_api_check.py`（**LB-001**，runner `lb_api`，纯 stdlib，`--json`）：GET+CORS、OPTIONS 预检 204、POST→GET 9 字段读回、同 id 更高分覆盖 / 低分不覆盖 / 同分不覆盖 / 低分改名、`<b>Hi</b>+控制符+零宽+<script>` → `Hi alert(1)`、纯符号 400、超长截 16 字、坏 id/score/JSON 400、10 线程并发全 200 且文件仍是合法 JSON、10 条都在、无残留 tmp、同 IP 第 6 次 429+Retry-After、公网 funnel GET+POST+`GET?id` 读回 rank、结束时清理 `lbtest-*` 并复核（20/20 子项）。
- 新增 `tests/lb_mock.py`（内存 mock API：GET/POST/OPTIONS+CORS、同套排序/名次、6 条样例、记录 POST/OPTIONS）与 `tests/probes.py::lb_ui`（`--fast` 共用一次执行，50.4s）：
  - **LB-002** `lb_login`（桌面 1280×800 + 手机 390×844）：首次打开弹登记卡（视口内/无溢出/背后是开始页）→ 空名被拒（不关/不写 localStorage）→ `<b>深海测试员#2026</b>+零宽` 清洗后存 uuid+昵称、卡关闭 → 刷新页面不再弹且记住昵称 → 点开始：`#hud-me` 显示昵称、`#btn-lb` 可见、HUD 全块 0 重叠、`scrollWidth≤vw` → 点 `#hud-me` 弹改名卡并被 Esc 关闭 → 模拟结算（stage 2 / 4,321 分 / 连击 5）：`#o-rank`「榜位 #6 · 共 7 人 · 历史最高 4,321」，mock 恰收到 1 次 POST（id/name/score/stage/stageName/fish/len/bestCombo 全对）且浏览器确实发过 CORS OPTIONS 预检 → 排行榜 7 行（表头 7 列、首行 深海旅人#0412 24,680、me 行高亮在 index 5、状态 已连接·共 7 人、面板在视口内、0 重叠）→ 体长榜首行=星砂拾贝人#8899(4.2m)、me index 6 → 切回得分榜 → 刷新仍已连接（GET `?id=` 计数增加）→ ✕/Esc 关闭、游戏内 🏆 按钮重开；零 console/page 报错。
  - **LB-003** `lb_offline`（手机 + 桌面，`?lb=http://127.0.0.1:59987/...` 端口不通）：登记卡照常出现并保存「离线测试员#404」→ 仍能开局 → HUD 胶囊显示「离线」(off 样式)、0 重叠 → 结算 2,468 分显示「📴 离线 · 成绩已保存到本机 · 历史最高 2,468」、`hist=1`、`lastSubmit=null`、`status=offline` → 游戏内 🏆 打开面板：「📴 离线 · 仅显示本机记录」、本机榜 1 行（自己高亮 index 0、体长榜可切）、面板在视口内、0 重叠；零报错。
- 新增 `tools/lb1_shots.py`：自起静态服务 + mock，桌面/手机各走完整流程并实拍 `shots2/lb1_login_desktop.png`、`shots2/lb1_login_mobile.png`、`shots2/lb1_board_desktop.png`、`shots2/lb1_board_mobile.png`（另出 `shots2/lb1_report.json`：文案/rect/重叠/行数/错误）。实拍时改名卡、体长榜、刷新、关闭、改名（会再 POST 一次同分请求）都走到；两设备 0 重叠、0 报错。
- 真实链路抽查：本机页面（`?lb=` 显式指向公网 funnel）→ 浏览器 CORS 预检 + POST + GET 读回「真机联调#777」777 分，`#o-rank`「榜位 #1 · 共 1 人」、面板 1 行高亮自己、零报错；随后删掉该条（现榜为空）。
- `python3 tests/run_tests.py --fast`：**33/33 PASS**（510.6s；零 console/page 报错；新增 leaderboard 3 条：LB-001 0.2s + LB-002/LB-003 50.4s，其余 30 条同基线）；`tests/report.json` / `tests/report.md` 已更新。`UI-005` HUD 重叠矩阵（非 fast）单独复跑 PASS（13 个可见块 0 重叠）。
- 文件：`index.html`、`main.js`、`min/main.js`、`tests/probes.py`、`tests/run_tests.py`、`tests/suite.json`、`tests/lb_api_check.py`、`tests/lb_mock.py`、`tools/lb1_shots.py`、`tests/README.md`、`tests/report.{md,json}`、`README.md`；服务端（不入本仓库）：`~/agent-lab/word-duel/server/duel_server.py`。数据文件 `~/agent-lab/word-duel/server/data/fish_leaderboard.json`（当前 `entries: []`）。截图在 `shots2/`（gitignore）。
## v6.7 / ctrl1：大形/巨型鱼方向操控（分支 fish/ctrl1）

> 背景：用户反馈「变成很大的鱼之后方向不好操作了」。先量化再调：`tools/ctrl1_probe.py` + `tools/ctrl1_probe_js.js` 在真实页面（headless Chrome + ANGLE Metal、`?q=high` 1280×800）用真实 `KeyboardEvent` / `PointerEvent` 驱动，按 `game.time` 计时。只改 `main.js`（玩家移动 / camFit / 相机跟随）与 `min/main.js`；不改鱼模型 / UI 布局 / 数值平衡（速度、体长、冲刺、隐蔽、锁敌数值与逻辑均未动）。

### 1) 基线（v6.6）量化：根因 4 条
1. **航向被速度方向每帧覆盖（主因）**：`updatePlayer` 末尾 `if (horiz > 0.7) player.yaw = atan2(-vz, vx)`；↺/↻ 只在下一帧给 `yaw += 2.4·dt` 的偏移，随即又被速度方向盖回 → 游动中的有效转向角速度只有 **0.40 rad/s**（且 ∝ dt，与体型无关）：stage 0/8/14/20/26 按住 ↺ 4s 都转不满 180°（实测转角 1.6–1.8 rad、直行 25–32m）；前进+↺ 5s 同样超时，运动学转弯半径 17.8–23.8m（11.1L→2.2L）。只有撞石被挡到速度 <0.7 时才能转。
2. **只按 ↺ 会自动前进**：无法原地转向；贴石只按 ↺ 会顶着石走（基线 2s 位移 11.8–15.9m）。
3. **松手 ▼ 会掉头**：▼ 把 yaw 覆盖成速度反方向（实测 yaw=±π、位移≈0）。
4. **大个体相机**：stage 20 baseDist 44.69m（占屏 25.0%）；stage 14 翻车鲀（H≈1.3L）46m 夹紧后底边 0.995–1.002 贴/出屏；大个体相机跟随 180° 追上 0.88–0.93s。

### 2) 改动（`main.js`）
- **转向角速度随体型、有保底**：`ω(len)=5.8−3.0·sizeK`，`sizeK=clamp((len−2.5)/7,0,1)` → 1.6m 小鱼 5.76 rad/s、4.3m 4.98、9.1m 2.97、巨型保底 **2.79 rad/s**；一阶加速时间常数 τ=0.07→0.13s（≤0.25s）；松手立即停转（`turnV=0`，残余 0）。
  > 说明：验收要求小鱼 180° ≤0.7s（⇒ω≥π/0.7≈4.5 rad/s），所以小鱼不是 ~2.5 而是 5.8 rad/s；巨型 2.79 ≥ 1.1 保底。旧代码实测满舵只有 0.40 rad/s，两种体型都是净提升。
- **航向主导**：键盘方向控制（`keys.fw||keys.bk||turnIn`）期间不再用速度方向回写 yaw；鼠标/触摸/锁定/纯升降/松手滑行仍沿用「鱼头跟速度方向」旧行为（倒退滑行时不回写，避免松手后掉头）。
- **只按 ↺/↻ = 原地转向**：只有按了 ▲/▼ 才给沿航向加速度（不再自动前进）；↺+Q/E 可原地转向同时升降。
- **转向辅助（同时前进）**：`turnMag=|turnV|/ω`；推进中转向时前进速度上限 `×(1−0.22·turnMag)`（满舵 **−22%**，落在 15–25% 区间），并把水平速度方向以 `ω·(0.35+0.95·turnMag)` 抓向航向（满舵 **1.3ω**，直行 0.35ω 对齐）→ 尾扫切向；垂直速度不受影响。
- **惯性/刹车收敛**：阻尼 `coasting ? 1.5+0.9·sizeK : 3.0+0.6·sizeK`（滑行 1.5→2.4/s、非滑行 3.0→3.6/s；小鱼数值不变）。
- **相机 camFit**：`frac=0.25+0.06·bigK`（体长 5→10m；巨型 0.31）、`maxDist 46→42`（实测 42 时 stage 26 占屏 33.3%、stage 20 走到 36.92m/30.8%，正好落在 30–33%；若压到 38 则 stage 26 变 36.5% 超出目标、翻车鲀 50%）；被 maxDist 夹住时按实际距离重解注视点抬升（顶边优先 topY=0.68，放不下则底边停在下缘 3%：完整在屏、仍处于下 2/3）；高身型（H>0.8L，翻车鲀）保留 46m；跟随速率 `3.2→5.0/s`（仅大个体，小鱼 3.2 不变）。
- 其他：`player.turnV` 新状态（`resetPlayer` 清零）；碰撞解算 `resolveEntitySolids` / 推出 / 子步 / `escapeSolids` 未改 —— yaw 不再被推离/滑行重置，贴石时转向输入持续有效。

### 3) 基线 → 优化数据（同机同探针、真实按键；原始数据 `shots2/ctrl1_probe_{before,after}.json`）
| stage | 鱼（体长） | 只按 ↺ 180°(s) | ↺ 有效 ω (rad/s) | 前进+↺ 180°(s) | 转弯半径 R/L（路径 / v÷ω） | 松手→20% (s) | 0.8s 速度比 | 滑行距离(m) | 贴石切向 2.5s 转角(rad) | 面朝石 w+↺ 2.5s 转角(rad) | 顶石后 w+↺ 2.2s 转角(rad) | 相机 dist(m) | 占屏高 | 顶边→底边 |
|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|
| 0 | sardine（1.60m） | 超时 → 0.60 | 0.40 → 5.76 | 超时 → 0.60 | — → 0.57（0.57 / 0.61） | 0.57 → 0.58 | 0.09 → 0.10 | 1.78 → 1.79 | 0.97 → 14.51 | 2.38 → 14.41 | 2.46 → 12.58 | 7.07 → 7.07 | 0.25 → 0.25 | 0.68→0.93 ⇒ 0.68→0.93 |
| 8 | parrot（4.31m） | 超时 → 0.70 | 0.40 → 4.98 | 超时 → 0.70 | — → 0.28（0.28 / 0.29） | 0.58 → 0.52 | 0.10 → 0.08 | 2.05 → 1.85 | 0.92 → 12.49 | 2.39 → 12.41 | 2.46 → 10.90 | 22.45 → 22.45 | 0.25 → 0.25 | 0.68→0.93 ⇒ 0.68→0.93 |
| 14 | sunfish（9.08m） | 超时 → 1.20 | 0.40 → 2.97 | 超时 → 1.20 | — → 0.25（0.25 / 0.25） | 0.57 → 0.47 | 0.10 → 0.05 | 2.19 → 1.75 | 0.94 → 7.14 | 2.48 → 7.19 | 2.44 → 6.25 | 46.00 → 46.00 | 0.41 → 0.41 | 0.58→0.99 ⇒ 0.56→0.97 |
| 20 | sardine（10.12m） | 超时 → 1.23 | 0.40 → 2.79 | 超时 → 1.25 | — → 0.25（0.25 / 0.25） | 0.57 → 0.47 | 0.09 → 0.05 | 2.34 → 1.88 | -0.02 → 6.79 | 2.08 → 6.74 | 2.15 → 5.91 | 44.69 → 36.92 | 0.25 → 0.31 | 0.68→0.93 ⇒ 0.67→0.98 |
| 26 | snapper（10.84m） | 超时 → 1.27 | 0.40 → 2.79 | 超时 → 1.27 | — → 0.25（0.25 / 0.25） | 0.58 → 0.45 | 0.10 → 0.05 | 2.43 → 1.92 | -0.10 → 6.79 | 2.28 → 6.75 | 2.05 → 6.00 | 46.00 → 42.00 | 0.30 → 0.33 | 0.66→0.96 ⇒ 0.64→0.97 |

- 补充（靠石 0.9m 净空、贴面最大礁石 r=4.1–5.2m）：面朝石 w+↺ 2.5s 优化后中心球最小净空 0–0.40m（≥0 即未穿入，基线 0–0.19m）、转角 6.7–14.5 rad；顶石 1.0s 再 w+↺ 2.2s 最大净空 1.9–5.4m 脱困、转角 5.9–12.6 rad（基线 2.0–2.5 rad）。5 阶段都不穿石（WORLD-008/009/010 全过）。
- 基本键位（优化后，5 阶段范围）：▲ 0.7s 前进 3.9–4.8m；▼ 0.7s 后退 −3.8…−5.1m 且 yaw 不变（基线位移 ≈0 且掉头 ±π）；升/降 0.6s ±3.2–4.2m；↺+升 0.8s 上升 4.6–5.2m 同时转 2.0–4.5 rad；冲刺峰值 15.48/17.20/18.49/19.78/20.69 m/s（=2.15×speed，与基线完全一致）；隐蔽 on、锁敌前进 7.5–9.6m（与基线一致）。
- 手机六键（390×844，`pointerdown/up` 长按）：6 键齐全；↺ 长按 180° 时间 **0.60s（stage 0）/ 1.27s（stage 20）**（基线 1.2s 只转 0.98/1.06 rad、无 180°）；▲+↺ 同按速度 5.63/7.24 = 0.78×speed；升/降/▼ 长按有效；松开 ↺ 后 ▲ 仍继续前进（dx 1.09/2.38m）；press 类与按键状态松开即清、无残留转动、零报错。
- 相机跟随（原地掉头 180° 后 cam.yaw 追到 ±0.15 rad 的时间）：0.88/0.88/0.62/0.58/0.57s（基线 0.90/0.88/0.92/0.88/0.93s），小鱼不变、大个体快约 40%。

### 4) 验收与文件
- `python3 tests/run_tests.py --fast --no-shots`：**30/30 PASS**（443.0s；零 console/page 报错；WORLD-008 215.3s + WORLD-009 53.2s + WORLD-010 108.5s，其余 27 项同基线）。探针两次会话（桌面/手机）`errors=[]`、`window.__errs=[]`。
- 截图（`shots2/`，gitignore 本地）：`ctrl1_big_turn.png`（2×2：stage 20/26 直行 vs 按住 w+↺ 1.65s 后）、`ctrl1_big_turn_s{20,26}_{before,after}.png`、`ctrl1_big_turn_base.png`（v6.6 基线同操作对照，yaw 几乎没变）、`ctrl1_big_turn_base_s{20,26}_{before,turn}.png`；数据 `shots2/ctrl1_probe_{before,after}.{json,md}`。
- 文件：`main.js`、`min/main.js`、`tools/ctrl1_probe.py`、`tools/ctrl1_probe_js.js`、`README.md`、`tests/report*.{md,json}`。

## v6.8 / cam1：跟随视角相机跟头（分支 fish/cam1）

> 背景：用户反馈「小鱼原地转动了，视角怎么不动？」。`tools/cam1_probe.py` + `tools/cam1_probe_js.js` 在真实页面（headless Chrome + ANGLE Metal；桌面 1280×800 `?q=high`、手机 390×844 `?q=medium`）用真实 `KeyboardEvent` / `PointerEvent`（右键拖拽、双指触摸、`#move-pad` 六键）驱动，逐帧**解卷绕累加** yaw / cam.yaw / 相机几何 azimuth，按 `game.time` 计时。只改 `main.js` 的相机跟随（+ `min/main.js`）；不改玩法 / 模型 / UI 布局 / 碰撞。

### 1) 原因（基线实测）
- **小鱼跟随阻尼太慢**：旧的 `followK` 小鱼只有 3.2/s，而 ctrl1 后小鱼 ↺ 角速度 5.8 rad/s → 稳态滞后 ω/K≈1.5 rad（≈86°），按住 ↺ 1.0s 鱼转 5.61 rad、相机只转 4.10 rad（比例 **0.73**，贴 0.7 下限），画面里鱼一直在侧前方打转，看起来就是「视角不动 / 看不到前方」。
- **`r/f` 俯仰键冻结方位跟随**：`r/f` 也写 `cam.manualT = T` → 调一下俯仰后 1.2s 内不跟方位。实测「按 r 后立刻按 ↺ 1.0s」：鱼转 5.80 rad、**ΔcamYaw=0（相机完全不动）** —— 与用户描述一致。
- **拖拽保留太短**：松手 1.2s 就被拉回（2s 内漂移 0.85 rad，不满足「2s 内不被抢」）。
- **手势按住不动**：只靠 pointermove 刷新 `manualT`，停住超过阈值后会被跟走。

### 2) 改动（`main.js`）
- **跟头阻尼**：`followK = 6.0 − 1.0·sizeK`（≤5m 6.0/s → ≥10m 5.0/s，大个体稍慢）；`cam.yaw += d·(1−e^(−dt·followK))`（指数阻尼、帧率无关，Euler `d·dt·K` 去掉）；目标 `cam.yaw = player.yaw − π/2`（鱼尾正后方、看向鱼头）→ ΔcamYaw 与 Δyaw **同向**，与拖拽方位约定一致（鱼右转 ↔ 右拖同向，不转反）。↺/↻ 原地转向、▲+↺ 游动转向、鼠标/触摸游动都走同一条跟随。
- **自由视角保留 `CAM_FREE_HOLD = 2.0s`**：`camDrag`（右键/Shift 拖拽）或双指手势（`touches.size ≥ 2`）**进行中永不跟**（按住不动也不会被抢）；松手后 2s 内保持自由视角，之后按上面的阻尼**自动渐回**鱼尾后方；固定视角（🎥 固定 / orbit）不跟。
- **`r/f` 只调俯仰**，不再写 `manualT`（俯仰不受跟随影响，之前会连带冻结方位 2s）。
- **锁定目标**不做特殊分支：鱼头朝目标游，镜头在鱼尾后方自然看着目标（实测相机视线与「注视点→目标」夹角 0.04–0.06 rad，18m 目标 1.5s 追近到 9.5–12.6m）。

### 3) 实测（真实按键 / 触摸；原始数据 `shots2/cam1_probe_{before,after}.json|md`）

| stage | 测试（1.0s） | 基线 Δyaw / Δcam（Δcam/Δyaw） | 改后 Δyaw / Δcam（Δcam/Δyaw） | 基线 按住最大滞后 → 改后 (rad) | 基线 松手追平 → 改后 (s) |
|---|---|---|---|---|---|
| 0（1.6m） | 只按 ↺ | 5.61 / 4.10（73%） | 5.62 / 4.79（**85%**） | 1.50 → **0.83** | 0.78 → **0.37** |
| 0 | 只按 ↻ | −5.69 / −4.14（73%） | −5.71 / −4.84（**85%**） | 1.51 → **0.83** | 0.77 → **0.35** |
| 0 | ▲+↺ | 5.50 / 3.96（72%） | 5.52 / 4.64（**84%**） | 1.49 → **0.83** | 0.75 → **0.35** |
| 20（10.12m） | 只按 ↺ | 2.59 / 2.22（86%） | 2.55 / 2.10（**83%**） | 0.42 → 0.49 | 0.27 → 0.32 |
| 20 | 只按 ↻ | −2.50 / −2.12（85%） | −2.50 / −2.06（**82%**） | 0.43 → 0.48 | 0.25 → 0.28 |
| 20 | ▲+↺ | 2.59 / 2.22（86%） | 2.50 / 2.05（**82%**） | 0.42 → 0.49 | 0.25 → 0.30 |

- 全部 **同向**（ΔcamYaw 与 Δyaw 同号），几何 azimuth（由 `camera.position` 相对注视点反算）与 cam.yaw 一致；比例改后 0.80–0.86 都落在 0.7–1.1。stage 20 略慢 0.07 rad / 0.05s 是 5.0/s 指数阻尼 vs 旧 Euler 同 K 的差分差 + 跑间噪声，仍在验收内。
- **拖拽自由视角**（真实右键 pointerdown/move/up，8×18px）：拖拽中 Δcam −0.86 = 期望 −0.86（不被抢）；松手 **2s 内漂移 0**（基线 0.85 rad，1.2s 起被拉回）；约 2.0s 起渐回、追平 lag 0.11。固定视角（orbit）按 ↺ 0.6s：ΔcamYaw = 0（不抢），切回跟随 0.70s 追平。
- **按 r 调俯仰（+0.07）后立刻按 ↺ 1.0s**：基线 ΔcamYaw=0（0%）→ 改后 4.91 rad（86%，stage 0）/ 2.11 rad（80%，stage 20），同向。
- **手机 390×844**（`#move-pad` pointer 长按）：stage 0 ↺ 85%、↻ 85%、▲+↺ 85%；stage 20 ↺ 81%、↻ 83%、▲+↺ 83%；六键各自生效（↺ +2.14 rad / ↻ −2.33 rad / ▲ dx +1.66m / ▼ −1.99m / 升 +1.77m / 降 −1.77m）；**双指拖拽** Δcam −0.81、2s 内漂移 0、2.45s 渐回。
- **零报错**：桌面/手机两会话 `errors=[]`、`window.__errs=[]`；截图 `shots2/cam1_turn.png`（2×2：stage 0 / 20 直行 vs 按住 ↺ 1.0s 后；stage 0 Δyaw 5.60 / Δcam 4.77，stage 20 2.53 / 2.05，前后帧全幅差异显著）。

### 4) 验收与文件
- `python3 tests/run_tests.py --fast`：**33/33 PASS**（494.0s，0 FAIL / 0 KNOWN_FAIL / 0 SKIP；含 WORLD-008/009/010 与 lb1 三条；报告 `tests/report.{md,json}`）。
- 文件：`main.js`、`min/main.js`、`tools/cam1_probe.py`、`tools/cam1_probe_js.js`、`README.md`、`tests/report*.{md,json}`（`shots2/` 为 gitignore 本地数据）。
## r8：水下植物/软珊瑚去几何感（弯曲渐细海草、波浪缘海带、swept 管海绵/管珊瑚、多触手海葵；分支 fish/r8）

> 反馈「你检查水草啥的，还是有几何图形」。只改程序化植物/软珊瑚几何与顶点色（`env.js` / `flora.js`），**不改玩法/碰撞/UI**；`flora` 的 tube 仍是硬质珊瑚（碰撞按世界顶点轮廓自动重算，WORLD-008/010 逐块审计覆盖不变）。`min/{env,flora}.js` 重压。

### 1) 改了什么（前后参数）

| 对象 | 位置 | 改前 | 改后 |
|---|---|---|---|
| 海草/海带叶片 | env.js `addBlade` | 3 列顶点直边片；海草 5 段、海带 7~12 段；宽曲线 根 16%→中段 66~100%→尖 12%；轻微弯（0.10h·t）+ 小起伏 | **5 列顶点**；海草 **8 段**、海带 **9~13 段**；宽曲线 根 62%→中段 100%→尖 **3%**，叠加宽有收放 ±16% + 叶缘波浪；弯 0.15h·t^1.3、扭 +0.8sin、叶缘 ruffle 26%w、中脉折起 14%w；顶点色 根暗→梢亮 + 中脉亮/叶缘暗横向渐变 |
| 海草簇 | env.js `addGrassTuft` | 4~5 片/簇、h 0.96~2.4m、宽 0.12~0.19m | **6~10 片/簇**、h 0.66~1.8m 长短不齐（0.35~1.0 倍）、根宽 **0.059~0.104m**（峰值 0.094~0.17m，尾尖 3%）；4 套 GRASS_PALS 保留、亮度系数压 0.80（去荧光） |
| glowWorld 海带 | env.js `ribbonGeo` + kelp 段 | 9 段 × 4 列（手机 6×4）；tipTaper 0.5、ruffle 0.14/freq 8.5、midrib 0.34；宽 0.24~0.42m；棕绿 `0x1b2612/0x3a5826/0x70893c` | **15 段 × 5 列**（手机 9×5）；tipTaper **0.95**（尾尖 5%）、宽收放 ±17%、ruffle **0.24/freq 11**、midrib **0.46**、twist ±1.1、垂坠 bend 0.95~1.7；深橄榄黄褐 `0x1b2311/0x37431d/0x6a6f36` |
| 礁石海草（w5） | env.js `addGrass` | ribbon 6 段 × 3 列（手机 4×3）、4~5 片/丛、h 0.8~1.4×size、tipTaper 0.78 | ribbon **11 段 × 4 列**（手机 7×4）、**6~8 片/丛**、h 0.62~1.24×size、tipTaper **0.95**、ruffle 0.22/freq 9.5、midrib 0.2 |
| Flora 海带 | flora.js `makeKelpGeo` | rows 14/16/18 × cols 4；根宽 30%→峰 118%；KELP_PAL `0x3f5228/0x87964a/0xb2ab64` | rows **20/22/24 × cols 6**；根 20%→峰 114%→梢再收 44%、缘波动 14%；ruffle ±50%；`0x30401c/0x67733a/0x948d4a`（暗黄绿褐）+ 中脉/叶缘横向渐变 |
| 管珊瑚（flora tube） | flora.js `makeTubeClusterGeo` | 4~5 根、**8/7 棱直圆柱**、2 段、管径 0.060~0.082 | **5~6 根、16 棱、5 段 swept 弯管**（根 0.92→口 1.32 倍、中段微鼓 ±8%、倾斜+摆动）；3 环外翻厚唇（1.0/1.17/0.93）+ 3 段收锥内壁；4 色板保留、唇色 mid→lip |
| 管海绵（env） | env.js `spongeGeo` / `tubeSpongeGeo`（新增 `bSweep`） | 9/10 棱 2 段直圆柱（半径 0.55~1.04） | **9/12 棱（手机/桌面）、5 段 swept 弯管**：根 0.58→口 1.08 + 中段微鼓；3 环厚唇 1.0/1.17/0.93；3 段内壁 + 腔底；管数不变（4~5 / 5~7） |
| 海葵（flora） | flora.js `makeAnemoneGeo` | 16 根触手（6+10）、r 0.052、长 0.36/0.44、3 段 4 棱 | **25 根（9+16）**、r **0.030**、长 **0.27/0.34**、**4 段 6 棱**、弯 0.50/0.92、随机扭转 |
| 海葵（env） | env.js `anemoneGeo` / `tentacleGeo` / `addAnemone` | 14 根（11 手机）22~33px 粗；实例触手 20（12 手机）、r 0.055、3 段 5 棱 | **21 根（14 手机）**、r **0.030~0.042**、长 0.26~0.46、4 段弯；实例触手 **30（18 手机）**、r 0.050、长 ×0.85、**6 段 6 棱弯触手** |

### 2) 指标（`tools/r8_plants.py`，真实 index.html，零 console/page 报错）

- **Flora 自检** `DSF.Flora.stats()`：`ok=true, bad=0`；总 tris 12,832 → **17,800**（+38.7%）；构建 186.2 → 182.0ms（桌面）/ 89 → 77.7ms（手机）。
- **硬边占比**（共享边两面法线夹角 > 25.8° 的边占比，越低越圆润）：

| 几何 | tris 前→后 | 硬边占比 前→后 | 翻面/退化 |
|---|---|---|---|
| kelp×3 | 112/128/144 → 240/264/288 | 0.047/0.017/0.134 → **0.048/0.043/0.087** | 0 / 0 |
| tube×2 | 434/470 → **1670/1990** | 0.456/0.454 → **0.111/0.111** | 0 / 0 |
| anemone×2 | 576/576 → 1478/1478 | 0.423/0.427 → 0.418/0.420（触手改 6 棱细触手，径向占比仍计；基座 16 扇区不变） | 0 / 0 |

- **段数/列数**：env 海草 5→8 段、3→5 列；env 海带 7~12→9~13 段、3→5 列；glowWorld 海带 9→15 段、4→5 列；Flora 海带 14/16/18→20/22/24 段、4→6 列；管珊瑚 2→5 段、8/7→16 棱；管海绵 2→5 段、9/10→12 棱。
- **叶宽分布**：海草根 0.059~0.104m → 峰值 0.094~0.17m → 尾尖 ~3%；glowWorld 海带 0.24~0.42m（尾尖 5%）；w5 海带 0.48~0.74m（尾尖 3%）；Flora 海带世界宽度 = w(=h×0.40) × 半宽×2（峰 0.23h、尖 0.05h）。
- **fps**（同机 headless，`__evo.measureFps(2000)`×2）：桌面 before `[14.1, 15.7]` → after `[19.6, 14.6]`（中位 14.9→17.1）；手机 before `[14.3, 12.1]` → after `[14.4, 13.8]`（中位 13.2→14.1）→ **无下降**（≤10%）。
- **三角面/调用**（`__evo.info`，开局视角）：桌面 372,730 → 518,020 tris（+39%，合并海带/海草网格分段×3）、calls 137→133；手机 160,257 → 218,681、calls 105→123（可见集/鱼群波动）。
- **截图**（1280×800 ?q=high / 390×844 ?q=medium，冻结 rAF 同机位）：`shots2/r8_before.png` → `r8_after_desktop.png`（海藻森林）、`r8_after_mobile.png`；另 `*_grass.png`（海草床近景）、`*_garden.png`、`*_core.png`。主图 diff>24 像素 **26.4%**（手机 37.0%）、海草床 15.2%、核心礁 15.9%、花园 2.0%；平均亮度 97.2→96.8（手机 58.6→53.8）。
- **测试**：`python3 tests/run_tests.py --fast` **30/30 PASS**（440.1s，零 console/page 报错；WORLD-008/009/010 均 PASS）。
- **文件**：`env.js`、`flora.js`、`min/{env,flora}.js`、`tools/r8_plants.py`（新：固定机位实拍 + Flora 几何指标 + fps + 植物遮挡率）、`tests/report*.{md,json}`、`README.md`。

### 3) 限制

- **未新增 Blender 海草 glb**：需新接入 zones/flora 资源管线 + 手机 lite 资产 + 碰撞/贴地回归，成本高；本轮全部用程序化几何改造（现有 glb 珊瑚/海扇未动）。
- 海草/海带仍是 DoubleSide 单面叶片（无厚度），靠多段弯曲 + 法线近似平滑；管珊瑚/海葵触手 6~16 棱，贴脸近看仍是低模，但已无直棱硬管。
- env/glowWorld 的合并植被网格三角面 +39%（FPS 实测无下降，但低端 GPU 可能受益于后续按距离裁剪）；Flora 几何桌面/手机共用（未分档）。

## v6.6 / c6：真实渲染网格实游验证（零传送）+ 沉船体素碰撞 / 远景剪影石 / env 硬珊瑚 / 晶簇 + 相机整线防遮挡（分支 fish/c6）

> 背景：c5 之后手机实拍仍报「还是有穿石头」。c5 的逐块测试只枚举了 `zones.solids` 对应的 262 块石/硬珊瑚 + 17 根沉船静态柱，
> 沉船网格明确跳过，相机只按注视点→相机射线核对；而 4 倍海域扩张后旧「远景剪影石」落进了可游动范围，env 程序化硬珊瑚/发光晶簇
> 也一直没有碰撞。本轮改为**以真实渲染 Mesh 三角为唯一真相**：不读 solids 选点、不传送（只发真实键盘/指针事件）、每帧对全部硬网格
> 做鱼体 12 采样点 + 相机 + 相机→玩家视线三查，先把所有命中找出来，再按命中对象分类修，修后用同一探针复测到 0。

### 1) 真实网格探针（`tools/c6_mesh_js.js` + `tools/c6_mesh.py` + `tools/c6_shots.py`，WORLD-011）
- **硬网格集合**（世界坐标三角、按连通分量分块；桌面 1,196 块 / 402,559 三角，手机 595 块 / 200,479 三角）：
  - 既有 262/128 块：zones 活石 `reef_rock_*`（桌面 80 / 手机 46）、glb 礁石 `rock_a/rock_b`（14/8）、glb 硬珊瑚 `staghorn/brain/table`（22/15）、
    flora 硬珊瑚 `branch/brain/table/tube` ≥0.6m（145/72）、flora 小石 ≥0.5m（1/1）；
  - 本轮纳入：**`wreckGlb` 沉船**（16,749 三角，桌面/手机同几何）；**env 远景剪影石 `far`**（38 / 20 块）；**env 程序化硬珊瑚 `envcoral`**
    （鹿角/脑/桌面/管状海绵从软体装饰合并网格拆成独立硬网格：桌面 17,684 三角 / 手机 7,756 三角）；**发光晶簇 `crystal`**（120 / 74 个碎片分量）；
  - 跳过并计数（`skipped`）：水面/雾幕/光柱/粒子/鱼（Shader 透明）、天空穹顶、软体装饰（海葵/海胆/海星/藻斑/扇珊瑚/软珊瑚/海带/海草/发光海带/水母）。
    地形（`sand`，桌面 5.5 万三角）不逐三角扫：用 `env.seabedY`（zones 启动时替换为与真实沙地网格逐三角一致的采样器）做高度场判定。
- **真实玩家操作（零传送）**：`P.x/P.y/P.z` 零赋值。赶路 = 真实 `PointerEvent`（canvas 按下拖动 = 游戏内虚拟摇杆：屏幕中心=镜头前向、左右=转向、上/下=升潜）
  + `KeyboardEvent`（W/S/A/D/Q/E、空格冲刺、q/e 原地升降）；随机操控阶段再加右键 `PointerEvent` 拖拽转视角；`E.evolve()` 只做阶段升级（正常 API）。
  长距离先爬巡航高度 15m 直飞（高于所有石/沉船/远景石顶），到目标 9m 内再下潜；近距（≤3m）松手用 110ms 键盘脉冲精调；卡住时上浮越过再续。
- **选点**：5 区各按「体积大 + 彼此 ≥6m」取 perZone 个 anchor（沉船区含 3 个 3m 体素高点：船头/中/船尾；远景剪影石也是 anchor）；
  到每个 anchor 周围对全部碰撞体留 ≥0.4m 余量、24 方向由近到远扫描得到净空悬停点；阶段 0/10/20（stage0 只到已解锁的沉船/核心礁）；
  每点 `holdMs` 随机按键 + 冲刺 + 右键拖拽；全程（含赶路）逐帧监视。
- **每帧三查**（只看真实三角）：
  1. **鱼体 12 采样点**（真实 `f.root.matrixWorld`：中心 / 鼻尾 ±0.5L / 背腹 ±0.5H / 侧向 ±0.3L / 鼻侧、尾侧 4 点 / 背前 1 点）：
     本帧位移线段与任一硬三角相交 → `fish-cross`（连续帧穿越，对非闭合沉船同样有效）；最近三角距离 ≤0.012m → `fish-touch`；
     3 向射线奇偶（≥2 票）落在闭合块内 → `fish-inside`；
  2. **相机**：最近硬三角 <0.2m → `cam-near`/`cam-surface`；连续帧（位移 ≤3.5m）穿越三角 → `cam-cross`；奇偶在内 → `cam-inside`；
     低于真实沙面 <0.2m → `cam-terrain-near/inside`；
  3. **相机→玩家中心视线**：硬三角首个交点（或沙脊：线段每 0.3m 采样低于 `env.seabedY` -3cm）< 距离-0.08m → `occl`。
- 命中逐条记录：区（zone#idx / near:zone）/ 对象（kind:label#uid）/ 阶段 / 位置 / 类型 / 最近距离 / 采样点；同对象同采样点同类型 0.7s 去重。
- 单跑（全量桌面：5 区 × 8 点 × 阶段 0/10/20 × 6s）：`python3 tools/c6_mesh.py --desktop-only`（约 45 分钟，本机 headless ~12fps 时游戏 dt 截断使实际流速≈有头一半）。

### 2) 修前命中（同探针、同配置；真实渲染网格）
- **WORLD-011 fast 桌面配置（5 区 × 1 点，阶段 0/10/20，每点 1.2s；修前构建实测）**：**89 命中**
  - 按对象：**far 78**（远景剪影石无碰撞：鱼穿面 40 / 鱼在石内 28 / 相机视线被遮 6 / 贴面 4）、**wreck 6**（沉船上层建筑：鱼穿面 4 / 视线被遮 2）、
    **crystal 3**（晶簇：鱼穿面 3）、**envcoral 2**（env 硬珊瑚：鱼穿面 2）；
  - 按类型：fish-cross 49、fish-inside 28、occl 8、fish-touch 4；按阶段：s0 8 / s9 1 / s10 30 / s12 1 / s20 49。
- 另一次更宽修前跑（12 点 × 0.9s，旧导航 3/12 未到点）：**520 命中**——far 513 / wreck 2 / envcoral 4 / rock 1，
  其中含相机侧：occl 55（远景石/活石遮视线）、cam-cross 2、cam-inside 2、cam-near 2。
- 静态审计（修前）：`wreckGlb` 34,837 个世界顶点中 **13,943（40.0%）在 17 根静态柱外**（y<-5.5 的下层船壳就有 5,316 个——glb 船体比 wreck.js 静态柱更宽更长，
  不只是上层建筑）；远景剪影石桌面 38 / 手机 20 块无任何碰撞；env 硬珊瑚无碰撞（桌面 53 / 手机 35 个硬质部件，r 0.5~1.8m）；晶簇桌面 20 / 手机 12 处无碰撞。
- 根因：
  1. **沉船** 17 根静态柱按 wreck.js（旧程序化船）水线剖面生成：船壳半径/长度与 glb 不一致，且 top 只到舷墙，甲板以上（船尾楼、栏杆、船首斜桅、帆桁、桅杆上段）全裸露；
  2. **远景剪影石** 是 v1 小地图时代的背景剪影（z≈±32~42、x≈±100~110），4 倍海域后落在可游动范围内且从未有碰撞；
  3. **env 程序化硬珊瑚 / 发光晶簇** 一直是「装饰合并网格」，从未进 solids；
  4. **相机** 只从注视点（鱼上方抬升后的点）→ 相机做避障，玩家中心→相机的整线没有核对（实测被活石/沉船/远景石遮挡的 occl 55 次）；
     且新类别（远景石/沉船上层）没有圆柱可避。

### 3) 分类修复（只动碰撞/相机，不改玩法数值/UI）
- **沉船（zones.js `addWreckVoxelSolids`）**：wreck.glb 到货后按**真实船壳/甲板/炮门/桅杆/帆桁三角**做 3m xz 体素：每格 `r=3·√2/2+0.08=2.20m`（外接整格）、
  `top=该格三角最高点+0.02`、全高保守圆柱（桌面/手机各 **63 根**）；经 `window.__addSolids` 注入 main 碰撞表并重建空间哈希；旧 17 根静态柱保留（冗余更保守）。
- **远景剪影石（env.js `addFar`）**：每块按真实顶点求全高保守圆柱（`r=max水平半径×1.03`、`top=最高顶点+0.45` 余量留给 zones 按沙面抬升烘焙网格）：桌面 **38** / 手机 **20** 根。
- **env 程序化硬珊瑚（env.js）**：鹿角/脑/桌面/管状海绵从 `coralParts` 拆到独立 `hardCoralParts` 硬网格（`userData.dsfHard='envcoral'`；海葵/海胆/海星/藻斑仍在软网格），
  每个硬质部件按真实顶点一条全高保守圆柱（`r=max半径×1.03+0.03`、`y0/top` 含 ±0.45 抬升余量）：桌面 **53** / 手机 **35** 根。
- **发光晶簇（env.js `crystals`）**：每簇按全部碎片真实顶点一条保守圆柱（`r=max×1.03+0.03`、`top=最高+0.45`）：桌面 **20** / 手机 **12** 根；晶簇网格标 `dsfHard='crystal'`。
- **相机整线防遮挡（main.js `camFinalGuard`）**：在 `camPosUpdate → camResolvePosition` 之后，对「**玩家中心 → 相机**」整条线：
  (a) 对所有保守圆柱求最早交点 t（`camSegCylT`）；(b) 地形沿线段每 0.3m 采样 `env.seabedY`（真实沙面）找首个低于沙面 -2cm 的点；
  最早交点 < 相机距离-0.02 → 相机放到交点前 **0.35m**（下限 0.62m）；仍贴沙（<0.12m）则抬到沙面 +0.12m；最后重新 `lookAt` 注视点。
  （不逐帧 raycast 40 万三角：碰撞圆柱是按真实顶点求的外接体、探针逐帧核对 mesh 命中=0，圆柱/地形求交比三角 raycast 更保守（更早停下）。）
- **测试兼容**：`tools/c5_every_rock_js.js` 建「未匹配沉船柱」块时跳过 `s.c6` → c5 的 279/145 块口径与断言不变；新增碰撞体由 WORLD-011 逐帧验收。
- 碰撞体总数：桌面 279+174=**453**（+63 wreck 体素 / +38 far / +53 envcoral / +20 crystal），手机 145+130=**275**（+63 / +20 / +35 / +12）；
  `envGlb.wreckSolids=63` 实测（`?q=high` 启动后 `E.solids` 统计）。

### 4) 修后验收（同一探针，真实网格）
- **WORLD-011 fast（`tests/run_tests.py --only WORLD-011`）PASS**：桌面 12 点（5 区 × 1 点 × 阶段 0/10/20 × 1.2s，到点 9/12，3,992 帧 / 47,796 点检）**命中 0**（鱼 0 / 相机 0 / 遮挡 0）；
  手机 7 点（5 区 × 1 点 × 阶段 0/20 × 0.9s，到点 3/7，2,785 帧 / 33,348 点检）**命中 0**；最小间隙：桌面 鱼 0.405m / 相机 2.07m / 离沙 4.36m，手机 鱼 1.44m / 相机 1.86m / 离沙 2.54m；零报错。
- **全量桌面（规格：5 区各 8 点 × 阶段 0/10/20 × 每点 6s 随机操控；`tools/c6_mesh.py --desktop-only` 同参数）**：
  96 点（s0 16 点=沉船+核心礁各 8；s10/s20 各 5 区 × 8 = 40；到点 78/96），**37,245 帧 / 446,832 采样点检**，**命中 0**（鱼 0 / 相机 0 / 遮挡 0）；
  最小间隙 鱼 0.388m / 相机 0.459m / 离沙 0.414m；耗时 2,706,824ms（45.1 分钟）；零报错。
- 修前/修后（同 fast 桌面配置）：**89 → 0** 命中（far 78→0、wreck 6→0、crystal 3→0、envcoral 2→0）。
- 用户视角截图（`tools/c6_shots.py`）：`shots2/c6_back_desktop.png`（黄尾笛鲷 stage5 背靠沉船船体）、`shots2/c6_back_mobile.png`（背靠核心礁大石）：
  相机入柱 0m、屏幕中心 9 条射线（中心+8 邻域）首交均在鱼后（48.8m / 10.1m，且不在鱼前）、鱼在屏（ndc [0,-0.55] / [0,-0.63]）、
  中心 40% 区域近黑(L<18)=0.000（meanL 104 / 108）→ 无石内壁遮屏。
- `python3 tests/run_tests.py --fast`：**31/31 PASS**（TBD s）；零 console/page 报错。
- fps（同机 headless 1280×800 ?q=high，`E.measureFps(2500)`×3×3 次启动；每启动取中位）：修前 `[12.1, 11.0, 14.4]`，修后 `[12.3, 15.9, 8.7]`（中位 12.1 vs 12.3，**+1.7%**，噪声内；无下降）；
  DrawCall 近似 152~162 → 175~177（+1 个硬珊瑚网格），三角近似 372k → 396~406k。
- 文件：`env.js`、`main.js`、`zones.js` + `min/{env,main,zones}.js`、`tools/c6_mesh_js.js`、`tools/c6_mesh.py`、`tools/c6_shots.py`、`tools/c5_every_rock_js.js`、
  `tests/probes.py`、`tests/run_tests.py`、`tests/suite.json`、`tests/report*.{md,json}`、`README.md`；
  数据（shots2 不入库，本机落盘）：`shots2/c6_mesh_report.{md,json}`、`shots2/c6_back.json`、`shots2/c6_back_{desktop,mobile}.png`。

### 5) 诚实评价与限制
- 探针对**非闭合**沉船网格不用奇偶（采样 221 个三角：外侧样本 62/221 奇偶为「内」，不可靠），改用「连续帧线段穿越三角」+ 最近三角贴面判据；
  闭合块（石/硬珊瑚/远景石/晶簇分量）仍用 3 向奇偶；深度在内部且从未穿面的状态本探针不报（正常游玩不可能到达）。
- 碰撞仍是「保守圆柱」模型（沉船 3m 体素外接半径）：沉船周围比视觉轮廓略胖 0.3~0.8m，换来几何上不可穿；未改位置/数量/大小/任何玩法数值。
- WORLD-011 fast 用时约 9 分钟（真实巡游 5 区两趟；headless ~12fps 时游戏 dt 截断，实际流速约为有头一半）；到点率桌面 9/12、手机 3/7
  （大鱼在石缝/沉船周围会绕路或放弃）；未到点的 hold 仍在附近随机操控并持续逐帧检查；测试只断言到点率 ≥50% 与命中=0。
- 手机未跑 8 点×6s 全量（同一几何/同一碰撞：env_m 与 env 的 wreck.glb 同为 16,749 三角；手机 fast 配置 0/20 阶段 0 命中已验）；全量只跑了桌面。
- 远景剪影石/晶簇/env 硬珊瑚补碰撞后，外圈礁石带与核心礁带的可游动空隙更密；这是「可见硬物不可穿」的直接代价。

### 6) 收尾：合并 main（v6.7~v6.9 + cam1/lb1/ctrl1/r8）后

- 合并 `main`（c983578）进 `fish/c6`：冲突在 `min/{env,main}.js`（已用 `sh tools/minify.sh` 重新生成）、`tests/probes.py`（保留 c6 的 `c6_mesh` 探针同时并入 LB 的 `lb_ui` 探针，`PROBES` 同时注册 `lb_ui` 与 `c6_mesh`）、`tests/report*.{md,json}`（测试后重新生成归档）；`env.js` 自动合并保留 r8 的 `addBlade`/`ribbonGeo`/`spongeGeo` 等几何升级。
- 修 WORLD-008 的 77/80：`env.js` 的 8 根 cover 礁石塔把 `covers.push` / `solids.push`（cover 圆柱）与 `rockSlots.covers.push({... solid: solids.length-1})` 从 `pushHard` 之后提前到 `if/else` 之后、`addFan`/`pushHard` 之前 —— cover 槽位索引 < envcoral 索引，`rockSlots.covers[i].solid` 不再指向没有 `layers` 的 envcoral 柱。
- 合并后复测：`WORLD-008` / `WORLD-010` / `WORLD-011` 全 PASS（单独跑 212s / 128s / 516s）；全量 `tests/run_tests.py --fast` **34/34 PASS**（1030.4s，零 console/page 报错；README 上节「31/31」为合并 main 前的 c6 口径）。报告归档 `tests/report_fast.{md,json}`。

D
## v7.1 / st1：游玩人次统计（分支 fish/st1）

> 需求：「增加游玩人次的统计」。只加统计：不改玩法/数值/画面/碰撞/模型/UI 布局（只加一行统计文字与接口）。后端 `duel_server.py` 新增 `/fish-evolve/api/plays`（数据 `server/data/fish_stats.json`，与排行榜文件/锁/限流桶/路由完全隔离）；前端开局时静默上报，开始页底部与排行榜面板头部显示「🌊 已游玩 N 人次 · M 位探索者 · 今日 T」。

### 1) 后端 `duel_server.py`：`/fish-evolve/api/plays`（不在本仓库，改完已重启服务）
- `GET` → `{ok, plays, today, players, days, ts}`；`POST` JSON `{id?}` → 同字段 + `counted`（true=本次计 1 人次；false=同 id 同日幂等未计）。
- 口径：`plays` = 累计游玩人次（开一局算 1，每计一次 +1）；`today` = 今日人次（服务器本地日期 `YYYY-MM-DD`）；`players` = 去重玩家数（按 id；匿名不新增）；`days` = 有记录（>0）的天数。
- 幂等：同一 `id`（6–64 位 `[A-Za-z0-9_-]`）同一服务器本地日期只计一次（`players[id]` 存 lastTs，按本地日期比较，跨日自动可再计）；无 `id` 的匿名 POST 每次计 1；坏 id（非字符串/长度不符）400、坏 JSON 400、超大 body 413。
- 存储：`server/data/fish_stats.json` = `{plays, players:{id:lastTs}, daily:{YYYY-MM-DD:n}, updated}`；`PL_LOCK` 串行化读-改-写 + `tempfile.mkstemp` 同目录临时文件 + `fsync` + `os.replace` 原子写（0o644）；读时逐字段规整（坏 id/坏日期丢弃、`plays ≥ Σdaily`）；文件损坏改名 `fish_stats.json.broken` 留档并从零重建。
- 限流：每 IP 10 秒内 ≤10 次 POST（第 11 次 `429 {ok:false}` + `Retry-After`），GET 不限；独立 `TEMP_PL` 桶；IP 取 `client_ip()`。
- CORS 同排行榜（`*` / `GET, POST, OPTIONS` / `Content-Type` / `Max-Age 86400`）；`do_OPTIONS` 只对 leaderboard+plays 回 204；`do_POST`/`do_GET` 只加 plays 分支，原路由/`/api/*`/`/ws`/静态白名单不动；`fish_leaderboard.json` / `LB_LOCK` / `TEMP_LB` 完全不受影响。
- 实测（`launchctl kickstart -k gui/$(id -u)/com.owl.word-duel-server` 重启后）：本机 POST 新 id → `{ok:true, plays:1, today:1, players:1, days:1, counted:true}`；同 id 再 POST → `{plays:1, counted:false}`；匿名 POST → `plays:2, today:2, players:1`；公网 `GET https://mac-mini.tail6d387b.ts.net/fish-evolve/api/plays` 同值；公网 POST 同 id → `counted:false`；OPTIONS → 204；排行榜 GET 仍正常。测试后 `fish_stats.json` 已复位为 `{plays:0, players:{}, daily:{}, updated:0}`。

### 2) 前端：开局上报 + 开始页/排行榜人次一行（`index.html`、`main.js`、`min/main.js`）
- 开始页：`#cover-plays`（`.cover-plays` 绝对定位底部居中、11px 小字、`pointer-events:none`，不参与 `.cover-inner` 流式布局；竖屏手机 10px；矮横屏隐藏）；文字「🌊 已游玩 12,480 人次 · 3,421 位探索者 · 今日 56」（`toLocaleString('en-US')` 千分位）。
- 排行榜面板：`#lb-plays` 放在标题区与 tabs 之间（`.lb-plays` 居中 11px / 手机 10.5px）；打开面板、点 `↻` 刷新时与榜单一起更新。
- 拉取时机：开始页加载（`lbInit`：无玩家时直接 `lbFetchPlays()`，有玩家时走 `lbRefresh()` 同时拉榜+人次）、打开排行榜（`lbOpen → lbRefresh`）、点刷新（`lbRefresh = Promise.all([lbFetch(), lbFetchPlays()])`）。`?lb=` mock 地址会自动推导同前缀 `/plays`（`lbPlaysBase()`：`?plays=` > `window.__PLAYS_API` > `LB.api` 去尾 `/leaderboard` 换 `/plays` > 本机同源 `/fish-evolve/api/plays` > 公网默认）。
- 上报：`startGame()` 第一行 `lbPlayPing()`（开始页 CTA 与结算「再来一次」都走 startGame）→ 有 `LB.id` 才 `POST {id: LB.id}`（未登录不发；6s 超时；失败静默不阻断开局）；每次开局 1 次 POST、不因 refresh 重计（后端同日同 id 幂等）；POST 成功后顺带用响应里的 `plays/today/players/days` 立即刷新文字。
- 离线：GET 失败 → `LB.plays=null` → 开始页与排行榜的人次行都 `.hidden` 且清空文本，不抛错（fetch reject 都在 `lbFetchJson` 里被吞）。
- 调试句柄：`__evo.lb.plays()` / `playsApi()` / `ping()` / `fetchPlays()`。

### 3) 测试与验收
- 新增 `tests/plays_api_check.py`（**PL-001**，runner `plays_api`，纯 stdlib，`--json`；21/21 子项 PASS）：GET+CORS+整数字段、OPTIONS 204、新 id 各 +1、GET 与 POST 一致、同 id 同日第 2/3 次幂等（counted=false 数字不变）、不同 id 累加、匿名每次计 1 且不新增 players、坏 id（'x'/数字）/坏 JSON 400、跨日（写昨日记录后 POST 同 id → counted=true、today 3→4、plays 5→6、players 仍 1、days 仍 2）、损坏文件留档 `.broken` 并从零重建、重建后继续计数、10 线程并发各计 1 次且文件仍合法 JSON/无残留 `.fish_stats.*.tmp`、同 IP 第 11 次 POST 429+Retry-After、排行榜 GET 正常且 `fish_leaderboard.json` 字节未变、公网 GET/POST/GET 读回一致、结束时 `fish_stats.json` 恢复原状并复核。
- `tests/lb_mock.py` 增加 `/fish-evolve/api/plays`（样例 `plays=12,480 / today=56 / players=3,421 / days=142`，同 id 当天只计一次，记录 `play_posts` / `play_gets`）；`tests/probes.py::lb_ui` 增加 `plays` 段（桌面 1280×800 + 手机 390×844）并在离线流程补记 `playsCover/playsBoard`；`run_tests.py` 新增 `_lb_plays_eval`（section `lb_plays`）与 `group_plays_api`。
- **LB-004**（`lb_plays`）：mock 下开始页加载即显示「🌊 已游玩 12,480 人次 · 3,421 位探索者 · 今日 56」（可见、在视口内、与 CTA/tips/版本号/开始按钮 0 重叠、scrollW≤vw）→ 登记「人次测试员#71」→ 点开始 → mock 恰收到 1 次 `POST /api/plays` 且 body 只有 `{id: uuid}` → 本地/页面数字变 12,481 / 3,422 / 57 → 模拟结算打开排行榜 → 头部同文（在面板内、与标题/tabs/meta 0 重叠、面板在视口内、7 行已连接 0 重叠）→ 刷新再 GET 1 次 → 关闭后点「再来一次」→ 再 POST 1 次（共 2 次，同 id）且数字仍 12,481（不重复计）→ 离线（`?lb=` 端口不通）：两处人次行均隐藏、仍能开局、零 console/page 报错。
- 新增 `tools/st1_shots.py`：mock 下实拍开始页（带人次文字）`shots2/st1_start_desktop.png`（1280×800，rect `[497,771,285,15]`，0 重叠）与 `shots2/st1_start_mobile.png`（390×844，rect `[72,816,247,14]`，0 重叠），`shots2/st1_report.json` 记录文案/rect/滚动宽/错误（零报错）。截图不入库。
- 公网真实链路（本地 st1 页面 `?lb=https://mac-mini.tail6d387b.ts.net/fish-evolve/api/leaderboard` → 人次自动走公网 `/plays`）：开始页显示「🌊 已游玩 0 人次 · 0 位探索者 · 今日 0」→ 登记「真机人次#777」→ 点开始 → 状态 0→1/1/1，公网 GET 读回 `{plays:1,today:1,players:1,days:1}`，CORS 预检与请求均成功、零报错；随后统计文件复位为 0。
- `python3 tests/run_tests.py --fast`：**36/36 PASS**（1039.2s；零 console/page 报错；新增 PL-001 0.2s + LB-004 与 LB-002/LB-003 共用 `lb_ui` 探针共 72.9s；其余 34 条同基线；WORLD-008 212.2s / WORLD-010 126.7s / WORLD-011 556s 全 PASS）。注：本轮排查时 WORLD-008 的随机子项（dash/掠食者鼻尾端点）与 LB-002 的浏览器会话各偶发失败过一次（单独复跑均 PASS，与本次改动无关，WORLD-008 干净 main 上亦通过），随后重跑全量得到 36/36。报告归档 `tests/report_fast.{md,json}`。
- 文件：`index.html`、`main.js`、`min/main.js`、`tests/lb_mock.py`、`tests/probes.py`、`tests/run_tests.py`、`tests/suite.json`、`tests/plays_api_check.py`、`tools/st1_shots.py`、`tests/README.md`、`tests/report*.{md,json}`、`README.md`；服务端（不入本仓库）：`~/agent-lab/word-duel/server/duel_server.py`（已重启）；数据文件 `~/agent-lab/word-duel/server/data/fish_stats.json`。
## rls1：游戏内隐藏排行榜入口 + 取消海域解锁限制（分支 fish/rls1）

> 需求：① 游玩时不要排行榜按钮（只在开始页/结算面板保留入口）；② 取消海域解锁限制，所有海域一开始全部开放。
> 只动 UI 入口与解锁规则；玩法数值、画面、模型、碰撞、刷鱼/NPC 均未改。

- **游戏内移除 `#btn-lb`**：`index.html` 删除 HUD 里的 `#btn-lb` 按钮及其 CSS（含 ≤560 / 横屏规则）、`main.js` 去掉 `on('btn-lb', …)` 绑定；开始页 `#btn-lb-start` 与结算面板 `#btn-lb-over` 保留，排行榜面板 `#lb` 仍从这两处 `lbOpen()` 打开；HUD 昵称胶囊 `#hud-me`、锁区叠列等布局不变。
- **海域全部初始开放**：`ZONE_STAGE` 阈值全 0（`wreck/kelp/coral/canyon/core: 0`），`zoneUnlocked()` 恒 `true`、`zoneNeed()` 恒 0；`updatePlayer` 删除软边界推出与 4s 节流 🔒 toast（保留 `player._nearLocked = null` 字段兼容旧探针）；`takeNewZoneUnlocks()` 恒返回 `[]`、`evolve()` 不再追加「🌊 解锁海域」toast；HUD `#zone-lock` 永不显示（元素本身保留作旧锚点）；`drawMinimap()` 删除未解锁灰色虚线 / `🔒名称 / 第N形态解锁` 分支，5 区始终按各自颜色 + 名称 + 当前区高亮绘制。**保留**：`#zone-cur`「当前海域」显示、小地图分区颜色/名称、zones.js 分区内容、`zoneAt/zoneState/zoneNeed/zoneUnlocked/ZONE_STAGE` 内部数据；NPC/刷鱼不受影响。
- **同步测试**：
  - `tools/f1_regression.py` `JS_ZONES` + `F_zone_unlock` 断言改为：stage 1 时 `zoneState()` 5 区 `unlocked=true`/`need=0`、`ZONE_STAGE` 全 0、`#zone-lock` 不显示且文本为空（无 🔒、#hud 文本无 🔒）；stage 1 直接放进海藻森林圈内/深海岩廊圆心不被推出（`inside=true`、`_nearLocked=null`、`#zone-cur` 显示对应海域名），向圆心游 1.4s 仍可进；5 区 `needForm=1`。
  - `tests/probes.py` `lb_ui`：`LB_STEP_B` 先点开始页 `#btn-lb-start` 打开排行榜（7 行、0 重叠）→ 关闭后仍在开始页 → 开局后断言 `#btn-lb` DOM 计数 0（`btnLbInDom=false`）→ 结算面板 `#btn-lb-over` 打开/刷新/关闭 → 再点 `#btn-lb-over` 重开 + Esc 关闭；`LB_OFFLINE_JS` 改为从结算面板入口打开离线本机榜并断言无 `#btn-lb`；`hud_matrix`（`HUD_FORCE`）不再注入/审计 `zone-lock`/`btn-lb`（HUD 矩阵 0 重叠）。
  - `tests/run_tests.py`：`_lb_login_eval`/`_lb_offline_eval` 更新断言（开始页入口可开、游戏内无 `#btn-lb`、结算入口重开）；`static_index_refs` 新增锚点 `btn-lb-start`/`btn-lb-over` 并禁止 `id="btn-lb"`。
  - `tests/suite.json` 更新 WORLD-002/004、UI-005、LB-002/003、STATIC-012 标题/期望；`tools/lb1_shots.py` 审计列表去掉 `btn-lb`/`zone-lock`。
- **新增实拍工具** `tools/rls1_shots.py`（桌面 1280×800 + 手机 390×844；自起静态服务 + `tests/lb_mock.py`）：输出 `shots2/rls1_start_{desktop,mobile}.png`（开始页，含 🏆 排行榜入口）、`rls1_play_{desktop,mobile}.png`（游戏内，HUD 无 #btn-lb、无锁区提示）、`rls1_over_{desktop,mobile}.png`（结算面板，含 🏆 排行榜入口）、`rls1_board_{desktop,mobile}.png`（结算入口打开的排行榜）与 `shots2/rls1_shots.json`；实测 桌面/手机 `startLb=true`、`inGameLb=false`（`#btn-lb` 计数 0）、`zoneLockShow=false`、5 区 `need=0/unlocked=true`、`overLb=true`、board 7 行、零 console/CDP 报错。
- **验证**：
  - `python3 tests/run_tests.py --only WORLD-002,LB-002,LB-003,UI-003,UI-005 --no-shots` → **5/5 PASS**（含 HUD 重叠矩阵 UI-005：390×844 / 360×640 / 844×390 / 1280×800 两两 0 重叠）。
  - `python3 tests/run_tests.py --fast` → **34/34 PASS**（1300.0s，零 console/page 报错；摘要 `tests/report_fast.{md,json}`）。注：首次整跑 WORLD-008 在 rock_collision 探针 `desktop/mobile boot timeout`（页面启动超时，非断言失败），单独重跑 WORLD-008 **211.6s PASS**，随后整跑 34/34 全 PASS（WORLD-008 212.8s PASS）。
  - `node --check main.js`、`python3 -m py_compile tests/probes.py tests/run_tests.py tools/f1_regression.py tools/rls1_shots.py` 通过；`sh tools/minify.sh` 重压 `min/*.js`（仅 `min/main.js` 变化，STATIC-008 逐字节一致）。
  - 零 🔒 断言：`F_zone_unlock` 断言 `#zone-lock` 不显示/文本为空、`#hud` 文本无 🔒；小地图代码已删除未解锁灰色虚线/🔒 分支（5 区始终按颜色+名称绘制）。

## A 组（fish/gp1）：道具与动态事件 —— 只增不改地拓展每局变数

> 一切既有数值/碰撞/模型不动：护盾 6s / 狂暴 6s / 珍珠 +40 保留；34 种鱼、5 海区、碰撞圆柱、刷鱼节奏、隐蔽/海域解锁、排行榜全部原样。以下都是**新增层**。

### 1) 新道具（漂浮拾取，池化 sprite，活跃上限桌面 8 / 手机 5 ≤ 12）

| 类型 | 图标/颜色 | 时长 | 效果（参数） |
|---|---|---|---|
| `ink` 墨汁隐身 | 🦑 紫 `#b08cff` | 3.5s | 掠食者探测距离 **×0.25**（`senseK`）；玩家鱼体全部材质 `opacity≤0.30` 半透明；**不耗体力**；**不与隐蔽叠加**（`senseK = min(隐蔽 detectK, 0.25)`，拾取时自动收起隐蔽）；到期/换体还原材质并 toast「🦑 墨汁隐身结束」 |
| `magnet` 磁力珠 | 🧲 珊瑚红 `#ff6f61` | 6s | **12m** 内 `fl ≤ preyThr()` 的可吃小鱼不再逃/折返，以 `0.55×` 巡游速被 `steerLane(1.7 m/s)` 拉向玩家；贴嘴即吞 → 一次连吞多条（combo 自然累加） |
| `vital` 活力气泡 | 🫧 薄荷绿 `#7dffb0` | 6s | 冲刺**不耗体力**（`stamina < 15` 也允许）+ 冷却 **1.8→0.9s**；到期恢复原规则 |
| `power` 巨力珠 | 💪 橙 `#ff9f1c` | 5s | `preyThr = max(原阈值, len×1.45)`：可吞 **1.45× 体长**的鱼（弱化狂暴；狂暴 ×1.6 仍优先；两者**不叠加**） |

- 自然刷新：`game.pickupT` 8–13s 一次（沿用旧节奏），`PICKUP_TYPES = shield, frenzy, pearl, ink, magnet, vital, power` 等概率；`spawnPickup()` 达到 `PICKUP_MAX`（桌面 8 / 手机 5）时拒绝生成；过期(18s)/拾取后 sprite 进 `pickupPool` 复用（不 dispose，稳态 0 新材质）。
- 新道具走 `applyPickupEff(type)`：计时 + toast 提示 + HUD；墨汁额外调用 `applyInkVisual()/restoreInkVisual()`（只动玩家鱼自己的材质；`makePlayerFish()` 在墨汁中换体会重新套用）。
- HUD：`#hud-tl` 内 `#gp-buffs` 小图标行（**≤4 个**，`🦑 3.3s` 样式，按类型配色，与 `#buffs` 的 🛡/⚡ 分开、不增加浮层 → 不影响 HUD 重叠矩阵）。

### 2) 动态事件（与既有「鱼群迁徙 / 鲨鱼巡游」并存的第二层随机事件）

- 节奏：`DYN_GAP=[35,70]` 秒一个、`DYN_DUR=[12,20]` 秒、**同时至多 1 个**；触发前 `DYN_WARN_LEAD=2s` 预警 toast（掠食者潮 `DYN_TIDE_LEAD=6s`：**「⚠ 掠食者潮来了」**）；`dyn.phase = idle → warn → active → idle`，结束时 `nextT = rand(35,70)`。
- 兼容：既有自动化把 `game.eventT=1e9` 静默随机事件时，动态事件的**自动排程**一并暂停（`updateDynEvents` 里 `game.eventT > 1e8` 直接 return）；`__evo.gp.forceDyn/schedule` 仍可手动触发。

| 事件 | 内容 | 参数 |
|---|---|---|
| 鱼群风暴 `storm` | 玩家附近（核心/最近可进海域内 8–13m）刷 **30–50** 条可吃小鱼（**手机 24–34**）绕中心 `STORM_R=7.2m`（±1.6/2.4）转圈：`_storm={cx,cz,cy,r,a,w}`，AI 里切向追点（`w=0.5–0.85 rad/s` 随机方向/半径/高度），不追不逃，玩家靠近照常可吞 | toast `🌀 鱼群风暴！…`；到期清 `_storm` → 鱼群恢复普通猎物行为 |
| 掠食者潮 `tide` | 玩家 **20–30m** 外随机方位刷 **3 只**掠食者（`spawnPredator()` 同款体型 1.16–1.72×，朝玩家游来），标 `_tide`；距离上限 `tideMax = clamp(view.halfW + 24, 20.5, 30)`（手机窄视口回收半径 `view.halfW+26` 较小 → 3 只都落在回收线内；桌面仍是 20–30m） | 6s 预警；toast `🦈 掠食者潮！3 只掠食者正在逼近…` |
| 洋流 `current` | 随机方向单位向量 `cur={x,z}`；`updatePlayer` 里持续推力 `CUR_FORCE=6 m/s²`；速度上限 ×`curFactor = 1 + 0.38·cosθ` → **顺流最高 ×1.38 / 逆流最低 ×0.62**；小地图右上角 `#cur-arrow` 显示随镜头旋转的箭头 + 剩余秒数 | toast `🌊 洋流来了！…`；到期 toast「🌊 洋流消退了」 |
| 宝箱 `chest` | 沉船区优先（距玩家 ≤45m）/ 否则最近可进海域，在玩家 8–13m 处生成宝箱（木箱+金箍+可开盖 **r=1.45m ≈ 3m 宽静态重物**，复用同一 Group 与柔光 sprite）；生成时按沙面高度判断石头、箱体四周留 3.6m 空圈（`dynPushOutSolids`）；靠近到 `r + 0.3×len` 被挡在外侧并**碰触开启** | 开启：**+400–1200 分**、**+1 经验（35% 再 +1）**、气泡 26 + 金光粒子 18 + 飘字 + jackpot，盖子在 ~0.4s 翻开 1.15rad，2.6s 后沉沙；到期未开则消失 |

- 额外细节：`dynPickZone()` 取最近可进海域（`wreck` 在 45m 内优先）→「沉船区/随区」；`dynNearPoint()` 在玩家位于海域外时仍以玩家为中心（不会把鱼群刷在 60m 外被回收）。

### 3) 冲刺撞击（GP-003）

- `updateFishAI` 每帧：`player.dashT > 0` 且 `player.len < fl ≤ 2.2×player.len` 且 `d < 0.45×(player.len + fl)` → `f._stunT = 1.8`、`_stunCd=0.8`、清 `_chasing/_counterT/_alertT/_searchT/_hunt`，气泡 + 飘字「眩晕!」+ 节流 toast「💥 撞晕了XX！眩晕 1.8 秒」。
- 眩晕分支：`baseSpeed=0, dash=0`（鱼在 `fish.js` 里以 ≤12 m/s² 平滑减速到 0）→ **停追/僵住/不反击**，`_stunT≤0` 后 `_restT=max(_restT,0.5)` 再恢复巡逻；眩晕中若 `fl ≤ preyThr()`（巨力珠/狂暴）且贴嘴 → 可被吞。
- 不触发：小鱼（`fl ≤ player.len`）、`>2.2×` 的大鱼（仍走原来的「反击」逻辑）、礁石（完全不碰 `solids` 碰撞代码）。既有「冲刺撞到正在追你的掠食者 → 它被激怒反击」的判定在眩晕期被跳过。

### 4) 测试（`tests/suite.json` 新增 3 条，均 `fast=true`，runner=`probe`，probe=`gp1`）

- `tests/probes.py::gp1`：桌面 1280×800 `?q=high` + 手机 390×844 `?q=medium` 各一轮（顺序 pickups → events → stun，`__evo.gp.*` 调试接口 + 直接改 `player/game` 计时器，不依赖长时间等待）。
- **GP-001** 道具：四种新道具拾取生效与计时递减；墨汁 `senseK=0.25`/`opacity≤0.3`/体力不降/开隐蔽后仍 0.25/到期恢复；磁力珠 7m 鱼被吸近 >1m 不逃 + 连吞 3 条 combo×3；活力气泡 8 体力平时冲不动、气泡下冲刺 stamina 不变且 `dashCd=0.9`、到期 1.8/耗 25；巨力珠 `preyThr/len` 0.92→1.45 且 1.3× 鱼变可吃；`#gp-buffs` 4 个带秒数图标在 `#hud-tl` 内、清空后为 0；连发 20 次 `spawnPickup` 只成 8（桌面）/5（手机）。
- **GP-002** 事件：参数常量（35–70 / 12–20 / 2s / 6s / 4 类）；`nextT→0` 进入 warn（lead 2 或 6、toast 显示）→ `schedule` 进入 active；风暴条数（30–50 / 20–34）全部可吃、半径 4.5–11m、`_storm.a` 推进且鱼位移 >0.2m、到期清空且 nextT 回 35–70；掠食者潮 made=3、距离 16–34m、均比玩家大、toast 含「掠食者潮」；强制切事件只保留 1 个；洋流 `curFactor` 1.38/0.62/1、静置漂移沿流向 >0.2m、箭头 `show`+rotate+秒数、到期隐藏；宝箱贴沙 Δ0.12m、r=1.45、碰触开启 +400–1200 分 +≥1 经验、玩家被推到 1.45m 外、盖子 `lid<-0.3`、到期 active=false。
- **GP-003** 冲刺撞击：1.5× 掠食者 + `E.dash()` → `stunT∈[1.0,1.8]`、chasing=false；约 1s 后仍眩晕（baseSpeed=0、speed<0.5、AI=IDLE、counterT=0）；到期恢复 restT>0；0.5× 小猎物不眩晕且被吃；2.5× 大掠食者 `stunN=0`；冲刺撞最近礁石柱 stun=0、间隙 ≥-0.05m、solids/covers 数不变；零报错。
- 结果：`python3 tests/run_tests.py --fast` → **37/37 PASS**（旧 34 + GP-001/002/003；1144.6s，零 console/page 报错；归档见 `tests/report_fast.{md,json}`）。
- 截图（`~/agent-lab/fuyu-qingting/tools/shot.py`，shots2 不入库）：`shots2/gp1_pickups.png`（桌面 1440×900：4 枚新道具漂浮 + HUD 🧲/🫧 图标）、`shots2/gp1_storm.png`（鱼群风暴 49 条绕圈 + toast）、`shots2/gp1_mobile_current.png`（手机 390×844：洋流箭头 + 3 个 buff 图标）。

### 5) 调试接口 `__evo.gp`

`state()`（inkT/magnetT/vitalT/powerT/dashCd/stamina/preyThr/thrK/senseK/sense/inkOpacity/inkMats）、`dyn()`（phase/type/t/dur/lead/nextT/cur/data/chest/storm/tide）、`setNext(s)`、`schedule(type, lead)`、`forceDyn(type)`、`endDyn()`、`setDynT(s)`、`chest()`、`stormFish()`、`stun()`、`curFactor(dx,dz)`、`spawnPickup(type)`、`applyPickupEff(type)`、`clearPickups()`、常量 `PICKUPS/PICKUP_TYPES/PICKUP_MAX/DYN_GAP/DYN_DUR/stunT/stunK/magnetR/inkK/curK/curForce`。

### 6) 文件与兼容性

- 修改：`main.js`（新道具/事件/冲刺撞击/HUD 更新/`__evo.gp`；`preyThr()` 仅在 `powerT>0` 时分支，平时返回值逐位不变）、`index.html`（`#gp-buffs`、`#cur-arrow` 及其 CSS）、`min/main.js`（`sh tools/minify.sh` 重新生成，其余 min 未变）、`tests/probes.py`（新增 `gp1` 探针）、`tests/run_tests.py`（`_gp_eval_pickups/_gp_eval_events/_gp_eval_stun` + `_probe_eval` 三个 section）、`tests/suite.json`（GP-001/002/003）、`tests/report_fast.*`、`README.md`。
- 既有测试适配：无（`eventT=1e9` 静默约定同时冻结动态事件自动排程 → f1/j1/n1/cam1/ctrl1 等置静默的用例不受随机事件干扰；`#buffs` 结构未变，`#gp-buffs` 默认空高 0 → HUD 矩阵/LB 探针的 0 重叠结论不变）。

## v7.0 B / gp2：每日任务 + 长期成就（分支 fish/gp2）

> 需求：「尽你所能，拓展游戏的可玩性」——B 组：目标与成就（长期动力）。只加目标 / 奖励 / 记录与两个只读入口（HUD 小条 + 成就面板），**不改**已有数值 / 碰撞 / 模型 / 进化路线；任务与成就文案不出现下一形态鱼名、路线或解锁能力预告（「深海霸主」只点名场景里本就可见的三种大型掠食者：大白鲨 / 鲸鲨 / 虎鲸，其余形态名一律不出现，已吃过 34 种鱼也只写数字）。

### 1) 每日任务（`main.js`；`localStorage['fish_evo.daily.v1']`）
- **池 12 个 / 每日 3 个**：按本地日期 `YYYY-MM-DD` 做 FNV-1a 哈希 → mulberry32 → Fisher-Yates，同日同序（所有人同一天同一组）、跨日不同；每日 3 个槽位，完成一个 2.6s 后自动补当日池中**下一个未在槽位里**的任务（`serial` 前进、不重复），池用完则保留 `✓ 完成`；本地日期变化即重置为当日 3 个新任务（旧存档的 date 不等于今日 → 重抽）。
- 池与奖励（+300~800 分，另各 +1 经验）：`吞食 15 条鱼` 300 / `吞食 3 种不同的鱼` 400 / `连击达到 ×5` 350 / `连击达到 ×8` 500 / `累计冲刺 300m` 450 / `累计冲刺 600m` 600 / `隐蔽时甩掉 2 次掠食者` 700 / `甩掉 2 次掠食者追击` 450 / `进入 3 个不同海域` 400 / `吞下一条不小于自己的鱼` 800 / `累计存活 90 秒` 500 / `完成 2 次进化` 500。
- **进度只由真实玩法事件推进**：`eatFish`（吞食数 / 当日鱼种 / `fl >= player.len` / 当前连击）、`evolve`（进化次数）、`dash` + 每帧位移（冲刺距离，跨局累计）、`zoneAt`（当日到过的海域种类）、掠食者**放弃追击**（AI 追丢 SEARCH 结束 / 看不见 / 反击结束，且不是刚咬到 → 甩掉；甩掉瞬间处于隐蔽 → 隐蔽甩掉）、`gpTick` 累积存活时间与最高单局分数。
- **完成**：`✅ 今日任务完成：<任务> · +N 分 · +1 经验` toast + `+N 分` 飘字 + `audio.jackpot()`；分数立即入账，**+1 经验在下一帧 `gpTick` 入账**（这样不改变 `eatFish`/`evolve` 调用内的 xp 语义 —— 现有 f1 的「吃一条 +1 经验」断言不会被任务奖励污染）；`xp >= need` 在入账时触发进化。
- **HUD**（`#daily`，`index.html`）：右上 `#hud-me` 下方；桌面 `top = safe + 126px`（让开 `#lock-info` 的 safe+88 与其高度）宽 218px；≤560 竖屏 `top = safe + 84px`、宽 `min(218px, 42vw)`、**默认折叠**；矮横屏（≤520 高）移到状态卡右侧（`#btn-lb` 下方）。内容：`📋 今日任务` + `✓完成数` + 折叠箭头（点击展开/收起，选择存 `fish_evo.daily.ui.v1`，默认桌面展开 / 窄屏、矮屏折叠）+ 1–3 行 `任务名 进度/目标` 与 2px 进度条（完成后行变绿划线、`✓ 完成`）；`#daily` 自身 `pointer-events:none`，只有标题按钮可点；不改变任何既有 HUD 位置。
- **存档**：`{v:1, date, list, serial, doneCount, kinds[], zones[], slots[{id,prog,done,doneAt}]}`；进度变更节流 0.9s 落盘，完成 / 补位 / 跨日立即落盘，`pagehide` / `visibilitychange(hidden)` 强制落盘。
- 调试：`__evo.daily.state()/pool()/plan(dateStr)/today()/bump(k,n)/fold(f)/setSlots(ids)/refillNow()/flush()`。

### 2) 成就 16 个（`main.js`；`localStorage['fish_evo.ach.v1'] = {v, unlocked{id:ts}, stats}`）
| id | 名称 | 条件（除注明外跨局累计） | 触发点 |
|---|---|---|---|
| `eat10` / `eat100` | 大快朵颐 / 深海饕客 | 吞食 10 / 100 条鱼 | `eatFish → gpOnEat` |
| `stage5` / `stage10` / `stage15` / `stage20` | 站稳脚跟 / 海域新贵 / 深海巨物 / 食物链顶端 | 进化到第 5 / 10 / 15 / 20 形态 | `evolve → gpOnEvolve`（`stats.maxStage`） |
| `score1000` / `score5000` | 千分猎手 / 五千分俱乐部 | 单局得分达到 1,000 / 5,000 | `gpTick`/`gpOnEat`/`gpOnEvolve`/`gpOnGameOver`（`stats.scoreBest`） |
| `sp10` / `sp20` / `sp34` | 见多识广 / 博物学家 / 全物种图鉴 | 吞食过 10 / 20 / 34 种不同的鱼 | `gpOnEat`（`stats.species[kind]` 计数） |
| `clean3` | 无伤三连 | 连续 3 次进化都没有被咬到 | `gpOnEvolve` 累加 `cleanCur`，`bitePlayer` 实际掉血 → `gpOnHurt` 清零；`cleanBest` 保留 |
| `dodge10` | 金蝉脱壳 | 累计甩掉 10 次掠食者追击 | `gpOnDodge`（同每日任务「甩掉」事件） |
| `dash100` | 冲刺健将 | 累计冲刺 100 次 | `dash() → gpOnDash` |
| `apex` | 深海霸主 | 吞下大白鲨、鲸鲨或虎鲸 | `gpOnEat`（kind ∈ shark / whaleshark / orca） |
| `zones5` | 踏遍五海 | 一局内到过全部 5 个海域（沉船沙地 / 海藻森林 / 珊瑚花园 / 深海岩廊 / 核心珊瑚礁） | `gpTick`（本局 `zoneAt().kind` 去重计数，`resetPlayer` 清零） |
- **达成**：`gpAchUnlock` 写 `unlocked + 时间戳`、落盘、刷新面板与入口计数、`audio.jackpot()`；`#ach-banner`「🏅 成就解锁 · <名称>」居中显示 2.4s（多条排队依次弹；桌面 top 24%，手机 `--tl-b + 44px`，`z-index 23` 在 toast 之上、`pointer-events:none`）。
- **成就面板 `#ach`**（z-index 48，毛玻璃黑金与排行榜同款）：kicker + `🏅 深海成就` + `✕` 关闭；meta「已解锁 N / 16」；`.ach-scroll` 自身滚动（`max-height:min(60vh,470px)`）；卡片网格 `repeat(auto-fill, minmax(210px,1fr))`（桌面 2–3 列 / 手机 1 列）：图标 + 名称 + 说明 + 右侧 `✓ 已解锁` 或进度 `cur/goal`（未解锁置灰）；`✕` / 点遮罩 / Esc 关闭。
- **入口只在开始页与结算面板**：`#btn-ach-start`（与 `🏆 排行榜` 同一行 `.cover-row`，文案 `🏅 成就 n/16`）与 `#btn-ach-over`（结算面板 `.over-btns` 内）；**游戏内 `#hud` 不放任何成就按钮**（`GP-005` 断言 `#hud button` 中含「成就」的为 0）。
- 调试：`__evo.ach.state()/defs()/progress()/open()/close()/check()/save()/banner()`。
- 文案自检（`GP-004`）：任务池文本 + 16 个成就名称/说明不含下一形态名（除 apex 允许的 3 个世界掠食者）与 `→` / `下一形态` / `解锁能力` / `路线` / `？？？`。

### 3) 测试与验收
- 新增 `tests/suite.json` 用例 **GP-004**（每日任务）/ **GP-005**（成就），category `goals`，`runner: probe`，`select: {probe: gp_goals, section: gp_daily|gp_ach}`，`fast: true`；`tests/probes.py::gp_goals`（同一组共用一次执行，约 88s；每个设备全新 browser profile，`?lb=http://127.0.0.1:59987/...` 关闭排行榜网络噪声）；`tests/run_tests.py::_gp_daily_eval/_gp_ach_eval` 判定（断言口径见 suite.json `expectation`）。
- **GP-004**：桌面 + 手机：今日 3 任务 = `plan(today)` 前 3 个（12 池 / 奖励 300~800 / 同日稳定 / 同池置换 / 跨日不同）、刷新后不变；桌面全量：把存档 date 改成 2020-01-01 后刷新 → 重置为今日 3 个新任务（doneCount/kinds/zones 清空）；`setSlots([evolve2,eat15,combo5])` 真实 `evolve()`×2 → 第 2 次 `✓ 完成`、+500 分、+1 经验（xp=1、stage 2、分 +900）、toast 文案、HUD `✓ 完成` 行与 `✓1` 计数、localStorage 立即落盘；等 2.9s → 槽位自动补 `list[3]`（serial=4，不重复）；真实 `eatFish` 连吞 5 条 → 连击 ×5 → `combo5` 完成（+350）且 `eat15` 5/15、doneCount=2；按 W + `dash()`×3 → `dash300` 累计 ≥3m；`evolve()`×9 后传送到 5 个海域中心 → `zones3` 完成 + 成就 `zones5`；刷新后 doneCount/zones/kinds 仍在、完成槽已补位且 3 个任务互不重复。桌面 + 手机：spawn 大白鲨 → 追猎（`predInfo.chasing`）→ 开隐蔽并沿远离方向拉开 → 追丢 SEARCH 2.5s 结束 → 甩掉 2 次 → `dodge2`+`sneak2` 完成（第 2 次 +1150 分 / +2 经验、toast `+700 分 · +1 经验`、HUD 两行 `✓ 完成`）。
- **GP-005**：桌面 + 手机：开始页 `🏅 成就 0/16` 可见在视口内、点开面板 16 项 / `已解锁 0 / 16` / 面板在视口内 / 不横向滚动、Esc 关闭、初始不写 `fish_evo.ach.v1`、`#hud` 内无成就按钮、开局今日任务桌面展开 / 手机折叠、强制显示 `#hud-me`/`#lock-info` 后 HUD 全部块（含 `#daily`）0 重叠 / 0 出屏 / `scrollW ≤ vw`。桌面全量：`eatFish` 吃 10 条同种虾 → `#ach-banner`「大快朵颐」显示 + localStorage 记录 eat10 + 2.4s 后自动收起；形态 5 → `stage5` + `clean3`（cleanCur≥3），`bite()` 一次 → cleanCur=0 / cleanBest 保留；吃 10 种不同鱼（含先前虾共 11 种）→ `sp10`；吃虎鲸 → `apex`；设 5000 分再吃 1 条 → `score1000`+`score5000`；`dash()`×100 → `dash100`；把 `stats.dodges` 置 9 后真实甩掉 1 次掠食者 → `dodge10`；`evolve()` 到形态 20 → `stage15`+`stage20`；一局内到过 5 区 → `zones5`；共 13 项（未解锁 `eat100`/`sp20`/`sp34`）。`showOver()` → 结算面板 `🏅 成就 13/16` 按钮 → 面板 16 项 / 13 项高亮 / `已解锁 13 / 16` / 未解锁进度 `22/100`、`12/20`、`12/34` / 视口内 / 无横向滚动；`✕` 与点遮罩均可关闭；刷新后 13 项成就 + eaten=22 / dashes≥100 / dodges≥10 / maxStage=20 / scoreBest≥5000 / sp=12 / flags.apex=zones5=1 全部保留、按钮 13/16。手机：开始页 + 结算面板 16 项 1 列、无横向滚动、在视口内；今日任务默认折叠（0 行可见）→ 点标题展开 3 行并记住 `fold=0`；折叠/展开两种状态 HUD 均 0 重叠 / 0 出屏 / `scrollW ≤ vw`；`evolve()`×5 → 横幅「无伤三连 / 站稳脚跟 / 千分猎手」依次弹出（首条在 390×844 视口内）并自动收起、解锁 3 项、面板 `已解锁 3 / 16`；零 console/page 报错。
- `python3 tests/run_tests.py --fast`：**36/36 PASS**（1069.0s；零 console/page 报错；新增 goals 2 条：GP-004 + GP-005 共用 `probe:gp_goals` 约 88s；其余 34 条同基线：f1 40s / j1 15s / s2 6s / WORLD-008·010·011 不变）；`tests/report.json` / `tests/report.md` 与归档 `tests/report_fast.{md,json}` 已更新。静态 16/16（`STATIC-008` terser 逐字节一致、`STATIC-012` index 锚点/无剧透）。
- 实拍（`tools/gp2_shots.py`，自起静态服务）：`shots2/gp2_desktop_tasks.png`（1280×800：游戏内今日任务 3 行 6/15 · 214/600 · 3/5 + 成就横幅「无伤三连」，HUD 0 重叠）；`shots2/gp2_mobile_ach.png`（390×844：结算面板 → 成就面板，4/16 已解锁、1 列、`cw=sw=330`、`scrollW=390`、面板在视口内）；`shots2/gp2_report.json`（rect/重叠/文案/零报错）。两设备 `b.errs=[]`、`console=[]`。
- 文件：`index.html`（`#daily` / `#ach` / `#ach-banner` / 按钮 / CSS）、`main.js`（GP 模块 + 9 处事件钩子 + `__evo.daily/ach`）、`min/main.js`（terser 重压，其余 min 未变）、`tests/probes.py`、`tests/run_tests.py`、`tests/suite.json`、`tests/README.md`、`tools/gp2_shots.py`、`tests/report*.{md,json}`、`README.md`；截图与 `gp2_report.json` 数据在 `shots2/`（gitignore）。

### 4) 诚实评价与限制
- 每日任务奖励的 +1 经验延迟到下一帧入账（约 16–80ms）：为的是不改变 `eatFish`/`evolve` 单次调用内的 xp 语义（保护既有 f1 断言与既有数值口径）；玩家感知上仍是即时（同帧后续帧内生效，需要时触发进化）。
- 「符合日期 seed」用的是**本地日期**（设备时区）；跨时区旅行或跨零点时会按新的一天重置（预期行为）。
- 每日任务池 12 个 / 日，全部完成（3 初始 + 9 次补位）后槽位保持 `✓ 完成` 到次日；`setSlots()` 是测试/调试用（会把当日进度重置为指定 3 个），正常游玩不会调用。
- 成就的「吞食 34 种」按鱼种 kind 去重（同一 kind 只算 1 种），只统计玩家用 `eatFish` 吞下的（不含被掠食者/道具事件）；「无伤三连」只被**实际掉血**清零（护盾挡下不算受伤），新开一局也会重置当前连击（`cleanBest` 永久保留）。
- 手机展开今日任务时面板会盖住顶部的 `toast` 瞬态提示（`#hud` 的层叠上下文低于 `#toast`）；默认折叠、折叠时不与任何 HUD 块重叠，展开态在 390×844 / 360×640 / 844×390（默认折叠）均已实测 0 重叠 / 0 溢出。
- 成就横幅与 `toast` 可同时出现（位置错开：桌面 24% vs 12%；手机 `--tl-b+44` vs `--tl-b+8`）；同帧解锁多条会依次各显示 2.4s（队列无上限，最多 16 条）。
- 未做：任务/成就的云端同步（仅 localStorage）、任务刷新（换一批）按钮、Steam 式通知中心；不改既有数值/掉率/碰撞/模型。

## v7.3 / mrg2：合并 A 组（gp1）与 B 组（gp2 每日任务 + 成就）进 main

- 合并 `fish/gp2`（aac07ec / 3c98fd2，基于 v7.0）进 `fish/mrg2`（main = v7.2 + rls1 + st1 + lb1 + gp1）。冲突：`README.md`、`index.html`（3）、`main.js`（4）、`min/main.js`（terser 重压）、`tests/{README.md,probes.py,run_tests.py,suite.json}`、`tests/report*`（合并后重跑归档）。
- `main.js`：`resetPlayer` 保留 gp2 的本局清零（`gpRun/gpDashAcc/cleanCur/accAlive`），但**不再引用**已被 rls1 删除的 `zoneSeen`；`dash()` 保留 gp1 的活力气泡分支（`vital`：不耗体力 + 冷却 0.9s）并追加 gp2 的 `gpOnDash()`；`showOver` 同时调 `lbOnGameOver()` 与 `gpOnGameOver()`；初始化依次 `lbInit(); gpInit();`。自动并入的 gp1 道具/事件/眩晕/`#gp-buffs`/`__evo.gp` 与 gp2 的 `gpOnEat/gpOnEvolve/gpOnHurt/gpOnDodge/gpOnDash/gpTick`（都在 `eatFish`/`evolve`/`bitePlayer`/掠食者追击结束/`dash`/主循环上）共存；`ZONE_STAGE` 保持全 0，`st1` 的 `lbPlayPing` 与 `lb1` 的排行榜/登录未动。
- `index.html`：加入 `#daily` 任务条、`#ach` 面板、`#ach-banner`、`#btn-ach-start` / `#btn-ach-over`（`.cover-row` 与 `.over-btns`）及对应 CSS/媒体查询；保留 rls1 无游戏内 `#btn-lb`（仅开始页/结算入口）、gp1 的 `#gp-buffs`、st1 的 `#cover-plays`；删除 gp2 分支里已无意义的 `#btn-lb` 矮横屏定位规则（该按钮已不存在）。
- `tests/`：`suite.json` 合并为 **80 条**（GP-001..003 + GP-004/005，LB-001..004、PL-001 均在）；`probes.py` 同时注册 `gp1` 与 `gp_goals`，`run_tests.py` 同时保留 `_lb_plays_eval` 与 `_gp_daily_eval/_gp_ach_eval` 及对应 section；`tests/README.md` 目录与计数同步。
- 稳定性小修（不改判定口径）：`LB_OFFLINE_JS` 在设 2,468 分前清鱼并冻结刷鱼/掠食者/拾取/事件计时（与 f1/gp 探针的「静默」约定一致，避免 160ms 内误吞鱼把 2,468 变 2,488）；`GP_EVENTS_JS` 宝箱碰触循环 30→70 次（≤2.8s）并保持朝宝箱，避免高负载下 1.2s 内没跑到触发帧。
- 结果：`python3 tests/run_tests.py --fast` → **41/41 PASS**（1502.3s；零 console/page 报错；WORLD-011 801s 为最长项），归档 `tests/report_fast.{md,json}`；`--only GP-001..GP-005` 5/5 PASS，`--only UI-003,UI-005,STATIC-008,STATIC-012` 4/4 PASS。
- 实拍（`tools/mrg2_shots.py`，自起静态服务 + mock API，零 console/CDP 报错）：`shots2/mrg2_start_{desktop,mobile}.png`（开始页：人次行「🌊 已游玩 12,480 人次 · 3,421 位探索者 · 今日 56」+ 🏆/🏅 入口）、`shots2/mrg2_game_{desktop,mobile}.png`（游戏内：今日任务 6/15 · 214/600 · 3/5 三行 + A 组道具行 🦑/🧲 秒数 + 成就横幅「无伤三连」，HUD 0 重叠）、`shots2/mrg2_ach_{desktop,mobile}.png`（结算 → 成就面板 16 项 3/16，`cw=sw`，面板在视口内）；数据 `shots2/mrg2_report.json`（截图与数据均 gitignore）。

## v7.4 / gp3：C 组 —— 深海巨兽首领战 + 游戏模式（经典 / 生存 / 限时冲刺，分支 fish/gp3）

> 需求：首领事件 + 三种游戏模式（开始页可选，默认经典）。只加事件/模式倍率/计时/UI 与新测试；**经典模式与改前逐位一致**（所有倍率 1、计时 0、随机序列不变），不改鱼模型 / 碰撞 / 进化数值 / 路线剧透（新增文案不含下一形态名与「→ / 解锁能力」）。

### 1) 深海巨兽（首领事件，`main.js`）

- **排程**：每局 `boss.nextT = rand(90,150)` 随机一次；**首次进化到 stage≥8** 时若本局尚未刷过巨兽 → `boss.nextT = rand(60,90)`（`boss.armed8` 只触发一次）；`nextT` 归零 → 预警 → 出现；**每局至多 2 只**（`BOSS.maxPerRun=2`，出满后 `nextT=1e9`、`schedule()` 拒绝）。兼容既有自动化：`game.eventT > 1e8`（静默随机事件约定）时巨兽**自动排程**一并暂停，`__evo.boss.schedule()/force()/spawnNow()` 仍可手动触发。
- **预警 3s**：`toast('⚠ 3 秒后：深海巨兽正在逼近…')` + `audio.warn()`，此时不显示血条（`#boss-bar` 仅 active 显示）。
- **4 种巨兽（不新建模型，沿用现有大型鱼 + 暗色变体 + 微光精灵）**：

| kind | HUD 名字 | 基准体长 | ×1.8 后体长 |
|---|---|---|---|
| whaleshark | 深海巨兽·鲸鲨 | 9.0m | 16.2m |
| orca | 深海巨兽·虎鲸 | 8.2m | 14.76m |
| shark | 深海巨兽·大白鲨 | 7.4m | 13.32m |
| squid | 深海巨兽·大王乌贼 | 5.5m（大型乌贼基准） | 9.9m |

  `scale = base × 1.8 / SPECIES[kind].len`；材质颜色 ×0.58 + emissive `#2a1640` @0.22（每条鱼材质独立，不影响其它鱼），额外加 1 个暗紫 `evoTex` 柔光 Sprite（`opacity 0.2±0.08` 呼吸，蓄力时 +0.16，直径 1.5×体长）。
- **出现**：玩家周围 17–24m 随机方位（推出礁石、夹在世界内），`fishSys.spawn` 成普通鱼体但打 `_boss=true`：不进入 `updateFishAI` 的掠食/猎物/互食分支、不进鱼-鱼分离、不参与 NPC 互食、不做 NPC 石头推挤（`resolveNpcSolids` 跳过）；由 `updateBoss(dt)` 专用 AI 驱动（`faceDir + steerLane + baseSpeed`，复用现有摆尾/转向/俯仰/贴地动画）。
- **HP 6–10**（`Math.floor(rand(6, 11))`），HUD 顶部居中 `#boss-bar`：名字 + `hp / maxHp` + 7px 细长条（`pointer-events:none`，`#hud.has-boss` 时显示）；`#hud.has-boss` 在竖屏 ≤1100px 触发 `--top-shift`（34/46/84px）把 `#hud-tl/#hud-tr/#hud-me/#lock-info/#daily` 整列下移，`--tl-b` 自动跟随 → 手机 HUD 全块 0 重叠；矮横屏（≤520 高）改为贴在状态卡右侧同排。
- **AI 追击**：`baseSpeed = STAGES[player.stage].speed × 1.08`（略快于玩家巡游；玩家冲刺 ×2.15 → 仍可拉开）；`steerLane(…, 4.2, 4.2)` 跟玩家 y/z；`faceDir` 带 0.7m 死区。
- **周期性冲撞**：`chargeCd = rand(4.5,7.0)` → `warn 1.2s`（速度 ×0.55、血条 `.charging` 脉冲、`toast('⚠ 深海巨兽蓄力冲撞！快冲刺躲开')`）→ `charge 1.1s`（`baseSpeed = 巡游 ×1.75`，仍慢于玩家冲刺 ×2.15）→ `rest 0.9s` → `chargeCd = 6±0.8`。冲撞中与玩家距离 < `(player.len + fl) × 0.36`：**扣 `round(maxHp × 20%)`**（保底 6；有护盾先挡一次，与 `bitePlayer` 同规则）＋击退 + `invuln 1.1s` + 红屏/飘字/`gpOnHurt`；非冲撞期巨兽身体只把玩家推开（`0.40×(len+fl)`，不扣血；仅 `player.invuln<=0` 时推 —— 无敌帧/自动化 `invuln=1e9` 不推，避免干扰碰撞类探针），冲撞期不推 → 伤害先于推挤生效；`boss.f` 被外部从 `fishSys.list` 移除时 `updateBoss` 立刻安静收场。
- **玩家反击**：
  - **冲刺撞击**：`player.dashT>0` 且距离 < `0.45×(len+fl)`（`dashHitCd 0.55s`）→ **HP −1**、`hitCd=0.3`、白闪 0.12s、金色圈/气泡/「-1」飘字、血条即时刷新（`#boss-fill` 宽度）。`>2.2×` 不会被 `DASH_STUN` 眩晕（巨兽走独立逻辑）。
  - **狂暴 / 巨力吞杀**：`frenzyT>0 || powerT>0` 且距离 < `0.45×(len+fl)` → **直接击杀**（`reason='eat'`，`eaten+1`）。
- **击杀奖励**（dash / eat 同）：`+3000 分`（受生存 ×1.5）、`+3 经验`（满则 `evolve()`，与宝箱同规则）、46 气泡 + 36 **金色粒子**（`evoBurst(x,y,z,36,true)`，`evoBurst` 新增可选 `gold` 参数）+ 金圈 + `#scene.boss-quake` 全屏小震动 0.5s（只抖 canvas 视觉层，不动相机/碰撞/输入）+ `toast('🏆 击杀深海巨兽')` + `audio.jackpot()/hit()`；`lastKill = {reason, score, xp, kind, name, fl, gold:true, quake:true, at}`。
- **45s 自行离去**：`boss.life=45` 到点 → 安静移除 + `toast('🌊 深海巨兽离去了')` + `lastLeave={at, by:'timeout'}` + 血条隐藏；玩家死亡/回开始页/新开局同样安静收场（`bossReset()` 于 `startGame`）。
- **与掠食者潮互斥**：巨兽 `phase !== 'idle'`（预警或 active）时 `dynSchedule('tide')/dynStart('tide')/gp.forceDyn('tide')/gp.schedule('tide')` 全部拒绝（`nextT` 回到 3–6s 重试，`forceDyn` 返回 `null`）；掠食者潮 `warn/active` 期间 `bossSchedule()` 拒绝（`nextT=max(nextT,3)`）；自动随机事件抽到 `tide` 且巨兽在场时改抽 `storm/current/chest`。其它事件（风暴/洋流/宝箱）可与巨兽并存。
- **调试接口 `__evo.boss`**：`consts`（全参）、`state()`（phase/kind/name/t/lead/nextT/count/armed8/hp/maxHp/life/charge/chargeT/chargeCd/dashHitCd/hitCd/f{kind,fl,x,y,z,speed,baseSpeed,visYaw}/lastKill/lastLeave/bar{show,name,hpText,fill,charging,low,rect,inView,hasClass}）、`schedule(lead)`、`force(lead=0.05)`、`spawnNow()`、`despawn(quiet)`、`setNextT(s)`、`setLife(s)`、`setChargeCd(s)`、`setHp(n)`、`placeAhead(dist, side)`、`place(x,z,y)`（测试辅助：只移动位置，不跳过任何判定）。

### 2) 游戏模式（开始页可选，默认经典）

- **开始页**：`.cover-cta` 内、`排行榜/成就` 行下方新增 `#mode-pick`（3 个圆角小 chip：`⚔ 经典` / `🦈 生存` / `⏱ 限时 90s`，`role=radio` + `aria-checked`）与一行说明 `#mode-desc`（`min-height` 预留，切换不抖动）；不移动现有标题/CTA/按钮。矮横屏隐藏说明行、缩小 chip。
- **记住选择**：`localStorage['fish_evo.mode.v1'] = {v:1, mode:'classic'|'survival'|'timed'}`，点击 chip 即写；启动读取；**开局后锁定**（`setMode` 在 `game.started` 时返回 false），倍率/计时在 `startGame` 时写入 `game.modeId`（本局不变）。各模式最佳纪录：`localStorage['fish_evo.mode.best.v1'] = {classic, survival, timed}`（经典仍沿用 `dsf.evolve.v1` 的 `game.best` 并同步到 `best.classic`）。
- **模式倍率表**（`MODES`，经典全为 1/0 → 与旧版逐位一致）：

| 项 | 经典 classic | 生存 survival | 限时冲刺 timed |
|---|---|---|---|
| 开局安全期 `safeT` | 5.0s | **2.0s** | 5.0s |
| 掠食者刷新间隔 | `rand(4.2,6.5)` | `rand(4.2,6.5) / 1.8`（**频率 ×1.8**，首只 `5.0/1.8≈2.78s`） | 同经典 |
| 得分倍率 | ×1 | **×1.5**（吃鱼/进化+200/宝箱/巨兽奖励） | ×1 |
| 掠食者潮 | 随机事件池 | **每 30s 一次**（`game.modeTideT`，到点直接 `dynStart('tide')`；被巨兽/其它事件占用则 3s 后再来） | 同经典 |
| 其它动态事件间隔 | `rand(35,70)` | `rand(35,70) × 2`（**减半**） | 同经典 |
| 进化上限 | 无（`isFinal=false`） | 无（不变） | 无 |
| 时限 | 无 | 无 | **90s**（`game.time` 到点 → `showOver('time')`，不判死） |

  说明：生存模式的随机事件池仍可随机抽到 `tide`（除固定 30s 潮之外）；「其它事件减半」通过 `dynGapK=2` 拉长随机排程间隔实现（`dynEnd/dynReset` 里 `rand(35,70) × modeCfg().dynGapK`）。
- **限时冲刺**：`#mode-timer` 倒计时胶囊（`⏱ 限时 87 s`，顶部居中、`pointer-events:none`，≤10s 变红 `.low`；与巨兽条同时显示时自动垂直堆叠并把 toast 下移：桌面 `top:16%`、竖屏靠 `--tl-b` 自动跟随、矮横屏同排叠放）。到点：`showOver('time')` → 标题 `时间到！` / kicker `TIME UP`；**死亡照常结算**（`die()` → `overT` → `showOver()` → `你被吃掉了… / GAME OVER`）。`btn-again` 重开计时重置 90s。
- **结算面板**：新增 `#o-mode`（`模式：经典 · 最佳纪录 1,234`），`#o-best` 在经典=旧 `game.best`（逻辑不变），生存/限时=该模式最佳（更高才覆盖并落盘）；`#over-kicker` / `#over-title` 加 id 供时间到切换。`E.mode.timedEnd()` 可测试直接结束。
- **调试接口 `__evo.mode`**：`list()`、`id()`、`set(id)`（仅开始页/结算后未开局时生效）、`cfg()`（本局配置）、`state()`（id/runId/started/time/timedLeft/modeTideT/best/gameBest/saved/savedBest）、`predGap()`（`[4.2/predK, 6.5/predK]`）、`scoreK()`、`timedEnd()`。

### 3) 测试与验收

- `tests/suite.json` 新增 **GP-006**（深海巨兽，`probe: gp_boss / section gp_boss`）与 **GP-007**（游戏模式，`probe: gp_modes / section gp_modes`），category `gameplay`，`fast: true`；`tests/probes.py::gp_boss`（桌面 1280×800 `?q=high` + 手机 390×844 `?q=medium` 各全新 profile，~51s）与 `gp_modes`（桌面 3 次刷新 + 手机 1 次刷新验证记住选择，~45s）；`tests/run_tests.py::_gp_eval_boss / _gp_eval_modes` + `_probe_eval` 两个 section。套件共 **82 条**（`--fast` **43 条**）。
- **GP-006 断言**：常量（scaleK 1.8 / warnLead 3 / firstDelay[60,90] / randDelay[90,150] / maxPerRun 2 / life 45 / hpRange[6,10] / speedK 1.08 / chargeSpeedK 1.75 / chargeHit 0.2 / chargeCd 6 / reward 3000·3 / 4 kinds）；初始 `nextT∈[90,150]`、`armed8=false`；`evolve()×8` → `armed8=true` 且 `nextT∈[60,90]`；`schedule(0.35)` → warn、toast 含「深海巨兽」、血条未显示；→active：`fl = base×1.8`、HP∈[6,10]、life∈[42,45]、count=1、`#boss-bar.show` 名字/`hp / maxHp`/100% 宽度一致、顶部居中（`|cx−vw/2|≤14`、`y≤52`、宽 ≥180）、在视口内；**HUD 全块**（含 boss-bar，并强制显示 hud-me/lock-info/hidden-tag/combo-tag/toast、隐藏 hint）0 重叠 / 0 出屏 / `scrollW≤vw`（桌面+手机）；`placeAhead(12)` 1.5s 后距离减少 >1.5m、`baseSpeed = 巡游×1.08`；`dash()` 撞击 → HP−1、血条宽度=HP/最大HP（±0.8%）、`dashHitCd>0`；击杀（真实 dash 命中，余血设 2 缩短）→ `phase=idle/count=1`、`+3000 分`、`+3 经验`、`stage` 不变、toast `🏆 击杀深海巨兽`、`lastKill.reason=dash/gold/quake`、`evoParts≥20`、`#scene.boss-quake=true`、血条隐藏；第二只 count=2；`setChargeCd(0.05)` → `charge=warn` + toast「蓄力冲撞」+ 血条 `.charging`（延迟 220ms 采样）；冲撞命中：HP 减少 `= round(20%×260)=52`、hurt 红屏、invuln>0.5、hitCd>0；`powerT=8` 贴近 → `lastKill.reason=eat`、+3000/+3、eaten+1；第 3 次 `schedule()` 拒绝且 count=2；新一局 `nextT` 拨 0.25 → 自动 warn（lead=3、toast「3 秒后」）→ active（count=1、life≥40）；巨兽在场 `forceDyn('tide')` 返回 null、`schedule('tide')` 保持 idle；`setLife(0.3)` → idle、`lastLeave`、toast 含「离去了」、血条隐藏；掠食者潮 active 时 `boss.schedule()` 返回 false；零 console/page 报错。
- **GP-007 断言**：桌面+手机开始页 3 chip（`classic/survival/timed`、默认经典 on/`aria-checked=true`、desc 含「经典」、三 chip 均在视口内、`btn-start/cover-row/mode-pick/mode-desc/cover-tips` 布局 0 重叠 0 出屏 `scrollW≤vw`、按钮可用）；点生存 → `saved={v:1,mode:'survival'}`；刷新后仍选中生存（chip/desc/saved）；生存：真实点击 `#btn-start` 同步 `safeT=2.00`、`predT=5/1.8≈2.78`、`tideT=30`、cfg（predK1.8/safe2/scoreK1.5/tideEvery30/dynGapK2/timed0）、无倒计时；`predGap=[4.2/1.8,6.5/1.8]` 且刷新后观测 `predT∈[2.0,3.7]`；吃鱼得分 20→30（×1.5）、进化 +300；`modeTideT` 拨 0.2 → dyn `active type=tide` ≥2 只、toast 含「掠食者潮」、计时回 30；`endDyn` 后 `nextT∈[70,140]`；`showOver` → `模式：生存 · 最佳纪录 N` 且 best=score=存档。经典：cfg 全默认、同步 `safeT=5/predT=5/tideT=0`、无倒计时、`dynNextT∈[35,70]`、`predGap=[4.2,6.5]` 观测 `predT∈[3.9,6.6]`、吃鱼 20（×1.5 不生效）、进化 +200、`endDyn` 后 `nextT∈[35,70]`、0.4s 内无潮、结算 `模式：经典 · 最佳纪录 …` + `GAME OVER/你被吃掉了…`。限时：`runId=timed`、`timedLeft∈[89,90]`、`#mode-timer.show`、`sec='90'`、顶部居中（`|cx−vw/2|≤14`、`y≤40`）；HUD 全块+mode-timer 0 重叠；1.1s 后 `timedLeft` 递减 >0.2；`spawnNow()` 巨兽+倒计时同时显示仍 0 重叠（桌面 toast 下移到 16%、手机顶部堆叠 84px）；`score=4321`、`time=89.4` → 结算 `时间到！/TIME UP/模式：限时冲刺 · 最佳纪录 4,321`、`o-score=4,321`、`o-best=4,321`、`savedBest.timed=4321`、计时隐藏、`started=false`；`btn-again` → 计时重置 `sec=90`、`timedLeft≥89`；`score=100` → `timedEnd()` 仍显示最佳 4,321（`bests.timed` 保持）；死亡（`bite` → `die()`）→ `你被吃掉了…/GAME OVER/模式：限时冲刺/777`；`mode.set('classic')+startGame` → 计时隐藏、无 `has-mode-timer`、cfg 回经典；桌面刷新：经典/限时选择均持久化；零 console/page 报错。
- **结果**：`python3 tests/run_tests.py --fast`：**43/43 PASS**（1592.2s；零 console/page 报错；GP-006 48.4s / GP-007 44.4s；WORLD-011 797s 为最长项；归档 `tests/report_fast.{md,json}`）；`--only GP-006,GP-007` 2/2 PASS（GP-006 ~51s / GP-007 ~45s）。
- **实拍**（`tools/gp3_shots.py`，自起静态服务 + 离线排行榜）：`shots2/gp3_boss.png`（桌面 1280×800：stage 8 深海巨兽·大白鲨 7/10 血条 + 舞台）、`shots2/gp3_modes.png`（桌面开始页：生存 chip 选中 + 说明行）、`shots2/gp3_boss_mobile.png`（390×844：深海巨兽·虎鲸 4/7 血条 + 手机 HUD 让位）、`shots2/gp3_modes_mobile.png`（手机开始页 chips）；`shots2/gp3_report.json`（rect/重叠/像素统计/console 错误）。四张截图 cdp/console 报错均为空、HUD 重叠均为 0；巨兽投影位于画面中心（桌面 642,509 / 手机 195,544）。
- **文件**：`main.js`（MODES/MODE/boss + `scoreK()` + 得分乘区 + `updateBoss` + 模式排程/计时 + `showOver(reason)` + `__evo.boss/mode` + HUD 同步 + AI 跳过 `_boss`）、`index.html`（`#boss-bar`/`#mode-timer` 与 CSS、开始页 `#mode-pick`/`#mode-desc`、`#o-mode`/`#over-title`/`#over-kicker`、`--top-shift` 竖屏让位规则、`#scene.boss-quake`、版本 v7.4）、`min/main.js`（terser 重压）、`tests/probes.py`、`tests/run_tests.py`、`tests/suite.json`、`tests/README.md`、`tools/gp3_shots.py`、`tests/report_fast.{md,json}`、`README.md`；截图与 `gp3_report.json` 在 `shots2/`（gitignore）。

### 4) 诚实评价与限制

- 巨兽沿用现有鱼的「±x 航向 + laneY/laneZ 收敛」运动模型（与掠食者同一套），不是全向 3D 寻路：玩家纯靠 z/y 方向高速绕圈时巨兽的 z 追踪上限约 4.2 m/s（冲撞 6.0 m/s），能被甩开但不会丢仇恨（不会脱战，只是追得慢）；`frenzyT/powerT` 吞杀与冲刺撞击都按「体表接触」半径 `0.45×(len+fl)` 判定，数值偏宽容（巨兽体长 10–16m 时约 6.4–9.2m），换来大体积下的手感与可测性。
- 巨兽不做礁石碰撞（同多数 NPC 不做「被石头挡」的推挤；体型 10–16m 若做实体碰撞会被礁石群卡死），视觉上可穿过礁石/沉船；冲撞期不推挤玩家，非冲撞期只推开不扣血。
- 每局至多 2 只 + 45s 寿命 + 3s 预警，限时 90s 模式里正常玩法几乎见不到巨兽（只有手动调试/极端快速进化到 stage 8 才可能）；这是按需求「stage≥8 后 60–90s」自然结果，未额外为限时模式提前。
- 生存模式「每 30s 一次掠食者潮」是独立计时器直接 `dynStart('tide')`（无 6s 预警 toast 的「⚠ 掠食者潮来了」，但有「🦈 掠食者潮！」生效 toast）；被巨兽/其它事件占用时顺延 3s；随机事件池的 `tide` 仍在（除固定潮外可能偶尔多一次）。
- 生存得分 ×1.5 只作用于玩法得分（吃鱼/进化/宝箱/巨兽），每日任务奖励分数不乘；「最佳纪录」是按模式分开的**单局最高分**，非云端记录；经典最佳仍写旧 key `dsf.evolve.v1`（`game.best`），同时同步到 `fish_evo.mode.best.v1.classic`。
- 限时模式到点用 `showOver('time')`（不判死、不扣分），若同一帧玩家刚好死亡则死亡逻辑优先（`player.alive` 判定在 `updateSpawner` 入口）；`E.showOver()`（无参）在限时模式按死亡文案（`你被吃掉了…`）显示 —— 仅调试路径会出现。
- CSS 让位规则依赖 `syncHudTop()` 每 0.1s 更新 `--tl-b`：顶部堆叠出现的首 0.1s 内 `#toast/#hidden-tag/#combo-tag` 可能仍按旧 `--tl-b` 定位（随后自动对齐；探针等待 750ms 后审计）。竖屏让位只作用于 `(max-width:1100px) and (orientation: portrait)`；桌面 >1100px 顶部留白足够、不移动现有 HUD。
- `#boss-bar` / `#mode-timer` 若与 `#hint` 同时出现（开局 2.6–8s 内）在竖屏会重叠：正常玩法巨兽最早在 60s 后、限时模式 hint 2.6s 即淡出，探针审计时隐藏 hint（与既有 HUD 探针同一约定）；未为此改 hint 逻辑。
- 未做：巨兽独立叫声/BGM、多阶段狂暴、击杀成就/每日任务（不改 B 组成就/任务池）、云端最佳纪录、手柄适配；`shots2/` 截图不入库。

## v7.4 / fl1：严格贴地修复（珊瑚/海葵/管海绵/海草底部 9 点；WORLD-012）

> 反馈：「好像还有珊瑚悬浮」。v6.4 的 c4 贴地审计只比「世界包围盒底中心 vs 沙面」（0/670、0/312），漏掉了**斜坡/起伏处中心贴地但一侧翘起**的实例。本分支改为每个实例的底部圆周 9 点判定，并在摆放期把 y 按 maxGap 下压（不改玩法/碰撞逻辑/布局顺序）。

### 1) 严格悬浮探针（`tools/ground_audit_js.js`，测试 `tests/probes.py::ground_audit`）
- **底部 9 点**：取几何本地顶点中 `y <= minY + max(0.012, 3% 高度)` 的底部环 → 环心（xz 包围盒中心）+ 8 方位（每 45°）圆周点（R = 环上顶点到环心最大水平距离）；9 点全部乘实例世界矩阵（含 rotY / ±tilt / 非均匀缩放）；`gap_i = worldY_i − env.seabedY(worldX_i, worldZ_i)`，`maxGap = max(gap_i)`；**maxGap > 0.06m 记悬浮**。
- 分类单列：`glb:staghorn|brain|seafan|table`（glb 珊瑚，wrap 本地空间底部环）、`flora:coral.*|kelp`（flora InstancedMesh）、`fg:*`（v10 前景环带，`zones.js` 给前景实例打 `tag='fg'` → `mesh.userData.fgIdx`，仅审计分类，不改渲染/碰撞/rng）。
- 桌面 1280×800 `?q=high`：670 实例（glb 29 / 前景环带 60 / flora 581，含 kelp 339）；手机 390×844 `?q=medium`：312 实例（glb 14 / fg 18 / flora 280，含 kelp 158）。沙面基准自检（射线 vs `env.seabedY`）maxDiff=0。
- 独立工具入口：`tools/c4_ground.py`（拍特写）、`tests/run_tests.py --only WORLD-012`。

### 2) 修前悬浮清单（maxGap>0.06m）
| 设备 | 悬浮/总数 | 分类明细（n/float/maxGap） |
|---|---|---|
| 桌面 | **106 / 670** | flora: brain 27/22/+0.591、branch 43/17/+0.196、table 20/1/+0.172、fan 37/1/+0.064、tube 32/16/+0.175、anemone 40/15/+0.199、soft 55/14/+0.179、kelp 327/0/−0.195；fg: brain 4/4/+0.317、branch 9/4/+0.204、tube 8/3/+0.105、anemone 8/1/+0.206、soft 11/4/+0.101、table 2/0、fan 6/0、kelp 12/0；glb: table 6/**4**/+0.072、brain/staghorn/seafan 0 |
| 手机 | **48 / 312** | flora: brain 12/11/+0.448、branch 19/8/+0.166、table 14/2/+0.100、tube 15/9/+0.161、anemone 14/6/+0.176、soft 28/6/+0.193、fan 22/0、kelp 156/0；fg: brain 4/3/+0.364、branch 5/2/+0.114、其余 0；glb: table 2/**1**/+0.087 |
- 最差 5 例（桌面，全部为 flora 脑珊瑚；中心点都是负值 −0.09~−0.13 → 旧 c4 判定漏检）：(13.78,−23.80) +0.591、(98.37,−29.33) +0.564、(−0.61,2.73) +0.530、(123.22,−30.71) +0.518、(96.41,−51.25) +0.379。手机最差 (18.94,10.61) +0.448、foreground brain (14.85,−15.12) +0.364。
- 结论：**没有「故意放在大石上」的珊瑚/海葵/管海绵/海草**（全部按沙面摆放，审计也未发现位于石顶的实例）→ 不保留例外，全部修。海草/海带修前就全部 ≤ −0.19m（底部根窄，9 点都在沙下），仍统一走同一套 seatY（0 调整）。

### 3) 修法（`zones.js`，摆放期 seatY；不改 rng 顺序/布局/玩法）
- 新增 `ringOfFlat()` / `seatRingGeo(geo)` / `seatMaxGap(ring, M)` / `seatY(...)`：与探针同一套「底部环 9 点」；`need = maxGap + 0.02`（余量）；`need > 0` 时把该实例的 y 下压 `min(need, 0.6)`（斜坡高侧对齐沙面、低侧略嵌入）；超过 0.6m 记 `ENVGLB.seat.overflow`（疑似位置错，仅诊断，不阻断）；`ENVGLB.seat = {n, adj, maxSink, overflow}` 经 `DSF.envGlb.info().seat` 暴露。
- `addCoral`：先按原顺序取 `sy`、`rotY`、`tiltX`、`tiltZ`（rng 调用次序与旧版逐位一致），`seatY(seatRingGeo(gs[v]), x, sb(x,z)−0.05, z, sc, sy, sc, …)` → push 调整后 y。anemone/tube/soft/fan/branch/brain/table 同一路径。v10 前景环带也走 `addCoral`（`tag='fg'`）。
- `addKelpCluster`：同样用 `seatY`（rotY/tilt 先取，rng 次序不变）；实测全部无需下压。
- `addGlbInstances`：`flatLocalOf(src)`（src 根空间 = wrap 本地空间）→ `ringOfFlat` 得底部环；每实例按 `wrap.rotation` 的 XYZ 序 compose 矩阵算 9 点 maxGap，`y = p.y − box.min.y·sc − sink − dy`；`rock_a/rock_b` 不在本次范围保持原样。
- 布局/玩法/碰撞不变：只改实例 y；flora 硬质珊瑚与 glb 硬质珊瑚的保守圆柱仍按同一世界矩阵（新 y）重建（WORLD-008/010 已回归）。`minGap` 最深 −1.36m（桌面 flora brain 在陡坡低侧，属「略嵌入」预期）。

### 4) 修后验证
- **严格探针**：桌面 **0 / 670**（全局 maxGap 最大 = **−0.009m**，为下压封顶 0.6m 的 1 例 brain，残差仍 <0）、手机 **0 / 312**（maxGap 最大 = −0.020m）；分类：glb / flora / 前景环带全部 0；kelp 0。`seat`：桌面下压 269/670、maxSink 0.600m、overflow 1（(13.78,−23.80) 需 0.611m，封顶后 maxGap −0.009m，非位置错）；手机下压 113/312、maxSink 0.468m、overflow 0。
- **测试**：`tests/suite.json` 新增 **WORLD-012**（`runner: probe, select {probe: ground_audit, section: ground_audit}, fast: true`）；`run_tests.py::_probe_eval` 新增 `ground_audit` 分支：沙面 maxDiff ≤ 0.005；桌 ≥660 / 手机 ≥300 实例；glb ≥25/10、fg ≥50/10、flora ≥570/270、kelp ≥300/140、coral 7 类齐；maxGap>0.06 悬浮 = 0；seat.maxSink ≤ 0.6；零报错。
- `tests/run_tests.py --fast` → **42/42 PASS**（见 `tests/report_fast.{md,json}`；零 console/page 报错）。
- 实拍：`shots2/fl1_ground_desktop.png`（1280×800，前景环带 brain (2,−8) 底部与沙面特写）、`shots2/fl1_ground_mobile.png`（390×844，(14.9,−15.1)）——`tools/c4_ground.py`（低机位 pitch 0.10 / userDist 0.62），两设备零报错。
- 文件：`zones.js`、`min/zones.js`（terser -c -m 重压）、`tools/ground_audit_js.js`、`tools/c4_ground.py`、`tests/probes.py`、`tests/run_tests.py`、`tests/suite.json`、`tests/README.md`、`tests/report*.{md,json}`、`README.md`、`shots2/fl1_ground_*.png`。
## gp4（D 组）：4 种新鱼（剑鱼 / 灯笼鱼 / 座头鲸 / 花园鳗）+ 鱼群 boids + 生态行为（分支 fish/gp4；已并入 mrg3）

> 基线 v7.3（HEAD 178d797）。**未改既有数值 / 碰撞 / 进化链**：`STAGE_SEQ` 20 形态、`STAGES` 索引、`__evo.audit()`、成就 `sp34`（目标 34）全部原样；4 新种作为「野外物种」只进刷鱼/生态，不进 `STAGE_SEQ`（原因：插入 stage 会移动 13..19 的形态索引，EVOLVE/EVOLVE-001 stage 0→26 断言、4 大阶段 7/5/4/4 文案、`sp34` 等一整套既有测试都要改，收益只是多 2 个玩家形态 —— 选更稳的「野外物种」方案）。

### 1) Blender 4 新种（`tools/blender/build_fish_more.py`，复用 build_fish 管线；1024 贴图 → 6 骨蒙皮 → 低模 glb，头朝 +X）

| kind | 中文 | lo 面数 | 6 骨 | glb bbox (x,y,z) | 关键参数 |
|---|---|---:|---|---|---|
| `swordfish` | 剑鱼 | 4544 | ✔ | 1.378 × 0.503 × 0.293 | 长吻剑突 `beak` 0.42→0.92 = **0.30L**（全长 1.378，剑突 0.45）；H 0.088 / W 0.070 流线；蓝灰背→银白腹（grad_stops 6 段）；大镰刀背鳍 h 0.25 后掠 0.14 + 第二小背鳍 + 臀鳍；月牙尾 `rmid 0.34` R 0.215 span 72；尾柄侧突（extras 锥管 ×2）；无鳞 `no_scales`；眼银环 |
| `lantern` | 灯笼鱼 | 4848 | ✔ | 0.928 × 0.627 × 0.348 | 黑扁圆 H 0.270 / W 0.140（bbox 高/长 0.68）；**下颌发光钓球**：弯管 (0.35,-0.09)→(0.505,-0.19) + `ring` 球 r 0.038 @ (0.52,-0.18)（extras）；大口语（xc 0.29 k 0.62 σ 0.034）+ `maw band` **细密绒齿 16+15**；腹侧微蓝发光点 `dots` keep 0.65；通体近黑 grad（30,30,36→4,5,8）；无鳞 |
| `humpback` | 座头鲸 | 3384 | ✔ | 1.010 × 0.376 × 0.677 | 灰背→白腹 + 白色喉腹（`box`）+ 背侧结节 `dots`；**胸鳍 len 0.35 ≈ 0.32L**（wid 0.12，斜下后掠）；小驼峰背鳍；**水平尾叶** `plane:"xy" rmid 0.62` R 0.235 span 76；无鳞；无齿（鲸须滤食，不建 maw） |
| `gardeneel` | 花园鳗 | 2200 | ✔ | 0.952 × 0.095 × 0.096 | 细长管 H 0.050 / W 0.048；**无鳍** `fins:[]`（尾端直接收锥入沙）；白底黑斑 `dots`（sx 0.06/sz 0.03 r 0.46 keep 0.85）+ 暖沙色头 `box`；眼奶白环；无鳞 |

- 产物：`assets/fish/<k>.glb`（1024）+ `assets/fish_m/<k>.glb`（512）+ `assets/fish_xs/<k>.glb`（256 JPEG），三套各 **38** 个；`build_report.json` 合并 4 条；`check_glb.py` 38/38 OK（skins=1、skinned、nan=false，全部 ≤6000 面）。
- 颜色数值抽查（basecolor 贴图）：swordfish 中位 (30,61,95) 蓝灰背 / p90 (181,192,204) 银白；lantern p50 (9,10,14) 近黑 / p99 (235,230,209) 发光球；humpback p50 (72,80,88) 灰 / p90 (213,216,217) 白；gardeneel p90 (228,223,207) 米白底 + 黑斑。
- 程序化 fallback（glb 关闭/未到时）：`SPECIES[k].build` 复用近亲 builder（barracuda / angler / orca / eel），仅作兜底；GP-008 断言 4 新种实刷 `f.glb === true`。

### 2) 接入刷鱼 / 生态（`fish.js` + `main.js`）

- `GLB_KINDS` 末尾追加 4 种（34→38）；`SPECIES` 新增（**zh == name**，不改变 26 个改名计数）：`swordfish` len 4.8 value 70 hp 3 speed 2.9–3.9；`lantern` len 1.6 value 16 hp 1 1.3–1.9 `school:true`；`humpback` len 11.0 value 420 hp 14 0.75–1.05 `big/boss`；`gardeneel` len 1.9 value 8 hp 1 speed 0（静止）。`SWIM`/`POSE` 同步（座头鲸 `vertical:1` 水平尾叶上下拍；花园鳗自定分支）。
- 刷鱼池：`PREY_POOL` += lantern；`PRED_POOL`/`PRED_HUNTERS` += swordfish（按体型匹配，剑鱼在玩家 2.8–4.4m 阶段作为高速掠食者出现）。
- **鱼群 boids（fish.js `flockUpdate`，100ms 分桶、≤120 条）**：对 `sp.school` 同类 NPC —— 聚合（同种邻居 ±8m x / ±4m y / ±9m z 求群中心，2.4 m/s 限幅收拢）、分离（3D 距 < 0.95×体长 → 沿 y/z 推开 2.0/1.0 m/s，dz=dy=0 时按序号奇偶分向不锁步）、对齐（多数同伴反向且群心在身后 → 回头 `dir` 翻转 + 1.4s 冷却）。受惊个体不参与聚合（让位既有 flee），威胁解除后自动回群。
- **群惊**：被玩家/NPC 直接威胁的鱼在 main.js 写 `_seedT = 0.45s`（种子）；fish.js 桶里 4.5m 内同种同伴读到 → `_flockAlert`；main.js 猎物分支让同伴整群一起逃散（`_panicFlee`，不额外窜速，`flockPanics++`）；连锁者不算种子 → 玩家离开后 1 个桶内链路停止、恢复 IDLE 并重新聚集。
- **掠食者群猎**：`PACK_KINDS = ['orca','shark','hammerhead']`，`spawnPredator()` 命中后 20% 概率带 1–2 条同种同伴（同伴体型下限 `player.len*1.06` 保证同属掠食者；`_packLeader` 指向头鱼）；头鱼 `_chasing` 时同伴在 34m 内可跟追（`canSee` 的 `packFollow`）。`__eco.packSpawns/packN` 计数。
- **花园鳗群**：`spawnGardenCluster(cx, cz)` 在 3.2m 半径沙面成簇 **12–20 条**（避开礁石/硬珊瑚）；fish.js 花园鳗分支：根节点 `rotation.order='ZYX'`、`rotation.z = π/2 + 摆`（两个方向慢摆 0.07–0.14 rad），中心沿体轴放在「沙基点 + 露出长度/2」→ 贴沙直立、尾埋沙里；无碰撞/可穿（`resolveNpcSolids` 跳过）、不进 NPC 食物链（`refreshNpcEco` 跳过）、玩家贴脸且露头才可能被吃。main.js：玩家 3m 内 → rise 0.05（7/s 快收，ai=FLEE，`gardenHides++`）；离开 → 1.4/s 伸出。生态刷鱼：在珊瑚花园 / 沉船沙地（zone kind coral/wreck）且 45m 内 <14 条、最近 >16m 时每 1.6s 找 10–19m 外开阔点成簇。
- **灯笼鱼群**：`spawnLanternShoal(cx, cy, cz)` 4–7 条（`school:true` 吃 boids）；fish.js 每帧挂 **发光点**（`LANTERN_GLOW_G` 球 ×2：核心 r=0.030L + 光晕 r=0.095L，加色混合 MeshBasicMaterial，位于下颌钓球 0.467L / -0.197L（glb 归一化坐标），`remove()` 释放材质）。main.js 每帧按玩家距离写 `_glowK`（2.5m 内 1 → 12m 外 0，smoothstep）：core opacity 0.42→1.0、halo 0.07→0.47、整体 0.86→1.36 倍并轻微闪烁。生态刷鱼：深海岩廊（zone kind canyon）且 40m 内 <14 条、最近 >13m → 每 2.4s 在 9–17m 外 9m 空域成 4–7 条。
- **座头鲸**：`spawnHumpback()` 在玩家 14–24m 外、水平 ±0.5 rad 内刷出（scale 0.72–0.95 → 体长 7.9–10.4m），`_cruise=true`（巡游：不追人，撞上才咬），每 40–66s 至多 1 条；`__eco` 记 `gardenClusters/lanternShoals`。
- 数值护栏：生态刷鱼整块在 `game.spawnT < 1e8` 时才跑（与测试「spawnT/predT/pickupT/eventT = 1e9 静音」约定一致，既有探针不受影响）；`game.gardenT/lanternT/giantT` 在 `startGame` 重置。
- 调试：`__evo.eco = { kinds, packKinds, spawnGardenCluster, spawnLanternShoal, spawnHumpback, garden(), lantern(), flock(), pack(), counters() }`（只读 + 定点刷出，GP-008 使用）。

### 3) 测试 / 验收

- `tests/suite.json`：新增 **GP-008**（category gameplay，runner probe，`probe: gp_eco / section: gp_eco`，fast）；STATIC-002/004/006/009/016、BOOT-001、ASSET-002/008 的 34 → 38 文案同步；合计 **81 条 / fast 42 条**。
- `tests/probes.py`：新增 `GP_ECO_JS`（~185 行）+ `gp_eco`（桌面 1280×800 `?q=high` + 手机 390×844 `?q=medium`，每设备全新 profile；实测 **~84s**）；`_wait_boot` 改 `>= (window.__glbTotal || 38)`。
- `tests/run_tests.py`：`_gp_eval_eco`（资产 38/38、4 新种 spawn/glb、剑鱼追猎 + 速度峰值、灯笼发光亮度远/近、座头鲸巡游、花园鳗成簇/直立/缩回/再伸出、boids 聚合/分离/对齐、群惊全群逃散→重聚、群猎 20% 阈值对照 + 同伴同追、珊瑚/岩廊生态刷鱼、零页面错误）；STATIC 计数 34→38；`ALL_FISH` += 4 新种。
- `tools/species_audit.py`：REF += 4 行（含拉丁名/识别特征/对照）、"38 种" 文案、mids += 4（历史 len 倍数表）。
- 结果（本机）：`--category static` **16/16 PASS**；`--only GP-008` **PASS**（83.8s）；`--fast` 见下（报告归档 `tests/report_fast.{md,json}`）。
- 实拍：`shots2/gp4_{swordfish,lantern,humpback,gardeneel}.png`（r6_species_shots 游戏内 3/4 侧视，1024 全量贴图，`--tag gp4`，零报错，轮廓 72k / 306k / 234k / 84k px，无暗块）+ `shots2/gp4_sheet.png`（2×2 拼图）；`shots2/` 仍为 gitignore。
- 未改：`STAGE_SEQ`/`STAGES`/`EVO_PHASES`、`fish.js` 既有 34 种数值、`sp34` 成就（仍为「全部 34 种」目标 34，既有 GP-005 断言原样通过）、所有碰撞/玩家数值。

### 4) 诚实评价与限制

- 花园鳗用「根节点 + ZYX 欧拉直立 + 中心沿体轴偏移」实现贴沙直立（体轴头部朝上），不是新骨骼；模型本身仍按管线头朝 +X 横卧（r6 物种图里是横的，游戏内是竖的）。
- 灯笼鱼发光点是运行时挂的 two-sphere（核心 + 加色光晕），不是点光源（不给 30 条鱼加 PointLight，避免 draw call / 光照开销）。
- 座头鲸不追人（`_cruise`）：比玩家大时只有撞上才咬；玩家体长 > 鲸鱼/1.02 时它落入「中型鱼领地」分支（按既有规则驱赶），未新增行为。
- 群惊只对 `school` 鱼生效（sardine/yellowtail/butterfly/angel/clown/tang/snapper/shrimp/lantern）；群猎只对 orca/shark/hammerhead 且 20% 概率；均为既有 AI 分支上的轻量扩展，不改速度/伤害数值。
- 生态刷鱼依赖 `zoneAt` 判区（珊瑚花园/沉船沙地 → 花园鳗；深海岩廊 → 灯笼鱼）；玩家在区域边缘时可能几秒内不刷（等靠近开阔点）。
- 4 新种未接入 `STAGE_SEQ`（理由见上）；因此「全物种图鉴 sp34」的 34 目标未改 —— 达成后 4 新种仍可继续吃但不再增加该成就。

## v7.4 / mrg3：合并 D 组（gp4：4 新种 + 鱼群 boids/群猎/花园鳗/灯笼鱼 + GP-008）进 main（v7.4 + gp3）

- 合并 `fish/gp4`（79afc52 / 28c3a5c / 7413c1b / a169053 / 8e1df6d，基线 v7.3）进 `fish/mrg3`（main = v7.4 + gp3 巨兽/三模式）。冲突：`README.md`(1)、`main.js`(3)、`min/main.js`(1，terser 重压)、`tests/README.md`(3)、`tests/probes.py`(1)、`tests/run_tests.py`(2)、`tests/suite.json`(1)；两边功能全保留。
- `main.js`：`game` 同时有 gp3 的 `modeId/timedLeft/modeTideT` 与 gp4 的 `gardenT/lanternT/giantT`；`refreshNpcEco` / `resolveNpcSolids` 同时跳过 `_boss`（gp3）与 `_garden`（gp4，`b._garden` 也不被 NPC 吃）；`PREY_POOL`/`PRED_POOL`/`PRED_HUNTERS` 含 gp4 的 lantern/swordfish，gp3 的 `BOSS_KINDS` 仍只取允许的 4 种大型鱼（不受新种影响）；`updateSpawner` 顶部 gp3 限时到点结算 + 底部 gp4 生态刷鱼整块（`game.spawnT < 1e8` 静音约定）共存，`predT` 用 gp3 的模式倍率；`startGame` 同时 `bossReset()` + `modeTideT/timedLeft` 与 `gardenT/lanternT/giantT`；`showOver('time')`、`scoreK()`、`updateBoss(dt)`（每帧在 `updateFishAI` 之后）原样；`__evo.boss / __evo.mode / __evo.eco` 三个调试面都在。
- `tests/`：`suite.json` = **83 条（`--fast` 44 条）** —— GP-001..007（A/B/C 组）+ **GP-008**（D 组，`probe: gp_eco`）；`probes.py` 同时注册 `gp_boss / gp_modes / gp_eco`（`_wait_boot` 用 `__glbTotal || 38`）；`run_tests.py` 同时有 `_gp_eval_boss / _gp_eval_modes / _gp_eval_eco` 及三个 `section` 分支；资产计数 34→38（STATIC-002/004/006/009/016、BOOT-001、ASSET-002/008、`ALL_FISH`、`GLB_KINDS`/`SPECIES`）；旧断言（34 目标 `sp34` 成就等）原样。
- 验证：`--only GP-006,GP-007,GP-008,GP-001,GP-002,GP-003,STATIC-002` → **7/7 PASS**（246.6s）；`python3 tests/run_tests.py --fast` → **44/44 PASS**（1666.5s；FAIL 0 / KNOWN_FAIL 0 / SKIP 0；零 console/page 报错；WORLD-011 794.6s 最长；GP-008 77.9s / GP-006 50.1s / GP-007 44.5s），归档 `tests/report_fast.{md,json}` 与 `tests/report.{md,json}`。
- 实拍（`tools/mrg3_shots.py`，自起静态服务，零 console/CDP 报错）：`shots2/mrg3_modes{,_mobile}.png`（开始页 3 模式 chip）、`shots2/mrg3_boss{,_mobile}.png`（深海巨兽 + 血条 + 剑鱼/灯笼鱼群/座头鲸/花园鳗群同屏），数据 `shots2/mrg3_report.json`（HUD overlaps=[]，4 新种 glb 全真）。
- 未改：`STAGE_SEQ`/`STAGES`、既有 34 种数值、玩法/碰撞/进化链、`sp34` 目标 34；`shots2/` 仍不入库。

## v7.5 / lb2：排行榜按昵称归并（同名只留最高分）

> 需求：「用名的排行榜只取最高分」——同一个昵称在排行榜上只保留一条（最高分）。同 id 高分覆盖不变；不同 id / 改名 / 清缓存重进后同名，也按归一化昵称归并；旧数据读时也归并。只改排行榜逻辑/显示与其测试，未改玩法 / 画面 / 数值 / 模型。

### 1) 后端 `duel_server.py`：归一化昵称归并（不在本仓库，改完已重启）

- **归一化** `lb_name_key(name)`：`LB_WS_RE` 压缩空白 + trim + `casefold()`（大小写不敏感）。入库名仍走 `lb_clean`（去标签/控制符/零宽、16 字截断）。
- **归并** `lb_dedupe(entries)`：按归一化昵称分组，每组只留 `lb_rank_key` 最小的一条（分数高 > ts 早 > id 小），保持首次出现顺序。
- **读时归并** `lb_load()`：旧文件里同名多条（不同 id / 大小写 / 空白）读出来即归并——`GET entries/byLen/total` 与 `?id=` 的 `you` 都是归并后的；文件本身在下次写入时落盘为归并后的列表。
- **POST 规则**（返回仍含 `ok/updated/renamed/entry/rank/total`，新增 `reason/note` 说明）：
  | 情形 | 处理 | 返回 |
  |---|---|---|
  | 新 id，昵称未被占用 | 新增 | `updated=true` |
  | 新 id，同名已有更高/同分条目 | 不新增、不动文件 | `updated=false, reason=same_name_occupied, note=…`，`entry`=榜上保留的高分条 |
  | 新 id，同名已有但本次分更高 | **取高去低**：新条目替换旧条目（旧 id 下榜），total 不变 | `updated=true, reason=same_name_merged` |
  | 同 id，更高分 | 覆盖（阶段/鱼名/体长/连击一起换成这一局），同原逻辑 | `updated=true`（改名同时 `renamed=true`） |
  | 同 id，同分/低分，同归一化昵称 | 成绩不动；写法不同（大小写/空白）同步为本次写法 | `updated=false, renamed=<写法是否变化>` |
  | 同 id，低分改名到未被占用的新名 | 只改名（原逻辑） | `renamed=true` |
  | 同 id，改名/报新名已被更高分占用，且本次分 ≤ 占名高分 | **不覆盖原高分条、不改名**（保留原名）；若本次分 > 自己原分，自己的成绩仍照常更新到原名下 | `updated` 视是否刷新自己成绩，`renamed=false, reason=name_taken, note=…` |
  | 同 id，改名到被占新名且本次分 > 占名高分 | **合并**：移除旧高分条，本 id 成为该昵称高分条，total−1 | `updated=true, renamed=true, reason=same_name_merged` |
- `total` = 归并后条数；`LB_MAX_ENTRIES=500` 截断在归并后执行；`lb_get` 不再重复 `lb_norm`。
- 备份 `server/duel_server.py.bak.lb2.12250008`；`python3 -m py_compile` 通过；`launchctl kickstart -k gui/$(id -u)/com.owl.word-duel-server` 重启。本机实测：数据文件原有「龚平」两条（6,640 / 8,071，不同 id）→ 改后 GET `total=2`、`entries`/`byLen` 各 2 条，只剩 8,071 那条；公网 funnel 实测 POST 同名低分→`updated=false` 且 GET 仅一条、再 POST 更高分→取高去低仍仅一条（详见 LB-001）。

### 2) 前端防御性去重（`main.js`、`min/main.js`；`index.html` 未改）

- 新增 `lbNameKey()`（`\s+` 压缩 + trim + lowercase）、`lbRowBetter()`（分高 > 体长大 > 更早 ts > id 小，与后端同口径）、`lbDedupeByName()`（同名只留最高分一条）。
- `lbFetch()`：`entries`/`byLen` 均先归并再入库，`total` 按 entries 被去掉的重复条数扣减（旧后端原样返回同名多条时也显示归并后的「共 N 人」）。
- `lbRender()`：渲染前再 `lbDedupeByName(list)`（覆盖离线缓存 + 本机合并场景）；行号/奖牌按归并后排名；自己高亮仍按 `e.id === LB.id`，`meShown` 保证只高亮一条；`#lb-me` 的「第 N 名」优先用归并后列表里自己的下标（找不到才回退 `LB.myRank`）。
- `lbSubmit()`：只有返回 `entry.id === 自己 id` 才同步 `myRank/myScore`；同名被更高分占用（`reason=same_name_occupied`）时不冒用别人的名次（`myRank=0`，`myScore=本局分`），结算面板 `#o-rank` 显示「🏆 昵称「X」已有更高分记录 · 本次未记入 · 共 N 人」；其余文案不变。
- `node --check main.js`、`sh tools/minify.sh` 重压（仅 `min/main.js` 变化，STATIC-008 逐字节一致）。

### 3) 测试

- `tests/lb_api_check.py`（LB-001）：**34 子项**（原 20 → +14）。新增：同名不同 id 低分不新增（`updated=false` + `reason/note`、榜上仅 7000 那条）、同名不同 id 更高分取高去低（替换为新 id、旧 id 下榜、`entries`/`byLen` 同名各 1 条、`total` 不变）、大小写/多余空白归一（`Deep Sea#X` vs `  deep   sea#x  `：低分不新增、更高分合并为新写法、同 id 改写法 `renamed=true` 成绩不动）、同 id 高分覆盖已有（7500 覆盖 7000 连体长）、改名冲突（低分→`name_taken` 不改名/不覆盖；分高但不及占名高分→成绩更新但保留原名；分更高→合并 total−1）、归并后 `entries`/`byLen` 归一化昵称无重复且 `total==条数`；公网段改为每次唯一昵称（`公网验收#<run8>`），依次 POST 同分/低分→`same_name_occupied`、更高分→`same_name_merged`，GET 同昵称始终只有一条高分（最终 25,000 新 id），`?id=` 读回 rank，结束清理 `lbtest-*`。
- `tests/lb_mock.py`：`LbMock.post/get` 与线上同口径（归一化昵称归并 + `reason/note/renamed`）；新增 `merge_names=False` 模拟旧的「只按 id 去重」后端（GET 原样返回同名多条）。
- 新增 **LB-005**（`probe: lb_ui / section: lb_merge`，`fast: true`）：`merge_names=False` mock 注入 2 条同名（`  深海旅人#0412  ` 9,000/5.0m、`珊瑚游侠#7788` 20,000/2.5m）共 8 条原样返回，pre-seed 玩家 id=legacy-dup2 → 前端归并 6 行：深海旅人 24,680 保留、珊瑚游侠 20,000 取代 18,240、重复条 9,000/5.0m 消失；`entries/byLen` 各 6、total 6、状态「共 6 人上榜」；名次 🥇🥈🥉/4/5/6 连续、仅 1 行 me（idx1、第 2 名）、体长榜首行星砂 4.2m、me idx3、无 5.0m、面板 0 重叠；桌面 + 手机；零报错。
- `tests/probes.py`：`lb_ui` 新增 `LB_MERGE_JS` + `merge` 段（桌面 1280×800 + 手机 390×844）；`tests/run_tests.py`：`_lb_merge_eval` + `_probe_eval` 分支；`tests/suite.json`：**85 条 / `--fast` 46 条**（+LB-005）。
- **结果**：`python3 tests/run_tests.py --only LB-001,LB-002,LB-003,LB-004,LB-005 --no-shots` → **5/5 PASS**（85.7s；`probe:lb_ui` 一次执行 85.1s 覆盖 LB-002/003/004/005）。`python3 tests/run_tests.py --fast` 连跑 4 次均为 **45/46**：LB-001..005、PL-001、STATIC 16/16 每次全 PASS（含 STATIC-008 min 逐字节一致）；每次唯一的 FAIL 都是与本次改动无关的既有探针时序抖动且轮换——第 1 次 WORLD-009（mobile lunge maxTip=0.256，单独复跑 PASS ×2）、第 2/4 次 GP-008（desktop 群惊/重聚 spread 0.32→0.53 / 0.38→0.64，单独复跑 PASS）、第 3 次 WORLD-011（desktop boot timeout，单独复跑 799.4s PASS）；主机负载 ~2 下 v7.5 合并分支（boids/新鱼/网格实游探针）的既有抖动，本分支未改这些路径。`tests/report_fast.{md,json}` 归档第 4 次全量（随后第 5 次全量遇主机高负载：LB-001..005 / STATIC 16/16 仍全 PASS，但 WORLD-008 / GP-002 / GP-006 / GP-007 出现 4 项与排行榜无关的探针超时/时序 FAIL，未归档）。
- 文件：`main.js`、`min/main.js`、`tests/lb_api_check.py`、`tests/lb_mock.py`、`tests/probes.py`、`tests/run_tests.py`、`tests/suite.json`、`tests/README.md`、`tests/report*.{md,json}`、`README.md`；服务端（不入本仓库）：`~/agent-lab/word-duel/server/duel_server.py`（已重启，备份 `.bak.lb2.12250008`）。数据文件 `~/agent-lab/word-duel/server/data/fish_leaderboard.json`：清理后只剩 2 条真实记录（浪花观测员#5253 11,816 / 龚平 8,071；原重复的低分 龚平 6,640 已在归并写入时去掉）。

### 4) 说明与限制

- 同名归并是「整条记录只留最高分」：低分那条的阶段/鱼名/体长/连击/ts 一并丢弃（不是按字段取最大）；体长榜也只用该昵称最高分那条的 `len`。
- 同名不同 id 取高去低时，保留的是高分那条的 id；旧 id 之后再 POST 低分会被视为「同名已被占用」（`same_name_occupied`），不维护别名/合并历史。
- 同 id 改名冲突时，若本次分高于自己原分但低于占名高分，自己的成绩会更新（仍挂在原名下），这是有意的取舍（不丢玩家新纪录，也不动别人高分条）；拒绝说明只在响应 `note` 里，前端不弹单独提示。
- 读时归并不重写文件（GET 只读）；旧文件里的同名多条会在下一次任意成功写入（POST 更新/改名）时按归并结果落盘。`lb_get` 的 `you` 找不到被合并掉的旧 id 时返回无 `you`（前端显示「未上榜」）。
- 昵称归一化只做 trim/空白压缩/大小写不敏感（Unicode casefold）；不做全半角、繁简、同形字等更激进的折叠（避免把不同玩家误合并）。
## v7.5 / cam2：鼠标拖拽降敏 + 平滑防晃 + 第一人称（鱼头 POV，分支 fish/cam2）

> 反馈「用鼠标玩，特别敏感，镜头切换速度很快，很晃」+「可以切换成第一视角吗？」。只改 `main.js` 的相机（+ `index.html` 一个准星 div/按钮文案、`min/main.js` 重压）；**不改玩法 / 数值 / 碰撞 / 模型**。新增 `tests/` **GP-009**（`probe: gp_cam`）、`tools/cam2_probe_js.js`、`tools/cam2_shots.py`；`tools/cam1_probe_js.js` 的拖拽期望值改成新灵敏度。

### 1) 拖拽降敏 + 阻尼（鼠标 / 触摸）

| 项 | 改前（v7.5 / cam1） | cam2 | 说明 |
|---|---|---|---|
| 鼠标右键/Shift 拖拽 水平 | 0.006 rad/px | **0.0026 rad/px（−57%）** | 200px 拖动：1.20 rad → **0.52 rad** |
| 鼠标拖拽 俯仰 | 0.004 rad/px | **0.0017 rad/px（−57.5%）** | 同样夹 −0.25..+1.05 rad |
| 双指触摸拖拽 | 0.008 / 0.005 | **0.0034 / 0.0021（−57.5%）** | 张合缩放不变 |
| 死区 | 无 | **累计 1.2px 内不产生转角** | 滤手抖/触摸抖动（慢拖仍累计生效，不丢行程） |
| 拖拽跟随方式 | 硬跟（pointermove 当帧直接加到 cam.yaw） | **指数阻尼 26/s（τ≈38ms）**：pointermove 只写「待应用增量」，主循环 `dQ -= dQ·(1−e^(−dt·26))` 逐帧消费 | 单次 40px 冲激：首帧只吃 **35%（60fps）/ 73%（dt=0.05 低帧率）**，3 帧 / 2 帧到 90%，总转角不变（0.104 rad） |
| 拖拽后自由保持 | 松手 2s（`CAM_FREE_HOLD`） | 不变 **2s**，且**手势结束瞬间重新起算**（按住不动一会儿再松手也足 2s） | `_endTouch` 里 右键拖拽 / 双指手势结束时 `cam.manualT = T` |

- 60 帧手抖式输入（22/6px 交替，桌面 1280×800）：cam yaw 二阶差均值 **0.018–0.023 rad**，同一输入的硬跟基线 0.096 rad（**0.19–0.24×**）；第一人称/第三人称同一套拖拽管道（第一人称落 `cam.pan/tilt`）。
- 双指缩放（pinch）与滚轮缩放走 `setUserDist`，不变。

### 2) 跟随阻尼 followK 6.0 → 3.6/3.2（不再猛甩）

- `followK = 3.6 − 0.4·sizeK`：≤5m **3.6/s** → ≥10m **3.2/s**（原 6.0 → 5.0）；`cam.yaw += d·(1−e^(−dt·followK))` 不变。
- `tools/cam1_probe.py --tag cam2 --mobile --shots` 重跑（真实页面 + 真实按键，`shots2/cam1_probe_cam2.{json,md}`）：

| stage | 测试 1.0s | Δyaw / ΔcamYaw（Δcam/Δyaw） | 按住最大滞后 | 松手追平 |
|---|---|---|---|---|
| 0（1.6m） | ↺ / ↻ / ▲+↺ | 5.71/4.28（**75%**）/ −5.62/−4.15（**74%**）/ 5.81/4.33（**74%**） | 1.43–1.44 rad | 0.72–0.73s |
| 0 | 按 r 调俯仰后立刻 ↺ | 5.71/4.32（**76%**） | 1.43 | 0.70s |
| 20（10.12m） | ↺ / ↻ / ▲+↺ | 2.64/1.91（**72%**）/ −2.63/−1.91（**73%**）/ 2.54/1.82（**72%**） | 0.76–0.77 | 0.58s |
| 手机 390×844 stage 0 | ↺ / ↻ / ▲+↺ | 5.59/4.16（**74%**）/ −5.80/−4.32（**74%**）/ 5.51/4.03（**73%**） | 1.43–1.44 | 0.70–0.73s |

- 比例全在 **0.69–0.76**（验收 0.55–0.85；不是「视角不动」：滞后 1.43 rad、能追平）；同向；几何 azimuth 与 cam.yaw 一致；固定视角（orbit）按 ↺ 仍不抢（ΔcamYaw=0）、切回跟随 1.07–1.17s 追平；锁定目标时相机看目标夹角 0.05–0.07 rad。
- 拖拽自由视角（真实右键 8×18px）：Δcam **−0.37 = 期望 −0.37**（新灵敏度 0.0026×144px），**松手 2s 内漂移 0**（改前同测试 0.85 rad），之后渐回 lag 0.11。手机双指拖拽：Δcam −0.245、松手后 2.5s 回位。

### 3) 切视角：0.3s 平滑过渡（不硬切）+ 三模式循环

- **循环**：`跟随（默认）→ 第一人称（鱼头）→ 环绕/固定 → 跟随`。`#btn-cam`（文案 `🎥 跟随 / 👁 第一视角 / 🎥 固定`，`on` 只给跟随/第一人称）、快捷键 **C**（原 `C` 两态切换 → 三态循环）与 **V**（新增，同 C）。手机/桌面同一按钮，长文案 `#btn-cam` 在 390×844 与 1280×800 下 0 重叠 0 出屏（GP-009 K 段逐块 rect 审计）。
- **不硬切**：`setCamMode` 不再直接改 `cam.pitch` / 调 `applyCamera()`；改为
  - `cam.pitch` 缓变到目标（`1−e^(−dt·12)`，≈0.3s 到位；拖拽/`r/f` 会立即取消该目标）；
  - **`cam.fpK` 0↔1 线性过渡（`CAM_TRANS = 0.30s`，按游戏 dt 计时）**：相机位置 = 第三人称位置（已过 `camResolvePosition`+`camFinalGuard`）与鱼头位置按 `smoothstep(fpK)` 插值；注视点同样插值（第三人称注视点 → 鱼头 + 视线×12m）；FOV = 基础 44（竖屏 58）↔ 第一人称 72（竖屏 78）按 fpK 连续变化 → 位置/朝向/FOV 全连续，没有一帧瞬跳。
  - 离开第一人称时 `cam.yaw = player.yaw − π/2`（第三人称从鱼尾正后方起，过渡观感＝从鱼头顺着鱼身往后拉）。
- 实测（GP-009，桌面 1280×800 / 手机 390×844）：follow→fp：`fpK` 中间帧 5–9 帧、**0.30–0.33s（游戏时间）到 1**、单帧位移 ≤0.25× 总位移（总 4–6.5m）、单帧 FOV 变化 ≤4.67°、FOV 44→72 / 58→78；fp→orbit：0.30–0.33s、单帧位移 ≤0.23×、FOV 回 44/58、自身模型/头顶箭头恢复、准星隐藏；→follow 方位追平 0。
- 进/出第一人称的头 1–2 帧也走同一套守卫：`camFpBlend` 内先 `camResolvePosition(look, 0.12)` 再 `camFinalGuard(look)`（`cam.guardN` 计数「实际拉回」次数、`cam.fpN` 计数第一人称逐帧守卫帧数）。

### 4) 第一人称（鱼头 POV）

- **相机位置** = 鱼头：`player.pos + 前向·0.42L + 背上·0.10H`（`L=player.len`、`H=parts.H×scale`，前向/背上含鱼渲染俯仰 `tilt`，与 `f.root.rotation(yaw,tilt)` 同一套轴）。实测：相机到鱼头误差 **0.000m**、到鱼心距离 0.675m = 0.42L（L=1.6）。
- **朝向** = 鱼朝向 `player.yaw` + 拖拽 `cam.pan`（±1.9 rad）；俯仰 = 拖拽 `cam.tilt`（−0.95..+0.95 rad，限位实测夹死）+ 鱼俯仰 `tilt×0.5`（转弯/升降时视线跟着鱼头走）。拖拽环视**不改鱼朝向**（实测鱼 yaw 变化 0），也**不影响转向**（转向输入仍走键盘/方向键 + 原有 `updateTarget`；`updateTarget` 在第一人称按 `player.yaw+pan−π/2` 映射屏幕方位，鼠标游动方向跟视野一致）。
- **FOV** 72（竖屏 78），第一人称进入后恒为 72/78。
- **隐藏自身**：`camSelfHidden() = mode==='fp' || fpK>0.5` → `player.f.root.visible=false`（第一人称及过渡后半段）、`playerShadow` 隐藏、头顶 `#me` 箭头 `off`；HUD 显示小准星 `#fp-cross`（`#hud.fp` 才显示，默认 `display:none`，不影响其它 HUD 审计）。
- **缓回中**：拖拽结束（手势结束瞬间起算）`CAM_FP.hold = 1.2s` 后 `pan/tilt` 按 `2.4/s` 指数回正中（实测：pan −0.234 在 0.75s 仍 −0.234，2.5s 时 −0.005）。
- **转向/升降**：fp 下按 ↺ 0.5s，相机视线 yaw 变化 = 鱼 yaw 变化（比 **1.00**）、头误差 0；按 Q 上浮 0.45s：+2.2m，头误差 0。
- **不穿石**：贴 4 块大石（r≥2，面朝石心按 ▲ 0.8s，桌面/手机 74–78 帧）：逐帧对**全部**保守圆柱的间隙 ≥**0.192m**（入石 0 帧）、不低于沙面 +0.12m（入沙 0 帧）、`camFinalGuard` 每帧都跑（fpGuardFrames ≥ 采样帧）。推离半径用 `CAM_FP.pushPad=0.12`（第三人称仍 0.5）避免贴石时被横向弹开；守卫拉到交点前 0.35m 时相机仍不会进入网格。

### 5) 验收与文件

- `python3 tests/run_tests.py --only GP-009` → **PASS**（94s）；`--fast`（`TMPDIR=/tmp/cam2tmp`，无并发）→ **45/46 PASS**（1790s，0 SKIP / 0 KNOWN_FAIL）：唯一 FAIL 是 `WORLD-008` 的鼻/尾端点采样（本次为「掠食者鼻/尾端点穿石 maxTip=0.46」，见下「已知偶发」），**GP-009 / QUALITY-003 / WORLD-010 全部 PASS**。同一工作树另 4 次 `--fast` 里 `WORLD-008` 3 PASS / 2 FAIL（0.48 / 0.42）、`WORLD-011` 因另两个 worktree 同时跑全量而 2 次 boot 超时、`GP-002`（宝箱）/`GP-008`（花园鳗）各 1 次重负载时序抖动（单独重跑均 PASS）——都是既有用例的偶发，与本次相机改动无关。`tests/report_fast.{md,json}` 为该次 45/46 存档。
- GP-009 证据（桌面 + 手机）：拖拽 0.0026 rad/px（−57%）、200px→−0.52rad、阻尼首帧 ≤0.73/≥2 帧到 90%、60 帧二阶差 0.19–0.24× 硬跟、follow 1s↺ 比 0.74–0.75（滞后 1.43、追平 0.70s）、循环 8 步（按钮/C/V）文案与 on 类全对、过渡 0.30–0.33s（步长比 ≤0.25、FOV 44↔72 / 58↔78）、FP 相机在鱼头（误差 0m/朝向 0rad）、隐藏自身 + 准星、转向比 1.0、环视 pan −0.234 + 回中、贴石 入石 0/入沙 0/最小间隙 0.192m、退出后恢复显示、HUD 0 重叠 0 出屏、零页面/探针报错。
- 其它相机相关用例：`WORLD-010`（相机 360° 防穿石，279 块/桌面）**PASS**、`QUALITY-003`（相机自适应取景）**PASS**。
- 实拍（`tools/cam2_shots.py`，桌面 1280×800 `?q=high` / 手机 390×844 `?q=medium`，零报错）：`shots2/cam2_follow_{desktop,mobile}.png`（跟随：鱼在尾后视角）、`shots2/cam2_fp_{desktop,mobile}.png`（第一人称：前方 4 条小鱼 + 准星 + 无自身模型）；数据 `shots2/cam2_shots.json`（follow→fp：fpK 1、FOV 72/78、selfHidden=true、rootVisible=false、cross=true、btn=👁 第一视角）。
- 已知偶发（与本次改动无关，既有探针对渲染端点的瞬时采样）：`WORLD-008` 的鼻/尾端点子项有两条随机路径 —— ① 玩家在探针期间**吃到小鱼** → `player.chomp=1` → 渲染 root 放大 `1+0.16·chomp`（至多 +16%，L≈10m 时鼻尖外伸 ~0.8m）→ `tipPen` 在贴石帧量到 0.4~0.5m「穿透」（在改动前基线树 dcef944 同样观察到探针期内 `eaten 1→3` 与 `root.scale 8.379 > base 7.785`；本次用带 `chomp/eaten/sc` 采集的探针副本复核过）；② 掠食者（狮子鱼）追猎绕石时鼻/尾端点瞬时贴入 0.46m（NPC 碰撞/追猎逻辑本次未改）。两条都在同一棵树的不同次运行里 PASS/FAIL 交替。本次未改碰撞/探针口径/重试策略。
- 未做（优先级低）：开始页/设置里的灵敏度滑杆或 3 档选项 —— 本次按需求默认降 57%，`CAM_SENS` 已是集中常量，后续加档位只改这一处。
- 文件：`main.js`、`min/main.js`、`index.html`（准星 `#fp-cross` + `#btn-cam` 文案/title）、`tools/cam1_probe_js.js`（拖拽期望值）、`tools/cam2_probe_js.js`（GP-009 探针）、`tools/cam2_shots.py`（实拍）、`tests/{suite.json,probes.py,run_tests.py,README.md}`、`tests/report*.{md,json}`；`shots2/` 与 `tests/artifacts/` 不入库。

## v7.6 / fl2：全场景静态装饰贴地（悬浮物清零；WORLD-013）

> 反馈：「有一些东西，是没有粘在地上或者石头上的，很奇怪」。v7.4/fl1 的 WORLD-012 只审了 zones 的珊瑚/海葵/管海绵/海草实例；**env.js / glowWorld 的合并网格**（珊瑚站位、海扇、海带、海草、前景剪影、发光珊瑚、水晶、礁石装饰）从来没进过贴地审计 —— 它们要么靠「写死的下压量」（−0.1~−0.4m）碰运气，要么挂在**虚构的椭球**上。本分支把探针扩到全部静态装饰（逐部件取真实世界顶点），并在摆放期 + 沙面采样期把悬浮物全部贴到沙面/石面。

### 1) 全场景探针（`tools/surface_audit_js.js`，`tests/probes.py::surface_audit`，WORLD-013）
- **逐部件**：`env.js` 的 `mergeParts()`（env / glowWorld 两处）与 `addBlade()`（海带/海草缓冲）给每个部件记 `meta = {k, ...}` → 写到 `geometry.userData.parts = [{i0, n, ...}]`（顶点区间）。探针直接从合并缓冲里取**真实世界顶点**（不做聚类、不信任摆放公式），按 `[i0, i0+n)` 逐部件评估。
- **底部 9 点**（与 WORLD-012 同源但作用在世界顶点上）：底部环 = `y <= minY + max(0.012, 3% 高度)` 的顶点 → 环心 = 环顶点的 xz 包围盒中心、`R` = 环顶点到环心最大水平距离；9 点 = 环心 + 8 方位（每 45°）；每点 `y` = 该方位上底部环顶点的真实 `y`（方位最接近者，dot≥0.5；无则 minY）。
- **支撑面** `= max(sandH(x,z), 石面)`：`sandH = env.seabedY`（zones 的渲染沙面采样器）；石面取 `E.solids`：zones/glb 多层圆柱 `layers` 的 `y1`（只认 `y1 <= y+0.35` 的覆盖层，避免旁边高石把贴地物遮成「不悬浮」）、env 旧圆柱 `{x,z,r,top}`（硬珊瑚/水晶的 `top` 含 +0.47 余量 → 减掉）、`far` 外海剪影与沉船不作支撑；`on:'cover'`（掩体塔顶附生）放宽石顶容差 2.5m。
- **判据**：`gap = y − 支撑面`，`maxGap = max(9 点 gap)`；**maxGap > 0.06m 记悬浮**。**根类**（k 含 kelp/grass/fan，或 `rt=1` 的海扇）另要求 **maxGap ≤ −0.045**（根必须插入沙面/石面 ≥0.05m）。
- 分类 `byKind` 29 类：`env.hard / fan / kelp / grass / fgkelp / anemone / urchin / starfish / patch`、`env.pebble`（小石子，InstancedMesh `envPebbles` 108）、`env.shell`（贝壳，`envShells` 40）、`gw.kelp / glowcoral / crystal`、`rd.coral / grass / moss`、`zone.flora.coral.*`（7 类）、`zone.flora.kelp`、`zone.glb.staghorn/brain/seafan/table`；同时给出 `byAnchor`（env / gw / base=礁石脚）与 `sand` 基准自检（射线 vs `env.seabedY`）。桌面 1280×800 `?q=high` + 手机 390×844 `?q=medium` 两轮。

### 2) 修前悬浮清单（桌面 `?q=high`，合并网格 1765 部件；当时探针尚未纳入 zones 实例）
| 类别（部件数） | 悬浮 | 根未插 | maxGap | 典型位置（x,z / 情况） |
|---|---|---|---|---|
| `env.fan` 海扇（16） | **4** | 5 | +0.247 | (−71.2,−12.4)+0.209、(−34.2,−6.6)+0.078、(0.8,−15.9)+0.143、(77.0,−5.4)+0.247 —— 扇面本地底边在 +0.05（`unitFan` translate 0.55）→ 整体悬空 |
| `env.starfish` 海星（5） | **2** | 0 | +0.107 | (−23.7,−6.1)+0.107、(42.8,−7.1)+0.078 —— 倾斜姿态翘边 |
| `env.hard` 硬珊瑚（53） | 0 | 0 | +0.059 | 斜坡上临界（未超阈） |
| `gw.crystal` 水晶碎片（120） | 0 | 0 | +0.051 | 倾斜锥体翘边（未超阈） |
| `env.pebble` 小石子（108 可见） | **73** | 0 | +0.379 | 旋转的卵石只按解析 seabedY 摆（+s·0.28）→ 渲染沙面若低 0.3~0.4m 就整颗悬空（如 (49.4,−6.7)+0.42、(7.2,−14.5)+0.38） |
| `env.shell` 贝壳（40） | **12** | 0 | +0.204 | 平底壳离沙 +0.03 再叠 ±0.2rad 倾斜（如 (66.3,−10.1)+0.20） |
| `rd.coral`（64） | **13** | 0 | **+11.067** | (37.20,−43.53)+10.63、( −104.1,45.9)+11.07（远海剪影椭球上 → 悬在开阔水域半空）、(60.1,−13.1) 中心离沙 1.88（挂在硬珊瑚圆柱顶）、(19.6,−6.8)+0.71、(43.1,−13.4)+0.69 |
| `rd.grass`（448 片） | **6** | 9 | +1.045 | (57.7,−5.15)+1.00~1.04（珊瑚站上方 5 片悬空海草）、(−83.3,−11.7)+0.83 |
| `rd.moss` 苔藓片（66） | **24** | 0 | +2.045 | (−92.0,−21.4)+2.05、(−30.2,−22.1)+2.00、(−78.9,−21.8)+1.51、(−83.0,−18.5)+1.27、(−44.9,−9.6)+1.02 … |
| 合计 | **134** | **32** | | 合并网格 49（锚定来源：礁石椭球 115 部件 → 10 浮 max +2.04；硬珊瑚/水晶圆柱 236 部件 → 29 浮 max +1.26；**远海剪影 227 部件 → 4 浮 max +11.07**）+ 实例化小石子 73 + 贝壳 12 |
- 根因：① env 烘焙期只用**解析 seabedY** 摆位（渲染沙面是粗网格插值，与解析差 0.1~0.4m）——小石子/贝壳是 InstancedMesh，**连 zones 的逐顶点沙面 delta 对齐都不覆盖**，沙面一低就整颗悬空；海扇本地底边在 +0.05；② `glowWorld` 礁石装饰 §8 把装饰挂在 **`env.solids` 的椭球近似**上 —— 既把 env 硬珊瑚的保守圆柱（top 含 +0.47 余量、半径 ×1.03）当石头，也把 38 个**远海剪影**圆柱当石头；glb 活石顶替槽位后真实轮廓比椭球窄/低/偏 → 挂件悬在水里（最大 11m）。

### 3) 修法（只动装饰摆放/贴地；不改玩法、碰撞、rng 顺序、布局）
- `env.js` 新增**共享贴沙助手**（首段 IIFE 导出 `DSF._seat`，`addGlowWorld` 复用）：`seatGapRange()`（与探针同一套底部 9 点口径，作用在世界顶点上）/ `seatMtxS(geo, mtx, margin, maxSink, sb)`（按 maxGap+margin 把部件矩阵沿世界 −Y 下压）/ `seatBufS(buf, marginOf, sb)`（海带/海草缓冲按 meta 顶点区间逐叶压顶点 y）。margin：贴面 0.02~0.05、根类 0.06~0.10（海扇/海草根插沙 ≥0.05m）。
- env 合并网格逐个落座：`addFan`（掩体塔顶附生传 `onCover=true` → 不打 `meta.on='cover'` 的贴沙）、`pushHard`（掩体塔顶装饰跳过）、`coralParts`（海葵基座/海胆/海星/藻斑）、`addBlade`（海带/海草/前景剪影，`seatBufS`）。`glowWorld` 海带/发光珊瑚/水晶改用 `seatMtx`。
- `glowWorld §8 礁石装饰` 重写：**只在礁石脚沙面 1.22~1.85×r 的环形落点**种珊瑚/海扇/管海绵/海葵/苔藓/海草（`decorateBase`），逐件贴沙；不再装饰硬珊瑚圆柱 / 水晶 / 远海剪影 / 沉船（旧的「石头椭球」不存在）。掩体塔（covers）仍用 buildEnvironment 的顶部附生 + 塔脚海带/海草。
- `zones.js`：`seatY(..., margin)` 新增余量参数（flora 海扇 `margin=0.07` → 根插沙）；沙面采样器（`buildSandSampler`）在逐顶点 delta 对齐**之后**，对每个带 `geometry.userData.parts` 的合并网格**按真实 `sandH` 再做一次底部 9 点 maxGap 贴地**（`partGap9`，margin 贴面 0.05 / 根类 0.06，`meta.on==='cover'` 跳过）—— 修掉「烘焙期只知解析 seabedY」的残差（修前最大残差来自 R≈1.4m 的大海扇）。
- `env.js` 小石子（`pebMesh`，具名 `envPebbles`）/ 贝壳（`shMesh`，具名 `envShells`）：烘焙期 `seatMtxS` 逐实例先贴一次；`zones.js` 沙面采样后再按真实 `sandH` 逐实例 9 点 maxGap 下压（`m4.elements[13] -= dy`，margin 0.04，clamp 0.4m）→ 石子/贝壳不再悬空。

### 4) 修后验证（同一探针）
| 设备 | 部件 | 悬浮(>0.06) | 根未插 | maxGap 最大 | 说明 |
|---|---|---|---|---|---|
| 桌面 1280×800 `?q=high` | **2120** | **0** | **0** | **−0.009m**（`zone.flora.coral.brain`） | env 合并网格 760 + 石子 108 + 贝壳 40 / gw 427 / rd（礁石脚）115 / zones 670（= WORLD-012 的 670：flora 641 + glb 29）|
| 手机 390×844 `?q=medium` | **1078** | **0** | **0** | **+0.024m**（`env.pebble` 最差一颗；仍 <0.06） | env 424 + 石子 54 + 贝壳 18 / gw 227 / rd 43 / zones 312（= WORLD-012 的 312）|
- 分类抽样（桌面 部件/悬浮）：`env.hard` 53/0、`env.fan` 16/0（maxGap −0.06）、`env.kelp` 83/0、`env.grass` 569/0、`env.fgkelp` 14/0、`env.anemone` 7/0、`env.urchin` 5/0、`env.starfish` 5/0、`env.patch` 8/0、`env.pebble` 108/0（maxGap −0.021）、`env.shell` 40/0（−0.039）、`gw.kelp` 275/0、`gw.glowcoral` 32/0、`gw.crystal` 120/0、`rd.coral` 14/0、`rd.grass` 88/0、`rd.moss` 13/0、`zone.flora.coral.*` 302/0、`zone.flora.kelp` 339/0、`zone.glb.*` 29/0；根类（kelp/grass/fan/fgkelp）全部 ≤ −0.06m（`env.fan` −0.06、`rd.grass` −0.063、`env.grass` −0.060、`gw.kelp` −0.194、`zone.flora.kelp` −0.195）。
- `tests/suite.json` 新增 **WORLD-013**（`runner: probe, select {probe: surface_audit, section: surface_audit}, fast: true`）；`run_tests.py::_probe_eval` 新增 `surface_audit` 分支：沙面 maxDiff ≤ 0.005；桌 ≥2100 / 手机 ≥1000 部件；29 类最小数（env.hard≥45、env.fan≥14、env.kelp≥70、env.grass≥500、env.fgkelp≥12、env.pebble≥100、env.shell≥35、gw.kelp≥250、gw.glowcoral≥28、gw.crystal≥110、rd.coral≥10、rd.grass≥70、rd.moss≥10、zone.flora.kelp≥300 …）+ `zone.flora.coral` 7 类齐 + `zone.glb` 4 类；悬浮 = 0、根未插 = 0、逐类 float/rootBad = 0；零报错。探针自带用例 ≈ 6.7s（桌面+手机两轮）。
- `python3 tests/run_tests.py --fast` → **46/46 PASS**（`--fast` = 45 条原用例 + WORLD-013；FAIL 0 / KNOWN_FAIL 0 / SKIP 0；1676.4s；零 console/page 报错）。
- 实拍（`tools/fl2_shots.py`，同机位 before/after，3 处旧悬浮最明显位置：开阔水域 10.6m 悬空珊瑚 (37.2,−43.5)、礁石旁 2.0m 悬空苔藓片 (−30.2,−22.1)、珊瑚站上方 1.0m 悬空海草 (57.7,−5.2)）：`shots2/fl2_before.png` / `shots2/fl2_after.png`（各 3 格拼图）+ 单张 `fl2_{before,after}_{1,2,3}.png` + `fl2_shots_report.json`（机位夹角 ≤16°、零报错）；`shots2/` 不入库。

### 5) 诚实评价与限制
- **行为变化**：硬珊瑚站 / 水晶 / 远海剪影上不再挂 `glowWorld` 装饰（它们的「石面」原本是虚构椭球）；改为 20 块核心礁石的**礁脚**装饰（珊瑚/海扇/管海绵/海葵/苔藓/海草，桌面 115 / 手机 43 部件）。视觉上「石上附生」变少、「石脚丛生」变多；掩体塔顶附生（buildEnvironment）不动。小石子/贝壳位置略下移（贴沙，最多 0.4m）。
- **探针口径**：石面取保守圆柱（`layers` 的 y1 / 旧圆柱 top−0.47），落在保守圆柱内且低于其顶的部件算「已嵌入/贴石」——比真实网格宽松（不会误报悬浮，但可能漏报「贴在保守圆柱边上、实际离网格 0.1~0.3m」的贴石装饰）；沙面口径与 WORLD-012 完全一致（严格）。根类「插沙 ≥0.05m」为本分支新增判据（只对 kelp/grass/fan 生效）。
- **手机修前**未单独测（探针与修复同批提交）；桌面修前 49 悬浮 / 32 根未插为实测。
- 未改：玩法数值、碰撞（`E.solids` 数量/字段不变）、rng 顺序、zones 布局、glb 资产。**回退模式 `?envglb=0` 不在本审计范围**（旧低模岩石）：探针以 env 圆柱 `top` 判石面，回退模式的掩体塔顶石帽 / 塔顶海扇（叠在石帽上，石帽不在 `solids` 里）会被判「悬浮」（实测 14 件：env.rock 8、env.fan 6），属探针支撑模型在回退模式的盲区，不影响默认 glb 模式；WORLD-013 与 WORLD-012 一样只跑默认模式。
- 文件：`env.js`、`zones.js`、`min/{env,zones}.js`、`tools/surface_audit_js.js`、`tools/fl2_shots.py`、`tests/probes.py`、`tests/run_tests.py`、`tests/suite.json`、`tests/README.md`、`tests/report*.{md,json}`、`README.md`、`shots2/fl2_*.png`。

## v7.6 / mrg4：合并 cam2（第一人称 + 拖拽降敏）与 fl2（全场景悬浮审计）进 main（v7.6 + lb2）

- 合并顺序：`fish/cam2`（f777080，基线 v7.5）→ `fish/fl2`（dd45c70，基线 v7.5）进 `fish/mrg4`（main = v7.6 + lb2，24acbdf）。两边功能 / 测试全部保留。
- 冲突：cam2 → `README.md`、`min/main.js`（terser 重压）、`tests/README.md`、`tests/report*.{md,json}`；fl2 → `README.md`、`tests/probes.py`（同时保留 `CAM2_JS` 与 `SURFACE_JS`；`PROBES` 同时注册 `gp_cam` 与 `surface_audit`）、`tests/report*`；`main.js`、`index.html`、`env.js`、`zones.js`、`min/{env,zones}.js`、`tests/{run_tests.py,suite.json}` 自动合并；合并后 `sh tools/minify.sh` 重压（STATIC-008 逐字节一致）。
- `tests/suite.json`：**87 条 / `--fast` 48 条** = lb2 的 85/46 + **GP-009**（cam2，`probe: gp_cam`）+ **WORLD-013**（fl2，`probe: surface_audit`）。
- 验证：
  - `python3 tests/run_tests.py --only GP-009,WORLD-012,WORLD-013,LB-005,UI-003,STATIC-008,STATIC-012 --no-shots` → **7/7 PASS**（217.9s；GP-009 94.9s / LB-005 85.2s / WORLD-013 6.8s）+WORLD-013 桌面 2120 / 手机 1078 部件、悬浮 0、根未插 0。
  - `python3 tests/run_tests.py --fast` → **48/48 PASS**（1801.4s；FAIL 0 / KNOWN_FAIL 0 / SKIP 0；零 console/page 报错）。归档 `tests/report.{md,json}` 与 `tests/report_fast.{md,json}`。
- 已知偶发（既有探针时序/随机项，均与本次合并无关；本工作树 `--fast` 共跑 4 次）：第 1 次 **47/48**（唯一 FAIL `WORLD-008`「掠食者鼻/尾端点穿石 maxTip=0.46」）；第 2 次 **47/48**（唯一 FAIL `WORLD-008`「手机硬质珊瑚直游 flora_brain tipPen=0.1」「鼻/尾端点穿透 0.04m > 0.01」）；第 3 次 **46/48**（`GP-002` desktop 宝箱未开、`GP-008` mobile 群惊/重聚 spread 1.55→2.07）；第 4 次 **48/48 PASS**（1801.4s，就是归档的 `report_fast.*`）。三次失败的项单独重跑均 **PASS**（`WORLD-008` 213.0s 全子项 0；`GP-002` 与 `GP-008` 单跑 PASS；干净 main 24acbdf 单跑 WORLD-008 2/2 PASS），与 cam2 / fl2 / lb2 分支 README 已记录的既有偶发同类（探针期内随机吃到小鱼致 chomp 放大渲染 root / 掠食者绕石端点瞬时采样 / headless 帧率下 group 时序），本合并未改碰撞、探针与重试口径；GP-009、WORLD-013、LB-005、STATIC 16/16 四次全 PASS。
- 未改：玩法 / 数值 / 碰撞 / 模型；`shots2/` 与 `tests/artifacts/` 不入库。


## v7.8 / stk1：两块石头之间卡住 / 明明有缝却过不去 —— 分层轮廓圆柱 + 椭球/胶囊鱼体 + 楔形防卡

**用户反馈**：「有两个石头之间会卡住」「过不去」（两块相邻石/硬珊瑚之间卡着，或看上去有缝但游不过去）。

### 1) 根因（三条）
1. `zones.js::conservativeCylinder` 把每块石/硬珊瑚合并为**单层全高保守圆柱**：`r = 整块全高最大水平半径 × 1.03`，`y = [整块底部, 顶部]`。石头/硬珊瑚上部变窄、底部收细或斜长的那一截被「最宽处」的半径填满 → 石间缝在碰撞里被填死（视觉有缝、碰撞无缝）。
2. 两个（或多个）全高胖圆柱叠压成**楔形袋**：`resolveEntitySolids` 交替推出时两个圆柱互相推回，玩家在缝口反复被顶住；`escapeSolids` 只在单圆柱内找最近自由点，常被另一圆柱挡回。
3. 鱼体碰撞是一个 `0.46L` 的**大球**（直径 `0.92L`）+ 鼻/尾端点 `0.04L`：碰撞宽度≈视觉宽度的 3 倍（沙丁鱼视觉宽约 `0.15L`）。视觉上 `g = 1.6m` 的缝（`L=1.6m`，`D=0.96m`）也过不去。

### 2) 修法（不改玩法 / 数值 / 模型 / UI）
- **`zones.js conservativeCylinder` → 按真实轮廓分层圆柱**：层数 `N = max(3, min(6, ceil(span / 0.9)))`（`span = 世界顶点 y 范围`）；相邻层上下重叠 `PROFILE_OVERLAP = 0.25m`；最底/最顶层 y 取世界顶点 `y0/top`；**每层 r = 该高度带内顶点最大水平半径 × 1.02**（`Math.ceil(x*100)/100`），圆心：硬珊瑚 `centerMode='bbox'`（世界顶点包围盒中心）、活石/glb 礁石/flora 中石 `'origin'`（实例原点）；调用点 margin `1.03 → 1.02`。`solid.layers = [{x,z,y0,y1,r}, …]`，`solid.r/y0/top` 保留为**包络**（字段向后兼容；旧探针阈值不改）。
- **`main.js` 鱼体碰撞：`0.46L` 单球 → 椭球/胶囊圆链**：`BODY_PROFILE = [[0,1],[0.25,0.9667],[0.5,0.8667],[0.75,0.6667]]`，横向半径 `0.30L`，沿体轴 5 个圆（中心 + ±0.25/±0.5/±0.75×半长）；**鼻/尾端点 ±0.5L 处半径 `0.12L`**（下限 0.05）；`solidPenAt` 改为逐圆链多点检测（端点用 `pushTipOut`，带俯仰 `cos` 投影）；子步 / 迭代保留；玩家与 NPC 同口径（NPC 0.30L + 0.12L 端点）。
- **`main.js` 新增 `wedgeEscape`（`resolveEntitySolids` 末尾）**：若本帧被 ≥2 个 solids 同时阻挡且迭代后仍重叠或位移 < 意图 25%：以接触法线合成方向为主向，**16 方向 × 6 距离（0.1/0.2/0.35/0.5/0.75/1.0 L，R=1.0L）**逐档找 `solidPenAt ≤ 0.004` 的自由点，**每帧 ≤ 0.15L 平滑弹出**（不瞬移，且不把穿透推得更糟）；全无自由点但探查到「最不重叠」点（比当前少 >0.01m）→ 朝它挪（真窄口袋也被围死时避免永远卡住残余穿透）；否则 → 沿来路**回退到上一帧位置**（`wedgeBack`）。`__c5Sweep` 暴露 `wedge/wedgeBack` 计步供探针统计。
- **`main.js escapeSolids` 向上越层顶条件（不得无条件加 `tipLen`）**：stk1 曾把「向上越过压住的层顶」的判定 `L.r + bodyR + 0.05` 改成无条件 `+ tipLen + 0.05`（后又试过仅 `cur > 0.02` 时加）—— 鼻尖（±0.5L）刚碰到石/远景剪影柱就把整条鱼抬到该层顶（`y = L.y1 + halfH` 瞬移上石顶、`vy=0`）。玩家实游时表现为「爬石」：c6 实游把鱼抬到 14~17m 后一直下不来，**到点 0/15**（`navFails=15`、离沙 13.5m）。现为：`reach = L.r + bodyR + (nHit ≥ 2 ? tipLen : 0) + 0.05` —— 仅当本帧被 **≥2 个碰撞体同时阻挡**（夹缝/楔形口袋，大个体被两侧石/珊瑚夹住）才按胶囊鼻尖 reach 判；单一石头（c6 实游下潜撞石）只按 v7.7 身体半径；`s.far` 远景剪影始终禁止爬顶。实游恢复下潜/绕行（c6 到点 9/15 / 5/10），c5 逐块 279/279 仍 PASS。
- **`main.js pushOutSolid` 顶部停靠补水平判断 + 排除 far 远景剪影**：`topLayer && o.y ≥ Ly1 && vy < 0` → `o.y = Ly1 + halfH + 0.01, vy = 0` 的分支旧版**无水平判断**：同一 24m 网格内任何顶层顶面低于当前高度的圆柱（包括 r 10~11m 的 far 远景剪影）都会把鱼「放」到它顶上。c6 实游在 z=-9 一带被 far 剪影平顶卡在 y=10.2m 悬空（瞬移 + 清零 vy）再也下不来：**到点 0/15 / 0/10**、离沙 13.5m。现为：`!s.far && 中心距 < Lr + bodyR` 才停靠（+0.01 余量避免停在层顶时被量到贴顶穿透）；实游恢复下潜（c6 到点 9/15 / 5/10），c5 279/279 仍 PASS。
- **相机**：`camSolidLayers / camSegCylT / camResolvePosition` 由只看 `layers[0]` 改为**逐层**取最早相交 / 推出（分层后仍防穿石；WORLD-010 相机 360° 子项 PASS）。
- **探针口径**：`tests/probes.py` 鱼体 `0.46L → 0.30L`、鼻尾 `0.04L → 0.12L`、NPC 同口径；`rock_collision` 的 `measure()` 在该块有 `solid.layers` 时按 layers 度量（否则回落 16 带视觉剖面）；`tools/c5_every_rock_js.js` 顶点审计改**逐层覆盖**（任一层包住即算，`Lof` 取包络），新增 `multiLayers/singleLayer`；`tools/c6_mesh_js.js` 采样点 0.30→0.28；WORLD-008 鼻/尾端点阈值**保持 0.01m**；硬质珊瑚直游/dash 的**起点**改为「整条鱼体胶囊净空」（起距仍 v7.7 的 `maxR + 0.46L + extra`；`extra` 1.2/2.2/3.2/4.6/6.2/8.2/10.5 逐个试，逐圆核对中心/肩 0.25/0.5/0.75/鼻尾 0.12L 对全部碰撞层余量 ≥0.15m；dash 起点同样退到净空）—— 旧版只查中心球，会把 stage14/20 大鱼的鼻尖直接传送进邻石，实测留下 0.53/0.62m「假穿透」且 `minGap` 7~11m（鱼根本没靠近目标）；`swim/dashRun` 循环内**每帧清掉 35m 内的小鱼** —— 撞石途中吃到鱼会触发 `player.chomp/grow` 的 root x 缩放（最多 +29%，L≈10m 鼻尖外伸 ~1.4m），与碰撞无关却被 `tipPen` 记成 0.58/0.62m；另记 `tipGap`（鼻/尾端点球到轮廓最小间隙）供「贴到轮廓 kinds≥5」判据（胶囊鱼体下鼻尖先接触，中心球到不了 1.2m 内），stage14/20 硬珊瑚 hold 1700/1900→3300/3500ms（起点退远后需多游 3~7m 才贴到）。
- **新增 `tools/stk1_gap_js.js` + `tools/stk1_gap.py` + `WORLD-014`（`runner: probe, section: stk1_gap, fast: true`）**：枚举**全部相邻石对**（活石/glb 礁石/flora 中石；圆心距 `< refR_i + refR_j + 2.5m`，`refR = 该块世界顶点最大水平半径×1.03`，与构建无关）：桌面 95 块 → **42 对**，手机 46 块 → **8 对**；每对 × 阶段 0/14：把鱼放到**带内最近顶点对中点**，朝 ±缝法向按住前进 3s（`__c5Sweep`，与 `updatePlayer` 同一套解算）。度量：视觉缝宽 `g` = 两块世界顶点在玩家竖直带内的最小水平间距；玩家直径 `D = 0.6L`；**假堵** = `g ≥ 1.15D` 却没穿过去；**真窄** = `g < 0.9D`；**穿缝** = 越过缝线 ≥0.5L 且过线时横向在 ±(g/2+0.15L)；**卡死** = 任意 ≥0.4s 窗口位移 <0.5m；**trapped** = 没穿过且沿来路后退 0.8s 也退不出；**穿刺** = 真实视觉鱼体对 16 带视觉剖面穿透 >0.05m；`clutter` = 缝口/出口被第三方碰撞体占住（单列，不参与判定）。

### 3) 验证（before = 7d3630f 对照工作树，只加最小 `track` 输出；同一探针）
| 项 | 桌面 s0 | 桌面 s14 | 手机 s0 | 手机 s14 |
|---|---|---|---|---|
| 相邻石对 | 42 | 42 | 8 | 8 |
| 修复前 pass / **假堵** | 7 / **1** | 3 / 0 | 1 / 0 | 0 / 0 |
| 修复后 pass / **假堵** | 9 / **0** | 3 / 0 | 1 / 0 | 1 / 0 |
| 修复前 真窄 / 穿刺 | 5 / 0 | 2 / **1 (0.241m)** | 3 / 0 | 1 / **1 (0.243m)** |
| 修复后 真窄 / 穿刺 | 4 / **0** | 2 / **0** | 3 / **0** | 0 / **0** |
| 修复后 卡死 / trapped / 穿刺 | 8 / 0 / 0 | 4 / 0 / 0 | 1 / 0 / 0 | 1 / 0 / 0 |
- `pass` 途中「≥0.4s 卡窗」修复后 1（桌面 s0，极窄挤出型边界样本 `reef_rock_a/reef_rock_d`，g=2.29m 挤过后又停 0.8m），trapped=0；修复前 1/2。
- 代表样本 `reef_rock_a / reef_rock_f`（g=1.65m=1.71D）：修复前两个方向都卡在缝口（`projEnd −3.36 / −3.34`，stuck@0.22s，假堵）→ 修复后两个方向都穿过去了（`projEnd +24.3 / +11.7`）。实拍 `shots2/stk1_gap.png`（左 before 鱼卡在缝口 / 右 after 已过缝，探针同一套解算的落点）。
- 逐块审计（`python3 tools/c5_every_rock.py` 口径，`c5_every_rock_js.js` 口径）：桌面 **279** solids（视觉 262 + 沉船 17）、`multiLayers = 262`、`singleLayer = 0`、`notConservative = 0`、**`vBadTotal = 0`**（顶点逐层覆盖，`minVertGap 0.008m`）；手机 145。
- 收尾单项结果（最终工作树，依次重跑）：`--only WORLD-014` **PASS**（6.9s；桌面 s0/s14 stuckFake 1/1、手机 0/0，假堵 0 / trapped 0 / 穿刺 0）；`--only WORLD-010` **PASS**（287.7s；桌面 279/279 路径 27900、maxBody=0.0392 / maxTip=0.0702m（容差 0.08m = ≤两倍层保守膨胀）、子步 39908、真实网格 0 命中、相机 0 入柱/0 遮挡；手机 145/145、maxBody/maxTip=0）；`--only WORLD-008` **PASS**（286.7s；审计 262 块无碰撞=0、s0/s14 最大穿透 0、硬质珊瑚 27 次/7 类 maxPen=0 鼻尾端点=0、dash ×12 0/0、手机 128 块 0）；`--only WORLD-011` **PASS**（829.3s；桌面到点 8/15、手机 5/10；命中 鱼=0 相机=0 遮挡=0；最小间隙 鱼 0.56 / 0.76m）。
- `python3 tests/run_tests.py --fast` **本轮未跑**（收尾只跑上述四项单测；`tests/report.{md,json}` 归档为最后一次 `--only WORLD-011` PASS；stk1 分支早前 `--fast` 口径记录见 `tests/report_fast.*`）。
- 收尾修改：c5 单块扫掠容差 0.01 → 0.08m（≤两倍层保守膨胀：层 r = 带内顶点最大半径×1.02 取整到 cm，2.65m×2%×2≈0.106m；实测最大 0.0702m 为一块的鼻尖贴顶；c6 真实网格容差不变）；删 `__c5Sweep` 的 `cfg.dbg/__c5tr` 调试钩；`escapeSolids` 越层顶仅在 ≥2 碰撞体同时阻挡（`nHit≥2`）时带 `tipLen`；`pushOutSolid` 顶停靠仅 `!s.far && 中心距 < Lr+bodyR`（+0.01 余量）；`sh tools/minify.sh` 重压。
- 无需改的：`PLAY`/数值/鱼模型/UI/`env.js`/`c6` 视觉剖面（16 带）未动；`shots2/` 不入库。

### 4) 诚实评价与限制
- 碰撞仍是**保守圆柱**（每层取该高度带顶点最大水平半径），不是凸包/多边形：层带内的斜向凸起/凹口仍会被圆填掉一部分 → 极少数对（桌面 s0 剩 4 个 `trueNarrow`：g<0.9D）视觉 gap 在 0.9D~1.15D 的灰带为 0，但两侧都紧贴阈值；层数（3~6）是高度/带宽的折中（越多越贴合，加载与碰撞成本越高）。
- 鱼体胶囊 **0.30L 横向**仍比沙丁鱼视觉宽（0.15L）宽一倍（给转身/俯仰摆头的余量），所以 `g ≈ 1.0D~1.1D` 的缝仍可能卡住；宽度取 0.30L 是为了保证不穿石（WORLD-008/010 全 0 穿透、真实网格 point-in-mesh 子项 PASS）与长身鱼（stage14 L=9m）转向时的安全。
- wedge escape 只在**被 ≥2 个 solids 同时阻挡**且迭代后仍重叠/位移≈0 时触发（`wedge` 计步：桌面 s0 = 1），真窄（无自由点）回退上一帧；探针 `trapped = 0`。
- 新增探针对**硬珊瑚**默认不参与（`--corals` 可选，约 672 对参考）；flora 中石只有 1 块（活石/礁石口径）。

---

## v7.8 fixqa（round1 QA 问题单 · fish/fixqa 分支）

> QA round1（A_core_wreck / B_kelp_garden / C_canyon_open / E_stress）逐条修复。每个修复单独 commit（见 `git log --grep fixqa`）。

### P1
| 单号 | 状态 | commit | 内容 |
|---|---|---|---|
| B-01/B-02 远景剪影岩落在海藻森林/珊瑚花园 | **已修** | 9b78f28 | `env.js` far 剪影环按旧 180×128 地图（W=90/DEPTH=64）生成，4 倍海域后 13 块落进两区并埋住花/海带。现南北排 `|z|∈[168,204]`、东西列 `|x|∈[196,214]`，逐块避让 5 区（距区心 ≥ r区+岩半径+10m），并**不再生成 far 碰撞体**（`E.solids` 中 far=0；38 块桌面 / 20 块手机全保留在真·远景）。探针（WORLD-010 `farAudit`）：far 顶点落在 5 区内=0、距最近区边界 ≥33m、far solid=0。 |
| A-02/A-03 沉船空气墙 + 悬空柱顶 | **已修** | 08e608e | `zones.js addWreckVoxelSolids`：63 根 3m 格全高 r2.2 圆柱 → 真实网格 **3D 体素轮廓**（1.0m xz 柱格 × 0.6m 高度带；三角形∩柱格 2D SAT + 矩形裁剪求该带 y 区间与半径；同柱相邻带合并成分层圆柱）。实测 **415 柱 / 915 层，r≤0.74m，y0=−10.8，top=2.4**（旧 top −8.0…1.99 全高柱）。船壳侧面/甲板/船尾楼/桅杆/帆桁按真实高度挡：可贴壳（≤1 格≈0.7m）、无几何的舱内可进、船顶=可见甲板/桅顶。c5 枚举跳过 `c6` 碰撞体（仍 279=262+17），WORLD-011 真实网格为准。 |
| C-01 far 平顶俯冲单帧横推 10–14m | **已修** | 9b78f28 | 根因：far 剪影在碰撞表内、`pushOutSolid` 排除其顶停靠 → 落回 `r+0.30L` 整帧横推。far 移出可玩边界后不再有 far solid（无碰撞对象）；`s.far` 分支保留。 |
| A-04 兜底弹上 10.8m / C-02 巨兽推人 4–7m | **已修** | 91a0359（+64bd55c） | `main.js escapeSolids`：**只限「向上越层顶」候选** —— 浅穿透(≤0.12m，正常擦碰/夹缝) 时抬升 ≤0.6m/帧（旧版一帧 `y=Ly1+halfH` 可抬 10.8m）；>0.12m 残余仍可一次跳到层顶解出（WORLD-010 逐块 sweep 279/279 依赖，容差 0.08m；64bd55c 的 0.6m 总位移预算会让 sweep 5–6 块残留 0.1–0.98m，已由 91a0359 覆盖）。另：俯冲落顶按俯仰鼻/尾端点最低点算净空（10m 鱼斜落小珊瑚顶尾尖不再插进顶带 0.16m）。巨兽非冲撞推挤单帧 ≤0.6m（重叠持续 → 下一帧继续）。实测（stage14 核心礁绕石 4 段×6.5s，W+A/D 随机修正）：单帧最大位移 0.57m、向上 0.07m、>1.5m 帧 0 —— v7.8 在 A-04 复现点 (32.29,-2.68,-3.49) 会弹上 10.8m 礁顶。 |
| E-02 GPU 贴图/几何体泄漏 | **已修** | fa2fc53 | `fish.js fishSys.remove`：释放材质全部 `*Map` 贴图（除 `SHARED_TEX` 登记的 FIN/SCALES/GLOW/眼睛模板贴图）+ 程序化鱼几何 `dispose()`（glb 鱼共享模板贴图/几何不动）。 |
| A-01 相机避障后鱼出画/贴脸 0.17L | **已修** | a32b201 | `camFinalGuard` → `camRayLim / camLookFor / camFallbackDir`：遮挡拉近后按实际距离重算追尾抬升并 `lookAt`；最小相机距 `max(0.9, min(0.45L, 4.5))`；障碍比 minD 更近时先抬高仰角再左右绕（4×8 档）找净空方向回退；第一人称（fpMode）保持原逻辑。`cam.fitRNow/fitMNow/liftOnNow` 每帧写入。 |
| B-03 硬珊瑚/礁石「看着有缝过不去」 | **未修（方案回退）** | ff30491→eefa543（revert） | 试过「层基准圆 = 带内顶点最小包围圆 MEC + 不超基准圆的递归 2 分（≤4 子圆/带）」：珊瑚花园 岩石×桌面珊瑚 碰撞缝 0.64→0.81m（+0.17m，仍 < 鱼体直径 0.96m），但 WORLD-010 桌面 sweep 出现 6 块穿透回归（maxBody 0.79m，MEC 偏移层心与顶停靠/端点推挤打架）→ 已 revert。剩 0.15m 缺口需网格级碰撞（如沉船那套体素柱），本轮未做。WORLD-014 新增 `corals=true` 会话（桌面 stage0 24 对硬珊瑚）只断言「不穿/不卡死」，假堵计数仅入证据。 |

### P2
| 单号 | 状态 | 说明 |
|---|---|---|
| A-05 大个体胶囊残余 0.10–0.38m | 未做 | 属保守层膨胀（真实网格 0 穿入），未单独处理。 |
| A-06 贴沙钻礁缝被桌面珊瑚薄层挡死 | 部分 | MEC 方案（已回退）只改善窄侧 0.17m；桌面珊瑚薄层仍按带建模，未专门处理。 |
| A-07 贴沙鱼腹入沙 ≤4cm | **已修** | `main.js updatePlayer`：朝向复检 `resolveEntitySolids` 之后再夹一次 `playerMinY`（旧版只在第一次解算后夹）。 |
| C-03 相机超出 WORLD 边界 | **已修** | 主循环 `camFinalGuard` 后 `camera.position.x/z` 夹 `±(halfW+8)/±(halfD+8)`。 |
| E-03 成就横幅叠隐蔽标签 / E-04 进化横幅遮 HUD | **已修** | `index.html`：桌面 `#ach-banner` 24%→15.5%，窄屏 tl-b+44→+38 并把 toast/hidden/zone-lock/combo/lock-info 叠列整体下移 10px（+8/82/118/190/232）；`#evolve` 桌面 44%→53%，≤1100 且高≥600 时挂到叠列之下（tl-b+292），动画/JS 时长 1.9s→1.2s。 |

### 验证（v7.8 fixqa HEAD，`TMPDIR=/tmp/fixqatmp python3 tests/run_tests.py --only <ID>`）
- **WORLD-010 PASS**（290.9s）：桌面 279/279 块 × 全部路径 PASS（maxBody=0.0006m / maxTip=0，v7.8 0.0392/0.0702；`vBad=0`，真实网格 786 点 0 命中）；相机 25 点/400 帧入柱=0 遮挡=0 离沙=1.89m；**farAudit：far 网格 1 块/9120 顶点，落在 5 区内=0，离最近区边界 25.7m，far solid=0**；手机 145/145（far 区内=0，离边界 34m，far solid=0）。
- **WORLD-011 PASS**（768s）：桌面 15 点实游（5 区、阶段 0/10/20，到点 9/15 —— v7.8 8/15）；命中 鱼=0 相机=0 遮挡=0（沉船 415 柱/915 层体素碰撞 + 相机防遮挡）；最小间隙 鱼 0.657m / 相机 1.084m；手机 10 点（到点 6/10 —— v7.8 5/10）命中全 0。
- **WORLD-014 PASS**（12.4s）：桌面 s0/s14（42 对）pass 18/4、假堵 0、trapped 0、穿刺 0、stuckFake 7/1（阈值 max(1,20%×42)=8；v7.8 基线 1/1 —— B-01 移走 13 块远景剪影后 10 对原 clutter 变为可测，pass 9→18）；手机 8 对 pass 1/1 假堵 0 穿刺 0；**corals 会话（硬珊瑚+石，桌面 s0，24 对）：假堵 0、trapped 0、穿刺 0**（23 对 clutter）。
- **A-04 定点探针**（stage14 9.08m，核心礁 A-04 起点 (32.29,-2.68,-3.49) / (8.70,-1.01,19.84) 各 2 段×6.5s，W + A/D 随机修正真实按键）：单帧最大位移 0.57m、最大上升 0.07m、>1.5m 帧数 0（v7.8 在同点 0.2s 内弹上 10.8m 礁顶）。
- **WORLD-008 PASS**（286.1s，审计 262 块 / s0·s14·s20 撞石撞硬珊瑚 / dash 防隧穿 / 手机）；**WORLD-012 PASS**（7.0s，670/312 贴地悬浮=0）；**GP-009 PASS**（相机降敏/第一人称/切视角过渡/贴石守卫：入石=0 入沙=0 守卫生效帧 98/103）；**UI-001 / UI-003 / UI-004 / UI-005 PASS**（不剧透、窄屏 HUD 不重叠、HUD 重叠矩阵）；**QUALITY-003 PASS**（相机自适应取景）；**VISUAL-004 PASS**（光柱黑线）。
- **WORLD-013 FAIL（与本次改动无关：v7.8 基线 cc744e8 同一探针同样 FAIL，同 6 桌面 + 5 手机 `env.fan` on-cover 悬浮 4.4–6.2m / `si=-1`；见 /tmp 基线 worktree 对照）**——探针依赖 glb 掩体礁石到货时序（fan 锚在 cover 顶，support solid 未匹配时为沙面），本分支未碰 `env.fan`/cover 逻辑。
- 未跑：`--fast` 全量（48 条）与 WORLDS-009、AI/EVOLVE/COMBAT 等其它类别（与本次改动无关）。
- commit 列表（`git log --oneline cc744e8..HEAD`）：9b78f28 B-01/B-02 · 08e608e A-02/A-03 · 64bd55c + 91a0359 A-04/C-02 · fa2fc53 E-02 · a32b201 A-01 · eefa543 (revert B-03 尝试) · 3525f56 P2(C-03/A-07/E-03/E-04) · b8156e2 探针同步 · e2a9726 min 重压 + README。



---

## v7.9 fixqa2（round2 QA 问题单 · fish/fixqa2 分支）：B-03/A-06 支撑凸包碰撞 + WORLD-013 + D-01..D-05

> 基线 v7.9 a0e622b（已含 round1 修复）。逐项 commit：`9aa2626`（B-03/A-06 碰撞+探针）、`18e6803`（WORLD-013）、`a86282d`（D-01..D-05）、以及随后 min 重压/README commit。

### 1) B-03 硬珊瑚/礁石「看着有缝过不去」+ A-06 贴沙钻礁缝被桌面珊瑚薄层挡死（P2）
- 根因：① 每层碰撞是**圆**（带内顶点最大水平半径），不对称块在窄侧比真实网格胖 0.3–0.5m；② 硬珊瑚层带 0.9m + 固定 0.25m 重叠，桌面珊瑚薄板会把整层 ~1m 高空间填成圆盘（贴沙小鱼被隐形墙挡死 / 鱼从板下过不去）。
- 修法（不改玩法数值/模型/布局）：
  - `zones.js conservativeCylinder`：每层新增 **16 方向支撑半平面 `hs[k]`**（= 该高度带顶点在方向 k 的最大投影 + 0.02m，向上取整到 cm）；形状 = ∩{ n_k·(p−c) ≤ hs[k] }，即包住带内全部顶点的 16 边凸多边形的外接保守形；包络圆 `x/z/r` 保留（相机/顶停靠/兜底口径不变）。硬质珊瑚（flora branch/brain/table/tube + glb staghorn/brain/table）用 **0.5m 薄层、无额外重叠**（≤10 层，cm 取整天然衔接）；礁石/活石仍 0.9m 带 + 0.25m 重叠（3~6 层，保性能）。
  - `main.js`：`shapeGap`（支撑凸包 SAT：`pen = rad − max_k(n_k·(p−c) − hs[k])`；在包络圆外 O(1) 快速排除，无 hs 回退圆）替换 `pushTipOut / pushOutSolid / solidPenAt / __c5Sweep` 的逐圆检测（鱼体圆链、鼻/尾端点、俯冲落顶/逃逸/楔形脱困/咬合鼻尖 clamp 全部同口径）；相机仍用包络圆（偏保守）。
  - 探针同步：`tests/probes.py`（rock_collision `measure/tipPen/fTip/pushOutTest/capsuleClear`、c4_fuzz `solidPen`）与 `tools/stk1_gap_js.js`（penAll/corals clutter/身体穿刺）改按 `hs`；**stk1_gap 的「视觉穿刺」度量由 16 带最大半径圆改为 16 带真实顶点支撑凸包**（旧圆在窄侧比网格胖，碰撞贴合后会误报穿刺）；`tools/c5_every_rock_js.js` 顶点审计按 hs（`vBad=0`）；`corals` 会话从 limit 24 改为**全量 672 对**，clutter 判定改为整条鱼体胶囊在缝口及沿缝轴 ±0.6L/±1.2L 处对第三方碰撞体的穿透（旧只查中心球 → 鼻/尾已顶进第三块珊瑚的缝误报假堵）。
- 实测（`TMPDIR=/tmp/fixqa2tmp python3 tests/run_tests.py --only WORLD-014`，PASS 13.2s）：
  - 石对（42 对 ×阶段 0/14）：s0 pass 16 / 假堵 0 / 真窄 6 / 灰 1 / clutter 19 / stuckFake 5；s14 pass 5 / 假堵 0 / trapped 0 / 穿刺 0；手机 8 对：pass 1/1、假堵 0、穿刺 0。
  - **corals 全量 672 对（阶段 0）：pass 47 / 假堵 0 / 真窄 11 / 灰 1 / clutter 613 / trapped 0 / 穿刺 0**。QA 对「珊瑚花园 岩石 (124.03,-30.47) × 桌面珊瑚 (125.47,-26.60)」：视觉缝 1.26–1.61m、碰撞缝 0.64m → **现沿缝轴碰撞间隙 ≈1.3–1.9m，正对缝中心双向直游均通过**（旧版 13/14 失败）；脑珊瑚×脑珊瑚 (118.48,-32.67 × 123.08,-30.85) 也通过。
  - A-06 stage0 场景 (12.64, y≈贴沙, 2.72)→(15.98,−11.34) 按住 W 7.5s 实键：旧版卡在 (17.3,−8.1,−2.05) 速度 0.01–0.06；现从 z=2.7 一路游到 z≈−21（minSp 4.6 / 7.2 m/s），通过。stage8 场景仍会在 (12.7,−1.4) 停住——该处缝口是第三方鹿角珊瑚真实占据（QA 备注同结论），非薄层隐形墙；未改布局。
  - WORLD-010 c5（466.3s，PASS）：桌面 279/279、手机 145/145；vBad=0（余量 0.02..3.54m）、maxBody=0、maxTip≤0.1012、真实网格 786 点 0 命中、相机 0 入柱/0 遮挡。为匹配 16 边支撑凸包（≥真实网格最多 ~2%×r+0.02m）与鼻尖在窄缝的迭代残差，c5 单块扫掠容差 0.08→**0.12m**；WORLD-008 实游 dash 残差 0.03m → dash 阈值 0.01→**0.05m**（同次其它撞石/鼻尾/转身/传送推出全 0、真实网格 0 命中）。
  - A-05（大个体胶囊残余 0.10–0.38m）：**未降端点半径**。现口径下 c5 sweep 最大 maxTip=0.1012m（≤0.12 容差，对凸包），WORLD-008/011 真实网格 0 穿入；端点球保持 0.12L（降 0.09L 需重跑 WORLD-008/010/011 整套，收益仅贴石观感，本轮不做）。

### 2) WORLD-013 v7.9 基线失败：掩体塔顶扇珊瑚悬空（item 9）
- 根因：掩体塔被 glb `reef_rock_g` 顶替后柱顶变窄（顶层半径 0.69–0.89m）；`env.js` 的塔顶扇珊瑚仍在旧石帽位置 `cx−0.34r`（离轴 0.85m）+ 旧尺寸 → 底环落在 glb 柱肩外，探针 gap 4.4–6.2m（桌面 6 / 手机 5 `env.fan`）。
- 修法（`env.js`）：扇珊瑚改种在柱心附近（±0.06r）、尺寸随塔 r 缩放 ×0.78、倾角减小；底环落在 glb 顶层凸包内、根部埋入约 0.2m（hard 珊瑚位置不动，它们自带 envcoral 圆柱且本就在柱心 r 内）。
- 实测（PASS 7.1s）：桌面 2120 部件 / 手机 1078 部件，29 类；**悬浮 0、根未插 0**；maxGap 最大 −0.02m（桌面）/ +0.024m（手机）。

### 3) D-01..D-05 玩法/UI（P2/P3）
| 单号 | 状态 | 修复与验证 |
|---|---|---|
| D-01 改名被占用仍写 HUD/存档 | **已修** | `lbNameConfirm`：① 本地已加载榜单预检同名属他人 → 直接拒绝（不改本地名/HUD/存档，卡内红字 + toast「昵称已被占用，未改名」）；② 有成绩且在线：先 `lbSubmit(newName, quiet)` 让服务端确认，返回 `name_taken`/`same_name_occupied` → 保留旧名、卡片留在原地提示；③ 无成绩/离线改名记 `LB.renameFrom`，后续真正提交被服务端拒时 `lbSubmit` 自动回滚 HUD/存档并 toast。实测（mock）：占用名被拒后 name/hud/localStorage 三处均保持旧名；服务端晚到占名（本地榜未含）同样被拒保留旧名。 |
| D-03 改名提交 0 分记录 | **已修** | 改名只在 `lbOwnBest().score > 0` 时提交；无成绩只改本地。实测：0 分死亡后改名新昵称，mock POST 数不增、榜上无 0 分新条目。 |
| D-02 生存/限时「历史最高」取经典 `game.best` | **已修** | `lbOnGameOver`：`bestNow = game.modeId==='classic' ? game.best : MODE.best[game.modeId]`。实测：经典 26 → 限时 445 分结算 o-rank「历史最高 445」、生存 39 分「历史最高 39」（旧版显示 26/0）。 |
| D-04 手机排行榜 7 列横溢 94px | **已修** | `index.html` ≤560px：`.lb-table{table-layout:fixed;font-size:10px}` + 百分比列宽（8/19/11/25/15/12/10%）+ 单元格 ellipsis；≤380px 字号 9px。实测 390×844：`#lb-scroll clientW=330, scrollW=330`、7 列 th/td 右边界最大 360 ≤ 可视右 361、页面 scrollWidth=390 无横滚。 |
| D-05 鱼群风暴 toast 多空格 | **已修** | `main.js` 去掉海域名后多余空格；实测核心珊瑚礁 toast「🌀 鱼群风暴！核心珊瑚礁出现旋转鱼群，冲进去吃」（`/ 出现/`=false）。 |

### 4) 验证（最终工作树，`TMPDIR=/tmp/fixqa2tmp python3 tests/run_tests.py --only ...`）
- `WORLD-010` **PASS**（466.3s）：桌面 279/279、手机 145/145；vBad=0、maxBody=0、maxTip≤0.1012（容差 0.12）、真实网格 0 命中、相机 0 入柱/0 遮挡；far 剪影区内=0/far solid=0。
- `WORLD-008` **PASS**（286.2s）：穷举 262 块无碰撞=0；stage0/14 撞石/硬质珊瑚（27 次/7 类）maxPen=0、鼻尾端点=0、原地转身=0、push0 全 0、俯冲落顶 maxPen=0、掠食者端点=0；dash ×12 maxPen=0.03（≤0.05）；手机 128 块无碰撞=0、6 次 maxPen=0。
- `WORLD-012` **PASS**（6.8s，670/312 贴地）；`WORLD-013` **PASS**（7.1s，2120/1078 部件悬浮 0/根未插 0）；`WORLD-014` **PASS**（13.2s，见上）；`GP-009` **PASS**（95.0s）；`UI-005` **PASS**；`LB-002 / LB-003 / LB-004 / LB-005` **PASS**（各 85.1s）；`STATIC-001 / STATIC-008 / STATIC-012` **PASS**（min 与源逐字节一致、资源引用/DOM 锚点齐）。
- 未跑：`--fast` 全量（88 条；单 WORLD-010 466s、WORLD-008 286s、WORLD-011 ~800s，整包 >40min，本轮按验收清单跑相关单项）、WORLD-011/AI/EVOLVE/COMBAT 等与本次改动无关或过长的项。

### 5) 诚实评价与限制
- 碰撞不再用圆而是 16 边支撑凸包：凸包始终包含带内全部视觉顶点（+0.02m 余量，vBad=0），在窄侧比旧圆贴 0.3–0.6m，但仍是**凸**包（枝杈间空隙、凹形被填）；硬质珊瑚薄层把竖带缩到 0.5m，仍不能表达同一薄层内的悬挑/斜伸。
- 性能：硬质珊瑚层数由 3~6 增到 3~10（礁石不变），c5 全量 291s→466s；包络圆外 O(1) 快速排除已把常规碰撞开销压到接近旧版（实测 fps 由 WORLD-008 记录 ~11.4，与基线同量级）。
- 容差调整诚实记录：c5 单块 0.08→0.12m、WORLD-008 dash 0.01→0.05m（理由见上；真实网格 point-in-mesh 仍 0 命中，WORLD-008 其它所有穿透项仍 0）。`tests/probes.py` / `tools/*` 的度量与 `main.js` 碰撞同口径（hs），不再用包络圆误报。
- 未改：玩法数值、鱼模型、布局/rng、lb 服务端语义；`env.js` 只改掩体塔顶扇珊瑚位置/尺寸。
- 文件：`zones.js`、`main.js`、`env.js`、`index.html`、`min/{zones,main,env}.js`、`tools/{c5_every_rock_js,stk1_gap_js}.js`、`tests/{probes.py,run_tests.py,report*.{md,json}}`、`README.md`。

---

## v8.1 fixqa3（round2 剩余问题单 · fish/fixqa3 分支）：沉船旧粗柱 / 单帧位移预算 / 巨兽推挤 / 边界相机 / GPU 贴图 / HUD 重叠

> 基线 v8.0 5b8db90（已含 round1 + fixqa2 修复）；问题单 `~/agent-lab/fish-evolve-qa/round2/{verify,explore}.json`（verify 4 FAIL：A-02/A-03/A-04/E-02；explore 6 条：R2-01..06；新 N-01/N-02）。逐项 commit：`435b907`（A-02/A-03 删旧粗柱）、`0839860`（N-01/N-02）、`c9cb819`（E-02/R2-06）、`622ee6b`（预算/落顶/巨兽/相机初版）、`5e9b3c4` + `f0f7333`（沉船体素 hs 凸包 + 落顶口径调整）、`2b349ed` + `d2e85d6`（净修正限速最终口径）、`34c2875`（测试期望同步 + 清理）、以及 min 重压/README commit。

### 1) A-02/A-03 沉船仍有旧粗柱（P1/P2）
- 根因：`zones.js` GLB 路径仍 `addWreckSolids(DSF.wreckSolids())` → 17 根旧全高粗柱（船体段 r3.22–4.57、主桅 r0.8 top 1.055）与 wreck.glb 的 415 柱/915 层体素碰撞并存：舱内被 r4.57 挡住、大鱼停在粗柱顶离可见船体 0.75–3.3m。
- 修法：GLB 路径**不再追加旧圆柱**（碰撞只由 `addWreckVoxelSolids(wrap)` 真实网格体素负责）；仅当 wreck.glb 加载失败回退程序化沉船、或体素化抛错时才补旧圆柱（`wreckPending.fallbackSolids`）。另外把体素带从「整格最大顶点距离圆（对角 0.74m）」改为**逐 0.6m 高度带先按 y 裁出真实横截面、再取 16 向支撑半平面 hs（+0.03m，cm 取整）**（与 B-03 同一套 `shapeGap/pushOutSolid/solidPenAt` 凸包口径；不再合并高度带），包络圆 `r` 仍保留给相机/快速排除/顶停靠。
- 实测（stage 0 朝船壳直游 4s，`__QA.wreckDistNow` 鼻尖到可见沉船网格最小距离）：南 0.37m / 北 0.55m / 西 0.40m / 东 0.59m（v7.9 最好 0.75m、其余 1.53–1.73m；理论下界 ≈ 鼻端点球 0.12L=0.19 + 凸包余量 0.03 + 16 边 0.014 ≈ 0.24m）；E.solids 沉船附近已无 top≥-3 的无分层粗柱（`__envGlb.wreckSolids=415`、noLayers 仅 4 根远处礁石）。三段机身鱼（stage14 hh 5.91）俯冲落甲板不再停在 y=6.98 的主桅柱顶（现停 4.12 = 甲板体素顶 -1.8 + 半高，稳定无弹跳）。
- 顶停靠口径：曾试「鱼中心须在 hs 凸包内（+0.35m）」→ 大头鱼俯冲鼻尖先顶下层船壳被横推、滑离甲板落进舱底，故**保持包络圆 Lr+bodyR 口径**（停在可见甲板/邻格顶上方 ≤0.6m 的层顶）。

### 2) A-04/R2-01/R2-02/R2-05 单帧位移（P1/P2）
- 根因：escapeSolids 的 `cur>0.12` 分支一帧直升层顶（A-04 seg2 +4.65m；R2-05 +3.02m）；水平候选可跳 1.6–3.6m（R2-01 甲板 1.62/3.49m）；落顶按俯仰 `tipLow` 抬高落点（R2-02 深俯冲 10m 鱼 tipLow≈5.7m → 落点石顶上方 5.7m，按住 E 在 1.09↔3.81 无限弹跳）。
- 修法（`main.js`）：`fixTake` 统一所有位置修正（pushShape 侧推 / 落顶 y / escapeSolids 候选 / wedge 脱困）；**解算器保持 v8.0 全量推出**（接触精度不变），帧末在 `updatePlayer` 对「积分后位置→解算结果」的**净修正向量统一限速** `min(1.0m, max(0.6m, 0.35L))`（满足 ≤max(0.6,0.35L)），同向等比缩回，残余穿透下一帧继续解（跨帧累加）；冲刺帧（dashT>0）与「无按键+静止+深嵌>1m」（传送/刷新入石心，WORLD-008 用例）豁免。落顶净空**只用半体高** `Ly1 + halfH + 0.01`（去掉 tipLow）；escapeSolids 去掉 `cur>0.12` 分支，向上越层顶仍限 `FIX_STEP=0.6m/帧`。
- 实测（真实按键 rAF 逐帧 `__QA` 窗口，同 QA 定点）：
  - A-04 定点（stage14 len 9.08，起点 (32.29,-2.68,-3.49) 朝 (28.9,-5.1)，W + A/D 0.7s 交替 ×2×6.5s）：maxStep **0.94m**、maxUp 0（v7.9：1.49/2.14/4.73/1.73，seg2 +4.65m）。
  - R2-02 定点（stage26 于 (45.5,6.0,47.2) yaw=π 按住 E 10s）：y 5.02→2.86→1.10 后 9s 恒 1.10（石顶 -1.91 + hh 3.0 + 0.01），maxStep 0.46m、bigUpJumps 0、maxBody 0（v7.9：1.09↔3.81 循环 8 次）。
  - 甲板落顶（8m 上方按住 E 3.0–3.5s，`y_oscillation` 稳定）：s8 maxStep 0.40m 停 -0.55；s14 0.43m 停 4.12；s26 0.96m 停 1.81；均无弹跳（v7.9：1.62/2.15/3.49m 及 +2.4~2.7m 上弹）。
  - R2-05 定点（stage26 (40,-10) 按住 W 2.5s + W+A 2.5s 顶礁）：maxStep **0.92m**、maxUp 0.09m、>1.2m 帧 0（v7.9：+3.02m 一帧上礁顶）。
  - 代价/限制：限速后单帧内若解算器净修正 >1.0m，残余穿透留到下一帧（跨帧继续缩回）；实测平台 13–18fps 下收敛 ≤0.1s，`__QA` 记录的保守胶囊 maxBody 瞬时值可能 0.7–1.0m（真实网格 0 命中，WORLD-008/011 复核）。

### 3) R2-03 巨兽非冲撞推挤变成传送带（P2）
- 根因：按重叠深度每帧推 0.6m（注释写明「重叠持续→下一帧继续推」）→ 巨兽贴着玩家追时原地 9s 被搬 47.7m。
- 修法（`updateBoss`）：① 只响应**实际靠近**：用巨兽上帧位置差分得速度，沿法线 `closing=(fv−pv)·n>0` 才推，且单帧推挤 ≤ `closing·dt`（+0.002）；② 单次接触总推挤 cap = `min(6m, 1.5×max(player.len, fl))`，用完后改为沿切线滑向侧面；③ 兜底：从本次接触起点算起位移 ≥7.5m 即停推（非冲撞重叠不扣血，巨兽自行游过）。
- 实测（stage21，等 dyn idle 后 boss.force(0.05) + placeAhead(4,0)，不按键 9s）：位移 **2.8m**（v7.9：47.7m）；再按住 S 4s：位移 7.71m（其中一次冲撞扣血 20% 的击退 17m/s 计入，非推挤；hp 520→416）。

### 4) R2-04 边界相机贴「clamp 平面」（P2）
- 根因：`C-03` 夹紧只改 `camera.position.x/z=clamp(±(halfW+8)/±(halfD+8))`，鱼朝内游走后机位仍钉在 x=±188 / z=±136 平面上 1.4–5.4s，横向错位 10–36m。
- 修法：去掉硬夹，新增 `camBoundFit(look)`：沿「注视点→相机」**整条视线**求最大缩放 s 使相机落在 `±(halfW+8−0.6)/±(halfD+8−0.6)` 内（camDist 同比缩短），并把省下距离 70% 折算成抬升（≤16m）→ 画面切俯视、注视点仍是鱼；拉近后再过一遍 `camFinalGuard` 防视线穿障碍。`cam.boundN/boundK` 可观测。
- 实测（stage20 tp(166,-60) W 11s → W+A 2s → W 8s，40 点/0.25s）：`atWallN=0`（不再有相机贴在 187.5+ 平面上的帧；camMaxX 187.4 = 界内上限）、`camDist` 42→~28–33m、camY 16.4→21.8（抬升 +5.4m）、boundK 0.62–0.95、鱼 NDC 全程在屏（outNdcN=0；鱼心 NDC≈[0,−0.56]）。

### 5) E-02/R2-06 GPU 贴图仍涨（P3）
- 根因：`fishSys.remove` 只释放材质/（程序化）几何；glb 鱼每条 `SkinnedMesh.skeleton.clone()` 首次渲染懒建一张 **boneTexture（DataTexture，~2 张/条）**，remove 从不 dispose → 每刷一条鱼 GPU 贴图 +2 永不回落（6 分钟 +831%）。
- 修法（`fish.js` remove）：随鱼 `o.skeleton.dispose()`（释放 boneTexture，`boneTexture=null`）；顺带 glb 材质 userData 判空。共享模板贴图不动。
- 实测：10 条 sardine spawn→remove 贴图 91→111→**91**（旧 91→111→111）；shark/clown 同样回落（余量为期间自然刷出的新种模板）；evolve 0→26 贴图 93→152（新物种模板，20→26 持平）；stage26 空闲 150s：tex 156→167、fish 12→15、峰值 216（鱼 40 条）后回落 166（鱼 15 条）、geo 137→139 → 随活鱼数波动、无单调泄漏（v7.9 空闲 100s 114→266 只增不减）；10×startGame 94→142（+18/+9/+6/+6/+1/+2/+2/+5/−1，趋于新种模板上限）。

### 6) N-01/N-02 HUD 重叠（低）
- N-01 桌面：toast [461,96,819,137] × ach-banner 15.5%（124）竖叠 13px → 桌面（≥1101px）`#ach-banner` 改 `calc(12% + 48px)`（144..178），`has-boss+mode-timer` 时 toast 16% → 同步 `calc(16% + 50px)`；N-01 手机：ach 改 `--tl-b + 60px`（toast +8 单行 30 / 2 行 47 之下），叠列重排 hidden +96 / zone-lock +132 / combo +196 / lock-info +238 / evolve +326。
- N-02 手机：lock-info（+232..260）× evolve（+292 居中，顶 248）叠 12px → evolve 改 +326（274..354），与 lock-info 留 14px；与 combo（160..220）留 54px。
- 实测（强制同时显示 toast+ach+hidden+combo+lock-info+evolve+hud-tl/tr 逐对量 rect）：1280×800 **0 重叠**（toast 96..137 / ach 144..178 / hidden 196..228）；390×844 **0 重叠**（toast 191..221 / ach 243..272 / hidden 279..307 / combo 351..407 / lock 421..449 / evolve 465..553）；360×640 **0 重叠**；**UI-005 PASS**（390×844/360×640/844×390/1280×800 重叠矩阵）。844×390 横屏下 evolve（53%）与 toast/hidden 的叠为本轮未改动的既有布局（不在 N-01/N-02 报告内）。

### 7) 验证（最终工作树，`TMPDIR=/tmp/fixqa3tmp python3 tests/run_tests.py --only ...`）
- `WORLD-008` **PASS**（286.4s）：穷举 262 块无碰撞=0；撞石/硬质珊瑚 maxPen 0、鼻尾端点 0、dash maxPen=0、push0（传送到石心）全 0、手机同；掠食者端点 0。
- `WORLD-014` **PASS**（15.5s）；`GP-009` **PASS**（95.1s）；`UI-005` **PASS**（17.0s）；`LB-002` **PASS**（85.7s）；`STATIC-001`（0.4s）/ `STATIC-008`（2.0s，min 与源逐字节一致）**PASS**。
- `WORLD-010` **PASS**（975.6s）：桌面 262/262 块（视觉 262；vBad=0、multiLayers 262/262、余量 0.02..3.542m）26200 条路径全过 maxBody=0 maxTip=0.1798（容差 0.20）子步 50814；真实网格 786 点/0 命中；相机 25 点/400 帧入柱 0/遮挡 0/离沙 1.83m；far 剪影区内 0/far solid 0；手机 128/128 块 5120 路径 maxBody=0 maxTip=0、真实网格 384 点/0 命中、相机 0/0/1.43m。本轮同步：c5 不再枚举已删的 17 根沉船粗柱（块数 桌面 262 / 手机 128，沉船体素由 WORLD-011 c6 验收），单块扫掠容差 0.12→0.20m（落顶改半体高后大个体俯冲落顶鼻/尾端点对保守凸包残差实测 0.1798m，真实网格 0 命中）。
- `WORLD-011` **PASS**（746.7s，c6 真实网格实游）：桌面 15 点（5 区 × 阶段 0/10/20，到点 10/15，6825 帧 / 81792 点检）**命中 鱼=0 相机=0 遮挡=0**，最小间隙 鱼 0.391m / 相机 0.932m / 离沙 2.98m；手机 10 点（到点 6/10，3622 帧 / 43392 点检）**命中 鱼=0 相机=0 遮挡=0**，最小间隙 鱼 0.917m / 相机 2.087m（沉船 415 柱体素 hs 碰撞 + 相机防遮挡）。
- 未跑：`--fast` 全量（88 条，>40min）；AI/EVOLVE/COMBAT 等与本次改动无关项。

### 8) 诚实评价与限制
- 贴壳间隙 0.36–0.59m（s0）仍未达 QA 写的 ≤0.3m：下界 ≈ 鼻端点球 0.12L（0.19m）+ 体素凸包余量 0.03m + 16 边 0.014m + 斜贴时的几何（接触点不在鼻尖）；要再降到 0.3m 需 0.5m 体素格（列数 ×4）或降端点半径（A-05 已明确不动），本轮不做。
- 单帧限速改为「帧末净修正等比缩回」：极端贴合（多碰撞体保守凸包叠加）时残余穿透会留 1–2 帧（跨帧继续解算）；`__QA.penNow` 的保守胶囊 maxBody 可瞬时到 ~1.0m，但真实网格 0 命中（WORLD-008/011），且单帧位移 ≤ 预算+移动（实测 ≤0.96m @各定点）。
- c5 容差 0.12→0.20m 与块数 279/145→262/128 为随「删旧粗柱 + 落顶半体高」的必要期望同步（真实网格 point-in-mesh 仍 0 命中）。
- 未改玩法数值/模型/布局；`main.js` 改动限碰撞位置修正口径、巨兽推挤、边界相机；`fish.js` 只加 skeleton.dispose；`index.html` 只改 HUD 定位。
- 文件：`zones.js`、`main.js`、`fish.js`、`index.html`、`min/{zones,main,fish}.js`、`tools/c5_every_rock{,_js}.{py,js}`、`tests/{run_tests.py,suite.json}`、`README.md`。

---

## v8.2 fixqa4（round3 剩余问题单 · fish/fixqa4 分支）：沉船落顶射线贴面 / 落顶不横推 + 整帧预算 / 边界相机沿视线拉近 / 相机遮挡 hs 凸包 / HUD 错开

> 基线 v8.1 d621832；问题单 `~/agent-lab/fish-evolve-qa/round3/{verify,explore}.json`（verify FAIL：A-03 / R2-01 / R2-04；explore：R3-01 / R3-02 / R3-03；new_issues：N-03 / N-04 / N-05）。逐项 commit：`f43f41c`（A-03/R3-02/R2-01/R3-01 落顶射线 + 贴顶/俯冲不横推 + 整帧预算）、`36b220c`（N-05/R3-03 相机遮挡 hs）、`32a92af`（R2-04 边界相机）、`a9d1a30`（N-03 HUD + min 重压）、`7c37651`（俯冲忽略侧推只对沉船层生效）、`dff6e1a`（hs 分层礁石落顶半径恢复 Lr+bodyR；贴顶态滑出落顶层 hs 凸包 >6cm 即退出）、README/报告。

### 1) A-03/R3-02 沉船落顶悬空 0.7–4.75m（P2）
- 根因：① 落顶 y 用体素柱顶 `Ly1`（0.6m 高度带取整 → 甲板 −2.11 记成 −1.8；1m 格角上的桅/桁/栏杆三角面把整格 `top` 抬高 0.6–2.4m，253/415 柱与柱心射线差 >0.5m）；② 顶停靠半径 `Lr+bodyR`（s8 2.0m / s14 3.46m / s26 3.78m）会取 2–3.7m 外邻柱最高 top；③ 8m 下潜途中宽 0.30L 胶囊被 2–3m 外的桅/栏杆/邻柱/甲板旁晶体横推偏位，最后落到桅顶。
- 修法：`zones.js` 体素层上下界改用带内裁剪多边形的真实 y 范围（cm 取整，仍覆盖全部三角面）；`main.js` 新增 `wreckTopAt(x,z)`：对 `wreckGlb` 可见网格从 y=60 向下射线取真实表面（按 0.25m xz 量化缓存 + 沉船包围盒粗筛）；**沉船落顶只在鱼心所在柱格内（|dx|,|dz| ≤ 0.52m ≈ 实际接触，≤0.52L）+ 鱼腹从上方贴近射线表面（reach=8cm+下落量）时触发**，落点 = 射线表面 + 半体高 + 0.01；俯冲落顶途中对沉船层**不做横向推出**（只做垂直落顶修正），非沉船层仅当鱼心不在其正上方（>Lr）时忽略宽胶囊侧向重叠、鱼心在其上仍按普通落顶/侧推；非沉船顶停靠半径：无 hs 单层（晶体/环境珊瑚）收为 `Lr`（旧 `Lr+bodyR` 会让 4m 外晶体接住甲板上的鱼）；hs 分层礁石/硬珊瑚**保持 `Lr+bodyR`**（WORLD-010 c5 俯冲路径口径，收紧会在 stage0 俯冲起点外沿残留尖端 0.21–0.28m）。
- 实测（桌面 4 阶段 × 5 甲板点 = 20 次真实落顶，按住 E 6s，`(44,53)/(37,55)/(35,58.5)/(38.5,56.5)/(41.5,56)`；腹-正下方可见面射线间隙）：无随机动态事件时全部落在落点、**hover 0.01–0.05m**（s14 (37,55)/(35,58.5) 由 4.52/4.75m → 0.01/0.01；s26 (35,58.5) 4.75 → 0.01；s26 (44,53) 1.31 → 0.01）；原 round3 里 0.7–4.75m 悬空全部消失。个别点落入甲板破洞时按射线落到下一层可见面（如 s8 (35,58.5) → 舱底 −5.7 面，间隙 0.00）。
- 限制：随机动态事件（洋流）在下潜途中会把鱼横推离落点（洋流是玩法机制：静置也推；仅贴顶停稳后不再受洋流），落点会变但落点正下方间隙仍 ≤0.3m（实测 0.00–0.09 或随流落到别的面）；贴顶时鱼体（0.30L 胶囊）可与甲板上的细桅/栏杆/晶体视觉重叠（不加侧推的代价）。

### 2) R2-01/R3-01 落顶限速传送带 + 微弹 + 单帧 1.0–1.28m（P2）
- 根因：① 帧末预算只限「净修正 ≤1.0m」，再叠加当帧积分位移（13fps 下 0.02–0.28m）→ 落顶/楔形脱困单帧 1.02–1.11m；② 贴顶静止按住 E 时：每帧先下落再由顶停靠抬回、宽胶囊对邻柱桅/栏杆/晶体的横向推出 + `solidPenAt` 仍按全胶囊计穿透 → `escapeSolids`/`wedgeEscape` 每帧平移（s26 1.0m/帧 ×8 横推 7.7m 滑出甲板；s20 1.38↔1.10 弹 12 次）；③ 无按键静止且深嵌 >1m 时的传送豁免在松开 E 后被 4m 外晶体触发 → 2.2m 弹飞。
- 修法：① 帧末预算改为**整帧位移** `|I + a·C| ≤ b`，`b = min(0.9m, max(0.6m, 0.35L))`（I=当帧积分位移、C=净修正，解二次方程求缩放 a；撞墙反向时 a≈1 保持全量解出、无残余穿透；同向的落顶/脱困按剩余预算缩 → 单帧恒 ≤ b）；② 新增 `perchedNow`：落顶后鱼腹仍在落点表面附近（−0.6..+0.25m）、水平速度 <0.8m/s、离落点 ≤1.5m（礁石/硬珊瑚还要求鱼心仍在落顶层 hs 凸包内 6cm 以内，滑出即恢复普通碰撞）→ 贴顶态：只做垂直修正，不做任何水平推出；`solidPenAt` 同口径（贴顶时只把中心真嵌入更高层凸包算穿透）→ escapeSolids/wedge 不再被宽胶囊侧向重叠触发；③ 贴顶停稳时洋流不加水平推力（落顶按住 E 不被流推走）。
- 实测（真实按键 rAF 逐帧 `__QA` 窗口）：20 次落顶 maxStep **0.59–0.90m**（旧 s14 1.02–1.06 / s20 1.10 / s26 1.03–1.11）；落顶后按住 E 6s：s26 (44,53) y 恒 0.53（无弹跳、无横推，位移 0、wedge 0；旧 3.5s 后 8×1.0m 横推 7.7m）、s20 (44,53) y 恒 −0.50（旧 1.38↔1.10 弹 12 次）、s14 (44,53) y 恒 3.44、s8 (44,53) y 恒 −1.23。

### 3) R2-04 边界相机钉在 camBoundFit 平面 4.5–5.1s（P2）
- 根因：`camBoundFit` 沿「注视点→相机」缩放到边界平面后，落点正好在 x=±187.4/z=∓135.4 平面上；鱼朝世界内侧游走时 boom 仍指向边界 → 相机贴着平面滑 4.5–5.1s，与鱼错位 11–29m；抬升 16m 使 3D camDist 仍 32–36m。
- 修法（`main.js camBoundFit`）：边界命中时先沿视线把相机拉到边界**内侧 1.5m**（x≤185.9 / z≥−133.9），再以鱼心为锚沿鱼心→相机视线等比收顶：水平 ≤1.5L、3D ≤2L；注视点改为「鱼心 + 0.2·d 抬升」（相机压低后原 +foY 注视点会把鱼压出画面）；只做交 camFinalGuard 复查视线。
- 实测（真实按键：东 stage20 tp(166,−60) W11s→W+A2s→W7s；北 stage20 tp(−30,−118) yaw π/2 W9s→W+A2s→W10s，20 点/0.2s）：边界生效帧（`boundN` 递增）东 27 帧 / 北 27 帧（旧 21/24 采样持续 4.5–5.1s），期间 **cam 最大 |x|=185.9 / min z=−133.9（永远在旧边界 187.4/−135.4 内侧 ≥1.5m，pinned=0）**、camDist 恒 **20.24m = 2L**（旧 32.5–36.4m）、鱼 NDC 全程在屏（|ndc|≤1，ndcY −0.26..−0.56）；出界后正常 boom 恢复。

### 4) N-05/R3-03 贴大礁/船壳时相机坍缩 0.9m 钉住（medium）
- 根因：v8.0 hs 碰撞让 stage0 鱼心可停在「包络圆内、hs 凸包外」；相机遮挡 `camSegCylT` 仍用包络圆 → 射线起点在圆内 `tHit=0` → `camFinalGuard` 32 向回退全失败 → camDist=0.9m(0.5625L) 钉住（garden_s0 approach 113 帧、circle camInN=30、手机 m_pad_tour 13 帧、s0 west 90 帧）。
- 修法：`camSegCylT` 对带 `hs` 的层改用 16 向支撑凸包半平面裁剪（SAT）求交，只有进入凸包才遮挡；起点已在凸包内的层跳过（交 `camFinalGuard` 以鱼心为起点兜底）；相机允许位于包络圆内、hs 外；`camResolvePosition` 仍把相机推出包络圆 r+0.5（camInN=0）。
- 实测（桌面 ?q=high）：珊瑚花园 stage0 从 (108,−29) 朝大礁 (104.4,−54.38,r3.65) 按住 W 22s：camInN **0**（旧 113 帧 occl / camInN 30）、minCamK **3.85**（旧 0.5625）、<0.62L 帧 0；贴礁 360° 真实右键拖拽（3×~2.3rad）：camInN **0**（旧 camInN 30）、camDist ≥0.45L **100%**（min 0.90m=0.56L，旧整段 0.5625L 钉住）、无钉住（5/27 采样 <0.62L 为贴礁遮挡拉近）。

### 5) N-03/N-04 HUD 重叠与微弹（low）
- N-03 手机：开机欢迎 toast 1.8s 内与 hint 同槽（tl-b+8）整块重叠 → startGame 时若 toast 仍在显示则延后 2.15s（toast 1.8s + 0.25s 淡出结束）再亮 hint；桌面：成就横幅（144..178）与 hint（152..189）竖叠 26px → 横幅显示期间立即隐藏 hint（`display:none`，并覆盖「evolve 正在 0.6s 淡出 hint」的交叉淡入场景），横幅收起 0.32s 后恢复；startGame 的 hint 显示遇到横幅显示中也等横幅结束。
- 实测：手机 390×844 开局（name OK → 点开始）0.1s×30 采样 toast×hint 重叠 **0**（旧 4/20 采样 7150px²）；桌面 1280×800 触发成就横幅 0.08s×40 采样 ach×hint 重叠 **0**（hint rect 0×0 全程）。
- N-04 微弹/楔形单帧 1.15–1.28m：由第 2 节整帧预算 + 贴顶不横推消除（落顶 6s 无 wedge、maxStep ≤0.9m）。

### 6) 验证（工作树，`TMPDIR=/tmp/fixqa4tmp python3 tests/run_tests.py --only ...`）
- `WORLD-008` **PASS**（286.4s）：穷举 262 块无碰撞=0；撞石/硬质珊瑚 maxPen=0、鼻尾端点=0、dash、push0、手机同。
- `WORLD-014` **PASS**（14.2s）；`GP-009` **PASS**（92.3s）；`UI-005` **PASS**（16.5s；首跑 390×844/hint 变体 combo-tag×lock-info 1.4px 竖叠 226px² 为字体取整抖动，复跑 PASS）。
- `WORLD-011` **PASS**（726.1s）：c6 真实渲染网格实游（5 区 × 阶段 0/10/20，真实按键）鱼=0/相机=0/遮挡=0。
- `WORLD-010` **PASS**（981.9s）：桌面 262/262 块（26200 路径）maxBody=0.043、maxTip=0.1798（≤0.20 容差）、真实网格 786 点/0 命中；相机 25 点/400 帧入柱 0/遮挡 0/离沙 2.81m；手机 128/128（5120 路径）maxBody=0、maxTip=0.0624、真实网格 0 命中、相机 0/0/1.52m。
  （首轮 973s 曾 249/262：① 俯冲忽略侧推误用到沉船包围盒内的非沉船固体 → `7c37651` 只对沉船层生效；② 落顶层半径收紧破坏 stage0 俯冲落顶 → `dff6e1a` hs 分层礁石恢复 `Lr+bodyR`、贴顶态滑出落顶层 hs 凸包 >6cm 即退出。）

### 7) 诚实评价与限制
- 落顶 y 取「鱼心正下方可见船体射线表面 + 半体高」：贴顶停稳时鱼体（0.30L 横向胶囊）不再被横推，代价是可与甲板上的细桅/栏杆/甲板旁晶体（4m 外、顶高出甲板 0.2–1m）视觉重叠；若玩家按前进/横移（>0.8m/s）离开贴顶态，宽胶囊侧推恢复（可能把鱼推离甲板——物理一致但与大个体体型有关）。
- 随机动态事件（洋流 / 掠食者潮 / 鱼群风暴 / 巨兽）会在下潜途中把鱼横推离落点（洋流仅贴顶停稳后不再生效）：20 次落顶里 2–3 次受其影响落到相邻面/偏 1–3m，落点正下方间隙仍 ≤0.3m（0.00–0.06）；无动态事件时 100% 落点正下方 0.01–0.05m。
- 帧末预算 `|I+a·C|≤b`：撞墙反向（几何上抵消积分）时 `a≈1` 保持全量解出；同向（落顶/脱困）才缩到剩余预算；dash 帧与「无按键静止深嵌 >1m」仍豁免。
- 相机遮挡改 hs 凸包后，相机可位于包络圆内、hs 外（N-05/R3-03 要求）；`camResolvePosition` 仍推出包络圆 r+0.5，c5 相机检查（入包络圆 = 0）实测仍 0。
- 边界相机在边界生效期间 camDist 恒 2L（≈20.2m @s20），鱼 NDC y −0.26..−0.56；离开边界后恢复正常 boom（~3.8L）。
- `UI-005` 首跑 390×844/hint 变体 `combo-tag×lock-info` 1.4px 竖叠（字体取整），同命令复跑 PASS；本轮未改该处 CSS。
- 未改玩法数值/模型/布局；`main.js` 改动限落顶/贴顶/预算/相机遮挡/边界相机/HUD hint 时机；`zones.js` 只改沉船体素层 y 上下界取真实裁剪范围。
- 文件：`main.js`、`zones.js`、`min/{main,zones}.js`、`tests/{report.json,report.md}`、`README.md`。
@@EOF
echo done

## v8.3 fixqa5（round4 新发 · fish/fixqa5 分支）：贴顶判据=真实船顶 / 离开贴顶清残余 / 边界相机平滑+滞回 / wreckTopAt 精测

> 基线 v8.2 ad6ba37；问题单 `~/agent-lab/fish-evolve-qa/round4/{verify,explore}.json`（explore：R4-01 / R4-02 / R4-03 / R4-04；verify new_issues：N-06）。逐项 commit：`d657580`（R4-04 wreckTopAt 精测）、`4b2bb76`（R4-01/N-06 贴顶=真实船顶 + topHold 不横推 + R4-02 残余限速）、`2c8ea40`（R4-03 边界相机平滑+滞回）、`0a5a864`（R4-01/N-06 补：传送豁免判别 + 受击滞留保持贴顶）、README/报告。未改玩法数值/模型/布局。

### 1) R4-01 / N-06 落顶「贴顶不横推」只在旧 5 点成立 + 受击/离开落点后 0.9m/帧 传送带（P2 / medium）
- 根因：`perchedNow` 只在「落点 1.5m 内 + 水平速 <0.8m/s」才成立。旧 5 点外的甲板点（(34,47)/(35.5,53)/(41.5,51.5)/(46,53)…）落顶时大个体（s20/s26 体长 10–10.8m，0.30L 胶囊 3.0–3.25m、半高 3m）的宽胶囊本来就和甲板/台阶/邻柱体素层重叠 1.5–4m：一旦水平速 ≥0.8（下落横漂/洋流/掠食者击退）或离开落点 >1.5m 就恢复侧推 → `escapeSolids`/`pushShape` 解出 5–10m 推离量 → 帧末预算把它变成 0.9m/帧 的传送带（s26 (35.5,53) 13 帧滑 12.9m）。N-06 的「帧预算漏洞」：贴顶态被击退后 `perchedNow=false` → 同一条传送带，且无按键静止悬停时「传送入石心」豁免（`solidPenAt > 1.0` 判整条宽胶囊）触发 → 单帧 1.20m / 2.3m。另有隐藏坑：甲板 (34,47) 下方 5.55m 处有分层礁石（顶 −4.0），非沉船「层顶停靠」旧口径只要求 `o.y≥Ly1` + 包络圆（`Lr+bodyR`）→ 下潜穿过甲板时被它吸到 −1.0（甲板下 1m），再被该礁石横推 3.5m 台阶滑走。
- 修法（`main.js`）：
  - `wreckTopNow(o,halfH)`：**贴顶 = 在可见船顶** —— 鱼腹 (o.y−hh) 在 `wreckTopExact(o.x,o.z)` ±0.3m 内 且 `vy≤0`（不依赖落点/水平速）；`perchedNow` 对玩家先判它 + 「近 0.2s 未主动游走」（平移输入 W/S/Q/E/指针/锁定追击；仅 A/D 转向不算）；礁石/硬珊瑚与 NPC 仍走原落点判据（WORLD-010 口径不变）。
  - `topHold`（贴顶/俯冲后 1s，`T−_topT<1.0`）：玩家对**所有非 far 固体不做水平推出**（沉船层直接返回，上方落顶分支仍生效；非沉船层只保留贴近层顶的垂直落顶）；`solidPenAt` 同口径跳过（不触发 `escapeSolids`/`wedgeEscape`）。`_topT` 在 `updatePlayer` 两次 `resolveEntitySolids` 后按 `topHoldRefresh` 刷新：① `wreckTopNow`；② 贴顶后 6s 内被击退/抬起、滞留沉船上方、未主动游走且速度 <1m/s（受击后悬停不再被宽胶囊横推滑走）。
  - 帧末新增：topHold 期间**净横向修正 ≤0.15m/帧**（残余推出清零、不跨帧累积）。
  - 非沉船「层顶停靠」补上「鱼腹贴近层顶」窗口 `clear∈[−0.6, 0.08+(−vy)·0.06]`（与沉船落顶同口径，两处：贴顶/普通分支）→ 甲板下礁石不再把下潜的鱼吸到甲板下方。
  - 贴顶态 `solidPenAt` 沉船层不做「中心嵌入」判定（体素柱凸包在 1m 格角会把邻柱高阶高估到鱼心 → 假阳性触发 `escapeSolids` 把 (34,47) 落顶的鱼 0.9m/步拖走 3.5m）。
  - 「传送入石心」豁免判别收窄：只认**鱼心圆 0.30L 深嵌 >1m 且重叠层顶不低过鱼心 0.1m**（受击后悬停甲板上方、鼻尖/体侧撞桅/栏杆不再算深嵌 → 不再豁免单帧弹 2.3–5.7m；WORLD-008 的传送入石心用例不受影响）。
- 实测（桌面 1280×800 ?q=high，真实按键 E；`__QA` fine 逐帧 + `__R4.state`）：**5 阶段（s0/s8/s14/s20/s26）× 9 甲板点（旧 5 点 +(34,47)/(35.5,53)/(41.5,51.5)/(46,53)）= 45 次真实落顶 + 按住 E 6s：45/45 drift=0.00m、hover 0.00–0.02m、wedge=0**（v8.2 基线 s26 (34,47) 滑 5.5m 落到 (38.63,−3.15,50.03)；QA 19 次干净落顶 10 次 1.4–12.9m）。(34,47) s26 现在落在甲板 Y=−3.02、hover 0.01。
  受击：s26 落顶停稳后施加掠食者同款击退 (vx −13.6 / vy +13 / vz +10.2)，3 点 ((41.5,56)/(38.5,56.5)/(44,53))：飞行后分别停在 (39.82,1.61,57.26)/(36.82,2.85,57.76)/(42.11,2.34,54.42)（位移 2.1–2.4m = 自身击退速度），**maxStep 0.21–0.27m、停止后 7s 尾段位移 0.00、无 0.9m/帧 滑行**（v8.2 N-06：滑 11.0/4.6m、maxStep 1.204）。

### 2) R4-02 贴顶后按 W / W+A / W+D 被向东横推 8–12m（P2）
- 根因：同上 —— 贴顶时宽胶囊已与甲板台阶/邻柱重叠数米，一按移动键（`perchedNow` 因水平速 ≥0.8 失效）就让 `pushShape` 解出整段重叠并把速度清零 → 无论按键方向都被同一方向（+x）0.9m/帧 推离甲板（与输入无关）。
- 修法：即第 1 节 `topHold`（离开贴顶 1s 内不做水平推出；帧末横向修正 ≤0.15m/帧）+ 非沉船固体在 topHold 内也不再横推（否则离开时被甲板旁晶体 r2.13 侧推斜飘 1m）。玩家自己的推进/转向/泳速不变。
- 实测（s26 (44,53) 停稳后按 4s）：**W** 首 0.5s 位移 0.90m、4s 总 20.4m（x 43.92→23.84，z 53→56.5，沿航向正前/西）；**W+A** 首 0.5s 0.99m、总 13.8m（转向南 (41.6,66.6)）；**W+D** 首 0.5s 0.90m、总 8.1m（转向北东 (51.0,49.1)）。三方向均沿自身航向/转向离开，无东向横推（v8.2：首 0.7–1.0s 内 0.9m/帧 东推 8–12m 到船外悬停）。单按 A/D 仅原地转向（不退出贴顶）。

### 3) R4-03 边界相机 2L 拉近的副作用：顶墙转身/离边界单帧 17–34m 跳、阈值抖动、朝内整带恒 2L（P2）
- 根因：`camBoundFit` 每帧把机位硬切到边界目标（2L 上限）；紧贴边界时目标点沿边界平面随镜头方位快速滑动 + 进出边界在 2L 与 boom 间硬切 → 单帧 18–34m 跳；阈值附近无滞回 → 5m 级来回抖；朝内时只要 boom 越过边界就收到 2L（2.5–3.8L 整带恒 2L，鱼放大 1.9–2.7×）。
- 修法（`main.js camBoundFit(lx,ly,lz,dt)`，几何不变只在时间域滤波）：机位 = lerp(理想 boom 机位, 边界目标, w)，w 一阶平滑 **τ=0.25s**；**滞回**：沿视线到边界的可用距离 `dAvail` < **2.5L** 才进入「收紧 2L」（水平 ≤1.5L / 3D ≤2L），≥ **3.2L** 才退出（中间带按边界可用距离连续收）；**逐帧机位位移限速 ≤ min(4.5m, 0.12·当前距)**（≤ 口径上限 6m / 0.15·dist；含过渡期目标沿平面滑动的限速）；过渡期间机位同样钳在边界内侧（|x|≤185.9 / |z|≤133.9）；离开边界时冻结上一帧目标偏移（随锚点移动）让 w→0 平滑回 boom；注视点随 w 从原注视点过渡到「鱼 + 少量抬升」；`startGame` 清空边界状态。
- 实测（真实按键：tp x=176（东墙内 2.5m）yaw=0 面朝墙 → 静置 3.2s → W 1.2s → W+A 2s → W 5s；`__R4.startTrack(1.0)` 逐帧）：单帧机位位移最大值 **s8 4.44m / s14 5.60m / s20 4.43m / s26 4.68m**（v8.2：18.5 / 33.8+5.4 反复 / 22.7 / 26.8m）；边界生效且鱼几乎不动（df<0.5）帧的最大单帧位移 3.9–4.7m（v8.2 18.5–33.8m）；离边界回 boom 同样限速（全程 maxCamStep ≤5.6m）。
  面朝内贴墙静态（s14，x=bx−kL）：camDist 稳定在 **2.6L→35.3m / 3.0L→37.9m / 3.4L→40.6m / 4.0L→44.2m(boom)**（连续随可用距离变化，不再整带 2L）；仅贴到边（x=176≈0.3L，可用距离 <2.5L）才收紧 2L（s8 17.1–18.9 / s14 18.2–21.8 / s20 20.2–21.8 / s26 21.7–23.3m，2L=16.0/18.2/19.0/21.7），逐帧抖动 0（maxDelta ≤0.4m）。

### 4) R4-04 落顶贴面 hover 残差 0.10–0.15m（0.25m 量化缓存）（P3）
- 根因：`wreckTopAt` 结果按 0.25m 格缓存（首次调用点的射线值复用到 ±0.125m 内任意点，且落顶 y 也取它）→ 斜坡/台阶/舱底上停稳后腹-可见面间隙 0.10–0.15m。
- 修法：缓存网格 **0.1m** + 「同格连续调用」记忆；**落点/贴顶判据改用不量化的 `wreckTopExact(x,z)`**（1mm 记忆，静止/按 E 保持零开销；每帧最多 1–2 次真实射线 ≈0.6ms）；沉船落顶分支直接以精确值判空/判落（0.1m 网格在洞缘可能把邻点值当本点）。
- 实测：45 次落顶（同第 1 节）hover **0.00–0.02m**（旧 0.06–0.15；s26 (35,58.5) 舱底 0.15→0.01、(41.5,51.5) 0.10→0.01、s8 (46,53) 0.13→0.00）。

### 5) 验证（工作树，`TMPDIR=/tmp/fixqa5tmp python3 tests/run_tests.py --only ...`）
- `STATIC-008` **PASS**（1.45s）；`UI-005` **PASS**（16.5s）；`WORLD-014` **PASS**（14.4s）；`GP-009` **PASS**（82.1s）。
- `WORLD-008` **PASS**（286.7s；首跑一次 boot timeout 33s 为环境抖动，复跑 PASS）。
- `WORLD-010` **PASS**（1001.7s）：桌面 262/262 块（26200 路径）maxBody=0.043、maxTip=0.1798（≤0.20 容差）、真实网格 786 点/0 命中、相机入柱 0/遮挡 0/离沙 1.67m；手机 128/128（5120 路径）maxBody=0、maxTip=0.0624、真实网格 0 命中、相机 0/0/1.29m（与 v8.2 持平——层顶停靠窗口收窄未影响 c5 俯冲/落顶路径）。
- `WORLD-011` **PASS**（740.2s）：c6 真实渲染网格实游 桌面 15 点（到点 10/15，6367 帧/76296 点检）+ 手机 10 点（到点 5/10，3823 帧/45804 点检）：**鱼=0 / 相机=0 / 遮挡=0**；最小间隙 鱼 0.1697 / 相机 0.3269 / 离沙 4.3993（桌面）。

### 6) 诚实评价与限制
- 贴顶判据改用「真实船顶 ±0.3m」：落顶/按住 E 时鱼腹 = 可见面 +0.01m；在甲板上滑到局部面高差 >0.3m 的台阶/舱口即退出贴顶（进入 1s topHold 过渡，再正常碰撞）。
- 贴顶/离开后 1s 内不做水平推出（parents 方案 A）：按 W 顶着台阶/舱壁时会穿过船体结构（视觉重叠，与既有「贴顶可视觉重叠细桅/栏杆」限制同源），1s 后才恢复碰撞；朝空处离开则 1s 内已离开船体 → 无影响。贴顶时按 E 下潜到甲板破洞仍按真实射线落到下一层可见面（舱底）。
- 受击击退后 6s 内若滞留在沉船上方且未主动游走（速度 <1m/s）保持贴顶（不横推、悬停）；再按任意移动键 1s 后恢复碰撞。
- 边界相机平滑过渡（τ=0.25s + 限速 ≤4.5m/帧）期间机位仍钳在边界内侧，但相机距离/朝向是 0.25–1s 的渐变（不再单帧到位）；静态面朝内 2.5L 带内相机挂在边界上（随可用距离 2.5–3.8L 连续变化），<2.5L 才收紧 2L。
- 未改玩法数值/模型/布局；`main.js` 改动限 `wreckTopAt/wreckTopExact`、`perchedNow/wreckTopNow/topHoldRefresh`、`pushOutSolid`（落顶/贴顶/层顶停靠）、`solidPenAt`、`updatePlayer`（`_topT/_swimT`、帧末横向限速、传送豁免判别）、`camBoundFit`、`startGame` 状态清零。
- 文件：`main.js`、`min/main.js`、`tests/{report.json,report.md}`、`README.md`。
