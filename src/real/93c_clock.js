// ===== src/real/93c_clock.js : 時間の進め方（REAL だけ。Phase 12A の試験設定） =====
// classic：今まで通り。描画1コマにつき1回、コマの長さ（最大0.05秒）だけ simStep を進める
// fixed  ：1/60秒ずつ simStep を進める。描画は前後2つの状態の間を補う。車・信号・交通・採点・できごと・直前10秒の記録は、すべて同じ simStep の中で進む
// 切り替え：?clock=fixed／?clock=classic、または設定の画面（保存先は mdkreal_clock）。初めは classic
const CLK={mode:(()=>{if(physMode()==='four')return'fixed';/* 四輪モデルは固定刻みだけ */const u=new URLSearchParams(location.search).get('clock');if(u==='fixed'||u==='classic')return u;return store('clock')==='fixed'?'fixed':'classic';})(),
  h:1/60,max:6,gap:0.5,// 1回の計算の長さ（秒）・描画1コマで追いつく上限の回数（0.1秒ぶん）・これより長いコマ（秒）は中断とみなし、追いつかずに捨てる
  acc:0,tick:0,done:0,frames:0,drop:0,gaps:0,most:0,dropAt:-9e9,dropRun:0,in:false,busy:false,slow:false,q:[],wa:0,hw:null,stT:0,on:false,
  live(){return this.mode==='fixed'&&STAGE.running&&!STAGE.over&&!STAGE.paused&&!window.__hold&&!this.in;},
  set(m){if(FOUR.on)m='fixed';if(m===this.mode)return;this.flush();this.mode=m;this.reset();},
  // 蓄積時間と、前の状態を捨てる（やり直し・中断・切り替え）
  reset(){this.acc=0;this.tick+=2;this.hw=null;this.wa=WHEEL.a;},
  // ---- 入力：起きた時刻をつけて並べ、その時刻をふくむ計算の直前に1回だけ使う ----
  push(e){this.attach();this.q.push(e);},
  // act() の入口（94_input.js）から呼ぶ。並べたら true
  hold(id,down){if(!this.live())return false;this.push({t:performance.now(),act:[id,down]});return true;},
  use(e){if(e.act)act(e.act[0],e.act[1]);else if(e.key)window.dispatchEvent(new KeyboardEvent(e.key,{code:e.code,repeat:e.repeat,bubbles:true,cancelable:true}));else if(e.hw)this.setHw(e.hw);},
  consume(end){while(this.q.length&&this.q[0].t<=end)this.use(this.q.shift());},
  // 一時停止・終了・切り替えのとき：残りを順番どおりに、すぐ使う
  flush(){const i=this.in;this.in=true;try{while(this.q.length)this.use(this.q.shift());}finally{this.in=i;}},
  getHw(){return{acc:!!INPUT.touchAcc,brk:!!INPUT.touchBrk,look:INPUT.dragLook,drag:!!WHEEL.drag(),wa:WHEEL.a};},
  setHw(s){INPUT.touchAcc=s.acc;INPUT.touchBrk=s.brk;INPUT.dragLook=s.look;if(s.drag||(this.hw&&this.hw.drag))this.wa=s.wa;this.hw=s;},
  attach(){if(this.on)return;this.on=true;const LK=['Space','ArrowUp','ArrowDown','ArrowLeft','ArrowRight'];
    for(const ty of['keydown','keyup'])window.addEventListener(ty,(e)=>{if(this.in||(e.target&&e.target.tagName==='INPUT'))return;if(e.code==='Escape'||e.code==='KeyV'){if(this.q.length)this.flush();return;}if(!this.live()){if(this.q.length)this.flush();return;}
      e.stopImmediatePropagation();if(LK.includes(e.code))e.preventDefault();this.push({t:e.timeStamp||performance.now(),key:ty,code:e.code,repeat:e.repeat});},true);
    // 画面のペダル・ハンドル・見回し：動かしたあとの状態を、時刻つきで並べる
    const P=(e)=>{if(!this.live())return;const s=this.getHw(),l=this.q.length&&[...this.q].reverse().find(q=>q.hw),b=l?l.hw:this.hw;if(b&&b.acc===s.acc&&b.brk===s.brk&&b.look===s.look&&b.drag===s.drag&&(!s.drag||b.wa===s.wa))return;this.push({t:e.timeStamp||performance.now(),hw:s});};
    for(const ty of['pointerdown','pointermove','pointerup','pointercancel'])window.addEventListener(ty,P);
    // フォーカスを失う・隠れる：既存の releaseInputs がすべて離すので、並んでいる入力も捨てる
    const X=()=>{this.q.length=0;this.reset();};window.addEventListener('blur',X);window.addEventListener('pagehide',X);document.addEventListener('visibilitychange',X);},
  // ---- 1回の計算 ----
  // ハンドル（画面）が手を離したあとに戻る動きは、既存では描画（updateHud）の中にある。ここでは計算の間隔で進める
  wheel(){const drag=this.hw?this.hw.drag:WHEEL.drag();if(!drag&&!(STAGE.fine&&Math.abs(PLAYER.v)<2.5)){this.wa*=Math.max(0,1-this.h*3.2);if(Math.abs(this.wa)<0.01)this.wa=0;}INPUT.touchSteer=document.body.classList.contains('touch')?this.wa/(Math.PI*0.95):null;},
  one(end){this.in=true;try{this.consume(end);if(STAGE.paused)return false;if(STAGE.running){this.wheel();}IPL.keep();simStep(this.h);this.tick++;this.done++;this.dropRun=0;return!STAGE.paused;}finally{this.in=false;}},
  // 描画1コマぶん（raw 秒）進める。now は、そのコマの時刻（performance.now と同じ基準の ms）。進めた回数を返す
  advance(raw,now){this.attach();this.frames++;if(STAGE.time<this.stT)this.reset();this.stT=STAGE.time;if(!(raw>0))raw=0;
    if(raw>this.gap){const n=this.slow?this.max:1;this.slow=true;this.gaps++;this.lost(raw-n*this.h+this.acc,now);this.acc=0;raw=n*this.h+1e-9;}else this.slow=false;/* 長い中断のあとは1回だけ。続けて遅いときは中断ではなく遅い端末なので、上限まで進める */
    this.acc+=raw;let n=Math.floor(this.acc/this.h+1e-6);if(n>this.max){const d=(n-this.max)*this.h;this.lost(d,now);this.acc-=d;n=this.max;}
    const pend=this.q.some(e=>e.hw),hw1=pend||!this.hw?this.getHw():null;if(!pend||!this.hw)this.setHw(this.getHw());else this.setHw(this.hw);// まだ使っていない操作があるときは、使った所までの状態から始める
    let i=0;for(;i<n;i++){this.acc=Math.max(0,this.acc-this.h);if(!this.one(now-this.acc*1000)){this.acc=0;i++;break;}if(STAGE.time<this.stT){this.reset();break;}this.stT=STAGE.time;}
    if(pend&&this.q.some(e=>e.hw)){INPUT.touchAcc=hw1.acc;INPUT.touchBrk=hw1.brk;INPUT.dragLook=hw1.look;}this.most=Math.max(this.most,i);return i;},
  lost(d,now){this.drop+=d;this.dropRun+=d;this.dropAt=now;},
  // 描画なしで1コマぶん進める（計測・試験用）。本番の frame と同じ道を通る
  sim(raw,now){if(this.mode==='fixed')return this.advance(raw,now);simStep(Math.min(0.05,Math.max(0.001,raw)));return 1;},
  info(){return{mode:this.mode,hz:Math.round(1/this.h),ticks:this.done,frames:this.frames,droppedSec:Math.round(this.drop*1000)/1000,gaps:this.gaps,maxPerFrame:this.most};},
  // 追いつけずに捨てた時間があるときだけ、画面に出す
  badge(now){let e=$('clkLag');const show=this.mode==='fixed'&&STAGE.running&&!STAGE.paused&&!STAGE.over&&now-this.dropAt<2000&&this.drop>=0.1;if(!show){if(e&&!e.hidden)e.hidden=true;return;}if(!e){e=document.createElement('div');e.id='clkLag';document.body.appendChild(e);}e.hidden=false;const t=`処理が遅れています（合計 ${this.drop.toFixed(1)}秒ぶん、ゲームの時間が遅れました）`;if(e.textContent!==t)e.textContent=t;}};
