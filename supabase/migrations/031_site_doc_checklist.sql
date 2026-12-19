-- 031 · ⑤ 공사서류를 단계별 제출 서류 목록으로 (목록은 web/src/lib/siteDocs.ts)
--   * 올린 파일이 어느 서류인지는 documents.item, 파일 없이 정하는 상태(준비됨 · 해당 없음)는 site_doc_checks
--   * item 이 비어 있는 예전 파일은 그대로 두고 화면에서 사람이 분류
alter table gm.documents add column item text check (length(item) between 1 and 60);

create table gm.site_doc_checks (
  project_id uuid not null references gm.projects(id) on delete cascade,
  item       text not null check (length(item) between 1 and 60),   -- 서류 키 또는 단계 키(단계 전체가 해당 없음)
  status     text not null check (status in ('ready', 'na')),
  updated_by uuid references gm.profiles(id) default auth.uid(),
  updated_at timestamptz not null default now(),
  primary key (project_id, item)
);

alter table gm.site_doc_checks enable row level security;
create policy sdc_read on gm.site_doc_checks for select to authenticated using (gm.can_view(project_id));
create policy sdc_insert on gm.site_doc_checks for insert to authenticated with check (gm.can_edit(project_id) and updated_by = auth.uid());
create policy sdc_update on gm.site_doc_checks for update to authenticated using (gm.can_edit(project_id)) with check (gm.can_edit(project_id) and updated_by = auth.uid());
create policy sdc_delete on gm.site_doc_checks for delete to authenticated using (gm.can_edit(project_id));
revoke all on gm.site_doc_checks from authenticated, anon;
grant select, insert, update, delete on gm.site_doc_checks to authenticated;
grant all on gm.site_doc_checks to service_role;
