import { expect,it } from 'vitest';
import * as XLSX from 'xlsx';
import { cleanRows, requiredColumns } from '../src/engine';
import { parseWorkbook,exportWorkbook } from '../src/xlsx-io';

function sourceWithCell(xml:string) {
 const wb=XLSX.utils.book_new();
 XLSX.utils.book_append_sheet(wb,XLSX.utils.aoa_to_sheet([requiredColumns,['虛構'],['PLACEHOLDER']]),'合成');
 const archive=XLSX.CFB.read(XLSX.write(wb,{type:'buffer',bookType:'xlsx'}),{type:'buffer'});
 const part=archive.FileIndex.find((entry:{name:string})=>entry.name==='sheet1.xml');
 const original=Buffer.from(part.content).toString();
 const updated=original.replace(/<c r="A3"[^>]*>.*?<\/c>/,xml);
 expect(updated).not.toEqual(original);
 part.content=Buffer.from(updated);
 part.size=part.content.length;
 return Uint8Array.from(XLSX.CFB.write(archive,{fileType:'zip',type:'buffer'}) as Buffer).buffer;
}

it.each(['<v/>','<v></v>','','<v> </v>'])('不能把尾列無快取公式當空白刪除 %s',async value=>{
 await expect(parseWorkbook(sourceWithCell('<c r="A3"><f>2+2</f>'+value+'</c>'))).rejects.toThrow('缺少可用的快取結果');
});
it('共用公式的空快取也要拒絕',async()=>{
 await expect(parseWorkbook(sourceWithCell('<c r="A3"><f t="shared" si="0"/><v/></c>'))).rejects.toThrow('缺少可用的快取結果');
});
it.each([['str','', ''],['n','0',0],['b','0',false]] as const)('合法公式快取 %s',async(type,value,expected)=>{
 const parsed=await parseWorkbook(sourceWithCell('<c r="A3" t="'+type+'"><f>0</f><v>'+value+'</v></c>'));
 expect(parsed.rows[1].個案姓名).toBe(expected);
 expect(parsed.warnings.join()).toContain('1 個公式');
});
it.each(['甲&#13;\n乙','甲_x000D_\n乙'])('CRLF 與原始 XML 表示 %s',async text=>{
 const parsed=await parseWorkbook(sourceWithCell('<c r="A3" t="inlineStr"><is><t>'+text+'</t></is></c>'));
 const result=cleanRows(parsed.headers,parsed.rows,parsed.legacyRuleText);
 expect(result.rows[1].個案姓名).toBe('甲\r\n乙');
 expect(result.rows[1].Clean_個案姓名).toBe(text.includes('&#13;')?'甲 乙':'甲\r 乙');
});
it('共用字串 CRLF 及字面跳脫碼在原欄、額外欄、標題和副本重複匯出都保留',async()=>{
 const extra='備註_x0041_';
 const text='字面_x0041_和_x000d_';
 const parsed=await parseWorkbook(exportWorkbook([...requiredColumns,extra],[{個案姓名:text,居住地址:'甲\r\n乙',[extra]:text}]));
 const result=cleanRows(parsed.headers,parsed.rows,parsed.legacyRuleText);
 for(let i=0;i<2;i++) {
  const output=await parseWorkbook(exportWorkbook(result.columns,result.rows));
  expect(output.headers.at(-1)).toBe(extra);
  expect(output.rows[0]).toMatchObject({個案姓名:text,Clean_個案姓名:text,居住地址:'甲\r\n乙',[extra]:text});
  result.rows=output.rows;
 }
});
