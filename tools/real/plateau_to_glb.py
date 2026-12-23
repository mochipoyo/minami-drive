#!/usr/bin/env python3
"""PLATEAU の CityGML から、西新宿 REAL の区間の建物を切り出して GLB（glTF 2.0）にします。

準備:  pip install pillow            （ほかは Python 3 の標準機能だけ）
使い方（zip は展開しなくてよい）:
  python3 tools/real/plateau_to_glb.py 13104_shinjuku-ku_pref_2025_citygml_1_op.zip
  python3 tools/real/plateau_to_glb.py <zip> --dem --zone=-1000,-520,-150,440 --texel 0.14
  python3 tools/real/plateau_to_glb.py --selftest
できるもの（assets/real/plateau/）:
  manifest.json        建物の一覧（ID・位置・高さ・階数・建築年・用途・使った LOD・外観画像の有無・置き換える建物の番号）
  pack0.bin など       120m 角ごとの建物の GLB（位置・法線・UV・外観画像）を並べたもの。--no-pack なら b_<列>_<行>.glb のまま
  terrain.json         --dem を付けたとき：道路の中心線に沿った標高（道路の勾配を作るための資料）
ゲームは manifest.json があれば読み込み、同じ場所の仮の建物と差し替えます（real/plateau.js）。

残すもの: 建物の位置・形（LOD2/LOD3 の面）・面の向き（法線）・UV・外観画像（画素はそのまま切り出し。--texel より細かいときだけ縮小）
作らないもの: データにない窓・看板・色。外観画像のない面は「画像なし」と印を付け、ゲーム側で仮の外壁（推定）を貼ります。
座標: 緯度経度（EPSG:6697）→ 既存の地図と同じ式（x：東、y：上、z：南、m）。高さは建物ごとに底面を 0 にそろえ、元の標高は baseZ に残します。
"""
import argparse
import collections
import hashlib
import io
import json
import math
import os
import posixpath
import re
import struct
import sys
import tempfile
import xml.etree.ElementTree as ET
import zipfile

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import inspect_plateau as ins  # noqa: E402  原点・メッシュ番号・zip の読み方を共有する

ROOT = os.path.abspath(os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', '..'))
CELL = 120.0
KX = 111320.0 * math.cos(math.radians(ins.CENTER[1])); KZ = 110540.0
GML = '{http://www.opengis.net/gml}'
HREF = '{http://www.w3.org/1999/xlink}href'


def loc(t):
    return t.rsplit('}', 1)[-1]


def poslist(t):
    v = [float(q) for q in t.split()]
    return [((v[i + 1] - ins.CENTER[0]) * KX, v[i + 2], -(v[i] - ins.CENTER[1]) * KZ) for i in range(0, len(v) - 2, 3)]


# ---- 図形 ----
def normal(P):  # Newell の方法（反時計回りの面の向き）
    x = y = z = 0.0
    for i in range(len(P)):
        a, b = P[i], P[(i + 1) % len(P)]
        x += (a[1] - b[1]) * (a[2] + b[2]); y += (a[2] - b[2]) * (a[0] + b[0]); z += (a[0] - b[0]) * (a[1] + b[1])
    n = math.sqrt(x * x + y * y + z * z)
    return (x / n, y / n, z / n) if n > 1e-9 else None


def earcut(ext, holes):
    """外周と穴（2次元、番号つき [(x, y, 番号)]）を三角形に分ける。外周は反時計回り、穴は時計回りにそろえてつなぐ"""
    def area(p):
        return sum(p[i][0] * p[(i + 1) % len(p)][1] - p[(i + 1) % len(p)][0] * p[i][1] for i in range(len(p))) / 2

    def cr(a, b, c):
        return (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0])

    def cross(a, b, c, d):
        return cr(a, b, c) * cr(a, b, d) < -1e-12 and cr(c, d, a) * cr(c, d, b) < -1e-12
    flip = area(ext) < 0
    P = ext[::-1] if flip else list(ext)
    hs = [h if area(h) < 0 else h[::-1] for h in holes if len(h) > 2]
    for hi, h in sorted(enumerate(hs), key=lambda q: -max(p[0] for p in q[1])):
        k = max(range(len(h)), key=lambda i: h[i][0]); m = h[k]; best = None
        edges = [(P[i], P[(i + 1) % len(P)]) for i in range(len(P))] + [(g[i], g[(i + 1) % len(g)]) for g in hs for i in range(len(g))]
        for i, q in sorted(enumerate(P), key=lambda t: (t[1][0] - m[0]) ** 2 + (t[1][1] - m[1]) ** 2):
            if not any(cross(m, q, a, b) for a, b in edges):
                best = i; break
        if best is None:
            continue
        P = P[:best + 1] + h[k:] + h[:k + 1] + P[best:]
    out = []; idx = list(range(len(P))); guard = 0
    while len(idx) > 3 and guard < 4 * len(P) + 50:
        guard += 1; done = False
        for i in range(len(idx)):
            a, b, c = P[idx[i - 1]], P[idx[i]], P[idx[(i + 1) % len(idx)]]
            k = cr(a, b, c)
            if abs(k) < 1e-10:
                idx.pop(i); done = True; break
            if k < 0:
                continue
            bad = False
            for j in idx:
                q = P[j]
                if q[:2] in (a[:2], b[:2], c[:2]):
                    continue
                if cr(a, b, q) >= -1e-12 and cr(b, c, q) >= -1e-12 and cr(c, a, q) >= -1e-12:
                    bad = True; break
            if not bad:
                out.append((a[2], b[2], c[2])); idx.pop(i); done = True; break
        if not done:
            break
    if len(idx) == 3 and abs(cr(*(P[i] for i in idx))) > 1e-10:
        out.append(tuple(P[i][2] for i in idx))
    return [(a, c, b) for a, b, c in out] if flip else out


