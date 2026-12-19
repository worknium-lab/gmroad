-- 034 · 프로젝트 기록: 공지 피드(project_alerts)에 자유 글 · 송장, 파일, 공감을 더함. 공사서류에는 서류마다 댓글
--   * 글(post) · 송장(invoice): 본사 직원과 그 현장에 배정된 현장 담당자가 올림. 공지(notice)와 회의록 글은 지금처럼 본사만
--   * 보기 · 댓글 · 공감: 그 프로젝트를 볼 수 있는 사람. 공감은 본인 것만 누르고 뺌
--   * 파일 경로: {project_id}/posts/{올린 사람}/...  (올린 사람은 자기 파일을 지울 수 있음)
alter table gm.project_alerts drop constraint project_alerts_kind_check;
alter table gm.project_alerts add constraint project_alerts_kind_check check (kind in ('decision', 'todo', 'open', 'request', 'notice', 'post', 'invoice'));

create or replace function gm.own_record(a uuid) returns boolean
language sql stable security definer set search_path = gm, public as $$
  select exists (select 1 from gm.project_alerts where id = a and created_by = auth.uid() and kind in ('post', 'invoice') and gm.can_field(project_id))
$$;
revoke execute on function gm.own_record(uuid) from public;
grant execute on function gm.own_record(uuid) to authenticated, service_role;

create policy pa_record_insert on gm.project_alerts for insert to authenticated
  with check (gm.can_field(project_id) and created_by = auth.uid() and kind in ('post', 'invoice') and meeting_id is null and todo_id is null and not pinned and not auto and not closed);
create policy pa_record_delete on gm.project_alerts for delete to authenticated
  using (created_by = auth.uid() and kind in ('post', 'invoice') and gm.can_field(project_id));

-- 파일
create table gm.alert_files (
  id           uuid primary key default gen_random_uuid(),
  alert_id     uuid not null references gm.project_alerts(id) on delete cascade,
  storage_path text not null unique,
  thumb_path   text,
  file_name    text not null check (length(file_name) between 1 and 300),
  size_bytes   bigint,
  mime         text,
  sort         int not null default 0,
  created_at   timestamptz not null default now()
);
create index on gm.alert_files (alert_id, sort);
alter table gm.alert_files enable row level security;
create policy af_read on gm.alert_files for select to authenticated using (gm.can_view(gm.alert_project(alert_id)));
create policy af_insert on gm.alert_files for insert to authenticated
  with check ((gm.own_record(alert_id) or gm.can_edit(gm.alert_project(alert_id)))
    and starts_with(storage_path, gm.alert_project(alert_id) || '/posts/' || auth.uid() || '/')
    and (thumb_path is null or starts_with(thumb_path, gm.alert_project(alert_id) || '/posts/' || auth.uid() || '/')));
create policy af_delete on gm.alert_files for delete to authenticated
  using (gm.own_record(alert_id) or gm.can_edit(gm.alert_project(alert_id)));
revoke all on gm.alert_files from authenticated, anon;
grant select, insert, delete on gm.alert_files to authenticated;
grant all on gm.alert_files to service_role;

-- 공감 (✓ ✕ ♥)
create table gm.alert_reactions (
  alert_id   uuid not null references gm.project_alerts(id) on delete cascade,
  user_id    uuid not null references gm.profiles(id) on delete cascade default auth.uid(),
  kind       text not null check (kind in ('check', 'x', 'heart')),
  created_at timestamptz not null default now(),
  primary key (alert_id, user_id, kind)
);
alter table gm.alert_reactions enable row level security;
create policy ar_read on gm.alert_reactions for select to authenticated using (gm.can_view(gm.alert_project(alert_id)));
create policy ar_insert on gm.alert_reactions for insert to authenticated with check (user_id = auth.uid() and gm.can_view(gm.alert_project(alert_id)));
create policy ar_delete on gm.alert_reactions for delete to authenticated using (user_id = auth.uid());
revoke all on gm.alert_reactions from authenticated, anon;
grant select, insert, delete on gm.alert_reactions to authenticated;
grant all on gm.alert_reactions to service_role;
-- 지금까지 누른 '확인'은 ✓ 로 이어짐
insert into gm.alert_reactions (alert_id, user_id, kind, created_at) select alert_id, user_id, 'check', acked_at from gm.alert_acks on conflict do nothing;

-- 공사서류 댓글 (item 은 web/src/lib/siteDocs.ts 의 서류 키)
create table gm.site_doc_comments (
  id         uuid primary key default gen_random_uuid(),
  project_id uuid not null references gm.projects(id) on delete cascade,
  item       text not null check (length(item) between 1 and 60),
  author_id  uuid references gm.profiles(id) default auth.uid(),
  body       text not null check (length(btrim(body)) between 1 and 4000),
  created_at timestamptz not null default now()
);
create index on gm.site_doc_comments (project_id, item, created_at);
alter table gm.site_doc_comments enable row level security;
create policy dm_read on gm.site_doc_comments for select to authenticated using (gm.can_view(project_id));
create policy dm_insert on gm.site_doc_comments for insert to authenticated with check (author_id = auth.uid() and gm.can_view(project_id));
create policy dm_delete on gm.site_doc_comments for delete to authenticated using ((author_id = auth.uid() and gm.can_view(project_id)) or gm.can_edit(project_id));
revoke all on gm.site_doc_comments from authenticated, anon;
grant select, insert, delete on gm.site_doc_comments to authenticated;
grant all on gm.site_doc_comments to service_role;

-- 서류 댓글 알림: 그 서류를 올린 사람과 먼저 댓글 단 사람 (현장 담당자는 서류 화면이 없어 뺌)
create or replace function gm.notify_doc_comment() returns trigger
language plpgsql security definer set search_path = gm, public as $$
begin
  insert into gm.notifications (user_id, project_id, title, body, link)
  select u.id, pr.id, '[' || pr.name || '] 서류 댓글',
         coalesce((select coalesce(w.name, w.username) || ': ' from gm.profiles w where w.id = new.author_id), '') || left(new.body, 300),
         '/projects/' || pr.id || '/construction?d=' || new.item
  from gm.projects pr
  join gm.profiles u on u.active and u.role <> 'field' and u.id is distinct from new.author_id
    and (exists (select 1 from gm.documents x where x.project_id = pr.id and x.item = new.item and x.uploaded_by = u.id)
         or exists (select 1 from gm.site_doc_comments c where c.project_id = pr.id and c.item = new.item and c.author_id = u.id))
    and (u.role = 'system_admin' or (u.role = 'company_admin' and u.company_id = pr.company_id)
         or exists (select 1 from gm.project_members m where m.project_id = pr.id and m.user_id = u.id))
  where pr.id = new.project_id;
  return new;
end $$;
create trigger trg_notify_doc_comment after insert on gm.site_doc_comments for each row execute function gm.notify_doc_comment();

-- 자기가 기록에 올린 파일은 본인이 지울 수 있음 (본사 직원은 원래 프로젝트 파일을 지울 수 있음)
create policy "gm_posts_delete" on storage.objects for delete to authenticated
  using (bucket_id = 'project-files' and (storage.foldername(name))[2] = 'posts' and (storage.foldername(name))[3] = auth.uid()::text
    and gm.try_uuid((storage.foldername(name))[1]) is not null and gm.can_field(gm.try_uuid((storage.foldername(name))[1])));
