import { sb, q } from './supabase';

/** 공사서류: 단계별 제출 서류 목록 (사용자가 준 표 그대로, 2026-12-19). 하도급 변경통보 · 도로공사 신고 · 시공 중 서류 · 안전보건 서류 · 설계변경 · 기성검사원 · 하자보수 · 점검 용역 은 현장 서류철을 보고 더한 단계
 *  k 는 DB에 저장되는 키(documents.item · site_doc_checks.item) — 이름은 고쳐도 k 는 바꾸지 말 것 */
export type Item = {
  k: string; name: string;
  hint?: string[];
  kids?: Item[];
  head?: boolean;                 // 제목 줄 (자기 파일 없이 아래 서류만 셈)
  same?: string;                  // 같은 서류를 이미 올린 곳의 키
  contract?: string;              // 설계 · 계약서류에 올린 계약서 구분
  link?: [string, string];        // 프로젝트 안에서 만드는 곳: [주소, 이름]
  added?: boolean;                // 이 프로젝트에 추가한 서류
};
export type Stage = { k: string; name: string; folder: string; items: Item[] };

const BOQ = '총괄내역서 / 내역서 / 원가계산서 순서';
const person = (k: string, name: string): Item => ({ k, name, kids: [
  { k: k + '.work', name: '재직증명서' }, { k: k + '.career', name: '건설기술인 협회 경력증명서' }, { k: k + '.cert', name: '자격증 사본' }] });

