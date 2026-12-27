// ===== src/real/91_map.js : 西新宿 REAL の試験区間（地図・コース） =====
// 試験区間：北通り → 東通り → ふれあい通り（約600m、信号のある交差点3か所。どれも OpenStreetMap で同じ節点を共有する＝実在の平面交差）。
// 既存の t5 の最後の右折（ふれあい通り → 議事堂通り）は使わない：OpenStreetMap では議事堂通りが橋（layer=2）で、
// ふれあい通り・中央通りとは節点を共有しない立体交差。既存の地図は変換のときに平面交差としてつないでいる（docs/real/01_現状分析.md）。
const REAL_ZONE={x0:-735,x1:-335,z0:-335,z1:235};
const REAL_OVER='議事堂通り';// 橋として見た目だけ作る道路
// 変換済みの地図から区間のまわりだけを取り出す（元のデータは変えない）
function realNet(D){const Z=REAL_ZONE;const inZ=(n)=>n&&n.x>Z.x0&&n.x<Z.x1&&n.z>Z.z0&&n.z<Z.z1;const by={};for(const n of D.nodes)by[n.id]=n;
  const roads=[],used=new Set(),deck=[];const hitsBld=(r)=>{const p=r.path,W=r.w*(r.nF+r.nB)/2+0.6;for(let i=0;i<p.length-1;i++){const dx=p[i+1][0]-p[i][0],dz=p[i+1][1]-p[i][1],L=Math.hypot(dx,dz)||1;for(let s=0;s<=L;s+=1.5)for(const o of[-W,0,W]){const x=p[i][0]+dx*s/L-dz/L*o,z=p[i][1]+dz*s/L+dx/L*o;if(D.buildings.some(b=>Math.abs(b.p[0][0]-x)<60&&Math.abs(b.p[0][1]-z)<60&&polyHas(b.p,x,z)))return true;}}
    // 急な折れ曲がり（60度以上）は、丸めて走れる形にすると内側の建物に食い込む
    for(let i=1;i<p.length-1;i++){const a=Math.atan2(p[i][0]-p[i-1][0],p[i][1]-p[i-1][1]),b=Math.atan2(p[i+1][0]-p[i][0],p[i+1][1]-p[i][1]);if(Math.abs(wrapA(b-a))>Math.PI/3)return true;}return false;};
  const over=new Set(D.roads.filter(r=>r.name===REAL_OVER).flatMap(r=>[r.from,r.to]).filter(Boolean));
  // 議事堂通りとの立体交差の節点（ほかの道路が ふれあい通り・中央通り）
  const sep=new Set([...over].filter(id=>{const o=D.roads.filter(r=>(r.from===id||r.to===id)&&r.name!==REAL_OVER).map(r=>r.name);return o.some(n=>n==='ふれあい通り'||n==='中央通り');}));
  for(const r0 of D.roads){const a=by[r0.from],b=by[r0.to];if(!inZ(a)&&!inZ(b))continue;
    if(r0.name===REAL_OVER&&(sep.has(r0.from)||sep.has(r0.to))){deck.push(r0);continue;}
    const r=Object.assign({},r0);
    // 区間の外・立体交差の節点では、道路を行き止まりではなく「地図の出入口」にする
    if(r.from&&(!inZ(a)||sep.has(r.from))){delete r.from;delete r.leg0;delete r.cut0;r.portal0=true;}
    if(r.to&&(!inZ(b)||sep.has(r.to))){delete r.to;delete r.leg1;delete r.cut1;r.portal1=true;}
    if(!r.from&&!r.to)continue;
    // 名前のない細い道で、幅を付けると建物の外形に食い込むものは入れない（実際の幅が分からないため）
    if(!r.name&&r.type==='COL'&&hitsBld(r))continue;
    // 立体交差の向こう側（区間の西の外）に続く道路は、手前側だけ残す
    if(sep.has(r0.from)&&sep.has(r0.to))continue;
    roads.push(r);if(r.from)used.add(r.from);if(r.to)used.add(r.to);}
  // 脚が1本だけ残った交差点は出入口にする
  const cnt={};for(const r of roads){if(r.from)cnt[r.from]=(cnt[r.from]||0)+1;if(r.to)cnt[r.to]=(cnt[r.to]||0)+1;}
  const out=roads.filter(r=>{if(r.from&&cnt[r.from]<2){delete r.from;delete r.leg0;delete r.cut0;r.portal0=true;}if(r.to&&cnt[r.to]<2){delete r.to;delete r.leg1;delete r.cut1;r.portal1=true;}return r.from||r.to;});
  const ids=new Set(out.flatMap(r=>[r.from,r.to]).filter(Boolean));REAL.deck=deck.map(r=>({path:r.path,nF:r.nF,nB:r.nB,w:r.w}));
  return{nodes:D.nodes.filter(n=>ids.has(n.id)),roads:out};}
