// 낮 손님: 값은 손님 수와 개수만 바꾸고, 들어온 구매 손님은 빈손으로 나가지 않음
import test from 'node:test';
import assert from 'node:assert/strict';
import { load } from './data.mjs';
import { newGame, context, migrate, addCard, VERSION } from '../../../site/js/game/rules/state.js';
import { makeCustomers, sellPacks, demandAt } from '../../../site/js/game/rules/shop.js';

const D = load();
const RATIOS = [0.8, 0.92, 1, 1.1, 1.25, 1.5, 2];
/** 낮을 연 가게. stock과 price(적정가의 배수)는 상품별 */
function open(seed, { data = D, stock = { street: 99 }, price = {}, day = 2, setup = () => {} } = {}) {
  const g = context(newGame(data, { seed }), data);
  g.s.day = day;
  g.s.stock = { ...stock };
  for (const k in price) g.s.price[k] = Math.round(g.s.price[k] * price[k]);
  setup(g);
  makeCustomers(g);
  return g;
}
const buyers = (g) => g.s.customers.filter((c) => c.kind === 'buy');
const days = (n, o) => Array.from({ length: n }, (_, i) => open(i + 1, o));

test('어떤 값이어도 재고가 있으면 들어온 구매 손님은 모두 하나 이상 삼', () => {
  for (const x of RATIOS) {
    for (const g of days(400, { stock: { street: 99, night: 99 }, price: { street: x, night: x }, day: 20 })) {
      for (const c of buyers(g)) assert.ok(sellPacks(g, c) >= 1 && c.n <= D.balance.customers.most, `${x}배`);
    }
  }
});
test('값이 오르면 손님 수와 한 사람이 사는 개수가 줄어듦', () => {
  const rows = RATIOS.map((x) => {
    const list = days(1500, { price: { street: x } }).flatMap(buyers);
    return { people: list.length / 1500, each: list.reduce((n, c) => n + c.n, 0) / list.length };
  });
  for (let i = 1; i < rows.length; i++) {
    assert.ok(rows[i].people < rows[i - 1].people, `손님 수 ${RATIOS[i]}배`);
    assert.ok(rows[i].each <= rows[i - 1].each + 0.03, `개수 ${RATIOS[i]}배`); // 0.03은 표본 오차
  }
  assert.ok(rows.at(-1).each < rows[0].each - 1);
  assert.ok(demandAt(D, 9).enter === D.balance.customers.demand.at(-1).enter && demandAt(D, 0.1).enter === 1);
});
test('하루 이익은 적정가 근처에서 가장 큼', () => {
  const p = D.balance.packs[0];
  const gain = (x) => demandAt(D, x).enter * demandAt(D, x).count * (p.fair * x - p.wholesale);
  const all = Array.from({ length: 61 }, (_, i) => 0.8 + i * 0.02);
  const best = all.reduce((a, b) => (gain(b) > gain(a) ? b : a));
  assert.ok(best >= 0.9 && best <= 1.05, `${best}`);
});
test('값은 카드를 팔거나 사러 온 손님 수를 바꾸지 않음', () => {
  const others = (x) => days(1500, { price: { street: x }, setup: (g) => addCard(g, { card: 'g034' }) }).flatMap((g) => g.s.customers).filter((c) => c.kind !== 'buy').length / 1500;
  assert.ok(Math.abs(others(0.8) - others(2)) < 0.12);
});
test('비싸서 지나친 사람은 비쌀 때만 셈', () => {
  assert.equal(days(200).reduce((n, g) => n + g.s.passed, 0), 0);
  assert.ok(days(200, { price: { street: 1.5 } }).reduce((n, g) => n + g.s.passed, 0) > 200);
});
test('재고가 모자라면 있는 만큼, 떨어지면 그 뒤 손님은 오지 않음', () => {
  for (const g of days(200, { stock: { street: 3 } })) {
    const sold = buyers(g).reduce((n, c) => n + sellPacks(g, c), 0);
    assert.ok(sold <= 3 && (sold === 3 || !g.s.soldOut));
    assert.equal(g.s.stock.street, 3 - sold);
  }
  assert.ok(days(200, { stock: { street: 3 } }).some((g) => g.s.soldOut));
  for (const g of days(50, { stock: {} })) assert.equal(buyers(g).length, 0);
});
test('찾는 상품이 없으면 있는 상품으로 바꿔 삼. 값도 그 상품의 값으로 정함', () => {
  const swap = (x) => days(400, { stock: { street: 0, night: 99 }, price: { night: x }, day: 20 }).flatMap(buyers);
  const list = swap(1);
  assert.ok(list.every((c) => c.good === 'night' && c.n >= 1));
  assert.ok(list.some((c) => c.first === 'street') && list.some((c) => !c.first));
  assert.ok(swap(2).length < list.length * 0.3, '싼 상품을 비워 비싼 상품을 떠넘길 수 없음');
});
test('예전 저장: 낮 도중이어도 이어짐', () => {
  const g = open(3);
  const raw = JSON.parse(JSON.stringify(g.s));
  delete raw.passed;
  delete raw.soldOut;
  const old = { look: 1, line: 0.5 };
  Object.assign(raw, { v: 1, phase: 'day', opened: true, at: 2, stock: { street: 4 }, customers: [
    { ...old, kind: 'chat' }, { ...old, kind: 'buy', pack: 'street', n: 1, limit: 9000 },
    { ...old, kind: 'chat' }, { ...old, kind: 'buy', pack: 'street', n: 3, limit: 1 }, { ...old, kind: 'collect' },
    { ...old, kind: 'buy', pack: 'night', n: 3, limit: 9000 }, { ...old, kind: 'buy', pack: 'street', n: 2, limit: 9000 }] });
  const s = migrate(raw, D);
  assert.deepEqual([s.v, s.at, s.passed, s.soldOut], [VERSION, 0, 0, true]);
  assert.deepEqual(s.customers, [{ ...old, kind: 'buy', good: 'street', n: 3 }, { ...old, kind: 'collect' }, { ...old, kind: 'buy', good: 'street', n: 1, first: 'night' }]);
  assert.deepEqual(migrate(JSON.parse(JSON.stringify(s)), D), s, '한 번 바꾼 저장은 그대로');
});
