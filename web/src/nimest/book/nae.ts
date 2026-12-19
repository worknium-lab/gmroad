// 내역서 시트: 13열(설계 · 도급 · 차수 · 기성 · 준공 · 하도급), 두 줄(변경), 16열(원하도급대비 · 직접시공)
import { contractKey } from '../model/past';
import { flatten, lineAmount, floor, type Amount, type FlatRow, type Line, type Sheet } from '../engine';
import { mainRows, type Cells, type SubDoc } from '../model/model';
import { FMT_QTY, FMT_WON, type Cell, type CellObj, type SheetSpec } from '../xlsx';
import { Book, T0, fx, inp, mergeH, mergeV, ranges, sumF, titleRows, type Built, type Maker } from './core';
import { newNo } from './scope';
import { NAE_HEAD, NAE_W, designPrice, naeMerges, refText } from './basis';

const C3 = ['l', 'm', 'e'] as const;
type Col = typeof C3[number];
const PC = { l: 'G', m: 'I', e: 'K' } as const, AC = { l: 'H', m: 'J', e: 'L', t: 'F' } as const;
const U = { l: 'lu', m: 'mu', e: 'eu' } as const;
const AMT = ['t', 'l', 'm', 'e'] as const;
export const RED = 'B3261E';
/** 화면이 줄마다 무엇인지 알 때 쓴다 */
export interface RowInfo { id: string; group: boolean; depth: number; kind?: 'b' | 'a'; isNew?: boolean; gone?: boolean; section?: string }
export const rowsOf = (x: Built) => (x.more?.rows ?? {}) as Record<number, RowInfo>;

/** 이 공종 아래에서 합계에 들어가는 줄 (참고 줄과 그 아래는 뺀다) */
function innerOf(flat: FlatRow[], k: number): number[] {
  const out: number[] = []; let skip = Infinity;
  for (let i = k + 1; i < flat.length && flat[i].depth > flat[k].depth; i++) {
    if (flat[i].depth <= skip) skip = Infinity;
    if (skip < flat[i].depth) continue;
    if (flat[i].line.memo) { skip = flat[i].depth; continue; }
    out.push(i);
  }
  return out;
}
const siblings = (flat: FlatRow[], r: FlatRow, ok: (l: Line) => boolean) => { const p = r.ancestors[r.ancestors.length - 1]; return flat.filter((x) => x.ancestors[x.ancestors.length - 1] === p && !x.line.children && ok(x.line)); };

interface Opt {
  qty: (l: Line) => Cell;
  /** 단가 칸. pct(식) 은 같은 공종 다른 줄의 합계 수식을 만들어 준다 */
  price: (l: Line, c: Col, pct: (of: 'l' | 'm' | 'e' | 't', ok: (l: Line) => boolean) => string) => Cell;
  note?: (l: Line) => string;
  /** 공사명 한 줄을 빼고 공사 내역만 */
  onlyMain?: boolean;
}
/** 비고의 근거 번호 — 신규 항목은 신규 호표 번호 */
const refNote = (b: Book, l: Line) => newNo(b.s, b.m, l.id, b.draft) ?? refText(l.ref);
const SEC_NAME = { main: '순공사비', supplied: '관급자재대', waste: '폐기물처리비', cost: '경비' } as const;

