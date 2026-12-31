// 7件の問題を、配置を少しずつ変えて12通りくり返し、起きた回数を数える（Phase 13A-2）。base と trial の両方を続けて測る
// 使い方：OUT=フォルダ node traffic-repeat.mjs
import fs from 'node:fs';
import { startServer, launch } from './lib.mjs';
import { openTrack } from './track/runner.mjs';
import { installObserver } from './traffic-base.mjs';
import { installScenes, runCase } from './traffic-scenes.mjs';
const OUT = process.env.OUT || 'results/traffic'; fs.mkdirSync(OUT, { recursive: true }); const I = [...Array(12).keys()], hard = (r) => Object.values(r.c).some(m => m.amin < -4.5);
const SETS = [
  ['n143 の右折車と直進車', 'n143', I.map(i => [14 + (i % 4) * 5, 8 + Math.floor(i / 4) * 3, 10 + (i % 3)]), { 重なり: r => r.over > 0, 交差点の近くで8秒以上止まる: r => Object.values(r.c).some(m => m.still > 8), 急な減速: hard, 強制移動: r => r.forced > 0 }],
  ['n143 の2車線→1車線', 'merge', I.map(i => [true, 30, i - 5.5]), { 重なり: r => r.over > 0, 急な減速: hard }],
  ['右折：対向車3台', 'right', I.map(i => [[[24 + i * 4, 'compact', 11], [42 + i * 4, 'sedan', 11], [60 + i * 4, 'van', 11]]]), { 急な減速: hard, 重なり: r => r.over > 0 }],
  ['出口の渋滞', 'exit', I.map(i => [true, 50, i * 4]), { 急な減速: hard }],
  ['左折車と左後ろの自転車', 'leftBike', I.map(i => [4.2 + i * 1.2]), { 互いに待つ_車が止まり自転車も後ろに残る: r => r.c.左折車.still > 1 && r.c.自転車.out > r.c.左折車.out, 急な減速: hard, 重なり: r => r.over > 0 }],
  ['右折の車線へ入る', 'lane', I.map(i => [i * 2, 9 + (i % 3) * 2]), { 入れない: r => r.laneIn === null, 急な減速: hard, 重なり: r => r.over > 0 }],
  ['続きの信号の2本目の停止線', 'link', I.map(i => [22 + i * 2]), { 急な減速: hard }]];
const srv = await startServer(), b = await launch(), out = {};
for (const mode of ['base', 'trial']) { const o = await openTrack(b, srv.url, '?q=low&look=classic&clock=fixed' + (mode === 'trial' ? '&trafficAI=trial' : '')); await o.page.evaluate(installObserver); await o.page.evaluate(installScenes);
  for (const [name, fn, L, T] of SETS) { if (process.env.ONLY && !process.env.ONLY.split(',').includes(fn)) continue; const R = []; for (const a of L) R.push(await runCase(o.page, [name, fn, a])); const e = (out[name] ||= {})[mode] = { n: R.length, count: Object.fromEntries(Object.entries(T).map(([k, f]) => [k, R.filter(f).length])), worst: Math.min(...R.flatMap(r => Object.values(r.c).map(m => m.amin))), laneIn: fn === 'lane' ? R.map(r => r.laneIn) : undefined, runs: R.map((r, i) => ({ args: L[i], ev: r.ev, over: r.over, forced: r.forced, c: r.c })) }; console.log(mode, name, JSON.stringify(e.count), 'いちばん強い減速', e.worst, e.laneIn ? JSON.stringify(e.laneIn) : ''); }
  if (o.errors.length) console.log(o.errors.slice(0, 2)); await o.ctx.close(); }
fs.writeFileSync(`${OUT}/repeat.json`, JSON.stringify(out)); await b.close(); await srv.close();
