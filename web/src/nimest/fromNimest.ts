// 니메스트(www.worknium.co.kr/estimation)에서 작성한 내역서를 읽음
//   니메스트는 공사를 브라우저 안에 저장하고, 지엠로드와 주소(origin)가 같아서 같은 브라우저라면 바로 읽을 수 있음. 읽기만 하고 니메스트 쪽은 고치지 않음
//   저장 이름은 naeyuk/src/store.tsx 와 같아야 함
import { EXAMPLE_ID, blankState, initial, migrate, type ProjectMeta, type State } from './store';
import { siteName } from './names';

const IDX = 'naeyuk.projects', keyOf = (id: string) => (id === EXAMPLE_ID ? 'naeyuk.v2' : `naeyuk.p.${id}`);
export interface Found { id: string; name: string; client: string; updated: string; phase: string; same: boolean }
const flat = (t: string) => siteName(t || '').normalize('NFC').replace(/[\s()[\]·,.\-_]/g, '').toLowerCase();
export const sameName = (a: string, b: string) => { const x = flat(a), y = flat(b); return !!x && !!y && (x === y || (Math.min(x.length, y.length) >= 6 && (x.includes(y) || y.includes(x)))); };

export function listNimest(project: string, store: Storage = localStorage): Found[] {
  let l: ProjectMeta[] = [];
  try { l = JSON.parse(store.getItem(IDX) ?? '[]') ?? []; } catch { /* 없음 */ }
  return l.filter((p) => store.getItem(keyOf(p.id))).map((p) => { const name = siteName(p.name) || p.name; return { id: p.id, name: name + (p.id === EXAMPLE_ID ? ' (예시)' : ''), client: p.client, updated: p.updated, phase: p.card?.now ?? p.phase, same: sameName(name, project) }; })
    .sort((a, b) => Number(b.same) - Number(a.same) || b.updated.localeCompare(a.updated));
}
/** 저장된 내용 → 이 프로그램의 공사. 공사 번호는 지엠로드 프로젝트 번호로 바꿈 */
export function toState(j: Partial<State>, pid: string, example = false): State {
  const info = { name: '새 공사', client: '', kind: '', created: '', ...j.info, id: example ? EXAMPLE_ID : 'x' };
  const base = example ? initial() : blankState(info, j.bidRate ?? 0.88);
  const st = migrate({ ...base, ...j, work: j.work, info });
  return { ...st, info: { ...st.info, id: pid } };
}
export function readNimest(id: string, pid: string, store: Storage = localStorage): State | null {
  try { const raw = store.getItem(keyOf(id)); return raw ? toState(JSON.parse(raw), pid, id === EXAMPLE_ID) : null; } catch { return null; }
}
/** 니메스트에서 '공사 파일로 저장'한 .wnx */
export function readWnx(buf: ArrayBuffer, pid: string): State | null {
  try { const j = JSON.parse(new TextDecoder().decode(buf)); return j.app === 'naeyuk' && j.state ? toState(j.state, pid, j.state.info?.id === EXAMPLE_ID) : null; } catch { return null; }
}
export const exampleState = (pid: string, name: string, client: string): State => { const st = migrate(initial()); return { ...st, info: { ...st.info, id: pid, name, client } }; };
