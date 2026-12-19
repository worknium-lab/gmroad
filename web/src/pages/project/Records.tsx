// 프로젝트 기록: 생각날 때마다 글 · 사진 · 파일 · 송장을 올리고 댓글과 공감을 다는 칸
//   프로젝트 화면(개요 왼쪽 칸 · 전체 보기)과 현장앱(도면 · 요청)에서 같이 씀. 회의록에서 뽑은 결정 · 할 일 · 미결도 여기 나옴
import { ReactNode, useEffect, useRef, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { q, sb } from '../../lib/supabase';
import { useAuth } from '../../lib/auth';
import { dt, today } from '../../lib/format';
import { download } from '../../lib/files';
import { deleteRecord, ext, Filter, isImg, kb, listRecords, postRecord, RecFile, RecKind } from '../../lib/records';
import { useLoad, useSigned, useToast } from '../../lib/ui';

const PILL: Record<string, [string, string]> = { decision: ['결정', 'blue'], todo: ['할 일', 'orange'], open: ['미결', 'red'], request: ['자료요청', 'teal'], notice: ['공지', 'navy'], invoice: ['송장', 'orange'] };
const FILTERS: [Filter, string][] = [['all', '전체'], ['notice', '공지'], ['photo', '사진'], ['file', '파일'], ['invoice', '송장']];
const REACT: [string, string, string][] = [['check', '✓', '확인'], ['x', '✕', '아니요'], ['heart', '♥', '좋아요']];
const STEP = 40;
const who = (p: any) => p?.name || p?.username || '';
const dayOf = (s: string) => { const d = new Date(s); d.setMinutes(d.getMinutes() - d.getTimezoneOffset()); return d.toISOString().slice(0, 10); };
const dayName = (s: string) => { const t = new Date(today() + 'T00:00:00'); const n = Math.round((t.getTime() - new Date(s + 'T00:00:00').getTime()) / 86400000); return n === 0 ? '오늘' : n === 1 ? '어제' : `${s.slice(0, 4) === today().slice(0, 4) ? '' : s.slice(0, 4) + '. '}${Number(s.slice(5, 7))}월 ${Number(s.slice(8))}일`; };

export default function Records({ pid, mode }: { pid: string; mode: 'col' | 'full' | 'field' }) {
  const toast = useToast();
  const { profile, canEdit } = useAuth();
  const [sp] = useSearchParams();
  const want = sp.get('alert');                                                 // 알림을 눌러 들어오면 그 글을 바로 보여 줌
  const [f, setF] = useState<Filter>('all');
  const [n, setN] = useState(STEP);
  const data = useLoad(async () => {
    const [rows, todos, one] = await Promise.all([
      listRecords(pid, f, n),
      q<any[]>(sb.from('meeting_todos').select('id').eq('project_id', pid).eq('done', true)),
      want && f === 'all' ? listRecords(pid, 'all', 1000).then((x) => x.filter((r) => r.id === want)) : [],
    ]);
    const done = new Set(todos.map((t) => t.id));
    const list = rows.filter((a) => !(a.todo_id && done.has(a.todo_id)) || a.id === want);
    return { list: [...list, ...one.filter((x) => !list.some((r) => r.id === x.id))], more: rows.length === n };
  }, [pid, f, n, want]);
  const rows = data.data?.list || [];
  const urls = useSigned(rows.flatMap((r) => r.alert_files.filter(isImg).flatMap((x: RecFile) => [x.thumb_path, x.storage_path])));
  const spot = useRef<HTMLElement>(null);
  const ready = !!data.data;
  useEffect(() => { if (ready && want) spot.current?.scrollIntoView({ block: 'center' }); }, [ready, want]);

  const run = async (fn: () => Promise<any>) => { try { await fn(); await data.reload(); return true; } catch (e: any) { toast(e.message); return false; } };
  const react = async (r: any, kind: string) => {
    const on = r.alert_reactions.some((x: any) => x.user_id === profile!.id && x.kind === kind);
    const put = (add: boolean) => data.setData((d) => d && { ...d, list: d.list.map((x) => (x.id !== r.id ? x : { ...x, alert_reactions: add ? [...x.alert_reactions, { user_id: profile!.id, kind }] : x.alert_reactions.filter((y: any) => !(y.user_id === profile!.id && y.kind === kind)) })) });
    put(!on);
    try { await q(on ? sb.from('alert_reactions').delete().eq('alert_id', r.id).eq('user_id', profile!.id).eq('kind', kind) : sb.from('alert_reactions').insert({ alert_id: r.id, user_id: profile!.id, kind })); } catch (e: any) { put(on); toast(e.message); }
  };
  const remove = (r: any) => {
    if (['post', 'invoice'].includes(r.kind)) return confirm('이 글을 지울까요? 파일과 댓글도 함께 지워집니다.') && run(() => deleteRecord(r));
    return confirm(`이 글을 내릴까요? 모든 사람의 화면에서 ${r.alert_comments.length ? '댓글과 함께 ' : ''}사라집니다.`) && run(() => q(sb.from('project_alerts').update({ closed: true }).eq('id', r.id)));
  };

  const item = (r: any, pin: boolean) => {
    const day = today(), late = r.due_date && r.due_date < day;
    const imgs = r.alert_files.filter(isImg).sort((a: RecFile, b: RecFile) => a.sort - b.sort), files = r.alert_files.filter((x: RecFile) => !isImg(x)).sort((a: RecFile, b: RecFile) => a.sort - b.sort);
    const mine = r.created_by === profile!.id && ['post', 'invoice'].includes(r.kind);
    return (
      <article key={r.id} ref={r.id === want ? spot : undefined} className={'rc' + (pin ? ' pin' : '') + (r.id === want ? ' want' : '')}>
        <header>
          {PILL[r.kind] && <span className={'pill ' + PILL[r.kind][1]}>{PILL[r.kind][0]}</span>}
          {who(r.author) && <b>{who(r.author)}</b>}<span>{pin ? dt(r.created_at).split(' ')[0] : dt(r.created_at).split(' ')[1]}</span>
          {r.due_date && <span className={late ? 'late' : ''}>기한 {r.due_date.slice(5).replace('-', '/')}{late ? ' 지남' : ''}</span>}
          {(mine || canEdit) && <button className="link" onClick={() => remove(r)}>{['post', 'invoice'].includes(r.kind) ? '지우기' : '내리기'}</button>}
        </header>
        {r.text && <div className="pf-text">{r.text}</div>}
        {mode !== 'field' && r.meeting_id && <Link className="muted" to={`/projects/${pid}/meeting?m=${r.meeting_id}`}>회의록: {r.meetings?.title}</Link>}
        {imgs.length > 0 && <div className={'rc-imgs n' + Math.min(3, imgs.length)}>{imgs.map((x: RecFile) => <a key={x.id} href={urls[x.storage_path]} target="_blank" rel="noreferrer" aria-label={`${x.file_name} 크게 보기`}>{urls[x.thumb_path || x.storage_path] && <img src={urls[x.thumb_path || x.storage_path]} alt={x.file_name} loading="lazy" />}</a>)}</div>}
        {files.map((x: RecFile) => <button key={x.id} className="rc-file" onClick={() => download(x.storage_path, x.file_name).catch((e) => toast(e.message))}><i>{ext(x.file_name)}</i><span>{x.file_name}</span><small>{kb(x.size_bytes)}</small></button>)}
        <Talk rec={r} me={profile!.id} canEdit={canEdit} run={run}>
          {REACT.map(([k, s, l]) => { const c = r.alert_reactions.filter((x: any) => x.kind === k); const on = c.some((x: any) => x.user_id === profile!.id); return (
            <button key={k} className={on ? 'on' : ''} aria-pressed={on} aria-label={`${l} ${c.length}`} title={l} onClick={() => react(r, k)}><span aria-hidden="true">{s}</span> {c.length}</button>); })}
        </Talk>
      </article>);
  };

  const pins = f === 'all' ? rows.filter((r) => r.kind === 'notice' && r.pinned).slice(0, 2) : [];
  let last = '';
  const feed = rows.filter((r) => !pins.includes(r)).map((r) => { const d = dayOf(r.created_at); const h = d !== last; last = d; return <div key={r.id} className="rc-g">{h && <div className="rc-day">{dayName(d)}</div>}{item(r, false)}</div>; });

  return (
    <section className={(mode === 'field' ? 'fcard' : 'card') + ' rcs ' + mode} aria-label="프로젝트 기록">
      <div className="pj-hd"><h2>프로젝트 기록</h2>{mode === 'col' && <Link to={`/projects/${pid}/records`}>전체 보기 ›</Link>}</div>
      {profile!.role !== 'viewer' && <Write pid={pid} uid={profile!.id} canNotice={canEdit} onDone={() => { setF('all'); data.reload(); }} />}
      <div className="rc-tabs" role="group" aria-label="골라 보기">{FILTERS.map(([k, l]) => <button key={k} aria-pressed={f === k} className={f === k ? 'on' : ''} onClick={() => { setF(k); setN(STEP); }}>{l}</button>)}</div>
      <div className="pj-sc" tabIndex={mode === 'col' ? 0 : undefined} aria-label={mode === 'col' ? '기록 목록' : undefined}>
        {data.error && <div className="banner red">{data.error}</div>}
        {pins.map((r) => item(r, true))}
        {feed}
        {ready && !rows.length && <span className="sub">{f === 'all' ? '아직 기록이 없습니다. 공지, 현장 소식, 송장을 올려 보세요.' : '해당하는 기록이 없습니다.'}</span>}
        {data.data?.more && <button className="btn sm" disabled={data.loading} onClick={() => setN(n + STEP)}>이전 기록 더 보기</button>}
      </div>
    </section>
  );
}

function Write({ pid, uid, canNotice, onDone }: { pid: string; uid: string; canNotice: boolean; onDone: () => void }) {
  const toast = useToast();
  const [text, setText] = useState('');
  const [kind, setKind] = useState<RecKind>('post');
  const [files, setFiles] = useState<File[]>([]);
  const [step, setStep] = useState(0);
  const [busy, setBusy] = useState(false);
  const [over, setOver] = useState(false);
  const ref = useRef<HTMLInputElement>(null);
  const add = (l: FileList | File[] | null) => { const a = Array.from(l || []); const big = a.find((x) => x.size > 190 * 1048576); if (big) toast(`'${big.name}' 은 너무 큽니다. 190MB까지 올릴 수 있습니다.`); setFiles((x) => [...x, ...a.filter((y) => y.size <= 190 * 1048576)]); };
  const dirty = !!text.trim() || files.length > 0;
  useEffect(() => { if (!dirty) return; const f = (e: BeforeUnloadEvent) => e.preventDefault(); window.addEventListener('beforeunload', f); return () => window.removeEventListener('beforeunload', f); }, [dirty]);
  const send = async () => {
    if (busy || !dirty) return;
    if (kind === 'notice' && !text.trim()) return toast('공지 내용을 적어 주세요');
    setBusy(true);
    try { await postRecord(pid, uid, kind, text.trim(), files, setStep); setText(''); setFiles([]); setKind('post'); toast('올렸습니다'); onDone(); } catch (e: any) { toast(e.message); }
    setBusy(false); setStep(0);
  };
  const pick = (k: RecKind, l: string) => <button type="button" className={'btn' + (kind === k ? ' on' : '')} aria-pressed={kind === k} onClick={() => setKind(kind === k ? 'post' : k)}>{l}</button>;
  return (
    <div className={'rc-w' + (over ? ' over' : '')} onDragOver={(e) => { if (e.dataTransfer.types.includes('Files')) { e.preventDefault(); setOver(true); } }} onDragLeave={() => setOver(false)} onDrop={(e) => { e.preventDefault(); setOver(false); add(e.dataTransfer.files); }}>
      <textarea aria-label="기록 내용" rows={text.split('\n').length > 2 || text.length > 60 ? 5 : 2} placeholder={kind === 'notice' ? '모두에게 알릴 공지를 적어 주세요.' : kind === 'invoice' ? '송장 내용을 적고 사진이나 파일을 붙여 주세요.' : '생각날 때마다 적어 주세요.'} value={text} onChange={(e) => setText(e.target.value)}
        onPaste={(e) => { if (e.clipboardData.files.length) { e.preventDefault(); add(e.clipboardData.files); } }} />
      {files.length > 0 && <ul>{files.map((x, i) => <li key={i}><span>{x.name}</span><button type="button" aria-label={`${x.name} 빼기`} disabled={busy} onClick={() => setFiles(files.filter((_, j) => j !== i))}>✕</button></li>)}</ul>}
      <div className="bt">
        <button type="button" className="btn" disabled={busy} onClick={() => ref.current?.click()}>사진 · 파일</button>{canNotice && pick('notice', '공지')}{pick('invoice', '송장')}
        <button type="button" className="btn pri" disabled={busy || !dirty} onClick={send}>{busy ? (files.length ? `${step} / ${files.length}` : '올리는 중') : '올리기'}</button>
        <input ref={ref} type="file" hidden multiple onChange={(e) => { add(e.target.files); e.target.value = ''; }} />
      </div>
    </div>);
}

function Talk({ rec, me, canEdit, run, children }: { rec: any; me: string; canEdit: boolean; run: (f: () => Promise<any>) => Promise<boolean>; children: ReactNode }) {
  const [open, setOpen] = useState(false);
  const [all, setAll] = useState(false);
  const list = [...rec.alert_comments].sort((a, b) => Date.parse(a.created_at) - Date.parse(b.created_at));
  const shown = all ? list : list.slice(-2);
  return <>
    <div className="rc-rx">{children}<button className="c" aria-expanded={open} onClick={() => setOpen(!open)}>댓글{list.length ? ' ' + list.length : ''}</button></div>
    {(open || list.length > 0) && <div className="rc-cs">
      {list.length > shown.length && <button className="link" onClick={() => setAll(true)}>이전 댓글 {list.length - shown.length}개 보기</button>}
      {shown.map((c) => <div key={c.id} className="rc-c"><b>{who(c.author)}</b><span className="muted">{dt(c.created_at)}</span>{(c.author_id === me || canEdit) && <button className="link" onClick={() => confirm('이 댓글을 지울까요?') && run(() => q(sb.from('alert_comments').delete().eq('id', c.id)))}>지우기</button>}<div className="pf-text">{c.body}</div></div>)}
      {open && <CommentBox onSend={(t) => run(() => q(sb.from('alert_comments').insert({ alert_id: rec.id, author_id: me, body: t })))} />}
    </div>}
  </>;
}

export function CommentBox({ onSend }: { onSend: (t: string) => Promise<boolean> }) {
  const [t, setT] = useState('');
  const [busy, setBusy] = useState(false);
  const send = async () => { if (!t.trim() || busy) return; setBusy(true); if (await onSend(t.trim())) setT(''); setBusy(false); };
  return <div className="pf-new"><textarea className="input" aria-label="댓글" placeholder="댓글 달기" rows={t ? 2 : 1} value={t} onChange={(e) => setT(e.target.value)} /><button className="btn" disabled={busy || !t.trim()} onClick={send}>등록</button></div>;
}
