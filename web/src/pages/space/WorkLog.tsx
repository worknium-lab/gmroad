// 업무일지: 지금은 기본 양식만. 회사 양식이 정해지면 FIELDS 와 화면을 바꿈 (내용은 work_logs.body 에 그대로)
import { useState } from 'react';
import { q, sb } from '../../lib/supabase';
import { useAuth } from '../../lib/auth';
import { dateK, dt, today } from '../../lib/format';
import { useLoad, useToast, Loading, ErrorBox, Empty, Pill } from '../../lib/ui';

const FIELDS = [['work', '오늘 한 일', 6], ['plan', '내일 할 일', 4], ['note', '특이사항 · 건의', 3]] as const;
type Body = Partial<Record<(typeof FIELDS)[number][0], string>>;
type Log = { id: string; author_id: string; log_date: string; body: Body; submitted_at: string | null; updated_at: string };
const State = ({ l }: { l: Log }) => <Pill c={l.submitted_at ? 'green' : 'orange'}>{l.submitted_at ? '제출' : '작성 중'}</Pill>;

export default function WorkLog() {
  const { profile } = useAuth();
  const [date, setDate] = useState(today());
  const [dirty, setDirty] = useState(false);
  const mine = useLoad(() => q<Log[]>(sb.from('work_logs').select('*').eq('author_id', profile!.id).order('log_date', { ascending: false }).limit(60)), []);
  const others = useLoad(async () => {
    const [ls, ps] = await Promise.all([
      q<Log[]>(sb.from('work_logs').select('*').neq('author_id', profile!.id).order('log_date', { ascending: false }).limit(200)),   // 볼 수 있는 것만 옴 (RLS)
      q<{ id: string; name: string; dept: string | null }[]>(sb.from('v_directory').select('id, name, dept')),
    ]);
    return { ls, who: new Map(ps.map((p) => [p.id, p])) };
  }, []);
  // 아직 안 쓴 날은 목록에 없으므로 60건 밖의 날짜도 따로 확인
  const one = useLoad(() => q<Log | null>(sb.from('work_logs').select('*').eq('author_id', profile!.id).eq('log_date', date).maybeSingle()), [date]);
  const [day, setDay] = useState('');
  const [open, setOpen] = useState('');
  if (mine.error || one.error) return <ErrorBox msg={(mine.error || one.error)!} />;
  if (!mine.data) return <Loading />;
  const go = (d: string) => { if (!d || d === date || (dirty && !confirm('저장하지 않은 내용이 있습니다. 다른 날짜로 갈까요?'))) return; setDirty(false); one.setData(null); setDate(d); };
  const prev = mine.data.find((l) => l.log_date < date && l.body.plan);
  const ls = (others.data?.ls || []).filter((l) => !day || l.log_date === day);
  const name = (l: Log) => others.data?.who.get(l.author_id)?.name || '-';
  return (<>
    <div><h1>업무일지</h1><p className="sub" style={{ margin: '4px 0 0' }}>오늘 한 일과 내일 할 일을 날짜별로 남깁니다.</p></div>
    <section className="card">
      <div className="card-h"><div className="row"><h2>{dateK(date)} 업무일지</h2>{one.data && <State l={one.data} />}</div>
        <input type="date" className="input" style={{ width: 170 }} aria-label="업무일지 날짜" value={date} max={today()} onChange={(e) => go(e.target.value)} /></div>
      {one.loading ? <Loading /> : <Form key={date + (one.data?.id || '')} date={date} log={one.data} prev={prev} onDirty={setDirty} onSaved={async () => { setDirty(false); await Promise.all([mine.reload(), one.reload()]); }} />}
    </section>
    <section className="card"><h2>내 업무일지</h2>
      {mine.data.map((l) => <button key={l.id} type="button" className="log-row" onClick={() => { go(l.log_date); window.scrollTo({ top: 0, behavior: 'smooth' }); }}>
        <b className="num">{l.log_date.replace(/-/g, '.')}</b><span className="t">{l.body.work || '(내용 없음)'}</span><State l={l} /></button>)}
      {!mine.data.length && <Empty>아직 쓴 업무일지가 없습니다.</Empty>}
    </section>
    {others.error && <ErrorBox msg={others.error} />}
    {!!others.data?.ls.length && <section className="card">
      <div className="card-h"><h2>직원 업무일지</h2><div className="row"><input type="date" className="input" style={{ width: 170 }} aria-label="직원 업무일지 날짜" value={day} onChange={(e) => setDay(e.target.value)} />{day && <button className="btn sm" onClick={() => setDay('')}>전체</button>}</div></div>
      {ls.map((l) => <div key={l.id}>
        <button type="button" className="log-row" aria-expanded={open === l.id} onClick={() => setOpen(open === l.id ? '' : l.id)}><b className="num">{l.log_date.replace(/-/g, '.')}</b><b>{name(l)}</b><span className="t">{l.body.work}</span></button>
        {open === l.id && <div className="log-view">{FIELDS.map(([k, label]) => l.body[k] && <div key={k}><b className="muted">{label}</b><p>{l.body[k]}</p></div>)}<span className="muted">{dt(l.submitted_at)} 제출{l.updated_at.slice(0, 16) > l.submitted_at!.slice(0, 16) && ` · ${dt(l.updated_at)} 고침`}</span></div>}</div>)}
      {!ls.length && <Empty>이 날짜에 제출한 업무일지가 없습니다.</Empty>}
    </section>}
  </>);
}

