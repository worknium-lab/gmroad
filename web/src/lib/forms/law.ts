// 공통 서식: 쓰던 서식 파일을 그대로 쓰고 값만 얹음. 칸 · 문구를 새로 그리지 않음 (2026-12-19 사용자 지정)
// 건설공사의 직접시공계획서 = 2026년 8월 공릉천교 착공계에 낸 양식(별지 제22호의6서식 <개정 2021. 8. 27.>)에서 실제 값만 지운 것 → public/forms/direct-2021.*
// 자리는 PDF 에서 잰 pt, 왼쪽 위가 0. 서식을 바꾸면 파일과 아래 자리, hwp.ts 의 칸 번호를 같이 바꿀 것
import { auto, Form, Mark, val } from './paper';
import { hangul, longDate, money, wide } from './common';
import { Ctx, Field, Tpl } from './parts';
import { lookOf, TOPS } from './bookDocs';

type F = (k: string) => string;
const WAYS = ['단독도급', '공동이행방식', '분담이행방식', '주계약자관리방식'];
/** 앞쪽에 들어가는 세부공종 줄 수. 서식은 5줄이고, 더 많으면 같은 자리를 나눠 씀 */
export const MAXWORK = 7;
export type Job = { n: string; a: string; b: string };      // a: 직접시공 노무비, b: 하도급(예정) 노무비
const dg = (s?: string) => (s || '').replace(/\D/g, '');
/** 저장은 '공종 / 직접시공 / 하도급' 한 줄에 하나 */
export const readJobs = (s: string): Job[] => (s ? s.split('\n').map((l) => { const [n, a, b] = l.split(' / '); return { n, a: dg(a), b: dg(b) }; }) : []);
export const writeJobs = (l: Job[]) => l.map((r) => `${r.n.replace(/\n/g, ' ').replace(/ \/ /g, ' · ')} / ${r.a} / ${r.b}`).join('\n');
const jobsOf = (f: F) => readJobs(f('jobs')).filter((r) => r.n.trim() || r.a || r.b).slice(0, MAXWORK);
const sum = (l: Job[], k: 'a' | 'b') => l.reduce((s, r) => s + Number(r[k]), 0);
const totals = (f: F) => { const l = jobsOf(f), a = sum(l, 'a'), b = sum(l, 'b'), ia = Number(f('ind')), ib = Number(f('indSub')); return { l, a, b, ia, ib, A: a + ia, B: b + ib }; };
/** ⑦ + ⑧ = ⑤ (뒤쪽 기재 요령 4) */
const gapOf = (f: F) => { const { A, B } = totals(f), all = Number(f('labor')), got = A + B; return all && got && got !== all ? `직접시공과 하도급을 더한 금액이 ${money(String(got))}원으로, 총 노무비보다 ${money(String(Math.abs(got - all)))}원 ${got > all ? '많습니다' : '적습니다'}.` : ''; };
/** 처음 여는 공사는 예정공정표의 공종을 가져옴 */
const start = (x: Ctx) => ((x.raw('start.schedule')?.rows || []) as { n: string }[]).filter((r) => r.n?.trim()).slice(0, MAXWORK).map((r) => `${r.n.replace(/ \/ /g, ' · ')} /  / `).join('\n');
/** 마지막에 낸 계획서: 하도급 통보 때 낸 것이 있으면 그것 */
export const planOf = (x: Ctx) => (x.raw('subnote.direct')?._doc ? 'subnote.direct' : 'start.direct');
/** 준수 여부 확인 서류가 이어 쓰는 '공종 / 노무비' 줄 */
export const directRows = (x: Ctx, k: 'a' | 'b') => { const it = planOf(x), i = x.get(it, k === 'a' ? 'ind' : 'indSub'); return [...readJobs(x.get(it, 'jobs')).filter((r) => r[k]).map((r) => `${r.n} / ${r[k]}`), ...(i ? [`간접노무비 / ${i}`] : [])].join('\n'); };

/* ---------- 내역서에서 넣는 노무비 ---------- */
export const AMTS = ['labor', 'jobs', 'ind', 'indSub'] as const;
type Row = { n: string; a: number; b: number };
const REST = '그 밖의 공종', str = (n: number) => (n ? String(n) : '');
/** 자리(max)보다 많으면 먼저 보일 것(first: 하도급이 있는 공종)부터 남기고 나머지를 묶음. 순서는 그대로 */
const pack = <R extends { n: string }>(l: R[], max: number, first: (r: R) => boolean, add: (a: R, b: R) => R): R[] => { if (l.length <= max) return l;
  const keep = new Set([...l.filter((r) => r.n !== REST && first(r)), ...l.filter((r) => r.n !== REST && !first(r))].slice(0, max - 1)); return [...l.filter((r) => keep.has(r)), { ...l.filter((r) => !keep.has(r)).reduce(add), n: REST }]; };
