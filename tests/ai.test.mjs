// AI 설정 · 글자 인식 API 시험: 가짜 DB · 가짜 AI 서버로 확인 (실제 AI는 부르지 않음)
//   cd tests && npm run test:ai   (api/ 에 npm install 이 되어 있어야 함)
process.env.SUPABASE_URL = 'http://db.test'; process.env.SUPABASE_SERVICE_ROLE_KEY = 'service-key-for-test'; delete process.env.ANTHROPIC_API_KEY;
const T = { ai_settings: [], companies: [{ id: 'c1', name: '가' }, { id: 'c2', name: '나' }], activity_log: [] };
const calls = []; let reply = null;
const J = (o, status = 200) => new Response(JSON.stringify(o), { status, headers: { 'content-type': 'application/json' } });
globalThis.fetch = async (url, o = {}) => {
  const u = new URL(String(url?.url || url)), h = new Headers(o.headers), b = o.body ? JSON.parse(o.body) : null;
  if (u.host === 'db.test') {
    const t = u.pathname.split('/').pop(); const eq = [...u.searchParams].filter(([, v]) => v.startsWith('eq.')).map(([k, v]) => [k, v.slice(3)]);
    const hit = (r) => eq.every(([k, v]) => r[k] === v);
    if (o.method === 'POST') { if (t === 'ai_settings') T[t] = T[t].filter((r) => r.company_id !== b.company_id); T[t].push(b); return J([b], 201); }
    if (o.method === 'DELETE') { T[t] = T[t].filter((r) => !hit(r)); return new Response(null, { status: 204 }); }
    return J(T[t].filter(hit));
  }
  calls.push({ url: u.href, h, b }); return reply(u, b);
};
const { aiRoutes } = await import('../api/ai/routes.mjs'); const { ocrRoutes } = await import('../api/ocr/routes.mjs'); const { ask, aiFor } = await import('../api/ai/client.mjs');
let bad = 0; const check = (n, v) => { if (!v) bad++; console.log(v ? 'PASS' : 'FAIL', n); };
const err = async (p) => { try { await p; return null; } catch (e) { return Array.isArray(e) ? e : [0, e.message]; } };
const adm = { id: 'u1', role: 'company_admin', company_id: 'c1' }, staff = { id: 'u2', role: 'staff', company_id: 'c1' }, sys = { id: 'u3', role: 'system_admin', company_id: null };
const save = (me, b) => aiRoutes['POST /api/admin/ai'](me, b), models = (me, b) => aiRoutes['POST /api/admin/ai/models'](me, b), ocr = (me, b) => ocrRoutes['POST /api/ocr'](me, b);
const KEY = 'sk-test-0123456789-WXYZ', files = [{ type: 'image/jpeg', data: 'AAAA' }, { type: 'application/pdf', data: 'BBBB' }];
const answer = (p, text) => (p.includes('anthropic') ? J({ stop_reason: 'end_turn', content: [{ type: 'thinking', thinking: '' }, { type: 'text', text }] })
  : p.includes('google') ? J({ candidates: [{ finishReason: 'STOP', content: { parts: [{ thought: true, text: '생각' }, { text }] } }] })
  : J({ status: 'completed', output: [{ type: 'reasoning' }, { type: 'message', content: [{ type: 'output_text', text }] }] }));

check('설정 없으면 글자 인식은 안내', (await err(ocr(staff, { kind: 'card', files })))?.[0] === 503);
check('직원은 설정 못 봄 · 못 바꿈', (await err(aiRoutes['GET /api/admin/ai'](staff)))?.[0] === 403 && (await err(save(staff, { company_id: 'c1', provider: 'claude', model: 'm', key: KEY })))?.[0] === 403);
check('남의 회사는 못 바꿈', (await err(save(adm, { company_id: 'c2', provider: 'claude', model: 'm', key: KEY })))?.[0] === 403 && (await err(aiRoutes['POST /api/admin/ai/delete'](adm, { company_id: 'c2' })))?.[0] === 403);
check('이상한 키 · 제공사 · 모델 막음', (await err(save(adm, { company_id: 'c1', provider: 'claude', model: 'm', key: '한글 키입니다 열글자' })))?.[0] === 400 && (await err(save(adm, { company_id: 'c1', provider: 'constructor', model: 'm', key: KEY })))?.[0] === 400 && (await err(save(adm, { company_id: 'c1', provider: 'gemini', model: '../x', key: KEY })))?.[0] === 400 && !calls.length);

const LIST = { claude: { data: [{ id: 'claude-opus-5-5', display_name: 'Claude Opus 5.5' }, { id: 'claude-sonnet-5-5', display_name: 'Claude Sonnet 5.5' }] },
  gemini: { models: [{ name: 'models/gemini-4-hydrogen', displayName: 'H', supportedGenerationMethods: ['generateContent'] }, { name: 'models/gemini-4-live', supportedGenerationMethods: ['generateContent'] }, { name: 'models/text-embedding', supportedGenerationMethods: ['embedContent'] }] },
  openai: { data: [{ id: 'gpt-6.2-sol', created: 2 }, { id: 'gpt-6-audio', created: 3 }, { id: 'whisper-1', created: 1 }] } };
