// 5 예정공정표 · 6 투입계획 작성: 칸을 끌어 막대를 그리고, 총량은 막대 기간에 고르게 나눔 (2026-12-19 확정 시안 v11). 공정표는 공종 금액으로 보할을 정하고, 공사일수 · 한 칸의 날수 · 년월 기준을 손으로 고를 수 있음. 다른 양식처럼 값은 오른쪽에서 넣고, 가운데 표에서는 막대를 그림
import { bookDocs } from '../../lib/boqBook';
import { PointerEvent, useEffect, useRef, useState } from 'react';
import { sb, q } from '../../lib/supabase';
import { saveBlob } from '../../lib/files';
import { Form } from '../../lib/forms/paper';
import { By, calc, colOf, dateAt, dayCount, fit, heads, INPUT, MAXCOL, newRow, num, Part, parts, priced, ratios, Row, SCHEDULE, unitOf } from '../../lib/forms/grid';
import { Modal, Seg, useToast } from '../../lib/ui';
import { Paper } from './FormParts';
import { Forms, Past, Run, stateText } from './FormEdit';

const dot = (s: string) => s.replace(/-/g, '.');
/** 숫자 칸: 치는 동안은 친 그대로 보임 */
function Num({ value, onChange, label, int, auto, id, cls, max = 9 }: { value: number; onChange: (v: number | null) => void; label: string; int?: boolean; auto?: boolean; id?: string; cls?: string; max?: number }) {
  const [t, setT] = useState<string | null>(auto ? String(value || '') : null), done = () => { if (t !== null && (auto || t !== String(value || ''))) { const n = Number(t); onChange(t.trim() && Number.isFinite(n) ? Math.round(n * 100) / 100 : null); } setT(null); };
  return <input id={id} className={cls} aria-label={label} autoFocus={auto} inputMode={int ? 'numeric' : 'decimal'} maxLength={t === null ? undefined : max} value={t ?? (value ? num(value) : '')} onFocus={(e) => { setT(String(value || '')); e.target.select(); requestAnimationFrame(() => e.target.isConnected && e.target.select()); }} onChange={(e) => setT(e.target.value.replace(int ? /\D/g : /[^\d.]/g, ''))} onBlur={done} onKeyDown={(e) => { if (e.key === 'Enter') e.currentTarget.blur(); }} />;
}

