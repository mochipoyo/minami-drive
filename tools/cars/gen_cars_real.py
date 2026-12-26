#!/usr/bin/env python3
"""リアル日本ドライブ（real.html）専用の車の3Dモデルを作る。もとのゲームの assets/cars/ と gen_cars.py は変えない。

使い方:  python3 tools/cars/gen_cars_real.py [出力フォルダ] [車種,車種,...]   圧縮まで行うときは tools/cars/build_real.sh

gen_cars.py との違い（窓と屋根・柱のすき間をなくす）
  gen_cars.py は、窓を抜いた車体と窓ガラスを先に2つに分け、別々に丸め（サブディビジョン）をかけている。
  丸めは開いたふちを内側へ縮めるので、車体の窓枠は外へ、ガラスは内へ離れ、間に穴ができる。
  ここでは車体とガラスを1つの閉じた形のまま丸めてから、最後に分ける。境目の頂点が両方で同じ位置になる。
寸法・灯火の名前・LOD（_0 近く用、_1 遠く用）は gen_cars.py と同じ。
"""
import math
import sys

import bpy

import gen_cars as G

C = G.COL
PAINT, GLASS = 0, 1


def shell(name, st, cabin, pillars, front_glass=None, shield=None):
    """車体とガラスを、材質の番号だけで区別した1つの閉じた形にする（断面の並びは gen_cars.loft と同じ）"""
    st = list(st)
    for a, b in pillars:
        G.insert_station(st, a); G.insert_station(st, b)
    rings = [[(x, y, z) for x, z in G.section(s)] for y, s in st]
    n = len(rings[0]); verts = [v for r in rings for v in r]; faces, mat = [], []
    for k in range(len(rings) - 1):
        y0, y1 = st[k][0], st[k + 1][0]
        for i in range(n):
            j = (i + 1) % n
            g = cabin is not None and i in (4, n - 5) and y0 >= cabin[0] - 1e-6 and y1 <= cabin[1] + 1e-6 and not any(a - 1e-6 <= y0 and y1 <= b + 1e-6 for a, b in pillars)
            g = g or (shield is not None and i in (5, 6) and y0 >= shield[0] - 1e-6 and y1 <= shield[1] + 1e-6)  # 前の窓
            faces.append((k * n + i, k * n + j, (k + 1) * n + j, (k + 1) * n + i)); mat.append(GLASS if g else PAINT)
    base = (len(rings) - 1) * n
    faces.append(tuple(range(n - 1, -1, -1))); mat.append(PAINT)
    if front_glass is None:
        faces.append(tuple(base + i for i in range(n))); mat.append(PAINT)
    else:
        k = front_glass
        faces.append(tuple(base + i for i in range(k, n - k + 1))); mat.append(GLASS)
        faces.append(tuple([base + i for i in range(0, k + 1)] + [base + i for i in range(n - k, n)])); mat.append(PAINT)
    ob = G.new_obj(name, verts, faces)
    for m in ('paint', 'glass'):
        ob.data.materials.append(bpy.data.materials.get(m) or bpy.data.materials.new(m))
    for p, m in zip(ob.data.polygons, mat):
        p.material_index = m
    select(ob); bpy.ops.object.mode_set(mode='EDIT'); bpy.ops.mesh.select_all(action='SELECT'); bpy.ops.mesh.remove_doubles(threshold=0.0005)
    bpy.ops.mesh.normals_make_consistent(inside=False); bpy.ops.object.mode_set(mode='OBJECT')
    # 窓の輪郭に折り目をつける：丸めても窓の形が崩れない
    side = {}
    for p in ob.data.polygons:
        for e in p.edge_keys:
            side.setdefault(e, set()).add(p.material_index)
    att = ob.data.attributes.new('crease_edge', 'FLOAT', 'EDGE')
    for e in ob.data.edges:
        if len(side.get(e.key, ())) == 2:
            att.data[e.index].value = 1.0
    # 窓の角（柱とベルトライン・屋根の交わる所）は動かさない：柱の根元が広がらないようにする
    cnt = {}
    for e in ob.data.edges:
        if len(side.get(e.key, ())) == 2:
            for v in e.vertices:
                cnt.setdefault(v, []).append(e)
    cv = ob.data.attributes.new('crease_vert', 'FLOAT', 'POINT')
    for v, es in cnt.items():
        if len(es) == 2:
            o = ob.data.vertices[v].co; d = [(ob.data.vertices[e.vertices[0] if e.vertices[1] == v else e.vertices[1]].co - o).normalized() for e in es]
            if d[0].dot(d[1]) > -0.8:
                cv.data[v].value = 1.0
    return ob