const REAL_CREDITS='地図データ：© OpenStreetMap contributors（ODbL）／「3D都市モデル（Project PLATEAU）新宿区（2025年度）」（国土交通省・新宿区）を加工して作成';
MAPS.real=Object.assign({},MAPS.shinjuku,{id:'real',name:'西新宿 REAL',bounds:[REAL_ZONE.x0,REAL_ZONE.z0,REAL_ZONE.x1,REAL_ZONE.z1],pedCap:220,recycle:true,recycleR:300,
  ensure:()=>true,
  def(){const full=SHINJUKU.data;const N=realNet(full);SHINJUKU.data=Object.assign({},full,N);try{return shinjukuDef();}finally{SHINJUKU.data=full;}},
  traffic:{n:16,bikes:2,peds:70,mix:{kei:2,compact:3,sedan:3,van:1.5,suv:1.5,truck:0.8,taxi:4,bus:1.0,big:0.3,moto:0.5}},
  build(B,wires){realSegs();buildSignMeshes(B);buildStreetLights(B,{filter:r=>r.type!=='RES'});buildGuardPipes(B,{filter:r=>r.type==='ART'});buildStreetTrees(B,{filter:r=>r.type!=='RES',step:11});realPlaza(B);realRoadDetail(B);realGuideLines(B);realStreet(B,wires);realClearView();},
  skyline(){}});
// ---- 形の差し替え：同じ位置・寸法の考え方のまま、細かい形にする（当たり判定・道路網は変えない） ----
function tree(B,x,z,s=1,y0=0){REAL.trees.push([x,y0,z,s]);}
function shrub(B,x,y,z,s=1){REAL.shrubs.push([x,y,z,s]);}
const _rc=(r,g,b)=>({r,g,b});
// 道路1本の形（buildRoadMesh）・区画線・点字ブロックは 91c_road.js
function buildNodePolyMesh(B,n){const y=n.y||0;B.poly('road',n.poly,y,_rc(0,0,0),8);
  for(const c of n.corners){B.poly('walk',c.pts,y+0.15,0xffffff,2.4);const pts=c.curb.map(q=>({x:q.x,y,z:q.z}));const a=pts[0],b=pts[pts.length-1];const cr=(b.x-a.x)*(n.z-a.z)-(b.z-a.z)*(n.x-a.x);B.wall('curb',pts,0.15,0xffffff,cr>0?1:-1,1);
    // 縁石の天端と街渠（内側・外側へずらした帯）
    const off=(d)=>pts.map((p,i)=>{const p0=pts[Math.max(0,i-1)],p1=pts[Math.min(pts.length-1,i+1)];const l=Math.hypot(p1.x-p0.x,p1.z-p0.z)||1;let nx=-(p1.z-p0.z)/l,nz=(p1.x-p0.x)/l;if((n.x-p.x)*nx+(n.z-p.z)*nz<0){nx=-nx;nz=-nz;}return{x:p.x+nx*d,z:p.z+nz*d};});
    const band=(d0,d1,key,yy)=>{const A=off(d0).map(p=>({x:p.x,y:y+yy,z:p.z})),C2=off(d1).map(p=>({x:p.x,y:y+yy,z:p.z}));const s=((A[1].x-A[0].x)*(C2[0].z-A[0].z)-(A[1].z-A[0].z)*(C2[0].x-A[0].x))>0;B.strip(key,s?A:C2,s?C2:A,0xffffff,1);};
    if(pts.length>2){band(0,-0.17,'curb',0.153);band(0.42,0,'gutter',0.004);}}}
