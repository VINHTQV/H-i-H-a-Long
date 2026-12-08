# -*- coding: utf-8 -*-
"""
dc_buildings — địa hình, quảng trường, hội quán, nhà, đèn, cảng, neo.
"""
import bpy
import bmesh
import math

from mathutils import Matrix, Vector

import dc_state as S
from dc_math import C, G, WORLD, island_h, hashjs
from dc_mat import mat_pbr, mat_bien
from dc_mesh import (
    bm_box, bm_cyl, bm_sphere, bm_ico, bm_torus, bm_prism, bm_octa,
    bm_grid_plane, roughen, put, B, empty, roof_gable, roof_cone, window,
)


# =================================================================== ĐỊA HÌNH
def build_terrain():
    N, Sz = 128, 114.0
    import numpy as np
    xs = np.linspace(-Sz / 2, Sz / 2, N + 1)
    verts, cols, uvs = [], [], []
    for zi, z in enumerate(xs):
        for xi, x in enumerate(xs):
            y = island_h(x, z)
            verts.append((x, y, z))
            plaza = math.hypot(x, z - 6) < 15.6
            k = 1 if y < -0.35 else 3 if y > 15.2 else 2 if (y > 5.0 or plaza) else 0
            cols.append((
                1.0 if k == 1 else 0.0,
                1.0 if (k == 2 and not plaza) else 0.0,
                1.0 if k == 3 else 0.0,
                1.0 if (k == 2 and plaza) else 0.0,
            ))
    faces = []
    for zi in range(N):
        for xi in range(N):
            a = zi * (N + 1) + xi
            faces.append((a, a + N + 1, a + N + 2, a + 1))
    me = bpy.data.meshes.new("dao_chinh")
    me.from_pydata(verts, [], faces)
    me.validate()
    att = me.color_attributes.new("loai", "FLOAT_COLOR", "POINT")
    for i, c in enumerate(cols):
        att.data[i].color = c
    bm = bmesh.new()
    bm.from_mesh(me)
    for f in bm.faces:
        f.smooth = True
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    bm.normal_update()
    if sum(f.normal.y for f in bm.faces) < 0:
        bmesh.ops.reverse_faces(bm, faces=bm.faces[:])
    uvl = bm.loops.layers.uv.new("UV_bake")
    for f in bm.faces:
        for lp in f.loops:
            lp[uvl].uv = (
                (lp.vert.co.x + Sz / 2) / Sz,
                1 - (lp.vert.co.z + Sz / 2) / Sz,
            )
    put("dao_chinh", bm, S.MATS_G["dat"], WORLD, nhom="dao", extra={"uv_san": 1})
    ob = S.OBJS[-1]
    if "loai" not in ob.data.color_attributes:
        at2 = ob.data.color_attributes.new("loai", "FLOAT_COLOR", "POINT")
        for i, c in enumerate(cols):
            at2.data[i].color = c
    bpy.data.meshes.remove(me)
    # đá tảng ven bờ
    n = 0
    for i in range(160):
        a = hashjs(i, 3.3) * math.pi * 2
        r = 36 + hashjs(i, 7.1) * 16
        x, z = math.cos(a) * r, math.sin(a) * r
        y = island_h(x, z)
        if y < -3.2 or y > 1.2:
            continue
        if abs(x) < 7 and z > 28:
            continue
        sc = 0.7 + hashjs(z, x) * 1.8
        bm = bm_ico(1.0, 2)
        roughen(bm, 0.35, 1.3, i)
        put("da_tang", bm, S.MATS_G["da_toi"], WORLD,
            x, y - 0.25 * sc, z,
            rx=hashjs(i, 1) * 3, ry=hashjs(i, 2) * 6,
            s=(sc * 1.3, sc * 0.75, sc), nhom="da_bo", smooth=True)
        n += 1
    S.log("địa hình:", len(verts), "đỉnh,", n, "tảng đá")


