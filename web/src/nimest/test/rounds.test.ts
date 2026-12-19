import { describe, it, expect } from 'vitest';
import { initial, lockedChange, type State } from '../store';
import { buildModel } from '../model/model';
import { dropRound, keepRound } from '../model/rounds';
import { fillWork } from '../model/work';
import { allDocs, docSheets } from '../book';
import { recheck } from './formula';

const open = (s: State): State => ({ ...s, rounds: s.rounds.map((r) => ({ ...r, status: '작성 중' as const })) });
const tot = (s: State) => buildModel(s).rounds.map((r) => r.cost.total);
describe('기성 회차 지우기', () => {
  it('가운데 회차를 지우면 뒤 회차의 수량과 적은 값이 그대로 당겨진다', () => {
    const a = open(initial()), s: State = { ...a, work: { ...fillWork(a.work), base: { 0: 'start', 1: 'phase0', 2: 'start' }, order: ['round2', 'design', 'round1', 'round0'], covers: { round1: 'x', round2: 'y' }, pin: { round1: { ind: 1 }, round2: { ind: 777 }, change: { ind: 5 } } } };
    const d = dropRound(s, 1), w = fillWork(d.work), t = tot(s);
    expect([d.rounds.map((r) => r.name), w.base, w.order, w.covers, w.pin]).toEqual([['제1회', '제2회'], { 0: 'start', 1: 'start' }, ['round1', 'design', 'round0'], { round1: 'y' }, { round1: { ind: 777 }, change: { ind: 5 } }]);
    expect(tot(d)).toEqual([t[0], t[2]]);
    const m = buildModel(d); expect(recheck(docSheets(d, m, allDocs(d, m)))).toEqual([]);
  });
  it('고친 이름은 두고, 확정 회차는 지우지 않으며, 변경 확정 뒤에도 지울 수 있다', () => {
    const s = initial(); expect([keepRound(s, 0) !== '', keepRound(s, 2), dropRound(s, 1) === s]).toEqual([true, '', true]);
    const n = { ...open(s), changeConfirmed: true, rounds: [{ name: '제1회', status: '작성 중' as const }, { name: '제2회', status: '작성 중' as const }, { name: '준공기성', status: '작성 중' as const }] };
    expect(dropRound(n, 0).rounds.map((r) => r.name)).toEqual(['제1회', '준공기성']); expect(lockedChange(n, dropRound(n, 0))).toBe(false);
  });
  it('모두 지우면 기성이 없는 상태가 된다', () => {
    const d = [0, 0, 0].reduce((z) => dropRound(z, 0), open(initial())); expect([d.progressOn, buildModel(d).rounds.length, Object.values(d.progress).flat()]).toEqual([false, 0, []]);
  });
});
