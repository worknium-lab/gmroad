// 원가계산서 — 비목 줄을 빼고 넣는다. 설계 · 도급 · 변경에서 고치면 모든 내역서에 같이 적용된다
import { josa } from '../names';
import { useMemo, useState } from 'react';
import { Link } from '../router';
import { EXTRA_BASE, basisText, canon, costSheet, newId, parseBasis, sectionAmount, splitRate, type CostKey, type CostRow, type CostRates, type ExtraBase, type ExtraItem } from '../engine';
import type { Book } from '../book';
import { costLabel } from '../book/sum';
import type { GCell, GRow } from '../grid';
import { costInputOf, fixedKeysOf } from '../projectDocs';
import { buildModel, claimOf, cutDown } from '../model/model';
import { fillWork, type Work } from '../model/work';
import { lockedChange, useStore, type State } from '../store';
import { ContractWarn, Ed } from './EditNae';
import { Seg, SpecTable, numIn, p4, signed, spread, useSeePick, won0 } from './parts';

/** 금액이 없을 때만 뺄 수 있는 줄 */
const EMPTY_ONLY = ['mat', 'indMat', 'waste', 'supplied'];
/** 계산하는 순서. 산출근거에는 먼저 계산되는 줄만 쓸 수 있다 */
const ORDER: string[] = ['mat', 'indMat', 'scrap', 'A', 'dl', 'il', 'B', 'exp', 'ind', 'emp', 'health', 'pension', 'care', 'retire', 'machGuar', 'safety', 'env', 'perfGuar', 'subGuar', 'etc', 'C', 'D', 'gen', 'profit', 'tech', 'waste'];
type Where = ExtraItem['where'];
interface Spot { item?: ExtraItem; at?: CostRow; where?: Where }

