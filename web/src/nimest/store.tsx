import { josa, siteName } from './names';
import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';
import {
  applyRate, flatten, mapSheet, splitByRatio, costSheet, SUB_DEFAULT_EXCLUDE, newId, resolveSheet, computeUnits, changeSheet,
  type Basis, type UnitCalc, type ExtraItem, type ChangeOrder, type CostKey, type CostRates, type Line, type PhaseAlloc, type Progress, type RoundMode, type Sheet,
} from './engine';
import { designSheet, PROJECT, REFS } from './data/project';
import { basisData } from './data/basisData';
import { dom } from './root';
import { useRef } from 'react';
import { costInputOf, type CostOpt } from './projectDocs';
import { SUBX0, WORK0, fillWork, type Work } from './model/work';
import { buildModel, type Model } from './model/model';
import type { Card } from './model/card';

export interface Subcontract {
  id: string;
  vendor: string;
  trade: string;
  pick: string[];
  rate: number;
  exclude: CostKey[];
  round: RoundMode;
  confirmed: boolean;
  /** 설계변경 신규 항목 중 이 하도급에 넣을 것 */
  pickNew?: string[];
  /** 하도급 변경 확정 */
  changeConfirmed?: boolean;
}

export interface ImportedUnit {
  no: string;
  name: string;
  spec: string;
  unit: string;
  l: number;
  m: number;
  e: number;
  from: string;
}

/** 공사 기본 정보 */
export interface ProjectInfo { id: string; name: string; client: string; kind: string; created: string }
/** 공사 목록에 보이는 요약 */
export interface ProjectMeta { id: string; name: string; client: string; kind: string; amount: number; phase: string; updated: string; card?: Card }

export interface State {
  info: ProjectInfo;
  /** 원가계산서에서 끈 비목 (설계·도급 등 모든 문서) */
  exclude?: CostKey[];
  /** 설계가 고정 비목 (착공·설계변경에서 설계 금액 그대로) */
  fixedKeys?: CostKey[];
  /** 원가계산서에 추가한 비목 (모든 문서) */
  extraCost?: ExtraItem[];
  /** 문서별 단수정리값 (부가세 포함) — 이윤에 TRUNC(값 ÷ 1.1) */
  roundAdj?: Record<string, number>;
  /** 원가계산서 선택 — 산업안전보건관리비 기초액 · 관급자재 포함 */
  costOpt?: CostOpt;
  design: Sheet;
  bidRate: number;
  phaseOn: boolean;
  progressOn: boolean;
  phases: { name: string; year: string; status: string }[];
  alloc: PhaseAlloc;
  rounds: { name: string; status: '확정' | '작성 중' }[];
  progress: Progress;
  subs: Subcontract[];
  changeConfirmed: boolean;
  rates: Partial<CostRates>;
  basis: Basis;
  change: ChangeOrder;
  /** 확정하고 다음 변경을 만든 지난 변경내역서 (1회부터) */
  past?: { co: ChangeOrder; lock: Work['lock'] }[];
  /** 공사 화면에서 정하는 값 (계약 도급액 · 확정 · 정산 · 표지 …) */
  work?: Partial<Work>;
}

export { FIXED_DEFAULT, costInputOf, type CostOpt } from './projectDocs';
export const EXAMPLE_ID = 'p-yongam';
const today = () => new Date().toISOString().slice(0, 10);
export const EXAMPLE_INFO: ProjectInfo = { id: EXAMPLE_ID, name: PROJECT.name, client: PROJECT.client, kind: '교량 보수', created: '2026-11-12' };

