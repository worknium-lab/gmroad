// 공사 목록 타일에 보이는 요약
import { changeCount, type Model } from './model';
import type { State } from '../store';

export type Step = 'done' | 'ing' | 'no';
export interface Card { main: string; sub: string; amt: number; rate: number; subamt: number; subr: number; a: string; b: string; st: Step[]; ph: string; pr: string; now: string }

export function cardOf(s: State, m: Model): Card {
  const { w } = m, ch = changeCount(s, m), n = ch.changed + ch.removed + ch.added;
  const start: Step = w.rateOk ? 'done' : w.contractJ || s.phaseOn || s.progressOn || s.subs.length ? 'ing' : 'no';
  const st: Step[] = [start === 'no' ? 'ing' : 'done', start, !s.subs.length ? 'no' : s.subs.every((x) => x.confirmed) ? 'done' : 'ing', s.changeConfirmed ? 'done' : n ? 'ing' : 'no', !s.changeConfirmed ? 'no' : m.end.left ? 'ing' : 'done'];
  const last = s.rounds.length - 1, lr = s.rounds[last], fixed = s.rounds.filter((r) => r.status === '확정').length;
  const pr = !s.progressOn || !lr ? '' : lr.status === '확정' ? `${last + 1}회 확정` : `${last + 1}회 작성 중`;
  const cont = s.phases.filter((p) => p.status === '계약').map((p) => p.name), todo = s.phases.filter((p) => p.status !== '계약').map((p) => p.name);
  const ph = !s.phaseOn ? '' : [cont.length ? `${cont.join(', ')} 계약` : '', todo.length ? `${todo.join(', ')} 작성 중` : ''].filter(Boolean).join(', ');
  const now = st[4] === 'done' ? '준공 서류 확인됨' : st[4] === 'ing' ? '준공내역서 작성 중' : pr ? (lr.status === '확정' ? `기성 ${fixed}회까지 확정` : `기성 ${pr}`) : st[3] === 'ing' ? '변경내역서 작성 중' : st[1] === 'ing' ? '도급내역서 작성 중' : st[1] === 'done' ? '도급내역서 확인됨' : '설계내역서 작성 중';
  return {
    main: w.org.main, sub: s.subs.map((x) => (x.trade ? `${x.vendor} (${x.trade})` : x.vendor)).join(', '),
    amt: start === 'no' ? 0 : m.start.cost.total, rate: s.bidRate, subamt: m.S.J ?? 0, subr: m.T.J ? (m.S.J ?? 0) / m.T.J : 0, a: w.org.begin, b: w.org.end, st, ph, pr, now,
  };
}
