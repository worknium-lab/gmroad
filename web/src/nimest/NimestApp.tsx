// 니메스트 내역서 화면을 지엠로드 안에 띄우는 틀: 떨어진 칸(shadow root) 안에 니메스트 CSS 와 함께 그림
import { useLayoutEffect, useRef, useState, type MutableRefObject, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import base from './styles.css?inline';
import work from './work.css?inline';
import frame from './frame.css?inline';
import { setRoot } from './root';
import { setUser } from './auth';
import { LocalRouter, useSearchParams } from './router';
import { StoreProvider, type ProjectMeta, type State } from './store';
import type { Model } from './model/model';
import { AskProvider } from './ui/Ask';
import { PopupCtx, type PopupKind } from './ui/Shell';
import Work from './screens/Work';
import Estimate from './screens/Estimate';
import CostSheet from './screens/CostSheet';
import Phase from './screens/Phase';
import { UnitCost, Calc, Machine, Material, Labor, Quote } from './screens/Basis';
import { Pumsem, MarketPrice, RefCopy } from './screens/Popups';

function Shadow({ children }: { children: ReactNode }) {
  const host = useRef<HTMLDivElement>(null), [root, set] = useState<ShadowRoot | null>(null);
  useLayoutEffect(() => { const r = host.current!.shadowRoot ?? host.current!.attachShadow({ mode: 'open' }); setRoot(r); set(r); return () => setRoot(null); }, []);
  return <div ref={host} className="nm-host">{root && createPortal(<><style>{base + work + frame}</style>{children}</>, root)}</div>;
}
const SCR: Record<string, () => ReactNode> = { estimate: () => <Estimate />, cost: () => <CostSheet />, phase: () => <Phase />, unit: () => <UnitCost />, calc: () => <Calc />, machine: () => <Machine />, material: () => <Material />, labor: () => <Labor />, quote: () => <Quote /> };
export interface Frame { onBack?: () => void; onImport?: () => void; onNimest?: () => void; onBackups?: () => void; onEdit?: (doc: string) => void; /** 보이는 탭과 순서 (서류 화면) */ tabs?: string[]; /** 아래 단추 줄 없이 */ bare?: boolean; /** 직접시공내역서에서 하도급으로 바뀐 공종만 */ moved?: boolean;
  /** 서류 화면 안에서 고칠 때: 볼 수 있는 내역서 종류 (이 밖의 내역서로는 넘어가지 않음) */ kinds?: string[]; onDoc?: (doc: string) => void; /** 표지에 공통 정보를 채운 것 */ dress?: (s: State, doc: string) => State; /** 표지의 공사 정보 고치기 */ onInfo?: () => void;
  /** 준공 정산 서류를 서류함에 올림 (서류 칸 → 파일) */ onPaper?: (slot: string, files: File[]) => void }
function Screens({ view, frame: f }: { view: boolean; frame: Frame }) {
  const [q] = useSearchParams(), [kind, setKind] = useState<PopupKind>(null), close = () => setKind(null), S = view ? undefined : SCR[q.get('scr') ?? ''];
  return <AskProvider><PopupCtx.Provider value={{ open: setKind, kind }}>
    {S ? S() : <Work view={view} frame={f} />}
    {kind === 'pumsem' && <Pumsem onClose={close} />}{kind === 'market' && <MarketPrice onClose={close} />}{kind === 'refcopy' && <RefCopy onClose={close} />}
  </PopupCtx.Provider></AskProvider>;
}

export default function NimestApp({ first, ro, guest, user, onSave, onModel, projects, loadOther, view, start, frame: f, ctl }: {
  first: State; ro: boolean; guest: boolean; user: { name: string; email: string; admin: boolean }; onSave: (s: State, m: Model) => Promise<void>; onModel?: (s: State, m: Model) => void;
  projects?: ProjectMeta[]; loadOther?: (id: string) => Promise<State | null>; /** 개요에서 바로 보는 큰 창 */ view?: boolean; start?: string; frame: Frame; /** 지금 바로 저장. 저장할 것이 없거나 저장했으면 true */ ctl?: MutableRefObject<(() => Promise<boolean>) | null>;
}) {
  setUser(user);
  const inner = <StoreProvider first={first} ro={ro || !!view} guest={guest} onSave={onSave} onModel={onModel} projects={projects} loadOther={loadOther} ctl={ctl}><Shadow><Screens view={!!view} frame={f} /></Shadow></StoreProvider>;
  return view || start !== undefined ? <LocalRouter start={start ?? ''}>{inner}</LocalRouter> : inner;
}
