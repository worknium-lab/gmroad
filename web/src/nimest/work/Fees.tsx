import { dom } from '../root';
// 설계에서 도급으로 · 하도급 제경비 · 준공 제경비 정산
import { useState } from 'react';
import { Link } from '../router';
import type { CostKey, CostRates } from '../engine';
import { COST_NAME, MORE, cutDown, fixedKeysOf, papersOf } from '../model/model';
import { subx, type FeeMode, type Settle } from '../model/work';
import { useStore } from '../store';
import { Box, Seg, Tops, fmt, numIn, p4, pct3, signed, won0 } from './parts';

const int = (t: string) => { const v = numIn(t); return v === null ? null : Math.floor(v); };
const RK = ['il', 'ind', 'emp', 'health', 'pension', 'care', 'retire', 'machGuar', 'safety', 'env', 'subGuar', 'etc', 'gen', 'profit'] as const;
const FIXABLE: string[] = ['ind', 'emp', 'health', 'pension', 'care', 'retire', 'machGuar', 'safety', 'env'];
const Tick = ({ on, label, onClick }: { on: boolean; label: string; onClick: () => void }) => <button type="button" role="checkbox" aria-checked={on} aria-label={label} className={'ck' + (on ? ' on' : '')} onClick={onClick}><span className="r" aria-hidden="true">{on ? '✓' : ''}</span></button>;

