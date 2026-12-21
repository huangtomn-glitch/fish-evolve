#!/usr/bin/env python3
"""make_env_lite.py —— 生成手机用的精简版环境 GLB（assets/env_m/<kind>.glb），纯标准库 + Pillow。

复用 tools/make_lite_glb.py 的 GLB 解析/紧凑重排/写出（read_glb / write_glb / rebuild_bin / _view_bytes）：
只动内嵌贴图 —— 用 LANCZOS 缩到目标尺寸（wreck 2048→1024，6 种珊瑚/礁石 + 7 种高模活石 reef_rock_a..g 1024→512）后重新编码为 JPEG
（glTF 核心支持的 image/jpeg；gltf_loader.js 走 Blob + mimeType 解码，与 PNG 同一路径），
几何 / 材质 / accessors / 骨骼 / 非贴图 bufferView 字节完全不变，只更新 bufferViews 的 offset/length、
images[].mimeType 和 buffers[0].byteLength。输出到 assets/env_m/<kind>.glb。

为什么用 JPEG 而不是 PNG：同尺寸下 PNG 重编码后 wreck 1024² 三张共 ~2.5MB、珊瑚 512² 共 ~4.5MB，
加上几何（wreck 1.77MB + 珊瑚 ~0.55MB）总计 9.25MB，压不进 <8MB 目标；JPEG（法线 4:4:4 q90，
basecolor/roughness 4:2:0 q88）总计约 ~5MB，贴图尺寸不变、观感在 390px 手机屏上足够；
加入 4 种高模活石（每个 ~0.30MB）后 env_m 合计 ~6.0MB；r3 再加 e/f/g 3 种（每个 ~0.48MB）后 ~8.25MB，< 8.5MB。
（`--encode png` 可退回全 PNG 输出，仅作对照，不满足 <8MB。）

用法（仓库根目录或任意目录均可）:
  ~/venvs/agent-stack/bin/python tools/make_env_lite.py                # 生成全部 11 个并校验
  ~/venvs/agent-stack/bin/python tools/make_env_lite.py --kind wreck
  ~/venvs/agent-stack/bin/python tools/make_env_lite.py --kind reef_rock_a reef_rock_b reef_rock_c reef_rock_d
  ~/venvs/agent-stack/bin/python tools/make_env_lite.py --check        # 只校验已有 env_m 输出

每次生成后自动校验：JSON 除贴图 bufferView 的 offset/length、images[].mimeType、buffers[0].byteLength 外
与原版完全一致；非贴图 bufferView 字节 sha256 一致；每张贴图可完整解码且尺寸 == 目标、编码与 mimeType 一致；
输出比原版小；全 14 个 < 8.5MB。校验通过才原子替换。
"""
import argparse
import copy
import hashlib
import io
import os
import sys
from pathlib import Path

from PIL import Image

HERE = Path(__file__).resolve().parent
if str(HERE) not in sys.path:
    sys.path.insert(0, str(HERE))

from make_lite_glb import read_glb, write_glb, rebuild_bin, _view_bytes, GlbError, _pad4  # noqa: E402

REPO_ROOT = HERE.parent
SIZES = {
    "wreck": 1024,
    "staghorn": 512, "brain": 512, "seafan": 512, "table": 512, "rock_a": 512, "rock_b": 512,
    "reef_rock_a": 512, "reef_rock_b": 512, "reef_rock_c": 512, "reef_rock_d": 512,
    "reef_rock_e": 512, "reef_rock_f": 512, "reef_rock_g": 512,
}
KINDS = ["wreck", "staghorn", "brain", "seafan", "table", "rock_a", "rock_b",
         "reef_rock_a", "reef_rock_b", "reef_rock_c", "reef_rock_d",
         "reef_rock_e", "reef_rock_f", "reef_rock_g"]
