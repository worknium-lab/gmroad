// 기본정보 · 근거 시트 (노임 · 자재 · 견적 · 기계경비 · 단가산출 · 일위대가)
import {
  baseOnly, blankLine, floor, findWage, wageName, calcEval, calcPrice, machinePrice, normName, qOf, quotePrice, wageOf, MAT_REF, MACH_REF, WAGE_REF,
  type BKind, type BNode, type CalcDef, type CalcLine, type CostKey, type CostRates, type Line, type Price, type UnitDef,
} from '../engine';
import { COST_NAME } from '../model/model';
import { FMT_QTY, type Cell } from '../xlsx';
import { scopeOf } from './scope';
import { Book, PCT, T0, fx, inp, mergeH, mergeV, ranges, sumF, titleRows, type Maker } from './core';

const C3 = ['l', 'm', 'e'] as const;
type Col = typeof C3[number];
/** 요율 이름 → 비목 */
export const RATE_KEYS: (keyof CostRates)[] = ['il', 'ind', 'emp', 'health', 'pension', 'care', 'retire', 'machGuar', 'safety', 'env', 'subGuar', 'etc', 'gen', 'profit', 'vat'];

/** 기본정보 — 여기 값을 고치면 이어진 내역서가 모두 다시 계산된다 */
export const info: Maker = (b, out) => {
  const { s, m } = b, w = m.w, rows = out.spec.rows;
  rows.push(['기본정보'], ['파란 글자를 고치면 이어진 내역서가 모두 다시 계산됩니다'], ['구분', '값', '설명', '']);
  const put = (key: string, label: string, c: Cell, note = '') => { rows.push([label, c, note, '']); out.at[key] = `B${rows.length}`; };
  const L = { align: 'left' as const };
  put('name', '공사명', inp(s.info.name, L)); put('client', '발주처', inp(s.info.client, L));
  put('main', '도급사', inp(w.org.main, L)); put('addr', '도급사 주소', inp(w.org.addr, L)); put('rep', '도급사 대표자', inp(w.org.rep, L));
  put('bid', '낙찰률', inp(s.bidRate, { z: '0.000####%' }), '도급 단가 = TRUNC(설계 단가 × 낙찰률, 0)');
  put('contractJ', '계약 도급액', w.contractJ ? inp(w.contractJ) : '', w.contractJ ? '계산 금액과의 차이는 이윤에서 정리' : '정하지 않음 (계산한 금액 그대로)');
  put('tech', '기술사용료', inp(w.tech), '낙찰률 · 이윤을 곱하지 않음');
  rows.push([], ['원가계산서 요율', '설계 요율', '도급 요율', '고정 비목']);
  const bold = [rows.length - 1];
  const fixed = new Set<string>(m.start.cost.rows.filter((r) => r.fixed).map((r) => r.key));
  for (const k of RATE_KEYS) {
    rows.push([k === 'vat' ? '부가가치세' : COST_NAME[k], inp(m.R0[k], { z: '0.0###%' }), inp(m.R[k], { z: '0.0###%' }), fixed.has(k) ? '설계 금액 그대로' : '']);
    out.at[`r0.${k}`] = `B${rows.length}`; out.at[`r.${k}`] = `C${rows.length}`;
  }
  m.subs.forEach((x, k) => {
    const sx = w.subx[x.id];
    rows.push([], [`하도급사 ${k + 1}`, '', '', '']); bold.push(rows.length - 1);
    put(`v${k}.name`, '상호', inp(x.vendor, L)); put(`v${k}.addr`, '주소', inp(sx?.addr ?? '', L)); put(`v${k}.rep`, '대표자', inp(sx?.rep ?? '', L));
    put(`v${k}.rate`, '하도급률', inp(x.rate, { z: '0.000####%' }), '하도급 단가 = TRUNC(도급 단가 × 하도급률, 0)');
    put(`v${k}.trunc`, '대상액 끝수 버림', inp(sx?.trunc ?? 1000), '하도급대상 공급가액을 이 단위 아래로 버림');
    if (sx?.goal) put(`v${k}.goal`, '맞출 하도급대상액', inp(sx.goal), '직접 적은 금액 (부가세 포함). 차이는 하도급대상 이윤에서 정리');
    if (sx?.goalS) put(`v${k}.goalS`, '맞출 하도급액', inp(sx.goalS), '직접 적은 금액 (부가세 포함). 차이는 하도급 이윤에서 정리');
  });
  Object.assign(out.spec, { widths: [26, 30, 34, 18], head: [2], bold, landscape: false, colAlign: { 3: 'center' } });
};

const tableOf = (b: Book, out: Parameters<Maker>[1], title: string, heads: string[], widths: number[], colAlign: Record<number, 'center' | 'left'>) => {
  out.spec.rows.push(...titleRows(b, title), heads);
  Object.assign(out.spec, { widths, head: [2], colAlign, landscape: false });
  return out.spec.rows;
};

