/** Synthetic benchmark output verifier; it is not an untrusted XLSX parser. */
import { Readable } from 'node:stream';
import { createInflateRaw } from 'node:zlib';

export async function countSyntheticOutputRows(file: Buffer, verifySyntheticSequence = false): Promise<number> {
  let eocd = file.length - 22;
  while (eocd >= Math.max(0, file.length - 65_557) && file.readUInt32LE(eocd) !== 0x06054b50) eocd--;
  if (eocd < 0) throw new Error('無法驗證匯出 ZIP 結尾。');
  let offset = file.readUInt32LE(eocd + 16);
  let found: {start:number; end:number; method:number} | undefined;
  for (let i=0;i<file.readUInt16LE(eocd+10);i++) {
    if (offset + 46 > file.length || file.readUInt32LE(offset)!==0x02014b50) throw new Error('匯出 ZIP 目錄無效。');
    const nameLength=file.readUInt16LE(offset+28), extraLength=file.readUInt16LE(offset+30), commentLength=file.readUInt16LE(offset+32);
    const name=file.subarray(offset+46,offset+46+nameLength).toString('utf8');
    if (name==='xl/worksheets/sheet1.xml') {
      if (found) throw new Error('匯出工作表項目重複。');
      const local=file.readUInt32LE(offset+42);
      if (local+30>file.length || file.readUInt32LE(local)!==0x04034b50) throw new Error('匯出 ZIP 本地目錄無效。');
      const start=local+30+file.readUInt16LE(local+26)+file.readUInt16LE(local+28);
      const end=start+file.readUInt32LE(offset+20);
      if (end>file.length) throw new Error('匯出工作表壓縮範圍無效。');
      found={start,end,method:file.readUInt16LE(offset+10)};
    }
    offset+=46+nameLength+extraLength+commentLength;
  }
  if (!found || ![0,8].includes(found.method)) throw new Error('無法驗證匯出工作表。');
  const input=Readable.from([file.subarray(found.start,found.end)]);
  const stream=found.method===8 ? input.pipe(createInflateRaw()) : input;
  let pending='', count=0;
  const decoder = new TextDecoder('utf-8', {fatal:true});
  for await (const chunk of stream) {
    pending += decoder.decode(chunk as Buffer, {stream:true});
    let end: number;
    while ((end=pending.indexOf('</row>'))!==-1) {
      const row=pending.slice(0,end+6); pending=pending.slice(end+6);
      const match=/<row\s+r="(\d+)"(?:\s|>)/.exec(row);
      if (!match || Number(match[1])!==++count) throw new Error('匯出列順序不連續或格式不符合基準測試。');
      if (verifySyntheticSequence && count > 1) {
        const index = count - 2;
        const name = index % 10 === 0 ? ` 虛構測試${index} ` : `虛構測試${index}`;
        if (!row.includes(`>${name}</v>`)) throw new Error(`匯出第 ${index + 1} 筆合成資料不符原列順序。`);
      }
    }
    if (pending.length>4*1024*1024) throw new Error('匯出列超過基準驗證上限。');
  }
  pending += decoder.decode();
  if (pending.includes('<row')) throw new Error('匯出工作表包含未完整結束的列。');
  if (!count) throw new Error('匯出工作表沒有列。');
  return count-1; // 第一列標題
}
