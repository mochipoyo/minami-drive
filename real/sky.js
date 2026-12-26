// 空と環境光：緯度・日付・時刻から太陽の位置を計算し、大気の散乱（レイリー・ミー）を積分して空を描く。
// できた空を「見た目の空」「環境反射・環境光（PMREM）」「もやの色」「太陽の色」のすべてに使う。画像素材は使わない
import * as THREE from 'three';
import { U, GLSL_NOISE } from '#shared';
const LAT = 35.69, LON = 139.69;
// 太陽の位置（NOAA の簡略式）。day：1/1 からの日数、hour：日本標準時
export function sunDirection(day, hour) {
  const r = Math.PI / 180, B = 2 * Math.PI * (day - 81) / 364, eot = 9.87 * Math.sin(2 * B) - 7.53 * Math.cos(B) - 1.5 * Math.sin(B);
  const decl = 23.45 * r * Math.sin(2 * Math.PI * (284 + day) / 365), st = hour + (LON - 135) / 15 + eot / 60, H = (st - 12) * 15 * r;
  const el = Math.asin(Math.sin(LAT * r) * Math.sin(decl) + Math.cos(LAT * r) * Math.cos(decl) * Math.cos(H));
  const az = Math.atan2(-Math.sin(H), Math.tan(decl) * Math.cos(LAT * r) - Math.sin(LAT * r) * Math.cos(H)); // 北から東まわり
  return { el, az, dir: new THREE.Vector3(Math.sin(az) * Math.cos(el), Math.sin(el), -Math.cos(az) * Math.cos(el)) };
}
const ATM = `
const float RE=6371e3, RA=6431e3; const vec3 BR=vec3(5.8e-6,13.5e-6,33.1e-6); const float BM=5.5e-6;
float hit(vec3 o,vec3 d,float r){float b=dot(o,d),c=dot(o,o)-r*r,h=b*b-c;return h<0.?-1.:-b+sqrt(h);}
vec3 trans(vec3 p,vec3 s){float L=hit(p,s,RA)/6.;float r=0.,m=0.;for(int i=0;i<6;i++){float h=length(p+s*(float(i)+.5)*L)-RE;r+=exp(-h/8e3)*L;m+=exp(-h/1.2e3)*L;}return exp(-(BR*r+BM*1.1*m+vec3(.65e-6,1.88e-6,.085e-6)*r));}
vec3 sky(vec3 d,vec3 s){vec3 o=vec3(0.,RE+60.,0.);d.y=max(d.y,.004);d=normalize(d);float L=hit(o,d,RA);const int N=20;float r=0.,m=0.;vec3 R=vec3(0.),M=vec3(0.);float pt=0.;
  for(int i=0;i<N;i++){float t=pow((float(i)+1.)/float(N),2.)*L,st=t-pt;vec3 p=o+d*(pt+st*.5);pt=t;float h=length(p)-RE;float hr=exp(-h/8e3)*st,hm=exp(-h/1.2e3)*st;r+=hr;m+=hm;vec3 T=exp(-(BR*r+BM*1.1*m))*trans(p,s);R+=T*hr;M+=T*hm;}
  float mu=dot(d,s),g=.76;float pr=.0597*(1.+mu*mu),pm=.1194*((1.-g*g)*(1.+mu*mu))/((2.+g*g)*pow(1.+g*g-2.*g*mu,1.5));
  vec3 ms=R*BR*.055*(1.+.8*exp(-d.y*5.));/* 多重散乱の近似 */ return R*BR*pr+M*BM*pm+ms;}`;