# =================================================================== QUẢNG TRƯỜNG
def build_plaza():
    g = G((0, 0, 0))
    put("san_la_ban", bm_cyl(14.8, 14.8, 0.3, 64), S.MATS_G["da"], g, 0, 0.6, 6, nhom="lang", bevel=0.08)
    for R, w in ((14.3, .12), (10.5, .1), (5.2, .1)):
        put("vong_khảm", bm_torus(R, w, 72, 6), S.MATS_G["dong"], g,
            0, 0.76, 6, rx=math.pi / 2, s=(1, 1, .35), nhom="lang", smooth=True)
    star = []
    for k in range(16):
        a = k * math.pi / 8
        r = 9.6 if k % 4 == 0 else 6.5 if k % 2 == 0 else 2.0
        star.append((math.cos(a) * r, math.sin(a) * r))
    put("sao_la_ban", bm_prism(star, 0.06), S.MATS_G["dong"], g,
        0, 0.78, 6, rx=-math.pi / 2, nhom="lang", bevel=0.01)
    fg = G((9.2, 0.7, 6))
    put("dai_phun_be", bm_cyl(3.4, 3.8, .9, 32), S.MATS_G["da"], fg, 0, .45, 0, nhom="lang", bevel=.08)
    put("dai_phun_mat_nuoc", bm_cyl(2.95, 2.95, .1, 32), S.MATS_G["kinh_lanh"], fg, 0, .85, 0, nhom="lang")
    put("dai_phun_tru", bm_cyl(.55, .85, 2.5, 16), S.MATS_G["da"], fg, 0, 1.9, 0, nhom="lang", bevel=.05)
    put("dai_phun_dia", bm_cyl(1.75, 1.0, .45, 24), S.MATS_G["da"], fg, 0, 3.1, 0, nhom="lang", bevel=.06)
    put("dai_phun_vien", bm_torus(1.72, .08, 32, 6), S.MATS_G["dong"], fg,
        0, 3.32, 0, rx=math.pi / 2, nhom="lang", smooth=True)
    put("DONG_voi_phun", bm_cyl(0.05, .95, 1.6, 16), S.MATS_G["d_phun"], fg,
        0, 4.4, 0, rx=math.pi, nhom="dong", smooth=True)


# =================================================================== BẢNG NHIỆM VỤ
def build_board():
    g = G((-10.5, 0.7, 6), 0.48)
    nb = "bang_nv"
    B(g, 10.6, .5, 2.4, 0, .25, 0, S.MATS_G["da"], nb, .08, "bang_nv_be")
    for sx in (-4.5, 4.5):
        B(g, .62, 6.8, .62, sx, 3.6, 0, S.MATS_G["go"], nb, .06, "bang_nv_cot")
        B(g, .9, .5, .9, sx, .75, 0, S.MATS_G["da"], nb, .06, "bang_nv_chan_cot")
        put("bang_nv_dai_sat", bm_box(.7, .12, .7), S.MATS_G["sat"], g, sx, 2.2, 0, nhom=nb, bevel=.02)
    B(g, 9.6, 5.0, .46, 0, 4.2, 0, S.MATS_G["go_sam"], nb, .06, "bang_nv_khung")
    B(g, 8.8, 4.2, .25, 0, 4.2, .18, S.MATS_G["giay"], nb, .03, "bang_nv_nen")
    roof_gable(g, 3.2, 1.8, 11.4, 0, 6.8, 0, S.MATS_G["ngoi"], S.MATS_G["go_sam"], nb, ry=math.pi / 2, name="bang_nv_mai")
    B(g, .16, .16, 1.3, 0, 6.65, .7, S.MATS_G["sat"], nb, .02, "bang_nv_moc")
    put("DONG_den_bang_nv", bm_sphere(.38, 12, 8), S.MATS_G["d_den"], g, 0, 6.25, 1.25, nhom="dong", smooth=True)
    empty("MOC_to_nhiem_vu", G((0, 4.2, .35), 0, g), 0, 0, 0,
          {"vai_tro": "papers: 16 tờ nhiệm vụ 3D (sync trong world.js)"})


# =================================================================== HỘI QUÁN — helpers
def build_s_board(g):
    nh = "bang_hang_s"
    B(g, 5.2, 2.9, .32, 0, 0, 0, S.MATS_G["dong"], nh, .06, "bang_hang_s_khung")
    B(g, 4.6, 2.4, .22, 0, 0, .1, S.MATS_G["go_sam"], nh, .04, "bang_hang_s_nen")
    for sx in (-2.6, 2.6):
        for sy in (-1.45, 1.45):
            put("bang_hang_s_dinh", bm_sphere(.16, 10, 6), S.MATS_G["dong"], g, sx, sy, .2, nhom=nh, smooth=True)


