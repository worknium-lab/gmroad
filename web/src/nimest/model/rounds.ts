// 기성 회차 지우기 — 뒤 회차는 한 칸씩 당긴다
import type { State } from '../store';
import { fillWork } from './work';

/** 지울 수 없는 까닭. 지울 수 있으면 빈 글 */
export function keepRound(s: State, i: number): string {
  if (s.rounds[i]?.status === '확정') return '확정한 회차라 삭제할 수 없습니다. 먼저 작성 중으로 바꿔 주세요.';
  const after = s.rounds.filter((r, k) => k > i && r.status === '확정').map((r) => r.name);
  return after.length ? `뒤의 ${after.join(', ')}가 확정되어 있어 삭제할 수 없습니다. 삭제하면 확정한 누계 금액이 바뀝니다.` : '';
}
export function dropRound(s: State, i: number): State {
  if (!s.progressOn || !s.rounds[i] || keepRound(s, i)) return s;
  const w = fillWork(s.work), to = (k: number) => (k > i ? k - 1 : k);
  // round2 처럼 회차 번호가 든 이름을 옮긴다. 지운 회차의 것은 없앤다
  const key = (k: string) => { const n = /^round(\d+)$/.exec(k); return !n ? k : Number(n[1]) === i ? null : `round${to(Number(n[1]))}`; };
  const keys = <T,>(o: Record<string, T>) => Object.fromEntries(Object.entries(o).flatMap(([k, v]) => { const q = key(k); return q === null ? [] : [[q, v]]; })) as Record<string, T>;
  const rest = s.rounds.filter((_, k) => k !== i).map((r, k) => (r.name === `제${k + 2}회` && k >= i ? { ...r, name: `제${k + 1}회` } : r));
  return {
    ...s, progressOn: rest.length > 0, rounds: rest.length ? rest : [{ name: '제1회', status: '작성 중' }],
    progress: Object.fromEntries(Object.entries(s.progress).map(([id, q]) => [id, q.filter((_, k) => k !== i)])),
    work: { ...w, pin: keys(w.pin), fx: keys(w.fx), covers: keys(w.covers), order: w.order.map(key).filter((k): k is string => k !== null), base: Object.fromEntries(Object.entries(w.base).filter(([k]) => Number(k) !== i).map(([k, b]) => [to(Number(k)), b])) },
  };
}
