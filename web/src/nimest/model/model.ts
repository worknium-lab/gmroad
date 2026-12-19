// 공사 상태 → 모든 내역서의 금액. 화면 · 엑셀 · PDF 가 모두 이 결과를 쓴다.
import { changeAt, pastOf } from './past';
import {
  DEFAULT_RATES, applyRate, changeSheet, computeUnits, costSheet, evalBasis, flatten, floor, lineAmount, mapSheet, matKey, phaseSheet, progressSheet, resolveSheet, sectionAmount,
  type Amount, type ChangeOrder, type CostInput, type CostKey, type CostRates, type CostResult, type CostRow, type ExtraBase, type FlatRow, type Line, type Sheet, type UnitCalc,
} from '../engine';
import { costInputOf, fixedOf, fixedKeysOf } from '../projectDocs';
import type { State } from '../store';
import { fillWork, subx, type FeeMode, type Work } from './work';

/** 변경 도급액 · 준공금액 · 하도급액은 10만원 아래를 버린다 */
export const CUT = 100000;
export const cutDown = (j: number) => Math.floor(j / CUT) * CUT;

export interface Doc { sheet: Sheet; cost: CostResult }
export type Cells = Record<string, number>;

/* ---------- 하도급 ---------- */
/** 보험료 · 안전관리비 (하도급대상액은 도급 산출식으로 계산한다) */
export const INS: CostKey[] = ['ind', 'emp', 'health', 'pension', 'care', 'retire', 'machGuar', 'safety'];
/** 처음 값: 안전관리비 · 환경보전비는 대상액 × 하도급률, 나머지 보험료는 원도급사 부담 */
export const SUB_MODE: Partial<Record<CostKey, FeeMode>> = { safety: 'fix', env: 'fix', il: 'calc', etc: 'calc', gen: 'calc' };
export const SUB_FEES: CostKey[] = ['il', ...INS, 'env', 'etc', 'gen'];

/** 하도급액: 10만원 아래를 버린다. 버린 금액이 대상액의 82% 보다 적으면 올린다 */
export function cutSub(j0: number, target: number): [number, boolean] {
  const a = cutDown(j0), up = a * 100 < target * 82;
  return [up ? Math.ceil(j0 / CUT) * CUT : a, up];
}

export interface SubDoc {
  id: string; vendor: string; trade: string; rate: number;
  /** 하도급하는 항목 id */
  has: Set<string>;
  /** 하도급 단가를 넣은 내역 (하도급 항목만) */
  sheet: Sheet;
  /** 하도급 항목만 남긴 도급 · 설계 내역 */
  tSheet: Sheet; pSheet: Sheet;
  T: Cells; S: Cells;
  /** 하도급대상을 설계 단가 · 설계 요율로 계산한 금액 (설계가 대비) */
  P: Cells;
  /** 하도급에 반영할지 고르는 제경비. ratio = 하도급 쪽에 따로 산출식을 두지 않는 비목 */
  fees: { key: CostKey; name: string; ratio: boolean }[];
  mode: (k: CostKey) => FeeMode;
  own: (k: CostKey) => number | undefined;
  auto: Cells;
  /** 직접 맞춘 하도급대상액 */
  goal: number | null;
  goalS: number | null;
  /** 끝수 맞추기 전 하도급액 */
  J0: number;
  up: boolean; low: boolean;
}

