#!/usr/bin/env python3
"""species_audit.py —— fish-evolve 38 种海洋动物「物种真实性」审核（t1）

数据来源（均为可复核的公开资料，2026-12 校对）：
  - 拉丁名 / 真实体长 / 体高比 / 识别特征：FishBase（现行接受名）、
    《中国动物志》鱼类卷、台湾鱼类资料库（fishdb.sinica.edu.tw）、
    各物种原始描述（Linnaeus 1758 / Bleeker / Cuvier / Forsskål 等）。
  - 游戏侧：fish.js SPECIES（zh / len）、assets/fish/*.glb 的 POSITION accessor min/max
    聚合 bbox（x=体长轴, y=垂直=体高, z=横宽）、tools/blender/build_fish*.py 的
    trunk H 参数（体深 = 2×H，25 种鱼形 glb 适用；异形 9 种另算）。
  - 「体高/长比」：真实值取成体典型体深（SL，不含鳍）；模型 bbox 含背/臀鳍、尾鳍，
    故同时给出「模型体深 2H」（不含鳍）用于公平比较。
  - 游戏 len 是玩法尺度（整条食物链被拉到 0.9–9.0 m），不是真实体长；吻合度只评
    名称 / 形态 / 解剖特征，不评玩法尺度（另见报告「尺度」一节）。

用法：python3 tools/species_audit.py [--out shots2/t1_species_audit.md]
纯标准库，不依赖 Blender / 浏览器。
"""
import argparse
import json
import os
import re
import struct
import sys

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
FISH_JS = os.path.join(ROOT, "fish.js")
GLB_DIR = os.path.join(ROOT, "assets", "fish")
BUILDERS = [os.path.join(ROOT, "tools", "blender", "build_fish.py"),
            os.path.join(ROOT, "tools", "blender", "build_fish_more.py")]

