// 공통 서식의 원본 HWP 파일에서 칸만 채움. 표 · 글꼴 · 문구는 원본 그대로 (HWP 5.0: CFB 안의 BodyText/Section0 = 압축한 레코드 목록)
import { inflateSync, deflateSync } from 'fflate';
import { BASE } from '../supabase';
import type { Base } from './paper';

type Rec = { tag: number; lv: number; b: Uint8Array };
const PARA = 66, TEXT = 67, SHAPE = 68, SEG = 69, LIST = 72, TABLE = 77, MAPS = 17, CSHAPE = 21, PSHAPE = 25;
const dv = (b: Uint8Array) => new DataView(b.buffer, b.byteOffset, b.byteLength);
function read(d: Uint8Array): Rec[] { const out: Rec[] = [], v = dv(d); let i = 0; while (i < d.length) { const h = v.getUint32(i, true); let n = h >>> 20; i += 4; if (n === 4095) { n = v.getUint32(i, true); i += 4; } out.push({ tag: h & 1023, lv: (h >>> 10) & 1023, b: d.slice(i, i + n) }); i += n; } return out; }
function write(l: Rec[]) { const size = l.reduce((a, r) => a + r.b.length + (r.b.length >= 4095 ? 8 : 4), 0), d = new Uint8Array(size), v = dv(d); let i = 0; for (const r of l) { const n = r.b.length, big = n >= 4095; v.setUint32(i, (r.tag | (r.lv << 10) | ((big ? 4095 : n) << 20)) >>> 0, true); i += 4; if (big) { v.setUint32(i, n, true); i += 4; } d.set(r.b, i); i += n; } return d; }

