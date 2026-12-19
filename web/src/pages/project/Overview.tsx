// 프로젝트 첫 화면: 1 프로젝트 기록 · 2 서류현황 · 3 현장현황. PC는 3열(화면 높이 고정, 칸 안에서 스크롤), 폰은 하나씩 (사용자 지정 2026-12-19)
import { bookDocs, stageOf } from '../../lib/boqBook';
import { useState } from 'react';
import { Link } from 'react-router-dom';
import Records from './Records';
import { SUB_DOCS } from './Docs';
import { sb, q } from '../../lib/supabase';
import { Project } from '../../lib/data';
import { useAuth } from '../../lib/auth';
import { dateK, REPORT, today, pct } from '../../lib/format';
import { FREE, countOf, loadSiteDocs } from '../../lib/siteDocs';
import { AddStage } from './AddDoc';
import { newest } from '../../lib/docPack';
import { signedUrls } from '../../lib/files';
import { ext } from '../../lib/records';
import { useFill } from '../../lib/fill';
import { useLoad, useSigned, useToast, Pill, Bar } from '../../lib/ui';

const COLS = [['rec', '기록'], ['doc', '서류'], ['site', '현장']] as const;

export default function Overview({ p }: { p: Project }) {
  const [at, setAt] = useState<'rec' | 'doc' | 'site'>('rec');                  // 폰에서 보이는 칸
  const ref = useFill<HTMLDivElement>();
  return <>
    <div className="pj-seg" role="group" aria-label="보기">{COLS.map(([k, l]) => <button key={k} aria-pressed={at === k} className={at === k ? 'on' : ''} onClick={() => setAt(k)}>{l}</button>)}</div>
    <div ref={ref} className={'pj-3 at-' + at}>
      <Records pid={p.id} mode="col" />
      <DocList p={p} />
      <SiteNow p={p} />
    </div>
  </>;
}

/* ---------- 2 서류현황: 단계마다 한 줄 + 서류 보기 ---------- */
function DocList({ p }: { p: Project }) {
  const sub = p.work_type === 'subcontract';
  const { canEdit } = useAuth();
  const [add, setAdd] = useState(false);
  const { data, error, reload } = useLoad(async () => {
    const [d, boq] = await Promise.all([loadSiteDocs(p.id),
      sb.rpc('can_boq', { p: p.id }).then(async (r) => (r.data ? Promise.all([q<any[]>(sb.from('boq_revisions').select('kind').eq('project_id', p.id)), bookDocs(p.id)]) : null))]);
    return { ...d, boq: boq && boq[0], book: boq && boq[1] };
  }, [p.id]);
  const to = (s: string) => `/projects/${p.id}/${s}`;
  const row = (k: string, name: string, st: string, link: string, on: boolean, btn = '서류 보기', ok = false) => (
    <div key={k} className={'pj-l' + (on ? '' : ' z')}><span>{name}</span><em className={ok ? 'ok' : ''}>{st}</em><Link className="btn" aria-label={`${name} ${btn}`} to={link}>{btn}</Link></div>);
  const docs = data?.docs || [], checks = data?.checks || {};
  const base = docs.filter((d) => d.category !== 'construction').length;
  const boqSt = !data ? '' : data.boq === null ? '권한 없음' : data.book ? stageOf(data.book) : !data.boq.length ? '설계내역서 전' : ({ final: '준공내역서', change: '변경내역서', contract: '도급내역서', design: '설계내역서' } as any)[['final', 'change', 'contract', 'design'].find((k) => data.boq!.some((b) => b.kind === k))!];
  const etc = docs.filter((d) => d.category === 'construction' && FREE.includes(d.subcategory)).length;
  return (
    <section className="card" aria-label="서류현황">
      <div className="pj-hd"><h2>서류현황</h2>{!sub && canEdit && <button className="btn sm pri" disabled={!data} onClick={() => setAdd(true)}>서류 추가</button>}</div>
      {error && <div className="banner red">{error}</div>}
      <div className="pj-sc g0" tabIndex={0} aria-label="서류 단계 목록">
        {data && (sub ? <>
          {SUB_DOCS.map((x) => { const has = x.slots.filter(([k]) => docs.some((d) => d.category === 'contract' && d.subcategory === k)).length; const ok = x.any ? has > 0 : has === x.slots.length;
            return row(x.title, x.title, ok ? '완료' : x.slots.length > 2 && has ? `${has} / ${x.slots.length}` : '없음', to('docs'), has > 0, '서류 보기', ok); })}
          {row('boq', '내역서', boqSt, to('boq'), !!(data.book || data.boq?.length), '내역서 열기')}
        </> : <>
          {row('design', '설계 · 계약서류', base ? `파일 ${base}개` : '파일 없음', to('docs'), !!base)}
          {row('boq', '내역서', boqSt, to('boq'), !!(data.book || data.boq?.length), '내역서 열기')}
          {data.shown.map((s) => { const c = countOf(s, docs, checks); const ok = c.total > 0 && c.done === c.total;
            return row(s.k, s.name, !c.total ? '해당 없음' : ok ? '완료' : c.done ? `${c.done} / ${c.total}` : '시작 전', to('construction?s=' + s.k), c.done > 0, '서류 보기', ok); })}
          {!!etc && row('etc', '그 밖의 서류', `파일 ${etc}개`, to('construction?s=etc'), true)}
          {canEdit && <span className="sub pj-more">필요한 서류는 '서류 추가'로 만듭니다.</span>}
        </>)}
      </div>
      {add && data && <AddStage pid={p.id} site={data} onClose={() => setAdd(false)} onDone={reload} />}
    </section>);
}