export function GridEdit({ item, f, form, title, next, busy, run, onSave, onPdf }: { item: string; f: Forms; form: Form; title: string; next?: string; busy: string; run: Run; onSave: (ask?: string) => void; onPdf: () => void }) {
  const toast = useToast(), c = f.c, sch = item === SCHEDULE;
  const { N, u, by, es, works, parts: ps } = parts(item, c, f.val), [view, setView] = useState<'in' | 'paper'>('in'), [pick, setPick] = useState(false), [act, setAct] = useState(''), side = useRef<HTMLDivElement>(null);
  const olds = f.olds.filter((x) => x.item === item);
  const total = calc(ps[0].rows, es, ps[0].d).tot, sum = sch ? ps[0].rows.reduce((a, r) => a + (r.amt || 0), 0) : 0, miss = sum ? ps[0].rows.filter((r) => !r.amt).length : 0, bad = sch && ps[0].rows.length > 0 && (total !== 100 || miss > 0), dc = dayCount(c), warn = miss ? `금액이 없는 공종이 ${miss}개 있습니다` : '100%가 되게 맞춰 주세요';
  const rowsOf = (k: Part['key'], it = item): Row[] => f.val(it)[k] || [];
  const put = (k: Part['key'], rows: Row[]) => { if (f.val(item).n !== N) f.set(item, 'n', N); f.set(item, k, sch ? priced(rows) : rows); };
  const filled = ps.some((p) => p.rows.some((r) => r.n || r.p || r.amt));
  /** 공사일수 · 한 칸의 날수 · 기준을 바꿈. 칸 나누기가 달라지면 칸마다 직접 고친 숫자는 자리가 맞지 않아 지움 */
  const lay = (o: { days?: number; unit?: number; by?: By }) => { const was = f.val(SCHEDULE), now = { ...was, ...o }, M = Number(now.days) || dc, next: By = now.by === 'month' ? 'month' : 'day', same = next === by && (by === 'month' || unitOf(M, now.unit) === u);
    const all = [[SCHEDULE, 'rows'], [INPUT, 'men'], [INPUT, 'gear']] as const, hand = !same && all.some(([it, k]) => rowsOf(k, it).some((r) => r.v && Object.keys(r.v).length));
    if (hand && !confirm('칸 나누기를 바꾸면 칸마다 직접 고친 숫자는 지워지고 다시 고르게 나뉩니다. 바꿀까요?')) return;
    if (hand) all.forEach(([it, k]) => { const r = rowsOf(k, it); if (r.some((x) => x.v)) f.set(it, k, r.map(({ v: _, ...x }) => x)); });
    (Object.keys(o) as (keyof typeof o)[]).forEach((k) => f.set(SCHEDULE, k, o[k])); f.set(SCHEDULE, 'n', M); };
  const days = (v: number | null) => { if (v === N) return; if (v && v > 3650) return toast('공사일수는 3,650일까지 넣을 수 있습니다'); lay({ days: v && v !== dc ? v : undefined }); };
  const unit = (v: number | null) => { if (v === u) return; if (v && (v > N || N / v > MAXCOL)) return toast(`한 칸은 ${Math.ceil(N / MAXCOL)}일에서 ${N}일 사이로 넣어 주세요`); lay({ unit: v || undefined }); };
  const bring = (x: Past) => { if (filled && !confirm('지금 넣은 줄을 지우고 지난 공사의 내용으로 바꿀까요?')) return;
    ps.forEach((p) => put(p.key, fit(x.data[p.key] || [], Number(x.data.n) || 0, N, sch ? [] : works))); setPick(false); toast(`'${x.projects?.name || '지난 공사'}'에서 가져왔습니다. 기간은 이번 공사기간에 맞춰 옮겼습니다.${sch ? ' 금액은 이번 공사 것으로 넣어 주세요.' : ''}`); };
  const boq = () => run('boq', async () => {
    if (!(await sb.rpc('can_boq', { p: f.pid })).data) return toast('내역서를 볼 권한이 없습니다');
    const book = await bookDocs(f.pid); if (book?.groups.length) return fillRows(book.groups);
    const revs = await q<any[]>(sb.from('boq_revisions').select('id, kind, created_at').eq('project_id', f.pid).order('created_at', { ascending: false })), rev = revs.find((r) => r.kind === 'contract') || revs.find((r) => r.kind === 'design') || revs[0];
    if (!rev) return toast('아직 내역서가 없습니다. 내역서를 먼저 올려 주세요.');
    const g = await q<any[]>(sb.from('boq_items').select('row, parent_row, name, total_amt').eq('revision_id', rev.id).eq('section', 'detail').eq('kind', 'group').order('row')), kids = (r: number | null) => g.filter((x) => (r === null ? !g.some((y) => y.row === x.parent_row) : x.parent_row === r));
    let top = kids(null); while (top.length === 1 && kids(top[0].row).length) top = kids(top[0].row);      // 공사 전체를 묶은 줄은 건너뜀
    fillRows(top.map((x) => ({ name: x.name, amt: Number(x.total_amt) })));
  });
  const fillRows = (gs: { name: string; amt: number }[]) => {
    const list = ratios(gs), old = rowsOf('rows'); if (!list.length) return toast('내역서에서 공종별 금액을 찾지 못했습니다');
    if (filled && !confirm(`내역서의 공종 ${list.length}개로 바꿀까요? 이름이 같은 공종의 기간은 그대로 둡니다.`)) return;
    put('rows', list.map((x) => { const o = old.find((r) => r.n === x.n); return o ? { ...o, p: x.p, amt: undefined, v: undefined } : newRow(x); })); toast(`공종 ${list.length}개와 보할을 가져왔습니다. 기간은 칸을 끌어 그려 주세요.`);
  };
  const list = ps.map((p) => ({ p, raw: rowsOf(p.key), w: wordOf(p.key) })), hit = list.find((l) => l.p.rows.some((x) => x.id === act)) || list.find((l) => l.p.rows.length), cur = hit && (hit.p.rows.find((x) => x.id === act) || hit.p.rows[0]), money = sum > 0;
  const set = (l: (typeof list)[number], id: string, o: Partial<Row>) => put(l.p.key, l.raw.map((x) => (x.id === id ? { ...x, ...o } : x)));
  /** 기간을 정함. 새 기간 밖에서 고쳐 둔 숫자는 버림 */
  const range = (l: (typeof list)[number], x: Row, s: number, e: number) => { const a = colOf(es, s), b = colOf(es, e); set(l, x.id, { s, e, w: undefined, wn: undefined, v: x.v && Object.fromEntries(Object.entries(x.v).filter(([k]) => +k >= a && +k <= b)) }); };
  const plus = (l: (typeof list)[number]) => { const x = newRow(sch ? {} : { w: 'all' }); put(l.p.key, [...l.raw, x]); setAct(x.id); requestAnimationFrame(() => side.current?.querySelector<HTMLInputElement>(`[data-r="${x.id}"] input`)?.focus()); };
  useEffect(() => { const b = side.current, i = b?.querySelector(`[data-r="${act}"]`); if (!b || !i) return; const x = i.getBoundingClientRect(), y = b.getBoundingClientRect(); if (x.top < y.top || x.bottom > y.bottom) b.scrollTop += x.top - y.top - y.height / 3; }, [act]);      // 가운데에서 고른 줄이 오른쪽에서도 보이게
  const xlsx = () => run('xlsx', async () => saveBlob(await (await import('../../lib/forms/gridXlsx')).toXlsx(ps, N, es, by, c, sch), title + '.xlsx'));
  const box = () => { if (!hit || !cur || !N) return null; const at = hit.raw.findIndex((x) => x.id === cur.id), off = calc(hit.p.rows, es, hit.p.d).off[hit.p.rows.indexOf(cur)];
    const swap = (d: number) => { const l = [...hit.raw], j = at + d; if (j < 0 || j >= l.length) return; [l[at], l[j]] = [l[j], l[at]]; put(hit.p.key, l); setAct(cur.id); };
    return <div className="gr-r" role="group" aria-label="고른 줄"><b>{cur.n || '이름 없음'} 기간</b>
      <div className="fm-2"><label><Num label="시작일(일째)" int value={cur.s} onChange={(v) => v && range(hit, cur, Math.max(1, Math.min(N, v)), Math.max(Math.min(N, v), cur.e || v))} />일째부터</label><label><Num label="끝나는 날(일째)" int value={cur.e} onChange={(v) => v && range(hit, cur, Math.min(cur.s || 1, Math.min(N, v)), Math.min(N, v))} />일째까지</label></div>
      <span className="muted">{cur.s > 0 ? (c.start ? `${dot(dateAt(c, cur.s))} ~ ${dot(dateAt(c, cur.e))}` : `${cur.e - cur.s + 1}일`) : '가운데 표에서 칸을 끌어 막대를 그려 주세요'}</span>
      {off && <span className="no">칸의 합이 {sch ? '보할' : '총 투입'}과 다릅니다</span>}{cur.v && Object.keys(cur.v).length > 0 && <button className="link" onClick={() => set(hit, cur.id, { v: undefined })}>고르게 다시 나누기</button>}
      <div className="gr-o"><button className="btn sm" aria-label="위로" disabled={at === 0} onClick={() => swap(-1)}>↑</button><button className="btn sm" aria-label="아래로" disabled={at === hit.raw.length - 1} onClick={() => swap(1)}>↓</button><button className="btn sm" onClick={() => { if (!(cur.n || cur.p || cur.amt) || confirm(`'${cur.n || '이름 없음'}' 줄을 지울까요?`)) { put(hit.p.key, hit.raw.filter((x) => x.id !== cur.id)); setAct(''); } }}>줄 지우기</button></div></div>; };
  return <>
    <section className="card dv-gr" aria-label={title + ' 표'}>
      <div className="gr-b" tabIndex={0} aria-label={title + ' 내용'}>
        <div className="gr-t"><Seg label="보기" value={view} onChange={setView} items={[['in', '표'], ['paper', '종이 모양']]} />
          {N > 0 && <span className="sub gr-s">공사기간 {N}일{c.start && ` (${dot(c.start)} ~ ${dot(dateAt(c, N))})`}</span>}</div>
        {view === 'paper' ? <div className="fm-pap gr-p"><Paper form={form} /></div> : !N ? <div className="dv-none"><b>공사기간이 없습니다</b><span className="sub">{sch ? '공사일수를 넣거나, ' : ''}공통 정보에 착공일과 준공예정일을 먼저 넣어 주세요.</span></div> : <>
          <span className="sub gr-how pc">칸을 끌면 막대가 채워집니다. 막대의 숫자는 눌러서 고칩니다.</span>
          <span className="sub gr-how mo">빈 칸을 누르면 막대가 그 칸까지 늘어납니다. 막대의 숫자는 눌러서 고칩니다. 이름과 {sch ? '금액' : '수량'}은 표 아래에서 넣습니다.</span>
          {list.map((l) => <Table key={l.p.key} p={l.p} es={es} by={by} sch={sch} c={c} act={act || cur?.id || ''} setAct={setAct} range={(x, s, e) => range(l, x, s, e)} set={(id, o) => set(l, id, o)} />)}</>}
      </div>
    </section>
    <section className="card dv-side fm-side gr-side" aria-label={title + ' 입력'}><div className="pj-sc" tabIndex={0} aria-label="입력 칸" ref={side}>
      {sch && <><div className="fm-2"><div className="field"><label htmlFor="gr-days">공사일수 (일)</label><Num id="gr-days" cls="input" label="공사일수" int max={4} value={N} onChange={days} /></div>
        {by === 'day' ? <div className="field"><label htmlFor="gr-unit">한 칸의 날수 (일)</label><Num id="gr-unit" cls="input" label="한 칸의 날수" int max={3} value={N ? u : 0} onChange={unit} /></div> : <div className="field"><span className="gr-lb">한 칸</span><div className="fm-ro">한 달</div></div>}</div>
        {dc > 0 && N !== dc && <span className="gr-dc">공통 정보의 공사기간은 {dc}일입니다. <button className="link" onClick={() => days(null)}>{dc}일로 맞추기</button></span>}
        <Seg label="칸 나누는 기준" value={by} onChange={(v: By) => (v === 'month' && !c.start ? toast('년월로 나누려면 공통 정보에 착공일을 넣어 주세요') : lay({ by: v === 'month' ? v : undefined }))} items={[['day', '날수 기준'], ['month', '년월 기준']]} /></>}
      {!sch && !works.some((x) => x.n) && <div className="dv-warn">예정공정표에 공종이 없습니다. 공정표를 먼저 만들면 공종 기간을 그대로 쓸 수 있습니다.</div>}
      <div className="field"><span className="gr-lb">{sch ? '공종' : '내용'} 가져오기</span><div className={sch ? 'fm-2' : ''}><button className="btn sm gr-get" onClick={() => (olds.length ? setPick(true) : toast('다른 공사에서 작성한 것이 아직 없습니다'))}>지난 공사에서</button>{sch && <button className="btn sm gr-get" disabled={!!busy} onClick={boq}>{busy === 'boq' ? '읽는 중…' : '내역서에서'}</button>}</div></div>
      {list.map((l) => <div key={l.p.key} className={'gr-l' + (sch ? ' m' : '')} role="group" aria-label={l.w}>
        <div className="gr-lh"><b>{l.w}</b>{sch && <span>금액 (원)</span>}<span>{sch ? '보할 %' : `총 투입 (${l.p.unit})`}</span></div>
        {l.p.rows.map((x) => <div key={x.id} data-r={x.id} className={'gr-i' + (x.id === cur?.id ? ' on' : '')} onFocus={() => setAct(x.id)}>
          <input className="input nm" aria-label={`${l.w} 이름`} placeholder="이름" maxLength={40} value={x.n} onChange={(e) => set(l, x.id, { n: e.target.value })} />
          {sch && <Num cls={'input am' + (money && !x.amt ? ' miss' : '')} label={`${x.n || l.w} 금액`} value={x.amt || 0} int max={13} onChange={(v) => set(l, x.id, { amt: v || undefined })} />}
          {money ? <b className="pv">{num(x.p)}</b> : <Num cls={'input pc' + (x.p ? '' : ' miss')} label={`${x.n || l.w} ${sch ? '보할' : '총 투입'}`} value={x.p} int={!l.p.d} onChange={(v) => set(l, x.id, { p: v || 0, v: undefined })} />}
          {!sch && <select className="input" aria-label={`${x.n || l.w} 기간`} value={x.w || ''} onChange={(e) => { const y = works.find((z) => z.id === e.target.value); set(l, x.id, { w: e.target.value || undefined, wn: y?.n, s: x.s, e: x.e, v: undefined }); }}><option value="">직접 정한 기간</option><option value="all">공사 전체 기간</option>{works.filter((z) => z.n && z.s).map((z) => <option key={z.id} value={z.id}>{z.n} 기간</option>)}</select>}</div>)}
        {l.p.rows.length > 0 && <div className="gr-lf"><b>합계</b>{sch && <span>{money ? num(sum) : ''}</span>}<span>{num(calc(l.p.rows, es, l.p.d).tot)}</span></div>}
        <button className="btn sm gr-a" onClick={() => plus(l)}>+ {l.w} 추가</button></div>)}
      {box()}
    </div>
      <div className="fm-ft">{bad && <span className="fm-n gr-bad">{miss ? warn : `보할 합계가 ${num(total)}%입니다. ${warn}`}</span>}
        <button className="btn pri" disabled={!!busy} onClick={() => onSave(bad ? (miss ? warn + '.' : `보할 합계가 ${num(total)}% 입니다.`) : '')}>{busy === 'save' ? '저장하는 중…' : next ? '저장하고 다음 서류' : '저장'}</button>
        <div className="fm-2"><button className="btn" disabled={!!busy || !N} onClick={xlsx}>{busy === 'xlsx' ? '만드는 중…' : '엑셀로 받기'}</button><button className="btn" disabled={!!busy} onClick={onPdf}>{busy === 'pdf' ? '만드는 중…' : 'PDF로 받기'}</button></div>
        <span className="muted">{next && `다음: ${next}`}{next && <br />}{stateText(f) || '입력한 내용은 저절로 저장됩니다'}</span></div>
    </section>
    {pick && <PastPick list={olds} onPick={bring} onClose={() => setPick(false)} />}
  </>;
}
const wordOf = (k: Part['key']) => (k === 'rows' ? '공종' : k === 'men' ? '인력' : '장비');

