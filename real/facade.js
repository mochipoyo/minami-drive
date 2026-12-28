// 建物の外壁：PLATEAU の外形と高さ（LOD1 相当）に、窓割り・窓の奥行き・ガラスの反射・室内をシェーダーで与える。
// 実データ：外形・高さ・用途・階数（PLATEAU）。窓の段数は階数に合わせる。
// 推定・演出：外壁の色・材質・窓の幅・汚れ・1階の店構え。建物ごとの割り当ては styleOf と NAMED（docs/real/07）。外観画像（PLATEAU LOD2）があれば real/plateau.js が差し替える
import * as THREE from 'three';
import { fx, varyings, GLSL_NOISE, rng } from '#shared';
const FS = `flat varying vec4 vB; flat varying vec2 vE; flat varying vec3 vWN; flat varying vec3 vCol; uniform float uDetail; uniform float uNight; uniform float uLit; uniform float uShop; uniform float uLook;
${GLSL_NOISE}
// 夜の点灯（Phase 11B）：建物の番号 sd と階 id.y から毎回同じ形に決まる。返す値は x 点灯・y 明るさ・z 色（0 白・1 昼光・2 電球色）。実際の点灯の記録ではなく、演出
// オフィスは借りている階のまとまりごとに「全体・一部・消灯（残業の窓だけ）」、住宅とホテルは部屋ごと
vec3 litOf(vec2 id,float sd,bool home){
  if(home){vec2 r=vec2(floor(id.x*.5),id.y);return vec3(step(h21(r*1.31+sd),uLit*1.05),.55+.75*h21(r*2.7+sd),h21(r+sd*3.)<.62?2.:0.);}
  float n=1.+floor(h11(sd+1.3)*2.999),tn=floor(id.y/n),a=h21(vec2(tn*1.7+.3,sd)),c=h21(vec2(tn+4.,sd*1.9)),z=4.+floor(h11(sd+5.1)*5.);float zn=floor((id.x+floor(9.*h21(vec2(id.y,sd+2.))))/z);
  float on=a<uLit*.72?step(h21(id*1.9+sd),.965):a<uLit*1.75?step(h21(vec2(zn,id.y*1.3+sd)),.46):step(h21(id*1.31+sd*7.),.035*step(.01,uLit)*(uLit<.1?.4:1.));
  return vec3(on,.72+.50*c+.10*h21(id+sd),c<.58?0.:c<.84?1.:2.);}
vec3 litCol(float k){return k>1.5?vec3(1.12,.86,.56):k>.5?vec3(.93,.98,1.04):vec3(1.03,.97,.87);}
float gWin=0.; float gSky=0.; float nBl=0.; vec3 nWm=vec3(0.); float sasr=0.; vec3 gF0=vec3(.04);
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
  else if(st==6){bw=7.2;fh=3.1;dep=2.6;gh=3.4;R=vec4(.32,1.05,bw-.32,fh-.42);}                    // 立体駐車場：腰壁と開口
  else if(st==7){bw=3.5+h1*.5;fh=3.1;dep=.3;R=vec4(bw*.5-1.02,.85,bw*.5+1.02,fh-.55);}               // ホテル：客室ごとの窓
  else if(st==8){bw=3.6+h1;fh=3.6;dep=.14;R=vec4(.3,.7,bw-.3,fh-.7);cur=1.;}                         // 低層の店舗
  else if(st==9){bw=1.5;fh=3.8;dep=.04;R=vec4(.035,.95,bw-.035,fh-.03);cur=1.;gF0=vec3(.17,.165,.155);pr=.22;tint=vec3(.62,.60,.56);} // 濃いガラスのカーテンウォール
  else{bw=2.7+h1*1.2;fh=3.3;dep=.16;R=vec4(.5,.95,bw-.5,fh-.55);}
  float nb=max(1.,floor(L/bw+.5));float k=L/nb/bw;bw*=k;R.xz*=k;float top=st==0||st==9?1.6:1.1;float nf=vE.x>1.5?vE.x-1.:max(1.,floor((H-gh-top)/fh+.3));float fk=(H-gh-top)/nf/fh;fh*=fk;R.yw*=fk;
  float y=v-gh;vec2 id=vec2(floor(u/bw),floor(y/fh));vec2 q=vec2(mod(u,bw),mod(y,fh));float mask=1.;float lob=0.;
  if(y<0.){// 1階：ガラス張りのロビー・店舗（店名などは入れない）
    float B=st<4||st==7||st==9?bw*max(1.,floor(6./bw+.5)):bw*max(1.,floor(3.6/bw+.5));B=min(B,L);bw=B;q=vec2(mod(u,bw),v);id=vec2(floor(u/bw),-1.);fh=gh;float cw=min(.45,bw*.12);R=vec4(cw,.32,bw-cw,gh-.95);dep=.5;lob=1.;if(st==6){R=vec4(cw,.02,bw-cw,gh-.5);dep=3.;}else if(vE.y>.5){R=vec4(cw*.6,.08,bw-cw*.6,min(gh-1.15,2.75));dep=.35;}}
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
  { // 窓台の下の雨だれ・屋上の笠木からの垂れ・足元の跳ね返り、タイル張りの目地
    float un=max(0.,1.-fw.x*1.5);float str=vn(vec2(u*13.+sd,floor(y/fh)*7.))*vn(vec2(u*3.1,sd));float below=lob<.5?smoothstep(-1.1,0.,q.y-R.y)*step(q.y,R.y)*step(R.x-.1,q.x)*step(q.x,R.z+.1):0.;
    pc*=1.-un*.42*str*below*(H<70.?1.:.45);pc*=1.-.34*smoothstep(3.2,0.,H-v)*vn(vec2(u*4.3,sd*3.))*(H<70.?1.:.4);pc*=1.-.30*smoothstep(.55,0.,v)*(.5+vn(vec2(u*2.,v*3.)));
    if(st==4||st==7||(st==5&&h2>.4)||(st==8&&h2>.6)){float br=floor(v/.05);float bx=u+.05*mod(br,2.);float tn=max(0.,1.-max(fw.x,fw.y)*28.);float jx=1.-(1.-band(bx,0.,.007,.1,fw.x))*(1.-band(v,0.,.007,.05,fw.y));pc*=mix(.91,mix(.88+.2*h21(vec2(floor(bx/.1),br)),.62,jx),tn);pr=.42;}}
  vec2 g=q;float side=0.;vec3 nT=vec3(0.,0.,1.);float sun=1.;
  if(cov>0.&&near>.02){vec2 e=q+vt.xy/vt.z*dep;float ing=inr(e,R,vec2(.012)+fw*.5);side=(1.-ing)*near;
    if(side>.01){vec2 ov=max(R.xy-e,0.)+max(e-R.zw,0.);vec2 tt=vec2(vt.x>0.?(R.z-q.x):(q.x-R.x),vt.y>0.?(R.w-q.y):(q.y-R.y))/max(abs(vt.xy),1e-4);nT=tt.x<tt.y?vec3(-sign(vt.x),0.,0.):vec3(0.,-sign(vt.y),0.);}
    g=mix(q,clamp(e,R.xy,R.zw),near);
    if(S.z>.02){vec2 r=g+S.xy/S.z*dep;sun=mix(1.,inr(r,R,vec2(.02)+fw*.5),near);}}
  float shut=0.,kd=0.;if(lob>.5&&vE.y>.5&&st!=6){kd=h21(id*3.3+sd);if(vE.y<1.5&&kd>.62)shut=kd>.80?2.:1.;if(vE.y>1.5&&kd>.45)shut=2.;}
  // ガラス
  float wd=h21(id+sd);float glass=cov;vec3 inside=vec3(.035,.038,.04);float bl=0.;vec3 bc=vec3(0.);
  if(glass>0.){vec2 rid=vec2(floor(id.x/(cur>.5||st==2?3.:1.)),id.y)+floor(sd*50.);float rw=cur>.5||st==2?3.:1.;vec2 rq=vec2(mod(id.x,rw)*bw+g.x,g.y);float lv=smoothstep(130.,50.,dist)*near;
    if(st==6){float dk=smoothstep(R.y,R.w,g.y);inside=vec3(.018)+vec3(.30,.32,.33)*step(.84,dk)*band(u+vt.x/vt.z*3.,.3,1.5,3.6,fw.x)*.7+vec3(.035)*(1.-dk);glass=0.;pc=mix(pc,inside*.9,cov*(1.-side));}
    inside=mix(vec3(.045,.047,.05),room(rq,vt,vec2(bw*rw,fh),rid,lob>.5?9.:5.5)*(lob>.5?1.15:1.),lv*.98);
    if(lob>.5){// ロビーのサッシ（方立・無目）と奥の壁の石張り・柱
      float fm=1.-(1.-band(g.x-R.x,0.,.05,max(1.,(R.z-R.x)/max(1.,floor((R.z-R.x)/1.5+.5))),fw.x))*(1.-band(g.y,2.5,2.57,1e3,fw.y));inside*=.8+.4*step(.5,h21(floor(vec2(u*.7+vt.x*2.,1.))));sasr=fm;if(vE.y>.5){float sh=step(.55,fract(g.y*1.6))*step(.25,h21(floor(vec2((u+vt.x*2.)*5.,g.y*1.6))+id));inside=inside*1.5+vec3(.32,.30,.26)*(.4+.6*sh*h21(floor(vec2((u+vt.x*2.)*9.,g.y*8.))+3.));}}
    float rb=h21(id*1.7+sd*3.);float down=lob>.5?0.:step(.46,wd)*mix(.12,1.,rb*rb);float edge=R.w-(R.w-R.y)*down;bl=smoothstep(edge-.02-fw.y,edge+.02+fw.y,g.y)*.88;if(max(fw.x,fw.y)>.6)bl=mix(bl,.27,.6);
    bc=mix(vec3(.50,.50,.47),vec3(.60,.59,.55),rb)*(.86+.14*step(.5,fract(g.y*9.))*near);}
  if(uNight>0.&&glass>0.){vec2 rd2=vec2(floor(id.x/(cur>.5||st==2?3.:1.)),id.y)+floor(sd*50.);float aw=smoothstep(.45,1.3,max(fw.x/bw,fw.y/fh));float pl=lob>.5?.25+.75*uShop:clamp(uLit*(.35+1.3*h21(vec2(id.y,sd))),0.,1.);float lt=mix(step(h21(rd2*1.31+sd*7.),pl),pl,aw);vec3 wm=st==4||st==7?vec3(1.12,.86,.56):mix(vec3(1.,.96,.88),vec3(1.05,.90,.70),step(.7,h21(rd2+5.)));
    if(uLook>.5&&lob<.5){vec3 L2=litOf(vec2(rd2.x,id.y),sd,st==4||st==7);float av=uLit*.5;lt=mix(L2.x,av,aw)*L2.y*1.25;wm=litCol(L2.z);}
    if(st!=6){inside=mix(inside,(inside*.12+.019)*wm*lt*(.45+1.1*h21(rd2*2.7+1.))*(lob>.5?1.9:1.),uNight);nBl=bl*lt*uNight*(lob>.5?0.:1.);nWm=wm;}}
  diffuseColor.rgb=mix(pc,mix(vec3(.010),bc*tint*.42,bl),glass*(1.-side));
  if(side>0.)diffuseColor.rgb=mix(diffuseColor.rgb,pc*.8,side*glass);
  if(lob>.5&&vE.y>.5&&st!=6){ // 店構え：看板の帯（文字なし）・シャッター・壁と扉
    float fa=step(R.w+.12,v)*step(v,gh-.12)*step(.12,q.x)*step(q.x,bw-.12);float hh=h21(id+sd*5.);vec3 fc=hh<.3?vec3(.50,.47,.40):hh<.5?vec3(.045,.07,.12):hh<.66?vec3(.17,.03,.025):hh<.82?vec3(.03,.10,.065):vec3(.07,.065,.06);if(shut<1.5&&vE.y<1.5){diffuseColor.rgb=mix(diffuseColor.rgb,fc*(.85+.2*d1),fa);gRough=.5;totalEmissiveRadiance+=(fc*.5+.03)*fa*uNight*.30*step(hh,.2+.8*uShop);}
    if(shut>.5&&glass>0.){if(shut<1.5){float lo=band(v,.0,.055,.075,fw.y);diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.33,.335,.33)*(.55+.5*lo)*(.8+.3*d1),glass);}else{float dr=step(abs(q.x-bw*.5),.48)*step(v,2.12);vec3 dc=vec3(.10,.105,.11)*(.8+.4*step(.03,abs(abs(q.x-bw*.5)-.44)));diffuseColor.rgb=mix(diffuseColor.rgb,mix(pc,dc,dr),glass);}glass=0.;side=0.;bl=1.;}}
  if(mech>.5&&lob<.5&&y<nf*fh){float lo=band(v,.0,.11,.2,fw.y);diffuseColor.rgb=col*mix(.25,.6,lo);glass=0.;side=0.;gRough=.6;}
  if(sasr>0.&&glass>0.){diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.10,.10,.105),sasr*glass*(1.-side));glass*=1.-sasr;}
  gWin=glass*(1.-side);totalEmissiveRadiance+=inside*tint*(1.-bl)*gWin*.8+nWm*nBl*gWin*.026;gSunMul=mix(1.,mix(1.,sun,.96),gWin);
  gRough=mix(pr,.035,gWin);gMetal=(st==0||st==2)?.0:.0;
  // ガラス1枚ごとのわずかな傾きと波打ち
  vec2 wob=(h22(id+sd*9.)-.5)*.011+(vec2(vn(vec2(u,v)*.9+id*3.),vn(vec2(u,v)*.9+id*5.+9.))-.5)*.010;gN=normalize(N+(T*wob.x+vec3(0.,1.,0.)*wob.y)*gWin);
  if(side*glass>.5)gN=normalize(T*nT.x+vec3(0.,nT.y,0.)+N*nT.z+1e-4);gSky=gWin;
  }}`;
