// 西新宿 REAL：全材質で共通のシェーダーの差し替え（遠距離の影・大気遠近・トーンマッピング）と共有ユニフォーム
import * as THREE from 'three';
const px = (r) => { const t = new THREE.DataTexture(new Uint8Array([r, r, r, 255]), 1, 1); t.needsUpdate = true; return t; };
export const U = {
  uSunW: { value: new THREE.Vector3(0.3, 0.7, 0.4) },   // 太陽の向き（地面→太陽、ワールド）
  uStat: { value: null },                                 // 建物の影（コース全体を一度だけ焼いた深度）
  uStatM: { value: new THREE.Matrix4() },
  uStatOn: { value: 0 },
  uAirSun: { value: new THREE.Color(1, 0.95, 0.85) },     // 太陽の方向のもや
  uTime: { value: 0 },
  uWet: { value: 0 },                                     // 路面のぬれ具合（雨）
  uPud: { value: 0 },                                     // 水たまりの量
  uSnow: { value: 0 },                                    // 積もった雪
  uNight: { value: 0 },                                   // 0 昼 〜 1 夜
  uLit: { value: 0 },                                     // 明かりのついている窓の割合（夜）
  uShop: { value: 1 },                                    // 店の明かり
  uLampT: { value: px(0) }, uLampR: { value: new THREE.Vector4(0, 0, 0, 0) }, uLampK: { value: 0 }, // 街路灯と店の明かりを焼いた「光の地図」
  uRetro: { value: 0 },                                   // 標識の反射（自車の前照灯）
  uLook: { value: 0 },                                    // 1：Phase 11B の見た目（夜の窓明かり）
  uDim: { value: 1 },                                     // 建物の影の外でも効く、日光の弱まり
};
const C = THREE.ShaderChunk;
const rep = (k, a, b) => { if (!C[k].includes(a)) throw new Error('shader chunk ' + k); C[k] = C[k].replace(a, b); };
// --- 大気遠近：高さで薄くなる指数の霧。太陽の側は明るい ---
C.fog_pars_vertex = '#ifdef USE_FOG\nvarying vec3 vAirW;\n#endif';
C.fog_vertex = '#ifdef USE_FOG\nvAirW = transpose(mat3(viewMatrix)) * mvPosition.xyz;\n#endif';
C.fog_pars_fragment = '#ifdef USE_FOG\nuniform vec3 fogColor; uniform float fogDensity; uniform vec3 uAirSun; uniform vec3 uSunW; varying vec3 vAirW;\n#endif';
C.fog_fragment = `#ifdef USE_FOG
  { float d = length(vAirW); vec3 dir = vAirW / max(d, 1e-3); float k = dir.y * d / 260.0;
    float od = fogDensity * d * exp(-cameraPosition.y / 260.0) * (abs(k) < 1e-3 ? 1.0 : (1.0 - exp(-k)) / k);
    float s = pow(max(dot(dir, uSunW), 0.0), 6.0);
    gl_FragColor.rgb = mix(gl_FragColor.rgb, mix(fogColor, uAirSun, s * 0.55), 1.0 - exp(-od)); }
#endif`;
// --- 遠くの影：近くの影（追従する影のマップ）の外でも、建物の影を落とす ---
rep('lights_pars_begin', 'uniform bool receiveShadow;', `uniform bool receiveShadow;
uniform highp sampler2DShadow uStat; uniform mat4 uStatM; uniform float uStatOn; uniform vec3 uSunW;
float gSunMul = 1.0;
float statShadow(vec3 vp, vec3 n) { if (uStatOn < 0.5 || !receiveShadow) return 1.0;
  vec3 w = cameraPosition + transpose(mat3(viewMatrix)) * (-vp); vec3 nw = transpose(mat3(viewMatrix)) * n;
  vec4 c = uStatM * vec4(w + nw * 0.6 + uSunW * 0.4, 1.0); vec3 q = c.xyz / c.w;
  if (q.x < 0.0 || q.x > 1.0 || q.y < 0.0 || q.y > 1.0 || q.z > 1.0) return 1.0;
  float s = 0.0; float t = 1.0 / float(textureSize(uStat, 0).x);
  s += texture(uStat, q + vec3(-0.6, -0.2, 0.0) * t); s += texture(uStat, q + vec3(0.2, -0.6, 0.0) * t);
  s += texture(uStat, q + vec3(0.6, 0.2, 0.0) * t); s += texture(uStat, q + vec3(-0.2, 0.6, 0.0) * t);
  return s * 0.25; }`);
