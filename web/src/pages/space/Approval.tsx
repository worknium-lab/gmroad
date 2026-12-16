// 전자결재: 목록 · 문서 보기(승인 · 전결 · 반려) · 작성 · 설정(결재선 · 대결 · 전결 권한)
import { ReactNode, useEffect, useState } from 'react';
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { q, sb } from '../../lib/supabase';
import { useAuth } from '../../lib/auth';
import { dt, today, won } from '../../lib/format';
import { download, upload } from '../../lib/files';
import { useLoad, useSigned, useToast, Loading, ErrorBox, Pill, Empty, FileDrop } from '../../lib/ui';
import { AP_STATUS, Approval, DocFile, DocType, LEAVE, PAY, Person, Pick, TYPES, TYPE_NOTE, boxes, current, facts, firstLine, getApproval, inbox, listApprovals, pName, pTitle, people, printApproval } from '../../lib/approval';

const home = '/space/approval';
const int = (s: any) => Math.trunc(Number(String(s ?? '').replace(/\D/g, '')) || 0);
const comma = (n: any) => (int(n) ? int(n).toLocaleString('ko-KR') : '');
const Status = ({ a }: { a: Approval }) => <Pill c={AP_STATUS[a.status][1]}>{AP_STATUS[a.status][0]}</Pill>;

/** 결재 문서 표 (전자결재 목록 · 인사정보 › 내 문서함) */
export function ApprovalTable({ rows }: { rows: Approval[] }) {
  const nav = useNavigate();
  return (
      <section className="card flat"><div className="tbl-wrap"><table className="tbl" style={{ minWidth: 820 }}>
        <thead><tr><th>상태</th><th>종류 · 번호</th><th>제목</th><th>기안자</th><th className="r">금액</th><th>지금 차례</th><th>올린 때</th></tr></thead>
        <tbody>{rows.map((a) => { const to = a.status === 'draft' ? `${home}/${a.id}/edit` : `${home}/${a.id}`; const c = current(a); return (
          <tr key={a.id} className="click" onClick={() => nav(to)}><td><Status a={a} /></td><td className="nw">{a.doc_type}<div className="muted">{a.doc_no || '-'}</div></td>
            <td><Link to={to} onClick={(e) => e.stopPropagation()}><b>{a.title}</b></Link></td><td>{a.drafter_name}</td><td className="r">{a.amount ? won(a.amount) : '-'}</td>
            <td>{c ? `${c.label} ${c.user_name}` : '-'}</td><td className="nw">{a.submitted_at ? dt(a.submitted_at) : '-'}</td></tr>); })}</tbody>
      </table></div></section>);
}

/* ---------- 목록 ---------- */
const TABS = [['todo', '결재할 문서'], ['mine', '내가 올린 문서'], ['ref', '참조 · 결재한 문서'], ['done', '완료 문서']] as const;
export function ApprovalList() {
  const { profile } = useAuth();
  const [sp, setSp] = useSearchParams();
  const [type, setType] = useState('');
  const [find, setFind] = useState('');
  const data = useLoad(async () => { const [list, todo] = await Promise.all([listApprovals(), inbox()]); return { list, todo: new Set(todo) }; }, []);
  if (data.loading && !data.data) return <Loading />;
  if (data.error) return <ErrorBox msg={data.error} />;
  const { list, todo } = data.data!; const me = profile!.id;
  const tab = TABS.find(([k]) => k === sp.get('tab'))?.[0] || (todo.size ? 'todo' : 'mine');
  const over = (a: Approval) => a.status === 'approved' || a.status === 'rejected';
  const inTab = (k: string, a: Approval) => k === 'todo' ? todo.has(a.id) : k === 'mine' ? a.drafter_id === me : k === 'ref' ? a.drafter_id !== me && !todo.has(a.id) && !over(a) : over(a);
  const w = find.replace(/\s/g, '');
  const rows = list.filter((a) => inTab(tab, a) && (!type || a.doc_type === type) && (!w || (a.title + a.drafter_name + (a.doc_no || '')).replace(/\s/g, '').includes(w)));
  return (<>
    <div className="row between"><h1>전자결재</h1><div className="row"><Link className="btn" to={home + '/settings'}>결재 설정</Link>
      <Link className="btn pri" to={home + '/new'}>+ 문서작성</Link></div></div>
    <div className="subtabs" role="tablist" aria-label="결재 문서함">{TABS.map(([k, l]) => <button key={k} role="tab" aria-selected={tab === k} className={tab === k ? 'on' : ''} onClick={() => setSp({ tab: k }, { replace: true })}>{l} {list.filter((a) => inTab(k, a)).length}</button>)}</div>
    <div className="row"><select className="input" style={{ width: 150 }} aria-label="문서 종류" value={type} onChange={(e) => setType(e.target.value)}><option value="">종류 전체</option>{TYPES.map((t) => <option key={t}>{t}</option>)}</select>
      <input className="input" type="search" style={{ flex: '0 1 300px' }} placeholder="제목 · 기안자 · 문서번호 검색" aria-label="문서 찾기" value={find} onChange={(e) => setFind(e.target.value)} /></div>
    {!rows.length ? <Empty>{tab === 'todo' ? '결재할 문서가 없습니다.' : '문서가 없습니다.'}</Empty> :
      <ApprovalTable rows={rows} />}
  </>);
}

