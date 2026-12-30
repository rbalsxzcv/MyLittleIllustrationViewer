// 가게 하루: 도매, 손님, 팩, 시세, 소식
import { cardOf, valueOf, marketOf, forgeryRisk } from './value.js';
import { addCard, earn, repute, suspect, freeCards, removeCard } from './state.js';
import { fire } from './events.js';
import { wish, quote } from './foil.js';

const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));
export const packOf = (d, key) => d.balance.packs.find((p) => p.key === key);
export const packsOpen = (g) => g.d.balance.packs.filter((p) => g.s.day >= p.from);

export function orderPacks(g, key, n) {
  const cost = packOf(g.d, key).wholesale * n;
  if (n <= 0 || cost > g.s.money) return false;
  g.s.stock[key] = (g.s.stock[key] ?? 0) + n;
  earn(g, 'order', -cost);
  return true;
}

// ── 손님 ──
export function makeCustomers(g) {
  const { s, d, r } = g;
  const b = d.balance.customers;
  const press = s.debt.arrears > 0 ? b.pressed : { buyers: 1, foil: 1 }; // 이자를 밀리면 손님이 가게 앞을 피해 감
  const n = Math.min(b.max, Math.round((b.base + s.reputation * b.perReputation) * press.buyers + r.range(-1, 1)));
  const open = packsOpen(g);
  const list = [];
  for (let i = 0; i < n; i++) {
    const c = { kind: r.weighted(b.weights), look: r.int(1, 1e9), line: r.next() };
    if (c.kind === 'collect' && !freeCards(s).length) c.kind = 'buy';
    if (c.kind === 'buy') {
      const pack = open.length > 1 && r.chance(b.nightShare) ? open.at(-1) : open[0];
      Object.assign(c, { pack: pack.key, n: r.int(...b.packs), limit: Math.round(pack.fair * r.range(...b.willing)) });
    }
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
  s.customers = r.shuffle(list);
  s.at = 0;
}

export const customer = (s) => s.customers[s.at] ?? null;

/** 팩 손님이 실제로 살 개수 (값이 비싸거나 재고가 없으면 0) */
export const wants = (s, c) => (s.price[c.pack] > c.limit ? 0 : Math.min(c.n, s.stock[c.pack] ?? 0));

export function sellPacks(g, c) {
  const { s, d } = g;
  const n = wants(s, c);
  if (n) {
    s.stock[c.pack] -= n;
    s.stats.packs += n;
    earn(g, 'packs', s.price[c.pack] * n);
    repute(g, d.balance.reputation.sale);
    suspect(g, -d.balance.suspicion.honest);
  } else if (s.price[c.pack] > c.limit) repute(g, d.balance.reputation.overprice);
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
  const p = packOf(g.d, key);
  return p.slots.map((slot) => (slot === 'roll' ? genuineItem(g, rollCard(g, g.r.weighted(p.roll)), p.finish) : genuineItem(g, rollCard(g, slot), 0)));
}
export function openPack(g, key) {
  if (!g.s.stock[key]) return null;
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