function nae(b: Book, out: Built, title: string, sheet: Sheet, o: Opt): void {
  const rows = out.spec.rows, style: SheetSpec['rowStyle'] = {}, info: Record<number, RowInfo> = {};
  rows.push(...titleRows(b, title), ...NAE_HEAD);
  // 줄 번호를 먼저 정한다 (서로 끌어 쓰는 시트가 있어서)
  let R = 5;
  const secs = (o.onlyMain ? [{ section: 'main' as const, flat: mainRows(sheet) }] : sheet.sections.map((s) => ({ section: s.section, flat: flatten(s.lines) }))).map((s) => {
    const r0 = R; R += s.flat.length;
    const top = s.flat.map((f, i) => (f.depth === 0 && !f.line.memo ? i : -1)).filter((i) => i >= 0);
    const sumRow = s.section !== 'cost' && (top.length > 1 || (s.section === 'main' && (top.length !== 1 || o.onlyMain))) ? R++ : 0;
    return { ...s, r0, top, sumRow };
  });
  for (const s of secs) {
    s.flat.forEach((f, k) => { const r = s.r0 + k, id = f.line.id; out.at[`${id}.q`] = `C${r}`; out.at[`${id}.p`] = `E${r}`; for (const c of C3) out.at[`${id}.${c}`] = `${PC[c]}${r}`; for (const c of AMT) out.at[`${id}.a${c}`] = `${AC[c]}${r}`; });
    const t = s.sumRow || (s.top.length ? s.r0 + s.top[0] : 0);
    if (t && s.section !== 'cost') for (const c of AMT) out.at[`${s.section}.${c}`] = `${AC[c]}${t}`;
  }
  for (const s of secs) {
    const no = (i: number) => s.r0 + i;
    s.flat.forEach((f, k) => {
      const l = f.line, r = no(k), a = f.amount, name = '  '.repeat(f.depth) + l.name, u = l.unit;
      const note = o.note ? o.note(l) : [refNote(b, l), l.note, l.memo ? '참고 (합계 제외)' : ''].filter(Boolean).join(', ');
      info[r - 1] = { id: l.id, group: !!l.children, depth: f.depth, section: s.section };
      if (l.children) {
        const inner = innerOf(s.flat, k).map(no), sub = (c: keyof typeof AC) => fx(sumF('SUBTOTAL', ranges(AC[c], inner)), a[c]);
        rows.push([name, l.spec, '', u, '', sub('t'), '', sub('l'), '', sub('m'), '', sub('e'), note]);
        style[r - 1] = f.depth === 0 ? 'group' : 'group2';
      } else {
        const pct = (of: 'l' | 'm' | 'e' | 't', ok: (x: Line) => boolean) => sumF('SUM', ranges(AC[of], siblings(s.flat, f, ok).map((x) => no(s.flat.indexOf(x)))));
        const p = (c: Col) => o.price(l, c, pct), m = (c: Col): Cell => fx(T0(`C${r}*${PC[c]}${r}`), a[c]);
        rows.push([name, l.spec, o.qty(l), u, fx(`G${r}+I${r}+K${r}`, l.lu + l.mu + l.eu), fx(`H${r}+J${r}+L${r}`, a.t), p('l'), m('l'), p('m'), m('m'), p('e'), m('e'), note]);
      }
    });
    if (s.sumRow) {
      const all = s.flat.map((_, i) => i).filter((i) => { let j = i; const f = s.flat[i]; if (f.line.memo) return false; for (; j >= 0; j--) if (f.ancestors.includes(s.flat[j].line.id) && s.flat[j].line.memo) return false; return true; }).map(no);
      const t = s.flat.reduce<Amount>((z, f) => (f.depth || f.line.memo ? z : { t: z.t + f.amount.t, l: z.l + f.amount.l, m: z.m + f.amount.m, e: z.e + f.amount.e }), { t: 0, l: 0, m: 0, e: 0 });
      const c = (k: keyof typeof AC) => fx(sumF('SUBTOTAL', ranges(AC[k], all)), t[k]);
      rows.push([o.onlyMain ? '직접공사비' : `${SEC_NAME[s.section]} 합계`, '', '', '', '', c('t'), '', c('l'), '', c('m'), '', c('e'), '']);
      style[s.sumRow - 1] = 'total';
    }
  }
  Object.assign(out.spec, { widths: NAE_W, head: [2, 3], merges: naeMerges(2), rowStyle: style, colFmt: { 2: FMT_QTY }, colAlign: { 3: 'center' } });
  out.more = { rows: info, flat: secs };
}
const q = (b: Book, sheet: string, l: Line) => fx(b.ref(sheet, `${l.id}.q`), l.qty, { z: FMT_QTY });
const p = (b: Book, sheet: string, l: Line, c: Col) => fx(b.ref(sheet, `${l.id}.${c}`), l[U[c]]);

export const design: Maker = (b, out) => nae(b, out, '설계내역서', b.m.design.sheet, {
  qty: (l) => inp(l.qty, { z: FMT_QTY }),
  price: (l, c, pct) => {
    if (l.pct) return l.pct.to === c ? fx(T0(`(${pct(l.pct.of, (x) => !x.pct && !x.memo)})*${l.pct.pct}/100`), l[U[c]]) : 0;
    const f = designPrice(b, l, c);
    return f ? fx(f, l[U[c]]) : l[U[c]] ? inp(l[U[c]]) : 0;
  },
});

export const start: Maker = (b, out) => {
  const keep = new Set(b.m.design.sheet.sections.filter((s) => s.section === 'supplied' || s.section === 'waste').flatMap((s) => flatten(s.lines)).map((r) => r.line.id));
  const bid = b.abs('info', 'bid');
  nae(b, out, '도급내역서', b.m.start.sheet, {
    qty: (l) => (l.startPct ? 1 : q(b, 'nae:design', l)),
    price: (l, c, pct) => {
      const v = l[U[c]];
      if (l.startPct) return l.startPct.to === c ? fx(T0(`(${pct(l.startPct.of, (x) => !x.startPct)})*${l.startPct.pct}/100`), v) : 0;
      if (l.startUnit) return v ? inp(v) : 0;
      return keep.has(l.id) || l.noRate ? p(b, 'nae:design', l, c) : fx(T0(`${b.ref('nae:design', `${l.id}.${c}`)}*${bid}`), v);
    },
    note: (l) => [refText(l.ref), l.startPct ? `도급 금액 × ${l.startPct.pct}%` : '', l.note, l.memo ? '참고 (합계 제외)' : ''].filter(Boolean).join(', '),
  });
};


