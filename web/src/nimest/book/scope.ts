// 신규 항목이 쓰는 단가 근거 모음 — 신규단가 총괄표와 신규 일위대가 · 단가산출 · 기계경비 · 재료비 · 노무비 시트가 같이 쓴다
import { frozenOf, pastOf, viewAt } from '../model/past';
import { basisPrice, chgNodes, closure, depsOf, entryOf, flatten, nkey, nodeOf, refOf, type BKind, type BNode, type Basis, type Line } from '../engine';
import type { Model } from '../model/model';
import type { State } from '../store';

export type Kind = BKind | 'est';
/** 종류 → [묶음 이름, 번호] */
export const KIND: Record<Kind, [string, (n: number) => string]> = {
  unit: ['신규 일위대가', (n) => `신규${n}호표`], calc: ['신규 단가산출', (n) => `신규단산${n}`], mach: ['신규 기계경비', (n) => `신규기계${n}`],
  mat: ['신규 재료비', (n) => `신규재료${n}`], labor: ['신규 노무비', (n) => `신규노무${n}`], est: ['신규 견적단가', (n) => `신규견적${n}`],
};
export interface NewPrice { kind: Kind; no: string; node?: BNode; chg?: boolean; name: string; spec: string; unit: string; line: Line; /** 값은 다 썼지만 아직 내역서의 신규 항목에서 고르지 않은 단가 */ free?: boolean; /** 낙찰률을 곱하는 항목 · 곱하지 않는 항목 */ on: string[]; off: string[] }
export interface Scope { B: Basis; prices: NewPrice[]; label: (k: BKind, id: string) => string | undefined; byLine: Map<string, string>; nodes: BNode[]; /** 편집 화면에만 있는, 아직 값이 없는 근거 */ idle: BNode[] }

