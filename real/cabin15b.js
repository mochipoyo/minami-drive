// Phase 15B：運転席の仕上げ（試験設定 finish=15b のときだけ読み込む）。cabin.js の形に、窓から入る光・材質・ガラス・ワイパーを足す
// 光：頂点ごとに「前・左・右・後ろの窓が見える割合」と「近くの物による陰」を、読み込みのときに一度だけ計算して持たせる。走行中は掛け算だけで、描く回数は増えない
import * as THREE from 'three';
import { fx, rng, U } from '#shared';
export const NAME = '15b';
const DIRW = [[0, 0.5, -0.87], [-0.87, 0.5, 0], [0.87, 0.5, 0], [0, 0.45, 0.89]]; // 前・左・右・後ろの窓の明るさを読む向き（車体基準）

// ---- 材質 ----
export function tune(key, o, tex) {
  const T = { dash: { color: 0x3d3e40, roughness: 0.74 }, low: { color: 0x2f3032, roughness: 0.80 }, leather: { color: 0x272727, roughness: 0.56, roughnessMap: tex.lr, normalMap: tex.ln }, pad: { color: 0x303133, roughness: 0.62 }, satin: { color: 0x1c1d1f, roughness: 0.42 }, black: { color: 0x0d0e0f, roughness: 0.55 }, metal: { color: 0xa4a7aa, roughness: 0.30, metalness: 0.8 }, cloth: { color: 0x9d9c98, roughness: 0.98 }, pillar: { color: 0x85868a, roughness: 0.9 }, seat: { color: 0x515356, roughness: 0.97, normalMap: tex.cn }, thread: { color: 0x4d4e50, roughness: 0.9 } }[key]; if (T) Object.assign(o, T);
  if (o.normalMap === undefined || !o.normalMap) delete o.normalMap; else if (key === 'leather') o.normalScale = new THREE.Vector2(0.28, 0.28); else if (key === 'seat') o.normalScale = new THREE.Vector2(0.4, 0.4); else o.normalScale = new THREE.Vector2(0.36, 0.36); return o; }
// 革：細かい粒と、ゆるいしわを別の大きさで重ねる。粗さも少しだけむらにする。布：縦横の織り目
export function textures(lo, n = 256) { if (lo) return {}; const tile = (cells, seed) => { const r = rng(seed), P = []; for (let i = 0; i < cells * cells; i++) P.push(r(), r()); return (u, v) => { const X = u * cells, Y = v * cells, ix = X | 0, iy = Y | 0; let a = 9, b = 9; for (let j = -1; j < 2; j++) for (let i = -1; i < 2; i++) { const k = ((iy + j + cells) % cells) * cells + (ix + i + cells) % cells, d = Math.hypot(ix + i + P[k * 2] - X, iy + j + P[k * 2 + 1] - Y); if (d < a) { b = a; a = d; } else if (d < b) b = d; } return [a, b]; }; };
  const fine = tile(26, 23), big = tile(5, 41), H = new Float32Array(n * n), D = new Uint8Array(n * n * 4), R = new Uint8Array(n * n * 4), C = new Uint8Array(n * n * 4);
  for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) { const u = x / n, v = y / n, f = fine(u, v), w = u * 6.2832, q = v * 6.2832, b = big((u + 0.03 * Math.sin(q * 2) + 1) % 1, (v + 0.03 * Math.sin(w * 2) + 1) % 1); const crease = Math.min(1, (b[1] - b[0]) * 5); H[y * n + x] = Math.min(1, (f[1] - f[0]) * 1.5) * 0.85 + crease * 0.55; const rough = 0.80 + 0.12 * (1 - crease) + 0.07 * Math.sin(w * 2 + Math.sin(q) * 2) * Math.sin(q * 3), o = (y * n + x) * 4; R[o] = 255; R[o + 1] = Math.min(1, rough) * 255; R[o + 2] = 255; R[o + 3] = 255; }
  const nrm = (h, out, k) => { const at = (x, y) => h[((y + n) % n) * n + (x + n) % n]; for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) { const dx = (at(x - 1, y) - at(x + 1, y)) * k, dy = (at(x, y - 1) - at(x, y + 1)) * k, l = Math.hypot(dx, dy, 1), o = (y * n + x) * 4; out[o] = (dx / l * 0.5 + 0.5) * 255; out[o + 1] = (dy / l * 0.5 + 0.5) * 255; out[o + 2] = (1 / l * 0.5 + 0.5) * 255; out[o + 3] = 255; } }; nrm(H, D, 1.0);
  for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) { const a = Math.sin(x / n * 6.2832 * 40), b = Math.sin(y / n * 6.2832 * 40); H[y * n + x] = 0.5 + 0.25 * (Math.abs(a) * ((Math.floor(y / n * 80) % 2) ? 1 : 0.5) + Math.abs(b) * 0.5); } nrm(H, C, 1.4);
  const mk = (d) => { const t = new THREE.DataTexture(d, n, n); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.generateMipmaps = true; t.minFilter = THREE.LinearMipmapLinearFilter; t.magFilter = THREE.LinearFilter; t.anisotropy = 4; t.needsUpdate = true; return t; }; return { ln: mk(D), lr: mk(R), cn: mk(C) }; }

