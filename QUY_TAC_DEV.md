# Quy tắc dev – Hội quán Hỏa Long

Bản thống nhất ngày 06/12/2026. Áp dụng cho cả Claude, Codex, Gemini và mọi phần mới.
Mở được trong hội quán: nút **Báo cáo** → `quanly/QUY_TAC_DEV.md`.

Tham khảo cách vận hành của các dự án điều phối agent mã nguồn mở:
- Vibe Kanban, Cline Kanban, Kandev: bảng việc điều khiển nhiều agent (Claude Code, Codex, Gemini CLI).
- Agent Kanban: chat với agent ngay trong thẻ việc.
- Marcus: bảng là nguồn sự thật, việc giữ theo hợp đồng có hạn.
- claude-coordinator, TaskBrew: vòng làm → kiểm → duyệt, giới hạn số lần trả lại.

---

## 1. Nguyên tắc vận hành

1. **Bảng việc là nguồn sự thật duy nhất.**
   - Agent không "nhớ" việc trong đầu và không bàn riêng ngoài bảng.
   - Mọi việc, trạng thái, kết quả đều nằm trên bảng (file dữ liệu của nhóm).
   - Agent chết giữa chừng thì việc vẫn còn nguyên trên bảng.
2. **Một người điều phối.**
   - Claude chia việc, giao việc, kiểm tra kết quả, sửa phần chưa đạt.
   - Chỉ Claude được gọi agent khác (tránh vòng lặp gọi nhau).
   - Hội trưởng duyệt cuối.
3. **Vòng đời một thẻ việc:**
   `chờ → đang làm → chờ duyệt → xong`, hoặc `chờ duyệt → cần sửa → đang làm …`
   - **Hợp đồng có hạn:** thẻ "đang làm" chỉ được giữ 15 phút. Quá hạn thì trạm canh trả thẻ về "chờ" và báo lên bàn tròn.
   - **Tối đa 3 lần trả lại.** Lần thứ 4 chuyển lên Hội trưởng quyết, không sửa vòng vo mãi.
4. **Trạm canh định kỳ đẩy việc đi** (như trình điều khiển của claude-coordinator).
   - Agent không ngồi chờ nhau.
   - Hết hạn, hết token, mất đăng nhập thì báo ngay.
5. **Kết quả là báo cáo md.**
   - Mỗi việc con có một file `reports/<nhóm>/<mã-việc>.md`.
   - Thẻ việc gắn link tới file đó; bàn tròn mở đọc được.
6. **Chọn người theo sở trường và sức lực** (thanh "Sức lực hội viên"):
   - Codex: rà soát, nghiên cứu, đề xuất. Chỉ đọc.
   - Gemini: tài liệu dài, dịch, việc liên quan Google. Khi đã đăng nhập.
   - Claude: viết và sửa file, kiểm tra cuối.
   - Ai còn dưới 20% hạn mức thì không giao việc mới.

## 2. Hai nhóm làm việc: Freelance | Công ty

- Mỗi nhóm có dữ liệu, bàn tròn, báo cáo và thư mục làm việc riêng.
- Agent chạy trong nhóm nào thì chỉ được đọc thư mục của nhóm đó.
- **Công ty:** 06/12 Hội trưởng báo công ty đồng ý dùng tài khoản AI cá nhân (việc h16 xong). Dữ liệu công ty chỉ nằm trong nhóm Công ty, chỉ làm trên nội dung Hội trưởng đưa vào.
- Không bao giờ chép dữ liệu công ty sang nhóm Freelance và ngược lại.

## 3. Cấu trúc thư mục mục tiêu

Chuyển dần từng bước, không đập đi làm lại một lần.

```
quanly/
  server.py              # điểm khởi chạy, mỏng: đọc cấu hình rồi gọi app/
  app/
    http.py              # định tuyến /api/...
    store.py             # đọc/ghi dữ liệu: khoá + ghi nguyên tử + schema_version + chuyển đổi phiên bản
    agents/codex.py      # gọi codex exec (stdin, read-only)
    agents/gemini.py
    coordinator.py       # chia việc, hợp đồng có hạn, vòng duyệt
    watchdog.py          # trạm canh
    usage.py             # thanh sức lực
  web/
    index.html
    css/hoiquan.css
    js/api.js  chat.js  board.js  usage.js  world3d.js
    vendor/              # three, marked, dompurify tải về, ghim phiên bản
  data/freelance/  data/congty/   # state.json, events.jsonl
  reports/freelance/  reports/congty/
  assets/                # ảnh CC0 kèm CREDITS.txt
  tests/                 # unittest thư viện chuẩn
  config.local.json      # đường dẫn riêng của từng máy, không đưa lên git
```

## 4. Quy tắc code

**Python (server)**
- Chỉ dùng thư viện chuẩn, Python 3.10 trở lên, để mang sang máy khác là chạy được.
- Mọi thay đổi dữ liệu đi qua `store.update(fn)`.
  - Không ghi file dữ liệu trực tiếp ở chỗ khác.
  - Có `schema_version`; đổi cấu trúc thì viết hàm chuyển đổi và sao lưu trước.
