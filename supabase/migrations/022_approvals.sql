-- =====================================================================
-- 022 · 전자결재: 품의서 · 지출결의서 · 휴가신청서
--   * 결재 문서 · 결재 단계는 화면에서 직접 못 고침 (읽기만). 올리기 · 승인 · 반려 · 회수는 모두 아래 함수로
--   * 담당(기안자) → 결재자 1~4명 순서대로. 올릴 때 고르고, 자주 쓰는 결재선은 저장
--   * 전결: 관리자가 전결 권한을 준 사람이 자기 차례에 최종 승인 → 뒤 단계는 생략
--   * 대결: 부재 기간에 지정한 대리인이 대신 승인 · 반려 (자기가 올린 문서는 대결 못 함, 대결로 전결 못 함)
--   * 보는 사람: 기안자 · 결재자 · 대리인(그 차례 동안, 처리한 뒤) · 참조자. 관리자라도 관계없는 문서는 안 보임
--   * 이름 · 도장은 그때 것을 문서에 남김 (나중에 도장을 바꿔도 예전 문서는 그대로)
-- =====================================================================

-- ---------- 도장 (인사정보에서 본인이 올림) ----------
alter table gm.profiles add column stamp_path text;
create or replace function gm.protect_stamp() returns trigger
language plpgsql security definer set search_path = gm, public as $$
begin
  if new.stamp_path is distinct from (case when tg_op = 'UPDATE' then old.stamp_path end) then
    if auth.uid() is distinct from new.id or (new.stamp_path is not null and new.stamp_path not like 'stamp/' || new.id || '/%') then
      raise exception '도장은 본인만 등록할 수 있습니다';
    end if;
  end if;
  return new;
end $$;
create trigger trg_protect_stamp before insert or update on gm.profiles for each row execute function gm.protect_stamp();

-- ---------- 표 ----------
create table gm.approvals (
  id            uuid primary key default gen_random_uuid(),
  company_id    uuid not null references gm.companies(id),
  doc_type      text not null check (doc_type in ('품의서', '지출결의서', '휴가신청서')),
  doc_no        text,                                   -- 처음 올릴 때 매김 (품의-2026-001)
  title         text not null,
  body          jsonb not null default '{}',
  amount        bigint check (amount >= 0),
  project_id    uuid references gm.projects(id) on delete set null,
  files         jsonb not null default '[]',            -- [{path, name, size}]
  cc            uuid[] not null default '{}',           -- 참조
  status        text not null default 'draft' check (status in ('draft', 'pending', 'approved', 'rejected')),
  current_seq   int,
  drafter_id    uuid references gm.profiles(id),
  drafter_name  text not null,
  drafter_dept  text,
  drafter_rank  text,
  drafter_stamp text,
  prev_id       uuid references gm.approvals(id) on delete set null,   -- 반려된 문서를 고쳐 올린 것이면 그 문서
  submitted_at  timestamptz,
  completed_at  timestamptz,
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now(),
  unique (company_id, doc_no)
);
create index on gm.approvals (drafter_id, created_at desc);
create index on gm.approvals (status);

create table gm.approval_steps (
  id          uuid primary key default gen_random_uuid(),
  approval_id uuid not null references gm.approvals(id) on delete cascade,
  seq         int not null,
  label       text not null,                            -- 이사 · 대표이사 …
  user_id     uuid references gm.profiles(id),
  user_name   text not null,
  status      text not null default 'waiting' check (status in ('waiting', 'approved', 'rejected', 'skipped')),
  kind        text not null default 'normal' check (kind in ('normal', 'final', 'proxy')),   -- 보통 · 전결 · 대결
  acted_by    uuid references gm.profiles(id),
  acted_name  text,
  acted_at    timestamptz,
  comment     text,
  stamp_path  text,
  unique (approval_id, seq)
);
create index on gm.approval_steps (user_id, status);

create table gm.approval_lines (                    -- 저장한 결재선 (사람마다)
  id         uuid primary key default gen_random_uuid(),
  user_id    uuid not null default auth.uid() references gm.profiles(id) on delete cascade,
  name       text not null check (btrim(name) <> ''),
  steps      jsonb not null,                            -- [{user_id, label}]
  is_default boolean not null default false,
  created_at timestamptz not null default now(),
  unique (user_id, name)
);
create unique index on gm.approval_lines (user_id) where is_default;