export const STAGES: Stage[] = [
  { k: 'basic', name: '기본서류', folder: '기본서류', items: [
    { k: 'basic.contract', name: '계약서', contract: '도급계약서' },
    { k: 'basic.biz', name: '사업자등록증' },
    { k: 'basic.bank', name: '통장사본' },
    { k: 'basic.license', name: '건설업등록증' },
    { k: 'basic.seal', name: '사용인감도장' }] },
  { k: 'start', name: '착공계', folder: '착공 서류', items: [
    { k: 'start.letter', name: '0. 공문' },
    { k: 'start.report', name: '1. 착공신고서' },
    person('start.manager', '2. 현장대리인 선임계'),
    person('start.safety', '3. 안전관리자 선임계'),
    person('start.quality', '4. 품질관리자 선임계'),
    { k: 'start.schedule', name: '5. 예정공정표' },
    { k: 'start.input', name: '6. 동원인력 및 장비 투입계획' },
    { k: 'start.boq', name: '7. 착공내역서', hint: [BOQ], link: ['boq', '내역서'] },
    { k: 'start.safeplan', name: '8. 안전관리계획서', hint: ['안전관리비 사용계획서 포함'] },
    { k: 'start.envplan', name: '9. 환경관리 계획서', hint: ['환경관리비 사용계획서 포함'] },
    { k: 'start.qualplan', name: '10. 품질시험 계획서' },
    { k: 'start.direct', name: '11. 직접시공계획서', hint: ['착공계 제출시: 공문, 내역서, 예정공정표 생략', '별도제출시 (계약일로부터 30일 이내): 공문, 내역서, 예정공정표 포함'] },
    { k: 'start.machine', name: '12. 현장별 건설기계대여보증서' },
    { k: 'start.license', name: '13. 건설업 등록증 사본', same: 'basic.license' },
    { k: 'start.licbook', name: '14. 건설업 등록수첩 사본' },
    { k: 'start.capacity', name: '15. 시공능력평가확인서' },
    { k: 'start.contract', name: '16. 계약서 사본', same: 'basic.contract', contract: '도급계약서' },
    { k: 'start.photo', name: '17. 착공전 사진대지' }] },
  { k: 'advance', name: '선급금신청서', folder: '선급금 서류', items: [
    { k: 'advance.letter', name: '0. 공문' },
    { k: 'advance.form', name: '1. 선급금 신청서' },
    { k: 'advance.ins2', name: '2. 건강, 연금 보험료 완납증명서(회사)' },
    { k: 'advance.ins4', name: '3. 4대보험 완납증명서(건강 및 연금 보험료 체크된것)' }] },
  { k: 'subok', name: '하도급사전승인', folder: '하도급사전승인', items: [
    { k: 'subok.letter', name: '0. 공문' },
    { k: 'subok.form', name: '1. 하도급 사전승인 요청서' },
    { k: 'subok.reason', name: '2. 동종업계 하도급 사유서' },
    { k: 'subok.compare', name: '3. 원하도 대비내역서', link: ['boq?v=sub', '내역서 › 하도급'] },
    { k: 'subok.boq', name: '4. 하도급내역서', link: ['boq?v=sub', '내역서 › 하도급'] },
    { k: 'subok.license', name: '5. 건설업등록증(원도급, 하도급)' },
    { k: 'subok.capacity', name: '6. 시공능력평가서(원도급, 하도급)' },
    { k: 'subok.patent', name: '7. 특허증, 특허등록 원부' },
    { k: 'subok.bond', name: '8. 하도급대금지급보증서(직불합의서)', hint: ['논산국토관리사무소: 하도급대금직불합의서 불가'] }] },
  { k: 'subcon', name: '하도급 계약', folder: '하도급 계약', items: [
    { k: 'subcon.contract', name: '1. 하도급 계약서', contract: '하도급계약서' },
    { k: 'subcon.boq', name: '2. 하도급 내역서', hint: ['하도급사에 주는 계약용 내역서. 도급 단가와 하도급률은 나오지 않음'], link: ['boq?v=sub', '내역서 › 하도급'] }] },
  { k: 'subnote', name: '하도급 통보', folder: '하도급 통보', items: [
    { k: 'subnote.letter', name: '0. 공문' },
    { k: 'subnote.form', name: '1. 하도급 통보서' },
    { k: 'subnote.compare', name: '2. 원하도급 대비내역서', link: ['boq?v=sub', '내역서 › 하도급'] },
    { k: 'subnote.contract', name: '3. 하도급 계약서', same: 'subcon.contract', contract: '하도급계약서' },
    { k: 'subnote.boq', name: '4. 하도급 내역서', link: ['boq?v=sub', '내역서 › 하도급'] },
    { k: 'subnote.start', name: '5. 하도급 착공신고서' },
    { k: 'subnote.direct', name: '6. 직접시공계획서', hint: ['착공계에 이미 냈으면 하도급을 넣어 변경으로 제출'] },
    { k: 'subnote.dirboq', name: '7. 직접시공내역서', hint: ['직접시공계획서에 붙임'], link: ['boq?v=sub', '내역서 › 하도급'] }] },
  { k: 'subchg', name: '하도급 변경통보', folder: '하도급 변경통보', items: [
    { k: 'subchg.letter', name: '0. 공문' },
    { k: 'subchg.form', name: '1. 하도급 통보서(변경)' },
    { k: 'subchg.compare', name: '2. 변경 원하도급 대비내역서', link: ['boq?v=sub', '내역서 › 하도급'] },
    { k: 'subchg.contract', name: '3. 하도급 변경계약서' },
    { k: 'subchg.boq', name: '4. 변경 하도급 내역서', link: ['boq?v=sub', '내역서 › 하도급'] },
    { k: 'subchg.direct', name: '5. 하도급대금 직접지급 합의서(변경)', hint: ['발주처에 따라 지급보증서로 대신'] }] },
  { k: 'road', name: '도로공사 신고', folder: '도로공사 신고', items: [
    { k: 'road.form', name: '1. 도로공사 신고서', hint: ['관할 경찰서에 제출'] },
    { k: 'road.traffic', name: '2. 공사구간 교통관리 계획' },
    { k: 'road.map', name: '3. 위치도 및 교통시설 설치 도면' },
    { k: 'road.contract', name: '4. 계약서 사본 또는 도로점용 허가증', same: 'basic.contract', contract: '도급계약서' },
    { k: 'road.done', name: '5. 도로공사 신고확인서', hint: ['신고한 뒤 경찰서에서 받은 것'] }] },
  { k: 'workplan', name: '시공계획서', folder: '시공계획서', items: [{ k: 'workplan.doc', name: '시공계획서' }] },
  { k: 'material', name: '자재공급원 승인원', folder: '자재공급원 승인원', items: [{ k: 'material.doc', name: '자재공급원 승인원' }] },
  { k: 'review', name: '설계도서 검토 결과 보고', folder: '설계도서 검토 결과 보고', items: [
    { k: 'review.letter', name: '1. 공문' },
    { k: 'review.report', name: '2. 실정보고서' },
    { k: 'review.boq', name: '3. 변경내역서', link: ['boq', '내역서'] },
    { k: 'review.drawing', name: '4. 변경도면' }] },
  { k: 'work', name: '시공 중 서류', folder: '시공 중 서류', items: [
    { k: 'work.daily', name: '1. 작업일보' },
    { k: 'work.tbm', name: '2. TBM 일지' },
    { k: 'work.risk', name: '3. 위험성평가표' },
    { k: 'work.permit', name: '4. 위험공종 작업허가서' },
    { k: 'work.plan', name: '5. 작업계획서' },
    { k: 'work.check', name: '6. 검측요청서' },
    { k: 'work.gov', name: '7. 관급자재 구매요청서' },
    { k: 'work.weekly', name: '8. 주간 공정보고' },
    { k: 'work.ppe', name: '9. 개인보호구 지급대장' },
    { k: 'work.seal', name: '10. 시료봉인지' }] },
  { k: 'safety', name: '안전보건 서류', folder: '안전보건 서류', items: [
    { k: 'safety.org', name: '1. 안전보건 조직도 및 비상연락망' },
    { k: 'safety.riskplan', name: '2. 위험성평가 실시계획서' },
    { k: 'safety.edu', name: '3. 안전보건교육 일지' },
    { k: 'safety.council', name: '4. 안전보건협의체 회의록' },
    { k: 'safety.weekly', name: '5. 주간 안전점검 회의록' },
    { k: 'safety.daily', name: '6. 일일 안전점검표' },
    { k: 'safety.signal', name: '7. 건설장비 신호수 작업대장' },
    { k: 'safety.heat', name: '8. 온열질환 예방 점검표' },
    { k: 'safety.season', name: '9. 계절별 안전점검표', hint: ['해빙기 · 우기 · 동절기'] },
    { k: 'safety.accident', name: '10. 공사사고 보고서', hint: ['사고가 났을 때만'] }] },
  { k: 'change', name: '설계변경', folder: '설계변경', items: [
    { k: 'change.letter', name: '0. 공문' },
    { k: 'change.reason', name: '1. 설계변경 사유서' },
    { k: 'change.boq', name: '2. 변경내역서', hint: [BOQ], link: ['boq', '내역서'] },
    { k: 'change.qty', name: '3. 변경수량산출서' },
    { k: 'change.drawing', name: '4. 변경도면' },
    { k: 'change.direct', name: '5. 변경 직접시공계획서' },
    { k: 'change.contract', name: '6. 변경계약서' }] },
  { k: 'interim', name: '기성검사원', folder: '기성 서류', items: [
    { k: 'interim.letter', name: '0. 공문' },
    { k: 'interim.form', name: '1. 기성검사원' },
    { k: 'interim.boq', name: '2. 기성내역서', link: ['boq', '내역서'] },
    { k: 'interim.photo', name: '3. 기성사진대지' },
    { k: 'interim.labor', name: '4. 노무비내역', link: ['labor', '노무비'] },
    { k: 'interim.bill', name: '5. 기성금 청구서' }] },
  { k: 'finish', name: '준공검사원', folder: '준공 서류', items: [
    { k: 'finish.letter', name: '0. 공문' },
    { k: 'finish.qty', name: '1. 물량확인서' },
    { k: 'finish.agree', name: '2. 약정서' },
    { k: 'finish.boq', name: '3. 준공내역서', hint: ['최종변경 내역서 (직인+간인)', BOQ], link: ['boq', '내역서'] },
    { k: 'finish.ins', name: '4. 보험료 정산확인서', head: true, kids: [
      { k: 'finish.ins.social', name: '산재, 고용, 건강, 연금, 노인장기요양' },
      { k: 'finish.ins.retire', name: '퇴직공제부금' },
      { k: 'finish.ins.safety', name: '산업안전보건관리비, 환경관리비' },
      { k: 'finish.ins.subbond', name: '하도급대금지급보증수수료' },
      { k: 'finish.ins.machine', name: '현장별 건설기계 대여보증서 발급액' }] },
    { k: 'finish.material', name: '5. 주요자재수불부', kids: [{ k: 'finish.material.invoice', name: '자재송장' }] },
    { k: 'finish.measure', name: '6. 검측내역' },
    { k: 'finish.quality', name: '7. 품질시험 총괄표' },
    { k: 'finish.waste', name: '8. 폐기물 관리대장' },
    { k: 'finish.photo', name: '9. 준공사진대지' }] },
  { k: 'pay', name: '준공금 청구서', folder: '준공금 청구 서류', items: [
    { k: 'pay.form', name: '1. 준공금 청구서', hint: ['원, 하도 도장 필요'] },
    { k: 'pay.bank', name: '2. 통장사본', head: true, kids: [
      { k: 'pay.bank.prime', name: '원도급 하도급지킴이 고정, 노무비' },
      { k: 'pay.bank.sub', name: '하도급 하도급지킴이 고정, 노무비' }] },
    { k: 'pay.labor', name: '3. 노무비내역', link: ['labor', '노무비'] },
    { k: 'pay.ins2', name: '4. 원도급 건강, 연금 완납증명서', kids: [{ k: 'pay.ins4', name: '4대보험 완납증명서' }] },
    { k: 'pay.bond', name: '5. 하도급대금 지급보증서' }] },
  { k: 'defect', name: '하자보수', folder: '하자보수 서류', items: [
    { k: 'defect.letter', name: '0. 공문' },
    { k: 'defect.start', name: '1. 하자보수 착공계' },
    { k: 'defect.agent', name: '2. 하자보수 현장대리인계' },
    { k: 'defect.before', name: '3. 하자 부위 사진대지' },
    { k: 'defect.finish', name: '4. 하자보수 준공계' },
    { k: 'defect.photo', name: '5. 하자보수 전 · 중 · 후 사진대지' },
    { k: 'defect.confirm', name: '6. 하자보수 완료확인서' }] },
  { k: 'service', name: '점검 · 진단 용역', folder: '용역 서류', items: [
    { k: 'service.letter', name: '0. 공문' },
    { k: 'service.start', name: '1. 착수계' },
    { k: 'service.lead', name: '2. 책임기술자 지정신고서' },
    { k: 'service.team', name: '3. 참여기술자 명단' },
    { k: 'service.secure', name: '4. 보안각서' },
    { k: 'service.schedule', name: '5. 예정공정표' },
    { k: 'service.plan', name: '6. 과업수행계획서' },
    { k: 'service.review', name: '7. 사전검토보고서' },
    { k: 'service.report', name: '8. 점검 · 진단 보고서' },
    { k: 'service.finish', name: '9. 완료계' },
    { k: 'service.bill', name: '10. 용역대금 청구서' }] },
];
/** 목록 없이 파일만 모으는 폴더 (예전부터 쓰던 이름 그대로) */
export const FREE = ['안전 · 품질', '발주처 공문', '기타'];