/** 이 시트가 쓰는 근거. 'n:' 시트는 신규 항목이 쓰는 근거만, 나머지는 기존 근거만 싣는다 */
export interface RowRef { n: BNode; part: string; i?: number }
function ctx(b: Book, id: string) {
  const isN = id.startsWith('n:'), sc = isN ? scopeOf(b.s, b.m, b.draft) : null, B = sc ? sc.B : baseOnly(b.s.basis), info: Record<number, RowRef> = {};
  const sid = (x: string) => (isN ? `n:${x.replace('Sum', '')}` : x);
  return { isN, B, sid, info, lab: (k: BKind, no: string) => sc?.label(k, no) ?? no, t: (x: string) => (isN ? `신규 ${x}` : x) };
}
/** 신규 시트의 비고 — 기존 근거를 그대로 쓴 것은 원래 번호를 적는다 */
const origin = (isN: boolean, chg: boolean | undefined, no: string, note = '') => (isN && !chg ? no : note);

export const wage: Maker = (b, out, id) => {
  const { B, isN, info, t } = ctx(b, id);
  const rows = tableOf(b, out, isN ? t('노무비') : '노임단가', ['직종', '단위', '하루 노임', '비고'], [34, 8, 16, 22], { 1: 'center' });
  for (const [key, w] of Object.entries(B.wages)) { info[rows.length] = { n: { k: 'labor', id: key }, part: 'head' }; rows.push([w.name, w.unit || '인', inp(wageOf(w)), origin(isN, w.chg, '기존 노임', w.code || '')]); if (w.chg) out.at[key] = `C${rows.length}`; else out.at[normName(key)] ??= out.at[normName(w.name)] = `C${rows.length}`; }
  out.more = { rows: info };
};
export const mat: Maker = (b, out, id) => {
  const { B, isN, info, t } = ctx(b, id);
  const rows = tableOf(b, out, isN ? t('재료비') : '재료비 단가', ['품명', '규격', '단위', '단가', '비고'], [34, 30, 8, 15, 16], { 2: 'center' });
  for (const m of Object.values(B.mats)) { info[rows.length] = { n: { k: 'mat', id: m.key }, part: 'head' }; rows.push([m.name, m.spec, m.unit, inp(m.price), origin(isN, m.chg, '기존 단가', m.note)]); out.at[m.key] = `D${rows.length}`; }
  out.more = { rows: info };
};
/** 견적단가 — 업체 견적 중 최저 · 평균 · 지정, 변경 신규 항목의 직접 입력 견적 */
export const quote: Maker = (b, out) => {
  const { s } = b, qs = s.basis.quotes ?? [], est = [...(s.past ?? []).flatMap((p) => p.co.added), ...s.change.added].filter((l) => !l.link && (l.lu || l.mu || l.eu));
  const n = Math.max(1, ...qs.map((q) => q.vendors.length));
  const rows = tableOf(b, out, '견적단가', ['번호', '품명', '규격', '단위', '노무비', '재료비', '경비', '정한 방법', ...Array.from({ length: n }, (_, i) => `견적 ${i + 1}`)], [12, 26, 22, 7, 13, 13, 13, 11, ...Array(n).fill(13)], { 3: 'center', 7: 'center' });
  out.spec.landscape = true;
  for (const q of qs) {
    const R = rows.length + 1, a = `I${R}`, z = `${String.fromCharCode(72 + n)}${R}`, v = quotePrice(q);
    const f = q.method === 'pick' ? `${String.fromCharCode(73 + (q.pick ?? 0))}${R}` : q.method === 'avg' ? T0(`AVERAGE(${a}:${z})`) : `MIN(${a}:${z})`;
    rows.push([q.no, q.name, q.spec, q.unit, ...C3.map((c): Cell => (q.col === c ? fx(f, v) : 0)), { min: '최저', avg: '평균', pick: '지정' }[q.method], ...Array.from({ length: n }, (_, i): Cell => (q.vendors[i]?.price > 0 ? inp(q.vendors[i].price) : ''))]);
    C3.forEach((c, i) => { out.at[`${q.no}.${c}`] = `${'EFG'[i]}${R}`; });
  }
  for (const l of est) {
    const R = rows.length + 1;
    rows.push([l.ref || '견적', l.name, l.spec, l.unit, inp(l.lu), inp(l.mu), inp(l.eu), '직접 입력', ...Array(n).fill('')]);
    C3.forEach((c, i) => { out.at[`new:${l.id}.${c}`] = `${'EFG'[i]}${R}`; });
  }
};