create table gm.approval_substitutes (              -- 대결: 부재 기간의 대리인
  id            uuid primary key default gen_random_uuid(),
  user_id       uuid not null references gm.profiles(id) on delete cascade,
  substitute_id uuid not null references gm.profiles(id) on delete cascade,
  starts_on     date not null,
  ends_on       date not null,
  reason        text,
  created_at    timestamptz not null default now(),
  check (user_id <> substitute_id), check (ends_on >= starts_on)
);

create table gm.approval_finalizers (               -- 전결 권한 (관리자가 줌)
  user_id  uuid not null references gm.profiles(id) on delete cascade,
  doc_type text not null check (doc_type in ('품의서', '지출결의서', '휴가신청서')),
  primary key (user_id, doc_type)
);

-- ---------- 권한 함수 ----------
create or replace function gm.same_company(a uuid, b uuid) returns boolean
language sql stable security definer set search_path = gm, public as $$
  select exists (select 1 from gm.profiles x join gm.profiles y on y.company_id = x.company_id where x.id = a and y.id = b and x.active and y.active)
$$;
-- 그 사람의 결재 설정을 바꿀 수 있는 관리자인가
create or replace function gm.can_manage_user(u uuid) returns boolean
language sql stable security definer set search_path = gm, public as $$
  select gm.is_sysadmin() or (gm.is_admin() and gm.same_company(auth.uid(), u))
$$;
-- 오늘 who 의 대리인이 sub 인가
create or replace function gm.is_substitute(who uuid, sub uuid) returns boolean
language sql stable security definer set search_path = gm, public as $$
  select gm.same_company(who, sub) and exists (select 1 from gm.approval_substitutes s
    where s.user_id = who and s.substitute_id = sub and (now() at time zone 'Asia/Seoul')::date between s.starts_on and s.ends_on)
$$;
create or replace function gm.can_see_approval(a uuid) returns boolean
language sql stable security definer set search_path = gm, public as $$
  select gm.is_member() and exists (
    select 1 from gm.approvals d where d.id = a and (
      d.drafter_id = auth.uid()
      or (d.status <> 'draft' and (
        auth.uid() = any (d.cc)
        or exists (select 1 from gm.approval_steps s where s.approval_id = d.id and (
             auth.uid() in (s.user_id, s.acted_by)
             or (d.status = 'pending' and s.seq = d.current_seq and d.drafter_id is distinct from auth.uid() and gm.is_substitute(s.user_id, auth.uid()))))))))
$$;
-- 지금 내가 처리할 문서 (내 차례 + 대결)
create or replace function gm.approval_inbox() returns setof uuid
language sql stable security definer set search_path = gm, public as $$
  select d.id from gm.approvals d join gm.approval_steps s on s.approval_id = d.id and s.seq = d.current_seq
  where gm.is_member() and d.status = 'pending' and d.drafter_id is distinct from auth.uid()
    and (s.user_id = auth.uid() or gm.is_substitute(s.user_id, auth.uid()))
$$;

-- ---------- 읽기 · 설정 정책 ----------
alter table gm.approvals enable row level security;
alter table gm.approval_steps enable row level security;
alter table gm.approval_lines enable row level security;
alter table gm.approval_substitutes enable row level security;
alter table gm.approval_finalizers enable row level security;
create policy ap_read on gm.approvals for select to authenticated using (gm.can_see_approval(id));
create policy as_read on gm.approval_steps for select to authenticated using (gm.can_see_approval(approval_id));
create policy al_own  on gm.approval_lines for all to authenticated
  using (user_id = auth.uid() and gm.is_member()) with check (user_id = auth.uid() and gm.is_member());
create policy sb_read on gm.approval_substitutes for select to authenticated
  using (gm.is_member() and (auth.uid() in (user_id, substitute_id) or gm.can_manage_user(user_id)));
create policy sb_ins  on gm.approval_substitutes for insert to authenticated
  with check (gm.is_member() and (user_id = auth.uid() or gm.can_manage_user(user_id)) and gm.same_company(user_id, substitute_id));
create policy sb_del  on gm.approval_substitutes for delete to authenticated
  using (gm.is_member() and (user_id = auth.uid() or gm.can_manage_user(user_id)));
create policy fz_read on gm.approval_finalizers for select to authenticated using (user_id = auth.uid() or gm.can_manage_user(user_id));
create policy fz_ins  on gm.approval_finalizers for insert to authenticated with check (gm.can_manage_user(user_id));
create policy fz_del  on gm.approval_finalizers for delete to authenticated using (gm.can_manage_user(user_id));

