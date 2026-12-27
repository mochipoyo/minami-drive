// ===== src/real/93_vehicle.js : 車両の動き（REAL だけ。もとのゲームの 07_player.js は変えない） =====
// 想定：日本の一般的な小型乗用車（右ハンドル・前輪駆動・オートマ）。特定の車種ではなく、下の値はすべてゲーム用に決めた仮定
const CAR={wb:2.5,frontOH:0.83,track:1.48,// ホイールベース・前オーバーハング（全長 3.99m の残りが後ろ）・左右の車輪の間隔（m）
  steerMax:0.58,ratio:16.2,// 前輪の最大の切れ角（rad）と、ハンドルの角度との比（いっぱいで約1.5回転）
  latMax:6.5,under:0.0017,// 操作でかけられる横向きの加速度の上限（m/s²）と、速度による曲がりにくさ（s²/m²）
  mu:{dry:0.75,wet:0.5,heavy:0.45,snow:0.28},// 路面との摩擦係数（乾いた舗装・ぬれた舗装・大雨・冬用タイヤでの圧雪。どれもゲーム用に決めた仮定）
  acc:3.0,pw:45,creep:0.62,creepV:1.85,brk:8.2,roll:0.12,aero:0.00036,pb:5.0,
  gear:[3.6,2.05,1.42,1.0,0.76,0.6],fd:4.1,tyre:0.3,idle:720};
// 重心ではなく車体の中央を位置の基準にする（既存と同じ）。後輪の車軸は、中央からこれだけ後ろ
const rearAxle=(p)=>p.L/2-(p.L-CAR.wb-CAR.frontOH);
const wetRoad=()=>ENV.mode==='rain'||ENV.mode==='snow';// すべりやすい路面
const roadMu=()=>ENV.wx==='snow'?CAR.mu.snow:ENV.wx==='rain2'?CAR.mu.heavy:ENV.mode==='rain'?CAR.mu.wet:CAR.mu.dry;
// ハンドルをいっぱいに切ったとき（またはある切れ角のとき）の、車輪・車体の角が通る円の半径（m）
function turnRadii(st){const d=Math.max(1e-4,Math.abs(st)),R=CAR.wb/Math.tan(d),t=CAR.track/2,p=PLAYER,out=R+p.W/2,ro=p.L-CAR.wb-CAR.frontOH;
  return{rearIn:R-t,rearOut:R+t,frontIn:Math.hypot(R-t,CAR.wb),frontOut:Math.hypot(R+t,CAR.wb),bodyOut:Math.hypot(out,CAR.wb+CAR.frontOH),bodyRear:Math.hypot(out,ro),bodyIn:R-p.W/2,
    inDiff:Math.hypot(R-t,CAR.wb)-(R-t),outDiff:Math.hypot(R+t,CAR.wb)-(R+t),tail:Math.hypot(out,ro)-out};}
