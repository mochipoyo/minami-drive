// ===== src/real/91c_road.js : 道路の細部（縁石の切り下げ・点字ブロック・矢印・誘導線・黄色の線） =====
// 走行の判定（車線・区画線の種類・歩道の範囲）は NET のまま。黄色の線だけは、判定（lineTo）と表示の両方を同じ値（r.sepYellow）から決める
const REAL_YEL=0xd98a1c;// 道路標示の黄（マンセル 5.5YR6.5/12 に近い値）
const RAMP={flat:0.02,run:1.45,flare:1.1};// 横断歩道の縁石：段差 2cm、歩道側へのすりつけ
// 信号のある交差点の手前 30m は進路変更禁止（黄色）とする（120m 以上の区間）。実際の規制は未確認（推定）
function realRoadRules(){const q=sjRoadAt('東通り',-492,50),short=q&&q.road;for(const r of NET.roads){if(r.type!=='ART')continue;const sg=(n)=>n&&n.kind==='x'&&n.signal;if(!sg(r.startNode)&&!sg(r.endNode))continue;if(r.len<120||r===short)continue;/* 短い区間と、次の右折のための車線変更が必要な区間（中央通り→ふれあい通り）は、車線を選ぶ余地がなくなるので白の実線のまま */if(r.lanesF.length>1||r.lanesB.length>1)r.sepYellow=30;
    for(const p of r.patches)if(p.kind==='turnR')p.lineType=(s,d)=>{const e=d>0?r.len-s:s;return e<30?'yellow':'dash';};}}
MAPS.real.after=function(){REAL.trees.length=REAL.shrubs.length=REAL.lamps.length=0;for(const r of NET.roads)townFeatS(r);realRoadRules();};
// 区画線：右折レーンの境目の手前 30m も黄色にする（判定と同じ範囲）
function lineST(B,r,s0,s1,tFn,w,color,dash,dy=0.025){if(s1<=s0)return;if(color===COL.yellow)color=REAL_YEL;
  if(!dash&&r.sepYellow&&color===COL.white)for(const p of r.patches){if(p.kind!=='turnR')continue;const m=(s0+s1)/2,bd=p.base.tC+p.dir*p.base.w/2;if(Math.abs(tFn(m)-bd)<0.06&&(p.dir>0?s0>=p.s1-31:s1<=p.s0+31)){color=REAL_YEL;break;}}
  const col=C(color);const seg=(a,b)=>roadStripST(B,'mark',r,a,b,(s)=>tFn(s)-w/2,(s)=>tFn(s)+w/2,col,dy,0,2);
  if(!dash){seg(s0,s1);return;}const[on,off]=dash;const per=on+off;for(let a=s0;a<s1;a+=per){const x1=Math.min(s1,a+on);if(x1-a>0.3)seg(a,x1);}}
// 横断歩道のところの縁石の下がり具合（0：そのまま、1：下げきる）
function rampF(r,s){let f=0;const sm=(a,b,x)=>{x=clamp((x-a)/(b-a),0,1);return x*x*(3-2*x);};
  const one=(d,n,leg)=>{if(n&&n.kind==='x'&&n.xwalk[leg]){const a=0.8,b=0.8+n.xwW;f=Math.max(f,sm(0,a,d)*(1-sm(b,b+RAMP.flare,d)));}};one(s,r.startNode,r.startLeg);one(r.len-s,r.endNode,r.endLeg);return f;}
