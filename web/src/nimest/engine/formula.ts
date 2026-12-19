// 산출근거에 적은 식 — "(A + 4) × 0.03". 비목은 구분 번호로 적고, 저장할 때는 {비목} 으로 바꿔 번호가 바뀌어도 같은 줄을 가리킨다
const TOK = /\{[^}]+\}|\d[\d,]*(?:\.\d+)?%?|\.\d+%?|[A-Za-z]+|[+\-×÷()]/g;
const clean = (t: string) => t.replace(/[*xX✕]/g, '×').replace(/[/]/g, '÷').replace(/[−–△]/g, '-');
/** 띄어쓰기와 곱하기 · 나누기 모양을 맞춘 글자 (비교용) */
export const canon = (t: string) => clean(t).replace(/\s+/g, '').toUpperCase();
const isRef = (t: string) => t[0] === '{';
const isNum = (t: string) => /^[\d.]/.test(t);
const toks = (f: string) => f.match(TOK) ?? [];

type Node = { v: number } | { k: string } | { op: string; a: Node; b?: Node };
function tree(ts: string[]): Node {
  let i = 0;
  const bad = (m = '식을 읽을 수 없습니다. (A + 4) × 0.03 처럼 적으세요') => { throw new Error(m); };
  const atom = (): Node => {
    const t = ts[i++];
    if (t === undefined) return bad();
    if (t === '-') return { op: 'neg', a: atom() };
    if (t === '(') { const n = sum(); if (ts[i++] !== ')') bad('괄호가 맞지 않습니다'); return n; }
    if (isRef(t)) return { k: t.slice(1, -1) };
    if (isNum(t)) return { v: Number(t) };
    return bad();
  };
  const mul = (): Node => { let a = atom(); while (ts[i] === '×' || ts[i] === '÷') { const op = ts[i++]; if (op === '÷' && !(isNum(ts[i] ?? '') && Number(ts[i]))) bad('나누는 값은 0이 아닌 숫자로 적으세요'); a = { op, a, b: atom() }; } return a; };
  const sum = (): Node => { let a = mul(); while (ts[i] === '+' || ts[i] === '-') { const op = ts[i++]; a = { op, a, b: mul() }; } return a; };
  const n = sum();
  if (i < ts.length) bad();
  return n;
}

/** 적은 글자 → 저장할 식. nos = 구분 번호 → 비목 (이 비목보다 먼저 계산되는 것만) */
export function parseBasis(text: string, nos: Map<string, string>, all: Set<string> = new Set()): { f: string } | { err: string } {
  const t = clean(text), out: string[] = [];
  if (t.replace(TOK, '').trim()) return { err: '식을 읽을 수 없습니다. 구분 번호와 숫자, + − × ÷ 괄호만 쓸 수 있습니다' };
  for (const q of toks(t)) {
    const no = q.toUpperCase(), key = nos.get(no);
    if (key && !isRef(q)) { out.push(`{${key}}`); continue; }
    if (/^[A-Z]+$/.test(no) || all.has(no)) return { err: all.has(no) ? `${no}은(는) 이 비목보다 나중에 정해지는 금액이라 쓸 수 없습니다` : `구분 번호 ${no}이(가) 없습니다` };
    if (isRef(q)) return { err: '식을 읽을 수 없습니다' };
    out.push(isNum(q) ? String(+(Number(q.replace(/[,%]/g, '')) / (q.endsWith('%') ? 100 : 1)).toFixed(10)) : q);
  }
  try { tree(out); } catch (e) { return { err: (e as Error).message }; }
  return { f: out.join(' ') };
}

export function evalBasis(f: string, get: (k: string) => number): number {
  const go = (n: Node): number => {
    if ('v' in n) return n.v;
    if ('k' in n) return get(n.k);
    const a = go(n.a); if (n.op === 'neg') return -a;
    const b = go(n.b!); return n.op === '+' ? a + b : n.op === '-' ? a - b : n.op === '×' ? a * b : a / b;
  };
  const v = go(tree(toks(f)));
  return Number.isFinite(v) ? v : 0;
}
/** "기준 × 요율" 로 끝나는 식이면 기준과 요율로 나눈다 */
export function splitRate(f: string): { base: string; rate: number } | null {
  const t = toks(f), r = t[t.length - 1], x = t[t.length - 2];
  if (x !== '×' || !isNum(r ?? '')) return null;
  const base = t.slice(0, -2);
  let d = 0;
  for (const q of base) { if (q === '(') d++; else if (q === ')') d--; else if (!d && (q === '+' || q === '-')) return null; }
  return { base: base.join(' '), rate: Number(r) };
}
/** 저장한 식 → 화면 글자 */
export const basisText = (f: string, no: (k: string) => string) => toks(f).map((t) => (isRef(t) ? no(t.slice(1, -1)) : t === '-' ? '−' : t)).join(' ').replace(/\( /g, '(').replace(/ \)/g, ')');
/** 저장한 식 → 엑셀 수식 */
export const basisExcel = (f: string, at: (k: string) => string) => toks(f).map((t) => (isRef(t) ? at(t.slice(1, -1)) : t === '×' ? '*' : t === '÷' ? '/' : t)).join('');