/** 이윤을 계산할 때 빼는 비목 */
export const noProfitRow = (r: CostRow) => !!r.sheet && !!(r.def?.basis ?? r.basis)?.includes('이윤 제외');
/** 표준 비목 밖에서 하도급에 반영하는 비목: exp 경비 안, aft 순공사원가 다음, np 이윤 제외 */
interface More { exp: string[]; aft: string[]; np: string[] }
interface Pins { [k: string]: number | undefined }
/** 하도급 쪽 원가계산 — 정해 둔 제경비(o)는 그 금액, 나머지는 요율. snap 이 공급가액 · 합계를 정한다 */
function subCost(dir: Amount, R: CostRates, snap: (h0: number) => [number, number], o: Pins, mk: 'mat' | 'indMat', more: More = { exp: [], aft: [], np: [] }, share: (D: number) => number = () => 0): Cells {
  const pick = (k: string, v: number) => o[k] ?? v;
  const { l: dl, m: mat, e: exp, t: dsum } = dir;
  const il = pick('il', floor(dl * R.il)), B = dl + il;
  const env = pick('env', floor(dsum * R.env)), etc = pick('etc', floor((mat + B) * R.etc));
  const keys = [...INS, ...more.exp], ins = Object.fromEntries([...keys, ...more.aft].map((k) => [k, o[k] ?? 0])), tot = (ks: string[]) => ks.reduce((s, k) => s + ins[k], 0);
  const C = exp + tot(keys) + env + etc, D = mat + B + C;
  const gen = pick('gen', floor(D * R.gen)), part = share(D), raw = o.profit ?? floor((B + C + gen - tot(more.np)) * R.profit) + part, h0 = D + gen + raw + tot(more.aft);
  const [H, J] = dsum ? snap(h0) : [0, 0];
  return { [mk]: mat, A: mat, dl, il, B, exp, ...ins, env, etc, C, D, gen, profit: raw + H - h0, part, adj: H - h0, H, vat: J - H, J, J0: h0 + floor(h0 * R.vat), L: J };
}

/* ---------- 준공 정산 ---------- */
export interface Paper { k: string; t: string; s: [string, string, boolean][]; i: CostKey[]; keep?: boolean; plan?: number; add?: number; own?: boolean }
export const PAPERS: Paper[] = [
  { k: 'a', t: '고용·산재보험 완납증명서', s: [['a1', '본사', false], ['a2', '현장', true]], i: ['ind', 'emp'], keep: true },
  { k: 'b', t: '건강·연금보험 완납증명서', s: [['b1', '본사', false]], i: ['health', 'care', 'pension'] },
  { k: 'c', t: '퇴직공제부금비', s: [['c1', '단말기 대여료', true], ['c2', '공제부금 납부확인서', false]], i: ['retire'] },
  { k: 'd', t: '건설기계대여금 지급보증서 발급액', s: [['d1', '영수증', false]], i: ['machGuar'] },
  { k: 'e', t: '산업안전보건관리비', s: [['e1', '사용내역', false]], i: ['safety'] },
  { k: 'f', t: '환경보전비', s: [['f1', '사용내역', false]], i: ['env'] },
  { k: 'g', t: '폐기물 처리비', s: [['g1', '처리 내역', false]], i: ['waste'] },
];
/** 더 넣을 수 있는 정산 항목 [키, 이름, 원가계산서 비목]. 비목이 없으면 계약 금액을 직접 적는다 */
export const MORE: [string, string, CostKey | ''][] = [
  ['16', '공사이행보증수수료', 'perfGuar'], ['17', '하도급대금지급보증수수료', 'subGuar'], ['18', '기타경비', 'etc'],
  ['s', '안전관리비', ''], ['q', '품질관리비', ''], ['t', '기술사용료', 'tech'], ['z', '직접 입력', ''],
];
export const papersOf = (w: Work): Paper[] => [...PAPERS, ...w.settle.items.map((x): Paper => ({ k: `x${x.id}`, t: x.name, s: [[`x${x.id}`, '서류', false]], i: [x.key || (`own${x.id}` as CostKey)], own: !x.key, plan: x.key ? undefined : x.plan, add: x.id }))];
export interface FitRow {
  paper: string; key: string; name: string; own: boolean; keep: boolean; plan: number; got: number | null; val: number; df: number | null;
  /** 확인 결과와 색 (g 맞음 · a 줄임 · b 계약까지 · x 없음 · m 해당없음) */
  st: string; c: string; ok: boolean;
  /** 쓰는 서류 칸 */
  use: string[];
  off: boolean;
}
export interface EndDoc extends Doc { V: Cells; list: FitRow[]; left: number; adj: number; note: Record<string, string>; changed: boolean }

