#!/usr/bin/env python3
"""地域の設定ファイル（regions/<id>.json）から、REAL で走れる地図（assets/regions/<id>/）を作る共通パイプライン。

使い方:
  python3 tools/region/build_region.py regions/yokohama_mm.json          # 取得 → 道路 → 交差点 → 建物 → タイル → 検査
  python3 tools/region/build_region.py regions/yokohama_mm.json --no-photo   # 外観画像なし（速い）
  python3 tools/region/build_region.py --list                             # 候補地のデータ整備状況を調べ直す
  python3 tools/region/build_region.py --new shibuya                      # 候補地の設定ファイルのひな形を作る
準備: pip install numpy opencv-python-headless scikit-image shapely pillow ／ npm --prefix tools/region ci（外観画像の圧縮に使う）
作るもの: region.json（道路網・コース・粗い建物・タイルの表。最初に1回だけ読む）、t/<列>_<行>.json（詳しい建物）、t/<列>_<行>.glb（外観画像つきの建物）、report.json（検査の結果）
"""
import argparse
import collections
import json
import math
import os
import re
import shutil
import subprocess
import sys

HERE = os.path.dirname(os.path.abspath(__file__)); sys.path[:0] = [HERE, os.path.join(HERE, '..', 'shinjuku'), os.path.join(HERE, '..', 'real')]
import build_map as bm  # noqa: E402  既存の地図の変換（交差点の脚・切り取り・信号・建物の押し出し）をそのまま使う
import regionlib as rl  # noqa: E402

ROOT = rl.ROOT


class REdge(bm.Edge):
    """道路の敷地の幅から決めた歩道の幅を持つ道路"""
    __slots__ = ('walkW', 'laneW', 'est')

    def walk(self):
        return min(self.walkW, 4.0)


def lane_rule(W):
    """道路の敷地全体の幅（m）→ (種類, 片側の車線数, 車線の幅, 中央帯, 歩道の幅)。日本の市街地の一般的な割り付けをもとにした推定"""
    if W >= 36:
        n, w, med, cls = 3, 3.25, 5.0, 'primary'
    elif W >= 28:
        n, w, med, cls = 2, 3.25, 3.4, 'secondary'
    elif W >= 23:
        n, w, med, cls = 2, 3.25, 0.5, 'secondary'
    elif W >= 13:
        n, w, med, cls = 1, 3.25, 0, 'tertiary'
    else:
        n, w, med, cls = 1, 3.0 if W >= 9.5 else 2.75, 0, 'unclassified'
    walk = (W - 1 - 2 * n * w - med) / 2
    if walk > 7.5 and med:
        med += min(4, 2 * (walk - 7.5)); walk = (W - 1 - 2 * n * w - med) / 2
    return cls, n, w, round(med, 2), round(max(0, min(9, walk)), 2) if walk >= 1.2 else 0


def near(pts, p):
    return bm.nearest_on(pts, p)[0]


def edges_from_plateau(cfg, src, proj, log):
    import roads_plateau as rp
    L, mask = rp.centerlines(cfg, src, proj, log); out = []
    for i, r in enumerate(L):
        cls, n, w, med, walk = lane_rule(r['width']); e = REdge(i, r['pts'], cls, '', None, False, None, False, 0)
        e.nF = e.nB = n; e.med = med; e.merged = med > 1; e.walkW = walk; e.laneW = w; e.est = {'width': r['width'], 'lanes': '推定'}; e.dead0 = 'portal' if r['rim'][0] else False; e.dead1 = 'portal' if r['rim'][1] else False
        for c in cfg['roadCorrections'].get('set', []):  # 道路ごとの直し：at にいちばん近い道路へ
            if near(r['pts'], c['at']) < c.get('within', 8):
                for k, v in c.items():
                    if k in ('nF', 'nB', 'med', 'name', 'walkW', 'laneW', 'maxspeed', 'cls'):
                        setattr(e, k, v)
                e.est.update({'lanes': '補正データ'} if 'nF' in c else {}, **({'source': c['source']} if 'source' in c else {}))
        out.append(e)
    return out


def edges_from_osm(cfg, path, proj, log):
    """extract_area.py の出力（OpenStreetMap）から。既存の新宿と同じ手順"""
    d = json.load(open(path, encoding='utf-8')); E = bm.build_edges(d, set(bm.RANK) - {'residential'}); E = bm.simplify(E); E = bm.merge_all_corridors(E, log); E = bm.simplify(E); z = cfg['zone']; E = bm.clip_edges(E, max(map(abs, z))); E = bm.fix_crossings(E, log); return E


