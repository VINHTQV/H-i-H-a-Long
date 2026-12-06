"""Bảng quản lý local: phục vụ giao diện trong web/, lưu lựa chọn vào data.json, ghi sự kiện vào events.jsonl.

Chạy:  python server.py      → mở http://127.0.0.1:8765
- Claude theo dõi events.jsonl và trả lời qua:  python claude.py say "..."
- Codex (app Codex, gói ChatGPT) và Gemini (Gemini CLI) được server gọi tự động khi tin nhắn gửi tới họ.
"""
import glob
import json
import os
import pathlib
import queue
import re
import shutil
import sqlite3
import subprocess
import tempfile
import threading
import time
import unicodedata
from datetime import datetime
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer

ROOT = os.path.dirname(os.path.abspath(__file__))
WEB = os.path.realpath(os.path.join(ROOT, "web"))   # giao diện: index.html, style.css, app.js, world.js
WEB_TYPES = {".html": "text/html; charset=utf-8", ".css": "text/css; charset=utf-8",
             ".js": "text/javascript; charset=utf-8", ".svg": "image/svg+xml"}
# Thư mục được phép đọc báo cáo .md: thư mục cha của quanly (vd E:\freelancers).
MD_BASE = os.path.realpath(os.path.dirname(ROOT))
MD_SKIP = {".git", "node_modules", "__pycache__", ".claude", "assets"}


def md_resolve(path):
    """Trả về đường dẫn thật của file .md nếu nằm trong MD_BASE, ngược lại None."""
    if not path:
        return None
    p = path if os.path.isabs(path) else os.path.join(MD_BASE, path)
    full = os.path.realpath(p)
    if not full.lower().endswith(".md") or not full.startswith(MD_BASE + os.sep) or not os.path.isfile(full):
        return None
    return full


# ---------- Thanh sức lực (usage) của ba thành viên ----------
HOME = os.path.expanduser("~")
GEMINI_DAILY = 1500          # Google AI Pro: 1.500 lượt/ngày qua Gemini CLI (theo tài liệu Google)
USAGE_CACHE = {"t": 0, "data": None}


def _find_key(obj, key):
    if isinstance(obj, dict):
        if key in obj:
            return obj[key]
        for v in obj.values():
            r = _find_key(v, key)
            if r is not None:
                return r
    elif isinstance(obj, list):
        for v in obj:
            r = _find_key(v, key)
            if r is not None:
                return r
    return None


def _win(w):
    if not isinstance(w, dict):
        return None
    pct = w.get("used_percent", w.get("used_percentage"))
    return None if pct is None else {"pct": round(float(pct), 1), "resets_at": w.get("resets_at")}


def codex_usage():
    """Codex ghi % hạn mức (5 giờ / tuần) vào file phiên trong ~/.codex/sessions."""
    import glob
    files = glob.glob(os.path.join(HOME, ".codex", "sessions", "**", "rollout-*.jsonl"), recursive=True)
    for f in sorted(files, key=os.path.getmtime, reverse=True)[:8]:
        last = None
        with open(f, encoding="utf-8", errors="replace") as fh:
            for line in fh:
                if '"rate_limits"' in line:
                    last = line
        if not last:
            continue
        try:
            rl = _find_key(json.loads(last), "rate_limits") or {}
        except ValueError:
            continue
        return {"five": _win(rl.get("primary")), "week": _win(rl.get("secondary")),
                "updated": os.path.getmtime(f), "source": "phiên Codex gần nhất"}
    return None


def claude_usage():
    """Ưu tiên số thật từ thanh trạng thái Claude Code (usage_claude.json); không có thì ước lượng token 5 giờ."""
    f = os.path.join(ROOT, "usage_claude.json")
    if os.path.isfile(f) and time.time() - os.path.getmtime(f) < 6 * 3600:
        try:
            saved = json.load(open(f, encoding="utf-8")) or {}
            rl = saved.get("rate_limits") or {}
            if rl:
                return {"five": _win(rl.get("five_hour")), "week": _win(rl.get("seven_day")),
                        "updated": os.path.getmtime(f), "source": saved.get("source") or "thanh trạng thái Claude Code"}
        except ValueError:
            pass
    since = time.time() - 5 * 3600
    tokens = 0
    base = os.path.join(HOME, ".claude", "projects")
    for dirpath, _, files in os.walk(base):
        for fn in files:
            full = os.path.join(dirpath, fn)
            if not fn.endswith(".jsonl") or os.path.getmtime(full) < since:
                continue
            with open(full, encoding="utf-8", errors="replace") as fh:
                for line in fh:
                    if '"usage"' not in line or '"assistant"' not in line:
                        continue
                    try:
                        d = json.loads(line)
                        ts = datetime.fromisoformat(d["timestamp"].replace("Z", "+00:00")).timestamp()
                        if ts < since:
                            continue
                        u = d["message"]["usage"]
                        tokens += u.get("input_tokens", 0) + u.get("output_tokens", 0) + u.get("cache_creation_input_tokens", 0)
                    except (ValueError, KeyError, TypeError, AttributeError):
                        continue
    return {"tokens5h": tokens, "source": "ước lượng từ lịch sử phiên (chưa có số % thật)"}


def usage_report(counts):
    if time.time() - USAGE_CACHE["t"] < 90 and USAGE_CACHE["data"]:
        data = dict(USAGE_CACHE["data"])
    else:
        data = {}
        for name, fn in (("claude", claude_usage), ("codex", codex_usage)):
            try:
                data[name] = fn()
            except OSError as e:
                data[name] = {"error": str(e)}
        USAGE_CACHE.update(t=time.time(), data=dict(data))
    day = datetime.now().strftime("%Y-%m-%d")
    g = counts.get("gemini", {}).get(day, 0)
    data["gemini"] = {"today": g, "limit": GEMINI_DAILY, "day": {"pct": round(g * 100 / GEMINI_DAILY, 1)},
                      "source": "đếm lượt hội quán gọi hôm nay / 1.500 lượt Google AI Pro"}
    data["calls_today"] = {a: counts.get(a, {}).get(day, 0) for a in ("codex", "gemini")}
    return data


def md_list(limit=200):
    out = []
    for dirpath, dirs, files in os.walk(MD_BASE):
        dirs[:] = [d for d in dirs if d not in MD_SKIP and not d.startswith(".")]
        if dirpath.count(os.sep) - MD_BASE.count(os.sep) >= 4:
            dirs[:] = []
        for fn in files:
            if fn.lower().endswith(".md"):
                full = os.path.join(dirpath, fn)
                out.append({"path": os.path.relpath(full, MD_BASE), "mtime": os.path.getmtime(full)})
    out.sort(key=lambda x: -x["mtime"])
    return out[:limit]
AG_DIR = os.path.join(os.path.expanduser("~"), ".gemini", "antigravity")   # dữ liệu app Google Antigravity
NOWINDOW = getattr(subprocess, "CREATE_NO_WINDOW", 0)
PROMPT_MAX = 28000
WORKDIR = os.path.dirname(ROOT)  # E:\freelancers – để Codex/Gemini đọc được CV
ANSI = re.compile(r"\x1b\[[0-9;]*[A-Za-z]")
AGENT_DIRS = {a: os.path.join(ROOT, "agents", a) for a in ("claude", "codex", "gemini")}   # không gian làm việc riêng
DATA = os.path.join(ROOT, "data.json")
DU_AN = os.path.join(os.path.dirname(ROOT), "du_an")   # thư mục dự án cho nhiệm vụ đã nhận (ngoài repo, không lên git)
UPLOADS = os.path.join(ROOT, "uploads")   # tệp Hội trưởng gửi vào bàn tròn (không đưa lên git)
UPLOAD_MAX = 25 * 1024 * 1024
IMG_TYPES = {".png": "image/png", ".jpg": "image/jpeg", ".jpeg": "image/jpeg", ".gif": "image/gif", ".webp": "image/webp"}
EVENTS = os.path.join(ROOT, "events.jsonl")
HOST, PORT = "127.0.0.1", int(os.environ.get("HOIQUAN_PORT", "8765"))
LOCK = threading.Lock()
AGENTS = ("claude", "codex", "gemini")
AGENT_TIMEOUT = 300
GEMINI_TIMEOUT = 1200   # Gemini (Antigravity) chạy nền: việc dài như sửa giao diện được tới 20 phút

