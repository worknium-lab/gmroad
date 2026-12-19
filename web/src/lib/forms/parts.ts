// 양식들이 같이 쓰는 부품 (templates.ts 착공계 · drafts.ts 나머지 단계)
import { auto, Block, Cell, Form, val } from './paper';
import type { BookDocs, SubSum } from '../../nimest/summary';
import { Common, hangul, longDate, money, Role, wide } from './common';

export type Ctx = { c: Common; get: (item: string, k: string) => string; raw: (item: string) => any; docs: string[]; book?: BookDocs | null; ven?: SubSum; na?: (item: string) => boolean };   // docs: 붙임에 적을 서류 이름, book: 내역서 요약, ven: 지금 고른 하도급사, na: 해당 없음으로 표시한 서류인지
export type Field = { k: string; label: string; type?: 'date' | 'text' | 'area' | 'money' | 'pick' | 'spend' | 'tests' | 'pairs' | 'works' | 'how' | 'off'; opts?: string[]; optsOf?: (f: (k: string) => string, x: Ctx) => string[]; ways?: [string, string, string][]; fix?: (x: Ctx) => string; when?: (f: (k: string) => string, x: Ctx) => boolean; def?: (x: Ctx) => string; must?: boolean; ask?: string; bk?: (x: Ctx) => string };      // optsOf: 앞 칸에 따라 달라지는 보기(없으면 칸을 숨김), works: 공종마다 직접시공 · 하도급 금액, how: 제출 방법(ways: 값 · 이름 · 설명), off: 하도급할 공종 고르기, fix: 내역서에 있으면 넣은 값보다 먼저 쓰는 금액(하도급 사전승인 · 통보에서만), bk: 내역서에서 온 값(넣은 값이 먼저이고, 다르면 알림), when: 이 칸을 보일 때, ask: 지난 공사에서 가져온 값을 이번 공사에 맞는지 사람이 확인할 것
/** 계획서 오른쪽의 장별 목록. at: 종이에서 찾아갈 제목, say: 사람이 넣을 것이 없는 장의 안내 */
export type Chapter = { t: string; at: string; fields: string[]; tag: string; people?: Role[]; say?: string };
export type Tpl = { name: string; role?: Role; fields: Field[]; note?: string; also?: string; kind?: 'grid' | 'plan'; chs?: Chapter[]; check?: (f: (k: string) => string, x: Ctx) => string; title?: (f: (k: string) => string) => string; keep?: string[]; /** 내역서에서 넣은 금액 상자: 제목 · 줄 · 볼 서류 */ box?: (x: Ctx) => { t: string; rows: [string, string][]; go: [string, string] } | null; build: (x: Ctx, f: (k: string) => string) => Form };

// title: 값에 따라 달라지는 파일 이름, keep: 저장할 때의 값을 _was 에 남길 칸
/** 내역서에 값이 있으면 그 값이 처음 값. 사람이 넣은 값은 그대로 두고 다르면 화면에서 알림 */
export const fromBk = (d: Field, bk: (x: Ctx) => string): Field => ({ ...d, bk, def: (x) => bk(x) || d.def?.(x) || '' });
export const day = (item: string): Field => ({ k: 'date', label: '제출일', type: 'date', def: (x) => x.get(item, 'date') || x.c.start });
export const DATE = day('start.report');                                                  // 따로 정하지 않으면 착공신고서 날짜, 없으면 착공일
export const won = (c: Common) => (Number(c.amount) ? auto(`일금 ${hangul(c.amount)}원 (₩ ${money(c.amount)})`) : val(''));
export const p = (text: string, o: Partial<Extract<Block, { t: 'p' }>> = {}): Block => ({ t: 'p', text, ...o });
export const center = (text: string, after = 0): Block => p(text, { align: 'center', after });
export const TO = (c: Common): Block => p(`${val(c.to)} 귀하`, { size: 14, bold: true });
export const ceo = (c: Common) => `${val(wide(c.ceo))}  (인)`;
export const sign = (c: Common, lead = ''): Block[] => [...(lead ? [p(lead, { x: 120 })] : []), { t: 'kv', x: 150, lw: 50, lh: 1.75, rows: [['주소', val(c.addr)], ['상호', val(c.company)], ['대표이사', ceo(c)]] }];
export const five = (c: Common): [string, string][] => [['1. 공사명', val(c.name)], ['2. 계약금액', won(c)], ['3. 계약년월일', val(longDate(c.contract))], ['4. 착공년월일', val(longDate(c.start))], ['5. 준공예정년월일', val(longDate(c.end))]];
export const rrn = (s?: string) => (s?.length === 8 ? auto(s + '******') : val(''));
export const list = (n: number[], rows: string[], size = 12): Block[] => rows.map((t, i) => p(t, { size, hang: 18, x: n[0], after: n[1], lh: 1.75 }));