def select(ob):
    bpy.ops.object.select_all(action='DESELECT'); ob.select_set(True); bpy.context.view_layer.objects.active = ob


def split(ob):
    """丸め終わった形を、塗装とガラスに分ける。境目の頂点は同じ位置のまま"""
    out = []
    for keep in (PAINT, GLASS):
        me = ob.data; used, vs, fs, sm = {}, [], [], []
        for p in me.polygons:
            if (p.material_index == GLASS) != (keep == GLASS):
                continue
            f = []
            for v in p.vertices:
                if v not in used:
                    used[v] = len(vs); vs.append(tuple(me.vertices[v].co))
                f.append(used[v])
            fs.append(f)
        out.append(G.new_obj('body' if keep == PAINT else 'glass', vs, fs, C['white'] if keep == PAINT else C['glass']) if fs else None)
    bpy.data.objects.remove(ob, do_unlink=True)
    return out


def build_car(kind, lod):
    d = G.DIMS[kind]; L, W, H = d['L'], d['W'], d['H']; hw = W / 2
    st, cabin = G.car_stations(kind, L, W, H); wb, tr = G.wheel_geo(kind, L, W)
    cy0, cy1 = cabin; cl = cy1 - cy0
    pillars = [(cy0 + cl * 0.50 - 0.045, cy0 + cl * 0.50 + 0.045)]
    pillars.append((cy0, cy0 + (0.22 if kind in ('sedan', 'police', 'taxi') else 0.17)))  # いちばん後ろの柱。背面の角まで窓にしない
    belt = st[3][1]['zbelt']; zb = st[1][1]['zb']; roof = st[4][1]['zr']
    ob = shell('shell', st, cabin, pillars, shield=(st[4][0], st[5][0]) if kind == 'amb' else None)  # ほかの車種の前後の窓は、描画側（real/actors.js の WIN）が描く
    G.smooth(ob)
    bev = ob.modifiers.new('bev', 'BEVEL'); bev.width = 0.025; bev.segments = 2; bev.limit_method = 'ANGLE'; bev.angle_limit = math.radians(40)
    if lod == 0:
        sub = ob.modifiers.new('sub', 'SUBSURF'); sub.levels = 1; sub.render_levels = 1
    G.apply_mods(ob)
    for sx in (-1, 1):
        for sy in (-1, 1):
            cut = G.cylinder_x('cut', sx * (hw - 0.05), sy * (L / 2 - wb), tr, tr + 0.07, 0.42, 20)
            cut.data.materials.append(bpy.data.materials['paint'])
            m = ob.modifiers.new('cut', 'BOOLEAN'); m.operation = 'DIFFERENCE'; m.object = cut; m.solver = 'EXACT'
            G.apply_mods(ob); bpy.data.objects.remove(cut, do_unlink=True)
    body, glass = split(ob); G.smooth(body, 42); G.smooth(glass, 42)
    # ここから下は gen_cars.build_car と同じ部品
    dt = [G.box('arch', sx * (hw - 0.30), sy * (L / 2 - wb), (zb + 0.05 + tr + 0.12) / 2, 0.30, (tr + 0.08) * 2, tr + 0.12 - zb - 0.05, C['dark']) for sx in (-1, 1) for sy in (-1, 1)]
    dt += G.build_wheels(kind, L, W, lod)
    dt += [G.box('floor', 0, 0, zb - 0.02, W - 0.3, L - 0.8, 0.06, C['dark']), G.box('bumperF', 0, L / 2 - 0.04, zb + 0.16, W - 0.08, 0.1, 0.2, C['dark']), G.box('bumperR', 0, -L / 2 + 0.04, zb + 0.16, W - 0.08, 0.1, 0.2, C['dark']),
           G.box('grille', 0, L / 2 + 0.005, belt - 0.2, W * 0.44, 0.02, 0.14, C['dark'])]
    pc = C['plateY'] if kind == 'kei' else C['plateG'] if kind == 'taxi' else C['plateW']
    dt += [G.box('plateF', 0, L / 2 + 0.012, zb + 0.3, 0.33, 0.012, 0.165, pc), G.box('plateR', 0, -L / 2 - 0.012, zb + 0.36, 0.33, 0.012, 0.165, pc)]
    for sx in (-1, 1):
        for yy in ([cy0 + cl * 0.30, cy0 + cl * 0.72] if kind in ('sedan', 'police', 'taxi', 'van', 'suv', 'amb') else [cy0 + cl * 0.62]):
            dt.append(G.box('handle', sx * (hw - 0.005), yy, belt - 0.12, 0.02, 0.13, 0.03, C['dark']))
        dt.append(G.box('stalk', sx * (hw + 0.03), cy1 - 0.12, belt + 0.06, 0.07, 0.05, 0.03, C['dark']))
    mirrors = [G.box('mirror', sx * (hw + 0.09), cy1 - 0.12, belt + 0.1, 0.11, 0.17, 0.1, C['white']) for sx in (-1, 1)]
    if kind == 'taxi':
        dt += [G.box('taxiLamp', 0, -0.15, H + 0.12, 0.42, 0.2, 0.2, C['taxiLamp']), G.box('taxiBase', 0, -0.15, H + 0.015, 0.5, 0.28, 0.03, C['dark'])]
    if kind == 'police':
        dt += [G.box('barBase', 0, -0.2, H + 0.04, 0.9, 0.26, 0.08, C['bar']), G.box('blackLower', 0, 0, zb + 0.26, W + 0.004, L * 0.55, 0.42, C['dark'])]
    if kind == 'amb':
        dt.append(G.box('band', 0, 0, belt - 0.05, W + 0.006, L - 0.3, 0.16, C['red']))
    lt, hy, ty = [], belt - 0.1, belt - 0.06; w = C['white']
    for sx in (-1, 1):
        t = 'light_turn' + ('L' if sx < 0 else 'R')
        lt += [G.box('light_head', sx * (hw - 0.26), L / 2 + 0.006, hy, 0.34, 0.03, 0.13, w), G.box('light_tail', sx * (hw - 0.22), -L / 2 - 0.006, ty, 0.3, 0.03, 0.14, w),
               G.box(t, sx * (hw - 0.06), L / 2 + 0.004, hy, 0.09, 0.03, 0.1, w), G.box(t, sx * (hw - 0.05), -L / 2 - 0.004, ty, 0.09, 0.03, 0.12, w),
               G.box(t, sx * (hw + 0.14), cy1 - 0.12, belt + 0.1, 0.02, 0.05, 0.05, w), G.box('light_rev', sx * (hw - 0.44), -L / 2 - 0.006, ty - 0.02, 0.12, 0.03, 0.07, w)]
    if kind in ('police', 'amb'):
        lt += [G.box('light_beacon', sx * 0.3, -0.2 if kind == 'police' else L / 2 - 1.95, H + (0.13 if kind == 'police' else 0.055), 0.38, 0.22, 0.12, w) for sx in (-1, 1)]
    body = G.join([body] + mirrors, 'body_%d' % lod); G.set_color(body, w)
    detail = G.join(dt + [glass], 'detail_%d' % lod)
    for i, o in enumerate(lt):
        o.name = o.name.split('.')[0] + '_%d_%d' % (lod, i)
    return body, detail, lt


