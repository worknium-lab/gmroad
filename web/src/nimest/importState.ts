// 설계서 엑셀(여러 시트) → 내역서 한 벌. 화면(BoqImport)과 테스트가 같이 씀
import { FIELDS, colNames, combine, defaultCfg, guessKind, parseSheet, type Book, type ImportOut, type SheetCfg } from './importXlsx';
import { blankState, type State } from './store';
import { buildModel } from './model/model';

const norm = (v: unknown) => String(v ?? '').replace(/\s+/g, '');
export interface Cfg extends SheetCfg { /** 가져오지 않기로 사람이 정한 열 */ no?: number[] }
/** 발주처 양식으로 기억하는 것: 시트 이름 → 머리글 글자와 열 맞춤. 다음 파일의 머리글이 똑같을 때만 씀 */
export type Remember = Record<string, { sig: string; kind: Cfg['kind']; head: number; head2: boolean; gap: number; map: Record<string, number>; rule: Cfg['rule']; skipSums: boolean; minPrice: boolean; no?: number[] }>;
const sigOf = (b: Book, i: number, c: { head: number; head2: boolean }) => { const n = colNames(b.sheets[i].rows, c.head, c.head2); return n.top.map((t, k) => `${t}/${n.sub[k] ?? ''}`).join('|').replace(/[|/]+$/, '').slice(0, 1500); };
export function readCfgs(b: Book, old: Remember = {}): { cfgs: Cfg[]; used: number } {
  let used = 0;
  const cfgs = b.sheets.map((x, i): Cfg => {
    const o = old[norm(x.name)];
    if (o && o.kind === 'skip') return defaultCfg(x.rows, 'skip');
    if (o && o.sig && sigOf(b, i, o) === o.sig) { used++; return { ...defaultCfg(x.rows, o.kind), head: o.head, head2: o.head2, start: o.head + o.gap, map: o.map, rule: o.rule, skipSums: o.skipSums, minPrice: o.minPrice, no: o.no }; }
    return defaultCfg(x.rows, guessKind(x.name, x.rows));
  });
  return { cfgs, used };
}
export const remember = (b: Book, cfgs: Cfg[]): Remember => Object.fromEntries(b.sheets.map((x, i) => { const c = cfgs[i]; return [norm(x.name), { sig: sigOf(b, i, c), kind: c.kind, head: c.head, head2: c.head2, gap: c.start - c.head, map: c.map, rule: c.rule, skipSums: c.skipSums, minPrice: c.minPrice, ...(c.no?.length ? { no: c.no } : {}) }]; }));

// 금액 계산에 쓰지 않는 흔한 열 이름. 이 밖의 모르는 열만 사람에게 물어봄
const KNOWN = /^(no|번호|순번|구분|page|쪽|합계|계|비고|근거|규격|수량|단위|단가|금액|당초.*|적용.*)$/i;
/** 무엇인지 모르는 열 (내역서 · 일위대가) */
export function unknown(b: Book, i: number, c: Cfg): number[] {
  if (c.kind !== 'nae' && c.kind !== 'unit') return [];
  const { top, sub } = colNames(b.sheets[i].rows, c.head, c.head2), used = new Set(Object.values(c.map)), body = b.sheets[i].rows.slice(c.start, c.end + 1);
  const n = Math.max(top.length, ...body.slice(0, 300).map((r) => r.length)), out: number[] = [];
  for (let k = 0; k < Math.min(n, 60); k++) { if (used.has(k) || c.no?.includes(k) || (top[k] && KNOWN.test(top[k])) || /page/i.test(sub[k] ?? '')) continue; if (body.filter((r) => norm(r[k])).length >= 2) out.push(k); }
  return out;
}
export const missing = (c: Cfg) => FIELDS[c.kind].filter((f) => f.need && (c.map[f.k] ?? -1) < 0).map((f) => f.label);

export interface Made { state: State; out: ImportOut; /** 설계 도급액 */ J: number; excel?: number; /** 엑셀에 맞추느라 이윤에서 정리한 끝수 */ cut: number; direct: number; items: number; off: number; chong: { name: string; xls: number; app: number }[] }
export function make(b: Book, cfgs: Cfg[], info: { pid: string; name: string; client: string }): Made | null {
  const out = combine(b, cfgs, info.name, { wages: {} });
  if (!out.design) return null;
  const base = blankState({ id: info.pid, name: info.name, client: info.client, kind: '', created: new Date().toISOString().slice(0, 10) }, 0.88);
  let state: State = { ...base, design: out.design, rates: out.rates, extraCost: out.extraCost, costOpt: out.costOpt, basis: { ...base.basis, wages: { ...base.basis.wages, ...out.wages }, mats: { ...base.basis.mats, ...out.mats }, units: out.units, calcs: out.calcs, lineDigits: out.lineDigits } };
  let m = buildModel(state);
  const J0 = m.design.cost.total, excel = out.costTotals?.J || undefined;
  // 원본이 도급액의 끝수를 끊은 만큼(10만원 아래)은 원본처럼 이윤에서 정리. 도급액을 고정하는 게 아니라 단수정리값이라, 수량을 고치면 도급액도 바뀜
  if (excel && excel !== J0 && Math.abs(excel - J0) < 100_000) for (const d of [0, -1, 1]) {
    const t: State = { ...state, roundAdj: { ...state.roundAdj, design: excel - J0 + d } }, n = buildModel(t);
    if (n.design.cost.total === excel) { state = t; m = n; break; }
  }
  const nae = cfgs.findIndex((c) => c.kind === 'nae'), p = parseSheet(b.sheets[nae].rows, cfgs[nae]), off = Number(/다른 줄 (\d+)개/.exec(p.note.join(' '))?.[1] ?? 0);
  // 총괄표의 공종 금액과 비교
  const amt = new Map<string, number>(); const walk = (ls: State['design']['sections'][0]['lines']): number => ls.reduce((a, l) => {
    const v = l.children ? walk(l.children) : Math.floor(l.qty * l.lu) + Math.floor(l.qty * l.mu) + Math.floor(l.qty * l.eu), k = norm(l.name);
    if (l.children) amt.set(k, (amt.get(k) ?? 0) + v);
    return l.memo ? a : a + v;
  }, 0);
  // 관급자재는 같은 공종 이름으로 따로 묶임. 총괄표는 관급을 빼고 적기도, 넣고 적기도 함
  out.design.sections.forEach((x) => x.section !== 'supplied' && walk(x.lines)); const net = new Map(amt); out.design.sections.forEach((x) => x.section === 'supplied' && walk(x.lines)); const all = amt;
  const seen = new Set<string>(), chong = cfgs.flatMap((c, i) => (c.kind === 'chong' ? parseSheet(b.sheets[i].rows, c).chong ?? [] : [])).filter((x) => { const k = norm(x.name); if (!x.t || !all.has(k) || seen.has(k)) return false; seen.add(k); return true; }).map((x) => ({ name: x.name, xls: x.t, app: all.get(norm(x.name)) === x.t ? x.t : net.get(norm(x.name)) ?? all.get(norm(x.name))! }));
  const g = (k: string) => m.design.cost.get(k as 'A');
  return { state, out, J: m.design.cost.total, excel, cut: excel === m.design.cost.total ? J0 - excel : 0, direct: g('A') + g('dl') + g('exp'), items: p.preview.filter((x) => x.tag === '항목').length, off, chong };
}
