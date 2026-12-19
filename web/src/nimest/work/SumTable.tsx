// 내역서 총괄표 — 줄을 빼고 넣는다. 넣을 줄은 내역서 · 원가계산서 목록에서 고르거나 직접 적는다
import { josa } from '../names';
import { useState, type ReactNode } from 'react';
import { newId } from '../engine';
import type { Book } from '../book';
import { sumItems, sumSource, type SumItem } from '../book/sum';
import type { SumAdd, Work } from '../model/work';
import type { GCell, GRow } from '../grid';
import { cellOf } from '../xlsx';
import { useStore } from '../store';
import { Ed, focusOn } from './EditNae';
import { SpecTable, numIn, useSeePick, won0 } from './parts';

type Info = Record<number, { key: string; own: boolean; first: boolean }>;
export function SumTable({ book, k }: { book: Book; k: string }) {
  const { setWork, model: m } = useStore(), sum = m.w.sum, built = book.get(`sum:${k}`), rows = (built.more?.rows ?? {}) as Info, two = k === 'change', three = k === 'dir' || /^d?cmp/.test(k);
  const items = sumItems(book, k), [pick, setPick] = useState<string | null>(null), [undo, setUndo] = useState<{ t: string; s: Work['sum'] } | null>(null);
  useSeePick(pick);
  const put = (fn: (x: Work['sum']) => Work['sum'], t?: string) => { setUndo(t ? { t, s: sum } : null); setWork((w) => ({ sum: fn(w.sum) })); };
  const edit = (id: string, p: Partial<SumAdd>) => put((x) => ({ ...x, add: x.add.map((a) => (a.id === id ? { ...a, ...p } : a)) }));
  const del = (it: SumItem) => {
    // 지운 줄 아래에 붙여 넣은 줄은 바로 위 줄로 옮겨 붙인다
    const i = items.findIndex((x) => x.key === it.key), up = items[i - 1]?.key ?? '';
    put((x) => ({ off: it.add && !it.add.ref ? x.off : [...new Set([...x.off, it.key])], add: x.add.filter((a) => a.id !== it.add?.id).map((a) => (it.add && a.at === it.key ? { ...a, at: up } : a)) }), `${it.name || '이름 없는 줄'}을(를) 총괄표에서 뺐습니다`);
    if (pick === it.key) setPick(up);
  };
  /** at 줄 바로 아래에 넣는다. 목록에서 이어 고르면 차례대로 내려간다 */
  const add = (at: string, a: Omit<SumAdd, 'id' | 'at'>) => {
    const id = newId('t'), key = a.ref ?? `x:${id}`;
    put((x) => ({ ...x, add: [...x.add.filter((y) => !a.ref || y.ref !== a.ref).map((y) => (y.at === at ? { ...y, at: key } : y)), { ...a, id, at }] }));
    if (a.ref) setPick(key); else { setPick(null); focusOn(key); }
  };
  const cell = (c: GCell, r: GRow): ReactNode | undefined => {
    const i = rows[r.R], x = i?.first ? items.find((y) => y.key === i.key) : undefined;
    if (!x) return undefined;
    const a = i.own ? x.add! : undefined, nm = x.name || '새 줄';
    const ed = (f: keyof SumAdd, label: string, num?: boolean) => <Ed key={`${a!.id}.${f}`} show={c.text.trim()} raw={String(a![f] ?? '')} num={num} col={c.C} label={`${nm} ${label}`} hint={f === 'name' ? '줄 이름' : ''} k={f === 'name' ? x.key : undefined} onSave={(v) => edit(a!.id, { [f]: num ? numIn(v) ?? undefined : f === 'name' ? v || '새 줄' : v })} />;
    if (c.C === 0) return <>{a ? ed('name', '이름') : c.text}<button type="button" tabIndex={-1} className="del old" aria-label={`${nm} 빼기`} title="총괄표에서 빼기" onClick={() => del(x)} /><button type="button" tabIndex={-1} className="add" aria-label={`${nm} 아래에 줄 넣기`} title="이 줄 아래에 넣기" onClick={() => setPick(x.key)} /></>;
    if (!a) return undefined;
    if (three) return c.C === 1 ? ed('t', '금액', true) : undefined;
    const f = ([, ['spec', '규격'], ['qty', '수량', true], ['unit', '단위'], a.l || a.m || a.e ? undefined : ['t', '합계', true], ['l', '노무비', true], ['m', '재료비', true], ['e', '경비', true], two ? undefined : ['note', '비고']] as ([keyof SumAdd, string, boolean?] | undefined)[])[c.C];
    return f && ed(...f);
  };
  const changed = sum.off.length + sum.add.length > 0, at = pick !== null && (pick === '' || items.some((x) => x.key === pick)) ? pick : items[items.length - 1]?.key ?? '';
  return <>
    <div className="pane"><div className="edb"><span>줄에 마우스를 올리면 +로 줄을 넣고 ×로 뺍니다. 빼도 공사 금액은 바뀌지 않고, 모든 내역서의 총괄표에 같이 적용됩니다.</span><button type="button" className="ob" onClick={() => setPick(items[items.length - 1]?.key ?? '')}>줄 추가</button>{changed && <button type="button" className="ob" onClick={() => put(() => ({ off: [], add: [] }), '총괄표를 처음 구성으로 되돌렸습니다')}>처음 구성으로</button>}</div>
      <div className={two ? 'duo2' : ''}><SpecTable spec={built.spec} label="내역서 총괄표" cell={cell} rowCls={(r) => [two ? (rows[r.R]?.first ? 'u' : 'w') : '', pick !== null && rows[r.R]?.key === at ? 'on' : ''].filter(Boolean).join(' ')} /></div>
      {undo && <div className="undo-bar fl" role="status"><span>{josa(undo.t)}</span><button type="button" className="ob" onClick={() => { const s = undo.s; setUndo(null); setWork(() => ({ sum: s })); }}>되돌리기</button></div>}</div>
    {pick !== null && <SumPick book={book} k={k} items={items} at={at} onAdd={(a) => add(at, a)} onClose={() => setPick(null)} />}
  </>;
}

