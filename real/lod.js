// 車と人の近・中・遠の切り替え（Phase 11B）。画面上の大きさ（CSS ピクセル）で決めるので、画面の細かさが自動で変わっても切り替わらない
// near・mid：この大きさ以上なら近景・中景。back：行ったり来たりを防ぐ余裕（0.15 なら、上がるときは 15% 大きく、下がるときは 15% 小さくなってから替える）
// mirror：ミラーに映す分の境目（m）。ミラーは別の一覧で描くので、本画面の段階には影響しない
export const LOD = {
  ultra: { car: { near: 90, mid: 26 }, ped: { near: 120, mid: 34 }, back: 0.15, mirror: 28 },
  high: { car: { near: 150, mid: 40 }, ped: { near: 170, mid: 46 }, back: 0.15, mirror: 22 },
  mid: { car: { near: 230, mid: 52 }, ped: { near: 240, mid: 56 }, back: 0.15, mirror: 16 },
  low: { car: { near: Infinity, mid: 70 }, ped: { near: Infinity, mid: 80 }, back: 0.15, mirror: 0 }, // 「低」は軽い形（中景・遠景）だけ
};
export const MAIN = 1, MIRROR = 2; // three.js の layers。0 は両方に映る
// 大きさ px と今の段階（0 近・1 中・2 遠、初めては -1）から、次の段階
export function pickLod(px, cur, c, back) {
  const at = (p) => p >= c.near ? 0 : p >= c.mid ? 1 : 2; if (cur < 0 || cur === undefined) return at(px);
  const up = at(px / (1 + back)), down = at(px / (1 - back)); return up < cur ? up : down > cur ? down : cur;
}
export const pxOf = (size, dist, fov, H) => size * H / (2 * Math.max(dist, 0.5) * Math.tan(fov * Math.PI / 360));
