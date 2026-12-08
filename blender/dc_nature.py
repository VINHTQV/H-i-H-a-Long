# -*- coding: utf-8 -*-
"""
dc_nature — cây tán lá rời, đảo bay, cầu ánh sáng, thác nước.
"""
import bpy
import bmesh
import math
import random as _rnd

from mathutils import Vector
from mathutils import noise

import dc_state as S
from dc_math import G, WORLD, island_h, hashjs
from dc_mat import mat_pbr
from dc_mesh import (
    bm_box, bm_cyl, bm_sphere, bm_ico, bm_octa, bm_prism, bm_grid_plane,
    roughen, put, B, empty, roof_gable, roof_cone, window,
)


# =================================================================== CÂY
def bm_leaf_shell(sx, sy, sz, n, size, seed, fill=0.85, clumps=14):
    """Lá rời gom thành chùm quanh vỏ elip — viền tán lởm chởm."""
    R = _rnd.Random(seed)
    bm = bmesh.new()
    up = Vector((0, 1, 0))
    centers = []
    for _ in range(clumps):
        d = Vector((R.gauss(0, 1), R.gauss(0, 1) * 0.8 + 0.15, R.gauss(0, 1))).normalized()
        centers.append((
            d,
            Vector((d.x * sx, d.y * sy, d.z * sz)) * R.uniform(fill, 1.0),
            R.uniform(0.35, 0.6) * min(sx, sy, sz),
        ))
    for k in range(n):
        d0, c, cr = centers[k % clumps]
        off = Vector((R.gauss(0, 1), R.gauss(0, 1), R.gauss(0, 1)))
        off = off.normalized() * cr * R.random() ** 0.5
        p = c + off + d0 * cr * 0.4 * R.random()
        nrm = (d0 * 0.7 + off.normalized() * 0.6 + up * 0.35).normalized()
        t = nrm.cross(Vector((R.uniform(-1, 1), R.uniform(-1, 1), R.uniform(-1, 1))))
        if t.length < 1e-3:
            continue
        t.normalize()
        t = (t + d0 * 0.6).normalized()
        b = nrm.cross(t).normalized()
        L = size * R.uniform(0.7, 1.25)
        W = L * R.uniform(0.42, 0.55)
        v0 = bm.verts.new(p)
        v2 = bm.verts.new(p + t * L + nrm * L * 0.12)
        v1 = bm.verts.new(p + t * L * 0.45 + b * W / 2)
        v3 = bm.verts.new(p + t * L * 0.45 - b * W / 2 + nrm * L * 0.05)
        bm.faces.new((v0, v1, v2))
        bm.faces.new((v0, v2, v3))
    return bm


def leafy_canopy(g, x, y, z, sx, sy, sz, core_mat, leaf_mat, nh, seed, n=150, size=0.55):
    core = bm_ico(1, 2)
    roughen(core, .3, 1.7, seed)
    put("cay_tan_loi", core, core_mat, g, x, y, z, s=(sx * .62, sy * .62, sz * .62), nhom=nh, smooth=True)
    put("cay_la", bm_leaf_shell(sx, sy, sz, n, size, seed), leaf_mat, g, x, y, z, nhom=nh)


def bm_fir_tier(R, h, spikes, seed):
    """Một tầng cành thông: nón hình sao, đầu cành rủ xuống, lệch ngẫu nhiên."""
    rr = _rnd.Random(seed)
    bm = bmesh.new()
    apex = bm.verts.new((0, h * 0.5, 0))
    ring = []
    for k in range(spikes * 2):
        a = k * math.pi / spikes + rr.uniform(-.08, .08)
        tip = k % 2 == 0
        r = R * (rr.uniform(0.9, 1.1) if tip else 0.5)
        yv = -h * 0.5 - (h * 0.22 if tip else -h * 0.05) + rr.uniform(-.05, .05)
        ring.append(bm.verts.new((math.cos(a) * r, yv, math.sin(a) * r)))
    cen = bm.verts.new((0, -h * 0.35, 0))
    for k in range(len(ring)):
        a, b = ring[k], ring[(k + 1) % len(ring)]
        bm.faces.new((apex, b, a))
        bm.faces.new((cen, a, b))
    bmesh.ops.subdivide_edges(bm, edges=[e for e in bm.edges if apex in e.verts], cuts=1)
    roughen(bm, .06 * R, 2.5, seed)
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    return bm


