-- 037 · 니메스트 내역서를 공사마다 저장
--   * boq_books: 공사 하나 = 내역서 한 벌(설계 · 도급 · 하도급 · 변경 · 기성 · 준공). data 는 화면이 계산에 쓰는 원본, docs 는 프로젝트 상자 버튼에 보이는 요약
--     version 이 맞을 때만 고쳐서 두 사람이 동시에 고쳐도 먼저 저장한 것이 사라지지 않음
--   * boq_book_backups: 설계서를 다시 가져오거나 니메스트 내역서로 통째로 바꾸기 전의 것 (공사마다 최근 5개)
--   * boq_import_maps: 발주처 엑셀 양식마다 기억한 열 맞춤
--   보기는 내역서 권한(can_boq), 고치기는 can_boq_edit. 체험 계정 · 라이선스 잠금은 이벤트 트리거로 저절로 붙음
create table gm.boq_books (
  project_id uuid primary key references gm.projects(id) on delete cascade,
  data       jsonb not null check (jsonb_typeof(data) = 'object' and length(data::text) < 30000000),
  docs       jsonb not null default '{}' check (jsonb_typeof(docs) = 'object' and length(docs::text) < 200000),
  version    int not null default 1,
  source     text not null default '' check (length(source) <= 200),
  updated_by uuid references gm.profiles(id) on delete set null default auth.uid(),
  updated_at timestamptz not null default now()
);
create table gm.boq_book_backups (
  id         uuid primary key default gen_random_uuid(),
  project_id uuid not null references gm.projects(id) on delete cascade,
  data       jsonb not null,
  docs       jsonb not null default '{}',
  source     text not null default '',
  saved_at   timestamptz not null,
  created_by uuid references gm.profiles(id) on delete set null default auth.uid(),
  created_at timestamptz not null default clock_timestamp()
);
create index on gm.boq_book_backups (project_id, created_at desc);
create table gm.boq_import_maps (
  company_id uuid not null references gm.companies(id) on delete cascade,
  client     text not null check (length(btrim(client)) between 1 and 200),
  data       jsonb not null check (jsonb_typeof(data) = 'object' and length(data::text) < 60000),
  updated_by uuid references gm.profiles(id) on delete set null default auth.uid(),
  updated_at timestamptz not null default now(),
  primary key (company_id, client)
);

-- 저장할 때마다 버전 · 시각 · 사람을 DB가 적음. source 가 바뀌면(통째로 바꾸면) 바꾸기 전 것을 남김
create function gm.boq_book_touch() returns trigger
language plpgsql security definer set search_path = gm, public as $$
begin
  if tg_op = 'UPDATE' then
    if new.project_id <> old.project_id then raise exception '공사를 바꿀 수 없습니다'; end if;
    if new.source is distinct from old.source then
      insert into gm.boq_book_backups (project_id, data, docs, source, saved_at) values (old.project_id, old.data, old.docs, old.source, old.updated_at);
      delete from gm.boq_book_backups b where b.project_id = old.project_id
        and b.id not in (select id from gm.boq_book_backups where project_id = old.project_id order by created_at desc limit 5);
    end if;
    new.version := old.version + 1;
  else
    new.version := 1;
  end if;
  new.updated_by := coalesce(auth.uid(), new.updated_by); new.updated_at := clock_timestamp();
  return new;
end $$;
revoke all on function gm.boq_book_touch() from public;
create trigger boq_book_touch before insert or update on gm.boq_books for each row execute function gm.boq_book_touch();

alter table gm.boq_books enable row level security;
alter table gm.boq_book_backups enable row level security;
alter table gm.boq_import_maps enable row level security;
create policy bbk_read on gm.boq_books for select to authenticated using (gm.can_boq(project_id));
create policy bbk_insert on gm.boq_books for insert to authenticated with check (gm.can_boq_edit(project_id));
create policy bbk_update on gm.boq_books for update to authenticated using (gm.can_boq_edit(project_id)) with check (gm.can_boq_edit(project_id));
create policy bbb_read on gm.boq_book_backups for select to authenticated using (gm.can_boq(project_id));
create policy bim_read on gm.boq_import_maps for select to authenticated
  using (exists (select 1 from gm.profiles me where me.id = auth.uid() and me.active and me.role in ('system_admin', 'company_admin', 'staff') and (me.role = 'system_admin' or me.company_id = boq_import_maps.company_id)));
create policy bim_write on gm.boq_import_maps for all to authenticated
  using (exists (select 1 from gm.profiles me where me.id = auth.uid() and me.active and me.role in ('system_admin', 'company_admin', 'staff') and (me.role = 'system_admin' or me.company_id = boq_import_maps.company_id)))
  with check (exists (select 1 from gm.profiles me where me.id = auth.uid() and me.active and me.role in ('system_admin', 'company_admin', 'staff') and (me.role = 'system_admin' or me.company_id = boq_import_maps.company_id)));

revoke all on gm.boq_books, gm.boq_book_backups, gm.boq_import_maps from authenticated, anon;
grant select, insert (project_id, data, docs, source), update (data, docs, source) on gm.boq_books to authenticated;
grant select on gm.boq_book_backups to authenticated;
grant select, insert, update, delete on gm.boq_import_maps to authenticated;
grant all on gm.boq_books, gm.boq_book_backups, gm.boq_import_maps to service_role;
