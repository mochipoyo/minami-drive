// 新旧の車の動きの比較（Phase 12B）：今までのモデル（classic）と四輪モデル（four）に、同じ入力を固定刻みで与えて比べる
// 使い方：cd tests && node phys-compare.mjs   （結果は results/phys/。OUT=フォルダ で変更、SC=lane50 で一部だけ）
import fs from 'node:fs';
import path from 'node:path';
import { startServer, launch, TESTS_DIR } from './lib.mjs';
import { TRACK, openTrack, runTrack, measure, firstDiff } from './track/runner.mjs';
export const T2 = JSON.parse(fs.readFileSync(path.join(TESTS_DIR, 'track', 'scenarios_12b.json'), 'utf8')).scenarios;
export function meas2(sc, L) { const c = Object.fromEntries(L.cols.map((k, i) => [k, i])), R = L.rows.filter((r, i) => !i || r[0] > L.rows[i - 1][0]), m = measure(sc, L), at = (t) => R.find(r => r[c.t] >= t - 1e-6) || R.at(-1), last = R.at(-1), z0 = R[0][c.z], lat = R.map(r => Math.abs(r[c.z] - z0));
  m.vEnd = last[c.v]; if (sc.kind === 'creep') { m.vSteady = last[c.v]; const r = R.find(q => q[c.v] > .9 * last[c.v]); m.t90 = r ? r[c.t] : null; } if (sc.kind === 'coast') m.dec = (R[0][c.v] - at(4)[c.v]) / 4; if (sc.kind === 'acc') for (const k of [40, 60, 100]) { const r = R.find(q => q[c.v] * 3.6 >= k); m['t' + k] = r ? r[c.t] - .5 : null; }
  const yr = R.map((r, i) => i ? (r[c.h] - R[i - 1][c.h]) * 60 : 0); if (sc.kind === 'lane') { m.lat = lat.at(-1); m.latMax = Math.max(...lat); m.ayMax = Math.max(...yr.map((w, i) => Math.abs(w * R[i][c.v]))); const e = R.findIndex(r => r[c.t] >= 4.02); m.settle = yr.slice(e).findIndex((_, i) => yr.slice(e + i).every(q => Math.abs(q) < .005)) / 60; m.hEnd = last[c.h] - R[0][c.h]; }
  if (sc.kind === 'step') { const e = yr.at(-1); m.yr = e; m.ay = e * last[c.v]; m.over = Math.max(...yr) / e - 1; const r = R.findIndex((q, i) => q[c.t] >= 1 && yr[i] >= .9 * e); m.rise = R[r][c.t] - 1; } if (sc.kind === 'stop') { m.drift = Math.abs(last[c.z] - z0); m.dh = Math.abs(last[c.h] - R[0][c.h]); } return m; }
if (process.argv[1] && process.argv[1].endsWith('phys-compare.mjs')) {
  const OUT = path.resolve(process.env.OUT || 'results/phys'); fs.mkdirSync(OUT, { recursive: true }); const srv = await startServer(), b = await launch(), P = { classic: await openTrack(b, srv.url, '?q=low&phys=classic&track=1'), four: await openTrack(b, srv.url, '?q=low&phys=four') }, runs = {}, first = [];
  const list = [...T2, ...TRACK.scenarios.map(s => ({ ...s, band: '12A', envs: 1 }))].filter(s => !process.env.SC || process.env.SC.split(',').includes(s.id));
  for (const sc of list) for (const env of sc.envs ? TRACK.envs : ['day:clear']) for (const k of ['classic', 'four']) { const x = await runTrack(P[k].page, sc, { clock: 'fixed', rate: 60, env }); runs[`${sc.id}|${env}|${k}`] = (sc.band === '12A' ? measure : meas2)(sc, x.log); if (k === 'four') for (const r of [30, 120, 'jitter']) { const y = await runTrack(P[k].page, sc, { clock: 'fixed', rate: r, env }), d = firstDiff(x.T, y.T); if (d) first.push([sc.id, env, r, d]); } }
  fs.writeFileSync(path.join(OUT, 'phys.json'), JSON.stringify({ build: await P.four.page.evaluate(() => window.REAL_BUILD), runs, firstDiff: first }, (k, v) => typeof v === 'number' ? +v.toFixed(4) : v, 1));
  for (const sc of list) for (const env of sc.envs ? TRACK.envs : ['day:clear']) { const q = (k) => { const { end, events, violT, ...m } = runs[`${sc.id}|${env}|${k}`]; return JSON.stringify(m, (a, v) => typeof v === 'number' ? +v.toFixed(3) : v); }; console.log(sc.id, env, '\n   C', q('classic'), '\n   F', q('four')); }
  console.log('四輪モデルのコマの間隔による差：', first.length, first.slice(0, 2), P.classic.errors, P.four.errors); await b.close(); await srv.close(); }
