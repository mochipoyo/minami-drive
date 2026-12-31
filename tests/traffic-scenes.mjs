// 交差点・合流の固定配置の試験（Phase 13A-2）。場面ごとに「待つ」「進める」の両方の期待と、邪魔する車のいない対照を持つ。製品の教習には出ない
// 使い方：OUT=フォルダ AI=1 node traffic-scenes.mjs （AI を付けなければ今までの交通の記録だけ）。試験 suite-real-tai.mjs からも使う
import fs from 'node:fs';
import { startServer, launch } from './lib.mjs';
import { openTrack } from './track/runner.mjs';
import { installObserver } from './traffic-base.mjs';
export function installScenes() { const S = window.__sim, W = window.__real, { prep, N, put, green } = window.TB, D = S.dev;
  // 1台ずつの記録：止まった時間・いちばん強い減速・交差点を出た時刻・さいしょに入った時刻
  const go = (nm, sec, each) => { const O = window.OBS.start(nm), M = new Map(), T = []; for (let i = 0; i < sec * 60; i++) { const t = i / 60; if (each) each(t); S.step(1, 1 / 60); O.tick(1 / 60); if (window.__frame) window.__frame(t, i); for (const [v, k] of nm) { let m = M.get(k); if (!m) M.set(k, m = { in: null, out: null, still: 0, amin: 0, v0: v.v, lane: null }); if (!S.VEH.includes(v)) continue; if (v.conn && m.in === null) m.in = +t.toFixed(2); if (!v.conn && m.in !== null && m.out === null) m.out = +t.toFixed(2); if (m.out === null && v.v < 0.1) m.still += 1 / 60; if (i && m.v0 > 2.8) m.amin = Math.min(m.amin, (v.v - m.v0) * 60); m.v0 = v.v; if (i % 6 === 0) T.push([k, +t.toFixed(1), +v.x.toFixed(2), +v.z.toFixed(2), +v.h.toFixed(3), +(v.v * 3.6).toFixed(1), v.conn ? 1 : 0]); } }
    const e = O.end(), c = {}; for (const [k, m] of M) c[k] = { in: m.in, out: m.out, still: +m.still.toFixed(1), amin: +m.amin.toFixed(1) }; return { c, over: e.ev.filter(q => q.k === 'overlap').length, forced: e.ev.filter(q => /^stuck/.test(q.k)).length, ev: e.ev.filter(q => q.k !== 'stop'), track: T }; };
  const X = (n, L) => S.XWALKS.find(q => q.node === n && q.L === L); const next = (c) => c.next.dir > 0 ? c.next.road.startLeg : c.next.road.endLeg;
  window.SCN = {
    // 右折：gaps は対向車が今いる所（停止線からの距離、m）。kind は車か二輪
    right(gaps, sec = 40) { const n = prep(5), nm = new Map(), c = N(n, 'R', 'W')[0], s = N(n, 'S', 'E')[0]; green(n, 'W', 0).hold = sec; put(nm, '右折車', 'car', 'sedan', c.from, c.from.len - 34, 8, c); gaps.forEach(([d, k, v], i) => put(nm, '対向' + (i + 1), k === 'moto' ? 'moto' : 'car', k, s.from, s.from.len - d, v, s)); return go(nm, sec); },
    leftBike(back, sec = 30) { const n = prep(6), nm = new Map(), c = N(n, 'L', 'W')[0], sb = S.NET.conns.find(q => q.node === n && q.turn === 'S' && q.from === c.from); green(n, 'W', 0).hold = sec; put(nm, '左折車', 'car', 'sedan', c.from, c.from.len - 26, 5, c); if (back !== null) { const B = put(nm, '自転車', 'bike', 'bike', c.from, c.from.len - 26 - back, 5.5, sb); B.forceTurn = 'S'; B.vpref = 5.5; } return go(nm, sec); },
    ped(turn, on, sec = 45) { const n = prep(6), nm = new Map(), c = N(n, turn, 'W')[0]; green(n, 'W', 0).hold = sec; put(nm, '曲がる車', 'car', 'sedan', c.from, c.from.len - 34, 7, c); let q = null; const k = go(nm, sec, (t) => { if (on && !q && t >= 0.5) q = [W.TAI.dev.ped(X(n, next(c)), 0, 'old'), W.TAI.dev.ped(X(n, next(c)), 1, 'adult')]; if (q) for (const p of q) if (p && p.mode === 'xcross') q.t = t; }); k.pedEnd = q && q.t ? +q.t.toFixed(1) : null; return k; },
    exit(jam, sec = 50, du = 0) { const n = prep(7), nm = new Map(), c = N(n, 'S', 'W')[0], J = []; green(n, 'W', 1).hold = sec; put(nm, '直進車', 'car', 'sedan', c.from, c.from.len - 60 - du, 12, c); if (jam) for (let i = 0; i < 3; i++) { const o = put(new Map(), '', 'car', 'van', c.next, 9 + i * 7, 0, null); o.script = (v) => { v.v = 0; }; J.push(o); } return go(nm, sec, (t) => { if (t >= 20) J.forEach(o => { o.script = null; }); }); },
    merge(two, sec = 30, du = 0) { prep(8); const n = S.NET.nodeById.n143, nm = new Map(), a = S.NET.conns.find(q => q.node === n && q.turn === 'S' && q.from.inLeg === 'W' && q.from.idx === 0), b = S.NET.conns.find(q => q.node === n && q.turn === 'S' && q.from.inLeg === 'W' && q.from.idx === 1); green(n, 'W', 0).hold = sec; put(nm, '左の車', 'car', 'sedan', a.from, a.from.len - 20, 7, a); if (two) put(nm, '右の車', 'car', 'compact', b.from, b.from.len - 20 - du, 7, b); return go(nm, sec); },
    // n143 の右折車と、向かいから来る直進車（13A-1 の相互待機の場所）。gap は2台目の直進車までの間
    n143(r0, d, gap, sec = 45) { prep(8); const n = S.NET.nodeById.n143, nm = new Map(), OP = { N: 'S', S: 'N', W: 'E', E: 'W' }, c = S.NET.conns.find(q => q.node === n && q.turn === 'R' && S.NET.conns.some(p => p.node === n && p.turn === 'S' && p.from.inLeg === OP[q.from.inLeg])), s = S.NET.conns.find(p => p.node === n && p.turn === 'S' && p.from.inLeg === OP[c.from.inLeg]); green(n, c.from.inLeg, 0).hold = sec; put(nm, '右折車', 'car', 'sedan', c.from, c.from.len - r0, 7, c); put(nm, '直進1', 'car', 'van', s.from, s.from.len - d, 8, s); put(nm, '直進2', 'car', 'compact', s.from, s.from.len - d - gap, 8, s); if (s.from.len - d - gap < 3) throw new Error('n143：道が短く置けない'); return go(nm, sec); },
    // 右折の車線へ入りたい車と、となりの列（traffic-base の merge と同じ場所。du で位置をずらす）
    lane(du = 0, sp = 11, sec = 60) { const n = prep(8), nm = new Map(), c = S.NET.conns.filter(q => q.node === n && q.turn === 'R' && q.from.len > 90 && q.from.road.lanes(q.from.dir).length > 1).sort((a, b) => b.from.len - a.from.len)[0], tgt = c.from, r = tgt.road, L = r.lanes(tgt.dir), k = L.indexOf(tgt), from = k > 0 ? L[k - 1] : L[L.length - 1], u0 = tgt.len - 95; green(n, tgt.inLeg, 0); const A = put(nm, '入りたい車', 'car', 'sedan', from, from.uOf(tgt.sOf(u0 - du)), 9, null); A.next = { turn: 'R', conn: c, need: [tgt] }; A.planTurn = { road: r, dir: tgt.dir, turn: 'R' }; for (let i = 0; i < 7; i++) { const u = u0 + 22 - i * sp; if (u > 3) put(nm, '車列' + (i + 1), 'car', 'compact', tgt, u, 8, c); } let at = null; const k2 = go(nm, sec, (t) => { if (at === null && A.lane === tgt) at = +t.toFixed(1); }); k2.laneIn = at; return k2; },
    // 続きの信号（n212 → n125）：2本目の停止線の手前で、黄になる
    link(d, sec = 25) { prep(8); const n = S.NET.nodeById.n125, nm = new Map(), c = S.NET.conns.filter(q => q.node === n && q.turn === 'S' && q.from.road.def.sigLink)[0], s = S.SIGS.get(n.k); const g = c.from.inLeg === 'W' || c.from.inLeg === 'E' ? 'EW' : 'NS'; s.setPhase(g, 'Y2', 0); s.hold = 0; put(nm, '車', 'car', 'sedan', c.from, c.from.len - d, 6, c); const k = go(nm, sec); k.len = +c.from.len.toFixed(1); return k; },
    // バス停から出るバスと、後ろから来る車
    bus(on, sec = 45) { prep(9); const st = S.NET.map.busStops[0], l = st.road.lanes(st.dir)[0], nm = new Map(), u = l.uOf(st.s); let B = null; if (on) { B = put(nm, 'バス', 'car', 'bus', l, u + 1.4 - 5.2, 0, null); B.busDwell = 3; } const A = put(nm, '後ろの車', 'car', 'compact', l, u - 62, 9, null); A.noLC = true; const k = go(nm, sec); k.moved = B ? +(l.road === B.lane.road ? l.uOf(B.lane.sOf(B.u)) - u : 99).toFixed(1) : null; k.passed = +(A.lane.road === l.road ? l.uOf(A.lane.sOf(A.u)) - u : 99).toFixed(1); return k; },
    // 緊急車両：交差点へ近づく車と、横から来る救急車（赤信号でも来る）
    amb(on, sec = 40) { const n = prep(4), nm = new Map(), c = N(n, 'S', 'W')[0], s = N(n, 'S', 'S')[0]; green(n, 'W', 0).hold = sec; put(nm, '直進車', 'car', 'sedan', c.from, c.from.len - 80, 10, c); let a = null; if (on) { a = W.TAI.dev.amb(s.from, s.from.len - 38, 4); a.next = { turn: 'S', conn: s }; } const k = go(nm, sec); W.TAI.dev.ambOff(); return k; } };
}
// 場面・引数・期待（trial）。c は1台ごとの記録
export const CASES = [
  ['右折：対向車なし（対照）', 'right', [[]], (r) => r.c.右折車.out && r.c.右折車.still < .3],
  ['右折：対向車3台が続く → 待ってから曲がる', 'right', [[[30, 'compact', 11], [48, 'sedan', 11], [66, 'van', 11]]], (r) => r.c.右折車.out > r.c.対向3.in && r.c.対向3.still < .3],
  ['右折：対向車が遠い → 先に曲がる', 'right', [[[150, 'sedan', 11]]], (r) => r.c.右折車.still < .3 && r.c.右折車.out < r.c.対向1.out],
  ['右折：対向車のすぐ後ろに二輪 → 二輪も待つ', 'right', [[[30, 'van', 11], [52, 'moto', 11]]], (r) => r.c.右折車.out > r.c.対向2.in && r.c.対向2.amin > -3],
  ['右折：二輪の後ろが空いている → 二輪のあとで曲がる', 'right', [[[34, 'moto', 11], [170, 'sedan', 11]]], (r) => r.c.右折車.out < r.c.対向2.in + 4 && r.c.右折車.out > r.c.対向1.in],
  ['左折：自転車なし（対照）', 'leftBike', [null], (r) => r.c.左折車.out && r.c.左折車.still < .3],
  ['左折：左後ろ7mの自転車 → どちらも止まりこまない', 'leftBike', [7], (r) => r.c.左折車.out && r.c.自転車.out && r.c.左折車.still + r.c.自転車.still < 4],
  ['左折：自転車がずっと後ろ → 先に曲がる', 'leftBike', [38], (r) => r.c.左折車.still < .3 && r.c.左折車.out < r.c.自転車.in],
  ['左折：横断者がいる → 渡り終わってから出る', 'ped', ['L', true], (r) => r.pedEnd && r.c.曲がる車.out > r.pedEnd - 3 && r.c.曲がる車.still > .5],
  ['右折：横断者がいる → 渡り終わってから出る', 'ped', ['R', true], (r) => r.pedEnd && r.c.曲がる車.out > r.pedEnd - 3 && r.c.曲がる車.still > .5],
  ['左折：横断者なし（対照）', 'ped', ['L', false], (r) => r.c.曲がる車.out && r.c.曲がる車.still < .3],
  ['出口の渋滞 → 停止線で待ち、空いたら進む', 'exit', [true], (r) => r.c.直進車.in > 20 && r.c.直進車.out && r.c.直進車.still > 5],
  ['出口が空いている（対照）', 'exit', [false], (r) => r.c.直進車.out && r.c.直進車.still < .3],
  ['2台の同時合流 → 1台ずつ、重ならない', 'merge', [true], (r) => r.c.左の車.out && r.c.右の車.out && Math.abs(r.c.左の車.out - r.c.右の車.out) > .8],
  ['合流：1台だけ（対照）', 'merge', [false], (r) => r.c.左の車.out && r.c.左の車.still < .3],
  ['続きの信号：赤までに届かない → 早めにゆるく止まる', 'link', [32], (r) => r.c.車.still > 3],
  ['続きの信号：黄のうちに届く（対照） → 止まらず抜ける', 'link', [14], (r) => r.c.車.out && r.c.車.still < .3],
  ['バスの発進 → 後ろの車が待ち、バスが出る', 'bus', [true], (r) => r.c.バス.still > 2 && r.c.バス.in && r.c.後ろの車.in > r.c.バス.in + 1],
  ['バスなし（対照）', 'bus', [false], (r) => r.c.後ろの車.still < .3 && r.passed > 20],
  ['救急車が横から来る → 入らずに待ち、通ったら進む', 'amb', [true], (r) => r.c.直進車.still > .3 && r.c.直進車.out],
  ['救急車なし（対照）', 'amb', [false], (r) => r.c.直進車.out && r.c.直進車.still < .3]];
export const runCase = (page, [name, fn, args]) => page.evaluate(([fn, args]) => window.SCN[fn](...args), [fn, args]);
if (process.argv[1] && process.argv[1].endsWith('traffic-scenes.mjs')) { const OUT = process.env.OUT || 'results/traffic', AI = !!process.env.AI; fs.mkdirSync(OUT, { recursive: true }); const srv = await startServer(), b = await launch(), o = await openTrack(b, srv.url, '?q=low&look=classic&clock=fixed' + (AI ? '&trafficAI=trial' : '')); await o.page.evaluate(installObserver); await o.page.evaluate(installScenes); const res = [];
  for (const k of CASES) { const r = await runCase(o.page, k); let ok = false; try { ok = !!k[3](r) && !r.over && !r.forced && Object.values(r.c).every(m => m.amin > -5); } catch (e) { } res.push({ name: k[0], ok, ...r }); console.log(ok ? '✓' : '✗', k[0], JSON.stringify({ ...r, track: undefined })); }
  console.log('errors', o.errors.slice(0, 2)); fs.writeFileSync(`${OUT}/scenes_${AI ? 'trial' : 'base'}.json`, JSON.stringify(res)); await b.close(); await srv.close(); }
