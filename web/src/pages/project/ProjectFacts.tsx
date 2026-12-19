// 맨 위 요약 상자의 한 줄: 기본정보 · 참여자 권한 · 납품 제품 · 참고 현장. 자세한 것은 '보기'를 눌러 창으로
import { useState } from 'react';
import { ProjectDeliveries } from '../products/Products';
import RefSites, { loadRefs } from './RefSites';
import { sb, q } from '../../lib/supabase';
import { Project } from '../../lib/data';
import { useAuth } from '../../lib/auth';
import { won, ROLE, workType } from '../../lib/format';
import { useLoad, Pill, useToast, Modal } from '../../lib/ui';

const PERM = [['can_boq', '내역서', '내역서 · 금액'], ['can_labor', '노무비', '노무비'], ['can_field', '현장', '현장 입력']];

export default function ProjectFacts({ p }: { p: Project }) {
  const { canEdit } = useAuth();
  const toast = useToast();
  const [open, setOpen] = useState<'' | 'info' | 'mem' | 'del' | 'ref'>('');
  const [add, setAdd] = useState(false);
  const { data, reload } = useLoad(async () => {
    const [members, people, dels, refs] = await Promise.all([
      q<any[]>(sb.from('project_members').select('*, profiles(id, name, username, role)').eq('project_id', p.id)),
      q<any[]>(sb.from('profiles').select('id, name, username, role').eq('active', true).order('name')),
      q<any[]>(sb.from('deliveries').select('amount').eq('project_id', p.id)),
      loadRefs(p),
    ]);
    return { members, people, dels, refs };
  }, [p.id, p.client]);
  const act = async (f: PromiseLike<any>) => { try { await q(f as any); await reload(); } catch (e: any) { toast(e.message); } };
  const who = (m: any) => m.profiles?.name || m.profiles?.username;
  const ms = data?.members || [], subs = p.project_subcontracts;
  const item = (k: typeof open, l: string, v: string, b: string) => <div><span>{l}</span><b>{v}</b><button className="link" aria-label={`${l} ${b}`} onClick={() => setOpen(k)}>{b}</button></div>;
  return (
    <div className="pj-facts">
      {item('info', '기본정보', `도급 ${p.prime_contractor || '-'} · 하도급 ${subs.length}곳`, '보기')}
      {data && item('mem', '참여자', ms.length ? who(ms[0]) + (ms.length > 1 ? ` 외 ${ms.length - 1}명` : '') : '없음', '권한')}
      {!!data?.dels.length && item('del', '납품 제품', `${data.dels.length}건 · ${won(data.dels.reduce((s, x) => s + Number(x.amount), 0))}원`, '보기')}
      {!!data?.refs.length && item('ref', '참고 현장', `${data.refs.length}곳`, '보기')}

      {open === 'info' && <Modal title="기본정보" onClose={() => setOpen('')}>
        <dl className="pj-info">
          <dt>공사 구분</dt><dd>{workType(p.work_type)}</dd>
          <dt>도급사</dt><dd>{p.prime_contractor || '-'}</dd>
          <dt>하도급사<br />(특허사)</dt><dd>{subs.length ? subs.map((s) => <div key={s.id}>{s.name} {s.is_patent && <Pill c="blue">특허</Pill>}<div className="num muted">{won(s.amount)}원</div></div>) : '-'}</dd>
          <dt>특허반영공법</dt><dd>{p.patent_method || '-'}</dd>
          {p.memo && <><dt>메모</dt><dd style={{ whiteSpace: 'pre-line' }}>{p.memo}</dd></>}
        </dl>
      </Modal>}
      {open === 'mem' && !add && <Modal title="참여자 · 권한" onClose={() => setOpen('')} foot={canEdit && <button className="btn" onClick={() => setAdd(true)}>+ 참여자</button>}>
        <table className="tbl pj-mem">
          <thead><tr><th>이름</th>{PERM.map(([k, l, t]) => <th key={k} className="c" title={t}>{l}</th>)}{canEdit && <th />}</tr></thead>
          <tbody>{ms.map((m) => (
            <tr key={m.user_id}><td>{who(m)}<div className="muted">{ROLE[m.profiles?.role]}</div></td>
              {PERM.map(([k, , t]) => <td key={k} className="c"><input type="checkbox" aria-label={`${who(m)} ${t}`} checked={m[k]} disabled={!canEdit} onChange={() => act(sb.from('project_members').update({ [k]: !m[k] }).eq('project_id', p.id).eq('user_id', m.user_id))} /></td>)}
              {canEdit && <td className="r"><button className="link" onClick={() => confirm(`${who(m)} 님을 이 프로젝트에서 뺄까요?`) && act(sb.from('project_members').delete().eq('project_id', p.id).eq('user_id', m.user_id))}>빼기</button></td>}</tr>))}</tbody>
        </table>
        <span className="muted">현장 담당자는 여기 배정된 현장만 현장앱에서 볼 수 있습니다.</span>
      </Modal>}
      {add && <Modal title="참여자 추가" onClose={() => setAdd(false)}>
        {data?.people.filter((x) => !ms.some((m) => m.user_id === x.id)).map((x) => (
          <button key={x.id} className="btn" style={{ justifyContent: 'space-between' }} onClick={() => act(sb.from('project_members').insert({ project_id: p.id, user_id: x.id })).then(() => setAdd(false))}><span>{x.name || x.username} ({x.username})</span><span className="muted">{ROLE[x.role]}</span></button>))}
      </Modal>}
      {open === 'del' && <Modal title="납품 제품" wide onClose={() => setOpen('')}><ProjectDeliveries pid={p.id} /></Modal>}
      {open === 'ref' && <Modal title="참고 현장" wide onClose={() => setOpen('')}><RefSites p={p} rows={data!.refs} onGo={() => setOpen('')} /></Modal>}
    </div>
  );
}