def read_cfg():
    """config.local.json (không đưa lên git): {"khong_gian": "freelance" | "congty", "chu_hoi": "tên"}."""
    try:
        with open(os.path.join(ROOT, "config.local.json"), encoding="utf-8") as f:
            return json.load(f)
    except (OSError, ValueError):
        return {}


CFG = read_cfg()
KHONG_GIAN = "congty" if CFG.get("khong_gian") == "congty" else "freelance"
CHU_HOI = str(CFG.get("chu_hoi") or "Trần Quốc Vinh")[:60]
if KHONG_GIAN == "congty":   # máy công ty: thư viện báo cáo chỉ đọc trong quanly/, không lục thư mục khác
    MD_BASE = os.path.realpath(ROOT)

STATUS_LABEL = {"new": "chưa xem", "want": "muốn apply", "applied": "đã apply", "skip": "bỏ qua",
                "todo": "chưa làm", "doing": "đang làm", "done": "xong"}


def now():
    return datetime.now().isoformat(timespec="seconds")


def fresh_state():
    """Bảng trống cho máy mới cài."""
    return {"connects": 0, "decisions": [], "jobs": [], "tasks": [], "messages": [], "seq": 0, "msg_seq": 0,
            "agents": {a: {"name": a.capitalize(), "enabled": True, "model": ""} for a in ("claude", "codex", "gemini")},
            "typing": {}, "health": {}, "usage_count": {}, "watch": {"on": True}}


def load():
    if not os.path.exists(DATA):
        save(fresh_state())
    for _ in range(5):
        try:
            with open(DATA, encoding="utf-8") as f:
                return json.load(f)
        except (json.JSONDecodeError, PermissionError):
            time.sleep(0.05)
    with open(DATA, encoding="utf-8") as f:
        return json.load(f)


def save(state):
    tmp = DATA + ".tmp"
    with open(tmp, "w", encoding="utf-8") as f:
        json.dump(state, f, ensure_ascii=False, indent=2)
    for _ in range(10):
        try:
            os.replace(tmp, DATA)
            return
        except PermissionError:
            time.sleep(0.05)
    os.replace(tmp, DATA)


def update(fn):
    """Đọc – sửa – ghi data.json dưới khoá."""
    with LOCK:
        state = load()
        result = fn(state)
        number_messages(state)
        save(state)
        return state, result


def number_messages(state):
    """Mỗi tin có id tăng dần (huy hiệu chưa đọc đếm theo id, không theo giờ – hai tin cùng giây vẫn đếm đủ)."""
    nxt = state.get("msg_seq", 0)
    for m in state.get("messages", []):
        if "id" not in m:
            nxt += 1
            m["id"] = nxt
    state["msg_seq"] = nxt


def visible_to(m, agent):
    """Agent chỉ thấy tin của chính mình, tin gửi cho mình, và tin chung không chỉ định người nhận.
    Trả lời cho một tin riêng mang theo "audience" của tin đó, nên cũng chỉ người trong nhóm đó thấy."""
    if m.get("from") == "system":
        return False
    if m.get("from") == agent:
        return True
    aud = m.get("audience") or m.get("to")
    return not aud or agent in aud


def reply_audience(state, agent):
    """Người được thấy câu trả lời của agent.
    Một lượt có thể gộp nhiều tin chưa trả lời (tin riêng lẫn tin chung), nên lấy GIAO của phạm vi các tin đó:
    câu trả lời không bao giờ lộ ra rộng hơn tin hẹp nhất trong lượt. None = tin chung (cả hội thấy)."""
    msgs = state["messages"]
    last = max((i for i, m in enumerate(msgs) if m.get("from") == agent), default=-1)
    auds = []
    for m in msgs[last + 1:]:
        if m.get("from") not in ("user", "claude") or m.get("from") == agent:
            continue
        to = m.get("to") or (["claude"] if m.get("from") == "user" else [])
        if agent in to:
            auds.append(set(m.get("audience") or to))
    if not auds:   # không còn tin chờ: theo tin mới nhất gửi tới agent như trước
        for m in reversed(msgs):
            if m.get("from") not in ("user", "claude") or m.get("from") == agent:
                continue
            to = m.get("to") or (["claude"] if m.get("from") == "user" else [])
            if agent in to:
                auds = [set(m.get("audience") or to)]
                break
    if not auds:
        return None
    aud = set.intersection(*auds) | {agent}
    return None if aud >= set(AGENTS) else sorted(aud)


def find(items, item_id):
    for it in items:
        if it.get("id") == item_id:
            return it
    raise KeyError(item_id)


def apply_action(state, a):
    """Áp một thao tác của người dùng. Trả về câu mô tả để ghi vào sự kiện và khung trao đổi."""
    kind = a.get("kind")
    if kind == "decide":
        d = find(state["decisions"], a["id"])
        d["choice"] = a.get("value")
        if str(a.get("note") or "").strip():   # ghi chú trống không xoá ghi chú đã lưu
            d["note"] = str(a["note"]).strip()[:2000]
        label = next((o["label"] for o in d["options"] if o["value"] == d["choice"]), d["choice"])
        text = f"Chốt «{d['question']}» → {label}" if d["choice"] else f"Ý kiến về «{d['question']}» (chưa chọn mức)"
        if d.get("note"):
            text += f" (ghi chú: {d['note']})"
        return text
    if kind == "job":
        j = find(state["jobs"], a["id"])
        j["status"] = a["status"]
        made = ensure_job_folder(j) if j["status"] in ("want", "applied") else False
        return f"Job «{j.get('title_vi') or j['title']}» → {STATUS_LABEL.get(j['status'], j['status'])}" + \
            (f" · đã tạo thư mục dự án {j['folder']}" if made else "")
    if kind == "jobfolder":
        j = find(state["jobs"], a["id"])
        made = ensure_job_folder(j)
        return f"Thư mục dự án cho «{j.get('title_vi') or j['title']}»: {j['folder']}" + ("" if made else " (đã có)")
    if kind == "task":
        t = find(state["tasks"], a["id"])
        t["status"] = a["status"]
        return f"Việc [{t['group']}] «{t['title']}» → {STATUS_LABEL.get(t['status'], t['status'])}"
    if kind == "connects":
        state["connects"] = max(0, int(a["value"]))
        return f"Connects còn {state['connects']}"
    if kind == "guild":
        name = str(a.get("name", "")).strip()[:60]
        if not name:
            raise ValueError("cần tên hội quán")
        state["guild"] = {"name": name, "motto": str(a.get("motto", "")).strip()[:120],
                          "color": str(a.get("color", "#2f6fdf"))[:9], "emblem": str(a.get("emblem", "compass"))[:20],
                          "master": CHU_HOI}
        return f"Hội trưởng lập hội quán «{name}»" + (f" – khẩu hiệu: {state['guild']['motto']}" if state["guild"]["motto"] else "")
    if kind == "ask":
        return str(a.get("text", "")).strip()[:4000]
    raise ValueError(f"kind không hợp lệ: {kind}")


# ---------- Codex / Gemini ----------

