-- 020 · 공사 구분: 직접낙찰 / 하도급(특허) / 1식공사 (왼쪽 메뉴 · 프로젝트 목록 · 현장앱 · 사진관리를 나누는 기준)
--   이미 등록된 프로젝트는 비워 둠 → 화면에 '미분류'로 나오고, 프로젝트 정보 수정에서 고름
alter table gm.projects add column work_type text check (work_type in ('direct', 'subcontract', 'lump'));
comment on column gm.projects.work_type is 'direct 직접낙찰 · subcontract 하도급(특허) · lump 1식공사 · null 미분류';
create index on gm.projects (work_type);