export const letter: Tpl = { name: '공문', fields: [
  { k: 'no', label: '문서번호', def: () => '' }, { ...DATE, label: '시행일' }, { k: 'ref', label: '참조', def: () => '공사 감독관' },
  { k: 'title', label: '제목', def: () => '착공 서류 제출' }, { k: 'body', label: '본문', type: 'area', def: () => '1. 귀 기관의 무궁한 발전을 기원합니다.\n2. 아래 공사의 착공에 따른 서류를 붙임과 같이 제출하오니 검토하여 주시기 바랍니다.' },
  { k: 'att', label: '붙임 (한 줄에 하나)', type: 'area', def: (x) => x.docs.join('\n') }],
  build: ({ c }, f) => { const att = f('att').split('\n').map((s) => s.trim()).filter(Boolean), end = (i: number) => (i === att.length - 1 ? '  끝.' : ''); return { blocks: [
    { t: 'title', text: c.company || '회사 이름', size: 22, ls: 0.2, after: 4 }, p([val(c.addr), c.tel && `전화 ${auto(c.tel)}`, c.fax && `팩스 ${auto(c.fax)}`].filter(Boolean).join('  /  '), { size: 9.5, align: 'center' }), { t: 'rule' },
    { t: 'kv', lw: 52, lh: 1.7, rows: [['문서번호', val(f('no'))], ['시행일', val(longDate(f('date')))], ['수신', val(c.to)], ['참조', f('ref') ? auto(f('ref')) : ''], ['제목', val(f('title'))]] }, { t: 'rule' }, { t: 'gap', h: 10 },
    ...f('body').split('\n').map((s) => p(s, { hang: 16, after: 4 })), { t: 'kv', x: 20, lw: 76, lh: 1.75, rows: [['가. 공사명', val(c.name)], ['나. 계약금액', won(c)], ['다. 공사기간', `${val(longDate(c.start))} ~ ${val(longDate(c.end))}`]] }, { t: 'gap', h: 14 },
    ...(att.length > 12 ? [p('붙임', { size: 11, lh: 1.6 }), { t: 'table', bare: true, size: 10.5, w: [1, 1], rows: att.slice(0, Math.ceil(att.length / 2)).map((s, i) => { const j = i + Math.ceil(att.length / 2); return { cells: [{ text: `${i + 1}. ${s} 1부.${end(i)}` }, { text: att[j] ? `${j + 1}. ${att[j]} 1부.${end(j)}` : '' }] }; }) } as Block]
      : att.length ? [p(`붙임  1. ${att[0]} 1부.${end(0)}`, { size: 11, lh: 1.6 }), ...att.slice(1).map((s, i) => p(`${i + 2}. ${s} 1부.${end(i + 1)}`, { size: 11, lh: 1.6, x: 33 }))] : []),
    { t: 'flex' }, p(`${val(c.company)}  대표이사  ${ceo(c)}`, { size: 16, align: 'center', bold: true })] }; } };
/** 단계마다 제목 · 본문만 다른 공문. 시행일은 사람이 넣음 */
export const letterOf = (title: string, body: string): Tpl => ({ ...letter, fields: letter.fields.map((d) => d.k === 'date' ? { k: 'date', label: '시행일', type: 'date' } : d.k === 'title' ? { ...d, def: () => title } : d.k === 'body' ? { ...d, def: () => `1. 귀 기관의 무궁한 발전을 기원합니다.\n2. ${body}` } : d) });
