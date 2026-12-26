// 近くで見た車と歩行者：車体の継ぎ目に穴がない、腕が肩から離れない（歩く8つの姿勢）、鏡・第三者視点で描ける、直す前にもどせる、もとのゲームの車は変えていない
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { openPage, startStage, ROOT } from './lib.mjs';
const open = async (browser, url, q = '') => { const o = await openPage(browser, url, { goto: false, viewport: { width: 640, height: 400 }, ignore: /cars\// }); await o.page.addInitScript(() => { window.__hold = true; }); return o; };
const go = async (o, url, q) => { await o.page.goto(url + 'real.html?q=high' + q); await o.page.waitForFunction(() => (window.__real && window.__sim.carAssets().ready) || document.querySelector('.bootErr'), null, { timeout: 180000 }); };
// 車体の開いたふち（1つの三角形にしか使われていない辺）のうち、窓の高さにあるものから、ガラスのふちまでの距離。すき間がなければ 0 になる
const SEAM = () => { const R = window.__real.REAL, T = window.THREE, out = {};
  const edges = (g, pick) => { const p = g.attributes.position, c = g.attributes.color, ix = g.index, n = ix ? ix.count : p.count, at = (i) => ix ? ix.getX(i) : i, key = (i) => [p.getX(i), p.getY(i), p.getZ(i)].map(v => Math.round(v * 5000)).join(), E = new Map();
    for (let i = 0; i < n; i += 3) { const t = [at(i), at(i + 1), at(i + 2)]; if (pick && !t.every(k => pick(c, k))) continue; for (let k = 0; k < 3; k++) { const a = t[k], b = t[(k + 1) % 3], ka = key(a), kb = key(b); if (ka === kb) continue; const id = ka < kb ? ka + '|' + kb : kb + '|' + ka; const e = E.get(id); if (e) e.n++; else E.set(id, { n: 1, a, b }); } }
    return [...E.values()].filter(e => e.n === 1).map(e => [e.a, e.b].map(i => new T.Vector3(p.getX(i), p.getY(i), p.getZ(i)))); };
  const C = window.__real.gfx; for (const [k, A] of Object.entries(R.CARASSET.geo)) { out[k] = []; for (const l of [0, 1]) { const cn = (c, i) => { const m = c.array instanceof Float32Array ? 1 : c.array.BYTES_PER_ELEMENT === 1 ? 255 : 65535, v = [c.getX(i) / m, c.getY(i) / m, c.getZ(i) / m]; return Math.hypot(v[0] - .01, v[1] - .0177, v[2] - .0273) < .012; };
      const gl = edges(A.detail[l], cn); let wmin = 1e9, wmax = -1e9; const box = new T.Box3(); for (const e of gl) for (const q of e) box.expandByPoint(q); const seg = gl.map(e => new T.Line3(e[0], e[1])), q = new T.Vector3(); let mx = 0, n = 0;
      for (const e of edges(A.body[l])) { const m = e[0].clone().add(e[1]).multiplyScalar(.5); if (m.y < box.min.y - .02 || Math.abs(m.x) > R.CARASSET.dim[k] / 2 + .01) continue; n++; let d = 1e9; for (const s of seg) { s.closestPointToPoint(m, true, q); d = Math.min(d, q.distanceTo(m)); } mx = Math.max(mx, d); } out[k].push([n, +(mx * 1000).toFixed(1)]); } } return out; };
// 肩の高さで、体を横に貫く直線が通る「中身のある区間」の数。腕が胴とつながっていれば1つ、離れていれば3つ
const ARMS = () => { const R = window.__real.REAL, T = window.THREE, mat = new T.MeshBasicMaterial({ side: T.DoubleSide }), out = {};
  for (const kind in R.PEDKIND) { const K = R.PEDKIND[kind], s = K.h / 1.7, G = new T.Group(); const body = new T.Mesh(R.pedGeo(kind, 0x111111, 0x222222, 0), mat), hip = [-1, 1].map(x => { const l = new T.Mesh(R.legGeo(kind, 0x222222), mat); l.position.set(x * .11 * s, .82 * s, 0); G.add(l); return [x, l]; }); G.add(body); let worst = 0, leg = 0;
    for (let i = 0; i < 8; i++) { const a = Math.sin(i * Math.PI / 4) * .5; for (const [x, l] of hip) l.rotation.x = x * a; G.updateMatrixWorld(true);
      const spans = (y, z) => { const h = new T.Raycaster(new T.Vector3(-2, y, z), new T.Vector3(1, 0, 0)).intersectObject(G, true); let d = 0, n = 0; for (const q of h) { const inn = q.face.normal.clone().transformDirection(q.object.matrixWorld).x < 0; if (inn) { if (d === 0) n++; d++; } else d--; } return n; };
      worst = Math.max(worst, spans(1.315 * s, .0013)); leg = Math.max(leg, spans(.8 * s, .0013) > 3 ? 1 : 0); } out[kind] = [worst, leg]; } return out; };
export default async function ({ browser, url, rep }) {
  const S = 'real-near'; const DIM = "window.__real.REAL.CARASSET.dim={kei:1.47,compact:1.69,sedan:1.78,van:1.70,suv:1.85,taxi:1.70,police:1.80,truck:1.72,big:2.49,bus:2.49,amb:1.89}";
  const o = await open(browser, url); await go(o, url, ''); await o.page.evaluate(DIM);
  const st = await o.page.evaluate(() => ({ a: window.__sim.carAssets(), u: window.__real.REAL.CARASSET.urls.kei })); rep.ok(S, 'REAL 専用の車が11車種とも読み込める', st.a.loaded === 11 && st.a.errors === 0 && /assets\/real\/cars\/kei/.test(st.u), JSON.stringify(st));
  const seam = await o.page.evaluate(SEAM); rep.ok(S, '窓と屋根・柱の境目のすき間が 1mm 以下（11車種・近く用と遠く用）', Object.keys(seam).length === 11 && Object.values(seam).flat().every(v => v[0] > 8 && v[1] <= 1), JSON.stringify(seam));
  const dim = await o.page.evaluate(() => { const T = window.THREE, R = window.__real.REAL, out = {}; for (const k in R.CARASSET.dim) { const m = R.makeCar(k, 0xffffff), b = new T.Box3().setFromObject(m.body); out[k] = [m.L, +(b.max.z - b.min.z).toFixed(2), m.W, +(b.max.x - b.min.x).toFixed(2), !!m.glb && m.lights.geometry.attributes.ltype.count > 0]; } return out; });
  rep.ok(S, '車の長さが今までと同じ（車体と当たり判定の差が3%以内）で、灯火がある', Object.entries(dim).every(([k, v]) => v[4] && (/truck|big/.test(k) || Math.abs(v[0] - v[1]) / v[0] < 0.03)), JSON.stringify(dim));
  const arm = await o.page.evaluate(ARMS); rep.ok(S, '歩く8つの姿勢で、両腕が肩につながっている（全種類の歩行者）', Object.values(arm).every(v => v[0] === 1), JSON.stringify(arm));
  await o.page.evaluate(() => window.__real.gfx.setPixelRatio(0.5)); await startStage(o.page, 'r1', { seed: 7 });
  const v = await o.page.evaluate(() => { const S = window.__sim, g = window.__real.gfx; S.auto(true, {}); for (let i = 0; i < 240; i++) S.step(1); const r = {}; for (const w of ['cockpit', 'chase']) { S.setView(w); S.render(); S.render(); r[w] = g.stats().calls; } r.gl = g.renderer.getContext().getError(); r.near = S.VEH.filter(q => q.m.glb).length; return r; });
  rep.ok(S, '運転席（ミラーつき）と第三者視点で描ける', v.cockpit > 100 && v.chase > 100 && v.gl === 0 && v.near > 0, JSON.stringify(v)); rep.ok(S, 'エラーが出ない', o.errors.length === 0, o.errors.slice(0, 3).join(' / ')); await o.ctx.close();
  { const p = await open(browser, url); await go(p, url, '&near=old'); await p.page.evaluate(DIM); const a = await p.page.evaluate(SEAM), b = await p.page.evaluate(ARMS), u = await p.page.evaluate(() => window.__real.REAL.CARASSET.urls || null);
    rep.ok(S, '?near=old で直す前の車と歩行者にもどせる（この検査は、直す前の穴と腕の離れを見つけられる）', !u && a.kei[0][1] > 20 && a.compact[0][1] > 20 && Object.values(b).some(v => v[0] === 3), JSON.stringify({ kei: a.kei, compact: a.compact, bus: a.bus, b })); await p.ctx.close(); }
  { const p = await open(browser, url); await p.page.route('**/cars/**', r => r.abort()); await go(p, url, ''); const r = await p.page.evaluate(() => { const S = window.__sim, st = S.carAssets(); S.startStage(S.STAGES.findIndex(s => s.id === 'r1')); for (let i = 0; i < 60; i++) S.step(1); S.render(); return { st, n: S.VEH.filter(v => v.m.glb).length }; });
    rep.ok(S, '車のファイルが読めなくても、代わりの形で走れる', r.st.state === 'off' && r.n === 0 && !p.errors.filter(e => /pageerror/.test(e)).length, JSON.stringify(r)); await p.ctx.close(); }
  const h = crypto.createHash('sha1'); for (const f of fs.readdirSync(path.join(ROOT, 'assets/cars')).sort()) h.update(fs.readFileSync(path.join(ROOT, 'assets/cars', f))); const d = h.digest('hex').slice(0, 12); rep.ok(S, 'もとのゲームの車のファイル（assets/cars/）は変わっていない', d === '8fa602aea521', d);
}