def triangulate(rings, n):
    ax = max(range(3), key=lambda i: abs(n[i])); s = 1 if n[ax] > 0 else -1
    u, v = ((1, 2), (2, 0), (0, 1))[ax]
    flat = [p for r in rings for p in r]; k = 0; R2 = []
    for r in rings:
        R2.append([(p[u], p[v] * s, k + i) for i, p in enumerate(r)]); k += len(r)
    # s<0 のとき v を反転しているので、向きは面の法線と一致する
    return flat, [t if s > 0 else t for t in earcut(R2[0], R2[1:])]


# ---- CityGML ----
def parse(f):
    """建物ごとに (要素, 外観画像の対応表) を返す。外観は建物の後ろ（ファイルの最後）にあるので、2段階で読む"""
    B, tex = [], {}
    for ev, el in ET.iterparse(f, events=('end',)):
        t = loc(el.tag)
        if t == 'Building':
            b = read_building(el)
            if b:
                B.append(b)
            el.clear()
        elif t == 'ParameterizedTexture':
            uri = next((c.text for c in el if loc(c.tag) == 'imageURI'), None)
            for tc in el.iter():
                if loc(tc.tag) == 'textureCoordinates' and tc.text:
                    v = [float(q) for q in tc.text.split()]
                    tex[(tc.get('ring') or '').lstrip('#')] = (uri, [(v[i], v[i + 1]) for i in range(0, len(v) - 1, 2)])
            el.clear()
    return B, tex


KIND = {'RoofSurface': 'roof', 'WallSurface': 'wall', 'GroundSurface': 'ground', 'OuterFloorSurface': 'roof', 'OuterCeilingSurface': 'wall', 'ClosureSurface': 'wall', 'Window': 'window', 'Door': 'door', 'BuildingInstallation': 'inst'}


def read_building(el):
    A = {'id': el.get(GML + 'id') or ''}; polys = collections.defaultdict(dict)
    def num(s):
        try:
            return float(s)
        except (TypeError, ValueError):
            return None
    for c in el.iter():
        t = loc(c.tag)
        if t in ('measuredHeight', 'yearOfConstruction', 'storeysAboveGround', 'usage') and t not in A and c.text:
            A[t] = c.text.strip()

    def walk(e, kind, lod):
        t = loc(e.tag); kind = KIND.get(t, kind); m = re.match(r'lod(\d)', t)
        if m:
            lod = int(m.group(1))
        if t == 'Polygon':
            rings = []
            for r in e.iter(GML + 'LinearRing'):
                pl = ' '.join(p.text for p in r if p.text and loc(p.tag) in ('posList', 'pos'))
                P = poslist(pl)
                if len(P) > 3:
                    rings.append((r.get(GML + 'id') or '', P))
            if rings and lod is not None:
                polys[lod][e.get(GML + 'id') or id(e)] = (kind, rings)
            return
        for c in e:
            walk(c, kind, lod)
    walk(el, None, None)
    if not polys:
        return None
    top = {k: v for k, v in polys.items() if k > 0} or polys  # LOD0 の外形は標高 0 で書かれていることがあるので、高さの基準には使わない
    pts = [p for d in top.values() for _, rings in d.values() for _, P in rings for p in P]
    A.update(polys=polys, cx=(min(p[0] for p in pts) + max(p[0] for p in pts)) / 2, cz=(min(p[2] for p in pts) + max(p[2] for p in pts)) / 2, base=min(p[1] for p in pts), h=num(A.get('measuredHeight')) or 0)
    return A


