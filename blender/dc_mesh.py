# -*- coding: utf-8 -*-
"""
dc_mesh — mesh primitives, hàm put/B/empty, hàm mái và cửa sổ.
"""
import bpy
import bmesh
import math

from mathutils import Matrix, Vector
from mathutils import noise

import dc_state as S
from dc_math import C, eul, G


# =================================================================== Mesh primitives
def bm_box(w, h, d):
    bm = bmesh.new()
    bmesh.ops.create_cube(bm, size=1.0)
    for v in bm.verts:
        v.co = Vector((v.co.x * w, v.co.y * h, v.co.z * d))
    return bm


def bm_cyl(rt, rb, h, seg=16, caps=True):
    bm = bmesh.new()
    bmesh.ops.create_cone(bm, cap_ends=caps, cap_tris=False, segments=seg,
                          radius1=rb, radius2=max(rt, 1e-4), depth=h)
    bmesh.ops.rotate(bm, verts=bm.verts, cent=(0, 0, 0),
                     matrix=Matrix.Rotation(-math.pi / 2, 3, "X"))
    if rt <= 1e-3:
        bmesh.ops.remove_doubles(bm, verts=bm.verts, dist=2e-3)
    return bm


def bm_sphere(r, seg=16, rings=10):
    bm = bmesh.new()
    bmesh.ops.create_uvsphere(bm, u_segments=seg, v_segments=rings, radius=r)
    return bm


def bm_ico(r, sub=2):
    bm = bmesh.new()
    bmesh.ops.create_icosphere(bm, subdivisions=sub, radius=r)
    return bm


def bm_torus(R, r, seg=36, rseg=10):
    """Vòng xuyến nằm trong mặt XY (giống THREE.TorusGeometry)."""
    bm = bmesh.new()
    rings = []
    for i in range(seg):
        a = 2 * math.pi * i / seg
        ring = []
        for j in range(rseg):
            b = 2 * math.pi * j / rseg
            ring.append(bm.verts.new((
                (R + r * math.cos(b)) * math.cos(a),
                (R + r * math.cos(b)) * math.sin(a),
                r * math.sin(b),
            )))
        rings.append(ring)
    for i in range(seg):
        for j in range(rseg):
            a, b = rings[i], rings[(i + 1) % seg]
            bm.faces.new((a[j], b[j], b[(j + 1) % rseg], a[(j + 1) % rseg]))
    return bm


def bm_prism(pts2d, d):
    """Lăng trụ: đa giác trong mặt XY, đùn theo Z từ -d/2..d/2."""
    bm = bmesh.new()
    f0 = bm.faces.new([bm.verts.new((x, y, -d / 2)) for x, y in pts2d])
    if f0.normal.z > 0:
        f0.normal_flip()
    ext = bmesh.ops.extrude_face_region(bm, geom=[f0])
    bmesh.ops.translate(bm,
                        verts=[e for e in ext["geom"] if isinstance(e, bmesh.types.BMVert)],
                        vec=(0, 0, d))
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    return bm


def bm_octa(r):
    bm = bmesh.new()
    p = [bm.verts.new(v) for v in (
        (r, 0, 0), (-r, 0, 0), (0, r, 0), (0, -r, 0), (0, 0, r), (0, 0, -r),
    )]
    for a, b, c in ((0, 2, 4), (2, 1, 4), (1, 3, 4), (3, 0, 4),
                    (2, 0, 5), (1, 2, 5), (3, 1, 5), (0, 3, 5)):
        bm.faces.new((p[a], p[b], p[c]))
    return bm


def bm_grid_plane(w, h, nx, ny):
    bm = bmesh.new()
    bmesh.ops.create_grid(bm, x_segments=nx, y_segments=ny, size=1.0)
    mx = max(abs(v.co.x) for v in bm.verts) or 1.0
    for v in bm.verts:
        v.co = Vector((v.co.x / mx * w / 2, v.co.y / mx * h / 2, 0))
    return bm


def roughen(bm, amp, freq, seed=0.0):
    """Làm méo bề mặt bằng nhiễu 3D (đá, tán lá) – bỏ cảm giác khối hình học thuần."""
    for v in bm.verts:
        n = noise.noise(v.co * freq + Vector((seed, seed * 1.7, seed * 0.3)))
        v.co += v.co.normalized() * n * amp if v.co.length > 1e-6 else Vector()


