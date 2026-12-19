import { describe, it, expect } from 'vitest';
import { initial, migrate, type State } from '../store';
import { buildModel, cutSub } from '../model/model';
import { fillWork, SUBX0 } from '../model/work';
import { sectionAmount, flatten } from '../engine';

const S = () => initial();
const patch = (s: State, w: object): State => ({ ...s, work: { ...fillWork(s.work), ...w } });

describe('예시 공사 — 시안에서 확인한 금액', () => {
  const m = buildModel(S());
  it('설계 · 도급 (계약 도급액에 맞춘 단수정리)', () => {
    expect(m.design.cost.total).toBe(311_529_582);
    expect(m.design.cost.get('L')).toBe(322_101_562);
    expect(m.start.cost.total0).toBe(278_542_014);
    expect(m.start.cost.total).toBe(278_534_830);
    expect(m.start.cost.adj).toBe(-6_531);
    expect(m.start.cost.get('L')).toBe(289_106_810);
  });
  it('변경 · 준공 (10만원 아래 버림)', () => {
    expect(m.change.cost.total0).toBe(284_698_602);
    expect(m.change.cost.total).toBe(284_600_000);
    for (const k of ['health', 'pension', 'care', 'retire', 'safety'] as const) expect(m.change.cost.get(k)).toBe(m.start.cost.get(k)); // 고정 비목은 도급 금액 그대로
    expect(m.end.cost.total).toBe(284_600_000);
  });
  it('차수 · 기성', () => {
    expect(m.phases.map((p) => p.cost.total)).toEqual([132_163_356, 143_195_448]);
    expect(m.rounds.map((p) => p.cost.total)).toEqual([55_203_321, 69_006_764, 44_157_578]);
  });
  it('하도급 (10만원 절사, 82% 미만이면 절상)', () => {
    expect(m.subs.map((x) => [x.T.J, x.S.J])).toEqual([[15_604_600, 12_800_000], [42_182_800, 34_600_000]]);
    expect([m.T.J, m.S.J]).toEqual([57_787_400, 47_400_000]);
    expect(cutSub(12_990_000, 15_745_400)).toEqual([13_000_000, true]);
  });
  it('원가계산서 H = D + E + F + T + G, J = H + I', () => {
    for (const c of [m.design.cost, m.start.cost, m.change.cost, m.end.cost, ...m.phases.map((x) => x.cost)]) {
      expect(c.get('H')).toBe(c.get('D') + c.get('gen') + c.get('profit') + c.get('tech') + c.get('waste'));
      expect(c.get('J')).toBe(c.get('H') + c.get('vat'));
    }
  });
});

it('기술사용료는 낙찰률 · 이윤을 곱하지 않고 총원가에 더한다', () => {
  const a = buildModel(S()), b = buildModel(patch(S(), { tech: 2_500_000, contractJ: null }));
  expect(b.design.cost.get('H') - a.design.cost.get('H')).toBe(2_500_000);
  expect(b.start.cost.get('profit')).toBe(a.start.cost.get('profit') - a.start.cost.adj);
});

it('신규 항목: 고른 줄 바로 아래에, 본공사는 낙찰률을 곱하고 관급자재는 그대로', () => {
  const s = S();
  const n = (id: string) => ({ id, level: 0 as const, mark: '', name: id, spec: '', unit: '식', qty: 2, lu: 1000, mu: 0, eu: 0 });
  const sup = s.design.sections.find((x) => x.section === 'supplied')!.lines[0].children![0].id;
  s.change = { ...s.change, added: [n('a'), n('b'), n('c')], at: { a: 'L24', b: 'L24', c: sup } };
  const m = buildModel(s), rows = m.change.sheet.sections.flatMap((x) => flatten(x.lines)).map((r) => r.line);
  const i = rows.findIndex((l) => l.id === 'L24');
  expect(rows.slice(i, i + 3).map((l) => l.id)).toEqual(['L24', 'a', 'b']);
  expect(rows.find((l) => l.id === 'a')!.lu).toBe(884);
  expect(rows.find((l) => l.id === 'c')!.lu).toBe(1000);
});

it('준공 정산: 적으면 줄이고 많으면 계약까지만, 산재·고용은 기본으로 그대로, 관급 폐기물은 뺀다', () => {
  const s = S(), P = buildModel(s).change.cost;
  const w = fillWork(s.work);
  const f = { a1: ['x'], a2: ['x'], b1: ['x'], e1: ['x'] };
  const amt = { a1_ind: 1, a2_ind: 1, a1_emp: 1, a2_emp: 1, b1_health: P.get('health') - 1000, b1_care: P.get('care'), b1_pension: P.get('pension') + 5, e1_safety: P.get('safety') + 100 };
  const m = buildModel(patch(s, { settle: { ...w.settle, files: f, amt, waste: 'gov', items: [{ id: 1, key: '', name: '품질관리비', plan: 500_000 }], nextId: 2 } }));
  const v = (k: string) => m.end.list.find((x) => x.key === k)!;
  expect(v('ind').val).toBe(P.get('ind'));
  expect(v('health').val).toBe(P.get('health') - 1000);
  expect(v('safety').val).toBe(P.get('safety'));
  expect(m.end.cost.get('waste')).toBe(0);
  expect(sectionAmount(m.end.sheet, 'waste').t).toBe(0);
  expect(m.end.cost.total % 100_000).toBe(0);
  expect(m.end.cost.get('H')).toBe(m.end.cost.get('D') + m.end.cost.get('gen') + m.end.cost.get('profit'));
  expect(m.end.cost.get('exp')).toBe(sectionAmount(m.end.sheet, 'main').e);
});