def find_codex():
    exe = shutil.which("codex")
    if exe:
        return exe
    try:
        loc = subprocess.run(["powershell", "-NoProfile", "-Command",
                              "(Get-AppxPackage OpenAI.Codex | Sort-Object Version -Descending | Select-Object -First 1).InstallLocation"],
                             capture_output=True, text=True, timeout=30).stdout.strip()
        exe = os.path.join(loc, "app", "resources", "codex.exe") if loc else ""
        return exe if exe and os.path.exists(exe) else None
    except (OSError, subprocess.SubprocessError):
        return None


NODE_DIRS = [r"C:\Program Files\nodejs", os.path.join(os.environ.get("APPDATA", ""), "npm")]


def agent_env():
    """PATH có Node.js – server có thể được mở trước khi cài Node nên PATH cũ chưa có."""
    env = os.environ.copy()
    env["PATH"] = os.pathsep.join(NODE_DIRS + [env.get("PATH", "")])
    return env


def find_gemini():
    exe = shutil.which("gemini", path=agent_env()["PATH"])
    return exe if exe and exe.lower().endswith((".cmd", ".exe", ".bat")) else (
        shutil.which("gemini.cmd", path=agent_env()["PATH"]) or exe)


def agent_available():
    return {"claude": True, "codex": bool(CODEX), "gemini": bool(find_antigravity())}


AG_RULE = ("Bạn đang chạy trong Google Antigravity. KHÔNG dùng công cụ chạy lệnh (run_command). "
           "Chỉ được tạo/sửa file bên trong thư mục riêng của bạn (xem dưới) và trong thư mục dự án du_an/; tuyệt đối không ghi chỗ khác. "
           "Thông tin cần thiết đã có ngay trong tin này; chỉ đọc file khi thật cần.\n")


def so_note():
    """Luật trí nhớ phiên dài + đuôi sổ quyết định, bài học, tiến độ (nap_so.py). Luồng Codex/Gemini có thể tự nén:
    nạp lại mỗi lượt để không quên quyết định của Hội trưởng."""
    try:
        import nap_so
        so = nap_so.nap()
    except Exception as e:  # sổ lỗi không được làm hỏng lượt trả lời
        so = f"(chưa đọc được sổ: {e})"
    return ("Luật trí nhớ (phiên dài): chat là tạm, file là trí nhớ. Hội trưởng chốt điều gì liên quan tới bạn thì ghi ngay "
            "1 dòng (ngày, quyết định, nguồn) vào GHI_NHO.md của bạn. Sổ chung dưới đây do Claude giữ: tin theo sổ, "
            "không hỏi lại điều đã có trong sổ. Đọc hẹp, trả lời ngắn, văn bản dài để trong bao_cao/." + chr(10) + so + chr(10))


def workspace_note(agent):
    """Đoạn prompt về không gian làm việc riêng + nội dung GHI_NHO.md (bộ nhớ dài hạn của thành viên)."""
    d = AGENT_DIRS[agent]
    try:
        with open(os.path.join(d, "GHI_NHO.md"), encoding="utf-8") as f:
            memo = f.read()[-3000:].strip()
    except OSError:
        memo = "(chưa có)"
    return f"""Không gian làm việc riêng của bạn: {d}
- Bạn đọc được mọi file trong {WORKDIR} nhưng CHỈ được ghi file trong thư mục riêng này và trong thư mục dự án {DU_AN}.
- GHI_NHO.md trong đó là bộ nhớ dài hạn của bạn: khi có điều đáng nhớ (quyết định của Hội trưởng, việc đang dở), ghi thêm một dòng có ngày.
- Báo cáo kết quả lưu vào bao_cao/<mã việc>.md (kết luận, bằng chứng, độ tin cậy) rồi nhắc đường dẫn trong câu trả lời; nháp để trong nhap/.
GHI_NHO.md hiện tại:
{memo}
"""


def slug(t):
    t = unicodedata.normalize("NFKD", str(t or "").replace("đ", "d").replace("Đ", "D"))
    t = "".join(c for c in t if not unicodedata.combining(c)).lower()
    return re.sub(r"[^a-z0-9]+", "-", t).strip("-")[:40].strip("-") or "du-an"


def job_folder_full(j):
    if not j.get("folder"):
        return None
    full = os.path.realpath(os.path.join(os.path.dirname(ROOT), j["folder"]))
    return full if full.startswith(os.path.realpath(DU_AN) + os.sep) else None


def ensure_job_folder(j):
    """Nhận nhiệm vụ: tạo du_an/<id>-<tên>/ gồm yeu_cau/ (khách gửi), lam/ (đang làm), giao_khach/ (bản giao), README, NHAT_KY.
    Trả về True nếu vừa tạo mới."""
    full = job_folder_full(j)
    if full and os.path.isdir(full):
        return False
    full = os.path.join(DU_AN, f"{safe_name(j['id'])}-{slug(j.get('title') or j['id'])}")
    for sub in ("yeu_cau", "lam", "giao_khach"):
        os.makedirs(os.path.join(full, sub), exist_ok=True)
    link = j.get("url") if str(j.get("url", "")).startswith("https://www.upwork.com/") else \
        "https://www.upwork.com/nx/search/jobs/?q=" + re.sub(r"\s+", "+", j.get("title", ""))
    readme = os.path.join(full, "README.md")
    if not os.path.exists(readme):
        with open(readme, "w", encoding="utf-8") as f:
            f.write(f"""# {j.get('title_vi') or j.get('title')}

- Mã: {j['id']} · Nhận ngày {datetime.now().strftime('%d/%m/%Y %H:%M')}
- Tên gốc: {j.get('title', '')}
- Thù lao: {j.get('pay', '')} · Cấp độ: {j.get('level', '')} · Hợp vì: {j.get('why', '')}
- Upwork: {link}

## Cách dùng thư mục
- `yeu_cau/`: mô tả gốc, tệp khách gửi, ảnh chụp yêu cầu.
- `lam/`: dữ liệu và mã đang làm, bản nháp.
- `giao_khach/`: chỉ bản cuối đã kiểm, Hội trưởng tự gửi khách.
- `NHAT_KY.md`: mỗi mốc một dòng (ngày, việc, ai làm, kết quả).

Không đưa dữ liệu công ty vào đây (h16). Không ghi mật khẩu, khoá.
""")
        with open(os.path.join(full, "NHAT_KY.md"), "w", encoding="utf-8") as f:
            f.write(f"# Nhật ký {j['id']}\n\n- {datetime.now().strftime('%d/%m %H:%M')}, Hội trưởng nhận nhiệm vụ, tạo thư mục.\n")
    j["folder"] = os.path.relpath(full, os.path.dirname(ROOT))
    return True


def folder_files(full, limit=200):
    out = []
    for dp, dirs, files in os.walk(full):
        dirs[:] = sorted(d for d in dirs if not d.startswith("."))
        if dp.count(os.sep) - full.count(os.sep) >= 3:
            dirs[:] = []
        for fn in sorted(files):
            p = os.path.join(dp, fn)
            out.append({"path": os.path.relpath(p, full).replace(os.sep, "/"), "size": os.path.getsize(p), "mtime": os.path.getmtime(p)})
            if len(out) >= limit:
                return out
    return out


def projects_note(state):
    rows = [f"- {j['id']} «{j.get('title_vi') or j['title']}»: {job_folder_full(j)}" for j in state["jobs"] if job_folder_full(j)]
    if not rows:
        return ""
    return ("Dự án đang làm (mỗi nhiệm vụ đã nhận có một thư mục; đọc yeu_cau/ trước khi làm, xem README và NHAT_KY.md). "
            "Bạn được GHI vào thư mục dự án: làm trong lam/, mỗi mốc thêm 1 dòng NHAT_KY.md (ngày, việc, tên bạn, kết quả); "
            "giao_khach/ chỉ để bản cuối đã kiểm; không xoá hay sửa tệp trong yeu_cau/ (đồ khách gửi); không ghi mật khẩu, dữ liệu công ty:\n"
            + "\n".join(rows) + "\n")


