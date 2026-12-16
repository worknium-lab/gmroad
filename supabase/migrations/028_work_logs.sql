-- 028 · 업무일지: 한 사람이 하루에 한 장. 지금은 기본 양식(오늘 한 일 · 내일 할 일 · 특이사항)
--   내용을 body(jsonb)에 두어 나중에 회사 양식으로 바꿀 때 표를 고치지 않아도 됨
--   보는 사람: 작성 중 = 본인만 / 제출 = 본인 + 같은 회사의 관리자 · 대표이사 (상담 뒤 바뀔 수 있음)
create table gm.work_logs (
  id           uuid primary key default gen_random_uuid(),
  author_id    uuid not null default auth.uid() references gm.profiles(id) on delete cascade,
  company_id   uuid references gm.companies(id),
  log_date     date not null,
  body         jsonb not null default '{}',                   -- { work, plan, note }
  submitted_at timestamptz,                                   -- 비어 있으면 작성 중
  created_at   timestamptz not null default now(),
  updated_at   timestamptz not null default now(),
  unique (author_id, log_date)
);
create index on gm.work_logs (company_id, log_date desc);
create trigger work_logs_touch before update on gm.work_logs for each row execute function gm.touch_updated();

create or replace function gm.can_read_logs(c uuid) returns boolean
language sql stable security definer set search_path = gm, public as $$
  select exists (select 1 from gm.profiles p where p.id = auth.uid() and p.active and p.company_id = c
    and (p.role in ('system_admin', 'company_admin') or '대표이사' in (replace(coalesce(p.position, ''), ' ', ''), replace(coalesce(p.rank, ''), ' ', ''))))
$$;
revoke execute on function gm.can_read_logs(uuid) from public;
grant execute on function gm.can_read_logs(uuid) to authenticated, service_role;

alter table gm.work_logs enable row level security;
create policy wl_read on gm.work_logs for select to authenticated
  using (gm.is_member() and (author_id = auth.uid() or (submitted_at is not null and gm.can_read_logs(company_id))));
create policy wl_insert on gm.work_logs for insert to authenticated
  with check (gm.is_member() and author_id = auth.uid() and company_id is not distinct from (gm.me()).company_id);
create policy wl_update on gm.work_logs for update to authenticated
  using (gm.is_member() and author_id = auth.uid())
  with check (author_id = auth.uid() and company_id is not distinct from (gm.me()).company_id);
create policy wl_delete on gm.work_logs for delete to authenticated using (gm.is_member() and author_id = auth.uid());
revoke all on gm.work_logs from authenticated, anon;
grant select, insert, update, delete on gm.work_logs to authenticated;
grant all on gm.work_logs to service_role;
