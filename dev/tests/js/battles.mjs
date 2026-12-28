// AI끼리 여러 판
import { createBattle, endTurn } from '../../../site/js/game/battle/engine.js';
import { choose, act } from '../../../site/js/game/battle/ai.js';
import { rivalDeck } from '../../../site/js/game/battle/decks.js';
import { createRng } from '../../../site/js/game/rng.js';

export function duel(d, decks, levels, seed) {
  const rng = createRng(seed ^ 0x5bd1e995);
  const b = createBattle(decks, d.cards, d.balance.battle, seed);
  while (b.winner == null) {
    for (let i = 0; i < 30 && b.winner == null; i++) {
      const m = choose(b, levels[b.active], rng);
      if (!m) break;
      act(b, m);
    }
    endTurn(b);
  }
  return b;
}
/** 서로 다른 직업끼리 같은 수만큼 */
export function runBattles(d, games, level) {
  const keys = d.classes.map((c) => c.key);
  const pairs = keys.flatMap((a, i) => keys.slice(i + 1).map((b) => [a, b]));
  const win = Object.fromEntries(keys.map((k) => [k, [0, 0]]));
  const out = { games, turns: 0, first: 0, pairs: {} };
  for (let i = 0; i < games; i++) {
    const p = pairs[i % pairs.length];
    const [x, y] = i % 2 ? p : [p[1], p[0]];
    const rng = createRng(i + 1);
    const b = duel(d, [x, y].map((c) => rivalDeck(d, d.balance.battle, 3, rng, c)), [level, level], i + 1);
    const w = [x, y][b.winner];
    for (const k of [x, y]) win[k][1]++;
    win[w][0]++;
    const name = p.join('>');
    out.pairs[name] ??= [0, 0];
    out.pairs[name][1]++;
    if (w === p[0]) out.pairs[name][0]++;
    out.turns += b.turn / games;
    out.first += (b.winner === b.first) / games;
  }
  for (const k in out.pairs) out.pairs[k] = out.pairs[k][0] / out.pairs[k][1];
  out.classes = Object.fromEntries(Object.entries(win).map(([k, [a, n]]) => [k, a / n]));
  return out;
}
