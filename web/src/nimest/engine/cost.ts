import type { Amount } from './types';
import { basisText, evalBasis, splitRate } from './formula';
import { floor } from './num';
import type { CostLine } from './estimate';

/**
 * 원가계산서 (EST 표준 양식 1~18, A~L).
 * 각 비목은 요율 × 기준금액, 원 미만 버림.
 */
export type CostKey =
  | 'mat' | 'indMat' | 'scrap' | 'A'
  | 'dl' | 'il' | 'B'
  | 'exp' | 'ind' | 'emp' | 'health' | 'pension' | 'care' | 'retire'
  | 'machGuar' | 'safety' | 'env' | 'perfGuar' | 'subGuar' | 'etc' | 'C'
  | 'D' | 'gen' | 'profit' | 'adj' | 'tech' | 'waste' | 'H' | 'vat' | 'J' | 'supplied' | 'L'
  /** 사용자가 추가한 비목 */
  | `x:${string}`
  /** 내역서 cost 구역의 공종 (품질시험비 · 기술사용료 …) */
  | `s:${string}`;

/** 기준금액 */
export type ExtraBase = 'A' | 'dl' | 'B' | 'exp' | 'A+dl' | 'A+dl+exp' | 'A+B' | 'A+B+C' | 'D' | 'D+gen';
export const EXTRA_BASE: Record<ExtraBase, string> = {
  A: '재료비 (A)', dl: '직접노무비 (4)', B: '노무비 (B)', exp: '산출경비 (6)', 'A+dl': '재료비 + 직접노무비 (A + 4)', 'A+dl+exp': '재료비 + 직접노무비 + 산출경비 (A + 4 + 6)',
  'A+B': '재료비 + 노무비 (A + B)', 'A+B+C': '순공사원가 (D)', D: '순공사원가 (D)', 'D+gen': '순공사원가 + 일반관리비 (D + E)',
};
/** 추가 비목 — 경비 안(순공사원가에 포함) 또는 순공사원가 다음(총원가에 포함) */
export interface ExtraItem { id: string; label: string; where: 'exp' | 'afterD'; base?: ExtraBase; rate?: number; amount?: number; /** 착공·변경에서 설계가 고정 */ fixed?: boolean; /** 이 비목 바로 아래에 놓는다 (없으면 묶음의 맨 끝) */ at?: CostKey }

export interface CostRates {
  il: number; ind: number; emp: number; health: number; pension: number; care: number; retire: number;
  machGuar: number; safety: number; env: number; subGuar: number; etc: number; gen: number; profit: number; vat: number;
}

export const DEFAULT_RATES: CostRates = {
  il: 0.137, ind: 0.037, emp: 0.0101, health: 0.03495, pension: 0.045, care: 0.1227, retire: 0.023,
  machGuar: 0.0032, safety: 0.0293, env: 0.009, subGuar: 0, etc: 0.084, gen: 0.06, profit: 0.1459, vat: 0.1,
};

export interface CostRow {
  key: CostKey;
  no: string;
  group: '재료비' | '노무비' | '경비' | '';
  label: string;
  /** 요율 표기 */
  rate?: string;
  /** 산출근거 표기 */
  basis?: string;
  amount: number | null;
  /** 이 비목을 넣을지 끌지 고를 수 있는지 */
  optional?: boolean;
  /** 설계가 고정 비목 */
  fixed?: boolean;
  /** 직접 적은 금액인지, 적기 전에는 얼마였는지 */
  pinned?: boolean; was?: number;
  /** 산출근거를 바꾼 식 */
  formula?: string;
  /** 기본 양식의 요율 · 산출근거 (고정 · 직접 입력 · 바꾼 식으로 덮기 전) */
  def?: { rate?: string; basis?: string };
  /** 추가 비목 */
  extra?: boolean;
  /** 내역서 cost 구역 공종에서 온 비목 */
  sheet?: boolean;
  /** 산업안전보건관리비 계산 값 (엑셀 수식용) — 요율 · 기초액 · 관급자재 포함 여부 */
  safety?: { rate: number; base: number; supplied: boolean };
  /** 단수정리값 (부가세 포함) — 이윤에 TRUNC(값 ÷ 1.1) */
  roundAdj?: number;
  total?: boolean;
}

