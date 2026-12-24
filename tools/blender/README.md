# Blender 资产管线（bpy 4.2 headless）· 13 种鱼 + 骨骼蒙皮

用 Blender 4.2.5 LTS 无头跑通「程序化建模 → Cycles 烘焙 PBR 贴图 → 低模 GLB（含 6 骨脊柱链蒙皮）→ 预览」，
产出给 `tools/gltf_preview.html` 和后续游戏接入用。**只新增文件，不改游戏本体（fish.js / main.js / index.html）。**

## 一键重建

```bash
BL=/Users/owl/.hermes/tools/blender/Blender.app/Contents/MacOS/Blender
$BL -b -P tools/blender/build_fish.py -- clown tang tuna                    # 全量 3 种（约 22s）
$BL -b -P tools/blender/build_fish.py -- all                                 # 全部 13 种（约 92s）
$BL -b -P tools/blender/build_fish.py -- shark --no-preview                  # 只烘不渲染
$BL -b -P tools/blender/build_fish.py -- puffer --fast                       # 512 贴图 / 低采样，调参用
python3 tools/blender/check_glb.py assets/fish/*.glb                         # 纯标准库检查：三角数 / skin joints / JOINTS_0+WEIGHTS_0
```

Python 端没有依赖（只用 `bpy / bmesh / mathutils`），所有路径相对脚本位置解析。

## 脚本

| 文件 | 作用 |
|---|---|
| `build_fish.py` | 主脚本：`SPECIES` 配置表（13 种）→ 高模 → 烘焙 → 低模 → 骨架蒙皮 → GLB → 预览 |
| `check_glb.py` | 只读 GLB JSON 块的校验脚本（三角数、材质、贴图、skins/joints、每个 primitive 是否有 JOINTS_0/WEIGHTS_0、NaN 检查） |
| `make_gltfloader_classic.py` | 把 three@0.160.0 `examples/jsm/loaders/GLTFLoader.js` 机械转换成经典脚本（挂 `THREE.GLTFLoader`） |
| `third_party/GLTFLoader.js` | 上面脚本的产物（r160 GLTFLoader + 内联 `toTrianglesDrawMode`），给 `tools/gltf_preview.html` 用 |

## 每个鱼种做什么

1. **高模**：笼子网格（18 段 × 20 边 纺锤体 + 背/臀/尾/胸/腹鳍薄片 + 眼球 + 鳃盖管；海豚另有变径管长吻，鲨鱼 3 条鳃裂）
   → Subdivision Surface（Catmull-Clark，level 2）→ 4.7~7.2 万三角。体长 ~1.0 单位（x∈[-0.48, 0.47]），**头朝 +x**，原点在中心，glTF 导出 Y-up。
2. **程序化材质**（Object 坐标驱动，无需 UV）：
   - 老 3 种：小丑鱼 x 向白带（黑边）/ 蓝吊 z 渐变 + 椭圆黑斑 / 金枪鱼背深腹银渐变。
   - **新 10 种走通用花纹引擎**：`palette.grad_stops` 做 z 向底色渐变（背→腹）+ `feat` 列表按顺序叠
     `vband`（x 向竖带，带噪声扭曲）/ `spot`（椭圆斑）/ `hstripe`（z 向横带），如蝴蝶鱼眼带+白带+黑鞍带、神仙鱼 4 条黑竖带、
     石斑/河豚斑点、狮子鱼红褐竖纹、沙丁鱼鳃后黑斑 + 银侧带、真鲷黄侧带、红笛鲷浅斑。
   - `no_scales: true`（海豚/鲨鱼）跳过鳞片 SDF，只留微噪 bump → 光滑皮肤。
   - 统一叠 Voronoi F1 鳞片（颜色 + 高度 + 粗糙度）、侧线、口裂（暗线 + 口腔 + 唇高光带）、眼窝暗圈；鳍用 `tip`+`ray` 顶点属性。
3. **烘焙**（Cycles CPU，8 samples，1024×1024，Selected→Active，cage_extrusion 0.02 / max_ray 0.08 / margin 14px）：
   BaseColor（sRGB）/ Roughness（Non-Color）/ Normal（TANGENT，OpenGL +Y，含鳞片 bump）。
4. **低模**：同一套参数化笼子降到低密度（10×12 躯干、4×2 鳍…）→ Subsurf 1 → 自动保险 `Decimate` 若 > 5900 三角 →
   `smart_project` UV（72°、margin 0.015）→ 挂三张烘焙贴图（身体/眼不透明，鳍/尾 Alpha 0.86~0.90 BLEND）。
5. **骨架 / 蒙皮**（见下节）→ 导出带 skin 的 GLB（`export_apply=False`，只保留 Armature 修改器；JOINTS_0/WEIGHTS_0 + 三张贴图内嵌）。
6. **预览**：Blender Cycles CPU 32 samples + OIDN 降噪，960×720，3/4 前侧视角，三盏面光 + 深青底色。

## 骨骼方案

- **Armature 脊柱链 6 骨**（沿体轴，从吻部到尾尖，bone 朝向 -x）：`bone_head → spine → spine2 → tailbase → tail → tailfin`，
  7 个关节点 x = `x1-0.06` 到尾尖 `x0+0.03-0.88*R` 等距取 6 段，z = 体轴中心 `bz(x)`（与网格同一套体型曲线）。
- **权重方式：沿 x 的线性帽函数（手动顶点组），不用 automatic weights**。顶点在脊柱链上的归一化坐标 `p∈[0,6]`，
  骨 i 中心在 `i+0.5`，`w_i = 1-|p-(i+0.5)|` 截断后归一化 → 每个顶点最多 2 根相邻骨骼混合、权重和 = 1（`max_influences=2, unweighted=0`）。
  原因：程序化网格的鳍/眼/鳃管是分离壳体，热扩散 auto-weights 容易失败或让尾鳍不跟尾骨；帽函数保证尾鳍（x < x0+0.03）100% 跟 `tailfin`。
- 低模挂 `Armature` 修改器并 parent 到骨架对象；GLB 导出后 `check_glb.py` 可验 `skins=1, joints=6, JOINTS_0/WEIGHTS_0 在 2 个 primitive 上`。
- 骨骼不导出动画（`export_animations=False`）：游动由 `tools/gltf_preview.html` 每帧驱动骨骼 rotation 实现（游戏侧可用同一套骨骼名做同样的事）。

## 产物（assets/fish/）

