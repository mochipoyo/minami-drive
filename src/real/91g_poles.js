// ===== src/real/91g_poles.js : 信号の柱の置き直し（Phase 13A-1）。?poles=fit のときだけ。指定なし・base は今までの位置 =====
// 今までの配置は「入ってくる道路の幅」を交差点の向こう側にもそのまま使うので、幅や向きの違う道路がつながる所では、柱が車道・横断歩道に入る（docs/real/20）。
// ここでは、実際の縁石の線（交差点の角と道路の端）に沿った歩道の上だけから、位置を選び直す。車両用の灯器の位置・向き・点灯の対応は変えない。
// 歩行者用は、灯器が柱に付いているので柱と一緒に動かす。西新宿だけ。URL だけの設定で保存しない。乱数・交通・採点には触らない。地図の読み込みのときに1回だけ計算する
const POLES=(()=>{const v=new URLSearchParams(location.search).get('poles');return{want:v==='fit'?'fit':'base',list:[],ms:0,get on(){return this.want==='fit'&&!RG.id;}};})();
const PG=(()=>{let S=null;const segD=(g,x,z)=>{const dx=g[2]-g[0],dz=g[3]-g[1],t=clamp(((x-g[0])*dx+(z-g[1])*dz)/(dx*dx+dz*dz||1),0,1);return Math.hypot(x-g[0]-dx*t,z-g[1]-dz*t);};
  const line=(L,out)=>{for(let i=1;i<L.length;i++)out.push([L[i-1].x,L[i-1].z,L[i].x,L[i].z]);};
  // 縁石の線・歩く線・横断の帯・設備（どれも道路網の写し）
  function make(){S={curb:[],walk:[],xw:[],things:[]};for(const r of NET.roads){const A=[[],[]],W=[[],[]];const n=Math.max(2,Math.ceil(r.len/1.5));for(let i=0;i<=n;i++){const s=r.len*i/n;const[lo,hi]=r.tRange(s);A[0].push(r.pt(s,lo));A[1].push(r.pt(s,hi));for(const k of[0,1]){const w=r.walk[k];if(w)W[k].push(r.pt(s,k?hi+w*0.55:lo-w*0.55));}}for(const L of A)line(L,S.curb);for(const L of W)line(L,S.walk);
      for(const side of[-1,1])if(r.type!=='RES'&&r.type!=='LOT')for(let s=12+(side>0?16:0);s<r.len-8;s+=32){const[lo,hi]=r.tRange(s);const w=r.walk[side>0?1:0];const P=r.pt(s,side>0?hi+(w?0.62:0.4):lo-(w?0.62:0.4));S.things.push({name:'街路灯',x:P.x,z:P.z,r:0.13});}}
    for(const n of NET.nodes){if(n.kind!=='x'||!n.poly)continue;for(let i=0;i<n.poly.length;i++){const a=n.poly[i],b=n.poly[(i+1)%n.poly.length],mx=(a[0]+b[0])/2,mz=(a[1]+b[1])/2,l=Math.hypot(b[0]-a[0],b[1]-a[1]);if(l<0.01)continue;const nx=-(b[1]-a[1])/l*0.4,nz=(b[0]-a[0])/l*0.4;if(isDrivable(mx+nx,mz+nz)&&isDrivable(mx-nx,mz-nz)&&l>2.5)continue;S.curb.push([a[0],a[1],b[0],b[1]]);}
      for(const L in n.xwalk){const e=n.legs[L];if(!n.xwalk[L]||!e)continue;const r=e.road,s=e.end==='start'?0.8+n.xwW/2:r.len-0.8-n.xwW/2;const[lo,hi]=xwalkSpan(n,r,s);S.xw.push({node:n,L,r,s,hw:n.xwW/2,a:r.pt(s,lo),b:r.pt(s,hi),a1:r.pt(s,lo-0.8),b1:r.pt(s,hi+0.8)});}}
    for(const t of REAL.trees)S.things.push({name:'街路樹',x:t[0],z:t[2],r:t[4]?0.5:0.35});for(const q of _solid)S.things.push({name:q.name,x:q.x,z:q.z,r:q.r});for(const e of NET.signs)S.things.push({name:'標識',x:e.x,z:e.z,r:0.06});return S;}
  const get=()=>S||make();
  const near=(L,x,z)=>{let d=1e9;for(const g of L)if(Math.abs(g[0]-x)<40&&Math.abs(g[1]-z)<40)d=Math.min(d,segD(g,x,z));return d;};
  const car=(x,z)=>{const d=near(get().curb,x,z);return isDrivable(x,z)?-d:d;};// 車道の縁まで（中なら負）
  const xwB=(X,x,z)=>{const dx=X.b.x-X.a.x,dz=X.b.z-X.a.z,L=Math.hypot(dx,dz)||1,u=((x-X.a.x)*dx+(z-X.a.z)*dz)/L,w=Math.abs((x-X.a.x)*-dz+(z-X.a.z)*dx)/L,du=Math.max(-u,u-L),dw=w-X.hw;return du>0&&dw>0?Math.hypot(du,dw):Math.max(du,dw);};// 横断歩道の帯まで
  const xw=(x,z)=>{let d=1e9;for(const X of get().xw)if(Math.abs(X.a.x-x)<60&&Math.abs(X.a.z-z)<60)d=Math.min(d,xwB(X,x,z));return d;};
  const walk=(x,z)=>{let d=near(get().walk,x,z);for(const X of get().xw)if(Math.abs(X.a.x-x)<60&&Math.abs(X.a.z-z)<60)d=Math.min(d,segD([X.a1.x,X.a1.z,X.b1.x,X.b1.z],x,z));return d;};// 歩行者が歩く線まで
  // 足元の外周：車両用は基部（半径0.2m）と制御箱（幅0.34×奥行0.22m）、歩行者用は柱（半径0.057m）と押ボタン箱
  const foot=(kind,x,z,h)=>{const f=fwd(h),r=rightV(h),P=[],R=kind==='car'?0.2:0.057,n=kind==='car'?16:8;for(let i=0;i<n;i++)P.push([x+Math.cos(i/n*6.2832)*R,z+Math.sin(i/n*6.2832)*R]);const q=kind==='car'?[-0.2,0.17,0.11]:[0.07,0.085,0.05];for(const a of[-1,0,1])for(const b of[-1,1])P.push([x+f.x*(q[0]+b*q[2])+r.x*a*q[1],z+f.z*(q[0]+b*q[2])+r.z*a*q[1]]);return P;};
  // 右左折の車（長さ4.7m・幅1.8m）が通る範囲まで
  const sweep=(n,x,z)=>{let d=1e9;for(const c of NET.conns){if(c.node!==n||c.turn==='U'||!c.pts)continue;const P=c.pts;for(let i=1;i<P.length;i++){const h=headingOf(P[i].x-P[i-1].x,P[i].z-P[i-1].z),f=fwd(h),r=rightV(h),dx=x-P[i].x,dz=z-P[i].z,a=Math.max(0,Math.abs(dx*f.x+dz*f.z)-2.35),b=Math.max(0,Math.abs(dx*r.x+dz*r.z)-0.9);d=Math.min(d,Math.hypot(a,b));}}return d;};
  function check(kind,x,z,h){const P=foot(kind,x,z,h);let c=1e9,w=1e9,p=1e9,over=0;for(const[a,b]of P){const q=car(a,b);if(q<0)over++;c=Math.min(c,q);w=Math.min(w,xw(a,b));p=Math.min(p,walk(a,b));}return{car:c,xw:w,walk:p,over:over/P.length};}
  function thing(x,z,R){let best={d:1e9,name:''};for(const t of get().things){const d=Math.hypot(t.x-x,t.z-z)-t.r-R;if(d<best.d)best={d,name:t.name};}return best;}
  return{make:()=>{S=null;return make();},get,car,xw,walk,sweep,check,thing,foot,segD};})();