- Không `except:` trống. Lỗi phải được phân loại (hết lượt / mất đăng nhập / mất mạng / lỗi) và báo lên bàn tròn.
- Gọi chương trình ngoài:
  - Truyền nội dung qua stdin, không ghép chữ người dùng vào dòng lệnh.
  - Không dùng `shell=True`; luôn đặt thời gian chờ.
- Hàm dưới khoảng 50 dòng; tên hàm và biến tiếng Anh; chú thích và chữ trên giao diện tiếng Việt.

**Bảo mật**
- POST phải kiểm tra Origin.
- Đọc file chỉ trong thư mục cho phép, dùng `realpath` và kiểm tra tiền tố như `/api/md` đang làm.
- Không lưu mật khẩu, token, khoá API trong dữ liệu hay báo cáo.
- Không đọc file đăng nhập của Claude, Codex hay Gemini, ngoài việc kiểm tra file có tồn tại.
- Thư viện frontend ghim phiên bản; dần dần tải về `web/vendor/` để không phụ thuộc CDN.

**Frontend**
- Không cần bước build; ES module thuần.
- Chữ từ dữ liệu hoặc agent luôn escape trước khi chèn. Markdown đi qua `marked` + `DOMPurify`.
- Giao diện phải dùng được ở bề ngang 750px: bảng tắt được, không đè lên nhau.
- Cảnh 3D là lớp trang trí: lỗi 3D không được làm hỏng bảng việc.

## 5. Quy trình làm một việc (kiểu senior)

1. **Thẻ việc** (ví dụ h12) có tiêu chí "xong" rõ ràng, viết trước khi code.
2. **Codex rà soát đề xuất**: rủi ro, cách làm, chỗ dễ vỡ.
3. **Claude code** theo nhánh git riêng (`feat/h12-chat-rieng`), commit nhỏ, mỗi commit một ý.
4. **Tự kiểm:**
   - Chạy `python -m unittest`.
   - Mở trình duyệt thử thật, không có lỗi console, thử ở bề ngang 750px.
5. **Codex rà soát phần thay đổi.** Claude sửa theo góp ý hợp lý; chỗ không đồng ý thì tranh luận có lý do.
6. **Hội trưởng duyệt**, rồi gộp vào nhánh chính.

**Định nghĩa "xong":**
- Đạt tiêu chí trên thẻ.
- Test qua.
- Đã thử trên trình duyệt.
- Không lỗi console.
- Dữ liệu cũ vẫn đọc được.
- Đã cập nhật thẻ việc.
- Đã báo một dòng lên bàn tròn.

## 6. Quyền của agent

| Việc | Claude | Codex | Gemini |
|---|---|---|---|
| Đọc file trong thư mục nhóm | được | được | được |
| Sửa file | được | không (read-only, chỉ mở khi Hội trưởng đồng ý) | không |
| Gọi agent khác | được | không | không |
| Đăng nhập, nhập mật khẩu | không | không | không |
| Nộp đơn Upwork, gửi tin ra ngoài | không | không | không |
| Xoá dữ liệu | chỉ khi Hội trưởng duyệt | không | không |

## 7. Mẫu bảng điều khiển áp dụng

| Mẫu | Áp dụng cho hội quán |
|---|---|
| Thanh trái chia theo module | Thanh trái chia theo nhóm (Freelance / Công ty), rồi Nhiệm vụ · Điều phối · Sắc lệnh · Nhật ký · Báo cáo |
| Ô số liệu ở đầu trang | Việc đang làm, agent đang bận, chờ duyệt, xong, Connects |
| Ô đếm theo trạng thái, bấm để lọc | Ô đếm thẻ việc theo trạng thái, bấm để lọc |
| Bảng phân công theo công đoạn, có cột Chờ quyết / Khoá / Cảnh báo | Bảng điều phối: mỗi việc lớn một dòng; cột chờ Hội trưởng quyết, khoá (hợp đồng 15 phút), cảnh báo |
| Tab Nhật ký, lịch sử lượt chạy | Nhật ký từ events.jsonl; lịch sử lượt agent (model, thời gian, kết quả) |
| Ctrl K, "Cập nhật lúc …", nút "?" | Giống vậy |
| Hai chế độ | **Bảng điều khiển** (mặc định khi làm việc) và **Hội quán 3D** (ngắm cảnh) |

## 8. Cách vận hành

**Nguyên tắc gốc:**
- **"Đúng là gì" thuộc người làm nghiệp vụ; "làm thế nào" thuộc người làm code.**
- Mọi thoả thuận được lưu **có phiên bản**.

Áp dụng cho hội quán:
- Hội trưởng sở hữu "đúng là gì": yêu cầu, ví dụ đáp án đúng, nghiệm thu.
- Agent sở hữu "làm thế nào": Claude làm, Codex rà soát.
- Hội trưởng không cần đọc code, làm việc qua bảng điều khiển và văn bản yêu cầu.

**Vòng 7 bước cho mỗi tính năng**:

| Bước | Ai | Việc |
|---|---|---|
| ① Viết yêu cầu | Hội trưởng | Theo mẫu: định nghĩa, ngưỡng, ngoại lệ. Có thể nói miệng, Claude chép lại thành mẫu để Hội trưởng duyệt |
| ② Ví dụ đáp án đúng | Hội trưởng (Claude gợi ý) | Vài trường hợp mẫu kèm kết quả mong muốn. Đây là "golden test" của hội quán |
| ③ Rà yêu cầu | Codex + Claude | Kiểm 3 điều: rõ, đo được, làm được. Đạt thì thành **yêu cầu v1** |
| ④ Làm | Claude | Code trên nhánh riêng, ghi `spec_version`, tự test |
| ⑤ Kiểm tự động | Máy | Test golden, invariant (điều luôn đúng, ví dụ "dữ liệu cũ vẫn đọc được"), so ảnh trước/sau |
| ⑥ Nghiệm thu | Hội trưởng | Xem trên bảng điều khiển rồi bấm duyệt |
| ⑦ Phát hành | Claude | Gộp vào nhánh chính, báo lên bàn tròn |

- Lỗi code thì quay lại ④.
- **Đổi yêu cầu thì tăng phiên bản** (`spec_version + 1`) và đi lại từ ③. Không sửa lén yêu cầu cũ.

**Kết luận phải có bằng chứng**:
- Báo cáo của agent ghi rõ **bằng chứng** (file, dòng, số liệu, link), **độ tin cậy** (Cao / Vừa / Thấp) và **lý do cần xem lại** nếu chưa chắc.
- Không có bằng chứng thì vẫn báo, nhưng để độ tin cậy Thấp. Không được đoán cho đủ.

**Sổ lượt chạy:** mỗi lượt agent ghi một dòng gồm mã lượt (`run-20261206T0501`), bước, thời gian, model, kết quả.

**Cấu trúc wiki của hội quán** (đặt trong `docs/`, đọc bằng nút Báo cáo):
1. **Tổng quan**: ô số liệu, sơ đồ luồng, nguyên tắc chính kèm phiên bản, công nghệ.
2. **Kế hoạch theo phiên bản**: ví dụ "Kế hoạch 0.2.0", mỗi phiên bản liệt kê việc và tiêu chí xong.
3. **Quy trình**: file này, cùng quy trình Hội trưởng ↔ agent.
4. **Ngưỡng & quy tắc**: hợp đồng 15 phút, 3 lần trả lại, dưới 20% hạn mức thì không giao.
5. **Hướng dẫn cho developer**: giải thích bằng hình cho người mới, kể cả agent mới.
6. **Đánh giá theo phiên bản** và **nhật ký lượt chạy theo ngày**.

**Đánh số phiên bản cho hội quán:**
- `0.1.0` là bản hiện tại: 3D, bàn tròn, thanh sức lực, đọc md.
- `0.2.0`: bảng điều khiển, chat riêng, git, tách file. *(06/12: đã xong git, tách file, bảng điều khiển; còn chat riêng h12.)*
- `0.3.0`: hai nhóm, điều phối.

## 9. Lộ trình áp dụng

1. **Ngay:** mọi agent đọc file này. Prompt của Codex và Gemini đã nhắc tới nó.
2. **Lượt 05:01:**
   - Làm giao diện mới.
   - `git init` kèm `.gitignore` (data/, usage_claude.json, config.local.json, *.tmp).
   - Tách CSS và JS ra khỏi index.html.
3. **06/12 (nhánh `feat/bang-dieu-khien`):** đã xong.
   - `git init`: commit mốc 0.1.0 trên `main`, `.gitignore` loại dữ liệu riêng (data.json, events.jsonl, usage_claude.json).
   - Tách file: giao diện nằm trong `web/` gồm `index.html`, `style.css`, `app.js` và `world.js` (cảnh 3D, module riêng). Server chỉ phục vụ file trong `web/` theo danh sách loại file.
   - Bảng điều khiển là chế độ mặc định, cảnh 3D là chế độ phụ (phím V). Có thanh bên theo trang, thẻ KPI, ô trạng thái để lọc, Nhật ký và Ctrl K.
4. **Tiếp theo:** chat riêng (h12) → hai nhóm (h11, kèm chuyển dữ liệu sang `data/freelance/`) → điều phối (h13–h15) → bộ test cho store, đường dẫn file, đọc hạn mức.

## Nguồn tham khảo

- [Vibe Kanban](https://github.com/BloopAI/vibe-kanban)
- [Cline Kanban](https://github.com/cline/kanban)
- [Kandev](https://github.com/kdlbs/kandev)
- [Agent Kanban](https://github.com/saltbo/agent-kanban)
- [LaneConductor](https://github.com/meller/laneconductor)
- [OpenKanban](https://github.com/TechDufus/openkanban)
- [Marcus](https://github.com/painted-porch/marcus)
- [claude-coordinator](https://pypi.org/project/claude-coordinator/0.4.100/)
- [TaskBrew](https://pypi.org/project/taskbrew/1.0.4/)