| 鱼种 | 低模三角 | 高模三角 | 贴图 | 烘焙 | 单条总耗时 | GLB | 骨骼 | 顶点 |
|---|---|---|---|---|---|---|---|---|
| clown 小丑鱼 | 4056 | 57216 | 1024² ×3 | 3.64 s | 7.96 s | 2.92 MB | 6 | 2052 |
| tang 蓝吊 | 4056 | 57216 | 1024² ×3 | 3.30 s | 7.14 s | 2.79 MB | 6 | 2052 |
| tuna 金枪鱼 | 4504 | 66944 | 1024² ×3 | 3.32 s | 6.83 s | 2.83 MB | 6 | 2280 |
| sardine 沙丁鱼 | 4056 | 57216 | 1024² ×3 | 3.55 s | 6.93 s | 2.76 MB | 6 | 2052 |
| butterfly 蝴蝶鱼 | 4056 | 57216 | 1024² ×3 | 3.30 s | 6.89 s | 2.71 MB | 6 | 2052 |
| angel 神仙鱼 | 4056 | 57216 | 1024² ×3 | 3.57 s | 7.32 s | 2.92 MB | 6 | 2052 |
| yellowtail 真鲷 | 4056 | 57216 | 1024² ×3 | 3.53 s | 7.09 s | 2.86 MB | 6 | 2052 |
| snapper 红笛鲷 | 4056 | 57216 | 1024² ×3 | 3.06 s | 6.73 s | 2.54 MB | 6 | 2052 |
| grouper 石斑鱼 | 4056 | 57216 | 1024² ×3 | 3.70 s | 7.50 s | 2.71 MB | 6 | 2052 |
| lionfish 狮子鱼 | 4056 | 57216 | 1024² ×3 | 3.46 s | 7.17 s | 2.94 MB | 6 | 2052 |
| puffer 河豚 | 4056 | 57216 | 1024² ×3 | 4.10 s | 7.90 s | 2.90 MB | 6 | 2052 |
| dolphin 海豚 | 3552 | 46880 | 1024² ×3 | 2.24 s | 5.68 s | 1.88 MB | 6 | 1796 |
| shark 鲨鱼 | 5320 | 72448 | 1024² ×3 | 2.26 s | 5.88 s | 2.29 MB | 6 | 2694 |

每条鱼产出：`<kind>.glb`（贴图内嵌）+ `<kind>_{basecolor,normal,roughness}.png` + `<kind>_preview.png`（Blender 渲染）。
`build_report.json` 记录三角数、耗时、文件大小、**`skeleton`（bones / weight 方式 / joint_x,z / stats）**，可重跑覆盖。

## 预览页（tools/gltf_preview.html）

```bash
python3 -m http.server 8817 --bind 127.0.0.1     # 在仓库根目录
# http://127.0.0.1:8817/tools/gltf_preview.html?m=clown
# http://127.0.0.1:8817/tools/gltf_preview.html?m=all              # 13 种并排（默认 5 列 3 行网格）
# http://127.0.0.1:8817/tools/gltf_preview.html?m=all&cols=4
# http://127.0.0.1:8817/tools/gltf_preview.html?m=clown&bones=1     # 显示骨骼（黄线 + 菱形骨体 + 关节点）
# http://127.0.0.1:8817/tools/gltf_preview.html?m=shark&bones=1&el=1.15&az=0   # 俯视看 S 形脊柱链
```

参数：`m`（逗号分隔或 `all`）· `cols` · `t`（冻结时间）· `spin`（自转角速度，0=不自转）· `swim=0`（关骨骼游动）· `bones=1` · `az` / `el`（相机水平/俯仰角）。
行为：经典脚本 `../lib/three.min.js` + `blender/third_party/GLTFLoader.js`；加载后从 `SkinnedMesh.skeleton.bones` 取骨骼，
记录 bind pose 四元数 + 每根骨骼「绕世界竖直轴 yaw」在其局部空间里的轴，每帧：
`bone.quaternion = restQ * R(localAxis, A_i * sin(5.0·t − 0.85·i + phase_i))`，
`A = {bone_head .045, spine .075, spine2 .105, tailbase .145, tail .20, tailfin .30}` —— 相位从头→尾递增、摆幅向尾端增大 → 身体 S 形扭动 + 尾鳍左右摇。
右上角面板显示每条鱼三角数 / 骨骼数 / SkinnedMesh 数（多鱼模式为紧凑列表 + 合计）；控制台：`__gltf.stats`、`__gltf.pose(i)`、`__gltf.pause()`。

## 验证记录（`assets/fish/shots/`）

| 文件 | 内容 |
|---|---|
| `all_13_grid.png` | `?m=all&spin=0&t=0.6` 1600×1000：13 条全部加载（errors: none，6 骨/条，合计 53936 三角） |
| `clown_poseA_t0.4.png` / `clown_poseB_t1.0.png` | 同一相机、冻结两个时间相位；像素差 >20 占 11.6%（尾鳍/身体明显位移），tailfin 四元数 z 分量 −0.116 → +0.103 |
| `clown_bones.png` / `shark_bones.png` | `&bones=1` 侧视：黄色脊柱链 + 菱形骨体叠在鱼身上 |
| `shark_bones_top.png` / `clown_bones_top.png` / `dolphin_bones_top.png` | `&bones=1&el=1.15&az=0` 俯视：可见脊柱链弯曲（尾端摆幅最大） |

## 已知限制

- 骨架是 6 骨单脊柱链，没有胸鳍/背鳍/下颌独立骨；`bones=1` 用简化的菱形骨体，不是 Blender 骨骼显示。
- 权重是 1D x 向帽函数：大胸鳍/腹鳍会随所在体段刚性摆动，不会单独扇动；鱼体弯曲时鳍膜会被同段整体带动（无体积保持）。
- 尾鳍左右摆是 yaw（水平面）；海豚/鲸类真实是上下拍尾（水平尾叶 `plane=xy` 已建好几何，但预览页对所有鱼统一用 yaw）。
- 狮鱼背鳍棘条用整片高鳍 + 多段 tip 配色 + 鳍条 bump 近似，不是 18 根分离棘刺；鲨鱼只有 3 条鳃裂管，没有牙齿/喷水孔。
- 骨骼不导出 glTF 动画；贴图内嵌在 GLB 里（外部同名 PNG 也保留在 assets/fish/）；低模不做 LOD 分级；游戏内接入（替换 fish.js 程序化几何）不在本阶段。
- 烘焙 8 samples（BaseColor/Roughness 足够）；预览 32 samples + 降噪。

---

# Phase 2 · 环境资产：沉船 + 珊瑚 / 礁石（bpy 4.2 headless）

> Phase 1（上面的鱼）不动；本阶段新增 `build_wreck.py` / `build_coral.py` / `env_common.py` / `check_env_glb.py` / `tools/env_preview.html`，
> 产物全部进 `assets/env/`。**依然不改游戏本体（fish.js / main.js / index.html / wreck.js）。**

## 一键重建

```bash
BL=/Users/owl/.hermes/tools/blender/Blender.app/Contents/MacOS/Blender
$BL -b -P tools/blender/build_wreck.py --                          # 沉船全量：高模→2048² 烘 4 通道→GLB→Cycles 预览（约 54 s）
$BL -b -P tools/blender/build_wreck.py -- --fast                   # 512 贴图 / 低采样调参（约 25 s）
$BL -b -P tools/blender/build_wreck.py -- --dry                    # 只建几何、打印高/低模三角数与分部件统计
$BL -b -P tools/blender/build_wreck.py -- --no-preview --dry       # 只重建 GLB/贴图
$BL -b -P tools/blender/build_coral.py -- all                     # 6 种珊瑚/礁石（各约 6 s，合计约 38 s）
$BL -b -P tools/blender/build_coral.py -- staghorn brain --fast    # 指定种类 + 512 调参
python3 tools/blender/check_env_glb.py assets/env/*.glb           # 纯标准库校验：三角数 / 材质 doubleSided / 贴图 / 切线 / NaN / 包围盒
```