// ガードパイプ：支柱と2段のパイプ
function buildGuardPipes(B,opt={}){const col=0xd9d6cc;for(const r of NET.roads){if(!(r.walk[0]||r.walk[1])||(opt.filter&&!opt.filter(r)))continue;
    for(const side of[-1,1]){if(!r.walk[side<0?0:1])continue;const s0=r.startNode&&r.startNode.kind==='x'?(r.startNode.xwalk[r.startLeg]?7:3):3,s1=r.len-(r.endNode&&r.endNode.kind==='x'?(r.endNode.xwalk[r.endLeg]?7:3):3);if(s1-s0<6)continue;
      const tAt=(s)=>{const[lo,hi]=r.tRange(s);return side<0?lo-0.32:hi+0.32;};const n=Math.max(1,Math.round((s1-s0)/3));let prev=null;
      // 3スパンごとに切れ目（歩道への出入り）
      for(let i=0;i<=n;i++){const s=s0+(s1-s0)*i/n;const P=r.pt(s,tAt(s));B.cyl('metal',P.x,P.y+0.15+0.42,P.z,0.045,0.84,col,6);B.cyl('metal',P.x,P.y+0.15+0.85,P.z,0.049,0.03,col,6);
        if(prev&&i%9!==0)for(const yy of[0.42,0.78])pipeBar(B,'metal',prev,P,yy+0.15,0.024,col);prev=P;}}}}
function pipeBar(B,key,a,b,y,rad,col){const A=new V3(a.x,a.y+y,a.z),D=new V3(b.x-a.x,b.y-a.y,b.z-a.z);const L=D.length();if(L<0.01)return;const q=new THREE.Quaternion().setFromUnitVectors(new V3(0,1,0),D.clone().normalize());
  B.addGeo(key,GEO.cyl6,new THREE.Matrix4().compose(A.addScaledVector(D,0.5),q,new V3(rad,L,rad)),col);}
// 街路灯：先の細い柱と曲がった腕、薄い LED 灯具
function buildStreetLights(B,opt={}){const col=0x6f757a;const cone=new THREE.CylinderGeometry(0.055,0.1,1,10);
  for(const r of NET.roads){if(r.type==='RES'||r.type==='LOT'||(opt.filter&&!opt.filter(r)))continue;
    for(const side of[-1,1])for(let s=12+(side>0?16:0);s<r.len-8;s+=32){const[lo,hi]=r.tRange(s);const walk=r.walk[side>0?1:0];const tp=side>0?hi+(walk?0.62:0.4):lo-(walk?0.62:0.4);const P=r.pt(s,tp),h=9.2;
      B.addGeo('metal',cone,new THREE.Matrix4().compose(new V3(P.x,h/2+0.15,P.z),new THREE.Quaternion(),new V3(1,h,1)),col);B.cyl('metal',P.x,0.45,P.z,0.13,0.6,col);
      let a={x:P.x,y:h+0.1,z:P.z};for(let k=1;k<=5;k++){const u=k/5;const Q=r.pt(s,tp-side*2.1*u);const b={x:Q.x,y:h+0.1+0.55*Math.sin(u*Math.PI/2),z:Q.z};pipeBar(B,'metal',a,b,0,0.04,col);a=b;}
      const Q=r.pt(s,tp-side*2.45);B.box('metal',Q.x,h+0.64,Q.z,0.3,0.09,0.78,0x8b9094,Math.PI/2-r.at(s).h);B.box('lamp',Q.x,h+0.59,Q.z,0.22,0.02,0.6,0xffffff,Math.PI/2-r.at(s).h);REAL.lamps.push([Q.x,h+0.6,Q.z]);}}}
