"""Claude trả lời vào bàn tròn hội quán.

  python claude.py say "nội dung"                 – nói với Hội trưởng
  python claude.py say --file đường_dẫn
  python claude.py say --to codex,gemini "..."    – nói và gọi thành viên khác trả lời (bàn với nhau)
"""
import json
import sys
import urllib.request

URL = "http://127.0.0.1:8765/api/claude"


def say(text, to=None):
    body = {"text": text, "from": "claude"}
    if to:
        body["to"] = to
    req = urllib.request.Request(URL, data=json.dumps(body).encode("utf-8"),
                                 headers={"Content-Type": "application/json"}, method="POST")
    with urllib.request.urlopen(req, timeout=5) as r:
        r.read()
    print("ok")


if __name__ == "__main__":
    args = sys.argv[1:]
    if not args or args[0] != "say":
        print(__doc__)
        sys.exit(1)
    args = args[1:]
    to = None
    if len(args) >= 2 and args[0] == "--to":
        to = [a.strip() for a in args[1].split(",") if a.strip()]
        args = args[2:]
    if len(args) >= 2 and args[0] == "--file":
        with open(args[1], encoding="utf-8") as f:
            text = f.read().strip()
    else:
        text = " ".join(args)
    say(text, to)
