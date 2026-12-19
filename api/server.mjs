// GM 통합관리 · 관리 API
// service_role 키가 필요한 작업(계정 생성, 비밀번호 초기화)만 여기서 합니다.
// 나머지 데이터는 웹앱이 수파베이스에 직접 접근하고, 권한은 DB의 RLS가 지킵니다.
import http from 'node:http';
import { admin, idToEmail, tempPassword } from './lib.mjs';
import { boqRoutes } from './boq/routes.mjs';
import { meetingRoutes } from './meetings/routes.mjs';
import { laborRoutes } from './labor/routes.mjs';
import { licenseRoutes, licenseMode, startLicenseWorker } from './license/client.mjs';
import { pushRoutes, startPushWorker } from './push/push.mjs';
import { productRoutes } from './products/routes.mjs';
import { photoRoutes } from './photos/routes.mjs';
import { spaceRoutes, shareDownload, startSpaceWorker } from './space/routes.mjs';
import { aiRoutes } from './ai/routes.mjs';
import { ocrRoutes } from './ocr/routes.mjs';
import { resume } from './meetings/process.mjs';
import { startNoticeWorker } from './notices/sync.mjs';

const PORT = Number(process.env.PORT || 3001);
const PROFILE_FIELDS = ['name', 'company_id', 'role', 'emp_no', 'dept', 'rank', 'position', 'phone', 'email', 'address', 'hire_date', 'leave_used_days', 'leave_used_on', 'active'];

async function caller(req) {
  const token = (req.headers.authorization || '').replace(/^Bearer\s+/i, '');
  if (!token) return null;
  const { data, error } = await admin.auth.getUser(token);
  if (error || !data.user) return null;
  const { data: p } = await admin.from('profiles').select('*').eq('id', data.user.id).single();
  return p && p.active ? p : null;
}
const isAdmin = (p) => p && ['system_admin', 'company_admin'].includes(p.role);

async function body(req, max = 5e6) {
  let s = ''; for await (const c of req) { s += c; if (s.length > max) throw new Error('too large'); }
  return s ? JSON.parse(s) : {};
}
function send(res, code, obj) { res.writeHead(code, { 'Content-Type': 'application/json; charset=utf-8' }); res.end(JSON.stringify(obj)); }

// 라이선스 단계별로 관리 API가 해도 되는 일 (읽기 전용: 보기 · 엑셀 내려받기만, 차단: 라이선스 · 알림만)
const READONLY_OK = new Set(['POST /api/boq/inspect', 'POST /api/boq/refs', 'POST /api/boq/sheet-xlsx', 'POST /api/photos/sheet-xlsx', 'POST /api/products/deliveries-xlsx', 'POST /api/labor/build', 'POST /api/admin/users/reset']);
const ALWAYS_OK = (k) => k.startsWith('GET ') || k.startsWith('POST /api/license/') || k.startsWith('POST /api/push/');
async function licenseGate(key) {
  if (ALWAYS_OK(key)) return;
  const m = await licenseMode().catch(() => 'normal');
  if (m === 'blocked') throw [403, '라이선스 사용 기간이 끝나 사용이 중지되었습니다. 관리자에게 문의하세요.'];
  if (m === 'readonly' && !READONLY_OK.has(key)) throw [403, '라이선스 읽기 전용 기간입니다. 보기 · 내려받기만 할 수 있습니다.'];
}

// 체험(게스트) 계정이 부를 수 있는 POST: 저장하지 않고 읽어서 돌려주기만 하는 것 (API는 서비스 키로 써서 DB의 게스트 잠금이 걸리지 않음)
const GUEST_OK = new Set(['POST /api/boq/refs', 'POST /api/boq/sheet-xlsx', 'POST /api/photos/sheet-xlsx', 'POST /api/products/deliveries-xlsx']);
const isGuest = async (id) => {
  const { data, error } = await admin.from('guests').select('user_id').eq('user_id', id).maybeSingle();
  if (error) throw new Error(error.message);   // 확인이 안 되면 통과시키지 않음
  return !!data;
};
async function guestGate(me, key) {
  if (key.startsWith('GET ') || GUEST_OK.has(key)) return;
  if (await isGuest(me.id)) throw [403, '체험 계정이라 저장되지 않습니다. 화면은 자유롭게 눌러 보세요.'];
}

