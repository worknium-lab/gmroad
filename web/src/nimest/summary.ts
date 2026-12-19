// 프로젝트 상자의 내역서 버튼과 다른 화면(예정공정표 · 서류현황)이 읽는 요약. 내역서를 저장할 때 함께 저장한다
import { flatten, lineAmount, type Line } from './engine';
import { changeCount, cumTotal, mainRows, type Model } from './model/model';
import type { State } from './store';

/** g: 0 설계·계약 · 1 하도급 · 2 변경·기성 · 3 준공.  st: ok 작성됨 · ing 작성 중 · no 아직 없음 */
export interface DocSum { k: string; g: 0 | 1 | 2 | 3; n: string; t: string; st: 'ok' | 'ing' | 'no' }
/** 하도급사 한 곳. T 하도급대상액(도급) · P 하도급대상액(설계) · S 하도급액 (모두 부가세 포함) */
export interface SubSum { id: string; n: string; trade: string; rep: string; addr: string; T: number; S: number; P: number }
/** 직접시공계획서에 들어가는 노무비. jobs 는 공종별 직접노무비 (a 직접시공 · b 하도급), il 간접노무비 전체 · Til 그중 하도급 */
export interface DirSum { B: number; il: number; Til: number; jobs: { n: string; a: number; b: number }[] }
/** 실정보고 · 설계변경 서류에 들어가는 것. a 당초(바로 앞 계약) · b 변경 도급액, rows 바뀐 항목 [공종, 규격, 단위, 당초, 변경, 비고] */
export interface ChgSum { n: string; a: number; b: number; ok: boolean; rows: string[][]; cost: [string, number, number][] }
/** 기성검사원 · 청구서에 들어가는 마지막 회차. prev 전회까지 · now 이번 · base 기준 내역서 도급액 */
export interface RoundSum { i: number; n: string; now: number; prev: number; base: number }
/** 준공 서류에 들어가는 것. 변경을 확정해야 생김. fees 는 [비목, 이름, 계약 금액, 서류 금액(넣은 것만)] */
export interface EndSum { J: number; ch: number; left: number; gov: number; waste: number; fees: [string, string, number, number | null][] }
export interface BookDocs { v: 1; list: DocSum[]; /** 도급(없으면 설계) 공종별 금액 */ groups: { name: string; amt: number }[]; design: number; start: number; sub: number; /** 내역서 내용이 저장한 서류와 같은지 견주는 짧은 값 (문서 이름별) */ sig?: Record<string, string>; /** 예전에 저장한 것에는 없음 (lib/boqBook 의 fullDocs 가 채움) */ subs?: SubSum[]; dir?: DirSum; /** 변경 · 기성 · 준공 요약이 든 저장분인지 */ late?: 1; chg?: ChgSum; round?: RoundSum; end?: EndSum }

const w = (v: number) => Math.round(v).toLocaleString('ko-KR');
export const roundNo = (s: State) => { const i = s.rounds.length - 1; return { i, n: `기성 ${i + 1}회` }; };

/** 글자열 → 짧은 값 */
export const hash = (t: string) => { let h = 5381; for (let i = 0; i < t.length; i++) h = ((h * 33) ^ t.charCodeAt(i)) >>> 0; return h.toString(36); };
/** 제출 서류(총괄표 · 내역서 · 원가계산서)에 나오는 내용만. 항목 번호 같은 속 값은 뺌 */
const sigOf = (d: Model['start'], s: State) => hash(JSON.stringify([d.sheet, d.cost.rows, s.work?.sum ?? null], (k, v) => (k === 'id' ? undefined : v)));