# =================================================================== Scene helpers
def put(name, bm, mat, g, x=0, y=0, z=0, rx=0, ry=0, rz=0, s=None,
        nhom="lang", bevel=0.0, seg=2, smooth=False, extra=None):
    """Đặt mesh (dữ liệu trong hệ Three cục bộ) vào cảnh."""
    M = g.M @ Matrix.Translation((x, y, z)) @ eul(rx, ry, rz)
    if s is not None:
        sv = s if isinstance(s, (tuple, list)) else (s, s, s)
        M = M @ Matrix.Diagonal((sv[0], sv[1], sv[2], 1.0))
    me = bpy.data.meshes.new(name)
    if smooth:
        for f in bm.faces:
            f.smooth = True
    bm.to_mesh(me)
    bm.free()
    me.materials.append(mat)
    ob = bpy.data.objects.new(name, me)
    S.COLL.objects.link(ob)
    ob.matrix_world = C @ M
    ob["nhom"] = nhom
    if extra:
        for k, v in extra.items():
            ob[k] = v
    if bevel > 0:
        md = ob.modifiers.new("vat_canh", "BEVEL")
        md.width = bevel
        md.segments = seg
        md.limit_method = "ANGLE"
        md.angle_limit = math.radians(35)
        md.use_clamp_overlap = True
    S.OBJS.append(ob)
    return ob


def B(g, w, h, d, x, y, z, mat, nhom="lang", bevel=0.05, name="hop", **kw):
    return put(name, bm_box(w, h, d), mat, g, x, y, z,
               nhom=nhom, bevel=min(bevel, w * .3, h * .3, d * .3), **kw)


def empty(name, g, x, y, z, extra=None):
    e = bpy.data.objects.new(name, None)
    S.COLL.objects.link(e)
    e.empty_display_size = 0.6
    e.matrix_world = C @ g.M @ Matrix.Translation((x, y, z))
    e["nhom"] = "moc"
    if extra:
        for k, v in extra.items():
            e[k] = v
    return e


def roof_gable(g, w, h, d, x, y, z, mat, wall, nhom, ry=0.0, thick=0.32, over=0.55, name="mai"):
    """Mái hai dốc có độ dày, chìa mái và đầu hồi."""
    gg = G((x, y, z), ry, g)
    half = w / 2
    L = math.hypot(half, h) + over
    a = math.atan2(h, half)
    for s in (-1, 1):
        cx = s * (half / 2 + math.cos(a) * over / 2 + math.sin(a) * thick / 2)
        cy = h / 2 - math.sin(a) * over / 2 + math.cos(a) * thick / 2
        put(name + "_doc", bm_box(L, thick, d + 2 * over), mat, gg,
            cx, cy, 0, rz=-s * a, nhom=nhom, bevel=0.06)
    put(name + "_noc", bm_cyl(0.16, 0.16, d + 2 * over + 0.1, 8), mat, gg,
        0, h + thick * 0.9, 0, rx=math.pi / 2, nhom=nhom, bevel=0)
    put(name + "_hoi", bm_prism([(-half + .05, 0), (0, h - .05), (half - .05, 0)], d - 0.04),
        wall, gg, 0, 0, 0, nhom=nhom, bevel=0.03)


def roof_cone(g, r, h, x, y, z, mat, nhom, seg=16, finial=True, name="mai_non"):
    put(name, bm_cyl(0.0, r, h, seg), mat, g, x, y, z, nhom=nhom, bevel=0.04)
    put(name + "_vanh", bm_cyl(r * 1.02, r * 1.06, 0.22, seg),
        S.MATS_G["go_sam"], g, x, y - h / 2 + 0.05, z, nhom=nhom, bevel=0.04)
    if finial:
        put(name + "_chop", bm_sphere(r * 0.07 + 0.08, 10, 6),
            S.MATS_G["dong"], g, x, y + h / 2 + 0.12, z, nhom=nhom, smooth=True)


def window(g, x, y, z, w, h, nhom, glass="kinh", ry=0.0, name="cua_so"):
    """Khung gỗ + kính phát sáng + song chữ thập + bậu đá."""
    gg = G((x, y, z), ry, g)
    B(gg, w + .3, h + .3, .22, 0, 0, 0, S.MATS_G["go_sam"], nhom, .04, name + "_khung")
    put(name + "_kinh", bm_box(w, h, .1), S.MATS_G[glass], gg, 0, 0, .09, nhom=nhom)
    B(gg, .09, h, .08, 0, 0, .15, S.MATS_G["go_sam"], nhom, .02, name + "_song")
    B(gg, w, .09, .08, 0, h * .12, .15, S.MATS_G["go_sam"], nhom, .02, name + "_song")
    B(gg, w + .55, .16, .45, 0, -h / 2 - .2, .12, S.MATS_G["da"], nhom, .04, name + "_bau")
