// 총괄표 · 공사비 증감대비표 · 표지 · 직접시공계획서
import { changeName } from '../model/past';
import { flatten, lineAmount, type CostRow, type Sheet } from '../engine';
import { mainRows } from '../model/model';
import type { Clr, DecMark, IncMark, Look } from '../model/work';
import { HEAD_FILL, han, type Cell, type CellObj, type SheetSpec } from '../xlsx';
import { Book, fx, mergeH, titleRows, type Built, type Maker } from './core';
import { costLines, RED } from './nae';

const ZERO = { t: 0, l: 0, m: 0, e: 0 };
const isSum = (r: CostRow) => !!r.total;
const label = (r: CostRow) => (r.label === '소계' ? `${r.group} 소계` : r.label);
const groupsOf = (sh: Sheet) => sh.sections.flatMap((s) => flatten(s.lines)).filter((r) => r.line.children);

/** 공종 다음에 원가계산서 비목 (증감대비표와 같은 순서) */
function chong(b: Book) {
  const { m } = b, old = new Map(groupsOf(m.start.sheet).map((r) => [r.line.id, r.amount]));
  const g = m.change.sheet.sections.filter((s) => s.section === 'main').flatMap((s) => flatten(s.lines)).filter((r) => r.line.children).map((r) => ({ id: r.line.id, name: r.line.name, d: r.depth, g: true, b: old.get(r.line.id) ?? ZERO, a: r.amount, isNew: !old.has(r.line.id) }));
  const c = m.change.cost.rows.map((r) => ({ key: r.key as string, name: label(r), g: isSum(r), d: r.group ? 1 : 0, b: m.start.cost.get(r.key), a: r.amount ?? 0, r }));
  return { g, c };
}

const CLR: Record<Clr, string> = { k: '', r: '[Red]', b: '[Blue]' };
const IM: Record<IncMark, [string, string]> = { none: ['', ''], plus: ['+', ''], up: ['▲', ''], tri: ['△', ''] };
const DM: Record<DecMark, [string, string]> = { minus: ['-', ''], tri: ['△', ''], dn: ['▽', ''], dnf: ['▼', ''], par: ['(', ')'], none: ['', ''] };
/** 고른 색과 기호 → 엑셀 사용자 지정 표시형식 */
export function diffFmt(l: Look): string {
  const p = (c: string, [x, y]: [string, string]) => `${c}${x ? `"${x}"` : ''}#,##0${y ? `"${y}"` : ''}`;
  return `${p(CLR[l.ic], IM[l.im])};${p(CLR[l.dc], DM[l.dm])};0`;
}
export const diff: Maker = (b, out) => {
  const rows = out.spec.rows, style: SheetSpec['rowStyle'] = {}, { g, c } = chong(b), z = diffFmt(b.m.w.look);
  rows.push(...titleRows(b, '공사비 증감대비표'), ['공종', '당초', '변경', '증·감']);
  const put = (name: string, st: 'group' | 'group2' | '', B: Cell, A: Cell, vb: number, va: number) => { const R = rows.length + 1; if (st) style[R - 1] = st; rows.push([name, B, A, vb || va ? fx(`C${R}-B${R}`, va - vb, { z }) : '']); };
  for (const x of g) put('  '.repeat(x.d) + x.name, x.d ? 'group2' : 'group', x.isNew ? 0 : fx(b.ref('nae:change', `o.${x.id}.at`), x.b.t), fx(b.ref('nae:change', `${x.id}.at`), x.a.t), x.b.t, x.a.t);
  for (const x of c) put('  '.repeat(x.d) + x.name, x.g ? 'group2' : '', fx(b.ref('cost:change', `o.${x.key}`), x.b), fx(b.ref('cost:change', `a.${x.key}`), x.a), x.b, x.a);
  Object.assign(out.spec, { widths: [42, 22, 22, 22], head: [2], rowStyle: style, landscape: false });
};