export function PastPick({ list, onPick, onClose }: { list: Past[]; onPick: (x: Past) => void; onClose: () => void }) {
  return <Modal title="어느 공사에서 가져올까요?" onClose={onClose}><div className="fm-past">{list.map((x) => <button key={x.project_id} onClick={() => onPick(x)}><b>{x.projects?.name || '이름 없는 공사'}</b><small>{[x.projects?.client, String(x.data.date || x.updated_at).slice(0, 7).replace('-', '.') + ' 작성'].filter(Boolean).join(' · ')}</small></button>)}</div></Modal>;
}

/** 막대를 그리는 표. 이름과 총량은 오른쪽에서 넣은 것을 보여 주기만 함 */
function Table({ p, es, by, sch, c, act, setAct, range, set }: { p: Part; es: number[]; by: By; sch: boolean; c: Forms['c']; act: string; setAct: (id: string) => void; range: (r: Row, s: number, e: number) => void; set: (id: string, o: Partial<Row>) => void }) {
  const [ed, setEd] = useState(''), [drag, setDrag] = useState<{ id: string; from: number; a: number; b: number; moved: boolean } | null>(null);
  const edge = (a: number, b: number) => ({ s: (es[Math.min(a, b) - 1] || 0) + 1, e: es[Math.max(a, b)] });
  const rows = p.rows.map((r) => (drag?.moved && drag.id === r.id ? { ...r, ...edge(drag.a, drag.b) } : r)), g = calc(rows, es, p.d), hd = heads(c, es, by), w = wordOf(p.key);
  const cell = (x: number, y: number) => { const t = document.elementFromPoint(x, y)?.closest('[data-i]') as HTMLElement | null; return t ? Number(t.dataset.i) : null; };
  const down = (e: PointerEvent, r: Row, k: number, i: number) => { if (e.button || (e.target as HTMLElement).tagName === 'INPUT') return; setAct(r.id); const [a, b] = g.span[k], on = i >= a && i <= b;
    if (e.pointerType === 'mouse') e.preventDefault(); (document.activeElement as HTMLElement | null)?.blur?.();
    setDrag({ id: r.id, from: i, a: on && a !== b && i === a ? b : on && i === b ? a : i, b: i, moved: false }); };
  const move = (e: PointerEvent) => { if (!drag || e.pointerType !== 'mouse') return; const i = cell(e.clientX, e.clientY); if (i !== null && i !== drag.b) setDrag({ ...drag, b: i, moved: true }); };
  const up = (e: PointerEvent) => { if (!drag) return; const r = p.rows.find((x) => x.id === drag.id), k = p.rows.findIndex((x) => x.id === drag.id), d = drag; setDrag(null); if (!r || (e.pointerType !== 'mouse' && cell(e.clientX, e.clientY) !== d.from)) return;
    if (d.moved) { const x = edge(d.a, d.b); return range(r, x.s, x.e); }
    const [a, b] = g.span[k], i = d.from; if (i >= a && i <= b) return setEd(r.id + ',' + i);                      // 막대 안을 누르면 숫자 고치기
    const x = r.s ? edge(Math.min(a, i), Math.max(b, i)) : edge(i, i); range(r, x.s, x.e); };                        // 막대 밖을 누르면 그 칸까지 늘림
  return <div className="gr-w">{!sch && <div className="gr-h"><h3>{w}</h3><span className="sub">단위: {p.unit}</span></div>}
    <div className="gr-x"><table className={'gt' + (g.n > 14 ? ' tt' : '')} style={{ minWidth: 124 + g.n * 18 }} onPointerMove={move} onPointerUp={up} onPointerCancel={() => setDrag(null)} onPointerLeave={(e) => drag && up(e)}>
      <colgroup><col className="cn" /><col className="cp" />{es.map((x) => <col key={x} />)}</colgroup>
      <thead><tr><th className="n" rowSpan={2}>{sch ? '공종' : '구분'}</th><th rowSpan={2}>{sch ? '보할' : '합계'}</th>{hd.top.map((m) => <th key={m.key} colSpan={m.n}>{m.t}</th>)}</tr><tr>{hd.sub.map((x, i) => <th key={i}>{x}</th>)}</tr></thead>
      <tbody>{rows.map((r, k) => <tr key={r.id} className={r.id === act ? 'ac' : ''}>
        <td className={'n' + (r.n ? '' : ' no')} onClick={() => setAct(r.id)}>{r.n || '이름 없음'}</td><td className="p" onClick={() => setAct(r.id)}>{r.p ? num(r.p) : ''}</td>
        {es.map((_, i) => { const on = i >= g.span[k][0] && i <= g.span[k][1], id = r.id + ',' + i; return <td key={i} data-i={i} className={on ? 'on' + (i === g.span[k][0] ? ' st' : '') + (i === g.span[k][1] ? ' en' : '') + (r.v?.[i] !== undefined ? ' hand' : '') : ''} onPointerDown={(e) => down(e, r, k, i)}>
          {ed === id ? <Num auto label={`${r.n || w} ${hd.sub[i]}${by === 'day' ? '일' : ''} 칸`} int={!p.d} value={g.cells[k][i]} onChange={(v) => { const n = { ...(r.v || {}) }; if (v === null) delete n[i]; else n[i] = v; setEd(''); set(r.id, { v: n }); }} /> : on ? num(g.cells[k][i]) : ''}</td>; })}</tr>)}
        {!rows.length && <tr><td className="em" colSpan={2 + g.n}>아직 없습니다. 입력 칸에서 {w}을 추가하거나 지난 공사에서 가져오세요.</td></tr>}</tbody>
      <tfoot><tr><td className="n">합계</td><td className="p">{g.tot ? num(g.tot) : ''}</td>{g.sum.map((x, i) => <td key={i}>{x || ''}</td>)}</tr><tr><td className="n">누계</td><td className="p" />{g.cum.map((x, i) => <td key={i} className={x >= 1000 ? 'k' : ''}>{g.tot ? x : ''}</td>)}</tr></tfoot>
    </table></div></div>;
}
