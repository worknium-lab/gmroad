import { dom } from '../root';
// 신규 일위대가 · 단가산출 · 기계경비 · 재료비 · 노무비 — 기존 근거에서 가져오거나 새로 쓴다. 기존 근거는 여기서 바뀌지 않는다
import { josa } from '../names';
import { useMemo, useState, type ReactNode } from 'react';
import { addNew, blankLine, blankNew, copyNew, dropNew, editNew, entryOf, findWage, forkNew, isChg, loops, machinePrice, newId, nkey, refOf, usedBy, type BKind, type BNode, type Basis, type CalcDef, type CalcLine, type MachineDef, type Mat, type ULine, type Price, type UnitDef, type Wage } from '../engine';
import type { Book } from '../book';
import type { RowRef } from '../book/basis';
import { KIND, scopeOf } from '../book/scope';
import { frozenOf } from '../model/past';
import type { GCell, GRow } from '../grid';
import { useStore } from '../store';
import { focusOn } from './ChangeNae';
import { RefTable, basisList, type Item } from './refs';
import { UnitPick, guessLine, guessUnit } from './units';
import { Box, SpecTable, fmt, numIn } from './parts';

export const N_SHEET: Record<BKind, string> = { unit: 'n:unit', calc: 'n:calc', mach: 'n:mach', mat: 'n:mat', labor: 'n:wage' };
export const N_NAME: Record<BKind, string> = { unit: '일위대가', calc: '단가산출', mach: '기계경비', mat: '재료비', labor: '노무비' };
type Col = 'l' | 'm' | 'e';
const COL: [Col, string][] = [['l', '노무비'], ['m', '재료비'], ['e', '경비']];
const num = (t: string) => numIn(t) ?? 0;
const Sel = <T extends string>({ v, opts, label, on }: { v: T; opts: [T, string][]; label: string; on: (v: T) => void }) => <select className="nsel" aria-label={label} value={v} onChange={(e) => on(e.target.value as T)}>{opts.map(([k, t]) => <option key={k} value={k}>{t}</option>)}</select>;
/** 합계를 직접 쓰면 지금의 노무비 · 재료비 · 경비 비율로 나눈다. 모두 0이면 d 비목에 넣는다 */
export function splitSum(p: Price, t: number, d: Col): Price {
  const s = p.l + p.m + p.e; if (!s) return { l: 0, m: 0, e: 0, [d]: t };
  const big = COL.map(([c]) => c).reduce((a, c) => (p[c] > p[a] ? c : a)), o = { l: 0, m: 0, e: 0 };
  for (const [c] of COL) if (c !== big) o[c] = Math.floor((t * p[c]) / s + 1e-6);
  o[big] = Math.round((t - o.l - o.m - o.e) * 1e4) / 1e4; return o;
}
interface At { n: BNode; at: number }
const Head = ({ on, n, f, v, ph, cls = 'tx' }: { on: (n: BNode, f: 'name' | 'spec' | 'unit', t: string) => void; n: BNode; f: 'name' | 'spec' | 'unit'; v: string; ph: string; cls?: string }) => <Box text dk={f === 'name' ? `nb${n.id}` : undefined} label={ph} placeholder={ph} className={cls} value={v} onSave={(t) => on(n, f, t)} />;
/** 새로 넣은 줄이 보이게 표를 옮기고, 품명 칸이 있으면 바로 쓸 수 있게 한다 */
const seeLine = (k: string, focus = true) => setTimeout(() => { const e = dom().querySelector<HTMLElement>(`[data-k="${k}"]`); e?.closest('tr')?.scrollIntoView({ block: 'center' }); const pane = e?.closest('.pane'); if (pane) pane.scrollLeft = 0; if (focus && e instanceof HTMLInputElement) e.focus({ preventScroll: true }); }, 60);
const lineKey = (n: BNode, x: object, i: number) => (n.k === 'unit' ? `ln${(x as ULine).id}` : `cl${n.id}.${i}`);
const Del = ({ t, on, dk }: { t: string; on: () => void; dk?: string }) => <button type="button" data-k={dk} className="del old" aria-label={`${t} 삭제`} title="삭제" onClick={on} />;
const Add = ({ on, n, at }: At & { on: (p: At) => void }) => <button type="button" className="add" aria-label="이 줄 아래에 줄 넣기" title="이 줄 아래에 줄 넣기" onClick={() => on({ n, at })} />;