/** all: 하도급까지 넣음. 내역서에 하도급사가 아직 없으면 고른 공종(off)을 하도급으로 보고 간접노무비는 직접노무비 비율로 나눔 */
function fromBook(x: Ctx, all: boolean, off: string[]): Record<(typeof AMTS)[number] | 'full', string> | null {
  const d = x.book?.dir; if (!d?.B) return null;
  let jobs: Row[] = d.jobs, Til = d.Til;
  const line = (l: Row[]) => writeJobs(l.map((r) => ({ n: r.n, a: str(r.a), b: str(r.b) })));
  if (!all) { jobs = jobs.map((r) => ({ n: r.n, a: r.a + r.b, b: 0 })); Til = 0; }
  else if (!x.book!.subs?.length) { jobs = jobs.map((r) => (off.includes(r.n) ? { n: r.n, a: 0, b: r.a + r.b } : r)); const t = jobs.reduce((s, r) => s + r.a + r.b, 0), b = jobs.reduce((s, r) => s + r.b, 0); Til = t ? Math.trunc((d.il * b) / t) : 0; }
  return { labor: str(d.B), ind: str(d.il - Til), indSub: str(Til), full: line(jobs), jobs: line(pack(jobs, MAXWORK, (r) => r.b > 0, (p, q) => ({ n: '', a: p.a + q.a, b: p.b + q.b }))) };
}
const offs = (x: Ctx, it: string) => x.get(it, 'off').split('\n').filter(Boolean);
const planned = (x: Ctx) => fromBook(x, x.get('start.direct', 'how') === 'all', offs(x, 'start.direct'));
const changed = (x: Ctx) => fromBook(x, true, offs(x, 'subnote.direct'));
/** 착공계에 낸 값: 저장할 때 남긴 것이 있으면 그것 (내역서가 나중에 바뀌어도 낸 값은 그대로) */
const filed = (x: Ctx, k: string): string => x.raw('start.direct')?._was?.[k] ?? x.get('start.direct', k);
/** 묶기 전 공종 모두. 변경 계획서에서 당초와 변경의 공종을 맞출 때 씀 (공종을 직접 고쳤으면 고친 것) */
const FULL = (item: string, from: (x: Ctx) => { full: string } | null): Field => ({ k: 'full', label: '', must: false, when: () => false, def: (x) => (typeof x.raw(item)?.jobs === 'string' ? x.raw(item).jobs : from(x)?.full || x.get(item, 'jobs')) });
const noSubs = (x: Ctx) => !!x.book?.dir && !x.book.subs?.length;
const OFF = (def?: Field['def'], on = (f: F) => f('how') === 'all'): Field => ({ k: 'off', label: '하도급할 공종', type: 'off', must: false, def: def || (() => ''), when: (f, x) => on(f) && noSubs(x), optsOf: (_, x) => x.book?.dir?.jobs.map((r) => r.n) || [] });