const drop = (k: string, v: unknown) => (k === 'id' ? undefined : v);
const sigsOf = (s: State, m: Model): Record<string, string> => { const st = [m.start.sheet, m.start.cost.rows], out: Record<string, string> = { start: sigOf(m.start, s) };
  m.subs.forEach((x) => { const own = [x.vendor, x.sheet, x.S, x.fees.map((f) => x.mode(f.key))], h = (v: unknown) => hash(JSON.stringify(v, drop)); out[`sub:${x.id}`] = h([own, s.work?.sum ?? null]); out[`cmp:${x.id}`] = h([own, st, x.T]); out[`dcmp:${x.id}`] = h([own, st, x.T, x.P, m.design.sheet]); });
  if (m.subs.length) out.dir = hash(JSON.stringify([st, m.T, mainRows(m.start.sheet).map((r) => m.vendorOf.get(r.line.id) ?? -1), m.subs.map((x) => x.vendor)], drop));
  const l = m.w.look; out.change = hash(JSON.stringify([st, m.prev.sheet, m.prev.cost.rows, m.change.sheet, m.change.cost.rows, s.change.name, [l.up, l.upRed, l.ic, l.dc, l.im, l.dm], s.work?.sum ?? null], drop));
  const r = m.rounds[m.rounds.length - 1]; if (r) out.round = hash(JSON.stringify([s.rounds.length, r.base, r.contract.sheet, r.prev, r.sheet, r.cost.rows, s.work?.sum ?? null], drop));
  if (s.changeConfirmed) out.end = hash(JSON.stringify([m.end.sheet, m.end.cost.rows, m.end.list.map((x) => [x.name, x.got, x.st]), s.work?.sum ?? null], drop));
  return out; };
const q4 = (v: number) => String(+v.toFixed(4));
function chgOf(s: State, m: Model): ChgSum {
  const leaf = (sh: Model['start']['sheet']) => sh.sections.flatMap((x) => flatten(x.lines)).map((r) => r.line).filter((l) => !l.children && !l.memo), old = new Map(leaf(m.prev.sheet).map((l) => [l.id, l.qty])), added = new Set(m.co.added.map((l) => l.id));
  const rows = leaf(m.change.sheet).filter((l) => added.has(l.id) || (old.has(l.id) && old.get(l.id) !== l.qty)).map((l) => { const z = !added.has(l.id) && l.qty === 0; return [l.name.trim(), l.spec.trim(), l.unit, added.has(l.id) ? '0' : q4(old.get(l.id)!), q4(l.qty), added.has(l.id) ? '신규' : z ? '삭제' : '']; });
  const g = (k: string): [number, number] => [m.prev.cost.get(k as 'D'), m.change.cost.get(k as 'D')], [da, db] = g('D'), [ha, hb] = g('H');
  return { n: s.change.name, a: m.prev.cost.total, b: m.change.cost.total, ok: s.changeConfirmed, rows, cost: [['총공사비', ...g('L')], ['도급액', m.prev.cost.total, m.change.cost.total], ['순공사비', da, db], ['제경비', ha - da, hb - db], ['관급자재비', ...g('supplied')]] };
}
const roundOf = (s: State, m: Model): RoundSum | undefined => { const i = m.rounds.length - 1, r = m.rounds[i]; return r && { i, n: s.rounds[i].name, now: r.cost.total, prev: cumTotal(m, i) - r.cost.total, base: r.contract.cost.total }; };
const endOf = (s: State, m: Model): EndSum | undefined => (!s.changeConfirmed ? undefined : { J: m.end.cost.total, ch: m.change.cost.total, left: m.end.left, gov: m.end.cost.get('supplied'), waste: m.end.cost.get('waste'), fees: m.end.list.filter((x) => !x.off && x.key !== 'waste').map((x) => [x.key, x.name, x.plan, x.got] as [string, string, number, number | null]) });
/** 공사 전체를 묶은 줄은 건너뛰고 그 아래 공종 */
const topOf = (l: Line[]): Line[] => { let top = l; while (top.length === 1 && top[0].children?.some((x) => x.children)) top = top[0].children; return top; };
function dirOf(m: Model): DirSum {
  const leaf = (l: Line): Line[] => (l.memo ? [] : l.children ? l.children.flatMap(leaf) : [l]), top = topOf(m.start.sheet.sections.find((x) => x.section === 'main')?.lines ?? []);
  const jobs = top.filter((x) => !x.memo).map((x) => { const t = lineAmount(x).l, b = leaf(x).filter((y) => m.vendorOf.has(y.id)).reduce((z, y) => z + lineAmount(y).l, 0); return { n: x.name.trim(), a: t - b, b }; }).filter((x) => x.a || x.b);
  return { B: m.start.cost.get('B'), il: m.start.cost.get('il'), Til: m.T.il ?? 0, jobs };
}