export function NewBasis({ book, k, onGo }: { book: Book; k: BKind; onGo: (n: BNode) => void }) {
  const { s, set, model: m, toast } = useStore(), b = s.basis, lock = s.changeConfirmed, sc = scopeOf(s, m, true), name = N_NAME[k], /* 지난 변경에서 확정한 신규 근거는 기존 근거처럼 잠근다 */ fz = useMemo(() => frozenOf(s), [s.past]); // eslint-disable-line react-hooks/exhaustive-deps
  const built = book.get(N_SHEET[k]), rows = (built.more?.rows ?? {}) as Record<number, RowRef>;
  const [copy, setCopy] = useState(false), [ins, setIns] = useState<At | null>(null), [gone, setGone] = useState<{ t: string; b: Basis } | null>(null);
  const upd = (fn: (x: Basis) => Basis) => { setGone(null); set((st) => ({ ...st, basis: fn(st.basis) })); };
  const ed = <T extends UnitDef | CalcDef | MachineDef | Mat | Wage>(n: BNode, f: (x: T) => Partial<T>) => upd((x) => editNew<T>(x, n, f));
  const lab = (n: BNode) => [sc.label(n.k, n.id), entryOf(b, n)?.name].filter(Boolean).join(' ');
  /** 품명 · 규격 · 단위: 이 근거를 쓰는 신규 항목에서 비어 있거나 같던 칸도 같이 채운다 */
  const head = (n: BNode, f: 'name' | 'spec' | 'unit', t: string) => { 
    const was = entryOf(b, n) as unknown as Record<string, unknown>, p: { name?: string; spec?: string; unit?: string } = { [f]: t.trim() };
    // 품명을 적으면 비어 있는 단위를 짐작해 넣는다
    if (f === 'name' && !was.unit) { const u = guessUnit(s, n.k, t); if (u) p.unit = u; }
    const ks = Object.keys(p) as ('name' | 'spec' | 'unit')[];
    setGone(null); set((st) => ({ ...st, basis: editNew<UnitDef>(st.basis, n, () => p), change: { ...st.change, added: st.change.added.map((l) => (l.link && l.ref === refOf(n) ? { ...l, ...Object.fromEntries(ks.filter((q) => !l[q] || l[q] === was[q]).map((q) => [q, p[q]])) } : l)) } }));
  };
  const fresh = () => { const r = addNew(b, k); upd(() => r.b); setIns(null); setCopy(false); seeLine(`nb${r.n.id}`); };
  const bring = (x: Item) => { const r = copyNew(b, x.node); upd(() => r.b); setCopy(false); toast(`${x.n}을(를) 신규 ${name}로 가져왔습니다. 고쳐도 기존 단가는 바뀌지 않습니다`); focusOn(`nb${r.n.id}`); };
  const fork = (n: BNode) => { const r = forkNew(b, s.change.added, n, fz); setGone(null); set((st) => ({ ...st, basis: r.b, change: { ...st.change, added: r.added } })); toast(r.more.length ? `이 근거를 쓰는 ${r.more.map((x) => entryOf(b, x)!.name).join(', ')}도 함께 신규로 옮겼습니다. 기존 단가는 그대로입니다` : '신규로 옮겼습니다. 고쳐도 기존 단가는 바뀌지 않습니다'); focusOn(`nb${r.n.id}`); };
  const drop = (n: BNode) => { const u = usedBy(b, s.change.added, n), w = [...u.lines.map((l) => `내역서의 ${l.name || '이름 없는 신규 항목'}`), ...u.nodes.map(lab)]; if (w.length) { toast(`${w.join(', ')}에서 쓰고 있어 지울 수 없습니다. 먼저 그쪽 단가를 바꾸세요`); return; } const was = b; upd((x) => dropNew(x, n)); setGone({ t: lab(n) || name, b: was }); if (ins?.n.id === n.id) setIns(null); };
  const cut = (t: string, fn: () => void) => { const was = b; fn(); setGone({ t, b: was }); setIns(null); };
  const N = (v: number, on: (x: number) => void, label: string, w?: number) => <Box col={label} label={label} style={w ? { width: w } : undefined} value={fmt(v, '0')} onSave={(t) => on(num(t))} />;

  const cell = (c: GCell, r: GRow): ReactNode | undefined => {
    const x = rows[r.R]; if (!x || lock) return undefined;
    const { n } = x, e = entryOf(b, n);
    if (!e?.chg || fz.has(nkey(n))) return undefined;
    return n.k === 'unit' ? unitCell(c, r, x, e as UnitDef) : n.k === 'calc' ? calcCell(c, x, e as CalcDef) : n.k === 'mach' ? machCell(c, x, e as MachineDef) : n.k === 'mat' ? matCell(c, n, e as Mat) : wageCell(c, n, e as Wage);
  };
  // 표 오른쪽의 버튼 칸 (화면에만)
  const tools = (r: GRow) => {
    const x = rows[r.R], e = x?.part === 'head' ? entryOf(b, x.n) : undefined; if (!e) return null;
    const { n } = x; if (!e.chg || fz.has(nkey(n))) return <span className="nbt"><button type="button" title="신규로 옮겨서 고칩니다. 기존 단가는 그대로입니다" onClick={() => fork(n)}>고쳐 쓰기</button></span>;
    const add: [string, () => void] | null = n.k === 'unit' || n.k === 'calc' ? [n.k === 'unit' ? '줄 넣기' : '산출 줄 넣기', () => (n.k === 'unit' ? blank({ n, at: (e as UnitDef).lines.length }) : openPick(n, (e as CalcDef).lines ?? []))] : n.k === 'mach' ? ['손료 추가', () => ed<MachineDef>(n, (y) => ({ losses: [...y.losses, { name: '', price: 0, coef: 0 }] }))] : null;
    return <span className="nbt">{add && <button type="button" onClick={add[1]}>{add[0]}</button>}{n.k === 'unit' && <button type="button" title="노임 · 재료비 · 기계경비 · 단가산출 · 일위대가에서 골라 넣습니다" onClick={() => openPick(n, (e as UnitDef).lines)}>고르기</button>}<button type="button" className="x" onClick={() => drop(n)}>지우기</button></span>;
  };

  function unitCell(c: GCell, r: GRow, { n, part }: RowRef, u: UnitDef) {
    if (part === 'head') {
      if (c.C === 1) return <Head on={head} n={n} f="name" v={u.name} ph="품명" />;
      if (c.C === 2) return <Head on={head} n={n} f="spec" v={u.spec} ph="규격" />; if (c.C === 3) return <Box col="수량" label="호표 수량" value={fmt(u.per ?? 1)} onSave={(t) => { const v = num(t); ed<UnitDef>(n, () => ({ per: v > 0 && v !== 1 ? v : undefined })); }} />; if (c.C === 4) return <UnitPick value={u.unit} onSave={(v) => head(n, 'unit', v)} />;
      return undefined;
    }
    const i = u.lines.findIndex((l) => l.id === part), l = u.lines[i]; if (!l) return undefined;
    const put = (p: Partial<ULine>) => ed<UnitDef>(n, (y) => ({ lines: y.lines.map((z) => (z.id === part ? { ...z, ...p } : z)) }));
    if (c.C === 0) return <><Del t={l.name || '빈 줄'} on={() => cut(l.name || '빈 줄', () => ed<UnitDef>(n, (y) => ({ lines: y.lines.filter((z) => z.id !== part) })))} /><Add on={blank} n={n} at={i + 1} /></>;
    if (c.C === 1) return <Box text dk={`ln${l.id}`} label="품명" className="tx" value={l.name} placeholder="품명" onSave={(v) => put({ name: v.trim(), ...(l.unit ? {} : { unit: guessLine(s, v) }) })} />;
    if (c.C === 2) return l.kind === 'pct' ? <Sel v={l.of ?? 'l'} label="기준" opts={[['l', '노무비의'], ['m', '재료비의'], ['e', '경비의'], ['t', '합계의']]} on={(v) => put({ of: v, spec: { l: '노무비의', m: '재료비의', e: '경비의', t: '합계의' }[v] })} /> : <Box text label="규격" placeholder="규격" className="tx" value={l.spec} onSave={(v) => put({ spec: v.trim() })} />;
    if (c.C === 3 && (l.kind !== 'fixed' || l.p)) return N(l.qty, (v) => put({ qty: v }), '수량');
    if (c.C === 4 && l.kind !== 'pct') return <UnitPick value={l.unit} onSave={(v) => put({ unit: v })} />;
    // 단가: 노무비 · 재료비 · 경비 · 합계 어디든 직접 쓸 수 있다
    const pc = ({ 7: 'l', 9: 'm', 11: 'e' } as Record<number, Col>)[c.C];
    if (l.kind !== 'pct' && (pc || c.C === 5)) {
      const at = (C: number) => Number(r.cells.find((y) => y.C === C)?.o.v) || 0, one = l.kind === 'fixed' && !l.p, cur: Price = l.p ?? (one ? { l: 0, m: 0, e: 0, [l.col ?? 'e']: l.amt ?? 0 } : { l: at(7), m: at(9), e: at(11) });
      const save = (p: Price) => put({ p, ...(one ? { qty: 1 } : {}) }), dflt: Col = l.kind === 'labor' ? 'l' : l.kind === 'mat' ? l.col ?? 'm' : 'e';
      return pc ? <Box col={pc} label={`${COL.find(([y]) => y === pc)![1]} 단가`} value={fmt(cur[pc])} onSave={(t) => save({ ...cur, [pc]: num(t) })} /> : <Box col="sum" label="합계 단가" value={fmt(cur.l + cur.m + cur.e)} onSave={(t) => save(splitSum(cur, num(t), dflt))} />;
    }
    if (c.C === 13 && l.p && l.ref) return <span className="nbt"><button type="button" title="직접 쓴 단가를 지우고 노임 · 재료비 등 근거의 단가로 되돌립니다" onClick={() => put({ p: undefined })}>근거 단가로</button></span>;
    if (c.C === 13 && l.kind === 'pct') return <Sel v={l.col ?? 'e'} label="넣을 비목" opts={COL.map(([q, t]) => [q, `${t}에`])} on={(v) => put({ col: v })} />;
    return undefined;
  }
  function calcCell(c: GCell, { n, part, i = 0 }: RowRef, q: CalcDef) {
    const ls = q.lines ?? [], l = ls[i];
    if (part === 'head') return c.C === 1 ? <span className="nbh"><Head on={head} n={n} f="name" v={q.name} ph="품명" /><span className="unw"><UnitPick value={q.unit} onSave={(v) => head(n, 'unit', v)} /></span><span>당</span></span> : undefined;
    if (part.startsWith('amt.')) { const z = part.slice(4) as Col; return c.C === { l: 3, m: 4, e: 5 }[z] ? N(q[z], (v) => ed<CalcDef>(n, () => ({ [z]: v })), '금액') : undefined; }
    if (!l) return undefined;
    const put = (p: object) => ed<CalcDef>(n, (y) => ({ lines: y.lines!.map((z, j) => (j === i ? ({ ...z, ...p } as CalcLine) : z)) }));
    if (c.C === 0) return <><Del t="이 줄" dk={`cl${n.id}.${i}`} on={() => cut('산출 줄', () => ed<CalcDef>(n, (y) => ({ lines: y.lines!.filter((_, j) => j !== i) })))} /><Add on={setIns} n={n} at={i + 1} /></>;
    if (c.C !== 1) return undefined;
    const P = (v: number, f: (x: number) => object, t: string) => N(v, (x) => put(f(x)), t, 62);
    const body = l.k === 'labor' ? <><span>{findWage(b, l.wage)?.name ?? l.wage} ×</span>{P(l.n, (v) => ({ n: v }), '인원')}<span>인 ÷</span>{P(l.div ?? 1, (v) => ({ div: v || 1 }), '기준수량')}</>
      : l.k === 'mat' ? <><span>{[l.name, l.spec].filter(Boolean).join(' ')}</span>{l.f.map((y, j) => <span key={j} className="nbx">× {P(y.v, (v) => ({ f: l.f.map((z, a) => (a === j ? { ...z, v } : z)) }), '수량')}{y.u}</span>)}</>
        : l.k === 'mach' ? <><span>{b.machines?.find((y) => y.no === l.machine)?.name} {COL.find(([y]) => y === l.col)![1]}</span>{l.ops.map((o, j) => { const op = (p: object) => put({ ops: l.ops.map((z, a) => (a === j ? { ...z, ...p } : z)) }); return <span key={j} className="nbx"><Sel v={o.op} label="셈" opts={[['×', '×'], ['÷', '÷']]} on={(v) => op({ op: v })} /><Sel v={o.v === 'Q' ? 'Q' : 'n'} label="곱하거나 나눌 값" opts={[['n', '수'], ['Q', '작업량 Q']]} on={(v) => op({ v: v === 'Q' ? 'Q' : 1 })} />{o.v !== 'Q' && N(o.v, (v) => op({ v }), '수', 62)}</span>; })}</>
          : l.k === 'q' ? <><span>Q = 3,600</span>{(['q', 'K', 'f', 'E', 'Cm'] as const).map((y) => <span key={y} className="nbx">{y === 'Cm' ? '÷' : '×'} {y} {N(l[y], (v) => put({ [y]: v }), y, 48)}</span>)}</>
            : l.k === 'pct' ? <><span>앞 노무비의</span>{P(l.pct, (v) => ({ pct: v }), '비율')}<span>%</span><Sel v={l.col} label="넣을 비목" opts={COL.map(([y, t]) => [y, `${t}에`])} on={(v) => put({ col: v })} /></>
              : l.k === 'sub' ? <Box text label="소계 이름" className="tx" value={l.label} onSave={(v) => put({ label: v })} /> : <Box text label="글" placeholder="산출 설명" className="tx" value={l.text} onSave={(v) => put({ text: v })} />;
    return <span className="nbf">{body}</span>;
  }
  function machCell(c: GCell, { n, part, i = 0 }: RowRef, d: MachineDef) {
    const set1 = (p: Partial<MachineDef>) => ed<MachineDef>(n, () => p);
    if (part === 'head') return c.C === 1 ? <Head on={head} n={n} f="name" v={d.name} ph="기계 이름" /> : c.C === 2 ? <Head on={head} n={n} f="spec" v={d.spec} ph="규격" /> : undefined;
    if (part === 'loss') { const x = d.losses[i], put = (p: Partial<typeof x>) => ed<MachineDef>(n, (y) => ({ losses: y.losses.map((z, j) => (j === i ? { ...z, ...p } : z)) }));
      return c.C === 0 && d.losses.length > 1 ? <Del t="손료" on={() => cut('손료', () => ed<MachineDef>(n, (y) => ({ losses: y.losses.filter((_, j) => j !== i) })))} /> : c.C === 3 ? N(x.price, (v) => put({ price: v }), '기계 가격') : c.C === 4 ? N(x.coef, (v) => put({ coef: v }), '손료계수') : undefined; }
    if (part === 'fuel') return c.C === 1 ? <Sel v={d.fuel} label="연료" opts={[...new Set([...Object.keys(b.fuel ?? {}), d.fuel].filter(Boolean))].map((x): [string, string] => [x, x]).concat([['', '연료 없음']])} on={(v) => set1({ fuel: v, fuelPrice: undefined })} /> : c.C === 3 ? N(d.fuelQty, (v) => set1({ fuelQty: v }), '연료량') : c.C === 4 ? <Box label="연료 단가" value={fmt(d.fuelPrice ?? b.fuel?.[d.fuel] ?? 0, '0')} onSave={(v) => set1({ fuelPrice: numIn(v) ?? undefined })} /> : undefined;
    if (part === 'sundry') return c.C === 3 ? N(d.sundry, (v) => set1({ sundry: v }), '잡품 비율') : undefined;
    return c.C === 1 ? <Sel v={d.operator} label="운전사" opts={[['', '운전사 없음'], ...(Object.entries(b.wages).map(([y, w]) => [w.chg ? y : w.name, `${w.name}${w.chg ? ' (신규)' : ''}`]) as [string, string][]), ...(d.operator && !findWage(b, d.operator) ? [[d.operator, d.operator] as [string, string]] : [])]} on={(v) => set1({ operator: v })} /> : undefined;
  }
  const matCell = (c: GCell, n: BNode, x: Mat) => (c.C === 0 ? <><Head on={head} n={n} f="name" v={x.name} ph="품명" /></> : c.C === 1 ? <Head on={head} n={n} f="spec" v={x.spec} ph="규격" /> : c.C === 2 ? <UnitPick value={x.unit} onSave={(v) => head(n, 'unit', v)} /> : c.C === 3 ? N(x.price, (v) => ed<Mat>(n, () => ({ price: v })), '단가') : <Box text label="단가 출처" placeholder="단가 출처" className="tx" value={x.note ?? ''} onSave={(v) => ed<Mat>(n, () => ({ note: v.trim() || undefined }))} />);
  const wageCell = (c: GCell, n: BNode, x: Wage) => (c.C === 0 ? <><Head on={head} n={n} f="name" v={x.name} ph="직종" /></> : c.C === 1 ? <Head on={head} n={n} f="unit" v={x.unit} ph="단위" cls="cc" /> : c.C === 2 ? N(x.old, (v) => ed<Wage>(n, () => ({ old: v })), '하루 노임') : <Box text label="단가 출처" placeholder="단가 출처" className="tx" value={x.code} onSave={(v) => ed<Wage>(n, () => ({ code: v.trim() }))} />);

  /** 빈 줄을 바로 넣는다 (고르기 창을 열지 않는다) */
  const blank = (p: At) => insert(p, [blankNew()], undefined, !!ins);
  /** 고르기 창 열기: 끝에 빈 줄이 있으면 거기부터, 없으면 첫 빈 줄에, 없으면 맨 끝에 */
  const openPick = (n: BNode, ls: object[]) => { const u = n.k === 'unit' ? (ls as ULine[]) : []; let f = u.length; while (f && blankLine(u[f - 1])) f--; if (f === u.length) f = u.findIndex(blankLine); const at = f < 0 ? ls.length : f + 1; setCopy(false); setIns({ n, at }); if (at) seeLine(lineKey(n, ls[at - 1], at - 1), false); };
  const insert = (p: At, items: object[], nb?: Basis, keep = true) => {
    // 넣을 자리에 있는 빈 줄 하나만 자리를 내준다. 다른 빈 줄은 그대로 둔다
    const ls = [...((entryOf(b, p.n) as { lines?: ULine[] }).lines ?? [])], bl = (i: number) => p.n.k === 'unit' && !blankLine(items[0] as ULine) && !!ls[i] && blankLine(ls[i]), i = bl(p.at - 1) ? p.at - 1 : p.at, cutN = bl(i) ? 1 : 0;
    ls.splice(i, cutN, ...(items as ULine[]));
    upd((x) => editNew<UnitDef>(nb ?? x, p.n, () => ({ lines: ls }))); if (keep) setIns({ n: p.n, at: i + items.length });
    const last = i + items.length - 1; seeLine(lineKey(p.n, ls[last], last), p.n.k === 'unit' && blankLine(ls[last]));
  };
  const idle = sc.idle.filter((x) => x.k === k && isChg(b, x)), free = sc.prices.filter((x) => x.kind === k && x.free), any = Object.keys(rows).length > 0;
  return <>
    <div className="edb fix">{lock ? <span>변경내역서가 확정되어 고칠 수 없습니다.</span> : <><button type="button" className="put" onClick={fresh}>새로 작성</button><button type="button" className="ob" aria-expanded={copy} onClick={() => { setCopy(!copy); setIns(null); }}>기존 {name}에서 가져오기</button><span>여기서 고쳐도 설계와 도급{fz.size ? ', 지난 변경' : ''}의 기존 단가는 바뀌지 않습니다.</span></>}</div>
    <div className="pane">
      {gone && !lock && <div className="undo-bar"><span>{josa(`${gone.t}을(를) 지웠습니다`)}</span><button type="button" className="ob" onClick={() => { const was = gone.b; upd(() => was); }}>되살리기</button></div>}
      {free.length > 0 && <div className="edb"><span>{free.map((x) => x.no).join(', ')}: 신규단가 총괄표에 들어갔습니다. 공사비에 넣으려면 내역서 탭의 신규 항목에서 단가로 고르세요.</span></div>}
      {idle.length > 0 && <div className="edb"><span>{idle.map((x) => sc.label(x.k, x.id)).join(', ')}: 아직 금액이 없어 신규단가 총괄표와 엑셀, PDF에는 나오지 않습니다.</span></div>}
      {any ? <div className="duo2 nb"><SpecTable spec={built.spec} label={`신규 ${name}`} cell={cell} extra={lock ? undefined : { head: '고치기', w: k === 'mat' || k === 'labor' ? 13 : k === 'unit' ? 32 : 24, cell: tools }} rowCls={(r) => (ins && rows[r.R]?.n.id === ins.n.id && rows[r.R].part === 'head' ? 'on' : '')} />{!lock && <div className="nbend"><button type="button" className="put" onClick={fresh}>{KIND[k][1](sc.nodes.filter((y) => y.k === k).length + 1)} 새로 작성</button></div>}</div> : <p className="none">신규 {name}{k === 'calc' ? '이' : '가'} 없습니다. 새로 작성하거나 기존 {name}에서 가져오세요. 내역서의 신규 항목에서 고른 근거도 여기에 모입니다.</p>}
    </div>
    {copy && !lock && <CopyPick k={k} onClose={() => setCopy(false)} onTake={bring} />}
    {ins && !lock && entryOf(b, ins.n) && <LinePick key={ins.n.id} p={ins} title={lab(ins.n)} onClose={() => setIns(null)} onPut={insert} onGo={onGo} />}
  </>;
}

