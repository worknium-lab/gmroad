// 착공계 양식 모음. 실제 착공계의 배치와 문구를 따르되 잘못 적힌 곳(준공하였기에 등)은 바로잡음. 새 양식은 FORMS 에 하나 더하면 화면 · PDF · 한글에 모두 나옴
// 열쇠는 siteDocs.ts 의 서류 k 와 같음. 값은 site_doc_forms.data 에 들어가므로 칸 이름(k)도 바꾸지 말 것
import { auto, Block, Cell, Form, val } from './paper';
import { Common, longDate, money, Person, Role, ROLES, wide } from './common';
import { center, ceo, Ctx, DATE, day, Field, five, letter, list, p, rrn, sign, TO, Tpl } from './parts';
import { DRAFTS } from './drafts';
import { PLANS } from './plans';
import { input, schedule } from './grid';
import { MORE } from './more';
import { direct, directNote } from './law';

function appoint(role: Role): Tpl {
  const title = ROLES[role], r = title.slice(-1) === '인' ? '을' : '를';
  return { name: `${title} 선임계`, role, also: `start.${role}.work`, fields: [DATE, { k: 'body', label: '문구', type: 'area', def: () => `위 사람을 ${title}${r === '을' ? '으로' : '로'} 선정하였기에 ${title} 선임계를 제출합니다.` }],
    build: ({ c }, f) => { const m: Person = c.people[role] || {}; return { box: true, blocks: [{ t: 'title', text: `${title} 선임계`, ls: 0.22 }, { t: 'kv', lw: 112, rows: [...five(c), [`6. ${title}`, '']] },
      { t: 'kv', x: 34, lw: 82, lh: 1.65, rows: [['성명', val(wide(m.name || ''))], ['주민등록번호', rrn(m.birth)], ['주소', val(m.addr)], ['면허종목', val(m.lic)], ['등록번호', val(m.no)], ['면허일자', val(longDate(m.date))]] },
      { t: 'gap', h: 34 }, center(val(f('body')) , 26), center(val(longDate(f('date'))), 24), ...sign(c, '도급자'), { t: 'flex' }, TO(c)] }; } };
}
function work(role: Role): Tpl {
  return { name: '재직증명서', role, fields: [day(`start.${role}`), { k: 'use', label: '용도', def: () => `${ROLES[role]} 선임계 제출용` }],
    build: ({ c }, f) => { const m: Person = c.people[role] || {}; return { box: true, blocks: [{ t: 'title', text: '재직증명서', ls: 0.45 },
      { t: 'kv', lw: 112, rows: [['1. 주소', val(m.addr)], ['2. 성명', val(wide(m.name || ''))], ['3. 주민등록번호', rrn(m.birth)], ['4. 직책', val(m.rank)], ['5. 용도', val(f('use'))]] },
      { t: 'gap', h: 60 }, center('위 사람은 당사에 재직하고 있음을 증명합니다.', 60), center(val(longDate(f('date'))), 34), ...sign(c, '도급자'), { t: 'flex' }, TO(c)] }; } };
}

const report: Tpl = { name: '착공신고서', fields: [{ k: 'title', label: '제목', type: 'pick', opts: ['착공신고서', '착공계', '착수계'], def: () => '착공신고서' }, { k: 'date', label: '제출일', type: 'date', def: (x) => x.c.start },
  { k: 'body', label: '문구', type: 'area', def: (x) => { const t = x.get('start.report', 'title') || '착공신고서'; return `위와 같이 공사를 ${t === '착수계' ? '착수' : '착공'}하였기에 ${t}를 제출합니다.`; } }],
  build: ({ c }, f) => ({ box: true, blocks: [{ t: 'title', text: f('title'), ls: 0.5 }, { t: 'kv', lw: 112, rows: five(c) }, { t: 'gap', h: 70 }, center(val(f('body')), 40), center(val(longDate(f('date'))), 34), ...sign(c), { t: 'flex' }, TO(c)] }) };

