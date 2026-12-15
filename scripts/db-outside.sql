-- gm 스키마 '밖'에 있는 지엠로드 것들을 다시 만드는 SQL을 출력 (pg_dump -n gm 에는 안 들어감)
--   버킷 · 파일 정책 · 파일 잠금 트리거 · 이벤트 트리거 · 실시간 발행 목록
--   쓰는 곳: split-db.sh(옮기기) · backup.sh(백업) → restore.sh(복원)
set search_path = '';
select format('insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types) values (%L, %L, %L, %L, %L) on conflict (id) do nothing;', id, name, public, file_size_limit, allowed_mime_types)
  from storage.buckets where id in ('project-files', 'space-files') order by id;
select format('drop policy if exists %I on storage.objects; create policy %I on storage.objects as %s for %s to %s%s%s;', policyname, policyname, permissive, cmd,
    (select string_agg(quote_ident(r), ', ') from unnest(roles) r), ' using (' || qual || ')', ' with check (' || with_check || ')')
  from pg_catalog.pg_policies where schemaname = 'storage' and tablename = 'objects' and coalesce(qual, '') || coalesce(with_check, '') ~ '\mgm\.' order by policyname;
select format('drop trigger if exists %I on %s; %s;', t.tgname, t.tgrelid::regclass, pg_get_triggerdef(t.oid))
  from pg_catalog.pg_trigger t join pg_catalog.pg_proc p on p.oid = t.tgfoid join pg_catalog.pg_class c on c.oid = t.tgrelid
  where p.pronamespace = 'gm'::regnamespace and c.relnamespace <> 'gm'::regnamespace and not t.tgisinternal order by 1;
select format('drop event trigger if exists %I; create event trigger %I on %s%s execute function %s();', evtname, evtname, evtevent,
    ' when tag in (' || (select string_agg(quote_literal(x), ', ') from unnest(evttags) x) || ')', evtfoid::regproc)
  from pg_catalog.pg_event_trigger e join pg_catalog.pg_proc p on p.oid = e.evtfoid where p.pronamespace = 'gm'::regnamespace order by 1;
select 'do $$ begin if not exists (select 1 from pg_publication where pubname = ''supabase_realtime'') then create publication supabase_realtime; end if; end $$;';
select format('do $$ begin alter publication supabase_realtime add table %I.%I; exception when duplicate_object then null; end $$;', schemaname, tablename)
  from pg_catalog.pg_publication_tables where pubname = 'supabase_realtime' and schemaname = 'gm' order by tablename;