// photo：PLATEAU の外観画像。上の階は画像、1〜2階（隣の建物の写り込みやぼけが多い所）は画像の色に合わせた推定の外壁
const PHF = `
{ vec3 ph=phCol(texture2D(tP,vUP).rgb); float H=vB.y,cut=H>45.?10.4:H>9.?4.2:0.; float k=vWN.y>.5?1.:smoothstep(cut-.03,cut+.03,vRU.y); float wall=1.-smoothstep(.3,.6,abs(vWN.y)); float gl=wall*(1.-smoothstep(.05,.19,dot(ph,vec3(.3,.6,.1)))); float d=length(vWP-cameraPosition),nk=exp(-d*.018); ph*=1.+nk*.26*(vn(vRU*13.)+vn(vRU*41.)-1.);
  float bnd=(1.-step(.5,vWN.y))*step(.1,cut)*(1.-smoothstep(.28,.32,abs(vRU.y-cut-.1))); ph=mix(ph,ph*.6+.10,bnd*.6);
  diffuseColor.rgb=mix(diffuseColor.rgb,ph,k); totalEmissiveRadiance*=1.-k; if(uNight>0.&&uLook>.5&&wall*k>0.){ // 窓の形を、階高と柱の間に合わせて切り出す（画像の窓とは一致しない。推定）
    int st=int(vB.z+.5);bool home=st==4||st==7;float sd=vB.x,fh=vE.x>1.5?H/vE.x:home?3.0:3.95,bw=home?3.4:st==1?2.7+h11(sd)*.6:st==5?2.6:1.65+h11(sd)*.5;vec2 id=floor(vRU/vec2(bw,fh)),q=mod(vRU,vec2(bw,fh)),fw=vec2(fwidth(vRU.x),fwidth(vRU.y))+1e-4;float gx=home?.75:st==1?.55:.07;
    float cv=band(vRU.x,gx,bw-gx,bw,fw.x)*band(vRU.y,.95,min(2.75,fh-.45),fh,fw.y);vec3 L2=litOf(id,sd,home);float av=smoothstep(.8,2.2,max(fw.x/bw,fw.y/fh));float up=.55+.75*smoothstep(1.0,2.7,q.y);float mull=home?1.:1.-.35*band(vRU.x,0.,.05,bw*.5,fw.x);
    float lit=mix(L2.x*L2.y*up,uLit*.45,av)*cv*mull*mix(.62,1.,1.-smoothstep(.10,.30,dot(ph,vec3(.3,.6,.1))));totalEmissiveRadiance+=litCol(L2.z)*lit*wall*k*uNight*.034;}
  else if(uNight>0.){vec2 cq=floor(vRU/vec2(3.1,3.9));float pl=clamp(uLit*(.35+1.3*h21(vec2(cq.y,vB.x))),0.,1.),aw=smoothstep(.4,1.2,max(fwidth(vRU.x)/3.1,fwidth(vRU.y)/3.9));totalEmissiveRadiance+=mix(vec3(1.,.95,.86),vec3(1.05,.88,.66),step(.7,h21(cq+3.)))*mix(step(h21(cq*1.7+vB.x),pl),pl,aw)*(1.-smoothstep(.10,.26,dot(ph,vec3(.3,.6,.1))))*wall*k*uNight*.024*(.45+1.1*h21(cq*2.3+7.));} gWin*=1.-k; gSky=max(gSky*(1.-k),gl*k*.55); gRough=mix(gRough,mix(.78,.14,gl),k); gSunMul=mix(gSunMul,1.,k); gN=normalize(mix(gN,vWN,k)); }`;
