// 西新宿 REAL（real.html）：起動・画質・教習の完走・保存の分離・比較・3D表示の中断からの復帰
import { openPage, waitMenu, startStage, runAuto, sleep } from './lib.mjs';

const ready = (page) => page.waitForFunction(() => window.__real || document.querySelector('.bootErr'), null, { timeout: 180000 });
export default async function ({ browser, url, rep }) {
  const S = 'real';
  { // 入口（もとのゲームのメニュー）
    const { ctx, page, errors } = await openPage(browser, url); await waitMenu(page); await page.addInitScript(() => { window.__hold = true; });
    rep.ok(S, 'もとのゲームのメニューに「西新宿 REAL」の入口がある', await page.evaluate(() => document.querySelector('.realLink')?.getAttribute('href') === 'real.html'));
    await page.evaluate(() => { localStorage.setItem('mdk_best', JSON.stringify({ s1: { score: 88, pass: true } })); localStorage.setItem('mdk_settings', JSON.stringify({ sound: false, quality: 'low' })); });
    await page.goto(url + 'real.html?q=low'); await ready(page);
    rep.ok(S, 'real.html が起動し、入口の画面が出る', await page.evaluate(() => !!window.__real && /西新宿 REAL/.test(document.getElementById('ov').innerText)), errors.join(' / '));
    const net = await page.evaluate(() => { const N = window.__sim.NET, by = (n) => N.roads.filter(r => r.name === n).length; return { sig: N.nodes.filter(n => n.signal).length, k: by('北通り'), e: by('東通り'), f: by('ふれあい通り'), sep: N.nodes.some(n => n.kind === 'x' && Math.hypot(n.x + 599.57, n.z - 162.57) < 5) }; });
    rep.ok(S, '試験区間の道路があり、立体交差の所は平面交差になっていない', net.sig >= 3 && net.k && net.e && net.f && !net.sep, JSON.stringify(net));
    await page.evaluate(() => window.__real.gfx.setPixelRatio(0.4));
    await startStage(page, 'r1'); const r = await runAuto(page, 300);
    rep.ok(S, '教習 r1 を自動運転で最後まで完走し、合格点になる', r.over && r.score >= 80 && !r.major, JSON.stringify(r)); await sleep(1500);
    const st = await page.evaluate(() => ({ best: localStorage.getItem('mdk_best'), set: localStorage.getItem('mdk_settings'), real: localStorage.getItem('mdkreal_mdk_best') }));
    rep.ok(S, '記録は別に保存され、もとのゲームの記録と設定は変わらない', st.best === '{"s1":{"score":88,"pass":true}}' && st.set === '{"sound":false,"quality":"low"}' && /r1/.test(st.real || ''), JSON.stringify(st));
    // 比較
    await page.evaluate(() => { window.__sim.STAGE.running = false; window.__real.compare(true, 1); window.__sim.render(); }); await sleep(300);
    const c = await page.evaluate(() => { const g = document.getElementById('gl').getBoundingClientRect(), im = document.querySelector('#realCmp img'); return { a: g.width / g.height, w: im.naturalWidth }; });
    rep.ok(S, '比較の画面：16:9 で、もとのゲームの画像が読める', Math.abs(c.a - 16 / 9) < 0.02 && c.w > 0, JSON.stringify(c));
    // 3D表示の中断と復帰
    await page.evaluate(() => { window.__real.compare(false); const gl = window.__real.gfx.renderer.getContext(); window.__lc = gl.getExtension('WEBGL_lose_context'); window.__lc.loseContext(); }); await sleep(400);
    const lost = await page.evaluate(() => { window.__sim.render(); return window.__real.gfx.lostNow(); }); await page.evaluate(() => window.__lc.restoreContext()); await sleep(1500);
    const back = await page.evaluate(() => { window.__sim.render(); window.__sim.render(); return { lost: window.__real.gfx.lostNow(), calls: window.__real.stats().calls }; });
    rep.ok(S, '3D表示の中断から復帰して描き続ける', lost && !back.lost && back.calls > 50, JSON.stringify(back));
    rep.ok(S, 'エラーが出ていない', errors.filter(e => !/CONTEXT_LOST|Context Lost/i.test(e)).length === 0, errors.join(' / ')); await ctx.close();
  }
  for (const q of ['mid', 'high', 'ultra']) { // 画質ごとに、シェーダーのエラーなく描ける・真っ暗や真っ白でない
    const { ctx, page, errors } = await openPage(browser, url + 'real.html?q=' + q, { viewport: { width: 640, height: 360 }, initScripts: [{ fn: () => { window.__hold = true; } }] }); await ready(page);
    const v = await page.evaluate(() => { const G = window.__real; G.gfx.setPixelRatio(1); G.compare(true, 1); window.__sim.render(); window.__sim.render(); const c = document.createElement('canvas'); c.width = 64; c.height = 36; const x = c.getContext('2d'); x.drawImage(document.getElementById('gl'), 0, 0, 64, 36); const d = x.getImageData(0, 0, 64, 18).data; let s = 0, s2 = 0; for (let i = 0; i < d.length; i += 4) { const l = (d[i] + d[i + 1] + d[i + 2]) / 3; s += l; s2 += l * l; } const n = d.length / 4; return { q: G.stats().quality, mean: s / n, sd: Math.sqrt(s2 / n - (s / n) ** 2) }; });
    rep.ok(S, `画質「${q}」で街並みが描ける`, v.q === q && v.mean > 40 && v.mean < 215 && v.sd > 18 && !errors.length, JSON.stringify(v) + errors.join(' / ')); await ctx.close();
  }
}
