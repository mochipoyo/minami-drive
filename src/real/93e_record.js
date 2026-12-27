// ===== src/real/93e_record.js : 運転の記録と再生（REAL だけ。?rec=1 か試験の道具から使う。ふだんは何もしない） =====
// 記録の時刻 t は、教習を始めてから進んだゲームの時間（秒）。計算1回ぶんの長さを足したもので、画面の時計ではない
// 入力：[t,'drive',アクセル0〜1,ブレーキ0〜1,ハンドル,角度を直接指定するか]（次の行まで同じ値を保つ）、[t,'act',ボタンの名前,押した/離した]
// 停止の決め方：|v| ≤ 0.05 m/s が 0.3 秒続いたら停止とみなし、停止の時刻と位置は、その0.3秒の始まりとする
const REC={schema:'minami-drive-log/1',STOPV:0.05,STOPT:0.3,FORCE:0.5,// FORCE：制動力が発生したとみなす、ブレーキの減速度（m/s²）
  t:0,rec:null,src:null,i:0,cur:null,log:null,every:0.1,step:0,
  // 走った記録（軌跡・できごと）を取り始める
  begin(meta={}){const p=PLAYER;p.t=0;p.blinkT=0;p.lastLook={L:-99,R:-99,B:-99};this.t=0;this.step=0;this.log=Object.assign({schema:this.schema,build:window.REAL_BUILD||null,stage:STAGES[STAGE.idx].id,seed:REAL.seed,env:STAGES[STAGE.idx].env,clock:CLK.mode,hz:CLK.mode==='fixed'?Math.round(1/CLK.h):null,look:REAL.look,phys:REAL.phys,
      start:{x:p.x,y:p.y,z:p.z,h:p.h,v:p.v,gear:p.gear,belt:p.belt,pbrake:p.pbrake},inputs:[],cols:['t','x','z','h','v','a','steer','acc','brk','brakeForce','odo','grade','rearX','rearZ','foX','foZ'],rows:[],events:[]},meta);this.nl=J.log.length;this.nh=HZ.log.length;this.until=null;this.done=false;this.next=0;this.lastIn='';this.S={brk:null,force:null,still:null,stop:null,v0:0,peak:0};this.on=true;return this.log;},
  end(){const l=this.log;if(!l)return null;this.on=false;this.src=null;this.until=null;const p=PLAYER;this.row();l.result={t:rd(this.t,6),steps:this.step,x:p.x,z:p.z,h:p.h,v:p.v,odo:p.odo,score:J.score,major:!!J.major,over:STAGE.over,log:J.log.map(q=>[q.id,rd(q.t,4)]),hazards:HZ.log.map(q=>[q.k||q.id||'',q.ok===undefined?null:q.ok])};return l;},
  play(inputs,until=null){this.until=until;this.done=false;this.src=inputs.slice().sort((a,b)=>a[0]-b[0]);this.i=0;this.cur={acc:0,brk:0,steer:0,direct:false};},
  // DRV.read の入口：再生中は、その時刻までの行を順に使う。各行は1回だけ
  feed(){if(!this.src)return null;while(this.i<this.src.length&&this.src[this.i][0]<=this.t+1e-6){const e=this.src[this.i++];if(e[1]==='drive')this.cur={acc:e[2],brk:e[3],steer:e[4],direct:!!e[5]};else if(e[1]==='act'){const q=CLK.in;CLK.in=true;try{act(e[2],e[3]);}finally{CLK.in=q;}}}DRV.look=0;return Object.assign({},this.cur);},
  noteDrive(r){if(!this.on||INPUT.auto)return;const v=[r.acc,r.brk,r.steer,r.direct?1:0],k=v.join();if(k!==this.lastIn){this.lastIn=k;this.log.inputs.push([this.t,'drive',...v]);}},
  noteAct(id,down){if(this.on)this.log.inputs.push([this.t,'act',id,!!down]);},
  ev(k,o){this.log.events.push(Object.assign({k,t:rd(this.t,6)},o));},
  row(){const s=CARS.now,w=turnRadiiSide(s);this.log.rows.push([rd(this.t,4),s.x,s.z,s.h,s.v,s.a,s.steer,s.acc,s.brk,s.brakeForce,s.odo,s.grade,s.rear.x,s.rear.z,w.x,w.z].map(q=>rd(q,5)));},
  // updatePlayer の最後（carState のあと）に1回
  tick(dt){if(!this.on)return;const p=PLAYER,S=this.S,b=Math.min(p.bp*CAR.brk,(p.muNow||1)*9.8),av=Math.abs(p.v),t0=this.t,v0=S.pv===undefined?av:S.pv,o0=p.odo-av*dt;S.pv=av;this.t+=dt;this.step++;
    if(this.t>=this.next-1e-6){this.next+=this.every;this.row();}
    if(INPUT.brk>0.01&&!S.brk&&av>this.STOPV){S.brk={t:t0,odo:o0,v:v0};this.log.events.push({k:'brakeInput',t:rd(t0,6),v:rd(v0,4),odo:rd(o0,4)});}// 踏んだのは、この計算の始まり
    if(S.brk&&!S.force&&b>=this.FORCE){S.force={t:this.t,odo:p.odo,v:p.v};this.ev('brakeForce',{v:rd(p.v,4),odo:rd(p.odo,4)});}
    if(S.force&&!S.full&&b>=0.9*Math.min(INPUT.brk*CAR.brk,(p.muNow||1)*9.8)){S.full=1;this.ev('brakeFull',{v:rd(p.v,4),odo:rd(p.odo,4)});}
    if(INPUT.brk<=0.01&&av>1){S.brk=S.force=S.full=null;}
    if(p.abs!==S.abs){S.abs=p.abs;if(p.abs)this.ev('abs',{});}
    if(av<=this.STOPV){if(!S.still)S.still={t:this.t,odo:p.odo,x:p.x,z:p.z};if(!S.stop&&this.t-S.still.t>=this.STOPT-1e-6){S.stop=S.still;const o={t:rd(S.still.t,6),x:rd(S.still.x,4),z:rd(S.still.z,4),odo:rd(S.still.odo,4)};if(S.brk)Object.assign(o,{fromInput:rd(S.still.odo-S.brk.odo,4),fromInputSec:rd(S.still.t-S.brk.t,4),v0:rd(S.brk.v,4)});if(S.force)Object.assign(o,{fromForce:rd(S.still.odo-S.force.odo,4),fromForceSec:rd(S.still.t-S.force.t,4)});this.ev('stop',o);}}
    else{if(S.stop){this.ev('start',{});S.brk=S.force=S.full=null;}S.still=S.stop=null;}
    if(p.gear!==S.gear){if(S.gear!==undefined)this.ev('gear',{to:p.gear});S.gear=p.gear;}},
  // simStep の最後：採点の記録に増えたものを、同じ時刻で書く
  judge(){if(!this.on)return;while(this.nl<J.log.length){const q=J.log[this.nl++];this.ev('violate',{id:q.id});}if(HZ.log.length!==this.nh){this.nh=HZ.log.length;if(this.nh)this.ev('hazard',{n:this.nh});}
    if(this.until!==null&&this.t>=this.until-1e-6){this.until=null;this.done=true;STAGE.paused=true;}}};// 再生：記録と同じ時刻で止める