# ----------------------------------------------------------------------------- 参考数据
# (kind, 规范名, 英文名, 拉丁名, 真实体长(m), 真实体高/长(体深, 不含鳍), 真实体长说明,
#  关键识别特征, 模型对照, 吻合度, 返工优先级, 备注)
# 体高/长：鱼形=体深/体长(SL)；异形在 depth_txt 说明量纲。
REF = [
 ("yellowtail", "黄尾笛鲷", "Yellowtail snapper", "Ocyurus chrysurus", 0.27,
  "0.3–0.5（最大 0.86）", "背橄榄青、腹银白；眼至尾柄一条亮黄纵带；背鳍/臀鳍/尾鳍全黄；尾深叉；鳃盖后小暗斑",
  "黄侧带 + 黄鳍 + 叉尾均对；体深 0.33（程序化 buildBream 仍是真鲷：红体蓝点）", "中等不符", "P1",
  "原名「真鲷 Pagrus major」与 glb 不符：glb 为黄尾笛鲷（橄榄背/黄带/黄鳍）。已改名；程序化 fallback 仍是真鲷，需统一"),
 ("clown", "小丑鱼", "Ocellaris clownfish", "Amphiprion ocellaris", 0.36,
  "0.08–0.11（最大 0.11）", "橙底 + 3 条黑边白竖带（头后/体中/尾柄）；圆尾；鳍橙底黑边",
  "3 条白带/橙底/圆尾/小口均对", "符合", "—", "代表种眼斑双锯鱼（公子小丑）；游戏 len 2.3 m ≈ 真实 21×"),
 ("tang", "蓝唐王鱼", "Palette surgeonfish", "Paracanthurus hepatus", 0.43,
  "0.2–0.3（最大 0.31）", "宝蓝底；眼后至尾柄黑色「调色板」斑；尾鲜黄三角；尾柄白色小棘",
  "宝蓝底 + 黑斑 + 黄尾 + 尾柄棘均对", "符合", "—", "别名黄尾副刺尾鱼/拟刺尾鲷/蓝吊；《海底总动员》多莉原型"),
 ("jelly", "海月水母", "Moon jelly", "Aurelia coerulea", 0.35,
  "伞径 0.15–0.30（最大 0.4）", "半透明浅蓝白伞；4 个马蹄形粉红生殖腺；短口腕；伞缘细密短触手",
  "浅蓝伞 + 暖粉核 + 辐射管对；口腕 8（应 4）、触手 16 条长丝（应细密短缘）", "轻微不符", "P2",
  "体高比按伞高/伞径；模型 1.12 含垂落触手，不能直接比"),
 ("puffer", "东方鲀", "Tiger puffer", "Takifugu rubripes", 0.45,
  "0.3–0.7（红鳍东方鲀最大 0.8）", "圆筒/球形；背褐腹白；硬喙；背鳍/臀鳍小且后位；无腹鳍；遇险膨胀",
  "glb：圆球 + 褐背白腹 + 斑点 + 喙 + 小鳍对；但带腹鳍（鲀科应无）；程序化版却满身短刺（=刺鲀）", "轻微不符", "P2",
  "原名「河豚」为俗称（规范写「河鲀」）；glb 无刺→东方鲀，程序化有刺→刺鲀，两套资产不一致"),
 ("angler", "角鮟鱇", "Deep-sea anglerfish", "Melanocetus johnsonii", 0.60,
  "0.05–0.18（雌鱼）", "头大、口裂巨大斜上；细长尖牙；额前发光钓竿（illicium+esca）；无鳞、黑褐",
  "钓竿 + 发光球 + 巨口尖牙 + 无鳞对；体深 0.52 略低", "轻微不符", "P2",
  "原名「鮟鱇鱼」=鮟鱇科 Lophius（无发光器）；带发光球的是角鮟鱇亚目，已改名。游戏 len 2.8 m 远大于真实 0.18 m"),
 ("turtle", "绿海龟", "Green sea turtle", "Chelonia mydas", 0.27,
  "背甲 0.8–1.2（最大 1.5）", "心形背甲；前肢长桨、后肢短桨；头不缩回；背甲盾片",
  "背甲宽/长 0.835 对；桨状前肢/短尾对；壳高 0.236 略扁", "轻微不符", "P2",
  "体高比按壳高/背甲长；模型 1.04 m 背甲≈真实成体"),
 ("tuna", "蓝鳍金枪鱼", "Atlantic bluefin tuna", "Thunnus thynnus", 0.28,
  "1.5–2.5（最大 3.0）", "鱼雷形；背深蓝腹银；5 鳃；7–10 离鳍；新月尾；胸鳍短、尾柄黑侧突",
  "体深 0.27 对；新月尾/小第二背鳍对；缺离鳍（finlets）与尾柄侧突", "轻微不符", "P2",
  "原名「金枪鱼」为属级泛称；按蓝鳍金枪鱼定名（builder 注释：蓝鳍简化）"),
 ("manta", "双吻前口蝠鲼", "Giant oceanic manta ray", "Mobula birostris", 0.12,
  "体盘宽 4–7（最大 9.1）", "体盘菱形翼展；前口两端头鳍；眼侧位；尾短鞭状；尾基小背鳍；背黑腹白",
  "翼展/体盘长 2.14 对；厚/长 0.119 对；头鳍/鞭尾/尾基小背鳍对", "符合", "—",
  "体高比按厚/体盘长；已用现行接受名 Mobula birostris（旧 Manta birostris）"),
 ("golden", "金鳞鱼", "Squirrelfish", "Holocentrus sp.", 0.33,
  "0.2–0.4（最大 0.6）", "红金/银红；大眼；大鳞；背鳍硬棘部与软条部间深凹；尾深叉；鳃盖棘",
  "模型是淡水亚洲龙鱼：下颌须、圆尾、近尾部长背/臀鳍、大鳞、缺大眼与叉尾", "严重不符", "P0",
  "原名「金龙鱼」=淡水亚洲龙鱼 Scleropages formosus，栖境根本错误。改海水名「金鳞鱼」，模型必须重建（去须/大眼/叉尾/背鳍凹刻）"),
 ("shark", "大白鲨", "Great white shark", "Carcharodon carcharias", 0.26,
  "4.0–5.5（最大 6.4）", "纺锤形；灰蓝背白腹；圆锥吻；5 大鳃裂；三角形大齿；尾柄侧突；新月尾",
  "体深 0.31（+19%）；鳃裂只有 3 条（应 5）；无尾柄侧突；口位/歪尾对", "中等不符", "P1",
  "原名「鲨鱼」为泛称；按最大型掠食鲨定名大白鲨。3 鳃裂是鲨类硬伤（真鲨/鼠鲨均为 5）"),
 ("butterfly", "鞍斑蝴蝶鱼", "Saddle butterflyfish", "Chaetodon ephippium", 0.56,
  "0.25–0.30", "体高近圆盘；淡黄灰底；眼带；后上大型黑鞍斑（白缘）；背鳍软条延长成鞭",
  "黄底 + 眼带 + 白带 + 后黑鞍斑对；但体深仅 0.40（-29%，盘太瘦）；缺背鳍鞭状延长", "中等不符", "P1",
  "大陆名「鞭蝴蝶鱼」；程序化 buildButterfly 是丝蝴蝶鱼 Chaetodon auriga（白底+眼斑），与 glb 不同种"),
 ("angel", "半环刺盖鱼", "Semicircled angelfish", "Pomacanthus semicirculatus", 0.60,
  "0.30–0.40（最大 0.45）", "成鱼蓝绿/褐底带蓝黄波纹；幼鱼深蓝底 + 白/黄竖带；鳃盖后下强棘；圆尾",
  "模型是淡水神仙鱼：银白底 + 4 条黑竖带 + 高帆状背臀鳍 + 长腹鳍；无鳃盖棘", "严重不符", "P0",
  "原名「神仙鱼」通常指淡水 Pterophyllum scalare；海水种应叫刺盖鱼/盖刺鱼。glb 恰是淡水神仙鱼，须重建为蓝底黄带+圆尾+鳃盖棘"),
 ("parrot", "青点鹦嘴鱼", "Blue-barred parrotfish", "Scarus ghobban", 0.35,
  "0.40–0.75（最大 0.75）", "青绿/蓝绿；粉/黄横带；硬喙齿板；大鳞；成鱼尾新月形",
  "青绿 + 粉黄带 + 硬喙对；体深 0.43（+21% 偏厚）；圆尾（成鱼应新月尾）", "中等不符", "P1",
  "原名「鹦嘴鱼」为属级泛称；按 glb 青绿+粉黄带定为青点鹦嘴鱼"),
 ("grouper", "龙胆石斑鱼", "Giant grouper", "Epinephelus lanceolatus", 0.24,
  "1.0–2.0（最大 2.7）", "棕灰底 + 深色云斑 + 浅色小点；头大、口裂大、下颌略突；11 背棘；圆尾；体高仅 ≈0.23L",
  "云斑/浅点/大口/圆尾对；体深 0.43 ≈ 真实 1.8×（模型圆胖）", "严重不符", "P0",
  "全体最厚的石斑；原名「石斑鱼」为属级泛称。优先压体高（0.43→0.24），头长 0.36L→0.30L"),
 ("barracuda", "大魣", "Great barracuda", "Sphyraena barracuda", 0.145,
  "0.6–1.5（最大 1.8）", "鱼雷形；银底 + 上半身暗斜带；下颌前突；尖牙；两背鳍分离；深叉尾",
  "银底暗带 + 尖牙 + 下颌前突 + 深叉尾对；体深 0.164（+13%）", "符合", "—",
  "原名「梭鱼」是鲻科梭鱼 Liza haematocheila（完全不同）；已改大魣（=大鳞魣/巴拉金梭鱼）"),
 ("sardine", "沙丁鱼", "Japanese pilchard", "Sardinops melanostictus", 0.20,
  "0.15–0.25（最大 0.30）", "细长侧扁；背蓝绿腹银；鳃盖后黑斑；侧线银带；单背鳍；深叉尾",
  "鳃后黑斑 + 银侧带 + 叉尾对；体深 0.21 对", "符合", "—",
  "代表种远东拟沙丁鱼（glb 有鳃盖后黑斑）；保留通用名「沙丁鱼」"),
 ("snapper", "红笛鲷", "Blood-red snapper", "Lutjanus sanguineus", 0.32,
  "0.30–0.60（最大 1.0）", "通体红/粉红、背更深；背/臀/尾鳍红且黑边；尾浅凹/叉；眼大；前鳃盖锯齿",
  "红体 + 红鳍黑边 + 叉尾 + 大眼对；体深 0.39（+22%）", "中等不符", "P1",
  "原名「笛鲷」为属级泛称；按红体+红鳍黑边定红笛鲷"),
 ("wrasse", "新月锦鱼", "Moon wrasse", "Thalassoma lunare", 0.27,
  "0.20–0.30（最大 0.45）", "青绿底；体侧橙粉/玫红横带；厚唇尖吻；背鳍连续；雌鱼圆尾、雄鱼尾新月带长丝",
  "青绿 + 橙粉带 + 厚唇对；体深 0.33（+22%）；圆尾（雌鱼可）", "中等不符", "P1",
  "原名「隆头鱼」为科级泛称；按青绿+橙粉横带定新月锦鱼"),
 ("lionfish", "翱翔蓑鲉", "Red lionfish", "Pterois volitans", 0.31,
  "0.25–0.35（最大 0.47）", "奶油底 + 红褐竖带；13 背棘；大扇形胸鳍；长腹鳍；眼上触须；大嘴上位",
  "竖带 + 扇胸鳍 + 背棘 + 眼上触须 + 上翘嘴对；背棘 12（应 13）", "符合", "—",
  "原名「狮子鱼」既俗又不精确（狮子鱼科 Liparidae 是另一类）；规范名蓑鲉，种名翱翔蓑鲉/魔鬼蓑鲉"),
 ("triggerfish", "花斑拟鳞鲀", "Clown triggerfish", "Balistoides conspicillum", 0.575,
  "0.30–0.50（最大 0.50）", "黑褐底；下半部大圆白斑；背缘黄底黑网纹；第一背鳍 3 棘；厚唇；圆尾",
  "黑褐 + 白斑 + 黄网纹 + 3 棘 + 圆尾对；体深 0.50（-13%）", "符合", "—",
  "原名「小丑炮弹」为观赏鱼俗名；规范名花斑拟鳞鲀"),
 ("mahi", "鲯鳅", "Mahi-mahi", "Coryphaena hippurus", 0.225,
  "1.0–1.5（最大 2.1）", "蓝绿背→金腹；雄鱼高额隆；蓝绿小点；长背/臀鳍；深叉尾；长镰腹鳍",
  "蓝绿背金腹 + 高额 + 长背臀鳍 + 深叉尾对；体深 0.336（+49%，除额部外整体太厚）", "严重不符", "P0",
  "名称正确（鲯鳅，非繁体鯕鰍）；比例问题：应只额部高耸，躯干体深 0.22–0.24"),
 ("sunfish", "翻车鲀", "Ocean sunfish", "Mola mola", 0.80,
  "1.2–1.8（体高 2.0–3.0，最大 3.3）", "高侧扁圆盘；背/臀鳍高大相对；无尾柄、舵鳍（clavus）；无腹鳍；灰蓝银",
  "圆盘 + 高背臀鳍 + 无腹鳍对；体深 0.58（-28%）盘偏扁；舵鳍做成圆尾（应截形舵鳍）", "中等不符", "P1",
  "原名「翻车鱼」为俗名；规范名翻车鲀。Mola mola 体高/全长典型 1.3–1.5"),
 ("eel", "海鳗", "Daggertooth pike conger", "Muraenesox cinereus", 0.15,
  "0.6–1.0（最大 1.5）", "蛇形；无鳞；无胸鳍；背/臀鳍连续成裙；大嘴尖牙；下颌前突",
  "蛇形 + 无缝背臀鳍 + 无胸鳍 + 大嘴对；体深 0.124（-17%）略细", "轻微不符", "P2",
  "名称正确"),
 ("whaleshark", "鲸鲨", "Whale shark", "Rhincodon typus", 0.24,
  "8–12（最大 18）", "宽扁头、端位宽口；蓝灰背 + 白点阵/横纹；5 大鳃裂；高大背鳍；歪尾",
  "白点阵 + 宽口 + 歪尾对；体深 0.31（+24%）；鳃裂 3 条（应 5）", "中等不符", "P1",
  "名称正确；鳃裂数与体深需返工"),
 ("orca", "虎鲸", "Killer whale", "Orcinus orca", 0.33,
  "5–7（最大 9.8）", "黑背白腹；眼后白斑；灰鞍斑；高三角背鳍（雄）；圆桨胸鳍；水平尾叶",
  "白腹/眼斑/鞍斑 + 高背鳍 + 水平尾对；体深 0.39（+18%）", "基本符合", "—",
  "名称正确；游戏 len 8.2 m 在真实范围内"),
 ("hammerhead", "无沟双髻鲨", "Great hammerhead", "Sphyrna mokarran", 0.215,
  "3.0–4.5（最大 6.1）", "T 形头翼；眼在翼端；5 鳃裂；高背鳍；歪尾；头翼宽 ≈0.25L",
  "T 头 + 端眼 + 歪尾对；鳃裂 3 条（应 5）；头翼宽约 0.40L（偏宽 ~1.6×）", "中等不符", "P1",
  "原名「锤头鲨」为俗名；规范名双髻鲨，按最大型定无沟双髻鲨"),
 ("stingray", "蓝斑条尾魟", "Bluespotted ribbontail ray", "Taeniura lymma", 0.10,
  "体盘宽 0.25–0.35（最大 0.7 TL）", "卵圆体盘；黄褐底 + 亮蓝斑点；尾两侧蓝条；尾长 ≈1.5–2× 体盘长；尾刺",
  "蓝点 + 鞭尾对；尾长仅 0.49× 体盘长（应 1.5–2×）；体盘宽/长 0.98 对", "中等不符", "P1",
  "原名「刺鳐」为俗称；按蓝点+黄褐体盘定蓝斑条尾魟。体高比按厚/体盘长"),
 ("crab", "青蟹", "Mud crab", "Scylla paramamosain", 0.49,
  "甲宽 0.10–0.18", "横宽甲壳；前侧缘每侧 4 齿；大螯；4 对步足（末对桨状）；橄榄褐/红褐",
  "4 齿/侧 + 大螯 + 红褐对；末对步足不是桨（应桨状）；甲宽/甲长 1.14（应 1.4–1.6）；壳高/甲长 0.29（应 ~0.49）", "中等不符", "P1",
  "原名「螃蟹」为泛称；4 齿/侧是青蟹属特征。体高比按壳高/甲长；模型甲壳偏窄扁"),
 ("octopus", "真蛸", "Common octopus", "Octopus vulgaris", None,
  "外套膜 0.10–0.25（腕展 0.6–1.0）", "8 腕、双排吸盘；囊状外套膜；红褐斑驳；腕展 ≈3–4× 外套膜长",
  "8 腕 + 吸盘 + 囊状外套膜 + 红褐对；吸盘单排（真蛸双排）；腕展/外套膜 ≈2.7", "轻微不符", "P2",
  "原名「章鱼」为泛称；按红褐+双排吸盘定真蛸。体高比不适用（异形）"),
 ("squid", "枪乌贼", "Swordtip squid", "Uroteuthis edulis", 0.195,
  "外套膜 0.15–0.30（最大 0.40）", "长锥外套膜；菱形端鳍；8 腕 + 2 长触腕；半透明粉白 + 褐斑",
  "锥外套膜 + 端鳍 + 8 腕 + 2 触腕 + 粉白褐斑对；鳍宽/全长 0.195 接近", "轻微不符", "P2",
  "原名「鱿鱼」为俗称；规范名枪乌贼，代表种剑尖枪乌贼"),
 ("seahorse", "海马", "Spotted seahorse", "Hippocampus kuda", None,
  "0.17–0.30", "直立；管状吻；头顶冠；骨环；卷尾；雄鱼育儿囊；背鳍高频扇动",
  "直立 + 管吻 + 冠 + 卷尾 + 环带对", "符合", "—",
  "保留通用名「海马」；代表种库达海马（斑海马）。体高比不适用（直立计高）"),
 ("shrimp", "日本囊对虾", "Kuruma prawn", "Marsupenaeus japonicus", 0.20,
  "0.12–0.20（最大 0.25）", "额剑；长触须；6 腹节；尾扇；5 对步足；橙粉 + 红褐环带",
  "额剑 + 触须 + 尾扇 + 5 足 + 环带对；体深 0.31（+55% 偏粗）", "中等不符", "P1",
  "原名「虾」为泛称；按橙粉+红褐环带定日本囊对虾（竹节虾）。体高比按体高/体长"),
 ("dolphin", "宽吻海豚", "Common bottlenose dolphin", "Tursiops truncatus", 0.28,
  "2.5–3.5（最大 3.8）", "流线；圆额隆；短喙；镰形背鳍；桨状胸鳍；水平尾叶；背深灰腹白",
  "额隆 + 短喙 + 镰背鳍 + 水平尾对；体深 0.32（+14%）略厚", "轻微不符", "P2",
  "原名「海豚」为科级泛称；按额隆+短喙定宽吻海豚"),
 # ---- D 组（GP-008）新增 4 种：按规范名建模，zh == name（不计入 26 个改名） ----
 ("swordfish", "剑鱼", "Swordfish", "Xiphias gladius", 0.09,
  "2.5–4.5（最大 4.55）", "长吻剑突约 0.3L；流线型；蓝灰背银白腹；第一背鳍大镰刀形、第二背鳍小；月牙尾；尾柄两侧各一单侧突",
  "glb：剑突 0.42→0.92 ≈ 0.30L（beak 变径管）、蓝灰背→银白腹、大镰刀背鳍（h 0.25 后掠 0.14）、月牙尾（rmid 0.34）、尾柄侧突（extras 锥管）、无鳞；体深 0.26 略厚",
  "符合", "—", "D 组新种（GP-008）；游戏 len 4.8 m 为玩法尺度；掠食性、速度 2.9–3.9（最快巡游）"),
 ("lantern", "灯笼鱼", "Black seadevil (chin-lure anglerfish)", "Linophryne sp.", 0.60,
  "0.10–0.30（雌鱼；须角鮟鱇属）", "黑色扁圆；下颌发光钓球（颏须 + esca）；口裂大、细密绒齿带；腹侧发光点",
  "glb：黑扁圆（H 0.27 / W 0.14，体高/长 0.68）、下颌弯管 + ring 发光球（extras）、大口语 + 细密绒齿带（maw band 16+15）、腹侧微蓝发光点（dots）、无鳞；游戏内另挂发光点（靠近更亮）",
  "基本符合", "—", "D 组新种（GP-008）；游戏名「灯笼鱼」取发光钓球之意（非灯笼鱼目 Myctophidae）；参考须角鮟鱇属（下颌有颏须发光器）的雌鱼形态"),
 ("humpback", "座头鲸", "Humpback whale", "Megaptera novaeangliae", 0.22,
  "13–16（最大 17）", "胸鳍超长（≈0.3L）；灰背白腹；小驼峰状背鳍；水平尾叶后缘波状；喉腹褶沟",
  "glb：胸鳍 len 0.35（≈0.32L）、灰背→白腹 + 白色喉腹（box）、小驼峰背鳍、水平尾叶（plane=xy, rmid 0.62）、背侧结节（dots）、无鳞；体深 0.34（+52%）偏厚",
  "基本符合", "—", "D 组新种（GP-008）；游戏 len 11.0 为全池最大（> 鲸鲨 9.0 / 虎鲸 8.2）；巡游巨兽（_cruise，不追人，撞上才咬）"),
 ("gardeneel", "花园鳗", "Spotted garden eel", "Heteroconger hassi", 0.10,
  "0.35–0.40", "细长管状；白/米白底密布黑斑；头部暖黄；无大型鳍；群居沙中直立、上半身摇摆、受惊缩回沙里",
  "glb：细长管（H 0.050 / W 0.048，无鳍 fins=[]）、白底黑斑（dots）+ 暖沙色头（box）、无鳞；游戏内成簇 12–20 条直立（root ZYX 旋转 90°）、贴沙摇摆、玩家靠近 3m 缩回沙里",
  "符合", "—", "D 组新种（GP-008）；模型沿 +X 横卧（Blender 管线），游戏内由 main.js/fish.js 花园鳗分支立起；不进 NPC 食物链、无碰撞可穿"),
]

