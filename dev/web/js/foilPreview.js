// 감상 화면과 같은 카드 컴포넌트로 포일 미리보기 + 레어도 버튼
import { h } from './ui.js';
import { state } from './state.js';
import { createCard } from '/site/js/card.js';
import { Tilt, attachPointer } from '/site/js/tilt.js';

/** @returns {{el, card, rarity:string}} */
export function foilPreview(info, { rarity, onRarity } = {}) {
  let key = state.rarities.some((r) => r.key === rarity) ? rarity : state.rarities[0].key;
  const def = () => state.rarities.find((r) => r.key === key);
  const card = createCard(info, def());
  attachPointer(card.el, new Tilt(card.el));
  const buttons = state.rarities.map((r) =>
    h('button', { type: 'button', dataset: { key: r.key }, onclick: () => pick(r.key) }, r.name),
  );
  const mark = () => buttons.forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.key === key)));
  function pick(k) {
    key = k;
    card.setRarity(def());
    mark();
    onRarity?.(k);
  }
  mark();
  return {
    el: h('div', { class: 'foil-stage' }, card.el, h('div', { class: 'rarity-row' }, buttons)),
    card,
    get rarity() { return key; },
  };
}

/** 그림 위에 인물 영역을 붉게 칠해서 보여줌 */
export function maskView(art, mask) {
  const i = h('i');
  i.style.setProperty('--m', `url("${mask}")`);
  return h('div', { class: 'mask-view' }, h('img', { src: art, alt: '' }), i);
}