// 街路樹：植樹ます（縁石つき）
function buildStreetTrees(B,opt={}){for(const r of NET.roads){if(opt.filter&&!opt.filter(r))continue;for(const side of[-1,1]){const w=r.walk[side<0?0:1];if(!w||w<2.4)continue;
      for(let s=r.startNode&&r.startNode.kind==='x'?18:8;s<r.len-(r.endNode&&r.endNode.kind==='x'?18:8);s+=opt.step||13){const[lo,hi]=r.tRange(s);const t=side<0?lo-1.05:hi+1.05;const P=r.pt(s,t);const a=-r.at(s).h;
        B.box('soil',P.x,0.155,P.z,1.05,0.03,1.6,0x4b3d2e,a);for(const[dx,dz,sx,sz]of[[0.56,0,0.1,1.75],[-0.56,0,0.1,1.75],[0,0.83,1.2,0.1],[0,-0.83,1.2,0.1]]){const c=Math.cos(a),q=Math.sin(a);B.box('curb',P.x+dx*c+dz*q,0.17,P.z-dx*q+dz*c,sx,0.08,sz,0xffffff,a);}
        REAL.trees.push([P.x,P.y+0.15,P.z,0.9+R()*0.22,r.type==='ART'?1:0]);if(R()<0.8)shrub(B,P.x,0.17,P.z,0.42+R()*0.15);}}}}
// 歩道と建物の間（公開空地など）：歩道と同じ高さの舗装。実際の仕上げ・植栽は未確認のため、石張りと低い植え込みで仮に作る
function realPlaza(B){const free=(x,z)=>{const q=locate(x,z);return!q||(q.kind!=='node'&&q.band==='off');};const Z=REAL_ZONE,g=2.5;
  const inDeckBand=()=>false;const BL=SHINJUKU.data.buildings.filter(b=>{const p=b.p[0];return p[0]>Z.x0-150&&p[0]<Z.x1+150&&p[1]>Z.z0-150&&p[1]<Z.z1+150;});const inBld=(p)=>BL.some(b=>polyHas(b.p,p.x,p.z,-1.8));const ok=new Map();const F=(i,j)=>{const k=i+','+j;let v=ok.get(k);if(v===undefined){v=free(i*g,j*g)&&!inDeckBand();ok.set(k,v);}return v;};
  for(let i=Math.floor((Z.x0-60)/g);i<(Z.x1+60)/g;i++){let run=null;for(let j=Math.floor((Z.z0-60)/g);j<=(Z.z1+60)/g;j++){const f=F(i,j)&&F(i+1,j)&&F(i,j+1)&&F(i+1,j+1);if(f&&run===null)run=j;if((!f||j+1>(Z.z1+60)/g||(j-run)>24)&&run!==null){B.ground('plaza',i*g,run*g,(i+1)*g,j*g,0.142,0xffffff,2.4);run=f?j:null;}}}
  // 歩道・交差点の角とのすき間：細かい四角に分けて埋める（車道には出さない）
  const carr=(x,z)=>{const q=locate(x,z);if(!q)return false;if(q.kind==='node')return q.node.poly?polyHas(q.node.poly,x,z,0.45):true;return q.band!=='off'&&q.band!=='walk';};
  const sub=(x,z,s)=>{const c=[[x,z],[x+s,z],[x,z+s],[x+s,z+s]],f=c.map(p=>free(p[0],p[1])),n=f.filter(Boolean).length;if(n===4){B.ground('plaza',x,z,x+s,z+s,0.142,0xffffff,2.4);return;}if(s>0.7){for(const[i,j]of[[0,0],[1,0],[0,1],[1,1]])sub(x+i*s/2,z+j*s/2,s/2);return;}if(!c.some(p=>carr(p[0],p[1])))B.ground('plaza',x,z,x+s,z+s,0.139,0xffffff,2.4);};
  for(let i=Math.floor((Z.x0-60)/g);i<(Z.x1+60)/g;i++)for(let j=Math.floor((Z.z0-60)/g);j<=(Z.z1+60)/g;j++){const n=(F(i,j)?1:0)+(F(i+1,j)?1:0)+(F(i,j+1)?1:0)+(F(i+1,j+1)?1:0);if(n>0&&n<4)for(const[u,v]of[[0,0],[1,0],[0,1],[1,1]])sub((i+u*0.5)*g,(j+v*0.5)*g,g/2);}
  for(const r of NET.roads)for(const side of[-1,1]){const w=r.walk[side<0?0:1];if(!w)continue;const e=(s)=>{const[lo,hi]=r.tRange(s);return side<0?lo-w:hi+w;};const ds=2.5;
    for(let s=0;s<r.len-0.1;s+=ds){const s2=Math.min(r.len,s+ds);for(let d=0;d<5;d+=2.5){const P=[r.pt(s,e(s)+side*(d+0.02)),r.pt(s2,e(s2)+side*(d+0.02)),r.pt(s2,e(s2)+side*(d+2.5)),r.pt(s,e(s)+side*(d+2.5))];if(!P.slice(2).every(p=>free(p.x,p.z)))break;
        const Y=P.map(p=>({x:p.x,y:0.148,z:p.z}));const uv=P.map(p=>[p.x/2.4,-p.z/2.4]);if(side<0)B.quad4('plaza',Y[3],Y[0],Y[1],Y[2],0xffffff,[uv[3],uv[0],uv[1],uv[2]]);else B.quad4('plaza',Y[0],Y[3],Y[2],Y[1],0xffffff,[uv[0],uv[3],uv[2],uv[1]]);}}}
  // 歩道の外側の植え込みと木（位置は仮）
  const r3=rng(77);for(const r of NET.roads){if(r.type!=='ART')continue;for(const side of[-1,1]){const w=r.walk[side<0?0:1];if(!w)continue;for(let s=16;s<r.len-24;s+=21){if(r3()<0.3)continue;const at=(u,d)=>{const[lo,hi]=r.tRange(u);return r.pt(u,(side<0?lo-w:hi+w)+side*d);};let clear=true;for(let u=0;u<=13;u+=3.2)for(const d of[0.4,3])if(!free(at(s+u,d).x,at(s+u,d).z)||inBld(at(s+u,d)))clear=false;if(!clear)continue;
        const q=at(s+6.5,1.2),h=r.at(s+6.5).h;B.box('curb',q.x,0.27,q.z,1.7,0.26,13.4,0xffffff,-h);B.box('soil',q.x,0.385,q.z,1.5,0.06,13.2,0xffffff,-h);for(let u=0.5;u<13;u+=0.8)for(const d of[0.8,1.55]){const p=at(s+u,d+(r3()-0.5)*0.15);REAL.shrubs.push([p.x,0.38,p.z,0.5+r3()*0.14]);}
        for(const u of[3,10]){const p=at(s+u,1.2);REAL.trees.push([p.x,0.3,p.z,0.8+r3()*0.4]);}}}}
  B.ground('conc',-1000,-1000,1000,1000,-0.06,0x9c9a95,9);}