def build_crest(g):
    """Phù điêu logo: lưới 96x96 dịch cao theo độ sáng ảnh logo."""
    import os
    nh = "huy_hieu"
    R = 1.75
    N = 96
    bm = bmesh.new()
    bmesh.ops.create_grid(bm, x_segments=N, y_segments=N, size=1.0)
    mx = max(abs(v.co.x) for v in bm.verts) or 1.0
    for v in bm.verts:
        v.co = Vector((v.co.x / mx * R, v.co.y / mx * R, 0))
    uvl = bm.loops.layers.uv.new("UVMap")
    px = None
    if os.path.exists(S.LOGO):
        img = bpy.data.images.load(S.LOGO, check_existing=True)
        import numpy as np
        w, h = img.size
        px = np.array(img.pixels[:], dtype=np.float32).reshape(h, w, 4)
    for f in bm.faces:
        for lp in f.loops:
            lp[uvl].uv = ((lp.vert.co.x / R + 1) / 2, (lp.vert.co.y / R + 1) / 2)
    for v in bm.verts:
        u, vv = (v.co.x / R + 1) / 2, (v.co.y / R + 1) / 2
        r = math.hypot(v.co.x, v.co.y)
        hgt = 0.0
        if px is not None:
            acc = 0.0
            for du in (-1, 0, 1):
                for dv in (-1, 0, 1):
                    xi = min(px.shape[1] - 1, max(0, int(u * (px.shape[1] - 1)) + du * 2))
                    yi = min(px.shape[0] - 1, max(0, int(vv * (px.shape[0] - 1)) + dv * 2))
                    c = px[yi, xi]
                    acc += 0.3 * c[0] + 0.55 * c[1] + 0.15 * c[2]
            hgt = (acc / 9) * 0.22
        if r > R * 0.97:
            hgt = 0.0
        v.co.z = hgt
    for f in bm.faces:
        f.smooth = True
    put("huy_hieu_phu_dieu", bm, S.MATS_G["logo"], g, 0, 0, 0.05, nhom=nh)
    put("huy_hieu_khung", bm_torus(R * 1.0, .16, 64, 10), S.MATS_G["dong"], g, 0, 0, .12, nhom=nh, smooth=True)
    put("huy_hieu_nen", bm_cyl(R * 1.08, R * 1.08, .15, 48), S.MATS_G["da_toi"], g,
        0, 0, -0.02, rx=math.pi / 2, nhom=nh, bevel=.04)


def _guild_gate_crest(g, M, nh):
    """Cổng chính + huy hiệu + mái hội quán + ống khói + cửa sổ mái + ban công Hạng S."""
    B(g, 5.6, 5.1, .42, 0, 3.7, 8.2, M["go_sam"], nh, .05, "hq_cong")
    for k in range(-4, 5):
        B(g, .5, 4.9, .12, k * .6, 3.7, 8.45, M["go"], nh, .03, "hq_van_cong")
    for k in (-1.4, 1.4):
        for yy in (2.2, 3.6, 5.0):
            B(g, 2.4, .14, .1, k, yy, 8.55, M["sat"], nh, .02, "hq_nep_sat")
    arch = [(math.cos(a) * 2.8, math.sin(a) * 2.8) for a in [i * math.pi / 24 for i in range(25)]]
    put("hq_vom_cong", bm_prism(arch, .42), M["go_sam"], g, 0, 6.25, 8.2, nhom=nh, bevel=.04)
    ring = ([(math.cos(a) * 3.3, math.sin(a) * 3.3) for a in [i * math.pi / 24 for i in range(25)]]
            + [(math.cos(a) * 2.85, math.sin(a) * 2.85) for a in [math.pi - i * math.pi / 24 for i in range(25)]])
    put("hq_vom_da", bm_prism(ring, .6), M["da"], g, 0, 6.25, 8.3, nhom=nh, bevel=.05)
    for sx in (-3.05, 3.05):
        B(g, .55, 5.1, .6, sx, 3.7, 8.3, M["da"], nh, .05, "hq_khung_cong")
    build_crest(G((0, 14.7, 9.62), 0, g, s=1.35))
    roof_gable(g, 29.8, 9.4, 19.2, 0, 11.0, 0, M["ngoi"], M["vua"], nh, name="hq_mai")
    for sx in (-8.8, 8.8):
        B(g, 1.8, 4.2, 1.8, sx, 17.5, -5.2, M["da"], nh, .07, "hq_ong_khoi")
        B(g, 2.2, .4, 2.2, sx, 19.7, -5.2, M["da"], nh, .05, "hq_ong_khoi_dinh")
    for dx in (-7.5, 7.5):
        B(g, 2.6, 2.2, 2.6, dx, 13.8, 5.9, M["vua"], nh, .05, "hq_cua_mai")
        roof_gable(g, 3.1, 1.8, 3.1, dx, 14.9, 5.9, M["ngoi"], M["vua"], nh, thick=.18, over=.25, name="hq_cua_mai_mai")
        window(g, dx, 13.8, 7.2, 1.1, 1.3, nh, name="hq_cua_so_mai")
    B(g, 12.6, .5, 3.4, 0, 6.65, 9.8, M["go"], nh, .05, "hq_ban_cong_san")
    for x in [-5.8 + k * 1.16 for k in range(11)]:
        put("hq_ban_cong_con_tien", bm_cyl(.09, .11, 1.15, 8), M["go"], g, x, 7.45, 11.3, nhom=nh)
    B(g, 12.6, .25, .3, 0, 8.05, 11.3, M["go"], nh, .05, "hq_ban_cong_tay_vin")
    for x in (-5.8, 5.8):
        B(g, .6, 3.0, .6, x, 5.2, 11.3, M["go"], nh, .05, "hq_ban_cong_cot")
        put("hq_ban_cong_con_son", bm_box(.4, .4, 2.6), M["go"], g, x, 6.1, 9.9, rx=-.5, nhom=nh, bevel=.04)
    build_s_board(G((0, 8.5, 8.55), 0, g))


