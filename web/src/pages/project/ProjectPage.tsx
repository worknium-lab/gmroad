import { lazy, Suspense, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { getProject } from '../../lib/data';
import { useAuth } from '../../lib/auth';
import { pct, period, won, workType } from '../../lib/format';
import { useLoad, Loading, ErrorBox, Bar } from '../../lib/ui';
import ProjectForm from '../../components/ProjectForm';
import Overview from './Overview';
import ProjectFacts from './ProjectFacts';
import Records from './Records';
import Docs from './Docs';
import SiteDocs from './SiteDocs';
import Structure from './Structure';
import Site from './Site';
import Progress from './Progress';
import Materials from './Materials';
import BoqBar from './BoqBar';
import Story from './meeting/Story';
import Labor from './Labor';

const BoqBook = lazy(() => import('./BoqBook'));      // 내역서 계산 · 자료가 커서 열 때만 받음

/** 첫 화면(3열)에서 들어가는 화면들. 주소의 이름은 다른 화면 · 알림이 쓰므로 바꾸지 말 것 */
const TITLE: Record<string, string> = { records: '프로젝트 기록', docs: '설계 · 계약서류', structure: '공사 구성', boq: '내역서', construction: '공사서류', site: '현장 현황', progress: '공정률', materials: '자재', labor: '노무비', meeting: '회의록 · 스토리' };

export default function ProjectPage() { const { id = '' } = useParams(); return <Page key={id} id={id} />; }
function Page({ id }: { id: string }) {
  const { tab = '' } = useParams();
  const { canEdit, companies } = useAuth();
  const [edit, setEdit] = useState(false);
  const { data: p, error, reload } = useLoad(() => getProject(id), [id]);
  if (error) return <ErrorBox msg={error} />;
  if (!p) return <Loading />;
  // 하도급(특허)은 서류가 다름: 하도급 서류 6종, 공사서류 단계 없음
  const isSub = p.work_type === 'subcontract';
  const at = isSub && tab === 'construction' ? 'docs' : TITLE[tab] ? tab : 'overview';
  const subSum = p.project_subcontracts.reduce((s, x) => s + Number(x.amount || 0), 0);

  return (
    <>
      {at !== 'construction' && <section className={'card pj-head' + (at === 'boq' ? ' low' : '')}>
        <div className="pj-top">
          <div className="pj-title">
            <nav className="crumb" aria-label="위치"><Link to="/projects">프로젝트</Link> › {p.company_name || companies.find((c) => c.id === p.company_id)?.name} › <Link to={p.work_type ? `/projects?type=${p.work_type}` : '/projects'} className="wt">{workType(p.work_type)}</Link></nav>
            <h1>{p.name}</h1>
            <span className="sub">{[p.client || '발주처 미입력', period(p.start_date, p.end_date), p.patent_method].filter(Boolean).join(' · ')}</span>
          </div>
          <dl className="pj-nums">
            <div><dt>도급금액</dt><dd className="num">{won(p.prime_amount)}</dd></div>
            <div><dt>하도급액 ({p.project_subcontracts.length}곳)</dt><dd className="num">{won(subSum)}</dd></div>
            <div className="pg"><dt>공정률</dt><dd className="num">{pct(p.summary?.progress_pct)}</dd><Bar v={Number(p.summary?.progress_pct || 0)} /></div>
          </dl>
          <div className="pj-acts">
            <Link className="btn sm" to={`/space/cloud?at=project/${(p.start_date || (p as any).created_at).slice(0, 4)}/${id}`}>클라우드</Link>
            {canEdit && <button className="btn sm" onClick={() => setEdit(true)}>정보 수정</button>}
          </div>
        </div>
        {at !== 'boq' && <ProjectFacts p={p} />}
        {(at === 'overview' || at === 'boq') && <BoqBar pid={id} name={p.name} at={at} />}
      </section>}

      {at === 'overview' && <Overview p={p} />}
      {at !== 'overview' && at !== 'construction' && at !== 'boq' && <div className="pj-back"><Link className="btn sm" to={`/projects/${id}`}>‹ 개요로</Link>{at !== 'records' && <h2>{isSub && at === 'docs' ? '하도급 서류' : TITLE[at]}</h2>}</div>}
      {at === 'records' && <Records pid={id} mode="full" />}
      {at === 'docs' && <Docs key={isSub ? 'sub' : 'design'} pid={id} mode={isSub ? 'sub' : 'design'} />}
      {at === 'construction' && <SiteDocs p={p} />}
      {at === 'structure' && <Structure pid={id} />}
      {at === 'site' && <Site pid={id} />}
      {at === 'progress' && <Progress pid={id} onChange={reload} />}
      {at === 'materials' && <Materials pid={id} />}
      {at === 'boq' && <Suspense fallback={<Loading />}><BoqBook pid={id} p={p} /></Suspense>}
      {at === 'meeting' && <Story pid={id} />}
      {at === 'labor' && <Labor pid={id} p={p} />}

      {edit && <ProjectForm project={p} onClose={() => setEdit(false)} onSaved={() => { setEdit(false); reload(); window.dispatchEvent(new Event('gm-projects')); }} />}
    </>
  );
}