/* ---------- 발주처 요구 서류 9종 ---------- */
const CORP: Field = { k: 'corp', label: '법인등록번호', def: (x) => x.c.corpNo };
const seal: Tpl = { name: '사용인감계', fields: [DATE, CORP], note: '법인인감과 사용인감은 인쇄한 뒤 직접 찍습니다.', build: ({ c }, f) => ({ box: true, blocks: [{ t: 'title', text: '사용인감계', ls: 0.45 },
  { t: 'table', w: [86, 330], size: 12, rows: [{ h: 26, cells: [{ text: '법 인 인 감', align: 'center' }, { text: `상        호 : ${val(c.company)}\n\n대 표 이 사 : ${val(c.ceo)}\n\n주        소 : ${val(c.addr)}\n\n법인등록번호 : ${val(f('corp'))}`, rs: 4 }] }, { h: 76, cells: [{ text: '' }] }, { h: 26, cells: [{ text: '사 용 인 감', align: 'center' }] }, { h: 76, cells: [{ text: '' }] }] },
  { t: 'gap', h: 28 }, p('위 인감은 회사가 사용하는 인감으로서 아래 공사의 서류(입찰, 등록, 수금, 계약, 연대보증 등)에 사용하겠으며, 이 인감 사용으로 인한 법률상의 모든 책임은 회사가 질 것을 확약하고 이에 사용인감계를 제출합니다.', { first: 12, lh: 2.1, after: 30 }),
  center(`공사명 : ${val(c.name)}`, 18), center(val(longDate(f('date'))), 26), ...sign(c), { t: 'flex' }, TO(c)] }) };

const secure: Tpl = { name: '보안서약서', fields: [DATE, CORP], build: ({ c }, f) => ({ box: true, blocks: [{ t: 'title', text: '보안서약서', ls: 0.5 },
  p(`본인은 「${val(c.name)}」 업무를 수행함에 있어 다음 사항을 서약합니다.`, { first: 12, lh: 2, after: 30 }),
  ...list([20, 16], ['1. 상기 업무와 관련한 사항에 대하여 외부에 누설 또는 무단 유출하지 않겠습니다.', '2. 사업기간 중 습득한 업무 내용에 대해서는 발주기관의 동의 없이는 어떠한 경우에도 외부기관에 제공하지 않겠습니다.', '3. 상기 사항을 위반한 경우에는 손해배상 등 모든 민·형사상 책임을 감수하겠습니다.']),
  { t: 'gap', h: 60 }, center(val(longDate(f('date'))), 40), p('위 확인인', { x: 50 }), { t: 'kv', x: 130, lw: 74, rows: [['상호', val(c.company)], ['법인등록번호', val(f('corp'))], ['대표이사', ceo(c)]] }, { t: 'flex' }, TO(c)] }) };

