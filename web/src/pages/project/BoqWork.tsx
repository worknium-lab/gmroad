// 공사서류 안에서 바로 고치는 내역서 (확정 시안 v12): 변경내역서(실정보고 · 설계변경) · 기성내역서 · 준공내역서. 고친 것은 내역서 화면과 같은 곳(boq_books)에 저장됨
import { useCallback, useEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useAuth } from '../../lib/auth';
import { loadBook, saveBook, tellDocs, trialBook } from '../../lib/boqBook';
import { saveBlob } from '../../lib/files';
import { won } from '../../lib/format';
import { argOf, BOOKS, bookSig } from '../../lib/forms/bookDocs';
import { useLicense } from '../../lib/license';
import { q, sb } from '../../lib/supabase';
import { ErrorBox, Loading, useLoad, useToast } from '../../lib/ui';
import NimestApp from '../../nimest/NimestApp';
import { docSheets, makeBook, ownSheets, printItems } from '../../nimest/book';
import { bookPdf } from '../../nimest/bookPdf';
import { buildModel, lackOf, overOf, type Model } from '../../nimest/model/model';
import { changeName } from '../../nimest/model/past';
import { fillWork } from '../../nimest/model/work';
import { dom } from '../../nimest/root';
import { migrate, type State } from '../../nimest/store';
import { docsOf, type BookDocs } from '../../nimest/summary';
import { bookBytes } from '../../nimest/xlsx';
import { withCommon } from './BoqDoc';
import type { Forms, Store } from './FormEdit';

const XLSX = 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';
/** 준공 정산의 서류 칸 → 서류함의 서류 */
const SLOT: Record<string, string> = { a1: 'finish.ins.social', a2: 'finish.ins.social', b1: 'finish.ins.social', c1: 'finish.ins.retire', c2: 'finish.ins.retire', d1: 'finish.ins.machine', e1: 'finish.ins.safety', f1: 'finish.ins.safety', g1: 'finish.waste' };
const slotOf = (s: State, k: string) => SLOT[k] ?? (fillWork(s.work).settle.items.find((x) => `x${x.id}` === k)?.key === 'subGuar' ? 'finish.ins.subbond' : '');
/** 서류함에 이미 올린 정산 서류를 정산 표의 빈 서류 칸에 이어 줌 */
function withPapers(s: State, of: (item: string) => string[]): State {
  const w = fillWork(s.work), files = { ...w.settle.files }; let on = false;
  for (const k of [...Object.keys(SLOT), ...w.settle.items.map((x) => `x${x.id}`)]) { const it = slotOf(s, k), l = it && !files[k]?.length ? of(it) : []; if (l.length) { files[k] = l; on = true; } }
  return on ? { ...s, work: { ...w, settle: { ...w.settle, files } } } : s;
}
/** 낼 때의 순서: 표지 · 총괄 · 내역서 · 원가계산서 · 나머지. 기성의 전회 · 누계 표는 화면에서만 봄 */
const sheetsOf = (doc: string, s: State, m: Model) => { const own = ownSheets(doc, { s, m }).filter((k) => !/\.(prev|cum)$/.test(k)), top = ['cover', 'sum', 'nae', 'cost'].map((t) => `${t}:${doc}`); return [...top, ...own.filter((k) => !top.includes(k))]; };
const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));
const sign = (n: number) => `${n > 0 ? '+' : n < 0 ? '−' : ''}${won(Math.abs(n))}`;

