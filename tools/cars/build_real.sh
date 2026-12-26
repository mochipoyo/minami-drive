#!/bin/bash
# リアル日本ドライブ専用の車を作って圧縮し、assets/real/cars/ に置く（もとのゲームの assets/cars/ は変えない）。
# 必要なもの: pip install bpy、cd tools/cars && npm install（gltfpack。別の場所のものは GLTFPACK=パス で指定）
set -e
cd "$(dirname "$0")/../.."
GP=${GLTFPACK:-tools/cars/node_modules/.bin/gltfpack}
[ -x "$GP" ] || { echo "gltfpack がありません：cd tools/cars && npm install"; exit 1; }
TMP=$(mktemp -d); mkdir -p assets/real/cars
python3 -B tools/cars/gen_cars_real.py "$TMP" "$@" 2>&1 | grep -v "INFO\|^$\|Removed\|ERROR Draco\|ERROR MeshOpt"
for f in "$TMP"/*.glb; do
  k=$(basename "$f" .glb); "$GP" -i "$f" -o "assets/real/cars/$k.glb" -cc -vpf -kn >/dev/null
  printf "assets/real/cars/%s.glb  %s bytes\n" "$k" "$(stat -c %s "assets/real/cars/$k.glb")"
done
rm -rf "$TMP"
