// 결말
import { h } from '../dom.js';
import { T } from '../text.js';
import { button } from '../parts.js';
import { backdrop } from '../scenery.js';

export function endingView(g, ui, onExit) {
  const { s, d } = g;
  const [title, text] = s.ended.key === 'event' ? [s.ended.title, s.ended.text] : T.endings[s.ended.key];
  const bad = s.ended.key === 'failed';
  return h('section', { class: `ending ${bad ? 'is-bad' : ''}` }, backdrop(d, bad ? 'street' : 'shop_day'),
    h('div', { class: 'slip' }, h('h1', {}, title), h('p', {}, text), h('p', {}, T.endings.stats(s.day, s.stats.foils, s.stats.wins)), button(T.endings.again, onExit, { main: true })));
}