// ---- 描画の間を補う：描く間だけ位置を入れかえ、描き終えたら正確な値にもどす（計算の結果は変えない） ----
const IPL={P:['x','y','z','pitch','roll','steer','steerIn','swA','grade'],A:['h','lookYaw'],un:[],
  mark(o,k,g){const s=o._ip||(o._ip={n:-1,a:{},b:{}});s.n=CLK.tick;s.a.x=k.x;s.a.y=k.y;s.a.z=k.z;s.a.h=g;return s;},
  // 計算の前に、いまの位置を控える
  keep(){const p=PLAYER;if(p){const s=p._ip||(p._ip={n:-1,a:{},b:{}});s.n=CLK.tick;for(const k of this.P)s.a[k]=p[k]||0;for(const k of this.A)s.a[k]=p[k]||0;const G=p.model.grp;this.mark(G,G.position,G.rotation.y).a.rx=G.rotation.x;G._ip.a.rz=G.rotation.z;}
    for(const v of VEH){const g=v.m.grp;this.mark(g,g.position,g.rotation.y);}for(const q of PEDS)if(q.vis)this.mark(q,q,q.h);},
  ok(o,q){const s=o._ip;return s&&s.n===CLK.tick-1&&Math.abs(s.a.x-q.x)<3&&Math.abs(s.a.z-q.z)<3?s:null;},// 直前の計算の前に控えたものだけを使う。瞬間移動は補わない
  lerp(k){this.un.length=0;const L=(a,b)=>a+(b-a)*k,H=(a,b)=>a+wrapA(b-a)*k;const p=PLAYER,s=this.ok(p,p);
    if(s){for(const n of this.P){s.b[n]=p[n];p[n]=L(s.a[n],p[n]||0);}for(const n of this.A){s.b[n]=p[n];p[n]=H(s.a[n],p[n]||0);}this.un.push(()=>{for(const n of this.P)p[n]=s.b[n];for(const n of this.A)p[n]=s.b[n];});}
    const G=(g,all)=>{const q=this.ok(g,g.position);if(!q)return;const o=g.position,r=g.rotation;q.b.x=o.x;q.b.y=o.y;q.b.z=o.z;q.b.h=r.y;q.g=all;o.set(L(q.a.x,o.x),L(q.a.y,o.y),L(q.a.z,o.z));r.y=H(q.a.h,r.y);if(all){q.b.rx=r.x;q.b.rz=r.z;r.x=L(q.a.rx,r.x);r.z=L(q.a.rz,r.z);}this.un.push(g);};
    if(p)G(p.model.grp,true);for(const v of VEH)if(!v.hidden)G(v.m.grp,false);
    for(const q of PEDS){if(!q.vis)continue;const w=this.ok(q,q);if(!w)continue;w.b.x=q.x;w.b.y=q.y;w.b.z=q.z;w.b.h=q.h;q.x=L(w.a.x,q.x);q.y=L(w.a.y,q.y);q.z=L(w.a.z,q.z);q.h=H(w.a.h,q.h);this.un.push(q);}},
  back(){for(const o of this.un){if(typeof o==='function'){o();continue;}const b=o._ip.b;if(o.position){o.position.set(b.x,b.y,b.z);o.rotation.y=b.h;if(o._ip.g){o.rotation.x=b.rx;o.rotation.z=b.rz;}}else{o.x=b.x;o.y=b.y;o.z=b.z;o.h=b.h;}}this.un.length=0;}};
