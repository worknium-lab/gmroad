// 신규 단가 근거 — 설계변경에서 새로 쓴 일위대가 · 단가산출 · 기계경비 · 재료비 · 노무비.
// 기존 근거와 같은 자리(basis)에 chg 표시를 달아 두므로 계산은 같고, 설계 · 도급에서는 보이지 않는다.
import { MACH_REF, MAT_REF, WAGE_REF, calcPrice, normName, wageOf, type Basis, type CalcDef, type CalcLine, type MachineDef, type Mat, type ULine, type UnitDef, type Wage } from './basis';
import { newId } from './estimate';
import type { Line } from './types';

export type BKind = 'unit' | 'calc' | 'mach' | 'mat' | 'labor';
export interface BNode { k: BKind; id: string }
type Entry = UnitDef | CalcDef | MachineDef | Mat | Wage;

const PRE: Record<BKind, string> = { unit: '신규호', calc: '신규산', mach: '신규기', mat: '신규재', labor: '신규노' };
/** 숫자가 없는 이름 — 기존 번호(제N호표 · 단산N)를 매기는 데 끼어들지 않는다 */
const letters = () => Array.from({ length: 8 }, () => String.fromCharCode(97 + Math.floor(Math.random() * 26))).join('');
export const keyFor = (k: BKind) => `${PRE[k]}-${letters()}`;

const pick = <T extends { chg?: boolean }>(o: Record<string, T>) => Object.fromEntries(Object.entries(o).filter(([, x]) => !x.chg));
const memo = new WeakMap<Basis, Basis>();
/** 신규 근거를 뺀 기존 근거 */
export function baseOnly(b: Basis): Basis {
  let x = memo.get(b);
  if (!x) memo.set(b, (x = { ...b, wages: pick(b.wages), mats: pick(b.mats), units: b.units.filter((u) => !u.chg), calcs: b.calcs.filter((c) => !c.chg), machines: b.machines?.filter((m) => !m.chg) }));
  return x;
}
/** 노임 줄에 적힌 이름 → 노임 자리 이름 (신규 노임은 자리 이름으로, 기존 노임은 직종 이름으로 찾는다) */
export function wageKey(b: Basis, name: string): string | undefined {
  if (b.wages[name]?.chg) return name;
  const n = normName(name); let out: string | undefined;
  for (const [k, w] of Object.entries(b.wages)) if (!w.chg && normName(w.name) === n) out = k;
  return out;
}
export const findWage = (b: Basis, name: string): Wage | undefined => { const k = wageKey(b, name); return k === undefined ? undefined : b.wages[k]; };
/** 화면에 보일 직종 이름 */
export const wageName = (b: Basis, name: string) => (b.wages[name]?.chg ? b.wages[name].name : name);

export function entryOf(b: Basis, n: BNode): Entry | undefined {
  return n.k === 'unit' ? b.units.find((x) => x.no === n.id) : n.k === 'calc' ? b.calcs.find((x) => x.no === n.id) : n.k === 'mach' ? b.machines?.find((x) => x.no === n.id) : n.k === 'mat' ? b.mats[n.id] : b.wages[n.id];
}
export const isChg = (b: Basis, n: BNode) => !!entryOf(b, n)?.chg;
/** 내역 줄의 근거 이름 ↔ 근거 */
export const refOf = (n: BNode) => (n.k === 'mach' ? MACH_REF : n.k === 'mat' ? MAT_REF : n.k === 'labor' ? WAGE_REF : '') + n.id;
export function nodeOf(b: Basis, ref?: string): BNode | undefined {
  if (!ref) return undefined;
  const n: BNode | undefined = ref.startsWith(MACH_REF) ? { k: 'mach', id: ref.slice(MACH_REF.length) } : ref.startsWith(MAT_REF) ? { k: 'mat', id: ref.slice(MAT_REF.length) } : ref.startsWith(WAGE_REF) ? { k: 'labor', id: ref.slice(WAGE_REF.length) }
    : b.units.some((x) => x.no === ref) ? { k: 'unit', id: ref } : b.calcs.some((x) => x.no === ref) ? { k: 'calc', id: ref } : undefined;
  return n && entryOf(b, n) ? n : undefined;
}
const same = (a: BNode, b: BNode) => a.k === b.k && a.id === b.id;
export const nkey = (n: BNode) => `${n.k}|${n.id}`;

