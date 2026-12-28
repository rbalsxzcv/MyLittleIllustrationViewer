// 저녁 경매: 가상의 손님들끼리만 거래. 입찰하거나 바로 사고, 내 카드도 내놓음
import { cardOf, valueOf, forgeryRisk } from './value.js';
import { addCard, earn, removeCard, suspect, freeCards } from './state.js';
import { rollCard, genuineItem, circulate } from './shop.js';
import { fire } from './events.js';

const round = (v) => Math.max(100, Math.round(v / 100) * 100);

export function fillLots(g) {
  const { s, d, r } = g;
  const a = d.balance.auction;
  while (s.auction.lots.length < a.lots) {
    const item = genuineItem(g, rollCard(g, r.weighted(a.tiers)), 0.55);
    const v = valueOf(s, d, item);
    s.auction.lots.push({ id: s.nextId++, item, price: round(v * r.range(...a.start)), buyNow: round(v * r.range(...a.buyNow)), top: v * r.range(...a.npc), days: r.int(...a.days), mine: false, seller: r.int(1, 1e9) });
  }
}
export const nextBid = (g, lot) => round(lot.price * (1 + g.d.balance.auction.step));

/** 입찰. 건 돈은 바로 묶이고, 밀리면 돌려받음 */
export function bid(g, id) {
  const lot = g.s.auction.lots.find((l) => l.id === id);
  const price = lot && nextBid(g, lot);
  if (!lot || lot.mine || g.s.money < price) return false;
  earn(g, 'bid', -price);
  Object.assign(lot, { price, mine: true });
  return true;
}
export function buyNow(g, id) {
  const lot = g.s.auction.lots.find((l) => l.id === id);
  const cost = lot && lot.buyNow - (lot.mine ? lot.price : 0);
  if (!lot || g.s.money < cost) return false;
  earn(g, 'bid', -cost);
  g.s.auction.lots = g.s.auction.lots.filter((l) => l !== lot);
  addCard(g, lot.item);
  return true;
}

export function list(g, uid, start, buyNowPrice) {
  const { s, d } = g;
  if (s.auction.mine.length >= d.balance.auction.maxListings || !freeCards(s).some((c) => c.uid === uid)) return false;
  if (!(start >= 100) || !(buyNowPrice >= start)) return false;
  s.auction.mine.push({ uid, start, buyNow: buyNowPrice, price: 0, days: d.balance.auction.sellDays });
  return true;
}
export const unlist = (g, uid) => { g.s.auction.mine = g.s.auction.mine.filter((m) => m.uid !== uid || m.price); };

/** 오늘 밤 팔릴 확률: 비싸게 부를수록 낮음 */
export const buyNowChance = (ratio) => Math.min(0.8, Math.max(0.02, 1.32 - ratio));
export const bidChance = (ratio) => Math.min(0.85, Math.max(0, 1.25 - ratio));

/** 하룻밤 사이의 일. 무슨 일이 있었는지 돌려줌 */
export function runAuction(g) {
  const { s, d, r } = g;
  const out = [];
  for (const lot of s.auction.lots) {
    lot.days--;
    const raise = nextBid(g, lot);
    if (raise <= lot.top && r.chance(lot.mine ? 0.55 : 0.5)) {
      if (lot.mine) {
        earn(g, 'refund', lot.price);
        out.push({ type: 'outbid', card: lot.item.card, price: raise });
      }
      Object.assign(lot, { price: raise, mine: false });
    }
    if (lot.days <= 0 && lot.mine) {
      addCard(g, lot.item);
      out.push({ type: 'won', card: lot.item.card, price: lot.price });
    }
  }
  s.auction.lots = s.auction.lots.filter((l) => l.days > 0);
  for (const m of [...s.auction.mine]) {
    const item = s.cards.find((c) => c.uid === m.uid);
    if (!item) {
      s.auction.mine = s.auction.mine.filter((x) => x !== m);
      continue;
    }
    // 가짜는 내놓은 동안 매일 들킬 수 있음
    if (r.chance(forgeryRisk(d, item) * d.balance.suspicion.auctionCatch)) {
      s.auction.mine = s.auction.mine.filter((x) => x !== m);
      removeCard(g, m.uid);
      suspect(g, d.balance.suspicion.caught);
      out.push({ type: 'caught', card: item.card });
      continue;
    }
    const v = valueOf(s, d, item);
    m.days--;
    let sold = 0;
    if (r.chance(buyNowChance(m.buyNow / v))) sold = m.buyNow;
    else {
      const raise = m.price ? round(m.price * r.range(1.04, 1.25)) : m.start;
      if (raise < m.buyNow && r.chance(bidChance(raise / v))) m.price = raise;
      if (m.days <= 0) sold = m.price;
    }
    if (!sold && m.days > 0) continue;
    s.auction.mine = s.auction.mine.filter((x) => x !== m);
    if (!sold) {
      out.push({ type: 'unsold', card: item.card });
      continue;
    }
    removeCard(g, m.uid);
    earn(g, 'auction', Math.round(sold * (1 - d.balance.auction.fee)));
    s.stats.sold++;
    if (!item.genuine) circulate(g, item);
    fire(g, 'card_sold', { card: item.card });
    out.push({ type: 'sold', card: item.card, price: sold });
  }
  return out;
}
export const nameOf = (d, id) => cardOf(d, id).name;
