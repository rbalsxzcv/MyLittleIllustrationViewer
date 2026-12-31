// 의뢰 조건: 맡기 전(낮의 쪽지)과 작업대(밤)에서 똑같이 보여 줌
import { h } from '../dom.js';
import { T } from '../text.js';
import { won, itemCard, openCard } from '../parts.js';
import { kindOf } from '../foiling/tasks.js';

/** 받을 돈, 물어 줄 돈, 기한, 난이도, 조합, 들킬 위험 */
export function terms(job, q) {
  const hard = Math.min(5, Math.ceil(q.hard / 2));
  const row = (k, v, cls) => h('div', {}, h('dt', {}, k), h('dd', { class: cls }, v));
  return h('dl', {},
    row(T.day.fee, won(job.fee), 'is-good'), row(T.day.penalty, won(job.penalty)), row(T.day.due, job.days),
    row(T.day.hard, `${'●'.repeat(hard)}${'○'.repeat(5 - hard)}`),
    row(T.day.combo, q.combo ? T.day.real(q.combo.name) : T.day.fake), row(T.day.risk, T.day.risks[q.risk < 0.2 ? 0 : q.risk < 0.45 ? 1 : 2]));
}
export const steps = (q) => h('p', { class: 'order-steps' }, `${T.day.steps}: ${q.tasks.map((t) => T.tasks[kindOf(t)].name).join(' → ')}`);
/** 좁은 대사판용: 순서 대신 같은 작업을 묶어 몇 번인지 */
export function stepCounts(q) {
  const n = new Map();
  for (const t of q.tasks) n.set(kindOf(t), (n.get(kindOf(t)) ?? 0) + 1);
  return h('p', { class: 'order-steps' }, `${T.day.steps}: ${[...n].map(([k, x]) => T.tasks[k].name + (x > 1 ? ` ×${x}` : '')).join(', ')}`);
}
function wanted(g, job) {
  const item = { card: job.card, finish: job.to, genuine: false, quality: 1 };
  return h('button', { type: 'button', class: 'order-card', onclick: () => openCard(g, item) }, itemCard(g.d, item).el);
}
export const order = (g, job, q) => h('div', { class: 'order-grid' }, wanted(g, job), terms(job, q), steps(q));