revoke all on gm.approvals, gm.approval_steps, gm.approval_lines, gm.approval_substitutes, gm.approval_finalizers from authenticated;
grant select on gm.approvals, gm.approval_steps to authenticated;
grant select, insert, update, delete on gm.approval_lines to authenticated;
grant select, insert, delete on gm.approval_substitutes, gm.approval_finalizers to authenticated;
grant all on gm.approvals, gm.approval_steps, gm.approval_lines, gm.approval_substitutes, gm.approval_finalizers to service_role;

-- ---------- 알림 ----------
create or replace function gm.approval_notify(a uuid, users uuid[], head text) returns void
language sql security definer set search_path = gm, public as $$
  insert into gm.notifications (user_id, title, body, link)
  select p.id, '[전자결재] ' || head, d.doc_type || ' · ' || d.title || ' (' || d.drafter_name || ')', '/space/approval/' || d.id
  from gm.approvals d join gm.profiles p on p.id = any (users) and p.active
  where d.id = a and p.id is distinct from auth.uid()
$$;
-- 지금 차례인 사람 + 그 대리인
create or replace function gm.approval_call(a uuid) returns void
language sql security definer set search_path = gm, public as $$
  select gm.approval_notify(a, array(
    select s.user_id from gm.approvals d join gm.approval_steps s on s.approval_id = d.id and s.seq = d.current_seq where d.id = a
    union
    select b.substitute_id from gm.approvals d join gm.approval_steps s on s.approval_id = d.id and s.seq = d.current_seq
      join gm.approval_substitutes b on b.user_id = s.user_id
      where d.id = a and gm.is_substitute(s.user_id, b.substitute_id) and b.substitute_id is distinct from d.drafter_id), '결재할 문서가 왔습니다')
$$;
revoke execute on function gm.approval_notify(uuid, uuid[], text), gm.approval_call(uuid) from public;

-- ---------- 저장 · 올리기 ----------
create or replace function gm.approval_save(p_id uuid, p_type text, p_title text, p_body jsonb, p_amount bigint, p_project uuid,
  p_cc uuid[], p_files jsonb, p_steps jsonb, p_submit boolean, p_prev uuid default null) returns uuid
