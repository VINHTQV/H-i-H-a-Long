# -*- coding: utf-8 -*-
"""
dc_mat — xây dựng vật liệu Cycles PBR cho cảnh Hội quán.
"""
import bpy
import math

import dc_state as S
from dc_math import hexc


# ---------------------------------------------------------------- node helpers
def _nt(mat):
    try:
        mat.use_nodes = True
    except (AttributeError, TypeError):
        S.log("_nt: mat.use_nodes không thiết lập được")
    nt = mat.node_tree
    for n in list(nt.nodes):
        nt.nodes.remove(n)
    return nt


def _n(nt, typ, loc=(0, 0), **props):
    n = nt.nodes.new(typ)
    n.location = loc
    for k, v in props.items():
        setattr(n, k, v)
    return n


def _mix(nt, fac, a, b, loc=(0, 0)):
    """Trộn 2 màu (ShaderNodeMix RGBA). fac/a/b: socket hoặc giá trị."""
    m = _n(nt, "ShaderNodeMix", loc, data_type="RGBA")
    for sock, v in ((m.inputs[0], fac), (m.inputs[6], a), (m.inputs[7], b)):
        if hasattr(v, "is_linked") or hasattr(v, "node"):
            nt.links.new(v, sock)
        else:
            sock.default_value = v
    return m.outputs[2]


def _math(nt, op, a, b=0.0, loc=(0, 0), clamp=False):
    m = _n(nt, "ShaderNodeMath", loc, operation=op, use_clamp=clamp)
    for sock, v in ((m.inputs[0], a), (m.inputs[1], b)):
        if hasattr(v, "node"):
            nt.links.new(v, sock)
        else:
            sock.default_value = v
    return m.outputs[0]


# ---------------------------------------------------------------- kieu-specific node builder
def _pbr_da_nodes(nt, v, nz, c1, c2):
    """Nút mẫu đá xây: voronoi khoảng cách tới cạnh. Trả về (col, height)."""
    vo = _n(nt, "ShaderNodeTexVoronoi", (-900, 200), feature="DISTANCE_TO_EDGE")
    vo.inputs["Scale"].default_value = 1.6
    vo.inputs["Randomness"].default_value = 0.35
    nt.links.new(v, vo.inputs[0])
    joint = _n(nt, "ShaderNodeMapRange", (-650, 200))
    nt.links.new(vo.outputs["Distance"], joint.inputs[0])
    joint.inputs[1].default_value = 0.0
    joint.inputs[2].default_value = 0.06
    vo2 = _n(nt, "ShaderNodeTexVoronoi", (-900, 500))
    vo2.inputs["Scale"].default_value = 1.6
    vo2.inputs["Randomness"].default_value = 0.35
    nt.links.new(v, vo2.inputs[0])
    stone = _mix(nt, vo2.outputs["Distance"], c1, tuple(x * 0.72 for x in c1[:3]) + (1,), (-450, 450))
    stone = _mix(nt, nz.outputs["Fac"], stone, tuple(x * 1.25 for x in c1[:3]) + (1,), (-300, 350))
    col = _mix(nt, joint.outputs[0], c2, stone, (-150, 250))
    height = _math(nt, "ADD", joint.outputs[0], _math(nt, "MULTIPLY", nz.outputs["Fac"], 0.35))
    return col, height


