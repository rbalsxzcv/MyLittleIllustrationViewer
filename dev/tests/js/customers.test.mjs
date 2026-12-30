// 낮 손님: 값은 손님 수와 개수만 바꾸고, 들어온 구매 손님은 빈손으로 나가지 않음
import test from 'node:test';
import assert from 'node:assert/strict';
import { load } from './data.mjs';
import { T } from '../../../site/js/game/text.js';
import { newGame, context, migrate, addCard, VERSION } from '../../../site/js/game/rules/state.js';
import { enterPhase } from '../../../site/js/game/rules/day.js';
import { makeCustomers, sellGoods, demandAt, orderGoods, goodsOpen, openPack } from '../../../site/js/game/rules/shop.js';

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
      for (const c of buyers(g)) assert.ok(sellGoods(g, c) >= 1 && c.n <= D.balance.customers.most, `${x}배`);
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
  const p = D.balance.goods[0];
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
    const sold = buyers(g).reduce((n, c) => n + sellGoods(g, c), 0);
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
test('상품은 데이터만 늘리면 주문, 진열, 판매까지 되고, 팩이 아니면 뜯을 수 없음', () => {
  const cap = { key: 'sleeve', type: 'supply', name: '시험용 슬리브', wholesale: 1000, fair: 1800, from: 1, share: 60, look: { a: '#345', b: '#9ab', mark: 'star' } };
  const data = { ...D, balance: { ...D.balance, goods: [...D.balance.goods, cap] } };
  const g = open(1, { data, stock: {} });
  assert.equal(g.s.price.sleeve, cap.fair);
  assert.ok(goodsOpen(g).includes(cap) && orderGoods(g, 'sleeve', 10));
  assert.equal(g.s.stock.sleeve, 10);
  assert.equal(openPack(g, 'sleeve'), null);
  const money = g.s.money;
  makeCustomers(g);
  assert.ok(buyers(g).length && buyers(g).every((c) => c.good === 'sleeve'));
  const n = buyers(g).reduce((k, c) => k + sellGoods(g, c), 0);
  assert.equal(g.s.money, money + n * cap.fair);
  assert.equal(g.s.stock.sleeve, 10 - n);
  // 예전 저장에 없던 상품도 값이 채워짐
  assert.equal(migrate(JSON.parse(JSON.stringify(open(1).s)), data).price.sleeve, cap.fair);
  // 수요 비중대로 셋 다 팔림
  const all = days(300, { data, stock: { street: 99, night: 99, sleeve: 99 }, day: 20 }).flatMap(buyers);
  const share = (k) => all.filter((c) => c.good === k).length / all.length;
  assert.ok(Math.abs(share('sleeve') - 60 / 160) < 0.05 && Math.abs(share('street') - 70 / 160) < 0.05, `${share('sleeve')}`);
  // 빈털터리에게는 가장 싼 물건을 두고 감
  const poor = context(newGame(data, { seed: 1 }), data);
  Object.assign(poor.s, { money: 0, stock: {} });
  enterPhase(poor);
  assert.equal(poor.s.stock.sleeve, D.balance.market.mercy);
});
test('손님 대사: 여섯 명 모두 상황마다 두 개 이상, 한 문장으로 짧게', () => {
  for (let i = 1; i <= 6; i++) {
    for (const k of ['in', 'order', 'swap', 'wrong', 'got', 'many', 'one', 'out']) {
      const list = T.counter.voices[i][k];
      assert.ok(list?.length >= 2, `${i} ${k}`);
      for (const line of list) {
        const said = line.replace('{good}', '골목 팩').replace('{first}', '심야 팩').replace('{n}', '세 개');
        assert.ok(said.length <= 26 && !said.includes('{'), said);
        if (k === 'order' || k === 'swap') assert.ok(line.includes('{good}') && line.includes('{n}'), line);
      }
    }
  }
});
