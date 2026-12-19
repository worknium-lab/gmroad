import { createContext, useContext, useEffect, useRef, useState, type ReactNode } from 'react';
import { Link, NavLink } from '../router';
import { Icon } from './icons';
import { useStore, type SaveState } from '../store';

/* ---------- 팝업 열기 (표준품셈 · 표준시장단가 · 참고 내역서) ---------- */
export type PopupKind = 'pumsem' | 'market' | 'refcopy' | null;
export const PopupCtx = createContext<{ open: (k: PopupKind) => void; kind: PopupKind }>({ open: () => {}, kind: null });
export const usePopup = () => useContext(PopupCtx);

/* ---------- 기능버튼 ---------- */
export function FB({ icon, label, title, to, onClick, on, primary }: {
  icon: string; label: string; title?: string; to?: string; onClick?: () => void; on?: boolean; primary?: boolean;
}) {
  const cls = 'fb' + (on ? ' on' : '') + (primary ? ' primary' : '');
  if (to) return <Link to={to} className={cls} title={title ?? label}><Icon name={icon} />{label}</Link>;
  return <button type="button" className={cls} title={title ?? label} onClick={onClick}><Icon name={icon} />{label}</button>;
}

export function Group({ label, children }: { label: string; children: ReactNode }) {
  return <div className="grp" role="group" aria-label={label}><div className="grp-b">{children}</div><div className="grp-l">{label}</div></div>;
}

/* ---------- 기초자료 사이를 오가는 탭 ---------- */
export type TabSet = 'work' | 'none';
function WorkTabs({ set }: { set: TabSet }) {
  const { open } = usePopup();
  const cls = ({ isActive }: { isActive: boolean }) => (isActive ? 'on' : '');
  if (set === 'none') return null;
  return (
    <nav className="tabs" aria-label="기초자료 이동">
      <NavLink to="/estimate" className={cls}>근거 연결 · 잡비</NavLink>
      <NavLink to="/unit" className={cls}>일위대가</NavLink>
      <NavLink to="/calc" className={cls}>단가산출</NavLink>
      <NavLink to="/machine" className={cls}>기계경비</NavLink>
      <NavLink to="/quote" className={cls}>견적단가</NavLink>
      <NavLink to="/material" className={cls}>자재단가</NavLink>
      <NavLink to="/labor" className={cls}>노임단가</NavLink>
      <span className="sp" />
      <NavLink to="/cost" className={cls}>원가 요율</NavLink>
      <NavLink to="/phase" className={cls}>차수 나누기</NavLink>
      <span className="sp" />
      <a href="#" onClick={(e) => { e.preventDefault(); open('pumsem'); }}>표준품셈</a>
      <a href="#" onClick={(e) => { e.preventDefault(); open('market'); }}>표준시장단가</a>
      <a href="#" onClick={(e) => { e.preventDefault(); open('refcopy'); }}>다른 내역서 참고</a>
    </nav>
  );
}

const SAVE: Record<SaveState, string> = { saved: '저장됨', dirty: '저장 전', saving: '저장 중', error: '저장 안 됨', guest: '체험, 저장 안 됨', ro: '보기만' };
export function SaveBadge() {
  const { saveState } = useStore();
  return <span className={'svb ' + saveState} role="status">{SAVE[saveState]}</span>;
}

/* ---------- 근거 · 요율을 고치는 화면 틀 ---------- */
export function Shell({ doc, toolbar, info, left, right, children, tabs = 'work', footer, mainClass = 'main' }: {
  doc: string; toolbar?: ReactNode; info?: ReactNode; left?: ReactNode; right?: ReactNode; children: ReactNode; tabs?: TabSet; footer?: ReactNode; mainClass?: string;
}) {
  const { saveNow } = useStore();
  return (
    <div className="app">
      <div className="nmb"><Link className="b" to="/project">‹ 내역서로</Link><h2>{doc}</h2><SaveBadge /><button type="button" className="b pri" onClick={saveNow}>저장</button></div>
      <WorkTabs set={tabs} />
      {toolbar && <div className="toolbar" role="toolbar" aria-label={doc}>{toolbar}</div>}
      {info && <div className="ib">{info}</div>}
      <div className="body">
        {left}
        <main className={mainClass}>{children}</main>
        {right}
      </div>
      {footer && <footer className="footer">{footer}</footer>}
    </div>
  );
}

/* ---------- 창 (팝업 · 별도 창) ---------- */
export function Win({ title, onClose, children, w, h, x, y, float = false, modal = true, buttons }: {
  title: string; onClose: () => void; children: ReactNode; w: number; h: number; x?: number; y?: number;
  float?: boolean; modal?: boolean; buttons?: ReactNode;
}) {
  const [pos, setPos] = useState(() => ({
    x: x ?? Math.max(10, (window.innerWidth - w) / 2),
    y: y ?? Math.max(10, (window.innerHeight - h) / 2),
  }));
  const drag = useRef<{ dx: number; dy: number } | null>(null);
  useEffect(() => {
    const mv = (e: MouseEvent) => { if (drag.current) setPos({ x: e.clientX - drag.current.dx, y: Math.max(0, e.clientY - drag.current.dy) }); };
    const up = () => { drag.current = null; };
    const esc = (e: KeyboardEvent) => { if (e.key === 'Escape' && modal) onClose(); };
    window.addEventListener('mousemove', mv);
    window.addEventListener('mouseup', up);
    window.addEventListener('keydown', esc);
    return () => { window.removeEventListener('mousemove', mv); window.removeEventListener('mouseup', up); window.removeEventListener('keydown', esc); };
  }, [modal, onClose]);
  const hh = Math.min(h, window.innerHeight - 20);
  const ww = Math.min(w, window.innerWidth - 20);
  return (
    <>
      {modal && <div className="dim" onClick={onClose} />}
      <div className={'win' + (float ? ' float' : '')} role="dialog" aria-label={title} style={{ left: pos.x, top: pos.y, width: ww, height: hh }}>
        <div className="win-t" onMouseDown={(e) => { drag.current = { dx: e.clientX - pos.x, dy: e.clientY - pos.y }; }}>
          <span>{title}</span>
          <button type="button" aria-label="닫기" onMouseDown={(e) => e.stopPropagation()} onClick={onClose}>×</button>
        </div>
        <div style={{ flex: 1, minHeight: 0, display: 'flex', flexDirection: 'column' }}>{children}</div>
        {buttons && <div className="btns">{buttons}</div>}
      </div>
    </>
  );
}
