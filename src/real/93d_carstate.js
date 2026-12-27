// ===== src/real/93d_carstate.js : 車両の状態の参照口（REAL だけ） =====
// 描画・音・将来のハンドル型コントローラーは、PLAYER を直接見るかわりに REAL.car（描く時刻の値）か REAL.carNow（計算の最新の値）を読む。どちらも写しなので、書きかえても計算には影響しない
// 単位と符号：長さ m・角度 rad・速さ m/s・時間 s。x 東が＋、z 南が＋、y 上が＋。h は北が0、右回り（東）が＋。前＝(sin h, −cos h)、右＝(cos h, sin h)
//   steer 前輪の角度（右が＋、左右の平均）　swA ハンドルの角度（右が＋）　steerIn 操作の量 −1〜1　pitch 前上がりが＋　roll 右側が上がる向きが＋（右に曲がると左へ傾く）　grade 進む向きに上りが＋（高さ÷距離）
//   yawRate・aLat 右が＋　a 前向きが＋　v 前進が＋・後退が−　wheels は 左前・右前・左後・右後
// 注意：susp（ばねの縮み、縮むと＋）と車輪の回転は、いまの剛体モデルの傾き・速さから計算した表示用の値。輪ごとの荷重は計算していないので load は null
const CARS={num:['t','x','y','z','v','a','steer','steerIn','swA','grade','pitch','roll','yawRate','aLat','slip','rpm','acc','brk','throttle','brakeForce','odo'],ang:['h','lookYaw'],raw:['gear','ratio','abs','braking','blink','hazard','lights','belt','pbrake','wiper'],wh:['steer','spin','speed','susp'],n:0,last:null,
  make(){const s={seq:0,wheels:[]};for(let i=0;i<4;i++)s.wheels.push({name:['FL','FR','RL','RR'][i],right:(i%2?1:-1)*CAR.track/2,fwd:0,steer:0,spin:0,speed:0,susp:0,load:null});for(const k of[...this.num,...this.ang])s[k]=0;s.rear={x:0,z:0};s.L=0;s.W=0;s.wheelbase=CAR.wb;s.track=CAR.track;s.tyre=CAR.tyre;return s;}};
CARS.prev=CARS.make();CARS.now=CARS.make();CARS.view=CARS.make();
function carCopy(d,s){for(const k of CARS.num)d[k]=s[k];for(const k of CARS.ang)d[k]=s[k];for(const k of CARS.raw)d[k]=s[k];d.seq=s.seq;d.L=s.L;d.W=s.W;d.rear.x=s.rear.x;d.rear.z=s.rear.z;for(let i=0;i<4;i++){const a=d.wheels[i],b=s.wheels[i];a.fwd=b.fwd;for(const k of CARS.wh)a[k]=b[k];}}
// updatePlayer の最後に1回。dt は計算の長さ
function carState(dt){const p=PLAYER,s=CARS.now,b=rearAxle(p);carCopy(CARS.prev,s);s.seq++;CARS.last=CLK.tick;
  Object.assign(s,{t:p.t,x:p.x,y:p.y,z:p.z,h:p.h,v:p.v,a:p.a,steer:p.steer,steerIn:p.steerIn,swA:p.swA||0,grade:p.grade||0,pitch:p.pitch||0,roll:p.roll||0,yawRate:p.yaw||0,aLat:p.aLat||0,slip:p.slip||0,rpm:p.rpm,acc:INPUT.acc,brk:INPUT.brk,throttle:p.th,brakeForce:Math.min(p.bp*CAR.brk,(p.muNow||CAR.mu.dry)*9.8),odo:p.odo,lookYaw:p.lookYaw,gear:p.gear,ratio:p.vg,abs:!!p.abs,braking:!!p.braking,blink:p.blink,hazard:p.hazard,lights:p.lights,belt:p.belt,pbrake:p.pbrake,wiper:p.wiper||0,L:p.L,W:p.W});
  const f=fwd(p.h);s.rear.x=p.x-f.x*b;s.rear.z=p.z-f.z*b;const k=Math.tan(p.steer)/CAR.wb,yr=s.yawRate;
  for(let i=0;i<4;i++){const w=s.wheels[i],fr=i<2;w.fwd=fr?CAR.wb-b:-b;w.steer=fr?Math.atan(k*CAR.wb/(1-k*w.right)):0;const sx=p.v-yr*w.right,sy=fr?yr*CAR.wb:0;w.speed=(p.v<0?-1:1)*Math.hypot(sx,sy);w.spin+=w.speed/CAR.tyre*dt;w.susp=-(s.pitch*w.fwd)-s.roll*w.right;}}
// 描く時刻の値。k は前後2つの計算の間の位置（classic は常に1＝最新）
function carView(k){const a=CARS.prev,b=CARS.now,d=CARS.view;carCopy(d,b);if(k>=1||b.seq<2||Math.abs(a.x-b.x)>3||Math.abs(a.z-b.z)>3)return d;for(const n of CARS.num)d[n]=a[n]+(b[n]-a[n])*k;for(const n of CARS.ang)d[n]=a[n]+wrapA(b[n]-a[n])*k;d.rear.x=a.rear.x+(b.rear.x-a.rear.x)*k;d.rear.z=a.rear.z+(b.rear.z-a.rear.z)*k;for(let i=0;i<4;i++)for(const n of CARS.wh)d.wheels[i][n]=a.wheels[i][n]+(b.wheels[i][n]-a.wheels[i][n])*k;return d;}
