"""env_common.py — 环境资产（沉船 / 珊瑚 / 礁石）Blender 管线共用工具。

给 build_wreck.py 和 build_coral.py 共用：
  reset_scene / select_only / apply_modifier / tri_count / smart_uv
  bake_channel（Cycles Selected→Active：DIFFUSE / NORMAL / ROUGHNESS / AO）
  multiply_ao（把烘出的 AO 乘进基色，sRGB↔linear 用 numpy 精确转换）
  make_baked_mat（低模最终材质：基色 + 法线 + 粗糙度，glTF 可导出）
  export_glb / glb_summary（纯标准库读 GLB JSON 块）/ save_report

只依赖 bpy / numpy / 标准库。
"""
import bpy
import json
import math
import os
import struct
import time

import numpy as np


# ----------------------------------------------------------------------------- 场景 / 物体

def reset_scene():
    bpy.ops.wm.read_factory_settings(use_empty=True)
    sc = bpy.context.scene
    sc.render.engine = "CYCLES"
    sc.cycles.device = "CPU"
    return sc


def select_only(objs):
    for o in bpy.context.view_layer.objects:
        o.select_set(False)
    for o in objs:
        o.select_set(True)
    bpy.context.view_layer.objects.active = objs[-1]


def apply_modifier(obj, name):
    bpy.context.view_layer.objects.active = obj
    for o in bpy.context.view_layer.objects:
        o.select_set(o == obj)
    bpy.ops.object.modifier_apply(modifier=name)


def tri_count(obj):
    return sum(len(p.vertices) - 2 for p in obj.data.polygons)


def smart_uv(obj, angle=66.0, margin=0.008, area_weight=0.0):
    """Smart UV Project（angle_limit 默认 66°）。返回方法名。"""
    bpy.context.view_layer.objects.active = obj
    for o in bpy.context.view_layer.objects:
        o.select_set(o == obj)
    bpy.ops.object.mode_set(mode="EDIT")
    bpy.ops.mesh.select_all(action="SELECT")
    try:
        bpy.ops.uv.smart_project(angle_limit=math.radians(angle), island_margin=margin, area_weight=area_weight, correct_aspect=True)
        how = "smart_project"
    except Exception as e:  # 兜底
        print("[uv] smart_project failed:", e)
        bpy.ops.uv.cube_project(cube_size=0.5)
        how = "cube_project"
    bpy.ops.object.mode_set(mode="OBJECT")
    return how


def uv_bounds(obj):
    """UV 空间占用（0..1 内）与越界比例，给报告用。"""
    uv = obj.data.uv_layers.active
    if uv is None:
        return None
    a = np.empty(len(uv.data) * 2, dtype=np.float32)
    uv.data.foreach_get("uv", a)
    a = a.reshape(-1, 2)
    mn = a.min(axis=0)
    mx = a.max(axis=0)
    out = float(np.mean((a < -0.001).any(axis=1) | (a > 1.001).any(axis=1)))
    return {"min": [round(float(v), 4) for v in mn], "max": [round(float(v), 4) for v in mx], "outside_frac": round(out, 4)}


# ----------------------------------------------------------------------------- 烘焙

def bake_channel(lo, hi, lo_mat, res, samples, bake_type, img_path, colorspace,
                 margin=16, cage=0.12, max_ray=0.45, ao_dist=None):
    """Selected→Active 烘一个通道到 img_path（PNG），返回秒数。

    lo_mat 上会挂一个指向临时图像的 Image Texture 节点并设为 active（烘焙目标）。
    bake_type: "DIFFUSE"（只取 COLOR）/ "NORMAL"（TANGENT, OpenGL +Y）/ "ROUGHNESS" / "AO"
    """
    scene = bpy.context.scene
    img = bpy.data.images.new(os.path.basename(img_path), res, res, alpha=False)
    img.colorspace_settings.name = colorspace
    node = lo_mat.node_tree.nodes.new("ShaderNodeTexImage")
    node.image = img
    for n in lo_mat.node_tree.nodes:
        n.select = False
    node.select = True
    lo_mat.node_tree.nodes.active = node

    scene.cycles.samples = samples
    bk = scene.render.bake
    bk.use_selected_to_active = True
    bk.use_cage = False
    bk.cage_extrusion = cage
    bk.max_ray_distance = max_ray
    bk.margin = margin
    bk.margin_type = "EXTEND"
    bk.use_clear = True
    bk.normal_space = "TANGENT"
    bk.normal_r = "POS_X"
    bk.normal_g = "POS_Y"
    bk.normal_b = "POS_Z"
    bk.use_pass_direct = False
    bk.use_pass_indirect = False
    bk.use_pass_color = True
    if bake_type == "AO":
        if scene.world is None:
            scene.world = bpy.data.worlds.new("BakeWorld")
        try:
            scene.world.light_settings.distance = float(ao_dist if ao_dist else 2.0)
        except Exception as e:
            print("[bake] ao distance not set:", e)
    select_only([hi, lo])
    t0 = time.time()
    bpy.ops.object.bake(type=bake_type)
    dt = time.time() - t0
    img.filepath_raw = img_path
    img.file_format = "PNG"
    img.save()
    img.source = "FILE"
    img.filepath = img_path
    img.reload()
    # 去掉临时节点，避免节点堆积
    try:
        lo_mat.node_tree.nodes.remove(node)
    except Exception:
        pass
    return dt


def _srgb_to_lin(c):
    return np.where(c <= 0.04045, c / 12.92, np.power((c + 0.055) / 1.055, 2.4))


def _lin_to_srgb(c):
    c = np.clip(c, 0.0, 1.0)
    return np.where(c <= 0.0031308, c * 12.92, 1.055 * np.power(np.clip(c, 1e-8, None), 1.0 / 2.4) - 0.055)


