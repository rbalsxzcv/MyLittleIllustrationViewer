// 게임 카드 → 그림. 연결된 그림이 없으면 필요한 파일명(카드 id.webp)만 글자로 보여 줌
import { textImage } from './textImage.js';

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
      const src = textImage(630, 880, `${card.id}.webp`);
      out = { id: null, name: card.name, art: src, thumb: src, mask: null };
    }
    cache.set(id, out);
    return out;
  };
  return d;
}
