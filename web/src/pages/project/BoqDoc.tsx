// 공사서류 안에서 내역서를 바로 불러와 보고 저장 (확정 시안 v12): 착공내역서 = 도급내역서 · 원하도급대비 · 하도급 · 직접시공내역서
import { useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useAuth } from '../../lib/auth';
import { loadBook } from '../../lib/boqBook';
import type { Sub } from '../../lib/data';
import { saveBlob } from '../../lib/files';
import { won } from '../../lib/format';
import { argOf, BookArg, BOOKS, bookSig, byVen, lookOf, TOPS, withVen } from '../../lib/forms/bookDocs';
import { sameCompany, type Common } from '../../lib/forms/common';
import { laborBox } from '../../lib/forms/law';
import { ErrorBox, Loading, useLoad, useToast } from '../../lib/ui';
import NimestApp from '../../nimest/NimestApp';
import { bookSheets, docSheets, makeBook, printItems } from '../../nimest/book';
import { bookPdf } from '../../nimest/bookPdf';
import { buildModel } from '../../nimest/model/model';
import { fillWork, subx } from '../../nimest/model/work';
import { migrate, type State } from '../../nimest/store';
import { docsOf } from '../../nimest/summary';
import { bookBytes, type SheetSpec } from '../../nimest/xlsx';
import type { Forms, Store } from './FormEdit';

const XLSX = 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';
/** 표지는 착공계 공통 정보와 하도급 서류에 넣은 값으로 채움. 내역서 자체는 고치지 않음 */
export const withCommon = (s: State, doc: string, c: Common, a: BookArg, ven: string | undefined, give: boolean, look: ReturnType<typeof lookOf>): State => { const w = fillWork(s.work), o = w.org, x = ven ? subx(w, ven) : null;
  return { ...s, info: { ...s.info, name: c.name || s.info.name, client: c.to || s.info.client }, work: { ...w, desCmp: w.desCmp || doc === 'dcmp', give, look: { ...w.look, dirTwo: look.two, dirTop: look.top, dirRed: look.red }, covers: { ...w.covers, [doc]: w.covers[doc] || a.date }, ...(x ? { subx: { ...w.subx, [ven!]: { ...x, addr: x.addr || a.addr, rep: x.rep || a.rep } } } : {}), org: { ...o, main: c.company || o.main, addr: c.addr || o.addr, rep: c.ceo || o.rep } } }; };
/** 하도급사에 주는 엑셀: 다른 시트를 끌어 쓰는 수식 대신 값만, 인쇄하는 칸까지만 */
export const valuesOnly = (sh: SheetSpec): SheetSpec => ({ ...sh, rows: sh.rows.slice(0, sh.area?.rows ?? sh.rows.length).map((r) => r.slice(0, sh.area?.cols ?? r.length).map((v) => (v && typeof v === 'object' ? { ...v, f: undefined } : v))) });

