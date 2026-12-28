// ===== src/real/91d_street.js : 街路の設備（信号・標識・バス停・ベンチなど） =====
// 置く場所の考え方（docs/real/07）：超高層ビル街（青梅街道〜甲州街道の間）には電柱・電線を置かない。
// 位置に根拠があるもの：信号機（OpenStreetMap の信号のある交差点）、「東通り」のバス停、地下通路（OSM の layer=-1）。それ以外は推定・演出
// すべて車道の外に置く。走行の判定・歩行者の経路は変えない
const _solid=[];REAL.solid=_solid;// 確認用：置いたものの位置と大きさ
function put(name,x,z,r=0.4){_solid.push({name,x,z,r});}
const offRoad=(x,z,m=0)=>{for(const g of REAL.segs)if(segDist(g,x,z)<g.h+m)return false;return true;};
function segDist(g,x,z){const dx=g.x1-g.x0,dz=g.z1-g.z0,t=clamp(((x-g.x0)*dx+(z-g.z0)*dz)/(dx*dx+dz*dz||1),0,1);return Math.hypot(x-g.x0-dx*t,z-g.z0-dz*t);}
// 道路の範囲（歩道まで）：建物の部材や設備が道路に食い込まないかを調べるため
function realSegs(){REAL.segs=[];for(const r of NET.roads){const n=Math.max(1,Math.ceil(r.len/10));for(let i=0;i<n;i++){const s0=r.len*i/n,s1=r.len*(i+1)/n,m=(s0+s1)/2;const[lo,hi]=r.tRange(m);const a=lo-(r.walk[0]||0),b=hi+(r.walk[1]||0),c=(a+b)/2;const P=r.pt(s0,c),Q=r.pt(s1,c);REAL.segs.push({x0:P.x,z0:P.z,x1:Q.x,z1:Q.z,h:(b-a)/2,car:(hi-lo)/2});}}
  for(const n of NET.nodes)if(n.kind==='x'){const R=n.poly?Math.max(...n.poly.map(p=>Math.hypot(p[0]-n.x,p[1]-n.z)))*0.8:Math.max(n.hx,n.hz);REAL.segs.push({x0:n.x,z0:n.z,x1:n.x+0.01,z1:n.z,h:R,car:R*0.8});}}
