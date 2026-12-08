# -*- coding: utf-8 -*-
"""
dc_math — ma trận toạ độ Three↔Blender, lớp G (Group), địa hình, tiện ích màu.
"""
import math

from mathutils import Matrix, Vector

# ---------------------------------------------------------------- hệ toạ độ Three -> Blender
# (x, y, z)_three -> (x, -z, y)_blender
C = Matrix.Rotation(math.pi / 2, 4, "X")
C_INV = C.inverted()


def eul(rx=0.0, ry=0.0, rz=0.0):
    """Euler 'XYZ' của Three.js: R = Rx * Ry * Rz."""
    return (
        Matrix.Rotation(rx, 4, "X")
        @ Matrix.Rotation(ry, 4, "Y")
        @ Matrix.Rotation(rz, 4, "Z")
    )


class G:
    """Nhóm (THREE.Group) – chỉ giữ ma trận trong hệ Three."""

    def __init__(self, pos=(0, 0, 0), ry=0.0, parent=None, rx=0.0, rz=0.0, s=1.0):
        m = Matrix.Translation(Vector(pos)) @ eul(rx, ry, rz) @ Matrix.Scale(s, 4)
        self.M = parent.M @ m if parent else m

    def at(self, x, y, z):
        return (self.M @ Vector((x, y, z, 1.0))).xyz


WORLD = G()   # gốc toạ độ toàn cảnh


# ---------------------------------------------------------------- tiện ích màu
def hexc(h, a=1.0):
    """Hex color '#rrggbb' -> (r, g, b, a) linear."""
    h = h.lstrip("#")
    r, g, b = (int(h[i:i + 2], 16) / 255 for i in (0, 2, 4))

    def to_lin(c):
        return c / 12.92 if c <= 0.04045 else ((c + 0.055) / 1.055) ** 2.4

    return (to_lin(r), to_lin(g), to_lin(b), a)


# ---------------------------------------------------------------- bản sao hàm địa hình của world.js
def hashjs(x, z):
    s = math.sin(x * 127.1 + z * 311.7) * 43758.5453
    return s - math.floor(s)


def fbm(x, z):
    return (
        math.sin(x * .11 + z * .09) * .5
        + math.cos(x * .23 - z * .19) * .28
        + math.sin(x * .47 + z * .41) * .14
    )


def smoothstep(e0, e1, x):
    t = max(0.0, min(1.0, (x - e0) / (e1 - e0)))
    return t * t * (3 - 2 * t)


def island_h(x, z):
    ang = math.atan2(z, x)
    r = math.hypot(x * 0.84, (z - 2) * 0.92)
    edge = 43 + math.sin(ang * 5) * 3.8 + math.cos(ang * 3 + 0.6) * 2.8 + fbm(x, z) * 2.2
    if r > edge + 9:
        return -6.2
    cliff = 1 - smoothstep(edge - 4.5, edge + 7.5, r)
    h = -6.2 + cliff * 6.9 + fbm(x * .7, z * .7) * 0.45 * cliff
    cit = math.hypot(x * 0.72, z + 17)
    h += (1 - smoothstep(14, 24, cit)) * 2.6
    h += math.exp(-((x) ** 2 + (z + 34) ** 2) / 115) * 18.0
    h += math.exp(-((x + 19) ** 2 + (z + 29) ** 2) / 95) * 12.2
    h += math.exp(-((x - 20) ** 2 + (z + 28) ** 2) / 95) * 11.0
    if z > 23 and abs(x) < 23:
        bay = smoothstep(23, 35, z)
        h = h * (1 - bay * 0.72) + (-1.4) * (bay * 0.72)
    pf = 1 - smoothstep(14.5, 19, math.hypot(x, z - 6))
    h = h * (1 - pf) + 0.7 * pf
    gf = 1 - smoothstep(13.5, 18, math.hypot(x * 0.78, z + 14))
    h = h * (1 - gf) + 3.3 * gf
    return h
