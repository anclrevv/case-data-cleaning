import { describe, expect, it } from 'vitest';
import * as XLSX from 'xlsx';
import { cleanRows, requiredColumns } from '../src/engine';
import { parseWorkbook, exportWorkbook } from '../src/xlsx-io';

describe('虛構 XLSX 清洗整合', () => {
 it('保留原始資料與列序，並按流程輸出清洗欄位和額外欄位', async () => {
  const cols = [...requiredColumns,'備註'];
  const wb=XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb,XLSX.utils.aoa_to_sheet([cols,['測試甲','女','測試區','測試里','TEST0001',1150101,'423456789','912345678','測試路１２３號','測試地址','測試乙-0912345678','虛構'],['測試丙',null,null,null,null,null,null,null,null,null,null,'第二列']]),'輸入');
  const bytes=XLSX.write(wb,{type:'array',bookType:'xlsx'}) as ArrayBuffer;
  const input=await parseWorkbook(bytes);
  const output=cleanRows(input.headers,input.rows);
  const result=await parseWorkbook(exportWorkbook(output.columns,output.rows));
  expect(result.sheetName).toBe('RapidMiner Data');
  expect(result.rows).toHaveLength(2);
  expect(result.rows[0].個案姓名).toBe('測試甲');
  expect(result.rows[0].Clean_手機).toBe('0912345678');
  expect(result.rows[0].Clean_居住地址).toBe('測試路123號');
  expect(result.rows[1].個案姓名).toBe('測試丙');
  expect(result.headers).toHaveLength(26);
  expect(result.headers[25]).toBe('備註');
 });
});

it('匯出以等號開頭的文字仍是文字而非公式', () => {
  const bytes=exportWorkbook(['備註'],[{備註:'=HYPERLINK("https://example.invalid","測試")'}]);
  const workbook=XLSX.read(bytes,{type:'array',cellFormula:true});
  const cell=workbook.Sheets['RapidMiner Data'].A2;
  expect(cell.t).toBe('s');
  expect(cell.f).toBeUndefined();
});

it('文字前導零保留，數值電話不假裝復原且顯示警告', async () => {
 const headers=[...requiredColumns];
 const textRow=headers.map(h=>h==='手機'?'0912345678':null);
 const numericRow=headers.map(h=>h==='手機'?912345678:null);
 const wb=XLSX.utils.book_new(); XLSX.utils.book_append_sheet(wb,XLSX.utils.aoa_to_sheet([headers,textRow,numericRow]),'虛構');
 const parsed=await parseWorkbook(XLSX.write(wb,{type:'array',bookType:'xlsx'}) as ArrayBuffer);
 expect(parsed.rows[0].手機).toBe('0912345678');
 expect(parsed.rows[1].手機).toBe(912345678);
 expect(parsed.warnings.some(w=>w.includes('前導零'))).toBe(true);
});

it('多工作表只讀第一張且保留中間空白列', async () => {
 const headers=[...requiredColumns];
 const wb=XLSX.utils.book_new();
 XLSX.utils.book_append_sheet(wb,XLSX.utils.aoa_to_sheet([headers,headers.map((_,i)=>i===0?'測試甲':null),[],headers.map((_,i)=>i===0?'測試乙':null)]),'第一張');
 XLSX.utils.book_append_sheet(wb,XLSX.utils.aoa_to_sheet([headers,['不應合併']]),'第二張');
 const parsed=await parseWorkbook(XLSX.write(wb,{type:'array',bookType:'xlsx'}) as ArrayBuffer);
 expect(parsed.sheetName).toBe('第一張');
 expect(parsed.rows.map(row=>row.個案姓名)).toEqual(['測試甲',null,'測試乙']);
});

it('缺少快取結果的輸入公式明確拒絕匯入', async () => {
 const headers=[...requiredColumns];
 const wb=XLSX.utils.book_new(); const sheet=XLSX.utils.aoa_to_sheet([headers,headers.map(()=>null)]);
 sheet.A2={t:'n',f:'1+1'}; sheet['!ref']='A1:K2';
 XLSX.utils.book_append_sheet(wb,sheet,'虛構');
 await expect(parseWorkbook(XLSX.write(wb,{type:'array',bookType:'xlsx'}) as ArrayBuffer)).rejects.toThrow('缺少可用的快取結果');
});