def build_heavy(kind, lod):
    """トラック・バス：部品は gen_cars.build_truck のまま、運転台・客室の殻だけを「閉じたまま面取り → 分ける」に替える。
    前の作り方では、窓を抜いて開いた殻の面の向きがそろわず、バスの前後の角が裏向きになって透けていた"""
    keep, done = [], []

    def loft(name, st, cabin=None, pillars=(), front_glass=None):
        ob = shell(name, st, cabin, pillars, front_glass)
        bev = ob.modifiers.new('bev', 'BEVEL'); bev.width = 0.055; bev.segments = 2 if lod == 0 else 1; bev.limit_method = 'ANGLE'; bev.angle_limit = math.radians(50)
        old_apply(ob); body, glass = split(ob); G.smooth(glass, 42); keep.append(glass); done.append(body)
        return body, None

    def apply(ob):  # 分けたあとの車体に、もう一度面取りをかけない（境目がずれる）
        if ob in done:
            ob.modifiers.clear()
        else:
            old_apply(ob)
    old, old_apply = G.loft, G.apply_mods; G.loft, G.apply_mods = loft, apply
    try:
        body, detail, lights = G.build_truck(kind, lod)
    finally:
        G.loft, G.apply_mods = old, old_apply
    glass = [g for g in keep if g is not None]
    return body, G.join([detail] + glass, 'detail_%d' % lod), lights


G.build_car = lambda kind, lod: build_heavy(kind, lod) if kind in ('truck', 'big', 'bus') else build_car(kind, lod)
if __name__ == '__main__':
    if len(sys.argv) < 2:
        G.OUT = G.pathlib.Path('assets/real/cars')
    G.main()
