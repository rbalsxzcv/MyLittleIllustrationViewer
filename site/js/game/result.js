// 완성 화면: 어두운 작업대에서 조명이 한 번 훑고, 손님에게 건네기 전에 직접 기울여 봄
import { createCard } from '../card.js';
import { Tilt, attachPointer, MotionSensor, reducedMotion } from '../tilt.js';
import { h } from './dom.js';
import { T } from './text.js';
import { options } from './options.js';
import { goLive } from './live.js';

const SVG = 'http://www.w3.org/2000/svg';

/** 망친 카드에 얹는 구김과 찢김 */
function scar(wrinkles) {
  const svg = document.createElementNS(SVG, 'svg');
  svg.setAttribute('class', 'fc-scar');
  svg.setAttribute('viewBox', '0 0 100 139.68');
  const add = (d, stroke, width, fill = 'none') => {
    const p = document.createElementNS(SVG, 'path');
    for (const [k, v] of Object.entries({ d, stroke, 'stroke-width': width, fill })) p.setAttribute(k, v);
    svg.append(p);
  };
  add('M100 0H72L66 13 71 22 60 35 68 41 57 52 66 50 77 44 74 36 88 30 84 21 100 17Z', '#fff', 0.8, '#cfc8bb');
  const lines = [...wrinkles.slice(0, 6), { x: 30, y: 92 }, { x: 58, y: 108 }];
  for (const { x, y } of lines) {
    const d = `M${x - 17} ${y + 9}l9-6 6 3 9-9 5 2 9-7`;
    add(d, 'rgb(10 6 20 / .75)', 1.4);
    add(d, 'rgb(255 255 255 / .8)', 0.5);
  }
  return svg;
}

export function resultView({ card, outcome, rarityOf, note: money = null, onAgain = null, onHome }) {
  const { grade, score, results, from, to, wrinkles } = outcome;
  const failed = grade === 'fail';
  const [name, line] = T.result[grade];
  const view = createCard(card, rarityOf(to.foil));
  const wear = (f) => {
    view.setRarity(rarityOf(f.foil));
    view.setFinish(f);
  };
  wear(to);
  if (failed) view.el.querySelector('.fc-face').append(scar(wrinkles));
  goLive(view.el);
  const tilt = new Tilt(view.el);
  const sparks = h('div', { class: 'sparks', 'aria-hidden': 'true' });
  const holder = h('div', { class: 'result-card' }, sparks, view.el);
  const calm = options.calm || reducedMotion.matches;

  // ── 조명 훑기: 손을 대면 바로 멈추고 넘어감 ──
  let sweeping = !calm;
  let touched = false;
  const timers = [];
  const openUp = () => {
    sweeping = false;
    timers.forEach(clearTimeout);
    el.classList.add('is-open');
  };
  if (sweeping) {
    [[250, -0.9, -0.5], [750, 0.2, 0.7], [1250, 0.95, -0.3]].forEach(([ms, x, y]) => timers.push(setTimeout(() => tilt.aim(x, y), ms)));
    timers.push(setTimeout(() => (tilt.release(), openUp()), 1850));
  }

  const sensor = new MotionSensor(tilt);
  const detach = attachPointer(holder, tilt, {
    onStart: () => {
      sensor.paused = true;
      if (sweeping) openUp();
      if (touched) return;
      touched = true;
      el.classList.add('is-touched');
      if (!calm && !failed) {
        sparks.append(...Array.from({ length: grade === 'perfect' ? 22 : 10 }, (_, i, n = grade === 'perfect' ? 22 : 10) => {
          const a = (i / n) * Math.PI * 2;
          const far = 58 + (i % 3) * 9;
          return h('b', { style: `--tx:${(Math.cos(a) * far).toFixed(0)}%;--ty:${(Math.sin(a) * far).toFixed(0)}%;--s:${5 + (i % 4) * 3}px;animation-delay:${(i % 5) * 35}ms` });
        }));
      }
    },
    onEnd: () => (sensor.paused = false),
  });

  let showBefore = false;
  const compare = h('button', { type: 'button', class: 'btn', onclick: () => {
    showBefore = !showBefore;
    wear(showBefore ? from : to);
    view.el.querySelector('.fc-scar')?.toggleAttribute('hidden', showBefore);
    compare.textContent = showBefore ? T.result.after : T.result.before;
  } }, T.result.before);

  const canSense = MotionSensor.supported && matchMedia('(pointer: coarse)').matches && !reducedMotion.matches;
  const note = h('p', { class: 'result-tilt', role: 'status' }, T.result.tilt);
  const sensorBtn = canSense && h('button', { type: 'button', class: 'btn', onclick: async () => {
    if (sensor.on) sensor.stop();
    else if ((await sensor.start()) !== 'on') note.textContent = T.result.sensorFail;
    sensorBtn.textContent = sensor.on ? T.result.sensorOff : T.result.sensor;
  } }, T.result.sensor);

  const el = h('section', { class: `result is-${grade}${calm ? ' is-open' : ''}` },
    h('div', { class: 'result-stage' }, holder, h('div', { class: 'stamp' }, h('strong', {}, name), h('span', {}, T.result.score(score)))),
    note,
    h('div', { class: 'slip result-slip' },
      h('p', { class: 'result-line' }, line),
      money && h('p', { class: 'result-money' }, money),
      h('ul', {}, results.map((r) => h('li', {}, h('span', {}, T.tasks[r.kind].name), h('em', {}, r.note), h('b', {}, T.result.score(r.score)))))),
    h('div', { class: 'result-actions' }, compare, sensorBtn,
      onAgain && h('button', { type: 'button', class: 'btn', onclick: onAgain }, T.result.again),
      h('button', { type: 'button', class: 'btn is-main', onclick: onHome }, T.result.home)));
  return {
    el,
    destroy() {
      timers.forEach(clearTimeout);
      detach();
      if (sensor.on) sensor.stop();
      tilt.clear();
    },
  };
}
