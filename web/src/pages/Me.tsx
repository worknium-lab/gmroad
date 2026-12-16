// 인사정보: 내 정보(도장) · 내 문서함 · 내 연차 정보 · 기타 정보(재직증명서 · 앱 알림 · 비밀번호)
import { useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { StampCard } from '../components/StampCard';
import { PushCard } from '../components/PushCard';
import { logout } from '../lib/push';
import { sb, q } from '../lib/supabase';
import { useAuth } from '../lib/auth';
import { AP_STATUS, Approval, listApprovals } from '../lib/approval';
import { BASIS, LeaveYear, isAnnual, leaveDaysOf, leaveYears } from '../lib/leave';
import { ROLE, period, today } from '../lib/format';
import { useLoad, useToast, Loading, ErrorBox, Empty, Pill } from '../lib/ui';
import { ApprovalTable } from './space/Approval';
import ChangePassword from './ChangePassword';

const TABS = [['info', '내 정보'], ['docs', '내 문서함'], ['leave', '내 연차 정보'], ['etc', '기타 정보']] as const;
export default function Me() {
  const [sp, setSp] = useSearchParams();
  const tab = TABS.find(([k]) => k === sp.get('tab'))?.[0] || 'info';
  return (
    <>
      <div className="row between"><h1>인사정보</h1><button className="btn" onClick={() => logout()}>로그아웃</button></div>
      <div className="tabs scroll" role="tablist" aria-label="인사정보">{TABS.map(([k, l]) => <button key={k} role="tab" aria-selected={tab === k} className={tab === k ? 'on' : ''} onClick={() => setSp({ tab: k }, { replace: true })}>{l}</button>)}</div>
      {tab === 'info' ? <Info /> : tab === 'docs' ? <Docs /> : tab === 'leave' ? <Leave /> : <Etc />}
    </>
  );
}

/* ---------- 내 정보 ---------- */
function Info() {
  const { profile, companies, reload } = useAuth();
  const toast = useToast();
  const [f, setF] = useState({ name: profile?.name || '', phone: profile?.phone || '', phone_public: !!profile?.phone_public, email: profile?.email || '', address: profile?.address || '' });
  const co = companies.find((c) => c.id === profile?.company_id);
  const save = async () => { try { await q(sb.from('profiles').update(f).eq('id', profile!.id)); toast('저장했습니다'); reload(); } catch (e: any) { toast(e.message); } };
  return (
      <div className="grid g2" style={{ alignItems: 'start' }}>
        <section className="card"><div className="card-h"><h2>내 정보</h2><span className="muted">사번 · 직급 · 직책 · 부서는 관리자만 수정</span></div>
          <div className="form-grid">
            {[['아이디', profile?.username], ['역할', ROLE[profile?.role || '']], ['회사', co?.name], ['부서', profile?.dept], ['사번', profile?.emp_no], ['직급', profile?.rank], ['직책', profile?.position], ['입사일', profile?.hire_date]].map(([l, v]) =>
              <div key={l} className="field"><span>{l}</span><input aria-label={l} className="input" readOnly value={v || ''} /></div>)}
            <div className="field"><label htmlFor="m-n">이름</label><input id="m-n" className="input" value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} /></div>
            <div className="field"><label htmlFor="m-e">이메일</label><input id="m-e" className="input" value={f.email} onChange={(e) => setF({ ...f, email: e.target.value })} /></div>
            <div className="field"><label htmlFor="m-p">휴대폰</label><input id="m-p" className="input" value={f.phone} onChange={(e) => setF({ ...f, phone: e.target.value })} /></div>
            <label className="check" style={{ marginTop: 22 }}><input type="checkbox" checked={f.phone_public} onChange={(e) => setF({ ...f, phone_public: e.target.checked })} />사내 연락처에 휴대폰 공개</label>
            <div className="field full"><label htmlFor="m-a">주소</label><input id="m-a" className="input" value={f.address} onChange={(e) => setF({ ...f, address: e.target.value })} /></div>
          </div>
          <button className="btn pri" style={{ alignSelf: 'flex-end' }} onClick={save}>저장</button>
        </section>
        <StampCard />
      </div>
  );
}

