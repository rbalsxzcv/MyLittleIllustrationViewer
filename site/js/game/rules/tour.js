// 대회: 세 판 내리 이기면 우승
import { earn, repute, suspect } from './state.js';
import { forgeryRisk, cardOf } from './value.js';
import { fire } from './events.js';

export const tourOf = (d, key) => d.balance.tournaments.find((t) => t.key === key);
/** 오늘 열리는 대회 */
export const openTours = (g) => g.d.balance.tournaments.filter((t) => g.s.day >= t.from && (g.s.day - t.from) % t.every === 0);

export function deckProblem(g, uids = g.s.deck) {
  const b = g.d.balance.battle;
  const cards = uids.map((u) => g.s.cards.find((c) => c.uid === u)).filter(Boolean).map((c) => cardOf(g.d, c.card));
  const chars = cards.filter((c) => c.kind === 'character');
  if (chars.length !== b.characters) return 'characters';
  if (cards.length !== b.deck) return 'size';
  const count = {};
  for (const c of cards) if ((count[c.id] = (count[c.id] ?? 0) + 1) > (c.kind === 'character' ? 1 : b.copies)) return 'copies';
  if (cards.some((c) => c.kind === 'skill' && !chars.some((x) => x.cls === c.cls))) return 'class';
  return null;
}

/** 참가. 접수대에서 덱 속 가짜가 걸리면 참가비를 잃고 의심이 오름 */
export function enter(g, key) {
  const { s, d, r } = g;
  const t = tourOf(d, key);
  if (s.tour || deckProblem(g) || s.money < t.fee || s.reputation < t.reputation) return { ok: false };
  earn(g, 'tour', -t.fee);
  s.tired = true;
  const risk = s.deck.map((u) => s.cards.find((c) => c.uid === u)).reduce((n, c) => 1 - (1 - n) * (1 - forgeryRisk(d, c) * d.balance.suspicion.tourCatch), 0);
  if (r.chance(risk)) {
    suspect(g, d.balance.suspicion.caught);
    return { ok: false, caught: true };
  }
  s.tour = { key, round: 0, seed: r.int(1, 2 ** 31 - 1) };
  return { ok: true };
}

/** 한 판의 결과. 지거나 세 판을 다 이기면 상금을 받고 끝남 */
export function report(g, won) {
  const { s, d } = g;
  const t = tourOf(d, s.tour.key);
  if (won) s.tour.round++;
  if (won && s.tour.round < t.prizes.length - 1) return { over: false };
  const rounds = s.tour.round;
  const champion = rounds === t.prizes.length - 1;
  s.tour = null;
  s.stats.tours++;
  if (champion) s.stats.wins++;
  earn(g, 'tour', t.prizes[rounds]);
  repute(g, champion ? 3 * t.level : rounds * 0.5);
  fire(g, 'tournament', { result: champion ? 'win' : 'lose', tier: t.key });
  return { over: true, champion, prize: t.prizes[rounds], rounds };
}