def network(edges, cfg, log):
    # 切り取りの計算に、車線の幅の違いを反映する
    bm.LANE_W.update(ART=3.25, COL=3.25)
    edges = bm.assign_legs(edges, log); edges = bm.compute_cuts(edges, log)
    for _ in range(4):
        n0 = len(edges); edges = bm.merge_close_nodes(edges, log); edges = [e for e in edges if e.dead0 or e.dead1] + [e for e in bm.drop_stubs([e for e in edges], log) if not (e.dead0 or e.dead1)]; edges = bm.assign_legs(edges, log); edges = bm.compute_cuts(edges, log)
        if len(edges) == n0:
            break
    edges = tidy(edges, log); ctl = bm.controls(edges); reg = cfg['regulations']
    for p, c in ctl.items():
        for q in reg.get('signals', []):  # {at:[x,z], on:true/false, source}
            if math.dist(p, q['at']) < 25:
                c['signal'] = {'g': {'NS': 22, 'EW': 18}} if q['on'] else None
    bm.export.__globals__['LANE_W'] = bm.LANE_W
    return edges, ctl


def tidy(edges, log):
    """走れない切れ端を除く：切り取ると 8m 残らない道路（重要でない方から）と、いちばん大きな道路網につながらない道路"""
    n0 = len(edges)
    for _ in range(30):
        bad = [e for e in edges if e.length() - (e.cut0 or 0) - (e.cut1 or 0) < 8]
        if bad:
            edges.remove(max(bad, key=lambda e: (e.rank, -e.length())))
        inc = bm.incidence(edges); seen = {}; best = []
        for e in edges:
            if id(e) in seen:
                continue
            q = [e]; seen[id(e)] = 1; c = []
            while q:
                u = q.pop(); c.append(u)
                for p in (u.a, u.b):
                    for v, _k in inc[p]:
                        if id(v) not in seen:
                            seen[id(v)] = 1; q.append(v)
            if sum(x.length() for x in c) > sum(x.length() for x in best):
                best = c
        k = {id(e) for e in best}; cut = len(edges) - len(best); edges = [e for e in edges if id(e) in k]
        if not bad and not cut:
            break
        edges = bm.assign_legs(edges, lambda *x: None); edges = bm.compute_cuts(edges, lambda *x: None)
    log(f'切れ端の道路を除いた: {n0 - len(edges)} 本（残り {len(edges)} 本）'); return edges


def buildings(src, proj, zone, log):
    out = []; files = sorted(os.listdir(os.path.join(src, 'udx', 'bldg'))); seen = set()
    for f in files:
        if not f.endswith('.gml'):
            continue
        s = open(os.path.join(src, 'udx', 'bldg', f), encoding='utf-8').read()
        for m in re.finditer(r'<bldg:Building gml:id="([^"]*)".*?</bldg:Building>', s, re.S):
            b = m.group(0); q = re.search(r'<bldg:lod0(?:FootPrint|RoofEdge)>.*?<gml:posList[^>]*>([^<]*)', b, re.S)
            if not q or m.group(1) in seen:
                continue
            P = [(round(x, 2), round(z, 2)) for x, z, _ in rl.poslist(q.group(1), proj)]; cx = sum(p[0] for p in P) / len(P); cz = sum(p[1] for p in P) / len(P)
            if not (zone[0] <= cx <= zone[2] and zone[1] <= cz <= zone[3]):
                continue
            g = lambda t: (re.search(rf'<{t}[^>]*>([^<]*)', b) or [None, None])[1]; seen.add(m.group(1)); h = float(g('bldg:measuredHeight') or 0)
            if not 1.5 < h < 400:  # 高さの属性がない（-9999）建物は、立体の形の上下の差から求める
                ys = [y for t in re.findall(r'<gml:posList[^>]*>([^<]*)', b[q.end():]) for y in map(float, t.split()[2::3])]; h = max(ys) - min(ys) if ys else 0
            out.append({'poly': P, 'h': round(h, 1) if 1.5 < h < 400 else 3.0, 'usage': g('bldg:usage') or g('uro:detailedUsage') or '', 'storeys': g('bldg:storeysAboveGround')})
    log(f'建物の外形: {len(out)} 棟'); return out