def _guild_tower(g, M, nh):
    """Tháp chuông giữa + mặt đồng hồ + kim thu lôi + thiên cầu + ngọc sắc lệnh."""
    B(g, 8.8, 15.2, 8.8, 0, 17.6, -1.5, M["vua"], nh, .08, "hq_thap")
    for sx in (-4.4, 4.4):
        for sz in (2.9, -5.9):
            B(g, .65, 15.2, .65, sx, 17.6, sz, M["go"], nh, .05, "hq_thap_cot")
    for yy in (12.0, 18.5, 24.8):
        B(g, 9.2, .45, 9.2, 0, yy, -1.5, M["go"], nh, .05, "hq_thap_dai")
    for side in range(4):
        a = side * math.pi / 2
        tg = G((0, 0, -1.5), a, g)
        window(tg, 0, 20.5, 4.45, 1.8, 2.6, nh, name="hq_thap_cua_so")
    put("hq_dong_ho_khung", bm_cyl(2.15, 2.15, .3, 32), M["dong"], g, 0, 22.6, 2.95, rx=math.pi / 2, nhom=nh, bevel=.04)
    put("PBR_mat_dong_ho", bm_cyl(1.9, 1.9, .1, 32),
        mat_pbr("MD_mat_dong_ho", "#e8c48a", .3, 0, None, emit="#ff9a40", emit_str=1.1),
        g, 0, 22.6, 3.12, rx=math.pi / 2, nhom="pbr")
    roof_cone(g, 7.1, 8.8, 0, 29.4, -1.5, M["ngoi"], nh, seg=8, finial=False, name="hq_thap_mai")
    put("hq_thap_kim", bm_cyl(.12, .22, 7.4, 8), M["sat"], g, 0, 36.2, -1.5, nhom=nh)
    ag = G((0, 35.0, 4.3), 0, g)
    put("DONG_vong_thien_cau_1", bm_torus(2.35, .12, 48, 10), M["d_dong"], ag, nhom="dong", smooth=True)
    put("DONG_vong_thien_cau_2", bm_torus(1.72, .1, 40, 10), M["d_dong"], ag, nhom="dong", smooth=True)
    put("DONG_ngoc_sac_lenh", bm_octa(0.95), M["d_ngoc"], ag, nhom="dong",
        extra={"trang_thai": "đỏ 0xff4d63 khi có sắc lệnh chờ, xanh 0x4be37a khi không (sync trong world.js)"})


def _guild_round_towers(g, M, nh):
    """2 tháp tròn hai bên + cờ + biển hiệu + đèn lồng."""
    for sx in (-15.2, 15.2):
        put("hq_thap_tron", bm_cyl(3.0, 3.35, 17.2, 28), M["vua"], g, sx, 9.2, 7.8, nhom=nh, bevel=.05, smooth=True)
        put("hq_thap_tron_chan", bm_cyl(3.5, 3.7, 1.6, 28), M["da"], g, sx, 1.4, 7.8, nhom=nh, bevel=.06, smooth=True)
        for yy in (6.0, 12.5):
            put("hq_thap_tron_dai", bm_cyl(3.12, 3.12, .35, 28), M["da"], g, sx, yy, 7.8, nhom=nh, bevel=.04, smooth=True)
        roof_cone(g, 4.2, 7.8, sx, 21.4, 7.8, M["ngoi"], nh, seg=24, name="hq_thap_tron_mai")
        window(g, sx, 13.0, 10.95, 1.1, 1.8, nh, name="hq_thap_tron_cua_so")
        window(g, sx, 8.0, 10.95, 1.0, 1.6, nh, name="hq_thap_tron_cua_so")
        put("hq_cot_co", bm_cyl(.1, .12, 5.8, 8), M["go_sam"], g, sx, 27.4, 7.8, nhom=nh)
        put("DONG_co_ben", bm_grid_plane(3, 1.8, 8, 2), M["d_co"], g, sx + 1.6, 29.2, 7.8,
            nhom="dong", extra={"mau_theo": "guild.color"})
    put("DONG_co_chinh", bm_grid_plane(6.2, 3.6, 12, 2), M["d_co"], g, 3.2, 38.0, -1.5,
        nhom="dong", extra={"mau_theo": "guild.color"})
    put("DONG_bang_ron", bm_grid_plane(5.2, 7.2, 4, 6), M["d_co"], g, 0, 17.4, 3.0,
        nhom="dong", extra={"mau_theo": "guild.color"})
    put("DONG_bien_hieu", bm_box(8.2, 1.45, .12), M["d_bien"], g, 0, 11.3, 8.55,
        nhom="dong", extra={"noi_dung": "signTexture('Hội quán …') trong world.js"})
    B(g, 8.8, 1.8, .2, 0, 11.3, 8.45, M["go_sam"], nh, .04, "hq_bien_khung")
    for sx in (-4.0, 4.0):
        put("hq_den_moc", bm_box(.12, .9, .12), M["sat"], g, sx, 7.1, 8.6, nhom=nh)
        put("DONG_den_long_hq", bm_cyl(.3, .36, .95, 8), M["d_den"], g, sx, 6.2, 8.9, nhom="dong")
    empty("MOC_to_hang_s", G((0, 8.5, 8.55 + .28), 0, g), 0, 0, 0,
          {"vai_tro": "sPapers: tối đa 4 tờ Hạng S"})