def _pbr_kieu_nodes(nt, bsdf, kieu, v, nz, c1, c2, scale, bump, rough):
    """Xây node theo kieu và trả về (col, height, bump) đã cập nhật."""
    height = None
    col = None
    if kieu == "da":
        col, height = _pbr_da_nodes(nt, v, nz, c1, c2)
    elif kieu == "go":     # vân gỗ: wave bands + noise
        wv = _n(nt, "ShaderNodeTexWave", (-900, 200), wave_type="BANDS", bands_direction="Y")
        wv.inputs["Scale"].default_value = 2.2
        wv.inputs["Distortion"].default_value = 9.0
        wv.inputs["Detail"].default_value = 4.0
        nt.links.new(v, wv.inputs[0])
        col = _mix(nt, wv.outputs["Fac"], c1, c2, (-300, 250))
        col = _mix(nt, _math(nt, "MULTIPLY", nz.outputs["Fac"], 0.5), col, c2, (-150, 250))
        height = wv.outputs["Fac"]
        rr = _n(nt, "ShaderNodeMapRange", (200, -200))
        nt.links.new(wv.outputs["Fac"], rr.inputs[0])
        rr.inputs[3].default_value = rough - 0.1
        rr.inputs[4].default_value = min(1, rough + 0.1)
        nt.links.new(rr.outputs[0], bsdf.inputs["Roughness"])
    elif kieu == "vua":    # vữa cũ: loang ẩm + bẩn chân tường
        nz2 = _n(nt, "ShaderNodeTexNoise", (-900, 400))
        nz2.inputs["Scale"].default_value = 0.6
        nz2.inputs["Detail"].default_value = 6.0
        nt.links.new(v, nz2.inputs[0])
        col = _mix(nt, _math(nt, "MULTIPLY", nz2.outputs["Fac"], 0.8, clamp=True), c1, c2, (-300, 250))
        height = nz.outputs["Fac"]
    elif kieu == "ngoi":   # ngói: hàng ngang theo trục cao + so le
        wv = _n(nt, "ShaderNodeTexWave", (-900, 200), wave_type="BANDS", bands_direction="Z")
        try:
            wv.wave_profile = "SAW"
        except (AttributeError, TypeError):
            S.log("mat_pbr: wave_profile SAW không khả dụng trong phiên bản Blender này")
        wv.inputs["Scale"].default_value = 2.6
        wv.inputs["Distortion"].default_value = 0.4
        nt.links.new(v, wv.inputs[0])
        vo = _n(nt, "ShaderNodeTexVoronoi", (-900, 500))
        vo.inputs["Scale"].default_value = 2.5
        nt.links.new(v, vo.inputs[0])
        col = _mix(nt, vo.outputs["Distance"], c1, c2, (-300, 350))
        col = _mix(nt, _math(nt, "MULTIPLY", wv.outputs["Fac"], 0.55), c2, col, (-150, 250))
        height = wv.outputs["Fac"]
    elif kieu == "vay":    # vảy rồng: ô voronoi tâm sáng viền tối + gờ nổi
        vo = _n(nt, "ShaderNodeTexVoronoi", (-900, 200))
        vo.inputs["Scale"].default_value = 3.2
        nt.links.new(v, vo.inputs[0])
        col = _mix(nt, vo.outputs["Distance"], c1, c2, (-300, 250))
        col = _mix(nt, _math(nt, "MULTIPLY", nz.outputs["Fac"], 0.4), col, c2, (-150, 250))
        height = vo.outputs["Distance"]
    elif kieu in ("dong", "kim"):   # đồng xước: nhiễu kéo dài làm vệt xước trên độ nhám
        sc = _n(nt, "ShaderNodeTexNoise", (-900, 500))
        sc.inputs["Scale"].default_value = 14.0
        sc.inputs["Detail"].default_value = 12.0
        nt.links.new(v, sc.inputs[0])
        rr = _n(nt, "ShaderNodeMapRange", (200, -200))
        nt.links.new(sc.outputs["Fac"], rr.inputs[0])
        rr.inputs[1].default_value = 0.35
        rr.inputs[2].default_value = 0.7
        rr.inputs[3].default_value = max(0.05, rough - 0.15)
        rr.inputs[4].default_value = rough + 0.2
        nt.links.new(rr.outputs[0], bsdf.inputs["Roughness"])
        col = _mix(nt, _math(nt, "MULTIPLY", nz.outputs["Fac"], 0.6), c1, c2, (-300, 250))
        height = sc.outputs["Fac"]
        bump *= 0.15
    else:
        col = c1
    return col, height, bump


