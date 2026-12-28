// 도감과 덱 고치기
import { h } from '../dom.js';
import { T } from '../text.js';
import { button, itemCard, openSheet, openCard, finishParts } from '../parts.js';
import { cardOf } from '../rules/value.js';
import { deckProblem } from '../rules/tour.js';
import { play as sound } from '../sound.js';

export function openBook(g) {
  const { s, d } = g;
  const M = T.menu;
  const show = d.cards.find((c) => d.artOf(c.id).mask && c.kind !== 'character')?.id ?? d.cards[0].id;
  const cell = (finish, name, item) => h('li', {}, h('button', { type: 'button', class: 'card-btn', onclick: () => openCard(g, item) }, itemCard(d, item).el, h('b', {}, name), h('span', {}, finishParts(d, finish).join(', '))));
  const genuine = d.finishes.genuine.map((x) => (s.found.genuine.includes(x.key) ? cell(x.finish, x.name, { card: show, finish: x.finish, genuine: true, quality: 1 }) : h('li', { class: 'is-unknown' }, h('span', { class: 'blank' }, '?'), h('span', {}, M.unknown))));
  const forged = s.found.forged.map((key) => {
    const known = d.finishes.genuine.find((x) => x.key === key)?.finish;
    const parts = key.split('/');
    const finish = known ?? Object.fromEntries(d.finishes.axes.map((a, i) => [a.key, [a.default, ...a.levels.map((l) => l.key)].find((v) => String(v) === parts[i]) ?? a.default]));
    return cell(finish, T.evening.fake, { card: show, finish, genuine: false, quality: 1 });
  });
  const owned = [...new Set(s.cards.map((c) => c.card))];
  openSheet(M.book, h('div', { class: 'book' },
    h('h3', {}, `${M.genuine} · ${M.combos(s.found.genuine.length, d.finishes.genuine.length)}`), h('ul', { class: 'cards' }, genuine),
    h('h3', {}, M.forged), forged.length ? h('ul', { class: 'cards' }, forged) : h('p', {}, M.forgedEmpty),
    h('h3', {}, `${M.owned} · ${M.combos(owned.length, d.cards.length)}`), h('ul', { class: 'cards' }, owned.map((id) => {
      const item = s.cards.find((c) => c.card === id);
      return h('li', {}, h('button', { type: 'button', class: 'card-btn', onclick: () => openCard(g, item) }, itemCard(d, item).el, h('b', {}, cardOf(d, id).name)));
    }))));
}

export function openDeck(g, ui, onDone = ui.go) {
  const { s, d } = g;
  const K = T.deck;
  const order = { character: 0, skill: 1, common: 2 };
  const body = h('div', { class: 'deck' });
  let cls = null;
  const paint = () => {
    const bad = deckProblem(g);
    const listed = new Set(s.auction.mine.map((m) => m.uid));
    const sort = (a, b) => order[cardOf(d, a.card).kind] - order[cardOf(d, b.card).kind] || (a.card < b.card ? -1 : 1) || a.uid - b.uid;
    const row = (x, inside) => {
      const c = cardOf(d, x.card);
      return h('li', { class: `deck-row is-${c.cls ?? 'common'}` }, h('span', { class: 'deck-cost' }, c.kind === 'character' ? '★' : c.cost), h('button', { type: 'button', class: 'deck-name', onclick: () => openCard(g, x) }, h('b', {}, `${c.name}${x.genuine ? '' : ` (${T.evening.fake})`}`), h('span', {}, d.describe(c))),
        button(inside ? '−' : '+', () => {
          s.deck = inside ? s.deck.filter((u) => u !== x.uid) : [...s.deck, x.uid];
          const y = body.closest('.sheet-body')?.scrollTop;
          paint();
          ui.commit();
          if (y != null) body.closest('.sheet-body').scrollTop = y;
        }));
    };
    const inside = s.cards.filter((c) => s.deck.includes(c.uid)).sort(sort);
    const outside = s.cards.filter((c) => !s.deck.includes(c.uid) && !listed.has(c.uid) && (!cls || (cardOf(d, c.card).cls ?? 'common') === cls)).sort(sort);
    body.replaceChildren(
      h('p', { class: bad ? 'warn' : null }, `${K.count(s.deck.length, d.balance.battle.deck)} · ${bad ? T.evening.deckBad[bad] : `✓ ${T.evening.deckOk}`}`),
      inside.some((x) => !x.genuine) ? h('p', { class: 'warn' }, K.fakeWarn) : '',
      h('div', { class: 'deck-cols' },
      h('section', {}, h('h3', {}, K.inDeck), h('ul', { class: 'deck-list' }, inside.map((x) => row(x, true)))),
      h('section', {}, h('h3', {}, K.rest),
      h('div', { class: 'row' }, [[null, K.all], ...d.classes.map((c) => [c.key, c.name]), ['common', T.battle.common]].map(([k, label]) => h('button', { type: 'button', class: 'btn', 'aria-pressed': String(k === cls), onclick: () => { cls = k; sound('tap'); paint(); } }, label))),
      h('ul', { class: 'deck-list' }, outside.map((x) => row(x, false))))));
  };
  paint();
  openSheet(K.title, body, { onClose: onDone });
}