EXPECTED_TOTAL_BYTES = 8_500_000     # r3：14 个 glb（+e/f/g 三种活石 ~1.45MB）→ 上限 8.5MB
ALIGN = 4
_LANCZOS = Image.Resampling.LANCZOS
MIME = {"jpeg": "image/jpeg", "png": "image/png"}
PIL_FMT = {"jpeg": "JPEG", "png": "PNG"}


def image_view_map(gltf):
    """{bufferView 索引: [image 索引, ...]}；要求所有 image 内嵌在 bufferView 里。"""
    bvs = gltf.get("bufferViews", [])
    m = {}
    for idx, im in enumerate(gltf.get("images", [])):
        if "bufferView" not in im:
            raise GlbError(f"images[{idx}] 没有 bufferView（不支持外部 uri 贴图）")
        bvi = im["bufferView"]
        if not isinstance(bvi, int) or not (0 <= bvi < len(bvs)):
            raise GlbError(f"images[{idx}].bufferView={bvi!r} 越界")
        m.setdefault(bvi, []).append(idx)
    return m


def encode_image(blob, size, is_normal, encode, quality):
    """解码原贴图 → LANCZOS 缩到 size×size → 按 encode 重编码。返回 (new_bytes, src_size)。"""
    with Image.open(io.BytesIO(blob)) as im0:
        im0.load()
        src_size = im0.size
        im = im0.convert("RGBA") if "A" in im0.getbands() and encode == "png" else im0.convert("RGB")
        if im.size != (size, size):
            im = im.resize((size, size), _LANCZOS)
    buf = io.BytesIO()
    if encode == "jpeg":
        q = quality if quality else (90 if is_normal else 88)
        sub = 0 if is_normal else 2          # 法线 4:4:4 保精度；颜色/粗糙度 4:2:0
        im.convert("RGB").save(buf, format="JPEG", quality=q, subsampling=sub, optimize=True)
    else:
        im.save(buf, format="PNG", optimize=True, compress_level=9)
    return buf.getvalue(), src_size


def _normalized(gltf, image_bvis, strip_mime):
    c = copy.deepcopy(gltf)
    for i, bv in enumerate(c.get("bufferViews", [])):
        bv.pop("byteOffset", None)
        if i in image_bvis:
            bv["byteLength"] = "*"
    if strip_mime:
        for im in c.get("images", []):
            im.pop("mimeType", None)
    if c.get("buffers"):
        c["buffers"][0]["byteLength"] = "*"
    return c


