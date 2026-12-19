// 착공계 양식 작성: 공통 정보를 한 번 넣고 → 종이를 보면서 서류마다 정할 것만 채우고 → 저장하면 PDF가 서류함(documents)에 들어감 (2026-12-19 확정 시안)
import { useEffect, useMemo, useRef, useState } from 'react';
import { sb, q } from '../../lib/supabase';
import { saveBlob } from '../../lib/files';
import { useAuth } from '../../lib/auth';
import { Project } from '../../lib/data';
import { birth, CO_KEYS, COMMON, Common, commonOf, hangul, money, Person, Role, ROLES, Saved, setCommon } from '../../lib/forms/common';
import { fileName, FORMS, makeForm, stamp } from '../../lib/forms/templates';
import type { Ctx, Field } from '../../lib/forms/parts';
import { AMTS, laborBox } from '../../lib/forms/law';
import { byVen, VEN, withVen } from '../../lib/forms/bookDocs';
import type { SubSum } from '../../nimest/summary';
import { missing, toPdf } from '../../lib/forms/paper';
import { SCHEDULE, INPUT } from '../../lib/forms/grid';
import { PLANS } from '../../lib/forms/plans';
import { digits, In, Paper, Works } from './FormParts';
import { GridEdit } from './GridEdit';
import { PlanSide } from './PlanEdit';
import { Modal, useToast } from '../../lib/ui';

