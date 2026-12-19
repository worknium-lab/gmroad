// DB 권한 · 공정률 시험: 수파베이스를 흉내 낸 임시 PostgreSQL에 마이그레이션을 올리고 역할별로 확인합니다.
//   cd tests && npm install && npm test
import EmbeddedPostgres from 'embedded-postgres';
import pg from 'pg';
import fs from 'fs';

const db = new EmbeddedPostgres({ databaseDir: '/tmp/gm-pgtest', user: 'postgres', password: 'pw', port: 54329, persistent: false });
await db.initialise();
await db.start();
const c = new pg.Client({ host: 'localhost', port: 54329, user: 'postgres', password: 'pw', database: 'postgres' });
await c.connect();
const q = (s, p) => c.query(s, p);

// --- Supabase 흉내 (auth · storage · 역할) ---
await q(`
create role anon nologin; create role authenticated nologin; create role service_role nologin bypassrls;
create schema auth; create table auth.users (id uuid primary key, email text);
create function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid $$;
grant usage on schema auth to authenticated; grant execute on function auth.uid() to authenticated;
create schema storage; create table storage.buckets (id text primary key, name text, public boolean);
create table storage.objects (id uuid primary key default gen_random_uuid(), bucket_id text, name text);
alter table storage.objects enable row level security;
create function storage.foldername(name text) returns text[] language sql immutable as $$ select (string_to_array(name, '/'))[1:array_length(string_to_array(name,'/'),1)-1] $$;
grant usage on schema storage to authenticated, service_role; grant all on storage.objects to authenticated, service_role;
`);
await q(fs.readFileSync(process.argv[2], 'utf8'));
for (const f of process.argv.slice(3)) await q(fs.readFileSync(f, 'utf8'));
console.log('migration OK');

// --- 권한 시험 ---
const ids = { admin: '00000000-0000-0000-0000-000000000001', staff: '00000000-0000-0000-0000-000000000002', field: '00000000-0000-0000-0000-000000000003', other: '00000000-0000-0000-0000-000000000004' };
const co = (await q(`select id, code from gm.companies order by sort`)).rows;
for (const [k, id] of Object.entries(ids)) await q(`insert into auth.users values ($1, $2)`, [id, k + '@gm.local']);
await q(`insert into gm.profiles (id, username, name, role, company_id) values
 ($1,'gmconst','관리자','system_admin',$5),($2,'staff1','본사','staff',$5),($3,'field1','현장','field',$5),($4,'other','타사','staff',$6)`,
 [ids.admin, ids.staff, ids.field, ids.other, co[0].id, co[1].id]);

async function as(user, fn) {
  await q('begin');
  await q(`set local role authenticated`);
  await q(`select set_config('request.jwt.claim.sub', $1, true)`, [user]);
  try { return await fn(); } finally { await q('rollback'); }
}
async function asCommit(user, fn) {
  await q('begin');
  await q(`set local role authenticated`);
  await q(`select set_config('request.jwt.claim.sub', $1, true)`, [user]);
  try { const r = await fn(); await q('commit'); return r; } catch (e) { await q('rollback'); throw e; }
}

// 관리자: 프로젝트 생성 + 구성
const pid = await asCommit(ids.admin, async () => {
  const p = (await q(`insert into gm.projects (company_id, name, client, prime_amount) values ($1,'공릉천교','발주처',1284500000) returning id`, [co[0].id])).rows[0].id;
  await q(`insert into gm.project_members (project_id, user_id) values ($1,$2),($1,$3)`, [p, ids.staff, ids.field]);
  const f = (await q(`insert into gm.facilities (project_id, name) values ($1,'교량 1') returning id`, [p])).rows[0].id;
  const l = (await q(`insert into gm.locations (facility_id, name) values ($1,'P2') returning id`, [f])).rows[0].id;
  const w = (await q(`insert into gm.work_items (project_id, name, unit, unit_price) values ($1,'받침 교체','개',1850000) returning id`, [p])).rows[0].id;
  await q(`insert into gm.location_work values ($1,$2,4)`, [l, w]);
  return p;
});
const { l, w } = (await q(`select lw.location_id l, lw.work_item_id w from gm.location_work lw`)).rows[0];

const check = (name, ok) => { console.log((ok ? 'PASS ' : 'FAIL ') + name); if (!ok) process.exitCode = 1; };

check('본사 직원은 배정 프로젝트를 봄', (await as(ids.staff, () => q(`select * from gm.projects`))).rowCount === 1);
check('타사 직원은 못 봄', (await as(ids.other, () => q(`select * from gm.projects`))).rowCount === 0);
check('현장 담당자는 봄', (await as(ids.field, () => q(`select * from gm.projects`))).rowCount === 1);

let err = null;
try { await as(ids.field, () => q(`update gm.projects set name='x' where id=$1 returning id`, [pid]).then(r => { if (r.rowCount === 0) throw new Error('0 rows'); })); } catch (e) { err = e; }
check('현장 담당자는 프로젝트 수정 불가', !!err);

// 현장: 일보 + 수량 입력 + 제출
const rid = await asCommit(ids.field, async () => {
  const r = (await q(`insert into gm.daily_reports (project_id, report_date) values ($1, current_date) returning id`, [pid])).rows[0].id;
  await q(`insert into gm.daily_crews (report_id, trade, headcount) values ($1,'보통인부',6)`, [r]);
  await q(`insert into gm.progress_entries (report_id, project_id, location_id, work_item_id, qty, status) values ($1,$2,$3,$4,1,'approved')`, [r, pid, l, w]);
  await q(`update gm.daily_reports set status='submitted' where id=$1`, [r]);
  return r;
});
check('현장 입력은 항상 승인 대기로 들어감', (await q(`select status from gm.progress_entries`)).rows[0].status === 'pending');
check('일보 제출 시 본사 직원에게 알림', (await q(`select count(*)::int n from gm.notifications where user_id=$1`, [ids.staff])).rows[0].n === 1);

err = null;
try { await as(ids.field, () => q(`update gm.progress_entries set status='approved'`)); } catch (e) { err = e; }
check('현장 담당자는 승인 불가', !!err);

await asCommit(ids.staff, () => q(`update gm.progress_entries set status='approved'`));
const s = (await as(ids.staff, () => q(`select * from gm.v_project_summary`))).rows[0];
check('공정률 25% (1/4개)', Number(s.progress_pct) === 25 && Number(s.done_amount) === 1850000);
check('타사 직원은 공정률도 못 봄', (await as(ids.other, () => q(`select * from gm.v_project_summary`))).rowCount === 0);

// 자료요청 → 알림
await asCommit(ids.staff, () => q(`insert into gm.requests (project_id, title, from_user, to_user) values ($1,'P2 사진',$2,$3)`, [pid, ids.staff, ids.field]));
check('자료요청 시 현장에 알림', (await q(`select count(*)::int n from gm.notifications where user_id=$1`, [ids.field])).rows[0].n === 1);
await asCommit(ids.field, () => q(`update gm.requests set status='done', answer_note='올림'`));
check('요청 완료 시 요청자에게 알림', (await q(`select count(*)::int n from gm.notifications where user_id=$1`, [ids.staff])).rows[0].n === 2);

// 프로필 보호
await asCommit(ids.field, () => q(`update gm.profiles set role='system_admin', phone='010' where id=$1`, [ids.field]));
const pf = (await q(`select role, phone from gm.profiles where id=$1`, [ids.field])).rows[0];
check('본인은 역할을 못 바꾸고 연락처는 바꿈', pf.role === 'field' && pf.phone === '010');

// 저장소 권한
check('현장은 파일 업로드 가능', (await as(ids.field, () => q(`insert into storage.objects (bucket_id, name) values ('project-files', $1) returning id`, [pid + '/photos/a.jpg']))).rowCount === 1);
err = null;
try { await as(ids.other, () => q(`insert into storage.objects (bucket_id, name) values ('project-files', $1)`, [pid + '/photos/a.jpg'])); } catch (e) { err = e; }
check('타사는 업로드 불가', !!err);

// 자재
await asCommit(ids.staff, async () => {
  const m = (await q(`insert into gm.materials (project_id, name, unit) values ($1,'무수축 모르타르','포') returning id`, [pid])).rows[0].id;
  await q(`insert into gm.material_moves (project_id, material_id, kind, qty) values ($1,$2,'in',40),($1,$2,'use',32)`, [pid, m]);
});
check('자재 재고 8', Number((await as(ids.staff, () => q(`select stock_qty from gm.v_material_ledger`))).rows[0].stock_qty) === 8);

// 내역서 (002): 금액 권한(can_boq) 있는 사람만 봄, 쓰기는 API(service_role)만
await q(`insert into gm.boq_revisions (project_id, kind, title, storage_path, file_name, sheet_name, header_row, col_map) values ($1,'design','설계내역서','x','x.xlsx','내역서',2,'{}')`, [pid]);
check('관리자는 내역서를 봄', (await as(ids.admin, () => q(`select * from gm.boq_revisions`))).rowCount === 1);
check('내역서 권한 없는 직원은 못 봄', (await as(ids.staff, () => q(`select * from gm.boq_revisions`))).rowCount === 0);
await q(`update gm.project_members set can_boq = true where project_id=$1 and user_id=$2`, [pid, ids.staff]);
check('내역서 권한 준 직원은 봄', (await as(ids.staff, () => q(`select * from gm.boq_revisions`))).rowCount === 1);
err = null;
try { await as(ids.staff, () => q(`insert into gm.boq_revisions (project_id, kind, title, storage_path, file_name, sheet_name, header_row) values ($1,'design','y','y','y','y',1)`, [pid])); } catch (e) { err = e; }
check('직원이 직접 내역서를 쓰지 못함', !!err);

// 003: 잠금 비밀번호는 화면에서 못 읽고, 이력은 내역서 권한자만 봄
await q(`insert into gm.boq_secrets (company_id, unlock_hash) values ($1, 'scrypt$x$y')`, [co[0].id]);
err = null;
try { await as(ids.admin, () => q(`select * from gm.boq_secrets`)); } catch (e) { err = e; }
check('잠금 비밀번호는 관리자도 화면에서 못 읽음', !!err);
await q(`insert into gm.boq_logs (project_id, action) values ($1, '확정')`, [pid]);
check('내역서 권한자는 이력을 봄', (await as(ids.staff, () => q(`select * from gm.boq_logs`))).rowCount === 1);
check('타사 직원은 이력을 못 봄', (await as(ids.other, () => q(`select * from gm.boq_logs`))).rowCount === 0);

// 004: 일위대가는 작성 중 변경내역서에만, 내역서 권한 있는 직원이 씀
const chg = (await q(`insert into gm.boq_revisions (project_id, kind, title, storage_path, file_name, sheet_name, header_row, col_map) values ($1,'change','1차 변경','x','x.xlsx','변경',2,'{}') returning id`, [pid])).rows[0].id;
check('권한 직원은 작성 중 변경내역서에 일위대가를 씀', (await as(ids.staff, () => q(`insert into gm.boq_unit_costs (project_id, revision_id, name) values ($1,$2,'받침 보강') returning id`, [pid, chg]))).rowCount === 1);
err = null;
try { await as(ids.field, () => q(`insert into gm.boq_unit_costs (project_id, revision_id, name) values ($1,$2,'x')`, [pid, chg])); } catch (e) { err = e; }
check('현장 담당자는 일위대가를 못 씀', !!err);
await q(`update gm.boq_revisions set locked = true, status = 'confirmed' where id = $1`, [chg]);
err = null;
try { await as(ids.staff, () => q(`insert into gm.boq_quotes (project_id, revision_id, name) values ($1,$2,'앵커')`, [pid, chg])); } catch (e) { err = e; }
check('확정된 변경내역서에는 단가산출서를 못 씀', !!err);

