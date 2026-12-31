// 배경과 인물 그림. scenes.json에 그림이 연결되기 전에는 필요한 파일명만 글자로 보여 줌
import { h } from './dom.js';
import { textImage } from './textImage.js';

const CUSTOMERS = 6; // scenes.json의 customer_1 … customer_6

/** 손님: 번호가 같으면 항상 같은 얼굴. 밤 의뢰를 하는 손님은 모자, 위장한 감별관은 정장 */
export const faceOf = (look) => (look % CUSTOMERS) + 1;
export const customerId = ({ kind, look, undercover }) => (kind !== 'foil' ? `customer_${faceOf(look)}` : undercover ? 'customer_spy' : 'client');
export function characterArt(d, id, mood) {
  if (id === 'narrator') return null;
  const images = d.scenes.characters.find((x) => x.id === id)?.images;
  const linked = images?.[mood] ?? images?.normal;
  return linked ? d.url(linked) : textImage(300, 340, `${id}-${mood}.webp`);
}
export const personName = (d, id) => d.scenes.characters.find((x) => x.id === id)?.name ?? '';
/** 버튼 카드의 그림 (choice_accept, type_pack, good_street …). 아직 없으면 null */
export function iconOf(d, id) {
  const image = d.scenes.icons?.find((x) => x.id === id)?.image;
  return image ? d.url(image) : null;
}
export const iconArt = (d, id) => iconOf(d, id) ?? textImage(252, 378, `${id}.webp`);
export function backdropUrl(d, id) {
  const b = d.scenes.backgrounds.find((x) => x.id === id);
  return b?.image ? d.url(b.image) : textImage(960, 540, `${id}.webp`, { size: 22, at: [[0.33, 0.21], [0.84, 0.21]] });
}
export const backdrop = (d, id) => h('div', { class: 'backdrop', style: `background-image:url("${backdropUrl(d, id)}")`, 'aria-hidden': 'true' });
