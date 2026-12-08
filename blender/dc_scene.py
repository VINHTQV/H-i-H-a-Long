# -*- coding: utf-8 -*-
"""
dc_scene — đèn, camera, thiết lập Cycles.
"""
import bpy
import math

from mathutils import Vector

import dc_state as S
from dc_math import C, C_INV, hexc


def light(name, typ, pos, color, energy, size=0.2, coll=None):
    ld = bpy.data.lights.new(name, typ)
    ld.color = color[:3]
    ld.energy = energy
    if typ in ("POINT", "SPOT"):
        ld.shadow_soft_size = size
    if typ == "AREA":
        ld.size = size
    ob = bpy.data.objects.new(name, ld)
    S.COLL.objects.link(ob)
    ob.location = (C @ Vector((*pos, 1))).xyz
    return ob


def sun(name, frm, color, energy, angle=2.0):
    ld = bpy.data.lights.new(name, "SUN")
    ld.color = color
    ld.energy = energy
    ld.angle = math.radians(angle)
    ob = bpy.data.objects.new(name, ld)
    S.COLL.objects.link(ob)
    d = -(C @ Vector((*frm, 0))).xyz.normalized()
    ob.rotation_euler = d.to_track_quat("-Z", "Y").to_euler()
    return ob


def build_lights_world():
    W = (1.0, 0.55, 0.22)   # đèn lồng ~2000 K
    for x, z in [(-15, 0), (15, 0), (-14, 18), (14, 18), (-4, 30), (4, 30)]:
        light("den_cot", "POINT", (x, 6.4, z), W, 320, .35)
    for sx in (-4.0, 4.0):
        light("den_cong_hq", "POINT", (sx, 3.3 + 6.2, -14 + 9.4), W, 260, .3)
    for sx in (-6.0, 6.0):
        light("lua_bac_thang", "POINT", (sx, 3.3 + .4, -14 + 15.2), (1.0, .42, .12), 520, .5)
    light("den_hai_dang", "POINT", (-21, 0.4 + 14.2, 21), (1.0, .75, .4), 900, .8)
    light("den_bang_nv", "POINT", (-10.5 - .6, 0.7 + 6.0, 6 + 1.2), W, 160, .3)
    light("den_ky_tuc_xa", "POINT", (41 + 1.5, 14.5 + 3, -22 + 5.5), W, 220, .4)
    light("lua_quang_truong", "AREA", (0, 14, 6), (1.0, .5, .2), 1600, 8)
    sun("trang", (-0.45, 0.75, -0.55), (0.55, 0.68, 1.0), 1.7, 1.0)
    sun("rang_chieu", (0.9, 0.12, 0.35), (1.0, 0.45, 0.25), 0.5, 4.0)
    # bầu trời giờ xanh chạng vạng
    from dc_mat import _nt, _n
    w = bpy.data.worlds.new("bau_troi_gio_xanh")
    bpy.context.scene.world = w
    nt = _nt(w)
    out = _n(nt, "ShaderNodeOutputWorld", (600, 0))
    bg = _n(nt, "ShaderNodeBackground", (400, 0))
    nt.links.new(bg.outputs[0], out.inputs[0])
    bg.inputs["Strength"].default_value = 1.0
    tc = _n(nt, "ShaderNodeTexCoord", (-600, 0))
    sep = _n(nt, "ShaderNodeSeparateXYZ", (-400, 0))
    nt.links.new(tc.outputs["Generated"], sep.inputs[0])
    zr = _n(nt, "ShaderNodeMapRange", (-200, 0))
    nt.links.new(sep.outputs["Z"], zr.inputs[0])
    zr.inputs[1].default_value = -1.0
    zr.inputs[2].default_value = 1.0
    ramp = _n(nt, "ShaderNodeValToRGB", (0, 0))
    nt.links.new(zr.outputs[0], ramp.inputs[0])
    els = ramp.color_ramp.elements
    els[0].position = 0.46
    els[0].color = hexc("#0a0c12")
    els[1].position = 1.0
    els[1].color = hexc("#121520")
    e = els.new(0.5)
    e.color = hexc("#2b2f45")
    e = els.new(0.56)
    e.color = hexc("#1d2233")
    nt.links.new(ramp.outputs[0], bg.inputs[0])
    bg.inputs["Strength"].default_value = 2.2


def build_cameras():
    views = {
        "cam_toan_canh": ((74, 48, 92), (0, 7, -4)),
        "cam_hoi_quan": ((22, 23, 36), (0, 16, -11)),
        "cam_cay": ((-52, 7, 1), (-31, 4.5, 4)),
        "cam_rong": ((64, 27, 54), (30, 19, 20)),
    }
    for name, (p, t) in views.items():
        cd = bpy.data.cameras.new(name)
        cd.sensor_fit = "VERTICAL"
        cd.angle_y = math.radians(42)
        cd.clip_start = .5
        cd.clip_end = 1200
        ob = bpy.data.objects.new(name, cd)
        S.COLL.objects.link(ob)
        loc = (C @ Vector((*p, 1))).xyz
        tgt = (C @ Vector((*t, 1))).xyz
        ob.location = loc
        ob.rotation_euler = (tgt - loc).to_track_quat("-Z", "Y").to_euler()
        ob["nhom"] = "camera"


def setup_cycles(samples):
    sc = bpy.context.scene
    sc.render.engine = "CYCLES"
    try:
        pr = bpy.context.preferences.addons["cycles"].preferences
        for dev in ("CUDA", "OPTIX"):
            try:
                pr.compute_device_type = dev
                pr.get_devices()
                ds = [d for d in pr.devices if d.type == dev]
                if ds:
                    for d in pr.devices:
                        d.use = d.type == dev
                    sc.cycles.device = "GPU"
                    S.log("Cycles dùng", dev, [d.name for d in ds])
                    break
            except Exception as ex:
                S.log("setup_cycles: thử", dev, "không được:", ex)
                continue
    except Exception as ex:
        S.log("không bật được GPU, dùng CPU:", ex)
    sc.cycles.samples = samples
    sc.cycles.use_denoising = True
    try:
        sc.cycles.denoiser = "OPENIMAGEDENOISE"
    except (AttributeError, TypeError):
        S.log("setup_cycles: denoiser OPENIMAGEDENOISE không khả dụng")
    sc.cycles.max_bounces = 8
    sc.cycles.diffuse_bounces = 4
    sc.cycles.glossy_bounces = 3
    sc.cycles.transparent_max_bounces = 8
    sc.cycles.sample_clamp_indirect = 8.0
    sc.render.resolution_x, sc.render.resolution_y = S.RES
    sc.render.resolution_percentage = 100
    try:
        sc.view_settings.view_transform = "AgX"
        sc.view_settings.look = "AgX - Medium High Contrast"
    except Exception:
        try:
            sc.view_settings.look = "Medium High Contrast"
        except (AttributeError, TypeError, KeyError) as ex:
            S.log("setup_cycles: look preset không khả dụng:", ex)
    sc.view_settings.exposure = 0.75