// 005: 회의록 — 현장 담당자도 쓰고, 확정(잠금)되면 못 고침, 타사는 못 봄
const mid = await asCommit(ids.field, async () => (await q(`insert into gm.meetings (project_id, title, consent) values ($1, '현장 회의', true) returning id`, [pid])).rows[0].id);
check('현장 담당자가 회의록을 만듦', !!mid);
check('타사 직원은 회의록을 못 봄', (await as(ids.other, () => q(`select * from gm.meetings`))).rowCount === 0);
check('본사 직원은 회의록을 봄', (await as(ids.staff, () => q(`select * from gm.meetings`))).rowCount === 1);
const tid = await asCommit(ids.staff, async () => (await q(`insert into gm.meeting_todos (meeting_id, project_id, text, assignee_id, due_date) values ($1,$2,'받침 사진 올리기',$3,'2026-11-13') returning id`, [mid, pid, ids.field])).rows[0].id);
check('할 일 담당자에게 알림', (await q(`select count(*)::int n from gm.notifications where user_id=$1 and title like '회의 할 일%'`, [ids.field])).rows[0].n === 1);
await q(`update gm.meetings set locked = true where id = $1`, [mid]);
check('확정된 회의록은 못 고침', (await as(ids.field, () => q(`update gm.meetings set title='x' where id=$1 returning id`, [mid]))).rowCount === 0);
check('확정 후에도 담당자는 할 일 완료 체크', (await as(ids.field, () => q(`update gm.meeting_todos set done = true where id=$1 returning done_at`, [tid]))).rows[0]?.done_at != null);
err = null;
try { await as(ids.staff, () => q(`update gm.meeting_todos set text='바꿈' where id=$1`, [tid])); } catch (e) { err = e; }
check('확정 후 할 일 내용은 못 바꿈', !!err);
err = null;
try { await as(ids.field, () => q(`insert into gm.project_alerts (project_id, kind, text) values ($1,'notice','x')`, [pid])); } catch (e) { err = e; }
check('현장 담당자는 알림칸에 못 올림', !!err);
const al = (await q(`insert into gm.project_alerts (project_id, kind, text) values ($1,'decision','받침 교체 11/13까지') returning id`, [pid])).rows[0].id;
check('현장 담당자도 알림을 확인', (await as(ids.field, () => q(`insert into gm.alert_acks (alert_id, user_id) values ($1,$2) returning alert_id`, [al, ids.field]))).rowCount === 1);

// 006: 노무비 — 노무비 권한(can_labor)이 있는 사람만, 확정되면 못 고침
await q(`insert into gm.labor_workers (project_id, name, birth, acct) values ($1,'김정호','1968-04-12','123-45')`, [pid]);
check('노무비 권한 없는 직원은 근로자 계좌를 못 봄', (await as(ids.staff, () => q(`select * from gm.labor_workers`))).rowCount === 0);
check('현장 담당자도 근로자 계좌를 못 봄', (await as(ids.field, () => q(`select * from gm.labor_workers`))).rowCount === 0);
await q(`update gm.project_members set can_labor = true where project_id=$1 and user_id=$2`, [pid, ids.staff]);
check('노무비 권한 준 직원은 봄', (await as(ids.staff, () => q(`select * from gm.labor_workers`))).rowCount === 1);
const lm = await asCommit(ids.staff, async () => (await q(`insert into gm.labor_months (project_id, ym) values ($1,'2026-10') returning id`, [pid])).rows[0].id);
await asCommit(ids.staff, () => q(`update gm.labor_months set locked = true where id=$1`, [lm]));
check('확정된 노무비는 화면에서 못 고침', (await as(ids.staff, () => q(`update gm.labor_months set locked=false where id=$1 returning id`, [lm]))).rowCount === 0);

// 007: 공용공간 · 인사정보 보호
await q(`update gm.profiles set phone='010-1111-2222', address='서울시', phone_public=false where id=$1`, [ids.staff]);
err = null;
try { await as(ids.field, () => q(`select address from gm.profiles where id=$1`, [ids.staff])); } catch (e) { err = e; }
check('다른 사람 주소는 못 읽음', !!err);
check('이름 · 부서는 읽음', (await as(ids.field, () => q(`select name, dept from gm.profiles`))).rowCount >= 3);
check('내 정보는 전부 읽음', (await as(ids.staff, () => q(`select * from gm.my_profile()`))).rows[0]?.address === '서울시');
check('관리자는 직원 정보 전부', (await as(ids.admin, () => q(`select * from gm.admin_profiles()`))).rowCount === 4);
check('일반 직원은 관리자 목록 못 봄', (await as(ids.staff, () => q(`select * from gm.admin_profiles()`))).rowCount === 0);
check('연락처: 비공개 휴대폰은 숨김', (await as(ids.field, () => q(`select phone from gm.v_directory where id=$1`, [ids.staff]))).rows[0].phone === null);
await q(`update gm.profiles set phone_public=true where id=$1`, [ids.staff]);
check('연락처: 공개한 휴대폰은 보임', (await as(ids.field, () => q(`select phone from gm.v_directory where id=$1`, [ids.staff]))).rows[0].phone === '010-1111-2222');
const post = await asCommit(ids.staff, async () => (await q(`insert into gm.posts (title, must_read, target_companies, event_date, author_id) values ('안전교육', true, array[$1::uuid], '2026-11-20', $2) returning id`, [co[0].id, ids.staff])).rows[0].id);
check('대상 회사 직원은 공지를 봄', (await as(ids.field, () => q(`select * from gm.posts`))).rowCount === 1);
check('다른 회사 직원은 못 봄', (await as(ids.other, () => q(`select * from gm.posts`))).rowCount === 0);
check('공지 날짜가 회사 일정에 올라감', (await as(ids.field, () => q(`select * from gm.events where post_id=$1`, [post]))).rows[0]?.category === '회사');
check('다른 회사는 그 일정도 못 봄', (await as(ids.other, () => q(`select * from gm.events`))).rowCount === 0);
err = null;
try { await as(ids.field, () => q(`insert into gm.posts (title, author_id) values ('x', $1)`, [ids.field])); } catch (e) { err = e; }
check('현장 담당자는 공지를 못 씀', !!err);
await asCommit(ids.field, () => q(`insert into gm.post_reads (post_id, user_id, confirmed_at) values ($1,$2,now())`, [post, ids.field]));
check('작성자는 확인 현황을 봄', (await as(ids.staff, () => q(`select * from gm.post_reads where post_id=$1`, [post]))).rowCount === 1);
check('다른 사람은 남의 확인 기록을 못 봄', (await as(ids.admin, () => q(`select 1`))) && (await as(ids.other, () => q(`select * from gm.post_reads`))).rowCount === 0);
const fut = await asCommit(ids.staff, async () => (await q(`insert into gm.posts (title, publish_at, author_id) values ('예약', now() + interval '1 day', $1) returning id`, [ids.staff])).rows[0].id);
check('예약 글은 게시 전에는 안 보임', (await as(ids.field, () => q(`select * from gm.posts where id=$1`, [fut]))).rowCount === 0);
await asCommit(ids.staff, () => q(`insert into gm.library_files (folder, title, path, file_name) values ('카탈로그','특허공법 카탈로그','library/x/a.pdf','a.pdf')`));
const v2 = await asCommit(ids.staff, async () => (await q(`insert into gm.library_files (folder, title, path, file_name) values ('카탈로그','특허공법 카탈로그','library/x/b.pdf','b.pdf') returning version`)).rows[0].version);
check('같은 이름은 새 버전', v2 === 2 && (await q(`select count(*)::int n from gm.library_files where is_latest`)).rows[0].n === 1);
err = null;
try { await as(ids.staff, () => q(`insert into gm.share_links (file_id, token, expires_at) select id, 'abc', now() + interval '7 day' from gm.library_files limit 1`)); } catch (e) { err = e; }
check('사내 전용 자료는 외부 공유 링크를 못 만듦', !!err);

// 008: 사진 전용 앱
await q(`update gm.project_members set can_field = true where project_id=$1 and user_id=$2`, [pid, ids.field]);
const ph = await asCommit(ids.field, async () => (await q(`insert into gm.photos (project_id, storage_path, taken_at, uploaded_by, kind) values ($1, $2, '2026-11-05T23:30:00+09:00', $3, '시공 전'), ($1, $2 || 'b', '2026-11-06T00:30:00+09:00', $3, '시공 후') returning id, taken_day::text`, [pid, pid + '/photos/x.jpg', ids.field])).rows);
check('촬영일은 한국 시간 기준', ph[0].taken_day === '2026-11-05' && ph[1].taken_day === '2026-11-06');
const days = (await as(ids.staff, () => q(`select * from gm.photo_days($1)`, [pid]))).rows;
check('날짜별 묶음 2일', days.length === 2 && days[0].n === 1);
check('타사 직원은 날짜 목록도 비어 있음', (await as(ids.other, () => q(`select * from gm.photo_days($1)`, [pid]))).rowCount === 0);
const pp = (await as(ids.field, () => q(`select * from gm.photo_projects()`))).rows;
check('프로젝트별 사진 수', pp.length === 1 && pp[0].n === 2 && pp[0].cover);
err = null;
try { await as(ids.field, () => q(`insert into gm.photos (project_id, storage_path, uploaded_by) values ($1,'x',$2)`, [pid, ids.staff])); } catch (e) { err = e; }
check('남의 이름으로는 못 올림', !!err);
const ph2 = await asCommit(ids.admin, async () => (await q(`insert into gm.photos (project_id, storage_path, uploaded_by) values ($1,'y',$2) returning id`, [pid, ids.admin])).rows[0].id);
check('현장은 남이 올린 사진을 못 지움', (await as(ids.field, () => q(`delete from gm.photos where id=$1 returning id`, [ph2]))).rowCount === 0);
check('현장은 자기 사진 정보를 고침', (await as(ids.field, () => q(`update gm.photos set caption='P2 받침' where id=$1 returning id`, [ph[0].id]))).rowCount === 1);
check('본사는 모든 사진을 지움', (await as(ids.staff, () => q(`delete from gm.photos where id=$1 returning id`, [ph[0].id]))).rowCount === 1);
const sh = await asCommit(ids.field, async () => (await q(`insert into gm.photo_sheets (project_id, title, per_page, items) values ($1,'받침 교체 사진대지',3,$2) returning id`, [pid, JSON.stringify([{ photo_id: ph[1].id, caption: 'P2' }])])).rows[0].id);
check('사진대지는 본사도 봄', (await as(ids.staff, () => q(`select * from gm.photo_sheets where id=$1`, [sh]))).rowCount === 1);
check('타사는 사진대지 못 봄', (await as(ids.other, () => q(`select * from gm.photo_sheets`))).rowCount === 0);
err = null;
try { await as(ids.field, () => q(`update gm.photo_sheets set per_page=5 where id=$1`, [sh])); } catch (e) { err = e; }
check('한 쪽 사진 수는 2·3·4·6만', !!err);

// 009: 제품 · 실적
const prod = await asCommit(ids.staff, async () => (await q(`insert into gm.products (company_id, kind, name, spec, unit, price, contract_end) values ($1,'관급','탄성받침','400×400','EA',1850000, current_date + 30) returning id`, [co[0].id])).rows[0].id);
check('본사 직원은 자기 회사 제품 등록', !!prod);
err = null;
try { await as(ids.staff, () => q(`insert into gm.products (company_id, name) values ($1,'남의 회사 제품')`, [co[1].id])); } catch (e) { err = e; }
check('다른 회사 제품은 못 등록', !!err);
check('현장 담당자는 제품을 못 봄', (await as(ids.field, () => q(`select * from gm.products`))).rowCount === 0);
check('타사 직원도 조회는 함 (회사 선택으로 거름)', (await as(ids.other, () => q(`select * from gm.products where id=$1`, [prod]))).rowCount === 1);
check('타사 직원은 고치지 못함', (await as(ids.other, () => q(`update gm.products set price=1 where id=$1 returning id`, [prod]))).rowCount === 0);
const dv = await asCommit(ids.staff, async () => (await q(`insert into gm.deliveries (product_id, company_id, kind, project_id, qty, price, delivered_on) values ($1, $2, '사급', $3, 3.7, 1850001, '2026-10-15') returning *`, [prod, co[1].id, pid])).rows[0]);
check('납품 금액 = TRUNC(수량×단가)', Number(dv.amount) === Math.trunc(3.7 * 1850001));
check('회사 · 관급/사급은 제품에서 자동', dv.company_id === co[0].id && dv.kind === '관급');
check('프로젝트 연결하면 공사명 · 발주처 자동', dv.project_name === '공릉천교' && dv.client === '발주처');
const stv = (await as(ids.admin, () => q(`select * from gm.v_product_stats where product_id=$1`, [prod]))).rows[0];
check('제품별 납품 누계', stv.n === 1 && Number(stv.amount) === Number(dv.amount));
err = null;
try { await as(ids.staff, () => q(`delete from gm.products where id=$1`, [prod])); } catch (e) { err = e; }
check('납품이력이 있는 제품은 못 지움 (중단 처리)', !!err);
check('사진 폴더: 자기 회사 제품만 올림', (await as(ids.staff, () => q(`insert into storage.objects (bucket_id, name) values ('space-files', $1) returning id`, ['product/' + prod + '/a.jpg']))).rowCount === 1);
err = null;
try { await as(ids.other, () => q(`insert into storage.objects (bucket_id, name) values ('space-files', $1)`, ['product/' + prod + '/a.jpg'])); } catch (e) { err = e; }
check('다른 회사 제품 사진은 못 올림', !!err);

