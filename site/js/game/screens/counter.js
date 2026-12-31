// 낮의 가게: 가운데 손님, 왼쪽에 상품 목록, 오른쪽에 손님의 말과 제안
//   돈과 재고는 거래가 끝난 순간 한 번에 바꾸고 저장. 그 뒤는 모두 연출이라 언제 건너뛰어도 됨
import { h } from '../dom.js';
import { T } from '../text.js';
import { won, button, pickLine, fill, openSheet, toast, itemCard, openCard, finishName, finishParts } from '../parts.js';
import { customer, greet, sellGoods, buyOffer, collectBid, sellCard, goodOf, goodsOpen } from '../rules/shop.js';
import { acceptFoil, quote } from '../rules/foil.js';
import { valueOf, cardOf } from '../rules/value.js';
import { repute, nightSlots } from '../rules/state.js';
import { suspicionStage } from '../rules/day.js';
import { owed, nextBilling } from '../rules/debt.js';
import { customerArt, characterArt, faceOf, backdropUrl } from '../scenery.js';
import { goodArt } from './morning.js';
import { terms, steps, wanted } from './order.js';
import { options } from '../options.js';
import { play as sound } from '../sound.js';

const TIMES = { greet: 650, thanks: 950, leave: 420 };
const still = () => options.calm || matchMedia('(prefers-reduced-motion: reduce)').matches;
const centerOf = (r) => [r.left + r.width / 2, r.top + r.height / 2];
let openType = null; // 펼쳐 둔 상품 종류. 손님이 바뀌어도 그대로

