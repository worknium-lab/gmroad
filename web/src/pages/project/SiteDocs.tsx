// 공사서류 화면: 왼쪽 서류 목록(전체 받기) · 가운데 미리보기 · 오른쪽 파일과 댓글. 주소: ?s=단계 · ?d=서류 (사용자 지정 2026-12-19)
// 양식이 있는 서류(lib/forms)는 파일이 없으면 양식 작성이 먼저 열림. ?w=1 양식 · ?w=0 파일과 댓글 · ?d=start.common 공통 정보
import { lazy, Suspense, useEffect, useRef, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { sb, q, BUCKET } from '../../lib/supabase';
import { upload, download, fileBlob } from '../../lib/files';
import { useAuth } from '../../lib/auth';
import { dt } from '../../lib/format';
import { STAGES, FREE, Item, Stage, flat, statusOf, parentOff, sharedFiles, countOf, loadSiteDocs, Status, DUAL, FIRST, onKey, usedStage, isOwn, ownMain, trial } from '../../lib/siteDocs';
import { DocRow, newest, packPdf, packZip, plan } from '../../lib/docPack';
import { ext, kb } from '../../lib/records';
import { useFill } from '../../lib/fill';
import { useLoad, Loading, ErrorBox, FileDrop, useToast, Modal } from '../../lib/ui';
import { CommentBox } from './Records';
import { Project } from '../../lib/data';
import { COMMON, Role } from '../../lib/forms/common';
import { fileName, FORMS, stamp } from '../../lib/forms/templates';
import { argOf, BOOKS, bookSig, byVen, madeOf, otherVen, VSTAGES, withVen } from '../../lib/forms/bookDocs';
import { fullDocs } from '../../lib/boqBook';
import type { BookDocs } from '../../nimest/summary';
import AddDoc from './AddDoc';
import { CommonForm, commonMissing, FormEdit, useForms } from './FormEdit';

const ST: Record<Status, [string, string]> = { file: ['y', '완료'], same: ['y', '완료'], ready: ['y', '준비됨'], na: ['x', '해당 없음'], need: ['n', '없음'] };
const BoqDoc = lazy(() => import('./BoqDoc')), BoqWork = lazy(() => import('./BoqWork'));      // 내역서 계산 · 자료가 커서 열 때만 받음
const LOOSE = '분류 안 된 파일';
const who = (p: any) => p?.name || p?.username || '';

export default function SiteDocs({ p }: { p: Project }) {
  const pid = p.id, name = p.name;
  const { canEdit, profile, guest } = useAuth();
  const toast = useToast();
  const [sp, setSp] = useSearchParams();
  const [busy, setBusy] = useState(false);
  const [pack, setPack] = useState(false);
  const [add, setAdd] = useState(false);
  const ref = useFill<HTMLDivElement>(460);
  const { data, error, reload } = useLoad(() => loadSiteDocs(pid), [pid]);

  const d = sp.get('d') || '';
  const stages = data?.stages || STAGES;
  const stage = stages.find((s) => s.k === (sp.get('s') || d.split('.')[0])) || (sp.get('s') === 'etc' ? null : stages[0]);
  const [tries, setTries] = useState<Record<string, string>>({});                // 체험 계정: 겸임 · 별도, 직접시공계획서 나중에 내기를 화면에서만 바꿔 봄
  const all: DocRow[] = data?.docs || [], checks: Record<string, string> = { ...data?.checks, ...tries }, dual = checks[DUAL] === 'ready';
  const rows = stage ? flat(stage) : [], off = !!stage && checks[stage.k] === 'na', canForm = canEdit && !off && !!data;
  // 내역서에서 불러오는 서류(착공내역서 · 하도급 …). 내역서를 볼 권한이 없으면 docs 가 비어 파일 올리기만 나옴
  const useBook = canForm && ['start', 'advance', ...VSTAGES, 'review', 'change', 'interim', 'finish', 'pay'].includes(stage?.k || ''), { data: got } = useLoad(async () => (useBook ? { pid, ...(await Promise.all([fullDocs(pid), sb.rpc('can_boq', { p: pid })]).then(([docs, r]) => ({ docs, can: !!r.data }), () => ({ docs: null, can: false }))) } : null), [pid, useBook]), [live, setLive] = useState<{ pid: string; docs: BookDocs } | null>(null), got1 = got?.pid === pid ? got : null, book = got1 && live?.pid === pid ? { ...got1, docs: live.docs } : got1, waiting = useBook && !book;
  useEffect(() => { const h = (e: Event) => setLive((e as CustomEvent).detail); window.addEventListener('gm-book', h); return () => window.removeEventListener('gm-book', h); }, []);      // 이 화면에서 고친 내역서를 다른 서류에도 바로
  const named = stage ? stage.items.filter((x) => !x.head && !x.k.endsWith('.letter') && statusOf(x, all, checks) !== 'na') : [], plain = (s: string) => s.replace(/^\d+\.\s*/, '');
  const forms = useForms(p, (d) => named.map((x) => plain(x.name) + chg(x.k, d)), dual, { book: book?.docs, na: (k) => checks[k] === 'na' });
  /** 하도급 통보 때 변경으로 내는 직접시공계획서 · 내역서는 이름 뒤에 (변경). 공문의 붙임에도 같은 이름 */
  function chg(k: string, d: Record<string, any> | null) { return /^subnote\.dir(ect|boq)$/.test(k) && d && (d['subnote.direct']?.how ?? (checks['start.direct'] === 'na' ? 'first' : 'chg')) === 'chg' ? '(변경)' : ''; }
  const label = (x: Item) => x.name + chg(x.k, forms.data);
  // 하도급사가 여럿이면 지금 고른 하도급사의 파일만
  const ven = stage && VSTAGES.includes(stage.k) ? forms.ven : undefined, docs = ven ? all.filter((x) => !(x.item && byVen(x.item) && otherVen(x.title, ven, forms.subs))) : all;
  const files = docs.filter((x) => x.category === 'construction');
  const known = new Set(stage ? flat(stage).filter((x) => !x.it.head).map((x) => x.it.k) : []);
  const loose = stage ? files.filter((x) => x.subcategory === stage.folder && !(x.item && known.has(x.item))) : [];
  const picks = stage ? [...rows.filter((x) => !x.it.head).map((x) => x.it.k), ...(loose.length ? [LOOSE] : [])] : FREE;
  const cur = picks.includes(d) ? d : picks[0];
  const it = rows.find((x) => x.it.k === cur)?.it;
  const title = it ? label(it) : cur;
  const go = (k: string, w?: string) => setSp({ s: stage?.k || 'etc', d: k, ...(w ? { w } : {}) }, { replace: true });
  const at = picks.indexOf(cur);

  const own = it ? files.filter((x) => x.item === it.k) : stage ? loose : files.filter((x) => x.subcategory === cur);
  const st = it && statusOf(it, docs, checks);
  const shared = it && st === 'same' ? newest(sharedFiles(it, docs)) : [];
  const now = own.length ? (it ? newest(own) : own) : shared, old = it ? own.filter((x) => !now.includes(x)) : [];
  const [sel, setSel] = useState('');
  const view = now.find((x) => x.id === sel) || now.find((x) => ext(x.file_name) === 'PDF') || now[0];
  const list = useRef<HTMLDivElement>(null);
  useEffect(() => { const l = list.current, on = l?.querySelector<HTMLElement>('.dv-l.on'); if (!l || !on) return; const a = on.getBoundingClientRect(), b = l.getBoundingClientRect(); if (a.top < b.top || a.bottom > b.bottom) l.scrollTop += a.top - b.top - b.height / 2; }, [cur, !data]);      // 고른 서류가 목록 밖이면 보이게
  const [side, setSide] = useState(false);                                       // 폰: 서류 목록 펼침

  // 양식 작성
  const hasForms = canForm && rows.some((x) => FORMS[x.it.k]);
  const common = hasForms && d === COMMON;
  const made = (k: string) => !!BOOKS[k] && madeOf(book?.docs, BOOKS[k]), can = (k: string) => !!FORMS[k] || made(k);
  const booking = !common && canForm && !!it && made(it.k) && st !== 'na' && (sp.get('w') === '1' || (sp.get('w') !== '0' && !now.length));
  const writing = !common && canForm && !!it && !!FORMS[it.k] && st !== 'na' && (sp.get('w') === '1' || (sp.get('w') !== '0' && !now.length));
  const todo = rows.filter((x) => can(x.it.k) && !(x.kid && x.it.k.endsWith('.work')) && statusOf(x.it, docs, checks) !== 'na');
  const next = todo.find((x) => rows.indexOf(x) > rows.findIndex((y) => y.it.k === cur))?.it;
  /** 양식으로 저장한 뒤 공통 정보 등이 바뀌어 종이 내용과 달라진 서류. 그 뒤에 다른 파일을 올렸으면 사람이 고친 것으로 보고 묻지 않음 */
  const stale = (k: string) => { const s = forms.data?.[k], b = BOOKS[k], last = (id?: string, other?: string) => !!id && files.filter((x) => x.item === k && x.id !== other)[0]?.id === id;
    if (waiting) return false;
    if (canForm && b && (s?._doc || s?._doc2)) { const v = b.per === 'sub' ? ven : undefined, a = argOf(k, forms.get, forms.c, v), old = (sig: string, alt: boolean) => { const g = bookSig(book?.docs, b, forms.c, a, v, alt); return !!g && !!sig && g !== sig; }; return (last(s._doc, s._doc2) && old(s._sig, false)) || (last(s._doc2, s._doc) && old(s._sig2, true)); }
    if (!canForm || !s?._doc || !FORMS[k]) return false; return last(s._doc) && stamp(forms.make(k).form) !== s._sig; };
  const vname = (k: string, n: string) => (byVen(k) ? withVen(n, ven) : n);
  const store = async (k: string, f0: File, t = f0.name) => {
    const f = vname(k, f0.name) === f0.name ? f0 : new File([f0], vname(k, f0.name), { type: f0.type }), title = vname(k, t), prev = files.filter((x) => x.item === k && x.title === title), { path, size } = await upload(pid, 'docs/construction', f);
    return (await q<any>(sb.from('documents').insert({ project_id: pid, category: 'construction', subcategory: stage!.folder, item: k, title, version: Math.max(0, ...prev.map((x) => x.version)) + 1, storage_path: path, file_name: f.name, size_bytes: size, mime: f.type, uploaded_by: profile!.id }).select('id').single())).id as string;
  };

  const run = async (fn: () => Promise<unknown>, done?: string) => {
    setBusy(true);
    try { await fn(); if (done) toast(done); } catch (e: any) { toast(e.message); }
    await reload(); setBusy(false);
  };
  const put = (list: File[]) => list.length && !busy && run(async () => {
    const folder = stage?.folder || cur, item = it?.k || null;
    for (const f of list) {
      const title = item ? vname(item, f.name) : f.name, prev = files.filter((x) => x.subcategory === folder && (x.item || null) === item && x.title === title);
      const { path, size } = await upload(pid, 'docs/construction', f);
      await q(sb.from('documents').insert({ project_id: pid, category: 'construction', subcategory: folder, item, title, version: Math.max(0, ...prev.map((x) => x.version)) + 1, storage_path: path, file_name: f.name, size_bytes: size, mime: f.type, uploaded_by: profile!.id }));
    }
  }, `${list.length}개 올렸습니다`);
  /** 선임계 화면에서 딸린 증명서를 바로 올림 */
  const putKid = (k: string, list: File[]) => list.length && !busy && run(async () => { for (const f of list) await store(k, f); }, `${list.length}개 올렸습니다`);
  const mark = (k: string, s: string) => run(() => s
    ? q(sb.from('site_doc_checks').upsert({ project_id: pid, item: k, status: s, updated_by: profile!.id, updated_at: new Date().toISOString() }))
    : q(sb.from('site_doc_checks').delete().eq('project_id', pid).eq('item', k)));
  /** 넣었던 단계를 서류현황에서 다시 뺌. 올린 파일이나 추가한 서류가 있으면 이 단추가 나오지 않음 */
  const own1 = !!stage && isOwn(stage.k);
  const hide = () => { if (all.some((x) => x.category === 'construction' && ((x) => x.subcategory === stage!.folder || x.item?.startsWith(stage!.k + '.')))) return toast('올린 파일이 있어 뺄 수 없습니다. 파일을 먼저 지워 주세요.');
   return confirm(`'${stage!.name}' 서류를 서류현황에서 뺄까요?${own1 ? '' : " 나중에 '서류 추가'에서 다시 넣을 수 있습니다."}`) && run(async () => {
    if (guest && trial[pid]) { const t = trial[pid]; t.added = t.added.filter((a) => a.stage !== stage!.k); t.on = t.on.filter((k) => k !== stage!.k); setSp({ s: FIRST[1] }); return; }
    if (own1) await q(sb.from('site_doc_items').delete().eq('project_id', pid).eq('stage', stage!.k));
    await q(sb.from('site_doc_checks').delete().eq('project_id', pid).in('item', Object.keys(checks).filter((k) => k === stage!.k || k.startsWith(stage!.k + '.')))); setSp({ s: FIRST[1] });
  }, '서류현황에서 뺐습니다'); };
  const del = (x: DocRow) => confirm(`'${x.file_name}' 파일을 지울까요?`) && run(async () => {
    const { error: e } = await sb.storage.from(BUCKET).remove([x.storage_path]); if (e) throw new Error(e.message);
    await q(sb.from('documents').delete().eq('id', x.id));
  });
  const get = (x: DocRow) => download(x.storage_path, x.file_name).catch((e) => toast(e.message));

  /** 직접시공계획서를 착공계에서 빼고 하도급 통보 때 한번에 내기. 서류로는 '해당 없음' */
  const late = it?.k === 'start.direct' && st === 'na';
  const later = (on: boolean) => { forms.set('start.direct', 'how', on ? 'late' : 'prime'); if (guest) { setTries({ ...tries, 'start.direct': on ? 'na' : '' }); if (!on) go('start.direct', '1'); return; } forms.flush().then(() => mark('start.direct', on ? 'na' : '')).then(() => { if (!on) go('start.direct', '1'); }).catch((e) => toast(e.message)); };
  const bareName = it?.name.replace(/^\d+\.\s*/, '') || '';
  const rename = () => { const v = prompt('서류 이름', bareName)?.trim(); if (!v || v === bareName) return; const main = !!stage && isOwn(stage.k) && it!.k === ownMain(stage.k);
    if (main && stages.some((s) => s.name === v)) return toast(`'${v}' 서류가 이미 있습니다`);
    run(async () => { await q(sb.from('site_doc_items').update({ name: v }).eq('project_id', pid).eq('item', it!.k));
      if (main && all.some((x) => x.category === 'construction' && x.subcategory === stage!.folder)) await q(sb.from('documents').update({ subcategory: v }).eq('project_id', pid).eq('category', 'construction').eq('subcategory', stage!.folder)); }, '이름을 고쳤습니다'); };
  const drop = () => confirm(`'${bareName}' 서류를 목록에서 뺄까요?${own.length ? `\n올린 파일 ${own.length}개는 지우지 않고 '${LOOSE}'로 남습니다.` : ''}`) && run(async () => { await q(sb.from('site_doc_items').delete().eq('project_id', pid).eq('item', it!.k)); go(picks[Math.max(0, at - 1)]); }, '목록에서 뺐습니다');
  if (error) return <ErrorBox msg={error} />;
  const n = stage && countOf(stage, docs, checks);
  const fileRow = (x: DocRow) => (
    <div key={x.id} className={'dv-f' + (x.id === view?.id ? ' on' : '')}>
      <button className="rc-file" aria-pressed={x.id === view?.id} onClick={() => setSel(x.id)}><i>{ext(x.file_name)}</i><span>{x.file_name}<small>{who(x.profiles)} · {dt(x.created_at).split(' ')[0]} · {kb(x.size_bytes)}</small></span></button>
      {!it && stage && canEdit && <select className="input" aria-label={`${x.file_name} 서류 고르기`} value="" disabled={busy} onChange={(e) => run(() => q(sb.from('documents').update({ item: e.target.value }).eq('id', x.id)), '분류했습니다')}><option value="">어느 서류인가요?</option>{rows.filter((r) => !r.it.head).map((r) => <option key={r.it.k} value={r.it.k}>{r.it.name}</option>)}</select>}
      <div><button className="link" onClick={() => get(x)}>받기</button>{canEdit && !shared.includes(x) && <button className="link" disabled={busy} aria-label={`${x.file_name} 지우기`} onClick={() => del(x)}>지우기</button>}</div>
    </div>);

  return <>
    <div className="pj-back"><Link className="btn sm" to={`/projects/${pid}`}>‹ 개요로</Link><h2>{common ? '공통 정보' : title} <small>{name}</small></h2>
      {it?.added && canEdit && !common && <><button className="btn sm" disabled={busy} onClick={rename}>이름 고치기</button>{it.k !== ownMain(stage!.k) && <button className="btn sm" disabled={busy} onClick={drop}>이 서류 빼기</button>}</>}
      {canForm && !common && it && can(it.k) && st !== 'na' && (writing || booking ? <button className="btn sm" onClick={() => go(it.k, '0')}>파일 · 댓글</button> : <button className="btn sm" onClick={() => go(it.k, '1')}>{BOOKS[it.k] ? '내역서에서 불러오기' : '양식으로 작성'}</button>)}
      {view && !writing && !booking && !common && <><PrintBtn doc={view} /><button className="btn sm pri" onClick={() => get(view)}>이 서류 받기</button></>}</div>
    <div className="dv-m"><button className="btn" disabled={at <= 0} onClick={() => go(picks[at - 1])}>‹ 앞 서류</button><button className="btn" aria-expanded={side} onClick={() => setSide(!side)}>서류 목록</button><button className="btn" disabled={at >= picks.length - 1} onClick={() => go(picks[at + 1])}>다음 서류 ›</button></div>
    <div ref={ref} className={'dv' + (side ? ' open' : '') + (common || booking ? ' fm w2' : writing ? ' fm' + (FORMS[it!.k].kind === 'grid' ? ' gd' : '') : '')}>
      <section className="card dv-list" aria-label="서류 목록">
        <select className="input" aria-label="서류 단계" value={stage?.k || 'etc'} onChange={(e) => { setSel(''); setSp({ s: e.target.value }); }}>{stages.filter((s) => s === stage || !data || data.shown.includes(s)).map((s) => <option key={s.k} value={s.k}>{s.name}</option>)}<option value="etc">그 밖의 서류</option></select>
        {stage && n && <div className="dv-h"><span className="num">{off ? '해당 없는 단계' : `${n.done} / ${n.total} 준비`}</span>{!off && <button className="btn" disabled={!data} onClick={() => setPack(true)}>전체 받기</button>}</div>}
        {ven && forms.subs.length > 1 && <label className="dv-v">하도급사<select className="input" value={ven.id} disabled={busy} onChange={(e) => { setSel(''); forms.setVen(e.target.value); }}>{forms.subs.map((x) => <option key={x.id} value={x.id}>{x.n}</option>)}</select></label>}
        {hasForms && <button className={'fm-cbtn' + (common ? ' on' : '')} aria-current={common || undefined} onClick={() => { go(COMMON); setSide(false); }}>공통 정보 {forms.data && <em className={commonMissing(forms.c) ? 'n' : 'y'}>{commonMissing(forms.c) ? `${commonMissing(forms.c)}곳 비어 있음` : '입력됨'}</em>}</button>}
        {!data ? <Loading /> : <div ref={list} className="pj-sc g0" tabIndex={0} aria-label="서류">
          {!off && rows.map(({ it: x, kid }) => x.head ? <div key={x.k} className="dv-l head">{x.name}</div> : line(x.k, label(x), stale(x.k) ? ['n', '다시 저장'] : canForm && can(x.k) && statusOf(x, docs, checks) === 'need' ? ['w', '작성'] : ST[statusOf(x, docs, checks)], kid))}
          {!off && loose.length > 0 && line(LOOSE, LOOSE, ['n', loose.length + '개'], false)}
          {!stage && FREE.map((x) => { const c = files.filter((y) => y.subcategory === x).length; return line(x, x, [c ? 'y' : 'x', c ? c + '개' : '없음'], false); })}
          {off && <span className="sub">이 공사에는 해당 없는 단계로 표시했습니다. 올린 파일은 지워지지 않습니다.</span>}
        </div>}
        {stage && canEdit && !off && <button className="btn sm dv-add" disabled={!data} onClick={() => setAdd(true)}>+ 세부 서류 추가</button>}
        {stage && canEdit && (isOwn(stage.k) || (data && checks[onKey(stage.k)] === 'ready' && !usedStage(stage.k, stage.folder, all, checks, data.added)) ? <button className="link dv-off" disabled={busy} onClick={hide}>서류현황에서 빼기</button> : <button className="link dv-off" disabled={busy} onClick={() => mark(stage.k, off ? '' : 'na')}>{off ? '이 단계 다시 사용' : '이 단계는 해당 없음으로'}</button>)}
      </section>

      {common ? <CommonForm f={forms} first={todo[0]?.it.name || ''} onStart={() => go(todo[0].it.k, '1')} onPerson={(r: Role) => setSp({ s: 'start', d: 'start.' + r, w: '1' }, { replace: true })} />
      : (writing || (it && BOOKS[it.k] && !now.length)) && waiting && !forms.err ? <Loading />
      : booking ? (forms.err ? <ErrorBox msg={forms.err} /> : !forms.data ? <Loading /> : <Suspense fallback={<Loading />}>{BOOKS[it!.k].edit ? <BoqWork key={it!.k} pid={pid} item={it!.k} f={forms} store={store} next={next?.name} onNext={() => { if (next) go(next.k, '1'); else go(it!.k, '0'); window.scrollTo(0, 0); }} onSaved={async () => { await reload(); }} onCommon={() => go(COMMON)} onPaper={putKid} papers={(k) => newest(files.filter((x) => x.item === k && x.title !== fileName(k.startsWith('finish.ins.') ? 'finish.ins.social' : k))).map((x) => x.file_name)} /> : <BoqDoc key={it!.k} pid={pid} item={it!.k} f={forms} subs={p.project_subcontracts} onGo={(k) => go(k, '1')} store={store} next={next?.name} onNext={() => { if (next) go(next.k, '1'); else go(it!.k, '0'); window.scrollTo(0, 0); }} onSaved={async () => { await reload(); }} onCommon={() => go(COMMON)} />}</Suspense>)
      : writing ? (forms.err ? <ErrorBox msg={forms.err} /> : !forms.data ? <Loading /> : <FormEdit key={it!.k + (ven?.id || '')} item={it!.k} f={forms} onGo={(k) => go(k, '1')} onLate={() => later(true)} store={store} next={next?.name} onNext={() => { if (next) go(next.k, '1'); else go(it!.k, '0'); window.scrollTo(0, 0); }} onCommon={() => go(COMMON)} onSaved={async () => { await reload(); }} skip={(k) => checks[k] === 'na' || (dual && k.startsWith('start.safety.'))} busy={busy}
          dual={it!.k === 'start.safety' ? dual : undefined} onDual={(v) => { if (guest) setTries({ ...tries, [DUAL]: v ? 'ready' : '' }); else forms.flush().then(() => mark(DUAL, v ? 'ready' : '')).catch((e) => toast(e.message)); }} onPerson={(r) => go('start.' + r, '1')}
          kids={(it!.kids || []).filter((x) => !FORMS[x.k]).map((x) => ({ k: x.k, name: x.name, st: ST[statusOf(x, docs, checks)], off: statusOf(x, docs, checks) === 'na' }))} onKid={putKid} />)
      : <><div className="dv-view">{view ? <Preview key={view.id} doc={view} onGet={() => get(view)} /> : data && <div className="dv-none">
        <b>{st === 'na' && dual && it!.k.startsWith('start.safety.') ? '현장대리인이 안전관리자를 겸임합니다' : late ? '하도급을 통보할 때 한번에 냅니다' : st === 'na' ? '이 공사에는 해당 없는 서류입니다' : st === 'ready' ? '준비됨으로 표시한 서류입니다' : '아직 파일이 없습니다'}</b>
        {late ? <><span className="sub">하도급 통보의 6. 직접시공계획서에서 '처음으로 제출'로 만듭니다.</span>{canEdit && <button className="btn pri" disabled={busy} onClick={() => later(false)}>착공계에 넣기</button>}</> : it?.hint?.map((h) => <span key={h} className="sub">{h}</span>)}
        {book?.can && st !== 'na' && BOOKS[it!.k] && !made(it!.k) && <div className="bd-no"><span>{book.docs ? BOOKS[it!.k].need : '이 공사의 내역서를 넣으면 여기에 자동으로 나옵니다.'}</span><Link className="btn pri" to={`/projects/${pid}/boq${book.docs ? '?' + BOOKS[it!.k].go[0] : ''}`}>{book.docs ? BOOKS[it!.k].go[1] : '내역서 넣기'}</Link></div>}
        {canEdit && !off && !late && <FileDrop multiple label={busy ? '올리는 중…' : '파일을 끌어다 놓거나 눌러서 고르세요'} onFiles={put} />}
        {it?.link && !(book?.can && BOOKS[it.k]) && <Link to={`/projects/${pid}/${it.link[0]}`}>{it.link[1]} 열기 ›</Link>}
      </div>}</div>

      <section className="card dv-side" aria-label="파일과 댓글"><div className="pj-sc" tabIndex={0} aria-label="파일과 댓글 내용">
        <h3>파일</h3>
        {it && stale(it.k) && <div className="dv-warn"><b>{BOOKS[it.k] ? '내역서나 공통 정보가 바뀌었습니다' : '양식에 들어가는 값이 바뀌었습니다'}</b><span>이 파일에는 예전 값이 들어 있습니다. {BOOKS[it.k] ? '내역서에서 불러와' : '양식을 열어'} 다시 저장해 주세요.</span></div>}
        {now.map(fileRow)}
        {shared.length > 0 && <span className="muted">{shared[0].category === 'contract' ? '설계 · 계약서류' : shared[0].subcategory}에 올린 파일을 함께 씁니다.</span>}
        {!now.length && <span className="sub">없음</span>}
        {canEdit && !off && <UploadBtn busy={busy} onFiles={put} />}
        {view && it?.hint?.map((h) => <span key={h} className="muted">{h}</span>)}
        {view && it?.link && <Link className="pj-go" to={`/projects/${pid}/${it.link[0]}`}>{it.link[1]} 열기 ›</Link>}
        {it && canEdit && st !== 'file' && st !== 'same' && !parentOff(it, checks) && <div className="field"><label htmlFor="dv-st">파일 없이 표시</label><select id="dv-st" className="input" value={st === 'need' ? '' : st} disabled={busy} onChange={(e) => mark(it.k, e.target.value)}><option value="">준비 전</option><option value="ready">준비됨</option><option value="na">해당 없음</option></select></div>}
        {old.length > 0 && <><h3>이전 파일</h3>{old.map((x) => <div key={x.id} className="dv-old"><span>v{x.version} · {dt(x.created_at)}</span><button className="link" onClick={() => get(x)}>받기</button></div>)}</>}
        {it && <><h3>댓글</h3><DocTalk key={it.k} pid={pid} item={it.k} /></>}
      </div></section></>}
    </div>
    {add && stage && <AddDoc pid={pid} site={data!} stage={stage} onClose={() => setAdd(false)} onDone={(k) => { reload().then(() => setSp({ s: stage.k, d: k })); }} />}
    {pack && stage && <Pack stage={{ ...stage, items: stage.items.map((x) => ({ ...x, name: label(x) })) }} docs={docs} checks={checks} name={ven && forms.subs.length > 1 ? `${ven.n}_${name}` : name} onClose={() => setPack(false)} />}
  </>;

  function line(k: string, label: string, [c, t]: [string, string] | string[], kid: boolean) {
    const on = k === cur && !common;
    return <button key={k} className={'dv-l' + (kid ? ' kid' : '') + (on ? ' on' : '')} aria-current={on || undefined} onClick={() => { setSel(''); go(k); setSide(false); }}><span>{label}</span><em className={c}>{t}</em></button>;
  }
}

function UploadBtn({ busy, onFiles }: { busy: boolean; onFiles: (f: File[]) => void }) {
  const ref = useRef<HTMLInputElement>(null);
  return <><button className="btn sm" disabled={busy} onClick={() => ref.current?.click()}>{busy ? '올리는 중…' : '새 파일 올리기'}</button>
    <input ref={ref} type="file" hidden multiple onChange={(e) => { onFiles(Array.from(e.target.files || [])); e.target.value = ''; }} /></>;
}

/** PDF · 사진은 화면에서 바로, 나머지(한글 · 엑셀 · DWG)는 받아서 열기. 형식을 정해 열어 올린 파일이 화면에서 실행되지 않게 함 */
const TYPE: Record<string, string> = { PDF: 'application/pdf', JPG: 'image/jpeg', JPEG: 'image/jpeg', PNG: 'image/png', WEBP: 'image/webp', GIF: 'image/gif' };
const typeOf = (d: Pick<DocRow, 'file_name'>) => TYPE[ext(d.file_name)];
function useBlobUrl(doc: Pick<DocRow, 'id' | 'file_name' | 'storage_path'>) {
  const [s, setS] = useState<{ url?: string; err?: string }>({});
  useEffect(() => {
    const type = typeOf(doc); if (!type) return;
    let live = true, url = '';
    fileBlob(doc.storage_path).then((b) => { url = URL.createObjectURL(new Blob([b], { type })); if (live) setS({ url }); else URL.revokeObjectURL(url); }).catch((e) => live && setS({ err: e.message }));
    return () => { live = false; if (url) URL.revokeObjectURL(url); };
  }, [doc.id]);
  return s;
}
export function Preview({ doc, onGet }: { doc: Pick<DocRow, 'id' | 'file_name' | 'storage_path'>; onGet: () => void }) {
  const type = typeOf(doc);
  const { url, err } = useBlobUrl(doc);
  if (err) return <div className="dv-none"><b>파일을 열지 못했습니다</b><span className="sub">{err}</span></div>;
  if (!type) return <div className="dv-none"><b>{doc.file_name}</b><span className="sub">{ext(doc.file_name)} 파일은 화면에서 볼 수 없습니다. 받아서 열어 주세요.</span><button className="btn" onClick={onGet}>받기</button></div>;
  if (!url) return <Loading />;
  return type === 'application/pdf' ? <><iframe title={doc.file_name} src={url + '#navpanes=0&view=FitH'} /><a className="btn dv-open" href={url} target="_blank" rel="noreferrer">PDF 새 창으로 보기</a></> : <div className="dv-img"><img src={url} alt={doc.file_name} /></div>;
}
function PrintBtn({ doc }: { doc: DocRow }) {
  const toast = useToast();
  const type = typeOf(doc);
  if (!type) return null;
  const print = async () => {
    try {
      const url = URL.createObjectURL(new Blob([await fileBlob(doc.storage_path)], { type }));
      const f = document.createElement('iframe'); f.className = 'print-frame'; f.title = '인쇄';
      const go = () => { f.contentWindow!.focus(); f.contentWindow!.print(); setTimeout(() => { f.remove(); URL.revokeObjectURL(url); }, 60000); };
      if (type === 'application/pdf') { f.onload = go; f.src = url; document.body.append(f); }
      else { document.body.append(f); const im = f.contentDocument!.createElement('img'); im.style.cssText = 'max-width:100%;max-height:100vh;display:block;margin:auto'; im.onload = go; im.src = url; f.contentDocument!.body.append(im); }
    } catch (e: any) { toast(e.message); }
  };
  return <button className="btn sm dv-print" onClick={print}>인쇄</button>;
}

function DocTalk({ pid, item }: { pid: string; item: string }) {
  const { profile, canEdit } = useAuth();
  const toast = useToast();
  const { data, reload } = useLoad(() => q<any[]>(sb.from('site_doc_comments').select('*, author:author_id(name, username)').eq('project_id', pid).eq('item', item).order('created_at')), [pid, item]);
  const run = async (f: PromiseLike<any>) => { try { await q(f as any); await reload(); return true; } catch (e: any) { toast(e.message); return false; } };
  return <>
    {data?.map((c) => <div key={c.id} className="rc-c"><b>{who(c.author)}</b><span className="muted">{dt(c.created_at)}</span>{(c.author_id === profile!.id || canEdit) && <button className="link" onClick={() => confirm('이 댓글을 지울까요?') && run(sb.from('site_doc_comments').delete().eq('id', c.id))}>지우기</button>}<div className="pf-text">{c.body}</div></div>)}
    <CommentBox onSend={(t) => run(sb.from('site_doc_comments').insert({ project_id: pid, item, body: t, author_id: profile!.id }))} />
  </>;
}

/** 전체 받기: PDF 한 권 또는 원본 묶음. 빠지는 서류를 먼저 알려 줌 */
function Pack({ stage, docs, checks, name, onClose }: { stage: Stage; docs: DocRow[]; checks: Record<string, string>; name: string; onClose: () => void }) {
  const toast = useToast();
  const p = plan(stage, docs, checks);
  const [pdf, setPdf] = useState(p.pdf.length > 0);
  const [step, setStep] = useState('');
  const [bad, setBad] = useState<string[]>([]);
  const list = pdf ? p.pdf : p.entries, cut = p.missing.length + (pdf ? p.noPdf.length : 0);
  const go = async () => {
    setStep('준비 중'); setBad([]);
    try {
      const b = await (pdf ? packPdf : packZip)(list, `${stage.name}_${name}`, (i, n) => setStep(`${i} / ${n}`));
      if (b.length) { setBad(b); setStep(''); return; }
      toast('받았습니다'); onClose();
    } catch (e: any) { toast('받지 못했습니다: ' + e.message); setStep(''); }
  };
  const opt = (v: boolean, t: string, s: string, n: number) => <label className={'dv-op' + (pdf === v ? ' on' : '')}><input type="radio" name="pack" checked={pdf === v} disabled={!n || !!step} onChange={() => setPdf(v)} /><span><b>{t}</b><small>{s}</small></span></label>;
  return <Modal title={`${stage.name} 전체 받기`} onClose={onClose} foot={<><button className="btn" onClick={onClose}>{bad.length ? '닫기' : '취소'}</button><button className="btn pri" disabled={!list.length || !!step} onClick={go}>{step ? `받는 중 ${step}` : list.length ? `${cut ? '빼고 ' : ''}${list.length}종 받기` : '받을 서류가 없습니다'}</button></>}>
    {opt(true, 'PDF 한 권', '서류를 순서대로 이어 붙입니다. 인쇄 · 제출용', p.pdf.length)}
    {opt(false, '원본 파일 묶음 (ZIP)', '한글, 엑셀, DWG 원본이 번호 순서대로 들어 있습니다. 수정용', p.entries.length)}
    {p.missing.length > 0 && <div className="dv-warn"><b>파일이 없는 서류 {p.missing.length}종은 빠집니다</b><span>{p.missing.join(' / ')}</span></div>}
    {pdf && p.noPdf.length > 0 && <div className="dv-warn"><b>PDF가 없어 빠지는 서류 {p.noPdf.length}종</b><span>{p.noPdf.map((e) => `${e.it.name} (${[...new Set(e.files.map((f) => ext(f.file_name)))].join(', ')}만 있음)`).join(' / ')}</span></div>}
    {bad.length > 0 && <div className="banner red">잠겨 있거나 열 수 없어 넣지 못한 파일 {bad.length}개: {bad.join(', ')}. 나머지는 받았습니다.</div>}
  </Modal>;
}
