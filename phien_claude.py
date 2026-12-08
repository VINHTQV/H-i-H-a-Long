"""Phiên Claude trên máy (logic "con tàu" cũ) cho nhóm Công ty.

- Đọc transcript ~/.claude/projects: mỗi phiên Claude desktop là một "thủy thủ", trạng thái suy từ lượt cuối:
  dang_lam (đang chạy) · cho_duyet (dừng giữa lượt: hỏi quyền / hỏi lại) · xong (vừa trả lời) · loi · ranh.
- Đoán phiên hợp với một tin (từ khoá trùng tên phiên ×3, dự án ×2, nội dung gần đây ×1, nhân độ hiếm).
- Hộp thư chuyển tin data/congty/chuyen_tin/: bảng ghi tin vào di.jsonl; cho_lenh.py báo phiên Claude trực
  (kind "chuyen"); phiên trực chuyển NGUYÊN VĂN vào phiên đích (SendMessage tới mã local_…) rồi ghi kết quả:
      python phien_claude.py ghi <id> <da_chuyen|xep_hang|loi> [ghi chú]
Chỉ chạy trên máy này, không gửi gì ra ngoài. Danh sách phiên muốn ghim: config.local.json "phien_chon".
"""
import json
import math
import os
import re
import sys
import threading
import time
import unicodedata
import uuid
from pathlib import Path

ROOT = Path(__file__).resolve().parent
PROJECTS = Path.home() / ".claude" / "projects"
HOP_THU = ROOT / "data" / "congty" / "chuyen_tin"
OUTBOX = HOP_THU / "di.jsonl"
RESULTS = HOP_THU / "ket_qua.jsonl"
APP_LOGS = Path(os.environ.get("LOCALAPPDATA", "")) / "Claude" / "Logs"
MAP_RE = re.compile(r"Mapping internal session (local_[0-9a-f-]{36}) to CLI session ([0-9a-f-]{36})")
STATUSES = ("da_chuyen", "xep_hang", "loi")

TAIL_BYTES = 1_500_000
MAX_AGE_DAYS = 14
RUNNING_S = 120
WAITING_S = 30 * 60
FRESH_REPLY_S = 20 * 60
MAX_MSG = 4000
SKIP_PROMPTS = ("<", "This session is being continued", "[Request interrupted", "Caveat:")
STOP = set("""a ai anh ban bi biet bo cac can cai chi cho chua co con cua da dang de den di do duoc dc em gi giup
ha hay hon khi khong ko la lai lam len luon ma minh mik mot muon nao nay nhe nhu nhung no o oi ra roi sao se
tai thanh the thi thu toi trong tu va vao ve voi xem xin nha nhi day kia vay nen phai sau truoc cung qua
the and or to of in on for is it be this that with please can you""".split())

_cache = {}
_lock = threading.Lock()


# ---------------------------------------------------------------- chữ
def _norm(s):
    s = unicodedata.normalize("NFD", s or "")
    s = "".join(ch for ch in s if unicodedata.category(ch) != "Mn")
    return s.replace("đ", "d").replace("Đ", "D").lower().strip()


def _tokens(s):
    out = []
    for w in re.split(r"[^0-9a-z]+", _norm(s)):
        w = re.sub(r"(.)\1+", r"\1", w)   # gộp chữ lặp: gittea ≈ gitea
        if len(w) >= 2 and w not in STOP:
            out.append(w)
    return out


def _text_of(content):
    if isinstance(content, str):
        return content
    if isinstance(content, list):
        return "\n".join(c.get("text", "") for c in content if isinstance(c, dict) and c.get("type") == "text")
    return ""


def _is_tool_result(content):
    return isinstance(content, list) and any(isinstance(c, dict) and c.get("type") == "tool_result" for c in content)


# ---------------------------------------------------------------- phiên Claude
def _read_records(path, size):
    with path.open("rb") as f:
        if size > TAIL_BYTES:
            f.seek(size - TAIL_BYTES)
            f.readline()
        raw = f.read()
    out = []
    for line in raw.splitlines():
        try:
            out.append(json.loads(line))
        except (ValueError, UnicodeDecodeError):
            continue
    return out


_head_title = {}   # path → (số byte đã quét, tên mới nhất): phiên dài hàng trăm MB chỉ quét phần mới ghi thêm