/** 기계경비 — 손료(가격 × 계수) · 연료 · 잡품 · 운전사 노임 */
export const mach: Maker = (b, out, id) => {
  const { B, isN, sid, info, lab, t } = ctx(b, id), block: Record<string, [number, number]> = {}, rows = out.spec.rows, style: Record<number, 'group'> = {};
  rows.push(...titleRows(b, t('기계경비 (시간당)')), ['번호', '기계 · 항목', '규격', '가격 · 수량', '계수 · 단가', '합계', '노무비', '재료비', '경비', '비고']);
  for (const [k, p] of Object.entries(B.fuel ?? {})) { rows.push(['', `${k} 단가`, '', '', inp(p), '', '', '', '', '원/ℓ']); out.at[`fuel.${k}`] = `E${rows.length}`; }
  for (const d of B.machines ?? []) {
    const c = machinePrice(B, d), H = rows.length + 1, e: string[] = [], mark = (part: string, i?: number) => { info[rows.length] = { n: { k: 'mach', id: d.no }, part, i }; };
    mark('head'); rows.push([]); style[H - 1] = 'group';
    for (const [i, x] of d.losses.entries()) { const R = rows.length + 1; mark('loss', i); rows.push(['', `손료 ${x.name}`.trim(), '', inp(x.price), inp(x.coef), '', '', '', fx(`TRUNC(D${R}*E${R}*0.0000001,1)`, Math.floor(x.price * x.coef) / 1e7 < 0 ? 0 : Math.floor(x.price * x.coef * 1e-6 + 1e-6) / 10), '가격 × 계수 × 10⁻⁷']); e.push(`I${R}`); }
    const F = rows.length + 1;
    const fr = out.at[`fuel.${d.fuel}`];
    mark('fuel'); rows.push(['', d.fuel || '연료', 'ℓ/hr', inp(d.fuelQty), d.fuelPrice !== undefined ? inp(d.fuelPrice) : fr ? fx(fr, B.fuel?.[d.fuel] ?? 0) : 0, '', '', fx(`TRUNC(D${F}*E${F},1)`, c.fuelAmt), '', '']);
    mark('sundry'); rows.push(['', '잡품', '주연료의 %', inp(d.sundry), fx(`H${F}`, c.fuelAmt), '', '', fx(`TRUNC(E${F + 1}*D${F + 1}/100,1)`, c.sundryAmt), '', '']);
    const wk = normName(d.operator), has = b.has(sid('wage'), wk), w = findWage(B, d.operator);
    mark('op'); rows.push(['', wageName(B, d.operator) || '운전사', '1/8 × 16/12 × 25/20', 1, has ? fx(b.ref(sid('wage'), wk), w ? wageOf(w) : 0) : 0, '', fx(`TRUNC(E${F + 2}*(1/8)*(16/12)*(25/20),1)`, c.op), '', '', '']);
    block[d.no] = [H - 1, rows.length];
    rows[H - 1] = [lab('mach', d.no), d.name, d.spec, '', '', fx(`G${H}+H${H}+I${H}`, c.total.l + c.total.m + c.total.e), fx(T0(`G${F + 2}`), c.total.l), fx(T0(`H${F}+H${F + 1}`), c.total.m), fx(T0(e.join('+') || '0'), c.total.e), origin(isN, d.chg, `기계경비 ${d.no}`, d.note)];
    C3.forEach((k, i) => { out.at[`${d.no}.${k}`] = `${'GHI'[i]}${H}`; });
  }
  Object.assign(out.spec, { widths: [isN ? 11 : 8, 28, 22, 15, 13, 13, 13, 13, 13, 20], head: [2], rowStyle: style, colFmt: { 3: '#,##0.####', 4: '#,##0.####', 6: '#,##0.#', 7: '#,##0.#', 8: '#,##0.#' } });
  out.more = { rows: info, block };
};
export const machSum: Maker = (b, out) => {
  const rows = tableOf(b, out, '기계경비 총괄표', ['번호', '기계', '규격', '시간당 합계', '노무비', '재료비', '경비'], [10, 30, 26, 15, 14, 14, 14], { 0: 'center' });
  const B = baseOnly(b.s.basis);
  for (const d of B.machines ?? []) {
    const t = machinePrice(B, d).total, R = rows.length + 1;
    rows.push([d.no, d.name, d.spec, fx(`E${R}+F${R}+G${R}`, t.l + t.m + t.e), ...C3.map((k) => fx(b.ref('mach', `${d.no}.${k}`), t[k]))]);
  }
};

