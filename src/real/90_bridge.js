// ===== src/real/90_bridge.js : 「西新宿 REAL」— 既存のゲーム（src/js）と新しい描画（real/*.js）のつなぎ =====
// real.html だけに入る（index.html には入らない）。既存の処理は書き換えず、同じ名前の関数を後から定義して差し替える
// （同じ関数の中では、あとに書いた function が有効になる）。道路網・交通・信号・採点・操作・HUD は既存のものがそのまま動く。
//
// ---- 保存：既存のゲームの記録（mdk_…）には書き込まない ----
function store(k,v){const K='mdkreal_'+(k==='mdk_best'&&physMode()==='four'?'four_':'')+k;/* 四輪モデル（試験）の最高記録は分ける */try{if(v===undefined){if(k==='mdk_guide_seen'&&REAL.bench)return 1;/* 自動計測では操作の説明を出さない */let s=localStorage.getItem(K);if(s===null&&(k==='mdk_settings'||k==='mdk_guide_seen'))s=localStorage.getItem(k);/* 初めてのときだけ既存の設定を読む（読むだけ） */return s?JSON.parse(s):null;}
    localStorage.setItem(K,JSON.stringify(v));}catch(e){return null;}}
// ---- 既存の描画（three.js r128 の WebGLRenderer）は作らない：形と位置のデータだけを使う ----
if(typeof THREE!=='undefined'){
  THREE.WebGLRenderer=function(o){const cv=o.canvas;const info={render:{calls:0,triangles:0},memory:{}};
    Object.assign(this,{domElement:cv,capabilities:{getMaxAnisotropy:()=>8},shadowMap:{},info,autoClear:true,getContext:()=>({isContextLost:()=>false})});
    for(const k of['setPixelRatio','setSize','setRenderTarget','setScissorTest','setScissor','setViewport','setClearColor','clearDepth','render'])this[k]=()=>{};};
  THREE.PMREMGenerator=function(){this.fromScene=()=>({texture:null,dispose(){}});this.dispose=()=>{};};}
function visualEnhance(){VIS.q='real';}
function visualEnv(){}
function adaptRes(dt){if(REAL.gfx)REAL.gfx.adapt(dt);}
const REAL={gfx:null,trees:[],shrubs:[],lamps:[],compare:null,q:'auto',fps:0};
const REAL_Q=['auto','ultra','high','mid','low'];
function realQuality(){const u=new URLSearchParams(location.search).get('q');let q=REAL_Q.includes(u)?u:store('quality');if(!REAL_Q.includes(q))q='auto';REAL.q=q;
  if(q!=='auto')return q;const coarse=matchMedia('(pointer:coarse)').matches,small=Math.min(screen.width,screen.height)<900;return coarse&&small?'low':coarse?'mid':'high';}
// ---- 起動：地図データと新しい描画の両方がそろってから ----
function boot(data){const msg=(t)=>{$('loadMsg').textContent=t;};
  if(typeof THREE==='undefined'){bootFail('three');return;}
  if(!webglOK()){bootFail('webgl');return;}
  msg((RG.id?window.REAL_REGIONS.find(r=>r.id===RG.id).name:'西新宿')+'の地図を読み込んでいます…');
  const fail=(t)=>{const e=$('loadMsg');e.className='bootErr';e.innerHTML='<b>西新宿 REAL を始められませんでした</b><p></p><p><a href="index.html">もとのゲームへもどる</a></p>';e.querySelector('p').textContent=t;};
  const gfx=new Promise(r=>{if(window.REALGFX)r();else window.addEventListener('realgfx',()=>r(),{once:true});});
  const map=new Promise(r=>{if(shinjukuEnsure(ok=>r(ok)))r(true);});
  const plat=gfx.then(()=>window.REALGFX.loadManifest&&!RG.id?window.REALGFX.loadManifest():null).then(m=>{REAL.plateau=m;});
  Promise.all([gfx,map,plat]).then(([,ok])=>{
    if(!ok){fail(location.protocol==='file:'?'ファイルを直接開いた状態では使えません。README の手順でローカルサーバーを起動して開いてください。':'地図データ（assets/maps/shinjuku.json）を読み込めませんでした。通信の状態を確かめて、再読み込みしてください。');return;}
    if(RG.id)regionReady();if(window.REALGFX.error){fail('新しい描画を読み込めませんでした（'+window.REALGFX.error+'）。ブラウザを新しい版にしてお試しください。');return;}
    msg('街並みを作っています…');setTimeout(()=>{bootLegacy(data);if(!$('loadMsg').classList.contains('bootErr'))realReady();},30);});}
