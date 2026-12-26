// ===== src/real/96_hazard.js : 危険予測のできごと（9種類）・乱数シード・練習の教習 =====
// 公平さ：相手が動き出すのは「制限速度以内で走っていて、気づいてから 1.2 秒でブレーキを踏めば手前で止まれる距離」が残っているときだけ。残っていなければ出てこない
const HZ={seed:0,rng:Math.random,cur:[],log:[],react:1.2};
const hr=()=>HZ.rng();const hpick=(a)=>a[Math.floor(hr()*a.length)%a.length];const hrange=(a,b)=>a+(b-a)*hr();
const hzDec=()=>ENV.wx==='snow'?2.0:ENV.wx==='rain2'?3.2:wetRoad()?3.6:5.5;// 見込む減速度（m/s²）。タイヤが出せる力の7割ほど
const hzNeed=(v)=>v*HZ.react+v*v/(2*hzDec())+1.5;
const hzV=()=>Math.min(Math.max(0,PLAYER.v),J.limit.v/KMH);// 制限速度をこえている分は見込まない
// 見えた（動き出した）瞬間の記録：公平さの確認と、反応の評価に使う
function hzReveal(e,d){const v=hzV();e.rv={t:J.t,d,v:PLAYER.v,need:hzNeed(v),ok:d>=hzNeed(v)-0.6};e.minGap=99;e.minTTC=99;e.react=PLAYER.v<J.limit.v/KMH*0.5?0:null;/* すでに制限速度の半分より遅ければ「先に減速していた」 */HZ.log.push({k:e.k,d:+d.toFixed(1),need:+e.rv.need.toFixed(1),v:+(PLAYER.v*KMH).toFixed(0),ok:e.rv.ok});danger();}
function hzWatch(e,o,dt){const p=PLAYER;if(!e.rv||e.state==='done')return;if(e.react===null&&(INPUT.brk>0.08||(INPUT.acc<0.03&&p.v<e.rv.v-0.25)))e.react=J.t-e.rv.t;if(e.react===null&&p.v<0.5)e.react=0;
  if(o){const g=distToOBB(p,o.x,o.z)-(o.R||(o.W||1.6)/2);if(p.v>1)e.minGap=Math.min(e.minGap,g);const f=fwd(p.h),dx=o.x-p.x,dz=o.z-p.z;const fw=dx*f.x+dz*f.z-p.L/2,lt=Math.abs(dx*f.z-dz*f.x);if(fw>0&&lt<p.W/2+1.1&&p.v>0.5)e.minTTC=Math.min(e.minTTC,fw/p.v);}}
