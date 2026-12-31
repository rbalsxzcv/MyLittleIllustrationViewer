// 아침: 소식, 도매 주문, 값 정하기
import { h } from '../dom.js';
import { T } from '../text.js';
import { won, button, pickLine } from '../parts.js';
import { orderGoods, goodOf } from '../rules/shop.js';
import { openTours } from '../rules/tour.js';
import { iconOf } from '../scenery.js';

/** 상품 그림. 연결한 그림이 없으면 balance.json의 look으로 그린 봉투 */
export function goodArt(d, { key, look }) {
  const src = iconOf(d, `good_${key}`);
  if (src) return h('span', { class: 'pack-art', style: `background:url("${src}") 50% / cover`, 'aria-hidden': 'true' });
  return h('span', { class: 'pack-art', style: `--a:${look.a};--b:${look.b}`, 'data-mark': look.mark, 'aria-hidden': 'true' }, h('i'), h('b'));
}

export function morningView(g, ui) {
  const { s, d } = g;
  const news = s.news.filter((n) => n.fresh === s.day).map((n) => pickLine(T.morning.news[n.up ? 'up' : 'down'], n.line)(d.classes.find((c) => c.key === n.cls)?.name ?? T.morning.common));
  const tours = openTours(g);
  const lines = [...news, s.mercy && T.morning.mercy((goodOf(d, s.mercy) ?? d.balance.goods[0]).name, d.balance.market.mercy), tours.length && T.morning.tours(tours.map((t) => t.name).join(', ')), s.debt.arrears > 0 && T.morning.pressed].filter(Boolean);
  const reload = () => ui.show(morningView(g, ui));
  const goods = d.balance.goods.map((p) => {
    if (s.day < p.from) return h('li', { class: 'ware is-locked' }, goodArt(d, p), h('div', {}, h('b', {}, p.name), h('span', {}, T.morning.from(p.from))));
    const ratio = () => s.price[p.key] / p.fair;
    const hint = h('span', { class: 'ware-hint' });
    const price = h('output', {}, '');
    const paint = () => {
      price.textContent = won(s.price[p.key]);
      hint.textContent = T.morning.hint[d.balance.customers.hints.filter((x) => ratio() > x).length];
    };
    const step = (n) => () => {
      s.price[p.key] = Math.min(p.fair * 2, Math.max(p.wholesale, s.price[p.key] + n));
      paint();
      ui.commit();
    };
    paint();
    const buy = (n) => button(T.morning.order(n), () => {
      if (!orderGoods(g, p.key, n)) return;
      ui.commit();
      reload();
    }, { disabled: s.money < p.wholesale * n });
    return h('li', { class: 'ware' }, goodArt(d, p),
      h('div', {}, h('b', {}, p.name), h('span', {}, `${T.morning.stock(s.stock[p.key] ?? 0)} · ${T.morning.wholesale} ${won(p.wholesale)}`),
        h('div', { class: 'row ware-order' }, buy(1), buy(5), buy(10)),
        h('div', { class: 'ware-price' }, h('span', {}, T.morning.price), button('−', step(-200)), price, button('+', step(200))), hint));
  });
  const stock = Object.values(s.stock).reduce((a, b) => a + b, 0);
  return ui.frame([
    h('section', { class: 'slip news' }, h('h2', {}, T.morning.newsTitle), h('ul', {}, (lines.length ? lines : [T.morning.quiet]).map((x) => h('li', {}, x)))),
    h('section', { class: 'panel' }, h('h2', {}, T.morning.title), h('ul', { class: 'wares' }, goods), !stock && h('p', { class: 'warn' }, T.morning.none)),
  ], { cls: 'is-morning', foot: button(T.morning.open, ui.next, { main: true }) });
}