export const COST_NAME: Record<string, string> = {
  il: '간접노무비', ind: '산재보험료', emp: '고용보험료', health: '건강보험료', pension: '연금보험료', care: '노인장기요양보험료', retire: '퇴직공제부금비', machGuar: '건설기계대여금지급보증서발급액',
  safety: '산업안전보건관리비', env: '환경보전비', perfGuar: '공사이행보증수수료', subGuar: '하도급대금지급보증수수료', etc: '기타경비', gen: '일반관리비', profit: '이윤', tech: '기술사용료', waste: '폐기물처리비',
};

/* ---------- 기성 ---------- */
export interface RoundDoc extends Doc {
  base: string;
  /** 누계에 들어가는 회차 (이번 회차 포함) */
  counted: number[];
  prev: Sheet; cum: Sheet; contract: Doc;
}

export interface Model {
  w: Work;
  units: Map<string, UnitCalc>;
  /** 원본 설계 요율 · 도급 요율 */
  R0: CostRates; R: CostRates;
  design: Doc; start: Doc;
  /** 신규 항목 (근거 단가를 넣은 설계 단가) */
  co: ChangeOrder;
  change: Doc;
  /** 확정한 지난 변경 (1회부터) */
  past: (Doc & { co: ChangeOrder })[];
  /** 지금 변경의 당초: 바로 앞 변경, 없으면 도급 */
  prev: Doc;
  /** 지금 계약된 내역서 */
  contract: Doc;
  end: EndDoc;
  phases: Doc[]; rounds: RoundDoc[];
  subs: SubDoc[];
  /** 하도급대상 · 하도급 합계 */
  T: Cells; S: Cells;
  /** 항목 id → 하도급사 번호 */
  vendorOf: Map<string, number>;
}

/** 공사 내역의 줄 (맨 위가 공사명 하나면 그 줄은 뺀다) */
export function mainRows(sheet: Sheet): FlatRow[] {
  const ls = sheet.sections.filter((s) => s.section === 'main').flatMap((s) => s.lines);
  if (ls.length === 1 && ls[0].children) return flatten(ls[0].children);
  return flatten(ls);
}
export const get = (c: CostResult, k: string) => c.get(k as CostKey);
/** 원가계산서 → 비목별 금액 */
export const cellsOf = (c: CostResult): Cells => Object.fromEntries([...[...Object.keys(COST_NAME), 'supplied'].map((k) => [k, 0]), ...c.rows.map((r) => [r.key, r.amount ?? 0]), ['adj', c.adj], ['J0', c.total0]]);
const cellsAdd = (xs: Cells[]): Cells => { const o: Cells = {}; for (const x of xs) for (const [k, v] of Object.entries(x)) o[k] = (o[k] ?? 0) + v; return o; };
const ratesIn = (r: Partial<CostRates>): CostRates => ({ ...DEFAULT_RATES, ...r });

/** 기술사용료를 폐기물처리비(없으면 직접공사비) 비율로 나눈다 */
export const techShare = (tech: number, part: Sheet, whole: Sheet): number => {
  if (!tech) return 0;
  const f = (s: Sheet) => sectionAmount(s, 'waste').t, b = f(whole);
  const [x, y] = b ? [f(part), b] : [sectionAmount(part, 'main').t, sectionAmount(whole, 'main').t];
  return y ? floor((tech * x) / y) : 0;
};

