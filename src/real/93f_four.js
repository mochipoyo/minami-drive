// ===== src/real/93f_four.js : 四輪モデル（REAL だけ。Phase 12B の試験設定） =====
// classic（93_vehicle.js の自転車モデル）はそのまま残す。?phys=four／?phys=classic、または設定の画面で選ぶ（保存先は mdkreal_phys）。初めは classic
// ページを開いたときに決め、走行の途中では変えない。four は必ず固定刻み（93c）で動く。最高記録は mdkreal_four_mdk_best に分ける（90_bridge.js の store）
// 単位は SI。車体の座標は 前 x・右 y・上 z、回転は 右回りが＋（93d の説明と同じ）。
function physMode(){const u=new URLSearchParams(location.search).get('phys');if(u==='four'||u==='classic')return u;try{return JSON.parse(localStorage.getItem('mdkreal_phys'))==='four'?'four':'classic';}catch(e){return'classic';}}
const TESTROAD=physMode()==='four'||new URLSearchParams(location.search).get('track')==='1';
// ---- 車両の設定。［寸］既存の車体寸法・既存モデルの値　［参］公表諸元の範囲に合わせた値　［仮］このゲームの仮設定（実車と照合していない） ----
// ［参］の元：トヨタ ヤリス ガソリン1.0L 2WD CVT（主要諸元表 2026年4月。車両重量 950〜980kg・ホイールベース 2.55m・前輪駆動・前ストラット/後トーションビーム・前ディスク/後ドラム）。この車を再現するものではない
const VP={mass:1035,// ［参］車両重量 980kg ＋ 運転者 55kg
  wb:CAR.wb,track:CAR.track,tyre:CAR.tyre,frontOH:CAR.frontOH,steerMax:CAR.steerMax,ratio:CAR.ratio,// ［寸］m・rad
  frontShare:0.62,hcg:0.52,Izz:1550,Iyy:1350,Ixx:430,// ［仮］静止時の前軸の荷重の割合・重心の高さ m・慣性モーメント kg·m²（ヨー・ピッチ・ロール）
  Iw:0.9,// ［仮］車輪1つの回転の慣性 kg·m²
  steerRate:0.95,// ［仮］前輪の角度の変わる速さの上限 rad/s（ハンドルの角度で約880度/秒）。ハンドル型コントローラーには使わない
  cf:11.5,cr:20,ck:20,// ［仮］荷重で割ったコーナリングスティフネス（前・後、1/rad）と縦すべりの剛性。前後の差は、既存モデルの曲がりにくさ under=0.0017 s²/m² に合わせた
  slide:0.10,// ［仮］すべりきったときに減る摩擦の割合
  spring:[17500,16500],damp:[1500,1450],arb:[9000,3000],// ［仮］車輪の位置でのばね N/m・減衰 N·s/m（前・後）、スタビライザー N/m
  brakeMax:CAR.brk,brakeFront:0.74,pb:CAR.pb,// ［寸］全開のブレーキの減速度 m/s²（既存）、［仮］前の配分、駐車ブレーキ（後輪だけ）
  roll:CAR.roll,aero:CAR.aero,gear:CAR.gear,fd:CAR.fd,drive:'front',// ［寸］既存の抵抗・ギア比・最終減速比、［参］前輪駆動
  escK:6000,escMax:1500,// ［仮］横滑り防止（ESC）：向きの変わり方が大きすぎるとき、外側の前輪だけにかけるブレーキ N·m/(rad/s) と上限 N·m
  absS:2.3,// ［仮］ABS・TRC がねらう縦のすべり（3で摩擦がいっぱい。横のすべりは数えないので、曲がりながらでも縦の力が残る）
  sub:4,v0:1.0,vk:[2.0,4.5]};// 1/60秒を4つに分けて計算・低速ですべりを割る速さの下限 m/s・この範囲で運動学モデルから切り替わる
