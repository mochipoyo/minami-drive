// ===== src/real/99_glue.js : 仕上げ（既存の教習 r1・r2 への追加、事故の記録、確認用の入口） =====
crash=((f)=>function(reason,o){if(STAGE.over)return;f(reason,o);const l=J.log[J.log.length-1];if(l&&l.id==='crash'){Object.assign(l,{x:PLAYER.x,z:PLAYER.z,h:PLAYER.h,v:PLAYER.v});REV.mark(l);}})(crash);
for(const id of['r1','r2']){const s=STAGES.find(q=>q.id===id);s.setup=((f)=>function(){f&&f.call(this);busPaxInit();})(s.setup);}
// ルールの文章：数値が法令のものか目安かを、はっきり分ける（REAL の表示だけ）
RULES.turnFast.x='徐行は「直ちに停止できる速度」で進むことです（第2条第1項第20号）。法令に速度の数値はありません。このゲームでは、交差点の中で20km/hをこえると減点します。';
RULES.tail.x='前の車が急に止まっても追突しない距離を保ちます。法令に秒数の定めはありません。目安として「2秒以上」がよく使われます。このゲームでは、1秒未満が3秒続くと減点します。';
RULES.bike.x='自転車の右側を通るとき、十分な間隔がなければ、間隔に応じた安全な速度で進みます。法令に数値はなく、「1m程度」「20〜30km/h程度」は警察庁が示す目安です。';
RULES.blinkLate.x='右左折の合図は、交差点の手前の側端から30mの地点に達したときに出します（施行令第21条）。このゲームでは24mより手前なら減点しません。';
REAL.env=envParts(store('env')||'day').join(':');REAL.sway=store('sway')!==false;
REAL.phys=FOUR.on?'four':'classic';
Object.assign(REAL,{SEAT,seatScore,placeCams:(dt)=>placeCams(dt),CABIN,cabState,cabPhoto,realCabin,FOUR,VP,VG,CAMSW,fourLoad,fourStep,tyreF,CLK,IPL,REC,CARS,car:CARS.view,carNow:CARS.now,carView,realClock,WHEEL,PERF,realLook,realMir,Ped,Veh,PEDS,makeBike,makeMoto,pedGeo,legGeo,PEDKIND,makeCar,CARASSET,CARCOL,CAR,HZ,HAZ,RX,REV,RP,DRV,RULEDB,RDB,CATS,turnRadii,stopDist,steerCap,roadMu,hzNeed,stopSpotOK,realScore,replayOpen,replayPose,issues,bodyHit,updatePlayer,startStage:(i)=>startStage(i),violate:(...a)=>violate(...a),setEnv:(m)=>setEnv(m),PR,rearAxle,stopLineU,busPax:()=>busPax});
