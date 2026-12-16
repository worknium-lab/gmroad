// 클라우드: 자료실 · 완료된 결재문서 · 프로젝트 서류 · 회계/세무자료를 폴더로 모아 보기
//   주소: ?at=library/홍보자료 · project/2026/{id}/계약서류 · finance/매입, ?type=subcontract 이면 그 공사 구분의 프로젝트만
import { ReactNode, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { q, sb, BUCKET } from '../../lib/supabase';
import { useAuth } from '../../lib/auth';
import { DOC, WORK_TYPE, dt } from '../../lib/format';
import { download, upload } from '../../lib/files';
import { FOLDERS, kb, spaceDownload } from '../../lib/space';
import { listApprovals } from '../../lib/approval';
import { useLoad, useToast, Loading, ErrorBox, Empty, FileDrop } from '../../lib/ui';
import { Badge, FileDetail, Upload } from './Library';

const LIB = FOLDERS.filter((f) => f !== '양식함');
const APPROVED = '전자결재문서(완료)';
const FIN = ['매입', '매출'];
const NAMES: Record<string, string> = { library: '자료실', project: '프로젝트', finance: '회계/세무자료' };

type Row = { id: string; name: string; note?: string; file?: string; size?: number | null; at: string; by?: string; get?: () => Promise<any>; del?: () => Promise<any>; to?: string; open?: () => void };
type Proj = { id: string; name: string; client?: string; company_id: string; work_type?: string | null; start_date?: string | null; created_at: string };
const yearOf = (p: Proj) => (p.start_date || p.created_at).slice(0, 4);

export default function Cloud() {
  const { company, profile } = useAuth();
  const [sp] = useSearchParams();
  const type = WORK_TYPE[sp.get('type') || ''] ? sp.get('type')! : '';
  const at = (sp.get('at') || (type ? 'project' : '')).split('/').filter(Boolean);
  const href = (...p: string[]) => '/space/cloud?' + new URLSearchParams({ ...(type ? { type } : {}), ...(p.length ? { at: p.join('/') } : {}) });
  const base = useLoad(async () => {
    const [ps, fin] = await Promise.all([
      q<Proj[]>(sb.from('projects').select('id, name, client, company_id, work_type, start_date, created_at').order('start_date', { ascending: false, nullsFirst: false })),
      profile?.company_id ? q<boolean>(sb.rpc('can_finance', { c: profile.company_id })) : false]);
    return { ps, fin };
  }, []);
  if (base.loading && !base.data) return <Loading />;
  if (base.error) return <ErrorBox msg={base.error} />;
  const ps = base.data!.ps.filter((p) => (company === 'all' || p.company_id === company) && (!type || p.work_type === type));
  const years = [...new Set(ps.map(yearOf))].sort().reverse();
  const [area, a, b, c] = at;
  const proj = area === 'project' && b ? ps.find((p) => p.id === b) : undefined;
  const crumbs = at.map((x, i) => ({ label: i === 0 ? NAMES[x] || x : area === 'project' && i === 1 ? x + '년' : area === 'project' && i === 2 ? proj?.name || '프로젝트' : x, to: href(...at.slice(0, i + 1)) }));

  let body: ReactNode = <Empty>없는 폴더이거나 볼 수 있는 권한이 없습니다.</Empty>;
  const yearFolders = <Folders items={years.map((y) => ({ name: y + '년', to: href('project', y), note: `프로젝트 ${ps.filter((p) => yearOf(p) === y).length}개` }))} empty="볼 수 있는 프로젝트가 없습니다." />;
  if (!area) body = <>
    <Area title="자료실" to={href('library')}><Folders items={[...LIB, APPROVED].map((x) => ({ name: x, to: href('library', x) }))} /></Area>
    <Area title="프로젝트" to={href('project')}>{yearFolders}</Area>
    {base.data!.fin && <Area title="회계/세무자료" to={href('finance')} note="관리팀 · 대표이사만 보임"><Folders items={FIN.map((x) => ({ name: x, to: href('finance', x) }))} /></Area>}
  </>;
  else if (area === 'library' && !a) body = <Folders items={[...LIB, APPROVED].map((x) => ({ name: x, to: href('library', x) }))} />;
  else if (area === 'library' && a === APPROVED) body = <ApprovedDocs />;
  else if (area === 'library' && (LIB as string[]).includes(a)) body = <LibraryFolder key={a} folder={a} />;
  else if (area === 'project' && !a) body = yearFolders;
  else if (area === 'project' && a && !b) body = <Folders items={ps.filter((p) => yearOf(p) === a).map((p) => ({ name: p.name, to: href('project', a, p.id), note: [p.work_type && WORK_TYPE[p.work_type], p.client].filter(Boolean).join(' · ') }))} empty="이 해의 프로젝트가 없습니다." />;
  else if (proj) body = <ProjectFolder key={proj.id} p={proj} folder={c} to={(f) => href('project', a, proj.id, f)} />;
  else if (area === 'finance' && base.data!.fin && !a) body = <Folders items={FIN.map((x) => ({ name: x, to: href('finance', x) }))} />;
  else if (area === 'finance' && base.data!.fin && FIN.includes(a)) body = <FinanceFolder key={a} folder={a} />;

  return (<>
    <h1>클라우드{type && ' · ' + WORK_TYPE[type]}</h1>
    {at.length > 0 && <nav className="crumb" aria-label="폴더 위치">{!type && <><Link to={href()}>클라우드</Link> › </>}{crumbs.map((x, i) => <span key={x.to}>{i > 0 && ' › '}{i < crumbs.length - 1 ? <Link to={x.to}>{x.label}</Link> : <b>{x.label}</b>}</span>)}</nav>}
    {body}
  </>);
}

function Area({ title, to, note, children }: { title: string; to: string; note?: string; children: ReactNode }) {
  return <section className="card"><div className="card-h"><h2><Link to={to} style={{ color: 'inherit', textDecoration: 'none' }}>{title}</Link></h2>{note && <span className="pill orange">{note}</span>}</div>{children}</section>;
}
function Folders({ items, empty }: { items: { name: string; to: string; note?: string }[]; empty?: string }) {
  if (!items.length) return <Empty>{empty || '폴더가 없습니다.'}</Empty>;
  return <div className="folders">{items.map((x) => <Link key={x.to} to={x.to} className="folder"><svg width="30" height="24" viewBox="0 0 30 24" aria-hidden="true"><path d="M2 4a2 2 0 0 1 2-2h8l3 3h11a2 2 0 0 1 2 2v13a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2z" fill="#F0A35E" /></svg><span><b>{x.name}</b>{x.note && <small>{x.note}</small>}</span></Link>)}</div>;
}

function Files({ rows, empty, reload }: { rows: Row[]; empty?: string; reload?: () => void }) {
  const toast = useToast();
  const [find, setFind] = useState('');
  const w = find.trim().toLowerCase();
  const list = rows.filter((r) => !w || (r.name + (r.file || '') + (r.note || '')).toLowerCase().includes(w));
  const del = async (r: Row) => { if (!confirm(`'${r.name}'을(를) 지울까요? 되돌릴 수 없습니다.`)) return; try { await r.del!(); toast('지웠습니다'); reload?.(); } catch (e: any) { toast(e.message); } };
  if (!rows.length) return <Empty>{empty || '자료가 없습니다.'}</Empty>;
  return (<>
    <input className="input" type="search" style={{ maxWidth: 300 }} placeholder="이 폴더에서 찾기" aria-label="이 폴더에서 찾기" value={find} onChange={(e) => setFind(e.target.value)} />
    <section className="card flat"><div className="tbl-wrap"><table className="tbl" style={{ minWidth: 560 }}>
      <thead><tr><th style={{ width: 64 }}></th><th>이름</th><th>올린 사람</th><th>날짜</th><th></th></tr></thead>
      <tbody>{list.map((r) => <tr key={r.id}>
        <td>{r.file && <Badge n={r.file} />}</td>
        <td>{r.to ? <Link to={r.to}><b>{r.name}</b></Link> : r.open ? <button className="link" style={{ textAlign: 'left' }} onClick={r.open}><b>{r.name}</b></button> : <b>{r.name}</b>}
          <div className="muted">{[r.note, r.file !== r.name && r.file, kb(r.size)].filter(Boolean).join(' · ')}</div></td>
        <td className="nw">{r.by || '-'}</td><td className="nw">{r.at.slice(0, 4)}. {dt(r.at)}</td>
        <td className="r nw">{r.get && <button className="btn sm" onClick={() => r.get!().catch((e) => toast(e.message))}>받기</button>}{r.del && <button className="btn sm" style={{ marginLeft: 4 }} onClick={() => del(r)}>지우기</button>}</td>
      </tr>)}</tbody></table></div></section>
    {!list.length && <Empty>찾는 자료가 없습니다.</Empty>}
  </>);
}

/* ---------- 자료실 (원본은 자료실과 같음) ---------- */
function LibraryFolder({ folder }: { folder: string }) {
  const { company, companies, canEdit } = useAuth();
  const toast = useToast();
  const [up, setUp] = useState(false);
  const [sel, setSel] = useState<any>(null);
  const { data, loading, error, reload } = useLoad(() => q<any[]>(sb.from('library_files').select('*, profiles:uploaded_by(name, username)').eq('folder', folder).order('created_at', { ascending: false })), []);
  if (loading && !data) return <Loading />;
  if (error) return <ErrorBox msg={error} />;
  const get = (f: any) => spaceDownload(f.path, f.file_name);
  const coName = (id?: string) => (id ? companies.find((c) => c.id === id)?.name : '공통') || '';
  const rows: Row[] = data!.filter((f) => f.is_latest && (company === 'all' || !f.company_id || f.company_id === company))
    .map((f) => ({ id: f.id, name: f.title, note: [f.subfolder, `v${f.version}`].filter(Boolean).join(' · '), file: f.file_name, size: f.size_bytes, at: f.created_at, by: f.profiles?.name || f.profiles?.username, get: () => get(f), open: () => setSel(f) }));
  return (<>
    {canEdit && <div><button className="btn pri" onClick={() => setUp(true)}>자료 올리기</button></div>}
    <Files rows={rows} />
    {sel && <FileDetail f={sel} versions={data!.filter((f) => f.title.toLowerCase() === sel.title.toLowerCase() && (f.company_id || '') === (sel.company_id || '')).sort((x, y) => y.version - x.version)} coName={coName} onClose={() => setSel(null)} onChange={reload} onDownload={(f) => get(f).catch((e) => toast(e.message))} />}
    {up && <Upload onClose={() => setUp(false)} onDone={() => { setUp(false); reload(); }} defFolder={folder} defSub="" />}
  </>);
}
function ApprovedDocs() {
  const { data, loading, error } = useLoad(listApprovals, []);
  if (loading && !data) return <Loading />;
  if (error) return <ErrorBox msg={error} />;
  return (<>
    <span className="muted">결재가 끝난 문서 중 내가 올렸거나 결재 · 참조한 것만 보입니다. 제목을 누르면 문서가 열리고, 거기서 인쇄 · PDF 저장을 할 수 있습니다.</span>
    <Files rows={data!.filter((a) => a.status === 'approved').map((a) => ({ id: a.id, name: a.title, note: [a.doc_type, a.doc_no, a.files.length ? `첨부 ${a.files.length}개` : ''].filter(Boolean).join(' · '), at: a.completed_at || a.created_at, by: a.drafter_name, to: '/space/approval/' + a.id }))} empty="완료된 결재문서가 없습니다." />
  </>);
}

/* ---------- 올리기 칸 (프로젝트 기타 자료 · 회계/세무자료) ---------- */
function Drop({ dir, folder, row, onDone }: { dir: string; folder: string; row: any; onDone: () => void }) {
  const toast = useToast();
  const [busy, setBusy] = useState('');
  const go = async (fs: File[]) => {
    if (busy || !fs.length) return;
    let n = 0;
    try {
      for (const f of fs) {
        setBusy(`올리는 중… ${n + 1} / ${fs.length}`);
        const r = await upload(dir, folder, f);
        try { await q(sb.from('cloud_files').insert({ ...row, path: r.path, file_name: f.name, size_bytes: r.size, mime: f.type || null })); }
        catch (e) { await sb.storage.from(BUCKET).remove([r.path]); throw e; }
        n++;
      }
      toast(`${n}개 올렸습니다`);
    } catch (e: any) { toast(`올리기 실패${n ? ` (${n}개는 올라감)` : ''}: ${e.message}`); }
    setBusy(''); onDone();
  };
  return <FileDrop multiple label={busy || '파일을 끌어다 놓거나 눌러서 올리기 (한 개 200MB까지)'} onFiles={go} />;
}
const CF = '*, profiles:uploaded_by(name, username)';
const cloudRow = (f: any, canDel: boolean): Row => ({ id: f.id, name: f.file_name, file: f.file_name, size: f.size_bytes, at: f.created_at, by: f.profiles?.name || f.profiles?.username, get: () => download(f.path, f.file_name),
  del: canDel ? async () => { const { error } = await sb.storage.from(BUCKET).remove([f.path]); if (error) throw new Error(error.message); await q(sb.from('cloud_files').delete().eq('id', f.id)); } : undefined });

/* ---------- 프로젝트 ---------- */
function ProjectFolder({ p, folder, to }: { p: Proj; folder?: string; to: (f: string) => string }) {
  const { canEdit, profile } = useAuth();
  const sub = p.work_type === 'subcontract';
  const { data, loading, error, reload } = useLoad(async () => {
    const [docs, boq, photos, etc] = await Promise.all([
      q<any[]>(sb.from('documents').select('*, profiles:uploaded_by(name, username)').eq('project_id', p.id).order('created_at', { ascending: false })),
      q<any[]>(sb.from('boq_revisions').select('id, title, file_name, storage_path, created_at').eq('project_id', p.id).order('created_at', { ascending: false })),
      q<any[]>(sb.from('photos').select('id, kind, memo, storage_path, taken_at').eq('project_id', p.id).order('taken_at', { ascending: false }).limit(300)),
      q<any[]>(sb.from('cloud_files').select(CF).eq('project_id', p.id).order('created_at', { ascending: false }))]);
    return { docs, boq, photos, etc };
  }, []);
  if (loading && !data) return <Loading />;
  if (error) return <ErrorBox msg={error} />;
  const d = data!;
  const doc = (f: (c: string) => boolean): Row[] => d.docs.filter((x) => f(x.category)).map((x) => ({ id: x.id, name: x.title, note: [x.subcategory || DOC[x.category], `v${x.version}`].join(' · '), file: x.file_name, size: x.size_bytes, at: x.created_at, by: x.profiles?.name || x.profiles?.username, get: () => download(x.storage_path, x.file_name) }));
  const con = doc((c) => c === 'construction');
  const all: { name: string; rows: Row[]; go?: [string, string] }[] = [
    { name: '설계도서', rows: doc((c) => c !== 'contract' && c !== 'construction'), go: [`/projects/${p.id}/docs`, '설계도서 올리기'] },
    { name: sub ? '하도급 서류' : '계약서류', rows: doc((c) => c === 'contract'), go: [`/projects/${p.id}/docs`, '서류 올리기'] },
    ...(sub && !con.length ? [] : [{ name: '공사서류', rows: con, go: sub ? undefined : [`/projects/${p.id}/construction`, '공사서류 올리기'] as [string, string] }]),
    { name: '내역서', rows: d.boq.map((x) => ({ id: x.id, name: x.title, file: x.file_name, at: x.created_at, get: () => download(x.storage_path, x.file_name) })), go: [`/projects/${p.id}/boq`, '내역서 열기'] },
    { name: '현장 사진', rows: d.photos.map((x) => ({ id: x.id, name: x.memo || x.kind, note: x.kind, at: x.taken_at, file: 'photo.jpg', get: () => download(x.storage_path, `${x.taken_at.slice(0, 10)}_${x.kind}.jpg`) })), go: [`/photos/${p.id}`, '사진관리 열기'] },
    { name: '기타 자료', rows: d.etc.map((x) => cloudRow(x, canEdit)) },
  ];
  if (!folder) return <Folders items={all.map((x) => ({ name: x.name, to: to(x.name), note: `${x.rows.length}${x.name === '현장 사진' && x.rows.length === 300 ? '개 이상' : '개'}` }))} />;
  const f = all.find((x) => x.name === folder);
  if (!f) return <Empty>없는 폴더입니다.</Empty>;
  return (<>
    {f.go && profile?.role !== 'field' && <div><Link className="btn" to={f.go[0]}>{f.go[1]} ›</Link></div>}
    {folder === '현장 사진' && f.rows.length === 300 && <span className="muted">최근 300장만 보입니다. 전체는 사진관리에서 볼 수 있습니다.</span>}
    {folder === '기타 자료' && profile?.role !== 'viewer' && <Drop dir={p.id} folder="cloud" row={{ area: 'project', project_id: p.id, folder: '기타 자료' }} onDone={reload} />}
    <Files rows={f.rows} reload={reload} />
  </>);
}

/* ---------- 회계/세무자료 ---------- */
function FinanceFolder({ folder }: { folder: string }) {
  const { profile } = useAuth();
  const { data, loading, error, reload } = useLoad(() => q<any[]>(sb.from('cloud_files').select(CF).eq('area', 'finance').eq('folder', folder).order('created_at', { ascending: false })), []);
  if (loading && !data) return <Loading />;
  if (error) return <ErrorBox msg={error} />;
  return (<>
    <span className="muted">우리 회사 관리팀과 대표이사만 볼 수 있습니다.</span>
    <Drop dir="finance" folder={profile!.id} row={{ area: 'finance', company_id: profile!.company_id, folder }} onDone={reload} />
    <Files rows={data!.map((x) => cloudRow(x, true))} reload={reload} />
  </>);
}