const L = (t: string, x = 0): Block => p(t, { size: 11, lh: 1.62, x, hang: x ? 14 : 0, after: x ? 0 : 9 });
const clean: Tpl = { name: '청렴계약 이행서약서', fields: [DATE], note: '입찰 참가 제한 기간은 발주처마다 다를 수 있습니다. 공고문과 맞는지 확인해 주세요.', build: ({ c }, f) => ({ blocks: [{ t: 'title', text: '청렴계약 이행서약서', size: 20, ls: 0.15, after: 18 },
  L(`당사는 '부패 없는 투명한 기업 경영과 공정한 행정'이 사회 발전과 국가 경쟁력에 중요한 관건이 됨을 깊이 인식하며, 국제적으로도 OECD 뇌물 방지 협약이 발효되었고 부패 기업 및 국가에 대한 제재가 강화되는 추세에 맞추어 청렴계약 취지에 적극 호응하여 ${val(c.client)}에서 시행하는 입찰, 계약에 참여함에 있어 당사 및 하도급 업체의 임직원과 대리인은`),
  L('1. 입찰 가격의 유지나 특정인의 낙찰을 위한 담합을 하거나 다른 업체와 협정, 결의, 합의하여 입찰의 자유 경쟁을 부당하게 저해하는 일체의 불공정한 행위를 하지 않겠습니다.'),
  L('이를 위반하여 경쟁 입찰에 있어서 입찰 가격을 서로 상의하여 미리 입찰 가격 협정을 주도하여 낙찰을 받은 자는 귀청에서 발주하는 입찰에 입찰 참가 자격 제한 처분을 받는 날부터 2년 동안 참가하지 않겠으며, 경쟁 입찰에 있어서 특정인의 낙찰을 위하여 담합을 주도한 자는 1년 동안 참가하지 않고, 입찰자 간에 서로 상의하여 미리 입찰 가격을 협정하거나 특정인의 낙찰을 위하여 담합하는 자는 6개월 동안 참가하지 않으며, 위와 같이 담합 등 불공정 행위를 한 사실이 드러날 경우 「독점규제 및 공정거래에 관한 법률」에 따라 공정거래위원회에 발주관서가 고발하여 과징금 등을 부과토록 하는 데 이의를 제기하지 않겠습니다.'),
  L('2. 입찰, 계약 체결, 계약 이행 과정(준공 이후도 포함)에서 관계 공무원에게 직·간접적으로 금품·향응 등(친인척 등에 대한 부정한 취업 제공 포함)의 뇌물이나 부당한 이익을 제공하지 않겠습니다. 이를 위반하였을 때에는 다음 각 호 각 목의 1에 해당하는 기간 동안 귀청 등에서 시행하는 입찰에 참가하지 않겠습니다.'),
  L('1) 입찰·낙찰·계약 체결 또는 계약 이행(준공 이후도 포함)과 관련하여', 10), L('가. 2억 원 이상의 뇌물이나 부당한 이익을 제공 : 2년', 24), L('나. 1억 원 이상 2억 원 미만의 뇌물이나 부당한 이익을 제공 : 1년', 24), L('다. 1천만 원 이상 1억 원 미만의 뇌물이나 부당한 이익을 제공 : 6개월', 24), L('라. 1천만 원 미만의 뇌물이나 부당한 이익을 제공 : 3개월', 24), { t: 'gap', h: 9 },
  L('3. 입찰, 계약 체결, 계약 이행 과정(준공 이후도 포함)과 관련하여 관계 공무원에게 직·간접적으로 금품·향응 등(친인척 등에 대한 부정한 취업 제공 포함)의 뇌물이나 부당한 이익을 제공한 사실이 드러날 경우에는 계약 체결 이전의 경우에는 낙찰자 결정 취소, 공사 착공 전에는 계약 취소, 공사 착공 이후에는 발주처에서 전체 또는 일부 계약을 해지하여도 감수하고 민·형사상 이의를 제기하지 않겠습니다.'),
  L('4. 당사의 임·직원(하도급 업체나 하도급 업체와 직·간접적으로 업무 수행하는 자를 포함)과 대리인이 관계 공무원에게 뇌물을 제공하거나 담합 등 불공정 행위를 하지 않도록 하는 업체 윤리 강령과 내부 비리 제보자에 대하여도 일체의 불이익 처분을 하지 않는 사규를 제정하도록 적극 노력하고, 제보된 위반 사항에 대하여 뇌물을 제공하거나 담합 등 불공정한 행위가 있는 것으로 판명된 경우 입찰에 참가하지 않겠습니다.'),
  L('5. 본 건 입찰, 계약 체결, 계약 이행, 준공과 관련하여 발주관서에서 시행하는 청렴계약 옴부즈맨이 요구하는 자료 제출, 서류 열람, 현장 확인 등 활동에 적극 협조하겠습니다.'),
  L('6. 본 건 관련 하도급 계약 체결 및 이행에 있어서 법령에 위반되는 하도급(일괄하도급, 무면허 하도급, 재하도급)을 하지 않겠으며 하도급자로부터 금품을 수수하거나 부당 또는 불공정한 행위를 하지 아니하겠습니다.'),
  L('위 청렴계약 이행 서약은 상호 신뢰를 바탕으로 한 약속으로 반드시 지킬 것이며, 낙찰자로 결정될 시 본 서약 내용을 그대로 계약 특수 조건으로 계약하여 이행하고, 입찰 참가 자격 제한, 계약 해지 등 귀 관서의 조치와 관련하여 당사가 귀 관서를 상대로 손해배상을 청구하거나 당사를 배제하는 입찰에 관하여 민·형사상 이의를 제기하지 않을 것을 서약합니다.'),
  { t: 'gap', h: 24 }, center(val(longDate(f('date'))), 24), p(`업체명 : ${val(c.company)}    대표 : ${ceo(c)}`, { align: 'right', after: 40 }), TO(c)] }) };

const wage: Tpl = { name: '적정임금 지급 이행각서', fields: [DATE, { k: 'form', label: '표준근로계약서 이름', def: () => '건설일용근로자 표준근로계약서' }], build: ({ c }, f) => ({ blocks: [{ t: 'gap', h: 20 }, { t: 'title', text: '적정임금(시중노임단가 이상) 지급 이행각서', size: 18, ls: 0.02, after: 70 },
  p(`우리 회사는 ${val(c.name)} 계약을 이행함에 있어서 근로자와 "${f('form')}"를 체결하고 표준근로계약서의 기본급여 금액을 적정임금 「시중노임단가(대한건설협회 공표)」 이상 지급하겠으며, 만일 발주기관의 사전 승인 없이 지급의무를 이행하지 않는 경우에는 어떠한 조치를 받더라도 하등의 이의를 제기하지 않겠기에 각서를 제출합니다.`, { size: 13, lh: 2.3, after: 70 }),
  center(val(longDate(f('date'))), 60), { t: 'kv', x: 150, lw: 60, size: 13, rows: [['회사명', val(c.company)], ['대표이사', ceo(c)]] }, { t: 'flex' }, TO(c)] }) };