/** 빈 공사 — 기초자료(노임·자재·기계경비)는 자료실 값을 가져오고, 내역서·호표·단산은 비어 있다 */
export function blankState(info: ProjectInfo, bidRate: number): State {
  const lib = basisData();
  const g = (name: string, mark: string, level: Line['level'], children: Line[] = []): Line => ({ id: newId('g'), level, mark, name, spec: '', unit: '', qty: 0, lu: 0, mu: 0, eu: 0, children });
  const first = g('공종 1', '○', 2, [{ id: newId('n'), level: 0, mark: 'a.', name: '새 항목', spec: '', unit: '식', qty: 1, lu: 0, mu: 0, eu: 0 }]);
  return {
    info,
    design: { sections: [
      { section: 'main', lines: [g(info.name, '●', 3, [first])] },
      { section: 'supplied', lines: [g('관급자재대', '●', 3)] },
      { section: 'waste', lines: [g('폐기물처리비', '●', 3)] },
    ] },
    bidRate,
    phaseOn: false,
    progressOn: false,
    phases: [{ name: '1차분', year: today().slice(0, 4), status: '분개 중' }],
    alloc: {},
    rounds: [{ name: '제1회', status: '작성 중' }],
    progress: {},
    subs: [],
    changeConfirmed: false,
    rates: {},
    exclude: [],
    basis: { ...lib, units: [], calcs: [], quotes: [] },
    change: { name: '변경 1회', qty: {}, added: [] },
    work: WORK0,
  };
}

/** 예시 공사의 공사 화면 값 */
function exampleWork(): Work {
  return {
    ...WORK0,
    contractJ: 278_534_830,
    base: { 0: 'start', 1: 'start', 2: 'start' },
    org: { main: '가나다건설(주)', addr: '○○도 ○○시 ○○로 12, 3층', rep: '김○○', begin: '2026-03-02', end: '2027-06-30', site: '○○시 ○○면 ○○리 일원', clientAddr: '○○도 ○○시 ○○로 00' },
    subx: { s1: { ...SUBX0, addr: '○○도 ○○시 △△로 34', rep: '이○○' }, s2: { ...SUBX0, addr: '○○도 ○○군 □□로 56', rep: '박○○' } },
    covers: { design: '2026년 1월', start: '2026년 2월', cmp: '2026년 4월', sub: '2026년 4월', dir: '2026년 4월', change: '2026년 10월', end: '2027년 6월', phase0: '2026년 2월', phase1: '2027년 1월', round0: '2026년 6월', round1: '2026년 9월', round2: '2026년 12월' },
    plan: { a: '2026년 2월 26일', b: '2026년 3월 2일', c: '2027년 6월 30일', d: '', k1: '토목공사\n세부공종: 기타토목시설', k2: '교통시설', k3: '도로교량', pub: true, joint: false },
  };
}

export function initial(): State {
  const design = designSheet();
  const basis = basisData();
  const start = applyRate(resolveSheet(design, basis), PROJECT.bidRate, { skipSupplied: true, start: true });
  const alloc = splitByRatio(start, [0.48, 0.52]);
  alloc['L17'] = [0, 0]; // 조인트부 실란트보수 — 아직 미배정
  const progress: Progress = {};
  for (const s of start.sections) {
    for (const r of flatten(s.lines)) {
      if (r.line.children) continue;
      const q = r.line.qty;
      const f = (x: number) => Math.floor(q * x * 100) / 100;
      progress[r.line.id] = [f(0.2), f(0.25), f(0.16)];
    }
  }
  return {
    info: EXAMPLE_INFO,
    exclude: [],
    design,
    bidRate: PROJECT.bidRate,
    phaseOn: true,
    progressOn: true,
    phases: [
      { name: '1차분', year: '2026', status: '계약' },
      { name: '2차분', year: '2027', status: '분개 중' },
    ],
    alloc,
    rounds: [
      { name: '제1회', status: '확정' },
      { name: '제2회', status: '확정' },
      { name: '제3회', status: '작성 중' },
    ],
    progress,
    subs: [
      { id: 's1', vendor: '○○포장(주)', trade: '포장면', pick: ['G23'], rate: 0.82, exclude: [...SUB_DEFAULT_EXCLUDE], round: 'floor1000', confirmed: true },
      { id: 's2', vendor: '○○건설(주)', trade: '기타 보수공', pick: ['G26'], rate: 0.82, exclude: [...SUB_DEFAULT_EXCLUDE], round: 'floor1000', confirmed: false },
    ],
    changeConfirmed: false,
    rates: {},
    basis,
    change: { name: '변경 1회', qty: { L24: 760, L27: 92, L31: 28 }, added: [] },
    work: exampleWork(),
  };
}

