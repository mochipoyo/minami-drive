// PLATEAU の建物（tools/real/plateau_to_glb.py が作る GLB）を読み込む。assets/real/plateau/manifest.json がなければ何もしない
import * as THREE from 'three';
import { styleOf, kindOf, facadeMaterial } from '#facade';
import { rng } from '#shared';
const DIR = 'assets/real/plateau/';
export async function loadManifest() { if (location.protocol === 'file:' || !window.REAL_PLATEAU) return null; try { const r = await fetch(DIR + 'manifest.json', { cache: 'no-cache' }); if (!r.ok) return null; const m = await r.json(); return m && m.version === 1 && Array.isArray(m.cells) ? m : null; } catch (e) { return null; } }
// 外観画像のある面：写真の明るさ（撮影時の影を含む）に、弱い日なた・日かげを重ねる。遠近で粗くなる分は異方性フィルタで抑える
// 画像の読み込み：低・中の画質では縮めて、スマホのメモリを使い切らないようにする
function photoTex(src, aniso, scale) { let t = src.map; if (scale < 1) { const i = t.image, c = document.createElement('canvas'); c.width = Math.max(4, Math.round(i.width * scale)); c.height = Math.max(4, Math.round(i.height * scale)); const x = c.getContext('2d'); x.imageSmoothingQuality = 'high'; x.drawImage(i, 0, 0, c.width, c.height); const n = new THREE.CanvasTexture(c); n.flipY = t.flipY; t.dispose(); if (i.close) i.close(); t = n; } t.anisotropy = aniso; t.colorSpace = THREE.SRGBColorSpace; t.wrapS = t.wrapT = THREE.ClampToEdgeWrapping; return t; }
// 外観画像のない面：建物の用途・高さ・階数から、仮の外壁を貼る（推定）
export function plainGeo(g, man) { const w = g.getAttribute('_wall'), n = w.count, b = new Float32Array(n * 4), c = new Float32Array(n * 3), e = new Float32Array(n * 2), N = g.getAttribute('normal'), cache = new Map();
  for (let i = 0; i < n; i++) { const id = w.getZ(i); let s = cache.get(id); if (!s) { const m = man.buildings[id], r = rng(id * 77 + 5), [st, col] = styleOf({ h: m.h, u: m.usage, area: m.area || 600 }, r); const fl = +m.storeys, kd = kindOf(m.h, m.usage, m.area || 600); cache.set(id, s = { st, col, seed: r() * 97, h: m.h, fl: fl > 1 && fl < 90 && m.h / fl > 2.6 && m.h / fl < 6 ? fl : 0, gk: kd === 'misc' || kd === 'shop' ? 1 : kd === 'apt' ? 2 : 0 }); }
    b.set([s.seed, s.h, s.st, Math.max(1, w.getX(i))], i * 4); c.set([s.col.r, s.col.g, s.col.b], i * 3); e.set([s.fl, s.gk], i * 2); if (N.getY(i) > 0.5) N.setXYZ(i, 0, 1, 0); }
  g.setAttribute('bld', new THREE.BufferAttribute(b, 4)); g.setAttribute('bcol', new THREE.BufferAttribute(c, 3)); g.setAttribute('bex', new THREE.BufferAttribute(e, 2)); return g; }
export function loadPlateau(scene, man, facade, aniso, scale = 1, detail = 1) { const L = new THREE.GLTFLoader(); const meshes = []; // まとめたファイル（pack・at・bytes）があれば、そこから切り出す
  const packs = new Map(), get = (c) => { if (!c.pack) return L.loadAsync(DIR + c.file); if (!packs.has(c.pack)) packs.set(c.pack, fetch(DIR + c.pack + '?v=' + (man.build || '')).then(r => { if (!r.ok) throw new Error(c.pack + ' ' + r.status); return r.arrayBuffer(); })); return packs.get(c.pack).then(b => L.parseAsync(b.slice(c.at, c.at + c.bytes), '')); };
  return Promise.all(man.cells.map(c => get(c).then(g => { g.scene.updateMatrixWorld(); const add = []; g.scene.traverse(o => { if (o.isMesh) add.push(o); });
  for (const o of add) { const g2 = o.geometry, mu = g2.getAttribute('_mu'); let mt = facade; if (mu) { g2.setAttribute('uvp', g2.getAttribute('uv')); g2.setAttribute('uv', mu); mt = facadeMaterial(detail, photoTex(o.material, aniso, scale)); } const m = new THREE.Mesh(plainGeo(g2, man), mt); m.position.set(c.x, 0, c.z); m.updateMatrix(); m.matrixAutoUpdate = false; m.castShadow = m.receiveShadow = true; m.userData.plateau = true; scene.add(m); m.updateMatrixWorld(); meshes.push(m); } }))).then(() => meshes); }