const R = (t: string, x = 0): Block => p(t, { size: 10, lh: 1.55, x, hang: x ? 16 : 14, after: x ? 1 : 3 });
const safe: Tpl = { name: '안전관리각서', fields: [DATE], note: '둘째 쪽에 공사현장 안전관리수칙이 붙습니다.', build: ({ c }, f) => ({ blocks: [{ t: 'gap', h: 10 }, { t: 'title', text: '안전관리각서', ls: 0.5, after: 34 },
  p(`공 사 명 : ${val(c.name)}`, { size: 13, after: 12 }),
  p('당사는 위 공사 도급계약을 체결, 시공함에 있어 시공현장에 소정의 자격을 소지한 안전관리자를 배치하여 타 업무의 겸임 없이 안전관리 업무만 전담토록 할 뿐 아니라 공사현장에서 발생할 우려가 있는 각종 위해예방 조치에 최선을 다할 것이며, 붙임의 "공사현장 안전관리수칙"을 준수할 것을 확약함과 동시에 만일 안전관리자 배치 의무 불이행, 기타 위해예방 조치를 소홀히 하거나 공사 시공과정에서 사고 등 물의가 야기되었을 경우에는 관계법규에 의한 처벌은 물론, 귀청의 어떠한 조치도 이의 없이 감수할 것을 서약합니다.', { size: 13, first: 14, lh: 2.1, after: 24 }),
  p('붙 임 : 공사현장 안전관리수칙 1부.', { size: 13, after: 30 }), center(val(longDate(f('date'))), 40), p('계 약 자', { x: 60 }), { t: 'kv', x: 120, lw: 50, rows: [['주소', val(c.addr)], ['상호', val(c.company)], ['대표자', ceo(c)]] }, { t: 'flex' }, TO(c), { t: 'page' },
  { t: 'title', text: '공사현장 안전관리수칙', size: 17, ls: 0.15, after: 12 }, { t: 'rule' },
  p('시설공사의 시공자는 당해 공사 시공으로 인한 낙반, 건축물이나 공사용 공작물의 붕괴, 기타 낙하물 및 고압전선 등에 의한 인적, 물적 재해와 화재 등 예방을 위하여 시공현장에서 다음 각 사항을 준수하여야 한다.', { size: 10, lh: 1.55, first: 10, after: 6 }),
  R('1. 공사현장 주위에는 건축법 규정에 따른 규격의 가설 울타리와 낙하물 방지망을 설치하여야 한다.'), R('2. 공사현장을 수시 점검하여 위해가 예상되는 장소에 "위험표시와 안전작업요령"을 부착하여야 한다.'), R('3. 작업요원에 대하여는 "작업순서 및 안전작업요령"을 지키도록 하여야 한다.'),
  R('(1) 작업장에서는 흡연, 화기 등 발화원인이 되는 행위 금지', 14), R('(2) 인정된 용접공 이외에는 용접 및 절단작업 금지', 14), R('(3) 중기 및 기계장비의 시동을 걸어둔 채 기름을 넣는 행위 금지', 14), R('(4) 항타기 작업 중에는 필요한 인원 외의 출입 통제', 14), R('(5) 화약 및 기타 폭발물과 발파기재는 지정된 유자격자 외의 취급 및 사용 금지 등', 14),
  R('4. 작업요원은 작업과정에 따라 필요한 안전장비를 반드시 착용 또는 휴대하여야 한다.'), R('(1) 물체가 낙하할 우려가 있는 곳에서는 안전모 착용', 14), R('(2) 눈을 해칠 우려가 있는 작업 시에는 보호안경 착용', 14), R('(3) 높은 곳에서 작업할 경우에는 안전대 및 로프 착용', 14), R('(4) 화기를 사용하거나 용접 등 화재의 위험이 있는 작업 시에는 소형소화기 휴대 등', 14),
  R('5. 공사용 시멘트, 철근 및 골재 등 중량물은 무너져 내려도 위해가 없을 것으로 판단되는 장소를 선정하여 안전하게 저장하여야 한다.'), R('6. 가연성 액체나 인화물질 등은 다른 자재와 분리, 안전하게 보관하여야 한다.'), R('(1) 열, 화기 및 직사광선을 피하고 환기가 잘되는 장소에 보관', 14), R('(2) 보관장소는 불연재료에 의한 차단벽 설치 등 구획 조치', 14), R('(3) 소화기 등 소방장비 비치 등', 14),
  R('7. 공사현장에 고압선이 설치된 경우에는 위험표지와 절연시설 등 충분한 안전 조치를 하여야 한다.'), R('8. 대형건축물 등 주요구조물 공사에 있어서는 시공 중의 돌발적인 화재발생에 대한 즉각적인 소화작업이 가능토록 물저장 탱크, 임시 소화전설비, 소화약 기타 소방자재를 충분히 비치함과 동시에 자체 소방대를 편성 운영하여야 하며, 특히 발주관서의 요청이 있을 때에는 시공현장에 소방파출소 등 특별소방서를 설치하여야 한다.'),
  R('9. 여타 주요공사 시공의 경우는 인근 소방서와 유기적인 협조체제를 구축, 소방대책을 강구하여야 한다.'), R('10. 공사현장에는 시공건물 또는 구축물 및 기타 자재 적재장소까지 소방차의 통행이 자유롭도록 소방통로를 개설 유지하여야 하며, 시공에 소요되는 각종 자재 및 장비는 일정장소에 질서 있게 적재, 비치하는 등 공사현장을 혼잡하지 않도록 항상 잘 정리하여야 한다.'), R('11. 기타 발주기관이나 현장감독관이 안전관리상 필요하여 요구하는 상황에 대하여는 즉시 조치하여야 한다.'),
  { t: 'gap', h: 6 }, R('※ 시공자는 본 안전관리수칙 및 안전관리자의 인적사항을 시공현장 내의 적당한 위치(여러 사람이 잘 볼 수 있는 위치)에 게시하여야 한다.')] }) };

