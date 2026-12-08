# blender/ — cảnh tĩnh Hội quán dựng bằng Blender (việc g3.1)

Mục tiêu: bỏ cảm giác "nhựa giả" của cảnh 3D trên bảng Hội quán. Cảnh tĩnh dựng trong Blender, ánh sáng
Cycles bake vào texture, xuất GLB nhẹ. Lửa, nước, rồng, nhân vật và hậu kỳ vẫn chạy realtime trên web.

| File | Đưa lên git | Nội dung |
|---|---|---|
| `dung_canh.py` | có | Entry point (~40 dòng): parse args, dispatch các bước |
| `dc_state.py` | có | Trạng thái chia sẻ, hằng số, CLI args, log |
| `dc_math.py` | có | Ma trận tọa độ, lớp G (grid), địa hình island_h |
| `dc_mat.py` | có | Vật liệu PBR thủ tục (mat_pbr, mat_dat, mat_logo, build_materials) |
| `dc_mesh.py` | có | Mesh primitives (bm_box, bm_cyl…), put/B/empty, mái/cửa sổ |
| `dc_scene.py` | có | Đèn, camera, bầu trời, setup_cycles |
| `dc_buildings.py` | có | Dựng công trình: địa hình, hội quán, nhà, cầu cảng, biển, neo |
| `dc_nature.py` | có | Cây, đảo bay, cầu ánh sáng, thác nước |
| `dc_dragon.py` | có | Rồng Ngũ hành (chỉ trong render, không có trong GLB) |
| `dc_pipeline.py` | có | Bước pipeline: dựng, render, bake, xuất GLB, xem đối chứng |
| `HIEN_TRANG.md` | có | Hiện trạng cảnh 3D trên web trước g3.1 |
| `xem_glb.html` | có | Trang xem thử GLB bằng Three.js 0.170 + DRACOLoader |
| `ket_qua/` | **không** (`.gitignore`) | GLB, ảnh render, texture bake, .blend, log — tạo lại bằng script |

## Chạy

```powershell
& "C:\Program Files\Blender Foundation\Blender 5.3\blender.exe" -b --python blender/dung_canh.py -- --buoc tat_ca
```

- `--buoc dung,render,bake,xuat,xem` chọn bước; `--nhanh` để thử nhanh (ảnh nhỏ, ít mẫu, texture /4).
- `--mau N` số mẫu render (mặc định 160), `--mau_bake N` số mẫu bake (mặc định 192).
- Máy hiện tại (GTX 1060 6 GB, CUDA; OptiX không chạy vì driver cũ): cả chuỗi `tat_ca` mất 611 giây (render 3 ảnh ~95 s, bake ~500 s). Log: `ket_qua/log_day_du.txt`.

## Kết quả trong `ket_qua/`

| File | Kích thước | Ghi chú |
|---|---|---|
| `hoiquan_tinh.glb` | **2,75 MB** (texture 1,21 MB + hình học Draco 1,54 MB) | 69 node, 192.852 tam giác, 10 texture JPEG 85 |
| `render_toan_canh.png`, `render_hoi_quan.png`, `render_cay.png`, `render_rong.png` | ~2 MB mỗi ảnh | Cycles 1600×1000, 160 mẫu + khử nhiễu; góc `all`, `guild` của world.js, cận cảnh cây, cận cảnh rồng |
| `du_phong_toan_canh.jpg` | 69 KB | ảnh tĩnh dự phòng 1280×800 khi cảnh 3D chưa tải |
| `xem_glb.png` | 1,9 MB | nạp lại GLB vào cảnh trống rồi render — đối chứng GLB đúng |
| `textures/sang_*.png`, `textures/ao_*.png` | 12 MB + 27 MB | lightmap đầy đủ (đã qua AgX) và AO tuyến tính, mỗi nhóm một tấm (PNG gốc; trong GLB là JPEG) |
| `manifest.json` | 9 KB | danh sách node, action, tam giác, vị trí điểm neo |
| `hoiquan_nguon.blend`, `hoiquan_da_bake.blend` | 2,9 / 6,3 MB | cảnh nguồn và cảnh đã bake, để chạy lại từng bước |
| tổng `ket_qua/` | ~56 MB | toàn bộ bị `.gitignore` |

## Quy ước trong GLB (cho g3.2)

Toạ độ GLB trùng toạ độ `web/world.js` (Y lên, cùng đơn vị) — đặt GLB ở gốc là khớp.

- `TINH_<nhóm>`: phần tĩnh đã bake. Vật liệu `KHR_materials_unlit` (Three nạp thành `MeshBasicMaterial`).
  Texture đã qua tone map AgX của Blender → trên web đặt `material.toneMapped = false` để giống ảnh render.
  Nhóm: `dao` (địa hình), `da_bo` (đá ven bờ), `hoiquan`, `huy_hieu`, `bang_nv`, `bang_hang_s`, `lang`
  (nhà, hải đăng, quảng trường, đài phun, cột đèn, bến), `cay`, `dao_ky_tuc_xa`, `dao_co_thu`.
- `DONG_*`: phần động hoặc đổi trạng thái, vật liệu PBR thường: cánh cối xay, đèn hải đăng, 2 vòng thiên cầu,
  `DONG_ngoc_sac_lenh` (đỏ/xanh theo sắc lệnh), cờ + băng rôn (màu theo `guild.color`), biển hiệu, đèn lồng,
  vòi phun, thác, 3 thuyền.
