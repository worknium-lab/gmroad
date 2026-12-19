// 오른쪽 단: 공사금액 요약표 · 하도급 조건, 그리고 표지 · 공사 정보 · 직접시공계획서
import { siteName } from '../names';
import { useState, type ReactNode } from 'react';
import { flatten } from '../engine';
import { INS, cellsOf, changeCount, cumRate, mainRows, type Cells } from '../model/model';
import { changeAt, changeName } from '../model/past';
import { SUBX0, subx, type Work } from '../model/work';
import { useStore } from '../store';
import { han } from '../xlsx';
import { CLAIM_HEAD, coverOf, rateText, type Cover, type PlanCheck } from '../book/forms';
import type { Book } from '../book';
import { Box, KV, Seg, SpecTable, numIn, p4, pct3, signed, won0 } from './parts';

/* ---------- 요약표 ---------- */
type Row = [string, (c: Cells) => number, string?];
const v = (c: Cells, k: string) => c[k] ?? 0, dir = (c: Cells) => v(c, 'A') + v(c, 'dl') + v(c, 'exp'), ins = (c: Cells) => INS.reduce((z, k) => z + v(c, k), 0);
const after = (c: Cells) => v(c, 'H') - v(c, 'D') - v(c, 'gen') - v(c, 'profit') - v(c, 'tech') - v(c, 'waste');
const R: Row[] = [['재료비', (c) => v(c, 'A')], ['직접노무비', (c) => v(c, 'dl')], ['산출경비', (c) => v(c, 'exp')], ['직접공사비', dir, 'b'], ['간접노무비', (c) => v(c, 'il')], ['제경비', (c) => v(c, 'C') - v(c, 'exp')], ['순공사원가', (c) => v(c, 'D'), 'b'], ['일반관리비', (c) => v(c, 'gen')], ['이윤', (c) => v(c, 'profit')], ['기술사용료', (c) => v(c, 'tech')], ['폐기물처리비', (c) => v(c, 'waste')], ['기타 비목', after], ['총원가', (c) => v(c, 'H'), 'b'], ['부가가치세', (c) => v(c, 'vat')], ['도급액', (c) => v(c, 'J'), 'j'], ['관급자재대', (c) => v(c, 'supplied')], ['총공사비', (c) => v(c, 'L'), 'b']];
const R2: Row[] = [['직접공사비', dir, 'b'], ['간접노무비', (c) => v(c, 'il')], ['보험 및 안전', ins], ['환경보전비', (c) => v(c, 'env')], ['기타경비', (c) => v(c, 'C') - v(c, 'exp') - ins(c) - v(c, 'env')], ['순공사원가', (c) => v(c, 'D'), 'b'], ['일반관리비', (c) => v(c, 'gen')], ['이윤', (c) => v(c, 'profit')], ['기술사용료', (c) => v(c, 'tech')], ['폐기물처리비', (c) => v(c, 'waste')], ['공급가액', (c) => v(c, 'H'), 'b'], ['부가세', (c) => v(c, 'vat')], ['총공사비', (c) => v(c, 'J'), 'j']];

