// 기성내역서 금회 — 표의 수량 칸에 금회 수량을 바로 쓴다. 오른쪽에 계약 · 전회 · 누계 수량을 같이 보인다 (화면에만)
import { useMemo, useState } from 'react';
import { docSheets, type Book } from '../book';
import { rowsOf } from '../book/nae';
import { flatten, lineAmount, type Sheet } from '../engine';
import type { GCell, GRow } from '../grid';
import { pickFile, readQtyXlsx } from '../importXlsx';
import { cumTotal } from '../model/model';
import { useStore } from '../store';
import { exportXlsx } from '../xlsx';
import { Box, SpecTable, fmt, numIn, won0 } from './parts';

const r4 = (v: number) => +v.toFixed(4);
const leaves = (sh: Sheet) => sh.sections.flatMap((x) => flatten(x.lines)).map((r) => r.line).filter((l) => !l.children);
const nk = (x: string) => x.replace(/\s+/g, '');

export function RoundNae({ book, i }: { book: Book; i: number }) {
  const { s, set, model: m, toast } = useStore(), d = m.rounds[i], r = s.rounds[i], lock = r.status === '확정', [subs, setSubs] = useState(false);
  const built = book.get(`nae:round${i}`), rows = rowsOf(built);
  const at = useMemo(() => { const q = (sh: Sheet) => new Map(leaves(sh).map((l) => [l.id, r4(l.qty)])); return { base: q(d.contract.sheet), prev: q(d.prev), now: q(d.sheet), cum: q(d.cum) }; }, [d]);
  const over = [...at.base].filter(([id, v]) => (at.cum.get(id) ?? 0) > v + 1e-9).length;
  const write = (add: Record<string, number>) => set((st) => {
    const progress = { ...st.progress };
    for (const [id, v] of Object.entries(add)) { const p = [...(progress[id] ?? [])]; while (p.length <= i) p.push(0); p[i] = r4(v); progress[id] = p; }
    return { ...st, progress };
  });

  /** 작업일보 · 물량 집계 엑셀의 품명 · 규격 · 수량을 금회 수량으로 */
  const bring = async () => {
    const f = await pickFile('.xlsx,.xls'); if (!f) return;
    let got: ReturnType<typeof readQtyXlsx>;
    try { got = readQtyXlsx(f.buf); } catch { toast('엑셀을 읽지 못했습니다'); return; }
    if (!got.length) { toast('품명과 수량 머리글이 있는 시트를 찾지 못했습니다'); return; }
    const items = leaves(d.contract.sheet), add: Record<string, number> = {}, miss: string[] = [];
    for (const g of got) { const x = items.filter((l) => nk(l.name) === nk(g.name) && (!g.spec || nk(l.spec) === nk(g.spec))); if (x.length === 1) add[x[0].id] = (add[x[0].id] ?? 0) + g.qty; else miss.push(g.name); }
    write(add);
    toast(`${f.name}: ${got.length - miss.length}줄을 금회 수량으로 넣었습니다${miss.length ? `. 맞는 항목이 없거나 여러 개인 ${miss.length}줄은 넣지 않았습니다 (${miss.slice(0, 3).join(', ')}${miss.length > 3 ? ' 등' : ''})` : ''}`);
  };
  const inspect = async () => {
    const J = d.contract.cost.total, cum = cumTotal(m, i), won = (v: number) => ({ v, z: '#,##0"원"' });
    const form = { name: '기성부분 검사원', widths: [18, 60], head: [], landscape: false, rows: [
      ['기 성 부 분  검 사 원'], [], ['공 사 명', s.info.name], ['발 주 처', s.info.client], ['계 약 금 액', won(J)], ['기 성 회 차', `${r.name} (${r.status})`],
      ['금회 기성금액', won(d.cost.total)], ['누계 기성금액', won(cum)], ['기 성 률', { f: 'IF(B5=0,0,B8/B5)', v: J ? cum / J : 0, z: '0.00%' }], ['검사 요청일', new Date().toLocaleDateString('ko-KR')], [],
      ['위 공사의 기성부분에 대하여 검사를 요청합니다.'], [], ['', '신청인 (현장대리인) :                         (인)']] };
    toast(await exportXlsx(`기성부분 검사원 ${r.name} ${s.info.name}.xlsx`, [form, ...docSheets(s, m, [`round${i}`])]) ? '기성부분 검사원을 내려받았습니다' : '이 화면에서는 내려받기가 막혀 있습니다');
  };

  const cell = (c: GCell, g: GRow) => {
    const x = rows[g.R]; if (lock || !x || x.group || c.C !== 2) return undefined;
    const v = at.now.get(x.id) ?? 0;
    return <Box col="q" label={`${g.cells[0]?.text.trim() ?? ''} 금회 수량`} placeholder="0" className={v ? 'chd' : ''} value={fmt(v)} onSave={(t) => write({ [x.id]: numIn(t) ?? 0 })} />;
  };
  const side = (g: GRow) => {
    const x = rows[g.R]; if (!x || x.group) return null;
    const b = at.base.get(x.id) ?? 0, c = at.cum.get(x.id) ?? 0, bad = c > b + 1e-9;
    return <span className="rq"><span>{won0(b)}</span><span>{won0(at.prev.get(x.id))}</span><span className={bad ? 'bad' : ''} title={bad ? '누계가 계약 수량보다 많습니다' : undefined}>{won0(c)}</span></span>;
  };
  const subRows = () => m.subs.map((x) => { const ls = leaves(x.sheet), sum = (q: Map<string, number>) => ls.reduce((a, l) => a + lineAmount({ ...l, qty: q.get(l.id) ?? 0 }).t, 0), all = ls.reduce((a, l) => a + lineAmount(l).t, 0), c = sum(at.cum); return [x.vendor, x.trade, won0(all), won0(sum(at.now)), won0(c), all ? `${((c / all) * 100).toFixed(1)}%` : '']; });
  return <>
    <div className="edb fix"><span>{lock ? `${r.name}는 확정되어 수량을 고칠 수 없습니다. 고치려면 위에서 작성 중으로 바꾸세요.` : '수량 칸에 금회 수량을 쓰면 기성금액까지 바로 계산됩니다.'}</span>
      {!lock && <button type="button" className="ob" title="작업일보나 물량 집계 엑셀의 품명, 규격, 수량을 금회 수량으로 넣습니다" onClick={bring}>엑셀에서 수량 가져오기</button>}
      <button type="button" className="ob" onClick={inspect}>기성부분 검사원</button>
      {m.subs.length > 0 && <button type="button" className="ob" aria-expanded={subs} onClick={() => setSubs(!subs)}>하도급 기성 보기</button>}
      {over > 0 && <b style={{ color: '#B3261E' }}>누계가 계약 수량보다 많은 항목 {over}개</b>}</div>
    <div className="pane">
      {subs && <div style={{ padding: '8px 16px 16px' }}><table className="sp" aria-label="하도급 기성" style={{ maxWidth: 760 }}><thead><tr>{['하도급사', '공종', '하도급 직접공사비', '금회 기성', '누계 기성', '누계 진도'].map((t) => <th key={t} scope="col">{t}</th>)}</tr></thead><tbody>{subRows().map((x, k) => <tr key={k}>{x.map((t, j) => <td key={j} className={j > 1 ? 'rt' : ''}>{t}</td>)}</tr>)}</tbody></table></div>}
      <SpecTable spec={built.spec} label={`기성내역서 ${r.name} 금회`} cell={cell} extra={{ head: '수량 비교', sub: <span className="rq"><span>계약</span><span>전회</span><span>누계</span></span>, w: 30, cell: side }} /></div>
  </>;
}