/** 엑셀 파일 이름이 공사명으로 들어간 공사: "2. 설계내역서" 를 빼고, 남는 글이 없으면 맨 위 공종 이름(현장명)을 쓴다 */
export function cleanName(st: State): State {
  const was = st.info?.name ?? '', root = st.design?.sections.find((x) => x.section === 'main')?.lines[0], name = siteName(was) || siteName(root?.name ?? '');
  if (!name || name === was) return st;
  return { ...st, info: { ...st.info, name }, design: mapSheet(st.design, (l) => (l.id === root?.id && l.name === was ? { ...l, name } : l)) };
}
/** 예전에 저장한 상태에 새로 생긴 근거 정보(기계경비, 단산의 노임·장비 줄 등)를 채워 넣는다 */
export function migrate(st0: State): State {
  const st = cleanName(st0);
  const fresh = basisData();
  const b = st.basis ?? fresh;
  const example = !st.info || st.info.id === EXAMPLE_ID;
  const out: State = {
    ...st,
    // 예전 공사: 이미 작성한 기성 회차의 기준 내역서를 그때 쓰던 것으로 적어 둔다
    work: st.work ?? { ...(example ? exampleWork() : WORK0), contractJ: null, base: Object.fromEntries((st.rounds ?? []).map((_, i) => [i, st.changeConfirmed ? 'change' : 'start'])) },
    design: !st.info || st.info.id === EXAMPLE_ID ? mapSheet(st.design, (l) => (!l.children && !l.ref && REFS[l.name] ? { ...l, ref: REFS[l.name], link: true } : l)) : st.design,
    basis: {
      ...b,
      machines: b.machines ?? fresh.machines,
      fuel: b.fuel ?? fresh.fuel,
      quotes: b.quotes ?? fresh.quotes,
      mats: { ...fresh.mats, ...b.mats },
      // 예시 공사(가람교)의 단산 산출근거는 예시 공사에만 — 다른 공사의 같은 번호 단산(엑셀 가져오기 등)에 덮어쓰지 않는다
      calcs: b.calcs.map((c) => {
        const f = !st.info || st.info.id === EXAMPLE_ID ? fresh.calcs.find((x) => x.no === c.no) : undefined;
        return f ? { ...c, laborLines: c.laborLines ?? f.laborLines, pctOfLabor: c.pctOfLabor ?? f.pctOfLabor, machineLines: c.machineLines ?? f.machineLines, lines: c.lines ?? f.lines } : c;
      }),
    },
  };
  // 예전에 저장한 예시 공사: 내역을 고치지 않았으면 계약 도급액까지 채운다
  if (example && !st.work) { const j = exampleWork().contractJ!; if (Math.abs(buildModel(out).start.cost.total - j) < 10_000) out.work = { ...out.work, contractJ: j }; }
  return out;
}

