// 공사서류 '전체 받기': 한 단계의 서류를 순서대로 PDF 한 권 또는 원본 묶음(ZIP)으로
import { Item, Stage, flat, sharedFiles, statusOf } from './siteDocs';
import { saveBlob, fileBlob } from './files';

export type DocRow = { id: string; category: string; subcategory: string | null; item: string | null; title: string; version: number; storage_path: string; file_name: string; size_bytes: number | null; mime: string | null; created_at: string; uploaded_by: string | null; profiles?: any };
/** 같은 이름은 가장 새 것만 */
export const newest = <D extends DocRow>(list: D[]) => list.filter((d) => !list.some((x) => x !== d && x.title === d.title && (x.version > d.version || (x.version === d.version && x.created_at > d.created_at))));
/** 이 서류에 쓰는 파일: 직접 올린 것, 없으면 다른 곳에 올린 같은 서류 */
export const filesOf = (it: Item, docs: DocRow[]) => { const own = docs.filter((d) => d.category === 'construction' && d.item === it.k); return newest(own.length ? own : sharedFiles(it, docs)); };

const extOf = (n: string) => (n.includes('.') ? n.split('.').pop()! : '').toLowerCase();
const inPdf = (d: DocRow) => ['pdf', 'jpg', 'jpeg', 'png'].includes(extOf(d.file_name));
export type Entry = { it: Item; no: string; files: DocRow[] };

export function plan(stage: Stage, docs: DocRow[], checks: Record<string, string>) {
  const entries: Entry[] = [], missing: string[] = [];
  let main = -1, kid = 0;
  for (const { it, kid: isKid } of flat(stage)) {
    if (isKid) kid++; else { main++; kid = 0; }
    if (it.head) continue;
    const st = statusOf(it, docs, checks);
    if (st === 'na') continue;
    const files = filesOf(it, docs);
    const parent = isKid ? stage.items[main].name : '';
    const num = (isKid ? parent : it.name).match(/^(\d+)\./)?.[1] ?? String(main + 1);
    if (files.length) entries.push({ it, no: num.padStart(2, '0') + (isKid ? '-' + kid : ''), files });
    else missing.push(isKid ? `${parent.replace(/^\d+\.\s*/, '')} ${it.name}` : it.name);
  }
  const noPdf = entries.filter((e) => !e.files.some(inPdf));
  return { entries, missing, noPdf, pdf: entries.filter((e) => e.files.some(inPdf)) };
}

const clean = (s: string) => s.replace(/[\\/:*?"<>|\n\r\t]+/g, ' ').trim();
export async function packZip(list: Entry[], name: string, onStep: (n: number, all: number) => void) {
  const { zip } = await import('fflate');
  const all = list.flatMap((e) => e.files.map((f) => ({ e, f }))), out: Record<string, Uint8Array> = {};
  for (const [i, { e, f }] of all.entries()) {
    onStep(i + 1, all.length);
    const base = clean(`${e.no}_${e.it.name.replace(/^\d+\.\s*/, '')}_${f.file_name}`);
    let key = base; for (let k = 2; out[key]; k++) key = base.replace(/(\.[^.]*)?$/, ` (${k})$1`);
    out[key] = new Uint8Array(await (await fileBlob(f.storage_path)).arrayBuffer());
  }
  const bytes = await new Promise<Uint8Array>((ok, no) => zip(out, { level: 0 }, (err, d) => (err ? no(err) : ok(d))));
  saveBlob(new Blob([bytes as BlobPart], { type: 'application/zip' }), clean(name) + '.zip');
  return [] as string[];
}

/** PDF · JPG · PNG 를 이어 붙임. 잠겨 있거나 깨져 못 넣은 파일 이름을 돌려줌 */
export async function packPdf(list: Entry[], name: string, onStep: (n: number, all: number) => void) {
  const { PDFDocument } = await import('pdf-lib');
  const all = list.flatMap((e) => e.files.filter(inPdf)), bad: string[] = [];
  const doc = await PDFDocument.create();
  for (const [i, f] of all.entries()) {
    onStep(i + 1, all.length);
    const bytes = await (await fileBlob(f.storage_path)).arrayBuffer();
    try {
      if (extOf(f.file_name) === 'pdf') { const src = await PDFDocument.load(bytes); (await doc.copyPages(src, src.getPageIndices())).forEach((p) => doc.addPage(p)); }
      else {
        const img = extOf(f.file_name) === 'png' ? await doc.embedPng(bytes) : await doc.embedJpg(bytes);
        const wide = img.width > img.height, W = wide ? 841.89 : 595.28, H = wide ? 595.28 : 841.89, m = 28;   // A4
        const s = Math.min((W - m * 2) / img.width, (H - m * 2) / img.height);
        doc.addPage([W, H]).drawImage(img, { x: (W - img.width * s) / 2, y: (H - img.height * s) / 2, width: img.width * s, height: img.height * s });
      }
    } catch { bad.push(f.file_name); }
  }
  if (!doc.getPageCount()) throw new Error('이어 붙일 수 있는 PDF가 없습니다. 원본 묶음으로 받아 주세요.');
  saveBlob(new Blob([(await doc.save()) as BlobPart], { type: 'application/pdf' }), clean(name) + '.pdf');
  return bad;
}