| 文件 | 作用 |
|---|---|
| `env_common.py` | 共用：场景复位、`smart_uv`、`bake_channel`（Cycles Selected→Active：DIFFUSE / NORMAL / ROUGHNESS / AO）、`multiply_ao`（AO 在 linear 空间乘进基色，回写 sRGB）、`make_baked_mat`、`export_glb`、`glb_summary`、`save_report`（合并进 `assets/env/build_report.json`） |
| `build_wreck.py` | 沉船：型线函数 + 原语（扫掠方梁 / 锥管 / 圆环 / 回转体 / 布片 / 链环）+ 17 个部件构建函数 + 程序化材质 + 高/低两套密度表 `D_HI` / `D_LO` + 预览棚 |
| `build_coral.py` | 珊瑚 / 礁石：6 种高模生成器 + 程序化高度渐变材质 + 低模（decimate 到 ≤1450 三角，海扇用同骨架 4 边管）+ 预览棚 |
| `check_env_glb.py` | 只读 GLB JSON 块的独立校验（环境资产版，不要求 skin） |

## 沉船 wreck（18 世纪木质帆船残骸，与 wreck.js 同姿态约定）

- **坐标系 / 姿态**：Blender Z-up，x=船长（+x 船头），y=船宽，z=高（z=0 沙面）。船体在「直立船体空间」用与 `wreck.js` 同一套型线建造
  （`half_beam` / `sheer_y` / `keel_y`，X0=-15.0、X1=13.7、半宽 5.0），最后统一乘 `ROLL = Translate(0,0,-0.95)·RotX(+24°)`
  → **24° 横倾 + 下沉 0.95，低舷（y<0，导出后 three z>0）半埋在沙里**；glb 原点直接放在海床面即可（与游戏 wreck.js 的 group 摆放一致）。
- **构成**（低模三角）：船壳板 12 列板 × 20 格 × 双舷（板缝 0.9% 空隙 + 板厚断面 + 8 处大破洞 + 42% 概率毛边 + 零星缺板，2444）·
  内衬（120）· 龙骨/艏柱/艉柱（124）· **弯曲肋骨 14 根 × 双舷 = 28 根**（断肋/缺肋各几根，1144）· 艉封板 + 3 扇方窗 + 艉灯柱（492）·
  舷缘压顶梁（228）· 主甲板/尾楼 4.95/艉楼 6.0/艏楼 4.5 甲板板条（含 4 个破洞、板块切断、下层层板、横梁、舱壁、舱口格栅，2364）·
  尾楼/艉楼栏杆 + 艉栏（816）· 主桅断桩（桅楼平台 + 横担 + 断口围栏 + 铁箍 + 木刺）+ **倒下的主桅上段**（断口 T → 埋进低舷沙里）+
  搭在倒桅上的横桁（两端垂到沙面）+ 前桅/后桅断桩 + 船首斜桅（1479）· **破帆 4 片**（搭在倒桁上的大破帆、前桅残桁帆条、倒桅断口垂挂、
  舷墙外侧碎帆；破洞按 12×8 粗格裁，高/低模同判别，284）· 缆绳 26 根 + 绳梯横索 14 根（1332）· **锚 + 锚链**（锚环→沙面→船首锚链孔，
  约 40 个椭圆链环，2112）· **火炮 5 门**（高舷 3 个炮门各伸出一门 —— 船壳第 8 列 3 格真的打穿做炮门；尾楼 1 门带炮架；低舷沙面 1 门，1016）·
  **木桶 4 + 箱子 4** + 梯子 + 绞盘（1720）· 藤壶 46 簇 + 高舷垂挂海藻 26 条 + 沙面藻团（804）· 沙面断板/断桅/断肋 14 件（270）。
- **高模**：同一套构建函数的 `D_HI` 密度（船壳 4×3 细分、肋骨 22 段、圆管 14 边、链环 6×10 环、帆 3× 细分…）→ **54,884 三角**，
  再沿法线加 2.2 频率湍流位移（±2 cm，让板面有手作起伏）→ 烘法线。
- **材质（仅高模，供烘焙）**：木料 `mat_wood`（Object 坐标拉伸噪声做木纹条纹 + 大块污渍乘暗 + **按 Object Z 的「水线」青苔带**（0.05–1.9 m）
  + 朝上表面青苔（法线 Z）+ 噪声 bump + 青苔处粗糙度升高）、铁（锈/暗铁 + 金属度 0.3）、帆布（污渍 + 拼缝 Wave + 霉绿斑 + bump）、
  缆绳、藤壶、海藻、玻璃、内舱暗木。
- **烘焙**（Cycles CPU，Selected→Active，cage 0.14 / max_ray 0.5 / margin 18 px，8 samples）：2048² **BaseColor**（2.56 MB）+ **Normal**
  （TANGENT OpenGL +Y，含 bump 与几何起伏，2.03 MB）+ **Roughness**（0.96 MB）+ **AO**（ao_dist 2.6 m，1.94 MB）→
  AO 以 `floor=0.46` 乘进基色（`occ = 0.46 + 0.54·ao`，linear 空间乘、回写 sRGB；填满率 59%，AO 均值 0.52）。`wreck_ao.png` 单独留存。
- **低模**：**16,749 三角 / 34,837 顶点**，1 个材质（doubleSided，BaseColor+Normal+Roughness），`smart_project` UV（66°、margin 0.006，
  占满 0.0044–0.9874，无越界）；法线强度 1.15。**GLB 7.31 MB**（POSITION/NORMAL/TANGENT/TEXCOORD_0，3 张 PNG 内嵌，无 NaN）。
- **预览**（Cycles 48 samples + OIDN，1440×810）：`wreck_preview.png`（3/4 船首·高舷露出侧）与 `wreck_preview_b.png`
  （3/4 船首·低舷：倒桅 + 破帆 + 堆沙）；预览棚 = 程序化沙地 + 5 个堆沙球（盖住埋沙侧）+ 竖向渐变世界 + 4 盏面光，**只用于渲染不入 GLB**。

| 项 | 数值 |
|---|---|
| 高模 / 低模三角 | 54,884 / **16,749**（预算 30k） |
| 低模分部件 | 船壳板 2444 · 肋骨 1144 · 甲板 2364 · 桅/桁 1479 · 缆绳 1332 · 锚+链 2112 · 火炮 1016 · 道具 1720 · 帆 284 · 栏杆 816 · 龙骨/内衬/艉封板/压顶梁/附着物/残骸 2038 |
| 贴图 | 2048² BaseColor / Normal / Roughness / AO（AO 已乘入基色） |
| 烘焙 / 预览 / 整船 | 1.9 s / 2×16.6 s / **54 s** |

## 珊瑚 4 种 + 礁石 2 种

