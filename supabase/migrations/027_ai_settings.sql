-- 027 · 회사별 AI 설정: 제공사(Claude · Gemini · ChatGPT) · 모델 · API 키
--   키는 관리 API가 암호화해서 넣고, 화면에는 끝 4자리만 보여 줌. 표는 관리 API(service_role)만 읽고 씀
create table gm.ai_settings (
  company_id uuid primary key references gm.companies(id) on delete cascade,
  provider   text not null check (provider in ('claude', 'gemini', 'openai')),
  model      text not null,
  key_enc    text not null,                                   -- AES-256-GCM (api/ai/client.mjs)
  key_last4  text not null,
  updated_by uuid references gm.profiles(id),
  updated_at timestamptz not null default now()
);
alter table gm.ai_settings enable row level security;     -- 정책 없음 = 화면에서는 아무도 못 봄
revoke all on gm.ai_settings from authenticated, anon;
grant all on gm.ai_settings to service_role;
