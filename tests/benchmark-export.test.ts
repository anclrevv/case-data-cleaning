import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as XLSX from 'xlsx';
import { countSyntheticOutputRows } from '../scripts/browser-benchmark/verify-export.ts';

test('效能測試驗證器讀取實際連續列而非只看工作表範圍', async () => {
 for (const compression of [false, true]) {
  const book=XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(book,XLSX.utils.aoa_to_sheet([['欄位'],['虛構甲'],['虛構乙']]),'RapidMiner Data');
  const bytes=XLSX.write(book,{type:'buffer',bookType:'xlsx',compression}) as Buffer;
  assert.equal(await countSyntheticOutputRows(bytes),2);
 }
 const missing=XLSX.utils.book_new();
 XLSX.utils.book_append_sheet(missing,XLSX.utils.aoa_to_sheet([['欄位'],['虛構甲'],[],['虛構乙']]),'RapidMiner Data');
 await assert.rejects(countSyntheticOutputRows(XLSX.write(missing,{type:'buffer',bookType:'xlsx'}) as Buffer),/不連續/);
});

test('效能測試驗證器能偵測合成資料列順序變動', async () => {
 const good=XLSX.utils.book_new();
 XLSX.utils.book_append_sheet(good,XLSX.utils.aoa_to_sheet([['姓名'],[' 虛構測試0 '],['虛構測試1']]),'RapidMiner Data');
 assert.equal(await countSyntheticOutputRows(XLSX.write(good,{type:'buffer',bookType:'xlsx',compression:true}) as Buffer,true),2);
 const reordered=XLSX.utils.book_new();
 XLSX.utils.book_append_sheet(reordered,XLSX.utils.aoa_to_sheet([['姓名'],['虛構測試1'],[' 虛構測試0 ']]),'RapidMiner Data');
 await assert.rejects(countSyntheticOutputRows(XLSX.write(reordered,{type:'buffer',bookType:'xlsx'}) as Buffer,true),/原列順序/);
});

test('跨解壓串流邊界的 Unicode 不會造成錯誤的列順序判定', async () => {
 const rows=Array.from({length:2500},(_,i)=>[i%10===0 ? ` 虛構測試${i} `:`虛構測試${i}`, '虛構測試資料'.repeat(40)]);
 const book=XLSX.utils.book_new(); XLSX.utils.book_append_sheet(book,XLSX.utils.aoa_to_sheet([['姓名','備註'],...rows]),'RapidMiner Data');
 assert.equal(await countSyntheticOutputRows(XLSX.write(book,{type:'buffer',bookType:'xlsx',compression:true}) as Buffer,true),2500);
});