const rampY=(f,d)=>0.15-(0.15-RAMP.flat)*f*(1-clamp((d-0.17)/RAMP.run,0,1));
// 両端は細かく、途中は粗く区切る
function sSteps(r,step){const a=[];const e=Math.min(8,r.len/2);for(let s=0;s<e;s+=0.45)a.push(s);const n=Math.max(1,Math.ceil((r.len-2*e)/step));for(let i=0;i<n;i++)a.push(e+(r.len-2*e)*i/n);for(let s=r.len-e;s<r.len;s+=0.45)a.push(s);a.push(r.len);return a.filter((s,i)=>i===0||s-a[i-1]>1e-3);}
function stripV(B,key,r,S,tA,tB,yA,yB,uv,col=0xffffff){const pts=(t,y)=>S.map(s=>{const P=r.at(s),q=t(s);return{x:P.x+P.rx*q,y:P.y+y(s),z:P.z+P.rz*q};});B.strip(key,pts(tA,yA),pts(tB,yB),col,uv);}
function buildRoadMesh(B,r){const step=2.5;const sh0=r.sh[0],sh1=r.sh[1];
  const fLo=(s)=>r._edges(1,s).outer-sh0,fHi=(s)=>r._edges(1,s).inner+sh1,bLo=(s)=>r._edges(-1,s).inner-sh1,bHi=(s)=>r._edges(-1,s).outer+sh0;
  const medPaint=['none','line','yellow','zebra'].includes(r.med.kind);const wF=r.nF*r.w;
  // 頂点色：r,g＝左右の車線群の始まり（m/8）、b＝境目（m/64）→ 描画側で轍（わだち）を付ける
  if(r.nF&&r.nB&&medPaint){const mid=sh0+wF+r.med.w;roadStripST(B,'road',r,0,r.len,fLo,bHi,_rc(sh0/8,mid/8,(sh0+wF+r.med.w/2)/64),0,8,step);}
  else{if(r.nF)roadStripST(B,'road',r,0,r.len,fLo,fHi,_rc(sh0/8,sh0/8,1),0,8,step);if(r.nB)roadStripST(B,'road',r,0,r.len,bLo,bHi,_rc(sh1/8,sh1/8,1),0,8,step);
    for(const p of r.patches)if(p.kind==='turnR')roadStripST(B,'road',r,p.s0,p.s1,(s)=>Math.min(fHi(s),bLo(s)),(s)=>Math.max(fHi(s),bLo(s)),_rc(0,0,1),0.002,8,step);}
  if(r.nF&&r.nB&&!medPaint)realMedian(B,r,fHi,bLo,step);
  const S=sSteps(r,step);
  for(const side of[-1,1]){const w=r.walk[side<0?0:1];if(!w)continue;const edge=side<0?fLo:(r.nB?bHi:(s)=>r._edges(1,s).inner+sh1);const o=(d)=>(s)=>edge(s)+side*d;const Y=(d)=>(s)=>rampY(rampF(r,s),d);
    const strip=(key,a,b,ya,yb,uv)=>side<0?stripV(B,key,r,S,o(b),o(a),yb,ya,uv):stripV(B,key,r,S,o(a),o(b),ya,yb,uv);
    strip('gutter',-0.5,-0.42,()=>0.002,()=>0.004,1);strip('gutter',-0.42,0,()=>0.004,()=>0.004,1);// 街渠（コンクリートのL形側溝）
    strip('curb',0,0.17,Y(0),Y(0.17),1);const e=Math.min(w,0.17+RAMP.run);strip('walk',0.17,e,Y(0.17),()=>0.15,2.4);if(w>e)strip('walk',e,w,()=>0.15,()=>0.15,2.4);
    const base=S.map(s=>{const P=r.at(s),t=o(0)(s);return{x:P.x+P.rx*t,y:P.y,z:P.z+P.rz*t,h:Y(0)(s)};});let acc=0;for(let i=0;i<base.length-1;i++){const a=base[i],b=base[i+1],L=Math.hypot(b.x-a.x,b.z-a.z);const A={x:a.x,y:a.y+a.h,z:a.z},D={x:b.x,y:b.y+b.h,z:b.z};if(side<0)B.quad4('curb',a,b,D,A,0xffffff,[[0,acc],[0,acc+L],[1,acc+L],[1,acc]]);else B.quad4('curb',b,a,A,D,0xffffff,[[0,acc+L],[0,acc],[1,acc],[1,acc+L]]);acc+=L;}
    if(w>=3.5)realTactile(B,r,side,w,o);}
  buildRoadMarks(B,r,step);}
// 点字ブロック：歩道に沿った誘導（線状）と、横断歩道の手前の注意喚起（点状）。敷設の有無と位置は未確認（推定）
function realTactile(B,r,side,w,o){const c=w*0.52,H=0.15,ends=[];if(r.startNode&&r.startNode.kind==='x'&&r.startNode.xwalk[r.startLeg])ends.push([0.8+r.startNode.xwW/2,r.startNode.xwW]);if(r.endNode&&r.endNode.kind==='x'&&r.endNode.xwalk[r.endLeg])ends.push([r.len-0.8-r.endNode.xwW/2,r.endNode.xwW]);
  const q=(key,s0,s1,d0,d1,rot)=>{const f0=rampF(r,s0),f1=rampF(r,s1);const p=(s,f,d)=>{const P=r.pt(s,o(d)(s));return{x:P.x,y:P.y+rampY(f,d)+0.004,z:P.z};};const A=p(s0,f0,d0),Bq=p(s0,f0,d1),D=p(s1,f1,d1),E=p(s1,f1,d0);const l=(s1-s0)/0.3,m=(d1-d0)/0.3;const uv=rot?[[0,0],[0,m],[l,m],[l,0]]:[[0,0],[m,0],[m,l],[0,l]];if(side>0)B.quad4(key,A,Bq,D,E,0xffffff,uv);else B.quad4(key,Bq,A,E,D,0xffffff,[uv[1],uv[0],uv[3],uv[2]]);};
  const cut=ends.map(e=>[e[0]-0.3,e[0]+0.3]).sort((a,b)=>a[0]-b[0]);let a=0.3;for(const[x,y]of[...cut,[r.len-0.3,r.len]]){for(let s=a;s<x-0.05;s+=6)q('tactile',s,Math.min(x,s+6),c-0.15,c+0.15,0);a=y;}
  for(const[m,xw]of ends){q('tactileW',m-0.3,m+0.3,c-0.3,c+0.3,0);for(let d=1.1;d<c-0.31;d+=0.6)q('tactile',m-0.15,m+0.15,d,Math.min(c-0.3,d+0.6),1);const h=Math.min(xw/2-0.35,1.8);for(let s=m-h;s<m+h-0.01;s+=0.6)q('tactileW',s,Math.min(m+h,s+0.6),0.47,1.07,0);}}
