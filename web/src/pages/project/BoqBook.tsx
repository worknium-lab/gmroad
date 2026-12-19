// 내역서 화면 (037, 확정 시안 v13): 니메스트 내역서를 공사마다 DB에 저장하고 그대로 고침. 가져오는 길 3개 = 설계서 엑셀 · 니메스트 · 공사 파일
import { useRef, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { GUEST_MSG, q, sb } from '../../lib/supabase';
import { backupData, backups, loadBook, otherBooks, saveBook, tellDocs, trialBook } from '../../lib/boqBook';
import { dt, won } from '../../lib/format';
import { useAuth } from '../../lib/auth';
import { useFill } from '../../lib/fill';
import { useLicense } from '../../lib/license';
import { Empty, ErrorBox, Loading, Modal, Pill, useLoad, useToast } from '../../lib/ui';
import NimestApp from '../../nimest/NimestApp';
import { exampleState, listNimest, readNimest, readWnx, type Found } from '../../nimest/fromNimest';
import { buildModel } from '../../nimest/model/model';
import { blankState, migrate, type State } from '../../nimest/store';
import { docsOf, type BookDocs } from '../../nimest/summary';
import Boq from './Boq';
import BoqImport from './BoqImport';

/** 공릉천교 현장 앱으로 보내기(BoqApp)는 예전 화면에만 있어 시스템 관리자에게는 늘 길을 둠 */
const OLD = (n: number) => (n ? `예전 화면에서 가져온 내역서 ${n}개 보기` : '예전 내역서 화면 (공릉천교 현장 앱으로 보내기)');

export default function BoqBook({ pid, p }: { pid: string; p: any }) {
  const { profile, session, guest, isAdmin, isSys } = useAuth(), lic = useLicense() as any, toast = useToast(), nav = useNavigate(), [sp, setSp] = useSearchParams(), fill = useFill<HTMLDivElement>(460);
  const { data, error, loading } = useLoad(async () => {
    const [can, edit] = await Promise.all([q<boolean>(sb.rpc('can_boq', { p: pid })), q<boolean>(sb.rpc('can_boq_edit', { p: pid }))]);
    if (!can) return { can, edit, row: null, old: 0, others: [] as any[] };
    const [row, old, others] = await Promise.all([loadBook(pid), sb.from('boq_revisions').select('id', { count: 'exact', head: true }).eq('project_id', pid).then((r) => r.count || 0), otherBooks(pid)]);
    return { can, edit, row, old, others };
  }, [pid]);
  const [cur, setCur] = useState<{ s: State; n: number } | null | undefined>(undefined), ver = useRef(0);
  const [pick, setPick] = useState<Found[] | null>(null), [bk, setBk] = useState(false), wnx = useRef<HTMLInputElement>(null);
  if (loading && !data) return <Loading />;
  if (error) return <ErrorBox msg={error} />;
  if (!data?.can) return <Empty>이 공사의 내역서를 볼 권한이 없습니다. 관리자에게 프로젝트 참여자의 '내역서 · 금액' 권한을 요청해 주세요.</Empty>;
  if (cur === undefined) { let s: State | null = null; try { s = data.row ? migrate(data.row.data) : null; } catch (e) { console.error(e); return <ErrorBox msg="저장된 내역서를 읽지 못했습니다" />; } ver.current = data.row?.version || 0; setCur(s && { s, n: 0 }); return <Loading />; }
  const ro = !data.edit || lic?.mode === 'readonly' || lic?.mode === 'blocked';
  const go = (x: Record<string, string>) => setSp(x);
  if (sp.get('old')) return <><div><button className="btn sm" onClick={() => go({})}>‹ 지금 내역서로</button></div><Boq pid={pid} p={p} /></>;

  const hold = (s: State, docs: BookDocs) => { trialBook[pid] = { data: s, docs, version: 1, source: '', updated_at: new Date().toISOString() }; };
  /** 내역서를 통째로 넣음. 있던 것은 DB가 남겨 둠 */
  const put = async (s: State, source: string) => {
    const docs = docsOf(s, buildModel(s));
    if (!guest) ver.current = await saveBook(pid, ver.current, s, docs, source); else hold(s, docs);
    tellDocs(pid, docs); setPick(null); setBk(false); setCur((c) => ({ s, n: (c?.n ?? 0) + 1 })); go({ doc: 'design' });
    toast(guest ? GUEST_MSG : '내역서를 넣었습니다');
  };
  const run = (f: () => Promise<void>) => f().catch((e) => toast(e.message));
  const scan = () => listNimest(p.name), stamp = () => ' ' + new Date().toISOString().slice(0, 19);
  const openWnx = (f?: File) => f && run(async () => { const s = readWnx(await f.arrayBuffer(), pid); if (!s) throw new Error('니메스트에서 저장한 공사 파일(.wnx)이 아닙니다'); if (cur && !confirm('지금 내역서를 이 공사 파일의 내역서로 통째로 바꿀까요? 바꾸기 전 것은 되돌릴 수 있습니다.')) return; await put(s, `공사 파일 ${f.name}`.slice(0, 170) + stamp()); });
  const extra = <><input ref={wnx} type="file" hidden accept=".wnx,.json" onChange={(e) => { openWnx(e.target.files?.[0]); e.target.value = ''; }} />
    {pick && <NimestPick list={pick} pid={pid} name={p.name} has={!!cur} onFile={() => wnx.current?.click()} onClose={() => setPick(null)} onPut={(s, f) => put(s, `니메스트 ${f.name}`.slice(0, 170) + stamp())} />}
    {bk && <Backups pid={pid} onClose={() => setBk(false)} onPut={(s) => put(s, '되돌림' + stamp())} ro={ro || guest} />}</>;

  if (sp.get('scr') === 'import' && !ro) return <BoqImport pid={pid} p={p} has={!!cur} onBack={() => go({})} onMade={put} />;
  if (!cur) { const same = ro ? undefined : scan().find((x) => x.same); return <>
    <div className="pj-back"><button className="btn sm" onClick={() => nav(`/projects/${pid}`)}>‹ 개요로</button><h2>내역서</h2></div>
    {same && <section className="card im-same"><div><b>니메스트에 이 공사의 내역서가 있습니다</b><span className="sub">{same.name}, {same.phase}, {same.updated.replace(/-/g, '.')} 수정</span></div><button className="btn pri" onClick={() => setPick(scan())}>니메스트에서 가져오기</button></section>}
    <section className="card im-0"><h2>아직 내역서가 없습니다</h2>
      {ro ? <span className="sub">내역서를 고칠 수 있는 사람이 설계서를 올리면 여기에 보입니다.</span> : <><span className="sub">설계서 엑셀을 올리면 설계내역서가 만들어지고, 여기서 도급 · 하도급 · 변경 · 기성 · 준공 내역서로 이어집니다.</span>
        <div className="row"><button className={'btn' + (same ? '' : ' pri')} onClick={() => go({ scr: 'import' })}>설계서 가져오기</button>{!same && <button className="btn" onClick={() => setPick(scan())}>니메스트에서 가져오기</button>}<button className="btn" onClick={() => run(() => put(blankState({ id: pid, name: p.name, client: p.client || '', kind: '', created: new Date().toISOString().slice(0, 10) }, 0.88), '빈 내역서' + stamp()))}>빈 내역서로 시작</button>{guest && <button className="btn" onClick={() => run(() => put(exampleState(pid, p.name, p.client || ''), '예시'))}>예시 내역서로 둘러보기</button>}</div></>}
      {(!!data.old || isSys) && <button className="link" onClick={() => go({ old: '1' })}>{OLD(data.old)}</button>}</section>{extra}</>; }

  return <><div className="nmw" ref={fill}><NimestApp key={cur.n} first={cur.s} ro={ro} guest={guest} user={{ name: profile?.name || profile?.username || '', email: session?.user.email || '', admin: isAdmin }}
    onSave={async (s, m) => { ver.current = await saveBook(pid, ver.current, s, docsOf(s, m)); }} onModel={(s, m) => { const d = docsOf(s, m); if (guest) hold(s, d); tellDocs(pid, d); }}
    projects={data.others.map((x) => ({ id: x.project_id, name: x.projects?.name || '', client: x.projects?.client || '', kind: '', amount: 0, phase: '', updated: x.updated_at }))} loadOther={async (id) => { try { const r = await loadBook(id); return r ? migrate(r.data) : null; } catch { return null; } }}
    frame={{ onBack: () => nav(`/projects/${pid}`), onImport: () => go({ scr: 'import' }), onNimest: () => setPick(scan()), onBackups: () => setBk(true) }} /></div>
    {(!!data.old || isSys) && <div><button className="link" onClick={() => go({ old: '1' })}>{OLD(data.old)}</button></div>}{extra}</>;
}

/** 무엇이 들어오는지 한눈에 */
const DocsList = ({ d }: { d: BookDocs }) => <dl className="im-m">{d.list.filter((x) => x.st !== 'no').map((x) => <div key={x.k}><dt>{x.n}</dt><dd className={x.st === 'ing' ? 'ask' : ''}>{x.t}</dd></div>)}</dl>;

function NimestPick({ list, pid, name, has, onFile, onClose, onPut }: { list: Found[]; pid: string; name: string; has: boolean; onFile: () => void; onClose: () => void; onPut: (s: State, f: Found) => Promise<void> }) {
  const toast = useToast(), [id, setId] = useState(list.find((x) => x.same)?.id || ''), [busy, setBusy] = useState(false), f = list.find((x) => x.id === id);
  const [got, setGot] = useState<{ id: string; s: State; d: BookDocs } | null>(null);
  if (id && got?.id !== id) { const s = readNimest(id, pid); try { if (s) setGot({ id, s, d: docsOf(s, buildModel(s)) }); else throw new Error(); } catch { setId(''); toast('이 공사의 내역서를 읽지 못했습니다'); } }
  const g = got?.id === id ? got : null;
  const go = async () => { if (!g || !f) return; if (!f.same && !confirm(`니메스트의 '${f.name}'을(를) 이 공사(${name})에 넣을까요? 공사 이름이 다릅니다.`)) return; setBusy(true); try { await onPut(g.s, f); } catch (e: any) { toast(e.message); setBusy(false); } };
  return <Modal title="니메스트에서 가져오기" onClose={onClose} foot={<><button className="btn" onClick={onFile}>공사 파일(.wnx)로 넣기</button><button className="btn pri" disabled={!g || busy} onClick={go}>{busy ? '넣는 중' : '이 공사에 넣기'}</button></>}>
    {list.length ? <><span className="sub">이 브라우저의 니메스트에 있는 공사입니다. 설계부터 준공까지 작성한 내역서가 모두 들어오고, 니메스트 쪽은 그대로 남습니다.</span>
      <div className="im-n" role="radiogroup" aria-label="니메스트 공사">{list.map((x) => <label key={x.id} className={x.id === id ? 'on' : ''}><input type="radio" name="nimest" checked={x.id === id} onChange={() => setId(x.id)} /><span><b>{x.name}</b><small>{[x.client, x.phase, x.updated.replace(/-/g, '.') + ' 수정'].filter(Boolean).join(', ')}</small></span>{x.same && <Pill c="green">같은 공사</Pill>}</label>)}</div>
      {g && <DocsList d={g.d} />}{has && g && <div className="banner">지금 이 공사에 있는 내역서를 통째로 바꿉니다. 바꾸기 전 것은 내역서 만들기 › 바꾸기 전 내역서 보기에서 되돌릴 수 있습니다.</div>}</>
      : <span>이 브라우저에는 니메스트에서 작성한 내역서가 없습니다. 니메스트를 쓰시던 컴퓨터와 브라우저로 이 화면을 열어 주세요. 또는 니메스트에서 '지금 공사를 파일로 저장(.wnx)'한 파일을 넣어도 됩니다.</span>}
  </Modal>;
}
function Backups({ pid, ro, onClose, onPut }: { pid: string; ro: boolean; onClose: () => void; onPut: (s: State) => Promise<void> }) {
  const toast = useToast(), { data, error } = useLoad(() => backups(pid), [pid]);
  const back = async (x: any) => { if (!confirm('이 내역서로 되돌릴까요? 지금 내역서도 여기에 남습니다.')) return; try { await onPut(migrate(await backupData(x.id))); } catch (e: any) { toast(e.message); } };
  return <Modal title="바꾸기 전 내역서" onClose={onClose}>{error ? <ErrorBox msg={error} /> : !data ? <Loading /> : !data.length ? <span>통째로 바꾼 적이 없습니다.</span> : data.map((x) => <div key={x.id} className="im-d"><span><b>{dt(x.saved_at)}까지 쓰던 내역서</b><small>설계 {won(x.docs?.design || 0)}, 도급 {won(x.docs?.start || 0)}</small></span><button className="btn sm" disabled={ro} onClick={() => back(x)}>되돌리기</button></div>)}</Modal>;
}