const pick = (k: string, label: string, opts: string[], d = ''): Field => ({ k, label, type: 'pick', opts, def: () => d });
export const direct: Tpl = { name: '직접시공계획서', check: gapOf, keep: [...AMTS, 'full', 'date'], fields: [
  { k: 'how', label: '어떻게 제출하나요', type: 'how', ways: [['prime', '도급사만 넣어서 제출', '하도급은 나중에 통보할 때 변경으로 냅니다'], ['all', '하도급까지 넣어서 제출', '하도급할 공종이 정해졌을 때'], ['late', '나중에 한번에 제출', '착공계에서는 빼고 하도급을 통보할 때 냅니다']], def: (x) => (readJobs(x.raw('start.direct')?.jobs || '').some((r) => Number(r.b)) ? 'all' : 'prime') }, OFF(), FULL('start.direct', planned),
  { k: 'date', label: '제출일', type: 'date', def: (x) => x.get('start.report', 'date') || x.c.start },
  pick('kind', '① 공종', ['토목', '건축', '산업설비', '조경공사'], '토목'), { k: 'detail', label: '세부공종', def: () => '교량 및 터널' },
  pick('owner', '발주자 구분', ['공공기관', '민간'], '공공기관'), { k: 'ceo', label: '발주자 대표자' }, { k: 'addr', label: '발주자 주소' },
  pick('way', '도급방법', WAYS, '단독도급'), pick('nature', '계약성질', ['장기계속공사', '기타공사'], '기타공사'),
  { k: 'labor', label: '⑤ 총 노무비 (원)', type: 'money', def: (x) => planned(x)?.labor || '' }, { k: 'men', label: '기능인력 투입예정 인원 (명)', type: 'money', must: false },
  { k: 'jobs', label: '⑥ 세부공종별 직접노무비', type: 'works', def: (x) => planned(x)?.jobs || start(x) },
  { k: 'ind', label: '간접노무비, 직접시공 (원)', type: 'money', must: false, def: (x) => planned(x)?.ind || '' }, { k: 'indSub', label: '간접노무비, 하도급 (원)', type: 'money', must: false, def: (x) => planned(x)?.indSub || '' }],
  note: '금액에는 노무비를 넣습니다. 직접시공 합계(⑦)와 하도급 합계(⑧)를 더하면 총 노무비(⑤)와 같아야 합니다. 착공계와 따로 낼 때는 공사내역서와 예정공정표를 붙입니다.',
  build: (x, f) => sheet(x, f) };