const PH = `uniform sampler2D tP; varying vec2 vUP; float gGl=0.;
vec3 phCol(vec3 c){float l=dot(c,vec3(.2126,.7152,.0722));c=mix(vec3(l),c,.74)*vec3(1.09,1.0,.915);return pow(max(c,0.),vec3(.84))*1.20+.006;}
`;
// 向かいの建物・並木の映り込みの近似（real/street.js でも使う）
export const REFL = `#include <lights_fragment_maps>
        if(gSky>.01){vec3 rw=transpose(mat3(viewMatrix))*reflect(-geometryViewDir,normal);vec2 hd=normalize(rw.xz+1e-5);float el=rw.y/max(length(rw.xz),.05);
          vec3 q=vWP+rw*70./max(length(rw.xz),.35);vec2 c=floor(q.xz/34.);float hb=h21(c+3.)*h21(c+11.)*150.+18.;float ed=fwidth(q.y)+.5;float oc=smoothstep(hb+ed,hb-ed,q.y);
          float al=dot(q.xz,vec2(hd.y,-hd.x));float w=band(al,.6,2.6,3.2,fwidth(al)+.1)*band(q.y,1.,3.,3.9,fwidth(q.y)+.1);float li=.055+.36*max(0.,dot(hd,-normalize(uSunW.xz)))*max(uSunW.y,0.)*step(.35,h21(c+21.));li*=1.-.93*uNight;vec3 bc=mix(vec3(.9,.88,.84),vec3(.62,.66,.70),h21(c+5.))*li;bc=mix(bc,vec3(.045,.06,.075),w*.88);{float tr=vn(vec2(al*.35,q.y*.4))*9.+2.;bc=mix(vec3(.022,.032,.014)*(1.+vn(vec2(al,q.y)*2.)*1.5),bc,smoothstep(tr-1.2,tr+1.2,q.y));bc=mix(vec3(.10,.10,.098),bc,smoothstep(.0,.6,q.y));}
          radiance=mix(radiance,bc,oc*gSky*.92);}`;
