#!/usr/bin/env python3
"""make_lite_glb.py —— 生成手机用的精简版鱼 GLB（纯标准库 + Pillow，不需要 Blender）。

只动内嵌贴图：把 images[].bufferView 里的 PNG 用 LANCZOS 缩到 --size（默认 512×512）重新编码为 PNG
（或 --encode jpeg：按贴图名 法线 4:4:4 q90 / basecolor q86 / roughness q84，用于 256 手机超精简 fish_xs）；
其余（几何 / 骨骼 / 蒙皮 / 材质 / accessors / 非贴图 bufferView 的字节）完全不变，只是把 BIN 重新紧凑拼接、
更新 bufferViews 的 byteOffset/byteLength 和 buffers[0].byteLength。输出到 assets/fish_m/<kind>.glb。

用法（仓库根目录或任意目录均可）:
  ~/venvs/agent-stack/bin/python tools/make_lite_glb.py --all
  ~/venvs/agent-stack/bin/python tools/make_lite_glb.py --kind clown tuna
  ~/venvs/agent-stack/bin/python tools/make_lite_glb.py --all --size 256 --encode jpeg --out assets/fish_xs
  ~/venvs/agent-stack/bin/python tools/make_lite_glb.py --check --all      # 只校验已有 fish_m 输出，不写文件
  ~/venvs/agent-stack/bin/python tools/make_lite_glb.py --check --all --size 256 --encode jpeg --out assets/fish_xs

每次生成后都会自动校验（JSON 与原版除贴图 offset/length 外完全一致、非贴图 bufferView 字节 sha256 一致、
buffers[0].byteLength == BIN 长度、images 数 == 3、每张贴图解码后恰好 size×size、输出比原版小），
校验通过才原子替换到目标路径。
"""
import argparse
import copy
import hashlib
import io
import json
import os
import struct
import sys
from pathlib import Path

from PIL import Image

JSON_CHUNK_TYPE = 0x4E4F534A  # "JSON"
BIN_CHUNK_TYPE = 0x004E4942   # "BIN\0"
GLB_MAGIC = b"glTF"
ALIGN = 4
EXPECTED_IMAGES = 3  # 每条鱼：basecolor / normal / roughness
PNG_MAGIC = b"\x89PNG\r\n\x1a\n"
JPEG_MAGIC = b"\xff\xd8\xff"
MIME = {"png": "image/png", "jpeg": "image/jpeg"}
PIL_FMT = {"png": "PNG", "jpeg": "JPEG"}
REPO_ROOT = Path(__file__).resolve().parent.parent

_LANCZOS = Image.Resampling.LANCZOS  # Pillow >= 9.1


class GlbError(ValueError):
    pass


def _pad4(n):
    return (-n) % ALIGN


def read_glb(path):
    """严格解析 GLB，返回 (gltf_dict, bin_bytes, raw_file_bytes)。"""
    data = Path(path).read_bytes()
    if len(data) < 20:
        raise GlbError(f"{path}: 文件太小 ({len(data)} B)，不是合法 GLB")
    magic, version, total = struct.unpack_from("<4sII", data, 0)
    if magic != GLB_MAGIC:
        raise GlbError(f"{path}: magic={magic!r}，不是 GLB")
    if version != 2:
        raise GlbError(f"{path}: glTF 容器版本 {version} != 2")
    if total != len(data):
        raise GlbError(f"{path}: 头部 total={total} != 实际文件长度 {len(data)}")
    off = 12
    gltf = None
    bin_chunk = None
    while off < total:
        if off + 8 > total:
            raise GlbError(f"{path}: chunk 头越界 @ {off}")
        clen, ctype = struct.unpack_from("<II", data, off)
        if off + 8 + clen > total:
            raise GlbError(f"{path}: chunk 长度 {clen} 越界 @ {off}")
        payload = data[off + 8: off + 8 + clen]
        if ctype == JSON_CHUNK_TYPE:
            if gltf is not None:
                raise GlbError(f"{path}: 出现多个 JSON chunk")
            try:
                gltf = json.loads(payload.rstrip(b" \t\r\n\x00").decode("utf-8"))
            except (UnicodeDecodeError, json.JSONDecodeError) as exc:
                raise GlbError(f"{path}: JSON chunk 非法: {exc}") from exc
        elif ctype == BIN_CHUNK_TYPE:
            if bin_chunk is not None:
                raise GlbError(f"{path}: 出现多个 BIN chunk")
            bin_chunk = payload
        # 其它未知 chunk 按规范跳过
        off += 8 + clen
    if off != total:
        raise GlbError(f"{path}: chunk 布局与 total 不一致")
    if gltf is None:
        raise GlbError(f"{path}: 缺少 JSON chunk")
    return gltf, (bin_chunk if bin_chunk is not None else b""), data


