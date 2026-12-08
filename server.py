"""Bảng quản lý local: phục vụ giao diện trong web/, lưu lựa chọn vào data.json, ghi sự kiện vào events.jsonl.

Chạy:  python server.py      → mở http://127.0.0.1:8765
- Claude theo dõi events.jsonl và trả lời qua:  python claude.py say "..."
- Codex (app Codex, gói ChatGPT) và Gemini (Gemini CLI) được server gọi tự động khi tin nhắn gửi tới họ.
"""
import atexit
import faulthandler
import glob
import json
import logging
import logging.handlers
import os
import pathlib
import queue
import re
import shutil
import sqlite3
import subprocess
import sys
import tempfile
import threading
import time
import unicodedata
from datetime import datetime, timedelta
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer

import phien_claude   # nhóm Công ty: các phiên Claude trên máy + hộp thư chuyển tin (logic "con tàu")

ROOT = os.path.dirname(os.path.abspath(__file__))
WEB = os.path.realpath(os.path.join(ROOT, "web"))   # giao diện: index.html, style.css, app.js, world.js
WEB_TYPES = {".html": "text/html; charset=utf-8", ".css": "text/css; charset=utf-8",
             ".js": "text/javascript; charset=utf-8", ".svg": "image/svg+xml",
             ".png": "image/png"}   # web/logo_hoi.png: logo riêng của Hội trưởng (không lên git)
# g3.2: cảnh tĩnh bake bằng Blender (blender/ket_qua, bị .gitignore). Chỉ phát đúng các file trong danh sách này.
CANH3D_DIR = os.path.realpath(os.path.join(ROOT, "blender", "ket_qua"))
CANH3D_FILES = {"hoiquan_tinh.glb": "model/gltf-binary", "du_phong_toan_canh.jpg": "image/jpeg"}


def canh3d_file(name):
    """Đường dẫn thật + kiểu MIME của file cảnh 3D được phép phát, hoặc None (tên lạ / chưa build)."""
    ctype = CANH3D_FILES.get(name)
    if not ctype:
        return None
    full = os.path.realpath(os.path.join(CANH3D_DIR, name))
    if not full.startswith(CANH3D_DIR + os.sep) or not os.path.isfile(full):
        return None
    return full, ctype


def canh3d_info():
    """Cho web biết có GLB/ảnh dự phòng không, để khỏi gọi file thiếu (tránh lỗi 404 trên console)."""
    glb = canh3d_file("hoiquan_tinh.glb")
    return {"glb": bool(glb), "kich_thuoc": os.path.getsize(glb[0]) if glb else 0,
            "anh": bool(canh3d_file("du_phong_toan_canh.jpg"))}
# Thư mục được phép đọc báo cáo .md: thư mục cha của quanly (vd E:\freelancers).
MD_BASE = os.path.realpath(os.path.dirname(ROOT))
MD_SKIP = {".git", "node_modules", "__pycache__", ".claude", "assets",
           "luu_tru",          # báo cáo đã xong việc, cất đi (06/12)
           "claude_memory"}    # bản sao trí nhớ Claude, không phải báo cáo


def md_hidden(rel):
    """File không phải báo cáo: trí nhớ/giới thiệu riêng của thành viên và luật cho agent. Vẫn mở được qua đường dẫn."""
    parts = rel.replace("\\", "/").split("/")
    name = parts[-1].lower()
    if name == "ghi_nho.md":
        return True
    if name == "readme.md" and len(parts) >= 3 and parts[-3] == "agents":
        return True
    return rel.replace("\\", "/").lower() == "quanly/claude.md"

# ---------- Ghi log (logs/server.log, xoay vòng 1 MB × 5; logs/crash.log cho lỗi sập cứng) ----------
LOG_DIR = os.path.join(ROOT, "logs")
LOG = logging.getLogger("hoiquan")


def setup_logging():
    """Không ghi nội dung tin nhắn vào log, chỉ ghi loại việc, kênh, người nhận, lỗi."""
    log_dir = LOG_DIR if KHONG_GIAN == "freelance" else os.path.join(LOG_DIR, KHONG_GIAN)
    os.makedirs(log_dir, exist_ok=True)
    fmt = logging.Formatter("%(asctime)s %(levelname)-7s [%(threadName)s] %(message)s", "%Y-%m-%d %H:%M:%S")
    fh = logging.handlers.RotatingFileHandler(os.path.join(log_dir, "server.log"), maxBytes=1_000_000,
                                              backupCount=5, encoding="utf-8")
    fh.setFormatter(fmt)
    sh = logging.StreamHandler(sys.stdout)
    sh.setFormatter(fmt)
    LOG.handlers[:] = [fh, sh]
    LOG.setLevel(logging.INFO)
    crash = open(os.path.join(log_dir, "crash.log"), "a", encoding="utf-8")
    crash.write(f"\n=== khởi động {datetime.now().isoformat(timespec='seconds')} pid {os.getpid()} ===\n")
    crash.flush()
    faulthandler.enable(file=crash, all_threads=True)
    sys.excepthook = lambda t, v, tb: LOG.critical("Lỗi không bắt được, server dừng", exc_info=(t, v, tb))
    threading.excepthook = lambda a: LOG.critical("Lỗi không bắt được trong luồng %s", a.thread and a.thread.name,
                                                  exc_info=(a.exc_type, a.exc_value, a.exc_traceback))
    atexit.register(lambda: LOG.warning("Server dừng (thoát bình thường hoặc Ctrl+C)"))
    watch_console_close()


def watch_console_close():
    """Windows: ghi lại khi cửa sổ server bị đóng, đăng xuất hay tắt máy (atexit không kịp chạy)."""
    if os.name != "nt":
        return
    import ctypes
    names = {0: "Ctrl+C", 1: "Ctrl+Break", 2: "đóng cửa sổ server", 5: "đăng xuất Windows", 6: "tắt máy"}

    @ctypes.WINFUNCTYPE(ctypes.c_int, ctypes.c_uint)
    def on_event(kind):
        LOG.warning("Server sắp dừng: %s (sự kiện %s)", names.get(kind, "khác"), kind)
        for h in LOG.handlers:
            h.flush()
        return 0   # để Windows xử lý tiếp như thường
    watch_console_close.handler = on_event   # giữ tham chiếu, không bị thu dọn
    ctypes.windll.kernel32.SetConsoleCtrlHandler(on_event, 1)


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
                if md_hidden(os.path.relpath(full, MD_BASE)):
                    continue
                out.append({"path": os.path.relpath(full, MD_BASE), "mtime": os.path.getmtime(full)})
    out.sort(key=lambda x: -x["mtime"])
    return out[:limit]
AG_DIR = os.path.join(os.path.expanduser("~"), ".gemini", "antigravity")   # dữ liệu app Google Antigravity
NOWINDOW = getattr(subprocess, "CREATE_NO_WINDOW", 0)
PROMPT_MAX = 28000
ANSI = re.compile(r"\x1b\[[0-9;]*[A-Za-z]")


def read_cfg():
    """config.local.json (không đưa lên git): {"khong_gian": "freelance" | "congty", "chu_hoi": "tên",
    "port_freelance": 8765, "port_congty": 8766, "origins": [...]}."""
    try:
        with open(os.path.join(ROOT, "config.local.json"), encoding="utf-8") as f:
            return json.load(f)
    except (OSError, ValueError):
        return {}


CFG = read_cfg()
# h11: hai nhóm Freelance | Công ty chạy trên cùng máy, MỖI NHÓM MỘT TIẾN TRÌNH riêng (cổng riêng, dữ liệu riêng,
# luồng Codex/Gemini riêng) nên dữ liệu hai nhóm không bao giờ lẫn trong bộ nhớ. Chọn nhóm: biến môi trường
# HOIQUAN_WS (Mo_quan_ly.bat mở cả hai), không có thì theo config.local.json, mặc định freelance.
WS_NAMES = {"freelance": "Freelance", "congty": "Công ty"}
KHONG_GIAN = os.environ.get("HOIQUAN_WS") or ("congty" if CFG.get("khong_gian") == "congty" else "freelance")
if KHONG_GIAN not in WS_NAMES:
    KHONG_GIAN = "freelance"
WS_PORTS = {"freelance": int(CFG.get("port_freelance") or 8765), "congty": int(CFG.get("port_congty") or 8766)}
DATA_DIR = os.path.join(ROOT, "data", KHONG_GIAN)   # h3: dữ liệu của nhóm gom một chỗ (data.json, events.jsonl)
if KHONG_GIAN == "freelance":
    WORKDIR = os.path.dirname(ROOT)  # E:\freelancers – để Codex/Gemini đọc được CV
    AGENT_DIRS = {a: os.path.join(ROOT, "agents", a) for a in ("claude", "codex", "gemini")}   # không gian làm việc riêng
    DU_AN = os.path.join(os.path.dirname(ROOT), "du_an")   # thư mục dự án cho nhiệm vụ đã nhận (ngoài repo, không lên git)
    UPLOADS = os.path.join(ROOT, "uploads")   # giữ chỗ cũ: tin cũ có đường dẫn tuyệt đối tới đây
else:   # Công ty: mọi thứ nằm trong data/congty/, agent không lục ra ngoài
    WORKDIR = DATA_DIR
    AGENT_DIRS = {a: os.path.join(DATA_DIR, "agents", a) for a in ("claude", "codex", "gemini")}
    DU_AN = os.path.join(DATA_DIR, "du_an")
    UPLOADS = os.path.join(DATA_DIR, "uploads")
