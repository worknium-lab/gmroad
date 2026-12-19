// 양식 종이: 양식(블록 목록) → 자리 잡기(layout) → 화면 SVG · PDF 가 같은 결과를 씀. 한글 파일은 hwpx.ts
// 글자 폭은 PDF에 넣는 글꼴(나눔명조)로 재므로 화면에서 본 줄바꿈이 그대로 인쇄됨
import { BASE } from '../supabase';

/** 글 안의 표시: 공통 정보 등에서 가져온 값(\u0001) · 비어 있어 사람이 넣을 값(\u0003), 끝은 \u0002. 인쇄에는 나오지 않음 */
export const auto = (s: string) => `\u0001${s}\u0002`;
const MISS = '\u0003넣어 주세요\u0002';
export const val = (s?: string | number | null) => { const t = String(s ?? '').trim(); return t ? auto(t) : MISS; };
export const plain = (s: string) => s.replace(/\u0003[^\u0002]*\u0002/g, '          ').replace(/[\u0001\u0002]/g, '');
export const missing = (f: Form) => (JSON.stringify(f).match(/\\u0003/g) || []).length;

type Align = 'left' | 'center' | 'right';
export type Cell = { text: string; cs?: number; rs?: number; align?: Align; bold?: boolean; bg?: boolean; size?: number; bar?: boolean };      // bar: 공정표 막대. 글자는 막대 아래로
export type Block =
  | { t: 'title'; text: string; size?: number; ls?: number; after?: number }
  | { t: 'kv'; rows: [string, string][]; x?: number; lw: number; size?: number; lh?: number }      // 이름 : 값. 이름은 칸 너비에 고르게 벌림
  | { t: 'p'; text: string; size?: number; align?: Align; lh?: number; x?: number; hang?: number; first?: number; after?: number; bold?: boolean; keep?: boolean }      // keep: 뒤 내용과 떨어져 쪽 끝에 홀로 남지 않게 함
  | { t: 'table'; w: number[]; rows: { h?: number; cells: Cell[] }[]; size?: number; bare?: boolean; pad?: number }      // bare: 선 없이
  | { t: 'org'; h: number; boxes: { x: number; y: number; w: number; h: number; head: string; text: string }[]; links: [number, number][] }      // 조직도. x · w 는 종이 너비의 비율
  | { t: 'gap'; h: number } | { t: 'flex' } | { t: 'page' } | { t: 'rule' };
/** 공식 서식 위에 얹는 값. 자리(x · y · w · h)에 맞게 글자를 줄임. low: 아래에 붙임, fill: 원본을 가리는 흰 바탕 · 다시 긋는 선 */
export type Mark = { x: number; y: number; w: number; h: number; s: string; size?: number; align?: Align; low?: boolean; fill?: 'white' | 'line'; c?: 'red' };
/** 법정 서식처럼 공식 파일을 그대로 바탕에 쓰는 양식. id: public/forms 의 파일 이름, v · rows: 한글 파일의 칸에 넣을 값 (hwp.ts) */
export type Base = { id: string; pages: Mark[][]; v: Record<string, string>; rows: string[][]; red?: 0 | 1 };      // red: 변경 · 당초 두 줄(\n)짜리 칸에서 빨강인 줄
export type Form = { box?: boolean; land?: boolean; blocks: Block[]; base?: Base };      // land: A4 가로

export const W = 595.28, H = 841.89;
export const sizeOf = (f: Form): [number, number] => (f.land ? [H, W] : [W, H]);
export type Op = { k: 'text'; x: number; y: number; s: string; size: number; bold?: boolean; w: number; hl?: 'auto' | 'miss'; c?: 'red' } | { k: 'line'; x1: number; y1: number; x2: number; y2: number; w: number; c?: 'gray' } | { k: 'fill'; x: number; y: number; w: number; h: number; c?: 'bar' | 'white' };
type Measure = (s: string, size: number, bold?: boolean) => number;
export type Fonts = { measure: Measure; has: (ch: string) => boolean; reg: ArrayBuffer; bold: ArrayBuffer };