/* ---------- 문서 보기 ---------- */
export function ApprovalView() {
  const { id = '' } = useParams();
  const { profile, companies, reload: reloadMe } = useAuth();
  const toast = useToast(); const nav = useNavigate();
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);
  const data = useLoad(async () => {
    const [a, todo, fin, ps] = await Promise.all([getApproval(id), inbox(), q<any[]>(sb.from('approval_finalizers').select('doc_type').eq('user_id', profile!.id)), people(profile?.company_id)]);
    return { a, mine: todo.includes(a.id), fin: fin.some((f) => f.doc_type === a.doc_type), ps };
  }, [id]);
  const bs = data.data ? boxes(data.data.a) : [];
  const urls = useSigned(bs.map((b) => b.stamp));
  if (data.loading && !data.data) return <Loading />;
  if (data.error) return <><Link to={home}>‹ 전자결재</Link><ErrorBox msg={/single|0 rows|coerce/i.test(data.error) ? '문서가 없거나 볼 수 있는 권한이 없습니다.' : data.error} /></>;
  const { a, mine, fin, ps } = data.data!;
  const step = current(a); const proxy = mine && step?.user_id !== profile!.id; const last = step?.seq === a.approval_steps.length;
  const own = a.drafter_id === profile!.id;
  const items: any[] = a.doc_type === '지출결의서' ? a.body?.items || [] : [];
  const call = async (fn: () => PromiseLike<any>, ok: string) => { setBusy(true); try { await q(fn()); toast(ok); setNote(''); await data.reload(); window.dispatchEvent(new Event('gm-approval')); } catch (e: any) { toast(e.message); await data.reload(); } setBusy(false); };
  const act = (action: 'approve' | 'final' | 'reject') => {
    if (action === 'reject' && !note.trim()) return toast('반려 사유를 넣어 주세요');
    if (action === 'final' && !confirm('전결로 처리할까요? 뒤 결재자의 결재 없이 바로 승인 완료됩니다.')) return;
    if (action === 'reject' && !confirm('이 문서를 반려할까요?')) return;
    call(() => sb.rpc('approval_act', { p_id: a.id, p_action: action, p_comment: note }), action === 'reject' ? '반려했습니다' : action === 'final' ? '전결로 승인했습니다' : '승인했습니다');
  };
  return (<>
    <div className="row between"><Link to={home}>‹ 전자결재</Link><div className="row">
      {own && a.status === 'pending' && a.approval_steps.every((s) => s.status === 'waiting') && <button className="btn" disabled={busy} onClick={() => confirm('회수해서 작성 중으로 돌릴까요?') && call(() => sb.rpc('approval_withdraw', { p_id: a.id }), '회수했습니다')}>회수</button>}
      {own && a.status === 'draft' && <Link className="btn pri" to={`${home}/${a.id}/edit`}>이어서 쓰기</Link>}
      {own && a.status === 'rejected' && <Link className="btn pri" to={`${home}/new?from=${a.id}`}>고쳐서 다시 올리기</Link>}
      <button className="btn" onClick={() => { if (!printApproval(a, urls, companies.find((c) => c.id === profile?.company_id)?.name || '')) toast('팝업이 막혀 있습니다. 팝업을 허용해 주세요'); }}>인쇄 · PDF</button></div></div>
    {mine && <section className="card" style={{ borderLeft: '4px solid var(--blue)' }}>
      <h2>{proxy ? `${step!.user_name} 님 대신 결재합니다 (대결)` : '내 결재 차례입니다'}</h2>
      {!profile?.stamp_path && <span className="sub">등록된 도장이 없어 이름으로 표시됩니다. <Link to="/me" onClick={() => reloadMe()}>인사정보에서 도장 등록 ›</Link></span>}
      <textarea className="input" rows={2} aria-label="결재 의견" placeholder="의견 (반려할 때는 꼭 넣어 주세요)" value={note} onChange={(e) => setNote(e.target.value)} />
      <div className="row"><button className="btn pri" disabled={busy} onClick={() => act('approve')}>승인</button>
        {fin && !proxy && !last && <button className="btn" disabled={busy} onClick={() => act('final')}>전결</button>}
        <button className="btn" style={{ color: 'var(--red)' }} disabled={busy} onClick={() => act('reject')}>반려</button></div>
    </section>}
    <section className="card">
      <div className="row between" style={{ alignItems: 'flex-start' }}>
        <div style={{ flex: '1 1 260px', display: 'flex', flexDirection: 'column', gap: 6 }}><div className="row"><Status a={a} /><span className="muted">{a.doc_type} · {a.doc_no || '번호 없음'}</span></div><h1 style={{ fontSize: 22 }}>{a.title}</h1>
          <span className="sub">{[a.drafter_dept, a.drafter_name, a.drafter_rank].filter(Boolean).join(' · ')}{a.submitted_at && ' · ' + dt(a.submitted_at)}</span>
          {a.prev_id && <Link to={`${home}/${a.prev_id}`}>반려된 앞 문서 보기 ›</Link>}</div>
        <div className="ap-wrap"><table className="ap-box" aria-label="결재란"><tbody>
          <tr>{bs.map((b, i) => <th key={i}>{b.label}</th>)}</tr>
          <tr>{bs.map((b, i) => <td key={i} className="s">{b.off ? '／' : b.stamp && urls[b.stamp] ? <img src={urls[b.stamp]} alt={b.name + ' 도장'} /> : b.when ? <b>{b.name}</b> : ''}{b.tag && <small style={b.tag === '반려' ? { color: 'var(--red)' } : undefined}>{b.tag}</small>}</td>)}</tr>
          <tr>{bs.map((b, i) => <td key={i}><small>{b.name}</small><small>{b.when || '-'}</small></td>)}</tr>
        </tbody></table></div>
      </div>
      <div className="tbl-wrap"><table className="tbl"><tbody>{facts(a).map(([k, v]) => <tr key={k}><th style={{ width: 110 }}>{k}</th><td style={{ whiteSpace: 'pre-line', overflowWrap: 'anywhere' }}>{v}</td></tr>)}</tbody></table></div>
      {items.length > 0 && <div className="tbl-wrap"><table className="tbl"><thead><tr><th>항목</th><th className="r">금액</th><th>비고</th></tr></thead><tbody>{items.map((x, i) => <tr key={i}><td>{x.name}</td><td className="r">{won(x.amount)}</td><td>{x.note || ''}</td></tr>)}</tbody>
        <tfoot><tr><td>합계</td><td className="r">{won(a.amount)}원</td><td /></tr></tfoot></table></div>}
      {a.files.map((f) => <div key={f.path} className="row between" style={{ borderTop: '1px solid var(--line-2)', paddingTop: 8 }}><span>첨부 · {f.name}</span><button className="btn sm" onClick={() => download(f.path, f.name).catch((e) => toast(e.message))}>받기</button></div>)}
      {a.cc.length > 0 && <span className="muted">참조: {a.cc.map((c) => pName(ps.find((p) => p.id === c)) || '(퇴사 · 중지)').join(', ')}</span>}
    </section>
    {a.approval_steps.some((s) => s.comment) && <section className="card"><h2>결재 의견</h2>{a.approval_steps.filter((s) => s.comment).map((s) => <div key={s.id} style={{ borderTop: '1px solid var(--line-2)', paddingTop: 8 }}><b>{s.label} {s.acted_name}</b> {s.status === 'rejected' && <Pill c="red">반려</Pill>} <span className="muted">{dt(s.acted_at)}</span><div style={{ whiteSpace: 'pre-line' }}>{s.comment}</div></div>)}</section>}
  </>);
}