const PM={car:0.3,xw:0.3,walk:0.3,thing:0.35,post:1.2,sweep:0.3};// 候補に求める余裕（m。ゲームの中の基準で、実際の設置基準ではない）
const ARMMAX=12.5;// 腕の長さの上限（m。ゲームの中の基準）
// 交差点だけの補正：東通りと中央通りの交差点（n217）の、南へ向かう信号。中央寄りの灯器は、右の歩道からも左の柱からも14.3m離れていて、腕が長すぎる。
// 左の柱を、広場の中（縁石から5.5m）から縁石ぎわへ寄せ、2つの灯器を1本の柱に付ける。位置は PG.check の余裕を満たす点から選んだ（推定。実際の位置は未確認）
const POLE_FIX={'n217/N/車/左':[-497.7,-21.1]};
const poleBad=(c)=>c.car<0||c.xw<0||c.walk<0;
// 1本ずつ：重なりがなければ動かさない。重なっていれば、近くの縁石に沿った歩道の点から選ぶ。なければ動かさず「未解決」と記録する
// p={kind:'car'|'ped',L,side,x,z,h,hx,hz（車両用の灯器）,X・end（歩行者用の横断歩道と端）}
function poleFit(sig,p){const id=[sig.n.id,p.L,p.kind==='car'?'車':'歩',p.side<0?'左':'右'].join('/'),b=PG.check(p.kind,p.x,p.z,p.h),e={id,node:sig.n.id,L:p.L,kind:p.kind,side:p.side,h:p.h,hx:p.hx,hz:p.hz,base:[p.x,p.z],pos:[p.x,p.z],before:b,after:b,state:'ok',n:0};POLES.list.push(e);if(!POLES.on)return e;
  const fx=POLE_FIX[id];if(fx&&p.kind==='car'){const c=PG.check(p.kind,fx[0],fx[1],p.h);if(!poleBad(c)&&c.car>=PM.car){e.pos=fx.slice();e.after=c;e.state='manual';return e;}}
  if(!poleBad(b)){return e;}const R=p.kind==='car'?0.2:0.06,rt=rightV(p.h),f=fwd(p.h),arm0=p.kind==='car'?Math.hypot(p.x-p.hx,p.z-p.hz):0;const cx=p.kind==='car'?p.x:p.end.x,cz=p.kind==='car'?p.z:p.end.z,far=p.kind==='car'?16:7;let best=null,lim=Math.max(arm0+4,9);const why={};const no=(k)=>{why[k]=(why[k]||0)+1;};
  const scan=()=>{for(const g of PG.get().curb){if(Math.min(Math.hypot(g[0]-cx,g[1]-cz),Math.hypot(g[2]-cx,g[3]-cz))>far+2)continue;const l=Math.hypot(g[2]-g[0],g[3]-g[1]);if(l<0.05)continue;const nx=-(g[3]-g[1])/l,nz=(g[2]-g[0])/l,k=Math.max(1,Math.ceil(l/0.4));
    for(let i=0;i<=k;i++)for(const s of[-1,1])for(const d of p.kind==='car'?[0.65,0.75,0.9,1.1,1.4,1.8]:[0.5,0.65,0.8,1.0,1.3]){const x=Math.round((g[0]+(g[2]-g[0])*i/k+nx*s*d)*100)/100,z=Math.round((g[1]+(g[3]-g[1])*i/k+nz*s*d)*100)/100;if(isDrivable(x,z))continue;let cost;e.n++;
        if(p.kind==='car'){const dx=x-p.hx,dz=z-p.hz,q=(dx*rt.x+dz*rt.z)*p.side,al=Math.abs(dx*f.x+dz*f.z),arm=Math.hypot(dx,dz);if(q<0.3||arm<0.9){no('反対側');continue;}if(arm>Math.min(lim,ARMMAX)){no('腕が長い');continue;}cost=Math.hypot(x-p.x,z-p.z)+1.0*Math.max(0,arm-arm0)+1.0*al;}
        else{const X=p.X,dx=X.b.x-X.a.x,dz=X.b.z-X.a.z,L=Math.hypot(dx,dz)||1,w=Math.abs((x-X.a.x)*-dz+(z-X.a.z)*dx)/L,u=((x-p.end.x)*dx+(z-p.end.z)*dz)/L*(p.end===X.b?1:-1);if(w>X.hw+1.8||u<-0.6||u>2.6){no('横断歩道から遠い');continue;}cost=Math.hypot(x-p.x,z-p.z)+0.4*Math.max(0,w-X.hw)+(w<X.hw+0.25?1.5:0);}
        if(best&&cost>best.cost-1e-6)continue;const c=PG.check(p.kind,x,z,p.h);if(c.car<PM.car){no('車道');continue;}if(c.xw<PM.xw){no('横断歩道');continue;}if(c.walk<PM.walk){no('歩く線');continue;}const t=PG.thing(x,z,R);if(t.d<PM.thing){no(t.name);continue;}if(inBld(x,z)){no('建物');continue;}
        if(POLES.list.some(o=>o!==e&&Math.hypot(o.pos[0]-x,o.pos[1]-z)<(o.kind===p.kind?PM.post:0.6))){no('ほかの柱');continue;}if(PG.sweep(sig.n,x,z)-R<PM.sweep){no('右左折の車');continue;}best={cost,x,z,c};}}};
  scan();if(!best&&p.kind==='car'&&lim<ARMMAX){lim=ARMMAX;scan();}// 同じ側で見つからなければ、腕の長さの上限まで広げる
  // それでもなければ、同じ向きの信号の、反対側の柱に一緒に付ける（柱は増やさない）
  if(!best&&p.kind==='car'){const o=POLES.list.find(o=>o!==e&&o.node===e.node&&o.L===e.L&&o.kind==='car'&&o.state!=='open'&&!poleBad(o.after));if(o&&Math.hypot(o.pos[0]-p.hx,o.pos[1]-p.hz)<=ARMMAX){e.pos=o.pos.slice();e.after=o.after;e.state='shared';e.with=o.id;e.why=why;return e;}}
  if(best){e.pos=[best.x,best.z];e.after=best.c;e.state='moved';}else e.state='open';e.why=why;return e;}
