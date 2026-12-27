// ===== src/real/95_traffic.js : 練習コース（架空）・交通の追加の動き・歩行者の種類 =====
// 既存の交通（06a）：左側通行・車線の維持・車間・信号・一時停止・右折待ち・左折の巻き込み確認・進路変更・駐車車両をよける・バス停・緊急車両への対応 はそのまま使う
// ---- 練習コース：坂道と、見通しの悪い交差点。REAL の区間には高低差・信号のない小さな交差点がないため、離れた場所に架空の道を作る ----
const PR={x0:-770,z:1250,cx:-535,cz:1420,houses:[]};// 地図の建物の範囲（南北 ±910m）の外
{const h=(x,z,w,d,hh,st)=>PR.houses.push({p:[[x-w/2,z-d/2],[x+w/2,z-d/2],[x+w/2,z+d/2],[x-w/2,z+d/2]],h:hh,st,u:'411'});const r=rng(512);
  for(const sx of[-1,1])for(const sz of[-1,1]){h(PR.cx+sx*12.5,PR.cz+sz*12.5,11,11,6.6+r()*2,2);h(PR.cx+sx*26,PR.cz+sz*11.5,11,9,6.4+r()*3,2);h(PR.cx+sx*11.5,PR.cz+sz*26,9,11,6.4+r()*3,2);h(PR.cx+sx*40,PR.cz+sz*12,12,10,9.6,3);h(PR.cx+sx*12,PR.cz+sz*40,10,12,9.6,3);h(PR.cx+sx*54,PR.cz+sz*12,11,10,6.6,2);h(PR.cx+sx*12,PR.cz+sz*54,10,11,6.6,2);}
  for(let x=PR.x0+110;x<PR.x0+470;x+=26+r()*12)for(const sd of[-1,1]){if(r()<0.2)continue;const w=13+r()*9;h(x,PR.z+sd*(24+r()*6),w,11+r()*4,6.5+Math.floor(r()*3)*3.1,2);}}
MAPS.real.def=((f)=>function(){const D=f.call(this);const pt=(id,x,z)=>D.nodes.push({id,x,z,kind:'portal'});pt('pa',PR.x0,PR.z);pt('pb',PR.x0+470,PR.z);
  D.roads.push({id:'pr1',name:'練習路（架空）',group:'pr',type:'COL',from:'pa',to:'pb',path:[[PR.x0,PR.z],[PR.x0+470,PR.z]],nF:1,nB:1,w:3.0,sh:[0.6,0],center:'white',walk:[0,0],limit:40,practice:1,
    feats:[{type:'xwalk',s:372,w:4}],prof:[[150,0],[210,4.8],[238,4.8],[298,0]],ySmooth:8});
  D.nodes.push({id:'px',x:PR.cx,z:PR.cz,kind:'x',filR:3});const leg={N:[0,-62],S:[0,62],E:[62,0],W:[-62,0]};
  for(const[a,b]of[['S','N'],['W','E']]){for(const[L,rev]of[[a,0],[b,1]]){const q=leg[L];pt('p'+L,PR.cx+q[0],PR.cz+q[1]);const P=[[PR.cx+q[0],PR.cz+q[1]],[PR.cx,PR.cz]];const d={id:'prx'+L,name:'練習路・裏通り（架空）',group:'prx',type:'RES',nF:1,nB:1,w:2.2,sh:[0.5,0],center:'none',walk:[0,0],limit:0,practice:1,feats:[]};if(rev)Object.assign(d,{from:'px',to:'p'+L,path:P.reverse()});else Object.assign(d,{from:'p'+L,to:'px',path:P});D.roads.push(d);}}
  // 高速の試験路（架空、直線1.6km）。四輪モデル（試験設定）のときと ?track=1 のときだけ作る。ふだんの地図は変えない
  if(TESTROAD){pt('ta',-1300,1620);pt('tb',300,1620);D.roads.push({id:'pt1',name:'高速の試験路（架空）',group:'pt',type:'ART',from:'ta',to:'tb',path:[[-1300,1620],[300,1620]],nF:3,nB:0,w:3.5,sh:[1.5,1.0],center:'none',walk:[0,0],limit:100,practice:1,feats:[]});}
  D.lots=(D.lots||[]).concat([{id:'PRL',poly:[[PR.x0+18,PR.z-68],[PR.x0+88,PR.z-68],[PR.x0+88,PR.z-3.5],[PR.x0+18,PR.z-3.5]]}]);// 広場（内輪差・最小回転半径を試す）
  return D;})(MAPS.real.def);