const health: Tpl = { name: '안전보건관리 준수 서약서', fields: [DATE], build: ({ c }, f) => ({ box: true, blocks: [{ t: 'title', text: '안전보건관리 준수 서약서', ls: 0.12, after: 36 },
  p('산업재해예방을 위하여 관련 법규에서 정한 필수사항을 철저히 준수할 것을 다음과 같이 서약합니다.', { lh: 2, after: 26 }), p('「산업안전보건법」, 「중대재해처벌법」 등 관련 법규를 준수하겠습니다.', { after: 6 }), p(': 예  ( ○ )', { align: 'right' }), p(': 아니오  (    )', { align: 'right', after: 26 }),
  p(`${val(c.company)}은(는) 본 공사를 수행함에 있어 위에 언급한 내용대로 계약을 성실히 이행할 것이며, 만일 이를 이행하지 않을 경우 계약해지, 입찰참가자격 제한조치 등 불이익 처분을 받더라도 하등의 이의를 제기하지 아니할 것을 확약하고 안전보건관리 준수 서약서를 제출합니다.`, { lh: 2, after: 50 }),
  center(val(longDate(f('date'))), 40), { t: 'kv', x: 150, lw: 50, rows: [['주소', val(c.addr)], ['업체명', val(c.company)], ['대표자', ceo(c)]] }, { t: 'flex' }, TO(c)] }) };

const Q8 = ['발주기관의 소속 고위공직자, 배우자, 고위공직자의 직계존속·비속 또는 생계를 같이하는 배우자의 직계존속·비속에 해당하는가?', '계약 업무를 법령상·사실상 담당하는 공직자, 배우자, 공직자의 직계존속·비속 또는 생계를 같이하는 배우자의 직계존속·비속에 해당하는가?',
  '발주기관(산하기관)의 감독기관 소속 고위공직자, 배우자, 고위공직자의 직계존속·비속 또는 생계를 같이하는 배우자의 직계존속·비속에 해당하는가?', '발주기관(자회사)의 모회사 소속 고위공직자, 배우자, 고위공직자의 직계존속·비속 또는 생계를 같이하는 배우자의 직계존속·비속에 해당하는가?',
  '상임위원회 위원인 국회의원, 배우자, 국회의원의 직계존속·비속 또는 생계를 같이하는 배우자의 직계존속·비속에 해당하는가?', '공공기관을 감사 또는 조사하는 지방의회의 의원, 배우자, 의원의 직계존속·비속 또는 생계를 같이하는 배우자의 직계존속·비속에 해당하는가?',
  '①부터 ⑥까지 어느 하나에 해당하는 사람이 대표자인 법인 또는 단체에 해당하는가?', '①부터 ⑥까지 어느 하나에 해당하는 사람과 특수한 관계의 사업자(공직자, 배우자, 공직자의 직계존속·비속, 생계를 같이하는 배우자의 직계존속·비속이 단독으로 또는 합산하여 발행주식 총수의 100분의 30 이상, 출자지분 총수의 100분의 30 이상, 자본금 총액의 100분의 50 이상을 소유하고 있는 법인 또는 단체)에 해당하는가?'];
