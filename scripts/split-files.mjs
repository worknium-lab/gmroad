// 파일 옮기기 (split-db.sh 가 부름): 표준입력의 목록을 한쪽 저장소에서 받아 다른 쪽에 올리고 다시 받아 대조
import crypto from 'node:crypto';
import { readFileSync } from 'node:fs';
const { FROM_URL, FROM_KEY, TO_URL, TO_KEY } = process.env;
const sha = (b) => crypto.createHash('sha256').update(b).digest('hex');
const at = (u, o, auth = '') => `${u}/storage/v1/object/${auth}${o.bucket}/${o.name.split('/').map(encodeURIComponent).join('/')}`;
const get = async (u, k, o) => {
  const r = await fetch(at(u, o, 'authenticated/'), { headers: { apikey: k, Authorization: `Bearer ${k}` } });
  if (!r.ok) throw new Error(`받기 실패 ${o.bucket}/${o.name} (${r.status})`);
  return Buffer.from(await r.arrayBuffer());
};
const list = JSON.parse(readFileSync(process.env.LIST, 'utf8'));
for (const o of list) {
  const buf = await get(FROM_URL, FROM_KEY, o);
  const r = await fetch(at(TO_URL, o), { method: 'POST', body: buf, headers: { apikey: TO_KEY, Authorization: `Bearer ${TO_KEY}`, 'Content-Type': o.type || 'application/octet-stream', 'x-upsert': 'true' } });
  if (!r.ok) throw new Error(`올리기 실패 ${o.bucket}/${o.name} (${r.status}) ${await r.text()}`);
  if (sha(await get(TO_URL, TO_KEY, o)) !== sha(buf)) throw new Error(`내용이 다름 ${o.bucket}/${o.name}`);
}
console.log(`  파일 ${list.length}개 옮김 · 내용 대조 완료`);
