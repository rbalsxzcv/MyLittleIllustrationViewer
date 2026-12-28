// 포일링 의뢰: 만들기, 맡기, 끝내기, 대가
import { normalizeFinish, planJob, canDepth } from '../finish.js';
import { cardOf, valueOf, genuineCombo, forgeryRisk, difficulty } from './value.js';
import { earn, repute, suspect, discover, nightSlots } from './state.js';
import { fire } from './events.js';

const plain = (d) => normalizeFinish({}, d.finishes);
const asItem = (card, finish, genuine = true, quality = 1) => ({ card, finish, genuine, quality });

/** 입체를 할 수 있는 카드인지. artOf는 화면 쪽에서 준 그림 정보 */
export const depthOk = (d, cardId) => canDepth(d.artOf(cardId), d.outlines[d.artOf(cardId).id]);

/** 손님이 원하는 마감. 맡은 횟수가 늘수록 축이 많아지고 어려워짐 */
export function wish(g, cardId) {
  const { s, d, r } = g;
  const stage = [...d.balance.foil.stages].reverse().find((x) => s.stats.foils >= x.jobs);
  const from = plain(d);
  // 절반쯤은 진짜로 있는 조합을 원함 (들킬 위험이 낮은 의뢰)
  const real = d.finishes.genuine.filter((x) => (!x.finish.depth || depthOk(d, cardId)) && difficulty(d, from, x.finish) > 0 && difficulty(d, from, x.finish) <= stage.hard);
  if (real.length && r.chance(d.balance.foil.realWish)) return { ...r.pick(real.slice(-4)).finish };
  for (let tries = 0; tries < 60; tries++) {
    const n = r.int(...stage.axes);
    const to = { ...from };
    for (const a of r.shuffle(d.finishes.axes).slice(0, n)) {
      const levels = a.levels.filter((l) => l.tasks.length && (a.key !== 'depth' || depthOk(d, cardId)));
      if (levels.length) to[a.key] = r.pick(levels).key;
    }
    const hard = difficulty(d, from, to);
    if (hard > 0 && hard <= stage.hard) return to;
  }
  const foil = d.finishes.axes[0];
  return { ...from, [foil.key]: foil.levels.find((l) => l.tasks.length).key };
}

/** 맡기 전에 보여 줄 조건 */
export function quote(g, cardId, to, from = plain(g.d)) {
  const { s, d } = g;
  const before = valueOf(s, d, asItem(cardId, from));
  const after = valueOf(s, d, asItem(cardId, to), {});
  const fee = Math.round((d.balance.foil.feeBase + (after - before) * d.balance.foil.feeRate) / 1000) * 1000;
  return { fee, penalty: before, hard: difficulty(d, from, to), combo: genuineCombo(d, to), risk: forgeryRisk(d, asItem(cardId, to, false, 1)), tasks: planJob(from, to, d.finishes).flatMap((x) => x.tasks) };
}

export function addJob(g, { card, to, fee, days = 3, undercover = false, who = null }) {
  const { s, d } = g;
  if (!cardOf(d, card)) return null;
  const goal = normalizeFinish(to, d.finishes);
  if (goal.depth && !depthOk(d, card)) goal.depth = false;
  const q = quote(g, card, goal);
  if (!q.tasks.length) return null;
  const job = { id: s.nextId++, card, from: plain(d), to: goal, fee: fee ?? q.fee, penalty: q.penalty, due: Math.min(s.settings.deadline, s.day + days), undercover, who };
  s.jobs.push(job);
  return job;
}

/** 의뢰 손님을 받아들임. 위장 감별관이면 그 자리에서 들킴 */
export function acceptFoil(g, c) {
  if (c.undercover) {
    suspect(g, g.d.balance.suspicion.accepted);
    return { caught: true };
  }
  return { job: addJob(g, { card: c.card, to: c.to, fee: c.fee, days: c.days, who: c.look }) };
}

export const filmCost = (g, from, to) => planJob(from, to, g.d.finishes).length * g.d.balance.foil.film;
export const canWork = (g) => g.s.phase === 'night' && g.s.foilsTonight < nightSlots(g);

const qualityOf = (g, grade, score) => {
  const [lo, hi] = g.d.balance.foil.quality[grade];
  const { perfect, pass } = g.d.finishes.grades;
  const t = grade === 'perfect' ? (score - perfect) / (100 - perfect) : (score - pass) / (perfect - pass);
  return Math.round((lo + (hi - lo) * Math.min(1, Math.max(0, t))) * 100) / 100;
};

/** 작업이 끝난 뒤. job이 있으면 의뢰, uid가 있으면 내 카드 */
export function finishFoil(g, { job = null, uid = null, to }, { grade, score }) {
  const { s, d } = g;
  const b = d.balance;
  const mine = uid != null ? s.cards.find((c) => c.uid === uid) : null;
  s.foilsTonight++;
  s.stats.foils++;
  earn(g, 'film', -Math.min(s.money, filmCost(g, job ? job.from : mine.finish, to)));
  const ok = grade !== 'fail';
  const quality = ok ? qualityOf(g, grade, score) : 0;
  const item = asItem(job ? job.card : mine.card, to, false, quality);
  const out = { ok, quality, fee: 0, tip: 0, penalty: 0 };
  suspect(g, b.suspicion.job + (ok ? (genuineCombo(d, to) ? 0 : b.suspicion.forged) + Math.max(0, 1 - quality) * b.suspicion.quality : 0));
  if (job) {
    s.jobs = s.jobs.filter((j) => j.id !== job.id);
    if (ok) {
      out.fee = job.fee;
      out.tip = grade === 'perfect' ? Math.round((job.fee * b.foil.perfectTip) / 100) * 100 : 0;
      discover(g, item);
    } else out.penalty = job.penalty;
    earn(g, 'foil', out.fee + out.tip - out.penalty);
  } else if (ok) {
    Object.assign(mine, { finish: to, genuine: false, quality });
    discover(g, mine);
  } else {
    s.cards = s.cards.filter((c) => c.uid !== uid);
    s.deck = s.deck.filter((u) => u !== uid);
  }
  repute(g, job || ok ? (job ? b.reputation[grade] : 0) : 0);
  s.stats[ok ? 'foil_success' : 'foil_fail']++;
  if (job || ok) fire(g, ok ? 'foil_success' : 'foil_fail', { card: item.card });
  fire(g, 'foil_count', { card: item.card });
  return out;
}

/** 기한을 넘긴 의뢰: 카드를 돌려주고 평판이 깎임 */
export function expireJobs(g) {
  const late = g.s.jobs.filter((j) => j.due <= g.s.day);
  g.s.jobs = g.s.jobs.filter((j) => j.due > g.s.day);
  if (late.length) repute(g, late.length * g.d.balance.reputation.late);
  return late;
}
