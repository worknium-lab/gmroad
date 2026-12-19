import { dom } from '../root';
// 변경내역서 표 — 기존 항목은 바뀌는 수량만, 신규 항목은 줄 사이에 넣고 근거에서 단가를 가져온다
import { josa } from '../names';
import { useMemo, useState } from 'react';
import { addNew, baseOnly, flatten, floor, newId, refOf, nodeOf, type BKind, type BNode, type Line } from '../engine';
import { useStore, type State } from '../store';
import type { Book } from '../book';
import { rowsOf } from '../book/nae';
import type { GCell, GRow } from '../grid';
import { UnitPick, guessUnit } from './units';
import { RefTable, basisList, type Pt } from './refs';
import { Box, SpecTable, fmt, nextBox, numIn, p4, useSeePick, won0 } from './parts';

export const focusOn = (k: string) => setTimeout(() => dom().querySelector<HTMLInputElement>(`input[data-k="${k}"]`)?.focus(), 60);

export function ChangeNae({ book, onNew }: { book: Book; onNew: (n: BNode) => void }) {
  const { s, set, model: m } = useStore(), lock = s.changeConfirmed;
  const built = book.get('nae:change'), rows = rowsOf(built);
  const [pick, setPick] = useState<string | null>(null), [gone, setGone] = useState<{ l: Line; k: number; at?: string } | null>(null), [was, setWas] = useState<Record<string, number | undefined>>({});
  useSeePick(pick);
  const old = useMemo(() => new Map(m.prev.sheet.sections.flatMap((x) => flatten(x.lines).map((r) => [r.line.id, r.line.qty] as const))), [m]);
  const names = useMemo(() => new Map(m.prev.sheet.sections.flatMap((x) => flatten(x.lines).map((r) => [r.line.id, r.line.name] as const))), [m]);
  const first = useMemo(() => { const seen = new Set<string>(), f = new Set<number>(); for (const [R, x] of Object.entries(rows)) if (!seen.has(x.id)) { seen.add(x.id); f.add(Number(R)); } return f; }, [rows]);
  const news = new Map(s.change.added.map((l) => [l.id, l]));

  const chg = (fn: (c: State['change']) => Partial<State['change']>) => set((st) => ({ ...st, change: { ...st.change, ...fn(st.change) } }));
  const edit = (id: string, p: Partial<Line>) => chg((c) => ({ added: c.added.map((l) => (l.id === id ? { ...l, ...p } : l)) }));
  const add = (after: string) => {
    const id = newId('n'), line: Line = { id, level: 0, mark: '', name: '', spec: '', unit: '', qty: 0, lu: 0, mu: 0, eu: 0 };
    chg((c) => { const l = [...c.added], k = l.findIndex((x) => x.id === after), at = { ...c.at }, a = k >= 0 ? at[after] : after; if (a) at[id] = a; if (k < 0) { const i = l.findIndex((x) => at[x.id] === a); l.splice(i < 0 ? l.length : i, 0, line); } else l.splice(k + 1, 0, line); return { added: l, at }; });
    setGone(null); focusOn(`n${id}`);
  };
  const del = (id: string) => { const k = s.change.added.findIndex((l) => l.id === id); setGone({ l: s.change.added[k], k, at: s.change.at?.[id] }); if (pick === id) setPick(null); chg((c) => ({ added: c.added.filter((l) => l.id !== id) })); };
  const back = () => { if (!gone) return; chg((c) => { const l = [...c.added]; l.splice(gone.k, 0, gone.l); return { added: l, at: { ...c.at, ...(gone.at ? { [gone.l.id]: gone.at } : {}) } }; }); setGone(null); };
  const off = (id: string, undo: boolean) => { const q = s.change.qty[id]; if (!undo) setWas((w) => ({ ...w, [id]: q })); chg((c) => { const o = { ...c.qty }; if (!undo) o[id] = 0; else if (was[id]) o[id] = was[id]!; else delete o[id]; return { qty: o }; }); };
  const qty = (id: string, v: string) => { const q = numIn(v); chg((c) => { const o = { ...c.qty }; if (q === null || q === old.get(id)) delete o[id]; else o[id] = q; return { qty: o }; }); };

  const cell = (c: GCell, r: GRow) => {
    const x = rows[r.R];
    if (lock || !x) return undefined;
    const top = first.has(r.R), l = news.get(x.id), isOld = old.has(x.id);
    if (c.C === 0 && top) {
      if (x.group) return isOld ? <>{c.text}<button type="button" className="add" aria-label={`${c.text.trim()} 안에 신규 항목 넣기`} title="이 줄 아래에 신규 항목 넣기" onClick={() => add(x.id)} /></> : undefined;
      return <>{l ? <Box text dk={`n${x.id}`} label="품명" placeholder="품명" className="tx" value={l.name} onSave={(v) => edit(x.id, { name: v.trim(), ...(l.unit ? {} : { unit: guessUnit(s, 'unit', v) }) })} /> : c.text}
        {l ? <button type="button" className="del" aria-label={`${l.name || '신규 항목'} 삭제`} title="신규 항목 삭제" onClick={() => del(x.id)} /> : isOld && old.get(x.id) !== 0 && <button type="button" className={x.gone ? 'del undo' : 'del old'} aria-label={`${c.text.trim()} ${x.gone ? '되살리기' : '삭제'}`} title={x.gone ? '되살리기' : '삭제 (수량 0)'} onClick={() => off(x.id, !!x.gone)} />}
        <button type="button" className="add" aria-label={`${c.text.trim() || '신규 항목'} 아래에 신규 항목 넣기`} title="이 줄 아래에 신규 항목 넣기" onClick={() => add(x.id)} /></>;
    }
    if (x.group) return undefined;
    if (l && top && c.C === 1) return <Box text label="규격" placeholder="규격" className="tx" value={l.spec} onSave={(v) => edit(x.id, { spec: v.trim() })} />;
    if (l && top && c.C === 3) return <UnitPick value={l.unit} onSave={(v) => edit(x.id, { unit: v })} />;
    if (x.kind !== 'a' || x.gone) return undefined;
    if (c.C === 2) {
      if (l) return <Box col="q" dk={`q${x.id}`} label={`${l.name || '신규 항목'} 수량`} placeholder="수량" value={fmt(l.qty)} onSave={(v) => edit(x.id, { qty: numIn(v) ?? 0 })} />;
      const q = s.change.qty[x.id];
      return isOld ? <Box col="q" label={`${names.get(x.id) ?? ''} 변경 수량`} className={q !== undefined ? 'chd' : ''} placeholder={won0(old.get(x.id))} value={q === undefined ? '' : won0(q)} onSave={(v) => qty(x.id, v)} /> : undefined;
    }
    if (l && c.C === 4) return <button type="button" className="pb" title="근거에서 단가 가져오기" onClick={() => setPick(x.id)}>{c.text || '단가 고르기'}</button>;
    return undefined;
  };
  const isOwn = (id: string) => { const a = s.change.at?.[id], sec = m.prev.sheet.sections.find((x) => flatten(x.lines).some((r) => r.line.id === a))?.section; return sec === 'supplied' || sec === 'waste'; };
  // 낙찰률 적용 칸은 신규 항목에만 (기존 항목은 도급 단가 그대로)
  const rateCell = (r: GRow) => {
    const x = rows[r.R], l = x && first.has(r.R) ? news.get(x.id) : undefined;
    if (!l) return null;
    const own = isOwn(l.id), on = !own && !l.noRate;
    return <input type="checkbox" checked={on} disabled={lock || own} aria-label={`${l.name || '신규 항목'} 낙찰률 적용`} title={own ? '관급자재대와 폐기물처리비는 낙찰률을 곱하지 않습니다' : lock ? '변경내역서가 확정되어 고칠 수 없습니다' : on ? '낙찰률을 곱합니다. 끄면 설계 단가를 그대로 씁니다' : '켜면 낙찰률을 곱합니다'} onChange={() => edit(l.id, { noRate: on || undefined })} />;
  };
  const rowCls = (r: GRow) => { const x = rows[r.R]; return [first.has(r.R) ? 'u' : 'w', x?.gone ? 'rm' : '', x?.isNew ? 'nrow' : '', x && x.id === pick ? 'on' : ''].filter(Boolean).join(' '); };
  // 근거를 새로 쓴다 — 빈 근거를 만들어 이 항목에 잇고, 그 근거를 쓰는 화면으로 간다
  const write = (l: Line, k: BKind) => { const unit = l.unit || guessUnit(s, k, l.name), r = addNew(s.basis, k, { ...l, unit }); set((st) => ({ ...st, basis: r.b, change: { ...st.change, added: st.change.added.map((x) => (x.id === l.id ? { ...x, unit, ref: refOf(r.n), link: true, lu: 0, mu: 0, eu: 0 } : x)) } })); setPick(null); onNew(r.n); };
  const L = pick ? news.get(pick) : undefined;
  return <>
    <div className="pane">{gone && !lock && <div className="undo-bar"><span>{josa(`신규 항목 ${gone.l.name || '(이름 없음)'}을(를) 지웠습니다`)}</span><button type="button" className="ob" onClick={back}>지운 줄 되살리기</button></div>}
      <div className="duo2"><SpecTable spec={built.spec} label="변경내역서" cell={cell} rowCls={rowCls} extra={news.size ? { head: '낙찰률\n적용', w: 9, cell: rateCell } : undefined} /></div></div>
    {L && !lock && <Picker key={L.id} line={L} rate={isOwn(L.id) || L.noRate ? 1 : s.bidRate} msg={isOwn(L.id) ? '관급자재와 폐기물은 낙찰률을 곱하지 않고 그대로 넣습니다' : L.noRate ? '낙찰률 적용을 꺼서 그대로 넣습니다' : `넣을 때 낙찰률 ${p4(s.bidRate)}%를 곱합니다`} onClose={() => setPick(null)} onTake={(p) => { edit(L.id, p); setPick(null); focusOn(`q${L.id}`); }} onNew={(k) => write(L, k)} />}
  </>;
}

