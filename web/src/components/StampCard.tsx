import { useState } from 'react';
import { q, sb } from '../lib/supabase';
import { upload } from '../lib/files';
import { useAuth } from '../lib/auth';
import { useSigned, useToast, FileDrop } from '../lib/ui';

/** 도장 이미지를 긴 변 400px PNG 로 (투명 배경 유지) */
async function toStamp(file: File): Promise<Blob> {
  const bmp = await createImageBitmap(file).catch(() => { throw new Error('그림 파일(PNG · JPG)을 골라 주세요'); });
  const s = Math.min(1, 400 / Math.max(bmp.width, bmp.height));
  const c = document.createElement('canvas'); c.width = Math.max(1, Math.round(bmp.width * s)); c.height = Math.max(1, Math.round(bmp.height * s));
  c.getContext('2d')!.drawImage(bmp, 0, 0, c.width, c.height);
  return new Promise((ok, no) => c.toBlob((b) => (b ? ok(b) : no(new Error('그림을 바꾸지 못했습니다'))), 'image/png'));
}

/** 인사정보 › 도장: 전자결재에서 승인하면 결재란에 찍힘 */
export function StampCard() {
  const { profile, reload } = useAuth();
  const toast = useToast();
  const [busy, setBusy] = useState(false);
  const path = profile?.stamp_path; const urls = useSigned([path]);
  const put = async (stamp_path: string | null) => { await q(sb.from('profiles').update({ stamp_path }).eq('id', profile!.id)); await reload(); };
  const add = async (f?: File) => {
    if (!f || busy) return; setBusy(true);
    try { const r = await upload('stamp', profile!.id, await toStamp(f), 'stamp.png'); await put(r.path); toast('도장을 등록했습니다'); } catch (e: any) { toast('등록 실패: ' + e.message); }
    setBusy(false);
  };
  return (
    <section className="card"><div className="card-h"><h2>도장</h2>{path && <button className="btn sm" onClick={() => confirm('도장을 뺄까요? 이미 결재한 문서의 도장은 그대로 남습니다.') && put(null).then(() => toast('뺐습니다')).catch((e) => toast(e.message))}>빼기</button>}</div>
      {path && urls[path] && <img src={urls[path]} alt="내 도장" style={{ width: 96, height: 96, objectFit: 'contain', border: '1px solid var(--line)', borderRadius: 8, background: '#fff' }} />}
      <FileDrop accept="image/*" label={busy ? '올리는 중…' : path ? '다른 도장으로 바꾸기' : '도장 이미지 올리기 (PNG · JPG)'} onFiles={(f) => add(f[0])} />
      <span className="muted">전자결재를 올리거나 승인하면 결재란에 찍힙니다. 배경이 투명한 PNG가 가장 깔끔합니다.</span>
    </section>);
}