export function Summary({ bk }: { bk: string }) {
  const { s, model: m } = useStore(), st = cellsOf(m.start.cost), n = Number(bk.replace(/\D/g, '')), ci = changeAt(s, bk), nx = /^(d?cmp|sub|dir)/.test(bk);
  const left: Cells = nx && bk === 'dir' ? Object.fromEntries([...new Set([...Object.keys(st), ...Object.keys(m.T)])].map((k) => [k, v(st, k) - v(m.T, k)])) : {};
  const cols: [string, Cells][] = bk === 'dir' ? [['도급액', st], ['직접시공', left], ['하도급대상', m.T]] : nx ? bk.startsWith('dcmp') ? [['도급액', st], ['대상 (설계)', m.subs[n].P], ['대상 (도급)', m.subs[n].T], ['하도급', m.subs[n].S]] : [['도급액', st], ['하도급대상', m.subs[n].T], ['하도급', m.subs[n].S]]
    : bk === 'design' || bk === 'start' ? [['설계', cellsOf(m.design.cost)], ['도급', st]] : bk === 'end' ? [['변경', cellsOf(m.change.cost)], ['준공', cellsOf(m.end.cost)]]
      : ci >= 0 ? [ci ? [m.past[ci - 1].co.name, cellsOf(m.past[ci - 1].cost)] : ['도급', st], [m.past.length ? changeName(s, bk) : '변경', cellsOf((m.past[ci] ?? m.change).cost)]]
      : [['도급', st], bk.startsWith('phase') ? [s.phases[n].name, cellsOf(m.phases[n].cost)] : [`${n + 1}회 기성`, cellsOf(m.rounds[n].cost)]];
  const rows = (nx ? R2 : R).filter(([t, f]) => t !== '기타 비목' || cols.some(([, c]) => f(c)));
  return <table className="smt" aria-label="공사금액 요약표"><colgroup><col style={{ width: nx ? '28%' : '32%' }} /></colgroup><thead><tr><th scope="col">비목</th>{cols.map(([t]) => <th key={t} scope="col">{t}</th>)}</tr></thead><tbody>{rows.map(([t, f, k]) => <tr key={t} className={k}><th scope="row">{t}</th>{cols.map(([n2, c]) => <td key={n2}>{won0(f(c))}</td>)}</tr>)}</tbody></table>;
}
export function Totals() {
  const { s, model: m } = useStore(), last = m.rounds.length - 1, g = cumRate(m, last), c = changeCount(s, m), dj = s.changeConfirmed || c.changed + c.removed + c.added ? m.change.cost.total - m.start.cost.total : 0;
  return <div className="card"><KV k="낙찰률" v={`${p4(s.bidRate)}%`} /><KV k="하도급액" v={won0(m.S.J)} b /><KV k="하도급률" v={pct3(m.S.J, m.T.J) || '없음'} /><KV k="변경 증감" v={signed(dj)} /><KV k="누계 기성" v={won0(g.cum)} /><KV k="기성률" v={g.all ? `${((g.cum / g.all) * 100).toFixed(1)}%` : '없음'} b /><small>하도급액과 변경 증감은 부가세 포함, 누계 기성과 기성률은 직접공사비 기준입니다.</small></div>;
}

