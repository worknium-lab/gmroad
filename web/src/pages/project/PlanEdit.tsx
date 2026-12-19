// 8 안전관리 · 9 환경관리 · 10 품질시험 계획서 작성: 지난 공사 내용으로 채워 두고, 이번 공사에서 볼 곳만 장별로 확인 (2026-12-19 확정 시안 v11)
import { ReactNode, useState } from 'react';
import { ROLES, Role, money } from '../../lib/forms/common';
import { Form } from '../../lib/forms/paper';
import type { Field, Tpl } from '../../lib/forms/parts';
import { num } from '../../lib/forms/plans';
import { Modal, useToast } from '../../lib/ui';
import { digits, In, Paper } from './FormParts';
import { Forms, Past, stateText } from './FormEdit';
import { PastPick } from './GridEdit';

/** 여러 줄 값: 한 줄에 하나, 칸은 | . 치는 중인 빈 줄도 지우지 않음 (종이에서는 빠짐) */
const read = (s: string, n: number): string[][] => (s ? s.split('\n').map((l) => { const c = l.split('|'); return Array.from({ length: n }, (_, i) => c[i] || ''); }) : []);
const write = (r: string[][]) => r.map((x) => x.map((c) => c.replace(/[|\n]/g, ' ')).join('|')).join('\n');
const clean = (s: string) => s.replace(/[^\d.]/g, '');
type Col = { h: string; w: string; num?: boolean; money?: boolean; opts?: [string, string][] };
function Rows({ cols, rows, onChange, name, blank, calc, add }: { cols: Col[]; rows: string[][]; onChange: (r: string[][]) => void; name: string; blank: string[]; calc?: [string, (r: string[]) => string]; add: string }) {
  const set = (i: number, j: number, v: string) => onChange(rows.map((r, k) => (k === i ? r.map((c, m) => (m === j ? v : c)) : r)));
  return <><div className="pl-x"><table className="pl-t"><colgroup>{cols.map((c) => <col key={c.h} style={{ width: c.w }} />)}{calc && <col style={{ width: 96 }} />}<col style={{ width: 34 }} /></colgroup><thead><tr>{cols.map((c) => <th key={c.h}>{c.h}</th>)}{calc && <th className="r">{calc[0]}</th>}<th><span className="sr">지우기</span></th></tr></thead>
    <tbody>{rows.map((r, i) => <tr key={i}>{cols.map((c, j) => <td key={c.h}>{c.opts ? <select className="input" aria-label={`${name} ${i + 1} ${c.h}`} value={r[j]} onChange={(e) => set(i, j, e.target.value)}>{c.opts.map(([v, t]) => <option key={v} value={v}>{t}</option>)}</select>
      : <input className={'input' + (c.num || c.money ? ' r' : '')} aria-label={`${name} ${i + 1} ${c.h}`} inputMode={c.num || c.money ? 'decimal' : undefined} maxLength={60} value={c.money ? money(digits(r[j])) : r[j]} onChange={(e) => set(i, j, c.money ? digits(e.target.value) : c.num ? clean(e.target.value) : e.target.value)} />}</td>)}
      {calc && <td className="r">{calc[1](r)}</td>}<td><button className="pl-d" aria-label={`${name} ${i + 1} 지우기`} onClick={() => onChange(rows.filter((_, k) => k !== i))}>✕</button></td></tr>)}</tbody></table></div>
    <button className="btn sm gr-a" onClick={() => onChange([...rows, [...blank]])}>+ {add}</button></>;
}

/** 자재를 고르면 같이 들어가는 시험: [종목, 방법, 횟수, 구분]. 우리 회사가 전에 쓴 자재는 지난 계획서에서 읽음 */
const MATS: Record<string, string[][]> = {
  '무수축 그라우트': [['유하시간'], ['플로'], ['응결시간'], ['블리딩률'], ['팽창높이'], ['압축강도', '2', '의뢰'], ['염화물 함유량']].map(([n, c = '', w = '']) => [n, 'KS F 4044', c, w]),
  '단면보수 모르타르': [['휨강도'], ['압축강도', '2', '의뢰'], ['부착강도', '2', '의뢰'], ['길이변화율']].map(([n, c = '', w = '']) => [n, 'KS F 4042', c, w]),
};
const group = (rows: string[][]) => rows.reduce<string[][][]>((a, r) => { const l = a[a.length - 1]; if (l && l[0][0] === r[0]) l.push(r); else a.push([r]); return a; }, []);

