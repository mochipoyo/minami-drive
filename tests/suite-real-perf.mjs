// 1分計測：計算の単体テスト、途切れた標本は未完了、60秒の本番の長さでの記録、JSON の形、ふだんは記録の処理が動かないこと
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { openPage, startStage, setHidden, sleep, ROOT } from './lib.mjs';
const ready = (page) => page.waitForFunction(() => window.__real || document.querySelector('.bootErr'), null, { timeout: 180000 });
const near = (a, b, e = 0.01) => Math.abs(a - b) <= e;
export default async function ({ browser, url, rep }) {
  const S = 'real-perf';
  const { frameStats, perfText, isSoftware } = await import(pathToFileURL(path.join(ROOT, 'real', 'perfstats.js')).href);
  { const a = frameStats(Array(3000).fill(20)); rep.ok(S, '計算：全区間20msなら 平均50・1% Low 50', near(a.avgFps, 50) && near(a.low1Fps, 50) && a.low1Count === 30 && a.over50 === 0, JSON.stringify(a));
    const b = frameStats([...Array(99).fill(10), 100]); rep.ok(S, '計算：99区間10ms＋1区間100msなら 平均91.74・1% Low 10', near(b.avgFps, 91.74) && near(b.low1Fps, 10) && b.p99Ms === 10 && b.p95Ms === 10 && b.maxMs === 100 && b.maxFps === 100 && b.over50 === 1, JSON.stringify(b));
    rep.ok(S, '計算：間隔がなければ未取得（null）', frameStats([]) === null);
    const c = frameStats([...Array(150).fill(10), 60, 40]); rep.ok(S, '計算：遅い順の区間数は切り上げ（152区間なら2区間）、50msちょうどは50ms超に数えない', c.low1Count === 2 && near(c.low1Fps, 20) && c.over50 === 1 && frameStats([50]).over50 === 0, JSON.stringify(c));
    rep.ok(S, 'ソフトウェア描画を見分ける', isSoftware('ANGLE (Google, Vulkan SwiftShader)') && isSoftware('llvmpipe') && !isSoftware('Apple GPU') && !isSoftware(null)); }
  const { ctx, page, errors } = await openPage(browser, url + 'real.html?q=low&stats=1', { viewport: { width: 640, height: 360 } }); await ready(page);
  await page.evaluate(() => { window.__real.gfx.setPixelRatio(0.4); });
  { const r = await page.evaluate(() => { const P = window.__real.REAL.PERF; const btn = [...document.querySelectorAll('#realStats button')].map(b => b.textContent); return { btn, on: P.on, started: P.start(), last: P.last }; });
    rep.ok(S, 'パネルに3つのボタンが出る。教習の外では計測を始めない', r.btn.join() === '1分計測,結果をコピー,JSONをコピー' && !r.on && !r.started && !r.last, JSON.stringify(r)); }
  const begin = async (cfg) => { await startStage(page, 'r2', { seed: 5, hold: false }); await page.evaluate((c) => { const P = window.__real.REAL.PERF; Object.assign(P, c); window.__sim.auto(true, {}); P.start(); }, cfg); };
  const last = () => page.evaluate(() => window.__real.REAL.PERF.last); const until = (ms) => page.waitForFunction(() => window.__real.REAL.PERF.last, null, { timeout: ms });
  const cases = [['一時停止', () => page.evaluate(() => document.getElementById('btnPause').click()), /一時停止/], ['タブの非表示', () => setHidden(page, true), /隠れた|一時停止/], ['メニューへもどる', () => page.evaluate(() => { document.getElementById('btnPause').click(); document.getElementById('bMenu').click(); }), /メニュー|一時停止|終わった/], ['コースの終了', () => page.evaluate(() => { window.__sim.STAGE.over = true; }), /終わった/], ['視点の変更', () => page.evaluate(() => document.getElementById('btnCam').click()), /視点/], ['途中でやり直し', () => page.evaluate(() => { const S = window.__sim; S.startStage(S.STAGE.idx); }), /やり直した/]];
  for (const [name, act, re] of cases) {
    await begin({ prep: 1, run: 600 }); await page.waitForFunction(() => { const c = window.__real.REAL.PERF.cur; return c && c.ms.length > 1; }, null, { timeout: 120000 }); await act(); await until(60000); await setHidden(page, false); const r = await last();
    const t = await page.evaluate(() => { const P = window.__real.REAL.PERF; return { on: P.on, s: P.summary() }; });
    rep.ok(S, `${name}で途切れた標本は「未完了」になり、FPS を出さない`, r.status === 'incomplete' && re.test(r.reason) && r.frames === null && r.partialFrames > 0 && !t.on && /未完了/.test(t.s), `${r.reason}（${r.partialFrames}区間）`);
  }
  { // 本番と同じ 10秒＋60秒。長いフレーム（500ms の停止）を入れて、切り捨てられないことを確かめる
    await begin({ prep: 10, run: 60 }); const at = Date.now(); await page.waitForFunction(() => { const c = window.__real.REAL.PERF.cur; return c && c.phase === 'run' && c.ms.length > 3; }, null, { timeout: 120000 }); const prep = (Date.now() - at) / 1000;
    await page.evaluate(() => { const e = performance.now() + 1500; while (performance.now() < e); }); await until(180000); const r = await last(), F = r.frames;
    rep.ok(S, '未完了のあとに測り直せて、10秒の準備のあと連続60秒を記録する', r.status === 'complete' && r.prepSec === 10 && prep >= 9.5 && F.totalMs >= 60000 && F.totalMs < 60000 + F.maxMs + 1 && near(F.avgFps, 1000 * F.count / F.totalMs, 1e-6), JSON.stringify({ prep, ...F }));
    rep.ok(S, '1.5秒の停止が、切り捨てられずに最大の間隔に入る', F.maxMs >= 1490 && F.over50 >= 1, `${F.maxMs}ms`);
    const c = r.conditions, d = r.display; rep.ok(S, '条件・画面・描画・メモリが入り、取れないものは null', !!r.build && c.stage === 'r2' && c.seed === 5 && c.view === 'cockpit' && c.quality === 'low' && c.timeOfDay === 'day' && c.weather === 'clear' && d.window === '640x360' && d.renderMin === '256x144' && d.dynamicResolution === false && r.draw.calls.min > 50 && r.draw.triangles.min > 1e4 && r.memory.estimate.textureMB > 10 && r.memory.estimate.geometryMB > 5 && (r.memory.jsHeap === null || r.memory.jsHeap.endMB > 10) && r.device.softwareRenderer === true, JSON.stringify({ c, d, m: r.memory }));
    const t = perfText(r); rep.ok(S, '貼り付け用の文章に、結果とソフトウェア描画の注意が入る。JSON は読みもどせる', /1% Low/.test(t) && /ソフトウェア描画/.test(t) && JSON.parse(JSON.stringify(r)).schema === 'minami-real-perf/1', t.slice(0, 120));
    const idle = await page.evaluate(async () => { const P = window.__real.REAL.PERF, f = P.tick; let n = 0; P.tick = function (t) { n++; return f.call(this, t); }; await new Promise(r => setTimeout(r, 1500)); P.tick = f; return { n, on: P.on, cur: P.cur }; }); rep.ok(S, '計測していないときは、記録の処理が動かない', idle.n === 0 && !idle.on && idle.cur === null, JSON.stringify(idle)); }
  rep.ok(S, 'エラーが出ない', errors.length === 0, errors.slice(0, 3).join(' / ')); await ctx.close();
  { // 自動計測の URL：条件が指定どおりになり、保存してある設定・記録を変えない
    const o = await openPage(browser, url, { viewport: { width: 844, height: 390 }, touch: true, goto: false }); await o.page.addInitScript(() => { localStorage.setItem('mdkreal_env', '"evening:fog"'); localStorage.setItem('mdkreal_dens', '"high"'); });
    await o.page.goto(url + 'real.html?q=low&bench=r5&env=night:rain2&seed=11'); await ready(o.page); await o.page.waitForFunction(() => { const P = window.__real.REAL.PERF; return P.cur && P.cur.phase; }, null, { timeout: 180000 });
    await o.page.evaluate(() => { const P = window.__real.REAL.PERF; P.prep = 1; P.run = 3; }); await o.page.waitForFunction(() => window.__real.REAL.PERF.last, null, { timeout: 180000 });
    const r = await o.page.evaluate(() => { const L = window.__real.REAL.PERF.last; return { st: L.status, why: L.reason, c: L.conditions, ls: Object.assign({}, localStorage), paused: window.__sim.STAGE.paused, card: document.getElementById('ov').innerText.slice(0, 40), env: window.__real.REAL.env }; });
    rep.ok(S, '?bench= で、指定の教習・天気・シード・交通量「中」を自動運転で計測し、結果の画面を出す', r.st === 'complete' && r.c.stage === 'r5' && r.c.timeOfDay === 'night' && r.c.weather === 'rain2' && r.c.seed === 11 && r.c.traffic === 'mid' && r.c.auto && r.paused && /計測の結果/.test(r.card), JSON.stringify(r));
    rep.ok(S, '自動計測は、保存してある時間帯・交通量・記録を変えない', r.ls.mdkreal_env === '"evening:fog"' && r.ls.mdkreal_dens === '"high"' && !('mdkreal_mdk_best' in r.ls) && !('mdkreal_mdk_guide_seen' in r.ls), JSON.stringify(Object.keys(r.ls)));
    rep.ok(S, '自動計測でエラーが出ない', o.errors.length === 0, o.errors.slice(0, 3).join(' / ')); await o.ctx.close(); }
}
