// 엑셀 묶음: 모든 수식을 다시 계산하면 프로그램 금액과 같아야 한다
import { describe, it, expect } from 'vitest';
import { lockedChange, initial, type State } from '../store';
import { claimOf, buildModel } from '../model/model';
import { fillWork, SUBX0, type Work } from '../model/work';
import { allDocs, bookSheets, docSheets, makeBook } from '../book';
import { cellOf } from '../xlsx';
import { MACH_REF, MAT_REF, addNew, basisPrice, closure, computeUnits, copyNew, editNew, forkNew, refOf, type CalcDef, type MachineDef, type Mat, type UnitDef, type Wage, evalBasis, flatten, mapSheet, parseBasis, splitRate } from '../engine';
import { splitSum } from '../work/NewBasis';
import { recheck } from './formula';

const S = (w: Partial<Work> = {}, more: Partial<State> = {}): State => { const s = initial(); return { ...s, ...more, work: { ...fillWork(s.work), desCmp: true, ...w } }; };
const all = (s: State) => { const m = buildModel(s); return docSheets(s, m, allDocs(s, m)); };
const check = (s: State) => { const sh = all(s), bad = recheck(sh); expect(bad.slice(0, 12)).toEqual([]); return sh; };
const line = (id: string, more: object = {}) => ({ id, level: 0 as const, mark: '', name: id, spec: '', unit: '식', qty: 2.5, lu: 12_345, mu: 678, eu: 90, ...more });