/* ---------- 설계에서 도급으로 ---------- */
export function Conv() {
  const { s, set, setWork, model: m } = useStore(), { w } = m, c = m.start.cost, d = m.design.cost, T = w.contractJ, fixed = fixedKeysOf(s) as string[];
  const rows = c.rows.filter((r) => ((RK as readonly string[]).includes(r.key) || r.key.startsWith('x:')) && (r.amount !== null || d.rows.find((x) => x.key === r.key)?.amount));
  const chg = RK.filter((k) => !fixed.includes(k) && w.startRates[k] !== undefined && w.startRates[k] !== m.R0[k]);
  const again = { rateOk: false };
  const fix = (k: string, on: boolean) => set((st) => ({ ...st, ...(k.startsWith('x:') ? { extraCost: (st.extraCost ?? []).map((x) => (`x:${x.id}` === k ? { ...x, fixed: on } : x)) } : { fixedKeys: on ? [...(fixedKeysOf({ fixedKeys: st.fixedKeys })), k as CostKey] : fixedKeysOf({ fixedKeys: st.fixedKeys }).filter((x) => x !== k) }), work: { ...w, ...again } }));
  const rate = (k: keyof CostRates, t: string) => setWork((x) => { const v = numIn(t), o = { ...x.startRates }, r = v === null ? null : +(v / 100).toFixed(8); if (r === null || r === m.R0[k]) delete o[k]; else o[k] = r; return { startRates: o, ...again }; });
  return <div className="ftw"><Tops rows={[['설계금액', won0(d.total)], ['계산한 도급액', won0(c.total0)], ['계약 도급액과 차이', T === null ? '' : signed(T - c.total0)], ['이윤 단수정리', signed(c.adj)]]}><span className={'fm ' + (w.rateOk ? 'g' : 'a')} role="status">{w.rateOk ? '요율 확인됨' : '요율 확인 필요'}</span></Tops>
    <div className="fxf"><label className="nl">낙찰률 (%)<Box className="dt" style={{ textAlign: 'right', width: 110 }} value={p4(s.bidRate)} onSave={(t) => { const v = numIn(t); if (v && v <= 120) set((st) => ({ ...st, bidRate: +(v / 100).toFixed(8), work: { ...w, ...again } })); }} /></label>
      <label className="nl">계약 도급액 (부가세 포함)<Box className="dt" style={{ textAlign: 'right' }} digits="int" placeholder={won0(c.total0)} value={T === null ? '' : won0(T)} onSave={(t) => setWork(() => ({ contractJ: int(t) || null }))} /></label>
      <label className="nl">기술사용료<Box className="dt" style={{ textAlign: 'right', width: 130 }} digits="int" placeholder="없음" value={fmt(w.tech)} onSave={(t) => setWork(() => ({ tech: int(t) ?? 0 }))} /></label>
      <span className="ftn" style={{ paddingBottom: 4, flex: '1 1 260px' }}>도급 단가 = 설계 단가 × 낙찰률, 원 미만 버림. 계약 도급액과의 차이는 이윤에서 정리합니다.</span></div>
    {Math.abs(c.adj) > c.get('profit') * 0.01 && <div className="fxw" role="alert">이윤 단수정리가 이윤의 1%를 넘습니다. 낙찰률, 고정 비목, 요율이 맞는지 확인하세요.</div>}
    <div style={{ overflowX: 'auto' }}><table className="fit cnv" aria-label="설계에서 도급으로 옮길 비목"><colgroup>{[23, 14, 10, 8, 12, 20, 13].map((x, i) => <col key={i} style={{ width: `${x}%` }} />)}</colgroup><thead><tr>{['비목', '설계 금액', '설계 요율', '고정', '도급 요율 (%)', '계산식', '도급 금액'].map((t) => <th key={t} scope="col">{t}</th>)}</tr></thead><tbody>{rows.map((r) => {
      const k = r.key as string, f = fixed.includes(k), can = FIXABLE.includes(k) || k.startsWith('x:'), rk = (RK as readonly string[]).includes(k) ? (k as (typeof RK)[number]) : null, n = COST_NAME[k] ?? r.label, v = rk ? w.startRates[rk] ?? m.R0[rk] : 0;
      return <tr key={k} className={f ? 'fx' : ''}><td className="l">{n}</td><td className="r">{won0(d.get(r.key))}</td><td className="r">{rk ? `${p4(m.R0[rk])}%` : d.rows.find((x) => x.key === k)?.rate ?? ''}</td><td className="c">{can && <Tick on={f} label={`${n} 설계 금액으로 고정`} onClick={() => fix(k, !f)} />}</td>
        <td>{f ? <span className="fx0">고정</span> : rk && <Box className={'am' + (v !== m.R0[rk] ? ' cg' : '')} label={`${n} 도급 요율`} value={p4(v)} onSave={(t) => rate(rk, t)} />}</td>
        <td className="m">{f ? '설계 금액 그대로' : r.basis}{k === 'profit' && c.adj ? ' (단수정리)' : ''}</td><td className="r v">{won0(r.amount)}</td></tr>;
    })}</tbody></table></div>
    <div className="cvk"><span>{chg.length ? `원본과 다르게 바꾼 요율: ${chg.map((k) => `${COST_NAME[k]} ${p4(m.R0[k])}% → ${p4(w.startRates[k]!)}%`).join(', ')}` : '원본 설계내역서의 요율을 그대로 썼습니다.'}</span>{chg.length > 0 && <button type="button" className="ob" onClick={() => setWork(() => ({ startRates: {}, ...again }))}>원본 요율로 되돌리기</button>}
      {w.rateOk ? <span className="fm g">확인했습니다</span> : <button type="button" className="put" onClick={() => setWork(() => ({ rateOk: true }))}>{chg.length ? '바꾼 요율로 확인' : '원본 요율로 확인'}</button>}</div>
    <p className="ftn">관급자재대, 폐기물처리비, 기술사용료는 낙찰률을 곱하지 않습니다. 낙찰률, 고정 비목, 요율을 바꾸면 다시 확인해야 합니다. 설계 요율을 고치거나 비목을 추가하고 끄는 것은 <Link to="/cost">설계 원가계산서</Link>에서 합니다.</p></div>;
}

