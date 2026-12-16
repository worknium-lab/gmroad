// 본사 화면 안에서 현장앱 · 사진관리를 열 때 맨 위에 나오는 공사 구분 · 현장 고르기
import { createContext, useContext } from 'react';
import { WORK_TYPE } from '../lib/format';

/** 왼쪽 메뉴가 있는 본사 화면 안인가 (아니면 폰 전용 화면) */
export const InShell = createContext(false);
export const useInShell = () => useContext(InShell);

export function SitePicker({ type, onType, pid, onPick, sites, hint }: { type: string; onType: (t: string) => void; pid: string; onPick: (id: string) => void; sites: { id: string; name: string }[]; hint?: string }) {
  return (
    <div className="site-pick no-print">
      <div className="field"><label htmlFor="sp-type">공사 구분</label><select id="sp-type" className="input" value={type} onChange={(e) => onType(e.target.value)}>
        <option value="">전체</option>{Object.entries(WORK_TYPE).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select></div>
      <div className="field"><label htmlFor="sp-site">현장</label><select id="sp-site" className="input" value={pid} onChange={(e) => e.target.value !== pid && onPick(e.target.value)}>
        {(hint || !sites.some((s) => s.id === pid)) && <option value="">{hint || (sites.length ? '현장을 고르세요' : '현장이 없습니다')}</option>}
        {sites.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}</select></div>
    </div>
  );
}