/* ---------- 단가산출 ---------- */
const nf = (x: number) => x.toLocaleString('ko-KR', { maximumFractionDigits: 6 });
const pad = (ln: CalcLine, t: string) => '  '.repeat(Math.max(0, (ln as { ind?: number }).ind ?? 0)) + t;
/** 산출 근거 시트: 줄마다 단가 칸(다른 시트에서 옴) × 계수 = 금액 (소수 첫째 자리 아래 버림), 합계는 원 미만 버림 */
export const calc: Maker = (b, out, id) => {
  const { B, isN, sid, info, lab, t } = ctx(b, id), rows = out.spec.rows, style: Record<number, 'group' | 'sum'> = {};
  rows.push(...titleRows(b, t('단가산출')), ['번호', '산출 근거', '적용 단가', '노무비', '재료비', '경비', '합계', '비고']);
  const block: Record<string, [number, number]> = {};
  const wageRef = (n: string): string | null => (b.has(sid('wage'), normName(n)) ? b.ref(sid('wage'), normName(n)) : null);
  const at = { l: 'D', m: 'E', e: 'F' } as const;
  for (const c of B.calcs) {
    const H = rows.length + 1, tot = calcPrice(B, c);
    info[H - 1] = { n: { k: 'calc', id: c.no }, part: 'head' }; rows.push([]); style[H - 1] = 'group';
    const sum: Record<Col, string[]> = { l: [], m: [], e: [] };
    const amt = (label: string, col: Col, price: Cell, f: string | null, v: number, note = '') => {
      const R = rows.length + 1;
      rows.push(['', label, price, ...C3.map((k): Cell => (k !== col ? '' : f ? fx(f.replace(/@/g, `C${R}`), v) : inp(v))), '', note]);
      sum[col].push(`${at[col]}${R}`);
      return R;
    };
    if (c.lines?.length) lined(c, amt); else plain(c, amt);
    rows[H - 1] = [lab('calc', c.no), `${c.name}${c.unit ? ` (${c.unit}당)` : ''}`, '', ...C3.map((k) => fx(T0(sum[k].join('+') || '0'), tot[k])), fx(`D${H}+E${H}+F${H}`, tot.l + tot.m + tot.e), origin(isN, c.chg, c.no)];
    C3.forEach((k) => { out.at[`${c.no}.${k}`] = `${at[k]}${H}`; });
    out.at[`${c.no}.t`] = `G${H}`;
    block[c.no] = [H - 1, rows.length];
    rows.push([]);
  }
  Object.assign(out.spec, { widths: [isN ? 13 : 10, 56, 14, 14, 14, 14, 14, 16], head: [2], rowStyle: style, landscape: true, colFmt: { 2: '#,##0.##', 3: '#,##0.#', 4: '#,##0.#', 5: '#,##0.#' }, colAlign: { 0: 'center' } });
  out.more = { block, rows: info };

  type Amt = (label: string, col: Col, price: Cell, f: string | null, v: number, note?: string) => number;
  function lined(c: CalcDef, amt: Amt) {
    const ev = calcEval(B, c), labor: string[] = [], then: Price = { l: 0, m: 0, e: 0 };
    let Q = '', seg: Record<Col, string[]> = { l: [], m: [], e: [] }, segBase: Price = { l: 0, m: 0, e: 0 };
    const add = (col: Col, R: number, base: number) => { seg[col].push(`${at[col]}${R}`); segBase[col] += base; then[col] += base; };
    for (const [i, r] of ev.rows.entries()) {
      const ln = r.line;
      if (!(ln.k === 'sub' && ln.final)) info[rows.length] = { n: { k: 'calc', id: c.no }, part: ln.k, i };
      if (ln.k === 'text') rows.push(['', pad(ln, ln.text), '', '', '', '', '', ln.ref ?? '']);
      else if (ln.k === 'labor') {
        const ref = wageRef(ln.wage), R = amt(pad(ln, `${wageName(B, ln.wage)} × ${nf(ln.n)}인${ln.div && ln.div !== 1 ? ` ÷ ${nf(ln.div)}${ln.per ?? ''}` : ''}`), 'l', ref ? fx(ref, r.price ?? 0) : r.price ?? 0, `TRUNC(@*${ln.n}${ln.div && ln.div !== 1 ? `/${ln.div}` : ''},1)`, r.now);
        add('l', R, ln.base); labor.push(`D${R}`);
      } else if (ln.k === 'mat') {
        const ref = b.has(sid('mat'), ln.mat) ? b.ref(sid('mat'), ln.mat) : null;
        const R = amt(pad(ln, `${ln.name}${ln.spec ? ` ${ln.spec}` : ''}${ln.f.map((x) => ` × ${nf(x.v)}${x.u ?? ''}`).join('')}`), 'm', ref ? fx(ref, r.price ?? 0) : r.price ?? 0, `TRUNC(@${ln.f.map((x) => `*${x.v}`).join('')},1)`, r.now);
        add('m', R, ln.base);
      } else if (ln.k === 'q') {
        const R = rows.length + 1;
        rows.push(['', pad(ln, `Q = 3,600 × ${ln.q} × ${ln.K} × ${ln.f} × ${ln.E} ÷ ${ln.Cm} (${ln.unit})`), fx(`ROUND(3600*${ln.q}*${ln.K}*${ln.f}*${ln.E}/${ln.Cm || 1},2)`, qOf(ln)), '', '', '', '', '']);
        Q = `C${R}`;
      } else if (ln.k === 'mach') {
        const md = B.machines?.find((x) => x.no === ln.machine), ref = md ? b.ref(sid('mach'), `${ln.machine}.${ln.col}`) : null;
        const R = amt(pad(ln, `${md ? `${md.name} ${md.spec}` : ln.machine} ${{ l: '노무비', m: '재료비', e: '경비' }[ln.col]}${ln.ops.map((o) => ` ${o.op} ${o.v === 'Q' ? 'Q' : nf(o.v)}${o.u ?? ''}`).join('')}`), ln.col, ref ? fx(ref, r.price ?? 0) : r.price ?? 0,
          `TRUNC(@${ln.ops.map((o) => `${o.op === '×' ? '*' : '/'}${o.v === 'Q' ? Q || 1 : o.v}`).join('')},1)`, r.now, lab('mach', ln.machine));
        add(ln.col, R, ln.base);
      } else if (ln.k === 'pct') {
        const R = amt(pad(ln, `노무비의 ${nf(ln.pct)}%`), ln.col, fx(labor.join('+') || '0', r.price ?? 0), `TRUNC(@*${ln.pct}/100,1)`, r.now);
        add(ln.col, R, ln.base);
      } else if (!ln.final) {
        const v = (k: Col) => r.cols?.[k];
        const R = rows.length + 1, diff = (k: Col) => Math.round(((ln.cols[k] ?? 0) - segBase[k]) * 10) / 10;
        rows.push(['', pad(ln, ln.label), '', ...C3.map((k): Cell => (v(k) === undefined ? 0 : fx(`TRUNC(${[...seg[k], ...(diff(k) || !seg[k].length ? [String(diff(k))] : [])].join('+').replace(/\+-/g, '-')},1)`, v(k)!))), fx(`D${R}+E${R}+F${R}`, r.now), ln.tag ?? '']);
        style[R - 1] = 'sum';
        seg = { l: [], m: [], e: [] }; segBase = { l: 0, m: 0, e: 0 };
      }
    }
    // 산출 줄로 풀리지 않은 금액 (원본 총괄 금액과의 차이)
    for (const k of C3) { const whole = Math.floor(then[k]) === c[k] && then[k]; const d = whole ? 0 : Math.round((c[k] - then[k]) * 1e4) / 1e4; if (d) { if (c.chg) info[rows.length] = { n: { k: 'calc', id: c.no }, part: `amt.${k}` }; amt(c.chg ? `직접 넣은 ${{ l: '노무비', m: '재료비', e: '경비' }[k]}` : '산출 줄에 없는 금액', k, '', null, d, c.chg ? '' : '원본 총괄 금액과의 차이'); } }
  }
  function plain(c: CalcDef, amt: Amt) {
    for (const k of C3) if (c[k] || (k === 'l' && !c.chg)) { if (c.chg) info[rows.length] = { n: { k: 'calc', id: c.no }, part: `amt.${k}` }; amt({ l: '노무비', m: '재료비', e: '경비' }[k], k, '', null, c[k], '산출 금액'); }
    if (!c.laborLines?.length && !c.machineLines?.length) return;
    // 노임 · 기계경비가 산출 당시와 달라진 만큼
    const p: string[] = []; let dl = 0;
    for (const ln of c.laborLines ?? []) {
      const w = findWage(B, ln.wage), ref = wageRef(ln.wage);
      if (!w || !ref) continue;
      const R = rows.length + 1, d = (wageOf(w) - w.old) * ln.mult; dl += d;
      rows.push(['', `${ln.wage} 노임 변동분 × ${nf(ln.mult)}`, fx(`${ref}-${w.old}`, wageOf(w) - w.old), '', '', '', '', '']); p.push(`C${R}*${ln.mult}`);
    }
    const f1 = (x: number) => Math.floor(x * 10 + 1e-6) / 10;
    const R = amt('노임 변동분 합계', 'l', '', `INT((${p.join('+') || '0'})*10)/10`, f1(dl));
    if (c.pctOfLabor) amt(`노임 변동분의 ${c.pctOfLabor.pct}%`, c.pctOfLabor.col, fx(`D${R}`, f1(dl)), `INT(@*${c.pctOfLabor.pct}/10)/10`, f1((f1(dl) * c.pctOfLabor.pct) / 100));
    for (const ml of c.machineLines ?? []) {
      const md = B.machines?.find((x) => x.no === ml.machine); if (!md) continue;
      const now = machinePrice(B, md).total[ml.col];
      amt(`${md.name} 기계경비 변동분 × ${nf(ml.mult)}`, ml.col, fx(`${b.ref(sid('mach'), `${ml.machine}.${ml.col}`)}-${ml.base}`, now - ml.base), `INT(@*${ml.mult}*10)/10`, f1((now - ml.base) * ml.mult), lab('mach', ml.machine));
    }
  }
};
export const calcSum: Maker = (b, out) => {
  const rows = tableOf(b, out, '단가산출 총괄표', ['번호', '품명', '단위', '합계', '노무비', '재료비', '경비'], [10, 46, 8, 14, 14, 14, 14], { 0: 'center', 2: 'center' });
  const B = baseOnly(b.s.basis);
  for (const c of B.calcs) {
    const p = calcPrice(B, c), R = rows.length + 1;
    rows.push([c.no, c.name, c.unit, fx(`E${R}+F${R}+G${R}`, p.l + p.m + p.e), ...C3.map((k) => fx(b.ref('calc', `${c.no}.${k}`), p[k]))]);
    C3.forEach((k, i) => { out.at[`${c.no}.${k}`] = `${'EFG'[i]}${R}`; });
    out.at[`${c.no}.t`] = `D${R}`;
  }
};

