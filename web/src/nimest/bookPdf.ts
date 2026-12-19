// 내역서 시트(SheetSpec) → PDF 파일. 서류함에 넣으려면 인쇄 창이 아니라 파일이 있어야 해서 직접 그림
// 모양은 printBook.ts(인쇄 창)와 같게: 표지 A4 가로, 표는 머리글이 쪽마다 반복, 한 쪽 양식(원가계산서)은 A4 안에 들어가게 줄임
import { evenGlyphs, loadFonts, other, PX } from '../lib/forms/paper';
import { gridOf, type GCell, type GRow } from './grid';
import { han, type SheetSpec } from './xlsx';
import { CLAIM_HEAD, rateText } from './book/forms';
import type { PrintItem } from './printBook';

export type BOp = { k: 't'; x: number; y: number; s: string; size: number; bold?: boolean; c?: string } | { k: 'l'; x1: number; y1: number; x2: number; y2: number; w: number; c: string } | { k: 'f'; x: number; y: number; w: number; h: number; c: string };
export interface BPage { w: number; h: number; ops: BOp[] }
type Me = (s: string, size: number) => number;
const MM = 72 / 25.4, A: [number, number] = [595.28, 841.89], BG: Record<string, string> = { group: 'E3F1EA', group2: 'F1F5F2', sum: 'F1F5F2', total: 'FFF2CC' };
const won = (v: number) => v.toLocaleString('ko-KR');

/** 칸 너비에 맞춰 줄바꿈 (낱말이 길면 글자에서) */
function wrap(s: string, w: number, size: number, me: Me): string[] {
  const out: string[] = [];
  for (const para of s.split('\n')) {
    let cur = '';
    for (const word of para.split(/(?<= )/)) {
      if (me(cur + word.trimEnd(), size) <= w) { cur += word; continue; }
      if (cur.trim()) { out.push(cur.trimEnd()); cur = ''; }
      if (/^[\d,.]+$/.test(word.trim())) { cur = word; continue; }       // 금액은 끊지 않고 글자를 줄임(shrink)
      for (const ch of word) { if (cur && me(cur + ch, size) > w) { out.push(cur); cur = ''; } cur += ch; }
    }
    out.push(cur.trimEnd());
  }
  return out;
}
const shrink = (s: string, w: number, size: number, me: Me) => { const x = me(s, size); return x > w && w > 0 ? Math.max(3.5, (size * w) / x) : size; };
/** 한 줄을 칸 안에서 왼쪽 · 가운데 · 오른쪽 · 양끝으로 */
function put(s: string, x: number, w: number, y: number, size: number, align: string, me: Me, o: { bold?: boolean; c?: string }): BOp[] {
  if (!s.trim()) return [];
  if (align === 'distributed') { const cs = [...s.replace(/ /g, '')], sum = cs.reduce((a, c) => a + me(c, size), 0), g = cs.length > 1 ? Math.max(0, (w - sum) / (cs.length - 1)) : 0; let at = x; return cs.map((c) => { const r: BOp = { k: 't', x: at, y, s: c, size, ...o }; at += me(c, size) + g; return r; }); }
  const tw = me(s, size); return [{ k: 't', x: align === 'center' ? x + (w - tw) / 2 : align === 'right' ? x + w - tw : x, y, s, size, ...o }];
}