// ---- 光のシェーダー ----
export const uniforms = () => ({ uWinK: { value: new THREE.Vector4(1, 1, 1, 1) }, uSky15: { value: 1 }, uSpec15: { value: 1 } });
const FRAG = `varying vec4 vWin; uniform vec4 uWinK; uniform float uSky15; uniform float uSpec15;
// 反射の向きの先が、窓（空）か、屋根・ドア・ダッシュか。粗い面ほど境目をぼかす
float open15(vec3 p,vec3 d,float e){float o=1.;
 if(d.y>.01){float t=(1.45-p.y)/d.y;vec3 q=p+d*t;o*=1.-smoothstep(-.31-e,-.31+e,q.z)*(1.-smoothstep(1.25-e,1.25+e,q.z))*(1.-smoothstep(.71-e,.71+e,abs(q.x)));}
 if(abs(d.x)>.01){float t=(sign(d.x)*.81-p.x)/d.x;vec3 q=p+d*t;float b=smoothstep(.962-e,.962+e,q.y);o*=mix(b,1.,step(1.45,q.y));if(q.z<-.72)o=max(o,smoothstep(.93-e,.93+e,q.y));}
 if(d.z<-.01){float t=(-1.1-p.z)/d.z;o*=mix(1.,smoothstep(.925-e,.925+e,p.y+d.y*t),step(0.,t));}
 if(d.y<0.)o*=smoothstep(-.25,0.,d.y);return clamp(o,0.,1.)*mix(.35,1.,smoothstep(.02,.55,d.y));}
#if defined( USE_SHADOWMAP ) && NUM_DIR_LIGHT_SHADOWS > 0
// 近くの影のマップは街用で粗く（1点 約6cm）、そのまま使うと柱や座席に縞が出る。広めにぼかして、木や建物の影のやわらかい明暗だけを使う
float soft15(){vec3 c=vDirectionalShadowCoord[0].xyz/vDirectionalShadowCoord[0].w;if(c.x<.02||c.x>.98||c.y<.02||c.y>.98||c.z>1.)return 1.;vec2 t=5./directionalLightShadows[0].shadowMapSize;float s=0.;c.z-=.0012;
 s+=texture(directionalShadowMap[0],vec3(c.xy+vec2(.92,.38)*t,c.z));s+=texture(directionalShadowMap[0],vec3(c.xy+vec2(-.38,.92)*t,c.z));s+=texture(directionalShadowMap[0],vec3(c.xy+vec2(-.92,-.38)*t,c.z));s+=texture(directionalShadowMap[0],vec3(c.xy+vec2(.38,-.92)*t,c.z));s+=texture(directionalShadowMap[0],vec3(c.xy+vec2(.35,.35)*t,c.z));s+=texture(directionalShadowMap[0],vec3(c.xy+vec2(-.35,-.35)*t,c.z));return s/6.;}
#else
float soft15(){return 1.;}
#endif
float far15(vec3 w){if(uStatOn<.5)return 1.;vec4 c=uStatM*vec4(w+uSunW*1.2,1.);vec3 q=c.xyz/c.w;if(q.x<0.||q.x>1.||q.y<0.||q.y>1.||q.z>1.)return 1.;float t=1./float(textureSize(uStat,0).x);return .25*(texture(uStat,q+vec3(-.6,-.2,0.)*t)+texture(uStat,q+vec3(.2,-.6,0.)*t)+texture(uStat,q+vec3(.6,.2,0.)*t)+texture(uStat,q+vec3(-.2,.6,0.)*t));}
`;
let dbg = 0; export const setDebug = (k) => { dbg = k; }, progKey = () => 'b' + (dbg || '');
export function shader(CU, SUN) { return (sh) => { Object.assign(sh.uniforms, CU);
  sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nattribute vec4 win; varying vec4 vWin; uniform mat4 uCar;')
    .replace('#include <project_vertex>', `#include <project_vertex>
{ if(win.x<0.){ vec3 nc=normalize(mat3(uCar)*(mat3(modelMatrix)*normal)); vec4 c=.5+.5*vec4(${DIRW.map(d => `dot(nc,vec3(${d.map(v => v.toFixed(3)).join(',')}))`).join(',')}); vWin=c*c*c*vec4(.50,.18,.24,.10)*(-win.x);/* 回る部品（ハンドル）は、いまの向きから求める */ } else vWin=win; }`);
  let maps = THREE.ShaderChunk.lights_fragment_maps; const A = 'iblIrradiance += getIBLIrradiance( geometryNormal );', B = 'radiance += iblRadiance;'; if (!maps.includes(A) || !maps.includes(B)) throw new Error('shader chunk lights_fragment_maps');
  maps = maps.replace(A, `{ mat3 cr=transpose(mat3(uCar)); vec4 wk=vWin*uWinK; float V=wk.x+wk.y+wk.z+wk.w; vec3 wd=normalize(${DIRW.map((d, i) => `wk.${'xyzw'[i]}*vec3(${d.map(v => v.toFixed(3)).join(',')})`).join('+')}+vec3(0.,1e-3,0.)); vec3 vd=(viewMatrix*vec4(cr*wd,0.)).xyz; float rl=clamp(1.+1.5*dot(geometryNormal-nonPerturbedNormal,vd),.4,1.7); iblIrradiance += getIBLIrradiance( vd )*vec3(1.05,1.,.93)*V*rl*uSky15; }`)
    .replace(B, `{ vec3 rv=reflect(-geometryViewDir,normalize(mix(nonPerturbedNormal,geometryNormal,.35))); vec3 rc=mat3(uCar)*(transpose(mat3(viewMatrix))*rv); iblRadiance*=vec3(1.08,1.,.88)*open15(c15,normalize(rc),.05+material.roughness*.30)*min(1.,.35+2.2*(vWin.x+vWin.y+vWin.z+vWin.w))*uSpec15; } radiance += iblRadiance;`);
  sh.fragmentShader = sh.fragmentShader.replace('#include <lights_pars_begin>', '#include <lights_pars_begin>\n' + SUN).replace('#include <shadowmap_pars_fragment>', '#include <shadowmap_pars_fragment>\n' + FRAG)
    .replace('#include <lights_fragment_begin>', 'vec3 w15=cameraPosition+transpose(mat3(viewMatrix))*(-vViewPosition),c15=(uCar*vec4(w15,1.)).xyz; { float a=cabinSun(c15); gSunMul=a>.001?a*soft15()*far15(w15):0.; }\n#include <lights_fragment_begin>')
    .replace('#include <lights_fragment_maps>', maps)
    .replace('#include <lights_fragment_end>', `#include <lights_fragment_end>
 { float V=vWin.x+vWin.y+vWin.z+vWin.w; reflectedLight.indirectDiffuse+=uBnc*(.68+.9*V)*diffuseColor.rgb;
#ifdef DIAL
 reflectedLight.directDiffuse*=.25; reflectedLight.directSpecular*=.04; reflectedLight.indirectSpecular*=.10; reflectedLight.indirectDiffuse*=.5;
#endif
 }`);
  if (dbg) sh.fragmentShader = sh.fragmentShader.replace('#include <opaque_fragment>', `#include <opaque_fragment>\n gl_FragColor.rgb=${['', 'diffuseColor.rgb*3.', '(transpose(mat3(viewMatrix))*normal)*.5+.5', 'vec3(vWin.x+vWin.y+vWin.z+vWin.w)', '(reflectedLight.indirectSpecular+reflectedLight.directSpecular)*4.', 'vColor.rgb', 'reflectedLight.indirectDiffuse*2.', 'vec3(gSunMul)'][dbg]};`); }; }