const fonts: Record<string, Promise<Fonts> | undefined> = {};
/** 글꼴은 양식을 처음 열 때 한 번만 받음. base: 공통 서식은 원본이 고딕(굴림)이라 값도 나눔고딕으로 */
export function loadFonts(base = false): Promise<Fonts> {
  const key = base ? 'base' : 'form';
  return fonts[key] ??= (async () => {
    const get = async (n: string) => { const r = await fetch(`${BASE}fonts/${n}.ttf`); if (!r.ok) throw new Error('양식 글꼴을 받지 못했습니다'); return r.arrayBuffer(); };
    const [kit, reg, bold] = await Promise.all([import('@pdf-lib/fontkit').then((m) => m.default), get(base ? 'NanumGothic-Regular' : 'NanumMyeongjo-Regular'), base ? null : get('NanumMyeongjo-Bold')]).then(([k, r, b]) => [k, r, b || r] as const);
    for (const [b, weight] of [[reg, '400'], [bold, '700']] as const) document.fonts.add(await new FontFace(base ? 'NiumBase' : 'NiumForm', b.slice(0), { weight }).load());
    const faces: any[] = [reg, bold].map((b) => kit.create(new Uint8Array(b) as any)), has = (ch: string) => faces[0].hasGlyphForCodePoint(ch.codePointAt(0)!) as boolean;
    const face = faces.map((f) => { const c = new Map<string, number>(); return (ch: string) => { let w = c.get(ch); if (w === undefined) c.set(ch, (w = has(ch) ? f.glyphForCodePoint(ch.codePointAt(0)!).advanceWidth / f.unitsPerEm as number : other(ch, f === faces[1]).w)); return w; }; });
    return { reg, bold, has, measure: (s: string, size: number, b?: boolean) => [...s].reduce((a, ch) => a + face[b ? 1 : 0](ch), 0) * size };
  })().catch((e) => { fonts[key] = undefined; throw e; });
}

/** 나눔명조에 없는 글자(①, ㎡, Ⅱ, 한자 등)는 화면 글꼴로 그린 그림을 PDF에 넣음. 빼먹고 인쇄되는 일이 없게 함 */
export const PX = 200; const drawn = new Map<string, { w: number; png: string }>();
export function other(ch: string, bold = false) {
  const k = (bold ? 'b' : '') + ch; let o = drawn.get(k); if (o) return o;
  const cv = document.createElement('canvas'), font = `${bold ? 700 : 400} ${PX}px NiumForm, serif`; let g = cv.getContext('2d')!; g.font = font;
  const w = g.measureText(ch).width; cv.width = Math.max(1, Math.ceil(w)); cv.height = PX * 1.4; g = cv.getContext('2d')!; g.font = font; g.fillStyle = '#121212'; g.fillText(ch, 0, PX);
  drawn.set(k, (o = { w: w / PX, png: cv.toDataURL('image/png') })); return o;
}

type Ch = { c: string; m: '' | 'auto' | 'miss' };
type Run = { s: string; hl?: 'auto' | 'miss'; w: number };
const chars = (text: string): Ch[] => { let m: Ch['m'] = ''; const out: Ch[] = []; for (const c of text) { if (c === '\u0001') m = 'auto'; else if (c === '\u0003') m = 'miss'; else if (c === '\u0002') m = ''; else out.push({ c, m }); } return out; };

/** 낱말 단위로 줄바꿈. 한 낱말이 줄보다 길면 글자에서 끊음 */
function wrap(text: string, width: (line: number) => number, me: Measure, size: number, bold?: boolean): { runs: Run[]; w: number }[] {
  const lines: Ch[][] = [];
  for (const para of chars(text).reduce<Ch[][]>((a, c) => { if (c.c === '\n') a.push([]); else a[a.length - 1].push(c); return a; }, [[]])) {
    let cur: Ch[] = [], w = 0, i = 0;
    while (i < para.length) {
      let j = i; while (j < para.length && para[j].c !== ' ') j++;
      const word = para.slice(i, j), ww = word.reduce((a, c) => a + me(c.c, size, bold), 0), max = width(lines.length);
      if (w + ww > max && cur.length) { while (cur.length && cur[cur.length - 1].c === ' ') cur.pop(); if (cur.length) { lines.push(cur); cur = []; w = 0; continue; } }
      for (const c of word) { const cw = me(c.c, size, bold); if (w + cw > width(lines.length) && cur.length) { lines.push(cur); cur = []; w = 0; } cur.push(c); w += cw; }
      i = j; while (i < para.length && para[i].c === ' ') { cur.push(para[i]); w += me(' ', size, bold); i++; }
    }
    lines.push(cur);
  }
  return lines.map((l) => {
    const runs: Run[] = [];
    for (const c of l) { const hl = c.m || undefined, r = runs[runs.length - 1]; if (r && r.hl === hl) r.s += c.c; else runs.push({ s: c.c, hl, w: 0 }); }
    runs.forEach((r) => (r.w = me(r.s, size, bold)));
    return { runs, w: runs.reduce((a, r) => a + r.w, 0) };
  });
}
/** 글자를 칸 너비에 고르게 벌림 ("1. 공사명" 은 번호를 두고 뒤만) */
function spread(s: string, x: number, y: number, lw: number, size: number, me: Measure): Op[] {
  const n = s.match(/^(?:\d+|[가-하])\. /)?.[0] || '', cs = [...s.slice(n.length).replace(/ /g, '')], x0 = x + (n ? 17 : 0), sum = cs.reduce((a, c) => a + me(c, size), 0), g = cs.length > 1 ? Math.max(0, (x + lw - x0 - sum) / (cs.length - 1)) : 0;
  const out: Op[] = n ? [{ k: 'text', x, y, s: n.trim(), size, w: 0 }] : [];
  let at = x0; for (const c of cs) { const w = me(c, size); out.push({ k: 'text', x: at, y, s: c, size, w }); at += w + g; }
  return out;
}