def write_glb(path, gltf, bin_bytes):
    """把 gltf + BIN 写成 GLB（JSON 用空格补齐到 4 字节，BIN 用 0 补齐到 4 字节）。"""
    js = json.dumps(gltf, ensure_ascii=False, separators=(",", ":")).encode("utf-8")
    js += b" " * _pad4(len(js))
    bin_padded = bytes(bin_bytes) + b"\x00" * _pad4(len(bin_bytes))
    total = 12 + 8 + len(js) + 8 + len(bin_padded)
    out = bytearray(struct.pack("<4sII", GLB_MAGIC, 2, total))
    out += struct.pack("<II", len(js), JSON_CHUNK_TYPE) + js
    out += struct.pack("<II", len(bin_padded), BIN_CHUNK_TYPE) + bin_padded
    Path(path).write_bytes(bytes(out))


def image_view_map(gltf, encode="png"):
    """返回 {bufferView 索引: [image 索引, ...]}；要求所有 image 都内嵌在 bufferView 里且编码符合 encode。"""
    images = gltf.get("images", [])
    bvs = gltf.get("bufferViews", [])
    want = MIME[encode]
    mapping = {}
    for idx, im in enumerate(images):
        if "bufferView" not in im:
            raise GlbError(f"images[{idx}] 没有 bufferView（外部 uri 贴图不支持）")
        if im.get("mimeType") != want:
            raise GlbError(f"images[{idx}] mimeType={im.get('mimeType')!r}，期望 {want!r}")
        bvi = im["bufferView"]
        if not isinstance(bvi, int) or not (0 <= bvi < len(bvs)):
            raise GlbError(f"images[{idx}].bufferView={bvi!r} 越界")
        mapping.setdefault(bvi, []).append(idx)
    return mapping


def _view_bytes(gltf, bin_bytes, bvi, tag):
    bv = gltf["bufferViews"][bvi]
    if bv.get("buffer", 0) != 0:
        raise GlbError(f"{tag}: bufferViews[{bvi}] 引用了非 0 号 buffer")
    start = bv.get("byteOffset", 0)
    length = bv["byteLength"]
    if start < 0 or length < 0 or start + length > len(bin_bytes):
        raise GlbError(f"{tag}: bufferViews[{bvi}] 范围 [{start}, {start + length}) 超出 BIN 长度 {len(bin_bytes)}")
    return bin_bytes[start:start + length]


def shrink_image(img_bytes, size, encode="png", quality=0, is_normal=False):
    """把内嵌贴图缩到 size×size（LANCZOS）并按 encode 重编码；PNG 且已经恰好 size×size 的保持原字节。

    JPEG 质量：--quality 0 → 法线 90（4:4:4），其余 86（4:2:0）；显式 --quality 对所有贴图生效。
    """
    try:
        with Image.open(io.BytesIO(img_bytes)) as im:
            im.load()
            orig_size = im.size
            if orig_size == (size, size) and encode == "png":
                return img_bytes, orig_size
            resized = im if orig_size == (size, size) else im.resize((size, size), _LANCZOS)
    except Exception as exc:  # PIL 的各种解码错误统一包一层
        raise GlbError(f"贴图解码失败: {exc}") from exc
    buf = io.BytesIO()
    if encode == "jpeg":
        q = quality if quality else (90 if is_normal else 86)
        resized.convert("RGB").save(buf, format="JPEG", quality=q, subsampling=(0 if is_normal else 2), optimize=True)
    else:
        resized.save(buf, format="PNG", optimize=True, compress_level=9)
    return buf.getvalue(), orig_size


def shrink_png(png_bytes, size):
    """兼容旧调用：PNG 缩到 size×size。"""
    return shrink_image(png_bytes, size, "png")


