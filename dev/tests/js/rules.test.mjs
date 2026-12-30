import test from 'node:test';
import assert from 'node:assert/strict';
import { load } from './data.mjs';
import { createDebt, accrue, pay, owed, closeDay, scenarios, simulate, outlook } from '../../../site/js/game/rules/debt.js';
import { newGame, context, migrate, addCard, buyTool, freeCards, PHASES } from '../../../site/js/game/rules/state.js';
import { enterPhase, nextPhase, endDay, repay, endingKey } from '../../../site/js/game/rules/day.js';
import { valueOf, genuineCombo, forgeryRisk } from '../../../site/js/game/rules/value.js';
import { makeCustomers, rollPack, sellGoods, buyOffer, goodOf, openPack } from '../../../site/js/game/rules/shop.js';
import { addJob, finishFoil, acceptFoil, quote, wish, depthOk } from '../../../site/js/game/rules/foil.js';
import { bid, buyNow, list, fillLots, runAuction, buyNowChance, nextBid } from '../../../site/js/game/rules/auction.js';
import { fire, takeDue, begin, next, currentNode, check, apply } from '../../../site/js/game/rules/events.js';
import { deckProblem, enter, report, openTours } from '../../../site/js/game/rules/tour.js';

const D = load();
const S = { principal: 5000000, startMoney: 400000, deadline: 90, cycle: 30, rate: 15, penalty: 1.5 };
const game = (over = {}, data = D) => context(newGame(data, { seed: 1, settings: { ...S, ...over } }), data);

test('빚: 명세의 세 가지 예상', () => {
  const r = scenarios(S, 1000000);
  assert.deepEqual(r.nothing, { due: 8628594, total: 8628594 });
  assert.deepEqual(r.interest, { due: 5750000, total: 7250000 });
  assert.deepEqual(r.extra, { due: 3450000, total: 6800000 });
});
test('빚: 주기로 나누어떨어지지 않는 만기는 날짜만큼만', () => {
  assert.equal(simulate({ ...S, deadline: 40 }, (d, x) => (d === 30 ? owed({ principal: 0, accrued: x.accrued }) : 0)).due, 5250000);
  assert.equal(simulate({ ...S, deadline: 7, cycle: 7, rate: 0 }).due, 5000000);
});
test('빚: 이자부터 갚고, 원금을 먼저 줄이면 이자가 줄어듦', () => {
  const d = createDebt(S);
  accrue(d, S);
  assert.equal(pay(d, 10000), 10000);
  assert.equal(Math.round(d.accrued), 15000);
  assert.equal(d.principal, 5000000);
  pay(d, 15000 + 1000000);
  assert.equal(Math.round(d.principal), 4000000);
  accrue(d, S);
  assert.equal(Math.round(d.accrued), 20000);
  const o = outlook(createDebt(S), 1, S, 1000000);
  assert.ok(o.saved > 400000 && o.dueAfter < o.due);
});
test('빚: 1원만 남아도 남은 것, 넘치게 내도 딱 그만큼만', () => {
  const d = createDebt(S);
  pay(d, 4999999);
  assert.equal(owed(d), 1);
  assert.equal(pay(d, 500), 1);
  assert.equal(owed(d), 0);
  assert.equal(closeDay(d, 30, S).missed, false);
});

