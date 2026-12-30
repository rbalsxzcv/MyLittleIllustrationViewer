// 실행: node --test dev/tests/js/  (패키지 없음)
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRng } from '../../../site/js/game/rng.js';
import { normalizeFinish, planJob, gradeJob, canDepth } from '../../../site/js/game/finish.js';
import { W, H, resample, rectLine, guideFromLines, patternGuide, outlineGuide } from '../../../site/js/game/foiling/guides.js';
import { thin, spread } from '../../../site/js/game/foiling/thin.js';
import { createTrace, addStroke, coverage, scoreTrace, scoreAlign, scoreBubbles } from '../../../site/js/game/foiling/score.js';
import { createBubbles, push, settle, remaining } from '../../../site/js/game/foiling/bubbles.js';

const json = (p) => JSON.parse(readFileSync(new URL(`../../../site/${p}`, import.meta.url), 'utf8'));
const data = json('data/game/finishes.json');
const rarities = json('rarities.json');
const patterns = json('data/game/patterns.json').patterns;
const outlines = json('data/game/outlines.json');
const T = data.tasks;

const guides = {
  ...Object.fromEntries(patterns.map((p) => [p.key, patternGuide(p)])),
  border: guideFromLines([rectLine({ x: 5, y: 5, w: 90, h: 117 })]),
  outline: outlineGuide(outlines.sample_knight, { x: 0, y: 0, w: W, h: H }),
};
const tolOf = (k) => (k === 'outline' ? T.cut.tolerance : T.trace.tolerance);

/** 길의 점을 순서대로 따라감. 끊긴 곳에서는 손을 뗌 */
function follow(guide, tol, shake) {
  const s = createTrace(guide, tol);
  for (let i = 1; i < guide.pts.length; i++) {
    const [a, b] = [guide.pts[i - 1], guide.pts[i]];
    if (Math.hypot(a[0] - b[0], a[1] - b[1]) > 3) continue;
    addStroke(s, shake(a, i - 1), shake(b, i));
  }
  return scoreTrace(s).score;
}
function zigzag(guide, tol, gap) {
  const s = createTrace(guide, tol);
  let p = [2, 2];
  for (let y = 2, side = 1; y < H; y += gap, side = -side) {
    const q = [side > 0 ? W - 2 : 2, y];
    addStroke(s, p, q);
    p = q;
  }
  return scoreTrace(s).score;
}

test('시드가 같으면 난수도 같음', () => {
  const [a, b] = [createRng(7), createRng(7)];
  for (let i = 0; i < 50; i++) assert.equal(a.next(), b.next());
  assert.notEqual(createRng(7).next(), createRng(8).next());
});

test('포일 단계는 rarities.json의 키만 쓰고, 문양 이름은 patterns.json에 있음', () => {
  const foil = data.axes.find((a) => a.key === 'foil');
  assert.deepEqual(new Set([foil.default, ...foil.levels.map((l) => l.key)]), new Set(rarities.map((r) => r.key)));
  const known = new Set(patterns.map((p) => p.key));
  for (const t of foil.levels.flatMap((l) => l.tasks)) for (const p of t.patterns ?? []) assert.ok(known.has(p), p);
});

test('의뢰는 바뀌는 축만, 순서대로', () => {
  const steps = planJob({}, { foil: 'rainbow', text: 'particle', depth: true }, data);
  assert.deepEqual(steps.map((s) => s.axis), ['foil', 'text', 'depth']);
  assert.deepEqual(steps[0].tasks.map((t) => t.type), ['align', 'align', 'bubble']);
  assert.equal(steps[1].from.foil, 'rainbow');
  assert.equal(steps[2].to.text, 'particle');
  assert.deepEqual(planJob({}, {}, data), []);
  assert.deepEqual(normalizeFinish({ foil: 'holo' }, data), { foil: 'holo', text: 'none', effect: 'none', depth: false, back: 'plain' });
});

test('마스크나 윤곽선이 없으면 입체 불가', () => {
  assert.equal(canDepth({ mask: 'a' }, outlines.sample_knight), true);
  assert.equal(canDepth({ mask: null }, outlines.sample_knight), false);
  assert.equal(canDepth({ mask: 'a' }, undefined), false);
});

test('판정', () => {
  const g = data.grades;
  assert.equal(gradeJob([95, 92], g).grade, 'perfect');
  assert.equal(gradeJob([95, 62], g).grade, 'pass');
  assert.equal(gradeJob([100, 100, g.floor - 1], g).grade, 'fail');
  assert.equal(gradeJob([], g).grade, 'fail');
});

test('같은 간격으로 나누기', () => {
  const r = resample([[0, 0], [3.5, 0], [3.5, 3.5]], 1);
  assert.equal(r.length, 8);
  assert.deepEqual(r[4], [3.5, 0.5]);
});

for (const [name, guide] of Object.entries(guides)) {
  const tol = tolOf(name);
  test(`${name}: 잘 그으면 완벽, 조금 떨리면 통과, 문지르면 실패`, () => {
    assert.ok(follow(guide, tol, (p) => p) >= data.grades.perfect);
    const wobble = (p, i) => [p[0] + Math.sin(i / 5) * tol * 0.8, p[1] + Math.cos(i / 6) * tol * 0.8];
    assert.ok(follow(guide, tol, wobble) >= data.grades.pass, `떨림 ${follow(guide, tol, wobble)}`);
    for (const gap of [2, 4, 6, 9, 13, 20]) for (const k of [1, data.assist.tolerance]) assert.ok(zigzag(guide, tol * k, gap) < data.grades.pass, `간격 ${gap}, ×${k}: ${zigzag(guide, tol * k, gap)}`);
  });
  test(`${name}: 반만 그으면 실패, 30초 안에 그을 길이`, () => {
    const half = { ...guide, pts: guide.pts.slice(0, guide.pts.length / 2) };
    const s = createTrace(guide, tol);
    for (let i = 1; i < half.pts.length; i++) addStroke(s, half.pts[i - 1], half.pts[i]);
    assert.ok(scoreTrace(s).score < data.grades.pass);
    assert.ok(guide.length < 420, `${guide.length}`);
  });
}

