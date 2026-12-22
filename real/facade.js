// 建物の外壁：PLATEAU の外形と高さ（LOD1 相当）に、窓割り・窓の奥行き・ガラスの反射・室内をシェーダーで与える。
// 外壁の色・窓割り・材質は実物の資料に基づかない「仮の見た目」。PLATEAU LOD2 のテクスチャが使えるようになったら差し替える（docs/real/02）
import * as THREE from 'three';
import { fx, varyings, GLSL_NOISE, rng } from '#shared';
const FS = `flat varying vec4 vB; flat varying vec3 vWN; flat varying vec3 vCol; uniform float uDetail;
${GLSL_NOISE}
float gWin=0.; float gSky=0.; float sasr=0.; vec3 gF0=vec3(.04);
// 周期 P の帯 [a,b] を幅 w で平均した値（遠くでもちらつかない）
float band(float x,float a,float b,float P,float w){w=max(w,1e-4);float l=x-w*.5,r=x+w*.5;float c=b-a;return clamp(((floor(r/P)-floor(l/P))*c+clamp(mod(r,P)-a,0.,c)-clamp(mod(l,P)-a,0.,c))/w,0.,1.);}
float inr(vec2 q,vec4 R,vec2 s){vec2 a=smoothstep(R.xy-s,R.xy+s,q)*(1.-smoothstep(R.zw-s,R.zw+s,q));return a.x*a.y;}
// 部屋の中（視線を箱の内側まで延ばす）
vec3 room(vec2 q,vec3 v,vec2 cell,vec2 id,float dep){vec3 p=vec3(q/cell,0.);vec3 d=vec3(v.xy/cell,v.z/dep);vec3 t=(step(0.,d)-p)/(d+vec3(1e-5)*sign(d+1e-6));float m=min(t.x,min(t.y,t.z));vec3 h=p+d*m;float r=h21(id);
  vec3 wall=mix(vec3(.30,.29,.27),vec3(.20,.21,.22),r);vec3 c=wall*.22;
  if(m==t.y){if(d.y>0.){float l=step(.32,abs(fract(h.z*2.)-.5)*2.)*0.+smoothstep(.10,.06,abs(fract(h.z*2.5)-.5))*step(.12,fract(h.x*2.))*step(fract(h.x*2.),.88);float on=step(.35,h21(id+7.));c=vec3(.17)+on*l*vec3(1.35,1.4,1.45);}else c=vec3(.055,.05,.047)+.05*step(.6,h21(floor(h.xz*vec2(5.,4.))+id));}
  else if(m==t.z){c=wall*(.18+.16*h.y);float f=h21(floor(vec2(h.x*7.,0.))+id*3.);if(h.y<.25+.3*f)c*=.5+.4*f;}
  return c*mix(1.,.45,h.z);}
`;
const MAPF = `#include <map_fragment>
{ float H=vB.y,L=vB.w,sd=vB.x;int st=int(vB.z+.5);float u=vRU.x,v=vRU.y;vec2 fw=vec2(fwidth(u),fwidth(v))*1.1+1e-4;float dist=length(vWP-cameraPosition);
  vec3 N=vWN,T=vec3(N.z,0.,-N.x);
  if(N.y>.5){float n=vn(vWP.xz*.35)*.6+vn(vWP.xz*3.)*.4;diffuseColor.rgb=mix(vec3(.24,.245,.24),vec3(.36,.355,.34),n);gRough=.9;}
  else{
  vec3 V=(vWP-cameraPosition)/dist;vec3 vt=vec3(dot(V,T),V.y,max(-dot(V,N),.03));vec3 S=vec3(dot(uSunW,T),uSunW.y,dot(uSunW,N));
  // 形式ごとの寸法（m）：bw 柱間・fh 階高・gh 1階の高さ・R 窓の範囲・dep 窓の奥行き
  float bw=3.2,fh=3.9,gh=H>45.?6.4:4.2,dep=.12;vec4 R=vec4(.06,.9,3.14,3.75);vec3 col=vCol;float h1=h11(sd),h2=h11(sd+3.1),h3=h11(sd+7.7);float pr=.62;gF0=vec3(.075);vec3 tint=vec3(.9,1.,1.02);float cur=0.;
  if(st==0){bw=1.55+h1*.45;fh=3.9+h2*.3;dep=.09;R=vec4(.05,1.05,bw-.05,fh-.12);cur=1.;gF0=mix(vec3(.12,.135,.145),vec3(.20,.215,.22),h3);pr=.34;}
  else if(st==1){bw=3.2+h1*.5;fh=3.75;dep=.42;float w=mix(.52,.66,h2)*bw;R=vec4((bw-w)*.5,.95,(bw+w)*.5,fh-.75);}
  else if(st==2){bw=1.6;fh=3.85;dep=.2;R=vec4(.035,1.25+h1*.3,bw-.035,fh-.35);pr=.42;gF0=vec3(.10);}
  else if(st==3){bw=2.4+h1*.8;fh=3.9;dep=.55;R=vec4(.42,.55,bw-.42,fh-.25);}
  else if(st==4){bw=5.6+h1*1.;fh=2.95;dep=1.25;gh=3.6;R=vec4(.35,1.12,bw-.35,fh-.28);}
  else{bw=2.7+h1*1.2;fh=3.3;dep=.16;R=vec4(.5,.95,bw-.5,fh-.55);}
  float nb=max(1.,floor(L/bw+.5));float k=L/nb/bw;bw*=k;R.xz*=k;float top=st==0?1.6:1.1;float nf=max(1.,floor((H-gh-top)/fh+.3));float fk=(H-gh-top)/nf/fh;fh*=fk;R.yw*=fk;
  float y=v-gh;vec2 id=vec2(floor(u/bw),floor(y/fh));vec2 q=vec2(mod(u,bw),mod(y,fh));float mask=1.;float lob=0.;
  if(y<0.){// 1階：ガラス張りのロビー・店舗（店名などは入れない）
    float B=st==0||st==2||st==3||st==1?bw*max(1.,floor(6./bw+.5)):bw*max(1.,floor(3.6/bw+.5));B=min(B,L);bw=B;q=vec2(mod(u,bw),v);id=vec2(floor(u/bw),-1.);fh=gh;float cw=min(.45,bw*.12);R=vec4(cw,.32,bw-cw,gh-.95);dep=.5;lob=1.;}
  else if(y>nf*fh)mask=0.;
  // 機械室の階（ガラリ）
  float mech=(H>70.&&y>0.)?step(.985-.012*0.,h11(floor(y/fh/14.)+sd)*.0+step(abs(mod(floor(y/fh)+floor(h2*9.),17.)-8.),.1)):0.;
  float ex=min(u,L-u);if(L>9.&&ex<.7&&lob<.5)mask*=smoothstep(.62,.7,ex);
  float cov=lob>.5?band(u,R.x,R.z,bw,fw.x)*band(v,R.y,R.w,1e3,fw.y):band(u,R.x,R.z,bw,fw.x)*band(y,R.y,R.w,fh,fw.y);cov*=mask;
  float near=clamp(1.-max(fw.x,fw.y)*3.2,0.,1.)*uDetail;
  // 外壁の色むら・雨だれ・目地
  float d1=vn(vec2(u*.9,v*.07)+sd)*.6+vn(vec2(u*.13,v*.11)+sd*2.)*.4;vec3 pc=col*(.86+.24*d1);pc*=1.-.10*near*vn(vec2(u*9.,v*1.2));
  float jt=1.-(1.-band(u,0.,.022,bw,fw.x))*(1.-band(y,0.,.022,fh,fw.y));if(lob<.5&&st!=5)pc*=1.-.42*jt;pc*=mix(.62,1.,smoothstep(0.,.5,v));
  if(lob>.5)pc*=.82;
  vec2 g=q;float side=0.;vec3 nT=vec3(0.,0.,1.);float sun=1.;
  if(cov>0.&&near>.02){vec2 e=q+vt.xy/vt.z*dep;float ing=inr(e,R,vec2(.012)+fw*.5);side=(1.-ing)*near;
    if(side>.01){vec2 ov=max(R.xy-e,0.)+max(e-R.zw,0.);vec2 tt=vec2(vt.x>0.?(R.z-q.x):(q.x-R.x),vt.y>0.?(R.w-q.y):(q.y-R.y))/max(abs(vt.xy),1e-4);nT=tt.x<tt.y?vec3(-sign(vt.x),0.,0.):vec3(0.,-sign(vt.y),0.);}
    g=mix(q,clamp(e,R.xy,R.zw),near);
    if(S.z>.02){vec2 r=g+S.xy/S.z*dep;sun=mix(1.,inr(r,R,vec2(.02)+fw*.5),near);}}
  // ガラス
  float wd=h21(id+sd);float glass=cov;vec3 inside=vec3(.035,.038,.04);float bl=0.;vec3 bc=vec3(0.);
  if(glass>0.){vec2 rid=vec2(floor(id.x/(cur>.5||st==2?3.:1.)),id.y)+floor(sd*50.);float rw=cur>.5||st==2?3.:1.;vec2 rq=vec2(mod(id.x,rw)*bw+g.x,g.y);float lv=smoothstep(130.,50.,dist)*near;
    inside=mix(vec3(.045,.047,.05),room(rq,vt,vec2(bw*rw,fh),rid,lob>.5?9.:5.5)*(lob>.5?1.15:1.),lv*.98);
    if(lob>.5){// ロビーのサッシ（方立・無目）と奥の壁の石張り・柱
      float fm=1.-(1.-band(g.x-R.x,0.,.05,max(1.,(R.z-R.x)/max(1.,floor((R.z-R.x)/1.5+.5))),fw.x))*(1.-band(g.y,2.5,2.57,1e3,fw.y));inside*=.8+.4*step(.5,h21(floor(vec2(u*.7+vt.x*2.,1.))));inside=mix(inside,vec3(.02),.0);sasr=fm;}
    float rb=h21(id*1.7+sd*3.);float down=lob>.5?0.:step(.46,wd)*mix(.12,1.,rb*rb);float edge=R.w-(R.w-R.y)*down;bl=smoothstep(edge-.02-fw.y,edge+.02+fw.y,g.y)*.88;if(max(fw.x,fw.y)>.6)bl=mix(bl,.27,.6);
    bc=mix(vec3(.50,.50,.47),vec3(.60,.59,.55),rb)*(.86+.14*step(.5,fract(g.y*9.))*near);}
  diffuseColor.rgb=mix(pc,mix(vec3(.010),bc*tint*.42,bl),glass*(1.-side));
  if(side>0.)diffuseColor.rgb=mix(diffuseColor.rgb,pc*.8,side*glass);
  if(mech>.5&&lob<.5&&y<nf*fh){float lo=band(v,.0,.11,.2,fw.y);diffuseColor.rgb=col*mix(.25,.6,lo);glass=0.;side=0.;gRough=.6;}
  if(sasr>0.){diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.10,.10,.105),sasr*glass*(1.-side));glass*=1.-sasr;}
  gWin=glass*(1.-side);totalEmissiveRadiance+=inside*tint*(1.-bl)*gWin*.8;gSunMul=mix(1.,mix(1.,sun,.96),gWin);
  gRough=mix(pr,.035,gWin);gMetal=(st==0||st==2)?.0:.0;
  // ガラス1枚ごとのわずかな傾きと波打ち
  vec2 wob=(h22(id+sd*9.)-.5)*.011+(vec2(vn(vec2(u,v)*.9+id*3.),vn(vec2(u,v)*.9+id*5.+9.))-.5)*.010;gN=normalize(N+(T*wob.x+vec3(0.,1.,0.)*wob.y)*gWin);
  if(side*glass>.5)gN=normalize(T*nT.x+vec3(0.,nT.y,0.)+N*nT.z+1e-4);gSky=gWin;
  }}`;
