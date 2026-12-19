// 원가계산서 (세로 글자 양식) · 제경비 정산 시트
import { contractKey } from '../model/past';
import { EXTRA_BASE, basisExcel, basisText, evalBasis, floor, splitRate, matKey, sectionAmount, type CostKey, type CostRow, type ExtraBase } from '../engine';
import { INS, noProfitRow, papersOf, subFormula, techShare, type Cells } from '../model/model';
import { FMT_WON, HEAD_FILL, colL, type Cell, type CellObj } from '../xlsx';
import { Book, T0, fx, inp, mergeH, ranges, titleRows, type Built, type Maker } from './core';
import { RATE_KEYS } from './basis';
import { baseId, RED } from './nae';

const V1: Record<string, string> = { 5: '순', 6: '공', 8: '사', 10: '원', 12: '가' };
const INK = '182B2D';
/** 세로 글자(순공사원가 · 재료비 · 노무비 · 경비)를 놓을 줄. 정해 둔 줄을 뺐으면 남은 줄에 고르게 나눈다 */
function letters(tpl: CostRow[]): [Map<string, string>, Map<string, string>] {
  const put = (rows: CostRow[], want: Record<string, string>) => {
    const own = Object.entries(want).map(([no, t]) => [rows.find((r) => r.no === no)?.key, t] as const), out = new Map<string, string>();
    if (own.every(([k]) => k)) { for (const [k, t] of own) out.set(k!, t); return out; }
    const n = rows.length, l = own.length;
    own.forEach(([, t], j) => { const k = rows[n >= l ? Math.floor(((j + 0.5) * n) / l) : Math.floor((j * n) / l)]?.key; if (k) out.set(k, (out.get(k) ?? '') + t); });
    return out;
  };
  const g = (name: string, nos: string[]) => put(tpl.filter((r) => r.group === name), Object.fromEntries(nos.map((n, i) => [n, name[i]])));
  return [put(tpl.filter((r) => r.group), Object.fromEntries(['5', '6', '8', '10', '12'].map((n) => [n, V1[n]]))), new Map([...g('재료비', ['1', '2', '3']), ...g('노무비', ['4', '5', 'B']), ...g('경비', ['9', '17'])])];
}
const isTop = (r: CostRow) => !r.group;
const SUMS = ['A', 'B', 'C', 'D', 'H', 'J', 'L'];
const RT = '0.0###%';

interface Frame { R: Record<string, number>; R2: Record<string, number>; last: number; col: string; calc: (i: number) => string; tail: (label: string, f: string, v: number, z?: string) => void }
/** 양식 틀: 줄 자리를 먼저 정하고 칸을 채운다. two = 한 비목을 두 줄로 */
function frame(b: Book, out: Built, title: string, tpl: CostRow[], heads: [string, number][], o: { jl?: string; two?: boolean; col?: string; mainLow?: boolean }, line: (r: CostRow, R: number, f: Frame) => Cell[], line2?: (r: CostRow, R: number, f: Frame) => Cell[]): Frame {
  const rows = out.spec.rows, n = o.two ? 2 : 1, merges = out.spec.merges = [mergeH(1, 0, 4 + heads.length), mergeH(2, 0, 4 + heads.length), mergeH(3, 0, 3)], w = 4 + heads.length, col = o.col ?? 'E';
  const [L1, L2] = letters(tpl);
  const H: Record<number, number> = { 0: 36, 1: 20, 2: 28 };
  const f: Frame = { R: {}, R2: {}, last: 3 + tpl.length * n, col, calc: (i) => `${col}${3 + tpl.length * n + 3 + i}`, tail: () => {} };
  tpl.forEach((r, i) => { const a = 4 + i * n; f.R[r.key] = a + (o.two && o.mainLow ? 1 : 0); f.R2[r.key] = a + (o.two && !o.mainLow ? 1 : 0); });
  for (const r of tpl) { out.at[`a.${r.key}`] = `${col}${f.R[r.key]}`; if (o.two) out.at[`o.${r.key}`] = `${col}${f.R2[r.key]}`; }
  const blank = Array(w - 1).fill('') as Cell[];
  rows.push([{ v: title, sz: 18, bold: true, align: 'center' }, ...blank], [{ ...fx(b.ref('info', 'name'), b.s.info.name), bold: true }, ...blank]);
  rows.push(['비 목', '', '', '구분', ...heads.map((h) => h[0])].map((t, c): Cell => ({ v: t, bold: true, align: 'center', fill: HEAD_FILL, bd: `${c ? 'l' : 'L'}${c === w - 1 ? 'R' : 'r'}TB`, wrap: true })));
  tpl.forEach((r, i) => {
    const top = isTop(r), ln = top || SUMS.includes(r.no), end = i === tpl.length - 1, a = 4 + i * n;
    const long = r.label.length > 10 || r.label.includes('△'), label = r.key === 'J' ? o.jl ?? '도급액' : r.label;
    const cells = (vals: Cell[], second: boolean, lastLine: boolean): Cell[] => {
      const bt = (soft: boolean) => (lastLine ? (end ? 'B' : ln ? 'b' : soft ? '' : '') : ''), out: Cell[] = [];
      const g = (c: number) => (c === 0 ? 'L' : 'l');
      if (top) { out.push({ v: second ? '' : label, align: long ? 'left' : 'distributed', indent: long ? 5 : 5, bd: 'L' + bt(false) }, { v: '', bd: bt(false) }, { v: '', bd: 'r' + bt(false) }); }
      else {
        const v1 = second ? '' : L1.get(r.key) ?? '', v2 = second ? '' : L2.get(r.key) ?? '', vb = r.no === 'C' ? bt(false) : '';
        out.push({ v: v1, align: 'center', bd: g(0) + vb }, { v: v2, align: 'center', bd: 'l' + (r.total ? bt(false) : '') }, { v: second ? '' : label, align: long ? 'left' : 'distributed', bd: 'lr' + bt(false) });
      }
      out.push({ v: second ? '' : r.no, align: 'center', bd: 'lr' + bt(false) });
      vals.forEach((v, j) => { const x: CellObj = typeof v === 'object' && v ? v : { v: v ?? '' }; out.push({ z: FMT_WON, ...x, align: x.align ?? (typeof x.v === 'string' && !x.f ? 'left' : undefined), bd: 'l' + (j === vals.length - 1 ? 'R' : 'r') + bt(true), ...(r.key === 'J' || r.key === 'L' ? { bold: true } : {}) }); });
      return out;
    };
    const main = line(r, f.R[r.key], f), alt = line2?.(r, f.R2[r.key], f);
    if (alt) { const [x, y] = o.mainLow ? [alt, main] : [main, alt]; rows.push(cells(x, false, false), cells(y, true, true)); for (const c of top ? [] : [2, 3]) merges.push({ s: { r: a - 1, c }, e: { r: a, c } }); if (top) merges.push({ s: { r: a - 1, c: 0 }, e: { r: a, c: 2 } }, { s: { r: a - 1, c: 3 }, e: { r: a, c: 3 } }); }
    else { rows.push(cells(main, false, true)); if (top) merges.push(mergeH(a, 0, 3)); }
    for (let k = 0; k < n; k++) H[a - 1 + k] = o.two ? 13 : 20;
  });
  Object.assign(out.spec, { free: true, widths: [4, 4, 30, 6, ...heads.map((h) => h[1])], heights: H, landscape: false, onePage: true, area: { rows: f.last, cols: w }, head: [2], margins: [0.5, 0.5, 0.6, 0.5] });
  out.more = { tpl, two: !!o.two };
  f.tail = (label, g, v, z) => { if (rows.length === f.last) rows.push([], ['', '', { v: '계산 칸 (인쇄되지 않음)', color: '55666A' }]); const r: Cell[] = ['', '', { v: label, color: '55666A' }, '']; const c = colIdx(col); while (r.length < c) r.push(''); r.push(fx(g, v, { z: z ?? '#,##0;"△"#,##0;0', color: '55666A' })); rows.push(r); };
  return f;
}
const colIdx = (c: string) => c.charCodeAt(0) - 65;

