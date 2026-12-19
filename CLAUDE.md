# CLAUDE.md — GM 통합관리도구

## 프로젝트
지엠로드 · 지엠알 · OO엔지니어링 3개 회사 통합관리도구. 사용자는 한국 건설업(교량 보수보강 · 특허공법) 실무자. UI 문구는 모두 한국어, 쉬운 말.

## 스택
- DB/인증/파일/실시간: Supabase 셀프호스팅 지엠로드 전용 (홈 서버 `~/gm-supabase`, 컨테이너 `gm-supabase-db`, :8101 — 공용 `supabase-db` 아님), **모든 테이블은 `gm` 스키마**
- 웹: React 18 + Vite + TypeScript, 라우터 react-router v6, 상태관리 라이브러리 없음, CSS는 `web/src/styles.css` 토큰 · 클래스
- 관리 API: `api/server.mjs` (Node 내장 http, service role 필요한 작업만)
- 배포: docker compose (web nginx + api), 브라우저 → `/sb` 프록시 → Kong

## 규칙 (반드시)
- 금액은 정수(bigint). 곱셈은 `trunc(a*b)` / 프론트는 `mul()` (`lib/format.ts`)
- 권한은 RLS가 진실. 프론트 권한 체크는 화면 표시용일 뿐
- 로그인 계정은 다른 프로그램과 DB를 나눠 씀(2026-12-15 분리, 다시 합치지 말 것). 그래도 gm 표 읽기 정책에 `using (true)` 금지. 최소 `gm.is_member()`(활성 gm.profiles 행) 이상 (016). 새 보기는 `security_invoker = true`
- 현장 수량(`progress_entries`)은 pending으로만 들어가고 본사(can_edit)가 승인 — 트리거로 강제
- 파일 경로: `{project_id}/{분류}/...` (storage 정책이 첫 폴더로 프로젝트 권한 판단)
- DB 변경은 `supabase/migrations/NNN_*.sql` 새 파일로만. 적용된 파일 수정 금지
- 라이선스: gm 스키마의 새 테이블은 이벤트 트리거로 쓰기 잠금이 자동으로 붙음 (예외 목록은 `gm.license_guard_all`). 관리 API에 새 POST를 만들면 읽기 전용 때 허용할지 `api/server.mjs`의 `READONLY_OK`에 판단해 넣을 것. `api/license/pubkey.mjs`는 release.sh가 덮어씀 (손대지 말 것)
- 디자인 기준: v2 캔버스 (남색 #14243D 메뉴, 주색 #1F4E8C, 현장 청록 #0F6E61, 강조 #F0A35E, Noto Sans KR, 터치 44px 이상)

- 체험(게스트) 계정(033): **여기서는 쓰지 않음**. 니움컴퍼니 견본과 코드를 맞추려고 잠금 장치만 있고 `guests` 표는 비워 둠(만드는 도구 `guest.mjs` 와 비밀번호 없는 첫 로그인 032 는 일부러 옮기지 않음). `guests` 표에 있는 계정은 고쳐 볼 수는 있어도 저장 안 됨, 여럿이 동시에 씀. 진짜 잠금은 DB 트리거 `guest_guard`(새 표에도 자동) · storage 정책 · `api/server.mjs` 의 `guestGate`. 새 POST는 기본으로 막히고, 저장하지 않는 것만 `GUEST_OK` 에 넣을 것. 로그아웃은 그 기기만(nginx 가 강제)

## 주소
https://www.worknium.co.kr/gmroad/ (사용자 결정 2026-12-16, gm.worknium.co.kr 은 쓰지 않고 새 주소로 넘김). 정적 파일 · 링크는 `import.meta.env.BASE_URL` 로, `/` 로 시작하는 절대 주소 금지(라우터 경로는 예외). 홈페이지 중계는 그룹웨어 저장소 `homepage/nginx.conf`

## 메뉴 (2026-12-16 · 12-19 펜타드 · 니움컴퍼니에서 가져옴, "사용자 지정"은 그때 정한 것)
왼쪽 메뉴는 `web/src/components/Shell.tsx` 한 곳. 회사 공용공간(`/space`) · 건설 프로젝트(`/`) 제목이 곧 대시보드. 위쪽(공용공간 · 건설 프로젝트 · 클라우드)만 스크롤(`.nav-scroll`), 인사관리 · 관리자 · 시스템관리자(`head` 있는 묶음)는 아래 고정(`.nav-fix`, 사용자 지정). 디자인은 확정 시안 2-D: 흰 바탕, 공용공간 초록 · 프로젝트 · 클라우드(파랑, `.g-cloud`) 상자, 로고 조각 제목(`Facet`), 새 메뉴는 `ICON` 에 아이콘 추가.
- 건설 프로젝트(2026-12-19 사용자 지정): 프로젝트 리스트 아래에 공사명을 모두 보여 줌(칸보다 길면 `Moving` 이 좌우로 움직임, 공사가 10건을 넘으면 완료 공사는 한 줄로 접음).
  공사 구분은 메뉴에 없고 프로젝트 화면 맨 위 `프로젝트 › 회사 › 공사 구분` 에 나옴. 클라우드는 공용공간에서 빼 세 번째 묶음으로 둠
- 프로젝트 화면(2026-12-19 확정 시안, `pages/project/`): 맨 위 요약 상자(`ProjectPage` + `ProjectFacts`) 아래 3열 = 프로젝트 기록(`Records`) · 서류현황 · 현장현황(`Overview`).
  PC는 높이를 화면에 고정(`lib/fill.ts` 가 `--H`)하고 칸 안에서 스크롤, 1000px 아래는 기록/서류/현장 중 하나씩. 탭은 없고 안쪽 화면은 ‹ 개요로
- 프로젝트 기록(034, `lib/records.ts` · `Records.tsx`): 프로젝트 화면과 현장앱 도면·요청에서 같이 씀. `project_alerts` 글(글 post · 송장 invoice 는 현장 담당자도, 공지 · 회의록 글은 본사만)
  + `alert_files` · `alert_comments` · `alert_reactions`(✓ ✕ ♥). 파일 경로는 `{프로젝트}/posts/{올린 사람}/`. 알림은 DB 트리거가 보냄(현장 담당자 링크는 `/field/requests?p=…&alert=…`). 회의록을 다시 확정해도 같은 글은 남겨 댓글이 지워지지 않음
- 프로젝트의 회사(035, 사용자 지정): 직접 입력하고 전에 쓴 이름은 고름(`Combo`). 보이는 이름은 `company_name`(비면 `company_id` 회사 이름), 볼 수 있는 사람은 계속 `company_id` 로 가름
- 공사 구분 `projects.work_type`: direct 직접낙찰 · subcontract 하도급(특허) · lump 1식공사 · null 미분류. 프로젝트 리스트 · 현장앱 · 사진관리를 `?type=` 으로 거름
- 현장앱(`/field`) · 사진관리(`/photos`)는 본사 사용자에게 왼쪽 메뉴가 있는 화면 안에서 열림(사용자 지정). 사진관리와 폰 크기 현장앱은 맨 위 `SitePicker` 로 공사 구분 · 현장을 고름. 현장 담당자 계정과 'GM 사진' 설치 앱은 전용 폰 화면(`useInShell()` 이 false)
- 현장앱 PC(`pages/field/FieldPC.tsx`, 본사 사용자 · 1001px 이상): 공사 목록 → 고른 현장(`?p=`)의 오늘(3열) · 수량 입력(공종×위치 표) · 사진 · 자재 · 회의 기록 · 도면·요청.
  저장하는 부분은 폰 화면과 같은 훅(`useToday` · `useQty` · `usePhotos` · `useMaterial` · `useRequests`)이므로 저장 규칙은 훅에서만 고칠 것
- 하도급(특허) 프로젝트의 서류는 다름(사용자 지정): `Docs.tsx` 의 `SUB_DOCS` 6종(도급계약서 · 원하도급 대비내역서 · 하도급내역서 · 하도급계약서 · 직접지급합의서/지급보증서 · 통장 4종), 공사서류 단계 없음. 현장현황은 모두 같음
- 공사서류(031 · 댓글 034, `lib/siteDocs.ts` · `pages/project/SiteDocs.tsx`): 사용자가 준 단계별 제출 서류 목록. 파일은 `documents.item`, 파일 없이 정한 상태는 `site_doc_checks`. 목록의 `k` 는 DB 키라 바꾸지 말 것. 화면은 서류 목록(전체 받기: PDF 한 권 · 원본 ZIP, `lib/docPack.ts`) · 미리보기 · 파일과 댓글(`site_doc_comments`). 주소 `?s=단계&d=서류`
- 서류 추가(036 `site_doc_items`, `AddDoc.tsx`, 사용자 지정): 개요의 '서류 추가'는 상위 서류(서류현황 한 줄)를 만듦. 이름을 적어 새로 만든 것은 단계 글자 `z…` + `.doc`(`newStage`), 준비된 목록(`STAGES`)은 `단계.on`. 서류 안에서는 '세부 서류 추가'(`EXTRA` 또는 이름 입력)
- 서류현황은 처음에 착공계까지만(`FIRST`). 나머지 단계는 '서류 추가'에서 넣고 `site_doc_checks` 의 `단계.on` 으로 남김. 파일 · 추가한 서류 · 준비됨 표시가 있으면 넣지 않았어도 보임(`isShown`)
- 착공계 양식(036 `site_doc_forms`, `lib/forms/` · `FormEdit.tsx`): 공통 정보(`start.common`)를 한 번 넣으면 모든 양식에 들어감. 양식은 `templates.ts` 의 블록 목록 → `paper.ts` 가 자리를 잡아 화면(SVG)과 PDF가 같음, 한글 파일은 `hwpx.ts`. 저장하면 PDF가 `documents` 에 들어가고, 그 뒤 공통 정보가 바뀌면 '다시 저장' 표시. 주민등록번호는 뒤 첫 자리까지만(DB 에서도 막음)
- 착공계 5 · 6 · 8 · 9 · 10(확정 시안 v11, `Tpl.kind`): `grid` = 예정공정표 · 투입계획(`forms/grid.ts` · `GridEdit.tsx`, 엑셀은 `gridXlsx.ts`). 값은 다른 양식처럼 오른쪽 칸에서 넣고 가운데 표는 막대만 그림. 보할은 공종 금액으로 정함. 막대는 착공일부터 센 날수로 저장하고 칸(unit)마다 나눔, 투입계획은 공종 기간을 따라감(`w`). `plan` = 안전 · 환경 · 품질시험 계획서(`forms/plans.ts` · `PlanEdit.tsx`). 이 공사 값이 없으면 우리 회사의 가장 최근 공사 내용(`carry`)을 보여 주고 처음 고치거나 저장할 때 이 공사 값으로 남음. `ask` 칸은 사람이 이번 공사 값인지 확인. 새 장은 `chs` 에 적음. 표 줄은 `|` 로 나눔
- 11 직접시공계획서는 새로 그리지 않고 2026년 8월 공릉천교 착공계에 낸 양식을 그대로 씀(2026-12-19 사용자 지정. 별지 제22호의6서식 2021. 8. 27. 개정판이며, 현행 법정 서식은 2024. 10. 16. 개정판). 실제 값만 지운 `web/public/forms/direct-2021.*` 위에 값을 얹음: 화면 · PDF 는 `forms/law.ts`(`Form.base`, 글자는 원본 굴림과 비슷한 나눔고딕), 한글은 `forms/hwp.ts`. 파일을 바꾸면 자리도 같이 바꿀 것
- 서류 초안 1차(`lib/forms/drafts.ts` 의 `DRAFTS`, 공용 부품 `parts.ts`): 여러 현장 서류에 공통인 항목만 모은 것. 단계 5개(하도급 변경통보 · 도로공사 신고 · 시공 중 서류 · 설계변경 · 기성검사원)를 더함. 하도급사 정보는 `subok.form` 에 한 번 넣으면 통보 · 변경 · 합의서로 이어짐. 표는 '한 줄에 하나, 칸은 ` / `'. 법정 서식은 항목만 옮긴 것이라 낼 때 최신 서식 확인
- 서류 초안 2차 73종(`lib/forms/more.ts` 의 `MORE`, 부품은 `drafts.ts` 에서 가져옴): 단계 3개(안전보건 서류 `safety` · 하자보수 `defect` · 점검 진단 용역 `service`)와 단계별 `EXTRA` 를 더함. 새 양식은 `sheet`(테두리 한 장) · `book`(대장 · 명단) · `checks`(점검표) · `minutes`(회의록) 틀을 쓸 것. 점검표 결과 칸은 비워 두고 사람이 실제로 점검한 뒤 표시. 안전보건교육 일지는 `work.x_edu` 에서 `safety.edu` 로 옮김(이미 추가한 프로젝트 때문에 양식은 둘 다 둠)
- 양식 글꼴은 `public/fonts/NanumMyeongjo`(OFL). 없는 글자(① ㎡ 한자 등)는 화면 글꼴로 그려 PDF에 넣음. 양식을 고치면 PDF를 직접 열어 글자가 빠지지 않았는지 볼 것
- 내역서(037, 확정 시안 v12 · v13, 사용자 지정): 니메스트(내역서 앱, 별도 저장소 `naeyuk`)의 계산 · 화면을 `web/src/nimest/` 로 옮겨 씀. 공사 하나 = `boq_books` 한 줄(`data` 는 니메스트 공사 한 벌 · `docs` 는 버튼 요약 `nimest/summary.ts`). 저장은 `lib/boqBook.ts` 만 쓰고 `version` 이 맞을 때만 됨. `source` 를 주면 통째로 바꾸는 것이라 트리거가 `boq_book_backups` 에 바꾸기 전 것을 5개까지 남김
  화면은 떨어진 칸(shadow root, `NimestApp.tsx`)에 그려 CSS 가 섞이지 않음. 그 안에서는 `document.querySelector` 대신 `root.ts` 의 `dom()` · `hit()`, react-router 대신 `nimest/router.tsx`. 금액 계산을 고치면 `cd web && npm test`(실제 설계서는 `BOQ_XLS=파일`)
  들어가는 길: 설계서 엑셀 열 맞추기(`BoqImport.tsx`, 발주처별로 `boq_import_maps` 에 기억) · 같은 브라우저의 니메스트(`fromNimest.ts`, 읽기만) · 공사 파일 .wnx. 도급액 끝수는 도급액을 고정하지 말고 `roundAdj`(단수정리값)로 맞출 것(고정하면 수량을 고쳐도 도급액이 안 바뀜)
  프로젝트 상자의 구역 버튼은 `BoqBar.tsx`, 개요에서 누르면 큰 창 `BoqPeek.tsx`. 예전 내역서(`Boq.tsx` · `lib/estimate/` · `boq_revisions`)는 `?old=1` 로만 열고 지우지 말 것.
  단계별 서류에서 부르기: 부르는 서류는 `lib/forms/bookDocs.ts` 의 `BOOKS`(착공계 7 = 도급내역서 · 사전승인/통보의 원하도 대비와 하도급내역서 · 하도급 계약 2 · 하도급 통보 7 직접시공내역서), 화면은 `BoqDoc.tsx`. 표지는 공통 정보로 채우고 내역서 자체는 안 고침. 저장하면 PDF(`nimest/bookPdf.ts`, 전체 받기에서 이어 붙이므로 인쇄 창이 아닌 파일)를 서류함에 넣고 `_sig`(`summary.ts` 의 `sigOf` + 공통 정보)를 남겨, 내역서가 바뀌면 '다시 저장'. 체험 계정이 만든 내역서는 `trialBook` 으로 화면에서만 들고 있음
  변경 · 기성 · 준공 단계(사용자 지정): `BOOKS` 에 `edit` 이 있는 서류(실정보고 · 설계변경의 변경내역서, 기성내역서, 준공내역서)는 `BoqWork.tsx` 에서 바로 고치고, 저장은 내역서 화면과 같은 `boq_books`. 고르는 순서는 내역서 먼저 저장 → PDF 를 서류함에. 금회 기성 수량은 직접 입력(현장앱과 잇지 않음). 준공내역서는 변경을 확정해야 생기고, 정산의 서류 칸은 서류함의 보험료 · 폐기물 서류와 이어짐(`SLOT`)
  이 단계 양식의 금액은 `fromBk`(내역서 값이 처음 값, 사람이 넣은 값이 먼저이고 다르면 알림)와 `box`(내역서에서 온 금액 상자). 요약은 `summary.ts` 의 `chg` · `round`(마지막 회차) · `end`. 하도급 변경통보는 니메스트에 하도급 변경 계산이 없어 예전처럼 직접 넣음
  하도급 단계(사용자 지정): 하도급사는 왼쪽 위에서 고르고(`subok.v`) 값과 파일은 하도급사마다 따로(`byVen` · `withVen`). 하도급 계약의 하도급내역서는 하도급사에 주는 것이라 `give` 로 도급액 · 대상액 · 하도급률을 비우고 엑셀은 값만 넣음(수식 · 도급 시트를 넣지 말 것).
  직접시공계획서는 세 가지: 도급사만 먼저 내고 하도급 통보 때 '변경'(당초 · 변경 두 줄) / 처음부터 하도급까지 / 착공계에서 빼고 하도급 통보 때 한번에. 금액은 노무비 기준이고, 저장할 때의 값을 `_was` 로 남겨 변경 계획서의 '당초' 금액으로 씀(내역서가 나중에 바뀌어도 낸 금액 그대로). 공종이 종이 줄보다 많으면 하도급이 있는 공종을 먼저 남기고 나머지는 '그 밖의 공종'
- 관급자재 아래 제품 이름은 DB의 관급 제품(판매 중)에서 자동으로 나옴. 관급/사급은 `?kind=gov|private`
- 전자결재(022, `lib/approval.ts` · `pages/space/Approval.tsx`): 기안서(029) · 품의서 · 지출결의서 · 휴가신청서. 왼쪽 메뉴는 전자결재 한 줄만, 문서작성은 전자결재 페이지의 버튼 → 양식 고르기(사용자 지정). `approvals` · `approval_steps` 는 읽기만 열려 있고 쓰기는 전부 DB 함수(`approval_save` · `approval_act` · `approval_withdraw` · `approval_delete`). 전결 권한은 관리자가 줌, 대결은 기간제. 도장은 본인만 등록(`profiles.stamp_path`), 결재 당시 도장이 문서에 남음. 파일은 프로젝트 버킷의 `approval/` · `stamp/` (공용공간 버킷은 모두가 읽으므로 금지)
- 클라우드(`pages/space/Cloud.tsx`, 025, 사용자 지정): 자료실(홍보 · 카탈로그 · 기술 · 완료된 결재문서) / 프로젝트(년도 › 프로젝트) / 회계 · 세무(매입 · 매출). 원래 자료를 폴더로 보여 줄 뿐 복사하지 않음. 새로 저장하는 것은 `cloud_files`(프로젝트 기타 자료 · 회계/세무)뿐. 회계/세무는 같은 회사 부서 '관리팀' · 직책/직급 '대표이사'만(`gm.can_finance`), 관리자라도 해당 없으면 안 보임. 메뉴 주소는 `?at=library|project|finance`
- 공용공간 대시보드(사용자 지정): 달력(일정 화면 `Calendar.tsx` 그대로) 크게 → 다가오는 일정 · 최신 글 · 새 자료. 양식은 넣지 않음(자료실 › 양식함)
- 인사정보(`pages/Me.tsx`) 탭 4개(사용자 지정): 내 정보(도장) · 내 문서함 · 내 연차 정보 · 기타 정보(`?tab=etc`: 재직증명서 · 앱 알림 · 비밀번호). 연차는 `lib/leave.ts`(근로기준법), 기준은 회사마다 고름(`companies.leave_basis` 입사일 · 회계연도, 회사 관리), 사용은 승인된 휴가신청서 합계 + 관리자가 넣은 이전 사용일수(`profiles.leave_used_days` · `leave_used_on`, 024). 입사일은 본인이 한 번만 넣고 이후 관리자만(023)
- 서류 글자 인식(`api/ocr/routes.mjs` · `web/src/lib/ocr.ts`): 명함 · 차량등록증 · 보험증권 · 정비내역서 → 회사가 고른 AI로 읽어 입력칸만 채움(저장은 사람이 확인 뒤). AI 설정이 없으면 직접 입력으로 안내. 차량 서류 원본은 `vehicle_files`(026, 버킷 `vehicle/{회사}/`)
- AI 설정(`pages/admin/AiSettings.tsx` · `api/ai/`, 027): 회사 관리자가 Claude · Gemini · ChatGPT 중 골라 API 키를 넣음. AI 호출은 모두 `api/ai/client.mjs` 의 `ask(await aiFor(company_id), …)` 로. 키는 서비스 키로 암호화(서비스 키를 바꾸면 다시 입력), 화면에는 끝 4자리만. 설정이 없으면 `.env` 의 `ANTHROPIC_API_KEY`
- 업무일지(`pages/space/WorkLog.tsx` · `work_logs`, 028): 지금은 기본 양식(오늘 한 일 · 내일 할 일 · 특이사항)이고, 회사 양식은 상담 뒤 맞춤(내용은 `body` jsonb). 작성 중은 본인만, 제출하면 회사 관리자 · 대표이사도 봄
- 거래처 연락처(`partners`) · 법인차량관리(`vehicles`, 정비항목은 `vehicle_services`): 021. 같은 회사 사용자는 보기, 관리자 · 본사 직원은 등록 · 수정
- 라이선스 보기 = 관리자, 라이선스 할당(파일 올리기) = 시스템 관리자만 (API도 막음). 할당 = 워크니움이 고객사에게 주는 라이선스 (직원별 권한 아님, 사용자 확인 2026-12-15)

- 회사 정보 · 확인 필요 항목은 docs/01_회사정보.md, 펜타드에서 가져온 범위는 docs/02_펜타드기능_반영.md. 확인 안 된 정보(대표자, 주소, 단가, 관급/사급)를 확정된 것처럼 넣지 말 것
- 회사가 3곳이라 펜타드 코드를 가져올 때 '다른 회사' 자료의 버튼 · 저장이 막히는지 꼭 확인 (펜타드는 1곳)
- 시험: `cd tests && npm test` (권한), `npm run test:ai`, `npm run test:upgrade` (자료가 있는 DB에 올리기)

## 다음 단계 후보
완료: ④ 내역서 · ⑨ 노무비 · ⑩ 회의록 · 공용공간 · 사진 앱(/photos) · 제품 · 실적(/products) · 앱 푸시(api/push, gm.notifications → 5초 폴링).
완료(계속): 라이선스(licensing/server = WORKNIUM 쪽, api/license = 고객 쪽, 011 DB 잠금, scripts/release.sh).
완료(11월): 참고 현장(RefSites, 발주처 기준) · 워크니움 공지 팝업(라이선스 서버 db.notices → /lic/v1/notices → api/notices/sync.mjs 10분 → gm.vendor_notices → lib/notices.tsx).
진행 중(11.18~): WORKNIUM 적산(naeyuk) 이식 — 엔진은 `web/src/lib/estimate/`(naeyuk/src/engine 그대로 복사, 직접 고치지 말 것), 연결은 `web/src/lib/boqSheet.ts`(엑셀 항목 → 엔진 트리, 검산). ④ 내역서 안 탭 완료 = 한눈에 · 내역서 · 원가계산서 · 일위대가·단가(`BoqBasis.tsx` + `lib/boqBasis.ts`: /api/boq/refs 자료로 내역 → 목록 → 호표 → 노임·자재 연결, 호표 엔진 검산 — 읽기 전용). 차수(`BoqPhase.tsx`) · 기성(`BoqRounds.tsx`) 완료 — `lib/boqProgress.ts`(엔진 splitByRatio · phaseSheet · progressSheet), DB `013_boq_phase_progress.sql`(boq_phases · boq_rounds · boq_work_links, 확정 회차는 트리거로 잠금, 관리자만 확정 취소). 기준 = 마지막 준공내역서, 없으면 마지막 도급내역서. 기성금은 도급액 × 금회 직접공사비 비율(요율이 엑셀에만 있어서). 설계변경 연결 완료(api/boq/routes.mjs carryOver: 변경 확정 → 작성 중 기성 · 차수 배분 · 공종 연결을 새 준공내역서로, 공종명·규격·단위로 행 짝짓기). 하도급(`BoqSub.tsx` + `lib/boqCost.ts`, DB 014 boq_subs) 완료 — 요율은 기준 내역서 원가계산서에서 거꾸로 읽음(inferRates, 엔진 공식으로 엑셀 금액 재현), 계산 순서는 엔진 buildSubcontract와 같음, 업체는 이름으로 연결(project_subcontracts는 저장 때 다시 만들어짐), 대상 대비 82% 경고. 엑셀 내려받기 완료(`lib/boqXlsx.ts` 표 → `POST /api/boq/sheet-xlsx`(`api/boq/sheetXlsx.mjs`, 수식은 TRUNC·SUBTOTAL·SUM·칸 주소만 허용), 금액은 비목별 TRUNC 수식 · 공종은 SUBTOTAL). 기성금 · 차수 계약 금액 = 원가계산서 방식(inferRates 요율, 요율 검산이 도급액과 다르면 비율 방식으로 대신). 현장 앱 보내기 완료(`BoqApp.tsx` 한눈에 카드, DB 015 boq_app_targets — 시스템 관리자만 잇기 · 한 앱에 한 공사, `POST /api/boq/publish-app` → public.docs col='boq' id='current', 공릉천교 앱 www/nae.html 이 읽음). 노임 일괄 갱신 완료(`api/boq/wage.mjs` + `POST /api/boq/wage-update`, 일위대가 · 단가 › 노임의 WagePanel: 설계내역서 노임 칸(값인 칸만)을 바꿔 Evaluator로 다시 계산 → patchWorkbook으로 새 설계내역서 버전, 원본 그대로). 노임 일괄 갱신(엑셀 쓰기)은 아직. 시안: https://claude.ai/artifact/BWu1WCpWSxQ4EjprRdUBba
남은 것: 메신저(설계만), 위치별 구조화 AI(Claude API). (CALS 공고 메뉴는 제외하기로 함 — 사이트가 자동 수집을 막음)