/** 하도급대상액에 쓰는 도급 산출식: base × rate + add. rateOf 는 요율 칸. 금액만 있는 비목은 null */
export interface SubFormula { base: string; rate?: number; rateOf?: keyof CostRates; add?: number; own?: boolean }
const DIRECT = '( {A} + {dl} + {exp} )';
const SUB_BASE: Record<string, string> = { ind: '{B}', emp: '{B}', health: '{dl}', pension: '{dl}', care: '{health}', retire: '{dl}', machGuar: DIRECT, safety: '( {A} + {dl} )', subGuar: DIRECT };
const EXTRA_F: Partial<Record<ExtraBase, string>> = { A: '{A}', dl: '{dl}', B: '{B}', exp: '{exp}', 'A+dl': '( {A} + {dl} )', 'A+dl+exp': DIRECT, 'A+B': '( {A} + {B} )' };
export function subFormula(s: Pick<State, 'extraCost' | 'costOpt'>, w: Work, R: CostRates, q: string, side: 'start' | 'design' = 'start'): SubFormula | null {
  // 설계 금액으로 고정하거나 금액을 직접 적은 비목도 식은 도급 산출근거를 따른다
  const own = (side === 'start' ? w.fx.start?.[q as CostKey] : undefined) ?? w.fx.design?.[q as CostKey];
  const it = s.extraCost?.find((e) => `x:${e.id}` === q);
  if (it?.where === 'afterD') return null;
  if (own) return { base: own, own: true };
  if (it) { const base = EXTRA_F[it.base ?? 'A+B']; return it.rate !== undefined && it.amount === undefined && base ? { base, rate: it.rate } : null; }
  const k = q as keyof CostRates;
  return SUB_BASE[q] && R[k] ? { base: SUB_BASE[q], rate: R[k], rateOf: k, ...(q === 'safety' && s.costOpt?.safetyBase ? { add: s.costOpt.safetyBase } : {}) } : null;
}