/** 변경내역서 — 당초와 변경을 한 항목에 두 줄로 */
export const change: Maker = (b, out) => {
  const { s, m, m: { w: { look } } } = b, rows = out.spec.rows, style: SheetSpec['rowStyle'] = {}, info: Record<number, RowInfo> = {}, merges = naeMerges(2);
  const old = new Map(m.start.sheet.sections.flatMap((x) => flatten(x.lines)).map((r) => [r.line.id, r]));
  rows.push(...titleRows(b, `변경내역서 (${s.change.name})`).map((r) => [...r]), ...NAE_HEAD.map((r) => [...r, '']));
  const top = look.up === 'b' ? { b: 0, a: 1 } : { b: 1, a: 0 };
  let R = 5;
  const secs = m.change.sheet.sections.map((x) => { const flat = flatten(x.lines), r0 = R; R += flat.length * 2; const tops = flat.map((f, i) => (f.depth === 0 && !f.line.memo ? i : -1)).filter((i) => i >= 0); const sumRow = x.section !== 'cost' && tops.length > 1 ? R : 0; if (sumRow) R += 2; return { section: x.section, flat, r0, tops, sumRow }; });
  const rowAt = (x: typeof secs[number], i: number, k: 'a' | 'b') => x.r0 + i * 2 + top[k];
  for (const x of secs) {
    const put = (id: string, r: number, pre = '') => { out.at[`${pre}${id}.q`] = `C${r}`; out.at[`${pre}${id}.p`] = `E${r}`; for (const c of C3) out.at[`${pre}${id}.${c}`] = `${PC[c]}${r}`; for (const c of AMT) out.at[`${pre}${id}.a${c}`] = `${AC[c]}${r}`; };
    x.flat.forEach((f, i) => { put(f.line.id, rowAt(x, i, 'a')); put(f.line.id, rowAt(x, i, 'b'), 'o.'); });
    if (x.section !== 'cost') for (const [k, pre] of [['a', ''], ['b', 'o.']] as const) { const r = x.sumRow ? x.sumRow + top[k] : x.tops.length ? rowAt(x, x.tops[0], k) : 0; if (r) for (const c of AMT) out.at[`${pre}${x.section}.${c}`] = `${AC[c]}${r}`; }
  }
  const redTop = look.upRed, colorOf = (k: 'a' | 'b') => ((top[k] === 0) === redTop ? RED : undefined);
  const MARK = { a: '변경', b: '당초' } as const;
  for (const x of secs) {
    const sumOf = (inner: number[], k: 'a' | 'b', c: keyof typeof AC, v: number, sub: boolean): CellObj => {
      const leaf = inner.filter((i) => !x.flat[i].line.children);
      if (!leaf.length) return fx('0', 0);
      if (sub) return fx(sumF('SUM', leaf.map((i) => `${AC[c]}${rowAt(x, i, k)}`)), v);
      const r1 = x.r0 + leaf[0] * 2, r2 = x.r0 + leaf[leaf.length - 1] * 2 + 1;
      return fx(`SUMIF($N${r1}:$N${r2},"${MARK[k]}",${AC[c]}${r1}:${AC[c]}${r2})`, v);
    };
    const memoIn = (i: number) => x.flat[i].line.memo || x.flat[i].ancestors.some((a) => x.flat.find((y) => y.line.id === a)?.line.memo);
    x.flat.forEach((f, i) => {
      const l = f.line, o = old.get(l.id), name = '  '.repeat(f.depth) + l.name, isNew = !o && !l.children, gone = !l.children && !!o && l.qty === 0 && o.line.qty !== 0;
      const pair = (['b', 'a'] as const).map((k): Cell[] => {
        const r = rowAt(x, i, k), a = k === 'a' ? f.amount : o?.amount ?? { t: 0, l: 0, m: 0, e: 0 }, strike = gone && k === 'a' ? { strike: true } : {};
        const color = colorOf(k), C = (v: Cell): Cell => (typeof v === 'object' && v ? { ...v, ...(color && !v.input ? { color } : {}), ...strike } : v === '' ? '' : { v: v ?? '', ...(color ? { color } : {}), ...strike });
        info[r - 1] = { id: l.id, group: !!l.children, depth: f.depth, kind: k, isNew, gone, section: x.section };
        const ink = { color: '182B2D', ...(gone ? { strike: true } : {}) }, h: Cell[] = [{ v: name, ...ink, wrap: true }, { v: l.spec, ...ink, wrap: true }];
        if (l.children) {
          const inner = innerOf(x.flat, i), sub = !!memoIn(i);
          const c = (q: keyof typeof AC) => C(sumOf(inner, k, q, a[q], sub));
          style[r - 1] = f.depth === 0 ? 'group' : 'group2';
          return [...h, '', { v: l.unit, ...ink }, '', c('t'), '', c('l'), '', c('m'), '', c('e'), '', ''];
        }
        const mark = memoIn(i) ? '' : MARK[k];
        if (k === 'b' && !o) return [...h, '', { v: l.unit, ...ink }, '', '', '', '', '', '', '', '', C('신규'), ''];
        const price = (c: Col): Cell => {
          const v = k === 'b' ? o!.line[U[c]] : l[U[c]];
          if (k === 'b') return C(fx(b.ref('nae:start', `${l.id}.${c}`), v));
          if (o) return C(fx(`${PC[c]}${rowAt(x, i, 'b')}`, v));
          // 신규 단가는 신규단가 총괄표의 적용 단가에서 온다
          return b.has('newsum', `${l.id}.${c}`) ? C(fx(b.ref('newsum', `${l.id}.${c}`), v)) : C(0);
        };
        const changed = s.change.qty[l.id] !== undefined && !!o;
        const qty: Cell = k === 'b' ? C({ ...q(b, 'nae:start', o!.line) }) : !o || changed ? inp(l.qty, { z: FMT_QTY, ...strike }) : C(fx(`C${rowAt(x, i, 'b')}`, l.qty, { z: FMT_QTY }));
        const M = (c: Col) => C(fx(T0(`C${r}*${PC[c]}${r}`), a[c]));
        const v = k === 'b' ? o!.line : l;
        return [...h, qty, { v: l.unit, ...ink }, C(fx(`G${r}+I${r}+K${r}`, v.lu + v.mu + v.eu)), C(fx(`H${r}+J${r}+L${r}`, a.t)), price('l'), M('l'), price('m'), M('m'), price('e'), M('e'),
          C(k === 'a' ? (gone ? '삭제' : isNew ? [refNote(b, l) || l.note || '', '신규'].filter(Boolean).join(', ') : changed ? '수량 변경' : '') : refNote(b, l)), mark];
      });
      const r0 = x.r0 + i * 2;
      if (top.a === 0) pair.reverse();
      for (const c of [0, 1, 3]) pair[1][c] = '';
      rows.push(...pair);
      merges.push(mergeV(0, r0), mergeV(1, r0), mergeV(3, r0));
    });
    if (x.sumRow) {
      const inner = x.flat.map((_, i) => i).filter((i) => !memoIn(i)), tops = x.tops.map((i) => x.flat[i]);
      const pair = (['b', 'a'] as const).map((k): Cell[] => { const c = (q: keyof typeof AC): Cell => ({ ...sumOf(inner, k, q, tops.reduce((z, f) => z + (k === 'a' ? f.amount[q] : old.get(f.line.id)?.amount[q] ?? 0), 0), false), ...(colorOf(k) ? { color: colorOf(k) } : {}) }); style[x.sumRow + top[k] - 1] = 'total'; return [{ v: `${SEC_NAME[x.section]} 합계`, color: '182B2D' }, '', '', '', '', c('t'), '', c('l'), '', c('m'), '', c('e'), '', '']; });
      if (top.a === 0) pair.reverse();
      pair[1][0] = '';
      rows.push(...pair); merges.push(mergeV(0, x.sumRow));
    }
  }
  Object.assign(out.spec, { widths: [...NAE_W.map((w, i) => (i === 3 && b.draft && s.change.added.length && !s.changeConfirmed ? 10 : w)), 6], head: [2, 3], merges, rowStyle: style, colFmt: { 2: FMT_QTY }, colAlign: { 3: 'center' }, hide: [13], area: { rows: rows.length, cols: 13 } });
  out.more = { rows: info, two: true };
};