// ---- 重心・後軸・車体中央の変換は、ここだけに書く ----
const VG=(()=>{const b=VP.frontShare*VP.wb,a=VP.wb-b;return{a,b,cg(L){return b-(L/2-(L-VP.wb-VP.frontOH));}};})();// a 重心→前軸、b 重心→後軸、cg 車体中央から見た重心の前後位置
VP.rot=1+4*VP.Iw/(VP.mass*VP.tyre*VP.tyre);// 車輪を回す分の割り増し：加速と減速の強さを既存モデルとそろえる
const FOUR={on:physMode()==='four',s:null,err:0,lift:0,maxErr:0,
  reset(p){const g=9.8,s=this.s={u:p.v,v:0,r:0,z:0,zv:0,th:0,thv:0,ph:0,phv:0,ax:0,ay:0,w:[],hz:[0,0,0,0],x:p.x,zp:p.z,h:p.h,pv:p.v,steer:p.steer||0,abs:0};
    const kin=p.v*Math.tan(p.steer||0)/(VP.wb*(1+CAR.under*p.v*p.v));s.r=kin;s.v=kin*VG.b;const W=VP.mass*g/2;for(let i=0;i<4;i++)s.w.push({om:p.v/VP.tyre,fz0:W*(i<2?VP.frontShare:1-VP.frontShare),fz:0,fx:0,fy:0,k:0,al:0,sat:0,sx:0,pr:1,tc:1,c:0});for(const w of s.w)w.fz=w.fz0;return s;},
  // 位置・速さが外から変えられていたら（やり直し・教習の配置・衝突の処理）、そこから始める
  sync(p){const s=this.s;if(!s||Math.abs(s.x-p.x)>1e-6||Math.abs(s.zp-p.z)>1e-6||Math.abs(wrapA(s.h-p.h))>1e-6||Math.abs(s.pv-p.v)>1e-6)return this.reset(p);return s;}};
