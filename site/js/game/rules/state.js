// 새 게임, 저장 형식, 공용 도우미. g = { s: 상태, d: 데이터, r: 난수 }
import { createRng } from '../rng.js';
import { normalizeFinish } from '../finish.js';
import { createDebt } from './debt.js';
import { cardOf, genuineCombo } from './value.js';
import { createEvents, fire } from './events.js';

export const VERSION = 2;
export const PHASES = ['morning', 'day', 'evening', 'night', 'settle'];

export function newGame(data, { seed, settings = data.settings, starter = 'ember' }) {
  const b = data.balance;
  const s = {
    v: VERSION, seed, rng: seed, settings: { ...settings },
    day: 1, phase: 'morning', opened: false,
    money: settings.startMoney, reputation: b.start.reputation, suspicion: b.start.suspicion,
    debt: createDebt(settings),
    stock: { ...b.start.stock }, price: Object.fromEntries(b.packs.map((p) => [p.key, p.fair])),
    cards: [], nextId: 1, deck: [],
    tools: Object.fromEntries(b.tools.map((t) => [t.key, 0])),
    tired: false, jobs: [], customers: [], at: 0, passed: 0, soldOut: false, foilsTonight: 0,
    market: Object.fromEntries(data.cards.map((c) => [c.id, Array(7).fill(1)])), news: [],
    auction: { lots: [], mine: [] }, tour: null,
    flags: {}, ev: null, found: { genuine: [], forged: [] },
    stats: { foils: 0, foil_success: 0, foil_fail: 0, packs: 0, sold: 0, gained: 0, wins: 0, tours: 0, interest_paid: 0, interest_missed: 0 },
    books: [], notes: [], raid: null, ended: null, tutorial: false,
  };
  const g = context(s, data);
  s.ev = createEvents(g);
  s.deck = starterDeck(data, starter).map((id) => addCard(g, { card: id, starter: true }, true).uid);
  s.rng = g.r.state;
  return s;
}

export const context = (s, d) => ({ s, d, r: createRng(s.rng) });

/** 처음 받는 덱: 고른 직업의 캐릭터 둘 + 싼 기술과 공용 카드 */
export function starterDeck(d, cls) {
  const pick = (f, n) => d.cards.filter(f).sort((a, b) => a.base - b.base || (a.id < b.id ? -1 : 1)).slice(0, n).map((c) => c.id);
  const size = d.balance.battle.deck - d.balance.battle.characters;
  const pool = [...pick((c) => c.kind === 'skill' && c.cls === cls, 8), ...pick((c) => c.kind === 'common', 6)];
  return [...pick((c) => c.kind === 'character' && c.cls === cls, d.balance.battle.characters), ...Array.from({ length: size }, (_, i) => pool[i % pool.length])];
}

/** 카드 한 장 얻기 */
export function addCard(g, { card, finish, genuine = true, quality = 1, starter = false }, quiet = false) {
  if (!cardOf(g.d, card)) return null;
  const item = { uid: g.s.nextId++, card, finish: normalizeFinish(finish, g.d.finishes), genuine, quality, ...(starter && { starter }) };
  g.s.cards.push(item);
  discover(g, item);
  if (!quiet) {
    g.s.stats.gained++;
    fire(g, 'card_gained', { card });
  }
  return item;
}

export function discover(g, item) {
  const combo = genuineCombo(g.d, item.finish);
  const key = combo ? combo.key : g.d.finishes.axes.map((a) => item.finish[a.key]).join('/');
  const list = g.s.found[item.genuine && combo ? 'genuine' : 'forged'];
  if (!list.includes(key)) list.push(key);
}

export const inDeck = (s, uid) => s.deck.includes(uid);
/** 팔거나 손댈 수 있는 카드 (덱에 넣은 카드, 경매에 낸 카드, 받은 덱 카드는 빼고) */
export const freeCards = (s) => s.cards.filter((c) => !c.starter && !inDeck(s, c.uid) && !s.auction.mine.some((m) => m.uid === c.uid));

export function removeCard(g, uid) {
  g.s.cards = g.s.cards.filter((c) => c.uid !== uid);
  g.s.deck = g.s.deck.filter((u) => u !== uid);
}

export function earn(g, kind, amount) {
  if (!amount) return;
  g.s.money += amount;
  g.s.books.push({ kind, amount });
  fire(g, 'money', {});
}
export function repute(g, n) {
  g.s.reputation = Math.min(100, Math.max(0, g.s.reputation + n));
  fire(g, 'reputation', {});
}
export function suspect(g, n) {
  g.s.suspicion = Math.min(100, Math.max(0, g.s.suspicion + n));
  fire(g, 'suspicion', {});
}

export const toolStep = (g, effect) => g.d.balance.tools.reduce((n, t) => n + (t.effect === effect ? t.step * g.s.tools[t.key] : 0), 0);
/** 오늘 밤 할 수 있는 작업 수. 대회에 다녀온 날은 피곤해서 하나 줄어듦 */
export const nightSlots = (g) => 1 + toolStep(g, 'bench') - (g.s.tired ? 1 : 0);

export function buyTool(g, key) {
  const t = g.d.balance.tools.find((x) => x.key === key);
  const price = t?.prices[g.s.tools[key]];
  if (!price || g.s.money < price) return false;
  g.s.tools[key]++;
  earn(g, 'tool', -price);
  return true;
}

/** 형식 1의 낮: 잡담 손님을 빼고, 남은 구매 손님에게 남은 재고를 앞에서부터 나눔 */
function oldCustomers(s) {
  const left = { ...s.stock };
  s.customers = s.customers.slice(s.at).flatMap(({ pack, limit, ...c }) => {
    if (c.kind === 'chat') return [];
    if (c.kind !== 'buy') return [c];
    const good = left[pack] > 0 ? pack : Object.keys(left).find((k) => left[k] > 0);
    if (!good) return (s.soldOut = true), [];
    const n = Math.min(c.n, left[good]);
    left[good] -= n;
    return [{ ...c, good, n, ...(good !== pack && { first: pack }) }];
  });
  s.at = 0;
}

/** 저장을 읽을 때: 빠진 칸을 채우고, 못 읽는 형식은 거절 */
export function migrate(raw, data) {
  if (!raw || typeof raw !== 'object' || !Number.isInteger(raw.v) || raw.v > VERSION || raw.v < 1) return null;
  if (!raw.settings || !raw.debt || !Array.isArray(raw.cards) || !PHASES.includes(raw.phase) || !Number.isFinite(raw.money) || !Number.isInteger(raw.day)) return null;
  let base;
  try {
    base = newGame(data, { seed: raw.seed >>> 0, settings: { ...data.settings, ...raw.settings } });
  } catch {
    return null;
  }
  const s = { ...base, ...raw, v: VERSION };
  for (const k of ['tools', 'stats', 'stock', 'price', 'market', 'found', 'ev', 'auction']) s[k] = { ...base[k], ...raw[k] };
  s.cards = s.cards.filter((c) => cardOf(data, c.card)); // 게임에서 빠진 카드
  s.deck = s.deck.filter((u) => s.cards.some((c) => c.uid === u));
  s.jobs = s.jobs.filter((j) => cardOf(data, j.card));
  if (raw.v < 2) oldCustomers(s);
  return s;
}
