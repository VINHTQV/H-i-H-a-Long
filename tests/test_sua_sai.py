"""h8: dòng «SỬA SAI #id: lý do | bằng chứng: …» gắn vào tin bị sửa. Chạy:  python -m unittest discover tests"""
import os
import sys
import unittest

sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
import server  # noqa: E402


def state():
    s = server.fresh_state()
    s["messages"] = [
        {"id": 1, "from": "user", "text": "Hỏi", "time": "t"},
        {"id": 2, "from": "gemini", "text": "Phí Upwork 20%", "time": "t"},
        {"id": 3, "from": "gemini", "text": "riêng", "dm": "gemini", "time": "t"},
    ]
    return s


class SuaSaiTest(unittest.TestCase):
    def test_attach(self):
        s = state()
        msg = {"id": 4, "from": "codex", "time": "t2",
               "text": "Mình bổ sung.\nSỬA SAI #2: phí hiện là 10% | bằng chứng: trang Upwork fees 2026\nHết."}
        server.apply_corrections(s, msg)
        c = s["messages"][1]["corrections"]
        self.assertEqual(c[0]["by"], "codex")
        self.assertEqual(c[0]["reason"], "phí hiện là 10%")
        self.assertEqual(c[0]["evidence"], "trang Upwork fees 2026")

    def test_ignore_user_and_other_channel(self):
        s = state()
        server.apply_corrections(s, {"id": 5, "from": "codex", "time": "t", "text": "SỬA SAI #1: sai\nSỬA SAI #3: sai"})
        self.assertNotIn("corrections", s["messages"][0])   # tin Hội trưởng không bị "sửa sai"
        self.assertNotIn("corrections", s["messages"][2])   # tin chat riêng, khác kênh

    def test_history_has_ids(self):
        lines = server.history_lines(state(), state()["messages"][:2])
        self.assertTrue(lines[1].startswith("#2 "))


if __name__ == "__main__":
    unittest.main()