// 中央分離帯：縁石＋植え込み、交差点側の先端に視線誘導標（ゴムのポール）
function realMedian(B,r,fHi,bLo,step){if(r.med.kind!=='planter'){buildMedian(B,r,fHi,bLo,step);return;}
  const open=r.patches.filter(p=>p.kind==='turnR').map(p=>[p.s0,p.s1]).sort((a,b)=>a[0]-b[0]);const runs=[];let cur=0;for(const[a,b]of open){if(a>cur+1)runs.push([cur,a]);cur=Math.max(cur,b);}if(cur<r.len-1)runs.push([cur,r.len]);const r3=rng(r.len*97|0);
  for(const[a,b]of runs){const lo=fHi,hi=bLo,H=0.18;roadStripST(B,'curb',r,a,b,lo,(s)=>lo(s)+0.17,0xffffff,H,1,step);roadStripST(B,'curb',r,a,b,(s)=>hi(s)-0.17,hi,0xffffff,H,1,step);
    B.wall('curb',roadEdgePts(r,a,b,lo,0,step),H,0xffffff,-1,1);B.wall('curb',roadEdgePts(r,a,b,hi,0,step),H,0xffffff,1,1);for(const s of[a,b]){const P=r.pt(s,lo(s)),Q=r.pt(s,hi(s));B.wall('curb',[P,Q],H,0xffffff,s===a?1:-1,1);}
    const w=hi((a+b)/2)-lo((a+b)/2);const pa=a+Math.min(3,(b-a)*0.2),pb=b-Math.min(3,(b-a)*0.2);roadStripST(B,'walk',r,a,pa,(s)=>lo(s)+0.17,(s)=>hi(s)-0.17,0xffffff,H,2.4,step);roadStripST(B,'walk',r,pb,b,(s)=>lo(s)+0.17,(s)=>hi(s)-0.17,0xffffff,H,2.4,step);roadStripST(B,'soil',r,pa,pb,(s)=>lo(s)+0.17,(s)=>hi(s)-0.17,0xffffff,H-0.02,2,step);
    if(w>1){const rows=Math.min(5,Math.max(1,Math.round((w-0.7)/0.95)));for(let s=pa+0.5;s<pb-0.4;s+=0.95)for(let k=0;k<rows;k++){const t=lo(s)+w*(k+0.5)/rows;const P=r.pt(s+(r3()-0.5)*0.2,t+(r3()-0.5)*0.12);REAL.shrubs.push([P.x,H-0.03,P.z,0.52+r3()*0.16]);}
      if(w>4)for(let s=pa+9;s<pb-9;s+=13){const P=r.pt(s,(lo(s)+hi(s))/2);REAL.trees.push([P.x,H,P.z,0.85+r3()*0.3,0]);}}
    for(const[s,n]of[[a,r.startNode],[b,r.endNode]]){for(let i=0;i<2;i++){const P=r.pt(s===a?a+0.45+i*1.1:b-0.45-i*1.1,(lo(s)+hi(s))/2);B.cyl('metal',P.x,H+0.4,P.z,0.04,0.8,0xd9561f,8);for(const y of[0.5,0.66])B.cyl('metal',P.x,H+y,P.z,0.043,0.07,0xf2f2ee,8);}}}}
