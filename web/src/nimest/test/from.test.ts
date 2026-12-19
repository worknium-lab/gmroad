import { expect, it } from 'vitest';
import { listNimest, readNimest, readWnx, sameName } from '../fromNimest';
import { blankState, initial, migrate, type State } from '../store';
import { buildModel } from '../model/model';
import { docsOf } from '../summary';
const box = (o: Record<string, unknown>) => ({ getItem: (k: string) => (k in o ? JSON.stringify(o[k]) : null) }) as unknown as Storage;
it('니메스트에서 가져오면 설계부터 기성까지 금액이 그대로다', () => {
  const ex = migrate(initial()), m = buildModel(ex), st = box({ 'naeyuk.projects': [{ id: 'p1', name: '2. 설계내역서(가람교 보수공사)', client: '', kind: '', amount: 0, phase: '', updated: '2026-12-01' }, { id: 'p-yongam', name: '예시', client: '', kind: '', amount: 0, phase: '', updated: '2026-12-02' }, { id: 'gone', name: '없음', updated: '' }], 'naeyuk.p.p1': { ...ex, info: { ...ex.info, id: 'p1', name: '가람교 보수공사' } }, 'naeyuk.v2': ex });
  const l = listNimest('가람교  보수공사', st);
  expect(l.map((x) => [x.id, x.same])).toEqual([['p1', true], ['p-yongam', false]]);
  for (const id of ['p1', 'p-yongam']) { const s = readNimest(id, 'PID', st)!, n = buildModel(s); expect(s.info.id).toBe('PID');
    for (const k of ['design', 'start', 'change', 'end'] as const) expect(n[k].cost.total).toBe(m[k].cost.total);
    expect(n.rounds.map((r) => r.cost.total)).toEqual(m.rounds.map((r) => r.cost.total)); expect(n.S.J).toBe(m.S.J);
    expect(buildModel(migrate(JSON.parse(JSON.stringify(s)))).change.cost.total).toBe(m.change.cost.total); }
  const f = new TextEncoder().encode(JSON.stringify({ app: 'naeyuk', format: 1, state: { ...ex, info: { ...ex.info, id: 'p9' } } })).buffer as ArrayBuffer;
  expect(buildModel(readWnx(f, 'PID')!).start.cost.total).toBe(m.start.cost.total); expect(readWnx(new ArrayBuffer(3), 'x')).toBeNull();
});
it('공사 이름 맞추기와 요약', () => {
  expect(sameName('국도1호선 가람교 보수공사', '가람교 보수공사')).toBe(true); expect(sameName('공사', '가람교 보수공사')).toBe(false); expect(sameName('', '')).toBe(false);
  const s = migrate(initial()), d = docsOf(s, buildModel(s)), st = (k: string) => d.list.find((x) => x.k === k)?.st;
  expect([st('design'), st('start'), st('sub'), st('change'), st('round2'), st('end')]).toEqual(['ok', 'ok', 'ing', 'ing', 'ing', 'no']); expect(d.groups.length).toBeGreaterThan(1);
  const b: State = blankState({ id: 'a', name: 'a', client: '', kind: '', created: '' }, 0.88), e = docsOf(b, buildModel(b)); expect(e.list.filter((x) => x.st !== 'no').map((x) => x.k)).toEqual(['design']);
});
