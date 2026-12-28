// 미니게임 네 가지. 공통 모양: { draw, step?, down?, move?, up?, progress(), result(), controls? }
// 좌표는 모두 카드 단위 (폭 100). 채점은 score.js, 기포 움직임은 bubbles.js
import { h } from '../dom.js';
import { T } from '../text.js';
import { W, H, rectLine, guideFromLines, patternGuide, outlineGuide } from './guides.js';
import { createTrace, addStroke, coverage, scoreTrace, scoreAlign, scoreBubbles } from './score.js';
import { createBubbles, push, settle, remaining } from './bubbles.js';
import { letterGuide } from './letters.js';

const AUTO_DONE = 0.985;
const TAU = Math.PI * 2;

/** 이 작업의 이름표 (문구와 설정을 찾는 키) */
export const kindOf = (spec) => (spec.type === 'trace' ? spec.guide : spec.type);

export function createTask(spec, env) {
  return { align, bubble, cut, trace }[spec.type](spec, env);
}

// ── 따라 긋기 ──
function traceNote(r) {
  if (r.coverage < 0.9) return T.notes.coverage;
  if (r.overflow > 0.08) return T.notes.overflow;
  if (r.waste > 0.05) return T.notes.waste;
  if (r.drift > 0.42) return T.notes.drift;
  return T.notes.good;
}

/** 긋기와 자르기가 함께 쓰는 틀. rope > 0이면 칼이 손보다 그만큼 뒤에서 끌려옴 */
function liner(guide, tol, { bench, finish, band, rope = 0, glyph, glyphRect }) {
  const s = createTrace(guide, tol);
  const strokes = [];
  let hand = null;
  let tip = null;
  const dot = Math.min(0.5, tol * 0.17);
  const shown = band ?? tol * 1.25;
  return {
    lens: true,
    guide,
    lensAt: () => tip,
    progress: () => coverage(s),
    label: () => T.bench.percent(Math.round(coverage(s) * 100)),
    result() {
      const r = scoreTrace(s);
      return { score: r.score, note: traceNote(r) };
    },
    at: () => tip ?? [W / 2, H / 2],
    down(p) {
      hand = p;
      tip = p;
      strokes.push([p]);
      bench.reveal(addStroke(s, p, [p[0] + 0.01, p[1]]).map((i) => guide.pts[i]), shown);
    },
    move(p) {
      if (!hand) return;
      hand = p;
      const d = Math.hypot(p[0] - tip[0], p[1] - tip[1]);
      if (d <= Math.max(rope, 0.05)) return;
      const k = (d - rope) / d;
      const next = [tip[0] + (p[0] - tip[0]) * k, tip[1] + (p[1] - tip[1]) * k];
      const fresh = addStroke(s, tip, next);
      tip = next;
      strokes.at(-1).push(next);
      bench.reveal(fresh.map((i) => guide.pts[i]), shown);
      if (coverage(s) >= AUTO_DONE) finish();
    },
    up() { hand = null; },
    draw(ctx, inLens) {
      if (inLens && glyph) ctx.drawImage(glyph, glyphRect.x, glyphRect.y, glyphRect.w, glyphRect.h);
      // 남은 길: 어떤 그림 위에서도 보이게 어두운 테두리 + 밝은 점
      for (const [color, r] of [['rgb(14 10 26 / .85)', dot * 1.9], ['#fff6d8', dot]]) {
        ctx.fillStyle = color;
        ctx.beginPath();
        guide.pts.forEach(([x, y], i) => {
          if (s.hit[i] || i % 2) return;
          ctx.moveTo(x + r, y);
          ctx.arc(x, y, r, 0, TAU);
        });
        ctx.fill();
      }
      ctx.lineCap = ctx.lineJoin = 'round';
      for (const [color, w] of rope ? [['rgb(10 6 20 / .8)', 0.9], ['#fff', 0.3]] : [['rgb(255 246 216 / .55)', tol * 0.3]]) {
        ctx.strokeStyle = color;
        ctx.lineWidth = w;
        ctx.beginPath();
        for (const line of strokes) line.forEach(([x, y], i) => (i ? ctx.lineTo(x, y) : ctx.moveTo(x, y)));
        ctx.stroke();
      }
      if (!tip) return;
      if (rope && hand) {
        ctx.strokeStyle = 'rgb(255 246 216 / .7)';
        ctx.lineWidth = 0.35;
        ctx.beginPath();
        ctx.moveTo(...tip);
        ctx.lineTo(...hand);
        ctx.stroke();
      }
      const r = Math.max(tol * 0.42, 0.35);
      ctx.strokeStyle = '#1a1206';
      ctx.lineWidth = r * 0.5;
      ctx.beginPath();
      ctx.arc(...tip, r, 0, TAU);
      ctx.stroke();
      ctx.strokeStyle = '#ffd77a';
      ctx.lineWidth = r * 0.25;
      ctx.stroke();
    },
  };
}

