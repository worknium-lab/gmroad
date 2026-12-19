import { describe, expect, it } from 'vitest';
import { initial } from '../store';
import { guessLine, guessUnit } from '../work/units';

describe('품명으로 단위 짐작', () => {
  const s = initial(), g = (n: string, k: 'unit' | 'mat' | 'labor' = 'unit') => guessUnit(s, k, n);
  it('이 공사에 있는 이름은 그 단위', () => { for (const u of s.basis.units.filter((x) => x.unit)) expect([u.name, g(u.name)]).toEqual([u.name, s.basis.units.find((x) => x.name.replace(/\s/g, '') === u.name.replace(/\s/g, ''))!.unit]); });
  it('새 이름은 낱말로', () => { expect([g('강관비계 설치 및 해체'), g('고소작업차'), g('균열주입보수'), g('무수축 콘크리트'), g('강관', 'mat'), g('철물', 'mat')]).toEqual(['㎡', '일', 'm', '㎥', 'm', '개']); });
  it('일위대가 안의 직종은 인', () => expect(['비 계 공', '보통인부', '도장공', '철 물', '강관비계,서울'].map((n) => guessLine(s, n))).toEqual(['인', '인', '인', '개', 'm']));
  it('모르면 비워 둔다', () => expect([g('가나다'), g(''), g('보통인부', 'labor')]).toEqual(['', '', ''])); 
});
