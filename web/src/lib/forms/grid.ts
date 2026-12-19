// 5 예정공정표 · 6 투입계획. 막대는 착공일부터 센 날수(s ~ e 일째)로 저장하고, 화면 · 종이 · 엑셀은 한 칸(unit)마다 나눈 값을 같이 씀
// 저장 모양: start.schedule = { days?, unit?, by?, rows: Row[] } (days · unit 은 손으로 정한 공사일수 · 한 칸의 날수, by 는 'month' 면 년월 기준, Row.amt 는 공종 금액 → 보할 p) · start.input = { men: Row[], gear: Row[] }. 투입계획의 w 는 따라갈 공종(id) 또는 'all'(공사 전체)
import { auto, Block, Cell, val } from './paper';
import { Common, wide } from './common';
import type { Ctx, Tpl } from './parts';

export type Row = { id: string; n: string; p: number; amt?: number; s: number; e: number; v?: Record<string, number>; w?: string; wn?: string };
export const SCHEDULE = 'start.schedule', INPUT = 'start.input';
export const rid = () => Math.random().toString(36).slice(2, 10);
export const newRow = (o: Partial<Row> = {}): Row => ({ id: rid(), n: '', p: 0, s: 0, e: 0, ...o });
const day = (s: string) => Date.parse(s + 'T00:00:00Z') / 864e5;
export const dayCount = (c: Common) => { const n = day(c.end) - day(c.start) + 1; return c.start && c.end && n > 0 && n < 4000 ? n : 0; };
export const dateAt = (c: Common, d: number) => new Date((day(c.start) + d - 1) * 864e5).toISOString().slice(0, 10);
/** 한 칸의 날수. 정하지 않으면 공사일수에 맞춤: 240일까지 10일, 그보다 길면 30일. 칸은 40개까지 */
export const MAXCOL = 40;
export const unitOf = (N: number, want?: number) => (want && want >= 1 && N / want <= MAXCOL ? want : [10, 30, 60].find((u) => N / u <= (u === 10 ? 24 : MAXCOL)) || 120);
export type By = 'day' | 'month';
/** 칸마다 끝나는 날(착공일부터 센 날수). 날수 기준: 10, 20, … 216 · 년월 기준: 달의 마지막 날 */
export const ends = (c: Common, N: number, u: number, by: By = 'day'): number[] => {
  if (by === 'day') return Array.from({ length: Math.ceil(N / u) }, (_, i) => Math.min(N, (i + 1) * u));
  const [y, m] = c.start.split('-').map(Number), out: number[] = []; for (let k = 0; N && (out[k - 1] || 0) < N; k++) out.push(Math.min(N, Date.UTC(y, m + k, 1) / 864e5 - day(c.start))); return out;
};
/** 날이 든 칸 */
export const colOf = (es: number[], d: number) => es.findIndex((x) => d <= x);
type Top = { key: string; t: string; n: number };
/** 머리줄 두 줄. 날수 기준은 달 / 날수, 년월 기준은 해 / 달 */
export function heads(c: Common, es: number[], by: By): { top: Top[]; sub: string[] } {
  if (!c.start) return { top: es.length ? [{ key: '-', t: '공사기간', n: es.length }] : [], sub: es.map(String) };
  const top: Top[] = [], at = es.map((d) => dateAt(c, d));
  at.forEach((x) => { const key = x.slice(0, by === 'month' ? 4 : 7), l = top[top.length - 1]; if (l?.key === key) l.n++; else top.push({ key, t: by === 'month' ? `${key}년` : `${+key.slice(5)}월`, n: 1 }); });
  return { top, sub: by === 'month' ? at.map((x) => `${+x.slice(5, 7)}월`) : es.map(String) };
}

