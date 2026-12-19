import type { Line, Sheet } from './types';
import { mapSheet, applyRate, flatten, insertAfter } from './estimate';

/** 설계변경: 당초(도급) 수량을 바꾸고, 신규 항목은 설계 단가 × 낙찰률 (관급자재 · 폐기물과 낙찰률 적용을 끈 항목은 곱하지 않는다) */
export interface ChangeOrder {
  name: string;
  qty: Record<string, number>;
  /** 신규 항목 — 설계 단가로 적는다 */
  added: Line[];
  /** 신규 항목 id → 바로 위 줄 id (공종이면 그 공종 맨 앞). 없으면 맨 끝 "설계변경 신규 항목" 공종에 */
  at?: Record<string, string>;
  /** 이 변경에서 새로 쓴 근거 (다음 변경을 만들 때 적어 둔다) */
  news?: string[];
}

export const NEW_GROUP_ID = 'CHG-NEW';

export function changeSheet(start: Sheet, co: ChangeOrder, bidRate: number): Sheet {
  let out = mapSheet(start, (l) => (l.children || co.qty[l.id] === undefined ? l : { ...l, qty: co.qty[l.id] }));
  if (!co.added.length) return out;
  const where = new Map(start.sections.flatMap((s) => flatten(s.lines).map((r) => [r.line.id, s.section] as const)));
  const price = (ls: Line[], rate: number) => applyRate({ sections: [{ section: 'main', lines: ls }] }, rate, { start: true }).sections[0].lines;
  const at = new Map<string, Line[]>();
  const rest: Line[] = [];
  for (const l of co.added) {
    const a = co.at?.[l.id];
    if (a && where.has(a)) at.set(a, [...(at.get(a) ?? []), l]); else rest.push(l);
  }
  for (const [id, ls] of at) out = insertAfter(out, id, price(ls, ['supplied', 'waste'].includes(where.get(id)!) ? 1 : bidRate));
  if (!rest.length) return out;
  const grp: Line = { id: [...where.keys()].filter((k) => k.startsWith(NEW_GROUP_ID)).length ? `${NEW_GROUP_ID}${[...where.keys()].filter((k) => k.startsWith(NEW_GROUP_ID)).length + 1}` : NEW_GROUP_ID, level: 2, mark: '○', name: '설계변경 신규 항목', spec: '', unit: '', qty: 0, lu: 0, mu: 0, eu: 0, children: price(rest, bidRate) };
  return {
    sections: out.sections.map((s) => {
      if (s.section !== 'main' || !s.lines[0]) return s;
      const root = s.lines[0];
      return root.children ? { ...s, lines: [{ ...root, children: [...root.children, grp] }, ...s.lines.slice(1)] } : { ...s, lines: [...s.lines, grp] };
    }),
  };
}
