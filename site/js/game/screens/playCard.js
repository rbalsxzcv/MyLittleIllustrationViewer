// 손에서 내는 카드: 상품과 선택지가 같은 부품을 씀
//   누르거나 위로 끌면 냄. 좌우로 밀면 카드가 놓인 줄이 넘어감. 키보드는 Enter와 Space
import { h } from '../dom.js';
import { options } from '../options.js';

const DECIDE = 8; // 이만큼 움직인 뒤에 위인지 옆인지 정함
const LIFT = 36; // 이만큼 위에서 놓으면 냄

export const still = () => options.calm || matchMedia('(prefers-reduced-motion: reduce)').matches;
export const centerOf = (el) => {
  const r = el.getBoundingClientRect();
  return [r.left + r.width / 2, r.top + r.height / 2];
};

/**
 * @param {{art:Element, title:string, lines?:Array, cls?:string, label?:string, disabled?:boolean,
 *   ready:()=>boolean, play:(from:[number,number])=>void}} o  ready: 지금 집어도 되는지, from: 손을 놓은 자리
 */
export function playCard({ art, title, lines = [], cls = '', label = null, disabled = false, ready, play }) {
  const el = h('button', { type: 'button', class: `play-card ${cls}`, 'aria-label': label, 'aria-disabled': disabled ? 'true' : null },
    h('span', { class: 'play-art' }, art), h('b', {}, title), ...lines);
  let from = null;
  let way = null; // 'up' | 'side'
  let ghost = null;
  let moved = false;
  const end = (e, ok) => {
    if (!from) return;
    const up = from[1] - e.clientY;
    from = null;
    if (!ghost) return;
    const at = centerOf(ghost);
    ghost.remove();
    ghost = null;
    el.classList.remove('is-lifted');
    if (ok && up > LIFT) play(at);
  };
  el.addEventListener('pointerdown', (e) => {
    moved = false;
    if (e.button) return;
    from = [e.clientX, e.clientY, el.parentElement.scrollLeft];
    way = null;
  });
  el.addEventListener('pointermove', (e) => {
    if (!from) return;
    const [dx, dy] = [e.clientX - from[0], e.clientY - from[1]];
    if (!way) {
      if (Math.hypot(dx, dy) < DECIDE) return;
      moved = true;
      way = -dy > Math.abs(dx) ? 'up' : 'side';
      if (way === 'up' && (disabled || !ready())) return (from = null);
      el.setPointerCapture(e.pointerId);
      if (way === 'up') {
        const { width } = el.getBoundingClientRect();
        ghost = el.cloneNode(true);
        ghost.classList.add('is-flying');
        ghost.style.width = `${width}px`;
        el.closest('.shop').append(ghost);
        el.classList.add('is-lifted');
      }
    }
    if (way === 'side') {
      if (e.pointerType === 'mouse') el.parentElement.scrollLeft = from[2] - dx; // 손가락은 브라우저가 넘겨 줌
      return;
    }
    ghost.style.transform = `translate(${e.clientX}px, ${e.clientY}px) translate(-50%, -50%) rotate(-3deg)`;
  });
  el.addEventListener('pointerup', (e) => end(e, true));
  el.addEventListener('pointercancel', (e) => end(e, false));
  el.addEventListener('dragstart', (e) => e.preventDefault());
  el.addEventListener('click', () => {
    if (moved) return (moved = false);
    if (!disabled) play(centerOf(el));
  });
  return el;
}
