#!/usr/bin/env python3
"""check_glb.py —— 只看 GLB 的 JSON 块（纯标准库，不需要 Blender）：
用法: python3 tools/blender/check_glb.py assets/fish/*.glb
打印每个 GLB 的三角数 / 材质数 / 贴图 / skin(joints 名与数量) / 每个 primitive 的顶点属性（是否有 JOINTS_0/WEIGHTS_0）。
"""
import json
import struct
import sys


def read_glb(path):
    with open(path, "rb") as f:
        data = f.read()
    magic, ver, total = struct.unpack_from("<4sII", data, 0)
    assert magic == b"glTF", "not a GLB"
    off = 12
    gltf, bin_len = None, 0
    while off < total:
        clen, ctype = struct.unpack_from("<II", data, off)
        chunk = data[off + 8: off + 8 + clen]
        if ctype == 0x4E4F534A:
            gltf = json.loads(chunk.decode("utf-8"))
        elif ctype == 0x004E4942:
            bin_len = clen
        off += 8 + clen
    return gltf, len(data), bin_len


def tri_count(gltf):
    tris = 0
    for m in gltf.get("meshes", []):
        for p in m.get("primitives", []):
            if "indices" in p:
                tris += gltf["accessors"][p["indices"]]["count"] // 3
            else:
                tris += gltf["accessors"][p["attributes"]["POSITION"]]["count"] // 3
    return tris


def summary(path):
    gltf, total, bin_len = read_glb(path)
    nodes = gltf.get("nodes", [])
    skins = gltf.get("skins", [])
    joints = [[nodes[j].get("name", "?") for j in s.get("joints", [])] for s in skins]
    attrs = []
    for m in gltf.get("meshes", []):
        for p in m.get("primitives", []):
            attrs.append(sorted(p["attributes"].keys()))
    imgs = gltf.get("images", [])
    has_nan = False
    for a in gltf.get("accessors", []):
        for k in ("min", "max"):
            for v in a.get(k, []) or []:
                if v != v:
                    has_nan = True
    return {
        "file": path.split("/")[-1],
        "bytes": total,
        "tris": tri_count(gltf),
        "meshes": len(gltf.get("meshes", [])),
        "materials": len(gltf.get("materials", [])),
        "images": len(imgs),
        "skins": len(skins),
        "joints": joints,
        "attrs": attrs,
        "skinned": bool(skins) and all("JOINTS_0" in a and "WEIGHTS_0" in a for a in attrs),
        "nan": has_nan,
    }


if __name__ == "__main__":
    for p in sys.argv[1:]:
        s = summary(p)
        print(json.dumps(s, ensure_ascii=False))
        ok = s["skins"] == 1 and s["skinned"] and not s["nan"]
        print(f"  -> {'OK' if ok else 'FAIL'}  {s['file']}: {s['tris']} tris, {len(s['joints'][0]) if s['joints'] else 0} joints, "
              f"skinned={s['skinned']}, nan={s['nan']}")