def rebuild_bin(gltf, bin_bytes, replacements):
    """按原 byteOffset 顺序把所有 bufferView 紧凑重排（4 字节对齐），贴图替换为 replacements[bvi]。

    原地更新 gltf 里每个 bufferView 的 byteOffset/byteLength 和 buffers[0].byteLength，返回新的 BIN。
    """
    bvs = gltf.get("bufferViews", [])
    bufs = gltf.get("buffers", [])
    if len(bufs) != 1:
        raise GlbError(f"只支持单 buffer 的 GLB，实际 buffers={len(bufs)}")
    order = sorted(range(len(bvs)), key=lambda i: (bvs[i].get("byteOffset", 0), i))
    out = bytearray()
    for i in order:
        bv = bvs[i]
        if bv.get("buffer", 0) != 0:
            raise GlbError(f"bufferViews[{i}] 引用了非 0 号 buffer")
        if i in replacements:
            payload = replacements[i]
            bv["byteLength"] = len(payload)
        else:
            payload = _view_bytes(gltf, bin_bytes, i, "rebuild")
        out.extend(b"\x00" * _pad4(len(out)))
        bv["byteOffset"] = len(out)
        out.extend(payload)
    out.extend(b"\x00" * _pad4(len(out)))
    bufs[0]["byteLength"] = len(out)
    return bytes(out)


def _normalized(gltf, image_bvis):
    """用于比对：BIN 紧凑重排后所有 bufferView 的 byteOffset 都会变，故统一抹掉；
    只有贴图 bufferView 的 byteLength 允许变，也换成占位符；buffers[0].byteLength 同理；
    images[].mimeType 允许 png↔jpeg（--encode jpeg），同样抹掉。"""
    c = copy.deepcopy(gltf)
    for i, bv in enumerate(c.get("bufferViews", [])):
        bv.pop("byteOffset", None)
        if i in image_bvis:
            bv["byteLength"] = "*"
    for im in c.get("images", []):
        if "mimeType" in im:
            im["mimeType"] = "*"
    if c.get("buffers"):
        c["buffers"][0]["byteLength"] = "*"
    return c


