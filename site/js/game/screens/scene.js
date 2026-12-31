// 이벤트 장면: 낮 장사와 같은 틀에서 말을 듣고 카드를 냄
import { T } from '../text.js';
import { fill, won } from '../parts.js';
import { currentNode, next, statOf } from '../rules/events.js';
import { backdropUrl } from '../scenery.js';
import { createTable } from './table.js';
import { play as sound } from '../sound.js';

const HOLD = 300; // '다음'을 연타하다가 방금 나온 선택지를 고르지 않게

export function sceneView(g, ui, onScene) {
  const { s, d } = g;
  const values = () => ({
    money: s.money.toLocaleString('ko-KR'), debt: statOf(s, 'debt').toLocaleString('ko-KR'), day: s.day, days_left: s.settings.deadline - s.day,
    deadline: s.settings.deadline, cycle: s.settings.cycle, penalty: s.settings.penalty, rate: s.settings.rate,
  });
  let from = 0; // 이때부터 카드를 낼 수 있음
  const start = currentNode(g);
  const table = createTable(g, ui, { bg: start?.node.background ?? start?.event.background ?? 'shop_day', ready: () => performance.now() >= from });
  table.root.classList.add('is-scene');
  const go = table.choice('talk', T.scene.next, () => step(null));
  const pass = table.choice('talk', T.scene.nothing, () => step(null));
  let line = null; // 선택지가 나와도 마지막 말은 그대로 남음

  function paint(before) {
    const c = currentNode(g);
    if (!c) {
      onScene?.({ done: true, money: s.money, debt: statOf(s, 'debt'), suspicion: s.suspicion, reputation: s.reputation });
      return ui.go();
    }
    onScene?.({ node: s.ev.active.node });
    const { node, event } = c;
    table.scene.style.backgroundImage = `url("${backdropUrl(d, node.background ?? event.background)}")`;
    table.paint(before);
    if (node.type === 'line') {
      line = fill(node.text, values());
      const mood = node.expression ?? 'normal';
      // 해설은 앞사람의 카드를 그대로 두고 글만 바꿈
      if (node.speaker !== 'narrator') node.speaker === table.who() ? table.react(mood) : table.enter(node.speaker, mood);
    }
    table.words.textContent = table.heard.textContent = line ?? '';
    table.board.hidden = !line;
    table.board.scrollTop = 0;
    const options = node.type === 'choice' ? c.options : [];
    from = performance.now() + (options.length ? HOLD : 0);
    table.deal(...(options.length
      ? options.map((o) => table.choice((o.effects ?? []).some((x) => x.type === 'money' && x.value < 0) ? 'pay' : 'talk', fill(o.text, values()), () => step(o.index)))
      : [node.type === 'choice' ? pass : go]));
    table.hand.classList.toggle('is-options', options.length > 0);
    table.hand.scrollLeft = 0;
    table.hand.style.setProperty('--n', options.length > 3 ? 2.6 : Math.max(2, options.length)); // 넷부터는 다음 카드가 걸쳐 보이게
    table.refocus();
  }
  function step(option) {
    sound(option == null ? 'tap' : 'coin');
    const before = s.money;
    next(g, option);
    ui.commit();
    if (s.money !== before) table.heard.textContent = (s.money > before ? T.counter.paid : T.counter.spent)(won(Math.abs(s.money - before)));
    paint(before);
  }
  paint();
  return [table.root, table.stop];
}
