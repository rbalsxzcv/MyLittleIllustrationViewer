// 카드 컴포넌트 (감상 화면과 개발자 툴이 함께 씀)
// 레이어: 그림 → 질감 → 색 입힘 → 무지개 → 반짝임 → 테두리 → 하이라이트 → 이름
// 레어도를 바꾸면 data 속성과 CSS 변수만 바뀌고 그림은 다시 불러오지 않아요.
// 게임의 추가 마감(글자, 이펙트, 입체, 뒷면)은 setFinish를 부른 카드에만 붙고, 모양은 css/finish.css에 있어요.

const el = (tag, cls) => {
  const e = document.createElement(tag);
  e.className = cls;
  return e;
};

/**
 * @param {{name:string, art:string, mask?:string|null}} card 그림 주소는 전체 주소이거나 지금 문서 기준
 * @param {object} rarity rarities.json 항목
 * @param {{lazy?:boolean}} [opts]
 */
export function createCard(card, rarity, { lazy = false } = {}) {
  const root = el('div', 'fc');
  const rot = el('div', 'fc-rot');
  const face = el('div', 'fc-face');
  const art = el('div', 'fc-art');
  const img = el('img', 'fc-img');
  const plate = el('div', 'fc-plate');
  const name = el('span', 'fc-name');
  const mark = el('span', 'fc-mark');
  img.alt = '';
  img.draggable = false;
  img.decoding = 'async';
  if (lazy) img.loading = 'lazy';
  art.append(img);
  plate.append(name, mark);
  face.append(art, ...['texture', 'tint', 'rainbow', 'sparkle'].map((k) => el('i', `fc-layer fc-${k}`)), el('i', 'fc-trim'), el('i', 'fc-glare'), plate);
  rot.append(face);
  root.append(rot);

  // 입체: 같은 그림을 인물 마스크로 오려서 그림 바로 위, 포일 아래에 한 장 더 얹음
  let pop = null;
  const addDepth = () => {
    pop = el('img', 'fc-img fc-pop');
    pop.alt = '';
    pop.draggable = false;
    pop.src = img.src;
    const float = el('span', 'fc-float');
    const depth = el('div', 'fc-depth');
    float.append(pop);
    depth.append(float);
    art.after(depth);
  };
  let dust = null;
  const addDust = () => {
    dust = el('div', 'fc-dust');
    dust.append(...Array.from({ length: 12 }, () => document.createElement('b')));
    face.append(dust);
  };

  let aura = null;
  const addAura = () => {
    aura = el('i', 'fc-aura');
    face.querySelector('.fc-trim').before(aura);
  };
  let back = null;
  const addBack = () => {
    back = el('div', 'fc-back');
    back.append(el('i', 'fc-back-art'), el('i', 'fc-back-line'), el('i', 'fc-back-foil'));
    rot.append(back);
  };

  const api = {
    el: root,
    rarity: null,
    setRarity(r) {
      api.rarity = r;
      Object.assign(root.dataset, { rarity: r.key, layout: r.layout, region: r.region });
      root.style.setProperty('--fig', r.figure);
      mark.textContent = r.mark;
      mark.title = r.name;
      root.setAttribute('aria-label', `${name.textContent} · ${r.name}`);
    },
    /** 레어도(바탕 포일) 말고 나머지 마감. 부르지 않은 카드는 예전과 똑같음 */
    setFinish({ text = 'none', effect = 'none', depth = false, back: level = 'plain' } = {}) {
      if (effect !== 'none' && !aura) addAura();
      if (effect === 'none') delete root.dataset.effect;
      else root.dataset.effect = effect;
      root.dataset.back = level;
      if (depth && !pop) addDepth();
      if (text === 'particle' && !dust) addDust();
      if (text === 'none') delete root.dataset.text;
      else root.dataset.text = text;
      root.toggleAttribute('data-depth', !!depth);
    },
    /** 앞뒤 뒤집기. 처음 부를 때 뒷면을 만듦 */
    showBack(on) {
      if (on && !back) addBack();
      root.toggleAttribute('data-flipped', !!on);
    },
    setCard(c) {
      name.textContent = c.name;
      const src = new URL(c.art, document.baseURI).href;
      if (img.src !== src) img.src = src;
      if (pop && pop.src !== src) pop.src = src;
      api.setMask(c.mask);
      if (api.rarity) api.setRarity(api.rarity);
    },
    /** 인물 마스크 (알파 = 인물). 없으면 카드 전체에 포일 */
    setMask(url) {
      root.toggleAttribute('data-mask', !!url);
      if (url) root.style.setProperty('--mask', `url("${new URL(url, document.baseURI).href}")`);
      else root.style.removeProperty('--mask');
    },
  };
  root.setAttribute('role', 'img');
  api.setCard(card);
  api.setRarity(rarity);
  return api;
}
