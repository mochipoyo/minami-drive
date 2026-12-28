// ===== src/real/93i_street.js : 沿道の先行試作（Phase 11C-1）の入口。?street=pilot のときだけ real/street.js を読む =====
// ?street=base|pilot（指定なしは base）、?streetPart=facade,trees,road,light（指定なし・all は全部）。URL だけの試験設定で、保存しない
// 西新宿の地図だけ。画質「低」と、ほかの地域では何も読み込まない。ここは道路網を読むだけで、判定・交通・乱数には触らない
const STREET=(()=>{const u=new URLSearchParams(location.search),all=['facade','trees','road','light'],p=(u.get('streetPart')||'all').split(',').filter(k=>all.includes(k));return{all,want:u.get('street')==='pilot'?'pilot':'base',parts:p.length?p:all,why:null,
  get on(){return!!REAL.gfx&&REAL.gfx.street==='pilot';}};})();
// 試作の範囲（中心と半径 m）。北通りと東通りの交差点
const STREET_AT={x:-540,z:-236,r:120,fade:34};
// 描画に渡す道路の線（座標の写し）：交差点の中の走行経路、手前の車線、車道の端
function streetInfo(){const A=STREET_AT,near=(x,z,m=0)=>Math.hypot(x-A.x,z-A.z)<A.r+m,cp=(p)=>[p.x,p.z],o={at:A,paths:[],lanes:[],edges:[],nodes:[],trees:REAL.trees.filter(t=>near(t[0],t[2])),shrubs:REAL.shrubs.filter(t=>near(t[0],t[2]))};
  for(const n of NET.nodes)if(n.kind==='x'&&near(n.x,n.z)){o.nodes.push([n.x,n.z]);for(const c of n.corners||[])o.edges.push(c.curb.map(cp));}
  for(const c of NET.conns)if(c.node&&near(c.node.x,c.node.z)&&c.turn!=='U')o.paths.push(c.pts.map(cp));
  for(const l of NET.lanes){const L=[];for(let u=0;u<=l.len;u+=4){const p=l.pos(u,0);if(near(p.x,p.z,10))L.push(cp(p));}if(L.length>1)o.lanes.push(L);}
  for(const r of NET.roads)for(const s of[0,1]){const L=[];for(let u=0;u<=r.len;u+=3){const p=r.pt(u,r.tRange(u)[s]);if(near(p.x,p.z,10))L.push(cp(p));}if(L.length>1)o.edges.push(L);}
  return o;}
// 切り替え。読めないときは今までの街並みのまま続ける
function realStreetMode(m,parts=STREET.parts){STREET.want=m==='pilot'?'pilot':'base';STREET.parts=parts;STREET.why=null;const g=REAL.gfx;
  if(STREET.want==='pilot'){STREET.why=RG.id?'region':g.stats().quality==='low'?'quality':null;if(STREET.why)return Promise.resolve('base');}
  return g.setStreet(STREET.want==='pilot'?parts:null,streetInfo);}
