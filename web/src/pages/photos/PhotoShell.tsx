import { ReactNode, useEffect, useState } from 'react';
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { q, sb } from '../../lib/supabase';
import { WORK_TYPE } from '../../lib/format';
import { SitePicker, useInShell } from '../../components/SitePicker';
import { useAuth } from '../../lib/auth';

/** 왼쪽 메뉴에서 고른 공사 구분을 사진 화면끼리 이어 주는 주소 뒷부분 ('' 또는 '?type=…') */
export const useTypeQs = () => { const t = useSearchParams()[0].get('type') || ''; return WORK_TYPE[t] ? '?type=' + t : ''; };

/** 본사 화면 안: 공사 구분 · 현장 고르기 */
function Picker() {
  const { pid = '' } = useParams();
  const type = useTypeQs().slice(6);
  const nav = useNavigate();
  const [all, setAll] = useState<{ id: string; name: string; work_type: string | null }[]>([]);
  useEffect(() => { q<any[]>(sb.from('projects').select('id, name, work_type').order('name')).then(setAll).catch(() => {}); }, []);
  const qs = (t: string) => (t ? '?type=' + t : '');
  return <SitePicker type={type} pid={pid} hint="전체 현장" sites={all.filter((p) => !type || p.work_type === type || p.id === pid)}
    onType={(t) => nav('/photos' + (pid && (!t || all.find((p) => p.id === pid)?.work_type === t) ? '/' + pid : '') + qs(t))} onPick={(id) => nav('/photos' + (id ? '/' + id : '') + qs(type))} />;
}

/** 사진 전용 앱 틀: 파란 머리띠 + 넓은 본문. 이 화면에서 "홈 화면에 추가"하면 'GM 사진' 앱으로 깔림 */
export function PhotoShell({ title, back, right, children, noPick }: { title: string; back?: string; right?: ReactNode; children: ReactNode; noPick?: boolean }) {
  const inShell = useInShell();
  const { profile } = useAuth();
  useEffect(() => {
    const link = document.querySelector<HTMLLinkElement>('link[rel=manifest]');
    const meta = document.querySelector<HTMLMetaElement>('meta[name=theme-color]');
    const prev = [link?.href, meta?.content, document.title];
    if (link) link.href = import.meta.env.BASE_URL + 'photos.webmanifest';
    if (meta) meta.content = '#1F4E8C';
    document.title = 'GM 사진';
    return () => { if (link && prev[0]) link.href = prev[0]; if (meta && prev[1]) meta.content = prev[1]; document.title = prev[2] as string; };
  }, []);
  if (inShell) return (
    <div className="pin">
      <header className="pin-h no-print">{back && <Link to={back} className="btn sm" aria-label="뒤로">‹</Link>}<h1>{back ? title : '사진관리'}</h1>{right}</header>
      {!noPick && <Picker />}
      {children}
    </div>
  );
  return (
    <div className="papp">
      <header className="phead">
        {back ? <Link to={back} className="ib" aria-label="뒤로">‹</Link> : <Link to={profile?.role === 'field' ? '/field' : '/'} className="ib" aria-label="통합관리로 가기">⌂</Link>}
        <h1>{title}</h1>
        {right}
      </header>
      <main className="pbody">{children}</main>
    </div>
  );
}
