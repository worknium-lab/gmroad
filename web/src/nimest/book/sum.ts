// 내역서 총괄표 — 공종 줄 다음에 원가계산서 비목이 이어진다. 줄은 사용자가 빼고 넣을 수 있다 (work.sum)
import { flatten, type CostRow, type FlatRow } from '../engine';
import { mainRows } from '../model/model';
import type { SumAdd } from '../model/work';
import { FMT_QTY, cellOf, type Cell, type SheetSpec } from '../xlsx';
import { Book, fx, inp, titleRows, type Maker } from './core';
import { RED } from './nae';

export interface SumItem { key: string; name: string; depth: number; line?: FlatRow; cost?: CostRow; add?: SumAdd; total?: boolean; /** 금액이 없어 처음에는 안 보이는 줄 */ idle?: boolean }
export const costLabel = (r: CostRow) => (r.label === '소계' ? `${r.group} 소계` : r.label);
const bare = (k: string) => /^(sub|d?cmp|[dt]obj)/.test(k) || k === 'dir';
/** 하도급 항목만 있는 내역서(하도급 · 하도급대상)의 내역 */
const partOf = (b: Book, k: string) => { const x = b.m.subs[Number(k.replace(/\D/g, ''))]; return k.startsWith('sub') ? x.sheet : k.startsWith('dobj') ? x.pSheet : k.startsWith('tobj') ? x.tSheet : undefined; };
const docOf = (b: Book, k: string) => { const m = b.m, i = Number(k.replace(/\D/g, '')); return k.startsWith('phase') ? m.phases[i] : k.startsWith('round') ? m.rounds[i] : m[(bare(k) ? 'start' : k) as 'start']; };

/** 총괄표에 넣을 수 있는 줄: 내역서의 공종 · 항목과 원가계산서 비목. base 는 처음부터 들어 있는 줄 */
export function sumSource(b: Book, k: string): { lines: SumItem[]; costs: SumItem[]; base: SumItem[] } {
  const d = docOf(b, k), sub = partOf(b, k), sh = sub ?? d.sheet;
  const L = (f: FlatRow): SumItem => ({ key: `g:${f.line.id}`, name: f.line.name.trim(), depth: f.depth, line: f });
  const main = bare(k) ? mainRows(sh) : sh.sections.filter((s) => s.section === 'main').flatMap((s) => flatten(s.lines)), rest = bare(k) ? [] : sh.sections.filter((s) => s.section === 'supplied' || s.section === 'waste').flatMap((s) => flatten(s.lines));
  const last = k.startsWith('round') ? '기성액' : k.startsWith('sub') ? '하도급액' : sub ? '하도급대상액' : '', at = b.get(`cost:${k}`).at;
  const costs = d.cost.rows.filter((r) => !sub || at[`a.${r.key}`]).map((r): SumItem => ({ key: `c:${r.key}`, name: r.key === 'J' && last ? last : costLabel(r), depth: r.group ? 1 : 0, cost: r, idle: (r.key === 'tech' || r.key === 'waste') && !r.amount && !b.m.start.cost.get(r.key) }));
  const lines = main.map(L), tot: SumItem[] = bare(k) ? [{ key: 't:main', name: '직접공사비', depth: 0, total: true }] : [];
  // 원본 총괄표처럼 맨 위에 순공사비 합계. 맨 위 줄 이름이 이미 순공사비면 넣지 않는다
  const net: SumItem[] = bare(k) || !main.length || /^순공사비/.test(main[0].line.name.replace(/\s/g, '')) ? [] : [{ key: 't:net', name: '순공사비', depth: 0, total: true }];
  return { lines: [...net, ...lines, ...tot, ...rest.map(L)], costs, base: [...net, ...lines.filter((x) => x.line!.line.children || (bare(k) && !x.depth)), ...tot, ...costs] };
}
/** 지금 보이는 줄 (뺀 줄은 빼고, 넣은 줄은 정한 자리에) */
export function sumItems(b: Book, k: string): SumItem[] {
  const src = sumSource(b, k), { off, add } = b.m.w.sum, all = new Map([...src.lines, ...src.costs].map((x) => [x.key, x]));
  const own = add.flatMap((a): (SumItem & { at: string })[] => { const s = a.ref ? all.get(a.ref) : undefined; return a.ref ? (s ? [{ ...s, add: a, at: a.at }] : []) : [{ key: `x:${a.id}`, name: a.name ?? '', depth: 0, add: a, at: a.at }]; });
  const moved = new Set(own.map((x) => x.key)), hide = new Set(off), seen = new Set<string>(), out: SumItem[] = [];
  const after = (key: string) => { for (const x of own) if (x.at === key && !seen.has(x.key)) { seen.add(x.key); out.push(x); after(x.key); } };
  after('');
  for (const x of src.base) { if (!moved.has(x.key) && !hide.has(x.key) && !x.idle) out.push(x); if (!moved.has(x.key)) after(x.key); }
  // 자리를 정한 줄이 이 내역서에 없으면 맨 끝에
  for (const x of own) if (!seen.has(x.key)) { seen.add(x.key); out.push(x); after(x.key); }
  return out;
}

