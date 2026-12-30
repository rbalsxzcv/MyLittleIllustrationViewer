// 가게 하루: 도매, 손님, 상품, 팩, 시세, 소식
import { cardOf, valueOf, marketOf, forgeryRisk } from './value.js';
import { addCard, earn, repute, suspect, freeCards, removeCard } from './state.js';
import { fire } from './events.js';
import { wish, quote } from './foil.js';

const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));
export const goodOf = (d, key) => d.balance.goods.find((p) => p.key === key);
/** 팔 수 있는 상품. 뜯을 수 있는 것은 type이 pack인 것만 */
export const goodsOpen = (g) => g.d.balance.goods.filter((p) => g.s.day >= p.from);

export function orderGoods(g, key, n) {
  const cost = goodOf(g.d, key).wholesale * n;
  if (n <= 0 || cost > g.s.money) return false;
  g.s.stock[key] = (g.s.stock[key] ?? 0) + n;
  earn(g, 'order', -cost);
  return true;
}

// ── 손님 ──
// 값은 들어오는 손님 수와 한 사람이 사는 개수만 바꿈. 들어온 구매 손님은 반드시 하나 이상 삼
/** 적정가의 몇 배인지에 따라 { enter: 들어올 확률, count: 사 가는 개수의 평균 }. 표 사이는 직선으로 이음 */
export function demandAt(d, ratio) {
  const t = d.balance.customers.demand;
  const i = t.findIndex((x) => ratio <= x.ratio);
  if (i <= 0) return i ? t.at(-1) : t[0];
  const [a, b] = [t[i - 1], t[i]];
  const k = (ratio - a.ratio) / (b.ratio - a.ratio);
  return { enter: a.enter + (b.enter - a.enter) * k, count: a.count + (b.count - a.count) * k };
}

/** 구매 손님 한 명. 재고는 left 장부에서 미리 떼어 놓음 (낮에는 판매로만 재고가 바뀜). 안 들어오면 null */
function makeBuyer(g, left) {
  const { s, d, r } = g;
  const b = d.balance.customers;
  const at = (p) => demandAt(d, s.price[p.key] / p.fair);
  const pick = (list) => goodOf(d, r.weighted(Object.fromEntries(list.map((p) => [p.key, p.share]))));
  const first = pick(goodsOpen(g));
  const stocked = goodsOpen(g).filter((p) => left[p.key] > 0);
  const good = left[first.key] > 0 || !stocked.length ? first : pick(stocked);
  const mood = r.next();
  if (!stocked.length) {
    if (mood < at(first).enter) s.soldOut = true;
    return null;
  }
  const { enter, count } = at(good); // 바꿔 살 때도 그 상품의 값을 보고 정함
  if (mood >= enter) {
    if (mood < demandAt(d, 1).enter) s.passed++;
    return null;
  }
  let n = 1;
  for (let i = 1; i < b.most; i++) if (r.chance((count - 1) / (b.most - 1))) n++;
  n = Math.min(n, left[good.key]);
  left[good.key] -= n;
  return { kind: 'buy', look: r.int(1, 1e9), line: r.next(), good: good.key, n, ...(good !== first && { first: first.key }) };
}

export function makeCustomers(g) {
  const { s, d, r } = g;
  const b = d.balance.customers;
  const press = s.debt.arrears > 0 ? b.pressed : { buyers: 1, foil: 1 }; // 이자를 밀리면 손님이 가게 앞을 피해 감
  const n = Math.min(b.max, Math.round((b.base + s.reputation * b.perReputation) * press.buyers + r.range(-1, 1)));
  const list = [];
  s.passed = 0;
  s.soldOut = false;
  for (let i = 0; i < n; i++) {
    const c = { kind: r.weighted(b.weights), look: r.int(1, 1e9), line: r.next() };
    if (c.kind === 'collect' && !freeCards(s).length) continue;
    if (c.kind === 'offer') {
      const item = genuineItem(g, rollCard(g, r.weighted({ C: 30, B: 45, A: 20, S: 5 })), 0.5);
      c.item = item;
      c.ask = Math.round((valueOf(s, d, item) * r.range(...b.offerAsk)) / 100) * 100;
    }
    list.push(c);
  }
  // 포일 의뢰: 소문이 날수록 늘고, 의심이 높으면 위장 감별관이 섞임
  const f = d.balance.foil;
  if (s.day >= f.from) {
    const p = Math.min(0.95, f.chance + s.stats.foil_success * f.perJob * 0.2);
    for (let i = 0; i < f.maxPerDay; i++) {
      if (!r.chance((p * press.foil) / (i * 0.6 + 1))) continue;
      const card = r.pick(d.cards.filter((c) => c.base >= f.minBase)).id;
      const to = wish(g, card);
      const q = quote(g, card, to);
      list.push({ kind: 'foil', look: r.int(1, 1e9), line: r.next(), card, to, fee: q.fee, days: r.int(...f.due), undercover: s.suspicion >= f.undercoverAt && r.chance(f.undercover) });
    }
  }
  // 순서를 정한 뒤에 재고를 앞사람부터 나눔
  const left = { ...s.stock };
  s.customers = r.shuffle(list).map((c) => (c.kind === 'buy' ? makeBuyer(g, left) : c)).filter(Boolean);
  s.at = 0;
}

