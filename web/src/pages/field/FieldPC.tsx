// 현장앱 · PC 화면(본사 사용자, 넓은 화면): 공사 고르기 → 오늘(작업일보 · 수량 · 요청/사진/자재 3열) · 수량 입력(표) · 사진 · 자재 · 회의 기록 · 도면/요청
//   폰 · 태블릿과 현장 담당자 계정은 원래 화면(FieldShell). 저장하는 부분은 두 화면이 같은 것을 씀(useToday · useQty · usePhotos · useMaterial · useRequests)
//   고른 현장은 주소의 ?p= (사용자 지정 2026-12-19)
import { Fragment, ReactNode, useContext, createContext, useEffect, useRef, useState } from 'react';
import { Link, Navigate, useLocation, useNavigate, useSearchParams } from 'react-router-dom';
import { sb, q } from '../../lib/supabase';
import { useAuth } from '../../lib/auth';
import { dateK, dt, pct, PHOTO_KINDS, qty, REPORT, REQ, today, WORK_TYPE, workType } from '../../lib/format';
import { useFill } from '../../lib/fill';
import { ext } from '../../lib/records';
import { newest } from '../../lib/docPack';
import { download } from '../../lib/files';
import { Meeting, MSTATUS } from '../../lib/meeting';
import { Bar, ErrorBox, Loading, Pill, useLoad, useSigned, useToast } from '../../lib/ui';
import MeetingStart, { Way } from '../project/meeting/MeetingStart';
import { Preview } from '../project/SiteDocs';
import { F, useField, useReport } from './FieldShell';
import { useToday } from './FieldToday';
import { cellKey, useQty } from './FieldQty';
import { usePhotos } from './FieldPhoto';
import { useMaterial } from './FieldMaterial';
import { useRequests } from './FieldRequests';

const WIDE = window.matchMedia('(min-width: 1001px)');
export function useWide() {
  const [w, setW] = useState(WIDE.matches);
  useEffect(() => { const f = () => setW(WIDE.matches); WIDE.addEventListener('change', f); return () => WIDE.removeEventListener('change', f); }, []);
  return w;
}

type SiteRow = { id: string; name: string; client: string | null; work_type: string | null; status: string; start_date: string | null; end_date: string | null; pct: number; rep: string; crew: number; photos: number; reqs: number };
const ymd = (s: string | null) => (s ? s.slice(2).replace(/-/g, '.') : '');
async function loadSites(company: string): Promise<SiteRow[]> {
  let pq = sb.from('projects').select('id, name, client, work_type, status, start_date, end_date').in('status', ['active', 'done']).order('start_date', { ascending: false, nullsFirst: false });
  if (company !== 'all') pq = pq.eq('company_id', company);
  const [ps, sums, reps, phs, reqs] = await Promise.all([
    q<any[]>(pq), q<any[]>(sb.from('v_project_summary').select('project_id, progress_pct')),
    q<any[]>(sb.from('daily_reports').select('project_id, status, daily_crews(headcount)').eq('report_date', today())),
    q<any[]>(sb.from('photos').select('project_id').gte('created_at', today() + 'T00:00:00')),
    q<any[]>(sb.from('requests').select('project_id').neq('status', 'done')),
  ]);
  const n = (l: any[], id: string) => l.filter((x) => x.project_id === id).length;
  return ps.map((p) => { const r = reps.find((x) => x.project_id === p.id); return { ...p, pct: Number(sums.find((s) => s.project_id === p.id)?.progress_pct || 0), rep: r?.status || '', crew: (r?.daily_crews || []).reduce((s: number, c: any) => s + c.headcount, 0), photos: n(phs, p.id), reqs: n(reqs, p.id) }; });
}
const RepPill = ({ s }: { s: string }) => (s ? <Pill c={REPORT[s][1]}>{REPORT[s][0]}</Pill> : <Pill>작성 전</Pill>);

export default function FieldPC() {
  const { company } = useAuth();
  const [sp] = useSearchParams();
  const { pathname, search } = useLocation();
  const p = sp.get('p') || '';
  const { data, error, reload } = useLoad(() => loadSites(company), [company, pathname, p]);
  if (error && !data) return <ErrorBox msg={error} />;
  if (!data) return <Loading />;
  const live = data.filter((s) => s.status === 'active'), site = live.find((s) => s.id === p);
  if (site) return <Site key={site.id} site={site} sites={live} refresh={reload} />;
  // 배정된 공사가 하나뿐이면 바로 엶
  if (live.length === 1 && data.length === 1 && !p) { const x = new URLSearchParams(search); x.set('p', live[0].id); return <Navigate to={pathname + '?' + x} replace />; }
  return <SiteList sites={data} />;
}

