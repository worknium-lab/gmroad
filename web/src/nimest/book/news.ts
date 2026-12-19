// 신규단가 총괄표 — 변경내역서 신규 항목의 단가 근거를 한 장에 (근거마다 원단가 줄과 낙찰률 적용 줄)
import { floor } from '../engine';
import type { Cell, SheetSpec } from '../xlsx';
import { T0, fx, titleRows, type Maker } from './core';
import { NEW_HEAD, NEW_MERGES, designPrice, refText } from './basis';
import { KIND, scopeOf, shortRef, type Kind, type NewPrice } from './scope';

const C3 = ['l', 'm', 'e'] as const, U = { l: 'lu', m: 'mu', e: 'eu' } as const;
const PC = { l: 'H', m: 'J', e: 'L' } as const;

export const newsum: Maker = (b, out) => {
  const { s, m } = b, rows = out.spec.rows, style: SheetSpec['rowStyle'] = {}, red: Record<number, string> = {}, items = scopeOf(s, m, b.draft).prices, bid = b.abs('info', 'bid');
  const block: Record<number, { kind: Kind; ref: string; no: string }> = {};
  rows.push(...titleRows(b, '신규단가 총괄표'), ...NEW_HEAD);
  const put = (x: NewPrice, head: [string, string, Cell], price: (c: typeof C3[number]) => Cell, v: number[], note: string) => {
    const R = rows.length + 1, a = (c: typeof C3[number], i: number): Cell => fx(T0(`${PC[c]}${R}*$D${R}`), v[i]), t = v[0] + v[1] + v[2];
    rows.push([...head, 1, x.unit, fx(`H${R}+J${R}+L${R}`, t), fx(`I${R}+K${R}+M${R}`, t), price('l'), a('l', 0), price('m'), a('m', 1), price('e'), a('e', 2), note]);
    block[R - 1] = { kind: x.kind, ref: x.node?.id ?? '', no: x.no };
    return R;
  };
  let kind = '';
  for (const x of items) {
    if (x.kind !== kind) { kind = x.kind; rows.push(['', KIND[x.kind][0], ...Array(12).fill('')]); style[rows.length - 1] = 'group'; }
    const l = x.line, v = C3.map((c) => l[U[c]]);
    const base = (c: typeof C3[number]): Cell => { const f = designPrice(b, l, c, true); return f ? fx(f, l[U[c]]) : !l.link ? fx(b.ref('quote', `new:${l.id}.${c}`), l[U[c]]) : l[U[c]]; };
    // 기존 근거를 그대로 쓴 것은 비고에 원래 번호를 적는다
    const R = put(x, [x.no, x.name, x.spec], base, v, x.node ? (x.chg ? '' : shortRef(x.node)) : refText(l.ref));
    for (const id of [...x.on, ...x.off]) for (const c of C3) out.at[`base.${id}.${c}`] = `${PC[c]}${R}`;
    for (const id of x.off) for (const c of C3) out.at[`${id}.${c}`] = `${PC[c]}${R}`;
    if (!x.on.length) continue;
    const R2 = put(x, ['', '  낙찰률 적용', fx(bid, s.bidRate, { z: '0.000####%' })], (c) => fx(x.kind === 'unit' && !l.asExpense ? b.ref('n:unit', `rate.${x.node!.id}.${c}`) : T0(`${PC[c]}${R}*${bid}`), floor(l[U[c]] * s.bidRate)), v.map((n) => floor(n * s.bidRate)), '내역서 적용 단가');
    red[R2 - 1] = 'FF0000';
    for (const id of x.on) for (const c of C3) out.at[`${id}.${c}`] = `${PC[c]}${R2}`;
  }
  Object.assign(out.spec, { widths: [11, 28, 20, 6, 6, 12, 12, 12, 12, 12, 12, 12, 12, 15], head: [2, 3], merges: NEW_MERGES, rowStyle: style, rowColor: red, colAlign: { 0: 'center', 3: 'center', 4: 'center' }, landscape: true });
  out.more = { block };
};
