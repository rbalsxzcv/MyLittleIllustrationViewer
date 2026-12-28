// 작업대: 진짜 카드 두 장(작업 전, 작업 후)을 겹치고 그 위에 캔버스를 얹음.
// 작업 후 카드를 지나간 자리만큼만 보여 줘서 포일이 점점 입혀지는 것처럼 보임.
// 카드 전체를 자르므로 포일 레이어와 그림의 블렌드는 깨지지 않음.
import { createCard } from '../../card.js';
import { h } from '../dom.js';
import { W, H } from './guides.js';

const LENS_R = 54;

export function createBench({ card, rarityOf, lensZoom, lensForMouse, calm }) {
  const holder = h('div', { class: 'bench-card' });
  const canvas = h('canvas', { class: 'bench-canvas' });
  const el = h('div', { class: 'bench-view' }, holder, canvas);
  const ctx = canvas.getContext('2d');
  const img = new Image();
  img.src = card.art;
  const before = createCard(card, rarityOf('normal'));
  const after = createCard(card, rarityOf('normal'));
  before.el.classList.add('is-before');
  after.el.classList.add('is-after');
  holder.append(before.el, after.el);

  let view = { s: 3, ox: 0, oy: 0, w: 1, h: 1, dpr: 1 }; // 카드 단위 → 화면 px
  let focus = null;
  let task = null;
  let frame = 0;
  let last = 0;
  let pointer = null;
  let revealed = [];
  let flipped = false;

  function layout() {
    const w = el.clientWidth;
    const ht = el.clientHeight;
    if (!w || !ht) return;
    const f = focus ?? { x: 0, y: 0, w: W, h: H };
    const pad = focus ? 26 : 14;
    const s = Math.min((w - pad * 2) / f.w, (ht - pad * 2) / f.h, focus ? 14 : 5.2);
    const dpr = Math.min(2, devicePixelRatio || 1);
    view = { s, ox: w / 2 - (f.x + f.w / 2) * s, oy: ht / 2 - (f.y + f.h / 2) * s, w, h: ht, dpr };
    Object.assign(holder.style, { width: `${W * s}px`, left: `${view.ox}px`, top: `${view.oy}px` });
    canvas.width = Math.round(w * dpr);
    canvas.height = Math.round(ht * dpr);
    clip();
  }
  const observer = new ResizeObserver(layout);
  observer.observe(el);

  // ── 드러난 자리 ──
  function clip() {
    if (revealed === 'all') after.el.style.clipPath = '';
    else if (typeof revealed === 'string') after.el.style.clipPath = revealed;
    else {
      const { s } = view;
      const d = revealed.map(([x, y, r]) => `M${((x - r) * s).toFixed(1)} ${(y * s).toFixed(1)}a${(r * s).toFixed(1)} ${(r * s).toFixed(1)} 0 1 1 ${(2 * r * s).toFixed(1)} 0a${(r * s).toFixed(1)} ${(r * s).toFixed(1)} 0 1 1 ${(-2 * r * s).toFixed(1)} 0z`).join('');
      after.el.style.clipPath = d ? `path("${d}")` : 'inset(50%)';
    }
  }

  // ── 조명: 카드는 가만히 두고 빛만 손을 따라감 ──
  function light(p) {
    el.style.setProperty('--mx', Math.min(1, Math.max(0, p[0] / W)).toFixed(3));
    el.style.setProperty('--my', Math.min(1, Math.max(0, p[1] / H)).toFixed(3));
  }
  el.style.setProperty('--d', calm ? '.3' : '.55');
  light([64, 40]);

  // ── 그리기 ──
  const unitSpace = () => ctx.setTransform(view.dpr * view.s, 0, 0, view.dpr * view.s, view.dpr * view.ox, view.dpr * view.oy);
  const pixelSpace = () => ctx.setTransform(view.dpr, 0, 0, view.dpr, 0, 0);

  /** 돋보기: 손가락에 가린 자리를 위(자리가 없으면 옆)에 크게 */
  function drawLens() {
    const t = task.lensAt?.() ?? pointer?.at;
    if (!pointer || !t || !task.lens || (pointer.type === 'mouse' && !lensForMouse)) return;
    const px = view.ox + t[0] * view.s;
    const py = view.oy + t[1] * view.s;
    let cx = Math.min(view.w - LENS_R - 6, Math.max(LENS_R + 6, px));
    let cy = py - LENS_R - 52;
    if (cy < LENS_R + 6) {
      cy = Math.max(LENS_R + 6, py - 20);
      cx = px > view.w / 2 ? px - LENS_R - 60 : px + LENS_R + 60;
    }
    pixelSpace();
    ctx.save();
    ctx.beginPath();
    ctx.arc(cx, cy, LENS_R, 0, 7);
    ctx.clip();
    ctx.fillStyle = '#5d6385';
    ctx.fillRect(cx - LENS_R, cy - LENS_R, LENS_R * 2, LENS_R * 2);
    const z = view.s * lensZoom;
    ctx.setTransform(view.dpr * z, 0, 0, view.dpr * z, view.dpr * (cx - t[0] * z), view.dpr * (cy - t[1] * z));
    const a = flipped ? { x: 0, y: 0, w: W, h: H } : api.artRect();
    ctx.save();
    ctx.beginPath();
    ctx.rect(a.x, a.y, a.w, a.h);
    ctx.clip();
    const ih = (a.w * H) / W;
    if (flipped) {
      ctx.fillStyle = '#22304a';
      ctx.fillRect(0, 0, W, H);
    } else if (img.complete && img.naturalWidth) ctx.drawImage(img, a.x, a.y + api.artY() * (a.h - ih), a.w, ih);
    ctx.fillStyle = 'rgb(16 14 32 / .35)';
    ctx.fillRect(a.x, a.y, a.w, a.h);
    ctx.restore();
    task.draw(ctx, true);
    ctx.restore();
    pixelSpace();
    ctx.lineWidth = 5;
    ctx.strokeStyle = '#241a12';
    ctx.beginPath();
    ctx.arc(cx, cy, LENS_R, 0, 7);
    ctx.stroke();
    ctx.lineWidth = 2;
    ctx.strokeStyle = '#f0d9a6';
    ctx.stroke();
  }

  function loop(now) {
    const dt = Math.min(0.05, (now - last) / 1000 || 0.016);
    last = now;
    pixelSpace();
    ctx.clearRect(0, 0, view.w, view.h);
    if (task) {
      task.step?.(dt);
      if (task) {
        unitSpace();
        task.draw(ctx, false);
        drawLens();
      }
    }
    frame = requestAnimationFrame(loop);
  }

  // ── 입력 (한 손가락만) ──
  const unit = (e) => {
    const r = canvas.getBoundingClientRect();
    return [(e.clientX - r.left - view.ox) / view.s, (e.clientY - r.top - view.oy) / view.s];
  };
  canvas.addEventListener('pointerdown', (e) => {
    if (pointer || !task || e.button) return;
    e.preventDefault();
    canvas.setPointerCapture(e.pointerId);
    pointer = { id: e.pointerId, type: e.pointerType, at: unit(e) };
    light(pointer.at);
    task.onTouch?.();
    task.down?.(pointer.at, e.timeStamp);
  });
  canvas.addEventListener('pointermove', (e) => {
    if (!task || (pointer && e.pointerId !== pointer.id)) return;
    if (!pointer) return void light(unit(e));
    const list = e.getCoalescedEvents?.() ?? [];
    for (const c of list.length ? list : [e]) {
      if (!pointer) break;
      pointer.at = unit(c);
      task?.move?.(pointer.at, c.timeStamp);
    }
    if (pointer) light(pointer.at);
  });
  const up = (e) => {
    if (e.pointerId !== pointer?.id) return;
    pointer = null;
    task?.up?.();
  };
  canvas.addEventListener('pointerup', up);
  canvas.addEventListener('pointercancel', up);
  // 작업하는 동안 스크롤, 확대, 길게 눌러 선택하기를 막음
  for (const k of ['touchstart', 'touchmove', 'gesturestart', 'contextmenu']) el.addEventListener(k, (e) => e.preventDefault(), { passive: false });

  const toUnits = (r) => {
    const o = holder.getBoundingClientRect();
    return { x: (r.left - o.left) / view.s, y: (r.top - o.top) / view.s, w: r.width / view.s, h: r.height / view.s };
  };

  const api = {
    el,
    after,
    get rarity() { return after.rarity; },
    get scale() { return view.s; },
    /** 작업 전후 마감을 정함 */
    setFinish(from, to) {
      before.setRarity(rarityOf(from.foil));
      before.setFinish(from);
      after.setRarity(rarityOf(to.foil));
      after.setFinish(to);
      api.hide();
    },
    /** 앞면과 뒷면 중 작업할 쪽 */
    side(name) {
      flipped = name === 'back';
      before.showBack(flipped);
      after.showBack(flipped);
    },
    hide() { revealed = []; clip(); },
    show() { revealed = 'all'; clip(); },
    /** 지나간 자리를 드러냄 */
    reveal(points, r) {
      if (!Array.isArray(revealed) || !points.length) return;
      for (const [x, y] of points) revealed.push([x, y, r]);
      clip();
    },
    /** 한 점에서 카드 전체로 번짐 */
    spread(from = [W / 2, H / 2], ms = 650) {
      if (revealed === 'all') return Promise.resolve();
      const start = performance.now();
      const base = Array.isArray(revealed) ? revealed : [];
      return new Promise((resolve) => {
        const step = (now) => {
          const t = Math.min(1, (now - start) / ms);
          if (t >= 1 || !el.isConnected) {
            api.show();
            return resolve();
          }
          revealed = [...base, [from[0], from[1], 2 + 175 * t * t]];
          clip();
          requestAnimationFrame(step);
        };
        requestAnimationFrame(step);
      });
    },
    /** 볼 자리 (카드 단위). null이면 카드 전체 */
    focus(rect) { focus = rect; layout(); },
    setTask(t) { task = t; pointer = null; },
    artRect: () => toUnits(after.el.querySelector('.fc-art').getBoundingClientRect()),
    artY: () => parseFloat(getComputedStyle(after.el).getPropertyValue('--art-y')) / 100,
    toUnits,
    ready: () => new Promise((resolve) => requestAnimationFrame(() => { layout(); resolve(); })),
    start() { last = performance.now(); frame = requestAnimationFrame(loop); },
    destroy() { cancelAnimationFrame(frame); observer.disconnect(); task = null; },
  };
  return api;
}