export default function BoqDoc({ pid, item, f, subs, store, next, onNext, onSaved, onCommon, onGo }: { pid: string; item: string; f: Forms; /** 프로젝트에 넣은 하도급사와 하도급액 */ subs: Sub[]; store: Store; next?: string; onNext: () => void; onSaved: () => Promise<void>; onCommon: () => void; onGo: (k: string) => void }) {
  const b = BOOKS[item], nav = useNavigate(), toast = useToast(), { profile } = useAuth(), c = f.c, v = b.per === 'sub' ? f.ven : undefined;
  const { data, error } = useLoad(async () => { const r = await loadBook(pid); if (!r) throw new Error('내역서가 없습니다'); const s = migrate(r.data); return { s, docs: docsOf(s, buildModel(s)) }; }, [pid]);
  const [busy, setBusy] = useState(''), [big, setBig] = useState(false), [alt, setAlt] = useState(false), [moved, setMoved] = useState(false), win = useRef<HTMLDivElement>(null);
  const arg = argOf(item, f.get, c, v), look = lookOf(f.get), doc = alt ? b.alt!.doc : b.doc, file = alt ? b.alt!.file : b.per === 'dir' && look.two ? b.file + '(변경)' : b.file;
  const key = [item, doc, v?.id, c.name, c.to, c.company, c.addr, c.ceo, ...Object.values(arg), JSON.stringify(look)].join('|');
  const x = useMemo(() => { if (!data) return null; const i = v ? data.s.subs.findIndex((y) => y.id === v.id) : 0; if (i < 0) return null; const s = withCommon(data.s, doc, c, arg, v?.id, !!b.give, look); return { s, m: buildModel(s), i, docs: data.docs, v: data.docs.subs!.find((y) => y.id === v?.id) }; }, [data, key]);      // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { if (!big) return; win.current?.focus(); const esc = (e: KeyboardEvent) => { if (e.key === 'Escape') setBig(false); }, o = document.body.style.overflow; window.addEventListener('keydown', esc); document.body.style.overflow = 'hidden'; return () => { window.removeEventListener('keydown', esc); document.body.style.overflow = o; }; }, [big]);
  if (error) return <ErrorBox msg={error} />;
  if (!x) return <section className="card"><Loading /></section>;

  const run = async (k: string, fn: () => Promise<void>) => { setBusy(k); await new Promise((r) => setTimeout(r, 30)); try { await fn(); } catch (e: any) { console.error(e); toast(e.message || '만들지 못했습니다'); } setBusy(''); };
  const own = `${doc}${b.per === 'sub' ? x.i : ''}`, ids = b.tabs.map((t) => (t === 'main' ? 'nae' : t) + ':' + own), tail = byVen(item) ? withVen('', f.ven) : '', name = `${file}${tail} ${x.s.info.name}`, pdf = () => bookPdf(name, printItems(makeBook(x.s, x.m), ids));
  const xls = () => { const bk = makeBook(x.s, x.m); return bookBytes(b.give ? ids.map((k) => valuesOnly(bk.get(k).spec)) : b.per === 'dir' ? bookSheets(bk, ['nae:dir', 'cost:dir', 'info']) : docSheets(x.s, x.m, [own])); };
  // 확인할 것: 표지의 빈칸 · 다른 곳에 넣은 금액과 다름
  const J = x.m.start.cost.total, amt = Number(c.amount) || 0, mine = v && subs.find((y) => sameCompany(y.name, v.n)), deal = Number(mine?.amount) || 0, S = x.v?.S || 0;
  const blank = b.per === 'dir' ? '' : [!c.to && '받는 곳', !c.company && '회사', !c.ceo && '대표이사', !c.addr && '회사 주소', !arg.date && (b.per ? (b.give ? '하도급 계약일' : '제출일') : '착공일'), b.doc === 'sub' && !arg.rep && '하도급사 대표자', b.doc === 'sub' && !arg.addr && '하도급사 주소'].filter(Boolean).join(', ');
  // 직접시공내역서의 당초 줄은 모두 직접시공으로 나옴. 착공계에 하도급까지 넣어 냈으면 낸 것과 다르므로 알림
  const was = b.per === 'dir' && look.two ? (() => { const { ctx, value } = f.make('subnote.direct'); return laborBox(ctx, value).old?.[1] || 0; })() : 0;
  const before = was ? `착공계에 낸 직접시공계획서에는 하도급 노무비 ${won(was)}원이 있는데, 이 내역서의 당초 줄은 모두 직접시공으로 나옵니다.` : '';
  const off = b.doc === 'sub' ? (deal && deal !== S ? `하도급내역서 ${won(S)}원이 프로젝트에 넣은 하도급액 ${won(deal)}원과 다릅니다.` : '') : amt && amt !== J ? `도급내역서 ${won(J)}원이 공통 정보의 계약금액 ${won(amt)}원과 다릅니다.` : '';
  const save = () => {
    const say = [off, before, blank && `표지에 빈칸이 있습니다: ${blank}`].filter(Boolean);
    if (f.guest) { toast('체험 계정이라 저장되지 않습니다. 다음 서류로 넘어갑니다.'); onNext(); return; }
    if (say.length && !confirm(say.join('\n') + '\n이대로 저장할까요?')) return;
    run('save', async () => { const id = await store(item, new File([await pdf()], file + '.pdf', { type: 'application/pdf' }), (b.per === 'dir' ? b.file : file) + '.pdf'), sig = bookSig(x.docs, b, c, arg, v, alt); f.put(item, { ...f.val(item), ...(alt ? { _sig2: sig, _doc2: id } : { _sig: sig, _doc: id }) }); await f.flush(); await onSaved(); toast('서류함에 저장했습니다'); onNext(); });
  };
  const view = <NimestApp view first={x.s} ro guest={false} user={{ name: profile?.name || '', email: '', admin: false }} onSave={async () => {}} start={`doc=${doc}&tab=main&v=${x.i}`} frame={{ tabs: b.tabs, bare: true, moved }} key={key} />;
  const pct = (a: number, t: number) => (t ? `${((a / t) * 100).toFixed(2)}%` : '-'), seg = (label: string, on: boolean, l: [string, string], fn: (v: boolean) => void) => <div className="seg" role="group" aria-label={label}>{l.map((t, i) => <button key={t} className={on === !!i ? 'on' : ''} aria-pressed={on === !!i} onClick={() => fn(!!i)}>{t}</button>)}</div>;
  const pick = v && (f.subs.length > 1 ? <select className="input bd-v" aria-label="하도급사" value={v.id} disabled={!!busy} onChange={(e) => f.setVen(e.target.value)}>{f.subs.map((y) => <option key={y.id} value={y.id}>{y.n}</option>)}</select> : <b className="bd-n">{v.n}</b>);
  const head = () => {
    if (b.per === 'dir') { const { ctx, value } = f.make('subnote.direct'), l = laborBox(ctx, value), d = x.docs.dir!, sub = d.jobs.reduce((z, y) => z + y.b, 0) + d.Til; return <h3>직접시공 비율 <b className="num">{l.old && pct(l.old[0], l.old[0] + l.old[1]) + ' → '}{pct(d.B - sub, d.B)}</b> <em>노무비 기준</em></h3>; }
    if (b.doc === 'cmp') { const t = alt ? x.v!.P : x.v!.T; return <h3><span className="num">{won(t)} → {won(S)}원</span> <em>{alt ? '설계 대비' : '하도급률'}</em> <b className="num">{pct(S, t)}</b></h3>; }
    if (b.doc === 'sub') return <h3>{b.give ? '하도급 계약 금액' : b.n} <b className="num">{won(S)}원</b>{deal > 0 && deal === S && <em className="y">프로젝트의 하도급액과 같음</em>}</h3>;
    return <h3>{b.n} <b className="num">{won(J)}원</b> <em>자동으로 불러옴</em></h3>;
  };
  return <section className="card bd-c" aria-label={file}>
    <div className="bd-h">{pick}{head()}{b.alt && seg('대비 기준', alt, ['도급 대비', '설계 대비'], setAlt)}{b.per === 'dir' && seg('보는 공종', moved, ['모든 공종', '바뀐 공종만'], setMoved)}
      {b.per === 'dir' && look.two && <label className="bd-l">윗줄 <select className="input" value={f.get('subnote.direct', 'top')} onChange={(e) => f.set('subnote.direct', 'top', e.target.value)}>{TOPS.map((t) => <option key={t}>{t}</option>)}</select></label>}
      <button className="btn sm" onClick={() => nav(`/projects/${pid}/boq?doc=${doc === 'dcmp' ? 'cmp' : doc}${x.i ? `&v=${x.i}` : ''}`)} aria-label="내역서 고치기">{b.per ? '고치기' : '내역서 고치기'}</button><button className="btn sm" onClick={() => setBig(true)}>크게 보기</button></div>
    {(off || before || blank) && <div className="bd-w">{off && <span>{off} 어느 쪽이 맞는지 확인해 주세요.</span>}{before && <span>{before} 낸 것과 같은지 확인해 주세요.</span>}{blank && <span>표지에 빈칸이 있습니다: {blank}</span>}{(!b.per || (off && b.doc !== 'sub') || /받는 곳|회사|대표이사/.test(blank)) && <button className="link" onClick={onCommon}>공통 정보 고치기 ›</button>}{b.per && /제출일|하도급/.test(blank) && <button className="link" onClick={() => onGo(item.startsWith('subnote') && /제출일/.test(blank) ? 'subnote.form' : 'subok.form')}>{item.startsWith('subnote') && /제출일/.test(blank) ? '하도급 통보서' : '하도급 사전승인 요청서'}에서 넣기 ›</button>}</div>}
    {b.per === 'dir' && <div className="bd-t"><button onClick={() => onGo('subnote.direct')}>6. 직접시공계획서{look.two && '(변경)'}</button><button className="on" aria-current="page">7. 직접시공내역서{look.two && '(변경)'}</button><span className="sub">{look.two ? (was ? '변경은 하도급을 뺀 금액입니다' : '당초는 모두 직접시공, 변경은 하도급을 뺀 금액입니다') : '도급에서 하도급을 뺀 금액입니다'}{moved && '. 받거나 저장할 때는 모든 공종이 나옵니다'}</span></div>}
    <div className="bd-b">{!big && view}</div>
    <div className="bd-f"><span className="sub">{b.give ? '하도급사에 줄 계약용 내역서입니다. 하도급 금액만 나오고 도급 금액과 하도급률은 보이지 않습니다' : b.per === 'dir' ? '저장하면 전체 받기에 직접시공계획서 바로 뒤에 들어갑니다' : `${file}로 저장하면 전체 받기에 ${b.order} 순서로 들어갑니다`}</span>
      <button className="btn" disabled={!!busy} onClick={() => run('xls', async () => saveBlob(new Blob([xls() as unknown as BlobPart], { type: XLSX }), `${name}.xlsx`))}>{busy === 'xls' ? '만드는 중…' : '엑셀로 받기'}</button>
      <button className="btn" disabled={!!busy} onClick={() => run('pdf', async () => saveBlob(await pdf(), `${name}.pdf`))}>{busy === 'pdf' ? '만드는 중…' : 'PDF로 받기'}</button>
      <button className="btn pri" disabled={!!busy} onClick={save}>{busy === 'save' ? '저장하는 중…' : next ? `저장하고 ${next}` : '저장'}</button></div>
    {big && <div className="modal-bg bq-bg" onMouseDown={(e) => { if (e.target === e.currentTarget) setBig(false); }}><div className="bq-win" role="dialog" aria-modal="true" aria-label={file} tabIndex={-1} ref={win}>
      <div className="bq-h"><h2>{file}</h2><span className="sub">{x.s.info.name}</span><button className="btn sm" aria-label="닫기" onClick={() => setBig(false)}>✕</button></div><div className="bq-b">{view}</div></div></div>}
  </section>;
}