export function facadeMaterial(detail = 1) {
  const m = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 1, metalness: 0, envMapIntensity: 1 });
  return fx(m, (sh) => {
    sh.uniforms.uDetail = { value: detail };
    varyings(sh, 'attribute vec4 bld; attribute vec3 bcol; flat varying vec4 vB; flat varying vec3 vWN; flat varying vec3 vCol;', 'vB=bld;vCol=bcol;vWN=normalize(normal);', FS);
    sh.fragmentShader = sh.fragmentShader
      .replace('vec4 diffuseColor = vec4( diffuse, opacity );', 'vec4 diffuseColor = vec4( diffuse, opacity ); float gRough=.7,gMetal=0.; vec3 gN=vWN;')
      .replace('#include <map_fragment>', MAPF)
      .replace('#include <roughnessmap_fragment>', 'float roughnessFactor = gRough;')
      .replace('#include <metalnessmap_fragment>', 'float metalnessFactor = gMetal;')
      .replace('#include <normal_fragment_maps>', 'normal = normalize(mat3(viewMatrix)*gN);')
      .replace('#include <lights_physical_fragment>', '#include <lights_physical_fragment>\n material.specularColor=mix(material.specularColor,gF0,gWin); material.specularColorBlended=mix(material.specularColorBlended,gF0,gWin); material.roughness=mix(material.roughness,.045,gWin);')
      // 向かいのビルの映り込み（近似）：反射の向きが低いときは、空ではなく街並みの影絵を映す
      .replace('#include <lights_fragment_maps>', `#include <lights_fragment_maps>
        if(gSky>.01){vec3 rw=transpose(mat3(viewMatrix))*reflect(-geometryViewDir,normal);vec2 hd=normalize(rw.xz+1e-5);float el=rw.y/max(length(rw.xz),.05);
          vec3 q=vWP+rw*70./max(length(rw.xz),.35);vec2 c=floor(q.xz/34.);float hb=h21(c+3.)*h21(c+11.)*150.+18.;float ed=fwidth(q.y)+.5;float oc=smoothstep(hb+ed,hb-ed,q.y);
          float al=dot(q.xz,vec2(hd.y,-hd.x));float w=band(al,.6,2.6,3.2,fwidth(al)+.1)*band(q.y,1.,3.,3.9,fwidth(q.y)+.1);float li=.055+.36*max(0.,dot(hd,-normalize(uSunW.xz)))*uSunW.y*step(.35,h21(c+21.));vec3 bc=mix(vec3(.9,.88,.84),vec3(.62,.66,.70),h21(c+5.))*li;bc=mix(bc,vec3(.045,.06,.075),w*.88);{float tr=vn(vec2(al*.35,q.y*.4))*9.+2.;bc=mix(vec3(.022,.032,.014)*(1.+vn(vec2(al,q.y)*2.)*1.5),bc,smoothstep(tr-1.2,tr+1.2,q.y));bc=mix(vec3(.10,.10,.098),bc,smoothstep(.0,.6,q.y));}
          radiance=mix(radiance,bc,oc*gSky*.92);}`);
  }, 'facade' + detail);
}
// 用途・高さ・乱数から形式と色を決める（仮の見た目）
const SRGB = (h) => new THREE.Color(h);
const PAL = { glass: [0x8d959a, 0x7b858c, 0xa3a9ac, 0x6d757b], stone: [0xcfc8bb, 0xb9b2a6, 0xd9d5cb, 0xa79c8e, 0xc3c2bd, 0x8f8579], metal: [0xc4c8ca, 0xb2b8bb, 0xd6d8d7, 0x9aa1a5], apt: [0xd8d2c6, 0xc6bcae, 0xe0ddd4, 0xb0a595, 0xa58f7d], misc: [0xcfc9be, 0xbdb6ab, 0xdad6cc, 0xa89f94, 0xc7c3bc, 0x9d8b7c] };
export function styleOf(b, r) { const h = b.h, u = b.u; const p = (a) => SRGB(a[(r() * a.length) | 0]); const k = r();
  if (h >= 60) return k < 0.36 ? [0, p(PAL.glass)] : k < 0.62 ? [1, p(PAL.stone)] : k < 0.82 ? [3, p(PAL.stone)] : [2, p(PAL.metal)];
  if (h >= 28) return u === '412' || u === '411' ? [4, p(PAL.apt)] : k < 0.3 ? [0, p(PAL.glass)] : k < 0.65 ? [2, p(PAL.metal)] : [1, p(PAL.stone)];
  if (u === '412' || u === '411' || u === '415') return [4, p(PAL.apt)];
  if (u === '421' || u === '422') return k < 0.5 ? [1, p(PAL.stone)] : [2, p(PAL.stone)];
  return k < 0.25 ? [2, p(PAL.metal)] : [5, p(PAL.misc)]; }
