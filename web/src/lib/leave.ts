// 연차 계산 (근로기준법 60조). 회사마다 입사일 기준 · 회계연도(1월 1일) 기준을 고름. 날짜는 모두 'YYYY-MM-DD'
//   1년 미만: 한 달 채울 때마다 1일 (최대 11일) · 1년 이상: 15일 · 3년째부터 2년마다 +1일 (최대 25일)
/** n달 뒤 같은 날 (그 달에 없는 날이면 말일) */
export function addMonths(s: string, n: number) {
  const [y, m, d] = s.split('-').map(Number);
  const last = new Date(Date.UTC(y, m - 1 + n + 1, 0)).getUTCDate();
  return new Date(Date.UTC(y, m - 1 + n, Math.min(d, last))).toISOString().slice(0, 10);
}
const dayBefore = (s: string) => new Date(Date.parse(s + 'T00:00:00Z') - 864e5).toISOString().slice(0, 10);

export type LeaveBasis = 'hire' | 'fiscal';
export const BASIS: Record<LeaveBasis, string> = { hire: '입사일 기준', fiscal: '회계연도 기준 (1월 1일)' };
/** carry: 앞 기간에 남은 월 연차를 이어서 씀 (회계연도 기준의 입사 다음 해) */
export type LeaveYear = { year: number; from: string; to: string; granted: number; label: string; carry?: boolean };
const byYears = (n: number) => Math.min(25, 15 + Math.floor((n - 1) / 2));   // 만 n년(1 이상) 일한 사람의 연차
/** 입사 첫해부터 올해까지, 기간마다 생긴 연차 */
export const leaveYears = (hire: string, today: string, basis: LeaveBasis = 'hire') => (basis === 'fiscal' ? fiscalYears : hireYears)(hire, today);

/** 회계연도 기준: 입사한 해는 한 달마다 1일, 다음 해 1월 1일에 15일 × 일한 날 / 그해 날수(0.5일 단위로 올림) + 1년이 될 때까지 월 연차, 그다음부터 1월 1일에 근속 연수대로 */
function fiscalYears(hire: string, today: string): LeaveYear[] {
  const r: LeaveYear[] = []; const y0 = +hire.slice(0, 4); const first = addMonths(hire, 12);
  for (let y = y0; y <= +today.slice(0, 4) && hire <= today; y++) {
    const from = y === y0 ? hire : `${y}-01-01`, to = `${y}-12-31`;
    let months = 0; for (let k = 1; k <= 11; k++) { const d = addMonths(hire, k); if (d >= from && d <= to && d <= today) months++; }
    let full = 0; while (addMonths(hire, 12 * (full + 1)) <= from) full++;
    let granted = months;
    if (y > y0 && full) granted += byYears(full);
    else if (y > y0) { const days = (a: string, b: string) => (Date.parse(b) - Date.parse(a)) / 864e5 + 1; granted += Math.ceil(15 * days(hire, `${y0}-12-31`) / days(`${y0}-01-01`, `${y0}-12-31`) * 2) / 2; }
    r.push({ year: y, from, to, granted, label: `${y}년`, carry: y === y0 + 1 && first > from });
  }
  return r;
}
function hireYears(hire: string, today: string): LeaveYear[] {
  const r: LeaveYear[] = [];
  for (let y = 0; y < 80 && addMonths(hire, 12 * y) <= today; y++) {
    let granted = y ? byYears(y) : 0;
    if (y === 0) { while (granted < 11 && addMonths(hire, granted + 1) <= today) granted++; }
    r.push({ year: y, from: addMonths(hire, 12 * y), to: dayBefore(addMonths(hire, 12 * (y + 1))), granted, label: y ? `입사 ${y}년 이상` : '입사 1년 미만' });
  }
  return r;
}
/** 연차에서 빠지는 휴가인가 (병가 · 경조휴가 · 공가 등은 안 빠짐) */
export const isAnnual = (kind?: string) => kind === '연차' || !!kind?.includes('반차');
export const leaveDaysOf = (body: any) => Math.max(0, parseFloat(body?.days) || 0);