/* ---------- 내 문서함 ---------- */
function Docs() {
  const { profile } = useAuth();
  const me = profile!.id;
  const [box, setBox] = useState<'mine' | 'acted'>('mine');
  const { data, loading, error } = useLoad(listApprovals, []);
  if (loading && !data) return <Loading />;
  if (error) return <ErrorBox msg={error} />;
  const mine = data!.filter((a) => a.drafter_id === me), acted = data!.filter((a) => a.approval_steps.some((s) => s.acted_by === me));
  const rows = box === 'mine' ? mine : acted;
  return (<>
    <div className="row between"><div className="subtabs" role="tablist" aria-label="내 문서함">{([['mine', '내가 상신한 문서', mine], ['acted', '내가 결재한 문서', acted]] as const).map(([k, l, r]) =>
      <button key={k} role="tab" aria-selected={box === k} className={box === k ? 'on' : ''} onClick={() => setBox(k)}>{l} {r.length}</button>)}</div>
      <Link className="btn" to="/space/approval">전자결재로 가기</Link></div>
    {rows.length ? <ApprovalTable rows={rows} /> : <Empty>{box === 'mine' ? '상신한 문서가 없습니다.' : '결재한 문서가 없습니다.'}</Empty>}
  </>);
}

/* ---------- 내 연차 정보 ---------- */
function Leave() {
  const { profile, companies, isAdmin, reload } = useAuth();
  const basis = companies.find((c) => c.id === profile?.company_id)?.leave_basis || 'hire';
  const toast = useToast();
  const hire = profile?.hire_date || '';
  const [h, setH] = useState(hire);
  const [pick, setPick] = useState<number | null>(null);
  const { data, loading, error } = useLoad(() => q<Approval[]>(sb.from('approvals').select('*').eq('drafter_id', profile!.id).eq('doc_type', '휴가신청서').order('created_at', { ascending: false })), []);
  const save = async () => {
    if (!h || h > today() || h < '1950-01-01') return toast('입사일을 확인해 주세요');
    if (!isAdmin && !confirm(`입사일을 ${h}로 저장할까요?\n한 번 저장하면 관리자만 바꿀 수 있습니다.`)) return;
    try { await q(sb.from('profiles').update({ hire_date: h }).eq('id', profile!.id)); await reload(); setPick(null); toast('저장했습니다'); } catch (e: any) { toast(e.message); }
  };
  const years = hire ? leaveYears(hire, today(), basis) : [];
  const y = years.find((x) => x.year === pick) || years[years.length - 1];
  const within = (x: LeaveYear, d?: string | null) => !!d && d >= x.from && d <= x.to;
  const docs = (x: LeaveYear) => (data || []).filter((a) => a.status !== 'draft' && within(x, a.body?.from));
  const prior = (x: LeaveYear) => (within(x, profile?.leave_used_on) ? Number(profile?.leave_used_days) || 0 : 0);   // 전자결재 전에 쓴 연차 (관리자가 넣음)
  const sum = (x: LeaveYear, st: string) => docs(x).filter((a) => a.status === st && isAnnual(a.body.kind)).reduce((s, a) => s + leaveDaysOf(a.body), 0);
  const usedIn = (x: LeaveYear) => sum(x, 'approved') + prior(x);
  const list = y ? docs(y).sort((a, b) => b.body.from.localeCompare(a.body.from)) : [];
  const before = y?.carry ? years[years.indexOf(y) - 1] : undefined;
  const carry = before ? Math.max(0, before.granted - usedIn(before)) : 0;
  const old = y ? prior(y) : 0, granted = y ? y.granted + carry : 0, used = y ? usedIn(y) : 0, wait = y ? sum(y, 'pending') : 0, left = granted - used;
  return (<>
    <section className="card"><div className="card-h"><h2>입사 정보</h2><span className="pill blue">{BASIS[basis]}</span>{hire && !isAdmin && <span className="muted">바꾸려면 관리자에게 요청하세요</span>}</div>
      <div className="row" style={{ alignItems: 'flex-end' }}>
        <div className="field"><label htmlFor="lv-h">입사일</label><input id="lv-h" type="date" className="input" max={today()} value={h} readOnly={!!hire && !isAdmin} onChange={(e) => setH(e.target.value)} /></div>
        {(!hire || isAdmin) && <button className="btn pri" disabled={!h || h === hire} onClick={save}>저장</button>}
        {years.length > 1 && <div className="field"><label htmlFor="lv-y">기간</label><select id="lv-y" className="input" value={y!.year} onChange={(e) => setPick(+e.target.value)}>{[...years].reverse().map((x) => <option key={x.year} value={x.year}>{period(x.from, x.to)} · {x.label}</option>)}</select></div>}
      </div>
      {!hire && <span className="muted">입사일을 넣으면 연차를 자동으로 계산합니다.{!isAdmin && ' 한 번 저장하면 관리자만 바꿀 수 있습니다.'}</span>}
      {hire && !y && <span className="muted">아직 입사일 전입니다.</span>}
    </section>
    {y && (error ? <ErrorBox msg={error} /> : loading && !data ? <Loading /> : <>
      <div className="lv-stats">
        <div className="stat"><span className="l">발생 연차</span><span className="v">{granted}일</span><span className="s">{y.label} · {period(y.from, y.to)}{carry ? ` · 지난해 남은 월 연차 ${carry}일 포함` : ''}</span></div>
        <div className="stat"><span className="l">사용 연차</span><span className="v">{used}일</span><span className="s">{wait ? `결재 중 ${wait}일은 빠져 있음` : old ? `이전 사용 ${old}일 포함` : '승인된 휴가신청서 기준'}</span></div>
        <div className="stat"><span className="l">남은 연차</span><span className="v" style={left < 0 ? { color: 'var(--red)' } : undefined}>{left}일</span><span className="s">{left < 0 ? '발생한 연차보다 많이 썼습니다' : '발생 - 사용'}</span></div>
      </div>
      <section className="card flat"><div className="card-h" style={{ padding: '14px 16px 0' }}><h2>사용 내역</h2><Link className="btn sm" to="/space/approval/new?type=휴가신청서">+ 휴가신청서</Link></div>
        {!list.length && !old ? <Empty>이 기간에 신청한 휴가가 없습니다.</Empty> : <div className="tbl-wrap"><table className="tbl" style={{ minWidth: 620 }}>
          <thead><tr><th>휴가 기간</th><th>종류</th><th className="r">날수</th><th className="r">연차에서 빠짐</th><th>상태</th><th>문서</th></tr></thead>
          <tbody>{list.map((a) => { const n = leaveDaysOf(a.body); return <tr key={a.id}><td className="nw">{a.body.from === a.body.to ? a.body.from.replace(/-/g, '.') : period(a.body.from, a.body.to)}</td><td>{a.body.kind}</td><td className="r">{n}일</td>
            <td className="r">{isAnnual(a.body.kind) && a.status === 'approved' ? n + '일' : '-'}</td><td><Pill c={AP_STATUS[a.status][1]}>{AP_STATUS[a.status][0]}</Pill></td><td><Link to={'/space/approval/' + a.id}>{a.doc_no || a.title}</Link></td></tr>; })}
            {old > 0 && <tr><td className="nw">{profile!.leave_used_on!.replace(/-/g, '.')}까지</td><td>이전 사용</td><td className="r">{old}일</td><td className="r">{old}일</td><td>-</td><td className="muted">관리자 입력</td></tr>}</tbody>
        </table></div>}
      </section>
      <span className="muted">{basis === 'fiscal'
        ? '회계연도 기준으로 계산합니다: 입사한 해는 한 달마다 1일, 다음 해 1월 1일에 일한 날만큼 나눈 15일(0.5일 단위로 올림)과 입사 1년까지의 월 연차(모두 최대 11일), 그다음부터 매년 1월 1일에 15일, 근속 3년부터 2년마다 1일씩 늘어 최대 25일.'
        : '입사일 기준으로 계산합니다: 1년 미만은 한 달마다 1일(최대 11일), 1년부터 15일, 3년부터 2년마다 1일씩 늘어 최대 25일.'} 개근 · 출근율(80%)은 채운 것으로 봅니다. 전자결재로 신청하지 않고 쓴 연차는 관리자에게 알려 주세요 (사용자 / 권한 › 이전 사용 연차).</span>
    </>)}
  </>);
}