export const customer = (s) => s.customers[s.at] ?? null;
/** 지금 맞을 손님. 줄 물건이 없는 구매 손님은 들어오지 않음 (재고 장부가 어긋난 저장에서만) */
export function greet(s) {
  while (customer(s)?.kind === 'buy' && !(s.stock[customer(s).good] > 0)) s.at++;
  return customer(s);
}

export function sellGoods(g, c) {
  const { s, d } = g;
  const n = Math.min(c.n, s.stock[c.good] ?? 0);
  if (!n) return 0;
  s.stock[c.good] -= n;
  s.stats.packs += n;
  earn(g, 'packs', s.price[c.good] * n);
  repute(g, d.balance.reputation.sale);
  suspect(g, -d.balance.suspicion.honest);
  return n;
}

export function buyOffer(g, c) {
  if (g.s.money < c.ask) return false;
  earn(g, 'buy', -c.ask);
  addCard(g, c.item);
  return true;
}

/** 수집가가 살 카드와 값. 볼 때마다 같게 손님 정보로 정함 */
export function collectBid(g, c) {
  const [lo, hi] = g.d.balance.customers.collectPay;
  const list = freeCards(g.s).filter((x) => cardOf(g.d, x.card).base >= 500);
  const item = list[Math.floor(c.line * list.length)];
  return item && { item, pay: Math.round((valueOf(g.s, g.d, item) * (lo + (hi - lo) * ((c.look % 1000) / 1000))) / 100) * 100 };
}
export function sellCard(g, uid, pay, kind = 'card') {
  const item = g.s.cards.find((c) => c.uid === uid);
  removeCard(g, uid);
  earn(g, kind, pay);
  g.s.stats.sold++;
  if (!item.genuine) circulate(g, item);
  fire(g, 'card_sold', { card: item.card });
}
/** 도매상에 바로 넘기기. 값은 낮지만 언제나 받아 줌 */
export const dumpPrice = (g, item) => Math.round((valueOf(g.s, g.d, item) * g.d.balance.market.wholesaler) / 100) * 100;

/** 가짜 카드가 돌아다닐수록 의심이 오름 */
export const circulate = (g, item) => suspect(g, 1 + forgeryRisk(g.d, item) * 5);

// ── 팩 ──
function rollCard(g, tier) {
  return g.r.pick(g.d.cards.filter((c) => c.tier === tier)).id;
}
function genuineItem(g, card, chance) {
  const pool = g.d.finishes.genuine.filter((x) => x.weight && (!x.finish.depth || g.d.artOf(card).mask));
  const combo = g.r.chance(chance) ? pool.find((x) => x.key === g.r.weighted(Object.fromEntries(pool.map((y) => [y.key, y.weight])))) : null;
  return { card, finish: { ...(combo ?? g.d.finishes.genuine[0]).finish }, genuine: true, quality: 1 };
}
/** 팩 하나의 내용물 (마지막 칸이 좋은 카드 자리) */
export function rollPack(g, key) {
  const p = goodOf(g.d, key);
  return p.slots.map((slot) => (slot === 'roll' ? genuineItem(g, rollCard(g, g.r.weighted(p.roll)), p.finish) : genuineItem(g, rollCard(g, slot), 0)));
}
export function openPack(g, key) {
  if (!g.s.stock[key] || goodOf(g.d, key).type !== 'pack') return null;
  g.s.stock[key]--;
  return rollPack(g, key).map((x) => addCard(g, x));
}

// ── 시세와 소식 ──
export function moveMarket(g) {
  const { s, d, r } = g;
  const m = d.balance.market;
  s.news = s.news.map((n) => ({ ...n, left: n.left - 1 })).filter((n) => n.left > 0);
  if (r.chance(m.news)) s.news.push({ cls: r.pick([...d.classes.map((c) => c.key), null]), up: r.chance(0.5), left: m.newsDays, line: r.next(), fresh: s.day });
  for (const c of d.cards) {
    const now = marketOf(s, c.id);
    const push = s.news.reduce((n, x) => n + (x.cls === c.cls ? (x.up ? 1 : -1) * m.newsShift : 0), 0);
    const next = clamp(now * (1 + r.range(-m.drift, m.drift) + push) + (1 - now) * m.pull, m.min, m.max);
    s.market[c.id] = [...s.market[c.id].slice(-6), Math.round(next * 1000) / 1000];
  }
}
export { rollCard, genuineItem };
