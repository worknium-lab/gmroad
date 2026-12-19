import { useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { getProject } from '../../lib/data';
import { useAuth } from '../../lib/auth';
import { pct, period, won } from '../../lib/format';
import { useLoad, Loading, ErrorBox, Bar } from '../../lib/ui';
import ProjectForm from '../../components/ProjectForm';
import Overview from './Overview';
import Docs from './Docs';
import SiteDocs from './SiteDocs';
import Structure from './Structure';
import Site from './Site';
import Progress from './Progress';
import Materials from './Materials';
import Boq from './Boq';
import Story from './meeting/Story';
import Labor from './Labor';
import ProjectAlerts from './meeting/ProjectAlerts';

const TABS: [string, string, boolean][] = [
  ['overview', '① 개요', false], ['docs', '② 설계·계약서류', false], ['structure', '③ 공사 구성', false], ['boq', '④ 내역서', false], ['construction', '⑤ 공사서류', false],
  ['site', '⑥ 현장 현황', true], ['progress', '⑦ 공정률', true], ['materials', '⑧ 자재', true], ['labor', '⑨ 노무비', true], ['meeting', '⑩ 회의록 · 스토리', true],
];
const NEXT: Record<string, string> = {};

export default function ProjectPage() {
  const { id = '', tab = 'overview' } = useParams();
  const { canEdit, companies } = useAuth();
  const [edit, setEdit] = useState(false);
  const { data: p, loading, error, reload } = useLoad(() => getProject(id), [id]);
  if (loading) return <Loading />;
  if (error || !p) return <ErrorBox msg={error || '프로젝트를 찾을 수 없습니다'} />;
  // 하도급(특허)은 문서 탭이 다름: ② 하도급 서류 6종, ⑤ 공사서류 없음. 현장 탭은 공사 구분과 관계없이 같음
  const isSub = p.work_type === 'subcontract';
  const docTabs = TABS.slice(0, 5).filter(([k]) => !isSub || k !== 'construction').map(([k, l]) => [k, isSub && k === 'docs' ? '② 하도급 서류' : l]);
  const subSum = p.project_subcontracts.reduce((s, x) => s + Number(x.amount || 0), 0);

  return (
    <>
      <nav className="crumb" aria-label="위치"><Link to="/projects">프로젝트</Link> › {p.name}</nav>
      <section className="card" style={{ flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: '16px 32px' }}>
        <div style={{ flex: '1 1 320px', display: 'flex', flexDirection: 'column', gap: 4 }}>
          <span className="muted">{companies.find((c) => c.id === p.company_id)?.name}</span>
          <h1 style={{ fontSize: 22 }}>{p.name}</h1>
          <span className="sub" style={{ fontSize: 13 }}>{p.client || '발주처 미입력'} · {period(p.start_date, p.end_date)}{p.patent_method ? ' · ' + p.patent_method : ''}</span>
        </div>
        <div className="row" style={{ gap: 28 }}>
          <div><div className="muted">도급금액</div><b className="num" style={{ fontSize: 17 }}>{won(p.prime_amount)}</b></div>
          <div><div className="muted">하도급액 ({p.project_subcontracts.length}곳)</div><b className="num" style={{ fontSize: 17 }}>{won(subSum)}</b></div>
          <div style={{ minWidth: 130 }}><div className="muted">공정률</div><b style={{ fontSize: 17 }}>{pct(p.summary?.progress_pct)}</b><Bar v={Number(p.summary?.progress_pct || 0)} /></div>
          <Link className="btn sm" to={`/space/cloud?at=project/${(p.start_date || (p as any).created_at).slice(0, 4)}/${id}`}>클라우드</Link>
          {canEdit && <button className="btn sm" onClick={() => setEdit(true)}>정보 수정</button>}
        </div>
      </section>
      <ProjectAlerts key={id} pid={id} />
      <div role="tablist" aria-label="프로젝트 탭" className="tabs scroll">
        <span className="lbl">문서</span>
        {docTabs.map(([k, l]) => <Link key={k} role="tab" aria-selected={tab === k} to={`/projects/${id}/${k}`} className={tab === k ? 'on' : ''}>{l}</Link>)}
      </div>
      <div role="tablist" aria-label="현장 탭" className="tabs scroll" style={{ marginTop: -8 }}>
        <span className="lbl" style={{ color: 'var(--teal)' }}>현장</span>
        {TABS.slice(5).map(([k, l]) => <Link key={k} role="tab" aria-selected={tab === k} to={`/projects/${id}/${k}`} className={'site' + (tab === k ? ' on' : '')}>{l}</Link>)}
      </div>

      {tab === 'overview' && <Overview p={p} />}
      {(tab === 'docs' || (isSub && tab === 'construction')) && <Docs key={isSub ? 'sub' : 'design'} pid={id} mode={isSub ? 'sub' : 'design'} />}
      {!isSub && tab === 'construction' && <SiteDocs key={id} pid={id} />}
      {tab === 'structure' && <Structure pid={id} />}
      {tab === 'site' && <Site pid={id} />}
      {tab === 'progress' && <Progress pid={id} onChange={reload} />}
      {tab === 'materials' && <Materials pid={id} />}
      {tab === 'boq' && <Boq pid={id} p={p} />}
      {tab === 'meeting' && <Story pid={id} />}
      {tab === 'labor' && <Labor pid={id} p={p} />}
      {NEXT[tab] && <div className="empty"><b>{NEXT[tab]}</b><br />다음 단계에서 만듭니다. 화면 설계는 디자인 캔버스에 있습니다.</div>}

      {edit && <ProjectForm project={p} onClose={() => setEdit(false)} onSaved={() => { setEdit(false); reload(); }} />}
    </>
  );
}