export function facadeMaterial(detail = 1, photo = null) {
  const m = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 1, metalness: 0, envMapIntensity: 1 });
  if (photo) m.side = THREE.DoubleSide;
  return fx(m, (sh) => {
    if (photo) sh.uniforms.tP = { value: photo };
    sh.uniforms.uDetail = { value: detail };
    varyings(sh, (photo ? 'attribute vec2 uvp; varying vec2 vUP;' : '') + 'attribute vec4 bld; attribute vec3 bcol; attribute vec2 bex; flat varying vec4 vB; flat varying vec2 vE; flat varying vec3 vWN; flat varying vec3 vCol;', (photo ? 'vUP=uvp;' : '') + 'vB=bld;vE=bex;vCol=bcol;vWN=normalize(normal);', (photo ? PH : '') + FS);
    sh.fragmentShader = sh.fragmentShader
      .replace('vec4 diffuseColor = vec4( diffuse, opacity );', 'vec4 diffuseColor = vec4( diffuse, opacity ); float gRough=.7,gMetal=0.; vec3 gN=vWN;')
      .replace('#include <map_fragment>', photo ? MAPF.replace('vec3 col=vCol;', 'vec3 col=mix(phCol(textureLod(tP,vUP,4.5).rgb),vCol,.45);') + PHF : MAPF)
      .replace('#include <roughnessmap_fragment>', 'float roughnessFactor = gRough;')
      .replace('#include <metalnessmap_fragment>', 'float metalnessFactor = gMetal;')
      .replace('#include <normal_fragment_maps>', 'normal = normalize(mat3(viewMatrix)*gN);')
      .replace('#include <lights_physical_fragment>', '#include <lights_physical_fragment>\n material.specularColor=mix(material.specularColor,gF0,gWin); material.specularColorBlended=mix(material.specularColorBlended,gF0,gWin); material.roughness=mix(material.roughness,.045,gWin);')
      // 向かいのビルの映り込み（近似）：反射の向きが低いときは、空ではなく街並みの影絵を映す
      .replace('#include <lights_fragment_maps>', REFL);
  }, 'facade' + detail + (photo ? 'p' : ''));
}
// 形式と色の割り当て。用途（PLATEAU のコード）・高さ・階数から建物の種類を決め、色は乱数（推定）
const SRGB = (h) => new THREE.Color(h);
const PAL = { glass: [0x8d959a, 0x7b858c, 0xa3a9ac, 0x6d757b], stone: [0xcfc8bb, 0xb9b2a6, 0xd9d5cb, 0xa79c8e, 0xc3c2bd, 0x8f8579], metal: [0xc4c8ca, 0xb2b8bb, 0xd6d8d7, 0x9aa1a5], apt: [0xd8d2c6, 0xc6bcae, 0xe0ddd4, 0xb0a595, 0xa58f7d, 0x94705a], misc: [0xcfc9be, 0xbdb6ab, 0xdad6cc, 0xa89f94, 0xc7c3bc, 0x9d8b7c, 0x8d6f5d], park: [0xb9b8b2, 0xc9c7bf, 0xa5a6a3] };
// 区間の中の主な超高層ビル：位置で見分けて、一般に知られている外観の特徴に近い形式と色を手で割り当てる（推定。寸法・色を測ったものではない）。y：竣工年（新宿区の資料）
export const NAMED = [
  { x: -597, z: -156, r: 26, h: 150, st: 9, c: 0x1b1c1d, y: 1974 }, { x: -456, z: -134, r: 26, h: 150, st: 1, c: 0x9b8468, y: 1979 }, { x: -464, z: -277, r: 24, h: 150, st: 3, c: 0xb39f86, y: 1978 },
  { x: -397, z: -242, r: 26, h: 150, st: 3, c: 0xd6d1c6, y: 1976 }, { x: -720, z: -125, r: 40, h: 150, st: 1, c: 0x9fa6ab, y: 1974, tri: 1 }, { x: -681, z: -294, r: 30, h: 150, st: 1, c: 0xc2b1a0 },
  { x: -552, z: 58, r: 40, h: 100, st: 7, c: 0xd9d3c6, y: 1971 }, { x: -462, z: -13, r: 20, h: 100, st: 2, c: 0xb4b9be, y: 1987 }, { x: -416, z: 19, r: 20, h: 100, st: 0, c: 0x87929a, y: 1992 }, { x: -531, z: 207, r: 24, h: 100, st: 9, c: 0x4c5257, y: 1990 }];