it('拒絕重複、空白及既有清洗欄位的合成來源', async () => {
 for (const badHeaders of [
  [...requiredColumns, '手機'],
  [...requiredColumns, ''],
  [...requiredColumns, 'Clean_手機'],
 ]) {
  const wb=XLSX.utils.book_new();
  const row=badHeaders.map((_,i)=>i===0?'虛構':null);
  XLSX.utils.book_append_sheet(wb,XLSX.utils.aoa_to_sheet([badHeaders,row]),'虛構');
  const buffer=XLSX.write(wb,{type:'array',bookType:'xlsx'}) as ArrayBuffer;
  if (badHeaders.at(-1)==='Clean_手機') {
    const parsed=await parseWorkbook(buffer);
    expect(()=>cleanRows(parsed.headers,parsed.rows)).toThrow('清洗欄位');
  } else await expect(parseWorkbook(buffer)).rejects.toThrow(/欄位名稱/);
 }
});

it('清洗及 XLSX 匯出後仍區分明確空字串與缺失值', async () => {
 const cols=[...requiredColumns];
 const wb=XLSX.utils.book_new();
 const ws=XLSX.utils.aoa_to_sheet([cols,cols.map((_,i)=>i===0?'虛構':null)]);
 ws.H2={t:'s',v:''}; // 明確空字串；連絡電話維持缺失值
 XLSX.utils.book_append_sheet(wb,ws,'虛構');
 const input=await parseWorkbook(XLSX.write(wb,{type:'array',bookType:'xlsx'}) as ArrayBuffer);
 expect(input.rows[0].手機).toBe('');
 expect(input.rows[0].連絡電話).toBe(null);
 const cleaned=cleanRows(input.headers,input.rows);
 expect(cleaned.rows[0].Clean_手機).toBe('');
 expect(cleaned.rows[0].Clean_連絡電話).toBe(null);
 const result=await parseWorkbook(exportWorkbook(cleaned.columns,cleaned.rows,input.formatMetadata));
 expect(result.rows[0].手機).toBe('');
 expect(result.rows[0].Clean_手機).toBe('');
 expect(result.rows[0].連絡電話).toBe(null);
 expect(result.rows[0].Clean_連絡電話).toBe(null);
});

it('原始預覽保留尾端空白，輸出只移除尾端全空白列', async () => {
 const columns=[...requiredColumns];
 const sheet=XLSX.utils.aoa_to_sheet([columns,columns.map((_,i)=>i===0?'虛構甲':null),columns.map(()=>null),columns.map(()=>null)]);
 const book=XLSX.utils.book_new(); XLSX.utils.book_append_sheet(book,sheet,'虛構');
 const input=await parseWorkbook(XLSX.write(book,{type:'array',bookType:'xlsx'}) as ArrayBuffer);
 expect(input.rows).toHaveLength(3);
 const result=cleanRows(input.headers,input.rows);
 const output=await parseWorkbook(exportWorkbook(result.columns,result.rows,input.formatMetadata));
 expect(result.removedTrailingRows).toBe(2);
 expect(output.rows).toHaveLength(1);
 expect(output.rows[0].個案姓名).toBe('虛構甲');
});

it('多個額外原始欄位依來源順序保留，含數字、前導零與空值', async () => {
 const headers = ['自訂甲', ...requiredColumns.slice(0, 5), '自訂乙', ...requiredColumns.slice(5), '自訂丙'];
 const values = headers.map(header => ({自訂甲:'0012', 自訂乙:42, 自訂丙:null, 個案姓名:'虛構甲'} as Record<string, string | number | null>)[header] ?? null);
 const book = XLSX.utils.book_new();
 XLSX.utils.book_append_sheet(book, XLSX.utils.aoa_to_sheet([headers, values]), '虛構');
 const input = await parseWorkbook(XLSX.write(book, {type:'array',bookType:'xlsx'}) as ArrayBuffer);
 const cleaned = cleanRows(input.headers,input.rows);
 expect(cleaned.columns.slice(-3)).toEqual(['自訂甲','自訂乙','自訂丙']);
 const output = await parseWorkbook(exportWorkbook(cleaned.columns,cleaned.rows,input.formatMetadata));
 expect(output.headers.slice(-3)).toEqual(['自訂甲','自訂乙','自訂丙']);
 expect([output.rows[0].自訂甲,output.rows[0].自訂乙,output.rows[0].自訂丙]).toEqual(['0012',42,null]);
});