function trace(spec, env) {
  const { bench, conf, ease, rng, patterns } = env;
  if (spec.guide === 'letters') {
    const node = bench.after.el.querySelector(spec.of === 'mark' ? '.fc-mark' : '.fc-name');
    // 먼저 대강의 자리를 확대하고, 확대한 크기에서 획을 읽음
    bench.focus(letterGuide(bench, node, conf.letters).rect);
    const g = letterGuide(bench, node, conf.letters);
    return liner(g.guide, g.tol * ease, { ...env, band: g.tol * 1.3, glyph: g.glyph, glyphRect: g.rect });
  }
  if (spec.guide === 'border') {
    const full = bench.rarity.layout === 'full';
    const m = conf.trace.inset;
    const rect = full ? { x: m, y: m, w: W - m * 2, h: H - m * 2 } : bench.artRect();
    return liner(guideFromLines([rectLine(rect)]), conf.trace.tolerance * ease, { ...env, band: 5 });
  }
  const key = spec.pattern ?? rng.pick(spec.patterns ?? patterns.map((p) => p.key));
  return liner(patternGuide(patterns.find((p) => p.key === key)), conf.trace.tolerance * ease, { ...env, band: 4.5 });
}

function cut(spec, env) {
  const guide = outlineGuide(env.outline, env.bench.artRect(), env.bench.artY());
  return liner(guide, env.conf.cut.tolerance * env.ease, { ...env, rope: env.conf.cut.rope, band: 6 });
}

