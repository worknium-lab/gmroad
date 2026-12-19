import { dom } from '../root';
// 공사 화면이 같이 쓰는 부품 — 표(엑셀과 같은 시트를 그린다), 숫자 칸, 고르기 버튼
import { useEffect, useMemo, useRef, useState, type CSSProperties, type KeyboardEvent, type ReactNode } from 'react';
import { bdCss, gridOf, type GCell, type GRow } from '../grid';
import type { SheetSpec } from '../xlsx';

export const fmt = (v: number | null | undefined, zero = '') => (v === null || v === undefined ? '' : v === 0 ? zero : (v < 0 ? '△' : '') + Math.abs(v).toLocaleString('ko-KR', { maximumFractionDigits: 4 }));
export const won0 = (v: number | null | undefined) => fmt(v, '0');
export const signed = (v: number) => (v === 0 ? '0' : (v < 0 ? '△' : '+') + Math.abs(v).toLocaleString('ko-KR'));
export const p4 = (r: number) => String(+(r * 100).toFixed(4));
export const pct3 = (a: number, b: number) => (b ? `${((a / b) * 100).toFixed(3)}%` : '');
/** 적은 글자 → 숫자. 비었거나 숫자가 아니면 null */
export const numIn = (t: string): number | null => { const v = t.replace(/[^0-9.-]/g, ''); return v === '' || !Number.isFinite(Number(v)) ? null : Number(v); };

/** Enter · 화살표로 같은 표의 다음 칸으로 */
export function nextBox(e: KeyboardEvent<HTMLInputElement>) {
  if (!['Enter', 'ArrowDown', 'ArrowUp'].includes(e.key) || e.nativeEvent.isComposing) return;
  const t = e.currentTarget, box = t.closest('table') ?? t.closest('.fxf');
  e.preventDefault();
  if (!box) { t.blur(); return; }
  const k = t.dataset.col, l = [...box.querySelectorAll<HTMLInputElement>(k ? `input[data-col="${k}"]` : 'input')], n = l[l.indexOf(t) + (e.key === 'ArrowUp' ? -1 : 1)];
  if (n) { n.focus(); n.select(); } else t.blur();
}

/** 숫자 · 글자 칸. 다 적고 칸을 떠날 때(Enter) 한 번만 반영한다 */
export function Box({ value, onSave, text, col, className = '', ...more }: {
  value: string; onSave: (v: string) => void; text?: boolean; col?: string; className?: string; label?: string; placeholder?: string; style?: CSSProperties; disabled?: boolean; id?: string; dk?: string; digits?: string; list?: string;
}) {
  const [v, setV] = useState(value), was = useRef(value);
  useEffect(() => { setV(value); was.current = value; }, [value]);
  const { label, dk, digits, ...rest } = more;
  const save = () => { if (v !== was.current) { was.current = v; onSave(v); setV((x) => x); } };
  return <input {...rest} aria-label={label} data-k={dk} data-col={col} autoComplete="off" inputMode={text ? 'text' : 'decimal'} className={className} value={v}
    onChange={(e) => setV(text ? e.target.value : e.target.value.replace(digits === 'int' ? /[^0-9,]/g : /[^0-9.,]/g, ''))} onBlur={save}
    onKeyDown={(e) => { if (e.key === 'Escape') { setV(was.current); return; } nextBox(e); }} />;
}

export function Seg<T extends string | number | boolean>({ label, value, opts, onPick, cls = 'ob', disabled }: { label: string; value: T; opts: [T, string, string?][]; onPick: (v: T) => void; cls?: string; disabled?: boolean }) {
  return <div role="group" aria-label={label} className="sgr">{opts.map(([v, t, color]) => <button key={String(v)} type="button" aria-pressed={v === value} disabled={disabled} className={cls + (v === value ? ' on' : '')} style={color ? { color } : undefined} onClick={() => onPick(v)}>{t}</button>)}</div>;
}
export const KV = ({ k, v, b }: { k: string; v: ReactNode; b?: boolean }) => <div className="kv2"><span>{k}</span><b className={b ? 'b' : ''}>{v}</b></div>;
export const Tops = ({ rows, children }: { rows: [string, string][]; children?: ReactNode }) => <div className="ftt">{rows.map(([t, v]) => <div key={t}><span>{t}</span><b>{v}</b></div>)}{children}</div>;

/** 아래 목록 창을 열면 고른 줄(tr.on)이 가려지지 않게 가운데로 */
export function useSeePick(pick: string | null) {
  useEffect(() => { if (pick !== null) dom().querySelector('.c2 .pane tr.on')?.scrollIntoView({ block: 'center' }); }, [pick]);
}

