import { createClient } from '@supabase/supabase-js';

type Cfg = { SUPABASE_URL: string; SUPABASE_ANON_KEY: string; API_URL: string };
/** 앱이 놓인 주소 ('/gmroad/') */
export const BASE = import.meta.env.BASE_URL;
export const cfg: Cfg = (window as any).__GM_CONFIG__ || { SUPABASE_URL: '', SUPABASE_ANON_KEY: '', API_URL: BASE + 'api' };

/** 체험(게스트) 계정: 저장은 DB가 막음(033). 여기서는 안내 문구를 맞추고, 화면이 저절로 하는 기록(읽음 표시 등)은 조용히 넘김 */
export const GUEST_MSG = '체험 계정이라 저장되지 않습니다. 화면은 자유롭게 눌러 보세요.';
let guest = false;
export const setGuest = (v: boolean) => { guest = v; };
const QUIET = ['post_reads', 'notifications', 'activity_log', 'push_subscriptions'];
const guestFetch: typeof fetch = async (input, init) => {
  const method = (init?.method || 'GET').toUpperCase();
  if (!guest || method === 'GET' || method === 'HEAD') return fetch(input, init);
  const path = new URL(input instanceof Request ? input.url : String(input), location.href).pathname;
  const table = path.match(/\/rest\/v1\/([a-z_]+)$/)?.[1];
  if (table && QUIET.includes(table) && !String(init?.body || '').includes('confirmed_at')) return new Response(null, { status: 204 });
  const file = /\/storage\/v1\/object\//.test(path) && !/\/object\/(list|sign|info)\//.test(path);
  if (table || file || /\/auth\/v1\/(user|factors)/.test(path)) return new Response(JSON.stringify({ message: GUEST_MSG, msg: GUEST_MSG, error: GUEST_MSG, statusCode: '403' }), { status: 403, headers: { 'Content-Type': 'application/json' } });
  return fetch(input, init);
};

// gm 스키마를 기본으로 씀 (같은 수파베이스의 public 스키마는 호비스가 사용)
export const sb = createClient(cfg.SUPABASE_URL, cfg.SUPABASE_ANON_KEY, {
  db: { schema: 'gm' },
  global: { fetch: guestFetch },
  auth: { persistSession: true, autoRefreshToken: true, storageKey: 'gm-auth' },   // 같은 주소의 다른 앱 로그인과 섞이지 않게
});

/** 지금 비밀번호가 맞는지 확인 (로그인 상태는 건드리지 않는 따로 만든 연결로) */
export async function checkPassword(email: string, password: string) {
  const t = createClient(cfg.SUPABASE_URL, cfg.SUPABASE_ANON_KEY, { auth: { persistSession: false, autoRefreshToken: false, storageKey: 'gm-auth-check' } });
  const { error } = await t.auth.signInWithPassword({ email, password });
  if (error) throw new Error(error.message.includes('Invalid') ? '현재 비밀번호가 맞지 않습니다.' : error.message);
  await t.auth.signOut({ scope: 'local' });
}

export const BUCKET = 'project-files';
// 로그인 아이디 → 내부 이메일 (수파베이스 인증은 이메일 기반)
export const idToEmail = (id: string) => (id.includes('@') ? id : `${id.trim().toLowerCase()}@gm.local`);

/** 오류를 던지는 쿼리 도우미 */
export async function q<T = any>(p: PromiseLike<{ data: any; error: any }>): Promise<T> {
  const { data, error } = await p;
  if (error) throw new Error(error.message);
  return data as T;
}

/** 관리 API 호출 (계정 생성 등 service key가 필요한 작업) */
export async function api(path: string, body?: any) {
  const { data } = await sb.auth.getSession();
  const res = await fetch(cfg.API_URL + path.replace(/^\/api(?=\/)/, ''), {
    method: body ? 'POST' : 'GET',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${data.session?.access_token || ''}` },
    body: body ? JSON.stringify(body) : undefined,
  });
  const json = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(json.error || res.statusText);
  return json;
}