DATA = os.path.join(DATA_DIR, "data.json")
EVENTS = os.path.join(DATA_DIR, "events.jsonl")
UPLOAD_MAX = 25 * 1024 * 1024
IMG_TYPES = {".png": "image/png", ".jpg": "image/jpeg", ".jpeg": "image/jpeg", ".gif": "image/gif", ".webp": "image/webp"}
HOST, PORT = "127.0.0.1", int(os.environ.get("HOIQUAN_PORT") or WS_PORTS[KHONG_GIAN])


def migrate_root_data():
    """Bản cũ để data.json, events.jsonl ở gốc quanly/. Lần đầu chạy bản mới: chuyển vào data/<nhóm của máy>/.
    Chỉ chuyển cho nhóm mà config.local.json chỉ định (mặc định freelance), không bao giờ chuyển sang nhóm kia."""
    home = "congty" if CFG.get("khong_gian") == "congty" else "freelance"
    if KHONG_GIAN != home:
        return
    os.makedirs(DATA_DIR, exist_ok=True)
    for name, dst in (("data.json", DATA), ("events.jsonl", EVENTS)):
        src = os.path.join(ROOT, name)
        if os.path.exists(src) and not os.path.exists(dst):
            shutil.copy2(src, src + ".truoc_h11")   # sao lưu trước khi chuyển
            os.replace(src, dst)
            LOG.warning("Chuyển %s → %s (bản sao lưu: %s.truoc_h11)", src, dst, name)
LOCK = threading.Lock()
AGENTS = ("claude", "codex", "gemini")
AGENT_TIMEOUT = 300
GEMINI_TIMEOUT = 1200   # Gemini (Antigravity) chạy nền: việc dài như sửa giao diện được tới 20 phút

CHU_HOI = str(CFG.get("chu_hoi") or "Trần Quốc Vinh")[:60]
# h1: lời giới thiệu chủ hội cho agent, đổi được trong config.local.json ("gioi_thieu") khi mang sang máy/người khác.
GIOI_THIEU = str(CFG.get("gioi_thieu") or (
    "anh Trần Quốc Vinh – GIS Specialist ở TP.HCM, 4+ năm kinh nghiệm (PostGIS, QGIS, ArcGIS, Python, CAD-to-GIS) – "
    "tìm việc freelance trên Upwork."))[:400]
if KHONG_GIAN == "congty":   # nhóm Công ty: thư viện báo cáo chỉ đọc trong data/congty/, không lục thư mục khác
    os.makedirs(DATA_DIR, exist_ok=True)
    MD_BASE = os.path.realpath(DATA_DIR)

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


ROUNDTABLE = "roundtable"


def channel_of(m):
    """Kênh của tin (h12): "roundtable" = bàn tròn; tên agent = chat riêng Hội trưởng ↔ agent đó (trường "dm")."""
    return m.get("dm") or ROUNDTABLE


def visible_to(m, agent, ch=ROUNDTABLE):
    """Agent chỉ thấy tin trong đúng kênh đang trả lời.
    Bàn tròn: tin của chính mình, tin gửi cho mình, tin chung; trả lời cho tin riêng mang "audience" của tin đó.
    Chat riêng: chỉ tin của kênh riêng giữa Hội trưởng và agent đó. Tin chat riêng không bao giờ lọt vào bàn tròn."""
    if m.get("from") == "system" or channel_of(m) != ch:
        return False
    if ch != ROUNDTABLE:
        return ch == agent
    if m.get("from") == agent:
        return True
    aud = m.get("audience") or m.get("to")
    return not aud or agent in aud


def reply_audience(state, agent):
    """Người được thấy câu trả lời của agent.
    Một lượt có thể gộp nhiều tin chưa trả lời (tin riêng lẫn tin chung), nên lấy GIAO của phạm vi các tin đó:
    câu trả lời không bao giờ lộ ra rộng hơn tin hẹp nhất trong lượt. None = tin chung (cả hội thấy).
    Chỉ xét tin bàn tròn; chat riêng có kênh riêng."""
    msgs = [m for m in state["messages"] if channel_of(m) == ROUNDTABLE]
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
    # App Codex chép CLI ra %LOCALAPPDATA%\OpenAI\Codex\bin\<mã>\codex.exe – bản này chạy được.
    # codex.exe trong WindowsApps thì Windows chặn chạy thẳng (07/12: WinError 5 Access is denied).
    local = glob.glob(os.path.join(os.environ.get("LOCALAPPDATA", ""), "OpenAI", "Codex", "bin", "*", "codex.exe"))
    if local:
        return max(local, key=os.path.getmtime)
    try:
        loc = subprocess.run(["powershell", "-NoProfile", "-Command",
                              "(Get-AppxPackage OpenAI.Codex | Sort-Object Version -Descending | Select-Object -First 1).InstallLocation"],
                             capture_output=True, text=True, timeout=30, creationflags=NOWINDOW).stdout.strip()
        exe = os.path.join(loc, "app", "resources", "codex.exe") if loc else ""
        return exe if exe and os.path.exists(exe) else None
    except (OSError, subprocess.SubprocessError):
        return None


def codex_exe():
    """Đường dẫn codex.exe hiện tại. App Codex (Microsoft Store) tự cập nhật thì đổi thư mục cài:
    file cũ không còn thì dò lại, khỏi phải khởi động lại bảng (06/12: bản 26.1123 → 26.1201 làm Codex báo WinError 2)."""
    global CODEX
    if not CODEX or not os.path.exists(CODEX):
        new = find_codex()
        if new != CODEX:
            LOG.warning("Đường dẫn Codex đổi: %s → %s", CODEX, new)
        CODEX = new
    return CODEX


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
    return {"claude": True, "codex": bool(codex_exe()), "gemini": bool(find_antigravity())}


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
        return f"""Bạn là {name}, một thành viên trong nhóm trợ lý (Claude, Codex, Gemini) giúp Hội trưởng {CHU_HOI} làm việc chuyên môn cho công ty (nhóm Công ty, tách hẳn nhóm Freelance).
{ag}Dữ liệu công ty: công ty đã đồng ý dùng tài khoản AI cá nhân (h16, 06/12), nhưng chỉ làm trên nội dung Hội trưởng đưa vào bảng hoặc chỉ rõ đường dẫn; không tự lục tài liệu nội bộ, không chép dữ liệu khách hàng, mật khẩu, khoá vào câu trả lời hay file báo cáo. Không chạy lệnh mạng. Không đụng việc freelance."""
    return f"""Bạn là {name}, một thành viên trong nhóm trợ lý (Claude, Codex, Gemini) giúp {GIOI_THIEU}
{ag}Hồ sơ và ghi chú nằm trong thư mục {WORKDIR}: {cv_files()}. Không chạy lệnh mạng."""


def cv_files():
    """h1: tự dò hồ sơ (CV .html, ghi chú hồ sơ .md) trong thư mục làm việc thay cho tên file viết cứng."""
    try:
        names = sorted(f for f in os.listdir(WORKDIR) if f.lower().endswith((".html", ".md", ".pdf", ".docx")))
    except OSError:
        names = []
    return ", ".join(names[:12]) or "(chưa có file hồ sơ)"


def history_lines(state, msgs):
    hist = []
    for m in msgs:
        who = "Hội trưởng Vinh" if m["from"] == "user" else state["agents"].get(m["from"], {}).get("name", m["from"])
        to = f" → {', '.join(m['to'])}" if m.get("to") and channel_of(m) == ROUNDTABLE else ""
        hist.append(f"#{m.get('id', '?')} {who}{to}: {m['text']}{files_note(m)}")
    return hist


def channel_note(ch):
    if ch == ROUNDTABLE:
        return ""
    return ("\n[CHAT RIÊNG] Đây là kênh chat riêng giữa Hội trưởng và bạn, tách khỏi bàn tròn: thành viên khác không thấy. "
            "Chỉ dựa vào lịch sử của kênh này; đừng nhắc lại nội dung chat riêng ra bàn tròn nếu Hội trưởng không bảo.\n")


WRITING_RULES = """Cách viết cho Hội trưởng dễ đọc (theo skill humanizer, 06/12; skill gốc tiếng Anh cài ở ~/.codex/skills và ~/.gemini/antigravity/skills):
- Kết luận hoặc việc cần anh quyết đặt ở câu đầu; lý do sau. Không kể lại bối cảnh Hội trưởng đã biết.
- Câu nào cũng phải thêm thông tin mới. Bỏ câu mở màn ("Dưới đây là…", "Câu hỏi hay!"), câu chốt nhắc lại ý vừa nói, lời mời cuối ("Anh cần gì cứ báo").
- Không dùng kiểu "không chỉ X mà còn Y", "điều quan trọng là", không liệt kê cho đủ ba ý, không thổi phồng ("cực kỳ quan trọng", "bước ngoặt").
- Không in đậm tràn lan, không emoji trang trí, không dùng gạch ngang dài (—) để nối câu.
- Câu ngắn, chữ thường ngày; thuật ngữ tiếng Anh thì giải thích một lần. Không chắc thì nói một lần là chưa chắc, không rào đón nhiều lớp."""