type Data = Record<string, any>;
/** 다른 공사에서 전에 쓴 공정표 · 투입계획 · 계획서 */
export type Past = { item: string; data: any; project_id: string; updated_at: string; projects: { name: string; client: string | null } | null };
export type Run = (k: string, fn: () => Promise<void>) => Promise<void>;
/** 양식에 넣은 값: 서버에서 읽고, 고치면 잠시 뒤 저절로 저장 (체험 계정은 화면에만 남음) */
export function useForms(p: Project, docNames: (d: Data) => string[], dual = false, more: Pick<Ctx, 'book' | 'na'> = {}) {
  const { canEdit, companies, profile, guest } = useAuth();
  const [data, setData] = useState<Data | null>(null);
  const [past, setPast] = useState<Saved[]>([]);
  const [olds, setOlds] = useState<Past[]>([]);
  const [state, setState] = useState<'' | 'wait' | 'ok' | 'err'>('');
  const [err, setErr] = useState('');
  const dirty = useRef(new Set<string>()), now = useRef<Data>({}), timer = useRef<any>(), chain = useRef<Promise<any>>(Promise.resolve());
  useEffect(() => { if (!canEdit) return; let live = true;
    Promise.all([q<any[]>(sb.from('site_doc_forms').select('item, data').eq('project_id', p.id)), q<any[]>(sb.from('site_doc_forms').select('data').eq('item', COMMON).neq('project_id', p.id).order('updated_at', { ascending: false }).limit(20)),
      q<Past[]>(sb.from('site_doc_forms').select('item, data, project_id, updated_at, projects(name, client)').in('item', [SCHEDULE, INPUT, ...Object.keys(PLANS)]).neq('project_id', p.id).order('updated_at', { ascending: false }).limit(40))])
      .then(([mine, old, more]) => { if (!live) return; setOlds(more); now.current = Object.fromEntries(mine.map((r) => [r.item, r.data])); setData(now.current); setPast(old.map((r) => r.data)); }).catch((e) => live && setErr(e.message));
    return () => { live = false; }; }, [p.id]);
  /** 아직 저장하지 않은 값을 저장. 겹치지 않게 차례로 */
  const flush = () => { clearTimeout(timer.current); return (chain.current = chain.current.catch(() => {}).then(async () => {
    const keys = [...dirty.current]; if (!keys.length || guest) return; dirty.current.clear();
    try { await q(sb.from('site_doc_forms').upsert(keys.map((item) => ({ project_id: p.id, item, data: now.current[item], updated_by: profile!.id, updated_at: new Date().toISOString() })))); if (!dirty.current.size) setState('ok'); }
    catch (e) { keys.forEach((k) => dirty.current.add(k)); setState('err'); throw e; }
  })); };
  const put = (item: string, v: any) => { now.current = { ...now.current, [item]: v }; setData(now.current); dirty.current.add(item); if (guest) return; setState('wait'); clearTimeout(timer.current); timer.current = setTimeout(() => flush().catch(() => {}), 1200); };
  const end = useRef(flush); end.current = flush;
  useEffect(() => { const ask = (e: BeforeUnloadEvent) => { if (dirty.current.size && !guest) { end.current().catch(() => {}); e.preventDefault(); } }; window.addEventListener('beforeunload', ask); return () => { window.removeEventListener('beforeunload', ask); end.current().catch(() => {}); }; }, [guest]);

  const saved: Saved = data?.[COMMON] || {}, both = (n: Common): Common => (dual ? { ...n, people: { ...n.people, safety: n.people.manager } } : n),   // 겸임: 안전관리자 자리에 현장대리인. 따로 넣어 둔 안전관리자는 지우지 않음
    { base, now: c } = useMemo(() => { const x = commonOf(p, companies, past, saved); return { base: x.base, now: both(x.now) }; }, [p, companies, past, data, dual]);
  const co = (s: Saved): Saved => { const v = commonOf(p, companies, past, s).now; return { ...s, co: Object.fromEntries(CO_KEYS.map((k) => [k, v[k]])) }; };
  /** 지난 공사의 계획서를 이번 공사로. 날짜와 공정표에서 오는 값은 빼고, 발주처가 다르면 담당자도 뺌 */
  const carry = (x: Past): Data => { const out: Data = { _from: { id: x.project_id, name: x.projects?.name || '지난 공사', at: String(x.data.date || x.updated_at).slice(0, 7) } };
    for (const d of PLANS[x.item]?.fields || []) if (d.k !== 'date' && d.k !== 'jobs' && typeof x.data[d.k] === 'string' && !(d.k === 'office' && (x.projects?.client || '') !== c.client)) out[d.k] = x.data[d.k]; return out; };
  /** 이 공사에서 아직 손대지 않은 계획서는 가장 최근 공사의 내용으로 보임. 처음 고치거나 저장할 때 이 공사의 값으로 남음 */
  const full = (): Data => { const out = { ...now.current }; for (const k of Object.keys(PLANS)) if (!out[k]) { const x = olds.find((y) => y.item === k); if (x) out[k] = carry(x); } return out; };
  /* 하도급사마다 따로: 지금 고른 하도급사의 값은 제자리에, 나머지는 VEN 안에 넣어 둠. 바꾸면 통째로 바꿔 끼움 */
  const subs: SubSum[] = more.book?.subs || [], venOf = (d: Data | null) => subs.find((x) => x.id === d?.[VEN]?.v) ?? subs[0], ven = venOf(data);
  const setVen = (id: string) => { const cur = now.current, st = cur[VEN] || {}, from = st.v ?? subs[0]?.id; if (!from || from === id) return;
    const mine = Object.fromEntries(Object.entries(cur).filter(([k, v]) => byVen(k) && v && Object.keys(v as object).length)), by = { ...(st.by || {}), [from]: mine }, nx: Data = by[id] || {}; delete by[id];
    for (const k of new Set([...Object.keys(mine), ...Object.keys(nx)])) put(k, nx[k] || {}); put(VEN, { v: id, by }); };
  useEffect(() => { const v = data?.[VEN]?.v; if (v && subs.length && !subs.some((x) => x.id === v)) setVen(subs[0].id); }, [data, more.book]);      // 고른 하도급사가 내역서에서 지워졌으면 첫 하도급사로
  const make = (item: string) => makeForm(item, both(commonOf(p, companies, past, now.current[COMMON] || {}).now), full(), docNames(now.current), { ...more, ven: venOf(now.current) });
  return { pid: p.id, data, err, subs, ven, setVen, get: (item: string, k: string) => make('subnote.direct').ctx.get(item, k), state, olds, carry, val: (item: string): any => full()[item] || {}, flush, put, base, c, guest, past, dual,
    set: (item: string, k: string, v: any) => { const o = full()[item] || {}; put(item, { ...o, [k]: v, ...(o._from && k[0] !== '_' ? { _ok: [...new Set([...(o._ok || []), k])] } : {}) }); },
    setC: (k: keyof Common, v: any) => put(COMMON, co(setCommon(now.current[COMMON] || {}, base, k, v))),
    setP: (r: Role, v: Person) => put(COMMON, co({ ...(now.current[COMMON] || {}), people: { ...(now.current[COMMON]?.people || {}), [r]: v } })),
    make };
}
export type Forms = ReturnType<typeof useForms>;
export const stateText = (f: Forms) => (f.guest ? '체험 계정은 저장되지 않습니다' : { '': '', wait: '저장 중…', ok: '넣은 값은 저장됨', err: '저장하지 못했습니다' }[f.state]);

