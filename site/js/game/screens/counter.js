// 낮의 계산대: 손님이 들어와 주문하면 진열대의 상품을 집어 건넴
//   돈과 재고는 개수가 찬 순간 한 번에 바꾸고 저장. 그 뒤는 모두 연출이라 언제 건너뛰어도 됨
import { h } from '../dom.js';
import { T } from '../text.js';
import { won, button, pickLine, fill, openSheet, toast } from '../parts.js';
import { customer, greet, sellGoods, goodOf, goodsOpen } from '../rules/shop.js';
import { suspicionStage } from '../rules/day.js';
import { owed, nextBilling } from '../rules/debt.js';
import { customerArt, faceOf, backdropUrl } from '../scenery.js';
import { goodArt } from './morning.js';
import { options } from '../options.js';
import { play as sound } from '../sound.js';

const PILE = 7; // 더미로 보여 줄 봉투 수. 이보다 많으면 같은 높이
const TIMES = { greet: 650, thanks: 950, leave: 420 };
const still = () => options.calm || matchMedia('(prefers-reduced-motion: reduce)').matches;
const centerOf = (r) => [r.left + r.width / 2, r.top + r.height / 2];

/** from 자리에서 el의 자리로 날아옴 */
function flyFrom(el, from, ms = 230) {
  if (still()) return;
  const to = el.getBoundingClientRect();
  const [ax, ay] = centerOf(from);
  const [bx, by] = centerOf(to);
  const start = `translate(${ax - bx}px, ${ay - by}px) scale(${from.width / to.width})`;
  el.animate([{ transform: start }, { transform: 'none' }], { duration: ms, easing: 'cubic-bezier(.25, .8, .35, 1)' });
}

