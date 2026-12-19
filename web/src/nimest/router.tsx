// 니메스트 화면의 주소(/unit, /project?doc=…)를 지엠로드의 ?scr=unit&doc=… 로 바꿔 줌. 큰 창(개요에서 바로 보기)에서는 주소를 건드리지 않고 안에서만 바뀜
import { createContext, useCallback, useContext, useMemo, useState, type AnchorHTMLAttributes, type ReactNode } from 'react';
import { useSearchParams as useReal } from 'react-router-dom';

type Init = Record<string, string> | URLSearchParams;
type Opt = { replace?: boolean };
const Local = createContext<[URLSearchParams, (p: URLSearchParams) => void] | null>(null);
export function LocalRouter({ start, children }: { start: string; children: ReactNode }) {
  const [p, set] = useState(() => new URLSearchParams(start)), v = useMemo(() => [p, set] as [URLSearchParams, typeof set], [p]);
  return <Local.Provider value={v}>{children}</Local.Provider>;
}
function useQ(): [URLSearchParams, (p: URLSearchParams, o?: Opt) => void] {
  const l = useContext(Local), r = useReal();
  return l ?? r;
}
/** 지금 화면(scr)은 그대로 두고 나머지만 바꿈 */
export function useSearchParams(): [URLSearchParams, (n: Init, o?: Opt) => void] {
  const [q, set] = useQ();
  return [q, useCallback((n: Init, o?: Opt) => { const x = new URLSearchParams(n); if (q.get('scr') && !x.has('scr')) x.set('scr', q.get('scr')!); set(x, o); }, [q, set])];
}
export const toParams = (to: string) => {
  const [path, qs = ''] = to.split('?'), x = new URLSearchParams(qs), scr = path.replace(/^\//, '');
  if (scr && scr !== 'project') x.set('scr', scr);
  return x;
};
export function useNavigate(): (to: string, o?: Opt) => void {
  const [q, set] = useQ();
  return useCallback((to: string, o?: Opt) => { const x = toParams(to); if (!x.has('doc') && q.get('doc')) x.set('doc', q.get('doc')!); set(x, o); }, [q, set]);
}
type A = Omit<AnchorHTMLAttributes<HTMLAnchorElement>, 'className'> & { to: string; className?: string };
export function Link({ to, onClick, ...p }: A) {
  const nav = useNavigate();
  return <a {...p} href={`?${toParams(to)}`} onClick={(e) => { onClick?.(e); if (e.defaultPrevented || e.metaKey || e.ctrlKey || e.button) return; e.preventDefault(); nav(to); }} />;
}
export function NavLink({ className, ...p }: Omit<A, 'className'> & { className?: string | ((x: { isActive: boolean }) => string) }) {
  const [q] = useQ(), isActive = (toParams(p.to).get('scr') ?? '') === (q.get('scr') ?? '');
  return <Link {...p} className={typeof className === 'function' ? className({ isActive }) : className} />;
}
export function Navigate({ to }: { to: string; replace?: boolean }) { const nav = useNavigate(); useMemo(() => queueMicrotask(() => nav(to, { replace: true })), []); return null; }   // eslint-disable-line react-hooks/exhaustive-deps
