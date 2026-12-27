// ===== src/real/93g_cabin.js : 新しい運転席（Phase 15A の試験設定）へ渡す値・視点の調整・頭の動き・画面の切り替え =====
// 初めは今までの運転席（classic）。?cockpit=real／?cockpit=classic、または設定の画面で選ぶ（保存先は mdkreal_cabin）。URL の指定は保存しない
// ここは計算の値を読むだけで、車の動き・採点・乱数には触らない。形と描画は real/cabin.js（real を選んだときだけ読み込む）
function cabinMode(){const u=new URLSearchParams(location.search).get('cockpit');if(u==='real'||u==='classic')return u;return store('cabin')==='real'?'real':'classic';}
const SEAT_LIM={f:[-0.06,0.06],h:[-0.05,0.05],fov:[-6,6]},HEAD_K={off:0,weak:0.5,std:1};
function finishMode(){const u=new URLSearchParams(location.search).get('finish');if(u==='15b'||u==='15a')return u;return store('cabfin')==='15b'?'15b':'15a';}// 仕上げ（Phase 15B の試験設定）
const CABIN={want:cabinMode(),fin:finishMode(),seat:{f:0,h:0,fov:0},head:'off',refl:store('cabrefl')!==false,spd:store('cabspd')!==false,photo:false,hx:0,hz:0,live:false,last:null,moved:false,
  seatSet(o){for(const k in SEAT_LIM){const v=o&&+o[k];this.seat[k]=Number.isFinite(v)?clamp(v,SEAT_LIM[k][0],SEAT_LIM[k][1]):0;}},
  get on(){return!!REAL.gfx&&REAL.gfx.cabin==='real';}};
CABIN.seatSet(store('cabseat'));{const h=store('cabhead');if(h in HEAD_K)CABIN.head=h;}
// ---- 運転席に見せる車の状態は、ここだけで集める。項目ごとの元の変数・単位・符号は docs/real/16 の表 ----
// 位置・向き・ハンドル・傾き：PLAYER（描く間だけ 12A の補間ずみの値が入っている）。速さ・回転数：CARS.view（12A の描く時刻の値）。違反の直前の再生中は、記録から PLAYER に写した値だけを使う
const CABS={};
function cabState(){const p=PLAYER,c=CARS.view,fresh=!REAL.rp&&!REAL.compare&&c.seq===CARS.now.seq&&Math.abs(c.x-p.x)<3&&Math.abs(c.z-p.z)<3;
  return Object.assign(CABS,{x:p.x,y:p.y||0,z:p.z,h:p.h,grade:p.grade||0,pitch:p.pitch||0,roll:p.roll||0,swA:p.swA!==undefined?p.swA:p.steerIn*CAR.steerMax*CAR.ratio,v:fresh?c.v:p.v||0,rpm:(fresh?c.rpm:p.rpm)||0,
    gear:p.gear,blink:p.blink,hazard:!!p.hazard,blinkT:p.blinkT||0,belt:!!p.belt,lights:!!p.lights,pbrake:!!p.pbrake,abs:!!p.abs,wiper:p.wiper||0,src:REAL.rp?'replay':fresh?'live':'player'});}
// ---- 視点：座席の調整と、頭の動き（初めは切ってある）。placeCams（93_vehicle.js）の最後に呼ぶ。今までの運転席・ほかの視点では何もしない ----
function cabCam(dt){if(CABIN.note&&STAGE.running){CABIN.note=false;if(CABIN.on)toast('info','仕上げ15Bを読み込めませんでした',0,'15Aの運転席で続けます。運転と採点には影響しません。');else toast('info','新しい運転席を読み込めませんでした',0,'今までの運転席で続けます。運転と採点には影響しません。');}/* メニューでは見えないので、走り始めに出す */const p=PLAYER,on=CABIN.on&&viewMode==='cockpit',f0=REAL.fov0;if(f0){const f=on?f0+CABIN.seat.fov:f0;if(camera.fov!==f){camera.fov=f;camera.updateProjectionMatrix();}}if(!on){CABIN.live=false;return;}
  if(CABIN.photo&&Math.abs(p.v)>0.3)cabPhoto(false);
  // 頭の動き：加速度と反対向きに、なめらかに数cmずれるだけ。回転・周期的な揺れ・速さで変わる画角は使わない。車体の傾き（pitch・roll）は別に既にあるので足さない
  const k=HEAD_K[CABIN.head]*(REAL.rp||REAL.compare?0:1);let tx=0,tz=0;if(k){const c=CARS.now;tx=clamp(-c.aLat*0.0042,-0.024,0.024)*k;tz=clamp(c.a*0.0042,-0.024,0.024)*k;}
  const L=CABIN.last,jump=!CABIN.live||!L||STAGE.paused||dt>0.25||Math.hypot(p.x-L[0],p.z-L[1])>3||STAGE.idx!==L[2];/* 一時停止・再開・やり直し・再生の移動では、前の動きを引きつがない */
  if(!k){CABIN.hx=CABIN.hz=0;}else if(jump){CABIN.hx=tx;CABIN.hz=tz;}else{const e=1-Math.exp(-dt/0.18);CABIN.hx+=(tx-CABIN.hx)*e;CABIN.hz+=(tz-CABIN.hz)*e;}CABIN.live=!STAGE.paused;CABIN.last=[p.x,p.z,STAGE.idx];
  const f=CABIN.seat.f-CABIN.hz,h=CABIN.seat.h,x=CABIN.hx;if(f||h||x){const a=fwd(p.h),r=rightV(p.h),c=camera.position;c.x+=a.x*f+r.x*x;c.z+=a.z*f+r.z*x;c.y+=h+Math.tan(Math.atan(p.grade||0))*f;}}
