// 카드 마감(포일 5축) 규칙. 축, 단계, 작업 순서는 모두 data/game/finishes.json에서 옴

/** 빠진 축을 기본값으로 채운 새 마감 */
export function normalizeFinish(finish, data) {
  const out = {};
  for (const a of data.axes) out[a.key] = finish?.[a.key] ?? a.default;
  return out;
}

/** 한 축에서 그 단계로 가는 데 필요한 작업 (없으면 빈 배열) */
export function tasksFor(axisKey, level, data) {
  const axis = data.axes.find((a) => a.key === axisKey);
  return axis?.levels.find((l) => l.key === level)?.tasks ?? [];
}

/**
 * 의뢰 → 축별 작업 목록. 바뀌는 축만 나옴
 * @returns {{axis:string, from:object, to:object, tasks:object[]}[]}
 */
export function planJob(from, to, data) {
  let now = normalizeFinish(from, data);
  const goal = normalizeFinish(to, data);
  const steps = [];
  for (const { key } of data.axes) {
    if (now[key] === goal[key]) continue;
    const tasks = tasksFor(key, goal[key], data).flatMap((t) => Array.from({ length: t.repeat ?? 1 }, (_, i) => ({ ...t, round: i })));
    if (!tasks.length) continue;
    const next = { ...now, [key]: goal[key] };
    steps.push({ axis: key, from: now, to: next, tasks });
    now = next;
  }
  return steps;
}

/** 입체는 인물 마스크와 윤곽선이 모두 있는 카드만 */
export const canDepth = (card, outline) => !!(card.mask && outline?.lines?.length);

/** 작업 점수들 → 판정. 하나라도 바닥 점수보다 낮으면 실패 */
export function gradeJob(scores, { perfect, pass, floor }) {
  if (!scores.length) return { score: 0, grade: 'fail' };
  const score = Math.round(scores.reduce((a, b) => a + b, 0) / scores.length);
  const grade = Math.min(...scores) < floor || score < pass ? 'fail' : score >= perfect ? 'perfect' : 'pass';
  return { score, grade };
}