const BAKE = `precision highp float; varying vec2 vUv; uniform vec3 sun; uniform float cloud; uniform float over; uniform float night; uniform float glow;
${GLSL_NOISE}${ATM}
float fb(vec2 p){float a=.5,s=0.;for(int i=0;i<6;i++){s+=a*vn(p);p=mat2(1.6,1.2,-1.2,1.6)*p;a*=.5;}return s;}
float fbO(vec3 d){vec2 p=d.xz/(max(d.y,0.)+.16);return fb(p*1.1+7.)*smoothstep(0.,.25,d.y);}
void main(){float th=(vUv.x-.5)*6.2831853,ph=(vUv.y-.5)*3.1415927;vec3 d=vec3(cos(ph)*sin(th),sin(ph),-cos(ph)*cos(th));
  vec3 c=sky(d,sun)*20.;vec3 sc=trans(vec3(0.,RE+60.,0.),sun);
  if(d.y>0.&&cloud>0.){vec2 p=d.xz/(d.y+.09)*1.35+vec2(3.7,1.2);vec2 w=vec2(fb(p*.7),fb(p*.7+9.));float n=fb(p+w*.9);float cv=smoothstep(.6-cloud*.16,.78,n);
    float n2=fb(p+w*.9+normalize(sun.xz)*.10);float lit=clamp(.5+(n-n2)*3.2,0.,1.);vec3 zen=sky(vec3(0.,1.,0.),sun)*20.;
    vec3 cc=mix(zen*1.6+vec3(.16)*(1.-night*.94),sc*.95+zen*.5,lit);cc=mix(cc,c,exp(-d.y*9.)*.75);c=mix(c,cc,cv*smoothstep(.02,.16,d.y)*.92);
    float ci=smoothstep(.45,.85,fb(vec2(p.x*.35+p.y*.12,p.y*1.5)+20.))*.22;c=mix(c,sc*.7+zen*.4,ci*smoothstep(.05,.3,d.y));}
  if(over>0.){float h=fbO(d);c=mix(c,vec3(.545,.635,.755)*(.62+.38*smoothstep(-.05,.8,d.y))*(.82+.3*h)*(.10+.62*max(sun.y,0.)),over);}
  if(night>0.){vec3 lo=vec3(.022,.0245,.030)*glow,hi=mix(vec3(.0030,.0048,.0100),vec3(.0165,.0180,.0215)*glow,over);vec3 n=mix(lo,hi,smoothstep(0.,.55,max(d.y,0.)));float cl=over>0.?.75+.5*fbO(d):1.;c=c*(1.-night*.0)+n*cl*night;}// 夜の空：街明かりが下から照らす
  if(d.y<0.)c=mix(c,vec3(.16,.155,.145)*max(sun.y,mix(.05,.012,night))*.9,smoothstep(0.,-.03,d.y));
  gl_FragColor=vec4(c,1.);}`;