# ---------------------------------------------------------------- material builders
def mat_pbr(name, base, rough=0.8, metal=0.0, kieu=None, c2=None,
            scale=1.0, bump=0.3, emit=None, emit_str=0.0, alpha=1.0):
    """Vật liệu PBR. kieu = mẫu thủ tục (da/go/vua/ngoi/dong/kim/vay)."""
    if name in S.MATS:
        return S.MATS[name]
    mat = bpy.data.materials.new(name)
    nt = _nt(mat)
    out = _n(nt, "ShaderNodeOutputMaterial", (900, 0))
    bsdf = _n(nt, "ShaderNodeBsdfPrincipled", (600, 0))
    nt.links.new(bsdf.outputs[0], out.inputs[0])
    bsdf.inputs["Roughness"].default_value = rough
    bsdf.inputs["Metallic"].default_value = metal
    bsdf.inputs["Base Color"].default_value = hexc(base)
    if emit:
        bsdf.inputs["Emission Color"].default_value = hexc(emit)
        bsdf.inputs["Emission Strength"].default_value = emit_str
    if alpha < 1.0:
        bsdf.inputs["Alpha"].default_value = alpha
        try:
            mat.surface_render_method = "BLENDED"
        except (AttributeError, TypeError):
            S.log("mat_pbr: surface_render_method không khả dụng (alpha blend)")
    if kieu:
        tc = _n(nt, "ShaderNodeNewGeometry", (-1400, 0))
        mp = _n(nt, "ShaderNodeMapping", (-1200, 0))
        nt.links.new(tc.outputs["Position"], mp.inputs[0])
        mp.inputs["Scale"].default_value = (scale, scale, scale)
        v = mp.outputs[0]
        c1 = hexc(base)
        c2v = hexc(c2) if c2 else tuple(x * 0.45 for x in c1[:3]) + (1,)
        nz = _n(nt, "ShaderNodeTexNoise", (-900, -300))
        nz.inputs["Scale"].default_value = 3.0
        nz.inputs["Detail"].default_value = 8.0
        nt.links.new(v, nz.inputs[0])
        col, height, bump = _pbr_kieu_nodes(nt, bsdf, kieu, v, nz, c1, c2v, scale, bump, rough)
        nt.links.new(col, bsdf.inputs["Base Color"])
        if height is not None and bump > 0:
            bp = _n(nt, "ShaderNodeBump", (350, -300))
            bp.inputs["Strength"].default_value = bump
            bp.inputs["Distance"].default_value = 0.05
            nt.links.new(height, bp.inputs["Height"])
            nt.links.new(bp.outputs[0], bsdf.inputs["Normal"])
    S.MATS[name] = mat
    return mat