export const end: Maker = (b, out) => {
  const cost = (k: string) => b.ref('cost:change', `a.${k}`);
  nae(b, out, '준공내역서', b.m.end.sheet, {
    qty: (l) => (l.id.startsWith('SET-') ? 1 : q(b, 'nae:change', l)),
    price: (l, c) => {
      if (!l.id.startsWith('SET-')) return p(b, 'nae:change', l, c);
      if (c !== 'e') return 0;
      const k = l.id.slice(4);
      return fx(`${b.ref('settle', `v.${k}`)}-${k === 'waste' ? cost('waste') : b.ref('settle', `p.${k}`)}`, l.eu);
    },
  });
};

export const baseId = (b: string) => (b === 'change' || b.startsWith('chg') || b.startsWith('phase') ? `nae:${b}` : 'nae:start');
export const phase: Maker = (b, out, id) => {
  const i = Number(id.slice(9)), from = `nae:${contractKey(b.s)}`;
  nae(b, out, `${b.s.phases[i].name} 내역서`, b.m.phases[i].sheet, { qty: (l) => inp(l.qty, { z: FMT_QTY }), price: (l, c) => p(b, from, l, c) });
};
/** nae:roundN (금회) · nae:roundN.prev (전회까지) · nae:roundN.cum (누계) */
export const round: Maker = (b, out, id) => {
  const [a, part] = id.slice(9).split('.'), i = Number(a), d = b.m.rounds[i], from = baseId(d.base);
  const sh = part === 'prev' ? d.prev : part === 'cum' ? d.cum : d.sheet, past = d.counted.filter((k) => k < i);
  const before = (l: Line): Cell => {
    const known = past.filter((k) => b.has(`nae:round${k}`, `${l.id}.q`)), rest = past.filter((k) => !known.includes(k)).reduce((z, k) => z + (b.s.progress[l.id]?.[k] ?? 0), 0);
    return known.length ? fx(known.map((k) => b.ref(`nae:round${k}`, `${l.id}.q`)).join('+') + (rest ? `+${rest}` : ''), l.qty, { z: FMT_QTY }) : inp(l.qty, { z: FMT_QTY });
  };
  nae(b, out, `기성내역서 (${b.s.rounds[i].name}, ${{ prev: '전회까지', cum: '누계' }[part] ?? '금회'})`, sh, {
    qty: (l) => (part === 'prev' ? before(l) : part === 'cum' ? fx(`${b.ref(`nae:round${i}.prev`, `${l.id}.q`)}+${b.ref(`nae:round${i}`, `${l.id}.q`)}`, l.qty, { z: FMT_QTY }) : inp(l.qty, { z: FMT_QTY })),
    price: (l, c) => p(b, from, l, c),
  });
  // 편집 화면에서는 금회 수량을 쓰는 칸이 들어가게 넓힌다
  if (b.draft && !part) out.spec.widths = NAE_W.map((w, k) => (k === 2 ? w + 5 : w));
};