// 91d の Signal.prototype.build から：柱の位置を決める。base では計算しない（元の値をそのまま返す）
function poleCar(sig,L,side,px,pz,hx,hz,h){if(!POLES.on)return[px,pz];const e=poleFit(sig,{kind:'car',L,side,x:px,z:pz,h,hx,hz});return[e.pos[0],e.pos[1],e.state==='shared'];}
// 歩行者用：渡される座標は灯器の中心。柱はその0.2m後ろ
function polePed(sig,L,side,cx,cz,h,gh){if(!POLES.on)return[cx,cz];const g=fwd(gh),X=PG.get().xw.find(q=>q.node===sig.n&&q.L===L);if(!X)return[cx,cz];const rt=rightV(h),end=((X.b.x-X.a.x)*rt.x+(X.b.z-X.a.z)*rt.z)*side>0?X.b:X.a;const e=poleFit(sig,{kind:'ped',L,side,x:cx-g.x*0.2,z:cz-g.z*0.2,h:gh,X,end});return[e.pos[0]+g.x*0.2,e.pos[1]+g.z*0.2];}
buildSignals=((f)=>function(){POLES.list=[];const t=performance.now();if(POLES.on)PG.make();f();POLES.ms=performance.now()-t;})(buildSignals);
// 確認用：今の全部の柱を測る（試験・俯瞰図・報告の表。遊んでいる間は呼ばない）
function polesAudit(){PG.make();const out=[];for(const S of SIGS.values()){const row=(kind,L,side,x,z,h,hx,hz)=>{const c=PG.check(kind,x,z,h),t=PG.thing(x,z,kind==='car'?0.2:0.06),q=locate(x,z);out.push({id:[S.n.id,L,kind==='car'?'車':'歩',side<0?'左':'右'].join('/'),node:S.n.id,L,kind,side,x,z,h,hx,hz,arm:hx===undefined?null:Math.hypot(x-hx,z-hz),car:c.car,xw:c.xw,walk:c.walk,over:c.over,thing:t.d,thingName:t.name,sweep:PG.sweep(S.n,x,z),bld:inBld(x,z),where:q?(q.kind==='node'?'交差点の中':q.band):'外',bad:poleBad(c)});};
    for(const p of S.headPos)row('car',p.L,p.side,p.px,p.pz,p.h,p.hx,p.hz);for(const p of S.pedPos||[])row('ped',p.L,p.side,p.x,p.z,p.h);}return out;}
