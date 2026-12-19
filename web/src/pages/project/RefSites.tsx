// 참고 현장(요약 상자의 '보기'): 같은 발주처의 다른 현장을 버튼으로 보여 주고, 누르면 그 현장으로 넘어감
//   기준은 발주처 하나만. 볼 수 있는 프로젝트만 나옴 (권한은 DB가 지킴)
import { useNavigate } from 'react-router-dom';
import { sb, q } from '../../lib/supabase';
import { Project } from '../../lib/data';
import { useAuth } from '../../lib/auth';
import { won, period, STATUS } from '../../lib/format';
import { Pill } from '../../lib/ui';

const COLOR: Record<string, string> = { active: 'blue', done: 'green', planned: 'orange', hold: '' };

export const loadRefs = async (p: Project): Promise<any[]> => (p.client || '').trim()
  ? q<any[]>(sb.from('projects').select('id, name, company_id, company_name, start_date, end_date, prime_amount, status').eq('client', p.client!.trim()).neq('id', p.id).order('start_date', { ascending: false, nullsFirst: false }).limit(30))
  : [];

export default function RefSites({ p, rows: data, onGo }: { p: Project; rows: any[]; onGo: () => void }) {
  const nav = useNavigate();
  const { companies } = useAuth();
  const client = (p.client || '').trim();
  return (
    <>
      <span className="muted">발주처 '{client}'의 다른 현장</span>
      <div className="refsites">{data.map((r) => (
          <button key={r.id} className="refsite" onClick={() => { onGo(); nav(`/projects/${r.id}`); }}>
            <span className="row between" style={{ flexWrap: 'nowrap' }}>
              <b>{r.name}</b><Pill c={COLOR[r.status]}>{r.status === 'done' ? '완료' : STATUS[r.status] || r.status}</Pill>
            </span>
            <span className="muted">{period(r.start_date, r.end_date)}</span>
            <span className="row between" style={{ flexWrap: 'nowrap' }}>
              <span className="muted">{r.company_name || companies.find((c) => c.id === r.company_id)?.name}</span>
              <span className="num">{won(r.prime_amount)}원</span>
            </span>
          </button>))}</div>
    </>
  );
}
