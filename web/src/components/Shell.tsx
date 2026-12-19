import { LicenseBanner } from '../lib/license';
import { logout } from '../lib/push';
import { ReactNode, useEffect, useRef, useState } from 'react';
import { Link, NavLink, useLocation, useNavigate } from 'react-router-dom';
import { useAuth } from '../lib/auth';
import { sb } from '../lib/supabase';
import { inbox } from '../lib/approval';
import { ROLE } from '../lib/format';
import { InShell } from './SitePicker';

/** 왼쪽 메뉴 한 줄. children 이 있으면 접고 펼 수 있음 */
type Item = { key: string; label: string; to: string; on?: boolean; note?: string; count?: number; move?: boolean; dim?: boolean; shut?: boolean; children?: Item[] };
type Group = { key: string; head?: string; tag?: string; items: Item[] };
/** 메뉴 아이콘 (Item.key 마다 24x24 선 그림) */
const ICON: Record<string, string> = {
  board: 'M4 5h16v11H9l-5 4z',
  approval: 'M6 3h9l4 4v14H6zM9 13l2 2 4-4',
  worklog: 'M5 4h14v16H5zM8 9h8M8 13h8M8 17h4',
  library: 'M3 6h7l2 2h9v11H3z',
  calendar: 'M4 6h16v14H4zM4 10h16M8 3v4M16 3v4',
  directory: 'M12 12a4 4 0 1 0 0-8 4 4 0 0 0 0 8zM4 21c0-4 4-6 8-6s8 2 8 6',
  partners: 'M4 20V8l8-4 8 4v12zM9 20v-6h6v6',
  vehicles: 'M3 16v-4l3-6h12l3 6v4zM7 19v-3M17 19v-3M3 12h18',
  projects: 'M4 6h16M4 12h16M4 18h10',
  field: 'M7 3h10v18H7zM11 18h2',
  photos: 'M4 7h4l2-3h4l2 3h4v12H4zM12 16a3 3 0 1 0 0-6 3 3 0 0 0 0 6z',
  'c-library': 'M3 6h7l2 2h9v11H3z',
  'c-project': 'M3 6h7l2 2h9v11H3z',
  'c-finance': 'M3 6h7l2 2h9v11H3z',
  gov: 'M12 3l8 4.5v9L12 21l-8-4.5v-9zM4 7.5l8 4.5 8-4.5M12 12v9',
  private: 'M4 8h16v12H4zM4 8l3-4h10l3 4M10 12h4',
  me: 'M4 5h16v14H4zM8 10h3M8 14h8',
  users: 'M12 3l8 3v6c0 5-4 8-8 9-4-1-8-4-8-9V6z',
  ai: 'M12 4v4M12 16v4M4 12h4M16 12h4M7 7l2 2M15 15l2 2M17 7l-2 2M9 15l-2 2',
  license: 'M4 7h16v10H4zM8 12h5',
  assign: 'M14 10a4 4 0 1 0-4 4l1-1h2v-2h2zM13 13l7 7M17 17l2-2',
};
const Svg = ({ d, size = 18 }: { d: string; size?: number }) => <svg className="ni" aria-hidden="true" width={size} height={size} viewBox="0 0 24 24"><path d={d} /></svg>;
/** 묶음 제목 오른쪽의 로고 조각 무늬 (색은 styles.css 의 --f1 ~ --f3) */
const Facet = () => <svg className="facet" aria-hidden="true" width="72" height="44" viewBox="0 0 72 44" preserveAspectRatio="none"><path d="M18 44L44 0H72V10Z" /><path d="M18 44L72 10V44Z" /><path d="M46 44L72 24V44Z" /></svg>;
const CLOSED = 'gm.menuClosed';
const readClosed = (): string[] => { try { return JSON.parse(localStorage.getItem(CLOSED) || '[]'); } catch { return []; } };

/** 관급자재 메뉴에 제품 이름을 하나씩 보여 주기 위한 목록 (제품 화면에서 바꾸면 이동할 때 다시 읽음) */
function useGovProducts() {
  const { company, profile } = useAuth();
  const { pathname } = useLocation();
  const inProducts = pathname.startsWith('/products') ? pathname : '';
  const [list, setList] = useState<{ id: string; name: string }[]>([]);
  useEffect(() => {
    if (!profile) return;
    let live = true;
    let qy = sb.from('products').select('id, name').eq('kind', '관급').eq('active', true).order('name');
    if (company !== 'all') qy = qy.eq('company_id', company);
    qy.then(({ data }) => { if (live && data) setList(data as any); });
    return () => { live = false; };
  }, [profile?.id, company, inProducts]);
  return list;
}

