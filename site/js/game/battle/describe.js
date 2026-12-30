// 카드 효과 데이터 → 설명 글 (카드마다 따로 적지 않음)
import { T } from '../text.js';

const B = T.battle;
const line = (e) => {
  const n = e.n ?? 1;
  let text = B.ops[e.op](n, e.times ?? 1);
  if (e.per) text += B.per(B.of[e.per.of], e.per.n);
  if (e.if) text = B.if(B.of[e.if.of], e.if.min, e.if.of) + text;
  return text;
};
export function describe(card) {
  if (card.kind === 'character') return `${B.when[card.ability.when]} ${card.ability.effects.map(line).join(', ')}`;
  return card.effects.map(line).join(', ');
}
