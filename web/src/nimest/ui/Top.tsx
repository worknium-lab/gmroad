import { hit } from '../root';
// 누르면 펼쳐지는 메뉴
import { useEffect, useRef, useState, type ReactNode } from 'react';

export type Item = [string, () => void] | '-' | { note: string };
/** 누르면 아래로 펼쳐지는 메뉴 */
export function Drop({ label, items, right, aria }: { label: ReactNode; items: Item[]; right?: boolean; aria?: string }) {
  const [on, setOn] = useState(false), ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!on) return;
    const out = (e: MouseEvent) => { if (!ref.current?.contains(hit(e))) setOn(false); }, esc = (e: KeyboardEvent) => { if (e.key === 'Escape') { setOn(false); ref.current?.querySelector('button')?.focus(); } };
    document.addEventListener('mousedown', out); document.addEventListener('keydown', esc);
    return () => { document.removeEventListener('mousedown', out); document.removeEventListener('keydown', esc); };
  }, [on]);
  return <div className="tm" ref={ref} style={on ? { zIndex: 30 } : undefined}><button type="button" aria-haspopup="menu" aria-expanded={on} aria-label={aria} onClick={() => setOn(!on)}>{label}</button>
    {on && <div className={'tmd' + (right ? ' rt' : '')} role="menu">{items.map((x, i) => (x === '-' ? <hr key={i} /> : Array.isArray(x) ? <button key={i} type="button" role="menuitem" onClick={() => { setOn(false); x[1](); }}>{x[0]}</button> : <p key={i}>{x.note}</p>))}</div>}</div>;
}