export function docsOf(s: State, m: Model): BookDocs {
  const c = changeCount(s, m), nCh = c.changed + c.removed + c.added, subs = s.subs.length, has = !!(m.w.rateOk || m.w.contractJ || s.phaseOn || s.progressOn || subs || s.changeConfirmed);
  const dJ = m.design.cost.total, sJ = m.start.cost.total, subJ = m.S.J ?? 0, subSt = !subs ? 'no' : s.subs.every((x) => x.confirmed) ? 'ok' : 'ing', B = m.start.cost.get('B'), own = B ? (B - (m.T.dl ?? 0) - (m.T.il ?? 0)) / B : 0;
  const r = roundNo(s), rd = m.rounds[r.i], list: DocSum[] = [
    { k: 'design', g: 0, n: '설계내역서', t: dJ ? w(dJ) : '내용 없음', st: dJ ? 'ok' : 'ing' },
    { k: 'start', g: 0, n: '도급내역서', t: has ? w(sJ) : '낙찰률 넣기', st: has ? 'ok' : 'no' },
    ...(s.phaseOn ? [{ k: `phase${m.phases.length - 1}`, g: 0, n: '차수별내역서', t: `${m.phases.length}개 차수`, st: s.phases.every((p) => p.status === '계약') ? 'ok' : 'ing' } as DocSum] : []),
    { k: 'cmp', g: 1, n: '원하도급대비', t: subs ? `${subs}곳` : '하도급 없음', st: subs ? (subJ ? 'ok' : 'ing') : 'no' },
    { k: 'sub', g: 1, n: '하도급내역서', t: !subs ? '하도급 없음' : subJ ? w(subJ) : '작성 중', st: !subs ? 'no' : subJ ? (subSt as 'ok' | 'ing') : 'ing' },
    { k: 'dir', g: 1, n: '직접시공', t: !subs ? '하도급 없음' : `노무비 ${(own * 100).toFixed(2)}%`, st: subs ? 'ok' : 'no' },
    { k: 'change', g: 2, n: s.change.name, t: s.changeConfirmed ? w(m.change.cost.total) : nCh ? '작성 중' : '변경 없음', st: s.changeConfirmed ? 'ok' : nCh ? 'ing' : 'no' },
    s.progressOn && rd ? { k: `round${r.i}`, g: 2, n: r.n, t: s.rounds[r.i].status === '확정' ? w(rd.cost.total) : '작성 중', st: s.rounds[r.i].status === '확정' ? 'ok' : 'ing' } : { k: 'round', g: 2, n: '기성내역서', t: '기성 없음', st: 'no' },
    { k: 'end', g: 3, n: '준공내역서', t: !s.changeConfirmed ? '준공계 때' : m.end.left ? '작성 중' : w(m.end.cost.total), st: !s.changeConfirmed ? 'no' : m.end.left ? 'ing' : 'ok' },
  ];
  const top = topOf((has ? m.start : m.design).sheet.sections.find((x) => x.section === 'main')?.lines ?? []);
  return { v: 1, list, groups: top.filter((x) => x.children).map((x) => ({ name: x.name.trim(), amt: lineAmount(x).t })).filter((x) => x.amt), design: dJ, start: has ? sJ : 0, sub: subJ, sig: sigsOf(s, m),
    subs: m.subs.map((x) => ({ id: x.id, n: x.vendor.trim(), trade: x.trade || '', rep: m.w.subx[x.id]?.rep ?? '', addr: m.w.subx[x.id]?.addr ?? '', T: x.T.J ?? 0, S: x.S.J ?? 0, P: x.P.J ?? 0 })), ...(has ? { dir: dirOf(m), chg: chgOf(s, m) } : {}), late: 1, round: roundOf(s, m), end: endOf(s, m) };
}
