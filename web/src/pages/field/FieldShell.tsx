import { LicenseBanner } from '../../lib/license';
import { logout } from '../../lib/push';
import { createContext, Fragment, MutableRefObject, ReactNode, useContext, useEffect, useRef, useState } from 'react';
import { Link, NavLink, useLocation, useNavigate, useSearchParams } from 'react-router-dom';
import { sb, q } from '../../lib/supabase';
import { useAuth } from '../../lib/auth';
import { Loading } from '../../lib/ui';
import { myProjects } from '../../lib/data';
import { today, WORK_TYPE } from '../../lib/format';
import { SitePicker, useInShell } from '../../components/SitePicker';

export type FCtx = { pid: string; projects: { id: string; name: string }[]; report: any; ensureReport: () => Promise<any>; reloadReport: () => Promise<void>; hold: MutableRefObject<string> };
const TABS = [['/field', '오늘'], ['/field/qty', '수량 입력'], ['/field/photo', '사진'], ['/field/material', '자재'], ['/field/meeting', '회의 기록'], ['/field/requests', '도면·기록']];
/** 왼쪽 메뉴에서 고른 공사 구분 (?type=…). 현장 앱 안에서 화면을 옮겨도 이어지게 창마다 기억. all = 전체 */
const TYPE_KEY = 'gm.fieldType';
export function useFieldType() {
  const [sp] = useSearchParams();
  const { pathname } = useLocation();
  const t = pathname.startsWith('/field') ? sp.get('type') : null;
  useEffect(() => { if (t) sessionStorage.setItem(TYPE_KEY, t); }, [t]);
  const v = t || sessionStorage.getItem(TYPE_KEY) || '';
  return WORK_TYPE[v] ? v : '';
}
export const F = createContext<FCtx>(null as any);
export const useField = () => useContext(F);

/** 고른 현장의 오늘 작업일보. 어느 현장 것인지 함께 기억 (현장을 바꾼 직후 섞이지 않게) */
export function useReport(pid: string) {
  const [rep, setRep] = useState<{ pid: string; row: any } | null>(null);
  const report = rep?.pid === pid ? rep.row : null;
  const now = useRef(pid); now.current = pid;
  const reloadReport = async () => {
    if (!pid) return;
    let row: any = null;
    try { row = await q(sb.from('daily_reports').select('*').eq('project_id', pid).eq('report_date', today()).maybeSingle()); } catch (e) { console.error(e); }
    if (now.current === pid) setRep({ pid, row });
  };
  useEffect(() => { reloadReport(); }, [pid]);
  const ensureReport = async () => {
    if (report) return report;
    const r = await q<any>(sb.from('daily_reports').upsert({ project_id: pid, report_date: today() }, { onConflict: 'project_id,report_date' }).select().single());
    if (now.current === pid) setRep({ pid, row: r }); return r;
  };
  return { report, ready: rep?.pid === pid, ensureReport, reloadReport };
}

export function FieldShell({ title, children, back }: { title?: string; children: ReactNode; back?: string }) {
  const { profile, canEdit } = useAuth();
  const nav = useNavigate();
  const [projects, setProjects] = useState<{ id: string; name: string }[] | null>(null);
  const [pid, setPid] = useState(localStorage.getItem('gm.fieldProject') || '');
  const { report, ready, ensureReport, reloadReport } = useReport(pid);
  const hold = useRef('');                                                      // 올리지 않은 것이 있으면 안내 문구
  const inShell = useInShell();
  const [unread, setUnread] = useState(0);

  const type = useFieldType();
  useEffect(() => { let live = true; setProjects(null); myProjects().then((all) => { if (!live) return; const ps = type ? all.filter((p) => p.work_type === type) : all; setProjects(ps); if (!ps.some((p) => p.id === pid) && ps[0]) choose(ps[0].id); }); return () => { live = false; }; }, [type]);
  // 알림에서 들어오면 (?p=…) 그 현장을 바로 엶
  const [sp] = useSearchParams();
  const want = sp.get('p');
  useEffect(() => { if (want && projects?.some((p) => p.id === want)) choose(want); }, [want, projects]);
  const choose = (id: string) => { setPid(id); localStorage.setItem('gm.fieldProject', id); };
  const ok = () => !hold.current || confirm(hold.current);
  const pick = (id: string) => { if (id && ok()) { hold.current = ''; choose(id); } };
  useEffect(() => {
    if (!profile) return;
    const load = () => sb.from('notifications').select('id', { count: 'exact', head: true }).eq('user_id', profile.id).is('read_at', null).then(({ count }) => setUnread(count || 0));
    load(); const ch = sb.channel('fnt').on('postgres_changes', { event: '*', schema: 'gm', table: 'notifications', filter: `user_id=eq.${profile.id}` }, load).subscribe();
    return () => { sb.removeChannel(ch); };
  }, [profile]);
  const body = projects && !projects.length
    ? type ? <div className="empty">진행 중인 {WORK_TYPE[type]} 현장이 없습니다. <Link to="/field?type=all">전체 현장 보기</Link></div> : <div className="empty">{canEdit ? '진행 중인 현장이 없습니다.' : '배정된 현장이 없습니다. 본사에 현장 배정을 요청하세요.'}</div>
    : projects?.some((p) => p.id === pid) && ready ? <Fragment key={pid}>{children}</Fragment> : <Loading />;
  const value = { pid, projects: projects || [], report, ensureReport, reloadReport, hold };

  if (inShell) return (
    <F.Provider value={value}>
      <h1>현장앱{type && <span className="muted"> · {WORK_TYPE[type]}</span>}</h1>
      <SitePicker type={type} onType={(t) => { if (ok()) { hold.current = ''; nav({ search: '?type=' + (t || 'all') }, { replace: true }); } }} pid={pid} onPick={pick} sites={projects || []} />
      <nav className="tabs scroll" aria-label="현장앱 메뉴">{TABS.map(([to, l]) => <NavLink key={to} to={to} end className={({ isActive }) => 'site' + (isActive ? ' on' : '')}>{l}</NavLink>)}</nav>
      <div className="fin">{body}</div>
    </F.Provider>
  );
  return (
    <F.Provider value={value}>
      <div className="fapp">
        <header className="fhead">
          {back ? <Link to={back} className="ib" aria-label="뒤로">‹</Link> : canEdit ? <Link to="/" className="ib" aria-label="본사 화면으로">⌂</Link> : null}
          {title ? <h1>{title}</h1> : (
            <div style={{ flex: 1, minWidth: 0, display: 'flex', flexDirection: 'column' }}>
              <label htmlFor="fp" style={{ fontSize: 12, color: '#CDE8E3' }}>현장{type && ' · ' + WORK_TYPE[type]}</label>
              <select id="fp" value={pid} onChange={(e) => pick(e.target.value)}>{(projects || []).map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}</select>
            </div>)}
          <button className="ib" aria-label={`알림 ${unread}건`} onClick={() => nav('/field/requests')}>🔔{unread > 0 && <span className="dot" />}</button>
          {!canEdit && <button className="ib" aria-label="로그아웃" onClick={() => logout()} style={{ fontSize: 12 }}>나가기</button>}
        </header>
        <LicenseBanner />
        <div className="fbody">
          {body}
        </div>
        <nav className="ftabs" aria-label="현장 앱 메뉴">
          {TABS.filter(([to]) => to !== '/field/meeting').map(([to, l]) =>
            <NavLink key={to} to={to} end className={({ isActive }) => (isActive ? 'on' : '')}>{l}</NavLink>)}
        </nav>
      </div>
    </F.Provider>
  );
}
