#!/usr/bin/env python3
"""リアル日本ドライブの車（Phase 11B）を作り、assets/real/fleet/ に書き出す。素材はすべてこのプログラムの自作（外部のモデル・画像は使わない）。

使い方:  python3 tools/cars/gen_cars_11b.py [出力フォルダ] [車種,車種,...]      必要なもの: pip install bpy numpy

実在の車種・ロゴには似せていない。長さ・幅・高さ、車輪の位置（後軸の原点）は gen_cars.py の DIMS / wheel_geo と同じで、当たり判定は変わらない。
座標：x 右、y 前、z 上（m）。書き出すときに three.js の向き（x, z, -y）に直す。
LOD：near（車内・座席・ドアの線・スポークまで）／mid（窓は不透明にして1回の描画にまとめる）／far（簡略形状）。
出力：fleet.json（頂点と面の位置）と fleet.bin。頂点は 12 バイト＝ int16×4（位置と、車輪の中心の前後位置）＋ int8×3（法線）＋ uint8（材質の番号）。
材質の番号は real/fleet.js の MATS と同じ順。
"""
import json
import math
import pathlib
import sys

import numpy as np

sys.dont_write_bytecode = True
_argv, sys.argv = sys.argv, sys.argv[:1]
import bpy  # noqa: E402
from mathutils import Vector  # noqa: E402
from mathutils.bvhtree import BVHTree  # noqa: E402

import gen_cars as G  # noqa: E402
sys.argv = _argv

PAINT, GLASS, TIRE, PLASTIC, CHROME, RIM, INNER, SEAT, PLATE_W, PLATE_Y, PLATE_G, HEAD, TAIL, TURNL, TURNR, REV, BEACON, MARKER, PANEL, TAXI, BAND, CLOTH, SKIN, HAIR, HOUSING, FRAME = range(26)
SCALE = 6.0  # int16 の全範囲 = ±6m
lerp = lambda a, b, t: a + (b - a) * t
clamp = lambda v, a, b: max(a, min(b, v))


def interp(pts, y):
    """(y, 値) の並びを、y の大きい順でも小さい順でもなめらかに補間する"""
    p = sorted(pts)
    if y <= p[0][0]:
        return p[0][1]
    for (a, va), (b, vb) in zip(p, p[1:]):
        if y <= b:
            t = (y - a) / (b - a or 1); return lerp(va, vb, t * t * (3 - 2 * t) if len(p) > 2 else t)
    return p[-1][1]


# ---- 車種ごとの寸法。c 前窓の下端、t 前窓の上端、rt 屋根の後端、rb 後ろの窓の下端（いずれも前後位置）、belt 窓の下の高さ、hood (先端, 前窓の手前) の高さ ----
def specs(kind):
    d = G.DIMS[kind]; L, W, H = d['L'], d['W'], d['H']; r = L / 2; wb, tr = G.wheel_geo(kind, L, W)
    s = dict(kind=kind, L=L, W=W, H=H, yF=r, yR=-r, wo=wb, tr=tr, zb=0.19, wr=0.80, pil=[], seats=[0.0], plate=PLATE_W, nose=0.20, tailr=0.16, grille=(0.44, 0.40, 0.52), deck=None, lamp=(0.60, 0.74), axles=[-(r - wb), r - wb])
    if kind == 'kei':
        s.update(c=r - 0.52, t=r - 0.95, rt=-r + 0.10, rb=-r + 0.05, belt=0.98, hood=(0.80, 0.97), pil=[0.05, -r + 0.62], wr=0.87, plate=PLATE_Y, nose=0.12, tailr=0.09, lamp=(0.66, 0.84), seats=[0.42, -0.62], grille=(0.40, 0.42, 0.56))
    elif kind == 'compact':
        s.update(c=r - 0.80, t=r - 1.52, rt=-r + 0.42, rb=-r + 0.13, belt=0.91, hood=(0.70, 0.92), pil=[-0.05, -r + 0.86], wr=0.77, seats=[0.28, -0.72])
    elif kind in ('sedan', 'police'):
        s.update(c=r - 1.10, t=r - 1.85, rt=-r + 1.30, rb=-r + 0.62, belt=0.88, hood=(0.66, 0.90), pil=[-0.05], wr=0.74, deck=0.95, seats=[0.35, -0.68], lamp=(0.58, 0.70))
    elif kind == 'taxi':
        s.update(c=r - 0.92, t=r - 1.50, rt=-r + 0.55, rb=-r + 0.22, belt=0.98, hood=(0.80, 1.00), pil=[0.06, -r + 0.98], wr=0.80, plate=PLATE_G, seats=[0.42, -0.62], lamp=(0.64, 0.82), grille=(0.46, 0.44, 0.60))
    elif kind == 'van':
        s.update(c=r - 0.72, t=r - 1.42, rt=-r + 0.16, rb=-r + 0.08, belt=1.03, hood=(0.80, 1.02), pil=[0.42, -r + 1.25], wr=0.83, seats=[0.82, -0.30, -1.35], lamp=(0.66, 0.84), grille=(0.52, 0.42, 0.66))
    elif kind == 'suv':
        s.update(c=r - 1.05, t=r - 1.72, rt=-r + 0.48, rb=-r + 0.16, belt=1.06, hood=(0.88, 1.05), pil=[-0.02, -r + 1.05], wr=0.78, zb=0.26, seats=[0.35, -0.68], lamp=(0.74, 0.88), grille=(0.50, 0.50, 0.76))
    elif kind == 'amb':
        s.update(c=r - 0.80, t=r - 1.55, rt=-r + 0.10, rb=-r + 0.05, belt=1.12, hood=(0.88, 1.10), pil=[r - 2.55], wr=0.90, seats=[r - 2.1], blank=r - 2.44, lamp=(0.70, 0.88), grille=(0.50, 0.44, 0.66))
    elif kind in ('truck', 'big'):
        cab = 1.75 if kind == 'truck' else 2.25; ch = 2.02 if kind == 'truck' else 2.85; b = 1.16 if kind == 'truck' else 1.62
        s.update(yR=r - cab, roof=ch, c=r - 0.05, t=r - 0.30 if kind == 'truck' else r - 0.20, rt=r - cab + 0.05, rb=r - cab + 0.03, belt=b, hood=(b - 0.05, b), zb=0.34 if kind == 'truck' else 0.42, pil=[r - 1.28 if kind == 'truck' else r - 1.45], wr=0.86, plate=PLATE_G, nose=0.08, tailr=0.04, seats=[r - 1.05], lamp=(0.62, 0.78) if kind == 'truck' else (0.74, 0.96), grille=(0.50, b - 0.30, b - 0.10), cabin=0.36)
        if kind == 'big':
            s['axles'] = [-(r - wb), -(r - wb) + 1.3, r - wb]
    elif kind == 'bus':
        s.update(c=r - 0.05, t=r - 0.26, rt=-r + 0.12, rb=-r + 0.06, belt=1.22, hood=(1.18, 1.22), zb=0.33, pil=[r - 1.55 - 1.42 * i for i in range(6)], wr=0.93, plate=PLATE_G, nose=0.12, tailr=0.10, seats=[r - 1.1] + [r - 2.9 - 0.95 * i for i in range(7)], lamp=(0.66, 0.86), grille=None)
    s.setdefault('roof', H)
    if kind not in ('truck', 'big', 'bus'):  # 灯火は、ボンネットの先端の線より下に置く
        s['lamp'] = (s['hood'][0] - (.27 if kind not in ('sedan', 'police') else .24), s['hood'][0] - .13)
    return s


