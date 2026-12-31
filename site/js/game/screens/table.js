// 카드로 주고받는 화면의 틀 (낮 장사와 이벤트): 왼쪽 정보판, 가운데 인물 카드, 오른쪽 위 대사판, 오른쪽 아래 내가 낼 카드
import { h } from '../dom.js';
import { T } from '../text.js';
import { won, button, openSheet, itemCard, openCard } from '../parts.js';
import { suspicionStage } from '../rules/day.js';
import { owed, nextBilling } from '../rules/debt.js';
import { cardOf } from '../rules/value.js';
import { characterArt, iconArt, personName, backdrop } from '../scenery.js';
import { playCard, still, centerOf } from './playCard.js';

/**
 * @param {{bg:string, ready:()=>boolean, busy?:()=>void, press?:(e)=>void, extra?:Array, tools?:Array}} o
 *   ready: 지금 카드를 내도 되는지, busy: 안 될 때 할 일, extra · tools: 정보판에 더 넣을 줄과 버튼
 */
export function createTable(g, ui, { bg, ready, busy = () => {}, press = null, extra = [], tools = [] }) {
  const { s, d } = g;
  let timers = [];
  const later = (fn, ms) => timers.push(setTimeout(fn, ms));
  const stop = () => {
    timers.forEach(clearTimeout);
    timers = [];
  };

  // ── 정보판 ──
  const left = s.settings.deadline - s.day;
  const bill = nextBilling(s.day, s.settings) - s.day;
  const cash = h('output', {});
  const debt = h('b');
  const suspicion = h('span');
  const reputation = h('span');
  const row = (label, value, cls = '') => h('span', { class: `info-row ${cls}` }, h('span', {}, label), value);
  const info = h('section', { class: 'board info' },
    h('p', { class: 'info-day' }, h('b', {}, T.hud.day(s.day)), h('span', { class: left <= 7 ? 'is-close' : null }, T.hud.dday(left))),
    row(T.counter.money, cash, 'is-money'), row(T.counter.debt, debt),
    h('p', { class: `info-next${bill <= 1 ? ' is-close' : ''}` }, T.hud.next(bill)),
    h('button', { type: 'button', class: 'rumor', onclick: showRumor }, row(T.hud.suspicion, suspicion), row(T.hud.reputation, reputation)),
    ...extra, h('div', { class: 'info-acts' }, button(T.hud.menu, ui.menu), ...tools));
  function showRumor() {
    openSheet(T.counter.rumorTitle, h('dl', { class: 'help' },
      h('dt', {}, `${T.hud.reputation} ${Math.round(s.reputation)} / 100`), h('dd', {}, T.counter.reputationHelp),
      h('dt', {}, `${T.hud.suspicion} ${Math.round(s.suspicion)} / 100 · ${T.suspicion[suspicionStage(s, d)]}`), h('dd', {}, T.counter.suspicionHelp)));
  }
  /** 돈, 빚, 소문. from이 있으면 돈의 숫자가 거기서부터 움직임 */
  function paint(from = s.money) {
    debt.textContent = won(owed(s.debt));
    suspicion.textContent = T.suspicion[suspicionStage(s, d)];
    reputation.textContent = Math.round(s.reputation);
    const to = s.money;
    const begin = performance.now();
    const step = (now) => {
      const k = still() || from === to ? 1 : Math.min(1, Math.max(0, (now - begin) / 450));
      cash.textContent = won(from + (to - from) * k);
      if (k < 1 && s.money === to && root.isConnected) requestAnimationFrame(step);
    };
    step(begin);
  }

  // ── 인물 카드 ──
  const face = h('img', { alt: '', draggable: 'false' });
  const nameTag = h('b');
  const person = h('div', { class: 'person', hidden: true }, face, nameTag);
  let who = null; // 지금 인물의 id
  const move = (frames, ms, easing = 'ease-out') => still() || person.animate(frames, { duration: ms, easing });
  const nod = () => move([{ transform: 'none' }, { transform: 'translateY(1.6%) rotate(.7deg)' }, { transform: 'none' }], 260, 'ease-in-out');
  /** 카드를 나눠 주듯 위에서 날아와 놓임 */
  function enter(id, mood = 'normal') {
    who = id;
    face.src = characterArt(d, id, mood);
    nameTag.textContent = personName(d, id);
    person.hidden = false;
    move([{ transform: 'translate(45%, -115%) rotate(14deg)' }, { transform: 'translate(0, 1%) rotate(-.8deg)', offset: 0.8 }, { transform: 'none' }], 380, 'cubic-bezier(.2, .7, .3, 1)');
  }
  /** 표정이 바뀌면 카드를 뒤집고, 그 표정의 그림이 따로 없으면 끄덕이기만 */
  function react(mood = 'normal') {
    const src = characterArt(d, who, mood);
    if (src === face.getAttribute('src')) return nod();
    if (still()) return (face.src = src);
    move([{ transform: 'scaleX(1)' }, { transform: 'scaleX(0)' }, { transform: 'scaleX(1)' }], 320, 'ease-in-out');
    later(() => (face.src = src), 160);
  }

  // ── 대사판과 내가 낼 카드 ──
  const words = h('p', { class: 'words' });
  const matter = h('div', { class: 'matter' });
  const board = h('section', { class: 'board talk' }, words, matter);
  const hand = h('div', { class: 'my-cards' });
  const heard = h('p', { class: 'sr', 'aria-live': 'polite' }); // 화면 읽기: 말과 조건을 한 문장으로
  const scene = backdrop(d, bg);
  const root = h('section', { class: 'shop', onpointerdown: press }, scene,
    h('div', { class: 'shop-in' }, info, h('div', { class: 'seat' }, person), h('div', { class: 'right' }, board, hand), heard));

  /** el을 화면 위에 띄워 두 자리 사이를 옮긴 뒤 치움. stops: [x, y, 크기, 투명도] */
  function fly(el, stops, ms) {
    if (still()) return;
    el.classList.add('is-flying');
    root.append(el);
    el.animate(stops.map(([x, y, k = 1, opacity = 1]) => ({ transform: `translate(${x}px, ${y}px) translate(-50%, -50%) scale(${k})`, opacity })), { duration: ms, easing: 'cubic-bezier(.3, .7, .35, 1)' }).onfinish = () => el.remove();
  }
  /** 선택지 카드. kind: accept | decline | pay | talk | close, why: 낼 수 없는 까닭 */
  function choice(kind, title, run, { why = null } = {}) {
    const src = iconArt(d, `choice_${kind}`);
    const el = playCard({
      art: h('img', { src, alt: '', draggable: 'false' }), title, cls: 'is-choice', disabled: !!why, lines: why ? [h('span', { class: 'play-line' }, why)] : [], ready,
      play: (from) => {
        if (!ready()) return busy();
        const { width, height } = el.getBoundingClientRect();
        const to = centerOf(person.hidden ? board : person);
        fly(h('span', { class: 'play-card is-choice', style: `width:${width}px;height:${height}px` }, h('span', { class: 'play-art' }, h('img', { src, alt: '' })), h('b', {}, title)), [from, to, [...to, 0.7, 0]], 380);
        run();
      },
    });
    return el;
  }
  /** 내려놓은 카드. 누르면 zoom을 크게 봄 */
  const deposit = (label, item, zoom = item) => h('button', { type: 'button', class: 'deposit', 'aria-label': `${label}: ${cardOf(d, item.card).name}`, onclick: () => openCard(g, zoom) }, itemCard(d, item).el);

  // 키보드로 하는 중이면 카드가 바뀐 뒤에도 초점이 내 카드에 남음
  let keys = false;
  const watchKeys = () => (keys ||= hand.contains(document.activeElement) && document.activeElement.matches(':focus-visible'));
  function deal(...cards) {
    watchKeys();
    if (cards.length !== hand.children.length || cards.some((x, i) => x !== hand.children[i])) hand.replaceChildren(...cards);
  }
  function refocus() {
    if (keys && !hand.contains(document.activeElement)) hand.querySelector('button:not([hidden], .deposit)')?.focus({ preventScroll: true });
    keys = false;
  }
  return { root, scene, person, words, matter, board, hand, heard, paint, enter, react, nod, fly, choice, deposit, deal, refocus, later, stop, who: () => who };
}