export function CostTable({ book, k }: { book: Book; k: string }) {
  const { s, set, model: m } = useStore(), built = book.get(`cost:${k}`), tpl = (built.more?.tpl ?? []) as CostRow[], n = built.more?.two ? 2 : 1, ri = k.startsWith('round') ? Number(k.slice(5)) : -1, isR = ri >= 0, /* 확정한 지난 변경이 있으면 비목 줄과 설계 · 도급 금액은 바꿀 수 없다 */ hp = !!s.past?.length, lock = isR ? s.rounds[ri].status === '확정' : s.changeConfirmed || (hp && k !== 'change');
  const [pick, setPick] = useState<Spot | null>(null), [undo, setUndo] = useState<{ t: string; s: Was } | null>(null), [fit, setFit] = useState(false), [err, setErr] = useState('');
  useSeePick(pick ? pick.item?.id ?? pick.at?.key ?? '' : null);
  const put = (fn: (st: State) => Partial<State>, t?: string, key?: CostKey) => {
    // 기성: 변경 확정과 상관없이 고칠 수 있다. 비목별 청구 누계가 계약 금액의 100%를 넘을 때만 막는다
    if (isR && key) {
      const q: CostKey = key === 'profit' ? 'J' : key, was = claimOf(m, ri, q), now = claimOf(buildModel({ ...s, ...fn(s) }), ri, q), nm = q === 'J' ? '기성액' : costLabel(tpl.find((r) => r.key === q)!);
      if (now.cum > now.all && now.cum > was.cum) { setUndo(null); setErr(`${nm}: 청구 누계가 계약 금액의 100%를 넘어 고치지 않았습니다. 계약 ${won0(now.all)}원, 다른 회차 ${won0(was.cum - m.rounds[ri].cost.get(q))}원, 이번 회차에 넣을 수 있는 금액은 ${won0(Math.max(0, now.all - was.cum + m.rounds[ri].cost.get(q)))}원까지입니다`); return; }
    }
    if (lockedChange(s, { ...s, ...fn(s) })) { setUndo(null); setErr(s.changeConfirmed ? '변경내역서가 확정되어 고칠 수 없습니다' : '확정한 지난 변경내역서의 금액까지 바뀌는 내용이라 고치지 않았습니다'); return; }
    setErr(''); setUndo(t ? { t, s: wasOf(s) } : null); set((st) => ({ ...st, ...fn(st) })); };
  const extras = s.extraCost ?? [], itemOf = (key: string) => extras.find((x) => `x:${x.id}` === key);
  const rowOf = (r: GRow) => { const i = r.R - 3, j = Math.floor(i / n); return i >= 0 && i % n === 0 ? tpl[j] : undefined; };
  const empty = (key: CostKey) => [m.design, m.start, m.change].every((d) => !d.cost.get(key));
  const canDel = (r: CostRow) => !!(r.extra || r.sheet || r.optional) || ['tech', 'scrap', 'perfGuar'].includes(r.key) || (EMPTY_ONLY.includes(r.key) && empty(r.key));
  const whereOf = (r: CostRow): Where | undefined => (r.group === '경비' && r.key !== 'C' && r.key !== 'etc' ? 'exp' : !r.group && tpl.indexOf(r) < tpl.findIndex((x) => x.key === 'H') ? 'afterD' : undefined);
  const clear = (st: State, key: CostKey) => { const w = fillWork(st.work); return { pin: drop(w.pin, key), fx: drop(w.fx, key) }; };
  const del = (r: CostRow) => {
    const t = `${costLabel(r)}을(를) 뺐습니다. 모든 내역서에서 같이 빠지고 금액을 다시 계산했습니다`, x = itemOf(r.key);
    setPick(null);
    if (x) put((st) => ({ extraCost: (st.extraCost ?? []).filter((y) => y.id !== x.id).map((y) => (y.at === r.key ? { ...y, at: x.at } : y)), work: withWork(st, clear(st, r.key)) }), t);
    // 기술사용료는 직접 적은 금액이라 줄을 뺄 때 금액도 지운다 (되돌리면 같이 돌아온다)
    else put((st) => ({ exclude: [...new Set([...(st.exclude ?? []), r.key])], work: withWork(st, { ...clear(st, r.key), ...(r.key === 'tech' ? { tech: 0 } : {}) }) }), r.key === 'tech' && m.w.tech ? `${t} (${won0(m.w.tech)}원)` : t);
  };
  const save = (x: ExtraItem) => { put((st) => { const l = st.extraCost ?? [], key = `x:${x.id}` as CostKey; return { extraCost: l.some((y) => y.id === x.id) ? l.map((y) => (y.id === x.id ? x : y)) : [...l.map((y) => (x.at && y.at === x.at ? { ...y, at: key } : y)), x] }; }); setPick(null); };
  // 뺀 비목의 이름은 아무것도 빼지 않은 원가계산서에서 찾는다
  const gone = useMemo(() => { const ex = new Set(s.exclude ?? []); return costSheet({ ...costInputOf(s, m.design.sheet, 'design'), tech: m.w.tech, exclude: new Set() }).rows.filter((r) => ex.has(r.key) && !tpl.some((x) => x.key === r.key)); }, [s, m, tpl]);

  /* ---------- 금액 · 요율 · 산출근거를 바로 고친다 ---------- */
  const JN = isR ? '기성액' : '도급액', lab = (x: CostRow) => (isR && x.key === 'J' ? JN : costLabel(x));
  const D = isR ? m.rounds[ri] : m[k as 'design' | 'start' | 'change'], cost = D.cost, pins = m.w.pin[k] ?? {}, main = n === 2 && m.w.look.up === 'b' ? 1 : 0, here = isR ? s.rounds[ri].name : { design: '설계', start: '도급', change: hp ? s.change.name : '변경' }[k]!;
  const goal = k === 'change' || (k === 'start' && !!m.w.contractJ) || pins.J !== undefined, autoJ = k === 'change' ? cutDown(cost.total0) : cost.total0;
  const setPin = (key: CostKey, v: number | null, t: string) => put((st) => { const w = fillWork(st.work), p = drop(w.pin, key, k); return { work: { ...w, pin: { ...p, [k]: { ...p[k], ...(v === null ? {} : { [key]: v }) } } } }; }, t, key);
  const setJ = (v: number | null, t: string) => (k === 'start' ? put((st) => ({ work: withWork(st, { contractJ: v }) }), t) : setPin('J', v, t));
  const saveAmt = (x: CostRow, text: string) => {
    const nm = lab(x), it = itemOf(x.key), v = numIn(text), t = v === null ? `${nm}: 적은 금액을 지우고 다시 계산했습니다` : `${here} ${nm}을(를) ${won0(v)}원으로 고쳤습니다`;
    if (x.key === 'tech' && !isR && !hp) put((st) => ({ work: withWork(st, { tech: Math.trunc(v ?? 0) }) }), t.replace(here, '모든 내역서의'));
    else if (x.key === 'J') setJ(v ? Math.trunc(v) : null, v ? `${t}. 차이는 이윤에서 정리합니다` : `${JN}을 계산한 금액으로 되돌렸습니다`);
    else if (x.key === 'profit' && goal) { if (v === null) return; const h = cost.supply + Math.trunc(v) - cost.get('profit'), j = h + Math.round(h * rv.vat); setJ(j, `${t}. ${JN}도 ${won0(j)}원이 됩니다`); }
    else if (it && it.rate === undefined && !isR && !hp) { if (v !== null) put((st) => ({ extraCost: (st.extraCost ?? []).map((y) => (y.id === it.id ? { ...y, amount: Math.trunc(v) } : y)) }), t.replace(here, '모든 내역서의')); }
    else { const a = v === null ? null : x.key === 'scrap' ? -Math.abs(Math.trunc(v)) : Math.trunc(v); setPin(x.key, a !== null && a === x.was ? null : a, t); }
  };
  const rv = k === 'design' ? m.R0 : m.R, strip = (x: CostRow, t: string) => (x.key === 'profit' ? t.replace(/^(.* × [\d.]+) [+−] .*$/, '$1') : t).replace(/ \(이윤 제외\)$/, '');
  const noOf = new Map<string, string>(tpl.map((r) => [r.key, r.no])), defOf = (x: CostRow) => strip(x, x.def?.basis ?? '');
  /** 고칠 때 보이는 식 */
  const rawOf = (x: CostRow) => (x.formula ? basisText(x.formula, (q) => noOf.get(q) ?? '0') : x.amount === null && !x.pinned ? '' : defOf(x) === '직접 금액' ? '' : defOf(x));
  const saveBasis = (x: CostRow, text: string) => {
    const nm = lab(x), it = itemOf(x.key), t = text.trim(), def = defOf(x), q = LAST.exec(def), c = canon(t);
    const away = (st: State) => { const w = fillWork(st.work); return { ...w, pin: drop(w.pin, x.key, k), fx: drop(w.fx, x.key, k) }; };
    if (!t) return put((st) => ({ work: away(st) }), `${nm}: 산출근거를 처음대로 되돌렸습니다`, x.key);
    // 기준은 그대로이고 요율만 바꿨으면 요율을 고친다
    const pre = q && canon(q[1]), post = q ? canon(q[3]) : '', mid = pre && c.startsWith(pre) && c.endsWith(post) ? c.slice(pre.length, post ? -post.length : undefined) : '';
    const r = /^(\d+(\.\d+)?|\.\d+)%?$/.test(mid) ? +(parseFloat(mid) / (mid.endsWith('%') ? 100 : 1)).toFixed(10) : null;
    const inherit = k === 'start' && !!m.w.fx.design?.[x.key], said = (v: number) => `${nm} 요율을 ${p4(v)}%로 고치고 금액을 다시 계산했습니다`;
    if (r !== null && it && it.rate !== undefined && k === 'design') return put((st) => ({ extraCost: (st.extraCost ?? []).map((y) => (y.id === it.id ? { ...y, rate: r } : y)), work: away(st) }), said(r));
    if (r !== null && !it && x.key in rv && k !== 'change' && !isR && !inherit && !(k === 'start' && keepKeys.includes(x.key))) return put((st) => {
      const w = away(st), key = x.key as keyof CostRates;
      if (k === 'design') return { rates: { ...st.rates, [key]: r }, work: w };
      const o = { ...w.startRates }; if (r === m.R0[key]) delete o[key]; else o[key] = r;
      return { work: { ...w, startRates: o } };
    }, said(r));
    if (r !== null && q && defOf(x) && (k === 'change' || isR) && c === canon(def) && !x.fixed) return put((st) => ({ work: away(st) }), `${nm}: 산출근거를 처음대로 되돌렸습니다`);
    // 이윤은 도급액에 맞춰 다시 정리하는 줄이라 기준으로 쓰면 계산이 돌고 돈다
    const step = (y: CostRow) => { const a = ORDER.indexOf(y.key); return a >= 0 ? a : (y.sheet ? ORDER.indexOf('etc') + 0.5 : y.group ? ORDER.indexOf('etc') + 0.1 : ORDER.length) + extras.findIndex((z) => `x:${z.id}` === y.key) * 0.001; };
    const ok = new Map(tpl.filter((y) => y.key !== 'profit' && step(y) < step(x)).map((y): [string, string] => [y.no, y.key]));
    const p = parseBasis(t, ok, new Set(tpl.map((y) => y.no)));
    if ('err' in p) { setUndo(null); return setErr(`${nm}: ${p.err}`); }
    put((st) => { const w = away(st); return { work: { ...w, fx: { ...w.fx, [k]: { ...w.fx[k], [x.key]: p.f } } } }; }, `${here} ${nm}의 산출근거를 바꾸고 금액을 다시 계산했습니다`, x.key);
  };
  const saveRate = (x: CostRow, text: string) => {
    const v = numIn(text), q = LAST.exec(rawOf(x) || defOf(x)); if (v === null) return saveBasis(x, '');
    if (q) saveBasis(x, `${q[1]}${+(v / 100).toFixed(10)}${q[3]}`);
  };
  const keepKeys = fixedKeysOf(s) as string[];

  // 비목 이름 칸: 오른쪽에 ×(빼기), 아래 줄과의 사이에 +(넣기)
  const cell = (c: GCell, r: GRow) => {
    if (lock) return undefined;
    const i = r.R - 3, x = i >= 0 ? tpl[Math.floor(i / n)] : undefined;
    if (x && c.C >= 4) {
      if (i % n !== main) return undefined;
      const nm = lab(x), twin = (x.key === 'mat' || x.key === 'indMat') && x.amount === null;
      if (c.C === 4 && !TOTAL.includes(x.key) && !twin) return <Ed show={c.text} raw={x.amount ? String(x.amount) : ''} num col={4} label={`${nm} 금액`} onSave={(t) => saveAmt(x, t)} />;
      if (NO_BASIS.includes(x.key) || x.sheet) return undefined;
      if (c.C === 5 && LAST.test(rawOf(x) || defOf(x)) && (!x.formula || splitRate(x.formula))) return <Ed show={c.text} raw={c.text.replace('%', '')} num col={5} label={`${nm} 요율(%)`} onSave={(t) => saveRate(x, t)} />;
      if (c.C === 6) return <Ed show={c.text} raw={rawOf(x)} col={6} label={`${nm} 산출근거`} onSave={(t) => saveBasis(x, t)} />;
      return undefined;
    }
    const y = rowOf(r);
    if (!y || !c.text || c.C !== (y.group ? 2 : 0)) return undefined;
    // 기성에서 빼면 이 회차에만 0원으로 청구한다. 줄을 넣고 없애는 것은 모든 내역서에 걸리므로 설계 · 도급 · 변경에서 한다
    if (isR) {
      if (!canOff(y)) return undefined;
      const off = !!y.pinned && !y.amount, nm = costLabel(y);
      return <>{c.align === 'distributed' ? spread(c.text) : c.text}<button type="button" className={off ? 'del undo' : 'del'} aria-label={`${nm} ${off ? '다시 청구' : '이번 기성에서 제외'}`} title={off ? '다시 청구하기' : '이번 기성에서 제외'} onClick={() => setPin(y.key, off ? null : 0, off ? `${here} ${nm}을(를) 다시 청구합니다` : `${here} 기성에서 ${nm}을(를) 제외했습니다`)} /></>;
    }
    const it = y.extra && !hp ? itemOf(y.key) : undefined, w = hp ? undefined : whereOf(y), nm = costLabel(y), t = c.align === 'distributed' ? spread(c.text) : c.text;
    return <>{it ? <button type="button" className="lk1" title="누르면 이 비목의 이름과 계산 방법을 고칩니다" onClick={() => { setFit(false); setPick({ item: it, where: it.where }); }}>{t}</button> : t}
      {!hp && canDel(y) && <button type="button" className="del" aria-label={`${nm} 빼기`} title="이 줄 빼기" onClick={() => del(y)} />}
      {w && <button type="button" className="add" aria-label={`${nm} 아래에 비목 넣기`} title="줄 사이에 비목 넣기" onClick={() => { setFit(false); setPick({ at: y, where: w }); }} />}</>;
  };
  /** 기성: 비목마다 계약 금액 · 청구 누계 · 비율 */
  const claim = (r: GRow) => {
    if (r.R === 2) return <span className="rq hd"><span>계약 금액</span><span>청구 누계</span><span>비율</span></span>;
    const x = rowOf(r); if (!x) return null;
    const { cum, all } = claimOf(m, ri, x.key); if (!cum && !all) return null;
    return <span className="rq"><span>{won0(all)}</span><span>{won0(cum)}</span><span className={cum > all ? 'bad' : ''} title={cum > all ? '청구 누계가 계약 금액보다 많습니다' : undefined}>{all ? `${(Math.floor((cum / all) * 1000) / 10).toFixed(1)}%` : '계약 없음'}</span></span>;
  };
  const cellCls = (c: GCell, r: GRow) => { const x = rowOf(r); return x && !lock && (isR ? canOff(x) : !hp) && c.text && c.C === (x.group ? 2 : 0) ? 'lb' : ''; };

  const sh = D.sheet, dir = sectionAmount(sh, 'main'), DIRECT: [string, string, number, CostKey[]][] = [['dm', '재료비', dir.m, ['mat', 'indMat']], ['dl', '직접노무비', dir.l, ['dl']], ['exp', '산출경비', dir.e, ['exp']], ['waste', '폐기물처리비', sectionAmount(sh, 'waste').t, ['waste']], ['supplied', '관급자재대', sectionAmount(sh, 'supplied').t, ['supplied']]];
  const undoPin = (key: CostKey, nm: string) => () => setPin(key, null, `${nm}을(를) 내역서 금액으로 맞췄습니다`), dk = DIRECT.flatMap((x) => x[3]) as string[];
  const fits: FitLine[] = [
    ...DIRECT.map(([key, name, calc, ks]): FitLine => { const p = ks.find((q) => cost.rows.some((r) => r.key === q && r.pinned)); return { key, name, calc, now: ks.reduce((z, q) => z + cost.get(q), 0), ...(p ? { back: undoPin(p, name) } : {}) }; }),
    ...cost.rows.filter((r) => r.pinned && !dk.includes(r.key)).map((r): FitLine => ({ key: r.key, name: lab(r), calc: r.was ?? 0, now: r.amount ?? 0, back: undoPin(r.key, lab(r)) })),
    { key: k === 'start' && m.w.contractJ ? 'contract' : 'J', name: k === 'start' && m.w.contractJ ? '계약 도급액' : k === 'change' ? '도급액 (10만원 아래 버림)' : JN, calc: autoJ, now: cost.total, ...((k === 'start' ? m.w.contractJ && cost.total !== autoJ : pins.J !== undefined) ? { back: () => setJ(null, `${JN}을 내역서로 계산한 금액으로 맞췄습니다`), act: k === 'start' ? '계산 금액으로' : undefined } : {}) },
  ];
  const diff = fits.filter((x) => x.back).length;
  const on = pick?.item ? `x:${pick.item.id}` : pick?.at?.key;
  return <>
    <div className="pane"><div className="edb">{lock ? <span>{isR ? `${here}는 확정되어 고칠 수 없습니다. 고치려면 위에서 작성 중으로 바꾸세요.` : `변경내역서가 확정되어 고칠 수 없습니다.${hp && k !== 'change' ? '' : ' 고치려면 변경내역서에서 확정 풀기를 누르세요.'}`}</span> : <><span>{isR ? `금액, 요율, 산출근거 칸을 눌러 고칩니다. 고친 값은 ${here} 기성에만 적용되고, 비우면 처음대로 돌아갑니다. 비목 오른쪽 ×를 누르면 이번 기성에서 제외합니다. 기성액을 고치면 차이는 이윤에서 정리합니다.` : hp ? `금액, 요율, 산출근거 칸을 눌러 고칩니다. 고친 값은 ${here}에만 적용되고, 비우면 처음대로 돌아갑니다. 지난 변경내역서가 확정되어 비목 줄을 넣거나 뺄 수는 없습니다.` : '줄에 마우스를 올리면 버튼이 나옵니다. 줄 사이 +로 비목을 넣고, 비목 오른쪽 ×로 뺍니다. 금액, 요율, 산출근거는 칸을 눌러 고칩니다. 산출근거에 구분 번호로 (A + 4) × 0.03처럼 적으면 금액이 다시 계산되고, 비우면 처음대로 돌아갑니다.'}</span><button type="button" className="ob" onClick={() => { setPick(null); setFit(!fit); }}>내역서와 맞추기{diff ? `, 다른 금액 ${diff}개` : ''}</button>{!isR && !hp && <button type="button" className="ob" onClick={() => { setFit(false); setPick({}); }}>비목 추가{gone.length ? `, 뺀 비목 ${gone.length}개` : ''}</button>}{k === 'design' && <Link className="ob" to="/cost">요율 고치기</Link>}</>}</div>
      {!isR && <ContractWarn />}
      {err && <p className="warn" role="alert">{err}</p>}
      <SpecTable spec={built.spec} label="원가계산서" extra={isR ? { head: '계약 대비 청구', w: 36, cell: claim } : undefined} cell={cell} cellCls={cellCls} rowCls={(r) => [n === 2 ? (rowOf(r) ? 'u' : 'w') : '', on && rowOf(r)?.key === on ? 'on' : ''].filter(Boolean).join(' ')} />
      {undo && !lock && <div className="undo-bar fl" role="status"><span>{josa(undo.t)}</span><button type="button" className="ob" onClick={() => { const { w, ...o } = undo.s; setUndo(null); set((st) => ({ ...st, ...o, work: withWork(st, w) })); }}>되돌리기</button></div>}</div>
    {fit && !lock && <CostFit rows={fits} onClose={() => setFit(false)} onAll={() => put((st) => { const w = fillWork(st.work); return { work: { ...w, pin: { ...w.pin, [k]: {} } } }; }, `${here} 원가계산서를 내역서 금액으로 맞췄습니다`)} />}
    {pick && !lock && <CostPick key={on ?? 'new'} pick={pick} gone={gone} onClose={() => setPick(null)} onSave={save} onBack={(r) => put((st) => ({ exclude: (st.exclude ?? []).filter((x) => x !== r.key) }))} />}
  </>;
}
/** 되돌리기에 담는 값 */
type Was = Pick<State, 'exclude' | 'extraCost' | 'rates'> & { w: Pick<Work, 'tech' | 'pin' | 'fx' | 'contractJ' | 'startRates'> };
const wasOf = (st: State): Was => { const { tech, pin, fx, contractJ, startRates } = fillWork(st.work); return { exclude: st.exclude, extraCost: st.extraCost, rates: st.rates, w: { tech, pin, fx, contractJ, startRates } }; };
const withWork = (st: State, p: Partial<Work>): State['work'] => ({ ...fillWork(st.work), ...p });
type Maps = Record<string, Partial<Record<CostKey, unknown>>>;
/** 내역서 d(없으면 모두)의 적은 값에서 비목 하나를 지운다 */
const drop = <T extends Maps>(m: T, key: CostKey, d?: string): T => Object.fromEntries(Object.entries(m).map(([n, v]) => { const o = { ...v }; if (!d || d === n) delete o[key]; return [n, o]; })) as T;
/** 기성에서 이번 회차만 제외할 수 있는 줄 */
const canOff = (x: CostRow) => !TOTAL.includes(x.key) && !['J', 'mat', 'indMat', 'dl', 'exp', 'scrap', 'profit'].includes(x.key) && (x.amount !== null && (x.amount !== 0 || !!x.pinned));
const TOTAL = ['A', 'B', 'C', 'D', 'H', 'vat', 'L'];
/** 산출근거를 바꿀 수 없는 줄 (내역서 금액 · 합계) */
const NO_BASIS = [...TOTAL, 'J', 'mat', 'indMat', 'scrap', 'dl', 'exp', 'tech', 'waste', 'supplied'];
const LAST = /^(.* × )([\d.]+%?)(.*)$/;