/** 하도급내역서 — 단가 = TRUNC(도급 단가 × 하도급률, 0). 아래에 원가 비목 줄을 잇는다 */
export const sub: Maker = (b, out, id) => {
  const k = Number(id.slice(7)), x = b.m.subs[k], rate = b.abs('info', `v${k}.rate`);
  nae(b, out, `하도급내역서 (${x.vendor})`, x.sheet, {
    onlyMain: true,
    qty: (l) => q(b, 'nae:start', l),
    price: (l, c) => fx(T0(`${b.ref('nae:start', `${l.id}.${c}`)}*${rate}`), l[U[c]]),
  });
  costTail(b, out, x, `cost:sub${k}`, x.S);
};
/** 하도급대상 내역서 — nae:dobjN 은 설계 단가, nae:tobjN 은 도급 단가 */
export const obj: Maker = (b, out, id) => {
  const des = id.startsWith('nae:dobj'), x = b.m.subs[Number(id.slice(8))], from = des ? 'nae:design' : 'nae:start';
  nae(b, out, `하도급대상 내역서 (${des ? '설계' : '도급'}, ${x.vendor})`, des ? x.pSheet : x.tSheet, { onlyMain: true, qty: (l) => q(b, from, l), price: (l, c) => p(b, from, l, c) });
  costTail(b, out, x, `cost:${id.slice(4)}`, des ? x.P : x.T);
};
/** 하도급 쪽 내역서 아래에 원가 비목 줄을 잇는다 */
function costTail(b: Book, out: Built, x: SubDoc, cid: string, V: Cells): void {
  const rows = out.spec.rows;
  const fee = new Set<string>(x.fees.map((f) => f.key)), std = new Set(costLines().map((c) => c.key));
  for (const c of allCost(b)) {
    if (c.key === 'dir' || c.key === 'waste' || c.key === 'tech' || (!std.has(c.key) && (!fee.has(c.key) || x.mode(c.key as never) === 'none'))) continue;
    if (c.total) out.spec.rowStyle![rows.length] = 'group2';
    rows.push([c.name, '', c.total ? '' : 1, c.total ? '' : '식', '', fx(b.ref(cid, `a.${c.key}`), V[c.key] ?? 0), '', '', '', '', '', '', x.mode(c.key as never) === 'none' && !c.total && c.key !== 'profit' && c.key !== 'vat' ? '원도급 부담' : '']);
  }
}

/** 공종 아래에 잇는 원가 비목 줄 */
export const costLines = (): { key: string; name: string; total?: boolean }[] => [
  { key: 'dir', name: '직접공사비', total: true }, { key: 'il', name: '간접노무비' }, { key: 'ind', name: '산재보험료' }, { key: 'emp', name: '고용보험료' }, { key: 'health', name: '건강보험료' }, { key: 'pension', name: '연금보험료' },
  { key: 'care', name: '노인장기요양보험료' }, { key: 'retire', name: '퇴직공제부금비' }, { key: 'machGuar', name: '건설기계대여금지급보증서발급액' }, { key: 'safety', name: '산업안전보건관리비' }, { key: 'env', name: '환경보전비' }, { key: 'etc', name: '기타경비' },
  { key: 'D', name: '순공사원가', total: true }, { key: 'gen', name: '일반관리비' }, { key: 'profit', name: '이윤' }, { key: 'tech', name: '기술사용료' }, { key: 'waste', name: '폐기물처리비' }, { key: 'H', name: '공급가액', total: true }, { key: 'vat', name: '부가가치세' }, { key: 'J', name: '총공사비', total: true },
];
const W16 = [30, 20, 6, 9, 6, 13, 15, 9, 6, 13, 15, 9, 6, 13, 15, 10];
const head16 = (a: string[], s: [string, string], last: string): Cell[][] => [['공종', '규격', '단위', ...a.flatMap((t) => [t, '', '', '']), last], ['', '', '', ...a.flatMap(() => ['수량', '단위', ...s]), '']];
const merges16 = () => [0, 1, 2, 15].map((c) => mergeV(c, 3)).concat([3, 7, 11].map((c) => mergeH(3, c, 4)));
const FMT16 = { 3: FMT_QTY, 7: FMT_QTY, 11: FMT_QTY }, AL16 = { 2: 'center', 4: 'center', 8: 'center', 12: 'center' } as const;
/** 원가계산서에 따로 있는 비목(추가 비목 · 경비 공종)까지 */
const inCost = (b: Book) => (c: { key: string }) => c.key === 'dir' || b.m.start.cost.rows.some((r) => r.key === c.key);
const allCost = (b: Book) => { const l = costLines().filter(inCost(b)), i = l.findIndex((c) => c.key === 'etc' || c.key === 'D'), j = l.findIndex((c) => c.key === 'H'), more = b.m.start.cost.rows.filter((r) => r.extra || r.sheet || ((r.key === 'subGuar' || r.key === 'perfGuar') && r.amount)); return [...l.slice(0, i), ...more.filter((r) => r.group).map((r) => ({ key: r.key as string, name: r.label, total: false })), ...l.slice(i, j), ...more.filter((r) => !r.group).map((r) => ({ key: r.key as string, name: r.label, total: false })), ...l.slice(j)]; };
export { allCost };