def verify_lite(src, dst, size=512, encode="png"):
    """校验 dst 是 src 的合法精简版（只允许贴图 bufferView 的 offset/length、images[].mimeType 与 buffers[0].byteLength 变化）。

    全部通过返回统计 dict，否则抛 GlbError（汇总所有问题）。仅读文件，不写入。
    """
    src, dst = Path(src), Path(dst)
    sg, sbin, sraw = read_glb(src)
    dg, dbin, draw = read_glb(dst)
    errs = []

    try:
        smap = image_view_map(sg, "png")
        dmap = image_view_map(dg, encode)
    except GlbError as exc:
        raise GlbError(f"校验失败 {dst.name}: {exc}")

    if len(dg.get("images", [])) != EXPECTED_IMAGES:
        errs.append(f"images 数 {len(dg.get('images', []))} != {EXPECTED_IMAGES}")
    if len(dg.get("images", [])) != len(sg.get("images", [])):
        errs.append(f"images 数 {len(dg.get('images', []))} != 原版 {len(sg.get('images', []))}")
    if sorted(smap) != sorted(dmap):
        errs.append(f"贴图 bufferView 索引不一致: {sorted(dmap)} vs 原版 {sorted(smap)}")
    if len(dg.get("bufferViews", [])) != len(sg.get("bufferViews", [])):
        errs.append("bufferViews 数量与原版不同")

    # 1) JSON 层面：除贴图 bufferView 的 offset/length 与 buffers[0].byteLength 外必须完全一致
    ns, nd = _normalized(sg, smap), _normalized(dg, dmap)
    if ns != nd:
        diff_keys = [k for k in sorted(set(ns) | set(nd)) if ns.get(k) != nd.get(k)]
        errs.append(f"非贴图 JSON 字段与原版不同: {diff_keys or 'bufferViews'}")

    # 2) buffers / BIN 长度
    if len(dg.get("buffers", [])) != 1:
        errs.append(f"buffers 数 {len(dg.get('buffers', []))} != 1")
    else:
        bl = dg["buffers"][0].get("byteLength")
        if bl != len(dbin):
            errs.append(f"buffers[0].byteLength={bl} != BIN 长度 {len(dbin)}")
        if len(dbin) % ALIGN:
            errs.append(f"BIN 长度 {len(dbin)} 未按 {ALIGN} 字节对齐")
    if len(draw) >= len(sraw):
        errs.append(f"输出未变小: {len(draw)} >= {len(sraw)}")

    # 3) 所有 bufferView 4 字节对齐；非贴图 bufferView：数据逐字节同步（sha256）
    for i, dbv in enumerate(dg.get("bufferViews", [])):
        do = dbv.get("byteOffset", 0)
        if do % ALIGN:
            errs.append(f"bufferViews[{i}].byteOffset={do} 未按 {ALIGN} 字节对齐")
    for i in range(min(len(sg.get("bufferViews", [])), len(dg.get("bufferViews", [])))):
        if i in smap:
            continue
        try:
            sd = _view_bytes(sg, sbin, i, "src")
            dd = _view_bytes(dg, dbin, i, "dst")
        except GlbError as exc:
            errs.append(str(exc))
            continue
        if len(sd) != len(dd) or hashlib.sha256(sd).digest() != hashlib.sha256(dd).digest():
            errs.append(f"bufferView[{i}] 数据与原版不一致")

    # 4) 贴图 bufferView：PNG 签名、完整解码、尺寸 == size×size、比原版小
    img_stats = []
    for bvi in sorted(dmap):
        label = f"bufferViews[{bvi}]"
        if bvi >= len(dg["bufferViews"]) or bvi not in smap:
            errs.append(f"{label}: 在原版中不是贴图 bufferView")
            continue
        try:
            blob = _view_bytes(dg, dbin, bvi, "dst")
        except GlbError as exc:
            errs.append(str(exc))
            continue
        if encode == "jpeg" and not blob.startswith(JPEG_MAGIC):
            errs.append(f"{label}: 不是 JPEG（签名不符）")
        if encode == "png" and not blob.startswith(PNG_MAGIC):
            errs.append(f"{label}: 不是 PNG（签名不符）")
        dst_size = None
        want_fmt = PIL_FMT[encode]
        try:
            with Image.open(io.BytesIO(blob)) as im:
                im.load()
                if im.format != want_fmt:
                    errs.append(f"{label}: 编码格式 {im.format} != {want_fmt}")
                dst_size = im.size
                if im.size != (size, size):
                    errs.append(f"{label}: 贴图尺寸 {im.size[0]}x{im.size[1]} != {size}x{size}")
        except Exception as exc:
            errs.append(f"{label}: {want_fmt} 解码失败: {exc}")

        sbv = sg["bufferViews"][bvi]
        sblob = _view_bytes(sg, sbin, bvi, "src")
        with Image.open(io.BytesIO(sblob)) as sim:
            sim.load()
            src_size = sim.size
        idx0 = dmap[bvi][0]
        img_stats.append({
            "name": dg["images"][idx0].get("name", f"image{idx0}"),
            "src_size": src_size,
            "dst_size": dst_size or (0, 0),
            "src_bytes": len(sblob),
            "dst_bytes": len(blob),
        })
        if dst_size and len(blob) >= len(sblob) and src_size != dst_size:
            errs.append(f"{label}: 贴图未变小 {len(sblob)} -> {len(blob)}")

    if errs:
        raise GlbError(f"校验失败 {dst.name}: " + "; ".join(errs))

    return {
        "file": dst.name,
        "src_bytes": len(sraw),
        "dst_bytes": len(draw),
        "images": img_stats,
    }


def make_one(src, dst, size=512, encode="png", quality=0):
    """生成 dst 并校验；先写 <dst>.tmp，校验通过后原子替换到 dst。返回统计 dict。"""
    src, dst = Path(src), Path(dst)
    gltf, bin_bytes, _ = read_glb(src)
    mapping = image_view_map(gltf, "png")
    if len(gltf.get("images", [])) != EXPECTED_IMAGES:
        raise GlbError(f"{src.name}: images 数 {len(gltf.get('images', []))} != {EXPECTED_IMAGES}")

    replacements = {}
    for bvi in sorted(mapping):
        old = _view_bytes(gltf, bin_bytes, bvi, src.name)
        idx = mapping[bvi][0]
        is_normal = "normal" in str(gltf["images"][idx].get("name", "")).lower()
        new, _orig = shrink_image(old, size, encode, quality, is_normal)
        replacements[bvi] = new
        if encode != "png":
            gltf["images"][idx]["mimeType"] = MIME[encode]

    new_bin = rebuild_bin(gltf, bin_bytes, replacements)
    dst.parent.mkdir(parents=True, exist_ok=True)
    tmp = dst.with_name(dst.name + ".tmp")
    try:
        write_glb(tmp, gltf, new_bin)
        stats = verify_lite(src, tmp, size, encode)
    except BaseException:
        tmp.unlink(missing_ok=True)
        raise
    os.replace(tmp, dst)
    stats["file"] = dst.name
    return stats


