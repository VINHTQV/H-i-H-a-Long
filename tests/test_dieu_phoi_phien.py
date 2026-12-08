"""Nhóm Công ty (07/12): Claude trực giao việc con cho phiên Claude → hộp thư chuyển tin → phiên báo về → Claude duyệt."""
import os
import sys
import unittest
from unittest import mock

sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
import server  # noqa: E402

SID = "11111111-2222-4333-8444-555555555555"


def state_with_goal():
    s = server.fresh_state()
    s["goals"] = [{"id": "g1", "title": "Mục tiêu thử", "desc": "", "status": "planning", "created": "t", "subtasks": []}]
    return s


class DieuPhoiPhienTest(unittest.TestCase):
    def setUp(self):
        self.sent = []
        p1 = mock.patch.object(server, "KHONG_GIAN", "congty")
        p2 = mock.patch.object(server.phien_claude, "enqueue",
                               side_effect=lambda text, target: self.sent.append((target, text)) or
                               {"id": "m1", "target": target, "target_title": "Phiên thử"})
        for p in (p1, p2):
            p.start()
            self.addCleanup(p.stop)

    def test_add_to_session_goes_to_mailbox(self):
        s = state_with_goal()
        desc, wake = server.coord_action(s, {"action": "add", "goal": "g1", "owner": "phien:" + SID, "title": "Soát lỗ hổng"})
        sub = s["goals"][0]["subtasks"][0]
        self.assertEqual((sub["status"], sub["owner_title"], wake), ("doing", "Phiên thử", []))
        self.assertEqual(self.sent[0][0], SID)
        self.assertIn("task --ws congty review g1.1", self.sent[0][1])
        self.assertIn("cổng xong", self.sent[0][1])
        self.assertIn("phiên «Phiên thử»", s["messages"][-1]["text"])
        self.assertIn("Phiên thử", desc)

    def test_session_report_wakes_duty_claude(self):
        s = state_with_goal()
        server.coord_action(s, {"action": "add", "goal": "g1", "owner": "phien:" + SID, "title": "Soát"})
        server.coord_action(s, {"action": "review", "id": "g1.1", "report": "D:/bao_cao/g1.1.md"})
        self.assertEqual(s["goals"][0]["subtasks"][0]["status"], "review")
        self.assertEqual((s["messages"][-1]["kind"], s["messages"][-1]["to"]), ("review", ["claude"]))
        self.assertIn("task --ws congty done g1.1", s["messages"][-1]["text"])

    def test_redo_resends_to_session(self):
        s = state_with_goal()
        server.coord_action(s, {"action": "add", "goal": "g1", "owner": "phien:" + SID, "title": "Soát"})
        server.coord_action(s, {"action": "redo", "id": "g1.1", "note": "thiếu đối chứng GSM"})
        self.assertEqual(len(self.sent), 2)
        self.assertIn("thiếu đối chứng GSM", self.sent[1][1])
        self.assertEqual(s["goals"][0]["subtasks"][0]["status"], "doing")

    def test_bad_session_adds_nothing(self):
        s = state_with_goal()
        with mock.patch.object(server.phien_claude, "enqueue", side_effect=ValueError("Không tìm thấy phiên đích")):
            with self.assertRaises(ValueError):
                server.coord_action(s, {"action": "add", "goal": "g1", "owner": "phien:" + SID, "title": "Soát"})
        self.assertEqual(s["goals"][0]["subtasks"], [])

    def test_session_owner_only_in_congty(self):
        s = state_with_goal()
        with mock.patch.object(server, "KHONG_GIAN", "freelance"):
            with self.assertRaises(ValueError):
                server.coord_action(s, {"action": "add", "goal": "g1", "owner": "phien:" + SID, "title": "Soát"})

    def test_claude_opens_goal(self):
        s = server.fresh_state()
        gid, wake = server.coord_action(s, {"action": "goal", "title": "Dọn dữ liệu GSM"})
        self.assertEqual((gid, wake, s["goals"][0]["status"]), ("g1", [], "planning"))
        self.assertFalse(any(m.get("to") == ["claude"] for m in s["messages"]))   # không tự đánh thức lại mình


if __name__ == "__main__":
    unittest.main()