function PersonFields({ f, role }: { f: Forms; role: Role }) {
  const m: Person = f.c.people[role] || {}, set = (k: keyof Person, v: string) => f.setP(role, { ...m, [k]: v });
  const known = useMemo(() => { const out = new Map<string, Person>(); const add = (ps?: any) => Object.entries(ps || {}).forEach(([r, v]: any) => { if (v?.name && !(r === role && ps === f.c.people)) { const k = v.name + (v.birth || ''); if (!out.has(k)) out.set(k, v); } }); add(f.c.people); f.past.forEach((x) => add(x.people)); return [...out]; }, [f.c.people, f.past, role]);
  const id = 'pf-' + role;
  return <>
    {known.length > 0 && <div className="field"><label htmlFor={id + 'k'}>전에 넣은 사람에서 고르기</label><select id={id + 'k'} className="input" value="" onChange={(e) => { const v = known.find(([k]) => k === e.target.value)?.[1]; if (v) f.setP(role, { ...v }); }}><option value="">고르기</option>{known.map(([k, v]) => <option key={k} value={k}>{[v.name, v.rank, v.lic].filter(Boolean).join(' · ')}</option>)}</select></div>}
    <div className="fm-2"><In id={id + 'n'} label="성명" value={m.name || ''} onChange={(v) => set('name', v)} /><In id={id + 'r'} label="직책" value={m.rank || ''} onChange={(v) => set('rank', v)} /></div>
    <In id={id + 'b'} label="주민등록번호" hint="뒤 첫 자리까지만" placeholder="900101-1" num value={m.birth || ''} onChange={(v) => set('birth', birth(v))} />
    <In id={id + 'a'} label="주소" value={m.addr || ''} onChange={(v) => set('addr', v)} />
    <In id={id + 'l'} label="면허종목" placeholder="토목 (중급)" value={m.lic || ''} onChange={(v) => set('lic', v)} />
    <In id={id + 't'} label="연락처" hint="계획서 조직도에 들어갑니다" must={false} value={m.tel || ''} onChange={(v) => set('tel', v)} />
    <div className="fm-2"><In id={id + 'o'} label="등록번호" value={m.no || ''} onChange={(v) => set('no', v)} /><In id={id + 'd'} label="면허일자" type="date" value={m.date || ''} onChange={(v) => set('date', v)} /></div>
  </>;
}