MAPS.real.after=((f)=>function(){f.call(this);const q=sjPose('東通り',-522,-120,'N');this.busStops=q?[{name:'東通り',road:q.road,dir:q.dir,s:q.s}]:[];})(MAPS.real.after);
MAPS.real.build=((f)=>function(B,w){f.call(this,B,w);practiceBuild(B);})(MAPS.real.build);
function practiceBuild(B){const r=NET.byId.pr1;{const L=NET.lots.find(l=>l.id==='PRL');B.poly('road',L.poly,0.004,_rc(0,0,0),8);const x=PR.x0+53,z=PR.z-36,ring=(R,w)=>{const D=[],A=[];for(let i=0;i<=72;i++){const a=i/72*Math.PI*2;A.push({x:x+Math.cos(a)*(R-w),y:0.03,z:z+Math.sin(a)*(R-w)});D.push({x:x+Math.cos(a)*(R+w),y:0.03,z:z+Math.sin(a)*(R+w)});}B.strip('mark',D,A,0xffffff);};ring(5.2,0.06);ring(9,0.06);// 半径 5.2m（いっぱいに切ったときの外側の前輪）と 9m の円
    for(const[a,b,c,d]of[[18.3,-67.6,87.7,-67.4],[18.3,-67.6,18.5,-3.6],[87.5,-67.6,87.7,-3.6]])B.ground('mark',PR.x0+a,PR.z+b,PR.x0+c,PR.z+d,0.03,0xffffff,1);}B.ground('grass',-1300,1000,300,1900,-0.04,0xffffff,4);
  for(let s=140;s<308;s+=4)for(const sd of[-1,1]){const e=(q)=>{const[lo,hi]=r.tRange(q);return sd<0?lo:hi;};const a=r.pt(s,e(s)),b=r.pt(s+4,e(s+4)),c={x:b.x,y:-0.05,z:b.z},d={x:a.x,y:-0.05,z:a.z};if(sd<0)B.quad4('conc',a,b,c,d,0xffffff,[[0,0],[1,0],[1,1],[0,1]]);else B.quad4('conc',b,a,d,c,0xffffff,[[0,0],[1,0],[1,1],[0,1]]);
      if((s/4|0)%2===0){const P=r.pt(s,e(s)+sd*0.18);B.cyl('metal',P.x,P.y+0.35,P.z,0.05,0.7,0xe8e8e2,6);}}
  // 裏通りの角：塀と家（左右の見通しをさえぎる）。道の端から 0.9m 外側
  const H=2.7;for(const sx of[-1,1])for(const sz of[-1,1]){const x=PR.cx+sx*(H+0.9),z=PR.cz+sz*(H+0.9);B.box('conc',x+sx*13,0.95,z,26,1.9,0.14,0xffffff);B.box('conc',x,0.95,z+sz*13,0.14,1.9,26,0xffffff);
}
  // カーブミラー（南から来る車の正面右）
  {const x=PR.cx+2.95,z=PR.cz-2.95;B.cyl('metal',x,1.4,z,0.045,2.8,0xe07a22,8);const disc=(rad,t,dz,c)=>B.addGeo('metal',GEO.cyl,new THREE.Matrix4().compose(new V3(x-dz*0.35,2.85,z+dz),new THREE.Quaternion().setFromEuler(new THREE.Euler(Math.PI/2+0.12,0,0.34)),new V3(rad,t,rad)),c);disc(0.4,0.05,0.05,0xe07a22);disc(0.35,0.05,0.075,0xc9d6dc);}}
{const f=spawnLanes;spawnLanes=()=>f().filter(l=>!l.road.def.practice);}
spawnTraffic=((f)=>function(n,o={}){const g=o.filter;return f(n,Object.assign({},o,{filter:(l)=>!l.road.def.practice&&(!g||g(l))}));})(spawnTraffic);
// 信号の直前に走ったまま現れて止まれない、ということがないように、停止線までの距離で速さを抑える（置いた直後の車が赤信号をこえていた）
const calmStart=(v)=>{const l=v.lane,n=l&&l.endNode();if(!n||n.kind!=='x')return;const d=stopLineU(l)-v.u-v.L/2;v.v=Math.min(v.v,d>2?Math.sqrt(2*2.2*(d-2)):0);if(d<1)v.place(l,Math.max(2,v.u-(1.5-d)));};
recycleNear=((f)=>function(v){if(PLAYER&&PLAYER.z>500)return false;const r=f(v);if(r)calmStart(v);return r;})(recycleNear);
spawnTraffic=((f)=>function(n,o){const k=VEH.length;f(n,o);for(let i=k;i<VEH.length;i++)calmStart(VEH[i]);})(spawnTraffic);
buildWalkPaths=((f)=>function(){f();for(let i=WALKS.length-1;i>=0;i--)if(WALKS[i].r.def.practice)WALKS.splice(i,1);})(buildWalkPaths);
// ---- 交通量 ----
const REAL_DENS=[['low','少なめ',0.5],['mid','ふつう',1],['high','多め（渋滞ぎみ）',1.9]];
const realDens=()=>{const k=(REAL.bench&&REAL.bench.dens)||store('dens');return(REAL_DENS.find(d=>d[0]===k)||REAL_DENS[1]);};
// ---- 1台ごとの追加の動き ----
// 譲り合い：合図を出して車線を変えたいプレイヤー・発進しようとするバスがいれば、おだやかな運転の車は少し間をあける
function courtesy(v){if(v.kind!=='car'||v.conn||!v.lane||v.script||v.type==='amb')return null;const p=PLAYER,l=v.lane;let cap=null;
  if(p&&STAGE.running&&v.aggr<0.62&&(p.blink==='L'||p.blink==='R')&&p.loc&&p.loc.kind==='road'&&p.loc.road===l.road&&J.dir===l.dir&&J.lane&&J.lane!==l&&p.t-(p.blinkStart||0)>1){const nb=J.lane.neighbor(p.blink==='R'?1:-1,J.s);if(nb===l){const d=(J.s-l.sOf(v.u))*l.dir-v.L/2-p.L/2;if(d>5&&d<26&&v.v>2)cap=Math.max(2.5,Math.min(v.v,p.v*0.86+0.6));}}
  for(const o of VEH){if(o.type!=='bus'||o===v||o.hidden||o.conn||!o.lane||o.lane.road!==l.road||o.lane.dir!==l.dir||!(o.busDepT>0)||v.lane.idx>1)continue;const d=(o.lane.sOf(o.u)-l.sOf(v.u))*l.dir-o.L/2-v.L/2;if(d>-2&&d<24&&(o.lane===l||v.next&&v.next.need))cap=Math.min(cap===null?99:cap,Math.max(0,d*0.25));}
  return cap;}
