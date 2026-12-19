// 프로젝트 상자의 내역서 구역: 설계·계약 | 하도급 | 변경·기성 | 준공. 작성된 내역서는 누르면 큰 창으로 바로 보고, 내역서 화면에서는 그 내역서로 바뀜
import { lazy, Suspense, useEffect, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { sb } from '../../lib/supabase';
import { bookDocs } from '../../lib/boqBook';
import { useLoad } from '../../lib/ui';
import type { BookDocs, DocSum } from '../../nimest/summary';

const BoqPeek = lazy(() => import('./BoqPeek'));
export const ZONES = ['설계 · 계약', '하도급', '변경 · 기성', '준공'];
const NONE: DocSum[] = ([['design', 0, '설계내역서', '설계서 올리기'], ['start', 0, '도급내역서', '없음'], ['cmp', 1, '원하도급대비', '없음'], ['sub', 1, '하도급내역서', '없음'], ['dir', 1, '직접시공', '없음'], ['change', 2, '변경내역서', '없음'], ['round', 2, '기성내역서', '없음'], ['end', 3, '준공내역서', '준공계 때']] as const).map(([k, g, n, t]) => ({ k, g, n, t, st: 'no' }));
const base = (k: string) => (/^(chg|change)/.test(k) ? 'change' : k === 'dcmp' ? 'cmp' : k.replace(/\d+$/, ''));
const tabOf = (x: DocSum) => (x.k === 'end' ? '&tab=fit' : x.k === 'start' && x.st === 'no' ? '&tab=conv' : '');

export function DocButtons({ docs, on, onPick }: { docs: BookDocs | null; on?: string; onPick: (x: DocSum) => void }) {
  const list = docs?.list ?? NONE, n = ZONES.map((_, g) => list.filter((x) => x.g === g).length);
  return <div className="bz" style={{ '--bz': n.map((x) => x + 'fr').join(' ') } as React.CSSProperties}>{ZONES.map((z, g) => <div key={z} role="group" aria-label={z}><h4>{z}</h4><div>{list.filter((x) => x.g === g).map((x) => { const me = !!on && base(x.k) === base(on);
    return <button key={x.k} type="button" aria-pressed={on === undefined ? undefined : me} className={`bz-b ${x.st}${me ? ' on' : ''}`} onClick={() => onPick(x)}><b>{x.n}</b><small>{x.t}</small></button>; })}</div></div>)}</div>;
}

export default function BoqBar({ pid, name, at }: { pid: string; name: string; at: string }) {
  const nav = useNavigate(), [sp] = useSearchParams();
  const { data, reload } = useLoad(async () => ((await sb.rpc('can_boq', { p: pid })).data ? { docs: await bookDocs(pid) } : null), [pid]);
  const [live, setLive] = useState<BookDocs | null>(null), [peek, setPeek] = useState('');
  useEffect(() => { const h = (e: Event) => { const d = (e as CustomEvent).detail; if (d.pid === pid) setLive(d.docs); }; window.addEventListener('gm-book', h); return () => window.removeEventListener('gm-book', h); }, [pid]);
  useEffect(() => { if (at !== 'boq') { setLive(null); reload(); } }, [at]);      // eslint-disable-line react-hooks/exhaustive-deps
  if (!data) return null;
  const docs = live ?? data.docs, here = at === 'boq' && !!docs && !sp.get('old');
  const open = (x: DocSum) => nav(`/projects/${pid}/boq?doc=${x.k}${tabOf(x)}`);
  const pick = (x: DocSum) => { if (at === 'boq' || !docs || x.st === 'no') open(x); else setPeek(x.k); };
  return <>
    <DocButtons docs={docs} on={here ? sp.get('doc') || 'design' : undefined} onPick={pick} />
    {peek && docs && <Suspense fallback={null}><BoqPeek pid={pid} name={name} docs={docs} start={peek} onClose={() => setPeek('')} onEdit={(d) => { setPeek(''); nav(`/projects/${pid}/boq?doc=${d}`); }} /></Suspense>}
  </>;
}
