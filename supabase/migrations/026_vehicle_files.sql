-- 026 · 법인차량 서류 보관: 차량등록증 · 보험증권 · 정비내역서 (글자 인식으로 입력칸을 채우고 원본은 여기에)
--   서류에는 개인정보가 있을 수 있어 보기도 등록할 수 있는 사람(시스템 관리자 · 자기 회사 관리자 · 본사 직원)만
create table gm.vehicle_files (
  id          uuid primary key default gen_random_uuid(),
  vehicle_id  uuid not null references gm.vehicles(id) on delete cascade,
  kind        text not null check (kind in ('registration', 'insurance', 'service')),
  path        text not null unique,
  file_name   text not null,
  size_bytes  bigint,
  uploaded_by uuid references gm.profiles(id) default auth.uid(),
  created_at  timestamptz not null default now()
);
create index on gm.vehicle_files (vehicle_id);
alter table gm.vehicle_services
  add column shop text,                                                             -- 정비업체
  add column amount bigint check (amount >= 0),                                     -- 금액
  add column file_id uuid references gm.vehicle_files(id) on delete set null;   -- 정비내역서

create or replace function gm.vehicle_company(v uuid) returns uuid
language sql stable security definer set search_path = gm, public as $$ select company_id from gm.vehicles where id = v $$;
revoke execute on function gm.vehicle_company(uuid) from public;
grant execute on function gm.vehicle_company(uuid) to authenticated, service_role;

alter table gm.vehicle_files enable row level security;
create policy vf_read on gm.vehicle_files for select to authenticated using (gm.can_product(gm.vehicle_company(vehicle_id)));
create policy vf_insert on gm.vehicle_files for insert to authenticated
  with check (gm.can_product(gm.vehicle_company(vehicle_id)) and path like 'vehicle/' || gm.vehicle_company(vehicle_id) || '/%');
create policy vf_delete on gm.vehicle_files for delete to authenticated using (gm.can_product(gm.vehicle_company(vehicle_id)));
revoke all on gm.vehicle_files from authenticated;
grant select, insert, delete on gm.vehicle_files to authenticated;
grant all on gm.vehicle_files to service_role;

-- 파일: project-files 버킷의 vehicle/{회사}/…
create policy "gm_vehicle_read" on storage.objects for select to authenticated
  using (bucket_id = 'project-files' and (storage.foldername(name))[1] = 'vehicle' and gm.can_product(gm.try_uuid((storage.foldername(name))[2])));
create policy "gm_vehicle_insert" on storage.objects for insert to authenticated
  with check (bucket_id = 'project-files' and (storage.foldername(name))[1] = 'vehicle' and gm.can_product(gm.try_uuid((storage.foldername(name))[2])));
create policy "gm_vehicle_delete" on storage.objects for delete to authenticated
  using (bucket_id = 'project-files' and (storage.foldername(name))[1] = 'vehicle' and gm.can_product(gm.try_uuid((storage.foldername(name))[2])));
