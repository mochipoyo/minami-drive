// ===== src/real/95b_traffic_ai.js : 交差点・合流の予測型の判断（Phase 13A-2）。?trafficAI=trial のときだけ。指定なし・base は今までの交通 =====
// 使える所：西新宿の自由走行 r2 だけ（保存しない）。テストは、公開していない window.__taiTest で、ほかの教習の交通を採点と切り離して調べる。
// しくみ：①計画：1回の計算の始めの位置（rebuildLaneLists の直後）だけを見て、全車の「止まる所・ついて行く相手」を決める ②解決：同じ所を通る2台の順番を決める ③反映：今までの updateVeh の加速度の計算（accIDM・idm）の1か所だけで使う
// 位置・当たり判定・信号・歩行者・採点は書きかえない。今までの IDM・車線変更・停止線・横断歩道・緊急車両の処理は、そのまま使う
const TAI=(()=>{const want=new URLSearchParams(location.search).get('trafficAI')==='trial'?'trial':'base';
  const T={want,on:false,cur:null,tick:0,t:0,log:[],n:{hold:0,merge:0,coop:0,reroute:0,cycle:0},ms:0,style:1};
  // ---- 形：2つの通り道が重なる区間（長さ L の車体が、相手の通る帯に触れる中心の位置 a0〜a1。0＝交差点の入口、負＝手前の車線） ----
  const ids=new Map(),Z=new Map(),PR=new Map();let net=null;
  const cid=(c)=>{let i=ids.get(c);if(i===undefined)ids.set(c,i=ids.size);return i;};
  function at(c,s,d){let p;if(s<0)p=c.from.pos(Math.max(0,c.from.len+s),d);else if(s>c.len)p=c.next.pos(Math.min(c.next.len,s-c.len),d);else{p=connAt(c,s);if(d){const r=rightV(p.h);p={x:p.x+r.x*d,z:p.z+r.z*d,h:p.h};}}return p;}
  const wc=(o)=>Math.ceil(o.W*5)/5,lc=(o)=>Math.ceil(o.L*2)/2;
  const OFF=(l)=>-(l.w/2-0.55);// 自転車の横位置（車線の左端）
  function zone(a,b,L,W,WB,da,db,LB=4){const big=LB>7?LB:0,k=cid(a)+','+cid(b)+','+L+','+W+','+WB+','+big+','+(da?1:0)+(db?1:0);let z=Z.get(k);if(z!==undefined)return z;const B=[];for(let s=-6;s<=b.len+9;s+=0.75){const p=at(b,s,db);B.push({x:p.x,z:p.z,h:p.h,L:big||1.5,W:WB+0.3});}// 大型車は、曲がるときに角が帯の外へふくらむので、車体の長さのまま調べる
    let a0=null,a1=null;for(let s=-9;s<=a.len+9;s+=0.5){const p=at(a,s,da),A={x:p.x,z:p.z,h:p.h,L,W:W+0.3};let hit=false;for(const q of B)if(Math.abs(q.x-p.x)<9&&Math.abs(q.z-p.z)<9&&obbOverlap(A,q)){hit=true;break;}if(hit){if(a0===null)a0=s;a1=s;}}
    z=a0===null?null:{a0:a0-0.5,a1:a1+0.5};Z.set(k,z);return z;}
  // 右折の待つ所：対向から来るどの通り道にも車体がかからない、最も奥の中心の位置。横断歩道に車体が残るなら null（停止線で待つ）
  function waitS(c,L,W){const k=cid(c)+','+L+','+W;if(PR.has(k))return PR.get(k);let r,m=99;for(const q of NET.conns)if(q.node===c.node&&q.from.inLeg===OPP[c.from.inLeg]){const z=zone(c,q,L,W,2,0,0);if(z)m=Math.min(m,z.a0);}r=m>98?undefined/* 対向から来る車がない */:m-0.4;if(r-L/2<-0.6)r=null;PR.set(k,r);return r;}
  // 曲がった先の横断歩道に、車体がかかり始める中心の位置
  function xwS(c,L,W){const k='x'+cid(c)+','+L+','+W;if(PR.has(k))return PR.get(k);const X=exitXwalk(c);let r=null;if(X)for(let s=0;s<=c.len+3;s+=0.5){const P=at(c,s,0);if(corners(P.x,P.z,P.h,L,W,0).some(q=>inXwalk(X,q.x,q.z,0.35))){r=s-0.7;break;}}PR.set(k,r);return r;}
  const eta=(D,u,vc,a=1.6)=>{if(D<=0)return 0;u=Math.max(u,0);if(u>=vc)return D/Math.max(u,0.3);const d1=(vc*vc-u*u)/(2*a);return D<=d1?(Math.sqrt(u*u+2*a*D)-u)/a:(vc-u)/a+(D-d1)/vc;};
  const need=(v,d)=>v*v/(2*Math.max(d,0.1));
  // ---- 1回の計算の始めの状態 ----
  const skip=(v)=>v.hidden||v.offLane||v.decideOnly||(v.type==='amb'&&v.active)||!!v.script||(v.evt&&!v.taiTest);// 台本で動く車・危険な場面の車・救急車は、今までの処理のまま
  const S=(v)=>v.tai||(v.tai={});
  const edge=(l)=>{const n=l.endNode();return n&&n.kind==='x'?stopEdgeDist(n,l.entryLeg()):0;};
  function goSig(n,c,v,s,L){if(!n.signal)return true;const g=SIGS.get(n.k),st=g?g.stateFor(c.from.inLeg):'G';if(st==='G'||st==='OFF')return true;if(st==='RA')return c.turn==='R';const d=-s-edge(c.from)-L/2;return d<-0.3||(st==='Y'&&d<=v*v/6.4+0.5);}
  let nodes=new Map(),coop=new Map(),keep=new Map();
  function act(o,c,s,v,x){const q={o,c,s,v,L:lc(o),W:wc(o),turn:c.turn,bike:o.kind==='bike',in:s>=0,id:o.id||0,amb:o.type==='amb'&&o.active,...x};q.d=q.bike?OFF(c.from):0;q.vc=c.turn==='S'?Math.max(c.next.limit*0.95,6):c.turn==='L'?4.2:5.4;if(q.bike)q.vc=o.vpref;let l=nodes.get(c.node);if(!l)nodes.set(c.node,l=[]);l.push(q);return q;}
  function snapshot(){nodes=new Map();for(const v of VEH){v.tq=null;if(v.hidden||v.offLane)continue;let c=v.conn||(v.next&&v.next.conn),g=false;if(!v.conn&&v.lane&&(!c||c.from!==v.lane)){c=v.lane.conns.find(q=>q.turn==='S')||v.lane.conns[0];g=true;/* 行き先が決まっていない・車線を移りたい車：今の車線からまっすぐ来ると見込む（相手としてだけ数える） */}if(!c)continue;const s=v.conn?v.cu:v.u-v.lane.len;if(s<-100)continue;const t=S(v);if(v.conn){if(t.node!==c.node){t.node=c.node;t.inT=T.tick;}}else t.node=null;const q=act(v,c,s,v.v,{inT:t.inT||0});if(!g)v.tq=q;}
    // 自分の車：いる車線・交差点の中の通り道と、合図から行き先を見込む
    const p=PLAYER;if(p&&!p.ghost&&STAGE.running){const q=p.loc;if(q&&q.kind==='road'&&p.v>0.5)for(const l of p.lanesNow||[]){if(!l.conns.length)continue;const e=l.agents.find(e=>e.o===p);if(!e||e.vv<0.5)continue;const w=p.blink==='R'?'R':p.blink==='L'?'L':'S',c=l.conns.find(c=>c.turn===w)||l.conns[0];if(e.u-l.len>-90)act(p,c,e.u-l.len,e.vv,{inT:0,me:true});}
      else if(q&&q.kind==='node')for(const c of NET.conns)if(c.node===q.node)for(const e of c.agents)if(e.o===p)act(p,c,e.u,Math.max(0,e.vv),{inT:0,me:true});}}
  // 出口の車線に、自分の車体が入る場所があるか（先に入る車のぶんも引く）
  function exitRoom(q){const nl=q.c.next,n=q.c.node,L=nl.dir>0?nl.road.startLeg:nl.road.endLeg,xw=n.xwalk[L]?n.xwW+1:0;const dt=Math.min(3.5,eta(q.c.len-q.s,q.v,q.vc));let tail=99,pre=0;for(const e of nl.agents){if(e.o===q.o)continue;const v=Math.max(0,e.vv!==undefined?e.vv:e.o.v||0);tail=Math.min(tail,e.u-(e.o.L||4)/2+(v>1?v*dt*0.7:0));}
    for(const o of nodes.get(n)||[])if(o.o!==q.o&&o.c.next===nl&&!o.bike&&(o.in||(o.c===q.c&&o.s>q.s&&o.s>-edge(o.c.from)-o.L/2)))if(o.c.len-o.s<q.c.len-q.s)pre+=o.L+2;return tail-pre-(xw+q.o.L+1.6);}
  const know=(t,o)=>{if(o!==PLAYER)(t.known||(t.known=new Set())).add(o);};
  const hold=(q,at,why,by)=>{const d=at-q.s,t=q.o.tai;if(t.stop===undefined||d<t.stop){t.stop=d;t.why=why;t.by=by||null;t.stopS=at;}};
  const soft=(q,at)=>q.v<1||need(q.v,at-q.s)<3.5;
  const lineS=(q)=>-edge(q.c.from)-q.L/2-0.3;
  const pushAcc=(v,a,why,by)=>{const t=S(v);if(t.acc===undefined||a<t.acc){t.acc=a;t.aWhy=why;t.aBy=by;}};
  // q が o に譲るか（重なる区間 zq・zo）
  function yields(q,o,zq,zo){if(o.o.tai&&o.o.tai.grant)return true;if(o.o.sweptBy===q.o&&o.v<0.3&&!q.o.sweptBy)return false;/* 相手は、こちらの車体が通る所をふさいでいるので待っている：先に出る */const wt=q.o.tai&&q.o.tai.prev&&q.o.tai.prev.by===o.o,wo=o.o.tai&&o.o.tai.prev&&o.o.tai.prev.by===q.o;const qi=q.s>zq.a0+(wt?1.1:0.4),oi=o.s>zo.a0+(wo?1.1:0.4);/* 待っている間に少し行きすぎただけでは「先に入った」としない */if(oi!==qi)return oi;if(qi)return zq.a1-q.s>zo.a1-o.s||(zq.a1-q.s===zo.a1-o.s&&q.id>o.id);if(o.amb)return true;/* 入れ替えで現れたばかりの車は、交差点の中の車を先に通す */const nf=(x)=>T.tick-(x.o.taiF||-999)<300;if(q.in&&nf(o))return false;if(o.in&&nf(q))return true;const opp=o.c.from.inLeg===OPP[q.c.from.inLeg];
    // 待つ所をもう出た右折車は、道の途中で止めない：対向車がおだやかに止まれるなら、右折車を先に通す（止まれないときは右折車が止まる）
    const out=(x)=>{if(!x.in)return false;const w=waitS(x.c,x.L,x.W);return w!=null&&x.s>w+0.6;},can=(x,z,R)=>{const g=R.o.tai&&R.o.tai.prev&&R.o.tai.prev.go;return need(x.v,z.a0-0.4-x.s)<(g&&g.has(x.o)?5:3.4)&&z.a0-0.4>x.s;};// 一度「先に行く」と決めた相手とは、決め直しにくくする
    if(opp&&q.turn==='R'&&o.turn!=='R')return!(out(q)&&can(o,zo,q)&&o.o!==PLAYER);if(opp&&o.turn==='R'&&q.turn!=='R')return out(o)&&can(q,zq,o);if(q.c.from===o.c.from)return q.turn==='L'&&o.bike;
    if(q.in!==o.in)return o.in;const a=q.o.tai?q.o.tai.since||1e9:1e9,b=o.o.tai?o.o.tai.since||1e9:1e9;if(q.inT!==o.inT)return q.inT>o.inT;if(a!==b)return a>b;return q.id>o.id;}
  // 交差点の中で、たがいに待って4秒動かないとき：車体どうしが本当に当たらない車を1台だけ選び、歩く速さで先に出す（歩行者・出口の渋滞・動いている車を待っているときは対象にしない）
  function free(v,c,s,d,max){const B=[];for(const o of VEH)if(o!==v&&!o.hidden&&Math.abs(o.x-v.x)<22&&Math.abs(o.z-v.z)<22)B.push(o);const p=PLAYER;if(p&&STAGE.running&&!p.ghost)B.push(p);for(const q of PEDS)if(q.mode!=='off'&&q.mode!=='xwait'&&!q.onWalk&&Math.abs(q.x-v.x)<14&&Math.abs(q.z-v.z)<14)B.push({x:q.x,z:q.z,h:0,L:1.2,W:1.2});const A0={x:v.x,z:v.z,h:v.h,L:v.L,W:v.W},C=B.filter(o=>!obbOverlap(A0,o));/* もう触れてしまっている相手からは、離れる向きに出る */for(let ds=0.25;ds<=max;ds+=0.25){const P=at(c,s+ds,d),A={x:P.x,z:P.z,h:P.h,L:v.L+0.1,W:v.W+0.12};for(const o of C)if(obbOverlap(A,o))return ds-0.25;}return max;}
  const okWait=/信号|歩行者|渋滞|停車|バス|緊急|一時停止/;
  const q0=(v)=>{const l=leader0(v);return(l.obj?(l.obj.id||'P')+'@'+l.gap.toFixed(1):'-')+' '+(v.lastAcc||0).toFixed(1);};
  // 通り道が重なる、動いている車が交差点の中（またはすぐ手前）にいるか
  const moving=(q,L)=>L.some(o=>o.o!==q.o&&o.v>0.5&&o.c!==q.c&&(o.in||(-o.s<o.v*4+4&&goSig(o.c.node,o.c,o.v,o.s,o.L)))&&(()=>{const z=zone(o.c,q.c,o.L,o.W,q.W,o.d,q.d,q.L);return z&&o.s<z.a1;})());
  function unlock(){for(const L of nodes.values()){let best=null,busy=false;for(const q of L){const v=q.o,t=v.tai;if(!t||q.me||skip(v))continue;if(t.grant&&moving(q,L)){t.grant=undefined;t.still=0;continue;}if(t.grant){t.free=free(v,q.c,q.s,q.d,6);busy=true;continue;}const w=t.prev;if(v.v<0.12&&(q.in||q.s>lineS(q)+0.6))t.still=(t.still||0)+1;else t.still=0;if(!(t.still>240)||v.lastAcc>0.1||t.nearP||(w.by&&w.by.v>0.3)||moving(q,L)||(v.sweptBy&&v.sweptBy.v>0.3)||okWait.test(CLS[w.why]||'')||okWait.test(CLS[v.stopWhy]||''))continue;if(best&&(t.still<best.t.still||(t.still===best.t.still&&q.id>best.q.id)))continue;const l=leader0(v);if(l.obj&&l.gap<4&&!v.sweptBy)continue;const b=w.by||v.sweptBy;if(b&&b!==PLAYER&&b.tai&&okWait.test(reason(b)))continue;const f=free(v,q.c,q.s,q.d,6);if(f>1.2)best={q,t,f};}
      if(best&&!busy){best.t.grant=T.tick+300;best.t.free=best.f;best.t.still=0;T.n.cycle++;T.note('unlock',best.q.o,best.t.prev.by||best.q.o.sweptBy,best.t.prev.why||best.q.o.stopWhy||reason(best.q.o)+' '+q0(best.q.o));}}}
  function planNode(q){const v=q.o,t=v.tai,c=q.c,n=c.node,L=nodes.get(n),was=t.prev;
    if(!q.in){const reach=q.v*q.v/3.2+q.L/2+edge(c.from)+14;if(-q.s>reach)return;if(!goSig(n,c,q.v,q.s,q.L))return;}
    const before=q.s<=lineS(q)+0.4,wR=c.turn==='R'&&!q.bike?waitS(c,q.L,q.W):undefined;
    // 出口の空き：止まれる距離のうちに、停止線（右折は待つ所）で待つかを決める
    if(!q.bike){const r=exitRoom(q),m=was&&was.why==='EXIT'?0.8:0;if(r<m){if(before){if(need(q.v,lineS(q)-q.s)<4.5||q.v<1)hold(q,lineS(q),'EXIT');}else if(wR!=null&&q.s<=wR+0.3&&soft(q,wR))hold(q,wR,'EXIT');}}
    if(wR!=null&&q.s<=wR+0.3&&soft(q,wR)&&exitXwalkBusy(c))hold(q,wR,'XWALK');
    if(wR===null&&before&&exitXwalkBusy(c)&&c.turn==='R')hold(q,lineS(q),'XWALK');
    // 曲がった先の横断者：交差点に入る前から、横断歩道の手前で止まるつもりで減速する。手前の横断歩道に車体が残るなら、停止線で待つ
    if(c.turn!=='S'&&!q.bike&&exitXwalkBusy(c)){const xs=xwS(c,q.L,q.W);if(xs!==null&&q.s<xs+0.2){const low=xs-q.L/2<-0.6;if(!low)hold(q,xs,'XWALK');else if(before&&need(q.v,lineS(q)-q.s)<4)hold(q,lineS(q),'XWALK');}}
    let lead=null;for(const o of L)if(o.c===c&&o.o!==v&&o.s>q.s&&(!lead||o.s<lead.s))lead=o;
    for(const o of L){if(o.o===v||o.c===c||(o.me&&o.v<0.3))continue;const same=o.c.from===c.from,mg=o.c.next===c.next;if(same&&!mg&&!(o.bike||q.bike))continue;if(!mg&&!same&&o.c.from.inLeg===c.from.inLeg&&q.L<7&&o.L<7&&zone(c,o.c,q.L,q.W,o.W,q.d,o.d,o.L))continue;/* 隣の車線から並んで曲がる車。大型車は、曲がるときに車体が隣へはみ出すので、順番を決める */
      if(!o.in&&!goSig(n,o.c,o.v,o.s,o.L))continue;const zq=zone(c,o.c,q.L,q.W,o.W,q.d,o.d,o.L);if(!zq){know(t,o.o);continue;}if(q.s>=zq.a1)continue;const zo=zone(o.c,c,o.L,o.W,q.W,o.d,q.d,q.L);if(!zo){know(t,o.o);continue;}if(o.s>=zo.a1)continue;
      if(mg){merge(q,o,zq,zo);continue;}
      const y=yields(q,o,zq,zo);if(!(q.s>zq.a0+0.4&&o.s>zo.a0+0.4))know(t,o.o);if(!y){if(q.turn==='R')(t.go||(t.go=new Set())).add(o.o);continue;}
      const oin=o.s>zo.a0+0.4,op=o.o.tai&&o.o.tai.prev;if(!oin&&o.o!==PLAYER){if(op&&op.stopS!==undefined&&op.stopS<zo.a0+0.6&&!(op.by===v))continue;if(o.v<0.2&&/^(L152|L154|L155|XW|L174)$/.test(o.o.stopWhy||''))continue;}
      const go=was&&was.go&&was.go.has(o.o)?0.5:0,vc=lead&&lead.s-q.s<22&&q.v>2?Math.min(q.vc,q.v+0.3):q.vc*0.93,tv0=eta(zq.a0-q.s,q.v,vc),tv1=Math.max(eta(zq.a1-q.s,q.v,vc),lead?eta(zq.a1-lead.s,lead.v,q.vc)+1.6:0),to0=oin?0:eta(zo.a0-o.s,o.v,Math.max(o.vc,o.v)),to1=eta(zo.a1-o.s,o.v,Math.max(o.vc,o.v));
      const m1=(o.bike||o.o.kind==='moto'?1.9:1.6)-go;if(!oin&&(tv1+m1<to0||(go&&tv1+0.6<to0&&need(q.v,zq.a0-0.4-q.s)>3))){(t.go||(t.go=new Set())).add(o.o);continue;}if(tv0>to1+0.35&&(q.v>1||o.s>zo.a1-1.5)){if(tv0<to1+1.4)pushAcc(v,0,'AFTER',o.o);continue;}
      // お互いに待ち合っている：待ち始めが早いほう（同じなら番号の小さいほう）が先
      if(op&&op.by===v&&was&&was.by===o.o&&q.v<0.2&&o.v<0.2){const a=t.since||0,b=o.o.tai.since||0;if(a<b||(a===b&&q.id<o.id)){T.n.cycle++;continue;}}
      const opp=o.c.from.inLeg===OPP[c.from.inLeg];const zs=zq.a0-0.4;let to=zs;if(wR!==undefined&&opp)to=wR===null?(before?lineS(q):zs):(q.s<=wR+0.3?Math.min(wR,zs):zs);else if(before&&need(q.v,lineS(q)-q.s)<3.5)to=Math.min(zs,lineS(q));
      hold(q,to,q.turn==='L'&&o.bike?'BIKE':opp?'ONCOMING':'CROSS',o.o);t.eta=[tv0,to0,to1];if(q.turn==='L'&&o.bike&&same)o.o.tai&&(o.o.tai.pass=v);}}
  // 出た先が同じ車線になる2台（交差点の中の合流）：先に着くほうの後ろに、1台ぶんあけてつく
  function merge(q,o,zq,zo){const rq=q.c.len-q.s,ro=o.c.len-o.s,opp=o.c.from.inLeg===OPP[q.c.from.inLeg];let first;const wz=(x,y)=>{const p=x.o.tai&&x.o.tai.prev;return p&&(p.by===y.o||p.aBy===y.o)&&x.v<3?1.3:0.4;},qi=q.s>zq.a0+wz(q,o),oi=o.s>zo.a0+wz(o,q);const k=q.id<o.id?q.id+'-'+o.id:o.id+'-'+q.id,m=keep.get(k);
    if(o.o.sweptBy===q.o&&o.v<0.3&&!q.o.sweptBy)first=false;else if(q.o.sweptBy===o.o&&q.v<0.3&&!o.o.sweptBy)first=true;else if(qi!==oi)first=oi;else if(!qi&&opp&&q.turn!==o.turn&&(q.turn==='R'||o.turn==='R'))first=q.turn==='R';else if(q.v<0.3&&o.v<0.3)first=Math.abs(ro-rq)>0.2?ro<rq:o.id<q.id;/* 両方止まっている：近いほうから（列の後ろの車を待って、輪のように止まるのを防ぐ） */else{const a=eta(rq,q.v,q.vc),b=eta(ro,o.v,o.vc);first=m&&m.t>=T.tick-2&&Math.abs(a-b)<0.8?m.f===o.o:Math.abs(a-b)>0.1?b<a:o.id<q.id;}
    keep.set(k,{t:T.tick,f:first?o.o:q.o});if(!first)return;know(q.o.tai,o.o);
    const op=o.o.tai&&o.o.tai.prev;if(!oi&&op&&op.stopS!==undefined&&op.stopS<zo.a0&&op.by!==q.o&&o.v<0.3)return;// 相手は手前で待っている
    if(!oi&&eta(zq.a1-q.s,q.v,q.vc)+2.2<eta(zo.a0-o.s,o.v,o.vc))return;
    const gap=rq-ro-(q.o.L+(o.o.L||4))/2,dz=zq.a0-0.4-q.s;let a=gap>0.5?accI(q.o,q.o.v0||q.vc,gap,o.v):-2;const lim=dz>0.3?Math.max(2,need(q.v,dz)*1.15):gap>0.5?8:3;a=Math.max(a,-lim);if(gap<=1&&dz<=0.6&&q.s<=zq.a0+1.3){hold(q,zq.a0-0.4,'MERGE',o.o);}pushAcc(q.o,a,'MERGE',o.o);T.n.merge++;}
  // ---- 必要な車線へ移る：前の車に合わせて速さを整え、後ろの1台が間をあける ----
  function lineEnd(l,side,s,max){for(let d=0;d<=max;d+=4){const s2=s+d*l.dir;if(s2<0||s2>l.road.len||l.lineTo(side,s2)==='yellow'||!l.neighbor(side,s2))return d;}return max;}
  function planLane(v){const t=S(v),l=v.lane,nd=v.next&&v.next.need;if(!nd||v.conn||v.lc||nd.includes(l)||v.kind==='bike'||l.road.type==='EXP'){t.lcWait=0;return;}const s=l.sOf(v.u),side=nd.some(q=>(q.tAt(s)-l.tAt(s))*l.dir>0)?1:-1,g=l.neighbor(side,s);const dEnd=l.len-v.u,ok=g&&(g.kind==='main'||nd.includes(g))&&g.wAt(s)>=2.4;
    // 2本以上移るときは、残りのぶんを先に取っておく
    const k=Math.max(1,Math.min(...nd.map(q=>Math.round(Math.abs(q.tAt(s)-l.tAt(s))/3.2)||1)));const dl=Math.min(ok?lineEnd(l,side,s,170):999,dEnd-v.L/2-10)-(k-1)*24;
    // もう移れない所まで来た：止まって待たず、今の車線から行ける向きへ進む
    if(l.conns.length&&(dl<1.6||need(v.v,dl-1.2)>2.6)){const c=l.conns.find(q=>q.turn==='S')||l.conns[0];v.next={turn:c.turn,conn:c};v.planTurn={road:l.road,dir:l.dir,turn:c.turn};T.n.reroute++;T.note('reroute',v,null,c.turn);return;}
    if(dEnd>150||!ok)return;const tu=g.uOf(s);let A=null,B=null;for(const e of g.agents){if(e.o===v)continue;const f=(e.u-tu);if(f>=-(v.L+e.o.L)/2*0.35){if(!A||e.u<A.u)A=e;}else if(!B||e.u>B.u)B=e;}
    if(!t.lcWait)t.lcWait=T.tick;const vA=A?(A.vv!==undefined?A.vv:A.o.v):0;if(A){const gap=A.u-tu-(v.L+A.o.L)/2;let a=accI(v,v.v0||10,Math.max(gap,0.6),Math.max(vA,0));a=Math.max(a,-Math.max(1.8,need(v.v,dl)<4?need(v.v,Math.max(dl,1))*1.1:1.8));if(v.v>2.2||gap<1.5)pushAcc(v,a,'LANE',A.o);}
    // 間をあけてもらう1台：自分があと進める距離をふくめて、入れる間が作れる最初の車（真横の車には先に行ってもらう）
    const room=Math.max(0,dl-1.2);B=null;for(const e of g.agents){if(e.o===v||e===A||e.u>=tu)continue;const d=tu-e.u-(v.L+e.o.L)/2;if(d+room<3.4)continue;if(!B||e.u>B.u)B=e;}
    if(B&&B.o!==PLAYER&&!skip(B.o)&&B.o.kind!=='bike'&&!B.o.lc&&tu-B.u<45){const bt=S(B.o),q=coop.get(B.o);if(B.o.v<0.1&&v.v<0.1){bt.jam=(bt.jam||0)+1;if(bt.jam>420)bt.jam=-600;}/* 7秒たっても進まなければ、10秒は譲らずに流す */else if(bt.jam>0)bt.jam=0;if(!(bt.jam<0)){const w={v,d:tu-B.u,wait:t.lcWait};if(!q||w.wait<q.wait||(w.wait===q.wait&&v.id<q.v.id))coop.set(B.o,w);}}
    // 止まる所：移れる区間の終わりの手前
    if(need(v.v,dl-1.2)>1.4||dl<4)holdLane(v,Math.max(0.1,dl-1.2));}
  // 行き先のない車線へは、その次の車線へ移る余裕があるときだけ入る
  const laneOK=(v,side)=>{const l=v.lane,s=l.sOf(v.u),g=l.neighbor(side,s),nd=v.next&&v.next.need;if(side<0&&l.agents.some(e=>e.o!==v&&e.o.kind==='bike'&&e.u-v.u>-(v.L/2+3)&&e.u-v.u<v.L/2+7))return false;/* 同じ車線の左端に自転車がいるときは、左へ移らない */if(g){const room=v.L>7?13:8,o=leader0(v),q=laneGapAt(g,g.uOf(s),v).lead;if(!v.conn&&v.v<4&&((o.obj&&o.vl<2&&o.gap<room*0.6)||(q&&(q.vv!==undefined?q.vv:q.o.v)<2&&q.u-g.uOf(s)-(v.L+(q.o.L||4))/2<room)))return false;/* 止まっている列へは、横へ移りきれるだけの間があるときだけ */const e=laneGapAt(g,g.uOf(s),v).lead;if(e){const dv=v.v-(e.vv!==undefined?e.vv:e.o.v);if(dv>0&&e.u-g.uOf(s)-(v.L+(e.o.L||4))/2<2.5+dv*0.8+dv*dv/5)return false;}const b=laneGapAt(g,g.uOf(s),v).fol;if(b){const dv=(b.vv!==undefined?b.vv:b.o.v)-v.v;if(dv>0&&g.uOf(s)-b.u-(v.L+(b.o.L||4))/2<3+dv*1.2+dv*dv/4)return false;}}/* 交差点から移る先の車線へ入ってくる車も、後ろの車として数える */const sn=g&&g.startNode&&g.startNode();for(const o of(sn&&nodes.get(sn))||[])if(o.o!==v&&o.c.next===g&&(o.in||o.s>-12)){const dv=o.v-v.v,gp=g.uOf(s)+o.c.len-o.s-(v.L+(o.o.L||4))/2;if(gp<3+Math.max(0,dv*1.2+dv*Math.abs(dv)/4))return false;}/* 移る先の前の車に追いつかず、後ろの車に強いブレーキをかけさせない間があるか */if(!g||g.conns.length||g.next.length||(nd&&nd.includes(g)))return true;return Math.min(lineEnd(g,side,s,120),g.len-g.uOf(s)-14)>v.v*4.5+14;};
  const holdLane=(v,d)=>{const t=S(v);if(t.stop===undefined||d<t.stop){t.stop=d;t.why='LANE';t.by=null;t.stopS=undefined;}};
  // 左折と左後ろの自転車、自転車のそばを通る車
  function planBike(v){const t=S(v);if(v.kind==='bike'){const p=t.prev&&t.prev.pass,q=p&&!p.hidden&&!v.conn&&p.lane===v.lane&&!p.conn?p:null;v.bikeD=q?-(v.lane.w/2+(v.lane.idx===0?v.lane.road.sh[0]||0:0)-0.36):undefined;if(!q&&!v.conn&&v.lane&&v.d<OFF(v.lane)-0.05&&v.lane.agents.some(e=>e.o!==v&&e.o.kind!=='bike'&&Math.abs(e.u-v.u)<(v.L+(e.o.L||4))/2+1))v.bikeD=v.d;/* 車の横にいる間は、中央へ戻らない */return;}
    if(v.conn||v.kind!=='car'||!v.lane)return;const l=v.lane,n=l.endNode();
    // 自転車が横にいる間は、よけた位置を保つ（今までは、並んだ瞬間に車線の中央へ戻り始めて、横の自転車に重なることがあった）
    if(!v.lc)for(const e of l.agents)if(e.o.kind==='bike'&&Math.abs(e.u-v.u)<(v.L+e.o.L)/2+1.2){const w=e.o.d+(e.o.W+v.W)/2;const opp=l.road.nF&&l.road.nB&&l.idx===l.road.lanes(l.dir).length-1;{const cap=Math.max(0,l.w/2-v.W/2+(opp?-0.15:0.15));t.side=v.d>cap?Math.min(v.d,Math.max(cap,w+0.7)):clamp(w+0.7,0,cap);}if(v.d-w>0.12)t.beside=e.o;}
    if(!n||n.kind!=='x')return;const rest=l.len-v.u;if(rest>70)return;// 交差点の中で自転車と並ばないよう、追い越しきれないときは後ろにつく
    for(const e of l.agents){if(e.o.kind!=='bike'||e.u<=v.u)continue;const gap=e.u-v.u-(v.L+e.o.L)/2,dv=Math.max(0.3,Math.min(l.limit,v.v+1)-e.o.v),run=(gap+v.L+e.o.L+5)/dv*Math.max(v.v,2);if(gap>0.8&&gap<30&&run>rest-6){pushAcc(v,accI(v,v.v0||8,Math.max(gap,0.3),e.o.v),'BIKE',e.o);}break;}}
  // 自分の車が、車線をまたいで斜めに止まっている・ゆっくり動いているとき：車体の角まで見て、手前で止まる（今までは中心の位置だけを見ていた）
  function planMe(v){const p=PLAYER;if(!p||p.ghost||!STAGE.running||Math.abs(p.v)>2.5||!v.lane||v.conn||Math.abs(p.x-v.x)>40||Math.abs(p.z-v.z)>40)return;const D=Math.min(32,v.v*v.v/3.5+9),B={x:p.x,z:p.z,h:p.h,L:p.L,W:p.W};if(obbOverlap({x:v.x,z:v.z,h:v.h,L:v.L,W:v.W},B))return;
    for(let ds=0.5;ds<=D;ds+=0.75){const u=v.u+ds;if(u>v.lane.len)break;const q=v.lane.pos(u,v.d*Math.max(0,1-ds/8));if(obbOverlap({x:q.x,z:q.z,h:q.h,L:v.L,W:v.W+0.3},B)){const d=ds-1.4,t=v.tai;if(t.stop===undefined||d<t.stop){t.stop=d;t.why='PLAYER';t.by=p;t.stopS=undefined;}break;}}}
  // 自由走行の地図の端：自分の車は、向きを変えて反対の車線に置き直される。その場所へ、走ってくる車を入れない（今までは、置き直した所で走ってきた車とぶつかることがあった）
  function planEdge(){T.edge=null;const A=J.A,p=PLAYER;if(!p||!STAGE.running||STAGE.scoring||!A||!A.n||A.n.kind!=='portal'||A.dEdge>70||!A.road||!A.road.lanes(-A.dir)[0])return;const l=A.road.lanes(-A.dir)[0],u=l.uOf(A.dir>0?A.road.len-3:3);T.edge={l,u};
    for(const v of VEH){if(v.lane!==l||v.conn||skip(v)||!v.tai)continue;const d=u-8-v.u-v.L/2;if(d>-1&&d<60&&need(v.v,d)<4){const t=v.tai;if(t.stop===undefined||d<t.stop){t.stop=Math.max(d,0);t.why='PLAYER';t.by=p;}}}}
  // 続きの信号の2本目の停止線（sigLink）：今までの処理は「黄と右折の矢印の間は必ず通り抜ける」。赤になるまでに届かないと分かった車は、赤で急停止せず、早めにゆるく止まる
  function planLink(v){const l=v.lane;if(v.conn||!l||!l.road.def.sigLink)return;const n=l.endNode();if(!n||n.kind!=='x'||!n.signal)return;const g=SIGS.get(n.k);if(!g||g.dark||g.hold>0)return;const st=g.stateFor(l.entryLeg());if(st!=='Y'&&st!=='RA')return;const d=stopLineU(l)-v.u-v.L/2;if(d<=v.v*v.v/6.4+0.5)return;
    let r=g.cur[2]-g.t;for(let i=g.i+1;i<g.i+5;i++){const q=g.seq[i%g.seq.length];if(q[0]!==g.cur[0]||!/^(Y|RA|Y2)$/.test(q[1]))break;r+=q[2];}
    if(eta(d,v.v,Math.max(v.v0||10,4),1.2)<r-0.4)return;const t=S(v);if(t.stop===undefined||d<t.stop){t.stop=d;t.why='L152';t.by=null;}}
  function plan(){const w0=performance.now();T.tick++;T.t=STAGE.time;if(net!==NET.conns){net=NET.conns;ids.clear();Z.clear();PR.clear();}coop=new Map();if(T.tick%600===0)for(const[k,m]of keep)if(m.t<T.tick-600)keep.delete(k);
    for(const v of VEH){const t=S(v),p={stopS:t.stopS,why:t.why,by:t.by,go:t.go,pass:t.pass,aBy:t.aBy};const nt={prev:p,node:t.node,inT:t.inT,since:t.since,lcWait:t.lcWait,nearP:!!(t.near&&t.near.mode!==undefined),w:t.w,sty:t.sty,jam:t.jam<0?t.jam+1:t.jam,still:t.still,grant:t.grant>T.tick?t.grant:undefined};v.tai=nt;}
    snapshot();unlock();for(const v of VEH){if(skip(v))continue;planBike(v);if(v.tq)planNode(v.tq);planLane(v);planMe(v);planLink(v);}planEdge();
    for(const[b,w]of coop){const t=S(b),d=w.d-(b.L+w.v.L)/2;let a=accI(b,b.v0||10,Math.max(d-0.5,0.4),w.v.v);a=Math.max(a,-1.8);pushAcc(b,a,'YIELD',w.v);T.n.coop++;}
    for(const v of VEH){const t=v.tai;if(t.stop!==undefined){T.n.hold++;if(!t.since)t.since=T.tick;}else t.since=0;}T.ms=T.ms*0.98+(performance.now()-w0)*0.02;if(DBG&&T.tick%15===0)debug();}
  // 確認用の表示（?trafficAI=trial&aidebug=1 のときだけ）：近い8台の番号・状態・相手・止まる所まで・予測した到達（自分／相手の始め〜終わり）・待った秒数・最後に先へ出した理由
  const DBG=want==='trial'&&new URLSearchParams(location.search).get('aidebug')==='1';let box=null;
  function debug(){if(!box){box=document.createElement('pre');box.id='aiDebug';box.style.cssText='position:fixed;left:6px;top:96px;z-index:60;margin:0;padding:6px 8px;font:11px/1.45 monospace;color:#fff;background:rgba(0,0,0,.62);pointer-events:none;white-space:pre';document.body.appendChild(box);}const p=PLAYER;if(!p)return;
    const L=VEH.filter(v=>!v.hidden&&v.tai).map(v=>[Math.hypot(v.x-p.x,v.z-p.z),v]).sort((a,b)=>a[0]-b[0]).slice(0,8).map(([d,v])=>{const t=v.tai,e=t.eta;return`#${v.id} ${v.type} ${d.toFixed(0)}m ${(v.v*3.6).toFixed(0)}km/h ${reason(v)}${t.by?' →'+(t.by===p?'自車':'#'+t.by.id):''}${t.stop!==undefined?' 停'+t.stop.toFixed(1)+'m':''}${e?` 着${e[0].toFixed(1)}/${e[1].toFixed(1)}〜${e[2].toFixed(1)}s`:''}${t.w?' 待'+t.w.sec.toFixed(0)+'s':''}`;});const u=T.log[T.log.length-1];box.textContent=`新しい交通（試験）計算 ${T.tick}　${T.ms.toFixed(2)}ms\n`+L.join('\n')+(u?`\n最後の記録 ${u.k} #${u.id} ${u.x||''}`:'');}
  T.dev={ped:(X,from,kind)=>{X.lock=true;const q=spawnCrosser(X,from,kind);if(q){q.waitT=1;q.mode='xcross';}return q;},amb(l,u,v){const a=new Veh('car','amb');a.place(l,u);a.v=v;a.ambV=16;a.active=true;a.evt=true;a.noLC=true;VEH.push(a);AMB=a;return a;},ambOff(){if(AMB){AMB.active=false;AMB.remove();AMB=null;}}};// テスト用の配置だけで使う
  // ---- 反映 ----
  // 慎重・標準・機敏：車間・加減速のちがいだけ。交通の乱数を使わず、シードと車の並び順から決める。譲る・止まるの判断は全車同じ
  const STY=[[1.18,0.88],[1,1],[0.9,1.12]];function style(v){const t=S(v);if(t.sty===undefined){let h=((HZ.seed|0)*2654435761^((v.id-T.id0)*40503+7919))>>>0;h=Math.imul(h^h>>>15,2246822519)>>>0;h=(h^h>>>13)%100;t.sty=!T.style?1:h<28?0:h<76?1:2;}return STY[t.sty];}
  function idmI(v,v0,gap,vl,s0=2){const k=style(v),a=(v.kind==='bike'?1:v.type==='bus'||v.type==='big'?1.1:1.7)*k[1],b=2.6,H=(v.kind==='bike'?1:1.35)*k[0];if(v0<=0.01)v0=0.01;let x=a*(1-Math.pow(Math.max(v.v,0)/v0,4));if(x<-2.6)x=-2.6;if(gap<Infinity){const ss=s0+Math.max(0,v.v*H+v.v*(v.v-vl)/(2*Math.sqrt(a*b)));x-=a*Math.pow(ss/Math.max(gap,0.05),2);}
    // 止まる所が決まっているとき：必要な減速の1.2倍をこえて強く踏まない
    if(s0===0.4&&gap>0.3&&v.v>0.5)x=Math.max(x,-Math.max(1.2,need(v.v,gap-0.2)*1.2));return clamp(x,-8,a);}
  function accI(v,v0,gap,vl){const ai=idmI(v,v0,gap,vl);if(!(gap<Infinity)||gap<0.5)return ai;const vv=Math.max(v.v,0),ac=vl>=vv?0:-(vv-vl)*(vv-vl)/(2*gap);if(ai>=ac)return ai;return Math.max(-8,0.01*ai+0.99*(ac+2*Math.tanh((ai-ac)/2)));}
  function final(v,v0,gap,vl){if(v.tai.grant)return idmI(v,1.8,Math.max(0.05,(v.tai.free||0)-0.3),0,0.4);if(v.kind==='bike'&&gap<0.5&&vl>v.v+1)gap=Infinity;if(v.tai.beside&&gap<0.8){const l=leaderOnPath(v,120,v.tai.beside);gap=l.gap;vl=l.vl;}/* 横を追い越していく車は「前の車」にしない */let a=accI(v,v0,gap,vl);const t=v.tai;if(t.stop!==undefined){const s=idmI(v,v0,Math.max(t.stop,0.05),0,0.4);a=Math.min(a,t.stop<0.15&&v.v<0.6?-4:s);}if(t.acc!==undefined)a=Math.min(a,t.acc);return a;}
  // 置いた直後の車：前の車・車線の終わりまでの距離で止まれる速さにする（止まっている列のすぐ後ろに、走ったまま現れて重なっていた）
  function calm(v){if(v.hidden||v.conn||!v.lane||v.script)return;const l=leaderOnPath(v);if(l.obj)v.v=Math.min(v.v,Math.max(0,l.vl)+Math.sqrt(2*1.6*Math.max(0,l.gap-3-Math.max(0,l.vl))));if(!v.lane.conns.length&&!v.lane.next.length)v.v=Math.min(v.v,Math.sqrt(2*1.6*Math.max(0,v.lane.len-v.u-60)));}
  const deadEnd=(v)=>v.lane&&!v.conn&&!v.lane.conns.length&&!v.lane.next.length&&v.lane.endNode()&&v.lane.endNode().kind==='x'&&v.lane.len-v.u<75;// 行き先のない車線（この先で必ず移る車線）の終わり近く
  // ---- 待っている理由：正常な待ちと、動けない車を分ける ----
  const CLS={L152:'信号',L154:'一時停止',XW:'歩行者',L163:'歩行者',L174:'歩行者',XWALK:'歩行者',ONCOMING:'右折待ち',CROSS:'交差点の車',BIKE:'自転車を先に',AFTER:'交差点の車',PLAYER:'自分の車',EXIT:'出口の渋滞',MERGE:'合流',LANE:'車線の待ち',YIELD:'譲り',BUS:'バス停',L164:'緊急車両',L141:'進路の障害',L169:'進路の障害',L135:'車線の待ち'};
  function reason(v,dep=0){if(v===PLAYER)return'自分の車';const t=v.tai||{};if(t.why==='LANE'&&t.aBy&&t.aBy.v<0.1&&dep<12){const x=reason(t.aBy,dep+1);if(!bad(x))return'列＞'+x.replace(/^列＞/,'');}/* 入りたい車線の列が、赤信号などで止まっている */if((v.stopWhy==='L169'||v.stopWhy==='L141')&&v.sweptBy&&dep<12)return'列＞'+reason(v.sweptBy,dep+1).replace(/^列＞/,'');if(v.script)return'停車（場面・客）';if(t.stop!==undefined&&t.stop<3)return CLS[t.why]||t.why;const w=v.stopWhy;if(w==='L152'&&v.next&&v.next.conn&&v.lane){const n=v.lane.endNode(),g=n&&SIGS.get(n.k);if(g&&g.stateFor(v.lane.entryLeg())==='G')return crosswalkBusy(n,v.lane.entryLeg())?'歩行者':'出口の渋滞';return'信号';}if(w)return CLS[w]||w;const l=leader0(v);if(l.obj&&l.gap<9)return dep>14?'前の車（列）':'列＞'+reason(l.obj,dep+1).replace(/^列＞/,'');if(t.near===PLAYER&&t.near)return'自分の車';if(t.near)return t.near.mode!==undefined?'歩行者':t.near.m?'交差点の車':'進路の障害';if(t.aWhy&&t.acc<0.1)return CLS[t.aWhy]||t.aWhy;return'不明';}
  const leader0=leaderOnPath,bad=(r)=>/不明|進路の障害|車線の待ち|合流|交差点の車|譲り/.test(r);
  function after(v,dt){const t=S(v);if(v.v<0.1&&!v.hidden){const w=t.w||(t.w={t0:T.tick,sec:0,bad:0});w.sec+=dt;if(T.tick%15===v.id%15||!w.r){w.r=reason(v);}w.bad=bad(w.r)?w.bad+dt:0;if(w.bad>30&&!w.log){w.log=true;T.note('stall',v,t.by,w.r);}}else t.w=null;}
  T.note=(k,v,by,x)=>{T.log.push({tick:T.tick,t:+T.t.toFixed(2),k,id:v.id,by:by?by.id||'自車':null,x,xz:[+v.x.toFixed(1),+v.z.toFixed(1)]});if(T.log.length>400)T.log.shift();};
  Object.assign(T,{plan,final,idmI,accI,skip,reason,after,calm,deadEnd,laneOK,exitRoom,zone,waitS,at,eta,geo:{lc,wc},start(i){T.on=want==='trial'&&!RG.id&&(STAGES[i].id==='r2'||!!window.__taiTest);T.log=[];T.tick=0;T.n={hold:0,merge:0,coop:0,reroute:0,cycle:0};T.cur=null;T.edge=null;T.sp=null;for(const c of NET.conns)delete c.waitS;keep=new Map();coop=new Map();nodes=new Map();T.id0=VEH.length?Math.min(...VEH.map(v=>v.id)):0;for(const v of VEH){v.tai=null;v.tq=null;v.taiF=undefined;if(v.kind==='bike')v.bikeD=undefined;}
    if(T.on){rebuildLaneLists0();for(const v of VEH)if(!skip(v)){if(deadEnd(v)){const u=v.lane.len-78;if(u>5&&!v.lane.agents.some(e=>e.o!==v&&Math.abs(e.u-u)<12)){v.place(v.lane,u);rebuildLaneLists0();}}calm(v);}}
    // 判断が描画の速さで変わらないよう、試験の間だけ固定刻み（1/60秒）で進める。終わったら元の設定に戻す
    if(T.on&&CLK.mode!=='fixed'){T.clk=CLK.mode;CLK.set('fixed');}else if(!T.on&&T.clk){if(CLK.mode==='fixed')CLK.set(T.clk);T.clk=null;}}});
  return T;})();
