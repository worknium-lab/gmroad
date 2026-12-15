import { createClient } from '@supabase/supabase-js';
import crypto from 'node:crypto';

const URL = process.env.SUPABASE_INTERNAL_URL || process.env.SUPABASE_URL;
const KEY = process.env.SUPABASE_SERVICE_ROLE_KEY;
if (!URL || !KEY) { console.error('SUPABASE_URL / SUPABASE_SERVICE_ROLE_KEY 가 비어 있습니다'); process.exit(1); }

export const admin = createClient(URL, KEY, { auth: { persistSession: false, autoRefreshToken: false }, db: { schema: 'gm' } });
// 공릉천교 현장 앱 DB (지엠로드와 다른 수파베이스) — 내역서 보내기에만 씀. 비워두면 그 기능만 꺼짐
const { APP_SUPABASE_URL: APP_URL, APP_SUPABASE_KEY: APP_KEY } = process.env;
export const fieldApp = APP_URL && APP_KEY ? createClient(APP_URL, APP_KEY, { auth: { persistSession: false, autoRefreshToken: false } }) : null;
export const idToEmail = (id) => `${String(id).trim().toLowerCase()}@gm.local`;
export const tempPassword = () => 'gm-' + crypto.randomBytes(4).toString('hex');
