// 배경과 인물 그림. scenes.json에 그림이 연결되기 전에는 필요한 파일명만 글자로 보여 줌
import { h } from './dom.js';
import { textImage } from './textImage.js';

const CUSTOMERS = 6; // scenes.json의 customer_1 … customer_6

/** 손님: 번호가 같으면 항상 같은 얼굴. 밤 의뢰를 하는 손님은 모자, 위장한 감별관은 정장 */
export const faceOf = (look) => (look % CUSTOMERS) + 1;
export function customerArt(d, look, { spy = false, hidden = false } = {}) {
  return characterArt(d, spy ? 'customer_spy' : hidden ? 'client' : `customer_${faceOf(look)}`, 'normal');
}
export function characterArt(d, id, mood) {
  if (id === 'narrator') return null;
  const images = d.scenes.characters.find((x) => x.id === id)?.images;
  const linked = images?.[mood] ?? images?.normal;
  return linked ? d.url(linked) : textImage(300, 340, `${id}-${mood}.webp`);
}
export function backdropUrl(d, id) {
  const b = d.scenes.backgrounds.find((x) => x.id === id);
  return b?.image ? d.url(b.image) : textImage(960, 540, `${id}.webp`, { size: 22, at: [[0.33, 0.21], [0.84, 0.21]] });
}
export const backdrop = (d, id) => h('div', { class: 'backdrop', style: `background-image:url("${backdropUrl(d, id)}")`, 'aria-hidden': 'true' });