// 地面の高さの段（車道 0、歩道など 0.15）。接地の影が縁石の下へ張り出さないかを調べるためだけに使う
function realLevel(x,z){const q=locate(x,z);if(!q)return 0.15;if(q.kind==='node')return!q.node.poly||pointInPoly(q.node.poly,x,z)?0:0.15;return['lane','shoulder','median'].includes(q.band)?0:0.15;}
// 既存の boot の最後（showMenu など）が済んだあと
function realReady(){
  try{const q=realQuality();const t0=performance.now();
    REAL.gfx=window.REALGFX.create({canvas:$('gl'),quality:q,legacy:{THREE,scene:()=>scene,camera:()=>camera,MAT,skip:()=>[skyMesh,rainMesh,cockpit],player:()=>PLAYER,VEH,SIGLAMP,view:()=>viewMode,mirrors:MIR,attrToFloat,lightMats:LIGHTMATS,PEDS,vehicle:()=>CARS.view,cabin:cabState,pedVar:()=>PEDVAR,level:realLevel},
      map:{data:Object.assign({},SHINJUKU.data,{buildings:SHINJUKU.data.buildings.concat(PR.houses)}),trees:REAL.trees,shrubs:REAL.shrubs,lamps:REAL.lamps,deck:REAL.deck,zone:REAL_ZONE,road:realRoadDist,plain:REAL.mart?[REAL.mart]:[],boards:{canvas:boardCanvas(),uv:BOARD.uv},plateau:REAL.plateau,region:RG.id?{base:RG.base,data:RG.data}:null},mirrorEls:{rear:$('mirRear'),L:$('mirL'),R:$('mirR'),cam:$('rearCam')},mini:$('mini')});
    REAL.loadMs=performance.now()-t0;REAL.lookReady=REAL.gfx.setLook(REAL.look==='new');realMir(REAL.mir);REAL.cabinReady=realCabin(CABIN.want);REAL.streetReady=realStreetMode(STREET.want);realFps(REAL.fps60);if(REAL.plateau){const m=$('loadMsg'),end=()=>{m.hidden=true;};m.hidden=false;m.textContent='実在の建物を読み込んでいます…（約40MB）';REAL.gfx.city.ready.then(end,end);setTimeout(end,30000);}ENV.q=q==='ultra'?'high':q;resizeView();realParams();
    window.__real={REAL,STREET,PERF,streetMode:realStreetMode,POLES,PG,polesAudit,TAI,streetInfo,gfx:REAL.gfx,cams:REAL_CAMS,fixedCam:realFixedCam,compare:realCompare,stats:()=>REAL.gfx.stats()};}
  catch(e){console.error(e);$('ov').hidden=true;const m=$('loadMsg');m.hidden=false;m.className='bootErr';m.innerHTML='<b>描画の準備に失敗しました</b><p></p><p><a href="index.html">もとのゲームへもどる</a></p>';m.querySelector('p').textContent=String(e&&e.message||e);}}
