// PLATEAU の建物（tools/real/plateau_to_glb.py が作る GLB）を読み込む。assets/real/plateau/manifest.json がなければ何もしない
import * as THREE from 'three';
import { fx } from '#shared';
import { styleOf, kindOf } from '#facade';
import { rng } from '#shared';
const DIR = 'assets/real/plateau/';
export async function loadManifest() { if (location.protocol === 'file:' || !window.REAL_PLATEAU) return null; try { const r = await fetch(DIR + 'manifest.json', { cache: 'no-cache' }); if (!r.ok) return null; const m = await r.json(); return m && m.version === 1 && Array.isArray(m.cells) ? m : null; } catch (e) { return null; } }
// 外観画像のある面：写真の明るさ（撮影時の影を含む）に、弱い日なた・日かげを重ねる。遠近で粗くなる分は異方性フィルタで抑える
function photoMat(src, aniso) { const t = src.map; if (t) { t.anisotropy = aniso; t.colorSpace = THREE.SRGBColorSpace; } return fx(new THREE.MeshStandardMaterial({ map: t, roughness: 0.72, metalness: 0, side: THREE.DoubleSide }), null, 'photo'); }
// 外観画像のない面：建物の用途・高さ・階数から、仮の外壁を貼る（推定）
function plainGeo(g, man) { const w = g.getAttribute('_wall'), n = w.count, b = new Float32Array(n * 4), c = new Float32Array(n * 3), e = new Float32Array(n * 2), N = g.getAttribute('normal'), cache = new Map();
  for (let i = 0; i < n; i++) { const id = w.getZ(i); let s = cache.get(id); if (!s) { const m = man.buildings[id], r = rng(id * 77 + 5), [st, col] = styleOf({ h: m.h, u: m.usage, area: 600 }, r); const fl = +m.storeys, kd = kindOf(m.h, m.usage, 600); cache.set(id, s = { st, col, seed: r() * 97, h: m.h, fl: fl > 1 && fl < 90 && m.h / fl > 2.6 && m.h / fl < 6 ? fl : 0, gk: kd === 'misc' || kd === 'shop' ? 1 : 0 }); }
    b.set([s.seed, s.h, s.st, Math.max(1, w.getX(i))], i * 4); c.set([s.col.r, s.col.g, s.col.b], i * 3); e.set([s.fl, s.gk], i * 2); if (N.getY(i) > 0.5) N.setXYZ(i, 0, 1, 0); }
  g.setAttribute('bld', new THREE.BufferAttribute(b, 4)); g.setAttribute('bcol', new THREE.BufferAttribute(c, 3)); g.setAttribute('bex', new THREE.BufferAttribute(e, 2)); return g; }
export function loadPlateau(scene, man, facade, aniso) { const L = new THREE.GLTFLoader(); const meshes = []; return Promise.all(man.cells.map(c => L.loadAsync(DIR + c.file).then(g => { g.scene.updateMatrixWorld(); const add = []; g.scene.traverse(o => { if (o.isMesh) add.push(o); });
  for (const o of add) { const plain = !!o.geometry.getAttribute('_wall'); const m = new THREE.Mesh(plain ? plainGeo(o.geometry, man) : o.geometry, plain ? facade : photoMat(o.material, aniso)); m.position.set(c.x, 0, c.z); m.updateMatrix(); m.matrixAutoUpdate = false; m.castShadow = m.receiveShadow = true; m.userData.plateau = true; scene.add(m); m.updateMatrixWorld(); meshes.push(m); } }))).then(() => meshes); }