| kind | 中文 | 高模建法 | 高模三角 | 低模三角 | 尺寸 (m) | GLB | 整资产耗时 |
|---|---|---|---|---|---|---|---|
| `staghorn` | 鹿角珊瑚 | **metaball** 枝干链（296 球，球半径=可见半径/0.62，间距 ≤0.55R）→ 转网格 → 法线湍流位移；`decimate` 到 1450 | 33,848 | 1450 | 0.79×1.08×1.02 | 2.16 MB | 6.5 s |
| `brain` | 脑珊瑚 | 132×76 UV 球 → 椭球化 + 下半压扁 + **Voronoi F2−F1 沟槽**（12% 内凹）+ 低频起伏；`decimate` | 19,800 | 1450 | 0.91×0.83×0.52 | 2.53 MB | 6.1 s |
| `seafan` | 海扇 | 平面二叉分枝 83 段（+17 条吻合枝）8 边管 + Subsurf×2 + 细位移；**低模同一骨架 4 边管（半径 0.72×）** | 24,512 | 766 | 1.25×0.08×0.95 | 2.30 MB | 6.0 s |
| `table` | 桌形珊瑚 | 极坐标板 128×30（起伏板面 + 放射脊 + 厚度梯度 + 波浪板缘）+ 22 边茎干；`decimate` | 15,646 | 1449 | 1.26×1.30×0.67 | 2.60 MB | 6.9 s |
| `rock_a` | 礁石 A（圆钝） | icosphere subdiv 6（20,480 三角）+ 低频软湍流 + 细颗粒 + 底面压平；`decimate` | 20,480 | 1450 | 1.35×1.16×0.61 | 2.50 MB | 6.0 s |
| `rock_b` | 礁石 B（嶙峋） | icosphere subdiv 6 + 硬湍流（`hard=True` 棱脊）+ 底压平；`decimate` | 20,480 | 1450 | 1.06×0.97×0.94 | 2.70 MB | 6.4 s |

- 烘焙：1024² BaseColor + Normal + AO（`ao_dist` 0.55 m，cage 0.06 / 海扇 0.035），AO 以 `floor=0.34` 乘进基色；低模材质 doubleSided（基色+法线，1.1× 法线强度）。
- 材质：`mat_gradient` —— Object Z 高度渐变（ColorRamp 多停靠点：基部暗褐 → 中段金/橄榄/紫红 → 梢部浅色）+ 噪声斑驳 + 噪声 bump；
  礁石额外用法线 Z 在朝上表面叠藻类绿斑。
- 产物：`assets/env/<kind>.glb` + `<kind>_{basecolor,normal,ao}.png` + `<kind>_preview.png`（Cycles 32 samples，800×600，沙地 + 深青渐变世界 + 3 面光）。

## 预览页 tools/env_preview.html

```bash
python3 -m http.server 8821 --bind 127.0.0.1            # 仓库根目录
# http://127.0.0.1:8821/tools/env_preview.html                       # 沉船 + 6 个珊瑚/礁石
# http://127.0.0.1:8821/tools/env_preview.html?only=wreck            # 只看沉船
# http://127.0.0.1:8821/tools/env_preview.html?only=staghorn,brain   # 只看指定资产
# http://127.0.0.1:8821/tools/env_preview.html?az=36&el=13&dist=51   # 相机（度/度/米）
# python3 tools/shot.py "http://127.0.0.1:8821/tools/env_preview.html" ../shots2/b4_preview.png --w 1440 --h 900 --wait 8000
```

- 经典脚本 `../lib/three.min.js` + `blender/third_party/GLTFLoader.js`；加载 `assets/env/*.glb`（wreck / staghorn / brain / seafan / table / rock_a / rock_b）。
- 场景：程序化沙地（值噪声 + 沙纹）+ 5 个堆沙球（沉船低舷侧）· 渐变环境贴图（PMREM）· 半球光 + 3 盏方向光 · FogExp2。
- 摆放：沉船原点在 (0,0,0)，与 wreck.js 同姿态（three 坐标 x=船长 +x 船头、y 向上、z=低舷侧）；珊瑚/礁石排在船前低舷沙面（z 8–13），
  **预览放大 1.9–2.1×** 便于查看（真实尺寸 0.8–1.3 m）。
- 右上角面板逐个列三角数 / GLB 字节 / 贴图尺寸（基色·法线·粗糙度）与合计；`window.__env.stats`（models / errors / expect）、
  `__env.ready`、`__env.setView({az,el,dist})`；拖拽环绕 + 滚轮缩放。
- **验证记录 `assets/env/shots/b4_preview.png`**（= `shots2/b4_preview.png`，1440×900，GPU: ANGLE Metal Renderer）：
  7 / 7 资产加载完成，`errors: none`（控制台零报错、零 page error），合计 **24,764 三角**；面板显示 wreck 16,749 · 2048²×3、各珊瑚 766–1,450 · 1024²×2。

## 已知限制（Phase 2）

- 沉船全船共用一张 2048² 图集 → 约 80 px/m（10–40 m 观看距离够用，贴脸特写会糊）；没有按材质拆多套 1024。
- AO 只乘进基色（另存 `wreck_ao.png` / `<kind>_ao.png`），没有作为 glTF occlusionTexture 单独导出；法线为 OpenGL +Y 切线空间（three.js 约定）。
- 帆是**不透明**几何裁片（破洞 = 删格 + 毛边），没有 alpha 裁剪的半透帆；没有布料动态。
- 珊瑚 / 礁石各只有一个 LOD（≤1500 三角）；海扇低模是参数化 4 边管（非 decimate），其余 5 种用 Decimate Collapse。
- 沉船没有碰撞体 / solids 数据导出，游戏内碰撞仍用 wreck.js 的旧数据；`fish.js / main.js / index.html / wreck.js` 一行未改，资产尚未接进游戏（等 Phase 3）。
- 低舷侧的倒桅 / 破帆 / 沙面道具在「高舷 3/4」视角会被船体挡住 —— 预览因此给两个机位（`wreck_preview.png` 高舷 / `wreck_preview_b.png` 低舷）。

---

# Phase 3 · 异形海洋动物（build_exotic.py，bpy 4.2 headless）

> Phase 1 鱼（`build_fish.py`）与 Phase 2 环境不动；本阶段新增 `build_exotic.py`（独立文件，复用 `env_common.py` 的烘焙/导出工具），
> 产物全部进 `assets/fish/`，同时扩展 `tools/gltf_preview.html`（新增 9 个种类 + 异形骨架动画表 + 统一缩放）。
> **依然不改游戏本体（fish.js / main.js / index.html / gltf_loader.js）。**

## 一键重建

```bash
BL=/Users/owl/.hermes/tools/blender/Blender.app/Contents/MacOS/Blender
$BL -b -P tools/blender/build_exotic.py -- all                       # 9 种全量（约 55 s，1024 贴图 + 预览）
$BL -b -P tools/blender/build_exotic.py -- turtle manta jelly        # 指定种类
$BL -b -P tools/blender/build_exotic.py -- all --dry                 # 只打印面数/包围盒/权重分组，不烘焙（<1 s）
$BL -b -P tools/blender/build_exotic.py -- crab --fast --no-preview  # 512 调参
python3 tools/blender/check_glb.py assets/fish/{turtle,manta,...}.glb   # 三角数 / skins / JOINTS_0+WEIGHTS_0 / TANGENT
```

流程与鱼一致：**程序化几何（高/低两套独立密度）→ 程序化材质 → Cycles 烘 1024² BaseColor/Roughness/Normal → 低模 smart UV + 挂烘焙贴图
→ 自定义骨架（建模时按部件写顶点组）→ GLB（skinned）→ Cycles 预览**。差异：

