import { dom } from '../root';
// 설계 · 도급내역서 표 — 칸을 눌러 바로 고친다. 도급은 비고 다음 칸(화면에만 보임)에서 낙찰률을 곱할지 고른다
import { josa } from '../names';
import { useMemo, useRef, useState, type ReactNode } from 'react';
import { Link } from '../router';
import { flatten, insertAfter, insertBeside, mapSheet, newId, removeLine, type Line, type Sheet } from '../engine';
import type { Book } from '../book';
import { refText } from '../book/basis';
import { rowsOf } from '../book/nae';
import type { GCell, GRow } from '../grid';
import { useStore } from '../store';
import { Picker } from './ChangeNae';
import { SpecTable, numIn, signed, useSeePick, won0 } from './parts';

const PRICE: Record<number, ['lu' | 'mu' | 'eu', string]> = { 6: ['lu', '노무비 단가'], 8: ['mu', '재료비 단가'], 10: ['eu', '경비 단가'] };
export const focusOn = (k: string) => setTimeout(() => dom().querySelector<HTMLElement>(`[data-k="${k}"]`)?.focus(), 60);

/** 누르거나 Tab으로 들어가면 입력칸이 되는 칸. Enter · 화살표는 같은 열의 다음 칸으로 */
export function Ed({ show, raw, num, col, label, hint = '', k, onSave }: { show: string; raw: string; num?: boolean; col: number; label: string; hint?: string; k?: string; onSave: (v: string) => void }) {
  const [on, setOn] = useState(false), esc = useRef(false);
  if (!on) return <span role="button" tabIndex={0} className={'ce' + (show ? '' : ' no')} data-col={col} data-k={k} aria-label={`${label} 고치기, ${show || '비어 있음'}`} onFocus={() => { esc.current = false; setOn(true); }} onClick={() => setOn(true)}>{show || hint}</span>;
  return <input autoFocus defaultValue={raw} data-col={col} aria-label={label} placeholder={hint} autoComplete="off" inputMode={num ? 'decimal' : 'text'} className={num ? '' : col === 3 ? 'cc' : 'tx'} onFocus={(e) => e.target.select()}
    onBlur={(e) => { const v = e.target.value.trim(); setOn(false); if (!esc.current && v !== raw.trim()) onSave(v); }}
    onKeyDown={(e) => {
      if (e.nativeEvent.isComposing) return;
      if (e.key === 'Escape') { esc.current = true; setOn(false); return; }
      if (!['Enter', 'ArrowDown', 'ArrowUp'].includes(e.key)) return;
      e.preventDefault();
      const t = e.currentTarget, all = [...t.closest('table')!.querySelectorAll<HTMLElement>(`[data-col="${col}"]`)], n = all[all.indexOf(t) + (e.key === 'ArrowUp' ? -1 : 1)];
      if (n) n.focus(); else t.blur();
    }} />;
}

/** 계약 도급액이 정해진 공사에서 고친 금액이 이윤으로 들어갈 때 */
export function ContractWarn() {
  const { model: m } = useStore();
  return m.w.contractJ && Math.abs(m.start.cost.adj) >= 100_000 ? <p className="warn">계약 도급액 {won0(m.w.contractJ)}원에 맞추느라 이윤에서 {signed(m.start.cost.adj)}원을 정리하고 있습니다. 계약 금액이 바뀌었으면 도급내역서의 '설계에서 도급으로'에서 고치세요.</p> : null;
}