// 010: 앱 푸시
await asCommit(ids.field, () => q(`select gm.push_register('https://push.example/abc', 'k1', 'a1', 'Android Chrome')`));
check('내 기기 등록', (await as(ids.field, () => q(`select * from gm.push_subscriptions`))).rowCount === 1);
check('남의 기기는 안 보임', (await as(ids.staff, () => q(`select * from gm.push_subscriptions`))).rowCount === 0);
await asCommit(ids.staff, () => q(`select gm.push_register('https://push.example/abc', 'k2', 'a2', 'Android Chrome')`));
check('같은 폰에 다른 사람이 로그인하면 넘겨받음', (await q(`select user_id from gm.push_subscriptions`)).rows.every((r) => r.user_id === ids.staff) && (await q(`select count(*)::int n from gm.push_subscriptions`)).rows[0].n === 1);
err = null;
try { await as(ids.admin, () => q(`select * from gm.push_keys`)); } catch (e) { err = e; }
check('푸시 키는 화면에서 못 읽음', !!err);
err = null;
try { await as(ids.field, () => q(`insert into gm.push_subscriptions (user_id, endpoint, p256dh, auth) values ($1,'x','y','z')`, [ids.staff])); } catch (e) { err = e; }
check('남의 이름으로 기기 등록 못 함', !!err);

// 011: 라이선스 잠금
const mode = async () => (await as(ids.staff, () => q(`select gm.license_mode() m`))).rows[0].m;
const setPaid = (sql) => q(`update gm.license_state set ${sql}`);
check('처음 설치는 정상 (설정 기간 60일)', await mode() === 'normal');
err = null;
try { await as(ids.admin, () => q(`update gm.license_state set paid_until = '2099-12-31'`)); } catch (e) { err = e; }
check('관리자 계정도 라이선스 값을 못 고침', !!err);
err = null;
try { await as(ids.admin, () => q(`select * from gm.license_state`)); } catch (e) { err = e; }
check('라이선스 원본은 화면에서 못 읽음', !!err);
check('요약 정보는 누구나 봄', (await as(ids.field, () => q(`select gm.license_info() i`))).rows[0].i.mode === 'normal');
const kst = (d) => new Date(Date.now() + 9 * 3600e3 + d * 864e5).toISOString().slice(0, 10);
await setPaid(`paid_until = '${kst(-3)}'`);
check('만료 3일 뒤 = 유예', await mode() === 'grace');
check('유예 때는 입력 가능', (await as(ids.staff, () => q(`update gm.projects set memo = 'x' where id=$1 returning id`, [pid]))).rowCount === 1);
await setPaid(`paid_until = '${kst(-10)}'`);
check('만료 10일 뒤 = 읽기 전용', await mode() === 'readonly');
err = null;
try { await as(ids.staff, () => q(`update gm.projects set memo = 'x' where id=$1`, [pid])); } catch (e) { err = e; }
check('읽기 전용: 입력 막힘', !!err && /읽기 전용/.test(err.message));
check('읽기 전용: 관리 API(서비스 키)는 내려받기 파일 저장 가능', (await (async () => { await q('begin'); await q('set local role service_role'); try { return await q(`insert into storage.objects (bucket_id, name) values ('project-files', $1) returning id`, [pid + '/sheets/x.xlsx']); } finally { await q('rollback'); } })()).rowCount === 1);
check('읽기 전용: 보기는 됨', (await as(ids.staff, () => q(`select * from gm.projects`))).rowCount === 1);
err = null;
try { await as(ids.field, () => q(`insert into storage.objects (bucket_id, name) values ('project-files', $1)`, [pid + '/photos/z.jpg'])); } catch (e) { err = e; }
check('읽기 전용: 파일 올리기 막힘', !!err);
check('읽기 전용: 알림 읽음 표시는 됨', (await as(ids.field, () => q(`update gm.notifications set read_at = now() where user_id=$1 returning id`, [ids.field]))).rowCount >= 0);
err = null;
try { await q(`create table gm.zz_new (id int)`); await as(ids.staff, () => q(`insert into gm.zz_new values (1)`)); } catch (e) { err = e; }
check('나중에 만든 테이블도 자동으로 잠김', !!err);
await q(`drop table gm.zz_new`);
await setPaid(`readonly_extra = 5, paid_until = '${kst(-40)}'`);
check('백업 연장 5일이면 40일째도 읽기 전용', await mode() === 'readonly');
await setPaid(`readonly_extra = 0`);
check('39일 지나면 차단', await mode() === 'blocked');
await setPaid(`paid_until = '${kst(20)}', max_seen_at = now() + interval '30 days'`);
check('시계를 되돌려도 늦은 시각 기준 (만료 10일 지난 것으로 계산)', await mode() === 'readonly');
await setPaid(`paid_until = '${kst(60)}', max_seen_at = now(), tampered = true`);
check('위변조 감지 → 읽기 전용', await mode() === 'readonly');
await setPaid(`tampered = false`);
await q(`delete from gm.license_state`);
check('라이선스 행을 지우면 차단', await mode() === 'blocked');
await q(`insert into gm.license_state (id) values (1)`);
check('다시 정상', await mode() === 'normal');

// --- 012 워크니움 공지 · 참고 현장 ---
await q(`insert into gm.vendor_notices (id, title, target_companies, target_roles, starts_at, ends_at) values
 ('n-all','전체 공지','{}','{}',null,null),
 ('n-co','지엠로드만',array[(select name from gm.companies where id=$1)],'{}',null,null),
 ('n-field','현장만','{}','{field}',null,null),
 ('n-old','끝난 공지','{}','{}',null, now() - interval '1 day'),
 ('n-later','예약 공지','{}','{}', now() + interval '1 day', null)`, [co[0].id]);
const vn = async (u) => (await as(u, () => q(`select id from gm.vendor_notices order by id`))).rows.map((r) => r.id).join(',');
check('공지: 본사 직원은 전체 + 자기 회사', await vn(ids.staff) === 'n-all,n-co');
check('공지: 현장 담당자는 현장 공지도', await vn(ids.field) === 'n-all,n-co,n-field');
check('공지: 다른 회사는 전체 공지만', await vn(ids.other) === 'n-all');
err = null;
try { await as(ids.admin, () => q(`insert into gm.vendor_notices (id, title) values ('x','가짜')`)); } catch (e) { err = e; }
check('공지: 화면에서는 공지를 만들 수 없음', !!err);
const p2 = await asCommit(ids.admin, async () => (await q(`insert into gm.projects (company_id, name, client) values ($1,'신궁1육교','발주처') returning id`, [co[0].id])).rows[0].id);
await asCommit(ids.admin, () => q(`insert into gm.projects (company_id, name, client) values ($1,'타사 현장','발주처')`, [co[1].id]));
const refs = async (u) => (await as(u, () => q(`select name from gm.projects where client='발주처' and id <> $1 order by name`, [pid]))).rows.map((r) => r.name).join(',');
check('참고 현장: 관리자는 같은 발주처 현장 모두', await refs(ids.admin) === '신궁1육교,타사 현장');
check('참고 현장: 직원은 볼 수 있는 현장만 (배정 안 된 현장 · 타사 안 보임)', await refs(ids.staff) === '');
await q(`delete from gm.projects where id <> $1 and client='발주처'`, [pid]);

// 016: 읽기는 이 앱 사용자만 (같은 수파베이스의 그룹웨어 직원 · 봇 계정은 gm.profiles 가 없음)
const ext = { gw: '00000000-0000-0000-0000-0000000000b1', bot: '00000000-0000-0000-0000-0000000000b2', gone: '00000000-0000-0000-0000-0000000000b3' };
for (const [k, id] of Object.entries(ext)) await q(`insert into auth.users values ($1, $2)`, [id, k + '@groupware.local']);
await q(`insert into gm.profiles (id, username, name, role, company_id, active) values ($1,'gone','퇴사자','staff',$2,false)`, [ext.gone, co[0].id]);
await q(`insert into gm.boq_client_rules (company_id, client) values ($1,'발주처')`, [co[0].id]);
await q(`insert into gm.posts (title, author_id) values ('전체 공지', $1)`, [ids.staff]);
await q(`insert into gm.events (title, starts_on) values ('전사 행사', '2026-12-01')`);
await q(`insert into storage.objects (bucket_id, name) values ('space-files', 'library/x/a.pdf')`);
const READS = ['gm.profiles', 'gm.companies', 'gm.library_files', 'gm.boq_client_rules', 'gm.v_directory', 'gm.posts', 'gm.events', 'gm.vendor_notices',
  `storage.objects where bucket_id = 'space-files'`];
const cnt = async (u, t) => (await as(u, () => q(`select count(*)::int n from ${t}`))).rows[0].n;
for (const [who, u] of [['그룹웨어 직원', ext.gw], ['그룹웨어 봇', ext.bot]]) {
  for (const t of READS) check(`016: ${who}은 ${t} 0행`, await cnt(u, t) === 0);
  check(`016: ${who}은 프로필 읽기 0`, (await as(u, () => q(`select * from gm.my_profile()`))).rowCount === 0);
}
const botClaim = await (async () => { await q('begin'); await q(`set local role authenticated`);
  await q(`select set_config('request.jwt.claim.sub', $1, true), set_config('request.jwt.claims', '{"role":"authenticated","app_metadata":{"role":"bot"}}', true)`, [ext.bot]);
  try { return (await q(`select count(*)::int n from gm.profiles`)).rows[0].n; } finally { await q('rollback'); } })();
check('016: 봇 클레임이 있어도 0행', botClaim === 0);
check('016: 비활성 사용자는 자기 프로필만', await cnt(ext.gone, 'gm.profiles') === 1 && await cnt(ext.gone, 'gm.companies') === 0 && await cnt(ext.gone, 'gm.v_directory') === 0);
for (const [who, u] of [['관리자', ids.admin], ['일반 직원', ids.staff], ['현장', ids.field], ['다른 회사 직원', ids.other]]) {
  check(`016: ${who}는 회사 3곳`, await cnt(u, 'gm.companies') === 3);
  check(`016: ${who}는 연락처 활성 4명 (3개 회사 공통)`, await cnt(u, 'gm.v_directory') === 4);
  check(`016: ${who}는 프로필 5명 (비활성 포함, 작성자 이름용)`, await cnt(u, 'gm.profiles') === 5);
  check(`016: ${who}는 자료실 2건`, await cnt(u, 'gm.library_files') === 2);
  check(`016: ${who}는 발주처 규칙`, await cnt(u, 'gm.boq_client_rules') === 1);
  check(`016: ${who}는 공용 파일`, await cnt(u, `storage.objects where bucket_id = 'space-files'`) === 1);
  check(`016: ${who}는 전사 일정`, await cnt(u, `gm.events where post_id is null`) === 1);
  check(`016: ${who}는 전체 공지`, await cnt(u, `gm.posts where title = '전체 공지'`) === 1);
}
check('016: 다른 회사 직원은 여전히 대상 회사 공지 못 봄', await cnt(ids.other, `gm.posts where title = '안전교육'`) === 0);
check('016: 연락처 회사 이름 붙음', (await as(ids.field, () => q(`select company_name from gm.v_directory where id=$1`, [ids.other]))).rows[0]?.company_name === (await q(`select name from gm.companies where id=$1`, [co[1].id])).rows[0].name);
check('016: 연락처 공개 휴대폰 보임', (await as(ids.other, () => q(`select phone from gm.v_directory where id=$1`, [ids.staff]))).rows[0]?.phone === '010-1111-2222');
check('016: 연락처 비공개 휴대폰 숨김', (await as(ids.staff, () => q(`select phone from gm.v_directory where id=$1`, [ids.admin]))).rows[0]?.phone === null);
check('016: 보기는 security_invoker', (await q(`select reloptions from pg_class where oid = 'gm.v_directory'::regclass`)).rows[0].reloptions?.includes('security_invoker=true'));
err = null;
try { await as(ids.staff, () => q(`select phone from gm.profiles`)); } catch (e) { err = e; }
check('016: 휴대폰 칸은 여전히 직접 못 읽음', !!err);
await q(`delete from storage.objects where bucket_id = 'space-files'`);
await q(`delete from gm.events where post_id is null`);

// 017: 쓰기도 이 앱 사용자만 · 로그인 전(anon)은 gm 에 못 들어옴
const fails = async (fn) => { try { await fn(); return false; } catch { return true; } };
const asRole = async (role, user, sql) => { await q('begin'); await q(`set local role ${role}`); await q(`select set_config('request.jwt.claim.sub', $1, true)`, [user || '']);
  try { return await q(sql); } finally { await q('rollback'); } };
