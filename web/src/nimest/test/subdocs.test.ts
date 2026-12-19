// 하도급 단계 서류: 요약(하도급사 · 직접시공 노무비), 하도급사에 주는 계약용 내역서, 직접시공계획서 당초 · 변경
import { describe, it, expect, vi } from 'vitest';
import { initial } from '../store';
import { buildModel } from '../model/model';
import { fillWork } from '../model/work';
import { docsOf } from '../summary';
import { makeBook, printItems } from '../book';
import { bookPages } from '../bookPdf';
import { BOOKS, byVen, madeOf, otherVen, withVen } from '../../lib/forms/bookDocs';
import { makeForm, stamp } from '../../lib/forms/templates';
import { readJobs } from '../../lib/forms/law';

vi.mock('../../lib/supabase', () => ({ BASE: '/' }));
const s = initial(), m = buildModel(s), d = docsOf(s, m), num = (t: string) => Number(t) || 0, sum = (l: number[]) => l.reduce((a, b) => a + b, 0);
const c: any = { name: '견본 공사', to: '○○시장', company: '가나다건설(주)', ceo: '홍길동', addr: '○○시', amount: '', people: {}, contract: '2026-09-10', start: '2026-09-15', end: '2027-04-18' };
const make = (item: string, data: any = {}, more: any = {}) => makeForm(item, c, data, [], { book: d, ven: d.subs![0], na: () => false, ...more });