/* ---------- 표지 ---------- */
export interface CoverRow { n: string; v: number; f: string; main?: boolean; pct?: boolean }
export interface Cover { kind: string; rows: CoverRow[]; table?: { n: string; v: { v: number; f: string }[] }[]; date: string; key: string; to: CellObj; from: CellObj; addr: CellObj; rep: CellObj; role: string }
/** 기성 표지의 열. 마지막은 누계 ÷ 계약 */
export const CLAIM_HEAD = ['구분', '계약금액', '전회기성', '금회기성', '누계기성', '기성률'];
export const rateText = (v: number) => (v ? `${(v * 100).toFixed(2)}%` : '-');
export const coverKey = (k: string) => (k.startsWith('cmp') ? 'cmp' : k.startsWith('dcmp') ? 'dcmp' : k.startsWith('sub') ? 'sub' : k);
/** 표지에 들어가는 값과 수식 */
export function coverOf(b: Book, k: string): Cover {
  const { s, m } = b, w = m.w, i = Number(k.replace(/\D/g, '')), sub = k.startsWith('sub'), J = (c: string, q: string, v: number) => ({ v, f: b.ref(`cost:${c}`, q) });
  const I = (q: string, v: string): CellObj => ({ f: b.ref('info', q), v });
  const base = { date: w.covers[coverKey(k)] ?? (k.startsWith('dcmp') ? w.covers.cmp : undefined) ?? '', key: coverKey(k), to: sub ? I('main', w.org.main) : I('client', s.info.client), from: sub ? I(`v${i}.name`, m.subs[i].vendor) : I('main', w.org.main), addr: sub ? I(`v${i}.addr`, w.subx[m.subs[i].id]?.addr ?? '') : I('addr', w.org.addr), rep: sub ? I(`v${i}.rep`, w.subx[m.subs[i].id]?.rep ?? '') : I('rep', w.org.rep), role: sub ? '하도급사' : '도급사' };
  if (sub || /^d?cmp/.test(k) || k === 'dir') {
    const x = m.subs[i], all = k === 'dir', join = (q: string) => (m.subs.length ? m.subs.map((_, n) => b.ref(`cost:${q === 'S' ? 'sub' : 'cmp'}${n}`, q === 'S' ? 'a.J' : 't.J')).join('+') : '0');
    const T = all ? { v: m.T.J ?? 0, f: join('T') } : J(`cmp${i}`, 't.J', x.T.J), S = all ? { v: m.S.J ?? 0, f: join('S') } : J(`sub${i}`, 'a.J', x.S.J);
    return { ...base, kind: all ? '직접시공내역서' : sub ? '하도급내역서' : k.startsWith('dcmp') ? '원하도급대비내역서 (설계가 대비)' : '원하도급대비내역서', rows: [{ n: '도급액', ...J('start', 'a.J', m.start.cost.total) }, { n: '하도급대상액', ...T }, { n: '하도급액', ...S, main: true }, { n: '하도급률', v: T.v ? S.v / T.v : 0, f: `IF(${all ? `(${T.f})` : T.f}=0,0,${all ? `(${S.f})` : S.f}/${all ? `(${T.f})` : T.f})`, pct: true }].filter((r) => !(sub && w.give) || ('main' in r && r.main)) };
  }
  if (k.startsWith('round')) {
    const d = m.rounds[i], cid = d.base, past = d.counted.filter((n) => n <= i);
    const L: [string, 'L' | 'J' | 'supplied'][] = [['총공사비', 'L'], ['도급액', 'J'], ['관급자재대', 'supplied']];
    return { ...base, kind: `기성내역서 (${s.rounds[i].name})`, rows: [], table: L.map(([n, q]) => {
      const sum = (l: number[]) => ({ v: l.reduce((z, r) => z + m.rounds[r].cost.get(q), 0), f: l.map((r) => b.ref(`cost:round${r}`, `a.${q}`)).join('+') || '0' });
      const all = J(cid, `a.${q}`, d.contract.cost.get(q)), cum = sum(past);
      return { n, v: [all, sum(past.filter((r) => r < i)), J(`round${i}`, `a.${q}`, d.cost.get(q)), cum, { v: all.v ? cum.v / all.v : 0, f: `IF(${all.f}=0,0,(${cum.f})/${all.f})` }] };
    }) };
  }
  const d = k.startsWith('phase') ? m.phases[i] : k.startsWith('chg') ? m.past[i] : m[k as 'design' | 'start' | 'change' | 'end'];
  const kind = { design: '설계내역서', start: '도급내역서', change: `변경내역서 (${s.change.name.replace(/^변경\s*/, '')})`, end: '준공내역서' }[k] ?? (k.startsWith('chg') ? `변경내역서 (${changeName(s, k).replace(/^변경\s*/, '')})` : `${s.phases[i].name} 내역서`);
  return { ...base, kind, rows: [{ n: '총공사비', ...J(k, 'a.L', d.cost.get('L')) }, { n: '관급자재대', ...J(k, 'a.supplied', d.cost.get('supplied')) }, { n: '도급액', ...J(k, 'a.J', d.cost.get('J')), main: true }] };
}
export const HAN = '[DBNum4][$-412]"일금 "General"원정";;"-"', WON = '"₩"#,##0;"△₩"#,##0;"-"';
export const cover: Maker = (b, out, id) => {
  const c = coverOf(b, id.slice(6)), rows = out.spec.rows, merges: NonNullable<SheetSpec['merges']> = [], H: Record<number, number> = {}, E = (n: number) => Array(n).fill('') as Cell[];
  const full = (v: CellObj, h: number) => { merges.push(mergeH(rows.length + 1, 0, 8)); H[rows.length] = h; rows.push([{ align: 'center', ...v }, ...E(7)]); };
  const gap = (h: number) => { H[rows.length] = h; rows.push(E(8)); };
  full({ f: b.ref('info', 'name'), v: b.s.info.name, sz: 26, bold: true, wrap: true }, 62); full({ v: c.kind, sz: 18 }, 34); gap(26);
  const line = (i: number, n: number) => (i === 0 ? 'T' : '') + (i === n - 1 ? 'b' : 'b');
  if (c.table) {
    const put = (v: Cell[], h: number, bd: string) => { H[rows.length] = h; const o = v.map((x): CellObj => ({ sz: 13, bd, ...(typeof x === 'object' && x ? x : { v: x ?? '' }) })); rows.push(['', ...o, '']); };
    put(CLAIM_HEAD.map((v, i): Cell => ({ v, bold: true, align: i ? 'right' : 'left' })), 32, 'Tb');
    c.table.forEach((r, i) => put([{ v: r.n, bold: true }, ...r.v.map((x, j): Cell => ({ f: x.f, v: x.v, z: j === 4 ? '0.00%;;"-"' : '#,##0;-#,##0;"-"', align: 'right', bold: j === 2 }))], 36, i === 2 ? 'b' : 'b'));
  } else c.rows.forEach((r, i) => {
    const R = rows.length + 1, bd = line(i, c.rows.length), st = { sz: r.main ? 14 : 13, bold: !!r.main, bd };
    merges.push(mergeH(R, 2, 3), mergeH(R, 5, 2)); H[R - 1] = 34;
    rows.push(['', { v: r.n, ...st, bold: true }, r.pct ? { v: '', ...st } : { f: r.f, v: r.v, z: HAN, align: 'left', ...st }, { v: '', bd }, { v: '', bd }, { f: r.pct ? r.f : `C${R}`, v: r.v, z: r.pct ? '0.000%;;"-"' : WON, align: 'right', ...st }, { v: '', bd }, '']);
  });
  gap(26); full({ v: c.date, sz: 15 }, 28); gap(30);
  const foot = (l: Cell, a: Cell, r: Cell, h = 22) => { const R = rows.length + 1; merges.push(mergeH(R, 0, 4), mergeH(R, 5, 3)); H[R - 1] = h; rows.push([l, '', '', '', a, r, '', '']); };
  foot('', { v: c.role, color: '55666A', sz: 12, align: 'right' }, { ...c.addr, sz: 12, align: 'left', indent: 1 });
  foot('', '', { ...c.from, sz: 15, bold: true, align: 'left', indent: 1 }, 26);
  foot({ f: `${c.to.f}&" 귀하"`, v: `${c.to.v} 귀하`, sz: 18, bold: true, align: 'left' }, '', { f: `"대표이사  "&${c.rep.f}&"   (인)"`, v: `대표이사  ${c.rep.v}   (인)`, sz: 13, align: 'left', indent: 1 }, 28);
  Object.assign(out.spec, { free: true, widths: c.table ? [8, 14, 18, 17, 17, 18, 11, 15] : [13, 14, 18, 16, 16, 14, 14, 13], heights: H, merges, landscape: true, onePage: true, area: { rows: rows.length, cols: 8 }, margins: [0.6, 0.6, 0.98, 0.5] });
  out.more = { cover: c };
};