def multiply_ao(bc_path, ao_path, floor=0.0, gamma=1.0):
    """把烘好的 AO 图乘进基色图（在 linear 空间乘，再编码回 sRGB）；原地覆盖 bc_path。返回平均 AO。"""
    bci = bpy.data.images.load(bc_path, check_existing=False)
    bci.colorspace_settings.name = "sRGB"
    aoi = bpy.data.images.load(ao_path, check_existing=False)
    aoi.colorspace_settings.name = "Non-Color"
    n = bci.size[0] * bci.size[1] * 4
    buf = np.empty(n, dtype=np.float32)
    bci.pixels.foreach_get(buf)
    ao = np.empty(n, dtype=np.float32)
    aoi.pixels.foreach_get(ao)
    px = buf.reshape(-1, 4)
    a = np.clip(ao.reshape(-1, 4)[:, 0], 0.0, 1.0) ** gamma
    occ = floor + (1.0 - floor) * a
    lin = _srgb_to_lin(px[:, :3]) * occ[:, None]
    px[:, :3] = _lin_to_srgb(lin)
    bci.pixels.foreach_set(buf)
    bci.update()
    bci.save()
    filled = a > 0.004
    stats = {"mean_all": round(float(a.mean()), 4), "mean_filled": round(float(a[filled].mean()) if filled.any() else 0.0, 4),
             "filled_frac": round(float(filled.mean()), 4)}
    bpy.data.images.remove(bci)
    bpy.data.images.remove(aoi)
    return stats


# ----------------------------------------------------------------------------- 材质 / 导出

def make_baked_mat(name, paths, normal_strength=1.5, double_sided=True, metallic=0.0):
    """低模最终材质：BaseColor(sRGB) + Normal(Non-Color, NormalMap) + Roughness(Non-Color)。"""
    m = bpy.data.materials.new(name)
    m.use_nodes = True
    nt = m.node_tree
    bsdf = nt.nodes["Principled BSDF"]
    bsdf.inputs["Metallic"].default_value = metallic
    try:
        bsdf.inputs["Specular IOR Level"].default_value = 0.35
    except Exception:
        pass
    if double_sided:
        m.use_backface_culling = False

    def tex(path, cs):
        n = nt.nodes.new("ShaderNodeTexImage")
        im = bpy.data.images.load(path, check_existing=True)
        im.colorspace_settings.name = cs
        n.image = im
        return n

    bc = tex(paths["basecolor"], "sRGB")
    nt.links.new(bc.outputs["Color"], bsdf.inputs["Base Color"])
    if paths.get("roughness") and os.path.exists(paths["roughness"]):
        rg = tex(paths["roughness"], "Non-Color")
        nt.links.new(rg.outputs["Color"], bsdf.inputs["Roughness"])
    else:
        bsdf.inputs["Roughness"].default_value = 0.86
    nm = tex(paths["normal"], "Non-Color")
    nmap = nt.nodes.new("ShaderNodeNormalMap")
    nmap.inputs["Strength"].default_value = normal_strength
    nt.links.new(nm.outputs["Color"], nmap.inputs["Color"])
    nt.links.new(nmap.outputs["Normal"], bsdf.inputs["Normal"])
    return m


def export_glb(objs, path, filename=None):
    """选中 objs 导出 GLB（贴图内嵌，Y-up，切线导出）。"""
    select_only(objs)
    bpy.ops.export_scene.gltf(
        filepath=path, export_format="GLB", use_selection=True, export_apply=False,
        export_tangents=True, export_normals=True, export_texcoords=True,
        export_materials="EXPORT", export_image_format="AUTO", export_skins=False,
        export_cameras=False, export_lights=False, export_animations=False, export_yup=True,
    )
    return os.path.getsize(path)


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


def glb_summary(path):
    """只读 GLB 的 JSON 块：三角数 / 材质 / 贴图（名与像素尺寸）/ 顶点属性 / NaN。"""
    gltf, total, bin_len = read_glb(path)
    tris = 0
    attrs = []
    for m in gltf.get("meshes", []):
        for p in m.get("primitives", []):
            if "indices" in p:
                tris += gltf["accessors"][p["indices"]]["count"] // 3
            else:
                tris += gltf["accessors"][p["attributes"]["POSITION"]]["count"] // 3
            attrs.append(sorted(p["attributes"].keys()))
    imgs = []
    for im in gltf.get("images", []):
        bv = gltf["bufferViews"][im["bufferView"]] if "bufferView" in im else None
        imgs.append({"name": im.get("name", "?"), "mime": im.get("mimeType", "?"), "bytes": bv["byteLength"] if bv else 0})
    mats = []
    for mt in gltf.get("materials", []):
        mats.append({"name": mt.get("name", "?"), "doubleSided": mt.get("doubleSided", False),
                     "hasNormalTex": "normalTexture" in mt, "hasBaseTex": "baseColorTexture" in mt.get("pbrMetallicRoughness", {})})
    has_nan = False
    for a in gltf.get("accessors", []):
        for k in ("min", "max"):
            for v in a.get(k, []) or []:
                if v != v:
                    has_nan = True
    return {"file": os.path.basename(path), "bytes": total, "bin_bytes": bin_len, "tris": tris, "meshes": len(gltf.get("meshes", [])),
            "primitives": len(attrs), "attrs": attrs, "materials": mats, "images": imgs, "nan": has_nan,
            "nodes": [n.get("name") for n in gltf.get("nodes", [])]}


def save_report(path, key, rep):
    old = {}
    if os.path.exists(path):
        try:
            old = json.load(open(path, encoding="utf-8"))
        except Exception:
            old = {}
    old[key] = rep
    json.dump(old, open(path, "w", encoding="utf-8"), ensure_ascii=False, indent=2)
    return path
