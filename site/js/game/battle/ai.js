// 상대 AI. blindCopy로만 셈하므로 상대 손패와 덱 순서를 볼 수 없음
import { blindCopy, canPlay, canSwap, play, swap, front } from './engine.js';

const worth = (c) => (c.hp > 0 ? c.hp + 12 + Math.min(c.guard, 12) * 0.62 + c.heat * 1.7 - c.scorch * 1.5 - Math.min(c.tangle, 8) * 1.2 : 0);
/** 판세 점수 (클수록 s에게 좋음) */
function rate(b, s, sharp) {
  if (b.winner != null) return b.winner === s ? 1e6 : -1e6;
  const me = b.side[s];
  const foe = b.side[1 - s];
  let v = me.chars.reduce((n, c) => n + worth(c), 0) - foe.chars.reduce((n, c) => n + worth(c), 0) * 1.08;
  v += (me.hand.length + (me.unknown ?? 0)) * 1.4 + (foe.lost ?? 0) * 1.4;
  if (sharp) {
    v += me.hand.filter((id) => b.info.get(id).cls === front(b, s).cls).length * 0.35; // 앞 캐릭터로 쓸 수 있는 손패
    v += Math.min(front(b, s).hp, 12) * 0.3;
    v -= me.energy * 0.05;
  }
  return v;
}

const moves = (b) => {
  const out = [];
  const seen = new Set();
  b.side[b.active].hand.forEach((id, i) => {
    if (seen.has(id) || !canPlay(b, id)) return;
    seen.add(id);
    out.push({ type: 'play', index: i, id });
  });
  if (canSwap(b)) out.push({ type: 'swap' });
  return out;
};
const act = (b, m) => (m.type === 'swap' ? swap(b) : play(b, m.index));

/**
 * 다음 한 수. null이면 턴을 끝냄
 * level 1: 가끔 엉뚱하게, 2: 한 수 앞, 3: 이번 턴 끝까지 여러 갈래
 */
export function choose(b, level, rng) {
  const s = b.active;
  const list = moves(b);
  if (!list.length) return null;
  const root = blindCopy(b);
  if (level === 1 && rng.chance(0.45)) return rng.pick(list);
  const base = rate(root, s, level === 3);
  const step = (from, m) => {
    const c = blindCopy(from);
    act(c, m);
    return c;
  };
  if (level < 3) {
    let best = null;
    let top = base + 0.01;
    for (const m of list) {
      const v = rate(step(root, m), s, false);
      if (v > top) [best, top] = [m, v];
    }
    return best;
  }
  let beam = list.map((m) => ({ first: m, b: step(root, m) }));
  let best = null;
  let top = base + 0.01;
  for (let depth = 0; depth < 6 && beam.length; depth++) {
    for (const x of beam) x.v = rate(x.b, s, true);
    beam.sort((x, y) => y.v - x.v);
    if (beam[0].v > top) [best, top] = [beam[0].first, beam[0].v];
    beam = beam.slice(0, 5).filter((x) => x.b.winner == null).flatMap((x) => moves(x.b).map((m) => ({ first: x.first, b: step(x.b, m) })));
  }
  return best;
}
export { act };