def _title_from_head(path):
    off, title = _head_title.get(path, (0, None))
    if path.stat().st_size < off:   # file bị ghi lại từ đầu
        off, title = 0, None
    with path.open("rb") as f:
        f.seek(off)
        for line in f:
            if not line.endswith(b"\n"):   # dòng đang ghi dở: để lần sau đọc trọn
                break
            off += len(line)
            if b'"custom-title"' in line or b'"agent-name"' in line:
                try:
                    o = json.loads(line)
                except ValueError:
                    continue
                title = o.get("customTitle") or o.get("agentName") or title
    _head_title[path] = (off, title)
    return title


def _user_prompt(o, content):
    """Câu Hội trưởng gõ (hoặc tin phiên khác chuyển tới) trong một bản ghi "user"; None nếu là kết quả công cụ / meta / lệnh bỏ qua."""
    origin = o.get("origin") if isinstance(o.get("origin"), dict) else {}
    if origin.get("kind") == "peer" and origin.get("body"):   # tin phiên khác chuyển tới
        return "📨 " + str(origin["body"])[:400]
    if _is_tool_result(content) or o.get("isMeta"):
        return None
    txt = _text_of(content).strip()
    return txt[:400] if txt and not txt.startswith(SKIP_PROMPTS) else None


def summarize(path):
    st = path.stat()
    key = str(path)
    hit = _cache.get(key)
    if hit and hit[0] == st.st_mtime and hit[1] == st.st_size:
        info = dict(hit[2])
    else:
        recs = _read_records(path, st.st_size)
        title = cwd = reply = reply_ts = None
        prompts = []
        last_turn = None
        api_error = False
        for o in recs:
            t = o.get("type")
            if t == "custom-title":
                title = o.get("customTitle") or title
            elif t == "agent-name" and not title:
                title = o.get("agentName")
            elif t == "relocated":
                cwd = o.get("relocatedCwd") or cwd
            elif t in ("user", "assistant") and not o.get("isSidechain"):
                msg = o.get("message") or {}
                content = msg.get("content")
                if t == "user":
                    cwd = o.get("cwd") or cwd
                    prompt = _user_prompt(o, content)
                    if prompt:
                        prompts.append(prompt)
                    last_turn = ("user", None)
                else:
                    txt = _text_of(content).strip()
                    if txt:
                        reply, reply_ts = txt, o.get("timestamp")
                    api_error = bool(o.get("isApiErrorMessage"))
                    last_turn = ("assistant", msg.get("stop_reason"))
        if not title and st.st_size > TAIL_BYTES:
            title = _title_from_head(path)
        if not (prompts or reply):
            return None
        info = {
            "id": path.stem,
            "title": title or f"Phiên {path.stem[:8]}",
            "project": Path(cwd).name if cwd else path.parent.name,
            "cwd": cwd,
            "prompt": prompts[-1] if prompts else "",
            "history": prompts[-8:],
            "reply": (reply or "")[:900],
            "reply_at": reply_ts,
            "finished": bool(last_turn and last_turn[0] == "assistant"
                             and last_turn[1] in ("end_turn", "stop_sequence", "max_tokens")),
            "api_error": api_error,
        }
        _cache[key] = (st.st_mtime, st.st_size, dict(info))
    age = time.time() - st.st_mtime
    if info["api_error"]:
        status = "loi"
    elif not info["finished"]:
        status = "dang_lam" if age < RUNNING_S else "cho_duyet" if age < WAITING_S else "ranh"
    else:
        status = "xong" if age < FRESH_REPLY_S else "ranh"
    info.update(status=status, updated=int(st.st_mtime * 1000))
    return info


def list_sessions(n, pick):
    if not PROJECTS.is_dir():
        return []
    cutoff = time.time() - MAX_AGE_DAYS * 86400
    files = [p for p in PROJECTS.glob("*/*.jsonl") if p.stat().st_mtime >= cutoff]
    files.sort(key=lambda p: p.stat().st_mtime, reverse=True)
    picks = [_norm(x) for x in pick if str(x).strip()]
    out, seen = [], set()
    for p in files:
        try:
            s = summarize(p)
        except OSError:
            continue
        if not s:
            continue
        nt = _norm(s["title"])
        if (picks and not any(k in nt for k in picks)) or nt in seen:
            continue
        seen.add(nt)
        out.append(s)
        if len(out) >= n:
            break
    return out


def public(s):
    return {k: v for k, v in s.items() if k not in ("history", "cwd")}


