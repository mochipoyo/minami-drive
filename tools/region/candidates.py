"""候補地のデータ整備状況を調べる（--list）・設定ファイルのひな形を作る（--new）"""
import collections
import json
import os
import re
import urllib.parse
import urllib.request
import zipfile

import regionlib as rl

FILE = os.path.join(rl.ROOT, 'regions', 'candidates.json')
API = 'https://www.geospatial.jp/ckan/api/3/action/package_search?rows=60&q=plateau&fq='


def newest(city, pref):
    d = json.load(urllib.request.urlopen(API + urllib.parse.quote(f'title:{city}'), timeout=60))['result']['results']; L = [p for p in d if p['name'].startswith('plateau-' + pref) and city in p['title']]; L.sort(key=lambda p: p['name'][-4:], reverse=True)
    for p in L:
        r = next((r for r in p['resources'] if r['name'].startswith('CityGML') and r['url'].startswith('http')), None)
        if r:
            return p, r
    return None, None


def survey():
    C = json.load(open(FILE, encoding='utf-8'))
    for c in C:
        p, r = newest(c['city'], c['code'])
        if not p:
            c['data'] = None; print(f'{c["name"]}: PLATEAU なし'); continue
        proj = rl.Proj(c['center']); ms = rl.meshes(proj, [-600, -600, 600, 600]); f = rl.HttpFile(r['url']); z = zipfile.ZipFile(f); N = z.namelist(); kinds = collections.Counter(re.search(r'udx/([^/]+)/', n).group(1) for n in N if re.search(r'udx/[^/]+/[^/]+\.gml$', n)); here = {k: sum(1 for n in N if n.endswith('.gml') and f'udx/{k}/' in n and any(f'/{m}_' in n for m in ms)) for k in ('bldg', 'tran')}; img = sum(1 for n in N if '_appearance/' in n and any(f'/{m}_bldg' in n for m in ms) and not n.endswith('/'))
        c['data'] = {'dataset': p['name'], 'url': r['url'], 'size_gb': round(f.size / 1e9, 2), 'types': dict(kinds), 'area_bldg_files': here['bldg'], 'area_tran_files': here['tran'], 'area_images': img}; print(c['name'], json.dumps(c['data'], ensure_ascii=False)[:260])
    json.dump(C, open(FILE, 'w', encoding='utf-8'), ensure_ascii=False, indent=1)


def new(cid):
    c = next((q for q in json.load(open(FILE, encoding='utf-8')) if q['id'] == cid), None)
    if not c or not c.get('data'):
        raise SystemExit('regions/candidates.json にない地域です。id・名前・中心の緯度経度・市区町村名を足して --list を実行してください')
    p = os.path.join(rl.ROOT, 'regions', cid + '.json')
    if os.path.exists(p):
        raise SystemExit(f'{p} はすでにあります')
    s = f'「3D都市モデル（Project PLATEAU）{c["city"]}」（国土交通省・{c["city"]}）を加工して作成'
    json.dump({'id': cid, 'name': c['name'], 'lead': c['name'] + 'の、約1.2km四方の地域です。', 'center': c['center'], 'zone': [-600, -600, 600, 600], 'crs': 'EPSG:6697（緯度経度）→ center からの局所座標（m。x東・z南）', 'tile': 250,
               'roads': {'source': 'auto', 'osmFile': f'regions/osm/{cid}.json', 'minWidth': c.get('minWidth', 7.5), 'minStub': 45}, 'plateau': {'dataset': c['data']['dataset'], 'url': c['data']['url'], 'local': ''}, 'terrain': {'use': True, 'source': 'PLATEAU dem（TIN）'}, 'buildings': {'source': 'PLATEAU bldg', 'lod': 2, 'photo': c['data']['area_images'] > 20, 'texel': 0.25, 'atlas': 2048},
               'roadCorrections': {'note': 'area・exclude・fill・set で直す（docs/real/11_地域の追加.md）'}, 'regulations': {'note': 'すべて推定。確認できたものを出典つきで足す', 'defaultLimit': {'ART': 50, 'COL': 40}, 'signals': [], 'limits': []}, 'courses': [], 'sources': [{'name': c['data']['dataset'], 'credit': s, 'url': 'https://www.geospatial.jp/ckan/dataset/' + c['data']['dataset'], 'license': 'PLATEAU サイトポリシー'}], 'notes': ['車線数・信号・標識・制限速度は、道路の幅などから決めた推定です']}, open(p, 'w', encoding='utf-8'), ensure_ascii=False, indent=1)
    print(f'作りました: {p}\n次: コース（courses）を書いて python3 tools/region/build_region.py {os.path.relpath(p, rl.ROOT)}')