/* ---------- 첫 화면: 공사 고르기 ---------- */
function SiteList({ sites }: { sites: SiteRow[] }) {
  const nav = useNavigate();
  const [sp] = useSearchParams();
  const [type, setType] = useState(WORK_TYPE[sp.get('type') || ''] ? sp.get('type')! : '');
  const [kw, setKw] = useState('');
  const [fin, setFin] = useState(false);
  const last = localStorage.getItem('gm.fieldProject');
  const live = sites.filter((s) => s.status === 'active'), done = sites.filter((s) => s.status === 'done');
  const hit = (s: SiteRow) => (!type || s.work_type === type) && (s.name + (s.client || '')).toLowerCase().includes(kw.trim().toLowerCase());
  const rows = live.filter(hit), ends = done.filter(hit);
  return <>
    <div><h1>현장앱</h1><p className="sub" style={{ margin: '6px 0 0' }}>{dateK(today())} · 공사를 고르면 오늘 작업일보가 열립니다.</p></div>
    <div className="row between">
      <div className="fp-seg" role="group" aria-label="공사 구분">{[['', '전체'], ...Object.entries(WORK_TYPE)].map(([k, l]) => <button key={k} aria-pressed={type === k} className={type === k ? 'on' : ''} onClick={() => setType(k)}>{l} {live.filter((s) => !k || s.work_type === k).length}</button>)}</div>
      <input className="input" style={{ width: 300 }} type="search" aria-label="공사 찾기" placeholder="공사명 · 발주처로 찾기" value={kw} onChange={(e) => setKw(e.target.value)} />
    </div>
    <section className="card flat"><table className="fp-t"><thead><tr><th>공사</th><th className="xw">공사 기간</th><th style={{ width: '16%' }}>공정률</th><th>오늘 작업일보</th><th>오늘 인원</th><th>오늘 사진</th><th>본사 요청</th><th><span className="sr">열기</span></th></tr></thead>
      <tbody>{rows.map((s) => <tr key={s.id} className={s.id === last ? 'last' : ''} onClick={() => nav('/field?p=' + s.id)}>
        <td><b>{s.name}</b><span className="muted">{[workType(s.work_type), s.client].filter(Boolean).join(' · ')}</span></td>
        <td className="xw sub num">{ymd(s.start_date)} ~ {ymd(s.end_date)}</td>
        <td><div className="pc"><b className="num">{pct(s.pct)}</b><Bar teal v={s.pct} /></div></td>
        <td><RepPill s={s.rep} /></td><td className="num">{s.crew ? s.crew + '명' : '-'}</td><td className="num">{s.photos ? s.photos + '장' : '-'}</td>
        <td>{s.reqs ? <Pill c="orange">{s.reqs}건</Pill> : <span className="sub">없음</span>}</td>
        <td><Link className={'btn' + (s.id === last ? ' pri' : '')} aria-label={`${s.name} 현장 열기`} to={'/field?p=' + s.id} onClick={(e) => e.stopPropagation()}>현장 열기</Link></td></tr>)}</tbody></table>
      {!rows.length && <div style={{ padding: 28, textAlign: 'center' }} className="sub">{live.length ? '해당하는 공사가 없습니다.' : '진행 중인 공사가 없습니다.'}</div>}
    </section>
    {ends.length > 0 && <section className="card fp-done"><button aria-expanded={fin} onClick={() => setFin(!fin)}><span>완료 공사 <b>{ends.length}건</b></span><span className="go">{fin ? '접기' : '펼치기'}</span></button>
      {fin && ends.map((s) => <Link key={s.id} to={'/projects/' + s.id}><span><b>{s.name}</b> <span className="muted">{[workType(s.work_type), s.client].filter(Boolean).join(' · ')}</span></span><span className="go">프로젝트 보기 ›</span></Link>)}</section>}
  </>;
}

/* ---------- 고른 현장 ---------- */
const TABS: [string, string, () => JSX.Element][] = [['/field', '오늘', Today], ['/field/qty', '수량 입력', Qty], ['/field/photo', '사진', Photos], ['/field/material', '자재', Material], ['/field/meeting', '회의 기록', Meet], ['/field/requests', '도면 · 요청', Requests]];
/** 오늘 화면에서 고른 사진을 사진 탭으로 넘김 */
const Pending = createContext<{ files: File[]; give: (f: File[]) => void }>({ files: [], give: () => {} });

function Site({ site, sites, refresh }: { site: SiteRow; sites: SiteRow[]; refresh: () => void }) {
  const pid = site.id;
  const nav = useNavigate();
  const { pathname } = useLocation();
  const hold = useRef('');                                                      // 저장하지 않은 것이 있으면 안내 문구
  const rep = useReport(pid);
  const [open, setOpen] = useState(false);
  const [pending, setPending] = useState<File[]>([]);
  useEffect(() => { localStorage.setItem('gm.fieldProject', pid); }, [pid]);
  useEffect(() => { const f = (e: BeforeUnloadEvent) => { if (hold.current) e.preventDefault(); }; window.addEventListener('beforeunload', f); return () => window.removeEventListener('beforeunload', f); }, []);
  const ok = () => { if (hold.current && !confirm(hold.current)) return false; hold.current = ''; return true; };
  const guard = (e: { preventDefault: () => void }) => { if (!ok()) e.preventDefault(); };
  const [, , Body] = TABS.find(([t]) => t === pathname) || TABS[0];
  const st = rep.ready ? rep.report?.status || '' : site.rep;
  return (
    <F.Provider value={{ pid, projects: sites, report: rep.report, ensureReport: rep.ensureReport, reloadReport: async () => { await rep.reloadReport(); refresh(); }, hold }}>
      <section className="card flat fp-head">
        <div className="a"><Link className="btn" to="/field" onClick={guard}>‹ 현장 목록</Link>
          <div className="nm"><small>{[workType(site.work_type), site.client].filter(Boolean).join(' · ')}</small>
            <div className="row"><h1>{site.name}</h1>{sites.length > 1 && <Switch sites={sites} pid={pid} open={open} setOpen={setOpen} onPick={(id) => { setOpen(false); if (id !== pid && ok()) nav(pathname + '?p=' + id); }} />}</div></div>
          <dl><div><dt>공정률</dt><dd className="num">{pct(site.pct)}</dd></div><div><dt>오늘 작업일보</dt><dd className={'s-' + (st ? REPORT[st][1] : '')}>{st ? REPORT[st][0] : '작성 전'}</dd></div></dl>
          <Link className="btn" to={'/projects/' + pid} onClick={guard}>프로젝트 보기</Link></div>
        <nav aria-label="현장앱 메뉴">{TABS.map(([t, l]) => <Link key={t} to={t + '?p=' + pid} aria-current={t === pathname ? 'page' : undefined} className={t === pathname ? 'on' : ''} onClick={guard}>{l}{t === '/field/requests' && site.reqs > 0 && <i>{site.reqs}</i>}</Link>)}</nav>
      </section>
      <Pending.Provider value={{ files: pending, give: setPending }}>{rep.ready ? <Fragment key={pathname}><Body /></Fragment> : <Loading />}</Pending.Provider>
    </F.Provider>);
}