export function counterView(g, ui) {
  const { s, d } = g;
  const C = T.counter;
  let c = null; // 지금 손님
  let put = 0; // 건넨 개수
  let leaving = false; // 거래가 끝나고 나가는 중
  let swallow = false; // 연출을 건너뛰려고 누른 것은 상품 집기로 치지 않음
  let timers = [];
  const later = (fn, ms) => timers.push(setTimeout(fn, ms));
  const stop = () => {
    timers.forEach(clearTimeout);
    timers = [];
  };

  // ── 가게와 손님 ──
  const face = h('img', { class: 'guest', alt: '', draggable: 'false' });
  const queue = h('div', { class: 'queue', 'aria-hidden': 'true' });
  const sign = h('div', { class: 'sign', hidden: true }, C.closed);

  // ── 왼쪽: 날짜, 빚, 돈, 소문, 상품 ──
  const left = s.settings.deadline - s.day;
  const bill = nextBilling(s.day, s.settings) - s.day;
  const cash = h('output', {});
  const till = h('div', { class: 'till' }, cash);
  const rumor = h('button', { type: 'button', class: 'rumor', onclick: showRumor });
  const list = h('div', { class: 'goods', role: 'group' });
  const icons = h('div', { class: 'types' });
  const side = h('div', { class: 'left' },
    h('div', { class: 'wall' },
      h('div', { class: `calendar${left <= 7 ? ' is-close' : ''}` }, h('b', {}, T.hud.day(s.day)), h('span', {}, T.hud.dday(left))),
      h('div', { class: 'iou' }, h('b', {}, C.iou), h('span', {}, won(owed(s.debt))), h('span', { class: bill <= 1 ? 'is-close' : null }, T.hud.next(bill)))),
    till, rumor, h('div', { class: 'shelf' }, icons, list));

  // ── 오른쪽: 말, 용건, 할 일 ──
  const words = h('p');
  const order = h('div', { class: 'say-order', 'aria-hidden': 'true' });
  const say = h('div', { class: 'say' }, words, order);
  const matter = h('div', { class: 'matter' });
  const acts = h('div', { class: 'acts' });
  const outside = h('span', { class: 'outside' });
  const heard = h('p', { class: 'sr', 'aria-live': 'polite' }); // 화면 읽기: 말과 주문을 한 문장으로
  const talk = h('div', { class: 'right' }, say, matter, acts);

  const root = h('section', { class: 'shop', onpointerdown: hurry },
    h('div', { class: 'shop-in' },
      h('div', { class: 'scene-art', style: `background-image:url("${backdropUrl(d, 'shop_day')}")` }, queue, sign),
      face, side, talk, heard,
      h('div', { class: 'corner' }, button(T.hud.menu, ui.menu, { cls: 'shop-menu' }), outside)));

  function showRumor() {
    openSheet(C.rumorTitle, h('dl', { class: 'help' },
      h('dt', {}, `${T.hud.reputation} ${Math.round(s.reputation)} / 100`), h('dd', {}, C.reputationHelp),
      h('dt', {}, `${T.hud.suspicion} ${Math.round(s.suspicion)} / 100 · ${T.suspicion[suspicionStage(s, d)]}`), h('dd', {}, C.suspicionHelp)));
  }

  /** 돈과 소문. from이 있으면 숫자가 거기서부터 움직임 */
  function paintMoney(from = s.money) {
    rumor.textContent = C.rumor(Math.round(s.reputation), T.suspicion[suspicionStage(s, d)]);
    const to = s.money;
    const begin = performance.now();
    const step = (now) => {
      const k = still() || from === to ? 1 : Math.min(1, Math.max(0, (now - begin) / 450));
      cash.textContent = won(from + (to - from) * k);
      if (k < 1 && s.money === to && root.isConnected) requestAnimationFrame(step);
    };
    step(begin);
  }

  /** el을 화면 위에 띄워 두 자리 사이를 옮긴 뒤 치움. stops: [x, y, 크기, 투명도] */
  function fly(el, stops, ms, cls = '') {
    if (still()) return;
    if (cls) el.classList.add(cls);
    el.classList.add('is-flying');
    root.append(el);
    const [ox, oy] = centerOf(el.getBoundingClientRect());
    el.animate(stops.map(([x, y, k = 1, opacity = 1]) => ({ transform: `translate(${x - ox}px, ${y - oy}px) scale(${k})`, opacity })), { duration: ms, easing: 'cubic-bezier(.3, .7, .35, 1)' }).onfinish = () => el.remove();
  }
  const chest = () => {
    const r = face.getBoundingClientRect();
    return [r.left + r.width / 2, r.top + r.height * 0.6];
  };
  /** 오간 돈: 받으면 손님 쪽에서 등록기로, 내면 반대로 */
  function flyMoney(amount) {
    const at = centerOf(till.getBoundingClientRect());
    const guest = centerOf(say.getBoundingClientRect());
    const way = amount > 0 ? [guest, at] : [at, guest];
    fly(h('span', { class: 'cash' }, `${amount > 0 ? '+' : '−'}${won(Math.abs(amount))}`), [way[0], [...way[0], 1.1], [...way[1], 0.8, 0.6]], 620);
  }

  // ── 상품: 종류 아이콘 → 목록 → 손님에게 ──
  const open = goodsOpen(g);
  const stock = (p) => (s.stock[p.key] ?? 0) - (!leaving && c?.good === p.key ? put : 0);
  const rows = open.map((p) => {
    const art = goodArt(p);
    const count = h('span');
    const el = h('button', { type: 'button', class: 'stock' }, art, h('span', { class: 'stock-text' }, h('b', {}, p.name), h('span', { class: 'price-tag' }, won(s.price[p.key])), count));
    grab(el, p, art);
    return { p, el, paint() {
      const n = stock(p);
      count.textContent = n ? C.have(n) : C.gone;
      el.setAttribute('aria-label', n ? C.take(p.name, won(s.price[p.key]), n) : `${p.name} ${C.gone}`);
      el.setAttribute('aria-disabled', String(!n));
    } };
  });
  const types = [...new Set(open.map((p) => p.type))].map((key) => {
    const goods = open.filter((p) => p.type === key);
    const name = d.balance.goodTypes[key] ?? goods[0].name;
    const el = h('button', { type: 'button', class: 'type', onclick: () => {
      openType = openType === key ? null : key;
      sound('tap');
      paintTypes();
    } }, h('span', { class: 'fan', 'data-n': Math.min(2, goods.length) }, goods.slice(0, 2).reverse().map(goodArt)), h('b', {}, name));
    icons.append(el);
    return { key, name, el };
  });
  if (!types.some((t) => t.key === openType)) openType = null;
  function paintTypes() {
    for (const t of types) {
      t.el.setAttribute('aria-expanded', String(t.key === openType));
      // 찾는 상품이 접혀 있으면 어느 아이콘을 열지 알려 줌
      t.el.classList.toggle('is-needed', !leaving && c?.kind === 'buy' && t.key !== openType && goodOf(d, c.good).type === t.key);
    }
    const now = types.find((t) => t.key === openType);
    list.hidden = !now;
    if (!now) return;
    const shown = rows.filter((r) => r.p.type === now.key).map((r) => r.el);
    list.setAttribute('aria-label', now.name);
    if (shown.length !== list.children.length || shown.some((el, i) => el !== list.children[i])) list.replaceChildren(...shown);
  }
  function paintGoods() {
    rows.forEach((r) => r.paint());
    paintTypes();
  }

  /** 옆으로 끌면 손을 따라오고, 손님에게 놓으면 건네짐. 누르기만 해도 건네짐 (위아래로 밀면 목록이 스크롤됨) */
  function grab(el, p, art) {
    let from = null;
    let ghost = null;
    let dragged = false;
    const drop = (e, ok) => {
      if (!from) return;
      from = null;
      root.classList.remove('is-offering');
      if (!ghost) return;
      const at = centerOf(ghost.getBoundingClientRect());
      ghost.remove();
      ghost = null;
      const zone = face.getBoundingClientRect();
      if (ok && c?.kind === 'buy' && e.clientX > zone.left - 12 && e.clientX < zone.right + 24) give(p, at);
      else fly(goodArt(p), [at, centerOf(art.getBoundingClientRect())], 200, 'is-held');
    };
    el.addEventListener('pointerdown', (e) => {
      dragged = false;
      if (e.button || el.getAttribute('aria-disabled') === 'true' || leaving || swallow) return;
      from = [e.clientX, e.clientY];
      el.setPointerCapture(e.pointerId);
    });
    el.addEventListener('pointermove', (e) => {
      if (!from) return;
      if (!ghost) {
        if (Math.hypot(e.clientX - from[0], e.clientY - from[1]) < 8) return;
        dragged = true;
        ghost = goodArt(p);
        ghost.classList.add('is-held', 'is-flying');
        root.append(ghost);
        root.classList.add('is-offering');
      }
      const r = root.getBoundingClientRect();
      ghost.style.transform = `translate(${e.clientX - r.left}px, ${e.clientY - r.top}px) translate(-50%, -50%) rotate(-5deg)`;
    });
    el.addEventListener('pointerup', (e) => drop(e, true));
    el.addEventListener('pointercancel', (e) => drop(e, false));
    el.addEventListener('click', () => {
      if (dragged) return (dragged = false);
      if (swallow) return;
      if (leaving) return serve(); // 키보드로 건너뛰기
      if (el.getAttribute('aria-disabled') !== 'true') give(p, centerOf(art.getBoundingClientRect()));
    });
  }

  function speak(lines, extra = {}) {
    words.textContent = fill(pickLine(lines, c.line), extra);
    return words.textContent;
  }
  const whole = (text) => text?.replaceAll(' ', '\u00a0'); // '세 개'가 두 줄로 갈라지지 않게
  const names = () => ({ good: whole(goodOf(d, c.good).name), n: whole(C.count[c.n - 1] ?? C.many(c.n)), first: whole(c.first && goodOf(d, c.first).name) });

  /** 상품 하나를 손님에게. 주문과 다르면 제자리로 돌아옴 */
  function give(p, from) {
    if (c?.kind !== 'buy' || leaving) return;
    const voice = C.voices[faceOf(c.look)];
    if (p.key !== c.good) {
      sound('tap');
      heard.textContent = speak(voice.wrong, names());
      fly(goodArt(p), [from, chest(), chest(), from], 560, 'is-held');
      return;
    }
    fly(goodArt(p), [from, chest(), [...chest(), 0.7, 0]], 330, 'is-held');
    order.children[put]?.classList.add('is-done');
    put++;
    sound('flip');
    if (put < c.n) {
      heard.textContent = C.placed(put, c.n);
      return paintGoods();
    }
    const n = c.n;
    settle(() => sellGoods(g, c), n >= d.balance.customers.most ? voice.many : n === 1 ? voice.one : voice.got, voice.out);
  }

  /** 거래를 끝냄: 규칙을 한 번 적용하고 저장한 뒤 인사하고 내보냄 */
  function settle(rule, lines, bye = null, name = 'coin') {
    if (leaving) return;
    const before = s.money;
    rule();
    s.at++;
    leaving = true;
    ui.commit();
    const paid = s.money - before;
    heard.textContent = `${speak(lines)} ${paid ? (paid > 0 ? C.paid : C.spent)(won(Math.abs(paid))) : ''}`;
    acts.replaceChildren();
    sound(name);
    if (paid) flyMoney(paid);
    paintMoney(before);
    paintGoods();
    paintQueue();
    later(() => {
      if (bye) speak(bye);
      root.classList.add('is-leaving');
      later(serve, TIMES.leave + (bye ? 260 : 0));
    }, TIMES.thanks);
  }

  /** 나가는 연출 중에 아무 데나 누르면 바로 다음 손님 */
  function hurry(e) {
    swallow = false;
    if (!leaving || e.target.closest('.shop-menu, .rumor, .skip, .type')) return;
    swallow = true;
    addEventListener('pointerup', () => setTimeout(() => (swallow = false)), { once: true });
    serve();
  }

  function paintQueue() {
    const n = Math.max(0, s.customers.length - s.at - (leaving ? 0 : 1));
    queue.replaceChildren(...Array.from({ length: Math.min(6, n) }, () => h('i')));
    outside.textContent = n ? C.waiting(n) : C.last;
  }

  // ── 고를 일이 있는 손님: [말, 용건, 할 일] ──
  function cardSlip(item, note) {
    return h('button', { type: 'button', class: 'card-slip', onclick: () => openCard(g, item) }, itemCard(d, item).el,
      h('span', {}, h('b', {}, cardOf(d, item.card).name), h('span', {}, finishName(d, item.finish)), h('span', {}, C.market(won(valueOf(s, d, item)))), note));
  }
  const choices = {
    offer() {
      const poor = s.money < c.ask;
      return [fill(pickLine(C.offer, c.line), { ask: won(c.ask) }), cardSlip(c.item, poor && h('em', {}, C.poor)), [
        button(C.offerNo, () => settle(() => {}, C.offerNoBye, null, 'tap')),
        button(C.offerYes(won(c.ask)), () => settle(() => buyOffer(g, c), C.offerYesBye), { main: true, disabled: poor })]];
    },
    collect() {
      const bid = collectBid(g, c);
      return [fill(pickLine(C.collect, c.line), { pay: won(bid.pay) }), cardSlip(bid.item, h('strong', {}, C.pays(won(bid.pay)))), [
        button(C.collectNo, () => settle(() => {}, C.collectNoBye, null, 'tap')),
        button(C.collectYes, () => settle(() => sellCard(g, bid.item.uid, bid.pay), C.collectYesBye), { main: true })]];
    },
    foil() {
      const q = quote(g, c.card, c.to);
      const full = s.jobs.length >= nightSlots(g) * 3;
      const job = { card: c.card, to: c.to, fee: c.fee, penalty: q.penalty, days: C.days(c.days) };
      return [pickLine(c.undercover ? C.spy : C.foil, c.line), h('div', { class: 'memo' },
        h('p', { class: 'memo-look' }, c.undercover ? C.spyLook : C.plainLook),
        h('p', {}, h('b', {}, cardOf(d, c.card).name), ` → ${finishParts(d, c.to).join(', ')}`),
        h('div', { class: 'memo-body' }, wanted(g, job), terms(job, q)), steps(q), full && h('em', {}, C.full)), [
        button(C.foilNo, () => settle(() => repute(g, c.undercover ? 0 : d.balance.reputation.refuse), c.undercover ? C.spyBye : C.foilNoBye, null, 'tap')),
        button(C.foilYes, takeJob, { main: true, disabled: full })]];
    },
  };
  function takeJob() {
    if (leaving) return;
    if (!c.undercover) return settle(() => acceptFoil(g, c), C.foilYesBye);
    acceptFoil(g, c);
    s.at++;
    leaving = true;
    ui.commit();
    acts.replaceChildren();
    paintMoney();
    sound('fail');
    openSheet(T.suspicion[2], h('p', {}, C.caught), { onClose: serve });
  }

  /** 다음 손님을 맞음 */
  function serve() {
    stop();
    leaving = false;
    put = 0;
    order.replaceChildren();
    matter.replaceChildren();
    acts.replaceChildren();
    root.classList.remove('is-leaving');
    c = greet(s);
    if (c?.kind === 'collect' && !collectBid(g, c)) { // 찾던 카드를 오늘 이미 팔았음
      s.at++;
      return serve();
    }
    paintMoney();
    if (!c) return close();
    const n = faceOf(c.look);
    if (c.kind === 'foil') enter(c.undercover ? 'customer_spy' : 'client', customerArt(d, c.look, { spy: c.undercover, hidden: !c.undercover }));
    else enter(`customer_${n}`, customerArt(d, c.look));
    sound('door');
    if (c.kind === 'buy') {
      c.n = Math.min(c.n, s.stock[c.good]);
      const voice = C.voices[n];
      order.replaceChildren(...Array.from({ length: c.n }, () => goodArt(goodOf(d, c.good))));
      const ask = () => speak(c.first ? voice.swap : voice.order, names());
      heard.textContent = ask();
      speak(voice.in);
      later(ask, TIMES.greet);
      acts.replaceChildren(button(C.skip, skip, { cls: 'skip' }));
    } else {
      const [line, body, buttons] = choices[c.kind]();
      words.textContent = heard.textContent = line;
      matter.replaceChildren(body);
      matter.scrollTop = 0;
      acts.replaceChildren(...buttons);
    }
    paintGoods();
    paintQueue();
    const next = s.customers[s.at + 1];
    if (next && next.kind !== 'foil') new Image().src = customerArt(d, next.look);
  }
  function enter(id, src) {
    face.src = src;
    face.className = `guest is-${id}`;
    if (!still()) face.animate([{ transform: 'translateX(-50%) scale(.86)', opacity: 0 }, { transform: 'translateX(-50%)', opacity: 1 }], { duration: 300, easing: 'ease-out' });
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
    serve();
    if (n && c) toast(C.sum(n, won(s.money - before)));
  }

  /** 하루 끝: 영수증과 팻말 */
  function close() {
    const sold = s.books.filter((b) => b.kind === 'packs').reduce((n, b) => n + b.amount, 0);
    const notes = [s.soldOut ? (sold ? C.soldOut : C.empty) : C.done, s.passed > 1 && C.passed].filter(Boolean);
    sign.hidden = false;
    face.remove();
    say.remove();
    outside.remove();
    queue.replaceChildren();
    paintGoods();
    side.querySelector('.shelf').inert = true;
    heard.textContent = notes.join(' ');
    matter.replaceChildren(h('div', { class: 'receipt' }, notes.map((x) => h('p', {}, x)), h('p', { class: 'receipt-sum' }, h('span', {}, C.total), h('b', {}, won(sold)))));
    acts.replaceChildren(button(C.close, ui.next, { main: true }));
  }

  /** 문을 열자마자 들이닥친 수색 */
  function raid() {
    const r = s.raid;
    const R = C.raid;
    enter('inspector', characterArt(d, 'inspector', 'normal'));
    words.textContent = R.say;
    heard.textContent = `${R.title}. ${R.text(r.taken.length, won(r.fine))}`;
    matter.replaceChildren(h('div', { class: 'memo is-official' }, h('b', {}, R.title), h('p', {}, R.text(r.taken.length, won(r.fine))),
      r.taken.length ? h('p', {}, r.taken.map((x) => cardOf(d, x).name).join(', ')) : null, r.jobs ? h('p', {}, R.jobs) : null));
    acts.replaceChildren(button(R.ok, () => {
      s.raid = null;
      ui.commit();
      serve();
    }, { main: true }));
    paintMoney();
    paintGoods();
    outside.textContent = '';
  }

  if (s.raid) raid();
  else serve();
  return [root, stop];
}