export function PlanSide({ item, tpl, f, form, value, title, next, busy, miss, onSave, onPdf, onHwp, onCommon, onPerson }: { item: string; tpl: Tpl; f: Forms; form: Form; value: (k: string) => string; title: string; next?: string; busy: string; miss: number; onSave: (ask?: string) => void; onPdf: () => void; onHwp: () => void; onCommon: () => void; onPerson: (r: Role) => void }) {
  const toast = useToast(), own = f.val(item), from = own._from as { id: string; name: string; at: string } | undefined, ok: string[] = own._ok || [], olds = f.olds.filter((x) => x.item === item), chs = tpl.chs!;
  const fld = (k: string) => tpl.fields.find((d) => d.k === k)!, filled = (d: Field) => !!value(d.k).replace(/[|\s]/g, '');
  /** 비었거나(넣기) 지난 공사 값이라 확인할 칸 */
  const todo = (d: Field) => (!filled(d) ? d.must !== false : !!(d.ask && from && !ok.includes(d.k))), noName = (r: Role) => !f.c.people[r]?.name;
  const count = (i: number) => chs[i].fields.filter((k) => todo(fld(k))).length + (chs[i].people || []).filter((r) => noName(r) && !(i && chs[i - 1].people?.includes(r))).length;
  const left = chs.reduce((a, _, i) => a + count(i), 0);
  const [cur, setCur] = useState(() => Math.max(0, chs.findIndex((_, i) => count(i) > 0))), [big, setBig] = useState(false), [pick, setPick] = useState(false), [open, setOpen] = useState<string | number>('');
  const ch = chs[cur], set = (k: string, v: string) => f.set(item, k, v);
  const bring = (x: Past) => { if (f.data?.[item] && !confirm('지금 넣은 내용을 지우고 이 공사의 내용으로 바꿀까요?')) return; const old = f.data?.[item]; f.put(item, { ...f.carry(x), ...(old?._doc ? { _doc: old._doc, _sig: old._sig } : {}) }); setPick(false); toast(`'${x.projects?.name || '지난 공사'}'에서 가져왔습니다`); };
  const mark = (d: Field): ReactNode => (!todo(d) ? from && d.ask ? <i className="y">확인함</i> : from && own[d.k] !== undefined && d.k !== 'date' && !ok.includes(d.k) ? <i className="y">지난 공사에서</i> : null : filled(d) ? <button className="pl-ok" onClick={() => f.set(item, '_ok', [...ok, d.k])}>{d.ask}</button> : <i className="n">넣어 주세요</i>);
  const head = (d: Field, label: string) => <div className="pl-lb"><span>{label}</span>{mark(d)}</div>;

  const spend = (d: Field) => { const rows = read(value(d.k), 5), amt = (r: string[]) => num(r[2]) * num(r[4]), list = rows.filter((r) => r[1].trim()), sum = list.reduce((a, r) => a + amt(r), 0), b = num(value('budget'));
    return <div key={d.k} className="field">{head(d, `${d.label} ${list.length}가지`)}{list.length > 0 && <table className="pl-s"><thead><tr><th>품명</th><th className="r">수량</th><th className="r">금액</th></tr></thead><tbody>{[...list].sort((a, z) => amt(z) - amt(a)).slice(0, 3).map((r, i) => <tr key={i}><td>{r[1]}</td><td className="r">{r[2]}{r[3]}</td><td className="r">{money(String(amt(r)))}</td></tr>)}</tbody></table>}
      {b > 0 && sum > 0 && sum !== b && <span className="muted">사용 내역 합계는 {money(String(sum))}원으로, 계상액보다 {money(String(Math.abs(sum - b)))}원 {sum > b ? '많습니다' : '적습니다'}.</span>}
      <button className="link pj-go" onClick={() => setOpen(d.k)}>{list.length > 3 ? `${list.length}가지 모두 보고 고치기 ›` : '사용 내역 고치기 ›'}</button>
      {open === d.k && <Modal wide title={`${title} · 사용 내역`} onClose={() => setOpen('')} foot={<><b className="pl-sum">합계 {money(String(sum)) || 0}원</b><button className="btn pri" onClick={() => setOpen('')}>다 고쳤습니다</button></>}>
        <Rows name="사용 내역" add="내역 추가" rows={rows} blank={[rows[rows.length - 1]?.[0] || '1', '', '', '개', '']} onChange={(r) => set(d.k, write(r))} calc={['금액 (원)', (r) => money(String(amt(r)))]} cols={[{ h: '항목', w: '30%', opts: d.opts!.map((t, i) => [String(i + 1), `${i + 1}. ${t}`]) }, { h: '품명', w: '30%' }, { h: '수량', w: '12%', num: true }, { h: '단위', w: '11%' }, { h: '단가 (원)', w: '17%', money: true }]} /></Modal>}</div>; };

  const tests = (d: Field) => { const gs = group(read(value(d.k), 8)), save = (g: string[][][]) => set(d.k, write(g.flat())), has = (n: string) => gs.some((g) => g[0][0] === n);
    const past = new Map<string, string[][]>(Object.entries(MATS)); olds.slice().reverse().forEach((x) => group(read(x.data[d.k] || '', 8)).forEach((g) => g[0][0] && past.set(g[0][0], g.map((r) => [r[1], r[2], r[5], r[6]]))));
    const plus = (n: string, l: string[][]) => { if (has(n)) return toast(`'${n}'은 이미 있습니다`); save([...gs, l.map(([a, b, c, w]) => [n, a, b, '', '제조회사별', c, w, w ? '' : '공급원 승인'])]); setOpen(gs.length); };
    const i = typeof open === 'number' ? open : -1, g = gs[i], all = (j: number, v: string) => save(gs.map((x, k) => (k === i ? x.map((r) => r.map((y, m) => (m === j ? v.replace(/[|\n]/g, ' ') : y))) : x)));
    return <div key={d.k} className="field">{head(d, d.label)}{gs.length > 0 && <table className="pl-s"><thead><tr><th>자재</th><th className="r">시험</th><th className="r">물량</th></tr></thead><tbody>{gs.map((x, k) => <tr key={k}><td><button className="link" onClick={() => setOpen(k)}>{x[0][0] || '이름 없음'}</button></td><td className="r">{x.length}종 시험</td><td className={'r' + (x[0][3] ? '' : ' no')}>{x[0][3] || '없음'}</td></tr>)}</tbody></table>}
      <button className="btn sm gr-a" onClick={() => setOpen('add')}>+ 자재 추가</button><span className="muted">자재를 고르면 시험종목과 시험방법(KS)이 같이 들어갑니다. 우리 회사가 한 번 쓴 자재는 다음 공사에서 바로 고를 수 있습니다.</span>
      {open === 'add' && <Modal title="자재 추가" onClose={() => setOpen('')}><div className="fm-past">{[...past].filter(([n]) => !has(n)).map(([n, l]) => <button key={n} onClick={() => plus(n, l)}><b>{n}</b><small>{l.length}종 시험 · {[...new Set(l.map((r) => r[1]).filter(Boolean))].join(', ')}</small></button>)}<button onClick={() => plus('새 자재', [['', '', '', '']])}><b>직접 입력</b><small>자재 이름과 시험을 하나씩 넣습니다</small></button></div></Modal>}
      {g && <Modal wide title={g[0][0] || '자재'} onClose={() => setOpen('')} foot={<><button className="btn" onClick={() => { if (confirm(`'${g[0][0]}' 자재를 지울까요?`)) { setOpen(''); save(gs.filter((_, k) => k !== i)); } }}>이 자재 지우기</button><button className="btn pri" onClick={() => setOpen('')}>다 고쳤습니다</button></>}>
        <div className="fm-3"><div className="field"><label htmlFor="pl-n">자재 이름</label><input id="pl-n" key={i} className="input" maxLength={40} defaultValue={g[0][0]} onBlur={(e) => { const v = e.target.value.trim(); if (v === g[0][0]) return; if (!v || has(v)) { e.target.value = g[0][0]; return toast(v ? `'${v}'은 이미 있습니다` : '자재 이름을 넣어 주세요'); } all(0, v); }} /></div><In id="pl-q" label="이번 공사 물량" placeholder="2.4㎥" value={g[0][3]} onChange={(v) => all(3, v)} /><In id="pl-f" label="시험빈도" value={g[0][4]} onChange={(v) => all(4, v)} /></div>
        <Rows name="시험" add="시험 추가" rows={g.map((r) => [r[1], r[2], r[5], r[6], r[7]])} blank={['', '', '', '', '공급원 승인']} onChange={(r) => save(gs.map((x, k) => (k === i ? (r.length ? r : [['', '', '', '', '']]).map((y) => [x[0][0], y[0], y[1], x[0][3], x[0][4], y[2], y[3], y[4]]) : x)))} cols={[{ h: '시험종목', w: '28%' }, { h: '시험방법', w: '22%' }, { h: '계획 횟수', w: '12%', num: true }, { h: '관리구분', w: '16%', opts: [['', '없음'], ['현장', '현장'], ['의뢰', '의뢰'], ['KS', 'KS']] }, { h: '비고', w: '22%' }]} /></Modal>}</div>; };

  const one = (k: string) => { const d = fld(k), id = 'fm-' + k, v = value(k);
    if (d.type === 'spend') return spend(d);
    if (d.type === 'tests') return tests(d);
    if (d.type === 'pairs') return <div key={k} className="field">{head(d, d.label)}<Rows name={d.label} add="줄 추가" rows={read(v, 2)} blank={['', '']} onChange={(r) => set(k, write(r))} cols={[{ h: '공종', w: '58%' }, { h: '물량', w: '42%' }]} /></div>;
    return <In key={k} id={id} label={d.label} type={d.type === 'money' ? 'text' : d.type} num={d.type === 'money'} must={d.must} right={mark(d)} warn={todo(d)} value={d.type === 'money' ? money(v) : v} onChange={(x) => set(k, d.type === 'money' ? digits(x) : x)} />; };
  return <>
    <div className="dv-view fm-pap" tabIndex={0} role="region" aria-label="종이 미리보기"><Paper form={form} goto={ch.at} /></div>
    <section className="card dv-side fm-side fm-pl" aria-label="양식 채우기"><div className="pj-sc" tabIndex={0} aria-label="양식 칸">
      {from ? <div className="fm-src"><b>지난 공사에서 가져왔습니다</b><span>{from.name} ({from.at.replace('-', '.')} 작성)</span><button className="link" onClick={() => setPick(true)}>다른 공사에서 가져오기</button></div> : olds.length > 0 && <button className="btn sm gr-a" onClick={() => setPick(true)}>지난 공사에서 가져오기</button>}
      <h3>장별로 보기</h3><div className="fm-chs">{chs.map((x, i) => { const n = count(i); return <button key={x.t} className={i === cur ? 'on' : ''} aria-current={i === cur || undefined} onClick={() => { setCur(i); setOpen(''); }}><span>{x.t}</span><em className={n ? 'n' : ''}>{n ? `확인 ${n}` : x.tag}</em></button>; })}</div>
      <h3>{ch.t}</h3>
      {ch.people && <><dl className="fm-kv">{ch.people.map((r) => { const m = f.c.people[r]; return <div key={r}><dt>{ROLES[r]}</dt><dd>{m?.name ? [m.name, m.tel].filter(Boolean).join(' ') : <em className="n">아직 없음</em>}<button className="link" aria-label={`${ROLES[r]} 정보 고치기`} onClick={() => onPerson(r)}>{m?.name ? '고치기' : '넣기'}</button></dd></div>; })}</dl></>}
      {ch.fields.map(one)}
      {ch.say && <span className="muted">{ch.say}</span>}
      {!ch.fields.length && !ch.people && !ch.say && <span className="muted">넣을 것이 없습니다.</span>}
      {tpl.note && cur === 0 && <span className="muted">{tpl.note}</span>}
      <button className="link pj-go" onClick={onCommon}>공사명 · 회사 등 공통 정보 고치기 ›</button>
    </div>
      <div className="fm-ft"><button className="btn fm-see" onClick={() => setBig(true)}>종이로 보기</button><button className="btn pri" disabled={!!busy} onClick={() => onSave(left ? `확인하지 않은 곳이 ${left}곳 있습니다.` : '')}>{busy === 'save' ? '저장하는 중…' : next ? '저장하고 다음 서류' : '저장'}</button>
        <div className="fm-2"><button className="btn" disabled={!!busy} onClick={onHwp}>{busy === 'hwp' ? '만드는 중…' : '한글로 받기'}</button><button className="btn" disabled={!!busy} onClick={onPdf}>{busy === 'pdf' ? '만드는 중…' : 'PDF로 받기'}</button></div>
        <span className="muted"><span className={left || miss ? 'fm-n' : ''}>{left ? `볼 곳 ${left}곳` : miss ? `빈칸 ${miss}곳` : '모두 확인했습니다'}</span>{next && ` · 다음: ${next}`}{stateText(f) && <><br />{stateText(f)}</>}</span></div>
    </section>
    {pick && <PastPick list={olds} onPick={bring} onClose={() => setPick(false)} />}
    {big && <Modal title={title} onClose={() => setBig(false)} wide><div className="fm-pap"><Paper form={form} /></div></Modal>}
  </>;
}
