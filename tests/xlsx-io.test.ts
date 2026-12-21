import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as XLSX from 'xlsx';
import { exportWorkbook, parseWorkbook, XLSX_LIMITS, validatedSheetRange } from '../src/xlsx-io.ts';
import { requiredColumns, type Row } from '../src/engine.ts';

function syntheticFile(): ArrayBuffer {
  const headers = [...requiredColumns, '虛構備註'];
  const row = Object.fromEntries(headers.map(h => [h, h === '個案姓名' ? '虛構測試' : h === '出生日期' ? 1150101 : null])) as Row;
  const workbook = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(workbook, XLSX.utils.aoa_to_sheet([headers, headers.map(h => row[h])]), '測試資料');
  const bytes = XLSX.write(workbook, { type: 'array', bookType: 'xlsx' });
  return bytes instanceof ArrayBuffer ? bytes : bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength) as ArrayBuffer;
}

test('合成 XLSX 解析、型別與匯出往返', async () => {
  const parsed = await parseWorkbook(syntheticFile());
  assert.equal(parsed.rows.length, 1);
  assert.equal(parsed.rows[0]?.個案姓名, '虛構測試');
  assert.equal(parsed.rows[0]?.出生日期, 1150101);
  assert.equal(parsed.rows[0]?.虛構備註, null);
  const output = await parseWorkbook(exportWorkbook(parsed.headers, parsed.rows));
  assert.deepEqual(output.headers, parsed.headers);
  assert.deepEqual(output.rows, parsed.rows);
  assert.equal(output.sheetName, 'RapidMiner Data');
});

test('1900/1904 日期與數值型前導零格式在清洗匯出往返後保留顯示', async () => {
  for (const date1904 of [false, true]) {
    const headers = ['出生日期', '識別碼'];
    const dateSerial = date1904 ? 43830 : 45292; // 兩者皆為 2024-01-01
    const sheet = XLSX.utils.aoa_to_sheet([headers, [dateSerial, 1234]]);
    sheet.A2!.z = 'yyyy-mm-dd';
    sheet.B2!.z = '000000';
    const workbook = XLSX.utils.book_new();
    workbook.Workbook = { ...(workbook.Workbook ?? {}), WBProps: { ...(workbook.Workbook?.WBProps ?? {}), date1904 } };
    XLSX.utils.book_append_sheet(workbook, sheet, '合成日期');
    const bytes = XLSX.write(workbook, { type: 'array', bookType: 'xlsx' });
    const input = bytes instanceof ArrayBuffer ? bytes : bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength) as ArrayBuffer;
    const parsed = await parseWorkbook(input);
    assert.equal(parsed.formatMetadata.date1904, date1904);
    assert.equal(parsed.rows[0]?.出生日期, dateSerial);
    assert.equal(parsed.rows[0]?.識別碼, 1234);
    const outputColumns = ['出生日期', 'Clean_出生日期', '識別碼', 'Clean_識別碼'];
    const outputRows: Row[] = [{ 出生日期: dateSerial, Clean_出生日期: dateSerial, 識別碼: 1234, Clean_識別碼: 1234 }];
    const exported = await parseWorkbook(exportWorkbook(outputColumns, outputRows, parsed.formatMetadata));
    const exportedBytes = XLSX.read(exportWorkbook(outputColumns, outputRows, parsed.formatMetadata), { type: 'array', cellNF: true, raw: true });
    const exportedSheet = exportedBytes.Sheets['RapidMiner Data']!;
    assert.equal(exported.formatMetadata.date1904, date1904);
    assert.equal(exportedSheet.A2?.z, 'yyyy-mm-dd');
    assert.equal(exportedSheet.B2?.z, 'yyyy-mm-dd');
    assert.equal(exportedSheet.C2?.z, '000000');
    assert.equal(exportedSheet.D2?.z, '000000');
    assert.equal(XLSX.SSF.format(exportedSheet.A2!.z!, exportedSheet.A2!.v as number, { date1904 }), '2024-01-01');
    assert.equal(XLSX.SSF.format(exportedSheet.C2!.z!, exportedSheet.C2!.v as number), '001234');
    assert.equal(exported.rows[0]?.Clean_出生日期, dateSerial);
    assert.equal(exported.rows[0]?.Clean_識別碼, 1234);
  }
});

