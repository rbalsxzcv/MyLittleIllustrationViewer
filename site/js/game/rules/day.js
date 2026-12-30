// 하루 진행: 아침 → 낮 → 저녁 → 밤 → 정산. 끝나면 다음 날 아침
import { PHASES, earn, repute, suspect, toolStep, removeCard, inDeck } from './state.js';
import { accrue, closeDay, interestDue, owed, pay, isBillingDay } from './debt.js';
import { valueOf, forgeryRisk } from './value.js';
import { makeCustomers, moveMarket, goodsOpen } from './shop.js';
import { fillLots, runAuction } from './auction.js';
import { expireJobs } from './foil.js';
import { fire, takeDue } from './events.js';

/** 시간대에 들어갈 때 한 번. 틀 장면 id들을 돌려줌 (화면은 이걸 다 튼 뒤 시간대를 보여 줌) */
export function enterPhase(g) {
  const { s, d } = g;
  if (s.opened) return [];
  if (s.phase === 'morning') {
    s.tired = false;
    s.books = [];
    s.notes = [];
    if (s.day > 1) moveMarket(g);
    // 돈도 물건도 없으면 도매상이 가장 싼 물건을 두고 감 (아무것도 못 하는 날이 이어지지 않게)
    const cheap = goodsOpen(g).reduce((a, p) => (p.wholesale < a.wholesale ? p : a));
    s.mercy = s.money < cheap.wholesale && !Object.values(s.stock).some((n) => n > 0) && cheap.key;
    if (s.mercy) s.stock[cheap.key] = d.balance.market.mercy;
    fire(g, 'day', {});
  }
  if (s.phase === 'day') {
    raid(g);
    makeCustomers(g);
  }
  if (s.phase === 'evening') fillLots(g);
  if (s.phase === 'night') s.foilsTonight = 0;
  if (s.phase === 'settle') openSettle(g);
  const due = takeDue(g);
  s.opened = true;
  return due;
}

export function nextPhase(g) {
  const { s } = g;
  s.phase = PHASES[PHASES.indexOf(s.phase) + 1];
  s.opened = false;
}

/** 의심이 아주 높으면 가게를 뒤짐. 들킨 가짜는 압수하고 벌금 */
function raid(g) {
  const { s, d, r } = g;
  const b = d.balance.suspicion;
  s.raid = null;
  if (s.suspicion < b.stages[2] || !r.chance(b.raid)) return;
  const hide = 1 - toolStep(g, 'drawer');
  const taken = s.cards.filter((c) => !c.genuine && r.chance((0.35 + forgeryRisk(d, c)) * hide));
  const fine = Math.min(s.money, Math.round(((60000 + taken.reduce((n, c) => n + valueOf(s, d, c), 0)) * b.fine) / 1000) * 1000);
  s.auction.mine = s.auction.mine.filter((m) => !taken.some((c) => c.uid === m.uid));
  for (const c of taken) removeCard(g, c.uid);
  const jobs = s.jobs.length && r.chance(0.5 * hide) ? s.jobs.splice(0, 1) : [];
  earn(g, 'fine', -fine - Math.min(s.money - fine, jobs.reduce((n, j) => n + j.penalty, 0)));
  suspect(g, -b.raidDrop);
  repute(g, -4);
  s.raid = { taken: taken.map((c) => c.card), fine, jobs: jobs.length };
}

function openSettle(g) {
  const { s, d } = g;
  const b = d.balance;
  earn(g, 'rent', -Math.min(s.money, b.rent));
  accrue(s.debt, s.settings);
  s.notes = runAuction(g);
  for (const j of expireJobs(g)) s.notes.push({ type: 'late', card: j.card });
  const loose = s.cards.filter((c) => !c.genuine && !inDeck(s, c.uid)).length;
  suspect(g, Math.min(2, loose * b.suspicion.circulate) - b.suspicion.decay);
}

export function repay(g, amount) {
  const { s } = g;
  const had = interestDue(s.debt);
  const paid = pay(s.debt, Math.min(amount, s.money));
  s.money -= paid;
  if (paid) s.books.push({ kind: 'repay', amount: -paid });
  if (isBillingDay(s.day, s.settings) && had && !interestDue(s.debt)) {
    s.stats.interest_paid++;
    fire(g, 'interest_paid', {});
  }
  if (!owed(s.debt)) s.ended ??= { key: endingKey(g) };
  return paid;
}

/** 다 갚은 날의 결말. 우선순위: 의심 → 평판 → 돈 → 나머지 */
export function endingKey({ s, d }) {
  const e = d.balance.endings;
  return s.suspicion >= e.suspicion ? 'shadow' : s.reputation >= e.reputation ? 'beloved' : s.money >= e.cash ? 'rich' : 'free';
}

/** 정산을 마치고 하루를 닫음 */
export function endDay(g) {
  const { s } = g;
  if (s.ended) return;
  if (s.day >= s.settings.deadline) {
    s.ended = { key: owed(s.debt) ? 'failed' : endingKey(g) };
    return;
  }
  if (closeDay(s.debt, s.day, s.settings).missed) {
    s.stats.interest_missed++;
    fire(g, 'interest_missed', {});
  }
  s.day++;
  s.phase = 'morning';
  s.opened = false;
}

export const suspicionStage = (s, d) => d.balance.suspicion.stages.filter((x) => s.suspicion >= x).length;
