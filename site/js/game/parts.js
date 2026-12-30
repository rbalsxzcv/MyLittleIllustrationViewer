// 여러 화면이 함께 쓰는 조각
import { createCard } from '../card.js';
import { Tilt, attachPointer } from '../tilt.js';
import { h } from './dom.js';
import { T } from './text.js';
import { options, setOption } from './options.js';
import { valueOf, genuineCombo, cardOf } from './rules/value.js';
import { goLive } from './live.js';
import { play as sound } from './sound.js';

export const won = T.won;
export const pickLine = (list, t) => list[Math.floor(t * list.length) % list.length];
/** '{이름}' 자리에 값 넣기 */
export const fill = (text, values) => text.replace(/\{(\w+)\}/g, (all, k) => values[k] ?? all);

export const button = (label, onclick, { main = false, disabled = false, cls = '' } = {}) =>
  h('button', { type: 'button', class: `btn${main ? ' is-main' : ''} ${cls}`, disabled, onclick: (e) => (sound('tap'), onclick(e)) }, label);

/** 가진 카드 한 장. lists에서는 멈춘 그림, live면 움직이는 장식과 기울기까지 */
export function itemCard(d, item, { live = false, thumb = !live } = {}) {
  const art = d.artOf(item.card);
  const c = createCard({ ...art, art: thumb ? art.thumb : art.art }, d.rarityOf(item.finish.foil), { lazy: thumb });
  c.setFinish(item.finish);
  if (live) {
    goLive(c.el);
    attachPointer(c.el, new Tilt(c.el));
  }
  return c;
}
export function flip(card, on) {
  sound('flip');
  if (options.calm || matchMedia('(prefers-reduced-motion: reduce)').matches) return card.showBack(on);
  card.el.animate([{ transform: 'scaleX(1)' }, { transform: 'scaleX(0)' }, { transform: 'scaleX(1)' }], { duration: 260 });
  setTimeout(() => card.showBack(on), 130);
}

export const finishName = (d, finish) => {
  const combo = genuineCombo(d, finish);
  if (combo) return combo.name;
  return finishParts(d, finish).join(' + ');
};
export const finishParts = (d, finish) => d.finishes.axes.filter((a) => finish[a.key] !== a.default).map((a) => (a.key === d.finishes.axes[0].key ? d.rarityOf(finish[a.key]).name : a.levels.find((l) => l.key === finish[a.key]).name));

/** 크게 보기: 앞뒤 뒤집기, 설명, 할 일 버튼 */
export function openCard(g, item, actions = []) {
  const { s, d } = g;
  const card = itemCard(d, item, { live: true });
  let back = false;
  const close = openSheet(cardOf(d, item.card).name, h('div', { class: 'zoom' },
    h('div', { class: 'zoom-card' }, card.el),
    h('div', { class: 'zoom-side' }, h('p', { class: 'zoom-info' }, `${finishName(d, item.finish)}${item.genuine ? '' : ` · ${T.evening.fake}`}`, h('b', {}, `${T.evening.value} ${won(valueOf(s, d, item))}`)),
    g.d.describe(cardOf(d, item.card)) && h('p', { class: 'zoom-text' }, d.describe(cardOf(d, item.card))),
    spark(s.market[item.card]),
    h('div', { class: 'row' }, button('↺', () => flip(card, (back = !back))), actions.map((a) => button(a.label, () => (close(), a.run()), { main: a.main, disabled: a.disabled }))))));
  return close;
}

/** 지난 7일 시세 선 그래프 */
export function spark(list) {
  const NS = 'http://www.w3.org/2000/svg';
  const svg = document.createElementNS(NS, 'svg');
  const lo = Math.min(...list, 0.8);
  const hi = Math.max(...list, 1.2);
  const pts = list.map((v, i) => [6 + (i / (list.length - 1)) * 188, 44 - ((v - lo) / (hi - lo)) * 36]);
  svg.setAttribute('viewBox', '0 0 200 50');
  svg.setAttribute('class', 'spark');
  svg.setAttribute('role', 'img');
  svg.setAttribute('aria-label', `${T.evening.graph}: ${list.map((v) => `${Math.round(v * 100)}%`).join(', ')}`);
  const add = (tag, props) => {
    const e = document.createElementNS(NS, tag);
    for (const [k, v] of Object.entries(props)) e.setAttribute(k, v);
    svg.append(e);
  };
  const base = 44 - ((1 - lo) / (hi - lo)) * 36;
  add('line', { x1: 6, x2: 194, y1: base, y2: base, class: 'spark-base' });
  add('polyline', { points: pts.map((p) => p.map((v) => v.toFixed(1)).join(',')).join(' '), class: 'spark-line' });
  add('circle', { cx: pts.at(-1)[0], cy: pts.at(-1)[1], r: 3.4, class: 'spark-dot' });
  const now = list.at(-1);
  return h('div', { class: 'spark-box' }, h('span', {}, T.evening.graph), svg, h('b', {}, `${now >= list.at(-2) ? '▲' : '▼'} ${Math.round(now * 100)}%`));
}

/** 가운데 뜨는 창. 닫는 함수를 돌려줌 */
export function openSheet(title, body, { onClose } = {}) {
  const before = document.activeElement;
  const close = () => {
    dialog.remove();
    before?.focus?.({ preventScroll: true });
    onClose?.();
  };
  const dialog = h('dialog', { class: 'sheet', 'aria-label': title, oncancel: (e) => (e.preventDefault(), close()), onclick: (e) => e.target === dialog && close() },
    h('div', { class: 'sheet-body' }, h('header', {}, h('h2', {}, title), button(T.menu.close, close)), body));
  document.getElementById('app').append(dialog);
  dialog.showModal();
  return close;
}
export function ask(text, yes, no) {
  return new Promise((resolve) => {
    let answer = false;
    const close = openSheet(text, h('div', { class: 'row' }, button(no, () => close()), button(yes, () => ((answer = true), close()), { main: true })), { onClose: () => resolve(answer) });
  });
}
/** 잠깐 뜨는 알림. 한 번에 하나만. 시간대가 바뀌면 clearToast로 지움 */
export const clearToast = () => document.querySelectorAll('.toast').forEach((e) => e.remove());
export function toast(text) {
  clearToast();
  const e = h('div', { class: 'toast', role: 'status' }, text);
  document.body.append(e);
  setTimeout(() => e.remove(), 2600);
}

export const applyCalm = () => document.documentElement.classList.toggle('is-calm', options.calm);
export function optionSwitches(onChange = () => {}) {
  return Object.entries(T.options).map(([key, label]) => {
    const input = h('input', { type: 'checkbox', onchange: () => {
      setOption(key, input.checked);
      applyCalm();
      onChange(key);
    } });
    input.checked = options[key];
    return h('label', { class: 'switch' }, input, h('span', {}, label));
  });
}