test('拒絕合成超連結儲存格', async () => {
  for (const cell of [
    { t: 's', v: '點此', l: { Target: 'https://example.invalid/' } },
  ]) {
    const wb = XLSX.utils.book_new();
    const sheet = XLSX.utils.aoa_to_sheet([['欄位'], ['值']]);
    sheet.A2 = cell as XLSX.CellObject;
    XLSX.utils.book_append_sheet(wb, sheet, '合成');
    const bytes = XLSX.write(wb, { type: 'array', bookType: 'xlsx' });
    const buffer = bytes instanceof ArrayBuffer ? bytes : bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength) as ArrayBuffer;
    await assert.rejects(parseWorkbook(buffer), /公式|超連結/);
  }
});

test('公式只取快取結果並於匯出時移除公式', async () => {
  const wb = XLSX.utils.book_new();
  const sheet = XLSX.utils.aoa_to_sheet([['欄位'], [0]]);
  sheet.A2 = { t: 'n', f: '1+1', v: 2 };
  XLSX.utils.book_append_sheet(wb, sheet, '合成');
  const parsed = await parseWorkbook(XLSX.write(wb, {type:'array', bookType:'xlsx'}) as ArrayBuffer);
  assert.equal(parsed.rows[0]?.欄位, 2);
  assert.match(parsed.warnings.join(' '), /快取可能過期/);
  const output = XLSX.read(exportWorkbook(parsed.headers, parsed.rows), { type:'array' });
  const cell = output.Sheets[output.SheetNames[0]!]!.A2;
  assert.equal(cell.v, 2);
  assert.equal(cell.f, undefined);
});

test('拒絕合併儲存格，避免匯入時遺失合併範圍中的空白欄位位置', async () => {
  const wb = XLSX.utils.book_new();
  const sheet = XLSX.utils.aoa_to_sheet([['欄位 A', '欄位 B'], ['虛構值', null]]);
  sheet['!merges'] = [XLSX.utils.decode_range('A1:B1')];
  XLSX.utils.book_append_sheet(wb, sheet, '合成合併');
  const bytes = XLSX.write(wb, { type: 'array', bookType: 'xlsx' });
  const buffer = bytes instanceof ArrayBuffer ? bytes : bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength) as ArrayBuffer;
  await assert.rejects(parseWorkbook(buffer), /合併儲存格/);
});

test('拒絕非 XLSX ZIP 與缺少必要 OOXML parts 的檔案', async () => {
  const odsWorkbook = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(odsWorkbook, XLSX.utils.aoa_to_sheet([['虛構欄位'], ['虛構值']]), '合成');
  const ods = XLSX.write(odsWorkbook, { type: 'array', bookType: 'ods' });
  const odsBuffer = ods instanceof ArrayBuffer ? ods : ods.buffer.slice(ods.byteOffset, ods.byteOffset + ods.byteLength) as ArrayBuffer;
  await assert.rejects(parseWorkbook(odsBuffer), /必要的 XLSX OOXML 結構/);

  const bytes = syntheticFile();
  const buffer = bytes.slice(0);
  const view = new DataView(buffer);
  const raw = new Uint8Array(buffer);
  let eocd = buffer.byteLength - 22;
  while (eocd >= 0 && view.getUint32(eocd, true) !== 0x06054b50) eocd--;
  assert.ok(eocd >= 0);
  let offset = view.getUint32(eocd + 16, true), changed = false;
  for (let i = 0; i < view.getUint16(eocd + 10, true); i++) {
    const nameLength = view.getUint16(offset + 28, true), extraLength = view.getUint16(offset + 30, true), commentLength = view.getUint16(offset + 32, true);
    const name = new TextDecoder().decode(raw.subarray(offset + 46, offset + 46 + nameLength));
    if (name === 'xl/workbook.xml') {
      const local = view.getUint32(offset + 42, true);
      raw[offset + 46 + 5] = 0x78; // workbook.xml -> workbxxk.xml
      raw[local + 30 + 5] = 0x78;
      changed = true;
      break;
    }
    offset += 46 + nameLength + extraLength + commentLength;
  }
  assert.ok(changed);
  await assert.rejects(parseWorkbook(buffer), /必要的 XLSX OOXML 結構/);
});

test('拒絕 Excel error cells，避免將錯誤值改寫成一般文字', async () => {
  const wb = XLSX.utils.book_new();
  const sheet = XLSX.utils.aoa_to_sheet([['欄位'], ['虛構資料']]);
  sheet.A2 = { t: 'e', v: 7 };
  XLSX.utils.book_append_sheet(wb, sheet, '合成錯誤');
  const bytes = XLSX.write(wb, { type: 'array', bookType: 'xlsx' });
  const buffer = bytes instanceof ArrayBuffer ? bytes : bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength) as ArrayBuffer;
  await assert.rejects(parseWorkbook(buffer), /Excel 錯誤儲存格/);
});