def rect(P):
    """外形を囲む、いちばん小さい長方形（粗い建物に使う）: 中心x, 中心z, 半分の幅, 半分の奥行き, 向き"""
    best = None
    for (ax, az), (bx, bz) in zip(P, P[1:] + P[:1]):
        l = math.hypot(bx - ax, bz - az)
        if l < 0.5:
            continue
        ux, uz = (bx - ax) / l, (bz - az) / l; a = [p[0] * ux + p[1] * uz for p in P]; b = [-p[0] * uz + p[1] * ux for p in P]; w, d = max(a) - min(a), max(b) - min(b)
        if best is None or w * d < best[0]:
            ca, cb = (max(a) + min(a)) / 2, (max(b) + min(b)) / 2; best = (w * d, ca * ux - cb * uz, ca * uz + cb * ux, w / 2, d / 2, math.atan2(uz, ux))
    return best[1:]


def tiles(bld, size):
    T = collections.defaultdict(list)
    for i, b in enumerate(bld):
        x = sum(p[0] for p in b['p']) / len(b['p']); z = sum(p[1] for p in b['p']) / len(b['p']); T[(math.floor(x / size), math.floor(z / size))].append(i)
    return T


def check(net, courses, log):
    """道路網の検査：つながり・交差点の脚の数・短すぎる道路・コースの両端"""
    R, N = net['roads'], {n['id']: n for n in net['nodes']}; adj = collections.defaultdict(set); err, warn = [], []
    for r in R:
        a, b = r.get('from'), r.get('to')
        if a and b:
            adj[a].add(b); adj[b].add(a)
        elif not a and not b:
            err.append(f'{r["id"]}: どの交差点にもつながっていない')
        L = bm.plen(r['path']) - (r.get('cut0') or 0) - (r.get('cut1') or 0)
        if L < 8:
            err.append(f'{r["id"]}: 交差点の間が短すぎる（{L:.0f}m）')
        elif L < 22:
            warn.append(f'{r["id"]}: 交差点の間が短い（{L:.0f}m）')
        for k in ('from', 'to'):
            if r.get(k) and r[k] not in N:
                err.append(f'{r["id"]}: ない交差点 {r[k]}')
    seen = set(); parts = []
    for n in N:
        if n not in seen:
            q = [n]; seen.add(n); c = 0
            while q:
                u = q.pop(); c += 1
                for v in adj[u]:
                    if v not in seen:
                        seen.add(v); q.append(v)
            parts.append(c)
    if len(parts) > 1:
        err.append(f'道路網が {len(parts)} 個に分かれている {sorted(parts, reverse=True)[:5]}')
    for c in courses:
        for k in ('start', 'goal'):
            if c.get(k):
                d = min(near(r['path'], c[k][:2]) for r in R)
                if d > 25:
                    err.append(f'コース {c["id"]} の {k} が道路から {d:.0f}m 離れている')
    rep = {'roads': len(R), 'nodes': len(N), 'signals': sum(1 for n in N.values() if n.get('signal')), 'length_m': round(sum(bm.plen(r['path']) for r in R)), 'portals': sum(bool(r.get('portal0')) + bool(r.get('portal1')) for r in R), 'connected': len(parts) == 1, 'errors': err, 'warnings': warn}
    log('検査:', json.dumps({k: v for k, v in rep.items() if k not in ('warnings',)}, ensure_ascii=False), f'注意 {len(warn)} 件'); return rep


def dem_check(cfg, src, net, proj, log):
    """道路に沿った標高を読み、平らな地面で表せるかを判断する"""
    import inspect_plateau as ins
    import plateau_to_glb as pg
    ins.CENTER = proj.c; pg.KX, pg.KZ = proj.kx, proj.kz; z = cfg['zone']; ins.ZONE = tuple(z); D = pg.Dem(ins.Source(src), (z[0], z[1], z[2], z[3]), log); H = []; G = []
    for r in net['roads']:
        prev = None; L = bm.plen(r['path']); s = 0
        while s <= L:
            (x, zz), _ = bm.point_at(r['path'], s); h = D.at(x, zz)
            if h is not None:
                H.append(h)
                if prev is not None:
                    G.append(abs(h - prev) / 20 * 100)
            prev = h; s += 20
    if not H:
        return {'use': True, 'note': '標高を読み取れませんでした'}
    H.sort(); G.sort(); q = lambda A, k: round(A[min(len(A) - 1, int(len(A) * k))], 2); o = {'use': True, 'samples': len(H), 'min': q(H, 0), 'p5': q(H, .05), 'median': q(H, .5), 'p95': q(H, .95), 'max': q(H, 1), 'grade_p95_percent': q(G, .95) if G else None}
    o['flat_ok'] = bool(o['p95'] - o['p5'] < 4 and (o['grade_p95_percent'] or 0) < 4); log('地形:', o); return o