// マンホール・排水ます（位置は仮）
function realRoadDetail(B){const r2=rng(411);for(const r of NET.roads){if(r.type==='RES')continue;for(const dir of[1,-1])for(const l of r.lanes(dir)){for(let s=20+r2()*25;s<r.len-16;s+=38+r2()*40){const P=r.pt(s,l.tC+(r2()-0.5)*1.3);const h=r.at(s).h+(r2()-0.5)*0.6;const f=fwd(h),t=rightV(h),w=0.33,y=0.006;const q=(a,b)=>({x:P.x+t.x*a*w+f.x*b*w,y,z:P.z+t.z*a*w+f.z*b*w});B.quad4('manhole',q(-1,-1),q(1,-1),q(1,1),q(-1,1),0xffffff,[[0,0],[1,0],[1,1],[0,1]]);}}
    for(const side of[-1,1])for(let s=9;s<r.len-6;s+=20){const[lo,hi]=r.tRange(s);const P=r.pt(s,side<0?lo+0.21:hi-0.21);const h=r.at(s).h;const f=fwd(h),t=rightV(h);const q=(a,b)=>({x:P.x+t.x*a*0.19+f.x*b*0.25,y:0.008,z:P.z+t.z*a*0.19+f.z*b*0.25});B.quad4('grate',q(-1,-1),q(1,-1),q(1,1),q(-1,1),0xffffff,[[0,0],[1,0],[1,1],[0,1]]);}}}