function table(sh: SheetSpec, me: Me): BPage[] {
  const g = gridOf(sh), W = g.land ? A[1] : A[0], H = g.land ? A[0] : A[1], mx = (g.land ? 10 : 12) * MM, mt = (g.land ? 12 : 14) * MM, mb = 14 * MM, IW = W - mx * 2, size = g.land ? 7.4 : 9, lh = size * 1.28, px = 2.4;
  const len = g.widths.map(() => 0); for (const r of g.rows) for (const c of r.cells) if (c.num && c.cs === 1) { const i = g.cols.indexOf(c.C); len[i] = Math.max(len[i], c.text.length); }
  const w0 = g.widths.map((x, i) => Math.max(x, len[i] * 1.05 + 1)), tot = w0.reduce((a, b) => a + b, 0), X = [mx]; w0.forEach((x) => X.push(X[X.length - 1] + (x / tot) * IW));
  const box = (c: GCell) => { const i = g.cols.indexOf(c.C); return [X[i], X[Math.min(X.length - 1, i + c.cs)]]; }, padL = (c: GCell) => (c.align === 'distributed' ? px : c.pad ? c.pad * 6.75 + px : px);
  const lines = (c: GCell) => { const [a, b] = box(c); return c.num ? [c.text] : wrap(c.text, b - a - padL(c) - px, size, me); };
  const height = (rs: GRow[]) => { const h = rs.map((r) => Math.max(lh, ...r.cells.filter((c) => c.rs === 1).map((c) => lines(c).length * lh)) + 3.4);
    rs.forEach((r, i) => r.cells.forEach((c) => { if (c.rs > 1) { const need = lines(c).length * lh + 3.4, have = h.slice(i, i + c.rs).reduce((a, b) => a + b, 0); if (need > have) h[Math.min(h.length - 1, i + c.rs - 1)] += need - have; } })); return h; };
  const draw = (rs: GRow[], hs: number[], y0: number): BOp[] => { const bg: BOp[] = [], tx: BOp[] = [], ln: BOp[] = []; let y = y0;
    rs.forEach((r, i) => { const cls = r.cls.split(' '), fill = r.head ? 'E6ECE8' : BG[cls.find((k) => BG[k]) ?? ''];
      for (const c of r.cells) { const [a, b] = box(c), h = hs.slice(i, i + c.rs).reduce((p, q) => p + q, 0), bold = r.head || !!fill || cls.includes('b') || !!c.o.bold;
        if (fill) bg.push({ k: 'f', x: a, y, w: b - a, h, c: fill });
        ln.push({ k: 'l', x1: a, y1: y, x2: b, y2: y, w: 0.5, c: '777777' }, { k: 'l', x1: a, y1: y + h, x2: b, y2: y + h, w: 0.5, c: '777777' }, { k: 'l', x1: a, y1: y, x2: a, y2: y + h, w: 0.5, c: '777777' }, { k: 'l', x1: b, y1: y, x2: b, y2: y + h, w: 0.5, c: '777777' });
        const ls = lines(c), iw = b - a - padL(c) - px; ls.forEach((s, k) => { const z = shrink(s, iw, size, me), ty = y + (h - ls.length * lh) / 2 + k * lh + lh / 2 + z * 0.35; const t = put(s, a + padL(c), iw, ty, z, c.align, me, { bold, c: c.color }); tx.push(...t);
          if (c.o.strike && t[0]?.k === 't') ln.push({ k: 'l', x1: t[0].x, y1: ty - z * 0.3, x2: t[0].x + me(s, z), y2: ty - z * 0.3, w: 0.5, c: c.color ?? '000000' }); }); }
      y += hs[i]; }); return [...bg, ...ln, ...tx]; };
  const pages: BPage[] = []; let ops: BOp[] = [], y = mt; const hh = height(g.head), headH = hh.reduce((a, b) => a + b, 0);
  const open = (first: boolean) => { ops = []; y = mt; pages.push({ w: W, h: H, ops });
    if (first && g.title) { ops.push(...put(g.title, mx, IW, y + 16, shrink(g.title, IW, 16, me), 'center', me, { bold: true })); y += 25; }
    if (first && g.note) { const ls = wrap(g.note, IW, 9, me); ls.forEach((s) => { ops.push(...put(s, mx, IW, y + 8.5, 9, 'left', me, { bold: true })); y += 12; }); y += 2; }
    ops.push(...draw(g.head, hh, y)); y += headH; };
  open(true);
  // 세로로 합친 칸이 있는 줄은 한 묶음으로 같은 쪽에
  const body = g.rows.filter((r) => !r.empty), at = new Map(body.map((r, i) => [r.R, i])), done: GRow[][] = [];
  for (let i = 0; i < body.length;) { let end = Math.min(body.length, i + (sh.pair ?? 1)); for (let j = i; j < end; j++) for (const c of body[j].cells) if (c.rs > 1) for (let R = body[j].R + 1; R < body[j].R + c.rs; R++) end = Math.max(end, (at.get(R) ?? j) + 1); done.push(body.slice(i, end)); i = end; }
  for (const rs of done) { const hs = height(rs), h = hs.reduce((a, b) => a + b, 0); if (y + h > H - mb && y > mt + headH + 1) open(false); ops.push(...draw(rs, hs, y)); y += h; }
  return pages;
}