// ── 필름 맞추기 ──
function align(spec, { bench, conf, ease, rng, finish }) {
  const c = conf.align;
  const film = {
    x: rng.sign() * rng.range(...c.startMove),
    y: rng.sign() * rng.range(...c.startMove) * 0.7,
    angle: rng.sign() * rng.range(...c.startTurn),
  };
  let grab = null;
  let time = 0;
  const box = bench.rarity.region === 'window' ? bench.artRect() : { x: 1.5, y: 1.5, w: W - 3, h: H - 3 };
  const mid = [box.x + box.w / 2, box.y + box.h / 2];

  // 다이얼: 옆으로 끌면 필름이 돌아감
  const PX_PER_DEG = 7;
  const strip = h('i', { class: 'dial-strip' });
  const dial = h('div', { class: 'dial', role: 'slider', tabindex: '0', 'aria-label': T.bench.dial, 'aria-valuemin': -30, 'aria-valuemax': 30, title: T.bench.dialKeys }, strip, h('i', { class: 'dial-pin' }));
  const turn = (deg) => {
    film.angle = Math.min(30, Math.max(-30, film.angle + deg));
    strip.style.backgroundPositionX = `calc(50% + ${film.angle * PX_PER_DEG}px)`;
    dial.setAttribute('aria-valuenow', film.angle.toFixed(1));
  };
  turn(0);
  let dx = null;
  dial.addEventListener('pointerdown', (e) => {
    dial.setPointerCapture(e.pointerId);
    dx = e.clientX;
    task.onTouch?.();
  });
  dial.addEventListener('pointermove', (e) => {
    if (dx == null) return;
    turn((e.clientX - dx) / PX_PER_DEG);
    dx = e.clientX;
  });
  for (const k of ['pointerup', 'pointercancel']) dial.addEventListener(k, () => (dx = null));
  dial.addEventListener('keydown', (e) => {
    const step = { ArrowLeft: -0.3, ArrowRight: 0.3 }[e.key];
    if (!step) return;
    e.preventDefault();
    task.onTouch?.();
    turn(step);
  });

  const hatch = (ctx, angle) => {
    // 카드와 필름에 같은 간격의 줄무늬. 어긋나면 물결이 일고, 겹치면 가라앉음
    ctx.save();
    ctx.beginPath();
    ctx.rect(box.x, box.y, box.w, box.h);
    ctx.clip();
    ctx.translate(...mid);
    ctx.rotate(angle);
    ctx.beginPath();
    for (let x = -120; x <= 120; x += 2.4) {
      ctx.moveTo(x, -120);
      ctx.lineTo(x, 120);
    }
    ctx.stroke();
    ctx.restore();
  };
  const corners = (ctx, color, width) => {
    const L = 9;
    const { x, y, w, h: ht } = box;
    ctx.strokeStyle = color;
    ctx.lineWidth = width;
    ctx.lineCap = 'butt';
    ctx.beginPath();
    for (const [cx, cy, sx, sy] of [[x, y, 1, 1], [x + w, y, -1, 1], [x, y + ht, 1, -1], [x + w, y + ht, -1, -1]]) {
      ctx.moveTo(cx + sx * L, cy + sy * 4);
      ctx.lineTo(cx + sx * 4, cy + sy * 4);
      ctx.lineTo(cx + sx * 4, cy + sy * L);
    }
    ctx.stroke();
  };
  const slant = spec.round ? -0.6 : 0.6;
  const task = {
    controls: dial,
    film,
    doneLabel: T.bench.attach,
    progress: () => null,
    label: () => '',
    result() {
      const { score } = scoreAlign(film, { move: c.move * ease, turn: c.turn * ease });
      return { score, note: score >= 90 ? T.notes.good : T.notes.offset };
    },
    at: () => mid,
    step(dt) { time += dt; },
    down(p) { grab = p; },
    move(p) {
      if (!grab) return;
      film.x = Math.min(40, Math.max(-40, film.x + p[0] - grab[0]));
      film.y = Math.min(50, Math.max(-50, film.y + p[1] - grab[1]));
      grab = p;
    },
    up() { grab = null; },
    draw(ctx) {
      ctx.lineWidth = 0.9;
      ctx.strokeStyle = 'rgb(12 10 30 / .5)';
      hatch(ctx, slant);
      corners(ctx, '#140f24', 2.4);
      corners(ctx, '#fff6d8', 1.2);
      ctx.save();
      ctx.translate(mid[0] + film.x, mid[1] + film.y);
      ctx.rotate((film.angle * Math.PI) / 180);
      ctx.translate(-mid[0], -mid[1]);
      const g = ctx.createLinearGradient(box.x, box.y, box.x + box.w, box.y + box.h);
      const shift = (Math.sin(time * 0.7) + film.x / 20 + film.angle / 12) * 0.06;
      ['#ff8fb0', '#ffe08a', '#93f0c0', '#8fcfff', '#c4a5ff', '#ff9ed8'].forEach((color, i) => g.addColorStop(Math.min(1, Math.max(0, i / 5 + shift)), color));
      ctx.globalAlpha = 0.34;
      ctx.fillStyle = g;
      ctx.fillRect(box.x, box.y, box.w, box.h);
      ctx.globalAlpha = 1;
      ctx.lineWidth = 0.9;
      ctx.strokeStyle = 'rgb(255 255 255 / .5)';
      hatch(ctx, slant);
      ctx.lineWidth = 0.5;
      ctx.strokeStyle = 'rgb(255 255 255 / .9)';
      ctx.strokeRect(box.x, box.y, box.w, box.h);
      corners(ctx, '#2a0f3a', 2);
      corners(ctx, '#ff7fc4', 0.8);
      ctx.restore();
    },
  };
  return task;
}

