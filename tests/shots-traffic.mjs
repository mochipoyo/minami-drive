// 比較の連続画像・動画の元（Phase 13A-2）：同じ配置・同じシードを、今までの交通（base）と試験（trial）で、上からの固定カメラで撮る
// 使い方：OUT=フォルダ node shots-traffic.mjs   ONLY=merge,jam   動画の元も撮る：VIDEO=1（毎秒8コマ）
import fs from 'node:fs';
import { startServer, launch } from './lib.mjs';
import { openTrack } from './track/runner.mjs';
import { installObserver } from './traffic-base.mjs';
import { installScenes } from './traffic-scenes.mjs';
const OUT = process.env.OUT || 'results/traffic-shots', ONLY = process.env.ONLY && process.env.ONLY.split(','), FPS = process.env.VIDEO ? 8 : 0; fs.mkdirSync(OUT, { recursive: true });
// [名前, 種類, 引数, カメラ（位置→見る所）, 画像の時刻（秒）, 動画の範囲（秒）]
const SHOTS = [
  ['merge', 'scene', ['merge', [true, 9]], [-372, 30, -140, -357, 0, -167], [2.2, 3.2, 4.2, 5.2], [0.5, 7.5]],
  ['bike', 'scene', ['leftBike', [7, 20]], [-592, 13, -258, -572, 0, -236], [3, 5.5, 8, 12], [2, 13]],
  ['jam', 'scene', ['exit', [true, 34]], [-592, 46, -246, -576, 0, -228], [3, 4.6, 12, 28], [0.5, 31]],
  ['right', 'scene', ['right', [[[30, 'compact', 11], [48, 'sedan', 11], [66, 'van', 11]], 18]], [-575, 32, -262, -552, 0, -228], [3, 5, 8, 12], [2, 12]],
  ['n143', 'natural', ['r1', 7, 'high', 50], [-376, 40, -136, -354, 0, -165], [12, 20, 30, 46], [32, 47]],
  ['rest', 'natural', ['r2', 3, 'high', 47], [-392, 16, -160, -372, 0, -180], [43.5, 44.1, 44.6, 45.6], [40, 46.5]]]; /* 残る課題：出口の空きがなくなるのが遅れて分かった車の、強めの減速（trial の 44.3 秒） */
const srv = await startServer(), b = await launch(), log = [];
for (const mode of ['base', 'trial']) { const o = await openTrack(b, srv.url, '?q=mid&look=new&clock=fixed&street=pilot&poles=fit' + (mode === 'trial' ? '&trafficAI=trial' : ''), { viewport: process.env.VIDEO ? { width: 800, height: 450 } : { width: 960, height: 540 }, initScripts: [{ fn: () => { window.__hold = true; } }] }); await o.page.evaluate(() => Promise.all([window.__real.REAL.lookReady, window.__real.REAL.streetReady])); await o.page.evaluate(installObserver); await o.page.evaluate(installScenes); await o.page.evaluate(() => { window.__taiTest = true; for (const e of document.querySelectorAll('body > *')) if (!e.querySelector('canvas') && e.tagName !== 'CANVAS') e.style.visibility = 'hidden'; });
  for (const [n, kind, a, cam, at, vid] of SHOTS) { if (ONLY && !ONLY.includes(n)) continue; const t0 = Date.now(); let nf = 0; await o.page.exposeFunction('__save_' + n + mode, (name, d) => { fs.writeFileSync(`${OUT}/${name}.jpg`, Buffer.from(d.split(',')[1], 'base64')); nf++; });
    await o.page.evaluate(async ([n, kind, a, cam, at, vid, fps, mode]) => { const S = window.__sim, W = window.__real, R = W.REAL, g = W.gfx, cv = [...document.querySelectorAll('canvas')].sort((p, q) => q.width * q.height - p.width * p.height)[0], Q = []; let first = true; if (g.city.stream) for (let k = 0; k < 150; k++) { g.city.stream.update({ x: cam[3], z: cam[5], h: 0, v: 0 }, g.cam); await new Promise(r => setTimeout(r, 40)); } const T = at.map(t => [Math.round(t * 60), `${n}_${mode}_t${t}`]); if (fps) for (let i = 0; i < (vid[1] - vid[0]) * fps; i++) T.push([Math.round((vid[0] + i / fps) * 60), `v_${n}_${mode}_${String(i).padStart(4, '0')}`]);
      const shot = (i) => { const L = T.filter(q => q[0] === i); if (!L.length) return; R.free = { x: cam[0], y: cam[1], z: cam[2], tx: cam[3], ty: cam[4], tz: cam[5], fov: 48 }; g.actors.dt = 1 / 60; g.snapExposure = first; const P = S.P, x0 = P.x, z0 = P.z; P.x = cam[3]; P.z = cam[5]; /* 絵の読み込みと表示の範囲だけ、自分の車がここにいることにする（描いたらもどす） */ S.VEH.forEach(v => { if (!v.hidden) v.m.grp.visible = true; }); for (let k = 0; k < (first ? 6 : 2); k++) S.render(); P.x = x0; P.z = z0; first = false; g.snapExposure = false; const d = cv.toDataURL('image/jpeg', 0.9); for (const q of L) Q.push([q[1], d]); };
      if (kind === 'scene') { window.__frame = (t, i) => shot(i); window.SCN[a[0]](...a[1]); window.__frame = null; } else { window.__probe = (t) => shot(Math.round(t * 60)); window.NATURAL(...a); window.__probe = null; } R.free = null; for (const [k, d] of Q) await window['__save_' + n + mode](k, d); }, [n, kind, a, cam, at, vid, FPS, mode]); console.log(n, mode, nf, ((Date.now() - t0) / 1000).toFixed(0) + 's'); log.push({ name: n, mode, kind, args: a, cam, at, vid, fps: FPS }); }
  if (o.errors.length) console.log(o.errors.slice(0, 2)); await o.ctx.close(); }
fs.writeFileSync(`${OUT}/conditions.json`, JSON.stringify(log, null, 1)); await b.close(); await srv.close();
