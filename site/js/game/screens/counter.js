// 낮 장사: 손님은 큰 인물 카드, 나는 상품 카드나 선택지 카드를 냄
//   왼쪽은 정보판, 오른쪽 위는 대사판(말, 조건, 원하는 상품), 오른쪽 아래는 내가 낼 카드
//   돈과 재고는 거래가 끝난 순간 한 번에 바꾸고 저장. 그 뒤는 모두 연출이라 언제 건너뛰어도 됨
import { h } from '../dom.js';
import { T } from '../text.js';
import { won, button, pickLine, fill, openSheet, toast, itemCard, openCard, finishName, finishParts } from '../parts.js';
import { normalizeFinish } from '../finish.js';
import { customer, greet, sellGoods, buyOffer, collectBid, sellCard, goodOf, goodsOpen } from '../rules/shop.js';
import { acceptFoil, quote } from '../rules/foil.js';
import { valueOf, cardOf } from '../rules/value.js';
import { repute, nightSlots } from '../rules/state.js';
import { suspicionStage } from '../rules/day.js';
import { owed, nextBilling } from '../rules/debt.js';
import { characterArt, choiceArt, customerId, personName, faceOf, backdrop } from '../scenery.js';
import { goodArt } from './morning.js';
import { playCard, still, centerOf } from './playCard.js';
import { terms, stepCounts } from './order.js';
import { play as sound } from '../sound.js';

const TIMES = { greet: 650, thanks: 950, leave: 380 };
// 펼쳐 둔 상품 종류와 넘긴 위치. 손님이 바뀌어도 그대로
let openType = null;
let scrolled = 0;

