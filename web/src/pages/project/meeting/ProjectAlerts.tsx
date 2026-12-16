// 프로젝트 공지 피드: 직접 올린 공지 + 회의록에서 뽑은 결정 · 기한 임박 할 일 · 미결 + 열린 자료요청. 글마다 댓글
// 프로젝트 화면과 현장앱(도면·알림)에서 같이 씀. field = 현장앱 (프로젝트 화면으로 가는 링크와 자료요청은 뺌)
import { useEffect, useRef, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { q, sb } from '../../../lib/supabase';
import { useAuth } from '../../../lib/auth';
import { dt, today } from '../../../lib/format';
import { useLoad, useToast } from '../../../lib/ui';

const KIND: Record<string, [string, string]> = { decision: ['결정', 'blue'], todo: ['할 일', 'orange'], open: ['미결', 'red'], request: ['자료요청', 'teal'], notice: ['공지', 'navy'] };
const FIRST = 3;                                                                // 처음에 보이는 글 수 (아래 탭이 너무 밀리지 않게)
const who = (p: any) => p?.name || p?.username || '';

export default function ProjectAlerts({ pid, field }: { pid: string; field?: boolean }) {
  const toast = useToast();
  const { profile, canEdit } = useAuth();
  const [sp] = useSearchParams();
  const want = sp.get('alert');                                                 // 알림을 눌러 들어오면 그 글을 바로 보여 줌
  const [all, setAll] = useState(false);
  const [more, setMore] = useState(false);
  const [text, setText] = useState('');
  const [busy, setBusy] = useState(false);
  const data = useLoad(async () => {
    const [alerts, acks, reqs, todos] = await Promise.all([
      q<any[]>(sb.from('project_alerts').select('*, meetings(title), author:created_by(name, username), alert_comments(id, body, created_at, author_id, author:author_id(name, username))').eq('project_id', pid).eq('closed', false).order('created_at', { ascending: false }).limit(60)),
      q<any[]>(sb.from('alert_acks').select('alert_id, acked_at').eq('user_id', profile!.id)),
      field ? [] : q<any[]>(sb.from('requests').select('id, title, kind, due_at, to_user, created_at').eq('project_id', pid).eq('status', 'open').order('created_at', { ascending: false }).limit(20)),
      q<any[]>(sb.from('meeting_todos').select('id, done').eq('project_id', pid)),
    ]);
    return { alerts, acked: new Map(acks.map((a) => [a.alert_id, a.acked_at])), reqs, doneTodos: new Set(todos.filter((t) => t.done).map((t) => t.id)) };
  }, [pid]);
  const spot = useRef<HTMLElement>(null);
  const ready = !!data.data;
  useEffect(() => { if (ready && want) spot.current?.scrollIntoView({ block: 'center' }); }, [ready, want]);
  if (!data.data) return null;
  const { alerts, acked, reqs, doneTodos } = data.data;
  const day = today();
  const soonD = new Date(day + 'T00:00:00Z'); soonD.setUTCDate(soonD.getUTCDate() + 3);
  const soon = soonD.toISOString().slice(0, 10);

  const items = [
    ...alerts.filter((a) => a.id === want || !(a.todo_id && doneTodos.has(a.todo_id))).map((a) => {
      const comments = [...(a.alert_comments || [])].sort((x, y) => Date.parse(x.created_at) - Date.parse(y.created_at));
      const at = acked.get(a.id);
      // 확인한 글은 접어 둠. 공지와, 확인한 뒤 새 댓글이 달린 글은 계속 보임
      const hide = !!at && a.kind !== 'notice' && a.id !== want && !comments.some((c) => c.author_id !== profile!.id && Date.parse(c.created_at) > Date.parse(at));
      return { ...a, comments, acked: !!at, hide };
    }),
    ...reqs.map((r) => ({ id: 'r' + r.id, kind: 'request', text: r.title, due_date: r.due_at?.slice(0, 10), created_at: r.created_at, req: true, comments: [] as any[], acked: false, hide: false })),
  ].sort((a, b) => Date.parse(b.created_at) - Date.parse(a.created_at));
  const shown = all ? items : items.filter((c) => !c.hide);
  const cut = more ? shown : shown.filter((c, i) => i < FIRST || c.id === want);
  const fresh = items.filter((c) => !c.acked && c.created_by !== profile!.id).length;

  const run = async (f: () => Promise<any>) => { try { await f(); await data.reload(); return true; } catch (e: any) { toast(e.message); return false; } };
  const post = async () => {
    if (!text.trim() || busy) return;
    setBusy(true);
    if (await run(() => q(sb.from('project_alerts').insert({ project_id: pid, kind: 'notice', text: text.trim(), pinned: true })))) { setText(''); toast('공지를 올렸습니다'); }
    setBusy(false);
  };
  const ack = (id: string) => run(() => q(sb.from('alert_acks').insert({ alert_id: id, user_id: profile!.id })));
  const close = (c: any) => confirm(`이 글을 내릴까요? 모든 사람의 화면에서 ${c.comments.length ? '댓글과 함께 ' : ''}사라집니다.`) && run(() => q(sb.from('project_alerts').update({ closed: true }).eq('id', c.id)));

  return (
    <section className={field ? 'fcard' : 'card'} style={{ gap: 12 }} aria-label="프로젝트 공지">
      <div className="row between">
        <h2>프로젝트 공지{fresh ? <span className="pill orange" style={{ marginLeft: 6 }}>새 글 {fresh}</span> : null}</h2>
        {items.some((c) => c.hide) && <button className="btn sm" onClick={() => setAll(!all)}>{all ? '확인한 것 숨기기' : '확인한 것도 보기'}</button>}
      </div>
      {canEdit && (
        <div className="pf-new">
          <textarea className="input" rows={text ? 4 : 1} placeholder="현장 사람들에게 알릴 공지를 적어 주세요" aria-label="공지 내용" value={text} onChange={(e) => setText(e.target.value)} />
          <button className="btn pri" onClick={post} disabled={!text.trim() || busy}>공지 올리기</button>
        </div>)}
      {!cut.length && <span className="sub">{canEdit ? '아직 올라온 글이 없습니다. 회의록을 확정하면 결정사항 · 할 일 · 미결도 여기에 올라옵니다.' : '아직 올라온 공지가 없습니다.'}</span>}
      {cut.map((c: any) => {
        const late = c.due_date && c.due_date < day, near = c.due_date && c.due_date <= soon;
        return (
          <article key={c.id} ref={c.id === want ? spot : undefined} className={'pf' + (c.id === want ? ' want' : '')}>
            <header className="row">
              <span className={'pill ' + KIND[c.kind][1]}>{KIND[c.kind][0]}</span>
              {who(c.author) && <b>{who(c.author)}</b>}
              <span className="muted">{dt(c.created_at)}</span>
              {c.due_date && <span className="muted" style={{ color: late ? 'var(--red-s)' : near ? 'var(--orange-d)' : undefined, fontWeight: near ? 700 : undefined }}>기한 {c.due_date}{late ? ' 지남' : ''}</span>}
            </header>
            <div className="pf-text">{c.text}</div>
            {!field && c.meeting_id && <Link className="muted" to={`/projects/${pid}/meeting?m=${c.meeting_id}`}>회의록: {c.meetings?.title}</Link>}
            {c.req ? <Link className="muted" to={`/projects/${pid}/site`}>현장 자료요청 보기</Link> : <>
              <div className="row" style={{ gap: 6 }}>
                {c.acked ? <span className="muted">✓ 확인함</span> : c.created_by !== profile!.id && <button className="btn sm" onClick={() => ack(c.id)}>확인</button>}
                {canEdit && <button className="btn sm" onClick={() => close(c)}>내리기</button>}
              </div>
              <Comments alert={c} me={profile!.id} canEdit={canEdit} run={run} />
            </>}
          </article>);
      })}
      {(more || cut.length < shown.length) && shown.length > FIRST && <button className="btn sm" style={{ alignSelf: 'center' }} onClick={() => setMore(!more)}>{more ? '접기' : `이전 글 ${shown.length - cut.length}개 더 보기`}</button>}
    </section>
  );
}

function Comments({ alert, me, canEdit, run }: { alert: any; me: string; canEdit: boolean; run: (f: () => Promise<any>) => Promise<boolean> }) {
  const [text, setText] = useState('');
  const [busy, setBusy] = useState(false);
  const [open, setOpen] = useState(false);
  const list = open ? alert.comments : alert.comments.slice(-3);
  const add = async () => {
    if (!text.trim() || busy) return;
    setBusy(true);
    if (await run(() => q(sb.from('alert_comments').insert({ alert_id: alert.id, author_id: me, body: text.trim() })))) setText('');
    setBusy(false);
  };
  return (
    <div className="pf-c">
      {alert.comments.length > list.length && <button className="link" onClick={() => setOpen(true)}>이전 댓글 {alert.comments.length - list.length}개 보기</button>}
      {list.map((c: any) => (
        <div key={c.id}>
          <div className="row" style={{ gap: 8 }}><b>{who(c.author)}</b><span className="muted">{dt(c.created_at)}</span>
            {(c.author_id === me || canEdit) && <button className="link" aria-label="댓글 지우기" onClick={() => confirm('이 댓글을 지울까요?') && run(() => q(sb.from('alert_comments').delete().eq('id', c.id)))}>지우기</button>}</div>
          <div className="pf-text">{c.body}</div>
        </div>))}
      <div className="pf-new">
        <textarea className="input" rows={text ? 2 : 1} placeholder="댓글 달기" aria-label="댓글" value={text} onChange={(e) => setText(e.target.value)} />
        <button className="btn" onClick={add} disabled={!text.trim() || busy}>등록</button>
      </div>
    </div>
  );
}
