// 프로젝트 개요에서 내역서 버튼을 누르면 뜨는 큰 창 (보기만)
import { useEffect, useRef, useState } from 'react';
import { useAuth } from '../../lib/auth';
import { loadBook } from '../../lib/boqBook';
import { useLoad, ErrorBox, Loading } from '../../lib/ui';
import NimestApp from '../../nimest/NimestApp';
import { migrate } from '../../nimest/store';
import type { BookDocs } from '../../nimest/summary';
import { DocButtons } from './BoqBar';

export default function BoqPeek({ pid, name, docs, start, onClose, onEdit }: { pid: string; name: string; docs: BookDocs; start: string; onClose: () => void; onEdit: (doc: string) => void }) {
  const { profile } = useAuth(), [doc, setDoc] = useState(start), box = useRef<HTMLDivElement>(null);
  const { data, error } = useLoad(async () => { const r = await loadBook(pid); if (!r) throw new Error('내역서가 없습니다'); return migrate(r.data); }, [pid]);
  useEffect(() => {
    const was = document.activeElement as HTMLElement | null; box.current?.focus();
    const esc = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose(); }; window.addEventListener('keydown', esc);
    const o = document.body.style.overflow; document.body.style.overflow = 'hidden';
    return () => { window.removeEventListener('keydown', esc); document.body.style.overflow = o; was?.focus?.(); };
  }, []);      // eslint-disable-line react-hooks/exhaustive-deps
  return <div className="modal-bg bq-bg" onMouseDown={(e) => { if (e.target === e.currentTarget) onClose(); }}>
    <div className="bq-win" role="dialog" aria-modal="true" aria-label="내역서" tabIndex={-1} ref={box}>
      <div className="bq-h"><h2>내역서</h2><span className="sub">{name}</span><button className="btn sm" aria-label="닫기" onClick={onClose}>✕</button></div>
      <DocButtons docs={docs} on={doc} onPick={(x) => (x.st === 'no' ? onEdit(x.k) : setDoc(x.k))} />
      <div className="bq-b">{error ? <ErrorBox msg={error} /> : !data ? <Loading /> : <NimestApp key={doc} view first={data} ro guest={false} user={{ name: profile?.name || '', email: '', admin: false }} onSave={async () => {}} start={`doc=${doc}&tab=main`} frame={{ onEdit }} />}</div>
    </div></div>;
}
