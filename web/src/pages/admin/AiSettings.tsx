// 관리자 › AI 설정: 회사마다 쓸 AI(클로드 · 제미나이 · 챗GPT)와 API 키
import { useState } from 'react';
import { api } from '../../lib/supabase';
import { useAuth } from '../../lib/auth';
import { dt } from '../../lib/format';
import { useLoad, useToast, Loading, ErrorBox, Pill, Seg } from '../../lib/ui';

type P = 'claude' | 'gemini' | 'openai';
type Setting = { company_id: string; provider: P; model: string; key_last4: string; updated_at: string };
const AI: Record<P, { name: string; url: string; site: string }> = {
  claude: { name: '클로드 (Claude)', url: 'https://platform.claude.com/settings/keys', site: 'Claude 콘솔' },
  gemini: { name: '제미나이 (Gemini)', url: 'https://aistudio.google.com/apikey', site: 'Google AI Studio' },
  openai: { name: '챗GPT (ChatGPT)', url: 'https://platform.openai.com/api-keys', site: 'OpenAI 플랫폼' },
};

export default function AiSettings() {
  const { companies, company, isSys, profile } = useAuth();
  const [pick, setPick] = useState('');
  const data = useLoad<{ settings: Setting[]; server_default: boolean }>(() => api('/admin/ai'), []);
  if (data.loading && !data.data) return <Loading />;
  if (data.error) return <ErrorBox msg={data.error} />;
  const id = isSys ? pick || (company !== 'all' ? company : profile?.company_id || companies[0]?.id || '') : profile?.company_id || '';
  const cur = data.data!.settings.find((s) => s.company_id === id) || null;
  return (<>
    <div><h1>AI 설정</h1><p className="sub" style={{ margin: '4px 0 0' }}>명함 · 차량등록증 · 보험증권 · 정비내역서 자동 입력과 회의록 요약 · 손글씨 읽기에 씁니다.</p></div>
    {isSys && companies.length > 1 && <div className="field" style={{ maxWidth: 320 }}><label htmlFor="ai-co">회사</label><select id="ai-co" className="input" value={id} onChange={(e) => setPick(e.target.value)}>{companies.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}</select></div>}
    {id ? <Form key={id + (cur?.updated_at || '')} id={id} cur={cur} fallback={data.data!.server_default} onSaved={data.reload} /> : <div className="banner">계정에 회사가 정해져 있지 않습니다.</div>}
    <section className="card"><h2>알아 두세요</h2>
      <ul className="sub" style={{ margin: 0, paddingLeft: 18, display: 'grid', gap: 6 }}>
        <li>사용료는 API 키를 만든 AI 회사에서 따로 청구합니다. 클로드 · 챗GPT 월 구독과는 별개입니다.</li>
        <li>자동 입력이나 요약을 할 때 그 사진 · PDF · 회의 글이 고른 AI 회사로 보내집니다. 녹음 파일은 보내지 않습니다.</li>
        <li>키는 암호로 바꿔 저장하고, 저장한 뒤에는 관리자도 끝 4자리만 볼 수 있습니다.</li>
      </ul></section>
  </>);
}

function Form({ id, cur, fallback, onSaved }: { id: string; cur: Setting | null; fallback: boolean; onSaved: () => Promise<void> }) {
  const toast = useToast();
  const [provider, setProvider] = useState<P>(cur?.provider || 'claude');
  const [key, setKey] = useState('');
  const [model, setModel] = useState(cur?.model || '');
  const [models, setModels] = useState<{ id: string; name: string }[]>(cur ? [{ id: cur.model, name: cur.model }] : []);
  const [busy, setBusy] = useState('');
  const [err, setErr] = useState('');
  const same = cur?.provider === provider;          // 저장된 키를 그대로 쓸 수 있음
  const run = async (what: string, fn: () => Promise<void>) => { setBusy(what); setErr(''); try { await fn(); } catch (e: any) { setErr(e.message); } setBusy(''); };
  const swap = (p: P) => { setProvider(p); setKey(''); setErr(''); const s = cur?.provider === p; setModel(s ? cur!.model : ''); setModels(s ? [{ id: cur!.model, name: cur!.model }] : []); };
  const check = () => run('check', async () => {
    const r = await api('/admin/ai/models', { company_id: id, provider, key });
    setModels(r.models); setModel(r.models.some((m: any) => m.id === model) ? model : r.best); toast('연결되었습니다. 모델을 확인하고 저장하세요');
  });
  const save = () => run('save', async () => { await api('/admin/ai', { company_id: id, provider, model, key }); toast('저장했습니다. 이제 자동 입력을 쓸 수 있습니다'); await onSaved(); });
  const del = () => { if (confirm('저장한 API 키를 지울까요? 지우면 자동 입력과 요약이 꺼질 수 있습니다.')) run('del', async () => { await api('/admin/ai/delete', { company_id: id }); toast('지웠습니다'); await onSaved(); }); };
  return (
    <section className="card">
      <div className="row"><h2>사용할 AI</h2>{cur ? <Pill c="green">사용 중 · {AI[cur.provider].name}</Pill> : fallback ? <Pill c="blue">서버 기본 설정(클로드) 사용 중</Pill> : <Pill c="orange">꺼짐</Pill>}</div>
      {cur && <span className="muted">모델 {cur.model} · 키 ····{cur.key_last4} · {dt(cur.updated_at)} 저장</span>}
      <Seg<P> label="AI 고르기" value={provider} onChange={swap} items={(Object.keys(AI) as P[]).map((p) => [p, AI[p].name])} />
      <div className="field"><label htmlFor="ai-key">API 키</label>
        <div className="row"><input id="ai-key" className="input" type="password" autoComplete="new-password" spellCheck={false} style={{ flex: '1 1 240px', width: 'auto' }} placeholder={same ? `저장된 키 ····${cur!.key_last4} (바꿀 때만 입력)` : '복사한 키를 붙여 넣으세요'} value={key} onChange={(e) => { setKey(e.target.value); if (!same) { setModels([]); setModel(''); } }} />
          <button className="btn" disabled={!!busy || (!key.trim() && !same)} onClick={check}>{busy === 'check' ? '확인 중…' : '연결 확인'}</button></div>
        <a href={AI[provider].url} target="_blank" rel="noreferrer">{AI[provider].site}에서 키 만들기 ↗</a></div>
      <div className="field"><label htmlFor="ai-model">모델</label><select id="ai-model" className="input" value={model} disabled={!models.length} onChange={(e) => setModel(e.target.value)}>{!models.length && <option value="">연결 확인을 먼저 눌러 주세요</option>}{models.map((m) => <option key={m.id} value={m.id}>{m.name === m.id ? m.id : `${m.name} (${m.id})`}</option>)}</select></div>
      {err && <div className="banner red" role="alert">{err}</div>}
      <div className="row"><button className="btn pri" disabled={!!busy || !model} onClick={save}>{busy === 'save' ? '시험해 보는 중…' : '저장'}</button>{cur && <button className="btn" disabled={!!busy} onClick={del}>키 지우기</button>}<span className="muted">저장할 때 짧게 한 번 물어봐서 되는지 확인합니다.</span></div>
    </section>
  );
}