def verify(src, dst, size, encode="jpeg"):
    src, dst = Path(src), Path(dst)
    sg, sbin, sraw = read_glb(src)
    dg, dbin, draw = read_glb(dst)
    errs = []
    smap, dmap = image_view_map(sg), image_view_map(dg)
    n_src, n_dst = len(sg.get("images", [])), len(dg.get("images", []))
    if n_dst != n_src:
        errs.append(f"images 数 {n_dst} != 原版 {n_src}")
    if sorted(smap) != sorted(dmap):
        errs.append(f"贴图 bufferView 索引不一致: {sorted(dmap)} vs 原版 {sorted(smap)}")
    if len(dg.get("bufferViews", [])) != len(sg.get("bufferViews", [])):
        errs.append("bufferViews 数量与原版不同")
    # 1) JSON：除贴图 bv offset/length、mimeType、buffers[0].byteLength 外必须完全一致
    ns, nd = _normalized(sg, smap, True), _normalized(dg, dmap, True)
    if ns != nd:
        diff_keys = [k for k in sorted(set(ns) | set(nd)) if ns.get(k) != nd.get(k)]
        errs.append(f"非贴图 JSON 字段与原版不同: {diff_keys or 'bufferViews'}")
    # 2) buffer / alignment
    if len(dg.get("buffers", [])) != 1:
        errs.append(f"buffers 数 {len(dg.get('buffers', []))} != 1")
    else:
        if dg["buffers"][0].get("byteLength") != len(dbin):
            errs.append(f"buffers[0].byteLength={dg['buffers'][0].get('byteLength')} != BIN 长度 {len(dbin)}")
        if len(dbin) % ALIGN:
            errs.append(f"BIN 长度 {len(dbin)} 未按 {ALIGN} 字节对齐")
    if len(draw) >= len(sraw):
        errs.append(f"输出未变小: {len(draw)} >= {len(sraw)}")
    for i, dbv in enumerate(dg.get("bufferViews", [])):
        if dbv.get("byteOffset", 0) % ALIGN:
            errs.append(f"bufferViews[{i}].byteOffset 未按 {ALIGN} 字节对齐")
    # 3) 非贴图 bufferView 数据逐字节一致
    for i in range(min(len(sg.get("bufferViews", [])), len(dg.get("bufferViews", [])))):
        if i in smap:
            continue
        try:
            sd = _view_bytes(sg, sbin, i, "src")
            dd = _view_bytes(dg, dbin, i, "dst")
        except GlbError as exc:
            errs.append(str(exc)); continue
        if len(sd) != len(dd) or hashlib.sha256(sd).digest() != hashlib.sha256(dd).digest():
            errs.append(f"bufferView[{i}] 数据与原版不一致")
    # 4) 贴图：mimeType / 编码 / 尺寸 / 变小
    img_stats = []
    for bvi in sorted(dmap):
        label = f"bufferViews[{bvi}]"
        try:
            blob = _view_bytes(dg, dbin, bvi, "dst")
            sblob = _view_bytes(sg, sbin, bvi, "src")
        except GlbError as exc:
            errs.append(str(exc)); continue
        idx0 = dmap[bvi][0]
        im_def = dg["images"][idx0]
        name = im_def.get("name", f"image{idx0}")
        if im_def.get("mimeType") != MIME[encode]:
            errs.append(f"{name}: mimeType {im_def.get('mimeType')!r} != {MIME[encode]!r}")
        dst_size = None
        try:
            with Image.open(io.BytesIO(blob)) as im:
                im.load()
                if im.format != PIL_FMT[encode]:
                    errs.append(f"{name}: 编码 {im.format} != {PIL_FMT[encode]}")
                dst_size = im.size
                if im.size != (size, size):
                    errs.append(f"{name}: 尺寸 {im.size[0]}x{im.size[1]} != {size}x{size}")
        except Exception as exc:
            errs.append(f"{name}: 贴图解码失败: {exc}")
        with Image.open(io.BytesIO(sblob)) as sim:
            sim.load(); src_size = sim.size
        img_stats.append({"name": name, "src_size": src_size, "dst_size": dst_size or (0, 0),
                          "src_bytes": len(sblob), "dst_bytes": len(blob)})
        if dst_size and len(blob) >= len(sblob) and src_size != dst_size:
            errs.append(f"{name}: 贴图未变小 {len(sblob)} -> {len(blob)}")
    if errs:
        raise GlbError(f"校验失败 {dst.name}: " + "; ".join(errs))
    return {"file": dst.name, "src_bytes": len(sraw), "dst_bytes": len(draw), "images": img_stats}


def make_one(src, dst, size, encode="jpeg", quality=0):
    src, dst = Path(src), Path(dst)
    gltf, bin_bytes, _ = read_glb(src)
    mapping = image_view_map(gltf)
    if not mapping:
        raise GlbError(f"{src.name}: 没有内嵌贴图")
    replacements = {}
    for bvi in sorted(mapping):
        blob = _view_bytes(gltf, bin_bytes, bvi, src.name)
        idx0 = mapping[bvi][0]
        name = gltf["images"][idx0].get("name", "")
        is_normal = ("normal" in name.lower()) or any(
            gltf.get("materials", [])[mi].get("normalTexture", {}).get("index") == ti
            for mi in range(len(gltf.get("materials", [])))
            for ti, tx in enumerate(gltf.get("textures", [])) if tx.get("source") == idx0)
        new, _src_size = encode_image(blob, size, is_normal, encode, quality)
        replacements[bvi] = new
        for ii in mapping[bvi]:
            gltf["images"][ii]["mimeType"] = MIME[encode]
    new_bin = rebuild_bin(gltf, bin_bytes, replacements)
    dst.parent.mkdir(parents=True, exist_ok=True)
    tmp = dst.with_name(dst.name + ".tmp")
    try:
        write_glb(tmp, gltf, new_bin)
        stats = verify(src, tmp, size, encode)
    except BaseException:
        tmp.unlink(missing_ok=True)
        raise
    os.replace(tmp, dst)
    stats["file"] = dst.name
    return stats


