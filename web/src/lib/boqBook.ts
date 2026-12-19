// 공사마다 저장하는 니메스트 내역서(037 boq_books) 읽기 · 저장
import { q, sb } from './supabase';
import type { BookDocs } from '../nimest/summary';

export interface BookRow { data: any; docs: BookDocs; version: number; source: string; updated_at: string }
const noNul = (v: any) => JSON.parse(JSON.stringify(v).replace(/\\u0000/g, ''));     // DB(jsonb)가 받지 않는 글자
/** 체험 계정이 만든 내역서. 저장하지 않고, 새로 고치기 전까지 다른 화면에서도 보이게 들고만 있음 */
export const trialBook: Record<string, BookRow | undefined> = {};
/** 내역서 화면을 떠나며 저장하는 중이면 끝난 뒤에 읽음 */
const saving: Record<string, Promise<unknown> | undefined> = {};
export const bookDocs = async (pid: string): Promise<BookDocs | null> => { await saving[pid]?.catch(() => {}); if (trialBook[pid]) return trialBook[pid]!.docs; const r = await q<any>(sb.from('boq_books').select('docs').eq('project_id', pid).maybeSingle()); return r?.docs?.list ? r.docs : null; };
export const loadBook = async (pid: string): Promise<BookRow | null> => { await saving[pid]?.catch(() => {}); return trialBook[pid] ?? q<BookRow | null>(sb.from('boq_books').select('data, docs, version, source, updated_at').eq('project_id', pid).maybeSingle()); };
/** 하도급 · 변경 · 기성 · 준공 요약까지 든 것. 예전에 저장한 내역서는 그 값이 없어 한 번 다시 계산함 (니메스트 계산은 이때만 받음) */
export async function fullDocs(pid: string): Promise<BookDocs | null> {
  const d = await bookDocs(pid); if (!d || d.late) return d;
  const r = await loadBook(pid); if (!r) return d;
  const [{ migrate }, { buildModel }, { docsOf }] = await Promise.all([import('../nimest/store'), import('../nimest/model/model'), import('../nimest/summary')]), s = migrate(r.data);
  return docsOf(s, buildModel(s));
}
export const otherBooks = (pid: string) => q<any[]>(sb.from('boq_books').select('project_id, updated_at, projects(name, client)').neq('project_id', pid).order('updated_at', { ascending: false }).limit(200));
export const backups = (pid: string) => q<any[]>(sb.from('boq_book_backups').select('id, docs, source, saved_at, created_at').eq('project_id', pid).order('created_at', { ascending: false }));
export const backupData = async (id: string) => (await q<any>(sb.from('boq_book_backups').select('data').eq('id', id).single())).data;

/** version 이 DB와 같을 때만 저장 (0 = 처음 만들기). 새 version 을 돌려줌. source 를 주면 통째로 바꾸는 것이라 바꾸기 전 것이 DB에 남음 */
export function saveBook(...a: Parameters<typeof write>): Promise<number> { const p = write(...a); saving[a[0]] = p; return p; }
async function write(pid: string, version: number, data: unknown, docs: BookDocs, source?: string): Promise<number> {
  const row = { data: noNul(data), docs: noNul(docs), ...(source !== undefined ? { source } : {}) };
  if (!version) { const r = await sb.from('boq_books').insert({ project_id: pid, ...row }).select('version').single(); if (r.error) throw new Error(r.error.code === '23505' ? CLASH : r.error.message); return r.data.version; }
  const r = await q<any[]>(sb.from('boq_books').update(row).eq('project_id', pid).eq('version', version).select('version'));
  if (!r.length) throw new Error(CLASH);
  return r[0].version;
}
const CLASH = '다른 사람이 먼저 고쳐 저장하지 못했습니다. 화면을 새로 고친 뒤 다시 고쳐 주세요';

/** 내역서 화면에서 고친 금액을 같은 화면의 프로젝트 상자 버튼에 바로 보이게 */
export const tellDocs = (pid: string, docs: BookDocs) => window.dispatchEvent(new CustomEvent('gm-book', { detail: { pid, docs } }));

/** 서류현황 한 줄에 보이는 말 */
export const stageOf = (d: BookDocs): string => { const x = [...d.list].reverse().find((y) => y.st !== 'no' && !['cmp', 'dir'].includes(y.k)); return !x ? '설계내역서 전' : x.st === 'ing' ? `${x.n} 작성 중` : x.n; };