- 几何原语：`ExMB`（每顶点直接带骨骼权重字典）+ `ellipsoid` / `sweep`（变径椭圆截面管，Catmull-Rom 重采样）/ `shell`（闭合薄壳，
  翼/鳍/甲壳：厚度为 0 的边界共享顶点 + 自动缝边）/ `revolve`（水母伞盖带 8 瓣伞缘）。
- 低模**不加 Subsurf**（直接按三角预算设计密度），高模密网格 + Subsurf 1；管端 ngon 封口在 UV 前切三角，保证切线可算、glTF 带 `TANGENT`。
- 烘焙：`env_common.bake_channel`（Selected→Active，cage 0.03 / ray 0.10 / margin 16，8 samples）。
- 材质槽固定 5 个 `body/fin/tail/eye/ring`（每种类语义见源码 `mats_*`）；可透光槽位在低模上换成独立烘焙材质（Alpha + BLEND + 双面）：
  jelly body .45 / fin .60（r2：原 .72/.80 + 普通 alpha 混合叠出深蓝多面体；游戏内 fish.js 另把 jelly 半透明材质改 AdditiveBlending），squid fin .84，seahorse fin .80，shrimp body .98 / fin .94（2026-12 返工：0.87/0.82 太透，游戏内几乎看不见）。
- 骨架：每种类自定义骨名（见下表），顶点组在建模时直接写入（≤2 骨/点，无未加权顶点）；`root` 为整体骨。
- 汇总写 `assets/fish/build_report_exotic.json`（三角数、包围盒、各骨影响顶点数、烘焙耗时、贴图尺寸/字节、GLB 字节）。

## 9 种资产（全部 1024² ×3 贴图内嵌 GLB，头朝 +x，up +z）

| kind | 中文 | 低模三角 | 高模三角 | 骨骼 | 骨名 | 包围盒 x×y×z | GLB | 烘焙 s | 单种总耗时 s |
|---|---|---|---|---|---|---|---|---|---|
| turtle | 绿海龟（心形背甲+头颈+4 鳍+短尾） | 2460 | 21864 | 6 | root, neck, flipper_L/R, hind_L/R | 1.04×0.87×0.24 | 2.56 MB | 3.40 | 7.3 |
| manta | 蝠鲼（宽 2.2×长翼盘+头鳍+鞭尾） | 1352 | 12296 | 9 | root, wing_L1-3, wing_R1-3, tail1, tail2 | 1.12×2.40×0.13 | 1.35 MB | 2.58 | 6.6 |
| stingray | 刺鳐（菱形薄盘+长鞭尾+蓝点） | 1540 | 11104 | 7 | root, wing_L1-2, wing_R1-2, tail1, tail2 | 1.02×1.00×0.09 | 1.26 MB | 2.41 | 5.6 |
| jelly | 水母（半球伞盖+内伞+口腕+16 触手；r2：伞盖 48 段×33 环、浅蓝白、alpha .45/.60） | 4096 | 26648 | 5 | root, tentA-D（4 象限触手） | 0.80×0.79×0.90 | 1.92 MB | 1.73 | 7.2 |
| octopus | 章鱼（外套膜+头+8 腕带吸盘） | 2448 | 27680 | 18 | root, head, arm1_1/2 … arm8_1/2 | 0.89×0.95×0.28 | 2.55 MB | 1.68 | 5.1 |
| squid | 鱿鱼（锥形外套膜+菱形尾鳍+8 腕+2 触腕） | 1828 | 12632 | 7 | root, mantle, fin_L/R, arms, tent_L/R | 1.02×0.41×0.20 | 1.27 MB | 2.29 | 5.5 |
| seahorse | 海马（直立弯曲+管状吻+冠+膨腹+卷尾+背鳍，×1.25 归一） | 1314 | 9148 | 6 | root, head, fin, tail_1-3 | 0.48×0.16×0.96 | 2.24 MB | 3.86 | 7.0 |
| crab | 螃蟹（宽扁甲壳 0.72+前侧齿+双螯+4 对步足+眼柄） | 2120 | 22216 | 5 | root, claw_L/R, leg_L/R | 0.88×1.00×0.25 | 2.15 MB | 2.83 | 6.3 |
| shrimp | 虾（弧形分节体+额剑+长触须+尾扇；返工：体径 ×1.36/1.42、触须 ×1.33、橙粉底+红褐分节纹、alpha body .98/fin .94） | 1790 | 11708 | 5 | root, head, abd_1, abd_2, tailfan | 1.05×0.70×0.33 | 1.37 MB | 1.7 | 5.0 |

（`build_report_exotic.json` 为准；9 种全量 wall-clock ≈ 55 s，CPU 烘焙每通道 0.5–1.3 s。）

## 预览页（tools/gltf_preview.html，已扩展）

```bash
python3 -m http.server 8817 --bind 127.0.0.1       # 仓库根目录
# ?m=turtle,manta,jelly,octopus&cols=2            # 4 种 2×2（= shots2/m2.png）
# ?m=turtle,manta,stingray,jelly,octopus,squid,seahorse,crab,shrimp&cols=3   # 9 种 3×3（= shots2/m2_all9.png）
# ?m=all&cols=6                                    # 13 鱼 + 9 异形 = 22 个（= shots2/m2_all22.png）
# ?m=turtle&bones=1                                # 骨骼叠显（黄线/菱形骨体）
```

- 载入时按骨骼名判定模式：含 `bone_head..tailfin` → `fish`（原 6 骨脊柱链正弦摆尾，行为不变）；否则 `exo` →
  每帧复位 rest 后调用 `EXO_ANIM[kind]`，对指定骨名叠加**绕世界轴**的旋转（x=拍翼/抬螯、y=偏航、z=俯仰/横滚；局部轴由 bind pose 世界四元数反算）
  与必要的骨缩放（水母 `root`、鱿鱼 `mantle` 脉动）。无 SkinnedMesh 的模型按普通 Mesh 渲染（stats 里 `mode:'static'`）。
- 异形预览统一缩放到最大边 ≈ 1.0（仅预览，不改 GLB）；`EXO_VIEW` 给每个种类单独的默认机位（扁平的蝠鲼/刺鳐/螃蟹用近正面 + 高俯角，
  az=0 是正侧面）；`?az= / ?el=` 仍可覆盖。含异形的多模型网格默认 `az=0.62, el=0.36`。
- 控制台：`__gltf.stats.models[i]` 多了 `mode`；`__gltf.pose(i)` 返回 `mode` 与全部骨骼四元数。

## 验证记录（shots2/）

| 文件 | 内容 |
|---|---|
| `m2.png` | `?m=turtle,manta,jelly,octopus&cols=2&spin=0&t=0.3` 1440×900：4 种全部加载，1024² 贴图，errors none |
| `m2_all9.png` | 9 种 3×3，1500×1000：9/9 加载，合计 17,864 三角，errors none |
| `m2_all22.png` | `?m=all&cols=6`：13 fish + 9 exo 全部加载，errors none（旧鱼不受影响） |
| `m2_<kind>.png` | 9 个种类单模型（1100×760，各自 `EXO_VIEW` 机位） |
| `m2_octopus_bones.png` / `m2_manta_bones.png` | `&bones=1` 异形骨架叠显 |
| 动画 A/B（t=0.3 vs t=1.0，像素差 >0.10 占比） | turtle 13.2% · manta 9.3% · stingray 12.9% · jelly 16.1% · octopus 13.3% · squid 6.5% · seahorse 13.6% · crab 15.7% · shrimp 7.0% |

