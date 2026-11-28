-- =====================================================================
-- 읽기 권한 좁히기: gm 앱 사용자만
--   같은 수파베이스에 다른 앱(그룹웨어 등) 계정도 있어서, 'authenticated 누구나' 로 열어 둔 곳을
--   "gm.profiles 에 활성 행이 있는 사람" (= 이 앱 사용자) 으로 좁힘.
--   기준은 다른 gm 표와 같음 (gm.me · is_admin · can_view 모두 profiles where id = auth.uid() and active)
--   3개 회사 사이 · 역할 사이에 보이는 범위는 그대로 (사내 연락처 · 자료실은 원래 3개 회사 공통)
--   되돌리기: supabase/rollback/016_member_only_read.down.sql
-- =====================================================================

-- 이 앱 사용자인가 (활성 프로필이 있는가)
create or replace function gm.is_member() returns boolean
language sql stable security definer set search_path = gm, public as $$
  select exists (select 1 from gm.profiles where id = auth.uid() and active)
$$;
grant execute on function gm.is_member() to authenticated, service_role;

-- ---------- 4개 표 ----------
-- 프로필: 이 앱 사용자는 모두 (사내 연락처), 본인 행은 비활성이어도
drop policy pf_read on gm.profiles;
create policy pf_read on gm.profiles for select to authenticated using (id = auth.uid() or gm.is_member());

drop policy co_read on gm.companies;
create policy co_read on gm.companies for select to authenticated using (gm.is_member());

drop policy lf_read on gm.library_files;
create policy lf_read on gm.library_files for select to authenticated using (gm.is_member());

drop policy bcr_read on gm.boq_client_rules;
create policy bcr_read on gm.boq_client_rules for select to authenticated using (gm.is_member());

-- ---------- 사내 연락처 보기: 부르는 사람 권한으로 (RLS 적용) ----------
-- 휴대폰 칸은 authenticated 에 열려 있지 않아서(007 칸 권한) 보기 안에서 직접 못 읽음
-- → 공개한 번호만 돌려주는 함수로
create or replace function gm.directory_phone(uid uuid) returns text
language sql stable security definer set search_path = gm, public as $$
  select p.phone from gm.profiles p where p.id = uid and p.phone_public and p.active and gm.is_member()
$$;
grant execute on function gm.directory_phone(uuid) to authenticated, service_role;

create or replace view gm.v_directory with (security_invoker = true) as
  select p.id, p.name, p.username, p.company_id, c.name as company_name, p.dept, p.rank, p.position, p.email, p.role,
         gm.directory_phone(p.id) as phone
  from gm.profiles p left join gm.companies c on c.id = p.company_id
  where p.active;
grant select on gm.v_directory to authenticated;

-- ---------- 같은 문제가 있던 곳 ----------
-- 게시판: 대상 회사가 비어 있는 글(전체 공지)은 누구나 → 이 앱 사용자만
--   in_target 은 posts 읽기 · post_visible(댓글 · 확인 · 공지 일정)에서 씀
create or replace function gm.in_target(targets uuid[]) returns boolean
language sql stable security definer set search_path = gm, public as $$
  select gm.is_member() and (
    coalesce(cardinality(targets), 0) = 0 or gm.is_sysadmin()
    or exists (select 1 from gm.profiles me where me.id = auth.uid() and me.company_id = any(targets)))
$$;

-- 회사 일정: 공지에서 오지 않은 일정은 누구나 → 이 앱 사용자만
drop policy ev_read on gm.events;
create policy ev_read on gm.events for select to authenticated
  using (gm.is_member() and (post_id is null or gm.post_visible(post_id)));

-- 워크니움 공지: 대상이 비어 있는 공지는 누구나 → 이 앱 사용자만
drop policy vn_read on gm.vendor_notices;
create policy vn_read on gm.vendor_notices for select to authenticated using (
  gm.is_member()
  and (starts_at is null or starts_at <= now())
  and (ends_at is null or ends_at > now())
  and (cardinality(target_roles) = 0 or (gm.me()).role = any (target_roles))
  and (cardinality(target_companies) = 0 or exists (
        select 1 from gm.companies c where c.id = (gm.me()).company_id and c.name = any (target_companies)))
);

-- 공용공간 파일 (게시판 첨부 · 자료실 · 제품 사진): 버킷만 맞으면 누구나 → 이 앱 사용자만
--   외부 공유 링크 내려받기는 관리 API(service role)라 영향 없음
drop policy "space_read" on storage.objects;
create policy "space_read" on storage.objects for select to authenticated
  using (bucket_id = 'space-files' and gm.is_member());
