// 확정(비밀번호) · 확정 기록 · 기성의 기준 내역서 고르기
import { useState, type ReactNode } from 'react';
import { reauth } from '../auth';
import { baseDoc, changeCount, lackOf, overOf } from '../model/model';
import { baseName } from '../model/past';
import { useStore } from '../store';
import { isAdmin, log, me, newLock, tryPin } from './lock';
import { fmt, signed, won0 } from './parts';

const Pin = ({ label, value, onChange, onEnter, auto }: { label: string; value: string; onChange: (v: string) => void; onEnter: () => void; auto?: boolean }) =>
  <label className="nl">{label}<input className="dt pin" type="password" inputMode="numeric" autoComplete="off" maxLength={4} autoFocus={auto} value={value} onChange={(e) => onChange(e.target.value.replace(/\D/g, '').slice(0, 4))} onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); onEnter(); } }} /></label>;

export function FixPanel({ onClose }: { onClose: () => void }) {
  const { s, set, setWork, model: m, toast } = useStore(), { w } = m, lock = s.changeConfirmed;
  const [step, setStep] = useState<'main' | 'auth' | 'new'>('main'), [p1, setP1] = useState(''), [p2, setP2] = useState(''), [msg, setMsg] = useState(''), [done, setDone] = useState(''), [au, setAu] = useState(''), [busy, setBusy] = useState(false);
  const name = s.change.name, clr = () => { setP1(''); setP2(''); setMsg(''); };
  const frame = (title: string, desc: string, body: ReactNode) => <section className="fxp" aria-label={title}><h3>{title}</h3><p>{desc}</p>{body}</section>;
  const close = <button type="button" className="ob" onClick={onClose}>{step === 'main' ? '취소' : '닫기'}</button>;
  const two = (ok: () => void, lab: string) => <div className="fxf"><Pin auto label="비밀번호 (숫자 4자리)" value={p1} onChange={(v) => { setP1(v); setMsg(''); }} onEnter={ok} /><Pin label="비밀번호 한 번 더" value={p2} onChange={(v) => { setP2(v); setMsg(''); }} onEnter={ok} /><button type="button" className="put" disabled={p1.length !== 4 || p2.length !== 4} onClick={ok}>{lab}</button>{close}<span role="status" className="fxm">{msg}</span></div>;
  const same = () => { if (p1.length !== 4 || p2.length !== 4) return false; if (p1 !== p2) { setP2(''); setMsg('두 비밀번호가 서로 다릅니다'); return false; } return true; };

  if (!lock) {
    const lack = lackOf(m), c = changeCount(s, m), j0 = m.prev.cost.total, j1 = m.change.cost.total;
    const go = () => { if (lack.length || !same()) return; set((st) => ({ ...st, changeConfirmed: true, work: { ...w, lock: newLock(p1), tries: { n: 0, until: 0 }, log: log(w, m.past.length ? `${name} 확정` : '확정') } })); toast(`${name}을(를) 확정했습니다. 준공내역서를 만들 수 있습니다`); onClose(); };
    return frame(`${name} 확정`, '확정하면 수정이 잠기고, 변경 내용이 준공내역서로 넘어갑니다. 비밀번호는 확정을 풀 때 필요합니다.', <>
      <div className="fxs">{[[m.past.length ? `당초(${m.past[m.past.length - 1].co.name}) 도급액` : '당초 도급액', won0(j0)], ['변경 도급액', won0(j1)], ['증감', signed(j1 - j0)], ['바뀐 항목', `${c.changed}개`], ['신규', `${c.added}개`], ['삭제', `${c.removed}개`]].map(([t, v]) => <span key={t}>{t} <b>{v}</b></span>)}</div>
      {lack.length ? <><div role="alert" className="fxe"><b>신규 항목에 빈칸이 있어 확정할 수 없습니다</b>{lack.map((x, i) => <span key={i}>{x.n}: {x.m.join(', ')}</span>)}</div><div className="fxf">{close}</div></> : two(go, '확정하기')}</>);
  }
  const use = m.rounds.map((r, i) => (r.base === 'change' ? s.rounds[i].name : '')).filter(Boolean);
  if (step === 'main' && use.length) return frame(`${name} 확정 풀기`, `기성 ${use.join(', ')}에서 이 내역서를 기준으로 쓰고 있어 풀 수 없습니다. 먼저 그 회차의 기준을 바꿔 주세요.`, <div className="fxf"><button type="button" className="ob" onClick={onClose}>닫기</button></div>);
  const unlock = () => {
    if (w.lock && p1.length !== 4) return;
    const r = tryPin(w, p1);
    if (!r.ok) { setP1(''); setMsg(r.msg); setWork((x) => ({ tries: r.tries, ...(r.tries.until ? { log: log(x, '비밀번호 5번 틀림') } : {}) })); return; }
    set((st) => ({ ...st, changeConfirmed: false, work: { ...w, lock: null, tries: r.tries, log: log(w, m.past.length ? `${name} 확정 풀기` : '확정 풀기') } })); toast('확정을 풀었습니다. 준공내역서는 다시 미작성이 됩니다'); onClose();
  };
  if (step === 'main') return frame(`${name} 확정 풀기`, '확정할 때 정한 비밀번호를 넣으세요. 확정을 풀면 준공내역서는 다시 미작성이 됩니다.', <>
    <div className="fxf">{w.lock ? <Pin auto label="비밀번호 (숫자 4자리)" value={p1} onChange={(v) => { setP1(v); setMsg(''); }} onEnter={unlock} /> : <span>예전에 비밀번호 없이 확정한 내역서입니다.</span>}<button type="button" className="put" disabled={!!w.lock && p1.length !== 4} onClick={unlock}>확정 풀기</button>{close}<span role="status" className="fxm">{msg}</span></div>
    {w.lock && <div className="fxf"><button type="button" className="lnk" onClick={() => { clr(); setDone(''); setStep('auth'); }}>비밀번호를 잊었습니다</button><span role="status" className="okm">{done}</span></div>}</>);
  const who = w.lock?.by ?? '', mine = me() === who, adm = isAdmin();
  if (step === 'auth') {
    if (!mine && !adm) return frame('비밀번호 재설정: 본인 확인', `이 내역서는 ${who} 계정이 확정했습니다. 확정한 사용자나 관리자만 비밀번호를 재설정할 수 있습니다.`, <div className="fxf">{close}</div>);
    const pass = async () => {
      if (!au || busy) return;
      setBusy(true); const e = await reauth(au); setBusy(false); setAu('');
      if (e) setMsg(e); else { clr(); setStep('new'); }
    };
    return frame('비밀번호 재설정: 본인 확인', mine ? '확정한 사용자 본인인지 확인합니다. 지금 로그인한 계정의 비밀번호를 넣으세요.' : `${who} 계정이 확정한 내역서입니다. 관리자 계정의 비밀번호로 다시 확인하면 재설정할 수 있고, 관리자가 바꾼 것으로 기록됩니다.`,
      <div className="fxf"><label className="nl">{`${me()} 로그인 비밀번호`}<input autoFocus className="dt" style={{ width: 260, maxWidth: 'none', textAlign: 'left' }} type={'password'} autoComplete={'current-password'} value={au} onChange={(e) => { setAu(e.target.value); setMsg(''); }} onKeyDown={(e) => { if (e.key === 'Enter') pass(); }} /></label><button type="button" className="put" disabled={!au || busy} onClick={pass}>{busy ? '확인 중' : '확인'}</button>{close}<span role="status" className="fxm">{msg}</span></div>);
  }
  return frame('비밀번호 재설정: 새 비밀번호', '새 비밀번호를 정하세요. 내역서는 확정된 상태로 남고, 바꾼 사람과 시각이 기록됩니다.', two(() => { if (!same()) return; const by = mine ? me() : who; setWork((x) => ({ lock: newLock(p1, by), tries: { n: 0, until: 0 }, log: log(x, mine ? '비밀번호 재설정' : '비밀번호 재설정 (관리자)') })); clr(); setDone('새 비밀번호로 바꿨습니다'); setStep('main'); }, '비밀번호 바꾸기'));
}

