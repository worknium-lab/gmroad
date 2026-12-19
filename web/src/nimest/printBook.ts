// PDF(인쇄) — 엑셀과 같은 시트(SheetSpec)를 A4 인쇄용 HTML 로 만든다.
// 브라우저 인쇄 창에서 "PDF로 저장"을 고르면 PDF 가 된다. 시트마다 새 쪽, 머리글 줄은 쪽마다 반복.
import { bdCss, gridOf, type GCell, type GRow } from './grid';
import { han, type SheetSpec } from './xlsx';
import { CLAIM_HEAD, rateText, type Cover } from './book/forms';

export interface PrintItem { spec: SheetSpec; cover?: Cover & { name: string } }
const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/\n/g, '<br>');
const won = (v: number) => v.toLocaleString('ko-KR');
/** 양끝 맞춤 (원가계산서 비목) */
const spread = (t: string) => `<span class="ds">${[...t].filter((c) => c !== ' ').map((c) => `<i>${esc(c)}</i>`).join('')}</span>`;

function cellHtml(c: GCell, tag: string, free: boolean, k: number): string {
  const o = c.o, st = [c.align === 'distributed' ? '' : `text-align:${c.align}`, c.color ? `color:#${c.color}` : '', o.bold ? 'font-weight:700' : '', o.strike ? 'text-decoration:line-through' : '', c.pad ? `padding-left:${c.pad * 9 + 3}px` : '',
    ...(free ? [o.wrap || c.text.includes('\n') ? '' : 'white-space:nowrap', o.fill ? `background:#${o.fill}` : '', `font-size:${((o.sz ?? 10) * 0.94 * k).toFixed(2)}pt`, bdCss(o.bd, '0.6pt solid #666', '1.3pt solid #111')] : [])].filter(Boolean).join(';');
  const ind = c.align === 'distributed' && o.indent ? `padding-left:${o.indent * 5}pt` : '';
  return `<${tag}${c.rs > 1 ? ` rowspan="${c.rs}"` : ''}${c.cs > 1 ? ` colspan="${c.cs}"` : ''} class="${c.num ? 'n' : ''}" style="${[st, ind].filter(Boolean).join(';')}">${c.align === 'distributed' ? spread(c.text) : esc(c.text)}</${tag}>`;
}
const rowHtml = (r: GRow, free: boolean, k: number) => `<tr class="${r.cls}"${free && r.h ? ` style="height:${(r.h * k).toFixed(2)}pt"` : ''}>${r.cells.map((c) => cellHtml(c, r.head ? 'th' : 'td', free, k)).join('')}</tr>`;

function sheetHtml(sh: SheetSpec): string {
  const g = gridOf(sh), len = g.widths.map(() => 0);
  // 숫자 열은 가장 긴 숫자가 들어가게 넓힌다
  for (const r of g.rows) for (const c of r.cells) if (c.num && c.cs === 1) { const i = g.cols.indexOf(c.C); len[i] = Math.max(len[i], c.text.length); }
  const w = sh.free ? g.widths : g.widths.map((x, i) => Math.max(x, len[i] * 1.05 + 1)), tot = w.reduce((a, b) => a + b, 0);
  // 한 쪽 양식은 A4 안에 들어가게 줄인다
  const H = g.rows.reduce((a, r) => a + (r.h ?? 17), 0), k = sh.free ? Math.min(1, (g.land ? 480 : 745) / H) : 1;
  const col = w.map((x) => `<col style="width:${((x / tot) * 100).toFixed(2)}%">`).join('');
  return `<section class="${g.land ? 'land' : 'port'}${sh.free ? ' free' : ''}">${g.title ? `<h1>${esc(g.title)}</h1>` : ''}${g.note ? `<div class="note">${esc(g.note)}</div>` : ''}<table><colgroup>${col}</colgroup>${g.head.length ? `<thead>${g.head.map((r) => rowHtml(r, false, 1)).join('')}</thead>` : ''}<tbody>${g.rows.filter((r) => sh.free || !r.empty).map((r) => rowHtml(r, !!sh.free, k)).join('')}</tbody></table></section>`;
}

/** 표지 한 장 — 위 25mm 는 집게 · 제본 자리로 비운다 */
export function coverHtml(c: Cover & { name: string }): string {
  const rows = c.rows.map((r) => `<div class="${r.main ? 'm' : ''}"><dt>${r.n}</dt><dd class="h">${r.pct ? '' : r.v ? `일금 ${han(r.v)}원정` : '-'}</dd><dd class="w">${r.v ? (r.pct ? `${(r.v * 100).toFixed(3)}%` : `₩${won(r.v)}`) : '-'}</dd></div>`).join('');
  const table = c.table ? `<table class="cvt"><thead><tr>${CLAIM_HEAD.map((t) => `<th>${t}</th>`).join('')}</tr></thead><tbody>${c.table.map((r) => `<tr><th>${r.n}</th>${r.v.map((x, i) => `<td class="${i === 2 ? 'now' : ''}">${i === 4 ? rateText(x.v) : x.v ? won(x.v) : '-'}</td>`).join('')}</tr>`).join('')}</tbody></table>` : '';
  return `<section class="cover"><header><h2>${esc(c.name)}</h2><p>${esc(c.kind)}</p></header>${table || `<dl>${rows}</dl>`}<p class="cvd">${esc(c.date)}</p><footer><div class="to"><b>${esc(String(c.to.v ?? ''))}</b> 귀하</div><div class="fr"><span>${c.role}</span><div><p>${esc(String(c.addr.v ?? ''))}</p><p class="co">${esc(String(c.from.v ?? ''))}</p><p>대표이사 <b>${esc(String(c.rep.v ?? ''))}</b> <i>(인)</i></p></div></div></footer></section>`;
}