def build_trees():
    n = 0
    for i in range(36):
        ang = hashjs(i, 11) * math.pi * 2
        rad = 18.5 + hashjs(i, 17) * 20
        x, z = math.cos(ang) * rad, math.sin(ang) * rad
        y = island_h(x, z)
        if y < 0.3 or y > 7.5 or (abs(x) < 16 and -24 < z < 26) or (abs(x) < 6 and z > 20):
            continue
        if (math.hypot(x + 23, z + 3) < 6 or math.hypot(x - 23, z + 2) < 6
                or math.hypot(x + 21, z - 21) < 6 or math.hypot(x - 22, z - 16) < 6):
            continue
        sc = 0.85 + hashjs(x, z) * 0.4
        g = G((x, y, z), hashjs(z, i) * 6, s=sc)
        n += 1
        kind = "thong" if (y > 3.2 or z < -18) else "dao" if i % 4 == 0 else "soi"
        if kind == "thong":
            put("cay_than", bm_cyl(.18, .42, 6.2, 8), S.MATS_G["go_sam"], g, 0, 3.1, 0, nhom="cay", smooth=True)
            for t in range(6):
                R2 = 2.1 - t * .32
                h2 = 1.5 - t * .12
                put("cay_thong_tang", bm_fir_tier(R2, h2, 9 - t // 2, i * 10 + t),
                    S.MATS_G["la_thong"], g, 0, 1.9 + t * 0.95, 0, ry=t * .55, nhom="cay")
        else:
            put("cay_than", bm_cyl(.32, .7, 3.0, 8), S.MATS_G["go"], g, 0, 1.5, 0, nhom="cay", smooth=True)
            lm = S.MATS_G["la_dao"] if kind == "dao" else S.MATS_G["la"]
            lc = S.MATS_G["la_dao_loi"] if kind == "dao" else S.MATS_G["la_loi"]
            for k, (bx, bz, rx_, rz_) in enumerate(((-0.6, 0.4, 0.45, 0.5), (0.65, -0.3, -0.4, -0.5), (0.1, -0.6, -0.5, 0.2))):
                put("cay_canh", bm_cyl(.12, .26, 2.4, 6), S.MATS_G["go"], g,
                    bx, 3.0, bz, rx=rx_, rz=rz_, nhom="cay", smooth=True)
                leafy_canopy(g, bx * 2.1, 4.2, bz * 2.1, 1.45, 1.05, 1.45, lc, lm, "cay", i * 7 + k, n=520, size=.3)
            leafy_canopy(g, 0, 4.8, 0, 1.8, 1.25, 1.8, lc, lm, "cay", i * 7 + 5, n=700, size=.32)
    S.log("cây:", n)


# =================================================================== ĐẢO BAY
def build_floating():
    M = S.MATS_G

    def isle(cx, cy, cz, rx, rz, depth, nh, name):
        g = G((cx, cy, cz))
        top = bm_cyl(rx, rx * .94, 1.7, 40)
        roughen(top, .25, .4, cx)
        for v in top.verts:
            v.co.z *= rz / rx
        put(name + "_mat", top, M["dat"], g, nhom=nh, smooth=True)
        rock = bm_cyl(0.0, rx * .92, depth, 24)
        for v in rock.verts:
            v.co.z *= rz / rx
            n = noise.noise(v.co * .35 + Vector((cx, 0, 0)))
            v.co.x += n * 1.4
            v.co.z += noise.noise(v.co * .4 + Vector((0, 5, 0))) * 1.4
        bmesh.ops.subdivide_edges(rock, edges=rock.edges[:], cuts=1, use_grid_fill=True)
        roughen(rock, .5, .5, cy)
        put(name + "_vach_da", rock, M["da_toi"], g, 0, -depth / 2 - .75, 0, rx=math.pi, nhom=nh, smooth=True)
        put("PBR_" + name + "_tinh_the", bm_octa(1.9), M["d_tinh_the"], g, 0, -depth - 1.3, 0, nhom="pbr")
        return g

    ge = isle(41, 14.5, -22, 13.5, 10.5, 14.5, "dao_ky_tuc_xa", "dao_ky_tuc_xa")
    dg = G((0, .85, 0), -.38, ge)
    nh = "dao_ky_tuc_xa"
    B(dg, 13, 7.6, 8.6, 0, 3.8, 0, M["vua_hong"], nh, .08, "ky_tuc_xa_than")
    B(dg, 13.4, .6, 9.0, 0, .3, 0, M["da"], nh, .05, "ky_tuc_xa_chan")
    roof_gable(dg, 14.4, 4.7, 9.8, 0, 7.6, 0, M["ngoi_hong"], M["vua_hong"], nh, name="ky_tuc_xa_mai")
    for f in range(2):
        for k in range(-2, 3):
            if f == 0 and k == 0:
                continue
            window(dg, k * 2.4, 2.3 + f * 3.2, 4.35, 1.2, 1.4, nh, name="ky_tuc_xa_cua_so")
    B(dg, 2.0, 2.9, .3, 0, 1.45, 4.4, M["go_sam"], nh, .04, "ky_tuc_xa_cua")
    put("DONG_thac_dao_bay", bm_grid_plane(2.6, 17.5, 1, 6), M["d_thac"],
        G((-7.5, -8.8, 5.5), -.6, ge), nhom="dong")
    gw = isle(-39, 11.5, 18, 11.8, 11.8, 13.5, "dao_co_thu", "dao_co_thu")
    nh = "dao_co_thu"
    for b in range(4):
        a = b * math.pi / 2
        put("co_thu_re", bm_cyl(.45, .85, 5.2, 10), M["go"], gw,
            math.cos(a), 2.6, math.sin(a), rx=math.sin(a) * .25, rz=-math.cos(a) * .25, nhom=nh, smooth=True)
    put("co_thu_than", bm_cyl(.95, 1.75, 8.5, 12), M["go"], gw, 0, 4.5, 0, nhom=nh, smooth=True)
    cols = [M["la_dao"], mat_pbr("M_la_tim", "#6d5a8c", .8, 0, "vua", "#352a48", 2.0, .4), M["la_dao"]]
    for k in range(12):
        ang = (k / 12) * math.pi * 2
        rad = 0 if k == 0 else 3.8
        sc = 4.4 if k == 0 else 2.8
        if k:
            put("co_thu_canh", bm_cyl(.18, .45, 4.6, 8), M["go"], gw,
                math.cos(ang) * 2.0, 8.6 + (k % 3) * .5, math.sin(ang) * 2.0,
                rx=math.sin(ang) * .9, rz=-math.cos(ang) * .9, nhom=nh, smooth=True)
        leafy_canopy(gw, math.cos(ang) * rad, 9.2 + (k % 3) * 1.1, math.sin(ang) * rad,
                     sc, sc * .8, sc, M["la_dao_loi"], cols[k % 3], nh, 500 + k,
                     n=1400 if k == 0 else 650, size=.45)
    empty("MOC_nhan_dao_ky_tuc_xa", WORLD, 41, 28, -22, {"action": "tasks"})


# =================================================================== CẦU ÁNH SÁNG
def build_bridges():
    def tube(name, pts, mat):
        bm = bmesh.new()
        P = [Vector(p) for p in pts]
        samples = [
            P[0] * (2 * t - 1) * (t - 1) + P[1] * (-4 * t * (t - 1)) + P[2] * t * (2 * t - 1)
            for t in [i / 24 for i in range(25)]
        ]
        rings = []
        for i, c in enumerate(samples):
            d = (samples[min(i + 1, 24)] - samples[max(i - 1, 0)]).normalized()
            side = d.cross(Vector((0, 1, 0))).normalized()
            up = side.cross(d).normalized()
            ring = [
                bm.verts.new(c + side * math.cos(a) * .85 + up * math.sin(a) * .21)
                for a in [j * math.pi / 4 for j in range(8)]
            ]
            rings.append(ring)
        for i in range(24):
            for j in range(8):
                bm.faces.new((rings[i][j], rings[i + 1][j], rings[i + 1][(j + 1) % 8], rings[i][(j + 1) % 8]))
        put(name, bm, mat, WORLD, nhom="pbr", smooth=True)

    tube("PBR_cau_anh_sang_tay", [(-17, 1.3, 10), (-23.5, 6.2, 13), (-30, 12.2, 15.5)], S.MATS_G["d_cau_hong"])
    tube("PBR_cau_anh_sang_dong", [(16, 2.9, -10), (23.5, 8.8, -13.5), (31, 14.8, -17.5)], S.MATS_G["d_cau_lam"])


# =================================================================== THÁC
def build_waterfalls():
    for wx, wy, wz, wh, ww, ry in ((-16, 8.6, -23.5, 11.8, 3.8, .25), (16, 8.0, -22.5, 11.0, 3.4, -.25)):
        put("DONG_thac_nuoc", bm_grid_plane(ww, wh, 1, 6), S.MATS_G["d_thac"],
            G((wx, wy - wh / 2 + 1, wz), ry), nhom="dong")