const memo = new WeakMap<Model, { a?: Scope; b?: Scope }>();
/** draft: 아직 내역서에서 쓰지 않는 신규 근거까지 (편집 화면) */
export function scopeOf(s: State, m: Model, draft = false): Scope {
  const c = memo.get(m) ?? {}; memo.set(m, c);
  return (c[draft ? 'a' : 'b'] ??= build(s, m, draft));
}
function build(s: State, m: Model, draft: boolean): Scope {
  const b = s.basis, items = new Map<string, NewPrice>();
  // 관급자재와 폐기물 안에 넣은 항목은 낙찰률을 곱하지 않는다
  const own = new Set(m.prev.sheet.sections.filter((x) => x.section === 'supplied' || x.section === 'waste').flatMap((x) => flatten(x.lines).map((r) => r.line.id)));
  for (const l of m.co.added) {
    const node = l.link ? nodeOf(b, l.ref) : undefined;
    // 단가가 없는 항목은 뺀다 (새로 쓰는 중인 근거는 편집 화면에서만)
    if (!(l.lu || l.mu || l.eu) && !(draft && node)) continue;
    const q = l.link ? b.quotes?.find((x) => x.no === l.ref) : undefined, d = (node ? entryOf(b, node) : q ?? l) as { name: string; spec?: string; unit?: string; chg?: boolean };
    const key = node || q ? `${l.ref}${l.asExpense ? '/e' : ''}` : `new:${l.id}`;
    const x = items.get(key) ?? { kind: node?.k ?? 'est', no: '', node, chg: d.chg, name: d.name, spec: d.spec ?? '', unit: node?.k === 'mach' ? 'hr' : d.unit || l.unit, line: l, on: [], off: [] };
    (l.noRate || own.has(s.change.at?.[l.id] ?? '') ? x.off : x.on).push(l.id);
    items.set(key, x);
  }
  // 새로 쓴 단가는 내역서에서 고르기 전에도 모은다. 다른 신규 단가 안에서만 쓰는 것과 값이 없는 것은 뺀다
  const old = frozenOf(s), only = s.change.news && new Set(s.change.news), mine = chgNodes(b).filter((n) => !old.has(nkey(n)) && (!only || only.has(nkey(n)))), id = (n: BNode) => `${n.k}|${n.id}`, inner = new Set([...closure(b, [...items.values()].flatMap((x) => (x.node ? [x.node] : []))), ...mine.flatMap((n) => depsOf(b, n))].map(id));
  for (const node of mine) {
    const ref = refOf(node), p = inner.has(id(node)) ? undefined : basisPrice(b, m.units, ref); if (!p || !(p.l || p.m || p.e)) continue;
    const d = entryOf(b, node) as { name: string; spec?: string; unit?: string }, line = { id: `free:${ref}`, name: d.name, spec: d.spec ?? '', unit: d.unit ?? '', qty: 0, lu: p.l, mu: p.m, eu: p.e, ref, link: true } as Line;
    items.set(`free:${ref}`, { kind: node.k, no: '', node, chg: true, name: line.name, spec: line.spec, unit: node.k === 'mach' ? 'hr' : line.unit, line, free: true, on: [line.id], off: [] });
  }
  const list = [...items.values()], prices = (Object.keys(KIND) as Kind[]).flatMap((k) => list.filter((x) => x.kind === k));
  const used = closure(b, prices.flatMap((x) => (x.node ? [x.node] : []))), all = draft ? closure(b, [...used, ...mine]) : used, idle = all.slice(used.length);
  const ids = (k: BKind) => all.filter((x) => x.k === k).map((x) => x.id), lab = new Map<string, string>();
  for (const k of ['unit', 'calc', 'mach', 'mat', 'labor'] as BKind[]) ids(k).forEach((id, i) => lab.set(`${k}|${id}`, KIND[k][1](i + 1)));
  const label = (k: BKind, id: string) => lab.get(`${k}|${id}`);
  let e = 0; for (const x of prices) x.no = x.node ? label(x.node.k, x.node.id)! : KIND.est[1](++e);
  const of = <T,>(k: BKind) => ids(k).map((id) => entryOf(b, { k, id }) as T), machines = of<NonNullable<Basis['machines']>[number]>('mach');
  const B: Basis = { ...b, units: of('unit'), calcs: of('calc'), machines, mats: Object.fromEntries(ids('mat').map((id) => [id, b.mats[id]])), wages: Object.fromEntries(ids('labor').map((id) => [id, b.wages[id]])),
    fuel: Object.fromEntries(Object.entries(b.fuel ?? {}).filter(([k]) => machines.some((x) => x.fuel === k && x.fuelPrice === undefined))) };
  const byLine = new Map(prices.flatMap((x) => (x.node && !x.free ? [...x.on, ...x.off].map((id) => [id, x.no] as const) : [])));
  return { B, prices, label, byLine, nodes: all, idle };
}
/** 내역 줄의 신규 번호. 지난 변경의 신규 항목은 "1회 신규1호표" */
export function newNo(s: State, m: Model, id: string, draft = false): string | undefined {
  const now = scopeOf(s, m, draft).byLine.get(id); if (now) return now;
  for (let i = 0; i < pastOf(s).length; i++) { const v = viewAt(s, m, i), no = scopeOf(v.s, v.m).byLine.get(id); if (no) return `${i + 1}회 ${no}`; }
  return undefined;
}
/** 지난 변경에서 쓴 근거의 번호 */
export function oldNo(s: State, m: Model, n: BNode): string | undefined {
  for (let i = 0; i < pastOf(s).length; i++) if (pastOf(s)[i].co.news?.includes(nkey(n))) { const v = viewAt(s, m, i); return `${i + 1}회 ${scopeOf(v.s, v.m).label(n.k, n.id) ?? '신규'}`; }
  return undefined;
}
/** 목록에 보일 이름 (신규 번호가 없으면 원래 번호) */
export const shortRef = (n: BNode) => (n.k === 'mat' ? '재료비' : n.k === 'labor' ? '노무비' : n.k === 'mach' ? `기계경비 ${n.id}` : n.id);
export { refOf };
/** 이 변경내역서에 들어갈 신규 시트 */
export function newSheets(s: State, m: Model): string[] {
  const c = scopeOf(s, m), has = (k: BKind) => c.nodes.some((x) => x.k === k);
  return c.prices.length ? ['newsum', ...(['unit', 'calc', 'mach', 'mat', 'labor'] as BKind[]).filter(has).map((k) => `n:${k === 'labor' ? 'wage' : k}`)] : [];
}