describe('엑셀 수식을 다시 계산하면 저장한 값과 같다', () => {
  it('예시 공사 전체', () => {
    const sh = check(S());
    expect(new Set(sh.map((x) => x.name)).size).toBe(sh.length);
    expect(sh.every((x) => x.name.length <= 31)).toBe(true);
  });
  it('변경 확정 + 신규 항목(근거 · 견적 · 관급) + 삭제 + 준공 정산 + 변경 기준 기성', () => {
    const s = S(), f = fillWork(s.work), sup = s.design.sections.find((x) => x.section === 'supplied')!.lines[0].children![0].id, u = s.basis.units[0].no;
    s.change = { ...s.change, qty: { ...s.change.qty, L17: 0 }, added: [line('신규A'), line('신규B', { ref: u, link: true }), line('신규C'), line('신규D')], at: { 신규A: 'L24', 신규B: 'L24', 신규C: sup } };
    s.changeConfirmed = true;
    const amt = { a1_ind: 100, a2_ind: 1, a1_emp: 1, a2_emp: 1, b1_health: 1_000_000, b1_care: 99_999_999, e1_safety: 2_000_000, x1_own1: 400_000 };
    const st = { ...s, work: { ...f, tech: 2_500_000, base: { 0: 'start', 1: 'start', 2: 'change' }, settle: { ...f.settle, amt, files: { a1: ['a'], a2: ['b'], b1: ['c'], e1: ['d'], x1: ['e'] }, waste: 'gov' as const, over: 're' as const, items: [{ id: 1, key: '' as const, name: '품질관리비', plan: 500_000 }], nextId: 2 } } };
    const sh = check(st);
    expect(sh.some((x) => x.name === '준공내역서')).toBe(true);
    const g = sh.find((x) => x.name === '변경내역서')!;
    expect(g.rows.some((r) => cellOf(r[0]).strike)).toBe(true);
    check({ ...st, work: { ...st.work, look: { ...f.look, up: 'a', dirTwo: true, dirTop: false }, settle: { ...st.work.settle, over: 'keep', ins: 'real' } } });
  });
  it('하도급 제경비 직접 입력 · 원도급 부담, 직접시공 두 줄, 계약 도급액 없음, 하도급 없음', () => {
    check(S({ contractJ: null, subx: { s1: { ...SUBX0, trunc: 10_000, mode: { health: 'fix', safety: 'none', gen: 'fix' }, val: { env: 100_000, il: 5 } } }, look: { ...fillWork().look, dirTwo: true } }));
    check(S({}, { subs: [] }));
    check(S({}, { roundAdj: { design: -990, start: 1234 }, bidRate: 0.9 }));
  });
  it('재료비를 직접재료비 줄에 쓰는 공사 — 금액은 같고 줄만 다르다', () => {
    const s = S({}, { costOpt: { matDirect: true }, changeConfirmed: true }), sh = check(s), m = buildModel(s), m0 = buildModel(S());
    for (const n of ['설계원가계산서', '도급원가계산서', '대비1원가계산서', '하도급1원가계산서', '직접시공원가계산서', '준공원가계산서']) {
      const g = sh.find((x) => x.name === n)!, amt = (re: RegExp) => { const r = g.rows.find((q) => re.test(String(cellOf(q[2]).v)))!; return Number(cellOf(r[n.startsWith('대비') ? 5 : 4]).v) || 0; };
      expect([n, amt(/직접재료비/) > 0, amt(/간접재료비/)]).toEqual([n, true, 0]);
    }
    expect([m.design.cost.total, m.start.cost.total, m.change.cost.total, m.S.J]).toEqual([m0.design.cost.total, m0.start.cost.total, m0.change.cost.total, m0.S.J]);
  });
  it('준공 정산: 제경비가 줄면 일반관리비 · 이윤도 요율로 다시 계산한다 (처음 값)', () => {
    const s = S({}, { changeConfirmed: true }), f = fillWork(s.work), same = buildModel(s).end, ch = buildModel(s).change.cost;
    expect([same.V.gen, same.V.J]).toEqual([ch.get('gen'), ch.total]);
    const st = { ...s, work: { ...f, settle: { ...f.settle, amt: { e1_safety: 2_000_000 }, files: { e1: ['a'] } } } }, e = buildModel(st).end, d = ch.get('safety') - 2_000_000;
    expect(e.V.gen).toBe(Math.floor((ch.get('D') - d) * 0.06 + 1e-6));
    expect(e.V.profit).toBeLessThan(ch.get('profit'));
    check(st);
  });
  it('낙찰률 미적용 줄 — 도급 단가가 설계 단가 그대로이고, 표시는 출력에 없다', () => {
    const s = S(), id = 'L24', st = { ...s, design: mapSheet(s.design, (l) => (l.id === id ? { ...l, noRate: true } : l)) }, m = buildModel(st), m0 = buildModel(s);
    const at = (x: typeof m.start.sheet) => x.sections.flatMap((q) => flatten(q.lines)).find((r) => r.line.id === id)!.line;
    expect([at(m.start.sheet).lu, at(m.start.sheet).mu, at(m.start.sheet).eu]).toEqual([at(m.design.sheet).lu, at(m.design.sheet).mu, at(m.design.sheet).eu]);
    expect(m.start.cost.total0).toBeGreaterThan(m0.start.cost.total0);
    expect(JSON.stringify(check(st))).not.toMatch(/미적용/);
  });
  it('기성 원가계산서: 회차마다 금액 · 산출근거 · 도급액을 직접 적고, 다른 내역서는 그대로다', () => {
    const s = S(), m0 = buildModel(s), w = fillWork(s.work), st = (pin: object, fx: object = {}): State => ({ ...s, work: { ...w, pin: { ...w.pin, round2: pin }, fx: { ...w.fx, round2: fx } } });
    for (const key of ['indMat', 'dl', 'il', 'exp', 'ind', 'health', 'safety', 'env', 'perfGuar', 'etc', 'gen', 'profit', 'tech', 'waste', 'supplied', 'J'] as const) {
      const x = st({ [key]: 1_234_567 }), m = buildModel(x); check(x);
      expect([key, m.rounds[2].cost.get(key)]).toEqual([key, 1_234_567]);
      expect([m.start, m.change, m.rounds[0], m.rounds[1]].map((d) => d.cost.total)).toEqual([m0.start, m0.change, m0.rounds[0], m0.rounds[1]].map((d) => d.cost.total));
    }
    const cf = { ...s, changeConfirmed: true }; expect([lockedChange(cf, { ...st({ health: 0 }, { emp: '{B} × 0.02' }), changeConfirmed: true }), lockedChange(cf, { ...cf, work: { ...w, pin: { ...w.pin, start: { health: 0 } } } })]).toEqual([false, true]);
    // 이번 회차에 건강 · 연금 · 요양을 제외 (변경을 확정했어도)
    const z = { ...st({ health: 0, pension: 0, care: 0 }), changeConfirmed: true }, mz = buildModel(z), cz = mz.rounds[2].cost; check(z);
    expect(['health', 'pension', 'care'].map((k) => [cz.get(k as never), cz.rows.find((r) => r.key === k)!.basis])).toEqual([[0, '금회 제외'], [0, '금회 제외'], [0, '금회 제외']]);
    expect(cz.total).toBeLessThan(m0.rounds[2].cost.total); expect(claimOf(mz, 2, 'health').cum).toBe(m0.rounds[0].cost.get('health') + m0.rounds[1].cost.get('health'));
    const y = st({ ind: 500_000, J: 45_000_000 }, { emp: '{B} × 0.02' }), m = buildModel(y), c = m.rounds[2].cost; check(y);
    expect([c.get('ind'), c.get('emp'), c.total]).toEqual([500_000, Math.floor(c.get('B') * 0.02), 45_000_000]);
  });
  it('고정 비목은 변경에서 수량이 늘고 줄고 신규 항목이 생겨도 도급 금액 그대로다', () => {
    const s = S(), q = Object.fromEntries(buildModel(s).start.sheet.sections.filter((x) => x.section === 'main').flatMap((x) => flatten(x.lines)).filter((r) => !r.line.children).map((r, i) => [r.line.id, r.line.qty * (i % 3 ? 3 : 0)]));
    const K = ['health', 'pension', 'care', 'retire', 'safety'] as const;
    for (const more of [{}, { fixedKeys: ['health', 'ind'] as State['fixedKeys'] }, { work: { ...s.work, pin: { ...s.work?.pin, start: { health: 1_234_567 } } } as State['work'] }]) {
      const st: State = { ...s, ...more, change: { ...s.change, qty: q, added: [line('신규A')], at: { 신규A: 'L24' } } }, m = buildModel(st), a = (k: string) => m.start.cost.get(k as never), z = (k: string) => m.change.cost.get(k as never);
      check(st);
      const fix: readonly string[] = more && 'fixedKeys' in more ? more.fixedKeys! : K;
      for (const k of fix) { expect(a(k)).toBeGreaterThan(0); expect([k, z(k)]).toEqual([k, a(k)]); }
      expect(z('emp')).not.toBe(a('emp')); if ('fixedKeys' in more) expect(z('pension')).not.toBe(a('pension'));
    }
  });
  it('신규 항목의 낙찰률 적용을 끄면 설계 단가 그대로 들어간다', () => {
    const s = S(), st = { ...s, change: { ...s.change, added: [line('신규A'), line('신규B', { noRate: true })], at: { 신규A: 'L24', 신규B: 'L24' } } }, m = buildModel(st);
    const at = (id: string) => m.change.sheet.sections.flatMap((q) => flatten(q.lines)).find((r) => r.line.id === id)!.line;
    expect([at('신규B').lu, at('신규B').mu, at('신규B').eu]).toEqual([12_345, 678, 90]);
    expect(at('신규A').lu).toBe(Math.floor(12_345 * s.bidRate));
    expect(JSON.stringify(check(st))).not.toMatch(/미적용/);
  });
  it('신규단가 총괄표: 일위대가 · 단가산출 · 그 밖의 근거를 한 번씩, 원단가와 낙찰률 적용 줄로 싣는다', () => {
    const s = S(), B = s.basis, u = B.units[0], c = B.calcs[0], mk = Object.keys(B.mats)[0], sup = s.design.sections.find((x) => x.section === 'supplied')!.lines[0].children![0].id;
    const lk = (id: string, ref: string, more: object = {}) => line(id, { ref, link: true, lu: 0, mu: 0, eu: 0, ...more });
    const added = [lk('가', u.no), lk('나', c.no), lk('다', u.no), lk('라', u.no, { noRate: true }), lk('마', MAT_REF + mk), line('바', { ref: '견적1' }), lk('사', MACH_REF + B.machines![0].no), line('아', { lu: 0, mu: 0, eu: 0 })];
    const st = { ...s, change: { ...s.change, added, at: { 가: 'L24', 나: 'L24', 다: 'L24', 라: 'L24', 마: sup, 바: 'L24', 사: 'L24', 아: 'L24' } } }, m = buildModel(st), sh = check(st);
    const g = sh.find((x) => x.name === '신규단가총괄표')!, T = g.rows.slice(4).map((r) => r.map((q) => cellOf(q).v)), no = T.map((r) => r[0]).filter(Boolean);
    expect(no).toEqual(['신규1호표', '신규단산1', '신규기계1', '신규재료1', '신규견적1']);
    const at = (id: string) => m.change.sheet.sections.flatMap((q) => flatten(q.lines)).find((r) => r.line.id === id)!.line, i = T.findIndex((r) => r[0] === '신규단산1');
    expect([T[i][1], T[i][13]]).toEqual([c.name, c.no]);
    expect([T[i + 1][7], T[i + 1][9], T[i + 1][11]]).toEqual([at('나').lu, at('나').mu, at('나').eu]);
    expect([T[1][7], T[1][9], T[1][11]]).toEqual([at('라').lu, at('라').mu, at('라').eu]);
    // 관급자재 안의 항목은 낙찰률 적용 줄이 없다
    const k = T.findIndex((r) => r[0] === '신규재료1'); expect(String(T[k + 1][1])).not.toMatch(/낙찰률/);
    const order = docSheets(st, m, ['change']).map((x) => x.name); expect(order.slice(0, 6)).toEqual(['변경표지', '변경증감대비표', '변경원가계산서', '변경총괄표', '변경내역서', '신규단가총괄표']);
    expect(docSheets(s, buildModel(s), ['change']).some((x) => x.name === '신규단가총괄표')).toBe(false);
  });
  it('신규 근거: 기존 것을 그대로 쓰고, 가져와 고치고, 새로 써도 수식이 맞고 설계 · 도급은 그대로다', () => {
    const s0 = S(), m0 = buildModel(s0), deep = s0.basis.units.find((x) => x.lines.some((l) => l.kind === 'calc' || l.kind === 'unit' || l.kind === 'machine'))!, c0 = s0.basis.calcs.find((x) => x.lines?.some((l) => l.k === 'mach'))!;
    const mk = (b: typeof s0.basis, added: ReturnType<typeof line>[]): State => ({ ...s0, basis: b, change: { ...s0.change, added, at: Object.fromEntries(added.map((l) => [l.id, 'L24'])) } });
    const lk = (id: string, ref: string) => line(id, { ref, link: true, lu: 0, mu: 0, eu: 0 }), price = (st: State, id: string) => { const l = buildModel(st).co.added.find((x) => x.id === id)!; return [l.lu, l.mu, l.eu]; };
    // 1) 모든 기존 근거를 신규로 가져와도 금액이 같다 (비율 줄만 버림 대신 반올림이라 줄마다 1원까지 오를 수 있다)
    for (const n of [...s0.basis.units.map((x) => ({ k: 'unit' as const, id: x.no })), ...s0.basis.calcs.map((x) => ({ k: 'calc' as const, id: x.no })), ...s0.basis.machines!.map((x) => ({ k: 'mach' as const, id: x.no }))]) {
      const r = copyNew(s0.basis, n), units = computeUnits(r.b); const now = basisPrice(r.b, units, refOf(r.n))!, was = basisPrice(r.b, units, refOf(n))!, pct = n.k === 'unit' ? s0.basis.units.find((x) => x.no === n.id)!.lines.filter((x) => x.kind === 'pct').length : 0;
      if (!pct) expect([n.id, now]).toEqual([n.id, was]); else for (const c of ['l', 'm', 'e'] as const) { expect(now[c]).toBeGreaterThanOrEqual(was[c]); expect(now[c] - was[c]).toBeLessThanOrEqual(pct); }
    }
    // 2) 쓰고 있는 기존 호표 안의 노임을 고쳐 쓰면 그 호표까지 신규로 옮겨 가고, 설계 · 도급은 그대로
    const st = mk(s0.basis, [lk('가', deep.no), lk('나', c0.no)]), names = check(st).map((x) => x.name);
    expect(names).toEqual(expect.arrayContaining(['신규일위대가', '신규단가산출', '신규기계경비', '신규노무비']));
    const w = closure(st.basis, [{ k: 'unit', id: deep.no }, { k: 'calc', id: c0.no }]).filter((x) => x.k === 'labor');
    let b = st.basis, added = st.change.added;
    for (const n of w) { const r = forkNew(b, added, n); b = editNew<Wage>(r.b, r.n, (x) => ({ old: x.old + 10_000 })); added = r.added; }
    const s2 = mk(b, added as never), m2 = buildModel(s2); check(s2);
    expect(price(s2, '가')[0]).toBeGreaterThan(price(st, '가')[0]); expect(price(s2, '나')[0]).toBeGreaterThan(price(st, '나')[0]);
    expect([m2.design.cost.total, m2.start.cost.total]).toEqual([m0.design.cost.total, m0.start.cost.total]);
    const d = docSheets(s2, m2, ['design']); expect(JSON.stringify(d)).not.toMatch(/신규/);
    // 3) 처음부터 새로 쓴 호표: 새 재료 + 기존 노임 + 새 기계 + 새 단산 + 비율 + 직접 금액. 안 쓴 신규 근거는 엑셀에 없다
    const u = addNew(s0.basis, 'unit', { name: '강관비계', unit: '㎡' }), mt = addNew(u.b, 'mat', { name: '강관', unit: 'M' }), mc = addNew(mt.b, 'mach', { name: '고소작업차' }), ca = addNew(mc.b, 'calc', { name: '새산출', unit: 'M' }), no = addNew(ca.b, 'mat', { name: '안쓴재료' }), wn = Object.values(s0.basis.wages)[0].name;
    let q = editNew<Mat>(no.b, mt.n, () => ({ price: 3950 })); q = editNew<MachineDef>(q, mc.n, () => ({ losses: [{ name: '', price: 140_857_000, coef: 2598 }], fuelQty: 5.1, fuelPrice: 1675, sundry: 20, operator: wn }));
    q = editNew<CalcDef>(q, ca.n, () => ({ lines: [{ k: 'labor', wage: wn, n: 0.3, div: 7, base: 0, ind: 1 }, { k: 'mat', mat: mt.n.id, name: '강관', spec: '', f: [{ v: 1.5 }], base: 0, ind: 1 }, { k: 'q', q: 0.2, K: 0.9, f: 1, E: 0.6, Cm: 20, unit: '㎥/hr', base: 0, ind: 1 }, { k: 'mach', machine: mc.n.id, col: 'e', ops: [{ op: '÷', v: 'Q' }], base: 0, ind: 1 }, { k: 'pct', pct: 3, col: 'm', base: 0, ind: 1 }, { k: 'sub', label: '소 계', cols: {}, ind: 0 }] }));
    const L = (id: string, kind: 'mat' | 'labor' | 'machine' | 'calc' | 'pct' | 'fixed', ref: string | undefined, qty: number, more: object = {}) => ({ id, kind, name: id, spec: '', unit: '', qty, ref, ...more });
    q = editNew<UnitDef>(q, u.n, () => ({ lines: [L('a', 'mat', mt.n.id, 3.99), L('b', 'labor', wn, 0.05), L('c', 'machine', mc.n.id, 0.1), L('d', 'calc', ca.n.id, 2), L('e', 'pct', undefined, 2, { of: 'l', col: 'm' }), L('f', 'fixed', undefined, 1, { amt: 777, col: 'e' })] }));
    const s3 = mk(q, [lk('가', u.n.id)]), sh = check(s3); expect(price(s3, '가').every((x) => x > 0)).toBe(true);
    expect(JSON.stringify(sh)).not.toMatch(/안쓴재료|신규호-|신규재-/);
    expect(docSheets(s3, buildModel(s3), ['change']).map((x) => x.name).slice(5, 11)).toEqual(['신규단가총괄표', '신규일위대가', '신규단가산출', '신규기계경비', '신규재료비', '신규노무비']);
    expect(recheck(bookSheets(makeBook(s3, buildModel(s3), true), ['newsum', 'n:unit', 'n:calc', 'n:mach', 'n:mat', 'n:wage', 'nae:change']))).toEqual([]);
  });
  it('신규 일위대가의 비율(%) 줄은 반올림, 다른 줄과 기존 일위대가는 버림', () => {
    const s = S(), u = addNew(s.basis, 'unit', { name: '강관비계' }), w = (id: string, qty: number, l: number): UnitDef['lines'][number] => ({ id, kind: 'fixed', name: id, spec: '', unit: '인', qty, p: { l, m: 0, e: 0 } });
    const lines = [w('비계공', 0.05, 281_939), w('보통인부', 0.02, 172_068), { id: 'p', kind: 'pct' as const, name: '기구손료', spec: '', unit: '%', qty: 2, of: 'l' as const, col: 'l' as const }];
    const b = editNew<UnitDef>(u.b, u.n, () => ({ lines })), old = { ...b, units: [...b.units, { no: '제999호표', name: '', spec: '', unit: '', lines }] }, r = computeUnits(old);
    expect([r.get(u.n.id)!.lines.map((x) => x.l), r.get('제999호표')!.lines.map((x) => x.l)]).toEqual([[14_096, 3_441, 351], [14_096, 3_441, 350]]);
    check({ ...s, basis: b });
  });
  it('새로 쓴 단가는 내역서에서 고르기 전에도 총괄표에 모이고 낙찰률 적용 줄이 붙는다', () => {
    const s = S(), u = addNew(s.basis, 'unit', { name: '새호표', unit: '㎡' }), v = addNew(u.b, 'unit', { name: '빈호표' }), mt = addNew(v.b, 'mat', { name: '새재료', unit: 'M' }), inn = addNew(mt.b, 'mat', { name: '속재료', unit: 'M' });
    let b = editNew<Mat>(editNew<Mat>(inn.b, mt.n, () => ({ price: 3950 })), inn.n, () => ({ price: 1001 }));
    b = editNew<UnitDef>(b, u.n, () => ({ lines: [{ id: 'a', kind: 'mat', name: '속재료', spec: '', unit: 'M', qty: 3, ref: inn.n.id }] }));
    const st: State = { ...s, basis: b, change: { ...s.change, added: [], at: {} } }, m = buildModel(st), sh = check(st), T = sh.find((x) => x.name === '신규단가총괄표')!.rows.slice(4).map((r) => r.map((q) => cellOf(q).v));
    expect(T.filter((r) => r[0]).map((r) => [r[0], r[1], r[5]])).toEqual([['신규1호표', '새호표', 3003], ['신규재료1', '새재료', 3950]]);
    expect(T.filter((r) => /낙찰률 적용/.test(String(r[1]))).map((r) => r[5])).toEqual([3003, 3950].map((x) => Math.floor(x * s.bidRate)));
    const g = sh.find((x) => x.name === '신규단가총괄표')!; expect(g.rows.flatMap((r, i) => (/낙찰률 적용/.test(String(cellOf(r[1]).v)) ? [i] : []))).toEqual(Object.keys(g.rowColor ?? {}).map(Number));
    expect(JSON.stringify(sh)).not.toMatch(/빈호표/);
    expect(m.change.cost.total).toBe(buildModel({ ...s, change: st.change }).change.cost.total); // 공사비는 그대로
  });
  it('신규 일위대가: 노무비 · 재료비 · 경비 · 수량을 직접 쓴 줄과, 근거 단가 대신 직접 쓴 줄', () => {
    const s = S(), wn = Object.values(s.basis.wages)[0].name, u = addNew(s.basis, 'unit', { name: '직접', unit: '㎡' }), L = (id: string, more: object) => ({ id, kind: 'fixed' as const, name: id, spec: '', unit: '', qty: 1, ...more });
    const b = editNew<UnitDef>(u.b, u.n, () => ({ lines: [L('가', { qty: 2.5, p: { l: 1001, m: 203, e: 37 } }), L('나', { kind: 'labor', ref: wn, qty: 0.3, p: { l: 250_000, m: 0, e: 0 } }), L('', { p: { l: 0, m: 0, e: 0 } }), L('다', { kind: 'pct', qty: 3, of: 'l', col: 'm' })] }));
    const st: State = { ...s, basis: b, change: { ...s.change, added: [line('신규', { ref: u.n.id, link: true, lu: 0, mu: 0, eu: 0 })], at: { 신규: 'L24' } } }, sh = check(st), l = buildModel(st).co.added[0];
    expect([l.lu, l.mu, l.eu]).toEqual([2502 + 75_000, 507 + 2325, 92]);
    const g = sh.find((x) => x.name === '신규일위대가')!; expect(g.rows.slice(5, -1).length).toBe(3); // 빈 줄은 나오지 않는다
    expect(sh.some((x) => x.name === '신규노무비')).toBe(false);
    const rt = g.rows[g.rows.length - 1].map((x) => cellOf(x).v); expect([rt[1], rt[4], rt[8], rt[10], rt[12]]).toEqual(['  낙찰률 적용', '%', ...[l.lu, l.mu, l.eu].map((x) => Math.floor(x * s.bidRate))]);
    // 호표 수량 10: 줄은 10단위분, 내역서 단가는 10으로 나눈 값
    const s10: State = { ...st, basis: editNew<UnitDef>(b, u.n, () => ({ per: 10 })) }, l10 = buildModel(s10).co.added[0]; check(s10);
    expect([l10.lu, l10.mu, l10.eu]).toEqual([7750, 283, 9]);
    expect([splitSum({ l: 300, m: 100, e: 0 }, 1001, 'e'), splitSum({ l: 0, m: 0, e: 0 }, 500, 'm')]).toEqual([{ l: 751, m: 250, e: 0 }, { l: 0, m: 500, e: 0 }]);
  });
  it('도급 단가를 직접 고치면 그 단가로 이어지고, 비고에는 표시하지 않는다', () => {
    const s = S(), st = { ...s, design: mapSheet(s.design, (l) => (l.id === 'L24' ? { ...l, startUnit: { lu: 1000, mu: 200, eu: 30 } } : l)) }, m = buildModel(st);
    expect(m.change.sheet.sections.flatMap((q) => flatten(q.lines)).find((r) => r.line.id === 'L24')!.line.lu).toBe(1000);
    expect(JSON.stringify(check(st))).not.toMatch(/단가 고정/);
  });
  it('총괄표: 공종 다음에 원가계산서 비목이 모두 나오고, 줄을 빼고 넣을 수 있다', () => {
    const s = S({}, { changeConfirmed: true }), m = buildModel(s), name = (sh: ReturnType<typeof check>, n: string) => sh.find((x) => x.name === n)!.rows.slice(3).map((r) => String(cellOf(r[0]).v).trim());
    const base = check(s);
    for (const n of ['설계총괄표', '도급총괄표', '대비1총괄표', '하도급1총괄표', '직접시공총괄표', '변경총괄표', '준공총괄표']) expect([n, ['간접노무비', '산재보험료', '경비 소계', '순공사원가', '이윤', '부가가치세', '총공사비'].filter((x) => !name(base, n).includes(x))]).toEqual([n, []]);
    expect(name(base, '설계총괄표').length).toBe(m.design.sheet.sections.filter((x) => x.section === 'main').flatMap((x) => flatten(x.lines)).filter((r) => r.line.children).length + m.design.cost.rows.filter((r) => !((r.key === 'tech' || r.key === 'waste') && !r.amount && !m.start.cost.get(r.key))).length + 1);
    const add = [{ id: 'a', at: 'c:ind', ref: 'g:L24' }, { id: 'b', at: 'g:L24', name: '직접 쓴 줄', l: 100, e: 20, qty: 2, unit: '식' }, { id: 'c', at: '', ref: 'c:vat' }, { id: 'd', at: 'g:없는줄', name: '끝 줄', t: 500 }];
    for (const up of ['a', 'b'] as const) {
      const sh = check(S({ sum: { off: ['c:emp', 'c:vat'], add }, look: { ...fillWork().look, up } }, { changeConfirmed: true })), l = name(sh, '설계총괄표'), i = l.indexOf('산재보험료');
      expect([l[0], l[i + 2], l[i + 3], l.at(-1), l.includes('고용보험료'), l.filter((x) => x === '부가가치세').length]).toEqual(['부가가치세', '직접 쓴 줄', '건강보험료', '끝 줄', false, 1]);
    }
  });
  const COSTS = ['설계원가계산서', '도급원가계산서', '대비1원가계산서', '하도급1원가계산서', '직접시공원가계산서', '변경원가계산서', '준공원가계산서', '설계총괄표', '하도급1내역서', '직접시공내역서', '제경비정산'];
  const words = (sh: ReturnType<typeof check>, n: string) => sh.find((x) => x.name === n)!.rows.flat().map((c) => String(cellOf(c).v ?? '').replace(/^[\d. ]+/, '').trim());
  it('원가계산서: 어느 비목을 빼도 모든 내역서에서 줄이 없어지고 수식이 맞는다', () => {
    const OPT = ['mat', 'scrap', 'il', 'ind', 'emp', 'health', 'pension', 'care', 'retire', 'machGuar', 'safety', 'env', 'perfGuar', 'subGuar', 'etc', 'tech'] as const, NAME: Record<string, string> = { il: '간접노무비', health: '건강보험료', safety: '산업안전보건관리비', env: '환경보전비', etc: '기타경비' };
    const own = { subx: { s1: { ...SUBX0, val: { env: 100_000, il: 5 } } } };
    for (const k of OPT) {
      const st = S(own, { exclude: [k], changeConfirmed: true }), sh = check(st), m = buildModel(st);
      expect([k, m.design.cost.rows.some((r) => r.key === k)]).toEqual([k, false]);
      if (NAME[k]) for (const n of COSTS) expect([k, n, words(sh, n).includes(NAME[k])]).toEqual([k, n, false]);
    }
    const none = check(S(own, { exclude: [...OPT], changeConfirmed: true }));
    const col = (c: number) => none.find((x) => x.name === '설계원가계산서')!.rows.slice(3).map((r) => String(cellOf(r[c]).v ?? '')).join('');
    expect([col(0).slice(0, 5), col(1)]).toEqual(['순공사원가', '재료비노무비경비']);
  });
  it('원가계산서: 직접 적은 금액과 바꾼 산출근거가 수식까지 맞는다', () => {
    const extraCost = [{ id: 'a', label: '석면분담금', where: 'exp' as const, rate: 0.0006, base: 'B' as const }, { id: 'c', label: '보험', where: 'afterD' as const, amount: 5000 }];
    const pin = { design: { indMat: 70_000_000, dl: 100_000_000, exp: 9_000_000, scrap: -500_000, ind: 1, perfGuar: 250_000, safety: 4_000_000, 'x:a': 77, profit: 20_000_000, waste: 3_000_000, supplied: 9 }, start: { il: 11_000_000, health: 3_000_000, 'x:a': 5 }, change: { gen: 12_000_000, emp: 3 } };
    const fx = { design: { env: '( {A} + {dl} ) × 0.02', subGuar: '{exp} × 0.1', safety: '{B} × 0.03 + 5000' }, start: { etc: '( {A} + {B} + {env} ) × 0.05', 'x:a': '{etc} × 0.1 + {subGuar}', gen: '{D} × 0.05', profit: '( {B} + {C} ) × 0.1', safety: '{dl} × 0.01' }, change: { env: '1234567', profit: '{gen} × 0.5 + {D} ÷ 20', 'x:c': '{gen} × 0.01' } };
    const amt = { b1_health: 1_000_000, f1_env: 10 }, files = { b1: ['a'], f1: ['b'] }, f0 = fillWork(initial().work), settle = { ...f0.settle, amt, files };
    for (const w of [{ pin }, { fx }, { pin, fx }, { pin: { ...pin, design: { J: 300_000_000 }, change: { J: 281_234_567 } }, fx }, { fx, contractJ: null }, { pin, contractJ: null }] as Partial<Work>[]) for (const over of ['re', 'keep'] as const) check(S({ ...w, settle: { ...settle, over: over as never }, base: { 0: 'start', 1: 'change', 2: 'phase0' } }, { extraCost, changeConfirmed: true }));
    const m = buildModel(S({ pin, fx, contractJ: null }, { extraCost })), g = (d: 'design' | 'start' | 'change', k: string) => m[d].cost.get(k as never);
    expect([g('design', 'A'), g('design', 'ind'), g('design', 'profit'), g('design', 'perfGuar')]).toEqual([69_500_000, 1, 20_000_000, 250_000]);
    expect(g('design', 'env')).toBe(Math.trunc((69_500_000 + 100_000_000) * 0.02));
    expect([g('start', 'health'), g('start', 'il'), g('start', 'env')]).toEqual([3_000_000, 11_000_000, Math.trunc((g('start', 'A') + g('start', 'dl')) * 0.02 + 1e-6)]);
    expect([g('start', 'safety'), g('change', 'env'), g('change', 'gen')]).toEqual([Math.trunc(g('start', 'dl') * 0.01 + 1e-6), 1_234_567, 12_000_000]);
    const j = buildModel(S({ pin: { design: { J: 300_000_000 }, change: { J: 281_234_567 } } }));
    expect([j.design.cost.total, j.change.cost.total]).toEqual([300_000_000, 281_234_567]);
  });
  it('하도급 제경비를 비목마다 넣고 빼도 세 내역서 수식이 맞는다', () => {
    const extraCost = [{ id: 'a', label: '석면분담금', where: 'exp' as const, rate: 0.0006, base: 'B' as const }, { id: 'b', label: '임금채권부담금', where: 'exp' as const, rate: 0.0009, base: 'B' as const }, { id: 'c', label: '보험', where: 'afterD' as const, rate: 0.002, base: 'D' as const }];
    const s0 = S({}, { extraCost }), keys = buildModel(s0).subs[0].fees.map((f) => f.key), pin = { start: { perfGuar: 900_000, subGuar: 700_000 } };
    expect(keys).toEqual(expect.arrayContaining(['il', 'ind', 'env', 'etc', 'gen', 'x:a', 'x:b', 'x:c']));
    const mode = (v: string, ks: string[]) => ({ subx: { s1: { ...SUBX0, mode: Object.fromEntries(ks.map((k) => [k, v])) as never } } }), all1 = [...keys, 'perfGuar', 'subGuar'];
    check(S({ ...mode('fix', all1), pin }, { extraCost })); check(S({ ...mode('none', all1), pin }, { extraCost })); check(S(mode('fix', ['x:b', 'x:c']), { extraCost }));
    for (const k of keys) for (const v of ['fix', 'none']) {
      const x = buildModel(S(mode(v, [k]), { extraCost })).subs[0];
      expect([k, v, x.T[k] > 0, x.S[k] > 0]).toEqual([k, v, v === 'fix', v === 'fix']);
      expect(x.S.H).toBe(x.S.D + x.S.gen + x.S.profit + x.S['x:c']);
    }
    for (const fx of [{}, { design: { safety: '( {A} + {B} ) × 0.03' } }, { start: { safety: '{dl} × 0.01 + {health}', care: '( {health} + {pension} ) × 0.1', 'x:a': '{care} × 0.5 + {env}' } }]) check(S({ fx: fx as Work['fx'] }, { extraCost, costOpt: { safetyBase: 5000 } }));
    for (const off of [['health'], ['health', 'pension', 'il', 'env'], ['care']]) for (const fx of [{}, { start: { care: '( {health} + {pension} ) × 0.1', 'x:a': '{care} × 0.5 + {env}' } }]) check(S({ fx: fx as Work['fx'], subx: { s1: { ...SUBX0, mode: { ...Object.fromEntries(keys.map((k) => [k, 'fix'])), ...Object.fromEntries(off.map((k) => [k, 'none'])) } as never } } }, { extraCost }));
    const sheet = check(S(mode('fix', ['x:a']), { extraCost })), w = words(sheet, '하도급1원가계산서');
    expect([w.includes('석면분담금'), w.includes('임금채권부담금'), words(sheet, '하도급1내역서').includes('석면분담금')]).toEqual([true, false, true]);
    // 내역서 경비 공종(이윤 제외)도
    const d = initial().design, ns = { ...d, sections: [...d.sections, { section: 'cost' as const, lines: [{ ...line('품질시험비'), noProfit: true }] }] }, q = buildModel(S({}, { design: ns })).subs[0].fees.find((f) => f.key.startsWith('s:'));
    expect(q).toBeTruthy(); check(S(mode('fix', [q!.key]), { design: ns }));
  });
  it('기타경비는 어느 내역서에서나 추가 비목 아래, 경비 소계 바로 위', () => {
    const extraCost = [{ id: 'a', label: '석면분담금', where: 'exp' as const, rate: 0.0006, base: 'B' as const }, { id: 'b', label: '임금채권부담금', where: 'exp' as const, rate: 0.0009, base: 'B' as const, at: 'etc' as const }, { id: 'c', label: '품질관리비', where: 'exp' as const, amount: 7000, at: 'ind' as const }];
    const st = S({ subx: { s1: { ...SUBX0, mode: { 'x:a': 'fix', 'x:b': 'fix' } } } }, { extraCost, changeConfirmed: true }), m = buildModel(st), sh = check(st);
    for (const d of [m.design, m.start, m.change, m.end]) { const r = d.cost.rows, i = r.findIndex((x) => x.key === 'etc'); expect([r[i + 1].key, r[i].no, r[i + 1].basis]).toEqual(['C', '21', '(6 ~ 21)']); }
    expect(m.design.cost.rows.filter((r) => r.extra).map((r) => r.no).sort()).toEqual(['18', '19', '20']);
    for (const n of COSTS) { const w = words(sh, n), i = w.indexOf('기타경비'); if (n !== '제경비정산' && w.includes('석면분담금')) expect([n, i > w.indexOf('석면분담금'), i > w.indexOf('임금채권부담금')]).toEqual([n, true, true]); }
  });
  it('하도급 이윤 단수조정과 맞춘 하도급대상액이 수식까지 맞는다', () => {
    const goal = { subx: { s1: { ...SUBX0, goal: 15_500_000 } } }, round = { roundAdj: { start: -3_000_000 } };
    check(S({ contractJ: 270_000_000 })); check(S({ contractJ: 290_000_000, ...goal })); check(S({ contractJ: null }, round)); check(S({ contractJ: null, ...goal }, round)); check(S({ contractJ: null, pin: { start: { profit: 9_000_000 } } }, round));
    const both = { subx: { s1: { ...SUBX0, goal: 15_500_000, goalS: 13_210_000 } } };
    check(S(both)); check(S({ contractJ: 270_000_000, subx: { s1: { ...SUBX0, goalS: 12_345_670 } } })); check(S(both, { subs: initial().subs.map((x) => ({ ...x, pick: [] })) }));
    check(S({ ...goal, fx: { start: { profit: '( {B} + {C} ) × 0.1' } } })); check(S(goal, { subs: initial().subs.map((x) => ({ ...x, pick: [] })) }));
  });
  it('설계가 대비: 하도급대상액(설계)은 설계 단가 · 설계 요율, 하도급액은 대비내역서와 같다', () => {
    const sh = check(S()), m = buildModel(S()), x = m.subs[0], R = m.R0, f = (v: number) => Math.floor(v + 1e-6), P = x.P;
    const des = m.design.sheet.sections.flatMap((q) => flatten(q.lines)).filter((r) => x.has.has(r.line.id)), sum = (k: 'l' | 'm' | 'e') => des.reduce((z, r) => z + r.amount[k], 0);
    expect([P.dl, P.A, P.exp, P.il]).toEqual([sum('l'), sum('m'), sum('e'), f(sum('l') * R.il)]);
    expect([P.safety, P.gen, P.vat, P.J]).toEqual([f((P.A + P.dl) * R.safety), f(P.D * R.gen), f(P.H * R.vat), P.H + P.vat]);
    expect(P.J).toBeGreaterThan(x.T.J);
    const g = sh.find((y) => y.name === '설계대비1원가계산서')!, row = g.rows.find((r) => /도급액/.test(String(cellOf(r[0]).v)))!;
    expect(row.slice(4, 8).map((c) => cellOf(c).v)).toEqual([m.start.cost.total, P.J, x.T.J, x.S.J]);
    expect(Number(cellOf(row[8]).v)).toBeCloseTo(x.S.J / P.J, 10);
    // 뒤에 붙는 하도급대상 서류: 대비표의 하도급대상액과 같다
    for (const [n, V] of [['대상설계1', x.P], ['대상도급1', x.T]] as const) {
      const at = (t: string, re: RegExp, c: number) => cellOf(sh.find((y) => y.name === n + t)!.rows.find((r) => r.some((z) => re.test(String(cellOf(z).v))))![c]).v;
      expect([n, at('원가계산서', /^하도급대상액$/, 4), at('총괄표', /^하도급대상액$/, 4), at('내역서', /^총공사비$/, 5)]).toEqual([n, V.J, V.J, V.J]);
    }
    expect(sh.map((y) => y.name).filter((n) => /^(설계대비1|대상.*1)/.test(n))).toEqual(['설계대비1표지', '설계대비1원가계산서', '설계대비1총괄표', '설계대비1내역서', '대상설계1원가계산서', '대상설계1총괄표', '대상설계1내역서', '대상도급1원가계산서', '대상도급1총괄표', '대상도급1내역서']);
    // 만들지 않았으면 전체 묶음에도 없다
    expect(all(S({ desCmp: false })).some((y) => y.name.startsWith('설계대비') || y.name.startsWith('대상'))).toBe(false);
    // 설계 요율 · 설계 산출근거 · 설계 금액 맞추기 · 설계 단수조정
    check(S({ startRates: { il: 0.1, safety: 0.02 }, pin: { design: { J: 300_000_000, safety: 5_000_000 } }, fx: { design: { care: '( {health} + {pension} ) × 0.1' }, start: { care: '{health} × 0.2' } } }));
    check(S({ subx: { s1: { ...SUBX0, goal: 15_500_000, goalS: 13_000_000 } } }, { roundAdj: { design: -990, start: 1234 }, costOpt: { safetyBase: 3_300_000, matDirect: true } }));
    check(S({}, { subs: initial().subs.map((y) => ({ ...y, pick: [] })) }));
  });
  it('산출근거 읽기', () => {
    const nos = new Map([['A', 'A'], ['4', 'dl'], ['6', 'exp']]), all = new Set(['A', '4', '6', '7', 'D']), p = (t: string) => { const r = parseBasis(t, nos, all); return 'f' in r ? r.f : 'X'; };
    expect([p('(a+4)*0.0293'), p('(A + 4 + 6) × 3%'), p('1,200,000'), p('−A ÷ 2 + 12')]).toEqual(['( {A} + {dl} ) × 0.0293', '( {A} + {dl} + {exp} ) × 0.03', '1200000', '- {A} ÷ 2 + 12']);
    expect(['D × 0.1', 'A × ', '(A + 4', 'A ÷ 4', 'Z', '한글', 'A B', ''].map(p)).toEqual(Array(8).fill('X'));
    expect([evalBasis('( {A} + {dl} ) × 0.5 - 1', (k) => (k === 'A' ? 10 : 4)), splitRate('( {A} + {dl} ) × 0.5')?.rate, splitRate('{A} + {dl} × 0.5')]).toEqual([6, 0.5, null]);
  });
  it('원가계산서: 넣은 비목이 고른 줄 아래에 놓이고 수식이 맞는다', () => {
    const extraCost = [{ id: 'b', label: '둘째', where: 'exp' as const, rate: 0.01, base: 'A+B' as const, at: 'x:a' as const }, { id: 'a', label: '첫째', where: 'exp' as const, amount: 1_000_000, at: 'ind' as const }, { id: 'c', label: '보험', where: 'afterD' as const, rate: 0.002, base: 'D+gen' as const, at: 'gen' as const }, { id: 'd', label: '길잃음', where: 'exp' as const, amount: 7, at: 'gen' as const }, { id: 'e', label: '뺀줄아래', where: 'exp' as const, amount: 9, at: 'emp' as const }];
    for (const exclude of [[], ['emp', 'etc']] as const) {
      const st = S({}, { extraCost, exclude: [...exclude], changeConfirmed: true }), r = buildModel(st).design.cost.rows.map((x) => x.label);
      expect(r.slice(r.indexOf('산재보험료'), r.indexOf('산재보험료') + 5)).toEqual(exclude.length ? ['산재보험료', '첫째', '둘째', '뺀줄아래', '건강보험료'] : ['산재보험료', '첫째', '둘째', '고용보험료', '뺀줄아래']);
      expect([r[r.indexOf('일반관리비') + 1], r[r.indexOf('순공사원가') - 2]]).toEqual(['보험', exclude.length ? '길잃음' : '기타경비']);
      check(st);
    }
  });
  it('차수 기준 기성', () => { check(S({ base: { 0: 'phase0', 1: 'phase1', 2: 'phase0' }, tech: 1_000_000 })); });
});

it('금액 칸에는 값이 아니라 수식이 들어간다 (입력 칸은 파란 글자)', () => {
  const s = S(), m = buildModel(s), sh = docSheets(s, m, ['start']);
  const n = sh.find((x) => x.name === '도급내역서')!, ids = new Set(m.start.sheet.sections.flatMap((x) => flatten(x.lines)).map((r) => r.line.id));
  expect(n.rows.length - 4).toBe(ids.size);
  for (const r of n.rows.slice(4)) for (const c of [4, 5, 6, 7, 8, 9, 10, 11]) { const o = cellOf(r[c]); if (typeof o.v === 'number' && o.v !== 0 && !o.f) throw new Error(`값 ${o.v}`); }
  const price = n.rows.map((r) => cellOf(r[6]).f).find((f) => f?.startsWith('TRUNC('));
  expect(price).toMatch(/^TRUNC\('설계내역서'!G\d+\*'기본정보'!\$B\$\d+,0\)$/);
  const names = sh.map((x) => x.name);
  for (const x of ['도급표지', '도급원가계산서', '도급총괄표', '설계내역서', '기본정보', '일위대가', '단가산출', '기계경비', '재료비단가', '노임단가']) expect(names).toContain(x);
});