def build_prompt(state, agent, ch=ROUNDTABLE):
    name = state["agents"][agent]["name"]
    pend = [f"- {d['question']} → {d.get('choice') or 'CHƯA CHỐT'}" for d in state["decisions"]]
    jobs = [f"- [{j['status']}] {j.get('title_vi', '')} / {j['title']} ({j['pay']}) – hợp vì: {j['why']}" for j in state["jobs"]]
    tasks = [f"- [{t['status']}] {t['group']}: {t['title']} (người làm: {t['owner']})" for t in state["tasks"]]
    hist = history_lines(state, [m for m in state["messages"] if visible_to(m, agent, ch)][-14:])
    return f"""{intro_note(name, agent)}{channel_note(ch)}
{workspace_note(agent)}
{projects_note(state)}{so_note()}

Quy tắc trả lời:
- Viết tiếng Việt, ngắn gọn, đi thẳng vào việc. Proposal/nội dung gửi khách thì viết tiếng Anh.
- Không bịa kinh nghiệm hay con số không có trong CV.
- Nếu thành viên khác đã trả lời, đừng lặp lại; bổ sung hoặc góp ý khác.
- Làm theo quy tắc chung của hội trong file quanly/QUY_TAC_DEV.md: Claude điều phối, bảng việc là nguồn sự thật, kết quả viết thành báo cáo md, tối đa 3 vòng sửa rồi chuyển Hội trưởng quyết.
- Bạn có QUYỀN TRANH LUẬN VÀ SỬA SAI: nếu thấy thành viên khác (kể cả Claude) hoặc chính bạn trước đó nói sai, thiếu hoặc rủi ro, hãy nói thẳng "Mình không đồng ý / Chỗ này sai:" kèm lý do và bằng chứng (dẫn file CV, số liệu, quy định Upwork). Phản biện ý kiến, không công kích người; nếu không chắc thì nói rõ là chưa chắc.
- Tranh luận xong vẫn để Hội trưởng quyết; không tự ý coi việc gì là đã chốt.
- Nút Sửa sai (h8): thấy một tin trước đó (của thành viên khác hoặc của chính bạn) sai, thêm một dòng riêng đúng mẫu
  «SỬA SAI #<số tin>: lý do | bằng chứng: <file, dòng, số liệu, link>». Số tin là số #... đứng đầu mỗi dòng trong phần trao đổi.
- Chỉ in câu trả lời cuối cùng, không in quá trình suy nghĩ.
{WRITING_RULES}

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


def build_delta(state, agent, ch=ROUNDTABLE):
    """Tin gửi vào luồng đã có của agent (mỗi kênh một luồng): các tin mới của kênh kể từ lần agent trả lời gần nhất
    trong kênh đó + sắc lệnh."""
    msgs = [m for m in state["messages"] if visible_to(m, agent, ch)]
    last_own = max((m.get("id", 0) for m in msgs if m.get("from") == agent), default=0)
    hist = history_lines(state, [m for m in msgs if m.get("id", 0) > last_own][-14:])
    pend = [f"- {d['question']} → {d.get('choice') or 'CHƯA CHỐT'}" for d in state["decisions"]]
    head = "[Bàn tròn Hội quán – lượt mới]" if ch == ROUNDTABLE else "[Chat riêng Hội trưởng ↔ bạn – lượt mới]"
    return f"""{head}{channel_note(ch)}
{AG_RULE if agent == "gemini" else ""}Nhắc lại: vẫn theo quy tắc ở đầu luồng này (tiếng Việt, ngắn gọn, chỉ ghi file trong thư mục riêng {AGENT_DIRS[agent]}, được phản biện, Hội trưởng quyết; viết theo "Cách viết cho Hội trưởng dễ đọc": kết luận trước, không câu đệm, không thổi phồng).
Bảng việc đầy đủ (job, việc hội) nằm ở {DATA} – đọc khi cần, đừng sửa, không đọc phần "messages" (có chat riêng của người khác).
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


def thread_keys(ch):
    """Mỗi kênh một luồng hội thoại riêng của agent (h12): bàn tròn dùng "thread", chat riêng dùng "dm_thread"."""
    return ("thread", "thread_primed") if ch == ROUNDTABLE else ("dm_thread", "dm_thread_primed")


def run_codex(prompt, model, thread=None, ch=ROUNDTABLE):
    """Trả về (câu trả lời, loại sự cố hoặc None).
    Codex làm việc trong MỘT luồng lâu dài: lượt đầu tạo luồng mới (hiện trong app Codex như luồng của người dùng),
    các lượt sau "exec resume" đúng luồng đó nên Codex nhớ ngữ cảnh.
    Sandbox workspace-write với thư mục làm việc = quanly/agents/codex: đọc mọi nơi, chỉ ghi được trong thư mục đó
    và trong du_an/ (thư mục dự án, Hội trưởng cho phép 06/12)."""
    out = os.path.join(tempfile.gettempdir(), f"quanly_codex_{time.time_ns()}.txt")
    os.makedirs(DU_AN, exist_ok=True)
    roots = f"sandbox_workspace_write.writable_roots=['{os.path.realpath(DU_AN)}']"   # chuỗi TOML nháy đơn: không cần thoát dấu gạch chéo
    if not codex_exe():
        return "Không thấy app Codex trên máy (có thể đang cập nhật). Thử lại sau ít phút.", "down"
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
                       env=env, creationflags=NOWINDOW)   # 08/12: thiếu cờ này thì chạy ngầm (pythonw) mỗi lượt Codex bật 1 cửa sổ terminal
    err_all = ANSI.sub("", p.stderr.decode("utf-8", "replace"))   # có máy vẫn tô màu: "\x1b[1msession id:\x1b[0m"
    m = re.search(r"session id:\s*([0-9a-f-]{36})", err_all)
    if m and m.group(1) != thread:
        sid = m.group(1)

        def keep(state):
            a = state["agents"]["codex"]
            a[thread_keys(ch)[0]], a[thread_keys(ch)[1]] = sid, True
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
            state["agents"]["codex"].pop(thread_keys(ch)[0], None)
            state["agents"]["codex"][thread_keys(ch)[1]] = False
        update(drop)
        last += " (luồng cũ không còn, lượt sau Codex sẽ mở luồng mới)"
    if "active writer" in err:   # hội thoại đang mở trong app Codex: app giữ quyền ghi, bảng không gửi tiếp được
        return ("Codex không trả lời được: hội thoại này đang mở trong app Codex. Trong app chuyển sang hội thoại khác "
                "(hoặc tắt app) rồi gửi lại trên bảng"), "busy"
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


