"""Kiểm h12: chat riêng tách khỏi bàn tròn. Chạy:  python -m unittest discover tests"""
import json
import os
import sys
import tempfile
import unittest

sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
import server  # noqa: E402


def sample_state():
    s = server.fresh_state()
    s["messages"] = [
        {"id": 1, "from": "user", "text": "Chào cả hội", "to": ["claude", "codex", "gemini"]},
        {"id": 2, "from": "user", "text": "BI MAT CODEX", "to": ["codex"], "dm": "codex"},
        {"id": 3, "from": "codex", "text": "Tra loi rieng", "dm": "codex"},
        {"id": 4, "from": "user", "text": "BI MAT GEMINI", "to": ["gemini"], "dm": "gemini"},
        {"id": 5, "from": "user", "text": "Hoi codex o ban tron", "to": ["codex"]},
    ]
    return s


class ChatRiengTest(unittest.TestCase):
    def test_roundtable_never_sees_dm(self):
        s = sample_state()
        for agent in ("claude", "codex", "gemini"):
            ids = [m["id"] for m in s["messages"] if server.visible_to(m, agent)]
            self.assertNotIn(2, ids)
            self.assertNotIn(4, ids)

    def test_dm_only_own_channel(self):
        s = sample_state()
        self.assertEqual([m["id"] for m in s["messages"] if server.visible_to(m, "codex", "codex")], [2, 3])
        self.assertEqual([m["id"] for m in s["messages"] if server.visible_to(m, "gemini", "codex")], [])
        self.assertEqual([m["id"] for m in s["messages"] if server.visible_to(m, "gemini", "gemini")], [4])

    def test_prompts_do_not_leak(self):
        s = sample_state()
        rt = server.build_prompt(s, "codex")
        self.assertNotIn("BI MAT", rt)
        self.assertIn("Hoi codex o ban tron", rt)
        dm = server.build_prompt(s, "codex", "codex")
        self.assertIn("BI MAT CODEX", dm)
        self.assertNotIn("BI MAT GEMINI", dm)
        self.assertNotIn("Hoi codex o ban tron", dm)
        self.assertIn("CHAT RIÊNG", dm)
        delta = server.build_delta(s, "codex", "codex")
        self.assertNotIn("BI MAT CODEX", delta)   # đã trả lời ở tin 3
        self.assertNotIn("BI MAT GEMINI", server.build_delta(s, "gemini"))

    def test_reply_audience_ignores_dm(self):
        s = sample_state()
        # tin bàn tròn gần nhất gửi codex là tin 5 (chỉ codex) → câu trả lời bàn tròn chỉ Hội trưởng và Codex thấy
        self.assertEqual(server.reply_audience(s, "codex"), ["codex"])

    def test_thread_keys_split(self):
        self.assertEqual(server.thread_keys(server.ROUNDTABLE), ("thread", "thread_primed"))
        self.assertEqual(server.thread_keys("codex"), ("dm_thread", "dm_thread_primed"))

    def test_post_marks_seen_in_same_channel_only(self):
        old = server.DATA
        with tempfile.TemporaryDirectory() as d:
            server.DATA = os.path.join(d, "data.json")
            try:
                server.save(sample_state())
                server.post("codex", "tra loi ban tron")
                s = server.load()
                by = {m["id"]: m for m in s["messages"]}
                self.assertIn("codex", by[5].get("seen_by", []))
                self.assertNotIn("codex", by[2].get("seen_by", []))   # tin riêng chưa trả lời vẫn chờ
                server.post("gemini", "tra loi rieng", ch="gemini")
                s = server.load()
                last = s["messages"][-1]
                self.assertEqual(last.get("dm"), "gemini")
                self.assertIn("gemini", {m["id"]: m for m in s["messages"]}[4].get("seen_by", []))
            finally:
                server.DATA = old

    def test_old_data_still_reads(self):
        # tin cũ không có "dm" vẫn là bàn tròn
        self.assertEqual(server.channel_of({"from": "user", "text": "x"}), server.ROUNDTABLE)


if __name__ == "__main__":
    unittest.main()
