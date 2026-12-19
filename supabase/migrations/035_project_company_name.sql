-- 035 · 프로젝트의 '회사'를 직접 입력. 비어 있으면 company_id 회사의 이름을 씀
--   company_id 는 볼 수 있는 사람을 가르는 값이라 그대로 두고, 화면에 보이는 이름만 따로 둠
alter table gm.projects add column company_name text check (company_name is null or length(btrim(company_name)) between 1 and 100);