// ── 기포 밀기 ──
function bubble(spec, { bench, conf, ease, rng, finish, say }) {
  const c = conf.bubble;
  const region = spec.area === 'card' ? 'full' : bench.rarity.region; // 이펙트와 뒷면은 카드 전체에 필름을 씌움
  const art = bench.artRect();
  const all = { x: 0, y: 0, w: W, h: H };
  const s = region === 'outside' ? createBubbles(rng, c.frame, all, art) : createBubbles(rng, c.full, region === 'window' ? art : all);
  const tool = { reach: c.reach, limit: c.limit * ease };
  let hand = null;
  let stamp = 0;
  let speed = 0;
  let angle = 0;
  const pops = [];
  bench.show();
  return {
    bubbles: s,
    progress: () => 1 - remaining(s),
    label: () => T.bench.left(s.list.length),
    result() {
      const r = scoreBubbles({ left: remaining(s), wrinkles: s.wrinkles.length });
      return { score: r.score, note: r.left > 0.02 ? T.notes.bubbles : r.wrinkles ? T.notes.wrinkles : T.notes.good, wrinkles: s.wrinkles };
    },
    at: () => hand ?? [W / 2, H / 2],
    down(p, t) { hand = p; stamp = t; speed = 0; s.rush = 0; },
    move(p, t) {
      if (!hand) return;
      const dt = Math.max(0.001, (t - stamp) / 1000);
      const [dx, dy] = [p[0] - hand[0], p[1] - hand[1]];
      const len = Math.hypot(dx, dy);
      if (len < 0.3) return;
      speed += (len / dt - speed) * Math.min(1, dt * 18); // 튀는 값을 고르게
      // 빠르게 움직여도 기포를 건너뛰지 않게 잘게 나눔
      const n = Math.ceil(len / 3);
      for (let i = 0; i < n; i++) {
        const at = { x: hand[0] + (dx * i) / n, y: hand[1] + (dy * i) / n, dx: dx / n, dy: dy / n, speed };
        if (push(s, at, tool).wrinkled) say(T.bench.wrinkle);
      }
      const want = Math.atan2(dy, dx);
      angle += Math.atan2(Math.sin(want - angle), Math.cos(want - angle)) * Math.min(1, len / 5);
      hand = p;
      stamp = t;
    },
    up() { hand = null; speed = 0; },
    step(dt) {
      for (const b of settle(s, dt)) pops.push({ ...b, t: 0 });
      for (const p of pops) p.t += dt * 3;
      while (pops[0]?.t > 1) pops.shift();
      if (!s.list.length && !pops.length) finish();
    },
    draw(ctx) {
      for (const w of s.wrinkles) drawWrinkle(ctx, w);
      for (const b of s.list) {
        const stretch = Math.min(0.22, Math.hypot(b.vx, b.vy) * 0.006);
        ctx.save();
        ctx.translate(b.x, b.y);
        ctx.rotate(Math.atan2(b.vy, b.vx));
        ctx.scale(1 + stretch, 1 - stretch);
        ctx.rotate(-Math.atan2(b.vy, b.vx));
        const g = ctx.createRadialGradient(0, 0, b.r * 0.2, 0, 0, b.r);
        g.addColorStop(0, 'rgb(214 218 232 / .5)');
        g.addColorStop(0.72, 'rgb(196 202 222 / .62)');
        g.addColorStop(0.9, 'rgb(250 250 255 / .85)');
        g.addColorStop(1, 'rgb(20 16 40 / .75)');
        ctx.fillStyle = g;
        ctx.beginPath();
        ctx.arc(0, 0, b.r, 0, TAU);
        ctx.fill();
        ctx.fillStyle = 'rgb(255 255 255 / .9)';
        ctx.beginPath();
        ctx.ellipse(-b.r * 0.35, -b.r * 0.42, b.r * 0.26, b.r * 0.13, -0.7, 0, TAU);
        ctx.fill();
        ctx.restore();
      }
      ctx.lineWidth = 0.6;
      for (const p of pops) {
        ctx.strokeStyle = `rgb(255 250 230 / ${1 - p.t})`;
        ctx.beginPath();
        ctx.arc(p.x, p.y, p.r * (1 + p.t), 0, TAU);
        ctx.stroke();
      }
      if (!hand) return;
      const fast = speed > tool.limit;
      ctx.save();
      ctx.translate(...hand);
      ctx.rotate(angle);
      if (fast) ctx.translate(0, Math.sin(performance.now() / 18) * 0.7); // 색 말고 떨림으로도 알려 줌
      ctx.fillStyle = '#2b2118';
      ctx.fillRect(-3.4, -tool.reach - 1, 3.8, tool.reach * 2 + 2);
      ctx.fillStyle = fast ? '#ff8a5c' : '#e8c98a';
      ctx.fillRect(-2.6, -tool.reach, 2.2, tool.reach * 2);
      ctx.restore();
      if (fast) {
        ctx.font = '700 4.6px system-ui, sans-serif';
        ctx.textAlign = 'center';
        ctx.lineWidth = 1.4;
        ctx.strokeStyle = '#1a1206';
        const y = hand[1] - tool.reach - 6;
        ctx.strokeText(T.bench.fast, hand[0], y);
        ctx.fillStyle = '#fff';
        ctx.fillText(T.bench.fast, hand[0], y);
      }
    },
  };
}

function drawWrinkle(ctx, { x, y, angle }) {
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(angle);
  ctx.lineCap = 'round';
  for (const [dx, color] of [[0.5, 'rgb(12 8 26 / .7)'], [0, 'rgb(255 255 255 / .85)']]) {
    ctx.strokeStyle = color;
    ctx.lineWidth = 0.6;
    ctx.beginPath();
    for (const [a, len] of [[0, 8], [4, 11], [8, 6]]) {
      ctx.moveTo(a - 4 + dx, -len);
      ctx.quadraticCurveTo(a - 1 + dx, 0, a - 5 + dx, len);
    }
    ctx.stroke();
  }
  ctx.restore();
}