const ANS = ['모두 아니오', '인쇄해서 직접 표시'];
const limit: Tpl = { name: '수의계약 체결 제한 여부 확인서', fields: [DATE, { k: 'dept', label: '발주부서' }, { k: 'why', label: '수의계약 사유' }, { k: 'kind', label: '계약상대자', type: 'pick', opts: ['법인', '개인', '단체'], def: (x) => (/주식회사|\(주\)|㈜/.test(x.c.company) ? '법인' : '') },
  { k: 'ans', label: '확인사항 8가지 답', type: 'pick', opts: ANS, must: true }], note: '확인사항은 사실대로 확인한 뒤 골라 주세요. 정해진 서식이니 제출 전에 최신 서식과 맞는지도 확인해 주세요.',
  build: ({ c }, f) => { const no = f('ans') === ANS[0], box = (on: boolean) => (on ? '[√]' : '[  ]'), h = (text: string, o: Partial<Cell> = {}): Cell => ({ text, align: 'center', bg: true, ...o }); return { blocks: [
    p('■ 공직자의 이해충돌 방지제도 운영지침 [별지 제10호 서식]', { size: 9 }), { t: 'title', text: '수의계약 체결 제한 여부 확인서(제11조 관련)', size: 15, ls: 0, after: 4 }, p('• 해당하는 [  ]에 √ 표시를 합니다.', { size: 9, after: 2 }),
    { t: 'table', size: 9, w: [66, 62, 130, 56, 157], rows: [{ cells: [h('발주자', { rs: 3 }), h('발주기관'), { text: val(c.client) }, h('발주부서'), { text: val(f('dept')) }] }, { cells: [h('발주내용'), { text: `${auto(c.name)}\n${box(true)} 공사  ${box(false)} 용역  ${box(false)} 물품  ${box(false)} 기타`, cs: 3 }] }, { cells: [h('수의계약 사유'), { text: val(f('why')), cs: 3 }] },
      { cells: [h('계약상대자\n(확인인)', { rs: 2 }), h('성명'), { text: val(c.company) }, h('구분'), { text: ['개인', '법인', '단체'].map((k) => `${box(f('kind') === k)} ${k}`).join('  ') }] }, { cells: [h('연락처'), { text: val(c.tel) }, h('주소'), { text: val(c.addr) }] }] },
    { t: 'gap', h: 8 }, { t: 'table', size: 9, w: [26, 345, 100], rows: [{ cells: [h('수의계약 체결 제한 확인사항', { cs: 3, bold: true })] }, ...Q8.map((q, i) => ({ cells: [{ text: '①②③④⑤⑥⑦⑧'[i], align: 'center' as const }, { text: q }, { text: `${f('ans') ? '' : val('')}${f('ans') ? `${box(false)} 예  ${box(no)} 아니오\n${box(false)} 해당없음` : ''}` }] }))] },
    { t: 'gap', h: 8 }, p('「공직자의 이해충돌 방지법」 제12조에 따른 수의계약 체결 제한에 대하여 위와 같이 확인합니다. 만약 위 사항이 사실과 다른 경우에는 어떠한 처벌이나 불이익도 감수할 것을 서약합니다.', { size: 10, lh: 1.6, after: 8 }), p(val(longDate(f('date'))), { size: 10, align: 'right' }), p(`계약상대자(확인인)  ${val(c.company)}  (서명 또는 인)`, { size: 10, align: 'right', after: 4 }), p(`${val(c.to)} 귀하`, { size: 12, bold: true })] }; } };

const sound: Tpl = { name: '부실공사 근절 서약서', fields: [DATE], build: ({ c }, f) => ({ box: true, blocks: [{ t: 'title', text: '부실공사 근절 서약서', ls: 0.15, after: 34 }, { t: 'kv', lw: 92, size: 13, rows: [['○ 공사명', val(c.name)], ['○ 위치', val(c.place)], ['○ 계약금액', Number(c.amount) ? auto(money(c.amount) + '원') : val('')], ['○ 계약년월일', val(longDate(c.contract))], ['○ 착공예정일', val(longDate(c.start))], ['○ 준공예정일', val(longDate(c.end))]] }, { t: 'gap', h: 44 },
  p('위 공사를 시행함에 있어 공사설계도서, 시방서, 품질관리기준, 기타 모든 규정 및 약정대로 어김없이 시공할 것을 서약하며 이를 어길 시에는 관계규정에 따른 불이익을 감수하겠습니다.', { size: 13, first: 14, lh: 2.2, after: 50 }), center(val(longDate(f('date'))), 40), p(`${val(c.company)}  대표이사  ${ceo(c)}`, { size: 13, align: 'right' }), { t: 'flex' }, TO(c)] }) };