/* ---------- 결재선 고르기 (작성 · 설정 같이 씀) ---------- */
function LinePicker({ ps, me, value, onChange }: { ps: Person[]; me: string; value: Pick[]; onChange: (v: Pick[]) => void }) {
  const set = (i: number, p: Partial<Pick>) => onChange(value.map((x, j) => (j === i ? { ...x, ...p } : x)));
  return (<>
    {value.map((s, i) => <div key={i} className="row" style={{ flexWrap: 'nowrap' }}>
      <span className="muted" style={{ width: 16 }}>{i + 1}</span>
      <input className="input" style={{ width: 110, flex: 'none' }} aria-label={`${i + 1}번째 결재 칸 이름`} list="ap-labels" value={s.label} onChange={(e) => set(i, { label: e.target.value })} />
      <select className="input" style={{ minWidth: 0 }} aria-label={`${i + 1}번째 결재자`} value={s.user_id} onChange={(e) => set(i, { user_id: e.target.value })}><option value="">결재자 고르기</option>
        {ps.filter((p) => p.id !== me && (p.id === s.user_id || !value.some((x) => x.user_id === p.id))).map((p) => <option key={p.id} value={p.id}>{pTitle(p)}</option>)}</select>
      <button className="btn sm" aria-label={`${i + 1}번째 결재자 빼기`} onClick={() => onChange(value.filter((_, j) => j !== i))}>✕</button></div>)}
    <datalist id="ap-labels">{['이사', '대표이사', '부장', '팀장', '소장'].map((x) => <option key={x} value={x} />)}</datalist>
    {value.length < 4 && <button className="btn sm" style={{ alignSelf: 'flex-start' }} onClick={() => onChange([...value, { label: '', user_id: '' }])}>+ 결재자 추가</button>}
  </>);
}
type Line = { id: string; name: string; steps: Pick[]; is_default: boolean };
const loadLines = () => q<Line[]>(sb.from('approval_lines').select('*').order('created_at'));
async function saveLine(name: string, steps: Pick[], def: boolean, uid: string) {
  if (def) await q(sb.from('approval_lines').update({ is_default: false }).eq('user_id', uid).eq('is_default', true));
  await q(sb.from('approval_lines').upsert({ user_id: uid, name, steps, is_default: def }, { onConflict: 'user_id,name' }));
}

