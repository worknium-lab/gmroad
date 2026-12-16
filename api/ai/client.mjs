// AI 호출 한 곳: Claude · Gemini · ChatGPT. 회의록 요약 · 글자 인식이 모두 여기를 씀
//   회사별 설정(ai_settings)이 있으면 그 키를, 없으면 서버 .env 의 ANTHROPIC_API_KEY(Claude)를 씀
import { createCipheriv, createDecipheriv, hkdfSync, randomBytes } from 'node:crypto';
import { admin } from '../lib.mjs';

export const PROVIDERS = {
  claude: { name: 'Claude', prefer: ['claude-sonnet-5-5', 'claude-opus-5-5'] },
  gemini: { name: 'Gemini', prefer: ['gemini-4-hydrogen', 'gemini-3.8-flash', 'gemini-3.5-flash-lite'] },
  openai: { name: 'ChatGPT', prefer: ['gpt-6.2-sol', 'gpt-6.1-terra'] },
};
export class AiError extends Error { constructor(message, kind) { super(message); this.kind = kind; } }   // kind: key · quota · model · busy · other

// ---------- 키 암호화 (서버의 서비스 키가 있어야만 풀림. 백업 파일만으로는 못 읽음) ----------
const secret = () => Buffer.from(hkdfSync('sha256', process.env.SUPABASE_SERVICE_ROLE_KEY, 'gm', 'gm-ai-key-v1', 32));
export function seal(key, companyId, provider) {
  const iv = randomBytes(12), c = createCipheriv('aes-256-gcm', secret(), iv); c.setAAD(Buffer.from(companyId + provider));
  const d = Buffer.concat([c.update(key, 'utf8'), c.final()]);
  return Buffer.concat([iv, c.getAuthTag(), d]).toString('base64');
}
export function unseal(enc, companyId, provider) {
  const b = Buffer.from(enc, 'base64'), d = createDecipheriv('aes-256-gcm', secret(), b.subarray(0, 12)); d.setAAD(Buffer.from(companyId + provider));
  d.setAuthTag(b.subarray(12, 28));
  return Buffer.concat([d.update(b.subarray(28)), d.final()]).toString('utf8');
}

const envAi = () => (process.env.ANTHROPIC_API_KEY ? { provider: 'claude', model: process.env.CLAUDE_MODEL || 'claude-sonnet-5-5', key: process.env.ANTHROPIC_API_KEY } : null);
/** 이 회사가 쓸 AI. 없으면 null */
export async function aiFor(companyId) {
  if (companyId) {
    const { data: s, error } = await admin.from('ai_settings').select('*').eq('company_id', companyId).maybeSingle();
    if (error) throw new Error('AI 설정을 읽지 못했습니다: ' + error.message);
    if (s) {
      try { return { provider: s.provider, model: s.model, key: unseal(s.key_enc, companyId, s.provider) }; }
      catch { console.error('AI 키를 풀 수 없음 (서비스 키가 바뀌었으면 다시 입력해야 함)'); return null; }
    }
  }
  return envAi();
}

// ---------- 제공사별 요청 ----------
const JSON_H = { 'content-type': 'application/json' };
const headers = (ai) => (ai.provider === 'claude' ? { 'x-api-key': ai.key, 'anthropic-version': '2023-06-01' } : ai.provider === 'gemini' ? { 'x-goog-api-key': ai.key } : { authorization: 'Bearer ' + ai.key });

const build = {
  claude: (ai, o) => ['https://api.anthropic.com/v1/messages', {
    model: ai.model, max_tokens: o.maxTokens, system: o.system,
    messages: [{ role: 'user', content: [...o.files.map((f) => ({ type: f.type === 'application/pdf' ? 'document' : 'image', source: { type: 'base64', media_type: f.type, data: f.data } })), { type: 'text', text: o.text }] }],
    ...(o.schema || o.effort ? { output_config: { ...(o.effort ? { effort: o.effort } : {}), ...(o.schema ? { format: { type: 'json_schema', schema: o.schema } } : {}) } } : {}),
  }],
  gemini: (ai, o) => [`https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(ai.model)}:generateContent`, {
    systemInstruction: { parts: [{ text: o.system }] },
    contents: [{ role: 'user', parts: [...o.files.map((f) => ({ inlineData: { mimeType: f.type, data: f.data } })), { text: o.text }] }],
    generationConfig: { maxOutputTokens: o.maxTokens, ...(o.schema ? { responseMimeType: 'application/json', responseJsonSchema: o.schema } : {}) },
  }],
  openai: (ai, o) => ['https://api.openai.com/v1/responses', {
    model: ai.model, instructions: o.system, max_output_tokens: o.maxTokens, store: false,
    input: [{ role: 'user', content: [...o.files.map((f, i) => (f.type === 'application/pdf'
      ? { type: 'input_file', filename: `doc${i + 1}.pdf`, file_data: `data:${f.type};base64,${f.data}` }
      : { type: 'input_image', image_url: `data:${f.type};base64,${f.data}`, detail: 'high' })), { type: 'input_text', text: o.text }] }],
    ...(o.schema ? { text: { format: { type: 'json_schema', name: 'answer', strict: true, schema: o.schema } } } : {}),
  }],
};
/** 응답 → 글자. 끝까지 답하지 못했으면 오류 */
const read = {
  claude: (j) => [j.stop_reason === 'end_turn', j.stop_reason, (j.content || []).filter((c) => c.type === 'text').map((c) => c.text).join('')],
  gemini: (j) => { const c = j.candidates?.[0]; return [c?.finishReason === 'STOP', c?.finishReason || j.promptFeedback?.blockReason, (c?.content?.parts || []).filter((p) => !p.thought).map((p) => p.text || '').join('')]; },
  openai: (j) => { const c = (j.output || []).flatMap((x) => x.content || []); const no = c.some((x) => x.type === 'refusal'); return [j.status === 'completed' && !no, no ? 'refusal' : j.incomplete_details?.reason || j.status, c.filter((x) => x.type === 'output_text').map((x) => x.text).join('')]; },
};

