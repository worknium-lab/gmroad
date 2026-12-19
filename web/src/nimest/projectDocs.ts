// 공사 상태(State)에서 설계 · 착공 문서와 원가계산서를 만드는 순수 함수 — 화면(docs.ts) · 엑셀 내보내기가 같이 쓴다
import { contractKey } from './model/past';
import {
  applyRate, computeUnits, costLines, costSheet, resolveSheet, sectionAmount,
  type CostInput, type CostKey, type CostResult, type Sheet, type UnitCalc,
} from './engine';
import { fillWork } from './model/work';
import type { State } from './store';

export interface CostOpt { safetyBase?: number; safetySupplied?: boolean; /** 원본 원가계산서처럼 재료비를 직접재료비 줄에 쓴다 */ matDirect?: boolean }

/** 낙찰 후에도 설계 금액으로 고정하는 비목 (국민건강·국민연금·노인장기요양·퇴직공제부금·산업안전보건관리비) */
export const FIXED_DEFAULT: CostKey[] = ['health', 'pension', 'care', 'retire', 'safety'];

/** 문서 하나의 원가계산서 입력 — 내역서 구역(순공사비 · 관급 · 폐기물 · 경비 묶음)과 공사 설정에서 */
export function costInputOf(s: Pick<State, 'rates' | 'exclude' | 'extraCost' | 'costOpt' | 'roundAdj' | 'work' | 'fixedKeys'> & Partial<Pick<State, 'changeConfirmed' | 'past'>>, sheet: Sheet, key?: string): CostInput {
  const w = fillWork(s.work), F = w.fx, isPart = !!key && /^(phase|round)/.test(key), of = !isPart ? '' : key[0] === 'r' && !(w.base[Number(key.slice(5))] ?? 'start').startsWith('phase') ? w.base[Number(key.slice(5))] ?? 'start' : contractKey(s), part = of === 'change' ? !!s.changeConfirmed : of.startsWith('chg');
  const pins = w.pin, mine = !!key && !key.startsWith('phase'), own = mine ? pins[key] ?? {} : {}, { J } = own;
  return {
    pin: own, ...(key?.startsWith('round') ? { offText: '금회 제외' } : {}), formulaOwn: mine ? F[key] : {},
    formula: { ...F.design, ...(key === 'design' ? {} : F.start), ...(part ? F[of] : {}) }, ...(J !== undefined ? { targetTotal: () => J } : {}),
    direct: sectionAmount(sheet, 'main'),
    waste: sectionAmount(sheet, 'waste').t,
    supplied: sectionAmount(sheet, 'supplied').t,
    rates: s.rates,
    exclude: new Set(s.exclude ?? []),
    roundAdj: key && J === undefined && own.profit === undefined ? s.roundAdj?.[key] ?? 0 : 0,
    extra: s.extraCost ?? [],
    costLines: costLines(sheet),
    matDirect: !!s.costOpt?.matDirect,
    ...(s.costOpt?.safetyBase || s.costOpt?.safetySupplied ? { safety: { base: s.costOpt.safetyBase, supplied: s.costOpt.safetySupplied ? sectionAmount(sheet, 'supplied').m : undefined } } : {}),
  };
}

/** 설계가 고정 비목 — 설계 원가계산서의 금액 */
export function fixedKeysOf(s: Pick<State, 'fixedKeys' | 'extraCost'>): CostKey[] {
  return [...(s.fixedKeys ?? FIXED_DEFAULT), ...(s.extraCost ?? []).filter((x) => x.fixed).map((x) => `x:${x.id}` as CostKey)];
}
export function fixedOf(s: Pick<State, 'fixedKeys' | 'extraCost'>, c: CostResult): Partial<Record<CostKey, number>> {
  return Object.fromEntries(fixedKeysOf(s).filter((k) => c.rows.find((r) => r.key === k)?.amount != null).map((k) => [k, c.get(k)])) as Partial<Record<CostKey, number>>;
}

export interface BaseDocs { units: Map<string, UnitCalc>; design: Sheet; start: Sheet; designCost: CostResult; startCost: CostResult }
/** 설계(근거 연결) → 착공(낙찰률 · 착공 단가 고정 · 낙찰률 미적용) 과 원가계산서 */
export function baseDocs(s: State): BaseDocs {
  const units = computeUnits(s.basis);
  const design = resolveSheet(s.design, s.basis, units);
  const start = applyRate(design, s.bidRate, { skipSupplied: true, start: true });
  const designCost = costSheet(costInputOf(s, design, 'design'));
  const startCost = costSheet({ ...costInputOf(s, start, 'start'), fixed: fixedOf(s, designCost) });
  return { units, design, start, designCost, startCost };
}