# ---- 外観画像をまとめ直す ----
class Atlas:
    def __init__(self, src, size, texel):
        self.src, self.size, self.texel = src, size, texel; self.pages = []; self.cache = {}; self.items = []; self.missing = set()

    def image(self, name):
        from PIL import Image
        if name not in self.cache:
            if len(self.cache) > 12:
                self.cache.pop(next(iter(self.cache)))
            try:
                self.cache[name] = Image.open(io.BytesIO(self.src.open(name).read())).convert('RGB')
            except KeyError:
                self.missing.add(name); self.cache[name] = None
        return self.cache[name]

    def add(self, name, uv, P):
        """面が使っている範囲と、貼る大きさを決める（貼るのは pack）。使えなければ None"""
        im = self.image(name)
        if im is None:
            return None
        ou, ov = math.floor(min(q[0] for q in uv) + 1e-6), math.floor(min(q[1] for q in uv) + 1e-6)
        uv = [(q[0] - ou, q[1] - ov) for q in uv]
        if max(max(q) for q in uv) > 1.001:  # 繰り返しの貼り方（範囲外）は切り出せない
            return None
        W, H = im.size; pad = 2
        x0 = max(0, int(min(q[0] for q in uv) * W) - 1); x1 = min(W, int(math.ceil(max(q[0] for q in uv) * W)) + 1)
        y0 = max(0, int((1 - max(q[1] for q in uv)) * H) - 1); y1 = min(H, int(math.ceil((1 - min(q[1] for q in uv)) * H)) + 1)
        w, h = max(1, x1 - x0), max(1, y1 - y0)
        ext = max(math.dist(P[i], P[i - 1]) for i in range(len(P))) or 1
        eu = max(math.hypot((uv[i][0] - uv[i - 1][0]) * W, (uv[i][1] - uv[i - 1][1]) * H) for i in range(len(P))) or 1
        k = min(1.0, (ext / self.texel) / eu, (self.size - 2 * pad) / w, (self.size - 2 * pad) / h)
        tw, th = max(2, round(w * k)), max(2, round(h * k))
        it = {'name': name, 'box': (x0, y0, x1, y1), 'tw': tw, 'th': th, 'uv': [((q[0] * W - x0) / w, ((1 - q[1]) * H - y0) / h) for q in uv]}
        self.items.append(it); return it

    def pack(self, log=print):
        """高さの順に棚へ詰める。最後のページは使った高さで切る（描画に使うメモリを減らす）"""
        from PIL import Image
        pad = 2; x = y = row = 0; pg = -1; use = []
        for it in sorted(self.items, key=lambda t: (-t['th'], -t['tw'])):
            w, h = it['tw'] + 2 * pad, it['th'] + 2 * pad
            if pg >= 0 and x + w > self.size:
                x = 0; y += row; row = 0
            if pg < 0 or y + h > self.size:
                pg += 1; x = y = row = 0; use.append([0, 0])
            it['at'] = (pg, x, y); x += w; row = max(row, h); use[pg] = [max(use[pg][0], x), max(use[pg][1], y + h)]
        up = lambda v: min(self.size, (v + 63) // 64 * 64); self.pages = [Image.new('RGB', (up(u[0]), up(u[1])), (128, 128, 128)) for u in use]
        for it in sorted(self.items, key=lambda t: t['name']):  # 同じ画像を続けて使い、読み直しを減らす
            p, x, y = it['at']; part = self.image(it['name']).crop(it['box'])
            if (it['tw'], it['th']) != part.size:
                part = part.resize((it['tw'], it['th']), Image.LANCZOS)
            P = self.pages[p]; P.paste(part.resize((it['tw'] + 2 * pad, it['th'] + 2 * pad), Image.NEAREST), (x, y)); P.paste(part, (x + pad, y + pad))
            it['page'] = p; it['out'] = [((x + pad + u * it['tw']) / P.width, (y + pad + v * it['th']) / P.height) for u, v in it['uv']]
        return self.pages


# ---- GLB ----
def write_glb(path, prims, pages, name):
    """prims: {材質の番号 or 'plain': {'p','n','u','w'}}。u は左上が原点（glTF の決まり）。w は外観画像のない壁の情報（壁の長さ・高さ・建物番号・種類）"""
    J = {'asset': {'version': '2.0', 'generator': 'minami-drive plateau_to_glb', 'copyright': '国土交通省 Project PLATEAU 3D都市モデル（新宿区）を加工して作成'}, 'scene': 0, 'scenes': [{'nodes': [0]}], 'nodes': [{'mesh': 0, 'name': name}], 'meshes': [{'primitives': []}], 'materials': [], 'accessors': [], 'bufferViews': [], 'buffers': []}
    buf = bytearray()

    def view(b, target=None):
        while len(buf) % 4:
            buf.append(0)
        v = {'buffer': 0, 'byteOffset': len(buf), 'byteLength': len(b)}
        if target:
            v['target'] = target
        buf.extend(b); J['bufferViews'].append(v); return len(J['bufferViews']) - 1

    def acc(a, n):
        o = {'bufferView': view(struct.pack(f'<{len(a)}f', *a), 34962), 'componentType': 5126, 'count': len(a) // n, 'type': f'VEC{n}'}
        if n == 3:
            o['min'] = [min(a[i::3]) for i in range(3)]; o['max'] = [max(a[i::3]) for i in range(3)]
        J['accessors'].append(o); return len(J['accessors']) - 1
    used = [k for k in prims if k != 'plain']
    if used:
        J['images'], J['textures'], J['samplers'] = [], [], [{'magFilter': 9729, 'minFilter': 9987, 'wrapS': 33071, 'wrapT': 33071}]
    for k, g in prims.items():
        at = {'POSITION': acc(g['p'], 3), 'NORMAL': acc(g['n'], 3), 'TEXCOORD_0': acc(g['u'], 2)}
        if k == 'plain':
            at['_WALL'] = acc(g['w'], 4); mat = {'name': 'plain', 'pbrMetallicRoughness': {'baseColorFactor': [0.6, 0.6, 0.58, 1], 'metallicFactor': 0, 'roughnessFactor': 0.8}}
        else:
            at['_WALL'] = acc(g['w'], 4); at['_MU'] = acc(g['m'], 2); b = io.BytesIO(); pages[k].save(b, 'JPEG', quality=86); J['images'].append({'bufferView': view(b.getvalue()), 'mimeType': 'image/jpeg'}); J['textures'].append({'source': len(J['images']) - 1, 'sampler': 0})
            mat = {'name': f'photo{k}', 'pbrMetallicRoughness': {'baseColorTexture': {'index': len(J['textures']) - 1}, 'metallicFactor': 0, 'roughnessFactor': 0.75}}
        J['materials'].append(mat); J['meshes'][0]['primitives'].append({'attributes': at, 'material': len(J['materials']) - 1})
    while len(buf) % 4:
        buf.append(0)
    J['buffers'].append({'byteLength': len(buf)}); js = json.dumps(J, ensure_ascii=False, separators=(',', ':')).encode(); js += b' ' * (-len(js) % 4)
    with open(path, 'wb') as f:
        f.write(struct.pack('<4sII', b'glTF', 2, 12 + 8 + len(js) + 8 + len(buf)) + struct.pack('<I4s', len(js), b'JSON') + js + struct.pack('<I4s', len(buf), b'BIN\0') + bytes(buf))


def inside(poly, x, z):
    c = False
    for i in range(len(poly)):
        a, b = poly[i - 1], poly[i]
        if (a[1] > z) != (b[1] > z) and x < (b[0] - a[0]) * (z - a[1]) / (b[1] - a[1]) + a[0]:
            c = not c
    return c


def convert(src, out, zone, want, texel, size, known, log=print, street=None, focus=None):
    names = [n for n in src.items if re.search(r'(^|/)bldg/[^/]+\.gml$', n)]
    lo, _ = ins.zone_info(); corners = [ins.to_lonlat(x, z) for x in (zone[0], (zone[0] + zone[2]) / 2, zone[2]) for z in (zone[1], (zone[1] + zone[3]) / 2, zone[3])]
    ms = {ins.mesh3(*c) for c in corners}; hit = [n for n in names if any(m in os.path.basename(n) for m in ms)]
    log(f'建物のファイル {len(names)} 個のうち、区間のメッシュ {sorted(ms)} に当たるもの {len(hit)} 個')
    if not hit:
        raise SystemExit('区間の建物ファイル（udx/bldg/<メッシュ番号>_bldg_….gml）が見つかりません')
    os.makedirs(out, exist_ok=True)
    for f in os.listdir(out):
        if re.fullmatch(r'b_-?\d+_-?\d+\.glb|manifest\.json', f):
            os.remove(os.path.join(out, f))
    cells = collections.defaultdict(list); man = {'version': 1, 'source': os.path.basename(src.path.rstrip('/')), 'crs': 'EPSG:6697 → 既存の地図と同じ局所座標（x東 y上 z南 m）', 'zone': list(zone), 'credit': '国土交通省 Project PLATEAU 3D都市モデル（新宿区）', 'cells': [], 'buildings': []}
    for n in hit:
        with src.open(n) as f:
            B, tex = parse(f)
        k = 0
        for b in B:
            if street:  # いちばん近い道路の高さを地面にする。建物の底がそれより低いとき（坂・掘り下げた広場）は、その分だけ地面の下に入る
                q = min(street, key=lambda t: (t[0] - b['cx']) ** 2 + (t[1] - b['cz']) ** 2); b['low'] = b['base']; b['base'] = max(b['base'], min(q[2], b['base'] + 9)); b['street'] = q[2]
            if zone[0] <= b['cx'] <= zone[2] and zone[1] <= b['cz'] <= zone[3]:
                cells[(math.floor(b['cx'] / CELL), math.floor(b['cz'] / CELL))].append((b, tex, posixpath.dirname(n))); k += 1
        log(f'  {n}: 建物 {len(B)} 棟 → 区間内 {k} 棟、外観画像つきの輪郭 {len(tex)}')
    lodc = collections.Counter(); tq = 0
    for (cx, cz), L in sorted(cells.items()):
        at = Atlas(src, size, texel); prims = {}; pend = []; ox, oz = (cx + .5) * CELL, (cz + .5) * CELL
        for b, tex, d in L:
            lod = max([q for q in b['polys'] if q <= want and any(v[0] != 'ground' for v in b['polys'][q].values())] or [min(b['polys'])]); bi = len(man['buildings']); H = max(p[1] for _, r in b['polys'][lod].values() for _, P in r for p in P) - b['base']; ntex = nall = area = 0
            if lod == 0:
                lodc['0（形なし：使わない）'] += 1; continue
            for kind, rings in b['polys'][lod].values():
                R = [r[1][:-1] if math.dist(r[1][0], r[1][-1]) < 1e-6 else r[1] for r in rings]; nn = normal(R[0])
                if not nn or kind == 'ground':
                    continue
                k2 = kind or ('roof' if nn[1] > .7 else 'ground' if nn[1] < -.7 else 'wall')
                if k2 == 'ground':
                    continue
                flat, tris = triangulate(R, nn)
                if not tris:
                    continue
                nall += 1; ta = sum(abs((flat[t[1]][0] - flat[t[0]][0]) * (flat[t[2]][2] - flat[t[0]][2]) - (flat[t[1]][2] - flat[t[0]][2]) * (flat[t[2]][0] - flat[t[0]][0])) / 2 for t in tris) if nn[1] > .5 else 0; area += ta
                # 壁に沿った長さと、地面からの高さ（m）：1〜2階を補う外壁と、画像のない壁に使う
                tx, tz = nn[2], -nn[0]; l = math.hypot(tx, tz) or 1; sx = [(p[0] * tx + p[2] * tz) / l for p in flat]; s0 = min(sx); ln = max(sx) - s0; mu = [(a - s0, p[1] - b['base']) for a, p in zip(sx, flat)]
                T = [tex.get(r[0]) for r in rings]; key = 'plain'; uv = None
                if all(T) and T[0][0] and all(len(t[1]) >= len(q) for t, q in zip(T, R)):
                    dist = 0 if not focus else max(0, focus[0] - b['cx'], b['cx'] - focus[2], focus[1] - b['cz'], b['cz'] - focus[3]); at.texel = (texel if dist <= 0 else texel * (2 + min(3, dist / 80))) * (3 if nn[1] > .7 else 1)  # 屋根は道路から見えないので粗く
                    q = at.add(posixpath.normpath(posixpath.join(d, T[0][0])), [c for t, r in zip(T, R) for c in t[1][:len(r)]], flat)
                    if q:
                        ntex += 1; pend.append((q, flat, tris, nn, b, mu, (ln, H, bi, 1.0 if nn[1] > .5 else 0.0))); tq += len(tris); continue
                g = prims.setdefault(key, {'p': [], 'n': [], 'u': [], 'w': []})
                uv = mu
                for t in tris:
                    for i in t:
                        p = flat[i]; g['p'] += (p[0] - ox, p[1] - b['base'], p[2] - oz); g['n'] += nn; g['u'] += uv[i]
                        if key == 'plain':
                            g['w'] += (ln, H, bi, 1.0 if nn[1] > .5 else 0.0)
                tq += len(tris)
            rep = [i for i, q in enumerate(known) if inside(q['p'], b['cx'], b['cz']) or inside([(p[0], p[2]) for p in max((r[0][1] for _, r in b['polys'][lod].values()), key=len)], sum(p[0] for p in q['p']) / len(q['p']), sum(p[1] for p in q['p']) / len(q['p']))]
            lodc[lod] += 1; man['buildings'].append({'id': b['id'], 'x': round(b['cx'], 2), 'z': round(b['cz'], 2), 'h': round(H, 2), 'measuredHeight': b['h'], 'baseZ': round(b['base'], 2), 'lowZ': round(b.get('low', b['base']), 2), 'streetZ': b.get('street'), 'usage': b.get('usage'), 'year': b.get('yearOfConstruction'), 'storeys': b.get('storeysAboveGround'), 'lod': lod, 'area': round(area, 1), 'faces': nall, 'textured': ntex, 'replaces': rep})
        at.pack()
        for q, flat, tris, nn, b, mu, wl in pend:
            g = prims.setdefault(q['page'], {'p': [], 'n': [], 'u': [], 'w': [], 'm': []})
            for t in tris:
                for i in t:
                    p = flat[i]; g['p'] += (p[0] - ox, p[1] - b['base'], p[2] - oz); g['n'] += nn; g['u'] += q['out'][i]; g['w'] += wl; g['m'] += mu[i]
        if prims:
            fn = f'b_{cx}_{cz}.glb'; write_glb(os.path.join(out, fn), prims, at.pages, fn[:-4]); man['cells'].append({'file': fn, 'x': ox, 'z': oz, 'bytes': os.path.getsize(os.path.join(out, fn)), 'pages': len(at.pages), 'megapixels': round(sum(p.width * p.height for p in at.pages) / 1e6, 2)})
        if at.missing:
            log(f'  画像が見つからない: {len(at.missing)} 個（例 {sorted(at.missing)[0]}）')
    man['summary'] = {'buildings': len(man['buildings']), 'lod': {str(k): v for k, v in lodc.items()}, 'withTexture': sum(1 for b in man['buildings'] if b['textured']), 'triangles': tq, 'bytes': sum(c['bytes'] for c in man['cells']), 'megapixels': round(sum(c['megapixels'] for c in man['cells']), 1)}
    with open(os.path.join(out, 'manifest.json'), 'w', encoding='utf-8') as f:
        json.dump(man, f, ensure_ascii=False, indent=1)
    log('結果:', json.dumps(man['summary'], ensure_ascii=False)); return man


class Dem:
    """dem（TIN）の三角形を、使う範囲だけ読む。ファイルが約1GBあるので、XML としてではなく少しずつ文字列で探す"""
    def __init__(self, src, box, log=print):
        self.g = collections.defaultdict(list); n = 0; lo = [ins.to_lonlat(x, z) for x in (box[0], box[2]) for z in (box[1], box[3])]; lon0, lon1 = min(q[0] for q in lo), max(q[0] for q in lo); lat0, lat1 = min(q[1] for q in lo), max(q[1] for q in lo)
        ms = {ins.mesh3(*q)[:6] for q in lo}; self.names = [f for f in src.items if re.search(r'(^|/)dem/[^/]+\.gml$', f) and any(m in os.path.basename(f) for m in ms)]; pat = re.compile(rb'<gml:posList[^>]*>([^<]+)</gml:posList>')
        for f in self.names:
            with src.open(f) as h:
                rest = b''
                while True:
                    b = h.read(1 << 23)
                    if not b:
                        break
                    b = rest + b; end = 0
                    for m in pat.finditer(b):
                        end = m.end(); t = m.group(1).split(None, 2)
                        if lat0 <= float(t[0]) <= lat1 and lon0 <= float(t[1]) <= lon1:
                            P = poslist(m.group(1).decode())[:3]
                            if len(P) == 3:
                                n += 1
                                for i in range(int(min(p[0] for p in P) // 10), int(max(p[0] for p in P) // 10) + 1):
                                    for j in range(int(min(p[2] for p in P) // 10), int(max(p[2] for p in P) // 10) + 1):
                                        self.g[(i, j)].append(P)
                    rest = b[max(end, len(b) - 4096):]
        log(f'地形: dem {len(self.names)} ファイル、区間の三角形 {n} 個')

    def at(self, x, z):
        for a, b, c in self.g.get((int(x // 10), int(z // 10)), []):
            d = (b[2] - c[2]) * (a[0] - c[0]) + (c[0] - b[0]) * (a[2] - c[2])
            if abs(d) > 1e-9:
                u = ((b[2] - c[2]) * (x - c[0]) + (c[0] - b[0]) * (z - c[2])) / d; v = ((c[2] - a[2]) * (x - c[0]) + (a[0] - c[0]) * (z - c[2])) / d
                if u >= -1e-6 and v >= -1e-6 and u + v <= 1 + 1e-6:
                    return round(u * a[1] + v * b[1] + (1 - u - v) * c[1], 2)
        return None


def pack(out, limit=20 << 20):
    """b_*.glb を20MBごとのファイル（pack*.bin）にまとめる。読み込みの回数が減る。中身は GLB をそのまま並べたもの"""
    f = os.path.join(out, 'manifest.json'); man = json.load(open(f, encoding='utf-8')); bufs = [bytearray()]; h = hashlib.sha1()
    for old in os.listdir(out):
        if re.fullmatch(r'pack\d+\.bin', old):
            os.remove(os.path.join(out, old))
    for c in man['cells']:
        p = os.path.join(out, c['file']); b = open(p, 'rb').read(); h.update(b)
        if bufs[-1] and len(bufs[-1]) + len(b) > limit:
            bufs.append(bytearray())
        c.update(pack=f'pack{len(bufs) - 1}.bin', at=len(bufs[-1]), bytes=len(b)); bufs[-1] += b + b'\0' * (-len(b) % 4); os.remove(p)
    for i, b in enumerate(bufs):
        with open(os.path.join(out, f'pack{i}.bin'), 'wb') as g:
            g.write(b)
    man['build'] = h.hexdigest()[:8]
    with open(f, 'w', encoding='utf-8') as g:
        json.dump(man, g, ensure_ascii=False, separators=(',', ':'))
    return len(bufs)


def terrain(dem, out, data, box, log=print):
    """道路の中心線に沿った標高を 5m ごとに読み取る。返り値：(x, z, 標高) の一覧（立体交差の橋は、下の地面の高さになる点に注意）"""
    R, pts = {}, []
    for r in data.get('roads', []):
        p = r['path']; s = 0; o = []
        if not any(box[0] < q[0] < box[2] and box[1] < q[1] < box[3] for q in p):
            continue
        for a, b in zip(p, p[1:]):
            L = math.dist(a, b); k = max(1, math.ceil(L / 5))
            for i in range(k):
                x, z = a[0] + (b[0] - a[0]) * i / k, a[1] + (b[1] - a[1]) * i / k; h = dem.at(x, z); o.append([round(s + L * i / k, 1), h])
                if h is not None:
                    pts.append((x, z, h, r.get('name', '')))
            s += L
        R[r['id']] = {'name': r.get('name', ''), 'z': o}
    with open(os.path.join(out, 'terrain.json'), 'w', encoding='utf-8') as f:
        json.dump({'version': 1, 'unit': '標高 m', 'roads': R}, f, ensure_ascii=False)
    log(f'道路 {len(R)} 本の標高を書き出しました'); return pts


def sample_city(d, at=(-560.0, 20.0)):
    """動作確認用の小さな CityGML（実在の建物ではない）。1棟目：外観画像つき LOD2・中庭のある屋根、2棟目：画像なし LOD2、3棟目：LOD1"""
    from PIL import Image, ImageDraw
    m = ins.mesh3(*ins.to_lonlat(*at)); base = os.path.join(d, 'udx', 'bldg'); ap = f'{m}_bldg_6697_appearance'; os.makedirs(os.path.join(base, ap)); im = Image.new('RGB', (512, 512), (150, 120, 96)); dr = ImageDraw.Draw(im)
    for i in range(8):
        for j in range(8):
            dr.rectangle([i * 64 + 14, j * 64 + 12, i * 64 + 50, j * 64 + 46], fill=(40 + i * 8, 60, 80 + j * 6))
    dr.rectangle([0, 0, 511, 10], fill=(220, 40, 30)); im.save(os.path.join(base, ap, 'w.jpg'), quality=95)
    ll = lambda P: ' '.join(f'{ins.CENTER[1] - z / KZ:.10f} {ins.CENTER[0] + x / KX:.10f} {y + 37:.3f}' for x, y, z in P)
    B, T = [], []; ids = [0]

    def poly(rings, uv=None):
        ids[0] += 1; k = ids[0]; s = ''
        for i, r in enumerate(rings):
            rid = f'r{k}_{i}'; s += f'<gml:{"exterior" if i == 0 else "interior"}><gml:LinearRing gml:id="{rid}"><gml:posList>{ll(r + [r[0]])}</gml:posList></gml:LinearRing></gml:{"exterior" if i == 0 else "interior"}>'
            if uv:
                T.append(f'<app:target uri="#p{k}"><app:TexCoordList><app:textureCoordinates ring="#{rid}">' + ' '.join(f'{a} {b}' for a, b in uv[i] + [uv[i][0]]) + '</app:textureCoordinates></app:TexCoordList></app:target>')
        return f'<gml:surfaceMember><gml:Polygon gml:id="p{k}">{s}</gml:Polygon></gml:surfaceMember>'

    def block(x, z, w, dd, h, name, tex, lod, hole=False):
        Q = [(x, z), (x, z + dd), (x + w, z + dd), (x + w, z)]; W = ''  # 上から見て反時計回り（z は南）
        for i in range(4):
            a, b = Q[i], Q[(i + 1) % 4]; W += f'<bldg:boundedBy><bldg:WallSurface><bldg:lod{lod}MultiSurface><gml:MultiSurface>' + poly([[(a[0], 0, a[1]), (b[0], 0, b[1]), (b[0], h, b[1]), (a[0], h, a[1])]], [[(0, 0), (1, 0), (1, 1), (0, 1)]] if tex else None) + f'</gml:MultiSurface></bldg:lod{lod}MultiSurface></bldg:WallSurface></bldg:boundedBy>'
        rr = [[(q[0], h, q[1]) for q in Q]] + ([[(x + w * .3, h, z + dd * .3), (x + w * .7, h, z + dd * .3), (x + w * .7, h, z + dd * .7), (x + w * .3, h, z + dd * .7)]] if hole else [])
        W += f'<bldg:boundedBy><bldg:RoofSurface><bldg:lod{lod}MultiSurface><gml:MultiSurface>' + poly(rr) + f'</gml:MultiSurface></bldg:lod{lod}MultiSurface></bldg:RoofSurface></bldg:boundedBy>'
        B.append(f'<core:cityObjectMember><bldg:Building gml:id="{name}"><bldg:usage>401</bldg:usage><bldg:yearOfConstruction>1974</bldg:yearOfConstruction><bldg:measuredHeight uom="m">{h}</bldg:measuredHeight><bldg:storeysAboveGround>{int(h / 4)}</bldg:storeysAboveGround>{W}</bldg:Building></core:cityObjectMember>')
    block(at[0], at[1], 24, 16, 32, 'test-photo', True, 2, True); block(at[0] + 34, at[1], 20, 16, 24, 'test-plain', False, 2)
    x, z = at[0] + 64, at[1]; S = [[(x, 0, z), (x, 0, z + 10), (x + 10, 0, z + 10), (x + 10, 0, z)], [(x, 9, z), (x, 9, z + 10), (x + 10, 9, z + 10), (x + 10, 9, z)]] + [[(a[0], 0, a[1]), (b[0], 0, b[1]), (b[0], 9, b[1]), (a[0], 9, a[1])] for a, b in (((x, z), (x, z + 10)), ((x, z + 10), (x + 10, z + 10)), ((x + 10, z + 10), (x + 10, z)), ((x + 10, z), (x, z)))]
    S[0] = S[0][::-1]
    B.append('<core:cityObjectMember><bldg:Building gml:id="test-lod1"><bldg:measuredHeight uom="m">9</bldg:measuredHeight><bldg:lod1Solid><gml:Solid><gml:exterior><gml:CompositeSurface>' + ''.join(poly([s]) for s in S) + '</gml:CompositeSurface></gml:exterior></gml:Solid></bldg:lod1Solid></bldg:Building></core:cityObjectMember>')
    xml = '<?xml version="1.0" encoding="UTF-8"?><core:CityModel xmlns:core="http://www.opengis.net/citygml/2.0" xmlns:bldg="http://www.opengis.net/citygml/building/2.0" xmlns:app="http://www.opengis.net/citygml/appearance/2.0" xmlns:gml="http://www.opengis.net/gml" xmlns:xlink="http://www.w3.org/1999/xlink">' + ''.join(B) + f'<app:appearanceMember><app:Appearance><app:theme>rgbTexture</app:theme><app:surfaceDataMember><app:ParameterizedTexture><app:imageURI>{ap}/w.jpg</app:imageURI><app:mimeType>image/jpg</app:mimeType>' + ''.join(T) + '</app:ParameterizedTexture></app:surfaceDataMember></app:Appearance></app:appearanceMember></core:CityModel>'
    with open(os.path.join(base, f'{m}_bldg_6697_op.gml'), 'w', encoding='utf-8') as f:
        f.write(xml)


def read_glb(path):
    b = open(path, 'rb').read(); n = struct.unpack('<I', b[12:16])[0]; J = json.loads(b[20:20 + n]); bi = b[28 + n:]

    def acc(i):
        a = J['accessors'][i]; v = J['bufferViews'][a['bufferView']]; k = int(a['type'][3]); q = struct.unpack_from(f"<{a['count'] * k}f", bi, v['byteOffset']); return [q[j:j + k] for j in range(0, len(q), k)]
    return J, acc, bi


def selftest():
    from PIL import Image
    ok = True

    def chk(name, c, info=''):
        nonlocal ok; ok = ok and bool(c); print('OK ' if c else 'NG ', name, info)
    with tempfile.TemporaryDirectory() as d:
        s = os.path.join(d, 'gml'); os.makedirs(s); sample_city(s); z = os.path.join(d, 't.zip')
        with zipfile.ZipFile(z, 'w') as zz:
            for r, _, fs in os.walk(s):
                for f in fs:
                    zz.write(os.path.join(r, f), 'top/' + os.path.relpath(os.path.join(r, f), s))
        out = os.path.join(d, 'out'); known = [{'p': [(-562, 18), (-562, 38), (-534, 38), (-534, 18)]}, {'p': [(0, 0), (0, 9), (9, 9), (9, 0)]}]
        M = convert(ins.Source(z), out, ins.ZONE, 3, .05, 1024, known, log=lambda *a: None); by = {b['id']: b for b in M['buildings']}
        chk('3棟を変換', set(by) == {'test-photo', 'test-plain', 'test-lod1'}); chk('LOD の選び方', (by['test-photo']['lod'], by['test-lod1']['lod']) == (2, 1)); chk('外観画像の有無', (by['test-photo']['textured'], by['test-plain']['textured']) == (4, 0))
        chk('位置（誤差 1cm 以内）', abs(by['test-photo']['x'] + 548) < .011 and abs(by['test-photo']['z'] - 28) < .011, (by['test-photo']['x'], by['test-photo']['z'])); chk('標高と属性', by['test-photo']['baseZ'] == 37 and by['test-photo']['year'] == '1974'); chk('置き換える建物の番号', by['test-photo']['replaces'] == [0] and by['test-plain']['replaces'] == [])
        area = 0; bad = 0; col = None; hs = set()
        for c in M['cells']:
            J, acc, bi = read_glb(os.path.join(out, c['file']))
            for pr in J['meshes'][0]['primitives']:
                P, N, UV = (acc(pr['attributes'][k]) for k in ('POSITION', 'NORMAL', 'TEXCOORD_0')); mt = J['materials'][pr['material']]
                for i in range(0, len(P), 3):
                    a, b, q = P[i:i + 3]; u = [b[k] - a[k] for k in range(3)]; v = [q[k] - a[k] for k in range(3)]; x = (u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]); bad += sum(x[k] * N[i][k] for k in range(3)) <= 0
                    if N[i][1] > .9:
                        area += math.hypot(*x) / 2
                    hs.add(round(max(a[1], b[1], q[1])))
                    m = (a[0] + c['x'] + b[0] + c['x'] + q[0] + c['x']) / 3
                if mt['name'].startswith('photo'):
                    im = J['images'][J['textures'][mt['pbrMetallicRoughness']['baseColorTexture']['index']]['source']]; v = J['bufferViews'][im['bufferView']]; I = Image.open(io.BytesIO(bi[v['byteOffset']:v['byteOffset'] + v['byteLength']])); t = max(range(len(P)), key=lambda k: P[k][1]); w = min(range(len(P)), key=lambda k: P[k][1])
                    px = lambda k, dy: I.getpixel((int(UV[k][0] * I.width) + (3 if UV[k][0] * I.width % I.width < I.width / 2 else -3), int(UV[k][1] * I.height) + dy)); col = (px(t, 2), px(w, -2))
        chk('面の向き（頂点の回り方と法線が一致）', bad == 0, bad); chk('屋根の面積（中庭を除く）', abs(area - (24 * 16 * (1 - .16) + 320 + 100)) < .5, round(area, 2)); chk('底面が 0m・高さ', hs >= {32, 24, 9}); chk('画像の上下（上端の赤い帯が壁の上に来る）', col and col[0][0] > 170 and col[0][1] < 90 and col[1][0] < 175, col)
    return ok


def main():
    ap = argparse.ArgumentParser(description='PLATEAU CityGML → GLB（西新宿 REAL）'); ap.add_argument('source', nargs='?'); ap.add_argument('--out', default=os.path.join(ROOT, 'assets', 'real', 'plateau')); ap.add_argument('--zone', default='-1000,-520,-150,440', help='x0,z0,x1,z1（m）。負の値で始まるので --zone=-1000,… と書く'); ap.add_argument('--lod', type=int, default=3, help='使う LOD の上限'); ap.add_argument('--texel', type=float, default=.14, help='外観画像の細かさの上限（m/画素）'); ap.add_argument('--atlas', type=int, default=2048); ap.add_argument('--dem', action='store_true', help='道路の標高も取り出す'); ap.add_argument('--no-pack', action='store_true', help='b_*.glb のまま残す'); ap.add_argument('--sample', metavar='DIR', help='動作確認用の CityGML を作る'); ap.add_argument('--selftest', action='store_true'); a = ap.parse_args()
    if a.selftest:
        sys.exit(0 if selftest() else 1)
    if a.sample:
        os.makedirs(a.sample, exist_ok=True); sample_city(a.sample); print('作りました:', a.sample); return
    if not a.source or not os.path.exists(a.source):
        ap.error('CityGML の zip（または展開したフォルダ）を指定してください。入手先は docs/real/07_建物・道路・街並み.md')
    data = json.load(open(os.path.join(ROOT, 'assets', 'maps', 'shinjuku.json'), encoding='utf-8')); src = ins.Source(a.source); zone = tuple(float(v) for v in a.zone.split(',')); street = None
    os.makedirs(a.out, exist_ok=True)
    if a.dem:
        box = (zone[0] - 80, zone[1] - 80, zone[2] + 80, zone[3] + 80); street = terrain(Dem(src, box), a.out, data, box)
        street = [q for q in street if q[3] not in ('議事堂通り', '都庁通り')]  # 橋の区間は地面と路面の高さが違うので、基準に使わない
    convert(src, a.out, zone, a.lod, a.texel, a.atlas, data['buildings'], street=street, focus=ins.ZONE)
    print(f'{pack(a.out)} 個のファイル（pack*.bin）にまとめました') if not a.no_pack else None
    print(f'できました: {a.out}\n次: python3 build_real.py → ローカルサーバーで real.html を開く')


if __name__ == '__main__':
    main()