def safe_name(name):
    base = os.path.basename(str(name or "").replace("\\", "/")).strip() or "tep"
    base = re.sub(r"[^\w.\- ]", "_", base).strip(" .") or "tep"
    return base[-100:]


def clean_files(files):
    """Chỉ giữ tệp thật nằm trong uploads/ (danh sách do trình duyệt gửi kèm tin)."""
    out = []
    for f in (files or [])[:10]:
        url = str((f or {}).get("url", ""))
        if not url.startswith("/uploads/"):
            continue
        full = os.path.realpath(os.path.join(UPLOADS, url[len("/uploads/"):]))
        if not full.startswith(os.path.realpath(UPLOADS) + os.sep) or not os.path.isfile(full):
            continue
        out.append({"name": safe_name(f.get("name")), "url": url, "path": full,
                    "size": os.path.getsize(full), "image": os.path.splitext(full)[1].lower() in IMG_TYPES})
    return out


def files_note(m):
    fs = m.get("files") or []
    return (" [Tệp đính kèm, đọc tại: " + "; ".join(f["path"] for f in fs) + "]") if fs else ""


def intro_note(name, agent):
    ag = AG_RULE if agent == "gemini" else ""
    if KHONG_GIAN == "congty":
        return f"""Bạn là {name}, một thành viên trong nhóm trợ lý (Claude, Codex, Gemini) giúp Hội trưởng {CHU_HOI} làm việc chuyên môn trên máy công ty (không gian: Công ty).
{ag}Dữ liệu công ty (h16): chỉ làm trên nội dung Hội trưởng đưa vào bảng hoặc chỉ rõ đường dẫn; không tự lục tài liệu nội bộ, không chép dữ liệu khách hàng, mật khẩu, khoá vào câu trả lời hay file báo cáo. Không chạy lệnh mạng. Việc freelance không làm ở máy này."""
    return f"""Bạn là {name}, một thành viên trong nhóm trợ lý (Claude, Codex, Gemini) giúp anh Trần Quốc Vinh – GIS Specialist ở TP.HCM, 4+ năm kinh nghiệm (PostGIS, QGIS, ArcGIS, Python, CAD-to-GIS) – tìm việc freelance trên Upwork.
{ag}CV và ghi chú nằm trong thư mục hiện tại (CV_Tran_Quoc_Vinh_Upwork_EN.html, CV_Tran_Quoc_Vinh.html, Upwork_Profile_Update.md, LinkedIn_Profile_Update.md). Không chạy lệnh mạng."""


def build_prompt(state, agent):
    name = state["agents"][agent]["name"]
    pend = [f"- {d['question']} → {d.get('choice') or 'CHƯA CHỐT'}" for d in state["decisions"]]
    jobs = [f"- [{j['status']}] {j.get('title_vi', '')} / {j['title']} ({j['pay']}) – hợp vì: {j['why']}" for j in state["jobs"]]
    tasks = [f"- [{t['status']}] {t['group']}: {t['title']} (người làm: {t['owner']})" for t in state["tasks"]]
    hist = []
    for m in [m for m in state["messages"][-60:] if visible_to(m, agent)][-14:]:
        who = "Hội trưởng Vinh" if m["from"] == "user" else state["agents"].get(m["from"], {}).get("name", m["from"])
        to = f" → {', '.join(m['to'])}" if m.get("to") else ""
        hist.append(f"{who}{to}: {m['text']}{files_note(m)}")
    return f"""{intro_note(name, agent)}
{workspace_note(agent)}
{projects_note(state)}{so_note()}

Quy tắc trả lời:
- Viết tiếng Việt, ngắn gọn, đi thẳng vào việc. Proposal/nội dung gửi khách thì viết tiếng Anh.
- Không bịa kinh nghiệm hay con số không có trong CV.
- Nếu thành viên khác đã trả lời, đừng lặp lại; bổ sung hoặc góp ý khác.
- Làm theo quy tắc chung của hội trong file quanly/QUY_TAC_DEV.md: Claude điều phối, bảng việc là nguồn sự thật, kết quả viết thành báo cáo md, tối đa 3 vòng sửa rồi chuyển Hội trưởng quyết.
- Bạn có QUYỀN TRANH LUẬN VÀ SỬA SAI: nếu thấy thành viên khác (kể cả Claude) hoặc chính bạn trước đó nói sai, thiếu hoặc rủi ro, hãy nói thẳng "Mình không đồng ý / Chỗ này sai:" kèm lý do và bằng chứng (dẫn file CV, số liệu, quy định Upwork). Phản biện ý kiến, không công kích người; nếu không chắc thì nói rõ là chưa chắc.
- Tranh luận xong vẫn để Hội trưởng quyết; không tự ý coi việc gì là đã chốt.
- Chỉ in câu trả lời cuối cùng, không in quá trình suy nghĩ.

Quyết định:
{chr(10).join(pend)}

Job:
{chr(10).join(jobs)}

Việc:
{chr(10).join(tasks)}

Trao đổi gần nhất:
{chr(10).join(hist)}

Anh Vinh là Hội trưởng của hội quán{(' «' + state['guild']['name'] + '»') if state.get('guild') else ''}; các bạn là thành viên hội, job là "nhiệm vụ". Xưng hô thân thiện, gọi anh là Hội trưởng, nhưng nội dung phải thực tế.
Hãy trả lời tin nhắn mới nhất gửi tới bạn – có thể của Hội trưởng hoặc của thành viên khác đang bàn với bạn."""


def build_delta(state, agent):
    """Tin gửi vào luồng Codex đã có: các tin mới (Codex được thấy) kể từ lần Codex trả lời gần nhất + sắc lệnh."""
    last_own = max((m.get("id", 0) for m in state["messages"] if m.get("from") == agent), default=0)
    new = [m for m in state["messages"] if m.get("id", 0) > last_own and visible_to(m, agent)][-14:]
    hist = []
    for m in new:
        who = "Hội trưởng Vinh" if m["from"] == "user" else state["agents"].get(m["from"], {}).get("name", m["from"])
        to = f" → {', '.join(m['to'])}" if m.get("to") else ""
        hist.append(f"{who}{to}: {m['text']}{files_note(m)}")
    pend = [f"- {d['question']} → {d.get('choice') or 'CHƯA CHỐT'}" for d in state["decisions"]]
    return f"""[Bàn tròn Hội quán – lượt mới]
{AG_RULE if agent == "gemini" else ""}Nhắc lại: vẫn theo quy tắc ở đầu luồng này (tiếng Việt, ngắn gọn, chỉ ghi file trong thư mục riêng {AGENT_DIRS[agent]}, được phản biện, Hội trưởng quyết).
Bảng việc đầy đủ (job, việc hội) nằm ở quanly/data.json – đọc khi cần, đừng sửa.
{projects_note(state)}{so_note()}

Sắc lệnh:
{chr(10).join(pend)}

Tin mới từ lần bạn trả lời trước:
{chr(10).join(hist)}

Hãy trả lời tin mới nhất gửi tới bạn."""


QUOTA_WORDS = ("usage limit", "rate limit", "quota", "429", "resource_exhausted", "exceeded", "too many requests",
               "out of credits", "limit reached")
AUTH_WORDS = ("auth method", "not logged in", "login", "log in", "sign in", "unauthorized", "401", "credential",
              "expired token", "reauthenticate")
NET_WORDS = ("network", "connect", "timed out", "timeout", "dns", "unreachable", "econn", "socket", "offline")