function Switch({ sites, pid, open, setOpen, onPick }: { sites: SiteRow[]; pid: string; open: boolean; setOpen: (v: boolean) => void; onPick: (id: string) => void }) {
  const [kw, setKw] = useState('');
  const box = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) { setKw(''); return; }
    const out = (e: MouseEvent) => !box.current?.contains(e.target as Node) && setOpen(false), esc = (e: KeyboardEvent) => e.key === 'Escape' && setOpen(false);
    document.addEventListener('mousedown', out); document.addEventListener('keydown', esc);
    return () => { document.removeEventListener('mousedown', out); document.removeEventListener('keydown', esc); };
  }, [open]);
  return <div className="fp-sw" ref={box}><button className="btn sm" aria-expanded={open} onClick={() => setOpen(!open)}>현장 바꾸기</button>
    {open && <div className="dd"><input autoFocus className="input" type="search" aria-label="공사명으로 찾기" placeholder="공사명으로 찾기" value={kw} onChange={(e) => setKw(e.target.value)} />
      <div>{sites.filter((s) => s.name.toLowerCase().includes(kw.trim().toLowerCase())).map((s) => <button key={s.id} className={s.id === pid ? 'on' : ''} onClick={() => onPick(s.id)}><span>{s.name}</span><small>{workType(s.work_type)}</small><RepPill s={s.rep} /></button>)}</div></div>}</div>;
}

const Head = ({ t, children }: { t: string; children?: ReactNode }) => <div className="pj-hd"><h2>{t}</h2>{children}</div>;
const Tab = ({ to, children }: { to: string; children: ReactNode }) => { const { pid, hold } = useField(); return <Link to={`/field/${to}?p=${pid}`} onClick={(e) => { if (hold.current && !confirm(hold.current)) e.preventDefault(); else hold.current = ''; }}>{children}</Link>; };
/** 파일을 고르거나 끌어다 놓는 칸 */
function Pick({ title, note, onFiles, accept, tall, one }: { title: string; note?: string; onFiles: (f: File[]) => void; accept?: string; tall?: boolean; one?: boolean }) {
  const [over, setOver] = useState(false);
  const ref = useRef<HTMLInputElement>(null);
  return <button type="button" className={'fp-pick' + (over ? ' over' : '') + (tall ? ' tall' : '')} onClick={() => ref.current?.click()} onDragOver={(e) => { e.preventDefault(); setOver(true); }} onDragLeave={() => setOver(false)}
    onDrop={(e) => { e.preventDefault(); setOver(false); onFiles(Array.from(e.dataTransfer.files).filter((f) => accept !== 'image/*' || f.type.startsWith('image/'))); }}>
    <b>{title}</b>{note && <span>{note}</span>}<input ref={ref} type="file" hidden multiple={!one} accept={accept} onClick={(e) => e.stopPropagation()} onChange={(e) => { onFiles(Array.from(e.target.files || [])); e.target.value = ''; }} /></button>;
}