def photos(cfg, src, proj, net, out, size, log):
    import inspect_plateau as ins
    import plateau_to_glb as pg
    ins.CENTER = proj.c; pg.KX, pg.KZ = proj.kx, proj.kz; pg.CELL = float(size); z = cfg['zone']; ins.ZONE = tuple(z); b = cfg['buildings']; tmp = out + '/glb'; shutil.rmtree(tmp, ignore_errors=True)
    man = pg.convert(ins.Source(src), tmp, tuple(z), b.get('lod', 2), b.get('texel', 0.25), b.get('atlas', 2048), net['buildings'], log=log, focus=tuple(b.get('focus', z))); return man, tmp


def build(path, a):
    log = print; cfg = rl.load_config(path); proj = rl.Proj(cfg['center']); cache = a.cache or os.path.join(ROOT, '.region-cache', cfg['id']); src = os.path.join(cache, 'src'); os.makedirs(cache, exist_ok=True); size = a.tile or cfg.get('tile', 250); out = a.out or os.path.join(ROOT, 'assets', 'regions', cfg['id']); shutil.rmtree(out, ignore_errors=True); os.makedirs(out + '/t')
    if cfg['plateau']:
        rl.fetch(cfg, proj, cache, log)
    # 道路：OpenStreetMap のファイルがあればそれを使い、なければ PLATEAU の道路の面から作る
    R = cfg['roads']; osm = R.get('osmFile') and os.path.join(ROOT, R['osmFile']); used = 'osm' if osm and os.path.exists(osm) else 'plateau'; log('道路の元データ:', used)
    if R['source'] == 'map':  # すでに変換してある地図（新宿）をそのまま使う
        d = json.load(open(os.path.join(ROOT, R['file']), encoding='utf-8')); z = cfg['zone']; net = {'nodes': d['nodes'], 'roads': d['roads'], 'buildings': [b for b in d['buildings'] if z[0] <= b['p'][0][0] <= z[2] and z[1] <= b['p'][0][1] <= z[3]], 'rails': d['rails'], 'green': d['green'], 'stations': []}; used = 'map'
    else:
        E = edges_from_osm(cfg, osm, proj, log) if used == 'osm' else edges_from_plateau(cfg, src, proj, log); E, ctl = network(E, cfg, log)
        B = bm.push_buildings(buildings(src, proj, cfg['zone'], log), E, log)
        args = argparse.Namespace(out=os.path.join(cache, 'net.json'), half=max(map(abs, cfg['zone']))); net = bm.export(E, ctl, {'center_lonlat': cfg['center']}, B, args, lambda *x: None)
        for rd, e in zip(net['roads'], E):
            if isinstance(e, REdge):
                rd['w'] = e.laneW; rd['walk'] = e.walkW; rd['est'] = e.est
                if e.med > 1:
                    rd['med'] = {'w': e.med, 'kind': 'planter'}
                elif e.med:
                    rd['med'] = {'w': e.med, 'kind': 'yellow'}
            lim = next((q for q in cfg['regulations'].get('limits', []) if near(rd['path'], q['at']) < 8), None); rd['limit'] = lim['kmh'] if lim else cfg['regulations'].get('defaultLimit', {}).get(rd['type'], rd.get('limit', 40)); rd['limitEst'] = not lim
    rep = check(net, cfg['courses'], log)
    if rep['errors'] and not a.force:
        json.dump(rep, open(out + '/report.json', 'w'), ensure_ascii=False, indent=1); raise SystemExit('検査で問題が見つかりました（--force で続けられます）:\n  ' + '\n  '.join(rep['errors']))
    rep['terrain'] = dem_check(cfg, src, net, proj, log) if cfg['terrain'].get('use') and not a.no_dem else {'use': False, 'note': cfg['terrain'].get('note', '')}
    T = tiles(net['buildings'], size); man = None; ph = {}; repl = {}
    if cfg['buildings'].get('photo') and not a.no_photo:
        man, tmp = photos(cfg, src, proj, net, out, size, log)
        for c in man['cells']:
            k = c['file'][2:-4]; ph[k] = c
        for i, b in enumerate(man['buildings']):
            for r in b['replaces']:
                repl[r] = i
    table = []
    for (i, j) in sorted(set(T) | {tuple(map(int, k.split('_'))) for k in ph}):
        k = f'{i}_{j}'; ids = T.get((i, j), []); t = {'k': k, 'n': len(ids)}; D = {'k': k, 'b': [dict(net['buildings'][q], **({'ph': 1} if q in repl else {})) for q in ids]}
        if k in ph:
            c = ph[k]; g = f'{out}/t/{k}.glb'; compress(os.path.join(tmp, c['file']), g, cfg['buildings'], log); t['glb'] = os.path.getsize(g); t['mp'] = c['megapixels']; lo = [q for q, b in enumerate(man['buildings']) if math.floor(b['x'] / size) == i and math.floor(b['z'] / size) == j]; D['m'] = [[q, round(man['buildings'][q]['h'], 1), man['buildings'][q].get('usage') or '', round(man['buildings'][q].get('area') or 0)] for q in lo]
        json.dump(D, open(f'{out}/t/{k}.json', 'w'), ensure_ascii=False, separators=(',', ':')); t['json'] = os.path.getsize(f'{out}/t/{k}.json'); table.append(t)
    if man:
        shutil.rmtree(tmp)
    key = {q: f'{i}_{j}' for (i, j), L in T.items() for q in L}; coarse = [[*(round(v, 2) for v in rect(b['p'])), round(b['h'], 1), key[q]] for q, b in enumerate(net['buildings'])]
    reg = {'version': 1, 'id': cfg['id'], 'name': cfg['name'], 'lead': cfg.get('lead', ''), 'center': cfg['center'], 'zone': cfg['zone'], 'crs': cfg['crs'], 'tile': size, 'roadSource': used, 'nodes': net['nodes'], 'roads': net['roads'], 'rails': net.get('rails', []), 'green': net.get('green', []), 'coarse': coarse, 'tiles': table, 'courses': cfg['courses'], 'credits': [s['credit'] for s in cfg['sources']], 'sources': cfg['sources'], 'notes': cfg.get('notes', []), 'flat': rep['terrain'].get('flat_ok')}
    json.dump(reg, open(out + '/region.json', 'w'), ensure_ascii=False, separators=(',', ':'))
    rep.update(tile=size, tiles=len(table), buildings=len(net['buildings']), photo_buildings=len(repl), bytes={'region.json': os.path.getsize(out + '/region.json'), 'json': sum(t['json'] for t in table), 'glb': sum(t.get('glb', 0) for t in table)}, roadSource=used); json.dump(rep, open(out + '/report.json', 'w'), ensure_ascii=False, indent=1)
    index(); log(f'できました: {out}  {rep["bytes"]}  タイル {len(table)} 枚'); return rep


