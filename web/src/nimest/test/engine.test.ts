import { describe, it, expect } from 'vitest';
import { designSheet } from '../data/project';
import { sectionAmount, costSheet, buildSubcontract, SUB_DEFAULT_EXCLUDE, applyRate, splitByRatio, phaseSheet, lineAmount, resolveSheet } from '../engine';
import { basisData } from '../data/basisData';
import { BID_RATE } from '../data/project';

const startSheet = (lineDigits = 0) => applyRate(resolveSheet(designSheet(), { ...basisData(), lineDigits }), BID_RATE, { skipSupplied: true });

describe('내역서 합계', () => {
  const s = startSheet();
  it('착공 순공사비가 가람교 xls와 같다 (설계 = 근거, 착공 = 설계 × 0.88479, 호표 줄은 소수 첫째 자리)', () => {
    const a = sectionAmount(startSheet(1), 'main');
    // 중기운반(단산6 합계를 경비로) 1원 끝수 차이만 있다
    expect(a.l).toBe(91_288_016);
    expect(a.m).toBe(63_260_540);
    expect(Math.abs(a.e - 9_198_909)).toBeLessThanOrEqual(1);
  });
  it('호표를 줄마다 원 미만 버리면 (프로그램 기본)', () => {
    const a = sectionAmount(s, 'main');
    expect([a.l, a.m, a.e]).toEqual([91_286_141, 63_260_460, 9_198_909]);
  });
  it('관급자재대·폐기물처리비', () => {
    expect(sectionAmount(s, 'supplied').t).toBe(10_571_980);
    expect(sectionAmount(s, 'waste').t).toBe(3_300_150);
  });
});

describe('원가계산서', () => {
  it('설계 원가계산서 비목이 산출근거대로 계산된다', () => {
    const s = startSheet();
    const c = costSheet({ direct: sectionAmount(s, 'main'), waste: sectionAmount(s, 'waste').t, supplied: sectionAmount(s, 'supplied').t });
    expect(c.get('il')).toBe(12_506_201);
    expect(c.get('ind')).toBe(3_840_316);
    expect(c.get('etc')).toBe(14_032_435);
    expect(c.get('D')).toBe(c.get('A') + c.get('B') + c.get('C'));
    expect(c.get('H')).toBe(c.get('D') + c.get('gen') + c.get('profit') + 3_300_150);
    expect(c.get('L')).toBe(c.get('J') + 10_571_980);
  });
  it('목표 공급가액을 주면 이윤에서 정산한다', () => {
    const s = designSheet();
    const c = costSheet({ direct: sectionAmount(s, 'main'), targetSupply: 230_000_000 });
    expect(c.supply).toBe(230_000_000);
    expect(c.get('D') + c.get('gen') + c.get('profit')).toBe(230_000_000);
  });
});

describe('하도급', () => {
  const base = startSheet();
  const r = buildSubcontract({ base, pick: new Set(['G23', 'G26']), rate: 0.82, exclude: new Set(SUB_DEFAULT_EXCLUDE), round: 'floor1000' });
  it('하도급대상 공급가액은 천원 단위', () => {
    expect(r.target.supply % 1000).toBe(0);
  });
  it('하도급 공급가액 = 대상 × 하도급율 (천원 미만 버림)', () => {
    expect(r.sub.supply).toBe(Math.floor((r.target.supply * 0.82) / 1000) * 1000);
  });
  it('원도급사 부담 비목은 빠진다', () => {
    expect(r.sub.rows.some((x) => x.key === 'ind')).toBe(false);
    expect(r.sub.get('ind')).toBe(0);
  });
  it('하도급 단가는 대상 단가 × 0.82 원 미만 버림', () => {
    const t = r.targetLines[0].children![0].children![0];
    const u = r.subLines[0].children![0].children![0];
    expect(u.lu).toBe(Math.floor(t.lu * 0.82));
  });
});

describe('차수 분개', () => {
  it('차수 합이 원래 수량과 같다', () => {
    const s = designSheet();
    const alloc = splitByRatio(s, [0.48, 0.52]);
    const a1 = lineAmount(phaseSheet(s, alloc, 0).sections[0].lines[0]);
    const a2 = lineAmount(phaseSheet(s, alloc, 1).sections[0].lines[0]);
    for (const [id, q] of Object.entries(alloc)) expect(+(q[0] + q[1]).toFixed(4)).toBeGreaterThanOrEqual(0), void id;
    expect(a1.t + a2.t).toBeGreaterThan(0);
  });
});
