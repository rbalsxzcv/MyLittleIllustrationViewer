// 게임 탭들이 함께 쓰는 조각: 데이터 읽기, 게임 카드 그림, 카드와 마감 고르기, 실제 게임 화면 미리보기
import { h, modal } from './ui.js';
import { api } from './api.js';
import { state } from './state.js';
import { bindArt } from '/site/js/game/art.js';
import { createCard } from '/site/js/card.js';

export const PHASES = { morning: '아침', day: '낮', evening: '저녁', night: '밤', settle: '정산' };
export const KINDS = { character: '캐릭터', skill: '기술', common: '공용' };

/** 빈 값(null, false)은 빼고 내용 바꾸기 */
export const fill = (el, ...kids) => el.replaceChildren(...kids.flat(Infinity).filter((x) => x != null && x !== false));

/** 서버의 게임 원본 + 카드 그림 찾기 */
export async function loadGame() {
  const g = await api.get('/api/game');
  return bindArt(g, g.arts.map((a) => ({ ...a, art: a.thumb })), (x) => x);
}
export const cardOf = (g, id) => g.cards.find((c) => c.id === id);
export const depthOk = (g, id) => {
  const a = g.artOf(id);
  return !!a.mask && (g.outlines.includes(a.id) || /^card_/.test(a.id));
};

export const sel = (options, value, onchange, props = {}) => {
  const s = h('select', { ...props, onchange: () => onchange(s.value) }, options.map(([v, label]) => h('option', { value: v }, label)));
  s.value = String(value ?? options[0]?.[0] ?? '');
  return s;
};
export const num = (value, onchange, props = {}) => {
  const i = h('input', { type: 'number', step: 'any', value: value ?? '', ...props, oninput: () => onchange(i.value === '' ? null : Number(i.value)) });
  return i;
};
export const field = (label, ...els) => h('label', { class: 'field' }, label, ...els);

export function pickCard(g, current) {
  const search = h('input', { placeholder: '이름으로 찾기', oninput: () => paint() });
  const grid = h('div', { class: 'card-grid' });
  let close;
  const paint = () => grid.replaceChildren(...g.cards.filter((c) => c.name.includes(search.value.trim())).map((c) => h('button', { class: ['card-pick', c.id === current && 'active'], onclick: () => close(c.id) }, h('img', { src: g.artOf(c.id).thumb, loading: 'lazy', alt: '' }), h('b', {}, c.name), h('span', { class: 'muted' }, `${KINDS[c.kind]} · ${c.tier}`))));
  return modal({ title: '카드 고르기', wide: true, body: (c) => ((close = c), paint(), h('div', { class: 'stack' }, search, grid)), buttons: [{ label: '취소', value: null }] });
}
export const cardButton = (g, id, onPick) => h('button', { class: 'card-pick picked', type: 'button', onclick: async () => {
  const next = await pickCard(g, id);
  if (next) onPick(next);
} }, h('img', { src: g.artOf(id).thumb, alt: '' }), h('b', {}, cardOf(g, id)?.name ?? '없는 카드'));

/** 마감: 진짜 조합에서 고르거나 축마다 따로 */
export function finishPicker(g, value, cardId, onChange) {
  const full = Object.fromEntries(g.axes.map((a) => [a.key, value?.[a.key] ?? a.default]));
  const same = (f) => g.axes.every((a) => (f[a.key] ?? a.default) === full[a.key]);
  const ok = depthOk(g, cardId);
  const nameOf = (a, l) => (a.key === g.axes[0].key ? state.rarities.find((r) => r.key === l)?.name : a.levels.find((x) => x.key === l)?.name) ?? '그대로';
  const combo = sel([['', '직접 고른 조합'], ...g.genuine.filter((x) => ok || !x.finish.depth).map((x) => [x.key, x.name])], g.genuine.find((x) => same(x.finish))?.key ?? '', (k) => k && onChange({ ...g.genuine.find((x) => x.key === k).finish }));
  const axes = g.axes.map((a) => field(a.name, sel([...new Set([a.default, ...a.levels.map((l) => l.key)])].filter((l) => a.key !== 'depth' || ok || !l).map((l) => [String(l), nameOf(a, l)]), full[a.key], (v) => onChange({ ...full, [a.key]: [a.default, ...a.levels.map((l) => l.key)].find((l) => String(l) === v) }))));
  const view = createCard(g.artOf(cardId), state.rarities.find((r) => r.key === full.foil));
  view.setFinish(full);
  return h('div', { class: 'finish-pick' }, view.el, h('div', {}, field('진짜로 있는 조합', combo), h('div', { class: 'grid2' }, axes)));
}

/** 게임 화면을 그대로 띄움 (저장하지 않음). send: 준비되면 보냄
 * 게임은 가로 화면이 전제라서 960×540으로 그린 뒤 칸 너비에 맞춰 줄임 */
export function gamePreview(onScene) {
  const frame = h('iframe', { title: '게임 미리보기' });
  const box = h('div', { class: 'game-frame' }, frame);
  new ResizeObserver(() => (frame.style.transform = `scale(${box.clientWidth / 960})`)).observe(box);
  let ready = false;
  let waiting = null;
  const onMessage = (e) => {
    if (!frame.isConnected) return removeEventListener('message', onMessage);
    if (e.source !== frame.contentWindow || e.origin !== location.origin) return;
    if (e.data.type === 'ready') {
      ready = true;
      if (waiting) frame.contentWindow.postMessage(waiting, location.origin);
      waiting = null;
    }
    if (e.data.type === 'scene') onScene?.(e.data);
  };
  addEventListener('message', onMessage);
  return {
    el: box,
    /** 매번 처음부터: 화면을 다시 띄우고 준비되면 보냄 */
    send(message) {
      ready = false;
      waiting = message;
      frame.src = `/site/?preview=${Date.now()}`;
    },
    get ready() { return ready; },
  };
}
/** 내보내기 전 그림도 보이게: 작업 공간의 그림 주소로 바꿈 */
export const previewScenes = (g) => ({
  ...Object.fromEntries(['backgrounds', 'icons'].map((k) => [k, g.scenes[k].map((b) => (b.image ? { ...b, image: `/ws/scenes/${b.image}` } : b))])),
  characters: g.scenes.characters.map((c) => (c.images ? { ...c, images: Object.fromEntries(Object.entries(c.images).map(([m, f]) => [m, `/ws/scenes/${f}`])) } : c)),
});
