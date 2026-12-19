// 엑셀 묶음: 시트를 필요할 때 만들고, 다른 시트의 칸을 끌어 쓰면 그 시트도 같이 들어간다.
// 화면과 PDF 도 같은 시트(SheetSpec)를 그린다.
import { colL, type Cell, type CellObj, type SheetSpec } from '../xlsx';
import type { Model } from '../model/model';
import type { State } from '../store';

/** at: 칸 이름 → 주소(A1). 다른 시트에서 ref(시트, 칸 이름) 으로 끌어 쓴다 */
export interface Built { spec: SheetSpec; at: Record<string, string>; more?: Record<string, unknown> }
export type Maker = (b: Book, out: Built, id: string) => void;

export class Book {
  private built = new Map<string, Built>();
  private names = new Map<string, string>();
  constructor(public s: State, public m: Model, private make: (id: string) => { name: string; make: Maker }, /** 편집 화면: 아직 쓰지 않는 신규 근거도 보인다 */ public draft = false) {}

  get(id: string): Built {
    const old = this.built.get(id);
    if (old) return old;
    const { name, make } = this.make(id);
    const out: Built = { spec: { name: this.unique(id, name), rows: [] }, at: {} };
    this.built.set(id, out);
    make(this, out, id);
    return out;
  }
  has(id: string, key: string) { return !!this.get(id).at[key]; }
  /** 다른 시트의 칸 */
  ref(id: string, key: string): string {
    const t = this.get(id), a = t.at[key];
    // 원가계산서에서 뺀 비목은 0
    if (!a && id.startsWith('cost:') && /^[a-z]\./.test(key)) return '0';
    if (!a) throw new Error(`엑셀 칸을 찾지 못함: ${id} ${key}`);
    return `'${t.spec.name.replace(/'/g, "''")}'!${a}`;
  }
  /** 고정 주소($) 로 */
  abs(id: string, key: string): string { return this.ref(id, key).replace(/!([A-Z]+)(\d+)$/, '!$$$1$$$2'); }
  /** 지금까지 만든 시트 id (끌어 쓴 순서) */
  ids(): string[] { return [...this.built.keys()]; }

  private unique(id: string, name: string): string {
    let n = name.replace(/[\\/?*[\]:&<>"']/g, ' ').trim().slice(0, 31) || id.slice(0, 31);
    for (let i = 2; [...this.names.values()].includes(n); i++) n = `${n.slice(0, 27)}(${i})`;
    this.names.set(id, n);
    return n;
  }
}

/** 곱셈은 어느 시트에서나 TRUNC(식,0) — 원 미만 버림 */
export const T0 = (x: string) => `TRUNC(${x},0)`;
export const fx = (f: string, v: number | string, more: Partial<CellObj> = {}): CellObj => ({ f, v, ...more });
export const inp = (v: number | string, more: Partial<CellObj> = {}): CellObj => ({ v, input: true, ...more });

/** 줄 번호 목록 → "H5:H9,H11" (붙은 줄은 범위로) */
export function ranges(col: string, rows: number[], q = ''): string[] {
  const out: string[] = [];
  for (let i = 0; i < rows.length;) {
    let j = i;
    while (j + 1 < rows.length && rows[j + 1] === rows[j] + 1) j++;
    out.push(i === j ? `${q}${col}${rows[i]}` : `${q}${col}${rows[i]}:${col}${rows[j]}`);
    i = j + 1;
  }
  return out;
}
/** 합계 수식. 엑셀 함수는 인수가 255개까지라 많으면 나눠서 더한다 */
export function sumF(fn: 'SUM' | 'SUBTOTAL', rs: string[]): string {
  if (!rs.length) return '0';
  const out: string[] = [];
  for (let i = 0; i < rs.length; i += 200) out.push(`${fn}(${fn === 'SUBTOTAL' ? '9,' : ''}${rs.slice(i, i + 200).join(',')})`);
  return out.join('+');
}

/** 표 머리: 1줄 제목, 2줄 공사명 */
export function titleRows(b: Book, title: string): Cell[][] {
  return [[title], [fx(b.ref('info', 'name'), b.s.info.name, { bold: true })]];
}
export const cell = (c: number, R: number) => `${colL(c)}${R}`;
export const mergeV = (c: number, R: number, n = 2) => ({ s: { r: R - 1, c }, e: { r: R - 2 + n, c } });
export const mergeH = (R: number, c: number, n: number) => ({ s: { r: R - 1, c }, e: { r: R - 1, c: c + n - 1 } });
export const PCT = '0.###%';
