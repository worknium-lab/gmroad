// 프로젝트 기록(034): 글 · 공지 · 송장 + 파일. 원래 공지 피드(project_alerts)를 함께 씀
import { sb, q, BUCKET } from './supabase';
import { compressImage, upload } from './files';

export type RecKind = 'post' | 'notice' | 'invoice';
export type Filter = 'all' | 'notice' | 'photo' | 'file' | 'invoice';
export type RecFile = { id: string; storage_path: string; thumb_path: string | null; file_name: string; size_bytes: number | null; mime: string | null; sort: number };
const VIEWABLE = /^image\/(jpeg|png|webp|gif)$/;
export const isImg = (f: { mime: string | null }) => VIEWABLE.test(f.mime || '');
export const kb = (n: number | null) => (!n ? '' : n > 1048576 ? (n / 1048576).toFixed(1) + 'MB' : Math.ceil(n / 1024) + 'KB');
export const ext = (n: string) => (n.includes('.') ? n.split('.').pop()! : '').toUpperCase().slice(0, 4) || '파일';

export function listRecords(pid: string, f: Filter, n: number) {
  const inner = f === 'photo' || f === 'file' ? '!inner' : '';
  let qy = sb.from('project_alerts').select(`*, meetings(title), author:created_by(name, username), alert_files${inner}(*), alert_reactions(user_id, kind), alert_comments(id, body, created_at, author_id, author:author_id(name, username))`)
    .eq('project_id', pid).eq('closed', false).order('created_at', { ascending: false }).limit(n);
  if (f === 'notice' || f === 'invoice') qy = qy.eq('kind', f);
  if (f === 'photo') qy = qy.like('alert_files.mime', 'image/%');
  if (f === 'file') qy = qy.not('alert_files.mime', 'like', 'image/%');
  return q<any[]>(qy);
}

/** 파일을 먼저 올리고 글을 남김. 글을 남기지 못하면 올린 파일도 치움 */
export async function postRecord(pid: string, uid: string, kind: RecKind, text: string, files: File[], onStep: (n: number) => void) {
  const dir = 'posts/' + uid, done: any[] = [], paths: string[] = [];
  let id = '';
  try {
    for (const [i, f] of files.entries()) {
      onStep(i + 1);
      const small = VIEWABLE.test(f.type) && f.type !== 'image/gif' ? await compressImage(f) : f;
      const jpg = small !== f;
      const up = jpg ? await upload(pid, dir, small, f.name, true) : await upload(pid, dir, f);
      paths.push(up.path);
      let thumb: string | null = null;
      if (VIEWABLE.test(f.type)) {
        const t = await compressImage(f, 480);
        if (t !== f) { thumb = (await upload(pid, dir + '/thumb', t, f.name.replace(/\.\w+$/, '') + '.jpg')).path; paths.push(thumb); }
      }
      done.push({ storage_path: up.path, thumb_path: thumb, file_name: jpg ? f.name.replace(/\.\w+$/, '') + '.jpg' : f.name, size_bytes: up.size, mime: jpg ? 'image/jpeg' : f.type || 'application/octet-stream', sort: i });
    }
    id = (await q<any>(sb.from('project_alerts').insert({ project_id: pid, kind, text, pinned: kind === 'notice' }).select('id').single())).id;
    if (done.length) await q(sb.from('alert_files').insert(done.map((x) => ({ ...x, alert_id: id }))));
  } catch (e) {
    if (id) await sb.from('project_alerts').delete().eq('id', id);
    if (paths.length) await sb.storage.from(BUCKET).remove(paths);
    throw e;
  }
}

export async function deleteRecord(r: { id: string; alert_files: RecFile[] }) {
  const gone = await q<any[]>(sb.from('project_alerts').delete().eq('id', r.id).select('id'));
  if (!gone.length) throw new Error('지울 권한이 없습니다');
  const paths = r.alert_files.flatMap((f) => [f.storage_path, f.thumb_path]).filter(Boolean) as string[];
  if (paths.length) await sb.storage.from(BUCKET).remove(paths);
}
