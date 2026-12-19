// xlsx-js-style: SheetJS와 같은 API + 칸 서식(테두리·채우기·글꼴·표시형식)
import XLSX from 'xlsx-js-style';
import { unzipSync, zipSync, strFromU8, strToU8 } from 'fflate';
import { saveFile } from './platform';
import { canPrint } from './ui/Ask';

export type Align = 'left' | 'center' | 'right' | 'distributed';
/** 칸 — 값만 넣거나, 수식(f)과 그 계산값(v)을 함께 넣는다 */
export interface CellObj {
  v?: string | number; f?: string; z?: string; bold?: boolean; color?: string; align?: Align;
  /** 테두리를 직접 정할 때 (자유 양식): l r t b, 대문자는 굵게 */
  bd?: string;
  fill?: string; sz?: number; wrap?: boolean; strike?: boolean; under?: boolean; va?: 'top' | 'center' | 'bottom'; indent?: number;
  /** 사람이 고치는 입력값 (파란 글자) */
  input?: boolean;
}
export type Cell = string | number | null | undefined | CellObj;
export type RowStyle = 'group' | 'group2' | 'total' | 'sum';

export interface SheetSpec {
  name: string;
  rows: Cell[][];
  widths?: number[];
  /** 줄 번호 → 글자색 (예: 당초 줄 빨강) */
  rowColor?: Record<number, string>;
  /** 굵게 할 줄 */
  bold?: number[];
  /** 인쇄: 표의 줄을 이만큼씩 한 쪽에 (변경 · 당초 두 줄) */
  pair?: number;
  /** 머리글 줄 (지정하지 않으면 제목·빈 줄 다음 줄) */
  head?: number[];
  /** 칸 합치기 */
  merges?: { s: { r: number; c: number }; e: { r: number; c: number } }[];
  /** 줄 모양 — 공종 · 합계 줄 */
  rowStyle?: Record<number, RowStyle>;
  /** 열 표시형식 (예: 수량 열은 소수) */
  colFmt?: Record<number, string>;
  /** 열 맞춤 */
  colAlign?: Record<number, Align>;
  /** 인쇄: 가로 방향 (기본은 열이 8개 넘으면 가로) */
  landscape?: boolean;
  /** 자유 양식 (표지 · 원가계산서 · 계획서) — 제목 · 테두리 · 채우기를 칸마다 정한 대로만 그린다 */
  free?: boolean;
  /** 줄 높이 (pt) */
  heights?: Record<number, number>;
  /** 숨기는 열 (두 줄 양식의 합계용 표시) */
  hide?: number[];
  /** 인쇄 · 화면에 보이는 줄 수와 열 수. 그 아래는 엑셀에서만 보이는 계산 칸 */
  area?: { rows: number; cols: number };
  /** 인쇄 여백 (inch) [왼쪽, 오른쪽, 위, 아래] */
  margins?: [number, number, number, number];
  /** 한 쪽에 맞추기 (원가계산서 · 표지 · 계획서) */
  onePage?: boolean;
}

const FONT = '맑은 고딕';
const edge = (style: string, rgb: string) => ({ style, color: { rgb } });
const LINE = edge('thin', '9DAAA5');
const BORDER = { top: LINE, bottom: LINE, left: LINE, right: LINE };
export const FMT_WON = '#,##0;"△"#,##0;""';
export const FMT_QTY = '#,##0.####;"△"#,##0.####;""';
export const FILL: Record<RowStyle, string> = { group: 'E3F1EA', group2: 'F1F5F2', total: 'FFF2CC', sum: 'F1F5F2' };
export const HEAD_FILL = 'E6ECE8';
export const INPUT_COLOR = '1F4FBF';

export const isObj = (c: Cell): c is CellObj => typeof c === 'object' && c !== null;
export const cellOf = (c: Cell): CellObj => (isObj(c) ? c : { v: c === null || c === undefined ? '' : c });
/** 수량처럼 소수가 있으면 소수까지, 정수면 원 단위 (엑셀에서 정수 뒤에 점이 남지 않게) */
export const fmtOf = (o: CellObj, colFmt?: string) => { const z = o.z ?? colFmt ?? FMT_QTY; return z === FMT_QTY && typeof o.v === 'number' && Number.isInteger(o.v) ? FMT_WON : z; };