// ハンドルの速さの上限（指で回す・キー・スティック・お手本に共通）。角度をそのまま伝えるハンドル型には重ねない
function fourSteer(p,cmd,dt,direct){const s=FOUR.s;const c=s&&Math.abs(s.x-p.x)<1e-6?s.steer:p.steer||0;return direct&&!INPUT.auto?cmd:c+clamp(cmd-c,-VP.steerRate*dt,VP.steerRate*dt);}
// タイヤの力：縦と横のすべりを合わせ、合力を μ×荷重 の円の中に収める。s は正規化したすべり（3でいっぱい）
const tyreF=(s)=>s<3?s-s*s/3+s*s*s/27:1-VP.slide*Math.min(1,(s-3)/6);
// 1回の計算（dt 秒）。p の入力（th・bp・gear など）と前輪の角度から、次の位置を返す
function fourStep(p,dt,steer,grade){const s=FOUR.sync(p),g=9.8,m=VP.mass,R=VP.tyre,mu=p.muNow,n=VP.sub,h=dt/n,sg=Math.sin(Math.atan(grade)),cg=Math.cos(Math.atan(grade)),{a,b}=VG,tk=VP.track/2;
  const u0=s.u,off=VG.cg(p.L),f0=fwd(p.h);let X=p.x+f0.x*off,Z=p.z+f0.z*off,H=p.h,ayS=0,absN=0,satM=0;s.steer=steer;
  const kt=Math.tan(steer)/VP.wb,dl=[0,1].map(i=>{const y=(i?1:-1)*tk;return Math.atan(kt*VP.wb/(1-kt*y));}),xi=[a,a,-b,-b],yi=[-tk,tk,-tk,tk];
  // 路面の高さ：道路の縦断から、車の位置の勾配の面とのずれを車輪ごとに求める（横断勾配・段差のデータはないので 0）
  const q=p.loc,e=[0,0,0,0];if(q&&q.kind==='road'&&q.road.Y){const al=Math.cos(wrapA(p.h-q.road.at(q.s).h)),y0=q.road.yAt(q.s),gr=q.road.gradeAt(q.s);for(let i=0;i<4;i++){const d=(xi[i]+off)*al;e[i]=clamp(q.road.yAt(clamp(q.s+d,0,q.road.len))-y0-gr*d,-0.15,0.15);}}
  // 駆動（既存モデルと同じ加速の上限・クリープ・変速中の力の抜け。それを前輪のトルクにする）
  const dir=p.gear==='R'?-1:p.gear==='D'?1:0,lock=p.gear==='P'||p.frozen;const pbT=p.pbrake?VP.pb*m*R/2:0,bT=p.bp*VP.brakeMax*VP.rot*m*R/2;
  for(let j=0;j<n;j++){const u=s.u,av=Math.abs(u),fv=u*dir;let F=0;
    if(dir&&p.engine&&!p.engineFault){const lim=Math.min(CAR.acc,CAR.pw/Math.max(av,1)),k=INPUT.auto?p.th*lerp(2.8,0.75,clamp(av/33,0,1)):Math.pow(p.th,0.95)*lim;F=dir*k*(p.shiftT>0?0.55:1);if(p.gear==='R'&&u<-4.5)F=0;if(fv<CAR.creepV)F=dir*Math.max(Math.abs(F),CAR.creep*clamp((CAR.creepV-fv)/0.6,0,1));}
    const eb=dir&&av>2.5?(1-Math.min(1,p.th/0.12))*(0.28+0.18*VP.gear[p.vg-1]/2)*clamp((av-2.5)/2,0,1):0,dT=(F*VP.rot-Math.sign(u)*eb)*m*R/2;// 前輪1つぶんのトルク N·m
    const q0=clamp((av-VP.vk[0])/(VP.vk[1]-VP.vk[0]),0,1),w0=q0*q0*(3-2*q0);// 横滑り防止：ハンドルと路面から決まる曲がり方（μ×g÷速さ まで）より大きく回っていたら、外側の前輪にブレーキを足す
    let esc=0,eo=0;if(av>4){const rk=u*Math.tan(steer)/(VP.wb*(1+CAR.under*u*u)),lim=0.95*mu*g/av,rt=clamp(rk,-lim,lim),dr=(s.r-rt)*Math.sign(s.r||1);if(dr>0.06&&!lock){esc=Math.min(VP.escMax,VP.escK*(dr-0.06));eo=s.r>0?0:1;}}s.esc=esc;
    let Fx=0,Fy=0,Mz=0,hold=VP.roll*m,push=0;
    for(let i=0;i<4;i++){const w=s.w[i],fr=i<2,d=fr?dl[i]:0,cd=Math.cos(d),sd=Math.sin(d),wx=u-s.r*yi[i],wy=s.v+s.r*xi[i],vx=wx*cd+wy*sd,vy=-wx*sd+wy*cd,V=Math.max(Math.abs(vx),VP.v0);
      const cap=mu*w.fz,ck=VP.ck*w.fz,ca=(fr?VP.cf:VP.cr)*w.fz;let bt=bT*(fr?VP.brakeFront:1-VP.brakeFront);
      // 制動時のロック抑制（ABS）と、空転の抑制（TRC）：すべりが山をこえたら力を抜き、もどったらかけ直す
      if(av>1.5&&bt>0&&w.k*Math.sign(u)<=0){w.pr=clamp(w.pr+clamp((VP.absS-w.sx)*14,-30,12)*h,0.03,1);if(w.pr<0.95&&bt/R>cap*0.95)absN++;}else w.pr=Math.min(1,w.pr+20*h);bt*=w.pr;
      w.tc=fr&&F*w.k>0?clamp(w.tc+clamp((VP.absS-w.sx)*14,-30,6)*h,0.05,1):Math.min(1,w.tc+6*h);const T=fr?dT*w.tc:0;if(!fr)bt+=pbT;if(fr&&lock)bt+=1e5;if(esc&&i===eo)bt+=esc;/* 右回りなら外側は左前 */
      hold+=Math.min(bt/R,cap);push+=clamp(T/R,-cap,cap);
      // すべり → 力（いまの回転から）。車輪の回転は陰的に解くので、速さが0に近くても割り算で壊れない
      const k0=(w.om*R-vx)/V,sy=cap>1?-vy/V*ca/cap:0,sx0=cap>1?k0*ck/cap:0,S0=Math.hypot(sx0,sy),K=cap>1?(S0>1e-6?cap*tyreF(S0)/S0:cap)*ck/cap:0;
      let om=(w.om+h/VP.Iw*(T+R*K*vx/V))/(1+h*R*R*K/(VP.Iw*V));const db=h*bt/(VP.Iw*(1+h*R*R*K/(VP.Iw*V)));om=Math.abs(om)<=db?0:om-Math.sign(om)*db;
      const k=(om*R-vx)/V,sx=cap>1?k*ck/cap:0,S=Math.hypot(sx,sy),f=S>1e-9?cap*tyreF(S)/S:0,fx=f*sx,fy=f*sy;w.om=om;w.k=k;w.al=Math.atan2(-vy,Math.max(Math.abs(vx),VP.v0));w.fx=fx;w.fy=fy;w.sat=S;w.sx=Math.abs(sx);satM=Math.max(satM,S);
      const bx=fx*(w0*cd+(1-w0)/cd)-fy*sd*w0,by=fx*sd+fy*cd;Fx+=bx;/* 運動学で動く低速では、横の力は拘束の力なので仕事をしない。前輪の力は、向いた方向へ転がる分だけ伝わる */Fy+=by;Mz+=xi[i]*by-yi[i]*(fx*cd-fy*sd);}
    const res=VP.roll*m*clamp(u/0.05,-1,1)+VP.aero*m*u*av,gx=m*g*sg;let ax=(Fx-res-gx)/(m*(1+(1-w0)*(b*b+VP.Izz/m)*kt*kt));// 曲がりながらでは、向きを変える分だけ重く感じる
    // 停止の保持：止まる寸前で、残る力がブレーキ・転がり抵抗・摩擦の範囲なら、完全に止める
    const ext=push-gx;let u1=u+(ax+w0*s.r*s.v)*h;if((av<0.01||u1*u<0)&&Math.abs(s.v)<0.1&&Math.abs(ext)<=hold){u1=0;s.v=0;s.r=0;const sh=gx/m;for(const w of s.w){w.om=0;w.k=0;w.al=0;w.sat=0;w.sx=0;w.fy=0;w.fx=sh*w.fz/g;}ax=0;}
    else{const v1=s.v+(Fy/m-s.r*u)*h,r1=s.r+Mz/VP.Izz*h;// ごく低い速さでは、後輪が横にすべらない運動学の動きへ寄せる
      const q1=clamp((Math.abs(u1)-VP.vk[0])/(VP.vk[1]-VP.vk[0]),0,1),wt=q1*q1*(3-2*q1),kr=u1*Math.tan(steer)/(VP.wb*(1+CAR.under*u1*u1)),pull=1-Math.pow(wt,h/0.05),mv=mu*g*h,mr=mu*g*m*1.2/VP.Izz*h;s.r=r1+clamp((kr-r1)*pull,-mr,mr);s.v=v1+clamp((s.r*b-v1)*pull,-mv,mv);}// 寄せる強さも、摩擦で出せる範囲まで
    const du=(u1-u)/h;s.u=u1;const ay=(s.v-(s.vp===undefined?s.v:s.vp))/h+s.r*u1;s.vp=s.v;
    // ばね・ダンパー：車体の上下・前後の傾き・左右の傾き（3自由度）。車輪の重さは省く。演出の揺れは使わない
    s.ax+=((du-s.r*s.v)-s.ax)*Math.min(1,h/0.02);s.ay+=(ay-s.ay)*Math.min(1,h/0.02);let N=0,My=0,Mxx=0;const cz=[],cv=[];
    for(let i=0;i<4;i++){const c=e[i]-(s.z+s.th*xi[i]+s.ph*yi[i]),ev=(e[i]-s.hz[i])/h/n;cz.push(c);cv.push((j<n?ev:0)-(s.zv+s.thv*xi[i]+s.phv*yi[i]));}
    for(let i=0;i<4;i++){const A=i<2?0:1,w=s.w[i],o=i^1;let fz=w.fz0*cg+VP.spring[A]*cz[i]+VP.damp[A]*cv[i]+VP.arb[A]*(cz[i]-cz[o]);if(fz<0){fz=0;FOUR.lift++;}w.fz=fz;w.c=cz[i];N+=fz;My+=fz*xi[i];Mxx+=fz*yi[i];}
    const zz=N/m-g*cg;s.zv+=zz*h;s.thv+=(My+m*(s.ax+g*sg)*VP.hcg)/VP.Iyy*h;s.phv+=(Mxx+m*s.ay*VP.hcg)/VP.Ixx*h;s.z+=s.zv*h;s.th+=s.thv*h;s.ph+=s.phv*h;
    H+=s.r*h;const fw=fwd(H-s.r*h/2),rt=rightV(H-s.r*h/2);X+=(fw.x*s.u+rt.x*s.v)*h;Z+=(fw.z*s.u+rt.z*s.v)*h;ayS+=ay;}
  for(let i=0;i<4;i++)s.hz[i]=e[i];if(![s.u,s.v,s.r,s.z,s.th,s.ph,X,Z,H,...s.w.map(w=>w.om+w.fz)].every(Number.isFinite)){FOUR.err++;console.error('四輪モデルの計算が壊れました。止まった状態にもどします');FOUR.s=null;p.v=0;p.a=0;p.yaw=0;p.aLat=0;return{x:p.x,z:p.z,h:p.h};}
  if(p.frozen){s.u=s.v=s.r=0;s.vp=0;for(const w of s.w)w.om=0;X=p.x+f0.x*off;Z=p.z+f0.z*off;H=p.h;}
  p.v=s.u;p.a=(s.u-u0)/dt;p.yaw=s.r;p.aLat=p.frozen?0:ayS/n;s.abs=absN>0?0.15:Math.max(0,s.abs-dt);p.abs=s.abs>0&&p.bp>0.02&&Math.abs(s.u)>1.5;p.absT=p.abs?p.absT+dt:0;// すべりの大きさ：既存と同じ意味（ハンドルどおりの曲がり方から、どれだけ足りないか）。空転・ロックは、摩擦の山をこえた分
  const kr=s.u*Math.tan(steer)/(VP.wb*(1+CAR.under*s.u*s.u));p.slip=Math.abs(s.u)<1?0:Math.max(satM>3?1-3/satM:0,satM>2.2&&Math.abs(kr*s.u)>1?clamp(1-s.r/kr,0,1):0);const f1=fwd(H);return{x:X-f1.x*off,z:Z-f1.z*off,h:H};}
