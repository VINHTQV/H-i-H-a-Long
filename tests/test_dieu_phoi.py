"""h13–h15: việc lớn → việc con → XONG → Claude duyệt / trả lại → quá 3 lần thì Hội trưởng quyết; hợp đồng 15 phút."""
import os
import sys
import unittest
from datetime import datetime, timedelta

sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
import server  # noqa: E402


def state_with_goal():
    s = server.fresh_state()
    s["goals"] = [{"id": "g1", "title": "Nộp 3 proposal", "desc": "", "status": "planning", "created": "t", "subtasks": []}]
    return s


class DieuPhoiTest(unittest.TestCase):
    def test_add_dispatches_to_agent(self):
        s = state_with_goal()
        desc, wake = server.coord_action(s, {"action": "add", "goal": "g1", "owner": "codex", "title": "Rà job j3"})
        sub = s["goals"][0]["subtasks"][0]
        self.assertEqual((sub["id"], sub["status"], wake), ("g1.1", "doing", ["codex"]))
        self.assertIn("XONG g1.1", s["messages"][-1]["text"])
        self.assertEqual(s["messages"][-1]["to"], ["codex"])

    def test_claude_owner_not_dispatched(self):
        s = state_with_goal()
        _, wake = server.coord_action(s, {"action": "add", "goal": "g1", "owner": "claude", "title": "Viết proposal"})
        self.assertEqual((s["goals"][0]["subtasks"][0]["status"], wake), ("todo", []))

    def test_xong_then_review_then_done(self):
        s = state_with_goal()
        server.coord_action(s, {"action": "add", "goal": "g1", "owner": "gemini", "title": "Tìm nguồn"})
        server.mark_done_from_reply(s, {"from": "gemini", "time": "t", "text": "Xong rồi, xem bao_cao/g1.1.md\nXONG g1.1"})
        sub = s["goals"][0]["subtasks"][0]
        self.assertEqual(sub["status"], "review")
        self.assertTrue(sub["report"].endswith(os.path.join("bao_cao", "g1.1.md")))
        self.assertEqual((s["messages"][-1]["from"], s["messages"][-1]["kind"]), ("system", "review"))
        server.coord_action(s, {"action": "done", "id": "g1.1"})
        self.assertEqual(s["goals"][0]["status"], "review")   # mọi việc con xong → chờ Hội trưởng duyệt

    def test_xong_from_wrong_agent_ignored(self):
        s = state_with_goal()
        server.coord_action(s, {"action": "add", "goal": "g1", "owner": "gemini", "title": "Tìm nguồn"})
        server.mark_done_from_reply(s, {"from": "codex", "time": "t", "text": "XONG g1.1"})
        self.assertEqual(s["goals"][0]["subtasks"][0]["status"], "doing")

    def test_redo_three_times_then_escalate(self):
        s = state_with_goal()
        server.coord_action(s, {"action": "add", "goal": "g1", "owner": "codex", "title": "Rà"})
        for i in range(3):
            server.coord_action(s, {"action": "redo", "id": "g1.1", "note": f"thiếu bằng chứng {i}"})
            self.assertEqual(s["goals"][0]["subtasks"][0]["status"], "doing")
        server.coord_action(s, {"action": "redo", "id": "g1.1", "note": "vẫn thiếu"})
        self.assertEqual(s["goals"][0]["subtasks"][0]["status"], "escalated")
        self.assertEqual(s["goals"][0]["status"], "escalated")

    def test_lease_expiry_returns_to_todo(self):
        s = state_with_goal()
        server.coord_action(s, {"action": "add", "goal": "g1", "owner": "codex", "title": "Rà"})
        s["goals"][0]["subtasks"][0]["lease_until"] = (datetime.now() - timedelta(minutes=1)).isoformat(timespec="seconds")
        server.check_leases(s)
        self.assertEqual(s["goals"][0]["subtasks"][0]["status"], "todo")
        self.assertIn("quá 15 phút", s["messages"][-1]["text"])


if __name__ == "__main__":
    unittest.main()
