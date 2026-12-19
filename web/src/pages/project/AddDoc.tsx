// 서류 추가 (사용자 지정 2026-12-19). 프로젝트마다 따로
//   AddStage: 서류현황에 상위 서류 한 줄을 만듦. 이름을 적어 새로 만들거나(예: 동절기 양생계획서) 준비된 목록(하도급사전승인 등)에서 고름
//   AddDoc: 그 서류 안에 세부 서류를 더함. 자주 쓰는 서류에서 고르거나 이름을 적음
import { useState } from 'react';
import { sb, q } from '../../lib/supabase';
import { useAuth } from '../../lib/auth';
import { Added, EXTRA, FREE, Item, loadSiteDocs, newStage, onKey, Stage, trial } from '../../lib/siteDocs';
import { Modal, useToast } from '../../lib/ui';

type Site = Awaited<ReturnType<typeof loadSiteDocs>>;
const bare = (s: string) => s.replace(/^\d+\.\s*/, ''), key = (s: string) => s.replace(/[\s·,()]/g, '');
const flip = (l: string[], set: (v: string[]) => void, k: string, on: boolean) => set(on ? [...l, k] : l.filter((x) => x !== k));
function Names({ id, label, hint, names, set }: { id: string; label: string; hint: string; names: string[]; set: (v: string[]) => void }) {
  return <div className="field"><label htmlFor={id + '0'}>{label}</label>{names.map((v, i) => <input key={i} id={id + i} aria-label={i ? `서류 이름 ${i + 1}` : undefined} className="input" maxLength={100} placeholder={hint} value={v} onChange={(e) => set(names.map((x, j) => (j === i ? e.target.value : x)))} />)}
    <button className="link ad-more" disabled={!names[names.length - 1].trim()} onClick={() => set([...names, ''])}>+ 한 줄 더</button></div>;
}
const clean = (names: string[]) => names.map((n) => n.trim()).filter(Boolean);

/** 점검 · 진단 용역은 고르는 목록에서 뺌 (사용자 지정 2026-12-19). 이미 넣은 프로젝트에는 그대로 보임 */
export function AddStage({ pid, site, onClose, onDone }: { pid: string; site: Site; onClose: () => void; onDone: () => void }) {
  const { profile, guest } = useAuth();
  const toast = useToast();
  const [names, setNames] = useState(['']), [picks, setPicks] = useState<string[]>([]), [busy, setBusy] = useState(false);
  const rest = site.stages.filter((s) => !site.shown.includes(s) && s.k !== 'service'), typed = clean(names), n = typed.length + picks.length;
  const save = async () => {
    const twice = typed.find((t, i) => [...site.shown.map((s) => s.name), '설계 · 계약서류', '내역서', '그 밖의 서류', ...FREE].some((x) => key(x) === key(t)) || typed.findIndex((x) => key(x) === key(t)) !== i);
    if (twice) return toast(`'${twice}' 서류가 이미 있습니다`);
    const same = (t: string) => rest.find((s) => key(s.name) === key(t));          // 목록에 있는 이름을 적었으면 목록의 것을 씀
    const on = rest.filter((s) => picks.includes(s.k) || typed.some((t) => same(t) === s)), own: Added[] = typed.filter((t) => !same(t)).map(newStage), say = [...on.map((s) => s.name), ...own.map((a) => a.name)];
    if (guest) { const t = (trial[pid] ||= { added: [], on: [] }); t.on.push(...on.map((s) => s.k)); t.added.push(...own); toast('추가했습니다. 체험 계정이라 새로고침하면 사라집니다.'); onClose(); onDone(); return; }
    setBusy(true);
    try {
      const was = on.filter((s) => site.checks[s.k] === 'na').map((s) => s.k);
      if (was.length) await q(sb.from('site_doc_checks').delete().eq('project_id', pid).in('item', was));
      if (on.length) await q(sb.from('site_doc_checks').upsert(on.map((s) => ({ project_id: pid, item: onKey(s.k), status: 'ready', updated_by: profile!.id, updated_at: new Date().toISOString() }))));
      for (const r of own) await q(sb.from('site_doc_items').insert({ ...r, project_id: pid, created_by: profile!.id }));          // 한 줄씩 넣어 적은 순서를 지킴
      toast(say.length > 1 ? `서류 ${say.length}종을 추가했습니다` : `'${say[0]}' 서류를 추가했습니다`); onClose();
    } catch (e: any) { toast(e.message); setBusy(false); }
    onDone();
  };
  return <Modal title="서류 추가" onClose={onClose} foot={<><button className="btn" onClick={onClose}>취소</button><button className="btn pri" disabled={!n || busy} onClick={save}>{n > 1 ? `${n}종 추가` : '추가'}</button></>}>
    <Names id="as-" label="새로 만들기" hint="예: 동절기 양생계획서" names={names} set={setNames} />
    {rest.length > 0 && <fieldset className="ad-set"><legend>준비된 서류에서 고르기 <small>세부 목록 포함</small></legend>{rest.map((s) => <label key={s.k}><input type="checkbox" checked={picks.includes(s.k)} onChange={(e) => flip(picks, setPicks, s.k, e.target.checked)} /><span>{s.name}</span></label>)}</fieldset>}
    <span className="sub">서류현황에 한 줄씩 생깁니다. 이 프로젝트에만 추가됩니다.</span>
  </Modal>;
}

