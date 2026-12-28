// 정산: 오늘 번 돈, 밤사이 경매, 빚 갚기
import { h } from '../dom.js';
import { T } from '../text.js';
import { won, button, ask, fill } from '../parts.js';
import { owed, interestDue, outlook, isBillingDay, nextBilling } from '../rules/debt.js';
import { repay } from '../rules/day.js';
import { cardOf } from '../rules/value.js';
import { play as sound } from '../sound.js';

export function settleView(g, ui) {
  const { s, d } = g;
  const S = T.settle;
  const last = s.day === s.settings.deadline;
  const billing = isBillingDay(s.day, s.settings);
  const total = {};
  for (const b of s.books) total[b.kind] = (total[b.kind] ?? 0) + b.amount;
  const rows = (sign) => Object.entries(total).filter(([, v]) => v * sign > 0).map(([k, v]) => h('li', {}, h('span', {}, S.kinds[k]), h('b', {}, `${sign > 0 ? '+' : '−'}${won(Math.abs(v))}`)));
  const max = Math.min(s.money, owed(s.debt));
  let amount = Math.min(max, interestDue(s.debt));
  const out = h('output');
  const saved = h('p', { class: 'saved', 'aria-live': 'polite' });
  const slider = h('input', { type: 'range', min: 0, max, step: 1, 'aria-label': S.amount, oninput: () => set(Number(slider.value) >= max ? max : Math.round(slider.value / 1000) * 1000) });
  const payBtn = button('', () => {
    if (!repay(g, amount)) return;
    sound('coin');
    ui.go();
  }, { main: true });
  const set = (v) => {
    amount = Math.min(max, Math.max(0, v));
    slider.value = amount;
    out.textContent = won(amount);
    payBtn.textContent = S.pay(won(amount));
    payBtn.disabled = !amount;
    const o = outlook(s.debt, s.day, s.settings, amount);
    saved.textContent = amount && !last ? S.saved(won(o.saved)) : '';
  };
  set(amount);
  const o = outlook(s.debt, s.day, s.settings);
  return ui.frame([
    h('section', { class: 'slip ledger' }, h('h2', {}, S.title),
      h('h3', {}, S.income), h('ul', {}, rows(1).length ? rows(1) : h('li', {}, S.none)), h('h3', {}, S.outcome), h('ul', {}, rows(-1).length ? rows(-1) : h('li', {}, S.none)),
      s.notes.length ? h('ul', { class: 'notes' }, s.notes.map((n) => h('li', {}, S.notes[n.type](cardOf(d, n.card).name, won(n.price ?? 0))))) : null),
    h('section', { class: 'slip debt' }, h('h2', {}, S.debt), h('p', { class: 'debt-total' }, won(owed(s.debt))),
      h('p', {}, `${S.principal} ${won(Math.round(s.debt.principal))} · ${S.interest} ${won(interestDue(s.debt))}`),
      h('p', { class: billing ? 'warn' : null }, last ? S.last : billing && interestDue(s.debt) ? fill(S.billing, { penalty: s.settings.penalty }) : S.nextBill(nextBilling(s.day + (billing ? 1 : 0), s.settings) - s.day)),
      !last && h('p', {}, S.forecast(won(o.due))),
      max > 0 && [h('div', { class: 'pay-amount' }, h('span', {}, S.amount), out), slider, h('div', { class: 'row' }, button(S.onlyInterest, () => set(interestDue(s.debt)), { disabled: !interestDue(s.debt) }), button(S.half, () => set(Math.floor(max / 2))), button(S.all, () => set(max))), saved, payBtn]),
    h('footer', { class: 'foot' }, button(last ? S.lastEnd : S.end, async () => {
      if (billing && !last && interestDue(s.debt) && !(await ask(S.confirm, S.confirmYes, S.confirmNo))) return;
      ui.endDay();
    }, { main: true })),
  ], { bg: 'shop_night', cls: 'is-night' });
}
