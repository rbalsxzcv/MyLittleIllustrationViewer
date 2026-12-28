// 글자 그림 → 획의 가운데 선 (Zhang-Suen 세선화)

/** @param {Uint8Array} src 0/1   @returns {Uint8Array} 한 픽셀 두께의 선 */
export function thin(src, w, h) {
  const g = Uint8Array.from(src);
  const at = (x, y) => (x < 0 || y < 0 || x >= w || y >= h ? 0 : g[y * w + x]);
  for (let changed = true; changed; ) {
    changed = false;
    for (const pass of [0, 1]) {
      const del = [];
      for (let y = 0; y < h; y++) {
        for (let x = 0; x < w; x++) {
          if (!g[y * w + x]) continue;
          const p = [at(x, y - 1), at(x + 1, y - 1), at(x + 1, y), at(x + 1, y + 1), at(x, y + 1), at(x - 1, y + 1), at(x - 1, y), at(x - 1, y - 1)];
          const n = p.reduce((a, b) => a + b, 0);
          if (n < 2 || n > 6) continue;
          let turns = 0;
          for (let i = 0; i < 8; i++) if (!p[i] && p[(i + 1) % 8]) turns++;
          if (turns !== 1) continue;
          if (pass === 0 ? p[0] * p[2] * p[4] || p[2] * p[4] * p[6] : p[0] * p[2] * p[6] || p[0] * p[4] * p[6]) continue;
          del.push(y * w + x);
        }
      }
      for (const i of del) g[i] = 0;
      if (del.length) changed = true;
    }
  }
  return g;
}

/** 선 픽셀에서 간격이 gap 이상인 점만 고름 */
export function spread(g, w, h, gap) {
  const out = [];
  for (let i = 0; i < g.length; i++) {
    if (!g[i]) continue;
    const x = i % w;
    const y = (i - x) / w;
    if (out.every(([a, b]) => (a - x) ** 2 + (b - y) ** 2 >= gap * gap)) out.push([x, y]);
  }
  return out;
}
