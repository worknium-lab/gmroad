// 왼쪽 단: 내역서 종류. 순서 바꾸기에서는 끌거나 화살표로 옮기고, 기성 회차 이름도 고친다
import { Fragment, useRef, useState, type PointerEvent } from 'react';
import { useStore } from '../store';
import { dropAt, moveTo, sortDocs } from '../model/order';
import { Box } from './parts';

export interface DocRow { k: string; n: string; sub?: string; st: string; c?: string; l2?: boolean; off?: boolean }
const GROUP: Record<string, string> = { phase: '차수별내역서', round: '기성내역서' };
const groupOf = (k: string) => GROUP[k.replace(/\d+$/, '')];
/** 묶음 제목을 따로 두는 것은 차수별뿐. 기성은 한 줄에 기성내역서(1회)로 쓴다 */
const headOf = (k: string) => (k.startsWith('round') ? undefined : groupOf(k));
/** 제1회 → 기성내역서(1회). 이름을 고쳤으면 그 이름 그대로 */
export const roundTitle = (name: string) => `기성내역서(${name.trim().replace(/^제\s*(\d+\s*회)$/, '$1')})`;

export function DocList({ rows, on, onGo }: { rows: DocRow[]; on: string | null; onGo: (k: string) => void }) {
  const { s, set, setWork, model: m, toast } = useStore(), [edit, setEdit] = useState(false), [drag, setDrag] = useState<{ ks: string[]; p: number } | null>(null), moved = useRef(false), box = useRef<HTMLDivElement>(null);
  const base = rows.map((r) => r.k), saved = sortDocs(base, m.w.order), list = saved.map((k) => rows.find((r) => r.k === k)!).filter(Boolean);
  const save = (order: string[]) => setWork(() => ({ order }));
  const step = (i: number, d: 1 | -1) => save(moveTo(saved, i, i + d));

  // 누른 채 움직이면 옮기기, 움직이지 않으면 그냥 누른 것. 놓을 자리는 선으로 보인다
  const down = (e: PointerEvent<HTMLElement>, ks: string[]) => {
    moved.current = false;
    if (e.button || (e.pointerType !== 'mouse' && !(e.target as Element).closest('.grip'))) return;
    const y0 = e.clientY, x0 = e.clientX, pane = box.current!.closest<HTMLElement>('.c1'); let p = -1, on = false;
    const mv = (x: globalThis.PointerEvent) => {
      if (!on) { if (Math.hypot(x.clientX - x0, x.clientY - y0) < 6) return; on = moved.current = true; }
      x.preventDefault();
      if (pane) { const b = pane.getBoundingClientRect(); if (x.clientY < b.top + 30) pane.scrollTop -= 12; else if (x.clientY > Math.min(b.bottom, window.innerHeight) - 30) pane.scrollTop += 12; }
      p = [...box.current!.querySelectorAll<HTMLElement>('[data-k]')].filter((q) => { const b = q.getBoundingClientRect(); return b.top + b.height / 2 < x.clientY; }).length;
      setDrag({ ks, p });
    };
    const end = (ok: boolean) => { window.removeEventListener('pointermove', mv); window.removeEventListener('pointerup', up); window.removeEventListener('pointercancel', no); window.removeEventListener('keydown', esc); setDrag(null); if (ok && on) { const l = dropAt(saved, ks, p); if (l.join() !== saved.join()) save(l); } };
    const up = () => end(true), no = () => end(false), esc = (q: globalThis.KeyboardEvent) => { if (q.key === 'Escape') end(false); };
    window.addEventListener('pointermove', mv); window.addEventListener('pointerup', up); window.addEventListener('pointercancel', no); window.addEventListener('keydown', esc);
  };
  const line = (i: number) => (drag?.p === i ? ' dib' : drag && i === list.length - 1 && drag.p === list.length ? ' dia' : ''), held = (k: string) => (drag?.ks.includes(k) ? ' mv' : '');
  const click = (k: string) => () => { if (moved.current) { moved.current = false; return; } onGo(k); };

  if (edit) return <div className="dml" ref={box}>
    <div className="dh"><h2>내역서 순서·이름 고치기</h2></div>
    <p className="mut">손잡이를 끌거나 화살표를 누르세요. 순서만 바뀌고 금액은 그대로입니다. 기성은 이름도 고칠 수 있습니다.</p>
    {list.map((r, i) => { const g = groupOf(r.k), ri = r.k.startsWith('round') ? Number(r.k.slice(5)) : -1, nm = g ? `${g} ${r.n}` : r.n; return <div key={r.k} className={`dm${held(r.k)}${line(i)}`} data-k={r.k}>
      <span className="grip" title="끌어서 옮기기" aria-hidden="true" onPointerDown={(e) => { e.preventDefault(); down(e, [r.k]); }}>⠿</span>
      <span className="nm">{g ?? r.n}{ri >= 0 ? <Box text className="rn" label={`기성 ${ri + 1}회차 이름`} value={s.rounds[ri].name} onSave={(t) => set((st) => ({ ...st, rounds: st.rounds.map((x, k) => (k === ri ? { ...x, name: t.trim() || `제${ri + 1}회` } : x)) }))} /> : (g || /^ch(g\d|ange)/.test(r.k)) && <em>{g ? r.n : r.sub}</em>}</span>
      <button type="button" aria-label={`${nm} 위로`} disabled={!i} onClick={() => step(i, -1)}>▲</button><button type="button" aria-label={`${nm} 아래로`} disabled={i === list.length - 1} onClick={() => step(i, 1)}>▼</button></div>; })}
    <div className="dmf"><button type="button" className="put" onClick={() => setEdit(false)}>완료</button><button type="button" className="ob" disabled={!m.w.order.length} onClick={() => { save([]); toast('내역서를 처음 순서로 되돌렸습니다'); }}>처음 순서로</button></div></div>;

  return <><div className="dh"><h2>내역서 종류</h2><button type="button" className="lnk" onClick={() => setEdit(true)}>순서·이름 고치기</button></div>
    <div className={'dz' + (drag ? ' ing' : '')} ref={box}>{list.map((r, i) => {
      const g = headOf(r.k), same = (x?: DocRow) => !!x && headOf(x.k) === g, head = g && !same(list[i - 1]), run: string[] = [];
      if (head) for (let j = i; same(list[j]); j++) run.push(list[j].k);
      const grip = <span className="grip" aria-hidden="true">⠿</span>;
      return <Fragment key={r.k}>{head && <div className={`dw${run.every((k) => held(k)) ? ' mv' : ''}${line(i)}`} title="끌어서 묶음째 옮기기" onPointerDown={(e) => down(e, run)}>{grip}<button type="button" className="dc" onClick={click(run[run.length - 1])}><span>{g}</span></button></div>}
        <div className={`dw${held(r.k)}${head ? line(i).replace(' dib', '') : line(i)}`} data-k={r.k} title="끌어서 순서 바꾸기" onPointerDown={(e) => down(e, [r.k])}>{grip}<button type="button" aria-pressed={on === r.k} disabled={r.off} className={`dc${r.l2 ? ' l2' : ''}${on === r.k ? ' on' : ''}`} onClick={click(r.k)}><span>{r.k.startsWith('round') ? roundTitle(r.n) : r.n}{r.sub && <em>{r.sub}</em>}</span><i className={r.c}>{r.st}</i></button></div></Fragment>;
    })}</div></>;
}