function toEnd(g, act = () => {}) {
  while (!g.s.ended) {
    enterPhase(g);
    act(g);
    if (g.s.ended) break;
    g.s.phase === 'settle' ? endDay(g) : nextPhase(g);
  }
  return g.s.ended.key;
}
test('하루 순서와 만기: 다 갚으면 그날 결말, 못 갚으면 실패', () => {
  const g = game();
  const seen = [];
  assert.equal(toEnd(g, (x) => x.s.day === 1 && seen.push(x.s.phase)), 'failed');
  assert.deepEqual(seen, PHASES);
  assert.equal(g.s.day, 90);
  assert.equal(g.s.stats.interest_missed, 2);
  const h = game({ startMoney: 6000000 });
  assert.notEqual(toEnd(h, (x) => x.s.phase === 'settle' && repay(x, 1e9)), 'failed');
  assert.equal(h.s.day, 1);
});
test('만기일 정산에 1원이 모자라면 실패', () => {
  const run = (short) => {
    const g = game({ deadline: 7, cycle: 7, startMoney: 0 });
    return toEnd(g, (x) => {
      if (x.s.day === 7 && x.s.phase === 'settle') {
        x.s.money = owed(x.s.debt) - short;
        repay(x, 1e9);
      }
    });
  };
  assert.equal(run(1), 'failed');
  assert.notEqual(run(0), 'failed');
});
test('결말은 의심, 평판, 돈으로 갈림', () => {
  const key = (o) => endingKey({ s: { suspicion: 0, reputation: 0, money: 0, ...o }, d: D });
  assert.deepEqual([key({ suspicion: 90, reputation: 90 }), key({ reputation: 90 }), key({ money: 9e6 }), key({})], ['shadow', 'beloved', 'rich', 'free']);
});

test('값은 축별 가산의 합으로 정해지고, 진짜 조합인지 가려냄', () => {
  const g = game();
  const it = (finish, genuine = true, quality = 1) => ({ card: 'g007', finish: { foil: 'normal', text: 'none', effect: 'none', depth: false, back: 'plain', ...finish }, genuine, quality });
  assert.equal(valueOf(g.s, D, it({})), 600);
  assert.equal(valueOf(g.s, D, it({ foil: 'holo', text: 'foil' })), 1200);
  assert.equal(genuineCombo(D, { foil: 'holo' }).key, 'window');
  assert.equal(genuineCombo(D, { foil: 'holo', text: 'particle' }), null);
  assert.equal(forgeryRisk(D, it({ foil: 'holo' })), 0);
  assert.ok(forgeryRisk(D, it({ foil: 'holo', text: 'particle' }, false)) > forgeryRisk(D, it({ foil: 'holo' }, false)) + 0.4);
});
test('팩: 뜯어서 되팔면 평균은 손해지만 대박은 있음', () => {
  for (const p of D.balance.goods.filter((x) => x.type === 'pack')) {
    const g = game();
    let sum = 0;
    let best = 0;
    for (let i = 0; i < 6000; i++) {
      const v = rollPack(g, p.key).reduce((n, x) => n + valueOf(g.s, D, x), 0);
      sum += v;
      best = Math.max(best, v);
    }
    const ev = sum / 6000;
    assert.ok(ev < p.wholesale && ev > p.wholesale * 0.6, `${p.key} ${ev}`);
    assert.ok(best > p.fair * 4, `${best}`);
  }
});
test('팩과 손님의 카드는 진짜 조합만', () => {
  const g = game();
  g.s.day = 20;
  for (let i = 0; i < 300; i++) for (const x of rollPack(g, 'night')) assert.ok(genuineCombo(D, x.finish) && x.genuine);
  for (let i = 0; i < 60; i++) {
    makeCustomers(g);
    for (const c of g.s.customers) {
      if (c.item) assert.ok(genuineCombo(D, c.item.finish));
      if (c.kind === 'foil' && c.to.depth) assert.ok(depthOk(D, c.card));
    }
  }
});
test('의뢰: 성공하면 돈과 평판, 실패하면 카드값', () => {
  const g = game();
  const j = addJob(g, { card: 'g034', to: { foil: 'holo' }, fee: 30000 });
  const money = g.s.money;
  const r = finishFoil(g, { job: j, to: j.to }, { grade: 'perfect', score: 100 });
  assert.equal(g.s.money, money + 36000 - D.balance.foil.film);
  assert.ok(r.quality > 1 && g.s.suspicion > 0 && !g.s.jobs.length);
  const k = addJob(g, { card: 'g034', to: { foil: 'holo' }, fee: 30000 });
  const m2 = g.s.money;
  finishFoil(g, { job: k, to: k.to }, { grade: 'fail', score: 0 });
  assert.equal(g.s.money, m2 - k.penalty - D.balance.foil.film);
  assert.equal(addJob(g, { card: 'g034', to: {} }), null);
});
test('의뢰: 없는 조합은 의심이 더 오르고, 위장 손님을 받으면 크게 오름', () => {
  const rise = (to) => {
    const g = game();
    const j = addJob(g, { card: 'g034', to });
    finishFoil(g, { job: j, to: j.to }, { grade: 'perfect', score: 95 });
    return g.s.suspicion;
  };
  assert.ok(rise({ foil: 'holo', back: 'holo' }) > rise({ foil: 'holo' }) + 1.5);
  const g = game();
  assert.ok(acceptFoil(g, { undercover: true }).caught);
  assert.equal(g.s.suspicion, D.balance.suspicion.accepted);
});
test('의뢰: 처음에는 한 축, 익숙해지면 여러 축', () => {
  const axes = (foils) => {
    const g = game();
    g.s.stats.foils = foils;
    return Math.max(...Array.from({ length: 60 }, () => {
      const to = wish(g, 'g034');
      return D.finishes.axes.filter((a) => to[a.key] !== a.default).length;
    }));
  };
  assert.ok(axes(0) === 1 && axes(30) >= 3);
  assert.ok(quote(game(), 'g001', { foil: 'gold', text: 'none', effect: 'none', depth: false, back: 'plain' }).fee > 20000);
});
test('내 카드를 작업하면 가짜가 되고, 망치면 사라짐', () => {
  const g = game();
  const it = addCard(g, { card: 'g034' });
  const to = { ...it.finish, foil: 'gold' };
  finishFoil(g, { uid: it.uid, to }, { grade: 'pass', score: 70 });
  assert.equal(it.genuine, false);
  assert.ok(it.quality < 0.95);
  finishFoil(g, { uid: it.uid, to: { ...to, text: 'foil' } }, { grade: 'fail', score: 10 });
  assert.ok(!g.s.cards.includes(it));
});