// ---- 歩行者の形：箱ではなく丸みのある形（動き・当たり判定は既存のまま） ----
function lathe(pts,seg=12){return new THREE.LatheGeometry(pts.map(p=>new THREE.Vector2(p[0],p[1])),seg);}
// 腕の寸法（身長1.7mのとき。m・ラジアン）。sh 肩の関節の位置、up 上腕の前への傾き、out 外への開き、fore ひじから先の前への傾き
const PEDARM={sh:q=>new V3(q*0.182,1.318,0),up:-0.04,out:0.13,fore:0.22,L1:0.27,L2:0.27};
function pedGeo(kind,top,bottom,hair){const K=PEDKIND[kind],s=K.h/1.7,skin=0xd9ab88;const M=(x,y,z,sx,sy,sz,rx=0,rz=0)=>new THREE.Matrix4().compose(new V3(x*s,y*s,z*s),new THREE.Quaternion().setFromEuler(new THREE.Euler(rx,0,rz)),new V3(sx*s,sy*s,sz*s));
  const torso=lathe([[0.001,0],[0.15,0.01],[0.165,0.1],[0.155,0.24],[0.19,0.42],[0.205,0.52],[0.15,0.6],[0.06,0.635],[0.055,0.7]],14);const limb=lathe([[0.001,-0.02],[0.036,0],[0.043,0.28],[0.052,0.5],[0.04,0.57],[0.001,0.59]],8);
  const P=[{geo:torso,m:M(0,0.8,0,1,1,0.62),c:top},{geo:GEO.sph,m:M(0,1.575,-0.012,0.082,0.112,0.098),c:skin},{geo:GEO.sph,m:M(0,1.612,0.016,0.092,0.092,0.104),c:hair},{geo:lathe([[0.001,0],[0.155,0.02],[0.16,0.12],[0.001,0.16]],12),m:M(0,0.74,0,1,1,0.66),c:bottom}];
  if(REAL.nearOld)for(const q of[-1,1])P.push({geo:limb,m:M(q*0.225,0.86,-0.01,1,1,1,q*0.05,-q*0.07),c:top},{geo:GEO.sph,m:M(q*0.25,0.83,-0.02,0.035,0.055,0.04),c:skin});
  else{ // 腕：肩の関節（胴の中）を原点にして下へ伸ばす。前は手首側を原点にして上端が外へ開く向きに回していたので、肩から約4cm離れていた
    const up=lathe([[0.001,-0.285],[0.041,-0.27],[0.047,-0.12],[0.056,-0.02],[0.05,0.03],[0.03,0.052],[0.001,0.058]],10),fo=lathe([[0.001,-0.255],[0.031,-0.25],[0.037,-0.1],[0.042,0],[0.03,0.03],[0.001,0.04]],10);
    for(const q of[-1,1]){const S=PEDARM.sh(q),a=new THREE.Euler(PEDARM.up,0,q*PEDARM.out),b=new THREE.Euler(PEDARM.fore,0,q*PEDARM.out*0.5),el=new V3(0,-PEDARM.L1,0).applyEuler(a).add(S),hd=new V3(0,-PEDARM.L2,0).applyEuler(b).add(el);
      P.push({geo:up,m:M(S.x,S.y,S.z,1,1,1,a.x,a.z),c:top},{geo:fo,m:M(el.x,el.y,el.z,1,1,1,b.x,b.z),c:top},{geo:GEO.sph,m:M(hd.x,hd.y,hd.z,0.034,0.06,0.042),c:skin});}}
  if(K.shirt)P.push({g:'box',x:0,y:1.33*s,z:-0.118*s,sx:0.07*s,sy:0.16*s,sz:0.02,c:0xf2f2f2,rx:0.12});
  if(K.hat)P.push({geo:GEO.sph,m:M(0,1.65,0.01,0.11,0.08,0.115),c:K.hat},{geo:GEO.cyl,m:M(0,1.63,-0.03,0.13,0.015,0.15),c:K.hat});
  if(K.bag)P.push({geo:GEO.sph,m:M(0,1.2,0.17,0.16,0.21,0.1),c:K.bag});
  if(K.sack)P.push({geo:GEO.sph,m:M(0,1.18,0.18,0.15,0.23,0.1),c:K.sack});if(K.case)P.push({g:'box',x:0.36*s,y:0.36*s,z:0.12*s,sx:0.22*s,sy:0.56*s,sz:0.36*s,c:K.case},{g:'box',x:0.34*s,y:0.78*s,z:0.06*s,sx:0.02,sy:0.3*s,sz:0.02,c:0x888c90});
  if(K.cane)P.push({geo:GEO.cyl6,m:M(0.3,0.44,-0.16,0.012,0.88,0.012),c:0x5a3d22});return mergeParts(P);}