/** 기성 회차에 적은 값은 청구분이라 변경 확정 잠금에 걸리지 않는다 */
const noRound = <T,>(o: Record<string, T>) => Object.fromEntries(Object.entries(o).filter(([k]) => !k.startsWith('round')));
/** 확정한 변경내역서의 금액이 바뀌는 고침인지 */
export function lockedChange(a: State, b: State): boolean {
  // 다음 변경을 쓰는 동안에도 확정한 지난 변경의 금액은 바뀌면 안 된다
  if (a.past?.length && a.past.length === b.past?.length && !(a.changeConfirmed && b.changeConfirmed)) {
    const x = fillWork(a.work), y = fillWork(b.work), keep = <T,>(o: Record<string, T>) => { const { change: _, ...r } = noRound(o); void _; return r; };
    if ((['past', 'design', 'bidRate', 'rates', 'exclude', 'fixedKeys', 'extraCost', 'roundAdj', 'costOpt'] as const).some((k) => a[k] !== b[k]) || x.contractJ !== y.contractJ || x.tech !== y.tech || JSON.stringify([keep(x.pin), keep(x.fx), x.startRates]) !== JSON.stringify([keep(y.pin), keep(y.fx), y.startRates])) return true;
    if (a.basis === b.basis) return false;
    // 근거는 지난 계약의 단가와 금액이 그대로일 때만 고칠 수 있다
    const sig = (s: State) => { const m = buildModel(s); return JSON.stringify([m.design, m.start, ...m.past].map((d) => [d.cost.total, d.sheet.sections.flatMap((q) => flatten(q.lines).map((r) => [r.line.lu, r.line.mu, r.line.eu]))])); };
    return sig(a) !== sig(b);
  }
  if (!a.changeConfirmed || !b.changeConfirmed) return false;
  const K = ['design', 'bidRate', 'rates', 'basis', 'change', 'exclude', 'fixedKeys', 'extraCost', 'roundAdj', 'costOpt'] as const, x = fillWork(a.work), y = fillWork(b.work);
  return K.some((k) => a[k] !== b[k]) || x.contractJ !== y.contractJ || x.tech !== y.tech || JSON.stringify([noRound(x.pin), noRound(x.fx)]) !== JSON.stringify([noRound(y.pin), noRound(y.fx)]) || JSON.stringify(x.startRates) !== JSON.stringify(y.startRates);
}

export type SaveState = 'saved' | 'dirty' | 'saving' | 'error' | 'guest' | 'ro';
interface Ctx {
  s: State;
  set: (fn: (s: State) => State) => void;
  /** 공사 화면에서 정하는 값만 고친다 */
  setWork: (fn: (w: Work) => Partial<Work>) => void;
  /** 근거를 반영한 설계내역서 */
  design: Sheet;
  start: Sheet;
  /** 차수·기성의 기준 — 설계변경을 확정하면 변경 내역서 */
  contract: Sheet;
  units: Map<string, UnitCalc>;
  /** 모든 내역서의 금액 */
  model: Model;
  toast: (msg: string) => void;
  editLine: (id: string, patch: Partial<Line>) => void;
  saveState: SaveState;
  /** 저장 버튼 — 적던 칸까지 반영한 뒤 바로 저장하고 결과를 알린다 */
  saveNow: () => void;
  /** 보기만 하는 사람 · 확정된 계정 */
  ro: boolean;
  /** 참고 창에서 열어 볼 다른 공사의 내역서 */
  projects: ProjectMeta[];
  loadOther: (id: string) => Promise<State | null>;
}

const C = createContext<Ctx | null>(null);
const RO_MSG = '내역서를 고칠 권한이 없어 보기만 할 수 있습니다';