/* ---------- 서류 한 장 ---------- */
/** title: 같은 서류의 새 판인지 가르는 이름 (파일 이름이 값에 따라 바뀌는 서류) */
export type Store = (item: string, file: File, title?: string) => Promise<string>;
type Kid = { k: string; name: string; st: [string, string]; off: boolean };
export function FormEdit({ item, f, store, next, onNext, onCommon, onSaved, onLate, onGo, skip, busy: wait, dual, onDual, onPerson, kids, onKid }: { busy: boolean; dual?: boolean; onDual: (v: boolean) => void; onPerson: (r: Role) => void; kids: Kid[]; onKid: (k: string, files: File[]) => void; item: string; f: Forms; store: Store; next?: string; onNext: () => void; onCommon: () => void; onSaved: () => Promise<void>; onLate: () => void; onGo: (k: string) => void; skip: (item: string) => boolean }) {
  const toast = useToast();
  const [busy, setBusy] = useState(''), [big, setBig] = useState(false);
  const tpl = FORMS[item], { form, value, ctx } = f.make(item), n = missing(form), pdf = byVen(item) ? withVen(fileName(item, value), f.ven) : fileName(item, value), title = pdf.replace(/\.pdf$/, '');
  const also = tpl.also && !skip(tpl.also) ? tpl.also : '';
  const run: Run = async (k, fn) => { setBusy(k); try { await fn(); } catch (e: any) { toast(e.message); } setBusy(''); };
  const save = (ask = '') => {
    if (f.guest) { toast('체험 계정이라 저장되지 않습니다. 다음 서류로 넘어갑니다.'); onNext(); return; }
    const no = [n && `아직 비어 있는 곳이 ${n}곳 있습니다.`, ask].filter(Boolean); if (no.length && !confirm(no.join('\n') + '\n이대로 저장할까요?')) return;
    run('save', async () => {
      for (const k of [item, ...(also ? [also] : [])]) { const { form: x, value: v } = f.make(k), name = fileName(k, v), keep = FORMS[k].keep, doc = await store(k, new File([await toPdf(x, name.replace(/\.pdf$/, ''))], name, { type: 'application/pdf' }), fileName(k)); f.put(k, { ...f.val(k), ...(keep ? { _was: Object.fromEntries(keep.map((y) => [y, v(y)])) } : {}), _sig: stamp(x), _doc: doc }); }
      await f.flush(); await onSaved(); toast(also ? '선임계와 재직증명서를 저장했습니다' : '서류함에 저장했습니다'); onNext();
    });
  };
  const warn = tpl.check?.(value, ctx) || '', optsOf = (d: Field) => d.opts || d.optsOf?.(value, ctx) || [], picked = (d: Field) => (d.optsOf && !optsOf(d).includes(value(d.k)) ? '' : value(d.k));
  const c = f.c, pdfGet = () => run('pdf', async () => saveBlob(await toPdf(form, title), pdf)), hwp = () => run('hwp', async () => form.base ? saveBlob(await (await import('../../lib/forms/hwp')).toHwp(form.base), title + '.hwp') : saveBlob(await (await import('../../lib/forms/hwpx')).toHwpx(form, title), title + '.hwpx'));
  if (tpl.kind === 'grid') return <GridEdit item={item} f={f} form={form} title={title} next={next} busy={busy} run={run} onSave={save} onPdf={pdfGet} />;
  if (tpl.kind === 'plan') return <PlanSide item={item} tpl={tpl} f={f} form={form} value={value} title={title} next={next} busy={busy} miss={n} onSave={save} onPdf={pdfGet} onHwp={hwp} onCommon={onCommon} onPerson={onPerson} />;
  // 내역서에서 오는 금액은 칸 대신 상자로, 직접시공계획서의 노무비 칸은 접어 둠
  const fixed = (d: Field) => !!d.fix && /^sub(ok|note)\./.test(item) && !!d.fix(ctx), boxed = !!f.ven && tpl.fields.some((d) => d.k === 'sub' && fixed(d)), direct = /\.direct$/.test(item) && tpl.fields.some((d) => d.k === 'jobs'), fromBook = direct && !!ctx.book?.dir, amts: readonly string[] = AMTS, over = fromBook && amts.some((k) => typeof f.val(item)[k] === 'string');
  const bare = (extra: Data = {}) => { const o = { ...f.val(item), ...extra }; if (fromBook) for (const k of AMTS) delete o[k]; f.put(item, o); };
  const shown = tpl.fields.filter((d) => !fixed(d) && (!d.when || d.when(value, ctx))), folded = fromBook ? shown.filter((d) => amts.includes(d.k)) : [], lb = direct ? laborBox(ctx, value) : null, mny = (v: number) => money(String(v)) || '0';
  const field = (d: Field) => d.type === 'works' ? <Works key={d.k} label={d.label} must={d.must !== false} value={value(d.k)} onChange={(v) => f.set(item, d.k, v)} />
    : d.type === 'off' ? <fieldset key={d.k} className="fm-off"><legend>{d.label}</legend>{optsOf(d).map((o) => { const on = value(d.k).split('\n').filter(Boolean); return <label key={o}><input type="checkbox" checked={on.includes(o)} onChange={(e) => bare({ [d.k]: (e.target.checked ? [...on, o] : on.filter((x) => x !== o)).join('\n') })} /><span>{o}</span></label>; })}<small>내역서에 하도급사를 넣으면 여기서 고르지 않아도 됩니다.</small></fieldset>
    : d.type === 'pick' ? optsOf(d).length > 0 && <div key={d.k} className="field"><label htmlFor={'fm-' + d.k}>{d.label}</label><select id={'fm-' + d.k} className={'input' + (picked(d) ? '' : ' miss')} value={picked(d)} onChange={(e) => f.set(item, d.k, e.target.value)}>{!picked(d) && <option value="">골라 주세요</option>}{optsOf(d).map((o) => <option key={o}>{o}</option>)}</select></div>
    : d.type === 'money' ? <In key={d.k} id={'fm-' + d.k} label={d.label} num must={d.must} value={money(value(d.k))} onChange={(v) => f.set(item, d.k, digits(v))} />
    : <In key={d.k} id={'fm-' + d.k} label={d.label} type={d.type} must={d.k === 'ref' ? false : d.must} value={value(d.k)} onChange={(v) => f.set(item, d.k, v)} />;
  const bx = tpl.box?.(ctx), own = tpl.fields.filter((d) => { const z = d.bk?.(ctx), y = f.val(item)[d.k]; return !!z && typeof y === 'string' && y !== z; });
  const how = shown.find((d) => d.type === 'how'), hv = value('how') === 'late' ? 'prime' : value('how'), st = item.split('.')[0], wrong = !!ctx.book?.start && !!Number(f.c.amount) && ctx.book.start !== Number(f.c.amount);
  const row = (t: string, a: number | null, b: number) => <div><dt>{t}</dt><dd className="num">{a === null ? mny(b) : <>{mny(a)} → <b>{mny(b)}</b></>}</dd></div>;
  return <>
    <div className="dv-view fm-pap" tabIndex={0} role="region" aria-label="종이 미리보기"><Paper form={form} /></div>
    <section className="card dv-side fm-side" aria-label="양식 채우기"><div className="pj-sc" tabIndex={0} aria-label="양식 칸">
      {how && <fieldset className="fm-dual one"><legend>{how.label}</legend>{how.ways!.map(([v, t, s]) => <label key={v} className={hv === v ? 'on' : ''}><input type="radio" name="how" checked={hv === v} disabled={wait} onChange={() => (v === 'late' ? onLate() : bare({ how: v }))} /><span><b>{t}</b><small>{s}</small></span></label>)}</fieldset>}
      {lb && (fromBook || lb.now[0] + lb.now[1] > 0) && <dl className="fm-kv fm-bk"><div className="t">노무비{lb.old ? ' (당초 → 변경)' : ''}{fromBook && !over && <em>내역서에서 넣음</em>}</div>{row('직접시공', lb.old && lb.old[0], lb.now[0])}{row('하도급', lb.old && lb.old[1], lb.now[1])}{row('총 노무비', lb.old && lb.old[0] + lb.old[1], lb.now[0] + lb.now[1])}</dl>}
      {lb?.old && <span className="muted">당초는 착공계에 낸 계획서{lb.at && ` (${lb.at})`}입니다.{lb.old[0] === lb.now[0] && lb.old[1] === lb.now[1] && <b> 착공계에 낸 금액과 같아 변경으로 다시 내지 않아도 됩니다.</b>}</span>}
      {boxed && <><dl className="fm-kv fm-bk"><div className="t">내역서에서 넣은 금액<em>{f.ven!.n}</em></div><div><dt>총 도급액</dt><dd className="num">{money(c.amount) || '없음'}</dd></div><div><dt>도급액 (하도급 부분)</dt><dd className="num">{mny(f.ven!.T)}</dd></div><div><dt>하도급 금액</dt><dd className="num">{mny(f.ven!.S)}</dd></div><div><dt>하도급률</dt><dd className="num"><b>{((f.ven!.S / f.ven!.T) * 100).toFixed(2)}%</b></dd></div></dl>
        <div className="fm-2"><button className="btn sm" onClick={() => onGo(st + '.compare')}>원하도급대비</button><button className="btn sm" onClick={() => onGo(st + '.boq')}>하도급내역서</button></div>{wrong && <span className="fm-n">총 도급액이 내역서의 도급내역서 {mny(ctx.book!.start)}원과 다릅니다.</span>}</>}
      {bx && <><dl className="fm-kv fm-bk"><div className="t">내역서에서 온 금액<em>{bx.t}</em></div>{bx.rows.map(([a, z]) => <div key={a}><dt>{a}</dt><dd className="num">{z}</dd></div>)}</dl><button className="btn sm" onClick={() => onGo(bx.go[0])}>{bx.go[1]}</button></>}
      {own.length > 0 && <><span className="fm-n gr-bad">직접 넣은 값이 내역서와 다릅니다: {own.map((d) => d.label.replace(/ \(.*$/, '')).join(', ')}</span><button className="btn sm" onClick={() => { const o = { ...f.val(item) }; for (const d of own) delete o[d.k]; f.put(item, o); }}>내역서 값으로 바꾸기</button></>}
      <h3>이 서류에서 정할 것</h3>
      {dual !== undefined && <fieldset className="fm-dual"><legend>안전관리자</legend>{([[true, '겸임', '현장대리인이 같이 맡음'], [false, '별도', '다른 사람을 선임']] as const).map(([v, t, s]) => <label key={t} className={dual === v ? 'on' : ''}><input type="radio" name="dual" checked={dual === v} disabled={wait} onChange={() => onDual(v)} /><span><b>{t}</b><small>{s}</small></span></label>)}</fieldset>}
      {dual ? <><dl className="fm-kv"><div><dt>현장대리인</dt><dd>{[f.c.people.manager?.name, f.c.people.manager?.rank].filter(Boolean).join(' ') || '아직 없음'}</dd></div><div><dt>면허종목</dt><dd>{f.c.people.manager?.lic || '없음'}</dd></div></dl>
        <button className="link pj-go" onClick={() => onPerson('manager')}>현장대리인 정보 고치기 ›</button><span className="muted">선임계만 만듭니다. 재직증명서, 경력증명서, 자격증 사본은 현장대리인 서류로 갈음합니다.</span></>
        : tpl.role && <PersonFields key={item} f={f} role={tpl.role} />}
      {shown.filter((d) => d !== how && !folded.includes(d)).map(field)}
      {folded.length > 0 && <details className="fm-fold" open={over || undefined}><summary>노무비 직접 고치기</summary>{over && <button className="btn sm" onClick={() => bare()}>내역서 금액으로 바꾸기</button>}{folded.map(field)}</details>}
      {warn && <span className="fm-n gr-bad">{warn}</span>}
      {tpl.note && <span className="muted">{tpl.note}</span>}
      {(also || kids.some((x) => !x.off)) && <><h3>함께 넣는 서류</h3><dl className="fm-kv">{also && <div><dt>재직증명서</dt><dd>선임계와 같이 저장</dd></div>}
        {kids.filter((x) => !x.off).map((x) => <div key={x.k}><dt>{x.name}</dt><dd><em className={x.st[0]}>{x.st[1]}</em><label className={'link' + (wait ? ' off' : '')}>올리기<input type="file" className="sr" aria-label={`${x.name} 올리기`} multiple disabled={wait} onChange={(e) => { onKid(x.k, Array.from(e.target.files || [])); e.target.value = ''; }} /></label></dd></div>)}</dl></>}
      <h3>공통 정보에서 온 값</h3>
      <dl className="fm-kv"><div><dt>공사명</dt><dd>{c.name}</dd></div><div><dt>계약금액</dt><dd>{c.amount ? money(c.amount) + '원' : '없음'}</dd></div><div><dt>받는 곳</dt><dd>{c.to || '없음'}</dd></div><div><dt>회사</dt><dd>{c.company || '없음'}</dd></div></dl>
      <button className="link pj-go" onClick={onCommon}>공통 정보 고치기 ›</button>
    </div>
      <div className="fm-ft"><button className="btn fm-see" onClick={() => setBig(true)}>종이로 보기</button>
        <button className="btn pri" disabled={!!busy} onClick={() => save(warn)}>{busy === 'save' ? '저장하는 중…' : next ? '저장하고 다음 서류' : '저장'}</button>
        <div className="fm-2"><button className="btn" disabled={!!busy} onClick={hwp}>{busy === 'hwp' ? '만드는 중…' : '한글로 받기'}</button><button className="btn" disabled={!!busy} onClick={pdfGet}>{busy === 'pdf' ? '만드는 중…' : 'PDF로 받기'}</button></div>
        <span className="muted"><span className={n ? 'fm-n' : ''}>{n ? `빈칸 ${n}곳` : '빈칸 없음'}</span>{next && ` · 다음: ${next}`}{stateText(f) && <><br />{stateText(f)}</>}</span></div>
    </section>
    {big && <Modal title={title} onClose={() => setBig(false)} wide><div className="fm-pap"><Paper form={form} /></div></Modal>}
  </>;
}

/* ---------- 공통 정보 ---------- */
export const commonMissing = (c: Common) => [c.name, c.amount, c.contract, c.start, c.end, c.client, c.to, c.company, c.ceo, c.addr].filter((x) => !x).length;
export function CommonForm({ f, first, onStart, onPerson }: { f: Forms; first: string; onStart: () => void; onPerson: (r: Role) => void }) {
  const toast = useToast();
  const c = f.c, t = (k: keyof Common, label: string, o: any = {}) => <In id={'cm-' + k} label={label} value={String(c[k] || '')} onChange={(v) => f.setC(k, v)} {...o} />;
  return <section className="card fm-com" aria-label="공통 정보"><div className="bd" tabIndex={0} aria-label="공통 정보 칸">
    <div><h3>공사 <small>프로젝트에 넣은 값을 가져왔습니다. 여기서 고치면 모든 양식에 같이 바뀝니다</small></h3><div className="fm-3"><div className="s2">{t('name', '공사명')}</div>{t('place', '공사 위치', { must: false })}
      <In id="cm-amount" label="계약금액 (원)" num value={money(c.amount)} onChange={(v) => f.setC('amount', digits(v))} /><div className="s2 field"><span>한글 금액 (자동)</span><div className="fm-ro">{Number(c.amount) ? `일금 ${hangul(c.amount)}원` : '계약금액을 넣으면 나옵니다'}</div></div>
      {t('contract', '계약일', { type: 'date' })}{t('start', '착공일', { type: 'date' })}{t('end', '준공예정일', { type: 'date' })}</div></div>
    <div><h3>제출처와 회사 <small>회사 정보는 한 번 넣으면 다음 공사에도 씁니다</small></h3><div className="fm-3">{t('client', '발주기관')}<div className="s2">{t('to', '받는 곳', { hint: '서류 끝의 "○○ 귀하"' })}</div>{t('company', '상호')}{t('ceo', '대표이사')}{t('tel', '전화', { must: false })}<div className="s2">{t('addr', '회사 주소')}</div>{t('fax', '팩스', { must: false })}{t('bizNo', '사업자등록번호', { must: false })}{t('corpNo', '법인등록번호', { must: false })}</div></div>
    <div><h3>기술자 <small>선임계와 재직증명서에 들어갑니다</small></h3><div className="fm-3 pe">{(Object.keys(ROLES) as Role[]).map((r) => { const m = c.people[r]; return <button key={r} className={m?.name ? '' : 'no'} onClick={() => onPerson(r)}><span>{ROLES[r]}{r === 'safety' && f.dual ? ' (겸임)' : ''}<em>{m?.name ? '고치기' : '넣기'}</em></span><b>{m?.name ? [m.name, m.rank].filter(Boolean).join(' ') : '아직 없음'}</b><small>{m?.name ? [m.lic, m.no].filter(Boolean).join(' · ') : '선임계 화면에서 넣습니다'}</small></button>; })}</div></div>
  </div><div className="fm-cf"><span className="sub">{f.state ? stateText(f) : f.guest ? stateText(f) : '빈칸이 있어도 시작할 수 있습니다. 빈칸은 양식에서 주황색으로 보입니다.'}</span><button className="btn pri" onClick={() => f.flush().then(onStart).catch((e) => toast(e.message))}>{first}부터 작성</button></div></section>;
}
