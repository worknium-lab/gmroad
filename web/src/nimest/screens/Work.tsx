// 내역서 화면: 니메스트 공사 화면에서 왼쪽 '내역서 종류' 목록을 뺀 것 (종류는 위 프로젝트 상자의 버튼으로 고름, 사용자 지정)
import { josa } from '../names';
import { useEffect, useMemo, useRef, useState, type KeyboardEvent, type PointerEvent, type ReactNode } from 'react';
import { Link, useNavigate, useSearchParams } from '../router';
import { SUB_DEFAULT_EXCLUDE, chgNodes, newId, type BKind, type BNode } from '../engine';
import { BASIS_IDS, allDocs, docName, docSheets, makeBook, ownSheets, printItems } from '../book';
import { baseId } from '../book/nae';
import { buildModel, changeCount } from '../model/model';
import { fillWork, type Clr, type DecMark, type IncMark, type Look } from '../model/work';
import { printBook } from '../printBook';
import { newSheets, scopeOf } from '../book/scope';
import { baseName, changeAt, changeName, dropChange, nextChange, viewAt } from '../model/past';
import { SaveBadge } from '../ui/Shell';
import type { Frame } from '../NimestApp';
import { sortDocs } from '../model/order';
import { dropRound, keepRound } from '../model/rounds';
import { log } from '../work/lock';
import { useStore } from '../store';
import { Drop, type Item } from '../ui/Top';
import { exportXlsx } from '../xlsx';
import { roundTitle } from '../work/DocList';
import { ChangeNae, focusOn } from '../work/ChangeNae';
import { N_NAME, N_SHEET, NewBasis } from '../work/NewBasis';
import { Conv, Fit, SubFee } from '../work/Fees';
import { CmpTable } from '../work/CmpTable';
import { CostTable } from '../work/CostTable';
import { RoundNae } from '../work/RoundNae';
import { SumTable } from '../work/SumTable';
import { EditNae } from '../work/EditNae';
import { BasePanel, FixPanel, LogPanel } from '../work/Panels';
import { CoverPage, InfoPanel, PlanPage, SubCond, Summary, Totals } from '../work/Side';
import { Seg, SpecTable, signed, won0 } from '../work/parts';

const CL: Record<Clr, [string, string]> = { k: ['검정', ''], r: ['빨강', '#B3261E'], b: ['파랑', '#1F4FBF'] };
const IM: Record<IncMark, string> = { none: '없음', plus: '+', up: '▲', tri: '△' }, DM: Record<DecMark, string> = { minus: '−', tri: '△', dn: '▽', dnf: '▼', par: '( )', none: '없음' };
const ONLY: Record<string, string> = { conv: 'start', fee: 'sub', fit: 'end', plan: 'dir', diff: 'change', news: 'change', nunit: 'change', ncalc: 'change', nmach: 'change', nmat: 'change', nlabor: 'change' };
const NK: BKind[] = ['unit', 'calc', 'mach', 'mat', 'labor'];
const kindOf = (d: string) => d.replace(/\d+$/, '');
const today = () => new Date().getFullYear();

