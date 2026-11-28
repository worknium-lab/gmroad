-- =====================================================================
-- 016_member_only_read.sql 되돌리기 (마이그레이션 폴더 밖에 둠: migrate.sh 가 자동으로 돌리지 않게)
--   docker exec -i supabase-db psql -v ON_ERROR_STOP=1 -U supabase_admin -d postgres -1 < supabase/rollback/016_member_only_read.down.sql
--   그다음: delete from gm_meta.migrations where name = '016_member_only_read.sql'; notify pgrst, 'reload schema';
--   정의는 001 · 003 · 007 · 012 에 있던 그대로
-- =====================================================================

drop policy pf_read on gm.profiles;
create policy pf_read on gm.profiles for select to authenticated using (true);

drop policy co_read on gm.companies;
create policy co_read on gm.companies for select to authenticated using (true);

drop policy lf_read on gm.library_files;
create policy lf_read on gm.library_files for select to authenticated using (true);

drop policy bcr_read on gm.boq_client_rules;
create policy bcr_read on gm.boq_client_rules for select to authenticated using (true);

create or replace view gm.v_directory as
  select p.id, p.name, p.username, p.company_id, c.name as company_name, p.dept, p.rank, p.position, p.email, p.role,
         case when p.phone_public then p.phone end as phone
  from gm.profiles p left join gm.companies c on c.id = p.company_id
  where p.active;
alter view gm.v_directory reset (security_invoker);
grant select on gm.v_directory to authenticated;

create or replace function gm.in_target(targets uuid[]) returns boolean
language sql stable security definer set search_path = gm, public as $$
  select coalesce(cardinality(targets), 0) = 0 or gm.is_sysadmin()
      or exists (select 1 from gm.profiles me where me.id = auth.uid() and me.company_id = any(targets))
$$;

drop policy ev_read on gm.events;
create policy ev_read on gm.events for select to authenticated
  using (post_id is null or gm.post_visible(post_id));

drop policy vn_read on gm.vendor_notices;
create policy vn_read on gm.vendor_notices for select to authenticated using (
  (starts_at is null or starts_at <= now())
  and (ends_at is null or ends_at > now())
  and (cardinality(target_roles) = 0 or (gm.me()).role = any (target_roles))
  and (cardinality(target_companies) = 0 or exists (
        select 1 from gm.companies c where c.id = (gm.me()).company_id and c.name = any (target_companies)))
);

drop policy "space_read" on storage.objects;
create policy "space_read" on storage.objects for select to authenticated using (bucket_id = 'space-files');

drop function gm.directory_phone(uuid);
drop function gm.is_member();