function realRoadDist(x,z){let d=1e9;for(const g of REAL.segs)d=Math.min(d,segDist(g,x,z)-g.h);return d;}
// 道路 r の s 地点、進行方向 dir の左側の車道端から外へ d m の点と、その道を走る車から見える向き
function curbPt(r,s,dir,d){const[lo,hi]=r.tRange(s);const P=r.pt(s,dir>0?lo-d:hi+d);const h=dir>0?P.h:wrapA(P.h+Math.PI);return{x:P.x,y:P.y+0.15,z:P.z,h,f:fwd(h),rt:rightV(h)};}
const inBld=(x,z)=>SHINJUKU.data.buildings.some(b=>Math.abs(b.p[0][0]-x)<130&&Math.abs(b.p[0][1]-z)<130&&polyHas(b.p,x,z,0.5));
// ---- 信号機：LED の薄い灯器・庇・テーパー柱。灯火の位置と制御は既存のまま（Signal の heads / headPos / peds） ----
const SGL=0xb9bcb8,SGD=0x25282a;
const _sbox=(B,x,y,z,w,h,d,c,ry)=>B.box('metal',x,y,z,w,h,d,c,ry);
Signal.prototype.build=function(){const n=this.n,y=n.y||0,SB=this.SB;this.headPos=[];this.pedPos=[];const taper=GEO.taper||(GEO.taper=new THREE.CylinderGeometry(0.62,1,1,12)),visor=GEO.visor||(GEO.visor=new THREE.CylinderGeometry(0.168,0.168,0.24,14,1,true,Math.PI*0.5,Math.PI));
  for(const L in n.legs){const e=n.legs[L];const r=e.road;const dirIn=e.end==='end'?1:-1;if(dirIn>0?!r.nF:!r.nB)continue;if(r.def.pedOnly)continue;
    let h=legHeading[L];let along=(L==='N'||L==='S')?n.hz:n.hx;let cross=(L==='N'||L==='S')?n.hx:n.hz;
    if(n.poly){const P=r.at(e.end==='end'?r.len:0);h=e.end==='end'?P.h:wrapA(P.h+Math.PI);const[lo,hi]=r.tRange(e.end==='end'?r.len:0);cross=Math.max(Math.abs(lo),Math.abs(hi));along=polyRayDist(n.poly,n.x,n.z,h);}
    const f=fwd(h),rt=rightV(h);const far=along+(n.xwalk[OPP[L]]?n.xwW+1.6:1.6);const nL=r.lanes(dirIn).length+(r.patches.some(p=>p.kind==='turnR'&&p.dir===dirIn)?1:0);
    const mk=(sideSign,lat)=>{const hx=n.x+f.x*far+rt.x*lat,hz=n.z+f.z*far+rt.z*lat;const[px,pz,share]=poleCar(this,L,sideSign,n.x+f.x*far+rt.x*sideSign*(cross+1.1),n.z+f.z*far+rt.z*sideSign*(cross+1.1),hx,hz,h);
      if(!share){SB.addGeo('metal',taper,new THREE.Matrix4().compose(new V3(px,y+3.3,pz),new THREE.Quaternion(),new V3(0.15,6.6,0.15)),SGL);SB.cyl('metal',px,y+0.33,pz,0.2,0.36,SGL);_sbox(SB,px-f.x*0.2,y+1.6,pz-f.z*0.2,0.34,0.62,0.22,SGL,-h);}
      pipeBar(SB,'metal',{x:px,y,z:pz},{x:hx,y,z:hz},5.95,0.05,SGL);pipeBar(SB,'metal',{x:px,y:y+5.0,z:pz},{x:px+(hx-px)*0.35,y:y+5.93,z:pz+(hz-pz)*0.35},0,0.032,SGL);for(const q of[-0.4,0.4])pipeBar(SB,'metal',{x:hx+rt.x*q,y:y+5.95,z:hz+rt.z*q},{x:hx+rt.x*q,y:y+5.5,z:hz+rt.z*q},0,0.022,SGL);
      // 灯器の箱：横長・両端が丸い。lz は灯火の面（既存の位置）に合わせる
      const bx=(lx,ly,w,hh,d,c)=>SB.box('metal',hx+rt.x*lx,y+5.3+ly,hz+rt.z*lx,w,hh,d,c,-h);bx(0,0,0.92,0.42,0.2,SGL);for(const q of[-1,1]){const m=new THREE.Matrix4().makeRotationY(-h).setPosition(hx+rt.x*q*0.46,y+5.3,hz+rt.z*q*0.46).multiply(new THREE.Matrix4().compose(new V3(),new THREE.Quaternion().setFromAxisAngle(new V3(1,0,0),Math.PI/2),new V3(0.21,0.2,0.21)));SB.addGeo('metal',GEO.cyl,m,SGL,hx,hz);}
      const lamps={};const at=(lx,ly,lz)=>new THREE.Matrix4().makeRotationY(-h).setPosition(hx,y+5.3,hz).multiply(new THREE.Matrix4().compose(new V3(lx,ly,lz),new THREE.Quaternion(),new V3(1,1,1)));
      const hood=(lx,ly)=>{const m=new THREE.Matrix4().makeRotationY(-h).setPosition(hx,y+5.3,hz).multiply(new THREE.Matrix4().compose(new V3(lx,ly,0.22),new THREE.Quaternion().setFromAxisAngle(new V3(1,0,0),Math.PI/2),new V3(1,1,1)));SB.addGeo('hood',visor,m,0x8e918e,hx,hz);};
      [['G',-0.42],['Y',0],['R',0.42]].forEach(([k,x])=>{lamps[k]=sigLampAdd('disc',at(x,0,0.16));hood(x,0);});
      if(this.arrow){bx(0.42,-0.44,0.4,0.4,0.18,SGL);lamps.A=sigLampAdd('arrow',at(0.42,-0.44,0.14));hood(0.42,-0.44);}
      this.heads.push({L,lamps,st:null});this.headPos.push({L,px,pz,hx,hz,h,side:sideSign});};
    const m=r.nB&&r.nF?r.med.w/2:0;mk(-1,-(m+Math.max(1,nL)*r.w*0.5));if(nL>=3||r.type==='ART')mk(1,Math.min(cross-0.5,m+1.5));
    if(n.xwalk[L]){const mid=along+0.8+n.xwW/2;for(const s of[-1,1]){const gh=h+(s>0?-Math.PI/2:Math.PI/2),gf=fwd(gh);const[cx,cz]=polePed(this,L,s,n.x-f.x*mid+rt.x*s*(cross+1.2),n.z-f.z*mid+rt.z*s*(cross+1.2),h,gh);this.pedPos.push({L,side:s,x:cx-gf.x*0.2,z:cz-gf.z*0.2,h:gh});
        SB.box('metal',cx,y+2.72,cz,0.4,0.86,0.2,SGL,-gh);for(const q of[0.4,0.02])SB.box('metal',cx+gf.x*0.17,y+2.72+q,cz+gf.z*0.17,0.4,0.02,0.16,0x8e918e,-gh);SB.cyl('metal',cx-gf.x*0.2,y+1.65,cz-gf.z*0.2,0.057,3.3,SGL);
        SB.box('metal',cx-gf.x*0.13,y+1.05,cz-gf.z*0.13,0.17,0.26,0.1,0xe2b21c,-gh);// 押ボタン箱（黄）
        const pm=(ly)=>new THREE.Matrix4().makeRotationY(-gh).setPosition(cx,y+2.72,cz).multiply(new THREE.Matrix4().compose(new V3(0,ly,-0.105),new THREE.Quaternion().setFromAxisAngle(new V3(0,1,0),Math.PI),new V3(0.3,0.32,1)));
        this.peds.push({L,red:sigLampAdd('ped',pm(0.2)),grn:sigLampAdd('ped',pm(-0.19)),st:null});}}}};