/** 원하도급대비내역서 */
export const cmp: Maker = (b, out, id) => {
  const k = Number(id.slice(7)), x = b.m.subs[k], flat = mainRows(b.m.start.sheet), rows = out.spec.rows, style: SheetSpec['rowStyle'] = {}, sub = new Map(flatten(x.sheet.sections[0].lines).map((r) => [r.line.id, r]));
  rows.push(...titleRows(b, `원하도급대비내역서 (${x.vendor})`), ...head16(['도급액', '하도급대상액', '하도급액'], ['단가', '금액'], '하도급률'));
  flat.forEach((f, i) => { for (const [c, n] of [['G', 'j'], ['K', 't'], ['O', 's']]) out.at[`${f.line.id}.${n}`] = `${c}${5 + i}`; });
  const ratio = (r: number, a: number, c: number): Cell => fx(`IF(K${r}=0,"",O${r}/K${r})`, c ? a / c : '', { z: '0.00%', align: 'right' });
  flat.forEach((f, i) => {
    const r = 5 + i, l = f.line, name = '  '.repeat(f.depth) + l.name, o = sub.get(l.id);
    if (l.children) {
      const inner = innerOf(flat, i), leaf = inner.filter((j) => x.has.has(flat[j].line.id)), t = leaf.reduce((z, j) => z + flat[j].amount.t, 0), s = o?.amount.t ?? 0, all = inner.map((j) => 5 + j);
      const c = (col: string, v: number) => fx(sumF('SUBTOTAL', ranges(col, all)), v);
      rows.push([name, l.spec, '', '', '', '', c('G', f.amount.t), '', '', '', c('K', t), '', '', '', c('O', s), ratio(r, s, t)]);
      style[r - 1] = f.depth === 0 ? 'group' : 'group2';
      return;
    }
    const on = !!o, st = (key: string, v: number, z?: string): Cell => fx(b.ref('nae:start', `${l.id}.${key}`), v, z ? { z } : {}), pu = l.lu + l.mu + l.eu;
    rows.push([name, l.spec, l.unit, st('q', l.qty, FMT_QTY), l.unit, st('p', pu), st('at', f.amount.t),
      ...(on ? [fx(`D${r}`, l.qty, { z: FMT_QTY }), l.unit, fx(`F${r}`, pu), fx(`G${r}`, f.amount.t), fx(b.ref(`nae:sub${k}`, `${l.id}.q`), l.qty, { z: FMT_QTY }), l.unit, fx(b.ref(`nae:sub${k}`, `${l.id}.p`), o.line.lu + o.line.mu + o.line.eu), fx(b.ref(`nae:sub${k}`, `${l.id}.at`), o.amount.t), ratio(r, o.amount.t, f.amount.t)] : ['', '', '', 0, '', '', '', 0, ''])]);
  });
  const J = b.m.start.cost, dir = J.get('A') + J.get('dl') + J.get('exp'), fees: Record<number, string> = {};
  out.more = { ...out.more, fees };
  for (const c of allCost(b)) {
    fees[rows.length] = c.key;
    const r = rows.length + 1, v = (o: Record<string, number>) => o[c.key] ?? 0, T = c.key === 'dir' ? x.T.A + x.T.dl + x.T.exp : v(x.T), S = c.key === 'dir' ? x.S.A + x.S.dl + x.S.exp : v(x.S);
    const ref = (n: string) => (c.key === 'dir' ? ['A', 'dl', 'exp'].map((q) => b.ref(`cost:cmp${k}`, `${n}.${q}`)).join('+') : b.ref(`cost:cmp${k}`, `${n}.${c.key}`));
    if (c.total) style[r - 1] = 'group2';
    rows.push([c.name, '', c.total ? '' : '식', '', '', '', fx(ref('a'), c.key === 'dir' ? dir : J.get(c.key as never)), '', '', '', fx(ref('t'), T), '', '', '', fx(ref('s'), S), ratio(r, S, T)]);
  }
  Object.assign(out.spec, { widths: W16, head: [2, 3], merges: merges16(), rowStyle: style, colFmt: FMT16, colAlign: AL16, landscape: true });
};

