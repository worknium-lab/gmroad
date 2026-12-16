// 법인차량관리: 차량 · 보험 · 주행거리 · 사용자 + 정비항목(한 대에 여러 건)
import { useState } from 'react';
import { q, sb, BUCKET } from '../../lib/supabase';
import { download, upload } from '../../lib/files';
import { readDoc, SCAN_ACCEPT, SCAN_NOTE } from '../../lib/ocr';
import { useAuth } from '../../lib/auth';
import { period, qty, today, won } from '../../lib/format';
import { daysLeft } from '../../lib/products';
import { useLoad, useToast, Loading, ErrorBox, Modal, Pill, Empty, FileDrop } from '../../lib/ui';

const ITEMS = ['엔진오일', '타이어', '브레이크 패드', '배터리', '에어컨 필터', '와이퍼', '정기검사'];
type Service = { id: string; item: string; done_on: string; mileage: number | null; shop: string | null; amount: number | null; file_id: string | null };
type Kind = 'registration' | 'insurance' | 'service';
type VFile = { id: string; kind: Kind; path: string; file_name: string; created_at: string };
const KIND: Record<Kind, string> = { registration: '차량등록증', insurance: '보험증권', service: '정비내역서' };
/** 서류를 저장소에 올리고 차량에 붙임 → 파일 id */
async function attach(v: { id: string; company_id: string }, kind: Kind, file: File): Promise<string> {
  const r = await upload('vehicle', v.company_id, file);
  try { return (await q<any>(sb.from('vehicle_files').insert({ vehicle_id: v.id, kind, path: r.path, file_name: file.name, size_bytes: r.size }).select('id').single())).id; }
  catch (e) { await sb.storage.from(BUCKET).remove([r.path]); throw e; }
}
type Vehicle = {
  id: string; company_id: string; model: string; plate_no: string; insurer: string | null; insurance_start: string | null; insurance_end: string | null;
  insurance_scope: string | null; mileage: number | null; driver: string | null; vehicle_services: Service[]; vehicle_files?: VFile[];
};
const toInt = (s: string) => { const d = s.replace(/\D/g, ''); return d ? Number(d) : null; };
const comma = (s: string) => { const n = toInt(s); return n === null ? '' : n.toLocaleString('ko-KR'); };
const km = (n: number | null) => (n === null ? '-' : qty(n) + ' km');

function Insurance({ end }: { end: string | null }) {
  const d = daysLeft(end);
  if (d === null || d > 30) return null;
  return <Pill c={d < 0 ? 'red' : 'orange'}>{d < 0 ? '보험 만료' : d === 0 ? '오늘 만료' : `만료 D-${d}`}</Pill>;
}

export default function Vehicles() {
  const { company, canEdit } = useAuth();
  const [find, setFind] = useState('');
  const [editId, setEditId] = useState<string | null>(null);      // 'new' 또는 차량 id
  const data = useLoad(() => q<Vehicle[]>(sb.from('vehicles').select('*, vehicle_services(*), vehicle_files!vehicle_files_vehicle_id_fkey(*)').order('plate_no')), []);
  if (data.loading && !data.data) return <Loading />;
  if (data.error) return <ErrorBox msg={data.error} />;
  const all = (data.data || []).filter((v) => company === 'all' || v.company_id === company)
    .map((v) => ({ ...v, vehicle_services: [...v.vehicle_services].sort((a, b) => b.done_on.localeCompare(a.done_on)) }));
  const w = find.replace(/\s/g, '');
  const list = all.filter((v) => !w || [v.model, v.plate_no, v.driver, v.insurer].join('|').replace(/\s/g, '').includes(w));
  const cur = all.find((v) => v.id === editId) || null;
  return (<>
    <div className="row between"><h1>법인차량관리</h1>{canEdit && <button className="btn pri" onClick={() => setEditId('new')}>+ 차량 등록</button>}</div>
    <input className="input" type="search" style={{ maxWidth: 320 }} placeholder="차종 · 차번호 · 사용자 검색" aria-label="차량 찾기" value={find} onChange={(e) => setFind(e.target.value)} />
    {!list.length ? <Empty>{all.length ? '조건에 맞는 차량이 없습니다.' : '등록된 차량이 없습니다.'}</Empty> :
      <section className="card flat"><div className="tbl-wrap"><table className="tbl" style={{ minWidth: 940 }}>
        <thead><tr><th>차번호</th><th>차종</th><th>사용자</th><th>보험</th><th>보험 범위</th><th className="r">주행거리</th><th>최근 정비</th></tr></thead>
        <tbody>{list.map((v) => { const s = v.vehicle_services[0]; return (
          <tr key={v.id}>
            <td className="nw"><button className="link" style={{ fontSize: 14, fontWeight: 700 }} onClick={() => setEditId(v.id)}>{v.plate_no}</button></td>
            <td>{v.model}</td><td>{v.driver || '-'}</td>
            <td>{v.insurer || '-'} <Insurance end={v.insurance_end} /><div className="muted num">{v.insurance_start || v.insurance_end ? period(v.insurance_start, v.insurance_end) : ''}</div></td>
            <td style={{ whiteSpace: 'pre-line', maxWidth: 240 }}>{v.insurance_scope || '-'}</td>
            <td className="r">{km(v.mileage)}</td>
            <td>{s ? <>{s.item}<div className="muted num">{s.done_on.replace(/-/g, '.')} · 모두 {v.vehicle_services.length}건</div></> : '-'}</td>
          </tr>); })}</tbody>
      </table></div></section>}
    {editId && (editId === 'new' || cur) && <VehicleEdit key={editId} v={cur} onClose={() => setEditId(null)} onChanged={data.reload} onSaved={async (id) => { await data.reload(); setEditId(id); }} />}
  </>);
}

