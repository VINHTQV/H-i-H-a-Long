# -*- coding: utf-8 -*-
"""
dc_pipeline — Các bước pipeline: dựng, render, bake, xuất GLB, xem đối chứng.
"""
import bpy
import bmesh
import math
import os
import json
import time

from mathutils import Matrix

import dc_state as S
from dc_math import C, C_INV
from dc_mat import _nt, _n, build_materials
from dc_scene import build_lights_world, build_cameras, setup_cycles
from dc_buildings import (
    build_terrain, build_plaza, build_board, build_guild, build_houses,
    build_lamps, build_harbor, build_anchors, build_ocean,
)
from dc_nature import build_trees, build_floating, build_bridges, build_waterfalls
from dc_dragon import build_dragons


# =================================================================== HELPERS MESH
def realize(ob):
    """Áp modifier (vát cạnh) vào mesh."""
    if not ob.modifiers:
        return
    dg = bpy.context.evaluated_depsgraph_get()
    me = bpy.data.meshes.new_from_object(
        ob.evaluated_get(dg), preserve_all_data_layers=True, depsgraph=dg)
    old = ob.data
    ob.modifiers.clear()
    ob.data = me
    if old.users == 0:
        bpy.data.meshes.remove(old)


def mark_sharp(ob, deg=35):
    bm = bmesh.new()
    bm.from_mesh(ob.data)
    lim = math.radians(deg)
    for f in bm.faces:
        f.smooth = True
    for e in bm.edges:
        if len(e.link_faces) == 2 and e.calc_face_angle(0) > lim:
            e.smooth = False
        elif len(e.link_faces) != 2:
            e.smooth = False
    bm.to_mesh(ob.data)
    bm.free()


def to_blender_frame(ob):
    """Phần động: đổi sang khung Blender để node GLB mang đúng phép quay world.js."""
    Mw = ob.matrix_world.copy()
    Mt = C_INV @ Mw
    if ob.type == "MESH":
        ob.data.transform(C)
    ob.matrix_world = C @ Mt @ C_INV


# =================================================================== BAKE HELPERS
def finalize_for_bake():
    """Áp bevel, gộp nhóm thành TINH_<nhom>, mở UV_bake; tách phần động."""
    groups = {}
    for ob in list(bpy.data.objects):
        if ob.type != "MESH":
            continue
        realize(ob)
        nh = ob.get("nhom", "")
        if nh in S.BAKE_RES:
            groups.setdefault(nh, []).append(ob)
    for nh, obs in groups.items():
        for ob in obs:
            if not ob.get("uv_san"):
                if not any(p.use_smooth for p in ob.data.polygons):
                    mark_sharp(ob)
        tgt = obs[0]
        with bpy.context.temp_override(
                active_object=tgt, object=tgt,
                selected_objects=obs, selected_editable_objects=obs):
            bpy.ops.object.join()
        tgt.name = "TINH_" + nh
        tgt.data.name = "TINH_" + nh
        tgt["nhom"] = nh
        if nh in S.BAKE_ACTION:
            tgt["action"] = S.BAKE_ACTION[nh]
        me = tgt.data
        if nh != "dao":
            if "UV_bake" not in me.uv_layers:
                me.uv_layers.new(name="UV_bake")
            me.uv_layers.active = me.uv_layers["UV_bake"]
            bpy.context.view_layer.objects.active = tgt
            for o in bpy.context.view_layer.objects:
                o.select_set(o == tgt)
            bpy.ops.object.mode_set(mode="EDIT")
            bpy.ops.mesh.select_all(action="SELECT")
            bpy.ops.uv.smart_project(
                angle_limit=math.radians(60), island_margin=0.004,
                area_weight=0.0, scale_to_bounds=False)
            bpy.ops.object.mode_set(mode="OBJECT")
        me.uv_layers.active = me.uv_layers["UV_bake"]
        S.log("nhóm", nh, ":", len(obs), "mảnh ->", len(me.polygons), "mặt")
    return {nh: bpy.data.objects["TINH_" + nh] for nh in groups}