def _mb(n):
    return f"{n / 1_000_000:.2f} MB"


def _row(st):
    imgs = st["images"]
    saved = 100.0 * (1.0 - st["dst_bytes"] / st["src_bytes"])
    tex = (f"{imgs[0]['src_size'][0]}x{imgs[0]['src_size'][1]}->{imgs[0]['dst_size'][0]}x{imgs[0]['dst_size'][1]}"
           if imgs else "-")
    return (f"OK  {st['file']:<16} {_mb(st['src_bytes']):>9} -> {_mb(st['dst_bytes']):>9}  "
            f"-{saved:4.1f}%  images={len(imgs)} {tex}")


def _summary(stats_list):
    ts = sum(s["src_bytes"] for s in stats_list)
    td = sum(s["dst_bytes"] for s in stats_list)
    big = max(stats_list, key=lambda s: s["dst_bytes"])
    small = min(stats_list, key=lambda s: s["dst_bytes"])
    print(f"\n合计 {len(stats_list)} 个: {_mb(ts)} -> {_mb(td)}  (-{100.0 * (1.0 - td / ts):.1f}%)")
    print(f"最大 {big['file']} {_mb(big['dst_bytes'])}；最小 {small['file']} {_mb(small['dst_bytes'])}")


def main(argv=None):
    ap = argparse.ArgumentParser(
        description="把 assets/fish/*.glb 的内嵌 PNG 贴图缩到 512² 生成 assets/fish_m/*.glb（其余完全不变），并校验。",
        formatter_class=argparse.RawDescriptionHelpFormatter,
        epilog="示例:\n"
               "  python3 tools/make_lite_glb.py --all\n"
               "  python3 tools/make_lite_glb.py --kind clown tuna\n"
               "  python3 tools/make_lite_glb.py --check --all\n",
    )
    grp = ap.add_mutually_exclusive_group(required=True)
    grp.add_argument("--all", action="store_true", help="处理 src 目录下全部 *.glb")
    grp.add_argument("--kind", nargs="+", metavar="KIND", help="只处理指定种类（可多个，如 --kind clown tuna）")
    ap.add_argument("--check", action="store_true", help="只校验 src -> out 的已有输出，不写文件")
    ap.add_argument("--size", type=int, default=512, help="贴图边长，默认 512")
    ap.add_argument("--encode", choices=["png", "jpeg"], default="png", help="贴图编码，默认 png（jpeg 用于 fish_xs 超精简）")
    ap.add_argument("--quality", type=int, default=0, help="JPEG 质量（0=按贴图名：法线 90 4:4:4，其余 86 4:2:0）")
    ap.add_argument("--src", default=str(REPO_ROOT / "assets" / "fish"), help="原版目录（默认 assets/fish）")
    ap.add_argument("--out", default=str(REPO_ROOT / "assets" / "fish_m"), help="精简版输出目录（默认 assets/fish_m）")
    ap.add_argument("--quiet", action="store_true", help="只打印失败与最终汇总")
    args = ap.parse_args(argv)

    if args.size < 1:
        ap.error("--size 必须为正整数")
    src_dir, out_dir = Path(args.src).expanduser(), Path(args.out).expanduser()
    if args.all:
        files = sorted(src_dir.glob("*.glb"))
        if not files:
            ap.error(f"{src_dir} 下没有 *.glb")
    else:
        files = []
        for k in args.kind:
            name = k if k.endswith(".glb") else k + ".glb"
            p = src_dir / name
            if not p.is_file():
                ap.error(f"找不到 {p}")
            files.append(p)

    stats_list = []
    failures = 0
    for sp in files:
        dp = out_dir / sp.name
        try:
            if args.check:
                st = verify_lite(sp, dp, args.size, args.encode)
            else:
                st = make_one(sp, dp, args.size, args.encode, args.quality)
        except (GlbError, OSError) as exc:
            failures += 1
            print(f"FAIL {sp.name}: {exc}")
            continue
        stats_list.append(st)
        if not args.quiet:
            print(_row(st))

    if stats_list and (not args.quiet or len(stats_list) > 1):
        _summary(stats_list)
    if failures:
        print(f"\n{failures}/{len(files)} 个失败", file=sys.stderr)
        return 1
    if args.check:
        print(f"校验通过：{len(stats_list)} 个")
    return 0


if __name__ == "__main__":
    sys.exit(main())
