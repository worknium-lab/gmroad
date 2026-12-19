// 공종 번호(1 · 1.1) 양식 엑셀 — 익명화한 최소 샘플로 가져오기 · 엔진 · 엑셀 수식 연결을 확인한다
import { describe, it, expect } from 'vitest';
import { combine, defaultCfg, parseSheet, type Book, type Raw, type SheetKind } from '../importXlsx';
import {
  applyRate, computeUnits, costSheet, floor, lineAmount, resolveSheet, sectionAmount, flatten, costLines, MAT_REF,
  type Line, type Sheet,
} from '../engine';
import { buildModel } from '../model/model';
import { docSheets, makeBook } from '../book';
import { recheck } from './formula';
import { blankState, type State } from '../store';
import { cellOf, type SheetSpec } from '../xlsx';

const T = (r: number, c: number) => Math.trunc(r * c);

/* ---------- 샘플 엑셀 (값만 — 수식 결과) ---------- */
// 노임 · 자재
const W = { 보통인부: 100000, 기술자: 200000 };
const labor: Raw[] = [['노임단가'], [], ['No', '품 명', '규 격', '단위', '적용단가'], [1, '보 통 인 부', '', '인', W.보통인부], [2, '기술자', '', '인', W.기술자]];
const mat: Raw[] = [['자재단가'], [], ['No', '품 명', '규 격', '단위', '가격정보', '', '물가자료', '', '적용단가'], ['', '', '', '', '단 가', 'page', '단 가', 'page', ''],
  [1, '페인트', 'A형', 'ℓ', 1200, '', 1000, '', 1000],
  [2, '고철', '경량', 'Ton', '', '', '', '', -300000],
  [3, '검토 수수료', '', '건', 50000, '', '', '', 50000],
  [4, '받침', 'B형', 'EA', 2000000, '', '', '', 2000000]];
// 단가산출 · 기계경비 총괄
const calcSum: Raw[] = [['단가산출총괄표'], [], ['No', '품 명', '규 격', '단위', '합 계', '노무비', '재료비', '경 비'], [1, '운반', '', 'Ton', 3000, 1000, 0, 2000]];
const machSum: Raw[] = [['기계경비총괄표'], [], ['No', '품 명', '규 격', '단위', '합 계', '노무비', '재료비', '경 비'], [1, '코어드릴', '6"', 'hr', 470, 0, 0, 470]];
// 일위대가: 제1호표 (노임·자재·노무비의 %), 제2호표 (기준 줄 + 경비의 % + 경비 칸 자재 + 기계)
const u1 = { l1: T(0.015, W.보통인부), m1: T(0.08, 1000) };
const u1p = Math.trunc((2 / 100) * u1.l1);
const u2base = T(10, W.기술자); // 기준 줄 (합계 제외)
const u2a = Math.trunc((2 / 100) * u2base); // 노무비의 2% → 경비
const u2b = T(1, 50000); // 경비 칸 자재
const u2c = T(0.061, 470); // 기계
const u2d = Math.trunc((1 / 100) * (u2a + u2b + u2c)); // 경비의 1%
const unitSheet: Raw[] = [['일위대가'], [], ['호 표', '품 명', '규 격', '수 량', '단위', '합 계', '', '노무비', '', '재료비', '', '경 비', '', '비 고'],
  ['', '', '', '', '', '단 가', '금 액', '단 가', '금 액', '단 가', '금 액', '단 가', '금 액', ''],
  ['제1호표', '도장', '1회', '', '㎡', '', u1.l1 + u1.m1 + u1p, '', u1.l1, '', u1.m1 + u1p, '', 0, ''],
  ['', '페인트', 'A형', 0.08, 'ℓ', 1000, u1.m1, 0, 0, 1000, u1.m1, 0, 0, ''],
  ['', '보통인부', '', 0.015, '인', W.보통인부, u1.l1, W.보통인부, u1.l1, 0, 0, 0, 0, ''],
  // 줄 금액이 0.6 · 0.7 — 줄마다 원 미만 버리면 0, 소수 1자리로 더하면 1
  ['', '신너', '1종', 0.0006, 'ℓ', 1000, 0, 0, 0, 1000, 0, 0, 0, ''],
  ['', '신너', '2종', 0.0007, 'ℓ', 1000, 0, 0, 0, 1000, 0, 0, 0, ''],
  ['', '기구손료', '노무비의', 2, '%', u1.l1, u1p, '', 0, u1.l1, u1p, '', 0, ''],
  [],
  ['제2호표', '관리비', '', '', '식', '', u2a + u2b + u2c + u2d, '', 0, '', 0, '', u2a + u2b + u2c + u2d, ''],
  ['', '기술자', '', 10, '인', W.기술자, u2base, W.기술자, u2base, 0, 0, 0, 0, ''],
  ['', '교육비', '노무비의', 2, '%', u2base, u2a, '', 0, '', 0, u2base, u2a, ''],
  ['', '검토 수수료', '', 1, '건', 50000, u2b, '', 0, '', 0, 50000, u2b, ''],
  ['', '코어드릴', '6"', 0.061, 'hr', 470, u2c, 0, 0, 0, 0, 470, u2c, ''],
  ['', '예비비', '경비의', 1, '%', u2a + u2b + u2c, u2d, '', 0, '', 0, u2a + u2b + u2c, u2d, ''],
];
const U1 = { l: u1.l1, m: u1.m1 + u1p, e: 0 };
const U2 = { l: 0, m: 0, e: u2a + u2b + u2c + u2d };
const unitSum: Raw[] = [['일위대가총괄표'], [], ['호 표', '품 명', '규 격', '단위', '합 계', '노무비', '재료비', '경 비'],
  ['제1호표', '도장', '1회', '㎡', U1.l + U1.m, U1.l, U1.m, 0], ['제2호표', '관리비', '', '식', U2.e, 0, 0, U2.e]];
