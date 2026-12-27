// 감상 화면. 서버 없이 정적 파일만으로 동작하고, 화면 상태는 모두 주소의 쿼리에 있음
//   ./                                목록
//   ?card=card_0001&r=holo            카드 크게 보기
//   ?card=card_0001&view=compare      모든 레어도 비교
import { loadRarities, siteUrl } from './rarities.js';
import { createCard } from './card.js';
import { Tilt, attachPointer, MotionSensor, reducedMotion } from './tilt.js';

const app = document.getElementById('app');
let cards = [];
let rarities = [];
let cleanup = [];
let listScroll = 0;
const sensor = new MotionSensor(null);
const canSense = () => MotionSensor.supported && matchMedia('(pointer: coarse)').matches && !reducedMotion.matches;

function h(tag, props = {}, ...children) {
  const e = document.createElement(tag);
  for (const [k, v] of Object.entries(props)) {
    if (v == null || v === false) continue;
    if (k === 'class') e.className = v;
    else if (k.startsWith('on')) e.addEventListener(k.slice(2), v);
    else e.setAttribute(k, v === true ? '' : v);
  }
  e.append(...children.flat().filter((c) => c != null && c !== false));
  return e;
}

// ── 주소 ──
const link = (q = {}) => {
  const s = new URLSearchParams(Object.entries(q).filter(([, v]) => v)).toString();
  return location.pathname + (s ? `?${s}` : '');
};
function go(q, { replace = false } = {}) {
  if (!location.search) listScroll = scrollY;
  history[replace ? 'replaceState' : 'pushState'](null, '', link(q));
  if (!replace) render();
}
const nav = (q, props, ...children) =>
  h('a', { ...props, href: link(q), onclick: (e) => {
    if (e.defaultPrevented || e.metaKey || e.ctrlKey || e.shiftKey || e.button) return;
    e.preventDefault();
    go(q);
  } }, ...children);

const rarityOf = (key, card) => rarities.find((r) => r.key === key) || rarities.find((r) => r.key === card.rarity) || rarities[0];
const info = (c, key = 'art') => ({ name: c.name, art: new URL(c[key], siteUrl('')).href, mask: key === 'art' && c.mask ? new URL(c.mask, siteUrl('')).href : null });

/** 카드에 포인터 연결. 드래그하는 동안은 센서보다 손가락이 우선 */
function interactive(el, tilt) {
  cleanup.push(attachPointer(el, tilt, { onStart: () => (sensor.paused = true), onEnd: () => (sensor.paused = false) }));
}

// ── 목록 ──
function listView() {
  document.title = '포일 카드';
  if (!cards.length) return h('section', { class: 'message' }, h('h1', {}, '아직 공개한 카드가 없어요'), h('p', {}, '카드가 올라오면 여기에 나와요.'));
  return h('section', { class: 'list' }, h('header', { class: 'bar' }, h('h1', {}, '포일 카드'), h('span', { class: 'count' }, `${cards.length}장`)),
    h('div', { class: 'grid' }, cards.map((c) => {
      const card = createCard(info(c, 'thumb'), rarityOf(null, c), { lazy: true }); // 목록에서는 썸네일만
      interactive(card.el, new Tilt(card.el));
      let start = null;
      const a = nav({ card: c.id }, { class: 'tile', draggable: 'false', 'aria-label': `${c.name} 크게 보기` }, card.el);
      a.addEventListener('pointerdown', (e) => (start = [e.clientX, e.clientY]));
      a.addEventListener('click', (e) => start && Math.hypot(e.clientX - start[0], e.clientY - start[1]) > 12 && e.preventDefault(), true); // 드래그는 열지 않음
      return a;
    })));
}

// ── 센서 버튼 ──
function sensorButton(tilt) {
  sensor.tilt = tilt;
  if (!canSense()) return null;
  const note = h('span', { class: 'note', role: 'status' });
  const label = () => (btn.textContent = sensor.on ? '기울기 끄기' : '기울기 켜기');
  const btn = h('button', { class: 'btn', onclick: async () => {
    note.textContent = '';
    if (sensor.on) sensor.stop();
    else {
      btn.disabled = true;
      const r = await sensor.start();
      btn.disabled = false;
      if (r === 'denied') note.textContent = '기울기 권한이 꺼져 있어요. 카드를 드래그해서 움직여 보세요.';
      if (r === 'unsupported') note.textContent = '이 기기에서는 기울기를 쓸 수 없어요. 카드를 드래그해서 움직여 보세요.';
    }
    label();
  } });
  label();
  return h('span', { class: 'sensor' }, btn, note);
}