it('하도급 제경비: 직접 적은 금액 · 원도급 부담 · 대상액 × 하도급률', () => {
  const m = buildModel(patch(S(), { subx: { s1: { ...SUBX0, mode: { health: 'fix', safety: 'none' }, val: { env: 100_000 } } } })), x = m.subs[0];
  expect(x.S.safety).toBe(0);
  expect(x.S.health).toBe(Math.floor(x.T.health * 0.82 + 1e-6));
  expect(x.S.env).toBe(100_000);
  expect(x.S.J % 100_000).toBe(0);
});

it('예전에 저장한 공사를 열면 기성 기준이 채워진다', () => {
  const { work: _w, ...old } = S();
  const m = migrate({ ...(old as State), changeConfirmed: true });
  expect(m.work!.base).toEqual({ 0: 'change', 1: 'change', 2: 'change' });
  expect(m.work!.contractJ).toBe(278_534_830);
});

it('하도급대상액의 산업안전보건관리비는 도급 산출식, 하도급액은 거기에 하도급률', () => {
  const t = (p: object, more: object = {}) => buildModel({ ...patch(S(), p), ...more }).subs[0], x = t({}), fl = (v: number) => Math.floor(v + 1e-6);
  expect(x.T.safety).toBe(fl((x.T.A + x.T.dl) * 0.0293));
  expect(x.S.safety).toBe(fl(x.T.safety * x.rate));
  expect(t({ startRates: { safety: 0.02 } }).T.safety).toBe(fl((x.T.A + x.T.dl) * 0.02));
  expect(t({ fx: { start: { safety: '( {A} + {B} ) × 0.03' } } }).T.safety).toBe(fl((x.T.A + x.T.B) * 0.03));
  expect(t({}, { costOpt: { safetyBase: 5000 } }).T.safety).toBe(fl((x.T.A + x.T.dl) * 0.0293 + 5000));
});

it('하도급대상액의 보험료도 도급 산출식 (건강 · 연금 = 직접노무비, 요양 = 건강보험료)', () => {
  const fl = (v: number) => Math.floor(v + 1e-6), INS = ['ind', 'emp', 'health', 'pension', 'care', 'retire', 'machGuar'] as const, fix = Object.fromEntries(INS.map((k) => [k, 'fix']));
  const t = (mode: object) => buildModel(patch(S(), { subx: { s1: { ...SUBX0, mode: mode as never } } })).subs[0], x = t(fix), T = x.T;
  expect(INS.map((k) => T[k])).toEqual([fl(T.B * 0.037), fl(T.B * 0.0101), fl(T.dl * 0.03495), fl(T.dl * 0.045), fl(T.health * 0.1227), fl(T.dl * 0.023), fl((T.A + T.dl + T.exp) * 0.0032)]);
  for (const k of INS) expect(x.S[k]).toBe(fl(T[k] * x.rate));
  // 건강보험료를 원도급이 부담해도 요양보험료는 그대로
  const y = t({ ...fix, health: 'none' });
  expect([y.T.health, y.T.care]).toEqual([0, T.care]);
});

it('도급 이윤 단수조정을 순공사원가 비율로 하도급대상 이윤에 나누고, 하도급 이윤은 대상 이윤 × 하도급률, 두 금액은 적은 금액에 맞춘다', () => {
  const tr = (v: number) => Math.trunc(v + (v < 0 ? -1e-6 : 1e-6)), R = 0.1459;
  for (const J of [278_534_830, 270_000_000, 290_000_000]) {
    const m = buildModel(patch(S(), { contractJ: J })), c = m.start.cost;
    for (const x of m.subs) {
      const { T, S: U } = x;
      expect(T.part).toBe(tr((c.adj * T.D) / c.get('D')));
      expect(T.profit - T.adj).toBe(tr((T.B + T.C + T.gen) * R) + T.part);
      expect(U.profit - U.adj).toBe(tr(T.profit * x.rate));
      for (const V of [T, U]) expect(V.H).toBe(V.D + V.gen + V.profit);
      expect(U.J % 100_000).toBe(0);
    }
  }
  const g = buildModel(patch(S(), { subx: { s1: { ...SUBX0, goal: 15_500_000 } } })).subs[0];
  expect([g.T.J, g.T.H + g.T.vat, g.T.H]).toEqual([15_500_000, 15_500_000, Math.round(15_500_000 / 1.1)]);
  expect(g.S.J * 100).toBeGreaterThanOrEqual(g.T.J * 82);
  const h = buildModel(patch(S(), { subx: { s1: { ...SUBX0, goal: 15_500_000, goalS: 12_345_670 } } })).subs[0];
  expect([h.T.J, h.S.J, h.S.H + h.S.vat, h.low, h.up]).toEqual([15_500_000, 12_345_670, 12_345_670, true, false]);
  expect(h.S.profit - h.S.adj).toBe(tr(h.T.profit * h.rate));
});
