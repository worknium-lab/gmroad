// 관리자 › AI 설정: 회사마다 AI 제공사 · 모델 · API 키. 키는 다시 보여 주지 않음(끝 4자리만)
import { admin } from '../lib.mjs';
import { AiError, PROVIDERS, ask, listModels, parseJson, seal, unseal } from './client.mjs';

/** 회사 관리자는 자기 회사만, 시스템 관리자는 모든 회사 */
async function company(me, id) {
  if (me.role !== 'system_admin' && !(me.role === 'company_admin' && me.company_id && id === me.company_id)) throw [403, '자기 회사의 관리자만 바꿀 수 있습니다'];
  const { data: c } = await admin.from('companies').select('id, name').eq('id', String(id || '')).maybeSingle();
  if (!c) throw [404, '회사가 없습니다'];
  return c;
}
/** 새로 넣은 키, 비어 있으면 저장된 키 */
async function pick(c, b) {
  if (!Object.hasOwn(PROVIDERS, String(b.provider))) throw [400, 'AI를 골라 주세요'];
  const key = String(b.key || '').trim();
  if (key) { if (!/^[\x21-\x7e]{10,400}$/.test(key)) throw [400, 'API 키 모양이 맞지 않습니다. 다시 복사해 넣어 주세요']; return { provider: b.provider, key }; }
  const { data: s } = await admin.from('ai_settings').select('*').eq('company_id', c.id).maybeSingle();
  if (!s || s.provider !== b.provider) throw [400, 'API 키를 넣어 주세요'];
  try { return { provider: b.provider, key: unseal(s.key_enc, c.id, s.provider) }; } catch { throw [400, '저장된 키를 읽을 수 없습니다. 키를 다시 넣어 주세요']; }
}
const guard = async (fn) => { try { return await fn(); } catch (e) { if (e instanceof AiError) throw [400, e.message]; if (Array.isArray(e)) throw e; console.error('AI 연결 실패', e.message); throw [502, 'AI 서버에 연결하지 못했습니다. 잠시 뒤 다시 해 주세요']; } };
const log = (me, action, target) => admin.from('activity_log').insert({ user_id: me.id, action, target });

export const aiRoutes = {
  'GET /api/admin/ai': async (me) => {
    if (!['system_admin', 'company_admin'].includes(me.role)) throw [403, '관리자만 볼 수 있습니다'];
    let qy = admin.from('ai_settings').select('company_id, provider, model, key_last4, updated_at');
    if (me.role !== 'system_admin') qy = qy.eq('company_id', me.company_id);
    const { data, error } = await qy;
    if (error) throw [500, error.message];
    return { settings: data, server_default: !!process.env.ANTHROPIC_API_KEY };
  },
  /** 키 확인 + 쓸 수 있는 모델 */
  'POST /api/admin/ai/models': async (me, b) => { const c = await company(me, b.company_id); return guard(async () => listModels(await pick(c, b))); },
  /** 실제로 한 번 물어본 뒤에만 저장 */
  'POST /api/admin/ai': async (me, b) => {
    const c = await company(me, b.company_id), model = String(b.model || '');
    if (!/^[\w.:-]{1,100}$/.test(model)) throw [400, '모델을 골라 주세요'];
    const ai = { ...(await pick(c, b)), model };
    await guard(async () => {
      const schema = { type: 'object', properties: { ok: { type: 'string' } }, required: ['ok'], additionalProperties: false };
      const out = await ask(ai, { system: '연결 확인입니다.', text: 'ok 칸에 "ok" 라고만 답하세요.', schema, effort: 'low', maxTokens: 2000, retry: 0, timeout: 60000 });
      try { parseJson(out); } catch { throw new AiError('이 모델은 정해진 칸 채우기를 못 합니다. 다른 모델을 골라 주세요', 'model'); }
    });
    const { error } = await admin.from('ai_settings').upsert({ company_id: c.id, provider: ai.provider, model, key_enc: seal(ai.key, c.id, ai.provider), key_last4: ai.key.slice(-4), updated_by: me.id, updated_at: new Date().toISOString() });
    if (error) throw [500, error.message];
    await log(me, 'AI 설정 저장', `${c.name} · ${PROVIDERS[ai.provider].name} ${model}`);
    return { ok: true };
  },
  'POST /api/admin/ai/delete': async (me, b) => {
    const c = await company(me, b.company_id);
    const { error } = await admin.from('ai_settings').delete().eq('company_id', c.id);
    if (error) throw [500, error.message];
    await log(me, 'AI 설정 지움', c.name);
    return { ok: true };
  },
};