export function counterView(g, ui) {
  const { s, d } = g;
  const C = T.counter;
  let c = null; // 지금 손님
  let put = 0; // 손님 앞에 놓은 개수
  let leaving = false; // 거래가 끝나고 나가는 중
  let swallow = false; // 연출을 건너뛰려고 누른 것은 상품 집기로 치지 않음
  let timers = [];
  const later = (fn, ms) => timers.push(setTimeout(fn, ms));
  const stop = () => {
    timers.forEach(clearTimeout);
    timers = [];
  };

  // ── 가게 ──
  const url = backdropUrl(d, 'shop_day');
  const face = h('img', { class: 'guest', alt: '', draggable: 'false' });
  const queue = h('div', { class: 'queue', 'aria-hidden': 'true' });
  const cash = h('output', { class: 'till' });
  const words = h('p');
  const order = h('div', { class: 'say-order', 'aria-hidden': 'true' });
  const say = h('div', { class: 'say' }, words, order);
  const heard = h('p', { class: 'sr', 'aria-live': 'polite' }); // 화면 읽기: 말과 주문을 한 문장으로
  const mat = h('div', { class: 'mat' });
  const rack = h('div', { class: 'rack', role: 'group', 'aria-label': C.rack });
  const side = h('div', { class: 'ledge-side' });
  const left = s.settings.deadline - s.day;
  const bill = nextBilling(s.day, s.settings) - s.day;
  const wall = h('div', { class: 'wall' },
    h('div', { class: `calendar${left <= 7 ? ' is-close' : ''}` }, h('b', {}, T.hud.day(s.day)), h('span', {}, T.hud.dday(left))),
    h('div', { class: 'iou' }, h('b', {}, C.iou), h('span', {}, won(owed(s.debt))), h('span', { class: bill <= 1 ? 'is-close' : null }, T.hud.next(bill))),
    h('button', { type: 'button', class: 'rumor', onclick: rumor }, C.rumor(Math.round(s.reputation), T.suspicion[suspicionStage(s, d)])));
  const root = h('section', { class: 'shop', onpointerdown: hurry },
    h('div', { class: 'shop-in' },
      h('div', { class: 'scene-art' },
        h('div', { class: 'shop-bg', style: `background-image:url("${url}")` }), queue, h('div', { class: 'sign', hidden: true }, C.closed), face,
        h('div', { class: 'shop-bg is-front', style: `background-image:url("${url}")` }), cash),
      wall, say, heard,
      button(T.hud.menu, ui.menu, { cls: 'shop-menu' }),
      h('div', { class: 'ledge' }, rack, mat, side)));

  function rumor() {
    openSheet(C.rumorTitle, h('dl', { class: 'help' },
      h('dt', {}, `${T.hud.reputation} ${Math.round(s.reputation)} / 100`), h('dd', {}, C.reputationHelp),
      h('dt', {}, `${T.hud.suspicion} ${Math.round(s.suspicion)} / 100 · ${T.suspicion[suspicionStage(s, d)]}`), h('dd', {}, C.suspicionHelp)));
  }

  /** 금전등록기 숫자. from이 있으면 거기서부터 올라감 */
  function till(from = s.money) {
    const to = s.money;
    const begin = performance.now();
    const step = (now) => {
      const k = still() ? 1 : Math.min(1, (now - begin) / 450);
      cash.textContent = won(from + (to - from) * k);
      if (k < 1 && s.money === to && root.isConnected) requestAnimationFrame(step);
    };
    step(from === to ? Infinity : begin);
  }

  // ── 진열대 ──
  const piles = goodsOpen(g).map((p) => {
    const pile = h('span', { class: 'pile' });
    const count = h('span');
    const el = h('button', { type: 'button', class: 'stock' }, pile, h('span', { class: 'price-tag' }, h('b', {}, won(s.price[p.key])), count));
    const paint = () => {
      const n = (s.stock[p.key] ?? 0) - (!leaving && c?.good === p.key ? put : 0);
      const show = Math.min(PILE, n);
      while (pile.children.length > show) pile.lastChild.remove();
      while (pile.children.length < show) pile.append(goodArt(p));
      count.textContent = n ? C.have(p.name, n) : C.gone(p.name);
      el.setAttribute('aria-label', n ? C.take(p.name, won(s.price[p.key]), n) : C.gone(p.name));
      el.setAttribute('aria-disabled', String(!n));
    };
    grab(el, p, pile);
    rack.append(el);
    return { paint, pile };
  });
  const paintRack = () => piles.forEach((p) => p.paint());

  /** 누르면 하나, 끌면 손을 따라오다가 계산대 쪽에 놓으면 하나 */
  function grab(el, p, pile) {
    let from = null;
    let ghost = null;
    let dragged = false;
    const top = () => (pile.lastElementChild ?? pile).getBoundingClientRect();
    const drop = (e, ok) => {
      if (!from) return;
      from = null;
      if (!ghost) return;
      const at = ghost.getBoundingClientRect();
      ghost.remove();
      ghost = null;
      const zone = mat.getBoundingClientRect();
      const over = ok && (e.clientY < zone.top || (e.clientX > zone.left - 20 && e.clientX < zone.right + 20));
      if (over) place(p, at);
      else if (pile.lastElementChild) flyFrom(pile.lastElementChild, at);
    };
    el.addEventListener('pointerdown', (e) => {
      if (e.button || el.getAttribute('aria-disabled') === 'true' || leaving || swallow) return;
      from = [e.clientX, e.clientY];
      dragged = false;
      el.setPointerCapture(e.pointerId);
    });
    el.addEventListener('pointermove', (e) => {
      if (!from) return;
      const move = [e.clientX - from[0], e.clientY - from[1]];
      if (!ghost) {
        if (Math.hypot(...move) < 8) return;
        dragged = true;
        const r = top();
        ghost = goodArt(p);
        ghost.classList.add('is-held');
        ghost.style.cssText += `;--w:${r.width}px;left:${r.left}px;top:${r.top}px`;
        root.append(ghost);
      }
      ghost.style.transform = `translate(${move[0]}px, ${move[1]}px) rotate(-4deg)`;
    });
    el.addEventListener('pointerup', (e) => drop(e, true));
    el.addEventListener('pointercancel', (e) => drop(e, false));
    el.addEventListener('click', () => {
      if (dragged) return (dragged = false);
      if (swallow) return;
      if (leaving) return serve(); // 키보드로 건너뛰기
      if (el.getAttribute('aria-disabled') !== 'true') place(p, top());
    });
  }

  function speak(list, extra = {}) {
    const p = goodOf(d, c.good);
    const line = fill(pickLine(list, c.line), { good: p.name, n: C.count[c.n - 1] ?? C.many(c.n), first: c.first && goodOf(d, c.first).name, ...extra });
    words.textContent = line;
    return line;
  }

  /** 상품 하나를 손님 앞에. 주문과 다르면 제자리로 */
  function place(p, from) {
    if (!c || leaving) return;
    const voice = C.voices[faceOf(c.look)];
    if (p.key !== c.good) {
      sound('tap');
      heard.textContent = speak(voice.wrong);
      const back = goodArt(p);
      back.classList.add('is-put');
      mat.append(back);
      const to = back.getBoundingClientRect();
      const [ax, ay] = centerOf(from);
      const [bx, by] = centerOf(to);
      const home = `translate(${ax - bx}px, ${ay - by}px)`;
      if (still()) back.remove();
      else back.animate([{ transform: home }, { transform: 'translate(0, 0)', offset: 0.45 }, { transform: 'translate(0, 0)', offset: 0.6 }, { transform: home }], { duration: 520, easing: 'ease-out' }).onfinish = () => back.remove();
      return;
    }
    put++;
    const item = goodArt(p);
    item.classList.add('is-put');
    item.style.setProperty('--i', put - 1 - (c.n - 1) / 2);
    mat.append(item);
    flyFrom(item, from);
    sound('flip');
    order.children[put - 1]?.classList.add('is-done');
    if (put >= c.n) finish(voice);
    else {
      heard.textContent = C.placed(put, c.n);
      paintRack();
    }
  }

  function finish(voice) {
    const before = s.money;
    sellGoods(g, c);
    s.at++;
    leaving = true;
    ui.commit();
    const paid = s.money - before;
    const line = speak(c.n >= d.balance.customers.most ? voice.many : c.n === 1 ? voice.one : voice.got);
    heard.textContent = `${line} ${C.paid(won(paid))}`;
    order.replaceChildren();
    mat.append(h('span', { class: 'cash' }, `+${won(paid)}`));
    paintRack();
    paintQueue();
    sound('coin');
    till(before);
    later(() => {
      speak(voice.out);
      mat.replaceChildren();
      root.classList.add('is-leaving');
      later(serve, TIMES.leave + 260);
    }, TIMES.thanks);
  }

  /** 나가는 연출 중에 아무 데나 누르면 바로 다음 손님 */
  function hurry(e) {
    swallow = false;
    if (!leaving || e.target.closest('.shop-menu, .rumor, .skip')) return;
    swallow = true;
    addEventListener('pointerup', () => setTimeout(() => (swallow = false)), { once: true });
    serve();
  }

  function paintQueue() {
    const n = Math.max(0, s.customers.length - s.at - (leaving ? 0 : 1));
    queue.replaceChildren(...Array.from({ length: Math.min(6, n) }, () => h('i')));
    side.replaceChildren(h('span', {}, n ? C.waiting(n) : C.last), button(C.skip, skip, { cls: 'skip' }));
  }

  /** 다음 손님을 맞음 */
  function serve() {
    stop();
    leaving = false;
    put = 0;
    mat.replaceChildren();
    order.replaceChildren();
    root.classList.remove('is-leaving');
    c = greet(s);
    if (!c) return close();
    if (c.kind !== 'buy') return ui.go();
    c.n = Math.min(c.n, s.stock[c.good]);
    const n = faceOf(c.look);
    const voice = C.voices[n];
    face.src = customerArt(d, c.look);
    face.className = `guest is-${n}`;
    if (!still()) face.animate([{ transform: 'translate(-50%, 6%) scale(.7)', opacity: 0 }, { transform: 'translate(-50%, 0)', opacity: 1 }], { duration: 340, easing: 'ease-out' });
    sound('door');
    order.replaceChildren(...Array.from({ length: c.n }, () => goodArt(goodOf(d, c.good))));
    const ask = () => speak(c.first ? voice.swap : voice.order);
    heard.textContent = ask();
    speak(voice.in);
    later(ask, TIMES.greet);
    till();
    paintRack();
    paintQueue();
    const next = s.customers[s.at + 1];
    if (next?.kind === 'buy') new Image().src = customerArt(d, next.look);
  }

  /** 사러 온 손님은 한꺼번에. 고를 일이 있는 손님 앞에서 멈춤 */
  function skip() {
    stop();
    const before = s.money;
    let n = 0;
    while (customer(s)?.kind === 'buy') {
      n += sellGoods(g, customer(s));
      s.at++;
    }
    ui.commit();
    if (n) sound('coin');
    const more = customer(s);
    serve();
    if (n && more) toast(C.sum(n, won(s.money - before)));
  }

  function close() {
    const sold = s.books.filter((b) => b.kind === 'packs').reduce((n, b) => n + b.amount, 0);
    const notes = [s.soldOut ? (sold ? C.soldOut : C.empty) : C.done, s.passed > 1 && C.passed].filter(Boolean);
    root.classList.add('is-closed');
    root.querySelector('.sign').hidden = false;
    face.remove();
    say.remove();
    queue.replaceChildren();
    till();
    paintRack();
    rack.inert = true;
    heard.textContent = notes.join(' ');
    mat.replaceWith(h('div', { class: 'receipt' }, notes.map((x) => h('p', {}, x)), h('p', { class: 'receipt-sum' }, h('span', {}, C.total), h('b', {}, won(sold)))));
    side.replaceChildren(button(C.close, ui.next, { cls: 'to-evening' }));
  }

  serve();
  return [root, stop];
}