const PT: [Pt, string][] = [['unit', '일위대가'], ['calc', '단가산출'], ['mach', '기계경비'], ['mat', '재료비'], ['labor', '노무비'], ['est', '견적 직접입력']];
export function Picker({ line, rate, msg, onClose, onTake, onNew }: { line: Line; rate: number; msg: string; onClose: () => void; onTake: (p: Partial<Line>) => void; /** 변경 신규 항목: 신규 근거도 고르고 새로 쓸 수 있다 */ onNew?: (k: BKind) => void }) {
  const { s, model: m } = useStore(), isEst = !!line.ref && /^견적/.test(line.ref) && !line.link;
  const nextEst = `견적${Math.max(0, ...[...m.prev.sheet.sections.flatMap((x) => flatten(x.lines)).map((r) => r.line.ref), ...s.change.added.map((l) => l.ref), ...(s.basis.quotes ?? []).map((q) => q.no)].map((t) => Number(/^견적\s*(\d+)/.exec(t ?? '')?.[1] ?? 0))) + 1}`;
  const [t, setT] = useState<Pt>(isEst ? 'est' : nodeOf(s.basis, line.ref)?.k ?? 'unit'), [q, setQ] = useState('');
  const [ev, setEv] = useState(isEst ? { ref: line.ref!, l: fmt(line.lu), m: fmt(line.mu), e: fmt(line.eu) } : { ref: '', l: '', m: '', e: '' });
  const list = useMemo(() => (t === 'est' ? [] : basisList(onNew ? s : { ...s, basis: baseOnly(s.basis) }, m, t)), [s, m, t, !!onNew]); // eslint-disable-line react-hooks/exhaustive-deps
  const ep = [ev.l, ev.m, ev.e].map((x) => numIn(x) ?? 0), sum = ep.reduce((a, b) => a + b, 0), put = ep.reduce((a, b) => a + floor(b * rate), 0);
  const take = () => { if (sum) onTake({ lu: ep[0], mu: ep[1], eu: ep[2], ref: ev.ref.trim() || nextEst, link: false }); };
  return <section className="pkp" aria-label="근거에서 단가 가져오기"><div className="pkh"><h3>{line.name || '신규 항목'} 단가 가져오기</h3>
    <div role="group" aria-label="근거 종류" className="sgr">{PT.map(([k, n]) => <button key={k} type="button" aria-pressed={t === k} className={'vt' + (t === k ? ' on' : '')} onClick={() => setT(k)}>{n}</button>)}</div>
    {t !== 'est' && <input className="dt" style={{ textAlign: 'left', padding: '0 10px' }} aria-label="근거 찾기" placeholder="번호, 품명, 규격" value={q} onChange={(e) => setQ(e.target.value)} />}
    {onNew && t !== 'est' && <button type="button" className="put" onClick={() => onNew(t)}>신규 {PT.find(([k]) => k === t)![1]} 새로 작성</button>}
    <button type="button" className="ob" style={{ marginLeft: 'auto' }} onClick={onClose}>닫기</button>
    <p>{t === 'est' ? '견적 금액을 그대로 적으세요. ' : '아래는 설계 단가입니다. '}{msg}</p></div>
    {t !== 'est' ? <RefTable list={list} q={q} cur={line.ref} onTake={(x) => onTake({ ref: x.ref, link: true, lu: x.p.l, mu: x.p.m, eu: x.p.e, name: line.name || x.n, spec: line.spec || x.s, unit: line.unit || x.u })} />
      : <div className="fxf" style={{ padding: '8px 16px 16px' }}>{([['ref', '견적 이름 (비고)', nextEst], ['l', '노무비 단가', '0'], ['m', '재료비 단가', '0'], ['e', '경비 단가', '0']] as const).map(([k, n, ph]) => <label key={k} className="nl">{n}<input className="dt" style={{ textAlign: k === 'ref' ? 'left' : 'right' }} inputMode={k === 'ref' ? 'text' : 'decimal'} placeholder={ph} value={ev[k]} onChange={(e) => setEv({ ...ev, [k]: k === 'ref' ? e.target.value : e.target.value.replace(/[^0-9.,]/g, '') })} onKeyDown={(e) => { if (e.key === 'Enter') take(); else nextBox(e); }} /></label>)}
        <button type="button" className="put" disabled={!sum} onClick={take}>단가 넣기</button><p className="fxs"><span>견적 합계 <b>{won0(sum)}</b>원</span><span>내역서에 들어갈 단가 <b>{won0(put)}</b>원</span></p></div>}
  </section>;
}