/* ---------- 시트 표 ---------- */
/** A4 종이 그대로 — 자리가 좁으면 글자와 칸을 같은 비율로 줄인다 */
function Paper({ wide, children }: { wide: number; children: ReactNode }) {
  const box = useRef<HTMLDivElement>(null), [z, setZ] = useState(1);
  useEffect(() => {
    const el = box.current; if (!el) return;
    const fit = () => { const c = getComputedStyle(el), w = el.clientWidth - parseFloat(c.paddingLeft) - parseFloat(c.paddingRight); if (w > 0) setZ(Math.min(1, Math.floor((w / (wide + 58)) * 1000) / 1000)); };
    fit(); if (typeof ResizeObserver === 'undefined') return;
    const o = new ResizeObserver(fit); o.observe(el); return () => o.disconnect();
  }, [wide]);
  return <div className="paperw" ref={box}><div className="paper" style={{ zoom: z, maxWidth: Math.max(900, wide + 58) }}>{children}</div></div>;
}
export interface TableProps {
  spec: SheetSpec; label: string;
  /** 칸 내용을 바꿀 때 (입력칸 · 버튼). undefined 면 시트 값 그대로 */
  cell?: (c: GCell, r: GRow) => ReactNode | undefined;
  cellCls?: (c: GCell, r: GRow) => string;
  rowCls?: (r: GRow) => string;
  onRow?: (r: GRow) => void;
  /** 보여 줄 줄 (0부터) */
  only?: [number, number];
  title?: boolean; min?: number;
  /** 화면에만 보이는 마지막 칸 (엑셀 · PDF에는 없음) */
  extra?: { head: string; sub?: ReactNode; w: number; cell: (r: GRow) => ReactNode };
}
export const spread = (t: string) => <span className="ds">{[...t].filter((c) => c !== ' ').map((c, i) => <i key={i}>{c}</i>)}</span>;
const THIN = '1px solid #9DAAA5', THICK = '1.5px solid #182B2D';
const cssObj = (t: string): CSSProperties => Object.fromEntries(t.split(';').filter(Boolean).map((x) => { const [k, v] = x.split(':'); return [k.replace(/-(\w)/g, (_, c: string) => c.toUpperCase()), v]; }));

export function SpecTable({ spec, label, cell, cellCls, rowCls, onRow, only, title = true, min, extra }: TableProps) {
  const g = useMemo(() => gridOf(spec), [spec]), free = !!spec.free, tot = g.widths.reduce((a, b) => a + b, 0) + (extra?.w ?? 0);
  // 열 자리가 넘는 금액(10억 이상)이 칸에서 잘리지 않을 만큼 표를 넓힘. 모자라면 옆으로 밀어 봄
  const need = useMemo(() => { let k = 0; if (!free) for (const r of g.rows) if (!r.head) for (const c of r.cells) if (c.cs === 1 && c.text.length > 8 && /^[-△+]?[\d,.]+$/.test(c.text)) { const w = g.widths[g.cols.indexOf(c.C)], d = c.text.replace(/\D/g, '').length; if (w) k = Math.max(k, (d * 7.2 + (c.text.length - d) * 3.6 + 15) / w); } return Math.min(9, k); }, [g, free]);
  const one = (c: GCell, r: GRow, Tag: 'td' | 'th') => {
    const own = r.head ? undefined : cell?.(c, r), o = c.o;
    const st: CSSProperties = { ...(c.align !== 'distributed' ? { textAlign: c.align as 'left' } : {}), ...(c.color ? { color: `#${c.color}` } : {}), ...(o.strike ? { textDecoration: 'line-through' } : {}), ...(c.pad && c.align !== 'distributed' ? { paddingLeft: 8 + c.pad * 12 } : {}),
      ...(free ? { ...cssObj(bdCss(o.bd, THIN, THICK)), ...(o.fill ? { background: `#${o.fill}` } : {}), fontSize: (o.sz ?? 10) * 1.28, whiteSpace: o.wrap || c.text.includes('\n') ? 'pre-line' : 'nowrap', ...(c.align === 'distributed' && o.indent ? { paddingLeft: o.indent * 7 } : {}) } : {}), ...(o.bold ? { fontWeight: 700 } : {}) };
    return <Tag key={c.C} rowSpan={c.rs > 1 ? c.rs : undefined} colSpan={c.cs > 1 ? c.cs : undefined} scope={Tag === 'th' ? 'col' : undefined} className={[c.C === g.cols[0] ? 'z' : '', c.rs > 1 ? 'one' : '', cellCls?.(c, r) ?? ''].filter(Boolean).join(' ') || undefined} style={st} title={own === undefined && !free && c.text.length > 7 ? c.text : undefined}>{own !== undefined ? own : c.align === 'distributed' ? spread(c.text) : c.text}</Tag>;
  };
  const line = (r: GRow) => <tr key={r.R} className={[r.cls, rowCls?.(r) ?? '', onRow ? 'tk' : ''].filter(Boolean).join(' ') || undefined} style={free && r.h ? { height: Math.round(r.h * 1.32) } : undefined} onClick={onRow && (() => onRow(r))}>{r.cells.map((c) => one(c, r, r.head ? 'th' : 'td'))}{extra && (r.head ? r === g.head[0] && <th scope="col" className="ex" rowSpan={g.head.length}>{extra.head}{extra.sub}</th> : <td className="ex">{extra.cell(r)}</td>)}</tr>;
  const body = g.rows.filter((r) => (free || !r.empty) && (!only || (r.R >= only[0] && r.R <= only[1])));
  const table = <table className={free ? 'fr1' : `sp${g.head.length > 1 ? ' h2r' : ''}`} aria-label={label} style={{ minWidth: free ? min ?? Math.round(tot * 9) : Math.max(min ?? 0, Math.round(tot * Math.max(5.6, need))) }}><colgroup>{[...g.widths, ...(extra ? [extra.w] : [])].map((w, i) => <col key={i} style={{ width: `${((w / tot) * 100).toFixed(3)}%` }} />)}</colgroup>{g.head.length > 0 && <thead>{g.head.map(line)}</thead>}<tbody>{body.map(line)}</tbody></table>;
  if (free) return <Paper wide={min ?? Math.round(tot * 9)}>{table}</Paper>;
  return <>{title && g.title && <div className="bkh"><div>{g.title}</div><p>{g.note}</p></div>}{table}</>;
}
