// 낮: 계산대 앞에 손님이 한 명씩
import { h } from '../dom.js';
import { T } from '../text.js';
import { won, button, pickLine, fill, itemCard, openCard, finishParts, finishName, openSheet, toast } from '../parts.js';
import { customer, wants, sellPacks, buyOffer, collectBid, sellCard, packOf } from '../rules/shop.js';
import { acceptFoil, quote } from '../rules/foil.js';
import { valueOf, cardOf } from '../rules/value.js';
import { repute, nightSlots } from '../rules/state.js';
import { customerArt } from '../scenery.js';
import { kindOf } from '../foiling/tasks.js';
import { play as sound } from '../sound.js';

const ORDINARY = ['buy', 'chat'];

export function dayView(g, ui) {
  const { s, d } = g;
  const talk = T.day;
  if (s.raid) {
    const r = s.raid;
    return ui.frame([h('section', { class: 'slip raid' }, h('h2', {}, talk.raid.title), h('p', {}, talk.raid.text(r.taken.length, won(r.fine))), r.taken.length ? h('p', {}, r.taken.map((c) => cardOf(d, c).name).join(', ')) : null, r.jobs ? h('p', {}, talk.raid.jobs) : null,
      button(talk.raid.ok, () => { s.raid = null; ui.go(); }, { main: true }))]);
  }
  const c = customer(s);
  const next = () => {
    s.at++;
    ui.go();
  };
  if (!c) {
    const sold = s.books.filter((b) => b.kind === 'packs').reduce((n, b) => n + b.amount, 0);
    return ui.frame([h('div', { class: 'counter is-empty' }, h('section', { class: 'panel' }, h('p', {}, talk.done), h('p', {}, h('b', {}, `${T.settle.kinds.packs} ${won(sold)}`)))), h('footer', { class: 'foot' }, button(talk.close, ui.next, { main: true }))]);
  }

  /** 평범한 손님은 한꺼번에. 고를 일이 있는 손님이 나오면 멈춤 */
  const skip = () => {
    let packs = 0;
    const before = s.money;
    while (customer(s) && ORDINARY.includes(customer(s).kind)) {
      if (customer(s).kind === 'buy') packs += sellPacks(g, customer(s));
      s.at++;
    }
    sound('coin');
    ui.go();
    toast(talk.sum(packs, won(s.money - before)));
  };
  const say = (list, values = {}) => fill(pickLine(list, c.line), values);
  const act = (fn, name = 'coin') => () => {
    sound(name);
    fn();
    next();
  };
  let words;
  let extra = null;
  let actions = [];
  if (c.kind === 'chat') {
    words = say(talk.chat);
    actions = [button(talk.chatBtn, () => { repute(g, 0.1); next(); }, { main: true })];
  }
  if (c.kind === 'buy') {
    const n = wants(s, c);
    const name = packOf(d, c.pack).name;
    words = n ? say(talk.buy, { pack: name, n: c.n }) : say((s.stock[c.pack] ?? 0) ? talk.pricey : talk.empty);
    actions = [n ? button(talk.buyBtn(n, won(n * s.price[c.pack])), act(() => sellPacks(g, c)), { main: true }) : button(talk.thanks, act(() => sellPacks(g, c), 'tap'))];
  }
  if (c.kind === 'offer') {
    words = say(talk.offer, { ask: won(c.ask) });
    extra = deal(c.item, talk.market(won(valueOf(s, d, c.item))));
    actions = [button(talk.refuse, next), button(`${talk.offerBtn} (${won(c.ask)})`, act(() => buyOffer(g, c)), { main: true, disabled: s.money < c.ask })];
  }
  if (c.kind === 'collect') {
    const bid = collectBid(g, c);
    if (!bid) {
      s.at++;
      return dayView(g, ui);
    }
    words = say(talk.collect, { pay: won(bid.pay) });
    extra = deal(bid.item, talk.market(won(valueOf(s, d, bid.item))));
    actions = [button(talk.refuse, next), button(`${talk.collectBtn} (${won(bid.pay)})`, act(() => sellCard(g, bid.item.uid, bid.pay)), { main: true })];
  }
  if (c.kind === 'foil') {
    const q = quote(g, c.card, c.to);
    const full = s.jobs.length >= nightSlots(g) * 3;
    words = say(c.undercover ? talk.spy : talk.foil, { want: finishParts(d, c.to).join(', ') });
    extra = h('div', { class: 'order' }, h('p', { class: 'order-look' }, c.undercover ? talk.spyLook : talk.plainLook), order(g, { card: c.card, to: c.to, fee: c.fee, penalty: q.penalty, days: talk.days(c.days) }, q), full && h('p', { class: 'warn' }, talk.full));
    actions = [button(talk.refuse, act(() => repute(g, c.undercover ? 0 : d.balance.reputation.refuse), 'tap')), button(talk.accept, () => {
      const r = acceptFoil(g, c);
      s.at++;
      ui.commit();
      sound(r.caught ? 'fail' : 'coin');
      openSheet(r.caught ? T.suspicion[2] : talk.accept, h('p', {}, r.caught ? talk.caught : talk.accepted), { onClose: ui.go });
    }, { main: true, disabled: full })];
  }
  function deal(item, note) {
    const card = itemCard(d, item);
    return h('button', { type: 'button', class: 'deal', onclick: () => openCard(g, item) }, card.el, h('span', {}, h('b', {}, cardOf(d, item.card).name), h('span', {}, finishName(d, item.finish)), h('span', {}, note)));
  }
  const rest = s.customers.length - s.at;
  return ui.frame([
    h('div', { class: 'counter' },
      h('img', { class: 'customer', src: customerArt(c.look, { spy: c.undercover, hidden: c.kind === 'foil' && !c.undercover }), alt: '' }),
      h('div', { class: 'counter-top' }, h('span', {}, talk.left(rest)), ORDINARY.includes(c.kind) && button(talk.skip, skip))),
    h('section', { class: 'bubble' }, h('p', { 'aria-live': 'polite' }, words), extra, h('div', { class: 'row' }, actions)),
  ], { cls: 'is-counter' });
}

/** 의뢰 조건: 맡기 전과 작업대에서 똑같이 보여 줌 */
export function order(g, job, q) {
  const { d } = g;
  const item = { card: job.card, finish: job.to, genuine: false, quality: 1 };
  const row = (k, v, cls) => [h('dt', {}, k), h('dd', { class: cls }, v)];
  return h('div', { class: 'order-grid' },
    h('button', { type: 'button', class: 'order-card', onclick: () => openCard(g, item) }, itemCard(d, item).el),
    h('dl', {},
      row(T.day.fee, won(job.fee), 'is-good'), row(T.day.penalty, won(job.penalty)), row(T.day.due, job.days),
      row(T.day.hard, `${'●'.repeat(Math.min(5, Math.ceil(q.hard / 2)))}${'○'.repeat(5 - Math.min(5, Math.ceil(q.hard / 2)))}`),
      row(T.day.combo, q.combo ? T.day.real(q.combo.name) : T.day.fake), row(T.day.risk, T.day.risks[q.risk < 0.2 ? 0 : q.risk < 0.45 ? 1 : 2])),
    h('p', { class: 'order-steps' }, `${T.day.steps}: ${q.tasks.map((t) => T.tasks[kindOf(t)].name).join(' → ')}`));
}
