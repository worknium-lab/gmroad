-- =====================================================================
-- 025 · 클라우드: 프로젝트 기타 자료 · 회계/세무자료(매입 · 매출)
--   * 자료실 · 완료된 결재문서 · 프로젝트 서류는 원래 표를 그대로 폴더로 보여 줌 (복사하지 않음)
--   * 회계/세무자료는 같은 회사의 관리팀(부서)과 대표이사(직책 · 직급)만. 관리자 계정이라도 해당하지 않으면 안 보임
--     (부서 · 직급 · 직책은 관리자만 고칠 수 있음 — protect_profile)
-- =====================================================================
create or replace function gm.can_finance(c uuid) returns boolean
language sql stable security definer set search_path = gm, public as $$
  select exists (select 1 from gm.profiles p where p.id = auth.uid() and p.active and p.company_id = c
    and (replace(coalesce(p.dept, ''), ' ', '') = '관리팀' or '대표이사' in (replace(coalesce(p.position, ''), ' ', ''), replace(coalesce(p.rank, ''), ' ', ''))))
$$;

create table gm.cloud_files (
  id          uuid primary key default gen_random_uuid(),
  area        text not null check (area in ('project', 'finance')),
  project_id  uuid references gm.projects(id) on delete cascade,
  company_id  uuid references gm.companies(id),
  folder      text not null,
  path        text not null unique,
  file_name   text not null,
  size_bytes  bigint,
  mime        text,
  uploaded_by uuid default auth.uid() references gm.profiles(id),
  created_at  timestamptz not null default now(),
  check ((area = 'project' and project_id is not null and company_id is null and folder = '기타 자료')
      or (area = 'finance' and project_id is null and company_id is not null and folder in ('매입', '매출')))
);
create index on gm.cloud_files (project_id);
create index on gm.cloud_files (company_id, folder);
alter table gm.cloud_files enable row level security;
create policy cf_read on gm.cloud_files for select to authenticated
  using (case area when 'project' then gm.can_view(project_id) else gm.can_finance(company_id) end);
-- 경로도 확인: 남의 파일 경로를 적어 넣어 열어 보는 것을 막음
create policy cf_insert on gm.cloud_files for insert to authenticated
  with check (uploaded_by = auth.uid() and case area
    when 'project' then gm.can_field(project_id) and path like project_id || '/cloud/%'
    else gm.can_finance(company_id) and path like 'finance/' || auth.uid() || '/%' end);
create policy cf_delete on gm.cloud_files for delete to authenticated
  using (case area when 'project' then gm.can_edit(project_id) else gm.can_finance(company_id) end);
revoke all on gm.cloud_files from authenticated;
grant select, insert, delete on gm.cloud_files to authenticated;
grant all on gm.cloud_files to service_role;

-- ---------- 파일: project-files 버킷의 finance/{올린 사람}/… ----------
create or replace function gm.can_finance_file(p text) returns boolean
language sql stable security definer set search_path = gm, public as $$
  select exists (select 1 from gm.cloud_files f where f.path = p and f.area = 'finance' and gm.can_finance(f.company_id))
    or (p like 'finance/' || auth.uid() || '/%' and gm.can_finance((gm.me()).company_id))
$$;
revoke execute on function gm.can_finance(uuid), gm.can_finance_file(text) from public;
grant execute on function gm.can_finance(uuid), gm.can_finance_file(text) to authenticated, service_role;
create policy "gm_finance_read" on storage.objects for select to authenticated
  using (bucket_id = 'project-files' and (storage.foldername(name))[1] = 'finance' and gm.can_finance_file(name));
create policy "gm_finance_insert" on storage.objects for insert to authenticated
  with check (bucket_id = 'project-files' and (storage.foldername(name))[1] = 'finance' and (storage.foldername(name))[2] = auth.uid()::text and gm.can_finance((gm.me()).company_id));
create policy "gm_finance_delete" on storage.objects for delete to authenticated
  using (bucket_id = 'project-files' and (storage.foldername(name))[1] = 'finance' and gm.can_finance_file(name));

-- 프로젝트 파일 정책은 프로젝트 폴더에만: 전에는 시스템 관리자가 approval/ · stamp/ 처럼
--   프로젝트가 아닌 폴더까지 읽고 고칠 수 있었음 (can_view(null) 이 시스템 관리자에게 참)
alter policy "gm_files_read" on storage.objects
  using (bucket_id = 'project-files' and gm.try_uuid((storage.foldername(name))[1]) is not null and gm.can_view(gm.try_uuid((storage.foldername(name))[1])));
alter policy "gm_files_insert" on storage.objects
  with check (bucket_id = 'project-files' and gm.try_uuid((storage.foldername(name))[1]) is not null and gm.can_field(gm.try_uuid((storage.foldername(name))[1])));
alter policy "gm_files_update" on storage.objects
  using (bucket_id = 'project-files' and gm.try_uuid((storage.foldername(name))[1]) is not null and gm.can_edit(gm.try_uuid((storage.foldername(name))[1])));
alter policy "gm_files_delete" on storage.objects
  using (bucket_id = 'project-files' and gm.try_uuid((storage.foldername(name))[1]) is not null and gm.can_edit(gm.try_uuid((storage.foldername(name))[1])));