function resizeView(){let w=window.innerWidth,h=window.innerHeight;const cv=$('gl');
  if(REAL.compare){const a=16/9;if(w/h>a)w=Math.round(h*a);else h=Math.round(w/a);cv.style.width=w+'px';cv.style.height=h+'px';cv.style.left=(window.innerWidth-w)/2+'px';cv.style.top=(window.innerHeight-h)/2+'px';cv.style.inset='auto';cv.style.left=Math.round((window.innerWidth-w)/2)+'px';cv.style.top=Math.round((window.innerHeight-h)/2)+'px';}
  else cv.style.cssText='';
  camera.aspect=w/h;camera.fov=w/h>=1.5?58:w/h>=1.1?64:78;REAL.fov0=camera.fov;camera.updateProjectionMatrix();
  for(const k in MIR){const r=MIR[k].el?MIR[k].el.getBoundingClientRect():null;if(r&&r.width>0){MIR[k].cam.aspect=r.width/r.height;MIR[k].cam.updateProjectionMatrix();}}
  if(REAL.gfx)REAL.gfx.resize(w,h);if(REAL.compare)realCompareLayout();}
let mirPhase=0;
function renderAll(showMirrors){if(!REAL.gfx)return;const list=[];const camOn=MIR.cam.el&&!MIR.cam.el.hidden;
  if(REAL.compare){realPlaceCompare();REAL.gfx.render({mirrors:[],update:['rear','L','R'],cockpit:true});return;}
  if(REAL.rp){replayFrame();const ck=RP.view==='cockpit';mirPhase++;REAL.gfx.render({mirrors:[],update:ck?[['rear','L','R'][mirPhase%3]]:[],cockpit:ck,player:!ck});return;}// 違反の直前の再生
  // ミラーの場所（REAL.mir）：both 両方・cabin 車内だけ・frame 画面の枠だけ。車内だけのときも、左のドアミラーは前を向くと視界に入らないので枠を残す
  seatTick();const live=[];mirPhase++;if(showMirrors){for(const k of['rear','L','R']){const el=MIR[k].el&&!MIR[k].el.hidden,cab=(MIR_URL||REAL.mir)==='cabin'&&k!=='L'||seatHides(k);if(el&&!cab)list.push(k);if(el||cab||cabSees(k))live.push(k);}}if(camOn){list.push('cam');live.push('cam');}
  const upd=live.filter(k=>k==='cam'||(k==='rear')===(mirPhase%2===0)&&(k==='rear'||(k==='L')===(mirPhase%4===1)));
  if(CABIN.on&&SEAT.prime>0&&showMirrors){SEAT.prime--;for(const k of['rear','L','R'])if(!upd.includes(k)&&REAL.mir!=='frame')upd.push(k);}/* 始めの2コマは3枚とも描き、黒い鏡を見せない */
  if(REAL.free){const c=REAL.free;camera.position.set(c.x,c.y,c.z);camera.lookAt(c.tx,c.ty,c.tz);const f0=camera.fov;camera.fov=c.fov||50;camera.updateProjectionMatrix();REAL.gfx.render({mirrors:[],update:[],cockpit:false,player:!!c.player});camera.fov=f0;camera.updateProjectionMatrix();return;}// 確認用の自由な視点
  if(!STAGE.running&&!STAGE.over)realMenuCam();
  else if(viewMode==='cockpit'&&Math.abs(PLAYER.lookYaw)<1.2)camera.rotation.x+=0.045;// 前方の見える範囲を少し広げる（見た目だけ）
  REAL.gfx.render({mirrors:list,update:upd,cockpit:STAGE.running&&viewMode==='cockpit',player:STAGE.running&&viewMode!=='cockpit'});}
// メニューの背景：コースの中をゆっくり進む視点
function realMenuCam(){const t=performance.now()/1000;const c=RG.id&&RG.data.courses[0].start;const a=c?sjPoseAlong(c,(t*3)%120):realPose('東通り',-520,-150+((t*3)%250),'S');if(!a)return;camera.position.set(a.x+3.2,2.4,a.z);camera.rotation.set(0.05,-a.h+Math.sin(t*0.07)*0.12,0);}