def bake_group(ob, nh, kind):
    res = max(64, S.BAKE_RES[nh] // S.TEX_CHIA)
    img = bpy.data.images.new(f"{kind}_{nh}", res, res, alpha=False, float_buffer=True)
    if kind == "ao":
        img.colorspace_settings.name = "Non-Color"
    for slot in ob.material_slots:
        nt = slot.material.node_tree
        n = nt.nodes.get("__bake__") or nt.nodes.new("ShaderNodeTexImage")
        n.name = "__bake__"
        n.image = img
        n.location = (1100, 400)
        nt.nodes.active = n
    for o in bpy.context.view_layer.objects:
        o.select_set(o == ob)
    bpy.context.view_layer.objects.active = ob
    ob.data.uv_layers.active = ob.data.uv_layers["UV_bake"]
    sc = bpy.context.scene
    bk = sc.render.bake
    bk.margin = max(4, res // 128)
    bk.use_clear = True
    bk.target = "IMAGE_TEXTURES"
    t = time.time()
    if kind == "sang":
        sc.cycles.samples = S.MAU_BAKE
        bpy.ops.object.bake(
            type="COMBINED",
            pass_filter={"DIRECT", "INDIRECT", "DIFFUSE", "GLOSSY", "TRANSMISSION", "EMIT"})
    else:
        sc.cycles.samples = max(16, S.MAU_BAKE // 3)
        bpy.ops.object.bake(type="AO")
    path = os.path.join(S.TEX_DIR, f"{kind}_{nh}.png")
    sc.render.image_settings.file_format = "PNG"
    sc.render.image_settings.color_depth = "8"
    if kind == "sang":
        img.save_render(path, scene=sc)
    else:
        img.filepath_raw = path
        img.file_format = "PNG"
        img.save()
    S.log(f"bake {kind} {nh} {res}px {time.time() - t:.0f}s ->", path)
    return path


def unlit_material(name, img_path):
    mat = bpy.data.materials.new(name)
    nt = _nt(mat)
    out = _n(nt, "ShaderNodeOutputMaterial", (600, 0))
    mix = _n(nt, "ShaderNodeMixShader", (400, 0))
    lp = _n(nt, "ShaderNodeLightPath", (100, 300))
    tr = _n(nt, "ShaderNodeBsdfTransparent", (100, 100))
    em = _n(nt, "ShaderNodeEmission", (100, -100))
    im = _n(nt, "ShaderNodeTexImage", (-300, -100))
    im.image = bpy.data.images.load(img_path, check_existing=True)
    uv = _n(nt, "ShaderNodeUVMap", (-550, -100))
    uv.uv_map = "UV_bake"
    nt.links.new(uv.outputs[0], im.inputs[0])
    nt.links.new(im.outputs["Color"], em.inputs["Color"])
    nt.links.new(lp.outputs["Is Camera Ray"], mix.inputs[0])
    nt.links.new(tr.outputs[0], mix.inputs[1])
    nt.links.new(em.outputs[0], mix.inputs[2])
    nt.links.new(mix.outputs[0], out.inputs[0])
    return mat


# =================================================================== BƯỚC PIPELINE
def reset_scene():
    bpy.ops.wm.read_factory_settings(use_empty=True)
    S.MATS.clear()
    S.MATS_G.clear()
    S.OBJS.clear()
    bpy.context.preferences.filepaths.save_version = 0


def step_dung():
    reset_scene()
    S.COLL = bpy.data.collections.new("HoiQuan")
    bpy.context.scene.collection.children.link(S.COLL)
    S.MATS_G.update(build_materials())
    build_terrain()
    build_plaza()
    build_board()
    build_guild()
    build_houses()
    build_lamps()
    build_floating()
    build_bridges()
    build_waterfalls()
    build_trees()
    build_harbor()
    build_anchors()
    build_ocean()
    build_dragons()
    build_lights_world()
    build_cameras()
    setup_cycles(S.MAU_RENDER)
    bpy.ops.wm.save_as_mainfile(filepath=S.BLEND_SRC, compress=True)
    nh = {}
    for o in bpy.data.objects:
        if o.type == "MESH":
            nh[o.get("nhom", "?")] = nh.get(o.get("nhom", "?"), 0) + 1
    S.log("dựng xong:", len(bpy.data.objects), "đối tượng; theo nhóm:", nh)


def step_render():
    if not bpy.data.objects:
        bpy.ops.wm.open_mainfile(filepath=S.BLEND_SRC)
    sc = bpy.context.scene
    setup_cycles(S.MAU_RENDER)
    for cam, out in (
        ("cam_toan_canh", "render_toan_canh"), ("cam_hoi_quan", "render_hoi_quan"),
        ("cam_cay", "render_cay"), ("cam_rong", "render_rong"),
    ):
        sc.camera = bpy.data.objects[cam]
        sc.render.image_settings.file_format = "PNG"
        sc.render.filepath = os.path.join(S.OUT, out + ".png")
        t = time.time()
        bpy.ops.render.render(write_still=True)
        S.log("render", out, f"{time.time() - t:.0f}s ->", sc.render.filepath)
    img = bpy.data.images.load(os.path.join(S.OUT, "render_toan_canh.png"))
    img.scale(1280, 800)
    img.filepath_raw = os.path.join(S.OUT, "du_phong_toan_canh.jpg")
    img.file_format = "JPEG"
    try:
        img.save(quality=82)
    except TypeError:
        img.save()
    S.log("ảnh dự phòng ->", os.path.join(S.OUT, "du_phong_toan_canh.jpg"))


def step_bake():
    bpy.ops.wm.open_mainfile(filepath=S.BLEND_SRC)
    setup_cycles(S.MAU_BAKE)
    for o in bpy.data.objects:
        if o.get("nhom") == "rong" or o.name.startswith("rong_"):
            o.hide_render = True
    groups = finalize_for_bake()
    out = {}
    for nh, ob in groups.items():
        out[nh] = {"sang": bake_group(ob, nh, "sang"), "ao": bake_group(ob, nh, "ao")}
    for slot_ob in groups.values():
        for slot in slot_ob.material_slots:
            n = slot.material.node_tree.nodes.get("__bake__")
            if n:
                slot.material.node_tree.nodes.remove(n)
    bpy.ops.wm.save_as_mainfile(filepath=S.BLEND_BAKED, compress=True)
    with open(os.path.join(S.OUT, "bake.json"), "w", encoding="utf-8") as f:
        json.dump(out, f, ensure_ascii=False, indent=1)


def step_xuat():
    bpy.ops.wm.open_mainfile(filepath=S.BLEND_BAKED)
    with open(os.path.join(S.OUT, "bake.json"), encoding="utf-8") as f:
        bake = json.load(f)
    keep = []
    for ob in list(bpy.data.objects):
        nh = ob.get("nhom", "")
        if ob.type == "LIGHT" or nh in ("render", "camera", "rong"):
            bpy.data.objects.remove(ob)
            continue
        if ob.name.startswith("TINH_"):
            nhk = ob["nhom"]
            me = ob.data
            me.materials.clear()
            me.materials.append(unlit_material("MB_" + nhk, bake[nhk]["sang"]))
            for uvl in [u for u in me.uv_layers if u.name != "UV_bake"]:
                me.uv_layers.remove(uvl)
            for a in list(me.color_attributes):
                me.color_attributes.remove(a)
            ob["ao_texture"] = os.path.basename(bake[nhk]["ao"])
            me.transform(ob.matrix_world)
            ob.matrix_world = Matrix.Identity(4)
        elif ob.type in ("MESH", "EMPTY"):
            if ob.type == "MESH":
                if not any(p.use_smooth for p in ob.data.polygons):
                    mark_sharp(ob)
            to_blender_frame(ob)
        keep.append(ob.name)
    for ob in bpy.data.objects:
        if not ob.name.startswith(("TINH_", "DONG_", "PBR_", "MOC_")):
            ob.name = "PBR_" + ob.name
    path = os.path.join(S.OUT, "hoiquan_tinh.glb")
    bpy.ops.export_scene.gltf(
        filepath=path, export_format="GLB", use_selection=False,
        export_extras=True, export_yup=True, export_apply=True,
        export_texcoords=True, export_normals=True, export_cameras=False,
        export_lights=False, export_image_format="JPEG", export_jpeg_quality=85,
        export_vertex_color="NONE", export_draco_mesh_compression_enable=True,
        export_draco_mesh_compression_level=6, export_draco_position_quantization=14,
        export_draco_normal_quantization=10, export_draco_texcoord_quantization=12)
    _write_manifest(path)


def _write_manifest(path):
    sz = os.path.getsize(path)
    man = {"glb": os.path.basename(path), "kich_thuoc_byte": sz, "doi_tuong": []}
    tris = 0
    for ob in sorted(bpy.data.objects, key=lambda o: o.name):
        r = {"ten": ob.name, "loai": ob.type}
        for k in ("action", "nhom", "vai_tro", "trang_thai", "mau_theo", "xoay", "ao_texture"):
            if k in ob:
                r[k] = ob[k] if not hasattr(ob[k], "to_list") else ob[k].to_list()
        if ob.type == "MESH":
            r["tam_giac"] = sum(len(p.vertices) - 2 for p in ob.data.polygons)
            tris += r["tam_giac"]
        if ob.type == "EMPTY":
            p = C_INV @ ob.matrix_world.translation.to_4d()
            r["vi_tri_three"] = [round(p.x, 3), round(p.y, 3), round(p.z, 3)]
        man["doi_tuong"].append(r)
    man["tong_tam_giac"] = tris
    with open(os.path.join(S.OUT, "manifest.json"), "w", encoding="utf-8") as f:
        json.dump(man, f, ensure_ascii=False, indent=1)
    S.log(f"xuất GLB {sz / 1e6:.2f} MB, {tris} tam giác ->", path)


def step_xem():
    """Đối chứng: nạp GLB vào cảnh trống, render từ góc máy toàn cảnh."""
    reset_scene()
    S.COLL = bpy.data.collections.new("Xem")
    bpy.context.scene.collection.children.link(S.COLL)
    bpy.ops.import_scene.gltf(filepath=os.path.join(S.OUT, "hoiquan_tinh.glb"))
    build_ocean()
    build_lights_world()
    build_cameras()
    sc = bpy.context.scene
    setup_cycles(max(16, S.MAU_RENDER // 4))
    sc.view_settings.view_transform = "Standard"
    sc.view_settings.look = "None"
    sc.view_settings.exposure = 0
    sc.camera = bpy.data.objects["cam_toan_canh"]
    sc.render.image_settings.file_format = "PNG"
    sc.render.filepath = os.path.join(S.OUT, "xem_glb.png")
    n = sum(1 for o in bpy.data.objects if o.type == "MESH")
    t = time.time()
    bpy.ops.render.render(write_still=True)
    S.log(f"render đối chứng GLB ({n} mesh) {time.time() - t:.0f}s ->", sc.render.filepath)