export function counterView(g, ui) {
  const { s, d } = g;
  const C = T.counter;
  let c = null; // 지금 손님
  let put = 0; // 건넨 개수
  let leaving = false; // 거래가 끝나고 나가는 중
  let swallow = false; // 연출을 건너뛰려고 누른 것은 상품 집기로 치지 않음
  let keys = false; // 키보드로 하는 중이면 다음 손님의 첫 카드로 초점을 옮김
  let timers = [];
  const later = (fn, ms) => timers.push(setTimeout(fn, ms));
  const stop = () => {
    timers.forEach(clearTimeout);
    timers = [];
  };

  // ── 인물 카드 ──
  const face = h('img', { alt: '', draggable: 'false' });
  const nameTag = h('b');
  const person = h('div', { class: 'person' }, face, nameTag);
  let who = ''; // 지금 인물의 id

  // ── 왼쪽: 정보판 ──
  const left = s.settings.deadline - s.day;
  const bill = nextBilling(s.day, s.settings) - s.day;
  const cash = h('output', {});
  const suspicion = h('span');
  const reputation = h('span');
  const outside = h('p', { class: 'outside' });
  const skipper = button(C.skip, skip);
  const info = h('section', { class: 'board info' },
    h('p', { class: 'info-day' }, h('b', {}, T.hud.day(s.day)), h('span', { class: left <= 7 ? 'is-close' : null }, T.hud.dday(left))),
    h('p', { class: 'info-row is-money' }, h('span', {}, C.money), cash),
    h('p', { class: 'info-row' }, h('span', {}, C.debt), h('b', {}, won(owed(s.debt)))),
    h('p', { class: `info-next${bill <= 1 ? ' is-close' : ''}` }, T.hud.next(bill)),
    h('button', { type: 'button', class: 'rumor', onclick: showRumor }, h('span', { class: 'info-row' }, h('span', {}, T.hud.suspicion), suspicion), h('span', { class: 'info-row' }, h('span', {}, T.hud.reputation), reputation)),
    outside, h('div', { class: 'info-acts' }, button(T.hud.menu, ui.menu), skipper));

  // ── 오른쪽: 대사판과 내가 낼 카드 ──
  const words = h('p', { class: 'words' });
  const order = h('div', { class: 'slots', 'aria-hidden': 'true' });
  const matter = h('div', { class: 'matter' });
  const board = h('section', { class: 'board talk' }, words, order, matter);
  const icons = h('div', { class: 'types' });
  const list = h('div', { class: 'goods', role: 'group' });
  const hand = h('div', { class: 'my-cards' });
  const heard = h('p', { class: 'sr', 'aria-live': 'polite' }); // 화면 읽기: 말과 주문을 한 문장으로

  const root = h('section', { class: 'shop', onpointerdown: hurry }, backdrop(d, 'shop_day'),
    h('div', { class: 'shop-in' }, info, h('div', { class: 'seat' }, person), h('div', { class: 'right' }, board, hand), heard));

  function showRumor() {
    openSheet(C.rumorTitle, h('dl', { class: 'help' },
      h('dt', {}, `${T.hud.reputation} ${Math.round(s.reputation)} / 100`), h('dd', {}, C.reputationHelp),
      h('dt', {}, `${T.hud.suspicion} ${Math.round(s.suspicion)} / 100 · ${T.suspicion[suspicionStage(s, d)]}`), h('dd', {}, C.suspicionHelp)));
  }

  /** 돈과 소문. from이 있으면 숫자가 거기서부터 움직임 */
  function paintMoney(from = s.money) {
    suspicion.textContent = T.suspicion[suspicionStage(s, d)];
    reputation.textContent = Math.round(s.reputation);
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
  function fly(el, stops, ms) {
    if (still()) return;
    el.classList.add('is-flying');
    root.append(el);
    el.animate(stops.map(([x, y, k = 1, opacity = 1]) => ({ transform: `translate(${x}px, ${y}px) translate(-50%, -50%) scale(${k})`, opacity })), { duration: ms, easing: 'cubic-bezier(.3, .7, .35, 1)' }).onfinish = () => el.remove();
  }
  const move = (frames, ms, easing = 'ease-out') => still() || person.animate(frames, { duration: ms, easing });
  const nod = () => move([{ transform: 'none' }, { transform: 'translateY(1.6%) rotate(.7deg)' }, { transform: 'none' }], 260, 'ease-in-out');
  /** 표정이 바뀌면 카드를 뒤집고, 그 표정의 그림이 없으면 끄덕이기만 */
  function react(mood) {
    const src = characterArt(d, who, mood);
    if (!mood || src === characterArt(d, who, 'normal')) return nod();
    if (still()) return (face.src = src);
    move([{ transform: 'scaleX(1)' }, { transform: 'scaleX(0)' }, { transform: 'scaleX(1)' }], 320, 'ease-in-out');
    later(() => (face.src = src), 160);
  }

  // ── 상품: 종류 아이콘 → 목록 → 손님에게 ──
  const open = goodsOpen(g);
  const stock = (p) => (s.stock[p.key] ?? 0) - (!leaving && c?.good === p.key ? put : 0);
  const ready = () => !leaving && !swallow;
  const rows = open.map((p) => {
    const count = h('span', { class: 'play-count' });
    const el = playCard({ art: goodArt(p), title: p.name, lines: [h('strong', { class: 'play-line' }, won(s.price[p.key])), count], cls: 'is-good', ready, play: (from) => ready() ? give(p, from, el) : swallow || serve() });
    return { p, el, paint() {
      const n = stock(p);
      el.hidden = n <= 0; // 재고가 있는 상품만
      count.textContent = C.have(n);
      el.setAttribute('aria-label', C.take(p.name, won(s.price[p.key]), n));
    } };
  });
  const none = h('p', { class: 'goods-none' }, C.gone);
  const types = [...new Set(open.map((p) => p.type))].map((key) => {
    const goods = open.filter((p) => p.type === key);
    const name = d.balance.goodTypes[key] ?? goods[0].name;
    const el = h('button', { type: 'button', class: 'type', onclick: () => {
      openType = openType === key ? null : key;
      scrolled = 0;
      sound('tap');
      paintTypes();
    } }, h('span', { class: 'fan', 'data-n': Math.min(2, goods.length) }, goods.slice(0, 2).reverse().map(goodArt)), h('b', {}, name));
    icons.append(el);
    return { key, name, el };
  });
  list.addEventListener('scroll', () => list.offsetWidth && (scrolled = list.scrollLeft), { passive: true });
  list.addEventListener('wheel', (e) => {
    if (!e.deltaY || list.scrollWidth <= list.clientWidth) return;
    e.preventDefault();
    list.scrollLeft += e.deltaY;
  }, { passive: false });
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
    const mine = rows.filter((r) => r.p.type === now.key);
    const shown = [...mine.map((r) => r.el), none];
    none.hidden = mine.some((r) => !r.el.hidden);
    list.setAttribute('aria-label', now.name);
    const at = scrolled;
    if (shown.length !== list.children.length || shown.some((el, i) => el !== list.children[i])) list.replaceChildren(...shown);
    list.scrollLeft = at;
  }
  function paintGoods() {
    rows.forEach((r) => r.paint());
    paintTypes();
  }

  function speak(lines, extra = {}) {
    words.textContent = fill(pickLine(lines, c.line), extra);
    return words.textContent;
  }
  const whole = (text) => text?.replaceAll(' ', '\u00a0'); // '세 개'가 두 줄로 갈라지지 않게
  const names = () => ({ good: whole(goodOf(d, c.good).name), n: whole(C.count[c.n - 1] ?? C.many(c.n)), first: whole(c.first && goodOf(d, c.first).name) });

  const ask = () => speak(C.voices[faceOf(c.look)][c.first ? 'swap' : 'order'], names());

  /** 상품 하나를 손님에게. 주문과 다르면 제자리로 돌아옴 */
  function give(p, from, el) {
    if (c?.kind !== 'buy' || leaving) return;
    const voice = C.voices[faceOf(c.look)];
    const copy = h('span', { class: 'fly-good' }, goodArt(p));
    if (p.key !== c.good) {
      sound('tap');
      heard.textContent = speak(voice.wrong, names());
      nod();
      fly(copy, [from, centerOf(person), centerOf(person), centerOf(el)], 560);
      return;
    }
    const slot = order.children[put];
    fly(copy, [from, centerOf(person), [...centerOf(slot), 0.6, 0.3]], 360);
    slot.classList.add('is-done');
    put++;
    sound('flip');
    if (put < c.n) {
      nod();
      ask(); // 다른 상품을 냈을 때의 말이 남아 있지 않게
      heard.textContent = C.placed(put, c.n);
      return paintGoods();
    }
    const n = c.n;
    settle(() => sellGoods(g, c), n >= d.balance.customers.most ? voice.many : n === 1 ? voice.one : voice.got, { bye: voice.out, mood: 'smile' });
  }

  /** 거래를 끝냄: 규칙을 한 번 적용하고 저장한 뒤 인사하고 내보냄 */
  function settle(rule, lines, { bye = null, name = 'coin', mood = null } = {}) {
    if (leaving) return;
    const before = s.money;
    rule();
    s.at++;
    leaving = true;
    ui.commit();
    const paid = s.money - before;
    heard.textContent = `${speak(lines)} ${paid ? (paid > 0 ? C.paid : C.spent)(won(Math.abs(paid))) : ''}`;
    clearHand();
    sound(name);
    react(mood);
    paintMoney(before);
    paintGoods();
    paintQueue();
    later(() => {
      if (bye) speak(bye);
      later(() => root.classList.add('is-leaving'), bye ? 260 : 0);
      later(serve, TIMES.leave + (bye ? 260 : 0));
    }, TIMES.thanks);
  }

  /** 나가는 연출 중에 아무 데나 누르면 바로 다음 손님 */
  function hurry(e) {
    swallow = false;
    if (!leaving || e.target.closest('.info button, .type')) return;
    swallow = true;
    addEventListener('pointerup', () => setTimeout(() => (swallow = false)), { once: true });
    serve();
  }

  function paintQueue() {
    const n = Math.max(0, s.customers.length - s.at - (leaving ? 0 : 1));
    outside.textContent = n ? C.waiting(n) : C.last;
  }

  // ── 고를 일이 있는 손님: [말, 조건, 내려놓을 카드와 낼 카드] ──
  const market = (item, note) => h('div', {}, h('p', {}, h('b', {}, cardOf(d, item.card).name), ` · ${finishName(d, item.finish)}`), h('p', {}, C.market(won(valueOf(s, d, item)))), note);
  /** 손님이 내려놓은 카드. 누르면 zoom을 크게 봄 */
  const deposit = (item, zoom = item) => h('button', { type: 'button', class: 'deposit', 'aria-label': `${C.deposit}: ${cardOf(d, item.card).name}`, onclick: () => openCard(g, zoom) }, itemCard(d, item).el);
  const choice = (kind, title, run, { why = null } = {}) => playCard({
    art: h('img', { src: choiceArt(d, kind), alt: '', draggable: 'false' }), title, cls: 'is-choice', disabled: !!why, lines: why ? [h('span', { class: 'play-line' }, why)] : [],
    ready, play: (from) => {
      if (!ready()) return swallow || serve();
      const { width } = hand.lastChild.getBoundingClientRect();
      const copy = h('span', { class: 'play-card is-choice', style: `width:${width}px` }, h('span', { class: 'play-art' }, h('img', { src: choiceArt(d, kind), alt: '' })), h('b', {}, title));
      fly(copy, [from, centerOf(person), [...centerOf(person), 0.7, 0]], 380);
      run();
    },
  });
  const choices = {
    offer() {
      const poor = s.money < c.ask;
      return [fill(pickLine(C.offer, c.line), { ask: won(c.ask) }), market(c.item, poor && h('em', {}, C.poor)), [
        button(C.offerNo, () => settle(() => {}, C.offerNoBye, { name: 'tap' })),
        button(C.offerYes(won(c.ask)), () => settle(() => buyOffer(g, c), C.offerYesBye), { main: true, disabled: poor })]];
    },
    collect() {
      const bid = collectBid(g, c);
      return [fill(pickLine(C.collect, c.line), { pay: won(bid.pay) }), market(bid.item, h('strong', {}, C.pays(won(bid.pay)))), [
        button(C.collectNo, () => settle(() => {}, C.collectNoBye, { name: 'tap' })),
        button(C.collectYes, () => settle(() => sellCard(g, bid.item.uid, bid.pay), C.collectYesBye), { main: true })]];
    },
    foil() {
      const q = quote(g, c.card, c.to);
      const full = s.jobs.length >= nightSlots(g) * 3;
      const job = { card: c.card, to: c.to, fee: c.fee, penalty: q.penalty, days: C.days(c.days) };
      const plain = { card: c.card, finish: normalizeFinish({}, d.finishes), genuine: true, quality: 1 };
      return [pickLine(c.undercover ? C.spy : C.foil, c.line), h('div', { class: 'terms' },
        h('p', { class: 'terms-look' }, c.undercover ? C.spyLook : C.plainLook),
        h('p', {}, h('b', {}, cardOf(d, c.card).name), ` → ${finishParts(d, c.to).join(', ')}`), terms(job, q), stepCounts(q)), [
        deposit(plain, { ...plain, finish: c.to, genuine: false }),
        choice('accept', C.foilYes, takeJob, { why: full && C.full }),
        choice('decline', C.foilNo, () => settle(() => repute(g, c.undercover ? 0 : d.balance.reputation.refuse), c.undercover ? C.spyBye : C.foilNoBye, { name: 'tap', mood: 'angry' }))]];
    },
  };
  function takeJob() {
    if (leaving) return;
    if (!c.undercover) return settle(() => acceptFoil(g, c), C.foilYesBye, { mood: 'smile' });
    acceptFoil(g, c);
    s.at++;
    leaving = true;
    ui.commit();
    clearHand();
    paintMoney();
    sound('fail');
    openSheet(T.suspicion[2], h('p', {}, C.caught), { onClose: serve });
  }

  const watchKeys = () => (keys ||= hand.contains(document.activeElement) && document.activeElement.matches(':focus-visible'));
  function clearHand() {
    watchKeys();
    if (c.kind !== 'buy') hand.replaceChildren();
  }

  /** 다음 손님을 맞음 */
  function serve() {
    stop();
    watchKeys();
    leaving = false;
    put = 0;
    order.replaceChildren();
    matter.replaceChildren();
    root.classList.remove('is-leaving');
    c = greet(s);
    if (c?.kind === 'collect' && !collectBid(g, c)) { // 찾던 카드를 오늘 이미 팔았음
      s.at++;
      return serve();
    }
    paintMoney();
    if (!c) return close();
    enter(customerId(c));
    sound('door');
    if (c.kind === 'buy') {
      c.n = Math.min(c.n, s.stock[c.good]);
      order.replaceChildren(...Array.from({ length: c.n }, () => h('span', {}, goodArt(goodOf(d, c.good)))));
      heard.textContent = ask();
      speak(C.voices[faceOf(c.look)].in);
      later(ask, TIMES.greet);
      if (hand.firstChild !== icons) hand.replaceChildren(icons, list);
    } else {
      const [line, body, cards] = choices[c.kind]();
      words.textContent = heard.textContent = line;
      matter.replaceChildren(body);
      board.scrollTop = 0;
      hand.replaceChildren(...cards);
    }
    skipper.hidden = c.kind !== 'buy';
    paintGoods();
    paintQueue();
    if (keys && !hand.contains(document.activeElement)) hand.querySelector('button:not([hidden], .deposit)')?.focus();
    keys = false;
    const next = s.customers[s.at + 1];
    if (next) new Image().src = characterArt(d, customerId(next), 'normal');
  }
  /** 카드를 나눠 주듯 위에서 날아와 놓임 */
  function enter(id) {
    who = id;
    face.src = characterArt(d, id, 'normal');
    nameTag.textContent = personName(d, id);
    move([{ transform: 'translate(45%, -115%) rotate(14deg)' }, { transform: 'translate(0, 1%) rotate(-.8deg)', offset: 0.8 }, { transform: 'none' }], 380, 'cubic-bezier(.2, .7, .3, 1)');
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

  /** 하루 끝 */
  function close() {
    const sold = s.books.filter((b) => b.kind === 'packs').reduce((n, b) => n + b.amount, 0);
    const notes = [s.soldOut ? (sold ? C.soldOut : C.empty) : C.done, s.passed > 1 && C.passed].filter(Boolean);
    person.remove();
    outside.remove();
    skipper.remove();
    words.textContent = heard.textContent = notes.join(' ');
    matter.replaceChildren(h('p', { class: 'info-row' }, h('span', {}, C.total), h('b', {}, won(sold))));
    hand.replaceChildren(button(C.close, ui.next, { main: true }));
  }

  /** 문을 열자마자 들이닥친 수색 */
  function raid() {
    const r = s.raid;
    const R = C.raid;
    enter('inspector');
    words.textContent = R.say;
    heard.textContent = `${R.title}. ${R.text(r.taken.length, won(r.fine))}`;
    matter.replaceChildren(h('div', { class: 'terms' }, h('p', {}, h('b', {}, R.title)), h('p', {}, R.text(r.taken.length, won(r.fine))),
      r.taken.length ? h('p', {}, r.taken.map((x) => cardOf(d, x).name).join(', ')) : null, r.jobs ? h('p', {}, R.jobs) : null));
    skipper.hidden = true;
    hand.replaceChildren(button(R.ok, () => {
      s.raid = null;
      ui.commit();
      serve();
    }, { main: true }));
    paintMoney();
    outside.textContent = '';
  }

  if (s.raid) raid();
  else serve();
  return [root, stop];
}