def mat_dat():
    """Địa hình: trộn cỏ/cát/đá vách/tuyết/đá lát theo thuộc tính màu 'loai' + độ dốc."""
    if "M_dat" in S.MATS:
        return S.MATS["M_dat"]
    mat = bpy.data.materials.new("M_dat")
    nt = _nt(mat)
    out = _n(nt, "ShaderNodeOutputMaterial", (1100, 0))
    bsdf = _n(nt, "ShaderNodeBsdfPrincipled", (800, 0))
    nt.links.new(bsdf.outputs[0], out.inputs[0])
    at = _n(nt, "ShaderNodeVertexColor", (-1200, 300))
    at.layer_name = "loai"
    tc = _n(nt, "ShaderNodeNewGeometry", (-1400, -200))
    sep = _n(nt, "ShaderNodeSeparateColor", (-1000, 300))
    nt.links.new(at.outputs["Color"], sep.inputs[0])
    nz = _n(nt, "ShaderNodeTexNoise", (-1000, -200))
    nz.inputs["Scale"].default_value = 0.35
    nz.inputs["Detail"].default_value = 10.0
    nt.links.new(tc.outputs["Position"], nz.inputs[0])
    nzf = _n(nt, "ShaderNodeTexNoise", (-1000, -450))
    nzf.inputs["Scale"].default_value = 4.0
    nzf.inputs["Detail"].default_value = 12.0
    nt.links.new(tc.outputs["Position"], nzf.inputs[0])
    vo = _n(nt, "ShaderNodeTexVoronoi", (-1000, -700), feature="DISTANCE_TO_EDGE")
    vo.inputs["Scale"].default_value = 0.9
    nt.links.new(tc.outputs["Position"], vo.inputs[0])
    geo = _n(nt, "ShaderNodeNewGeometry", (-1200, 0))
    sepn = _n(nt, "ShaderNodeSeparateXYZ", (-1000, 0))
    nt.links.new(geo.outputs["Normal"], sepn.inputs[0])
    steep = _n(nt, "ShaderNodeMapRange", (-800, 0))
    nt.links.new(sepn.outputs["Z"], steep.inputs[0])
    steep.inputs[1].default_value = 0.82
    steep.inputs[2].default_value = 0.62
    grass = _mix(nt, nz.outputs["Fac"], hexc("#2b3a22"), hexc("#46512c"), (-600, 500))
    grass = _mix(nt, _math(nt, "MULTIPLY", nzf.outputs["Fac"], 0.5), grass, hexc("#1d2817"), (-450, 500))
    sand = _mix(nt, nzf.outputs["Fac"], hexc("#4a3f31"), hexc("#362e25"), (-600, 300))
    rock = _mix(nt, nzf.outputs["Fac"], hexc("#3d414a"), hexc("#2a2c33"), (-600, 100))
    rock = _mix(nt, _math(nt, "LESS_THAN", vo.outputs["Distance"], 0.05), rock, hexc("#16171b"), (-450, 100))
    paved = _mix(nt, _math(nt, "LESS_THAN", vo.outputs["Distance"], 0.04), hexc("#5b564e"), hexc("#2c2a27"), (-600, -100))
    paved = _mix(nt, nz.outputs["Fac"], paved, hexc("#4a4640"), (-450, -100))
    rockw = _math(nt, "MAXIMUM", sep.outputs[1], steep.outputs[0])
    col = _mix(nt, sep.outputs[0], grass, sand, (-200, 400))
    col = _mix(nt, rockw, col, rock, (0, 300))
    col = _mix(nt, at.outputs["Alpha"], col, paved, (200, 200))
    col = _mix(nt, sep.outputs[2], col, hexc("#b9c1ca"), (400, 200))
    nt.links.new(col, bsdf.inputs["Base Color"])
    bsdf.inputs["Roughness"].default_value = 0.9
    bp = _n(nt, "ShaderNodeBump", (500, -300))
    bp.inputs["Strength"].default_value = 0.45
    nt.links.new(nzf.outputs["Fac"], bp.inputs["Height"])
    nt.links.new(bp.outputs[0], bsdf.inputs["Normal"])
    S.MATS["M_dat"] = mat
    return mat


def mat_logo():
    """Huy hiệu Hỏa Long: lấy màu từ web/logo_hoi.png, phần sáng là đồng ánh kim."""
    import os
    if "M_huy_hieu" in S.MATS:
        return S.MATS["M_huy_hieu"]
    if not os.path.exists(S.LOGO):
        return mat_pbr("M_dong_bong", "#b08d57", 0.3, 1.0, "dong", "#6b5130")
    mat = bpy.data.materials.new("M_huy_hieu")
    nt = _nt(mat)
    out = _n(nt, "ShaderNodeOutputMaterial", (700, 0))
    bsdf = _n(nt, "ShaderNodeBsdfPrincipled", (400, 0))
    nt.links.new(bsdf.outputs[0], out.inputs[0])
    im = _n(nt, "ShaderNodeTexImage", (-400, 0))
    im.image = bpy.data.images.load(S.LOGO, check_existing=True)
    uv = _n(nt, "ShaderNodeUVMap", (-650, 0))
    uv.uv_map = "UVMap"
    nt.links.new(uv.outputs[0], im.inputs[0])
    nt.links.new(im.outputs["Color"], bsdf.inputs["Base Color"])
    lum = _n(nt, "ShaderNodeRGBToBW", (-100, -200))
    nt.links.new(im.outputs["Color"], lum.inputs[0])
    mr = _n(nt, "ShaderNodeMapRange", (100, -200))
    nt.links.new(lum.outputs[0], mr.inputs[0])
    mr.inputs[1].default_value = 0.08
    mr.inputs[2].default_value = 0.25
    nt.links.new(mr.outputs[0], bsdf.inputs["Metallic"])
    bsdf.inputs["Roughness"].default_value = 0.38
    S.MATS["M_huy_hieu"] = mat
    return mat