def build_guild():
    g = G((0, 3.3, -14))
    nh = "hoiquan"
    M = S.MATS_G
    # bậc thang + nền + tường
    for i in range(6):
        B(g, 11.4 - i * .35, .48, 1.45, 0, -2.45 + i * .45, 16.0 - i * 1.15, M["da"], nh, .06, "hq_bac_thang")
    for sx in (-6.0, 6.0):
        B(g, 1.3, 1.6, 1.3, sx, -1.6, 15.2, M["da"], nh, .08, "hq_tru_lo_lua")
        put("hq_chau_lua", bm_cyl(.62, .38, .4, 16), M["sat"], g, sx, -.6, 15.2, nhom=nh, bevel=.03)
        put("PBR_than_lua", bm_sphere(.42, 12, 8), M["d_den"], g, sx, -.45, 15.2, s=(1, .6, 1), nhom="pbr", smooth=True)
    B(g, 32, 1.2, 21.5, 0, .6, 0, M["da"], nh, .1, "hq_nen")
    B(g, 26.4, 9.8, 16.2, 0, 6.1, 0, M["vua"], nh, .08, "hq_than")
    B(g, 26.8, .7, 16.6, 0, 1.55, 0, M["da"], nh, .06, "hq_chan_tuong")
    for sx in (-13.4, 13.4):
        for sz in (-5, 0, 5):
            B(g, 1.1, 8.2, 1.2, sx, 4.8, sz, M["da"], nh, .08, "hq_tru_chong")
            B(g, 1.4, .5, 1.5, sx, 9.0, sz, M["da"], nh, .06, "hq_tru_chong_dinh")
    for x in range(-12, 13, 3):
        B(g, .52, 9.8, .52, x, 6.1, 8.15, M["go"], nh, .05, "hq_cot_go")
    for x in (-10.5, -7.5, 7.5, 10.5):
        B(g, .3, 4.0, .25, x, 8.7, 8.2, M["go"], nh, .04, "hq_giang_cheo", rz=.65)
        B(g, .3, 4.0, .25, x, 8.7, 8.2, M["go"], nh, .04, "hq_giang_cheo", rz=-.65)
    B(g, 26.8, .6, .6, 0, 6.4, 8.2, M["go"], nh, .05, "hq_xa_ngang")
    B(g, 26.8, .6, .6, 0, 10.9, 8.2, M["go"], nh, .05, "hq_xa_ngang")
    # cửa sổ
    for x in (-9.2, -4.8, 4.8, 9.2):
        window(g, x, 3.8, 8.15, 1.6, 2.3, nh, name="hq_cua_so")
        window(g, x, 8.7, 8.15, 1.6, 2.3, nh, name="hq_cua_so")
    for sx in (-13.2, 13.2):
        for sz in (-2.5, 2.5):
            window(g, sx, 5.5, sz, 1.4, 2.2, nh, ry=math.pi / 2 * (1 if sx > 0 else -1), name="hq_cua_so_hong")
    _guild_gate_crest(g, M, nh)
    _guild_tower(g, M, nh)
    _guild_round_towers(g, M, nh)


