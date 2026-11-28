-- =====================================================================
-- 016 이어서: 쓰기 · 로그인 전(anon) 권한 좁히기
--   1) 자기 이름으로만 쓰던 표(알림 · 기록 · 푸시 · 알림 확인)도 이 앱 사용자만 (gm.is_member)
--      → 그룹웨어 직원 · 봇 계정이 gm 기록을 더럽히지 못하게. 읽기(using)는 그대로 자기 행만
--   2) license_guard_all(): 트리거를 붙이는 함수 → 화면 · API에서 못 부르게 (마이그레이션 · 이벤트 트리거만, 소유자 권한)
--   3) license_info(): 로그인한 뒤에만 씀(LicenseProvider는 세션이 있을 때만 부름) → anon 회수,
--      gm 사용자가 아닌 로그인 계정에는 null (관리 API는 service_role 이라 그대로)
--   4) gm 스키마 anon usage 회수: 로그인 전 화면은 auth(로그인)만, 공유 링크 내려받기는 관리 API(service_role)
--   되돌리기: supabase/rollback/017_member_write_anon.down.sql
-- =====================================================================

alter policy nt_own on gm.notifications      with check (user_id = auth.uid() and gm.is_member());
alter policy lg_ins on gm.activity_log       with check (user_id = auth.uid() and gm.is_member());
alter policy ak_write on gm.alert_acks       with check (user_id = auth.uid() and gm.is_member());
alter policy ps_own on gm.push_subscriptions with check (user_id = auth.uid() and gm.is_member());
alter policy pf_own on gm.push_prefs         with check (user_id = auth.uid() and gm.is_member());

-- 푸시 기기 등록 (security definer 라 정책을 안 거침 → 함수 안에서 확인)
create or replace function gm.push_register(p_endpoint text, p_p256dh text, p_auth text, p_ua text)
returns void language plpgsql security definer set search_path = gm, public as $$
begin
  if auth.uid() is null then raise exception '로그인이 필요합니다'; end if;
  if not gm.is_member() then raise exception '이 앱 사용자만 알림을 받을 수 있습니다'; end if;
  insert into gm.push_subscriptions (user_id, endpoint, p256dh, auth, ua)
  values (auth.uid(), p_endpoint, p_p256dh, p_auth, left(p_ua, 200))
  on conflict (endpoint) do update set user_id = auth.uid(), p256dh = excluded.p256dh, auth = excluded.auth, ua = excluded.ua, fail_count = 0;
end $$;

-- 라이선스
revoke execute on function gm.license_guard_all() from public, anon, authenticated, service_role;

-- 화면용 요약: 이 앱 사용자 · 서비스 키 · DB 관리자(psql)만. current_setting('role') 은 security definer 안에서도 요청한 역할
create or replace function gm.license_info() returns json
language sql stable security definer set search_path = gm, public as $$
  select json_build_object(
    'mode', gm.license_mode(), 'paid_until', s.paid_until, 'customer_name', s.customer_name,
    'readonly_extra', s.readonly_extra, 'tampered', s.tampered,
    'grace_end', s.paid_until + 7, 'readonly_end', s.paid_until + 38 + s.readonly_extra,
    'last_check_at', s.last_check_at, 'last_check_ok', s.last_check_ok, 'install_id', s.install_id,
    'today', (gm.license_now() at time zone 'Asia/Seoul')::date)
  from gm.license_state s
  where id = 1 and (current_setting('role', true) not in ('anon', 'authenticated') or gm.is_member())
$$;
-- license_mode 는 쓰기 잠금 트리거(부르는 사람 권한)가 쓰므로 authenticated 는 그대로
revoke execute on function gm.license_info(), gm.license_mode() from public, anon;

-- 로그인 전(anon)은 gm 에 들어오지 않음
revoke usage on schema gm from anon;

-- storage.objects 의 파일 잠금 트리거는 다른 앱 버킷에도 걸림 → 우리 버킷일 때만 gm 함수를 부르게
--   (한 줄 조건이면 anon 요청도 gm.license_mode 이름을 찾다가 'permission denied for schema gm' 이 남)
create or replace function gm.license_guard_files() returns trigger
language plpgsql set search_path = gm, public as $$
begin
  if current_user = 'service_role' then return coalesce(new, old); end if;
  if coalesce(new.bucket_id, old.bucket_id) in ('project-files', 'space-files') then
    if gm.license_mode() in ('readonly', 'blocked') then
      raise exception using errcode = 'P0403', message = '라이선스 읽기 전용 기간에는 파일을 올리거나 지울 수 없습니다.';
    end if;
  end if;
  return coalesce(new, old);
end $$;
