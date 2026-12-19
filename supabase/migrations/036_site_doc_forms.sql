-- 036 · 공사서류 추가와 양식 작성
--   * site_doc_items: 기본 목록에 없는 서류를 프로젝트마다 추가 (발주처 요구 서류 묶음에서 켠 것 · 직접 이름을 적은 것)
--   * site_doc_forms: 양식에 넣은 값. 완성본(PDF)은 지금처럼 documents 에 들어감. 'start.common' 은 여러 양식이 같이 쓰는 공통 정보
--     기술자 주소 · 생년월일이 들어 있어 고칠 수 있는 사람만 읽음. 주민등록번호는 앞 6자리와 뒤 첫 자리까지만 받음
create table gm.site_doc_items (
  project_id uuid not null references gm.projects(id) on delete cascade,
  item       text not null check (item ~ '^[a-z]+\.[a-z0-9_]{1,40}$'),
  stage      text not null check (stage ~ '^[a-z]{1,20}$' and starts_with(item, stage || '.')),
  name       text not null check (length(btrim(name)) between 1 and 100),
  created_by uuid references gm.profiles(id) default auth.uid(),
  created_at timestamptz not null default clock_timestamp(),
  primary key (project_id, item)
);
alter table gm.site_doc_items enable row level security;
create policy sdi_read on gm.site_doc_items for select to authenticated using (gm.can_view(project_id));
create policy sdi_insert on gm.site_doc_items for insert to authenticated with check (gm.can_edit(project_id) and created_by = auth.uid());
create policy sdi_update on gm.site_doc_items for update to authenticated using (gm.can_edit(project_id)) with check (gm.can_edit(project_id));
create policy sdi_delete on gm.site_doc_items for delete to authenticated using (gm.can_edit(project_id));
revoke all on gm.site_doc_items from authenticated, anon;
grant select, insert, delete, update (name) on gm.site_doc_items to authenticated;
grant all on gm.site_doc_items to service_role;

create table gm.site_doc_forms (
  project_id uuid not null references gm.projects(id) on delete cascade,
  item       text not null check (length(item) between 1 and 60),
  data       jsonb not null check (jsonb_typeof(data) = 'object' and length(data::text) < 60000 and data::text !~ '"birth": "[0-9]{6}-?[0-9]{2}'),
  updated_by uuid references gm.profiles(id) default auth.uid(),
  updated_at timestamptz not null default now(),
  primary key (project_id, item)
);
alter table gm.site_doc_forms enable row level security;
create policy sdf_read on gm.site_doc_forms for select to authenticated using (gm.can_edit(project_id));
create policy sdf_insert on gm.site_doc_forms for insert to authenticated with check (gm.can_edit(project_id) and updated_by = auth.uid());
create policy sdf_update on gm.site_doc_forms for update to authenticated using (gm.can_edit(project_id)) with check (gm.can_edit(project_id) and updated_by = auth.uid());
create policy sdf_delete on gm.site_doc_forms for delete to authenticated using (gm.can_edit(project_id));
revoke all on gm.site_doc_forms from authenticated, anon;
grant select, insert, update, delete on gm.site_doc_forms to authenticated;
grant all on gm.site_doc_forms to service_role;
