// 전자결재 공통: 종류 · 상태 · 불러오기 · 인쇄. 승인 규칙은 DB 함수(022)가 지킴
import { q, sb } from './supabase';
import { won, dt } from './format';

export const TYPES = ['기안서', '품의서', '지출결의서', '휴가신청서'] as const;
export type DocType = (typeof TYPES)[number];
export const TYPE_NOTE: Record<DocType, string> = { 기안서: '업무 계획 · 보고 · 시행할 일', 품의서: '물품 구매 · 계약처럼 미리 승인받을 일', 지출결의서: '쓴 돈 · 쓸 돈의 항목과 금액', 휴가신청서: '연차 · 반차 · 병가 · 경조휴가' };
export const LEAVE = ['연차', '오전 반차', '오후 반차', '병가', '경조휴가', '공가', '기타'];
export const PAY = ['법인카드', '계좌이체', '현금', '기타'];
export const AP_STATUS: Record<string, [string, string]> = { draft: ['작성 중', ''], pending: ['결재 중', 'orange'], approved: ['승인 완료', 'green'], rejected: ['반려', 'red'] };

export type Pick = { user_id: string; label: string };
export type Step = {
  id: string; seq: number; label: string; user_id: string | null; user_name: string; status: 'waiting' | 'approved' | 'rejected' | 'skipped'; kind: 'normal' | 'final' | 'proxy';
  acted_by: string | null; acted_name: string | null; acted_at: string | null; comment: string | null; stamp_path: string | null;
};
export type DocFile = { path: string; name: string; size: number };
export type Approval = {
  id: string; doc_type: DocType; doc_no: string | null; title: string; body: any; amount: number | null; project_id: string | null; files: DocFile[]; cc: string[];
  status: string; current_seq: number | null; drafter_id: string | null; drafter_name: string; drafter_dept: string | null; drafter_rank: string | null; drafter_stamp: string | null;
  prev_id: string | null; submitted_at: string | null; completed_at: string | null; created_at: string; approval_steps: Step[]; projects?: { name: string } | null;
};
export type Person = { id: string; name: string; username: string; dept: string | null; rank: string | null; position: string | null };

const SEL = '*, approval_steps(*), projects(name)';
const tidy = (a: Approval) => ({ ...a, approval_steps: [...a.approval_steps].sort((x, y) => x.seq - y.seq) });
export const listApprovals = async () => (await q<Approval[]>(sb.from('approvals').select(SEL).order('created_at', { ascending: false }).limit(500))).map(tidy);
export const getApproval = async (id: string) => tidy(await q<Approval>(sb.from('approvals').select(SEL).eq('id', id).single()));
export const inbox = () => q<string[]>(sb.rpc('approval_inbox'));
export const people = (companyId?: string | null) => q<Person[]>(sb.from('v_directory').select('id, name, username, dept, rank, position').eq('company_id', companyId || '00000000-0000-0000-0000-000000000000').order('name'));
export const pName = (p?: Person) => (p ? p.name || p.username : '');
export const pTitle = (p: Person) => [pName(p), p.position || p.rank, p.dept].filter(Boolean).join(' · ');
export const current = (a: Approval) => a.approval_steps.find((s) => s.seq === a.current_seq);

/** 처음 보여 줄 결재선: 이사 → 대표이사 (인사정보의 직책 · 직급에서 한 명씩만 있을 때 자동으로 고름) */
export function firstLine(ps: Person[], me?: string): Pick[] {
  const t = (p: Person) => `${p.position || ''} ${p.rank || ''}`;
  const one = (f: (p: Person) => boolean) => { const l = ps.filter((p) => p.id !== me && f(p)); return l.length === 1 ? l[0].id : ''; };
  return [{ label: '이사', user_id: one((p) => /이사/.test(t(p)) && !/대표/.test(t(p))) }, { label: '대표이사', user_id: one((p) => /대표/.test(t(p))) }];
}

