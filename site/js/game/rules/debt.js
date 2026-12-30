// 빚 계산. 개발자 툴의 "게임 설정" 미리보기도 이 파일을 그대로 불러다 씀 (계산식은 여기에만)
const EPS = 1e-6;
export const createDebt = (settings) => ({ principal: settings.principal, accrued: 0, paid: 0, missed: 0, arrears: 0 });

/** 지금 모두 갚으려면 필요한 돈 (원 단위 올림) */
export const owed = (debt) => Math.max(0, Math.ceil(debt.principal + debt.accrued - EPS));
export const interestDue = (debt) => Math.max(0, Math.ceil(debt.accrued - EPS));
export const isBillingDay = (day, settings) => day % settings.cycle === 0 || day === settings.deadline;
export const nextBilling = (day, settings) => Math.min(settings.deadline, Math.ceil(day / settings.cycle) * settings.cycle);

/** 하루치 이자. 주기 안에서는 남은 원금에만 붙음 */
export function accrue(debt, settings) {
  debt.accrued += (debt.principal * settings.rate) / 100 / settings.cycle;
}

/** 갚기: 쌓인 이자부터, 남으면 원금. 실제로 낸 돈을 돌려줌 */
export function pay(debt, amount) {
  const paid = Math.min(Math.max(0, Math.floor(amount)), owed(debt));
  if (paid >= owed(debt)) debt.principal = debt.accrued = 0;
  else {
    const interest = Math.min(debt.accrued, paid);
    debt.accrued -= interest;
    debt.principal -= paid - interest;
  }
  debt.paid += paid;
  debt.arrears = Math.max(0, debt.arrears - paid);
  return paid;
}

/** 하루 끝: 청구일에 못 낸 이자는 배율을 곱해 원금에 더함. 만기일은 따로 판정하므로 건드리지 않음 */
export function closeDay(debt, day, settings) {
  if (day >= settings.deadline || day % settings.cycle || debt.accrued < 0.5) return { missed: false };
  const added = Math.round(debt.accrued * settings.penalty);
  debt.principal += added;
  debt.arrears += Math.round(debt.accrued); // 이만큼 갚을 때까지 사채업자가 가게 앞을 지킴
  debt.accrued = 0;
  debt.missed++;
  return { missed: true, added };
}

/**
 * 만기일까지 돌려 봄
 * @param payment (day, debt) => 그날 낼 돈
 * @returns {{due:number, total:number}} 만기일에 남은 돈, 지금부터 낸 돈까지 모두 더한 값
 */
export function simulate(settings, payment = () => 0, debt = createDebt(settings), from = 1, accruedToday = false) {
  const d = { ...debt };
  const start = d.paid;
  for (let day = from; ; day++) {
    if (day > from || !accruedToday) accrue(d, settings);
    if (day === settings.deadline) {
      const due = owed(d);
      return { due, total: d.paid - start + due };
    }
    pay(d, payment(day, d));
    closeDay(d, day, settings);
  }
}

/** 설정 화면의 세 가지 예상 */
export function scenarios(settings, extra = 1000000) {
  const billing = (day) => day % settings.cycle === 0;
  return {
    nothing: simulate(settings),
    interest: simulate(settings, (day, d) => (billing(day) ? interestDue(d) : 0)),
    extra: simulate(settings, (day, d) => (billing(day) ? interestDue(d) + extra : 0)),
  };
}

/** 정산 화면: 더 갚지 않으면 만기에 얼마인지, 오늘 amount를 내면 총액이 얼마나 줄어드는지 */
export function outlook(debt, day, settings, amount = 0) {
  const idle = simulate(settings, undefined, debt, day, true);
  const after = { ...debt };
  const paid = pay(after, amount);
  const next = owed(after) ? simulate(settings, undefined, after, day, true) : { due: 0 };
  return { due: idle.due, dueAfter: next.due, saved: Math.max(0, idle.due - next.due - paid) };
}