/** 한 쪽 양식 (원가계산서 등) */
function free(sh: SheetSpec, me: Me): BPage[] {
  const g = gridOf(sh), W = g.land ? A[1] : A[0], H = g.land ? A[0] : A[1], mx = (g.land ? 10 : 12) * MM, mt = (g.land ? 12 : 14) * MM, IW = W - mx * 2, all = g.rows.reduce((a, r) => a + (r.h ?? 17), 0), k = Math.min(1, (g.land ? 490 : 755) / all), tot = g.widths.reduce((a, b) => a + b, 0), X = [mx];
  g.widths.forEach((x) => X.push(X[X.length - 1] + (x / tot) * IW));
  const ys = [mt]; g.rows.forEach((r) => ys.push(ys[ys.length - 1] + (r.h ?? 17) * k)); const bg: BOp[] = [], ln: BOp[] = [], tx: BOp[] = [];
  g.rows.forEach((r, i) => r.cells.forEach((c) => { const n = g.cols.indexOf(c.C), a = X[n], b = X[Math.min(X.length - 1, n + c.cs)], y = ys[i], y2 = ys[Math.min(ys.length - 1, i + c.rs)], o = c.o;
    if (o.fill) bg.push({ k: 'f', x: a, y, w: b - a, h: y2 - y, c: o.fill });
    for (const ch of o.bd ?? '') { const thick = ch !== ch.toLowerCase(), l = ch.toLowerCase(), [x1, y1, x3, y3] = l === 'l' ? [a, y, a, y2] : l === 'r' ? [b, y, b, y2] : l === 't' ? [a, y, b, y] : [a, y2, b, y2]; ln.push({ k: 'l', x1, y1, x2: x3, y2: y3, w: thick ? 1.3 : 0.6, c: thick ? '111111' : '666666' }); }
    const size = (o.sz ?? 10) * 0.94 * k, ind = c.align === 'distributed' ? (o.indent ?? 0) * 5 : c.pad * 6.75, x = a + 3 + ind, w = b - a - 6 - ind;
    let z = size, ls = o.wrap || c.text.includes('\n') ? wrap(c.text, w, z, me) : [c.text]; while (ls.length > 1 && ls.length * z * 1.2 > y2 - y && z > 4) ls = wrap(c.text, w, (z -= 0.3), me);
    ls.forEach((s, j) => { const q = shrink(s, w, z, me), ty = (y + y2) / 2 + (j - (ls.length - 1) / 2) * z * 1.2 + q * 0.35, t = put(s, x, w, ty, q, c.align, me, { bold: o.bold || r.cls.split(' ').includes('b'), c: c.color }); tx.push(...t); }); }));
  return [{ w: W, h: H, ops: [...bg, ...ln, ...tx] }];
}

function cover(c: NonNullable<PrintItem['cover']>, me: Me): BPage[] {
  const W = A[1], H = A[0], L = 20 * MM, IW = W - L * 2, ops: BOp[] = [], T = (s: string, x: number, w: number, y: number, size: number, al = 'left', bold = false, col?: string) => ops.push(...put(s, x, w, y, shrink(s, w, size, me), al, me, { bold, c: col })), line = (x: number, w: number, y: number, t: number, col: string) => ops.push({ k: 'l', x1: x, y1: y, x2: x + w, y2: y, w: t, c: col });
  let y = 33 * MM; for (const s of wrap(c.name, IW, 28, me)) { y += 33; T(s, L, IW, y, 28, 'center', true); } T(c.kind, L, IW, (y += 32), 19, 'center');
  const n = c.table ? c.table.length + 1 : c.rows.length, rh = c.table ? 37 : 37, x = L + (c.table ? 8 : 25) * MM, w = IW - (c.table ? 16 : 50) * MM, foot = H - 14 * MM, dy = foot - 106; let ty = y + Math.max(16, (dy - 24 - y - n * rh) / 2);
  line(x, w, ty, 1.4, '182B2D');
  if (c.table) { const cw = [0.16, 0.18, 0.18, 0.18, 0.18, 0.12], at = (i: number) => x + w * cw.slice(0, i).reduce((a, b) => a + b, 0), row = (v: string[], head: boolean) => { v.forEach((s, i) => T(s, at(i) + 4, w * cw[i] - 8, ty + rh / 2 + 5, 14, i ? 'right' : 'left', head || !i || i === 3)); ty += rh; line(x, w, ty, 0.5, head ? '182B2D' : 'CCD3CF'); };
    row(CLAIM_HEAD, true); c.table.forEach((r) => row([r.n, ...r.v.map((v, i) => (i === 4 ? rateText(v.v) : v.v ? won(v.v) : '-'))], false));
  } else c.rows.forEach((r) => { const z = r.main ? 15 : 14, b = ty + rh / 2 + z * 0.35, amt = r.v ? (r.pct ? `${(r.v * 100).toFixed(3)}%` : `₩${won(r.v)}`) : '-', aw = me(amt, z); T(r.n, x + 7, 100, b, z, 'left', true); T(r.pct ? '' : r.v ? `일금 ${han(r.v)}원정` : '-', x + 115, w - 135 - aw, b, z, 'left', !!r.main); T(amt, x + w - aw - 7, aw + 1, b, z, 'left', !!r.main); ty += rh; line(x, w, ty, 0.5, 'CCD3CF'); });
  line(x, w, ty, 0.8, '182B2D'); T(c.date, L, IW, dy, 16, 'center');
  const s = (v: { v?: unknown }) => String(v.v ?? ''), addr = s(c.addr), co = s(c.from), rep = [...s(c.rep)].join(' '), rw = Math.min(IW * 0.5, Math.max(me(addr, 13), me(co, 16), me(`대표이사  ${rep}      (인)`, 13)) + 4), rx = L + IW - rw;
  T(`${s(c.to)} 귀하`, L, rx - L - 70, foot - 4, 19, 'left', true); T(c.role, rx - 60, 48, foot - 46, 13, 'right', false, '55666A'); T(addr, rx, rw, foot - 46, 13); T(co, rx, rw, foot - 24, 16, 'left', true); T(`대표이사  ${rep}`, rx, rw - 26, foot - 4, 13); T('(인)', rx + me(`대표이사  ${rep}`, 13) + 14, 26, foot - 4, 13, 'left', false, '55666A');
  return [{ w: W, h: H, ops }];
}
/** 자리 잡기만 (테스트에서도 씀) */
export const bookPages = (items: PrintItem[], me: Me): BPage[] => items.flatMap((x) => (x.cover ? cover(x.cover, me) : x.spec.free ? free(x.spec, me) : table(x.spec, me)));

