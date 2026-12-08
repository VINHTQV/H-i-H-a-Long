"""phien_claude: đoán phiên cho tin và kiểm phiên đích trước khi bỏ vào hộp thư (nhóm Công ty)."""
import os
import sys

import pytest

sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
import phien_claude as pc  # noqa: E402

SESS = [
    {"id": "a" * 36, "title": "GSM HEM Lech Tim code", "project": "ABC", "history": ["tải phường mới"], "reply": ""},
    {"id": "b" * 36, "title": "Gittea", "project": "11-Gitea", "history": ["cài gitea"], "reply": "push code"},
    {"id": "c" * 36, "title": "Web_C_dataGIS", "project": "Web_GiaoThong", "history": ["sửa trang wiki"], "reply": ""},
]


def test_classify_title_word_wins():
    top = pc.classify("kiểm tra gsm phường", SESS)[0]
    assert top["id"] == "a" * 36 and top["pct"] == 100


def test_classify_repeated_letters_and_rare_word():
    assert pc.classify("push code lên gittea", SESS)[0]["id"] == "b" * 36


def test_classify_no_match():
    assert pc.classify("xin chào", SESS) == []


@pytest.mark.parametrize("target", ["", "abc", "../x", "local_1234"])
def test_enqueue_rejects_bad_target(target):
    with pytest.raises(ValueError):
        pc.enqueue("nội dung", target)


def test_enqueue_rejects_empty_text():
    with pytest.raises(ValueError):
        pc.enqueue("   ", "d" * 36)


def test_title_scan_is_incremental_and_keeps_latest_rename(tmp_path):
    f = tmp_path / "s.jsonl"
    f.write_text('{"type":"custom-title","customTitle":"A"}\n{"type":"user"}\n', encoding="utf-8")
    assert pc._title_from_head(f) == "A"
    with f.open("a", encoding="utf-8") as h:
        h.write('{"type":"custom-title","customTitle":"B"}\n{"type":"custom-title","customTitle":"C"')   # dòng cuối ghi dở
    assert pc._title_from_head(f) == "B"
    with f.open("a", encoding="utf-8") as h:
        h.write("}\n")
    assert pc._title_from_head(f) == "C"
    f.write_text('{"type":"agent-name","agentName":"D"}\n', encoding="utf-8")   # file ghi lại, ngắn hơn
    assert pc._title_from_head(f) == "D"