function SumPick({ book, k, items, at, onAdd, onClose }: { book: Book; k: string; items: SumItem[]; at: string; onAdd: (a: Omit<SumAdd, 'id' | 'at'>) => void; onClose: () => void }) {
  const [t, setT] = useState<'line' | 'cost'>('line'), [q, setQ] = useState(''), src = sumSource(book, k), has = new Set(items.map((x) => x.key)), key = q.replace(/\s/g, '').toLowerCase();
  const list = (t === 'line' ? src.lines : src.costs).filter((x) => !key || (x.name + (x.line?.line.spec ?? '')).replace(/\s/g, '').toLowerCase().includes(key));
  const amt = (x: SumItem) => x.line ? x.line.amount.t : x.cost ? Number(cellOf(valueAt(book, `cost:${k}`, `a.${x.cost.key}`)).v ?? x.cost.amount) || 0 : null;
  return <section className="pkp" aria-label="총괄표에 넣을 줄"><div className="pkh"><h3>총괄표에 줄 넣기</h3>
    <div role="group" aria-label="가져올 곳" className="sgr">{([['line', '내역서'], ['cost', '원가계산서']] as const).map(([v, n]) => <button key={v} type="button" aria-pressed={t === v} className={'vt' + (t === v ? ' on' : '')} onClick={() => setT(v)}>{n}</button>)}</div>
    <input className="dt" style={{ textAlign: 'left', padding: '0 10px' }} aria-label="줄 찾기" placeholder="품명, 규격" value={q} onChange={(e) => setQ(e.target.value)} />
    <button type="button" className="ob" onClick={() => onAdd({ name: '새 줄' })}>빈 줄 넣고 직접 쓰기</button><button type="button" className="ob" style={{ marginLeft: 'auto' }} onClick={onClose}>닫기</button>
    <p>{items.find((x) => x.key === at)?.name || '맨 위'} 아래에 넣습니다. 이어서 고르면 차례대로 들어갑니다</p></div>
    <div className="pkl"><table className="sp" aria-label="넣을 수 있는 줄" style={{ minWidth: 640 }}><colgroup>{[46, 22, 8, 16, 8].map((w, i) => <col key={i} style={{ width: `${w}%` }} />)}</colgroup><thead><tr>{[t === 'line' ? '공종, 항목' : '비목', '규격', '단위', '금액', ''].map((h, i) => <th key={i} scope="col">{h}</th>)}</tr></thead>
      <tbody>{list.map((x) => { const on = has.has(x.key), v = amt(x); return <tr key={x.key} className={on ? 'has' : 'tk'} onClick={on ? undefined : () => onAdd({ ref: x.key })}><td style={{ paddingLeft: 8 + x.depth * 14, fontWeight: x.line?.line.children || x.cost?.total || x.total ? 600 : undefined }}>{on ? x.name : <button type="button" className="lk1">{x.name || '(이름 없음)'}</button>}</td><td title={x.line?.line.spec}>{x.line?.line.spec}</td><td className="cn">{x.line?.line.unit}</td><td className="rt">{v === null ? '' : won0(v)}</td><td className="cn">{on ? '있음' : '넣기'}</td></tr>; })}</tbody></table>{!list.length && <p className="none">찾는 줄이 없습니다.</p>}</div></section>;
}
const valueAt = (b: Book, sid: string, key: string) => { const a = /^([A-Z])(\d+)$/.exec(b.get(sid).at[key] ?? ''); return a ? b.get(sid).spec.rows[Number(a[2]) - 1]?.[a[1].charCodeAt(0) - 65] ?? '' : ''; };