function legGeo(kind,bottom){const s=PEDKIND[kind].h/1.7;const L=lathe([[0.001,-0.76],[0.05,-0.75],[0.055,-0.6],[0.062,-0.4],[0.08,-0.1],[0.085,0],[0.001,0.04]],10);
  const S=(x,y,z,a,b,c)=>new THREE.Matrix4().compose(new V3(x*s,y*s,z*s),new THREE.Quaternion(),new V3(a*s,b*s,c*s));return mergeParts([{geo:L,m:S(0,0,0,1,1,1),c:bottom},{geo:GEO.sph,m:S(0,-0.775,-0.045,0.05,0.045,0.125),c:0x1a1a1a}]);}
// ---- コース ----
const realPose=(n,x,z,d)=>sjStart(n,x,z,d);
STAGES.length=0;
STAGES.push({id:'r1',cat:'real',map:'real',name:'西新宿 REAL：高層ビル街の右折レーン',desc:'北通り→東通り→ふれあい通り。信号のある交差点3か所、右折2回（約600m）',env:'day',envLabel:'昼・晴れ',autoReady:true,
  intro:'北通りを東へ走り、東通りへ右折。高層ビル街を南へ下って、ふれあい通りへ右折した先の停止位置に止めます。道路の形・車線数と、建物の形と上の階の外観は、実在のデータから作っています。1〜2階・舗装・植栽・標識の位置などは推定です。',
  points:['右折レーンのある交差点では、右折レーンに入ってから右折する。車線を変える3秒前に右の合図（施行令第21条）','右折は、対向の直進車・左折車を先に通してから（第37条）。右向きの矢印信号が出ている間は右折できる','曲がった先の横断歩道：渡っている人・渡ろうとしている人がいれば止まる（第38条第1項）','片側3車線でも、基本は左寄りの車線を走る（第20条第1項）'],
  startPose(){return sjStart('北通り',-645,-213,'E');},goalPose(){return sjGoal('ふれあい通り',-556,154,'W');},way:[],
  setup(){sjWay([-551,-228],[-478,140]);const n1=sjNodeAt(-551,-228);if(n1)evOncoming(n1,'W');
    // お手本の自動運転だけ：右折のために車線を移りたいのに隣の車と並んでいるときは、速度を落として後ろに入る
    STAGE.tick=()=>{const a=AUTO.agent;if(!AUTO.on||!a)return;const w=a.next&&!a.next.conn&&a.next.need&&a.lane&&!a.lc&&!a.next.need.includes(a.lane);AUTO.maxKmh=w?24:ENV.wx==='snow'?28:ENV.wx==='rain2'?38:0;};}},
 {id:'r2',cat:'real',map:'real',name:'西新宿 REAL：自由走行',desc:'採点なし。試験区間のまわりを自由に走る',env:'day',envLabel:'昼・晴れ',autoReady:true,scoring:false,intro:'採点なしで、試験区間のまわりを自由に走れます。',points:['違反の解説は表示されますが、点数はつきません','区間の端まで行くと、向きを変えて戻ります'],
  startPose(){return sjStart('北通り',-645,-213,'E');},goalPose(){return null;},way:[]});