// 進行方向別通行区分の矢印：全長 5m。矢羽は、低い視点から見て正しく見えるように縦に長い（細部の寸法は近似）
function arrowMark(B,r,s,t,dir,set){const P=r.pt(s,t);const h=dir>0?P.h:wrapA(P.h+Math.PI);const f=fwd(h),rt=rightV(h);const col=C(COL.white);const at=(u,v)=>({x:P.x+f.x*u+rt.x*v,y:P.y+0.028,z:P.z+f.z*u+rt.z*v});
  const tri=(a,b,c)=>{const cr=(b.x-a.x)*(c.z-a.z)-(b.z-a.z)*(c.x-a.x);if(cr<0)B.tri('mark',a,b,c,col);else B.tri('mark',a,c,b,col);},quad=(a,b,c,d)=>{tri(a,b,c);tri(a,c,d);};const w=0.09,S=set.includes('S');
  const turn=[set.includes('L')?-1:0,set.includes('R')?1:0].filter(Boolean);const uB=S?-0.55:0.55;// 枝分かれの位置
  quad(at(-2.5,-w),at(-2.5,w),at(S?0.75:uB+0.32,w),at(S?0.75:uB+0.32,-w));
  if(S){tri(at(2.5,0),at(0.62,-0.42),at(0.75,0));tri(at(2.5,0),at(0.75,0),at(0.62,0.42));}
  for(const q of turn){quad(at(uB-0.18,q*w),at(uB+0.32,q*w),at(uB+0.62,q*0.44),at(uB+0.12,q*0.44));tri(at(uB+0.72,q*1.08),at(uB-0.62,q*0.36),at(uB+1.42,q*0.36));}}
// 最高速度の路面標示は黄色（標識令 別表第六 105）。既存の地図の表示（白）には手を付けない
for(const v of[40,50])sgDef('m'+v,(x,S)=>{x.clearRect(0,0,S,S);txt(x,String(v),S/2,S/2,S*0.9,'#e39322',FONT_NUM,'center','bold');});
// 交差点の中の右折の誘導線（白の破線 2m・間隔 2m、幅 15cm）：右折レーンの走行経路（NET.conns）の両側
function realGuideLines(B){for(const c of NET.conns){if(c.turn!=='R'||!c.node.signal||!c.from||c.from.kind!=='turnR')continue;const n=c.node,w=0.15;
    const inX=(q)=>{for(const L in n.legs){const e=n.legs[L],r=e.road,P=r.at(e.end==='end'?r.len:0),h=e.end==='end'?P.h+Math.PI:P.h,f=fwd(h);if((q.x-P.x)*f.x+(q.z-P.z)*f.z>-0.6)return true;}return false;};
    for(const o of[-1.62,1.62])for(let s=1;s<c.len-2.5;s+=4){const mid=connAt(c,s+1);if(inX(mid))continue;const L=[],Rr=[];for(let k=0;k<=4;k++){const P=connAt(c,s+k*0.5),t=rightV(P.h);L.push({x:P.x+t.x*(o-w/2),y:P.y+0.027,z:P.z+t.z*(o-w/2)});Rr.push({x:P.x+t.x*(o+w/2),y:P.y+0.027,z:P.z+t.z*(o+w/2)});}B.strip('mark',L,Rr,0xffffff);}}}
// 出入口（地図の端）では区画線を点線で描いているので、判定も点線にそろえる
{const f=Lane.prototype.lineTo;Lane.prototype.lineTo=function(side,s){const v=f.call(this,side,s);if(v!=='yellow'||!this.road.sepYellow)return v;const n=this.endNode();return n&&n.kind==='x'?v:'dash';};}
// お手本の自動運転：遅い速度でも、車線を移り終わる前に黄色の線にかからないよう、合図3秒＋移動の間に進む距離の先まで見てから移る
// また、次の交差点で右折するために右端の車線へ移ったあと、「左側の車線を走る」ために左へ戻らないようにする
tryLaneChange=((f)=>function(v,side,mand){if(v.decideOnly&&v.lane){if(side<0&&((v.planTurn&&v.planTurn.road===v.lane.road&&v.planTurn.turn==='R')||(v.next&&v.next.turn==='R')))return false;const l=v.lane,s=l.sOf(v.u);for(let ds=0;ds<=Math.max(24,v.v*6);ds+=6){const q=s+ds*l.dir;if(q<0||q>l.road.len)break;if(l.lineTo(side,q)==='yellow')return false;}}return f(v,side,mand);})(tryLaneChange);
// 進行方向の矢印は、実際に曲がれる方向だけにする（地図でつながっていない方向の矢印を描かない）
defaultArrows=((f)=>function(l,ls){const d=f(l,ls);if(!d||!l.conns||!l.conns.length)return d;const t=new Set(ls.flatMap(x=>(x.conns||[]).map(c=>c.turn)));const v=[...d].filter(c=>t.has(c)).join('');return v||(t.has('S')?'S':null);})(defaultArrows);