/** 따라갈 공종이 정해진 줄은 그 공종의 기간으로. 공사기간을 벗어난 날은 잘라 냄 */
export function place(rows: Row[], N: number, works: Row[] = []): Row[] {
  return rows.map((r) => { const t = r.w === 'all' ? { s: 1, e: N } : works.find((x) => x.id === r.w) || r, e = Math.min(N, t.e); return { ...r, s: t.s > 0 && t.s <= e ? t.s : 0, e: t.s > 0 && t.s <= e ? e : 0 }; });
}
const fix = (x: number) => +x.toFixed(2);
/** 총량을 칸에 고르게 나눔. 나머지는 마지막 칸에, 사람이 고친 칸은 그대로 두고 남은 만큼만 나눔 */
export function share(r: Row, es: number[], d: number): number[] {
  const n = es.length, out: number[] = Array(n).fill(0); if (!r.s) return out;
  const a = colOf(es, r.s), b = colOf(es, r.e), free: number[] = []; let left = r.p;
  for (let i = a; i <= b; i++) { const v = r.v?.[i]; if (v === undefined) free.push(i); else { out[i] = v; left -= v; } }
  left = Math.max(0, fix(left)); if (!free.length) return out;
  const k = free.length, at = (dd: number) => Math.floor((left / k) * 10 ** dd + 1e-6) / 10 ** dd, dd = d && Math.abs(left * 10 - Math.round(left * 10)) > 1e-6 ? 2 : d, v = at(dd);
  if (!v) { const m = 10 ** dd; free.forEach((i, j) => (out[i] = fix((Math.round((left * m * (j + 1)) / k) - Math.round((left * m * j) / k)) / m))); return out; }      // 칸보다 적은 양은 띄엄띄엄
  free.forEach((i, j) => (out[i] = j === k - 1 ? fix(left - v * (k - 1)) : v)); return out;
}
export function calc(rows: Row[], es: number[], d: number) {
  const n = es.length, cells = rows.map((r) => share(r, es, d)), span = rows.map((r) => (r.s ? [colOf(es, r.s), colOf(es, r.e)] : [-1, -2]) as [number, number]);
  const sum = Array.from({ length: n }, (_, i) => fix(cells.reduce((a, c) => a + c[i], 0))); let t = 0;
  return { n, cells, span, sum, cum: sum.map((x) => (t = fix(t + x))), tot: fix(rows.reduce((a, r) => a + r.p, 0)), off: rows.map((r, i) => !!r.s && Math.abs(cells[i].reduce((a, x) => a + x, 0) - r.p) > 0.001) };
}
export const num = (x: number) => x.toLocaleString('ko-KR', { maximumFractionDigits: 2 });

/** 화면 · 종이 · 엑셀이 같이 쓰는 표 */
export type Part = { key: 'rows' | 'men' | 'gear'; title: string; name: string; qty: string; d: number; unit: string; rows: Row[] };
export function parts(item: string, c: Common, raw: (k: string) => any): { N: number; u: number; by: By; es: number[]; works: Row[]; parts: Part[] } {
  const sch = raw(SCHEDULE) || {}, N = Number(sch.days) || dayCount(c), u = unitOf(N, sch.unit), by: By = sch.by === 'month' && c.start ? 'month' : 'day', es = ends(c, N, u, by), works = place(sch.rows || [], N);
  if (item === SCHEDULE) return { N, u, by, es, works, parts: [{ key: 'rows', title: '예정공정표', name: '공 종', qty: '보할', d: 1, unit: '%', rows: works }] };
  const x = raw(INPUT) || {};
  return { N, u, by, es, works, parts: [{ key: 'men', title: '인력 투입 계획서', name: '구 분', qty: '합계', d: 0, unit: '명', rows: place(x.men || [], N, works) }, { key: 'gear', title: '장비 투입 계획서', name: '구 분', qty: '합계', d: 0, unit: '대', rows: place(x.gear || [], N, works) }] };
}

