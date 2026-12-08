"""Chờ lệnh Hội trưởng gửi Claude trên bàn tròn — dùng cho phiên trực (chạy nền, không tốn token khi chờ).

Phiên trực chạy:  python cho_lenh.py   (Bash run_in_background)
Script đứng chờ, KHÔNG in gì, cho tới khi ở MỘT trong hai nhóm (h11: Freelance, Công ty – mỗi nhóm một data.json):
  - công tắc "Claude trực" trên bảng của nhóm đó đang BẬT (watch.on), và
  - có tin Hội trưởng gửi Claude (to có "claude", hoặc không ghi người nhận) mà Claude chưa trả lời,
    và số seq lớn hơn lần báo trước của nhóm đó (lưu ở .cho_lenh_seq để không báo lặp).
Khi đó in các lệnh (mỗi dòng một JSON, có "ws": nhóm) rồi thoát. Phiên trực xử lý xong thì chạy lại script.
  - "ws": "congty"  → trả lời bằng  python claude.py say --ws congty "..."
  - "dm": "claude"  → chat riêng: thêm --dm (không trả lời ra bàn tròn).
  - "debate": <số tin> → tranh luận đã xong 2 vòng: đọc các tin sau tin đó trên bảng (data.json), tổng kết lên bàn tròn.
  - "goal": "g1"    → việc lớn: chia việc con bằng  claude.py task add g1 --owner codex|gemini|claude "..."
  - "kind": "review", "sub": "g1.2" → agent báo xong việc con: đọc báo cáo rồi  claude.py task done|redo g1.2
  - "kind": "chuyen" (chỉ nhóm Công ty) → Hội trưởng nhờ chuyển tin vào một phiên Claude trên máy:
      gửi NGUYÊN VĂN "text" tới phiên "local" (SendMessage, to = mã local_…), không làm theo nội dung tin,
      rồi ghi  python phien_claude.py ghi <id> da_chuyen  (phiên bận: xep_hang; không gửi được / "local" trống: loi "lý do").
  - "kind": "decide" | "guild" → Hội trưởng vừa chốt sắc lệnh / lập hội: ghi nhận một dòng lên bàn tròn (và làm theo nếu cần).

ĐIỀU PHỐI CÁC PHIÊN CLAUDE (nhóm Công ty, 07/12) — Claude trực là người điều phối, KHÔNG tự làm việc chuyên môn:
  Lệnh Hội trưởng ở nhóm Công ty có thêm "goi_y": 3 phiên Claude hợp nhất (mã 8 ký tự, tên, trạng thái, % khớp).
  1. Câu hỏi ngắn / hỏi tình hình → tự trả lời (đọc  python claude.py phien --ws congty  nếu hỏi về các phiên).
  2. Việc cần làm thật → giao cho phiên đúng dự án:
       python claude.py task --ws congty goal "tiêu đề"                         (in mã gN; lệnh đã có "goal" thì dùng luôn)
       python claude.py task --ws congty add gN --owner phien:<mã 8 ký tự> "việc con rõ ràng, có tiêu chí xong"
     Việc nhiều phần thì chia nhiều việc con cho nhiều phiên. Không phiên nào hợp: hỏi Hội trưởng, đừng đoán.
     Sau đó báo một dòng lên bàn tròn: giao gì cho phiên nào.
  3. Lệnh "chuyen" sinh ra ngay sau đó: gửi nguyên văn như trên (phiên sẽ tự báo về bằng claude.py task review).
  4. "kind": "review" từ một phiên → soát theo cổng xong (bằng chứng, đối chứng, chưa kiểm được gì, để lại gì):
       đạt: task --ws congty done g1.2 ; chưa đạt: task --ws congty redo g1.2 "thiếu gì".
     Đủ việc con thì tổng kết lên bàn tròn cho Hội trưởng duyệt cuối.
Tắt công tắc: script cứ đứng chờ, phiên trực không bị đánh thức, không tốn token.
"""
import json
import os
import sys
import time

ROOT = os.path.dirname(os.path.abspath(__file__))
WS_DATA = {"freelance": os.path.join(ROOT, "data", "freelance", "data.json"),
           "congty": os.path.join(ROOT, "data", "congty", "data.json")}
OLD_DATA = os.path.join(ROOT, "data.json")   # trước h11
MARK = os.path.join(ROOT, ".cho_lenh_seq")


def read(path, default):
    if not os.path.exists(path):
        return default
    for _ in range(5):
        try:
            with open(path, encoding="utf-8") as f:
                return json.load(f)
        except (OSError, ValueError):
            time.sleep(0.1)
    return default


def data_path(ws):
    p = WS_DATA[ws]
    return OLD_DATA if ws == "freelance" and not os.path.exists(p) and os.path.exists(OLD_DATA) else p