for (const [who, u] of [['그룹웨어 직원', ext.gw], ['그룹웨어 봇', ext.bot]]) {
  check(`017: ${who}은 알림을 못 넣음`, await fails(() => as(u, () => q(`insert into gm.notifications (user_id, title) values ($1, 'x')`, [u]))));
  check(`017: ${who}은 활동 기록을 못 넣음`, await fails(() => as(u, () => q(`insert into gm.activity_log (user_id, action) values ($1, 'x')`, [u]))));
  check(`017: ${who}은 푸시 설정을 못 넣음`, await fails(() => as(u, () => q(`insert into gm.push_prefs (user_id) values ($1)`, [u]))));
  check(`017: ${who}은 푸시 기기 등록 못 함`, await fails(() => as(u, () => q(`select gm.push_register('e-${who}', 'k', 'a', 'ua')`))));
  check(`017: ${who}에게 라이선스 요약은 null`, (await as(u, () => q(`select gm.license_info() i`))).rows[0].i === null);
}
check('017: gm 직원은 알림 · 기록 · 푸시 넣음', !(await fails(() => as(ids.staff, async () => {
  await q(`insert into gm.notifications (user_id, title) values ($1, 'x')`, [ids.staff]);
  await q(`insert into gm.activity_log (user_id, action) values ($1, 'x')`, [ids.staff]);
  await q(`insert into gm.push_prefs (user_id) values ($1)`, [ids.staff]);
  await q(`select gm.push_register('e-staff', 'k', 'a', 'ua')`);
}))));
check('017: 남의 이름으로는 여전히 못 넣음', await fails(() => as(ids.staff, () => q(`insert into gm.notifications (user_id, title) values ($1, 'x')`, [ids.admin]))));
check('017: 비활성 사용자는 알림 못 넣음', await fails(() => as(ext.gone, () => q(`insert into gm.notifications (user_id, title) values ($1, 'x')`, [ext.gone]))));
check('017: gm 사용자는 라이선스 요약 봄', (await as(ids.field, () => q(`select gm.license_info() i`))).rows[0].i?.mode === 'normal');
check('017: 관리 API(service_role)도 라이선스 요약 봄', (await asRole('service_role', '', `select gm.license_info() i`)).rows[0].i?.mode === 'normal');
check('017: DB 관리자(psql)도 라이선스 요약 봄', (await q(`select gm.license_info() i`)).rows[0].i?.mode === 'normal');
check('017: anon 은 라이선스 요약 못 부름', await fails(() => asRole('anon', '', `select gm.license_info()`)));
check('017: anon 은 gm 표에 못 들어옴', await fails(() => asRole('anon', '', `select 1 from gm.companies limit 1`)));
check('017: 화면은 license_guard_all 못 부름', await fails(() => as(ids.admin, () => q(`select gm.license_guard_all()`))));
check('017: 관리 API도 license_guard_all 못 부름', await fails(() => asRole('service_role', '', `select gm.license_guard_all()`)));
await q(`create table gm.t017 (id int)`);
check('017: 새 표에는 여전히 잠금이 자동으로 붙음', (await q(`select count(*)::int n from pg_trigger where tgrelid = 'gm.t017'::regclass and tgname = 'license_guard'`)).rows[0].n === 1);
await q(`drop table gm.t017`);
check('017: 잠금 트리거가 authenticated 쓰기에 계속 작동', !(await fails(() => as(ids.staff, () => q(`insert into gm.activity_log (user_id, action) values ($1, 'x')`, [ids.staff])))));
await q(`grant usage on schema storage to anon; grant insert on storage.objects to anon; create policy t017_anon on storage.objects for insert to anon with check (bucket_id = 'other-app')`);
{ let m = ''; try { await asRole('anon', '', `insert into storage.objects (bucket_id, name) values ('other-app', 'x')`); } catch (e) { m = e.message; } check('017: 다른 앱의 anon 파일 올리기는 gm 잠금 트리거에 안 걸림' + (m ? ' (' + m + ')' : ''), !m); }
await q(`drop policy t017_anon on storage.objects; revoke insert on storage.objects from anon; revoke usage on schema storage from anon`);
await q(`delete from gm.profiles where id = $1`, [ext.gone]);

// 019: 고객사 관리자(company_admin)는 시스템 관리자가 될 수도, 시스템 관리자 · 타사 계정을 건드릴 수도 없음
const ca = '00000000-0000-0000-0000-0000000000ca', nu = '00000000-0000-0000-0000-0000000000cb';
await q(`insert into auth.users values ($1, 'cadmin@gm.local'), ($2, 'newbie@gm.local')`, [ca, nu]);
await q(`insert into gm.profiles (id, username, name, role, company_id) values ($1,'cadmin','고객사 관리자','company_admin',$2)`, [ca, co[0].id]);
const tryAs = async (u, s, p) => { try { return await asCommit(u, () => q(s, p)); } catch { await q('rollback').catch(() => {}); return null; } };
const prof = async (id) => (await q(`select role, active, company_id, name, dept from gm.profiles where id=$1`, [id])).rows[0];
await tryAs(ca, `update gm.profiles set role='system_admin' where id=$1`, [ca]);
check('019: 회사 관리자가 스스로 시스템 관리자로 못 올림', (await prof(ca)).role === 'company_admin');
await tryAs(ca, `update gm.profiles set active=false, role='viewer', name='x' where id=$1`, [ids.admin]);
const sa = await prof(ids.admin);
check('019: 회사 관리자가 시스템 관리자를 못 고침', sa && sa.active && sa.role === 'system_admin' && sa.name !== 'x');
await tryAs(ca, `delete from gm.profiles where id=$1`, [ids.admin]);
check('019: 회사 관리자가 시스템 관리자를 못 지움', !!(await prof(ids.admin)));
await tryAs(ca, `update gm.profiles set role='system_admin' where id=$1`, [ids.staff]);
check('019: 회사 관리자가 직원을 시스템 관리자로 못 올림', (await prof(ids.staff)).role === 'staff');
await tryAs(ca, `insert into gm.profiles (id, username, name, role, company_id) values ($1,'newbie','n','system_admin',$2)`, [nu, co[0].id]);
check('019: 회사 관리자가 시스템 관리자를 못 만듦', !(await prof(nu)));
await tryAs(ca, `update gm.profiles set name='y' where id=$1`, [ids.other]);
check('019: 회사 관리자가 타사 계정을 못 고침', (await prof(ids.other)).name !== 'y');
await tryAs(ca, `update gm.profiles set dept='공사부', role='viewer' where id=$1`, [ids.staff]);
const st = await prof(ids.staff);
check('019: 회사 관리자는 자기 회사 직원을 고칠 수 있음', st.dept === '공사부' && st.role === 'viewer');
await tryAs(ca, `update gm.profiles set dept='관리부' where id=$1`, [ca]);
check('019: 회사 관리자는 자기 인사정보를 고칠 수 있음', (await prof(ca)).dept === '관리부');
await tryAs(ids.admin, `update gm.profiles set role='staff' where id=$1`, [ids.staff]);
check('019: 시스템 관리자는 역할을 바꿀 수 있음', (await prof(ids.staff)).role === 'staff');
await q(`delete from gm.profiles where id = $1`, [ca]);

// --- 020: 공사 구분 ---
check('020: 이미 있던 프로젝트는 미분류(빈 값)', (await q(`select count(*)::int n from gm.projects where work_type is not null`)).rows[0].n === 0);
for (const t of ['direct', 'subcontract', 'lump']) {
  const r = await asCommit(ids.admin, () => q(`update gm.projects set work_type=$1 where id=(select id from gm.projects limit 1) returning work_type`, [t]));
  check(`020: 공사 구분 ${t} 저장`, r.rows[0]?.work_type === t);
}
check('020: 정해진 구분만 들어감', await asCommit(ids.admin, () => q(`update gm.projects set work_type='etc'`)).then(() => false, () => true));

// --- 021: 거래처 연락처 · 법인차량 ---
const pIns = `insert into gm.partners (company_id, category, category_etc, org_name, site_addresses) values ($1, $2, $3, '시험거래처', '{현장1,현장2}') returning id, site_addresses`;
const pt = await tryAs(ids.staff, pIns, [co[0].id, '발주처', null]);
check('021: 본사 직원이 거래처 등록 (현장주소 여러 곳)', pt?.rows[0].site_addresses.length === 2);
check('021: 기타는 직접 입력이 있어야 함', !(await tryAs(ids.staff, pIns, [co[0].id, '기타', ' '])) && !!(await tryAs(ids.staff, pIns, [co[0].id, '기타', '감리단'])));
check('021: 현장 담당자는 등록 못 함', !(await tryAs(ids.field, pIns, [co[0].id, '발주처', null])));
check('021: 남의 회사에 등록 못 함', !(await tryAs(ids.other, pIns, [co[0].id, '발주처', null])));
const vIns = `insert into gm.vehicles (company_id, model, plate_no, insurance_start, insurance_end) values ($1, '시험차', $2, $3, $4) returning id`;
const vh = (await tryAs(ids.staff, vIns, [co[0].id, '00가0000', '2026-01-01', '2026-12-31']))?.rows[0].id;
check('021: 차량 등록', !!vh);
check('021: 같은 차번호는 한 번만', !(await tryAs(ids.staff, vIns, [co[0].id, '00가0000', null, null])));
check('021: 보험 기간이 거꾸로면 막음', !(await tryAs(ids.staff, vIns, [co[0].id, '00가0001', '2026-12-31', '2026-01-01'])));
const sIns = `insert into gm.vehicle_services (vehicle_id, item, mileage) values ($1, '엔진오일', 1000) returning id`;
check('021: 정비항목은 본사 직원만', !!(await tryAs(ids.staff, sIns, [vh])) && !(await tryAs(ids.field, sIns, [vh])) && !(await tryAs(ids.other, sIns, [vh])));
for (const [t, n] of [['partners', 2], ['vehicles', 1], ['vehicle_services', 1]]) {
  const see = async (u) => (await as(u, () => q(`select * from gm.${t}`))).rowCount;
  check(`021: ${t} 같은 회사 현장 담당자는 보임, 타사는 안 보임`, await see(ids.field) === n && await see(ids.other) === 0);
}
await tryAs(ids.field, `delete from gm.partners`); await tryAs(ids.other, `delete from gm.vehicles`);
check('021: 권한 없는 사람은 못 지움', (await q(`select (select count(*) from gm.partners) + (select count(*) from gm.vehicles) n`)).rows[0].n === '3');
await tryAs(ids.staff, `delete from gm.vehicles where id=$1`, [vh]);
check('021: 차량을 지우면 정비항목도 지워짐', (await q(`select count(*)::int n from gm.vehicle_services`)).rows[0].n === 0);
check('021: 새 표에 라이선스 잠금이 붙음', (await q(`select count(*)::int n from pg_trigger where tgname='license_guard' and tgrelid in ('gm.partners'::regclass,'gm.vehicles'::regclass,'gm.vehicle_services'::regclass)`)).rows[0].n === 3);