/** 비목 → 금액 수식. A(비목) 은 이 시트의 금액 칸, r(비목) 은 요율 칸 */
interface Ctx { A: (k: string) => string; r: (k: keyof typeof RB) => string; R: Record<string, number> }
const RB = { il: 1, ind: 1, emp: 1, health: 1, pension: 1, care: 1, retire: 1, machGuar: 1, safety: 1, env: 1, subGuar: 1, etc: 1, gen: 1, profit: 1, vat: 1 } as const;
function formula(k: string, { A, r, R }: Ctx): string | null {
  const all = () => `(${A('A')}+${A('dl')}+${A('exp')})`;
  // 두 줄 양식에서는 한 줄 걸러 더한다
  const sum = (prev: string, to: string) => `SUM(${ranges(A(to).replace(/\d+$/, ''), Object.values(R).filter((v) => v > (R[prev] ?? 0) && v < R[to]).sort((x, y) => x - y)).join(',')})`;
  switch (k) {
    case 'A': return sum('', 'A');
    case 'il': return T0(`${A('dl')}*${r('il')}`);
    case 'B': return `${A('dl')}+${A('il')}`;
    case 'ind': case 'emp': return T0(`${A('B')}*${r(k)}`);
    case 'health': case 'pension': case 'retire': return T0(`${A('dl')}*${r(k)}`);
    case 'care': return T0(`${A('health')}*${r('care')}`);
    case 'machGuar': case 'env': case 'subGuar': return T0(`${all()}*${r(k)}`);
    case 'safety': return T0(`(${A('A')}+${A('dl')})*${r('safety')}`);
    case 'etc': return T0(`(${A('A')}+${A('B')})*${r('etc')}`);
    case 'C': return sum('B', 'C');
    case 'D': return `${A('A')}+${A('B')}+${A('C')}`;
    case 'gen': return T0(`${A('D')}*${r('gen')}`);
    default: return null;
  }
}

