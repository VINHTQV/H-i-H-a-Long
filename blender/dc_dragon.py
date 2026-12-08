# -*- coding: utf-8 -*-
"""
dc_dragon — Rồng Ngũ hành (chỉ dùng để render ảnh, không có trong GLB).
"""
import bpy
import bmesh
import math

from mathutils import Matrix, Vector

import dc_state as S
from dc_math import G, C
from dc_mat import mat_pbr
from dc_mesh import bm_box, bm_cyl, bm_sphere, bm_ico, bm_octa, bm_prism, roughen, put, B
from dc_scene import light


# =================================================================== DỮ LIỆU RỒNG
T_RONG = 64.3   # thời điểm đặt rồng: cả 5 con trong khung toàn cảnh

DRAGONS = [
    dict(id="hoa", ten="Hỏa Long", main="#d92638", mid="#c41e32", dark="#5c0912",
         ridge="#690e1a", belly="#f3c25b", horn="#2b1b16", tip="#f2dfba",
         wing="#e83b28", wingEm="#9e1b04", eye="#ffb800",
         hornS="sweep", ridgeS="spike", tail="flameSpear",
         scale=1.36, metal=.35, rough=.34, orbit=(0, -10, 35, 18, 43, 4.2, .24, True, 0.0), breath=True),
    dict(id="thuy", ten="Thủy Long", main="#1b8be0", mid="#1478c9", dark="#07325c",
         ridge="#0b467a", belly="#c8f1ff", horn="#7de6ff", tip="#e8fbff",
         wing="#29a8f2", wingEm="#0a5ea8", eye="#7affff",
         hornS="wave", ridgeS="fin", tail="caudalFin",
         scale=1.22, metal=.28, rough=.24, orbit=(0, 16, 36, 23, 19, 2.5, -.21, False, 1.3)),
    dict(id="moc", ten="Mộc Long", main="#2ea855", mid="#238f48", dark="#0d421f",
         ridge="#16592b", belly="#d4ed93", horn="#5c3b22", tip="#e4f7c8",
         wing="#4bc768", wingEm="#1b7a38", eye="#aaff55",
         hornS="antler", ridgeS="leaf", tail="leafSpade",
         scale=1.18, metal=.15, rough=.42, orbit=(-16, 6, 27, 22, 27, 3.1, .20, False, 2.6)),
    dict(id="kim", ten="Kim Long", main="#ecc344", mid="#d6a52b", dark="#6e4f09",
         ridge="#8a6612", belly="#f5f7fc", horn="#d8e1ed", tip="#ffffff",
         wing="#f5cf58", wingEm="#a67408", eye="#fff2a6",
         hornS="blade", ridgeS="blade", tail="halberd",
         scale=1.25, metal=.84, rough=.18, orbit=(16, -12, 28, 22, 36, 3.5, .23, False, 4.0)),
    dict(id="tho", ten="Thổ Long", main="#9e6334", mid="#8a5328", dark="#3b200d",
         ridge="#4d311f", belly="#e6b467", horn="#3b2d26", tip="#f2d69b",
         wing="#b56d31", wingEm="#6e3509", eye="#ffa229",
         hornS="bull", ridgeS="boulder", tail="mace",
         scale=1.30, metal=.25, rough=.55, orbit=(0, -2, 42, 31, 30, 2.7, -.17, False, 5.1)),
]


# =================================================================== HELPERS TOÁN HỌC RỒNG
def dragon_pose(cfg, t=T_RONG):
    """Vị trí + hướng y hệt vòng lặp animate trong world.js."""
    cx, cz, rx, rz, alt, amp, spd, f8, ph = cfg["orbit"]
    a = t * spd + ph
    da = 0.05 * (1 if spd > 0 else -1)
    x = cx + math.cos(a) * rx
    z = cz + (math.sin(2 * a) if f8 else math.sin(a)) * rz
    nx = cx + math.cos(a + da) * rx
    nz = cz + (math.sin(2 * (a + da)) if f8 else math.sin(a + da)) * rz
    py = alt + math.sin(t * .85 + ph) * amp
    ny = alt + math.sin((t + .2) * .85 + ph) * amp
    ry = math.atan2(nx - x, nz - z)
    rxr = math.atan2(py - ny, 2.2) * .42
    rzr = (1 if spd > 0 else -1) * (math.sin(a * 2) * .28 if f8 else .16)
    return (x, py, z), ry, rxr, rzr