const J = (t: string): Block => p(t, { size: 10.5, lh: 1.65, hang: 14, after: 4 });
const labor: Tpl = { name: '노무비 구분관리 및 지급확인제 합의서', fields: [DATE, { k: 'wage', label: '직접노무비 또는 노무비 (원)', type: 'money' }, { k: 'ask', label: '청구일', def: () => '매월 말일' }, { k: 'pay', label: '지급기일', def: () => '매월 5일' }, { k: 'bank', label: '은행명' }, { k: 'acc', label: '계좌번호 (고정)' }, { k: 'acc2', label: '계좌번호 (노무비)' }, { k: 'biz', label: '사업자등록번호', def: (x) => x.c.bizNo }],
  note: '제1조의 예규 번호는 바뀔 수 있습니다. 제출 전에 발주처 최신 서식과 맞는지 확인해 주세요.', build: ({ c }, f) => { const h = (text: string, o: Partial<Cell> = {}): Cell => ({ text, align: 'center', bg: true, ...o }), w = (s: string) => (Number(s) ? auto(`₩ ${money(s)}원`) : val('')); return { blocks: [
    p('【서식1-1】 계약상대자(원도급자) 제출', { size: 10 }), { t: 'title', text: '「노무비 구분관리 및 지급확인제」 합의서', size: 16, ls: 0, after: 8 },
    { t: 'table', w: [80, 120, 271], rows: [{ cells: [h('공사명'), { text: val(c.name), cs: 2 }] }, { cells: [h('계약상대자', { rs: 4 }), h('상 호'), { text: val(c.company) }] }, { cells: [h('대 표 자'), { text: val(wide(c.ceo)) }] }, { cells: [h('사업자등록번호'), { text: val(f('biz')) }] }, { cells: [h('영업소 소재지\n(전화번호)'), { text: `${val(c.addr)}\n(${val(c.tel)})` }] }, { cells: [h('계약내용', { rs: 2 }), h('계약금액'), { text: w(c.amount) }] }, { cells: [h('계약상의 직접노무비\n또는 노무비'), { text: w(f('wage')) }] }] },
    { t: 'gap', h: 10 }, p('위 시설공사의 계약에 대하여 「노무비 구분관리 및 지급확인제」 운영을 위하여 계약상대자는 다음 사항에 대하여 합의하고, 합의사항을 성실히 이행할 것을 확약합니다.', { size: 10.5, lh: 1.65, after: 8 }),
    { t: 'table', w: [70, 70, 80, 200, 51], rows: [{ cells: ['청구일', '지급기일', '은행명', '계좌번호', '비고'].map((t) => h(t)) }, { cells: [{ text: val(f('ask')), align: 'center' }, { text: val(f('pay')), align: 'center' }, { text: val(f('bank')), align: 'center' }, { text: `${val(f('acc'))} (고정)\n${val(f('acc2'))} (노무)` }, { text: '' }] }] }, { t: 'gap', h: 10 },
    J("제1조(근거) 본 합의서는 행정안전부 예규 「지방자치단체 입찰 및 계약 집행기준」 제6장 「선금·대가 지급요령」 제3절의 \"4\"(노무비의 구분관리 및 지급확인)의 규정에 근거한 '노무비 구분관리 및 지급확인제'(이하 '노무비 구분관리제'라 합니다.) 세부추진 사항을 합의하는 데 그 목적이 있습니다."), J("제2조(정의) '노무비 구분관리제'란 발주기관, 계약상대자가 노무비를 노무비 이외의 대가와 구분하여, 발주기관이 계약상대자에게 노무비를 매월 지급하고 근로자에게 대금이 지급되었는지 여부를 확인하는 제도를 말합니다."),
    J('제3조(대상공사 및 지급범위) 2012년 4월 2일 이후 입찰공고된 공사의 공사현장에서 근무하는 모든 근로자(직접 노무비 대상, 자재·장비 대금 제외)에게 지급합니다.'), J('제4조(업무처리절차) 지방계약예규 및 발주처 세부계획에 따르며, 이 외 규정되어 있지 않은 사항은 지방계약법 등에 따라 양 당사자 간의 합의에 따라 정합니다.'), J('제5조(노무비 전용통장) 계약상대자는 노무비 전용통장을 계약상대자 명의로 개설하고 전용통장의 변경 시 발주기관의 승인을 득하여야 합니다.'),
    J('제6조(선금지급) 선급금에서 노무비는 제외되므로 선급금 신청금액은 발주기관과 협의하여 신청하도록 합니다.'), J('제7조(지급상한) 노무비 청구액은 잔여 기성액을 초과하여 청구할 수 없으며, 계약액을 초과한 노무비에 대해서는 계약상대자가 지급하여야 합니다.'), J('제8조(지급방법의 예외) 근로자가 계좌를 개설할 수 없거나 다른 방식으로 지급을 원하는 경우는 계약상대자는 이에 따라야 합니다. 계약상대자의 경영상태 악화 등의 사유로 노무비 구분관리제 실시가 어렵다고 판단될 경우 계약상대자의 요청(동의) 시에 발주기관이 계약상대자의 근로자에게 노무비를 직접 지급할 수 있습니다.'),
    J('제9조(성실의무) 계약상대자는 노무비 청구내역의 누락 등이 발생하지 않도록 노무비 구분관리제를 성실하게 수행해야 합니다. 노무비 체불, 허위 청구 및 유용의 사례가 확인될 경우 발주기관은 처분청 통보 및 형사고발 등의 행정조치를 할 수 있으며, 이에 대해 계약상대자는 이의를 제기할 수 없습니다.'), J('제10조 이 합의서에서 정하지 아니한 사항에 대하여는 발주기관과 계약상대자가 협의하여 정할 수 있습니다.'),
    { t: 'gap', h: 24 }, center(val(longDate(f('date'))), 24), { t: 'kv', x: 30, lw: 66, lh: 2.4, rows: [['발주기관', `${val(c.client)}    (분임)경리관  (인)`], ['계약상대자', `${val(c.company)}    대표이사  ${ceo(c)}`]] }] }; } };