/** 도급 · 설계 · 변경 · 차수 · 기성 · 하도급 원가계산서의 금액 · 요율 · 근거 칸 */
function filler(b: Book, f: Frame, o: {
  doc: { get: (k: string) => number; rows: CostRow[]; total0: number; adj: number }; nae: string; rate: 'r0' | 'r';
  fixed?: string; tech: () => string; round?: number; goal?: (J0: string) => string; goalV?: number;
  /** 이윤을 요율 대신 정하는 식 (하도급대상 이윤 × 하도급률) */
  profit?: { label: string; f: string; rate: Cell; basis: string };
  override?: (r: CostRow) => { amt: Cell; rate?: Cell; basis?: Cell } | null; rateCol?: string;
}): { fill: (r: CostRow, R: number) => [Cell, Cell, Cell]; finish: () => void } {
  const s = b.s, col = f.col, A = (k: string) => (f.R[k] ? `${col}${f.R[k]}` : '0'), G = o.doc.get, RC = o.rateCol ?? 'F';
  const rows = o.doc.rows, on = (k: string) => rows.find((r) => r.key === k)?.amount !== null && !!f.R[k], rv = o.rate === 'r0' ? b.m.R0 : b.m.R;
  const after = rows.filter((r) => r.extra && !r.group && f.R[r.key]), np = rows.filter((r) => r.sheet && r.basis?.includes('이윤 제외') && r.amount !== null && f.R[r.key]);
  const calc = f.calc, mk0 = matKey(b.m.design.cost);
  const ctx: Ctx = { A, r: (k) => `${RC}${f.R[k]}`, R: f.R };
  const manual = o.round ? `TRUNC(${o.round}/(1+${ctx.r('vat')}),0)` : '', mv = o.round ? floor(o.round / (1 + rv.vat)) : 0;
  const fp = rows.find((r) => r.key === 'profit')?.formula, xl = (r: CostRow) => { const q = splitRate(r.formula!); return q ? T0(`${basisExcel(q.base, A)}*${RC}${f.R[r.key]}`) : T0(basisExcel(r.formula!, A)); };
  const P = o.profit ? o.profit.f : fp ? xl(rows.find((r) => r.key === 'profit')!) : T0(`(${A('B')}+${A('C')}+${A('gen')}${np.map((r) => `-${A(r.key)}`).join('')})*${ctx.r('profit')}`);
  const rest = [A('D'), A('gen'), ...(f.R.tech ? [A('tech')] : []), ...(f.R.waste ? [A('waste')] : []), ...after.map((r) => A(r.key))].join('+');
  const p0 = G('profit') - o.doc.adj, pv = p0 + mv, H0 = G('H') - o.doc.adj;
  const finish = () => {
    if (!o.goal) return;
    const h0 = H0 + mv, j0 = o.doc.total0, goal = o.goalV ?? G('J');
    f.tail(o.profit?.label ?? '요율로 계산한 이윤', P + (manual ? `+${manual}` : ''), pv);
    f.tail('계산한 총원가', `${rest}+${calc(0)}`, h0);
    f.tail('계산한 도급액', `${calc(1)}+${T0(`${calc(1)}*${ctx.r('vat')}`)}`, j0);
    f.tail('맞출 도급액', o.goal(calc(2)), goal);
    f.tail('이윤 단수정리', `ROUND(${calc(3)}/(1+${ctx.r('vat')}),0)-${calc(1)}`, G('H') - h0);
  };
  const rateCell = (k: string): Cell => (RATE_KEYS.includes(k as never) ? fx(b.ref('info', `${o.rate}.${k}`), rv[k as keyof typeof rv], { z: RT }) : '');
  const text = (r: CostRow): Cell => {
    const t = r.basis ?? '', m = /^(.* × )[\d.]+(.*)$/.exec(t), R = f.R[r.key];
    const q = r.formula ? splitRate(r.formula) : null;
    if (r.formula && r.key !== 'profit') { const e = q && !r.sheet ? /^(.* × )[\d.]+$/.exec(t) : null; return e ? fx(`"${e[1]}"&${RC}${R}`, `${e[1]}${q!.rate}`) : t; }
    if (r.key === 'profit') {
      const whole = r.formula && !q ? basisText(r.formula, (z) => rows.find((y) => y.key === z)?.no ?? '0') : '', pre = `${/^(.* × )[\d.]+/.exec(t)?.[1] ?? '(B + C + E) × '}`, base = o.profit ? `"${o.profit.basis}"` : whole ? `"${whole}"` : `"${pre}"&${RC}${R}`, v0 = o.profit?.basis || whole || `${pre}${q?.rate ?? rv.profit}`;
      const man = manual ? ` + TRUNC(${o.round!.toLocaleString()} ÷ ${1 + rv.vat})` : '';
      if (!o.goal) return fx(`${base}${man ? `&"${man}"` : ''}`, v0 + man);
      const d = calc(4), adj = o.doc.adj - mv;
      return fx(`${base}${man ? `&"${man}"` : ''}&IF(${d}=0,"",IF(${d}<0," − "," + ")&TEXT(ABS(${d}),"#,##0")&" (단수정리)")`, v0 + man + (adj ? `${adj < 0 ? ' − ' : ' + '}${Math.abs(adj).toLocaleString('en-US')} (단수정리)` : ''));
    }
    if (r.key === 'vat') return o.goal ? 'J − H' : fx(`"H × "&${RC}${R}`, `H × ${rv.vat}`);
    if (r.key === 'J') return '(H + I)';
    if (r.fixed) return '설계가 고정';
    if (m && !m[2] && RATE_KEYS.includes(r.key as never) && r.key !== 'subGuar') return fx(`"${m[1]}"&${RC}${R}`, `${m[1]}${rv[r.key as keyof typeof rv]}`);
    return t;
  };
  const fill = (r: CostRow, R: number): [Cell, Cell, Cell] => {
    const k = r.key as string, v = G(k), mk = (g: string): Cell => fx(g, v);
    const ov = o.override?.(r);
    if (r.pinned && !ov) return [inp(v), '', r.basis ?? ''];
    let amt: Cell = 0, rate: Cell = r.amount === null || SUMS.includes(r.no) || (k === 'vat') ? '' : rateCell(k), basis: Cell = r.amount === null ? '' : text(r);
    if (k === 'vat') rate = rateCell(k);
    if (k === 'profit' && o.profit) rate = o.profit.rate;
    const fq = r.formula ? splitRate(r.formula) : null;
    if (r.formula && !ov) rate = fq ? inp(fq.rate, { z: '0.0####%' }) : '';
    if (ov) { amt = ov.amt; if (ov.rate !== undefined) rate = ov.rate; if (ov.basis !== undefined) basis = ov.basis; }
    else if (k === 'profit') amt = mk(o.goal ? `${calc(0)}+${calc(4)}` : P + (manual ? `+${manual}` : ''));
    else if (r.formula) amt = fx(xl(r), v);
    else if (k === 'H') amt = mk([A('D'), A('gen'), A('profit'), ...(f.R.tech ? [A('tech')] : []), ...(f.R.waste ? [A('waste')] : []), ...after.map((x) => A(x.key))].join('+'));
    else if (k === 'vat') amt = mk(o.goal ? `${calc(3)}-${A('H')}` : T0(`${A('H')}*${RC}${R}`));
    else if (k === 'J') amt = mk(`${A('H')}+${A('vat')}`);
    else if (k === 'L') amt = mk(`${A('J')}+${A('supplied')}`);
    else if (k === mk0) amt = fx(b.ref(o.nae, 'main.m'), v);
    else if (k === 'dl') amt = fx(b.ref(o.nae, 'main.l'), v);
    else if (k === 'exp') amt = fx(b.ref(o.nae, 'main.e'), v);
    else if (k === 'supplied' || k === 'waste') amt = b.has(o.nae, `${k}.t`) ? fx(b.ref(o.nae, `${k}.t`), v) : 0;
    else if (k === 'tech') amt = fx(o.tech(), v);
    else if (r.amount === null || !on(k)) amt = 0;
    else if (r.fixed && o.fixed) amt = fx(b.ref(o.fixed, `a.${k}`), v);
    else if (r.sheet) amt = fx(b.ref(o.nae, `${k.slice(2)}.at`), v);
    else if (r.extra) {
      const x = s.extraCost?.find((e) => `x:${e.id}` === k);
      if (x && x.rate !== undefined && x.amount === undefined) {
        const B: Record<ExtraBase, string> = { A: A('A'), dl: A('dl'), B: A('B'), exp: A('exp'), 'A+dl': `(${A('A')}+${A('dl')})`, 'A+dl+exp': `(${A('A')}+${A('dl')}+${A('exp')})`, 'A+B': `(${A('A')}+${A('B')})`, 'A+B+C': A('D'), D: A('D'), 'D+gen': `(${A('D')}+${A('gen')})` };
        rate = inp(x.rate, { z: '0.0####%' }); amt = fx(T0(`${B[x.base ?? 'A+B']}*${RC}${R}`), v);
      } else amt = inp(v);
    } else if (k === 'safety' && (r.safety?.base || r.safety?.supplied)) {
      const q = `(${A('A')}+${A('dl')})`, rr = `${RC}${R}`, sup = r.safety.supplied ? (b.has(o.nae, 'supplied.m') ? b.ref(o.nae, 'supplied.m') : '0') : '';
      amt = fx(sup ? `MIN(${T0(`(${A('A')}+${A('dl')}+${sup}/1.1)*${rr}+${r.safety.base}`)},${T0(`(${q}*${rr}+${r.safety.base})*1.2`)})` : T0(`${q}*${rr}+${r.safety.base}`), v);
    } else { const g = formula(k, ctx); amt = g ? fx(g, v) : 0; }
    return [amt, rate, basis];
  };
  return { fill, finish };
}
const H3: [string, number][] = [['금 액', 17], ['요율', 9], ['산 출 근 거', 36]];
const cut = (J: string) => `IF(ROUNDDOWN(${J},-5)=0,${J},ROUNDDOWN(${J},-5))`;