def mat_bien():
    """Mặt biển chỉ để render: nhám thấp + gợn nhiễu để bắt ánh trăng."""
    if "R_bien" in S.MATS:
        return S.MATS["R_bien"]
    mat = mat_pbr("R_bien", "#06121c", 0.08, 0.0)
    nt = mat.node_tree
    bsdf = next(n for n in nt.nodes if n.type == "BSDF_PRINCIPLED")
    geo = _n(nt, "ShaderNodeNewGeometry", (-800, -300))
    mp = _n(nt, "ShaderNodeMapping", (-600, -300))
    mp.inputs["Scale"].default_value = (0.35, 0.8, 1.0)
    nt.links.new(geo.outputs["Position"], mp.inputs[0])
    nz = _n(nt, "ShaderNodeTexNoise", (-400, -300))
    nz.inputs["Scale"].default_value = 1.2
    nz.inputs["Detail"].default_value = 6
    nt.links.new(mp.outputs[0], nz.inputs[0])
    bp = _n(nt, "ShaderNodeBump", (-150, -300))
    bp.inputs["Strength"].default_value = 0.35
    nt.links.new(nz.outputs["Fac"], bp.inputs["Height"])
    nt.links.new(bp.outputs[0], bsdf.inputs["Normal"])
    return mat


