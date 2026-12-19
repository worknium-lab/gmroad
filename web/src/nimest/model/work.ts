// 공사 화면(3단)에서 정하는 값 — 계약 도급액 · 도급 요율 · 하도급 제경비 · 변경 확정 · 준공 정산 · 기성 기준 · 표지
import type { CostKey, CostRates } from '../engine';

/** 하도급 제경비를 정하는 방법: 대상액 × 하도급률 / 산출식 / 원도급 부담 */
export type FeeMode = 'fix' | 'calc' | 'none';
export interface SubX {
  addr: string; rep: string;
  mode: Partial<Record<CostKey, FeeMode>>;
  /** 직접 적은 하도급 금액 */
  val: Partial<Record<CostKey, number>>;
  /** 하도급대상 공급가액 끝수 버림 (원) */
  trunc: number;
  /** 맞출 하도급대상액 (부가세 포함). 없으면 계산한 금액에서 끝수만 버린다 */
  goal?: number | null;
  /** 맞출 하도급액 (부가세 포함). 없으면 10만원 단위로 정리한다 */
  goalS?: number | null;
}
export interface SettleItem { id: number; key: CostKey | ''; name: string; plan: number }
/** 준공 제경비 정산 */
export interface Settle {
  /** 서류 칸 → 파일 이름 */
  files: Record<string, string[]>;
  /** `서류칸_비목` → 서류에 적힌 금액 */
  amt: Record<string, number>;
  /** 해당없음으로 둔 서류 칸 */
  skip: Record<string, boolean>;
  items: SettleItem[];
  nextId: number;
  ins: 'keep' | 'real';
  over: 'keep' | 're';
  waste: 'own' | 'gov';
}
export type Clr = 'k' | 'r' | 'b';
export type IncMark = 'none' | 'plus' | 'up' | 'tri';
export type DecMark = 'minus' | 'tri' | 'dn' | 'dnf' | 'par' | 'none';
/** 화면 · 출력 모양 */
export interface Look {
  /** 변경내역서 윗줄: b 당초 · a 변경 */
  up: 'b' | 'a'; upRed: boolean;
  ic: Clr; dc: Clr; im: IncMark; dm: DecMark;
  /** 직접시공: 변경 줄까지 두 줄로 */
  dirTwo: boolean; dirRed: boolean; dirTop: boolean;
  w1?: number; w3?: number;
}
/** 총괄표에 넣은 줄. ref 가 있으면 내역서 줄(g:id) · 원가 비목(c:key), 없으면 직접 적은 줄 */
export interface SumAdd { id: string; /** 바로 위 줄 (빈 글자면 맨 위) */ at: string; ref?: string; name?: string; spec?: string; unit?: string; qty?: number; t?: number; l?: number; m?: number; e?: number; note?: string }
export interface LockLog { at: string; who: string; what: string }
export interface Work {
  /** 계약 도급액 (부가세 포함). 비우면 계산한 금액 그대로 */
  contractJ: number | null;
  /** 요율 확인을 받았는지 */
  rateOk: boolean;
  /** 원본 설계와 다르게 쓰는 도급 요율 */
  startRates: Partial<CostRates>;
  /** 기술사용료 */
  tech: number;
  /** 원가계산서에 직접 적은 금액 (설계 · 도급 · 변경마다 따로). 지우면 내역서와 요율로 다시 계산한다 */
  pin: Record<string, Partial<Record<CostKey, number>>>;
  /** 원가계산서에서 바꾼 산출근거 식. 설계에서 바꾸면 도급과 변경에도, 도급에서 바꾸면 변경에도 간다 */
  fx: Record<string, Partial<Record<CostKey, string>>>;
  /** 변경내역서 확정 비밀번호 (해시) */
  lock: { salt: string; hash: string; by: string; at: string } | null;
  log: LockLog[];
  /** 비밀번호 틀린 횟수와 잠긴 시각 */
  tries: { n: number; until: number };
  /** 기성 회차(0부터) → 기준 내역서 (start · change · phaseN) */
  base: Record<string, string>;
  subx: Record<string, SubX>;
  settle: Settle;
  look: Look;
  /** 설계가 대비 원하도급대비내역서를 만들었는지 */
  desCmp: boolean;
  /** 내역서 총괄표에서 뺀 줄과 넣은 줄 (모든 내역서가 같이 쓴다) */
  sum: { off: string[]; add: SumAdd[] };
  /** 내역서 종류의 순서 (비우면 처음 순서) */
  order: string[];
  /** 하도급사에 주는 계약용으로 볼 때만 켬 (저장하지 않음): 도급액 · 하도급대상액 · 하도급률이 나오지 않음 */
  give?: boolean;
  /** 내역서별 제출년월 */
  covers: Record<string, string>;
  /** 도급사 · 공사기간 */
  org: { main: string; addr: string; rep: string; begin: string; end: string; site: string; clientAddr: string };
  /** 직접시공계획서: 계약일 · 착공일 · 준공예정일 · 통보일 */
  plan: { a: string; b: string; c: string; d: string; /** 공사종류 · 공종그룹 · 세부공사종류 */ k1: string; k2: string; k3: string; /** 공공기관 발주 */ pub: boolean; /** 공동도급 */ joint: boolean };
}

export const SUBX0: SubX = { addr: '', rep: '', mode: {}, val: {}, trunc: 1000 };
export const WORK0: Work = {
  contractJ: null, rateOk: false, startRates: {}, tech: 0, pin: {}, fx: {},
  lock: null, log: [], tries: { n: 0, until: 0 }, base: {}, subx: {},
  settle: { files: {}, amt: {}, skip: {}, items: [], nextId: 1, ins: 'keep', over: 're', waste: 'own' },
  look: { up: 'b', upRed: true, ic: 'k', dc: 'r', im: 'none', dm: 'tri', dirTwo: false, dirRed: true, dirTop: true },
  desCmp: false, sum: { off: [], add: [] }, order: [], covers: {}, org: { main: '', addr: '', rep: '', begin: '', end: '', site: '', clientAddr: '' }, plan: { a: '', b: '', c: '', d: '', k1: '토목공사', k2: '', k3: '', pub: true, joint: false },
};
/** 저장된 값에 새로 생긴 칸을 채운다 */
export function fillWork(w?: Partial<Work>): Work {
  return {
    ...WORK0, ...w,
    settle: { ...WORK0.settle, ...w?.settle }, look: { ...WORK0.look, ...w?.look }, sum: { ...WORK0.sum, ...w?.sum }, org: { ...WORK0.org, ...w?.org }, plan: { ...WORK0.plan, ...w?.plan },
  };
}
export const subx = (w: Work, id: string): SubX => ({ ...SUBX0, ...w.subx[id] });
