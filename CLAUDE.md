# Hội quán Hỏa Long – luật cho agent

Bảng làm việc nhiều agent (Claude, Codex, Gemini) của Hội trưởng. Quy trình chi tiết: `QUY_TAC_DEV.md`.

## Luôn đúng
- Trả lời Hội trưởng bằng tiếng Việt. Kết luận trước, ngắn; văn bản dài để trong file, chat chỉ đưa kết luận và đường dẫn.
- Hội trưởng quyết cuối. Không nộp đơn, chào giá hay gửi tin ra ngoài thay Hội trưởng. Không nhập mật khẩu.
- Dữ liệu Freelance và Công ty tách hẳn; không đưa dữ liệu công ty vào tài khoản AI cá nhân (việc h16).
- Mỗi thành viên chỉ ghi file trong `agents/<tên>/`. Chỉ Claude gọi thành viên khác.
- Commit khi được giao; GitHub công khai chỉ nhận bản sạch (không thông tin công ty, không dữ liệu bàn tròn).

## Trí nhớ (bắt buộc) – chat là tạm, file là trí nhớ
- Hội trưởng chốt gì: ghi ngay 1 dòng `notes/quyet-dinh.md` (ngày, quyết định, nguồn; câu quan trọng chép nguyên văn).
- Xong mốc: 1 dòng `.cowork/CC_PROGRESS.md` (giờ, việc, kết quả, bằng chứng, chờ ai); giữ "Việc tiếp theo" ≤ 3 dòng.
- Bài học: `notes/bai-hoc.md` đủ 4 cột (ngày, việc, chuyện gì, lần sau làm gì). Lặp lần hai thì đề xuất thành luật.
- Không ghi khoá, mật khẩu, token, dữ liệu khách vào sổ.
- Sau mỗi lần nén: đọc đuôi 3 sổ (hook `nap_so.py` nạp sẵn), con số và trạng thái thì đọc lại file gốc, không tin bản tóm tắt.
- Không hỏi lại điều đã có trong sổ quyết định. Việc anh đã trả lời hoặc bảo "làm sau" thì rút khỏi danh sách chờ.
- Đọc hẹp (grep rồi đọc đoạn), lọc kết quả lệnh, không đọc lại file vừa sửa. Chờ sự kiện bằng tiến trình nền.