/** 공사 하나의 내역서. 고치면 잠시 뒤 저절로 저장(onSave)하고, 저장에 실패하면 알린 뒤 다음에 고치거나 저장을 누를 때 다시 저장한다 */
export function StoreProvider({ first, ro, guest, onSave, onModel, projects = [], loadOther = async () => null, ctl, children }: {
  first: State; ro: boolean; guest?: boolean; onSave: (s: State, m: Model) => Promise<void>; onModel?: (s: State, m: Model) => void;
  projects?: ProjectMeta[]; loadOther?: (id: string) => Promise<State | null>; ctl?: { current: (() => Promise<boolean>) | null }; children: ReactNode;
}) {
  const [s, setS] = useState<State>(first);
  const [msg, setMsg] = useState<string | null>(null);
  const [saveState, setSaveState] = useState<SaveState>(ro ? 'ro' : guest ? 'guest' : 'saved');
  useEffect(() => {
    if (!msg) return;
    const t = setTimeout(() => setMsg(null), 3200);
    return () => clearTimeout(t);
  }, [msg]);
  const model = useMemo(() => buildModel(s), [s]);
  const latest = useRef({ s, model }), done = useRef(first), busy = useRef<Promise<boolean> | null>(null);
  latest.current = { s, model };
  const save = useRef(onSave); save.current = onSave;
  const flush = useCallback((): Promise<boolean> => {
    if (ro || guest) return Promise.resolve(false);
    if (busy.current) return busy.current.then(() => (latest.current.s === done.current ? true : flush()));
    if (latest.current.s === done.current) return Promise.resolve(true);
    const x = latest.current;
    setSaveState('saving');
    const run = save.current(x.s, x.model).then(() => { done.current = x.s; setSaveState(latest.current.s === x.s ? 'saved' : 'dirty'); return true; },
      (e: Error) => { setSaveState('error'); setMsg(e.message || '저장하지 못했습니다'); return false; }).finally(() => { busy.current = null; });
    busy.current = run;
    return run;
  }, [ro, guest]);
  if (ctl) ctl.current = flush;
  useEffect(() => {
    if (s === done.current || ro || guest) return;
    setSaveState('dirty');
    const t = setTimeout(flush, 1500);
    return () => clearTimeout(t);
  }, [s]); // eslint-disable-line react-hooks/exhaustive-deps
  // 화면을 떠날 때 남은 것을 저장하고, 창을 닫으려 하면 저장 전이라고 알린다
  useEffect(() => {
    const h = (e: BeforeUnloadEvent) => { if (!ro && !guest && latest.current.s !== done.current) { void flush(); e.preventDefault(); } };
    window.addEventListener('beforeunload', h);
    return () => { window.removeEventListener('beforeunload', h); void flush(); };
  }, [flush]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { const t = setTimeout(() => onModel?.(s, model), 300); return () => clearTimeout(t); }, [s, model]); // eslint-disable-line react-hooks/exhaustive-deps
  const saveNow = useCallback(() => {
    (dom().activeElement as HTMLElement | null)?.blur?.();
    setTimeout(async () => {
      if (ro) setMsg(RO_MSG); else if (guest) setMsg('체험 계정이라 저장되지 않습니다. 화면은 자유롭게 눌러 보세요.');
      else if (await flush()) setMsg(`저장했습니다 (${new Date().toLocaleTimeString('ko-KR', { hour: 'numeric', minute: '2-digit', second: '2-digit' })})`);
    }, 50);
  }, [flush, ro, guest]);
  const units = model.units, design = model.design.sheet, start = model.start.sheet, contract = model.contract.sheet;
  // 변경내역서를 확정하면 그 금액을 만드는 값(설계 · 근거 · 낙찰률 · 요율 · 변경 수량)은 어느 화면에서도 바꾸지 못한다
  const set = useCallback((fn: (s: State) => State) => setS((cur) => {
    if (ro) { queueMicrotask(() => setMsg(RO_MSG)); return cur; }
    const next = fn(cur);
    if (next === cur || !lockedChange(cur, next)) return next;
    queueMicrotask(() => setMsg(cur.changeConfirmed ? '변경내역서가 확정되어 고칠 수 없습니다. 변경내역서에서 먼저 확정을 푸세요' : '확정한 지난 변경내역서의 금액이 바뀌는 내용이라 고칠 수 없습니다'));
    return cur;
  }), [ro]);
  const setWork = useCallback((fn: (w: Work) => Partial<Work>) => set((st) => { const w = fillWork(st.work); return { ...st, work: { ...w, ...fn(w) } }; }), [set]);
  const editLine = useCallback((id: string, patch: Partial<Line>) => {
    set((st) => ({ ...st, design: mapSheet(st.design, (l) => (l.id === id ? { ...l, ...patch } : l)) }));
  }, [set]);
  const value: Ctx = { s, set, setWork, saveNow, saveState, ro, model, design, start, contract, units, editLine, projects, loadOther, toast: (m) => setMsg(josa(m)) };
  return (
    <C.Provider value={value}>
      {children}
      {msg && <div className="toast" role="status">{msg}</div>}
    </C.Provider>
  );
}

export function useStore() {
  const c = useContext(C);
  if (!c) throw new Error('StoreProvider 밖에서 사용');
  return c;
}

export { newId };