// 내역서 — 공종 번호, 관급자재대(% 금액 줄), 기술사용료(참고 줄 + % 금액 줄), 품질관리비
const q1 = 10, q2 = 3, q3 = 2.5;
const a1 = { l: T(q1, U1.l), m: T(q1, U1.m) };
const a2 = { e: T(q2, 3000) }; // 단산1 을 경비로 (중기운반처럼)
const a3 = { m: T(q3, -300000) };
const main = a1.l + a1.m + a2.e + a3.m;
const techBase = 1000000, techAmt = 80100; // 원본처럼 8% 와 조금 다른 금액을 직접 쓴 줄
const nae: Raw[] = [['내역서'], [], ['공종', '품 명', '규 격', '수 량', '단위', '합 계', '', '노무비', '', '재료비', '', '경 비', '', '비 고'],
  ['', '', '', '', '', '단 가', '금 액', '단 가', '금 액', '단 가', '금 액', '단 가', '금 액', ''],
  ['', '순 공 사 비', '', '', '', '', main, '', '', '', '', '', '', ''],
  ['', '가나교', '', '', '', '', main, '', '', '', '', '', '', ''],
  ['1', '보수공', '', '', '', '', main, '', '', '', '', '', '', ''],
  ['1.1', '도장공', '', '', '', '', a1.l + a1.m + a2.e, '', '', '', '', '', '', ''],
  ['', '도장', '1회', q1, '㎡', U1.l + U1.m, a1.l + a1.m, U1.l, a1.l, U1.m, a1.m, 0, 0, '일위1참조'],
  ['', '운반', '', q2, 'Ton', 3000, a2.e, 0, 0, 0, 0, 3000, a2.e, '단산1참조'],
  ['1.2', '사급자재', '', '', '', '', a3.m, '', '', '', '', '', '', ''],
  ['', '고철', '경량', q3, 'Ton', -300000, a3.m, 0, 0, -300000, a3.m, 0, 0, ''],
  ['1', '관급자재대', '', '', '', '', 2000000 * 4 + 43000, '', '', '', '', '', '', ''],
  ['', '받침', 'B형', 4, 'EA', 2000000, 8000000, 0, 0, 2000000, 8000000, 0, 0, ''],
  ['', '조달수수료', '', 0.54, '%', 8000000, 43000, 0, 0, 0, 0, 8000000, 43000, ''],
  ['2', '기술사용료', '', '', '', '', techAmt, '', '', '', '', '', '', ''],
  ['', '대상 공사', '', 1, '식', techBase, techBase, 0, 0, 0, 0, techBase, techBase, ''],
  ['', '기술사용료', '8%', 8, '%', techBase, techAmt, 0, 0, 0, 0, techBase, techAmt, ''],
  ['3', '품질관리비', '', '', '', '', U2.e, '', '', '', '', '', '', ''],
  ['', '품질관리비', '', 1, '식', U2.e, U2.e, 0, 0, 0, 0, U2.e, U2.e, '일위2참조'],
];
const cost: Raw[] = [['원가계산서'], [], ['비 목', '', '', '구분', '금 액', '요율', '산 출 근 거'],
  ['', '노', '간 접 노 무 비', 5, 0, 0.15, '4 × 0.15'],
  ['', '', '산업안전보건관리비', 14, 0, '2.5%', '((A + 4) + (J-43000)/1.1) × 0.025 +3000000'],
  ['', '', '석면분담금', '', 0, 0.00006, 'B × 0.006%'],
  ['', '', '이 윤', 'F', 0, '15%', '(B + C + E) × 0.15'],
  ['', '', '도 급 액', 'I', 123456000, '', '(G + H)'],
];

