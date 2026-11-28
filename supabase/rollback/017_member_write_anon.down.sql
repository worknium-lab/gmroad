-- =====================================================================
-- 017_member_write_anon.sql 되돌리기 (마이그레이션 폴더 밖: migrate.sh 가 자동으로 돌리지 않게)
--   docker exec -i supabase-db psql -v ON_ERROR_STOP=1 -U supabase_admin -d postgres -1 < supabase/rollback/017_member_write_anon.down.sql
--   그다음: delete from gm_meta.migrations where name = '017_member_write_anon.sql'; notify pgrst, 'reload schema';
--   정의는 001 · 005 · 010 · 011 에 있던 그대로
-- =====================================================================

alter policy nt_own on gm.notifications      with check (user_id = auth.uid());
alter policy lg_ins on gm.activity_log       with check (user_id = auth.uid());
alter policy ak_write on gm.alert_acks       with check (user_id = auth.uid());
alter policy ps_own on gm.push_subscriptions with check (user_id = auth.uid());
alter policy pf_own on gm.push_prefs         with check (user_id = auth.uid());

create or replace function gm.push_register(p_endpoint text, p_p256dh text, p_auth text, p_ua text)
returns void language plpgsql security definer set search_path = gm, public as $$
begin
  if auth.uid() is null then raise exception '로그인이 필요합니다'; end if;
  insert into gm.push_subscriptions (user_id, endpoint, p256dh, auth, ua)
  values (auth.uid(), p_endpoint, p_p256dh, p_auth, left(p_ua, 200))
  on conflict (endpoint) do update set user_id = auth.uid(), p256dh = excluded.p256dh, auth = excluded.auth, ua = excluded.ua, fail_count = 0;
end $$;

grant execute on function gm.license_guard_all() to public;

create or replace function gm.license_info() returns json
language sql stable security definer set search_path = gm, public as $$
  select json_build_object(
    'mode', gm.license_mode(), 'paid_until', s.paid_until, 'customer_name', s.customer_name,
    'readonly_extra', s.readonly_extra, 'tampered', s.tampered,
    'grace_end', s.paid_until + 7, 'readonly_end', s.paid_until + 38 + s.readonly_extra,
    'last_check_at', s.last_check_at, 'last_check_ok', s.last_check_ok, 'install_id', s.install_id,
    'today', (gm.license_now() at time zone 'Asia/Seoul')::date)
  from gm.license_state s where id = 1
$$;
grant execute on function gm.license_info(), gm.license_mode() to public, anon;

grant usage on schema gm to anon;

create or replace function gm.license_guard_files() returns trigger
language plpgsql set search_path = gm, public as $$
begin
  if current_user = 'service_role' then return coalesce(new, old); end if;
  if coalesce(new.bucket_id, old.bucket_id) in ('project-files', 'space-files') and gm.license_mode() in ('readonly', 'blocked') then
    raise exception using errcode = 'P0403', message = '라이선스 읽기 전용 기간에는 파일을 올리거나 지울 수 없습니다.';
  end if;
  return coalesce(new, old);
end $$;