/** 조직도의 선과 상자. 왼쪽 위를 (0, 0) 으로 보고 폭 IW 에 맞춤. 화면 · PDF · 한글이 같이 씀 */
export type Seg = [number, number, number, number];
export function orgShape(b: Extract<Block, { t: 'org' }>, IW: number) {
  const segs: Seg[] = [], line = (x1: number, y1: number, x2: number, y2: number) => segs.push([x1, y1, x2, y2]);
  const rects = b.boxes.map((o) => ({ x: o.x * IW, y: o.y, w: o.w * IW, h: o.h, hh: o.head.split('\n').length * 13 + 8 })), at = (i: number) => rects[i];
  for (const [i, j] of b.links) { const a = at(i), c = at(j);
    if (a.y + a.h <= c.y) { const x1 = a.x + a.w / 2, x2 = c.x + c.w / 2, side = x2 < x1 ? c.x + c.w : c.x, my = c.y + c.h / 2; if (Math.abs(x1 - x2) < 1) line(x1, a.y + a.h, x1, c.y); else if (a.w > c.w || b.boxes.filter((_, k) => k !== i && b.boxes[k].y === b.boxes[i].y).length === 0) { const m = (a.y + a.h + c.y) / 2; line(x1, a.y + a.h, x1, m); line(x1, m, x2, m); line(x2, m, x2, c.y); } else { line(x1, a.y + a.h, x1, my); line(x1, my, x1 < x2 ? c.x : side === c.x ? c.x + c.w : side, my); } }
    else { const left = a.x < c.x, x1 = left ? a.x + a.w : a.x, x2 = left ? c.x : c.x + c.w, my = a.y + a.h / 2, m = (x1 + x2) / 2, ty = c.y + c.h / 2; line(x1, my, m, my); line(m, my, m, ty); line(m, ty, x2, ty); } }
  for (const r of rects) for (const s of [[r.x, r.y, r.x + r.w, r.y], [r.x, r.y + r.hh, r.x + r.w, r.y + r.hh], [r.x, r.y + r.h, r.x + r.w, r.y + r.h], [r.x, r.y, r.x, r.y + r.h], [r.x + r.w, r.y, r.x + r.w, r.y + r.h]] as Seg[]) segs.push(s);
  return { segs, rects };
}

