#!/usr/bin/env python3
"""PLATEAU の CityGML（zip または展開したフォルダ）に、西新宿の試験区間で何が入っているかを調べます。

使い方（標準機能だけで動きます。zip は展開しなくてよい。書き込むのは結果のファイルだけ）:
  python3 tools/real/inspect_plateau.py 13104_shinjuku-ku_pref_2025_citygml_1_op.zip
  python3 tools/real/inspect_plateau.py --selftest
結果: 画面の表と plateau_report.json（この JSON をチャットに添付してください）
調べること: 地物の種類ごとのファイル数・容量／区間の中の建物の LOD（0〜4）・テクスチャの有無／座標系（srsName）／地形（dem）の収録
"""
import argparse
import collections
import json
import math
import os
import re
import sys
import tempfile
import zipfile

CENTER = (139.7005, 35.6905)                 # tools/shinjuku/extract_area.py と同じ原点
ZONE = (-760.0, -360.0, -320.0, 260.0)       # x0, z0, x1, z1（x：東、z：南、m）


def to_lonlat(x, z):
    return CENTER[0] + x / (111320.0 * math.cos(math.radians(CENTER[1]))), CENTER[1] - z / 110540.0


def mesh3(lon, lat):
    p, u = int(lat * 1.5), int(lon) - 100
    a = lat * 1.5 - p; b = lon - int(lon)
    q, v = int(a * 8), int(b * 8)
    r, w = int((a * 8 - q) * 10), int((b * 8 - v) * 10)
    return f'{p:02d}{u:02d}{q}{v}{r}{w}'


def zone_info():
    lo0, la1 = to_lonlat(ZONE[0], ZONE[1]); lo1, la0 = to_lonlat(ZONE[2], ZONE[3])
    ms = sorted({mesh3(lo0 + (lo1 - lo0) * i / 8, la0 + (la1 - la0) * j / 8) for i in range(9) for j in range(9)})
    return (lo0, la0, lo1, la1), ms


class Source:
    def __init__(self, path):
        self.dir = os.path.isdir(path); self.path = path
        if self.dir:
            self.items = {}
            for d, _, fs in os.walk(path):
                for f in fs:
                    p = os.path.join(d, f); self.items[os.path.relpath(p, path).replace(os.sep, '/')] = os.path.getsize(p)
        else:
            self.z = zipfile.ZipFile(path); self.items = {i.filename: i.file_size for i in self.z.infolist() if not i.is_dir()}

    def open(self, name):
        return open(os.path.join(self.path, name), 'rb') if self.dir else self.z.open(name)


POS = re.compile(rb'<gml:posList[^>]*>([^<]+)')


def buildings(f):
    """bldg:Building をひとつずつ（全部をメモリに読み込まない）"""
    buf = b''; end = b'</bldg:Building>'
    while True:
        c = f.read(1 << 20)
        if not c:
            return
        buf += c
        while True:
            e = buf.find(end)
            if e < 0:
                break
            s = buf.rfind(b'<bldg:Building ', 0, e)
            if s >= 0:
                yield buf[s:e]
            buf = buf[e + len(end):]


