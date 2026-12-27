// 運転記録の共通の道具（Phase 12A）：同じ入力を、描画なしで、いろいろなコマの間隔で走らせて記録する。suite-real-clock.mjs と track.mjs から使う
import fs from 'node:fs';
import path from 'node:path';
import { openPage, TESTS_DIR } from '../lib.mjs';
export const TRACK = JSON.parse(fs.readFileSync(path.join(TESTS_DIR, 'track', 'scenarios.json'), 'utf8'));
const noPack = { fn: () => { window.__hold = true; const f = window.fetch; window.fetch = (u, o) => /pack\d+\.bin/.test(String(u)) ? Promise.reject(new Error('skip')) : f(u, o); } };
export async function openTrack(browser, url, q = '?q=low', o = {}) { const r = await openPage(browser, url + 'real.html' + q, { viewport: { width: 480, height: 300 }, ignore: /PLATEAU|fleet/, initScripts: [noPack], ...o }); await r.page.waitForFunction(() => window.__real && window.__sim.carAssets().ready, null, { timeout: 180000 }); await r.page.evaluate(() => window.__real.REAL.lookReady); await r.page.evaluate(install); return r; }
function install() {
  const S = window.__sim, R = window.__real.REAL, C = R.CLK, REC = R.REC;
  // コマの間隔（秒）の列。jitter は 6〜30ms を中心に、ときどき 70ms（種は固定）
  const rng = (a) => () => { a |= 0; a = a + 0x6D2B79F5 | 0; let t = Math.imul(a ^ a >>> 15, 1 | a); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; };
  const frames = (rate) => { if (rate === 'jitter') { const r = rng(77); return () => { const k = r(); return k < .04 ? .07 : .006 + r() * .024; }; } return () => 1 / rate; };
  const sum = () => { let a = 0, b = 0; for (const v of S.VEH) { a += v.x * 1.31 + v.z; b += v.v; } for (const p of S.PEDS) if (p.vis) a += p.x + p.z * 1.17; let g = 0; for (const s of S.SIGS.values()) g += s.i * 100 + s.t; return [a, b, g]; };
  // すべて終わるまで走らせる。draw：何コマごとに本当に描くか（0 は描かない）
  const drive = (dur, rate, { draw = 0, ticks = false, toEnd = false } = {}) => { const f = frames(rate), P = S.P, T = [], n0 = C.done, N = Math.round(dur / C.h); let now = 1e6, k = 0, fr = 0, fin = false; window.TRK.rev = null; const tap = REC.judge; REC.judge = function () { tap.call(this); if (toEnd && fin) return; if (ticks) T.push([P.x, P.z, P.h, P.v, P.steer, ...sum(), S.J2.score]); if (S.STAGE.over) { fin = true; const V = R.REV; window.TRK.rev = V.buf.map(b => b.t).join() + '|' + V.path.length + '|' + JSON.stringify(V.m); } };
    try { while (fr < 1e6) { if (C.mode === 'fixed' ? C.done - n0 >= N : REC.t >= dur - 1e-6) break; if (toEnd && fin) break; if (S.STAGE.paused) S.answer(); let d = f(); if (C.mode === 'fixed') { const left = N - (C.done - n0); if (left <= 6) d = Math.min(d, Math.max(0, left * C.h - C.acc)) + 1e-9; } now += d * 1000; C.sim(d, now); fr++; k++; if (draw && k % draw === 0) { R.carView(Math.min(1, C.acc / C.h)); if (C.mode === 'fixed') R.IPL.lerp(Math.min(1, C.acc / C.h)); S.render(); R.IPL.back(); } } } finally { REC.judge = tap; } return { frames: fr, T }; };
  // お手本の運転手が前の教習から持ちこす値（速度の上限など）を、毎回はじめの状態にする
  const A0 = { ...S.AUTO }; const setup = (o) => { S.auto(false); for (const k in S.AUTO) if (!(k in A0)) delete S.AUTO[k]; Object.assign(S.AUTO, A0); window.__pads = []; for (const k in S.KEY) S.KEY[k] = false; R.realClock(o.clock || 'classic'); C.reset(); C.drop = 0; C.most = 0; R.env = o.env; window.__seed = o.seed; const i = S.STAGES.findIndex(s => s.id === o.stage);
    // 既存の動き：お手本は、始めの1回だけ前の教習の車の並びを見る。1回だけ進めてから始め直し、いつも同じ並びから始める
    S.startStage(i); S.step(1, 1 / 60); S.startStage(i); C.stT = 0; };
  window.TRK = { drive,
    run(sc, o) { setup(o); for (const e of S.EVS) e.cleanup && e.cleanup(); S.EVS.length = 0; R.HZ.cur.length = 0; const P = S.P, st = sc.start; let q; if (st.road !== undefined) { const L = S.NET.byId[st.rid || 'pr1'].lanes(1), l = L[Math.min(st.lane || 0, L.length - 1)]; q = l.pos(l.uOf(st.road), 0); } else q = { x: st.lot[0], z: st.lot[1], y: 0, h: st.h };
      Object.assign(P, { x: q.x, z: q.z, y: q.y || 0, h: q.h, v: st.v, a: 0, steer: 0, steerIn: 0, th: 0, bp: 0, aLat: 0, yaw: 0, frozen: false, belt: true, gear: 'D', pbrake: false, vg: st.v > 9 ? 3 : 1 }); P.loc = S.locate(P.x, P.z, P.y); S.J.started = true;
      if (st.gear) P.gear = st.gear; if (st.pbrake) P.pbrake = true; REC.every = sc.every || 0.1; REC.begin({ scenario: sc.id }); REC.play(sc.inputs); const d = drive(sc.dur, o.rate, { ticks: true }), L = JSON.parse(JSON.stringify(REC.end())); L.inputs = undefined; return { log: L, T: d.T, frames: d.frames, clk: C.info() }; },
    auto(o) { setup(o); REC.begin({ scenario: 'auto' }); S.auto(true, {}); const d = drive(o.dur, o.rate, { draw: o.draw || 0, ticks: true, toEnd: true }), L = JSON.parse(JSON.stringify(REC.end())); S.auto(false); return { log: L, T: d.T, frames: d.frames, clk: C.info() }; } };
}
export const runTrack = (page, sc, o) => page.evaluate(([sc, o]) => window.TRK.run(sc, o), [sc, { stage: TRACK.stage, seed: TRACK.seed, ...o }]);
export const runAutoTrack = (page, o) => page.evaluate((o) => window.TRK.auto(o), o);
// 2つの記録を1計算ごとに比べる。最初にずれた計算の番号と、その状態の差を返す
export const COL = ['x', 'z', 'h', 'v', 'steer', '交通の位置の和', '交通の速さの和', '信号の和', '持ち点'];
export function firstDiff(a, b, eps = 1e-9) { const n = Math.max(a.length, b.length); for (let i = 0; i < n; i++) { if (!a[i] || !b[i]) return { tick: i, why: '回数がちがう', a: a.length, b: b.length }; for (let k = 0; k < a[i].length; k++) if (Math.abs(a[i][k] - b[i][k]) > eps) return { tick: i, col: COL[k], a: a[i][k], b: b[i][k], d: a[i].map((v, j) => v - b[i][j]) }; } return null; }
const circle = (P) => { let sx = 0, sz = 0; for (const p of P) { sx += p[0]; sz += p[1]; } const n = P.length, mx = sx / n, mz = sz / n; let uu = 0, uv = 0, vv = 0, a = 0, b = 0; for (const p of P) { const u = p[0] - mx, v = p[1] - mz, w = u * u + v * v; uu += u * u; uv += u * v; vv += v * v; a += u * w / 2; b += v * w / 2; } const D = uu * vv - uv * uv, uc = (a * vv - b * uv) / D, vc = (b * uu - a * uv) / D; return Math.sqrt(uc * uc + vc * vc + (uu + vv) / n); };
// 記録から読み取る数値。旋回半径は、後ろ半分の軌跡に円を当てはめて求める（後軸の中心と、外側の前輪を分ける）
export function measure(sc, L) { const c = Object.fromEntries(L.cols.map((k, i) => [k, i])), R = L.rows, m = { end: { x: L.result.x, z: L.result.z, h: L.result.h, v: L.result.v }, odo: L.result.odo, vmax: Math.max(...R.map(r => r[c.v])) }; const st = L.events.find(e => e.k === 'stop' && e.fromInput !== undefined); if (st) Object.assign(m, { v0: st.v0, stopInput: st.fromInput, stopInputSec: st.fromInputSec, stopForce: st.fromForce, stopForceSec: st.fromForceSec });
  if (sc.kind === 'circle') { const H = R.slice(Math.floor(R.length / 3)); m.rRear = circle(H.map(r => [r[c.rearX], r[c.rearZ]])); m.rFrontOut = circle(H.map(r => [r[c.foX], r[c.foZ]])); const t = 1.48 / 2; m.innerDiff = Math.hypot(m.rRear - t, 2.5) - (m.rRear - t); }
  if (sc.kind === 'launch') { for (const k of [30, 50]) { const r = R.find(q => q[c.v] * 3.6 >= k); m['t' + k] = r ? r[c.t] : null; } } if (sc.kind === 'hill') { const s = L.events.find(e => e.k === 'stop'); if (s) { const f = R[0], dir = Math.sign(R[5][c.x] - f[c.x]) || 1; m.back = Math.max(0, ...R.filter(r => r[c.t] >= s.t).map(r => (s.x - r[c.x]) * dir)); } }
  m.viol = L.result.log.map(q => q[0]); m.violT = L.result.log.map(q => q[1]); m.score = L.result.score; m.major = L.result.major; m.events = L.events.filter(e => e.k !== 'violate').map(e => [e.k, e.t]); return m; }