export interface CostInput {
  direct: Amount;
  waste?: number;
  supplied?: number;
  rates?: Partial<CostRates>;
  /** 뺀 비목 — 계산하지 않고, 금액이 없으면 줄도 나오지 않는다 */
  exclude?: Set<CostKey>;
  /**
   * 공급가액(총원가)을 맞출 목표값. 주면 이윤에서 차액을 정산한다.
   * (착공 계약금액 단수 맞춤, 하도급액 = 대상 × 하도급율)
   */
  targetSupply?: number;
  /**
   * 도급액(부가세 포함)을 맞출 금액 — 계산한 도급액을 받아 맞출 금액을 돌려준다 (계약 도급액 · 10만원 절사 …).
   * 공급가액 = 도급액 ÷ 1.1 반올림, 부가세 = 도급액 − 공급가액, 차액은 이윤에서 정리한다.
   */
  targetTotal?: (total: number) => number | null | undefined;
  /** 기술사용료 — 이윤 다음 별도 줄 (낙찰률 · 일반관리비 · 이윤을 곱하지 않는다) */
  tech?: number;
  /** 추가 비목 */
  extra?: ExtraItem[];
  /** 설계가 고정 비목 — 낙찰률과 상관없이 이 금액을 그대로 쓴다 (건강·연금·요양·퇴직공제·산업안전 등) */
  fixed?: Partial<Record<CostKey, number>>;
  /** 직접 적은 금액 — 요율 · 내역서 · 설계가 고정보다 먼저. 도급액(J)을 맞추는 문서에서는 이윤을 적을 수 없다 */
  pin?: Partial<Record<CostKey, number>>;
  /** 0 으로 적은 비목의 산출근거에 쓸 말 (기성에서 이번에 청구하지 않는 비목) */
  offText?: string;
  /** 바꾼 산출근거 식. own 은 이 문서에서 바꾼 것이라 설계가 고정보다 먼저 쓴다 */
  formula?: Partial<Record<CostKey, string>>; formulaOwn?: Partial<Record<CostKey, string>>;
  /** 단수정리값 (부가세 포함 금액) — 이윤에 TRUNC(단수정리값 ÷ 1.1) 을 더한다 */
  roundAdj?: number;
  /** 내역서 cost 구역 공종 — 경비 비목으로 들어간다 (noProfit 이면 이윤 기준에서 뺌) */
  costLines?: CostLine[];
  /** 산업안전보건관리비 — 기초액(C)과 관급자재 포함 */
  safety?: SafetyOpt;
  /** 재료비를 직접재료비 줄에 쓴다 (없으면 간접재료비 줄) */
  matDirect?: boolean;
}

/**
 * 산업안전보건관리비 = 대상액 × 요율 + 기초액.
 * supplied 를 주면 대상액에 관급자재(재료비) ÷ 1.1 을 더하되, 관급자재를 뺀 금액의 1.2배를 넘지 않게 한다.
 */
export interface SafetyOpt { base?: number; supplied?: number }

const pctText = (r: number) => `${+(r * 100).toFixed(4)}%`;
const k = (r: number) => `${+r.toFixed(6)}`;

export interface CostResult {
  rows: CostRow[];
  get: (key: CostKey) => number;
  supply: number;
  total: number;
  /** 끝수를 맞추기 전에 계산한 도급액 */
  total0: number;
  /** 이윤에서 정리한 단수 */
  adj: number;
}

/** 위 줄이 먼저 자리를 잡도록 */
function inOrder(xs: ExtraItem[]): ExtraItem[] {
  const out: ExtraItem[] = [], rest = xs.filter((x) => x.at);
  while (rest.length) { const i = rest.findIndex((x) => !rest.some((y) => y !== x && x.at === `x:${y.id}`)); out.push(...rest.splice(Math.max(0, i), 1)); }
  return out;
}