type Map1 = (n: BNode) => string | undefined;
/** 근거 안에서 끌어 쓰는 다른 근거를 바꾼다 (바꿀 것이 없으면 그대로) */
function relink<T extends Entry>(b: Basis, n: BNode, x: T, f: Map1): T {
  const w = (name: string) => { const k = wageKey(b, name); return (k !== undefined && f({ k: 'labor', id: k })) || name; };
  if (n.k === 'unit') {
    const u = x as UnitDef;
    return { ...u, lines: u.lines.map((l) => {
      if (l.kind === 'labor') { const r = l.ref ?? l.name, to = w(r); return to === r ? l : { ...l, ref: to }; }
      const k = ({ mat: 'mat', unit: 'unit', calc: 'calc', machine: 'mach' } as Record<string, BKind>)[l.kind], to = k && l.ref ? f({ k, id: l.ref }) : undefined;
      return to ? { ...l, ref: to } : l;
    }) } as T;
  }
  if (n.k === 'calc') { const c = x as CalcDef; return { ...c, lines: c.lines?.map((l): CalcLine => (l.k === 'labor' ? { ...l, wage: w(l.wage) } : l.k === 'mat' ? { ...l, mat: f({ k: 'mat', id: l.mat }) ?? l.mat } : l.k === 'mach' ? { ...l, machine: f({ k: 'mach', id: l.machine }) ?? l.machine } : l)) } as T; }
  if (n.k === 'mach') { const m = x as MachineDef; return { ...m, operator: m.operator ? w(m.operator) : '' } as T; }
  return x;
}
/** 이 근거가 끌어 쓰는 근거 (나온 순서대로, 한 번씩) */
export function depsOf(b: Basis, n: BNode): BNode[] {
  const x = entryOf(b, n), out: BNode[] = []; if (!x) return out;
  const add = (m: BNode) => { if (entryOf(b, m) && !out.some((y) => same(y, m))) out.push(m); return undefined; };
  // 단가를 직접 쓴 줄은 근거를 끌어 쓰지 않는다
  relink(b, n, n.k === 'unit' ? { ...(x as UnitDef), lines: (x as UnitDef).lines.filter((l) => !l.p) } : x, add);
  if (n.k === 'calc') { const c = x as CalcDef; if (!c.lines?.length) { for (const l of c.laborLines ?? []) { const k = wageKey(b, l.wage); if (k !== undefined) add({ k: 'labor', id: k }); } for (const l of c.machineLines ?? []) add({ k: 'mach', id: l.machine }); } }
  return out;
}
/** 고른 근거와 그 안에서 쓰는 근거를 모두 (고른 것 먼저) */
export function closure(b: Basis, from: BNode[]): BNode[] {
  const out: BNode[] = [], seen = new Set<string>(), q = [...from];
  for (let i = 0; i < q.length; i++) { const n = q[i]; if (seen.has(nkey(n)) || !entryOf(b, n)) continue; seen.add(nkey(n)); out.push(n); q.push(...depsOf(b, n)); }
  return out;
}

/** 신규 근거 모두 */
export const chgNodes = (b: Basis): BNode[] => [
  ...b.units.filter((x) => x.chg).map((x): BNode => ({ k: 'unit', id: x.no })), ...b.calcs.filter((x) => x.chg).map((x): BNode => ({ k: 'calc', id: x.no })), ...(b.machines ?? []).filter((x) => x.chg).map((x): BNode => ({ k: 'mach', id: x.no })),
  ...Object.entries(b.mats).filter(([, x]) => x.chg).map(([id]): BNode => ({ k: 'mat', id })), ...Object.entries(b.wages).filter(([, x]) => x.chg).map(([id]): BNode => ({ k: 'labor', id })),
];