const keys = (it: Item) => [it.k, ...(it.kids || []).map((x) => x.k)];
export default function AddDoc({ pid, site, stage, onClose, onDone }: { pid: string; site: Site; stage: Stage; onClose: () => void; onDone: (item: string) => void }) {
  const { profile, guest } = useAuth();
  const toast = useToast();
  const { added, checks } = site;
  const [back, setBack] = useState<string[]>([]), [picks, setPicks] = useState<string[]>([]), [names, setNames] = useState(['']), [busy, setBusy] = useState(false);
  const off = stage.items.filter((x) => checks[x.k] === 'na'), sets = EXTRA[stage.k] || [], have = new Set(added.map((a) => a.item)), typed = clean(names), n = back.length + picks.length + typed.length;
  const save = async () => {
    const old = [...stage.items.map((x) => bare(x.name)), ...picks.map((k) => sets.find((x) => x[0] === k)![1])].map(key);
    const twice = typed.find((t, i) => old.includes(key(t)) || typed.findIndex((x) => key(x) === key(t)) !== i);
    if (twice) return toast(`'${twice}' 서류가 이미 있습니다`);
    const rows: Added[] = [...sets.filter(([k]) => picks.includes(k)), ...typed.map((t) => [`${stage.k}.c_${crypto.randomUUID().slice(0, 8)}`, t] as [string, string])].map(([item, name]) => ({ item, stage: stage.k, name }));
    if (guest && rows.length) { (trial[pid] ||= { added: [], on: [] }).added.push(...rows); toast('추가했습니다. 체험 계정이라 새로고침하면 사라집니다.'); onClose(); onDone(rows[0].item); return; }
    setBusy(true);
    try {
      const use = off.filter((x) => back.includes(x.k)).flatMap(keys).filter((k) => checks[k] === 'na');
      if (use.length) await q(sb.from('site_doc_checks').delete().eq('project_id', pid).in('item', use));
      for (const r of rows) await q(sb.from('site_doc_items').insert({ ...r, project_id: pid, created_by: profile!.id }));
      toast(`서류 ${n}종을 추가했습니다`); onClose(); onDone(back[0] || rows[0].item);
    } catch (e: any) { toast(e.message); setBusy(false); }
  };
  return <Modal title={`${stage.name}에 세부 서류 추가`} onClose={onClose} foot={<><button className="btn" onClick={onClose}>취소</button><button className="btn pri" disabled={!n || busy} onClick={save}>{n ? `${n}종 추가` : '추가'}</button></>}>
    <Names id="ad-" label="직접 입력" hint="서류 이름" names={names} set={setNames} />
    {sets.length > 0 && <fieldset className="ad-set"><legend>자주 쓰는 서류 <small>발주처 · 현장에 따라 골라 추가하세요</small></legend>{sets.map(([k, name]) => <label key={k}><input type="checkbox" checked={have.has(k) || picks.includes(k)} disabled={have.has(k)} onChange={(e) => flip(picks, setPicks, k, e.target.checked)} /><span>{name}</span>{have.has(k) && <small>추가됨</small>}</label>)}</fieldset>}
    {off.length > 0 && <fieldset className="ad-set"><legend>해당 없음으로 빼 둔 서류 <small>다시 쓸 것을 고르세요</small></legend>{off.map((x) => <label key={x.k}><input type="checkbox" checked={back.includes(x.k)} onChange={(e) => flip(back, setBack, x.k, e.target.checked)} /><span>{bare(x.name)}</span></label>)}</fieldset>}
  </Modal>;
}