test('明確空字串與空白儲存格以空字串和 null 區別往返', async () => {
  const wb = XLSX.utils.book_new();
  const sheet = XLSX.utils.aoa_to_sheet([['明確空字串', '空白'], ['', null]]);
  sheet.A2 = { t: 's', v: '' };
  XLSX.utils.book_append_sheet(wb, sheet, '合成空字串');
  const bytes = XLSX.write(wb, { type: 'array', bookType: 'xlsx' });
  const buffer = bytes instanceof ArrayBuffer ? bytes : bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength) as ArrayBuffer;
  const parsed = await parseWorkbook(buffer);
  assert.equal(parsed.rows[0]?.明確空字串, '');
  assert.equal(parsed.rows[0]?.空白, null);
  const exported = exportWorkbook(parsed.headers, parsed.rows);
  const final = await parseWorkbook(exported);
  assert.equal(final.rows[0]?.明確空字串, '');
  assert.equal(final.rows[0]?.空白, null);
});


test('拒絕 ZIP 項目名稱中的 NUL、反斜線及模糊編碼', async () => {
  const source = syntheticFile();
  const locate = (buffer: ArrayBuffer, predicate: (bytes: Uint8Array) => number) => {
    const view = new DataView(buffer);
    let eocd = buffer.byteLength - 22;
    while (eocd >= 0 && view.getUint32(eocd, true) !== 0x06054b50) eocd--;
    assert.ok(eocd >= 0);
    let offset = view.getUint32(eocd + 16, true);
    for (let i = 0; i < view.getUint16(eocd + 10, true); i++) {
      const length = view.getUint16(offset + 28, true);
      const name = new Uint8Array(buffer, offset + 46, length);
      const index = predicate(name);
      if (index >= 0) return { central: offset, local: view.getUint32(offset + 42, true), index };
      offset += 46 + length + view.getUint16(offset + 30, true) + view.getUint16(offset + 32, true);
    }
    throw new Error('合成 ZIP 找不到符合條件的項目');
  };
  const mutateNameByte = (indexOfByte: (name: Uint8Array) => number, value: number, flags?: number) => {
    const copy = source.slice(0);
    const pos = locate(copy, indexOfByte);
    const bytes = new Uint8Array(copy);
    bytes[pos.central + 46 + pos.index] = value;
    bytes[pos.local + 30 + pos.index] = value;
    if (flags !== undefined) {
      const view = new DataView(copy);
      view.setUint16(pos.central + 8, flags, true);
      view.setUint16(pos.local + 6, flags, true);
    }
    return copy;
  };
  await assert.rejects(parseWorkbook(mutateNameByte(name => name.indexOf(0x2f), 0x5c)), /不安全字元或路徑/);
  await assert.rejects(parseWorkbook(mutateNameByte(name => 0, 0)), /不安全字元或路徑/);
  await assert.rejects(parseWorkbook(mutateNameByte(name => 0, 0xff, 0x0800)), /編碼/);
});

test('允許空的 ZIP 目錄項，拒絕含資料的目錄項', async () => {
  const withDirectory = (source: ArrayBuffer, nonempty: boolean) => {
    const view = new DataView(source);
    let eocd = source.byteLength - 22;
    while (eocd >= 0 && view.getUint32(eocd, true) !== 0x06054b50) eocd--;
    assert.ok(eocd >= 0);
    const centralOffset = view.getUint32(eocd + 16, true);
    const centralSize = view.getUint32(eocd + 12, true);
    const name = new TextEncoder().encode('xl/');
    const local = new Uint8Array(30 + name.length);
    const lv = new DataView(local.buffer);
    lv.setUint32(0, 0x04034b50, true); lv.setUint16(4, 20, true);
    lv.setUint32(18, 0, true); lv.setUint32(22, nonempty ? 1 : 0, true);
    lv.setUint16(26, name.length, true); local.set(name, 30);
    const central = new Uint8Array(46 + name.length);
    const cv = new DataView(central.buffer);
    cv.setUint32(0, 0x02014b50, true); cv.setUint16(4, 20, true); cv.setUint16(6, 20, true);
    cv.setUint32(20, 0, true); cv.setUint32(24, nonempty ? 1 : 0, true);
    cv.setUint16(28, name.length, true); cv.setUint32(42, centralOffset, true); central.set(name, 46);
    const original = new Uint8Array(source);
    const output = new Uint8Array(source.byteLength + local.length + central.length);
    output.set(original.subarray(0, centralOffset), 0);
    output.set(local, centralOffset);
    output.set(central, centralOffset + local.length);
    output.set(original.subarray(centralOffset, eocd), centralOffset + local.length + central.length);
    output.set(original.subarray(eocd), eocd + local.length + central.length);
    const ov = new DataView(output.buffer);
    const newEocd = eocd + local.length + central.length;
    ov.setUint16(newEocd + 8, view.getUint16(eocd + 8, true) + 1, true);
    ov.setUint16(newEocd + 10, view.getUint16(eocd + 10, true) + 1, true);
    ov.setUint32(newEocd + 12, centralSize + central.length, true);
    ov.setUint32(newEocd + 16, centralOffset + local.length, true);
    return output.buffer;
  };
  await parseWorkbook(withDirectory(syntheticFile(), false));
  await assert.rejects(parseWorkbook(withDirectory(syntheticFile(), true)), /目錄項目不得包含資料/);
});