export const costDoc: Maker = (b, out, id) => {
  const k = id.slice(5), { m, s } = b, tech = () => b.ref('info', 'tech');
  if (k === 'design' || k === 'start') {
    const d = m[k], own = m.w.pin[k] ?? {}, goal = k === 'start' && m.w.contractJ ? () => b.ref('info', 'contractJ') : own.J !== undefined ? () => String(own.J) : undefined;
    run(b, out, '원가계산서', d.cost.rows, {}, { doc: d.cost as never, nae: `nae:${k}`, rate: k === 'design' ? 'r0' : 'r', fixed: k === 'start' ? 'cost:design' : undefined, tech, round: goal || own.profit !== undefined ? 0 : s.roundAdj?.[k] ?? 0, goal });
  } else if (k.startsWith('phase') || k.startsWith('round')) {
    const i = Number(k.slice(5)), ph = k[0] === 'p', d = ph ? m.phases[i] : m.rounds[i], whole = ph ? m.contract : m.rounds[i].contract, wid = ph ? `nae:${contractKey(s)}` : baseId(m.rounds[i].base), me = `nae:${k}`;
    const share = () => { const w = sectionAmount(whole.sheet, 'waste').t ? 'waste.t' : 'main.t'; return techShare(m.w.tech, d.sheet, whole.sheet) && b.has(me, w) ? T0(`${tech()}*${b.ref(me, w)}/${b.ref(wid, w)}`) : '0'; };
    run(b, out, '원가계산서', d.cost.rows, { jl: ph ? '도급액' : '기성액' }, { doc: d.cost as never, nae: me, rate: 'r', tech: share, goal: !ph && m.w.pin[k]?.J !== undefined ? () => String(m.w.pin[k].J) : undefined });
  }
};
function run(b: Book, out: Built, title: string, tpl: CostRow[], o: { jl?: string }, x: Parameters<typeof filler>[2]) {
  let x0: ReturnType<typeof filler> | null = null;
  frame(b, out, title, tpl, H3, o, (r, R, fr) => (x0 ??= filler(b, fr, x)).fill(r, R));
  x0!.finish();
  if (x.goal) out.at.adj = `E${3 + tpl.length + 3 + 4}`;
}
/** 도급(설계) 이윤 단수조정 × (하도급 순공사원가 ÷ 도급(설계) 순공사원가) */
const shareOf = (b: Book, D: string, k: 'start' | 'design' = 'start') => {
  const n = b.s.roundAdj?.[k], cid = `cost:${k}`, adj = b.has(cid, 'adj') ? b.ref(cid, 'adj') : b.m[k].cost.adj && n ? `TRUNC(${n}/(1+${b.ref('info', k === 'start' ? 'r.vat' : 'r0.vat')}),0)` : '0', D0 = b.ref(cid, 'a.D');
  return `IF(${D0}=0,0,${T0(`${adj}*${D}/${D0}`)})`;
};

/** 변경 원가계산서 — 당초와 변경을 두 줄로 */
export const costChange: Maker = (b, out) => {
  const { m, m: { w: { look } } } = b, c = m.change.cost, st = new Map(m.start.cost.rows.map((r) => [r.key, r]));
  const low = look.up === 'b', redMain = low ? !look.upRed : look.upRed;
  const paint = (cs: Cell[], red: boolean): Cell[] => (!red ? cs : cs.map((v) => (v === '' ? '' : typeof v === 'object' && v ? { ...v, color: RED } : { v: v ?? '', color: RED })));
  let x0: ReturnType<typeof filler> | null = null;
  frame(b, out, '원가계산서 (변경)', c.rows, H3, { two: true, mainLow: low }, (r, R, fr) => paint((x0 ??= filler(b, fr, { doc: c as never, nae: 'nae:change', rate: 'r', fixed: 'cost:start', tech: () => b.ref('info', 'tech'), goal: (J) => (m.w.pin.change?.J !== undefined ? String(m.w.pin.change.J) : cut(J)) })).fill(r, R), redMain),
    (r) => {
      const o = st.get(r.key), v = o?.amount ?? 0, at = b.get('cost:start').at[`a.${r.key}`], q = `'${b.get('cost:start').spec.name}'!`, x = at?.replace(/^[A-Z]+/, '');
      const src = b.get('cost:start').spec.rows[Number(x) - 1], rt = src?.[5], bs = src?.[6], cp = (y: Cell, l: string): Cell => (typeof y === 'object' && y && y.v !== '' && y.v !== undefined ? { ...(y.f ? { f: `${q}${l}${x}` } : {}), v: y.v, ...(y.z ? { z: y.z } : {}) } : '');
      return paint([at ? fx(`${q}${at}`, v) : 0, cp(rt, 'F'), cp(bs, 'G')], !redMain);
    });
  x0!.finish();
};

