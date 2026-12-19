import { useEffect, useState } from 'react';
import { sb, q } from '../lib/supabase';
import { useAuth } from '../lib/auth';
import { Project, Sub } from '../lib/data';
import { Combo, Modal, useToast } from '../lib/ui';
import { STATUS, WORK_TYPE } from '../lib/format';

// 지엠로드 홈페이지의 공법 · 특허 (docs/01_회사정보.md). 목록에 없는 공법은 직접 입력
const METHODS = ['콘크리트 단면 보수보강공법', 'RV SYSTEM 표면보호공법 (강교도장)', 'PRO KOTE 도막방수공법', '도로의 구조물 보수공법 (특허 10-1646933)'];

const tidy = (s: string) => s.trim().replace(/\s+/g, ' ');
const num = (s: string) => Math.trunc(Number(String(s).replace(/[^\d-]/g, '')) || 0);

export default function ProjectForm({ project, workType, onClose, onSaved }: { project?: Project; workType?: string; onClose: () => void; onSaved: (id: string) => void }) {
  const { companies, profile, company, isSys } = useAuth();
  const toast = useToast();
  const [f, setF] = useState({
    company_id: project?.company_id || (company !== 'all' ? company : profile?.company_id) || companies[0]?.id || '',
    name: project?.name || '', client: project?.client || '', prime_contractor: project?.prime_contractor || '',
    prime_amount: project?.prime_amount ?? 0, start_date: project?.start_date || '', end_date: project?.end_date || '',
    patent_method: project?.patent_method || '', work_type: project?.work_type || workType || '', status: project?.status || 'active', memo: project?.memo || '',
  });
  const [subs, setSubs] = useState<Sub[]>(project?.project_subcontracts?.length ? project.project_subcontracts : [{ name: '', amount: 0, is_patent: false }]);
  const [busy, setBusy] = useState(false);
  const set = (k: string, v: any) => setF((x) => ({ ...x, [k]: v }));
  // 회사 이름(보이는 이름)과 company_id(볼 수 있는 사람을 가르는 값)는 따로: 등록된 회사 이름이면 company_id 로, 아니면 company_name 으로 저장
  const [co, setCo] = useState(project?.company_name || companies.find((c) => c.id === f.company_id)?.name || '');
  // 이미 쓴 이름에서 고르게 (이름이 조금씩 달라지면 참고 현장이 안 묶임). 새 이름은 그대로 입력
  const [used, setUsed] = useState({ co: [] as string[], client: [] as string[], prime: [] as string[], sub: [] as string[], method: [] as string[] });
  useEffect(() => {
    const uniq = (l: any[]) => [...new Set(l.map((x) => tidy(String(x || ''))).filter(Boolean))].sort((a, b) => a.localeCompare(b, 'ko'));
    Promise.all([q<any[]>(sb.from('projects').select('company_name, client, prime_contractor, patent_method')), q<any[]>(sb.from('project_subcontracts').select('name'))]).then(([p, s]) => {
      const prime = p.map((r) => r.prime_contractor), sub = s.map((r) => r.name), own = companies.map((c) => c.name), co = p.map((r) => r.company_name);
      setUsed({ co: uniq([...own, ...co]), client: uniq(p.map((r) => r.client)), prime: uniq([...own, ...co, ...prime]), sub: uniq([...own, ...co, ...prime, ...sub]), method: uniq([...METHODS, ...p.map((r) => r.patent_method)]) });
    }).catch(() => {});
  }, []);

  const save = async () => {
    if (!tidy(co)) return toast('회사를 넣어 주세요');
    if (!f.name.trim()) return toast('공사명을 넣어 주세요');
    if (!project && !f.work_type) return toast('공사 구분을 골라 주세요');
    setBusy(true);
    try {
      const hit = companies.find((c) => c.name === tidy(co)), move = hit && (isSys || (!project && hit.id === profile?.company_id));
      const company_id = move ? hit.id : f.company_id;
      const row = { ...f, company_id, company_name: hit?.id === company_id ? null : tidy(co), work_type: f.work_type || null, client: tidy(f.client) || null, prime_contractor: tidy(f.prime_contractor) || null, patent_method: tidy(f.patent_method) || null, start_date: f.start_date || null, end_date: f.end_date || null, prime_amount: num(String(f.prime_amount)) };
      let id = project?.id;
      if (id) await q(sb.from('projects').update(row).eq('id', id));
      else id = (await q<any>(sb.from('projects').insert({ ...row, created_by: profile!.id }).select('id').single())).id;
      await q(sb.from('project_subcontracts').delete().eq('project_id', id!));
      const clean = subs.filter((s) => s.name.trim()).map((s, i) => ({ project_id: id, name: tidy(s.name), amount: num(String(s.amount)), is_patent: s.is_patent, sort: i }));
      if (clean.length) await q(sb.from('project_subcontracts').insert(clean));
      if (!project) await sb.from('project_members').insert({ project_id: id, user_id: profile!.id, can_boq: true, can_labor: true });
      toast('저장했습니다'); onSaved(id!);
    } catch (e: any) { toast('저장 실패: ' + e.message); }
    setBusy(false);
  };

  return (
    <Modal title={project ? '프로젝트 수정' : '프로젝트 등록'} onClose={onClose}
      foot={<><button className="btn" onClick={onClose}>취소</button><button className="btn pri" disabled={busy} onClick={save}>저장</button></>}>
      <div className="form-grid">
        <div className="field"><label htmlFor="pf-co">회사</label>
          <Combo id="pf-co" value={co} onChange={setCo} options={used.co} /></div>
        <div className="field"><label htmlFor="pf-st">상태</label>
          <select id="pf-st" className="input" value={f.status} onChange={(e) => set('status', e.target.value)}>{Object.entries(STATUS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select></div>
        <div className="field full"><label htmlFor="pf-wt">공사 구분</label>
          <select id="pf-wt" className="input" value={f.work_type} onChange={(e) => set('work_type', e.target.value)}><option value="">{project ? '미분류' : '고르세요'}</option>{Object.entries(WORK_TYPE).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select></div>
        <div className="field full"><label htmlFor="pf-name">공사명</label><input id="pf-name" className="input" value={f.name} onChange={(e) => set('name', e.target.value)} /></div>
        <div className="field"><label htmlFor="pf-cl">발주처</label><Combo id="pf-cl" value={f.client} onChange={(v) => set('client', v)} options={used.client} /></div>
        <div className="field"><label htmlFor="pf-pm">특허반영공법</label><Combo id="pf-pm" value={f.patent_method} onChange={(v) => set('patent_method', v)} options={used.method} /></div>
        <div className="field"><label htmlFor="pf-pc">도급사</label><Combo id="pf-pc" value={f.prime_contractor} onChange={(v) => set('prime_contractor', v)} options={used.prime} /></div>
        <div className="field"><label htmlFor="pf-pa">도급금액 (원)</label><input id="pf-pa" className="input num" inputMode="numeric" value={Number(f.prime_amount).toLocaleString('ko-KR')} onChange={(e) => set('prime_amount', num(e.target.value))} /></div>
        <div className="field"><label htmlFor="pf-sd">착공일</label><input id="pf-sd" type="date" className="input" value={f.start_date} onChange={(e) => set('start_date', e.target.value)} /></div>
        <div className="field"><label htmlFor="pf-ed">준공일</label><input id="pf-ed" type="date" className="input" value={f.end_date} onChange={(e) => set('end_date', e.target.value)} /></div>
      </div>
      <div className="card" style={{ padding: 14, background: 'var(--bg)' }}>
        <div className="card-h"><h3>하도급사 (특허사) · 하도급액</h3><button className="btn sm" onClick={() => setSubs([...subs, { name: '', amount: 0, is_patent: false }])}>+ 추가</button></div>
        {subs.map((s, i) => (
          <div key={i} className="row" style={{ flexWrap: 'nowrap' }}>
            <Combo label="하도급사" placeholder="회사명" value={s.name} onChange={(v) => setSubs(subs.map((x, j) => (j === i ? { ...x, name: v } : x)))} options={used.sub} />
            <input aria-label="하도급액" className="input num" style={{ maxWidth: 180, textAlign: 'right' }} inputMode="numeric" value={Number(s.amount).toLocaleString('ko-KR')} onChange={(e) => setSubs(subs.map((x, j) => (j === i ? { ...x, amount: num(e.target.value) } : x)))} />
            <label className="check" style={{ whiteSpace: 'nowrap' }}><input type="checkbox" checked={s.is_patent} onChange={(e) => setSubs(subs.map((x, j) => (j === i ? { ...x, is_patent: e.target.checked } : x)))} />특허사</label>
            <button className="btn sm" aria-label="삭제" onClick={() => setSubs(subs.filter((_, j) => j !== i))}>✕</button>
          </div>))}
      </div>
      <div className="field"><label htmlFor="pf-memo">메모</label><textarea id="pf-memo" className="input" rows={2} value={f.memo} onChange={(e) => set('memo', e.target.value)} /></div>
    </Modal>
  );
}
