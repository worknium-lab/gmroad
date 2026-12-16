-- 023: 입사일은 비어 있을 때 본인이 한 번 넣을 수 있음 (인사정보 › 내 연차 정보). 넣은 뒤에는 관리자만 고침
--   입사일은 연차 계산과 재직증명서에 쓰이므로 본인이 마음대로 바꾸지 못하게 함. 나머지는 019와 같음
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
  return new;
end $$;