const hzOK=(e,ok=true)=>{if(e.state==='done')return;e.state='done';e.ok=ok&&!STAGE.over;e.tDone=J.t;if(e.ok){GOOD['hz_'+e.k]=HAZ[e.k].good;praise('hz_'+e.k);}};
const HAZ={
  parkedPed:{name:'駐車車両の陰からの歩行者',where:'road',good:'駐車車両の陰から出てきた人に対応した',tip:'止まっている車の前後は死角です。人が出てくるかもしれないと考え、速度を落とし、間隔をあけて通ります。',
    place(c){const type=hpick(['van','truck','van','suv']);const s=c.s+c.dir*hrange(-8,8);const car=parkCar(c.r,s,c.dir,type,{inset:0.25,hazard:hr()<0.5});const kind=hpick(['adult','suit','old','kid','tourist']);const ped=new Ped(kind);PEDS.push(ped);ped.reserved=true;ped.mode='script';ped.script=()=>{ped.v=0;};
      const cs=s+c.dir*(car.L/2+0.95),k=hrange(1.0,1.3),spd=kind==='old'?1.5:kind==='kid'?2.3:1.95,far=car.W+0.25+hrange(1.3,1.9);let inset=car.W-0.35;const put=()=>{const P=edgePos(c.r,cs,c.dir,inset);ped.x=P.x;ped.z=P.z;ped.y=P.y;};put();ped.h=wrapA(edgePos(c.r,cs,c.dir,0).h+Math.PI/2);ped.show(true);ped.mode='script';let hold=0;
      return evAdd({k:'parkedPed',ph:0,ped,update(dt){const d0=distOnRoad(c.r,cs,c.dir),d=d0===null?null:d0-PLAYER.L/2;hzWatch(this,ped,dt);
          if(this.ph===0&&d!==null){const nd=hzNeed(hzV());if(d>0&&PLAYER.v>1.4&&d<=nd*k+1.5){if(d>=nd){this.ph=1;hzReveal(this,d);}}if(d<-6)hzOK(this,true);}
          else if(this.ph===1){danger();inset+=spd*dt;put();ped.v=spd;if(inset>=far){this.ph=2;}}
          else if(this.ph===2){ped.v=0;danger();hold+=dt;if(hold>1.3){this.ph=3;ped.h=wrapA(ped.h+Math.PI);}}
          else if(this.ph===3){danger();inset-=1.7*dt;put();ped.v=1.7;if(inset<=-0.45){this.ph=4;ped.v=0;ped.h=wrapA(ped.h+Math.PI);ped.onWalk=true;hzOK(this);}}},cleanup(){removeObstacle(car);ped.show(false);ped.reserved=false;}});}},
  rightMoto:{name:'右折時の対向バイク',where:'node',turn:'R',good:'右折のとき、対向車の陰から来たバイクを先に通した',tip:'右折を待つ対向車の後ろは見えません。バイクが直進してくるかもしれないと考え、見えるまで待ちます。バイクは小さく、遠く・遅く見えがちです。',
    place(c){const n=c.n,opp=OPP[c.leg],eo=n.legs[opp];if(!eo)return null;const r=eo.road,dir=eo.end==='end'?1:-1,ls=r.lanes(dir);const cR=NET.conns.find(q=>q.node===n&&q.from.road===r&&q.turn==='R');const cars=[];
      if(cR){const v=new Veh('car',hpick(['truck','van','suv','bus']));v.evt=true;VEH.push(v);v.place(cR.from,cR.from.len-0.5);v.conn=cR;v.cu=Math.max(0.5,rightWaitS(cR)-v.L/2-0.6);v.d=0;v.pose();v.script=(o)=>{o.v=0;const bl=(performance.now()%800)<400;setCarLights(o.m,{brake:true,turnR:true,blink:bl,head:ENV.dark||wetRoad()});};cars.push(v);}
      const m=new Veh('moto','moto');m.evt=true;m.forceTurn='S';m.vpref=1.0;m.noLC=true;const ml=ls[0],mv=hrange(9,11.5),md=hrange(44,58);let run=false;
      return evAdd({k:'rightMoto',ph:0,m,cars,update(dt){const A=J.A,mine=A&&A.n===n&&A.L===c.leg,p=PLAYER;const sg=SIGS.get(n.k);if(run)hzWatch(this,m,dt);
          if(this.ph===0&&mine&&A.dLine<46&&A.dLine>12&&sg&&sg.stateFor(c.leg)!=='G')sg.setPhase(grpOf(c.leg),'G',1.5);
          if(this.ph===0&&((mine&&A.dEdge<11)||(J.N&&J.N.n===n))&&(!J.N||Math.abs(wrapA(p.h-J.N.h0))<0.35)){if(sg&&sg.stateFor(opp)!=='G')return;this.ph=1;run=true;m.place(ml,Math.max(2,ml.len-md));m.v=mv;VEH.push(m);if(sg&&sg.remain()<9)sg.t=Math.max(0,sg.cur[2]-9);const tm=(ml.len-m.u+8)/mv;HZ.log.push({k:'rightMoto',d:+(tm*mv).toFixed(1),need:+(3.5*mv).toFixed(1),v:+(p.v*KMH).toFixed(0),ok:tm>=3.5});this.rv={t:J.t,d:tm*mv,v:p.v,need:3.5*mv,ok:tm>=3.5};this.minGap=99;this.minTTC=99;this.react=p.v<2.5?0:null;danger();}
          if(this.ph===1){danger();const f=fwd(m.h);const past=(p.x-m.x)*f.x+(p.z-m.z)*f.z<-4||m.hidden;if(past){this.ph=2;this.t2=0;cars.forEach(v=>v.script=null);hzOK(this,!J.log.some(l=>l.id==='yield37'));}}},cleanup(){m.remove();cars.forEach(v=>v.remove());}});}},
  leftBike:{name:'左折時の自転車',where:'node',turn:'L',good:'左折の前に、左後ろの自転車を先に通した',tip:'左折の前は、左の合図を30m手前から出し、左に寄せて、ミラーと目で左後ろを確かめます。横に並んだ自転車は先に行かせます。',
    place(c){const n=c.n,back=hrange(9,16),bv=hrange(4.6,6.2);const b=new Veh('bike','bike');b.evt=true;b.forceTurn='S';b.vpref=bv;let on=false;
      return evAdd({k:'leftBike',ph:0,b,update(dt){const A=J.A,mine=A&&A.n===n&&A.L===c.leg,p=PLAYER;const sg=SIGS.get(n.k);if(on)hzWatch(this,b,dt);if(mine&&A.dLine<50&&A.dLine>14&&sg&&sg.stateFor(c.leg)!=='G')sg.setPhase(grpOf(c.leg),'G',1);
          if(!on&&mine&&A.dEdge<46&&A.dEdge>24&&p.v<9.5){on=true;const l=A.road.lanes(A.dir)[0],u=l.uOf(p.loc.s);b.place(l,Math.max(1,u-back));b.v=bv;VEH.push(b);hzReveal(this,back);const e=HZ.log[HZ.log.length-1];e.ok=true;this.rv.ok=true;e.need=0;/* 左後ろから来る。3秒以上ミラーに映る */this.rv.need=0;}
          if(on&&this.state!=='done'){danger();const f=fwd(b.h),ah=(b.x-p.x)*f.x+(b.z-p.z)*f.z;if(b.hidden||ah>p.L/2+2.5||(J.A&&J.A.n!==n&&!J.N))hzOK(this,!J.log.some(l=>l.id==='near'&&J.t-l.t<6));}},cleanup(){b.remove();}});}},
  xwalkPed:{rl:2.5,name:'横断歩道で待つ歩行者',where:'xwalk',good:'信号のない横断歩道で、待っている人のために止まった',tip:'信号のない横断歩道に渡ろうとする人がいれば、手前で一時停止します（第38条第1項）。いないとはっきりしないときは、止まれる速度で近づきます。',
    place(c){const X=c.X,kind=hpick(['old','kid','adult','tourist']),from=hr()<0.5?0:1;X.lock=true;let w=null;return evAdd({k:'xwalkPed',ph:0,X,update(dt){const p=PLAYER,dd=Math.hypot((X.a.x+X.b.x)/2-p.x,(X.a.z+X.b.z)/2-p.z)-p.L/2;if(this.ph===0&&dd<Math.max(52,hzNeed(hzV())*1.6)){this.ph=1;w=spawnCrosser(X,from,kind);if(w){w.waitT=1.0;w.reserved=true;if(kind==='kid'){const q=spawnCrosser(X,from,'kid');if(q)q.waitT=0.6;}}hzReveal(this,dd-2);this.ped=w;}
          if(this.ph===1){hzWatch(this,null,dt);if(!X.peds.length){this.ph=2;X.lock=false;hzOK(this,!J.log.some(l=>l.id==='ped'));}else if(dd>0&&J.xwIn.has(X)&&p.v>2)hzOK(this,false);}},cleanup(){X.lock=false;if(w)w.reserved=false;}});}},
  suddenStop:{name:'突然停止する前方車両',where:'road',good:'前の車の急な停止に、車間距離をとって対応した',tip:'前の車はいつ止まるか分かりません。止まれるだけの車間距離をとり、2〜3台先まで見て、早めにアクセルを戻します。',
    place(c){const v=new Veh('car',hpick(['compact','taxi','kei','sedan']));v.evt=true;const l=c.r.lanes(c.dir)[0];let ph=-1,t=0;const wait=hrange(2,6),dec=hrange(5.0,6.2);const e=evAdd({k:'suddenStop',ph:0,v,update(dt){const p=PLAYER;
          if(ph===-1){const ln=(p.lanesNow&&p.lanesNow.find(x=>x.kind==='main'&&x.road===c.r))||null;if(!ln)return;const u=ln.uOf(p.loc.s);if(p.v<3||ln.len-u<62)return;const at=u+Math.max(20,p.v*2.2+6)+(wetRoad()?9:0);if(ln.agents.some(q=>q.o!==p&&q.u>u&&q.u<at+9)){return;}v.place(ln,at);v.v=p.v;VEH.push(v);ph=0;t=0;return;}
          if(ph>0)hzWatch(e,v,dt);},cleanup(){v.remove();}});
      v.script=(o,dt)=>{t+=dt;const p=PLAYER,gap=Math.hypot(o.x-p.x,o.z-p.z)-p.L/2-o.L/2;const vl=c.r.speedLimit().v/KMH*0.8;
        if(ph===0){const a=clamp((vl-o.v)*0.8,-1.2,gap>34?0:1.4);o.v=Math.max(0,o.v+a*dt);const vv=Math.min(p.v,c.r.speedLimit().v/KMH),need=vv*HZ.react+Math.max(0,vv*vv/(2*hzDec())-o.v*o.v/(2*dec))+2,rest=o.lane.len-o.u;if(t>wait&&gap>=need&&gap<need+22&&p.v>4&&rest>14){ph=1;t=0;hzReveal(e,gap);const q=HZ.log[HZ.log.length-1];q.need=+need.toFixed(1);q.ok=true;e.rv.ok=true;e.rv.need=need;}else if(rest<13){o.script=null;e.state='done';e.ok=true;e.skip=true;}}
        else if(ph===1){danger();o.v=Math.max(0,o.v-dec*dt);if(o.v===0){ph=2;t=0;}}else if(ph===2){if(t>2.6){hzOK(e,!J.log.some(q=>q.id==='tail'&&J.t-q.t<8));o.script=null;}}
        o.brake=ph>=1;o.u+=o.v*dt;if(o.u>=o.lane.len){o.u=o.lane.len-0.05;o.script=null;}o.pose();setCarLights(o.m,{brake:o.brake,head:ENV.dark||wetRoad()});};return e;}},
  jamAhead:{rl:5,name:'交差点の先の渋滞',where:'node',turn:'S',good:'前が詰まっている交差点に入らずに待った',tip:'青信号でも、交差点の先に自分の車が入る場所がなければ、停止線の手前で待ちます（第50条第1項）。',
    place(c){const n=c.n,L2=OPP[c.leg],eo=n.legs[L2];if(!eo)return null;const r=eo.road,dir=eo.end==='start'?1:-1,cars=[];const x0=(n.xwalk[L2]?n.xwW:0)+hrange(0.6,1.8);
      for(const l of r.lanes(dir))for(let i=0;i<4;i++){const v=new Veh('car',hpick(['kei','compact','sedan','van','taxi','suv']));v.evt=true;const u=x0+v.L/2+i*6.6+hr()*0.7;if(u>l.len-10)break;v.place(l,u);v.v=0;v.script=(o)=>{o.v=0;setCarLights(o.m,{brake:true,head:ENV.dark||wetRoad()});};VEH.push(v);cars.push(v);}
      let wait=0,tin=0;const hold=hrange(4,7);return evAdd({k:'jamAhead',ph:0,cars,update(dt){const A=J.A,p=PLAYER,mine=A&&A.n===n&&A.L===c.leg,sg=SIGS.get(n.k);
          if(this.ph<2&&mine&&A.dLine<50&&A.dLine>3&&sg&&(sg.stateFor(c.leg)!=='G'||sg.remain()<4)&&A.dLine>8)sg.setPhase(grpOf(c.leg),'G',1);
          if(this.ph===0&&mine&&A.dLine<58){this.ph=1;hzReveal(this,A.dLine);}
          if(this.ph===1){if(this.react===null&&(INPUT.brk>0.08||p.v<1))this.react=J.t-this.rv.t;if(mine&&p.v<0.3&&A.dLine>-0.5&&A.dLine<48)wait+=dt;/* 前の車の後ろで待っているときも数える */if(J.t-this.rv.t>40)wait=99;if(J.N&&J.N.n===n&&p.v<0.4){tin+=dt;if(tin>1.2){violate('box50','前が詰まっているのに交差点へ入り、中で止まりました。',30);rel(this,false);}}if(wait>hold)rel(this,true);}
          function rel(e,ok){e.ph=2;cars.forEach((v,i)=>{v.script=null;v.aggr=0.9;});hzOK(e,ok);}},cleanup(){cars.forEach(v=>v.remove());}});}},
  blindX:{name:'見通しの悪い交差点',where:'blind',good:'見通しの悪い交差点を徐行して、横から来た車・自転車に対応した',tip:'左右が見えない信号のない交差点では徐行します（第42条第1号）。止まれる速さで少しずつ進み、カーブミラーと目の両方で確かめます。',
    place(c){const n=c.n,side=hr()<0.5?'L':'R',kind=hpick(['bike','bike','car']);const h0=legHeading[c.leg],h=wrapA(h0+(side==='L'?Math.PI/2:-Math.PI/2)),f=fwd(h),rt=rightV(h);const v=new Veh(kind==='bike'?'bike':'car',kind==='bike'?'bike':hpick(['kei','compact']));v.evt=true;v.offLane=true;const spd=kind==='bike'?hrange(3.6,4.6):hrange(4.2,5.6),off=kind==='bike'?-1.6:-1.15;let u=-(n.hx+v.L/2+hrange(7,9.5)),go=0;const pose=()=>{v.x=n.x+f.x*u+rt.x*off;v.z=n.z+f.z*u+rt.z*off;v.h=h;v.y=0;v.m.grp.position.set(v.x,0,v.z);v.m.grp.rotation.y=-h;};pose();v.hidden=false;VEH.push(v);
      const e=evAdd({k:'blindX',ph:0,v,side,update(dt){const p=PLAYER,A=J.A,mine=A&&A.n===n&&A.L===c.leg;if(go)hzWatch(this,v,dt);if(!go&&mine&&A.dEdge<9.5&&A.dEdge>=hzNeed(Math.min(p.v,10/KMH))-0.8){go=1;hzReveal(this,A.dEdge);const q=HZ.log[HZ.log.length-1];this.rv.need=hzNeed(Math.min(p.v,10/KMH));q.need=+this.rv.need.toFixed(1);q.ok=this.rv.ok=A.dEdge>=this.rv.need-1;}
          else if(!go&&J.N&&J.N.n===n){this.ph=9;}
          if(this.ph===9&&!J.N){hzOK(this,!J.log.some(q=>q.id==='blind'));}
          if(go&&u>n.hx+3)hzOK(this,!J.log.some(q=>q.id==='blind'||q.id==='leftPri'));},cleanup(){v.remove();}});
      v.script=(o,dt)=>{const p=PLAYER;const inX=inNode(n,p.x,p.z,0.8);const ahead=u<-(n.hx-0.6);const tgt=!go?0:(inX&&ahead)?0:spd;const dv=clamp(tgt-o.v,-5*dt,2.6*dt);o.v=Math.max(0,o.v+dv);if(go&&go<2&&o.v<2){o.v=Math.max(o.v,2);go=2;}u+=o.v*dt;pose();if(o.kind==='car')setCarLights(o.m,{brake:tgt===0,head:ENV.dark||wetRoad()});if(u>60){o.v=0;}};return e;}},
  ambulance:{rl:5,name:'救急車の接近',where:'road',good:'救急車に安全に進路を譲った',tip:'サイレンが聞こえたら、どこから来るかを確かめ、交差点を避けて左に寄り、一時停止します（交差点の付近でなければ、左に寄って進路を譲ります。第40条）。',
    place(){const wait=hrange(3,7);let t=0,a=null;return evAdd({k:'ambulance',ph:0,update(dt){const p=PLAYER;if(this.ph===0){if(p.v>2)t+=dt;if(t>wait&&J.A&&J.A.dEdge>70){a=evAmbulance();if(a){this.ph=1;this.rv={t:J.t,d:110,v:p.v,need:0,ok:true};this.react=null;this.minGap=99;this.minTTC=99;HZ.log.push({k:'ambulance',d:110,need:0,v:+(p.v*KMH).toFixed(0),ok:true});}}}
          else if(this.ph===1){if(this.react===null&&(p.blink==='L'||INPUT.brk>0.05))this.react=J.t-this.rv.t;if(a.passed||a.done){this.ph=2;hzOK(this,!J.log.some(q=>q.id==='emerg'));}}},cleanup(){}});}},
  roadwork:{rl:4,name:'前方の道路工事',where:'road',good:'工事で狭くなった所を、早めの合図と確認で安全に通った',tip:'工事の看板が見えたら速度を落とし、3秒前に合図を出して、右後ろを確かめてから早めに車線を移ります。作業員が出てくることもあります。',
    place(c){const s0=c.s,L=hrange(20,30),dir=c.dir,r=c.r,objs=[];const g=new THREE.Group();scene.add(g);const box=(s,ins,w,h,l,col,y=0,ry=0)=>{const P=edgePos(r,s,dir,ins);const m=new THREE.Mesh(GEO.box,lambert(col));m.scale.set(w,h,l);m.position.set(P.x,P.y+y+h/2,P.z);m.rotation.y=-P.h+ry;m.castShadow=true;g.add(m);return m;};
      const cone=(s,ins)=>{const P=edgePos(r,s,dir,ins);const k=GEO.cone||(GEO.cone=new THREE.ConeGeometry(1,1,14));const m=new THREE.Mesh(k,lambert(0xe2511c));m.scale.set(0.15,0.7,0.15);m.position.set(P.x,P.y+0.38,P.z);m.castShadow=true;g.add(m);const b=new THREE.Mesh(GEO.box,lambert(0x202224));b.scale.set(0.38,0.05,0.38);b.position.set(P.x,P.y+0.03,P.z);b.rotation.y=-P.h;g.add(b);const w=new THREE.Mesh(k,lambert(0xf4f4f0));w.scale.set(0.105,0.16,0.105);w.position.set(P.x,P.y+0.46,P.z);g.add(w);};
      const W=2.7;for(let i=0;i<=5;i++)cone(s0-dir*(2+i*3.2),W*(1-i/5.5));for(let u=0;u<=L;u+=3)cone(s0+dir*u,W);for(let u=4;u<L-3;u+=2.2){box(s0+dir*u,W-0.35,0.05,0.8,1.9,(u/2.2|0)%2?0xf2b21a:0xf4f4f0,0.15);}
      box(s0+dir*(L*0.62),1.25,1.7,1.0,3.6,0xe7b321,0.45);box(s0+dir*(L*0.62-1.1),1.25,1.5,1.0,1.3,0x2a2d30,1.45);box(s0+dir*(L*0.62+2.6),1.25,0.3,2.3,0.3,0xe7b321,1.0);// 小型の建設機械（形は簡略）
      // 看板（柄は独自）：約50m手前・約25m手前・工事の先頭
      const tex=(t,sub)=>{const cv=cvs(256,320),x=cv.getContext('2d');x.fillStyle='#f3f1ea';x.fillRect(0,0,256,320);x.fillStyle='#15316e';x.fillRect(0,0,256,70);txt(x,'ご協力ください',128,36,28,'#fff',FONT_JP,'center','bold');txtFit(x,t,128,150,64,236,'#c5261d',FONT_JP,'center','bold');txtFit(x,sub,128,240,40,236,'#15316e',FONT_JP,'center','bold');return texFrom(cv);};
      const sign=(s,t,sub)=>{const P=edgePos(r,s,dir,0.35);const m=new THREE.Mesh(new THREE.PlaneGeometry(0.9,1.12),new THREE.MeshLambertMaterial({map:tex(t,sub),side:THREE.DoubleSide}));m.position.set(P.x,P.y+0.72,P.z);m.rotation.y=-P.h;g.add(m);};sign(s0-dir*52,'道路工事中','この先 50m');sign(s0-dir*30,'左車線','通行できません');sign(s0-dir*18.5,'右へ','寄ってください');
      const add=(s,ins,l,w,lab,ry=0)=>{const P=edgePos(r,s,dir,ins);const l0=r.lanes(dir)[0];const o={x:P.x,z:P.z,y:P.y,h:wrapA(P.h+ry),L:l,W:w,model:{grp:new THREE.Group()},label:lab,dLane:(P.t-l0.tC)*dir,road:r,s,dir,work:true};NET.obst.push(o);objs.push(o);};add(s0+dir*L/2,W/2,L,W-0.1,'工事の区画に接触しました。');add(s0-dir*8,W*0.30,12,W*0.6,'工事の区画に接触しました。');
      const ps=[];for(let i=0;i<2;i++){const p=new Ped('adult');p.reserved=true;PEDS.push(p);const P=edgePos(r,s0+dir*(L*0.25+i*5),dir,1.0+i*0.6);p.set(P.x,P.z,wrapA(P.h+Math.PI*(i?0.5:0.9)));p.y=P.y;p.onWalk=true;p.show(true);p.onWalk=true;p.mode='script';p.v=0;p.script=()=>{p.v=0;};ps.push(p);}
      return evAdd({k:'roadwork',ph:0,s0,update(){const d=distOnRoad(r,s0,dir);if(d===null)return;if(this.ph===0&&d<62&&d>0){this.ph=1;hzReveal(this,d-PLAYER.L/2-16);}if(this.ph===1){if(this.react===null&&(PLAYER.blink==='R'||(J.lane&&J.lane.idx>0)))this.react=J.t-this.rv.t;if(d<-L-3){this.ph=2;hzOK(this,!J.log.some(q=>['laneBlink','cutIn'].includes(q.id)&&J.t-q.t<20));}}},cleanup(){for(const o of objs){const i=NET.obst.indexOf(o);if(i>=0)NET.obst.splice(i,1);}scene.remove(g);g.traverse(m=>{if(m.material){if(m.material.map)m.material.map.dispose();m.material.dispose();}});ps.forEach(p=>{p.show(false);p.reserved=false;});}});}},
};
function hzPlace(k,c){const e=HAZ[k].place(c);if(e){e.k=k;HZ.cur.push(e);STAGE.lessonHint=HAZ[k].tip;}return e;}
const roadCtx=(name,x,z,toward,ds=0)=>{const q=sjPose(name,x,z,toward);return{r:q.road,dir:q.dir,s:q.s+q.dir*ds};};
const nodeCtx=(x,z,leg)=>({n:sjNodeAt(x,z),leg});
// ---- 乱数シード：同じ番号なら、できごとの種類・位置・時機、はじめの車・人の配置、信号の位置が同じになる ----
const sig0=new Map();
loadMap=((f)=>function(id){f(id);if(NET.map&&NET.map.id==='real'){if(!sig0.size)for(const[k,s]of SIGS)sig0.set(k,[s.i,s.t]);}})(loadMap);
startStage=((f)=>function(i){const ext=window.__seed;const sd=ext!==undefined?ext:(REAL.nextSeed||1+Math.floor(Math.random()*9999));REAL.nextSeed=null;REAL.seed=sd;HZ.seed=sd;HZ.rng=rng(sd*7919+17);HZ.cur=[];HZ.log=[];for(const[k,q]of sig0){const s=SIGS.get(k);if(s){s.i=q[0];s.t=q[1];s.hold=0;}}
  const s=STAGES[i],d=realDens(),T=s.traffic0||(s.traffic0=s.traffic||MAPS.real.traffic);s.traffic=Object.assign({},T,{n:s.fixTraffic?T.n:Math.round((T.n||0)*d[2])});if(s.envSel!==false){const e=REAL.env||'day';s.env=e;s.envLabel=envName(e);}
  TRAFFIC.recT=0;window.__seed=sd;try{f(i);}finally{if(ext===undefined)delete window.__seed;else window.__seed=ext;}REV.start();})(startStage);
