"""In đuôi các sổ ghi chép (luật ngữ cảnh phiên dài): dùng cho hook SessionStart của Claude
và để server nạp vào prompt Codex/Gemini. Tổng giữ dưới ~4000 ký tự."""
import os
import sys

ROOT = os.path.dirname(os.path.abspath(__file__))
SO = (("Quyết định gần nhất", "notes/quyet-dinh.md", 40, 1800),
      ("Bài học", "notes/bai-hoc.md", 12, 700),
      ("Tiến độ", ".cowork/CC_PROGRESS.md", 12, 1100))


def tail(path, lines, chars):
    try:
        with open(os.path.join(ROOT, path), encoding="utf-8") as f:
            rows = [r.rstrip() for r in f if r.strip()]
    except OSError:
        return "(chưa có)"
    keep = []
    for r in reversed(rows[-lines:]):   # lấy từ dòng mới nhất; quá hạn mức thì bỏ dòng cũ, không cắt giữa dòng
        if sum(len(k) + 1 for k in keep) + min(len(r), 300) > chars:
            break
        keep.append(r[:300])
    return "\n".join(reversed(keep))


def nap():
    return "\n".join(f"== {t} ({p}) ==\n{tail(p, n, c)}" for t, p, n, c in SO)


if __name__ == "__main__":
    sys.stdout.reconfigure(encoding="utf-8")
    print(nap())