def classify(text, sessions):
    words = list(dict.fromkeys(_tokens(text)))
    if not words or not sessions:
        return []
    docs = []
    for s in sessions:
        t_title = set(_tokens(s["title"]))
        t_proj = set(_tokens(s.get("project") or "")) | set(_tokens(s.get("cwd") or ""))
        t_body = set(_tokens(" ".join(s.get("history", [])) + " " + s.get("reply", "")))
        docs.append((s, t_title, t_proj, t_body, t_title | t_proj | t_body))
    N = len(docs)
    idf = {w: math.log((N + 1) / (0.5 + sum(w in d[4] for d in docs))) for w in words}
    ranked = []
    for s, t_title, t_proj, t_body, _ in docs:
        score, hits = 0.0, []
        for w in words:
            pts = 3 if w in t_title else 2 if w in t_proj else 1 if w in t_body else 0
            if pts:
                score += pts * idf[w]
                hits.append(w)
        if score:
            ranked.append({"id": s["id"], "title": s["title"], "score": score, "hits": hits[:6]})
    if not ranked:
        return []
    top = max(r["score"] for r in ranked)
    for r in ranked:
        r["pct"] = round(100 * r["score"] / top)
        r["score"] = round(r["score"], 2)
    ranked.sort(key=lambda r: -r["score"])
    return ranked[:4]


def local_id_of(cli_id):
    """Mã phiên trong app (local_…) ứng với file transcript — app ghi cặp này vào log khi mở phiên."""
    if not APP_LOGS.is_dir():
        return ""
    for log in sorted(APP_LOGS.glob("main*.log"), key=lambda p: p.stat().st_mtime, reverse=True):
        try:
            text = log.read_text(encoding="utf-8", errors="replace")
        except OSError:
            continue
        hits = [m.group(1) for m in MAP_RE.finditer(text) if m.group(2) == cli_id]
        if hits:
            return hits[-1]
    return ""


# ---------------------------------------------------------------- hộp thư
def read_jsonl(path):
    if not path.exists():
        return []
    out = []
    for line in path.read_text(encoding="utf-8").splitlines():
        try:
            out.append(json.loads(line))
        except ValueError:
            continue
    return out


def outbox_view(limit=8):
    sent = read_jsonl(OUTBOX)[-limit:]
    res = {r["id"]: r for r in read_jsonl(RESULTS) if "id" in r}
    for m in sent:
        r = res.get(m["id"])
        m["status"] = r["status"] if r else "cho"
        m["note"] = r.get("note", "") if r else ""
    return sent[::-1]


def undelivered():
    done = {r.get("id") for r in read_jsonl(RESULTS)}
    return [m for m in read_jsonl(OUTBOX) if m.get("id") not in done]


def enqueue(text, target):
    text = (text or "").strip()
    if not text or len(text) > MAX_MSG:
        raise ValueError("Tin trống hoặc quá dài")
    if not re.fullmatch(r"[0-9a-f-]{36}", target or ""):
        raise ValueError("Mã phiên đích không hợp lệ")
    path = next(PROJECTS.glob(f"*/{target}.jsonl"), None)
    s = summarize(path) if path else None
    if not s:
        raise ValueError("Không tìm thấy phiên đích")
    item = {"id": uuid.uuid4().hex[:10], "at": int(time.time() * 1000), "text": text,
            "target": s["id"], "target_title": s["title"], "project": s["project"]}
    HOP_THU.mkdir(parents=True, exist_ok=True)
    with _lock, OUTBOX.open("a", encoding="utf-8") as f:
        f.write(json.dumps(item, ensure_ascii=False) + "\n")
    return item


def record(mid, status, note=""):
    if status not in STATUSES:
        raise ValueError("trạng thái phải là " + " | ".join(STATUSES))
    if not any(m.get("id") == mid for m in read_jsonl(OUTBOX)):
        raise ValueError("không có tin " + mid)
    HOP_THU.mkdir(parents=True, exist_ok=True)
    with _lock, RESULTS.open("a", encoding="utf-8") as f:
        f.write(json.dumps({"id": mid, "status": status, "note": note[:300], "at": int(time.time() * 1000)},
                           ensure_ascii=False) + "\n")


if __name__ == "__main__":
    sys.stdout.reconfigure(encoding="utf-8")
    a = sys.argv[1:]
    if len(a) >= 3 and a[0] == "ghi":
        record(a[1], a[2], " ".join(a[3:]))
        print("đã ghi", a[1], a[2])
    else:
        sys.exit(__doc__)
