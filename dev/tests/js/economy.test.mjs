// 경제 균형: 전략 봇이 만기까지 플레이한 결과가 의도한 순서인지
import test from 'node:test';
import assert from 'node:assert/strict';
import { load } from './data.mjs';
import { runBot, STRATEGIES } from './bots.mjs';

const d = load();
const N = 40;
const result = Object.fromEntries(Object.entries(STRATEGIES).map(([name, plan]) => {
  const runs = Array.from({ length: N }, (_, i) => runBot(d, plan, i + 1));
  return [name, { win: runs.filter((r) => r.won).length / N, interest: runs.filter((r) => !r.missed).length / N }];
}));

test('팩만 팔면 이자는 내지만 원금은 못 갚음', () => {
  assert.ok(result['팩만 (매달 상환)'].interest >= 0.85);
  assert.equal(result['팩만 (매달 상환)'].win, 0);
});
test('포일 없이도 고수면 갚을 수 있지만 포일보다 어려움', () => {
  const r = result['팩+경매+대회 고수 (매달)'].win;
  assert.ok(r >= 0.15 && r < result['포일 보통 (매달)'].win, `${r}`);
});
test('같은 실력이면 매달 갚는 쪽이 훨씬 나음', () => {
  assert.ok(result['포일 보통 (매달)'].win >= 0.6);
  assert.ok(result['포일 보통 (만기 일시)'].win <= 0.1);
  assert.ok(result['전부 고수 (매달)'].win >= result['전부 고수 (만기 일시)'].win + 0.5);
});