/** 내역서와 맞추기 — 원가계산서 금액이 내역서 · 요율로 계산한 금액과 같은지 보고 되돌린다 */
interface FitLine { key: string; name: string; calc: number; now: number; back?: () => void; act?: string }
function CostFit({ rows, onAll, onClose }: { rows: FitLine[]; onAll: () => void; onClose: () => void }) {
  const n = rows.filter((r) => r.back && r.key !== 'contract').length;
  return <section className="pkp cp" aria-label="내역서와 맞추기"><div className="pkh"><h3>내역서와 맞추기</h3><button type="button" className="ob" style={{ marginLeft: 'auto' }} onClick={onClose}>닫기</button>
    <p>{n ? `직접 적은 금액이 ${n}개 있습니다. 맞추면 적은 금액을 지우고 내역서와 산출근거로 다시 계산합니다` : '직접 적은 금액이 없습니다. 내역서를 고치면 원가계산서도 바로 다시 계산됩니다'}</p>{n > 0 && <button type="button" className="put" onClick={onAll}>모두 맞추기</button>}</div>
    <div className="pkl"><table className="sp" aria-label="내역서 금액과 원가계산서 금액" style={{ minWidth: 640 }}><colgroup>{[30, 20, 20, 16, 14].map((w, i) => <col key={i} style={{ width: `${w}%` }} />)}</colgroup><thead><tr>{['비목', '내역서로 계산한 금액', '원가계산서 금액', '차이', ''].map((h, i) => <th key={i} scope="col">{h}</th>)}</tr></thead>
      <tbody>{rows.map((r) => <tr key={r.key}><td>{r.name}</td><td style={{ textAlign: 'right' }}>{won0(r.calc)}</td><td style={{ textAlign: 'right' }}>{won0(r.now)}</td><td style={{ textAlign: 'right', color: r.now === r.calc ? undefined : '#B3261E' }}>{r.now === r.calc ? '같음' : signed(r.now - r.calc)}</td><td style={{ textAlign: 'center' }}>{r.back && <button type="button" className="ob sm" aria-label={`${r.name} ${r.act ?? '맞추기'}`} onClick={r.back}>{r.act ?? '맞추기'}</button>}</td></tr>)}</tbody></table></div></section>;
}