def catmull(pts, n):
    P = [pts[0]] + pts + [pts[-1]]
    segs = len(pts) - 1
    out = []
    for i in range(n + 1):
        u = i / n * segs
        k = min(int(u), segs - 1)
        t = u - k
        p0, p1, p2, p3 = P[k], P[k + 1], P[k + 2], P[k + 3]
        out.append(0.5 * ((2 * p1) + (-p0 + p2) * t
                          + (2 * p0 - 5 * p1 + 4 * p2 - p3) * t * t
                          + (-p0 + 3 * p1 - 3 * p2 + p3) * t ** 3))
    return out


def bm_sweep(pts, rfn, n=40, rseg=12, sy=1.0, cap=True):
    """Ống liền quét theo đường cong mượt, bán kính đổi theo rfn(u)."""
    c = catmull([Vector(p) for p in pts], n)
    bm = bmesh.new()
    rings = []
    side = None
    for i, p in enumerate(c):
        d = (c[min(i + 1, n)] - c[max(i - 1, 0)]).normalized()
        if side is None:
            ref = Vector((0, 1, 0)) if abs(d.y) < .9 else Vector((1, 0, 0))
            side = d.cross(ref).normalized()
        else:
            side = (side - d * side.dot(d)).normalized()
        up = side.cross(d).normalized()
        r = max(.015, rfn(i / n))
        rings.append([
            bm.verts.new(p + side * math.cos(a) * r + up * math.sin(a) * r * sy)
            for a in [j * 2 * math.pi / rseg for j in range(rseg)]
        ])
    for i in range(n):
        a, b = rings[i], rings[i + 1]
        for j in range(rseg):
            bm.faces.new((a[j], a[(j + 1) % rseg], b[(j + 1) % rseg], b[j]))
    if cap:
        for ring in (rings[0], rings[-1]):
            ctr = bm.verts.new(sum((v.co for v in ring), Vector()) / rseg)
            for j in range(rseg):
                bm.faces.new((ring[j], ring[(j + 1) % rseg], ctr))
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    return bm, c


def bm_membrane(outline):
    bm = bmesh.new()
    f = bm.faces.new([bm.verts.new(p) for p in outline])
    bmesh.ops.triangulate(bm, faces=[f])
    bmesh.ops.subdivide_edges(bm, edges=bm.edges[:], cuts=1)
    return bm


def lerp_tab(tab, u):
    for (u0, r0), (u1, r1) in zip(tab, tab[1:]):
        if u <= u1:
            k = (u - u0) / (u1 - u0)
            k = k * k * (3 - 2 * k)
            return r0 + (r1 - r0) * k
    return tab[-1][1]


def _squash(bm, sx, sy, sz):
    for v in bm.verts:
        v.co = Vector((v.co.x * sx, v.co.y * sy, v.co.z * sz))
    return bm


# =================================================================== BUILD_DRAGON helpers
def _dragon_ridges(g, i, cfg, rt, rdg, hrn, mem, bel, curve):
    """Tấm giáp bụng + gai lưng theo hành."""
    nh = "rong"
    for k in range(9):
        u = .42 + k * .05
        p = curve[int(u * 72)]
        r = lerp_tab(rt, u)
        put("rong_" + i + "_giap_bung", bm_sphere(1, 12, 6), bel, g,
            p.x, p.y - r * .78, p.z, s=(r * .85, r * .28, r * .55), nhom=nh, smooth=True)
    st = cfg["ridgeS"]
    for k in range(18):
        u = .08 + k * .05
        if u > .97:
            break
        p = curve[int(u * 72)]
        r = lerp_tab(rt, u)
        h = .35 + r * .75
        flat = st in ("fin", "blade")
        if st == "fin":
            bm = bm_prism([(-.35 * h, 0), (.1 * h, h * 1.1), (.45 * h, 0)], .06)
            m = mem
        elif st == "blade":
            bm = bm_prism([(-.2 * h, 0), (.35 * h, h * 1.3), (.3 * h, 0)], .07)
            m = hrn
        elif st == "leaf":
            bm = _squash(bm_cyl(0, .3 * h, h * 1.05, 4), .35, 1, 1.4)
            m = mem
        elif st == "boulder":
            bm = bm_ico(.32 * h, 1)
            roughen(bm, .1, 3, k)
            m = rdg
        else:
            bm = bm_cyl(0, .2 * h, h, 6)
            m = rdg
        put("rong_" + i + "_gai", bm, m, g,
            p.x, p.y + r * .88, p.z, rx=0 if flat else -.55, ry=math.pi / 2 if flat else 0,
            nhom=nh, smooth=not flat)