/** 발주처 · 현장에 따라 필요한 서류: 프로젝트마다 '서류 추가'에서 켬. 양식은 lib/forms (templates.ts · drafts.ts), 양식이 없는 것은 파일만 올림 (k 는 DB 키라 바꾸지 말 것) */
export const EXTRA: Record<string, [string, string][]> = { start: [
  ['start.x_seal', '사용인감계'], ['start.x_secure', '보안서약서'], ['start.x_clean', '청렴계약 이행서약서'], ['start.x_wage', '적정임금 지급 이행각서'], ['start.x_safe', '안전관리각서'],
  ['start.x_health', '안전보건관리 준수 서약서'], ['start.x_limit', '수의계약 체결 제한 여부 확인서'], ['start.x_sound', '부실공사 근절 서약서'], ['start.x_labor', '노무비 구분관리 합의서'],
  ['start.x_pact', '수의계약 각서'], ['start.x_duty', '안전 · 보건 확보의무 이행서약서'], ['start.x_agent', '현장대리인 변경 신고서'], ['start.x_traffic', '교통처리계획서'], ['start.x_keeper', '하도급지킴이 이용확약서'], ['start.x_insured', '고용 · 산재보험 가입증명원'],
    ['start.x_chief', '안전보건관리책임자 선임계'], ['start.x_techman', '현장기술자 지정신고서'], ['start.x_twice', '현장대리인 중복배치 승낙서'], ['start.x_qcchange', '품질관리자 변경 신고서'], ['start.x_roster', '공사 참여자 실명부'], ['start.x_before', '착공전 사전조사 보고서'], ['start.x_payoath', '임금 및 건설기계 임대료 지불 서약서'], ['start.x_workoath', '근로조건 이행확약서'], ['start.x_rules', '안전수칙 이행각서'], ['start.x_blame', '책임시공각서'], ['start.x_nowage', '노무비 구분관리 적용 제외 신청서'], ['start.x_list', '착공서류 제출목록'], ['start.x_bond', '계약보증서'], ['start.x_accident', '근로자재해보장보험 증권'], ['start.x_retire', '퇴직공제 가입증명'], ['start.x_stamp', '수입인지 · 지역개발채권 매입필증'], ['start.x_waste', '건설폐기물 처리계획 신고필증']],
  advance: [['advance.x_bond', '선급금 보증서'], ['advance.x_use', '선급금 사용 정산내역서'],
    ['advance.x_split', '선금 분배계획서'], ['advance.x_sub', '하도급 선금신청서']],
  subok: [['subok.x_unfair', '하도급 부당특약 부존재 확인서'], ['subok.x_status', '경영상태 확인서'], ['subok.x_patent', '특허(신기술) 사용협약서'],
    ['subok.x_poa', '특허권리 위임장'], ['subok.x_rating', '신용평가등급 확인서'], ['subok.x_penalty', '제재처분 확인서'], ['subok.x_small', '중소기업 확인서'], ['subok.x_record', '시공실적증명서']],
  subnote: [['subnote.x_direct', '하도급대금 직접지급 합의서'], ['subnote.x_unfair', '하도급 부당특약 부존재 확인서'], ['subnote.x_agree', '약정서'], ['subnote.x_bond', '계약보증서'], ['subnote.x_biz', '하도급사 사업자등록증'], ['subnote.x_license', '하도급사 건설업등록증 · 수첩'], ['subnote.x_corp', '등기사항전부증명서'], ['subnote.x_seal', '사용인감계 · 인감증명서'], ['subnote.x_tax', '국세 · 지방세 납세증명서'], ['subnote.x_ins', '4대보험 완납증명서'], ['subnote.x_patent', '특허증 · 특허등록원부'], ['subnote.x_career', '현장대리인 경력증명서'], ['subnote.x_plans', '안전 · 환경 · 품질 계획서'], ['subnote.x_schedule', '하도급 예정공정표 · 투입계획']],
  material: [['material.x_kinds', '자재별 시험성적서 · 인증서'], ['material.x_compare', '시험성과 대비표'],
    ['material.x_status', '자재공급원 승인 현황'], ['material.x_release', '관급자재 출고요청서'], ['material.x_inspect', '관급자재 검수조서'], ['material.x_delivery', '관급자재 납품확인서'], ['material.x_askcheck', '자재 검수요청서'], ['material.x_factory', '공장검수 보고서'], ['material.x_quality', '품질보증각서'], ['material.x_split', '분할납품요구서'], ['material.x_invoice', '자재 송장 · 인수증'], ['material.x_plant', '공장등록증 · KS 인증서'], ['material.x_record', '납품실적증명서']],
  review: [['review.x_check', '설계도서 검토보고서'], ['review.x_qty', '변경수량산출서'], ['review.x_photo', '현장조사 사진대지'],
    ['review.x_survey', '시공측량 결과보고서'], ['review.x_list', '실정보고 현황'], ['review.x_method', '공법비교표'], ['review.x_propose', '특정공법 심의 · 기술제안서'], ['review.x_opinion', '검토의견서(기술사 · 감리)']],
  work: [['work.x_holiday', '주말 · 휴일 작업계획서'], ['work.x_machine', '차량계 건설기계 작업계획서'], ['work.x_test', '품질시험 성적서'], ['work.x_photo', '자재반입 · 시공 사진대지'],
    ['work.x_order', '작업지시서'], ['work.x_monthly', '월간 공정보고'], ['work.x_testask', '품질검사 의뢰서'], ['work.x_concrete', '구조물별 콘크리트 타설현황'], ['work.x_checklist', '검측 체크리스트'], ['work.x_men', '근로자 사역내역서'], ['work.x_gear', '건설기계 사용내역서'], ['work.x_jack', '유압잭 시험성적서'], ['work.x_csi', '건설공사 안전관리 종합정보망(CSI) 등록 자료']],
  change: [['change.x_stop', '공사 일시중지 요청서'], ['change.x_restart', '재착공신고서'], ['change.x_extend', '준공기한 연기원'], ['change.x_price', '견적서 등 단가 근거'],
    ['change.x_summary', '설계변경 요약서'], ['change.x_unstop', '공사 일시중지 해제 요청서'], ['change.x_bond', '변경 계약보증서']],
  finish: [['finish.x_done', '준공계'], ['finish.x_request', '준공검사원'], ['finish.x_settle', '준공 정산합의서'], ['finish.x_drawing', '준공도면'], ['finish.x_qty', '준공수량산출서'], ['finish.x_safecost', '산업안전보건관리비 사용내역서'], ['finish.x_envcost', '환경보전비 사용내역서'], ['finish.x_points', '안전시공관리 점검총괄표'], ['finish.x_gov', '관급자재 수불부'], ['finish.x_left', '발생품(잉여자재) 정리부'], ['finish.x_bond', '하자보증 이행증권 현황'], ['finish.x_repair', '하자보증 이행각서'], ['finish.x_tax', '국세 · 지방세 납세증명서'], ['finish.x_keeper', '하도급지킴이 사용 현황'], ['finish.x_list', '준공서류 제출목록'],
    ['finish.x_pre', '예비준공검사 지적사항 조치 보고'], ['finish.x_summary', '준공 요약서'], ['finish.x_direct', '직접시공 준수 여부 확인결과 보고'], ['finish.x_matuse', '주요자재 사용조서'], ['finish.x_term', '하자보증 이행기간 확약서'], ['finish.x_subdone', '하도급 준공계'], ['finish.x_subboq', '하도급 준공정산내역서'], ['finish.x_hidden', '매몰부 검측대장 · 사진대지'], ['finish.x_certs', '시험성적서 모음'], ['finish.x_wastecert', '폐기물 처리확인서 · 계량증명서'], ['finish.x_insbond', '하자보수보증서'], ['finish.x_fms', '시설물 관리대장'], ['finish.x_plan', '준공검사 수행계획서(감리)'], ['finish.x_result', '준공검사 결과보고 · 조서(감리)'], ['finish.x_newtech', '신기술 · 특허 활용실적증명서']],
  road: [['road.x_block', '교통통제 계획서'], ['road.x_vms', 'VMS 문구 표출 요청서'], ['road.x_buried', '지장물(매설물) 확인 요청 공문'], ['road.x_rail', '철도보호지구 행위신고서'], ['road.x_railplan', '선로작업계획서 · 협의서'], ['road.x_river', '하천 · 도로 점용허가서']],
  workplan: [['workplan.x_struct', '구조계산서 · 구조검토서'], ['workplan.x_scaffold', '비계 · 공중비계 도면'], ['workplan.x_spec', '공법 특별시방서'], ['workplan.x_preset', '신축이음 프리셋팅표']],
  safety: [['safety.x_heavy', '중량물 취급 작업계획서'], ['safety.x_board', '위험공종 안전실명제 안내'], ['safety.x_coach', '기술지도 계약서'], ['safety.x_coached', '기술지도 결과보고서'], ['safety.x_hazard', '유해위험방지계획서'], ['safety.x_level', '안전보건수준 평가표'], ['safety.x_scaffold', '비계 안전점검표'], ['safety.x_gear', '장비 등록증 · 검사증 · 보험증'], ['safety.x_photo', '안전시설 · 교육 사진대지'], ['safety.x_injury', '산업재해조사표']],
  interim: [['interim.x_payplan', '기성지불계획서'], ['interim.x_account', '임금계좌 신고서'], ['interim.x_sub', '하도급 기성검사원 · 내역서'], ['interim.x_contract', '근로계약서'], ['interim.x_tax', '전자세금계산서']],
  pay: [['pay.x_transfer', '계좌입금의뢰서'], ['pay.x_tax', '전자세금계산서'], ['pay.x_paid', '노무비 이체확인증'], ['pay.x_gear', '건설기계 대여대금 영수증'], ['pay.x_retire', '퇴직공제부금 납부확인서'], ['pay.x_record', '공사실적증명서']],
  defect: [['defect.x_plan', '하자보수 계획서'], ['defect.x_request', '하자보수 요청 공문(발주처)']],
  service: [['service.x_order', '과업지시서'], ['service.x_career', '경력증명서 · 교육수료증'], ['service.x_survey', '외관조사망도'], ['service.x_test', '시험 · 측정 성적서'], ['service.x_fms', '시설물 관리대장'], ['service.x_safety', '안전관리 계획서']] };