export async function toHwp(base: Base): Promise<Blob> {
  const [res, CFB] = await Promise.all([fetch(`${BASE}forms/${base.id}.hwp`), import('cfb')]); if (!res.ok) throw new Error('서식 파일을 받지 못했습니다');
  const file = CFB.read(new Uint8Array(await res.arrayBuffer()), { type: 'array' }), sec = CFB.find(file, '/BodyText/Section0'); if (!sec) throw new Error('서식 파일을 읽지 못했습니다');
  const recs = read(inflateSync(new Uint8Array(sec.content as any))), T = recs.findIndex((r) => r.tag === TABLE), lv = recs[T].lv;      // 앞쪽 표
  const stop = recs.findIndex((r, i) => i > T && r.lv < lv), cells: Rec[][] = [];
  for (const r of recs.slice(T + 1, stop)) { if (r.tag === LIST && r.lv === lv) cells.push([]); cells[cells.length - 1].push(r); }
  const pos = (c: Rec[]) => { const v = dv(c[0].b); return { c: v.getUint16(8, true), r: v.getUint16(10, true) }; };
  const cell = (c: number, r: number) => { const x = cells.find((k) => { const q = pos(k); return q.c === c && q.r === r; }); if (!x) throw new Error('서식의 칸을 찾지 못했습니다'); return x; };
  /** 칸의 i번째 문단을 고침. fn 은 지금 글을 받아 [자리, 지울 길이, 넣을 글] 을 줌. */
  const edit = (x: Rec[], i: number, fn: (s: string) => [number, number, string]) => {
    const heads = x.map((r, k) => (r.tag === PARA && r.lv === lv ? k : -1)).filter((k) => k >= 0), from = heads[i], to = heads[i + 1] ?? x.length, head = x[from], hv = dv((head.b = head.b.slice())), at = x.findIndex((r, k) => k > from && k < to && r.tag === TEXT);
    const old = at < 0 ? '' : Array.from({ length: x[at].b.length / 2 - 1 }, (_, k) => String.fromCharCode(dv(x[at].b).getUint16(k * 2, true))).join(''), [p, del, ins] = fn(old); if (p < 0) throw new Error('서식의 문구를 찾지 못했습니다');
    const text = old.slice(0, p) + ins + old.slice(p + del) + '\r', b = new Uint8Array(text.length * 2); [...Array(text.length).keys()].forEach((k) => dv(b).setUint16(k * 2, text.charCodeAt(k), true));
    hv.setUint32(0, ((hv.getUint32(0, true) & 0x80000000) | text.length) >>> 0, true); hv.setUint16(16, 0, true);      // 줄 나눔 정보는 빼 두면 한글이 열 때 다시 계산함
    const body = x.slice(from + 1, to).filter((r) => r.tag !== SEG && r.tag !== TEXT).map((r) => { if (r.tag !== SHAPE) return r; const c = r.b.slice(), v = dv(c); for (let k = 8; k < c.length; k += 8) { const q = v.getUint32(k, true); v.setUint32(k, q >= p + del ? q + ins.length - del : Math.min(q, p + ins.length), true); } return { ...r, b: c }; });
    x.splice(from, to - from, head, { tag: TEXT, lv: head.lv + 1, b }, ...body);
  };
  // 변경 · 당초 두 줄: 그 칸의 글자모양 · 문단모양을 본떠 작은 글씨(한 줄은 빨강) · 좁은 줄 간격을 문서 정보에 더함
  const info = CFB.find(file, '/DocInfo'); if (!info) throw new Error('서식 파일을 읽지 못했습니다'); const di = base.red === undefined ? [] : read(inflateSync(new Uint8Array(info.content as any))), made = new Map<string, number>();
  const shape = (tag: number, slot: number, id: number, key: string, fn: (b: DataView) => void) => { const k = `${tag}:${id}:${key}`, had = made.get(k); if (had !== undefined) return had;
    const all = di.flatMap((r, i) => (r.tag === tag ? [i] : [])), src = di[all[id]]; if (!src) throw new Error('서식의 글자 모양을 찾지 못했습니다'); const b = src.b.slice(); fn(dv(b)); di.splice(all[all.length - 1] + 1, 0, { ...src, b });
    const m = di.find((r) => r.tag === MAPS)!; m.b = m.b.slice(); dv(m.b).setInt32(slot * 4, all.length + 1, true); made.set(k, all.length); return all.length; };
  const two = (c: number, r: number, size: number) => { const x = cell(c, r), at = x.findIndex((q) => q.tag === PARA && q.lv === lv), h = x[at], hv = dv(h.b), t = x.findIndex((q, k) => k > at && q.tag === TEXT), s = x.findIndex((q, k) => k > at && q.tag === SHAPE), tv = dv(x[t].b); let br = 0; while (tv.getUint16(br * 2, true) !== 10) br++;
    const id = dv(x[s].b).getUint32(4, true), run = (red: boolean) => shape(CSHAPE, 9, id, `${size}${red}`, (b) => { b.setInt32(42, size * 100, true); b.setUint32(52, red ? 0x1e26b3 : 0, true); });      // 색은 0x00BBGGRR
    const b = new Uint8Array(16), bv = dv(b); bv.setUint32(4, run(base.red === 0), true); bv.setUint32(8, br + 1, true); bv.setUint32(12, run(base.red === 1), true); x[s] = { ...x[s], b };
    hv.setUint32(4, (hv.getUint32(4, true) | (1 << 10)) >>> 0, true); hv.setUint16(12, 2, true); hv.setUint16(8, shape(PSHAPE, 13, hv.getUint16(8, true), 'tight', (p) => { p.setUint32(0, (p.getUint32(0, true) & ~3) >>> 0, true); p.setInt32(24, 100, true); if (p.byteLength >= 54) { p.setUint32(46, (p.getUint32(46, true) & ~31) >>> 0, true); p.setUint32(50, 100, true); } }), true); };
  const v = base.v, put = (c: number, r: number, s: string, i = 0) => s && edit(cell(c, r), i, (o) => [0, o.length, s]);
  const tick = (c: number, r: number, i: number, word: string) => edit(cell(c, r), i, (o) => { const w = o.indexOf(word); return [o.lastIndexOf('[', w) + 1, 2, '√']; }), sp = (s: string) => s && ' ' + s, pay = (s: string) => s && s.split('\n').map((x) => x + ' 원').join('\n');

  put(2, 3, sp(v.name)); put(2, 4, `공종: ${v.kind}      세부공종: ${v.detail}`); put(9, 4, v.place, 1);
  put(2, 5, sp(v.client), 1); if (v.owner) tick(5, 5, 1, v.owner); put(9, 5, sp(v.ceo), 1); put(2, 6, sp(v.addr), 1); put(2, 7, sp(v.company), 1); put(8, 7, v.boss && '    ' + v.boss, 1); put(2, 8, v.home && '  ' + v.home, 1);
  if (v.way === '단독도급') tick(2, 10, 0, '단독도급'); else if (v.way) { if (v.way !== '공동도급') tick(2, 10, 1, v.way); tick(2, 10, 1, '공동도급'); }
  tick(2, 11, 0, v.nature === '장기계속공사' ? '장기계속공사' : '기타공사'); put(2, 12, sp(v.d1)); put(6, 12, v.d2); put(12, 12, v.d3); put(2, 13, sp(v.labor).replace('\n', '\n ')); if (v.labor.includes('\n')) two(2, 13, 8);
  if (v.men) edit(cell(0, 16), 0, (o) => [o.indexOf('명)') - 1, 1, v.men]);
  // 세부공종: 서식의 5줄(18 ~ 22)보다 많으면 마지막 줄을 본떠 줄을 더하고, 계 · 간접노무비 줄까지 합친 높이는 그대로 나눠 씀
  const n = base.rows.length, more = n - 5, C = [0, 3, 7, 12], last = C.map((c) => cell(c, 22));
  if (more > 0) {
    const set = (x: Rec[], o: number, w: number) => { x[0] = { ...x[0], b: x[0].b.slice() }; dv(x[0].b).setUint16(o, w, true); };
    for (const x of cells) if (pos(x).r > 22) set(x, 10, pos(x).r + more);
    const end = cells.indexOf(last[3]) + 1; cells.splice(end, 0, ...Array.from({ length: more }, (_, i) => last.map((x) => { const y = x.map((r) => ({ ...r, b: r.b.slice() })); set(y, 10, 23 + i); return y; })).flat());
    for (let r = 18; r < 20 + n; r++) for (const c of C) { const x = cell(c, r); x[0] = { ...x[0], b: x[0].b.slice() }; dv(x[0].b).setUint32(20, Math.round(11662 / (n + 2)), true); }
    const t = recs[T].b, tv = dv(t), rows = tv.getUint16(4, true), cut = 18 + 23 * 2, b = new Uint8Array(t.length + more * 2); b.set(t.slice(0, cut)); for (let i = 0; i < more; i++) dv(b).setUint16(cut + i * 2, 4, true); b.set(t.slice(cut), cut + more * 2); dv(b).setUint16(4, rows + more, true); recs[T] = { ...recs[T], b };
  }
  base.rows.forEach((row, i) => row.forEach((s, j) => put(C[j], 18 + i, j % 2 ? pay(s) : s)));
  const R = 18 + n; ([[0, v.a, v.b], [1, v.ia, v.ib], [2, v.A, v.B]] as const).forEach(([i, a, b]) => { put(3, R + i, pay(a)); put(12, R + i, pay(b)); });
  if (base.red !== undefined) for (const c of [3, 12]) { base.rows.forEach((row, i) => row[1].includes('\n') && two(c, 18 + i, 7)); for (const i of [0, 1, 2]) two(c, R + i, i === 2 ? 9 : 7); }
  put(0, R + 3, v.date, 2); if (v.company) edit(cell(0, R + 3), 4, (o) => [o.indexOf('  (서명'), 0, `${v.company}   대표이사  ${v.boss}`]); if (v.to) edit(cell(0, R + 3), 5, (o) => [1, o.indexOf(' 귀하') - 1, v.to]);

  const out = deflateSync(write([...recs.slice(0, T + 1), ...cells.flat(), ...recs.slice(stop)]), { level: 9 });
  sec.content = out as any; sec.size = out.length;
  if (di.length) { const d = deflateSync(write(di), { level: 9 }); info.content = d as any; info.size = d.length; }
  return new Blob([new Uint8Array(CFB.write(file, { type: 'array' }) as any)], { type: 'application/x-hwp' });
}
