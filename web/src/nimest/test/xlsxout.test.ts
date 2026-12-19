// @ts-nocheck — node 전용 (XLSX_OUT=폴더 일 때만 예시 공사 전체를 엑셀 파일로 쓴다)
import { it } from 'vitest';
import { writeFileSync } from 'node:fs';
import { initial } from '../store';
import { buildModel } from '../model/model';
import { allDocs, docSheets } from '../book';
import { bookBytes } from '../xlsx';

it.skipIf(!process.env.XLSX_OUT)('엑셀 파일 쓰기', () => {
  const s = { ...initial(), changeConfirmed: true }, m = buildModel(s);
  writeFileSync(`${process.env.XLSX_OUT}/all.xlsx`, bookBytes(docSheets(s, m, allDocs(s, m))));
});