export default function Work({ view: look0, frame }: { view: boolean; frame: Frame }) {
  const nav = useNavigate(), [q, setQ] = useSearchParams(), { s, set, setWork, model: m, toast, saveNow, ro } = useStore(), { w } = m, look = w.look;
  const book = useMemo(() => makeBook(s, m, true), [s, m]);
  const plain = ro || look0, [wide0, setWide] = useState<boolean | null>(null), [info, setInfo] = useState(false), [fix, setFix] = useState(false), [lg, setLg] = useState(false), [ask, setAsk] = useState(false), [part, setPart] = useState<'dcmp' | 'dobj' | 'tobj'>('dcmp'), [bp, setBp] = useState<number | null>(null), [view, setView] = useState<'base' | 'prev' | 'this' | 'cum'>('this'), [sel, setSel] = useState<Record<string, string>>({});
  // 위 프로젝트 상자의 버튼으로 다른 내역서를 고르면 열어 둔 확인 칸을 닫음. 기성이 하나도 없을 때의 기성 버튼은 1회 만들기로
  const asked = q.get('doc');
  useEffect(() => { setFix(false); setAsk(false); setView('this'); setBp(asked === 'round' && !plain ? m.rounds.length : null); }, [asked]); // eslint-disable-line react-hooks/exhaustive-deps
  // 주소의 문서가 없는 것이면 설계내역서로
  let doc = q.get('doc') ?? 'design'; const n = Number(/\d+$/.exec(doc)?.[0] ?? 0), kd = kindOf(doc);
  const exists = ['design', 'start', 'cmp', 'sub', 'dir', 'change'].includes(doc) || (doc === 'end' && s.changeConfirmed) || (kd === 'chg' && !!m.past[n]) || (kd === 'phase' && !!m.phases[n]) || (kd === 'round' && !!m.rounds[n]) || (doc === 'dcmp' && w.desCmp);
  if (!exists) doc = 'design';
  const embed = !!frame.kinds, away = embed && !frame.kinds!.includes(kindOf(doc));
  useEffect(() => { if (!away) frame.onDoc?.(doc); }, [doc, away]); // eslint-disable-line react-hooks/exhaustive-deps
  const kind = kindOf(doc), ven = Math.min(Number(q.get('v') ?? 0) || 0, Math.max(0, s.subs.length - 1)), sub = kind === 'cmp' || kind === 'dcmp' || kind === 'sub', noSub = (sub || kind === 'dir') && !s.subs.length, bk = sub ? `${kind}${ven}` : doc, bv = kind === 'dcmp' && ['cost', 'sum', 'main'].includes(q.get('tab') ?? 'main') ? `${part}${ven}` : bk;
  // 변경내역서: 지난 변경(chg0 …)은 확정된 채 보기만 하고, 마지막 변경(change)만 고친다
  const isPast = kind === 'chg', chD = kind === 'change' || isPast, nPast = m.past.length, ci = changeAt(s, doc), vw = chD ? viewAt(s, m, ci) : { s, m }, atP = isPast ? `@${ci}` : '', shut = s.changeConfirmed || nPast > 0;
  const old = chD ? '기존 ' : '';
  const TABS0: [string, string][] = [...(plain ? [] : doc === 'start' ? [['conv', '설계에서 도급으로']] : []), ...(!plain && doc === 'sub' ? [['fee', '하도급 제경비']] : []), ...(!plain && doc === 'end' ? [['fit', '제경비 정산']] : []), ['cover', '표지'], ...(doc === 'dir' ? [['plan', '직접시공계획서']] : []), ...(chD ? [['diff', '공사비 증감대비표']] : []), ['cost', '원가계산서'], ['sum', '내역서 총괄표'], ['main', '내역서'], ...(chD ? [['news', '신규단가 총괄표'], ...NK.map((k) => [`n${k}`, `신규 ${N_NAME[k]}`])] : []), ['unit', `${old}일위대가`], ['calc', `${old}단가산출`], ['mach', `${old}기계경비`], ...(s.basis.quotes?.length ? [['quote', '견적단가']] : []), ['mat', `${old}재료비`], ['labor', `${old}노무비`]] as [string, string][];
  const TABS = frame.tabs ? frame.tabs.flatMap((k) => TABS0.filter(([x]) => x === k && (!embed || !NK.some((z) => `n${z}` === k) || q.get('tab') === k || chgNodes(s.basis).some((z) => `n${z.k}` === k)))) : TABS0;
  const t0 = q.get('tab') ?? 'main', tab = TABS.some(([k]) => k === t0) ? t0 : 'main', nk = NK.find((k) => tab === `n${k}`);
  const at = (d: string, t = tab, v = ven) => setQ({ doc: d, tab: t, ...(v && /^(d?cmp|sub)$/.test(d) ? { v: String(v) } : {}) });
  const go = (d: string) => { setFix(false); setAsk(false); setBp(null); setView('this'); at(d, d === 'end' && doc !== 'end' ? 'fit' : ONLY[tab] && ONLY[tab] !== d.replace(/^chg\d+$/, 'change') ? 'main' : tab); };

  const cc = changeCount(vw.s, vw.m), nextN = `변경 ${nPast + 2}회`;
  // 전체 엑셀의 순서: 변경이 여러 번이면 마지막 변경은 기성 다음, 준공 앞
  const KEYS = ['design', 'start', 'cmp', ...(w.desCmp ? ['dcmp'] : []), 'sub', 'dir', ...m.past.map((_, i) => `chg${i}`), ...(nPast ? [] : ['change']), ...m.phases.map((_, i) => `phase${i}`), ...m.rounds.map((_, i) => `round${i}`), ...(nPast ? ['change'] : []), 'end'];
  const addChange = () => {
    const keys = sortDocs(KEYS, w.order), logd = (x: typeof s, t: string) => { const y = fillWork(x.work); return { ...x, work: { ...y, log: log(y, t) } }; };
    set((st) => (st.changeConfirmed ? logd(nextChange(st, keys), `${nextN} 만들기`) : st));
    setFix(false); setBp(null); at('change', 'main'); toast(`${nextN}를 만들었습니다. ${s.change.name}의 변경 수량이 당초 수량으로 들어갔습니다`);
  };
  const delChange = () => {
    const nm = s.change.name; set((st) => { const x = dropChange(st); if (x === st) return st; const y = fillWork(x.work); return { ...x, work: { ...y, log: log(y, `${nm} 지우기`) } }; });
    setAsk(false); at('change', 'main'); toast(`${nm}를 지웠습니다`);
  };
  const addSub = () => {
    const id = newId('s');
    set((st) => ({ ...st, subs: [...st.subs, { id, vendor: `하도급사 ${st.subs.length + 1}`, trade: '', pick: [], rate: 0.82, exclude: [...SUB_DEFAULT_EXCLUDE], round: 'floor1000', confirmed: false }] }));
    at(sub ? doc : 'cmp', 'main', s.subs.length); toast('하도급사를 추가했습니다. 오른쪽에서 이름과 공종을 정하세요');
  };
  const addPhase = () => {
    const k = s.phaseOn ? s.phases.length : 0;
    set((st) => (st.phaseOn ? { ...st, phases: [...st.phases, { name: `${k + 1}차분`, year: String((Number(st.phases[k - 1]?.year) || today() - 1) + 1), status: '분개 중' }], alloc: Object.fromEntries(Object.entries(st.alloc).map(([id, v]) => [id, [...v, 0]])) } : { ...st, phaseOn: true }));
    nav('/phase');
  };

  /* ---------- 저장(엑셀 · PDF) ---------- */
  const [busy, setBusy] = useState('');
  const out = (what: string, fn: () => Promise<void> | void) => { setBusy(what); setTimeout(async () => { try { await fn(); } catch (e) { console.error(e); toast(`${what}을(를) 만들지 못했습니다`); } finally { setBusy(''); } }, 30); };
  const xls = (docs: string[], name: string) => out('엑셀', async () => { const ok = await exportXlsx(`${s.info.name} ${name}.xlsx`, docSheets(s, m, docs)); toast(ok ? '엑셀 파일을 내려받았습니다' : '이 화면에서는 내려받기가 막혀 있습니다'); });
  const pdf = (ids: string[], name: string) => out('PDF', () => { toast(printBook(`${s.info.name} ${name}`, printItems(makeBook(s, m), ids)) ? '인쇄 창에서 PDF로 저장을 고르세요' : '이 화면에서는 인쇄 창이 막혀 있습니다'); });
  const dn = `${docName(s, bk)}내역서`, trio = [`cmp${ven}`, `sub${ven}`, 'dir'];
  const naeId = kind === 'round' && tab === 'main' ? (view === 'base' ? baseId(m.rounds[n]?.base ?? 'start') : `nae:${doc}${view === 'this' ? '' : `.${view}`}`) : `nae:${bv}`;
  const tabIds = (): string[] => (({ conv: [`cost:${bk}`], fee: [`cost:${bk}`], fit: ['settle'], cover: [`cover:${bk}`], plan: ['plan'], diff: [`diff${atP}`], cost: [`cost:${bv}`], sum: [`sum:${bv}`], main: [naeId], news: [`newsum${atP}`], ...Object.fromEntries(NK.map((k) => [`n${k}`, [`${N_SHEET[k]}${atP}`]])), unit: ['unitSum', 'unit'], calc: ['calcSum', 'calc'], mach: ['machSum', 'mach'], quote: ['quote'], mat: ['mat'], labor: ['wage'] } as Record<string, string[]>)[tab]);
  const tn = TABS.find(([k]) => k === tab)![1], X: Item[] = noSub ? [['공사 전체 (모든 내역서)', () => xls(allDocs(s, m), '전체')]] : [[`이 내역서 (${dn})`, () => xls([bk], dn)], ...(kind === 'dcmp' ? [['제출용 (하도급내역서까지)', () => xls([bk, `sub${ven}`], `${dn} 제출용`)] as Item] : []), ...(s.subs.length ? [['하도급 세 내역서', () => xls(trio, '하도급 세 내역서')] as Item] : []), ['공사 전체 (모든 내역서)', () => xls(allDocs(s, m), '전체')], { note: '단가와 금액이 모두 수식으로 연결됩니다' }];
  const P: Item[] = noSub ? [{ note: '하도급사를 먼저 추가하세요' }] : [[`지금 보는 화면 (${tn})`, () => pdf(tabIds(), `${dn} ${tn}`)], [`이 내역서 (${dn})`, () => pdf(ownSheets(bk, book), dn)], ...(kind === 'dcmp' ? [['제출용 (하도급내역서까지)', () => pdf([...ownSheets(bk, book), ...ownSheets(`sub${ven}`, book)], `${dn} 제출용`)] as Item] : []), ['이 내역서와 근거까지', () => pdf([...ownSheets(bk, book), ...BASIS_IDS], `${dn} 근거 포함`)], { note: '표지부터 A4 양식대로 나옵니다' }];

  /* ---------- 가운데 ---------- */
  const title = { design: '설계내역서', start: '도급내역서', cmp: '원하도급대비내역서', dcmp: '원하도급대비내역서 (설계가 대비)', sub: '하도급내역서', dir: '직접시공내역서', change: `변경내역서, ${s.change.name}`, chg: `변경내역서, ${changeName(s, doc)}`, end: '준공내역서', phase: `${s.phases[n]?.name} 내역서`, round: roundTitle(s.rounds[n]?.name ?? '') }[kind]!;
  const setLook = (p: Partial<Look>) => setWork((x) => ({ look: { ...x.look, ...p } }));
  const O = ({ t, children }: { t: string; children: ReactNode }) => <div className="q"><span>{t}</span>{children}</div>;
  const sheet = (id: string, label: string) => <SpecTable spec={book.get(id).spec} label={label} />;
  const basis = ['unit', 'calc', 'mach', 'quote', 'mat', 'labor'].includes(tab);
  const pickSheet = (sumId: string, id: string, name: string) => {
    const sm = book.get(sumId), det = book.get(id), block = (det.more?.block ?? {}) as Record<string, [number, number]>, first = Object.keys(block)[0], cur = sel[id] && block[sel[id]] ? sel[id] : first;
    if (!first && !sm.spec.rows.length) return <p className="none">{josa(`${name}이(가) 없습니다.`)}</p>;
    return <><div className="sech"><h3>{name} 총괄표</h3><span>줄을 누르면 아래에 상세가 나옵니다</span></div><div className="sbox" style={{ maxHeight: 280 }}><SpecTable title={false} spec={sm.spec} label={`${name} 총괄표`} rowCls={(r) => (r.cells[0]?.text === cur ? 'on' : '')} onRow={(r) => { const no = r.cells[0]?.text; if (no && block[no]) setSel((x) => ({ ...x, [id]: no })); }} /></div>
      {cur ? <><div className="sech"><h3>{cur}</h3></div><SpecTable title={false} spec={det.spec} label={`${name} ${cur}`} only={[block[cur][0] - 1, block[cur][1] - 1]} /></> : <p className="none">상세 내역이 없습니다.</p>}</>;
  };
  const goNew = (n: BNode) => { at('change', `n${n.k}`); focusOn(`nb${n.id}`); };
  // 신규단가 총괄표: 줄을 누르면 그 근거의 산출 내역을 아래에
  const newSheet = () => {
    const x = book.get(`newsum${atP}`), blk = (x.more?.block ?? {}) as Record<number, { kind: string; ref: string; no: string }>, all = Object.values(blk), cur = all.find((y) => y.no === sel.news) ?? all[0], lack = vw.m.co.added.filter((l) => !(l.lu || l.mu || l.eu)).length, free = scopeOf(vw.s, vw.m, !isPast).prices.filter((y) => y.free);
    if (!cur) return <p className="none">{isPast ? '신규단가가 없습니다.' : lack ? `신규 항목 ${lack}개에 아직 단가가 없습니다. 내역서에서 단가 고르기를 눌러 근거를 넣으세요.` : '신규단가가 없습니다. 신규 일위대가, 단가산출, 기계경비, 재료비, 노무비 탭에서 새로 쓰거나 내역서에 신규 항목을 넣으면 여기에 모입니다.'}</p>;
    const det = cur.kind === 'unit' || cur.kind === 'calc' || cur.kind === 'mach' ? book.get(`n:${cur.kind}${atP}`) : null, rg = (det?.more?.block as Record<string, [number, number]> | undefined)?.[cur.ref];
    return <>{lack > 0 && <div className="edb"><span>내역서의 신규 항목 {lack}개는 아직 단가가 없습니다.</span></div>}
      {free.length > 0 && <div className="edb"><span>{free.map((y) => y.no).join(', ')}: 아직 내역서의 신규 항목에 넣지 않아 공사비에는 들어가지 않았습니다.</span></div>}
      <SpecTable spec={x.spec} label="신규단가 총괄표" rowCls={(r) => (blk[r.R]?.no === cur.no ? 'on' : '')} onRow={(r) => { const y = blk[r.R]; if (y) setSel((z) => ({ ...z, news: y.no })); }} />
      {det && rg && <><div className="sech"><h3>{cur.no} 산출 내역</h3><span>위에서 줄을 누르면 바뀝니다</span><button type="button" className="ob" onClick={() => at(doc, `n${cur.kind}`)}>신규 {N_NAME[cur.kind as BKind]}에서 {isPast ? '보기' : '고치기'}</button></div><SpecTable title={false} spec={det.spec} label={`${cur.no} 산출 내역`} only={[rg[0], rg[1] - 1]} /></>}</>;
  };
  const EDIT: Record<string, [string, string]> = { unit: ['/unit', '일위대가 고치기'], calc: ['/calc', '단가산출 고치기'], mach: ['/machine', '기계경비 고치기'], quote: ['/quote', '견적단가 고치기'], mat: ['/material', '재료비 고치기'], labor: ['/labor', '노임 고치기'] };
  const ed = EDIT[tab];
  // 서류 화면의 표지는 서류 공통 정보로 채운 것을 보임 (저장하는 PDF와 같게)
  const dressed = useMemo(() => { if (!frame.dress || tab !== 'cover' || away) return null; const x = frame.dress(s, bk); return makeBook(x, buildModel(x)); }, [s, bk, tab, away, frame.dress]);
  const body = () => {
    if ((isPast || plain) && nk && chD) return newSheets(vw.s, vw.m).includes(N_SHEET[nk]) ? sheet(`${N_SHEET[nk]}${atP}`, `신규 ${N_NAME[nk]}`) : <p className="none">{josa(`신규 ${N_NAME[nk]}이(가) 없습니다.`)}</p>;
    if (noSub && plain) return <p className="none">아직 하도급사가 없습니다.</p>;
    if (noSub) return <div className="bpw"><div className="bp"><h2>하도급사가 없습니다</h2><p>하도급사를 추가하고 하도급할 공종을 고르면 원하도급대비, 하도급, 직접시공내역서가 함께 만들어집니다.</p><div><button type="button" className="put" onClick={addSub}>하도급사 추가</button></div></div></div>;
    switch (tab) {
      case 'conv': return <Conv />; case 'fee': return <SubFee i={ven} />; case 'fit': return <Fit onPaper={frame.onPaper} />;
      case 'cover': return <CoverPage book={dressed ?? book} bk={bk} onInfo={frame.onInfo ?? (() => setInfo(true))} />; case 'plan': return <PlanPage book={book} onInfo={() => setInfo(true)} />;
      case 'diff': return sheet(`diff${atP}`, '공사비 증감대비표'); case 'sum': return sheet(`sum:${bk}`, '내역서 총괄표'); case 'cost': return bv !== bk ? sheet(`cost:${bv}`, '하도급대상 원가계산서') : kind === 'cmp' || kind === 'dcmp' ? <CmpTable book={book} i={ven} des={kind === 'dcmp'} part="cost" label="원가계산서" onFee={() => at('sub', 'fee')} /> : sheet(`cost:${bk}`, '원가계산서');
      case 'news': return newSheet();
      case 'unit': return pickSheet('unitSum', 'unit', '일위대가'); case 'calc': return pickSheet('calcSum', 'calc', '단가산출');
      case 'mach': return <>{sheet('machSum', '기계경비 총괄표')}{sheet('mach', '기계경비')}</>; case 'quote': return sheet('quote', '견적단가'); case 'mat': return sheet('mat', '재료비 단가'); case 'labor': return sheet('wage', '노무비 단가');
      default: return bv !== bk ? sheet(`nae:${bv}`, '하도급대상 내역서') : kind === 'cmp' || kind === 'dcmp' ? <CmpTable book={book} i={ven} des={kind === 'dcmp'} part="nae" label={title} onFee={() => at('sub', 'fee')} /> : kind === 'dir' && frame.moved ? <SpecTable spec={book.get(naeId).spec} label={title} rowCls={(r) => (r.head || (book.get(naeId).more?.moved as Set<number>).has(r.R + 1) ? '' : 'hid')} /> : sheet(naeId, title);
    }
  };
  const red = (on: boolean) => ({ fontWeight: 600, color: on ? '#B3261E' : undefined });
  const opts = chD && tab !== 'cover' && tab !== 'news' && !nk && !basis ? <div className="opt">{tab === 'diff' ? <>
    <O t="증가 색"><Seg label="증가 색" value={look.ic} opts={(['k', 'r', 'b'] as Clr[]).map((k) => [k, CL[k][0], CL[k][1]])} onPick={(ic) => setLook({ ic })} /></O><O t="증가 표시"><Seg label="증가 표시" value={look.im} opts={(Object.keys(IM) as IncMark[]).map((k) => [k, IM[k], CL[look.ic][1]])} onPick={(im) => setLook({ im })} /></O><span style={{ flexBasis: '100%', height: 0 }} />
    <O t="감소 색"><Seg label="감소 색" value={look.dc} opts={(['k', 'r', 'b'] as Clr[]).map((k) => [k, CL[k][0], CL[k][1]])} onPick={(dc) => setLook({ dc })} /></O><O t="감소 표시"><Seg label="감소 표시" value={look.dm} opts={(Object.keys(DM) as DecMark[]).map((k) => [k, DM[k], CL[look.dc][1]])} onPick={(dm) => setLook({ dm })} /></O>
    {IM[look.im] === DM[look.dm] ? <b style={{ color: '#8A4B00' }}>{look.ic === look.dc ? '증가와 감소가 똑같이 보입니다. 하나를 바꿔 주세요' : '기호가 같아서 흑백으로 출력하면 구분되지 않습니다'}</b> : look.im === 'tri' ? <b style={{ color: '#8A4B00' }}>△는 보통 감소 표시로 씁니다</b> : <span className="mut">증·감 = 변경 − 당초</span>}</> : <>
    <O t="윗줄"><Seg label="윗줄" value={look.up} opts={[['b', '당초'], ['a', '변경']]} onPick={(up) => setLook({ up })} /></O><O t="윗줄 색"><Seg label="윗줄 색" value={look.upRed} opts={[[true, '빨강', '#B3261E'], [false, '검정']]} onPick={(upRed) => setLook({ upRed })} /></O>
    <span style={red((look.up === 'b') === look.upRed)}>당초: {(look.up === 'b') === look.upRed ? '빨강' : '검정'}</span><span style={red((look.up === 'a') === look.upRed)}>변경: {(look.up === 'a') === look.upRed ? '빨강' : '검정'}</span>
    {tab === 'main' && <><b>바뀐 항목 {cc.changed}개, 신규 {cc.added}개, 삭제 {cc.removed}개</b><span className="mut">{isPast ? '확정한 지난 변경내역서라 보기만 합니다' : s.changeConfirmed ? '확정한 내역서라 고칠 수 없습니다. 고치려면 확정 풀기를 누르세요' : `기존 항목은 바뀌는 수량만 입력합니다 (비우면 ${nPast ? `${m.past[nPast - 1].co.name} 수량` : '당초'}). 줄에 마우스를 올리면 +로 신규 항목을 넣고 ×로 삭제합니다`}</span></>}
    {(tab === 'cost' || tab === 'sum') && vw.m.change.cost.adj !== 0 && <span className="mut">{m.w.pin[doc]?.J !== undefined ? `직접 적은 도급액에 맞추느라 (계산한 금액 ${won0(vw.m.change.cost.total0)}원)` : `계산한 도급액 ${won0(vw.m.change.cost.total0)}원에서 10만원 아래를 버리고`} 이윤에서 {signed(vw.m.change.cost.adj)}원을 정리했습니다</span>}</>}</div>
    : kind === 'dir' && !noSub && (tab === 'main' || tab === 'plan') ? <div className="opt"><O t="보기"><Seg label="보기" value={look.dirTwo} opts={[[false, '원안'], [true, '변경 (두 줄)']]} onPick={(dirTwo) => setLook({ dirTwo })} /></O>{look.dirTwo && <><O t="변경 줄 색"><Seg label="변경 줄 색" value={look.dirRed} opts={[[true, '빨강', '#B3261E'], [false, '검정']]} onPick={(dirRed) => setLook({ dirRed })} /></O><O t="변경 줄 위치"><Seg label="변경 줄 위치" value={look.dirTop} opts={[[true, '위'], [false, '아래']]} onPick={(dirTop) => setLook({ dirTop })} /></O></>}</div> : null;
  const baseN = kind === 'round' ? baseName(s, m.rounds[n].base) : '';
  const setPhase = (status: string) => { if (status !== '계약' && m.rounds.some((r) => r.base === doc)) { toast('이 차수를 기준으로 쓰는 기성이 있습니다. 먼저 그 회차의 기준을 바꾸세요'); return; } set((st) => ({ ...st, phases: st.phases.map((x, i) => (i === n ? { ...x, status } : x)) })); };
  const setRound = (status: '확정' | '작성 중') => set((st) => ({ ...st, rounds: st.rounds.map((x, i) => (i === n ? { ...x, status } : x)) }));

  // 기성 회차 삭제: 한 번 더 확인하고 지운다
  const delRound = () => { const t = roundTitle(s.rounds[n].name), left = s.rounds.length - 1; set((st) => dropRound(st, n)); setAsk(false); setView('this'); if (left) at(`round${Math.min(n, left - 1)}`); else at('start', 'main'); toast(`${t}를 삭제했습니다`); };
  const askRound = () => { const t = roundTitle(s.rounds[n].name), no = keepRound(s, n), q = Object.values(s.progress).filter((x) => x[n]).length, more = s.rounds.length - 1 - n; return <section className="fxp" role="alertdialog" aria-label={`${t} 삭제 확인`}><h3>{no ? `${t}는 삭제할 수 없습니다` : `${t}를 정말 삭제할까요?`}</h3>
    <p>{no || `금회 수량 ${q}개 항목, 기성액 ${won0(m.rounds[n].cost.total)}원과 이 회차에 직접 적은 금액이 모두 지워집니다.${more ? ' 뒤 회차는 한 회씩 앞으로 당겨지고 누계가 다시 계산됩니다.' : ''} 되돌릴 수 없습니다.`}</p><div className="fxf">{!no && <button type="button" className="put" style={{ background: '#B3261E', borderColor: '#B3261E' }} onClick={delRound}>삭제</button>}<button type="button" className="ob" autoFocus onClick={() => setAsk(false)}>{no ? '닫기' : '취소'}</button></div></section>; };

  const cols = useRef<HTMLDivElement>(null);
  const c3w = /^(d?cmp|sub|dir)/.test(bk) && !noSub;
  // 노트북처럼 좁은 화면은 표가 잘리지 않게 요약표를 접어 둠. 하도급 조건은 작성에 필요해 늘 펼침
  const wide = wide0 ?? (look0 || embed || (!c3w && window.innerWidth < 1600));
  const pick = (l: [string, string][]) => l.length > 1 && <div role="group" aria-label="회차 고르기" className="sgr">{l.map(([k, t]) => <button key={k} type="button" aria-pressed={k === doc} className={'vt' + (k === doc ? ' on' : '')} onClick={() => go(k)}>{t}</button>)}</div>;
  const MAKE: Item[] = [['하도급사 추가', addSub], ...(!w.desCmp ? [['설계가 대비내역서 만들기', () => { setWork(() => ({ desCmp: true })); setBp(null); at('dcmp', 'cost'); toast('설계가 대비 원하도급대비내역서를 만들었습니다'); }] as Item] : []), [s.phaseOn ? '차수 추가' : '차수별내역서 만들기', addPhase], [`기성(${m.rounds.length + 1}회) 만들기`, () => { setFix(false); setAsk(false); setBp(m.rounds.length); }], ...(s.changeConfirmed ? [[`${nextN} 만들기`, addChange] as Item] : []),
    '-', ...(frame.onNimest ? [['니메스트에서 가져오기', frame.onNimest] as Item] : []), ...(frame.onBackups ? [['바꾸기 전 내역서 보기', frame.onBackups] as Item] : [])];
  return <div className="wk"><div className="proj">
    {!look0 && !embed && <div className="nmb">{frame.onBack && <button type="button" className="b" onClick={frame.onBack}>‹ 개요로</button>}<h2>{title}</h2><SaveBadge />
      <button type="button" className="b" aria-pressed={!wide} onClick={() => setWide(!wide)}>{wide ? '금액 요약 보기' : '표 넓게 보기'}</button>
      {doc === 'design' && !plain && frame.onImport && <button type="button" className="b" onClick={frame.onImport}>설계서 가져오기</button>}
      <button type="button" className="b" aria-expanded={info} onClick={() => setInfo(!info)}>공사 정보</button>
      {!plain && <Drop right label="내역서 만들기" items={MAKE} />}
      <Drop right label={busy === '엑셀' ? '만드는 중' : '엑셀'} items={X} /><Drop right label={busy === 'PDF' ? '만드는 중' : 'PDF'} items={P} />
      {!plain && <button type="button" className="b pri" onClick={saveNow}>저장</button>}</div>}
    {info && <InfoPanel onClose={() => setInfo(false)} />}
    <div className="cols" ref={cols} style={{ ...(look.w3 ? { '--w3': `${look.w3}px` } : {}) } as React.CSSProperties}>
      <main className="c2">{bp !== null ? <BasePanel key={bp} k={bp} onClose={() => setBp(null)} onDone={(k) => { setBp(null); setView('this'); at(`round${k}`, 'main'); }} /> : away ? <div className="bpw"><div className="bp"><h2>{frame.kinds![0] === 'round' ? '아직 기성이 없습니다' : '볼 내역서가 없습니다'}</h2>{frame.kinds![0] === 'round' && (plain ? <p>내역서를 고칠 수 있는 사람이 기성을 만들면 여기에 나옵니다.</p> : <><p>기준이 되는 내역서를 고르면 금회 수량을 적는 표가 나옵니다.</p><div><button type="button" className="put" onClick={() => setBp(m.rounds.length)}>기성 1회 만들기</button></div></>)}</div></div> : <>
        <div className="tabs"><div className="th">
          {chD && pick([...m.past.map((x, i): [string, string] => [`chg${i}`, x.co.name]), ['change', s.change.name]])}
          {kind === 'round' && pick(s.rounds.slice(0, m.rounds.length).map((x, i): [string, string] => [`round${i}`, x.name]))}
          {kind === 'phase' && pick(s.phases.slice(0, m.phases.length).map((x, i): [string, string] => [`phase${i}`, x.name]))}
          {!look0 && (kind === 'cmp' || kind === 'dcmp') && w.desCmp && <Seg label="대비 기준" value={kind} opts={[['cmp', '도급가 대비'], ['dcmp', '설계가 대비']]} onPick={(k) => go(k)} />}
          {(isPast || (kind === 'change' && s.changeConfirmed)) && <span className="lk">확정됨, 수정 잠금</span>}
          {sub && !frame.bare && s.subs.length > 0 && <div role="group" aria-label="하도급사" className="sgr">{s.subs.map((x, i) => <button key={x.id} type="button" aria-pressed={i === ven} className={'vt' + (i === ven ? ' on' : '')} onClick={() => at(doc, tab, i)}>{x.vendor}</button>)}</div>}
          {kind === 'round' && <><span>기준: <b>{baseN}</b></span>{!plain && s.rounds[n].status !== '확정' && <button type="button" className="ob" onClick={() => setBp(n)}>기준 바꾸기</button>}<Seg label="회차 상태" disabled={plain} value={s.rounds[n].status} opts={[['작성 중', '작성 중'], ['확정', '확정']]} onPick={setRound} /></>}
          {kind === 'round' && tab === 'main' && <Seg label="볼 값" cls="vt" value={view} opts={[['base', '계약'], ['prev', '전회'], ['this', '금회'], ['cum', '누계']]} onPick={setView} />}
          {kind === 'dcmp' && !frame.bare && !noSub && ['cost', 'sum', 'main'].includes(tab) && <Seg label="볼 서류" cls="vt" value={part} opts={[['dcmp', '대비'], ['dobj', '하도급대상 (설계)'], ['tobj', '하도급대상 (도급)']]} onPick={setPart} />}
          {kind === 'phase' && <><Seg label="차수 상태" disabled={plain} value={s.phases[n].status === '계약' ? '계약' : '분개 중'} opts={[['분개 중', '작성 중'], ['계약', '계약']]} onPick={setPhase} />{!plain && <Link className="ob" to="/phase">차수 수량 나누기</Link>}</>}
          <div className="end">{embed && <><SaveBadge /><button type="button" className="ob" aria-pressed={!wide} onClick={() => setWide(!wide)}>{wide ? '금액 요약 보기' : '금액 요약 닫기'}</button></>}{!plain && <>{embed && kind === 'round' && <button type="button" className="ob" onClick={() => { setAsk(false); setBp(m.rounds.length); }}>{m.rounds.length + 1}회 만들기</button>}{kind === 'round' && <button type="button" className="ob" aria-expanded={ask} onClick={() => setAsk(!ask)}>삭제</button>}{kind === 'dcmp' && <button type="button" className="ob" title="목록에서 뺍니다. 다시 만들면 그대로 나옵니다" onClick={() => { at('cmp'); setWork(() => ({ desCmp: false })); toast('설계가 대비내역서를 목록에서 뺐습니다. 금액은 바뀌지 않습니다'); }}>이 내역서 빼기</button>}{kind === 'change' && s.changeConfirmed && <button type="button" className="ob" title={`${s.change.name}의 변경 수량이 ${nextN}의 당초 수량이 됩니다`} onClick={addChange}>{nextN} 만들기</button>}{kind === 'change' && nPast > 0 && !s.changeConfirmed && <button type="button" className="ob" aria-expanded={ask} onClick={() => { setFix(false); setAsk(!ask); }}>{s.change.name} 지우기</button>}{chD && w.log.length > 0 && <button type="button" className="ob" aria-expanded={lg} onClick={() => setLg(!lg)}>확정 기록</button>}{kind === 'change' && <button type="button" className={s.changeConfirmed ? 'ob' : 'put'} aria-expanded={fix} onClick={() => { setAsk(false); setFix(!fix); }}>{s.changeConfirmed ? '확정 풀기' : '확정'}</button>}</>}</div></div>
          {!plain && opts}<div role="group" aria-label="내역서 구성" className="tbs" hidden={TABS.length < 2}>{TABS.map(([k, t]) => <button key={k} type="button" aria-pressed={tab === k} className={'tb' + (tab === k ? ' on' : '')} onClick={() => { setFix(false); at(doc, k); }}>{t}</button>)}</div></div>
        {lg && chD && <LogPanel />}{ask && kind === 'round' && askRound()}{ask && kind === 'change' && <section className="fxp" aria-label={`${s.change.name} 지우기`}><h3>{s.change.name}를 지울까요?</h3><p>{s.change.name}에 넣은 수량과 신규 항목, 새로 쓴 신규단가가 지워지고 {m.past[nPast - 1].co.name} 확정 상태로 돌아갑니다. 되돌릴 수 없습니다.</p><div className="fxf"><button type="button" className="put" onClick={delChange}>지우기</button><button type="button" className="ob" onClick={() => setAsk(false)}>취소</button></div></section>}{fix && kind === 'change' && <FixPanel onClose={() => setFix(false)} />}
        {!plain && kind === 'change' && tab === 'main' ? <ChangeNae key={nPast} book={book} onNew={goNew} /> : !plain && nk && !isPast ? <NewBasis key={`${nk}${nPast}`} book={book} k={nk} onGo={goNew} /> : !plain && tab === 'main' && (doc === 'design' || doc === 'start') ? <EditNae key={doc} book={book} doc={doc} /> : !plain && kind === 'round' && tab === 'main' && view === 'this' ? <RoundNae key={doc} book={book} i={n} /> : !plain && tab === 'cost' && (kind === 'round' || ['design', 'start', 'change'].includes(doc)) ? <CostTable key={`${doc}${nPast}`} book={book} k={doc} /> : !plain && tab === 'sum' && !noSub && !isPast ? <SumTable key={bv} book={book} k={bv} /> : <div className="pane" key={`${bv}-${tab}`}>
          {isPast && <div className="edb"><span>{m.past[ci + 1]?.co.name ?? s.change.name}를 만들어 잠긴 내역서입니다. 여기의 변경 수량이 {m.past[ci + 1]?.co.name ?? s.change.name}의 당초 수량으로 들어가 있습니다.</span></div>}
          {ed && !noSub && !isPast && !plain && <div className="edb">{shut ? <span>변경내역서가 확정되어 설계와 근거 단가는 고칠 수 없습니다.</span> : <><span>{basis ? (kind === 'change' ? '변경에서는 단가가 바뀌지 않습니다. 근거를 고치면 설계와 도급도 함께 바뀝니다.' : '근거 단가는 모든 내역서가 같이 씁니다.') : '여기서 고치면 도급, 하도급, 변경까지 모두 다시 계산됩니다.'}</span><Link className="ob" to={ed[0]}>{ed[1]}</Link></>}</div>}
          {body()}</div>}</>}</main>
      {!wide && <><Sep box={cols} side="c3" dir={-1} onSave={(v) => setLook({ w3: v })} /><aside className={'c3' + (c3w ? ' c3w' : '')} aria-label="공사금액 요약">
        {c3w && !plain && <SubCond key={s.subs[ven].id} i={ven} des={kind === 'dcmp'} onPick={(i) => at(sub ? doc : 'cmp', sub ? tab : 'main', i)} onAdd={addSub} onXls={() => xls(trio, '하도급 세 내역서')} />}
        {!noSub && <><h2>공사금액 요약표</h2><Summary bk={bk} /></>}{!c3w && <Totals />}</aside></>}
    </div>
    {look0 && !frame.bare && <div className="nmb nmf"><button type="button" className="b" onClick={() => xls([bk], dn)}>{busy === '엑셀' ? '만드는 중' : '엑셀로 받기'}</button><button type="button" className="b" onClick={() => pdf(ownSheets(bk, book), dn)}>{busy === 'PDF' ? '만드는 중' : 'PDF로 받기'}</button>{frame.onEdit && <button type="button" className="b pri" onClick={() => frame.onEdit!(doc)}>내역서 고치기</button>}</div>}
    </div></div>;
}