/** 서식 한 벌. old 를 주면 변경 · 당초 두 줄 */
function sheet({ c }: Ctx, f: F, old?: { v: F; top: boolean; red: boolean }): Form {
    const M: Mark[] = [], at = (x: number, y: number, w: number, h: number, s: string, o: Partial<Mark> = {}) => M.push({ x, y, w, h, s, size: 10, ...o }), tick = (x: number, y: number) => at(x - 6, y - 7, 12, 14, '√', { align: 'center' });
    const t = totals(f), o = old && totals(old.v), n = o ? 5 : Math.max(5, t.l.length), way = WAYS.includes(f('way')) ? f('way') : f('way') ? '공동도급' : '', long = f('nature') === '장기계속공사', org = f('owner'), won = (s: number | string) => money(String(s || '')), pay = (s: number | string) => (won(s) ? `${auto(won(s))} 원` : '');
    at(142, 136, 406, 16.5, val(c.name), { size: 11 }); at(138.4, 152.5, 219, 31.6, `공종: ${val(f('kind'))}      세부공종: ${val(f('detail'))}`, { size: 11 }); at(364, 168.5, 185, 15.5, val(c.place));
    at(142, 200, 101, 15.8, val(c.client)); if (org) tick(org === '민간' ? 316.6 : 255, 207.6); at(367, 200, 181, 15.8, val(wide(f('ceo')))); at(142, 233.5, 406, 16.4, val(f('addr')), { size: 11 });
    at(142, 267.8, 180, 16.4, val(c.company), { size: 11 }); at(340, 267.8, 208, 16.4, val(wide(c.ceo)), { size: 11 }); at(145, 302, 403, 16.4, val(c.addr), { size: 11 });
    tick(147.5, way === '단독도급' ? 334.6 : 348.6); if (WAYS.indexOf(way) > 0) tick([0, 213.9, 311.4, 409.1][WAYS.indexOf(way)], 348.6); tick(long ? 147.5 : 250.1, 370.4);
    at(141, 382.6, 88, 28, val(longDate(c.contract))); at(287.6, 382.6, 93, 28, val(longDate(c.start))); at(458.9, 382.6, 91, 28, val(longDate(c.end)));
    /** 변경 · 당초 두 줄. 윗줄부터 */
    const pair = <T,>(chg: T, org: T): [T, T] => (old!.top ? [chg, org] : [org, chg]), redAt = old && (old.top === old.red ? 0 : 1), zero = (s: number | string) => `${won(s) || '0'} 원`;
    const two = (x: number, y: number, w: number, h: number, a: number, b: number, size: number) => pair(a, b).forEach((s, i) => at(x, y + (i * h) / 2, w, h / 2, auto(zero(s)), { size, align: 'right', ...(i === redAt ? { c: 'red' as const } : {}) }));
    const moved = !!o && !!old!.v('labor') && old!.v('labor') !== f('labor'), han = (s: string) => `일금 ${hangul(s)}원(${won(s)}원)`;
    if (o) at(408, 95, 60, 20, '(변경)', { size: 15 });
    if (moved) pair(f('labor'), old!.v('labor')).forEach((s, i) => at(142, 410.6 + i * 11.1, 406, 11.1, auto(han(s)), { size: 8.5, ...(i === redAt ? { c: 'red' as const } : {}) }));
    else at(142, 410.6, 406, 22.2, f('labor') ? auto(`일금 ${hangul(f('labor'))}원(${won(f('labor'))}원)`) : val(''), { size: 10.5 });
    if (f('men')) { at(269.6, 457.2, 39.8, 15.6, '', { fill: 'white' }); at(269.6, 456.1, 39.8, 17.7, `${auto(won(f('men')))}명)`); }
    const y0 = 488.5, rh = 116.5 / (n + 2), X = [57.3, 173.3, 310.2, 455.8, 551.7], cell = (i: number, j: number, s: string) => s && at(X[j] + 3.5, y0 + i * rh, X[j + 1] - X[j] - (j % 2 ? 6.5 : 5), rh, s, { align: j % 2 ? 'right' : 'left' });
    if (n > 5) { at(57, y0 + 0.5, 495, 115.5, '', { fill: 'white' }); for (let i = 1; i < n + 2; i++) M.push({ x: 57.3, y: y0 + i * rh, w: 494.4, h: 0, s: '', fill: 'line' }); for (const x of X.slice(1, 4)) M.push({ x, y: y0, w: 0, h: 116.5, s: '', fill: 'line' }); for (const j of [0, 2]) { cell(n, j, '직접노무비 계'); cell(n + 1, j, '간접노무비'); } }
    const rows2 = o ? merge2(readJobs(f('full')), readJobs(old!.v('full') || old!.v('jobs'))) : [];
    if (o) { const put = (i: number, j: number, a: number, b: number) => two(X[j] + 3.5, y0 + i * rh, X[j + 1] - X[j] - 6.5, rh, a, b, 7);
      rows2.forEach((r, i) => { cell(i, 0, `${i + 1}. ${auto(r.n)}`); cell(i, 2, `${i + 1}. ${auto(r.n)}`); put(i, 1, r.a, r.oa); put(i, 3, r.b, r.ob); }); if (!rows2.length) cell(0, 0, val(''));
      put(n, 1, t.a, o.a); put(n, 3, t.b, o.b); put(n + 1, 1, t.ia, o.ia); put(n + 1, 3, t.ib, o.ib); two(176.8, 605, 130.4, 34.1, t.A, o.A, 9); two(459.3, 605, 89.4, 34.1, t.B, o.B, 9);
    } else {
    t.l.forEach((r, i) => { const s = `${i + 1}. ${val(r.n)}`; cell(i, 0, s); cell(i, 1, r.a ? pay(r.a) : r.b ? '' : val('')); cell(i, 2, r.n.trim() ? `${i + 1}. ${auto(r.n.trim())}` : ''); cell(i, 3, pay(r.b)); }); if (!t.l.length) cell(0, 0, val(''));
    cell(n, 1, pay(t.a)); cell(n, 3, pay(t.b)); cell(n + 1, 1, pay(t.ia)); cell(n + 1, 3, pay(t.ib));
    at(176.8, 605, 130.4, 34.1, pay(t.A), { align: 'right' }); at(459.3, 605, 89.4, 34.1, pay(t.B), { align: 'right' }); }
    const d = f('date').split('-'); at(380, 670, 156, 17, f('date') ? auto(`${d[0]}년   ${d[1]}월    ${d[2]}일`) : val(''), { align: 'right', size: 9 });
    at(142, 703, 329, 18, `수급인 ${val(c.company)}   대표이사  ${val(wide(c.ceo))}`, { align: 'right' }); at(64.5, 721, 300, 17, `${val(c.to)} 귀하`, { size: 11 });
    const w2 = (a: number, b: number) => (o ? pair(a, b).map((s) => won(s) || '0').join('\n') : won(a));
    return { blocks: [], base: { id: 'direct-2021', pages: [M, []], ...(o ? { red: redAt as 0 | 1 } : {}), v: { name: c.name, kind: f('kind'), detail: f('detail'), place: c.place, client: c.client, owner: org, ceo: wide(f('ceo')), addr: f('addr'), company: c.company, boss: wide(c.ceo), home: c.addr, way, nature: f('nature'), d1: longDate(c.contract), d2: longDate(c.start), d3: longDate(c.end), labor: moved ? pair(f('labor'), old!.v('labor')).map(han).join('\n') : f('labor') && han(f('labor')), men: won(f('men')), a: w2(t.a, o?.a || 0), b: w2(t.b, o?.b || 0), ia: w2(t.ia, o?.ia || 0), ib: w2(t.ib, o?.ib || 0), A: w2(t.A, o?.A || 0), B: w2(t.B, o?.B || 0), date: f('date') && `${d[0]}년   ${d[1]}월    ${d[2]}일`, to: c.to },
      rows: Array.from({ length: n }, (_, i) => { if (o) { const r = rows2[i]; return r ? [`${i + 1}. ${r.n}`, w2(r.a, r.oa), `${i + 1}. ${r.n}`, w2(r.b, r.ob)] : ['', '', '', '']; } const r = t.l[i]; return r ? [`${i + 1}. ${r.n}`, won(r.a), `${i + 1}. ${r.n}`, won(r.b)] : ['', '', '', '']; }) } };
}
/** 공종 이름을 맞춰 변경 · 당초를 한 줄로. 두 줄씩 들어가 서식의 5줄을 넘으면 나머지를 묶음 */
type Pair = { n: string; a: number; b: number; oa: number; ob: number };
function merge2(now: Job[], old: Job[]): Pair[] {
  const out: Pair[] = now.map((r) => ({ n: r.n.trim(), a: Number(r.a), b: Number(r.b), oa: 0, ob: 0 }));
  for (const r of old) { const n = r.n.trim(); let y = out.find((z) => z.n === n); if (!y) out.push((y = { n, a: 0, b: 0, oa: 0, ob: 0 })); y.oa += Number(r.a); y.ob += Number(r.b); }
  return pack(out.filter((r) => r.a || r.b || r.oa || r.ob), 5, (r) => r.b !== r.ob, (p, q) => ({ n: '', a: p.a + q.a, b: p.b + q.b, oa: p.oa + q.oa, ob: p.ob + q.ob }));
}

