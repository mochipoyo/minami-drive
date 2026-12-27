// ===== src/real/91e_region.js : 西新宿以外の地域（?region=<id>）。地図は tools/region/ が作る assets/regions/<id>/ =====
// 道路網（region.json）は、その地域の全部を最初に1回だけ読む。走行の判定はこれだけで決まるので、
// 建物などのタイルの読み込みが遅れても失敗しても、道路が消えたり車が落ちたりしない（見た目のタイルだけを出し入れする：real/stream.js）
const RG={id:null,base:'',data:null};
{let q=new URLSearchParams(location.search).get('region');if(window.REAL_NOQUERY)try{q=sessionStorage.getItem('mdkreal_region');}catch(e){}/* URL を変えられない確認用ページ */if(q&&/^[a-z0-9_]{2,40}$/.test(q)&&(window.REAL_REGIONS||[]).some(r=>r.id===q)){RG.id=q;RG.base='assets/regions/'+q+'/';SHINJUKU.url=RG.base+'region.json';}}
// 通信に失敗したら、間隔をあけて3回まで取り直す
const RETRY=(n)=>600*2**n;
async function fetchRetry(url,kind,o={}){for(let n=0;;n++){try{const r=await fetch(url,o);if(!r.ok)throw Object.assign(new Error('HTTP '+r.status),{fatal:r.status===404});return await r[kind]();}catch(e){if(e.name==='AbortError'||e.fatal||n>=(o.tries||3))throw e;await new Promise(f=>setTimeout(f,RETRY(n)));}}}
if(RG.id)shinjukuStart=function(){if(SHINJUKU.state!=='idle')return;if(location.protocol==='file:'){SHINJUKU.state='off';SHINJUKU.err='file';shinjukuDone();return;}SHINJUKU.state='loading';
  fetchRetry(SHINJUKU.url,'json').then(d=>{if(!d||d.version!==1||!d.roads)throw new Error('bad data');SHINJUKU.data=d;SHINJUKU.state='ready';},e=>{SHINJUKU.state='off';SHINJUKU.err=e.message;console.warn('region: off',e.message);}).then(shinjukuDone);};
// 粗い建物（中心・大きさ・向き・高さ）→ 外形
const coarsePoly=(c)=>{const[x,z,w,d,a]=c,ux=Math.cos(a),uz=Math.sin(a);return[[-1,-1],[1,-1],[1,1],[-1,1]].map(([i,j])=>[x+ux*i*w-uz*j*d,z+uz*i*w+ux*j*d]);};
function regionReady(){const D=RG.data=SHINJUKU.data;D.buildings=D.coarse.map((c,i)=>({p:coarsePoly(c),h:c[5],u:'',st:0,sd:i+1,tile:c[6]}));const z=D.zone;Object.assign(REAL_ZONE,{x0:z[0],z0:z[1],x1:z[2],z1:z[3]});
  Object.assign(MAPS.real,{name:D.name+' REAL',bounds:z.slice(),regionMode:true,pedCap:240,recycleR:320,traffic:{n:26,bikes:3,peds:90,mix:{kei:2,compact:3,sedan:3,van:1.5,suv:1.5,truck:0.8,taxi:2.5,bus:0.8,big:0.3,moto:0.5}}});
  const cs=D.courses.map(c=>({id:c.id,cat:'real',map:'real',name:c.name,desc:c.desc,env:'day',envLabel:'昼・晴れ',autoReady:true,scoring:c.type==='free'?false:undefined,intro:c.intro,points:c.points||[],startPose:()=>sjStart('',c.start[0],c.start[1],c.start[2]),goalPose:()=>c.goal?sjGoal('',c.goal[0],c.goal[1],c.goal[2]):null,way:[],setup(){busPaxInit();if(c.via)sjWay(...c.via);STAGE.tick=()=>{if(AUTO.on)autoTune();};}}));
  const keep=STAGES.filter(s=>s.id==='r3'||s.id==='r4');STAGES.length=0;STAGES.push(...cs,...keep);}
const regionDef=()=>{const D=shinjukuDef(),by={};for(const r of SHINJUKU.data.roads)by[r.id]=r;for(const r of D.roads){const s=by[r.id];if(s&&s.walk!==undefined)r.walk=s.walk>0?[s.walk,s.walk]:[0,0];if(r.name==='')r.name='';}REAL.deck=[];return D;};
MAPS.real.def=((f)=>function(){return this.regionMode?regionDef():f.call(this);})(MAPS.real.def);
MAPS.real.build=((f)=>function(B,w){if(!this.regionMode)return f.call(this,B,w);realSegs();buildSignMeshes(B);buildStreetLights(B,{filter:r=>r.type!=='RES'});buildGuardPipes(B,{filter:r=>r.type==='ART'});buildStreetTrees(B,{filter:r=>r.type!=='RES'&&r.walk[0]>3,step:13});realPlaza(B);realRoadDetail(B);realGuideLines(B);})(MAPS.real.build);
const sjPoseAlong=(c,d)=>{const q=sjPose('',c[0],c[1],c[2]);if(!q)return null;const P=edgePos(q.road,clamp(q.s+q.dir*d,8,q.road.len-8),q.dir,PLAYER.W/2+0.45);return P;};
// 突き当たりの丁字路では、右折レーンを足すと真ん中の車線の行き先がなくなるので、足さない
addPatch=((f)=>function(r,o){if(RG.id&&o.kind==='turnR'){const nd=o.dir>0?r.endNode:r.startNode,L=o.dir>0?r.endLeg:r.startLeg;if(nd&&L){const P=r.at(o.dir>0?r.len:0),hi=o.dir>0?P.h:wrapA(P.h+Math.PI);let st=false;for(const M in nd.legs){if(M===L)continue;const e=nd.legs[M],r2=e.road;if(!r2.lanes(e.end==='start'?1:-1).length)continue;const Q=r2.at(e.end==='start'?0:r2.len);if(polyTurn(nd,L,M,hi,e.end==='start'?Q.h:wrapA(Q.h+Math.PI))==='S')st=true;}if(!st)return null;const L2=Math.min(95,Math.round(r.len-40));/* 黄色の線の手前で移れるように、長めにする */if(o.dir>0&&-o.s0<L2)o=Object.assign({},o,{s0:-L2});else if(o.dir<0&&o.s1<L2)o=Object.assign({},o,{s1:L2});}}return f(r,o);})(addPatch);
// お手本の自動運転：横浜のように交差点の間が100mほどの街では、追い越すと次に曲がる車線へ戻れない。止まっている車をよけるとき以外は、前の車について走る
tryLaneChange=((f)=>function(v,side,mand){if(RG.id&&v.decideOnly&&!mand&&!(v.obGap<15))return false;return f(v,side,mand);})(tryLaneChange);
