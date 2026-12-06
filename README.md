# Hội quán Hỏa Long

Bảng làm việc cục bộ cho một nhóm trợ lý AI (Claude, Codex, Gemini) cùng một người chỉ đạo ("Hội trưởng"): bàn tròn trò chuyện, bảng việc, sắc lệnh (quyết định), nhật ký, báo cáo, và chế độ ngắm cảnh 3D.

- `server.py`: máy chủ Python (127.0.0.1:8765), giữ trạng thái trong `data/<nhóm>/data.json` (không đưa lên git), gọi Codex (Codex CLI) và Gemini (app Google Antigravity) trong luồng hội thoại lâu dài.
- `web/`: giao diện (bảng điều khiển mặc định, cảnh 3D bằng three.js ở phím V).
- `agents/<tên>/`: không gian làm việc riêng của từng thành viên.
- `CLAUDE.md`, `QUY_TAC_DEV.md`: luật và quy trình cho agent; `nap_so.py` nạp sổ ghi chép vào ngữ cảnh.

Chạy: `python server.py` rồi mở http://127.0.0.1:8765.

## Cài trên máy khác

1. Cài Python 3.10+ (CAI_DAT.bat hỏi cài bằng winget nếu thiếu).
2. Tải ZIP repo, giải nén vào một thư mục riêng, vd `%USERPROFILE%\HoiQuan\` (để thư mục `quanly` nằm trong đó).
3. Chạy `CAI_DAT.bat`: tạo thư mục, hỏi nhóm chính của máy (ghi `config.local.json`), tạo hook nạp sổ cho Claude, lối tắt "Hoi quan" trên Desktop, rồi in kết quả kiểm tra máy.
4. Mở bảng bằng lối tắt. Tự đăng nhập Codex, Antigravity, Claude.

## Hai nhóm (h11)

`Mo_quan_ly.bat` mở hai bảng: Freelance ở http://127.0.0.1:8765, Công ty ở http://127.0.0.1:8766 (nút chuyển nhóm ở thanh trái). Mỗi nhóm là một tiến trình riêng với dữ liệu riêng trong `data/<nhóm>/` và luồng Codex/Gemini riêng, nên hai nhóm không lẫn dữ liệu. Nhóm Công ty để thư mục thành viên, dự án, tệp gửi trong `data/congty/`.

`config.local.json` (không lên git): `khong_gian` (nhóm chính, nhận dữ liệu cũ ở gốc khi nâng cấp), `chu_hoi`, `gioi_thieu` (lời giới thiệu chủ hội cho agent), `port_freelance`, `port_congty`, `origins`.

## Sao lưu, chuyển máy (h3) và kiểm tra máy (h4)

Màn "Kiểm tra máy" (phím 8) cho biết Python, Codex, Antigravity, phiên Claude trực, Tailscale, ổ đĩa có sẵn sàng không, và có nút "Sao lưu ngay". Bảng tự sao lưu mỗi ngày một lần vào `backups/<nhóm>-<ngày>.zip`, giữ 15 bản. Chuyển máy: chép file zip, giải nén vào thư mục `quanly` của máy mới, chạy `CAI_DAT.bat`. Kiểm tra từ dòng lệnh: `python server.py --kiem-tra`.