export type Added = { item: string; stage: string; name: string };
/** 서류현황에 새로 만든 항목(예: 동절기 양생계획서). 새 단계 글자 + '.doc' 한 줄이 그 이름이고, 세부 서류를 더하면 같은 단계에 붙음 */
export const isOwn = (stage: string) => !STAGES.some((s) => s.k === stage);
export const ownMain = (stage: string) => stage + '.doc';
export const newStage = (name: string): Added => { const k = 'z' + [...crypto.getRandomValues(new Uint8Array(9))].map((n) => String.fromCharCode(97 + (n % 26))).join(''); return { item: ownMain(k), stage: k, name }; };
/** 기본 목록 뒤에 이 프로젝트에서 추가한 서류를 붙임. 번호는 마지막 번호에 이어서 */
export function withAdded(added: Added[]): Stage[] {
  const own = added.filter((a) => isOwn(a.stage) && a.item === ownMain(a.stage)).map((m): Stage => ({ k: m.stage, name: m.name, folder: m.name, items: added.filter((a) => a.stage === m.stage).map((a) => ({ k: a.item, name: a.name, added: true })) }));
  return [...STAGES.map((s) => {
    const mine = added.filter((a) => a.stage === s.k); if (!mine.length) return s;
    const last = Number(s.items[s.items.length - 1].name.match(/^(\d+)\./)?.[1] ?? NaN);
    return { ...s, items: [...s.items, ...mine.map((a, i) => ({ k: a.item, name: (Number.isNaN(last) ? '' : `${last + 1 + i}. `) + a.name, added: true }))] };
  }), ...own];
}

