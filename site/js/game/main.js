// 게임 시작점: 첫 화면, 저장 읽기, 개발자 툴의 미리보기
import { reducedMotion } from '../tilt.js';
import { h } from './dom.js';
import { TITLE, T } from './text.js';
import { loadData } from './data.js';
import { newGame, migrate, context } from './rules/state.js';
import { begin } from './rules/events.js';
import { applyCalm, ask, button, optionSwitches, openSheet, toast, itemCard } from './parts.js';
import { startGame } from './game.js';
import { openPractice } from './practice.js';
import * as saves from './save.js';

const app = document.getElementById('app');
document.title = TITLE;

let cleanup = null;
/** 화면 바꾸기. 앞 화면의 정리 함수를 먼저 부름 */
function show(el, destroy = null) {
  cleanup?.();
  cleanup = destroy;
  app.replaceChildren(el);
  scrollTo(0, 0);
}
const seed = () => Number(new URLSearchParams(location.search).get('seed')) || Math.floor(Math.random() * 2 ** 31) + 1;

async function title(d) {
  const s = d.settings;
  const saved = migrate(await saves.read(), d);
  const play = (state) => startGame(context(state, d), { show, save: saves.store, onExit: () => title(d) });
  const fresh = async () => {
    if (saved && !saved.ended && !(await ask(T.title.overwrite, T.title.yes, T.title.no))) return;
    const close = openSheet(T.title.pick, h('div', { class: 'classes' }, d.classes.map((c) => {
      const face = d.cards.find((x) => x.kind === 'character' && x.cls === c.key);
      const card = itemCard(d, { card: face.id, finish: { foil: d.finishes.axes[0].default } });
      return h('button', { type: 'button', class: 'class-pick', onclick: () => {
        close();
        play(newGame(d, { seed: seed(), starter: c.key }));
      } }, card.el, h('b', {}, c.name), h('span', {}, T.title.cls[c.key] ?? ''));
    })));
  };
  const load = async () => {
    const raw = await saves.pickFile();
    if (raw === null) return;
    const state = migrate(raw, d);
    if (!state) return toast(T.title.badSave);
    play(state);
  };
  const hero = itemCard(d, { card: (d.cards.find((c) => c.art) ?? d.cards[0]).id, finish: { foil: d.finishes.genuine.at(-1).finish.foil, text: 'foil' } }, { live: true });
  show(h('section', { class: 'title' },
    h('div', { class: 'title-card' }, hero.el),
    h('header', {}, h('h1', {}, TITLE), h('p', {}, T.title.tag)),
    h('nav', {},
      saved && !saved.ended && [button(T.title.cont, () => play(saved), { main: true }), h('p', {}, T.title.saved(saved.day))],
      button(T.title.start, fresh, { main: !saved || !!saved.ended }),
      h('p', {}, T.title.terms(s.principal.toLocaleString('ko-KR'), s.deadline, s.cycle, s.rate)),
      h('div', { class: 'row' },
        button(T.title.practice, () => openPractice(d, show, () => title(d))),
        button(T.title.load, load),
        button(T.title.options, () => openSheet(T.title.options, h('div', {}, optionSwitches())))))));
}

/** 개발자 툴 안의 iframe: 저장하지 않고, 부모 창이 보낸 데이터로 시작 */
function preview(d) {
  const nothing = async () => true;
  addEventListener('message', (e) => {
    if (e.origin !== location.origin || e.source !== parent || typeof e.data !== 'object') return;
    const m = e.data;
    if (m.settings) d.settings = { ...d.settings, ...m.settings };
    if (m.scenes) d.scenes = m.scenes;
    if (m.type === 'play') startGame(context(newGame(d, { seed: seed() }), d), { show, save: nothing, onExit: () => {}, test: true });
    if (m.type === 'event') {
      d.events = [m.event, ...d.events.filter((x) => x.id !== m.event.id)];
      const state = newGame(d, { seed: seed() });
      const { debt, flags, ...rest } = m.state ?? {};
      Object.assign(state, rest, { flags: { ...flags }, phase: m.event.schedule?.phase ?? 'morning', opened: true });
      if (debt != null) state.debt = { ...state.debt, principal: debt, accrued: 0 };
      state.ev.queue = [];
      const g = context(state, d);
      begin(g, m.event.id);
      startGame(g, { show, save: nothing, onExit: () => {}, test: true, onScene: (info) => parent.postMessage({ type: 'scene', ...info }, location.origin) });
    }
  });
  show(h('section', { class: 'message' }, h('p', {}, T.title.test)));
  parent.postMessage({ type: 'ready' }, location.origin);
}

// 세로 화면이면 게임을 가리고 돌려 달라고 안내 (보이고 숨기는 것은 game.css)
document.body.append(h('div', { class: 'rotate', role: 'status' }, h('i', { 'aria-hidden': 'true' }), h('b', {}, T.rotate[0]), h('p', {}, T.rotate[1])));
applyCalm();
reducedMotion.addEventListener('change', () => location.reload());
loadData().then((d) => (new URLSearchParams(location.search).has('preview') && parent !== window ? preview(d) : title(d))).catch((e) => {
  console.error(e);
  show(h('section', { class: 'message' }, h('h1', {}, T.loadFail[0]), h('p', {}, T.loadFail[1])));
});