test('경매: 입찰금은 묶였다가 밀리면 돌아오고, 바로 사기는 차액만', () => {
  const g = game({ startMoney: 1e9 });
  fillLots(g);
  const lot = g.s.auction.lots[0];
  const price = nextBid(g, lot);
  assert.ok(bid(g, lot.id) && !bid(g, lot.id));
  assert.equal(g.s.money, 1e9 - price);
  assert.ok(buyNow(g, lot.id));
  assert.equal(g.s.money, 1e9 - lot.buyNow);
  const other = g.s.auction.lots[0];
  Object.assign(other, { top: 1e12, days: 9 });
  bid(g, other.id);
  let back = false;
  for (let i = 0; i < 9 && !back; i++) back = runAuction(g).some((x) => x.type === 'outbid');
  assert.ok(back);
});
test('경매: 비싸게 부를수록 덜 팔림, 덱에 든 카드는 못 내놓음', () => {
  assert.ok(buyNowChance(0.8) > buyNowChance(1) && buyNowChance(1) > buyNowChance(1.3));
  const rate = (ratio) => {
    let n = 0;
    for (let i = 0; i < 300; i++) {
      const g = game();
      g.r.next();
      g.s.rng = i;
      const h = context(g.s, D);
      const it = addCard(h, { card: 'g018' });
      const v = valueOf(h.s, D, it);
      list(h, it.uid, Math.round(v * ratio * 0.9), Math.round(v * ratio));
      for (let k = 0; k < 3; k++) if (runAuction(h).some((x) => x.type === 'sold')) n++;
    }
    return n / 300;
  };
  assert.ok(rate(0.9) > rate(1.4) + 0.2);
  const g = game();
  assert.equal(list(g, g.s.deck[0], 100, 200), false);
});