`check_glb.py` 9/9 OK：`skins=1`，每个 primitive 都有 `JOINTS_0/WEIGHTS_0/TANGENT`，贴图 3 张内嵌，`nan=false`。

## 已知限制（Phase 3）

- 骨架是「每个部件刚性/线性混合」而非解剖精确绑定：章鱼每腕 2 节（非 3+）、触手只分 4 象限骨、螃蟹 4 对步足合并为 `leg_L/R` 两根；
  水母伞盖无瓣膜骨，靠 `root` 骨等比缩放模拟脉动（会同时轻微拉伸触手）。
- 低模不加 Subsurf，轮廓由笼子段数决定（蝠鲼 18×11 网格、海马 14 边管）；贴脸特写能看出分段。三角数 1314–2460，离 6000 上限还有余量可加密。
- 程序化材质按部位槽位（body/fin/tail/eye/ring），不做部位间过渡遮罩：海龟头/鳍与颈同色，螃蟹螯/足与甲壳同色（仅靠 x/|y| 阈值染红指尖）。
- 半透明用材质级常量 Alpha（BLEND + 双面），three.js 下多层透明排序可能出现穿插（虾体+尾扇）；未做 alpha 贴图或折射。水母（r2）例外：fish.js 里对 jelly 半透明材质改用 `THREE.AdditiveBlending`（与绘制顺序无关）+ 提高伞盖段数到 48×33 环。
- 眼材质用几何法线朝向来分瞳孔/虹膜（视觉近似，不是独立眼球 UV）；吸盘是单排扁椭球（章鱼每腕 6 个），没有腕间蹼。
- 未导出 glTF 动画（`export_animations=False`）：骨骼动画全部由预览页/游戏侧按骨名驱动；游戏接入（fish.js/index.html）不在本阶段。

---

# h1 返工（锤头鲨 T 型锤头 / 虾）

## 锤头鲨 hammerhead（`build_fish_more.py` extras 新增图元 `beam`）
- 旧版锤头 = 一个压扁椭球（`sphere` scale 0.80/2.90/0.44，长轴沿 y）：顶视两端极点收尖成「菱形」，侧视/3/4 只是一条尖头鱼。
- 新版 `_add_beam`：沿 z 的**横梁** —— nst 个 z 站位（cos 间距，±w 为两端极点）× nar 边 `(x 前后, z 上下)` 椭圆截面；
  `a(s)=a1+(a0-a1)(1-s)^a_pow`、`b(s)=b1+(b0-b1)(1-s)^b_pow`，再乘 `sqrt(1-s^cap)` 把末端收成圆头；可加 `sweep`（端部后掠）/`droop`。
- 参数（低模 tess 0.62 → 7 站位 × 7 边）：`w=0.154, xc=0.450, zc=0.020, a0/a1=0.064/0.031 (a_pow 1.5), b0/b1=0.054/0.044 (b_pow 1.6), cap 4.0, sweep 0.020, droop 0.004`；
  两端眼 `eyeball r=0.022` 在 `(±0.141, 0.436, 0.018)`、眼轴 `(0.24, ±0.95, 0.12)`；保留 `no_body_eye`（无体侧主眼）。
  胸鳍 `dir` 由 `(-0.68, 0.50, -0.42)` 改 `(-0.84, 0.19, -0.42)`：胸鳍展幅 0.49→0.30，横梁成为全鱼最宽处（顶视 T 不被鳍抢宽）。
- 低模实测：`lo_tris 5444`（≤6000）、`lo_verts 2758`、6 骨 0 未加权、glb 2.40 MB（fish_m 1.03 MB）；bbox x [-0.437, 0.495] → L 0.932，
  头宽（含两端眼）0.312 = **0.335 × 体长**（目标 0.30–0.34；横梁本体 0.296）；|y| 剖面：根弦 0.111/厚 0.090 → y0.07 弦 0.074/厚 0.079 → y0.11 弦 0.045/厚 0.057 → 圆头 0.032×0.043（中段厚 ≈0.08、前后略薄）。
- 验收：`shots2/h1_hammerhead.png`（游戏内斜俯 58°）、`shots2/h1_hammerhead_top.png`（游戏内顶视 70°）、`h1_hammerhead_mask.png` / `h1_hammerhead_top_mask.png`
  （同帧「有鱼/无鱼」像素差的游戏内真实轮廓：顶视横梁占屏高 ~10/32 vs 躯干 ~7/32）、`h1_gltf_hammerhead_top.png` / `h1_gltf_hammerhead_oblique.png`；`check_glb.py` OK、`errors none`。

## 虾 shrimp（`build_exotic.py` `geo_shrimp` / `mats_shrimp` / `SPECS['shrimp']['alpha']`）
- 几何：体节半径 `SHRIMP_RW=1.36`（左右）/`SHRIMP_RH=1.42`（上下），腹部脊柱抬高 0.010–0.016；额剑上移到 z 0.124–0.136；触须展开 ×1.33；
  尾扇叶宽 0.038→0.047、长 0.118→0.126；足加长加粗（到 z0−0.131）；眼移到体表 `(±0.060, 0.110)`、r 0.026。
  bbox 1.038×0.527×0.245 → **1.053×0.696×0.325**（宽 ×1.32、高 ×1.33；体径 0.120×0.113 → 0.163×0.160）。
- 体色：橙粉底 (0.84,0.36,0.22)/(0.94,0.52,0.34)、红褐分节条纹 (0.46,0.13,0.08)×0.88、深斑 (0.62,0.20,0.12)×0.6、鳍 (0.86,0.34,0.20)/(0.96,0.56,0.38)；
  basecolor 均值 sRGB (170,129,107) lum 136 → (161,86,58) lum 100。
- Alpha：`body 0.98 / fin 0.94`（原 0.87 / 0.82）。**另外在 `fish.js buildGlbFish` 里**：glb 的 BLEND 材质被 GLTFLoader 设 `depthWrite=false`，
  本场景雾幕等 `renderOrder=1` 的透明层在其后绘制会盖掉不写深度的半透明面（实测 opacity .98 + depthWrite=false 整只看不到；只把 depthWrite 改 true 即完整显示）→
  克隆后 `if (c.transparent && c.opacity >= 0.9) c.depthWrite = true;`（与程序化鱼鳍一致；水母 .72/.80、鱿鱼 .84、海马 .80 不受影响），`min/fish.js` 已重压。
- 验收：`shots2/h1_shrimp.png`（游戏内，轮廓 6597 px、均值 RGB (185,136,90) 实心橙粉；`h1_shrimp_mask.png`）、`h1_gltf_shrimp.png`；`check_glb.py` OK（1790 tris / 5 骨）、`?lite=1` 6567 px 零报错。
- 详情与数值：`shots2/h1_report.txt`。


# u1：锤头鲨 h2（T 头加宽 / 翼形前缘 / 大眼 / 横梁提亮）