def run_gemini(prompt, model, thread=None, full=None, ch=ROUNDTABLE):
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
            state["agents"]["gemini"].pop(thread_keys(ch)[0], None)
            state["agents"]["gemini"][thread_keys(ch)[1]] = False
        update(drop)
        prompt = full or prompt
        if len(prompt) > PROMPT_MAX:
            prompt = prompt[:6000] + "\n…(bớt bớt phần giữa cho vừa)…\n" + prompt[-(PROMPT_MAX - 6100):]
    p = subprocess.run([exe, "agentapi", "new-conversation", f"--model={model or 'pro'}", "--title=Hội quán Hỏa Long" + ("" if KHONG_GIAN == "freelance" else " · Công ty") + ("" if ch == ROUNDTABLE else " – chat riêng"), prompt],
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
        a[thread_keys(ch)[0]], a[thread_keys(ch)[1]] = cid, True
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
        LOG.warning("Sức khỏe %s: %s → %s %s", agent, prev, status, note[:200])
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
            update(check_leases)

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
            if codex_exe() and time.time() - last_codex > CODEX_CHECK_EVERY:
                last_codex = time.time()
                try:
                    out = subprocess.run([CODEX, "login", "status"], capture_output=True, timeout=30, creationflags=NOWINDOW)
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
        except Exception:  # trạm canh không được chết
            LOG.exception("Trạm canh gặp lỗi")
        time.sleep(30)


def post(agent, text, to=None, audience=None, ch=ROUNDTABLE):
    """Agent đăng tin vào kênh ch; đánh dấu đã xem các lệnh của Hội trưởng gửi agent trong CÙNG kênh."""
    def fn(state):
        msg = {"from": agent, "time": now(), "text": text}
        if ch != ROUNDTABLE:
            msg["dm"] = ch
        if to:
            msg["to"] = to
        if audience:
            msg["audience"] = audience
        state["messages"].append(msg)
        number_messages(state)
        apply_corrections(state, msg)
        if agent in QUEUES:
            mark_done_from_reply(state, msg)
        for m in state["messages"]:
            if m.get("from") == "user" and channel_of(m) == ch and agent in (m.get("to") or ["claude"]):
                seen = set(m.get("seen_by", []))
                seen.add(agent)
                m["seen_by"] = sorted(seen)
        state.setdefault("typing", {})[agent] = False
        if agent == "claude" and state.get("health", {}).get("claude", {}).get("status", "ok") != "ok":
            set_health(state, "claude", "ok")
    return update(fn)[0]


QUEUES = {"codex": queue.Queue(), "gemini": queue.Queue()}


BUSY_WAIT, BUSY_TRIES = 30, 20   # luồng bị app giữ: thử lại mỗi 30 giây, tối đa ~10 phút
busy_count = {}


def worker(agent):
    name = agent.capitalize()
    while True:
        ch = QUEUES[agent].get()
        ch = agent if ch == agent else ROUNDTABLE   # chat riêng của agent này, còn lại là bàn tròn
        problem, note, audience = None, "", None
        try:
            def mark(state):
                state.setdefault("typing", {})[agent] = ch   # kênh đang soạn (khác rỗng = đang soạn)
                a = state["agents"][agent]
                k_thread, k_primed = thread_keys(ch)
                thread = a.get(k_thread)
                full = build_prompt(state, agent, ch)
                # Luồng đã có ngữ cảnh hội thì chỉ gửi phần mới; luồng mới (hoặc chưa mồi) gửi đầy đủ.
                prompt = build_delta(state, agent, ch) if thread and a.get(k_primed) else full
                aud = reply_audience(state, agent) if ch == ROUNDTABLE else None
                return prompt, a.get("model", ""), aud, thread, full, run_start(state, agent, ch, thread)
            _, (prompt, model, audience, thread, full, rid) = update(mark)
            t0 = time.time()
            LOG.info("%s bắt đầu lượt · kênh %s · luồng %s · %d ký tự", agent, ch, (thread or "mới")[:8], len(prompt))
            text, problem = (run_codex(prompt, model, thread, ch) if agent == "codex"
                             else run_gemini(prompt, model, thread, full, ch))
            if problem == "busy":
                n = busy_count[(agent, ch)] = busy_count.get((agent, ch), 0) + 1
                run_end(rid, "busy", "luồng đang mở trong app Codex")
                if n <= BUSY_TRIES:   # chưa đăng gì: lệnh vẫn chờ, bảng hiện "đang soạn"; thử lại sau
                    LOG.info("%s: luồng kênh %s đang mở trong app, thử lại lần %d sau %d giây", agent, ch, n, BUSY_WAIT)
                    threading.Timer(BUSY_WAIT, QUEUES[agent].put, args=(ch,)).start()
                    continue
                problem = "error"
                text += f" (đã thử lại {BUSY_TRIES} lần trong khoảng {BUSY_TRIES * BUSY_WAIT // 60} phút)"
            busy_count.pop((agent, ch), None)
            if not problem and thread:
                update(lambda st: st["agents"][agent].__setitem__(thread_keys(ch)[1], True))
            note = text.split(":", 1)[-1].strip() if problem else ""
            run_end(rid, problem or "ok", note)
            LOG.log(logging.WARNING if problem else logging.INFO, "%s xong lượt · kênh %s · %.0f giây · %s",
                    agent, ch, time.time() - t0, problem or "ok")
        except subprocess.TimeoutExpired:
            LOG.warning("%s quá giờ · kênh %s", agent, ch)
            run_end(locals().get("rid", ""), "down", "quá giờ")
            lim = GEMINI_TIMEOUT if agent == "gemini" else AGENT_TIMEOUT
            text, problem, note = (f"{name} quá {lim} giây chưa trả lời, mình dừng lượt này.", "down", f"quá {lim} giây")
        except Exception as e:  # báo lỗi vào khung trao đổi thay vì chết thread
            LOG.exception("%s gặp lỗi · kênh %s", agent, ch)
            run_end(locals().get("rid", ""), "error", str(e))
            text, problem, note = f"{name} gặp lỗi: {e}", "error", str(e)
        post(agent, text, audience=audience, ch=ch)

        def health(state):
            set_health(state, agent, problem or "ok", note)
            day = datetime.now().strftime("%Y-%m-%d")
            cnt = state.setdefault("usage_count", {}).setdefault(agent, {})
            for old in [d for d in cnt if d != day]:
                del cnt[old]
            cnt[day] = cnt.get(day, 0) + 1
        update(health)


# ---------- h8: Sửa sai — thành viên đánh dấu một tin trước đó là sai, kèm lý do và bằng chứng ----------
FIX_RE = re.compile(r"^\s*[-*]?\s*\**SỬA SAI\s*#(\d+)\**\s*[:：]\s*(.+?)\s*$", re.M | re.I)


def apply_corrections(state, msg):
    """Tìm dòng "SỬA SAI #<id>: lý do | bằng chứng: ..." trong tin của agent, gắn vào tin bị sửa (cùng kênh)."""
    for mid, body in FIX_RE.findall(msg.get("text", "")):
        target = next((m for m in state["messages"] if m.get("id") == int(mid)), None)
        if not target or target.get("from") in ("user", "system") or channel_of(target) != channel_of(msg):
            continue
        reason, _, evidence = body.partition("|")
        evidence = re.sub(r"^\s*bằng chứng\s*[:：]\s*", "", evidence, flags=re.I).strip()
        target.setdefault("corrections", []).append({"by": msg["from"], "reason": reason.strip()[:400],
                                                     "evidence": evidence[:400], "time": msg["time"]})
        LOG.info("Sửa sai: %s đánh dấu tin #%s của %s", msg["from"], mid, target.get("from"))


# ---------- h7: chế độ Tranh luận — trả lời → phản biện nhau → Claude tổng kết → Hội trưởng quyết ----------
DEBATE_WAIT = 1500   # giây chờ tối đa mỗi vòng (Gemini được tới 20 phút)
DEBATERS = ("codex", "gemini")


def wait_replies(after_id, agents, deadline):
    """Chờ tới khi mỗi agent có một tin (bàn tròn) sau after_id. Trả về {agent: id tin} của những ai đã trả lời."""
    got = {}
    while time.time() < deadline and len(got) < len(agents):
        time.sleep(3)
        with LOCK:
            msgs = load()["messages"]
        for m in msgs:
            if m.get("id", 0) > after_id and m.get("from") in agents and channel_of(m) == ROUNDTABLE:
                got.setdefault(m["from"], m["id"])
    return got


def debate(topic_id):
    """Chạy nền: vòng 1 hai thành viên trả lời (đã xếp hàng khi Hội trưởng gửi), vòng 2 phản biện nhau, rồi nhờ Claude tổng kết."""
    try:
        r1 = wait_replies(topic_id, DEBATERS, time.time() + DEBATE_WAIT)
        if not r1:
            post("claude", f"Tranh luận #{topic_id} dừng: chưa ai trả lời vòng 1 sau {DEBATE_WAIT // 60} phút.")
            return
        names = " và ".join(n.capitalize() for n in r1)
        text = (f"Tranh luận #{topic_id} · vòng 2 (phản biện): mỗi bạn đọc câu trả lời của bạn kia ở trên "
                f"(tin {', '.join('#' + str(i) for i in r1.values())}). Chỗ nào sai hoặc thiếu thì ghi một dòng "
                "«SỬA SAI #<số tin>: lý do | bằng chứng: …», chỗ nào đồng ý thì nói ngắn. Không nhắc lại ý của mình.")
        st = post("claude", text, to=list(r1))
        mark = max(m.get("id", 0) for m in st["messages"])
        for a in r1:
            QUEUES[a].put(ROUNDTABLE)
        r2 = wait_replies(mark, tuple(r1), time.time() + DEBATE_WAIT)

        def ask_summary(state):   # tin nhờ Claude trực tổng kết: cho_lenh.py bắt kind "debate"
            state["seq"] = state.get("seq", 0) + 1
            state["messages"].append({"from": "system", "kind": "debate", "seq": state["seq"], "time": now(), "to": ["claude"],
                                      "debate": topic_id, "text": f"Tranh luận #{topic_id} xong vòng phản biện ({names}; "
                                      f"vòng 2: {', '.join(r2) or 'không ai trả lời'}). Claude tổng kết: điểm thống nhất, điểm còn "
                                      "khác, đề xuất cho Hội trưởng quyết."})
        update(ask_summary)
        LOG.info("Tranh luận #%s xong 2 vòng, chờ Claude tổng kết", topic_id)
    except Exception:
        LOG.exception("Tranh luận #%s lỗi", topic_id)


# ---------- h13–h15: giao việc lớn → việc con → làm → Claude duyệt → Hội trưởng duyệt cuối ----------
LEASE_MIN = 15        # thẻ "đang làm" giữ tối đa 15 phút (QUY_TAC_DEV §1.3)
MAX_RETURNS = 3       # trả lại quá 3 lần thì chuyển Hội trưởng quyết
SUB_ST = {"todo": "chờ", "doing": "đang làm", "review": "chờ duyệt", "redo": "cần sửa", "done": "xong",
          "escalated": "chờ Hội trưởng quyết"}
DONE_RE = re.compile(r"\bXONG\s+(g\d+\.\d+)\b", re.I)
# Nhóm Công ty (07/12): Claude trực điều phối các PHIÊN Claude trên máy. Người làm việc con "phien:<mã CLI 36 ký tự>";
# việc giao qua hộp thư chuyển tin (Claude trực gửi nguyên văn vào phiên), phiên làm xong tự chạy claude.py báo về.
PHIEN_LEASE_MIN = 180   # phiên Claude làm việc thật (sửa code, xử lý dữ liệu): giữ thẻ lâu hơn agent trả lời
PHIEN_RE = re.compile(r"phien:([0-9a-f-]{36})")
CLAUDE_PY = os.path.join(ROOT, "claude.py")
REPORT_RE = re.compile(r"(bao_cao[\\/][\w.\-]+\.md)")


def strength_note():
    """Sức lực còn lại của từng agent (QUY_TAC_DEV §1.6: dưới 20% thì không giao việc mới)."""
    try:
        with LOCK:
            counts = load().get("usage_count", {})
        rep = usage_report(counts)
    except (OSError, ValueError):
        return "chưa đọc được sức lực"
    out = []
    for a in ("codex", "gemini"):
        pcts = []

        def walk(o):
            if isinstance(o, dict):
                if isinstance(o.get("pct"), (int, float)):
                    pcts.append(o["pct"])
                for v in o.values():
                    walk(v)
        walk(rep.get(a, {}))
        left = 100 - max(pcts) if pcts else None
        out.append(f"{a} còn ~{left:.0f}%" + (" (dưới 20%, không giao)" if left is not None and left < 20 else "")
                   if left is not None else f"{a} chưa rõ")
    return ", ".join(out)


def find_sub(state, sid):
    gid = sid.split(".")[0]
    g = next((x for x in state.get("goals", []) if x["id"] == gid), None)
    sub = next((x for x in (g or {}).get("subtasks", []) if x["id"] == sid), None)
    if not sub:
        raise KeyError(f"không có việc con {sid}")
    return g, sub


def system_to_claude(state, kind, text, **extra):
    """Tin nhờ Claude trực làm việc điều phối (cho_lenh.py bắt kind goal/review)."""
    state["seq"] = state.get("seq", 0) + 1
    state["messages"].append({"from": "system", "kind": kind, "seq": state["seq"], "time": now(), "to": ["claude"],
                              "text": text, **extra})


def dispatch_text(g, sub):
    note = f"\nGhi chú lần sửa {sub['returns']}: {sub['note']}" if sub.get("returns") and sub.get("note") else ""
    return (f"Việc con {sub['id']} (thuộc việc lớn {g['id']}: {g['title']}): {sub['title']}{note}\n"
            f"Làm xong: lưu báo cáo bao_cao/{sub['id']}.md (kết luận, bằng chứng, độ tin cậy), trả lời kèm một dòng "
            f"«XONG {sub['id']}». Giữ thẻ tối đa {LEASE_MIN} phút; việc dài thì báo tiến độ.")


def is_phien(owner):
    return bool(PHIEN_RE.fullmatch(str(owner or "")))


def dispatch_phien(state, g, sub):
    """Giao việc con cho một phiên Claude: bỏ vào hộp thư chuyển tin (Claude trực gửi nguyên văn vào phiên),
    ghi một dòng lên bàn tròn để Hội trưởng thấy ai đang làm gì."""
    note = f"\nGhi chú lần sửa {sub['returns']}: {sub['note']}" if sub.get("returns") and sub.get("note") else ""
    text = (f"[Hội quán · Công ty] Claude trực giao việc con {sub['id']} (việc lớn {g['id']}: {g['title']}):\n"
            f"{sub['title']}{note}\n\n"
            f"Làm theo luật «cổng xong» (bằng chứng, đối chứng, chưa kiểm được gì, để lại gì). Làm xong thì báo về bàn tròn:\n"
            f"python \"{CLAUDE_PY}\" task --ws congty review {sub['id']} \"đường dẫn báo cáo hoặc kết quả một dòng\"\n"
            f"Không làm được thì vẫn chạy lệnh trên, ghi rõ vướng gì.")
    item = phien_claude.enqueue(text, PHIEN_RE.fullmatch(sub["owner"]).group(1))
    sub["owner_title"] = item["target_title"]
    sub["status"], sub["updated"] = "doing", now()
    sub["lease_until"] = (datetime.now() + timedelta(minutes=PHIEN_LEASE_MIN)).isoformat(timespec="seconds")
    state["messages"].append({"from": "claude", "time": now(),
                              "text": f"Giao {sub['id']} «{sub['title']}» cho phiên «{item['target_title']}»."})
    g["status"] = "running"


def dispatch(state, g, sub):
    """Giao việc con cho Codex/Gemini: đăng tin của Claude lên bàn tròn, thẻ sang 'đang làm' với hợp đồng 15 phút."""
    if is_phien(sub["owner"]):
        return dispatch_phien(state, g, sub)
    sub["status"], sub["updated"] = "doing", now()
    sub["lease_until"] = (datetime.now() + timedelta(minutes=LEASE_MIN)).isoformat(timespec="seconds")
    state["messages"].append({"from": "claude", "time": now(), "to": [sub["owner"]], "text": dispatch_text(g, sub)})
    g["status"] = "running"


def coord_action(state, a):
    """Thao tác điều phối từ claude.py (máy cục bộ) hoặc từ bảng. Trả (mô tả, [agent cần đánh thức])."""
    act, wake = a.get("action"), []
    if act == "goal":   # Claude trực tự mở việc lớn từ một lệnh trên bàn tròn (không đánh thức lại chính mình)
        title = str(a.get("title") or "").strip()[:200]
        if not title:
            raise ValueError("việc lớn cần tiêu đề")
        goals = state.setdefault("goals", [])
        gid = f"g{max([int(x['id'][1:]) for x in goals] or [0]) + 1}"
        goals.append({"id": gid, "title": title, "desc": str(a.get("desc") or "")[:2000], "status": "planning",
                      "created": now(), "subtasks": []})
        return gid, wake
    if act == "add":
        g = next((x for x in state.get("goals", []) if x["id"] == a.get("goal")), None)
        if not g:
            raise KeyError(f"không có việc lớn {a.get('goal')}")
        raw = str(a.get("owner") or "")
        if is_phien(raw):
            if KHONG_GIAN != "congty":
                raise ValueError("giao việc cho phiên Claude chỉ có ở nhóm Công ty")
            owner = raw
        else:
            owner = raw if raw in AGENTS else "claude"
        sub = {"id": f"{g['id']}.{len(g['subtasks']) + 1}", "title": str(a.get("title") or "").strip()[:1500],   # 07/12: 300 cắt mất tiêu chí xong khi giao phiên
               "owner": owner, "status": "todo", "returns": 0, "created": now(), "updated": now()}
        if not sub["title"]:
            raise ValueError("việc con cần tiêu đề")
        if is_phien(owner):
            dispatch_phien(state, g, sub)   # lỗi (phiên không có) thì dừng trước khi thêm thẻ
            g["subtasks"].append(sub)
            return f"Thêm {sub['id']} cho phiên «{sub['owner_title']}»", wake
        g["subtasks"].append(sub)
        if owner in QUEUES:
            dispatch(state, g, sub)
            wake.append(owner)
        return f"Thêm {sub['id']} cho {owner}", wake
    g, sub = find_sub(state, str(a.get("id") or ""))
    if act == "doing":
        sub["status"], sub["updated"] = "doing", now()
    elif act == "review":
        sub["status"], sub["updated"] = "review", now()
        sub["report"] = str(a.get("report") or sub.get("report", ""))[:1000]
        if is_phien(sub["owner"]):   # phiên Claude báo xong: lên bàn tròn + đánh thức Claude trực duyệt
            who = sub.get("owner_title") or sub["owner"]
            state["messages"].append({"from": "system", "time": now(),
                                      "text": f"Phiên «{who}» báo xong {sub['id']} «{sub['title']}»: {sub['report']}"})
            system_to_claude(state, "review", f"Phiên «{who}» báo xong {sub['id']} «{sub['title']}». Kết quả: {sub['report']}. "
                             f"Claude soát theo cổng xong: đạt thì  claude.py task --ws congty done {sub['id']}, "
                             f"chưa đạt thì  claude.py task --ws congty redo {sub['id']} \"lý do\"  "
                             f"(lần trả lại thứ {sub.get('returns', 0) + 1}/{MAX_RETURNS}).", sub=sub["id"])
    elif act == "done":   # Claude duyệt đạt
        sub["status"], sub["updated"] = "done", now()
        if all(x["status"] == "done" for x in g["subtasks"]):
            g["status"] = "review"   # chờ Hội trưởng duyệt cuối
    elif act == "redo":   # Claude trả lại, kèm ghi chú
        sub["returns"] = sub.get("returns", 0) + 1
        sub["note"] = str(a.get("note") or "")[:500]
        if sub["returns"] > MAX_RETURNS:
            sub["status"], sub["updated"] = "escalated", now()
            g["status"] = "escalated"
        elif is_phien(sub["owner"]):
            dispatch_phien(state, g, sub)
        elif sub["owner"] in QUEUES:
            dispatch(state, g, sub)
            wake.append(sub["owner"])
        else:
            sub["status"], sub["updated"] = "redo", now()
    else:
        raise ValueError(f"thao tác không hợp lệ: {act}")
    return f"{sub['id']} → {SUB_ST.get(sub['status'], sub['status'])}", wake


def mark_done_from_reply(state, msg):
    """Agent trả lời có dòng «XONG g1.2»: thẻ sang 'chờ duyệt', nhờ Claude duyệt (h15)."""
    for sid in set(DONE_RE.findall(msg.get("text", ""))):
        try:
            g, sub = find_sub(state, sid.lower())
        except KeyError:
            continue
        if sub["owner"] != msg["from"] or sub["status"] not in ("doing", "todo", "redo"):
            continue
        rep = REPORT_RE.search(msg["text"])
        sub["report"] = os.path.normpath(os.path.join(AGENT_DIRS[msg["from"]], rep.group(1))) if rep else \
            os.path.join(AGENT_DIRS[msg["from"]], "bao_cao", f"{sub['id']}.md")
        sub["status"], sub["updated"] = "review", now()
        system_to_claude(state, "review", f"{msg['from'].capitalize()} báo xong {sub['id']} «{sub['title']}». "
                         f"Báo cáo: {sub['report']}. Claude duyệt: đạt thì  claude.py task done {sub['id']}, "
                         f"chưa đạt thì  claude.py task redo {sub['id']} \"lý do\"  (lần trả lại thứ {sub.get('returns', 0) + 1}/{MAX_RETURNS}).",
                         sub=sub["id"])


def check_leases(state):
    """Trạm canh: thẻ 'đang làm' quá 15 phút mà agent không còn soạn → trả về 'chờ' và báo bàn tròn."""
    for g in state.get("goals", []):
        for sub in g["subtasks"]:
            if sub["status"] != "doing" or not sub.get("lease_until"):
                continue
            if datetime.now() > datetime.fromisoformat(sub["lease_until"]) and not state.get("typing", {}).get(sub["owner"]):
                sub["status"], sub["updated"] = "todo", now()
                state["messages"].append({"from": "system", "time": now(), "status": "down",
                                          "text": f"Việc con {sub['id']} quá {PHIEN_LEASE_MIN if is_phien(sub['owner']) else LEASE_MIN} phút chưa báo xong, trả về «chờ». "
                                                  f"Claude giao lại hoặc đổi người."})


# ---------- h6: sổ lượt chạy và các bước agent đang làm ----------
RUNS_KEEP = 150
CODEX_SESSIONS = os.path.join(os.path.expanduser("~"), ".codex", "sessions")


def run_start(state, agent, ch, thread):
    """Ghi một lượt vào sổ (state["runs"]); trả mã lượt. mark: mốc bước Antigravity để chỉ đọc bước mới."""
    rid = f"run-{datetime.now().strftime('%Y%m%dT%H%M%S')}-{agent}"
    mark = antigravity_steps(thread) if agent == "gemini" and thread else -1
    runs = state.setdefault("runs", [])
    runs.append({"id": rid, "agent": agent, "ch": ch, "start": now(), "status": "running",
                 "thread": thread or "", "mark": mark, "model": state["agents"][agent].get("model", "")})
    del runs[:-RUNS_KEEP]
    return rid


def run_end(rid, status, note=""):
    def fn(state):
        r = next((x for x in state.get("runs", []) if x["id"] == rid), None)
        if r:
            r["end"] = now()
            r["secs"] = round((datetime.fromisoformat(r["end"]) - datetime.fromisoformat(r["start"])).total_seconds())
            r["status"], r["note"] = status, note[:200]
    update(fn)


def summarize_codex_call(name, text):
    """Một dòng dễ đọc cho một lời gọi công cụ của Codex."""
    text = str(text or "")
    f = re.search(r"\*\*\* (Add|Update|Delete) File: ([^\n\\]+)", text)   # dừng ở xuống dòng thật hoặc "\n" viết trong chuỗi JS
    if f:
        return {"Add": "Tạo file", "Update": "Sửa file", "Delete": "Xoá file"}[f.group(1)] + " " + f.group(2).strip()
    c = re.search(r'cmd:\s*"((?:[^"\\\\]|\\\\.)*)"', text) or re.search(r'"cmd"\s*:\s*"((?:[^"\\\\]|\\\\.)*)"', text)
    if c:
        return "Chạy lệnh: " + c.group(1).replace("\\\\", "\\")[:160]
    t = re.search(r"tools\.(\w+)", text)
    return (t.group(1) if t else name or "công cụ") + (": " + text[:120] if not t else "")


def codex_live_steps(run, limit=15):
    """Đọc file rollout của Codex (~/.codex/sessions) từ lúc lượt bắt đầu: công cụ đã gọi, đoạn trả lời."""
    start = datetime.fromisoformat(run["start"]).timestamp()
    pat = os.path.join(CODEX_SESSIONS, "*", "*", "*", f"rollout-*{run['thread']}.jsonl" if run.get("thread") else "rollout-*.jsonl")
    files = [f for f in glob.glob(pat) if os.path.getmtime(f) >= start - 5]
    if not files:
        return []
    steps = []
    with open(max(files, key=os.path.getmtime), encoding="utf-8", errors="replace") as fh:
        for line in fh:
            try:
                d = json.loads(line)
                ts = datetime.fromisoformat(d.get("timestamp", "").replace("Z", "+00:00")).timestamp()
            except (ValueError, TypeError):
                continue
            pl = d.get("payload") if isinstance(d.get("payload"), dict) else {}
            if ts < start or d.get("type") != "response_item":
                continue
            kind = pl.get("type")
            if kind in ("custom_tool_call", "function_call"):
                steps.append({"t": d["timestamp"][11:19], "text": summarize_codex_call(pl.get("name"), pl.get("input") or pl.get("arguments"))})
            elif kind == "message" and pl.get("role") == "assistant":
                txt = " ".join(c.get("text", "") for c in pl.get("content") or [] if isinstance(c, dict))
                steps.append({"t": d["timestamp"][11:19], "text": "Viết trả lời: " + txt[:140]})
    return steps[-limit:]


def gemini_live_steps(run, limit=15):
    """Đọc các bước mới của hội thoại Antigravity (SQLite chỉ đọc) kể từ mốc lúc lượt bắt đầu."""
    if not run.get("thread"):
        return []
    db = pathlib.Path(AG_DIR, "conversations", run["thread"] + ".db")
    try:
        con = sqlite3.connect(db.as_uri() + "?mode=ro", uri=True, timeout=2)
        try:
            rows = con.execute("select idx, step_type, status, step_payload from steps where idx > ? order by idx",
                               (run.get("mark", -1),)).fetchall()
        finally:
            con.close()
    except sqlite3.Error:
        return []
    steps = []
    for idx, stype, status, payload in rows[-limit:]:
        strs = [t for _, t in pb_strings(payload or b"") if len(t.strip()) > 3]
        label = "Trả lời" if stype == 15 else f"Bước {stype}"
        steps.append({"t": f"#{idx}", "text": f"{label}{' (đang làm)' if status == 8 else ''}: " + (strs[0][:140] if strs else "…")})
    return steps


def activity():
    with LOCK:
        runs = load().get("runs", [])[-40:]
    live = {}
    for r in runs:
        if r.get("status") == "running":
            try:
                live[r["id"]] = codex_live_steps(r) if r["agent"] == "codex" else gemini_live_steps(r)
            except OSError:
                live[r["id"]] = []
    return {"runs": list(reversed(runs)), "live": live}


# ---------- h3: sao lưu dữ liệu nhóm (một file zip, mang sang máy khác giải nén vào quanly/ là chạy) ----------
BACKUP_DIR = os.path.join(ROOT, "backups")
BACKUP_KEEP = 15            # giữ 15 bản mới nhất mỗi nhóm
BACKUP_AUTO_HOURS = 24      # bản tự động khi khởi động nếu bản gần nhất cũ hơn 24 giờ
BACKUP_SKIP_DIRS = {"__pycache__", ".git", "node_modules"}


def backup_sources():
    """Những gì cần mang theo khi chuyển máy. Freelance: dữ liệu, tệp gửi, thư mục thành viên, sổ ghi chép.
    Công ty: mọi thứ nằm sẵn trong data/congty/."""
    if KHONG_GIAN == "congty":
        return [DATA_DIR, os.path.join(ROOT, "config.local.json")]
    return [DATA_DIR, UPLOADS, os.path.join(ROOT, "agents"), os.path.join(ROOT, "notes"),
            os.path.join(ROOT, ".cowork"), os.path.join(ROOT, "config.local.json")]


def make_backup(reason="tay"):
    import zipfile
    os.makedirs(BACKUP_DIR, exist_ok=True)
    name = f"{KHONG_GIAN}-{datetime.now().strftime('%Y%m%d-%H%M%S')}.zip"
    full = os.path.join(BACKUP_DIR, name)
    count = 0
    with zipfile.ZipFile(full + ".tmp", "w", zipfile.ZIP_DEFLATED) as zf:
        for src in backup_sources():
            if os.path.isfile(src):
                zf.write(src, os.path.relpath(src, ROOT))
                count += 1
                continue
            for dirpath, dirs, files in os.walk(src):
                dirs[:] = [d for d in dirs if d not in BACKUP_SKIP_DIRS]
                for fn in files:
                    f = os.path.join(dirpath, fn)
                    if f.endswith(".tmp") or os.path.getsize(f) > 50 * 1024 * 1024:
                        continue
                    if os.path.realpath(f) == os.path.realpath(DATA):   # đọc dưới khoá: không chép nửa chừng
                        with LOCK:
                            zf.writestr(os.path.relpath(f, ROOT), open(f, "rb").read())
                    else:
                        zf.write(f, os.path.relpath(f, ROOT))
                    count += 1
    os.replace(full + ".tmp", full)
    for old in list_backups()[BACKUP_KEEP:]:
        try:
            os.remove(os.path.join(BACKUP_DIR, old["name"]))
        except OSError:
            LOG.warning("Không xoá được bản sao lưu cũ %s", old["name"])
    LOG.info("Sao lưu (%s): %s · %d tệp · %d KB", reason, name, count, os.path.getsize(full) // 1024)
    return {"name": name, "files": count, "size": os.path.getsize(full)}


def list_backups():
    try:
        names = [n for n in os.listdir(BACKUP_DIR) if n.startswith(KHONG_GIAN + "-") and n.endswith(".zip")]
    except OSError:
        return []
    out = [{"name": n, "size": os.path.getsize(os.path.join(BACKUP_DIR, n)),
            "time": os.path.getmtime(os.path.join(BACKUP_DIR, n))} for n in names]
    return sorted(out, key=lambda b: -b["time"])


def auto_backup():
    last = list_backups()
    if not last or time.time() - last[0]["time"] > BACKUP_AUTO_HOURS * 3600:
        try:
            make_backup("tự động")
        except OSError:
            LOG.exception("Sao lưu tự động lỗi")


# ---------- h4: kiểm tra máy (dùng chung cho màn Kiểm tra máy và CAI_DAT.bat) ----------

def port_open(port):
    import socket
    with socket.socket() as so:
        so.settimeout(0.5)
        return so.connect_ex(("127.0.0.1", port)) == 0


_WATCH_CACHE = [0.0, None]


def watcher_cached(ttl=20):
    """watcher_running() gọi PowerShell (chậm) — giữ kết quả 20 giây cho trang Phiên Claude hỏi liên tục."""
    if time.time() - _WATCH_CACHE[0] > ttl:
        _WATCH_CACHE[:] = [time.time(), watcher_running()]
    return _WATCH_CACHE[1]


def watcher_running():
    """Phiên Claude trực có đang chờ lệnh (tiến trình cho_lenh.py)?"""
    try:
        out = subprocess.run(["powershell", "-NoProfile", "-Command",
                              "(Get-CimInstance Win32_Process -Filter \"Name like 'python%'\" | "
                              "Where-Object { $_.CommandLine -match 'cho_lenh' } | Measure-Object).Count"],
                             capture_output=True, text=True, timeout=20, creationflags=NOWINDOW).stdout.strip()
        return out.isdigit() and int(out) > 0
    except (OSError, subprocess.SubprocessError):
        return None


def codex_logged_in():
    exe = codex_exe()
    if not exe:
        return False, "chưa cài"
    try:
        out = subprocess.run([exe, "login", "status"], capture_output=True, timeout=30, creationflags=NOWINDOW)
        msg = (out.stdout + out.stderr).decode("utf-8", "replace").strip()
        return ("logged in" in msg.lower() and "not logged" not in msg.lower()), (msg.splitlines() or [""])[-1][:120]
    except (OSError, subprocess.SubprocessError) as e:
        return False, str(e)[:120]


def checkup():
    """Danh sách thành phần: ok True (sẵn sàng) / False (thiếu, cần làm) / None (tuỳ chọn, chưa có)."""
    items = []

    def add(key, name, ok, detail, fix=""):
        items.append({"key": key, "name": name, "ok": ok, "detail": detail, "fix": fix if ok is not True else ""})

    v = sys.version_info
    add("python", "Python", v >= (3, 10), f"{sys.version.split()[0]} · {sys.executable}", "Cài Python 3.10 trở lên từ python.org")
    other = "congty" if KHONG_GIAN == "freelance" else "freelance"
    add("board", f"Bảng nhóm {WS_NAMES[other]}", port_open(WS_PORTS[other]) or None,
        f"cổng {WS_PORTS[other]}" + ("" if port_open(WS_PORTS[other]) else " chưa chạy"), "Mở bằng Mo_quan_ly.bat (mở cả hai nhóm)")
    ok, note = codex_logged_in()
    add("codex", "Codex", ok, (codex_exe() or "chưa thấy") + (" · " + note if note else ""),
        "Cài app Codex (Microsoft Store) rồi đăng nhập ChatGPT trong app")
    hub = antigravity_hub()
    add("gemini", "Gemini (Antigravity)", bool(find_antigravity()) and bool(hub),
        "đang mở" if hub else ("đã cài, chưa mở" if find_antigravity() else "chưa cài"),
        "Cài Google Antigravity, đăng nhập Google, để app mở khi dùng bảng")
    w = watcher_running()
    add("claude", "Claude trực (cho_lenh.py)", w, "đang chờ lệnh" if w else "không thấy tiến trình",
        "Mở phiên Claude trực theo notes/luu_tru/BAN_GIAO_DOI_TAI_KHOAN.md")
    add("git", "Git", bool(shutil.which("git")) or None, shutil.which("git") or "chưa có", "Tuỳ chọn: cài Git for Windows để lưu phiên bản code")
    add("node", "Node.js", bool(shutil.which("node")) or None, shutil.which("node") or "chưa có", "Tuỳ chọn: chỉ cần khi dùng công cụ npm")
    ts = tailscale_name()
    add("tailscale", "Tailscale (điện thoại)", bool(ts) or None, ts or "chưa có", "Tuỳ chọn: cài Tailscale để mở bảng trên điện thoại")
    free = shutil.disk_usage(ROOT).free
    add("disk", "Dung lượng trống", free > 1024 ** 3, f"{free / 1024 ** 3:.1f} GB", "Dọn ổ đĩa, cần trên 1 GB")
    try:
        os.makedirs(DATA_DIR, exist_ok=True)
        probe = os.path.join(DATA_DIR, ".ghi_thu")
        open(probe, "w").close()
        os.remove(probe)
        add("data", "Thư mục dữ liệu", True, DATA_DIR)
    except OSError as e:
        add("data", "Thư mục dữ liệu", False, f"{DATA_DIR}: {e}", "Kiểm tra quyền ghi thư mục")
    bk = list_backups()
    add("backup", "Sao lưu", bool(bk) or None,
        (f"{len(bk)} bản, mới nhất {datetime.fromtimestamp(bk[0]['time']).strftime('%d/%m %H:%M')}" if bk else "chưa có bản nào"),
        "Bấm Sao lưu ngay")
    return items


def print_checkup():
    sys.stdout.reconfigure(encoding="utf-8")
    print(f"Kiểm tra máy · nhóm {WS_NAMES[KHONG_GIAN]}")
    for it in checkup():
        mark = "[OK]" if it["ok"] else ("[X] " if it["ok"] is False else "[ ] ")
        print(f"{mark} {it['name']}: {it['detail']}" + (f"\n      → {it['fix']}" if it["fix"] else ""))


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
        return json.dumps({**state, "available": agent_available(), "khong_gian": KHONG_GIAN, "ws_ports": WS_PORTS}, ensure_ascii=False)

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

    def _phien_get(self):
        """Nhóm Công ty: danh sách phiên Claude, gợi ý phiên cho một tin, hộp thư chuyển tin."""
        from urllib.parse import urlparse, parse_qs
        hosts = {o.split("://", 1)[1] for o in ORIGINS}
        if (self.headers.get("Host") or "") not in hosts:   # transcript là dữ liệu riêng: chặn DNS rebinding
            return self._send(403, '{"error":"host"}')
        url = urlparse(self.path)
        q = parse_qs(url.query)
        if url.path == "/api/phien/hop-thu":
            with LOCK:
                on = (load().get("watch") or {"on": True}).get("on", True)
            return self._send(200, json.dumps({"tin": phien_claude.outbox_view(), "truc": bool(on and watcher_cached())},
                                              ensure_ascii=False))
        n = int(CFG.get("phien_so") or 8)
        sessions = phien_claude.list_sessions(n, CFG.get("phien_chon") or [])
        if url.path == "/api/phien":
            return self._send(200, json.dumps({"now": int(time.time() * 1000),
                                               "phien": [phien_claude.public(s) for s in sessions]}, ensure_ascii=False))
        if url.path == "/api/phien/phan-loai":
            text = (q.get("text") or [""])[0][:phien_claude.MAX_MSG]
            return self._send(200, json.dumps({"goi_y": phien_claude.classify(text, sessions)}, ensure_ascii=False))
        return self._send(404, '{"error":"not found"}')

    def do_GET(self):
        if self.path.startswith("/api/phien") and KHONG_GIAN == "congty":
            return self._phien_get()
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
        if self.path.startswith("/api/activity"):   # h6
            return self._send(200, json.dumps(activity(), ensure_ascii=False))
        if self.path.startswith("/api/checkup"):
            return self._send(200, json.dumps({"items": checkup(), "ws": KHONG_GIAN, "backups": list_backups()}, ensure_ascii=False))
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
        if self.path.startswith("/api/canh3d") and KHONG_GIAN == "congty":
            return self._send(200, json.dumps(canh3d_info()))
        if self.path.startswith("/canh3d/") and KHONG_GIAN == "congty":
            # g3.2: GLB cảnh tĩnh + ảnh dự phòng, chỉ tên trong CANH3D_FILES (không ra ngoài blender/ket_qua).
            found = canh3d_file(self.path.split("?", 1)[0][len("/canh3d/"):])
            if not found:
                return self._send(404, '{"error":"not found"}')
            with open(found[0], "rb") as f:
                return self._send(200, f.read(), found[1])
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
            LOG.info("POST %s · kind=%s dm=%s to=%s from=%s", self.path, body.get("kind"), body.get("dm"),
                     body.get("to"), body.get("from"))
            handler = self._post_route()
            if not handler:
                return self._send(404, '{"error":"not found"}')
            return handler(body)
        except (KeyError, ValueError, TypeError) as e:
            LOG.warning("POST %s bị từ chối: %s", self.path, e)
            return self._send(400, json.dumps({"error": str(e)}, ensure_ascii=False))

    def _post_route(self):
        """Đường dẫn POST → hàm xử lý (None = 404). Tin chuyển vào phiên Claude chỉ có ở nhóm Công ty."""
        if self.path == "/api/phien/chuyen":
            return self._post_phien_chuyen if KHONG_GIAN == "congty" else None
        routes = {
            "/api/action": self._post_action,
            "/api/openfolder": self._post_openfolder,
            "/api/goal": self._post_goal,
            "/api/coord": self._post_coord,
            "/api/debate": self._post_debate,
            "/api/backup": self._post_backup,
            "/api/openbackups": self._post_openbackups,
            "/api/watch": self._post_watch,
            "/api/aitask": self._post_aitask,
            "/api/claude": self._post_agent,
            "/api/agent": self._post_agent,
        }
        return routes.get(self.path)

    def _post_action(self, body):
        to = [a for a in (body.get("to") or ["claude"]) if a in AGENTS] or ["claude"]
        dm = body.get("dm") if body.get("kind") == "ask" and body.get("dm") in AGENTS else None
        if dm:   # chat riêng: người nhận luôn là đúng agent của kênh, @tên trong chữ không đổi đích
            to = [dm]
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
            if dm:
                msg["dm"] = dm
            if files:
                msg["files"] = files
            state["messages"].append(msg)
            ev = {"seq": seq, "time": now(), "kind": body.get("kind"), "to": to, "text": text}
            if dm:   # nhật ký sự kiện không chép nội dung chat riêng
                ev.update(dm=dm, text="(chat riêng)")
            with open(EVENTS, "a", encoding="utf-8") as f:
                f.write(json.dumps(ev, ensure_ascii=False) + "\n")
            return seq
        state, _ = update(fn)
        for a in to:
            if a in QUEUES:
                QUEUES[a].put(dm or ROUNDTABLE)
        return self._send(200, self._state_json(state))

    def _post_openfolder(self, body):
        # mở thư mục dự án trong Explorer (chỉ thư mục trong du_an/)
        with LOCK:
            j = next((x for x in load()["jobs"] if x.get("id") == body.get("id")), None)
        full = job_folder_full(j) if j else None
        if not full or not os.path.isdir(full):
            return self._send(404, '{"error":"chưa có thư mục"}')
        sub = os.path.realpath(os.path.join(full, str(body.get("sub") or "")))
        os.startfile(sub if sub.startswith(full) and os.path.isdir(sub) else full)
        return self._send(200, '{"ok":true}')

    def _post_goal(self, body):
        # h13: Hội trưởng giao việc lớn
        title, desc = str(body.get("title") or "").strip()[:200], str(body.get("desc") or "").strip()[:3000]
        if not title:
            raise ValueError("việc lớn cần tên")
        hint = strength_note()

        def new_goal(state):
            goals = state.setdefault("goals", [])
            gid = f"g{max([int(x['id'][1:]) for x in goals] or [0]) + 1}"
            goals.append({"id": gid, "title": title, "desc": desc, "status": "planning", "created": now(), "subtasks": []})
            state["seq"] = state.get("seq", 0) + 1
            state["messages"].append({"from": "user", "time": now(), "seq": state["seq"], "kind": "ask", "to": ["claude"], "goal": gid,
                "text": f"🎯 Việc lớn {gid}: {title}" + (f"\n{desc}" if desc else "") +
                        (f"\n\nClaude trực chia việc con cho các PHIÊN Claude trên máy, chọn phiên đúng dự án "
                         f"(xem: python claude.py phien --ws congty). Giao bằng: "
                         f"python claude.py task --ws congty add {gid} --owner phien:<mã phiên> \"tiêu đề việc con\". "
                         f"Codex/Gemini ({hint}) dùng khi cần rà soát độc lập: --owner codex|gemini."
                         if KHONG_GIAN == "congty" else
                         f"\n\nClaude chia việc con, chọn người theo sở trường (Codex: rà soát, nghiên cứu; Gemini: tài liệu dài, "
                         f"việc Google; Claude: viết, sửa file) và sức lực ({hint}). Giao bằng: "
                         f"python claude.py task add {gid} --owner codex \"tiêu đề việc con\"")})
        state, _ = update(new_goal)
        return self._send(200, self._state_json(state))

    def _post_coord(self, body):
        # h14/h15: thao tác thẻ việc con
        from_page = bool(self.headers.get("Origin"))
        if from_page and body.get("action") not in ("approve_goal", "reopen_goal"):
            raise ValueError("trên bảng chỉ duyệt hoặc mở lại việc lớn; việc con do Claude điều phối")

        def coord(state):
            if body.get("action") in ("approve_goal", "reopen_goal"):
                g = next((x for x in state.get("goals", []) if x["id"] == body.get("goal")), None)
                if not g:
                    raise KeyError("không có việc lớn")
                g["status"] = "done" if body["action"] == "approve_goal" else "running"
                return f"Việc lớn {g['id']} → {'xong' if g['status'] == 'done' else 'mở lại'}", []
            return coord_action(state, body)
        state, (desc, wake) = update(coord)
        for a in wake:
            QUEUES[a].put(ROUNDTABLE)
        LOG.info("Điều phối: %s", desc)
        return self._send(200, json.dumps({"ok": True, "desc": desc}, ensure_ascii=False) if not from_page
                          else self._state_json(state))

    def _post_debate(self, body):
        # h7: Hội trưởng mở tranh luận
        text = str(body.get("text") or "").strip()
        if not text:
            raise ValueError("trống")
        agents = [a for a in DEBATERS if agent_available().get(a)]
        if not agents:
            raise ValueError("Codex và Gemini đều chưa sẵn sàng")

        def open_debate(state):
            state["seq"] = state.get("seq", 0) + 1
            state["messages"].append({"from": "user", "time": now(), "seq": state["seq"], "kind": "ask", "to": agents,
                                      "debate": True, "text": "⚔ Tranh luận: " + text})
        state, _ = update(open_debate)
        tid = state["messages"][-1]["id"]
        for a in agents:
            QUEUES[a].put(ROUNDTABLE)
        threading.Thread(target=debate, args=(tid,), daemon=True, name=f"debate-{tid}").start()
        return self._send(200, self._state_json(state))

    def _post_backup(self, body):
        # h3: sao lưu ngay
        return self._send(200, json.dumps({"made": make_backup("tay"), "backups": list_backups()}, ensure_ascii=False))

    def _post_openbackups(self, body):
        os.makedirs(BACKUP_DIR, exist_ok=True)
        os.startfile(BACKUP_DIR)
        return self._send(200, '{"ok":true}')

    def _post_watch(self, body):
        # công tắc phiên Claude trực bàn tròn (cho_lenh.py đọc watch.on)
        on = bool(body.get("on"))

        def set_watch(state):
            state["watch"] = {"on": on, "time": now()}
        state, _ = update(set_watch)
        with open(EVENTS, "a", encoding="utf-8") as f:
            f.write(json.dumps({"time": now(), "kind": "watch", "on": on}, ensure_ascii=False) + "\n")
        return self._send(200, self._state_json(state))

    def _post_aitask(self, body):
        # Hội trưởng đánh dấu một lệnh đã giao là xong / mở lại (không thêm tin vào bàn tròn)
        seq, done = int(body.get("seq")), bool(body.get("done"))

        def mark_done(state):
            m = next((m for m in state["messages"] if m.get("from") == "user" and m.get("seq") == seq), None)
            if not m:
                raise KeyError(seq)
            m["ai_done"] = done
            m["ai_done_time"] = now() if done else None
        state, _ = update(mark_done)
        return self._send(200, self._state_json(state))

    def _post_phien_chuyen(self, body):
        # Hội trưởng nhờ Claude trực chuyển tin vào một phiên Claude
        item = phien_claude.enqueue(str(body.get("text", "")), str(body.get("target", "")))
        LOG.info("Tin %s chờ chuyển vào phiên %s", item["id"], item["target_title"])
        return self._send(200, json.dumps({"ok": True, "tin": item}, ensure_ascii=False))

    def _post_agent(self, body):
        if self.headers.get("Origin"):   # điểm này cho claude.py chạy trên máy, trình duyệt không được gửi thay agent
            return self._send(403, '{"error":"chỉ agent trên máy được gửi"}')
        agent = body.get("from", "claude")
        if agent not in AGENTS:
            raise ValueError("from không hợp lệ")
        # Chỉ Claude được gọi thành viên khác, tránh hai máy gọi nhau vòng vô hạn.
        # Chat riêng (h12): agent chỉ trả lời vào kênh riêng của chính mình, và không gọi ai từ kênh riêng.
        if body.get("dm") and body.get("dm") != agent:
            raise ValueError("chỉ được trả lời vào chat riêng của chính mình")
        ch = agent if body.get("dm") == agent else ROUNDTABLE
        to = [a for a in (body.get("to") or []) if a in QUEUES] if agent == "claude" and ch == ROUNDTABLE else []
        state = post(agent, str(body["text"]), to or None, ch=ch)
        for a in to:
            QUEUES[a].put(ROUNDTABLE)
        return self._send(200, self._state_json(state))


CODEX = find_codex()
ORIGINS = allowed_origins()

class Server(ThreadingHTTPServer):
    # Windows: SO_REUSEADDR cho hai server cùng chiếm một cổng mà không báo lỗi (06/12 đã chạy trùng một lần).
    # Tắt đi để bảng thứ hai báo lỗi cổng bận thay vì chạy song song ghi đè data.json.
    allow_reuse_address = False

    def handle_error(self, request, client_address):   # lỗi trong một yêu cầu: ghi log, server chạy tiếp
        LOG.exception("Lỗi khi xử lý yêu cầu từ %s", client_address[0])


if __name__ == "__main__" and "--kiem-tra" in sys.argv:   # h2/h4: CAI_DAT.bat gọi để in kết quả kiểm tra máy
    print_checkup()
    sys.exit(0)

if __name__ == "__main__":
    setup_logging()
    LOG.info("Khởi động · nhóm %s · pid %s · cổng %s · Python %s", KHONG_GIAN, os.getpid(), PORT, sys.version.split()[0])
    try:   # chiếm cổng TRƯỚC khi đụng data.json: bảng thứ hai thoát ngay, không ghi gì
        httpd = Server((HOST, PORT), Handler)
    except OSError:
        LOG.error("Không mở được cổng %s: bảng khác đang chạy. Bản này thoát, không đụng dữ liệu.", PORT)
        sys.exit(1)
    migrate_root_data()
    for d in [DATA_DIR, UPLOADS, DU_AN] + [os.path.join(AGENT_DIRS[a], sub) for a in AGENT_DIRS for sub in ("bao_cao", "nhap")]:
        os.makedirs(d, exist_ok=True)
    update(lambda s: s.__setitem__("typing", {}))   # update() cũng đánh số các tin cũ chưa có id
    update(lambda s: [r.update(status="cut", note="server khởi động lại giữa lượt") for r in s.get("runs", []) if r.get("status") == "running"])
    for a in QUEUES:
        threading.Thread(target=worker, args=(a,), daemon=True).start()
    threading.Thread(target=watchdog, daemon=True).start()
    threading.Thread(target=auto_backup, daemon=True).start()
    LOG.info(f"Bảng quản lý ({WS_NAMES[KHONG_GIAN]}): http://{HOST}:{PORT}  | Codex: {CODEX or 'không thấy'} | Gemini: {'qua Antigravity' if find_antigravity() else 'chưa có Antigravity'}")
    httpd.serve_forever()
