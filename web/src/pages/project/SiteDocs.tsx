import { useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { sb, q, BUCKET } from '../../lib/supabase';
import { upload, download } from '../../lib/files';
import { useAuth } from '../../lib/auth';
import { dt } from '../../lib/format';
import { STAGES, FREE, Item, flat, statusOf, parentOff, sharedFiles, countOf } from '../../lib/siteDocs';
import { useLoad, Loading, ErrorBox, FileDrop, useToast, Pill, cols } from '../../lib/ui';

const PILL = { file: ['green', '파일 있음'], same: ['green', '이미 올림'], ready: ['green', '준비됨'], na: ['', '해당 없음'], need: ['orange', '준비 전'] } as const;
const kb = (n: number) => (n > 1048576 ? (n / 1048576).toFixed(1) + 'MB' : Math.ceil(n / 1024) + 'KB');

function UploadBtn({ name, busy, onFiles }: { name: string; busy: boolean; onFiles: (f: File[]) => void }) {
  const ref = useRef<HTMLInputElement>(null);
  return <><button className="btn sm" disabled={busy} aria-label={`${name} 파일 올리기`} onClick={() => ref.current?.click()}>파일 올리기</button>
    <input ref={ref} type="file" hidden multiple onChange={(e) => { onFiles(Array.from(e.target.files || [])); e.target.value = ''; }} /></>;
}

/** ⑤ 공사서류: 단계를 고르면 내야 할 서류가 나오고, 서류마다 파일을 올리거나 상태를 정함 */
export default function SiteDocs({ pid }: { pid: string }) {
  const { canEdit, profile } = useAuth();
  const toast = useToast();
  const [at, setAt] = useState(STAGES[0].k);
  const [left, setLeft] = useState(false);
  const [busy, setBusy] = useState(false);
  const { data, loading, error, reload } = useLoad(async () => {
    const [docs, checks] = await Promise.all([
      q<any[]>(sb.from('documents').select('*, profiles(name, username)').eq('project_id', pid).in('category', ['construction', 'contract']).order('created_at', { ascending: false })),
      q<any[]>(sb.from('site_doc_checks').select('item, status').eq('project_id', pid))]);
    return { docs, checks: Object.fromEntries(checks.map((c) => [c.item, c.status])) as Record<string, string> };
  }, [pid]);
  if (loading && !data) return <Loading />;
  if (error) return <ErrorBox msg={error} />;
  const { docs, checks } = data!;
  const files = docs.filter((d) => d.category === 'construction');
  const stage = STAGES.find((s) => s.k === at);
  const folder = stage?.folder || at;

  const run = async (fn: () => Promise<unknown>, done?: string) => {
    setBusy(true);
    try { await fn(); if (done) toast(done); } catch (e: any) { toast('저장하지 못했습니다: ' + e.message); }
    await reload(); setBusy(false);
  };
  const put = (list: File[], item: string | null) => list.length && !busy && run(async () => {
    for (const f of list) {
      const prev = files.filter((d) => d.subcategory === folder && (d.item || null) === item && d.title === f.name);
      const { path, size } = await upload(pid, 'docs/construction', f);
      await q(sb.from('documents').insert({ project_id: pid, category: 'construction', subcategory: folder, item, title: f.name, version: Math.max(0, ...prev.map((d) => d.version)) + 1,
        storage_path: path, file_name: f.name, size_bytes: size, mime: f.type, uploaded_by: profile!.id }));
    }
  }, `${list.length}개 올렸습니다`);
  const mark = (item: string, status: string) => run(() => status
    ? q(sb.from('site_doc_checks').upsert({ project_id: pid, item, status, updated_by: profile!.id, updated_at: new Date().toISOString() }))
    : q(sb.from('site_doc_checks').delete().eq('project_id', pid).eq('item', item)));
  const del = (d: any) => confirm(`'${d.file_name}' 파일을 지울까요?`) && run(async () => {
    const { error: e } = await sb.storage.from(BUCKET).remove([d.storage_path]); if (e) throw new Error(e.message);
    await q(sb.from('documents').delete().eq('id', d.id));
  });

  const fileRow = (d: any, o: { shared?: boolean; sort?: boolean } = {}) => (
    <div key={d.id} className="sd-file">
      <div className="nm"><b>{d.file_name}</b><span className="muted">v{d.version} · {kb(d.size_bytes || 0)} · {dt(d.created_at)} · {d.profiles?.name || d.profiles?.username}{o.shared ? ` · ${d.category === 'contract' ? '② 설계·계약서류' : d.subcategory}에 올린 파일` : ''}</span></div>
      {o.sort && canEdit && stage && <select className="input" aria-label={`${d.file_name} 서류 고르기`} value="" disabled={busy} onChange={(e) => run(() => q(sb.from('documents').update({ item: e.target.value }).eq('id', d.id)), '분류했습니다')}>
        <option value="">어느 서류인가요?</option>{flat(stage).filter((x) => !x.it.head).map(({ it }) => <option key={it.k} value={it.k}>{it.name}</option>)}</select>}
      <button className="btn sm" onClick={() => download(d.storage_path, d.file_name).catch((e) => toast(e.message))}>받기</button>
      {canEdit && !o.shared && <button className="btn sm" disabled={busy} aria-label={`${d.file_name} 삭제`} onClick={() => del(d)}>✕</button>}
    </div>);

  const off = !!stage && checks[stage.k] === 'na';
  const line = ({ it, kid }: { it: Item; kid: boolean }) => {
    const st = statusOf(it, docs, checks);
    if (it.head) return left && it.kids!.every((x) => statusOf(x, docs, checks) !== 'need') ? null : <div key={it.k} className="sd-item"><div className="sd-top"><b className="t">{it.name}</b></div></div>;
    if (left && st !== 'need') return null;
    const own = files.filter((d) => d.item === it.k);
    return (
      <div key={it.k} className={'sd-item' + (kid ? ' kid' : '') + (st === 'na' ? ' na' : '')}>
        <div className="sd-top">
          <div className="t"><b>{it.name}</b>{it.hint?.map((h) => <span key={h} className="muted">{h}</span>)}
            {it.link && <Link to={`/projects/${pid}/${it.link[0]}`}>{it.link[1]} 열기 ›</Link>}</div>
          {canEdit && st !== 'file' && st !== 'same' && !parentOff(it, checks)
            ? <select className={'input st ' + st} aria-label={`${it.name} 상태`} value={st === 'need' ? '' : st} disabled={busy} onChange={(e) => mark(it.k, e.target.value)}>
              <option value="">준비 전</option><option value="ready">준비됨</option><option value="na">해당 없음</option></select>
            : <Pill c={PILL[st][0]}>{PILL[st][1]}</Pill>}
          {canEdit && <UploadBtn name={it.name} busy={busy} onFiles={(f) => put(f, it.k)} />}
        </div>
        {own.map((d) => fileRow(d))}
        {st === 'same' && sharedFiles(it, docs).map((d) => fileRow(d, { shared: true }))}
      </div>);
  };
  const n = stage && countOf(stage, docs, checks);
  const known = stage ? new Set(flat(stage).filter((x) => !x.it.head).map((x) => x.it.k)) : null;
  const loose = files.filter((d) => d.subcategory === folder && !(d.item && known?.has(d.item)));

  return (
    <div className="rgrid" style={cols('minmax(220px, 270px) minmax(0, 1fr)')}>
      <nav className="card sd-nav" aria-label="공사서류 단계">
        {STAGES.map((s) => { const c = countOf(s, docs, checks); return (
          <button key={s.k} className={at === s.k ? 'on' : ''} aria-current={at === s.k || undefined} onClick={() => setAt(s.k)}>
            <span>{s.name}</span><span className={'num' + (c.total && c.done === c.total ? ' ok' : '')}>{c.total ? `${c.done} / ${c.total}` : '해당 없음'}</span></button>); })}
        <span className="muted hd">그 밖의 서류함</span>
        {FREE.map((s) => <button key={s} className={at === s ? 'on' : ''} aria-current={at === s || undefined} onClick={() => setAt(s)}>
          <span>{s}</span><span className="num">{files.filter((d) => d.subcategory === s).length}</span></button>)}
      </nav>
      <section className="card">
        <div className="card-h"><h2>{stage?.name || at}</h2>
          {stage && <div className="row">
            {!off && <label className="row" style={{ gap: 6, minHeight: 44, cursor: 'pointer' }}><input type="checkbox" checked={left} onChange={(e) => setLeft(e.target.checked)} />준비 전만 보기</label>}
            {canEdit && <button className="btn sm" disabled={busy} onClick={() => mark(stage.k, off ? '' : 'na')}>{off ? '다시 사용' : '이 단계 해당 없음'}</button>}
          </div>}</div>
        {off && <span className="sub">이 공사에는 해당 없는 단계로 표시했습니다. 올린 파일은 지워지지 않습니다.</span>}
        {stage && !off && <div>{flat(stage).map(line)}</div>}
        {stage && !off && left && n!.done === n!.total && <span className="sub">남은 서류가 없습니다.</span>}
        {stage && loose.length > 0 && <div><b>분류 안 된 파일</b>{loose.map((d) => fileRow(d, { sort: true }))}</div>}
        {!stage && <>{canEdit && <FileDrop multiple label={busy ? '올리는 중…' : '파일을 끌어다 놓거나 눌러서 고르세요'} onFiles={(f) => put(f, null)} />}
          {loose.map((d) => fileRow(d))}{!loose.length && <span className="sub">아직 서류가 없습니다.</span>}</>}
      </section>
    </div>);
}