const CSS = `
@page land { size: A4 landscape; margin: 12mm 10mm 14mm; }
@page port { size: A4 portrait; margin: 14mm 12mm 14mm; }
@page cover { size: A4 landscape; margin: 0; }
* { box-sizing: border-box; }
body { margin: 0; font-family: '맑은 고딕', 'Malgun Gothic', 'Apple SD Gothic Neo', NanumGothic, 'Noto Sans KR', sans-serif; font-size: 7.4pt; color: #000; -webkit-print-color-adjust: exact; print-color-adjust: exact; font-variant-numeric: tabular-nums; }
section { break-after: page; padding-right: 1pt; } section:last-child { break-after: auto; }
section.land { page: land; } section.port { page: port; font-size: 9pt; }
h1 { font-size: 16pt; text-align: center; margin: 0 0 4pt; } .note { margin: 0 0 4pt; font-size: 9pt; font-weight: 700; }
table { width: 100%; border-collapse: collapse; table-layout: fixed; }
th, td { border: 0.5pt solid #777; padding: 1.6pt 2.4pt; line-height: 1.28; overflow-wrap: anywhere; } td.n { white-space: nowrap; }
th { background: #e6ece8; font-weight: 700; } thead { display: table-header-group; } tr { break-inside: avoid; }
tr.group td { background: #e3f1ea; font-weight: 700; } tr.group2 td, tr.sum td { background: #f1f5f2; font-weight: 700; } tr.total td { background: #fff2cc; font-weight: 700; } tr.b td { font-weight: 700; }
.free td { border: 0; padding: 0 3pt; line-height: 1.2; } .free tr { break-inside: auto; }
.ds { display: flex; justify-content: space-between; } .ds i { font-style: normal; }
.cover { page: cover; width: 297mm; height: 209.5mm; padding: 33mm 20mm 14mm; display: flex; flex-direction: column; justify-content: space-between; color: #182b2d; overflow: hidden; }
.cover p, .cover dl, .cover dd, .cover h2 { margin: 0; } .cover header { text-align: center; } .cover h2 { font-size: 28pt; line-height: 1.35; word-break: keep-all; text-wrap: balance; } .cover header p { font-size: 19pt; margin-top: 2mm; }
.cover dl, .cover .cvt { margin: 0 25mm; width: calc(100% - 50mm); border-top: 1.4pt solid #182b2d; border-bottom: 0.8pt solid #182b2d; }
.cover dl div { display: grid; grid-template-columns: 34mm 1fr auto; gap: 0 4mm; align-items: baseline; padding: 3mm 2.6mm; border-bottom: 0.5pt solid #ccd3cf; font-size: 14pt; line-height: 1.45; } .cover dl div:last-child { border-bottom: 0; } .cover dt { font-weight: 600; } .cover dd { word-break: keep-all; } .cover .w { text-align: right; white-space: nowrap; } .cover .m { font-weight: 700; font-size: 15pt; }
.cover .cvt th, .cover .cvt td { border: 0; border-bottom: 0.5pt solid #ccd3cf; background: none; font-size: 14pt; padding: 3.3mm 2.6mm; text-align: right; font-weight: 400; } .cover .cvt { margin: 0 8mm; width: calc(100% - 16mm); table-layout: auto; } .cover .cvt thead th { font-weight: 600; border-bottom-color: #182b2d; } .cover .cvt tr > :first-child { text-align: left; font-weight: 600; } .cover .cvt .now { font-weight: 700; }
.cvd { text-align: center; font-size: 16pt; } .cover footer { display: flex; justify-content: space-between; align-items: flex-end; gap: 8mm; } .to { font-size: 17pt; } .to b { font-size: 20pt; } .fr { display: flex; gap: 6mm; font-size: 13pt; line-height: 1.65; } .fr > span, .fr i { color: #55666a; } .fr i { font-style: normal; margin-left: 5mm; } .fr .co { font-size: 16pt; font-weight: 700; } .fr b { letter-spacing: .2em; }
`;

/** 인쇄용 HTML — 시트마다 새 쪽, A4 */
export function printHtml(title: string, items: PrintItem[]): string {
  return `<!doctype html><html lang="ko"><head><meta charset="utf-8"><title>${esc(title)}</title><style>${CSS}</style></head><body>${items.map((x) => (x.cover ? coverHtml(x.cover) : sheetHtml(x.spec))).join('')}</body></html>`;
}

/** 인쇄 창 열기 (PDF로 저장) — 숨긴 iframe 에 인쇄용 문서를 넣고 인쇄한다 */
export function printBook(title: string, items: PrintItem[]): boolean {
  try {
    const f = document.createElement('iframe');
    f.style.cssText = 'position:fixed;right:0;bottom:0;width:0;height:0;border:0';
    document.body.appendChild(f);
    const doc = f.contentDocument;
    if (!doc || !f.contentWindow) { f.remove(); return false; }
    doc.open(); doc.write(printHtml(title, items)); doc.close();
    const go = () => { try { f.contentWindow!.focus(); f.contentWindow!.print(); } finally { setTimeout(() => f.remove(), 60000); } };
    if (doc.readyState === 'complete') setTimeout(go, 50); else f.onload = go;
    return true;
  } catch {
    return false;
  }
}