// --- 022: 전자결재 ---
{
  const U = Object.fromEntries(['dr', 'isa', 'ceo', 'sub', 'out', 'adm'].map((k, i) => [k, `00000000-0000-0000-0000-00000000a00${i}`]));
  for (const [k, id] of Object.entries(U)) {
    await q(`insert into auth.users values ($1,$2)`, [id, k + '@gm.local']);
    await q(`insert into gm.profiles (id, username, name, role, company_id) values ($1,$2,$2,$3,$4)`, [id, k, k === 'adm' ? 'company_admin' : k === 'dr' ? 'field' : 'staff', co[0].id]);
  }
  let err = '';
  const run = async (u, s, p) => { err = ''; try { return await asCommit(u, () => q(s, p)); } catch (e) { err = e.message; return null; } };
  const save = async (o = {}, u = U.dr) => (await run(u, `select gm.approval_save($1,$2,$3,$4,$5,null,$6,$7,$8,$9,$10) id`, [o.id ?? null, o.type ?? '품의서', o.title ?? '시험', JSON.stringify(o.body ?? {}), o.amount ?? null, o.cc ?? [], JSON.stringify(o.files ?? []),
    JSON.stringify(o.steps ?? [{ user_id: U.isa, label: '이사' }, { user_id: U.ceo, label: '대표이사' }]), o.submit ?? true, o.prev ?? null]))?.rows[0].id;
  const act = async (u, id, a, c = null) => !!(await run(u, `select gm.approval_act($1,$2,$3)`, [id, a, c]));
  const doc = async (id) => (await q(`select * from gm.approvals where id=$1`, [id])).rows[0];
  const steps = async (id) => (await q(`select * from gm.approval_steps where approval_id=$1 order by seq`, [id])).rows;
  const sees = async (u, id) => (await as(u, () => q(`select 1 from gm.approvals where id=$1`, [id]))).rowCount === 1;
  const inbox = async (u) => (await as(u, () => q(`select * from gm.approval_inbox() id`))).rows.map((r) => r.id);
  const notes = async (u) => (await q(`select count(*)::int n from gm.notifications where user_id=$1 and title like '[전자결재]%'`, [u])).rows[0].n;

  // 도장
  const st = (k) => `stamp/${U[k]}/a.png`;
  check('022: 도장은 본인이 등록', !!(await run(U.isa, `update gm.profiles set stamp_path=$2 where id=$1`, [U.isa, st('isa')])));
  await run(U.adm, `update gm.profiles set stamp_path=$2 where id=$1`, [U.ceo, st('ceo')]);
  check('022: 관리자도 남의 도장을 못 바꿈', /본인만/.test(err));
  await run(U.ceo, `update gm.profiles set stamp_path=$2 where id=$1`, [U.ceo, st('isa')]);
  check('022: 남의 도장 파일을 내 도장으로 못 씀', /본인만/.test(err));

  // 보통 흐름
  const a = await save({ cc: [U.sub] });
  check('022: 올리면 번호가 매겨지고 첫 결재자 차례', /^품의-\d{4}-001$/.test((await doc(a)).doc_no) && (await inbox(U.isa)).includes(a) && !(await inbox(U.ceo)).includes(a));
  check('022: 결재자 · 참조자에게 알림', await notes(U.isa) === 1 && await notes(U.sub) === 1);
  check('022: 관계자만 봄 (관리자 · 시스템 관리자도 관계없으면 안 보임)', await sees(U.dr, a) && await sees(U.isa, a) && await sees(U.ceo, a) && await sees(U.sub, a) && !(await sees(U.out, a)) && !(await sees(U.adm, a)) && !(await sees(ids.admin, a)) && !(await sees(ids.other, a)));
  check('022: 차례가 아니면 승인 못 함', !(await act(U.ceo, a, 'approve')) && !(await act(U.out, a, 'approve')) && !(await act(U.dr, a, 'approve')));
  check('022: 표를 직접 고쳐 승인 못 함', !(await run(U.isa, `update gm.approvals set status='approved' where id=$1`, [a])) && !(await run(U.isa, `update gm.approval_steps set status='approved' where approval_id=$1`, [a])) && !(await run(U.dr, `insert into gm.approval_steps (approval_id,seq,label,user_name) values ($1,9,'x','x')`, [a])));
  check('022: 알림 함수를 직접 못 부름', !(await run(U.dr, `select gm.approval_notify($1,$2,'x')`, [a, [U.ceo]])));
  check('022: 전결 권한 없으면 전결 못 함', !(await act(U.isa, a, 'final')) && /전결 권한/.test(err));
  check('022: 순서대로 승인 → 완료', await act(U.isa, a, 'approve', '확인') && (await doc(a)).status === 'pending' && (await inbox(U.ceo)).includes(a) && await act(U.ceo, a, 'approve') && (await doc(a)).status === 'approved');
  check('022: 결재 당시 도장이 남음', (await steps(a))[0].stamp_path === st('isa') && (await steps(a))[1].stamp_path === null);
  check('022: 완료된 문서는 고치기 · 회수 · 지우기 · 재승인 안 됨', !(await save({ id: a })) && !(await run(U.dr, `select gm.approval_withdraw($1)`, [a])) && !(await run(U.dr, `select gm.approval_delete($1)`, [a])) && !(await act(U.ceo, a, 'approve')));

  // 반려 · 다시 올리기 · 회수
  const b = await save();
  check('022: 번호가 이어짐', (await doc(b)).doc_no.endsWith('-002'));
  check('022: 반려는 사유 필수', !(await act(U.isa, b, 'reject')) && await act(U.isa, b, 'reject', '금액 확인') && (await doc(b)).status === 'rejected');
  const b2 = await save({ prev: b });
  check('022: 반려 문서는 새 문서로 다시 올림', !!b2 && (await doc(b2)).prev_id === b && !(await save({ prev: a })));
  check('022: 첫 결재 전에는 회수, 회수하면 남에게 안 보임', !!(await run(U.dr, `select gm.approval_withdraw($1)`, [b2])) && !(await sees(U.isa, b2)) && (await inbox(U.isa)).length === 0);
  await save({ id: b2, type: '휴가신청서' }); check('022: 회수 뒤 고쳐 올려도 번호 · 종류는 그대로', (await doc(b2)).doc_no.endsWith('-003') && (await doc(b2)).doc_type === '품의서');
  await act(U.isa, b2, 'approve'); check('022: 결재가 시작되면 회수 못 함', !(await run(U.dr, `select gm.approval_withdraw($1)`, [b2])));

  // 올릴 때 확인
  check('022: 결재자 없음 · 본인 · 중복 · 타사 · 5명은 안 됨', !(await save({ steps: [] })) && !(await save({ steps: [{ user_id: U.dr }] })) && !(await save({ steps: [{ user_id: U.isa }, { user_id: U.isa }] })) && !(await save({ steps: [{ user_id: ids.other }] }))
    && !(await save({ steps: [U.isa, U.ceo, U.sub, U.out, U.adm].map((x) => ({ user_id: x })) })));
  check('022: 남의 파일 경로는 첨부 못 함', !(await save({ files: [{ path: st('isa'), name: 'x' }] })) && !(await save({ files: [{ path: `approval/${U.isa}/x.pdf`, name: 'x' }] })));
  check('022: 지출 0원 · 거꾸로 된 휴가 기간은 안 됨', !(await save({ type: '지출결의서' })) && !(await save({ type: '휴가신청서', body: { from: '2026-12-20', to: '2026-12-18' } })) && !(await save({ type: '휴가신청서' })));
  const e = await save({ type: '지출결의서', amount: 1, body: { items: [{ name: 'a', amount: 1000 }, { name: 'b', amount: 2500 }] } });
  check('022: 지출 금액은 DB가 다시 더함', Number((await doc(e)).amount) === 3500);
  const dft = await save({ submit: false, steps: [] });
  check('022: 작성 중 문서는 본인만 보고 지울 수 있음', !!dft && !(await sees(U.isa, dft)) && !(await run(U.isa, `select gm.approval_delete($1)`, [dft])) && !!(await run(U.dr, `select gm.approval_delete($1)`, [dft])));

  // 전결
  check('022: 전결 권한은 관리자만 줌', !(await run(U.isa, `insert into gm.approval_finalizers values ($1,'지출결의서')`, [U.isa])) && !!(await run(U.adm, `insert into gm.approval_finalizers values ($1,'지출결의서')`, [U.isa])) && !(await run(U.adm, `insert into gm.approval_finalizers values ($1,'지출결의서')`, [ids.other])));
  const p1 = await save(); check('022: 전결 권한은 문서 종류별', !(await act(U.isa, p1, 'final')));
  check('022: 전결하면 뒤 단계 생략하고 완료', await act(U.isa, e, 'final') && (await doc(e)).status === 'approved' && (await steps(e)).map((x) => x.status + x.kind).join() === 'approvedfinal,skippednormal');

  // 대결
  const day = (n) => new Date(Date.now() + 9 * 3600e3 + n * 864e5).toISOString().slice(0, 10);
  const subIns = `insert into gm.approval_substitutes (user_id, substitute_id, starts_on, ends_on) values ($1,$2,$3,$4)`;
  check('022: 대리인은 본인 · 관리자만 정함', !(await run(U.sub, subIns, [U.isa, U.sub, day(0), day(1)])) && !(await run(U.isa, subIns, [U.isa, ids.other, day(0), day(1)])));
  await run(U.isa, subIns, [U.isa, U.out, day(1), day(5)]); check('022: 기간 전에는 대결 못 함', !(await act(U.out, p1, 'approve')) && !(await sees(U.out, p1)));
  await run(U.isa, subIns, [U.isa, U.sub, day(0), day(1)]); await run(U.isa, subIns, [U.isa, U.dr, day(0), day(1)]);
  check('022: 대리인에게 문서가 보이고, 기안자는 자기 문서 대결 못 함', (await inbox(U.sub)).includes(p1) && !(await inbox(U.dr)).includes(p1) && !(await act(U.dr, p1, 'approve')));
  await run(U.adm, `insert into gm.approval_finalizers values ($1,'품의서')`, [U.sub]);
  check('022: 대결로 전결은 못 함', !(await act(U.sub, p1, 'final')));
  check('022: 대결 승인 기록', await act(U.sub, p1, 'approve') && (await steps(p1))[0].kind === 'proxy' && (await steps(p1))[0].acted_by === U.sub && (await steps(p1))[0].user_id === U.isa && await sees(U.sub, p1));

  // 파일
  const put = (u, n) => run(u, `insert into storage.objects (bucket_id, name) values ('project-files', $1)`, [n]);
  const fp = `approval/${U.dr}/f.pdf`;
  check('022: 파일은 자기 폴더에만 올림', !!(await put(U.dr, fp)) && !!(await put(U.isa, st('isa'))) && !(await put(U.dr, `stamp/${U.isa}/b.png`)));
  const file = async (u, n) => (await as(u, () => q(`select 1 from storage.objects where name=$1`, [n]))).rowCount === 1;
  const g = await save({ files: [{ path: fp, name: 'f.pdf' }], steps: [{ user_id: U.ceo, label: '대표이사' }] });
  check('022: 첨부는 문서를 볼 수 있는 사람만', !!g && await file(U.dr, fp) && await file(U.ceo, fp) && !(await file(U.out, fp)) && !(await file(U.adm, fp)));
  check('022: 도장은 찍힌 문서를 볼 수 있는 사람만', await file(U.dr, st('isa')) && !(await file(U.out, st('isa'))) && !(await file(U.adm, st('isa'))));

  // 결재선
  const line = `insert into gm.approval_lines (name, steps, is_default) values ($1, '[]', true)`;
  check('022: 결재선은 본인 것만, 기본은 하나', !!(await run(U.dr, line, ['기본'])) && !(await run(U.dr, line, ['둘'])) && (await as(U.isa, () => q(`select * from gm.approval_lines`))).rowCount === 0);
  check('022: 읽기 전용이면 결재도 막힘 (잠금 트리거)', (await q(`select count(*)::int n from pg_trigger where tgname='license_guard' and tgrelid::regclass::text like 'gm.approval%'`)).rows[0].n === 5);
}

{ // --- 029: 기안서 ---
  const [a, b] = (await q(`select x.id a, y.id b from gm.profiles x join gm.profiles y on y.company_id=x.company_id and y.id<>x.id where x.active and y.active limit 1`)).rows.flatMap((r) => [r.a, r.b]);
  const save = (t, submit) => asCommit(a, () => q(`select gm.approval_save(null,$1,'시험','{"content":"x"}',5000,null,'{}','[]',$2,$3) id`, [t, JSON.stringify([{ user_id: b, label: '이사' }]), submit]));
  const id = (await save('기안서', true)).rows[0].id; const d = (await q(`select doc_no, amount, status from gm.approvals where id=$1`, [id])).rows[0];
  check('029: 기안서를 올리면 기안-연도-번호, 금액 없음', /^기안-\d{4}-001$/.test(d.doc_no) && d.amount === null && d.status === 'pending');
  check('029: 없는 양식은 막음', await save('아무거나', false).then(() => false, () => true));
  await asCommit(b, () => q(`select gm.approval_act($1,'approve')`, [id])); check('029: 기안서 승인', (await q(`select status from gm.approvals where id=$1`, [id])).rows[0].status === 'approved');
}

{ // --- 023: 입사일은 본인이 한 번만 ---
  const { id, rank } = (await q(`select id, rank from gm.profiles where role = 'field' and active and hire_date is null limit 1`)).rows[0];
  const hire = async () => (await q(`select hire_date::text h from gm.profiles where id=$1`, [id])).rows[0].h;
  const set = (v) => asCommit(id, () => q(`update gm.profiles set hire_date=$2, rank='사장' where id=$1`, [id, v]));
  await set('2024-03-02'); check('023: 비어 있으면 본인이 입사일을 넣음 (직급은 그대로)', (await hire()) === '2024-03-02' && (await q(`select rank from gm.profiles where id=$1`, [id])).rows[0].rank === rank);
  await set('2010-01-01'); await set(null); check('023: 넣은 뒤에는 본인이 못 바꿈', (await hire()) === '2024-03-02');
}