# =================================================================== NHÀ — helpers
def _house_map_workshop(M, nh):
    """1) Xưởng Bản đồ (-23, -3)."""
    g = G((-23, max(0.7, island_h(-23, -3)), -3), 1.25)
    B(g, 6.4, 1.4, 6.0, 0, .7, 0, M["da"], nh, .08, "xuong_ban_do_nen")
    B(g, 5.6, 4.2, 5.2, 0, 3.5, 0, M["vua"], nh, .06, "xuong_ban_do_tang1")
    B(g, 6.2, 4.0, 5.8, 0, 7.4, 0, M["vua"], nh, .06, "xuong_ban_do_tang2")
    for x in (-2.9, -1, 1, 2.9):
        B(g, .3, 4.0, .3, x, 7.4, 2.95, M["go"], nh, .03, "xuong_ban_do_cot_go")
    B(g, 6.4, .35, .35, 0, 5.45, 2.95, M["go"], nh, .03, "xuong_ban_do_xa")
    window(g, -1.3, 7.6, 2.95, 1.0, 1.4, nh, name="xuong_ban_do_cua_so")
    window(g, 1.6, 3.6, 2.65, 1.0, 1.3, nh, name="xuong_ban_do_cua_so")
    roof_gable(g, 6.8, 3.6, 6.4, 0, 9.4, 0, M["ngoi_xanh"], M["vua"], nh, name="xuong_ban_do_mai")
    B(g, 2.8, 9.5, 2.8, 2.2, 6.2, 1.8, M["da"], nh, .07, "xuong_ban_do_thap")
    roof_cone(g, 2.2, 4.2, 2.2, 13.0, 1.8, M["dong_ri"], nh, seg=6, name="xuong_ban_do_mai_thap")
    put("PBR_mat_dong_ho_nho", bm_cyl(.95, .95, .18, 24),
        mat_pbr("MD_mat_dong_ho", "#ffd9a0", .3, 0, None, emit="#ffb05a", emit_str=2.5),
        g, 2.2, 9.6, 3.25, rx=math.pi / 2, nhom="pbr")
    put("xuong_ban_do_vanh_dong_ho", bm_torus(.98, .08, 32, 6), M["dong"], g, 2.2, 9.6, 3.32, nhom=nh, smooth=True)
    B(g, 1.5, 2.4, .18, -0.8, 2.2, 2.65, M["go_sam"], nh, .03, "xuong_ban_do_cua")
    B(g, 4.2, .25, 1.8, -0.5, 3.9, 3.3, M["ngoi"], nh, .04, "xuong_ban_do_mai_hien", rx=.35)


def _house_tavern(M, nh):
    """2) Quán Rượu Gió (23, -2)."""
    g = G((23, max(0.7, island_h(23, -2)), -2), -1.2)
    B(g, 7.2, 1.2, 6.0, 0, .6, 0, M["da"], nh, .08, "quan_ruou_nen")
    B(g, 6.6, 4.4, 5.4, -0.6, 3.4, 0, M["vua"], nh, .06, "quan_ruou_than")
    window(g, -2.2, 3.5, 2.75, 1.2, 1.4, nh, name="quan_ruou_cua_so")
    window(g, 0.6, 3.5, 2.75, 1.2, 1.4, nh, name="quan_ruou_cua_so")
    roof_gable(g, 7.4, 3.2, 6.0, -0.6, 5.6, 0, M["ngoi"], M["vua"], nh, name="quan_ruou_mai")
    put("quan_ruou_thap", bm_cyl(2.1, 2.6, 10.5, 24), M["vua"], g, 3.4, 5.4, 0, nhom=nh, bevel=.05, smooth=True)
    put("quan_ruou_thap_chan", bm_cyl(2.75, 2.85, 1.2, 24), M["da"], g, 3.4, .6, 0, nhom=nh, bevel=.05, smooth=True)
    roof_cone(g, 2.5, 3.6, 3.4, 12.4, 0, M["ngoi"], nh, seg=24, name="quan_ruou_mai_thap")
    window(g, 3.4, 6.5, 2.42, .9, 1.2, nh, name="quan_ruou_cua_so_thap")
    put("quan_ruou_truc", bm_cyl(.25, .25, 1.0, 10), M["sat"], g, 3.4, 9.2, 2.0, rx=math.pi / 2, nhom=nh)
    wg = G((3.4, 9.2, 2.4), 0, g)
    blades = bmesh.new()
    for i in range(4):
        rz = i * math.pi / 2
        for w, h, d, x, y, z in ((.22, 4.4, .16, 0, 2.2, 0), (1.1, 3.4, .06, .6, 2.5, .06)):
            b = bm_box(w, h, d)
            for v in b.verts:
                v.co = (Matrix.Rotation(rz, 3, "Z") @ (v.co + Vector((x, y, z))))
            tmp = bpy.data.meshes.new("tmp")
            b.to_mesh(tmp)
            b.free()
            blades.from_mesh(tmp)
            bpy.data.meshes.remove(tmp)
    put("DONG_canh_coi_xay", blades, S.MATS_G["d_go"], wg,
        nhom="dong", extra={"xoay": "rotation.z = -t*1.4 (hệ Three)"})
    put("DONG_canh_coi_xay_truc", bm_sphere(.35, 10, 6), S.MATS_G["d_dong"], wg, nhom="dong", smooth=True)
    for bx in (-2.4, -1.4):
        put("quan_ruou_thung", bm_cyl(.42, .42, 1.0, 14), M["go"], g, bx, 1.7, 3.1, nhom=nh, bevel=.04)
        for yy in (1.35, 2.05):
            put("quan_ruou_dai_thung", bm_cyl(.44, .44, .08, 14), M["sat"], g, bx, yy, 3.1, nhom=nh)


