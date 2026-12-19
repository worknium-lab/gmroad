// 내역서마다 들어가는 시트 · 엑셀 묶음 만들기
import { changeAt, viewAt } from '../model/past';
import { siteName } from '../names';
import { sortDocs } from '../model/order';
import { cutDown } from '../model/model';
import type { Model } from '../model/model';
import type { State } from '../store';
import type { SheetSpec } from '../xlsx';
import type { PrintItem } from '../printBook';
import type { Cover } from './forms';
import { Book, type Built, type Maker } from './core';
import * as B from './basis';
import * as N from './nae';
import * as C from './cost';
import { sum } from './sum';
import * as F from './forms';
import { newsum } from './news';
import { newSheets } from './scope';

export { Book, type Built };
/** 내역서 짧은 이름 (시트 이름 앞에 붙는다) */
export function docName(s: State, k: string): string {
  const i = Number(k.replace(/\D/g, '')), one = s.subs.length < 2 ? '' : String(i + 1);
  if (k.startsWith('cmp')) return `대비${one}`; if (k.startsWith('dcmp')) return `설계대비${one}`; if (k.startsWith('dobj')) return `대상설계${one}`; if (k.startsWith('tobj')) return `대상도급${one}`; if (k.startsWith('sub')) return `하도급${one}`;
  if (k.startsWith('phase')) return s.phases[i]?.name.replace(/\s/g, '') ?? `${i + 1}차분`; if (k.startsWith('round')) return `기성${i + 1}회`;
  if (k.startsWith('chg')) return `변경${i + 1}회`;
  return { design: '설계', start: '도급', change: s.past?.length ? `변경${s.past.length + 1}회` : '변경', end: '준공', dir: '직접시공' }[k] ?? k;
}
const BASIS: Record<string, [string, Maker]> = {
  info: ['기본정보', B.info], unitSum: ['일위대가총괄표', B.unitSum], unit: ['일위대가', B.unit], calcSum: ['단가산출총괄표', B.calcSum], calc: ['단가산출', B.calc],
  machSum: ['기계경비총괄표', B.machSum], mach: ['기계경비', B.mach], quote: ['견적단가', B.quote], mat: ['재료비단가', B.mat], wage: ['노임단가', B.wage], settle: ['제경비정산', C.settle], plan: ['직접시공계획서', F.plan], diff: ['변경증감대비표', F.diff], newsum: ['신규단가총괄표', newsum],
  'n:unit': ['신규일위대가', B.unit], 'n:calc': ['신규단가산출', B.calc], 'n:mach': ['신규기계경비', B.mach], 'n:mat': ['신규재료비', B.mat], 'n:wage': ['신규노무비', B.wage],
};
/** 변경 시트 이름(cost:change · cost:chg0 · diff@0 …) → 몇 번째 변경의 어느 시트 */
function changeSheetOf(s: State, id: string): { i: number; base: string } | null {
  const a = /^(cost|sum|nae):(change|chg\d+)$/.exec(id); if (a) return { i: changeAt(s, a[2]), base: `${a[1]}:change` };
  const c = /^(diff|newsum|n:\w+)(?:@(\d+))?$/.exec(id); return c ? { i: c[2] ? Number(c[2]) : s.past!.length, base: c[1] } : null;
}
/** i 번째 변경에서 본 묶음: 도급 자리는 바로 앞 계약, 변경 자리는 그 변경의 시트로 잇는다 */
function viewBook(root: Book, i: number): Book {
  const n = root.s.past!.length, v = viewAt(root.s, root.m, i), now = i >= n, b = Object.create(root) as Book;
  const to = (id: string) => (/^(cost|nae):start$/.test(id) && i ? id.replace('start', `chg${i - 1}`) : now ? id : /^(cost|sum|nae):change$/.test(id) ? id.replace('change', `chg${i}`) : /^(diff|newsum|n:\w+)$/.test(id) ? `${id}@${i}` : id);
  b.s = v.s; b.m = v.m; b.draft = root.draft && now; b.get = (id) => root.get(to(id));
  return b;
}
export function makeBook(st: State, m: Model, draft = false): Book {
  const s: State = { ...st, info: { ...st.info, name: siteName(st.info.name) } };
  const make = (id: string): { name: string; make: Maker } => {
    // 변경이 여러 번이면 변경 시트는 그 변경의 눈으로 만든다 (당초 = 바로 앞 계약)
    const c = s.past?.length ? changeSheetOf(s, id) : null;
    if (c) { const x = one(c.base), no = `${c.i + 1}회`; return { name: c.base.startsWith('n') && !c.base.startsWith('nae') ? `${x.name}(${no})` : x.name.replace(/^변경(\d+회)?/, `변경${no}`), make: (b, out) => x.make(viewBook(b, c.i), out, c.base) }; }
    return one(id);
  };
  const one = (id: string): { name: string; make: Maker } => {
    if (BASIS[id]) return { name: BASIS[id][0], make: BASIS[id][1] };
    const [t, rest] = id.split(':'), [k, part] = rest.split('.'), n = docName(s, k);
    if (t === 'cover') return { name: `${n}표지`, make: F.cover };
    if (t === 'sum') return { name: `${n}총괄표`, make: sum };
    if (t === 'cost') return { name: `${n}원가계산서`, make: k === 'change' ? C.costChange : k === 'end' ? C.costEnd : k === 'dir' ? C.costDir : /^d?cmp/.test(k) ? C.costCmp : /^[dt]obj/.test(k) ? C.costObj : k.startsWith('sub') ? C.costSub : C.costDoc };
    const mk: Maker = k === 'design' ? N.design : k === 'start' ? N.start : k === 'change' ? N.change : k === 'end' ? N.end : k === 'dir' ? N.dir : k.startsWith('cmp') ? N.cmp : k.startsWith('dcmp') ? N.dcmp : /^[dt]obj/.test(k) ? N.obj : k.startsWith('sub') ? N.sub : k.startsWith('phase') ? N.phase : N.round;
    return { name: `${n}내역서${part === 'prev' ? '(전회)' : part === 'cum' ? '(누계)' : ''}`, make: mk };
  };
  return new Book(s, m, make, draft);
}
/** 이 내역서에 들어가는 시트 (표지부터 순서대로) */
export function ownSheets(k: string, b: { s: State; m: Model }): string[] {
  if (k.startsWith('chg')) { const i = changeAt(b.s, k), v = viewAt(b.s, b.m, i); return [`cover:${k}`, `diff@${i}`, `cost:${k}`, `sum:${k}`, `nae:${k}`, ...newSheets(v.s, v.m).map((x) => `${x}@${i}`)]; }
  return [`cover:${k}`, ...(k === 'dir' ? ['plan'] : []), ...(k === 'change' ? ['diff'] : []), `cost:${k}`, `sum:${k}`, `nae:${k}`, ...(k === 'change' ? newSheets(b.s, b.m) : []), ...(k === 'end' ? ['settle'] : []), ...(k.startsWith('round') ? [`nae:${k}.prev`, `nae:${k}.cum`] : []), ...(k.startsWith('dcmp') ? ['dobj', 'tobj'].flatMap((o) => ['cost', 'sum', 'nae'].map((t) => `${t}:${o}${k.slice(4)}`)) : [])];
}
const ORDER = ['info', 'cost:design', 'nae:design', 'cost:start', 'nae:start', 'cost:cmp', 'nae:cmp', 'cost:dcmp', 'nae:dcmp', 'cost:dobj', 'nae:dobj', 'cost:tobj', 'nae:tobj', 'cost:sub', 'nae:sub', 'cost:dir', 'nae:dir', 'cost:change', 'nae:change', 'newsum', 'n:unit', 'n:calc', 'n:mach', 'n:mat', 'n:wage', 'settle', 'cost:end', 'nae:end', 'cost:phase', 'nae:phase', 'cost:round', 'nae:round', 'unitSum', 'unit', 'calcSum', 'calc', 'machSum', 'mach', 'quote', 'mat', 'wage'];
const rank = (id0: string) => { const id = id0.replace(/:chg\d+$/, ':change').replace(/@\d+$/, ''); const i = ORDER.indexOf(id); return (i >= 0 ? i : ORDER.indexOf(id.replace(/\d.*$/, ''))) * 1000 + Number(/\d+/.exec(id)?.[0] ?? 0); };
export const BASIS_IDS = ['unitSum', 'unit', 'calcSum', 'calc', 'machSum', 'mach', 'mat', 'wage'];
/** 고른 시트와, 그 시트의 수식이 끌어 쓰는 시트를 모두 넣는다 */
export function bookSheets(b: Book, want: string[]): SheetSpec[] {
  want.forEach((id) => b.get(id));
  const own = new Set(want), rest = b.ids().filter((id) => !own.has(id)).sort((x, y) => rank(x) - rank(y));
  return [...want, ...rest].map((id) => b.get(id).spec);
}
/** 내역서 한 부 (근거까지) */
export function docSheets(s: State, m: Model, docs: string[]): SheetSpec[] {
  const b = makeBook(s, m);
  return bookSheets(b, [...docs.flatMap((k) => ownSheets(k, b)), 'info', ...(docs.length > 2 || ['design', 'start'].includes(docs[0]) ? ['unitSum', 'calcSum', 'machSum'] : [])].filter((x, i, l) => l.indexOf(x) === i));
}
/** 공사 전체 — 화면에서 정한 내역서 순서대로 */
export function allDocs(s: State, m: Model): string[] {
  const subs = (k: string) => m.subs.map((_, i) => `${k}${i}`), of: Record<string, string[]> = { cmp: subs('cmp'), dcmp: m.w.desCmp ? subs('dcmp') : [], sub: subs('sub'), dir: m.subs.length ? ['dir'] : [], end: s.changeConfirmed ? ['end'] : [] };
  return sortDocs(['design', 'start', 'cmp', 'dcmp', 'sub', 'dir', ...m.past.map((_, i) => `chg${i}`), ...(m.past.length ? [] : ['change']), ...m.phases.map((_, i) => `phase${i}`), ...m.rounds.map((_, i) => `round${i}`), ...(m.past.length ? ['change'] : []), 'end'], m.w.order).flatMap((k) => of[k] ?? [k]);
}
export { cutDown };

/** 인쇄(PDF)할 시트 — 표지는 A4 양식 그대로 */
export const printItems = (b: Book, ids: string[]): PrintItem[] => ids.map((id) => { const x = b.get(id), c = x.more?.cover as Cover | undefined; return { spec: x.spec, ...(c ? { cover: { ...c, name: b.s.info.name } } : {}) }; });