const val = (c: Cells, k: string) => c[k] ?? 0;
/** 원하도급 대비 원가계산서 — 도급액 · 하도급대상액 · 하도급액 · 하도급률. cost:dcmpN 은 설계가 대비 — 하도급대상액(설계)을 계산하고 도급 · 하도급은 끌어온다 */
export const costCmp: Maker = (b, out, id) => {
  const des = id.startsWith('cost:dcmp'), side = des ? 'design' as const : 'start' as const, k = Number(id.replace(/\D/g, '')), { m } = b, x = m.subs[k], st = m.start.cost, sc = m[side].cost, T = des ? x.P : x.T, key0 = des ? 'p' : 't', ratio = new Set<string>(x.fees.filter((f) => f.ratio).map((f) => f.key)), none = new Set<string>(x.fees.filter((f) => x.mode(f.key) === 'none').map((f) => f.key)), aft = st.rows.filter((r) => !r.group && ratio.has(r.key)), np = st.rows.filter((r) => ratio.has(r.key) && noProfitRow(r)), info = (q: string) => b.ref('info', `${des ? 'r0' : 'r'}.${q}`);
  for (const r of st.rows) { out.at[`${key0}.${r.key}`] = ''; }
  // 요율 이윤과 단수조정 몫 (하도급대상 원가계산서의 산출근거에 쓴다)
  out.at.raw = `F${3 + st.rows.length + 3}`; out.at.part = `F${3 + st.rows.length + 6}`;
  const f = frame(b, out, `원가계산서 (원하도급 대비${des ? ', 설계가 대비' : ''}, ${x.vendor})`, st.rows, des ? [['도급액', 16], ['하도급대상액\n(설계)', 16], ['하도급대상액\n(도급)', 16], ['하도급액', 16], ['대비\n(설계)', 10], ['대비\n(도급)', 10]] : [['도급액', 17], ['하도급대상액', 17], ['하도급액', 17], ['하도급률', 11]], {}, (r, R, fr) => {
    if (r === st.rows[0]) for (const q of st.rows) { out.at[`${key0}.${q.key}`] = `F${fr.R[q.key]}`; if (des) out.at[`t.${q.key}`] = `G${fr.R[q.key]}`; out.at[`s.${q.key}`] = `${des ? 'H' : 'G'}${fr.R[q.key]}`; }
    const key = r.key as string, A = (q: string) => (fr.R[q] ? `F${fr.R[q]}` : '0'), c = (i: number) => `F${fr.last + 3 + i}`;
    let t = '0';
    const nae = b.get(`nae:${side}`), rows = [...x.has].map((i) => Number(nae.at[`${i}.q`].slice(1))).sort((p, q) => p - q), from = (col: string) => { const q = `'${nae.spec.name}'!`, l = rows.map((n) => `${q}${col}${n}`); const out: string[] = []; for (let i = 0; i < rows.length;) { let j = i; while (rows[j + 1] === rows[j] + 1) j++; out.push(i === j ? l[i] : `${q}${col}${rows[i]}:${col}${rows[j]}`); i = j + 1; } return out.length ? `SUM(${out.join(',')})` : '0'; };
    if (key === matKey(st)) t = from('J'); else if (key === 'dl') t = from('H'); else if (key === 'exp') t = from('L');
    else if (none.has(key)) t = '0';
    else if (ratio.has(key)) {
      // 반영하지 않는 비목은 칸이 0이라, 다른 비목의 기준으로 쓸 때는 식을 풀어 넣는다
      const at = (q: string): string => (none.has(q) && ratio.has(q) ? `(${raw(q)})` : A(q)), main0 = b.ref(`nae:${side}`, 'main.t'), dir0 = `(${A('A')}+${A('dl')}+${A('exp')})`;
      const raw = (q: string): string => {
        const g = subFormula(b.s, m.w, des ? m.R0 : m.R, q, side), y = sc.rows.find((z) => z.key === q);
        if (!g) return `IF(${main0}=0,0,${T0(`${des ? b.ref('cost:design', `a.${q}`) : `E${fr.R[q]}`}*${dir0}/${main0}`)})`;
        const rate = g.rateOf ? info(g.rateOf) : g.rate === undefined ? '' : y?.rate && !y.formula ? b.ref(`cost:${side}`, `a.${q}`).replace(/E(\d+)$/, 'F$1') : String(g.rate);
        const e = T0(`${basisExcel(g.base, at)}${rate ? `*${rate}` : ''}${g.add ? `+${g.add}` : ''}`);
        return g.add || g.own ? `IF(${dir0}=0,0,${e})` : e;
      };
      t = raw(key);
    }
    else if (['A', 'il', 'B', 'env', 'etc', 'C', 'D', 'gen'].includes(key)) t = formula(key, { A, r: (q) => info(q), R: fr.R })!;
    else if (key === 'profit') t = `${c(0)}+${c(2)}-${c(1)}`; else if (key === 'H') t = [A('D'), A('gen'), A('profit'), ...aft.map((y) => A(y.key))].join('+'); else if (key === 'vat') t = x.goal && !des ? `${b.ref('info', `v${k}.goal`)}-${A('H')}` : T0(`${A('H')}*${info('vat')}`); else if (key === 'J') t = `${A('H')}+${A('vat')}`; else if (key === 'L') t = A('J');
    const s = val(x.S, key), tv = val(T, key);
    if (des) {
      const t2 = val(x.T, key), pc = (c: string, v: number) => fx(`IF(${c}${R}=0,"",H${R}/${c}${R})`, v ? s / v : '', { z: '0.00%', align: 'right' });
      return [fx(b.ref('cost:start', `a.${key}`), st.get(r.key)), t === '0' ? 0 : fx(t, tv), fx(b.ref(`cost:cmp${k}`, `t.${key}`), t2), b.has(`cost:sub${k}`, `a.${key}`) ? fx(b.ref(`cost:sub${k}`, `a.${key}`), s) : 0, pc('F', tv), pc('G', t2)];
    }
    return [fx(b.ref('cost:start', `a.${key}`), st.get(r.key)), t === '0' ? 0 : fx(t, tv), fr.R[key] && b.has(`cost:sub${k}`, `a.${key}`) ? fx(b.ref(`cost:sub${k}`, `a.${key}`), s) : 0, fx(`IF(F${R}=0,"",G${R}/F${R})`, tv ? s / tv : '', { z: '0.00%', align: 'right' })];
  });
  const A = (q: string) => (f.R[q] ? `F${f.R[q]}` : '0'), c = (i: number) => `F${f.last + 3 + i}`, u = b.ref('info', `v${k}.trunc`), p0 = T.profit - T.adj;
  f.col = 'F';
  const tail = (l: string, g: string, v: number) => { const rows = out.spec.rows; if (rows.length === f.last) rows.push([], ['', '', { v: `하도급대상액${des ? ' (설계)' : ''} 계산 칸 (인쇄되지 않음)`, color: '55666A' }]); rows.push(['', '', { v: l, color: '55666A' }, '', '', fx(g, v, { z: FMT_WON, color: '55666A' })]); };
  tail('요율로 계산한 이윤', T0(`(${A('B')}+${A('C')}+${A('gen')}${np.map((r) => `-${A(r.key)}`).join('')})*${info('profit')}`) + `+${c(3)}`, p0);
  tail('계산한 공급가액', [A('D'), A('gen'), c(0), ...aft.map((r) => A(r.key))].join('+'), T.H - T.adj);
  tail(des ? '공급가액' : '맞춘 공급가액', des ? c(1) : x.goal ? `ROUND(${b.ref('info', `v${k}.goal`)}/(1+${info('vat')}),0)` : `TRUNC(${c(1)}/${u},0)*${u}`, T.H);
  tail(`${des ? '설계' : '도급'} 이윤 단수조정 × 순공사원가 비율`, shareOf(b, A('D'), side), T.part);
};