def _house_lighthouse(M, nh):
    """3) Hải đăng (-21, 21) + xưởng thuyền."""
    g = G((-21, max(0.4, island_h(-21, 21)), 21), 0.7)
    put("hai_dang_nen", bm_cyl(2.8, 3.4, 2.0, 24), M["da"], g, 0, 1.0, 0, nhom=nh, bevel=.06, smooth=True)
    for s in range(5):
        mt = M["vua"] if s % 2 == 0 else mat_pbr("M_son_do", "#6e1d18", .7, 0, "vua", "#3a0e0b", .8, .15)
        put("hai_dang_than", bm_cyl(2.3 - s * .18, 2.5 - s * .18, 2.2, 24), mt, g, 0, 3.1 + s * 2.2, 0, nhom=nh, smooth=True)
    put("hai_dang_ban_cong", bm_cyl(1.9, 1.9, .4, 24), M["go_sam"], g, 0, 13.2, 0, nhom=nh, bevel=.04)
    for k in range(12):
        a = k * math.pi / 6
        put("hai_dang_lan_can", bm_cyl(.05, .05, .8, 6), M["sat"],
            g, math.cos(a) * 1.8, 13.8, math.sin(a) * 1.8, nhom=nh)
    put("hai_dang_lan_can_vong", bm_torus(1.8, .05, 32, 6), M["sat"], g,
        0, 14.2, 0, rx=math.pi / 2, nhom=nh, smooth=True)
    put("DONG_den_hai_dang", bm_cyl(1.25, 1.25, 1.8, 16), M["d_hai_dang"], g, 0, 14.2, 0,
        nhom="dong", extra={"xoay": "beaconArm.rotation.y = t*0.9"})
    roof_cone(g, 1.9, 2.2, 0, 16.2, 0, M["ngoi"], nh, seg=16, name="hai_dang_mai")
    B(g, 5.4, 3.2, 4.6, 5.2, 1.6, 0, M["go"], nh, .05, "xuong_thuyen")
    for x in (3.0, 5.2, 7.4):
        B(g, .3, 3.2, .3, x, 1.6, 2.35, M["go_sam"], nh, .03, "xuong_thuyen_cot")
    roof_gable(g, 6.0, 2.2, 5.0, 5.2, 3.2, 0, M["ngoi_xanh"], M["go"], nh, name="xuong_thuyen_mai")


def _house_bookshop(M, nh):
    """4) Hiệu sách & nhà kính (22, 16)."""
    g = G((22, max(0.7, island_h(22, 16)), 16), -0.9)
    B(g, 6.2, 1.0, 5.6, 0, .5, 0, M["da"], nh, .08, "hieu_sach_nen")
    B(g, 5.6, 4.2, 5.0, -0.8, 3.1, 0, M["vua_hong"], nh, .06, "hieu_sach_than")
    window(g, -0.8, 3.3, 2.55, 1.6, 1.6, nh, name="hieu_sach_cua_so")
    roof_gable(g, 6.4, 3.4, 5.6, -0.8, 5.2, 0, M["ngoi_hong"], M["vua_hong"], nh, name="hieu_sach_mai")
    put("PBR_nha_kinh", bm_cyl(2.1, 2.1, 3.8, 24, caps=False),
        mat_pbr("MD_kinh_nha_kinh", "#9fd8e6", .08, 0, None, emit="#ffb062", emit_str=0.6, alpha=0.45),
        g, 3.0, 2.4, 0, nhom="pbr", smooth=True)
    dome = bm_sphere(2.1, 24, 12)
    bmesh.ops.delete(dome, geom=[v for v in dome.verts if v.co.z < -1e-4], context="VERTS")
    bmesh.ops.rotate(dome, verts=dome.verts, cent=(0, 0, 0), matrix=Matrix.Rotation(-math.pi / 2, 3, "X"))
    put("PBR_vom_kinh", dome, S.MATS["MD_kinh_nha_kinh"], g, 3.0, 4.3, 0, nhom="pbr", smooth=True)
    for k in range(8):
        a = k * math.pi / 4
        put("nha_kinh_khung", bm_box(.1, 3.8, .1), M["sat"],
            g, 3.0 + math.cos(a) * 2.1, 2.4, math.sin(a) * 2.1, nhom=nh)
    put("nha_kinh_vanh", bm_torus(2.12, .07, 32, 6), M["sat"], g, 3.0, 4.3, 0, rx=math.pi / 2, nhom=nh, smooth=True)
    put("nha_kinh_be", bm_cyl(2.3, 2.3, .4, 24), M["da"], g, 3.0, .7, 0, nhom=nh, bevel=.04)
    B(g, 1.2, 5.8, 1.2, -2.5, 4.6, -1.6, M["da"], nh, .06, "hieu_sach_ong_khoi")


def build_houses():
    M = S.MATS_G
    nh = "lang"
    _house_map_workshop(M, nh)
    _house_tavern(M, nh)
    _house_lighthouse(M, nh)
    _house_bookshop(M, nh)


