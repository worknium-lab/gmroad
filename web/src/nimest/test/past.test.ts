// 변경 2회 이상: 1회 변경 수량 → 2회 당초 수량
import { describe, it, expect } from 'vitest';
import { initial, lockedChange, type State } from '../store';
import { buildModel, changeCount, type Doc } from '../model/model';
import { dropChange, nextChange, pastOf } from '../model/past';
import { fillWork } from '../model/work';
import { allDocs, docSheets, ownSheets, makeBook } from '../book';
import { addNew, copyNew, editNew, flatten, refOf, type Line, type Mat } from '../engine';
import { cellOf } from '../xlsx';
import { recheck } from './formula';

const line = (id: string, more: Partial<Line> = {}): Line => ({ id, level: 0, mark: '', name: id, spec: '', unit: '식', qty: 2.5, lu: 12_345, mu: 678, eu: 90, ...more });
const q = (d: Doc, id: string) => d.sheet.sections.flatMap((x) => flatten(x.lines)).find((r) => r.line.id === id)!.line;
const check = (s: State) => { const m = buildModel(s), sh = docSheets(s, m, allDocs(s, m)); expect(recheck(sh).slice(0, 12)).toEqual([]); expect(new Set(sh.map((x) => x.name)).size).toBe(sh.length); expect(sh.every((x) => x.name.length <= 31)).toBe(true); return sh; };
const KEYS = ['design', 'start', 'change', 'round0', 'round1', 'round2', 'end'];

function one(): State {
  const s = initial(), n = addNew(s.basis, 'mat', { name: '신규 자재', unit: 'kg' }), b = editNew<Mat>(n.b, n.n, () => ({ price: 7_777 }));
  const f = fillWork(s.work), u = copyNew(b, { k: 'unit', id: s.basis.units[0].no });
  return { ...s, basis: u.b, change: { ...s.change, added: [line('가'), line('나', { ref: refOf(n.n), link: true }), line('다', { ref: refOf(u.n), link: true }), line('끝')], at: { 가: 'L24', 나: 'L24', 다: 'L24' } }, changeConfirmed: true,
    work: { ...f, pin: { change: { ind: 4_000_000 } }, fx: { change: { emp: '{B} × 0.0102' } }, base: { 0: 'start', 1: 'change', 2: 'change' }, lock: { salt: 'a', hash: 'b', by: 'c', at: 'd' } } };
}