// ---- 街路の設備 ----
// 案内標識・信号が見えるように、手前の車道側の枝がかかる木は植えない（実際の管理でも、標識を隠す枝は切る）
const _view=[];
function realClearView(){REAL.trees=(()=>{const T=REAL.trees,keep=T.filter(t=>!inBld(t[0],t[2])&&!_view.some(v=>{const dx=t[0]-v.x,dz=t[2]-v.z,u=-(dx*v.f.x+dz*v.f.z),w=dx*v.rt.x+dz*v.rt.z;return u>-4&&u<v.len&&w>-(t[4]?3.4:1.6)&&w<(t[4]?9:5);}));T.length=0;T.push(...keep);return T;})();}
function realStreet(B,wires){_solid.length=0;_view.length=0;const rd=(n,x,z)=>sjRoadAt(n,x,z);const M=0x8b9094,DK=0x2f3336,WD=0x7a5a3c;
  // 方面及び方向の案内標識（片持ち式）：板の下端 5.0m。方面は地図の位置関係から決めた。実物の有無・表示内容は未確認（推定）
  const guide=(k,name,x,z,toward,back)=>{const q=sjPose(name,x,z,toward);if(!q)return;const r=q.road,s=q.dir>0?r.len-back:back;if(s<6||s>r.len-6)return;const P=curbPt(r,s,q.dir,0.75);const w=3.6,h=2.4,cy=6.3;const l=2.9,cx=P.x+P.rt.x*l,cz=P.z+P.rt.z*l;
    B.cyl('metal',P.x,3.9,P.z,0.12,7.6,M);B.cyl('metal',P.x,0.32,P.z,0.2,0.34,M);for(const y of[cy-0.62,cy+0.62])pipeBar(B,'metal',{x:P.x,y,z:P.z},{x:P.x+P.rt.x*(l+w*0.32),y,z:P.z+P.rt.z*(l+w*0.32)},0,0.05,M);
    boardQuad(B,k,cx-P.f.x*0.1,cy,cz-P.f.z*0.1,w,h,P.h+Math.PI,'boardS');B.quad('metal',cx-P.f.x*0.05,cy,cz-P.f.z*0.05,w,h,P.h,0,0,0,0,0x6f7579);for(const y of[-0.7,0,0.7])B.box('metal',cx+P.f.x*0.02,cy+y,cz+P.f.z*0.02,w*0.96,0.07,0.07,0x7d8387,-P.h);put('案内標識',P.x,P.z,0.2);_view.push({x:P.x,z:P.z,f:P.f,rt:P.rt,len:46});};
  guide('gA','北通り',-600,-222,'E',52);guide('gB','東通り',-525,-110,'S',62);guide('gC','東通り',-490,60,'S',62);guide('gE','北通り',-500,-212,'W',62);guide('gF','東通り',-460,200,'N',62);guide('gE','ふれあい通り',-420,137,'W',46);
  // バス停「東通り」：東通りの東側（北行き）。停留所の存在は資料で確認、細かい位置と上屋の形は推定
  {const q=sjPose('東通り',-522,-120,'N');if(q){const r=q.road,D=q.dir;const at=(ds,d)=>curbPt(r,q.s+D*ds,D,d);const P=at(0,0.75);B.cyl('metal',P.x,1.35,P.z,0.035,2.4,0xd8d8d2);B.cyl('metal',P.x,0.19,P.z,0.24,0.08,DK);for(const k of[0,Math.PI])boardQuad(B,'stop',P.x+fwd(P.h+k).x*0.03,1.75,P.z+fwd(P.h+k).z*0.03,0.5,1.0,P.h+k);put('バス停',P.x,P.z,0.25);
      const L=5.2,c=at(-4.6,2.05),b=-c.h;for(const s of[-1,1])for(const d of[-0.55,0.55])B.box('metal',c.x+c.f.x*s*L*0.46+c.rt.x*d,1.42,c.z+c.f.z*s*L*0.46+c.rt.z*d,0.08,2.55,0.08,DK,b);B.box('metal',c.x,2.76,c.z,1.65,0.1,L,DK,b);B.box('lamp',c.x,2.69,c.z,0.08,0.02,L*0.8,0xffffff,b);
      B.box('glassT',c.x-c.rt.x*0.58,1.42,c.z-c.rt.z*0.58,0.03,1.9,L*0.9,0x223038,b);bench(B,c.x-c.rt.x*0.15,c.z-c.rt.z*0.15,c.h+Math.PI/2,2.4);put('バス停の上屋',c.x,c.z,1.2);
      // バス停の車道の表示「バス停」の枠線は、実際の有無が分からないため描かない
    }}
  // 地下通路の入口：中央通りの地下（OSM layer=-1）。入口の位置は推定。階段を囲う壁とガラスの屋根
  {const q=sjPose('中央通り',-452,-50,'E');if(q){const r=q.road,D=q.dir;let ok=null;for(let ds=-30;ds<=30&&!ok;ds+=3){const c=curbPt(r,clamp(q.s+ds,12,r.len-12),D,(r.walk[D>0?0:1]||0)+2.4);let f=true;for(let u=-4;u<=4;u+=1)for(const v of[-1.6,1.6])if(inBld(c.x+c.f.x*u+c.rt.x*v,c.z+c.f.z*u+c.rt.z*v))f=false;if(f)ok=c;}
      if(ok){const c=ok,b=-c.h,W=3,L=7;for(const s of[-1,1]){B.box('conc',c.x+c.rt.x*s*W/2,0.6,c.z+c.rt.z*s*W/2,0.18,0.95,L,0xffffff,b);B.box('glassT',c.x+c.rt.x*s*W/2,1.75,c.z+c.rt.z*s*W/2,0.05,1.35,L,0x223038,b);}B.box('conc',c.x+c.f.x*L/2,1.3,c.z+c.f.z*L/2,W,2.3,0.18,0xffffff,b);B.box('metal',c.x,2.62,c.z,W+0.7,0.16,L+0.8,M,b);for(const s of[-1,1])for(const u of[-0.5,0,0.5])B.box('metal',c.x+c.rt.x*s*W/2+c.f.x*u*L,1.4,c.z+c.rt.z*s*W/2+c.f.z*u*L,0.1,2.4,0.1,M,b);
        for(let i=0;i<9;i++)B.box('conc',c.x-c.f.x*(L/2-0.4-i*0.32),0.155-i*0.002,c.z-c.f.z*(L/2-0.4-i*0.32),W-0.25,0.012,0.3,i%2?0x8f8f8f:0x3c3c3c,b);B.box('metal',c.x+c.f.x*1.6,0.165,c.z+c.f.z*1.6,W-0.22,0.02,3.4,0x0c0d0e,b);
        boardQuad(B,'sub',c.x-c.f.x*(L/2+0.42),2.95,c.z-c.f.z*(L/2+0.42),1.9,0.95,c.h+Math.PI,'boardS');boardQuad(B,'sub',c.x-c.f.x*(L/2+0.36),2.95,c.z-c.f.z*(L/2+0.36),1.9,0.95,c.h,'boardS');put('地下通路の入口',c.x,c.z,3.6);REAL.sub=[c.x,c.z];}}}
  // 街区ごとの小物：歩道の外側（公開空地）にベンチ・館内案内板・車止め・駐輪場。建物と重なる所・道路の中には置かない
  const plaza=(name,x,z,toward,ds,fn)=>{const q=sjPose(name,x,z,toward);if(!q)return;const r=q.road,w=r.walk[q.dir>0?0:1]||0;const c=(d,u=0)=>curbPt(r,clamp(q.s+q.dir*(ds+u),3,r.len-3),q.dir,w+d);fn(c);};
  const clear=(c,R)=>{for(let a=0;a<6.28;a+=0.78)if(inBld(c.x+Math.cos(a)*R,c.z+Math.sin(a)*R)||!offRoad(c.x+Math.cos(a)*R,c.z+Math.sin(a)*R,-0.05))return false;return!inBld(c.x,c.z);};
  const spots=[['北通り',-600,-222,'E'],['北通り',-600,-222,'W'],['東通り',-538,-170,'S'],['東通り',-530,-140,'S'],['東通り',-525,-90,'N'],['東通り',-538,-170,'N'],['東通り',-497,30,'S'],['東通り',-490,80,'N'],['ふれあい通り',-540,150,'W'],['ふれあい通り',-540,150,'E'],['中央通り',-440,-54,'W'],['北通り',-450,-196,'E'],['北通り',-450,-196,'W']];
  spots.forEach(([n,x,z,t],i)=>plaza(n,x,z,t,0,(c)=>{for(const u of[-6,0,6]){const p=c(3.4,u);if(clear(p,1.4)){bench(B,p.x,p.z,p.h+Math.PI/2,1.8);put('ベンチ',p.x,p.z,0.9);}}
    const a=c(1.0,11);if(i%2===0&&clear(a,0.6)){B.box('metal',a.x,1.05,a.z,0.9,1.75,0.12,DK,-(a.h+Math.PI/2));const v=a.h+Math.PI/2;boardQuad(B,'dir',a.x+fwd(v).x*0.07,1.12,a.z+fwd(v).z*0.07,0.8,1.2,v);boardQuad(B,'dir',a.x-fwd(v).x*0.07,1.12,a.z-fwd(v).z*0.07,0.8,1.2,v+Math.PI);put('館内案内板',a.x,a.z,0.5);}
    for(let k=0;k<5;k++){const b=c(0.35,-14-k*1.5);if(!clear(b,0.25))continue;B.cyl('metal',b.x,0.52,b.z,0.057,0.75,0xb4b8ba,6);B.cyl('metal',b.x,0.78,b.z,0.06,0.07,0xe9e9e4);B.sph('metal',b.x,0.895,b.z,0.057,0.03,0.057,0xb4b8ba);put('車止め',b.x,b.z,0.06);}}));
  // 駐輪場：大学・小規模ビルの側
  plaza('東京都道新宿副都心八号線',-374,60,'S',0,(c)=>{bikes(B,c,10);});plaza('中央通り',-440,-54,'E',0,(c)=>{bikes(B,(d,u)=>c(d+2.2,u),12);});
  // 消火栓の標識（指示標識ではなく消防の表示）：歩道の車道側
  for(const[n,x,z,t]of[['東通り',-532,-150,'S'],['ふれあい通り',-530,150,'W'],['北通り',-470,-203,'E']]){const q=sjPose(n,x,z,t);if(!q)continue;const P=curbPt(q.road,q.s,q.dir,0.5);B.cyl('metal',P.x,1.55,P.z,0.038,2.8,0xc4161c);for(const k of[0,Math.PI])boardQuad(B,'hyd',P.x+fwd(P.h+k).x*0.045,2.7,P.z+fwd(P.h+k).z*0.045,0.58,0.58,P.h+k,'boardS');put('消火栓標識',P.x,P.z,0.1);}
  // 歩道の工事：東通り西側の公開空地寄り。車道・歩行者の通り道はふさがない（演出）
  plaza('東通り',-497,40,'S',14,(c)=>{const N=5;for(let k=0;k<N;k++){const a=c(1.1,k*1.9),b=c(1.1,(k+1)*1.9);if(!clear(a,0.5))continue;for(const y of[0.45,0.95])pipeBar(B,'metal',a,b,y,0.024,0xe8791e);for(const p of[a,b]){pipeBar(B,'metal',{x:p.x+p.rt.x*0.25,y:0.15,z:p.z+p.rt.z*0.25},{x:p.x,y:1.2,z:p.z},0,0.022,0xe8791e);pipeBar(B,'metal',{x:p.x-p.rt.x*0.25,y:0.15,z:p.z-p.rt.z*0.25},{x:p.x,y:1.2,z:p.z},0,0.022,0xe8791e);}
      const m=c(1.1,(k+0.5)*1.9);if(k===2){boardQuad(B,'works',m.x+m.rt.x*0.05,0.98,m.z+m.rt.z*0.05,1.3,0.62,m.h+Math.PI/2);}else boardQuad(B,'stripe',m.x+m.rt.x*0.04,0.95,m.z+m.rt.z*0.04,1.5,0.14,m.h+Math.PI/2);const q=c(0.62,(k+0.5)*1.9);cone(B,q.x,q.z);put('工事のさく',m.x,m.z,0.9);}
    const e=c(2.4,4.5);if(clear(e,1.2)){B.box('soil',e.x,0.17,e.z,2.0,0.05,5,0xffffff,-e.h);B.sph('soil',e.x,0.2,e.z,0.8,0.5,1.1,0xffffff);}});
  // コンビニ風の店舗・自動販売機・コインパーキング：低中層の建物が並ぶ東側の通り
  REAL.mart=shopFront(B);
  for(const[n,x,z,t]of[['東京都道新宿副都心八号線',-372,80,'S'],['東京都道新宿副都心八号線',-368,150,'N']]){const g=wallNear(n,x,z,t);if(g)for(let k=0;k<2;k++)vending(B,g.x+g.rt.x*(k*1.12),g.z+g.rt.z*(k*1.12),g.h,(k+(z>100?1:0))%3);}
  coinParking(B);
  // 電柱・電線：青梅街道寄りの細い通りだけ（資料での確認はできていない。地中化の区間は未確認のため、超高層ビル街には置かない）
  buildPoles(B,wires,{filter:r=>r.type==='COL'&&r.name===''&&r.at(r.len/2).z<-316});}