it('必要欄位順序可變，前後空白及字面編碼空白可辨識且額外欄位保留', async () => {
 const headers = [...requiredColumns].reverse().map(h => h === '性別' ? '性別&#x20;' : h === '手機' ? '\u3000手機\u00a0' : h);
 headers.splice(3, 0, ' 自訂欄位 ');
 const data = headers.map(h => h.includes('性別') ? '女' : h.includes('手機') ? '912345678' : h === ' 自訂欄位 ' ? '虛構備註' : null);
 const book = XLSX.utils.book_new(); XLSX.utils.book_append_sheet(book, XLSX.utils.aoa_to_sheet([headers,data]), '虛構');
 const input = await parseWorkbook(XLSX.write(book,{type:'array',bookType:'xlsx'}) as ArrayBuffer);
 expect(input.warnings.join(' ')).toContain('2 個前後含空白的必要欄位');
 const cleaned = cleanRows(input.headers,input.rows);
 expect(cleaned.rows[0].性別).toBe('女');
 expect(cleaned.rows[0].Clean_手機).toBe('0912345678');
 expect(cleaned.columns.at(-1)).toBe(' 自訂欄位 ');
 expect(cleaned.rows[0][' 自訂欄位 ']).toBe('虛構備註');
});

it('標準化後的必要欄位重複時拒絕，避免覆蓋', async () => {
 const headers = [...requiredColumns, '性別&#x20;'];
 const book = XLSX.utils.book_new(); XLSX.utils.book_append_sheet(book, XLSX.utils.aoa_to_sheet([headers, headers.map(()=>null)]), '虛構');
 await expect(parseWorkbook(XLSX.write(book,{type:'array',bookType:'xlsx'}) as ArrayBuffer)).rejects.toThrow('欄位名稱重複');
});

it('單獨缺性別的活頁簿經確認後留空兩欄，保留欄序、額外資料、日期格式和中間空列', async () => {
 const headers = ['備註', ...requiredColumns.filter(h=>h!=='性別').reverse()];
 const first = headers.map(h=>h==='出生日期'?43830:h==='手機'?'912345678':h==='個案姓名'?'虛構甲':null);
 const wb = XLSX.utils.book_new();
 const ws = XLSX.utils.aoa_to_sheet([headers,first,[],['只填備註'],Array(headers.length).fill(null)]);
 ws[XLSX.utils.encode_cell({r:1,c:headers.indexOf('出生日期')})].z = 'yyyy-mm-dd';
 XLSX.utils.book_append_sheet(wb,ws,'虛構');
 const source=await parseWorkbook(XLSX.write(wb,{type:'array',bookType:'xlsx'}) as ArrayBuffer);
 const result=cleanRows(source.headers,source.rows,source.legacyRuleText,{leaveGenderBlank:true});
 const exported=await parseWorkbook(exportWorkbook(result.columns,result.rows,source.formatMetadata));
 expect(exported.rows).toHaveLength(3);
 expect(result.removedTrailingRows).toBe(1);
 expect(exported.headers).toHaveLength(26);
 expect(exported.headers.slice(0,6)).toEqual(['個案姓名','Clean_個案姓名','性別','Clean_性別','區別','Clean_區別']);
 expect(exported.headers.at(-1)).toBe('備註');
 expect(exported.rows.every(r=>r.性別===null && r.Clean_性別===null)).toBe(true);
 expect(exported.rows[0].Clean_手機).toBe('0912345678');
 expect(exported.rows[2].備註).toBe('只填備註');
 expect(exported.formatMetadata.numberFormats).toContainEqual({row:0,column:'出生日期',format:'yyyy-mm-dd'});
 expect(source.headers).toEqual(headers);
 expect(Object.hasOwn(source.rows[0], '性別')).toBe(false);
});
