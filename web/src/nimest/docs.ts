import { useMemo } from 'react';
import { useStore } from './store';
import { cumTotal } from './model/model';
import type { CostResult, Sheet } from './engine';

export interface DocInfo {
  key: string;
  name: string;
  sheet: Sheet;
  cost: CostResult;
}

/** 예전 화면(내역서 편집 · 차수 분개 · 기성 · 모바일)이 쓰는 문서 목록 — 금액은 모두 model 에서 온다 */
export function useDocs() {
  const { s, model: m } = useStore();
  return useMemo(() => {
    const list: DocInfo[] = [
      { key: 'design', name: '설계내역서', ...m.design }, { key: 'start', name: '도급내역서', ...m.start },
      { key: 'change', name: `변경내역서 ${s.change.name}`, sheet: m.change.sheet, cost: m.change.cost },
      ...m.phases.map((d, i) => ({ key: `phase${i}`, name: `${s.phases[i].name} 내역서 (${s.phases[i].year})`, ...d })),
    ];
    const cur = m.rounds.length - 1, r = m.rounds[cur];
    if (r) list.push({ key: 'progress', name: `기성내역서 ${s.rounds[cur].name} (금회)`, sheet: r.sheet, cost: r.cost });
    return { list, get: (k: string) => list.find((d) => d.key === k) ?? list[0], subs: m.subs, cumJ: m.rounds.length ? cumTotal(m, m.rounds.length - 1) : 0 };
  }, [s, m]);
}