/** 프로젝트 리스트 아래에 공사명을 모두 보여 주기 위한 목록 (프로젝트를 고치거나 옮겨 다닐 때 다시 읽음) */
function useProjects() {
  const { company, profile } = useAuth();
  const { pathname } = useLocation();
  const inProjects = pathname.startsWith('/projects') ? pathname.split('/')[2] || '-' : '';
  const [list, setList] = useState<{ id: string; name: string; status: string }[]>([]);
  useEffect(() => {
    if (!profile) return;
    let live = true;
    const load = () => {
      let qy = sb.from('projects').select('id, name, status').order('start_date', { ascending: false, nullsFirst: false }).order('name');
      if (company !== 'all') qy = qy.eq('company_id', company);
      qy.then(({ data }) => { if (live && data) setList([...data.filter((p: any) => p.status !== 'done'), ...data.filter((p: any) => p.status === 'done')] as any); });
    };
    load(); window.addEventListener('gm-projects', load);
    return () => { live = false; window.removeEventListener('gm-projects', load); };
  }, [profile?.id, company, inProjects]);
  return list;
}

/** 칸보다 긴 이름은 좌우로 천천히 움직여 끝까지 보여 줌 */
function Moving({ text }: { text: string }) {
  const ref = useRef<HTMLSpanElement>(null);
  const [gap, setGap] = useState(0);
  useEffect(() => {
    const el = ref.current; if (!el) return;
    const fit = () => setGap(Math.max(0, (el.firstElementChild as HTMLElement).offsetWidth - el.clientWidth));
    fit(); const ro = new ResizeObserver(fit); ro.observe(el); document.fonts?.ready.then(fit);
    return () => ro.disconnect();
  }, [text]);
  return <span ref={ref} className={'t mv' + (gap ? ' go' : '')} title={text} style={gap ? { '--mv': `-${gap}px`, '--mt': `${4 + gap / 20}s` } as any : undefined}><i>{text}</i></span>;
}
const MANY = 10;                                                                // 공사가 이보다 많으면 끝난 공사는 한 줄로 접음