function CostPick({ pick, gone, onClose, onSave, onBack }: { pick: Spot; gone: CostRow[]; onClose: () => void; onSave: (x: ExtraItem) => void; onBack: (r: CostRow) => void }) {
  const it = pick.item, [name, setName] = useState(it?.label ?? ''), [where, setWhere] = useState<Where>(pick.where ?? 'exp'), [mode, setMode] = useState<'amount' | 'rate'>(it?.rate !== undefined && it.amount === undefined ? 'rate' : 'amount');
  const [amt, setAmt] = useState(it?.amount ? won0(it.amount) : ''), [rate, setRate] = useState(it?.rate !== undefined ? p4(it.rate) : ''), [base, setBase] = useState<ExtraBase>(it?.base ?? 'A+B'), [fixed, setFixed] = useState(!!it?.fixed);
  const bases = (Object.keys(EXTRA_BASE) as ExtraBase[]).filter((b) => b !== 'A+B+C' && (where === 'afterD' || (b !== 'D' && b !== 'D+gen'))), bs = bases.includes(base) ? base : 'A+B';
  const ok = !!name.trim() && (mode === 'amount' ? numIn(amt) !== null : numIn(rate) !== null);
  const go = () => { if (ok) onSave({ id: it?.id ?? newId('x'), label: name.trim(), where, ...(it ? (it.at ? { at: it.at } : {}) : pick.at ? { at: pick.at.key } : {}), ...(fixed ? { fixed } : {}), ...(mode === 'rate' ? { base: bs, rate: Number((numIn(rate)! / 100).toFixed(8)) } : { amount: Math.trunc(numIn(amt)!) }) }); };
  return <section className="pkp cp" aria-label={it ? '비목 고치기' : '비목 넣기'}><div className="pkh"><h3>{it ? `${it.label} 고치기` : '비목 넣기'}</h3><button type="button" className="ob" style={{ marginLeft: 'auto' }} onClick={onClose}>닫기</button>
    <p>{it ? '고친 값은 모든 내역서에 같이 적용됩니다' : pick.at ? `${costLabel(pick.at)} 아래에 넣습니다. ${where === 'exp' ? '경비 소계와 순공사원가에 더합니다' : '총원가에 더합니다'}` : '경비 안이나 순공사원가 다음에 넣을 수 있습니다'}</p></div>
    <form className="pkl" onSubmit={(e) => { e.preventDefault(); go(); }}><div className="fxf" style={{ padding: '4px 16px 14px' }}>
      <label className="nl">비목 이름<input className="dt" autoFocus style={{ textAlign: 'left', width: 200 }} placeholder="품질관리비" value={name} onChange={(e) => setName(e.target.value)} /></label>
      {!it && !pick.at && <div className="nl">넣을 곳<Seg label="넣을 곳" value={where} opts={[['exp', '경비 안'], ['afterD', '순공사원가 다음']]} onPick={setWhere} /></div>}
      <div className="nl">계산 방법<Seg label="계산 방법" value={mode} opts={[['amount', '금액 직접'], ['rate', '요율']]} onPick={setMode} /></div>
      {mode === 'amount' ? <label className="nl">금액 (원)<input className="dt" style={{ textAlign: 'right' }} inputMode="numeric" placeholder="0" value={amt} onChange={(e) => setAmt(e.target.value.replace(/[^0-9,-]/g, ''))} /></label>
        : <><label className="nl">기준 금액<select className="dt" style={{ textAlign: 'left', width: 270, maxWidth: 'none' }} value={bs} onChange={(e) => setBase(e.target.value as ExtraBase)}>{bases.map((b) => <option key={b} value={b}>{EXTRA_BASE[b]}</option>)}</select></label><label className="nl">요율 (%)<input className="dt" style={{ textAlign: 'right', width: 90 }} inputMode="decimal" placeholder="0" value={rate} onChange={(e) => setRate(e.target.value.replace(/[^0-9.]/g, ''))} /></label></>}
      {mode === 'rate' && <label className="ck"><input type="checkbox" checked={fixed} onChange={(e) => setFixed(e.target.checked)} />도급과 변경도 설계 금액 그대로</label>}
      <button type="submit" className="put" disabled={!ok}>{it ? '고치기' : '넣기'}</button></div>
      {!it && gone.length > 0 && <div className="gone"><b>뺀 비목 다시 넣기</b><span>누르면 원래 자리로 돌아갑니다</span><div>{gone.map((r) => <button key={r.key} type="button" className="ob" onClick={() => onBack(r)}>{costLabel(r)}</button>)}</div></div>}
    </form></section>;
}