// ---- 窓の見える割合を頂点ごとに求める ----
export async function bake(cab, lo, slice = 10) { const t0 = performance.now(), G = cab.G; G.updateMatrixWorld(true); const inv = G.matrixWorld.clone().invert();
  const mkGrid = (o, v, n) => ({ o, v, n, d: new Uint8Array(n[0] * n[1] * n[2]) }), A = mkGrid([-0.90, 0.36, -1.16], 0.007, [258, 160, 138]), B = mkGrid([-0.94, 0.30, -1.20], 0.02, [94, 62, 160]);
  const set = (g, x, y, z) => { const i = (x - g.o[0]) / g.v | 0, j = (y - g.o[1]) / g.v | 0, k = (z - g.o[2]) / g.v | 0; if (i < 0 || j < 0 || k < 0 || i >= g.n[0] || j >= g.n[1] || k >= g.n[2] || x < g.o[0] || y < g.o[1] || z < g.o[2]) return; g.d[(k * g.n[1] + j) * g.n[0] + i] = 1; };
  const st = [], dyn = []; G.traverse(m => { if (!m.isMesh || !m.geometry.attributes.color) return; let p = m, w = false; while (p) { if (p === cab.spin || /^mirror/.test(p.name)) w = true; p = p.parent; } (w ? dyn : st).push(m); }); let tk = performance.now(); const rest = async () => { const a = performance.now(); if (a - tk > slice) { await new Promise(r => setTimeout(r, 0)); tk = performance.now(); slice = Math.min(250, Math.max(12, (tk - a) * 0.5)); } };/* 画面を止めないよう細かく分ける。描画の重い端末では、1回分を長くして待ち時間がのびすぎないようにする */
  const V = new THREE.Vector3(), N = new THREE.Vector3(), mt = new THREE.Matrix4(), nm = new THREE.Matrix3();
  for (const m of [...st, ...dyn.filter(m => m.name === 'wheel:leather' || m.name === 'wheel:pad')]) { if (/paint/.test(m.name)) continue; mt.multiplyMatrices(inv, m.matrixWorld); const p = m.geometry.attributes.position; const q = [0, 1, 2].map(() => new THREE.Vector3()); for (let i = 0; i < p.count; i += 3) { for (let k = 0; k < 3; k++) q[k].fromBufferAttribute(p, i + k).applyMatrix4(mt); const front = Math.min(q[0].z, q[1].z, q[2].z) < -0.19, s = front ? 0.0045 : 0.014, a = q[0].distanceTo(q[1]), b = q[0].distanceTo(q[2]), nu = Math.ceil(a / s), nv = Math.ceil(b / s); for (let x = 0; x <= nu; x++) { const u = nu ? x / nu : 0; for (let y = 0; y <= nv; y++) { const v = nv ? y / nv : 0; if (u + v > 1.001) break; const X = q[0].x + (q[1].x - q[0].x) * u + (q[2].x - q[0].x) * v, Y = q[0].y + (q[1].y - q[0].y) * u + (q[2].y - q[0].y) * v, Z = q[0].z + (q[1].z - q[0].z) * u + (q[2].z - q[0].z) * v; if (front) set(A, X, Y, Z); set(B, X, Y, Z); } } if (i % 600 === 0) await rest(); } }
  const D = [], ND = lo ? 72 : 120; for (let i = 0; i < ND; i++) { const y = 1 - 2 * (i + 0.5) / ND, r = Math.sqrt(1 - y * y), a = i * 2.399963; D.push([Math.cos(a) * r, y, Math.sin(a) * r]); }
  const at = (g, x, y, z) => { const i = (x - g.o[0]) / g.v | 0, j = (y - g.o[1]) / g.v | 0, k = (z - g.o[2]) / g.v | 0; return i >= 0 && j >= 0 && k >= 0 && i < g.n[0] && j < g.n[1] && k < g.n[2] && g.d[(k * g.n[1] + j) * g.n[0] + i]; };
  // 1本の光線：-1 さえぎられた（近い）・-2 さえぎられた（遠い）・0〜3 どの窓から外へ出たか
  const ray = (x, y, z, d) => { let t = 0; for (let n = 0; n < 260; n++) { const inA = z < -0.21 && y > 0.37; const h = inA ? 0.0065 : 0.018; t += h; x += d[0] * h; y += d[1] * h; z += d[2] * h; if (y < 0.36) return -2; if (y > 0.92 && z < -1.105 + (y - 0.935) * 1.43 + x * x * 0.27) return 0; if (x > 0.835) return y > 0.965 ? 2 : -2; if (x < -0.835) return y > 0.965 ? 1 : -2; if (y > 1.50) return -2; if (z > 1.88) return y > 0.97 ? 3 : -2; if (z < -1.155) return y > 0.92 ? 0 : -2; if (inA ? at(A, x, y, z) : at(B, x, y, z)) return t < 0.075 ? -1 : -2; } return -2; };
  const cache = new Map(); let uniq = 0;
  for (const m of st) { mt.multiplyMatrices(inv, m.matrixWorld); nm.getNormalMatrix(mt); const p = m.geometry.attributes.position, n = m.geometry.attributes.normal, c = m.geometry.attributes.color, W = new Float32Array(p.count * 4), paint = /paint/.test(m.name); for (let i = 0; i < p.count; i++) { if (paint) { W[i * 4] = 0.5; continue; } V.fromBufferAttribute(p, i).applyMatrix4(mt); N.fromBufferAttribute(n, i).applyMatrix3(nm).normalize(); const key = `${Math.round(V.x * 500)},${Math.round(V.y * 500)},${Math.round(V.z * 500)},${Math.round(N.x * 6)},${Math.round(N.y * 6)},${Math.round(N.z * 6)}`; let r = cache.get(key);
      if (!r) { uniq++; const o = V.z < -0.2 ? 0.0125 : 0.032, x = V.x + N.x * o, y = V.y + N.y * o, z = V.z + N.z * o; const e = [0, 0, 0, 0]; let s = 0, near = 0; for (const d of D) { const k = d[0] * N.x + d[1] * N.y + d[2] * N.z; if (k <= 0.02) continue; s += k; const h = ray(x, y, z, d); if (h >= 0) e[h] += k * (0.55 + 0.45 * S3(d[1], 0, 0.5)); else if (h === -1) near += k; } s = s || 1; /* 尖った先端など、面の向きがない点 */ r = [e[0] / s, e[1] / s, e[2] / s, e[3] / s, near / s]; cache.set(key, r); }
      for (let k = 0; k < 4; k++) W[i * 4 + k] = r[k]; const a = 1 - 0.55 * r[4]; c.setXYZ(i, c.getX(i) * a, c.getY(i) * a, c.getZ(i) * a); if (i % 64 === 0) await rest(); } c.needsUpdate = true; m.geometry.setAttribute('win', new THREE.BufferAttribute(W, 4)); }
  for (const m of dyn) { const p = m.geometry.attributes.position, W = new Float32Array(p.count * 4); for (let i = 0; i < p.count; i++) W[i * 4] = -1; m.geometry.setAttribute('win', new THREE.BufferAttribute(W, 4)); }
  G.traverse(m => { if (m.isMesh && !m.geometry.attributes.win && !m.material.isShaderMaterial) m.geometry.setAttribute('win', new THREE.BufferAttribute(new Float32Array(m.geometry.attributes.position.count * 4).fill(0.03), 4)); });/* 文字盤など：奥まっていて窓の光はほとんど届かない */
  return { ms: Math.round(performance.now() - t0), uniq, rays: ND }; }