// ---- 教習 ----
const drillEnd=(dist=22)=>{const e=HZ.cur[0];if(!e||STAGE.over)return;if(e.state!=='done'){if(PLAYER.odo>280||STAGE.time>150){STAGE.lessonHint=null;finishStage({off:true});}return;}/* 道を外れた・止まったまま：そこで終わる */if(e.o0===undefined){e.o0=PLAYER.odo;e.t0=STAGE.time;}if((PLAYER.odo-e.o0>dist&&!J.N)||STAGE.time-e.t0>16)finishStage({});};
const navSay=(k,t,d=null)=>()=>{setNav(k,d,t);return true;};
const HDRILL=[
  {k:'parkedPed',start:()=>sjStart('東通り',-540,-200,'S'),ctx:()=>roadCtx('東通り',-526,-125,'S'),nav:['S','東通りを南へ。左側に止まっている車に注意']},
  {k:'rightMoto',start:()=>sjStart('北通り',-645,-213,'E'),ctx:()=>nodeCtx(-551,-228,'W'),goal:()=>sjGoal('東通り',-520,-95,'S'),blink:'R'},
  {k:'leftBike',start:()=>sjStart('東通り',-540,-200,'S'),ctx:()=>nodeCtx(-509,-43,'N'),goal:()=>sjGoal('中央通り',-425,-58,'E')},
  {k:'xwalkPed',start:()=>sjStart('東京都道新宿副都心八号線',-300,-264,'S'),ctx:()=>({X:XWALKS.find(X=>X.node&&X.node===sjNodeAt(-337,-218)&&X.L==='N')}),nav:['S','この先の横断歩道に注意']},
  {k:'suddenStop',start:()=>sjStart('東通り',-425,330,'N'),ctx:()=>roadCtx('東通り',-440,270,'N'),nav:['S','前の車について走りましょう']},
  {k:'jamAhead',start:()=>sjStart('東通り',-540,-200,'S'),ctx:()=>nodeCtx(-509,-43,'N'),goal:()=>sjGoal('東通り',-484,95,'S')},
  {k:'blindX',start:()=>practicePose('prxS',6,1),ctx:()=>({n:NET.nodeById.px,leg:'S'}),nav:['S','この先の交差点を直進（信号なし）'],practice:1},
  {k:'ambulance',start:()=>sjStart('東通り',-425,330,'N'),ctx:()=>({}),nav:['S','東通りを北へ']},
  {k:'roadwork',start:()=>sjStart('東通り',-425,330,'N'),ctx:()=>roadCtx('東通り',-447,248,'N'),nav:['S','この先の工事に注意']}];