/** 문서 내용을 [이름, 값] 으로 (화면 · 인쇄 같이 씀) */
export function facts(a: Approval): [string, string][] {
  const b = a.body || {};
  const d = (s?: string) => (s || '').replace(/-/g, '.');
  const r: [string, string | undefined][] = a.doc_type === '휴가신청서'
    ? [['휴가 종류', b.kind], ['기간', `${d(b.from)} ~ ${d(b.to)} (${b.days || '-'}일)`], ['사유', b.content], ['업무 인수자', b.handover], ['비상 연락처', b.contact]]
    : a.doc_type === '지출결의서'
      ? [['지출 목적', b.content], ['지출일', d(b.on)], ['결제 방법', b.method], ['받는 곳', b.payee], ['계좌', b.account]]
      : [['수신', b.to_dept], ['시행일', d(b.on)], ['금액', a.amount ? won(a.amount) + '원' : ''], ['내용', b.content]];
  if (a.projects?.name) r.unshift(['프로젝트', a.projects.name]);
  return r.filter((x): x is [string, string] => !!x[1]);
}
export type Box = { label: string; name: string; stamp: string | null; when: string; tag: string; off?: boolean };
/** 결재란: 담당(기안자) + 결재자들 */
export function boxes(a: Approval): Box[] {
  return [{ label: '담당', name: a.drafter_name, stamp: a.drafter_stamp, when: a.submitted_at ? dt(a.submitted_at) : '', tag: '' },
    ...a.approval_steps.map((s): Box => ({
      label: s.label, name: s.acted_name || s.user_name, stamp: s.stamp_path, when: s.acted_at ? dt(s.acted_at) : '', off: s.status === 'skipped',
      tag: s.status === 'rejected' ? '반려' : s.status === 'skipped' ? '전결로 생략' : s.kind === 'final' ? '전결' : s.kind === 'proxy' ? `대결 (${s.user_name})` : '',
    }))];
}

const esc = (v: any) => String(v ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' } as any)[c]);
/** A4 인쇄 (PDF 저장) */
export function printApproval(a: Approval, urls: Record<string, string>, company: string) {
  const w = window.open('', '_blank'); if (!w) return false;
  const bs = boxes(a); const items: any[] = a.doc_type === '지출결의서' ? a.body?.items || [] : [];
  const notes = a.approval_steps.filter((s) => s.comment);
  w.document.write(`<!doctype html><html lang="ko"><head><meta charset="utf-8"><title>${esc(a.doc_no || '')} ${esc(a.title)}</title><style>
    @page{size:A4;margin:16mm}body{font-family:'Noto Sans KR',sans-serif;margin:0;color:#111;font-size:13px}h1{font-size:26px;letter-spacing:.3em;margin:0}
    table{border-collapse:collapse}td,th{border:1px solid #555;padding:8px 10px;text-align:left;vertical-align:top;white-space:pre-line;overflow-wrap:anywhere}th{background:#f2f4f7;font-weight:600}
    .top{display:flex;justify-content:space-between;align-items:flex-start;gap:20px;margin-bottom:22px}.ap td,.ap th{text-align:center;width:82px;padding:4px}.ap .s{height:64px;vertical-align:middle}.ap img{max-width:56px;max-height:56px}.ap small{font-size:10px;display:block}
    .full{width:100%;margin-bottom:14px}.full th{width:110px}.r{text-align:right}</style></head><body>
    <div class="top"><div><h1>${esc(a.doc_type)}</h1><p>${esc(company)}<br>문서번호 ${esc(a.doc_no || '-')}</p></div>
    <table class="ap"><tr>${bs.map((b) => `<th>${esc(b.label)}</th>`).join('')}</tr><tr>${bs.map((b) => `<td class="s">${b.off ? '／' : b.stamp && urls[b.stamp] ? `<img src="${esc(urls[b.stamp])}" alt="${esc(b.name)}">` : b.when ? esc(b.name) : ''}${b.tag ? `<small>${esc(b.tag)}</small>` : ''}</td>`).join('')}</tr>
    <tr>${bs.map((b) => `<td><small>${esc(b.name)}</small><small>${esc(b.when) || '&nbsp;'}</small></td>`).join('')}</tr></table></div>
    <table class="full"><tr><th>기안자</th><td>${esc([a.drafter_dept, a.drafter_name, a.drafter_rank].filter(Boolean).join(' '))}</td><th>기안일</th><td>${esc((a.submitted_at || a.created_at).slice(0, 10))}</td></tr><tr><th>제목</th><td colspan="3"><b>${esc(a.title)}</b></td></tr>
    ${facts(a).map(([k, v]) => `<tr><th>${esc(k)}</th><td colspan="3">${esc(v)}</td></tr>`).join('')}</table>
    ${items.length ? `<table class="full"><tr><th style="width:auto">항목</th><th>금액(원)</th><th>비고</th></tr>${items.map((i) => `<tr><td>${esc(i.name)}</td><td class="r">${won(i.amount)}</td><td>${esc(i.note)}</td></tr>`).join('')}<tr><th>합계</th><td class="r"><b>${won(a.amount)}</b></td><td></td></tr></table>` : ''}
    ${a.files.length ? `<p>첨부: ${a.files.map((f) => esc(f.name)).join(', ')}</p>` : ''}${notes.length ? `<p>결재 의견<br>${notes.map((s) => `${esc(s.label)} ${esc(s.acted_name)}: ${esc(s.comment)}`).join('<br>')}</p>` : ''}
    <script>onload=()=>print()</script></body></html>`);
  w.document.close(); return true;
}
