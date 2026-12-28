// AI끼리 대결해서 직업별 승률 확인: node dev/tools/battle_sim.mjs [판 수] [AI 단계]
import { load } from '../tests/js/data.mjs';
import { runBattles } from '../tests/js/battles.mjs';

const r = runBattles(load(), Number(process.argv[2]) || 1000, Number(process.argv[3]) || 3);
console.log(`총 ${r.games}판, 평균 ${r.turns.toFixed(1)}턴, 먼저 시작한 쪽 승률 ${(r.first * 100).toFixed(1)}%`);
for (const [k, v] of Object.entries(r.classes)) console.log(k.padEnd(8), `${(v * 100).toFixed(1)}%`);
console.log(Object.entries(r.pairs).map(([k, v]) => `${k} ${(v * 100).toFixed(0)}%`).join('  '));
