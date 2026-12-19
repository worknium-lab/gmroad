// 양식 화면이 같이 쓰는 부품: 종이 미리보기 · 입력 칸
import { ReactNode, useEffect, useMemo, useRef, useState } from 'react';
import { BASE } from '../../lib/supabase';
import { money } from '../../lib/forms/common';
import { Job, MAXWORK, readJobs, writeJobs } from '../../lib/forms/law';
import { Form, layout, loadFonts, sizeOf } from '../../lib/forms/paper';
import { Loading } from '../../lib/ui';

/* ---------- 종이 ---------- */
/** goto: 장을 고르면 그 제목이 있는 곳으로 */
export function Paper({ form, goto }: { form: Form; goto?: string }) {
  const box = useRef<(SVGSVGElement | null)[]>([]), [W, H] = sizeOf(form), base = !!form.base;
  const [me, setMe] = useState<any>(null), [err, setErr] = useState('');
  useEffect(() => { let live = true; setMe(null); loadFonts(base).then((f) => live && setMe(() => f.measure)).catch((e) => live && setErr(e.message)); return () => { live = false; }; }, [base]);
  const pages = useMemo(() => me && layout(form, me).pages, [form, me]);
  const ready = !!pages;
  useEffect(() => { if (!goto || !pages) return; const find = (o: any) => o.k === 'text' && o.bold && o.size >= 14 && o.s.startsWith(goto), i = pages.findIndex((p: any[]) => p.some(find)), el = box.current[i], par = el?.parentElement; if (!el || !par) return;
    const y = (pages[i].find(find) as any).y / H * el.clientHeight; par.scrollTop += el.getBoundingClientRect().top - par.getBoundingClientRect().top - 16 + (y < el.clientHeight * 0.2 ? 0 : y - 40); }, [goto, ready]);
  if (err) return <div className="dv-none"><b>{err}</b><span className="sub">새로고침해 주세요.</span></div>;
  if (!pages) return <Loading />;
  return <>{pages.map((ops: any[], i: number) => <svg key={i} ref={(e) => { box.current[i] = e; }} className={form.land ? 'land' : base ? 'bs' : undefined} viewBox={`0 0 ${W} ${H}`} role="img" aria-label={`종이 ${i + 1}쪽`}>
    {form.base && <image href={`${BASE}forms/${form.base.id}-${i + 1}.png`} width={595} height={841} />}
    {ops.map((o, j) => o.k === 'fill' ? <rect key={j} x={o.x} y={o.y} width={o.w} height={o.h} fill={o.c === 'white' ? '#fff' : o.c ? '#C9302C' : '#F2F2F2'} /> : o.k === 'text' && o.hl ? <rect key={j} x={o.x - 2} y={o.y - o.size * 0.98} width={o.w + 4} height={o.size * 1.32} rx="2" className={o.hl} /> : null)}
    {ops.map((o, j) => o.k === 'line' ? <line key={j} x1={o.x1} y1={o.y1} x2={o.x2} y2={o.y2} strokeWidth={o.w} style={o.c ? { stroke: '#7F7F7F' } : undefined} /> : o.k === 'text' ? <text key={j} x={o.x} y={o.y} fontSize={o.size} fontWeight={o.bold ? 700 : 400} className={o.hl} style={o.c ? { fill: '#B3261E' } : undefined}>{o.s}</text> : null)}
  </svg>)}</>;
}

/* ---------- 칸 ---------- */
export const In = ({ id, label, value, onChange, type = 'text', ...o }: { id: string; label: string; value: string; onChange: (v: string) => void; type?: string; must?: boolean; hint?: string; placeholder?: string; num?: boolean; right?: ReactNode; warn?: boolean }) => (
  <div className="field"><label htmlFor={id}>{label}{o.hint && <small> {o.hint}</small>}</label>{o.right}{type === 'area' ? <textarea id={id} className={'input' + (o.warn ? ' miss' : '')} rows={Math.min(9, Math.max(2, value.split('\n').reduce((a, l) => a + Math.ceil((l.length + 1) / 21), 0)))} value={value} onChange={(e) => onChange(e.target.value)} />
    : <input id={id} className={'input' + (o.warn || (o.must !== false && !value.trim()) ? ' miss' : '')} type={type} inputMode={o.num ? 'numeric' : undefined} max={type === 'date' ? '9999-12-31' : undefined} maxLength={200} placeholder={o.placeholder ?? (o.must === false ? '' : '넣어 주세요')} value={value} onChange={(e) => onChange(e.target.value)} />}</div>);
export const digits = (s: string) => s.replace(/\D/g, '').slice(0, 15);


/** 공종마다 직접시공 · 하도급 금액 (직접시공계획서) */
export function Works({ label, value, onChange, must }: { label: string; value: string; onChange: (v: string) => void; must?: boolean }) {
  const rows = readJobs(value), put = (l: Job[]) => onChange(writeJobs(l)), set = (i: number, v: Partial<Job>) => put(rows.map((r, k) => (k === i ? { ...r, ...v } : r))), sum = (k: 'a' | 'b') => money(String(rows.reduce((s, r) => s + Number(r[k]), 0))) || '0';
  const amt = (r: Job, i: number, k: 'a' | 'b', name: string) => <label>{name}<input className={'input am' + (r.a || r.b ? '' : ' miss')} aria-label={`공종 ${i + 1} ${name}`} inputMode="numeric" maxLength={17} value={money(r[k])} onChange={(e) => set(i, { [k]: digits(e.target.value) })} /></label>;
  return <div className="wk" role="group" aria-label={label}><b>{label}</b>
    {rows.map((r, i) => <div key={i} className="wk-i"><div><span>{i + 1}.</span><input className={'input' + (r.n.trim() ? '' : ' miss')} aria-label={`공종 ${i + 1} 이름`} placeholder="공종 이름" maxLength={40} value={r.n} onChange={(e) => set(i, { n: e.target.value })} /><button className="pl-d" aria-label={`공종 ${i + 1} 지우기`} onClick={() => put(rows.filter((_, k) => k !== i))}>✕</button></div>
      <div>{amt(r, i, 'a', '직접시공')}{amt(r, i, 'b', '하도급')}</div></div>)}
    {rows.length > 0 && <dl className="fm-kv"><div><dt>직접노무비 계</dt><dd>직접시공 {sum('a')}원<br />하도급 {sum('b')}원</dd></div></dl>}
    {rows.length < MAXWORK ? <button className={'btn sm gr-a' + (must && !rows.length ? ' miss' : '')} onClick={() => put([...rows, { n: '', a: '', b: '' }])}>+ 공종 추가</button> : <span className="muted">서식에 {MAXWORK}줄까지 들어갑니다. 더 있으면 "기타"로 묶어 주세요.</span>}</div>;
}
