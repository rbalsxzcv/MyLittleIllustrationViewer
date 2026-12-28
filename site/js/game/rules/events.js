// 이벤트: 조건이 맞으면 장면을 예약하고, 그 시간대에 틀어 줌. 데이터에서 코드를 실행하지 않음 (정해 둔 효과만)
import { owed, pay } from './debt.js';
import { PHASES, addCard, removeCard, earn, repute, suspect } from './state.js';
import { addJob } from './foil.js';

const MAX_PER_PHASE = 2;
const FIXED = ['fixed_day', 'before_deadline'];
const COUNTED = { foil_success: 'foil_success', foil_fail: 'foil_fail', foil_count: 'foils', card_gained: 'gained', card_sold: 'sold', interest_paid: 'interest_paid', interest_missed: 'interest_missed' };
const LEVELS = ['money', 'suspicion', 'reputation'];

const fixedDay = (s, sch) => (sch.when === 'fixed_day' ? sch.day : s.settings.deadline - sch.days);

export function createEvents(g) {
  const ev = { queue: [], seen: {}, level: {}, active: null };
  for (const e of g.d.events) {
    if (!FIXED.includes(e.schedule.when)) continue;
    const day = fixedDay(g.s, e.schedule);
    if (day >= 1 && day <= g.s.settings.deadline) ev.queue.push({ id: e.id, day, phase: e.schedule.phase, fixed: true });
  }
  return ev;
}

export const statOf = (s, stat) => ({ money: s.money, debt: owed(s.debt), suspicion: s.suspicion, reputation: s.reputation, day: s.day, days_left: s.settings.deadline - s.day, foils: s.stats.foils, foil_success: s.stats.foil_success, foil_fail: s.stats.foil_fail, wins: s.stats.wins, interest_missed: s.stats.interest_missed })[stat] ?? 0;

const OPS = { '<': (a, b) => a < b, '<=': (a, b) => a <= b, '>': (a, b) => a > b, '>=': (a, b) => a >= b, '==': (a, b) => a === b, '!=': (a, b) => a !== b };
export function check(s, c) {
  if (!c) return true;
  if (c.all) return c.all.every((x) => check(s, x));
  if (c.any) return !c.any.length || c.any.some((x) => check(s, x));
  if (c.flag) return (s.flags[c.flag] ?? false) === (c.value ?? true);
  if (c.seen) return !!s.ev.seen[c.seen] === (c.value ?? true);
  return !!OPS[c.op]?.(statOf(s, c.stat), c.value);
}

/** 이 일이 이벤트의 방아쇠에 맞는지 */
function matches(s, e, type, info) {
  const t = e.trigger;
  if (t.type !== type) return false;
  if (COUNTED[type]) {
    const n = s.stats[COUNTED[type]];
    if (t.card && t.card !== info.card) return false;
    return !t.count || (e.repeat === 'always' ? n % t.count === 0 : n >= t.count);
  }
  if (LEVELS.includes(type)) {
    // 값이 선을 넘는 순간에만
    const now = !!OPS[t.op ?? '>=']?.(statOf(s, type), t.value ?? 0);
    const before = s.ev.level[e.id] ?? false;
    s.ev.level[e.id] = now;
    return now && !before;
  }
  if (type === 'flag') return t.key === info.key && (t.value ?? true) === info.value;
  if (type === 'choice') return t.event === info.event && (!t.node || t.node === info.node) && (t.option == null || t.option === info.option);
  if (type === 'tournament') return (!t.result || t.result === info.result) && (!t.tier || t.tier === info.tier);
  return true;
}

function schedule(s, e) {
  const { when, phase, days = 1 } = e.schedule;
  let day = s.day + (when === 'next_day' ? 1 : when === 'days_later' ? days : 0);
  if (day === s.day && (PHASES.indexOf(phase) < PHASES.indexOf(s.phase) || (phase === s.phase && s.opened))) day++; // 이미 지난 시간대 → 다음 날
  if (day > s.settings.deadline) return;
  s.ev.queue.push({ id: e.id, day, phase });
}

export function fire(g, type, info = {}) {
  const { s, d } = g;
  if (!s.ev) return;
  for (const e of d.events) {
    if (FIXED.includes(e.schedule.when) || !matches(s, e, type, info)) continue;
    if (e.repeat !== 'always' && (s.ev.seen[e.id] || s.ev.queue.some((q) => q.id === e.id))) continue;
    if (s.ev.queue.some((q) => q.id === e.id && q.day > s.day) || !check(s, e.conditions)) continue;
    schedule(s, e);
  }
}

