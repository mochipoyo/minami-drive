"""地域パイプラインの共通部分：設定の読み込み・座標・データの取得（必要な部分だけ、失敗したら再試行）"""
import io
import json
import math
import os
import re
import sys
import time
import urllib.request
import zipfile

ROOT = os.path.abspath(os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', '..'))
REQUIRED = ['id', 'name', 'center', 'zone', 'crs', 'roads', 'plateau', 'terrain', 'buildings', 'roadCorrections', 'regulations', 'courses', 'sources']


def load_config(path):
    c = json.load(open(path, encoding='utf-8'))
    miss = [k for k in REQUIRED if k not in c]
    if miss:
        raise SystemExit(f'{path}: 設定が足りません: {", ".join(miss)}（書き方は docs/real/11_地域の追加.md）')
    if not re.fullmatch(r'[a-z0-9_]{2,40}', c['id']):
        raise SystemExit('id は半角の小文字・数字・_ だけで書いてください')
    x0, z0, x1, z1 = c['zone']
    if not (x0 < x1 and z0 < z1):
        raise SystemExit('zone は [西, 北, 東, 南]（中心からの m。東と南が正）で書いてください')
    return c


class Proj:
    """緯度経度 ⇔ 中心からの m（x：東、z：南）。ゲームの既存の地図と同じ式。1.5km 以内なら平面直角座標との差は小さい"""
    def __init__(self, center):
        self.c = tuple(center); self.kx = 111320.0 * math.cos(math.radians(center[1])); self.kz = 110540.0

    def xz(self, lon, lat):
        return (lon - self.c[0]) * self.kx, -(lat - self.c[1]) * self.kz

    def lonlat(self, x, z):
        return self.c[0] + x / self.kx, self.c[1] - z / self.kz


def mesh3(lon, lat):
    p, u = int(lat * 1.5), int(lon) - 100
    a = lat * 1.5 - p; b = lon - int(lon)
    q, v = int(a * 8), int(b * 8)
    return f'{p:02d}{u:02d}{q}{v}{int((a * 8 - q) * 10)}{int((b * 8 - v) * 10)}'


def meshes(proj, zone, pad=0):
    x0, z0, x1, z1 = zone; x0 -= pad; z0 -= pad; x1 += pad; z1 += pad; n = 12
    return sorted({mesh3(*proj.lonlat(x0 + (x1 - x0) * i / n, z0 + (z1 - z0) * j / n)) for i in range(n + 1) for j in range(n + 1)})


class HttpFile(io.RawIOBase):
    """大きな zip を全部ダウンロードせず、必要な範囲だけ読む。通信に失敗したら、間隔をあけて5回まで再試行する"""
    def __init__(self, url, block=1 << 20):
        self.url, self.pos, self.cache, self.block, self.net = url, 0, {}, block, 0
        r = self._get('bytes=0-0'); cr = r.headers.get('Content-Range')
        if not cr:
            raise OSError('配布元が部分的な読み出しに対応していません。zip を手元に保存して "local" で指定してください')
        self.size = int(cr.split('/')[1]); r.read()

    def _get(self, rng):
        for i in range(5):
            try:
                return urllib.request.urlopen(urllib.request.Request(self.url, headers={'Range': rng, 'User-Agent': 'minami-drive-region/1.0'}), timeout=120)
            except OSError:
                if i == 4:
                    raise
                time.sleep(2 ** i)

    def seekable(self):
        return True

    def readable(self):
        return True

    def tell(self):
        return self.pos

    def seek(self, o, w=0):
        self.pos = {0: o, 1: self.pos + o, 2: self.size + o}[w]; return self.pos

    def _blk(self, i):
        if i not in self.cache:
            if len(self.cache) > 48:
                self.cache.pop(next(iter(self.cache)))
            a = i * self.block
            for k in range(5):
                b = self._get(f'bytes={a}-{min(self.size, a + self.block) - 1}').read()
                if len(b) == min(self.size, a + self.block) - a:
                    break
                time.sleep(2 ** k)
            else:
                raise OSError('途中で切れました: ' + self.url)
            self.cache[i] = b; self.net += len(b)
        return self.cache[i]

    def readinto(self, b):
        n = min(len(b), self.size - self.pos); o = 0
        while o < n:
            i, k = divmod(self.pos, self.block); d = self._blk(i)[k:k + n - o]
            b[o:o + len(d)] = d; o += len(d); self.pos += len(d)
        return n


def open_zip(p):
    """設定の plateau：local（手元の zip）があればそれを、なければ url を部分的に読む"""
    loc = p.get('local')
    if loc and os.path.exists(os.path.join(ROOT, loc)):
        return zipfile.ZipFile(os.path.join(ROOT, loc)), None
    f = HttpFile(p['url']); return zipfile.ZipFile(f), f


def fetch(cfg, proj, cache, log=print):
    """範囲にかかる3次メッシュの、道路・建物（と外観画像）・地形だけを cache に置く。すでにあるものは取り直さない"""
    ms = meshes(proj, cfg['zone'], 60); m2 = {m[:6] for m in ms}; done = os.path.join(cache, 'fetched.json'); want = {'url': cfg['plateau']['url'], 'meshes': ms, 'dem': bool(cfg['terrain'].get('use')), 'images': bool(cfg['buildings'].get('photo', True))}
    if os.path.exists(done) and json.load(open(done)) == want:
        log(f'取得済み: {cache}'); return
    z, f = open_zip(cfg['plateau']); names = z.namelist(); pick = []
    for n in names:
        b = n.split('/'); k = next((q for q in ('tran', 'bldg', 'dem') if f'udx/{q}/' in n), None)
        if not k or n.endswith('/'):
            continue
        code = re.match(r'(\d{8}|\d{6})_', n[n.index(f'udx/{k}/') + len(k) + 5:]); code = code.group(1) if code else ''
        if k == 'dem':
            if want['dem'] and n.endswith('.gml') and code[:6] in m2 and dem_hit(n, ms):
                pick.append(n)
        elif code in ms and (n.endswith('.gml') or (k == 'bldg' and want['images'])):
            pick.append(n)
    size = sum(z.getinfo(n).file_size for n in pick); log(f'取得: {len(pick)} ファイル（展開後 {size / 1e6:.0f} MB）、メッシュ {ms}')
    for n in pick:
        o = os.path.join(cache, 'src', n[n.index('udx/'):])
        if os.path.exists(o) and os.path.getsize(o) == z.getinfo(n).file_size:
            continue
        os.makedirs(os.path.dirname(o), exist_ok=True)
        with z.open(n) as a, open(o + '.part', 'wb') as b:
            while True:
                d = a.read(1 << 22)
                if not d:
                    break
                b.write(d)
        os.replace(o + '.part', o)
    if f:
        log(f'通信した量: {f.net / 1e6:.0f} MB（zip 全体は {f.size / 1e6:.0f} MB）')
    json.dump(want, open(done, 'w'))


def dem_hit(name, ms):
    """地形は、2次メッシュを4つに分けたファイル（_00 _05 _50 _55）のことがある。使う部分だけ選ぶ"""
    m = re.search(r'dem_\d+_(\d)(\d)_op\.gml$', name)
    if not m:
        return True
    r, c = int(m.group(1)), int(m.group(2))
    return any(r <= int(q[6]) < r + 5 and c <= int(q[7]) < c + 5 for q in ms)


def poslist(t, proj):
    v = [float(q) for q in t.split()]
    return [(*proj.xz(v[i + 1], v[i]), v[i + 2]) for i in range(0, len(v) - 2, 3)]