// 停止距離の計算値（空走 tr 秒＋制動 v²/2μg）
const stopDist=(kmh,mu=roadMu(),tr=1.0)=>{const v=kmh/3.6;return v*tr+v*v/(2*mu*9.8);};
// 速さに応じた、操作で切れる前輪の角度の上限（切れ角そのものではなく、曲がりにくさを含めて横向きの加速度で決める）
const steerCap=(v)=>Math.min(CAR.steerMax,Math.atan(CAR.latMax*CAR.wb*(1+CAR.under*v*v)/Math.max(v*v,0.01)));
const legacyCap=(v)=>Math.min(CAR.steerMax,Math.atan(6.5*CAR.wb/Math.max(v*v,0.01)));
resetPlayer=((f)=>function(...a){f(...a);Object.assign(PLAYER,{wb:CAR.wb,bp:0,th:0,vg:1,shiftT:0,pitch:0,roll:0,pv:0,rv:0,aLat:0,yaw:0,slip:0,absT:0,abs:false,wiper:0,rpm:CAR.idle});})(resetPlayer);
function updatePlayer(dt){const p=PLAYER;p.t+=dt;const fine=STAGE.fine;
  // ---- 入力（キーボード・タッチ・ゲームパッド・ハンドル型コントローラー：94_input.js） ----
  const I=DRV.read(dt,p);INPUT.acc=I.acc;INPUT.brk=I.brk;let steer;
  if(INPUT.auto){INPUT.acc=INPUT.auto.acc;INPUT.brk=INPUT.auto.brk;p.steerIn=INPUT.auto.steer;steer=Math.atan(Math.tan(INPUT.auto.steer*legacyCap(p.v))*(1+CAR.under*p.v*p.v));}
  else{p.steerIn=I.steer;steer=I.direct?I.steer*CAR.steerMax:I.steer*steerCap(p.v);}
  steer=clamp(steer,-CAR.steerMax,CAR.steerMax);if(FOUR.on)steer=fourSteer(p,steer,dt,I.direct);p.steerRate=(steer-(p.steer||0))/Math.max(dt,1e-3);p.steer=steer;p.swA=steer*CAR.ratio;
  // ウインカーの自動キャンセル（既存と同じ条件）
  if(p.blink){const sd=p.blink==='L'?-1:1;const turned=wrapA(p.h-(p.blinkH0!==undefined?p.blinkH0:p.h))*sd;const w=steer/steerCap(p.v);if(w*sd>0.3&&turned>0.9)p.blinkSteerPeak=1;if(p.blinkSteerPeak&&w*sd<0.12){p.blink=null;onPlayerAction('blinkAuto');}}
  // ---- 前後の動き ----
  let grade=0;const q0=p.loc;if(q0&&q0.kind==='road'){const al=Math.cos(wrapA(p.h-q0.road.at(q0.s).h));grade=q0.road.gradeAt(q0.s)*Math.sign(al||1);}p.grade=grade;
  const mu=p.muNow=roadMu(),v0=p.v,av=Math.abs(p.v),g=9.8;
  p.th+=(INPUT.acc-p.th)*Math.min(1,dt/0.12);p.bp+=(INPUT.brk-p.bp)*Math.min(1,dt/(INPUT.brk>p.bp?0.07:0.05));// アクセル・ブレーキの効き始めの遅れ
  let nx,nz,nh;if(FOUR.on){const q=fourStep(p,dt,steer,grade);nx=q.x;nz=q.z;nh=q.h;}// 四輪モデル（93f）。下は今までのモデル（classic）
  else{
  if(p.frozen||p.gear==='P'){p.v=0;p.abs=false;}
  else{const dir=p.gear==='R'?-1:1;const fwdV=p.v*dir;let F=0;
    if(p.engine&&!p.engineFault){const lim=Math.min(CAR.acc,CAR.pw/Math.max(av,1)),k=INPUT.auto?p.th*lerp(2.8,0.75,clamp(av/33,0,1)):Math.pow(p.th,0.95)*lim;
      F=dir*k*(p.shiftT>0?0.55:1);if(p.gear==='R'&&p.v<-4.5)F=0;
      if(fwdV<CAR.creepV)F=dir*Math.max(Math.abs(F),CAR.creep*clamp((CAR.creepV-fwdV)/0.6,0,1));}// クリープ：アクセルを踏まなくても、ごくゆっくり進む
    const coast=1-Math.min(1,p.th/0.12);const eb=av>2.5?coast*(0.28+0.18*CAR.gear[p.vg-1]/2)*clamp((av-2.5)/2,0,1):0;// エンジンブレーキ
    // タイヤが前後に使える力：曲がっている分だけ減る（摩擦の円）
    const gn=g*Math.cos(Math.atan(grade)),muL=Math.sqrt(Math.max(0.04,1-Math.pow(Math.min(0.98,Math.abs(p.aLat)/(mu*gn)),2)));
    const want=p.bp*CAR.brk;const cap=mu*gn*muL;p.abs=want>cap+0.05&&av>1.5;p.absT=p.abs?p.absT+dt:0;
    F=clamp(F,-cap,cap);const hold=Math.min(want,cap)+(p.pbrake?CAR.pb:0)+CAR.roll,res=hold+eb+CAR.aero*av*av;const G=F-g*Math.sin(Math.atan(grade));
    let v=p.v+G*dt;if(Math.abs(p.v)<0.02&&Math.abs(G)<=hold)v=0;else if(Math.abs(v)<=res*dt)v=Math.abs(G)>hold?v*0.5:0;else v-=Math.sign(v)*res*dt;
    if(p.v!==0&&v*p.v<0&&Math.abs(G)<=hold)v=0;p.v=v;}
  p.a=(p.v-v0)/Math.max(dt,1e-3);
  // ---- 曲がる動き：後輪の車軸を基準にした自転車モデル。前輪より後輪が内側を通る（内輪差）・後ろの角が外へ振れる ----
  let yr=p.v/(CAR.wb*(1+CAR.under*p.v*p.v))*Math.tan(steer);const grip=Math.sqrt(Math.max(0.1,Math.pow(mu*g*0.95,2)-Math.pow(Math.min(Math.abs(p.a),mu*g*0.9),2)));
  p.slip=0;if(Math.abs(p.v*yr)>grip){const k=grip/Math.abs(p.v*yr);p.slip=1-k;yr*=k;}// 曲がりきれず外へふくらむ
  p.yaw=yr;p.aLat=p.v*yr;nh=p.h+yr*dt;const b=rearAxle(p),f0=fwd(p.h),fm=fwd((p.h+nh)/2),f1=fwd(nh);
  nx=p.x-f0.x*b+fm.x*p.v*dt+f1.x*b;nz=p.z-f0.z*b+fm.z*p.v*dt+f1.z*b;}
  const hit=bodyHit(nx,nz,nh);
  if(!hit){p.x=nx;p.z=nz;p.h=wrapA(nh);}
  else{onCurb(hit,nx,nz);if(hit.solid){p.v=0;}
    else if(!bodyHit(nx,p.z,p.h)){p.x=nx;p.v*=0.6;}else if(!bodyHit(p.x,nz,p.h)){p.z=nz;p.v*=0.6;}else if(!bodyHit(p.x,p.z,nh)){p.h=wrapA(nh);p.v*=0.3;}else p.v*=-0.15;}
  if(FOUR.on)fourAfter(p,hit);
  p.odo+=Math.abs(p.v*dt);if(p.v<0)p.revDist=(p.revDist||0)-p.v*dt;
  const q=locate(p.x,p.z,p.y);p.loc=q;if(q)p.y+=((q.kind==='road'?q.road.yAt(q.s):q.y||0)-p.y)*Math.min(1,dt*12);
  // ---- 見る方向（既存と同じ） ----
  const lL=INPUT.lookL||p.t<(INPUT.lookUntilL||0),lR=INPUT.lookR||p.t<(INPUT.lookUntilR||0);const rev=p.gear==='R';
  const lk=rev&&lL?-2.6:rev&&lR?2.45:(lL?-1.25:0)+(lR?1.35:0)+INPUT.dragLook+(DRV.look||0);p.lookYaw+=(lk-p.lookYaw)*Math.min(1,dt*7);
  if(p.lookYaw<-0.9)p.lastLook.L=p.t;if(p.lookYaw>0.9)p.lastLook.R=p.t;if(Math.abs(p.lookYaw)>2.0)p.lastLook.B=p.t;
  // ---- 車体の傾き：ばねとダンパー（ブレーキで前が沈み、曲がると外へ傾く） ----
  if(FOUR.on){const on=REAL.sway!==false,s=FOUR.s;p.pitch=on&&s?s.th:0;p.roll=on&&s?s.ph:0;p.pv=p.rv=0;}/* 四輪モデル：ばねの計算の結果を見せるだけ。力には足さない */
  else if(REAL.sway!==false){const n=Math.max(1,Math.ceil(dt/0.017)),h=dt/n;for(let i=0;i<n;i++){p.pv+=(115*(clamp(p.a,-8,4)*0.0052-p.pitch)-8.5*p.pv)*h;p.pitch+=p.pv*h;p.rv+=(130*(clamp(p.aLat,-8,8)*0.0075-p.roll)-9.5*p.rv)*h;p.roll+=p.rv*h;}}else p.pitch=p.roll=p.pv=p.rv=0;
  // ---- 灯火 ----
  p.blinkT+=dt;const blink=(p.blinkT%0.8)<0.4;p.braking=INPUT.brk>0.05||(p.v===0&&p.gear!=='P'&&!p.pbrake&&INPUT.acc<0.02);
  setCarLights(p.model,{brake:p.braking,turnL:p.blink==='L'||p.hazard,turnR:p.blink==='R'||p.hazard,head:p.lights,blink,rev:p.gear==='R'});
  p.model.grp.position.set(p.x,p.y,p.z);p.model.grp.rotation.set(Math.atan(p.grade||0)+p.pitch,-p.h,p.roll,'YXZ');
  // ---- 変速とエンジンの回転（メーターと音） ----
  const wheel=av/(CAR.tyre*2*Math.PI)*60*CAR.fd;if(p.gear==='D'){const up=lerp(1750,5200,Math.pow(p.th,1.3)),dn=lerp(1050,2600,p.th);p.shiftT-=dt;const r=wheel*CAR.gear[p.vg-1];if(p.shiftT<-0.5){if(p.vg<6&&r>up){p.vg++;p.shiftT=0.22;}else if(p.vg>1&&r<dn&&wheel*CAR.gear[p.vg-2]<up*0.95){p.vg--;p.shiftT=0.18;}}}else{p.vg=1;p.shiftT=-1;}
  const on=p.gear==='D'||p.gear==='R';const conv=on?Math.max(CAR.idle+p.th*1500,wheel*(p.gear==='R'?3.4:CAR.gear[p.vg-1])+p.th*220):CAR.idle+INPUT.acc*2600;p.rpm+=(Math.min(6500,p.engineFault?0:conv)-p.rpm)*Math.min(1,dt*(p.shiftT>0?14:7));
  carState(dt);REC.tick(dt);}// 描画用の写し（93d）と運転の記録（93e）。車の動きは変えない
