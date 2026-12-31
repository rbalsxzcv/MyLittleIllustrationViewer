// 밤: 셔터를 내리고 작업대로
import { h } from '../dom.js';
import { T } from '../text.js';
import { won, button, itemCard, openSheet, finishParts, ask } from '../parts.js';
import { nightSlots, freeCards, toolStep, earn } from '../rules/state.js';
import { quote, finishFoil, filmCost, depthOk } from '../rules/foil.js';
import { valueOf, cardOf, genuineCombo, forgeryRisk } from '../rules/value.js';
import { planJob } from '../finish.js';
import { createRng } from '../rng.js';
import { runJob } from '../foiling/run.js';
import { resultView } from '../result.js';
import { order } from './order.js';
import { play as sound } from '../sound.js';

export function nightView(g, ui) {
  const { s, d } = g;
  const N = T.night;
  const slots = nightSlots(g);
  const left = slots - s.foilsTonight;

  function work({ job = null, item = null, to }) {
    const from = job ? job.from : item.finish;
    const card = d.artOf(job ? job.card : item.card);
    const steps = planJob(from, to, d.finishes);
    const boost = Object.fromEntries(['align', 'trace', 'bubble', 'cut', 'lens'].map((k) => [k, toolStep(g, k)]));
    const run = runJob({ card, outline: d.outlines[card.id], steps, rng: createRng(g.r.int(1, 2 ** 31 - 1)), boost }, d);
    ui.show(run.el, () => run.stop());
    globalThis.__bench = run; // 확인용
    run.done.then((outcome) => {
      if (!outcome) {
        // 그만두면 필름값과 오늘 밤 한 칸을 씀
        s.foilsTonight++;
        earn(g, 'film', -Math.min(s.money, filmCost(g, from, to)));
        return ui.go();
      }
      const paid = finishFoil(g, { job, uid: item?.uid, to }, outcome);
      ui.commit();
      sound(paid.ok ? 'shine' : 'fail');
      const money = job ? (paid.ok ? `+${won(paid.fee + paid.tip)}` : `−${won(paid.penalty)}`) : paid.ok ? `${T.evening.value} ${won(valueOf(s, d, s.cards.find((c) => c.uid === item.uid)))}` : N.lost;
      const r = resultView({ card, outcome, rarityOf: d.rarityOf, note: money, onHome: ui.go });
      ui.show(r.el, r.destroy);
    });
  }

  /** 내 카드에 입힐 마감 고르기 */
  function design(item) {
    const to = { ...item.finish };
    const view = itemCard(d, { ...item, finish: to }, { live: true });
    const info = h('p', { class: 'design-info' });
    const go = button(N.work, () => (close(), work({ item, to })), { main: true });
    const paint = () => {
      const steps = planJob(item.finish, to, d.finishes);
      const after = steps.length ? { ...item, finish: to, genuine: false, quality: 1 } : item;
      view.setRarity(d.rarityOf(to.foil));
      view.setFinish(to);
      const combo = genuineCombo(d, to);
      const risk = forgeryRisk(d, after);
      info.textContent = `${T.evening.value} ${won(valueOf(s, d, item))} → ${won(valueOf(s, d, after))} · ${N.film(won(filmCost(g, item.finish, to)))} · ${combo ? T.day.real(combo.name) : T.day.fake} · ${T.day.risk} ${T.day.risks[risk < 0.2 ? 0 : risk < 0.45 ? 1 : 2]}`;
      go.disabled = !steps.length || s.money < filmCost(g, item.finish, to);
    };
    const rows = d.finishes.axes.map((a, i) => h('fieldset', { class: 'choices' }, h('legend', {}, a.name), [...(i ? [] : [{ key: a.default }]), ...a.levels].filter((l) => l.key === item.finish[a.key] || (l.tasks?.length && (a.key !== 'depth' || depthOk(d, item.card)))).map((l) => {
      const input = h('input', { type: 'radio', name: `d-${a.key}`, onchange: () => { to[a.key] = l.key; view.showBack(a.key === 'back'); paint(); } });
      input.checked = l.key === to[a.key];
      return h('label', {}, input, h('span', {}, i ? l.name : d.rarityOf(l.key).name));
    })));
    paint();
    const close = openSheet(cardOf(d, item.card).name, h('div', { class: 'design' }, h('div', { class: 'zoom-card' }, view.el), h('div', { class: 'design-side' }, info, rows, go)));
  }

  const jobs = s.jobs.map((j) => {
    const q = quote(g, j.card, j.to, j.from);
    return h('li', { class: 'slip job' }, h('h3', {}, `${cardOf(d, j.card).name} → ${finishParts(d, j.to).join(', ')}`), order(g, { ...j, days: N.dueLeft(j.due - s.day) }, q), button(N.work, () => work({ job: j, to: j.to }), { main: true, disabled: left <= 0 }));
  });
  const own = freeCards(s).filter((c) => cardOf(d, c.card).base >= 900).sort((a, b) => valueOf(s, d, b) - valueOf(s, d, a)).slice(0, 24);
  return ui.frame([
    h('section', { class: 'night-head' }, h('h2', {}, N.title), h('p', {}, slots > 0 ? N.slots(s.foilsTonight, slots) : N.tired)),
    h('h3', {}, N.jobs), jobs.length ? h('ul', { class: 'jobs' }, jobs) : h('p', {}, N.none),
    own.length ? [h('h3', {}, N.own), h('p', {}, N.ownHint), h('ul', { class: 'cards' }, own.map((x) => h('li', {}, h('button', { type: 'button', class: 'card-btn', disabled: left <= 0, onclick: () => design(x) }, itemCard(d, x).el, h('b', {}, cardOf(d, x.card).name), h('span', {}, won(valueOf(s, d, x)))))))] : null,
  ].flat(), { bg: 'shop_night', cls: 'is-night', foot: button(N.sleep, async () => {
      const due = s.jobs.filter((j) => j.due <= s.day);
      if (due.length && left > 0 && !(await ask(`${N.dueLeft(0)}: ${due.map((j) => cardOf(d, j.card).name).join(', ')}`, N.sleep, T.settle.confirmNo))) return;
      ui.next();
    }, { main: true }) });
}
