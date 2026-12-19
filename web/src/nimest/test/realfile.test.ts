// 실제 설계서 파일로 가져오기 확인: BOQ_XLS=파일 npx vitest run src/nimest/test/realfile.test.ts  (파일은 저장소에 넣지 않음)
import { expect, it } from 'vitest';
import { existsSync, readFileSync } from 'node:fs';
import { readBook } from '../importXlsx';
import { make, missing, readCfgs, remember, unknown } from '../importState';
import { buildModel } from '../model/model';
import { docsOf } from '../summary';
const F = process.env.BOQ_XLS || '';
it.skipIf(!F || !existsSync(F))('실제 설계서: 엑셀 원가계산서와 도급액이 같고, 총괄표 공종 금액도 같다', () => {
  const b = readBook('x.xls', new Uint8Array(readFileSync(F)).buffer as ArrayBuffer), { cfgs } = readCfgs(b), r = make(b, cfgs, { pid: 'p', name: '시험 공사', client: '' })!;
  console.log({ J: r.J, excel: r.excel, cut: r.cut, direct: r.direct, items: r.items, off: r.off, chong: r.chong.length, docs: docsOf(r.state, buildModel(r.state)).groups });
  console.log(cfgs.map((c, i) => [b.sheets[i].name, c.kind, unknown(b, i, c), missing(c)].join(' ')).join('\n'));
  expect(r.J).toBe(r.excel); expect(r.chong.filter((x) => x.xls !== x.app)).toEqual([]);
  expect(buildModel(JSON.parse(JSON.stringify(r.state))).design.cost.total).toBe(r.J);
  expect(Object.keys(r.out.wages).length).toBeGreaterThan(3);
  const again = readCfgs(b, remember(b, cfgs)); expect(again.used).toBeGreaterThan(3); expect(make(b, again.cfgs, { pid: 'p', name: '시험 공사', client: '' })!.J).toBe(r.J);
});
