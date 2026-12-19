/** 내역서 한 줄. 공종(그룹)은 children을 갖고, 세부 항목은 단가를 갖는다. */
export interface Line {
  id: string;
  /** L 레벨 칼럼 (● = 3, ○ = 2, 항목은 빈칸) */
  level: 0 | 1 | 2 | 3 | 4;
  mark: string;
  name: string;
  spec: string;
  unit: string;
  qty: number;
  /** 노무비 단가 */
  lu: number;
  /** 재료비 단가 */
  mu: number;
  /** 경비 단가 */
  eu: number;
  /** 근거 (제3호표, 단산3, 시장단가 코드 …) */
  ref?: string;
  /** 근거(호표·단산)에 연결 — 단가를 근거에서 가져옴 */
  link?: boolean;
  /** 근거 합계를 경비로 처리 (중기운반 등) */
  asExpense?: boolean;
  note?: string;
  /** 잡비 줄 — 같은 공종 안 다른 항목의 비목 금액 × % 를 단가로 (수량 1) */
  pct?: { of: 'l' | 'm' | 'e' | 't'; pct: number; to: 'l' | 'm' | 'e' };
  /** 참고 줄 — 보여만 주고 공종 합계에 넣지 않는다 (예: 기술사용료의 대상 금액 줄) */
  memo?: boolean;
  /** 착공에서 낙찰률을 곱하지 않는다 (품질시험비·안전관리비 등 계상 금액 그대로) */
  noRate?: boolean;
  /** 착공 단가를 직접 정한다 (관급자재 계약 단가 등) — 있으면 낙찰률 대신 이 값 */
  startUnit?: { lu: number; mu: number; eu: number };
  /** 착공에서 단가 = 같은 공종 다른 줄(참고 줄 포함) 금액 × % (기술사용료 = 착공 대상 금액 × 8% 등) — 수량 1 */
  startPct?: { of: 'l' | 'm' | 'e' | 't'; pct: number; to: 'l' | 'm' | 'e' };
  /** 원가계산서 경비 묶음(cost 구역)의 공종: 이윤 계산 기준에서 뺀다 (기술사용료 등) */
  noProfit?: boolean;
  children?: Line[];
}

export interface Amount {
  /** 합계 */
  t: number;
  /** 노무비 */
  l: number;
  /** 재료비 */
  m: number;
  /** 경비 */
  e: number;
}

/**
 * 내역서 맨 위 묶음 — 순공사비 아래 따로 붙는 관급자재대·폐기물처리비를 구분하려고 둔다.
 * cost: 원가계산서 경비에 따로 들어가는 공종 (품질시험비·안전관리비·시공상세도·기술사용료 …) — 맨 위 공종마다 경비 비목 하나
 */
export type Section = 'main' | 'supplied' | 'waste' | 'cost';

export interface Sheet {
  sections: { section: Section; lines: Line[] }[];
}