// 停止線の手前でほとんど止まっている車は、黄に変わってから出ない（元の計算では、線まで0.5m以内だとそのまま出ていた）
updateVeh=((f)=>function(v,dt){let hold=false;if(!v.decideOnly&&!v.conn&&v.lane&&v.v<0.8&&!v.script){const n=v.lane.endNode();if(n&&n.kind==='x'&&n.signal){const s=SIGS.get(n.k),d=stopLineU(v.lane)-v.u-v.L/2;hold=!!s&&d>-0.1&&d<3&&s.stateFor(v.lane.entryLeg())==='Y';}}const v0=v.v;f(v,dt);if(hold&&!v.conn)v.v=Math.min(v.v,Math.max(0,v0-3*dt));})(updateVeh);
// 緊急車両に譲るときの減速をおだやかにする（元の計算では、目標の速さが急に下がって強いブレーキになる）
const softAmb=(v)=>AMB&&AMB.active&&v.type!=='amb'&&!v.conn&&!(v.ldGap<8+v.v*1.2);
updateVeh=((f)=>function(v,dt){const v1=v.v,sa=softAmb(v);f(v,dt);if(sa&&!v.script&&!v.hidden){if(v.lastAcc<-3.4&&v.stopWhy!=='L152'&&v.stopWhy!=='L163'&&v.stopWhy!=='XW')v.lastAcc=-3.4;if(!v.decideOnly&&v.v<v1-3.4*dt&&v.stopWhy!=='L152'&&v.stopWhy!=='L163'&&v.stopWhy!=='XW')v.v=v1-3.4*dt;}})(updateVeh);
// 救急車：左に寄った自車の横を抜けるあいだは右側の位置を保ち、間が足りなければ手前で待つ（自車が車線の外にいると「前の車」として見えず、寄ってくることがあった）
updateVeh=((f)=>function(v,dt){const d0=v.d;f(v,dt);if(v.type!=='amb'||!v.active||v.conn||!v.lane||!PLAYER||!STAGE.running)return;const p=PLAYER,q=p.loc,l=v.lane;if(!q||q.kind!=='road'||q.road!==l.road)return;const s=l.sOf(v.u),fw=(q.s-s)*l.dir,lat=(q.t-l.tAt(q.s))*l.dir;if(fw<-(v.L+p.L)/2-1.5||fw>26)return;
  const need=lat+p.W/2+v.W/2+0.55+Math.abs(Math.sin(wrapA(p.h-v.h)))*p.L/2;if(need<=0)return;const right=(l.road.tRange(s)[1]-l.tAt(s)*l.dir)-v.W/2-0.2;const goal=Math.min(need,l.dir>0?right:99);if(v.d<goal)v.d=Math.min(goal,Math.max(v.d,d0)+(v.v>0.5?0.9:0.25)*dt);
  const gap=fw-(v.L+p.L)/2;if(v.d<need-0.25&&gap>-1&&gap<v.v*v.v/10+2.5)v.v=Math.max(0,v.v-7*dt);v.pose();})(updateVeh);