/* ---------- 오늘 ---------- */
function Today() {
  const t = useToday();
  const ref = useFill<HTMLDivElement>();
  const { hold } = useField();
  const submit = async () => { if (hold.current) return t.toast('가운데 수량을 먼저 저장해 주세요'); await t.submit(); };
  return <div ref={ref} className="fp-3">
    <section className="card"><Head t="오늘 작업일보"><span className="sub">{dateK(today())}</span></Head>
      <div className="pj-sc" tabIndex={0} aria-label="작업일보 내용">
        {t.report?.status === 'returned' && <div className="banner red">본사 수정 요청: {t.report.return_reason}</div>}
        <div className="fp-ln"><label htmlFor="wt">날씨</label><input id="wt" className="input" placeholder="맑음 · 6℃/14℃" value={t.weather} disabled={t.locked} onChange={(e) => t.setWeather(e.target.value)} onBlur={() => t.saveNote().catch(() => {})} /></div>
        <label className="lb" htmlFor="nt">금일 공정 · 특이사항</label>
        <textarea id="nt" className="input" rows={3} placeholder="예: P2 받침 교체, 무수축 모르타르 타설" value={t.note} disabled={t.locked} onChange={(e) => t.setNote(e.target.value)} onBlur={() => t.saveNote().catch(() => {})} />
        <div className="pj-hd"><span className="lb">투입인원</span><b className="tl">합계 {t.total}명</b></div>
        {t.crews.map((c, i) => <div key={i} className="fp-ln"><input aria-label="직종" className="input" value={c.trade} disabled={t.locked} onChange={(e) => t.setCrews(t.crews.map((x, j) => (j === i ? { ...x, trade: e.target.value } : x)))} onBlur={() => t.saveCrews().catch(() => {})} />
          <div className="fp-step"><button aria-label={c.trade + ' 빼기'} disabled={t.locked} onClick={() => t.bump(i, -1)}>−</button><b>{c.headcount}</b><button aria-label={c.trade + ' 더하기'} disabled={t.locked} onClick={() => t.bump(i, 1)}>+</button></div></div>)}
        {!t.locked && <button className="link fp-add" onClick={() => t.setCrews([...t.crews, { trade: '', company: '', headcount: 0 }])}>+ 직종 추가</button>}
        <div className="pj-hd"><span className="lb">투입장비</span><b className="tl">{t.eqs.length}대</b></div>
        {t.eqs.map((e) => <div key={e.id} className="fp-kv"><span><b>{e.name}</b> {e.spec} <Pill c={e.kind === '임대' ? 'orange' : 'blue'}>{e.kind}</Pill></span><span className="sub">{[e.hours, e.vendor].filter(Boolean).join(' · ')}{!t.locked && <button className="link" style={{ marginLeft: 8 }} aria-label={e.name + ' 지우기'} onClick={() => t.delEq(e.id)}>지우기</button>}</span></div>)}
        {!t.locked && <Equip t={t} />}
      </div>
      <div className="fp-ft">{t.locked ? <span className="sub">제출했습니다. 고칠 것이 있으면 본사에 수정 요청을 받아야 합니다.</span> : <><span className="sub">적는 대로 저장됩니다.</span><button className="btn pri" onClick={submit}>본사에 제출</button></>}</div>
    </section>
    <QtyCol />
    <div className="fp-col"><AskCard /><SideCard /></div>
  </div>;
}
function Equip({ t }: { t: ReturnType<typeof useToday> }) {
  const [open, setOpen] = useState(false);
  const { eq, setEq } = t;
  if (!open) return <button className="link fp-add" onClick={() => setOpen(true)}>+ 장비 추가</button>;
  const inp = (k: 'name' | 'spec' | 'hours' | 'vendor' | 'amount', l: string) => <input aria-label={l} className="input" inputMode={k === 'amount' ? 'numeric' : undefined} placeholder={l} value={eq[k]} onChange={(e) => setEq({ ...eq, [k]: e.target.value })} />;
  return <div className="fp-eq">{inp('name', '장비명')}{inp('spec', '규격')}<select aria-label="구분" className="input" value={eq.kind} onChange={(e) => setEq({ ...eq, kind: e.target.value })}><option>임대</option><option>직영</option></select>{inp('hours', '시간 (08~17)')}{inp('vendor', '업체')}{inp('amount', '금액')}
    <button className="btn sm" onClick={() => setOpen(false)}>닫기</button><button className="btn sm pri" onClick={t.addEq}>추가</button></div>;
}
function QtyCol() {
  const s = useQty();
  const [fac0, setFac] = useState(''); const [loc0, setLoc] = useState('');
  const f = s.st?.facilities.find((x) => x.id === fac0) || s.st?.facilities[0];
  const i = Math.max(0, f?.locations.findIndex((l) => l.id === loc0) ?? 0), loc = f?.locations[i];
  const works = s.prog.filter((r) => r.location_id === loc?.id).sort((a, b) => a.work_sort - b.work_sort);
  const next = f?.locations[i + 1];
  return <section className="card"><Head t="오늘 한 수량"><Tab to="qty">전체 위치 한 번에 ›</Tab></Head>
    <div className="pj-sc" tabIndex={0} aria-label="수량 입력">
      {!s.st ? <Loading /> : !f ? <span className="sub">공사 구성(시설물 · 위치 · 공종)을 아직 정하지 않았습니다.</span> : <>
        {s.st.facilities.length > 1 && <select className="input" aria-label="시설물" value={f.id} onChange={(e) => { setFac(e.target.value); setLoc(''); }}>{s.st.facilities.map((x) => <option key={x.id} value={x.id}>{x.name}</option>)}</select>}
        <div className="pj-locs" role="group" aria-label="위치">{f.locations.map((l) => <button key={l.id} aria-pressed={l.id === loc?.id} className={l.id === loc?.id ? 'on' : ''} onClick={() => setLoc(l.id)}>{l.name}{s.locDone(l.id) ? ' ✓' : ''}</button>)}</div>
        {works.map((w) => { const x = s.sum(w); return <div key={w.work_item_id} className="fp-q"><div><b>{w.work_name}</b><span className="sub num">누계 {qty(x.after)} / 설계 {qty(w.design_qty)} {w.unit}</span></div><Num s={s} w={w} /><Bar teal v={(x.after / Number(w.design_qty || 1)) * 100} />{x.over && <span className="over">설계수량을 넘습니다. 본사 검토로 올라갑니다.</span>}</div>; })}
        {!works.length && <span className="sub">이 위치에는 설계수량이 들어간 공종이 없습니다.</span>}
      </>}
    </div>
    <div className="fp-ft">{s.locked ? <span className="sub">제출한 일보라 수량을 고칠 수 없습니다.</span> : <><span className="sub">본사 승인 후 반영</span><button className="btn" disabled={s.busy || !s.dirty.length} onClick={s.save}>저장</button>{next && <button className="btn pri" disabled={s.busy} onClick={async () => { if (!s.dirty.length || await s.save()) setLoc(next.id); }}>저장 · 다음 위치</button>}</>}</div>
  </section>;
}
/** 수량 한 칸. 위아래 화살표로 값이 바뀌지 않게 글자 칸으로 */
function Num({ s, w }: { s: ReturnType<typeof useQty>; w: any }) {
  const x = s.sum(w), v = s.val(w.location_id, w.work_item_id), bad = isNaN(Number(v)) || Number(v) < 0;
  return <label className={'fp-n' + (Number(v) ? ' v' : '') + (x.over || bad ? ' bad' : '') + (s.dirty.includes(cellKey(w.location_id, w.work_item_id)) ? ' ed' : '')}><input inputMode="decimal" aria-label={`${w.location_name} ${w.work_name} 오늘 수량`} placeholder="0" value={v} disabled={s.locked || x.fixed} title={x.fixed ? (x.ex.status === 'approved' ? '본사가 승인한 수량입니다' : '반려된 수량입니다') : undefined} onFocus={(e) => e.target.select()} onChange={(e) => s.set(w.location_id, w.work_item_id, e.target.value.trim())} /><small>{w.unit}</small></label>;
}
function AskCard() {
  const { canEdit, profile } = useAuth();
  const r = useRequests(canEdit);
  const open = r.reqs.filter((x) => x.status !== 'done');
  return <section className="card fp-ask"><Head t={`본사 요청 ${open.length}건`}>{r.reqs.length > 0 && <Tab to="requests">모두 ›</Tab>}</Head>
    {open.slice(0, 2).map((x) => <Ask key={x.id} x={x} r={r} can={canEdit || x.to_user === profile!.id} />)}{!open.length && <span className="sub">답할 요청이 없습니다.</span>}</section>;
}
function Ask({ x, r, can }: { x: any; r: ReturnType<typeof useRequests>; can: boolean }) {
  const done = x.status === 'done';
  return <div className={'fp-rq' + (done ? ' done' : '')}><div className="pj-hd"><b>{x.title}</b>{done ? <Pill c={REQ[x.status][1]}>{REQ[x.status][0]}</Pill> : x.due_at && <span className="due">{new Date(x.due_at) < new Date() ? '기한 지남' : dt(x.due_at) + '까지'}</span>}</div>
    {x.body && <span>{x.body}</span>}{x.answer_note && <span className="muted">응답: {x.answer_note}</span>}
    {!done && can && (x.kind === '사진' ? <Tab to="photo"><span className="btn sm">사진 올려서 응답</span></Tab>
      : <div className="fp-ln"><input className="input" aria-label="응답 메모" placeholder="응답 메모" value={r.notes[x.id] || ''} onChange={(e) => r.setNotes({ ...r.notes, [x.id]: e.target.value })} /><button className="btn" onClick={() => r.answer(x)}>완료</button></div>)}</div>;
}
function SideCard() {
  const { pid, hold } = useField();
  const nav = useNavigate();
  const { give } = useContext(Pending);
  const { data } = useLoad(async () => { const [photos, mats] = await Promise.all([
    q<any[]>(sb.from('photos').select('*').eq('project_id', pid).gte('created_at', today() + 'T00:00:00').order('created_at', { ascending: false })), q<any[]>(sb.from('v_material_ledger').select('*').eq('project_id', pid).order('name'))]); return { photos, mats }; }, [pid]);
  const go = (f: File[]) => { if (!f.length || (hold.current && !confirm(hold.current))) return; hold.current = ''; give(f); nav('/field/photo?p=' + pid); };
  return <section className="card gr"><Head t={`오늘 사진 ${data?.photos.length ?? 0}장`}><Tab to="photo">모두 ›</Tab></Head>
    <div className="pj-sc" tabIndex={0} aria-label="사진과 자재">
      <Pick title="사진 고르기" note="끌어다 놓아도 됩니다" accept="image/*" onFiles={go} />
      {!!data?.photos.length && <Thumbs list={data.photos.slice(0, 6)} small />}
      <Head t="자재 재고"><Tab to="material">반입 · 사용 ›</Tab></Head>
      {data?.mats.map((m) => <div key={m.material_id} className="fp-kv"><span>{m.name}</span><b className="num">{qty(m.stock_qty)}{m.unit}</b></div>)}
      {data && !data.mats.length && <span className="sub">등록한 자재가 없습니다.</span>}
    </div></section>;
}
function Thumbs({ list, small, name }: { list: any[]; small?: boolean; name?: (id: string) => string }) {
  const { pid } = useField();
  const urls = useSigned(list.map((p) => p.thumb_path || p.storage_path));
  return <div className={'fp-ph' + (small ? ' sm' : '')}>{list.map((p) => <Link key={p.id} to={`/photos/${pid}?photo=${p.id}`}>{urls[p.thumb_path || p.storage_path] && <img src={urls[p.thumb_path || p.storage_path]} alt={p.memo || p.kind} loading="lazy" />}<span>{[name?.(p.location_id), p.kind].filter(Boolean).join(' · ')}</span></Link>)}</div>;
}

