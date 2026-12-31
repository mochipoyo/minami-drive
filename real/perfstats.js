// 計測の計算だけ（描画にも画面にも触らない）。ブラウザでも Node でも同じ結果になるので、tests/suite-real-perf.mjs がこのファイルを直接読んで確かめる
// ms：描画フレームの間隔（ミリ秒）の配列。間隔が1つもなければ null（未取得）
export function frameStats(ms) {
  const N = ms.length; if (!N) return null;
  const s = ms.slice().sort((a, b) => a - b); let sum = 0, over50 = 0; for (const v of s) { sum += v; if (v > 50) over50++; }
  const k = Math.ceil(N * 0.01); let slow = 0; for (let i = N - k; i < N; i++) slow += s[i];
  const pct = (p) => s[Math.min(N, Math.max(1, Math.ceil(N * p))) - 1]; const fps = (v) => v > 0 ? 1000 / v : null; // 時計の粒が粗くて 0ms の間隔が出たときは、最大FPS を未取得にする
  return { count: N, totalMs: sum, avgFps: fps(sum / N), low1Fps: fps(slow / k), low1Count: k, avgMs: sum / N, p95Ms: pct(0.95), p99Ms: pct(0.99), maxMs: s[N - 1], minMs: s[0], maxFps: fps(s[0]), over50 };
}
export const range = () => ({ n: 0, sum: 0, min: Infinity, max: -Infinity, add(v) { this.n++; this.sum += v; if (v < this.min) this.min = v; if (v > this.max) this.max = v; }, out() { return this.n ? { avg: Math.round(this.sum / this.n), min: this.min, max: this.max } : null; } });
export const isSoftware = (gpu) => /swiftshader|llvmpipe|software|basic render/i.test(gpu || '');
// 画像と形のメモリの推計（実測ではない）。scene から届く材質・形と、共有の uniform、描画先を数える。ブラウザや GPU ドライバーが使う分は入らない
const BPP = { 1009: 4, 1016: 8, 1015: 16, 1014: 4, 1020: 4, 1012: 2 }; // 1画素のバイト数（UnsignedByte・HalfFloat・Float・UnsignedInt…）。4成分とみなす
export function memoryEstimate(scene, extra = [], uniformsOf = null) {
  const tex = new Set(), geo = new Set(), rts = new Set(); const addT = (t) => { if (t && t.isRenderTargetTexture && t.renderTarget) { rts.add(t.renderTarget); return; } if (t && t.isTexture) tex.add(t); }; const addV = (v) => { if (!v) return; if (v.isTexture) addT(v); else if (v.isWebGLRenderTarget) rts.add(v); else if (Array.isArray(v)) v.forEach(addV); };
  const mats = new Set(); scene.traverse((o) => { if (o.geometry) geo.add(o.geometry); if (o.shadow && o.shadow.map) rts.add(o.shadow.map); for (const m of [].concat(o.material || [], o.customDepthMaterial || [])) mats.add(m); if (o.instanceMatrix) geo.add({ attributes: { m: o.instanceMatrix, c: o.instanceColor } }); });
  for (const m of mats) { for (const k in m) addV(m[k]); const u = m.uniforms || (uniformsOf && uniformsOf(m)); /* onBeforeCompile で足した画像も数える */ if (u) for (const k in u) addV(u[k] && u[k].value); } addV(scene.environment); addV(scene.background); extra.forEach(addV);
  let tb = 0, gb = 0, rb = 0;
  for (const t of tex) { const lv = t.mipmaps && t.mipmaps.length ? t.mipmaps : null; if (t.isCompressedTexture && lv) { for (const l of lv) tb += l.data ? l.data.byteLength : 0; continue; } const im = t.image || (t.source && t.source.data); if (!im) continue; const w = im.width || im.videoWidth || 0, h = im.height || im.videoHeight || 0; tb += w * h * (im.depth || 1) * (t.format === 1028 ? 1 : t.format === 1030 ? 2 : 4) * ((BPP[t.type] || 4) / 4) * (t.generateMipmaps ? 4 / 3 : 1); }
  for (const g of geo) { for (const k in g.attributes) { const a = g.attributes[k]; const arr = a && (a.data ? a.data.array : a.array); if (arr) gb += arr.byteLength; } if (g.index) gb += g.index.array.byteLength; }
  for (const r of rts) { const px = r.width * r.height * (r.depth || 1), ms = Math.max(1, r.samples || 0); for (const t of r.textures || [r.texture]) rb += px * (t.format === 1028 ? 1 : 4) * ((BPP[t.type] || 4) / 4) * (ms > 1 ? ms + 1 : 1); if (r.depthTexture || r.depthBuffer) rb += px * 4 * (ms > 1 ? ms + 1 : 1); }
  const mb = (v) => Math.round(v / 1e5) / 10; return { textureMB: mb(tb), geometryMB: mb(gb), targetMB: mb(rb), textures: tex.size, geometries: geo.size };
}
const f1 = (v, d = 1) => v === null || v === undefined ? '未取得' : v.toFixed(d);
// 貼り付け用の文章
export function perfText(r) {
  const c = r.conditions, d = r.display, F = r.frames, D = r.draw, M = r.memory; const L = [`【REAL 計測】${r.status === 'complete' ? '完了' : '未完了（' + r.reason + '）'}　ビルド ${r.build}　${r.at}`];
  L.push(`条件：${c.region}／${c.stage} ${c.stageName}／${c.envName}／交通量 ${c.trafficName}／シード ${c.seed}／${c.view === 'cockpit' ? '運転席' : '第三者視点'}／画質 ${c.quality}／${c.auto ? 'お手本の自動運転' : '手動'}`);
  L.push(`画面：${d.window}　DPR ${d.dpr}　描画 ${d.renderMin === d.renderMax ? d.renderMin : d.renderMin + '〜' + d.renderMax}（動的解像度 ${d.dynamicResolution ? 'あり' : 'なし'}・変化 ${d.resolutionChanges}回${d.fpsGoal ? '・目標 ' + d.fpsGoal + 'fps' : ''}）${d.hudBlur ? '　枠のぼかしあり' : ''}`);
  L.push(`端末：${r.device.ua}`, `GPU：${r.device.gpu || '未取得'}${r.device.softwareRenderer ? '　※ソフトウェア描画。実機の速さではない' : ''}`);
  L.push(`設定（選んだ値→実際）：街並み ${c.streetWanted}→${c.street}　信号の柱 ${c.polesWanted}→${c.poles}　交通 ${c.trafficAIWanted || 'base'}→${c.trafficAI || 'base'}`);
  if (c.streetWanted === 'pilot') L.push(`街並み：${c.street === 'pilot' ? '試作 11C-1（' + c.streetParts.join('・') + '）' : '今まで（試作は使えず：' + (c.streetError || c.streetSkipped) + '）'}`);
  if (c.cockpit) L.push(`車内：${c.cockpit === 'real' ? '新しい運転席' + (c.finish ? '・仕上げ' + c.finish : '') : '今までの運転席'}（指定 ${c.cockpitWanted}${c.cockpitError ? '・読み込めず：' + c.cockpitError : ''}）　車内を描いたコマ ${c.cockpitDrawnFrames}　ミラー ${c.mirrorPlace}　頭の動き ${c.headMotion}`);
  if (r.clock) L.push(`計算：1/${r.clock.hz}秒ずつ　${r.clock.ticks}回　1コマ最大 ${r.clock.maxPerFrame}回　捨てた時間 ${r.clock.droppedSec}秒`);
  if (F) L.push(`平均 ${f1(F.avgFps)} FPS　1% Low ${f1(F.low1Fps)} FPS（遅い順 ${F.low1Count}区間の平均）　最大 ${f1(F.maxFps)} FPS`, `間隔：平均 ${f1(F.avgMs, 2)}ms　p95 ${f1(F.p95Ms, 2)}　p99 ${f1(F.p99Ms, 2)}　最大 ${f1(F.maxMs, 2)}　50ms超 ${F.over50}件（${F.count}区間・${f1(F.totalMs / 1000)}秒）`);
  else L.push('FPS：未取得');
  L.push(`描画（影・ミラーなど全パスの合計）：コール ${D.calls ? `平均${D.calls.avg}・${D.calls.min}〜${D.calls.max}` : '未取得'}　三角形 ${D.triangles ? `平均${(D.triangles.avg / 1e6).toFixed(2)}M・${(D.triangles.min / 1e6).toFixed(2)}〜${(D.triangles.max / 1e6).toFixed(2)}M` : '未取得'}`);
  L.push(`メモリ：JavaScript（実測）${M.jsHeap ? `${M.jsHeap.startMB}→${M.jsHeap.endMB}MB` : '未取得'}　画像（推計）${M.estimate ? `${M.estimate.textureMB}MB　形 ${M.estimate.geometryMB}MB　描画先 ${M.estimate.targetMB}MB` : '未取得'}`);
  const t = r.timing; if (t) { const e = (o, k, n) => o[k] ? `${n} ${o[k].avgMs}` : '', j = (o, m) => Object.entries(m).map(([k, n]) => e(o, k, n)).filter(Boolean).join('・'); L.push(`GPUの時間（平均ms）：${j(t.gpu, { all: '全体', main: '本画面', mainShadow: '本画面＋影', mirror: 'ミラー1枚' }) || (t.gpuTimer ? '未取得' : 'このブラウザでは測れません')}`, `CPUの時間（平均ms）：1コマの処理 ${t.frameJs ? t.frameJs.avg + '（最大' + Math.round(t.frameJs.max) + '）' : '未取得'}　うち描画 ${j(t.cpu, { prep: '準備', mirror: 'ミラー', main: '本画面' })}`); }
  if (r.slowFrames && r.slowFrames.length) L.push(`80ms超 ${r.slowCount}件。大きい順（秒:間隔ms/処理ms、シェーダー・画像・形の増えた数）：` + r.slowFrames.map(h => `${h.atSec}秒:${h.ms}/${h.jsMs}(${h.shaders}・${h.images}・${h.shapes})`).join('　'));
  return L.join('\n');
}
