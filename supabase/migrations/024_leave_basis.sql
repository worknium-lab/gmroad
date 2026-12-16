-- 024: 연차 기준(입사일 · 회계연도)을 회사마다 고르고, 전자결재 전에 쓴 연차를 관리자가 넣음
alter table gm.companies add column leave_basis text not null default 'hire' check (leave_basis in ('hire', 'fiscal'));
alter table gm.profiles
  add column leave_used_days numeric(4,1) check (leave_used_days between 0 and 99),   -- 전자결재 전에 쓴 연차
  add column leave_used_on date,                                                       -- 언제까지 쓴 것인지 (이 날이 든 연차 기간에서 뺌)
  add constraint leave_used_pair check ((leave_used_days is null) = (leave_used_on is null));

-- 회사 정보는 시스템 관리자만 고치지만, 연차 기준은 그 회사 관리자도 고를 수 있음
create or replace function gm.set_leave_basis(p_company uuid, p_basis text) returns void
language plpgsql security definer set search_path = gm, public as $$
begin
  if not coalesce(gm.is_sysadmin() or (gm.is_admin() and p_company = (gm.me()).company_id), false) then raise exception '관리자만 바꿀 수 있습니다'; end if;
  update gm.companies set leave_basis = p_basis where id = p_company;
end $$;
revoke execute on function gm.set_leave_basis(uuid, text) from public;
grant execute on function gm.set_leave_basis(uuid, text) to authenticated, service_role;

-- 이전 사용일수는 관리자만 (나머지는 023과 같음)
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
  new.hire_date := coalesce(old.hire_date, new.hire_date); new.active := old.active; new.username := old.username;
  new.leave_used_days := old.leave_used_days; new.leave_used_on := old.leave_used_on;
  return new;
end $$;