/** onSaved(id): 새 차량이면 저장 뒤 그 차량을 다시 열어 정비항목을 넣게 함 */
function VehicleEdit({ v, onClose, onChanged, onSaved }: { v: Vehicle | null; onClose: () => void; onChanged: () => Promise<void>; onSaved: (id: string | null) => void }) {
  const toast = useToast();
  const { canEdit, profile, company, companies } = useAuth();
  const [f, setF] = useState({
    model: v?.model || '', plate_no: v?.plate_no || '', driver: v?.driver || '', mileage: comma(String(v?.mileage ?? '')), insurer: v?.insurer || '',
    insurance_start: v?.insurance_start || '', insurance_end: v?.insurance_end || '', insurance_scope: v?.insurance_scope || '',
  });
  const [s, setS] = useState({ item: '', done_on: today(), mileage: '' });
  const [busy, setBusy] = useState(false);
  const coId = v?.company_id || (company !== 'all' ? company : profile?.company_id || companies[0]?.id);
  const people = useLoad(() => q<{ id: string; name: string }[]>(sb.from('v_directory').select('id, name').order('name')), []);
  const set = (k: keyof typeof f, x: string) => setF((o) => ({ ...o, [k]: x }));
  const [scan, setScan] = useState<Kind | ''>('');
  const [pend, setPend] = useState<{ kind: Kind; file: File }[]>([]);      // 저장할 때 같이 올릴 등록증 · 증권
  const [sheet, setSheet] = useState<{ files: File[]; shop: string; done_on: string; mileage: string; rows: { item: string; amount: string }[] } | null>(null);   // 정비내역서에서 읽은 것
  const differ = (plate: string) => { const mine = f.plate_no.replace(/\s/g, ''); return plate && mine && plate !== mine ? ` ⚠ 서류의 차번호(${plate})가 이 차량(${mine})과 다릅니다` : ''; };
  const readPaper = async (kind: 'registration' | 'insurance', files: File[]) => {
    if (scan || !files.length) return; setScan(kind);
    setPend((p) => [...p, ...files.map((file) => ({ kind, file }))]);
    try {
      if (kind === 'registration') {
        const r = await readDoc(kind, files, coId); const warn = differ(r.plate_no);
        setF((x) => ({ ...x, model: r.model || x.model, plate_no: x.plate_no || r.plate_no, mileage: r.mileage && r.mileage > (toInt(x.mileage) || 0) ? comma(String(r.mileage)) : x.mileage }));
        toast((r.model || r.plate_no ? '등록증을 읽었습니다. 확인한 뒤 저장하세요' : '등록증에서 글자를 찾지 못했습니다. 직접 입력해 주세요') + warn);
      } else {
        const r = await readDoc(kind, files, coId); const warn = differ(r.plate_no);
        setF((x) => ({ ...x, model: x.model || r.model, plate_no: x.plate_no || r.plate_no, insurer: r.insurer || x.insurer, insurance_start: r.start || x.insurance_start, insurance_end: r.end || x.insurance_end, insurance_scope: r.scope || x.insurance_scope }));
        toast((r.insurer || r.end ? '보험증권을 읽었습니다. 확인한 뒤 저장하세요' : '증권에서 글자를 찾지 못했습니다. 직접 입력해 주세요') + warn);
      }
    } catch (e: any) { toast(e.message + ' (서류는 저장할 때 함께 보관됩니다)'); }
    setScan('');
  };
  const readService = async (files: File[]) => {
    if (scan || !files.length) return; setScan('service');
    let d = { files, shop: '', done_on: today(), mileage: '', rows: [{ item: '', amount: '' }] };
    try {
      const r = await readDoc('service', files, coId);
      d = { files, shop: r.shop, done_on: r.done_on || today(), mileage: comma(String(r.mileage ?? '')), rows: r.items.length ? r.items.map((x) => ({ item: x.item, amount: comma(String(x.amount ?? '')) })) : d.rows };
      toast((r.items.length ? `정비항목 ${r.items.length}건을 읽었습니다. 확인한 뒤 저장하세요` : '정비항목을 찾지 못했습니다. 직접 입력해 주세요') + differ(r.plate_no));
    } catch (e: any) { toast(e.message); }
    setSheet(d); setScan('');
  };
  const saveSheet = async () => {
    const rows = sheet!.rows.filter((x) => x.item.trim());
    if (!rows.length || !sheet!.done_on) return toast('정비항목과 날짜를 넣어 주세요');
    setBusy(true);
    try {
      const ids: string[] = []; for (const x of sheet!.files) ids.push(await attach(v!, 'service', x));
      const mileage = toInt(sheet!.mileage);
      await q(sb.from('vehicle_services').insert(rows.map((x) => ({ vehicle_id: v!.id, item: x.item.trim(), amount: toInt(x.amount), shop: sheet!.shop.trim() || null, done_on: sheet!.done_on, mileage, file_id: ids[0] }))));
      if (mileage && mileage > (v!.mileage || 0)) { await q(sb.from('vehicles').update({ mileage }).eq('id', v!.id)); if (mileage > (toInt(f.mileage) || 0)) set('mileage', comma(String(mileage))); }
      toast(`정비 기록 ${rows.length}건을 저장했습니다`); setSheet(null); await onChanged();
    } catch (e: any) { toast('저장 실패: ' + e.message); }
    setBusy(false);
  };
  const files = v?.vehicle_files || [];
  const getF = (x: VFile) => download(x.path, x.file_name).catch((e) => toast(e.message));
  const delF = async (x: VFile) => { if (!confirm(`'${x.file_name}' 서류를 지울까요?`)) return; try { const { error } = await sb.storage.from(BUCKET).remove([x.path]); if (error) throw error; await q(sb.from('vehicle_files').delete().eq('id', x.id)); await onChanged(); } catch (e: any) { toast(e.message); } };
  const save = async () => {
    if (!f.model.trim() || !f.plate_no.trim()) return toast('차종과 차번호를 넣어 주세요');
    if (f.insurance_start && f.insurance_end && f.insurance_end < f.insurance_start) return toast('보험 끝나는 날이 시작일보다 빠릅니다');
    const t = (x: string) => x.trim() || null;
    const row = { model: f.model.trim(), plate_no: f.plate_no.replace(/\s/g, ''), driver: t(f.driver), mileage: toInt(f.mileage), insurer: t(f.insurer), insurance_start: f.insurance_start || null, insurance_end: f.insurance_end || null, insurance_scope: t(f.insurance_scope) };
    setBusy(true);
    try {
      const putFiles = async (c: { id: string; company_id: string }) => { try { for (const x of pend) await attach(c, x.kind, x.file); return ''; } catch (e: any) { return ' (서류 보관 실패: ' + e.message + ')'; } };
      if (v) { await q(sb.from('vehicles').update(row).eq('id', v.id)); toast('저장했습니다' + await putFiles(v)); onSaved(null); }
      else {
        const r = await q<any>(sb.from('vehicles').insert({ ...row, company_id: company !== 'all' ? company : profile?.company_id || companies[0]?.id }).select('id, company_id').single());
        toast('등록했습니다. 이어서 정비항목을 넣을 수 있습니다' + await putFiles(r)); onSaved(r.id);
      }
    } catch (e: any) { toast(/duplicate|unique/i.test(e.message) ? '이미 등록된 차번호입니다' : '저장 실패: ' + e.message); }
    setBusy(false);
  };
  const del = async () => { if (!confirm(`${v!.plate_no} 차량을 지울까요? 정비항목 ${v!.vehicle_services.length}건과 서류 ${files.length}개도 함께 지워집니다.`)) return; try { if (files.length) { const { error } = await sb.storage.from(BUCKET).remove(files.map((x) => x.path)); if (error) throw error; } await q(sb.from('vehicles').delete().eq('id', v!.id)); toast('지웠습니다'); onSaved(null); } catch (e: any) { toast(e.message); } };
  const addS = async () => {
    if (!s.item.trim() || !s.done_on) return toast('정비항목과 날짜를 넣어 주세요');
    setBusy(true);
    try { await q(sb.from('vehicle_services').insert({ vehicle_id: v!.id, item: s.item.trim(), done_on: s.done_on, mileage: toInt(s.mileage) })); setS({ item: '', done_on: today(), mileage: '' }); await onChanged(); } catch (e: any) { toast(e.message); }
    setBusy(false);
  };
  const delS = async (x: Service) => { if (!confirm(`'${x.item}' 정비 기록을 지울까요?`)) return; try { await q(sb.from('vehicle_services').delete().eq('id', x.id)); await onChanged(); } catch (e: any) { toast(e.message); } };
  const inp = (k: keyof typeof f, label: string, extra: any = {}) => (
    <div className="field"><label htmlFor={'vh-' + k}>{label}</label><input id={'vh-' + k} className="input" value={f[k]} disabled={!canEdit} onChange={(e) => set(k, k === 'mileage' ? comma(e.target.value) : e.target.value)} {...extra} /></div>);
  return (
    <Modal title={v ? `${v.plate_no} · ${v.model}` : '차량 등록'} onClose={onClose}
      foot={canEdit ? <>{v && <button className="btn" style={{ marginRight: 'auto' }} onClick={del}>지우기</button>}<button className="btn" onClick={onClose}>닫기</button><button className="btn pri" disabled={busy} onClick={save}>저장</button></> : undefined}>
      {canEdit && <div className="field">
        <div className="grid" style={{ gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))', gap: 10 }}>{(['registration', 'insurance'] as const).map((k) =>
          <FileDrop key={k} multiple accept={SCAN_ACCEPT} label={scan === k ? `${KIND[k]}을 읽는 중…` : `📄 ${KIND[k]} 올리면 자동 입력`} onFiles={(x) => readPaper(k, x)} />)}</div>
        <span className="muted">{SCAN_NOTE}</span>
        {pend.map((x, i) => <div key={i} className="row between"><span className="sub">{KIND[x.kind]} · {x.file.name} — 저장할 때 함께 보관</span><button className="link" onClick={() => setPend(pend.filter((_, j) => j !== i))}>빼기</button></div>)}
      </div>}
      <div className="form-grid">
        {inp('model', '차종')}{inp('plate_no', '차번호', { placeholder: '12가3456' })}
        {inp('driver', '사용자', { list: 'vh-people', placeholder: '직원 이름을 고르거나 직접 입력', autoComplete: 'off' })}{inp('mileage', '주행거리 (km)', { inputMode: 'numeric' })}
        <datalist id="vh-people">{(people.data || []).filter((p) => p.name).map((p) => <option key={p.id} value={p.name} />)}</datalist>
        {inp('insurer', '보험회사')}<span className="hide-mobile" />
        {inp('insurance_start', '보험 시작일', { type: 'date' })}{inp('insurance_end', '보험 만료일', { type: 'date' })}
        <div className="field full"><label htmlFor="vh-scope">보험 범위</label><textarea id="vh-scope" className="input" rows={2} placeholder="예: 임직원 한정, 만 26세 이상, 대인 · 대물 · 자차" value={f.insurance_scope} disabled={!canEdit} onChange={(e) => set('insurance_scope', e.target.value)} /></div>
      </div>
      {files.length > 0 && <div className="card" style={{ padding: 14 }}><h3>보관한 서류</h3>
        {[...files].sort((a, b) => b.created_at.localeCompare(a.created_at)).map((x) => <div key={x.id} className="row between" style={{ borderTop: '1px solid var(--line)', paddingTop: 8 }}>
          <span><Pill>{KIND[x.kind]}</Pill> {x.file_name} <span className="muted num">{x.created_at.slice(0, 10).replace(/-/g, '.')}</span></span>
          <span className="row"><button className="btn sm" onClick={() => getF(x)}>받기</button>{canEdit && <button className="link" aria-label={`${x.file_name} 서류 지우기`} onClick={() => delF(x)}>지우기</button>}</span></div>)}</div>}
      <div className="card" style={{ padding: 14, background: 'var(--bg)' }}>
        <h3>정비항목</h3>
        {!v ? <span className="sub">차량을 먼저 저장하면 정비항목을 넣을 수 있습니다.</span> : <>
          {canEdit && !sheet && <FileDrop multiple accept={SCAN_ACCEPT} label={scan === 'service' ? '정비내역서를 읽는 중…' : '📄 정비내역서를 찍거나 올리면 정비항목 자동 입력'} onFiles={readService} />}
          {sheet && <div className="card" style={{ padding: 12, borderColor: 'var(--blue)' }}>
            <b>정비내역서 확인 · {sheet.files.map((x) => x.name).join(', ')}</b>
            <div className="form-grid">
              <div className="field"><label htmlFor="sh-d">정비한 날</label><input id="sh-d" type="date" className="input" value={sheet.done_on} onChange={(e) => setSheet({ ...sheet, done_on: e.target.value })} /></div>
              <div className="field"><label htmlFor="sh-m">주행거리 (km)</label><input id="sh-m" className="input" inputMode="numeric" value={sheet.mileage} onChange={(e) => setSheet({ ...sheet, mileage: comma(e.target.value) })} /></div>
              <div className="field full"><label htmlFor="sh-s">정비업체</label><input id="sh-s" className="input" value={sheet.shop} onChange={(e) => setSheet({ ...sheet, shop: e.target.value })} /></div>
            </div>
            {sheet.rows.map((x, i) => { const up = (p: any) => setSheet({ ...sheet, rows: sheet.rows.map((y, j) => (j === i ? { ...y, ...p } : y)) }); return <div key={i} className="row" style={{ flexWrap: 'nowrap' }}>
              <input className="input" aria-label={`내역 ${i + 1} 항목`} placeholder="정비항목" value={x.item} onChange={(e) => up({ item: e.target.value })} />
              <input className="input" style={{ width: 120, flex: 'none' }} aria-label={`내역 ${i + 1} 금액`} inputMode="numeric" placeholder="금액" value={x.amount} onChange={(e) => up({ amount: comma(e.target.value) })} />
              <button className="btn sm" aria-label={`내역 ${i + 1} 빼기`} onClick={() => setSheet({ ...sheet, rows: sheet.rows.filter((_, j) => j !== i) })}>✕</button></div>; })}
            <div className="row between"><button className="btn sm" onClick={() => setSheet({ ...sheet, rows: [...sheet.rows, { item: '', amount: '' }] })}>+ 항목 추가</button>
              <span className="row"><b className="num">합계 {won(sheet.rows.reduce((n, x) => n + (toInt(x.amount) || 0), 0))}원</b><button className="btn" onClick={() => setSheet(null)}>취소</button><button className="btn pri" disabled={busy} onClick={saveSheet}>정비 기록 저장</button></span></div>
          </div>}
          {v.vehicle_services.map((x) => <div key={x.id} className="row between" style={{ borderTop: '1px solid var(--line)', paddingTop: 8 }}>
            <span><b>{x.item}</b> <span className="muted num">{x.done_on.replace(/-/g, '.')}{x.mileage !== null && ' · ' + km(x.mileage)}{x.shop && ' · ' + x.shop}{x.amount !== null && x.amount !== undefined && ' · ' + won(x.amount) + '원'}</span></span>
            {canEdit && <button className="link" aria-label={`${x.item} 정비 기록 지우기`} onClick={() => delS(x)}>지우기</button>}</div>)}
          {!v.vehicle_services.length && <span className="sub">정비 기록이 없습니다.</span>}
          {canEdit && <div className="row">
            <input className="input" style={{ flex: '1 1 160px', width: 'auto' }} aria-label="정비항목" list="vh-items" placeholder="정비항목 (예: 엔진오일)" autoComplete="off" value={s.item} onChange={(e) => setS({ ...s, item: e.target.value })} />
            <datalist id="vh-items">{ITEMS.map((x) => <option key={x} value={x} />)}</datalist>
            <input className="input" style={{ width: 150 }} type="date" aria-label="정비한 날" value={s.done_on} onChange={(e) => setS({ ...s, done_on: e.target.value })} />
            <input className="input" style={{ width: 130 }} aria-label="정비 때 주행거리" inputMode="numeric" placeholder="주행거리 km" value={s.mileage} onChange={(e) => setS({ ...s, mileage: comma(e.target.value) })} />
            <button className="btn" disabled={busy} onClick={addS}>추가</button></div>}
        </>}
      </div>
    </Modal>
  );
}
