#!/usr/bin/env python3
"""「リアル日本ドライブ／西新宿 REAL」のページ real.html を作ります。

使い方:  python3 build_real.py
  - 既存のゲームの処理（src/js/*.js）を変更せずに読み込み、src/real/*.js を後ろにつなげて差し替える
    （道路網・交通・採点・信号・操作はそのまま再利用し、描画だけを real/*.js の新しい描画に置き換える）
  - index.html には触りません（index.html は今までどおり build.py で作ります）
Python 3 の標準機能だけで動きます。
"""
import hashlib
import json
import pathlib

import build as base

ROOT = pathlib.Path(__file__).resolve().parent
# 既存の処理のうち、起動の入口だけを名前替えする（(元の文字列, 置き換え)。ちょうど1か所になければ止める）
PATCH = [
    ('function boot(data){', 'function bootLegacy(data){'),
    ("loadMap('town');setEnv('day');}", "loadMap('real');setEnv('day');}"),
]
TITLE = 'リアル日本ドライブ｜西新宿 REAL（試作版）'


def regions():
    p = ROOT / 'assets' / 'regions' / 'index.json'
    return json.dumps(json.loads(p.read_text(encoding='utf-8')), ensure_ascii=False, separators=(',', ':')) if p.exists() else '[]'


def main():
    head = (ROOT / 'src' / 'head.html').read_text(encoding='utf-8')
    cut = head.index('</style>') + len('</style>')
    head_part, body_part = head[:cut].strip(), head[cut:].strip()
    head_part = head_part.replace('<title>みなみ町ドライブ教習</title>', f'<title>{TITLE}</title>')
    js = '\n'.join(f.read_text(encoding='utf-8') for f in sorted((ROOT / 'src' / 'js').glob('*.js')))
    for a, b in PATCH:
        if js.count(a) != 1:
            raise SystemExit(f'差し替える場所が1か所ではありません（{js.count(a)}か所）: {a}')
        js = js.replace(a, b)
    js += '\n' + '\n'.join(f.read_text(encoding='utf-8') for f in sorted((ROOT / 'src' / 'real').glob('*.js')))
    css = (ROOT / 'src' / 'real' / 'real.css').read_text(encoding='utf-8')
    # 描画のモジュールは、中身が変わったら別の URL になるようにする（古いキャッシュとの食い違いを防ぐ）
    mods = sorted((ROOT / 'real').glob('*.js'))
    ver = {m.name: hashlib.sha1(m.read_bytes()).hexdigest()[:8] for m in mods}
    imports = ['"three":"./assets/lib/three-r187/three.min.js"', '"ktx2":"./assets/lib/three-r187/ktx2.min.js"'] + [f'"#{n[:-3]}":"./real/{n}?v={v}"' for n, v in ver.items()]
    carver = hashlib.sha1(b''.join(p.read_bytes() for p in sorted((ROOT / 'assets/real/cars').glob('*.glb')))).hexdigest()[:8]
    fleet = hashlib.sha1(b''.join(p.read_bytes() for p in sorted((ROOT / 'assets/real/fleet').glob('fleet.*')))).hexdigest()[:8]
    build_id = hashlib.sha1((js + css + ''.join(imports) + carver + fleet).encode('utf-8')).hexdigest()[:10]  # 計測結果に書く版の番号。中身が同じなら同じ番号になる
    html = (
        '<!doctype html>\n<html lang="ja">\n<head>\n<meta charset="utf-8">\n'
        '<meta name="viewport" content="width=device-width,initial-scale=1">\n'
        '<meta name="robots" content="noindex">\n'
        f'<meta name="theme-color" content="#161b20">\n<link rel="icon" href="{base.ICON}">\n'
        + head_part + '\n<style>\n' + css + '</style>\n'
        + '<script type="importmap">{"imports":{' + ','.join(imports) + '}}</script>\n</head>\n<body class="real">\n'
        + body_part + '\n'
        + f'<script src="{base.THREE_JS}"></script>\n'
        + f'<script>window.THREE||document.write(\'<script src="{base.THREE_JS_FALLBACK}"><\\/script>\')</script>\n'
        + '<script type="module">delete window.__THREE__;/* 古い three.js と並べて使うので、二重読み込みの警告を消す */import("#main").then(m=>{window.REALGFX=m;window.dispatchEvent(new Event("realgfx"));})'
        + '.catch(e=>{window.REALGFX={error:String(e&&e.message||e)};window.dispatchEvent(new Event("realgfx"));});</script>\n'
        + f'<script>window.REAL_PLATEAU={str((ROOT / "assets/real/plateau/manifest.json").exists()).lower()};/* 変換した PLATEAU の建物があるときだけ読む */</script>\n'
        + f'<script>window.REAL_REGIONS={regions()};/* tools/region/ で作った地域 */window.REAL_FLEETVER="{fleet}";window.REAL_CARVER="{carver}";window.REAL_BUILD="{build_id}";</script>\n'
        + '<script>\n(function(){\n' + js + '\n})();\n</script>\n</body>\n</html>\n'
    )
    (ROOT / 'real.html').write_text(html, encoding='utf-8')
    print(f'real.html を作りました（{len(html.encode("utf-8")):,} バイト）')


if __name__ == '__main__':
    main()