/* ---------- 일위대가 ---------- */
export const NAE_HEAD: Cell[][] = [['공종', '규격', '수량', '단위', '합계', '', '노무비', '', '재료비', '', '경비', '', '비고'], ['', '', '', '', '단가', '금액', '단가', '금액', '단가', '금액', '단가', '금액', '']];
export const NAE_W = [34, 22, 9, 6, 12, 15, 12, 15, 12, 15, 12, 14, 12];
export const naeMerges = (r0: number, at: number[] = [4, 6, 8, 10]) => [0, 1, 2, 3, 12].map((c) => mergeV(c, r0 + 1)).concat(at.map((c) => ({ s: { r: r0, c }, e: { r: r0, c: c + 1 } })));

/** 신규단가 총괄표 · 신규 일위대가 표 머리 (14칸) */
export const NEW_HEAD: Cell[][] = [['호표', '품명', '규격', '수량', '단위', '합계', '', '노무비', '', '재료비', '', '경비', '', '비고'], ['', '', '', '', '', '단가', '금액', '단가', '금액', '단가', '금액', '단가', '금액', '']];
export const NEW_MERGES = [0, 1, 2, 3, 4, 13].map((c) => mergeV(c, 3)).concat([5, 7, 9, 11].map((c) => mergeH(3, c, 2)));

