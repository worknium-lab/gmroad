-- 021 · 거래처 연락처 · 법인차량 (회사 공용공간)
--   보기: 같은 회사 사용자 모두 (시스템 관리자는 전체)
--   등록 · 수정 · 지우기: 시스템 관리자, 자기 회사의 회사 관리자 · 본사 직원 (gm.can_product 와 같은 기준)
create or replace function gm.in_my_company(co uuid) returns boolean
language sql stable security definer set search_path = gm, public as $$
  select exists (select 1 from gm.profiles me where me.id = auth.uid() and me.active and (me.role = 'system_admin' or me.company_id = co))
$$;
grant execute on function gm.in_my_company(uuid) to authenticated, service_role;

-- ---------- 거래처 연락처 ----------
create table gm.partners (
  id              uuid primary key default gen_random_uuid(),
  company_id      uuid not null references gm.companies(id),
  category        text not null check (category in ('발주처', '시공사', '특허사', '자재업체', '기타')),
  category_etc    text,                                 -- 기타일 때 직접 입력한 범주
  org_name        text not null,                        -- 회사명
  person_name     text,                                 -- 이름
  phone           text,                                 -- 연락처(핸드폰)
  email           text,
  homepage        text,
  office_address  text,
  site_addresses  text[] not null default '{}',         -- 현장주소 (여러 곳)
  memo            text,
  created_by      uuid references gm.profiles(id) default auth.uid(),
  created_at      timestamptz not null default now(),
  updated_at      timestamptz not null default now(),
  check (category <> '기타' or btrim(coalesce(category_etc, '')) <> '')
);
create index on gm.partners (company_id, org_name);
create trigger partners_touch before update on gm.partners for each row execute function gm.touch_updated();

-- ---------- 법인차량 ----------
create table gm.vehicles (
  id               uuid primary key default gen_random_uuid(),
  company_id       uuid not null references gm.companies(id),
  model            text not null,                       -- 차종
  plate_no         text not null,                       -- 차번호
  insurer          text,                                -- 보험회사
  insurance_start  date,
  insurance_end    date,
  insurance_scope  text,                                -- 보험 범위
  mileage          int check (mileage >= 0),            -- 주행거리(km)
  driver           text,                                -- 사용자
  created_by       uuid references gm.profiles(id) default auth.uid(),
  created_at       timestamptz not null default now(),
  updated_at       timestamptz not null default now(),
  unique (company_id, plate_no),
  check (insurance_end >= insurance_start)
);
create trigger vehicles_touch before update on gm.vehicles for each row execute function gm.touch_updated();

create table gm.vehicle_services (                  -- 정비항목 (한 대에 여러 건)
  id          uuid primary key default gen_random_uuid(),
  vehicle_id  uuid not null references gm.vehicles(id) on delete cascade,
  item        text not null,
  done_on     date not null default current_date,
  mileage     int check (mileage >= 0),                 -- 정비할 때 주행거리
  created_by  uuid references gm.profiles(id) default auth.uid(),
  created_at  timestamptz not null default now()
);
create index on gm.vehicle_services (vehicle_id, done_on desc);

alter table gm.partners enable row level security;
alter table gm.vehicles enable row level security;
alter table gm.vehicle_services enable row level security;
create policy pt_read  on gm.partners for select to authenticated using (gm.in_my_company(company_id));
create policy pt_write on gm.partners for all to authenticated using (gm.can_product(company_id)) with check (gm.can_product(company_id));
create policy vh_read  on gm.vehicles for select to authenticated using (gm.in_my_company(company_id));
create policy vh_write on gm.vehicles for all to authenticated using (gm.can_product(company_id)) with check (gm.can_product(company_id));
create policy vs_read  on gm.vehicle_services for select to authenticated
  using (gm.in_my_company((select company_id from gm.vehicles where id = vehicle_id)));
create policy vs_write on gm.vehicle_services for all to authenticated
  using (gm.can_product((select company_id from gm.vehicles where id = vehicle_id)))
  with check (gm.can_product((select company_id from gm.vehicles where id = vehicle_id)));

grant select, insert, update, delete on gm.partners, gm.vehicles, gm.vehicle_services to authenticated;
grant all on gm.partners, gm.vehicles, gm.vehicle_services to service_role;