export function EditNae({ book, doc }: { book: Book; doc: 'design' | 'start' }) {
  const { s, set, model: m } = useStore(), built = book.get(`nae:${doc}`), rows = rowsOf(built), past = s.past?.length ?? 0, lock = s.changeConfirmed || past > 0, isStart = doc === 'start';
  const [undo, setUndo] = useState<{ t: string; d: Sheet } | null>(null), [pick, setPick] = useState<string | null>(null), last = useRef<string | null>(null);
  useSeePick(pick);
  /** 줄 id → 지금 보이는 값(근거 단가가 들어간 줄)과 낙찰률을 고를 수 있는 아래 항목 */
  const map = useMemo(() => {
    const out = new Map<string, { line: Line; up: string[]; ids: string[]; on: number; fixed: boolean }>(), now = new Map(m.start.sheet.sections.flatMap((x) => flatten(x.lines)).map((r) => [r.line.id, r.line]));
    for (const x of m.design.sheet.sections) {
      const flat = flatten(x.lines), fixed = x.section === 'supplied' || x.section === 'waste';
      for (const f of flat) {
        const own = f.line.children ? flat.filter((y) => !y.line.children && y.ancestors.includes(f.line.id)) : [f], can = fixed ? [] : own.filter((y) => !y.line.startUnit && !y.line.startPct);
        out.set(f.line.id, { line: (isStart ? now.get(f.line.id) : undefined) ?? f.line, up: f.ancestors, ids: can.map((y) => y.line.id), on: can.filter((y) => !y.line.noRate).length, fixed });
      }
    }
    return out;
  }, [m, isStart]);

  /** 설계내역서를 고친다. t 를 주면 되돌릴 수 있게 남긴다 */
  const put = (fn: (d: Sheet) => Sheet, t?: string) => { setUndo(t && !lock ? { t, d: s.design } : null); set((st) => ({ ...st, design: fn(st.design) })); };
  const edit = (id: string, p: Partial<Line>, t?: string) => put((d) => mapSheet(d, (l) => (l.id === id ? { ...l, ...p } : l)), t);
  const price = (l: Line, k: 'lu' | 'mu' | 'eu', t: string) => {
    const v = numIn(t) ?? 0, now = { lu: l.lu, mu: l.mu, eu: l.eu, [k]: v };
    if (v === l[k]) return;
    if (isStart) edit(l.id, { startUnit: now });
    else if (l.link) edit(l.id, { ...now, link: false, ref: undefined }, `${l.name.trim()}: ${refText(l.ref)} 연결을 풀고 직접 넣은 단가로 바꿨습니다`);
    else edit(l.id, now);
  };
  // 비고에는 근거 이름이 앞에 붙는다. 근거에 연결된 줄은 뒤의 글만, 아니면 근거 이름까지 고친다
  const memoOf = (l: Line) => (l.link ? l.note ?? '' : [refText(l.ref), l.note].filter(Boolean).join(', '));
  const memo = (l: Line, v: string) => { const r = l.link ? '' : refText(l.ref); edit(l.id, r && (v === r || v.startsWith(`${r}, `)) ? { note: v.slice(r.length + 2) || undefined } : { note: v || undefined, ...(l.link ? {} : { ref: undefined }) }); };
  const blank = { spec: '', unit: '', qty: 0, lu: 0, mu: 0, eu: 0 };
  const add = (after: string) => { const id = newId('n'); put((d) => insertAfter(d, after, [{ id, level: 0, mark: '', name: '', ...blank }])); focusOn(id); };
  const addGroup = () => {
    const id = newId('g'), x = last.current ? map.get(last.current) : undefined, g: Line = { id, level: 2, mark: '○', name: '새 공종', ...blank, children: [] };
    // 마지막에 누른 줄이 든 공종 바로 다음. 없으면 공사 내역의 맨 끝
    const own = x && (x.line.children ? x.line.id : x.up[x.up.length - 1]), at = own && map.get(own)?.up.length ? own : undefined;
    put((d) => { const root = d.sections.find((y) => y.section === 'main')?.lines[0], end = root?.children?.[root.children.length - 1]; return at ? insertBeside(d, at, [g]) : end ? insertBeside(d, end.id, [g]) : root ? insertAfter(d, root.id, [g]) : d; });
    focusOn(id);
  };
  const del = (l: Line) => { if (pick === l.id) setPick(null); const n = l.children ? flatten(l.children).filter((r) => !r.line.children).length : 0; put((d) => removeLine(d, l.id), `${l.name.trim() || '이름 없는 줄'}${n ? `과 그 아래 항목 ${n}개` : ''}을(를) 지웠습니다`); };
  const rate = (ids: string[], on: boolean) => { const k = new Set(ids); put((d) => mapSheet(d, (l) => { if (!k.has(l.id)) return l; const { noRate: _, ...o } = l; return on ? o : { ...o, noRate: true }; })); };

  const cell = (c: GCell, r: GRow): ReactNode | undefined => {
    const i = rows[r.R], x = i && map.get(i.id);
    if (lock || !x) return undefined;
    const l = x.line, nm = l.name.trim() || '새 항목', ed = (o: Partial<Parameters<typeof Ed>[0]> & { raw: string; label: string; onSave: (v: string) => void }) => <Ed key={`${l.id}.${c.C}`} show={c.text.trim()} col={c.C} {...o} label={`${nm} ${o.label}`} />;
    if (c.C === 0) return <>{ed({ raw: l.name.trim(), label: '공종', hint: '품명', k: l.id, onSave: (v) => edit(l.id, { name: v }) })}
      {!isStart && <>{(x.up.length > 0 || !l.children) && <button type="button" tabIndex={-1} className="del old" aria-label={`${nm} 삭제`} title={l.children ? '공종과 그 아래 항목 삭제' : '줄 삭제'} onClick={() => del(l)} />}
        <button type="button" tabIndex={-1} className="add" aria-label={`${nm} 아래에 항목 넣기`} title="이 줄 아래에 항목 넣기" onClick={() => add(l.id)} /></>}</>;
    if (c.C === 1) return ed({ raw: l.spec, label: '규격', onSave: (v) => edit(l.id, { spec: v }) });
    if (c.C === 3) return ed({ raw: l.unit, label: '단위', onSave: (v) => edit(l.id, { unit: v }) });
    if (i.group) return undefined;
    if (c.C === 12) return ed({ raw: memoOf(l), label: '비고', onSave: (v) => memo(l, v) });
    const auto = isStart ? !!l.startPct : !!l.pct;
    if (auto) return undefined;
    if (c.C === 2 && !l.pct) return ed({ raw: String(l.qty), num: true, label: '수량', hint: '수량', onSave: (v) => edit(l.id, { qty: numIn(v) ?? 0 }) });
    if (c.C === 4 && !isStart) return <button type="button" tabIndex={-1} className="pb pbq" title="근거에서 단가 가져오기" onClick={() => setPick(l.id)}>{l.lu || l.mu || l.eu ? c.text : '단가 고르기'}</button>;
    const p = PRICE[c.C];
    return p && ed({ raw: String(l[p[0]]), num: true, label: p[1], onSave: (v) => price(l, p[0], v) });
  };

  const rateCell = (r: GRow) => {
    const i = rows[r.R], x = i && map.get(i.id);
    if (!x) return null;
    const nm = x.line.name.trim();
    if (x.line.startUnit && !i.group) return <button type="button" className="bk" disabled={lock} aria-label={`${nm} 도급 단가 되돌리기`} title="직접 넣은 도급 단가입니다. 누르면 설계 단가로 다시 계산합니다" onClick={() => edit(x.line.id, { startUnit: undefined }, `${nm}의 직접 넣은 도급 단가를 지웠습니다`)}>되돌리기</button>;
    if (!x.ids.length) return i.group ? null : <input type="checkbox" checked={false} disabled readOnly title={x.fixed ? '관급자재대와 폐기물처리비는 낙찰률을 곱하지 않습니다' : '도급 금액의 %로 계산하는 항목입니다'} aria-label={`${nm} 낙찰률 적용`} />;
    const all = x.on === x.ids.length;
    return <input type="checkbox" checked={all} disabled={lock} ref={(e) => { if (e) e.indeterminate = x.on > 0 && !all; }} aria-label={`${nm} 낙찰률 적용`}
      title={lock ? '변경내역서가 확정되어 고칠 수 없습니다' : all ? '낙찰률을 곱합니다. 끄면 설계 단가를 그대로 씁니다' : '켜면 낙찰률을 곱합니다'} onChange={() => rate(x.ids, !all)} />;
  };
  const rowCls = (r: GRow) => { const i = rows[r.R], x = i && !i.group ? map.get(i.id) : undefined; return i && i.id === pick ? 'on' : isStart && x && (x.line.startUnit || (x.ids.length && !x.on)) ? 'norate' : ''; };
  const L = pick ? map.get(pick)?.line : undefined;
  return <>
    <div className="pane" onFocusCapture={(e) => { const tr = (e.target as HTMLElement).closest('tr'), k = tr?.querySelector<HTMLElement>('[data-k]')?.dataset.k; if (k) last.current = k; }}>
      <div className="edb">{lock ? <span>변경내역서가 확정되어 고칠 수 없습니다.{past ? '' : ' 고치려면 변경내역서에서 확정 풀기를 누르세요.'}</span> : isStart
        ? <span>칸을 누르면 고칠 수 있습니다. 공종, 규격, 수량, 단위, 비고는 설계내역서도 같이 바뀌고 단가는 도급만 바뀝니다. 낙찰률을 곱하지 않을 항목은 맨 오른쪽 체크를 끄세요. 이 칸은 엑셀과 PDF에 나오지 않습니다.</span>
        : <><span>칸을 누르면 고칠 수 있고 도급, 하도급, 변경까지 다시 계산됩니다. 줄에 마우스를 올리면 +로 항목을 넣고 ×로 지웁니다. 합계 단가를 누르면 근거에서 단가를 가져옵니다.</span><button type="button" className="ob" title="마지막에 누른 줄의 공종 다음에 넣습니다" onClick={addGroup}>공종 추가</button><Link className="ob" to="/estimate">근거 연결, 잡비 넣기</Link></>}</div>
      <ContractWarn />
      <SpecTable spec={built.spec} label={isStart ? '도급내역서' : '설계내역서'} cell={cell} rowCls={rowCls} extra={isStart ? { head: '낙찰률\n적용', w: 10.5, cell: rateCell } : undefined} />
      {undo && !lock && <div className="undo-bar fl" role="status"><span>{josa(undo.t)}</span><button type="button" className="ob" onClick={() => { const d = undo.d; setUndo(null); set((st) => ({ ...st, design: d })); }}>되돌리기</button></div>}</div>
    {L && !lock && !isStart && <Picker key={L.id} line={L} rate={1} msg="설계 단가로 그대로 넣습니다" onClose={() => setPick(null)} onTake={(p) => { edit(L.id, p); setPick(null); }} />}
  </>;
}