/** 프로젝트마다 켜서 쓰는 발주처 요구 서류 (siteDocs.ts 의 EXTRA 와 같은 열쇠) */
export const FORMS: Record<string, Tpl> = { 'start.direct': direct, 'subnote.direct': directNote,
  'start.letter': letter, 'start.report': report,
  'start.manager': appoint('manager'), 'start.manager.work': work('manager'), 'start.safety': appoint('safety'), 'start.safety.work': work('safety'), 'start.quality': appoint('quality'), 'start.quality.work': work('quality'),
  'start.x_seal': seal, 'start.x_secure': secure, 'start.x_clean': clean, 'start.x_wage': wage, 'start.x_safe': safe, 'start.x_health': health, 'start.x_limit': limit, 'start.x_sound': sound, 'start.x_labor': labor,
  'start.schedule': schedule, 'start.input': input, ...PLANS,
  ...DRAFTS, ...MORE,
};

/** 넣은 값으로 종이 한 벌을 만듦 */
export function makeForm(item: string, c: Common, data: Record<string, any>, docs: string[], more: Pick<Ctx, 'book' | 'ven' | 'na'> = {}): { form: Form; value: (k: string) => string; ctx: Ctx } {
  const tpl = FORMS[item];
  const read = (it: string, k: string): string => { const d = FORMS[it]?.fields.find((x) => x.k === k), fix = d?.fix && /^sub(ok|note)\./.test(it) ? d.fix(ctx) : ''; if (fix) return fix; const v = data[it]?.[k]; return typeof v === 'string' ? v : d?.def?.(ctx) ?? ''; };
  const ctx: Ctx = { c, docs, ...more, get: read, raw: (it) => data[it] };
  const value = (k: string) => read(item, k);
  return { form: tpl.build(ctx, value), value, ctx };
}
export const fileName = (item: string, f?: (k: string) => string) => { const t = FORMS[item]; return (item.endsWith('.work') && t.role ? `재직증명서_${ROLES[t.role]}` : (f && t.title?.(f)) || t.name) + '.pdf'; };
/** 내용이 저장한 파일과 같은지 견주는 짧은 값 */
export const stamp = (f: Form) => { let h = 5381; for (const ch of JSON.stringify(f)) h = ((h * 33) ^ ch.codePointAt(0)!) >>> 0; return h.toString(36); };