/** 첫 줄이 글 한 칸뿐이면 제목 */
export const isTitled = (sh: SheetSpec) => !sh.free && sh.rows.length > 0 && sh.rows[0].filter((c) => cellOf(c).v !== '').length === 1 && typeof cellOf(sh.rows[0][0]).v === 'string' && cellOf(sh.rows[0][0]).v !== '';
/** 머리글 줄 번호 */
export const headRows = (sh: SheetSpec): number[] => sh.head ?? (isTitled(sh) && sh.rows[1] && sh.rows[1].length === 0 ? [2] : []);
export const colCount = (sh: SheetSpec) => Math.max(1, ...sh.rows.map((r) => r.length), sh.widths?.length ?? 0);

/** 엑셀 표시형식대로 글자를 만든다 (화면 · 인쇄) — 양수;음수;0 과 색 · 따옴표 글 · 쉼표 · 소수 · % */
export function fmtCell(v: number, z: string): { t: string; color?: string } {
  const p = z.split(';'), sec = v < 0 && p[1] !== undefined ? p[1] : v === 0 && p[2] !== undefined ? p[2] : p[0];
  const color = { Red: 'B3261E', Blue: '1F4FBF', Black: '182B2D' }[sec.match(/\[(Red|Blue|Black)\]/)?.[1] ?? ''];
  if (/DBNum4/.test(sec)) return { t: sec.replace(/\[[^\]]*\]/g, '').replace(/"([^"]*)"|General/g, (_, q) => q ?? han(Math.abs(v))), color };
  const body = sec.replace(/\[[^\]]*\]/g, '');
  const t = body.replace(/"([^"]*)"|([#0][#0,]*(?:\.[#0]+)?)(%?)/g, (_, q, num, pc) => {
    if (num === undefined) return q ?? '';
    const d = num.split('.')[1] ?? '', a = Math.abs(v) * (pc ? 100 : 1);
    return a.toLocaleString('ko-KR', { minimumFractionDigits: (d.match(/0/g) ?? []).length, maximumFractionDigits: d.length, useGrouping: num.includes(',') }) + pc;
  });
  return { t: (v < 0 && p[1] === undefined ? '-' : '') + t, color };
}

/** 한글 금액 (일억이천만 …) */
export function han(n: number): string {
  const D = ['', '일', '이', '삼', '사', '오', '육', '칠', '팔', '구'], U = ['', '십', '백', '천'], G = ['', '만', '억', '조'];
  let o = '', g = 0;
  for (let x = Math.floor(n); x > 0; x = Math.floor(x / 10000), g++) {
    const p = x % 10000;
    let s = '';
    for (let i = 3; i >= 0; i--) { const d = Math.floor(p / 10 ** i) % 10; if (d) s += D[d] + U[i]; }
    if (s) o = s + G[g] + o;
  }
  return o || '영';
}

/** 시트들을 하나의 .xlsx 로 */
export function bookBytes(sheets: SheetSpec[]): Uint8Array {
  const wb = XLSX.utils.book_new();
  for (const sh of sheets) XLSX.utils.book_append_sheet(wb, buildSheet(sh), sh.name.slice(0, 31));
  return pageSetup(XLSX.write(wb, { type: 'array', bookType: 'xlsx' }) as ArrayBuffer, sheets);
}