def classify(err):
    e = err.lower()
    if any(w in e for w in QUOTA_WORDS):
        return "quota"
    if any(w in e for w in AUTH_WORDS):
        return "auth"
    if any(w in e for w in NET_WORDS):
        return "net"
    return "error"


def run_codex(prompt, model, thread=None):
    """Trả về (câu trả lời, loại sự cố hoặc None).
    Codex làm việc trong MỘT luồng lâu dài: lượt đầu tạo luồng mới (hiện trong app Codex như luồng của người dùng),
    các lượt sau "exec resume" đúng luồng đó nên Codex nhớ ngữ cảnh.
    Sandbox workspace-write với thư mục làm việc = quanly/agents/codex: đọc mọi nơi, chỉ ghi được trong thư mục đó
    và trong du_an/ (thư mục dự án, Hội trưởng cho phép 06/12)."""
    out = os.path.join(tempfile.gettempdir(), f"quanly_codex_{time.time_ns()}.txt")
    os.makedirs(DU_AN, exist_ok=True)
    roots = f"sandbox_workspace_write.writable_roots=['{os.path.realpath(DU_AN)}']"   # chuỗi TOML nháy đơn: không cần thoát dấu gạch chéo
    if thread:
        cmd = [CODEX, "exec", "resume", thread, "--skip-git-repo-check", "-c", 'sandbox_mode="workspace-write"', "-c", roots, "-o", out]
    else:
        cmd = [CODEX, "exec", "--skip-git-repo-check", "-s", "workspace-write", "-C", AGENT_DIRS["codex"],
               "-c", roots, "--thread-source", "user", "-o", out]
    if model:
        cmd += ["-m", model]
    cmd.append("-")
    os.makedirs(AGENT_DIRS["codex"], exist_ok=True)
    env = {k: v for k, v in os.environ.items() if k not in ("FORCE_COLOR", "CLICOLOR_FORCE")}
    env["NO_COLOR"] = "1"
    p = subprocess.run(cmd, input=prompt.encode("utf-8"), capture_output=True, timeout=AGENT_TIMEOUT, cwd=AGENT_DIRS["codex"],
                       env=env)
    err_all = ANSI.sub("", p.stderr.decode("utf-8", "replace"))   # có máy vẫn tô màu: "\x1b[1msession id:\x1b[0m"
    m = re.search(r"session id:\s*([0-9a-f-]{36})", err_all)
    if m and m.group(1) != thread:
        sid = m.group(1)

        def keep(state):
            a = state["agents"]["codex"]
            a["thread"], a["thread_primed"] = sid, True
        update(keep)
    try:
        with open(out, encoding="utf-8") as f:
            text = f.read().strip()
        os.remove(out)
    except OSError:
        text = ""
    if text:
        return text, None
    err = p.stderr.decode("utf-8", "replace") + p.stdout.decode("utf-8", "replace")
    lines = [ln for ln in err.splitlines() if "ERROR" in ln or "error" in ln.lower()]
    last = lines[-1] if lines else f"mã thoát {p.returncode}"
    if thread and re.search(r"not found|no (rollout|session|thread)|could not find", err, re.I):
        def drop(state):   # luồng cũ bị xoá trong app Codex: lượt sau tạo luồng mới
            state["agents"]["codex"].pop("thread", None)
            state["agents"]["codex"]["thread_primed"] = False
        update(drop)
        last += " (luồng cũ không còn, lượt sau Codex sẽ mở luồng mới)"
    return "Codex không trả lời được: " + last, classify(err)


def tailscale_name():
    """Tên máy trong mạng Tailscale riêng của Hội trưởng (vd desktop-x.tailXXXX.ts.net), để điện thoại mở bảng qua tailscale serve."""
    exe = shutil.which("tailscale") or r"C:\Program Files\Tailscale\tailscale.exe"
    if not os.path.isfile(exe) and not shutil.which("tailscale"):
        return None
    try:
        p = subprocess.run([exe, "status", "--json"], capture_output=True, timeout=5, creationflags=NOWINDOW)
        return (json.loads(p.stdout.decode("utf-8", "replace")).get("Self") or {}).get("DNSName", "").rstrip(".") or None
    except (OSError, ValueError, subprocess.TimeoutExpired):
        return None


def allowed_origins():
    """Nguồn được gửi lệnh: chính máy, tên Tailscale của máy (chỉ thiết bị trong mạng riêng mới tới được), và "origins" trong config.local.json."""
    out = {f"http://{HOST}:{PORT}", f"http://localhost:{PORT}"}
    ts = tailscale_name()
    if ts:
        short = ts.split(".")[0]
        out |= {f"http://{ts}", f"https://{ts}", f"http://{short}"}
    out |= {str(o).rstrip("/") for o in CFG.get("origins", []) if str(o).startswith(("http://", "https://"))}
    return out


def find_antigravity():
    """language_server.exe của app Google Antigravity (có lệnh agentapi để giao việc cho Gemini)."""
    exe = os.path.join(os.environ.get("LOCALAPPDATA", ""), "Programs", "antigravity", "resources", "bin", "language_server.exe")
    return exe if os.path.isfile(exe) else None


def antigravity_hub():
    """Phiên Antigravity đang mở: cổng và mã CSRF nội bộ, đọc từ daemon/hub_<cổng>.json do chính Antigravity ghi.
    Chỉ dùng trên 127.0.0.1 để gọi agentapi; không gửi đi đâu khác. None nếu app chưa mở."""
    try:
        out = subprocess.run(["tasklist", "/FO", "CSV", "/NH", "/FI", "IMAGENAME eq language_server.exe"],
                             capture_output=True, text=True, timeout=10, creationflags=NOWINDOW).stdout
    except (OSError, subprocess.SubprocessError):
        return None
    hubs = glob.glob(os.path.join(AG_DIR, "daemon", "hub_*.json"))
    for f in sorted(hubs, key=os.path.getmtime, reverse=True):
        try:
            with open(f, encoding="utf-8") as fh:
                d = json.load(fh)
        except (OSError, ValueError):
            continue
        if f'"{d.get("pid")}"' in out and d.get("httpPort") and d.get("csrfToken"):
            return d
    return None


def antigravity_steps(cid):
    """Số thứ tự bước cuối của hội thoại (-1 nếu chưa có) – mốc để chỉ đọc câu trả lời mới."""
    db = pathlib.Path(AG_DIR, "conversations", cid + ".db")
    try:
        con = sqlite3.connect(db.as_uri() + "?mode=ro", uri=True, timeout=2)
        try:
            r = con.execute("select max(idx) from steps").fetchone()
        finally:
            con.close()
        return r[0] if r and r[0] is not None else -1
    except sqlite3.Error:
        return -1


def antigravity_reply(cid, deadline, after=-1):
    """Chờ Gemini viết xong trong hội thoại cid (file SQLite của Antigravity), trả nội dung câu trả lời.
    Bước type 15 là lượt trả lời của mô hình; status 8 = đang viết, 3 = xong. Chữ trả lời ở field 20.1 (protobuf)."""
    db = pathlib.Path(AG_DIR, "conversations", cid + ".db")
    while time.time() < deadline:
        time.sleep(1.5)
        if not db.exists():
            continue
        try:
            con = sqlite3.connect(db.as_uri() + "?mode=ro", uri=True, timeout=2)
            try:
                rows = con.execute("select step_type, status, step_payload, error_details from steps where idx > ? order by idx",
                                   (after,)).fetchall()
            finally:
                con.close()
        except sqlite3.Error:
            continue
        if not rows:
            continue
        stype, status, payload, err = rows[-1]
        if err:
            msg = " ".join(t for _, t in pb_strings(err))[:300] or "lỗi không rõ"
            return "Gemini (Antigravity) gặp lỗi: " + msg, classify(msg)
        if stype == 15 and status == 3:
            strs = pb_strings(payload or b"")
            if any(p[:2] == (20, 7) for p, _ in strs):   # bước gọi công cụ (đọc file...), chưa phải câu trả lời cuối
                continue
            text = next((t for p, t in strs if p == (20, 1)), "").strip()
            if text:
                return text, None
    raise subprocess.TimeoutExpired("antigravity", AGENT_TIMEOUT)