export function layout(form: Form, me: Measure, print = false): { pages: Op[][]; flex: number } {
  const [W, H] = sizeOf(form), M = form.land ? 46 : form.box ? 48 : 62, PAD = form.box ? 30 : 0, X = M + PAD, IW = W - X * 2, top = M + (form.box ? 34 : 0), bottom = H - M - (form.box ? 24 : 0);
  const T = (s: string) => (print ? plain(s) : s);
  if (form.base) return { flex: 0, pages: form.base.pages.map((l) => l.flatMap((m): Op[] => {
    if (m.fill === 'white') return [{ k: 'fill', x: m.x, y: m.y, w: m.w, h: m.h, c: 'white' }];
    if (m.fill) return [{ k: 'line', x1: m.x, y1: m.y, x2: m.x + m.w, y2: m.y + m.h, w: 0.36, c: 'gray' }];
    let size = m.size || 9.5, ls = wrap(T(m.s), () => m.w, me, size); while (size > 6 && (ls.length * size * 1.22 > m.h || ls.some((k) => k.w > m.w))) ls = wrap(T(m.s), () => m.w, me, (size -= 0.25));
    const lh = size * 1.22, y = m.low ? m.y + m.h - ls.length * lh : m.y + (m.h - ls.length * lh) / 2;
    return ls.flatMap((k, i) => { let at = m.x + (m.align === 'center' ? (m.w - k.w) / 2 : m.align === 'right' ? m.w - k.w : 0); return k.runs.flatMap((r): Op[] => { const x = at; at += r.w; return r.s.trim() ? [{ k: 'text', x, y: y + i * lh + size * 0.95, s: r.s, size, w: r.w, hl: r.hl, c: m.c }] : []; }); });
  })) };
  type Row = { h: number; flex?: boolean; space?: boolean; brk?: boolean; keep?: boolean; draw?: (y: number) => Op[] };
  const rows: Row[] = [];
  const runOps = (l: { runs: Run[]; w: number }, x: number, y: number, w: number, align: Align | undefined, size: number, bold?: boolean): Op[] => {
    let at = x + (align === 'center' ? (w - l.w) / 2 : align === 'right' ? w - l.w : 0); const out: Op[] = [];
    for (const r of l.runs) { if (r.s.trim()) out.push({ k: 'text', x: at, y, s: r.s, size, bold, w: r.w, hl: r.hl }); at += r.w; }
    return out;
  };
  for (const b of form.blocks) {
    if (b.t === 'gap') rows.push({ h: b.h, space: true });
    else if (b.t === 'flex') rows.push({ h: 0, flex: true });
    else if (b.t === 'page') rows.push({ h: 0, brk: true });
    else if (b.t === 'rule') rows.push({ h: 14, draw: (y) => [{ k: 'line', x1: X, y1: y + 7, x2: X + IW, y2: y + 7, w: 0.8 }] });
    else if (b.t === 'title') {
      let size = b.size || 22; const s = T(b.text), ls = (b.ls ?? 0.3), cs = [...s], wide = () => me(s, size, true) + size * ls * (cs.length - 1);
      while (wide() > IW && size > 12) size -= 0.5;
      rows.push({ h: size * 1.5, draw: (y) => { let at = X + (IW - wide()) / 2; return cs.map((c) => { const w = me(c, size, true), o: Op = { k: 'text', x: at, y: y + size, s: c, size, bold: true, w }; at += w + size * ls; return o; }).filter((o) => o.k === 'text' && o.s.trim()); } }, { h: b.after ?? 26, space: true });
    } else if (b.t === 'kv') {
      const size = b.size || 12, x = X + (b.x || 0), lh = size * (b.lh || 1.9), vx = x + b.lw + 18;
      for (const [label, v] of b.rows) { const ls = wrap(T(v), () => X + IW - vx, me, size); ls.forEach((l, i) => rows.push({ h: i < ls.length - 1 ? size * 1.45 : lh, draw: (y) => [...(i ? [] : [...spread(label, x, y + size, b.lw, size, me), { k: 'text', x: x + b.lw + 6, y: y + size, s: ':', size, w: 3 } as Op]), ...runOps(l, vx, y + size, 0, 'left', size)] })); }
    } else if (b.t === 'org') {
      const { segs, rects } = orgShape(b, IW);
      rows.push({ h: b.h, draw: (y) => [...rects.map((r): Op => ({ k: 'fill', x: X + r.x, y: y + r.y, w: r.w, h: r.hh })), ...segs.map(([x1, y1, x2, y2]): Op => ({ k: 'line', x1: X + x1, y1: y + y1, x2: X + x2, y2: y + y2, w: 0.6 })),
        ...b.boxes.flatMap((o, i) => { const r = rects[i], ls = wrap(T(o.text), () => r.w - 8, me, 10.5); return [...o.head.split('\n').flatMap((s, k) => runOps(wrap(s, () => r.w, me, 10)[0], X + r.x, y + r.y + 14 + k * 13, r.w, 'center', 10)), ...ls.flatMap((l, k) => runOps(l, X + r.x, y + r.y + r.hh + (r.h - r.hh - ls.length * 15) / 2 + 11 + k * 15, r.w, 'center', 10.5))]; })] });
    } else if (b.t === 'p') {
      const size = b.size || 12, x0 = b.x || 0, hang = b.hang || 0, lh = size * (b.lh || 1.8), off = (i: number) => x0 + (i ? hang : b.first || 0);
      wrap(T(b.text), (i) => IW - off(i), me, size, b.bold).forEach((l, i) => rows.push({ h: lh, keep: b.keep, draw: (y) => runOps(l, X + off(i), y + size, IW - off(i), b.align, size, b.bold) }));
      if (b.after) rows.push({ h: b.after, space: true });
    } else {
      const pad = b.pad ?? 5, base = b.size || 10.5, sum = b.w.reduce((a, n) => a + n, 0), cw = b.w.map((n) => (n / sum) * IW), cx = cw.reduce<number[]>((a, n) => [...a, a[a.length - 1] + n], [X]);
      const busy: number[] = Array(b.w.length).fill(0), hs = b.rows.map((r) => r.h || 0), put: { r: number; c: number; cell: Cell; lines: ReturnType<typeof wrap>; size: number }[] = [];
      b.rows.forEach((row, r) => { let c = 0; for (const cell of row.cells) { while (busy[c] > r) c++; const cs = cell.cs || 1, size = cell.size || base, lines = wrap(T(cell.text), () => cx[c + cs] - cx[c] - pad * 2, me, size, cell.bold);
        put.push({ r, c, cell, lines, size }); const need = lines.length * size * 1.45 + 9; if ((cell.rs || 1) === 1) hs[r] = Math.max(hs[r], need); for (let k = c; k < c + cs; k++) busy[k] = r + (cell.rs || 1); c += cs; } });
      for (const p of put) if ((p.cell.rs || 1) > 1) { const last = p.r + p.cell.rs! - 1, have = hs.slice(p.r, last + 1).reduce((a, n) => a + n, 0), need = p.lines.length * p.size * 1.45 + 9; if (need > have) hs[last] += need - have; }
      // 세로로 합친 칸이 있는 줄은 함께 옮김
      let r = 0; while (r < b.rows.length) {
        let end = r + 1; for (let k = r; k < end; k++) for (const p of put) if (p.r === k) end = Math.max(end, k + (p.cell.rs || 1));
        const from = r, to = end, ys = [0]; for (let k = from; k < to; k++) ys.push(ys[ys.length - 1] + hs[k]);
        rows.push({ h: ys[ys.length - 1], draw: (y) => put.filter((p) => p.r >= from && p.r < to).flatMap((p) => {
          const x1 = cx[p.c], x2 = cx[p.c + (p.cell.cs || 1)], y1 = y + ys[p.r - from], y2 = y + ys[p.r - from + (p.cell.rs || 1)], lh = p.size * 1.45, y0 = p.cell.bar ? y2 - p.lines.length * lh - 3 : y1 + (y2 - y1 - p.lines.length * lh) / 2;
          return [...(p.cell.bg ? [{ k: 'fill', x: x1, y: y1, w: x2 - x1, h: y2 - y1 } as Op] : []), ...(p.cell.bar ? [{ k: 'fill', x: x1, y: y1 + (y2 - y1) * 0.24, w: x2 - x1, h: (y2 - y1) * 0.28, c: 'bar' } as Op] : []), ...((b.bare ? [] : [[x1, y1, x2, y1], [x1, y2, x2, y2], [x1, y1, x1, y2], [x2, y1, x2, y2]]).map(([a, b1, c, d]) => ({ k: 'line', x1: a, y1: b1, x2: c, y2: d, w: 0.5 }) as Op)), ...p.lines.flatMap((l, i) => runOps(l, x1 + pad, y0 + i * lh + p.size * 1.08, x2 - x1 - pad * 2, p.cell.align, p.size, p.cell.bold))];
        }) });
        r = end;
      }
    }
  }
  const pages: Row[][] = [[]]; let y = top;
  // keep 줄은 뒤따르는 두 줄(표 머리줄과 첫 줄)까지 들어갈 때만 이 쪽에 둠
  const need = (i: number) => { let n = rows[i].h, seen = 0; if (rows[i].keep) for (let k = i + 1; k < rows.length && seen < 2 && !rows[k].brk && !rows[k].flex; k++) { n += rows[k].h; if (!rows[k].space) seen++; } return n; };
  for (const [i, r] of rows.entries()) {
    if (r.brk || (y + need(i) > bottom + 0.1 && pages[pages.length - 1].length && !r.space)) { pages.push([]); y = top; if (r.brk) continue; }
    if (r.space && y === top) continue;                                           // 새 쪽 맨 위에는 빈 간격을 두지 않음
    pages[pages.length - 1].push(r); y += r.h;
  }
  let flex = 0;
  return { pages: pages.map((list) => {
    const n = list.filter((r) => r.flex).length, each = n ? Math.max(0, bottom - top - list.reduce((a, r) => a + r.h, 0)) / n : 0; flex = Math.max(flex, each);
    let at = top; const ops: Op[] = form.box ? [[M, M, W - M, M], [M, H - M, W - M, H - M], [M, M, M, H - M], [W - M, M, W - M, H - M]].map(([x1, y1, x2, y2]) => ({ k: 'line', x1, y1, x2, y2, w: 0.8 })) : [];
    for (const r of list) { if (r.draw) ops.push(...r.draw(at)); at += r.flex ? each : r.h; }
    return ops;
  }), flex };
}