/* ---------- 수량 입력: 공종 × 위치 표 ---------- */
function Qty() {
  const { pid } = useField();
  const s = useQty();
  const ref = useFill<HTMLElement>();
  const [fac0, setFac] = useState('');
  const f = s.st?.facilities.find((x) => x.id === fac0) || s.st?.facilities[0];
  const rows = s.prog.filter((r) => r.facility_id === f?.id);
  const works = [...new Map(rows.map((r) => [r.work_item_id, r])).values()].sort((a, b) => a.work_sort - b.work_sort);
  const locs = (f?.locations || []).filter((l) => rows.some((r) => r.location_id === l.id));
  return <section ref={ref} className="card flat fp-mx">
    <div className="pj-hd"><div className="row"><h2>오늘 한 수량</h2>{(s.st?.facilities.length || 0) > 1 && <div className="fp-seg" role="group" aria-label="시설물">{s.st!.facilities.map((x) => <button key={x.id} aria-pressed={x.id === f?.id} className={x.id === f?.id ? 'on' : ''} onClick={() => setFac(x.id)}>{x.name}</button>)}</div>}</div><span className="sub">칸을 눌러 적고 Tab 키로 다음 칸으로 넘어갑니다.</span></div>
    <div className="bd" tabIndex={0} aria-label="수량 표">{!s.st ? <Loading /> : !works.length ? <div className="sub" style={{ padding: 28 }}>공사 구성에서 시설물 · 위치 · 공종과 위치별 설계수량을 먼저 넣어 주세요. <Link to={`/projects/${pid}/structure`}>공사 구성 열기</Link></div> :
      <table><thead><tr><th>공종</th>{locs.map((l) => <th key={l.id}>{l.name}</th>)}<th>오늘 합계</th></tr></thead><tbody>{works.map((w) => { const rs = rows.filter((r) => r.work_item_id === w.work_item_id); const t = rs.reduce((a, r) => a + (Number(s.val(r.location_id, r.work_item_id)) || 0), 0); return <tr key={w.work_item_id}><th scope="row"><b>{w.work_name}</b><span className="sub">{s.st!.works.find((x) => x.id === w.work_item_id)?.spec}</span></th>
        {locs.map((l) => { const r = rs.find((x) => x.location_id === l.id); if (!r) return <td key={l.id} className="no">-</td>; const x = s.sum(r); return <td key={l.id}><Num s={s} w={r} /><Bar teal v={(x.after / Number(r.design_qty || 1)) * 100} /><div className={'c num' + (x.over ? ' over' : '')}><span>누계 {qty(x.after)}</span><span>설계 {qty(r.design_qty)}</span></div></td>; })}
        <td className="sum"><b className="num">{qty(Math.round(t * 1000) / 1000)} {w.unit}</b><span className="sub num">누계 {qty(rs.reduce((a, r) => a + s.sum(r).after, 0))} / {qty(rs.reduce((a, r) => a + Number(r.design_qty), 0))}</span></td></tr>; })}</tbody></table>}</div>
    <div className="fp-ft"><span className="sub">{s.locked ? '제출한 일보라 수량을 고칠 수 없습니다.' : '누계가 설계수량을 넘으면 칸이 빨갛게 되고 본사 검토로 올라갑니다. 본사 승인 후 공정률에 반영됩니다.'}</span>{!s.locked && <button className="btn pri" disabled={s.busy || !s.dirty.length} onClick={s.save}>{s.busy ? '저장 중' : s.dirty.length ? `${s.dirty.length}칸 저장` : '저장'}</button>}</div>
  </section>;
}