# =================================================================== ĐÈN CỘT
def build_lamps():
    for i, (x, z) in enumerate([(-15, 0), (15, 0), (-14, 18), (14, 18), (-4, 30), (4, 30)]):
        y0 = max(0.5, island_h(x, z) - 0.2) if i >= 4 else 0.5
        g = G((x, y0, z))
        put("cot_den_chan", bm_cyl(.32, .42, .6, 8), S.MATS_G["da"], g, 0, .3, 0, nhom="lang", bevel=.03)
        put("cot_den_than", bm_cyl(.14, .19, 5.2, 8), S.MATS_G["sat"], g, 0, 2.6, 0, nhom="lang", smooth=True)
        B(g, 1.25, .2, .2, 0, 5.2, 0, S.MATS_G["sat"], "lang", .02, "cot_den_tay")
        put("cot_den_mu", bm_cyl(.05, .72, .45, 8), S.MATS_G["sat"], g, 0, 6.55, 0, nhom="lang")
        put("DONG_den_long", bm_cyl(.36, .3, .95, 8), S.MATS_G["d_den"], g, 0, 5.9, 0, nhom="dong", extra={"so": i})


# =================================================================== CẢNG
def build_harbor():
    nh = "lang"
    g = WORLD
    B(g, 4.4, .45, 14, 0, -0.8, 38, S.MATS_G["go"], nh, .04, "ben_cau_doc")
    B(g, 16, .45, 3.6, 0, -0.8, 44, S.MATS_G["go"], nh, .04, "ben_cau_ngang")
    for i in range(4):
        for s in (-1.8, 1.8):
            put("ben_coc", bm_cyl(.22, .26, 3.4, 8), S.MATS_G["go_sam"], g, s, -2.0, 33 + i * 3.2, nhom=nh)
    for s in (-7.6, 7.6):
        put("ben_coc", bm_cyl(.22, .26, 3.4, 8), S.MATS_G["go_sam"], g, s, -2.0, 44, nhom=nh)
    for k, (x, z, sail) in enumerate(((-12, 48, "#7a1620"), (14, 47, "#1f3d7a"), (28, 36, "#8a6a1a"))):
        bg = G((x, -1.9, z))
        hull = bm_box(2.7, 1.1, 6.2)
        for v in hull.verts:
            if v.co.z > 0:
                v.co.x *= 0.35
            if v.co.y < 0:
                v.co.x *= 0.7
        put("DONG_thuyen_%d" % (k + 1), hull, S.MATS_G["d_thuyen"], bg,
            nhom="dong", bevel=.08, extra={"chuyen_dong": "nhấp nhô y, lắc rotation.z"})
        put("DONG_thuyen_%d_cot" % (k + 1), bm_cyl(.12, .14, 6.4, 8), S.MATS_G["d_thuyen"], bg, 0, 3.7, 0, nhom="dong")
        put("DONG_thuyen_%d_buom" % (k + 1), bm_prism([(-1.9, 0), (0, 4.4), (1.9, 0)], .06),
            mat_pbr("MD_buom_%d" % k, sail, .85), bg, 0, 1.7, .3, ry=math.pi / 2, nhom="dong")


# =================================================================== NEO
def build_anchors():
    """Điểm neo cho g3.2: nhãn CSS2D, chỗ đứng nhân vật, góc camera."""
    for name, act, x, y, z in (
        ("bang_nhiem_vu", "quests", -10.5, 11.4, 6),
        ("dai_hoi_quan", "decrees", 0, 44, -14),
        ("ban_cong_hang_s", "questsS", 0, 11.8, -3.2),
        ("xuong_ban_do", "", -23, 15, -3),
        ("quan_ruou_gio", "", 23, 14.5, -2),
        ("dao_co_thu", "", -39, 26, 18),
    ):
        empty("MOC_nhan_" + name, WORLD, x, y, z, {"action": act} if act else None)
    for key, (x, z, y) in {
        "user": (0, 6, .72), "claude": (-4.8, 10, .7),
        "codex": (4.8, 12.5, .7), "gemini": (0, 14, .7),
    }.items():
        empty("MOC_nhan_vat_" + key, WORLD, x, y, z,
              {"action": "decrees" if key == "user" else "member:" + key})
    for name, (p, t) in {
        "all": ((74, 48, 92), (0, 7, -4)),
        "guild": ((22, 23, 36), (0, 16, -11)),
        "board": ((-4.5, 6.8, 14.5), (-10.5, 4.8, 6)),
    }.items():
        empty("MOC_camera_" + name, WORLD, *p, {"nhin_toi": list(t)})


# =================================================================== BIỂN
def build_ocean():
    S.MATS_G["bien"] = mat_bien()
    bm = bm_box(30000, .1, 30000)
    put("R_bien", bm, S.MATS_G["bien"], WORLD, 0, -2.25, 0, nhom="render")