describe('변경내역서 2회 이상', () => {
  it('1회의 변경 수량이 2회의 당초 수량이 되고, 1회와 기성 금액은 그대로다', () => {
    const a = one(), m1 = buildModel(a), b = nextChange(a, KEYS), m2 = buildModel(b);
    expect([b.changeConfirmed, b.change.name, pastOf(b).length]).toEqual([false, '변경 2회', 1]);
    expect(m2.past[0].cost.rows.map((r) => r.amount)).toEqual(m1.change.cost.rows.map((r) => r.amount));
    expect(m2.rounds.map((r) => r.cost.total)).toEqual(m1.rounds.map((r) => r.cost.total));
    // 아무것도 바꾸지 않으면 2회 변경 = 1회 변경
    expect([q(m2.prev, 'L24').qty, q(m2.change, 'L24').qty, q(m2.change, '가').qty]).toEqual([760, 760, 2.5]);
    expect(m2.change.cost.rows.map((r) => r.amount)).toEqual(m1.change.cost.rows.map((r) => r.amount));
    expect(changeCount(b, m2)).toEqual({ changed: 0, removed: 0, added: 0 });
    expect(fillWork(b.work).order).toEqual(['design', 'start', 'chg0', 'round0', 'round1', 'round2', 'change', 'end']);
    check(b);
  });
  it('2회에서 수량 변경 · 1회 신규 항목 삭제 · 신규 추가 · 확정 · 준공 · 기성, 3회까지 엑셀 수식이 맞다', () => {
    const b = nextChange(one(), KEYS), n = addNew(b.basis, 'mat', { name: '2회 자재', unit: 'kg' }), bs = editNew<Mat>(n.b, n.n, () => ({ price: 3_333 }));
    const used = b.past![0].co.added[2].ref, c: State = { ...b, basis: bs, change: { ...b.change, qty: { L24: 800, 나: 0, 가: 3 }, added: [line('라', { ref: refOf(n.n), link: true }), line('마', { ref: used, link: true }), line('바', { lu: 5 }), line('사')], at: { 라: '가', 마: 'L24', 바: 'L24' } } };
    const m = buildModel(c); expect([q(m.prev, 'L24').qty, q(m.change, 'L24').qty, q(m.change, '가').qty, q(m.prev, '가').qty]).toEqual([760, 800, 3, 2.5]);
    expect(changeCount(c, m)).toEqual({ changed: 2, removed: 1, added: 4 });
    const sh = check(c), T = sh.find((x) => x.name === '변경2회내역서')!.rows.map((r) => r.map((v) => cellOf(v).v));
    const r = T.findIndex((x) => x[0] === T.find((y) => y[12] === '수량 변경')![0]); expect(r).toBeGreaterThan(0);
    const pair = T.map((x, i) => [x, T[i + 1]]).find(([x, y]) => y && x[2] === 760 && y[2] === 800); expect(pair).toBeTruthy();
    expect(sh.map((x) => x.name).filter((x) => /신규단가총괄표|증감/.test(x))).toEqual(['변경1회증감대비표', '신규단가총괄표(1회)', '변경2회증감대비표', '신규단가총괄표(2회)']);
    // 2회 총괄표에는 2회에서 쓴 단가만
    const S2 = sh.find((x) => x.name === '신규단가총괄표(2회)')!.rows.flat().map((v) => cellOf(v).v), S1 = sh.find((x) => x.name === '신규단가총괄표(1회)')!.rows.flat().map((v) => cellOf(v).v);
    expect([S2.includes('2회 자재'), S2.includes('신규 자재'), S1.includes('신규 자재'), S1.includes('2회 자재')]).toEqual([true, false, true, false]);
    expect(sh.flatMap((x) => x.rows.flat()).map((v) => String(cellOf(v).v ?? '')).filter((x) => /신규[호산기재노]-/.test(x))).toEqual([]);
    const done: State = { ...c, changeConfirmed: true, work: { ...fillWork(c.work), base: { 0: 'start', 1: 'chg0', 2: 'change' }, look: { ...fillWork().look, up: 'a' } } }, e = buildModel(done);
    expect([e.rounds[1].contract, e.rounds[2].contract, e.contract]).toEqual([e.past[0], e.change, e.change]); check(done);
    const three = nextChange(done, fillWork(done.work).order), t: State = { ...three, change: { ...three.change, qty: { L24: 1, 라: 9 }, added: [line('아')] } }, m3 = buildModel(t);
    expect([t.change.name, q(m3.prev, 'L24').qty, q(m3.past[0], 'L24').qty, m3.past[1].cost.total]).toEqual(['변경 3회', 800, 760, e.change.cost.total]); check(t);
    for (const k of ['chg0', 'chg1', 'change']) expect(ownSheets(k, makeBook(t, m3)).length).toBeGreaterThan(5);
  });
  it('2회를 쓰는 동안 1회의 금액이 바뀌는 고침은 막고, 2회와 기성은 고칠 수 있다', () => {
    const b = nextChange(one(), KEYS), w = fillWork(b.work), [p] = b.past![0].co.news!.filter((x) => x.startsWith('mat|')), id = p.slice(4), n = addNew(b.basis, 'mat', { name: 'x' });
    const no = [{ ...b, bidRate: 0.8 }, { ...b, design: { ...b.design } }, { ...b, work: { ...w, pin: { ...w.pin, chg0: {} } } }, { ...b, basis: editNew<Mat>(b.basis, { k: 'mat', id }, () => ({ price: 1 })) }];
    const ok = [{ ...b, change: { ...b.change, qty: { L24: 1 } } }, { ...b, basis: n.b }, { ...b, work: { ...w, pin: { ...w.pin, change: { ind: 1 }, round2: { ind: 0 } } } }, { ...b, changeConfirmed: true }];
    expect([no.map((x) => lockedChange(b, x)), ok.map((x) => lockedChange(b, x))]).toEqual([[true, true, true, true], [false, false, false, false]]);
  });
  it('2회를 지우면 확정한 1회로 똑같이 돌아온다', () => {
    const a = one(), b = nextChange(a, KEYS), c = dropChange({ ...b, basis: addNew(b.basis, 'mat', { name: 'x' }).b, change: { ...b.change, qty: { L24: 1 } } });
    expect(c).toEqual({ ...a, past: [], work: { ...fillWork(a.work), order: KEYS } });
  });
});
