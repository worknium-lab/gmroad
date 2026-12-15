-- 두 DB의 지엠로드 부분이 같은지 비교할 지문 (옮기기 전후 출력이 한 글자도 다르지 않아야 함)
set search_path = ''; set timezone = 'UTC';  set client_min_messages = warning;
select 'table ' || c.relname || ' ' || (xpath('/row/v/text()', query_to_xml(format('select count(*) || '' '' || coalesce(md5(string_agg(md5(t::text), '''' order by md5(t::text))), ''-'') v from %I.%I t', n.nspname, c.relname), false, true, '')))[1]::text
  from pg_class c join pg_namespace n on n.oid = c.relnamespace where n.nspname in ('gm', 'gm_meta') and c.relkind in ('r', 'p') order by 1;
select 'account ' || u.id || ' ' || md5(u::text) from auth.users u where u.id in (select id from gm.profiles) order by 1;
select 'identity ' || i.id || ' ' || md5(i::text) from auth.identities i where i.user_id in (select id from gm.profiles) order by 1;
select 'function ' || p.oid::regprocedure || ' ' || md5(pg_get_functiondef(p.oid)) || ' ' || coalesce((select string_agg(a::text, ',' order by a::text collate "C") from unnest(p.proacl) a), '-') from pg_proc p where p.pronamespace = 'gm'::regnamespace and p.prokind = 'f' order by 1;
select 'column ' || a.attrelid::regclass || '.' || a.attname || ' ' || format_type(a.atttypid, a.atttypmod) || ' ' || a.attnotnull || ' ' || coalesce(pg_get_expr(d.adbin, d.adrelid), '-')
  from pg_attribute a join pg_class c on c.oid = a.attrelid left join pg_attrdef d on d.adrelid = a.attrelid and d.adnum = a.attnum
  where c.relnamespace = 'gm'::regnamespace and c.relkind in ('r', 'p', 'v') and a.attnum > 0 and not a.attisdropped order by 1;
select 'view ' || c.oid::regclass || ' ' || md5(pg_get_viewdef(c.oid)) || ' ' || coalesce(c.reloptions::text, '-') from pg_class c where c.relnamespace = 'gm'::regnamespace and c.relkind = 'v' order by 1;
select 'constraint ' || conrelid::regclass || ' ' || conname || ' ' || pg_get_constraintdef(oid) from pg_constraint where connamespace = 'gm'::regnamespace order by 1;
select 'index ' || indexdef from pg_indexes where schemaname = 'gm' order by 1;
select 'rls ' || c.oid::regclass || ' ' || c.relrowsecurity || ' ' || c.relforcerowsecurity || ' ' || c.relreplident::text || ' ' || coalesce((select string_agg(a::text, ',' order by a::text collate "C") from unnest(c.relacl) a), '-') from pg_class c where c.relnamespace = 'gm'::regnamespace and c.relkind in ('r', 'p', 'v', 'S') order by 1;
select 'policy ' || schemaname || '.' || tablename || ' ' || policyname || ' ' || permissive || ' ' || cmd || ' ' || roles::text || ' ' || md5(coalesce(qual, '') || '|' || coalesce(with_check, ''))
  from pg_policies where schemaname = 'gm' or (schemaname = 'storage' and coalesce(qual, '') || coalesce(with_check, '') ~ '\mgm\.') order by 1;
select 'trigger ' || t.tgrelid::regclass || ' ' || t.tgname || ' ' || t.tgenabled::text || ' ' || pg_get_triggerdef(t.oid) from pg_trigger t join pg_proc p on p.oid = t.tgfoid where p.pronamespace = 'gm'::regnamespace and not t.tgisinternal order by 1;
select 'event ' || evtname || ' ' || evtevent || ' ' || evtenabled::text || ' ' || coalesce(evttags::text, '-') from pg_event_trigger e join pg_proc p on p.oid = e.evtfoid where p.pronamespace = 'gm'::regnamespace order by 1;
select 'realtime ' || tablename from pg_publication_tables where pubname = 'supabase_realtime' and schemaname = 'gm' order by 1;
select 'schema ' || nspname || ' ' || coalesce((select string_agg(a::text, ',' order by a::text collate "C") from unnest(nspacl) a), '-') from pg_namespace where nspname in ('gm', 'gm_meta') order by 1;
select 'bucket ' || id || ' ' || public from storage.buckets where id in ('project-files', 'space-files') order by 1;
select 'file ' || bucket_id || '/' || name || ' ' || coalesce(metadata ->> 'size', '-') || ' ' || coalesce(metadata ->> 'mimetype', '-') || ' ' || coalesce(owner_id, '-') from storage.objects where bucket_id in ('project-files', 'space-files') order by 1;