const BEST = { claude: 'claude-sonnet-5-5', gemini: 'gemini-4-hydrogen', openai: 'gpt-6.2-sol' };
const card = JSON.stringify({ org_name: '시험(주)', person_name: '홍', title: '', dept: '', mobile: '010', office_phone: '', fax: '', email: '', homepage: '', address: '' });
for (const p of ['claude', 'gemini', 'openai']) {
  reply = () => J(LIST[p]); const l = await models(adm, { company_id: 'c1', provider: p, key: KEY });
  check(`${p}: 모델 목록 · 추천`, l.best === BEST[p] && l.models.length === (p === 'claude' ? 2 : 1) && !calls.at(-1).url.includes(KEY));
  reply = (u) => answer(u.host, '{"ok":"ok"}'); await save(adm, { company_id: 'c1', provider: p, model: BEST[p], key: KEY });
  const row = T.ai_settings[0]; check(`${p}: 키는 암호화, 끝 4자리만`, T.ai_settings.length === 1 && !JSON.stringify(row).includes(KEY) && row.key_last4 === 'WXYZ' && !JSON.stringify(await aiRoutes['GET /api/admin/ai'](adm)).includes(KEY) && (await aiFor('c1')).key === KEY);
  reply = (u) => answer(u.host, card); const r = await ocr(staff, { kind: 'card', files }); const c = calls.at(-1), s = JSON.stringify(c.b);
  check(`${p}: 명함 읽기`, r.org_name === '시험(주)' && r.mobile === '010' && s.includes('AAAA') && s.includes('BBBB') && s.includes('"additionalProperties":false'));
  check(`${p}: 키는 머리글로`, (c.h.get('x-api-key') || c.h.get('x-goog-api-key') || c.h.get('authorization')).includes(KEY) && !s.includes(KEY));
  reply = () => J({ error: { message: p === 'gemini' ? 'API key not valid. Please pass a valid API key.' : 'bad key' } }, p === 'gemini' ? 400 : 401);
  const e = await err(ocr(staff, { kind: 'card', files })); check(`${p}: 키가 틀리면 안내`, e[0] === 502 && e[1].includes('API 키가 맞지 않'));
}
check('저장된 키로 모델만 바꿈', await (async () => { reply = (u) => answer(u.host, '{"ok":"ok"}'); await save(adm, { company_id: 'c1', provider: 'openai', model: 'gpt-6-luna', key: '' }); return (await aiFor('c1')).key === KEY && T.ai_settings[0].model === 'gpt-6-luna'; })());
check('제공사를 바꾸면 키를 다시 받음', (await err(save(adm, { company_id: 'c1', provider: 'claude', model: 'm' })))?.[0] === 400);
reply = () => J({ error: { message: 'no', code: 'insufficient_quota' } }, 429); check('시험에 실패하면 저장 안 함 · 잔액 안내', (await err(save(adm, { company_id: 'c1', provider: 'openai', model: 'gpt-x', key: KEY })))[1].includes('잔액') && T.ai_settings[0].model === 'gpt-6-luna');
reply = () => J({ status: 'incomplete', incomplete_details: { reason: 'max_output_tokens' }, output: [] }); check('끝까지 답하지 못하면 오류', (await err(ocr(staff, { kind: 'card', files })))?.[0] === 502);
const n = []; reply = (u, b) => { n.push(b.output_config?.effort); return b.output_config?.effort ? J({ error: { message: 'This model does not support the effort parameter.' } }, 400) : answer('anthropic', 'ok'); };
check('effort 를 모르는 모델은 빼고 다시', (await ask({ provider: 'claude', model: 'm', key: KEY }, { system: 's', text: 't', effort: 'low' })) === 'ok' && n.length === 2);
reply = (u) => answer(u.host, card); check('시스템 관리자는 고른 회사의 설정으로', (await ocr(sys, { kind: 'card', files, company_id: 'c1' })).person_name === '홍' && (await err(ocr(sys, { kind: 'card', files })))?.[0] === 503 && (await err(ocr({ ...staff, company_id: 'c2' }, { kind: 'card', files, company_id: 'c1' })))?.[0] === 503);
process.env.SUPABASE_SERVICE_ROLE_KEY = 'changed'; check('서비스 키가 바뀌면 꺼짐으로', (await aiFor('c1')) === null); process.env.SUPABASE_SERVICE_ROLE_KEY = 'service-key-for-test';
await aiRoutes['POST /api/admin/ai/delete'](adm, { company_id: 'c1' }); check('지우면 꺼짐', (await aiFor('c1')) === null); process.env.ANTHROPIC_API_KEY = 'env-key'; check('설정 없으면 서버 기본 키', (await aiFor('c1')).key === 'env-key');
check('기록에 키가 남지 않음', T.activity_log.length > 3 && !JSON.stringify(T.activity_log).includes(KEY));
process.exit(bad ? 1 : 0);
