// 내역서에서 불러와 만드는 공사서류 (확정 시안 v12). 서류 화면(SiteDocs)이 첫 화면에서도 읽으므로 니메스트 계산은 여기서 불러오지 말 것
import type { BookDocs, SubSum } from '../../nimest/summary';
import type { Common } from './common';

export interface BookDoc { /** 니메스트 내역서 */ doc: string; n: string; file: string; /** 낼 때의 순서. 화면 탭도 이 순서 */ tabs: string[]; order: string; /** 아직 없을 때 안내 */ need: string; go: [string, string];
  /** sub: 하도급사마다 한 벌 · dir: 직접시공 (하도급사 모두) */ per?: 'sub' | 'dir'; /** 설계가 대비로 바꿔 볼 수 있음. 파일 이름이 달라 둘 다 저장됨 */ alt?: { doc: string; file: string }; /** 하도급사에 주는 것: 도급액 · 하도급대상액 · 하도급률을 빼고 엑셀은 값만 */ give?: boolean; /** 서류 화면 안에서 바로 고치는 내역서 (BoqWork). kinds: 볼 수 있는 내역서 */ edit?: { kinds: string[]; say: string } }
const SUB = { per: 'sub' as const, need: '내역서에 하도급사가 아직 없습니다. 하도급사와 하도급할 공종을 정하면 여기에 자동으로 나옵니다.', go: ['doc=cmp', '하도급사 넣기'] as [string, string] };
const CMP: BookDoc = { ...SUB, doc: 'cmp', n: '원하도급대비내역서', file: '원하도급대비내역서', alt: { doc: 'dcmp', file: '원하도급대비내역서(설계 대비)' }, tabs: ['cover', 'main', 'cost'], order: '표지, 원하도급대비내역서, 원가계산서' };
const BOQ: BookDoc = { ...SUB, doc: 'sub', n: '하도급내역서', file: '하도급내역서', tabs: ['cover', 'sum', 'main', 'cost'], order: '표지, 총괄내역서, 내역서, 원가계산서' };
const NEW = ['nunit', 'ncalc', 'nmach', 'nmat', 'nlabor'], RATE = { need: '설계내역서는 있지만 낙찰률을 아직 넣지 않아 도급내역서가 없습니다.', go: ['doc=start&tab=conv', '낙찰률 넣기'] as [string, string] };
const CHG: BookDoc = { ...RATE, doc: 'change', n: '변경내역서', file: '변경내역서', tabs: ['cover', 'sum', 'main', 'cost', 'diff', 'news', ...NEW], order: '표지, 총괄내역서, 내역서, 원가계산서, 증감대비표, 신규단가', edit: { kinds: ['change', 'chg'], say: '변경 수량만 고칩니다. 실정보고와 설계변경은 같은 변경내역서를 씁니다' } };
export const BOOKS: Record<string, BookDoc> = {
  'start.boq': { doc: 'start', n: '도급내역서', file: '착공내역서', tabs: ['cover', 'sum', 'main', 'cost'], order: '표지, 총괄내역서, 내역서, 원가계산서', need: '설계내역서는 있지만 낙찰률을 아직 넣지 않아 도급내역서가 없습니다.', go: ['doc=start&tab=conv', '낙찰률 넣기'] },
  'subok.compare': CMP, 'subok.boq': BOQ, 'subcon.boq': { ...BOQ, file: '하도급내역서(계약용)', give: true }, 'subnote.compare': CMP, 'subnote.boq': BOQ,
  'subnote.dirboq': { ...SUB, per: 'dir', doc: 'dir', n: '직접시공내역서', file: '직접시공내역서', tabs: ['main'], order: '직접시공내역서' },
  'review.boq': CHG, 'change.boq': CHG,
  'interim.boq': { ...RATE, doc: 'round', n: '기성내역서', file: '기성내역서', tabs: ['cover', 'sum', 'main', 'cost'], order: '표지, 총괄내역서, 내역서, 원가계산서', edit: { kinds: ['round'], say: '금회 칸에 수량을 바로 적습니다. 기성액은 기성검사원과 청구서에 들어갑니다' } },
  'finish.boq': { doc: 'end', n: '준공내역서', file: '준공내역서', tabs: ['fit', 'cover', 'sum', 'main', 'cost'], order: '표지, 총괄내역서, 내역서, 원가계산서, 제경비 정산', need: '준공내역서는 확정한 변경내역서로 만듭니다. 변경이 없는 공사도 변경내역서를 확정하면 여기에 자동으로 나옵니다.', go: ['doc=change', '변경내역서 확정하러 가기'], edit: { kinds: ['end'], say: '공사 내역은 확정한 변경내역서 그대로이고, 제경비만 서류 금액으로 정산합니다' } },
};
export const madeOf = (d: BookDocs | null | undefined, b: BookDoc) => !!d && (b.per ? !!d.subs?.length && (b.per === 'sub' || !!d.dir) : b.doc === 'change' || b.doc === 'round' ? d.start > 0 : d.list.some((x) => x.k === b.doc && x.st !== 'no'));

