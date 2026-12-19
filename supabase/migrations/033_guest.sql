-- 033 · 체험(게스트) 계정: 보기 · 고쳐 보기는 되고, 저장은 DB가 모두 막음
--   여러 사람이 같은 아이디로 동시에 쓰므로 비밀번호 · 이메일 · 2단계 인증도 바꿀 수 없음
--   계정 만들기 · 비밀번호 바꾸기는 api/guest.mjs 로만
create table gm.guests (
  user_id    uuid primary key references gm.profiles(id) on delete cascade,
  created_at timestamptz not null default now()
);
alter table gm.guests enable row level security;
revoke all on gm.guests from authenticated, anon;
grant all on gm.guests to service_role;

create or replace function gm.is_guest() returns boolean
language sql stable security definer set search_path = gm, public as $$
  select exists (select 1 from gm.guests where user_id = auth.uid())
$$;
revoke all on function gm.is_guest() from public;
grant execute on function gm.is_guest() to authenticated, service_role;

-- 1) 모든 표의 쓰기 (DB 함수를 거친 쓰기도 포함)
create or replace function gm.guest_guard() returns trigger
language plpgsql security definer set search_path = gm, public as $$
begin
  if gm.is_guest() then
    raise exception using errcode = 'P0403', message = '체험 계정이라 저장되지 않습니다. 화면은 자유롭게 눌러 보세요.';
  end if;
  return null;   -- 문장 단위 트리거라 돌려주는 값은 쓰이지 않음
end $$;

create or replace function gm.guest_guard_all() returns int
language plpgsql security definer set search_path = gm, public as $$
declare t record; n int := 0;
begin
  for t in
    select c.relname from pg_class c join pg_namespace s on s.oid = c.relnamespace
    where s.nspname = 'gm' and c.relkind in ('r', 'p')
      and not exists (select 1 from pg_trigger g where g.tgrelid = c.oid and g.tgname = 'guest_guard')
  loop
    execute format('create trigger guest_guard before insert or update or delete on gm.%I for each statement execute function gm.guest_guard()', t.relname);
    n := n + 1;
  end loop;
  return n;
end $$;
revoke all on function gm.guest_guard_all() from public;
select gm.guest_guard_all();

-- 앞으로 만드는 표에도 라이선스 잠금과 함께 자동으로 붙음
create or replace function gm.license_ddl_hook() returns event_trigger
language plpgsql as $$
begin
  if exists (select 1 from pg_event_trigger_ddl_commands() where schema_name = 'gm' and command_tag = 'CREATE TABLE') then
    perform gm.license_guard_all();
    perform gm.guest_guard_all();
  end if;
end $$;

-- 2) 파일 올리기 · 바꾸기 · 지우기
create policy "gm_guest_insert" on storage.objects as restrictive for insert to authenticated with check (not gm.is_guest());
create policy "gm_guest_update" on storage.objects as restrictive for update to authenticated using (not gm.is_guest()) with check (not gm.is_guest());
create policy "gm_guest_delete" on storage.objects as restrictive for delete to authenticated using (not gm.is_guest());

-- 3) 로그인 정보 (로그인 기록 칸은 그대로 바뀜)
create or replace function gm.guest_guard_auth() returns trigger
language plpgsql security definer set search_path = gm, public as $$
declare a jsonb := to_jsonb(old); b jsonb := to_jsonb(new); k text;
begin
  if exists (select 1 from gm.guests where user_id = old.id) then
    foreach k in array array['email', 'encrypted_password', 'phone', 'email_change', 'phone_change', 'recovery_token', 'reauthentication_token', 'raw_user_meta_data', 'banned_until', 'deleted_at'] loop
      if a -> k is distinct from b -> k then raise exception using errcode = 'P0403', message = '체험 계정의 로그인 정보는 바꿀 수 없습니다.'; end if;
    end loop;
  end if;
  return new;
end $$;
create trigger gm_guest_auth before update on auth.users for each row execute function gm.guest_guard_auth();

create or replace function gm.guest_guard_mfa() returns trigger
language plpgsql security definer set search_path = gm, public as $$
begin
  if exists (select 1 from gm.guests where user_id = new.user_id) then
    raise exception using errcode = 'P0403', message = '체험 계정에는 2단계 인증을 걸 수 없습니다.';
  end if;
  return new;
end $$;
do $$ begin
  if to_regclass('auth.mfa_factors') is not null then
    create trigger gm_guest_mfa before insert or update on auth.mfa_factors for each row execute function gm.guest_guard_mfa();
  end if;
end $$;
