// 運転席の動く部分：メーター（速度・回転・シフト・合図・警告灯）、ワイパー、フロントガラスの雨粒、シートベルト
import * as THREE from 'three';
import { fx } from '#shared';
const KMH = 3.6, A0 = 2.4, A1 = 7.0;
export function createLive() {
  const face = document.createElement('canvas'); face.width = 768; face.height = 288; const x = face.getContext('2d'); const base = document.createElement('canvas'); base.width = 768; base.height = 288; const bx = base.getContext('2d');
  const F = 'system-ui,"BIZ UDPGothic",sans-serif', cy = 152, R = 118, CX = [150, 618];
  // 目盛り（動かないので一度だけ描く）：左が回転計（×1000回転/分）、右が速度計（km/h）
  bx.fillStyle = '#050607'; bx.fillRect(0, 0, 768, 288);
  for (const [cx, n, lab, red] of [[CX[0], 9, (i) => i, 6.5], [CX[1], 10, (i) => i * 20, 99]]) { bx.lineWidth = 3; bx.strokeStyle = '#39424a'; bx.beginPath(); bx.arc(cx, cy, R, A0, A1); bx.stroke(); if (red < 9) { bx.strokeStyle = '#c2352b'; bx.lineWidth = 7; bx.beginPath(); bx.arc(cx, cy, R - 4, A0 + red / 8 * (A1 - A0), A1); bx.stroke(); }
    for (let i = 0; i < n; i++) { const a = A0 + i / (n - 1) * (A1 - A0); bx.strokeStyle = '#e4e9ec'; bx.lineWidth = 5; bx.beginPath(); bx.moveTo(cx + Math.cos(a) * (R - 3), cy + Math.sin(a) * (R - 3)); bx.lineTo(cx + Math.cos(a) * (R - 18), cy + Math.sin(a) * (R - 18)); bx.stroke(); if (i < n - 1) { const b = a + 0.5 / (n - 1) * (A1 - A0); bx.lineWidth = 2; bx.beginPath(); bx.moveTo(cx + Math.cos(b) * (R - 3), cy + Math.sin(b) * (R - 3)); bx.lineTo(cx + Math.cos(b) * (R - 11), cy + Math.sin(b) * (R - 11)); bx.stroke(); }
      bx.fillStyle = '#dfe5e8'; bx.font = `700 ${n > 9 ? 23 : 27}px ${F}`; bx.textAlign = 'center'; bx.textBaseline = 'middle'; bx.fillText(String(lab(i)), cx + Math.cos(a) * (R - 38), cy + Math.sin(a) * (R - 38)); } bx.fillStyle = '#8b979e'; bx.font = `500 17px ${F}`; bx.fillText(cx < 300 ? '×1000/min' : 'km/h', cx, cy + 62); }
  const tex = new THREE.CanvasTexture(face); tex.colorSpace = THREE.SRGBColorSpace; tex.anisotropy = 4; let key = '', tm = -1e9;
  const needle = (cx, k) => { const a = A0 + Math.min(1.02, Math.max(0, k)) * (A1 - A0); x.strokeStyle = '#ff5a36'; x.lineWidth = 6; x.lineCap = 'round'; x.beginPath(); x.moveTo(cx - Math.cos(a) * 16, cy - Math.sin(a) * 16); x.lineTo(cx + Math.cos(a) * (R - 22), cy + Math.sin(a) * (R - 22)); x.stroke(); x.fillStyle = '#1b1f22'; x.beginPath(); x.arc(cx, cy, 15, 0, 7); x.fill(); };
  const arrow = (cx, s, on) => { x.fillStyle = on ? '#37e06a' : '#15241b'; x.beginPath(); x.moveTo(cx + s * 24, 38); x.lineTo(cx, 16); x.lineTo(cx, 29); x.lineTo(cx - s * 20, 29); x.lineTo(cx - s * 20, 47); x.lineTo(cx, 47); x.lineTo(cx, 60); x.closePath(); x.fill(); };
  function draw(p, now) { const kmh = Math.abs(p.v) * KMH, bl = (p.blinkT % 0.8) < 0.4, L = (p.blink === 'L' || p.hazard) && bl, Rr = (p.blink === 'R' || p.hazard) && bl; const k = [Math.round(kmh * 4), Math.round(p.rpm / 40), p.gear, p.vg, L, Rr, p.belt, p.lights, p.pbrake, p.abs].join(); if (k === key || now - tm < 45) return; key = k; tm = now;
    x.drawImage(base, 0, 0); needle(CX[0], p.rpm / 8000); needle(CX[1], kmh / 180); arrow(300, -1, L); arrow(468, 1, Rr); x.textAlign = 'center'; x.textBaseline = 'middle';
    x.fillStyle = '#f3f6f7'; x.font = `700 74px ${F}`; x.fillText(String(Math.round(kmh)), 384, 128); x.fillStyle = '#8b979e'; x.font = `500 18px ${F}`; x.fillText('km/h', 384, 172);
    ['P', 'R', 'N', 'D'].forEach((g, i) => { const on = g === p.gear; x.fillStyle = on ? '#ffffff' : '#4d585f'; x.font = `700 ${on ? 34 : 26}px ${F}`; x.fillText(g, 318 + i * 44, 212); });
    const lamp = (cx, t, on, c) => { x.fillStyle = on ? c : '#181c1f'; x.font = `700 21px ${F}`; x.fillText(t, cx, 258); }; lamp(300, 'ライト', p.lights, '#37e06a'); lamp(384, 'ベルト', !p.belt, '#ff4a3a'); lamp(468, p.abs ? 'ABS' : 'Pブレーキ', p.pbrake || p.abs, p.abs ? '#ffb020' : '#ff4a3a'); tex.needsUpdate = true; }
  // ---- ワイパーとフロントガラス ----
  // ガラスの面の座標：原点はガラスの下端の中央、X は右、Y はガラスに沿って上、Z は車内側
  const T0 = new THREE.Vector3(0, 0.95, -1.075), TL = Math.atan2(0.52, 0.745); const W = new THREE.Group(); W.position.copy(T0); W.rotation.x = Math.PI / 2 - TL;
  const ARMS = [[0.40, 0.62, -1], [-0.24, 0.50, -1]]; // 運転席側（右）・助手席側：軸の位置と長さ。止まっているときは左へ寝る
  const REST = 0.09, SWEEP = 1.72; const arms = []; const U = { t: { value: 0 }, sn: { value: 0 }, lum: { value: 1 }, amt: { value: 0 }, wet: { value: 0 }, ph: { value: 9 }, per: { value: 1.3 }, asp: { value: 1 } };
  let lvl = 0, ph = 9, on = 0, amt = 0, last = 0, drop, belt1, belt2;
  function build(G, m) { G.add(W); const rub = fx(new THREE.MeshStandardMaterial({ color: 0x0c0d0e, roughness: 0.7 }), null, 'rub');
    for (const [ax, len] of ARMS) { const a = new THREE.Group(); a.position.set(ax, -0.035, -0.012); W.add(a); const arm = new THREE.Mesh(new THREE.BoxGeometry(len * 0.62, 0.014, 0.008), rub); arm.position.set(-len * 0.31, 0, 0); a.add(arm); const bl = new THREE.Mesh(new THREE.BoxGeometry(len * 0.86, 0.016, 0.014), rub); bl.position.set(-len * 0.57, -0.006, -0.004); a.add(bl); const cap = new THREE.Mesh(new THREE.CylinderGeometry(0.016, 0.016, 0.02, 12), m.low); cap.rotation.x = Math.PI / 2; a.add(cap); arms.push(a); }
    const g = new THREE.PlaneGeometry(1.5, 0.92); g.translate(0, 0.45, -0.02);
    drop = new THREE.Mesh(g, new THREE.ShaderMaterial({ transparent: true, depthWrite: false, side: THREE.DoubleSide, uniforms: U, vertexShader: 'varying vec2 q;void main(){q=position.xy;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}',
      fragmentShader: `varying vec2 q;uniform float t,amt,ph,per,sn,lum;float h(vec2 p){vec3 a=fract(vec3(p.xyx)*.1031);a+=dot(a,a.yzx+33.33);return fract((a.x+a.y)*a.z);}
      // ブレードが最後に通ってからの時間（秒）。通っていない所は大きな値
      float since(vec2 c,float len){vec2 d=q-c;float r=length(d);if(r>len||r<len*.13)return 99.;float a=atan(d.y,-d.x);float u=(a-${REST.toFixed(3)})/${SWEEP.toFixed(3)};if(u<-.02||u>1.02)return 99.;u=clamp(u,0.,1.);float up=acos(1.-2.*u)/6.2831853,dn=1.-up;return (ph>=dn?ph-dn:ph>=up?ph-up:ph+per-dn)*1.;}
      float layer(vec2 p,float s,float k){vec2 g=p*s,i=floor(g),f=fract(g)-.5;float n=h(i+k);vec2 o=vec2(h(i+k+3.1),h(i+k+7.7))-.5;float r=.08+.19*h(i+k+1.7);float d=length((f-o*.55)*vec2(1.,.82))/r;float e=smoothstep(1.,.72,d);float lit=smoothstep(.9,.2,length((f-o*.55)/r-vec2(-.25,.35)));return step(n,(k<1.?.62:.5)*(.35+.65*amt))*e*(.45+lit*1.3);}
      void main(){if(amt<.01)discard;float s=min(min(since(vec2(${ARMS[0][0]},-.035),.66),since(vec2(${ARMS[1][0]},-.035),.54)),20.);float fresh=clamp(s/2.2,0.,1.);float a=layer(q+vec2(0.,t*.004),92.,0.)*smoothstep(0.,.5,fresh)+layer(q*1.02+3.7,52.,5.)*smoothstep(.35,1.,fresh);float film=.05*smoothstep(0.,.06,s)*(1.-smoothstep(.06,.5,s));a=a*(.55+.45*amt)*step(.02,amt);if(sn>.5){a*=1.25;}gl_FragColor=vec4(vec3(.42,.45,.47)*(.35+a*.75)*lum,clamp(a*.34+film*amt,0.,.5));\n#include <tonemapping_fragment>\n#include <colorspace_fragment>\n}` })); drop.renderOrder = 1200; W.add(drop); drop.visible = false;
    // シートベルト：締めているときは右肩から左腰へ、外しているときは柱に沿って下がる
    const strap = (pts) => { const c = new THREE.CatmullRomCurve3(pts.map(p => new THREE.Vector3(...p))); const s = new THREE.Shape(); s.moveTo(-0.003, -0.024); s.lineTo(0.003, -0.024); s.lineTo(0.003, 0.024); s.lineTo(-0.003, 0.024); const o = new THREE.Mesh(new THREE.ExtrudeGeometry(s, { steps: 16, extrudePath: c, bevelEnabled: false }), fx(new THREE.MeshStandardMaterial({ color: 0x3b3d40, roughness: 0.85, side: THREE.DoubleSide }), null, 'strap')); G.add(o); return o; };
    belt1 = strap([[0.74, 1.16, 0.44], [0.58, 1.08, 0.24], [0.40, 0.88, 0.05], [0.24, 0.66, 0.04], [0.14, 0.54, 0.22]]); belt2 = strap([[0.735, 1.16, 0.46], [0.738, 0.95, 0.455], [0.74, 0.7, 0.45], [0.742, 0.5, 0.44]]); }
  function update(p, now) { const dt = Math.min(0.1, Math.max(0, (now - last) / 1000)); last = now; draw(p, now); belt1.visible = !!p.belt; belt2.visible = !p.belt;
    // ワイパーの動き：1往復の途中で切っても、元の位置まで戻ってから止まる
    const sp = p.wiper === 2 ? 0.95 : 1.5, per = p.wiper === 2 ? 1 : 1.12; if (p.wiper > 0 && !on) { on = 1; ph = 0; } if (on) { ph += dt / sp; if (ph >= per) { if (p.wiper > 0) ph -= per; else { on = 0; ph = 1; } } } else ph += dt / sp;
    const k = on ? 0.5 - 0.5 * Math.cos(2 * Math.PI * Math.min(1, ph)) : 0; for (const a of arms) a.rotation.z = -(REST + k * SWEEP); p.wipePh = on ? ph : null;
    amt += (lvl - amt) * Math.min(1, dt * (lvl > amt ? 0.5 : 0.25)); U.lum.value = api.lum; U.amt.value = amt; U.t.value = (now / 1000) % 1000; U.ph.value = on ? ph : 90; U.per.value = per; drop.visible = amt > 0.01; }
  const api = { face: tex, canvas: face, build, update, get rain() { return lvl > 0.02; }, lum: 1, level(v, s) { lvl = v; U.sn.value = s ? 1 : 0; if (v < 0.02) amt = 0; }, setAmt(v) { amt = v; }, wiperOn: () => on, phase: () => ph }; return api;
}