export function buildModel(s: State): Model {
  const w = fillWork(s.work);
  const units = computeUnits(s.basis);
  const R0 = ratesIn(s.rates), rs = { ...s, rates: { ...s.rates, ...w.startRates } }, R = ratesIn(rs.rates);
  const mk = (st: Parameters<typeof costInputOf>[0], sheet: Sheet, key: string, more: Partial<CostInput> = {}): Doc => ({ sheet, cost: costSheet({ ...costInputOf(st, sheet, key), tech: w.tech, ...more }) });

  const design = mk(s, resolveSheet(s.design, s.basis, units), 'design');
  const start = mk(rs, applyRate(design.sheet, s.bidRate, { skipSupplied: true, start: true }), 'start', {
    fixed: fixedOf(s, design.cost), ...(w.contractJ ? { roundAdj: 0, targetTotal: () => w.contractJ } : {}),
  });

  // 변경: 도급내역서 + 바뀐 수량 + 신규 항목. 고정 비목은 수량이 바뀌어도 도급 금액 그대로
  // 변경이 여러 번이면 앞 변경의 수량과 항목이 다음 변경의 당초가 된다
  const order = (c: ChangeOrder, before: Doc, key: string) => {
    const co: ChangeOrder = { ...c, added: resolveSheet({ sections: [{ section: 'main', lines: c.added }] }, s.basis, units).sections[0].lines }, J = w.pin[key]?.J;
    return { co, ...mk(rs, changeSheet(before.sheet, co, s.bidRate), key, { fixed: fixedOf(s, before.cost), roundAdj: 0, targetTotal: J !== undefined ? () => J : cutDown }) };
  };
  const past: Model['past'] = []; pastOf(s).forEach((p, i) => past.push(order(p.co, past[i - 1] ?? start, `chg${i}`)));
  const prev: Doc = past[past.length - 1] ?? start, { co, ...change } = order(s.change, prev, 'change');
  const end = settleDoc(change, w, R);

  // 차수 · 기성
  const contract = s.changeConfirmed ? change : prev;
  const phases = s.phaseOn ? s.phases.map((_, i) => { const sh = phaseSheet(contract.sheet, s.alloc, i); return mk(rs, sh, `phase${i}`, { tech: techShare(w.tech, sh, contract.sheet) }); }) : [];
  const baseOf = (i: number) => w.base[i] ?? 'start';
  const isPhase = (b: string) => b.startsWith('phase');
  const rounds = s.progressOn ? s.rounds.map((_, i): RoundDoc => {
    let base = baseOf(i);
    if (isPhase(base) && !phases[Number(base.slice(5))]) base = 'start';
    const c = isPhase(base) ? phases[Number(base.slice(5))] : base === 'change' ? change : past[changeAt(s, base)] ?? start;
    const counted = s.rounds.map((__, k) => k).filter((k) => k <= i && (!isPhase(base) || baseOf(k) === base));
    const prog = Object.fromEntries(Object.entries(s.progress).map(([id, q]) => [id, q.map((v, k) => (counted.includes(k) ? v : 0))]));
    const sh = progressSheet(c.sheet, prog, i, 'this');
    return { ...mk(rs, sh, `round${i}`, { tech: techShare(w.tech, sh, c.sheet) }), base, counted, contract: c, prev: progressSheet(c.sheet, prog, i, 'prev'), cum: progressSheet(c.sheet, prog, i, 'cum') };
  }) : [];

  // 하도급
  const rows = mainRows(start.sheet), vendorOf = new Map<string, number>();
  for (const r of rows) if (!r.line.children) { const k = s.subs.findIndex((x) => x.pick.includes(r.line.id) || r.ancestors.some((a) => x.pick.includes(a))); if (k >= 0) vendorOf.set(r.line.id, k); }
  // 원가계산서에서 뺀 비목은 하도급에도 넣지 않는다
  const gone = new Set<string>(s.exclude ?? []), live = (r: CostRates) => Object.fromEntries(Object.entries(r).map(([k, v]) => [k, gone.has(k) ? 0 : v])) as unknown as CostRates, Rs = live(R);
  const std = new Set<string>(SUB_FEES), feeRows = start.cost.rows.filter((r) => std.has(r.key) || ((r.extra || r.sheet || r.key === 'perfGuar' || r.key === 'subGuar') && r.amount !== null));
  const fees = feeRows.map((r) => ({ key: r.key, name: r.label, ratio: !std.has(r.key) || INS.includes(r.key) })), ex = feeRows.filter((r) => !std.has(r.key));
  const more: More = { exp: ex.filter((r) => r.group).map((r) => r.key), aft: ex.filter((r) => !r.group).map((r) => r.key), np: ex.filter(noProfitRow).map((r) => r.key) };
  const subs = s.subs.map((sub, k): SubDoc => {
    const x = subx(w, sub.id), rate = sub.rate;
    const has = new Set([...vendorOf].filter(([, v]) => v === k).map(([id]) => id));
    const keep = (ls: Line[]): Line[] => ls.flatMap((l) => (l.children ? ((c) => (c.length ? [{ ...l, children: c }] : []))(keep(l.children)) : has.has(l.id) ? [l] : []));
    const pickOf = (sh: Sheet): Sheet => ({ sections: [{ section: 'main', lines: keep(sh.sections.filter((q) => q.section === 'main').flatMap((q) => q.lines)) }] }), tSheet = pickOf(start.sheet), pSheet = pickOf(design.sheet);
    const sheet = mapSheet(tSheet, (l) => (l.children ? l : { ...l, lu: floor(l.lu * rate), mu: floor(l.mu * rate), eu: floor(l.eu * rate) }));
    const dT = sectionAmount(tSheet, 'main'), dS = sectionAmount(sheet, 'main');
    const mode = (key: CostKey): FeeMode => x.mode[key] ?? SUB_MODE[key] ?? 'none';
    const on = (q: string) => mode(q as CostKey) !== 'none', feeSet = new Set<string>(fees.map((f) => f.key)), none = fees.filter((f) => !on(f.key)).map((f) => [f.key, 0] as const);
    /** 하도급대상액: 도급(또는 설계)의 단가 · 요율로. 보험료 · 안전관리비는 그 산출식에 하도급대상 금액을 넣고, 식이 없는 비목은 직접공사비 비율로 나눈다 */
    const aim = (doc: Doc, side: 'start' | 'design', R: CostRates, Rs: CostRates, dT: Amount, snap: (h: number) => [number, number]): Cells => {
      const dirJ = sectionAmount(doc.sheet, 'main').t, memo = new Map<string, number>(), mk = matKey(doc.cost);
      const at = (q: string): number => {
        if (memo.has(q)) return memo.get(q)!;
        const il = on('il') ? floor(dT.l * Rs.il) : 0, own0: Cells = { A: dT.m, [mk]: dT.m, dl: dT.l, il, B: dT.l + il, exp: dT.e, env: on('env') ? floor(dT.t * Rs.env) : 0, etc: on('etc') ? floor((dT.m + dT.l + il) * Rs.etc) : 0 };
        // 반영하지 않는 비목도 다른 비목의 기준이면 계산한 금액을 쓴다 (건강보험료 → 노인장기요양보험료)
        const f = own0[q] === undefined && feeSet.has(q) ? subFormula(s, w, R, q, side) : null;
        const v = own0[q] ?? (!feeSet.has(q) || !dT.t ? 0 : f ? floor(evalBasis(f.base, at) * (f.rate ?? 1) + (f.add ?? 0)) : dirJ ? floor((doc.cost.get(q as CostKey) * dT.t) / dirJ) : 0);
        memo.set(q, v); return v;
      };
      const tx: Pins = { ...Object.fromEntries(fees.filter((f) => f.ratio).map(({ key: q }) => [q, at(q)])), ...Object.fromEntries(none) };
      // 금액을 맞추느라 이윤에서 조정한 것을 순공사원가 비율만큼 하도급대상 이윤에도 나눈다
      const D0 = doc.cost.get('D');
      return subCost(dT, Rs, snap, tx, mk, more, (D) => (D0 ? floor((doc.cost.adj * D) / D0) : 0));
    };
    const u = x.trunc || 1, goal = dT.t && x.goal ? x.goal : null, goalS = dT.t && x.goalS ? x.goalS : null;
    const T = aim(start, 'start', R, Rs, dT, (h) => { if (goal) { const H = Math.round(goal / (1 + R.vat)); return [H, goal]; } const H = Math.floor(h / u) * u; return [H, H + floor(H * R.vat)]; });
    const P = aim(design, 'design', R0, live(R0), sectionAmount(pSheet, 'main'), (h) => [h, h + floor(h * R0.vat)]);
    const own = (key: CostKey) => (dT.t && !gone.has(key) && mode(key) !== 'none' ? x.val[key] : undefined);
    const auto: Cells = {}, pins: Pins = Object.fromEntries(none);
    for (const { key: q } of fees) if (mode(q) === 'fix') pins[q] = auto[q] = floor(T[q] * rate);
    for (const { key: q } of fees) { const v = own(q); if (v !== undefined) pins[q] = v; }
    // 하도급 이윤 = 하도급대상 이윤 × 하도급률. 끝수는 이윤에서 정리한다
    pins.profit = floor(T.profit * rate);
    const S = subCost(dS, Rs, (h) => { const J = goalS ?? cutSub(h + floor(h * R.vat), T.J)[0]; return [Math.round(J / (1 + R.vat)), J]; }, pins, matKey(start.cost), more);
    const calc: Cells = { il: floor(dS.l * Rs.il), env: floor(dS.t * Rs.env), etc: floor((S.A + S.B) * Rs.etc), gen: floor(S.D * R.gen) };
    for (const q of ['il', 'env', 'etc', 'gen']) auto[q] ??= calc[q];
    return { id: sub.id, vendor: sub.vendor, trade: sub.trade, rate, has, sheet, tSheet, pSheet, T, S, P, fees, mode, own, auto, goal, goalS, J0: S.J0, up: !goalS && T.J > 0 && cutSub(S.J0, T.J)[1], low: T.J > 0 && S.J * 100 < T.J * 82 };
  });
  const zero = subCost({ l: 0, m: 0, e: 0, t: 0 }, R, () => [0, 0], {}, matKey(start.cost));
  return { w, units, R0, R, design, start, co, change, past, prev, contract, end, phases, rounds, subs, T: cellsAdd([zero, ...subs.map((x) => x.T)]), S: cellsAdd([zero, ...subs.map((x) => x.S)]), vendorOf };
}