const Find = ({ q, on }: { q: string; on: (t: string) => void }) => <input className="dt" style={{ textAlign: 'left', padding: '0 10px' }} aria-label="근거 찾기" placeholder="번호, 품명, 규격" value={q} onChange={(e) => on(e.target.value)} />;
function CopyPick({ k, onClose, onTake }: { k: BKind; onClose: () => void; onTake: (x: Item) => void }) {
  const { s, model: m } = useStore(), [q, setQ] = useState(''), list = useMemo(() => basisList(s, m, k), [s, m, k]);
  return <section className="pkp" aria-label={`${N_NAME[k]} 가져오기`}><div className="pkh"><h3>신규로 가져올 {N_NAME[k]}</h3><Find q={q} on={setQ} /><button type="button" className="ob" style={{ marginLeft: 'auto' }} onClick={onClose}>닫기</button><p>고르면 같은 내용이 신규로 하나 더 생깁니다. 그 내용을 고쳐 쓰세요.</p></div><RefTable list={list} q={q} onTake={onTake} /></section>;
}

type Tab = BKind | 'etc';
/** 일위대가 · 단가산출에 줄 넣기 */
function LinePick({ p, title, onClose, onPut, onGo }: { p: At; title: string; onClose: () => void; onPut: (p: At, items: object[], nb?: Basis) => void; onGo: (n: BNode) => void }) {
  const { s, model: m, toast } = useStore(), b = s.basis, isU = p.n.k === 'unit', tabs: Tab[] = isU ? ['labor', 'mat', 'mach', 'calc', 'unit', 'etc'] : ['labor', 'mat', 'mach', 'etc'];
  const [t, setT] = useState<Tab>('labor'), [q, setQ] = useState(''), [f, setF] = useState<Record<string, string> | null>(null);
  const list = useMemo(() => (t === 'etc' ? [] : basisList(s, m, t)).filter((x) => t !== 'unit' || !loops(s.basis, p.n, x.node)), [s, m, t, p.n]);
  const lines = (nb: Basis, n: BNode): object[] => {
    const e = entryOf(nb, n)! as { name: string; spec?: string; unit?: string; chg?: boolean }, ref = n.k === 'labor' ? (e.chg ? n.id : e.name) : n.id;
    if (isU) return [{ id: newId('u'), kind: n.k === 'mach' ? 'machine' : n.k, name: e.name, spec: e.spec ?? '', unit: n.k === 'mach' ? 'hr' : n.k === 'labor' ? '인' : e.unit ?? '', qty: 1, ref }];
    if (n.k === 'labor') return [{ k: 'labor', wage: ref, n: 1, div: 1, per: '', base: 0, ind: 1 }];
    if (n.k === 'mat') return [{ k: 'mat', mat: n.id, name: e.name, spec: e.spec ?? '', f: [{ v: 1, u: e.unit }, { v: 1 }], base: 0, ind: 1 }];
    const pr = machinePrice(nb, e as MachineDef).total, on = COL.filter(([c]) => pr[c]); // 시간당 노무비 · 재료비 · 경비를 한 줄씩
    return (on.length ? on : COL).map(([col]) => ({ k: 'mach', machine: n.id, col, ops: [{ op: '×', v: 1, u: 'hr' }], base: 0, ind: 1 }));
  };
  const make = (k: BKind) => {
    const r = addNew(b, k, { name: f?.name?.trim(), spec: f?.spec?.trim(), unit: k === 'mat' && f ? f.unit ?? guessUnit(s, 'mat', f.name ?? '') : undefined });
    if (k === 'mat' || k === 'labor') { const v = num(f?.price ?? ''), nt = f?.note?.trim(); onPut(p, lines(k === 'mat' ? (r.b = editNew<Mat>(r.b, r.n, () => ({ price: v, note: nt || undefined }))) : (r.b = editNew<Wage>(r.b, r.n, () => ({ old: v, code: nt ?? '' }))), r.n), r.b); setF(null); return; }
    onPut(p, lines(r.b, r.n), r.b); toast(`신규 ${N_NAME[k]}${k === 'calc' ? '을' : '를'} 만들어 이 줄에 이었습니다. 내용을 적으세요`); onGo(r.n);
  };
  const ETC: [string, object][] = isU ? [['비율 (%) 줄', { id: newId('u'), kind: 'pct', name: '공구손료', spec: '노무비의', unit: '%', qty: 3, of: 'l', col: 'm' }]]
    : [['설명 글', { k: 'text', text: '', ind: 0 }], ['작업량 Q', { k: 'q', q: 0.2, K: 1, f: 1, E: 0.8, Cm: 18, unit: '㎥/hr', base: 0, ind: 1 }], ['노무비의 %', { k: 'pct', pct: 3, col: 'm', base: 0, ind: 1 }], ['소계', { k: 'sub', label: '소 계', cols: {}, ind: 0 }]];
  const form = t === 'mat' || t === 'labor' ? ([['name', t === 'mat' ? '품명' : '직종'], ...(t === 'mat' ? [['spec', '규격'], ['unit', '단위']] : []), ['price', t === 'mat' ? '단가' : '하루 노임'], ['note', '단가 출처']] as [string, string][]) : [];
  return <section className="pkp" aria-label="줄 넣기"><div className="pkh"><h3>{title}에 줄 넣기</h3>
    <div role="group" aria-label="줄 종류" className="sgr">{tabs.map((x) => <button key={x} type="button" aria-pressed={t === x} className={'vt' + (t === x ? ' on' : '')} onClick={() => { setT(x); setF(null); }}>{x === 'etc' ? '그 밖의 줄' : N_NAME[x]}</button>)}</div>
    {isU && !f && <button type="button" className="ob" onClick={() => onPut(p, [blankNew()])}>직접 쓰는 줄 넣기</button>}
    {t !== 'etc' && !f && <><Find q={q} on={setQ} /><button type="button" className="put" onClick={() => (form.length ? setF({ name: q }) : make(t))}>신규 {N_NAME[t]} 새로 작성</button></>}
    <button type="button" className="ob" style={{ marginLeft: 'auto' }} onClick={onClose}>닫기</button></div>
    {t === 'etc' ? <div className="fxf" style={{ padding: '8px 16px 16px' }}>{ETC.map(([n, x]) => <button key={n} type="button" className="ob" onClick={() => onPut(p, [x])}>{n}</button>)}</div>
      : f ? <div className="fxf" style={{ padding: '8px 16px 16px' }}>{form.map(([x, n]) => <label key={x} className="nl">{n}{x === 'unit' ? <UnitPick cls="dt" value={f.unit ?? guessUnit(s, 'mat', f.name ?? '')} onSave={(v) => setF({ ...f, unit: v })} /> : <input className="dt" autoFocus={x === 'name'} style={{ textAlign: x === 'price' ? 'right' : 'left' }} inputMode={x === 'price' ? 'decimal' : 'text'} value={f[x] ?? ''} onChange={(e) => setF({ ...f, [x]: e.target.value })} />}</label>)}<button type="button" className="put" disabled={!f.name?.trim() || !num(f.price ?? '')} onClick={() => make(t)}>만들어 넣기</button><button type="button" className="ob" onClick={() => setF(null)}>목록으로</button></div>
        : <RefTable list={list} q={q} onTake={(x) => onPut(p, lines(b, x.node))} />}
  </section>;
}