export function costSheet(input: CostInput): CostResult {
  const R = { ...DEFAULT_RATES, ...input.rates };
  const ex = input.exclude ?? new Set<CostKey>();
  const on = (key: CostKey) => !ex.has(key);
  const fx = input.fixed ?? {};
  const pin = input.pin ?? {}, was = new Map<CostKey, number>();
  const own = (key: CostKey, val: number) => { const p = pin[key]; if (p === undefined) return val; was.set(key, val); return p; };
  const refs = new Map<string, number>(), used = new Map<CostKey, string>(), put = (key: CostKey, a: number | null) => { refs.set(key, a ?? 0); return a; };
  const fm = (key: CostKey) => input.formulaOwn?.[key] ?? (fx[key] === undefined ? input.formula?.[key] : undefined);
  const base = (key: CostKey, val: number) => { const f = fm(key); if (f) { used.set(key, f); return floor(evalBasis(f, (k) => refs.get(k) ?? 0)); } return fx[key] !== undefined ? fx[key]! : floor(val); };
  const v = (key: CostKey, val: number) => put(key, on(key) ? own(key, base(key, val)) : null);
  /** 요율 없이 적기만 하는 비목 */
  const only = (key: CostKey) => put(key, on(key) && (pin[key] !== undefined || fm(key)) ? own(key, base(key, 0)) : null);

  const mat = own(input.matDirect ? 'mat' : 'indMat', input.direct.m), scrap = only('scrap');
  const A = mat + (scrap ?? 0);
  put(input.matDirect ? 'mat' : 'indMat', mat); put('A', A);
  const dl = own('dl', input.direct.l);
  put('dl', dl);
  const il = v('il', dl * R.il) ?? 0;
  const B = dl + il;
  put('B', B);
  const exp = own('exp', input.direct.e);
  put('exp', exp);
  const ind = v('ind', B * R.ind);
  const emp = v('emp', B * R.emp);
  const health = v('health', dl * R.health);
  const pension = v('pension', dl * R.pension);
  const care = health === null ? null : v('care', health * R.care);
  const retire = v('retire', dl * R.retire);
  const machGuar = v('machGuar', (A + dl + exp) * R.machGuar);
  const sBase = input.safety?.base ?? 0;
  const sSup = input.safety?.supplied;
  const safety = sSup === undefined
    ? v('safety', (A + dl) * R.safety + sBase)
    : v('safety', Math.min(floor((A + dl + sSup / 1.1) * R.safety + sBase), floor(((A + dl) * R.safety + sBase) * 1.2)));
  const env = v('env', (A + dl + exp) * R.env);
  const subGuar = R.subGuar ? v('subGuar', (A + dl + exp) * R.subGuar) : only('subGuar');
  const perfGuar = only('perfGuar');
  const etc = v('etc', (A + B) * R.etc);
  const xs = input.extra ?? [];
  const baseOf = (b: ExtraBase | undefined, D = 0, gen = 0) => ({ A, dl, B, exp, 'A+dl': A + dl, 'A+dl+exp': A + dl + exp, 'A+B': A + B, 'A+B+C': D, D, 'D+gen': D + gen }[b ?? 'A+B']);
  const xAmt = (x: ExtraItem, D = 0, gen = 0) => v(`x:${x.id}`, x.rate !== undefined && x.amount === undefined ? baseOf(x.base, D, gen) * x.rate : x.amount ?? 0);
  const xExp = xs.filter((x) => x.where === 'exp').map((x) => ({ x, a: xAmt(x) }));
  const sl = (input.costLines ?? []).map((c) => ({ c, a: v(`s:${c.id}`, c.amount) }));
  const C = exp + [ind, emp, health, pension, care, retire, machGuar, safety, env, perfGuar, subGuar, etc, ...xExp.map((y) => y.a), ...sl.map((y) => y.a)].reduce<number>((s, x) => s + (x ?? 0), 0);
  const D = A + B + C;
  put('C', C); put('D', D);
  const gen = v('gen', D * R.gen) ?? 0;
  const noProfit = sl.filter((y) => y.c.noProfit).reduce((s, y) => s + (y.a ?? 0), 0);
  const pf = (B + C + gen - noProfit) * R.profit, profitCalc = (input.targetTotal ? (on('profit') ? base('profit', pf) : 0) : v('profit', pf)) ?? 0;
  const waste = own('waste', input.waste ?? 0), tech = own('tech', input.tech ?? 0);
  put('profit', profitCalc); put('tech', tech); put('waste', waste);
  const xAfter = xs.filter((x) => x.where === 'afterD').map((x) => ({ x, a: xAmt(x, D, gen) }));
  let H = D + gen + profitCalc + tech + waste + xAfter.reduce((s, y) => s + (y.a ?? 0), 0);
  let adj = 0;
  if (input.targetSupply !== undefined) {
    adj = input.targetSupply - H;
    H = input.targetSupply;
  }
  const manual = input.roundAdj ? floor(input.roundAdj / (1 + R.vat)) : 0;
  if (manual) { adj += manual; H += manual; }
  let vat = floor(H * R.vat);
  let J = H + vat;
  const total0 = J;
  const goal = input.targetTotal?.(J);
  if (goal) {
    const h = Math.round(goal / (1 + R.vat));
    adj += h - H; H = h; J = goal; vat = J - H;
  }
  const supplied = own('supplied', input.supplied ?? 0);
  const L = J + supplied;

  const npNos = sl.map((y, i) => (y.c.noProfit && y.a !== null ? ` − ${18 + xExp.length + i}` : '')).join('');
  const BASE_T: Record<ExtraBase, string> = { A: 'A', dl: '4', B: 'B', exp: '6', 'A+dl': '(A + 4)', 'A+dl+exp': '(A + 4 + 6)', 'A+B': '(A + B)', 'A+B+C': 'D', D: 'D', 'D+gen': '(D + E)' };
  const xRow = (x: ExtraItem, a: number | null, no: string, group: CostRow['group']): CostRow => ({
    key: `x:${x.id}`, no, group, label: x.label, amount: a, extra: true, optional: true,
    ...(x.rate !== undefined && x.amount === undefined ? { rate: pctText(x.rate), basis: `${BASE_T[x.base ?? 'A+B']} × ${k(x.rate)}` } : { basis: '직접 금액' }),
  });
  const rows: CostRow[] = [
    { key: 'mat', no: '1', group: '재료비', label: '직접재료비', amount: input.matDirect ? mat : null },
    { key: 'indMat', no: '2', group: '재료비', label: '간접재료비', amount: input.matDirect ? null : mat },
    { key: 'scrap', no: '3', group: '재료비', label: '작업설·부산물등(△)', amount: scrap },
    { key: 'A', no: 'A', group: '재료비', label: '소계', amount: A, basis: '(1 + 2 + 3)', total: true },
    { key: 'dl', no: '4', group: '노무비', label: '직접노무비', amount: dl },
    { key: 'il', no: '5', group: '노무비', label: '간접노무비', amount: on('il') ? il : null, rate: pctText(R.il), basis: `4 × ${k(R.il)}`, optional: true },
    { key: 'B', no: 'B', group: '노무비', label: '소계', amount: B, basis: '(4 + 5)', total: true },
    { key: 'exp', no: '6', group: '경비', label: '산출경비', amount: exp },
    { key: 'ind', no: '7', group: '경비', label: '산재보험료', amount: ind, rate: pctText(R.ind), basis: `B × ${k(R.ind)}`, optional: true },
    { key: 'emp', no: '8', group: '경비', label: '고용보험료', amount: emp, rate: pctText(R.emp), basis: `B × ${k(R.emp)}`, optional: true },
    { key: 'health', no: '9', group: '경비', label: '건강보험료', amount: health, rate: pctText(R.health), basis: `4 × ${k(R.health)}`, optional: true },
    { key: 'pension', no: '10', group: '경비', label: '연금보험료', amount: pension, rate: pctText(R.pension), basis: `4 × ${k(R.pension)}`, optional: true },
    { key: 'care', no: '11', group: '경비', label: '노인장기요양보험료', amount: care, rate: pctText(R.care), basis: `9 × ${k(R.care)}`, optional: true },
    { key: 'retire', no: '12', group: '경비', label: '퇴직공제부금비', amount: retire, rate: pctText(R.retire), basis: `4 × ${k(R.retire)}`, optional: true },
    { key: 'machGuar', no: '13', group: '경비', label: '건설기계대여금지급보증서발급액', amount: machGuar, rate: pctText(R.machGuar), basis: `(A + 4 + 6) × ${k(R.machGuar)}`, optional: true },
    { key: 'safety', no: '14', group: '경비', label: '산업안전보건관리비', amount: safety, rate: pctText(R.safety), optional: true, safety: { rate: R.safety, base: sBase, supplied: sSup !== undefined },
      basis: `${sSup === undefined ? '(A + 4)' : '((A + 4) + 관급재료비 ÷ 1.1)'} × ${k(R.safety)}${sBase ? ` + ${sBase.toLocaleString()}` : ''}${sSup === undefined ? '' : ' (관급 제외의 1.2배 한도)'}` },
    { key: 'env', no: '15', group: '경비', label: '환경보전비', amount: env, rate: pctText(R.env), basis: `(A + 4 + 6) × ${k(R.env)}`, optional: true },
    { key: 'perfGuar', no: '16', group: '경비', label: '공사이행보증수수료', amount: perfGuar },
    { key: 'subGuar', no: '17', group: '경비', label: '하도급대금지급보증수수료', amount: subGuar, rate: R.subGuar ? pctText(R.subGuar) : '0.081%', basis: '(A + 4 + 6) × 0.00081', optional: true },
    ...xExp.map((y, i): CostRow => xRow(y.x, y.a, String(18 + i), '경비')),
    ...sl.map((y, i): CostRow => ({ key: `s:${y.c.id}`, no: String(18 + xExp.length + i), group: '경비', label: y.c.label, amount: y.a, optional: true, sheet: true, basis: y.c.noProfit ? '내역서 (이윤 제외)' : '내역서' })),
    // 기타경비는 언제나 경비 소계 바로 위
    { key: 'etc', no: String(18 + xExp.length + sl.length), group: '경비', label: '기타경비', amount: etc, rate: pctText(R.etc), basis: `(A + B) × ${k(R.etc)}`, optional: true },
    { key: 'C', no: 'C', group: '경비', label: '소계', amount: C, basis: `(6 ~ ${18 + xExp.length + sl.length})`, total: true },
    { key: 'D', no: 'D', group: '', label: '순공사원가', amount: D, basis: '(A + B + C)', total: true },
    { key: 'gen', no: 'E', group: '', label: '일반관리비', amount: gen, rate: pctText(R.gen), basis: `D × ${k(R.gen)}` },
    { key: 'profit', no: 'F', group: '', label: '이윤', amount: profitCalc + adj, rate: pctText(R.profit), basis: `(B + C + E${npNos}) × ${k(R.profit)}${adj ? (adj > 0 ? ' + ' : ' − ') + Math.abs(adj).toLocaleString() : ''}` },
    { key: 'tech', no: 'T', group: '', label: '기술사용료', amount: tech || null, basis: '낙찰률 미적용' },
    { key: 'waste', no: 'G', group: '', label: '폐기물처리비', amount: waste || null },
    ...xAfter.map((y, i): CostRow => xRow(y.x, y.a, String(19 + xExp.length + sl.length + i), '')),
    { key: 'H', no: 'H', group: '', label: '총원가', amount: H, basis: `(D + E + F + T + G${xAfter.map((_, i) => ` + ${19 + xExp.length + sl.length + i}`).join('')})`, total: true },
    { key: 'vat', no: 'I', group: '', label: '부가가치세', amount: vat, rate: pctText(R.vat), basis: goal ? 'J − H' : `H × ${k(R.vat)}` },
    { key: 'J', no: 'J', group: '', label: '도급액', amount: J, basis: '(H + I)', total: true },
    { key: 'supplied', no: 'K', group: '', label: '관급자재대', amount: supplied || null },
    { key: 'L', no: 'L', group: '', label: '총공사비', amount: L, basis: '(J + K)', total: true },
  ];
  // 자리를 정한 추가 비목은 그 줄 아래로 (같은 묶음 안에서만)
  const placed = (x: ExtraItem) => { const i = rows.findIndex((r) => r.key === x.at), r = rows[i]; if (!r || r.key === `x:${x.id}`) return -1; return x.where === 'exp' ? (r.group === '경비' && r.key !== 'C' ? i : -1) : (!r.group && i < rows.findIndex((q) => q.key === 'H') ? i : -1); };
  for (const x of inOrder(xs)) { const i = placed(x); if (i < 0) continue; const me = rows.findIndex((r) => r.key === `x:${x.id}`), [row] = rows.splice(me, 1); rows.splice(placed(x) + 1, 0, row); }
  const low = rows.splice(rows.findIndex((r) => r.key === 'etc'), 1);
  rows.splice(rows.findIndex((r) => r.key === 'C'), 0, ...low);
  for (const r of rows) r.def = { rate: r.rate, basis: r.basis };
  for (const r of rows) if (!used.has(r.key) && fx[r.key] !== undefined && r.amount !== null) { r.basis = '설계가 고정'; r.fixed = true; }
  const noOf = new Map<string, string>(rows.map((r) => [r.key, r.no]));
  for (const r of rows) { const f = used.get(r.key); if (!f) continue; const q = splitRate(f); r.formula = f; r.fixed = false; r.rate = q ? pctText(q.rate) : undefined; r.basis = basisText(f, (k) => (on(k as CostKey) ? noOf.get(k) ?? '0' : '0')) + (r.key === 'profit' && adj ? (adj > 0 ? ' + ' : ' − ') + Math.abs(adj).toLocaleString() : '') + (r.sheet && r.basis?.includes('이윤 제외') ? ' (이윤 제외)' : ''); }
  for (const r of rows) if (was.has(r.key)) {
    r.was = was.get(r.key)!; r.pinned = true; r.fixed = false; r.rate = undefined;
    r.basis = input.offText && !r.amount ? input.offText : r.basis?.includes('이윤 제외') ? '직접 입력 (이윤 제외)' : '직접 입력';
  }
  if (input.roundAdj) {
    const p = rows.find((r) => r.key === 'profit');
    if (p) {
      p.roundAdj = input.roundAdj;
      const auto = adj - manual;
      p.basis = `${p.formula ? basisText(p.formula, (q) => noOf.get(q) ?? '0') : `(B + C + E${npNos}) × ${k(R.profit)}`}${auto ? (auto > 0 ? ' + ' : ' − ') + Math.abs(auto).toLocaleString() : ''} + TRUNC(${input.roundAdj.toLocaleString()} ÷ ${1 + R.vat})`;
    }
  }
  const map = new Map<CostKey, number>(rows.map((r) => [r.key, r.amount ?? 0]));
  map.set('adj', adj);
  return { rows: rows.filter((r) => r.amount !== null || on(r.key)), get: (key) => map.get(key) ?? 0, supply: H, total: J, total0, adj };
}

/** 재료비 금액이 있는 줄 */
export const matKey = (c: Pick<CostResult, 'rows'>): 'mat' | 'indMat' => (c.rows.some((r) => r.key === 'mat' && r.amount !== null) ? 'mat' : 'indMat');

/** 끝수 정리 */
export type RoundMode = 'floor1000' | 'floor10000' | 'ceil1000' | 'none';
export function roundTo(v: number, mode: RoundMode): number {
  switch (mode) {
    case 'floor1000': return Math.floor(v / 1000) * 1000;
    case 'floor10000': return Math.floor(v / 10000) * 10000;
    case 'ceil1000': return Math.ceil(v / 1000) * 1000;
    default: return Math.floor(v);
  }
}