updateVeh=((f)=>function(v,dt){const c=v.decideOnly||v.hidden?null:courtesy(v);if(c===null){f(v,dt);}else{const z=v.slowZone;v.slowZone=z?Math.min(z,Math.max(0.01,c)):Math.max(0.01,c);v.yielding=true;f(v,dt);v.slowZone=z;}if(v.type==='taxi'&&!v.decideOnly)taxiTick(v,dt);})(updateVeh);
// 駐停車してよい場所か（交差点・曲がり角・横断歩道の前後5m、バス停の前後10m：第44条第1項）。ゲームの車は余裕を見て長めに避ける
function stopSpotOK(r,s,dir,L,m=0){const a=s-L/2,b=s+L/2;const end=(n,leg,d)=>!n||n.kind!=='x'||d>5+m+(n.xwalk[leg]?n.xwW+1:0);if(!end(r.startNode,r.startLeg,a)||!end(r.endNode,r.endLeg,r.len-b))return false;
  for(const f of r.feats)if(f.type==='xwalk'&&f.s!==undefined&&b>f.s-(f.w||4)/2-5-m&&a<f.s+(f.w||4)/2+5+m)return false;for(const q of(NET.map&&NET.map.busStops)||[])if(q.road===r&&q.dir===dir&&b>q.s-10-m&&a<q.s+10+m)return false;return true;}
