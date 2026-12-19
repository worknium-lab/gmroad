// 현장명 정리와 조사 맞춤
/** 괄호 안이 현장명이 아니라 차수 · 날짜 같은 덧붙임인지 */
const TAG = /^[\s\d.,\-]*(?:당초|변경|최종|수정|원안|사본|복사본?|제?\s?\d+\s?[차회]분?|rev\S*|v\d+|설계|도급|하도급)*[\s\d.,\-차회분]*$/i;
/** 엑셀 파일 이름에서 온 "2. 설계내역서" 같은 글을 빼고 현장명만 남긴다. 내역서라는 말이 없으면 그대로 둔다. 맥 파일 이름은 한글이 풀려 있어 먼저 합친다(NFC) */
export function siteName(raw: string): string {
  const t = raw.normalize('NFC').trim().replace(/\.(xlsx?|xlsm)$/i, '').trim();
  if (!/내역서/.test(t)) return t;
  return t.replace(/_/g, ' ').replace(/(^|\s)공사\s?(?=내역서)/g, '$1')
    .replace(/(?:^|\s)\d{1,2}\s*[.)\-]\s*(?=\S*내역서)/g, ' ')
    .replace(/(?:원하도급\s?대비|설계가\s?대비|설계|도급|변경|하도급|직접시공|준공|기성)*\s?내역서(?:\s*\(([^)]*)\))?/g, (_, q?: string) => (q && !TAG.test(q) ? ` ${q} ` : ' '))
    .replace(/^\s*\d{1,2}\s*[.)]\s*/, '').replace(/\s+/g, ' ').replace(/^[\s\-–,·]+|[\s\-–,·]+$/g, '');
}
/** 을(를) · 이(가) · 은(는) 을 앞 글자의 받침에 맞춘다. 한글이 아니면 그대로 둔다 */
export const josa = (t: string): string => t.replace(/([가-힣])([)\]'"]*)(을\(를\)|이\(가\)|은\(는\))/g, (_, a: string, q: string, j: string) => a + q + ((a.charCodeAt(0) - 0xac00) % 28 ? j[0] : j[2]));
