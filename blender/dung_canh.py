# -*- coding: utf-8 -*-
"""
g3.1 · Dựng cảnh tĩnh Hội quán Hỏa Long trong Blender, render Cycles, bake ánh sáng, xuất GLB.

Chạy (Blender 5.3, chạy lại được từ đầu, không cần file .blend nào có sẵn):
  blender -b --python blender/dung_canh.py -- --buoc tat_ca
  blender -b --python blender/dung_canh.py -- --buoc dung,render --nhanh

Các bước (--buoc, phân cách bằng dấu phẩy; "tat_ca" = dung,render,bake,xuat,xem):
  dung   dựng cảnh nguồn (mesh vát cạnh + vật liệu PBR thủ tục + đèn)
  render render Cycles 4 góc máy -> ket_qua/render_*.png
  bake   gộp nhóm, UV_bake, bake COMBINED + AO -> ket_qua/textures/
  xuat   vật liệu unlit + texture bake, xuất ket_qua/hoiquan_tinh.glb
  xem    nạp lại GLB vào cảnh trống, render đối chứng -> ket_qua/xem_glb.png

Quy ước toạ độ: số đo viết theo hệ Three.js (Y lên) như web/world.js; script tự đổi sang
Blender (Z lên). Exporter glTF đổi ngược lại nên toạ độ trong GLB trùng toạ độ trong world.js.
"""
import os
import sys

# Blender tìm module theo sys.path — thêm thư mục này để import dc_*.py
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))

import dc_state as S
from dc_pipeline import step_dung, step_render, step_bake, step_xuat, step_xem

_STEPS = {
    "dung": step_dung,
    "render": step_render,
    "bake": step_bake,
    "xuat": step_xuat,
    "xem": step_xem,
}

for b in S.BUOC:
    S.log("==== bước", b, "====")
    _STEPS[b]()

S.log("HOÀN TẤT", S.BUOC)