/* ---------- 사진 ---------- */
function Photos() {
  const s = usePhotos();
  const ref = useFill<HTMLDivElement>();
  const { files, give } = useContext(Pending);
  useEffect(() => { if (files.length) { s.pick(files); give([]); } }, []);
  const { m, setM } = s;
  const name = (id: string) => s.facLocs.find((l) => l.id === id)?.name.split(' › ').pop() || '';
  return <div ref={ref} className="fp-2">
    <section className="card"><Head t={`오늘 올린 사진 ${s.list.length}장`}><Link to={'/photos/' + s.pid}>사진관리에서 모두 보기 ›</Link></Head><div className="pj-sc" tabIndex={0} aria-label="오늘 올린 사진">{s.list.length ? <Thumbs list={s.list} name={name} /> : <span className="sub">아직 없습니다. 위치마다 1장 이상 올리는 것이 좋습니다.</span>}</div></section>
    <section className="card"><h2>사진 올리기</h2><div className="pj-sc" tabIndex={0} aria-label="올릴 사진 정보">
      <Pick tall={!s.files.length} title="사진 고르기" note="여러 장을 한꺼번에 끌어다 놓아도 됩니다" accept="image/*" onFiles={s.pick} />
      {s.files.length > 0 && <div className="fp-pre">{s.previews.map((u, i) => <div key={u}><img src={u} alt={s.files[i].name} /><button aria-label={s.files[i].name + ' 빼기'} disabled={s.busy} onClick={() => s.drop(i)}>✕</button></div>)}</div>}
      <span className="lb">위치</span>{s.facLocs.length <= 8 ? <div className="pj-locs" role="group" aria-label="위치">{s.facLocs.map((l) => <button key={l.id} aria-pressed={m.location_id === l.id} className={m.location_id === l.id ? 'on' : ''} onClick={() => setM({ ...m, location_id: m.location_id === l.id ? '' : l.id })}>{(s.st?.facilities.length || 0) > 1 ? l.name : name(l.id)}</button>)}</div>
        : <select className="input" aria-label="위치" value={m.location_id} onChange={(e) => setM({ ...m, location_id: e.target.value })}><option value="">선택 안 함</option>{s.facLocs.map((l) => <option key={l.id} value={l.id}>{l.name}</option>)}</select>}
      <label className="lb" htmlFor="pw">공종</label><select id="pw" className="input" value={m.work_item_id} onChange={(e) => setM({ ...m, work_item_id: e.target.value })}><option value="">선택 안 함</option>{s.st?.works.map((w) => <option key={w.id} value={w.id}>{w.name}</option>)}</select>
      <span className="lb">구분</span><div className="pj-locs wrap" role="group" aria-label="구분">{PHOTO_KINDS.map((k) => <button key={k} aria-pressed={m.kind === k} className={m.kind === k ? 'on' : ''} onClick={() => setM({ ...m, kind: k })}>{k}</button>)}</div>
      {s.reqs.length > 0 && <><label className="lb" htmlFor="pr">본사 요청에 응답</label><select id="pr" className="input" value={m.request_id} onChange={(e) => setM({ ...m, request_id: e.target.value })}><option value="">응답 안 함</option>{s.reqs.map((r) => <option key={r.id} value={r.id}>{r.title}</option>)}</select></>}
      <label className="lb" htmlFor="pm">메모</label><input id="pm" className="input" placeholder="선택 사항" value={m.memo} onChange={(e) => setM({ ...m, memo: e.target.value })} />
    </div><div className="fp-ft"><span className="sub">고른 사진 {s.files.length}장</span><button className="btn pri" disabled={!s.files.length || s.busy} onClick={s.send}>{s.busy ? '올리는 중…' : s.files.length ? `${s.files.length}장 올리기` : '올리기'}</button></div></section>
  </div>;
}