/* ---------- 하도급사마다 따로 쓰는 단계: 양식 값과 파일을 하도급사별로 나눔 ---------- */
export const VEN = 'subok.v';                                                                 // site_doc_forms 에 지금 고른 하도급사와 나머지 하도급사의 양식 값을 남기는 열쇠
export const VSTAGES = ['subok', 'subcon', 'subnote', 'subchg'];
/** 직접시공계획서 · 내역서는 하도급사 모두를 한 장에 */
export const byVen = (item: string) => item !== VEN && !/^subnote\.dir(ect|boq)$/.test(item) && VSTAGES.includes(item.split('.')[0]);
const clean = (s: string) => s.replace(/[\\/:*?"<>|\n\r\t]+/g, ' ').trim();
const cutExt = (s: string) => { const i = s.lastIndexOf('.'); return i > 0 ? [s.slice(0, i), s.slice(i)] : [s, '']; };
/** 파일 이름 끝에 하도급사 이름 */
export const withVen = (name: string, v?: SubSum) => { if (!v) return name; const [a, e] = cutExt(name), t = '_' + clean(v.n); return a.endsWith(t) ? name : a + t + e; };
/** 다른 하도급사 이름이 붙은 파일인지. 이름이 없는 파일은 모든 하도급사에 보임 */
export const otherVen = (title: string, v: SubSum | undefined, all: SubSum[]) => { const a = cutExt(title)[0], on = (x: SubSum) => a.endsWith('_' + clean(x.n)); return !!v && !on(v) && all.some((x) => x.id !== v.id && on(x)); };

/* ---------- 표지에 들어가는 것 · 저장한 뒤 달라졌는지 ---------- */
type Get = (item: string, k: string) => string;
/** 표지 날짜: 년월만 */
export const month = (d: string) => { const m = /^(\d{4})-(\d\d)/.exec(d || ''); return m ? `${m[1]}년 ${Number(m[2])}월` : ''; };
export const TOPS = ['변경, 빨강', '변경, 검정', '당초, 검정', '당초, 빨강'];
/** 변경 계획서 · 내역서의 두 줄 모양: top 변경이 윗줄 · red 변경이 빨강(아니면 당초가 빨강) */
export const lookOf = (get: Get) => { const t = get('subnote.direct', 'top'); return { two: get('subnote.direct', 'how') === 'chg', top: !t.startsWith('당초'), red: t !== TOPS[1] && t !== TOPS[3] }; };
export interface BookArg { date: string; addr: string; rep: string; look: string }
export const argOf = (item: string, get: Get, c: Common, v?: SubSum): BookArg => { const st = item.split('.')[0], l = lookOf(get);
  return { date: month(st === 'start' ? c.start : item === 'subnote.dirboq' ? get('subnote.direct', 'date') : st === 'subcon' ? get('subok.form', 'sdate') : get(st + (BOOKS[item]?.edit ? '.letter' : '.form'), 'date')), addr: v?.addr || get('subok.form', 'saddr'), rep: v?.rep || get('subok.form', 'sceo'), look: item === 'subnote.dirboq' ? (l.two ? `${l.top}${l.red}` : '1') : '' }; };
/** 내역서 내용과 표지에 들어가는 값. 저장한 뒤 달라졌는지 봄 */
export const bookSig = (d: BookDocs | null | undefined, b: BookDoc, c: Common, a: BookArg, v?: SubSum, alt = false) => { const s = d?.sig?.[b.per === 'sub' ? `${alt ? b.alt!.doc : b.doc}:${v?.id}` : b.doc];
  return !s ? '' : b.per === 'dir' ? [s, c.name, a.look].join('|') : [s, c.name, c.to, c.company, c.addr, c.ceo, a.date, ...(b.per ? [a.addr, a.rep] : [])].join('|'); };
