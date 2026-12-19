import { describe, it, expect } from 'vitest';
import { josa, siteName } from '../names';
import { cleanName, initial } from '../store';
import { buildModel } from '../model/model';
import { makeBook } from '../book';
import { coverOf } from '../book/forms';

describe('현장명과 조사', () => {
  it('파일 이름에서 현장명만 남긴다', () => {
    const real = '2. 설계내역서(2026년 가나 다라천교 내진보강공사)', site = '2026년 가나 다라천교 내진보강공사';
    for (const [a, b] of [[real, site], [real.normalize('NFD'), site], [`${real}.xlsx`.normalize('NFD'), site], ['2. 설계내역서(변경 1회) ○○교 보수공사', '○○교 보수공사'], ['설계내역서(2026.12.19)', ''], ['2. 설계내역서.xlsx', ''], ['2. 설계내역서', ''], ['2. 설계내역서 ○○교 보수공사', '○○교 보수공사'], ['02. 원하도급대비내역서_○○교 보수공사.xls', '○○교 보수공사'], ['○○교 보수공사 2. 설계내역서(당초)', '○○교 보수공사'], ['국도○○호선 가람교 보수공사', '국도○○호선 가람교 보수공사'], ['2공구 ○○교 보수공사', '2공구 ○○교 보수공사'], ['○○교 1,2차 보수공사 내역서', '○○교 1,2차 보수공사']]) expect([a, siteName(a)]).toEqual([a, b]);
  });
  it('저장된 공사의 이름도 고친다', () => {
    const s = initial(), main = s.design.sections.find((x) => x.section === 'main')!.lines[0];
    expect(cleanName(s)).toBe(s);
    expect(cleanName({ ...s, info: { ...s.info, name: '2. 설계내역서' } }).info.name).toBe(main.name.trim());
    expect(cleanName({ ...s, info: { ...s.info, name: '2. 설계내역서 ○○교 보수공사' } }).info.name).toBe('○○교 보수공사');
  });
  it('조사를 받침에 맞춘다', () => {
    expect(josa('산재보험료을(를) 이윤을(를) 표(안)이(가) 요율은(는)')).toBe('산재보험료를 이윤을 표(안)이 요율은');
  });
  it('기성 표지: 계약 · 전회 · 금회 · 누계 · 기성률', () => {
    const s = initial(), m = buildModel(s), b = makeBook(s, m);
    const [a, z] = ['round0', 'round2'].map((k) => coverOf(b, k).table![1].v.map((x) => x.v)), J = m.rounds.map((r) => r.cost.total), all = m.rounds[2].contract.cost.total;
    expect(a).toEqual([all, 0, J[0], J[0], J[0] / all]); expect(z).toEqual([all, J[0] + J[1], J[2], J[0] + J[1] + J[2], (J[0] + J[1] + J[2]) / all]);
  });
});