/* ---------- 자재 ---------- */
function Material() {
  const s = useMaterial();
  const ref = useFill<HTMLDivElement>();
  const moves = useLoad(() => q<any[]>(sb.from('material_moves').select('*, materials(name, unit)').eq('project_id', s.pid).order('move_date', { ascending: false }).order('created_at', { ascending: false }).limit(30)), [s.pid, s.ledger]);
  const { f, setF } = s;
  const cur = s.ledger?.find((m) => m.material_id === f.material_id);
  if (!s.ledger) return <Loading />;
  if (!s.ledger.length) return <div className="empty">이 현장에 등록한 자재가 없습니다. <Link to={`/projects/${s.pid}/materials`}>프로젝트의 자재에서 등록하기</Link></div>;
  return <div ref={ref} className="fp-2">
    <section className="card"><Head t="자재 현황"><span className="sub">오늘 쓴 양을 바로 적습니다</span></Head><div className="pj-sc" tabIndex={0} aria-label="자재 현황 표">
      <table className="fp-t s"><thead><tr><th>자재</th><th>설계</th><th>반입</th><th>사용</th><th>재고</th><th>오늘 사용</th></tr></thead><tbody>{s.ledger.map((m) => { const v = s.uses[m.material_id] || '', over = Number(v) > Number(m.stock_qty); return <tr key={m.material_id}><td><b>{m.name}</b> <span className="muted" style={{ display: 'inline' }}>{m.spec}</span></td><td className="num">{qty(m.design_qty)}{m.unit}</td><td className="num">{qty(m.in_qty)}{m.unit}</td><td className="num">{qty(m.use_qty)}{m.unit}</td><td className="num"><b>{qty(m.stock_qty)}{m.unit}</b></td>
        <td>{Number(m.stock_qty) > 0 ? <label className={'fp-n' + (Number(v) ? ' v ed' : '') + (over || isNaN(Number(v)) ? ' bad' : '')}><input inputMode="decimal" aria-label={m.name + ' 오늘 사용'} placeholder="0" value={v} onChange={(e) => s.setUses({ ...s.uses, [m.material_id]: e.target.value.trim() })} /><small>{m.unit}</small></label> : <span className="sub">재고 없음</span>}</td></tr>; })}</tbody></table>
      <h3>최근 반입 · 사용</h3><div>{moves.data?.map((x) => <div key={x.id} className="fp-kv"><span>{dateK(x.move_date)} {x.kind === 'in' ? '반입' : '사용'} · {x.materials?.name}{x.vendor ? ' · ' + x.vendor : ''}</span><b className="num">{qty(x.qty)}{x.materials?.unit}</b></div>)}</div>{moves.data && !moves.data.length && <span className="sub">아직 없습니다.</span>}
    </div><div className="fp-ft"><span className="sub" /><button className="btn pri" disabled={s.busy || !Object.values(s.uses).some((v) => Number(v) > 0)} onClick={s.saveUse}>사용량 저장</button></div></section>
    <section className="card"><h2>반입 등록</h2><div className="pj-sc" tabIndex={0} aria-label="반입 등록 내용">
      <label className="lb" htmlFor="mn">자재</label><select id="mn" className="input" value={f.material_id} onChange={(e) => setF({ ...f, material_id: e.target.value })}>{s.ledger.map((m) => <option key={m.material_id} value={m.material_id}>{m.name}{m.spec ? ` (${m.spec})` : ''}</option>)}</select>
      <label className="lb" htmlFor="mq">반입 수량</label><div className="fp-ln"><input id="mq" className="input" type="number" min={0} step="any" value={f.qty} onChange={(e) => setF({ ...f, qty: e.target.value })} /><span>{cur?.unit}</span></div>
      <label className="lb" htmlFor="mv">납품업체</label><input id="mv" className="input" value={f.vendor} onChange={(e) => setF({ ...f, vendor: e.target.value })} />
      <span className="lb">사진</span><div className="fp-two"><Pick one accept="image/*" title="반입 사진" note={s.photo?.name} onFiles={(x) => x[0] && s.setPhoto(x[0])} /><Pick one accept="image/*" title="송장 사진" note={s.inv?.name} onFiles={(x) => x[0] && s.setInv(x[0])} /></div>
    </div><div className="fp-ft"><span className="sub" /><button className="btn pri" disabled={s.busy || !Number(f.qty)} onClick={s.saveIn}>반입 저장</button></div></section>
  </div>;
}

