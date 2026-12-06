"""Chờ lệnh Hội trưởng gửi Claude trên bàn tròn — dùng cho phiên trực (chạy nền, không tốn token khi chờ).

Phiên trực chạy:  python cho_lenh.py   (Bash run_in_background)
Script đứng chờ, KHÔNG in gì, cho tới khi:
  - công tắc "Claude trực" trên bảng đang BẬT (data.json → watch.on), và
  - có tin Hội trưởng gửi Claude (to có "claude", hoặc không ghi người nhận) mà Claude chưa trả lời,
    và số seq lớn hơn lần báo trước (lưu ở .cho_lenh_seq để không báo lặp).
Khi đó in các lệnh (mỗi dòng một JSON) rồi thoát. Phiên trực xử lý xong thì chạy lại script.
Tắt công tắc: script cứ đứng chờ, phiên trực không bị đánh thức, không tốn token.
"""
import json
import os
import sys
import time

ROOT = os.path.dirname(os.path.abspath(__file__))
DATA = os.path.join(ROOT, "data.json")
MARK = os.path.join(ROOT, ".cho_lenh_seq")


def read(path, default):
    for _ in range(5):
        try:
            with open(path, encoding="utf-8") as f:
                return json.load(f)
        except (OSError, ValueError):
            time.sleep(0.1)
    return default


def pending(state, after):
    out = []
    for m in state.get("messages", []):
        if m.get("from") != "user" or m.get("kind") not in ("ask", None):
            continue
        seq = m.get("seq") or 0
        if seq <= after or "claude" not in (m.get("to") or ["claude"]) or "claude" in (m.get("seen_by") or []):
            continue
        out.append({"seq": seq, "time": m.get("time"), "to": m.get("to"), "text": m.get("text", ""),
                    "files": [f.get("path") for f in m.get("files") or []]})
    return out


def main():
    sys.stdout.reconfigure(encoding="utf-8")
    after = read(MARK, {}).get("seq", 0) if os.path.exists(MARK) else 0
    if after == 0:   # lần đầu: chỉ báo lệnh mới từ giờ, không báo lại lịch sử cũ
        after = max((m.get("seq") or 0 for m in read(DATA, {}).get("messages", []) if m.get("from") == "user"), default=0)
        with open(MARK, "w", encoding="utf-8") as f:
            json.dump({"seq": after}, f)
    while True:
        state = read(DATA, {})
        if (state.get("watch") or {"on": True}).get("on", True):
            new = pending(state, after)
            if new:
                with open(MARK, "w", encoding="utf-8") as f:
                    json.dump({"seq": max(n["seq"] for n in new)}, f)
                for n in new:
                    print(json.dumps(n, ensure_ascii=False))
                return
        time.sleep(3)


if __name__ == "__main__":
    main()