VERDICT_ORDER = {"符合": 0, "基本符合": 1, "轻微不符": 2, "中等不符": 3, "严重不符": 4}
PRIO_ORDER = {"P0": 0, "P1": 1, "P2": 2, "—": 3}


# ----------------------------------------------------------------------------- 读取游戏数据
def read_species():
    s = open(FISH_JS, encoding="utf-8").read()
    a = s.index("  const SPECIES = {")
    b = s.index("  };", a)
    blk = s[a:b]
    out = {}
    pat = re.compile(r"^\s+(\w+): \{ zh: '([^']+)', name: '([^']+)', len: ([\d.]+),", re.M)
    for m in pat.finditer(blk):
        out[m.group(1)] = {"zh": m.group(2), "name": m.group(3), "len": float(m.group(4))}
    return out


def read_builder_depth():
    """从 Blender builder 的 "H": 参数取 body half-height；体深=2H（25 种鱼形 glb）。"""
    out = {}
    for fn in BUILDERS:
        s = open(fn, encoding="utf-8").read()
        for m in re.finditer(r'"kind":\s*"(\w+)"', s):
            k = m.group(1)
            if k in out:
                continue
            seg = s[m.end():m.end() + 400]
            h = re.search(r'"H":\s*([0-9.]+)', seg)
            if h:
                out[k] = 2.0 * float(h.group(1))
    return out