/* ---------- 직접시공계획서 (별지 제22호의6서식) ---------- */
export interface PlanCheck { ok: boolean; rows: { n: string; a: number; b: number }[] }
export function planCheck(b: Book): PlanCheck {
  const { m } = b, secs = mainRows(m.start.sheet).filter((r) => r.depth === 0 && !r.line.memo), l = secs.reduce((z, r) => z + r.amount.l, 0), c = m.start.cost;
  const rows = [{ n: '직접노무비', a: c.get('dl'), b: l }, { n: '간접노무비', a: c.get('il'), b: c.get('il') }, { n: '노무비 합계', a: c.get('B'), b: l + c.get('il') }];
  return { ok: rows.every((r) => r.a === r.b), rows };
}
export const plan: Maker = (b, out) => {
  const { s, m, m: { w } } = b, rows = out.spec.rows, merges: NonNullable<SheetSpec['merges']> = [], H: Record<number, number> = {}, edits: Record<string, string> = {}, look = w.look, two = look.dirTwo;
  /** [글, 열 수, 모양] */
  type P = [Cell, number, Partial<CellObj>?];
  const row = (h: number, ...ps: P[]) => {
    const R = rows.length + 1, line: Cell[] = []; H[R - 1] = h;
    for (const [v, n, o] of ps) {
      const bd = o?.bd ?? 'lrtb', base: CellObj = { sz: 10, wrap: true, ...(typeof v === 'object' && v ? v : { v: v ?? '' }), ...o };
      if (n > 1) merges.push(mergeH(R, line.length, n));
      for (let i = 0; i < n; i++) line.push({ ...(i ? { v: '' } : base), bd: bd.replace(/l/g, i ? '' : 'l').replace(/r/g, i === n - 1 ? 'r' : '') });
    }
    rows.push(line); return R;
  };
  const c: Partial<CellObj> = { align: 'center' }, n0: Partial<CellObj> = { align: 'right', z: '#,##0;"△"#,##0;"-"' }, tp = (o: Partial<CellObj> = {}) => ({ ...o, bd: 'lrt' }), bt = (o: Partial<CellObj> = {}) => ({ ...o, bd: 'lrb' }), mid = (o: Partial<CellObj> = {}) => ({ ...o, bd: 'lr' });
  const down = (R: number, col: number, n: number, cols = 2) => { const i = merges.findIndex((x) => x.s.r === R - 1 && x.s.c === col); if (i >= 0) merges.splice(i, 1); for (let r = R + 1; r < R + n; r++) { const j = merges.findIndex((x) => x.s.r === r - 1 && x.s.c === col); if (j >= 0) merges.splice(j, 1); } merges.push({ s: { r: R - 1, c: col }, e: { r: R - 2 + n, c: col + cols - 1 } }); };
  const info = (k: string, v: string): CellObj => ({ f: b.ref('info', k), v });
  row(16, ['■ 건설산업기본법 시행규칙[별지 제22호의6서식] <개정 2019. 6. 19.>', 12, { bd: '', sz: 9 }]);
  row(30, ['건설공사의 직접시공계획서', 12, { bd: '', sz: 17, bold: true, align: 'center' }]);
  row(14, ['(앞쪽)', 12, { bd: '', sz: 9, align: 'right' }]);
  const sm = (a: string, v: string) => `${a}\n${v}`, pl = w.plan;
  row(20, ['공사명', 2, c], [info('name', s.info.name), 10]);
  row(34, ['①공사종류', 2, c], [pl.k1, 2], ['①-1\n공종그룹종류', 2], [pl.k2, 1], ['①-2\n세부공사종류(종합)', 2], [pl.k3, 1], [sm('현장소재지', w.org.site), 2]);
  const r1 = row(18, ['발주자', 2, c], ['상호(기관명)', 3, tp()], ['구분', 3, tp()], ['대표자', 4, tp()]);
  row(20, ['', 2], [info('client', s.info.client), 3, bt(c)], [pl.pub === false ? '[　]공공기관 [ ○ ]민간' : '[ ○ ]공공기관 [　]민간', 3, bt()], [{ f: `${b.ref('info', 'client')}&"장"`, v: `${s.info.client}장` }, 4, bt(c)]);
  row(30, ['', 2], [sm('주소', w.org.clientAddr), 10]);
  down(r1, 0, 3);
  const r2 = row(30, ['수급인', 2, c], [{ f: `"상호"&CHAR(10)&${b.ref('info', 'main')}`, v: `상호\n${w.org.main}` }, 5], [{ f: `"대표자"&CHAR(10)&${b.ref('info', 'rep')}`, v: `대표자\n${w.org.rep}` }, 5]);
  row(30, ['', 2], [{ f: `"영업소 소재지"&CHAR(10)&${b.ref('info', 'addr')}`, v: `영업소 소재지\n${w.org.addr}` }, 10]);
  down(r2, 0, 2);
  row(6, ['', 12, mid()]);
  const r3 = row(18, ['도급방법', 2, c], [pl.joint ? '[　] 단독도급' : '[ ○ ] 단독도급', 10, tp()]);
  row(18, ['', 2], [pl.joint ? '[ ○ ] 공동도급([ ○ ] 공동이행방식　[　] 분담이행방식　[　] 주계약자관리방식)' : '[　] 공동도급([　] 공동이행방식　[　] 분담이행방식　[　] 주계약자관리방식)', 10, bt()]);
  down(r3, 0, 2);
  row(26, ['계약성질', 2, c], [s.phaseOn ? '[ ○ ] 장기계속공사　　[　] 기타공사' : '[　] 장기계속공사　　[ ○ ] 기타공사', 10]);
  const rd = row(30, ['②계약일', 2, c], [pl.a, 2, c], ['③착공일', 2, c], [pl.b, 2, c], ['④준공예정일', 2, c], [pl.c, 2, c]);
  edits[`${rd - 1},2`] = 'a'; edits[`${rd - 1},6`] = 'b'; edits[`${rd - 1},10`] = 'c';
  const chk = planCheck(b), B = m.start.cost.get('B'), dl = m.start.cost.get('dl'), il = m.start.cost.get('il'), Til = m.T.il ?? 0;
  const redOf = (first: boolean) => (two && first === (look.dirTop === look.dirRed) ? { color: RED } : {});
  const rT = row(20, ['⑤총 노무비', 2, c], ['', 10, two ? tp() : {}]);
  if (two) { row(20, ['', 2], ['', 10, bt()]); down(rT, 0, 2); }
  row(6, ['', 12, mid()]);
  row(22, ['직접시공계획', 12, c]);
  row(22, ['직접시공 공종(기능인력 투입예정 인원 :　　명)', 6, c], ['하도급(예정) 공종', 6, c]);
  row(22, ['⑥세부공종', 3, c], ['금액', 3, c], ['⑥세부공종', 3, c], ['금액', 3, c]);
  const secs = mainRows(m.start.sheet).filter((r) => r.depth === 0 && !r.line.memo), RO: number[] = [];
  /** 변경(직접시공 · 하도급) 줄과 당초 줄 */
  const pair = (name: string, f: [string, string, string], v: [number, number], o: Partial<CellObj> = {}): number => {
    const chg = (k: object): P[] => [[name, 3, k], [fx(f[1], v[0] - v[1]), 3, { ...n0, ...k }], [name, 3, k], [fx(f[2], v[1]), 3, { ...n0, ...k }]], org = (k: object): P[] => [[name, 3, k], [fx(f[0], v[0]), 3, { ...n0, ...k }], [name, 3, k], [0, 3, { ...n0, ...k }]];
    if (!two) return row(18, ...chg(o));
    const A = { ...o, bd: 'lrt', ...redOf(true) }, Z = { ...o, bd: 'lrb', ...redOf(false) };
    if (look.dirTop) { const r = row(16, ...chg(A)); row(16, ...org(Z)); return r; }
    row(16, ...org(A)); return row(16, ...chg(Z));
  };
  secs.forEach((r, i) => { const id = r.line.id, t = (r.line.children ? flatten(r.line.children) : [r]).filter((x) => !x.line.children && !x.line.memo && m.vendorOf.has(x.line.id)).reduce((z, x) => z + x.amount.l, 0); RO.push(pair(`${i + 1}. ${r.line.name}`, [b.ref('nae:dir', `${id}.jl`), b.ref('nae:dir', `${id}.dl`), b.ref('nae:dir', `${id}.tl`)], [r.amount.l, t])); });
  const pA = secs.reduce((z, r) => z + r.amount.l, 0), pT = m.T.dl ?? 0, S = (q: string) => (RO.length ? RO.map((r) => `${q}${r}`).join('+') : '0');
  const orgSum = secs.map((r) => b.ref('nae:dir', `${r.line.id}.jl`)).join('+') || '0';
  const rs = pair('소　계', [orgSum, S('D'), S('J')], [pA, pT], c);
  const rl = pair('간접노무비', [b.ref('cost:start', 'a.il'), b.ref('cost:dir', 'd.il'), b.ref('cost:dir', 't.il')], [il, Til]);
  const tot = pA + il, t1 = tot - pT - Til, t2 = pT + Til, TL: Cell = '⑦직접시공 금액 합계\n(직접시공 노무비)', TR: Cell = '⑧하도급(예정) 금액 합계';
  const pct = { align: 'right' as const, z: '0.00%' };
  const R7 = rows.length + 1, lines: { a: Cell; z: Cell; k: 'c' | 'o'; p: boolean }[] = [];
  const cR = R7 + (two && !look.dirTop ? 1 : 0), all = `(D${cR}+J${cR})`;
  const cm = { a: fx(`D${rs}+D${rl}`, t1), z: fx(`J${rs}+J${rl}`, t2), k: 'c' as const, p: false }, om = { a: fx(`D${cR}+J${cR}`, tot), z: 0, k: 'o' as const, p: false };
  const cp = { a: fx(`IF(${all}=0,0,D${cR}/${all})`, tot ? t1 / tot : 0, pct), z: fx(`IF(${all}=0,0,J${cR}/${all})`, tot ? t2 / tot : 0, pct), k: 'c' as const, p: true }, op = { a: { v: 1, ...pct }, z: { v: 0, ...pct }, k: 'o' as const, p: true };
  lines.push(...(!two ? [cm, cp] : look.dirTop ? [cm, om, cp, op] : [om, cm, op, cp]));
  lines.forEach((x, i) => { const first = two ? i % 2 === 0 : true, o = { ...(x.p ? pct : n0), ...(two ? { bd: first ? 'lrt' : 'lrb' } : {}), ...(two ? redOf(first) : {}) }; row(two ? 16 : 18, [i ? '' : TL, 3, c], [x.a, 3, o], [i ? '' : TR, 3, c], [x.z, 3, o]); });
  down(R7, 0, lines.length, 3); down(R7, 6, lines.length, 3);
  // ⑤ 총 노무비 = 도급 원가계산서 노무비. 직접시공 + 하도급 합계와 같을 때만 금액을 쓴다
  const BR = b.ref('cost:start', 'a.B'), ok = tot === B, txt = (v: number) => `일금 ${han(v)}원정 (₩${v.toLocaleString('en-US')})`;
  rows[rT - 1][2] = { ...(rows[rT - 1][2] as CellObj), f: `IF(D${cR}+J${cR}=${BR},"일금 "&TEXT(${BR},"[DBNum4][$-412]General")&"원정 (₩"&TEXT(${BR},"#,##0")&")","오류: 노무비가 일치하지 않습니다 (원가계산서 "&TEXT(${BR},"#,##0")&", 직접시공계획 "&TEXT(D${cR}+J${cR},"#,##0")&")")`, v: ok ? txt(B) : `오류: 노무비가 일치하지 않습니다 (원가계산서 ${B.toLocaleString('en-US')}, 직접시공계획 ${tot.toLocaleString('en-US')})`, ...(ok ? redOf(true) : { color: RED, bold: true }) };
  if (two) rows[rT][2] = { ...(rows[rT][2] as CellObj), f: `C${rT}`, v: ok ? txt(B) : (rows[rT - 1][2] as CellObj).v, ...redOf(false) };
  row(26, ['「건설산업기본법」 제28조의2에 따라 건설공사의 직접시공계획을 통보합니다.', 12, tp()]);
  const rq = row(26, [pl.d, 12, mid(c)]); edits[`${rq - 1},0`] = 'd';
  row(24, [{ f: `"수급인　"&${b.ref('info', 'main')}&"　(서명 또는 인)　"`, v: `수급인　${w.org.main}　(서명 또는 인)　` }, 12, mid({ align: 'right' })]);
  row(26, [{ f: `${b.ref('info', 'client')}&"장 귀하"`, v: `${s.info.client}장 귀하` }, 12, bt({ sz: 13, bold: true })]);
  const r9 = row(18, ['구비서류', 1, { ...c, sz: 8 }], ['1. 직접 시공 및 하도급 할 공사량ㆍ공사단가 및 공사금액(노무비)이 명시된 공사내역서', 11, tp()]);
  row(18, ['', 1], ['2. 예정공정표', 11, bt()]); down(r9, 0, 2, 1);
  row(16, ['210mm×297mm[백상지(80g/㎡) 또는 중질지(80g/㎡)]', 12, { bd: '', sz: 8, align: 'right' }]);
  Object.assign(out.spec, { free: true, widths: Array(12).fill(8.6), heights: H, merges, landscape: false, onePage: true, area: { rows: rows.length, cols: 12 }, margins: [0.6, 0.6, 0.5, 0.4] });
  out.more = { edits, check: chk }; void dl;
};
export { HEAD_FILL, costLines };