{ // --- 024: 이전 사용 연차는 관리자만, 연차 기준은 자기 회사 관리자까지 ---
  const one = async (w) => (await q(`select id, company_id from gm.profiles where active and ${w} limit 1`)).rows[0];
  const f = await one(`role='field'`), a = await one(`role='company_admin' and company_id='${f.company_id}'`);
  const other = (await q(`select id from gm.companies where id<>$1 limit 1`, [f.company_id])).rows[0]?.id || '00000000-0000-0000-0000-00000000dead';
  const set = (u, d) => asCommit(u, () => q(`update gm.profiles set leave_used_days=$2, leave_used_on='2026-12-01' where id=$1`, [f.id, d]));
  const days = async () => (await q(`select leave_used_days::float d from gm.profiles where id=$1`, [f.id])).rows[0].d;
  await set(f.id, 1); check('024: 이전 사용 연차는 본인이 못 넣음', (await days()) === null);
  await set(a.id, 4.5); await set(f.id, 0); check('024: 관리자가 넣고 본인은 못 바꿈', (await days()) === 4.5);
  const basis = async (u, c, b) => { try { await asCommit(u, () => q(`select gm.set_leave_basis($1,$2)`, [c, b])); return true; } catch { return false; } };
  check('024: 연차 기준은 자기 회사 관리자만', (await basis(a.id, f.company_id, 'fiscal')) && !(await basis(f.id, f.company_id, 'hire')) && !(await basis(a.id, other, 'fiscal')) && !(await basis(a.id, f.company_id, 'x'))
    && (await q(`select leave_basis b from gm.companies where id=$1`, [f.company_id])).rows[0].b === 'fiscal');
}

{ // --- 025: 클라우드 ---
  const co = (await q(`select id from gm.companies order by sort limit 1`)).rows[0].id, co2 = (await q(`insert into gm.companies (code, name) values ('zz-cloud', '다른 회사') returning id`)).rows[0].id;
  const U = {}; let k = 0;
  for (const [n, role, c, dept, pos] of [['fin', 'staff', co, '관리 팀', '과장'], ['ceo', 'staff', co, null, '대표이사'], ['eng', 'staff', co, '공사관리팀', '이사'], ['adm', 'company_admin', co, null, null], ['sys', 'system_admin', co, null, null], ['fin2', 'staff', co2, '관리팀', null], ['fld', 'field', co, null, null]]) {
    const id = `00000000-0000-0000-0000-0000000c000${k++}`; U[n] = id; await q(`insert into auth.users values ($1,$2)`, [id, `c-${n}@gm.local`]);
    await q(`insert into gm.profiles (id,username,name,role,company_id,dept,position) values ($1,$2,$2,$3,$4,$5,$6)`, [id, 'c-' + n, role, c, dept, pos]);
  }
  const run = async (u, s, p) => { try { return (await asCommit(u, () => q(s, p))).rowCount; } catch { return -1; } };
  const n = async (u, s, p) => (await as(u, () => q(s, p))).rowCount;
  const put = (u, name) => run(u, `insert into storage.objects (bucket_id, name) values ('project-files', $1)`, [name]);
  const file = (u, name) => n(u, `select 1 from storage.objects where name=$1`, [name]);
  const rm = async (u, p) => [await run(u, `delete from storage.objects where name=$1`, [p]), await run(u, `delete from gm.cloud_files where path=$1`, [p])].join();
  const add = (u, c, path) => run(u, `insert into gm.cloud_files (area, company_id, folder, path, file_name) values ('finance',$1,'매입',$2,'a.pdf')`, [c, path]);
  const fp = `finance/${U.fin}/a.pdf`;
  check('025: 관리팀은 올림', (await put(U.fin, fp)) === 1 && (await add(U.fin, co, fp)) === 1);
  const see = async (u) => [await n(u, `select 1 from gm.cloud_files where area='finance'`), await file(u, fp)].join();
  check('025: 관리팀 · 대표이사는 표와 파일이 보임', (await see(U.fin)) === '1,1' && (await see(U.ceo)) === '1,1');
  for (const [x, l] of [['eng', '공사관리팀 이사'], ['adm', '회사 관리자'], ['sys', '시스템 관리자'], ['fin2', '타사 관리팀'], ['fld', '현장']]) check(`025: ${l}는 표도 파일도 안 보임`, (await see(U[x])) === '0,0');
  check('025: 해당 없는 사람은 못 올리고 못 지움', (await put(U.sys, `finance/${U.sys}/b.pdf`)) === -1 && (await add(U.eng, co, `finance/${U.eng}/b.pdf`)) === -1 && (await rm(U.sys, fp)) === '0,0' && (await rm(U.adm, fp)) === '0,0');
  check('025: 남의 파일 경로 · 남의 회사로 못 넣음', (await add(U.fin2, co2, `finance/${U.fin}/z.pdf`)) === -1 && (await add(U.fin2, co, `finance/${U.fin2}/x.pdf`)) === -1);
  await run(U.eng, `update gm.profiles set dept='관리팀', position='대표이사' where id=$1`, [U.eng]);
  check('025: 스스로 관리팀이 될 수 없음', (await see(U.eng)) === '0,0');
  const pj = (await q(`insert into gm.projects (company_id, name) values ($1, '클라우드 시험') returning id`, [co])).rows[0].id; await q(`insert into gm.project_members (project_id, user_id) values ($1,$2)`, [pj, U.fld]);
  const pp = `${pj}/cloud/a.pdf`, addP = (u, path) => run(u, `insert into gm.cloud_files (area, project_id, folder, path, file_name) values ('project',$1,'기타 자료',$2,'a.pdf')`, [pj, path]);
  check('025: 프로젝트 기타 자료는 참여자가 올림', (await put(U.fld, pp)) === 1 && (await addP(U.fld, pp)) === 1);
  check('025: 지우기는 본사만', (await rm(U.fld, pp)) === '0,0' && (await rm(U.adm, pp)) === '1,1');
  check('025: 참여하지 않으면 못 올림 · 다른 경로 막음', (await addP(U.eng, `${pj}/cloud/b.pdf`)) === -1 && (await addP(U.fld, `finance/${U.fin}/z.pdf`)) === -1);
  const ap = `approval/${U.eng}/s.pdf`; await put(U.eng, ap); check('025: 시스템 관리자도 남의 결재 첨부 파일은 안 보임', (await file(U.sys, ap)) === 0 && (await file(U.eng, ap)) === 1);
  check('025: 대표이사가 지움', (await rm(U.ceo, fp)) === '1,1');
  await add(U.fin, co, `finance/${U.fin}/keep.pdf`);   // 계정 초기화 때 작성자 칸이 비워지는지
}

{ // --- 026 차량 서류 · 027 AI 설정 · 028 업무일지 ---
  const id = async (n) => (await q(`select id, company_id from gm.profiles where username=$1`, ['c-' + n])).rows[0];
  const U = {}; for (const n of ['fin', 'ceo', 'eng', 'adm', 'sys', 'fin2', 'fld']) U[n] = await id(n);
  const run = async (u, s, p) => { try { return (await asCommit(u.id, () => q(s, p))).rowCount; } catch { return -1; } };
  const n = async (u, s, p) => { try { return (await as(u.id, () => q(s, p))).rowCount; } catch { return -1; } };
  const v = (await q(`insert into gm.vehicles (company_id, model, plate_no) values ($1,'시험차','99하9999') returning id`, [U.eng.company_id])).rows[0].id;
  const path = `vehicle/${U.eng.company_id}/a.pdf`, put = (u, x) => run(u, `insert into storage.objects (bucket_id, name) values ('project-files',$1)`, [x]);
  const add = (u, x) => run(u, `insert into gm.vehicle_files (vehicle_id, kind, path, file_name) values ($1,'registration',$2,'a.pdf')`, [v, x]);
  const see = async (u) => [await n(u, `select 1 from gm.vehicle_files`), await n(u, `select 1 from storage.objects where name=$1`, [path])].join();
  check('026: 본사 직원이 차량 서류를 올리고 봄', (await put(U.eng, path)) === 1 && (await add(U.eng, path)) === 1 && (await see(U.eng)) === '1,1');
  check('026: 현장 · 타사는 차량 서류를 못 봄 · 못 올림', (await see(U.fld)) === '0,0' && (await see(U.fin2)) === '0,0' && (await put(U.fld, path + 'x')) === -1 && (await put(U.fin2, path + 'y')) === -1 && (await add(U.fin2, path + 'z')) === -1);
  check('026: 다른 폴더 경로로 못 넣음', (await add(U.eng, `finance/${U.fin.id}/keep.pdf`)) === -1);
  check('026: 서류를 지워도 정비 기록은 남음', await (async () => { const f = (await q(`select id from gm.vehicle_files where vehicle_id=$1`, [v])).rows[0].id; await run(U.eng, `insert into gm.vehicle_services (vehicle_id, item, shop, amount, file_id) values ($1,'오일','정비소',50000,$2)`, [v, f]); await run(U.eng, `delete from gm.vehicle_files where id=$1`, [f]); return (await q(`select file_id, amount::int a from gm.vehicle_services where vehicle_id=$1`, [v])).rows.every((x) => x.file_id === null && x.a === 50000); })());

  await q(`insert into gm.ai_settings (company_id, provider, model, key_enc, key_last4, updated_by) values ($1,'claude','m','x','abcd',$2)`, [U.adm.company_id, U.adm.id]);
  check('027: AI 설정 표는 관리자도 직접 못 읽고 못 씀', (await n(U.adm, `select 1 from gm.ai_settings`)) === -1 && (await n(U.sys, `select 1 from gm.ai_settings`)) === -1 && (await run(U.sys, `update gm.ai_settings set model='y'`)) === -1);

  const wl = (u, d, sub, who = u) => run(u, `insert into gm.work_logs (author_id, company_id, log_date, body, submitted_at) values ($1,$2,$3,'{"work":"a"}',$4)`, [who.id, who.company_id, d, sub]);
  const c2 = async (u) => n(u, `select 1 from gm.work_logs`);
  check('028: 본인 것만 씀 · 하루 한 장', (await wl(U.eng, '2026-12-14', null)) === 1 && (await wl(U.eng, '2026-12-14', null)) === -1 && (await wl(U.eng, '2026-12-13', null, U.fld)) === -1 && (await run(U.eng, `insert into gm.work_logs (company_id, log_date) values ($1,'2026-12-01')`, [U.fin2.company_id])) === -1);
  check('028: 작성 중은 본인만', (await c2(U.eng)) === 1 && (await c2(U.ceo)) === 0 && (await c2(U.adm)) === 0);
  await run(U.eng, `update gm.work_logs set submitted_at=now()`);
  check('028: 제출하면 회사 관리자 · 대표이사가 봄', (await c2(U.ceo)) === 1 && (await c2(U.adm)) === 1 && (await c2(U.fin)) === 0 && (await c2(U.fld)) === 0 && (await c2(U.fin2)) === 0);
  check('028: 관리자도 남의 일지를 못 고치고 못 지움', (await run(U.adm, `update gm.work_logs set body='{}'`)) === 0 && (await run(U.ceo, `delete from gm.work_logs`)) === 0);
}

{ // --- 030: 공지 피드 댓글 ---
  const co = (await q(`select id from gm.companies order by sort limit 1`)).rows[0].id, U = {};
  for (const [k, role] of [['ed', 'staff'], ['fd', 'field'], ['out', 'staff'], ['vw', 'viewer'], ['off', 'field']]) {
    U[k] = crypto.randomUUID(); await q(`insert into auth.users values ($1,$2)`, [U[k], k + '-030@gm.local']);
    await q(`insert into gm.profiles (id, username, name, role, company_id, active) values ($1,$2,$2,$3,$4,$5)`, [U[k], k + '030', role, co, k !== 'off']);
  }
  const pj = (await q(`insert into gm.projects (company_id, name) values ($1,'피드 시험') returning id`, [co])).rows[0].id;
  for (const k of ['ed', 'fd', 'vw', 'off']) await q(`insert into gm.project_members (project_id, user_id) values ($1,$2)`, [pj, U[k]]);
  const run = async (u, s, v = []) => { try { return (await asCommit(u, () => q(s, v))).rowCount; } catch { return -1; } };
  const inbox = async (u, t) => (await q(`select link from gm.notifications where user_id=$1 and title=$2`, [u, '[피드 시험] ' + t])).rows.map((x) => x.link);
  await run(U.ed, `insert into gm.project_alerts (project_id, kind, text, pinned, created_by) values ($1,'notice','내일 휴무',true,$2)`, [pj, U.fd]);
  const al = (await q(`select id, created_by from gm.project_alerts where project_id=$1`, [pj])).rows[0];
  check('030: 남의 이름으로 공지를 못 올림', al.created_by === U.ed);
  check('030: 공지 알림은 참여자에게, 본인 · 중지 계정 제외', (await inbox(U.fd, '공지'))[0] === `/field/requests?p=${pj}&alert=${al.id}` && (await inbox(U.vw, '공지'))[0] === `/projects/${pj}?alert=${al.id}` && !(await inbox(U.ed, '공지')).length && !(await inbox(U.off, '공지')).length);
  const add = (u, b, who = u) => run(u, `insert into gm.alert_comments (alert_id, author_id, body) values ($1,$2,$3)`, [al.id, who, b]);
  check('030: 현장 담당자도 댓글', (await add(U.fd, '확인했습니다')) === 1 && (await inbox(U.ed, '댓글')).length === 1 && !(await inbox(U.fd, '댓글')).length);
  check('030: 참여하지 않으면 못 보고 못 씀 · 남의 이름 · 빈 댓글 막음', (await add(U.out, 'x')) === -1 && (await run(U.out, `select 1 from gm.alert_comments`)) === 0 && (await add(U.vw, 'x', U.fd)) === -1 && (await add(U.fd, '  ')) === -1);
  await add(U.ed, '고맙습니다'); check('030: 먼저 댓글 단 사람에게도 알림', (await inbox(U.fd, '댓글')).length === 1);
  const del = (u, who) => run(u, `delete from gm.alert_comments where author_id=$1`, [who]);
  check('030: 지우기는 본인 · 편집 권한만, 고치기는 없음', (await del(U.fd, U.ed)) === 0 && (await del(U.out, U.fd)) === 0 && (await run(U.fd, `update gm.alert_comments set body='z'`)) === -1 && (await del(U.fd, U.fd)) === 1 && (await del(U.ed, U.ed)) === 1);
  await add(U.fd, '남김');
}

