// 내역서 종류의 순서 — 보여 주고 내보내는 차례만 정한다. 계산은 바뀌지 않는다
/** 저장한 순서대로 늘어놓고, 저장한 뒤 새로 생긴 내역서는 처음 순서에서 바로 앞이던 것 다음에 넣는다 */
export function sortDocs(keys: string[], saved: string[] = []): string[] {
  const out = [...new Set(saved)].filter((k) => keys.includes(k));
  keys.forEach((k, i) => {
    if (out.includes(k)) return;
    const prev = keys.slice(0, i).reverse().find((p) => out.includes(p));
    out.splice(prev === undefined ? 0 : out.indexOf(prev) + 1, 0, k);
  });
  return out;
}
/** i 번째를 j 자리로 */
export function moveTo<T>(l: T[], i: number, j: number): T[] {
  const o = [...l], [x] = o.splice(i, 1); o.splice(Math.max(0, Math.min(o.length, j)), 0, x); return o;
}
/** 고른 것들을 묶어서 p 번째 줄 앞으로 (p 는 옮기기 전 목록의 자리) */
export function dropAt<T>(l: T[], ks: T[], p: number): T[] {
  const on = (x: T) => ks.includes(x); return [...l.slice(0, p).filter((x) => !on(x)), ...l.filter(on), ...l.slice(p).filter((x) => !on(x))];
}
