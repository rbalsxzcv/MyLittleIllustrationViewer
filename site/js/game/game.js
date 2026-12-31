// 한 판의 진행: 상태가 바뀔 때마다 저장하고, 지금 보여 줄 화면을 고름
//   결말 → 진행 중인 장면 → 기다리는 장면 → 대회 중인 판 → 시간대 화면
import { h } from './dom.js';
import { T } from './text.js';
import { won, button, openSheet, ask, toast, clearToast, optionSwitches } from './parts.js';
import { owed, nextBilling } from './rules/debt.js';
import { enterPhase, nextPhase, endDay, suspicionStage } from './rules/day.js';
import { begin } from './rules/events.js';
import { PHASES } from './rules/state.js';
import { download } from './save.js';
import { play as sound } from './sound.js';
import { backdrop } from './scenery.js';
import { sceneView } from './screens/scene.js';
import { morningView } from './screens/morning.js';
import { counterView } from './screens/counter.js';
import { eveningView } from './screens/evening.js';
import { nightView } from './screens/night.js';
import { settleView } from './screens/settle.js';
import { battleView } from './screens/battle.js';
import { endingView } from './screens/ending.js';
import { openBook, openDeck } from './screens/book.js';

const VIEWS = { morning: morningView, day: counterView, evening: eveningView, night: nightView, settle: settleView };

export function startGame(g, { show, save, onExit, test = false, onScene = null }) {
  const { s, d } = g;
  let warned = false;
  const ui = {
    test,
    show,
    menu,
    /** 저장. 효과를 적용한 바로 뒤에 부름 */
    commit() {
      s.rng = g.r.state;
      return save(s).then((ok) => {
        if (!ok && !warned) toast(T.title.noStore);
        if (!ok) warned = true;
      });
    },
    go,
    next() {
      clearToast();
      nextPhase(g);
      sound(s.phase === 'night' ? 'shutter' : 'bell');
      go();
    },
    endDay() {
      clearToast();
      endDay(g);
      sound('bell');
      go();
    },
    /** HUD와 배경을 두른 화면. foot: 왼쪽 HUD 아래에 늘 보이는 '다음 시간대' 버튼 */
    frame: (body, { bg = 'shop_day', cls = '', foot = null } = {}) => h('div', { class: `play ${cls}` }, backdrop(d, bg), hud(), h('main', { class: 'play-body' }, body), foot && h('footer', { class: 'foot' }, foot)),
  };

  function go() {
    if (!s.ended && !s.opened) s.ev.pending = [...(s.ev.pending ?? []), ...enterPhase(g)];
    if (!s.ended && !s.ev.active && s.ev.pending?.length) begin(g, s.ev.pending.shift());
    ui.commit();
    if (s.ended && !s.ev.active) return show(endingView(g, ui, onExit));
    if (s.ev.active) return show(...sceneView(g, ui, onScene));
    if (s.tour) return show(battleView(g, ui));
    show(...[VIEWS[s.phase](g, ui)].flat()); // [화면, 정리 함수]를 돌려주는 화면도 있음
  }

  function hud() {
    const left = s.settings.deadline - s.day;
    const stage = suspicionStage(s, d);
    const meter = (label, value, note, cls) => h('div', { class: `meter ${cls}` }, h('span', {}, label), h('i', { style: `--v:${value}%` }), h('b', {}, note));
    return h('header', { class: 'hud' },
      h('div', { class: 'hud-top' },
        h('strong', {}, T.hud.day(s.day)),
        h('span', { class: left <= 7 ? 'is-close' : null }, T.hud.dday(left)),
        button('☰', menu, { cls: 'hud-menu' })),
      h('ol', { class: 'phases', 'aria-label': T.phase[s.phase] }, PHASES.map((p) => h('li', { class: p === s.phase ? 'is-now' : null, 'aria-current': p === s.phase ? 'step' : null }, T.phase[p]))),
      h('dl', { class: 'hud-money' },
        h('div', {}, h('dt', {}, T.hud.money), h('dd', {}, won(s.money))),
        h('div', {}, h('dt', {}, T.hud.debt), h('dd', {}, won(owed(s.debt)))),
        h('div', { class: 'hud-next' }, h('dd', {}, T.hud.next(nextBilling(s.day, s.settings) - s.day)))),
      h('div', { class: 'hud-meters' }, meter(T.hud.suspicion, s.suspicion, T.suspicion[stage], `is-stage${stage}`), meter(T.hud.reputation, s.reputation, String(Math.round(s.reputation)), '')));
  }

  function menu() {
    const close = openSheet(T.menu.title, h('div', { class: 'menu' },
      button(T.menu.book, () => (close(), openBook(g))),
      button(T.menu.deck, () => (close(), openDeck(g, ui))),
      button(T.menu.save, () => download(s)),
      !test && button(T.menu.toTitle, () => (close(), onExit())),
      optionSwitches()));
  }
  ui.ask = ask;
  go();
  globalThis.__game = g; // 확인용
  return g;
}