/* ---------- 하도급 조건 ---------- */
export function SubCond({ i, des, onPick, onAdd, onXls }: { i: number; /** 설계가 대비 */ des?: boolean; onPick: (i: number) => void; onAdd: () => void; onXls: () => void }) {
  const { s, set, setWork, model: m } = useStore(), sub = s.subs[i], x = m.subs[i], [edit, setEdit] = useState(!sub?.trade);
  if (!sub || !x) return null;
  const w = subx(m.w, sub.id), up = (p: Partial<typeof sub>) => set((st) => ({ ...st, subs: st.subs.map((q) => (q.id === sub.id ? { ...q, ...p } : q)) })), upx = (p: Partial<typeof SUBX0>) => setWork((y) => ({ subx: { ...y.subx, [sub.id]: { ...subx(y, sub.id), ...p } } }));
  const toggle = (ids: string[], on: boolean) => { const a = new Set(x.has); ids.forEach((id) => (on ? a.add(id) : a.delete(id))); up({ pick: [...a] }); };
  const B = (c: Cells) => (c.dl ?? 0) + (c.il ?? 0), all = m.start.cost.get('B'), dl = all - B(m.T);
  return <section className="card" aria-label="하도급 조건"><div className="row"><h2>하도급 조건</h2><button type="button" className="lnk" onClick={onAdd}>+ 하도급사 추가</button></div>
    <div role="group" aria-label="하도급사" className="sgr">{s.subs.map((q, k) => <button key={q.id} type="button" aria-pressed={k === i} className={'vt' + (k === i ? ' on' : '')} onClick={() => onPick(k)}>{q.vendor || '이름 없음'}</button>)}</div>
    <button type="button" className="lnk" aria-expanded={edit} style={{ alignSelf: 'flex-start' }} onClick={() => setEdit(!edit)}>{edit ? '업체 정보 닫기' : '업체 정보 고치기'}</button>
    {edit && <div className="inf" style={{ gridTemplateColumns: '1fr 1fr' }}>{([['하도급사', sub.vendor, (t) => up({ vendor: t })], ['공종 (특허)', sub.trade, (t) => up({ trade: t })], ['주소', w.addr, (t) => upx({ addr: t })], ['대표이사', w.rep, (t) => upx({ rep: t })]] as [string, string, (t: string) => void][]).map(([t, val, f]) => <label key={t} className="nl">{t}<Box text className="dt" value={val} onSave={(y) => f(y.trim())} /></label>)}
      <button type="button" className="ob sm" style={{ gridColumn: '1/-1', justifySelf: 'start', color: '#B3261E' }} onClick={() => { if (x.has.size) { up({ pick: [] }); return; } set((st) => ({ ...st, subs: st.subs.filter((q) => q.id !== sub.id) })); onPick(0); }}>{x.has.size ? '고른 공종 모두 빼기' : '이 하도급사 빼기'}</button></div>}
    <label className="row">하도급률<span style={{ display: 'flex', alignItems: 'center', gap: 6 }}><Box className="dt" style={{ width: 84, textAlign: 'right' }} value={p4(sub.rate)} onSave={(t) => { const r = numIn(t); if (r && r <= 100) up({ rate: +(r / 100).toFixed(8) }); }} />%</span></label>
    <div className="nl"><span>하도급할 공종</span><div className="pks">{mainRows(m.start.sheet).filter((r) => !r.line.memo).map((r) => {
      const l = r.line, leaf = l.children ? flatten(l.children).map((q) => q.line).filter((q) => !q.children) : [l], of = (id: string) => m.vendorOf.get(id), free = leaf.filter((q) => of(q.id) === undefined || of(q.id) === i), on = free.length > 0 && free.every((q) => of(q.id) === i), some = !on && free.some((q) => of(q.id) === i), o = of(l.id);
      return <button key={l.id} type="button" aria-pressed={some ? 'mixed' : on} disabled={!free.length} className={l.children ? 'g' : ''} style={{ paddingLeft: 8 + r.depth * 16 }} onClick={() => toggle(free.map((q) => q.id), !on)}><i aria-hidden="true" className={on ? 'on' : ''} style={some ? { color: '#0E5A5F' } : undefined}>{on ? '✓' : some ? '−' : ''}</i><span>{l.name}</span>{o !== undefined && o !== i && <small>{s.subs[o].vendor}</small>}</button>;
    })}</div></div>
    <div className="nl"><span>하도급대상액 단수조정</span>
      <div style={{ display: 'flex', flexDirection: 'column', gap: 6, marginBottom: 6 }}><KV k="도급 이윤 단수조정" v={signed(m.start.cost.adj)} /><KV k="순공사원가 비율" v={pct3(x.T.D, m.start.cost.get('D')) || '0%'} /><KV k="하도급대상 이윤에 반영" v={signed(x.T.part)} /></div></div>
    <label className="row">하도급대상액 맞추기<Box className="dt" style={{ width: 130, textAlign: 'right' }} digits="int" label="하도급대상액 맞추기 (부가세 포함)" placeholder={x.goal ? '' : won0(x.T.J)} value={w.goal ? won0(w.goal) : ''} onSave={(t) => { const v = numIn(t); upx({ goal: v ? Math.trunc(v) : null }); }} /></label>
    <span className="mut">{w.goal ? `적은 금액에 맞추고 차이 ${signed(x.T.adj)}원은 하도급대상 이윤에서 정리합니다. 비우면 계산한 금액으로 돌아갑니다.` : '부가세 포함 금액을 적으면 그 금액에 맞추고, 차이는 이윤에서 정리합니다.'}</span>
    <label className="row">하도급액 맞추기<Box className="dt" style={{ width: 130, textAlign: 'right' }} digits="int" label="하도급액 맞추기 (부가세 포함)" placeholder={x.goalS ? '' : won0(x.S.J)} value={w.goalS ? won0(w.goalS) : ''} onSave={(t) => { const v = numIn(t); upx({ goalS: v ? Math.trunc(v) : null }); }} /></label>
    {x.T.J > 0 && <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}><KV k="하도급대상 이윤 × 하도급률" v={won0(x.S.profit - x.S.adj)} /><KV k="하도급 이윤 단수조정" v={signed(x.S.adj)} /><KV k="하도급 이윤" v={won0(x.S.profit)} b /></div>}
    <span className="mut">{w.goalS ? '적은 금액에 맞추고 차이는 하도급 이윤에서 정리합니다. 비우면 10만원 단위로 정리합니다.' : '부가세 포함 금액을 적으면 그 금액에 맞추고, 차이는 하도급 이윤에서 정리합니다.'}</span>
    {w.goalS && x.T.J > 0 && (x.low || x.S.J > x.T.J) && <span role="alert" style={{ color: '#B3261E', fontSize: 13 }}>{x.low ? '하도급대상액의 82%보다 적습니다.' : '하도급대상액보다 많습니다.'}</span>}
    <div className="nl"><span>대상액 끝수 버림 (공급가액)</span><Seg label="대상액 끝수 버림" disabled={!!w.goal} value={w.trunc} cls="ob sm" opts={[[1, '안 버림'], [1000, '천원'], [10000, '만원'], [1000000, '백만원']]} onPick={(t) => upx({ trunc: t })} /><span className="mut">하도급액: {!x.T.J ? '공종을 고르면 계산합니다' : x.goalS ? '적은 금액에 맞춤' : x.up ? '10만원 단위 절상 (버리면 82% 미만)' : '10만원 아래 절사'}</span></div>
    <div style={{ borderTop: '1px solid #DDE2DF', paddingTop: 10, display: 'flex', flexDirection: 'column', gap: 6 }}><KV k="하도급대상액" v={won0(x.T.J)} /><KV k="하도급액" v={won0(x.S.J)} b /><KV k={des ? '도급 대비 하도급률' : '실제 하도급률'} v={pct3(x.S.J, x.T.J) || '0%'} />{des && <><KV k="하도급대상액 (설계)" v={won0(x.P.J)} /><KV k="설계가 대비 하도급률" v={pct3(x.S.J, x.P.J) || '0%'} b /></>}<KV k="직접시공 노무비" v={won0(dl)} /><KV k="총 노무비 대비" v={pct3(dl, all)} b /></div>
    <div className="row"><span>이 하도급 상태</span><Seg label="하도급 상태" cls="ob sm" value={sub.confirmed} opts={[[false, '작성 중'], [true, '완료']]} onPick={(c) => up({ confirmed: c })} /></div>
    <button type="button" className="ob" onClick={onXls}>세 내역서 엑셀로 받기</button></section>;
}

