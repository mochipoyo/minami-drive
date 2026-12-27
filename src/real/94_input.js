// ===== src/real/94_input.js : 入力（キーボード・タッチ・ゲームパッド・ハンドル型コントローラー） =====
// どの機器も同じ形 {acc 0〜1, brk 0〜1, steer −1〜1, direct} に直してから車に渡す。direct：ハンドルの角度をそのまま前輪の角度にする（ハンドル型）
// ボタンは既存の act() を呼ぶ。新しい機器は SOURCES に足すだけで使える
const PADBTN={0:'gear',1:'br',2:'bl',3:'hz',4:'lkL',5:'lkR',8:'view',9:'pause',10:'hn',12:'lt',13:'pb',14:'belt',15:'wp'};// 標準配置（A,B,X,Y,LB,RB,戻る,開始,L3,十字キー）
const PADBTN_T='A：シフト／B：右の合図／X：左の合図／Y：ハザード／LB・RB：左右を見る／RT：アクセル／LT：ブレーキ／左スティック：ハンドル／十字キー 上：ライト・下：Pブレーキ・左：ベルト・右：ワイパー／L3：ホーン／BACK：視点／START：一時停止';
const DRV={look:0,last:'key',pad:null,prev:{},cfg:null,
  dead(v,d){const a=Math.abs(v);return a<d?0:Math.sign(v)*(a-d)/(1-d);},
  // キーボードとタッチ：押している時間で少しずつ踏み込む・切る（既存と同じ速さ）
  keys(dt,p){const kA=KEY.KeyW||KEY.ArrowUp||INPUT.touchAcc,kB=KEY.KeyS||KEY.ArrowDown||INPUT.touchBrk,fine=STAGE.fine;
    const acc=kA?Math.min(fine?0.45:1,INPUT.acc+dt*(fine?0.7:1.6)):Math.max(0,INPUT.acc-dt*4),brk=KEY.Space?1:kB?Math.min(1,INPUT.brk+dt*(INPUT.brk<0.45?1.1:0.45)):Math.max(0,INPUT.brk-dt*5);
    const t=(KEY.KeyA||KEY.ArrowLeft?-1:0)+(KEY.KeyD||KEY.ArrowRight?1:0);let s=p.steerIn;
    if(t!==0)s=clamp(s+t*dt*(Math.sign(t)!==Math.sign(s)&&s!==0?3.2:(fine?1.0:1.6)),-1,1);
    else if(!fine||Math.abs(p.v)>2.5){const back=dt*(Math.abs(p.v)<0.3?0.25:1.2+Math.abs(p.v)*0.12);s=Math.abs(s)<back?0:s-Math.sign(s)*back;}// 止まっている間は、ハンドルはほとんど戻らない
    return{acc,brk,steer:s,direct:false,on:!!(kA||kB||KEY.Space||t)};},
  axis(gp,m){if(!m)return 0;const raw=m.b!==undefined?(gp.buttons[m.b]?gp.buttons[m.b].value:0):gp.axes[m.a];if(raw===undefined)return 0;return clamp((raw-m.lo)/((m.hi-m.lo)||1),0,1);},
  padOf(gp){const c=DRV.cfg&&DRV.cfg[gp.id];
    if(c&&c.steer){const s=DRV.axis(gp,c.steer)*2-1;return{acc:DRV.dead(DRV.axis(gp,c.acc),0.03),brk:DRV.dead(DRV.axis(gp,c.brk),0.03),steer:DRV.dead(clamp(s*(c.gain||1),-1,1),0.004),direct:true,wheel:true};}// ハンドル型：設定で合わせた軸
    if(gp.mapping!=='standard')return null;const x=DRV.dead(gp.axes[0]||0,0.1);
    return{acc:gp.buttons[7]?gp.buttons[7].value:0,brk:gp.buttons[6]?gp.buttons[6].value:0,steer:Math.sign(x)*Math.pow(Math.abs(x),1.7),direct:false,look:DRV.dead(gp.axes[2]||0,0.25)*1.5};},
  poll(){let list=[];try{list=(window.__pads||(navigator.getGamepads?navigator.getGamepads():[]));}catch(e){}let g=null;for(const x of list)if(x&&x.connected!==false&&(x.mapping==='standard'||(DRV.cfg&&DRV.cfg[x.id]))){g=x;if(DRV.cfg&&DRV.cfg[x.id])break;}DRV.pad=g;return g;},
  buttons(gp,wheel){const map=(DRV.cfg&&DRV.cfg[gp.id]&&DRV.cfg[gp.id].btn)||(wheel?{}:PADBTN);for(const k in map){const b=gp.buttons[k],dn=!!(b&&(b.pressed||b.value>0.5)),was=!!DRV.prev[k];if(dn===was)continue;DRV.prev[k]=dn;const id=map[k];if(id==='view'){if(dn)toggleView();}else if(id==='pause'){if(dn)togglePause();}else act(id,dn);}},
  read(dt,p){const fd=REC.feed();if(fd)return fd;/* 記録の再生中は、記録した操作だけを使う（93e） */const k=DRV.keys(dt,p),gp=DRV.poll();DRV.look=0;let r=k;if(INPUT.touchSteer!==null){r.steer=INPUT.touchSteer;if(Math.abs(r.steer)>0.05)k.on=true;}
    if(gp){const q=DRV.padOf(gp);if(q){const moved=q.acc>0.04||q.brk>0.04||Math.abs(q.steer)>0.04;if(k.on)DRV.last='key';else if(moved)DRV.last='pad';
        if(DRV.last==='pad'){// スティックは、ハンドルを回せる速さに合わせて少し遅らせる
          let s=q.steer;if(!q.direct){const mx=dt*3.4;s=p.steerIn+clamp(q.steer-p.steerIn,-mx,mx);}r={acc:q.acc,brk:q.brk,steer:s,direct:q.direct};DRV.look=q.look||0;}}}
    REC.noteDrive(r);return r;}};
