-- 019: 회사 관리자(고객사)의 계정 관리 범위를 자기 회사로 좁힘
--   이전: is_admin() 이면 모든 프로필을 고칠 수 있어, 회사 관리자가 스스로 시스템 관리자가 되거나
--         시스템 관리자 · 타사 계정을 고칠 수 있었음
--   이후: 시스템 관리자만 전체. 회사 관리자는 자기 회사의 시스템 관리자가 아닌 계정만
drop policy pf_admin on gm.profiles;
create policy pf_admin on gm.profiles for all to authenticated
  using (gm.is_sysadmin() or (gm.is_admin() and role <> 'system_admin' and company_id = (gm.me()).company_id))
  with check (gm.is_sysadmin() or (gm.is_admin() and role <> 'system_admin' and company_id = (gm.me()).company_id));

-- 본인 수정(pf_self)으로 역할을 올리는 길도 막음
create or replace function gm.protect_profile() returns trigger
language plpgsql security definer set search_path = gm, public as $$
begin
  if gm.is_sysadmin() then return new; end if;
  if gm.is_admin() then
    if old.id = auth.uid() then   -- 회사 관리자 본인: 인사정보는 고치되 역할 · 회사 · 사용 여부는 그대로
      new.role := old.role; new.company_id := old.company_id; new.active := old.active; new.username := old.username;
    end if;
    return new;
  end if;
  new.role := old.role; new.company_id := old.company_id; new.emp_no := old.emp_no;
  new.rank := old.rank; new.position := old.position; new.dept := old.dept;
  new.hire_date := old.hire_date; new.active := old.active; new.username := old.username;
  return new;
end $$;
