// 게임 카드 → 그림. 연결된 그림이 없으면 카드 id로 정해지는 문장(SVG)을 그림
const TAU = Math.PI * 2;

function sigil(card, cls) {
  let seed = [...card.id].reduce((n, c) => (n * 31 + c.charCodeAt(0)) >>> 0, 7);
  const rnd = () => ((seed = (Math.imul(seed, 1103515245) + 12345) >>> 0) / 4294967296);
  const hue = { flame: 14, beam: 202, thread: 268 }[cls?.motif] ?? 96;
  const c = (dh, s, l) => `hsl(${(hue + dh + 360) % 360} ${s}% ${l}%)`;
  const p = [];
  const cx = 315;
  const cy = 400;
  p.push(`<rect width="630" height="880" fill="url(#g)"/>`);
  for (let i = 0; i < 26; i++) p.push(`<circle cx="${(rnd() * 630).toFixed(0)}" cy="${(rnd() * 620).toFixed(0)}" r="${(1 + rnd() * 3.5).toFixed(1)}" fill="${c(20, 80, 86)}" opacity="${(0.3 + rnd() * 0.6).toFixed(2)}"/>`);
  for (let k = 0; k < 3; k++) {
    let d = `M0 880V${620 + k * 70}`;
    for (let x = 0; x <= 630; x += 105) d += `L${x} ${(600 + k * 75 + rnd() * 70).toFixed(0)}`;
    p.push(`<path d="${d}L630 880Z" fill="${c(-10, 38, 26 - k * 7)}"/>`);
  }
  const n = 5 + Math.floor(rnd() * 5);
  const ring = (r, count, f) => Array.from({ length: count }, (_, i) => f((i / count) * TAU - Math.PI / 2, r)).join('');
  p.push(`<circle cx="${cx}" cy="${cy}" r="196" fill="${c(0, 50, 16)}" opacity=".72"/><circle cx="${cx}" cy="${cy}" r="196" fill="none" stroke="${c(24, 78, 74)}" stroke-width="7"/><circle cx="${cx}" cy="${cy}" r="172" fill="none" stroke="${c(24, 78, 74)}" stroke-width="2" stroke-dasharray="${8 + Math.floor(rnd() * 16)} 9"/>`);
  const at = (a, r) => `${(cx + Math.cos(a) * r).toFixed(1)} ${(cy + Math.sin(a) * r).toFixed(1)}`;
  const light = c(30, 90, 78);
  if (cls?.motif === 'flame') p.push(ring(0, n, (a) => `<path d="M${at(a - 0.3, 46)}Q${at(a - 0.34, 110)} ${at(a + 0.14, 152)}Q${at(a + 0.1, 96)} ${at(a + 0.32, 46)}Z" fill="${light}"/>`), `<circle cx="${cx}" cy="${cy}" r="42" fill="${c(34, 95, 66)}"/>`);
  else if (cls?.motif === 'beam') p.push(ring(0, n, (a) => `<path d="M${at(a, 34)}L${at(a - 0.17, 154)}L${at(a + 0.17, 154)}Z" fill="${light}" opacity=".85"/>`), `<circle cx="${cx}" cy="${cy}" r="48" fill="${c(-150, 90, 76)}"/>`);
  else if (cls?.motif === 'thread') p.push(ring(0, n + 2, (a) => `<path d="M${at(a, 150)}Q${at(a + 1.1, 120)} ${at(a + 2.3, 150)}" fill="none" stroke="${light}" stroke-width="7"/>`), `<circle cx="${cx}" cy="${cy}" r="26" fill="none" stroke="${light}" stroke-width="9"/>`);
  else p.push(`<path d="${ring(0, n, (a) => `L${at(a, 146)}L${at(a + Math.PI / n, 62)}`).replace('L', 'M')}Z" fill="${light}"/><circle cx="${cx}" cy="${cy}" r="30" fill="${c(0, 50, 20)}"/>`);
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 630 880" width="630" height="880"><defs><linearGradient id="g" x1="0" y1="0" x2=".3" y2="1"><stop stop-color="${c(-24, 52, 24)}"/><stop offset=".65" stop-color="${c(6, 58, 46)}"/><stop offset="1" stop-color="${c(40, 62, 62)}"/></linearGradient></defs>${p.join('')}</svg>`;
}

/**
 * @param arts 그림 목록 {id, art, mask?, thumb?}  @param url 상대 경로 → 주소
 * d.artOf(카드 id) → {id, name, art, thumb, mask}
 */
export function bindArt(d, arts, url) {
  const known = new Map(arts.map((a) => [a.id, a]));
  const cache = new Map();
  d.artOf = (id) => {
    if (cache.has(id)) return cache.get(id);
    const card = d.cards.find((c) => c.id === id);
    const a = known.get(card.art);
    let out;
    if (a) out = { id: a.id, name: card.name, art: url(a.art), thumb: url(a.thumb ?? a.art), mask: a.mask ? url(a.mask) : null };
    else {
      const src = `data:image/svg+xml,${encodeURIComponent(sigil(card, d.classes.find((c) => c.key === card.cls)))}`;
      out = { id: null, name: card.name, art: src, thumb: src, mask: null };
    }
    cache.set(id, out);
    return out;
  };
  return d;
}