/** 하도급 원가계산서 */
export const costSub: Maker = (b, out, id) => {
  const k = Number(id.slice(8)), { m } = b, x = m.subs[k], S = x.S, cid = `cost:cmp${k}`, rate = b.abs('info', `v${k}.rate`);
  const fee = new Set<string>(x.fees.map((f) => f.key)), rows = m.start.cost.rows.filter((r) => (!r.extra && !r.sheet) || (fee.has(r.key) && x.mode(r.key) !== 'none'));
  const last = Math.max(18, ...rows.filter((r) => r.group === '경비' && r.key !== 'C').map((r) => Number(r.no))), aft = rows.filter((r) => r.extra && !r.group);
  const tpl = rows.map((r): CostRow => ({ ...r, ...r.def, amount: S[r.key] ?? null, fixed: false, pinned: false, formula: undefined, safety: undefined, ...(r.key === 'C' ? { basis: `(6 ~ ${last})` } : r.key === 'H' ? { basis: `(D + E + F${aft.map((y) => ` + ${y.no}`).join('')})` } : r.key === 'profit' ? { basis: '하도급대상액 × 하도급률' } : {}) }));
  const doc = { get: (q: string) => S[q] ?? 0, rows: tpl, total0: S.J0, adj: S.adj };
  run(b, out, `하도급 원가계산서 (${x.vendor})`, tpl, { jl: '하도급액' }, {
    doc, nae: `nae:sub${k}`, rate: 'r', tech: () => '0', profit: { label: '하도급대상 이윤 × 하도급률', f: T0(`${b.ref(cid, 't.profit')}*${rate}`), rate: fx(rate, x.rate, { z: '0.###%' }), basis: '하도급대상액 × 하도급률' },
    goal: (J) => x.goalS ? b.ref('info', `v${k}.goalS`) : `IF(ROUNDDOWN(${J},-5)*100<${b.ref(cid, 't.J')}*82,ROUNDUP(${J},-5),ROUNDDOWN(${J},-5))`,
    override: (r) => {
      const q = r.key as CostKey;
      if (q === 'tech' || q === 'waste' || q === 'supplied') return { amt: 0, rate: '', basis: '' };
      if (!fee.has(q)) return q === 'subGuar' || q === 'perfGuar' ? { amt: 0, rate: '', basis: '' } : null;
      const md = x.mode(q), own = x.own(q);
      if (md === 'none') return { amt: 0, rate: '', basis: '원도급 부담' };
      if (own !== undefined) return { amt: inp(own), rate: '', basis: '직접 입력' };
      if (md === 'fix') return { amt: fx(T0(`${b.ref(cid, `t.${q}`)}*${rate}`), S[q]), rate: fx(rate, x.rate, { z: '0.###%' }), basis: '하도급대상액 × 하도급률' };
      return null;
    },
  });
  // 하도급사에 주는 것: 하도급대상액 · 하도급률이 적힌 산출근거와 그 요율을 비우고, 인쇄되지 않는 계산 칸도 뺌
  if (m.w.give) { const rows = out.spec.rows; rows.forEach((r) => r.forEach((c, i) => { if (/하도급대상|하도급률/.test(String(typeof c === 'object' && c ? c.v : c ?? ''))) { const own = typeof c === 'object' && c ? c : {}, prev = r[i - 1]; r[i] = { ...own, f: undefined, v: '' }; if (typeof prev === 'object' && prev && typeof prev.v === 'number' && Math.abs(prev.v - x.rate) < 1e-9) r[i - 1] = { ...prev, f: undefined, v: '' }; } })); if (out.spec.area) rows.length = out.spec.area.rows; }
};