export function LogPanel() {
  const { model: m } = useStore();
  return <section className="fxp" aria-label="확정 기록"><h3>확정 기록</h3><p>고치거나 지울 수 없습니다. 비밀번호 숫자는 남기지 않습니다.</p><div style={{ maxHeight: 180, overflow: 'auto' }}><table className="sp" aria-label="확정 기록" style={{ maxWidth: 560 }}><thead><tr>{['시각', '사용자', '한 일'].map((t) => <th key={t} scope="col">{t}</th>)}</tr></thead><tbody>{m.w.log.map((x, i) => <tr key={i}><td className="cn">{x.at}</td><td className="cn">{x.who}</td><td className="cn">{x.what}</td></tr>)}</tbody></table></div></section>;
}

/** 기성 회차가 불러올 내역서 고르기. k 가 지금 회차 수와 같으면 새 회차 */
export function BasePanel({ k, onDone, onClose }: { k: number; onDone: (k: number) => void; onClose: () => void }) {
  const { s, set, model: m } = useStore(), nw = !s.progressOn || k >= s.rounds.length, prev = k - 1;
  const cur = nw ? (prev >= 0 && s.progressOn ? m.w.base[prev] ?? 'start' : '') : m.w.base[k] ?? 'start';
  const [sel, setSel] = useState(''), [ok, setOk] = useState(false);
  const J = (b: string) => baseDoc(m, b).cost.total, st = J('start');
  const NM = (b: string) => baseName(s, b);
  const list: [string, string, boolean][] = [['start', '변경계약 전이면 이것을 고릅니다', false], ...m.past.map((x, i): [string, string, boolean] => [`chg${i}`, `확정, ${m.past[i + 1]?.co.name ?? s.change.name} 계약 전이면 고릅니다`, false]), ['change', s.changeConfirmed ? '확정, 변경계약을 했을 때 고릅니다' : '아직 확정 전이라 고를 수 없습니다', !s.changeConfirmed], ...m.phases.map((_, i): [string, string, boolean] => [`phase${i}`, s.phases[i].status === '계약' ? '계약, 차수별로 청구할 때 고릅니다' : '아직 계약 전이라 고를 수 없습니다', s.phases[i].status !== '계약'])];
  const upto = nw ? k - 1 : k, isP = sel.startsWith('phase'), past = sel && s.progressOn ? Array.from({ length: upto + 1 }, (_, i) => i).filter((i) => !isP || (i === k ? sel : m.w.base[i] ?? 'start') === sel) : [], skip = sel && isP ? Array.from({ length: k }, (_, i) => i).filter((i) => (m.w.base[i] ?? 'start') !== sel).map((i) => s.rounds[i].name) : [];
  const cum = past.reduce((z, i) => z + (m.rounds[i]?.cost.total ?? 0), 0), over = sel && s.progressOn ? overOf(s, m, sel) : [], title = `제${k + 1}회`;
  const go = () => {
    if (!sel || !ok) return;
    // 변경이 여러 번이면 새 회차는 순서의 맨 뒤로: 마지막 변경을 쓰는 중이면 그 앞, 확정했으면 준공 앞
    const key = `round${k}`, order = [...m.w.order]; if (nw && m.past.length && order.length && !order.includes(key)) { const i = order.indexOf(s.changeConfirmed ? 'end' : 'change'); order.splice(Math.max(i < 0 ? order.length : i, order.reduce((z, q, j) => (q.startsWith('round') ? j + 1 : z), 0)), 0, key); }
    set((x) => ({ ...x, progressOn: true, rounds: !x.progressOn && x.rounds.length ? x.rounds.slice(0, 1) : nw ? [...x.rounds, { name: title, status: '작성 중' }] : x.rounds, work: { ...m.w, order, base: { ...m.w.base, [k]: sel } } }));
    onDone(k);
  };
  return <div className="bpw"><section className="bp" aria-label="기준 내역서 고르기"><h2>기성내역서 {title}: 불러올 내역서 확인</h2><p>지금 <b>계약되어 있는</b> 내역서를 고르세요. 변경계약을 아직 하지 않았다면 도급내역서로 기성을 작성합니다.</p>
    <div role="group" aria-label="불러올 내역서" className="bpl">{list.map(([b, d, off]) => <button key={b} type="button" aria-pressed={sel === b} disabled={off} className={'bi' + (sel === b ? ' on' : '')} onClick={() => { setSel(b); setOk(false); }}><span className="r" aria-hidden="true">{sel === b ? '●' : ''}</span><span className="n"><b>{NM(b)}</b><span>{d}{b === cur ? (nw ? ` (${s.rounds[prev]?.name ?? ''} 기준)` : ' (지금 기준)') : ''}</span></span><span className="v"><b>{won0(J(b))}원</b><span>{b === 'start' ? '도급액' : /^ch/.test(b) ? `도급액, 당초보다 ${signed(J(b) - st)}` : '차수 계약금액'}</span></span></button>)}</div>
    {sel && <><table className="sp bpt" aria-label="불러올 내역서 확인"><thead><tr><th scope="col">부가세 포함 금액</th><th scope="col">금액</th></tr></thead><tbody>{([['고른 내역서', J(sel)], [`${nw ? '지난' : '이번'} 회차까지 누계 기성${isP ? ` (${NM(sel)} 기준만)` : ''}`, cum], ['남은 금액', J(sel) - cum]] as const).map(([t, v]) => <tr key={t}><td>{t}</td><td className="rt">{won0(v)}</td></tr>)}</tbody></table>
      {cur && sel !== cur && <div className="fxw">{nw ? `${s.rounds[prev].name}는 ` : '지금 기준은 '}{NM(cur)}{nw ? ' 기준입니다. ' : '입니다. '}{NM(sel)}로 바꾸면 계약 수량이 달라집니다.{skip.length > 0 && ` ${skip.join(', ')}는 다른 내역서 기준이라 누계에 넣지 않습니다. 같은 물량을 두 번 청구하지 않는지 확인하세요.`}</div>}
      {over.length > 0 && <div role="alert" className="fxe"><b>이미 청구한 누계 수량이 고른 내역서보다 많은 항목 {over.length}개</b>{over.slice(0, 6).map((x, i) => <span key={i}>{x.n}: 누계 {fmt(x.a, '0')}, 고른 내역서 {fmt(x.b, '0')}</span>)}</div>}
      <button type="button" role="checkbox" aria-checked={ok} className={'ck' + (ok ? ' on' : '')} onClick={() => setOk(!ok)}><span className="r" aria-hidden="true">{ok ? '✓' : ''}</span>{/^ch/.test(sel) ? `${NM(sel)}로 변경계약이 된 것을 확인했습니다` : `${NM(sel)}로 계약되어 있는 것을 확인했습니다`}</button></>}
    <div className="fxf"><button type="button" className="put" disabled={!sel || !ok} onClick={go}>{sel ? `${NM(sel)}로 ${nw ? `${title} 작성` : '기준 바꾸기'}` : '내역서를 먼저 고르세요'}</button><button type="button" className="ob" onClick={onClose}>취소</button></div></section></div>;
}