// タクシー：左端の車線で、止まってよい場所を見つけて客を乗せる・降ろす（左の合図→停車→右の合図→後ろを見て発進）
function taxiTick(v,dt){if(v.evt||v.script||v.hidden||v.conn||!v.lane||v.lane.idx!==0||v.lc||!STAGE.running)return;v.hailT=(v.hailT===undefined?6+R()*30:v.hailT)-dt;if(v.hailT>0)return;v.hailT=20+R()*40;const l=v.lane,r=l.road;if(!r.walk[l.dir>0?0:1]||r.type!=='ART')return;
  const su=v.u+Math.max(24,v.v*v.v/3.6+10);const s=l.sOf(su);if(su>l.len-24||!stopSpotOK(r,s,l.dir,v.L,8))return;if(NET.obst.some(o=>Math.hypot(o.x-v.x,o.z-v.z)<70))return;
  const drop=R()<0.5,ped=PEDS.find(q=>q.mode==='off'&&!q.reserved&&(q.kind==='adult'||q.kind==='suit'));const P=edgePos(r,s,l.dir,-0.9);if(ped){ped.reserved=true;if(!drop){ped.set(P.x,P.z);ped.y=P.y+0.15;ped.mode='script';ped.script=()=>{ped.v=0;};ped.v=0;ped.h=wrapA(r.at(s).h+(l.dir>0?Math.PI/2:-Math.PI/2));ped.show(true);ped.mode='script';}}
  let ph=0,t=0;v.taxi=drop?'drop':'pick';v.script=(o,h)=>{t+=h;const ld=leaderOnPath(o),rest=su-o.u,off=-(l.w/2-o.W/2-0.12);
    if(ph===0){const a=Math.min(accIDM(o,l.limit*0.8,ld.gap,ld.vl),idm(o,l.limit*0.8,Math.max(rest,0.05),0,0.3));o.v=Math.max(0,o.v+a*h);if(rest<20)o.d+=clamp(off-o.d,-0.9*h*Math.min(1,o.v/2),0.9*h*Math.min(1,o.v/2));o.brake=a<-0.6||o.v<0.05;if((rest<0.6||t>14)&&o.v<0.25){ph=1;t=0;o.v=0;
        if(ped){const door={x:o.x-rightV(o.h).x*(o.W/2+0.35),z:o.z-rightV(o.h).z*(o.W/2+0.35)};if(drop){ped.set(door.x,door.z);ped.y=(o.y||0)+0.15;ped.show(true);ped.mode='script';ped.script=(k,d2)=>{if(k.stepTo(P.x-rightV(o.h).x*1.4,P.z-rightV(o.h).z*1.4,1.1,d2)){k.show(false);k.reserved=false;}};}else ped.script=(k,d2)=>{if(k.stepTo(door.x,door.z,1.1,d2)){k.show(false);k.reserved=false;}};}}}
    else if(ph===1){o.v=0;o.brake=true;if(t>9){ph=2;t=0;}}
    else{let clear=true;for(const e of l.agents){if(e.o===o)continue;const g=o.u-e.u-o.L/2-(e.o.L||4)/2;if(e.u<o.u&&g<Math.max(6,(e.vv!==undefined?e.vv:e.o.v)*3))clear=false;}if(t<3||(!clear&&t<20)){o.v=0;o.brake=t<2.5;}else{o.v=Math.max(0,o.v+Math.min(1.2,accIDM(o,8,ld.gap,ld.vl))*h);o.d+=clamp(-o.d,-0.5*h,0.5*h);o.brake=false;if(Math.abs(o.d)<0.03||l.len-o.u<14){o.script=null;o.taxi=null;if(ped&&ped.reserved){ped.show(false);ped.reserved=false;}}}}
    o.u+=o.v*h;if(o.u>=l.len-1){o.u=l.len-1;o.v=0;o.script=null;}o.pose();const bl=(performance.now()%800)<400;setCarLights(o.m,{brake:o.brake,turnL:ph<2,turnR:ph===1||ph===2,blink:bl,head:ENV.dark||wetRoad()});o.blink=ph===0?'L':ph===1?'H':'R';};}