// ボタンは一時停止中も見る（再開できるように）
function padTick(){const gp=DRV.poll();if(gp&&STAGE.running&&!STAGE.over)DRV.buttons(gp,!!(DRV.cfg&&DRV.cfg[gp.id]&&DRV.cfg[gp.id].steer));requestAnimationFrame(padTick);}
DRV.cfg=store('pads')||{};if(typeof requestAnimationFrame!=='undefined')requestAnimationFrame(padTick);
// ---- ワイパー（T キー・ボタン）：切 → 低速 → 高速 ----
BTNS.push(['wp','ワイパー','T','切/低速/高速']);KEYMAP.KeyT='wp';if(FOUR.on)KEYMAP.KeyN='nt';CTL.kb.wp='Tキー';CTL.touch.wp='［ワイパー］ボタン';
act=((f)=>function(id,down){if(CLK.hold(id,down))return;/* fixed：計算の順番が来るまで並べる（93c） */REC.noteAct(id,down);if(id==='nt'){const p=PLAYER;/* N（ニュートラル）：四輪モデルのときだけ。もう一度押すとDへ */if(!down||!FOUR.on||!p||!STAGE.running||STAGE.over||STAGE.paused)return;if(p.gear==='N'){p.gear='D';}else if(p.gear==='D'||Math.abs(p.v)<0.3)p.gear='N';p.lastGearChange=p.t;SFX.click&&SFX.click();onPlayerAction('gear',p.gear);hudT=0;return;}if(id==='wp'){const p=PLAYER;if(!down||!p||!STAGE.running||STAGE.over||STAGE.paused)return;p.wiper=((p.wiper||0)+1)%3;SFX.click&&SFX.click();hudT=0;return;}f(id,down);})(act);
updateHud=((f)=>function(dt){f(dt);const w=$('cb_wp'),p=PLAYER;if(w&&p){const show=wetRoad()||p.wiper>0;if(w.hidden===show||document.body.classList.contains('wp')!==show){w.hidden=!show;document.body.classList.toggle('wp',show);}w.classList.toggle('on',p.wiper>0);w.classList.toggle('hint',wetRoad()&&!p.wiper&&hintId===null);w.querySelector('small').textContent=['切','低速','高速'][p.wiper||0];}
  const t=$('limitTag');if(t)t.textContent=limitTagText();})(updateHud);