language plpgsql security definer set search_path = gm, public as $$
declare me gm.profiles; d gm.approvals; s jsonb; n int := 0; u gm.profiles; amt bigint := p_amount; y text; pre text; aid uuid;
begin
  select * into me from gm.profiles where id = auth.uid() and active;
  if me.id is null then raise exception '로그인이 필요합니다'; end if;
  if me.company_id is null then raise exception '소속 회사가 없는 계정은 결재를 올릴 수 없습니다'; end if;
  if btrim(coalesce(p_title, '')) = '' then raise exception '제목을 넣어 주세요'; end if;
  if p_project is not null and not gm.can_view(p_project) then raise exception '볼 수 없는 프로젝트입니다'; end if;
  -- 남의 파일 경로를 적어 넣어 열어 보는 것을 막음: 본인이 올린 결재 첨부만
  if exists (select 1 from jsonb_array_elements(coalesce(p_files, '[]')) f where coalesce(f->>'path', '') not like 'approval/' || me.id || '/%') then raise exception '첨부 파일이 올바르지 않습니다'; end if;
  if exists (select 1 from unnest(coalesce(p_cc, '{}')) c where not gm.same_company(me.id, c)) then raise exception '참조할 수 없는 사람입니다'; end if;
  if p_prev is not null and not exists (select 1 from gm.approvals where id = p_prev and drafter_id = me.id and status = 'rejected') then raise exception '반려된 내 문서만 다시 올릴 수 있습니다'; end if;
  if p_type = '지출결의서' then select coalesce(sum((i->>'amount')::bigint), 0) into amt from jsonb_array_elements(coalesce(p_body->'items', '[]')) i; end if;
  if p_type = '휴가신청서' then amt := null; end if;

  if p_id is not null then
    select * into d from gm.approvals where id = p_id for update;
    if d.id is null or d.drafter_id is distinct from me.id then raise exception '내가 쓴 문서가 아닙니다'; end if;
    if d.status <> 'draft' then raise exception '이미 올린 문서는 고칠 수 없습니다'; end if;
    update gm.approvals set doc_type = case when doc_no is null then p_type else doc_type end, title = btrim(p_title), body = coalesce(p_body, '{}'), amount = amt,
      project_id = p_project, cc = coalesce(p_cc, '{}'), files = coalesce(p_files, '[]'), updated_at = now() where id = p_id;
    delete from gm.approval_steps where approval_id = p_id;
    aid := p_id;
  else
    insert into gm.approvals (company_id, doc_type, title, body, amount, project_id, cc, files, drafter_id, drafter_name, prev_id)
    values (me.company_id, p_type, btrim(p_title), coalesce(p_body, '{}'), amt, p_project, coalesce(p_cc, '{}'), coalesce(p_files, '[]'), me.id, me.name, p_prev) returning id into aid;
  end if;

  for s in select * from jsonb_array_elements(coalesce(p_steps, '[]')) loop
    n := n + 1;
    select * into u from gm.profiles where id = (s->>'user_id')::uuid;
    if u.id is null or not gm.same_company(me.id, u.id) then raise exception '결재자로 고를 수 없는 사람입니다'; end if;
    if u.id = me.id then raise exception '본인은 결재자로 넣을 수 없습니다'; end if;
    if exists (select 1 from gm.approval_steps where approval_id = aid and user_id = u.id) then raise exception '같은 결재자가 두 번 들어 있습니다'; end if;
    insert into gm.approval_steps (approval_id, seq, label, user_id, user_name) values (aid, n, coalesce(nullif(btrim(s->>'label'), ''), '결재'), u.id, coalesce(nullif(u.name, ''), u.username));
  end loop;
  if n > 4 then raise exception '결재자는 4명까지입니다'; end if;
  if not coalesce(p_submit, false) then return aid; end if;

  -- 올리기
  if n = 0 then raise exception '결재자를 골라 주세요'; end if;
  select * into d from gm.approvals where id = aid;
  if d.doc_type = '지출결의서' and coalesce(d.amount, 0) <= 0 then raise exception '지출 금액을 넣어 주세요'; end if;
  if d.doc_type = '휴가신청서' and not coalesce((d.body->>'from')::date <= (d.body->>'to')::date, false) then raise exception '휴가 기간을 확인해 주세요'; end if;
  if d.doc_no is null then
    y := to_char(now() at time zone 'Asia/Seoul', 'YYYY');
    pre := case d.doc_type when '품의서' then '품의' when '지출결의서' then '지출' else '휴가' end || '-' || y || '-';
    perform pg_advisory_xact_lock(hashtext('gm.approval_no' || d.company_id || pre));
    select pre || lpad((coalesce(max(substr(doc_no, length(pre) + 1)::int), 0) + 1)::text, greatest(3, length((coalesce(max(substr(doc_no, length(pre) + 1)::int), 0) + 1)::text)), '0')
      into d.doc_no from gm.approvals where company_id = d.company_id and doc_no like pre || '%';
  end if;
  update gm.approvals set doc_no = d.doc_no, status = 'pending', current_seq = 1, submitted_at = now(), drafter_name = coalesce(nullif(me.name, ''), me.username), drafter_dept = me.dept,
    drafter_rank = coalesce(me.position, me.rank), drafter_stamp = me.stamp_path where id = aid;
  perform gm.approval_call(aid);
  perform gm.approval_notify(aid, p_cc, '참조 문서가 올라왔습니다');
  return aid;
end $$;

-- ---------- 승인 · 전결 · 반려 ----------
create or replace function gm.approval_act(p_id uuid, p_action text, p_comment text default null) returns void
language plpgsql security definer set search_path = gm, public as $$
declare me gm.profiles; d gm.approvals; s gm.approval_steps; proxy boolean; last_seq int;
begin
  select * into me from gm.profiles where id = auth.uid() and active;
  if me.id is null then raise exception '로그인이 필요합니다'; end if;
  if p_action is null or p_action not in ('approve', 'final', 'reject') then raise exception '알 수 없는 처리입니다'; end if;
  select * into d from gm.approvals where id = p_id for update;
  if d.id is null or d.status <> 'pending' then raise exception '지금 결재할 수 있는 문서가 아닙니다'; end if;
  select * into s from gm.approval_steps where approval_id = p_id and seq = d.current_seq;
  proxy := s.user_id is distinct from me.id;
  if d.drafter_id = me.id then raise exception '내가 올린 문서는 결재할 수 없습니다'; end if;
  if proxy and not gm.is_substitute(s.user_id, me.id) then raise exception '내 결재 차례가 아닙니다'; end if;
  if p_action = 'reject' and btrim(coalesce(p_comment, '')) = '' then raise exception '반려 사유를 넣어 주세요'; end if;
  select max(seq) into last_seq from gm.approval_steps where approval_id = p_id;
  if p_action = 'final' then
    if proxy or not exists (select 1 from gm.approval_finalizers where user_id = me.id and doc_type = d.doc_type) then raise exception '이 문서의 전결 권한이 없습니다'; end if;
    if s.seq = last_seq then raise exception '마지막 결재자는 승인을 누르세요'; end if;
  end if;

  update gm.approval_steps set status = case when p_action = 'reject' then 'rejected' else 'approved' end,
    kind = case when proxy then 'proxy' when p_action = 'final' then 'final' else 'normal' end,
    acted_by = me.id, acted_name = coalesce(nullif(me.name, ''), me.username), acted_at = now(), comment = nullif(btrim(coalesce(p_comment, '')), ''),
    stamp_path = case when p_action <> 'reject' then me.stamp_path end where id = s.id;

  if p_action = 'reject' then
    update gm.approvals set status = 'rejected', current_seq = null, completed_at = now() where id = p_id;
    perform gm.approval_notify(p_id, array[d.drafter_id], '반려되었습니다');
  elsif p_action = 'final' or s.seq = last_seq then
    update gm.approval_steps set status = 'skipped' where approval_id = p_id and status = 'waiting';
    update gm.approvals set status = 'approved', current_seq = null, completed_at = now() where id = p_id;
    perform gm.approval_notify(p_id, d.drafter_id || d.cc, '승인이 끝났습니다');
    perform gm.approval_notify(p_id, array(select user_id from gm.approval_steps where approval_id = p_id and status = 'skipped'), '전결로 처리되었습니다');
  else
    update gm.approvals set current_seq = s.seq + 1 where id = p_id;
    perform gm.approval_call(p_id);
  end if;