function book(): { book: Book; cfgs: ReturnType<typeof defaultCfg>[] } {
  const sheets: [string, Raw[], SheetKind][] = [['내역서', nae, 'nae'], ['원가계산서', cost, 'cost'], ['일위대가총괄표', unitSum, 'unitSum'], ['일위대가', unitSheet, 'unit'],
    ['단가산출총괄표', calcSum, 'calcSum'], ['기계경비총괄표', machSum, 'machSum'], ['자재단가', mat, 'mat'], ['노임단가', labor, 'labor']];
  return { book: { name: 'x.xls', sheets: sheets.map(([name, rows]) => ({ name, rows })) }, cfgs: sheets.map(([, rows, k]) => defaultCfg(rows, k)) };
}

describe('공종 번호 양식 가져오기', () => {
  const { book: b, cfgs } = book();
  const out = combine(b, cfgs, '샘플', { wages: {} });
  const sh = out.design!;
  const all = sh.sections.flatMap((s) => flatten(s.lines)).map((r) => r.line);
  const byName = (n: string, k = 0) => all.filter((l) => l.name === n)[k];

  it('번호의 점 개수로 단계 · 관급 다음 공종은 원가계산서 경비 묶음', () => {
    const p = parseSheet(nae, cfgs[0]);
    expect(p.note.some((n) => n.includes('공종 번호'))).toBe(true);
    const root = sh.sections.find((s) => s.section === 'main')!.lines[0];
    expect(root.name).toBe('가나교');
    expect(root.children![0].mark).toBe('1');
    expect(root.children![0].children!.map((l) => l.mark)).toEqual(['1.1', '1.2']);
    expect(sh.sections.find((s) => s.section === 'supplied')!.lines[0].name).toBe('관급자재대');
    const cost = sh.sections.find((s) => s.section === 'cost')!.lines;
    expect(cost.map((l) => l.name)).toEqual(['기술사용료', '품질관리비']);
    expect(cost[0].noProfit).toBe(true);
  });

  it('금액을 직접 쓴 % 줄은 수량 1 식 · 공종 금액에 안 들어가는 줄은 참고 줄', () => {
    const fee = byName('조달수수료');
    expect([fee.qty, fee.unit, fee.eu]).toEqual([1, '식', 43000]);
    expect(fee.note).toContain('원본 0.54 %');
    expect(byName('대상 공사').memo).toBe(true);
    expect(lineAmount(all.find((l) => l.name === '기술사용료' && l.children)!).t).toBe(techAmt);
  });

  it('근거 연결 — 값이 같으면 연결, 경비로 쓴 단산은 asExpense, 사급자재는 자재단가', () => {
    expect(byName('도장', 0)).toMatchObject({ ref: '제1호표', link: true });
    expect(byName('운반')).toMatchObject({ ref: '단산1', link: true, asExpense: true });
    expect(byName('고철')).toMatchObject({ ref: MAT_REF + '고철|경량', link: true });
    expect(byName('품질관리비', 1)).toMatchObject({ ref: '제2호표', link: true });
    expect(byName('품질관리비', 1).asExpense).toBeUndefined();
    expect(out.mats['고철|경량'].price).toBe(-300000);
  });

  it('호표 — 줄 금액 원 미만 버림, 기준 줄, 경비의 %, 경비 칸 자재, 기계경비 총괄 연결', () => {
    expect(out.lineDigits).toBe(0);
    const u2 = out.units.find((u) => u.no === '제2호표')!;
    expect(u2.lines[0].memo).toBe(true);
    expect(u2.lines.find((l) => l.name === '예비비')).toMatchObject({ kind: 'pct', of: 'e', col: 'e' });
    expect(u2.lines.find((l) => l.name === '검토 수수료')).toMatchObject({ kind: 'mat', col: 'e' });
    expect(u2.lines.find((l) => l.name === '코어드릴')).toMatchObject({ kind: 'calc', ref: '기계1' });
    const uc = computeUnits({ wages: out.wages, mats: out.mats, units: out.units, calcs: out.calcs, lineDigits: out.lineDigits });
    expect(uc.get('제1호표')!.total).toEqual(U1);
    expect(uc.get('제2호표')!.total).toEqual(U2);
    expect(out.report.some((r) => r.startsWith('호표 합계 2/2'))).toBe(true);
  });

  it('원가계산서 — 요율, 표준이 아닌 요율 비목은 추가 비목, 산업안전 기초액 · 관급 포함, 도급액', () => {
    expect(out.rates).toMatchObject({ il: 0.15, safety: 0.025, profit: 0.15 });
    expect(out.extraCost).toMatchObject([{ label: '석면분담금', base: 'B', rate: 0.00006, where: 'exp' }]);
    expect(out.costOpt).toEqual({ safetyBase: 3000000, safetySupplied: true });
    expect(out.costTotals?.J).toBe(123456000);
  });

  it('설계 순공사비 = 엑셀', () => {
    const b2 = { wages: out.wages, mats: out.mats, units: out.units, calcs: out.calcs, lineDigits: out.lineDigits };
    const d = resolveSheet(sh, b2);
    expect(sectionAmount(d, 'main').t).toBe(main);
    expect(costLines(d).map((c) => [c.label, c.amount, !!c.noProfit])).toEqual([['기술사용료', techAmt, true], ['품질관리비', U2.e, false]]);
  });
});

