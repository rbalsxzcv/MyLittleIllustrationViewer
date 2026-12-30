// 전략 봇: 같은 규칙 함수로 만기까지 플레이. 실력(점수 분포, 대회 승률)은 전략마다 정함
import { newGame, context, nightSlots, freeCards, buyTool } from '../../../site/js/game/rules/state.js';
import { enterPhase, nextPhase, endDay, repay } from '../../../site/js/game/rules/day.js';
import { orderGoods, goodsOpen, sellGoods, buyOffer, collectBid, sellCard, goodOf } from '../../../site/js/game/rules/shop.js';
import { valueOf } from '../../../site/js/game/rules/value.js';
import { acceptFoil, finishFoil } from '../../../site/js/game/rules/foil.js';
import { bid, buyNow, list, nextBid } from '../../../site/js/game/rules/auction.js';
import { openTours, enter, report } from '../../../site/js/game/rules/tour.js';
import { begin, next, currentNode } from '../../../site/js/game/rules/events.js';
import { gradeJob } from '../../../site/js/game/finish.js';
import { interestDue, isBillingDay, owed } from '../../../site/js/game/rules/debt.js';

const RESERVE = 130000;
// win: 등급별 한 판 승률, score: 작업 점수의 [가운데, 폭], repay: monthly(여윳돈으로 원금까지) | lump(만기에 한꺼번에)
export const STRATEGIES = {
  '팩만 (매달 상환)': { repay: 'monthly' },
  '팩+경매 보통 (매달)': { auction: 0.76, repay: 'monthly' },
  '팩+경매+대회 고수 (매달)': { auction: 0.72, win: [0.88, 0.8, 0.7], repay: 'monthly' },
  '포일 보통 (매달)': { foil: [82, 14], tools: true, repay: 'monthly' },
  '포일 보통 (만기 일시)': { foil: [82, 14], tools: true, repay: 'lump' },
  '포일 서툶 (매달)': { foil: [68, 18], tools: true, repay: 'monthly' },
  '전부 고수 (매달)': { foil: [90, 9], auction: 0.72, win: [0.88, 0.8, 0.7], tools: true, repay: 'monthly' },
  '전부 고수 (만기 일시)': { foil: [90, 9], auction: 0.72, win: [0.88, 0.8, 0.7], tools: true, repay: 'lump' },
};

function restock(g) {
  for (const p of goodsOpen(g)) {
    const want = p.key === goodsOpen(g)[0].key ? 18 : 8;
    const n = Math.min(want - (g.s.stock[p.key] ?? 0), Math.floor(g.s.money / p.wholesale));
    if (n > 0) orderGoods(g, p.key, n);
  }
}

export function runBot(d, plan, seed) {
  const g = context(newGame(d, { seed }), d);
  const { s } = g;
  let peak = 0;
  const scenes = (ids) => ids.forEach((id) => {
    begin(g, id);
    while (s.ev.active) {
      const c = currentNode(g);
      const o = c.options.filter((x) => plan.foil || !x.effects.some((e) => e.type === 'job'));
      next(g, (o[0] ?? c.options[0])?.index ?? null);
    }
  });
  while (!s.ended) {
    scenes(enterPhase(g));
    peak = Math.max(peak, s.suspicion);
    if (s.phase === 'morning') restock(g);
    if (s.phase === 'day') {
      for (; s.at < s.customers.length; s.at++) {
        const c = s.customers[s.at];
        if (c.kind === 'buy') sellGoods(g, c);
        if (c.kind === 'offer' && plan.auction && s.money > RESERVE + c.ask && c.ask < valueOf(s, d, c.item) * 0.75) buyOffer(g, c);
        if (c.kind === 'collect') {
          const b = collectBid(g, c);
          if (b && b.pay > valueOf(s, d, b.item) * 0.85) sellCard(g, b.item.uid, b.pay);
        }
        // 위장 손님의 티를 열에 여덟은 알아봄
        if (c.kind === 'foil' && plan.foil && s.jobs.length < nightSlots(g) * 2 && s.suspicion < 72 && !(c.undercover && g.r.chance(0.8))) acceptFoil(g, c);
      }
    }
    if (s.phase === 'evening') {
      if (plan.auction) {
        for (const lot of [...s.auction.lots]) {
          const v = Math.min(valueOf(s, d, lot.item), valueOf(s, d, lot.item, { market: false }) * 1.05); // 시세가 부풀었을 때는 안 삼
          if (lot.buyNow < v * (plan.auction + 0.06) && lot.buyNow < s.money - RESERVE) buyNow(g, lot.id);
          else if (!lot.mine && nextBid(g, lot) < v * plan.auction && nextBid(g, lot) < s.money - RESERVE) bid(g, lot.id);
        }
        for (const c of freeCards(s)) {
          const v = valueOf(s, d, c);
          if (v > 2000) list(g, c.uid, Math.round(v * 0.9), Math.round(v * 1.04));
        }
      }
      if (plan.win) for (const t of openTours(g)) if (s.money > t.fee + RESERVE && enter(g, t.key).ok) while (s.tour) report(g, g.r.chance(plan.win[t.level - 1]));
      if (plan.tools) for (const k of ['bench', 'squeegee', 'film', 'pen']) {
        const price = d.balance.tools.find((t) => t.key === k).prices[s.tools[k]];
        if (price && s.money > price + RESERVE && s.day < s.settings.deadline * 0.5 && s.tools[k] < 2) buyTool(g, k);
      }
    }
    if (s.phase === 'night' && plan.foil) {
      while (s.foilsTonight < nightSlots(g) && s.jobs.length) {
        const job = [...s.jobs].sort((a, b) => a.due - b.due)[0];
        const [mid, wide] = plan.foil;
        const n = Math.max(1, Math.min(5, Object.keys(job.to).filter((k) => job.to[k] !== job.from[k]).length * 2));
        const scores = Array.from({ length: n }, () => Math.min(100, Math.max(0, mid + (g.r.next() + g.r.next() + g.r.next() - 1.5) * wide * 1.4)));
        finishFoil(g, { job, to: job.to }, gradeJob(scores, d.finishes.grades));
      }
    }
    if (s.phase === 'settle') {
      const last = s.day === s.settings.deadline;
      if (last || owed(s.debt) <= s.money) repay(g, s.money);
      else if (plan.repay === 'monthly') {
        if (isBillingDay(s.day, s.settings)) repay(g, Math.max(Math.min(s.money, interestDue(s.debt)), s.money - RESERVE * 1.5));
        else if (s.settings.cycle - (s.day % s.settings.cycle) > 6 && s.money > RESERVE * 4) repay(g, s.money - RESERVE * 3);
      }
      endDay(g);
    } else if (!s.ended) nextPhase(g);
  }
  return { won: s.ended.key !== 'failed', day: s.day, left: owed(s.debt), total: Math.max(0, s.money) + s.debt.paid, peak, missed: s.stats.interest_missed, end: s.ended.key, money: s.money };
}