// ---- 設定：ゲームパッド・ハンドル型コントローラーの合わせ込み ----
function showPad(back){const pads=()=>{let l=[];try{l=[...(window.__pads||(navigator.getGamepads?navigator.getGamepads():[]))].filter(Boolean);}catch(e){}return l;};let timer=null;const stop=()=>clearInterval(timer);
  const draw=()=>{const l=pads();ov(`<div class="card"><header><h2>コントローラー</h2></header><div class="body">${l.length?`<ul class="vlist">${l.map((g,i)=>`<li class="${g.mapping==='standard'||DRV.cfg[g.id]?'good':'info'}"><b>${esc(g.id)}</b>${DRV.cfg[g.id]?'設定ずみ（ハンドル型）':g.mapping==='standard'?'標準のゲームパッドとして使えます':'このままでは使えません。下の「合わせる」で設定してください'}<br><button class="ghost" data-cal="${i}">ハンドル・ペダルを合わせる</button> ${DRV.cfg[g.id]?`<button class="ghost" data-del="${i}">設定を消す</button>`:''}</li>`).join('')}</ul>`:'<p class="lede">つないで、どれかのボタンを押すと、ここに出ます。</p>'}
    <p class="small">標準のゲームパッド：${PADBTN_T}</p><p class="small">ハンドル型コントローラーは、入力の仕組みだけ用意しています。実機では確認できていません。力の反応（フォースフィードバック）には対応していません。</p><div class="btnRow"><button class="go" id="bOk">もどる</button></div></div></div>`);
    $('bOk').onclick=()=>{stop();back();};document.querySelectorAll('[data-cal]').forEach(b=>b.onclick=()=>{stop();calib(pads()[+b.dataset.cal]);});document.querySelectorAll('[data-del]').forEach(b=>b.onclick=()=>{delete DRV.cfg[pads()[+b.dataset.del].id];store('pads',DRV.cfg);draw();});};
  // 1つずつ動かしてもらい、いちばん大きく動いた軸（またはボタン）を採用する
  const calib=(g0)=>{const id=g0.id,cfg={gain:1,btn:{}};const get=()=>pads().find(g=>g.id===id);const snap=()=>{const g=get();return g?[...g.axes,...g.buttons.map(b=>b.value)]:null;};const nA=g0.axes.length;
    const steps=[['left','ハンドルを左いっぱいに回して'],['right','ハンドルを右いっぱいに回して'],['c0','ハンドルをまっすぐに戻し、ペダルから足を離して'],['acc','アクセルをいっぱいに踏み込んで'],['brk','ブレーキをいっぱいに踏み込んで']],got={};let i=0;
    const ask=()=>{if(i>=steps.length){const ax=(a,b,need)=>{let k=-1,m=need;a.forEach((v,j)=>{const d=Math.abs(b[j]-v);if(d>m){m=d;k=j;}});return k<0?null:Object.assign(k<nA?{a:k}:{b:k-nA},{lo:a[k],hi:b[k]});};cfg.steer=ax(got.left,got.right,0.3);cfg.acc=ax(got.c0,got.acc,0.3);cfg.brk=ax(got.c0,got.brk,0.3);
        if(cfg.steer&&cfg.acc&&cfg.brk){DRV.cfg[id]=cfg;store('pads',DRV.cfg);btns(0);}else{ov('<div class="card"><header><h2>うまく読み取れませんでした</h2></header><div class="body"><p class="lede">動かした軸が見つかりませんでした。もう一度お試しください。</p><div class="btnRow"><button class="go" id="bOk">もどる</button></div></div></div>');$('bOk').onclick=draw;}return;}
      ov(`<div class="card"><header><h2>合わせる ${i+1} / ${steps.length}</h2></header><div class="body"><p class="lede">${steps[i][1]}、そのまま「次へ」を押してください。</p><div class="btnRow"><button class="go" id="bN">次へ</button><button class="ghost" id="bX">やめる</button></div></div></div>`);$('bN').onclick=()=>{const s=snap();if(!s){draw();return;}got[steps[i][0]]=s;i++;ask();};$('bX').onclick=draw;};
    const names=[['bl','左の合図'],['br','右の合図'],['gear','シフト'],['lkL','左を見る'],['lkR','右を見る'],['pb','パーキングブレーキ']];
    const btns=(k)=>{if(k>=names.length){store('pads',DRV.cfg);draw();return;}const s0=snap()||[];ov(`<div class="card"><header><h2>ボタン ${k+1} / ${names.length}</h2></header><div class="body"><p class="lede">「${names[k][1]}」に使うボタンを押してください。</p><div class="btnRow"><button class="ghost" id="bN">使わない</button></div></div></div>`);stop();timer=setInterval(()=>{const s=snap();if(!s)return;for(let j=nA;j<s.length;j++)if(s[j]>0.5&&(s0[j]||0)<0.5&&!cfg.btn[j-nA]){cfg.btn[j-nA]=names[k][0];stop();setTimeout(()=>btns(k+1),350);return;}},60);$('bN').onclick=()=>{stop();btns(k+1);};};
    ask();};
  draw();timer=setInterval(()=>{if($('ov').hidden||!document.querySelector('.card h2')||document.querySelector('.card h2').textContent!=='コントローラー'){return;}const n=pads().length;if(n!==draw.n){draw.n=n;draw();}},700);draw.n=pads().length;}
