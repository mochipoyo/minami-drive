// GLB の中の JPEG を KTX2（Basis ETC1S）に置き換える：node ktx2.mjs 入力.glb 出力.glb [品質1-255]
// GPU の上で圧縮されたまま使えるので、描画に使うメモリが JPEG（展開すると1画素4バイト）の 1/4〜1/8 になる
import { readFileSync, writeFileSync } from 'node:fs';
import { encodeToKTX2 } from 'ktx2-encoder';
import jpeg from 'jpeg-js';
console.log = ((f) => (...a) => /^(Slice|Total|Mode|basis)/.test(String(a[0])) || f(...a))(console.log);
const [, , src, dst, ql = '128'] = process.argv; const b = readFileSync(src); const jl = b.readUInt32LE(12); const J = JSON.parse(b.subarray(20, 20 + jl).toString('utf8')); const bin = b.subarray(20 + jl + 8);
const img = new Map((J.images || []).map((im, i) => [im.bufferView, i])); const parts = []; let at = 0, before = 0, after = 0;
for (let v = 0; v < J.bufferViews.length; v++) { const V = J.bufferViews[v]; let d = bin.subarray(V.byteOffset || 0, (V.byteOffset || 0) + V.byteLength);
  if (img.has(v)) { before += d.length; const im = J.images[img.get(v)]; const o = await encodeToKTX2(new Uint8Array(d), { isUASTC: false, qualityLevel: +ql, compressionLevel: 2, generateMipmap: true, isPerceptual: true, isSetKTX2SRGBTransferFunc: true, imageDecoder: async (q) => { const r = jpeg.decode(q, { useTArray: true, formatAsRGBA: true, maxMemoryUsageInMB: 2048 }); return { data: new Uint8Array(r.data), width: r.width, height: r.height }; } }); d = Buffer.from(o); after += d.length; im.mimeType = 'image/ktx2'; }
  while (at % 4) { parts.push(Buffer.alloc(1)); at++; } V.byteOffset = at; V.byteLength = d.length; parts.push(d); at += d.length; }
while (at % 4) { parts.push(Buffer.alloc(1)); at++; }
if (J.images) { for (const t of J.textures) { t.extensions = { KHR_texture_basisu: { source: t.source } }; delete t.source; } J.extensionsUsed = [...new Set([...(J.extensionsUsed || []), 'KHR_texture_basisu'])]; J.extensionsRequired = [...new Set([...(J.extensionsRequired || []), 'KHR_texture_basisu'])]; }
J.buffers[0].byteLength = at; let js = Buffer.from(JSON.stringify(J)); js = Buffer.concat([js, Buffer.alloc((4 - js.length % 4) % 4, 32)]); const h = Buffer.alloc(20); h.write('glTF', 0); h.writeUInt32LE(2, 4); h.writeUInt32LE(28 + js.length + at, 8); h.writeUInt32LE(js.length, 12); h.write('JSON', 16); const h2 = Buffer.alloc(8); h2.writeUInt32LE(at, 0); h2.write('BIN\0', 4, 'binary');
writeFileSync(dst, Buffer.concat([h, js, h2, ...parts])); console.log(`${dst}: 画像 ${(before / 1e6).toFixed(2)}MB → ${(after / 1e6).toFixed(2)}MB、全体 ${((28 + js.length + at) / 1e6).toFixed(2)}MB`); process.exit(0);