- 横梁 `_add_beam` 新增 `bow`：`xc = xc0 - sweep·s² + bow·sin(πs)`（前缘中段前凸成圆滑翼）；参数 `w=0.200, xc=0.452, a0/a1=0.072/0.034, b0/b1=0.058/0.046, sweep=0.016, bow=0.020, droop=0.004, cap=4.0`。
- 两端眼 `eyeball r=0.032`（原 0.022）在 `(0.447, ±0.176, 0.040)`、眼轴 `(0.26, ±0.82, 0.51)`（朝外上）；`seg 12 / rings 7`。
- `make_eye_mat_ext`（monkeypatch `bf.make_eye_mat`，仅 `cfg["eye_axis"]` 存在时走扩展路径）：径向渐变中心/半径/轴改读 `cfg["eye_center"] / cfg["eye_r"] / cfg["eye_axis"]`；`eye_cols = _eye((0.96,0.72,0.16), (1.0,0.90,0.52), (1.0,0.98,0.86))` → 黑瞳 + 金虹膜 + 亮金环。
  `cfg["eye"]` 挪到 `(0.447, 0.300, 0.012)`：体侧无主眼时它只驱动 `make_body_mat` 的眼窝暗圈，旧值 (0.450, 0.024, 0.060) 正好把整条横梁中央压暗。
- 底色 `grad_stops` 0.50/0.74/1.0 → (138,138,128)/(112,110,98)/(92,88,78)；新 feat `box`（`apply_feats_ext`：x/z/|y| 三向矩形羽化染色）：横梁整体 (188,182,162)×0.66、翼尖 |y|∈[0.15,0.30] (228,224,210)×0.60。
- 实测：lo_tris 5500（≤6000）、lo_verts 2786、hi_tris 75136、6 骨、glb 2.47MB、fish_m 1.07MB；bbox x[-0.4371,0.5158] z[-0.1995,0.1994] → **头宽 0.3989 = 0.4186 × 体长 0.9529**（h1 为 0.3352）；|z|>0.16 顶点只在 x 0.422..0.472（横梁 / 眼），鳍尾 prim z ≤0.1542。
- 验收：`shots2/u1_hammerhead_top.png`、`shots2/u1_hammerhead_45.png`（游戏内 960×640）、`shots2/u1_gltf_hammerhead_top.png` / `u1_gltf_hammerhead_45.png`；`check_glb.py` OK（fish + fish_m）；隔离顶视对照旧版亮像素 8.2%→12.9%、横梁 RGB (141,174,158) vs 躯干 (124,146,124)。详见 `shots2/u1_report.txt`。


# r2：高模活石礁石 4 种（build_rocks.py）+ 水母伞盖/透明返工

## build_rocks.py — 珊瑚礁活石 reef_rock_a..d（替换游戏内低模大石）
```bash
$BL -b -P tools/blender/build_rocks.py -- all             # 4 种全量（各 ~8 s）
$BL -b -P tools/blender/build_rocks.py -- reef_rock_b     # 指定种类
$BL -b -P tools/blender/build_rocks.py -- all --dry       # 只建几何 + 俯视高度图/拱洞探针，不烘焙
~/venvs/agent-stack/bin/python tools/make_env_lite.py --kind reef_rock_a reef_rock_b reef_rock_c reef_rock_d   # env_m（512 JPEG）
```
| kind | 形体 | metaball（正+负） | 高模三角 | 低模三角 | 尺寸 宽×高×深 (m) | GLB | env_m | 整资产耗时 |
|---|---|---|---|---|---|---|---|---|
| `reef_rock_a` | 多瓣团块（bommie）：9 瓣 + 4 负元素（前凹/顶碗/侧凹），高 0.60 | 9 + 4 | 30,876 | 2900 | 1.00×0.60×0.81 | 2.43 MB | 0.48 MB | 8.2 s |
| `reef_rock_b` | 海蚀拱：两柱+顶梁+后壁，中部沿 y 贯通拱洞（探针 z 0.22h–0.46h open），高 0.86 | 8 + 4 | 31,900 | 3100 | 1.00×0.86×0.70 | 2.47 MB | 0.51 MB | 7.4 s |
| `reef_rock_c` | 层状台阶：4 层压扁岩板错叠 + 侧翼，高 0.62 | 8 + 4 | 25,740 | 2700 | 1.00×0.62×0.82 | 2.47 MB | 0.48 MB | 7.8 s |
| `reef_rock_d` | 尖峰礁柱：宽基座 + 4 级渐收柱身 + 侧翼，高 1.02 | 9 + 4 | 25,240 | 3000 | 1.00×1.02×0.82 | 2.48 MB | 0.49 MB | 7.9 s |

- 几何：metaball（ELLIPSOID 正元素融合多瓣 + 负元素挖洞/凹槽，res 0.019，可见半轴=0.568×radius×size）→ 转网格 → 沿法线叠 5 层位移：
  ① 大尺度不规则（fractal 0.9/2.1）② 沉积层理台阶（z 向 21/41 频率、噪声扭曲）③ Voronoi 裂缝两级（2.5 / 5.2，F2−F1 沟槽）
  ④ 成片生物侵蚀孔（Voronoi F1 9.5 / 17，低频噪声门控）⑤ 细颗粒湍流（13.0）→ 底部 8.5% 压平进沙面 → xy 居中、max(x,y)=1.0、z 按目标高拉伸 → 底 z=0；
  `decimate`（Collapse, triangulate）到 2700–3100 三角；Smart UV（66°，margin 0.012）。
- 材质（高模 Object 坐标，烘进基色/法线）：高度渐变 沙黄底 (0.55,0.44,0.30) → 暖灰石灰岩 (0.58,0.54,0.43) → 浅色珊瑚钙质顶 (0.84,0.81,0.69)；
  暗水渍斑驳（noise 1.7 × dark）；浅钙/藤壶斑（4.2）；赭石斑（2.6）；**绿藻/苔藓**（法线朝上 × noise 4.2，暗墨绿↔黄绿，green 0.60–0.72）；
  **珊瑚藻紫粉斑**（|n.z|<0.8 侧壁 × noise 3.1，pink 0.62–0.70）；生物侵蚀孔黑点（Voronoi F1 15）+ 暗裂缝（DISTANCE_TO_EDGE 4.4）+ 细颗粒；Noise 高度 → Bump（bstr 0.62 / bdist 0.012）。
- 烘焙：1024² Normal + BaseColor + AO（cage 0.05 / ray 0.25 / 8 samples），AO 以 floor=0.30 乘进基色；低模材质 doubleSided、normal_strength 1.35、rough 0.88；
  GLB 内嵌 2 张 1024² PNG（basecolor+normal），无 roughness 贴图；`assets/env/build_report.json` 记 `reef_rock_a..d` 四条。