const rebuildLaneLists0=rebuildLaneLists;
startStage=((f)=>function(i){f(i);TAI.start(i);})(startStage);
rebuildLaneLists=((f)=>function(){f();if(!TAI.on)return;
  // 車線変更の途中で、車体がまだ元の車線にかかっている車（今までは、横のずれが0.9mより小さいと元の車線から見えなかった）
  for(const v of VEH)if(!v.hidden&&!v.conn&&v.lane&&v.lc&&v.lc.from){const a=Math.abs(v.d);if(a>(v.L>7?0.2:0.3)&&a<=0.9){const l=v.lc.from;l.agents.push({o:v,u:l.uOf(v.lane.sOf(v.u))});l.agents.sort((x,y)=>x.u-y.u);}}
  TAI.plan();})(rebuildLaneLists);
idm=((f)=>function(v,v0,gap,vl,s0=2){return TAI.cur&&TAI.cur===v?TAI.idmI(v,v0,gap,vl,s0):f(v,v0,gap,vl,s0);})(idm);
accIDM=((f)=>function(v,v0,gap,vl){return TAI.cur&&TAI.cur===v?TAI.final(v,v0,gap,vl):f(v,v0,gap,vl);})(accIDM);
// 計画で決め直した理由（右折待ち・左後ろの自転車）は、今までの「決まった距離」の停止を使わない
SG=((f)=>function(cur,d,v,why){if(TAI.cur===v&&why==='L141'&&!v.conn&&v.lane){const n=v.lane.endNode();if(n&&n.kind==='x'){const e=stopLineU(v.lane)-v.u-v.L/2;if(e>-0.3&&e<d&&v.v*v.v/(2*Math.max(e,0.1))<3)d=e;}}/* 通る所がふさがっているときは、横断歩道の上ではなく停止線で待つ */if(TAI.cur===v&&why==='BUS'&&v.lc&&Math.abs(v.d)>0.4)return cur;/* 車線をまたいだままバス停に止まらない */return TAI.cur===v&&((v.tai.grant&&(why==='L169'||why==='L141'))||why==='L172'||why==='L140'||why==='L168'||(why==='L156'&&!(PLAYER&&PLAYER.loc&&PLAYER.loc.kind==='node'&&v.lane&&PLAYER.loc.node===v.lane.endNode())))?cur:f(cur,d,v,why);})(SG);
blockedBeyond=((f)=>function(c,v){return TAI.cur&&TAI.cur===v?!!(v.tai.why==='EXIT'):f(c,v);})(blockedBeyond);
// 順番を決めた相手（横切る車）は「目の前の障害物」としては数えない。止まる位置は計画が決める
nearHazards=((f)=>function(v){if(TAI.cur!==v)return f(v);const k=v.tai.known,h=[];if(k)for(const o of k)if(!o.hidden){o.hidden=true;h.push(o);}try{const r=f(v);v.tai.near=r.gap<5?r.obj||{label:'?'}:null;return r;}finally{for(const o of h)o.hidden=false;}})(nearHazards);
// 左折車が先に行かせてくれた自転車は、車の左の空いた所を通る
leaderOnPath=((f)=>function(v,maxD=120,skip=null,lat=false){return f(v,maxD,skip,lat||(TAI.cur===v&&v.kind==='bike'&&v.bikeD!==undefined));})(leaderOnPath);
updateVeh=((f)=>function(v,dt){if(!TAI.on||TAI.skip(v)||!v.tai){f(v,dt);return;}const c0=v.conn,d0=v.d,dc0=v.dc;TAI.cur=v;if(v.tai.side!==undefined)v.dGoal=v.tai.side;v.stuckT=-1e9;/* 待っている車を別の所へ移さない */try{f(v,dt);}finally{TAI.cur=null;}
  // 自転車：交差点に入っても、左端の位置を保つ（今までは、入った瞬間に車線の中央へ1m以上ずれていた）
  if(v.kind==='bike'&&!v.hidden){if(v.conn){if(!c0)v.tbd=d0;const c=v.conn,k=clamp(v.cu/c.len,0,1),e=-(c.next.w/2-0.55);v.dc=(v.tbd===undefined?e:v.tbd)*(1-k)+e*k;v.pose();}else if(!c0)v.tbd=undefined;}
  // 車：よけていた横位置も、交差点に入った瞬間に0へ飛ばさず、少しずつ戻す（横に自転車がいる間は戻さない）
  else if(v.kind==='car'&&v.conn&&!v.hidden){if(!c0&&Math.abs(d0)>0.05){v.dc=d0;v.pose();}else if(c0===v.conn&&dc0&&v.conn.agents.some(e=>e.o.kind==='bike'&&Math.abs(e.u-v.cu)<(v.L+e.o.L)/2+1.5||0)){v.dc=dc0;v.pose();}}
  TAI.after(v,dt);})(updateVeh);