function fail(ai, status, j) {
  const n = PROVIDERS[ai.provider].name, m = String(j?.error?.message || status).slice(0, 300), code = j?.error?.code;
  if (status === 401 || status === 403 || /api[ _-]?key not valid|invalid.{0,10}api[ _-]?key/i.test(m)) return new AiError(`${n} API 키가 맞지 않거나 권한이 없습니다`, 'key');
  if (status === 402 || code === 'insufficient_quota' || /credit balance|billing/i.test(m)) return new AiError(`${n} 사용 한도나 잔액이 부족합니다`, 'quota');
  if (status === 429) return new AiError(`${n} 사용량이 많아 잠시 막혔습니다`, 'quota');
  if (status === 404) return new AiError(`${n}에서 이 모델을 쓸 수 없습니다 (${ai.model})`, 'model');
  if (status >= 500) return new AiError(`${n} 서버가 응답하지 않습니다`, 'busy');
  return new AiError(`${n} 오류: ${m}`, 'other');
}

/** ask(ai, { system, text, files: [{ type, data(base64) }], schema, effort, maxTokens }) → 글자 */
export async function ask(ai, { system, text, files = [], schema, effort, maxTokens = 8000, retry = 3, timeout = 10 * 60 * 1000 }) {
  if (!ai) throw new AiError('AI 설정이 없습니다 (관리자 › AI 설정)', 'key');
  for (let attempt = 0; ; attempt++) {
    const [url, body] = build[ai.provider](ai, { system, text, files, schema, effort, maxTokens });
    const r = await fetch(url, { method: 'POST', body: JSON.stringify(body), headers: { ...JSON_H, ...headers(ai) }, signal: AbortSignal.timeout(timeout) });
    const j = await r.json().catch(() => ({}));
    if (r.ok) { const [done, why, out] = read[ai.provider](j); if (!done) throw new AiError('AI가 답을 끝내지 못했습니다: ' + why, 'other'); return out; }
    if (r.status === 400 && effort && /effort/i.test(j.error?.message || '')) { effort = undefined; continue; }   // 예전 모델은 effort 를 모름
    const e = fail(ai, r.status, j);
    if ((r.status === 429 || r.status >= 500) && j.error?.code !== 'insufficient_quota' && attempt < retry) { await new Promise((ok) => setTimeout(ok, 5000 * (attempt + 1))); continue; }
    throw e;
  }
}

/** 이 키로 쓸 수 있는 모델 → { models: [{ id, name }], best } */
export async function listModels(ai) {
  const url = { claude: 'https://api.anthropic.com/v1/models?limit=100', gemini: 'https://generativelanguage.googleapis.com/v1beta/models?pageSize=1000', openai: 'https://api.openai.com/v1/models' }[ai.provider];
  const r = await fetch(url, { headers: headers(ai), signal: AbortSignal.timeout(20000) });
  const j = await r.json().catch(() => ({}));
  if (!r.ok) throw fail(ai, r.status, j);
  let models;
  if (ai.provider === 'claude') models = (j.data || []).map((m) => ({ id: m.id, name: m.display_name || m.id }));
  else if (ai.provider === 'gemini') models = (j.models || []).filter((m) => (m.supportedGenerationMethods || []).includes('generateContent') && /^models\/gemini-/.test(m.name) && !/image|tts|audio|live|embedding|robotics|computer|translate/.test(m.name)).map((m) => ({ id: m.name.slice(7), name: m.displayName || m.name.slice(7) }));
  else models = (j.data || []).filter((m) => /^gpt-\d/.test(m.id) && !/audio|realtime|image|tts|transcribe|search|instruct|codex/.test(m.id)).sort((a, b) => (b.created || 0) - (a.created || 0)).map((m) => ({ id: m.id, name: m.id }));
  if (!models.length) throw new AiError('이 키로 쓸 수 있는 모델이 없습니다', 'model');
  return { models, best: PROVIDERS[ai.provider].prefer.find((p) => models.some((m) => m.id === p)) || models[0].id };
}

/** 응답에서 JSON 꺼내기 (```json 감싸도 됨) */
export function parseJson(text) {
  const t = String(text || '').trim();
  const m = /```(?:json)?\s*([\s\S]*?)```/.exec(t);
  const s = m ? m[1] : t.slice(t.indexOf('{'), t.lastIndexOf('}') + 1);
  return JSON.parse(s);
}