/** 로그인 전에 부를 수 있는 것 */
const OPEN = new Set(['GET /api/health']);
const routes = {
  'GET /api/health': async () => ({ ok: true, time: new Date().toISOString() }),

  'POST /api/admin/users': async (me, b) => {
    if (!isAdmin(me)) throw [403, '관리자만 계정을 만들 수 있습니다'];
    const username = String(b.username || '').trim().toLowerCase();
    if (!/^[a-z0-9._-]{3,40}$/.test(username)) throw [400, '아이디는 영문 · 숫자 3자 이상'];
    if (me.role === 'company_admin') {
      if (b.role === 'system_admin') throw [403, '회사 관리자는 시스템 관리자를 만들 수 없습니다'];
      if (b.company_id && b.company_id !== me.company_id) throw [403, '자기 회사 계정만 만들 수 있습니다'];
      b.company_id = me.company_id;
    }
    const password = tempPassword();
    const { data, error } = await admin.auth.admin.createUser({ email: idToEmail(username), password, email_confirm: true, user_metadata: { username } });
    if (error) throw [400, error.message.includes('already') ? '이미 있는 아이디입니다' : error.message];
    const row = { id: data.user.id, username, must_change_password: true };
    for (const k of PROFILE_FIELDS) if (b[k] !== undefined && b[k] !== '') row[k] = b[k];
    const { error: e2 } = await admin.from('profiles').insert(row);
    if (e2) { await admin.auth.admin.deleteUser(data.user.id); throw [400, e2.message]; }
    await admin.from('activity_log').insert({ user_id: me.id, action: '계정 생성', target: username });
    return { id: data.user.id, temp_password: password };
  },

  'POST /api/admin/users/reset': async (me, b) => {
    if (!isAdmin(me)) throw [403, '관리자만 할 수 있습니다'];
    const { data: t } = await admin.from('profiles').select('*').eq('id', b.id).single();
    if (!t) throw [404, '계정이 없습니다'];
    if (me.role === 'company_admin' && (t.company_id !== me.company_id || t.role === 'system_admin')) throw [403, '권한이 없습니다'];
    if (await isGuest(t.id)) throw [400, '여러 사람이 함께 쓰는 체험 계정이라 여기서 비밀번호를 바꿀 수 없습니다'];
    const password = tempPassword();
    const { error } = await admin.auth.admin.updateUserById(t.id, { password });
    if (error) throw [400, error.message];
    await admin.from('profiles').update({ must_change_password: true }).eq('id', t.id);
    await admin.from('activity_log').insert({ user_id: me.id, action: '비밀번호 초기화', target: t.username });
    return { temp_password: password };
  },

  ...boqRoutes,
  ...meetingRoutes,
  ...laborRoutes,
  ...spaceRoutes,
  ...photoRoutes,
  ...productRoutes,
  ...ocrRoutes,
  ...aiRoutes,
  ...pushRoutes,
  ...licenseRoutes,
};

http.createServer(async (req, res) => {
  const path = (req.url || '').split('?')[0].replace(/\/+$/, '');
  if (req.method === 'GET' && path.startsWith('/api/share/')) {
    try { return await shareDownload(req, res, decodeURIComponent(path.slice('/api/share/'.length))); }
    catch (e) { console.error(e); return send(res, 500, { error: '내려받기 실패' }); }
  }
  const fn = routes[`${req.method} ${path}`];
  if (!fn) return send(res, 404, { error: 'not found' });
  try {
    const open = OPEN.has(`${req.method} ${path}`);
    const me = open ? null : await caller(req);
    if (!open && !me) return send(res, 401, { error: '로그인이 필요합니다' });
    if (!open) { await guestGate(me, `${req.method} ${path}`); await licenseGate(`${req.method} ${path}`); }
    send(res, 200, await fn(me, req.method === 'POST' ? await body(req, path === '/api/ocr' ? 26e6 : undefined) : {}));
  } catch (e) {
    if (Array.isArray(e)) return send(res, e[0], { error: e[1] });
    console.error(e); send(res, 500, { error: String(e.message || e) });
  }
}).listen(PORT, () => { console.log(`GM API listening on :${PORT}`); setTimeout(() => resume().catch((e) => console.error('회의록 이어서 처리 실패', e.message)), 3000); startSpaceWorker(); startPushWorker(); startLicenseWorker(); startNoticeWorker(); });