recycleNear=((f)=>function(v){if(!TAI.on||v.evt)return f(v);if(v.v<2)return false;/* 待っている車は、遠くにいても入れ替えない */
  // 置く所：後ろから来る車が、おだやかに止まれるだけの間がある所だけ（今までは、走ってくる車のすぐ前に現れることがあった）
  const b={lane:v.lane,u:v.u,v:v.v,next:v.next,plan:v.planTurn};for(let i=0;i<6;i++){if(!f(v))break;v.tai=null;v.taiF=TAI.tick;v.stuckT=0;if(TAI.deadEnd(v))continue;TAI.calm(v);calmStart(v);const e=laneGapAt(v.lane,v.u,v).fol;if(e){const w=e.vv!==undefined?e.vv:e.o.v,g=v.u-e.u-(v.L+(e.o.L||4))/2;if(g<6+w+Math.max(0,w*w-v.v*v.v)/3)continue;}return true;}
  v.place(b.lane,b.u);v.v=b.v;v.next=b.next;v.planTurn=b.plan;v.tai=null;return false;})(recycleNear);
tryLaneChange=((f)=>function(v,side,mand){return TAI.cur===v&&!TAI.laneOK(v,side)?false:f(v,side,mand);})(tryLaneChange);
// 追い越し・よけるとき、交差点の近くや大型車では、中央線をこえない（並んだまま止まって、対向車と重なることがあった）
oncomingNear=((f)=>function(v,d){return TAI.cur===v&&v.lane&&!v.conn&&(v.L>7||v.lane.len-v.u<50)?true:f(v,d);})(oncomingNear);
// 地図の端で自分の車が向きを変える所へは、新しい車を入れない
spawnLanes=((f)=>()=>{const L=f();return TAI.on?L.filter(l=>!(TAI.edge&&l===TAI.edge.l)&&!(TAI.sp&&TAI.sp.tick===TAI.tick&&TAI.sp.l===l)):L;})(spawnLanes);
// 同じ計算の中で、2台を同じ入口に置かない（今までは、重なって現れることがあった）
respawn=((f)=>function(v){f(v);if(TAI.on&&v.lane&&!v.hidden){TAI.sp={tick:TAI.tick,l:v.lane};v.tai=null;}})(respawn);
// お手本の自動運転も、試験の間は、右折を「対向車の通り道の手前」で待つ（今までの位置では、直進車と向かい合って動けなくなる）
rightWaitS=((f)=>function(c){if(!TAI.on)return f(c);const w=TAI.waitS(c,4.5,1.8);if(w===undefined)return f(c);return w===null?0.6:Math.min(w,f(c));})(rightWaitS);
// 止まっている車をよけて渡る歩行者：よけ始めた後、毎回1.2秒ずつ止まり直さない（今までは、横断歩道にかかって止まった車の前で、ほとんど進めなくなっていた）
updatePeds=((f)=>function(dt){if(!TAI.on){f(dt);return;}const L=[];for(const p of PEDS)if(p.mode==='xcross'&&p.blockT>1.2){p.bkM=T3+3;L.push(p);}T3+=dt;f(dt);for(const p of L)if(p.mode==='xcross'&&p.blockT===0&&p.bkM>T3)p.blockT=1.25;})(updatePeds);
let T3=0;
// 車線変更は、前へ進んだぶんだけ横へ動く（今までは、止まったままでも横へすべり、長い車は大きく斜めになって隣の車に重なることがあった）
updateLaneChange=((f)=>function(v,dt){if(TAI.cur!==v||!v.lc){f(v,dt);return;}const big=v.L>7,k=v.v<0.15?0:Math.min(1,v.v/(big?6:4)),m=big?0.16:0.33;f(v,dt*k);if(v.lc)v.lc.dh=k?clamp(v.lc.dh||0,-m,m):v.lc.dk||0;if(v.lc)v.lc.dk=v.lc.dh;})(updateLaneChange);
