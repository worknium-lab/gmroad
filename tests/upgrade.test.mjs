// 올리기 시험: 이미 자료가 있는 DB(017까지)에 018 이후를 올려도 자료가 그대로이고 새 기능이 붙는지 확인
//   cd tests && npm run test:upgrade
import EmbeddedPostgres from 'embedded-postgres';
import pg from 'pg';
import fs from 'fs';
const DIR = '/tmp/gm-upgradetest', PORT = 54349;
fs.rmSync(DIR, { recursive: true, force: true });
const db = new EmbeddedPostgres({ databaseDir: DIR, user: 'postgres', password: 'pw', port: PORT, persistent: false, onLog: () => {} });
await db.initialise(); await db.start();
const c = new pg.Client({ host: 'localhost', port: PORT, user: 'postgres', password: 'pw', database: 'postgres' });
await c.connect();
const q = (s, p) => c.query(s, p);
let bad = 0; const check = (n, ok) => { console.log((ok ? 'PASS ' : 'FAIL ') + n); if (!ok) bad++; };
// 수파베이스 흉내는 db.test.mjs 와 같은 것을 씀
await q(fs.readFileSync(new URL('./db.test.mjs', import.meta.url), 'utf8').match(/await q\(`\n(create role anon[\s\S]*?)`\);/)[1]);
const dir = new URL('../supabase/migrations/', import.meta.url);
const files = fs.readdirSync(dir).filter((f) => f.endsWith('.sql')).sort();
const run = async (list) => { for (const f of list) { try { await q(fs.readFileSync(new URL(f, dir), 'utf8')); } catch (e) { throw new Error(f + ': ' + e.message); } } };
try {
  await run(files.filter((f) => f < '018'));
  const co = (await q(`select id from gm.companies order by sort`)).rows.map((r) => r.id);
  const u = ['1', '2', '3'].map((n) => '00000000-0000-0000-0000-00000000000' + n);
  for (const id of u) await q(`insert into auth.users values ($1::uuid, $1::text || '@gm.local')`, [id]);
  await q(`insert into gm.profiles (id, username, name, role, company_id, hire_date) values ($1,'sys','시스템','system_admin',$4,null),($2,'adm','관리자','company_admin',$4,'2024-03-01'),($3,'b','타사','staff',$5,null)`, [...u, co[0], co[1]]);
  const pid = (await q(`insert into gm.projects (company_id, name, status) values ($1,'기존 공사','active') returning id`, [co[0]])).rows[0].id;
  // 사람이 이미 넣어 둔 제품: 같은 물품식별번호(이름은 다름), 같은 이름
  await q(`insert into gm.products (company_id, kind, name, price, g2b_no) values ($1,'관급','신축이음 HFJ-50',1234000,'23152342'), ($1,'관급','볼라드',55000,null)`, [co[0]]);
  await q(`update gm.companies set ceo='직접 입력' where id=$1`, [co[0]]);
  const tables = (await q(`select tablename t from pg_tables where schemaname='gm'`)).rows.map((r) => r.t).filter((t) => t !== 'products');
  const count = async () => { const r = {}; for (const t of tables) r[t] = (await q(`select count(*)::int n from gm."${t}"`)).rows[0].n; return r; };
  const before = await count();
  await run(files.filter((f) => f >= '018'));
  const after = await count();
  check('기존 표의 줄 수가 그대로', tables.every((t) => before[t] === after[t]));
  const p = (await q(`select * from gm.products where company_id=$1`, [co[0]])).rows;
  check('직접 넣은 제품은 그대로, 겹치지 않음', p.filter((x) => x.g2b_no === '23152342').length === 1 && p.find((x) => x.g2b_no === '23152342').price === '1234000' && p.filter((x) => x.name === '볼라드').length === 1 && p.find((x) => x.name === '볼라드').price === '55000');
  check('홈페이지 제품 50종(겹친 2종 포함)이 지엠로드에만', p.length === 50 && (await q(`select count(*)::int n from gm.products where company_id<>$1`, [co[0]])).rows[0].n === 0);
  check('신축이음장치 20규격의 물품식별번호가 서로 다름', new Set(p.map((x) => x.g2b_no).filter(Boolean)).size === 20);
  const c0 = (await q(`select * from gm.companies where id=$1`, [co[0]])).rows[0];
  check('사업자번호만 채우고 직접 넣은 대표자는 그대로', c0.biz_no === '579-81-00223' && c0.ceo === '직접 입력');
  check('회사 3곳 유지', (await q(`select count(*)::int n from gm.companies`)).rows[0].n === 3);
  check('기존 공사는 미분류로 남음', (await q(`select work_type from gm.projects where id=$1`, [pid])).rows[0].work_type === null);
  await run(['018_gm_catalog.sql']);
  check('제품 등록은 두 번 돌려도 늘지 않음', (await q(`select count(*)::int n from gm.products`)).rows[0].n === 50);
} catch (e) { console.error('FAIL', e.message); bad++; }
await c.end(); await db.stop();
process.exit(bad ? 1 : 0);