def _pb_varint(b, i):
    r = s = 0
    while True:
        c = b[i]
        i += 1
        r |= (c & 0x7F) << s
        s += 7
        if c < 0x80:
            return r, i


def _pb_fields(b, path=()):
    i, n = 0, len(b)
    while i < n:
        key, i = _pb_varint(b, i)
        f, wt = key >> 3, key & 7
        if f == 0:
            raise ValueError("protobuf hỏng")
        if wt == 0:
            _, i = _pb_varint(b, i)
        elif wt == 1:
            i += 8
        elif wt == 5:
            i += 4
        elif wt == 2:
            ln, i = _pb_varint(b, i)
            v = b[i:i + ln]
            i += ln
            if i > n:
                raise ValueError("protobuf hỏng")
            yield path + (f,), v
            try:
                yield from _pb_fields(v, path + (f,))
            except (ValueError, IndexError):
                pass
        else:
            raise ValueError("protobuf hỏng")


def pb_strings(b):
    """Đọc protobuf không cần schema: mọi chuỗi UTF-8 kèm đường dẫn số field."""
    out = []
    try:
        for p, v in _pb_fields(b):
            try:
                t = v.decode("utf-8")
            except UnicodeDecodeError:
                continue
            if t and all(c.isprintable() or c in "\n\t" for c in t):
                out.append((p, t))
    except (ValueError, IndexError):
        pass
    return out


def run_gemini(prompt, model, thread=None, full=None):
    """Gemini làm việc trong MỘT hội thoại Antigravity (hiện trong app, có lịch sử): lượt đầu new-conversation,
    các lượt sau send-message vào đúng hội thoại đó. Hội thoại bị xoá thì mở cái mới bằng prompt đầy đủ (full)."""
    exe = find_antigravity()
    if not exe:
        return "Chưa thấy app Google Antigravity trên máy. Gemini của hội chạy qua Antigravity.", "auth"
    hub = antigravity_hub()
    if not hub:
        return "Antigravity chưa mở. Hội trưởng mở app Antigravity (đã đăng nhập Google) rồi gọi lại Gemini.", "down"
    if len(prompt) > PROMPT_MAX:   # dòng lệnh Windows tối đa ~32k ký tự: bớt phần giữa (job/việc), giữ quy tắc và tin mới
        prompt = prompt[:6000] + "\n…(bớt bớt phần giữa cho vừa)…\n" + prompt[-(PROMPT_MAX - 6100):]
    env = dict(os.environ, ANTIGRAVITY_LS_ADDRESS=f"127.0.0.1:{hub['httpPort']}", ANTIGRAVITY_CSRF_TOKEN=hub["csrfToken"])
    if thread:
        mark = antigravity_steps(thread)
        p = subprocess.run([exe, "agentapi", "send-message", thread, prompt],
                           capture_output=True, timeout=60, env=env, cwd=WORKDIR, creationflags=NOWINDOW)
        try:
            res = json.loads(p.stdout.decode("utf-8", "replace"))
        except ValueError:
            res = {}
        if (res.get("response") or {}).get("sendMessage") and mark >= 0:
            return antigravity_reply(thread, time.time() + GEMINI_TIMEOUT, after=mark)

        def drop(state):   # hội thoại cũ không còn: mở hội thoại mới
            state["agents"]["gemini"].pop("thread", None)
            state["agents"]["gemini"]["thread_primed"] = False
        update(drop)
        prompt = full or prompt
        if len(prompt) > PROMPT_MAX:
            prompt = prompt[:6000] + "\n…(bớt bớt phần giữa cho vừa)…\n" + prompt[-(PROMPT_MAX - 6100):]
    p = subprocess.run([exe, "agentapi", "new-conversation", f"--model={model or 'pro'}", "--title=Hội quán Hỏa Long", prompt],
                       capture_output=True, timeout=60, env=env, cwd=WORKDIR, creationflags=NOWINDOW)
    try:
        res = json.loads(p.stdout.decode("utf-8", "replace"))
    except ValueError:
        res = {}
    cid = ((res.get("response") or {}).get("newConversation") or {}).get("conversationId")
    if not cid:
        err = res.get("error") or p.stderr.decode("utf-8", "replace").strip()[-300:] or f"mã thoát {p.returncode}"
        return "Gemini (Antigravity) không nhận việc: " + err, classify(err)

    def keep(state):
        a = state["agents"]["gemini"]
        a["thread"], a["thread_primed"] = cid, True
    update(keep)
    return antigravity_reply(cid, time.time() + GEMINI_TIMEOUT)


# ---------- Trạm canh: theo dõi sức khỏe thành viên ----------

HEALTH_TEXT = {
    "quota": "{n} đã hết lượt dùng (token/quota của gói). Chờ gói hồi lại hoặc giao việc cho thành viên khác.",
    "auth": "{n} mất đăng nhập hoặc chưa đăng nhập. Hội trưởng cần đăng nhập lại. ({note})",
    "net": "{n} mất kết nối mạng. ({note})",
    "error": "{n} gặp lỗi khi làm việc. ({note})",
    "down": "{n} không phản hồi. ({note})",
    "ok": "{n} đã trực lại bình thường.",
}
CLAUDE_TIMEOUT = 180       # giây chờ Claude trả lời trước khi báo
CODEX_CHECK_EVERY = 600    # giây giữa hai lần kiểm tra đăng nhập Codex (không tốn token)


def set_health(state, agent, status, note=""):
    """Ghi trạng thái; nếu đổi thì trạm canh đăng thông báo lên bàn tròn."""
    health = state.setdefault("health", {})
    prev = health.get(agent, {}).get("status", "ok")
    health[agent] = {"status": status, "note": note[:300], "checked": now()}
    if status != prev and status != "unknown" and not (status == "ok" and prev == "unknown"):
        name = state["agents"].get(agent, {}).get("name", agent)
        state["messages"].append({"from": "system", "time": now(), "agent": agent, "status": status,
                                  "text": HEALTH_TEXT.get(status, "{n}: {note}").format(n=name, note=note or "không rõ")})