/* ---------- 회의 기록 ---------- */
function Meet() {
  const { pid } = useField();
  const ref = useFill<HTMLDivElement>();
  const [way, setWay] = useState<Way | null>(null);
  const list = useLoad(() => q<Meeting[]>(sb.from('meetings').select('*').eq('project_id', pid).order('held_at', { ascending: false }).limit(30)), [pid]);
  const mem = useLoad(() => q<any[]>(sb.from('project_members').select('profiles:user_id(id, name, username, role)').eq('project_id', pid)).then((x) => x.map((y) => y.profiles).filter(Boolean)), [pid]);
  return <div ref={ref} className="fp-2">
    <section className="card"><h2>최근 회의록</h2><div className="pj-sc" tabIndex={0} aria-label="최근 회의록 목록">
      {list.data?.map((m) => <Link key={m.id} className="fp-mt" to={`/projects/${pid}/meeting?m=${m.id}`}><span><b>{m.title}</b><small>{dt(m.held_at)}{m.summary?.one_line ? ' · ' + m.summary.one_line : ''}</small></span><Pill c={MSTATUS[m.status]?.[1]}>{MSTATUS[m.status]?.[0]}</Pill></Link>)}
      {list.data && !list.data.length && <div className="empty">아직 회의록이 없습니다. 오른쪽에서 녹음하거나 파일을 올려 주세요.</div>}</div></section>
    <section className="card"><h2>새 회의 기록</h2><div className="pj-sc" tabIndex={0} aria-label="새 회의 기록 방법">
      <button className="btn rec" onClick={() => setWay('rec')}>이 PC로 녹음 시작</button><button className="btn" onClick={() => setWay('file')}>녹음파일 올리기</button><button className="btn" onClick={() => setWay('hand')}>수기 회의록 사진 · 스캔 올리기</button><button className="btn" onClick={() => setWay('memo')}>메모로 적기</button>
      <span className="sub">올리면 본사에서 받아쓰기와 요약을 확인하고 확정합니다.</span></div></section>
    {way && <MeetingStart pid={pid} members={mem.data || []} way={way} onClose={() => setWay(null)} onDone={() => { setWay(null); list.reload(); }} />}
  </div>;
}

/* ---------- 도면 · 요청 ---------- */
function Requests() {
  const { canEdit, profile } = useAuth();
  const toast = useToast();
  const r = useRequests(canEdit);
  const ref = useFill<HTMLDivElement>();
  const [sel, setSel] = useState('');
  const { data: notes } = useLoad(() => q<any[]>(sb.from('project_alerts').select('id, text, created_at').eq('project_id', r.pid).eq('kind', 'notice').eq('closed', false).order('created_at', { ascending: false }).limit(3)), [r.pid]);
  const dw = newest(r.dwgs), cur = dw.find((d) => d.id === sel) || dw[0];
  const get = (d: any) => download(d.storage_path, d.file_name).catch((e) => toast(e.message));
  const open = r.reqs.filter((x) => x.status !== 'done').length;
  return <div ref={ref} className="fp-2 r">
    <section className="card"><div className="pj-sc" tabIndex={0} aria-label="요청 · 공지 · 도면 목록">
      <h2>본사 요청 {open}건</h2>{r.reqs.map((x) => <Ask key={x.id} x={x} r={r} can={canEdit || x.to_user === profile!.id} />)}{!r.reqs.length && <span className="sub">받은 요청이 없습니다.</span>}
      <Head t="공지"><Link to={'/projects/' + r.pid}>프로젝트 기록 ›</Link></Head>{notes?.map((x) => <div key={x.id} className="fp-nt"><span className="muted">{dt(x.created_at)}</span><div className="pf-text">{x.text}</div></div>)}{notes && !notes.length && <span className="sub">올라온 공지가 없습니다.</span>}
      <h2>도면 {dw.length}장</h2>{dw.map((d) => <button key={d.id} className={'rc-file' + (d.id === cur?.id ? ' on' : '')} aria-pressed={d.id === cur?.id} onClick={() => setSel(d.id)}><i>{ext(d.file_name)}</i><span>{d.file_name}</span><small>v{d.version}</small></button>)}{!dw.length && <span className="sub">설계 · 계약서류에 설계도면을 올리면 여기 보입니다.</span>}
    </div></section>
    <section className="card fp-dw">{cur ? <><Head t={cur.file_name}><button className="btn sm" onClick={() => get(cur)}>내려받기</button></Head><div className="dv-view"><Preview key={cur.id} doc={cur} onGet={() => get(cur)} /></div></> : <div className="dv-none"><b>아직 도면이 없습니다</b><span className="sub">도면을 올리면 여기서 바로 볼 수 있습니다.</span></div>}</section>
  </div>;
}