// バス停で待つ人：バスが止まったら乗る
let busPax=[];
function busPaxInit(){busPax=[];const b=(NET.map.busStops||[])[0];if(!b)return;for(let i=0;i<3;i++){const p=new Ped(pick(['suit','student','old','adult']));p.reserved=true;const P=edgePos(b.road,b.s-b.dir*(1.2+i*0.75),b.dir,-1.25);p.set(P.x,P.z,wrapA(b.road.at(b.s).h+(b.dir>0?Math.PI/2:-Math.PI/2)));p.y=P.y+0.15;p.show(true);p.mode='script';p.v=0;p.script=(k,dt)=>{const o=VEH.find(v=>v.type==='bus'&&v.busPh===2&&Math.hypot(v.x-k.x,v.z-k.z)<14);if(!o){k.v=0;return;}k.bt=(k.bt||0)+dt;if(k.bt<0.6+i*0.9){k.v=0;return;}const rt=rightV(o.h),f=fwd(o.h);if(k.stepTo(o.x-rt.x*(o.W/2+0.3)+f.x*3.2,o.z-rt.z*(o.W/2+0.3)+f.z*3.2,1.0,dt))k.show(false);};PEDS.push(p);busPax.push(p);}}
// ---- 歩行者：高齢者・通学中の児童・観光客 ----
PEDKIND.tourist={h:1.7,tops:[0xd9772b,0x2f8fb0,0xd8c24a,0xc94f5a,0x4d9a6a],bottoms:[0xb9a98a,0x6f7f8c,0x3f4a55],sack:0x37607a,case:0x8a2f3a};
initPedVariants=((f)=>function(){f();const r=rng(131),K=PEDKIND.tourist;for(let i=0;i<3;i++){const top=pick(K.tops,r),bottom=pick(K.bottoms,r);const k0=K.case;if(i===2)K.case=0;const bg=pedGeo('tourist',top,bottom,pick([0xb08a55,0x3a2a1c,0x7a5a3a],r)),lg=legGeo('tourist',bottom);K.case=k0;const cap=24;const bodyIM=new THREE.InstancedMesh(bg,MAT.model,cap),legIM=new THREE.InstancedMesh(lg,MAT.model,cap*2);bodyIM.count=legIM.count=0;bodyIM.castShadow=legIM.castShadow=true;bodyIM.frustumCulled=legIM.frustumCulled=false;scene.add(bodyIM);scene.add(legIM);PEDVAR.push({kind:'tourist',bodyIM,legIM,cap,list:[]});}})(initPedVariants);
spawnPeds=((f)=>function(n,o={}){f(Math.max(0,n-16),o);if(n<30||!WALKS.length)return;
  const add=(kind,w,s,dir,spd)=>{const P=w.r.pt(s,w.t(s));const p=new Ped(kind);p.set(P.x,P.z);p.y=P.y+0.15;p.mode='walk';p.w=w;p.ws=s;p.dirW=dir;p.onWalk=true;if(spd)p.spd=spd;p.show(true);PEDS.push(p);return p;};const W=WALKS.filter(w=>!w.res&&w.b-w.a>60);if(!W.length)return;
  for(let g=0;g<2;g++){const w=pick(W),s=w.a+12+R()*(w.b-w.a-24),d=R()<0.5?1:-1;add('adult',w,s,d,1.0);for(let i=1;i<5;i++)add('kid',w,clamp(s-d*i*1.15,w.a,w.b),d,1.0);}// 通学の列（大人1人と児童4人）
  for(let g=0;g<3;g++){const w=pick(W),s=w.a+R()*(w.b-w.a),d=R()<0.5?1:-1;add('tourist',w,s,d,0.85);add('tourist',w,clamp(s-d*1.0,w.a,w.b),d,0.85);}})(spawnPeds);
spawnCrosser=((f)=>function(X,from,kind){return f(X,from,kind==='adult'&&R()<0.3?'tourist':kind);})(spawnCrosser);
// ---- 救急車が来たら止まる・タクシーの停車などの状態をまとめて数える（確認用） ----
REAL.traffic=()=>({taxi:VEH.filter(v=>v.taxi).length,bus:VEH.filter(v=>v.busPh>0).length,yielding:VEH.filter(v=>v.yielding).length});