class Mesh:
    def __init__(self):
        self.v, self.f, self.m, self.w = [], [], [], []

    def add(self, verts, faces, mat, wheel=0.0):
        o = len(self.v); self.v += [tuple(map(float, p)) for p in verts]
        for i, f in enumerate(faces):
            self.f.append(tuple(o + k for k in f)); self.m.append(mat[i] if isinstance(mat, (list, tuple)) else mat); self.w.append(wheel)

    def grid(self, P, mat, wheel=0.0, flip=False):
        """P[i][j] の格子。mat は数字か (i, j) → 番号（None なら張らない）"""
        n, m = len(P), len(P[0]); F, M = [], []
        for i in range(n - 1):
            for j in range(m - 1):
                k = mat(i, j) if callable(mat) else mat
                if k is None:
                    continue
                q = (i * m + j, (i + 1) * m + j, (i + 1) * m + j + 1, i * m + j + 1); F.append(q[::-1] if flip else q); M.append(k)
        self.add([p for r in P for p in r], F, M, wheel)

    def box(self, c, s, mat, rot=0.0, wheel=0.0, bev=0.0):
        """箱。bev を与えると、角を1段落とす"""
        hx, hy, hz = [v / 2 for v in s]; V, F = [], []
        if bev <= 0:
            V = [(x, y, z) for x in (-hx, hx) for y in (-hy, hy) for z in (-hz, hz)]; F = [(0, 1, 3, 2), (4, 6, 7, 5), (0, 4, 5, 1), (2, 3, 7, 6), (0, 2, 6, 4), (1, 5, 7, 3)]
        else:
            b = min(bev, hx * .9, hy * .9, hz * .9); idx = {}
            for sx in (-1, 1):
                for sy in (-1, 1):
                    for sz in (-1, 1):
                        for a in range(3):
                            p = [sx * (hx - b), sy * (hy - b), sz * (hz - b)]; p[a] = (sx * hx, sy * hy, sz * hz)[a]; idx[(sx, sy, sz, a)] = len(V); V.append(tuple(p))
            for a in range(3):  # 6つの面
                b1, c1 = (a + 1) % 3, (a + 2) % 3
                for s0 in (-1, 1):
                    q = []
                    for u, w in ((-1, -1), (1, -1), (1, 1), (-1, 1)):
                        k = [0, 0, 0]; k[a], k[b1], k[c1] = s0, u, w; q.append(idx[(*k, a)])
                    F.append(tuple(q if s0 > 0 else q[::-1]))
            for a in range(3):  # 12の辺
                b1, c1 = (a + 1) % 3, (a + 2) % 3
                for u in (-1, 1):
                    for w in (-1, 1):
                        def at(e, n):
                            k = [0, 0, 0]; k[a], k[b1], k[c1] = e, u, w; return idx[(*k, n)]
                        F.append((at(-1, b1), at(1, b1), at(1, c1), at(-1, c1)) if u * w < 0 else (at(-1, c1), at(1, c1), at(1, b1), at(-1, b1)))
            for sx in (-1, 1):  # 8つの角
                for sy in (-1, 1):
                    for sz in (-1, 1):
                        q = [idx[(sx, sy, sz, a)] for a in range(3)]; F.append(tuple(q if sx * sy * sz > 0 else q[::-1]))
        cs, sn = math.cos(rot), math.sin(rot)  # x 軸まわり
        self.add([(c[0] + x, c[1] + y * cs - z * sn, c[2] + y * sn + z * cs) for x, y, z in V], F, mat, wheel)

    def lathe(self, prof, x, y, z, seg, mat, side=1, wheel=0.0, close=False):
        """x 軸まわりの回転体。prof = [(外への距離, 半径)]"""
        P = [[(x + side * a, y + r * math.cos(t), z + r * math.sin(t)) for t in [2 * math.pi * k / seg for k in range(seg + 1)]] for a, r in prof]
        self.grid(P, mat if not isinstance(mat, list) else (lambda i, j: mat[i]), wheel, flip=side > 0)


