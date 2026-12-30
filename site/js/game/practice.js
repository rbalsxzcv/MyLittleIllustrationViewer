// 포일 연습장: 의뢰를 마음대로 정해 보고, 미니게임을 하나씩 해 봄 (저장과 상관없음)
import { createCard } from '../card.js';
import { Tilt, attachPointer } from '../tilt.js';
import { h } from './dom.js';
import { T } from './text.js';
import { options } from './options.js';
import { goLive } from './live.js';
import { createRng } from './rng.js';
import { normalizeFinish, planJob, canDepth } from './finish.js';
import { runJob } from './foiling/run.js';
import { kindOf } from './foiling/tasks.js';
import { resultView } from './result.js';
import { optionSwitches } from './parts.js';

/** @param show (요소, 정리 함수) => void   @param onExit 첫 화면으로 */
export function openPractice(d, show, onExit) {
  const { rarityOf, finishes, patterns, outlines } = d;
  // 그림이 있는 게임 카드로 연습. 윤곽을 자를 수 있는 카드가 아직 없으면 연습 카드(마스크만 있음)를 함께 둠
  const made = [...new Map(d.cards.filter((c) => c.art).map((c) => [c.art, d.artOf(c.id)]).filter(([, a]) => a.id)).values()];
  const cuttable = made.filter((c) => canDepth(c, outlines[c.id]));
  const cards = [...cuttable, ...(cuttable.length ? [] : d.placeholders), ...made.filter((c) => !cuttable.includes(c))].slice(0, 6);
  const info = (c) => c;
  const axis = (key) => finishes.axes.find((a) => a.key === key);
  const order = { cardId: cards[0].id, to: normalizeFinish({ foil: 'holo', text: 'foil' }, finishes), pattern: patterns[0].key };
  const cardOf = (id) => cards.find((c) => c.id === id);

  function play(card, steps) {
    // 시드는 매번 새로. 같은 시드를 넣으면 같은 판이 나옴
    const seed = Number(new URLSearchParams(location.search).get('seed')) || Math.floor(Math.random() * 2 ** 31);
    const job = runJob({ card: info(card), outline: outlines[card.id], steps, rng: createRng(seed) }, d);
    show(job.el, () => job.stop());
    globalThis.__bench = job; // 확인용
    job.done.then((outcome) => {
      if (!outcome) return home();
      const r = resultView({ card: info(card), outcome, rarityOf, onAgain: () => play(card, steps), onHome: home });
      show(r.el, r.destroy);
    });
  }

  /** 여러 개 중 하나 고르기 */
  function choices(name, legend, list, value, onPick) {
    return h('fieldset', { class: 'choices' }, h('legend', {}, legend),
      list.map(({ key, label, disabled }) => {
        const input = h('input', { type: 'radio', name, value: String(key), disabled, onchange: () => onPick(key) });
        input.checked = key === value;
        return h('label', {}, input, h('span', {}, label));
      }));
  }

  function home() {
    const card = cardOf(order.cardId);
    const depthOk = canDepth(card, outlines[card.id]);
    if (!depthOk) order.to.depth = false;
    const view = createCard(info(card), rarityOf(order.to.foil));
    goLive(view.el);
    const tilt = new Tilt(view.el);
    const detach = attachPointer(view.el, tilt);
    const route = h('ol', { class: 'route' });
    const go = h('button', { type: 'button', class: 'btn is-main', onclick: () => play(card, planJob({}, order.to, finishes)) }, T.practice.start);
    let showBack = false;
    const refresh = () => {
      view.setRarity(rarityOf(order.to.foil));
      view.setFinish(order.to);
      view.showBack(showBack);
      const tasks = planJob({}, order.to, finishes).flatMap((s) => s.tasks);
      route.replaceChildren(...(tasks.length ? tasks.map((t) => h('li', {}, T.tasks[kindOf(t)].name)) : [h('li', { class: 'is-empty' }, T.practice.empty)]));
      go.disabled = !tasks.length;
    };
    const pick = (key) => (value) => {
      order.to[key] = value;
      showBack = key === 'back'; // 뒷면을 고르면 뒷면을 보여 줌
      refresh();
    };
    const levels = (key, off) => axis(key).levels.map((l) => ({ key: l.key, label: l.name, disabled: off && l.key !== axis(key).default }));
    const foils = [axis('foil').default, ...axis('foil').levels.map((l) => l.key)].map((key) => ({ key, label: key === axis('foil').default ? T.practice.keep : rarityOf(key).name }));
    refresh();

    const tryOne = (p) => {
      const base = normalizeFinish(p.from, finishes);
      const task = p.key === 'pattern' ? { ...p.task, pattern: order.pattern } : p.task;
      const to = normalizeFinish(p.to, finishes);
      const target = to.depth && !depthOk ? cards.find((c) => canDepth(c, outlines[c.id])) : card;
      play(target, [{ from: base, to, tasks: [task] }]);
    };

    show(h('section', { class: 'home' },
      h('header', { class: 'home-top' }, h('button', { type: 'button', class: 'btn home-back', onclick: onExit }, T.practice.back), h('h1', {}, T.practice.title), h('p', {}, T.practice.tag)),
      h('div', { class: 'home-card' }, view.el),
      h('div', { class: 'slip' },
        h('h2', {}, T.practice.order),
        choices('card', T.practice.card, cards.map((c) => ({ key: c.id, label: c.name })), order.cardId, (id) => {
          order.cardId = id;
          home();
          document.querySelector('input[name="card"]:checked')?.focus({ preventScroll: true });
        }),
        choices('foil', T.practice.foil, foils, order.to.foil, pick('foil')),
        choices('text', axis('text').name, levels('text'), order.to.text, pick('text')),
        choices('effect', axis('effect').name, levels('effect'), order.to.effect, pick('effect')),
        choices('depth', axis('depth').name, levels('depth', !depthOk), order.to.depth, pick('depth')),
        choices('back', axis('back').name, levels('back'), order.to.back, pick('back')),
        !depthOk && h('p', { class: 'slip-note' }, T.practice.noDepth),
        h('h3', {}, T.practice.steps), route, go),
      h('section', { class: 'practice' },
        h('h2', {}, T.practice.practice),
        h('div', { class: 'practice-grid' }, finishes.practice.map((p) => h('button', { type: 'button', class: 'btn', onclick: () => tryOne(p) }, T.tasks[kindOf(p.task)].name))),
        choices('pattern', T.practice.pattern, patterns.map((p) => ({ key: p.key, label: p.name })), order.pattern, (k) => (order.pattern = k))),
      h('section', { class: 'practice' },
        h('h2', {}, T.practice.options),
        optionSwitches(() => view.el.toggleAttribute('data-live', !options.calm)))), () => {
      detach();
      tilt.clear();
    });
  }

  home();
}