/* ---------- 표지 ---------- */
const monthText = (t: string) => { const s = t.trim(), d = /^\d{6}(\d\d)?$/.test(s) ? [s.slice(0, 4), s.slice(4, 6)] : s.match(/\d+/g) ?? [], y = Number(d[0]), m = Number(d[1]), Y = y < 100 ? 2000 + y : y; return d.length >= 2 && Y > 1999 && Y < 2100 && m > 0 && m < 13 ? `${Y}년 ${m}월` : t; };
export const dayText = (t: string) => { const s = t.trim(), d = /^\d{8}$/.test(s) ? [s.slice(0, 4), s.slice(4, 6), s.slice(6)] : s.match(/\d+/g) ?? [], [y, m, q] = d.map(Number), Y = y < 100 ? 2000 + y : y; return d.length === 3 && Y > 1999 && Y < 2100 && m > 0 && m < 13 && q > 0 && q < 32 ? `${Y}년 ${m}월 ${q}일` : t; };
export function CoverPage({ book, bk, onInfo }: { book: Book; bk: string; onInfo: () => void }) {
  const { s, setWork } = useStore(), c: Cover = coverOf(book, bk), T = (x: { v?: unknown }, t: string) => (x.v ? String(x.v) : <span style={{ color: '#B3261E', fontWeight: 400, letterSpacing: 0 }}>{t} 미입력</span>), lack = [c.to, c.from, c.addr, c.rep].some((x) => !x.v);
  return <div className="cvw"><article className="cvp" aria-label="내역서 표지"><header><h3><button type="button" className="cvnm" title="공사 정보에서 현장명 고치기" onClick={onInfo}>{siteName(s.info.name) || <span style={{ color: '#B3261E' }}>현장명 미입력</span>}</button></h3><p>{c.kind}</p></header>
    {c.table ? <table className="cvt"><thead><tr>{CLAIM_HEAD.map((t) => <th key={t} scope="col">{t}</th>)}</tr></thead><tbody>{c.table.map((r) => <tr key={r.n}><th scope="row">{r.n}</th>{r.v.map((x, i) => <td key={i} className={i === 2 ? 'now' : ''}>{i === 4 ? rateText(x.v) : x.v ? won0(x.v) : '-'}</td>)}</tr>)}</tbody></table>
      : <dl>{c.rows.map((r) => <div key={r.n} className={r.main ? 'm' : ''}><dt>{r.n}</dt><dd className="h">{r.pct ? '' : r.v ? `일금 ${han(r.v)}원정` : '-'}</dd><dd className="w">{!r.v ? '-' : r.pct ? `${(r.v * 100).toFixed(3)}%` : `₩${won0(r.v)}`}</dd></div>)}</dl>}
    <Box text className="cvd" label="제출년월" placeholder="제출년월" value={c.date} onSave={(t) => setWork((w) => ({ covers: { ...w.covers, [c.key]: monthText(t) } }))} />
    <footer><div className="to"><b>{T(c.to, c.role === '하도급사' ? '도급사' : '발주처')}</b> 귀하</div><div className="fr"><span>{c.role}</span><div><p>{T(c.addr, '주소')}</p><p className="co">{T(c.from, '회사명')}</p><p>대표이사 <b>{T(c.rep, '이름')}</b> <i>(인)</i></p></div></div></footer></article>
    <p className="cvn">제출년월은 눌러서 고칠 수 있습니다 (예: 202612). {lack ? '빠진 정보는 ' : '현장명, 주소, 대표자는 '}{c.role === '하도급사' ? '오른쪽 하도급 조건의 업체 정보' : <button type="button" className="lnk" onClick={onInfo}>공사 정보</button>}에서 {lack ? '넣으세요.' : '고칩니다.'}</p></div>;
}

