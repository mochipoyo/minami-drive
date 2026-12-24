#!/bin/sh
# 西新宿 REAL 用の three.js（0.187.0）を1ファイルにまとめ直す（Node.js が必要。ふだんは実行不要）
#   sh tools/real/build_three.sh   → assets/lib/three-r187/three.min.js
set -e
ROOT=$(cd "$(dirname "$0")/../.." && pwd); T=$(mktemp -d); cd "$T"
npm init -y >/dev/null; npm i three@0.187.0 esbuild@0.25.10 >/dev/null
cat > entry.js <<'J'
export * from 'three';
export { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
export { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
export { mergeGeometries, mergeVertices } from 'three/addons/utils/BufferGeometryUtils.js';
J
npx esbuild entry.js --bundle --minify --format=esm --legal-comments=none \
  --banner:js="/* three.js r187 (0.187.0) | MIT License | https://threejs.org/license */" --outfile="$ROOT/assets/lib/three-r187/three.min.js"
# 地域の外観画像（KTX2）を読む部品：使うときだけ読み込む
cat > ktx2.js <<'J'
export { KTX2Loader } from './node_modules/three/examples/jsm/loaders/KTX2Loader.js';
J
npx esbuild ktx2.js --bundle --minify --format=esm --legal-comments=none --external:three \
  --banner:js="/* three.js r187 KTX2Loader | MIT License | https://threejs.org/license */" --outfile="$ROOT/assets/lib/three-r187/ktx2.min.js"
mkdir -p "$ROOT/assets/lib/three-r187/basis"; cp node_modules/three/examples/jsm/libs/basis/basis_transcoder.js node_modules/three/examples/jsm/libs/basis/basis_transcoder.wasm "$ROOT/assets/lib/three-r187/basis/"
cp node_modules/three/LICENSE "$ROOT/assets/lib/three-r187/LICENSE"