/** 준공내역서: 공사 내역은 변경내역서 그대로(없어진 항목만 뺌), 제경비는 서류 금액으로 정산 */
function settleDoc(ch: Doc, w: Work, R: CostRates): EndDoc {
  const st = w.settle, P = cellsOf(ch.cost), V: Cells = { ...P }, list: FitRow[] = [], ownLines: Line[] = [];
  for (const p of papersOf(w)) {
    const off = p.k === 'g' && st.waste === 'gov', use = p.s.filter((q) => !st.skip[q[0]]).map((q) => q[0]);
    const file = use.length > 0 && use.every((q) => (st.files[q] ?? []).length);
    for (const key of p.i) {
      // 원가계산서에서 뺀 비목은 정산하지 않는다
      if (!p.own && !ch.cost.rows.some((r) => r.key === key)) continue;
      const a = use.map((q) => st.amt[`${q}_${key}`]);
      const plan = p.own ? p.plan! : P[key] ?? 0;
      const got = off || !use.length || a.some((v) => v === undefined || v === null) ? null : a.reduce((x, v) => x + floor(v), 0);
      const keep = !!p.keep && st.ins === 'keep';
      const val = off ? 0 : keep || got === null ? plan : Math.min(plan, got), df = got === null ? null : got - plan;
      const [t, c] = off ? ['해당없음', 'm'] : !file ? ['서류 없음', 'x'] : got === null ? ['금액 입력 필요', 'x'] : df === 0 ? ['일치', 'g']
        : keep ? [df! < 0 ? '적음, 정산 안 함' : '많음, 정산 안 함', 'b'] : df! < 0 ? ['적음, 감액', 'a'] : ['많음, 계약까지만', 'b'];
      if (p.own) { V.exp += val - plan; if (val !== plan) ownLines.push(settleLine(`SET-${key}`, p.t, val - plan)); } else V[key] = val;
      list.push({ paper: p.k, key, name: p.add ? p.t : COST_NAME[key], own: !!p.own, keep, plan, got, val, df, st: t, c, ok: off || (file && got !== null), use, off });
    }
  }
  const dc = list.reduce((s, x) => s + (x.key === 'waste' || x.key === 'tech' ? 0 : x.val - x.plan), 0);
  V.C += dc; V.D += dc;
  const noProfit = ch.cost.rows.filter((r) => r.sheet && r.basis?.includes('이윤 제외')).reduce((s, r) => s + (r.amount ?? 0), 0);
  if (st.over === 're' && dc) { const g = (k: string) => ch.cost.rows.find((r) => r.key === k)?.formula, ev = (f: string) => floor(evalBasis(f, (k) => V[k] ?? 0)), a = g('gen'), b = g('profit'); V.gen = a ? ev(a) : floor(V.D * R.gen); V.profit = b ? ev(b) : floor((V.B + V.C + V.gen - noProfit) * R.profit); }
  const after = ch.cost.rows.filter((r) => r.extra && !r.group).reduce((s, r) => s + (r.amount ?? 0), 0);
  const H1 = V.D + V.gen + V.profit + V.tech + V.waste + after;
  V.J0 = H1 + floor(H1 * R.vat);
  let adj = 0;
  // 정산한 것이 있을 때만 10만원 아래를 다시 버리고 이윤에서 정리한다
  const changed = H1 !== P.H;
  if (changed) { V.J = cutDown(V.J0); V.H = Math.round(V.J / (1 + R.vat)); V.vat = V.J - V.H; adj = V.H - H1; V.profit += adj; V.L = V.J + V.supplied; }
  const dw = V.waste - P.waste;
  const drop = (ls: Line[]): Line[] => ls.filter((l) => l.children || l.qty !== 0).map((l) => (l.children ? { ...l, children: drop(l.children) } : l));
  const tail = (ls: Line[], more: Line[]): Line[] => (!more.length ? ls : ls.length === 1 && ls[0].children ? [{ ...ls[0], children: [...ls[0].children, ...more] }] : [...ls, ...more]);
  const sheet: Sheet = { sections: ch.sheet.sections.map((q) => ({ ...q, lines: tail(drop(q.lines), q.section === 'main' ? ownLines : q.section === 'waste' && dw ? [settleLine('SET-waste', '폐기물처리비', dw, st.waste === 'gov' ? '관급 처리' : '준공 정산')] : []) })) };
  const note: Record<string, string> = Object.fromEntries(list.filter((x) => !x.own).map((x) => [x.key, x.c === 'm' ? '해당없음' : x.got === null ? '' : x.keep ? '정산 안 함' : x.df === 0 ? '서류와 일치' : x.df! > 0 ? '계약 금액까지만' : '서류 금액으로 정산']));
  if (ownLines.length) note.exp = `${ownLines.map((l) => l.name).join(', ')}`;
  const cost: CostResult = { ...ch.cost, rows: ch.cost.rows.map((r) => ({ ...r, amount: r.amount === null && !V[r.key] ? null : V[r.key] })), get: (k) => V[k] ?? 0, supply: V.H, total: V.J, total0: V.J0, adj };
  return { sheet, cost, V, list, left: list.filter((x) => !x.ok).length, adj, note, changed };
}
const settleLine = (id: string, name: string, v: number, note = '준공 정산'): Line => ({ id, level: 0, mark: '', name: `${name} 정산`, spec: '', unit: '식', qty: 1, lu: 0, mu: 0, eu: v, note });

