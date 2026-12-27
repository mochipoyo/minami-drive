// REAL の採点つきの全コースを、お手本の自動運転で走らせる：今までの方式（60Hz）と、固定刻み（30Hz・ゆらぎ）で、合否・違反・できごとを比べる
// 使い方：cd tests && node track-courses.mjs   （地域は REGION=yokohama_mm）
import { startServer, launch, sleep } from './lib.mjs';
import { openTrack, runAutoTrack, firstDiff } from './track/runner.mjs';
const srv = await startServer(), b = await launch(), rg = process.env.REGION, o = await openTrack(b, srv.url, '?q=low' + (rg ? '&region=' + rg : '')); const ids = process.env.IDS ? process.env.IDS.split(',') : await o.page.evaluate(() => window.__sim.STAGES.filter(s => s.map === 'real' && s.scoring !== false && s.id !== 'r3').map(s => s.id)); let bad = 0;
for (const id of ids) { const R = []; for (const [clock, rate] of [['classic', 60], ['fixed', 30], ['fixed', 'jitter']]) { R.push(await runAutoTrack(o.page, { stage: id, seed: 11, env: 'day:clear', clock, rate, dur: 300 })); await sleep(1300); await o.page.evaluate(() => { document.getElementById('ov').hidden = true; }); }
  const s = (r) => JSON.stringify([r.log.result.score, r.log.result.major, r.log.result.over, r.log.result.log, r.log.result.hazards]), d = firstDiff(R[1].T, R[2].T), c = firstDiff(R[0].T, R[1].T); if (d || s(R[0]) !== s(R[1])) bad++; console.log(id, d ? 'NG ' + JSON.stringify(d) : '固定どうし一致', c ? 'classic60と相違 ' + JSON.stringify(c).slice(0, 160) : 'classic60とも一致', s(R[1]).slice(0, 200)); }
console.log(bad ? `${bad} コースでちがい` : `${ids.length} コースすべて一致`, o.errors.slice(0, 3)); await b.close(); await srv.close();
