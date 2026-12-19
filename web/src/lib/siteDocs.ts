/** ⑤ 공사서류: 단계별 제출 서류 목록 (사용자가 준 표 그대로, 2026-12-19)
 *  k 는 DB에 저장되는 키(documents.item · site_doc_checks.item) — 이름은 고쳐도 k 는 바꾸지 말 것 */
export type Item = {
  k: string; name: string;
  hint?: string[];
  kids?: Item[];
  head?: boolean;                 // 제목 줄 (자기 파일 없이 아래 서류만 셈)
  same?: string;                  // 같은 서류를 이미 올린 곳의 키
  contract?: string;              // ② 설계·계약서류에 올린 계약서 구분
  link?: [string, string];        // 프로젝트 안에서 만드는 곳: [주소, 이름]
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
  { k: 'subcon', name: '하도급 계약', folder: '하도급 계약', items: [{ k: 'subcon.contract', name: '하도급 계약서', contract: '하도급계약서' }] },
  { k: 'subnote', name: '하도급 통보', folder: '하도급 통보', items: [
    { k: 'subnote.letter', name: '0. 공문' },
    { k: 'subnote.form', name: '1. 하도급 통보서' },
    { k: 'subnote.compare', name: '2. 원하도급 대비내역서', link: ['boq?v=sub', '내역서 › 하도급'] },
    { k: 'subnote.contract', name: '3. 하도급 계약서', same: 'subcon.contract', contract: '하도급계약서' },
    { k: 'subnote.boq', name: '4. 하도급 내역서', link: ['boq?v=sub', '내역서 › 하도급'] },
    { k: 'subnote.start', name: '5. 하도급 착공신고서' }] },
  { k: 'workplan', name: '시공계획서', folder: '시공계획서', items: [{ k: 'workplan.doc', name: '시공계획서' }] },
  { k: 'material', name: '자재공급원 승인원', folder: '자재공급원 승인원', items: [{ k: 'material.doc', name: '자재공급원 승인원' }] },
  { k: 'review', name: '설계도서 검토 결과 보고', folder: '설계도서 검토 결과 보고', items: [
    { k: 'review.letter', name: '1. 공문' },
    { k: 'review.report', name: '2. 실정보고서' },
    { k: 'review.boq', name: '3. 변경내역서', link: ['boq', '내역서'] },
    { k: 'review.drawing', name: '4. 변경도면' }] },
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
];
/** 목록 없이 파일만 모으는 폴더 (예전부터 쓰던 이름 그대로) */
export const FREE = ['기성 서류', '안전 · 품질', '발주처 공문', '기타'];

/** 화면에 나오는 순서대로 한 줄씩 */
export const flat = (s: Stage): { it: Item; kid: boolean }[] => s.items.flatMap((it) => [{ it, kid: false }, ...(it.kids || []).map((x) => ({ it: x, kid: true }))]);

export type Status = 'file' | 'same' | 'ready' | 'na' | 'need';
type Doc = { category: string; subcategory: string | null; item: string | null };

/** 같은 서류를 다른 곳에 이미 올렸으면 그 파일들 */
export const sharedFiles = <D extends Doc>(it: Item, docs: D[]): D[] => docs.filter((d) =>
  (d.category === 'construction' && !!it.same && d.item === it.same) || (d.category === 'contract' && !!it.contract && d.subcategory === it.contract));

/** 윗 서류(선임계 등)가 해당 없음이면 딸린 증명서도 해당 없음 */
export const parentOff = (it: Item, checks: Record<string, string>) => checks[it.k.slice(0, it.k.lastIndexOf('.'))] === 'na';

export function statusOf(it: Item, docs: Doc[], checks: Record<string, string>): Status {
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