def inspect(path, log=print):
    src = Source(path); (lo0, la0, lo1, la1), ms = zone_info()
    kinds = collections.defaultdict(lambda: [0, 0]); tex = [0, 0]; zone_files = []
    for n, size in src.items.items():
        m = re.search(r'udx/([a-z]+)/', n)
        if n.lower().endswith('.gml'):
            k = m.group(1) if m else 'その他'; kinds[k][0] += 1; kinds[k][1] += size
            base = os.path.basename(n)
            code = base.split('_')[0]
            if any(code.startswith(x) or x.startswith(code) for x in ms) and code[:4].isdigit():
                zone_files.append((k, n, size))
        elif re.search(r'\.(jpe?g|png|tiff?)$', n, re.I):
            tex[0] += 1; tex[1] += size
    lod = collections.Counter(); srs = collections.Counter(); tall = []; total = textured = 0
    for k, n, _ in zone_files:
        with src.open(n) as f:
            head = f.read(6000)
        for s in re.findall(rb'srsName="([^"]+)"', head):
            srs[s.decode('ascii', 'replace')] += 1
        if k != 'bldg':
            continue
        # テクスチャ（appearance）が指す面の id。ファイルの後ろにまとまっているので先に集める
        ids = set()
        with src.open(n) as f:
            rest = b''
            while True:
                c = f.read(1 << 20)
                if not c:
                    break
                d = rest + c
                ids.update(re.findall(rb'<app:target[^>]*uri="#([^"]+)"', d)); rest = d[-400:]
        with src.open(n) as f:
            for b in buildings(f):
                m = POS.search(b)
                if not m:
                    continue
                v = m.group(1).split()[:3]
                a, o = float(v[0]), float(v[1]); lat, lon = (a, o) if a < 90 else (o, a)
                if not (lo0 <= lon <= lo1 and la0 <= lat <= la1):
                    continue
                total += 1
                ls = {int(x) for x in re.findall(rb'<bldg:lod([0-4])', b)}
                lod[max(ls) if ls else -1] += 1
                t = any(i in ids for i in re.findall(rb'gml:id="([^"]+)"', b)); textured += t
                h = re.search(rb'<bldg:measuredHeight[^>]*>([^<]+)', b); h = float(h.group(1)) if h else 0.0
                if h >= 60:
                    tall.append({'h': h, 'lod': max(ls) if ls else None, 'texture': t, 'x': round((lon - CENTER[0]) * 111320.0 * math.cos(math.radians(CENTER[1])), 1), 'z': round(-(lat - CENTER[1]) * 110540.0, 1)})
    rep = {'file': os.path.basename(path), 'mesh3': ms, 'kinds': {k: {'files': v[0], 'MB': round(v[1] / 1e6, 1)} for k, v in sorted(kinds.items())}, 'images': {'files': tex[0], 'MB': round(tex[1] / 1e6, 1)},
           'zone_files': [{'kind': k, 'name': n, 'MB': round(s / 1e6, 1)} for k, n, s in sorted(zone_files)], 'srs': dict(srs), 'zone_buildings': total, 'max_lod': {str(k): v for k, v in sorted(lod.items())}, 'textured_buildings': textured, 'tall': sorted(tall, key=lambda t: -t['h'])}
    log('試験区間の3次メッシュ:', ' '.join(ms)); log('地物の種類（ファイル数・MB）:')
    for k, v in rep['kinds'].items():
        log(f"  {k:6} {v['files']:5} 個 {v['MB']:9.1f} MB")
    log(f"画像（テクスチャなど）: {tex[0]} 個 {rep['images']['MB']} MB"); log('座標系:', ', '.join(srs) or '見つからない')
    log(f"区間の建物: {total} 棟　いちばん細かい LOD ごとの棟数: {rep['max_lod']}　テクスチャのある建物: {textured} 棟")
    for t in rep['tall'][:15]:
        log(f"  高さ {t['h']:6.1f}m  LOD{t['lod']}  テクスチャ{'あり' if t['texture'] else 'なし'}  x={t['x']} z={t['z']}")
    return rep


def selftest():
    lon, lat = to_lonlat(-500, 0); code = mesh3(lon, lat)
    b = lambda i, d, lod, h: f'<core:cityObjectMember><bldg:Building gml:id="b{i}"><bldg:measuredHeight uom="m">{h}</bldg:measuredHeight><bldg:lod{lod}Solid><gml:Polygon gml:id="p{i}"><gml:posList>{lat + d} {lon} 30 {lat} {lon} 30</gml:posList></gml:Polygon></bldg:lod{lod}Solid></bldg:Building></core:cityObjectMember>'
    g = f'<core:CityModel><gml:Envelope srsName="http://www.opengis.net/def/crs/EPSG/0/6697"/>{b(1, 0, 2, 200)}{b(2, 0, 1, 12)}{b(3, 0.5, 2, 99)}<app:appearanceMember><app:target uri="#p1"/></app:appearanceMember></core:CityModel>'
    with tempfile.TemporaryDirectory() as d:
        p = os.path.join(d, 't.zip')
        with zipfile.ZipFile(p, 'w') as z:
            z.writestr(f'x/udx/bldg/{code}_bldg_6697_op.gml', g); z.writestr(f'x/udx/bldg/{code}_bldg_6697_appearance/a.jpg', b'0'); z.writestr(f'x/udx/dem/{code[:6]}_dem_6697_op.gml', '<a srsName="z"/>')
        r = inspect(p, log=lambda *a: None)
    ok = r['zone_buildings'] == 2 and r['max_lod'] == {'1': 1, '2': 1} and r['textured_buildings'] == 1 and len(r['tall']) == 1 and r['tall'][0]['texture'] and len(r['zone_files']) == 2 and mesh3(139.7005, 35.6905) == '53394526'
    print('自己テスト:', 'OK' if ok else 'NG ' + json.dumps(r)); return 0 if ok else 1


if __name__ == '__main__':
    a = argparse.ArgumentParser(); a.add_argument('path', nargs='?'); a.add_argument('--selftest', action='store_true'); a.add_argument('--out', default='plateau_report.json'); o = a.parse_args()
    if o.selftest:
        sys.exit(selftest())
    if not o.path:
        a.error('PLATEAU の zip かフォルダを指定してください')
    r = inspect(o.path)
    with open(o.out, 'w', encoding='utf-8') as f:
        json.dump(r, f, ensure_ascii=False, indent=1)
    print('できました:', os.path.abspath(o.out))