class Car:
    def __init__(self, kind, lod):
        self.s = specs(kind); self.lod = lod; self.layers = []; self.M = Mesh(); s = self.s; self.hw = s['W'] / 2; self.zr = s['roof']

    # ---- 平面形・側面形 ----
    def half(self, y):
        s = self.s; w = self.hw; f = (s['yF'] - y) / s['nose']; b = (y - s['yR']) / s['tailr']; k = 1.0
        long_f = clamp((s['yF'] - y) / 0.9, 0, 1); long_b = clamp((y - s['yR']) / 0.8, 0, 1)
        k *= 1 - 0.055 * (1 - long_f) ** 2 - 0.045 * (1 - long_b) ** 2 if s['kind'] not in ('bus', 'truck', 'big') else 1
        if f < 1:
            k *= 1 - 0.20 * (1 - math.sqrt(max(0, 1 - (1 - f) ** 2)))
        if b < 1:
            k *= 1 - 0.13 * (1 - math.sqrt(max(0, 1 - (1 - b) ** 2)))
        return w * k

    def edge(self, y):
        """肩（窓の下の線）の高さ"""
        s = self.s; h0, h1 = s['hood']
        if y > s['c']:
            t = (y - s['c']) / max(1e-6, s['yF'] - s['c']); return lerp(s['belt'] - 0.02, h0 - 0.05, t ** 1.6)
        if y < s['rb']:
            return s['belt'] - 0.10 * clamp((s['rb'] - y) / max(0.05, s['rb'] - s['yR']), 0, 1) ** 2
        return s['belt'] + (0.02 * (s['c'] - y) / (s['c'] - s['rb']) if s['kind'] in ('compact', 'sedan', 'suv', 'police') else 0)

    def lower(self):
        """下の車体（床〜窓の下）。客室の所は上が開いた桶の形にして、窓から座席が見えるようにする"""
        s, lod = self.s, self.lod; yF, yR = s['yF'], s['yR']; h0, h1 = s['hood']; ys = set()
        ne, nm = {0: (5, 0.16), 1: (3, 0.40), 2: (1, 9)}[lod]
        for i in range(ne + 1):
            a = math.pi / 2 * i / ne; ys.add(yF - s['nose'] * (1 - math.sin(a))); ys.add(yR + s['tailr'] * (1 - math.sin(a)))
        y = yF - s['nose']
        while y > yR + s['tailr'] + nm * 0.5:
            y -= nm; ys.add(max(y, yR + s['tailr']))
        c0, c1 = s['c'] - 0.10, max(s['rb'] + 0.05, yR + s['tailr'] + 0.02); keep = {c0, c0 + 0.03, c1, c1 - 0.03}
        if lod == 2:
            keep |= {s['c'], lerp(s['c'], yF, .6)}
        ys = sorted((y for y in ys if all(abs(y - k) > 0.02 for k in keep) and yR <= y <= yF) , reverse=True); ys = sorted(set(ys) | keep, reverse=True)
        self.floor = s['belt'] - s.get('cabin', 0.32); rows, tub = [], []
        for y in ys:
            w = self.half(y); ze = self.edge(y); f = clamp((yF - y) / s['nose'], 0, 1); b = clamp((y - yR) / s['tailr'], 0, 1); e = min(f, b); zb = s['zb'] + 0.07 * (1 - e) ** 2 + 0.05 * clamp(1 - (yF - y) / 0.7, 0, 1) ** 2 + 0.06 * clamp(1 - (y - yR) / 0.7, 0, 1) ** 2
            inside = c1 - 1e-6 <= y <= c0 + 1e-6; ze -= 0.03 * (1 - e) ** 2
            if inside:
                p9, p10, p11 = (.875 * w, ze - .015), (.665 * w, self.floor), (0, self.floor)
            else:
                zc = lerp(h1, h0, clamp((y - s['c']) / max(1e-6, yF - s['c']), 0, 1) ** 1.5) if y > s['c'] - 0.2 else (s['deck'] or ze + .01)
                if y > s['c'] - 0.2:
                    zc -= 0.05 * (1 - f) ** 2
                p9, p10, p11 = (.80 * w, max(ze - .005, lerp(ze, zc, .55))), (.45 * w, zc - .004), (0, zc)
            zs = zb + 0.30
            if lod == 2:
                sec = [(0, zb), (.93 * w, zb), (w, zb + .2), (w * .985, ze - .07), (w * .90, ze), p9, p10, p11]
            else:
                sec = [(0, zb), (.70 * w, zb), (.93 * w, zb + .025), (.978 * w, zb + .11), (.997 * w, zs - .06), (w, zs + .06), (w * .998, lerp(zs, ze, .55)), (w * .988, ze - .075), (w * .955, ze - .02), (w * .90, ze), p9, p10, p11]
            rows.append([(x, y, z) for x, z in sec] + [(-x, y, z) for x, z in sec[-2:0:-1]]); tub.append(inside)
        n = len(rows[0]); half_n = len(sec); lo = 1 if lod == 2 else 2

        def mat(i, j):
            j0 = j if j < half_n - 1 else 2 * (half_n - 1) - 1 - j
            if j0 < lo:
                return PLASTIC
            if j0 == lo and s['kind'] in ('suv', 'van', 'truck', 'big'):
                return PLASTIC
            if j0 >= half_n - 3 and (tub[i] or tub[i + 1]) and not (j0 == half_n - 4):
                return INNER
            return PAINT
        m = Mesh(); P = [r + [r[0]] for r in rows]; m.grid(P, mat, flip=True)
        cap = tuple(range(n)); f0, f1 = (cap, cap[::-1]) if lod < 2 else (cap[::-1], cap)  # 近・中は、あとの切り抜きの処理で向きがそろう。遠は処理しないので、ここで外向きにする
        m.add(P[0][:-1], [f0], PAINT); m.add(P[-1][:-1], [f1], PAINT); return m

    def arches(self, m):
        """タイヤの穴。閉じた車体から円柱を引く"""
        s = self.s; ob = self.to_bpy(m)
        for y in s['axles']:
            if not s['yR'] < y < s['yF'] + .1:
                continue
            for sx in (-1, 1):
                R = s['tr'] + (0.055 if s['tr'] < .4 else 0.07); cut = Mesh(); seg = 40 if self.lod == 0 else 20
                cut.lathe([(-0.30, 0.0), (-0.30, R), (0.12, R), (0.12, 0.0)], sx * self.hw, y, s['tr'], seg, PLASTIC, sx); c = self.to_bpy(cut)
                mod = ob.modifiers.new('cut', 'BOOLEAN'); mod.operation = 'DIFFERENCE'; mod.object = c; mod.solver = 'EXACT'; G.apply_mods(ob); bpy.data.objects.remove(c, do_unlink=True)
        out = Mesh(); me = ob.data; out.add([tuple(v.co) for v in me.vertices], [tuple(p.vertices) for p in me.polygons], [int(me.materials[p.material_index].name[1:].split('.')[0]) if me.materials else PAINT for p in me.polygons]); bpy.data.objects.remove(ob, do_unlink=True); return out

    @staticmethod
    def to_bpy(m):
        me = bpy.data.meshes.new('m'); me.from_pydata([Vector(v) for v in m.v], [], m.f); ids = sorted(set(m.m))
        for i in ids:
            me.materials.append(bpy.data.materials.get(f'm{i}') or bpy.data.materials.new(f'm{i}'))
        for p, k in zip(me.polygons, m.m):
            p.material_index = ids.index(k)
        ob = bpy.data.objects.new('m', me); bpy.context.collection.objects.link(ob); bpy.ops.object.select_all(action='DESELECT'); ob.select_set(True); bpy.context.view_layer.objects.active = ob
        bpy.ops.object.mode_set(mode='EDIT'); bpy.ops.mesh.select_all(action='SELECT'); bpy.ops.mesh.remove_doubles(threshold=0.0004); bpy.ops.mesh.normals_make_consistent(inside=False); bpy.ops.object.mode_set(mode='OBJECT'); return ob

    def roofz(self, y):
        s = self.s; H = self.zr; t = clamp((s['t'] - y) / max(.01, s['t'] - s['rt']), 0, 1); k = 1 if s['kind'] in ('sedan', 'police', 'compact') else .55
        return H - 0.022 - 0.050 * k * (1 - clamp(t / .35, 0, 1)) ** 2 - 0.070 * k * clamp((t - .55) / .45, 0, 1) ** 2

    def house(self):
        """窓と屋根。柱・ゴムの縁・ガラスを1つの格子から作るので、境目の頂点は必ず一致する"""
        s, lod, M = self.s, self.lod, self.M; heavy = s['kind'] in ('truck', 'big', 'bus'); g = 0.018 if lod < 2 else 0; cols = []  # (下の y, 上の y, 種類)。種類はその線から後ろの帯
        c, t, rb, rt = s['c'], s['t'], s['rb'], s['rt']; lines = [(c, t, 'P'), (c - .055, t - .045, 'S'), (c - .055 - g * 1.4, t - .045 - g, 'G')]
        for y in s['pil']:
            hw = 0.045
            lines += [(y + hw + g, y + hw + g - .02, 'S'), (y + hw, y + hw - .02, 'B'), (y - hw, y - hw - .02, 'S'), (y - hw - g, y - hw - g - .02, 'G')]
        cw = 0.10 if s['kind'] not in ('sedan', 'police') else 0.13; lines += [(rb + cw + g, rt + cw * .7 + g, 'S'), (rb + cw, rt + cw * .7, 'P'), (rb, rt, None)]
        if lod == 2:
            lines = [l for i, l in enumerate(lines) if l[2] != 'S']
        rows = [0, .05, .05 + .03, .3, .55, .8, .93, .95 + .005, 1] if lod == 0 else [0, .06, .09, .5, .92, .94, 1] if lod == 1 else [0, .06, .94, 1]
        rk = ['P', 'S', 'G', 'G', 'G', 'G', 'S', 'P'] if lod == 0 else ['P', 'S', 'G', 'G', 'S', 'P'] if lod == 1 else ['P', 'G', 'P']
        wr = self.hw * s['wr']; blank = s.get('blank')

        def side(l, r):  # 側面の点（右側）
            yb, yt = l[0], l[1]; xb = self.half(clamp(yb, s['yR'] + s['tailr'], s['yF'] - s['nose'] * .55)) * .895; k = clamp((s['t'] - yt) / .5, 0, 1); k2 = clamp((yt - s['rt']) / .5, 0, 1); xt = wr * (1 - .045 * (1 - k) ** 2 - .035 * (1 - k2) ** 2); zb = self.edge(clamp(yb, s['rb'], s['c'])) - .012; zt = self.roofz(yt) - .045
            return (lerp(xb, xt, r) + .022 * math.sin(math.pi * r), lerp(yb, yt, r), lerp(zb, zt, r))
        K = dict(P=PAINT, S=FRAME, G=GLASS, B=FRAME)

        def mk(ck, rkind, y=0):
            if blank is not None and y < blank:
                return PAINT
            if ck == 'P' or rkind == 'P':
                return PAINT if not (heavy and s['kind'] == 'bus' and ck != 'P' and False) else FRAME
            if 'S' in (ck, rkind) or ck == 'B':
                return FRAME
            return GLASS
        SR = [[side(l, r) for r in rows] for l in lines]
        for sx in (1, -1):
            P = [[(sx * x, y, z) for x, y, z in row] for row in SR]; M.grid(P, lambda i, j: mk(lines[i][2], rk[j], lines[i][0]), flip=sx > 0)
        # 前後の窓と屋根：左右の柱の点を結び、中央を外へふくらませる
        xs = [-1, -.965, -.945, -.7, -.35, 0, .35, .7, .945, .965, 1] if lod == 0 else [-1, -.95, -.93, 0, .93, .95, 1] if lod == 1 else [-1, -.93, .93, 1]
        ck = ['P', 'S'] + ['G'] * 6 + ['S', 'P'] if lod == 0 else ['P', 'S', 'G', 'G', 'S', 'P'] if lod == 1 else ['P', 'G', 'P']
        bow = 0.10 if not heavy else 0.05

        def across(pt, front, r):
            x0, y0, z0 = pt; return [(x0 * u, y0 + (1 if front else -1) * (bow if front else bow * .5) * (1 - u * u) * (1 - .45 * r), z0 + .03 * r * (1 - u ** 4)) for u in xs]
        for front, col in ((True, SR[0]), (False, SR[-1])):
            P = [across(p, front, r) for p, r in zip(col, rows)]
            M.grid(P, lambda i, j: mk(ck[j], rk[i], 99 if front else (-99 if blank is not None else 0)) if front or s['kind'] not in ('truck', 'big') else (PAINT if rk[i] == 'P' or ck[j] == 'P' or True else GLASS), flip=not front)
        top = [SR[i][-1] for i in range(len(SR))]; RP = []; ny = 8 if lod == 0 else 4 if lod == 1 else 2
        ends = (top[0], top[-1]); ylist = [p[1] for p in top]
        for i, p in enumerate(top):  # 屋根：縁の点（窓の上端と同じ）→ 肩 → 中央のふくらみ
            f = i == 0; b = i == len(top) - 1; row = []
            for u in xs:
                base = across(p, True, 1)[xs.index(u)] if f else across(p, False, 1)[xs.index(u)] if b else None
                if base:
                    row.append(base); continue
                a = abs(u); k = 1 - a ** 5; row.append((p[0] * u, p[1], p[2] + (self.roofz(p[1]) + .022 - p[2]) * k))
            RP.append(row)
        M.grid(RP, PAINT, flip=False)
        self.side = side

    # ---- 部品 ----
    def ray(self, o, d):
        h = self.bvh.ray_cast(Vector(o), Vector(d)); return h[0], h[1]

    def patch(self, pts_dirs, mat, off=0.006, flip=False):
        """車体の表面にはり付く部品（灯火・格子・すき間の線）。pts_dirs[i][j] = (光線の始点, 向き)"""
        P = []
        for row in pts_dirs:
            q = []
            for o, d in row:
                h, _n = self.ray(o, d)
                if h is None:
                    return False
                q.append(tuple(h - Vector(d).normalized() * off))
            P.append(q)
        if self.lod:  # 中・遠は面が粗く、はり付けた灯火が車体に埋まる。埋まった深さだけ全体を外へ出す
            up = 0.0; ds = np.array([[Vector(d).normalized() for _, d in row] for row in pts_dirs]); os_ = np.array([[o for o, _ in row] for row in pts_dirs]); Q = np.array(P)
            for i in range(len(P) - 1):
                for j in range(len(P[0]) - 1):
                    for u in np.linspace(.04, .96, 7):
                        for v in np.linspace(.04, .96, 7):
                            k = ((i, j, (1 - u) * (1 - v)), (i + 1, j, u * (1 - v)), (i, j + 1, (1 - u) * v), (i + 1, j + 1, u * v)); o, d, q = (sum(w * A[a, b] for a, b, w in k) for A in (os_, ds, Q)); d = d / np.linalg.norm(d); t = float(np.dot(q - o, d))
                            for T in [self.bvh] + self.layers:
                                h = T.ray_cast(Vector(o), Vector(d))
                                if h[0] is not None:
                                    up = max(up, t - h[3] + .003)
            Q = Q - ds * up; P = [[tuple(q) for q in row] for row in Q]; nj = len(P[0])
            self.layers.append(BVHTree.FromPolygons([q for row in P for q in row], [(i * nj + j, (i + 1) * nj + j, (i + 1) * nj + j + 1, i * nj + j + 1) for i in range(len(P) - 1) for j in range(nj - 1)]))
        a, b, c = Vector(P[0][0]), Vector(P[1][0]), Vector(P[0][1]); d = Vector(pts_dirs[0][0][1]); fl = (b - a).cross(c - a).dot(d) > 0
        self.M.grid(P, mat, flip=fl); return True

    def corner(self, sx, front, a0, a1, z0, z1, mat, off=.006, n=8, m=3):
        """前後の角に回り込む灯火。a は正面から外側への角度（度）、z0・z1 は a の割合に対する下端・上端"""
        s = self.s; sg = 1 if front else -1; end = s['yF'] if front else s['yR']; cx, cy = sx * (self.hw - .30), end - sg * .42; R = []
        if self.lod:
            n, m = (min(n, 6), min(m, 2)) if self.lod == 1 else (2, 1)
        for i in range(n + 1):
            u = i / n; a = math.radians(lerp(a0, a1, u)); dx, dy = sx * math.sin(a), sg * math.cos(a)
            R.append([((cx + dx * 1.5, cy + dy * 1.5, lerp(z0(u), z1(u), j / m)), (-dx, -dy, 0)) for j in range(m + 1)])
        return self.patch(R, mat, off)

    def flat(self, front, x0, x1, z0, z1, mat, off=.006, n=6, m=2):
        s = self.s; sg = 1 if front else -1; y = (s['yF'] if front else s['yR']) + sg
        if self.lod:
            n, m = (4, 1) if self.lod == 1 else (2, 1)
        return self.patch([[((lerp(x0, x1, i / n), y, lerp(z0, z1, j / m)), (0, -sg, 0)) for j in range(m + 1)] for i in range(n + 1)], mat, off)

    def strip(self, sx, pts, w=.006, mat=FRAME, off=.0015):
        """側面のすき間の線。pts = [(y, z)]"""
        for (y0, z0), (y1, z1) in zip(pts, pts[1:]):
            l = math.hypot(y1 - y0, z1 - z0); ny, nz = -(z1 - z0) / l * w / 2, (y1 - y0) / l * w / 2; n = max(1, round(l / .12)); R = []
            for i in range(n + 1):
                y, z = lerp(y0, y1, i / n), lerp(z0, z1, i / n); R.append([((sx * 2, y + ny * k, z + nz * k), (-sx, 0, 0)) for k in (-1, 1)])
            self.patch(R, mat, off)

    def topstrip(self, pts, w=.006):
        for (x0, y0), (x1, y1) in zip(pts, pts[1:]):
            l = math.hypot(x1 - x0, y1 - y0); nx, ny = -(y1 - y0) / l * w / 2, (x1 - x0) / l * w / 2; n = max(1, round(l / .1)); self.patch([[((lerp(x0, x1, i / n) + nx * k, lerp(y0, y1, i / n) + ny * k, 3), (0, 0, -1)) for k in (-1, 1)] for i in range(n + 1)], FRAME, .0015)

    def wheels(self):
        s, M, lod = self.s, self.M, self.lod; tr = s['tr']; big = tr > .4; tw = .21 if not big and s['kind'] != 'truck' else .22 if not big else .27; rr = tr * (.66 if not big else .60); seg = {0: 36, 1: 16, 2: 8}[lod]
        for y in s['axles']:
            for sx in (-1, 1):
                x = sx * (self.hw - .012); T = lambda p, m, **k: M.lathe(p, x, y, tr, k.get('seg', seg), m, sx, y)
                if lod == 2:
                    T([(-tw, tr * .5), (-tw, tr), (0, tr), (0, rr)], TIRE); T([(-.002, rr), (-.002, 0)], RIM); continue
                T([(-tw, rr), (-tw + .012, tr * .90), (-tw + .035, tr), (-.035, tr), (-.012, tr * .955), (0, tr * .86), (-.004, tr * .74), (-.012, rr)] if lod == 0 else [(-tw, rr), (-tw, tr), (-.02, tr), (0, tr * .88), (-.01, rr)], TIRE)
                T([(-.012, rr), (-.006, rr * .985), (-.012, rr * .93), (-.05, rr * .90), (-.075, rr * .88)] if lod == 0 else [(-.01, rr), (-.045, rr * .86)], RIM); T([(-.075 if lod == 0 else -.045, rr * .9), (-.08 if lod == 0 else -.045, 0)], PLASTIC)
                n = (5 if s['kind'] in ('sedan', 'police', 'suv', 'taxi') else 7) if not big and s['kind'] != 'truck' else 0
                if n == 0:  # 大型：お椀形の鉄ホイール
                    T([(-.03, rr * .92), (-.06, rr * .62), (-.02, rr * .40), (-.012, rr * .22), (-.012, 0)], RIM)
                    if lod == 0:
                        for i in range(8):
                            a = 2 * math.pi * i / 8; M.box((x - sx * .012, y + rr * .32 * math.cos(a), tr + rr * .32 * math.sin(a)), (.02, .025, .025), CHROME, wheel=y)
                    continue
                for i in range(n):  # スポーク：中心から縁へ細くなる
                    a = 2 * math.pi * i / n + .3; ca, sa = math.cos(a), math.sin(a); w0, w1 = (.040, .030) if n == 7 else (.058, .046); V = []
                    for R, w, d in ((rr * .10, w0, -.016), (rr * .55, w1, -.022), (rr * .93, w1 * 1.15, -.012)):
                        for e in (-1, 1):
                            for dep in (0, -.03):
                                V.append((x + sx * (d + dep), y + ca * R - sa * w / 2 * e, tr + sa * R + ca * w / 2 * e))
                    F = []
                    for k in (0, 4):
                        F += [(k, k + 4, k + 6, k + 2), (k, k + 1, k + 5, k + 4), (k + 2, k + 6, k + 7, k + 3)]
                    M.add(V, F if sx > 0 else [f[::-1] for f in F], RIM, y)
                T([(-.020, rr * .24), (-.010, rr * .20), (-.008, rr * .10), (-.008, 0)], RIM, seg=16 if lod == 0 else 8)

    def seats(self):
        s, M = self.s, self.M; z = self.floor; rf = self.zr; hw = self.hw; n = len(s['seats'])
        def one(x, y, w, col=SEAT, h=None):
            h = h or min(.56, rf - z - .34); M.box((x, y - .10, z + h / 2), (w, .13, h), col, .16, bev=.035); M.box((x, y - .10 - h * .10, z + h + .10), (w * .52, .09, .17), col, .12, bev=.03); M.box((x, y + .17, z + .03), (w, .46, .12), col, bev=.03)
        bus = s['kind'] == 'bus'
        for i, y in enumerate(s['seats']):
            if i == 0:
                xd = hw * .44; one(xd, y, .48)
                if not bus:
                    one(-xd, y, .48)
            elif bus:
                for x in (-.82, -.42, .42, .82):
                    one(x, y, .38, h=.50)
            else:
                M.box((0, y - .10, z + .26), (hw * 1.28, .13, .50), SEAT, .16, bev=.035); M.box((0, y + .17, z + .03), (hw * 1.28, .46, .12), SEAT, bev=.03)
                for x in (-.36, .36):
                    M.box((x, y - .16, z + .58), (.24, .09, .15), SEAT, .12, bev=.03)
        # 計器盤とハンドル
        y = min(s['c'] - .18, s['seats'][0] + .74); M.box((0, y + .10, s['belt'] - .03), (hw * 1.42, .34, .16), INNER, -.12, bev=.05); xd = hw * .44; cy, cz = s['seats'][0] + .50, s['belt'] + .015; P = []
        for i in range(17):
            a = 2 * math.pi * i / 16; row = []
            for k in range(7):
                b = 2 * math.pi * k / 6; R = .18 + .015 * math.cos(b); u, v = R * math.cos(a), R * math.sin(a); d = .015 * math.sin(b); row.append((xd + u, cy + v * .42 + d * .9, cz + v * .9 - d * .42))
            P.append(row)
        M.grid(P, INNER); self.driver(xd, s['seats'][0], z)

    def driver(self, x, y, z):
        """運転者（顔は作らない、服と髪だけの簡単な形）。止めてある車では、描画側が消す"""
        M = self.M; top = min(.60, self.zr - z - .36)

        def ball(c, r, mat, n=10, m=7):
            M.grid([[(c[0] + r[0] * math.sin(math.pi * j / m) * math.cos(2 * math.pi * i / n), c[1] + r[1] * math.sin(math.pi * j / m) * math.sin(2 * math.pi * i / n), c[2] + r[2] * math.cos(math.pi * j / m)) for j in range(m + 1)] for i in range(n + 1)], mat, flip=True)
        ball((x, y + .04, z + top * .52), (.205, .12, top * .56), CLOTH, 12, 8); ball((x, y + .07, z + top + .13), (.076, .092, .115), SKIN); ball((x, y + .052, z + top + .155), (.086, .098, .105), HAIR); M.box((x, y + .05, z + top + .02), (.09, .09, .10), SKIN, bev=.03)
        for q in (-1, 1):
            a, b = Vector((x + q * .20, y + .05, z + top * .84)), Vector((x + q * .15, y + .46, self.s['belt'] + .03)); m = (a + b) / 2 + Vector((q * .05, 0, -.10))
            for p0, p1, r0, r1 in ((a, m, .055, .046), (m, b, .046, .034)):
                d = (p1 - p0).normalized(); u = d.cross(Vector((0, 0, 1))).normalized(); v = d.cross(u); M.grid([[tuple(p + (u * math.cos(t) + v * math.sin(t)) * r) for t in [2 * math.pi * k / 8 for k in range(9)]] for p, r in ((p0, r0), (p1, r1))], CLOTH, flip=True)
            ball(tuple(b), (.035, .045, .035), SKIN, 8, 5)

    def build(self):
        s, lod, M, hw = self.s, self.lod, self.M, self.hw; kind = s['kind']; low = self.lower(); ob = self.to_bpy(low); self.bvh = BVHTree.FromObject(ob, bpy.context.evaluated_depsgraph_get()); bpy.data.objects.remove(ob, do_unlink=True)
        body = self.arches(low) if lod < 2 else low; M.add(body.v, body.f, body.m); self.house(); self.wheels(); heavy = kind in ('truck', 'big', 'bus'); yF, yR = s['yF'], s['yR']; r = s['L'] / 2; z0, z1 = s['lamp']
        # 前照灯：黒い奥・レンズ・光る部分・方向指示器
        turn = lambda sx: TURNL if sx < 0 else TURNR
        for sx in (-1, 1):
            if heavy:
                xc = sx * (hw - .27); w = .17
                if lod < 2:
                    self.flat(True, xc - w, xc + w, z0, z1, HOUSING, .008)
                self.flat(True, xc - w * .72, xc + w * .35 if sx < 0 else xc + w * .72, z0 + .025, z1 - .025, HEAD, .014); self.flat(True, xc - w * .95 if sx < 0 else xc + w * .74, xc - w * .74 if sx < 0 else xc + w * .95, z0 + .02, z1 - .02, turn(sx), .014, 2, 1)
            else:
                lo = lambda u: z0 + .045 * u; hi = lambda u: z1 + .040 * u; A = 62
                if lod < 2:
                    self.corner(sx, True, -16, A, lo, hi, HOUSING, .004)
                self.corner(sx, True, -6, 22, lambda u: lo(u * .4) + .025, lambda u: hi(u * .4) - .03, HEAD, .010, 4, 2)
                self.corner(sx, True, -14, 50, lambda u: lo(u) + .006, lambda u: lo(u) + .020, turn(sx), .012, 6, 1)
                if lod == 0:
                    self.corner(sx, True, 28, 44, lambda u: lo(.7) + .035, lambda u: hi(.7) - .035, CHROME, .008, 3, 2)
        if s['grille']:
            gw, g0, g1 = s['grille']; gw *= hw
            self.flat(True, -gw, gw, g0, g1, FRAME, .005, 8, 2)
            if lod == 0:
                for i in range(1, 4):
                    zz = lerp(g0, g1, i / 4); self.flat(True, -gw * .97, gw * .97, zz - .006, zz + .006, CHROME if i == 2 else PLASTIC, .012, 8, 1)
        zb = s['zb']; self.flat(True, -hw * .62, hw * .62, zb + .14, zb + .23, PLASTIC, .004, 8, 1); py = zb + .28
        if lod < 2:
            h, _ = self.ray((0, yF + 1, py), (0, -1, 0)); M.box((0, h[1] + .012, py), (.33, .014, .165), s['plate'], bev=.004)
        yrE = yR if kind not in ('truck', 'big') else -r
        # 後ろの灯火
        t0 = s['belt'] - (.30 if not heavy else .60); t1 = s['belt'] - (.08 if not heavy else .30)
        if kind not in ('truck', 'big'):
            for sx in (-1, 1):
                if lod < 2:
                    self.corner(sx, False, -8, 58, lambda u: t0, lambda u: t1, HOUSING, .004)
                else:  # 遠くでも、ブレーキと合図を見分けられるように分ける
                    self.corner(sx, False, -8, 58, lambda u: lerp(t0, t1, .38), lambda u: t1, TAIL, .004); self.corner(sx, False, -8, 58, lambda u: t0, lambda u: lerp(t0, t1, .36), turn(sx), .004)
                if lod < 2:
                    self.corner(sx, False, -5, 55, lambda u: lerp(t0, t1, .50), lambda u: t1 - .012, TAIL, .009); self.corner(sx, False, 6, 55, lambda u: t0 + .012, lambda u: lerp(t0, t1, .30), turn(sx), .009, 5, 1); self.corner(sx, False, -5, 4, lambda u: t0 + .012, lambda u: lerp(t0, t1, .42), REV, .009, 2, 1)
            self.flat(False, -hw * .70, hw * .70, zb + .155, zb + .26, PLASTIC, .004, 8, 1)
            if lod < 2:
                pz = s['belt'] - .26 if kind in ('sedan', 'police') else s['belt'] - .22 if not heavy else .62; h, _ = self.ray((0, yR - 1, pz), (0, 1, 0)); M.box((0, h[1] - .012, pz), (.33, .014, .165), s['plate'], bev=.004)
        # ドアミラー
        my = s['c'] - .20 if not heavy else yF - .12; mz = s['belt'] + .10 if not heavy else s['belt'] + .62
        for sx in (-1, 1):
            if heavy:
                M.box((sx * (hw + .13), my + .10, mz), (.17, .07, .36), PLASTIC, bev=.03 if lod < 2 else 0)
                if lod < 2:
                    M.box((sx * (hw + .13), my + .062, mz), (.14, .004, .31), CHROME); M.box((sx * (hw + .02), my + .08, mz + .16), (.24, .025, .025), PLASTIC); M.box((sx * (hw + .02), my + .08, mz - .16), (.24, .025, .025), PLASTIC)
            else:
                M.box((sx * (hw + .085), my, mz), (.19, .10, .125), PAINT, bev=.032 if lod < 2 else 0)
                if lod < 2:
                    M.box((sx * (hw + .085), my - .052, mz), (.155, .004, .095), CHROME); M.box((sx * (hw + .0), my + .005, mz - .05), (.12, .05, .04), PLASTIC, bev=.01); M.box((sx * (hw + .125), my + .049, mz - .01), (.10, .008, .018), turn(sx))
        # すき間の線・取っ手（近く用だけ）
        if lod == 0 and kind != 'bus':
            ar = s['tr'] + .10; ya = [y for y in s['axles'] if yR < y < yF]; fr = max(ya); re = min(ya) if not heavy else yR; e = lambda y: self.edge(y) - .03; doors = [min(s['c'] - .02, fr - ar + .05)] + list(s['pil'][:1])
            if not heavy:
                doors.append(max(re + .16, s['pil'][1] - .03) if len(s['pil']) > 1 else s['blank'] - 1.15 if 'blank' in s else re + .34)
            for sx in (-1, 1):
                for i, y in enumerate(doors):
                    self.strip(sx, [(y, e(y)), (y, zb + .36), (y - (.05 if i < 2 else -.10), zb + .17)])
                self.strip(sx, [(doors[0] - .05, zb + .17), (doors[-1] + (.10 if len(doors) > 2 else 0), zb + .17)])
                for i in range(len(doors) - 1):
                    yh = doors[i + 1] + .17; h, _ = self.ray((sx * 2, yh, s['belt'] - .13), (-sx, 0, 0)); M.box((h[0] + sx * .012, yh, s['belt'] - .13), (.022, .17, .028), PAINT, bev=.008); M.box((h[0] + sx * .001, yh, s['belt'] - .13), (.006, .20, .05), FRAME)
                if not heavy:
                    self.strip(sx, [(yF - .30, s['lamp'][0] - .02), (fr + ar - .02, s['lamp'][0] - .05)])
            if not heavy:
                hx = hw * .80; self.topstrip([(-hx * .86, yF - .20), (-hx, s['c'] + .06), (hx, s['c'] + .06), (hx * .86, yF - .20), (-hx * .86, yF - .20)])
                bz = zb + .33; self.patch([[((lerp(-hw * .8, hw * .8, i / 12), yR - 1, bz + k * .004), (0, 1, 0)) for k in (-1, 1)] for i in range(13)], FRAME, .0015)
        if lod == 0:
            self.seats(); M.box((0, (s['c'] + s['rb']) / 2, zb + .01), (hw * 1.3, (yF - yR) * .8, .05), PLASTIC)
            if not heavy or kind == 'bus':  # ワイパー
                for x, a in ((-.05, -.5), (.45, -.5)):
                    p = Vector((x, s['c'] + .02, s['belt'] + .02)); M.box((x - .20, s['c'] + .075 * (1 - (x - .2) ** 2) - .02, s['belt'] + .045), (.50, .014, .014), PLASTIC)
        # 車種ごと
        if kind == 'taxi':
            M.box((0, .05, s['H'] + .11), (.40, .17, .18), TAXI, bev=.04 if lod < 2 else 0); M.box((0, .05, s['H'] + .005), (.46, .22, .03), PLASTIC)
        if kind == 'police':
            M.box((0, 0, s['H'] + .03), (1.0, .24, .05), PLASTIC); [M.box((q * .28, 0, s['H'] + .10), (.42, .22, .10), BEACON, bev=.03 if lod < 2 else 0) for q in (-1, 1)]
            for sx in (-1, 1):
                self.patch([[((sx * 2, y, z), (-sx, 0, 0)) for z in np.linspace(zb + .20, s['belt'] - .25, 6)] for y in np.linspace(min(s['axles']) + .42, max(s['axles']) - .42, 13 if lod == 0 else 5)], FRAME, .007)
        if kind == 'amb':
            for sx in (-1, 1):
                self.patch([[((sx * 2, y, z), (-sx, 0, 0)) for z in np.linspace(s['belt'] - .20, s['belt'] - .06, 4)] for y in np.linspace(yR + .10, yF - .55, 24 if lod == 0 else 8)], BAND, .007); M.box((sx * .42, s['t'] - .32, s['H'] + .045), (.46, .26, .13), BEACON, bev=.04 if lod < 2 else 0)
            M.box((0, s['t'] - .32, s['H'] - .005), (1.4, .34, .04), PANEL)
        if kind == 'bus':
            self.busparts(z0, z1)
        if kind in ('truck', 'big'):
            self.cargo(r)
        return M

    def busparts(self, z0, z1):
        s, M, hw, lod = self.s, self.M, self.hw, self.lod; r = s['L'] / 2; H = s['H']
        M.box((0, r - .19, H - .20), (hw * 1.35, .06, .24), FRAME, bev=.01 if lod < 2 else 0); M.box((0, r - .157, H - .20), (hw * 1.22, .008, .17), MARKER)
        for y0, y1 in ((r - 1.38, r - .42), (-r + 3.55, -r + 4.75)):  # 左側の乗降口（折り戸）
            if lod < 2:
                self.patch([[((-3, y, z), (1, 0, 0)) for z in (s['zb'] + .06, s['belt'] - .03)] for y in (y0, (y0 + y1) / 2 - .012)], GLASS if lod else FRAME, .006); self.patch([[((-3, y, z), (1, 0, 0)) for z in (s['zb'] + .06, s['belt'] - .03)] for y in ((y0 + y1) / 2 + .012, y1)], GLASS if lod else FRAME, .006)
            else:
                self.patch([[((-3, y, z), (1, 0, 0)) for z in (s['zb'] + .06, s['belt'] - .03)] for y in (y0, y1)], FRAME, .006)
        for sx in (-1, 1):
            self.patch([[((sx * 3, y, z), (-sx, 0, 0)) for z in (.78, .92)] for y in np.linspace(-r + .3, r - .45, 20 if lod == 0 else 5)], BAND, .003)
        if lod < 2:
            M.box((0, -r + 2.0, H + .06), (1.5, 2.2, .16), PANEL, bev=.05)

    def cargo(self, r):
        """荷台：骨のある箱、後ろの扉、横の巻き込み防止柵、フレーム、泥よけ"""
        s, M, hw, lod = self.s, self.M, self.hw, self.lod; y1, y0 = s['yR'] - .12, -r + .03; zb = s['zb'] + .42; H = s['H']; w = s['W'] + .02 - .04; cy, cl = (y0 + y1) / 2, y1 - y0
        M.box((0, cy, (zb + H) / 2), (w, cl, H - zb), PANEL, bev=.03 if lod < 2 else 0)
        if lod == 0:
            for sx in (-1, 1):
                for i in range(int(cl / .45)):
                    M.box((sx * (w / 2 + .004), y0 + .25 + i * .45, (zb + H) / 2), (.012, .045, H - zb - .14), PANEL)
                M.box((sx * w / 2, cy, zb + .03), (.03, cl, .07), CHROME); M.box((sx * w / 2, cy, H - .03), (.03, cl, .05), CHROME); M.box((sx * .16, y0 - .012, (zb + H) / 2), (.03, .03, H - zb - .2), CHROME)
            M.box((0, y0 - .004, (zb + H) / 2), (.012, .012, H - zb - .08), FRAME)
        if lod < 2:
            for sx in (-1, 1):
                M.box((sx * .38, (y0 + s['yR'] + .4) / 2, zb - .14), (.09, s['yR'] + .4 - y0 - .06, .18), PLASTIC); ya = [y for y in s['axles'] if y < s['yR']]; a, b = max(ya) + s['tr'] + .16, s['axles'][-1] - s['tr'] - .22
                if b - a > .5:
                    for k in (0, 1):
                        M.box((sx * (hw - .06), (a + b) / 2, .48 + k * .24), (.035, b - a, .09), CHROME)
                for y in ya:
                    M.box((sx * (hw - .15), y - s['tr'] - .06, s['tr'] + .05), (.26, .012, .42), PLASTIC)
        M.box((0, y0 + .03, s['zb'] + .17), (s['W'] - .15, .09, .13), PLASTIC, bev=.02 if lod < 2 else 0); M.box((0, y0 - .02, s['zb'] + .33), (.33, .014, .165), PLATE_G)
        for sx in (-1, 1):
            z = s['zb'] + .30; x = sx * (hw - .25); M.box((x, y0 - .01, z), (.40, .05, .14), HOUSING); M.box((x + sx * .11, y0 - .04, z), (.14, .02, .11), TAIL); M.box((x, y0 - .04, z), (.07, .02, .11), TURNL if sx < 0 else TURNR); M.box((x - sx * .11, y0 - .04, z), (.09, .02, .11), REV)


