// 서류 글자 인식 (관리 API → 회사가 고른 AI). 읽은 값은 입력칸에 채우기만 하고, 사람이 확인한 뒤 저장
import { api } from './supabase';
import { compressImage } from './files';

export type Card = { org_name: string; person_name: string; title: string; dept: string; mobile: string; office_phone: string; fax: string; email: string; homepage: string; address: string };
export type Registration = { plate_no: string; model: string; mileage: number | null };
export type Insurance = { insurer: string; plate_no: string; model: string; start: string; end: string; scope: string };
export type ServiceDoc = { plate_no: string; shop: string; done_on: string; mileage: number | null; items: { item: string; amount: number | null }[] };
type Out = { card: Card; registration: Registration; insurance: Insurance; service: ServiceDoc };

export const SCAN_ACCEPT = 'image/*,application/pdf';
export const SCAN_NOTE = '글자를 읽기 위해 사진을 관리자가 정한 외부 AI로 보냅니다. 읽은 내용은 틀릴 수 있으니 확인한 뒤 저장하세요.';
const b64 = (f: Blob) => new Promise<string>((ok, no) => { const r = new FileReader(); r.onload = () => ok(String(r.result).split(',')[1] || ''); r.onerror = () => no(new Error('파일을 읽지 못했습니다')); r.readAsDataURL(f); });

export async function readDoc<K extends keyof Out>(kind: K, files: File[], companyId?: string): Promise<Out[K]> {
  const out: { type: string; data: string }[] = []; let total = 0;
  for (const f of files) { const x = await compressImage(f); total += x.size; out.push({ type: x.type, data: await b64(x) }); }
  if (total > 18 * 1048576) throw new Error('파일이 너무 큽니다 (모두 합쳐 18MB까지). 직접 입력해 주세요.');
  return api('/ocr', { kind, files: out, company_id: companyId });
}
