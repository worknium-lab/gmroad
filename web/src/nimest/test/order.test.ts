import { describe, it, expect } from 'vitest';
import { dropAt, moveTo, sortDocs } from '../model/order';
import { initial, lockedChange } from '../store';
import { buildModel } from '../model/model';
import { fillWork } from '../model/work';
import { allDocs } from '../book';

describe('내역서 순서', () => {
  it('새로 생긴 회차는 앞 회차 다음에, 없어진 것은 뺀다', () => {
    const d = ['start', 'change', 'round0', 'round1', 'end'];
    expect(sortDocs(d)).toEqual(d);
    expect(sortDocs(d, ['start', 'round0', 'change', 'end'])).toEqual(['start', 'round0', 'round1', 'change', 'end']);
    expect(sortDocs(['start', 'change'], ['round0', 'change', 'start'])).toEqual(['change', 'start']);
    expect([dropAt(d, ['round0', 'round1'], 1), dropAt(d, ['start'], 5), dropAt(d, ['change'], 1)]).toEqual([['start', 'round0', 'round1', 'change', 'end'], ['change', 'round0', 'round1', 'end', 'start'], d]);
    expect([moveTo(d, 0, 4), moveTo(d, 4, 0), moveTo(d, 0, -1)]).toEqual([['change', 'round0', 'round1', 'end', 'start'], ['end', 'start', 'change', 'round0', 'round1'], d]);
  });
  it('변경을 확정해도 순서를 바꿀 수 있고, 금액은 그대로, 전체 엑셀은 그 순서로', () => {
    const s = { ...initial(), changeConfirmed: true }, t = { ...s, work: { ...fillWork(s.work), order: ['design', 'start', 'round0', 'change', 'round1', 'round2', 'end'] } };
    const a = buildModel(s), b = buildModel(t); expect(lockedChange(s, t)).toBe(false);
    expect(b.rounds.map((r) => r.cost.total)).toEqual(a.rounds.map((r) => r.cost.total)); expect(b.end.cost.total).toBe(a.end.cost.total);
    const l = allDocs(t, b); expect([...l].sort()).toEqual([...allDocs(s, a)].sort());
    expect(l.indexOf('round0')).toBeLessThan(l.indexOf('change')); expect(l[l.length - 1]).toBe('end');
  });
});