/* ---------- 3 현장현황: 공정률 · 위치별 사진 · 도면 · 오늘 작업일보 · 확인할 일 ---------- */
const SHOTS = ['시공 전', '시공 중', '시공 후'];
function SiteNow({ p }: { p: Project }) {
  const toast = useToast();
  const [loc, setLoc] = useState('');
  const { data, error } = useLoad(async () => {
    const [prog, photos, dwgs, rep, wait, reqs] = await Promise.all([
      q<any[]>(sb.from('v_location_progress').select('*').eq('project_id', p.id)),
      q<any[]>(sb.from('photos').select('id, location_id, kind, storage_path, thumb_path, taken_at').eq('project_id', p.id).in('kind', SHOTS).order('taken_at', { ascending: false }).limit(600)),
      q<any[]>(sb.from('documents').select('*').eq('project_id', p.id).eq('category', 'drawing').order('file_name')),
      q<any>(sb.from('daily_reports').select('*, daily_crews(headcount), daily_equipment(name)').eq('project_id', p.id).order('report_date', { ascending: false }).limit(1).maybeSingle()),
      sb.from('progress_entries').select('id', { count: 'exact', head: true }).eq('project_id', p.id).eq('status', 'pending').then((r) => r.count || 0),
      sb.from('requests').select('id', { count: 'exact', head: true }).eq('project_id', p.id).neq('status', 'done').then((r) => r.count || 0),
    ]);
    return { prog, photos, dwgs: newest(dwgs), rep, wait, reqs };
  }, [p.id]);
  const prog = data?.prog || [];
  const works = [...new Map(prog.map((r) => [r.work_item_id, r])).values()].sort((a, b) => a.work_sort - b.work_sort).map((w) => {
    const rs = prog.filter((r) => r.work_item_id === w.work_item_id), d = rs.reduce((s, r) => s + Number(r.design_qty), 0);
    return { id: w.work_item_id, name: w.work_name, v: d ? (rs.reduce((s, r) => s + Number(r.done_qty), 0) / d) * 100 : 0 };
  });
  const many = new Set(prog.map((r) => r.facility_id)).size > 1;
  const locs = [...new Map(prog.map((r) => [r.location_id, { id: r.location_id, name: (many ? r.facility_name + ' ' : '') + r.location_name, f: r.facility_name + r.facility_id, a: r.facility_sort, b: r.location_sort }])).values()].sort((x, y) => x.a - y.a || x.f.localeCompare(y.f) || x.b - y.b);
  const cur = locs.find((l) => l.id === loc) || locs.find((l) => data?.photos.some((x) => x.location_id === l.id)) || locs[0];
  const shots = SHOTS.map((k) => ({ k, ph: data?.photos.find((x) => x.kind === k && x.location_id === cur?.id) }));
  const urls = useSigned(shots.map((s) => s.ph && (s.ph.thumb_path || s.ph.storage_path)));
  const open = async (d: any) => { const w = window.open('', '_blank'); try { const u = (await signedUrls([d.storage_path]))[d.storage_path]; if (!u) throw new Error('파일을 열지 못했습니다'); if (w) w.location.href = u; } catch (e: any) { w?.close(); toast(e.message); } };
  const to = (s: string) => `/projects/${p.id}/${s}`;
  const r = data?.rep, now = r?.report_date === today();
  return (
    <section className="card" aria-label="현장현황">
      <div className="pj-hd"><h2>현장현황</h2><Link to={to('site')}>현장 현황 ›</Link></div>
      {error && <div className="banner red">{error}</div>}
      {data && <div className="pj-sc" tabIndex={0} aria-label="현장현황 내용">
        <div className="pj-big"><b className="num">{pct(p.summary?.progress_pct)}</b><span className="sub">공정률</span></div><Bar teal v={Number(p.summary?.progress_pct || 0)} />
        {works.map((w) => <div key={w.id} className="pj-wk"><span>{w.name}</span><Bar teal v={w.v} /><span className="num">{Math.round(w.v)}%</span></div>)}
        {!works.length && <span className="sub">공사 구성에서 위치와 공종을 넣으면 공정률이 나옵니다.</span>}

        <h3>위치별 사진</h3>
        {locs.length > 8 ? <select className="input" aria-label="위치" value={cur?.id} onChange={(e) => setLoc(e.target.value)}>{locs.map((l) => <option key={l.id} value={l.id}>{l.name}</option>)}</select>
          : locs.length > 0 && <div className="pj-locs" role="group" aria-label="위치">{locs.map((l) => <button key={l.id} aria-pressed={l.id === cur?.id} className={l.id === cur?.id ? 'on' : ''} onClick={() => setLoc(l.id)}>{l.name}</button>)}</div>}
        <div className="pj-shots">{shots.map(({ k, ph }) => ph ? <Link key={k} to={`/photos/${p.id}?photo=${ph.id}`}>{urls[ph.thumb_path || ph.storage_path] && <img src={urls[ph.thumb_path || ph.storage_path]} alt={`${cur?.name} ${k}`} loading="lazy" />}<span>{k}</span></Link> : <div key={k}><span>{k}<br />없음</span></div>)}</div>
        <Link className="pj-go" to={`/photos/${p.id}`}>사진 모두 보기 ›</Link>

        <h3>도면</h3>
        {data.dwgs.slice(0, 6).map((d) => <button key={d.id} className="rc-file" onClick={() => open(d)}><i>{ext(d.file_name)}</i><span>{d.file_name}</span></button>)}
        {!data.dwgs.length && <span className="sub">아직 도면이 없습니다.</span>}
        {data.dwgs.length > 6 && <Link className="pj-go" to={to('site?v=drawings')}>도면 {data.dwgs.length}장 모두 보기 ›</Link>}

        <h3>{now || !r ? '오늘 작업일보' : `${dateK(r.report_date)} 작업일보`} {now ? <Pill c={REPORT[r.status][1]}>{REPORT[r.status][0]}</Pill> : !r && <Pill>작성 전</Pill>}</h3>
        {r && <span className="sub">{[r.work_note, `${r.daily_crews.reduce((s: number, c: any) => s + c.headcount, 0)}명`, ...r.daily_equipment.map((e: any) => e.name), r.weather].filter(Boolean).join(' / ')}</span>}

        <h3>확인할 일</h3>
        {!data.wait && !data.reqs && <span className="sub">없습니다.</span>}
        {!!data.wait && <Link className="pj-todo" to={to('progress')}><span>수량 승인 대기</span><b>{data.wait}건</b></Link>}
        {!!data.reqs && <Link className="pj-todo" to={to('site?v=requests')}><span>자료요청</span><b>{data.reqs}건</b></Link>}

        <h3>바로 가기</h3>
        <div className="pj-links">{[['progress', '공정률'], ['structure', '공사 구성'], ['materials', '자재'], ['labor', '노무비'], ['meeting', '회의록 · 스토리'], ['site', '작업일보']].map(([k, l]) => <Link key={k} className="btn" to={to(k)}>{l}</Link>)}</div>
      </div>}
    </section>);
}