def watchdog():
    last_codex = 0
    while True:
        try:
            # Claude: tin gửi Claude quá 3 phút chưa được xem → báo.
            def check_claude(state):
                # Chỉ tin cần trả lời (hỏi, sắc lệnh); bấm đổi trạng thái job/việc thì không cần.
                pending = [m for m in state["messages"] if m.get("from") == "user"
                           and m.get("kind") in ("ask", "decide", "guild", None)
                           and "claude" in (m.get("to") or ["claude"])
                           and "claude" not in m.get("seen_by", []) and not m.get("seen")]
                if pending:
                    age = (datetime.now() - datetime.fromisoformat(pending[-1]["time"])).total_seconds()
                    if age > CLAUDE_TIMEOUT:
                        set_health(state, "claude", "down",
                                   "quá 3 phút chưa trả lời – có thể phiên Claude Code đã đóng, mất mạng hoặc hết lượt")
            update(check_claude)

            # Gemini: kiểm tra cài đặt và đăng nhập (không tốn token).
            g_ok = bool(find_antigravity()) and bool(antigravity_hub())

            def check_gemini(state):
                cur = state.get("health", {}).get("gemini", {}).get("status", "ok")
                if not g_ok:
                    if cur not in ("auth", "down"):
                        set_health(state, "gemini", "down", "Antigravity chưa mở (Gemini chạy qua app Antigravity)")
                elif cur in ("auth", "down"):
                    set_health(state, "gemini", "unknown", "Antigravity đang mở, chờ lượt trả lời đầu tiên")
            update(check_gemini)

            # Codex: kiểm tra đăng nhập mỗi 10 phút (không tốn token).
            if CODEX and time.time() - last_codex > CODEX_CHECK_EVERY:
                last_codex = time.time()
                try:
                    out = subprocess.run([CODEX, "login", "status"], capture_output=True, timeout=30)
                    msg = (out.stdout + out.stderr).decode("utf-8", "replace")
                    logged = "logged in" in msg.lower() and "not logged" not in msg.lower()
                except (OSError, subprocess.SubprocessError) as e:
                    logged, msg = False, str(e)

                def check_codex(state):
                    cur = state.get("health", {}).get("codex", {}).get("status", "ok")
                    if not logged:
                        if cur != "auth":
                            set_health(state, "codex", "auth",
                                       msg.strip().splitlines()[-1] if msg.strip() else "chưa đăng nhập")
                    elif cur == "auth":
                        set_health(state, "codex", "ok")
                update(check_codex)
        except Exception as e:  # trạm canh không được chết
            print("watchdog:", e, flush=True)
        time.sleep(30)


def post(agent, text, to=None, audience=None):
    def fn(state):
        msg = {"from": agent, "time": now(), "text": text}
        if to:
            msg["to"] = to
        if audience:
            msg["audience"] = audience
        state["messages"].append(msg)
        for m in state["messages"]:
            if m.get("from") == "user" and agent in (m.get("to") or ["claude"]):
                seen = set(m.get("seen_by", []))
                seen.add(agent)
                m["seen_by"] = sorted(seen)
        state.setdefault("typing", {})[agent] = False
        if agent == "claude" and state.get("health", {}).get("claude", {}).get("status", "ok") != "ok":
            set_health(state, "claude", "ok")
    return update(fn)[0]


QUEUES = {"codex": queue.Queue(), "gemini": queue.Queue()}


def worker(agent):
    name = agent.capitalize()
    while True:
        QUEUES[agent].get()
        problem, note, audience = None, "", None
        try:
            def mark(state):
                state.setdefault("typing", {})[agent] = True
                a = state["agents"][agent]
                thread = a.get("thread")
                full = build_prompt(state, agent)
                # Luồng đã có ngữ cảnh hội thì chỉ gửi phần mới; luồng mới (hoặc chưa mồi) gửi đầy đủ.
                prompt = build_delta(state, agent) if thread and a.get("thread_primed") else full
                a["thread_primed"] = bool(thread) or a.get("thread_primed", False)
                return prompt, a.get("model", ""), reply_audience(state, agent), thread, full
            _, (prompt, model, audience, thread, full) = update(mark)
            text, problem = run_codex(prompt, model, thread) if agent == "codex" else run_gemini(prompt, model, thread, full)
            note = text.split(":", 1)[-1].strip() if problem else ""
        except subprocess.TimeoutExpired:
            lim = GEMINI_TIMEOUT if agent == "gemini" else AGENT_TIMEOUT
            text, problem, note = (f"{name} quá {lim} giây chưa trả lời, mình dừng lượt này.", "down", f"quá {lim} giây")
        except Exception as e:  # báo lỗi vào khung trao đổi thay vì chết thread
            text, problem, note = f"{name} gặp lỗi: {e}", "error", str(e)
        post(agent, text, audience=audience)

        def health(state):
            set_health(state, agent, problem or "ok", note)
            day = datetime.now().strftime("%Y-%m-%d")
            cnt = state.setdefault("usage_count", {}).setdefault(agent, {})
            for old in [d for d in cnt if d != day]:
                del cnt[old]
            cnt[day] = cnt.get(day, 0) + 1
        update(health)


# ---------- HTTP ----------