/** fontkit 은 글꼴이 작게 줄면 글자 위치를 2로 나눠 적는데 길이가 홀수인 글자가 있으면 어긋나 글자가 빠짐 → 길이를 짝수로 맞춤 */
export function evenGlyphs(font: any) {
  const make = font.createSubset.bind(font);
  font.createSubset = () => { const s = make(), add = s._addGlyph.bind(s);
    s._addGlyph = (gid: number) => { const n = add(gid), b = s.glyf[n]; if (b.length % 2) { const e = new b.constructor(b.length + 1); e.fill(0); e.set(b); s.glyf[n] = e; s.offset++; } return n; };
    return s; };
  return font;
}
export async function toPdf(form: Form, title: string): Promise<Blob> {
  const f = await loadFonts(!!form.base), [{ PDFDocument, rgb }, kit] = await Promise.all([import('pdf-lib'), import('@pdf-lib/fontkit').then((m) => m.default)]);
  const src = form.base && await fetch(`${BASE}forms/${form.base.id}.pdf`); if (src && !src.ok) throw new Error('서식 파일을 받지 못했습니다');
  const doc = src ? await PDFDocument.load(await src.arrayBuffer()) : await PDFDocument.create(); doc.registerFontkit({ create: (b: any) => evenGlyphs((kit as any).create(b)) } as any); doc.setTitle(title);
  const [W, H0] = sizeOf(form), { pages } = layout(form, f.measure, true), bold = pages.some((p) => p.some((o) => o.k === 'text' && o.bold));
  const reg = await doc.embedFont(f.reg, { subset: true }), bd = bold ? await doc.embedFont(f.bold, { subset: true }) : reg, ink = rgb(0.07, 0.07, 0.07);
  const pics = new Map<string, any>();
  const text = async (pg: any, H: number, o: Extract<Op, { k: 'text' }>) => {
    let at = o.x;
    for (const part of [...o.s].reduce<{ s: string; ok: boolean }[]>((a, c) => { const ok = f.has(c), l = a[a.length - 1]; if (l && l.ok && ok) l.s += c; else a.push({ s: c, ok }); return a; }, [])) {
      if (part.ok) pg.drawText(part.s, { x: at, y: H - o.y, size: o.size, font: o.bold ? bd : reg, color: o.c ? rgb(0.702, 0.149, 0.118) : ink });
      else { const { png } = other(part.s, o.bold), im = pics.get(png) || await doc.embedPng(png), k = o.size / PX; pics.set(png, im); pg.drawImage(im, { x: at, y: H - o.y - (im.height - PX) * k, width: im.width * k, height: im.height * k }); }
      at += f.measure(part.s, o.size, o.bold);
    }
  };
  for (const [i, ops] of pages.entries()) {
    const pg = src ? doc.getPage(i) : doc.addPage([W, H0]), H = pg.getHeight();
    for (const o of ops) if (o.k === 'fill') pg.drawRectangle({ x: o.x, y: H - o.y - o.h, width: o.w, height: o.h, color: o.c === 'white' ? rgb(1, 1, 1) : o.c ? rgb(0.788, 0.188, 0.173) : rgb(0.95, 0.95, 0.95) });
    for (const o of ops) {
      if (o.k === 'text') await text(pg, H, o);
      else if (o.k === 'line') pg.drawLine({ start: { x: o.x1, y: H - o.y1 }, end: { x: o.x2, y: H - o.y2 }, thickness: o.w, color: o.c ? rgb(0.5, 0.5, 0.5) : ink });
    }
  }
  return new Blob([(await doc.save()) as BlobPart], { type: 'application/pdf' });
}