export const unit: Maker = (b, out, id) => {
  const { m } = b, { B, isN, sid, info, lab, t: T } = ctx(b, id), rows = out.spec.rows, style: Record<number, 'group'> = {}, block: Record<string, [number, number]> = {}, bold: number[] = [], red: Record<number, string> = {};
  // 신규 일위대가는 맨 앞에 호표 칸이 있고, 호표마다 끝에 낙찰률 적용 줄이 붙는다
  const X = (c: string) => (isN ? String.fromCharCode(c.charCodeAt(0) + 1) : c), rated = new Set(isN ? scopeOf(b.s, b.m, b.draft).prices.filter((x) => x.kind === 'unit' && x.on.length).map((x) => x.node!.id) : []), perOf = (u: UnitDef) => (u.per && u.per > 0 ? u.per : 1);
  rows.push(...titleRows(b, isN ? '신 규 일 위 대 가' : T('일위대가')), ...(isN ? NEW_HEAD : NAE_HEAD.map((r, i) => (i ? r : ['품명', ...r.slice(1)]))));
  const d = B.lineDigits ?? 0, rd = (x: string) => `TRUNC(${x},${d})`;
  // 신규 일위대가는 호표끼리 바로 끌어 쓰므로 자리를 먼저 정한다
  const linesOf = (no: string) => (m.units.get(no)?.lines ?? []).filter((x) => b.draft || !blankLine(x.line));
  let at = 5; for (const u of B.units) { C3.forEach((c, i) => { out.at[`${u.no}.${c}`] = `${(!isN ? 'HJL' : perOf(u) === 1 ? 'IKM' : 'HJL')[i]}${at}`; }); at += linesOf(u.no).length + (isN ? 1 + (rated.has(u.no) ? 1 : 0) : 2); }
  for (const u of B.units) {
    const cu = m.units.get(u.no), n: BNode = { k: 'unit', id: u.no }, H = rows.length + 1, first = H + 1, keep: number[] = [];
    info[H - 1] = { n, part: 'head' }; rows.push([]); if (isN) bold.push(H - 1); else style[H - 1] = 'group';
    for (const lc of linesOf(u.no)) {
      const ln = lc.line, R = rows.length + 1, z = { l: 0, m: 0, e: 0 };
      info[R - 1] = { n, part: ln.id };
      let price: Record<Col, Cell> = { l: 0, m: 0, e: 0 }, note = ln.note ?? '', direct = false, pctCol: Col | '' = '';
      const p3 = (sheet: string, no: string, t: Price | undefined) => { const v = t ?? z; price = t ? { l: fx(b.ref(sheet, `${no}.l`), v.l), m: fx(b.ref(sheet, `${no}.m`), v.m), e: fx(b.ref(sheet, `${no}.e`), v.e) } : z; };
      if (ln.p) price = { l: ln.p.l ? inp(ln.p.l) : 0, m: ln.p.m ? inp(ln.p.m) : 0, e: ln.p.e ? inp(ln.p.e) : 0 };
      else if (ln.kind === 'labor') { const k = normName(ln.ref ?? ln.name); price.l = b.has(sid('wage'), k) ? fx(b.ref(sid('wage'), k), lc.price) : lc.price; }
      else if (ln.kind === 'mat') { const k = ln.ref ?? ''; price[ln.col ?? 'm'] = b.has(sid('mat'), k) ? fx(b.ref(sid('mat'), k), lc.price) : lc.price; }
      else if (ln.kind === 'unit') { p3(sid('unitSum'), ln.ref ?? '', m.units.get(ln.ref ?? '')?.total); note ||= lab('unit', ln.ref ?? ''); }
      else if (ln.kind === 'calc') { const c = B.calcs.find((x) => x.no === ln.ref); p3(sid('calcSum'), ln.ref ?? '', c && calcPrice(B, c)); note ||= lab('calc', ln.ref ?? ''); }
      else if (ln.kind === 'machine') { const k = B.machines?.find((x) => x.no === ln.ref); p3(sid('mach'), ln.ref ?? '', k && machinePrice(B, k).total); note ||= isN ? lab('mach', ln.ref ?? '') : `기계경비 ${ln.ref}`; }
      else if (ln.kind === 'pct') { pctCol = ln.col ?? 'e'; const bc = X({ l: 'H', m: 'J', e: 'L', t: 'F' }[ln.of ?? 'l']); price[pctCol] = R > first ? fx(`SUM(${bc}${first}:${bc}${R - 1})`, lc.price) : 0; }
      else { const c = ln.col ?? 'e'; if (ln.qty === 1) price[c] = inp(lc[c]); else direct = true; note ||= '금액 직접'; }
      if (ln.memo) note = [note, '참고 (합계 제외)'].filter(Boolean).join(', ');
      const a = C3.map((c, i): Cell => (direct ? (lc[c] ? inp(lc[c]) : 0) : pctCol && pctCol !== c ? 0 : fx((pctCol && u.chg ? (x: string) => `ROUND(${x},${d})` : rd)(`${X('C')}${R}*${X('GIK'[i])}${R}${pctCol ? '/100' : ''}`), lc[c])));
      const val = (c: Cell) => Number(typeof c === 'object' && c ? c.v : c) || 0;
      rows.push([...(isN ? [''] : []), '  ' + ln.name, ln.spec, inp(ln.qty), ln.unit, (pctCol && !isN) || direct ? '' : fx(`${X('G')}${R}+${X('I')}${R}+${X('K')}${R}`, val(price.l) + val(price.m) + val(price.e)), fx(`${X('H')}${R}+${X('J')}${R}+${X('L')}${R}`, lc.l + lc.m + lc.e), price.l, a[0], price.m, a[1], price.e, a[2], note]);
      if (!ln.memo) keep.push(R);
    }
    const t = cu?.total ?? { l: 0, m: 0, e: 0 };
    if (isN) {
      // 신규: 금액은 적은 수량만큼의 합계, 단가는 그것을 수량으로 나눈 1단위 값
      const per = perOf(u), whole = (c: Col) => Math.floor((cu?.lines ?? []).reduce((a, x) => a + (x.line.memo ? 0 : x[c]), 0) + 1e-6), w = C3.map(whole);
      const amt = (i: number) => fx(T0(sumF('SUM', ranges('IKM'[i], keep))), w[i]), one = (i: number): Cell => (per === 1 ? '' : fx(T0(`${'IKM'[i]}${H}/$D${H}`), t[C3[i]]));
      rows[H - 1] = [lab('unit', u.no), u.name, u.spec, u.chg ? inp(per) : per, u.unit, per === 1 ? '' : fx(`H${H}+J${H}+L${H}`, t.l + t.m + t.e), fx(`I${H}+K${H}+M${H}`, w[0] + w[1] + w[2]), one(0), amt(0), one(1), amt(1), one(2), amt(2), origin(isN, u.chg, u.no, u.note)];
      if (rated.has(u.no)) {
        // 1단위 단가 × 낙찰률. 수량이 1이 아니면 단가 칸에 적는다
        const R = rows.length + 1, bid = b.abs('info', 'bid'), q = b.s.bidRate, [P, S] = per === 1 ? ['IKM', 'G'] : ['HJL', 'F'], v = C3.map((c) => floor(t[c] * q)), sum = fx([...P].map((c) => `${c}${R}`).join('+'), v[0] + v[1] + v[2]), val = (i: number) => fx(T0(`${out.at[`${u.no}.${C3[i]}`]}*${bid}`), v[i]);
        const pair = (x: Cell): Cell[] => (S === 'G' ? ['', x] : [x, '']);
        rows.push(['', '  낙찰률 적용', fx(bid, q, { z: '0.000####%' }), fx(`ROUND(${bid}*100,6)`, Math.round(q * 1e8) / 1e6), '%', ...pair(sum), ...pair(val(0)), ...pair(val(1)), ...pair(val(2)), '']);
        red[R - 1] = 'FF0000'; C3.forEach((c, i) => { out.at[`rate.${u.no}.${c}`] = `${P[i]}${R}`; });
      }
    } else rows[H - 1] = [`${lab('unit', u.no)} ${u.name}`, u.spec, '', u.unit, '', fx(`H${H}+J${H}+L${H}`, t.l + t.m + t.e), '', fx(T0(sumF('SUM', ranges('H', keep))), t.l), '', fx(T0(sumF('SUM', ranges('J', keep))), t.m), '', fx(T0(sumF('SUM', ranges('L', keep))), t.e), origin(isN, u.chg, u.no, u.note)];
    block[u.no] = [H - 1, rows.length];
    if (!isN) rows.push([]);
  }
  if (!isN) Object.assign(out.spec, { widths: NAE_W, head: [2, 3], merges: naeMerges(2), rowStyle: style, colFmt: { 2: FMT_QTY }, colAlign: { 3: 'center' } });
  else {
    for (const r of rows.slice(4)) for (let c = 5; c < 13; c++) { const o = r[c]; if (typeof o === 'object' && o && typeof o.v === 'number' && !Number.isInteger(o.v)) r[c] = { ...o, z: FMT_QTY }; }
    // 편집 화면에서는 단위를 고르는 칸이 들어가게 조금 넓힌다
    Object.assign(out.spec, { widths: [b.draft ? 12.5 : 10, 30, 20, 9, b.draft ? 11 : 6, 12, 14, 12, 14, 12, 14, 12, 14, 12], head: [2, 3], merges: NEW_MERGES, bold, rowColor: red, landscape: true, colFmt: { 3: FMT_QTY, ...Object.fromEntries([5, 6, 7, 8, 9, 10, 11, 12].map((c) => [c, '#,##0;"△"#,##0;"-"'])) }, colAlign: { 0: 'center', 4: 'center' } });
  }
  out.more = { block, rows: info };
};
export const unitSum: Maker = (b, out) => {
  const rows = tableOf(b, out, '일위대가 총괄표', ['번호', '품명', '규격', '단위', '합계', '노무비', '재료비', '경비'], [12, 32, 24, 7, 14, 14, 14, 14], { 0: 'center', 3: 'center' });
  const us = baseOnly(b.s.basis).units;
  // 호표끼리 서로 끌어 쓰므로 자리를 먼저 정한다
  us.forEach((u, i) => { const R = 4 + i; C3.forEach((c, k) => { out.at[`${u.no}.${c}`] = `${'FGH'[k]}${R}`; }); out.at[`${u.no}.t`] = `E${R}`; });
  us.forEach((u, i) => { const t = b.m.units.get(u.no)?.total ?? { l: 0, m: 0, e: 0 }, R = 4 + i; rows.push([u.no, u.name, u.spec, u.unit, fx(`F${R}+G${R}+H${R}`, t.l + t.m + t.e), ...C3.map((c) => fx(b.ref('unit', `${u.no}.${c}`), t[c]))]); });
};

