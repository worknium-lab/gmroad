// 단위 고르기 — 이 공사에서 쓰는 단위, 자주 쓰는 단위, 직접입력. 품명으로 알맞은 단위를 먼저 짐작한다
import { useEffect, useMemo, useRef, useState } from 'react';
import { flatten, normName, type BKind } from '../engine';
import { useStore, type State } from '../store';
import { Box } from './parts';

const COMMON = ['㎡', '㎥', 'm', '공㎥', '개소', '개', 'EA', '본', '매', '장', '조', 'set', '대', '식', '회', 'Ton', 'kg', 'ℓ', '통', '포', '인', '일', '월', 'hr', '%'];
type Named = [name: string, unit: string];
const named = (s: State, k: BKind): Named[] => {
  const b = s.basis, work: Named[] = [...b.units.map((x): Named => [x.name, x.unit]), ...b.calcs.map((x): Named => [x.name, x.unit]), ...s.design.sections.flatMap((x) => flatten(x.lines)).filter((r) => !r.line.children).map((r): Named => [r.line.name, r.line.unit])];
  return (k === 'mat' ? Object.values(b.mats).map((x): Named => [x.name, x.unit]) : work).filter(([n, u]) => n.trim() && u.trim());
};
/** 일위대가 안의 줄에 쓰는 직종 이름 — 단위는 인 */
const JOB = /^(작업반장|보통인부|특별인부|조력공|비계공|형틀목공|철근공|철골공|철공|용접공|콘크리트공|도장공|방수공|미장공|석공|보링공|착암공|포설공|포장공|배관공|내장공|도배공|전공|내선전공|저압케이블전공|기계설비공|기계공|잠수부|신호수|건설기계운전사|화물차운전사|일반기계운전사|건설기계운전기사|화물차운전기사|일반기계운전기사|측량사|초급기술자|중급기술자|고급기술자|특급기술자)$/;
/** 일위대가 안의 줄 단위: 직종은 인, 그다음 재료, 그다음 공종 순서로 짐작 */
export const guessLine = (s: State, name: string) => (JOB.test(normName(name)) ? '인' : guessUnit(s, 'mat', name) || guessUnit(s, 'unit', name));
/** 낱말로 짐작 (위에서부터 먼저 맞는 것) */
const WORK: [RegExp, string][] = [
  [/작업차|크레인|지게차|굴착기|굴삭기|백호|덤프|트럭|살수차|신호수|장비임대/, '일'], [/운반|상차|하차|철근|강재제작|잡철물|용접봉/, 'Ton'], [/비계|동바리/, '㎡'],
  [/천공|앵커|볼트|받침|배수구|교좌|표지판|점검구/, '개소'], [/터파기|되메우기|굴착|잔토|콘크리트타설|무수축|몰탈타설|구조물헐기|깨기/, '㎥'],
  [/실링|실란트|주입|균열|줄눈|절단|커팅|난간|방호벽|배수관|파이프|조인트|차선/, 'm'], [/도장|재도장|방수|포장|거푸집|청소|표면|바탕|단면|보수|보강|양생|접합|제거|치핑|미장|도포|시트|설치및해체/, '㎡'], [/시험|조사|측량|검사|이동|반입|반출/, '회'], [/작성|관리|가설|기타|임시/, '식'],
];
const MATS: [RegExp, string][] = [[/경유|휘발유|도료|페인트|프라이머|신너|희석제|오일|방수제/, 'ℓ'], [/볼트|너트|앵커|철물|핀|캡|클램프|받침/, '개'], [/강관|파이프|호스|각재|로프|전선/, 'm'], [/철근|철판|강판|형강|H형강/, 'Ton'], [/시멘트|몰탈|에폭시|수지|용접봉|퍼티|접착제/, 'kg'], [/레미콘|콘크리트|모래|자갈|골재|목재/, '㎥'], [/합판|시트|부직포|망|필름|매트/, '㎡'], [/날|비트|커터/, '개']];
export function guessUnit(s: State, k: BKind, name: string): string {
  const n = normName(name); if (n.length < 2 || k === 'labor' || k === 'mach') return '';
  const l = named(s, k).map(([a, u]) => [normName(a), u] as const), same = l.find(([a]) => a === n);
  if (same) return same[1];
  // 이름이 서로 들어 있는 것 가운데 가장 길게 겹치는 것
  const near = l.filter(([a]) => a.length >= 3 && n.length >= 3 && (a.includes(n) || n.includes(a))).sort((x, y) => Math.min(y[0].length, n.length) - Math.min(x[0].length, n.length))[0];
  return near?.[1] ?? (k === 'mat' ? MATS : WORK).find(([re]) => re.test(n))?.[1] ?? '';
}
/** 이 공사에서 많이 쓴 순서 */
function usedUnits(s: State): string[] {
  const c = new Map<string, number>(); for (const [, u] of [...named(s, 'unit'), ...named(s, 'mat')]) c.set(u.trim(), (c.get(u.trim()) ?? 0) + 1);
  return [...c].sort((a, b) => b[1] - a[1]).map(([u]) => u);
}
export function UnitPick({ value, onSave, cls = 'nsel un' }: { value: string; onSave: (v: string) => void; cls?: string }) {
  const { s } = useStore(), [own, setOwn] = useState(false), box = useRef<HTMLSpanElement>(null), used = useMemo(() => usedUnits(s), [s.basis, s.design]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { if (own) { const i = box.current?.querySelector('input'); i?.focus(); i?.select(); } }, [own]);
  if (own) return <span ref={box} className="unb" onBlur={() => setOwn(false)}><Box text label="단위 직접입력" placeholder="단위" className={cls === 'dt' ? 'dt' : 'cc'} value={value} onSave={(v) => onSave(v.trim())} /></span>;
  const more = COMMON.filter((u) => !used.includes(u)), opt = (u: string) => <option key={u} value={u}>{u}</option>;
  return <select className={cls} aria-label="단위" value={value} onChange={(e) => (e.target.value === '*' ? setOwn(true) : onSave(e.target.value))}>
    <option value="">단위</option><option value="*">직접입력</option>{value && !used.includes(value) && !more.includes(value) && opt(value)}<optgroup label="이 공사에서 쓰는 단위">{used.map(opt)}</optgroup><optgroup label="자주 쓰는 단위">{more.map(opt)}</optgroup></select>;
}