/* ---------- 하도급 제경비 ---------- */
export function SubFee({ i }: { i: number }) {
  const { s, setWork, model: m } = useStore(), x = m.subs[i], J = x.T.J, pr = (v: number) => (J ? `${(Math.floor((v / J) * 1e5) / 1e3).toFixed(3)}%` : ''), lo = cutDown(x.J0);
  const put = (k: CostKey, p: { mode?: 'fix' | 'calc' | 'none'; val?: number | null }) => setWork((w) => { const o = subx(w, x.id), val = { ...o.val }; delete val[k]; if (p.val != null) val[k] = p.val; return { subx: { ...w.subx, [x.id]: { ...o, val, mode: p.mode ? { ...o.mode, [k]: p.mode } : o.mode } } }; });
  const basis = (k: string) => m.start.cost.rows.find((r) => r.key === k && !r.fixed)?.basis ?? '';
  return <div className="ftw"><Tops rows={[['하도급대상액', won0(J)], ['계산한 하도급액', won0(x.J0)], ['하도급액', won0(x.S.J)], ['하도급률', pct3(x.S.J, J)]]} />
    <div><span className={'fm ' + (x.low ? 'x' : 'g')} role="status" style={{ fontSize: 13, padding: '6px 10px' }}>{!J ? '하도급할 공종을 먼저 고르세요' : x.low ? x.goalS ? '맞춘 하도급액이 하도급대상액의 82% 미만입니다' : '10만원 단위로 올려도 82% 미만입니다. 하도급률이나 제경비를 확인하세요' : x.up ? `10만원 아래를 버리면 ${won0(lo)}원, ${pr(lo)}로 82% 미만이라 올렸습니다` : x.goalS ? `적은 하도급액에 맞췄습니다. 하도급대상액의 ${pct3(x.S.J, J)}입니다` : `10만원 아래를 버려도 ${pct3(x.S.J, J)}로 82% 이상입니다`}</span></div>
    <div style={{ overflowX: 'auto' }}><table className="fit cnv" aria-label="하도급 제경비"><colgroup>{[15, 10, 11, 33, 11, 9, 11].map((v, k) => <col key={k} style={{ width: `${v}%` }} />)}</colgroup><thead><tr>{['비목', '도급액', '하도급대상액', '정하는 방법', '계산식', '계산 금액', '하도급 금액'].map((t) => <th key={t} scope="col">{t}</th>)}</tr></thead><tbody>{x.fees.map(({ key: k, name: n, ratio }) => {
      const md = x.mode(k), off = md === 'none', own = x.own(k), a = x.auto[k] ?? 0;
      return <tr key={k}><td className="l">{n}</td><td className="r">{won0(m.start.cost.get(k))}</td><td className="r">{off ? '' : won0(x.T[k])}</td><td><Seg label={`${n} 정하는 방법`} cls="ob sm" value={md} opts={[['fix', '대상액 × 하도급률'], ...(ratio ? [] : [['calc', '산출식'] as [FeeMode, string]]), ['none', '원도급 부담']]} onPick={(v) => put(k, { mode: v })} /></td>
        <td className="m">{off ? '' : md === 'fix' ? `대상액 × ${p4(x.rate)}%` : basis(k)}</td><td className="r">{off ? '' : won0(a)}{own !== undefined && <button type="button" className="lnk" style={{ display: 'block', marginLeft: 'auto', height: 18, fontSize: 12 }} onClick={() => put(k, {})}>되돌리기</button>}</td>
        <td>{off ? <span className="fx0">없음</span> : <Box className={'am' + (own !== undefined ? ' cg' : '')} digits="int" label={`${n} 하도급 금액`} placeholder={won0(a)} value={own === undefined ? '' : won0(own)} onSave={(t) => { const v = int(t); put(k, { val: v === null || v === a ? null : v }); }} />}</td></tr>;
    })}</tbody></table></div>
    <p className="ftn">하도급 금액 칸에 적으면 그 금액을 쓰고, 비우면 계산 금액을 씁니다. 하도급액은 10만원 아래를 버리고, 하도급대상액의 82%보다 적어지면 10만원 단위로 올립니다. 하도급 이윤은 하도급대상 이윤 × 하도급률이고, 끝수는 이윤에서 정리합니다. {s.subs[i].vendor} 실제 하도급률 {pct3(x.S.J, J)}</p></div>;
}

