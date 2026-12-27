// 車の描画（Phase 11B）：assets/real/fleet/（自作の11車種・3段階）を、車種と段階ごとにまとめて描く。
// 位置・向き・灯火の状態は、既存の車（makeCar の grp と st）から毎フレーム写すだけ。当たり判定・交通・採点には触れない
import * as THREE from 'three';
import { fx, U } from '#shared';
import { LOD, MAIN, MIRROR, pickLod, pxOf } from '#lod';
// 材質の番号 → 色・粗さ・金属らしさ（tools/cars/gen_cars_11b.py と同じ順）。色は線形
const MATS = [[1, 1, 1, .42, .15], [.012, .015, .017, .04, 0], [.013, .013, .014, .92, 0], [.020, .021, .022, .70, 0], [.62, .64, .66, .16, 1], [.44, .46, .48, .30, .9], [.022, .022, .024, .85, 0], [.060, .058, .055, .95, 0], [.80, .80, .77, .5, 0], [.78, .56, .04, .5, 0], [.02, .20, .06, .5, 0], [.62, .64, .66, .10, .2], [.26, .008, .008, .14, 0], [.42, .17, .02, .14, 0], [.42, .17, .02, .14, 0], [.50, .50, .50, .14, 0], [.30, .010, .010, .12, 0], [.05, .04, .02, .4, 0], [.62, .62, .60, .55, .1], [.70, .45, .03, .35, 0], [.55, .02, .02, .45, 0], [.10, .11, .14, .9, 0], [.42, .25, .17, .65, 0], [.018, .014, .011, .75, 0], [.030, .032, .034, .22, .3], [.010, .010, .011, .38, 0]];
export async function loadFleet(base, ver = '') {
  const get = async (f) => { const r = await fetch(`${base}${f}?v=${ver}`); if (!r.ok) throw new Error(f + ' ' + r.status); return r; };
  const [man, buf] = await Promise.all([get('fleet.json').then(r => r.json()), get('fleet.bin').then(r => r.arrayBuffer())]); if (man.version !== 1) throw new Error('fleet version'); return { man, buf };
}
export function createFleet({ scene, q, data, env }) {
  const { man, buf } = data, cfg = LOD[q], K = man.scale; const lut = MATS.map(m => new THREE.Vector4(m[0], m[1], m[2], m[3])), met = MATS.map(m => m[4]);
  // ---- 形：頂点は全段階で共通の並び。近景だけ、透ける窓を別に描く ----
  const geos = {}; for (const [kind, c] of Object.entries(man.cars)) geos[kind] = c.lod.map((l) => {
    const src = new Int16Array(buf, l.v, l.nv * 6), by = new Uint8Array(buf, l.v, l.nv * 12), P = new Int16Array(l.nv * 4), A = new Int16Array(l.nv * 2), N = new Int8Array(l.nv * 4), nb = new Int8Array(buf, l.v, l.nv * 12);
    for (let i = 0; i < l.nv; i++) { P[i * 4] = src[i * 6]; P[i * 4 + 1] = src[i * 6 + 1]; P[i * 4 + 2] = src[i * 6 + 2]; A[i * 2] = src[i * 6 + 3]; A[i * 2 + 1] = by[i * 12 + 11]; N[i * 4] = nb[i * 12 + 8]; N[i * 4 + 1] = nb[i * 12 + 9]; N[i * 4 + 2] = nb[i * 12 + 10]; }
    const at = { position: new THREE.BufferAttribute(P, 4, true), normal: new THREE.BufferAttribute(N, 4, true), am: new THREE.BufferAttribute(A, 2, false) }, ix = new Uint16Array(buf, l.i, l.op + l.gl);
    const mk = (a, n) => { if (!n) return null; const g = new THREE.BufferGeometry(); for (const k in at) g.setAttribute(k, at[k]); g.setIndex(new THREE.BufferAttribute(ix.slice(a, a + n), 1)); g.boundingSphere = new THREE.Sphere(new THREE.Vector3(), 2); return g; }; return { op: mk(0, l.op), gl: mk(l.op, l.gl) }; });
  // ---- 材質 ----
  const VS = (glass, near) => (sh) => { sh.uniforms.uLut = { value: lut }; sh.uniforms.uMet = { value: met }; sh.uniforms.uTr = { value: 0.31 / K };
    sh.vertexShader = sh.vertexShader.replace('#include <common>', `#include <common>
attribute vec2 am; attribute vec4 iC; attribute vec4 iS; uniform vec4 uLut[26]; uniform float uMet[26]; uniform float uNight; varying vec4 vPa; varying vec4 vPb; varying vec3 vEm;
bool bitOn(float s, float b) { return mod(floor(s / b + .001), 2.) > .5; }`)
      .replace('#include <beginnormal_vertex>', `#include <beginnormal_vertex>
 float mid = am.y; float wz = am.x / 32767.; bool whl = abs(am.x) > .5; vec2 wsp = vec2(1., 0.), wst = vec2(1., 0.);
 if (whl) { wsp = vec2(cos(iS.x), sin(iS.x)); objectNormal.yz = mat2(wsp.x, wsp.y, -wsp.y, wsp.x) * objectNormal.yz; if (wz < 0.) { wst = vec2(cos(iS.y), sin(iS.y)); objectNormal.xz = mat2(wst.x, wst.y, -wst.y, wst.x) * objectNormal.xz; } }`)
      .replace('#include <begin_vertex>', `vec3 transformed = vec3(position);
 if (whl) { vec2 c = vec2(iS.z, wz); transformed.yz = mat2(wsp.x, wsp.y, -wsp.y, wsp.x) * (transformed.yz - c) + c; if (wz < 0.) { vec2 p = vec2(sign(position.x) * iS.w, wz); transformed.xz = mat2(wst.x, wst.y, -wst.y, wst.x) * (transformed.xz - p) + p; } }
 float st = iC.w; if (mid > 20.5 && mid < 23.5 && !bitOn(st, 256.)) transformed = vec3(0., .05, 0.);
 int mi = int(mid + .5); vec4 L = uLut[mi]; vPb = vec4(L.w, uMet[mi], mid, st); vPa = vec4(L.rgb, 0.); if (mi == 0) { vPa = vec4(iC.rgb, 1.); vPb.x = .40; } if (mi == 21) vPa.rgb = mix(vec3(.05, .07, .12), vec3(.32, .30, .27), fract(st * .37 + iC.r * 7.));
 vEm = vec3(0.); float day = 1. - .55 * uNight;
 if (mi == 11 && bitOn(st, 1.)) vEm = vec3(9., 8.7, 8.); else if (mi == 12) vEm = bitOn(st, 2.) ? vec3(1.9, .016, .010) * day : bitOn(st, 64.) ? vec3(.75, .02, .012) : vec3(0.); else if ((mi == 13 && bitOn(st, 4.)) || (mi == 14 && bitOn(st, 8.))) vEm = vec3(3.2, .95, .02); else if (mi == 15 && bitOn(st, 128.)) vEm = vec3(5.); else if (mi == 16) vEm = bitOn(st, 16.) ? vec3(9., .2, .15) : bitOn(st, 32.) ? vec3(1.2, .03, .02) : vec3(0.); else if (mi == 17) vEm = vec3(1.1, .85, .35) * (.25 + .5 * uNight); else if (mi == 19) vEm = vec3(.9, .55, .06) * uNight;`);
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec4 vPa; varying vec4 vPb; varying vec3 vEm;')
      .replace('#include <color_fragment>', glass ? 'diffuseColor.rgb = vec3(.010,.014,.015);' : `diffuseColor.rgb = vPa.rgb;${near ? ' if (!gl_FrontFacing) diffuseColor.rgb = vec3(.030);' : ''}`)
      .replace('#include <roughnessmap_fragment>', `float roughnessFactor = ${glass ? '.03' : 'vPb.x'};`).replace('#include <metalnessmap_fragment>', `float metalnessFactor = ${glass ? '0.' : 'vPb.y'};`)
      .replace('#include <emissivemap_fragment>', 'totalEmissiveRadiance += vEm;');
    if (!glass) sh.fragmentShader = sh.fragmentShader.replace('#include <lights_physical_fragment>', `#include <lights_physical_fragment>\n#ifdef USE_CLEARCOAT\n material.clearcoat *= vPa.a${near ? ' * (gl_FrontFacing ? 1. : 0.)' : ''};\n#endif`);
    else sh.fragmentShader = sh.fragmentShader.replace('#include <opaque_fragment>', 'float gF = pow(1. - abs(dot(normalize(vViewPosition), normal)), 4.); float gA = mix(.50, .92, gF); gl_FragColor = vec4(totalDiffuse * gA + totalSpecular, gA);'); };
  const std = (o) => q === 'low' ? new THREE.MeshStandardMaterial(o) : new THREE.MeshPhysicalMaterial(Object.assign({ clearcoat: 1, clearcoatRoughness: 0.04 }, o));
  const mNear = fx(std({ side: THREE.DoubleSide }), VS(false, true), 'fleetN'), mFar = fx(std({}), VS(false, false), 'fleetF');
  const mGlass = fx(new THREE.MeshStandardMaterial({ transparent: true, depthWrite: false, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor }), VS(true, false), 'fleetG');
  // ---- まとめ描きの入れ物。数が足りなくなったら倍に作り直す ----
  const root = new THREE.Group(); root.matrixAutoUpdate = false; scene.add(root); const sets = new Map();
  function set(kind, lod, layer) { const k = kind + lod + (layer === MIRROR ? 'm' : ''); let s = sets.get(k); if (!s) { s = { kind, lod, layer, cap: 0, n: 0, ms: [] }; sets.set(k, s); grow(s, 8); } return s; }
  function grow(s, cap) { const old = s.M; s.cap = cap; s.M = new THREE.InstancedBufferAttribute(new Float32Array(cap * 16), 16); s.C = new THREE.InstancedBufferAttribute(new Float32Array(cap * 4), 4); s.S = new THREE.InstancedBufferAttribute(new Float32Array(cap * 4), 4); for (const a of [s.M, s.C, s.S]) a.setUsage(THREE.DynamicDrawUsage); if (old) { s.M.array.set(old.array); s.C.array.set(s.oC.array); s.S.array.set(s.oS.array); } s.oC = s.C; s.oS = s.S;
    for (const m of s.ms) { root.remove(m); m.geometry.dispose(); m.dispose(); } s.ms = []; const G = geos[s.kind][s.lod]; for (const [g, mt] of [[G.op, s.lod === 0 ? mNear : mFar], [G.gl, mGlass]]) { if (!g) continue; const h = new THREE.BufferGeometry(); for (const k in g.attributes) h.setAttribute(k, g.attributes[k]); h.setIndex(g.index); h.boundingSphere = g.boundingSphere; h.setAttribute('iC', s.C); h.setAttribute('iS', s.S); const m = new THREE.InstancedMesh(h, mt, 0); m.instanceMatrix = s.M; m.frustumCulled = false; m.matrixAutoUpdate = false; m.castShadow = mt !== mGlass && s.layer === MAIN; m.receiveShadow = mt !== mGlass; m.layers.set(s.layer); m.renderOrder = mt === mGlass ? 6 : 0; m.visible = false; root.add(m); s.ms.push(m); } }
  // ---- 接地の影：車体の下を、路面の傾きに沿った1枚で暗くする ----
  const SH = 160, shG = new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2), shM = new THREE.InstancedMesh(shG, contactMat(false), SH); shM.count = 0; shM.frustumCulled = false; shM.matrixAutoUpdate = false; shM.renderOrder = 3.5; shM.instanceMatrix.setUsage(THREE.DynamicDrawUsage); scene.add(shM);
  const st8 = new WeakMap(), Mx = new THREE.Matrix4(), V = new THREE.Vector3(), Sp = new THREE.Sphere(), Fr = new THREE.Frustum(), PM = new THREE.Matrix4(), Sc = new THREE.Matrix4().makeScale(K, K, K), stat = { near: 0, mid: 0, far: 0, mirror: 0 };
  function put(s, m, c, bits, w, car) { if (s.n >= s.cap) grow(s, s.cap * 2); const i = s.n++; Mx.fromArray(m).multiply(Sc).toArray(s.M.array, i * 16); const a = s.C.array, b = s.S.array; a[i * 4] = c[0]; a[i * 4 + 1] = c[1]; a[i * 4 + 2] = c[2]; a[i * 4 + 3] = bits; b[i * 4] = w.spin; b[i * 4 + 1] = w.steer; b[i * 4 + 2] = car.tr / K; b[i * 4 + 3] = (car.W / 2 - 0.12) / K; }
  const api = { root, contact: shM, cfg, stat, has: (k) => !!geos[k], state: (m) => st8.get(m), sets,
    // list：[{ m（makeCar の戻り値）, driver（人が乗っているか）, steer }]
    update(list, cam, H, mirrors, dt, small = []) { for (const s of sets.values()) s.n = 0; cam.updateMatrixWorld(); Fr.setFromProjectionMatrix(PM.multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse)); stat.near = stat.mid = stat.far = stat.mirror = 0; let ns = 0; const shade = (e, sx, sz) => { if (ns >= SH) return; const n = ns++ * 16, a = shM.instanceMatrix.array; for (let k = 0; k < 16; k++) a[n + k] = e[k]; for (let k = 0; k < 3; k++) { a[n + k] *= sx; a[n + 8 + k] *= sz; } a[n + 13] += 0.022; };
      for (const o of list) { const m = o.m, car = man.cars[m.type]; if (!car) continue; const e = m.grp.matrixWorld.elements, x = e[12], y = e[13], z = e[14]; let w = st8.get(m); if (!w) { const c = new THREE.Color(m.color === undefined ? 0xffffff : m.color); w = { c: [c.r, c.g, c.b], x, z, spin: 0, steer: 0, lod: -1 }; st8.set(m, w); }
        const fx0 = -e[8], fz0 = -e[10], mv = (x - w.x) * fx0 + (z - w.z) * fz0; w.x = x; w.z = z; if (Math.abs(mv) < 3) w.spin = (w.spin - mv / car.tr) % (Math.PI * 2); w.steer += ((o.steer || 0) - w.steer) * Math.min(1, dt * 10);
        const bits = (m.st > 0 ? m.st : 0) + (o.driver ? 256 : 0), d = V.set(x, y + 0.7, z).distanceTo(cam.position), px = pxOf(car.L, d, cam.fov, H); w.lod = pickLod(px, w.lod, cfg.car, cfg.back); w.px = px;
        Sp.set(V, car.L / 2 + 0.8); if (d < 420 && (d < 14 || Fr.intersectsSphere(Sp))) { put(set(m.type, w.lod, MAIN), e, w.c, bits, w, car); stat[['near', 'mid', 'far'][w.lod]]++; }
        if (mirrors && d < 150) { put(set(m.type, d < cfg.mirror ? 1 : 2, MIRROR), e, w.c, bits, w, car); stat.mirror++; }
        if (d < 70) shade(e, car.W + 0.34, car.L + 0.30); }
      for (const g of small) { const e = g.matrixWorld.elements; if (Math.hypot(e[12] - cam.position.x, e[14] - cam.position.z) < 45) shade(e, 0.42, 1.9); } // 自転車・バイク
      for (const s of sets.values()) for (const m of s.ms) { m.count = s.n; m.visible = s.n > 0; } for (const s of sets.values()) if (s.n) { for (const a of [s.M, s.C, s.S]) { a.clearUpdateRanges(); a.addUpdateRange(0, s.n * a.itemSize); a.needsUpdate = true; } }
      shM.count = ns; shM.visible = ns > 0; shM.instanceMatrix.needsUpdate = true; void env; },
    hide() { for (const s of sets.values()) for (const m of s.ms) m.visible = false; shM.visible = false; } };
  return api; }
// 接地の影の材質：輪郭のやわらかい黒。人は丸、車は角の丸い四角
export function contactMat(round) { const m = new THREE.MeshBasicMaterial({ color: 0x000000, transparent: true, depthWrite: false, fog: false, polygonOffset: true, polygonOffsetFactor: -3, polygonOffsetUnits: -6 });
  m.onBeforeCompile = (sh) => { Object.assign(sh.uniforms, { uNight: U.uNight }); sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nvarying vec2 vQ;').replace('#include <begin_vertex>', '#include <begin_vertex>\n vQ = position.xz * 2.;'); sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec2 vQ; uniform float uNight;').replace('#include <opaque_fragment>', `#include <opaque_fragment>\n ${round ? 'float a = 1. - smoothstep(.15, 1., length(vQ)); a *= .50;' : 'vec2 b = abs(vQ); float a = (1. - smoothstep(.62, 1., b.x)) * (1. - smoothstep(.84, 1., b.y)); a *= .62;'} gl_FragColor = vec4(0., 0., 0., a * (1. - .35 * uNight));`); };
  m.customProgramCacheKey = () => 'contact' + round; return m; }