// 狭い画面などで枠のミラーを出していなくても、車内の鏡が見えているあいだは映像を更新する（止まった映像を残さない）
function cabSees(k){const y=PLAYER.lookYaw;return CABIN.on&&(MIR_URL||REAL.mir)!=='frame'&&(k==='rear'||(k==='R'?y>-0.7:y<-0.25));}
// ---- 切り替え ----
function cabClass(){const b=document.body.classList;b.toggle('cabReal',CABIN.on);const weak=b.contains('touch')&&REAL.gfx&&REAL.gfx.stats().quality==='low';/* 小さい画面の低画質では文字盤が読みにくいので、画面の速度を必ず残す */b.toggle('cabNoSpd',CABIN.on&&!CABIN.spd&&!weak&&viewMode==='cockpit');}
function realCabin(m){CABIN.want=m==='real'?'real':'classic';REAL.cabin=CABIN.want;REAL.gfx.cabinReflect(CABIN.refl);return REAL.gfx.setCabin(CABIN.want==='real',CABIN.fin).then(r=>{if(CABIN.want==='real'&&(r!=='real'||CABIN.fin==='15b'&&REAL.gfx.finish!=='15b'))CABIN.note=true;if(r!=='real')cabPhoto(false);cabClass();return r;});}
// 撮影用：停車中だけ、画面の表示と枠のミラーを隠す（O キー）。走り出すと自動でもどる
function cabPhoto(on){CABIN.photo=!!on&&CABIN.on&&STAGE.running&&!STAGE.over&&Math.abs(PLAYER.v)<=0.3;document.body.classList.toggle('photo',CABIN.photo);}
window.addEventListener('keydown',(e)=>{if(e.code==='KeyO'&&!e.repeat&&!(e.target&&e.target.tagName==='INPUT')&&STAGE.running&&viewMode==='cockpit')cabPhoto(!CABIN.photo);});
// 設定の画面
function cabRows(){const r=(id,l,k,s)=>`<label class="opt" for="${id}"><span>${l}</span><input type="range" id="${id}" min="${SEAT_LIM[k][0]}" max="${SEAT_LIM[k][1]}" step="${s}" value="${CABIN.seat[k]}" style="width:min(180px,40vw)"></label>`;const c=(id,l,v)=>`<label class="opt" for="${id}"><span>${l}</span><input type="checkbox" id="${id}" ${v?'checked':''}></label>`;
  return`<label class="opt" for="sCab"><span>運転席<br><small style="font-weight:400;color:#4d5d55">新しい運転席は試験中です。車の動きと採点は変わりません</small></span><select id="sCab"><option value="classic">今までの運転席</option><option value="real">新しい運転席（試験中）</option></select></label><label class="opt" for="sFin"><span>新しい運転席の仕上げ<br><small style="font-weight:400;color:#4d5d55">15B は光と材質、画面の並べ方の試験です</small></span><select id="sFin"><option value="15a">15A</option><option value="15b">15B（試験中）</option></select></label><details class="rule"><summary>新しい運転席の調整<small>座席・頭の動き・映り込み</small></summary>${r('sSeatF','座席の前後（右で前へ）','f',0.01)}${r('sSeatH','座席の高さ（右で高く）','h',0.01)}${r('sSeatV','視野の広さ（右で広く）','fov',1)}<label class="opt" for="sHead"><span>加速・旋回での頭の動き<br><small style="font-weight:400;color:#4d5d55">酔いやすいときは「なし」</small></span><select id="sHead"><option value="off">なし</option><option value="weak">弱</option><option value="std">標準</option></select></label>${c('sRefl','フロントガラスの弱い映り込み',CABIN.refl)}${c('sSpd','画面の下にも速度とシフトを表示',CABIN.spd)}<div class="btnRow"><button class="ghost" id="bSeat0" type="button">座席をもとにもどす</button></div><p class="small">停車中に O キーを押すと、画面の表示を隠して撮影できます。走り出すと、もとにもどります。</p></details>`;}
function cabBind(){$('sCab').value=CABIN.want;$('sFin').value=CABIN.fin;$('sHead').value=CABIN.head;$('bSeat0').onclick=()=>{for(const i of['sSeatF','sSeatH','sSeatV'])$(i).value=0;};}
function cabSave(){CABIN.seatSet({f:$('sSeatF').value,h:$('sSeatH').value,fov:$('sSeatV').value});store('cabseat',CABIN.seat);CABIN.head=$('sHead').value;store('cabhead',CABIN.head);CABIN.refl=$('sRefl').checked;store('cabrefl',CABIN.refl);CABIN.spd=$('sSpd').checked;store('cabspd',CABIN.spd);const m=$('sCab').value,f=$('sFin').value;if(m!==CABIN.want||f!==CABIN.fin){if(m!==CABIN.want)store('cabin',m);if(f!==CABIN.fin){store('cabfin',f);CABIN.fin=f;}realCabin(m);}else{REAL.gfx.cabinReflect(CABIN.refl);cabClass();}}