export default function BoqWork({ pid, item, f, store, next, onNext, onSaved, onCommon, papers, onPaper }: { pid: string; item: string; f: Forms; store: Store; next?: string; onNext: () => void; onSaved: () => Promise<void>; onCommon: () => void; /** 서류함에 올린 파일 이름 */ papers: (item: string) => string[]; onPaper: (item: string, files: File[]) => void }) {
  const b = BOOKS[item], c = f.c, nav = useNavigate(), toast = useToast(), { profile, session, guest, isAdmin } = useAuth(), lic = useLicense() as any;
  const ver = useRef(0), now = useRef<{ s: State; m: Model; docs: BookDocs } | null>(null), ctl = useRef<(() => Promise<boolean>) | null>(null), card = useRef<HTMLElement>(null);
  const { data, error } = useLoad(async () => {
    const [r, edit] = await Promise.all([loadBook(pid), guest ? true : q<boolean>(sb.rpc('can_boq_edit', { p: pid }))]); if (!r) throw new Error('내역서가 없습니다');
    const s0 = migrate(r.data), s = b.doc === 'end' ? withPapers(s0, papers) : s0, m = buildModel(s); ver.current = r.version; now.current = { s, m, docs: docsOf(s, m) };
    return { s, edit, start: b.doc === 'round' ? (s.progressOn ? `round${m.rounds.length - 1}` : 'round') : b.doc };
  }, [pid, item]);
  const [, show] = useState(0), [doc, setDoc] = useState(''), [busy, setBusy] = useState(''), [big, setBig] = useState(false);
  const arg = argOf(item, f.get, c), key = JSON.stringify([c.name, c.to, c.company, c.addr, c.ceo, arg]);
  const dress = useCallback((s: State, d: string) => withCommon(s, d, c, arg, undefined, false, { two: false, top: true, red: true }), [key]);      // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { if (!big) return; card.current?.focus(); const esc = (e: KeyboardEvent) => { if (e.key === 'Escape') setBig(false); }, o = document.body.style.overflow; window.addEventListener('keydown', esc); document.body.style.overflow = 'hidden'; return () => { window.removeEventListener('keydown', esc); document.body.style.overflow = o; }; }, [big]);
  if (error) return <ErrorBox msg={error} />;
  if (!data || !now.current) return <section className="card"><Loading /></section>;

  const ro = !data.edit || lic?.mode === 'readonly' || lic?.mode === 'blocked', x = now.current, i = Number(/\d+$/.exec(doc)?.[0] ?? 0), isRound = doc.startsWith('round') && !!x.m.rounds[i], last = !doc || (isRound ? i === x.m.rounds.length - 1 : !doc.startsWith('chg')), none = b.doc === 'round' && !isRound;
  const take = (s: State, m: Model) => { const docs = docsOf(s, m); now.current = { s, m, docs }; if (guest) trialBook[pid] = { data: s, docs, version: 1, source: '', updated_at: new Date().toISOString() }; tellDocs(pid, docs); };
  const label = isRound ? x.s.rounds[i].name : /^ch/.test(doc) ? changeName(x.s, doc) : '', chgDoc = doc.startsWith('chg') ? x.m.past[Number(doc.slice(3))] : x.m.change, before = doc.startsWith('chg') ? x.m.past[Number(doc.slice(3)) - 1] ?? x.m.start : x.m.prev;
  /** 적던 칸까지 반영한 지금 내역서 */
  const ready = async () => { (dom().activeElement as HTMLElement | null)?.blur?.(); await wait(380); return now.current!; };
  const run = async (k: string, fn: () => Promise<void>) => { setBusy(k); await wait(30); try { await fn(); } catch (e: any) { console.error(e); toast(e.message || '만들지 못했습니다'); } setBusy(''); };
  const make = async () => { const z = await ready(), s = dress(z.s, doc), m = buildModel(s), file = `${b.file}${label ? `_${label}` : ''}`; return { z, s, m, file, name: `${file} ${s.info.name}` }; };
  const pdfOf = ({ s, m, name }: Awaited<ReturnType<typeof make>>) => bookPdf(name, printItems(makeBook(s, m), sheetsOf(doc, s, m)));
  // 확인할 것
  const J = b.doc === 'end' ? x.m.change.cost.total : isRound ? x.m.rounds[i].contract.cost.total : before.cost.total, amt = Number(c.amount) || 0, baseN = b.doc === 'end' ? '변경내역서' : isRound ? '기준 내역서' : '당초 내역서';
  const off = !none && amt && amt !== J && !(b.doc === 'change' && amt === chgDoc.cost.total) ? `${baseN} ${won(J)}원이 공통 정보의 계약금액 ${won(amt)}원과 다릅니다.` : '';
  const blank = [!c.to && '받는 곳', !c.company && '회사', !c.ceo && '대표이사', !c.addr && '회사 주소'].filter(Boolean).join(', ');
  const ask = (z: typeof x): string[] => { if (isRound) { const o = overOf(z.s, z.m, z.m.rounds[i].base); return [!z.m.rounds[i].cost.total && '금회 수량이 아직 없습니다.', o.length > 0 && `누계가 계약 수량보다 많은 항목이 ${o.length}개 있습니다: ${o.slice(0, 3).map((y) => y.n).join(', ')}${o.length > 3 ? ' 등' : ''}`].filter(Boolean) as string[]; }
    if (b.doc === 'end') return z.m.end.left ? [`아직 확인하지 않은 정산 비목이 ${z.m.end.left}개 있습니다. 계약 금액 그대로 들어갑니다.`] : [];
    const l = doc === 'change' ? lackOf(z.m) : []; return [doc === 'change' && !z.docs.chg?.rows.length && '바뀐 항목이 없습니다.', l.length > 0 && `신규 항목 ${l.length}개에 빈칸이 있습니다: ${l.slice(0, 3).map((y) => y.n).join(', ')}`].filter(Boolean) as string[]; };
  const save = () => run('save', async () => {
    const t = await make(); if (guest) { toast('체험 계정이라 저장되지 않습니다. 다음 서류로 넘어갑니다.'); onNext(); return; }
    const say = [off, blank && `표지에 빈칸이 있습니다: ${blank}`, ...ask(t.z)].filter(Boolean); if (say.length && !confirm(say.join('\n') + '\n이대로 저장할까요?')) return;
    if (!ro && !(await ctl.current?.())) throw new Error('내역서를 저장하지 못해 서류함에 넣지 않았습니다. 화면을 새로 고친 뒤 다시 해 주세요');
    const id = await store(item, new File([await pdfOf(t)], t.file + '.pdf', { type: 'application/pdf' }), b.file + '.pdf');
    f.put(item, { ...f.val(item), _sig: last ? bookSig(t.z.docs, b, c, arg) : '', _doc: id }); await f.flush(); await onSaved(); toast('서류함에 저장했습니다'); onNext();
  });
  const pct = (a: number, t: number) => (t ? `${((a / t) * 100).toFixed(2)}%` : '-'), d1 = chgDoc.cost.total - before.cost.total, e = x.m.end;
  return <section ref={card} tabIndex={-1} className={'card bd-c' + (big ? ' big' : '')} aria-label={b.n}>
    <div className="bd-h">{none ? <h3>{b.n}</h3> : isRound ? <h3>{label} <b className="num">{won(x.m.rounds[i].cost.total)}원</b> <em>{b.doc === 'round' && `기준 도급액의 ${pct(x.m.rounds[i].cost.total, J)}`}</em></h3>
      : b.doc === 'end' ? <h3>{b.n} <b className="num">{won(e.cost.total)}원</b> {e.cost.total !== x.m.change.cost.total && <em className={e.cost.total < x.m.change.cost.total ? 'r' : ''}>변경 계약보다 {sign(e.cost.total - x.m.change.cost.total)}</em>}</h3>
        : <h3>{label || b.n} <b className="num">{won(before.cost.total)} → {won(chgDoc.cost.total)}원</b> {d1 !== 0 && <em className="r">{sign(d1)}</em>}</h3>}
      <button className="btn sm" onClick={() => nav(`/projects/${pid}/boq?doc=${doc || b.doc}`)}>내역서 화면으로</button><button className="btn sm" aria-pressed={big} onClick={() => setBig(!big)}>{big ? '원래 크기로' : '크게 보기'}</button></div>
    {(off || blank) && <div className="bd-w">{off && <span>{off} 어느 쪽이 맞는지 확인해 주세요.</span>}{blank && <span>표지에 빈칸이 있습니다: {blank}</span>}<button className="link" onClick={onCommon}>공통 정보 고치기 ›</button></div>}
    <div className="bd-b"><NimestApp first={data.s} ro={ro} guest={guest} user={{ name: profile?.name || profile?.username || '', email: session?.user.email || '', admin: isAdmin }} ctl={ctl}
      onSave={async (s, m) => { const docs = docsOf(s, m); ver.current = await saveBook(pid, ver.current, s, docs); tellDocs(pid, docs); }} onModel={(s, m) => { take(s, m); show((n) => n + 1); }}
      start={`doc=${data.start}&tab=${b.doc === 'end' && !ro ? 'fit' : 'main'}`} frame={{ tabs: b.tabs, bare: true, kinds: b.edit!.kinds, onDoc: setDoc, dress, onInfo: onCommon, onPaper: (k, l) => { const it = slotOf(now.current!.s, k); if (it && !guest) onPaper(it, l); } }} /></div>
    <div className="bd-f"><span className="sub">{b.doc === 'end' && e.left > 0 ? <><b className="wn">확인할 비목 {e.left}개</b> {e.list.filter((y) => !y.ok).slice(0, 3).map((y) => y.name).join(', ')}{e.left > 3 ? ' 등' : ''}</> : ro ? '내역서를 고칠 권한이 없어 보기만 합니다' : b.edit!.say}</span>
      <button className="btn" disabled={!!busy || none} onClick={() => run('xls', async () => { const t = await make(); await saveBlob(new Blob([bookBytes(docSheets(t.s, t.m, [doc])) as unknown as BlobPart], { type: XLSX }), `${t.name}.xlsx`); })}>{busy === 'xls' ? '만드는 중…' : '엑셀로 받기'}</button>
      <button className="btn" disabled={!!busy || none} onClick={() => run('pdf', async () => { const t = await make(); await saveBlob(await pdfOf(t), `${t.name}.pdf`); })}>{busy === 'pdf' ? '만드는 중…' : 'PDF로 받기'}</button>
      <button className="btn pri" disabled={!!busy || none} onClick={save}>{busy === 'save' ? '저장하는 중…' : next ? `저장하고 ${next}` : '저장'}</button></div>
  </section>;
}