/** 표를 엑셀(.xlsx)로 내려받는다 — 머리글·테두리·표시형식·수식 */
export async function exportXlsx(filename: string, sheets: SheetSpec[]): Promise<boolean> {
  const blob = new Blob([bookBytes(sheets) as unknown as BlobPart], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' });
  return saveFile(filename, blob, canPrint());
}

export function buildSheet(sh: SheetSpec) {
  const ws: Record<string, unknown> = {};
  const rows = sh.rows;
  const nCols = colCount(sh);
  // 제목 줄: 첫 줄이 글 한 칸뿐이면 표 너비만큼 합쳐 크게
  const titled = isTitled(sh);
  const head = new Set(headRows(sh));
  const firstTable = sh.free ? Infinity : Math.min(...(head.size ? [...head] : [titled ? 2 : 0]));
  const merges = [...(sh.merges ?? [])];
  const wide = (sh.area?.cols ?? nCols) - 1;
  if (titled && wide > 0) merges.push({ s: { r: 0, c: 0 }, e: { r: 0, c: wide } });

  rows.forEach((row, R) => {
    const empty = row.every((c) => c === '' || c == null);
    const inTable = R >= firstTable && !empty;
    const rs = sh.rowStyle?.[R];
    for (let C = 0; C < (inTable ? nCols : row.length); C++) {
      const o = cellOf(row[C]);
      const cell: Record<string, unknown> = {};
      if (o.f) { cell.f = o.f; cell.t = typeof o.v === 'string' ? 's' : 'n'; cell.v = o.v ?? 0; }
      else if (typeof o.v === 'number') { cell.t = 'n'; cell.v = o.v; }
      else { cell.t = 's'; cell.v = o.v ?? ''; }
      if (cell.t === 'n') cell.z = fmtOf(o, sh.colFmt?.[C]);
      const isHead = head.has(R);
      const isTitle = titled && R === 0;
      const color = o.color ?? (o.input ? INPUT_COLOR : undefined) ?? sh.rowColor?.[R];
      const bold = o.bold ?? (isHead || isTitle || sh.bold?.includes(R) || rs === 'group' || rs === 'total' || rs === 'sum');
      const text = typeof o.v === 'string' ? o.v : '';
      const lead = text.length - text.trimStart().length;
      const bd = o.bd && Object.fromEntries([...o.bd].map((ch) => [{ l: 'left', r: 'right', t: 'top', b: 'bottom' }[ch.toLowerCase()]!, ch === ch.toLowerCase() ? LINE : edge('medium', '182B2D')]));
      const fill = o.fill ?? (isHead ? HEAD_FILL : rs ? FILL[rs] : undefined);
      cell.s = {
        font: { name: FONT, sz: o.sz ?? (isTitle ? 16 : 10), ...(bold ? { bold: true } : {}), ...(color ? { color: { rgb: color } } : {}), ...(o.strike ? { strike: true } : {}), ...(o.under ? { underline: true } : {}) },
        alignment: isTitle ? { horizontal: 'center', vertical: 'center' }
          : isHead ? { horizontal: 'center', vertical: 'center', wrapText: true }
            : { vertical: o.va ?? 'center', horizontal: o.align ?? sh.colAlign?.[C] ?? (cell.t === 'n' ? 'right' : 'left'), ...(o.wrap ? { wrapText: true } : {}), ...(o.indent || lead > 1 ? { indent: o.indent ?? Math.floor(lead / 2) } : {}) },
        ...(bd ? { border: bd } : inTable ? { border: BORDER } : {}),
        ...(fill ? { fill: { patternType: 'solid', fgColor: { rgb: fill } } } : {}),
      };
      if (lead > 1 && !o.f) cell.v = text.trimStart();
      ws[XLSX.utils.encode_cell({ r: R, c: C })] = cell;
    }
  });
  ws['!ref'] = XLSX.utils.encode_range({ s: { r: 0, c: 0 }, e: { r: Math.max(0, rows.length - 1), c: nCols - 1 } });
  if (merges.length) ws['!merges'] = merges;
  if (sh.widths) ws['!cols'] = Array.from({ length: nCols }, (_, i) => ({ wch: sh.widths![i] ?? 8, ...(sh.hide?.includes(i) ? { hidden: true } : {}) }));
  ws['!rows'] = rows.map((_, R) => ({ hpt: sh.heights?.[R] ?? (R === 0 && titled ? 30 : head.has(R) ? 20 : 17) }));
  return ws;
}

/** 0부터 센 열 번호 → 엑셀 열 글자 */
export const colL = (c: number) => XLSX.utils.encode_col(c);
/** 0부터 센 줄·열 → A1 */
export const addr = (r: number, c: number) => XLSX.utils.encode_cell({ r, c });

/** 인쇄 설정 · 틀 고정 · 인쇄 영역 · 제목 줄 — SheetJS 가 쓰지 못하는 부분을 xlsx 안 XML 에 직접 넣는다 */
export function pageSetup(buf: ArrayBuffer, sheets: SheetSpec[]): Uint8Array {
  const files = unzipSync(new Uint8Array(buf));
  const names: string[] = [];
  sheets.forEach((sh, i) => {
    const path = `xl/worksheets/sheet${i + 1}.xml`;
    if (!files[path]) return;
    let x = strFromU8(files[path]);
    const head = headRows(sh);
    const freeze = head.length ? Math.max(...head) + 1 : 0;
    const nCols = colCount(sh);
    const land = sh.landscape ?? nCols > 8;
    const q = `'${sh.name.slice(0, 31).replace(/'/g, "''")}'`;
    if (!x.includes('<sheetPr')) x = x.replace(/(<worksheet[^>]*>)/, '$1<sheetPr><pageSetUpPr fitToPage="1"/></sheetPr>');
    const sel = i === 0 ? ' tabSelected="1"' : '', grid = sh.free ? ' showGridLines="0"' : '';
    x = x.replace(/<sheetViews>[\s\S]*?<\/sheetViews>/, freeze
      ? `<sheetViews><sheetView${grid}${sel} workbookViewId="0"><pane ySplit="${freeze}" topLeftCell="A${freeze + 1}" activePane="bottomLeft" state="frozen"/><selection pane="bottomLeft" activeCell="A${freeze + 1}" sqref="A${freeze + 1}"/></sheetView></sheetViews>`
      : `<sheetViews><sheetView${grid}${sel} workbookViewId="0"/></sheetViews>`);
    x = x.replace(/<pageMargins[^>]*\/>/, '');
    const [l, r, t, b] = sh.margins ?? [0.4, 0.4, 0.6, 0.6];
    const page = `<printOptions horizontalCentered="1"/><pageMargins left="${l}" right="${r}" top="${t}" bottom="${b}" header="0.3" footer="0.3"/><pageSetup paperSize="9" orientation="${land ? 'landscape' : 'portrait'}" fitToWidth="1" fitToHeight="${sh.onePage ? 1 : 0}"/>${sh.onePage ? '' : '<headerFooter><oddFooter>&amp;C&amp;P / &amp;N</oddFooter></headerFooter>'}`;
    x = x.includes('<ignoredErrors') ? x.replace('<ignoredErrors', page + '<ignoredErrors') : x.replace('</worksheet>', page + '</worksheet>');
    files[path] = strToU8(x);
    if (sh.area) names.push(`<definedName name="_xlnm.Print_Area" localSheetId="${i}">${q}!$A$1:$${colL(sh.area.cols - 1)}$${sh.area.rows}</definedName>`);
    if (head.length) names.push(`<definedName name="_xlnm.Print_Titles" localSheetId="${i}">${q}!$${Math.min(...head) + 1}:$${freeze}</definedName>`);
  });
  if (files['xl/workbook.xml']) {
    let w = strFromU8(files['xl/workbook.xml']);
    if (names.length) w = w.includes('<definedNames>') ? w.replace('<definedNames>', '<definedNames>' + names.join('')) : w.replace('</sheets>', '</sheets><definedNames>' + names.join('') + '</definedNames>');
    // 열 때 수식을 모두 다시 계산한다
    w = w.replace(/<calcPr[^>]*\/>/, '').replace(/(<\/definedNames>|<\/sheets>(?![\s\S]*<\/definedNames>))/, '$1<calcPr calcId="191029" fullCalcOnLoad="1"/>');
    files['xl/workbook.xml'] = strToU8(w);
  }
  return zipSync(files);
}
