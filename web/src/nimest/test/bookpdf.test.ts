// 서류함에 넣는 내역서 PDF: 쪽 안에 들어가고, 금액이 끊기지 않고, 머리글이 쪽마다 나오는지
import { describe, it, expect, vi } from 'vitest';
import { initial } from '../store';
import { buildModel } from '../model/model';
import { makeBook, printItems } from '../book';
import { bookPages, type BOp } from '../bookPdf';
import { BOOKS } from '../../lib/forms/bookDocs';

vi.mock('../../lib/supabase', () => ({ BASE: '/' }));       // 글자 크기는 아래 me 로 재므로 서버는 필요 없음
const me = (s: string, z: number) => [...s].reduce((a, c) => a + (/[ -~]/.test(c) ? 0.55 : 0.95), 0) * z;
const b = BOOKS['start.boq'], s = initial(), m = buildModel(s), items = printItems(makeBook(s, m), b.tabs.map((t) => (t === 'main' ? 'nae' : t) + ':' + b.doc)), pages = bookPages(items, me);
const texts = (ops: BOp[]) => ops.flatMap((o) => (o.k === 't' ? [o] : []));

describe('착공내역서 PDF', () => {
  it('표지 · 총괄 · 내역서 · 원가계산서 순서이고 도급액이 모두 같다', () => {
    const J = m.start.cost.total.toLocaleString('ko-KR'), all = pages.map((p) => texts(p.ops).map((o) => o.s));
    expect(all[0]).toContain(`₩${J}`); expect(all[1]).toContain('내역서 총괄표'); expect(all[all.length - 1]).toContain(J);
    const at = (t: string) => all.findIndex((p) => p.includes(t)); expect(at('도급내역서')).toBe(0); expect(at('원가계산서')).toBe(all.length - 1);
  });
  it('글자와 선이 종이 밖으로 나가지 않는다', () => {
    for (const p of pages) for (const o of p.ops) {
      if (o.k === 't') { expect(o.x).toBeGreaterThan(0); expect(o.x + me(o.s, o.size)).toBeLessThan(p.w); expect(o.y).toBeLessThan(p.h - 20); }
      else if (o.k === 'l') expect(Math.max(o.y1, o.y2)).toBeLessThan(p.h - 20);
    }
  });
  it('좁은 칸의 긴 금액은 끊지 않고 글자를 줄인다 · 줄이 많으면 머리글이 쪽마다', () => {
    const it0 = structuredClone(items[2]), wide = (s: string, z: number) => me(s, z) * 2.2, ps = bookPages([it0, it0], wide);
    expect(ps.length).toBeGreaterThan(2);
    for (const p of ps) { const t = texts(p.ops).map((o) => o.s); expect(t).toContain('공종'); expect(t.filter((x) => /^,|,$/.test(x) && /\d/.test(x) && !/[가-힣]/.test(x))).toEqual([]); }
  });
});