function bench(B,x,z,h,L){const f=fwd(h),r=rightV(h);for(let k=0;k<3;k++)B.box('metal',x+f.x*(k-1)*0.14,0.57,z+f.z*(k-1)*0.14,L,0.04,0.12,0x8a6a48,-h);for(const s of[-1,1])B.box('metal',x+r.x*s*L*0.4,0.35,z+r.z*s*L*0.4,0.07,0.4,0.38,0x33373a,-h);}
function cone(B,x,z){B.box('metal',x,0.17,z,0.36,0.04,0.36,0x9c3a17);const g=GEO.taperC||(GEO.taperC=new THREE.CylinderGeometry(0.03,0.13,0.62,14));B.addGeo('metal',g,new THREE.Matrix4().setPosition(x,0.5,z),0xd6501c);const w=GEO.taperW||(GEO.taperW=new THREE.CylinderGeometry(0.075,0.1,0.13,14));B.addGeo('metal',w,new THREE.Matrix4().setPosition(x,0.52,z),0xf0f0ea);}
function bikes(B,c,n){const g=GEO.wheel||(GEO.wheel=new THREE.TorusGeometry(0.31,0.018,6,20));let k0=0;for(let k=0;k<n;k++){const p=c(1.6,k*0.62);if(inBld(p.x,p.z)||inBld(p.x-p.rt.x,p.z-p.rt.z)||!offRoad(p.x+p.rt.x*0.9,p.z+p.rt.z*0.9,-0.05))continue;k0++;const F=p.rt,col=[0x26292c,0x8f1f1f,0x29517a,0xc9c9c4,0x37503c][k%5];const at=(u,y)=>({x:p.x+F.x*u,y:0.15+y,z:p.z+F.z*u});
    const q=new THREE.Quaternion().setFromAxisAngle(new V3(0,1,0),-p.h);for(const u of[-0.53,0.53]){const w=at(u,0.33);B.addGeo('metal',g,new THREE.Matrix4().compose(new V3(w.x,w.y,w.z),q,new V3(1,1,1)),0x1b1d1e);}const bar=(a,b,rad=0.016,cc=col)=>pipeBar(B,'metal',a,b,0,rad,cc);
    bar(at(-0.53,0.33),at(-0.12,0.3));bar(at(-0.12,0.3),at(-0.22,0.78));bar(at(-0.22,0.74),at(0.33,0.72));bar(at(-0.12,0.3),at(0.35,0.68));bar(at(0.53,0.33),at(0.33,0.88));bar(at(-0.53,0.33),at(-0.2,0.7),0.01);const s=at(-0.24,0.82);B.box('metal',s.x,s.y,s.z,0.13,0.05,0.25,0x1b1b1b,-p.h+Math.PI/2);const hb=at(0.32,0.92);B.box('metal',hb.x,hb.y,hb.z,0.03,0.03,0.52,0x9a9d9f,-p.h+Math.PI/2);if(k%2){const b=at(0.62,0.72);B.box('metal',b.x,b.y,b.z,0.24,0.2,0.3,0x77797a,-p.h+Math.PI/2);}
    const st=at(0.72,0.2);B.box('metal',st.x,st.y,st.z,0.04,0.4,0.04,0xa9adaf);put('自転車',p.x,p.z,0.3);}
  if(k0){const p=c(2.6,-0.9);if(!inBld(p.x,p.z)&&offRoad(p.x,p.z,0)){B.cyl('metal',p.x,1.1,p.z,0.03,1.9,0x9aa0a3);const h=p.h+Math.PI/2;boardQuad(B,'bikes',p.x+fwd(h).x*0.04,1.85,p.z+fwd(h).z*0.04,0.8,0.5,h);}}}