export const sum: Maker = (b, out, id) => {
  const k = id.slice(4), { m } = b, rows = out.spec.rows, style: NonNullable<SheetSpec['rowStyle']> = {}, info: Record<number, { key: string; own: boolean; first: boolean }> = {};
  const items = sumItems(b, k), dir = k === 'dir', des = k.startsWith('dcmp'), cmp = des || k.startsWith('cmp'), n = Number(k.replace(/\D/g, ''));
  /** 다른 시트 칸을 값과 함께 끌어온다 */
  const link = (sid: string, key: string, z?: string): Cell => {
    const at = b.get(sid).at[key]; if (!at) return '';
    const [, c, r] = /^([A-Z])(\d+)$/.exec(at)!, v = cellOf(b.get(sid).spec.rows[Number(r) - 1]?.[c.charCodeAt(0) - 65] ?? '').v;
    return fx(b.ref(sid, key), Number(v) || 0, z ? { z } : {});
  };
  const name = (x: SumItem) => '  '.repeat(x.depth) + x.name;
  const tone = (x: SumItem) => (x.total ? 'total' as const : x.line ? (x.line.line.children ? (x.depth ? 'group2' as const : 'group' as const) : undefined) : x.cost?.total ? 'group2' as const : undefined);
  const mark = (x: SumItem, first = true) => { info[rows.length] = { key: x.key, own: !!x.add && !x.add.ref, first }; const t = tone(x); if (t) style[rows.length] = t; };
  if (dir || cmp) {
    const ks = dir ? ['j', 'd', 't'] : des ? ['j', 'p', 't', 's'] : ['j', 't', 's'], cs = dir ? ['a', 'd', 't'] : des ? ['a', 'p', 't', 's'] : ['a', 't', 's'], cid = `cost:${k}`;
    // 하도급률: 하도급액 ÷ 하도급대상액 (설계가 대비는 설계 · 도급 두 칸)
    const last = ks.length, pct: [string, number][] = dir ? [] : des ? [['C', 1], ['D', 2]] : [['C', 1]], sc = 'ABCDE'[last];
    rows.push(...titleRows(b, `내역서 총괄표 (${dir ? '직접시공' : `원하도급 대비${des ? ', 설계가 대비' : ''}, ${m.subs[n].vendor}`})`), ['공종', ...(dir ? ['도급액', '직접시공금액', '하도급대상액'] : des ? ['도급액', '하도급대상액 (설계)', '하도급대상액 (도급)', '하도급액', '대비 (설계)', '대비 (도급)'] : ['도급액', '하도급대상액', '하도급액', '하도급률'])]);
    for (const x of items) {
      const R = rows.length + 1;
      const three = (q: string): Cell[] => cs.map((c) => link(cid, `${c}.${q}`));
      const v: Cell[] = x.line ? ks.map((q) => (des && q === 'j' ? link('nae:start', `${x.line!.line.id}.at`) : link(`nae:${k}`, `${x.line!.line.id}.${q}`))) : x.cost ? three(x.cost.key) : x.total
        ? cs.map((c) => { const p = ['A', 'dl', 'exp'].map((q) => cellOf(link(cid, `${c}.${q}`))); return fx(p.map((y) => y.f).join('+'), p.reduce((z, y) => z + Number(y.v), 0)); })
        : [x.add?.t ? inp(x.add.t) : '', ...Array<Cell>(last - 1).fill('')];
      const num = (i: number) => Number(cellOf(v[i]).v) || 0, s = num(last - 1);
      mark(x);
      rows.push([name(x), ...v, ...pct.map(([c, i]): Cell => (x.line || x.cost || x.total ? fx(`IF(${c}${R}=0,"",${sc}${R}/${c}${R})`, num(i) ? s / num(i) : '', { z: '0.00%', align: 'right' }) : ''))]);
    }
    Object.assign(out.spec, { widths: dir ? [44, 20, 20, 20] : des ? [36, 17, 17, 17, 17, 11, 11] : [42, 18, 18, 18, 11], head: [2], rowStyle: style, landscape: false });
    out.more = { rows: info }; return;
  }
  const two = k === 'change', cid = `cost:${k}`, nid = `nae:${k}`, rated = k !== 'end', what = k.startsWith('sub') ? '하도급' : k.startsWith('dobj') ? '하도급대상 설계' : k.startsWith('tobj') ? '하도급대상 도급' : '';
  rows.push(...titleRows(b, `내역서 총괄표${two ? ' (변경)' : what ? ` (${what}, ${m.subs[n].vendor})` : ''}`), ['공종', '규격', '수량', '단위', '합계', '노무비', '재료비', '경비', '비고']);
  /** 수량부터 경비까지 */
  const vals = (x: SumItem, pre: string): Cell[] => {
    if (x.line) { const l = x.line.line, q = `${pre}${l.id}`, leaf = !l.children; return [leaf ? link(nid, `${q}.q`, FMT_QTY) : '', leaf ? l.unit : '', ...(['t', 'l', 'm', 'e'] as const).map((c): Cell => { const v = link(nid, `${q}.a${c}`); return v === '' ? 0 : v; })]; }
    if (x.total) return ['', '', ...(['t', 'l', 'm', 'e'] as const).map((c) => link(nid, `${pre}main.${c}`))];
    if (x.cost) {
      const key = `${pre || 'a.'}${x.cost.key}`, at = b.get(cid).at[key], R = Number(at?.replace(/\D/g, '')), rc = rated && at ? cellOf(b.get(cid).spec.rows[R - 1]?.[5] ?? '') : undefined;
      const sn = `'${b.get(cid).spec.name.replace(/'/g, "''")}'!`;
      return [rc && rc.v !== '' && rc.v !== undefined && !x.cost.total ? fx(`${sn}F${R}`, rc.v as number, { z: rc.z ?? '0.0###%' }) : '', '', link(cid, key), '', '', ''];
    }
    const a = x.add!, R = rows.length + 1, part = a.l || a.m || a.e, i = (v?: number, z?: string): Cell => (v ? inp(v, z ? { z } : {}) : '');
    return [i(a.qty, FMT_QTY), a.unit ?? '', part ? fx(`SUM(F${R}:H${R})`, (a.l ?? 0) + (a.m ?? 0) + (a.e ?? 0)) : i(a.t), i(a.l), i(a.m), i(a.e)];
  };
  const note = (x: SumItem) => [x.line?.line.memo ? '참고 (합계 제외)' : '', x.add?.note].filter(Boolean).join(', '), spec = (x: SumItem) => x.line?.line.spec ?? x.add?.spec ?? '';
  if (!two) for (const x of items) { mark(x); rows.push([name(x), spec(x), ...vals(x, ''), note(x)]); }
  else {
    const { look } = m.w, low = look.up === 'b', merges: NonNullable<SheetSpec['merges']> = [], paint = (cs: Cell[], on: boolean) => (on ? cs.map((v): Cell => (v === '' ? '' : typeof v === 'object' && v ? { ...v, color: RED } : { v: v ?? '', color: RED })) : cs);
    for (const x of items) {
      const r = rows.length;
      for (const [i, p] of (low ? ['o.', ''] : ['', 'o.']).entries()) { mark(x, !i); rows.push([i ? '' : { v: name(x), wrap: true }, i ? '' : spec(x), ...paint([...vals(x, p), p ? '당초' : '변경'], (i === 0) === look.upRed)]); }
      for (const c of [0, 1]) merges.push({ s: { r, c }, e: { r: r + 1, c } });
    }
    out.spec.merges = merges;
  }
  Object.assign(out.spec, { widths: [38, 16, 10, 6, 17, 16, 16, 16, 13], head: [2], rowStyle: style, landscape: true, colFmt: { 2: FMT_QTY }, colAlign: { 2: 'right', 3: 'center', ...(two ? { 8: 'center' } : {}) } });
  out.more = { rows: info };
};