const ev = (id, o = {}) => ({ id, title: id, trigger: { type: 'foil_success' }, conditions: { all: [] }, schedule: { when: 'next_day', phase: 'morning' }, priority: 50, repeat: 'once', start: 'a', nodes: { a: { type: 'choice', options: [{ text: 'x', effects: [{ type: 'money', value: 1000 }], next: 'end' }] }, end: { type: 'end' } }, ...o });
const withEvents = (events, over) => game(over, { ...D, events });
test('이벤트: 다음 날 같은 시간대, 지난 시간대면 하루 뒤, 만기를 넘기지 않음', () => {
  const g = withEvents([ev('e1', { schedule: { when: 'same_day', phase: 'morning' } }), ev('e2', { schedule: { when: 'days_later', days: 3, phase: 'night' } })]);
  Object.assign(g.s, { phase: 'night', opened: true });
  fire(g, 'foil_success');
  assert.deepEqual(g.s.ev.queue.map((q) => q.day), [2, 4]);
  g.s.day = 90;
  g.s.ev.queue = [];
  fire(g, 'foil_success');
  assert.equal(g.s.ev.queue.length, 0);
});
test('이벤트: 날짜 고정은 먼저, 한 시간대에 둘, 나머지는 다음 날', () => {
  const g = withEvents([ev('lo', { priority: 1 }), ev('hi', { priority: 90 }), ev('mid'), ev('fix', { priority: 0, schedule: { when: 'fixed_day', day: 2, phase: 'morning' } }), ev('late', { schedule: { when: 'before_deadline', days: 95, phase: 'morning' } })]);
  fire(g, 'foil_success');
  g.s.day = 2;
  assert.deepEqual(takeDue(g), ['fix', 'hi']);
  assert.deepEqual(g.s.ev.queue.map((q) => [q.id, q.day]).sort(), [['lo', 3], ['mid', 3]]);
});
test('이벤트: 시작 직전에 조건을 다시 보고, 한 번짜리는 한 번만, 지워진 이벤트는 건너뜀', () => {
  const g = withEvents([ev('e1', { conditions: { all: [{ stat: 'money', op: '>=', value: 100 }] } })]);
  fire(g, 'foil_success');
  fire(g, 'foil_success');
  assert.equal(g.s.ev.queue.length, 1);
  g.s.day = 2;
  g.s.money = 0;
  assert.deepEqual(takeDue(g), []);
  g.s.ev.queue = [{ id: '없음', day: 2, phase: 'morning' }];
  assert.deepEqual(takeDue(g), []);
  g.s.ev.active = { id: '없음', node: 'a' };
  assert.equal(currentNode(g), null);
});
test('이벤트: 효과는 한 번만 (장면 중간에 저장하고 이어도)', () => {
  const g = withEvents([ev('e1')]);
  begin(g, 'e1');
  const h = context(JSON.parse(JSON.stringify(g.s)), g.d);
  next(h, 0);
  assert.equal(h.s.money, S.startMoney + 1000);
  const again = context(JSON.parse(JSON.stringify(h.s)), g.d);
  next(again, 0);
  assert.equal(again.s.money, S.startMoney + 1000);
});
test('이벤트: 조건 묶음, 값이 선을 넘는 순간, 모르는 효과는 무시', () => {
  const g = withEvents([ev('m', { trigger: { type: 'suspicion', op: '>=', value: 50 }, repeat: 'always', schedule: { when: 'next_day', phase: 'day' } })]);
  apply(g, { type: 'suspicion', value: 30 });
  assert.equal(g.s.ev.queue.length, 0);
  apply(g, { type: 'suspicion', value: 30 });
  apply(g, { type: 'suspicion', value: 5 });
  assert.equal(g.s.ev.queue.length, 1);
  assert.ok(check(g.s, { any: [{ stat: 'money', op: '<', value: 0 }, { stat: 'suspicion', op: '>', value: 60 }] }));
  apply(g, { type: 'eval', value: 'x' });
  apply(g, { type: 'debt', value: -100000 });
  assert.equal(owed(g.s.debt), 4900000);
});
test('배포된 이벤트는 모두 끝까지 갈 수 있음', () => {
  for (const e of D.events) for (const pick of [0, 1]) {
    const g = game();
    begin(g, e.id);
    for (let i = 0; g.s.ev.active; i++) {
      assert.ok(i < 50);
      const c = currentNode(g);
      next(g, c.options.length ? c.options[Math.min(pick, c.options.length - 1)].index : null);
    }
  }
});

