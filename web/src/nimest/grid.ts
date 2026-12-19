// SheetSpec → 화면 · 인쇄에 그릴 칸 (엑셀과 같은 글자 · 맞춤 · 합친 칸)
import { cellOf, colCount, fmtCell, fmtOf, headRows, isTitled, INPUT_COLOR, type CellObj, type SheetSpec } from './xlsx';

export interface GCell { C: number; o: CellObj; text: string; num: boolean; align: string; color?: string; rs: number; cs: number; pad: number }
export interface GRow { R: number; head: boolean; cls: string; h?: number; cells: GCell[]; empty: boolean }
export interface Grid { title: string; widths: number[]; cols: number[]; rows: GRow[]; head: GRow[]; note: string; land: boolean }

export function gridOf(sh: SheetSpec): Grid {
  const titled = isTitled(sh), heads = new Set(headRows(sh)), n = sh.area?.cols ?? colCount(sh), last = sh.area?.rows ?? sh.rows.length;
  const cols = Array.from({ length: n }, (_, i) => i).filter((c) => !sh.hide?.includes(c));
  const span = new Map<string, [number, number]>(), hidden = new Set<string>();
  for (const m of sh.merges ?? []) { span.set(`${m.s.r},${m.s.c}`, [m.e.r - m.s.r + 1, m.e.c - m.s.c + 1]); for (let r = m.s.r; r <= m.e.r; r++) for (let c = m.s.c; c <= m.e.c; c++) if (r !== m.s.r || c !== m.s.c) hidden.add(`${r},${c}`); }
  // 합친 칸의 오른쪽 · 아래 선은 끝 칸에 적혀 있다
  const edge = (R: number, C: number, o: CellObj): CellObj => {
    const sp = span.get(`${R},${C}`); if (!sp || !sh.free) return o;
    const pick = (r: number, c: number, re: RegExp) => (cellOf(sh.rows[r]?.[c]).bd ?? '').match(re)?.join('') ?? '';
    const bd = (o.bd ?? '').replace(/[rRbB]/g, '') + pick(R, C + sp[1] - 1, /[rR]/g) + pick(R + sp[0] - 1, C, /[bB]/g);
    return { ...o, bd: bd || undefined };
  };
  const mk = (R: number): GRow => {
    const row = sh.rows[R], head = !sh.free && heads.has(R), rs = sh.rowStyle?.[R];
    const cells = cols.filter((C) => !hidden.has(`${R},${C}`)).map((C): GCell => {
      const o0 = cellOf(row[C]), o = edge(R, C, o0), num = typeof o.v === 'number', f = num ? fmtCell(o.v as number, fmtOf(o, sh.colFmt?.[C])) : { t: String(o.v ?? '') }, lead = f.t.length - f.t.trimStart().length, [a, b] = span.get(`${R},${C}`) ?? [1, 1];
      return { C, o, num, text: num ? f.t : f.t.trim(), align: head ? 'center' : o.align ?? sh.colAlign?.[C] ?? (num ? 'right' : 'left'), color: o.color ?? (f as { color?: string }).color ?? (o.input ? INPUT_COLOR : undefined) ?? sh.rowColor?.[R], rs: a, cs: b, pad: o.align === 'distributed' ? 0 : o.indent ?? (num ? 0 : Math.floor(lead / 2)) };
    });
    return { R, head, cls: [rs ?? '', sh.bold?.includes(R) ? 'b' : ''].filter(Boolean).join(' '), h: sh.heights?.[R], cells, empty: row.every((c) => cellOf(c).v === '' && !cellOf(c).bd) };
  };
  const first = sh.free ? 0 : heads.size ? Math.min(...heads) : titled ? 1 : 0;
  const note = sh.free ? '' : sh.rows.slice(titled ? 1 : 0, first).map((r) => r.map((c) => String(cellOf(c).v ?? '')).filter(Boolean).join(' ')).filter(Boolean).join(' ');
  const body: GRow[] = [];
  for (let R = first; R < last; R++) if (sh.free || !heads.has(R)) body.push(mk(R));
  return { title: titled ? String(cellOf(sh.rows[0][0]).v) : '', widths: cols.map((c) => sh.widths?.[c] ?? 10), cols, rows: body, head: sh.free ? [] : [...heads].sort((a, b) => a - b).map(mk), note, land: sh.landscape ?? colCount(sh) > 8 };
}
/** 자유 양식의 칸 테두리 */
export function bdCss(bd: string | undefined, thin: string, thick: string): string {
  if (!bd) return '';
  return [...bd].map((ch) => `border-${{ l: 'left', r: 'right', t: 'top', b: 'bottom' }[ch.toLowerCase()]}:${ch === ch.toLowerCase() ? thin : thick}`).join(';');
}
