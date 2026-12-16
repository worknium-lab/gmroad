// 거래처 연락처: 발주처 · 시공사 · 특허사 · 자재업체 · 기타(직접 입력)
import { useState } from 'react';
import { q, sb } from '../../lib/supabase';
import { useAuth } from '../../lib/auth';
import { readDoc, SCAN_NOTE } from '../../lib/ocr';
import { useLoad, useToast, Loading, ErrorBox, Modal, Pill, Empty, FileDrop } from '../../lib/ui';

const CATEGORY = ['발주처', '시공사', '특허사', '자재업체', '기타'];
const COLOR: Record<string, string> = { 발주처: 'blue', 시공사: 'teal', 특허사: 'orange', 자재업체: 'green' };
type Partner = {
  id: string; company_id: string; category: string; category_etc: string | null; org_name: string; person_name: string | null; phone: string | null;
  email: string | null; homepage: string | null; office_address: string | null; site_addresses: string[]; memo: string | null;
};
const href = (u: string) => (/^https?:\/\//i.test(u) ? u : 'https://' + u);
const catName = (p: Partner) => (p.category === '기타' && p.category_etc) || p.category;

export default function Partners() {
  const { company, canEdit } = useAuth();
  const [cat, setCat] = useState('');
  const [find, setFind] = useState('');
  const [edit, setEdit] = useState<Partner | 'new' | null>(null);
  const data = useLoad(() => q<Partner[]>(sb.from('partners').select('*').order('org_name').order('person_name')), []);
  if (data.loading && !data.data) return <Loading />;
  if (data.error) return <ErrorBox msg={data.error} />;
  const all = (data.data || []).filter((p) => company === 'all' || p.company_id === company);
  const w = find.replace(/[\s-]/g, '').toLowerCase();
  const list = all.filter((p) => (!cat || p.category === cat) && (!w || [p.org_name, p.person_name, p.phone, p.email, p.category_etc, p.office_address, ...p.site_addresses, p.memo].join('|').replace(/[\s-]/g, '').toLowerCase().includes(w)));
  return (<>
    <div className="row between"><h1>거래처 연락처</h1>{canEdit && <button className="btn pri" onClick={() => setEdit('new')}>+ 거래처 등록</button>}</div>
    <div className="row">
      <select className="input" style={{ width: 150 }} aria-label="범주" value={cat} onChange={(e) => setCat(e.target.value)}>
        <option value="">범주 전체 ({all.length})</option>{CATEGORY.map((c) => <option key={c} value={c}>{c} ({all.filter((p) => p.category === c).length})</option>)}</select>
      <input className="input" type="search" style={{ flex: '0 1 320px' }} placeholder="회사명 · 이름 · 번호 · 주소 검색" aria-label="거래처 찾기" value={find} onChange={(e) => setFind(e.target.value)} />
    </div>
    {!list.length ? <Empty>{all.length ? '조건에 맞는 거래처가 없습니다.' : '등록된 거래처가 없습니다.'}</Empty> :
      <section className="card flat"><div className="tbl-wrap"><table className="tbl" style={{ minWidth: 980 }}>
        <thead><tr><th>범주</th><th>회사명</th><th>이름</th><th>연락처</th><th>이메일 · 홈페이지</th><th>사무실 · 현장 주소</th><th>메모</th></tr></thead>
        <tbody>{list.map((p) => (
          <tr key={p.id}>
            <td><Pill c={COLOR[p.category]}>{catName(p)}</Pill></td>
            <td><button className="link" style={{ fontSize: 14, fontWeight: 700, textAlign: 'left' }} onClick={() => setEdit(p)}>{p.org_name}</button></td>
            <td>{p.person_name || '-'}</td>
            <td className="nw">{p.phone ? <a href={`tel:${p.phone.replace(/[^\d+]/g, '')}`}>{p.phone}</a> : '-'}</td>
            <td style={{ wordBreak: 'break-all' }}>{p.email && <div><a href={`mailto:${p.email}`}>{p.email}</a></div>}{p.homepage && <div><a href={href(p.homepage)} target="_blank" rel="noreferrer">{p.homepage}</a></div>}{!p.email && !p.homepage && '-'}</td>
            <td>{p.office_address && <div>{p.office_address}</div>}{p.site_addresses.map((s, i) => <div key={i} className="muted">현장 {i + 1} · {s}</div>)}{!p.office_address && !p.site_addresses.length && '-'}</td>
            <td style={{ whiteSpace: 'pre-line', maxWidth: 220 }}>{p.memo || '-'}</td>
          </tr>))}</tbody>
      </table></div></section>}
    {edit && <PartnerEdit p={edit === 'new' ? null : edit} onClose={() => setEdit(null)} onSaved={() => { setEdit(null); data.reload(); }} />}
  </>);
}

function PartnerEdit({ p, onClose, onSaved }: { p: Partner | null; onClose: () => void; onSaved: () => void }) {
  const toast = useToast();
  const { canEdit, profile, company, companies } = useAuth();
  const [f, setF] = useState({
    category: p?.category || '발주처', category_etc: p?.category_etc || '', org_name: p?.org_name || '', person_name: p?.person_name || '', phone: p?.phone || '',
    email: p?.email || '', homepage: p?.homepage || '', office_address: p?.office_address || '', memo: p?.memo || '',
  });
  const [sites, setSites] = useState<string[]>(p?.site_addresses.length ? p.site_addresses : ['']);
  const [busy, setBusy] = useState(false);
  const set = (k: keyof typeof f, v: string) => setF((x) => ({ ...x, [k]: v }));
  const [scan, setScan] = useState(false);
  /** 명함 → 빈칸 채우기. 칸이 없는 직책 · 부서 · 사무실 전화 · 팩스는 메모에 */
  const readCard = async (files: File[]) => {
    if (scan || !files.length) return; setScan(true);
    try {
      const c = await readDoc('card', files.slice(0, 2), p?.company_id || (company !== 'all' ? company : profile?.company_id || companies[0]?.id));
      const memo = [['직책', [c.dept, c.title].filter(Boolean).join(' ')], ['사무실', c.mobile ? c.office_phone : ''], ['팩스', c.fax]].filter(([, v]) => v).map(([l, v]) => `${l}: ${v}`).filter((l) => !f.memo.includes(l)).join('\n');
      const got = { org_name: c.org_name, person_name: c.person_name, phone: c.mobile || c.office_phone, email: c.email, homepage: c.homepage, office_address: c.address };
      if (!Object.values(got).some(Boolean)) toast('명함에서 글자를 찾지 못했습니다. 다시 찍거나 직접 입력해 주세요');
      else { setF((x) => ({ ...x, ...Object.fromEntries(Object.entries(got).filter(([, v]) => v)), memo: [x.memo, memo].filter(Boolean).join('\n') })); toast('명함을 읽었습니다. 범주를 고르고 내용을 확인한 뒤 저장하세요'); }
    } catch (e: any) { toast(e.message); }
    setScan(false);
  };
  const save = async () => {
    if (!f.org_name.trim()) return toast('회사명을 넣어 주세요');
    if (f.category === '기타' && !f.category_etc.trim()) return toast('기타 범주를 직접 입력해 주세요');
    const t = (v: string) => v.trim() || null;
    const row = { category: f.category, category_etc: f.category === '기타' ? t(f.category_etc) : null, org_name: f.org_name.trim(), person_name: t(f.person_name), phone: t(f.phone),
      email: t(f.email), homepage: t(f.homepage), office_address: t(f.office_address), memo: t(f.memo), site_addresses: sites.map((s) => s.trim()).filter(Boolean) };
    setBusy(true);
    try {
      if (p) await q(sb.from('partners').update(row).eq('id', p.id));
      else await q(sb.from('partners').insert({ ...row, company_id: company !== 'all' ? company : profile?.company_id || companies[0]?.id }));
      toast('저장했습니다'); onSaved();
    } catch (e: any) { toast('저장 실패: ' + e.message); }
    setBusy(false);
  };
  const del = async () => { if (!confirm(`'${p!.org_name}' 연락처를 지울까요?`)) return; try { await q(sb.from('partners').delete().eq('id', p!.id)); toast('지웠습니다'); onSaved(); } catch (e: any) { toast(e.message); } };
  const inp = (k: keyof typeof f, label: string, type = 'text', full = false) => (
    <div className={'field' + (full ? ' full' : '')}><label htmlFor={'pt-' + k}>{label}</label><input id={'pt-' + k} type={type} className="input" value={f[k]} disabled={!canEdit} onChange={(e) => set(k, e.target.value)} /></div>);
  return (
    <Modal title={p ? (canEdit ? '거래처 수정' : '거래처') : '거래처 등록'} onClose={onClose}
      foot={canEdit ? <>{p && <button className="btn" style={{ marginRight: 'auto' }} onClick={del}>지우기</button>}<button className="btn" onClick={onClose}>취소</button><button className="btn pri" disabled={busy} onClick={save}>저장</button></> : undefined}>
      {canEdit && <div className="field"><FileDrop multiple accept="image/*" label={scan ? '명함을 읽는 중…' : '📷 명함 사진을 찍거나 올리면 자동으로 입력 (앞 · 뒤 2장까지)'} onFiles={readCard} /><span className="muted">{SCAN_NOTE}</span></div>}
      <div className="form-grid">
        <div className="field"><label htmlFor="pt-cat">범주</label><select id="pt-cat" className="input" value={f.category} disabled={!canEdit} onChange={(e) => set('category', e.target.value)}>{CATEGORY.map((c) => <option key={c} value={c}>{c === '기타' ? '기타 (직접 입력)' : c}</option>)}</select></div>
        {f.category === '기타' ? inp('category_etc', '범주 직접 입력') : <span />}
        {inp('org_name', '회사명')}{inp('person_name', '이름')}
        {inp('phone', '연락처 (핸드폰)', 'tel')}{inp('email', '이메일', 'email')}
        {inp('homepage', '홈페이지 주소', 'text', true)}
        {inp('office_address', '사무실 주소', 'text', true)}
        <div className="field full"><span>현장 주소</span>
          {sites.map((s, i) => <div key={i} className="row" style={{ flexWrap: 'nowrap' }}>
            <input aria-label={`현장 주소 ${i + 1}`} className="input" value={s} disabled={!canEdit} onChange={(e) => setSites(sites.map((x, j) => (j === i ? e.target.value : x)))} />
            {canEdit && sites.length > 1 && <button className="btn sm" aria-label={`현장 주소 ${i + 1} 빼기`} onClick={() => setSites(sites.filter((_, j) => j !== i))}>✕</button>}</div>)}
          {canEdit && <button className="btn sm" style={{ alignSelf: 'flex-start' }} onClick={() => setSites([...sites, ''])}>+ 현장 주소 추가</button>}
        </div>
        <div className="field full"><label htmlFor="pt-memo">메모</label><textarea id="pt-memo" className="input" rows={3} value={f.memo} disabled={!canEdit} onChange={(e) => set('memo', e.target.value)} /></div>
      </div>
    </Modal>
  );
}
