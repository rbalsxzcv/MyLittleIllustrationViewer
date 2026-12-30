// 움직이는 장식은 크게 보는 카드 한 장만. 화면 밖으로 나가면 멈춤
import { options } from './options.js';

export function goLive(el) {
  el.toggleAttribute('data-live', !options.calm);
  const watch = new IntersectionObserver(([e]) => {
    if (!el.isConnected) return watch.disconnect();
    el.toggleAttribute('data-live', e.isIntersecting && !options.calm);
  });
  watch.observe(el);
}
