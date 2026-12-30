// 전략별 봇으로 경제 확인: node dev/tools/strategy_bots.mjs [판 수]
import { load } from '../tests/js/data.mjs';
import { runBot, STRATEGIES } from '../tests/js/bots.mjs';

const n = Number(process.argv[2]) || 40;
const d = load();
console.log('전략'.padEnd(26), '성공률', '성공 날(중앙값)', '빚 남음(중앙값)', '의심(최고 평균)', '이자 완납', '번 돈');
for (const [name, plan] of Object.entries(STRATEGIES)) {
  const runs = Array.from({ length: n }, (_, i) => runBot(d, plan, i + 1));
  const mid = (list) => list.sort((a, b) => a - b)[Math.floor(list.length / 2)] ?? '-';
  const won = runs.filter((r) => r.won);
  console.log(name.padEnd(26), `${Math.round((won.length / n) * 100)}%`.padStart(4), String(mid(won.map((r) => r.day))).padStart(8), String(mid(runs.map((r) => r.left))).padStart(16), String(Math.round(runs.reduce((a, r) => a + r.peak, 0) / n)).padStart(8), `${Math.round((runs.filter((r) => !r.missed).length / n) * 100)}%`.padStart(10), String(mid(runs.map((r) => r.total))).padStart(10));
}
