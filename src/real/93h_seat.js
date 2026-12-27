// ===== src/real/93h_seat.js : 運転席優先の画面（Phase 15B の試験設定）。車内の鏡で読めるときは、同じ映像の枠を画面に重ねない =====
// ミラーの場所「運転席優先」（seat）：鏡が画面に入っている割合・大きさ・画面の案内との重なりを調べ、足りないときだけ枠を出す
// 15b で、ミラーの場所を自分で選んでいない人だけ、初めから seat になる。「両方」などを選んだ人の設定は変えない。?mirror=seat|both|cabin|frame は保存しない
const MIR_URL=(m=>['seat','both','cabin','frame'].includes(m)?m:null)(new URLSearchParams(location.search).get('mirror'));
const SEAT={aux:{rear:true,L:true,R:true},t:{rear:0,L:0,R:0},score:{},key:'',boxes:[],bt:-1e9,prime:0,fresh:0,
  on(){return CABIN.on&&REAL.gfx.finish==='15b';},
  mode(){return MIR_URL||REAL.mir;},
  active(){return this.on()&&viewMode==='cockpit'&&(this.mode()==='seat'||!MIR_URL&&store('mir')===null)&&SETTINGS.mirrors;}};
// 鏡の面を 7×3 の点で調べる：画面に入り、案内の枠に隠れていない点の割合と、画面での大きさ（px）
function seatScore(k){const m=REAL.gfx.cabinObj().mirrors;if(!m||!m[k]||!REAL.gfx.mirrorReady(k))return{v:0,w:0,h:0};const c=REAL.gfx.cam,V=SEAT.v3||(SEAT.v3=m[k].position.clone()),W=innerWidth,H=innerHeight,o=m[k].geometry.boundingBox||(m[k].geometry.computeBoundingBox(),m[k].geometry.boundingBox);let n=0,x0=1e9,x1=-1e9,y0=1e9,y1=-1e9;
  for(let i=0;i<7;i++)for(let j=0;j<3;j++){V.set(o.min.x+(o.max.x-o.min.x)*(i+.5)/7,o.min.y+(o.max.y-o.min.y)*(j+.5)/3,0).applyMatrix4(m[k].matrixWorld).applyMatrix4(c.matrixWorldInverse);if(V.z>-.05)continue;V.applyMatrix4(c.projectionMatrix);const x=(V.x*.5+.5)*W,y=(.5-V.y*.5)*H;x0=Math.min(x0,x);x1=Math.max(x1,x);y0=Math.min(y0,y);y1=Math.max(y1,y);if(x<4||x>W-4||y<4||y>H-4)continue;if(SEAT.boxes.some(b=>x>b[0]&&x<b[2]&&y>b[1]&&y<b[3]))continue;n++;}
  return{v:n/21,w:(x1-x0)*7/6,h:(y1-y0)*3/2};}
function seatTick(){const now=performance.now(),a=SEAT.active(),key=STAGE.idx+'|'+viewMode+'|'+a+'|'+SEAT.on()+'|'+Math.round(STAGE.time<.2?0:1)+'|'+innerWidth+'x'+innerHeight,first=key!==SEAT.key;document.body.classList.toggle('seat15',SEAT.on()&&viewMode==='cockpit'&&STAGE.running);document.body.classList.toggle('seatLR',a&&PLAYER.lookYaw>.7&&PLAYER.lookYaw<1.9);if(first){SEAT.key=key;SEAT.bt=-1e9;SEAT.prime=2;SEAT.fresh=4;}else if(SEAT.fresh>0)SEAT.fresh--;
  if(!a){for(const k in SEAT.aux)SEAT.aux[k]=true;}
  else{if(now-SEAT.bt>400){SEAT.bt=now;SEAT.boxes=['stageChip','nav','mini','scoreBox','cluster','ctrlBar','btnCam','btnSound','btnPause','pedAcc','pedBrake','touchL'].map($).filter(e=>e&&e.offsetParent!==null).map(e=>{const r=e.getBoundingClientRect();return[r.left,r.top,r.right,r.bottom];});}
    for(const k in SEAT.aux){const s=SEAT.score[k]=seatScore(k),need=k==='rear'?[150,38]:[110,60],ok=s.v>=.85&&s.w>=need[0]&&s.h>=need[1],bad=s.v<.66||s.w<need[0]*.88||s.h<need[1]*.88;const want=SEAT.aux[k]?!ok:bad;/* 境目では今の状態を保つ */
      if(SEAT.fresh>0&&REAL.gfx.mirrorReady(k)){SEAT.aux[k]=!ok;SEAT.t[k]=0;}else if(want===SEAT.aux[k])SEAT.t[k]=0;else{if(!SEAT.t[k])SEAT.t[k]=now;if(now-SEAT.t[k]>=(want?120:700)){SEAT.aux[k]=want;SEAT.t[k]=0;}}}}
  for(const k in SEAT.aux)document.body.classList.toggle('noAux'+k,a&&!SEAT.aux[k]);}
const seatHides=(k)=>!SEAT.aux[k]&&SEAT.active();