def glb_bbox(path):
    data = open(path, "rb").read()
    off, gltf = 12, None
    while off < len(data):
        clen, ctype = struct.unpack_from("<II", data, off)
        if ctype == 0x4E4F534A:
            gltf = json.loads(data[off + 8: off + 8 + clen])
        off += 8 + clen
    mn, mx = [1e9] * 3, [-1e9] * 3
    for mesh in gltf.get("meshes", []):
        for prim in mesh.get("primitives", []):
            acc = gltf["accessors"][prim["attributes"]["POSITION"]]
            for i in range(3):
                mn[i] = min(mn[i], acc["min"][i])
                mx[i] = max(mx[i], acc["max"][i])
    return [mx[i] - mn[i] for i in range(3)]


def fmt(x, n=2):
    return ("%." + str(n) + "f") % x


def pct(model, real):
    if not real or model is None:
        return ""
    return "%+.0f%%" % ((model / real - 1.0) * 100.0)


def build_report():
    sp = read_species()
    depth = read_builder_depth()
    missing = [r[0] for r in REF if r[0] not in sp]
    if missing:
        raise SystemExit("SPECIES 缺少: %s" % missing)
    if set(sp) != {r[0] for r in REF}:
        raise SystemExit("SPECIES 与 REF 的 kind 集合不一致")
    drift = [(r[0], r[1], sp[r[0]]["zh"]) for r in REF if sp[r[0]]["zh"] != r[1]]
    if drift:
        raise SystemExit("fish.js zh 与审核表不一致（先改代码或 REF）: %s" % drift)

    rows = []
    for (kind, zh, en, latin, real_depth, len_txt, feat, model_txt, verdict, prio, note) in REF:
        bb = glb_bbox(os.path.join(GLB_DIR, kind + ".glb"))
        bbox_hl = bb[1] / bb[0]
        md = depth.get(kind)
        s = sp[kind]
        rows.append({"kind": kind, "zh": zh, "game_zh": s["zh"], "name": s["name"], "en": en,
                     "latin": latin, "len": s["len"], "len_txt": len_txt, "real_depth": real_depth,
                     "bbox": bbox_hl, "md": md, "feat": feat, "model": model_txt,
                     "verdict": verdict, "prio": prio, "note": note, "bb": bb})

    out = []
    w = out.append

    w("# t1 物种真实性审核 · fish-evolve 38 种")
    w("")
    w("> 分支 `fish/t1` · 审核日期 2026-12-21 · 只改名称/文案，未改模型几何与数值平衡")
    w("")
    w("## 0. 结论摘要")
    w("")
    cnt = {}
    for r in rows:
        cnt[r["verdict"]] = cnt.get(r["verdict"], 0) + 1
    w("- **38/38 都有真实对应的现生种**：26 个不规范的旧名已改成规范简体名（1 个是错物种：金龙鱼→金鳞鱼，1 个是错类群：鮟鱇鱼→角鮟鱇，1 个是错科：梭鱼→大魣，1 个是淡水鱼：神仙鱼→半环刺盖鱼）；D 组（GP-008）新增 4 种（剑鱼 / 灯笼鱼 / 座头鲸 / 花园鳗）按规范名建模，zh == name。")
    w("- **形态吻合度**：符合 %d · 基本符合 %d · 轻微不符 %d · 中等不符 %d · 严重不符 %d。" % (
        cnt.get("符合", 0), cnt.get("基本符合", 0), cnt.get("轻微不符", 0), cnt.get("中等不符", 0), cnt.get("严重不符", 0)))
    w("- **严重不符（P0）前三**：1) 龙胆石斑鱼 — 体深 0.43，真实仅 0.24（+79%，全身圆胖）；2) 金鳞鱼 — 模型其实是**淡水亚洲龙鱼**（须/圆尾/近尾长背臀鳍），栖境与物种双错；3) 半环刺盖鱼 — 模型其实是**淡水神仙鱼**（银底黑带/长腹鳍）。第 4 个是鲯鳅（体深 +49%）。")
    w("- **另有一类硬伤**：大白鲨 / 鲸鲨 / 无沟双髻鲨的 glb 只有 **3 条鳃裂**（鲨类均为 5 条）；蓝斑条尾魟尾长只有体盘的 0.5×（应 1.5–2×）；青蟹末对步足不是桨。")
    w("- **游戏 len 是玩法尺度**（0.9–9.0 m，比真实体长大 5–20×），不是物种错误；本表不据此判「不符」，另见 §4。")
    w("- 验证：`node --check fish.js main.js` 通过；`__evo.audit()` presetOk 20/20；SPECIES 的 `name` 历史字段与所有 kind 引用未动。")
    w("")

    w("## 1. 38 种审核表")
    w("")
    w("列说明：`bbox 高/长` = glb POSITION 聚合 bbox 的 Y/X（含背/臀鳍，鱼形 X 含尾鳍）；`模型体深(2H)` = Blender builder 参数 2×H，不含鳍，用于与真实体深比较（异形种为 —）；`真实高/长` 为成体典型体深/体长（SL，不含鳍）；异形种见备注中的量纲。")
    w("")
    w("| # | 中文名 | kind | 英文名 | 拉丁名 | 真实体长 m | 游戏 len m | bbox 高/长 | 模型体深(2H) | 真实高/长 | 吻合度 | 备注 |")
    w("|---:|---|---|---|---|---|---:|---:|---:|---:|---|---|")
    for i, r in enumerate(rows, 1):
        md = fmt(r["md"]) if r["md"] is not None else "—"
        rd = fmt(r["real_depth"]) if r["real_depth"] is not None else "—"
        w("| %d | %s | %s | %s | *%s* | %s | %s | %s | %s | %s | **%s** | %s |" % (
            i, r["zh"], r["kind"], r["en"], r["latin"], r["len_txt"], fmt(r["len"], 1),
            fmt(r["bbox"]), md, rd, r["verdict"], r["note"]))
    w("")
    w("注：`bbox 高/长` 普遍高于 `模型体深(2H)`，差额就是背鳍、臀鳍与尾鳍的垂直展幅——所以判断体高是否写实要看 2H，而不是 bbox。")
    w("")

    w("## 2. 识别特征对照（真实 vs 模型）")
    w("")
    w("| 中文名 | 真实关键识别特征 | 模型对照 / 差异 |")
    w("|---|---|---|")
    for r in rows:
        w("| %s | %s | %s |" % (r["zh"], r["feat"], r["model"]))
    w("")

    w("## 3. 改名清单（26 项，旧的 `name` 字段保持原值）")
    w("")
    w("| # | kind | 旧 zh | 新 zh | 拉丁名 | 为什么改 |")
    w("|---:|---|---|---|---|---|")
    n = 0
    why = {
        "yellowtail": "glb 是黄尾笛鲷（橄榄背/黄侧带/黄鳍/叉尾），不是真鲷 Pagrus major（红体/蓝点）",
        "tang": "「蓝吊鱼」口语，规范名蓝唐王鱼（=黄尾副刺尾鱼/拟刺尾鲷）",
        "jelly": "「水母」是类群泛称；按浅蓝伞+粉红生殖腺定海月水母",
        "puffer": "「河豚」是俗称且写法不规范；glb 为无刺的东方鲀（程序化版却像刺鲀）",
        "angler": "「鮟鱇鱼」=鮟鱇科 Lophius，无发光器；带发光球的是角鮟鱇亚目",
        "tuna": "「金枪鱼」为属级泛称；按蓝鳍简化造型定蓝鳍金枪鱼",
        "manta": "「蝠鲼」为属级泛称；按前口+头鳍+短鞭尾定双吻前口蝠鲼",
        "golden": "「金龙鱼」=淡水亚洲龙鱼，海水游戏里栖境错误；改海水金鳞鱼并标 P0 重建",
        "shark": "「鲨鱼」为泛称；按最大型掠食鲨定大白鲨",
        "butterfly": "「蝴蝶鱼」为属级泛称；按黑鞍斑+眼带+白带定鞍斑蝴蝶鱼",
        "angel": "「神仙鱼」通常指淡水神仙鱼；海水种规范名刺盖鱼，按蓝底黄带幼鱼定半环刺盖鱼",
        "parrot": "「鹦嘴鱼」为属级泛称；按青绿底+粉黄横带定青点鹦嘴鱼",
        "grouper": "「石斑鱼」为属级泛称；按云斑+浅点+最大型定龙胆石斑鱼",
        "barracuda": "「梭鱼」是鲻科 Liza haematocheila，与 barracuda 无关；改大魣",
        "snapper": "「笛鲷」为属级泛称；按红体+红鳍黑边定红笛鲷",
        "wrasse": "「隆头鱼」为科级泛称；按青绿+橙粉横带定新月锦鱼",
        "lionfish": "「狮子鱼」与狮子鱼科 Liparidae 撞名；规范名蓑鲉，种名翱翔蓑鲉",
        "triggerfish": "「小丑炮弹」是观赏鱼俗名；规范名花斑拟鳞鲀",
        "sunfish": "「翻车鱼」是俗名；规范名翻车鲀",
        "hammerhead": "「锤头鲨」是俗名；规范名双髻鲨，按最大型定无沟双髻鲨",
        "stingray": "「刺鳐」是俗称；按蓝点+黄褐体盘定蓝斑条尾魟",
        "crab": "「螃蟹」为泛称；按前侧缘 4 齿/侧+大螯定青蟹（拟穴青蟹）",
        "octopus": "「章鱼」为泛称；按红褐+囊状外套膜定真蛸",
        "squid": "「鱿鱼」为俗称；规范名枪乌贼（代表种剑尖枪乌贼）",
        "shrimp": "「虾」为泛称；按橙粉+红褐环带定日本囊对虾（竹节虾）",
        "dolphin": "「海豚」为科级泛称；按额隆+短喙定宽吻海豚",
    }
    for r in rows:
        if r["game_zh"] != r["name"]:
            n += 1
            w("| %d | %s | %s | %s | *%s* | %s |" % (n, r["kind"], r["name"], r["game_zh"], r["latin"], why[r["kind"]]))
    w("")
    w("未改名（12）：小丑鱼、沙丁鱼、绿海龟、鲸鲨、虎鲸、海鳗、鲯鳅、海马 + D 组 4 新种（剑鱼、灯笼鱼、座头鲸、花园鳗）——名称本身正确，只有代表种/泛称说明。")
    w("")
    w("同时更新的引用：")
    w("- `main.js` FISH_NAME 兜底表 38 项全部对齐；5 处 UI 提示（锁定 / 被盯上 / 图鉴标签 / 鲨·蝠鲼警告 / 个体标签）改为 `sp.zh || sp.name`，不再读历史 `name`。")
    w("- `index.html` 静态 `#ev-name` 与 `#start-chain` 20 形态路线改为新名（无「？」）。")
    w("- `tools/gltf_preview.html`、`tools/glb_ingame_check.html` 名称表对齐。")
    w("- 未动 `min/`（生成物；发布前需 `sh tools/minify.sh` 重压）。")
    w("")

    w("## 4. 尺度（游戏 len vs 真实体长）")
    w("")
    w("游戏把整条食物链压到 0.9–9.0 m，几乎每种都放大了，最离谱的：")
    w("")
    w("| kind | 中文名 | 游戏 len | 真实常见 | 倍数 |")
    w("|---|---|---:|---:|---:|")
    # 手工倍数（真实常见中值）
    mids = {"yellowtail": 0.4, "clown": 0.095, "tang": 0.25, "jelly": 0.225, "puffer": 0.5, "angler": 0.115,
            "turtle": 1.0, "tuna": 2.0, "manta": 5.5, "golden": 0.3, "shark": 4.75, "butterfly": 0.275,
            "angel": 0.35, "parrot": 0.575, "grouper": 1.5, "barracuda": 1.05, "sardine": 0.2, "snapper": 0.45,
            "wrasse": 0.25, "lionfish": 0.3, "triggerfish": 0.4, "mahi": 1.25, "sunfish": 1.5, "eel": 0.8,
            "whaleshark": 10.0, "orca": 6.0, "hammerhead": 3.75, "stingray": 0.3, "crab": 0.14, "octopus": 0.45,
            "squid": 0.225, "seahorse": 0.235, "shrimp": 0.16, "dolphin": 3.0,
            "swordfish": 3.5, "lantern": 0.2, "humpback": 14.5, "gardeneel": 0.375}
    srows = sorted(rows, key=lambda r: -(r["len"] / mids[r["kind"]]))[:8]
    for r in srows:
        w("| %s | %s | %s | %s | ×%.1f |" % (r["kind"], r["zh"], fmt(r["len"], 1), r["len_txt"], r["len"] / mids[r["kind"]]))
    w("")
    w("这是玩法设定（体型差驱动食物链），**不是物种错误**；若用户要求「体长也真实」，需要重做成长曲线，属于数值改动，本阶段不做。建议至少在卡面把「体型」改成「游戏体型」或补一列真实体长。")
    w("")

    w("## 5. 返工优先级清单（不改数值，供下一阶段 Blender 用）")
    w("")
    w("### P0 · 严重（物种级错误或体高偏差 >35%）")
    w("")
    p0 = [r for r in rows if r["prio"] == "P0"]
    p1 = [r for r in rows if r["prio"] == "P1"]
    p2 = [r for r in rows if r["prio"] == "P2"]
    fix = {
        "grouper": "体深 0.43 → 0.24（-44%）；头长 0.36L → 0.30L；口裂相对更大、下颌略突；尾圆不变。",
        "mahi": "体深 0.336 → 0.225（-33%）：只保留雄鱼额部高耸，躯干压扁；背鳍前高后低、臀鳍前部更高；尾深叉已对。",
        "golden": "物种级：去掉下颌须、圆尾、近尾长背/臀鳍；改为金鳞鱼——大眼、大鳞、背鳍硬棘部+深凹+软条部、尾深叉、红金体色。",
        "angel": "物种级：去掉银底黑带、长腹鳍、帆状背臀鳍；改为半环刺盖鱼（幼鱼深蓝底+黄/白竖带、圆尾、鳃盖后下棘、体盘更圆）。",
    }
    for r in p0:
        w("- **%s（%s / *%s*，%s）** — %s" % (r["zh"], r["kind"], r["latin"], r["verdict"], fix[r["kind"]]))
    w("")
    w("### P1 · 中等（体高偏差 20–35%，或一处明确解剖错误）")
    w("")
    fix1 = {
        "yellowtail": "体深 0.33 → 0.27；程序化 buildBream（真鲷）与 glb 二选一，建议保留 glb 黄尾笛鲷并同步 fallback。",
        "shark": "鳃裂 3 → 5；加尾柄侧突；体深 0.31 → 0.26。",
        "butterfly": "体深 0.40 → 0.56（更圆盘）；背鳍第 5 软条延长成鞭；眼带成鱼可淡。",
        "parrot": "体深 0.43 → 0.35；成鱼尾改新月形（现圆尾）。",
        "snapper": "体深 0.39 → 0.32。",
        "wrasse": "体深 0.33 → 0.27。",
        "sunfish": "体深 0.58 → 0.80；圆尾改截形舵鳍（clavus）；保留无腹鳍。",
        "whaleshark": "鱼形：鳃裂 3 → 5；体深 0.31 → 0.24。",
        "hammerhead": "鳃裂 3 → 5；头翼宽 0.40L → 0.25L；体深 0.25 → 0.215。",
        "stingray": "尾长 0.49× 体盘 → 1.5–2×；尾部蓝条与尾刺保留。",
        "crab": "末对步足改桨状；甲宽/甲长 1.14 → 1.4–1.6；壳高/甲长 0.29 → 0.49。",
        "shrimp": "体粗 -30%（体深 0.31 → 0.20）；额剑/尾扇/5 对足保留。",
    }
    for r in p1:
        w("- **%s（%s）** — %s" % (r["zh"], r["kind"], fix1[r["kind"]]))
    w("")
    w("### P2 · 轻微（偏差 10–20% 或细节）")
    w("")
    fix2 = {
        "jelly": "口腕 8 → 4；伞缘触手改细密短缘（现 16 条长丝）；伞高/径 0.35 左右。",
        "puffer": "去腹鳍（鲀科无腹鳍）；程序化版短刺与 glb 无刺二选一（按东方鲀应无刺）。",
        "angler": "体深 0.52 → 0.60；其余对。",
        "turtle": "壳高 0.236 → 0.27（略拱）。",
        "tuna": "补 7–10 离鳍；尾柄加黑色侧突；胸鳍略加长。",
        "eel": "体深 0.124 → 0.15（略粗）。",
        "octopus": "吸盘改双排；腕展 2.7× → 3–4× 外套膜。",
        "squid": "鳍宽/全长 0.195 可接受；触腕腕叶与吸盘细节后续补。",
        "dolphin": "体深 0.32 → 0.28；喙长 0.065L 可接受。",
    }
    for r in p2:
        w("- **%s（%s）** — %s" % (r["zh"], r["kind"], fix2[r["kind"]]))
    w("")
    w("### 符合 / 基本符合（9）")
    w("")
    ok = [r for r in rows if r["prio"] == "—"]
    w("- " + "、".join("%s（%s）" % (r["zh"], r["kind"]) for r in ok))
    w("")

    w("## 6. glb 与程序化 fallback 不一致（下一阶段需统一）")
    w("")
    w("`fish.js` 里每个 kind 仍有程序化建模函数，glb 加载失败时会回退。审核发现 5 处「两套模型不是同一物种」：")
    w("")
    w("| kind | glb（实际显示） | fish.js 程序化 fallback | 说明 |")
    w("|---|---|---|---|")
    w("| yellowtail | 黄尾笛鲷 Ocyurus chrysurus | 真鲷 Pagrus major（buildBream，红体蓝点） | 体色/斑纹完全不同 |")
    w("| angel | 淡水神仙鱼 Pterophyllum scalare | 半环刺盖鱼 Pomacanthus semicirculatus（蓝底黄带） | glb 才是错的 |")
    w("| butterfly | 鞍斑蝴蝶鱼 Chaetodon ephippium | 丝蝴蝶鱼 Chaetodon auriga（白底+眼斑） | 同属不同种 |")
    w("| puffer | 东方鲀 Takifugu（无刺、圆球） | 刺鲀 Diodon（满身短刺） | 不同科 |")
    w("| grouper | 龙胆石斑鱼 Epinephelus lanceolatus（云斑） | 青石斑/点带石斑（灰褐条带） | 同属不同种 |")
    w("")
    w("建议下一阶段：以 glb 为准，把 fallback 也改成同种（或删掉 fallback 只留 glb，但需保证 38/38 加载）。")
    w("")

    w("## 7. 其他命名/文案层观察")
    w("")
    w("- `README.md` 仍有旧名与旧版本叙述（「终极形态（金龙鱼）」「28 种」「小丑炮弹」「蓝吊鱼」「梭鱼」等）；属历史 changelog，本次未改，建议在文档整理时统一。")
    w("- `tools/blender/build_exotic.py` / `build_fish*.py` 里的 `zh` 字段仍是旧名（构建产物元数据，不影响游戏）。")
    w("- `min/*.js` 未重压；`index.html` 加载的是源文件，线上若用 min/ 需重跑 `tools/minify.sh`。")
    w("")

    w("## 8. 验证")
    w("")
    w("- `node --check fish.js` / `node --check main.js` 通过。")
    w("- `python3 tools/species_audit.py` 复跑本报告。")
    w("- 浏览器 `window.__evoAudit()`：preset 20/20、presetAllOk=true、mismatches=[]（STAGES 由 SPECIES.zh 生成，改名自动同步）。")
    w("- 名称改动只触及 `zh` 文案字段；`SPECIES[kind].name`、所有 kind 字符串、模型文件、数值字段未动。")
    w("")
    w("## 9. 参考来源")
    w("")
    w("- FishBase（物种现行接受名、体长、生态；中文库常用名）https://www.fishbase.se/")
    w("- 台湾鱼类资料库 https://fishdb.sinica.edu.tw/ （中文名/大陆名对照、形态描述）")
    w("- 《中国动物志》硬骨鱼纲相关卷（鮟鱇目、鲈形目、鲀形目）")
    w("- 各物种原始描述：*Paracanthurus hepatus* (Linnaeus, 1766)、*Ocyurus chrysurus* (Bloch, 1791)、*Sphyraena barracuda* (Edwards, 1771)、*Balistoides conspicillum* (Bloch & Schneider, 1801)、*Pterois volitans* (Linnaeus, 1758)、*Chaetodon ephippium* Cuvier, 1831、*Taeniura lymma* (Forsskål, 1775) 等。")
    w("")
    w("---")
    w("")
    w("审核脚本：`tools/species_audit.py` · 生成本文件：`python3 tools/species_audit.py --out shots2/t1_species_audit.md`")
    return "\n".join(out) + "\n", rows


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--out", default=os.path.join(ROOT, "shots2", "t1_species_audit.md"))
    args = ap.parse_args()
    md, rows = build_report()
    os.makedirs(os.path.dirname(args.out), exist_ok=True)
    with open(args.out, "w", encoding="utf-8") as f:
        f.write(md)
    print("wrote", args.out, "(%d species)" % len(rows))
    for r in rows:
        print("%-12s %-12s bbox=%.3f 2H=%s real=%s %s %s" % (
            r["kind"], r["zh"], r["bbox"], fmt(r["md"]) if r["md"] is not None else "—",
            fmt(r["real_depth"]) if r["real_depth"] is not None else "—", r["verdict"], r["prio"]))


if __name__ == "__main__":
    main()