export async function bookPdf(title: string, items: PrintItem[]): Promise<Blob> {
  const f = await loadFonts(true), [{ PDFDocument, rgb, pushGraphicsState, popGraphicsState, setTextRenderingMode, setLineWidth, setStrokingRgbColor }, kit] = await Promise.all([import('pdf-lib'), import('@pdf-lib/fontkit').then((m) => m.default)]);
  const doc = await PDFDocument.create(); doc.registerFontkit({ create: (b: any) => evenGlyphs((kit as any).create(b)) } as any); doc.setTitle(title);
  const font = await doc.embedFont(f.reg, { subset: true }), pics = new Map<string, any>(), hex = (c: string) => [0, 2, 4].map((i) => parseInt(c.slice(i, i + 2), 16) / 255) as [number, number, number], me: Me = (s, z) => f.measure(s, z);
  for (const p of bookPages(items, me)) {
    const pg = doc.addPage([p.w, p.h]);
    for (const o of p.ops) {
      if (o.k === 'f') pg.drawRectangle({ x: o.x, y: p.h - o.y - o.h, width: o.w, height: o.h, color: rgb(...hex(o.c)) });
      else if (o.k === 'l') pg.drawLine({ start: { x: o.x1, y: p.h - o.y1 }, end: { x: o.x2, y: p.h - o.y2 }, thickness: o.w, color: rgb(...hex(o.c)) });
      else {
        const col = hex(o.c ?? '121212'); let at = o.x;
        if (o.bold) pg.pushOperators(pushGraphicsState(), setTextRenderingMode(2), setLineWidth(o.size * 0.032), setStrokingRgbColor(...col));       // 굵은 나눔고딕 파일을 따로 받지 않고 테두리로 굵게
        for (const part of [...o.s].reduce<{ s: string; ok: boolean }[]>((a, c) => { const ok = f.has(c), l = a[a.length - 1]; if (l && l.ok && ok) l.s += c; else a.push({ s: c, ok }); return a; }, [])) {
          if (part.ok) pg.drawText(part.s, { x: at, y: p.h - o.y, size: o.size, font, color: rgb(...col) });
          else { const { png } = other(part.s, o.bold), im = pics.get(png) || await doc.embedPng(png), k = o.size / PX; pics.set(png, im); pg.drawImage(im, { x: at, y: p.h - o.y - (im.height - PX) * k, width: im.width * k, height: im.height * k }); }
          at += f.measure(part.s, o.size);
        }
        if (o.bold) pg.pushOperators(popGraphicsState());
      }
    }
  }
  return new Blob([(await doc.save()) as BlobPart], { type: 'application/pdf' });
}