/** 지금 시간대에 틀 장면들. 날짜 고정은 미루지 않고 먼저, 나머지는 우선순위대로 (합쳐서 최대 2개, 넘치면 다음 날) */
export function takeDue(g) {
  const { s, d } = g;
  const now = s.ev.queue.filter((q) => q.day === s.day && q.phase === s.phase);
  const rest = s.ev.queue.filter((q) => !now.includes(q) && (q.day > s.day || (q.day === s.day && PHASES.indexOf(q.phase) > PHASES.indexOf(s.phase))));
  const ready = now.map((q) => ({ q, e: d.events.find((x) => x.id === q.id) })).filter(({ e }) => e && check(s, e.conditions));
  const byPriority = (a, b) => (b.e.priority ?? 0) - (a.e.priority ?? 0);
  const fixed = ready.filter((x) => x.q.fixed).sort(byPriority);
  const free = ready.filter((x) => !x.q.fixed).sort(byPriority);
  const room = Math.max(0, MAX_PER_PHASE - fixed.length);
  for (const { q } of free.slice(room)) if (s.day + 1 <= s.settings.deadline) rest.push({ ...q, day: s.day + 1 });
  s.ev.queue = rest;
  return [...fixed, ...free.slice(0, room)].map((x) => x.e.id);
}

// ── 장면 진행: 고른 효과와 다음 자리를 한꺼번에 저장하므로 중간에 꺼도 두 번 받지 않음 ──
export const eventOf = (d, id) => d.events.find((e) => e.id === id);
export function begin(g, id) {
  const e = eventOf(g.d, id);
  g.s.ev.seen[id] = (g.s.ev.seen[id] ?? 0) + 1;
  move(g, id, e.start);
}
function move(g, id, to) {
  const node = eventOf(g.d, id)?.nodes[to];
  g.s.ev.active = !node || node.type === 'end' ? null : { id, node: to };
}
export function currentNode(g) {
  const a = g.s.ev.active;
  const e = a && eventOf(g.d, a.id);
  const node = e?.nodes[a.node];
  if (!node) return (g.s.ev.active = null);
  return { event: e, node, options: node.type === 'choice' ? node.options.map((o, index) => ({ ...o, index })).filter((o) => check(g.s, o.if)) : [] };
}
export function next(g, option = null) {
  const c = currentNode(g);
  if (!c) return;
  const a = g.s.ev.active;
  if (c.node.type !== 'choice') return move(g, a.id, c.node.next);
  const o = c.options.find((x) => x.index === option);
  if (!o) {
    if (!c.options.length) g.s.ev.active = null; // 고를 수 있는 것이 없으면 장면을 끝냄
    return;
  }
  move(g, a.id, o.next);
  for (const x of o.effects ?? []) apply(g, x);
  fire(g, 'choice', { event: a.id, node: a.node, option });
}

const EFFECTS = {
  money: (g, x) => earn(g, 'event', Math.max(-g.s.money, x.value)),
  debt: (g, x) => {
    if (x.value < 0) pay(g.s.debt, -x.value);
    else g.s.debt.principal += x.value;
  },
  suspicion: (g, x) => suspect(g, x.value),
  reputation: (g, x) => repute(g, x.value),
  card: (g, x) => addCard(g, { card: x.card, finish: x.finish, genuine: x.genuine !== false, quality: x.quality ?? 1 }),
  lose_card: (g, x) => {
    const c = g.s.cards.find((i) => i.card === x.card && !i.starter);
    if (c) removeCard(g, c.uid);
  },
  tool: (g, x) => {
    const t = g.d.balance.tools.find((y) => y.key === x.key);
    if (t) g.s.tools[x.key] = Math.min(t.prices.length, g.s.tools[x.key] + 1);
  },
  flag: (g, x) => {
    g.s.flags[x.key] = x.value ?? true;
    fire(g, 'flag', { key: x.key, value: x.value ?? true });
  },
  job: (g, x) => addJob(g, { card: x.card, to: x.finish, fee: x.fee, days: x.days }),
  schedule: (g, x) => {
    const e = eventOf(g.d, x.event);
    const day = g.s.day + Math.max(0, x.days ?? 0);
    if (e && day <= g.s.settings.deadline) schedule(g.s, { id: e.id, schedule: { when: 'days_later', days: Math.max(0, x.days ?? 0), phase: x.phase ?? e.schedule.phase } });
  },
  ending: (g, x) => { g.s.ended = { key: 'event', title: String(x.title ?? ''), text: String(x.text ?? '') }; },
};
export const EFFECT_TYPES = Object.keys(EFFECTS);
export function apply(g, x) {
  EFFECTS[x.type]?.(g, x);
}
