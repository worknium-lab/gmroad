// 원하도급대비 · 하도급내역서 표 — 제경비를 하도급에 반영할지 비목마다 체크한다 (체크 칸은 화면에만 보임)
import type { Book } from '../book';
import type { CostRow } from '../engine';
import { SUB_MODE } from '../model/model';
import { subx } from '../model/work';
import { useStore } from '../store';
import { SpecTable } from './parts';

export function CmpTable({ book, i, part, label, onFee, des }: { book: Book; i: number; /** 설계가 대비 */ des?: boolean; part: 'cost' | 'nae'; label: string; onFee: () => void }) {
  const { setWork, model: m, ro } = useStore(), x = m.subs[i], built = book.get(`${part}:${des ? 'dcmp' : 'cmp'}${i}`);
  const keyAt = (R: number) => (part === 'cost' ? (built.more?.tpl as CostRow[])[R - 3]?.key : (built.more?.fees as Record<number, string>)[R]), fee = new Map(x.fees.map((f) => [f.key as string, f]));
  const put = (keys: string[], on: boolean) => setWork((w) => { const o = subx(w, x.id); return { subx: { ...w.subx, [x.id]: { ...o, mode: { ...o.mode, ...Object.fromEntries(keys.map((k) => [k, on ? SUB_MODE[k as 'il'] ?? 'fix' : 'none'])) } } } }; });
  const off = x.fees.filter((f) => x.mode(f.key) === 'none').map((f) => f.key as string), n = x.fees.length - off.length;
  const tick = (R: number) => {
    if (part === 'cost' && R === 2) return '하도급\n반영';
    const f = fee.get(keyAt(R) ?? ''); if (!f) return null;
    const on = x.mode(f.key) !== 'none';
    return <input type="checkbox" checked={on} aria-label={`${f.name} 하도급에 반영`} title={on ? '하도급에 반영합니다. 끄면 원도급 부담입니다' : '원도급 부담입니다. 켜면 하도급에 반영합니다'} onChange={() => put([f.key], !on)} />;
  };
  if (ro) return <SpecTable spec={built.spec} label={label} rowCls={(r) => (off.includes(keyAt(r.R) ?? '') ? 'nofee' : '')} />;      // 보기만 할 때는 체크 칸 없이
  return <><div className="edb"><span>제경비 {x.fees.length}개 중 {n}개를 {x.vendor} 하도급에 반영합니다. 맨 오른쪽 칸에서 체크한 비목만 하도급대상액과 하도급액에 들어가고, 끄면 원도급 부담입니다.{des && ' 하도급대상액(설계)은 설계 단가와 설계 요율로 계산합니다.'}</span>
    <button type="button" className="ob" disabled={!off.length} onClick={() => put(off, true)}>모두 반영</button><button type="button" className="ob" disabled={!n} onClick={() => put(x.fees.map((f) => f.key), false)}>모두 빼기</button><button type="button" className="ob" onClick={onFee}>금액과 계산 방법 정하기</button></div>
    <SpecTable spec={built.spec} label={label} rowCls={(r) => (off.includes(keyAt(r.R) ?? '') ? 'nofee' : '')} extra={{ head: '하도급\n반영', w: part === 'cost' ? 8 : 10.5, cell: (r) => tick(r.R) }} /></>;
}