function put(b: Basis, n: BNode, x: Entry): Basis {
  const up = <T extends { no: string }>(l: T[], v: T) => (l.some((y) => y.no === v.no) ? l.map((y) => (y.no === v.no ? v : y)) : [...l, v]);
  if (n.k === 'unit') return { ...b, units: up(b.units, x as UnitDef) };
  if (n.k === 'calc') return { ...b, calcs: up(b.calcs, x as CalcDef) };
  if (n.k === 'mach') return { ...b, machines: up(b.machines ?? [], x as MachineDef) };
  if (n.k === 'mat') return { ...b, mats: { ...b.mats, [n.id]: x as Mat } };
  return { ...b, wages: { ...b.wages, [n.id]: x as Wage } };
}
/** 신규 근거만 고친다 (기존 근거는 건드리지 않는다) */
export function editNew<T extends Entry>(b: Basis, n: BNode, f: (x: T) => Partial<T>): Basis { const x = entryOf(b, n) as T | undefined; return x?.chg ? put(b, n, { ...x, ...f(x) }) : b; }
export function dropNew(b: Basis, n: BNode): Basis {
  if (!isChg(b, n)) return b;
  if (n.k === 'unit') return { ...b, units: b.units.filter((x) => x.no !== n.id) };
  if (n.k === 'calc') return { ...b, calcs: b.calcs.filter((x) => x.no !== n.id) };
  if (n.k === 'mach') return { ...b, machines: b.machines?.filter((x) => x.no !== n.id) };
  const rm = <T,>(o: Record<string, T>) => Object.fromEntries(Object.entries(o).filter(([k]) => k !== n.id));
  return n.k === 'mat' ? { ...b, mats: rm(b.mats) } : { ...b, wages: rm(b.wages) };
}
/** 빈 줄 — 품명 · 규격 · 수량 · 단위 · 노무비 · 재료비 · 경비를 모두 직접 쓴다 */
export const blankNew = (): ULine => ({ id: newId('u'), kind: 'fixed', name: '', spec: '', unit: '', qty: 1, col: 'e', p: { l: 0, m: 0, e: 0 } });
export interface Seed { name?: string; spec?: string; unit?: string }
/** 빈 근거를 새로 쓴다 */
export function addNew(b: Basis, k: BKind, d: Seed = {}): { b: Basis; n: BNode } {
  const id = keyFor(k), name = d.name ?? '', spec = d.spec ?? '', unit = d.unit ?? '';
  const x: Entry = k === 'unit' ? { no: id, name, spec, unit, lines: [blankNew()], chg: true } : k === 'calc' ? { no: id, name: [name, spec].filter(Boolean).join(' '), unit, l: 0, m: 0, e: 0, lines: [], own: true, chg: true }
    : k === 'mach' ? { no: id, name, spec, losses: [{ name: '', price: 0, coef: 0 }], fuel: Object.keys(b.fuel ?? {})[0] ?? '', fuelQty: 0, sundry: 0, operator: '', chg: true }
      : k === 'mat' ? { key: id, name, spec, unit, price: 0, chg: true } : { name, unit: '인', old: 0, cur: null, use: 'old', code: '', chg: true };
  return { b: put(b, { k, id }, x), n: { k, id } };
}
/** 기존 근거를 신규 근거로 베낀다. 금액은 그대로다 */
export function copyNew(b: Basis, n: BNode): { b: Basis; n: BNode } {
  const x = entryOf(b, n)!, id = keyFor(n.k); let y: Entry;
  if (n.k === 'unit') y = { ...(x as UnitDef), no: id, chg: true, note: undefined, from: undefined, lines: (x as UnitDef).lines.map((l) => ({ ...l, id: `${id}-${l.id}` })) };
  else if (n.k === 'calc') {
    // 산출 당시 값과의 차이로 계산하던 것을, 줄을 바꾸고 지워도 맞도록 줄의 합계로 바꾼다
    const c = x as CalcDef, p = calcPrice(b, c), then = { l: 0, m: 0, e: 0 };
    for (const l of c.lines ?? []) { if (l.k === 'labor') then.l += l.base; else if (l.k === 'mat') then.m += l.base; else if (l.k === 'mach' || l.k === 'pct') then[l.col] += l.base; }
    const rest = (k: 'l' | 'm' | 'e') => (!c.lines?.length ? p[k] : Math.floor(then[k]) === c[k] && then[k] ? 0 : Math.round((c[k] - then[k]) * 1e4) / 1e4);
    y = { no: id, name: c.name, unit: c.unit, l: rest('l'), m: rest('m'), e: rest('e'), own: true, chg: true, lines: (c.lines ?? []).map((l): CalcLine => (l.k === 'sub' ? { ...l, cols: {} } : 'base' in l ? { ...l, base: 0 } : l)) };
  } else if (n.k === 'mach') y = { ...(x as MachineDef), no: id, chg: true };
  else if (n.k === 'mat') y = { ...(x as Mat), key: id, chg: true };
  else { const w = x as Wage; y = { name: w.name, unit: w.unit, old: wageOf(w), cur: null, use: 'old', code: '', chg: true }; }
  return { b: put(b, { k: n.k, id }, y), n: { k: n.k, id } };
}
/**
 * 신규 항목이 쓰는 기존 근거를 신규로 베끼고, 신규 쪽에서 쓰던 자리를 베낀 것으로 바꾼다.
 * 그 근거를 품은 기존 호표 · 단산도 함께 베낀다 (기존 근거를 고치면 설계와 도급이 바뀌므로).
 */