// 建物を 260m 角のまとまりごとに1つの形にする
export function buildBuildings(data, scene, matNear, matFar, focus) {
  const cells = new Map(); const S = 260; let count = 0, tris = 0; const r = rng(20);
  for (const b of data.buildings) { let P = b.p; if (P.length < 3) continue; const h = Math.max(2.6, b.h); let area = 0; for (let i = 0; i < P.length; i++) { const a = P[i], c = P[(i + 1) % P.length]; area += a[0] * c[1] - c[0] * a[1]; } if (area > 0) P = P.slice().reverse();
    let cx = 0, cz = 0; for (const p of P) { cx += p[0]; cz += p[1]; } cx /= P.length; cz /= P.length; const key = Math.floor(cx / S) + ',' + Math.floor(cz / S); let g = cells.get(key); if (!g) cells.set(key, g = { p: [], n: [], u: [], b: [], c: [], cx: (Math.floor(cx / S) + 0.5) * S, cz: (Math.floor(cz / S) + 0.5) * S });
    const [st, col] = styleOf({ h, u: b.u }, r), seed = r() * 97; count++;
    const v = (x, y, z, nx, ny, nz, uu, vv, L) => { g.p.push(x, y, z); g.n.push(nx, ny, nz); g.u.push(uu, vv); g.b.push(seed, h, st, L); g.c.push(col.r, col.g, col.b); };
    for (let i = 0; i < P.length; i++) { const a = P[i], c = P[(i + 1) % P.length]; const dx = c[0] - a[0], dz = c[1] - a[1], L = Math.hypot(dx, dz); if (L < 0.05) continue; const nx = -dz / L, nz = dx / L; // 外向き
      for (const [q, y, uu] of [[a, 0, 0], [c, 0, L], [c, h, L], [a, 0, 0], [c, h, L], [a, h, 0]]) v(q[0], y, q[1], nx, 0, nz, uu, y, L); }
    // パラペット（立ち上がり）の内側に屋根。ひと回り低くする
    const v2 = P.map(p => new THREE.Vector2(p[0], p[1])); let T = []; try { T = THREE.ShapeUtils.triangulateShape(v2, []); } catch (e) { T = []; } const ry = h > 12 ? h - 0.9 : h;
    for (const t of T) { const [a, c, d] = t.map(i => P[i]); const cr = (c[0] - a[0]) * (d[1] - a[1]) - (c[1] - a[1]) * (d[0] - a[0]); for (const q of cr > 0 ? [a, d, c] : [a, c, d]) v(q[0], ry, q[1], 0, 1, 0, 0, 0, 1); } }
  const out = []; for (const g of cells.values()) { const G = new THREE.BufferGeometry(); G.setAttribute('position', new THREE.Float32BufferAttribute(g.p, 3)); G.setAttribute('normal', new THREE.Float32BufferAttribute(g.n, 3)); G.setAttribute('uv', new THREE.Float32BufferAttribute(g.u, 2)); G.setAttribute('bld', new THREE.Float32BufferAttribute(g.b, 4)); G.setAttribute('bcol', new THREE.Float32BufferAttribute(g.c, 3));
    const near = Math.hypot(g.cx - focus.x, g.cz - focus.z) < 520; const m = new THREE.Mesh(G, near ? matNear : matFar); m.castShadow = near; m.receiveShadow = true; m.userData.far = !near; m.matrixAutoUpdate = false; scene.add(m); out.push(m); tris += g.p.length / 9; }
  return { meshes: out, count, tris }; }
