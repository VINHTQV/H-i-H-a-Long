"""Claude trả lời vào bàn tròn hội quán và điều phối việc con.

  python claude.py say "nội dung"                 – nói với Hội trưởng
  python claude.py say --file đường_dẫn
  python claude.py say --to codex,gemini "..."    – nói và gọi thành viên khác trả lời (bàn với nhau)
  python claude.py say --dm "..."                 – trả lời trong chat riêng Hội trưởng ↔ Claude (lệnh có "dm")
  python claude.py say --ws congty "..."          – trả lời trên bảng nhóm Công ty (lệnh có "ws": "congty")
  Các cờ đứng TRƯỚC nội dung, theo thứ tự bất kỳ: --ws, --dm, --to.

Điều phối (h13–h15), cũng nhận --ws congty đứng trước:
  python claude.py task add g1 --owner codex "tiêu đề việc con"   – thêm việc con; Codex/Gemini được giao ngay
  python claude.py task done g1.2                                   – Claude duyệt đạt
  python claude.py task redo g1.2 "lý do"                           – trả lại (quá 3 lần thì chuyển Hội trưởng quyết)
  python claude.py task doing g1.3                                  – Claude tự nhận việc con của mình
  python claude.py task review g1.3 đường_dẫn_báo_cáo               – Claude làm xong việc của mình, chờ duyệt

Nhóm Công ty – Claude trực điều phối các PHIÊN Claude trên máy (07/12):
  python claude.py phien --ws congty                                  – danh sách phiên: mã, trạng thái, tên, dự án
  python claude.py task --ws congty goal "tiêu đề" ["mô tả"]          – mở việc lớn từ lệnh trên bàn tròn, in mã gN
  python claude.py task --ws congty add g1 --owner phien:<mã> "việc"  – giao việc con cho một phiên (mã đủ 36 ký tự
                                                                         hoặc 8 ký tự đầu); Claude trực sẽ nhận lệnh
                                                                         "chuyen" và gửi nguyên văn vào phiên đó
  Phiên làm xong tự chạy: python claude.py task --ws congty review g1.2 "kết quả" → Claude trực được gọi để duyệt.
"""
import json
import sys
import urllib.error
import urllib.request

PORTS = {"freelance": 8765, "congty": 8766}   # h11: mỗi nhóm một bảng


def post(ws, path, body):
    req = urllib.request.Request(f"http://127.0.0.1:{PORTS[ws]}{path}", data=json.dumps(body).encode("utf-8"),
                                 headers={"Content-Type": "application/json"}, method="POST")
    try:
        with urllib.request.urlopen(req, timeout=10) as r:
            return json.loads(r.read() or b"{}")
    except urllib.error.HTTPError as e:
        print("lỗi:", e.read().decode("utf-8", "replace"))
        sys.exit(1)


def say(text, to=None, dm=False, ws="freelance"):
    body = {"text": text, "from": "claude"}
    if to:
        body["to"] = to
    if dm:
        body["dm"] = "claude"
    post(ws, "/api/claude", body)
    print("ok")


def get(ws, path):
    try:
        with urllib.request.urlopen(f"http://127.0.0.1:{PORTS[ws]}{path}", timeout=30) as r:
            return json.loads(r.read() or b"{}")
    except urllib.error.HTTPError as e:
        print("lỗi:", e.read().decode("utf-8", "replace"))
        sys.exit(1)


def sessions(ws):
    return get(ws, "/api/phien").get("phien", [])


def show_sessions(ws):
    """Danh sách phiên Claude để Claude trực chọn người làm (mã 8 ký tự đầu là đủ khi giao)."""
    for s in sessions(ws):
        print(f"{s['id'][:8]}  {s['status']:<9}  {s['title'][:50]}  · {s.get('project', '')}"
              + (f"\n          hỏi gần nhất: {s['prompt'][:100]}" if s.get("prompt") else ""))


def resolve_owner(owner, ws):
    """phien:<8 ký tự đầu> → phien:<mã đủ>; mã không khớp hoặc khớp nhiều phiên thì báo lỗi."""
    if not owner.startswith("phien:") or len(owner) >= 42:
        return owner
    pre = owner[6:].lower()
    hit = [s["id"] for s in sessions(ws) if s["id"].startswith(pre)] if len(pre) >= 4 else []
    if len(hit) != 1:
        print(f"lỗi: mã phiên «{pre}» khớp {len(hit)} phiên – xem: python claude.py phien --ws {ws}")
        sys.exit(1)
    return "phien:" + hit[0]


def task(args, ws):
    if not args:
        print(__doc__)
        sys.exit(1)
    act, rest = args[0], args[1:]
    if act == "goal" and rest:
        body = {"action": "goal", "title": rest[0], "desc": " ".join(rest[1:])}
    elif act == "add" and len(rest) >= 2:
        owner = "claude"
        if len(rest) >= 3 and rest[1] == "--owner":
            owner, title = resolve_owner(rest[2], ws), " ".join(rest[3:])
        else:
            title = " ".join(rest[1:])
        body = {"action": "add", "goal": rest[0], "owner": owner, "title": title}
    elif act in ("done", "doing") and rest:
        body = {"action": act, "id": rest[0]}
    elif act == "redo" and len(rest) >= 2:
        body = {"action": "redo", "id": rest[0], "note": " ".join(rest[1:])}
    elif act == "review" and rest:
        body = {"action": "review", "id": rest[0], "report": " ".join(rest[1:])}
    else:
        print(__doc__)
        sys.exit(1)
    print(post(ws, "/api/coord", body).get("desc", "ok"))


if __name__ == "__main__":
    args = sys.argv[1:]
    if not args or args[0] not in ("say", "task", "phien"):
        print(__doc__)
        sys.exit(1)
    cmd, args = args[0], args[1:]
    to, dm, ws = None, False, "freelance"
    while args and args[0] in ("--dm", "--to", "--ws"):
        if args[0] == "--dm":
            dm, args = True, args[1:]
        elif len(args) >= 2 and args[0] == "--to":
            to, args = [a.strip() for a in args[1].split(",") if a.strip()], args[2:]
        elif len(args) >= 2 and args[0] == "--ws" and args[1] in PORTS:
            ws, args = args[1], args[2:]
        else:
            print(__doc__)
            sys.exit(1)
    sys.stdout.reconfigure(encoding="utf-8")
    if cmd == "phien":
        show_sessions(ws)
        sys.exit(0)
    if cmd == "task":
        task(args, ws)
        sys.exit(0)
    if len(args) >= 2 and args[0] == "--file":
        with open(args[1], encoding="utf-8") as f:
            text = f.read().strip()
    else:
        text = " ".join(args)
    say(text, to, dm, ws)
