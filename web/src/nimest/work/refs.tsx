// 단가 근거 목록 — 신규로 쓴 것을 먼저, 그 다음 기존 근거
import { MACH_REF, MAT_REF, WAGE_REF, basisPrice, isChg, nkey, type BKind, type BNode } from '../engine';
import { oldNo, scopeOf } from '../book/scope';
import { frozenOf } from '../model/past';
import type { Model } from '../model/model';
import type { State } from '../store';
import { fmt } from './parts';

export type Pt = BKind | 'est';
export interface Item { ref: string; node: BNode; chg: boolean; no: string; n: string; s: string; u: string; p: { l: number; m: number; e: number } }

export function basisList(s: State, m: Model, t: BKind): Item[] {
  const b = s.basis, sc = scopeOf(s, m, true), fz = frozenOf(s), num = (x: string) => Number(x.replace(/\D/g, ''));
  const mk = (ref: string, id: string, no: string, n: string, sp: string, u: string): Item => { const node = { k: t, id }, was = fz.has(nkey(node)), chg = isChg(b, node) && !was; return { ref, node, chg, no: was ? oldNo(s, m, node) ?? no : chg ? sc.label(t, id) ?? '신규' : no, n: n || '(이름 없음)', s: sp, u, p: basisPrice(b, m.units, ref) ?? { l: 0, m: 0, e: 0 } }; };
  const l = t === 'unit' ? b.units.map((x) => mk(x.no, x.no, x.no, x.name, x.spec, x.unit)).sort((x, y) => num(x.no) - num(y.no)) : t === 'calc' ? b.calcs.map((x) => mk(x.no, x.no, x.no, x.name, '', x.unit))
    : t === 'mach' ? (b.machines ?? []).map((x) => mk(MACH_REF + x.no, x.no, x.no, x.name, x.spec ?? '', 'hr')) : t === 'mat' ? Object.entries(b.mats).map(([k, x]) => mk(MAT_REF + k, k, '재료비', x.name, x.spec, x.unit)) : Object.entries(b.wages).map(([k, x]) => mk(WAGE_REF + k, k, '노무비', x.name, '', x.unit));
  return [...l.filter((x) => x.chg), ...l.filter((x) => !x.chg)];
}
export function RefTable({ list, q, cur, onTake }: { list: Item[]; q: string; cur?: string; onTake: (x: Item) => void }) {
  const key = q.replace(/\s/g, '').toLowerCase(), show = list.filter((x) => !key || (x.no + x.n + x.s).replace(/\s/g, '').toLowerCase().includes(key));
  return <div className="pkl"><table className="sp" aria-label="단가 근거 목록" style={{ minWidth: 760 }}><colgroup>{[9, 29, 18, 6, 10, 10, 9, 9].map((w, i) => <col key={i} style={{ width: `${w}%` }} />)}</colgroup><thead><tr>{['번호', '품명', '규격', '단위', '합계', '노무비', '재료비', '경비'].map((h) => <th key={h} scope="col">{h}</th>)}</tr></thead>
    <tbody>{show.map((x) => <tr key={x.ref} className={['tk', x.chg ? 'nrow' : '', cur === x.ref ? 'on' : ''].filter(Boolean).join(' ')} onClick={() => onTake(x)}><td>{x.no}</td><td><button type="button" className="lk1">{x.n}</button></td><td title={x.s}>{x.s}</td><td className="cn">{x.u}</td>{[x.p.l + x.p.m + x.p.e, x.p.l, x.p.m, x.p.e].map((v, i) => <td key={i} className="rt">{fmt(v)}</td>)}</tr>)}</tbody></table>{!show.length && <p className="none">찾는 근거가 없습니다.</p>}</div>;
}