const first = (f: F) => f('how') === 'first', carry = (d: Field): Field => ({ ...d, def: (x) => x.get('start.direct', d.k), when: first });
const FD = (k: string) => direct.fields.find((d) => d.k === k)!;
/** 하도급 통보 때 내는 계획서: 착공계에 냈으면 변경으로(당초 · 변경 두 줄), 안 냈으면 처음으로. 착공계 것과 값을 따로 둠 (사용자 지정 2026-12-19) */
export const directNote: Tpl = { name: '직접시공계획서', title: (f) => `직접시공계획서${first(f) ? '' : '(변경)'}`, keep: [...AMTS, 'full', 'date'],
  check: (f, x) => [gapOf(f), !first(f) && !x.raw('start.direct')?._was ? '착공계의 직접시공계획서를 여기서 저장한 적이 없어, 당초 금액이 실제로 낸 것과 같은지 확인해 주세요.' : ''].filter(Boolean).join(' '),
  fields: [{ k: 'how', label: '어떻게 제출하나요', type: 'how', ways: [['chg', '변경으로 제출', '착공계에 이미 냈을 때. 당초와 변경을 두 줄로 적습니다'], ['first', '처음으로 제출', '착공계에 내지 않았을 때']], def: (x) => (x.na?.('start.direct') ? 'first' : 'chg') },
    FULL('subnote.direct', changed), OFF((x) => x.get('start.direct', 'off'), () => true), { k: 'date', label: '제출일', type: 'date', def: (x) => x.get('subnote.letter', 'date') },
    { k: 'top', label: '윗줄', type: 'pick', opts: TOPS, def: () => TOPS[0], when: (f) => !first(f) },
    ...['kind', 'detail', 'owner', 'ceo', 'addr', 'way', 'nature', 'men'].map((k) => carry(FD(k))),
    ...AMTS.map((k): Field => ({ ...FD(k), def: (x) => changed(x)?.[k] ?? filed(x, k) }))],
  note: '금액에는 노무비를 넣습니다. 공종, 발주자, 도급방법은 착공계의 직접시공계획서에 넣은 값을 씁니다. 7. 직접시공내역서를 함께 붙입니다.',
  build: (x, f) => { const l = lookOf((_, k) => f(k)); return sheet(x, f, l.two ? { v: (k) => filed(x, k), top: l.top, red: l.red } : undefined); } };
/** 화면의 '노무비 (당초 → 변경)' 상자 */
export const laborBox = (x: Ctx, f: F) => { const n = totals(f), o = totals((k) => filed(x, k)); return { now: [n.A, n.B], old: f('how') !== 'chg' ? null : [o.A, o.B], at: x.raw('start.direct')?._was?.date || x.get('start.direct', 'date') }; };