/** 하도급대상 원가계산서 — cost:dobjN 설계 단가 · 요율, cost:tobjN 도급 단가 · 요율. 금액은 대비 원가계산서의 하도급대상액 */
export const costObj: Maker = (b, out, id) => {
  const des = id.startsWith('cost:dobj'), side = des ? 'design' as const : 'start' as const, k = Number(id.replace(/\D/g, '')), { m } = b, x = m.subs[k], V = des ? x.P : x.T, R0 = des ? m.R0 : m.R, r0 = des ? 'r0' : 'r', cid = des ? `cost:dcmp${k}` : `cost:cmp${k}`, p = des ? 'p' : 't', src = m[side].cost;
  const fee = new Map<string, boolean>(x.fees.map((f) => [f.key, f.ratio])), off = (q: string) => fee.has(q) && x.mode(q as CostKey) === 'none';
  const rows = m.start.cost.rows.filter((r) => (!r.extra && !r.sheet) || (fee.has(r.key) && !off(r.key))), no = (q: string) => rows.find((y) => y.key === q)?.no ?? m.start.cost.rows.find((y) => y.key === q)?.no ?? '0';
  const last = Math.max(18, ...rows.filter((r) => r.group === '경비' && r.key !== 'C').map((r) => Number(r.no))), aft = rows.filter((r) => r.extra && !r.group), np = rows.filter(noProfitRow);
  const tpl = rows.map((r): CostRow => ({ ...r, ...r.def, amount: V[r.key] ?? null }));
  frame(b, out, `하도급대상 원가계산서 (${des ? '설계' : '도급'}, ${x.vendor})`, tpl, H3, { jl: '하도급대상액' }, (r, R) => {
    const q = r.key as string, v = V[q] ?? 0, amt = q === 'tech' || q === 'waste' || q === 'supplied' ? 0 : fx(b.ref(cid, `${p}.${q}`), v);
    if (off(q)) return [0, '', '원도급 부담'];
    if (amt === 0 || ((q === 'subGuar' || q === 'perfGuar') && !fee.has(q))) return [0, '', ''];
    if (q === 'C') return [amt, '', `(6 ~ ${last})`];
    if (q === 'H') return [amt, '', `(D + E + F${aft.map((y) => ` + ${y.no}`).join('')})`];
    if (q === 'L') return [amt, '', '(J + K)'];
    const g = fee.get(q) ? subFormula(b.s, m.w, R0, q, side) : null, y = src.rows.find((z) => z.key === q), key = g ? g.rateOf : RATE_KEYS.includes(q as never) ? (q as keyof typeof R0) : undefined;
    if (fee.get(q) && !g) return [amt, '', '직접공사비 비율'];
    if (!key && g?.rate === undefined) return [amt, '', g ? basisText(g.base, no) : r.def?.basis ?? ''];
    // 요율 칸을 바꾸면 산출근거의 숫자도 같이 바뀌게 한다
    const n = key ? R0[key] : g!.rate!, rate = key ? fx(b.ref('info', `${r0}.${key}`), n, { z: RT }) : y?.rate && !y.formula ? fx(b.ref(`cost:${side}`, `a.${q}`).replace(/E(\d+)$/, 'F$1'), n, { z: '0.0####%' }) : inp(n, { z: '0.0####%' });
    if (q === 'vat') return des || !x.goal ? [amt, rate, fx(`"H × "&F${R}`, `H × ${n}`)] : [amt, rate, 'J − H'];
    const pre = g ? basisText(g.base, no) : q === 'profit' ? `(B + C + E${np.map((z) => ` − ${z.no}`).join('')})` : /^(.*) × [\d.]+/.exec(r.def?.basis ?? '')?.[1] ?? '', post = g?.add ? ` + ${g.add.toLocaleString('en-US')}` : '', t = `"${pre} × "&F${R}${post ? `&"${post}"` : ''}`;
    if (q !== 'profit') return [amt, rate, fx(t, `${pre} × ${n}${post}`)];
    const d = `(E${R}-${b.ref(cid, 'raw')}+${b.ref(cid, 'part')})`, adj = V.adj + V.part;
    return [amt, rate, fx(`${t}&IF(${d}=0,"",IF(${d}<0," − "," + ")&TEXT(ABS(${d}),"#,##0")&" (단수정리)")`, `${pre} × ${n}${adj ? `${adj < 0 ? ' − ' : ' + '}${Math.abs(adj).toLocaleString('en-US')} (단수정리)` : ''}`)];
  });
};

/** 직접시공 원가계산서 — 직접시공금액 = 도급액 − 하도급대상액 */
export const costDir: Maker = (b, out) => {
  const { m } = b, st = m.start.cost;
  frame(b, out, '원가계산서 (직접시공)', st.rows, [['도급액', 20], ['직접시공금액', 20], ['하도급대상액', 20]], {}, (r, R, fr) => {
    if (r === st.rows[0]) for (const q of st.rows) { out.at[`d.${q.key}`] = `F${fr.R[q.key]}`; out.at[`t.${q.key}`] = `G${fr.R[q.key]}`; }
    const a = st.get(r.key), zero = ['supplied'].includes(r.key), t = r.key === 'L' ? m.T.J ?? 0 : m.T[r.key] ?? 0;
    return [fx(b.ref('cost:start', `a.${r.key}`), a), fx(`E${R}-G${R}`, a - (zero ? 0 : t)), zero || !m.subs.length ? 0 : fx(m.subs.map((_, k) => b.ref(`cost:cmp${k}`, `t.${r.key}`)).join('+'), t)];
  });
};

