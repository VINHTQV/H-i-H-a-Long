# -*- coding: utf-8 -*-
"""
dc_state — trạng thái chia sẻ, hằng số, CLI args.

Tất cả module khác import dc_state as S và dùng S.COLL, S.MATS, v.v.
Không import bpy ở đây để tránh vòng lặp; bpy được import ở module dùng.
"""
import os
import sys
import time

T0 = time.time()
HERE = os.path.dirname(os.path.abspath(__file__))
REPO = os.path.dirname(HERE)
OUT = os.path.join(HERE, "ket_qua")
TEX_DIR = os.path.join(OUT, "textures")
LOGO = os.path.join(REPO, "web", "logo_hoi.png")

# ---------------------------------------------------------------- tham số dòng lệnh
argv = sys.argv[sys.argv.index("--") + 1:] if "--" in sys.argv else []


def arg(name, default=None):
    if name in argv:
        i = argv.index(name)
        return argv[i + 1] if i + 1 < len(argv) and not argv[i + 1].startswith("--") else True
    return default


BUOC = str(arg("--buoc", "tat_ca"))
BUOC = ["dung", "render", "bake", "xuat", "xem"] if BUOC == "tat_ca" else BUOC.split(",")
NHANH = bool(arg("--nhanh", False))
MAU_RENDER = int(arg("--mau", 24 if NHANH else 160))
MAU_BAKE = int(arg("--mau_bake", 16 if NHANH else 192))
TEX_CHIA = 4 if NHANH else 1          # chế độ nhanh: texture bake nhỏ đi 4 lần
RES = (640, 400) if NHANH else (1600, 1000)

os.makedirs(TEX_DIR, exist_ok=True)


def log(*a):
    print(f"[g3.1 {time.time() - T0:7.1f}s]", *a, flush=True)


# ---------------------------------------------------------------- trạng thái cảnh (mutable)
MATS = {}       # cache vật liệu (name -> bpy.types.Material)
MATS_G = {}     # vật liệu cảnh chính (key ngắn -> Material)
COLL = None     # collection hiện tại (gán lại mỗi step_dung/step_xem)
OBJS = []       # danh sách obj đã đặt (theo thứ tự)

# ---------------------------------------------------------------- hằng số pipeline
BAKE_RES = {
    "dao": 2048, "da_bo": 1024, "hoiquan": 2048, "lang": 2048, "cay": 2048,
    "bang_nv": 1024, "bang_hang_s": 512, "huy_hieu": 512,
    "dao_ky_tuc_xa": 1024, "dao_co_thu": 1024,
}
BAKE_ACTION = {
    "hoiquan": "decrees", "huy_hieu": "decrees",
    "bang_nv": "quests", "bang_hang_s": "questsS", "dao_ky_tuc_xa": "tasks",
}
BLEND_SRC = os.path.join(OUT, "hoiquan_nguon.blend")
BLEND_BAKED = os.path.join(OUT, "hoiquan_da_bake.blend")
