// ===== src/real/91f_models.js : REAL 専用の車の3Dモデル（assets/real/cars/）と、新しい見た目の切り替え =====
// 新しい見た目（Phase 11B：車・人・夜の窓明かり・接地の影）は試験設定。初めは切ってある。設定の画面か ?look=new で使う。?look=old なら必ず今までの見た目
{const u=new URLSearchParams(location.search).get('look');REAL.look=u==='new'||u==='old'?u:store('look')==='new'?'new':'old';}
// ミラーの場所。左右を見る操作・ミラーの確認の判定（採点）は変えない
{const m=store('mir');REAL.mir=['both','cabin','frame','seat'].includes(m)?m:'both';}
function realMir(m){REAL.mir=m;const u=MIR_URL||m;document.body.classList.toggle('mirCabin',u==='cabin');if(REAL.gfx)REAL.gfx.cabinMirrors(u!=='frame');}
function realLook(on){REAL.look=on?'new':'old';if(REAL.gfx)REAL.lookReady=REAL.gfx.setLook(on);return REAL.lookReady;}
// もとのゲームの assets/cars/ は、窓を抜いた車体とガラスを別々に丸めていて、窓と屋根・柱の間に穴がある。REAL では、作り直した11車種を読む。
// 寸法・当たり判定・灯火の種類は同じ。?near=old を付けると、直す前の車と歩行者にもどる（比較・切り戻し用）
// 描画側（real/actors.js）が、車のまとまりから車種と灯火の状態を引けるようにする印
makeCar=((f)=>function(type,color){const m=f(type,color);m.grp.userData.car=m;return m;})(makeCar);
REAL.nearOld=new URLSearchParams(location.search).get('near')==='old';
if(!REAL.nearOld)CARASSET.urls=Object.fromEntries(CARASSET.kinds.map(k=>[k,CARASSET.base+'real/cars/'+k+'.glb?v='+(window.REAL_CARVER||'')]));
