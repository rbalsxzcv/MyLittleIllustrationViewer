// 카드 값: 기본값 × (1 + 축별 가산) × 포일 품질 × 시세
import { normalizeFinish } from '../finish.js';

export const cardOf = (d, id) => d.cards.find((c) => c.id === id);
const level = (d, axis, key) => axis.levels.find((l) => l.key === key);

export const finishBonus = (d, finish) => d.finishes.axes.reduce((sum, a) => sum + (level(d, a, finish[a.key])?.bonus ?? 0), 0);
export const difficulty = (d, from, to) => d.finishes.axes.reduce((sum, a) => sum + (from[a.key] === to[a.key] ? 0 : level(d, a, to[a.key])?.hard ?? 0), 0);
export const finishKey = (d, finish) => d.finishes.axes.map((a) => finish[a.key]).join('/');

/** 진짜로 존재하는 조합이면 그 항목 */
export function genuineCombo(d, finish) {
  const key = finishKey(d, normalizeFinish(finish, d.finishes));
  return d.finishes.genuine.find((g) => finishKey(d, g.finish) === key) ?? null;
}

export const marketOf = (s, cardId) => s.market[cardId]?.at(-1) ?? 1;

export function valueOf(s, d, item, { market = true } = {}) {
  const rare = !item.genuine && !genuineCombo(d, item.finish) ? d.balance.foil.collector : 1; // 없는 조합은 수집가가 더 쳐줌
  const v = cardOf(d, item.card).base * (1 + finishBonus(d, item.finish)) * item.quality * rare * (market ? marketOf(s, item.card) : 1);
  return Math.max(100, Math.round(v / 100) * 100);
}

/** 들킬 위험 0..1. 진짜 조합이면 품질만, 아니면 크게 뜀 */
export function forgeryRisk(d, item) {
  if (item.genuine) return 0;
  return Math.min(1, Math.max(0, 1.05 - item.quality) + (genuineCombo(d, item.finish) ? 0 : 0.45));
}