def _build_horn(g, i, sd, hs, hrn, mem, nh):
    """Xây sừng cho một bên đầu."""
    if hs == "antler":
        for pts, r0 in (
            ([(sd * .45, 3.4, 6.5), (sd * .9, 4.3, 5.9), (sd * 1.35, 5.0, 5.0)], .2),
            ([(sd * .8, 4.1, 6.0), (sd * 1.4, 4.6, 6.5)], .12),
            ([(sd * 1.1, 4.7, 5.5), (sd * 1.75, 4.9, 5.8)], .1),
        ):
            bm, _ = bm_sweep(pts, lambda u, r0=r0: r0 * (1 - u * .8), n=10, rseg=8)
            put("rong_" + i + "_sung", bm, hrn, g, nhom=nh, smooth=True)
    elif hs == "bull":
        bm, _ = bm_sweep(
            [(sd * .5, 3.35, 6.6), (sd * 1.45, 3.7, 6.8), (sd * 1.25, 4.1, 7.7)],
            lambda u: .3 * (1 - u * .85), n=12, rseg=8)
        put("rong_" + i + "_sung", bm, hrn, g, nhom=nh, smooth=True)
    elif hs == "blade":
        put("rong_" + i + "_sung",
            bm_prism([(0, 0), (2.4, .45), (2.2, .1)], .1),
            hrn, g, sd * .58, 3.5, 6.4, ry=math.pi / 2 + sd * .2, rx=.3, nhom=nh)
    elif hs == "wave":
        bm, _ = bm_sweep(
            [(sd * .45, 3.4, 6.5), (sd * 1.0, 3.95, 5.7), (sd * .75, 4.4, 4.7)],
            lambda u: .2 * (1 - u * .85), n=12, rseg=8)
        put("rong_" + i + "_sung", bm, hrn, g, nhom=nh, smooth=True)
        put("rong_" + i + "_vay_ma",
            bm_prism([(0, 0), (-.9, .5), (-1.1, -.3)], .05),
            mem, g, sd * .78, 2.9, 6.3, ry=math.pi / 2, nhom=nh)
    else:
        bm, _ = bm_sweep(
            [(sd * .45, 3.4, 6.5), (sd * .85, 4.05, 5.6), (sd * 1.2, 4.5, 4.5)],
            lambda u: .24 * (1 - u * .86), n=12, rseg=8)
        put("rong_" + i + "_sung", bm, hrn, g, nhom=nh, smooth=True)


def _dragon_head_horns(g, i, cfg, scl, rdg, hrn, tip, eye, mem):
    """Đầu (sọ, mõm, hàm) + mắt + răng + sừng hai bên."""
    nh = "rong"
    put("rong_" + i + "_so", bm_sphere(1, 20, 12), scl, g, 0, 2.85, 6.7, s=(.88, .74, 1.05), nhom=nh, smooth=True)
    mz, _ = bm_sweep([(0, 2.95, 7.1), (0, 2.75, 8.2), (0, 2.45, 9.2)],
                     lambda u: .62 - u * .32, n=10, rseg=12, sy=.62)
    put("rong_" + i + "_mom", mz, scl, g, nhom=nh, smooth=True)
    jw, _ = bm_sweep([(0, 2.35, 7.0), (0, 1.95, 8.0), (0, 1.55, 8.8)],
                     lambda u: .45 - u * .25, n=10, rseg=10, sy=.5)
    put("rong_" + i + "_ham", jw, scl, g, nhom=nh, smooth=True)
    hs = cfg["hornS"]
    for sd in (-1, 1):
        B(g, .32, .22, 1.0, sd * .5, 3.38, 7.1, rdg, nh, .05, "rong_" + i + "_may",
          rx=.2, ry=sd * -.25, rz=sd * .35)
        put("rong_" + i + "_mat", bm_sphere(.15, 12, 8), eye, g,
            sd * .55, 3.15, 7.35, s=(.7, .75, 1.25), nhom=nh, smooth=True)
        for k in range(4):
            put("rong_" + i + "_rang", bm_cyl(0, .06, .26, 5), tip,
                g, sd * (.32 - k * .04), 2.55, 7.9 + k * .32, rx=math.pi, nhom=nh)
            put("rong_" + i + "_rang", bm_cyl(0, .05, .2, 5), tip,
                g, sd * (.25 - k * .03), 2.05, 7.7 + k * .28, nhom=nh)
        _build_horn(g, i, sd, hs, hrn, mem, nh)
        if hs != "wave":
            bm, _ = bm_sweep([(sd * .7, 2.9, 6.5), (sd * 1.15, 3.0, 5.7)],
                              lambda u: .14 * (1 - u * .8), n=6, rseg=6)
            put("rong_" + i + "_sung_ma", bm, hrn, g, nhom=nh, smooth=True)