/** 내역 줄의 설계 단가를 근거 칸에서 끌어오는 수식 (없으면 입력값) */
export function designPrice(b: Book, l: Line, c: Col, isN = false): string | undefined {
  if (!l.link || !l.ref) return undefined;
  const r = l.ref, { B, sid } = ctx(b, isN ? 'n:' : '');
  const three = (sheet: string, no: string) => (l.asExpense ? (c === 'e' ? C3.map((k) => b.ref(sheet, `${no}.${k}`)).join('+') : undefined) : b.ref(sheet, `${no}.${c}`));
  if (r.startsWith(MAT_REF)) { const k = r.slice(MAT_REF.length); return c === (l.asExpense ? 'e' : 'm') && b.has(sid('mat'), k) ? b.ref(sid('mat'), k) : undefined; }
  if (r.startsWith(WAGE_REF)) { const k = normName(r.slice(WAGE_REF.length)); return c === (l.asExpense ? 'e' : 'l') && b.has(sid('wage'), k) ? b.ref(sid('wage'), k) : undefined; }
  if (r.startsWith(MACH_REF)) { const k = r.slice(MACH_REF.length); return B.machines?.some((x) => x.no === k) ? three(sid('mach'), k) : undefined; }
  if (B.units.some((u) => u.no === r)) return three(sid('unitSum'), r);
  if (B.calcs.some((x) => x.no === r)) return three(sid('calcSum'), r);
  if (B.quotes?.some((x) => x.no === r)) return three('quote', r);
  return undefined;
}
export const refText = (ref?: string) => (!ref ? '' : ref.startsWith(MAT_REF) ? '재료비' : ref.startsWith(MACH_REF) ? `기계경비 ${ref.slice(MACH_REF.length)}` : ref.startsWith(WAGE_REF) ? '노무비' : ref);
export type { CostKey };
export { PCT };