{ // --- 031: 공사서류 단계별 목록 ---
  const co = (await q(`select id from gm.companies order by sort limit 1`)).rows[0].id, U = {};
  for (const [k, role] of [['ed', 'staff'], ['vw', 'viewer'], ['out', 'staff']]) {
    U[k] = crypto.randomUUID(); await q(`insert into auth.users values ($1,$2)`, [U[k], k + '-031@gm.local']);
    await q(`insert into gm.profiles (id, username, name, role, company_id) values ($1,$2,$2,$3,$4)`, [U[k], k + '031', role, co]);
  }
  const pj = (await q(`insert into gm.projects (company_id, name) values ($1,'서류 시험') returning id`, [co])).rows[0].id;
  for (const k of ['ed', 'vw']) await q(`insert into gm.project_members (project_id, user_id) values ($1,$2)`, [pj, U[k]]);
  const run = async (u, s, v = []) => { try { return (await asCommit(u, () => q(s, v))).rowCount; } catch { return -1; } };
  const mark = (u, st, who = u) => run(u, `insert into gm.site_doc_checks (project_id, item, status, updated_by) values ($1,'start.letter',$2,$3)
    on conflict (project_id, item) do update set status = excluded.status, updated_by = excluded.updated_by`, [pj, st, who]);
  const see = (u) => run(u, `select 1 from gm.site_doc_checks where project_id=$1`, [pj]);
  check('031: 편집 권한만 표시 · 바꾸기, 남의 이름 · 없는 상태 막음', (await mark(U.ed, 'ready')) === 1 && (await mark(U.ed, 'na')) === 1 && (await mark(U.vw, 'ready')) === -1 && (await mark(U.out, 'ready')) === -1 && (await mark(U.ed, 'na', U.vw)) === -1 && (await mark(U.ed, 'x')) === -1);
  check('031: 참여자는 보기만, 참여하지 않으면 안 보임', (await see(U.vw)) === 1 && (await see(U.out)) === 0 && (await run(U.vw, `delete from gm.site_doc_checks`)) === 0);
  check('031: 표시 지우기', (await run(U.ed, `delete from gm.site_doc_checks where project_id=$1`, [pj])) === 1);
  await mark(U.ed, 'ready');
}

{ // --- 033: 체험(게스트) 계정 ---
  const co = (await q(`select id from gm.companies order by sort limit 1`)).rows[0].id, U = {};
  for (const k of ['gs', 'ed']) {
    U[k] = crypto.randomUUID(); await q(`insert into auth.users values ($1,$2)`, [U[k], k + '-033@gm.local']);
    await q(`insert into gm.profiles (id, username, name, role, company_id) values ($1,$2,$2,'staff',$3)`, [U[k], k + '033', co]);
  }
  const pj = (await q(`insert into gm.projects (company_id, name) values ($1,'체험 시험') returning id`, [co])).rows[0].id;
  for (const k of ['gs', 'ed']) await q(`insert into gm.project_members (project_id, user_id, can_boq, can_labor) values ($1,$2,true,true)`, [pj, U[k]]);
  await q(`insert into gm.guests (user_id) values ($1)`, [U.gs]);
  const run = async (u, s, v = []) => { try { return (await asCommit(u, () => q(s, v))).rowCount; } catch (e) { return e.message; } };
  const no = (r) => typeof r === 'string' && r.includes('체험 계정');
  const tables = (await q(`select c.relname t, (select a.attname from pg_attribute a where a.attrelid = c.oid and a.attnum > 0 and not a.attisdropped and a.attgenerated = '' order by a.attnum limit 1) col
    from pg_class c join pg_namespace s on s.oid = c.relnamespace where s.nspname='gm' and c.relkind in ('r','p') order by 1`)).rows;
  // 권한이 아예 없는 표는 'permission denied' 로 막힘
  const shut = (r) => no(r) || (typeof r === 'string' && r.includes('permission denied')), open = [];
  for (const { t, col } of tables) for (const s of [`insert into gm."${t}" default values`, `update gm."${t}" set "${col}" = "${col}"`, `delete from gm."${t}"`]) if (!shut(await run(U.gs, s))) open.push(s);
  check(`033: 게스트는 모든 표(${tables.length}개)에 넣기 · 고치기 · 지우기 불가`, open.length === 0 && tables.length > 50); if (open.length) console.log(open);
  check('033: 게스트도 프로젝트는 보임', (await run(U.gs, `select 1 from gm.projects where id=$1`, [pj])) === 1);
  check('033: DB 함수를 거친 쓰기도 막음', no(await run(U.gs, `select gm.push_register('https://e/x','k','a','t')`)));
  check('033: 다른 직원은 그대로 저장됨', (await run(U.ed, `update gm.projects set name='체험 시험2' where id=$1`, [pj])) === 1);
  const up = (u) => run(u, `insert into storage.objects (bucket_id, name) values ('project-files', $1)`, [pj + '/docs/' + u]);
  check('033: 파일 올리기 · 지우기는 게스트만 막음', typeof (await up(U.gs)) === 'string' && (await up(U.ed)) === 1 && (await run(U.gs, `delete from storage.objects where name like $1`, [pj + '%'])) === 0 && (await run(U.ed, `delete from storage.objects where name like $1`, [pj + '%'])) === 1);
  const mail = async (id) => { try { return (await q(`update auth.users set email = 'z' || email where id=$1`, [id])).rowCount; } catch (e) { return e.message; } };
  check('033: 로그인 정보는 게스트만 잠김', no(await mail(U.gs)) && (await mail(U.ed)) === 1 && (await q(`update auth.users set email = email where id=$1`, [U.gs])).rowCount === 1);
  let seen = false; try { await as(U.gs, () => q(`select * from gm.guests`)); seen = true; } catch { /* 막힘 */ }
  check('033: 게스트 표는 못 보고, 본인이 게스트인지만 알 수 있음', !seen && (await as(U.gs, () => q(`select gm.is_guest() g`))).rows[0].g === true && (await as(U.ed, () => q(`select gm.is_guest() g`))).rows[0].g === false);
  await q(`create table gm.zz_new (id int)`); await q(`grant all on gm.zz_new to authenticated`);
  check('033: 앞으로 만드는 표에도 자동으로 걸림', no(await run(U.gs, `insert into gm.zz_new values (1)`))); await q(`drop table gm.zz_new`);
  await q(`delete from gm.projects where id=$1`, [pj]); for (const k of ['gs', 'ed']) await q(`delete from auth.users where id=$1`, [U[k]]);
}

// --- 계정 초기화 (scripts/reset-accounts.sql) ---
await q(`insert into auth.users values ('00000000-0000-0000-0000-0000000000aa', 'someone@hobis.app')`);
const before = (await q(`select count(*)::int n from gm.projects`)).rows[0].n;
await q(fs.readFileSync('../scripts/reset-accounts.sql', 'utf8'));
check('계정 초기화: GM 계정 모두 지워짐', (await q(`select count(*)::int n from gm.profiles`)).rows[0].n === 0 && (await q(`select count(*)::int n from auth.users where email like '%@gm.local'`)).rows[0].n === 0);
check('계정 초기화: 다른 앱 계정은 그대로', (await q(`select count(*)::int n from auth.users where email = 'someone@hobis.app'`)).rows[0].n === 1);
check('계정 초기화: 프로젝트 자료는 그대로', (await q(`select count(*)::int n from gm.projects`)).rows[0].n === before && before > 0);
check('계정 초기화: 작성자 칸만 비워짐', (await q(`select count(*)::int n from gm.projects where created_by is not null`)).rows[0].n === 0);

{ // --- 036 서류 추가 · 양식 작성 ---
  const co = (await q(`select id from gm.companies order by sort limit 1`)).rows[0].id, U = {};
  for (const [k, role] of [['ed', 'staff'], ['vw', 'viewer'], ['fd', 'field'], ['out', 'staff']]) {
    U[k] = crypto.randomUUID(); await q(`insert into auth.users values ($1,$2)`, [U[k], k + '-036@gm.local']);
    await q(`insert into gm.profiles (id, username, name, role, company_id) values ($1,$2,$2,$3,$4)`, [U[k], k + '036', role, co]);
  }
  const pj = (await q(`insert into gm.projects (company_id, name) values ($1,'양식 시험') returning id`, [co])).rows[0].id;
  for (const k of ['ed', 'vw', 'fd']) await q(`insert into gm.project_members (project_id, user_id) values ($1,$2)`, [pj, U[k]]);
  const run = async (u, s, v = []) => { try { return (await asCommit(u, () => q(s, v))).rowCount; } catch { return -1; } };
  const item = (u, k, st = 'start', name = '새 서류', who = u) => run(u, `insert into gm.site_doc_items (project_id, item, stage, name, created_by) values ($1,$2,$3,$4,$5)`, [pj, k, st, name, who]);
  check('036: 서류 추가는 편집 권한만', (await item(U.ed, 'start.x_seal')) === 1 && (await item(U.vw, 'start.c_1')) === -1 && (await item(U.fd, 'start.c_1')) === -1 && (await item(U.out, 'start.c_1')) === -1 && (await item(U.ed, 'start.c_1', 'start', '새 서류', U.vw)) === -1);
  check('036: 같은 서류 두 번 · 빈 이름 · 단계가 다른 열쇠는 안 됨', (await item(U.ed, 'start.x_seal')) === -1 && (await item(U.ed, 'start.c_2', 'start', '  ')) === -1 && (await item(U.ed, 'basic.c_2')) === -1);
  check('036: 이름만 고치고, 참여자는 보기만', (await run(U.ed, `update gm.site_doc_items set name='고친 이름' where project_id=$1`, [pj])) === 1 && (await run(U.ed, `update gm.site_doc_items set item='start.zz' where project_id=$1`, [pj])) === -1 && (await run(U.vw, `select 1 from gm.site_doc_items where project_id=$1`, [pj])) === 1 && (await run(U.out, `select 1 from gm.site_doc_items where project_id=$1`, [pj])) === 0 && (await run(U.vw, `delete from gm.site_doc_items where project_id=$1`, [pj])) === 0);
  const form = (u, d) => run(u, `insert into gm.site_doc_forms (project_id, item, data, updated_by) values ($1,'start.common',$2,$3) on conflict (project_id, item) do update set data=excluded.data, updated_by=excluded.updated_by`, [pj, JSON.stringify(d), u]);
  check('036: 양식 값은 편집 권한만 넣고 봄', (await form(U.ed, { people: { manager: { name: '김견본', birth: '900101-1' } }, corpNo: '000000-0000000' })) === 1 && (await form(U.ed, { name: '고침' })) === 1 && (await form(U.vw, {})) === -1 && (await form(U.out, {})) === -1
    && (await run(U.ed, `select 1 from gm.site_doc_forms where project_id=$1`, [pj])) === 1 && (await run(U.vw, `select 1 from gm.site_doc_forms where project_id=$1`, [pj])) === 0 && (await run(U.fd, `select 1 from gm.site_doc_forms where project_id=$1`, [pj])) === 0 && (await run(U.out, `select 1 from gm.site_doc_forms`)) === 0);
  check('036: 주민등록번호 뒷자리는 저장되지 않음', (await form(U.ed, { people: { manager: { birth: '900101-1234567' } } })) === -1 && (await form(U.ed, { people: { manager: { birth: '9001011234567' } } })) === -1);
  check('036: 새로 만든 서류(항목)도 편집 권한만 넣고 뺌', (await item(U.ed, 'zabcdefghi.doc', 'zabcdefghi', '동절기 양생계획서')) === 1 && (await item(U.ed, 'zabcdefghi.c_1', 'zabcdefghi', '양생일지')) === 1 && (await item(U.vw, 'zbbbbbbbbb.doc', 'zbbbbbbbbb')) === -1
    && (await run(U.vw, `delete from gm.site_doc_items where project_id=$1 and stage='zabcdefghi'`, [pj])) === 0 && (await run(U.ed, `delete from gm.site_doc_items where project_id=$1 and stage='zabcdefghi'`, [pj])) === 2);
  check('036: 서류 빼기', (await run(U.ed, `delete from gm.site_doc_items where project_id=$1`, [pj])) === 1);
  await q(`delete from gm.projects where id=$1`, [pj]); for (const k of Object.keys(U)) await q(`delete from auth.users where id=$1`, [U[k]]);
}

