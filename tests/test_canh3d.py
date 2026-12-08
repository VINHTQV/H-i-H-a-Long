"""g3.2: đường phát cảnh 3D bake chỉ trả đúng file trong danh sách trắng. Chạy:  python -m pytest -q tests/test_canh3d.py"""
import os
import sys
import unittest

sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
import server  # noqa: E402


class Canh3dTest(unittest.TestCase):
    def test_chan_ten_la(self):
        for name in ("../server.py", "..\\server.py", "hoiquan_nguon.blend", "manifest.json",
                     "textures/sang_dao.png", "", "/etc/passwd", "C:\\Windows\\win.ini", "HOIQUAN_TINH.GLB/.."):
            self.assertIsNone(server.canh3d_file(name), name)

    def test_kieu_mime(self):
        self.assertEqual(server.CANH3D_FILES["hoiquan_tinh.glb"], "model/gltf-binary")
        self.assertEqual(server.CANH3D_FILES["du_phong_toan_canh.jpg"], "image/jpeg")

    def test_info_khop_file_that(self):
        info = server.canh3d_info()
        glb = os.path.join(server.CANH3D_DIR, "hoiquan_tinh.glb")
        self.assertEqual(info["glb"], os.path.isfile(glb))
        if info["glb"]:
            self.assertEqual(info["kich_thuoc"], os.path.getsize(glb))
            full, ctype = server.canh3d_file("hoiquan_tinh.glb")
            self.assertTrue(full.startswith(server.CANH3D_DIR + os.sep))

    def test_glb_khong_vao_git(self):
        gi = open(os.path.join(server.ROOT, ".gitignore"), encoding="utf-8").read().splitlines()
        self.assertIn("blender/ket_qua/", gi)
        self.assertIn("*.glb", gi)


if __name__ == "__main__":
    unittest.main()