// ── 카드 크게 보기 ──
function cardView(c, key) {
  let rarity = rarityOf(key, c);
  const card = createCard(info(c), rarity);
  const tilt = new Tilt(card.el);
  interactive(card.el, tilt);
  const i = cards.indexOf(c);
  const title = () => (document.title = `${c.name} · ${rarity.name}`);
  const options = rarities.map((r) => {
    const input = h('input', { type: 'radio', name: 'rarity', value: r.key, onchange: () => {
      rarity = r;
      card.setRarity(r);
      go({ card: c.id, r: r.key }, { replace: true });
      title();
    } });
    input.checked = r === rarity;
    return h('label', {}, input, h('span', {}, r.name));
  });
  const copied = h('span', { class: 'note', role: 'status' });
  const step = (to, text) => (cards[to] ? nav({ card: cards[to].id }, { class: 'btn' }, text) : h('span', { class: 'btn is-off', 'aria-hidden': 'true' }, text));
  title();
  return h('section', { class: 'detail' },
    h('header', { class: 'bar' }, nav({}, { class: 'btn' }, '목록'), sensorButton(tilt), h('div', { class: 'spacer' }), step(i - 1, '이전'), step(i + 1, '다음')),
    h('div', { class: 'stage' }, card.el),
    h('div', { class: 'panel' },
      h('h1', {}, c.name),
      h('fieldset', { class: 'rarities' }, h('legend', {}, '레어도'), options),
      h('div', { class: 'actions' },
        h('button', { class: 'btn', onclick: () => go({ card: c.id, r: rarity.key, view: 'compare' }) }, '모든 레어도 비교'),
        h('button', { class: 'btn', onclick: async () => {
          const url = new URL(link({ card: c.id, r: rarity.key }), location.href).href;
          await navigator.clipboard?.writeText(url).then(() => (copied.textContent = '링크를 복사했어요'), () => (copied.textContent = url));
        } }, '링크 복사'),
        copied)));
}

// ── 비교 보기 ──
function compareView(c, key) {
  const grid = h('div', { class: 'grid compare' });
  const shared = new Tilt(grid); // 값은 한 번만 계산하고 카드들이 물려받음
  let together = true;
  const toggle = h('input', { type: 'checkbox', onchange: () => ((together = toggle.checked), shared.release()) });
  toggle.checked = true;
  for (const r of rarities) {
    const card = createCard(info(c), r);
    const own = new Tilt(card.el);
    interactive(card.el, { aim: (x, y) => (together ? shared : own).aim(x, y), release: () => (shared.release(), own.release()) });
    grid.append(h('figure', { class: r.key === key ? 'is-current' : null }, card.el, h('figcaption', {}, nav({ card: c.id, r: r.key }, {}, r.name))));
  }
  document.title = `${c.name} · 레어도 비교`;
  return h('section', { class: 'list' },
    h('header', { class: 'bar' }, nav({ card: c.id, r: key }, { class: 'btn' }, '카드로'), h('h1', {}, c.name), h('div', { class: 'spacer' }),
      !reducedMotion.matches && h('label', { class: 'check' }, toggle, '함께 기울이기'), sensorButton(shared)),
    grid);
}

function render() {
  cleanup.forEach((f) => f());
  cleanup = [];
  sensor.paused = false;
  const q = new URLSearchParams(location.search);
  const id = q.get('card');
  const c = cards.find((x) => x.id === id);
  const view = !id ? listView() : !c ? h('section', { class: 'message' }, h('h1', {}, '카드를 찾을 수 없어요'), h('p', {}, '주소가 바뀌었거나 더 이상 공개하지 않는 카드예요.'), nav({}, { class: 'btn' }, '목록 보기')) : q.get('view') === 'compare' ? compareView(c, q.get('r')) : cardView(c, q.get('r'));
  if (!c && sensor.on) sensor.stop();
  app.replaceChildren(view);
  scrollTo(0, id ? 0 : listScroll);
}

try {
  const [r, data] = await Promise.all([loadRarities(), fetch(siteUrl('data/cards.json')).then((res) => (res.ok ? res.json() : Promise.reject(new Error(res.status))))]);
  rarities = r;
  cards = [...data.cards].reverse(); // 새 카드부터
  history.scrollRestoration = 'manual';
  addEventListener('popstate', render);
  reducedMotion.addEventListener('change', () => (sensor.stop(), render()));
  render();
} catch (e) {
  console.error(e);
  app.replaceChildren(h('section', { class: 'message' }, h('h1', {}, '카드를 불러오지 못했어요'), h('p', {}, '인터넷 연결을 확인하고 새로고침해 주세요.')));
}