/* ---------- 공사 정보 ---------- */
export function InfoPanel({ onClose }: { onClose: () => void }) {
  const { s, set, setWork, model: m } = useStore(), o = m.w.org, org = (p: Partial<Work['org']>) => setWork((w) => ({ org: { ...w.org, ...p } })), info = (p: Partial<typeof s.info>) => set((st) => ({ ...st, info: { ...st.info, ...p } }));
  const F: [string, string, (t: string) => void, string?][] = [['공사명', s.info.name, (t) => t && info({ name: t })], ['발주처', s.info.client, (t) => info({ client: t })], ['발주처 주소', o.clientAddr, (t) => org({ clientAddr: t })], ['공종', s.info.kind, (t) => info({ kind: t })], ['도급사', o.main, (t) => org({ main: t })], ['도급사 주소', o.addr, (t) => org({ addr: t })], ['대표이사', o.rep, (t) => org({ rep: t })], ['현장소재지', o.site, (t) => org({ site: t })]];
  return <section className="fxp" aria-label="공사 정보"><h3>공사 정보</h3><p>표지와 직접시공계획서, 엑셀, PDF에 들어갑니다. 계약서 등록은 나중에 연결합니다.</p><div className="inf">{F.map(([t, val, f]) => <label key={t} className="nl">{t}<Box text className="dt" value={val} onSave={(x) => f(x.trim())} /></label>)}
    {([['착공일', 'begin'], ['준공예정일', 'end']] as const).map(([t, k]) => <label key={k} className="nl">{t}<input type="date" className="dt" value={o[k]} onChange={(e) => org({ [k]: e.target.value })} /></label>)}</div><div className="fxf"><button type="button" className="ob" onClick={onClose}>닫기</button></div></section>;
}