test('超過壓縮檔大小限制時拒絕，且不呼叫 XLSX 解析', async () => {
  const tooLarge = new ArrayBuffer(XLSX_LIMITS.compressedBytes + 1);
  await assert.rejects(parseWorkbook(tooLarge), /25 MiB/);
});

test('偽裝 ZIP 或破損 central directory fail-closed', async () => {
  await assert.rejects(parseWorkbook(new ArrayBuffer(32)), /有效的 XLSX\/ZIP/);
  const broken = syntheticFile();
  const view = new DataView(broken);
  let eocd = -1;
  for (let i = broken.byteLength - 22; i >= Math.max(0, broken.byteLength - 65_557); i--) if (view.getUint32(i, true) === 0x06054b50) { eocd = i; break; }
  assert.ok(eocd >= 0);
  view.setUint32(eocd, 0, true);
  await assert.rejects(parseWorkbook(broken), /有效的 XLSX\/ZIP/);
});

test('匯入保留中間全空白資料列及回報原工作表名稱', async () => {
  const wb = XLSX.utils.book_new();
  const headers = [...requiredColumns];
  const row = headers.map(h => h === '個案姓名' ? '虛構甲' : null);
  XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet([headers, row, [], row]), 'Data');
  const bytes = XLSX.write(wb, { type: 'array', bookType: 'xlsx' });
  const parsed = await parseWorkbook(bytes instanceof ArrayBuffer ? bytes : bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength) as ArrayBuffer);
  assert.equal(parsed.sheetName, 'Data');
  assert.equal(parsed.rows.length, 3);
  assert.ok(Object.values(parsed.rows[1]!).every(value => value == null));
});

test('偽造 ZIP 解壓長度時在 SheetJS 前以實際串流大小拒絕', async () => {
  const bytes = syntheticFile();
  const data = new Uint8Array(bytes);
  const view = new DataView(bytes);
  let central = -1;
  for (let i = bytes.byteLength - 22; i >= bytes.byteLength - 65_557; i--) if (view.getUint32(i, true) === 0x06054b50) { central = i; break; }
  assert.ok(central >= 0);
  const count = view.getUint16(central + 10, true), start = view.getUint32(central + 16, true);
  let offset = start, changed = false;
  for (let i = 0; i < count; i++) {
    const name = view.getUint16(offset + 28, true), extra = view.getUint16(offset + 30, true), comment = view.getUint16(offset + 32, true);
    const size = view.getUint32(offset + 24, true);
    if (size > 1) { view.setUint32(offset + 24, size - 1, true); changed = true; break; }
    offset += 46 + name + extra + comment;
  }
  assert.ok(changed);
  assert.ok(data.length > 0);
  await assert.rejects(parseWorkbook(bytes), /大小|CRC/);
});

test('工作表範圍非 A1 起始或範圍無效時 fail-closed', () => {
  assert.throws(() => validatedSheetRange('B1:L2'), /必須從 A1/);
  assert.throws(() => validatedSheetRange('not-a-range'), /範圍格式錯誤/);
});