function practicePose(id,s,dir){const r=NET.byId[id],P=edgePos(r,s,dir,PLAYER.W/2+(r.type==='RES'?0.35:0.5));return{x:P.x,z:P.z,y:P.y,h:P.h};}
for(const[i,d]of HDRILL.entries()){const H=HAZ[d.k];STAGES.push({id:'h'+(i+1),cat:'haz',map:'real',hz:d.k,name:H.name,desc:d.practice?'練習コース（架空の道）':'西新宿の道',env:'day',envLabel:'昼・晴れ',autoReady:true,startRules:false,fixTraffic:true,
  intro:'この場面だけを、くり返し練習します。位置・時機・相手の種類は、シード番号で決まります。結果の画面から、同じ番号でもう一度走れます。',points:[H.tip,'相手が動き出すのは、制限速度以内で走り、気づいてすぐにブレーキを踏めば止まれる距離があるときだけです'],
  traffic:d.practice?{n:0,bikes:0,peds:0}:{n:['jamAhead','rightMoto','leftBike'].includes(d.k)?4:6,bikes:0,peds:40,mix:MAPS.real.traffic.mix},startPose:d.start,goalPose:d.goal||(()=>null),way:[],
  setup(){if(!d.practice)busPaxInit();if(d.nav)STAGE.navFn=navSay(...d.nav);const c=d.ctx();hzPlace(d.k,c);PLAYER.pbrake=false;STAGE.tick=()=>{if(AUTO.on)autoTune();drillEnd(d.goal?14:22);};}});}