// 当たり判定のあと：動いた結果に合わせる
function fourAfter(p,hit){const s=FOUR.s;if(!s)return;if(hit&&s.u!==p.v){const k=s.u?clamp(p.v/s.u,-1,1):0;s.u=p.v;s.v*=k;s.r*=k;s.vp=s.v;for(const w of s.w)w.om=p.v/VP.tyre;}s.x=p.x;s.zp=p.z;s.h=p.h;s.pv=p.v;}
// ---- 60〜100km/h を確かめる専用の試験路（架空）。採点なし。四輪モデルのときと、比べるために ?track=1 をつけたときだけ出る ----
if(TESTROAD)STAGES.push({id:'r4',cat:'real',map:'real',name:'高速の試験路（架空・採点なし）',desc:'直線1.6km。60〜100km/hの加速・車線変更・ブレーキ',env:'day',envLabel:'昼・晴れ',autoReady:true,scoring:false,fixTraffic:true,traffic:{n:0,bikes:0,peds:0},intro:'車の動きの確認のための、架空の直線の道です。実在の高速道路ではありません。採点はしません。',points:['100km/hまで加速して、アクセルを戻したときの減速を確かめる','60km/hと100km/hで車線を1つ変え、ふらつかずに落ち着くかを見る','全力のブレーキで、まっすぐ止まるかを見る（天気を変えて比べる）'],
  startPose:()=>{const r=NET.byId.pt1,l=r.lanes(1)[1],q=l.pos(l.uOf(20),0);return{x:q.x,z:q.z,y:q.y||0,h:q.h};},goalPose:()=>null,way:[],setup(){J.started=true;PLAYER.pbrake=false;STAGE.navFn=()=>{const p=PLAYER,q=p.loc,s=q&&q.kind==='road'?q.s:0;setNav('S',Math.max(0,1600-s),'高速の試験路（架空）');return true;};STAGE.tick=()=>{const p=PLAYER,q=p.loc;if(q&&q.kind==='road'&&q.s>1560&&!STAGE.over)finishStage({});};}});
// 荷重の確かめ：4輪の合計と、車体の上下の釣り合い（試験で使う）
function fourLoad(){const s=FOUR.s;return{sum:s.w.reduce((q,w)=>q+w.fz,0),weight:VP.mass*9.8,lift:FOUR.lift,err:FOUR.err,wheels:s.w.map(w=>w.fz)};}
