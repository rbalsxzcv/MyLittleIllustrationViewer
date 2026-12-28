// 미니게임 채점. 화면과 상관없는 순수 계산만
const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));

export function insidePoly([x, y], poly) {
  let inside = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const [xi, yi] = poly[i];
    const [xj, yj] = poly[j];
    if (yi > y !== yj > y && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) inside = !inside;
  }
  return inside;
}

/** 따라 긋기 상태. tol = 길에서 벗어나도 되는 거리 */
export function createTrace(guide, tol) {
  return { guide, tol, hit: new Uint8Array(guide.pts.length), hits: 0, ink: 0, out: 0, dev: 0 };
}

/** 선 한 토막을 더함. 새로 지나간 길의 점 번호를 돌려줌 */
export function addStroke(s, a, b) {
  const fresh = [];
  const len = Math.hypot(b[0] - a[0], b[1] - a[1]);
  const unit = s.tol / 4;
  const n = Math.max(1, Math.ceil(len / unit));
  for (let k = 1; k <= n; k++) {
    const x = a[0] + ((b[0] - a[0]) * k) / n;
    const y = a[1] + ((b[1] - a[1]) * k) / n;
    let near = Infinity;
    s.guide.pts.forEach((p, i) => {
      const d = Math.hypot(p[0] - x, p[1] - y);
      if (d < near) near = d;
      if (d <= s.tol && !s.hit[i]) {
        s.hit[i] = 1;
        s.hits++;
        fresh.push(i);
      }
    });
    const ds = len / n;
    s.ink += ds;
    if (near > s.tol) s.out += ds * (s.guide.poly && insidePoly([x, y], s.guide.poly) ? 1.6 : 1); // 윤곽 자르기: 인물을 파먹으면 더 큰 감점
    else s.dev += ds * near;
  }
  return fresh;
}

export const coverage = (s) => s.hits / s.guide.pts.length;

/** 0..100. 마구 문지르면 벗어난 길이와 남는 잉크 때문에 통과할 수 없음 */
export function scoreTrace(s) {
  if (!s.ink) return { score: 0, coverage: 0, overflow: 0, drift: 0, waste: 0 };
  const cover = coverage(s);
  const overflow = Math.min(1, s.out / s.ink);
  const drift = s.dev / Math.max(1e-6, s.ink - Math.min(s.ink, s.out)) / s.tol; // 평균 어긋남 0..1
  const waste = Math.max(0, s.ink / s.guide.length - 1.35);
  const score = 100 * Math.min(1, cover / 0.97) ** 1.5 - 90 * Math.max(0, overflow - 0.02) - 40 * Math.max(0, clamp(drift, 0, 1) - 0.3) - 90 * waste;
  return { score: Math.round(clamp(score, 0, 100)), coverage: cover, overflow, drift, waste };
}

/** 필름 맞추기: 위치(카드 폭 %)와 각도(도) 오차 */
export function scoreAlign({ x, y, angle }, { move, turn }) {
  const error = Math.hypot(x, y) / move + Math.abs(angle) / turn;
  return { score: Math.round(clamp(100 - 20 * error, 0, 100)), error };
}

/** 기포 밀기: 남은 기포 넓이와 주름 */
export function scoreBubbles({ left, wrinkles }) {
  return { score: Math.round(clamp(100 * (1 - clamp(left, 0, 1) ** 0.8) - 7 * wrinkles, 0, 100)), left, wrinkles };
}
