#!/usr/bin/env python3
"""check_env_glb.py — 只看 GLB 的 JSON 块（纯标准库，不需要 Blender）：环境资产（沉船 / 珊瑚 / 礁石）校验。

用法: python3 tools/blender/check_env_glb.py assets/env/*.glb
打印每个 GLB 的三角数 / 材质（是否 doubleSided、有无 baseColor/normal/roughness 贴图）/ 内嵌贴图（名·MIME·字节）/ 顶点属性 / NaN / 包围盒。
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


def summary(path):
    gltf, total, bin_len = read_glb(path)
    tris = 0
    attrs = []
    mn = [1e9] * 3
    mx = [-1e9] * 3
    for m in gltf.get("meshes", []):
        for p in m.get("primitives", []):
            if "indices" in p:
                tris += gltf["accessors"][p["indices"]]["count"] // 3
            else:
                tris += gltf["accessors"][p["attributes"]["POSITION"]]["count"] // 3
            attrs.append(sorted(p["attributes"].keys()))
            acc = gltf["accessors"][p["attributes"]["POSITION"]]
            for k in range(3):
                mn[k] = min(mn[k], acc["min"][k])
                mx[k] = max(mx[k], acc["max"][k])
    imgs = []
    for im in gltf.get("images", []):
        bv = gltf["bufferViews"][im["bufferView"]] if "bufferView" in im else None
        imgs.append("%s:%s:%dKB" % (im.get("name", "?"), im.get("mimeType", "?").replace("image/", ""), (bv["byteLength"] // 1024) if bv else 0))
    mats = []
    for mt in gltf.get("materials", []):
        pbr = mt.get("pbrMetallicRoughness", {})
        mats.append({"name": mt.get("name", "?"), "doubleSided": mt.get("doubleSided", False),
                     "base": "baseColorTexture" in pbr, "normal": "normalTexture" in mt, "rough": "roughnessTexture" in pbr})
    has_nan = False
    for a in gltf.get("accessors", []):
        for k in ("min", "max"):
            for v in a.get(k, []) or []:
                if v != v:
                    has_nan = True
    return {"file": path.split("/")[-1], "bytes": total, "tris": tris, "prims": len(attrs), "attrs": attrs,
            "materials": mats, "images": imgs, "nan": has_nan, "bbox": [[round(v, 3) for v in mn], [round(v, 3) for v in mx]]}


if __name__ == "__main__":
    for p in sys.argv[1:]:
        s = summary(p)
        print(json.dumps(s, ensure_ascii=False))
        ok = s["tris"] > 0 and not s["nan"] and all(m["base"] and m["normal"] for m in s["materials"]) and all("TANGENT" in a and "TEXCOORD_0" in a for a in s["attrs"])
        print("  -> %s %s: %d tris, %d 材质, 贴图 %s, nan=%s" % ("OK" if ok else "CHECK", s["file"], s["tris"], len(s["materials"]), ", ".join(s["images"]), s["nan"]))