export function createSky(renderer, scene) {
  const rt = new THREE.WebGLRenderTarget(2048, 1024, { type: THREE.HalfFloatType, depthBuffer: false, wrapS: THREE.RepeatWrapping, minFilter: THREE.LinearFilter });
  const bake = new THREE.ShaderMaterial({ uniforms: { sun: { value: new THREE.Vector3() }, cloud: { value: 0.55 }, over: { value: 0 }, night: { value: 0 }, glow: { value: 1 } }, vertexShader: 'varying vec2 vUv;void main(){vUv=uv;gl_Position=vec4(position.xy,0.,1.);}', fragmentShader: BAKE, depthTest: false, depthWrite: false });
  const qs = new THREE.Scene(), qc = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1); const quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), bake); quad.frustumCulled = false; qs.add(quad);
  const domeMat = new THREE.ShaderMaterial({ side: THREE.BackSide, depthWrite: false, depthTest: true, fog: false, uniforms: { map: { value: rt.texture }, sun: U.uSunW, disc: { value: 1 }, star: { value: 0 } },
    vertexShader: 'varying vec3 vD;void main(){vD=position;vec4 p=projectionMatrix*mat4(mat3(viewMatrix))*vec4(position,1.);gl_Position=p.xyww;}',
    fragmentShader: `varying vec3 vD;uniform sampler2D map;uniform vec3 sun;uniform float disc;uniform float star;float sh(vec3 p){p=fract(p*.1031);p+=dot(p,p.zyx+31.32);return fract((p.x+p.y)*p.z);}void main(){vec3 d=normalize(vD);vec2 q=vec2(atan(d.x,-d.z)/6.2831853+.5,asin(clamp(d.y,-1.,1.))/3.1415927+.5);
      vec3 c=textureLod(map,q,0.).rgb;float m=dot(d,sun);c+=disc*vec3(1.,.93,.82)*(smoothstep(.99994,.99998,m)*60.+pow(max(m,0.),900.)*1.2+pow(max(m,0.),60.)*.10);if(star>.01&&d.y>.12){vec3 g=d*130.,i=floor(g);float r=sh(i);if(r>.9955){float l=length(fract(g)-.5);c+=star*vec3(.8,.9,1.)*.5*(r-.9955)/.0045*smoothstep(.22,.05,l)*smoothstep(.12,.5,d.y);}}gl_FragColor=vec4(min(c,vec3(200.)),1.);\n#include <tonemapping_fragment>\n#include <colorspace_fragment>\n}` });
  const dome = new THREE.Mesh(new THREE.SphereGeometry(1, 64, 32), domeMat); dome.frustumCulled = false; dome.renderOrder = 1000; scene.add(dome); // 不透明な物の後に描く（隠れる所は計算しない）
  const pm = new THREE.PMREMGenerator(renderer); let env = null;
  // 環境反射用の景色：空＋地面＋まわりのビルの影絵（ガラスの下半分に空が映り込みすぎないように）
  const es = new THREE.Scene(); domeMat.uniforms.map.value = null; const em = domeMat.clone(); domeMat.uniforms.map.value = rt.texture; em.uniforms.map.value = rt.texture; em.uniforms.sun = U.uSunW; em.uniforms.disc = { value: 0 }; em.uniforms.star = { value: 0 }; em.fragmentShader = em.fragmentShader.replace('gl_FragColor=vec4(min', 'c=mix(c,vec3(dot(c,vec3(.2126,.7152,.0722))),.38);gl_FragColor=vec4(min'); /* 街中では、まわりの建物で跳ね返った光が混ざって青みが薄れる */ em.vertexShader = 'varying vec3 vD;void main(){vD=position;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}';
  const ed = new THREE.Mesh(new THREE.SphereGeometry(500, 48, 24), em); es.add(ed);
  const ring = []; for (let i = 0; i < 46; i++) { const a = i / 46 * Math.PI * 2, h = 26 + 74 * Math.abs(Math.sin(i * 12.9898) * 43758.5 % 1); const m = new THREE.Mesh(new THREE.BoxGeometry(24, h, 14), new THREE.MeshBasicMaterial()); m.position.set(Math.sin(a) * 160, h / 2 - 1, -Math.cos(a) * 160); m.rotation.y = -a; es.add(m); ring.push([m, a, i]); }
  const gd = new THREE.Mesh(new THREE.CircleGeometry(400, 32), new THREE.MeshBasicMaterial()); gd.rotation.x = -Math.PI / 2; gd.position.y = -1.2; es.add(gd);
  const T = { night: 0, sunColor: new THREE.Color(), fog: new THREE.Color(), el: 0, az: 0, hour: 12 };
  function set(hour, day = 288, cloud = 0.55, over = 0, lit = 0) { // 288：10月15日
    const s = sunDirection(day, hour); T.el = s.el; T.az = s.az; T.hour = hour; U.uSunW.value.copy(s.dir); bake.uniforms.sun.value.copy(s.dir); bake.uniforms.cloud.value = cloud; bake.uniforms.over.value = over; const nt = 1 - THREE.MathUtils.smoothstep(s.el, -0.12, 0.05); T.night = nt; bake.uniforms.night.value = nt; bake.uniforms.glow.value = 0.62 + 0.38 * lit; domeMat.uniforms.star.value = nt > 0.9 ? 1 - over : 0; domeMat.uniforms.disc.value = 1 - over;
    const old = renderer.getRenderTarget(); renderer.setRenderTarget(rt); renderer.render(qs, qc);
    // もやの色：地平線の平均を読み取る
    const buf = new Uint16Array(4 * 64); const g = [0, 0, 0]; for (let k = 0; k < 4; k++) { renderer.readRenderTargetPixels(rt, 256 + k * 448, 540, 16, 4, buf); for (let i = 0; i < 64; i++) for (let c = 0; c < 3; c++) g[c] += THREE.DataUtils.fromHalfFloat(buf[i * 4 + c]) / 256; }
    T.fog.setRGB(g[0], g[1], g[2]); renderer.setRenderTarget(old);
    const am = 1 / (Math.sin(Math.max(s.el, 0.03)) + 0.05); T.sunColor.setRGB(Math.exp(-0.055 * am), Math.exp(-0.115 * am), Math.exp(-0.235 * am)); { const l = T.sunColor.r * 0.4 + T.sunColor.g * 0.6, k = 0.35 * (1 - THREE.MathUtils.smoothstep(s.el, 0.05, 0.4)); T.sunColor.lerp(new THREE.Color(l, l, l), k); }
    for (const [m, a, i] of ring) { const lit = Math.max(0, -Math.cos(a - s.az)) * Math.cos(s.el); const v = (0.1 + 0.26 * lit) * (0.7 + 0.5 * ((i * 0.618) % 1)); const d = 1 - nt * 0.965; m.material.color.setRGB(v * 0.97 * d + nt * 0.018 * (0.4 + lit), v * d + nt * 0.018 * (0.4 + lit), v * 1.05 * d + nt * 0.019 * (0.4 + lit)); }
    gd.material.color.setRGB(0.13, 0.13, 0.128).multiplyScalar(Math.max(0.15 - 0.10 * nt, Math.sin(s.el)));
    if (env) env.dispose(); env = pm.fromScene(es, 0.012, 1, 1200); scene.environment = env.texture; return T; }
  return { set, T, dome, rt };
}