def compress(a, b, opt, log):
    """外観画像を GPU 用の圧縮形式（KTX2／Basis）にする。道具がなければ JPEG のまま"""
    js = os.path.join(HERE, 'ktx2.mjs')
    if opt.get('ktx2', True) and os.path.isdir(os.path.join(HERE, 'node_modules')):
        subprocess.run(['node', js, a, b], check=True)
    else:
        shutil.copy(a, b)


def index():
    """ゲームが読む地域の一覧"""
    d = os.path.join(ROOT, 'assets', 'regions'); L = []
    for n in sorted(os.listdir(d)):
        p = os.path.join(d, n, 'region.json')
        if os.path.exists(p):
            r = json.load(open(p, encoding='utf-8')); L.append({'id': r['id'], 'name': r['name'], 'lead': r['lead'], 'courses': len(r['courses'])})
    json.dump(L, open(os.path.join(d, 'index.json'), 'w'), ensure_ascii=False, indent=1)


def main():
    ap = argparse.ArgumentParser(description='地域の地図を作る'); ap.add_argument('config', nargs='?'); ap.add_argument('--out'); ap.add_argument('--cache'); ap.add_argument('--tile', type=int); ap.add_argument('--no-photo', action='store_true'); ap.add_argument('--no-dem', action='store_true'); ap.add_argument('--force', action='store_true'); ap.add_argument('--list', action='store_true'); ap.add_argument('--new'); a = ap.parse_args()
    if a.list or a.new:
        import candidates
        return candidates.survey() if a.list else candidates.new(a.new)
    if not a.config:
        ap.error('設定ファイル（regions/<id>.json）を指定してください')
    build(a.config, a)


if __name__ == '__main__':
    main()
