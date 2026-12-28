// 의뢰 하나 진행: 축마다 작업을 차례로 하고 점수를 모아 결과를 돌려줌
import { h } from '../dom.js';
import { T } from '../text.js';
import { options } from '../options.js';
import { gradeJob } from '../finish.js';
import { createBench } from './bench.js';
import { createTask, kindOf } from './tasks.js';

const upright = matchMedia('(orientation: portrait)'); // 돌려 달라는 안내가 화면을 가리는 동안
const wait = (ms) => new Promise((r) => setTimeout(r, ms));

/**
 * @param job {{card, outline, steps, rng, boost}} boost: 도구로 넉넉해진 정도 {align, trace, bubble, cut, lens}
 * @param data {{finishes, patterns, rarityOf}}
 * @returns {{el:HTMLElement, done:Promise<object|null>, stop:() => void}} 그만두면 null
 */
export function runJob({ card, outline, steps, rng, boost = {} }, { finishes, patterns, rarityOf }) {
  const total = steps.reduce((n, s) => n + s.tasks.length, 0);
  const ease = options.easy ? finishes.assist.tolerance : 1;
  const bench = createBench({ card, rarityOf, lensZoom: finishes.lens * (1 + (boost.lens ?? 0)), lensForMouse: options.lens, calm: options.calm });
  const title = h('h1', { tabindex: '-1' });
  const count = h('span', { class: 'run-count' });
  const clock = h('span', { class: 'run-clock' });
  const hint = h('p', { class: 'run-hint' });
  const status = h('span', { class: 'run-status' });
  const bar = h('i');
  const meter = h('div', { class: 'run-meter', 'aria-hidden': 'true' }, bar);
  const slot = h('div', { class: 'run-controls' });
  const doneBtn = h('button', { type: 'button', class: 'btn is-main' });
  const toast = h('div', { class: 'run-toast', role: 'status' });
  const el = h('section', { class: 'run' },
    h('header', { class: 'run-top' },
      h('button', { type: 'button', class: 'btn', onclick: () => stop() }, T.bench.quit),
      h('div', { class: 'run-title' }, title, count), clock),
    hint,
    h('div', { class: 'run-stage' }, bench.el, toast),
    slot,
    h('footer', { class: 'run-bottom' }, h('div', { class: 'run-progress' }, status, meter), doneBtn));

  let stopped = false;
  let abort;
  const aborted = new Promise((r) => (abort = r));
  function stop() {
    stopped = true;
    bench.destroy();
    abort(null);
  }

  let toastTimer = 0;
  function say(text, ms = 900) {
    toast.textContent = text;
    toast.classList.add('is-on');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => toast.classList.remove('is-on'), ms);
  }

  /** 작업 하나 → {score, note} */
  function play(spec, index) {
    return new Promise((resolve) => {
      const kind = kindOf(spec);
      const conf = finishes.tasks;
      const limit = options.untimed ? Infinity : (conf[kind] ?? conf.trace).seconds;
      let left = limit;
      let running = false;
      let tick = 0;
      let over = false;
      const finish = () => {
        if (over || stopped) return;
        over = true;
        clearInterval(tick);
        refresh();
        bench.setTask(null);
        doneBtn.disabled = true;
        resolve({ kind, ...task.result() });
      };
      bench.side(spec.side ?? 'front');
      bench.focus(null);
      const task = createTask(spec, { bench, conf, ease: ease * (1 + (boost[spec.type] ?? 0)), rng, outline, patterns, finish, say });
      const showClock = () => (clock.textContent = limit === Infinity ? T.bench.untimed : T.bench.seconds(Math.ceil(left)));
      const refresh = () => {
        const p = task.progress();
        meter.hidden = p == null;
        bar.style.transform = `scaleX(${p ?? 0})`;
        status.textContent = task.label();
      };
      // 시간은 처음 손을 댄 뒤부터 흐름. 화면을 떠나 있거나 세로로 든 동안은 멈춤
      task.onTouch = () => {
        if (running) return;
        running = true;
        let before = performance.now();
        tick = setInterval(() => {
          const now = performance.now();
          if (stopped) return clearInterval(tick);
          if (!document.hidden && !upright.matches) left -= Math.min(0.5, (now - before) / 1000);
          before = now;
          clock.classList.toggle('is-low', left < 8);
          showClock();
          refresh();
          if (left <= 0) {
            say(T.bench.timeUp);
            finish();
          }
        }, 100);
      };
      title.textContent = T.tasks[kind].name;
      count.textContent = total > 1 ? T.bench.step(index + 1, total) : '';
      hint.textContent = T.tasks[kind].hint;
      clock.classList.remove('is-low');
      showClock();
      slot.replaceChildren(...(task.controls ? [task.controls] : []));
      doneBtn.textContent = task.doneLabel ?? T.bench.done;
      doneBtn.disabled = false;
      doneBtn.onclick = finish;
      refresh();
      bench.setTask(task);
      api.task = task;
      title.focus({ preventScroll: true });
    });
  }

  async function run() {
    await bench.ready();
    bench.start();
    const results = [];
    for (const step of steps) {
      bench.setFinish(step.from, step.to);
      let at = null;
      for (const spec of step.tasks) {
        const r = await play(spec, results.length);
        if (stopped) return null;
        at = api.task.at();
        results.push(r);
        say(`${T.result.score(r.score)} · ${r.note}`, 1300);
        if (spec !== step.tasks.at(-1)) await wait(900);
      }
      bench.focus(null);
      await bench.spread(at, options.calm ? 200 : 650);
      await wait(500);
      if (stopped) return null;
    }
    bench.destroy();
    return {
      ...gradeJob(results.map((r) => r.score), finishes.grades),
      results,
      from: steps[0].from,
      to: steps.at(-1).to,
      wrinkles: results.flatMap((r) => r.wrinkles ?? []),
    };
  }

  const api = { el, stop, bench, task: null };
  api.done = Promise.race([aborted, new Promise((r) => requestAnimationFrame(r)).then(run)]);
  return api;
}
