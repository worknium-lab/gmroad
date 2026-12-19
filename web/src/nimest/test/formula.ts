// 엑셀 수식 계산기 (테스트용) — 묶음의 모든 수식을 처음부터 다시 계산해 저장한 값과 비교한다
import { cellOf, fmtCell, colL, type SheetSpec } from '../xlsx';

type V = number | string | boolean;
type Node = (c: string) => V | V[][];
/** 15자리로 맞춘 값 (엑셀이 셈하고 보여 주는 정밀도) */
export const p15 = (x: number) => (Number.isFinite(x) ? Number(x.toPrecision(15)) : x);

export class Calc {
  cells = new Map<string, { f?: string; v: V }>(); memo = new Map<string, V>(); busy = new Set<string>();
  constructor(sheets: SheetSpec[], private exact = false) {
    for (const s of sheets) s.rows.forEach((r, R) => r.forEach((x, C) => { const o = cellOf(x); this.cells.set(`${s.name}!${colL(C)}${R + 1}`, { f: o.f, v: o.v ?? '' }); }));
  }
  get(k: string): V {
    const c = this.cells.get(k); if (!c) return '';
    if (!c.f) return c.v;
    if (this.memo.has(k)) return this.memo.get(k)!;
    if (this.busy.has(k)) throw new Error(`순환 참조 ${k}`);
    this.busy.add(k);
    const v = this.one(this.parse(c.f, k.slice(0, k.lastIndexOf('!')))(k)); this.busy.delete(k); this.memo.set(k, v); return v;
  }
  one(v: V | V[][]): V { return Array.isArray(v) ? v[0][0] : v; }
  num(v: V | V[][]): number { const x = this.one(v); if (typeof x === 'number') return x; if (typeof x === 'boolean') return x ? 1 : 0; if (x === '') throw new Error('#VALUE! 빈 글자 칸을 셈함'); const n = Number(x); if (Number.isNaN(n)) throw new Error(`#VALUE! ${x}`); return n; }
  range(sh: string, a: string, b?: string): V[][] {
    const P = (x: string) => { const m = /^\$?([A-Z]+)\$?(\d+)$/.exec(x)!; return [[...m[1]].reduce((s, c) => s * 26 + c.charCodeAt(0) - 64, 0) - 1, Number(m[2])]; }, [c1, r1] = P(a), [c2, r2] = P(b ?? a), out: V[][] = [];
    for (let r = r1; r <= r2; r++) { const l: V[] = []; for (let c = c1; c <= c2; c++) l.push(this.get(`${sh}!${colL(c)}${r}`)); out.push(l); }
    return out;
  }
  parse(src: string, sheet: string): Node {
    const tk = [...src.matchAll(/\s*(?:("(?:[^"]|"")*")|('(?:[^']|'')+'!)|(\$?[A-Z]{1,3}\$?\d+)(?![\w(])|(\d+\.?\d*(?:[eE][+-]?\d+)?)|([A-Z]+)(?=\()|(<>|<=|>=|[-+*/^&=<>(),:%]))/g)];
    if (tk.map((t) => t[0]).join('') !== src) throw new Error(`읽지 못한 수식 ${src}`);
    let i = 0; const op = () => tk[i]?.[6], self = this, N = (n: Node) => (c: string) => self.num(n(c));
    const bin = (next: () => Node, m: Record<string, (a: V, b: V) => V>) => (): Node => { let l = next(); while (op() && m[op()!]) { const g = m[op()!]; i++; const a = l, b = next(); l = (c) => g(self.one(a(c)), self.one(b(c))); } return l; };
    const n = (g: (a: number, b: number) => number) => (a: V, b: V) => g(self.num(a), self.num(b)), str = (v: V) => (typeof v === 'number' ? String(p15(v)) : String(v));
    const atom = (): Node => {
      const t = tk[i++]; if (!t) throw new Error(`끝난 수식 ${src}`);
      if (t[1]) { const s = t[1].slice(1, -1).replace(/""/g, '"'); return () => s; }
      if (t[4]) { const x = Number(t[4]); return () => x; }
      if (t[2] || t[3]) { const sh = t[2] ? t[2].slice(1, -2).replace(/''/g, "'") : sheet, a = (t[2] ? tk[i++][3] : t[3])!; if (op() === ':') { i++; const b = tk[i++][3]!; return () => self.range(sh, a, b); } return () => self.get(`${sh}!${a.replace(/\$/g, '')}`) === undefined ? '' : self.range(sh, a); }
      if (t[5]) { const name = t[5], args: Node[] = []; i++; if (op() !== ')') for (;;) { args.push(cmp()); if (op() === ',') { i++; continue; } break; } if (op() !== ')') throw new Error(`괄호 ${src}`); i++; return (c) => self.fn(name, args, c, sheet, src); }
      if (t[6] === '(') { const e = cmp(); i++; return e; }
      if (t[6] === '-') { const e = N(atom()); return (c) => -e(c); }
      if (t[6] === '+') return atom();
      throw new Error(`모르는 글 ${t[0]} ${src}`);
    };
    const mul = bin(atom, { '*': n((a, b) => a * b), '/': n((a, b) => { if (!b) throw new Error('#DIV/0!'); return a / b; }) });
    const add = bin(mul, { '+': n((a, b) => a + b), '-': n((a, b) => a - b) });
    const cat = bin(add, { '&': (a, b) => str(a) + str(b) });
    const cmp: () => Node = bin(cat, { '=': (a, b) => a === b, '<>': (a, b) => a !== b, '<': n((a, b) => Number(a < b)) as never, '>': n((a, b) => Number(a > b)) as never, '<=': n((a, b) => Number(a <= b)) as never, '>=': n((a, b) => Number(a >= b)) as never });
    const e = cmp(); if (i !== tk.length) throw new Error(`남은 글 ${src}`); return e;
  }
  subtotalCells = new Map<string, boolean>();
  fn(f: string, a: Node[], c: string, _s: string, src: string): V {
    if (a.length > 255) throw new Error(`인수가 너무 많음 ${f}`);
    const num = (i: number) => this.num(a[i](c)), nums = (xs: Node[]) => xs.flatMap((x) => { const v = x(c); return Array.isArray(v) ? v.flat().filter((y): y is number => typeof y === 'number') : [this.num(v)]; });
    const snap = (x: number) => (this.exact ? x : p15(x)), up = (x: number, d: number, g: (y: number) => number) => { const p = 10 ** Math.abs(d), m = Math.abs(x); return Math.sign(x) * (d < 0 ? g(snap(m / p)) * p : g(snap(m * p)) / p); };
    switch (f) {
      case 'SUM': return nums(a).reduce((x, y) => x + y, 0);
      case 'SUBTOTAL': {
        // 다른 SUBTOTAL 칸은 빼고 더한다
        let s = 0; const body = src.slice(0);
        for (const m of body.slice(body.indexOf('SUBTOTAL(')).matchAll(/([A-Z]+)(\d+)(?::([A-Z]+)(\d+))?/g)) { if (m[1] === 'SUBTOTAL') continue; for (let r = +m[2]; r <= +(m[4] ?? m[2]); r++) { const k = `${_s}!${m[1]}${r}`; if (/SUBTOTAL/.test(this.cells.get(k)?.f ?? '')) continue; const v = this.get(k); if (typeof v === 'number') s += v; } }
        this.full = s; return body.split('SUBTOTAL(').length > 2 ? this.once(c, s) : s;
      }
      case 'SUMIF': { const r = a[0](c) as V[][], k = this.one(a[1](c)), v = a[2](c) as V[][]; return r.reduce((s, x, i) => s + (x[0] === k && typeof v[i][0] === 'number' ? (v[i][0] as number) : 0), 0); }
      case 'IF': return this.one(a[0](c)) ? this.one(a[1](c)) : a[2] ? this.one(a[2](c)) : false;
      case 'TRUNC': return up(num(0), a[1] ? num(1) : 0, Math.floor);
      case 'ROUNDDOWN': return up(num(0), num(1), Math.floor); case 'ROUNDUP': return up(num(0), num(1), Math.ceil); case 'ROUND': return up(num(0), num(1), Math.round);
      case 'INT': return Math.floor(snap(num(0))); case 'ABS': return Math.abs(num(0));
      case 'MIN': return Math.min(...nums(a)); case 'MAX': return Math.max(...nums(a)); case 'COUNT': return nums(a).length;
      case 'AVERAGE': { const x = nums(a); return x.reduce((p, q) => p + q, 0) / x.length; }
      case 'CHAR': return String.fromCharCode(num(0)); case 'TEXT': return fmtCell(num(0), String(this.one(a[1](c)))).t;
      default: throw new Error(`모르는 함수 ${f}`);
    }
  }
  private full = 0; private seen = new Set<string>();
  once(c: string, s: number) { if (this.seen.has(c)) return 0; this.seen.add(c); return s; }
}

/** 수식이 있는 모든 칸을 다시 계산해 저장한 값과 다른 칸을 모은다 */
export function recheck(sheets: SheetSpec[], exact = false): string[] {
  const k = new Calc(sheets, exact), bad: string[] = [];
  for (const [a, c] of k.cells) if (c.f) {
    try { const v = k.get(a), ok = typeof c.v === 'number' && typeof v === 'number' ? Math.abs(v - c.v) < 1e-6 : String(v) === String(c.v); if (!ok) bad.push(`${a} 저장 ${c.v} 계산 ${v} =${c.f.slice(0, 160)}`); } catch (e) { bad.push(`${a} ${(e as Error).message.slice(0, 120)} =${c.f.slice(0, 160)}`); }
  }
  return bad;
}