export function Shell({ children }: { children: ReactNode }) {
  const { profile, companies, company, setCompany, isAdmin, isSys } = useAuth();
  const loc = useLocation();
  const nav = useNavigate();
  const [unread, setUnread] = useState(0);
  const [todo, setTodo] = useState(0);              // 내가 결재할 문서 수
  const [open, setOpen] = useState(false);          // 폰: 전체 메뉴 펼침
  const [closed, setClosed] = useState<string[]>(readClosed);
  const gov = useGovProducts();
  const projects = useProjects();
  const [fin, setFin] = useState(false);            // 회계 · 세무: 관리팀 · 대표이사만
  useEffect(() => { if (profile?.company_id) sb.rpc('can_finance', { c: profile.company_id }).then(({ data }) => setFin(!!data)); }, [profile?.id, profile?.company_id]);

  useEffect(() => {
    if (!profile) return;
    const load = () => sb.from('notifications').select('id', { count: 'exact', head: true }).eq('user_id', profile.id).is('read_at', null).then(({ count }) => setUnread(count || 0));
    load();
    const ch = sb.channel('nt-' + profile.id).on('postgres_changes', { event: '*', schema: 'gm', table: 'notifications', filter: `user_id=eq.${profile.id}` }, load).subscribe();
    return () => { sb.removeChannel(ch); };
  }, [profile]);
  useEffect(() => { setOpen(false); }, [loc.pathname, loc.search]);
  useEffect(() => {
    if (!profile) return;
    const load = () => inbox().then((x) => setTodo(x?.length || 0)).catch(() => {});
    load(); window.addEventListener('gm-approval', load);
    return () => window.removeEventListener('gm-approval', load);
  }, [profile?.id, unread, loc.pathname]);
  useEffect(() => {
    if (!open) return;
    const k = (e: KeyboardEvent) => e.key === 'Escape' && setOpen(false);
    window.addEventListener('keydown', k); return () => window.removeEventListener('keydown', k);
  }, [open]);
  // 고른 메뉴가 스크롤 밖에 있으면 보이게
  useEffect(() => { document.querySelector('#main-menu .nav-scroll a.on')?.scrollIntoView({ block: 'nearest' }); }, [loc.pathname, loc.search, open]);
  const toggle = (key: string) => setClosed((c) => { const n = c.includes(key) ? c.filter((x) => x !== key) : [...c, key]; localStorage.setItem(CLOSED, JSON.stringify(n)); return n; });

  const path = loc.pathname;
  const sp = new URLSearchParams(loc.search);
  const inCloud = path === '/space/cloud';
  const cloud = inCloud ? (sp.get('at') || (sp.get('type') ? 'project' : '')).split('/')[0] : '';
  const pid = path.startsWith('/projects/') ? path.split('/')[2] : '';
  const done = projects.filter((p) => p.status === 'done'), fold = projects.length > MANY && done.length > 0;
  const pj = (p: { id: string; name: string; status: string }): Item => ({ key: p.id, label: p.name, to: '/projects/' + p.id, on: pid === p.id, move: true, dim: p.status === 'done', note: p.status === 'done' && !fold ? '완료' : undefined });
  const kind = path === '/products/list' ? sp.get('kind') || '' : '';
  const groups: Group[] = [
    { key: 'space', items: [{ key: 'space', label: '회사 공용공간', note: '대시보드', to: '/space', on: path === '/space', children: [
      { key: 'board', label: '게시판', to: '/space/board', on: path.startsWith('/space/board') },
      { key: 'approval', label: '전자결재', to: '/space/approval', on: path.startsWith('/space/approval'), count: todo },
      { key: 'worklog', label: '업무일지', to: '/space/worklog', on: path === '/space/worklog' },
      { key: 'library', label: '자료실', to: '/space/library', on: path === '/space/library' },
      { key: 'calendar', label: '일정', to: '/space/calendar', on: path === '/space/calendar' },
      { key: 'directory', label: '사내연락처', to: '/space/directory', on: path === '/space/directory' },
      { key: 'partners', label: '거래처 연락처', to: '/space/partners', on: path === '/space/partners' },
      { key: 'vehicles', label: '법인차량관리', to: '/space/vehicles', on: path === '/space/vehicles' },
    ] }] },
    { key: 'work', items: [{ key: 'work', label: '건설 프로젝트', note: '대시보드', to: '/', on: path === '/', children: [
      { key: 'projects', label: '프로젝트 리스트', to: '/projects', on: path === '/projects', children: [
        ...projects.filter((p) => !fold || p.status !== 'done').map(pj),
        ...(fold ? [{ key: 'projects-done', label: `완료 공사 ${done.length}건`, to: '/projects?status=done', shut: true, children: done.map(pj) }] : []),
      ] },
      { key: 'field', label: '현장앱', to: '/field', on: path.startsWith('/field') },
      { key: 'photos', label: '사진관리', to: '/photos', on: path.startsWith('/photos') },
      { key: 'gov', label: '관급자재', note: '제품 모아보기', to: '/products/list?kind=gov', on: kind === 'gov', children:
        gov.map((p) => ({ key: p.id, label: p.name, to: '/products/' + p.id, on: path === '/products/' + p.id })) },
      { key: 'private', label: '사급자재', to: '/products/list?kind=private', on: kind === 'private' },
    ] }] },
    { key: 'cloud', items: [{ key: 'cloud', label: '클라우드', note: '전체 보기', to: '/space/cloud', on: inCloud && !cloud, children: [
      { key: 'c-library', label: '자료실', to: '/space/cloud?at=library', on: cloud === 'library' },
      { key: 'c-project', label: '프로젝트 자료', to: '/space/cloud?at=project', on: cloud === 'project' },
      ...(fin ? [{ key: 'c-finance', label: '회계 · 세무', to: '/space/cloud?at=finance', on: cloud === 'finance' }] : []),
    ] }] },
    { key: 'hr', head: '인사관리', items: [{ key: 'me', label: '인사정보', to: '/me', on: path === '/me' }] },
  ];
  if (isAdmin) groups.push({ key: 'admin', head: '관리자', items: [
    { key: 'users', label: '사용자 / 권한', to: '/admin/users', on: path === '/admin/users' || path === '/admin/companies' },
    { key: 'ai', label: 'AI 설정', to: '/admin/ai', on: path === '/admin/ai' },
    { key: 'license', label: '라이선스 보기', to: '/admin/license', on: path === '/admin/license' },
  ] });
  if (isSys) groups.push({ key: 'sys', head: '시스템관리자', items: [
    { key: 'assign', label: '라이선스 할당', to: '/admin/license/assign', on: path === '/admin/license/assign' },
  ] });

  const row = (i: Item, depth: number): ReactNode => {
    const sub = !!i.children?.length;
    const shut = closed.includes(i.key) !== !!i.shut;                              // shut = 처음에 접혀 있는 줄
    return (
      <li key={i.key}>
        <div className={`nrow d${depth}${sub ? ' sub' : ''}${i.on ? ' on' : ''}`}>
          {depth === 0 && <Facet />}
          <Link to={i.to} className={'nv' + (i.on ? ' on' : '') + (i.dim ? ' dim' : '')} aria-current={i.on ? 'page' : undefined} onClick={() => setOpen(false)}>
            {depth === 1 && ICON[i.key] && <Svg d={ICON[i.key]} />}{i.move ? <Moving text={i.label} /> : <span className="t" title={i.label}>{i.label}</span>}{i.note && <small>{i.note}</small>}{!!i.count && <span className="badge" aria-label={`결재할 문서 ${i.count}건`}>{i.count}</span>}
          </Link>
          {sub && <button type="button" className="ntog" aria-expanded={!shut} aria-label={`${i.label} ${shut ? '펼치기' : '접기'}`} onClick={() => toggle(i.key)}><Svg d={shut ? 'M9 6l6 6-6 6' : 'M6 9l6 6 6-6'} size={16} /></button>}
        </div>
        {sub && !shut && <ul>{i.children!.map((c) => row(c, depth + 1))}</ul>}
      </li>);
  };

  const group = (g: Group) => (
    <div key={g.key} className={`ngroup g-${g.key}`}>
      {g.head && <div className="gh">{g.head}</div>}
      <ul>{g.items.map((i) => row(i, g.head ? 1 : 0))}</ul>
    </div>);

  return (
    <div className="app">
      {open && <div className="nav-bg" onClick={() => setOpen(false)} />}
      <nav id="main-menu" className={'nav' + (open ? ' open' : '')} aria-label="주 메뉴">
        <div className="nav-top">
          <Link to="/" className="brand"><img src={import.meta.env.BASE_URL + 'symbol.png'} alt="" width={52} height={26} /><span className="bt"><b>GM 통합관리</b><span>지엠로드 · 지엠알 · OO엔지니어링</span></span></Link>
          <button type="button" className="ntog nav-x" aria-label="메뉴 닫기" onClick={() => setOpen(false)}>✕</button>
        </div>
        {/* 공용공간 · 건설 프로젝트 · 클라우드만 스크롤, 인사관리 · 관리자 · 시스템관리자(제목이 있는 묶음)는 아래에 고정 */}
        <div className="nav-scroll">{groups.filter((g) => !g.head).map(group)}</div>
        <div className="nav-fix">{groups.filter((g) => g.head).map(group)}</div>
      </nav>
      <div className="main">
        <header className="top">
          <div className="seg" role="group" aria-label="회사 선택">
            <button className={company === 'all' ? 'on' : ''} onClick={() => setCompany('all')}>전체</button>
            {companies.map((c) => <button key={c.id} className={company === c.id ? 'on' : ''} onClick={() => setCompany(c.id)}>{c.name}</button>)}
          </div>
          <span className="grow" />
          <button className="btn sm" onClick={() => nav('/notifications')} aria-label={`알림 ${unread}건`} style={{ position: 'relative' }}>
            알림{unread > 0 && <span className="pill red" style={{ marginLeft: 4 }}>{unread}</span>}
          </button>
          <Link to="/me" className="hide-m" style={{ display: 'flex', flexDirection: 'column', textDecoration: 'none', color: 'inherit' }}>
            <b style={{ fontSize: 14 }}>{profile?.name || profile?.username}</b><span className="muted">{ROLE[profile?.role || '']}</span>
          </Link>
          <button className="btn sm hide-m" onClick={() => logout()}>로그아웃</button>
        </header>
        <LicenseBanner />
        <main className="page"><InShell.Provider value>{children}</InShell.Provider></main>
      </div>
      <nav className="mtabs" aria-label="하단 메뉴">
        <NavLink to="/" end className={({ isActive }) => (isActive ? 'on' : '')}>홈</NavLink>
        <NavLink to="/projects" className={({ isActive }) => (isActive ? 'on' : '')}>프로젝트</NavLink>
        <NavLink to="/space" className={({ isActive }) => (isActive ? 'on' : '')}>공용공간</NavLink>
        <NavLink to="/notifications" className={({ isActive }) => (isActive ? 'on' : '')}>알림{unread ? ` ${unread}` : ''}</NavLink>
        <button type="button" className={open ? 'on' : ''} aria-expanded={open} aria-controls="main-menu" onClick={() => setOpen(!open)}>전체 메뉴</button>
      </nav>
    </div>
  );
}