/** 단 너비 조절 막대 — 끄는 동안은 화면 요소에 바로 적고, 놓을 때 저장한다 */
function Sep({ box, side, dir, onSave }: { box: React.RefObject<HTMLDivElement | null>; side: 'c1' | 'c3'; dir: 1 | -1; onSave: (w?: number) => void }) {
  const v = side === 'c1' ? '--w1' : '--w3', el = () => box.current!.querySelector<HTMLElement>(`.${side}`)!, timer = useRef(0);
  useEffect(() => () => clearTimeout(timer.current), []);
  const put = (w: number) => { const b = box.current!, o = b.querySelector<HTMLElement>(side === 'c1' ? '.c3' : '.c1'), lo = side === 'c1' ? 170 : el().classList.contains('c3w') ? 360 : 284, hi = Math.max(lo, Math.min(side === 'c1' ? 420 : 640, b.clientWidth - (o?.offsetWidth ?? 0) - 480)), r = Math.round(Math.min(hi, Math.max(lo, w))); b.style.setProperty(v, `${r}px`); return r; };
  const down = (e: PointerEvent<HTMLDivElement>) => {
    if (e.button) return; const h = e.currentTarget, w0 = el().offsetWidth, x0 = e.clientX; let last = w0, moved = false;
    e.preventDefault(); h.focus(); h.classList.add('on'); h.setPointerCapture?.(e.pointerId);
    const mv = (x: globalThis.PointerEvent) => { moved = true; last = put(w0 + dir * (x.clientX - x0)); }, up = () => { h.classList.remove('on'); h.removeEventListener('pointermove', mv); h.removeEventListener('pointerup', up); h.removeEventListener('pointercancel', up); if (moved) onSave(last); };
    h.addEventListener('pointermove', mv); h.addEventListener('pointerup', up); h.addEventListener('pointercancel', up);
  };
  const key = (e: KeyboardEvent) => { const d = { ArrowLeft: -16, ArrowRight: 16 }[e.key]; if (!d) return; e.preventDefault(); const w = put(el().offsetWidth + dir * d); clearTimeout(timer.current); timer.current = window.setTimeout(() => onSave(w), 400); };
  const name = side === 'c1' ? '내역서 종류 너비' : '공사금액 요약표 너비';
  return <div className="sep" role="separator" tabIndex={0} aria-orientation="vertical" aria-label={name} title="끌어서 너비 조절, 두 번 누르면 처음 너비" onPointerDown={down} onKeyDown={key} onDoubleClick={() => { box.current!.style.removeProperty(v); onSave(undefined); }} />;
}