/* ---------- 작성 ---------- */
export function ApprovalEdit() {
  const { id } = useParams(); const [sp] = useSearchParams();
  return id || sp.get('from') || TYPES.some((x) => x === sp.get('type')) ? <EditPage /> : <PickType />;
}
/** 문서작성: 양식 고르기 */
function PickType() {
  return (<>
    <div><Link to={home}>‹ 전자결재</Link><h1>문서작성</h1><p className="sub" style={{ margin: '4px 0 0' }}>쓸 양식을 고르세요.</p></div>
    <div className="folders">{TYPES.map((t) => <Link key={t} className="folder" to={`${home}/new?type=${t}`}><span><b>{t}</b><span className="muted" style={{ display: 'block' }}>{TYPE_NOTE[t]}</span></span></Link>)}</div>
  </>);
}
function EditPage() {
  const { id } = useParams(); const [sp] = useSearchParams();
  const { profile } = useAuth(); const from = sp.get('from');
  const t = TYPES.find((x) => x === sp.get('type')) || '기안서';
  const data = useLoad(async () => {
    const [src, ps, lines, projects] = await Promise.all([id || from ? getApproval((id || from)!) : null, people(profile?.company_id), loadLines(), q<any[]>(sb.from('projects').select('id, name').order('name'))]);
    return { src, ps, lines, projects };
  }, [id, from, t]);
  if (data.loading) return <Loading />;
  if (data.error) return <ErrorBox msg={data.error} />;
  if (id && data.data!.src?.status !== 'draft') return <Empty>이미 올린 문서는 고칠 수 없습니다. <Link to={`${home}/${id}`}>문서 보기</Link></Empty>;
  return <Editor key={(id || from || '') + t} {...data.data!} id={id} type={data.data!.src?.doc_type || t} prev={from || data.data!.src?.prev_id || null} />;
}
function Editor({ src, ps, lines: lines0, projects, id, type, prev }: { src: Approval | null; ps: Person[]; lines: Line[]; projects: any[]; id?: string; type: DocType; prev: string | null }) {
  const { profile } = useAuth(); const me = profile!.id;
  const toast = useToast(); const nav = useNavigate();
  const alive = (s: Pick[]) => s.map((x) => ({ label: x.label, user_id: ps.some((p) => p.id === x.user_id) ? x.user_id : '' }));
  const [title, setTitle] = useState(src?.title || '');
  const [b, setB] = useState<any>(src?.body || (type === '지출결의서' ? { method: PAY[0], on: today() } : type === '휴가신청서' ? { kind: LEAVE[0], from: '', to: '', days: '' } : {}));
  const [items, setItems] = useState<any[]>(src?.body?.items?.length ? src.body.items : [{ name: '', amount: 0, note: '' }]);
  const [amount, setAmount] = useState<any>(src?.amount || 0);
  const [project, setProject] = useState(src?.project_id || '');
  const [files, setFiles] = useState<DocFile[]>(src?.files || []);
  const [cc, setCc] = useState<string[]>((src?.cc || []).filter((c) => ps.some((p) => p.id === c)));
  const [lines, setLines] = useState(lines0);
  const def = lines0.find((l) => l.is_default);
  const [steps, setSteps] = useState<Pick[]>(src?.approval_steps.length ? alive(src.approval_steps.map((s) => ({ label: s.label, user_id: s.user_id || '' }))) : def ? alive(def.steps) : firstLine(ps, me));
  const [ln, setLn] = useState(''); const [ld, setLd] = useState(false);
  const [busy, setBusy] = useState('');
  const set = (p: any) => setB((x: any) => ({ ...x, ...p }));
  const total = items.reduce((s, x) => s + int(x.amount), 0);
  const leaveDays = (f: string, t: string, k: string) => {   // 주말을 뺀 날수 (공휴일은 직접 고침)
    if (!f || !t || t < f) return ''; if (k.includes('반차')) return '0.5';
    let n = 0; for (let d = new Date(f + 'T00:00:00Z'), e = new Date(t + 'T00:00:00Z'); d <= e; d.setUTCDate(d.getUTCDate() + 1)) if (d.getUTCDay() % 6) n++; return String(n);
  };
  const leave = (p: any) => { const n = { ...b, ...p }; if (n.kind.includes('반차') && n.from) n.to = n.from; n.days = leaveDays(n.from, n.to, n.kind); setB(n); };

  const addFiles = async (fs: File[]) => { if (busy) return; setBusy('file'); try { for (const f of fs) { const r = await upload('approval', me, f); setFiles((x) => [...x, { path: r.path, name: f.name, size: r.size }]); } } catch (e: any) { toast('올리기 실패: ' + e.message); } setBusy(''); };
  const save = async (submit: boolean) => {
    const name = title.trim() || (type === '휴가신청서' && b.from ? `${b.kind} ${b.from.slice(5).replace('-', '/')}${b.to !== b.from ? ' ~ ' + b.to.slice(5).replace('-', '/') : ''}` : '');
    if (!name) return toast('제목을 넣어 주세요');
    const picked = steps.filter((s) => s.user_id);
    if (submit) {
      if (!steps.length || picked.length < steps.length) return toast('결재자를 모두 골라 주세요. 필요 없는 칸은 ✕로 빼세요');
      if (type === '휴가신청서' && (!b.from || !b.to || b.to < b.from)) return toast('휴가 기간을 확인해 주세요');
      if (type === '지출결의서' && total <= 0) return toast('지출 항목과 금액을 넣어 주세요');
      if (type === '지출결의서' && items.some((x) => int(x.amount) && !x.name.trim())) return toast('금액이 있는 줄은 항목 이름을 넣어 주세요');
      if (type === '기안서' && !b.content?.trim()) return toast('기안 내용을 넣어 주세요');
      if (type === '품의서' && !b.content?.trim()) return toast('품의 내용을 넣어 주세요');
    }
    const body = type === '지출결의서' ? { ...b, items: items.filter((x) => x.name.trim() || int(x.amount)).map((x) => ({ name: x.name.trim(), amount: int(x.amount), note: x.note || '' })) } : b;
    setBusy('save');
    try {
      const r = await q<string>(sb.rpc('approval_save', { p_id: id || null, p_type: type, p_title: name, p_body: body, p_amount: type === '품의서' ? int(amount) || null : null, p_project: project || null, p_cc: cc, p_files: files, p_steps: picked, p_submit: submit, p_prev: id ? null : prev }));
      toast(submit ? '결재를 올렸습니다' : '임시 저장했습니다'); nav(submit ? `${home}/${r}` : `${home}?tab=mine`, { replace: true });
    } catch (e: any) { toast(e.message); }
    setBusy('');
  };
  const del = async () => { if (!confirm('작성 중인 이 문서를 지울까요?')) return; try { await q(sb.rpc('approval_delete', { p_id: id })); nav(`${home}?tab=mine`, { replace: true }); } catch (e: any) { toast(e.message); } };
  const keep = async () => {
    if (!ln.trim()) return toast('결재선 이름을 넣어 주세요'); if (!steps.length || steps.some((s) => !s.user_id)) return toast('결재자를 모두 고른 뒤 저장해 주세요');
    try { await saveLine(ln.trim(), steps, ld, me); setLines(await loadLines()); toast(`'${ln.trim()}' 결재선을 저장했습니다`); setLn(''); setLd(false); } catch (e: any) { toast(e.message); }
  };
  const F = (k: string, label: string, el: ReactNode, full = false) => <div className={'field' + (full ? ' full' : '')}><label htmlFor={'ap-' + k}>{label}</label>{el}</div>;
  const txt = (k: string, label: string, full = false, extra: any = {}) => F(k, label, <input id={'ap-' + k} className="input" value={b[k] || ''} onChange={(e) => set({ [k]: e.target.value })} {...extra} />, full);
  const area = (label: string, rows: number) => F('content', label, <textarea id="ap-content" className="input" rows={rows} value={b.content || ''} onChange={(e) => set({ content: e.target.value })} />, true);
  return (<>
    <div className="row between"><div><Link to={home}>‹ 전자결재</Link><h1>{type}</h1></div><div className="row">
      {id && !src?.doc_no && <button className="btn" onClick={del}>지우기</button>}<button className="btn" disabled={!!busy} onClick={() => save(false)}>임시 저장</button><button className="btn pri" disabled={!!busy} onClick={() => save(true)}>결재 올리기</button></div></div>
    {src?.status === 'rejected' && <div className="banner">반려 사유: {src.approval_steps.find((s) => s.status === 'rejected')?.comment}</div>}
    <div className="rgrid" style={{ '--cols': 'minmax(0, 1.5fr) minmax(0, 1fr)', alignItems: 'start' } as any}>
      <section className="card"><h2>내용</h2><div className="form-grid">
        {F('title', '제목', <input id="ap-title" className="input" value={title} placeholder={type === '휴가신청서' ? '비우면 휴가 종류와 날짜로 채웁니다' : ''} onChange={(e) => setTitle(e.target.value)} />, true)}
        {type === '기안서' && <>{area('기안 내용', 12)}{txt('to_dept', '수신 (선택)', false, { placeholder: '예: 관리팀' })}{txt('on', '시행일 (선택)', false, { type: 'date' })}</>}
        {type === '품의서' && <>{area('품의 내용', 10)}{F('amount', '금액 (원, 선택)', <input id="ap-amount" className="input num" inputMode="numeric" value={comma(amount)} onChange={(e) => setAmount(int(e.target.value))} />)}{txt('on', '시행일 (선택)', false, { type: 'date' })}</>}
        {type === '지출결의서' && <>{area('지출 목적', 3)}{txt('on', '지출일', false, { type: 'date' })}
          {F('method', '결제 방법', <select id="ap-method" className="input" value={b.method} onChange={(e) => set({ method: e.target.value })}>{PAY.map((x) => <option key={x}>{x}</option>)}</select>)}{txt('payee', '받는 곳 (거래처)')}{txt('account', '계좌 (은행 · 번호 · 예금주)')}</>}
        {type === '휴가신청서' && <>{F('kind', '휴가 종류', <select id="ap-kind" className="input" value={b.kind} onChange={(e) => leave({ kind: e.target.value })}>{LEAVE.map((x) => <option key={x}>{x}</option>)}</select>)}{txt('days', '날수 (주말 제외, 고칠 수 있음)', false, { inputMode: 'decimal' })}
          {txt('from', '시작일', false, { type: 'date', onChange: (e: any) => leave({ from: e.target.value }) })}{txt('to', '끝나는 날', false, { type: 'date', disabled: b.kind.includes('반차'), onChange: (e: any) => leave({ to: e.target.value }) })}
          {area('사유', 3)}{txt('handover', '업무 인수자')}{txt('contact', '비상 연락처', false, { type: 'tel' })}</>}
        {type !== '휴가신청서' && F('project', '관련 프로젝트 (선택)', <select id="ap-project" className="input" value={project} onChange={(e) => setProject(e.target.value)}><option value="">없음</option>{projects.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}</select>, true)}
      </div>
        {type === '지출결의서' && <><h3>지출 항목</h3>{items.map((x, i) => { const up = (p: any) => setItems(items.map((y, j) => (j === i ? { ...y, ...p } : y))); return (
          <div key={i} className="row" style={{ flexWrap: 'nowrap' }}><input className="input" style={{ flex: 2, minWidth: 0 }} aria-label={`항목 ${i + 1}`} placeholder="항목" value={x.name} onChange={(e) => up({ name: e.target.value })} />
            <input className="input num" style={{ flex: 1, minWidth: 0, textAlign: 'right' }} aria-label={`금액 ${i + 1}`} inputMode="numeric" placeholder="금액" value={comma(x.amount)} onChange={(e) => up({ amount: int(e.target.value) })} />
            <input className="input" style={{ flex: 1, minWidth: 0 }} aria-label={`비고 ${i + 1}`} placeholder="비고" value={x.note || ''} onChange={(e) => up({ note: e.target.value })} />
            <button className="btn sm" aria-label={`항목 ${i + 1} 빼기`} disabled={items.length === 1} onClick={() => setItems(items.filter((_, j) => j !== i))}>✕</button></div>); })}
          <div className="row between"><button className="btn sm" onClick={() => setItems([...items, { name: '', amount: 0, note: '' }])}>+ 항목 추가</button><b>합계 {won(total)}원</b></div></>}
        <h3>첨부</h3><FileDrop multiple label={busy === 'file' ? '올리는 중…' : '파일을 끌어다 놓거나 눌러서 고르세요'} onFiles={addFiles} />
        {files.map((f) => <div key={f.path} className="row between"><span>{f.name}</span><button className="link" aria-label={`${f.name} 빼기`} onClick={() => setFiles(files.filter((x) => x.path !== f.path))}>빼기</button></div>)}
      </section>
      <section className="card"><div className="card-h"><h2>결재선</h2>{lines.length > 0 && <select className="input" style={{ width: 170 }} aria-label="저장한 결재선" value="" onChange={(e) => { const l = lines.find((x) => x.id === e.target.value); if (l) setSteps(alive(l.steps)); }}><option value="">저장한 결재선</option>{lines.map((l) => <option key={l.id} value={l.id}>{l.name}{l.is_default ? ' (기본)' : ''}</option>)}</select>}</div>
        <div className="row"><span className="muted" style={{ width: 16 }}>0</span><b>담당</b><span>{profile?.name || profile?.username} (나)</span></div>
        <LinePicker ps={ps} me={me} value={steps} onChange={setSteps} />
        <div className="row" style={{ borderTop: '1px solid var(--line-2)', paddingTop: 10 }}><input className="input" style={{ flex: '1 1 130px', width: 'auto' }} aria-label="결재선 이름" placeholder="이 결재선 이름" value={ln} onChange={(e) => setLn(e.target.value)} />
          <label className="check"><input type="checkbox" checked={ld} onChange={(e) => setLd(e.target.checked)} />기본으로</label><button className="btn" onClick={keep}>결재선 저장</button></div>
        <h3>참조 (보기만)</h3>
        <select className="input" aria-label="참조할 사람" value="" onChange={(e) => e.target.value && setCc([...cc, e.target.value])}><option value="">참조할 사람 추가</option>{ps.filter((p) => p.id !== me && !cc.includes(p.id)).map((p) => <option key={p.id} value={p.id}>{pTitle(p)}</option>)}</select>
        <div className="row">{cc.map((c) => <button key={c} className="btn sm" aria-label={`${pName(ps.find((p) => p.id === c))} 참조 빼기`} onClick={() => setCc(cc.filter((x) => x !== c))}>{pName(ps.find((p) => p.id === c))} ✕</button>)}</div>
      </section>
    </div>
  </>);
}