{ // --- 035 프로젝트 회사 직접 입력 ---
  const co = (await q(`select id from gm.companies order by sort limit 1`)).rows[0].id;
  const r = (await q(`insert into gm.projects (company_id, company_name, name) values ($1,'새로 적은 회사(주)','회사 이름 시험') returning id, company_name`, [co])).rows[0];
  check('035 프로젝트에 회사 이름을 직접 넣음', r.company_name === '새로 적은 회사(주)');
  check('035 빈 회사 이름은 안 됨', await q(`update gm.projects set company_name='  ' where id=$1`, [r.id]).then(() => false, () => true));
  await q(`delete from gm.projects where id=$1`, [r.id]);
}

{ // 034 프로젝트 기록
  const no = async (u, s, a) => { try { return await as(u, async () => (await q(s, a)).rowCount === 0); } catch { return true; } };
  const yes = async (u, s, a) => { try { return await as(u, async () => (await q(s, a)).rowCount > 0); } catch (e) { console.log(e.message); return false; } };
  const ids = { admin: '00000000-0000-0000-0034-000000000001', staff: '00000000-0000-0000-0034-000000000002', field: '00000000-0000-0000-0034-000000000003', other: '00000000-0000-0000-0034-000000000004' };   // 앞 시험이 바꿔 놓은 계정과 섞이지 않게 새로
  for (const [k, id] of Object.entries(ids)) { await q(`insert into auth.users values ($1, $2)`, [id, k + '34@gm.local']); await q(`insert into gm.profiles (id, username, name, role, company_id) values ($1,$2,$2,$3,$4)`, [id, k + '34', { admin: 'company_admin', other: 'staff' }[k] || k, co[k === 'other' ? 1 : 0].id]); }
  const pid = (await q(`insert into gm.projects (company_id, name) values ($1,'기록 시험') returning id`, [co[0].id])).rows[0].id;
  await q(`insert into gm.project_members (project_id, user_id, can_field) values ($1,$2,true),($1,$3,true)`, [pid, ids.staff, ids.field]);
  const add = `insert into gm.project_alerts (project_id, kind, text, created_by) values ($1,$2,'글',$3) returning id, created_by`;
  check('기록: 현장 담당자가 글 · 송장을 올림', await yes(ids.field, add, [pid, 'post', ids.field]) && await yes(ids.field, add, [pid, 'invoice', ids.field]));
  check('기록: 현장 담당자는 공지 · 결정을 못 올림', await no(ids.field, add, [pid, 'notice', ids.field]) && await no(ids.field, add, [pid, 'decision', ids.field]));
  check('기록: 다른 회사 사람은 못 올림', await no(ids.other, add, [pid, 'post', ids.other]));
  const mine = await asCommit(ids.field, async () => (await q(add, [pid, 'post', ids.staff])).rows[0]);
  check('기록: 남의 이름으로 올려도 본인 이름으로 남음', mine.created_by === ids.field);
  const other = await asCommit(ids.staff, async () => (await q(add, [pid, 'post', ids.staff])).rows[0]);
  const file = `insert into gm.alert_files (alert_id, storage_path, file_name) values ($1,$2,'a.dwg') returning id`;
  const path = (u, p = pid) => `${p}/posts/${u}/1_a.dwg`;
  check('기록 파일: 자기 글에 자기 폴더 파일만', await yes(ids.field, file, [mine.id, path(ids.field)]) && await no(ids.field, file, [mine.id, path(ids.staff)]) && await no(ids.field, file, [mine.id, `${pid}/docs/contract/x.pdf`]) && await no(ids.field, file, [mine.id, path(ids.field, ids.admin)]));
  check('기록 파일: 현장 담당자는 남의 글에 못 붙임', await no(ids.field, file, [other.id, path(ids.field)]));
  await asCommit(ids.field, () => q(file, [mine.id, path(ids.field)]));
  check('기록 파일: 다른 회사 사람에게 안 보임', await no(ids.other, `select 1 from gm.alert_files`) && await yes(ids.staff, `select 1 from gm.alert_files`));
  const react = `insert into gm.alert_reactions (alert_id, user_id, kind) values ($1,$2,$3) returning kind`;
  check('공감: 볼 수 있는 사람만, 본인 이름으로, 정한 세 가지만', await yes(ids.field, react, [other.id, ids.field, 'heart']) && await no(ids.field, react, [other.id, ids.staff, 'heart']) && await no(ids.other, react, [other.id, ids.other, 'heart']) && await no(ids.field, react, [other.id, ids.field, 'zzz']));
  await asCommit(ids.staff, () => q(react, [mine.id, ids.staff, 'check']));
  check('공감: 남의 공감은 못 지움', await no(ids.field, `delete from gm.alert_reactions where user_id = $1 returning 1`, [ids.staff]) && await yes(ids.staff, `delete from gm.alert_reactions where user_id = $1 returning 1`, [ids.staff]));
  check('기록: 현장 담당자는 자기 글만 지움', await no(ids.field, `delete from gm.project_alerts where id = $1 returning 1`, [other.id]) && await yes(ids.field, `delete from gm.project_alerts where id = $1 returning 1`, [mine.id]));
  check('기록: 현장 담당자는 글을 공지로 바꾸지 못함', await no(ids.field, `update gm.project_alerts set kind = 'notice' where id = $1 returning 1`, [mine.id]));
  await q(`insert into storage.objects (bucket_id, name) values ('project-files', $1), ('project-files', $2)`, [path(ids.field), path(ids.staff)]);
  const rm = `delete from storage.objects where name = $1 returning 1`;
  check('기록 파일: 저장소에서도 자기 파일만 지움', await yes(ids.field, rm, [path(ids.field)]) && await no(ids.field, rm, [path(ids.staff)]) && await no(ids.other, rm, [path(ids.field)]));
  const dc = `insert into gm.site_doc_comments (project_id, item, body, author_id) values ($1,'start.report',$2,$3) returning id`;
  check('서류 댓글: 볼 수 있는 사람만, 본인 이름으로만', await yes(ids.staff, dc, [pid, '확인', ids.staff]) && await no(ids.other, dc, [pid, '확인', ids.other]) && await no(ids.staff, dc, [pid, '확인', ids.admin]));
  await asCommit(ids.staff, () => q(dc, [pid, '먼저', ids.staff])); await asCommit(ids.admin, () => q(dc, [pid, '답', ids.admin]));
  check('서류 댓글: 먼저 댓글 단 사람에게 알림', (await q(`select 1 from gm.notifications where user_id = $1 and title like '%서류 댓글' and body like '%답'`, [ids.staff])).rowCount === 1);
  await q(`insert into gm.guests (user_id) values ($1) on conflict do nothing`, [ids.staff]);
  check('체험 계정: 기록 · 공감 · 서류 댓글도 저장 안 됨', await no(ids.staff, add, [pid, 'post', ids.staff]) && await no(ids.staff, react, [other.id, ids.staff, 'x']) && await no(ids.staff, dc, [pid, 'x', ids.staff]) && await no(ids.staff, file, [other.id, path(ids.staff)]));
  await q(`delete from gm.guests where user_id = $1`, [ids.staff]);
}

{ // --- 037: 니메스트 내역서 ---
  const co = (await q(`select id from gm.companies order by sort limit 1`)).rows[0].id, U = {};
  for (const [k, role] of [['ed', 'staff'], ['no', 'staff'], ['fd', 'field'], ['gs', 'staff']]) { U[k] = crypto.randomUUID(); await q(`insert into auth.users values ($1,$2)`, [U[k], k + '-037@gm.local']); await q(`insert into gm.profiles (id, username, name, role, company_id) values ($1,$2,$2,$3,$4)`, [U[k], k + '037', role, co]); }
  const pj = (await q(`insert into gm.projects (company_id, name) values ($1,'내역서 시험') returning id`, [co])).rows[0].id;
  for (const k of ['ed', 'no', 'fd', 'gs']) await q(`insert into gm.project_members (project_id, user_id, can_boq) values ($1,$2,$3)`, [pj, U[k], k !== 'no']);
  await q(`insert into gm.guests (user_id) values ($1)`, [U.gs]);
  const run = async (u, s, v = []) => { try { return (await asCommit(u, () => q(s, v))).rows; } catch (e) { return e.message; } }, bad = (r) => typeof r === 'string', none = (r) => Array.isArray(r) && !r.length;
  const add = `insert into gm.boq_books (project_id, data, docs, source) values ($1,'{"a":0}','{}','처음') returning version, updated_by`, up = `update gm.boq_books set data=$2 where project_id=$1 and version=$3 returning version`, see = `select 1 from gm.boq_books where project_id=$1`;
  check('037: 내역서 권한 없는 직원 · 현장 담당자 · 체험 계정은 못 만듦', bad(await run(U.no, add, [pj])) && bad(await run(U.fd, add, [pj])) && bad(await run(U.gs, add, [pj])));
  const a = await run(U.ed, add, [pj]); check('037: 권한 있는 직원은 만들고 이름이 남음', a[0]?.version === 1 && a[0]?.updated_by === U.ed);
  check('037: 버전이 맞을 때만 고쳐짐', (await run(U.ed, up, [pj, '{"a":1}', 1]))[0]?.version === 2 && none(await run(U.ed, up, [pj, '{"a":9}', 1])));
  check('037: 내역서 권한이 있어야 보임', (await run(U.ed, see, [pj])).length === 1 && (await run(U.gs, see, [pj])).length === 1 && none(await run(U.no, see, [pj])));
  check('037: 현장 담당자는 보기만, 체험 계정은 저장 안 됨', none(await run(U.fd, up, [pj, '{}', 2])) && bad(await run(U.gs, up, [pj, '{}', 2])));
  check('037: 버전 · 고친 사람은 화면에서 못 적음', bad(await run(U.ed, `update gm.boq_books set version=50 where project_id=$1`, [pj])) && bad(await run(U.ed, `delete from gm.boq_books where project_id=$1`, [pj])));
  const bk = `select data from gm.boq_book_backups where project_id=$1 order by created_at`;
  check('037: 저장만 하면 사본이 안 생김', none(await run(U.ed, bk, [pj])));
  for (let i = 0; i < 7; i++) await run(U.ed, `update gm.boq_books set data=$2, source=$3 where project_id=$1`, [pj, JSON.stringify({ n: i }), 's' + i]);
  const b = await run(U.ed, bk, [pj]); check('037: 통째로 바꾸면 바꾸기 전 것이 최근 5개까지 남음', b.length === 5 && b[4].data.n === 5 && b[0].data.n === 1);
  check('037: 사본은 권한 있는 사람만 보고 화면에서 못 고침', none(await run(U.no, bk, [pj])) && bad(await run(U.ed, `delete from gm.boq_book_backups where project_id=$1`, [pj])));
  const mp = `insert into gm.boq_import_maps (company_id, client, data) values ($1,'시험 발주처','{}') on conflict (company_id, client) do update set data='{"x":1}' returning 1`, co2 = (await q(`insert into gm.companies (code, name) values ('t037','다른 회사') returning id`)).rows[0].id;
  check('037: 열 맞춤은 자기 회사 직원만 기억', (await run(U.ed, mp, [co])).length === 1 && bad(await run(U.ed, mp, [co2])) && bad(await run(U.fd, mp, [co])) && bad(await run(U.gs, mp, [co])));
  await q(`delete from gm.projects where id=$1`, [pj]); check('037: 공사를 지우면 내역서도 같이 지워짐', (await q(see, [pj])).rowCount === 0 && (await q(bk, [pj])).rowCount === 0);
}

await c.end();
await db.stop();
