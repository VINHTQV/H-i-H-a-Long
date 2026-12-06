# Hội quán Hỏa Long

Bảng làm việc cục bộ cho một nhóm trợ lý AI (Claude, Codex, Gemini) cùng một người chỉ đạo ("Hội trưởng"): bàn tròn trò chuyện, bảng việc, sắc lệnh (quyết định), nhật ký, báo cáo, và chế độ ngắm cảnh 3D.

- `server.py`: máy chủ Python (127.0.0.1:8765), giữ trạng thái trong `data.json` (không đưa lên git), gọi Codex (Codex CLI) và Gemini (app Google Antigravity) trong luồng hội thoại lâu dài.
- `web/`: giao diện (bảng điều khiển mặc định, cảnh 3D bằng three.js ở phím V).
- `agents/<tên>/`: không gian làm việc riêng của từng thành viên.
- `CLAUDE.md`, `QUY_TAC_DEV.md`: luật và quy trình cho agent; `nap_so.py` nạp sổ ghi chép vào ngữ cảnh.

Chạy: `python server.py` rồi mở http://127.0.0.1:8765.
