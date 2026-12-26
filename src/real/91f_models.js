// ===== src/real/91f_models.js : REAL 専用の車の3Dモデル（assets/real/cars/） =====
// もとのゲームの assets/cars/ は、窓を抜いた車体とガラスを別々に丸めていて、窓と屋根・柱の間に穴がある。REAL では、作り直した11車種を読む。
// 寸法・当たり判定・灯火の種類は同じ。?near=old を付けると、直す前の車と歩行者にもどる（比較・切り戻し用）
REAL.nearOld=new URLSearchParams(location.search).get('near')==='old';
if(!REAL.nearOld)CARASSET.urls=Object.fromEntries(CARASSET.kinds.map(k=>[k,CARASSET.base+'real/cars/'+k+'.glb?v='+(window.REAL_CARVER||'')]));