// ---- メインループ：classic は既存の frame をそのまま呼ぶ。fixed は先に計算を進め、既存の frame の中の simStep は止める（98_review.js の simStep の入口で CLK.busy を見る） ----
frame=((f)=>function(now){const j0=performance.now();if(CLK.mode!=='fixed'||window.__hold){f(now);carView(1);REAL.js=[REAL.js?REAL.js[1]:0,performance.now()-j0];return;}
  const raw=last?(now-last)/1000:0;if(!STAGE.paused)CLK.advance(raw,now);else if(CLK.q.length)CLK.flush();
  const a=clamp(CLK.acc/CLK.h,0,1),mid=!REAL.rp&&!REAL.compare&&!REAL.free;carView(a);CLK.busy=true;try{if(mid)IPL.lerp(a);f(now);}finally{CLK.busy=false;IPL.back();}
  if(STAGE.running){if(!WHEEL.drag())WHEEL.a=CLK.wa;INPUT.touchSteer=document.body.classList.contains('touch')?CLK.wa/(Math.PI*0.95):null;}CLK.badge(now);REAL.js=[REAL.js?REAL.js[1]:0,performance.now()-j0];/* 1コマの処理の時間（計測用。直前と今のコマ） */})(frame);
function realClock(m){CLK.set(m==='fixed'?'fixed':'classic');}