def normals(m, ang=42):
    """面の角ごとの法線：同じ位置に集まる面のうち、角度の近いものだけを平均する"""
    V = np.array(m.v); key = np.round(V / .0004).astype(int); uniq = {}; vid = [uniq.setdefault(tuple(k), len(uniq)) for k in key]; FN, FA, at = [], [], {}
    for i, f in enumerate(m.f):
        n = np.zeros(3)
        for k in range(len(f)):
            a, b = V[f[k]], V[f[(k + 1) % len(f)]]; n += np.cross(a, b)
        l = np.linalg.norm(n); FA.append(l); FN.append(n / l if l > 1e-12 else np.zeros(3))
        for v in f:
            at.setdefault(vid[v], []).append(i)
    ca = math.cos(math.radians(ang)); out = []
    for i, f in enumerate(m.f):
        row = []
        for v in f:
            n = sum((FN[j] * FA[j] for j in set(at[vid[v]]) if FN[j] @ FN[i] > ca), np.zeros(3)); l = np.linalg.norm(n); row.append(n / l if l > 1e-12 else np.array([0, 0, 1.]))
        out.append(row)
    return out, FA


def tri(poly, V):
    """多角形を三角形に。へこんだ形もあるので、Blender の分割を使う"""
    if len(poly) == 3:
        return [(0, 1, 2)]
    if len(poly) == 4:
        a, b, c, d = [V[i] for i in poly]; return [(0, 1, 2), (0, 2, 3)] if np.linalg.norm(np.subtract(a, c)) <= np.linalg.norm(np.subtract(b, d)) else [(0, 1, 3), (1, 2, 3)]
    from mathutils.geometry import tessellate_polygon
    n = np.zeros(3)
    for k in range(len(poly)):
        n += np.cross(V[poly[k]], V[poly[(k + 1) % len(poly)]])
    out = []
    for t in tessellate_polygon([[Vector(V[i]) for i in poly]]):
        a, b, c = [np.array(V[poly[k]]) for k in t]; out.append(t if np.cross(b - a, c - a) @ n > 0 else t[::-1])
    return out