class Handler(BaseHTTPRequestHandler):
    def log_message(self, *args):
        pass

    def _send(self, code, body, ctype="application/json; charset=utf-8"):
        data = body if isinstance(body, bytes) else body.encode("utf-8")
        self.send_response(code)
        self.send_header("Content-Type", ctype)
        self.send_header("Cache-Control", "no-store")
        self.send_header("Content-Length", str(len(data)))
        self.end_headers()
        self.wfile.write(data)

    def _state_json(self, state):
        return json.dumps({**state, "available": agent_available(), "khong_gian": KHONG_GIAN}, ensure_ascii=False)

    def _upload(self):
        from urllib.parse import urlparse, parse_qs
        n = int(self.headers.get("Content-Length") or 0)
        if n <= 0 or n > UPLOAD_MAX:
            return self._send(413, '{"error":"tệp trống hoặc quá 25 MB"}')
        name = safe_name(parse_qs(urlparse(self.path).query).get("name", ["tep"])[0])
        day = datetime.now().strftime("%Y-%m-%d")
        os.makedirs(os.path.join(UPLOADS, day), exist_ok=True)
        stored = datetime.now().strftime("%H%M%S-") + name
        full = os.path.join(UPLOADS, day, stored)
        k = 1
        while os.path.exists(full):
            k += 1
            full = os.path.join(UPLOADS, day, f"{k}-{stored}")
        data = self.rfile.read(n)
        with open(full, "wb") as f:
            f.write(data)
        url = "/uploads/" + day + "/" + os.path.basename(full)
        return self._send(200, json.dumps({"name": name, "url": url, "size": len(data),
                                           "image": os.path.splitext(full)[1].lower() in IMG_TYPES}, ensure_ascii=False))

    def _serve_upload(self):
        from urllib.parse import unquote, urlparse
        rel = unquote(urlparse(self.path).path)[len("/uploads/"):]
        full = os.path.realpath(os.path.join(UPLOADS, rel))
        if not full.startswith(os.path.realpath(UPLOADS) + os.sep) or not os.path.isfile(full):
            return self._send(404, '{"error":"not found"}')
        with open(full, "rb") as f:
            data = f.read()
        ext = os.path.splitext(full)[1].lower()
        self.send_response(200)
        # Chỉ ảnh mới hiện trực tiếp; tệp khác (kể cả html, svg) luôn tải về để không chạy mã trong trang bảng.
        self.send_header("Content-Type", IMG_TYPES.get(ext, "application/octet-stream"))
        if ext not in IMG_TYPES:
            self.send_header("Content-Disposition", "attachment")
        self.send_header("X-Content-Type-Options", "nosniff")
        self.send_header("Content-Security-Policy", "sandbox; default-src 'none'")
        self.send_header("Content-Length", str(len(data)))
        self.end_headers()
        self.wfile.write(data)

    def _json_body(self):
        n = int(self.headers.get("Content-Length") or 0)
        if n > 100_000:
            raise ValueError("body quá lớn")
        return json.loads(self.rfile.read(n) or b"{}")

    def do_GET(self):
        if self.path.startswith("/uploads/"):
            return self._serve_upload()
        if self.path.startswith("/api/state"):
            with LOCK:
                return self._send(200, self._state_json(load()))
        if self.path.startswith("/api/usage"):
            with LOCK:
                counts = load().get("usage_count", {})
            return self._send(200, json.dumps(usage_report(counts), ensure_ascii=False))
        if self.path.startswith("/api/jobfiles?"):
            from urllib.parse import urlparse, parse_qs
            jid = parse_qs(urlparse(self.path).query).get("id", [""])[0]
            with LOCK:
                j = next((x for x in load()["jobs"] if x.get("id") == jid), None)
            full = job_folder_full(j) if j else None
            if not full or not os.path.isdir(full):
                return self._send(404, '{"error":"chưa có thư mục"}')
            return self._send(200, json.dumps({"folder": full, "files": folder_files(full)}, ensure_ascii=False))
        if self.path.startswith("/api/mdlist"):
            return self._send(200, json.dumps({"files": md_list()}, ensure_ascii=False))
        if self.path.startswith("/api/md?"):
            from urllib.parse import urlparse, parse_qs
            rel = (parse_qs(urlparse(self.path).query).get("path") or [""])[0]
            full = md_resolve(rel)
            if not full:
                return self._send(404, '{"error":"không tìm thấy file md trong thư mục freelancers"}')
            with open(full, encoding="utf-8", errors="replace") as f:
                text = f.read(2_000_000)
            return self._send(200, json.dumps({"path": os.path.relpath(full, MD_BASE), "text": text}, ensure_ascii=False))
        if self.path.startswith("/assets/"):
            # Ảnh/âm thanh tải về (bầu trời CC0...). Chỉ phục vụ file nằm trong thư mục assets.
            base = os.path.realpath(os.path.join(ROOT, "assets"))
            rel = self.path.split("?", 1)[0][len("/assets/"):]
            full = os.path.realpath(os.path.join(base, rel))
            types = {".jpg": "image/jpeg", ".png": "image/png", ".webp": "image/webp", ".mp3": "audio/mpeg", ".ogg": "audio/ogg"}
            ext = os.path.splitext(full)[1].lower()
            if full.startswith(base + os.sep) and ext in types and os.path.isfile(full):
                with open(full, "rb") as f:
                    return self._send(200, f.read(), types[ext])
        if self.path.startswith("/thu/gemini/") and KHONG_GIAN != "congty":   # bản thử dùng chung API: không bật ở máy công ty
            # Bản thử giao diện Gemini tự làm trong thư mục riêng – xem song song, không đụng web/ thật.
            base = os.path.realpath(os.path.join(AGENT_DIRS["gemini"], "nhap", "web"))
            rel = self.path.split("?", 1)[0][len("/thu/gemini/"):] or "index.html"
            full = os.path.realpath(os.path.join(base, rel))
            ext = os.path.splitext(full)[1].lower()
            if full.startswith(base + os.sep) and ext in WEB_TYPES and os.path.isfile(full):
                with open(full, "rb") as f:
                    return self._send(200, f.read(), WEB_TYPES[ext])
            return self._send(404, '{"error":"not found"}')
        # Giao diện tĩnh trong web/ (chỉ đúng loại file, không ra ngoài thư mục web).
        rel = self.path.split("?", 1)[0].lstrip("/") or "index.html"
        full = os.path.realpath(os.path.join(WEB, rel))
        ext = os.path.splitext(full)[1].lower()
        if full.startswith(WEB + os.sep) and ext in WEB_TYPES and os.path.isfile(full):
            with open(full, "rb") as f:
                return self._send(200, f.read(), WEB_TYPES[ext])
        self._send(404, '{"error":"not found"}')

    def do_POST(self):
        # Chỉ nhận yêu cầu từ chính trang này (chặn trang web khác gửi lén tới localhost).
        origin = self.headers.get("Origin")
        if origin and origin not in ORIGINS:
            return self._send(403, '{"error":"origin"}')
        try:
            if self.path.startswith("/api/upload"):
                return self._upload()
            body = self._json_body()
            if self.path == "/api/action":
                to = [a for a in (body.get("to") or ["claude"]) if a in AGENTS] or ["claude"]
                files = clean_files(body.get("files")) if body.get("kind") == "ask" else []
                if files and not str(body.get("text", "")).strip():
                    body["text"] = "📎 " + ", ".join(f["name"] for f in files)

                def fn(state):
                    text = apply_action(state, body)
                    if not text:
                        raise ValueError("trống")
                    state["seq"] = state.get("seq", 0) + 1
                    seq = state["seq"]
                    msg = {"from": "user", "time": now(), "text": text, "seq": seq, "kind": body.get("kind"), "to": to}
                    if files:
                        msg["files"] = files
                    state["messages"].append(msg)
                    with open(EVENTS, "a", encoding="utf-8") as f:
                        f.write(json.dumps({"seq": seq, "time": now(), "kind": body.get("kind"), "to": to,
                                            "text": text}, ensure_ascii=False) + "\n")
                    return seq
                state, _ = update(fn)
                for a in to:
                    if a in QUEUES:
                        QUEUES[a].put(1)
                return self._send(200, self._state_json(state))
            if self.path == "/api/openfolder":   # mở thư mục dự án trong Explorer (chỉ thư mục trong du_an/)
                with LOCK:
                    j = next((x for x in load()["jobs"] if x.get("id") == body.get("id")), None)
                full = job_folder_full(j) if j else None
                if not full or not os.path.isdir(full):
                    return self._send(404, '{"error":"chưa có thư mục"}')
                sub = os.path.realpath(os.path.join(full, str(body.get("sub") or "")))
                os.startfile(sub if sub.startswith(full) and os.path.isdir(sub) else full)
                return self._send(200, '{"ok":true}')
            if self.path == "/api/watch":   # công tắc phiên Claude trực bàn tròn (cho_lenh.py đọc watch.on)
                on = bool(body.get("on"))

                def set_watch(state):
                    state["watch"] = {"on": on, "time": now()}
                state, _ = update(set_watch)
                with open(EVENTS, "a", encoding="utf-8") as f:
                    f.write(json.dumps({"time": now(), "kind": "watch", "on": on}, ensure_ascii=False) + "\n")
                return self._send(200, self._state_json(state))
            if self.path == "/api/aitask":   # Hội trưởng đánh dấu một lệnh đã giao là xong / mở lại (không thêm tin vào bàn tròn)
                seq, done = int(body.get("seq")), bool(body.get("done"))

                def mark_done(state):
                    m = next((m for m in state["messages"] if m.get("from") == "user" and m.get("seq") == seq), None)
                    if not m:
                        raise KeyError(seq)
                    m["ai_done"] = done
                    m["ai_done_time"] = now() if done else None
                state, _ = update(mark_done)
                return self._send(200, self._state_json(state))
            if self.path in ("/api/claude", "/api/agent"):
                if self.headers.get("Origin"):   # điểm này cho claude.py chạy trên máy, trình duyệt không được gửi thay agent
                    return self._send(403, '{"error":"chỉ agent trên máy được gửi"}')
                agent = body.get("from", "claude")
                if agent not in AGENTS:
                    raise ValueError("from không hợp lệ")
                # Chỉ Claude được gọi thành viên khác, tránh hai máy gọi nhau vòng vô hạn.
                to = [a for a in (body.get("to") or []) if a in QUEUES] if agent == "claude" else []
                state = post(agent, str(body["text"]), to or None)
                for a in to:
                    QUEUES[a].put(1)
                return self._send(200, self._state_json(state))
            return self._send(404, '{"error":"not found"}')
        except (KeyError, ValueError, TypeError) as e:
            return self._send(400, json.dumps({"error": str(e)}, ensure_ascii=False))


CODEX = find_codex()
ORIGINS = allowed_origins()

if __name__ == "__main__":
    update(lambda s: s.__setitem__("typing", {}))   # update() cũng đánh số các tin cũ chưa có id
    for a in QUEUES:
        threading.Thread(target=worker, args=(a,), daemon=True).start()
    threading.Thread(target=watchdog, daemon=True).start()
    print(f"Bảng quản lý: http://{HOST}:{PORT}  | Codex: {CODEX or 'không thấy'} | Gemini: {'qua Antigravity' if find_antigravity() else 'chưa có Antigravity'}", flush=True)
    ThreadingHTTPServer((HOST, PORT), Handler).serve_forever()