// 決められたコースの中に、シードで選んだできごとを3つ入れる
STAGES.push({id:'r5',cat:'real',map:'real',name:'危険予測コース',desc:'約600mのコースで、何が起きるか分からない（できごと3つ）',env:'day',envLabel:'昼・晴れ',autoReady:true,intro:'北通り→東通り→ふれあい通り。途中で、危険な場面が3つ起きます。どこで何が起きるかはシード番号で変わります。',points:['「〜かもしれない」と考えて、早めにアクセルを戻す','同じシード番号なら、同じ場面を何度でも練習できる'],
  startPose:()=>sjStart('北通り',-645,-213,'E'),goalPose:()=>sjGoal('ふれあい通り',-556,154,'W'),way:[],
  setup(){busPaxInit();sjWay([-551,-228],[-478,140]);const slots=[()=>['rightMoto',nodeCtx(-551,-228,'W')],()=>{const k=hpick(['parkedPed','suddenStop','roadwork']);return[k,k==='roadwork'?roadCtx('東通り',-530,-140,'S'):roadCtx('東通り',-526,-125,'S')];},()=>['jamAhead',nodeCtx(-509,-43,'N')],()=>{const k=hpick(['parkedPed','roadwork'].filter(q=>!REAL.plan.includes(q)));return[k,roadCtx('東通り',-498,34,'S')];}];
    const drop=Math.floor(hr()*slots.length);REAL.plan=[];slots.forEach((f,i)=>{const a=f();if(i===drop)return;REAL.plan.push(a[0]);hzPlace(a[0],a[1]);});STAGE.lessonHint=null;STAGE.tick=()=>{if(AUTO.on)autoTune();};}});