/* ---------- 변경 요약 ---------- */
export function changeCount(s: State, m: Model): { changed: number; removed: number; added: number } {
  const q = new Map(m.prev.sheet.sections.flatMap((x) => flatten(x.lines)).filter((r) => !r.line.children).map((r) => [r.line.id, r.line.qty]));
  const ch = Object.entries(s.change.qty).filter(([id, v]) => q.has(id) && q.get(id) !== v);
  return { changed: ch.filter(([, v]) => v !== 0).length, removed: ch.filter(([, v]) => v === 0).length, added: s.change.added.length };
}
/** 확정 전에 채워야 할 신규 항목 */
export const lackOf = (m: Model) => m.co.added.map((l) => ({ n: l.name.trim() || '이름 없는 신규 항목', m: [['품명', !l.name.trim()], ['단위', !l.unit.trim()], ['수량', !l.qty], ['단가', !(l.lu || l.mu || l.eu)]].filter((x) => x[1]).map((x) => String(x[0])) })).filter((x) => x.m.length);
/** 고른 내역서의 수량보다 이미 청구한 누계 수량이 많은 항목 */
export function overOf(s: State, m: Model, base: string): { n: string; a: number; b: number }[] {
  const c = baseDoc(m, base), isP = base.startsWith('phase');
  return flatten(c.sheet.sections.flatMap((x) => x.lines)).filter((r) => !r.line.children).map((r) => ({
    n: r.line.name + (r.line.spec ? ` ${r.line.spec}` : ''), b: r.line.qty,
    a: +(s.progress[r.line.id] ?? []).reduce((z, v, k) => z + (!isP || (m.w.base[k] ?? 'start') === base ? v : 0), 0).toFixed(4),
  })).filter((r) => r.a > r.b + 1e-9);
}
export const baseDoc = (m: Model, b: string): Doc => (b === 'change' ? m.change : b.startsWith('phase') ? m.phases[Number(b.slice(5))] ?? m.start : b.startsWith('chg') ? m.past[Number(b.slice(3))] ?? m.start : m.start);
export { fixedKeysOf, lineAmount };
/** 이 회차까지의 누계 기성금액 (회차마다 낸 금액의 합 — 표지의 누계기성과 같다) */
export const cumTotal = (m: Model, i: number) => (m.rounds[i]?.counted ?? []).reduce((z, k) => z + m.rounds[k].cost.total, 0);
/** 누계 기성률 (직접공사비) */
export function cumRate(m: Model, i: number): { cum: number; all: number } {
  const r = m.rounds[i];
  return r ? { cum: sectionAmount(r.cum, 'main').t, all: sectionAmount(r.contract.sheet, 'main').t } : { cum: 0, all: 0 };
}

/** 이 회차와 같은 계약으로 청구한 모든 회차의 비목별 누계와 계약 금액. 누계가 계약 금액(100%)을 넘으면 안 된다 */
export function claimOf(m: Model, i: number, key: CostKey): { cum: number; all: number } {
  const r = m.rounds[i], same = r.base.startsWith('phase') ? m.rounds.filter((x) => x.base === r.base) : m.rounds;
  return { cum: same.reduce((z, x) => z + x.cost.get(key), 0), all: r.contract.cost.get(key) };
}
