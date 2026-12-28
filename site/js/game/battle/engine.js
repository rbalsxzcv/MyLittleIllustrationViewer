// 카드 대결 규칙. 화면과 상관없는 순수 계산. 카드 효과는 모두 데이터(cards.json)의 조합
// 상태: b = { side: [나, 상대], turn, active, first, winner, log }
import { createRng } from '../rng.js';

const char = (card) => ({ id: card.id, cls: card.cls, hp: card.hp, max: card.hp, guard: 0, heat: 0, scorch: 0, tangle: 0, ability: card.ability });

/** @param decks [내 카드 id들, 상대 카드 id들] (캐릭터 2장 포함) */
export function createBattle(decks, cards, rules, seed, first = null) {
  const rng = createRng(seed);
  const info = new Map(cards.map((c) => [c.id, c]));
  const side = decks.map((ids) => {
    const list = ids.map((id) => info.get(id));
    return {
      chars: list.filter((c) => c.kind === 'character').map(char), front: 0,
      deck: rng.shuffle(list.filter((c) => c.kind !== 'character').map((c) => c.id)), hand: [], used: [],
      energy: 0, maxEnergy: 0, swapped: false, tired: 0, abilityUsed: false,
    };
  });
  const b = { side, rules, info, seed: rng.state, turn: 0, active: first ?? (rng.chance(0.5) ? 0 : 1), first: 0, winner: null, log: [], blind: false };
  b.first = b.active;
  for (const s of [0, 1]) draw(b, s, rules.hand);
  startTurn(b);
  return b;
}

export const front = (b, s) => b.side[s].chars[b.side[s].front];
export const bench = (b, s) => b.side[s].chars[1 - b.side[s].front];
const alive = (c) => c && c.hp > 0;
const note = (b, type, data) => { if (!b.blind) b.log.push({ type, turn: b.turn, ...data }); };

function draw(b, s, n) {
  const me = b.side[s];
  for (let i = 0; i < n; i++) {
    if (b.blind) {
      // AI가 미리 셈할 때: 덱 순서를 보지 않고 장수만 셈
      me.unknown = (me.unknown ?? 0) + 1;
      continue;
    }
    if (!me.deck.length) {
      me.tired++;
      note(b, 'tired', { side: s, n: me.tired * 2 });
      damage(b, s, front(b, s), me.tired * 2, true);
      if (b.winner != null) return;
    } else if (me.hand.length >= b.rules.maxHand) me.used.push(me.deck.pop());
    else me.hand.push(me.deck.pop());
  }
}

function damage(b, s, c, n, pierce = false) {
  if (!alive(c) || n <= 0) return 0;
  const blocked = pierce ? 0 : Math.min(c.guard, n);
  c.guard -= blocked;
  c.hp = Math.max(0, c.hp - (n - blocked));
  note(b, 'damage', { side: s, card: c.id, n: n - blocked, blocked });
  if (!c.hp) knockOut(b, s);
  return n - blocked;
}
function knockOut(b, s) {
  const me = b.side[s];
  if (me.chars.every((c) => !alive(c))) {
    b.winner ??= 1 - s;
    return;
  }
  if (!alive(front(b, s))) {
    note(b, 'down', { side: s, card: front(b, s).id });
    me.front = 1 - me.front;
    trigger(b, s, 'swapIn');
  }
}

export function measure(b, s, of) {
  const me = front(b, s);
  const foe = front(b, 1 - s);
  return { heat: me.heat, guard: me.guard, guard2: Math.floor(me.guard / 2), foeTangle: foe.tangle, hurt: me.hp * 2 <= me.max ? 1 : 0, hand: b.side[s].hand.length }[of] ?? 0;
}

const OPS = {
  hit(b, s, n, e) {
    for (let i = 0; i < (e.times ?? 1) && b.winner == null; i++) {
      const me = front(b, s);
      damage(b, 1 - s, front(b, 1 - s), Math.max(0, n + me.heat - me.tangle));
    }
  },
  prick: (b, s, n) => { damage(b, 1 - s, front(b, 1 - s), n, true); }, // 막을 무시
  hitBack(b, s, n) {
    const t = bench(b, 1 - s);
    damage(b, 1 - s, alive(t) ? t : front(b, 1 - s), n);
  },
  guard: (b, s, n) => { const c = front(b, s); c.guard += Math.max(0, n - c.tangle); }, // 얽힘은 공격과 막을 모두 약하게 함
  heat: (b, s, n) => { const c = front(b, s); c.heat = Math.min(b.rules.maxHeat, c.heat + n); },
  cool: (b, s) => { front(b, s).heat = 0; },
  scorch: (b, s, n) => { front(b, 1 - s).scorch += n; },
  tangle: (b, s, n) => { front(b, 1 - s).tangle += n; },
  mend: (b, s, n) => { const c = front(b, s); c.hp = Math.min(c.max, c.hp + n); },
  recoil: (b, s, n) => { damage(b, s, front(b, s), n, true); },
  draw: (b, s, n) => draw(b, s, n),
  energy: (b, s, n) => { b.side[s].energy += n; },
  swap: (b, s) => change(b, s),
  pull: (b, s) => change(b, 1 - s),
  toss(b, s, n) {
    const foe = b.side[1 - s];
    if (b.blind) {
      foe.lost = (foe.lost ?? 0) + n;
      return;
    }
    const rng = createRng(b.seed);
    for (let i = 0; i < n && foe.hand.length; i++) foe.used.push(...foe.hand.splice(rng.int(0, foe.hand.length - 1), 1));
    b.seed = rng.state;
  },
};
export const OP_TYPES = Object.keys(OPS);