// 運転操作の練習（架空の道）：坂道発進・下り坂・停止距離
STAGES.push({id:'r3',cat:'real',map:'real',name:'運転操作の練習（架空の道）',desc:'内輪差・坂道発進・下り坂・停止距離・横断歩道',env:'day',envLabel:'昼・晴れ',autoReady:true,fixTraffic:true,traffic:{n:0,bikes:0,peds:0},intro:'車の動きを確かめるための、架空の一本道です。上り8％の坂で止まって発進し、下り坂では速度を抑えます。最後に停止位置に止めます。',points:['走り出してすぐ左の広場：ハンドルをいっぱいに切って回ると、内輪差を数字で確かめられる（上からの視点が見やすい）','坂道発進：ブレーキを離してからアクセルを踏むまでの間に車が下がる。パーキングブレーキをかけ、アクセルを軽く踏んでから解除すると下がりにくい','下り坂：アクセルを戻しただけでは速度が落ちない。早めにブレーキを','止まるたびに、実際の停止距離と計算上の値を表示します'],
  startPose:()=>practicePose('pr1',14,1),goalPose:()=>goalFrom({road:NET.byId.pr1,s:440,dir:1}),way:[],
  setup(){const X=XWALKS.find(X=>X.mid&&X.r===NET.byId.pr1);HZ.cur=[];if(X)hzPlace('xwalkPed',{X});STAGE.navFn=()=>{const p=PLAYER;if(!p.loc||p.loc.kind!=='lot')return false;const R=turnRadii(p.steer);setNav('S',null,Math.abs(p.steer)<0.03?'ハンドルを切ると、内輪差を表示します':`内輪差 ${R.inDiff.toFixed(2)}m・外輪差 ${R.outDiff.toFixed(2)}m（外側の前輪の半径 ${R.frontOut.toFixed(1)}m）`);return true;};let ph=0,v0=0,s0=0,tb=0,hill=0;STAGE.tick=()=>{const p=PLAYER;if(AUTO.on)autoTune();const q=p.loc;const s=q&&q.kind==='road'?q.s:0;
      if(s>96&&s<128&&!hill){hill=1;coach('上り坂の途中で一度止まり、坂道発進をしてみましょう（看板はありません。登り始めたら止まります）。',7,1);}
      if(hill===1&&p.v===0&&(p.grade||0)>0.05){hill=2;p.hillX=p.odo;REAL.hill={back:0,s0:s};coach('止まりました。ブレーキを離すと下がります。{pb}をかけてからアクセルを軽く踏み、解除して発進します。',8,1);}
      if(hill===2){REAL.hill.back=Math.max(REAL.hill.back,REAL.hill.s0-s);if(s>REAL.hill.s0+4){hill=3;toast(REAL.hill.back<0.3?'good':'info','坂道発進',0,`後ろへ下がった距離 約${REAL.hill.back.toFixed(1)}m`);}}
      if(ph===0&&p.braking&&INPUT.brk>0.3&&p.v>5){ph=1;v0=p.v;s0=p.odo;}else if(ph===1){if(INPUT.brk<0.1&&p.v>0.5)ph=0;else if(p.v===0){ph=0;const mu=p.muNow;toast('info','停止距離（制動距離）',0,`${Math.round(v0*KMH)}km/hから ${(p.odo-s0).toFixed(1)}m。全力でかけたときの計算値 ${(v0*v0/(2*mu*9.8)).toFixed(1)}m＋空走 約${v0.toFixed(1)}m（1秒）`);}}};}});
// お手本の自動運転：矢印・合図の間だけ速度を抑える（r1 と同じ）
// 交差点の先の渋滞・見通しの悪い交差点では、停止線の手前で待つ
function autoHold(){const A=J.A;if(!A||J.N)return null;for(const e of HZ.cur){if(e.state==='done')continue;if(e.k==='jamAhead'&&e.ph===1&&A.dLine<45)return Math.max(0,A.dLine-1.2);if(e.k==='blindX'&&e.rv)return Math.max(0,A.dEdge-0.8);}
  if(AUTO.pbSet&&PLAYER.pbrake){act('pb',true);AUTO.pbSet=false;}return null;}
function autoTune(){const a=AUTO.agent;STAGE.autoStop=autoHold;if(!a){return;}const w=a.next&&!a.next.conn&&a.next.need&&a.lane&&!a.lc&&!a.next.need.includes(a.lane);const lim=ENV.wx==='snow'?28:ENV.wx==='rain2'?38:0;/* 雪・大雨では速度を抑える */AUTO.maxKmh=w?24:lim;}