C.fog_pars_fragment = C.fog_pars_fragment.replace('uniform vec3 uSunW;', '\n#if !defined(STANDARD)\nuniform vec3 uSunW;\n#endif\n');
rep('lights_fragment_begin', 'getDirectionalLightInfo( directionalLight, directLight );', 'getDirectionalLightInfo( directionalLight, directLight );\n directLight.color *= gSunMul * statShadow(vViewPosition, nonPerturbedNormal);');
// --- 夜の街の光・積もった雪：標準の材質すべてに効く ---
rep('lights_pars_begin', 'float gSunMul = 1.0;', `float gSunMul = 1.0; uniform sampler2D uLampT; uniform vec4 uLampR; uniform float uLampK; uniform float uSnow;`);
rep('lights_physical_fragment', 'material.diffuseColor', `#ifdef SNOWK
 if(uSnow>.01){vec3 snW=cameraPosition+transpose(mat3(viewMatrix))*(-vViewPosition);float snY=(transpose(mat3(viewMatrix))*nonPerturbedNormal).y;float sn=fract(sin(dot(floor(snW.xz*2.3),vec2(12.9898,78.233)))*43758.5453);float sk=uSnow*SNOWK*smoothstep(.35,.8,snY)*(.86+.14*sn);diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.70,.73,.78),sk);roughnessFactor=mix(roughnessFactor,.85,sk);}
#endif
 material.diffuseColor`);
C.lights_fragment_end += `
#if defined( STANDARD )
 if(uLampK>.001){vec3 lw=cameraPosition+transpose(mat3(viewMatrix))*(-vViewPosition);vec2 lu=(lw.xz-uLampR.xy)*uLampR.zw;if(lu.x>0.&&lu.y>0.&&lu.x<1.&&lu.y<1.){vec3 lt=texture2D(uLampT,lu).rgb;float ny=(transpose(mat3(viewMatrix))*normal).y;if(!(ny>=-1.01&&ny<=1.01))ny=0.;
#ifdef CABIN
  lt*=.18;
#endif
  lt*=uLampK*smoothstep(11.5,3.5,lw.y)*(ny>0.?mix(.72,1.,ny):.72*(1.+ny*.8));reflectedLight.indirectDiffuse+=lt*diffuseColor.rgb;}}
#endif
`;
// --- トーンマッピング：AgX を土台に、車載カメラの映像に近い締まり（コントラスト・彩度は控えめ） ---
rep('tonemapping_pars_fragment', 'vec3 CustomToneMapping( vec3 color ) { return color; }', `vec3 CustomToneMapping( vec3 color ) {
  vec3 c = AgXToneMapping(color * vec3(1.10, 0.985, 0.88)); /* 白の調整：昼の屋外（日陰の青みを抑える） */ c = pow(max(c, 0.0), vec3(1.0 / 2.2));
  c = mix(c, c * c * (3.0 - 2.0 * c), 0.85); float l = dot(c, vec3(0.2126, 0.7152, 0.0722)); c = mix(vec3(l), c, 1.26);
  return pow(clamp(c, 0.0, 1.0), vec3(2.2)); }`);
// 雪の積もりやすさ（1：歩道・屋根・植え込み、小さい値：車が通って溶けかけた車道・区画線）
const SNOWK = { walk: '1.0', plaza: '1.0', conc: '0.95', soil: '1.0', grass: '1.0', leaf: '0.75', curb: '0.9', gutter: '0.8', road: '0.30', mark: '0.12', tactile: '0.35', facade0: '1.0', facade1: '1.0', facade0p: '1.0', facade1p: '1.0', metal: '0.7', def: '0.7', paintd: '0.9', stone: '0.9', hood: '0.8' };
// 材質に共有ユニフォームを渡す（材質ごとの差し替えは extra で）
export function fx(mat, extra, key = '') {
  mat.onBeforeCompile = (sh) => { Object.assign(sh.uniforms, U); if (extra) extra(sh); };
  if (key === 'plastic' || key === 'trim' || key === 'strap' || key === 'meter') mat.defines = Object.assign(mat.defines || {}, { CABIN: '' }); const sk = SNOWK[key]; if (sk) mat.defines = Object.assign(mat.defines || {}, { SNOWK: sk });
  mat.customProgramCacheKey = () => 'real:' + key + (extra ? '+' : '');
  return mat;
}
// 頂点→断片へ、ワールド座標・uv・追加の属性を渡す
export function varyings(sh, vs = '', vmain = '', fs = '') {
  sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vWP; varying vec2 vRU;\n' + vs)
    .replace('#include <fog_vertex>', '#include <fog_vertex>\n{ vec4 wq = vec4(transformed, 1.0);\n#ifdef USE_INSTANCING\n wq = instanceMatrix * wq;\n#endif\n vWP = (modelMatrix * wq).xyz; } vRU = uv;\n' + vmain);
  sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec3 vWP; varying vec2 vRU;\n' + fs);
}
export const GLSL_NOISE = `
float h11(float p){p=fract(p*.1031);p*=p+33.33;p*=p+p;return fract(p);}
float h21(vec2 p){vec3 q=fract(vec3(p.xyx)*.1031);q+=dot(q,q.yzx+33.33);return fract((q.x+q.y)*q.z);}
vec2 h22(vec2 p){vec3 q=fract(vec3(p.xyx)*vec3(.1031,.1030,.0973));q+=dot(q,q.yzx+33.33);return fract((q.xx+q.yz)*q.zy);}
float vn(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);return mix(mix(h21(i),h21(i+vec2(1,0)),f.x),mix(h21(i+vec2(0,1)),h21(i+vec2(1,1)),f.x),f.y);}
`;
export const rng = (seed) => { let a = seed >>> 0; return () => { a |= 0; a = a + 0x6D2B79F5 | 0; let t = Math.imul(a ^ a >>> 15, 1 | a); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; }; };