/** 화면에 나오는 순서대로 한 줄씩 */
export const flat = (s: Stage): { it: Item; kid: boolean }[] => s.items.flatMap((it) => [{ it, kid: false }, ...(it.kids || []).map((x) => ({ it: x, kid: true }))]);

export type Status = 'file' | 'same' | 'ready' | 'na' | 'need';
type Doc = { category: string; subcategory: string | null; item: string | null };

/** 같은 서류를 다른 곳에 이미 올렸으면 그 파일들 */
export const sharedFiles = <D extends Doc>(it: Item, docs: D[]): D[] => docs.filter((d) =>
  (d.category === 'construction' && !!it.same && d.item === it.same) || (d.category === 'contract' && !!it.contract && d.subcategory === it.contract));

/** 안전관리자를 현장대리인이 겸임하면 site_doc_checks 에 이 열쇠로 남김. 선임계만 만들고 딸린 증명서는 현장대리인 것으로 갈음 (사용자 지정 2026-12-19) */
export const DUAL = 'start.safety.dual';
const dualKid = (k: string, checks: Record<string, string>) => checks[DUAL] === 'ready' && k.startsWith('start.safety.');
/** 윗 서류(선임계 등)가 해당 없음이거나 겸임이면 딸린 증명서도 해당 없음 */
export const parentOff = (it: Item, checks: Record<string, string>) => checks[it.k.slice(0, it.k.lastIndexOf('.'))] === 'na' || dualKid(it.k, checks);