// ---- 当たり判定：車幅と全長の長方形。角だけでなく側面も調べる（左折で、前と後ろの角の間に縁石の角が入る場合） ----
const BODYPTS=[[1,1],[1,-1],[-1,1],[-1,-1],[0.62,1],[0.62,-1],[0.2,1],[0.2,-1],[-0.2,1],[-0.2,-1],[-0.62,1],[-0.62,-1],[1,0],[-1,0]];
function bodyHit(x,z,h){const p=PLAYER,f=fwd(h),r=rightV(h),l=p.L/2-0.05,w=p.W/2-0.05;for(const[a,b]of BODYPTS){const cx=x+f.x*l*a+r.x*w*b,cz=z+f.z*l*a+r.z*w*b;if(!isDrivable(cx,cz,p.y))return{x:cx,z:cz};}
  for(const o of NET.obst){if(!o.solid)continue;if(Math.abs(o.x-x)>8||Math.abs(o.z-z)>8)continue;if(obbOverlap({x,z,h,L:p.L,W:p.W},o))return{x:o.x,z:o.z,solid:true,obj:o};}return null;}
// 視点の揺れの強さ（0〜1）。車体の傾きの計算とは別に、項目ごとに弱めたり切ったりできる。いまは今まで通り 1（画面での調整は Phase 15A）
const CAMSW=Object.assign({pitch:1,roll:1},(()=>{const s=store('camsway'),o={};for(const k of['pitch','roll'])if(s&&typeof s[k]==='number')o[k]=clamp(s[k],0,1);return o;})());
// ---- 視点：車体と一緒に傾く。坂では車の向きに合わせる ----
placeCams=((f)=>function(dt){f(dt);const p=PLAYER,gr=Math.atan(p.grade||0);if(viewMode==='cockpit'){const t=gr+(p.pitch||0)*CAMSW.pitch,ro=(p.roll||0)*CAMSW.roll,fw=fwd(p.h),rt=rightV(p.h),c=camera.position,ly=c.y-(p.y||0),dx=c.x-p.x,dz=c.z-p.z,lx=dx*rt.x+dz*rt.z,lz=-(dx*fw.x+dz*fw.z);
      const y1=ly*Math.cos(t)-lz*Math.sin(t),z1=ly*Math.sin(t)+lz*Math.cos(t),x1=lx*Math.cos(ro)-ly*Math.sin(ro),y2=y1+lx*Math.sin(ro);c.set(p.x+rt.x*x1-fw.x*z1,(p.y||0)+y2,p.z+rt.z*x1-fw.z*z1);
      camera.rotation.x+=gr+t;camera.rotation.z+=ro;}
  cabCam(dt);/* 新しい運転席の座席の調整（93g。今までの運転席では何もしない） */
  MIR.rear.cam.rotation.x-=gr;MIR.L.cam.rotation.x-=gr;MIR.R.cam.rotation.x-=gr;})(placeCams);
