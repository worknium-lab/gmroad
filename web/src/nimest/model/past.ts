// 변경내역서가 여러 번일 때 — 확정한 지난 변경(past)과 지금 변경(change). 지난 변경의 문서 이름은 chg0, chg1 …
import { chgNodes, dropNew, nkey } from '../engine';
import type { State } from '../store';
import { fillWork } from './work';
import type { Model } from './model';

export const pastOf = (s: Pick<State, 'past'>) => s.past ?? [];
/** 지난 변경에서 쓴 신규 근거 — 다음 변경에서는 기존 근거로 본다 */
export const frozenOf = (s: Pick<State, 'past'>) => new Set(pastOf(s).flatMap((p) => p.co.news ?? []));
/** 문서 이름 → 몇 번째 변경 (change 는 지금 변경) */
export const changeAt = (s: Pick<State, 'past'>, k: string) => (k === 'change' ? pastOf(s).length : Number(/^chg(\d+)$/.exec(k)?.[1] ?? -1));
export const contractKey = (s: Pick<State, 'past'> & { changeConfirmed?: boolean }) => (s.changeConfirmed ? 'change' : pastOf(s).length ? `chg${pastOf(s).length - 1}` : 'start');
export const changeName = (s: State, k: string) => (k === 'change' ? s.change.name : pastOf(s)[changeAt(s, k)]?.co.name ?? '');
/** 기준 내역서의 이름 */
export const baseName = (s: State, b: string) => (b === 'start' ? '도급내역서' : b.startsWith('phase') ? `${s.phases[Number(b.slice(5))]?.name} 내역서` : `${changeName(s, b)} 내역서`);

const memo = new WeakMap<Model, Map<number, { s: State; m: Model }>>();
/** i 번째 변경을 그때의 눈으로: 당초(start)는 바로 앞 계약, 변경(change)은 그 변경 */
export function viewAt(s: State, m: Model, i: number): { s: State; m: Model } {
  const past = pastOf(s), c = memo.get(m) ?? new Map(); memo.set(m, c);
  let v = c.get(i);
  if (!v) {
    const now = i >= past.length, start = i ? m.past[i - 1] : m.start, k = `chg${i}`;
    v = now ? { s, m: { ...m, start, prev: start } } : {
      s: { ...s, past: past.slice(0, i), change: past[i].co, changeConfirmed: true },
      m: { ...m, start, prev: start, change: m.past[i], co: m.past[i].co, past: m.past.slice(0, i), w: { ...m.w, pin: { ...m.w.pin, change: m.w.pin[k] ?? {} }, fx: { ...m.w.fx, change: m.w.fx[k] ?? {} } } },
    };
    c.set(i, v);
  }
  return v;
}

const ren = <T,>(o: Record<string, T>, a: string, b: string): Record<string, T> => { const { [a]: x, ...r } = o; return x === undefined ? r : { ...r, [b]: x }; };
/** 다음 변경을 만든다. 지금 변경은 확정된 채 지난 변경이 되고, 그 변경 수량이 새 변경의 당초 수량이 된다. keys = 지금 보이는 순서 */
export function nextChange(s: State, keys: string[]): State {
  if (!s.changeConfirmed) return s;
  const w = fillWork(s.work), n = pastOf(s).length, k = `chg${n}`, old = frozenOf(s), pin = ren(w.pin, 'change', k), fx = ren(w.fx, 'change', k);
  // 직접 적은 비목 금액과 산출근거는 이어받는다. 맞춘 도급액과 이윤은 새 수량으로 다시 정한다
  const { J: _j, profit: _p, ...keep } = w.pin.change ?? {}; void _j; void _p;
  const order = keys.map((x) => (x === 'change' ? k : x)), e = order.indexOf('end'); order.splice(e < 0 ? order.length : e, 0, 'change');
  return {
    ...s, changeConfirmed: false,
    past: [...pastOf(s), { co: { ...s.change, news: chgNodes(s.basis).map(nkey).filter((x) => !old.has(x)) }, lock: w.lock }],
    change: { name: `변경 ${n + 2}회`, qty: {}, added: [] },
    work: { ...w, pin: { ...pin, ...(Object.keys(keep).length ? { change: keep } : {}) }, fx: { ...fx, ...(w.fx.change ? { change: w.fx.change } : {}) }, covers: ren(w.covers, 'change', k), lock: null, tries: { n: 0, until: 0 }, order, base: Object.fromEntries(Object.entries(w.base).map(([i, b]) => [i, b === 'change' ? k : b])) },
  };
}
/** 지금 변경(확정 전)을 지우고 바로 앞 변경으로 돌아간다 */
export function dropChange(s: State): State {
  const past = pastOf(s), last = past[past.length - 1]; if (!last || s.changeConfirmed) return s;
  const w = fillWork(s.work), k = `chg${past.length - 1}`, mine = frozenOf(s), back = <T,>(o: Record<string, T>) => { const { change: _, ...r } = o; void _; return ren(r as Record<string, T>, k, 'change'); };
  const { news: _n, ...co } = last.co; void _n;
  return {
    ...s, changeConfirmed: true, past: past.slice(0, -1), change: co, basis: chgNodes(s.basis).filter((x) => !mine.has(nkey(x))).reduce(dropNew, s.basis),
    work: { ...w, pin: back(w.pin), fx: back(w.fx), covers: back(w.covers), lock: last.lock, tries: { n: 0, until: 0 }, order: w.order.filter((x) => x !== 'change').map((x) => (x === k ? 'change' : x)), base: Object.fromEntries(Object.entries(w.base).map(([i, b]) => [i, b === k ? 'change' : b])) },
  };
}