describe('하도급 단계', () => {
  it('요약: 하도급사 금액과 직접시공 노무비가 내역서와 같다', () => {
    expect(d.subs!.length).toBe(m.subs.length); expect(d.subs!.length).toBeGreaterThan(1);
    d.subs!.forEach((x, i) => { expect([x.T, x.S, x.P]).toEqual([m.subs[i].T.J, m.subs[i].S.J, m.subs[i].P.J]); });
    const r = d.dir!; expect(sum(r.jobs.map((x) => x.a + x.b)) + r.il).toBe(r.B); expect(sum(r.jobs.map((x) => x.b))).toBe(m.T.dl);
    for (const k of Object.keys(BOOKS)) expect([k, madeOf(d, BOOKS[k])]).toEqual([k, k !== 'finish.boq']);       // 준공내역서는 변경을 확정해야
    const n = docsOf({ ...s, subs: [] }, buildModel({ ...s, subs: [] })); expect(madeOf(n, BOOKS['subok.boq'])).toBe(false); expect(n.sig!.start).toBe(d.sig!.start);
  });
  it('계약용 하도급내역서에는 도급액 · 하도급대상액 · 하도급률이 없다', () => {
    const b = BOOKS['subcon.boq'], g = { ...s, work: { ...fillWork(s.work), give: true } }, gm = buildModel(g), me = (t: string, z: number) => t.length * z;
    const plain = bookPages(printItems(makeBook(s, m), ['cover:sub0', 'cost:sub0']), me).flatMap((p) => p.ops.flatMap((o) => (o.k === 't' ? [o.s] : []))).join('\n'); expect(plain).toMatch(/하도급률/); expect(plain).toMatch(/하도급대상/);       // 제출용에는 있음
    m.subs.forEach((x, i) => { const items = printItems(makeBook(g, gm), b.tabs.map((t) => `${t === 'main' ? 'nae' : t}:sub${i}`)), all = bookPages(items, me).flatMap((p) => p.ops.flatMap((o) => (o.k === 't' ? [o.s] : []))), txt = all.join('\n');
      expect(all).toContain(`₩${x.S.J!.toLocaleString('ko-KR')}`); expect(txt).not.toMatch(/도급대상|하도급률|(^|[^하])도급액/m);
      for (const v of [m.start.cost.total, x.T.J!, x.T.H!]) expect(txt).not.toContain(v.toLocaleString('ko-KR'));
      for (const it of items) for (const r of it.spec.rows) for (const q of r) { const v = q && typeof q === 'object' ? q.v : q; if (typeof v === 'number') expect(Math.abs(v - x.rate) > 1e-9 || x.rate === 1, `${it.spec.name} 하도급률 ${v}`).toBe(true); } });
  });
  it('사전승인 요청서: 금액은 내역서가 먼저, 상호는 고칠 수 있다', () => {
    const f = make('subok.form', { 'subok.form': { part: '1', sub: '2', sname: '고친 이름' } }); expect([f.value('part'), f.value('sub'), f.value('sname')]).toEqual([String(d.subs![0].T), String(d.subs![0].S), '고친 이름']);
    expect(make('subnote.form').value('sname')).toBe(d.subs![0].n); expect(make('subchg.form', { 'subchg.form': { sub: '7' } }).value('sub')).toBe('7');
    expect(makeForm('subok.form', c, { 'subok.form': { sub: '2' } }, []).value('sub')).toBe('2');
  });
  it('직접시공계획서: 도급사만 · 하도급까지 · 변경 · 처음으로', () => {
    const all = (v: (k: string) => string) => { const l = readJobs(v('jobs')); return [sum(l.map((r) => num(r.a))) + num(v('ind')), sum(l.map((r) => num(r.b))) + num(v('indSub'))]; }, r = d.dir!, B = sum(r.jobs.map((x) => x.b)) + r.Til;
    expect(all(make('start.direct').value)).toEqual([r.B, 0]); expect(all(make('start.direct', { 'start.direct': { how: 'all' } }).value)).toEqual([r.B - B, B]);
    const n = make('subnote.direct'); expect(n.value('how')).toBe('chg'); expect(all(n.value)).toEqual([r.B - B, B]);
    const t = JSON.stringify(n.form); expect(t).toContain('(변경)'); expect(t).toContain('"c":"red"'); expect(n.form.base!.red).toBe(0); expect(n.form.base!.v.A).toBe(`${(r.B - B).toLocaleString('ko-KR')}\n${r.B.toLocaleString('ko-KR')}`);
    expect(make('subnote.direct', { 'subnote.direct': { top: '당초, 검정' } }).form.base!.red).toBe(1);
    // 착공계에 낸 값은 나중에 내역서가 바뀌어도 그대로
    const w = make('subnote.direct', { 'start.direct': { _was: { jobs: '가설공 / 100 / ', ind: '10', indSub: '', labor: '110' } } }); expect(w.form.base!.v.A.split('\n')[1]).toBe('110'); expect(w.form.base!.v.labor.split('\n')).toHaveLength(2);
    const f = make('subnote.direct', {}, { na: (k: string) => k === 'start.direct' }); expect(f.value('how')).toBe('first'); expect(f.form.base!.red).toBeUndefined(); expect(JSON.stringify(f.form)).not.toContain('(변경)');
  });
  it('하도급사를 아직 안 넣은 내역서: 고른 공종을 하도급으로', () => {
    const n = { ...d, subs: [], dir: { ...d.dir!, Til: 0, jobs: d.dir!.jobs.map((x) => ({ n: x.n, a: x.a + x.b, b: 0 })) } }, name = n.dir.jobs[0].n, f = make('start.direct', { 'start.direct': { how: 'all', off: name } }, { book: n, ven: undefined }), l = readJobs(f.value('jobs'));
    expect(l[0].a).toBe(''); expect(num(l[0].b)).toBe(n.dir.jobs[0].a); expect(num(f.value('indSub'))).toBeGreaterThan(0); expect(num(f.value('ind')) + num(f.value('indSub'))).toBe(n.dir.il);
  });
  it('공종이 많으면 묶고, 내역서가 없는 공사의 저장한 값은 그대로', () => {
    const n = { ...d, dir: { B: 100, il: 10, Til: 0, jobs: Array.from({ length: 9 }, (_, i) => ({ n: `공종${i}`, a: 10, b: 0 })) } }, g = make('subnote.direct', {}, { book: n }); expect(readJobs(g.value('jobs'))).toHaveLength(7); expect(g.form.base!.rows).toHaveLength(5); expect(g.form.base!.rows[4][0]).toBe('5. 그 밖의 공종'); expect(g.form.base!.rows[4][1]).toBe('50\n50');
    // 하도급으로 바뀐 공종은 묶이지 않고 남음. 착공계 때는 몰랐던 공종이라 묶여 있었어도 당초 금액이 맞음
    const jobs = n.dir.jobs.map((x, i) => (i === 8 ? { n: x.n, a: 0, b: 10 } : x)), st = make('start.direct', {}, { book: n }), was = { jobs: st.value('jobs'), full: st.value('full'), ind: '10', indSub: '', labor: '100' }, h = make('subnote.direct', { 'start.direct': { _was: was } }, { book: { ...n, dir: { ...n.dir, jobs } } }); expect(h.form.base!.rows[3]).toEqual(['4. 공종8', '0\n10', '4. 공종8', '10\n0']);
    const old = { 'start.direct': { labor: '100', jobs: 'A / 60 / 20', ind: '20' } }; expect(stamp(makeForm('start.direct', c, old, []).form)).toBe(stamp(makeForm('start.direct', c, old, [], { book: null }).form)); expect(makeForm('start.direct', c, old, []).value('how')).toBe('all');
  });
  it('하도급사마다 파일을 가른다', () => {
    const [a, b] = d.subs!; expect(withVen('하도급내역서.pdf', a)).toBe(`하도급내역서_${a.n}.pdf`); expect(withVen(withVen('x.pdf', a), a)).toBe(`x_${a.n}.pdf`); expect(otherVen(`x_${b.n}.pdf`, a, d.subs!)).toBe(true); expect(otherVen('면허.pdf', a, d.subs!)).toBe(false);
    expect([byVen('subok.form'), byVen('subnote.direct'), byVen('subnote.dirboq'), byVen('start.direct'), byVen('subok.v')]).toEqual([true, false, false, false, false]);
  });
});
