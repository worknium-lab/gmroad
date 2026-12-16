-- 029 · 전자결재에 기안서 추가 (기안서 · 품의서 · 지출결의서 · 휴가신청서)
alter table gm.approvals drop constraint approvals_doc_type_check,
  add constraint approvals_doc_type_check check (doc_type in ('기안서', '품의서', '지출결의서', '휴가신청서'));
alter table gm.approval_finalizers drop constraint approval_finalizers_doc_type_check,
  add constraint approval_finalizers_doc_type_check check (doc_type in ('기안서', '품의서', '지출결의서', '휴가신청서'));

-- 022와 같고 문서번호 앞글자(기안-2026-001)와 금액 없음만 더함
create or replace function gm.approval_save(p_id uuid, p_type text, p_title text, p_body jsonb, p_amount bigint, p_project uuid,
  p_cc uuid[], p_files jsonb, p_steps jsonb, p_submit boolean, p_prev uuid default null) returns uuid
language plpgsql security definer set search_path = gm, public as $$
declare me gm.profiles; d gm.approvals; s jsonb; n int := 0; u gm.profiles; amt bigint := p_amount; y text; pre text; aid uuid;
begin
  select * into me from gm.profiles where id = auth.uid() and active;
  if me.id is null then raise exception '로그인이 필요합니다'; end if;
  if me.company_id is null then raise exception '소속 회사가 없는 계정은 결재를 올릴 수 없습니다'; end if;
  if btrim(coalesce(p_title, '')) = '' then raise exception '제목을 넣어 주세요'; end if;
  if p_project is not null and not gm.can_view(p_project) then raise exception '볼 수 없는 프로젝트입니다'; end if;
  -- 남의 파일 경로를 적어 넣어 열어 보는 것을 막음: 본인이 올린 결재 첨부만
  if exists (select 1 from jsonb_array_elements(coalesce(p_files, '[]')) f where coalesce(f->>'path', '') not like 'approval/' || me.id || '/%') then raise exception '첨부 파일이 올바르지 않습니다'; end if;
  if exists (select 1 from unnest(coalesce(p_cc, '{}')) c where not gm.same_company(me.id, c)) then raise exception '참조할 수 없는 사람입니다'; end if;
  if p_prev is not null and not exists (select 1 from gm.approvals where id = p_prev and drafter_id = me.id and status = 'rejected') then raise exception '반려된 내 문서만 다시 올릴 수 있습니다'; end if;
  if p_type = '지출결의서' then select coalesce(sum((i->>'amount')::bigint), 0) into amt from jsonb_array_elements(coalesce(p_body->'items', '[]')) i; end if;
  if p_type in ('기안서', '휴가신청서') then amt := null; end if;

  if p_id is not null then
    select * into d from gm.approvals where id = p_id for update;
    if d.id is null or d.drafter_id is distinct from me.id then raise exception '내가 쓴 문서가 아닙니다'; end if;
    if d.status <> 'draft' then raise exception '이미 올린 문서는 고칠 수 없습니다'; end if;
    update gm.approvals set doc_type = case when doc_no is null then p_type else doc_type end, title = btrim(p_title), body = coalesce(p_body, '{}'), amount = amt,
      project_id = p_project, cc = coalesce(p_cc, '{}'), files = coalesce(p_files, '[]'), updated_at = now() where id = p_id;
    delete from gm.approval_steps where approval_id = p_id;
    aid := p_id;
  else
    insert into gm.approvals (company_id, doc_type, title, body, amount, project_id, cc, files, drafter_id, drafter_name, prev_id)
    values (me.company_id, p_type, btrim(p_title), coalesce(p_body, '{}'), amt, p_project, coalesce(p_cc, '{}'), coalesce(p_files, '[]'), me.id, me.name, p_prev) returning id into aid;
  end if;

  for s in select * from jsonb_array_elements(coalesce(p_steps, '[]')) loop
    n := n + 1;
    select * into u from gm.profiles where id = (s->>'user_id')::uuid;
    if u.id is null or not gm.same_company(me.id, u.id) then raise exception '결재자로 고를 수 없는 사람입니다'; end if;
    if u.id = me.id then raise exception '본인은 결재자로 넣을 수 없습니다'; end if;
    if exists (select 1 from gm.approval_steps where approval_id = aid and user_id = u.id) then raise exception '같은 결재자가 두 번 들어 있습니다'; end if;
    insert into gm.approval_steps (approval_id, seq, label, user_id, user_name) values (aid, n, coalesce(nullif(btrim(s->>'label'), ''), '결재'), u.id, coalesce(nullif(u.name, ''), u.username));
  end loop;
  if n > 4 then raise exception '결재자는 4명까지입니다'; end if;
  if not coalesce(p_submit, false) then return aid; end if;

  -- 올리기
  if n = 0 then raise exception '결재자를 골라 주세요'; end if;
  select * into d from gm.approvals where id = aid;
  if d.doc_type = '지출결의서' and coalesce(d.amount, 0) <= 0 then raise exception '지출 금액을 넣어 주세요'; end if;
  if d.doc_type = '휴가신청서' and not coalesce((d.body->>'from')::date <= (d.body->>'to')::date, false) then raise exception '휴가 기간을 확인해 주세요'; end if;
  if d.doc_no is null then
    y := to_char(now() at time zone 'Asia/Seoul', 'YYYY');
    pre := case d.doc_type when '기안서' then '기안' when '품의서' then '품의' when '지출결의서' then '지출' else '휴가' end || '-' || y || '-';
    perform pg_advisory_xact_lock(hashtext('gm.approval_no' || d.company_id || pre));
    select pre || lpad((coalesce(max(substr(doc_no, length(pre) + 1)::int), 0) + 1)::text, greatest(3, length((coalesce(max(substr(doc_no, length(pre) + 1)::int), 0) + 1)::text)), '0')
      into d.doc_no from gm.approvals where company_id = d.company_id and doc_no like pre || '%';
  end if;
  update gm.approvals set doc_no = d.doc_no, status = 'pending', current_seq = 1, submitted_at = now(), drafter_name = coalesce(nullif(me.name, ''), me.username), drafter_dept = me.dept,
    drafter_rank = coalesce(me.position, me.rank), drafter_stamp = me.stamp_path where id = aid;
  perform gm.approval_call(aid);
  perform gm.approval_notify(aid, p_cc, '참조 문서가 올라왔습니다');
  return aid;
end $$;
