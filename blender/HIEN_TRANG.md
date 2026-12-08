# Hiện trạng cảnh 3D Hội quán (trước g3.1)

Ghi ngày 07/12/2026 từ `web/world.js` (1.422 dòng) và bảng Công ty chạy thật ở `http://localhost:8766` (phím V).
Ảnh chụp lúc ghi (không đưa lên git, nằm trong `blender/ket_qua/hien_trang/`):
`web_toan_canh_1280x800.jpg` (góc mặc định), `web_can_canh.png` (cắt vùng đảo Ký túc xá).

## Engine và hậu kỳ

- Three.js 0.170 thuần (không React Three Fiber), dựng toàn bộ bằng code trong `buildWorld(ctx)`.
- `OrbitControls`, nhãn `CSS2DRenderer`, bầu trời `Sky.js`, biển `Water.js` (512²), `RoomEnvironment` làm env map.
- `EffectComposer`: RenderPass → UnrealBloomPass (0.34 / 0.45 / 0.92) → OutputPass. Tone mapping ACESFilmic, exposure 0.96.
- Bóng: một DirectionalLight 2048² PCFSoft + HemisphereLight. Không có AO, không có lightmap.
- Texture vẽ bằng canvas (đá xây, ngói, gỗ, vữa); vật liệu `MeshStandardMaterial` màu tươi, nhám 0.78 gần như đồng loạt → cảm giác "nhựa".
- Tải tài sản ngoài lúc chạy: `fountain-center.glb`, `stall-red.glb`, `cart-high.glb` (HuggingFace, Fantasy Town Kit CC0), `Parrot.glb`, `Stork.glb` và `waternormals.jpg` (jsDelivr, ví dụ three.js). Mất mạng thì dùng phương án dựng bằng code.

## Toạ độ chính (hệ Three, Y lên)

| Vật thể | Vị trí | Ghi chú |
|---|---|---|
| Đảo chính | lưới 114×114, 128 ô, hàm `mainIslandHeight` | quảng trường phẳng y≈0.7 quanh (0, 6); nền hội quán y≈3.3 |
| Đại Hội quán | nhóm (0, 3.3, −14) | thân 26.4×9.8×16.2, mái hai dốc, tháp chuông 8.8×15.2, 2 tháp tròn x=±15.2 |
| Bảng nhiệm vụ | (−10.5, 0.7, 6), quay y 0.48 | 16 tờ nhiệm vụ 3D trong nhóm `papers` (0, 4.2, .35) |
| Ban công Hạng S | `sBoard` (0, 8.5, 8.55) trong nhóm hội quán | tối đa 4 tờ Hạng S |
| Xưởng Bản đồ / Quán Rượu Gió / Hải đăng / Hiệu sách | (−23,−3) / (23,−2) / (−21,21) / (22,16) | |
| Đảo Ký túc xá (bay) | (41, 14.5, −22) | |
| Đảo Cổ thụ (bay) | (−39, 11.5, 18) | |
| Bến cảng, 3 thuyền | z 33–48 | |
| 6 cột đèn | (±15,0) (±14,18) (±4,30) | |
| Camera mặc định | (74, 48, 92) nhìn (0, 7, −4), FOV dọc 42° | VIEWS: `all`, `guild`, `board` |

## Vật thể bấm được (`clickables`, `userData.action`)

| action | Vật thể | Bấm thì |
|---|---|---|
| `quests` | nhóm Bảng nhiệm vụ | bay camera `board`, mở tab Nhiệm vụ |
| `questsS` | Ban công Hạng S | bay camera `guild`, mở tab |
| `decrees` | cả nhóm Hội quán + nhân vật Hội trưởng | mở Sắc lệnh |
| `tasks` | Đảo Ký túc xá | mở Việc hội |
| `job:<id>` | từng tờ nhiệm vụ (đổi theo dữ liệu) | mở chi tiết việc |
| `dragon:<fire/water/wood/metal/earth>` | 5 rồng Ngũ hành | rồng gầm + khạc lửa |
| `member:<claude/codex/gemini>` | nhân vật thành viên | gọi/bỏ khỏi bàn tròn |
| `sess:<id>` | nhân vật phiên Claude (thêm/bớt theo dữ liệu) | mở trang Phiên Claude |

Nhãn CSS2D cũng gọi `doAction` khi bấm.

## Chuyển động và trạng thái

- Theo dữ liệu (`sync`): ngọc sắc lệnh trên thiên cầu đổi **đỏ** khi có sắc lệnh chờ, **xanh** khi không (và nhịp đập); màu cờ/băng rôn theo `guild.color`; chữ biển hiệu theo tên hội; tờ nhiệm vụ dựng lại khi danh sách việc đổi; bong bóng "…" khi thành viên đang gõ.
- Hoạt cảnh liên tục: cánh cối xay quay, thiên cầu xoay, cờ bay, thuyền nhấp nhô, vòi phun, khinh khí cầu bay vòng, chim GLB bay, 5 rồng bay quỹ đạo, nhân vật đi lang thang, cỏ 3.600 bụi lay gió.
- 7 phong cách bản đồ (phím M): `anime` (mặc định, ban ngày), `day`, `sunset`, `night`, `dusk`, `winter`, `blossom` — đổi trời, nắng, nước, màu lá, bật đèn lồng/cửa sổ khi tối.

## Hệ quả cho g3.1 / g3.2

- Ánh sáng bake là cố định một thời điểm. g3.1 bake **giờ xanh chạng vạng** (đúng tông `#121520` của look-dev, gần theme `night`/`dusk`). Theme ban ngày không dùng chung được lightmap này — g3.2 cần Hội trưởng chọn: khoá cảnh 3D về một theme tối, hoặc chỉ dùng GLB khi theme là night/dusk và giữ cảnh code cho các theme còn lại.
- Rồng, nhân vật, thuyền bay, chim, cỏ, nước, lửa: để realtime như hiện nay, không bake.
