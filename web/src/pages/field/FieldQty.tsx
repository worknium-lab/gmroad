import { useEffect, useState } from 'react';
import { sb, q } from '../../lib/supabase';
import { loadStructure, Structure } from '../../lib/data';
import { useField } from './FieldShell';
import { qty } from '../../lib/format';
import { useToast, Loading, Bar, Pill } from '../../lib/ui';

/** 오늘 수량: 위치 · 공종 칸마다 적고 바뀐 칸만 저장 (폰 · PC 화면이 같이 씀). 칸 이름은 '위치|공종' */
export const cellKey = (loc: string, work: string) => loc + '|' + work;
export function useQty() {
  const { pid, report, ensureReport, hold } = useField();
  const toast = useToast();
  const [st, setSt] = useState<Structure | null>(null);
  const [prog, setProg] = useState<any[]>([]);
  const [mine, setMine] = useState<any[]>([]);
  const [vals, setVals] = useState<Record<string, string>>({});                 // 손댄 칸만
  const [busy, setBusy] = useState(false);
  const locked = !!report && ['submitted', 'confirmed'].includes(report.status);
  const load = async () => {
    const [s, p, m] = await Promise.all([loadStructure(pid), q<any[]>(sb.from('v_location_progress').select('*').eq('project_id', pid)), report ? q<any[]>(sb.from('progress_entries').select('*').eq('report_id', report.id)) : []]);
    setSt(s); setProg(p); setMine(m);
  };
  useEffect(() => { load().catch((e) => toast(e.message)); }, [pid, report?.id]);
  const entry = (loc: string, work: string) => mine.find((m) => m.location_id === loc && m.work_item_id === work);
  const saved = (loc: string, work: string) => { const e = entry(loc, work); return e ? String(Number(e.qty)) : ''; };
  const val = (loc: string, work: string) => vals[cellKey(loc, work)] ?? saved(loc, work);
  const set = (loc: string, work: string, v: string) => setVals((x) => ({ ...x, [cellKey(loc, work)]: v }));
  const dirty = Object.keys(vals).filter((k) => { const [l, w] = k.split('|'); return (Number(vals[k]) || 0) !== (Number(saved(l, w)) || 0) || isNaN(Number(vals[k])); });
  useEffect(() => { hold.current = dirty.length ? `저장하지 않은 수량이 ${dirty.length}칸 있습니다. 나가면 사라집니다. 나갈까요?` : ''; return () => { hold.current = ''; }; }, [dirty.length]);
  /** 이 줄의 누계(승인 + 대기)와, 지금 적은 값까지 더한 누계 */
  const sum = (w: any) => { const cum = Number(w.done_qty) + Number(w.pending_qty); const ex = entry(w.location_id, w.work_item_id);
    const after = ex && ex.status !== 'pending' ? cum : cum - Number(ex?.qty || 0) + (Number(val(w.location_id, w.work_item_id)) || 0); return { cum, after, over: after > Number(w.design_qty), fixed: !!ex && ex.status !== 'pending', ex }; };
  const save = async () => {
    setBusy(true);
    try {
      for (const k of dirty) if (isNaN(Number(vals[k])) || Number(vals[k]) < 0) { const w = prog.find((x) => cellKey(x.location_id, x.work_item_id) === k); throw new Error(`${w?.location_name || ''} ${w?.work_name || ''} 수량이 숫자가 아닙니다`); }
      const r = await ensureReport();
      for (const k of dirty) {
        const [loc, work] = k.split('|'), ex = entry(loc, work);
        if (ex && ex.status !== 'pending') continue;
        if (!Number(vals[k])) { if (ex) await q(sb.from('progress_entries').delete().eq('id', ex.id)); continue; }
        await q(sb.from('progress_entries').upsert({ report_id: r.id, project_id: pid, location_id: loc, work_item_id: work, qty: Number(vals[k]) }, { onConflict: 'report_id,location_id,work_item_id' }));
      }
      const [all, p] = await Promise.all([q<any[]>(sb.from('progress_entries').select('*').eq('report_id', r.id)), q<any[]>(sb.from('v_location_progress').select('*').eq('project_id', pid))]);
      setMine(all); setProg(p); setVals({}); toast('저장했습니다'); setBusy(false); return true;
    } catch (e: any) { toast(e.message); setBusy(false); return false; }
  };
  const locDone = (l: string) => mine.some((m) => m.location_id === l);
  return { st, prog, vals, val, set, sum, save, busy, locked, dirty, locDone };
}