- 基色均值 (71–75, 63–68, 46–52)，绿藻像素 1–4.5%、珊瑚藻粉 1–2%（对照旧 rock_a 基色 (69,68,62)、无绿/粉像素）；预览 `<kind>_preview.png`（800×600，Cycles 28 samples）。
- 游戏接入（zones.js）：`ENV_KINDS` 7→11（+reef_rock_a..d）；核心珊瑚礁(4)/珊瑚花园(2)/沉船区(0) 取旧程序化大石（sc≥1.85）排序（大优先、离区心近优先、间距 ≥0.62(r1+r2)），
  同位置放 1 个更大的 glb 活石（宽=旧石直径×1.02，夹 3–8m，桌面 22 个 / 手机 15 个）；旧 InstancedMesh 实例矩阵缩 0 埋到地下 500m（等价 visible=false），
  新礁石范围内的其它旧石一并隐藏；三区剩余未顶替的旧大石缩小到 0.72× 并下沉 0.10·sc；**solids 碰撞、flora.rock、珊瑚锚点完全不变**（rng 只在 glbPlan 之后追加，旧程序化布局逐位不变）。
  新实例 `wrap.position.y = seabedY − box.min.y·sc − 0.05·sc`（压入沙面 5% 尺度）→ 实测包围盒底−沙面 −0.25..−0.56m（桌面 22 个）/ −0.23..−0.52m（手机 15 个），全 ≤ 0。
- env_m：`make_env_lite.py` 新增 4 种（512² JPEG，各 ~0.49 MB）；env_m 目录合计 6.79 MB（< 8 MB 目标）。


### r3 追加 3 种活石（reef_rock_e / f / g，共 7 种）
- `reef_rock_e` 平顶礁台（7+4，2600 三角，1.00×0.50×0.86）、`reef_rock_f` 碎礁堆（9+4，2500 三角，1.00×0.60×0.86）、`reef_rock_g` 海蚀礁柱（11+5，3000 三角，**宽 0.82×高 1.55×深 0.70**，`WIDTH` 表首项用于细高柱体；替换 8 根掩体塔）。
- 命令：`$BL -b -P tools/blender/build_rocks.py -- all`（7 种，约 55 s）或 `-- reef_rock_e reef_rock_f reef_rock_g`；env_m：`~/venvs/agent-stack/bin/python tools/make_env_lite.py --kind reef_rock_e reef_rock_f reef_rock_g`（512 JPEG，14 个共 8.22MB，`EXPECTED_TOTAL_BYTES=8.5MB`）。
- 游戏接入：`zones.js` 用 7 种活石 InstancedMesh 顶替全部旧低模岩石（80 桌面 / 37 手机），env.js 只暴露旧石槽位；详见根 README「r3」节。

## 水母 jelly 返工（“深蓝多面体”）
- 根因：① 低模伞盖 `seg=22` 环 16 段、伞缘 8 瓣浪边（每瓣不到 3 段）→ 轮廓折线化；② 伞盖/口腕 `alphaMode=BLEND` + 双面 + `depthWrite=false`
  → 前后内外层按绘制顺序乱叠发暗；③ 基色偏深蓝 (0.42,0.72,0.90) × 0.72 alpha → 整体“半透明深蓝多面体”。
- 改法：`geo_jelly` 伞盖轮廓 17 控制点 Catmull-Rom 细分到 33 环，低模 seg 22→**48**（8 瓣每瓣 6 段）、高模 32→72；口腕/触手段数与边数略增（8 边 / 6 边，`cr_pts` 9/6 点）；
  内伞核心 16×9；低模 2428→**4096 三角**（≤6000），高模 16960→26648；`alpha` body 0.72→**0.45**、fin 0.80→**0.60**；
  基色改浅蓝白透亮（bell 0.62/0.85/0.97 ↔ 0.84/0.95/1.0，口腕 0.97/0.90/0.99 ↔ 0.88/0.82/0.98，核心腺体 0.97/0.58/0.62 ↔ 1.0/0.80/0.78）；
  `fish.js buildGlbFish`：`if (kind === 'jelly' && c.transparent) { c.blending = THREE.AdditiveBlending; c.depthWrite = false; }`（与绘制顺序无关，透亮；`min/fish.js` 重压）。
- 产物：`assets/fish/jelly.glb` 1.92 MB / `assets/fish_m/jelly.glb` 0.99 MB（512²）、`jelly_preview.png`、`build_report_exotic.json` 的 jelly 条。
## D 组（GP-008）4 种新鱼：swordfish / lantern / humpback / gardeneel（build_fish_more.py 追加配置）

- 做法：不动 `build_fish.py` 本体，只在 `SPECIES_MORE` 追加 4 条 + `ORDER` 末尾追加（`-- all` 会一并重建）；复用 beak 变径管、grad_stops/feat(hstripe/xperiod/spot/dots/box)、maw band、rmid 月牙/水平尾叶（plane=xy）、`no_scales`、`extras`（tube/sphere）。
- 命令：`Blender -b -P tools/blender/build_fish_more.py -- swordfish lantern humpback gardeneel`（1024 贴图 + 预览，每个 ~8–10s）；随后 `python3 tools/make_lite_glb.py --kind ... --quiet`（fish_m 512）与 `python3 tools/make_lite_glb.py --kind ... --size 256 --encode jpeg --out assets/fish_xs --quiet`（fish_xs 256 JPEG）。

| kind | lo 面数 | 高模 | glb bbox (x,y,z) | 关键建模参数 |
|---|---:|---:|---|---|
| swordfish | 4544 | 64640 | 1.378 × 0.503 × 0.293 | `beak {x0 0.42, x1 0.92, r0 0.042, r1 0.008}` → 剑突 0.45 = **0.30L**；H 0.088/W 0.070；背鳍 h 0.25 sweep −0.14；第二背鳍/臀鳍小；尾 `rmid 0.34` R 0.215 span 72；extras 尾柄侧突锥管 ×2；`no_scales`；grad 银白腹→蓝灰背 |
| lantern | 4848 | 61196 | 0.928 × 0.627 × 0.348 | H 0.270/W 0.140 黑扁圆；extras 下颌弯管 (0.35,−0.09)→(0.505,−0.19) + `ring` 球 r 0.038 @ (0.52,−0.18)；`maw {type band, n_up 16, n_lo 15}`；dots 腹侧发光点；`no_scales`；近黑 grad |
| humpback | 3384 | 44800 | 1.010 × 0.376 × 0.677 | H 0.170/W 0.150；胸鳍 len 0.35/wid 0.12/dir (−0.58,0.60,−0.50)；小背鳍 h 0.07；尾 `plane xy rmid 0.62` R 0.235 span 76；feat box 白喉腹 + dots 背结节；`no_scales` |
| gardeneel | 2200 | 24384 | 0.952 × 0.095 × 0.096 | H 0.050/W 0.048；`fins: []`（无鳍，头 +X 横卧）；dots 黑斑（sx 0.06/sz 0.03 r 0.46 keep 0.85）+ box 暖沙头；`no_scales`；maw 无 |

- 产物：`assets/fish/<k>.glb`（1024，2.4/2.5/2.2/1.0 MB）、`fish_m`（512 PNG）与 `fish_xs`（256 JPEG）；`build_report.json` 新增 4 条；`check_glb.py` 4/4 OK（6 joints、skinned、nan=false、≤6000 面、头朝 +X）。
- 游戏侧：`fish.js` SWIM/POSE 追加 4 种（humpback `vertical:1`）、灯笼鱼发光点位置按 glb 归一化坐标（0.467L, −0.197L）；花园鳗在游戏内以 root `rotation.order='ZYX'` 旋转 90° 直立（模型本身仍横卧），详见根 README「gp4」节。
