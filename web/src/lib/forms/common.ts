// 착공계 양식이 같이 쓰는 값. 프로젝트 · 회사 정보에서 가져오고, 화면에서 고친 것만 site_doc_forms('start.common') 에 남김
import { Project } from '../data';
import { Company } from '../auth';

export const COMMON = 'start.common';
export type Person = { name?: string; rank?: string; birth?: string; addr?: string; lic?: string; no?: string; date?: string; tel?: string };   // birth: '900101-1' 까지만
export const ROLES = { manager: '현장대리인', safety: '안전관리자', quality: '품질관리자' } as const;
export type Role = keyof typeof ROLES;
export type Common = { name: string; place: string; amount: string; contract: string; start: string; end: string; client: string; to: string; company: string; ceo: string; addr: string; tel: string; fax: string; bizNo: string; corpNo: string; people: Partial<Record<Role, Person>> };
export const CO_KEYS = ['company', 'ceo', 'addr', 'tel', 'fax', 'bizNo', 'corpNo'] as const;
/** 저장하는 모양: 고친 값 + 다음 공사에서 다시 쓸 회사 정보(co) */
export type Saved = Partial<Common> & { co?: Partial<Common> };

const bare = (s?: string | null) => (s || '').replace(/주식회사|\(주\)|㈜|\s/g, '');
export const sameCompany = (a?: string | null, b?: string | null) => !!bare(a) && bare(a) === bare(b);
const real = (s?: string | null) => (s && /[1-9가-힣]/.test(s) ? s : '');

export function commonOf(p: Project, companies: Company[], past: Saved[], saved: Saved): { base: Common; now: Common } {
  const own = companies.find((c) => c.id === p.company_id), company = saved.company || p.prime_contractor || p.company_name || own?.name || '';
  const reg = companies.find((c) => sameCompany(c.name, company)), old = past.find((x) => sameCompany(x.co?.company, company))?.co;
  const client = saved.client ?? p.client ?? '';
  const base: Common = { name: p.name, place: '', amount: p.prime_amount ? String(p.prime_amount) : '', contract: '', start: p.start_date || '', end: p.end_date || '', client: p.client || '', to: /사무소$/.test(client) ? client + '장' : client,
    company: p.prime_contractor || p.company_name || own?.name || '', ceo: old?.ceo || reg?.ceo || '', addr: old?.addr || reg?.address || '', tel: old?.tel || '', fax: old?.fax || '', bizNo: old?.bizNo || real(reg?.biz_no), corpNo: old?.corpNo || '', people: {} };
  const { co: _, ...over } = saved;
  return { base, now: { ...base, ...over, people: saved.people || {} } };
}
/** 고친 값만 남김: 프로젝트 정보가 나중에 바뀌면 고치지 않은 칸은 따라 바뀜 */
export function setCommon(saved: Saved, base: Common, k: keyof Common, v: any): Saved {
  const n: any = { ...saved }; if (v === base[k]) delete n[k]; else n[k] = v; return n;
}

const D = ['', '일', '이', '삼', '사', '오', '육', '칠', '팔', '구'], U = ['', '십', '백', '천'], G = ['', '만', '억', '조'];
/** 842000000 → 팔억사천이백만 (계약서 쓰는 방식대로 '일'을 줄이지 않음) */
export function hangul(n: number | string): string {
  const s = String(n).replace(/[^\d]/g, '').replace(/^0+/, ''); if (!s || s.length > 16) return '';
  let out = ''; const four = s.padStart(Math.ceil(s.length / 4) * 4, '0').match(/.{4}/g)!;
  four.forEach((g, i) => { const t = [...g].map((d, j) => (+d ? D[+d] + U[3 - j] : '')).join(''); if (t) out += t + G[four.length - 1 - i]; });
  return out;
}
export const money = (s: string) => (Number(s) ? Number(s).toLocaleString('ko-KR') : '');
export const longDate = (s?: string) => { const m = s?.match(/^(\d{4})-(\d\d)-(\d\d)/); return m ? `${m[1]}년 ${m[2]}월 ${m[3]}일` : ''; };
/** 홍길동 → 홍 길 동 */
export const wide = (s: string) => (/^[가-힣]{2,4}$/.test(s) ? [...s].join(' ') : s);
/** 주민등록번호는 뒤 첫 자리까지만 남김 */
export const birth = (s: string) => { const d = s.replace(/\D/g, '').slice(0, 7); return d.length > 6 ? d.slice(0, 6) + '-' + d[6] : d; };
