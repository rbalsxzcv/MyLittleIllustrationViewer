// 카드 대결 화면. 규칙은 battle/engine.js, 여기는 보여 주고 고르게만 함
import { h } from '../dom.js';
import { T } from '../text.js';
import { won, button, itemCard, openSheet, ask } from '../parts.js';
import { options } from '../options.js';
import { createRng } from '../rng.js';
import { createBattle, canPlay, canSwap, play, swap, endTurn, front } from '../battle/engine.js';
import { choose, act } from '../battle/ai.js';
import { rivalDeck } from '../battle/decks.js';
import { tourOf, report } from '../rules/tour.js';
import { play as sound } from '../sound.js';

const STATUS = ['guard', 'heat', 'scorch', 'tangle'];

export function battleView(g, ui) {
  const { s, d } = g;
  const B = T.battle;
  const rules = d.balance.battle;
  const tour = tourOf(d, s.tour.key);
  const rng = createRng(s.tour.seed + s.tour.round * 7919);
  const mine = s.deck.map((u) => s.cards.find((c) => c.uid === u));
  const b = createBattle([mine.map((c) => c.card), rivalDeck(d, rules, tour.level, rng)], d.cards, rules, rng.int(1, 2 ** 31 - 1));
  const plain = Object.fromEntries(d.finishes.axes.map((a) => [a.key, a.default]));
  // 내 카드는 입혀 둔 마감 그대로 (같은 카드가 여러 장이면 가장 화려한 것)
  const fancy = (c) => d.finishes.axes.filter((a) => c.finish[a.key] !== a.default).length;
  const finishOf = (side, id) => (side ? plain : mine.filter((c) => c.card === id).sort((x, y) => fancy(y) - fancy(x))[0]?.finish ?? plain);
  const el = h('section', { class: 'battle' });
  const views = new Map();
  const cardView = (side, id) => {
    const key = `${side}/${id}`;
    if (!views.has(key)) views.set(key, itemCard(d, { card: id, finish: finishOf(side, id) }).el);
    return views.get(key);
  };
  let picked = null;
  let busy = b.active === 1;
  let seen = 0;
  let fast = false; // 상대 차례를 누르면 빨리 넘김
  const wait = (ms) => new Promise((ok) => setTimeout(ok, fast || options.calm ? ms / 4 : ms));
  const who = (side) => (side ? B.foe : B.you);
  const lineOf = (e) => ({ play: () => B.log.play(who(e.side), d.cards.find((c) => c.id === e.card).name), swap: () => B.log.swap(who(e.side), d.cards.find((c) => c.id === e.card).name), down: () => B.log.down(who(e.side), d.cards.find((c) => c.id === e.card).name), tired: () => B.log.tired(who(e.side), e.n), scorch: () => B.log.scorch(who(e.side), e.n) })[e.type]?.();

  function person(side, i) {
    const c = b.side[side].chars[i];
    const isFront = b.side[side].front === i;
    const info = d.cards.find((x) => x.id === c.id);
    return h('div', { class: `fighter ${isFront ? 'is-front' : 'is-bench'} ${c.hp ? '' : 'is-down'}`, 'data-who': `${side}/${c.id}` },
      h('button', { type: 'button', class: 'fighter-card', 'aria-label': `${info.name} ${B.how}`, onclick: () => openSheet(info.name, h('p', {}, d.describe(info))) }, cardView(side, c.id)),
      h('div', { class: 'fighter-info' }, h('b', {}, info.name),
        h('span', { class: 'hp', style: `--v:${(c.hp / c.max) * 100}%`, 'aria-label': `${B.hp} ${c.hp}/${c.max}` }, h('i'), h('em', {}, `${c.hp}/${c.max}`)),
        h('span', { class: 'chips' }, STATUS.filter((k) => c[k]).map((k) => h('span', { class: `chip is-${k}` }, `${B.status[k]} ${c[k]}`)))));
  }
  const row = (side) => h('div', { class: `field ${side ? 'is-foe' : 'is-me'}` }, [0, 1].sort((x) => (x === b.side[side].front ? -1 : 1)).map((i) => person(side, i)));

  function paint() {
    const me = b.side[0];
    const foe = b.side[1];
    const myTurn = b.active === 0 && !busy && b.winner == null;
    const id = picked == null ? null : me.hand[picked];
    const card = id && d.cards.find((c) => c.id === id);
    const cant = card && (card.cost > me.energy ? B.cant.energy : card.kind !== 'common' && card.cls !== front(b, 0).cls ? B.cant.cls : null);
    const scroll = el.querySelector('.hand')?.scrollLeft ?? 0;
    const said = b.log.map(lineOf).filter(Boolean).slice(-2);
    el.replaceChildren(
      h('header', { class: 'battle-top' }, h('b', {}, `${tour.name} · ${B.round(s.tour ? s.tour.round + 1 : tour.prizes.length - 1)}`), h('span', {}, `${B.foe} ${B.hand(foe.hand.length)} · ${B.deck(foe.deck.length)}`), button('?', help), button(B.giveUp, giveUp)),
      h('div', { class: 'battle-field' }, row(0), h('div', { class: 'battle-center' },
      h('div', { class: 'battle-mid', onclick: () => (fast = busy) }, h('strong', {}, b.active ? B.foeTurn : B.yourTurn), h('p', { 'aria-live': 'polite' }, said.map((x) => h('span', {}, x)))),
      h('div', { class: `pick-info ${card ? '' : 'is-empty'}` }, card ? [h('p', {}, h('b', {}, card.name), ` ${d.describe(card)}`, cant && h('em', {}, cant)), button(B.play, () => {
        const i = picked;
        picked = null;
        if (play(b, i)) after();
      }, { main: true, disabled: !myTurn || !canPlay(b, id) })] : h('p', {}, B.pick))), row(1)),
      h('div', { class: 'battle-bottom' },
      h('div', { class: 'hand' }, me.hand.map((x, i) => {
        const c = d.cards.find((y) => y.id === x);
        return h('button', { type: 'button', class: `hand-card ${i === picked ? 'is-picked' : ''} ${b.active === 0 && canPlay(b, x) ? '' : 'is-off'}`, 'aria-pressed': String(i === picked), onclick: () => { sound('tap'); picked = i === picked ? null : i; paint(); } },
          itemCard(d, { card: x, finish: finishOf(0, x) }).el, h('i', { class: 'cost' }, c.cost), h('span', {}, c.name));
      })),
      h('div', { class: 'battle-act' },
        h('span', { class: 'energy', 'aria-label': `${B.energy} ${me.energy}/${me.maxEnergy}` }, h('b', {}, `${B.energy} ${me.energy}`), h('span', {}, B.deck(me.deck.length))),
        button(B.swap, () => { swap(b); picked = null; after(); }, { disabled: !myTurn || !canSwap(b) }),
        button(B.end, foeTurn, { main: true, disabled: !myTurn }))));
    el.querySelector('.hand').scrollLeft = scroll;
    for (const e of b.log.slice(seen)) if (e.type === 'damage') hurt(e);
    seen = b.log.length;
  }
  /** 맞은 캐릭터 위에 숫자 */
  function hurt(e) {
    const at = el.querySelector(`[data-who="${e.side}/${e.card}"] .fighter-card`);
    if (!at) return;
    const f = h('span', { class: 'hurt' }, e.n ? `−${e.n}` : `${B.status.guard} ${e.blocked}`);
    at.append(f);
    setTimeout(() => f.remove(), 900);
    sound('hit');
  }
  function after() {
    if (b.winner != null) return finish();
    paint();
  }
  async function foeTurn() {
    busy = true;
    picked = null;
    fast = false;
    if (b.active === 0) endTurn(b);
    paint();
    while (b.active === 1 && b.winner == null) {
      await wait(750);
      if (!el.isConnected) return;
      const m = choose(b, tour.level, rng);
      if (m) act(b, m);
      else {
        endTurn(b);
        sound('bell');
      }
      paint();
    }
    busy = false;
    after();
  }
  function finish() {
    busy = true;
    paint();
    const win = b.winner === 0;
    const r = report(g, win);
    ui.commit();
    sound(win ? 'shine' : 'fail');
    const text = r.over ? (r.champion ? B.champion(won(r.prize)) : B.out(r.rounds, won(r.prize))) : '';
    setTimeout(() => el.isConnected && openSheet(win ? B.win : B.lose, h('div', { class: 'battle-end' }, text && h('p', {}, text), button(r.over ? B.leave : B.next, () => ui.go(), { main: true })), { onClose: ui.go }), 700);
  }
  async function giveUp() {
    if (busy || !(await ask(B.giveUpAsk, B.giveUpYes, T.settle.confirmNo))) return;
    b.winner = 1;
    finish();
  }
  function help() {
    openSheet(B.how, h('dl', { class: 'help' }, STATUS.flatMap((k) => [h('dt', {}, B.status[k]), h('dd', {}, B.statusHelp[k])]), B.tutorial.flatMap(([t, x]) => [h('dt', {}, t), h('dd', {}, x)])));
  }
  function tutorial(i = 0) {
    const [title, text] = B.tutorial[i];
    const last = i === B.tutorial.length - 1;
    let done = false;
    const close = openSheet(title, h('div', { class: 'battle-end' }, h('p', {}, text), button(last ? B.tutorialDone : B.tutorialNext, () => (close(), last || tutorial(i + 1)), { main: true })), { onClose: () => {
      if (done) return;
      done = true;
      if (last) begin();
    } });
  }
  function begin() {
    s.tutorial = true;
    ui.commit();
    if (b.active === 1) foeTurn();
  }
  paint();
  requestAnimationFrame(() => (s.tutorial ? begin() : tutorial()));
  globalThis.__battle = b; // 확인용
  return el;
}
