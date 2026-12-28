// 게임 첫 화면. 1단계: 의뢰 시험과 미니게임 따로 보기
import { loadRarities, siteUrl } from '../rarities.js';
import { createCard } from '../card.js';
import { Tilt, attachPointer, reducedMotion } from '../tilt.js';
import { h } from './dom.js';
import { TITLE, T } from './text.js';
import { options, setOption } from './options.js';
import { createRng } from './rng.js';
import { normalizeFinish, planJob, canDepth } from './finish.js';
import { runJob } from './foiling/run.js';
import { kindOf } from './foiling/tasks.js';
import { resultView } from './result.js';

const app = document.getElementById('app');
document.title = TITLE;

const getJson = async (path) => {
  const res = await fetch(siteUrl(path));
  if (!res.ok) throw new Error(`${path} (${res.status})`);
  return res.json();
};

let cleanup = null;
function show(el, destroy = null) {
  cleanup?.();
  cleanup = destroy;
  app.replaceChildren(el);
  scrollTo(0, 0);
}
const applyCalm = () => document.documentElement.classList.toggle('is-calm', options.calm);

async function start() {
  const [rarities, finishes, { patterns }, outlines, { cards }] = await Promise.all([loadRarities(), ...['finishes', 'patterns', 'outlines', 'placeholders'].map((n) => getJson(`data/game/${n}.json`))]);
  const rarityOf = (key) => rarities.find((r) => r.key === key) ?? rarities[0];
  const data = { finishes, patterns, rarityOf };
  const info = (c) => ({ ...c, art: siteUrl(c.art), mask: c.mask ? siteUrl(c.mask) : null });
  const axis = (key) => finishes.axes.find((a) => a.key === key);
  const order = { cardId: cards[0].id, to: normalizeFinish({ foil: 'holo', text: 'foil' }, finishes), pattern: patterns[0].key };
  const cardOf = (id) => cards.find((c) => c.id === id);

  function play(card, steps) {
    // 시드는 매번 새로. 같은 시드를 넣으면 같은 판이 나옴
    const seed = Number(new URLSearchParams(location.search).get('seed')) || Math.floor(Math.random() * 2 ** 31);
    const job = runJob({ card: info(card), outline: outlines[card.id], steps, rng: createRng(seed) }, data);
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
    view.el.toggleAttribute('data-live', !options.calm);
    const tilt = new Tilt(view.el);
    const detach = attachPointer(view.el, tilt);
    const route = h('ol', { class: 'route' });
    const go = h('button', { type: 'button', class: 'btn is-main', onclick: () => play(card, planJob({}, order.to, finishes)) }, T.home.start);
    const refresh = () => {
      view.setRarity(rarityOf(order.to.foil));
      view.setFinish(order.to);
      const tasks = planJob({}, order.to, finishes).flatMap((s) => s.tasks);
      route.replaceChildren(...(tasks.length ? tasks.map((t) => h('li', {}, T.tasks[kindOf(t)].name)) : [h('li', { class: 'is-empty' }, T.home.empty)]));
      go.disabled = !tasks.length;
    };
    const pick = (key) => (value) => {
      order.to[key] = value;
      refresh();
    };
    const levels = (key, off) => axis(key).levels.map((l) => ({ key: l.key, label: l.name, disabled: off && l.key !== axis(key).default }));
    const foils = [axis('foil').default, ...axis('foil').levels.map((l) => l.key)].map((key) => ({ key, label: key === axis('foil').default ? T.home.keep : rarityOf(key).name }));
    refresh();

    const tryOne = (p) => {
      const base = normalizeFinish(p.from, finishes);
      const task = p.key === 'pattern' ? { ...p.task, pattern: order.pattern } : p.task;
      const to = normalizeFinish(p.to, finishes);
      const target = to.depth && !depthOk ? cards.find((c) => canDepth(c, outlines[c.id])) : card;
      play(target, [{ from: base, to, tasks: [task] }]);
    };

    show(h('section', { class: 'home' },
      h('header', { class: 'home-top' }, h('h1', {}, TITLE), h('p', {}, T.home.tag)),
      h('div', { class: 'home-card' }, view.el),
      h('div', { class: 'slip' },
        h('h2', {}, T.home.order),
        choices('card', T.home.card, cards.map((c) => ({ key: c.id, label: c.name })), order.cardId, (id) => {
          order.cardId = id;
          home();
          app.querySelector('input[name="card"]:checked')?.focus({ preventScroll: true });
        }),
        choices('foil', T.home.foil, foils, order.to.foil, pick('foil')),
        choices('text', axis('text').name, levels('text'), order.to.text, pick('text')),
        choices('depth', axis('depth').name, levels('depth', !depthOk), order.to.depth, pick('depth')),
        !depthOk && h('p', { class: 'slip-note' }, T.home.noDepth),
        h('h3', {}, T.home.steps), route, go),
      h('section', { class: 'practice' },
        h('h2', {}, T.home.practice),
        h('div', { class: 'practice-grid' }, finishes.practice.map((p) => h('button', { type: 'button', class: 'btn', onclick: () => tryOne(p) }, T.tasks[kindOf(p.task)].name))),
        choices('pattern', T.home.pattern, patterns.map((p) => ({ key: p.key, label: p.name })), order.pattern, (k) => (order.pattern = k))),
      h('section', { class: 'practice' },
        h('h2', {}, T.home.options),
        Object.entries(T.options).map(([key, label]) => {
          const input = h('input', { type: 'checkbox', onchange: () => {
            setOption(key, input.checked);
            applyCalm();
            view.el.toggleAttribute('data-live', !options.calm);
          } });
          input.checked = options[key];
          return h('label', { class: 'switch' }, input, h('span', {}, label));
        }))), () => {
      detach();
      tilt.clear();
    });
  }

  applyCalm();
  reducedMotion.addEventListener('change', () => location.reload());
  home();
}

start().catch((e) => {
  console.error(e);
  app.replaceChildren(h('section', { class: 'message' }, h('h1', {}, T.loadFail[0]), h('p', {}, T.loadFail[1])));
});