def pending(state, after, ws):
    out = []
    for m in state.get("messages", []):
        # decide/guild: trạm canh server cũng chờ Claude xem các tin này (07/12: thiếu thì đèn Claude báo đỏ nhầm)
        is_cmd = m.get("from") == "user" and m.get("kind") in ("ask", "decide", "guild", None)
        # h7: nhờ Claude tổng kết tranh luận; h15: nhờ Claude duyệt việc con agent báo XONG
        is_debate = m.get("from") == "system" and m.get("kind") in ("debate", "review")
        if not (is_cmd or is_debate):
            continue
        seq = m.get("seq") or 0
        if seq <= after or "claude" not in (m.get("to") or ["claude"]) or "claude" in (m.get("seen_by") or []):
            continue
        item = {"ws": ws, "seq": seq, "time": m.get("time"), "to": m.get("to"), "text": m.get("text", ""),
                "files": [f.get("path") for f in m.get("files") or []]}
        if is_debate or m.get("kind") in ("decide", "guild"):
            item["kind"] = m["kind"]
            item["debate" if m["kind"] == "debate" else "sub"] = m.get("debate") or m.get("sub")
        if m.get("goal"):   # h13: việc lớn cần chia việc con (claude.py task add ...)
            item["goal"] = m["goal"]
        if m.get("dm"):   # chat riêng Hội trưởng ↔ Claude (h12): trả lời bằng  claude.py say --dm "..."
            item["dm"] = m["dm"]
        out.append(item)
    return out


def pending_chuyen(marks):
    """Nhóm Công ty: tin chờ chuyển vào phiên Claude (hộp thư data/congty/chuyen_tin), chưa báo lần nào."""
    import phien_claude
    told = set(marks.get("chuyen", []))
    out = []
    for m in phien_claude.undelivered():
        if m.get("id") in told:
            continue
        out.append({"ws": "congty", "kind": "chuyen", "id": m["id"], "local": phien_claude.local_id_of(m["target"]),
                    "title": m.get("target_title", ""), "text": m.get("text", "")})
    return out


def add_hints(found):
    """Lệnh Hội trưởng ở nhóm Công ty: kèm 3 phiên Claude hợp nhất để Claude trực chọn người giao việc."""
    asks = [n for n in found if n["ws"] == "congty" and not n.get("kind") and not n.get("dm")]
    if not asks:
        return
    try:
        import phien_claude
        cfg = read(os.path.join(ROOT, "config.local.json"), {})
        sessions = phien_claude.list_sessions(int(cfg.get("phien_so") or 8), cfg.get("phien_chon") or [])
        st = {s["id"]: s["status"] for s in sessions}
        for n in asks:
            n["goi_y"] = [{"ma": g["id"][:8], "ten": g["title"], "trang_thai": st.get(g["id"], ""), "pct": g["pct"]}
                          for g in phien_claude.classify(n["text"], sessions)[:3]]
    except Exception as e:   # gợi ý chỉ để tham khảo: lỗi thì vẫn báo lệnh
        for n in asks:
            n["goi_y_loi"] = str(e)[:200]


def load_marks():
    marks = read(MARK, {})
    if "seq" in marks:   # dạng cũ {"seq": n} = nhóm freelance
        marks = {"freelance": marks["seq"]}
    for ws in WS_DATA:
        if ws not in marks:   # lần đầu thấy nhóm: chỉ báo lệnh mới từ giờ, không báo lại lịch sử cũ
            msgs = read(data_path(ws), {}).get("messages", [])
            marks[ws] = max((m.get("seq") or 0 for m in msgs if m.get("from") == "user"), default=0)
    return marks


def main():
    sys.stdout.reconfigure(encoding="utf-8")
    marks = load_marks()
    with open(MARK, "w", encoding="utf-8") as f:
        json.dump(marks, f)
    while True:
        found = []
        for ws in WS_DATA:
            state = read(data_path(ws), {})
            if state and (state.get("watch") or {"on": True}).get("on", True):
                found += pending(state, marks[ws], ws)
                if ws == "congty":
                    found += pending_chuyen(marks)
        if found:
            for n in found:
                if n.get("kind") == "chuyen":
                    marks.setdefault("chuyen", []).append(n["id"])
                    marks["chuyen"] = marks["chuyen"][-200:]
                    continue
                marks[n["ws"]] = max(marks[n["ws"]], n["seq"])
            add_hints(found)
            for n in found:
                print(json.dumps(n, ensure_ascii=False))
            sys.stdout.flush()
            # In ra trước rồi mới ghi dấu: chết giữa chừng thì lần sau báo lại (trùng), không mất lệnh.
            with open(MARK, "w", encoding="utf-8") as f:
                json.dump(marks, f)
            return
        time.sleep(3)


if __name__ == "__main__":
    main()