export default function FieldQty() {
  const { st, prog, val, set, sum, save: saveAll, busy, locked, locDone } = useQty();
  const [fac0, setFac] = useState(''); const [loc0, setLoc] = useState('');
  if (!st) return <Loading />;
  if (!st.facilities.length) return <div className="empty">본사에서 공사 구성(시설물 · 위치 · 공종)을 아직 정하지 않았습니다.</div>;
  const f = st.facilities.find((x) => x.id === fac0) || st.facilities[0], fac = f.id;
  const loc = (f.locations.find((l) => l.id === loc0) || f.locations[0])?.id || '';
  const works = prog.filter((r) => r.location_id === loc).sort((a, b) => a.work_sort - b.work_sort);
  const save = async (next: boolean) => { if (await saveAll() && next) { const nl = f.locations[f.locations.findIndex((l) => l.id === loc) + 1]; if (nl) setLoc(nl.id); } };

  return (
    <>
      <h1 style={{ fontSize: 20 }}>공정률 수량 입력</h1>
      {locked && <div className="banner teal">제출한 일보라 수정할 수 없습니다.</div>}
      <div className="chips" role="group" aria-label="시설물">{st.facilities.map((x) => <button key={x.id} className={x.id === fac ? 'on' : ''} aria-pressed={x.id === fac} onClick={() => { setFac(x.id); setLoc(x.locations[0]?.id || ''); }}>{x.name}</button>)}</div>
      <div role="group" aria-label="위치" style={{ display: 'grid', gridTemplateColumns: 'repeat(4, minmax(0, 1fr))', gap: 6 }}>
        {f?.locations.map((l) => <button key={l.id} aria-pressed={l.id === loc} onClick={() => setLoc(l.id)} className="btn" style={l.id === loc ? { background: 'var(--teal)', borderColor: 'var(--teal)', color: '#fff', fontWeight: 700 } : undefined}>{l.name}{locDone(l.id) ? ' ✓' : ''}</button>)}
      </div>
      <span className="sub">{f?.name} › {f?.locations.find((l) => l.id === loc)?.name} · 공종별 금일 수량</span>
      {!works.length && <div className="empty">이 위치에는 설계수량이 들어간 공종이 없습니다.</div>}
      {works.map((w) => { const { ex, cum, over, fixed } = sum(w); return (
        <div key={w.work_item_id} className="fcard">
          <div className="row between"><b style={{ fontSize: 15 }}>{w.work_name}</b><span className="muted">누계 {qty(cum)} / 설계 {qty(w.design_qty)} {w.unit}</span></div>
          <Bar teal v={(cum / Number(w.design_qty || 1)) * 100} />
          <div className="row" style={{ flexWrap: 'nowrap' }}>
            <label htmlFor={'q' + w.work_item_id} className="sub" style={{ flex: 1 }}>금일{fixed && <> <Pill c="green">{ex.status === 'approved' ? '승인됨' : '반려'}</Pill></>}</label>
            <input id={'q' + w.work_item_id} className="qty-in" type="number" inputMode="decimal" min={0} step="any" value={val(loc, w.work_item_id)} disabled={locked || fixed}
              onChange={(e) => set(loc, w.work_item_id, e.target.value)} />
            <span style={{ width: 28 }} className="sub">{w.unit}</span>
          </div>
          {over && <span className="pill red" style={{ alignSelf: 'flex-start' }}>설계수량 초과 · 본사 검토로 올라갑니다</span>}
        </div>); })}
      {!locked && works.length > 0 && <div className="grid" style={{ gridTemplateColumns: '1fr 1fr', gap: 8 }}>
        <button className="btn" style={{ height: 52, borderColor: 'var(--teal)', color: 'var(--teal)', fontWeight: 700 }} disabled={busy} onClick={() => save(true)}>저장 · 다음 위치</button>
        <button className="btn teal" style={{ height: 52 }} disabled={busy} onClick={() => save(false)}>저장</button></div>}
      <span className="muted">입력한 수량은 본사 승인 후 공정률에 반영됩니다.</span>
    </>
  );
}