def build_materials():
    """Khởi tạo tất cả vật liệu và trả về dict (key ngắn -> Material)."""
    M = {}
    M["da"] = mat_pbr("M_da_xay", "#55555a", 0.82, 0, "da", "#1c1c20", 1.0, 0.5)
    M["da_toi"] = mat_pbr("M_da_toi", "#3a3b40", 0.85, 0, "vua", "#1e1f23", 1.6, 0.9)
    M["go"] = mat_pbr("M_go", "#4a2e1c", 0.72, 0, "go", "#22140b", 1.0, 0.25)
    M["go_sam"] = mat_pbr("M_go_sam", "#2f1d12", 0.7, 0, "go", "#150c06", 1.4, 0.25)
    M["vua"] = mat_pbr("M_vua", "#b4a68b", 0.9, 0, "vua", "#6f6450", 0.6, 0.15)
    M["vua_hong"] = mat_pbr("M_vua_hong", "#a88f8f", 0.9, 0, "vua", "#5f4b4f", 0.6, 0.15)
    M["ngoi"] = mat_pbr("M_ngoi_do", "#6a2219", 0.62, 0, "ngoi", "#2e0d09", 1.0, 0.6)
    M["ngoi_xanh"] = mat_pbr("M_ngoi_xam", "#2c3446", 0.6, 0, "ngoi", "#11151e", 1.0, 0.6)
    M["ngoi_hong"] = mat_pbr("M_ngoi_hong", "#6b2a3b", 0.62, 0, "ngoi", "#2c1018", 1.0, 0.6)
    M["dong_ri"] = mat_pbr("M_dong_ri", "#3f7a6a", 0.55, 0.35, "ngoi", "#1d3a32", 1.0, 0.4)
    M["dong"] = mat_pbr("M_dong_xuoc", "#b08d57", 0.32, 1.0, "dong", "#6b5130", 1.0, 0.3)
    M["sat"] = mat_pbr("M_sat_den", "#26262a", 0.5, 0.9, "kim", "#121214", 1.0, 0.3)
    M["kinh"] = mat_pbr("M_kinh_den", "#ffb562", 0.2, 0, None, emit="#ff8a2d", emit_str=3.2)
    M["kinh_lanh"] = mat_pbr("M_kinh_lanh", "#3a4a66", 0.15, 0.2, None, emit="#ffae5a", emit_str=2.5)
    M["dat"] = mat_dat()
    M["la"] = mat_pbr("M_la_soi", "#2f5a26", 0.8, 0, "vua", "#1b3315", 2.0, 0.4)
    M["la_thong"] = mat_pbr("M_la_thong", "#1f3324", 0.85, 0, "vua", "#0e1a10", 2.0, 0.4)
    M["la_dao"] = mat_pbr("M_la_anh_dao", "#9c5a72", 0.8, 0, "vua", "#5a2c3d", 2.0, 0.4)
    M["la_loi"] = mat_pbr("M_la_soi_loi", "#1c2a17", 0.9, 0, "vua", "#0d150a", 2.0, 0.4)
    M["la_dao_loi"] = mat_pbr("M_la_anh_dao_loi", "#5a3242", 0.9, 0, "vua", "#2c1520", 2.0, 0.4)
    M["vai_do"] = mat_pbr("M_vai_do", "#7a1620", 0.85, 0, "vua", "#3a080d", 3.0, 0.1)
    M["giay"] = mat_pbr("M_giay_go", "#8a6d48", 0.9, 0, "vua", "#5b4428", 2.0, 0.1)
    M["logo"] = mat_logo()
    # phần động / realtime: exporter glTF bỏ qua node thủ tục → chỉ dùng hằng số
    M["d_go"] = mat_pbr("MD_go", "#4a2e1c", 0.72)
    M["d_vai"] = mat_pbr("MD_vai_canh", "#c9b99a", 0.9)
    M["d_dong"] = mat_pbr("MD_dong", "#b08d57", 0.3, 1.0)
    M["d_ngoc"] = mat_pbr("MD_ngoc_sac_lenh", "#4be37a", 0.1, 0, None, emit="#2fb859", emit_str=4.0)
    M["d_den"] = mat_pbr("MD_den_long", "#ffcf5a", 0.4, 0, None, emit="#ff9a2a", emit_str=8.0)
    M["d_hai_dang"] = mat_pbr("MD_den_hai_dang", "#fff0a6", 0.2, 0, None, emit="#ffbe3b", emit_str=12.0)
    M["d_co"] = mat_pbr("MD_vai_co", "#d7263d", 0.8)
    M["d_bien"] = mat_pbr("MD_bien_hieu", "#2a1a10", 0.7, 0, None, emit="#f5bd3d", emit_str=0.3)
    M["d_phun"] = mat_pbr("MD_voi_phun", "#b8f4ff", 0.1, 0, None, emit="#6fe3ff", emit_str=1.5, alpha=0.6)
    M["d_thac"] = mat_pbr("MD_thac_nuoc", "#7ee8ff", 0.2, 0, None, emit="#1b6680", emit_str=1.2, alpha=0.75)
    M["d_cau_hong"] = mat_pbr("MD_cau_hong", "#ffb8e6", 0.3, 0, None, emit="#ff6ec7", emit_str=2.0, alpha=0.7)
    M["d_cau_lam"] = mat_pbr("MD_cau_lam", "#8be4ff", 0.3, 0, None, emit="#36c7ff", emit_str=2.0, alpha=0.7)
    M["d_tinh_the"] = mat_pbr("MD_tinh_the", "#7ae8ff", 0.1, 0, None, emit="#36c7ff", emit_str=5.0)
    M["d_buom"] = mat_pbr("MD_buom", "#7a1620", 0.85)
    M["d_thuyen"] = mat_pbr("MD_go_thuyen", "#3d2516", 0.75)
    return M
