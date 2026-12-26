// ===== src/real/93b_env.js : 天気（晴れ・雨・薄暮）と音 =====
ENVDEF.dusk=Object.assign({},ENVDEF.evening,{dark:true});// 日没後（10月15日の東京の日の入りは17時すぎ）：前照灯が必要な時間帯として扱う
ENVDEF.snow=Object.assign({},ENVDEF.rain,{mu:0.4});
// 時間帯と天気は別々に選べる。'night:rain2' のように「時間帯:天気」で表す。'day'・'rain'・'dusk' は以前の名前（そのまま使える）
const REAL_TOD=[['dawn','早朝'],['day','昼'],['evening','夕方'],['dusk','薄暮'],['night','夜'],['late','深夜']];
const REAL_WX=[['clear','晴れ'],['cloud','曇り'],['rain1','小雨'],['rain2','大雨'],['fog','霧'],['snow','雪']];
const ENV_ALIAS={day:'day:clear',rain:'day:rain1',dusk:'dusk:clear',night:'night:clear',evening:'evening:clear',fog:'day:fog',snow:'day:snow'};
function envParts(m){const[t,w]=String(ENV_ALIAS[m]||m||'').split(':');return[REAL_TOD.some(q=>q[0]===t)?t:'day',REAL_WX.some(q=>q[0]===w)?w:'clear'];}
const envName=(m)=>{const[t,w]=envParts(m);return REAL_TOD.find(q=>q[0]===t)[1]+'・'+REAL_WX.find(q=>q[0]===w)[1];};
setEnv=((f)=>function(m){const[t,w]=envParts(m);// 既存の処理（採点・案内・自動運転）が見る名前に直す
  f(w==='rain1'||w==='rain2'?'rain':w==='fog'||w==='snow'?w:t==='night'||t==='late'?'night':t==='evening'||t==='dawn'?'evening':t==='dusk'?'dusk':'day');
  ENV.tod=t;ENV.wx=w;ENV.key=t+':'+w;ENV.dark=t==='night'||t==='late'||t==='dusk'||w==='fog';if(REAL.gfx&&REAL.gfx.setWeather&&REAL.gfx.weather!==ENV.key)REAL.gfx.setWeather(ENV.key);})(setEnv);
rainMesh=null;buildRain=function(){rainMesh=null;};// 雨筋は新しい描画の側で作る
// ---- 音：エンジンは4気筒の爆発の周期（回転数÷60×2）を基音にし、回転と踏み込みで音色を変える。録音素材は使わず、すべて合成 ----
SFX.init=((f)=>function(){if(this.ctx)return;f.call(this);const c=this.ctx;if(!c||!this.master)return;try{this.engG.disconnect();this.wind.disconnect();}catch(e){}
  const wave=(h)=>{const re=new Float32Array(h.length+1),im=new Float32Array(h.length+1);h.forEach((v,i)=>{im[i+1]=v;});return c.createPeriodicWave(re,im);};
  const M=this.mix=c.createGain();M.gain.value=1;M.connect(this.master);
  // 基音の半分（クランク1回転）を1倍とした倍音の強さ：2,4,6,8…倍が爆発の成分、奇数は気筒ごとのわずかなばらつき
  this.o1=c.createOscillator();this.o1.setPeriodicWave(wave([0.10,1,0.09,0.55,0.05,0.30,0.03,0.17,0.02,0.10,0.01,0.06]));this.o2=c.createOscillator();this.o2.setPeriodicWave(wave([0.04,0.5,0.12,0.7,0.1,0.5,0.06,0.32,0.05,0.2]));this.o2.detune.value=7;
  this.ef=c.createBiquadFilter();this.ef.type='lowpass';this.ef.Q.value=0.6;this.body=c.createBiquadFilter();this.body.type='peaking';this.body.frequency.value=145;this.body.gain.value=5;this.body.Q.value=0.9;this.eg=c.createGain();this.eg.gain.value=0;this.o2g=c.createGain();this.o2g.gain.value=0.2;
  this.o1.connect(this.ef);this.o2.connect(this.o2g);this.o2g.connect(this.ef);this.ef.connect(this.body);this.body.connect(this.eg);this.eg.connect(M);this.o1.start();this.o2.start();
  const nz=(type,f0,q,rate=1)=>{const s=c.createBufferSource();s.buffer=this.noiseBuf;s.loop=true;s.playbackRate.value=rate;const b=c.createBiquadFilter();b.type=type;b.frequency.value=f0;b.Q.value=q;const g=c.createGain();g.gain.value=0;s.connect(b);b.connect(g);g.connect(M);s.start();return{g,b};};
  this.intake=nz('bandpass',420,0.8);this.road=nz('lowpass',190,0.5,0.7);this.tyre=nz('bandpass',900,0.45);this.air=nz('bandpass',520,0.35);this.wetN=nz('highpass',2600,0.4);this.roof=nz('bandpass',3400,0.6);this.skid=nz('bandpass',1250,5);})(SFX.init);
SFX.relay=function(on){if(!this.ctx)return;this.noiseHit(0.018,on?0.16:0.11,on?5200:3600);this.tone(on?2350:1750,0.012,'triangle',on?0.045:0.035);};// 合図の作動音（リレーの「カチ・カチ」）：点灯と消灯に合わせる
SFX.update=((f)=>function(dt){this.clickT=-1e9;f.call(this,dt);if(!this.ctx||!this.eg||!PLAYER)return;const t=this.ctx.currentTime,p=PLAYER,v=Math.abs(p.v),live=STAGE.running&&!STAGE.paused&&p.engine,th=p.th||0,wet=ENV.mode==='rain';const S=(a,x,k=0.06)=>a.setTargetAtTime(x,t,k);
  const f0=Math.max(300,p.rpm||0)/60;S(this.o1.frequency,f0);S(this.o2.frequency,f0);const load=0.25+0.75*th,r=clamp((p.rpm-700)/5000,0,1);S(this.ef.frequency,170+r*620+load*380);S(this.eg.gain,live?0.050+0.05*r+0.055*th:0,0.09);S(this.o2g.gain,0.12+0.5*th);
  S(this.intake.g.gain,live?0.004+0.030*th*(0.3+r):0);S(this.intake.b.frequency,260+r*900);
  S(this.road.g.gain,live?Math.min(0.30,v*0.0135):0,0.15);S(this.tyre.g.gain,live?Math.min(0.055,v*v*0.00012+v*0.0011):0,0.15);S(this.tyre.b.frequency,520+v*28,0.2);S(this.air.g.gain,live?Math.min(0.10,v*v*0.00022):0,0.2);
  S(this.wetN.g.gain,live&&wet?Math.min(0.075,v*0.0052):0,0.2);S(this.roof.g.gain,live&&wet?0.035:0,0.4);S(this.skid.g.gain,live&&(p.abs||p.slip>0.04)&&v>1.5?0.05:0,0.03);
  const bl=(p.blinkT%0.8)<0.4,act=live&&!STAGE.over&&(p.blink||p.hazard);if(act&&bl!==this.lastBl)this.relay(bl);this.lastBl=act?bl:null;
  if(p.wipePh!==undefined&&p.wipePh!==null&&live){const k=p.wipePh<0.5?0:1;if(k!==this.wk){this.wk=k;this.noiseHit(0.22,0.05,700);}}})(SFX.update);
