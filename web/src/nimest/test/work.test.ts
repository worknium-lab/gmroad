// 공사 화면: 확정 비밀번호 · 확정 잠금 · 목록 요약
import { describe, expect, it } from 'vitest';
import { WAIT, newLock, sha256, tryPin } from '../work/lock';
import { WORK0, fillWork } from '../model/work';
import { buildModel } from '../model/model';
import { cardOf } from '../model/card';
import { blankState, initial, lockedChange } from '../store';

it('해시는 표준 SHA-256 과 같다', () => { for (const [t, h] of [
  ['', 'e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855'],
  ['abc', 'ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad'],
  ['가나다 1234', '0eafb74d58cb983a958128b6c564b7269c0fe0d2411e8ed31ba5e7402acad060'],
  ['x'.repeat(200), 'aa20c23e3201834050679e1d88941b9a6fed0557c9a705cb2c315e2e63fd486d'],
]) expect(sha256(t)).toBe(h); });
it('비밀번호: 숫자를 저장하지 않고, 5번 틀리면 5분 잠근다', () => {
  const w = { ...WORK0, lock: newLock('1234', 'a') };
  expect(JSON.stringify(w.lock)).not.toContain('1234');
  expect(tryPin(w, '1234').ok).toBe(true);
  let t = w.tries; for (let i = 0; i < 5; i++) { const r = tryPin({ ...w, tries: t }, '0000', 1000); expect(r.ok).toBe(false); t = r.tries; }
  expect(t.until).toBe(1000 + WAIT);
  expect(tryPin({ ...w, tries: t }, '1234', 2000).ok).toBe(false);
  expect(tryPin({ ...w, tries: t }, '1234', 1001 + WAIT).ok).toBe(true);
});
describe('확정한 변경내역서', () => {
  const a = { ...initial(), changeConfirmed: true };
  it('금액을 바꾸는 고침은 막는다', () => {
    expect(lockedChange(a, { ...a, bidRate: 0.9 })).toBe(true);
    expect(lockedChange(a, { ...a, change: { ...a.change } })).toBe(true);
    expect(lockedChange(a, { ...a, work: { ...fillWork(a.work), contractJ: 1 } })).toBe(true);
  });
  it('표지 · 하도급 · 확정 풀기는 막지 않는다', () => {
    expect(lockedChange(a, { ...a, subs: [] })).toBe(false);
    expect(lockedChange(a, { ...a, work: { ...fillWork(a.work), covers: {} } })).toBe(false);
    expect(lockedChange(a, { ...a, changeConfirmed: false, bidRate: 0.9 })).toBe(false);
  });
});
it('공사 목록 요약', () => {
  const s = initial(), c = cardOf(s, buildModel(s));
  expect([c.amt, c.subamt, c.st.length]).toEqual([278_534_830, 47_400_000, 5]);
  const b = blankState({ id: 'x', name: 'x', client: '', kind: '', created: '' }, 0.88);
  expect(cardOf(b, buildModel(b))).toMatchObject({ amt: 0, subamt: 0, ph: '', pr: '', now: '설계내역서 작성 중' });
});