it('원가계산서 — 재료비는 원본의 줄을 따른다 (직접 · 간접)', () => {
  const cfg = (rows: Raw[]) => parseSheet(rows, defaultCfg(rows, 'cost')).costOpt?.matDirect;
  const put = (a: number | string, b: number | string): Raw[] => [...cost.slice(0, 3), ['', '재', '직 접 재 료 비', 1, a, '', ''], ['', '료', '간 접 재 료 비', 2, b, '', ''], ...cost.slice(3)];
  expect([cfg(put('63,260,540', '')), cfg(put('', 63260540)), cfg(cost), cfg(put(10, 5))]).toEqual([true, false, undefined, true]);
});

describe('엔진 — 착공 · 원가계산서', () => {
  const g = (children: Line[], o: Partial<Line> = {}): Line => ({ id: 'g' + children.map((c) => c.id).join(''), level: 2, mark: '', name: 'g', spec: '', unit: '', qty: 0, lu: 0, mu: 0, eu: 0, children, ...o });
  const it0 = (id: string, o: Partial<Line>): Line => ({ id, level: 0, mark: '', name: id, spec: '', unit: '', qty: 1, lu: 0, mu: 0, eu: 0, ...o });

  it('원 미만 버림은 TRUNC — 음수 단가 × 낙찰률은 0 쪽으로', () => {
    expect(floor(-286390.4)).toBe(-286390);
    expect(floor(286390.9)).toBe(286390);
    expect(floor(-16562240.000000002)).toBe(-16562240);
  });

  it('착공: 낙찰률 · 착공 단가 고정 · 낙찰률 미적용 · 착공 % 줄 (참고 줄 포함 금액)', () => {
    const sheet: Sheet = { sections: [
      { section: 'main', lines: [g([it0('a', { qty: 2, lu: 1000, mu: -333 })])] },
      { section: 'supplied', lines: [g([it0('s', { mu: 500, startUnit: { lu: 0, mu: 400, eu: 0 } })])] },
      { section: 'cost', lines: [g([it0('base', { eu: 10000, memo: true }), it0('fee', { eu: 777, startPct: { of: 't', pct: 8, to: 'e' } })]), g([it0('q', { eu: 999, noRate: true })])] },
    ] };
    const st = applyRate(sheet, 0.9, { skipSupplied: true, start: true });
    const L = (id: string) => st.sections.flatMap((s) => flatten(s.lines)).find((r) => r.line.id === id)!.line;
    expect([L('a').lu, L('a').mu]).toEqual([900, -299]);
    expect(L('s').mu).toBe(400);
    expect(L('base').eu).toBe(9000);
    expect(L('fee').eu).toBe(720); // 9000 × 8%
    expect(L('q').eu).toBe(999);
    // 참고 줄은 공종 합계에서 빠진다
    expect(costLines(st).map((c) => c.amount)).toEqual([720, 999]);
    // 하도급율 등 일반 비율에는 착공 규칙을 쓰지 않는다
    expect(L('s').mu).not.toBe(applyRate(sheet, 0.9).sections[1].lines[0].children![0].mu);
  });

  it('원가계산서: 경비 묶음은 경비 비목, 기술사용료는 이윤 기준에서 빼고, 산업안전은 기초액 · 관급 포함(1.2배 한도)', () => {
    const direct = { t: 0, l: 1000000, m: 500000, e: 200000 };
    const c = costSheet({ direct, rates: { profit: 0.1, safety: 0.02 }, costLines: [{ id: 't', label: '기술사용료', amount: 50000, noProfit: true }, { id: 'q', label: '품질시험비', amount: 30000 }], safety: { base: 3000, supplied: 400000 } });
    const row = (k: string) => c.rows.find((r) => r.key === k)!;
    expect(row('s:t').amount).toBe(50000);
    expect(row('s:q').group).toBe('경비');
    const B = c.get('B'), C = c.get('C'), gen = c.get('gen');
    expect(c.get('profit')).toBe(floor((B + C + gen - 50000) * 0.1));
    expect(row('profit').basis).toContain('− 18');
    const plain = (500000 + 1000000) * 0.02 + 3000;
    expect(c.get('safety')).toBe(Math.min(floor((1500000 + 400000 / 1.1) * 0.02 + 3000), floor(plain * 1.2)));
    const big = costSheet({ direct, rates: { safety: 0.02 }, safety: { base: 3000, supplied: 1e9 } });
    expect(big.get('safety')).toBe(floor(plain * 1.2));
  });
});