test('윤곽: 인물 안쪽을 파먹으면 더 큰 감점', () => {
  const g = { pts: Array.from({ length: 41 }, (_, i) => [30 + i, 30]), length: 40, poly: [[30, 30], [70, 30], [70, 80], [30, 80]] };
  const run = (dy) => {
    const s = createTrace(g, 3);
    addStroke(s, [30, 30], [70, 30]);
    addStroke(s, [45, 30 + dy], [55, 30 + dy]);
    return scoreTrace(s).score;
  };
  assert.ok(run(8) < run(-8));
});

test('윤곽선은 그림 창 밖으로 나가지 않음', () => {
  const rect = { x: 5, y: 5, w: 90, h: 117 };
  for (const [x, y] of outlineGuide(outlines.sample_knight, rect).pts) assert.ok(x >= 5 && x <= 95 && y >= 5 && y <= 122);
});

test('글자 획의 가운데 선', () => {
  const [w, h] = [40, 20];
  const src = new Uint8Array(w * h);
  for (let y = 7; y < 14; y++) for (let x = 4; x < 36; x++) src[y * w + x] = 1;
  const pts = spread(thin(src, w, h), w, h, 2);
  assert.ok(pts.length >= 10);
  for (const [, y] of pts) assert.ok(Math.abs(y - 10) <= 2);
});

test('필름 맞추기 점수', () => {
  assert.equal(scoreAlign({ x: 0, y: 0, angle: 0 }, T.align).score, 100);
  assert.ok(scoreAlign({ x: 0.6, y: 0.5, angle: 0.6 }, T.align).score >= data.grades.perfect);
  assert.ok(scoreAlign({ x: 14, y: 0, angle: 7 }, T.align).score < data.grades.floor); // 시작 자리 그대로면 실패
});

const region = { x: 0, y: 0, w: W, h: H };
function sweep(s, speed, passes = 1) {
  const dt = 1 / 60;
  for (let n = 0; n < passes; n++) {
    for (let y = 6; y < H; y += 8) {
      for (const dir of [1, -1]) {
        for (let d = 0; d < 56; d += speed * dt) {
          push(s, { x: 50 + dir * d, y, dx: dir * speed * dt, dy: 0, speed }, T.bubble);
          settle(s, dt);
        }
      }
    }
  }
}

test('기포: 차분히 밀면 다 빠지고 주름이 없음', () => {
  for (const seed of [1, 2, 3, 4, 5]) {
    const s = createBubbles(createRng(seed), T.bubble.full, region);
    assert.equal(s.list.length, T.bubble.full.count);
    sweep(s, 110, 2);
    const r = scoreBubbles({ left: remaining(s), wrinkles: s.wrinkles.length });
    assert.equal(s.wrinkles.length, 0);
    assert.ok(r.score >= data.grades.perfect, `시드 ${seed}: ${r.score}`);
  }
});

test('기포: 너무 빠르면 주름, 가만두면 실패', () => {
  const s = createBubbles(createRng(1), T.bubble.full, region);
  assert.equal(scoreBubbles({ left: remaining(s), wrinkles: 0 }).score, 0);
  sweep(s, 700);
  assert.ok(s.wrinkles.length >= 6);
  assert.ok(scoreBubbles({ left: remaining(s), wrinkles: s.wrinkles.length }).score < data.grades.pass);
});

test('기포: 닿으면 합쳐지고 넓이는 그대로', () => {
  const s = createBubbles(createRng(1), { count: 0, minR: 1, maxR: 1 }, region);
  s.list = [{ x: 50, y: 50, r: 3, vx: 0, vy: 0 }, { x: 53, y: 50, r: 4, vx: 0, vy: 0 }];
  settle(s, 1 / 60);
  assert.equal(s.list.length, 1);
  assert.ok(Math.abs(s.list[0].r - 5) < 1e-9);
});

test('기포: 테두리 필름에서는 창 안쪽으로 못 들어감', () => {
  const hole = { x: 9, y: 9, w: 82, h: 107 };
  const s = createBubbles(createRng(3), T.bubble.frame, region, hole);
  assert.equal(s.list.length, T.bubble.frame.count);
  s.list = [{ x: 8, y: 60, r: 3, vx: 0, vy: 0 }];
  for (let i = 0; i < 30; i++) {
    push(s, { x: s.list[0].x - 1, y: 60, dx: 1, dy: 0, speed: 60 }, T.bubble);
    settle(s, 1 / 60);
    assert.ok(s.list[0].x <= hole.x);
  }
});

test('coverage는 0..1', () => {
  const s = createTrace(guides.grid, 3);
  assert.equal(coverage(s), 0);
  for (let i = 1; i < guides.grid.pts.length; i++) addStroke(s, guides.grid.pts[i - 1], guides.grid.pts[i]);
  assert.equal(coverage(s), 1);
});