def _dragon_wings(g, i, rdg, tip, mem):
    """Xây cánh rồng (xương tay + 4 ngón + màng cánh) cho cả hai bên."""
    nh = "rong"
    for sd in (-1, 1):
        sh = Vector((sd * .95, 1.0, 1.4))
        lift = .55
        R1 = Matrix.Rotation(sd * lift, 4, "Z")
        R2 = Matrix.Rotation(-sd * .35, 4, "Z")

        def W(p, outer=False, sh=sh, R1=R1, R2=R2):
            v = R1 @ (Vector(p) - sh)
            if outer:
                v = R2 @ v
            return v + sh

        elbow = W((sd * 4.2, 1.6, .9))
        wrist = W((sd * 7.6, 1.9, -.6))
        tips = [
            W((sd * 12.6, .9, -3.6), True), W((sd * 11.4, .2, -6.2), True),
            W((sd * 8.6, -.1, -7.8), True), W((sd * 5.2, .1, -7.6), True),
        ]
        bm, _ = bm_sweep([sh, elbow, wrist], lambda u: .3 - u * .14, n=16, rseg=8)
        put("rong_" + i + "_xuong_canh", bm, rdg, g, nhom=nh, smooth=True)
        for tp in tips:
            bm, _ = bm_sweep([wrist, wrist.lerp(tp, .5) + Vector((0, .25, 0)), tp],
                              lambda u: .13 * (1 - u * .8), n=10, rseg=6)
            put("rong_" + i + "_ngon_canh", bm, rdg, g, nhom=nh, smooth=True)
        put("rong_" + i + "_moc_canh", bm_cyl(0, .12, .5, 6), tip, g,
            wrist.x, wrist.y + .3, wrist.z + .2, rx=.6, nhom=nh)
        outline = [sh, elbow, wrist, tips[0]]
        for a2, b2 in zip(tips, tips[1:]):
            outline.append(a2.lerp(b2, .5).lerp(wrist, .28))
            outline.append(b2)
        root_back = Vector((sd * .8, .55, -3.8))
        outline.append(tips[-1].lerp(root_back, .5).lerp(wrist, .15))
        outline.append(root_back)
        mb = bm_membrane(outline)
        for v in mb.verts:
            d = min((v.co - t).length for t in [sh, wrist] + tips)
            v.co.y -= min(.45, d * .07)
        put("rong_" + i + "_mang_canh", mb, mem, g, nhom=nh, smooth=True)


def _dragon_tail_fire(g, i, cfg, rdg, bel, hrn, mem, curve):
    """Chóp đuôi theo hành + khạc lửa (Hỏa Long)."""
    nh = "rong"
    tp = curve[0]
    td = (curve[0] - curve[3]).normalized()
    tg = G((tp.x, tp.y, tp.z), math.atan2(td.x, td.z), g)
    tt = cfg["tail"]
    if tt == "caudalFin":
        put("rong_" + i + "_chop_duoi",
            bm_prism([(0, 0), (1.3, 1.6), (0, .85), (-1.3, 1.6)], .06),
            mem, tg, rx=math.pi / 2, nhom=nh)
    elif tt == "halberd":
        put("rong_" + i + "_chop_duoi",
            bm_prism([(0, 0), (1.1, .5), (.95, 1.6), (0, 2.0), (-.95, 1.6), (-1.1, .5)], .12),
            hrn, tg, rx=math.pi / 2, nhom=nh, bevel=.03)
    elif tt == "mace":
        bm = bm_ico(.6, 1)
        for k, v in enumerate(bm.verts):
            if k % 3 == 0:
                v.co *= 1.6
        put("rong_" + i + "_chop_duoi", bm, rdg, tg, 0, 0, -.5, nhom=nh)
    else:
        put("rong_" + i + "_chop_duoi",
            bm_prism([(0, 0), (.6, .55), (0, 1.8), (-.6, .55)], .12),
            bel if tt == "leafSpade" else hrn, tg, rx=math.pi / 2, nhom=nh, bevel=.03)
    if cfg.get("breath"):
        for k, (col, r, L, es) in enumerate((
            ("#ff5514", 1.3, 7.5, 5), ("#ff9e24", .85, 6.0, 8), ("#fff4b0", .42, 4.2, 14),
        )):
            fl = bm_cyl(r, .1, L, 16)
            roughen(fl, .18 * r, 1.4, k)
            put("rong_" + i + "_lua", fl,
                mat_pbr("MR_lua_%d" % k, col, .5, 0, None, emit=col, emit_str=es, alpha=.55 + k * .15),
                g, 0, 1.9 - L * .18, 9.0 + L * .5, rx=math.pi / 2 + .35, nhom=nh, smooth=True)
        lp = g.at(0, 1.2, 12.5)
        light("rong_lua_hoa_long", "POINT", tuple(lp), (1.0, .45, .12), 9000, 1.5)


