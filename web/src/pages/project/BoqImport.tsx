// 설계서(엑셀)를 열대로 맞춰 설계내역서로 (확정 시안 v12_import): 왼쪽 시트 · 금액 확인 / 가운데 엑셀 열마다 무엇인지 고르기 / 아래 만들기
import { useEffect, useMemo, useRef, useState } from 'react';
import { BUCKET, GUEST_MSG, q, sb } from '../../lib/supabase';
import { upload } from '../../lib/files';
import { dt, won } from '../../lib/format';
import { useAuth } from '../../lib/auth';
import { useFill } from '../../lib/fill';
import { ErrorBox, Loading, useLoad, useToast } from '../../lib/ui';
import { FIELDS, KIND_LABEL, RULE_LABEL, colLetter, colNames, defaultCfg, readBook, type Book, type Rule, type SheetKind } from '../../nimest/importXlsx';
import { make, missing, readCfgs, remember, unknown, type Cfg, type Remember } from '../../nimest/importState';
import type { State } from '../../nimest/store';

const KINDS = Object.keys(KIND_LABEL) as SheetKind[];
const label = (t: string) => t.replace(/ · .*$/, '').replace(/ (단가|금액)$/, '\n$1');

export default function BoqImport({ pid, p, has, onBack, onMade }: { pid: string; p: any; has: boolean; onBack: () => void; onMade: (s: State, source: string) => Promise<void> }) {
  const toast = useToast(), { profile, guest, canEdit } = useAuth(), fill = useFill<HTMLDivElement>(520), inp = useRef<HTMLInputElement>(null);
  const docs = useLoad(() => q<any[]>(sb.from('documents').select('id, title, file_name, storage_path, created_at').eq('project_id', pid).eq('category', 'design_boq').order('created_at', { ascending: false })), [pid]);
  const maps = useLoad(async () => (p.client ? ((await q<any>(sb.from('boq_import_maps').select('data').eq('company_id', p.company_id).eq('client', p.client).maybeSingle()))?.data as Remember) ?? {} : {}), [pid]);
  const [book, setBook] = useState<Book | null>(null), [file, setFile] = useState<File | null>(null), [cfgs, setCfgs] = useState<Cfg[]>([]), [sel, setSel] = useState(0), [used, setUsed] = useState(0), [busy, setBusy] = useState(''), [err, setErr] = useState(''), [keep, setKeep] = useState(true), [more, setMore] = useState(false);

  const load = async (name: string, get: () => Promise<ArrayBuffer>, f: File | null) => {
    setBusy('파일을 읽는 중'); setErr('');
    try {
      const buf = await get(); await new Promise((r) => setTimeout(r, 30));
      const b = readBook(name.normalize('NFC'), buf), r = readCfgs(b, maps.data || {}), i = r.cfgs.findIndex((c) => c.kind === 'nae');
      setBook(b); setCfgs(r.cfgs); setUsed(r.used); setSel(Math.max(0, i)); setFile(f);
      if (i < 0) setErr('내역서 시트를 찾지 못했습니다. 왼쪽에서 내역서가 든 시트를 누르고 시트 종류를 내역서로 고르세요.');
    } catch { setErr('엑셀 파일을 읽지 못했습니다. 암호가 걸렸거나 손상된 파일일 수 있습니다.'); }
    setBusy('');
  };
  const doc = (d: any) => load(d.file_name, async () => { const r = await sb.storage.from(BUCKET).download(d.storage_path); if (r.error) throw r.error; return r.data.arrayBuffer(); }, null);
  const pc = (f?: File) => { if (f) load(f.name, () => f.arrayBuffer(), f); };

  const sh = book?.sheets[sel], cfg = cfgs[sel];
  const st = useMemo(() => (book ? cfgs.map((c, i) => ({ no: unknown(book, i, c), need: missing(c) })) : []), [book, cfgs]);
  const r = useMemo(() => { if (!book) return null; try { return make(book, cfgs, { pid, name: p.name, client: p.client || '' }); } catch (e) { console.error(e); return null; } }, [book, cfgs, pid, p.name, p.client]);
  const upd = (o: Partial<Cfg>) => setCfgs((cs) => cs.map((c, i) => (i === sel ? { ...c, ...o } : c)));
  const pickCol = (c: number, v: string) => { const map = { ...cfg.map }; for (const k of Object.keys(map)) if (map[k] === c) map[k] = -1; const no = (cfg.no || []).filter((x) => x !== c); if (v === '-') no.push(c); else if (v) map[v] = c; upd({ map, no }); };
  const head = (h: number, two = cfg.head2) => { const d = defaultCfg(book!.sheets[sel].rows, cfg.kind), n = { ...d, head: h, head2: two, start: h + (two ? 2 : 1) }; upd({ ...n, map: cfg.map, no: cfg.no }); };
  const nCol = sh ? Math.min(60, Math.max(1, ...sh.rows.slice(0, 300).map((x) => { let n = x.length; while (n && (x[n - 1] === '' || x[n - 1] == null)) n--; return n; }))) : 0;
  const names = sh && cfg ? colNames(sh.rows, cfg.head, cfg.head2) : null, fs = cfg ? FIELDS[cfg.kind] : [], ask = st[sel]?.no ?? [], need = st[sel]?.need ?? [];
  const auto = cfg ? Object.values(cfg.map).filter((x) => x >= 0).length : 0, bad = r ? r.chong.filter((x) => x.xls !== x.app) : [];
  const tbl = useRef<HTMLDivElement>(null); useEffect(() => { tbl.current?.scrollTo(0, 0); }, [sel]);

  const go = async () => {
    if (!book || !r || busy) return;
    const lack = cfgs.findIndex((c, i) => c.kind === 'nae' && st[i].need.length);
    if (lack >= 0) { setSel(lack); return toast(`내역서의 ${st[lack].need.join(', ')} 열을 골라 주세요`); }
    if (has && !confirm('지금 내역서를 통째로 이 설계서로 바꿀까요?\n도급 · 하도급 · 변경 · 기성에 넣은 내용도 새로 시작합니다. 바꾸기 전 것은 내역서 만들기 › 바꾸기 전 내역서 보기에서 되돌릴 수 있습니다.')) return;
    setBusy('만드는 중');
    try {
      await onMade(r.state, `설계서 ${book.name}`.slice(0, 180) + ` ${new Date().toISOString().slice(0, 19)}`);
      // 부가로 하는 일은 실패해도 내역서는 이미 저장됨
      if (!guest && keep && p.client && p.company_id) await sb.from('boq_import_maps').upsert({ company_id: p.company_id, client: p.client, data: { ...(maps.data || {}), ...remember(book, cfgs) }, updated_by: profile!.id, updated_at: new Date().toISOString() }).then((x) => x.error && toast('열 맞춤은 기억하지 못했습니다: ' + x.error.message));
      if (!guest && file && canEdit) try { const title = file.name.normalize('NFC'), n = (docs.data || []).filter((d) => d.title === title).length, u = await upload(pid, 'docs/design_boq', file);
        await q(sb.from('documents').insert({ project_id: pid, category: 'design_boq', title, version: n + 1, storage_path: u.path, file_name: title, size_bytes: u.size, mime: file.type, uploaded_by: profile!.id })); } catch (e: any) { toast('원본 엑셀은 설계 · 계약서류에 올리지 못했습니다: ' + e.message); }
      if (guest) toast(GUEST_MSG);
    } catch (e: any) { toast(e.message); setBusy(''); }
  };

  if (docs.loading || maps.loading) return <Loading />;
  return <>
    <div className="pj-back"><button className="btn sm" onClick={onBack}>‹ 내역서로</button><h2>설계서 가져오기</h2></div>
    {docs.error && <ErrorBox msg={docs.error} />}{err && <div className="banner">{err}</div>}
    <input ref={inp} type="file" hidden accept=".xlsx,.xls,.xlsm" onChange={(e) => { pc(e.target.files?.[0]); e.target.value = ''; }} />
    {!book ? <section className="card" onDragOver={(e) => e.preventDefault()} onDrop={(e) => { e.preventDefault(); pc(e.dataTransfer.files[0]); }}>
      <h2>설계서 엑셀 고르기</h2><span className="sub">원가계산서, 총괄표, 내역서, 일위대가, 단가가 함께 든 엑셀(xlsx, xls)이면 시트마다 알아서 읽습니다. 열 이름이 다르면 다음 화면에서 맞춥니다.</span>
      <div><button className="btn pri" disabled={!!busy} onClick={() => inp.current?.click()}>{busy || '엑셀 파일 고르기'}</button></div>
      {!!docs.data?.length && <><h3 className="im-h">설계 · 계약서류에 올린 설계내역서</h3>{docs.data.map((d) => <div key={d.id} className="im-d"><span><b>{d.file_name}</b><small>{dt(d.created_at)}</small></span><button className="btn sm" disabled={!!busy} onClick={() => doc(d)}>이 파일로</button></div>)}</>}
    </section> : <div className="im" ref={fill}>
      <aside className="card im-l">
        <div className="im-f"><b>{book.name}</b><button className="link" onClick={() => inp.current?.click()}>다른 파일</button></div>
        <h3>시트</h3>
        <div className="im-s">{book.sheets.map((x, i) => { const s = st[i], n = s.no.length + s.need.length, off = cfgs[i].kind === 'skip'; return <button key={i} aria-pressed={i === sel} className={i === sel ? 'on' : ''} onClick={() => setSel(i)}><span>{x.name}</span><em className={off ? '' : n ? 'ask' : 'ok'}>{off ? '안 씀' : n ? `${n}열 확인` : '맞음'}</em></button>; })}</div>
        <h3>금액 확인</h3>
        {r ? <dl className="im-m"><div><dt>읽은 줄</dt><dd>{r.items}줄</dd></div><div><dt>수량 × 단가</dt><dd className={r.off ? 'ask' : ''}>{r.off ? `${r.off}줄 다름` : '모두 맞음'}</dd></div>{r.chong.length > 0 && <div><dt>총괄표 공종</dt><dd className={bad.length ? 'ask' : ''}>{bad.length ? `${bad.length}개 다름` : '모두 맞음'}</dd></div>}<div><dt>직접공사비</dt><dd>{won(r.direct)}</dd></div><div><dt>도급액(설계)</dt><dd>{won(r.J)}</dd></div>
          {r.excel !== undefined && <p className={r.excel === r.J ? 'ok' : 'ask'}>{r.excel === r.J ? `엑셀 원가계산서와 같습니다${r.cut ? ` (끝수 ${won(Math.abs(r.cut))}원은 이윤에서 정리)` : ''}` : `엑셀 원가계산서는 ${won(r.excel)}원입니다. 열과 원가계산서 요율을 확인해 주세요`}</p>}
          {r.off > 0 && <p>금액을 직접 적은 줄은 원본 금액 그대로 넣습니다</p>}{bad.slice(0, 5).map((x) => <p key={x.name} className="ask">{x.name}: 총괄표 {won(x.xls)}, 내역서 {won(x.app)}</p>)}</dl> : <p className="sub">내역서 시트를 고르면 금액이 나옵니다.</p>}
      </aside>
      <section className="card im-c">
        <div className="im-t"><h2>열 맞추기</h2><label>시트 종류<select className="input" value={cfg.kind} onChange={(e) => setCfgs((cs) => cs.map((c, i) => (i === sel ? defaultCfg(sh!.rows, e.target.value as SheetKind) : c)))}>{KINDS.map((k) => <option key={k} value={k}>{KIND_LABEL[k]}</option>)}</select></label>
          <span className="sub">{cfg.kind === 'skip' ? '이 시트는 가져오지 않습니다.' : used ? '이 발주처에서 기억해 둔 양식으로 맞췄습니다.' : `${auto}개 열은 머리글을 보고 자동으로 골랐습니다.`}</span>
          {cfg.kind !== 'skip' && <button className="link" aria-expanded={more} onClick={() => setMore(!more)}>{more ? '자세히 닫기' : '머리글 · 공종 판단 고치기'}</button>}</div>
        {more && cfg.kind !== 'skip' && <div className="im-o"><label>머리글 줄<input className="input" type="number" min={1} value={cfg.head + 1} onChange={(e) => head(Math.max(0, Number(e.target.value) - 1))} /></label><label><input type="checkbox" checked={cfg.head2} onChange={(e) => head(cfg.head, e.target.checked)} />머리글이 두 줄 (단가, 금액)</label><button className="btn sm" onClick={() => setCfgs((cs) => cs.map((c, i) => { if (i !== sel) return c; const x = defaultCfg(sh!.rows.slice(0, sh!.rows.length), c.kind); return { ...x }; }))}>처음 맞춤으로</button>
          {cfg.kind === 'nae' && <label>공종 판단<select className="input" value={cfg.rule} onChange={(e) => upd({ rule: e.target.value as Rule })}>{(Object.keys(RULE_LABEL) as Rule[]).map((k) => <option key={k} value={k}>{RULE_LABEL[k]}</option>)}</select></label>}
          {(cfg.kind === 'nae' || cfg.kind === 'unit') && <label><input type="checkbox" checked={cfg.skipSums} onChange={(e) => upd({ skipSums: e.target.checked })} />계, 소계 줄 빼기</label>}</div>}
        <div className="im-x" ref={tbl} tabIndex={0} aria-label={`${sh!.name} 엑셀 미리보기`}><table><thead>
          {cfg.kind !== 'skip' && <tr className="pk"><th />{Array.from({ length: nCol }, (_, c) => { const f = fs.find((x) => cfg.map[x.k] === c), q1 = !f && ask.includes(c); return <th key={c}><label className={f ? 'f' : q1 ? 'q' : 'n'}><span>{f ? label(f.label) : q1 ? '고르기' : '안 씀'}</span><select aria-label={`${colLetter(c)}열 ${names?.top[c] || ''}`} value={f ? f.k : q1 ? '' : '-'} onChange={(e) => pickCol(c, e.target.value)}>{q1 && <option value="">고르기</option>}<option value="-">가져오지 않음</option>{fs.map((x) => <option key={x.k} value={x.k}>{x.label}</option>)}</select></label></th>; })}</tr>}
          <tr className="lt"><th />{Array.from({ length: nCol }, (_, c) => <th key={c}>{colLetter(c)}</th>)}</tr></thead>
          <tbody>{sh!.rows.slice(0, 400).map((x, i) => <tr key={i} className={cfg.kind !== 'skip' && (i === cfg.head || (cfg.head2 && i === cfg.head + 1)) ? 'h' : cfg.kind !== 'skip' && i < cfg.start ? 'o' : ''}><th>{i + 1}</th>{Array.from({ length: nCol }, (_, c) => { const v = x[c], n = typeof v === 'number'; return <td key={c} className={n || (c > 0 && /^-?[\d,]+(\.\d+)?$/.test(String(v ?? '').trim())) ? 'r' : ''}>{n ? (v as number).toLocaleString('ko-KR', { maximumFractionDigits: 4 }) : String(v ?? '')}</td>; })}</tr>)}</tbody></table>
          {sh!.rows.length > 400 && <p className="sub">앞 400줄만 보입니다. 전체 {sh!.rows.length}줄을 모두 읽습니다.</p>}</div>
        <div className="im-b">{need.length ? <span><b>{need.join(', ')}</b> 열을 골라 주세요</span> : ask.length ? <span><b>{colLetter(ask[0])}열{names?.top[ask[0]] ? ` '${names.top[ask[0]]}'` : ''}</b>이 무엇인지 골라 주세요<select className="input" value="" aria-label={`${colLetter(ask[0])}열`} onChange={(e) => pickCol(ask[0], e.target.value)}><option value="">고르기</option><option value="-">가져오지 않음</option>{fs.map((x) => <option key={x.k} value={x.k}>{x.label}</option>)}</select></span> : <span className="sub">{r ? r.out.report.slice(0, 4).join(', ') : ''}</span>}
          {p.client && <label className="im-k"><input type="checkbox" checked={keep} onChange={(e) => setKeep(e.target.checked)} />이 발주처 양식으로 기억</label>}
          <button className="btn pri" disabled={!r || !!busy} onClick={go}>{busy || '설계내역서 만들기'}</button></div>
      </section></div>}
  </>;
}