/* ---------- 설정: 저장한 결재선 · 대결 · 전결 권한 ---------- */
export function ApprovalSettings() {
  const { profile, isAdmin, companies } = useAuth(); const me = profile!.id; const toast = useToast();
  const [co, setCo] = useState(profile?.company_id || companies[0]?.id || '');
  const data = useLoad(async () => { const [ps, lines, subs, fins] = await Promise.all([people(co), loadLines(), q<any[]>(sb.from('approval_substitutes').select('*').order('starts_on', { ascending: false })), q<any[]>(sb.from('approval_finalizers').select('*'))]); return { ps, lines, subs, fins }; }, [co]);
  const [s, setS] = useState({ user_id: me, substitute_id: '', starts_on: today(), ends_on: today(), reason: '' });
  const [line, setLine] = useState<{ name: string; steps: Pick[]; def: boolean } | null>(null);
  useEffect(() => { if (companies.length && !co) setCo(companies[0].id); }, [companies]);
  if (data.loading && !data.data) return <Loading />;
  if (data.error) return <ErrorBox msg={data.error} />;
  const { ps, lines, subs, fins } = data.data!; const nm = (x: string) => pName(ps.find((p) => p.id === x)) || '(다른 회사 · 중지)';
  const run = async (fn: () => PromiseLike<any>, ok: string) => { try { await fn(); toast(ok); await data.reload(); return true; } catch (e: any) { toast(e.message); return false; } };
  const addSub = () => {
    if (!s.substitute_id) return toast('대리인을 골라 주세요'); if (s.ends_on < s.starts_on) return toast('기간을 확인해 주세요');
    run(() => q(sb.from('approval_substitutes').insert({ ...s, reason: s.reason || null })), '대리인을 정했습니다');
  };
  const on = today();
  return (<>
    <div><Link to={home}>‹ 전자결재</Link><h1>결재 설정</h1></div>
    <section className="card"><div className="card-h"><h2>저장한 결재선</h2><button className="btn" onClick={() => setLine({ name: '', steps: firstLine(ps, me), def: !lines.length })}>+ 결재선 만들기</button></div>
      {lines.map((l) => <div key={l.id} className="row between" style={{ borderTop: '1px solid var(--line-2)', paddingTop: 8 }}><span><b>{l.name}</b> {l.is_default && <Pill c="blue">기본</Pill>}<div className="muted">담당 → {l.steps.map((x) => `${x.label} ${nm(x.user_id)}`).join(' → ')}</div></span>
        <span className="row">{!l.is_default && <button className="btn sm" onClick={() => run(() => saveLine(l.name, l.steps, true, me), '기본 결재선으로 정했습니다')}>기본으로</button>}<button className="btn sm" onClick={() => confirm(`'${l.name}' 결재선을 지울까요?`) && run(() => q(sb.from('approval_lines').delete().eq('id', l.id)), '지웠습니다')}>지우기</button></span></div>)}
      {!lines.length && !line && <span className="sub">저장한 결재선이 없습니다.</span>}
      {line && <div className="card" style={{ background: 'var(--bg)' }}><input className="input" aria-label="새 결재선 이름" placeholder="결재선 이름 (예: 기본)" value={line.name} onChange={(e) => setLine({ ...line, name: e.target.value })} />
        <LinePicker ps={ps} me={me} value={line.steps} onChange={(v) => setLine({ ...line, steps: v })} />
        <label className="check"><input type="checkbox" checked={line.def} onChange={(e) => setLine({ ...line, def: e.target.checked })} />새 문서에 기본으로 쓰기</label>
        <div className="row"><button className="btn pri" onClick={async () => { if (!line.name.trim() || !line.steps.length || line.steps.some((x) => !x.user_id)) return toast('이름과 결재자를 모두 넣어 주세요'); if (await run(() => saveLine(line.name.trim(), line.steps, line.def, me), '저장했습니다')) setLine(null); }}>저장</button><button className="btn" onClick={() => setLine(null)}>취소</button></div></div>}
    </section>
    <section className="card"><h2>대결 (부재 중 대리 결재)</h2><span className="sub">정한 기간에는 대리인도 결재할 수 있고, 결재란에 ‘대결’로 남습니다.</span>
      <div className="row">
        {isAdmin && <select className="input" style={{ width: 190 }} aria-label="자리를 비우는 사람" value={s.user_id} onChange={(e) => setS({ ...s, user_id: e.target.value })}>{!ps.some((p) => p.id === me) && <option value={me}>나</option>}{ps.map((p) => <option key={p.id} value={p.id}>{pName(p)}{p.id === me ? ' (나)' : ''}</option>)}</select>}
        <select className="input" style={{ width: 190 }} aria-label="대리인" value={s.substitute_id} onChange={(e) => setS({ ...s, substitute_id: e.target.value })}><option value="">대리인 고르기</option>{ps.filter((p) => p.id !== s.user_id).map((p) => <option key={p.id} value={p.id}>{pTitle(p)}</option>)}</select>
        <input className="input" type="date" style={{ width: 150 }} aria-label="대결 시작일" value={s.starts_on} onChange={(e) => setS({ ...s, starts_on: e.target.value })} /><input className="input" type="date" style={{ width: 150 }} aria-label="대결 마지막 날" value={s.ends_on} onChange={(e) => setS({ ...s, ends_on: e.target.value })} />
        <input className="input" style={{ flex: '1 1 140px', width: 'auto' }} aria-label="부재 사유" placeholder="사유 (선택)" value={s.reason} onChange={(e) => setS({ ...s, reason: e.target.value })} /><button className="btn pri" onClick={addSub}>정하기</button></div>
      {subs.map((x) => <div key={x.id} className="row between" style={{ borderTop: '1px solid var(--line-2)', paddingTop: 8 }}><span><b>{nm(x.user_id)} → {nm(x.substitute_id)}</b> {x.starts_on <= on && x.ends_on >= on ? <Pill c="green">지금 적용</Pill> : x.ends_on < on ? <Pill>지남</Pill> : <Pill c="orange">예정</Pill>}<div className="muted">{x.starts_on} ~ {x.ends_on}{x.reason && ' · ' + x.reason}</div></span>
        {(x.user_id === me || isAdmin) && <button className="btn sm" onClick={() => confirm('이 대결 설정을 지울까요?') && run(() => q(sb.from('approval_substitutes').delete().eq('id', x.id)), '지웠습니다')}>지우기</button>}</div>)}
    </section>
    {isAdmin && <section className="card"><h2>전결 권한 (관리자)</h2><span className="sub">체크한 사람은 자기 차례에 ‘전결’을 눌러 뒤 결재자 없이 승인을 끝낼 수 있습니다.</span>
      <div className="tbl-wrap"><table className="tbl"><thead><tr><th>이름</th>{TYPES.map((t) => <th key={t} className="c">{t}</th>)}</tr></thead><tbody>{ps.map((p) => <tr key={p.id}><td>{pTitle(p)}</td>{TYPES.map((t) => { const has = fins.some((f) => f.user_id === p.id && f.doc_type === t); return <td key={t} className="c"><input type="checkbox" style={{ width: 18, height: 18 }} aria-label={`${pName(p)} ${t} 전결`} checked={has}
        onChange={() => run(() => q(has ? sb.from('approval_finalizers').delete().eq('user_id', p.id).eq('doc_type', t) : sb.from('approval_finalizers').insert({ user_id: p.id, doc_type: t })), has ? '전결 권한을 뺐습니다' : '전결 권한을 줬습니다')} /></td>; })}</tr>)}</tbody></table></div></section>}
  </>);
}