def _mb(n):
    return f"{n / 1_000_000:.2f} MB"


def main(argv=None):
    ap = argparse.ArgumentParser(description="把 assets/env/*.glb 的内嵌贴图按种类缩到 1024/512 生成 assets/env_m/*.glb（几何等完全不变），并校验。")
    ap.add_argument("--kind", nargs="+", metavar="KIND", help="只处理指定种类（默认全部 7 个）")
    ap.add_argument("--check", action="store_true", help="只校验 src -> env_m 的已有输出，不写文件")
    ap.add_argument("--encode", choices=["jpeg", "png"], default="jpeg", help="贴图编码，默认 jpeg（png 仅对照，9MB+ 超目标）")
    ap.add_argument("--quality", type=int, default=0, help="JPEG 质量（0=按种类自动：法线 90 4:4:4，其余 88 4:2:0）")
    ap.add_argument("--src", default=str(REPO_ROOT / "assets" / "env"))
    ap.add_argument("--out", default=str(REPO_ROOT / "assets" / "env_m"))
    a = ap.parse_args(argv)
    src_dir, out_dir = Path(a.src), Path(a.out)
    kinds = a.kind or KINDS
    stats_list, failures = [], 0
    for kind in kinds:
        size = SIZES.get(kind, 512)
        sp, dp = src_dir / (kind + ".glb"), out_dir / (kind + ".glb")
        if not sp.is_file():
            print(f"FAIL {sp}: 不存在"); failures += 1; continue
        try:
            if a.check:
                st = verify(sp, dp, size, a.encode)
            else:
                st = make_one(sp, dp, size, a.encode, a.quality)
        except (GlbError, OSError) as exc:
            failures += 1
            print(f"FAIL {sp.name}: {exc}")
            continue
        stats_list.append(st)
        imgs = st["images"]
        tex = ", ".join(f"{im['src_size'][0]}->{im['dst_size'][0]}({im['dst_bytes'] // 1024}K)" for im in imgs)
        saved = 100.0 * (1.0 - st["dst_bytes"] / st["src_bytes"])
        print(f"OK  {sp.name:<14} {_mb(st['src_bytes']):>9} -> {_mb(st['dst_bytes']):>9}  -{saved:4.1f}%  images={len(imgs)} [{tex}]  {a.encode} {size}²")
    if stats_list:
        ts = sum(s["src_bytes"] for s in stats_list)
        td = sum(s["dst_bytes"] for s in stats_list)
        print(f"\n合计 {len(stats_list)} 个: {_mb(ts)} -> {_mb(td)}  (-{100.0 * (1.0 - td / ts):.1f}%)")
        all_out = sum(f.stat().st_size for f in sorted(out_dir.glob("*.glb")))
        flag = "" if all_out < EXPECTED_TOTAL_BYTES else "  ⚠ 超目标"
        print(f"env_m 目录 .glb 总大小: {_mb(all_out)}（目标 < {_mb(EXPECTED_TOTAL_BYTES)}）{flag}")
        if len(stats_list) == len(KINDS) and all_out >= EXPECTED_TOTAL_BYTES and not a.check:
            print(f"FAIL 总大小 {_mb(all_out)} >= {_mb(EXPECTED_TOTAL_BYTES)}", file=sys.stderr)
            return 1
    if failures:
        print(f"\n{failures}/{len(kinds)} 个失败", file=sys.stderr)
        return 1
    if a.check:
        print(f"校验通过：{len(stats_list)} 个")
    return 0


if __name__ == "__main__":
    sys.exit(main())