/** 원하도급대비내역서 (설계가 대비) — 하도급대상액을 설계 단가와 도급 단가로 나란히 놓고 하도급액과 견준다 */
export const dcmp: Maker = (b, out, id) => {
  const k = Number(id.slice(8)), x = b.m.subs[k], flat = mainRows(b.m.start.sheet), des = new Map(mainRows(b.m.design.sheet).map((r) => [r.line.id, r])), rows = out.spec.rows, style: SheetSpec['rowStyle'] = {}, sub = new Map(flatten(x.sheet.sections[0].lines).map((r) => [r.line.id, r])), cid = `cost:dcmp${k}`, sid = `nae:sub${k}`;
  rows.push(...titleRows(b, `원하도급대비내역서 (설계가 대비, ${x.vendor})`), ['공종', '규격', '단위', '하도급대상액 (설계)', '', '', '하도급대상액 (도급)', '', '', '하도급액', '', '', '대비', ''], ['', '', '', ...[0, 1, 2].flatMap(() => ['수량', '단가', '금액']), '설계', '도급']);
  flat.forEach((f, i) => { for (const [c, n] of [['F', 'p'], ['I', 't'], ['L', 's']]) out.at[`${f.line.id}.${n}`] = `${c}${5 + i}`; });
  const ratio = (r: number, s: number, ...v: number[]): Cell[] => ['F', 'I'].map((c, i) => fx(`IF(${c}${r}=0,"",L${r}/${c}${r})`, v[i] ? s / v[i] : '', { z: '0.00%', align: 'right' }));
  flat.forEach((f, i) => {
    const r = 5 + i, l = f.line, name = '  '.repeat(f.depth) + l.name, o = sub.get(l.id);
    if (l.children) {
      const inner = innerOf(flat, i), leaf = inner.filter((j) => x.has.has(flat[j].line.id)), t = leaf.reduce((z, j) => z + flat[j].amount.t, 0), p0 = leaf.reduce((z, j) => z + (des.get(flat[j].line.id)?.amount.t ?? 0), 0), s = o?.amount.t ?? 0, all = inner.map((j) => 5 + j);
      const c = (col: string, v: number) => fx(sumF('SUBTOTAL', ranges(col, all)), v);
      rows.push([name, l.spec, '', '', '', c('F', p0), '', '', c('I', t), '', '', c('L', s), ...ratio(r, s, p0, t)]);
      style[r - 1] = f.depth === 0 ? 'group' : 'group2';
      return;
    }
    const d = des.get(l.id);
    if (!o || !d) { rows.push([name, l.spec, l.unit, '', '', 0, '', '', 0, '', '', 0, '', '']); return; }
    const three = (sh: string, y: FlatRow): Cell[] => [fx(b.ref(sh, `${l.id}.q`), y.line.qty, { z: FMT_QTY }), fx(b.ref(sh, `${l.id}.p`), y.line.lu + y.line.mu + y.line.eu), fx(b.ref(sh, `${l.id}.at`), y.amount.t)];
    rows.push([name, l.spec, l.unit, ...three('nae:design', d), ...three('nae:start', f), ...three(sid, o), ...ratio(r, o.amount.t, d.amount.t, f.amount.t)]);
  });
  const fees: Record<number, string> = {}, dirs = ['A', 'dl', 'exp'];
  out.more = { ...out.more, fees };
  for (const c of allCost(b)) {
    fees[rows.length] = c.key;
    const r = rows.length + 1, v = (o: Record<string, number>) => (c.key === 'dir' ? dirs.reduce((z, q) => z + o[q], 0) : o[c.key] ?? 0), P = v(x.P), T = v(x.T), S = v(x.S);
    const ref = (n: string) => (c.key === 'dir' ? dirs.map((q) => b.ref(cid, `${n}.${q}`)).join('+') : b.ref(cid, `${n}.${c.key}`));
    if (c.total) style[r - 1] = 'group2';
    rows.push([c.name, '', c.total ? '' : '식', '', '', fx(ref('p'), P), '', '', fx(ref('t'), T), '', '', fx(ref('s'), S), ...ratio(r, S, P, T)]);
  }
  Object.assign(out.spec, { widths: [32, 20, 6, 9, 13, 15, 9, 13, 15, 9, 13, 15, 10, 10], head: [2, 3], merges: [0, 1, 2].map((c) => mergeV(c, 3)).concat([mergeH(3, 3, 3), mergeH(3, 6, 3), mergeH(3, 9, 3), mergeH(3, 12, 2)]), rowStyle: style, colFmt: { 3: FMT_QTY, 6: FMT_QTY, 9: FMT_QTY }, colAlign: { 2: 'center' }, landscape: true });
};