/* ---------- 기타 정보 ---------- */
function Etc() {
  const { profile, companies } = useAuth();
  const [purpose, setPurpose] = useState('금융기관 제출용');
  const co = companies.find((c) => c.id === profile?.company_id);
  const print = () => {
    const w = window.open('', '_blank'); if (!w) return;
    const e = (v: any) => String(v ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' } as any)[c]);
    const d = new Date();
    w.document.write(`<!doctype html><html lang="ko"><head><meta charset="utf-8"><title>재직증명서</title><style>
      body{font-family:'Noto Sans KR',sans-serif;margin:0;padding:60px 70px;color:#1A2233}h1{text-align:center;letter-spacing:.5em;font-size:30px;margin:20px 0 48px}
      table{width:100%;border-collapse:collapse;font-size:15px}th,td{border:1px solid #8A94A6;padding:12px 14px;text-align:left}th{background:#F4F6F9;width:140px}
      p{text-align:center;font-size:16px;margin:56px 0 24px}.d{text-align:center;font-size:16px}.s{text-align:center;font-size:18px;font-weight:700;margin-top:64px}@page{size:A4;margin:0}</style></head><body>
      <h1>재직증명서</h1><table>
      <tr><th>성명</th><td>${e(profile?.name || '')}</td></tr><tr><th>사번</th><td>${e(profile?.emp_no || '')}</td></tr><tr><th>주소</th><td>${e(profile?.address || '')}</td></tr>
      <tr><th>소속 · 부서</th><td>${e(co?.name || '')} ${e(profile?.dept || '')}</td></tr><tr><th>직급 · 직책</th><td>${e([profile?.rank, profile?.position].filter(Boolean).join(' · '))}</td></tr>
      <tr><th>재직기간</th><td>${e(profile?.hire_date || '')} ~ 현재</td></tr><tr><th>용도</th><td>${e(purpose)}</td></tr></table>
      <p>위 사람은 당사에 재직하고 있음을 증명합니다.</p><div class="d">${d.getFullYear()}년 ${d.getMonth() + 1}월 ${d.getDate()}일</div>
      <div class="s">${e(co?.name || '')} &nbsp; 대표 ${e(co?.ceo || '')} &nbsp; (인)</div><div style="text-align:center;font-size:12px;color:#5B6577;margin-top:12px">${e(co?.address || '')}${co?.biz_no ? ' · 사업자번호 ' + e(co.biz_no) : ''}</div>
      <script>setTimeout(()=>print(),300)</script></body></html>`);
    w.document.close();
    sb.from('activity_log').insert({ user_id: profile!.id, action: '재직증명서 발급', target: purpose });
  };
  return (
      <div className="grid g2" style={{ alignItems: 'start' }}>
        <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
          <section className="card"><h2>재직증명서 발급</h2>
            <div className="field"><label htmlFor="m-pu">용도</label><select id="m-pu" className="input" value={purpose} onChange={(e) => setPurpose(e.target.value)}>{['금융기관 제출용', '관공서 제출용', '기타'].map((x) => <option key={x}>{x}</option>)}</select></div>
            <button className="btn pri" onClick={print}>미리보기 · 인쇄 (PDF 저장 가능)</button>
            <span className="muted">인사정보와 관리자 › 사용자 / 권한 › 회사 관리의 회사 정보가 들어갑니다. 발급 이력이 남습니다.</span>
          </section>
          <section className="card"><ChangePassword /></section>
        </div>
        <PushCard />
      </div>
  );
}