/* ---------- 준공 제경비 정산 ---------- */
const ACC = '.pdf,.jpg,.jpeg,.png,.xls,.xlsx,.hwp,.hwpx';
const Up = ({ label, aria, onTake }: { label: string; aria: string; onTake: (names: string[], files: File[]) => void }) => <label className="up">{label}<input type="file" multiple accept={ACC} aria-label={aria} onChange={(e) => { const f = [...(e.target.files ?? [])], l = f.map((x) => x.name); e.target.value = ''; if (l.length) onTake(l, f); }} /></label>;
interface New { k: string; n: string; plan: string; amt: string; files: string[]; msg: string }

export function Fit({ onPaper }: { /** 올린 파일을 서류함에도 넣음 */ onPaper?: (slot: string, files: File[]) => void } = {}) {
  const { setWork, model: m } = useStore(), { w, end } = m, st = w.settle, P = (k: string) => m.change.cost.get(k as CostKey), [N, setN] = useState<New | null>(null);
  const put = (fn: (x: Settle) => Partial<Settle>) => setWork((x) => ({ settle: { ...x.settle, ...fn(x.settle) } }));
  const sum = (k: 'plan' | 'val' | 'got' | 'df') => end.list.reduce((z, x) => z + (x[k] ?? 0), 0);
  const opt = N && MORE.find((x) => x[0] === N.k), own = !!opt && !opt[2], name = !opt ? '' : N!.k === 'z' ? N!.n.trim() : opt[1], plan = !opt ? null : own ? int(N!.plan) : P(opt[2]), room = P('exp') - st.items.reduce((z, x) => z + (x.key ? 0 : x.plan), 0);
  const up = (p: Partial<New>) => setN((x) => x && { ...x, msg: '', ...p });
  const add = () => {
    if (!opt || !name || !plan) return;
    if (own && [...Object.values(COST_NAME), ...st.items.map((x) => x.name)].includes(name)) return up({ msg: '이미 있는 항목입니다' });
    if (own && plan > room) return up({ msg: `계약 금액이 산출경비에 남은 ${won0(room)}원보다 큽니다` });
    const id = st.nextId, k = `x${id}`, q = int(N!.amt), key = opt[2] || `own${id}`;
    put((x) => ({ items: [...x.items, { id, key: opt[2], name, plan: own ? plan : 0 }], nextId: id + 1, files: { ...x.files, [k]: N!.files }, amt: q === null ? x.amt : { ...x.amt, [`${k}_${key}`]: q } }));
    setN(null); setTimeout(() => dom().getElementById(`fit-${k}`)?.scrollIntoView({ block: 'center' }), 60);
  };
  const papers = papersOf(w).filter((p) => m.end.list.some((x) => x.paper === p.k));
  return <div className="ftw"><Tops rows={[['변경 도급액', won0(m.change.cost.total)], ['제경비 정산', signed(sum('val') - sum('plan'))], ['이윤 단수정리', signed(end.adj)], ['준공금액 (부가세 포함)', won0(end.cost.total)], ['변경 대비', signed(end.cost.total - m.change.cost.total)]]}><span className={'fm ' + (end.left ? 'a' : 'g')} role="status">{end.left ? `확인할 비목 ${end.left}개 남음` : '모든 비목 확인됨'}</span></Tops>
    <div className="fto"><div><span>산재·고용보험료</span><Seg label="산재·고용보험료" value={st.ins} opts={[['keep', '계약 금액 그대로'], ['real', '납부액으로 정산']]} onPick={(v) => put(() => ({ ins: v }))} /></div><div><span>일반관리비·이윤</span><Seg label="일반관리비·이윤" value={st.over} opts={[['keep', '변경 금액 그대로'], ['re', '요율로 다시 계산']]} onPick={(v) => put(() => ({ over: v }))} /></div>
      <button type="button" className="put nwb" aria-expanded={!!N} onClick={() => setN(N ? null : { k: '', n: '', plan: '', amt: '', files: [], msg: '' })}>{N ? '추가 닫기' : '+ 정산 항목 추가'}</button></div>
    {N && <section className="nw" aria-label="정산 항목 추가"><h3>정산 항목 추가</h3><div role="group" aria-label="추가할 항목" className="nwo">{MORE.map(([k, t, key]) => { const has = k !== 'z' && st.items.some((x) => x.name === t), none = !!key && !P(key); return <button key={k} type="button" aria-pressed={N.k === k} disabled={has || none} className={'ob' + (N.k === k ? ' on' : '')} onClick={() => up({ k, n: '', plan: '', amt: '' })}>{t}{has ? ' (추가됨)' : none ? ' (계약 금액 없음)' : ''}</button>; })}</div>
      {opt && <><p>{own ? `원가계산서에 따로 없는 항목입니다. 산출경비 ${won0(room)}원 안에 들어 있는 계약 금액을 적으세요.` : `변경 계약금액 ${won0(P(opt[2]))}원과 서류 금액을 비교합니다.`}</p><div className="fxf">
        {N.k === 'z' && <label className="nl">항목 이름<input className="dt" style={{ textAlign: 'left', maxWidth: 'none', width: 180 }} value={N.n} onChange={(e) => up({ n: e.target.value })} /></label>}
        {own && <label className="nl">변경 계약금액<input className="dt" style={{ textAlign: 'right' }} inputMode="numeric" value={N.plan} onChange={(e) => up({ plan: e.target.value.replace(/[^0-9,]/g, '') })} onBlur={() => up({ plan: fmt(int(N.plan)) })} /></label>}
        <div className="nl"><span>서류</span><div className={'sl' + (N.files.length ? ' f' : '')}>{N.files.length > 0 && <><em title={N.files.join(', ')}>{N.files.join(', ')}</em><button type="button" className="lnk" onClick={() => up({ files: [] })}>빼기</button></>}<Up label={N.files.length ? '더 올리기' : '파일 올리기'} aria="추가할 항목 서류 올리기" onTake={(l) => up({ files: [...new Set([...N.files, ...l])] })} /></div></div>
        <label className="nl">서류에 적힌 금액<input className="dt" style={{ textAlign: 'right' }} inputMode="numeric" value={N.amt} onChange={(e) => up({ amt: e.target.value.replace(/[^0-9,]/g, '') })} onBlur={() => up({ amt: int(N.amt) === null ? '' : won0(int(N.amt)) })} /></label>
        <button type="button" className="put" disabled={!name || !plan} onClick={add}>추가</button><button type="button" className="ob" onClick={() => setN(null)}>취소</button><span role="status" className="fxm">{N.msg}</span></div></>}</section>}
    <div style={{ overflowX: 'auto' }}><table className="fit" aria-label="제경비 정산"><colgroup>{[19, 11, 31, 10, 10, 9, 10].map((v, k) => <col key={k} style={{ width: `${v}%` }} />)}</colgroup><thead><tr>{['비목', '변경 계약금액', '서류에 적힌 금액', '서류 합계', '차이', '확인', '준공 금액'].map((t) => <th key={t} scope="col">{t}</th>)}</tr></thead>
      {papers.map((p, gi) => { const off = p.k === 'g' && st.waste === 'gov'; return <tbody key={p.k}><tr className="gh" id={`fit-${p.k}`}><td colSpan={7}><div className="gl"><b>{gi + 1}. {p.t}</b>
        {p.k === 'g' && <Seg label="폐기물 처리 방법" value={st.waste} opts={[['own', '업체 처리'], ['gov', '관급 (해당없음)']]} onPick={(v) => put(() => ({ waste: v }))} />}
        {off ? <span>관급 처리라 서류를 받지 않습니다.{P('waste') ? ` 폐기물처리비 ${won0(P('waste'))}원은 준공금액에서 뺍니다.` : ''}</span> : p.s.map(([k, t, may]) => { const f = st.files[k] ?? [], no = !!st.skip[k]; return <div key={k} className={'sl' + (no ? ' n' : f.length ? ' f' : '')}><span>{t}</span>{f.length > 0 && !no && <><em title={f.join(', ')}>{f.length > 1 ? `${f[0]} 외 ${f.length - 1}개` : f[0]}</em><button type="button" className="lnk" onClick={() => put((x) => ({ files: { ...x.files, [k]: [] } }))}>빼기</button></>}
          {!no && <Up label={f.length ? '더 올리기' : '파일 올리기'} aria={`${p.t} ${t} 올리기`} onTake={(l, f) => { onPaper?.(k, f); put((x) => ({ files: { ...x.files, [k]: [...new Set([...(x.files[k] ?? []), ...l])] } })); }} />}{may && <button type="button" className="lnk" aria-pressed={no} onClick={() => put((x) => ({ skip: { ...x.skip, [k]: !no } }))}>{no ? '다시 넣기' : '해당없음'}</button>}</div>; })}
        {p.add !== undefined && <button type="button" className="lnk" style={{ marginLeft: 'auto' }} aria-label={`${p.t} 항목 빼기`} onClick={() => put((x) => { const files = { ...x.files }; delete files[p.k]; return { items: x.items.filter((y) => y.id !== p.add), files, amt: Object.fromEntries(Object.entries(x.amt).filter(([q]) => !q.startsWith(`${p.k}_`))) }; })}>항목 빼기</button>}</div></td></tr>
        {end.list.filter((x) => x.paper === p.k).map((x) => <tr key={x.key}><td className="l">{x.name}</td><td className="r">{won0(x.plan)}</td><td><div className="ai">{!off && p.s.filter((q) => !st.skip[q[0]]).map(([k, t]) => { const id = `${k}_${x.key}`, v = st.amt[id]; return <label key={k}>{p.s.length > 1 && <span>{t.replace('공제부금 납부확인서', '공제부금').replace('단말기 대여료', '단말기')}</span>}<Box className="am" col="amt" digits="int" placeholder="금액" label={`${x.name} ${t} 금액`} value={v === undefined ? '' : won0(v)} onSave={(tx) => put((y) => { const o = { ...y.amt }, q = int(tx); if (q === null) delete o[id]; else o[id] = q; return { amt: o }; })} /></label>; })}</div></td>
          <td className="r">{x.got === null ? '' : won0(x.got)}</td><td className={'r' + (x.df ? ` ${x.c}` : '')}>{x.df === null ? '' : signed(x.df)}</td><td className="c"><span className={`fm ${x.c}`}>{x.st}</span></td><td className={'r v' + (x.val !== x.plan ? ' ch' : '')}>{won0(x.val)}</td></tr>)}</tbody>; })}
      <tfoot><tr><td className="l">합계</td><td className="r">{won0(sum('plan'))}</td><td /><td className="r">{won0(sum('got'))}</td><td className="r">{signed(sum('df'))}</td><td /><td className="r">{won0(sum('val'))}</td></tr></tfoot></table></div>
    <p className="ftn">서류 금액이 계약금액보다 적으면 그만큼 줄이고, 많으면 계약금액까지만 인정합니다. 준공금액은 변경내역서처럼 10만원 아래를 버리고 이윤에서 정리합니다.{onPaper ? ' 여기에 올린 파일은 이 단계의 정산 서류 칸에도 들어갑니다.' : ' 올린 파일은 이름만 적어 두고 파일 자체는 보관하지 않습니다.'}</p></div>;
}
