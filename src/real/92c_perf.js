// ===== src/real/92c_perf.js : 1分計測（10秒の準備のあと、走行中の連続60秒のフレーム間隔を記録する） =====
// - 間隔は requestAnimationFrame の時刻の差。ゲーム側の時間補正（1コマ最大0.05秒）の前の値なので、長いフレームも切り捨てない
// - 記録用の requestAnimationFrame は計測中だけ動かす。ふだんは何もしない。結果は画面とクリップボードだけで、外部には送らない
// - メニュー・一時停止・タブの非表示・コース終了・視点や画面の大きさの変更で途切れた標本は「未完了」にし、FPS を出さない
const PERF={on:false,last:null,prep:10,run:60,cur:null,
  now(){return Object.assign({ua:navigator.userAgent,dpr:devicePixelRatio,win:innerWidth+'x'+innerHeight,build:window.REAL_BUILD||null},REAL.gfx.stats());},
  // 続けられない理由。続けられるときは ''
  broken(){const c=this.cur,g=REAL.gfx.frameInfo();if(document.hidden)return'画面が隠れた';if(!STAGE.running)return'メニューにもどった';if(STAGE.over)return'コースが終わった';if(STAGE.paused)return'一時停止した';if(g.lost)return'3D表示が中断された';
    if(c){if(STAGE.idx!==c.idx||REAL.seed!==c.seed||STAGE.time<c.time)return'教習をやり直した';if(viewMode!==c.view)return'視点を変えた';if(g.cabin!==c.cabin||g.finish!==c.finish)return'運転席を切り替えた';if(innerWidth+'x'+innerHeight!==c.win)return'画面の大きさが変わった';if(c.f0!==null&&g.frames===c.f0)return'描画が止まった';c.time=STAGE.time;c.f0=g.frames;}return'';},
  start(auto=false){if(this.on)return false;this.cur=null;const why=this.broken();if(why){this.last=null;this.msg='教習を走り始めてから押してください（'+why+'）';toast('info','計測できません',0,this.msg);return false;}
    const R=REALGFX.range;this.cur={idx:STAGE.idx,seed:REAL.seed,time:STAGE.time,view:viewMode,cabin:REAL.gfx.cabin,finish:REAL.gfx.finish,cabN:0,win:innerWidth+'x'+innerHeight,f0:null,t0:null,tp:null,ms:[],sum:0,phase:'prep',auto:auto||AUTO.on,calls:R(),tris:R(),js:R(),hit:[],wmin:null,wmax:null,res:null,chg:0,heap0:null,at:new Date().toISOString()};
    this.last=null;this.on=true;requestAnimationFrame(t=>this.tick(t));return true;},
  heap(){const m=performance.memory;return m&&m.usedJSHeapSize?Math.round(m.usedJSHeapSize/1e5)/10:null;},
  tick(t){if(!this.on)return;const c=this.cur,why=this.broken();if(why){this.stop(why);return;}
    if(c.t0===null)c.t0=t;else if(c.phase==='prep'){if(t-c.t0>=this.prep*1000){c.phase='run';c.heap0=this.heap();c.clk0=CLK.info();c.g0=REAL.gfx.frameInfo();REAL.gfx.timing(true);}}
    else{const d=t-c.tp,g=REAL.gfx.frameInfo();c.ms.push(d);if(g.cabinDrawn)c.cabN++;const js=REAL.js?Math.max(REAL.js[0],REAL.js[1]):0;c.js.add(REAL.js?REAL.js[1]:0);if(d>80){c.hit.push({atSec:Math.round(c.sum/100)/10,ms:Math.round(d),jsMs:Math.round(js),shaders:g.programs-c.g0.programs,images:g.textures-c.g0.textures,shapes:g.geometries-c.g0.geometries});}c.g0=g;c.sum+=d;c.calls.add(g.calls);c.tris.add(g.triangles);const a=g.w*g.h;if(!c.wmin||a<c.wmin[0])c.wmin=[a,g.w+'x'+g.h];if(!c.wmax||a>c.wmax[0])c.wmax=[a,g.w+'x'+g.h];if(c.res!==null&&c.res!==a)c.chg++;c.res=a;
      if(c.sum>=this.run*1000){this.finish(null);return;}}
    c.tp=t;requestAnimationFrame(q=>this.tick(q));},
  stop(why){if(this.on)this.finish(why);},
  finish(why){const c=this.cur,s=STAGES[c.idx],st=REAL.gfx.stats(),E=envParts(s.env||'day'),D=realDens();this.on=false;const tim=REAL.gfx.timing(false);const ok=!why,h1=this.heap(),n=c.ms.length;
    this.last={schema:'minami-real-perf/1',build:window.REAL_BUILD||null,at:c.at,status:ok?'complete':'incomplete',reason:why||null,prepSec:this.prep,targetSec:this.run,recordedSec:Math.round(c.sum/100)/10,
      conditions:{region:RG.data?RG.data.name:'西新宿',stage:s.id,stageName:s.name.replace('西新宿 REAL：',''),timeOfDay:E[0],weather:E[1],envName:envName(s.env||'day'),traffic:s.fixTraffic?'fixed':D[0],trafficName:s.fixTraffic?'教習で固定':D[1],seed:c.seed,view:c.view,quality:st.quality,auto:!!c.auto,look:REAL.gfx.actors.on?'new':'old',near:REAL.nearOld?'old':'11a',clock:CLK.mode,phys:REAL.phys,mirrors:!!SETTINGS.mirrors,mirrorPlace:SEAT.active()?'seat':MIR_URL||REAL.mir,finish:REAL.gfx.finish,finishWanted:CABIN.fin,finishError:REAL.gfx.finishErr,cockpit:c.cabin,cockpitWanted:CABIN.want,cockpitError:REAL.gfx.cabinErr,cockpitDrawnFrames:c.cabN,headMotion:CABIN.head},
      display:{window:c.win,screen:screen.width+'x'+screen.height,dpr:devicePixelRatio,renderMin:c.wmin&&c.wmin[1],renderMax:c.wmax&&c.wmax[1],dynamicResolution:REAL.gfx.dynamicRes(),resolutionChanges:c.chg,fpsGoal:st.quality==='mid'&&!REAL.fps60?30:60,hudBlur:document.body.classList.contains('hudBlur')},
      device:{ua:navigator.userAgent,cores:navigator.hardwareConcurrency||null,memoryGB:navigator.deviceMemory||null,gpu:st.gpu||null,softwareRenderer:REALGFX.isSoftware(st.gpu)},
      frames:ok?REALGFX.frameStats(c.ms):null,partialFrames:ok?null:n,timing:Object.assign(tim,{frameJs:c.js.n?{avg:Math.round(c.js.sum/c.js.n*10)/10,max:c.js.max}:null}),slowFrames:c.hit.sort((a,b)=>b.ms-a.ms).slice(0,8),slowCount:c.hit.length,draw:{passes:'all',calls:c.calls.out(),triangles:c.tris.out()},
      memory:{jsHeap:c.heap0!==null&&h1!==null?{startMB:c.heap0,endMB:h1}:null,estimate:REAL.gfx.memory()},clock:c.clk0&&CLK.mode==='fixed'?{hz:c.clk0.hz,ticks:CLK.done-c.clk0.ticks,droppedSec:Math.round((CLK.drop-c.clk0.droppedSec)*1000)/1000,maxPerFrame:CLK.most}:null,tiles:st.tiles};
    this.cur=null;if(this.onend)this.onend(this.last);},
  progress(){const c=this.cur;if(!c)return'';const t=c.phase==='prep'?`準備 あと${Math.max(0,Math.ceil(this.prep-((c.tp||0)-(c.t0||0))/1000))}秒`:`計測中 ${Math.floor(c.sum/1000)}／${this.run}秒`;return`${t}\nそのまま運転を続けてください`;},
  summary(){const r=this.last,F=r.frames;return r.status!=='complete'?`計測 未完了：${r.reason}\nもう一度「1分計測」を押してください`:`計測 完了（${r.recordedSec}秒）${r.device.softwareRenderer?'※ソフトウェア描画':''}\n平均 ${F.avgFps.toFixed(1)}　1% Low ${F.low1Fps.toFixed(1)}　最大 ${F.maxFps===null?'—':F.maxFps.toFixed(0)} FPS\np95 ${F.p95Ms.toFixed(1)}　p99 ${F.p99Ms.toFixed(1)}　最大 ${F.maxMs.toFixed(1)}ms　50ms超 ${F.over50}件`;},
  copy(kind,b){const t=kind==='json'?JSON.stringify(this.last||this.now(),null,1):this.last?REALGFX.perfText(this.last):JSON.stringify(this.now()),l=b.textContent;
    (navigator.clipboard?navigator.clipboard.writeText(t):Promise.reject()).then(()=>{b.textContent='コピーしました';setTimeout(()=>{b.textContent=l;},1500);},()=>{prompt('コピーしてください',t);});},
  // 自動計測の結果。ここから先は、どのボタンもページを読み込み直す（自動計測の設定を通常の走行に残さない）
  card(){const menu=new URL(location.href);for(const k of['bench','env','dens','seed'])menu.searchParams.delete(k);
    ov(`<div class="card"><header><h2>計測の結果</h2></header><div class="body"><pre style="white-space:pre-wrap;overflow-wrap:anywhere;font-size:12px;line-height:1.6">${esc(REALGFX.perfText(this.last))}</pre><div class="btnRow"><button class="go" id="bPt">結果をコピー</button><button class="ghost" id="bPj">JSONをコピー</button><button class="ghost" id="bPr">もう一度測る</button><button class="ghost" id="bPm">メニューへ</button></div></div></div>`);
    $('bPt').onclick=()=>this.copy('text',$('bPt'));$('bPj').onclick=()=>this.copy('json',$('bPj'));$('bPr').onclick=()=>location.reload();$('bPm').onclick=()=>{location.href=menu.toString();};},
  // ?bench=教習：お手本の自動運転で走って計測し、終わったら一時停止する。毎回同じ条件にするため、保存してある時間帯・交通量・記録は読まない・書かない
  bench(u){const i=STAGES.findIndex(s=>s.id===u.get('bench'));if(i<0)return;const n=parseInt(u.get('seed'),10),env0=REAL.env;REAL.bench={dens:REAL_DENS.some(d=>d[0]===u.get('dens'))?u.get('dens'):'mid'};realStats(true);const wait=$('loadMsg');wait.hidden=false;wait.textContent='自動計測の準備をしています…';
    const ready=()=>(CABIN.want!=='real'||CABIN.on||REAL.gfx.cabinErr)&&(CABIN.want!=='real'||CABIN.fin!=='15b'||REAL.gfx.finish==='15b'||REAL.gfx.finishErr)&&(REAL.look!=='new'||REAL.gfx.actors.on||REAL.gfx.actors.err)&&(RG.id||!REAL.plateau||REAL.gfx.plateau!==undefined);const t0=performance.now();const go=()=>{if((!ready()||!carAssetsReady())&&performance.now()-t0<120000){setTimeout(go,300);return;}
      wait.hidden=true;REAL.env=envParts(u.get('env')||'day').join(':');REAL.nextSeed=n>0?n:11;closeOv();startStage(i);REAL.env=env0;viewMode='cockpit';window.__sim.auto(true,{});
      this.onend=()=>{this.onend=null;window.__sim.auto(false);STAGE.paused=true;this.card();};setTimeout(()=>{if(!this.start(true))this.onend=null;},300);};go();}};