describe('엑셀 — 설계 · 도급 · 근거 수식 연결', () => {
  const { book: b, cfgs } = book();
  const out = combine(b, cfgs, '샘플', { wages: {} });
  const base = blankState({ id: 't', name: '샘플 공사', client: '', kind: '', created: '' }, 0.9);
  const st: State = {
    ...base, design: out.design!, rates: out.rates, extraCost: out.extraCost, costOpt: out.costOpt, roundAdj: { design: -990 },
    basis: { ...base.basis, wages: { ...base.basis.wages, ...out.wages }, mats: { ...base.basis.mats, ...out.mats }, units: out.units, calcs: out.calcs, lineDigits: out.lineDigits },
  };
  // 관급 받침은 착공 단가 고정, 기술사용료는 착공 금액 × 8%, 품질관리비는 낙찰률 미적용
  const mark = (fn: (l: Line) => Partial<Line> | undefined) => { st.design = { sections: st.design.sections.map((s) => ({ ...s, lines: s.lines.map(function m(l: Line): Line { return { ...l, ...(fn(l) ?? {}), children: l.children?.map(m) }; }) })) }; };
  mark((l) => (l.name === '받침' ? { startUnit: { lu: 0, mu: 1800000, eu: 0 } } : l.name === '기술사용료' && !l.children ? { startPct: { of: 't', pct: 8, to: 'e' } } : l.name === '품질관리비' && !l.children ? { noRate: true } : undefined));
  const m = buildModel(st), specs = docSheets(st, m, ['design', 'start']);
  const get = (name: string) => specs.find((s) => s.name === name)!;
  const row = (s: SheetSpec, n: string, leaf = true) => s.rows.slice(4).find((r) => String(cellOf(r[0]).v).trim() === n && (cellOf(r[2]).v !== '') === leaf)!;
  const f = (s: string, n: string, c: number) => cellOf(row(get(s), n)[c]).f;

  it('모든 수식을 다시 계산하면 저장한 값과 같다', () => { expect(recheck(specs).slice(0, 12)).toEqual([]); });
  it('설계 단가는 근거 칸, 도급 단가는 TRUNC(설계 × 낙찰률,0), 고정 · 미적용 · % 줄도 연결', () => {
    expect(f('설계내역서', '도장', 6)).toMatch(/^'일위대가총괄표'!/);
    expect(f('설계내역서', '고철', 8)).toMatch(/^'재료비단가'!/);
    expect(f('도급내역서', '도장', 6)).toMatch(/^TRUNC\('설계내역서'!G\d+\*'기본정보'!\$B\$\d+,0\)$/);
    expect(cellOf(row(get('도급내역서'), '받침')[8]).v).toBe(1_800_000);
    expect(f('도급내역서', '조달수수료', 10)).toMatch(/^'설계내역서'!K\d+$/);
    expect(f('도급내역서', '기술사용료', 10)).toMatch(/^TRUNC\(.*\*8\/100,0\)$/);
    expect(f('도급내역서', '품질관리비', 10)).toMatch(/^'설계내역서'!K\d+$/);
  });
  it('원가계산서 — 금액 칸은 모두 수식, 산업안전 관급 포함과 기초액, 단수정리', () => {
    const fs = (s: string) => get(s).rows.flatMap((r) => r.map((c) => cellOf(c).f ?? ''));
    expect(fs('설계원가계산서').some((x) => x.startsWith('MIN(TRUNC('))).toBe(true);
    expect(fs('도급원가계산서').some((x) => /^'설계원가계산서'!/.test(x))).toBe(true);
    for (const s of ['설계원가계산서', '도급원가계산서']) for (const r of get(s).rows) for (const c of r) { const o = cellOf(c); if (typeof o.v === 'number' && Math.abs(o.v) > 1000 && !o.f && !o.input) throw new Error(`${s} 값 ${o.v}`); }
  });
  it('일위대가 — 단가는 노임 · 재료비 · 기계경비 칸, 금액은 TRUNC(수량×단가,0)', () => {
    const u = get('일위대가'), r = (n: string) => u.rows.find((x) => String(cellOf(x[0]).v).trim() === n)!;
    expect(cellOf(r('보통인부')[6]).f).toMatch(/^'노임단가'!/);
    expect(cellOf(r('보통인부')[7]).f).toMatch(/^TRUNC\(C\d+\*G\d+,0\)$/);
    expect(cellOf(r('검토 수수료')[10]).f).toMatch(/^'재료비단가'!/);
  });
});