test('ZIP 目錄重複名稱及多磁碟結構均被拒絕', async () => {
  const { readFileSync } = await import('node:fs');
  const source = readFileSync(new URL('../fixtures/synthetic-input.xlsx', import.meta.url));
  const duplicate = Uint8Array.from(source).buffer;
  const view = new DataView(duplicate);
  let eocd = duplicate.byteLength - 22;
  while (eocd >= 0 && view.getUint32(eocd, true) !== 0x06054b50) eocd--;
  assert.ok(eocd >= 0);
  const entries: Array<{name:Uint8Array; central:number; local:number}> = [];
  let offset = view.getUint32(eocd + 16, true);
  for (let i = 0; i < view.getUint16(eocd + 10, true); i++) {
    const n = view.getUint16(offset + 28, true), extra = view.getUint16(offset + 30, true), comment = view.getUint16(offset + 32, true);
    entries.push({name:new Uint8Array(duplicate,offset + 46,n),central:offset,local:view.getUint32(offset + 42,true)});
    offset += 46 + n + extra + comment;
  }
  const match = entries.flatMap((a,i)=>entries.slice(i+1).map(b=>[a,b] as const)).find(([a,b])=>a.name.length===b.name.length);
  assert.ok(match, '合成 fixture 需要兩個等長的項目名稱');
  const [first, second] = match;
  new Uint8Array(duplicate,second.central + 46,second.name.length).set(first.name);
  new Uint8Array(duplicate,second.local + 30,second.name.length).set(first.name);
  await assert.rejects(parseWorkbook(duplicate), /重複 ZIP 項目名稱/);
  const multidisk = Uint8Array.from(source).buffer;
  new DataView(multidisk).setUint16(eocd + 4,1,true);
  await assert.rejects(parseWorkbook(multidisk), /多磁碟/);
  const trailing = new Uint8Array(source.length + 1); trailing.set(source);
  await assert.rejects(parseWorkbook(trailing.buffer), /格式不完整/);
});

test('ZIP 包含已識別的巨集、外部連結或內嵌物件時拒絕', async () => {
  const {readFileSync}=await import('node:fs');
  const source=readFileSync(new URL('../fixtures/synthetic-input.xlsx',import.meta.url));
  for(const target of ['xl/vbaProject.bin','xl/externalLinks/','xl/embeddings/a']) {
    const data=Uint8Array.from(source).buffer, view=new DataView(data), bytes=new Uint8Array(data);
    let eocd=data.byteLength-22; while(eocd>=0&&view.getUint32(eocd,true)!==0x06054b50)eocd--;
    let offset=view.getUint32(eocd+16,true), found=false;
    for(let i=0;i<view.getUint16(eocd+10,true);i++) {
      const n=view.getUint16(offset+28,true), extra=view.getUint16(offset+30,true), comment=view.getUint16(offset+32,true);
      if(n===target.length) {
        const name=new TextEncoder().encode(target), local=view.getUint32(offset+42,true);
        bytes.set(name,offset+46); bytes.set(name,local+30); if(target.endsWith('/')) view.setUint32(offset+24,0,true); found=true; break;
      }
      offset+=46+n+extra+comment;
    }
    assert.ok(found, `未找到同長度的合成 ZIP 項目：${target}`);
    await assert.rejects(parseWorkbook(data), /巨集、外部連結或內嵌物件/);
  }
});

test('宣告範圍小於實際資料時拒絕而非靜默截斷', async () => {
  const {readFileSync}=await import('node:fs');
  const source=readFileSync(new URL('../fixtures/synthetic-input.xlsx',import.meta.url));
  const archive=XLSX.CFB.read(source,{type:'buffer'});
  const part=archive.FileIndex.find((entry: { name: string; content?: Uint8Array; size: number })=>entry.name==='sheet1.xml');
  assert.ok(part?.content);
  const xml=Buffer.from(part.content).toString('utf8');
  assert.match(xml,/A1:L3/);
  part.content=Buffer.from(xml.replace('A1:L3','A1:K3'));
  part.size=part.content.length;
  const bytes=XLSX.CFB.write(archive,{fileType:'zip',type:'buffer'}) as Buffer;
  const buffer=bytes.buffer.slice(bytes.byteOffset,bytes.byteOffset+bytes.byteLength) as ArrayBuffer;
  await assert.rejects(parseWorkbook(buffer),/範圍外的儲存格/);
});

test('拒絕非有限數值，避免無效數字流入清洗結果', async () => {
  for (const value of [Infinity, -Infinity, NaN]) {
    const workbook = XLSX.utils.book_new();
    const sheet = XLSX.utils.aoa_to_sheet([['欄位'], [1]]);
    sheet.A2 = {t:'n',v:value};
    XLSX.utils.book_append_sheet(workbook, sheet, '虛構');
    const bytes = XLSX.write(workbook, {type:'array',bookType:'xlsx'});
    const buffer = bytes instanceof ArrayBuffer ? bytes : bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength) as ArrayBuffer;
    await assert.rejects(parseWorkbook(buffer), /不支援的儲存格型別|Excel 錯誤儲存格/);
  }
});
