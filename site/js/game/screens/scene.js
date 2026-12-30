// 이벤트 장면: 배경, 인물, 대사, 선택지
import { h } from '../dom.js';
import { T } from '../text.js';
import { fill, won } from '../parts.js';
import { currentNode, next, statOf } from '../rules/events.js';
import { characterArt, backdrop } from '../scenery.js';
import { play as sound } from '../sound.js';

export function sceneView(g, ui, onScene) {
  const { s, d } = g;
  const values = () => ({
    money: s.money.toLocaleString('ko-KR'), debt: statOf(s, 'debt').toLocaleString('ko-KR'), day: s.day, days_left: s.settings.deadline - s.day,
    deadline: s.settings.deadline, cycle: s.settings.cycle, penalty: s.settings.penalty, rate: s.settings.rate,
  });
  const el = h('section', { class: 'scene' });
  let mood = null; // 선택지가 나와도 마지막에 말한 사람은 그대로 서 있음
  function paint() {
    const c = currentNode(g);
    if (!c) {
      onScene?.({ done: true, money: s.money, debt: statOf(s, 'debt'), suspicion: s.suspicion, reputation: s.reputation });
      return ui.go();
    }
    onScene?.({ node: s.ev.active.node });
    const step = (option) => {
      sound(option == null ? 'tap' : 'coin');
      const before = s.money;
      next(g, option);
      ui.commit();
      if (s.money !== before) el.dataset.change = `${s.money > before ? '+' : '−'}${won(Math.abs(s.money - before))}`;
      paint();
    };
    const { node, event } = c;
    if (node.type === 'line') mood = { who: node.speaker, look: node.expression ?? 'normal', text: node.text, side: node.position ?? (node.speaker === 'me' ? 'left' : 'center') };
    const art = mood && characterArt(d, mood.who, mood.look);
    const name = d.scenes.characters.find((x) => x.id === mood?.who)?.name ?? '';
    el.replaceChildren(
      backdrop(d, node.background ?? event.background),
      art ? h('img', { class: `scene-person is-${mood.side}`, src: art, alt: '' }) : '',
      h('div', { class: 'scene-box' },
        name && h('b', { class: 'scene-name' }, name),
        h('p', { 'aria-live': 'polite' }, mood ? fill(mood.text, values()) : ''),
        node.type === 'choice'
          ? h('div', { class: 'scene-choices' }, c.options.length ? c.options.map((o) => h('button', { type: 'button', class: 'btn', onclick: () => step(o.index) }, fill(o.text, values()))) : h('button', { type: 'button', class: 'btn', onclick: () => step(null) }, T.scene.nothing))
          : h('button', { type: 'button', class: 'btn is-main', onclick: () => step(null) }, T.scene.next)));
    el.querySelector('.scene-box .btn')?.focus({ preventScroll: true });
  }
  paint();
  return el;
}
