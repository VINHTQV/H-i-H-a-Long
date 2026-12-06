"""Thanh trạng thái cho Claude Code: ghi % hạn mức thật (5 giờ / tuần) cho hội quán đọc.

Claude Code gửi JSON trạng thái vào stdin của lệnh statusLine. Script này lưu phần
rate_limits vào usage_claude.json (cạnh file này) rồi in một dòng ngắn.
Bật bằng cách thêm vào ~/.claude/settings.json:
  "statusLine": {"type": "command", "command": "python E:/freelancers/quanly/claude_statusline.py"}
"""
import json
import os
import sys
import time

sys.stdout.reconfigure(encoding="utf-8")
try:
    data = json.load(sys.stdin)
except ValueError:
    data = {}
rl = data.get("rate_limits") or {}
out = os.path.join(os.path.dirname(os.path.abspath(__file__)), "usage_claude.json")
if rl:
    tmp = out + ".tmp"
    with open(tmp, "w", encoding="utf-8") as f:
        json.dump({"rate_limits": rl, "model": (data.get("model") or {}).get("display_name"), "time": time.time()}, f)
    os.replace(tmp, out)


def pct(w):
    v = (rl.get(w) or {}).get("used_percentage")
    return "?" if v is None else f"{round(v)}%"


model = (data.get("model") or {}).get("display_name") or "Claude"
print(f"Hỏa Long · {model} · 5 giờ {pct('five_hour')} · tuần {pct('seven_day')}")