// 建物の種類：tower ガラス・コンクリートの高層オフィス / apt タイル張りの集合住宅 / misc 雑居ビル / shop 商業・低層店舗 / hotel / park 立体駐車場 / public 文教・官公庁
export function kindOf(h, u, area) { if (u === '431' && h < 40) return 'park'; if (u === '403') return 'hotel'; if (u === '411' || u === '412' || u === '414' || u === '415') return 'apt'; if (h >= 45) return 'tower'; if (u === '421' || u === '422') return 'public'; if (u === '402' || u === '404') return 'shop'; if (area < 700) return 'misc'; return 'office'; }
export function styleOf(b, r) { const h = b.h, k = r(), p = (a) => SRGB(a[(r() * a.length) | 0]); switch (kindOf(h, b.u, b.area || 0)) {
  case 'park': return [6, p(PAL.park)]; case 'hotel': return [7, p(PAL.stone)]; case 'apt': return [4, p(PAL.apt)];
  case 'tower': return k < 0.40 ? [0, p(PAL.glass)] : k < 0.64 ? [1, p(PAL.stone)] : k < 0.82 ? [3, p(PAL.stone)] : [2, p(PAL.metal)];
  case 'public': return k < 0.5 ? [1, p(PAL.stone)] : [2, p(PAL.stone)]; case 'shop': return h < 14 ? [8, p(PAL.misc)] : k < 0.35 ? [0, p(PAL.glass)] : k < 0.6 ? [2, p(PAL.metal)] : [5, p(PAL.misc)];
  case 'misc': return k < 0.18 ? [2, p(PAL.metal)] : h < 9 ? [8, p(PAL.misc)] : [5, p(PAL.misc)]; default: return k < 0.3 ? [0, p(PAL.glass)] : k < 0.65 ? [2, p(PAL.metal)] : [1, p(PAL.stone)]; } }