// 道路の側を向いた外壁の点（建物の1階の前）
function wallNear(name,x,z,toward){const q=sjPose(name,x,z,toward);if(!q)return null;const w=q.road.walk[q.dir>0?0:1]||0;for(let ds=0;ds<26;ds+=2)for(const s of[1,-1])for(let d=0;d<7;d+=0.2){const c=curbPt(q.road,clamp(q.s+s*ds,4,q.road.len-4),q.dir,w+d);if(inBldAt(c.x,c.z)){const o=0.62;const h=c.h+Math.PI/2;const p={x:c.x+c.rt.x*o,z:c.z+c.rt.z*o,h,rt:rightV(h),f:fwd(h)};if(offRoad(p.x+c.rt.x*0.3,p.z+c.rt.z*0.3,-0.6)&&inBldAt(c.x+p.rt.x*1.1-c.rt.x*0.1,c.z+p.rt.z*1.1-c.rt.z*0.1))return p;break;}}return null;}
const inBldAt=(x,z)=>SHINJUKU.data.buildings.some(b=>Math.abs(b.p[0][0]-x)<130&&Math.abs(b.p[0][1]-z)<130&&polyHas(b.p,x,z,0));
function vending(B,x,z,h,v){const f=fwd(h);B.box('metal',x,1.07,z,1.02,1.84,0.72,[0xe4e6e5,0x28506f,0x8e2a24][v],-h);boardQuad(B,'vend'+v,x+f.x*0.366,1.08,z+f.z*0.366,1.0,1.8,h,'boardL');put('自動販売機',x,z,0.6);}
// コンビニ風の店（架空の「みなみマート」）：通りに面した建物の1階に、看板の帯・ガラスの正面・自動ドアを付ける
function shopFront(B){const q=sjPose('東京都道新宿副都心八号線',-372,95,'S');if(!q)return null;let best=null;for(const b of SHINJUKU.data.buildings){const P=b.p;if(Math.hypot(P[0][0]+385,P[0][1]-100)>60||b.h<12)continue;let A=0;for(let i=0;i<P.length;i++){const a=P[i],c=P[(i+1)%P.length];A+=a[0]*c[1]-c[0]*a[1];}for(let i=0;i<P.length;i++){const a=P[i],c=P[(i+1)%P.length],L=Math.hypot(c[0]-a[0],c[1]-a[1]);if(L<9)continue;const s=A>0?1:-1,nx=s*(c[1]-a[1])/L,nz=-s*(c[0]-a[0])/L,mx=(a[0]+c[0])/2,mz=(a[1]+c[1])/2;const d=realRoadDist(mx,mz);if(d<0||d>9||realRoadDist(mx+nx,mz+nz)>d-0.6)continue;const sc=L-d*2;if(!best||sc>best.sc)best={sc,mx,mz,nx,nz,L,d};}}
  if(!best)return null;const h=headingOf(best.nx,best.nz),f=fwd(h),r=rightV(h),w=Math.min(13,best.L-0.6);const at=(u,o)=>({x:best.mx+r.x*u+f.x*o,z:best.mz+r.z*u+f.z*o});let p=at(0,0.16);B.box('metal',p.x,3.32,p.z,w,0.95,0.3,0xf1efe8,-h);p=at(0,0.32);boardQuad(B,'mart',p.x,3.32,p.z,w-0.1,0.9,h,'boardL');p=at(0,0.05);B.box('glass',p.x,1.5,p.z,w-0.2,2.5,0.05,0x223038,-h);
  boardQuad(B,'shopin',at(0,0.082).x,1.5,at(0,0.082).z,w-0.4,2.4,h,'boardIn');for(let u=-w/2+0.1;u<=w/2;u+=(w-0.2)/6){p=at(u,0.1);B.box('metal',p.x,1.5,p.z,0.06,2.6,0.08,0xb9bdbf,-h);}for(let u=-1.4;u<=1.4;u+=0.93){p=at(u+w*0.22,0.75);B.box('metal',p.x,0.55,p.z,0.62,0.8,0.55,[0x3b5f7d,0x7a5a2c,0x5b5f62,0x3f6a45][Math.round((u+1.4)/0.93)%4],-h);}put('コンビニ風の店',best.mx,best.mz,0.5);return[best.mx,best.mz,h];}