test('저장: 그대로 되살아나고, 망가진 파일은 거절, 없는 카드는 버림', () => {
  const g = game();
  addCard(g, { card: 'g034' });
  enterPhase(g);
  g.s.rng = g.r.state;
  const back = migrate(JSON.parse(JSON.stringify(g.s)), D);
  assert.deepEqual(back, g.s);
  for (const bad of [null, {}, { v: 99 }, { ...g.s, phase: '?' }, { ...g.s, money: 'x' }]) assert.equal(migrate(bad, D), null);
  assert.equal(migrate({ ...g.s, cards: [{ uid: 1, card: 'zzz' }] }, D).cards.length, 0);
  const old = { ...g.s };
  delete old.tour;
  delete old.tools;
  assert.ok(migrate(old, D).tools);
});
test('설정을 바꿔도 이미 시작한 게임은 그대로', () => {
  const s = JSON.parse(JSON.stringify(game().s));
  assert.equal(migrate(s, { ...D, settings: { ...D.settings, deadline: 30 } }).settings.deadline, 90);
});

test('대회: 처음 덱은 규칙에 맞고, 세 판을 이기면 우승', () => {
  for (const c of D.classes) assert.equal(deckProblem(context(newGame(D, { seed: 1, starter: c.key }), D)), null);
  const g = game();
  g.s.day = 4;
  assert.deepEqual(openTours(g).map((t) => t.key), ['alley']);
  assert.ok(enter(g, 'alley').ok);
  assert.ok(!report(g, true).over && !report(g, true).over);
  const r = report(g, true);
  assert.ok(r.champion && g.s.stats.wins === 1 && !g.s.tour);
  assert.equal(deckProblem(g, g.s.deck.slice(1)), 'characters');
});
test('도구: 돈이 모자라면 못 사고, 끝까지 올리면 더 없음', () => {
  const g = game({ startMoney: 10000000 });
  for (let i = 0; i < 3; i++) assert.ok(buyTool(g, 'film'));
  assert.equal(buyTool(g, 'film'), false);
  g.s.money = 0;
  assert.equal(buyTool(g, 'pen'), false);
});
test('재고보다 많이 팔지 않음', () => {
  const g = game();
  g.s.stock.street = 1;
  assert.equal(sellGoods(g, { good: 'street', n: 3 }), 1);
  assert.equal(sellGoods(g, { good: 'street', n: 3 }), 0);
  assert.equal(openPack(g, 'street'), null);
  assert.equal(buyOffer(g, { ask: 1e9 }), false);
  assert.equal(freeCards(g.s).length, 0);
  assert.ok(goodOf(D, 'street'));
});

test('돈도 팩도 없으면 아침에 도매상이 팩을 두고 감', () => {
  const d = load();
  const s = newGame(d, { seed: 5 });
  const g = context(s, d);
  s.money = 0;
  for (const k of Object.keys(s.stock)) s.stock[k] = 0;
  enterPhase(g);
  assert.equal(s.stock[d.balance.goods[0].key], d.balance.market.mercy);
  s.opened = false;
  enterPhase(g);
  assert.equal(s.stock[d.balance.goods[0].key], d.balance.market.mercy, '팩이 있으면 더 주지 않음');
});