const S3 = (x, a, b) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };

// ---- フロントガラス：ダッシュの上面（縁・吹出口・合わせ目の暗い線）が、ごく弱く映る。ガラスの向きと視線から映る場所を求める（全景は描き直さない） ----
export const GLASS = { u: { car: { value: new THREE.Matrix4() }, eye: { value: new THREE.Vector3() }, sun: { value: 0 } }, vs: 'varying vec2 q;varying vec3 p;void main(){q=uv;p=position;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}',
  body: `vec3 n=normalize(vec3(-p.x*.38,-.815,.58));vec3 d=normalize(p-eye);vec3 r=reflect(d,n);float t=(p.y-.913)/max(-r.y,.05);vec3 h=p+r*t;
   float on=step(r.y,-.05)*smoothstep(-1.10,-1.04,h.z)*(1.-smoothstep(-.70,-.58,h.z))*(1.-smoothstep(.66,.80,abs(h.x)));
   float vent=(1.-smoothstep(.010,.024,abs(h.z+1.0)))*max(1.-smoothstep(.24,.28,abs(h.x+.36)),1.-smoothstep(.24,.28,abs(h.x-.30)));float hood=(1.-smoothstep(.17,.23,abs(h.x-.443)))*smoothstep(-.98,-.90,h.z);
   float fr=.04+.96*pow(1.-abs(dot(d,n)),5.);a15=on*(1.-.75*vent)*(1.-.45*hood)*fr*(.55+sun)*mix(1.,.45,smoothstep(.10,.42,q.y))*(1.-.6*exp(-pow((p.x-.37)/.42,2.)));` };