/** 준공 원가계산서 — 제경비는 정산 시트의 준공 금액, 끝수는 이윤에서 */
export const costEnd: Maker = (b, out) => {
  const { m, m: { end, w, change } } = b, V = end.V, set = new Map(end.list.filter((x) => !x.own).map((x) => [x.key, x])), ch = (k: string) => b.ref('cost:change', `a.${k}`);
  const dc = end.list.reduce((z, x) => z + (x.key === 'waste' || x.key === 'tech' ? 0 : x.val - x.plan), 0), mode = w.settle.over === 're', re = mode && dc !== 0;
  const P = change.cost, fg = P.rows.find((r) => r.key === 'gen')?.formula, fp = P.rows.find((r) => r.key === 'profit')?.formula, prof0 = re ? fp ? floor(evalBasis(fp, (q) => V[q] ?? 0)) : Math.trunc((V.B + V.C + V.gen - P.rows.filter((r) => r.sheet && r.basis?.includes('이윤 제외')).reduce((z, r) => z + (r.amount ?? 0), 0)) * m.R.profit + 1e-6) : P.get('profit');
  const f = frame(b, out, '원가계산서 (준공)', P.rows, [['변경 계약금액', 18], ['준공 금액', 18], ['비 고', 26]], { col: 'F' }, (r, R, fr) => {
    const k = r.key as string, A = (q: string) => (fr.R[q] ? `F${fr.R[q]}` : '0'), c = fr.calc, info = (q: string) => b.ref('info', `r.${q}`), v = V[k] ?? 0, g = formula(k, { A, r: info, R: fr.R });
    let x: string;
    if (set.has(k)) x = b.ref('settle', `v.${k}`);
    else if (k === matKey(P)) x = b.ref('nae:end', 'main.m'); else if (k === 'dl') x = b.ref('nae:end', 'main.l'); else if (k === 'exp') x = b.ref('nae:end', 'main.e');
    else if (['A', 'B', 'C', 'D'].includes(k)) x = g!;
    else if (k === 'gen' && mode) x = `IF(${c(6)}=0,${ch(k)},${fg ? T0(basisExcel(fg, A)) : g!})`;
    else if (k === 'profit') x = `${c(0)}+${c(5)}`;
    else if (k === 'H') x = c(4); else if (k === 'vat') x = `${c(3)}-${A('H')}`; else if (k === 'J') x = `${A('H')}+${A('vat')}`; else if (k === 'L') x = `${A('J')}+${A('supplied')}`;
    else x = ch(k);
    const nt = end.note[k], note: Cell = nt || (SUMS.includes(r.no) ? (r.no === 'H' || r.no === 'J' ? r.basis ?? '' : r.basis ?? '') : k === 'profit' ? fx(`IF(${c(5)}=0,"변경 금액",IF(${c(5)}<0,"단수정리 △","단수정리 +")&TEXT(ABS(${c(5)}),"#,##0"))`, end.adj ? `단수정리 ${end.adj < 0 ? '△' : '+'}${Math.abs(end.adj).toLocaleString('en-US')}` : '변경 금액') : k === 'gen' ? (mode ? fx(`IF(${c(6)}=0,"변경 금액","요율로 다시 계산")`, re ? '요율로 다시 계산' : '변경 금액') : '변경 금액 그대로') : k === 'vat' ? 'J − H' : '');
    return [fx(ch(k), P.get(r.key)), fx(x, v, v !== P.get(r.key) ? { color: RED } : {}), note];
  });
  const A = (q: string) => (f.R[q] ? `F${f.R[q]}` : '0'), c = f.calc, info = (q: string) => b.ref('info', `r.${q}`), np = P.rows.filter((r) => r.sheet && r.basis?.includes('이윤 제외') && r.amount !== null), after = P.rows.filter((r) => r.extra && !r.group);
  const H1 = V.H - end.adj, J0 = V.J0;
  f.tail('정리 전 이윤', mode ? `IF(${c(6)}=0,${ch('profit')},${fp ? T0(basisExcel(fp, A)) : T0(`(${A('B')}+${A('C')}+${A('gen')}${np.map((r) => `-${A(r.key)}`).join('')})*${info('profit')}`)})` : ch('profit'), prof0);
  f.tail('계산한 총원가', [A('D'), A('gen'), c(0), A('tech'), A('waste'), ...after.map((r) => A(r.key))].join('+'), H1);
  f.tail('계산한 도급액', `${c(1)}+${T0(`${c(1)}*${info('vat')}`)}`, J0);
  f.tail('준공금액', `IF(${c(1)}=${ch('H')},${ch('J')},${cut(c(2))})`, V.J);
  f.tail('준공 총원가', `IF(${c(1)}=${ch('H')},${c(1)},ROUND(${c(3)}/(1+${info('vat')}),0))`, V.H);
  f.tail('이윤 단수정리', `${c(4)}-${c(1)}`, end.adj);
  const L = end.list.filter((x) => x.key !== 'waste' && x.key !== 'tech');
  f.tail('제경비 정산 차이', L.length ? `${L.map((x) => b.ref('settle', `v.${x.key}`)).join('+')}-${L.map((x) => b.ref('settle', `p.${x.key}`)).join('-')}` : '0', dc);
};

/** 제경비 정산표 — 서류 금액을 고치면 준공내역서가 다시 계산된다 */
export const settle: Maker = (b, out) => {
  const { m: { w, end } } = b, rows = out.spec.rows, style: Record<number, 'group' | 'total'> = {}, st = w.settle;
  rows.push(...titleRows(b, '제경비 정산표'), ['비목', '변경 계약금액', '서류 금액 1', '서류 금액 2', '서류 합계', '차이', '확인', '준공 금액', '올린 서류']);
  const data: number[] = [];
  papersOf(w).filter((p) => end.list.some((q) => q.paper === p.k)).forEach((p, i) => {
    rows.push([`${i + 1}. ${p.t}`, '', '', '', '', '', '', '', '']); style[rows.length - 1] = 'group';
    for (const x of end.list.filter((q) => q.paper === p.k)) {
      const R = rows.length + 1, a = x.use.map((q) => st.amt[`${q}_${x.key}`]);
      out.at[`v.${x.key}`] = `H${R}`; out.at[`p.${x.key}`] = `B${R}`; data.push(R);
      const full = x.use.length ? `COUNT(C${R}:D${R})=${x.use.length}` : '1=0';
      const val = x.off ? '0' : x.keep ? `B${R}` : `IF(${full},MIN(B${R},E${R}),B${R})`;
      rows.push([`  ${x.name}`, x.own ? inp(x.plan) : fx(b.ref('cost:change', `a.${x.key}`), x.plan), ...[0, 1].map((j): Cell => (x.off || a[j] === undefined || a[j] === null ? '' : inp(Math.trunc(a[j])))),
        x.off ? '' : fx(`IF(${full},SUM(C${R}:D${R}),"")`, x.got ?? ''), x.off ? '' : fx(`IF(${full},E${R}-B${R},"")`, x.df ?? ''), x.st, fx(val, x.val, x.val !== x.plan ? { color: RED } : {}), x.use.flatMap((q) => st.files[q] ?? []).join(', ')]);
    }
  });
  const c = (l: string, v: number): Cell => fx(`SUM(${data.map((r) => `${l}${r}`).join(',')})`, v), sum = (k: 'plan' | 'val') => end.list.reduce((z, x) => z + x[k], 0);
  rows.push(['합계', c('B', sum('plan')), '', '', '', '', '', c('H', sum('val')), '']); style[rows.length - 1] = 'total';
  Object.assign(out.spec, { widths: [38, 16, 15, 15, 16, 15, 18, 16, 34], head: [2], rowStyle: style, landscape: true, colAlign: { 6: 'center' } });
};
export { EXTRA_BASE, colL };