def pack(m, lod):
    N, FA = normals(m); vs, idx, op, gl = {}, [], [], []
    for f, mat, w, n, a in zip(m.f, m.m, m.w, N, FA):
        if a < 1e-9:
            continue
        ids = []
        for v, nn in zip(f, n):
            x, y, z = m.v[v]; k = (round(x / SCALE * 32767), round(z / SCALE * 32767), round(-y / SCALE * 32767), round(-w / SCALE * 32767), *(int(round(clamp(q, -1, 1) * 127)) for q in (nn[0], nn[2], -nn[1])), mat); ids.append(vs.setdefault(k, len(vs)))
        for t in tri(f, m.v):
            q = [ids[i] for i in t]
            if len(set(q)) == 3:
                (gl if mat == GLASS and lod == 0 else op).extend(q)
    assert len(vs) < 65536; d = np.zeros(len(vs), dtype=[('p', '<i2', 4), ('n', 'i1', 3), ('m', 'u1')])
    for k, i in vs.items():
        d[i] = (k[:4], k[4:7], k[7])
    return d.tobytes(), np.array(op + gl, '<u2').tobytes(), len(vs), len(op), len(gl)


def main():
    out = pathlib.Path(_argv[1] if len(_argv) > 1 else 'assets/real/fleet'); out.mkdir(parents=True, exist_ok=True); kinds = _argv[2].split(',') if len(_argv) > 2 else list(G.DIMS); buf = bytearray(); man = {'version': 1, 'scale': SCALE, 'cars': {}}
    for k in kinds:
        row = []
        for lod in (0, 1, 2):
            G.reset(); c = Car(k, lod); m = c.build(); v, i, nv, no, ng = pack(m, lod)
            while len(buf) % 4:
                buf.append(0)
            row.append({'v': len(buf), 'nv': nv, 'i': len(buf) + len(v), 'op': no, 'gl': ng}); buf += v + i; xs = np.array(m.v); body = xs[[j for f, q in zip(m.f, m.m) if q in (PAINT, PLASTIC, PANEL) for j in f]]
            print(f'{k:8s} lod{lod} 頂点 {nv:6d} 三角形 {(no + ng) // 3:6d}  長さ {np.ptp(body[:, 1]):.3f}（{c.s["L"]}） 高さ {xs[:, 2].max():.2f} 最低 {xs[:, 2].min():.3f}')
        s = specs(k); man['cars'][k] = {'L': s['L'], 'W': s['W'], 'H': s['H'], 'tr': s['tr'], 'axles': [round(-a, 4) for a in s['axles']], 'lod': row}
    (out / 'fleet.bin').write_bytes(buf); (out / 'fleet.json').write_text(json.dumps(man, separators=(',', ':'))); print(f'{len(buf):,} バイト')


if __name__ == '__main__':
    main()