boardCell('shopin',970,1600,1070,240,(x,w,h)=>{const g=x.createLinearGradient(0,0,0,h);g.addColorStop(0,'#8f8b7c');g.addColorStop(0.3,'#77736a');g.addColorStop(1,'#4a4740');x.fillStyle=g;x.fillRect(0,0,w,h);// 店内：奥の棚ほど小さく暗く描いて、奥行きを出す
  x.fillStyle='#f4f1e2';for(let j=0;j<3;j++)for(let i=0;i<8;i++)x.fillRect(30+i*132+j*14,8+j*17,86-j*20,6-j);const R3=rng(41),cs=['#7d4336','#93743a','#3d5f4a','#365567','#a8a496','#5e4333','#8c8674','#56693c'];
  for(const[y0,hh,nn,a]of[[62,62,24,0.55],[84,112,12,0.8]])for(let i=0;i<nn;i++){const X=i*w/nn+4,W=w/nn-10;if((i*7)%nn>nn*0.78)continue;x.globalAlpha=a;x.fillStyle='#625e54';x.fillRect(X,y0,W,hh);for(let j=0;j<4;j++){x.fillStyle='#2c2a26';x.fillRect(X,y0+(j+1)*hh/4-4,W,3);for(let k=2;k<W-4;k+=5){x.fillStyle=cs[(R3()*8)|0];x.fillRect(X+k,y0+j*hh/4+3+R3()*4,4,hh/4-9);}}}x.globalAlpha=1;
  x.fillStyle='rgba(20,24,24,.55)';x.fillRect(0,h-40,w,40);const g2=x.createLinearGradient(0,0,w,h);g2.addColorStop(0,'rgba(170,190,195,.30)');g2.addColorStop(0.4,'rgba(60,70,70,.10)');g2.addColorStop(1,'rgba(150,170,175,.25)');x.fillStyle=g2;x.fillRect(0,0,w,h);});