// ---- ワイパー：根元はガラスの下のカウルの陰に収める。アーム（金属）・関節・ブレード（ゴム）を分けて作る ----
export function wiper(M, bake0) { const REST = 0.012, SWEEP = 1.80, PIV = -0.056, ARMS = [[0.42, 0.64], [-0.24, 0.52]]; const arms = []; const RB = (w, h, d, r) => new THREE.RoundedBoxGeometry(w, h, d, 2, Math.min(r, w / 2.1, h / 2.1, d / 2.1));
  for (const [ax, len] of ARMS) { const g = new THREE.Group(); g.position.set(ax, PIV, -0.012); const put = (geo, key, x, y, z, rz = 0) => { const m = new THREE.Mesh(bake0(geo, key, x, y, z, 0, 0, rz, 2), M[key]); m.geometry.setAttribute('win', new THREE.BufferAttribute(new Float32Array(m.geometry.attributes.position.count * 4).fill(-1), 4)); g.add(m); }; const cyl = (r, h) => { const c = new THREE.CylinderGeometry(r, r * 1.12, h, 14); c.rotateX(Math.PI / 2); return c; };
    put(cyl(0.0095, 0.016), 'black', 0, 0, 0.004); put(RB(len * 0.20, 0.0105, 0.0075, 0.003), 'black', -len * 0.095, 0, 0.006); put(cyl(0.0052, 0.011), 'satin', -len * 0.19, 0, 0.006); put(RB(len * 0.36, 0.0056, 0.0042, 0.002), 'satin', -len * 0.365, 0.0005, 0.0045); put(RB(0.030, 0.0085, 0.0085, 0.003), 'black', -len * 0.55, -0.001, 0.001);
    put(RB(len * 0.88, 0.0050, 0.0042, 0.0018), 'satin', -len * 0.55, -0.004, -0.0008); put(RB(len * 0.88, 0.0022, 0.0062, 0.0008), 'gap', -len * 0.55, -0.0062, -0.0050); arms.push(g); }
  return { arms, rest: REST, sweep: SWEEP, piv: PIV, px: ARMS.map(a => a[0]), len: ARMS.map(a => a[1] * 0.99) }; }
