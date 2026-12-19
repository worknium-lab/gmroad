// 변경 · 기성 · 준공 단계 서류: 내역서에서 온 요약과 양식 값
import { describe, it, expect, vi } from 'vitest';
import { initial, type State } from '../store';
import { buildModel, cumTotal } from '../model/model';
import { flatten } from '../engine';
import { docsOf } from '../summary';
import { BOOKS, bookSig, madeOf } from '../../lib/forms/bookDocs';
import { makeForm, stamp } from '../../lib/forms/templates';

vi.mock('../../lib/supabase', () => ({ BASE: '/' }));
const c: any = { name: '견본 공사', to: '○○시장', company: '가나다건설(주)', ceo: '홍길동', addr: '○○시', amount: '100000000', people: {}, contract: '2026-09-10', start: '2026-09-15', end: '2027-04-18' };
const of = (s: State) => { const m = buildModel(s); return { m, d: docsOf(s, m) }; }, make = (item: string, book: any, data: any = {}) => makeForm(item, c, data, [], { book, na: () => false });
const s0 = { ...initial() }, leaf = flatten(buildModel(s0).start.sheet.sections.find((x) => x.section === 'main')!.lines).map((r) => r.line).filter((l) => !l.children && !l.memo && l.qty > 1);
const s1: State = { ...s0, changeConfirmed: false, change: { ...s0.change, qty: { [leaf[0].id]: leaf[0].qty + 3, [leaf[1].id]: 0 }, added: [] } }, s2: State = { ...s1, changeConfirmed: true };

describe('변경 · 기성 · 준공 단계', () => {
  it('변경 요약: 바뀐 항목만, 금액은 내역서와 같다', () => {
    const { m, d } = of(s1), g = d.chg!; expect([g.a, g.b, g.ok]).toEqual([m.prev.cost.total, m.change.cost.total, false]); expect(g.b).not.toBe(g.a);
    expect(g.rows).toHaveLength(2); expect(g.rows.find((r) => r[5] === '삭제')![4]).toBe('0');
    const f = make('review.report', d); expect([f.value('a'), f.value('b')]).toEqual([String(g.a), String(g.b)]); expect(f.value('rows').split('\n')).toHaveLength(2);
    expect(make('change.reason', d).value('b')).toBe(String(g.b)); expect(make('review.report', d, { 'review.report': { b: '7' } }).value('b')).toBe('7');       // 넣은 값이 먼저
  });
  it('기성 요약: 마지막 회차의 이번 · 전회 금액', () => {
    const { m, d } = of(s1), i = m.rounds.length - 1, r = d.round!; expect(r.now).toBe(m.rounds[i].cost.total); expect(r.prev + r.now).toBe(cumTotal(m, i));
    const f = make('interim.form', d); if (r.now) expect([f.value('no'), f.value('prev'), f.value('now')]).toEqual([r.n, String(r.prev), String(r.now)]);
    const n = of({ ...s1, progressOn: false, rounds: [], progress: {} }).d; expect(n.round).toBeUndefined(); expect(make('interim.form', n).value('now')).toBe(make('interim.form', null).value('now'));
  });
  it('준공 요약은 변경을 확정해야 생기고, 준공금액이 정산 서류에 들어간다', () => {
    expect(of(s1).d.end).toBeUndefined(); expect(madeOf(of(s1).d, BOOKS['finish.boq'])).toBe(false);
    const { m, d } = of(s2); expect(madeOf(d, BOOKS['finish.boq'])).toBe(true); expect([d.end!.J, d.end!.ch]).toEqual([m.end.cost.total, m.change.cost.total]);
    expect(make('finish.x_settle', d).value('now')).toBe(String(d.end!.J)); expect(d.end!.fees.length).toBeGreaterThan(0);
  });
  it('수량이 바뀌면 저장한 변경 · 준공내역서가 낡은 것으로 보인다. 기성은 그대로', () => {
    const a = of(s2).d, b = of({ ...s2, change: { ...s2.change, qty: { ...s2.change.qty, [leaf[0].id]: leaf[0].qty + 5 } } }).d, arg = { date: '', addr: '', rep: '', look: '' };
    for (const [k, same] of [['change.boq', false], ['finish.boq', false], ['start.boq', true]] as [string, boolean][]) { const x = bookSig(a, BOOKS[k], c, arg); expect(x).not.toBe(''); expect([k, x === bookSig(b, BOOKS[k], c, arg)]).toEqual([k, same]); }
  });
  it('내역서가 없는 공사의 양식은 예전 그대로', () => { for (const k of ['review.report', 'change.reason', 'change.x_summary', 'interim.form', 'interim.bill', 'finish.x_settle', 'finish.x_bond', 'pay.form']) { let a, b; try { a = make(k, null); b = make(k, undefined); } catch { throw new Error(k); } expect(stamp(a.form)).toBe(stamp(b.form)); } });
});