it('잡비 줄 단가도 수식 (같은 공종 금액 × %)', () => {
  const b = blankState({ id: 't', name: 't', client: '', kind: '', created: '' }, 0.9);
  b.design = { sections: [{ section: 'main', lines: [{ id: 'g', level: 2, mark: '', name: 'g', spec: '', unit: '', qty: 0, lu: 0, mu: 0, eu: 0, children: [
    { id: 'a', level: 0, mark: '', name: 'a', spec: '', unit: '', qty: 2, lu: 1000, mu: 0, eu: 0 },
    { id: 'p', level: 0, mark: '', name: '잡비', spec: '', unit: '식', qty: 1, lu: 0, mu: 0, eu: 60, pct: { of: 'l', pct: 3, to: 'e' } },
  ] }] }] };
  const r = makeBook(b, buildModel(b)).get('nae:design').spec.rows.find((x) => String(cellOf(x[0]).v).trim() === '잡비')!;
  expect(cellOf(r[10]).f).toMatch(/^TRUNC\(.*\*3\/100,0\)$/);
});

it('저장한 공사를 열 때 예시 공사의 단산 산출근거를 다른 공사에 덮어쓰지 않는다', async () => {
  const { migrate } = await import('../store');
  const base = blankState({ id: 'p-x', name: 'x', client: '', kind: '', created: '' }, 0.9);
  const st: State = { ...base, basis: { ...base.basis, calcs: [{ no: '단산1', name: '가져온 단산', unit: 'Ton', l: 791069, m: 47689, e: 0 }] } };
  const m = migrate(st);
  expect(m.basis.calcs[0].lines).toBeUndefined();
  expect(m.basis.calcs[0].laborLines).toBeUndefined();
});