// 1階のつくり：0 ロビー、1 店舗が並ぶ、2 壁が多い（集合住宅の入口など）
const groundOf = (k, h) => k === 'misc' || k === 'shop' ? 1 : k === 'apt' ? 2 : k === 'office' && h < 30 ? 1 : 0;
// データの読み替え：三角形の超高層ビルは、低層の大屋根まで含む敷地の外形が最上部まで立ち上がっている（LOD1 の限界）。
// 大屋根（高さ約25m・推定）と、延べ床面積から逆算した大きさの三角形の塔（一辺約78m・推定）に分ける
function splitTri(b) { const P = b.p; let a = 0, x = 0, z = 0; for (let i = 0; i < P.length; i++) { const p = P[i], q = P[(i + 1) % P.length], c = p[0] * q[1] - q[0] * p[1]; a += c; x += (p[0] + q[0]) * c; z += (p[1] + q[1]) * c; } x /= 3 * a; z /= 3 * a; const e = P.map((p, i) => [Math.hypot(P[(i + 1) % P.length][0] - p[0], P[(i + 1) % P.length][1] - p[1]), i]).sort((m, n) => n[0] - m[0])[0][1], q = P[(e + 1) % P.length], t = Math.atan2(q[1] - P[e][1], q[0] - P[e][0]); const T = [], R = 43; for (let i = 0; i < 3; i++) for (const s of [-0.13, 0.13]) { const g = t + Math.PI / 2 + i * Math.PI * 2 / 3 + s; T.push([x + Math.cos(g) * R, z + Math.sin(g) * R]); } return [Object.assign({}, b, { h: 25, st: 2, roof: 1 }), Object.assign({}, b, { p: T })]; }
// 建物を 260m 角のまとまりごとに1つの形にする
export function buildBuildings(data, scene, matNear, matFar, focus, skip) { // b.sd（建物ごとの番号）があれば、どの順で作っても同じ見た目になる（タイル用）
  const rAll = rng(20); let r = rAll;
  const cells = new Map(); const S = 260; let count = 0, tris = 0; const list = [], kinds = {}; const L0 = [];
  data.buildings.forEach((b, i) => { if (b.p.length < 3) return; const ph = !!(skip && skip.has(i)); let cx = 0, cz = 0; for (const p of b.p) { cx += p[0]; cz += p[1]; } cx /= b.p.length; cz /= b.p.length; const n = b.sd === undefined && NAMED.find(n => b.h > n.h && Math.hypot(n.x - cx, n.z - cz) < n.r); if (n && n.tri) { const [lo, hi] = splitTri(b); L0.push([lo, { st: 0, c: 0x9aa3a8 }, ph], [hi, n, ph]); } else L0.push([b, n || undefined, ph]); });
  for (const [b, named, ph] of L0) { let P = b.p; const h = Math.max(2.6, b.h); let area = 0; for (let i = 0; i < P.length; i++) { const a = P[i], c = P[(i + 1) % P.length]; area += a[0] * c[1] - c[0] * a[1]; } if (area > 0) P = P.slice().reverse(); area = b.area || Math.abs(area) / 2; r = b.sd === undefined ? rAll : rng(b.sd * 7919 + 3);
    let cx = 0, cz = 0; for (const p of P) { cx += p[0]; cz += p[1]; } cx /= P.length; cz /= P.length; const key = Math.floor(cx / S) + ',' + Math.floor(cz / S); let g = cells.get(key); if (!g && !ph) cells.set(key, g = { p: [], n: [], u: [], b: [], c: [], e: [], cx: (Math.floor(cx / S) + 0.5) * S, cz: (Math.floor(cz / S) + 0.5) * S });
    let [st, col] = styleOf({ h, u: b.u, area }, r); const seed = r() * 97; if (named) { st = named.st; col = SRGB(named.c); } count++;
    // 階数（PLATEAU の属性）。1階あたり 2.5〜6m に収まらない値（棟続きの低層部など）は使わない
    const kd = kindOf(h, b.u, area), gh = st === 4 ? 3.6 : st === 6 ? 3.4 : h > 45 ? 6.4 : 4.2, fl = b.st > 1 && b.st < 90 && (h - gh - 1.1) / (b.st - 1) > 2.5 && (h - gh - 1.1) / (b.st - 1) < 6 ? b.st : h < gh + 3.4 ? 1.01 : 0, gk = groundOf(kd, h); kinds[kd] = (kinds[kd] || 0) + 1;
    list.push({ photo: ph, P, h, st, col: ph ? SRGB(0xb6b3ab) : col, kd, area, cx, cz, seed, gh, gk, fl, u: b.u, roof: b.roof }); if (ph) continue;
    const v = (x, y, z, nx, ny, nz, uu, vv, L) => { g.p.push(x, y, z); g.n.push(nx, ny, nz); g.u.push(uu, vv); g.b.push(seed, h, st, L); g.c.push(col.r, col.g, col.b); g.e.push(fl, gk); };
    for (let i = 0; i < P.length; i++) { const a = P[i], c = P[(i + 1) % P.length]; const dx = c[0] - a[0], dz = c[1] - a[1], L = Math.hypot(dx, dz); if (L < 0.05) continue; const nx = -dz / L, nz = dx / L; // 外向き
      for (const [q, y, uu] of [[a, 0, 0], [c, 0, L], [c, h, L], [a, 0, 0], [c, h, L], [a, h, 0]]) v(q[0], y, q[1], nx, 0, nz, uu, y, L); }
    // パラペット（立ち上がり）の内側に屋根。ひと回り低くする
    const v2 = P.map(p => new THREE.Vector2(p[0], p[1])); let T = []; try { T = THREE.ShapeUtils.triangulateShape(v2, []); } catch (e) { T = []; } const ry = h > 12 ? h - 0.9 : h;
    for (const t of T) { const [a, c, d] = t.map(i => P[i]); const cr = (c[0] - a[0]) * (d[1] - a[1]) - (c[1] - a[1]) * (d[0] - a[0]); for (const q of cr > 0 ? [a, d, c] : [a, c, d]) v(q[0], ry, q[1], 0, 1, 0, 0, 0, 1); } }
  const out = []; for (const g of cells.values()) { const G = new THREE.BufferGeometry(); for (const [k, a, n] of [['position', g.p, 3], ['normal', g.n, 3], ['uv', g.u, 2], ['bld', g.b, 4], ['bcol', g.c, 3], ['bex', g.e, 2]]) G.setAttribute(k, new THREE.Float32BufferAttribute(a, n));
    const near = Math.hypot(g.cx - focus.x, g.cz - focus.z) < 520; const m = new THREE.Mesh(G, near ? matNear : matFar); m.castShadow = near; m.receiveShadow = true; m.userData.far = !near; m.matrixAutoUpdate = false; scene.add(m); out.push(m); tris += g.p.length / 9; }
  return { meshes: out, count, tris, list, kinds }; }