end $$;

-- 회수: 아무도 처리하기 전에만 → 작성 중으로
create or replace function gm.approval_withdraw(p_id uuid) returns void
language plpgsql security definer set search_path = gm, public as $$
declare d gm.approvals;
begin
  select * into d from gm.approvals where id = p_id for update;
  if d.id is null or d.drafter_id is distinct from auth.uid() or not gm.is_member() then raise exception '내가 올린 문서가 아닙니다'; end if;
  if d.status <> 'pending' or exists (select 1 from gm.approval_steps where approval_id = p_id and status <> 'waiting') then raise exception '이미 결재가 시작되어 회수할 수 없습니다'; end if;
  update gm.approvals set status = 'draft', current_seq = null, submitted_at = null where id = p_id;
end $$;

-- 지우기: 올린 적 없는(문서번호 없는) 작성 중 문서만
create or replace function gm.approval_delete(p_id uuid) returns void
language plpgsql security definer set search_path = gm, public as $$
begin
  delete from gm.approvals where id = p_id and drafter_id = auth.uid() and status = 'draft' and doc_no is null and gm.is_member();
  if not found then raise exception '작성 중인 내 문서만 지울 수 있습니다 (한 번 올린 문서는 남습니다)'; end if;
end $$;
revoke execute on function gm.approval_save(uuid, text, text, jsonb, bigint, uuid, uuid[], jsonb, jsonb, boolean, uuid), gm.approval_act(uuid, text, text), gm.approval_withdraw(uuid), gm.approval_delete(uuid), gm.approval_inbox() from public;
grant execute on function gm.same_company(uuid, uuid), gm.can_manage_user(uuid), gm.is_substitute(uuid, uuid), gm.can_see_approval(uuid), gm.approval_inbox(),
  gm.approval_save(uuid, text, text, jsonb, bigint, uuid, uuid[], jsonb, jsonb, boolean, uuid), gm.approval_act(uuid, text, text), gm.approval_withdraw(uuid), gm.approval_delete(uuid) to authenticated, service_role;

-- ---------- 파일: project-files 버킷의 approval/{올린 사람}/… · stamp/{본인}/… ----------
--   (공용공간 버킷은 사용자 모두가 읽으므로 쓰지 않음)
create or replace function gm.can_approval_file(path text) returns boolean
language sql stable security definer set search_path = gm, public as $$
  select gm.is_member() and split_part(path, '/', 1) in ('approval', 'stamp') and (
    split_part(path, '/', 2) = auth.uid()::text
    or exists (select 1 from gm.approvals d where (d.drafter_stamp = path or d.files @> jsonb_build_array(jsonb_build_object('path', path))) and gm.can_see_approval(d.id))
    or exists (select 1 from gm.approval_steps s where s.stamp_path = path and gm.can_see_approval(s.approval_id)))
$$;
grant execute on function gm.can_approval_file(text) to authenticated, service_role;
create policy "gm_approval_read" on storage.objects for select to authenticated
  using (bucket_id = 'project-files' and gm.can_approval_file(name));
create policy "gm_approval_insert" on storage.objects for insert to authenticated
  with check (bucket_id = 'project-files' and (storage.foldername(name))[1] in ('approval', 'stamp') and (storage.foldername(name))[2] = auth.uid()::text and gm.is_member());
