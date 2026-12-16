-- 프로젝트 공지 피드: 알림칸의 공지 · 결정 · 할 일 · 미결에 댓글을 달 수 있게
--   * 읽기 · 댓글 쓰기: 그 프로젝트를 볼 수 있는 사람 (현장 담당자 포함), 쓰는 사람은 본인 이름으로만
--   * 지우기: 본인 또는 그 프로젝트를 고칠 수 있는 사람
--   * 공지가 올라오면 프로젝트 참여자에게, 댓글이 달리면 글쓴이와 먼저 댓글 단 사람에게 알림 (폰 푸시도 자동)

create table gm.alert_comments (
  id         uuid primary key default gen_random_uuid(),
  alert_id   uuid not null references gm.project_alerts(id) on delete cascade,
  author_id  uuid references gm.profiles(id) default auth.uid(),
  body       text not null check (length(btrim(body)) between 1 and 4000),
  created_at timestamptz not null default now()
);
create index on gm.alert_comments (alert_id, created_at);

create or replace function gm.alert_project(a uuid) returns uuid
language sql stable security definer set search_path = gm, public as $$ select project_id from gm.project_alerts where id = a $$;
revoke execute on function gm.alert_project(uuid) from public;
grant execute on function gm.alert_project(uuid) to authenticated, service_role;

alter table gm.alert_comments enable row level security;
create policy ac_read on gm.alert_comments for select to authenticated using (gm.can_view(gm.alert_project(alert_id)));
create policy ac_insert on gm.alert_comments for insert to authenticated
  with check (author_id = auth.uid() and gm.can_view(gm.alert_project(alert_id)));
create policy ac_delete on gm.alert_comments for delete to authenticated
  using ((author_id = auth.uid() and gm.can_view(gm.alert_project(alert_id))) or gm.can_edit(gm.alert_project(alert_id)));
revoke all on gm.alert_comments from authenticated, anon;
grant select, insert, delete on gm.alert_comments to authenticated;
grant all on gm.alert_comments to service_role;

-- 피드에 글쓴이 이름이 나오므로, 화면에서 올릴 때는 남의 이름으로 못 올림
create or replace function gm.alert_author() returns trigger
language plpgsql security definer set search_path = gm, public as $$
begin
  if auth.uid() is not null then
    new.created_by := case when tg_op = 'INSERT' then auth.uid() else old.created_by end;
  end if;
  return new;
end $$;
create trigger trg_alert_author before insert or update on gm.project_alerts for each row execute function gm.alert_author();

-- 받는 사람마다 열리는 화면이 다름: 현장 담당자는 현장 앱, 나머지는 프로젝트 화면
create or replace function gm.alert_link(role text, p uuid, a uuid) returns text
language sql immutable as $$
  select case when role = 'field' then '/field/requests?p=' || p || '&alert=' || a else '/projects/' || p || '?alert=' || a end
$$;

create or replace function gm.notify_notice() returns trigger
language plpgsql security definer set search_path = gm, public as $$
begin
  insert into gm.notifications (user_id, project_id, title, body, link)
  select u.id, new.project_id, '[' || pr.name || '] 공지', left(new.text, 300), gm.alert_link(u.role::text, new.project_id, new.id)
  from gm.projects pr
  join gm.project_members m on m.project_id = pr.id
  join gm.profiles u on u.id = m.user_id and u.active
  where pr.id = new.project_id and u.id is distinct from new.created_by;
  return new;
end $$;
create trigger trg_notify_notice after insert on gm.project_alerts for each row when (new.kind = 'notice') execute function gm.notify_notice();

create or replace function gm.notify_alert_comment() returns trigger
language plpgsql security definer set search_path = gm, public as $$
begin
  insert into gm.notifications (user_id, project_id, title, body, link)
  select u.id, al.project_id, '[' || pr.name || '] 댓글',
         coalesce((select coalesce(w.name, w.username) || ': ' from gm.profiles w where w.id = new.author_id), '') || left(new.body, 300),
         gm.alert_link(u.role::text, al.project_id, al.id)
  from gm.project_alerts al
  join gm.projects pr on pr.id = al.project_id
  join gm.profiles u on u.active and u.id is distinct from new.author_id
    and (u.id = al.created_by or exists (select 1 from gm.alert_comments c where c.alert_id = al.id and c.author_id = u.id))
    -- 그 사이 프로젝트에서 빠진 사람에게는 보내지 않음
    and (u.role = 'system_admin' or (u.role = 'company_admin' and u.company_id = pr.company_id)
         or exists (select 1 from gm.project_members m where m.project_id = pr.id and m.user_id = u.id))
  where al.id = new.alert_id;
  return new;
end $$;
create trigger trg_notify_alert_comment after insert on gm.alert_comments for each row execute function gm.notify_alert_comment();