function table(p: Part, N: number, es: number[], by: By, c: Common): Block {
  const C = (text: string, o: Partial<Cell> = {}): Cell => ({ text, align: 'center', ...o }), pct = p.d ? '%' : '', hd = heads(c, es, by), n = Math.max(1, es.length), g = calc(p.rows, es, p.d), w = 586 / n, small = Math.max(4.6, Math.min(7.5, w / 3.1)), list = p.rows.length ? p.rows : [null];
  const h = Math.max(27, Math.min(40, 300 / list.length)), foot = (name: string, tot: string, a: number[]): { h: number; cells: Cell[] } => ({ h: 21, cells: [C(name, { size: 9.5 }), C(tot, { size: 9.5 }), ...(a.length ? a.map((x) => C(x ? num(x) : '-', { size: small })) : [C('')]), C('')] });
  return { t: 'table', size: 9.5, pad: 1.5, w: [92, 46, ...Array(n).fill(w), 26], rows: [{ cells: [C(p.name, { rs: 2 }), C(p.qty, { rs: 2 }), ...(by === 'month' ? hd.top.map((x) => C(x.t, { cs: x.n, size: x.n > 1 ? 8.5 : small })) : [C(`공 사 기 간 (${N ? `${N}일` : val('')})`, { cs: n, size: 8.5 })]), C('비고', { rs: 2, size: 8.5 })] }, { h: 16, cells: es.length ? hd.sub.map((x) => C(x, { size: small })) : [C('')] },
    ...list.map((r, k) => ({ h, cells: [C(val(r?.n)), C(r?.p ? auto(num(r.p) + pct) : val('')), ...(r?.s ? g.cells[k].map((x, i) => (i >= g.span[k][0] && i <= g.span[k][1] ? C(x ? num(x) : '', { bar: true, size: small }) : C('', { size: small }))) : [C(val(''), { cs: n })]), C('')] })),
    foot('합계', g.tot ? num(g.tot) + pct : '', g.sum), foot('누계', '', g.cum)] };
}
const build = (item: string) => ({ c, raw }: Ctx) => { const x = parts(item, c, raw); return { land: true, blocks: x.parts.filter((p, i) => !i || p.rows.length).flatMap((p, i): Block[] => [...(i ? [{ t: 'page' } as Block] : []), { t: 'title', text: p.title, size: 22, ls: 0.25, after: 12 }, table(p, x.N, x.es, x.by, c),
  ...(item === SCHEDULE ? [{ t: 'flex' }, { t: 'kv', x: 455, lw: 50, size: 11, lh: 1.9, rows: [['주소', val(c.addr)], ['상호', val(c.company)], ['대표이사', `${val(wide(c.ceo))}  (인)`]] }] as Block[] : [])]) }; };
export const schedule: Tpl = { name: '예정공정표', kind: 'grid', fields: [], build: build(SCHEDULE) };
export const input: Tpl = { name: '동원인력 및 장비 투입계획', kind: 'grid', fields: [], build: build(INPUT) };

/** 지난 공사의 줄을 이번 공사기간에 맞춰 옮김. 금액은 그 공사 것이라 두고 보할만 가져옴. 공종 이름이 같으면 그 공종을 따라가게 이음 */
export function fit(rows: Row[], N0: number, N: number, works: Row[] = []): Row[] {
  const k = N0 ? N / N0 : 0, at = (d: number) => Math.min(N, Math.max(1, Math.round(d * k)));
  return rows.map(({ id: _i, v: _v, amt: _a, ...r }) => { const w = r.w === 'all' ? 'all' : works.find((x) => x.n && x.n === r.wn)?.id; return { ...r, id: rid(), w, wn: w && w !== 'all' ? r.wn : undefined, s: r.s && k ? at(r.s - 1) + (r.s > 1 && at(r.s - 1) < N ? 1 : 0) : 0, e: r.s && k ? at(r.e) : 0 }; });
}
/** 금액 → 보할(%). 소수 첫째 자리까지, 나머지는 가장 큰 공종에 더해 100을 맞춤 */
export function percent(a: number[]): number[] {
  const t = a.reduce((s, x) => s + x, 0); if (!t) return a.map(() => 0);
  const out = a.map((x) => Math.round((x / t) * 1000) / 10), top = a.reduce((b, x, i) => (x > a[b] ? i : b), 0);
  out[top] = fix(out[top] + 100 - out.reduce((s, x) => s + x, 0)); return out;
}
/** 금액을 넣은 공종이 하나라도 있으면 보할은 금액으로 정함. 보할이 바뀐 줄은 칸마다 고친 숫자를 버리고 다시 나눔 */
export function priced(rows: Row[]): Row[] {
  if (!rows.some((r) => r.amt)) return rows;
  const p = percent(rows.map((r) => r.amt || 0)); return rows.map((r, i) => (r.p === p[i] ? r : { ...r, p: p[i], v: undefined }));
}
/** 내역서 공종 금액 → 공종 이름과 보할. 금액은 내역서를 볼 수 있는 사람만 보도록 옮기지 않음 */
export function ratios(l: { name: string; amt: number }[]): { n: string; p: number }[] {
  const a = l.filter((x) => x.amt > 0), p = percent(a.map((x) => x.amt));
  return a.map((x, i) => ({ n: x.name.replace(/\s+/g, ' ').replace(/^[\d.\-)\s]+/, '').trim().slice(0, 40) || x.name, p: p[i] })).filter((x) => x.p > 0);
}
