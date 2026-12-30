// 상대의 덱: 등급이 높을수록 비싼 카드를 섞음
/** @param level 1..3 */
export function rivalDeck(d, rules, level, rng, cls = null) {
  const c = cls ?? rng.pick(d.classes).key;
  const chars = d.cards.filter((x) => x.kind === 'character' && x.cls === c).slice(0, rules.characters);
  const reach = [900, 2600, Infinity][level - 1];
  const pool = d.cards.filter((x) => x.kind === 'skill' && x.cls === c && x.base <= reach).concat(rng.shuffle(d.cards.filter((x) => x.kind === 'common' && x.base <= Math.max(1000, reach))).slice(0, 6));
  const deck = [];
  const room = rules.deck - rules.characters;
  for (let round = 0; deck.length < room; round++) {
    if (round >= rules.copies) pool.push(...d.cards.filter((x) => x.kind === 'common' && !pool.includes(x)));
    for (const x of rng.shuffle(pool)) if (deck.length < room && deck.filter((id) => id === x.id).length < Math.min(rules.copies, round + 1)) deck.push(x.id);
  }
  return [...chars.map((x) => x.id), ...deck];
}