/* ---------- 직접시공계획서 ---------- */
export function PlanPage({ book, onInfo, children }: { book: Book; onInfo: () => void; children?: ReactNode }) {
  const { setWork, model: m } = useStore(), b = book.get('plan'), ed = (b.more?.edits ?? {}) as Record<string, 'a' | 'b' | 'c' | 'd'>, chk = b.more?.check as PlanCheck, p = m.w.plan, put = (x: Partial<Work['plan']>) => setWork((w) => ({ plan: { ...w.plan, ...x } }));
  return <div><div style={{ maxWidth: 900, margin: '0 auto', padding: '20px 24px 0' }}><div className="pinf"><div><b>발주자, 수급인 정보</b><span className="mut">상호, 대표자, 주소, 현장소재지</span><button type="button" className="ob" onClick={onInfo}>공사 정보 고치기</button></div>
    <div><b>공사종류</b><Box text className="dt" style={{ maxWidth: 'none', width: 170, textAlign: 'left' }} label="공사종류" value={p.k1.replace(/\n/g, ', ')} onSave={(t) => put({ k1: t.replace(/,\s*/g, '\n') })} /><Box text className="dt" style={{ textAlign: 'left' }} label="공종그룹종류" placeholder="공종그룹종류" value={p.k2} onSave={(t) => put({ k2: t })} /><Box text className="dt" style={{ textAlign: 'left' }} label="세부공사종류" placeholder="세부공사종류" value={p.k3} onSave={(t) => put({ k3: t })} /></div>
    <div><b>발주자 구분, 도급방법</b><Seg label="발주자 구분" value={p.pub} opts={[[true, '공공기관'], [false, '민간']]} onPick={(t) => put({ pub: t })} /><Seg label="도급방법" value={p.joint} opts={[[false, '단독도급'], [true, '공동도급']]} onPick={(t) => put({ joint: t })} /></div>
    <div><b>노무비 확인</b>{chk.ok ? <span className="g">일치</span> : <span className="x">불일치</span>}<span>{chk.ok ? `도급 원가계산서와 직접시공계획의 총 노무비가 ${won0(chk.rows[2].a)}원으로 같습니다` : '도급 원가계산서와 직접시공계획의 노무비가 다릅니다'}</span></div></div>
    {!chk.ok && <div role="alert" className="er"><b>오류: 노무비가 일치하지 않습니다</b><table aria-label="노무비 비교"><thead><tr>{['구분', '도급 원가계산서', '직접시공계획', '차이'].map((t) => <th key={t} scope="col">{t}</th>)}</tr></thead><tbody>{chk.rows.map((r) => <tr key={r.n} className={r.a === r.b ? '' : 'x'}><th scope="row">{r.n}</th><td>{won0(r.a)}</td><td>{won0(r.b)}</td><td>{signed(r.b - r.a)}</td></tr>)}</tbody></table></div>}{children}</div>
    <SpecTable spec={b.spec} label="직접시공계획서" cell={(c, r) => { const k = ed[`${r.R},${c.C}`]; return k ? <Box text className="dt" label={{ a: '계약일', b: '착공일', c: '준공예정일', d: '통보일' }[k]} placeholder="예: 20260302" value={p[k]} onSave={(t) => put({ [k]: dayText(t) })} /> : undefined; }} /></div>;
}