export function statusOf(it: Item, docs: Doc[], checks: Record<string, string>): Status {
  if (dualKid(it.k, checks)) return 'na';                                        // 별도로 올려 둔 증명서가 있어도 겸임이면 빼고 셈
  if (docs.some((d) => d.category === 'construction' && d.item === it.k)) return 'file';
  if (checks[it.k] === 'na' || parentOff(it, checks)) return 'na';
  if (sharedFiles(it, docs).length) return 'same';
  return checks[it.k] === 'ready' ? 'ready' : 'need';
}
/** 단계별 준비 수. 해당 없음은 전체 수에서 뺌 */
export function countOf(s: Stage, docs: Doc[], checks: Record<string, string>) {
  if (checks[s.k] === 'na') return { done: 0, total: 0 };
  const st = flat(s).filter((x) => !x.it.head).map((x) => statusOf(x.it, docs, checks)).filter((x) => x !== 'na');
  return { done: st.filter((x) => x !== 'need').length, total: st.length };
}

/** 처음에는 착공계까지만 보이고 나머지 단계는 '서류 추가'에서 하나씩 넣음 (사용자 지정 2026-12-19). 넣은 단계는 site_doc_checks 에 '단계.on' 으로 남김.
 *  넣지 않았어도 올린 파일 · 추가한 서류 · 준비됨 표시가 있으면 보임 (자료가 가려지지 않게) */
