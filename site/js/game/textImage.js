// 그림이 아직 없는 자리: 단색 바탕에 파일명만 적음. 그림을 연결하면 자동으로 사라짐
/** @param at 글자를 둘 가로 · 세로 자리 0..1 (인물이나 창에 가리는 배경은 여러 곳) */
export function textImage(w, h, file, { size = Math.min(w / 6, (w * 0.86) / (file.length * 0.6)), at = [[0.5, 0.5]] } = {}) {
  const label = at.map(([x, y]) => `<text x="${w * x}" y="${h * y}" font-size="${size.toFixed(1)}">${file}</text>`).join('');
  return `data:image/svg+xml,${encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${w} ${h}" width="${w}" height="${h}"><rect width="${w}" height="${h}" fill="#c9cdd5"/><rect x="2" y="2" width="${w - 4}" height="${h - 4}" fill="none" stroke="#5b6270" stroke-width="4"/><g fill="#262b36" font-family="ui-monospace, Consolas, monospace" font-weight="700" text-anchor="middle" dominant-baseline="middle">${label}</g></svg>`)}`;
}