export function forkNew(b0: Basis, added: Line[], n: BNode, /** 지난 변경의 신규 근거 — 기존처럼 건드리지 않는다 */ frozen: Set<string> = new Set()): { b: Basis; added: Line[]; n: BNode; more: BNode[] } {
  const roots = [...added.map((l) => (l.link ? nodeOf(b0, l.ref) : undefined)).filter((x): x is BNode => !!x), ...chgNodes(b0).filter((x) => !frozen.has(nkey(x)))], all = closure(b0, roots), set = [n];
  for (let grew = true; grew;) { grew = false; for (const p of all) if ((!isChg(b0, p) || frozen.has(nkey(p))) && !set.some((y) => same(y, p)) && depsOf(b0, p).some((d) => set.some((y) => same(y, d)))) { set.push(p); grew = true; } }
  const to = new Map<string, BNode>(); let b = b0;
  for (const x of set) { const r = copyNew(b, x); b = r.b; to.set(nkey(x), r.n); }
  const f: Map1 = (x) => to.get(nkey(x))?.id;
  for (const x of chgNodes(b)) if (!frozen.has(nkey(x))) b = put(b, x, relink(b, x, entryOf(b, x)!, f));
  return { b, added: added.map((l) => { const r = l.link ? nodeOf(b0, l.ref) : undefined, t = r && to.get(nkey(r)); return t ? { ...l, ref: refOf(t) } : l; }), n: to.get(nkey(n))!, more: set.slice(1) };
}
/** 이 신규 근거를 쓰는 곳 */
export const usedBy = (b: Basis, added: Line[], n: BNode): { lines: Line[]; nodes: BNode[] } => ({ lines: added.filter((l) => l.link && l.ref === refOf(n)), nodes: chgNodes(b).filter((x) => depsOf(b, x).some((d) => same(d, n))) });
/** 일위대가가 자기를 다시 부르게 되는지 */
export const loops = (b: Basis, into: BNode, n: BNode) => closure(b, [n]).some((x) => same(x, into));