export const FIRST = ['basic', 'start'];
export const onKey = (stage: string) => stage + '.on';
export const usedStage = (k: string, folder: string, docs: Doc[], checks: Record<string, string>, added: Added[]) =>
  docs.some((d) => d.category === 'construction' && (d.subcategory === folder || d.item?.startsWith(k + '.'))) || added.some((a) => a.stage === k) || Object.entries(checks).some(([i, v]) => v === 'ready' && i !== onKey(k) && i.startsWith(k + '.'));
export const isShown = (s: Stage, docs: Doc[], checks: Record<string, string>, added: Added[]) => FIRST.includes(s.k) || checks[onKey(s.k)] === 'ready' || usedStage(s.k, s.folder, docs, checks, added);

/** 체험 계정이 추가해 본 것: 저장하지 않고 이 화면에서만 (새로고침하면 사라짐) */
export const trial: Record<string, { added: Added[]; on: string[] }> = {};
/** 프로젝트의 서류 파일과 상태 (개요의 서류현황 · 서류 화면에서 같이 씀) */
export async function loadSiteDocs(pid: string) {
  const [docs, checks, rows] = await Promise.all([
    q<any[]>(sb.from('documents').select('*, profiles(name, username)').eq('project_id', pid).order('created_at', { ascending: false })),
    q<any[]>(sb.from('site_doc_checks').select('item, status').eq('project_id', pid)),
    q<Added[]>(sb.from('site_doc_items').select('item, stage, name').eq('project_id', pid).order('created_at'))]);
  const t = trial[pid], added = [...rows, ...(t?.added || [])], marks = Object.fromEntries([...checks.map((c) => [c.item, c.status]), ...(t?.on || []).map((k) => [onKey(k), 'ready'])]) as Record<string, string>, stages = withAdded(added);
  return { docs, added, stages, shown: stages.filter((s) => isShown(s, docs, marks, added)), checks: marks };
}
