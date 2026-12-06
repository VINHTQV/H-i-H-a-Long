"""Thư viện báo cáo chỉ hiện báo cáo (06/12). Chạy:  python -m unittest discover tests"""
import os
import sys
import unittest

sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
import server  # noqa: E402


class ThuVienTest(unittest.TestCase):
    def test_hidden(self):
        for rel in (r"quanly\agents\codex\GHI_NHO.md", r"quanly\agents\codex\README.md", r"quanly\CLAUDE.md"):
            self.assertTrue(server.md_hidden(rel), rel)

    def test_visible(self):
        for rel in (r"quanly\README.md", r"du_an\j3\README.md", r"quanly\agents\codex\bao_cao\j3.md",
                    r"quanly\notes\quyet-dinh.md", "Upwork_Profile_Update.md"):
            self.assertFalse(server.md_hidden(rel), rel)

    def test_skip_dirs(self):
        self.assertIn("luu_tru", server.MD_SKIP)
        self.assertIn("claude_memory", server.MD_SKIP)


if __name__ == "__main__":
    unittest.main()
