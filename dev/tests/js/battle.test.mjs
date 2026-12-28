import test from 'node:test';
import assert from 'node:assert/strict';
import { load } from './data.mjs';
import { duel, runBattles } from './battles.mjs';
import { createBattle, blindCopy, play, swap, endTurn, front, bench, canPlay, OP_TYPES } from '../../../site/js/game/battle/engine.js';
import { rivalDeck } from '../../../site/js/game/battle/decks.js';
import { choose } from '../../../site/js/game/battle/ai.js';
import { starterDeck, newGame, context } from '../../../site/js/game/rules/state.js';
import { describe } from '../../../site/js/game/battle/describe.js';
import { createRng } from '../../../site/js/game/rng.js';

const D = load();
const R = D.balance.battle;
const start = (seed = 1, a = 'ember', b = 'weaver') => createBattle([starterDeck(D, a), starterDeck(D, b)], D.cards, R, seed, 0);
const give = (b, name) => { b.side[b.active].hand.unshift(D.cards.find((c) => c.name === name).id); b.side[b.active].energy = 9; };

test('카드 60장: 캐릭터 6, 기술 36, 공용 18, 모르는 효과 없음', () => {
  const n = (f) => D.cards.filter(f).length;
  assert.deepEqual([n((c) => c.kind === 'character'), n((c) => c.kind === 'skill'), n((c) => c.kind === 'common')], [6, 36, 18]);
  for (const c of D.cards) {
    for (const e of c.effects ?? c.ability.effects) assert.ok(OP_TYPES.includes(e.op), `${c.name} ${e.op}`);
    assert.ok(describe(c).length >= 2);
  }
  assert.equal(new Set(D.cards.map((c) => c.name)).size, 60);
});
test('시작: 손패 5장, 먼저 시작한 쪽은 한 장 덜 뽑고 나중 쪽은 기력 하나 더', () => {
  const b = start();
  assert.equal(b.side[0].hand.length, 6);
  assert.equal(b.side[0].energy, 1);
  endTurn(b);
  assert.equal(b.side[1].hand.length, 7);
  assert.equal(b.side[1].energy, 2);
});
test('기술은 앞에 선 캐릭터의 직업일 때만', () => {
  const b = start();
  give(b, '물레 돌리기');
  assert.equal(canPlay(b, b.side[0].hand[0]), false);
  give(b, '풀무질');
  assert.ok(play(b, 0));
  assert.ok(front(b, 0).heat >= 2);
});
test('막은 피해를 먼저 받고, 찌르기는 막을 무시하고, 얽힘은 공격을 약하게 함', () => {
  const b = start(2, 'weaver', 'beacon');
  const foe = front(b, 1);
  Object.assign(foe, { guard: 5, hp: 30 });
  give(b, '골목 주먹다짐');
  play(b, 0);
  assert.deepEqual([foe.guard, foe.hp], [2, 30]);
  give(b, '실오라기');
  play(b, 0);
  assert.deepEqual([foe.guard, foe.hp], [2, 28]);
  front(b, 0).tangle = 2;
  foe.guard = 0;
  give(b, '골목 주먹다짐');
  play(b, 0);
  assert.equal(foe.hp, 27);
});
test('쓰러지면 뒤 캐릭터가 나오고, 둘 다 쓰러지면 끝', () => {
  const b = start();
  front(b, 1).hp = 1;
  const back = bench(b, 1).id;
  give(b, '골목 주먹다짐');
  play(b, 0);
  assert.equal(front(b, 1).id, back);
  front(b, 1).hp = 1;
  give(b, '골목 주먹다짐');
  play(b, 0);
  assert.equal(b.winner, 0);
});
test('교대는 한 턴에 한 번, 덱이 비면 점점 큰 피해', () => {
  const b = start();
  b.side[0].energy = 5;
  assert.ok(swap(b) && !swap(b));
  b.side[1].deck = [];
  const hp = b.side[1].chars.reduce((n, c) => n + c.hp, 0);
  endTurn(b);
  assert.equal(b.side[1].chars.reduce((n, c) => n + c.hp, 0), hp - 6); // 2 + 4
});
test('AI는 상대 손패와 덱을 볼 수 없음', () => {
  const b = start(5);
  const c = blindCopy(b);
  assert.deepEqual([c.side[1].hand, c.side[0].deck, c.side[1].deck], [[], [], []]);
  // 숨은 정보를 바꿔도 같은 수를 고름
  const other = { ...b, side: b.side.map((x) => ({ ...x, deck: [...x.deck].reverse() })) };
  other.side[1].hand = other.side[1].hand.map(() => 'g001');
  assert.deepEqual(choose(b, 3, createRng(1)), choose(other, 3, createRng(1)));
});
test('상대 덱은 규칙을 지킴', () => {
  for (const level of [1, 2, 3]) for (let i = 0; i < 20; i++) {
    const deck = rivalDeck(D, R, level, createRng(i));
    assert.equal(deck.length, R.deck);
    const count = {};
    for (const id of deck) count[id] = (count[id] ?? 0) + 1;
    assert.ok(Math.max(...Object.values(count)) <= R.copies);
  }
});
test('강한 AI가 약한 AI를 이김', () => {
  let n = 0;
  for (let i = 0; i < 90; i++) {
    const deck = rivalDeck(D, R, 2, createRng(i), D.classes[i % 3].key);
    n += duel(D, [deck, deck], i % 2 ? [3, 1] : [1, 3], i + 1).winner === (i % 2 ? 0 : 1);
  }
  assert.ok(n / 90 > 0.62, `${n / 90}`);
});
test('직업별 승률이 크게 기울지 않음', () => {
  for (const [k, v] of Object.entries(runBattles(D, 900, 3).classes)) assert.ok(v > 0.42 && v < 0.58, `${k} ${v}`);
});
test('덱 상태는 저장할 수 있는 값', () => {
  const g = context(newGame(D, { seed: 3 }), D);
  assert.equal(g.s.deck.length, R.deck);
});