const rd=(v,n)=>typeof v==='number'&&isFinite(v)?Math.round(v*10**n)/10**n:v;
// 外側の前輪の位置（右に切っていれば左前、左に切っていれば右前）
function turnRadiiSide(s){const w=s.wheels[s.steer>=0?0:1],f=fwd(s.h),r=rightV(s.h);return{x:s.x+f.x*w.fwd+r.x*w.right,z:s.z+f.z*w.fwd+r.z*w.right};}
// ---- 運転記録の小さな画面（?rec=1 のときだけ）：始めから走り直して記録し、JSON で保存・読み込んで再生する ----
function recPanel(){const e=document.createElement('div');e.id='recPanel';e.innerHTML='<div></div><button data-r="rec">はじめから記録</button> <button data-r="save">保存</button> <button data-r="play">再生</button> <button data-r="load">読み込む</button><input type="file" accept="application/json,.json" hidden>';document.body.appendChild(e);const o=e.firstChild,f=e.querySelector('input');let st='',keep=null,mode='';const say=(t)=>{st=t;};
  const go=(L,play)=>{const id=L?L.stage:STAGES[STAGE.idx]&&STAGES[STAGE.idx].id,i=STAGES.findIndex(s=>s.id===id);if(i<0||!STAGE.running&&!L){say('教習を走り始めてから押してください');return;}if(REC.log&&REC.on)REC.end();if(play){REAL.env=L.env;REAL.nextSeed=L.seed;if(L.clock)CLK.set(L.clock);}else REAL.nextSeed=REAL.seed;STAGE.paused=false;closeOv();startStage(i);REC.begin();mode=play?'play':'rec';if(play)REC.play(L.inputs,L.result.t);};
  e.querySelectorAll('button').forEach(b=>b.onclick=()=>{b.blur();const k=b.dataset.r;if(k==='rec'){go(null,false);if(REC.on)say('');}else if(k==='load')f.click();
    else if(k==='save'){const L=REC.on&&mode==='rec'?(keep=JSON.parse(JSON.stringify(REC.end()))):keep;if(!L){say('まだ記録がありません');return;}const a=document.createElement('a');a.href=URL.createObjectURL(new Blob([JSON.stringify(L)],{type:'application/json'}));a.download=`minami_drive_${L.stage}_seed${L.seed}.json`;a.click();setTimeout(()=>URL.revokeObjectURL(a.href),5000);say(`保存しました（${L.result.t.toFixed(1)}秒）`);}
    else{if(REC.on&&mode==='rec')keep=JSON.parse(JSON.stringify(REC.end()));if(!keep||!keep.result){say('先に記録するか、読み込んでください');return;}say('');go(keep,true);}});
  f.onchange=()=>{const x=f.files[0];f.value='';if(!x)return;x.text().then(t=>{const L=JSON.parse(t);if(L.schema!==REC.schema||!Array.isArray(L.inputs)||!L.result||!STAGES.some(s=>s.id===L.stage))throw 0;keep=L;say(`読み込みました（${L.stage}・${L.result.t.toFixed(1)}秒）。「再生」を押してください`);}).catch(()=>say('この JSON は運転記録ではありません'));};
  setInterval(()=>{if(REC.on&&mode==='play'&&keep&&(REC.done||STAGE.over)){const a=keep.result,L=REC.end(),b=L.result;mode='';STAGE.paused=true;const d=Math.hypot(a.x-b.x,a.z-b.z);say(`再生が終わりました。記録との差：最後の位置 ${d.toFixed(3)}m・違反 ${a.log.length}→${b.log.length}件`);togglePauseCard();}const t=st||(REC.on?`${mode==='play'?'再生中':'記録中'} ${REC.t.toFixed(1)}秒`:'運転記録：「はじめから記録」を押すと、今の教習を最初からやり直して記録します');if(o.textContent!==t)o.textContent=t;},200);}
// 再生のあと：続きは運転できるように、いつもの一時停止の画面を出す
function togglePauseCard(){if(!STAGE.running||STAGE.over)return;STAGE.paused=false;togglePause();}
if(new URLSearchParams(location.search).get('rec')==='1')window.addEventListener('realgfx',()=>recPanel(),{once:true});