# =================================================================== BUILD_DRAGON
def build_dragon(cfg, sway_sign=1):
    pos, ry, rxr, rzr = dragon_pose(cfg)
    g = G(pos, ry, rx=rxr, rz=rzr, s=cfg["scale"])
    nh = "rong"
    i = cfg["id"]
    # vật liệu
    scl = mat_pbr("MR_vay_" + i, cfg["main"], cfg["rough"], cfg["metal"], "vay", cfg["dark"], 1.0, 0.6)
    rdg = mat_pbr("MR_gai_" + i, cfg["ridge"], .42, max(.25, cfg["metal"]))
    bel = mat_pbr("MR_bung_" + i, cfg["belly"], .45, max(.2, cfg["metal"] * .6), "go", cfg["mid"], 3.0, .3)
    hrn = mat_pbr("MR_sung_" + i, cfg["horn"], .3, .85 if cfg["hornS"] == "blade" else .4, "kim", cfg["dark"], 1.0, .2)
    tip = mat_pbr("MR_mong_" + i, cfg["tip"], .3, .2)
    eye = mat_pbr("MR_mat_" + i, cfg["eye"], .1, 0, None, emit=cfg["eye"], emit_str=18.0)
    mem = mat_pbr("MR_mang_" + i, cfg["wing"], .45, .05, "vua", cfg["wingEm"], 2.5, .25,
                  emit=cfg["wingEm"], emit_str=.6)
    sw = lambda z: sway_sign * math.sin(z * .32 + 1.1) * .9 * max(0, -z) / 14
    spine = [(sw(-14), .9, -14), (sw(-11.5), .55, -11.5), (sw(-9), .2, -9),
             (sw(-6.5), -.05, -6.5), (sw(-4), -.1, -4),
             (0, 0, -1.5), (0, .15, .8), (0, .55, 2.6), (0, 1.35, 4.0), (0, 2.3, 5.2), (0, 2.75, 6.3)]
    rt = [(0, .07), (.25, .28), (.45, .62), (.6, 1.05), (.7, 1.12), (.8, .82), (.9, .6), (1.0, .55)]
    body, curve = bm_sweep(spine, lambda u: lerp_tab(rt, u), n=72, rseg=14, sy=1.08)
    put("rong_" + i + "_than", body, scl, g, nhom=nh, smooth=True)
    _dragon_ridges(g, i, cfg, rt, rdg, hrn, mem, bel, curve)
    _dragon_head_horns(g, i, cfg, scl, rdg, hrn, tip, eye, mem)
    for sd in (-1, 1):
        for zc, rr in ((1.6, .38), (-4.3, .5)):
            leg, lc = bm_sweep(
                [(sd * .7, -.1, zc), (sd * 1.35, -.9, zc + .3),
                 (sd * 1.25, -1.7, zc - .5), (sd * 1.15, -2.15, zc + .2)],
                lambda u, rr=rr: rr * (1 - u * .55), n=14, rseg=10)
            put("rong_" + i + "_chan", leg, scl, g, nhom=nh, smooth=True)
            e = lc[-1]
            for k in (-1, 0, 1):
                put("rong_" + i + "_vuot", bm_cyl(0, .07, .38, 6), tip,
                    g, e.x + k * .14, e.y - .05, e.z + .2, rx=1.2, nhom=nh)
    _dragon_wings(g, i, rdg, tip, mem)
    _dragon_tail_fire(g, i, cfg, rdg, bel, hrn, mem, curve)


def build_dragons():
    for k, cfg in enumerate(DRAGONS):
        build_dragon(cfg, 1 if k % 2 else -1)
    S.log("rồng:", len(DRAGONS), "con ở t =", T_RONG)