function change(b, s) {
  if (!alive(bench(b, s))) return;
  b.side[s].front = 1 - b.side[s].front;
  note(b, 'swap', { side: s, card: front(b, s).id });
  trigger(b, s, 'swapIn');
}

function run(b, s, effects) {
  for (const e of effects) {
    if (b.winner != null) return;
    if (e.if && measure(b, s, e.if.of) < e.if.min) continue;
    OPS[e.op]?.(b, s, (e.n ?? 1) + (e.per ? e.per.n * measure(b, s, e.per.of) : 0), e);
  }
}
/** 캐릭터 고유 능력. 앞으로 나올 때 능력은 한 턴에 한 번 */
function trigger(b, s, when) {
  const c = front(b, s);
  if (c.ability?.when !== when || b.winner != null) return;
  if (when === 'swapIn') {
    if (b.side[s].abilityUsed) return;
    b.side[s].abilityUsed = true;
  }
  note(b, 'ability', { side: s, card: c.id });
  run(b, s, c.ability.effects);
}

function startTurn(b) {
  b.turn++;
  const s = b.active;
  const me = b.side[s];
  me.maxEnergy = Math.min(b.rules.maxEnergy, me.maxEnergy + 1);
  me.energy = me.maxEnergy;
  if (b.turn === 2) me.energy++; // 나중에 시작한 쪽의 보상
  me.swapped = me.abilityUsed = false;
  for (const c of me.chars) c.guard = 0;
  const c = front(b, s);
  if (c.scorch) {
    note(b, 'scorch', { side: s, card: c.id, n: c.scorch });
    const n = c.scorch--;
    damage(b, s, c, n, true);
  }
  if (b.winner != null) return;
  draw(b, s, b.turn === 1 ? b.rules.draw - 1 : b.rules.draw); // 먼저 시작한 쪽은 첫 턴에 한 장 덜
  trigger(b, s, 'turnStart');
}

export function canPlay(b, id) {
  const c = b.info.get(id);
  return b.winner == null && c.cost <= b.side[b.active].energy && (c.kind === 'common' || c.cls === front(b, b.active).cls);
}
export function play(b, index) {
  const s = b.active;
  const me = b.side[s];
  const id = me.hand[index];
  if (!id || !canPlay(b, id)) return false;
  const c = b.info.get(id);
  me.hand.splice(index, 1);
  me.used.push(id);
  me.energy -= c.cost;
  note(b, 'play', { side: s, card: id });
  run(b, s, c.effects);
  return true;
}
export const canSwap = (b) => b.winner == null && !b.side[b.active].swapped && b.side[b.active].energy >= b.rules.swapCost && alive(bench(b, b.active));
export function swap(b) {
  if (!canSwap(b)) return false;
  b.side[b.active].energy -= b.rules.swapCost;
  b.side[b.active].swapped = true;
  change(b, b.active);
  return true;
}
export function endTurn(b) {
  if (b.winner != null) return;
  for (const c of b.side[b.active].chars) {
    c.heat = Math.max(0, c.heat - 1);
    c.tangle = Math.max(0, c.tangle - 1);
  }
  if (b.turn >= 80) { // 끝나지 않는 판 방지: 남은 체력이 많은 쪽
    const hp = b.side.map((x) => x.chars.reduce((n, c) => n + c.hp, 0));
    b.winner = hp[0] >= hp[1] ? 0 : 1;
    return;
  }
  b.active = 1 - b.active;
  startTurn(b);
}

/** 셈하기용 사본: 상대 손패와 양쪽 덱의 내용은 빼고 장수만 남김 */
export function blindCopy(b) {
  const me = b.active;
  return {
    ...b, blind: true, log: [],
    side: b.side.map((x, i) => ({ ...x, chars: x.chars.map((c) => ({ ...c })), hand: i === me ? [...x.hand] : [], handSize: b.blind ? x.handSize : x.hand.length, deck: [], used: [] })),
  };
}