- `PBR_*`: tĩnh nhưng phát sáng/trong suốt (mặt đồng hồ, nhà kính, cầu ánh sáng, tinh thể đảo bay, than lửa).
- `MOC_*`: điểm neo rỗng — `MOC_to_nhiem_vu`, `MOC_to_hang_s` (gắn tờ nhiệm vụ), `MOC_nhan_*` (nhãn CSS2D),
  `MOC_nhan_vat_*` (chỗ đứng nhân vật), `MOC_camera_*` (góc camera, `extras.nhin_toi`).
- `extras.action` (Three đọc thành `userData.action`) giữ đúng chuỗi của `tagRoot()`:
  `TINH_hoiquan`/`TINH_huy_hieu` → `decrees`, `TINH_bang_nv` → `quests`, `TINH_bang_hang_s` → `questsS`,
  `TINH_dao_ky_tuc_xa` → `tasks`. Đẩy các node này vào `clickables` là bấm được như cũ.
- Nạp cần `DRACOLoader` (decoder: `three@0.170.0/examples/jsm/libs/draco/gltf/`).

## Rồng Ngũ hành (chỉ có trong ảnh render)

5 rồng Hỏa/Thủy/Mộc/Kim/Thổ dựng lại theo đúng màu, kiểu sừng/gai/đuôi, tỉ lệ và quỹ đạo `DRAGONS_SPEC` của world.js,
đặt ở thời điểm `T_RONG = 64.3` (cả 5 con trong khung toàn cảnh). Rồng là vật động trên web nên **không có trong GLB**
và bị ẩn khi bake (không in bóng/ánh lửa cố định xuống đất). Muốn thay rồng code trên web bằng rồng này là việc riêng
(cần rig + animation), chưa làm.

## Khác với world.js (cố ý)

- Huy hiệu logo dời từ (0, 9.7, 8.42) lên đầu hồi (0, 14.7, 9.62) và to hơn: chỗ cũ bị ban công Hạng S và biển hiệu che.
- Đài phun nước, quầy chợ, xe đẩy: world.js tải GLB ngoài (HuggingFace); ở đây tự dựng đài phun, bỏ quầy/xe đẩy.
- Thêm chi tiết: khung cửa sổ có song + bậu đá, cổng gỗ nẹp sắt + vòm đá, mái có độ dày và chìa mái, sàn la bàn khảm đồng,
  đá tảng ven bờ; cây có tán lá rời gom chùm (không còn khối cầu), thông là tầng cành nhọn rủ. Không dùng asset ngoài nào; logo lấy từ `web/logo_hoi.png` trên máy.
- Ánh sáng: giờ xanh chạng vạng (trời `#121520`, trăng lạnh từ sau hội quán, đèn lồng/lửa ấm phía trước).
  Theme ban ngày của web không dùng chung lightmap này được.

## Quyết định cho g3.2 (Hội trưởng chốt 07/12/2026)

**Chỉ dùng GLB khi theme là `night` hoặc `dusk`.** Các theme còn lại (`anime`, `day`, `sunset`, `winter`, `blossom`)
giữ nguyên cảnh dựng bằng code hiện tại. Khi đổi theme sang/khỏi night/dusk, web bật/tắt phần GLB tương ứng.

## g3.2 — GLB trên bảng Công ty (đã làm 07/12/2026)

- **Server** (`server.py`): `/api/canh3d` cho biết có GLB/ảnh không; `/canh3d/<tên>` chỉ phát 2 tên trong
  `CANH3D_FILES` (`hoiquan_tinh.glb` → `model/gltf-binary`, `du_phong_toan_canh.jpg`), chỉ nhóm Công ty. Test: `tests/test_canh3d.py`.
- **Menu bản đồ (phím M) → Đồ họa** (chỉ nhóm Công ty, lưu `localStorage.doHoa`):
  - *Phim* (mặc định): theme night/dusk → cảnh bake + bloom mềm (0.5 / 0.62 / ngưỡng 1.15, chỉ đèn/lửa/ngọc sắc lệnh vượt ngưỡng).
  - *Chuẩn*: cảnh code như trước.
  - *Tắt 3D*: không dựng/không vẽ 3D, hiện `du_phong_toan_canh.jpg`.
- **world.js**: vật code tĩnh bị ẩn khi bật GLB; vật động/bấm được vẫn là code (tờ nhiệm vụ, thiên cầu + ngọc sắc lệnh,
  cờ, băng rôn, biển hiệu, nhân vật kể cả phiên Claude, nhãn, rồng, khinh khí cầu, chim, nước, hạt). Node GLB trùng
  (`DONG_vong_thien_cau_*`, `DONG_ngoc_sac_lenh`, `DONG_co_*`, `DONG_bang_ron`, `DONG_bien_hieu`) bị ẩn.
  `TINH_*` có `action` được đưa vào `clickables`; raycast bỏ qua vật đang ẩn.
- **Màu**: EffectComposer áp ACES ở OutputPass cho cả khung hình nên `toneMapped=false` không có tác dụng →
  vật liệu unlit được nhân nghịch đảo ACES trong shader; trời là gradient lấy màu từ ảnh render (cũng qua nghịch đảo ACES);
  biển hạ sàng phản chiếu Water.js (`uSan` 0.32, Chuẩn = 1). Đối chiếu điểm ảnh với `du_phong_toan_canh.jpg` cùng góc camera:
  trời 71,85,126 / 72,86,128; cát 23,19,25 / 21,16,22; đá 15,18,22 / 16,20,21.
- Không có GLB (chưa build) hoặc nạp lỗi → giữ cảnh code, chỉ `console.warn`, bảng việc chạy bình thường.
- Ảnh chụp web: `ket_qua/g32/web_g32_night_phim.png`, `web_g32_dusk_phim.png`, `web_g32_night_chuan.png` (không lên git).