/** 직접시공내역서 — 원안은 한 줄, 변경은 변경 · 당초 두 줄 */
export const dir: Maker = (b, out) => {
  const { m, m: { w: { look } } } = b, flat = mainRows(m.start.sheet), two = look.dirTwo, rows = out.spec.rows, style: SheetSpec['rowStyle'] = {}, merges = merges16();
  rows.push(...titleRows(b, '직접시공내역서').map((r) => [...r]), ...head16(['도급액', '직접시공금액', '하도급대상액'], ['노무비', '합계금액'], '비고').map((r) => (two ? [...r, ''] : r)));
  const n = two ? 2 : 1, chgAt = two && !look.dirTop ? 1 : 0, R = (i: number) => 5 + i * n + chgAt, O = (i: number) => 5 + i * n + (1 - chgAt);
  const costs = allCost(b);
  flat.forEach((f, i) => { for (const [c, k] of [['F', 'jl'], ['G', 'j'], ['J', 'dl'], ['K', 'd'], ['N', 'tl'], ['O', 't']]) out.at[`${f.line.id}.${k}`] = `${c}${R(i)}`; });
  const red = { c: two && look.dirRed ? RED : undefined, o: two && !look.dirRed ? RED : undefined };
  const push = (i: number, name: string, spec: string, unit: string, g: 'group' | 'group2' | '', c: Cell[], o: Cell[]) => {
    const paint = (r: Cell[], col?: string) => (col ? r.map((v): Cell => (v === '' ? '' : typeof v === 'object' && v ? { ...v, color: col } : { v: v ?? '', color: col })) : r);
    const A = [...paint([name, spec, unit, ...c], red.c), ...(two ? [g ? '' : '변경'] : [])], B = [...paint([name, spec, unit, ...o], red.o), ''];
    if (g) { style[R(i) - 1] = g; if (two) style[O(i) - 1] = g; }
    rows.push(...(!two ? [A] : chgAt ? [B, A] : [A, B]));
  };
  let no = 0;
  flat.forEach((f, i) => {
    const l = f.line, r = R(i), a = f.amount, name = f.depth === 0 && l.children ? `${++no}. ${l.name}` : '  '.repeat(f.depth) + l.name;
    const st = (k: string, v: number, z?: string): Cell => fx(b.ref('nae:start', `${l.id}.${k}`), v, z ? { z } : {});
    if (l.children) {
      const inner = innerOf(flat, i), on = inner.filter((j) => m.vendorOf.has(flat[j].line.id)), tl = on.reduce((z, j) => z + flat[j].amount.l, 0), t = on.reduce((z, j) => z + flat[j].amount.t, 0);
      const leaf = inner.filter((j) => !flat[j].line.children);
      const c = (col: string, v: number): Cell => fx(two ? (leaf.length ? `SUMIF($Q${5 + leaf[0] * 2}:$Q${6 + leaf[leaf.length - 1] * 2},"변경",${col}${5 + leaf[0] * 2}:${col}${6 + leaf[leaf.length - 1] * 2})` : '0') : sumF('SUBTOTAL', ranges(col, inner.map((j) => R(j)))), v);
      const J = [c('F', a.l), c('G', a.t)];
      push(i, name, l.spec, '', f.depth === 0 ? 'group' : 'group2', ['', '', ...J, '', '', c('J', a.l - tl), c('K', a.t - t), '', '', c('N', tl), c('O', t), two ? '변경' : ''],
        ['', '', fx(`F${r}`, a.l), fx(`G${r}`, a.t), '', '', fx(`F${O(i)}`, a.l), fx(`G${O(i)}`, a.t), '', '', 0, 0, '당초']);
      return;
    }
    const v = m.vendorOf.get(l.id), on = v !== undefined, Q = st('q', l.qty, FMT_QTY);
    push(i, name, l.spec, l.unit, '', [Q, l.unit, st('al', a.l), st('at', a.t), ...(on ? ['', ''] : [fx(`D${r}`, l.qty, { z: FMT_QTY }), l.unit]), fx(`F${r}-N${r}`, on ? 0 : a.l), fx(`G${r}-O${r}`, on ? 0 : a.t),
      ...(on ? [fx(`D${r}`, l.qty, { z: FMT_QTY }), l.unit, fx(`F${r}`, a.l), fx(`G${r}`, a.t)] : ['', '', 0, 0]), two ? '변경' : on ? m.subs[v].vendor.replace(/\(주\)|㈜/g, '') : ''],
    [Q, l.unit, fx(`F${r}`, a.l), fx(`G${r}`, a.t), fx(`D${O(i)}`, l.qty, { z: FMT_QTY }), l.unit, fx(`F${O(i)}`, a.l), fx(`G${O(i)}`, a.t), '', '', 0, 0, '당초']);
  });
  const J = m.start.cost, val = (c: (k: string) => number, k: string) => (k === 'dir' ? c('A') + c('dl') + c('exp') : c(k));
  costs.forEach((c, j) => {
    const i = flat.length + j, r = R(i), lab = c.key === 'dir' ? 'dl' : c.key === 'il' ? 'il' : '';
    const ref = (n: string, k = c.key): string => (k === 'dir' ? ['A', 'dl', 'exp'].map((q) => b.ref('cost:dir', `${n}.${q}`)).join('+') : b.ref('cost:dir', `${n}.${k}`));
    const a = val((k) => J.get(k as never), c.key), t = val((k) => m.T[k] ?? 0, c.key), al = lab ? J.get(lab) : 0, tl = lab ? m.T[lab] : 0, u = c.total ? '' : '식', one = (x: boolean): Cell => (x && !c.total ? 1 : '');
    const name = c.key === 'D' ? '- 순공사원가 -' : c.key === 'J' ? '◎ 총공사비' : `${++no}. ${c.key === 'dir' ? '순공사비' : c.name}`;
    push(i, name, '', u, c.total ? 'group2' : '', [one(true), u, lab ? fx(ref('a', lab), al) : 0, fx(ref('a'), a), one(true), u, lab ? fx(`F${r}-N${r}`, al - tl) : 0, fx(`G${r}-O${r}`, a - t), one(t > 0), t ? u : '', lab ? fx(ref('t', lab), tl) : 0, fx(ref('t'), t), two ? '변경' : ''],
      [one(true), u, fx(`F${r}`, al), fx(`G${r}`, a), one(true), u, fx(`F${O(i)}`, al), fx(`G${O(i)}`, a), '', '', 0, 0, '당초']);
  });
  // '바뀐 공종만' 볼 때 남길 줄: 하도급으로 넘어간 항목과 그 위 공종
  out.more = { ...out.more, moved: new Set(flat.flatMap((f, i) => (f.line.children ? innerOf(flat, i).some((j) => m.vendorOf.has(flat[j].line.id)) : m.vendorOf.has(f.line.id)) ? Array.from({ length: n }, (_, k) => 5 + i * n + k) : [])) };
  for (let r = 5 + flat.length * n; r <= rows.length; r++) (out.more.moved as Set<number>).add(r);
  Object.assign(out.spec, { widths: two ? [...W16, 6] : W16, head: [2, 3], merges, rowStyle: style, colFmt: FMT16, colAlign: { ...AL16, 15: 'center' }, landscape: true, ...(two ? { pair: 2, hide: [16], area: { rows: rows.length, cols: 16 } } : {}) });
};
export { lineAmount, floor, FMT_WON };