// コインパーキング：低中層の街区で、建物も道路もない空き地（9×11m 以上）を探して置く。なければ置かない
function coinParking(B){let hit=null;for(const[n,x,z,t]of[['東京都道新宿副都心八号線',-370,60,'S'],['東京都道新宿副都心八号線',-368,60,'N'],['東京都道新宿副都心八号線',-366,190,'S'],['東京都道新宿副都心八号線',-366,190,'N']]){const q=sjPose(n,x,z,t);if(!q)continue;const r=q.road,w=r.walk[q.dir>0?0:1]||0;for(let s=14;s<r.len-14&&!hit;s+=2){const c=curbPt(r,s,q.dir,w+6.2);let ok=true;for(let u=-4.6;u<=4.6&&ok;u+=1.15)for(let v=-5.6;v<=5.6;v+=1.4)if(inBldAt(c.x+c.f.x*u+c.rt.x*v,c.z+c.f.z*u+c.rt.z*v)||!offRoad(c.x+c.f.x*u+c.rt.x*v,c.z+c.f.z*u+c.rt.z*v,-0.05)){ok=false;break;}if(ok)hit=c;}if(hit)break;}
  REAL.parking=hit?[hit.x,hit.z]:null;if(!hit)return;const c=hit,b=-c.h;const at=(u,v)=>({x:c.x+c.f.x*u+c.rt.x*v,z:c.z+c.f.z*u+c.rt.z*v});B.box('road',c.x,0.12,c.z,11,0.09,9,_rc(0,0,0),b);for(let k=0;k<4;k++){const p=at(-3.9+k*2.6,-1);B.box('mark',p.x,0.17,p.z,5,0.004,0.12,0xffffff,b);if(k<3){const q=at(-2.6+k*2.6,-3.1);B.box('conc',q.x,0.21,q.z,0.14,0.1,1.7,0xffffff,b);B.box('metal',at(-2.6+k*2.6,-2.2).x,0.19,at(-2.6+k*2.6,-2.2).z,0.5,0.05,1.5,0xe0a81c,b);}}
  for(const[u,v,l,a]of[[0,-5.4,9,1],[-4.5,0,10.8,0],[4.5,0,10.8,0]]){const p=at(u,v);for(const y of[0.7,1.25])B.box('metal',p.x,y,p.z,a?0.04:l,0.04,a?l:0.04,0xb9bcbc,b);for(let k=-2;k<=2;k++){const q=a?at(u+k*l/4.2,v):at(u,v+k*l/4.2);B.cyl('metal',q.x,0.75,q.z,0.03,1.2,0xb9bcbc);}}
  const s=at(3.9,4.7);B.cyl('metal',s.x,1.9,s.z,0.06,3.6,0x8b9094);for(const k of[0,Math.PI])boardQuad(B,'park',s.x+fwd(c.h+k).x*0.07,3.3,s.z+fwd(c.h+k).z*0.07,1.0,1.1,c.h+k);const m=at(3.6,3.4);B.box('metal',m.x,0.9,m.z,0.45,1.5,0.4,0xd8dad8,b);put('コインパーキング',c.x,c.z,4);}
