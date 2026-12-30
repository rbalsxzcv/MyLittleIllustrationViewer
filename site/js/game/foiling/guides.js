// 따라 그을 길 만들기. 좌표 단위는 카드 폭의 1% (폭 100, 높이 약 139.7)
export const W = 100;
export const H = (100 * 88) / 63;

const dist = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]);

/** 꺾은선을 일정한 간격의 점으로 */
export function resample(line, step = 1) {
  const out = [line[0]];
  let need = step;
  for (let i = 1; i < line.length; i++) {
    let a = line[i - 1];
    const b = line[i];
    let d = dist(a, b);
    while (d >= need) {
      a = [a[0] + ((b[0] - a[0]) * need) / d, a[1] + ((b[1] - a[1]) * need) / d];
      out.push(a);
      d = dist(a, b);
      need = step;
    }
    need -= d;
  }
  return out;
}

/** 점들을 지나는 부드러운 곡선 (Catmull-Rom) */
export function smooth(pts, closed = false, div = 8) {
  const n = pts.length;
  const at = (i) => (closed ? pts[(i + n) % n] : pts[Math.min(n - 1, Math.max(0, i))]);
  const out = [];
  for (let i = 0; i < (closed ? n : n - 1); i++) {
    const [p0, p1, p2, p3] = [at(i - 1), at(i), at(i + 1), at(i + 2)];
    for (let k = 0; k < div; k++) {
      const t = k / div;
      out.push([0, 1].map((j) => 0.5 * (2 * p1[j] + (p2[j] - p0[j]) * t + (2 * p0[j] - 5 * p1[j] + 4 * p2[j] - p3[j]) * t * t + (3 * p1[j] - p0[j] - 3 * p2[j] + p3[j]) * t * t * t)));
    }
  }
  out.push(closed ? out[0] : pts[n - 1]);
  return out;
}

export function rectLine({ x, y, w, h }, r = 3) {
  const corner = (cx, cy, from) => Array.from({ length: 5 }, (_, i) => {
    const a = ((from + i * 22.5) * Math.PI) / 180;
    return [cx + r * Math.cos(a), cy + r * Math.sin(a)];
  });
  const line = [...corner(x + r, y + r, 180), ...corner(x + w - r, y + r, 270), ...corner(x + w - r, y + h - r, 0), ...corner(x + r, y + h - r, 90)];
  return [...line, line[0]];
}

/** @returns {{pts:number[][], length:number}} */
export function guideFromLines(lines, step = 1) {
  const pts = lines.filter((l) => l.length > 1).flatMap((l) => resample(l, step));
  return { pts, length: pts.length * step };
}

/** patterns.json 항목 → 길 */
export function patternGuide(pattern) {
  return guideFromLines(pattern.lines.map((l) => (l.smooth ? smooth(l.points, l.closed) : l.closed ? [...l.points, l.points[0]] : l.points)));
}

/**
 * 그림 기준(0..1) 윤곽선 → 카드 좌표. 그림 창 밖으로 잘린 부분은 뺌
 * @param rect 그림 창 (카드 단위)   @param artY 창에서 세로로 보이는 위치 0..1
 */
export function outlineGuide(outline, rect, artY = 0.22) {
  const ih = (rect.w * 88) / 63;
  const top = rect.y + artY * (rect.h - ih);
  const map = ([x, y]) => [rect.x + x * rect.w, top + y * ih];
  const inside = ([, y]) => y > rect.y + 1.5 && y < rect.y + rect.h - 1.5;
  const lines = [];
  for (const line of outline.lines) {
    let part = [];
    for (const p of resample(line.map(map), 1)) {
      if (inside(p)) part.push(p);
      else {
        lines.push(part);
        part = [];
      }
    }
    lines.push(part);
  }
  return { ...guideFromLines(lines.filter((l) => l.length > 6)), poly: outline.poly.map(map) };
}
