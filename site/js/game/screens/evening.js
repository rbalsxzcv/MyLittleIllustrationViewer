// 저녁: 경매, 팩 뜯기, 내 카드, 대회, 도구
import { h } from '../dom.js';
import { T } from '../text.js';
import { won, button, itemCard, openCard, openSheet, finishName, flip, toast } from '../parts.js';
import { valueOf, cardOf } from '../rules/value.js';
import { freeCards, buyTool } from '../rules/state.js';
import { bid, buyNow, list, unlist, nextBid, buyNowChance } from '../rules/auction.js';
import { openPack, packsOpen, dumpPrice, sellCard } from '../rules/shop.js';
import { openTours, enter, deckProblem } from '../rules/tour.js';
import { packArt } from './morning.js';
import { openDeck } from './book.js';
import { play as sound } from '../sound.js';

const TABS = ['auction', 'packs', 'cards', 'tour', 'tools'];
let tab = 'auction';

export function eveningView(g, ui) {
  const { s, d } = g;
  const E = T.evening;
  const reload = () => {
    ui.commit();
    const y = document.querySelector('.play-body')?.scrollTop ?? 0;
    const el = eveningView(g, ui);
    ui.show(el);
    el.querySelector('.play-body').scrollTop = y;
  };
  const done = (ok, name = 'coin') => {
    if (!ok) return;
    sound(name);
    reload();
  };

  const views = {
    auction() {
      const lot = (l) => h('li', { class: `lot ${l.mine ? 'is-mine' : ''}` },
        h('button', { type: 'button', class: 'lot-card', 'aria-label': cardOf(d, l.item.card).name, onclick: () => openCard(g, l.item) }, itemCard(d, l.item).el),
        h('div', {}, h('b', {}, cardOf(d, l.item.card).name), h('span', {}, finishName(d, l.item.finish)),
          h('span', {}, `${E.now} ${won(l.price)} · ${E.left(l.days)}`), l.mine && h('span', { class: 'tag' }, `✓ ${E.leading}`),
          h('div', { class: 'row' },
            !l.mine && button(`${E.bid} ${won(nextBid(g, l))}`, () => done(bid(g, l.id)), { disabled: s.money < nextBid(g, l) }),
            button(`${E.buyNow} ${won(l.buyNow)}`, () => done(buyNow(g, l.id)), { disabled: s.money < l.buyNow - (l.mine ? l.price : 0) }))));
      const mine = s.auction.mine.map((m) => {
        const item = s.cards.find((c) => c.uid === m.uid);
        return h('li', { class: 'lot' }, h('span', { class: 'lot-card' }, itemCard(d, item).el), h('div', {}, h('b', {}, cardOf(d, item.card).name), h('span', {}, `${m.price ? `${E.now} ${won(m.price)}` : `${E.start} ${won(m.start)}`} · ${E.left(m.days)}`), h('span', {}, `${E.buyPrice} ${won(m.buyNow)}`), !m.price && button(E.cancel, () => (unlist(g, m.uid), reload()))));
      });
      return [h('h2', {}, E.lots), h('ul', { class: 'lots' }, s.auction.lots.map(lot)), h('h2', {}, E.mine), mine.length ? h('ul', { class: 'lots' }, mine) : h('p', {}, E.noMine)];
    },
    packs() {
      const have = packsOpen(g).filter((p) => s.stock[p.key]);
      return [h('p', {}, E.packHint), have.length ? h('ul', { class: 'wares' }, have.map((p) => h('li', { class: 'ware' }, packArt(p.key), h('div', {}, h('b', {}, p.name), button(E.open(s.stock[p.key]), () => open(p.key), { main: true }))))) : h('p', { class: 'warn' }, E.noPacks)];
    },
    cards() {
      const items = freeCards(s).sort((a, b) => valueOf(s, d, b) - valueOf(s, d, a));
      if (!items.length) return h('p', {}, E.noCards);
      return h('ul', { class: 'cards' }, items.map((x) => h('li', {}, h('button', { type: 'button', class: 'card-btn', onclick: () => openCard(g, x, [
        { label: E.dump(won(dumpPrice(g, x))), run: () => { sellCard(g, x.uid, dumpPrice(g, x)); done(true); } },
        { label: E.put, main: true, disabled: s.auction.mine.length >= d.balance.auction.maxListings, run: () => sell(x) },
      ]) }, itemCard(d, x).el, h('b', {}, cardOf(d, x.card).name), h('span', {}, `${x.genuine ? '' : `${E.fake} · `}${won(valueOf(s, d, x))}`)))));
    },
    tour() {
      const today = openTours(g);
      const bad = deckProblem(g);
      const upcoming = d.balance.tournaments.filter((t) => !today.includes(t)).map((t) => [t.name, s.day < t.from ? t.from - s.day : t.every - ((s.day - t.from) % t.every)]);
      return [
        h('p', { class: bad ? 'warn' : null }, bad ? E.deckBad[bad] : `✓ ${E.deckOk}`), button(T.menu.deck, () => openDeck(g, ui, reload)),
        today.length ? h('ul', { class: 'tours' }, today.map((t) => h('li', { class: 'panel' }, h('b', {}, t.name), h('span', {}, `${E.tourFee(won(t.fee))} · ${E.prize(won(t.prizes.at(-1)))}`), s.reputation < t.reputation && h('span', { class: 'warn' }, E.need(t.reputation)),
          button(E.enter, () => {
            const r = enter(g, t.key);
            if (r.caught) {
              sound('fail');
              toast(E.tourCaught);
              return reload();
            }
            if (r.ok) ui.go();
          }, { main: true, disabled: !!bad || s.tired || s.money < t.fee || s.reputation < t.reputation })))) : h('p', {}, E.noTour),
        h('p', {}, E.tired), h('ul', { class: 'plain' }, upcoming.map(([n, k]) => h('li', {}, E.nextTour(n, k))))];
    },
    tools() {
      return h('ul', { class: 'tools' }, d.balance.tools.map((t) => {
        const at = s.tools[t.key];
        const price = t.prices[at];
        return h('li', { class: 'panel' }, h('div', {}, h('b', {}, t.name), h('span', {}, E.tool[t.effect]), h('span', { class: 'pips', 'aria-label': E.level(at, t.prices.length) }, t.prices.map((_, i) => h('i', { class: i < at ? 'is-on' : null })))), button(price ? E.toolBuy(won(price)) : E.toolMax, () => done(buyTool(g, t.key)), { disabled: !price || s.money < price }));
      }));
    },
  };

  function sell(item) {
    const v = valueOf(s, d, item);
    let start = Math.round((v * 0.7) / 100) * 100;
    let now = v;
    const hint = h('p');
    const outs = [h('output'), h('output')];
    const paint = () => {
      [start, now].forEach((x, i) => (outs[i].textContent = won(x)));
      const p = buyNowChance(now / v);
      hint.textContent = E.chance[p > 0.42 ? 0 : p > 0.2 ? 1 : 2];
    };
    const step = Math.max(100, Math.round((v * 0.05) / 100) * 100);
    const move = (which, k) => () => {
      if (which) now = Math.max(start, now + k * step);
      else start = Math.min(now, Math.max(100, start + k * step));
      paint();
    };
    paint();
    const close = openSheet(E.put, h('div', { class: 'sell' }, h('b', {}, cardOf(d, item.card).name), h('span', {}, `${E.value} ${won(v)}`),
      [E.start, E.buyPrice].map((label, i) => h('div', { class: 'ware-price' }, h('span', {}, label), button('−', move(i, -1)), outs[i], button('+', move(i, 1)))), hint, h('p', {}, E.fee(d.balance.auction.fee * 100)),
      button(E.put, () => { close(); done(list(g, item.uid, start, now)); }, { main: true })));
  }

  /** 팩 뜯기: 카드는 이미 받은 상태로 저장하고, 화면에서만 하나씩 뒤집음 */
  function open(key) {
    const items = openPack(g, key);
    if (!items) return;
    ui.commit();
    sound('pop');
    let left = items.length;
    const total = h('p', { class: 'pack-total' }, E.tap);
    const reveal = (x) => {
      if (x.done) return;
      x.done = true;
      flip(x.view, false);
      if (x.item.finish.foil !== d.finishes.axes[0].default || cardOf(d, x.item.card).base >= 3500) setTimeout(() => sound('shine'), 180);
      x.name.hidden = false;
      if (!--left) total.textContent = E.total(won(items.reduce((n, i) => n + valueOf(s, d, i), 0)));
    };
    const cells = items.map((item) => {
      const view = itemCard(d, item, { thumb: false });
      view.showBack(true);
      const x = { item, view, name: h('span', { hidden: true }, `${cardOf(d, item.card).name} · ${won(valueOf(s, d, item))}`) };
      x.el = h('button', { type: 'button', class: 'pack-card', 'aria-label': E.tap, onclick: () => (x.done ? openCard(g, item) : reveal(x)) }, view.el, x.name);
      return x;
    });
    const close = openSheet(d.balance.packs.find((p) => p.key === key).name, h('div', { class: 'pack-open' }, h('div', { class: 'pack-cards' }, cells.map((x) => x.el)), total,
      h('div', { class: 'row' }, button(E.skipAll, () => cells.forEach(reveal)), s.stock[key] ? button(E.again, () => (close(), open(key)), { main: true }) : null)), { onClose: () => document.querySelector('.play') && reload() });
  }

  return ui.frame([
    h('nav', { class: 'tabs' }, TABS.map((k) => h('button', { type: 'button', 'aria-pressed': String(k === tab), onclick: () => { tab = k; sound('tap'); ui.show(eveningView(g, ui)); } }, E[k]))),
    h('section', { class: 'evening' }, views[tab]()),
  ], { foot: button(E.close, ui.next, { main: true }) });
}