function Form({ date, log, prev, onDirty, onSaved }: { date: string; log: Log | null; prev?: Log; onDirty: (d: boolean) => void; onSaved: () => Promise<void> }) {
  const toast = useToast();
  const { profile } = useAuth();
  const [b, setB] = useState<Body>(log?.body || {});
  const [busy, setBusy] = useState(false);
  const set = (k: keyof Body, v: string) => { setB((x) => ({ ...x, [k]: v })); onDirty(true); };
  const save = async (submit: boolean) => {
    if (submit && !b.work?.trim()) return toast('오늘 한 일을 적어 주세요');
    setBusy(true);
    try {
      await q(sb.from('work_logs').upsert({ author_id: profile!.id, company_id: profile!.company_id, log_date: date, body: b, submitted_at: log?.submitted_at || (submit ? new Date().toISOString() : null) }, { onConflict: 'author_id,log_date' }));
      toast(submit ? '제출했습니다' : '임시 저장했습니다'); await onSaved();
    } catch (e: any) { toast('저장 실패: ' + e.message); }
    setBusy(false);
  };
  const del = async () => { if (!confirm(`${date} 업무일지를 지울까요?`)) return; try { await q(sb.from('work_logs').delete().eq('id', log!.id)); toast('지웠습니다'); await onSaved(); } catch (e: any) { toast(e.message); } };
  return (<>
    {FIELDS.map(([k, label, rows]) => <div key={k} className="field">
      <label htmlFor={'wl-' + k}>{label}</label><textarea id={'wl-' + k} className="input" rows={rows} value={b[k] || ''} onChange={(e) => set(k, e.target.value)} />
      {k === 'work' && prev && !b.work && <button className="btn sm" style={{ alignSelf: 'flex-start' }} onClick={() => set('work', prev.body.plan!)}>{dateK(prev.log_date)}에 적은 '내일 할 일' 가져오기</button>}
    </div>)}
    <div className="row">
      {log?.submitted_at ? <button className="btn pri" disabled={busy} onClick={() => save(true)}>고친 내용 저장</button>
        : <><button className="btn" disabled={busy} onClick={() => save(false)}>임시 저장</button><button className="btn pri" disabled={busy} onClick={() => save(true)}>제출</button></>}
      {log && <button className="btn" onClick={del}>지우기</button>}
      <span className="muted">작성 중인 글은 본인만, 제출하면 회사 관리자와 대표이사도 봅니다.</span></div>
  </>);
}
