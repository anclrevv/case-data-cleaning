import { readFile } from 'node:fs/promises';
import { expect, it } from 'vitest';
import * as XLSX from 'xlsx';
import { cleanRows } from '../src/engine.ts';
import { parseWorkbook, exportWorkbook } from '../src/xlsx-io.ts';

it.each(['functional','functional-shared'])('compares 30 synthetic rows across generated columns using %s against AI Studio', async fixture => {
  const input = Uint8Array.from(await readFile(new URL(`../fixtures/synthetic-${fixture}-input.xlsx`, import.meta.url)));
  const parsed = await parseWorkbook(input.buffer), result = cleanRows(parsed.headers, parsed.rows, parsed.legacyRuleText);
  const website = XLSX.read(exportWorkbook(result.columns, result.rows, parsed.formatMetadata), {type:'array'});
  const golden = XLSX.read(await readFile(new URL(`../fixtures/synthetic-${fixture}-rapidminer.xlsx`, import.meta.url)), {type:'buffer'});
  const a=website.Sheets[website.SheetNames[0]], b=golden.Sheets[golden.SheetNames[0]];
  expect(a['!ref']).toBe('A1:Z31'); expect(b['!ref']).toBe(a['!ref']);
  for(let row=2;row<=31;row++) for(let col=0;col<25;col++) {
    const header=result.columns[col];
    if (!/^(Clean_|Extracted_)/.test(header) || header==='Clean_出生日期') continue;
    const address=XLSX.utils.encode_cell({r:row-1,c:col});
    expect(a[address]?.v ?? '',address).toEqual(b[address]?.v ?? '');
  }
});

it('distinguishes an XML carriage-return entity from an OOXML escaped carriage return in the RapidMiner reference', async () => {
  const input=Uint8Array.from(await readFile(new URL('../fixtures/synthetic-cr-entity-input.xlsx',import.meta.url)));
  const parsed=await parseWorkbook(input.buffer);
  const cleaned=cleanRows(parsed.headers,parsed.rows,parsed.legacyRuleText);
  expect(cleaned.rows[16].Clean_個案姓名).toBe('甲 乙 丙');
  const path='../fixtures/synthetic-cr-entity-rapidminer.xlsx';
  const golden=XLSX.read(await readFile(new URL(path,import.meta.url)),{type:'buffer'});
  const sheet=golden.Sheets[golden.SheetNames[0]];
  expect(sheet.A18.v).toBe('\t甲\n乙\r丙');
  expect(sheet.B18.v).toBe('甲 乙 丙');
});

it('uses the saved value for a stale synthetic formula, matching the AI Studio output', async () => {
  const input = Uint8Array.from(await readFile(new URL('../fixtures/synthetic-stale-formula-input.xlsx', import.meta.url)));
  const parsed = await parseWorkbook(input.buffer);
  expect(parsed.warnings.some(w => w.includes('快取可能過期'))).toBe(true);
  const result = cleanRows(parsed.headers, parsed.rows, parsed.legacyRuleText);
  const website = XLSX.read(exportWorkbook(result.columns, result.rows, parsed.formatMetadata), {type:'array'});
  const golden = XLSX.read(await readFile(new URL('../fixtures/synthetic-stale-formula-rapidminer.xlsx', import.meta.url)), {type:'buffer'});
  const a = XLSX.utils.sheet_to_json<Record<string, unknown>>(website.Sheets[website.SheetNames[0]]);
  const b = XLSX.utils.sheet_to_json<Record<string, unknown>>(golden.Sheets[golden.SheetNames[0]]);
  for (const column of ['手機', 'Clean_手機']) {
    expect(a[0][column]).toBe('0912345678');
    expect(b[0][column]).toBe(a[0][column]);
  }
});

it('matches the AI Studio formula fixture except for accepted sheet name and birth date differences', async () => {
  const input = Uint8Array.from(await readFile(new URL('../fixtures/synthetic-formula-input.xlsx', import.meta.url)));
  const parsed = await parseWorkbook(input.buffer);
  expect(parsed.warnings.some(w => w.includes('快取可能過期'))).toBe(true);
  const result = cleanRows(parsed.headers, parsed.rows, parsed.legacyRuleText);
  const website = XLSX.read(exportWorkbook(result.columns, result.rows, parsed.formatMetadata), {type:'array', cellNF:true});
  const golden = XLSX.read(await readFile(new URL('../fixtures/synthetic-formula-rapidminer.xlsx', import.meta.url)), {type:'buffer', cellNF:true});
  expect(website.SheetNames).toEqual(['RapidMiner Data']);
  expect(golden.SheetNames).toEqual(['38 - Split Output']);
  const actual = website.Sheets[website.SheetNames[0]], reference = golden.Sheets[golden.SheetNames[0]];
  expect(actual['!ref']).toBe('A1:Z3');
  expect(reference['!ref']).toBe(actual['!ref']);
  for (let r=0; r<3; r++) for (let c=0; c<26; c++) {
    const address = XLSX.utils.encode_cell({r,c}), a = actual[address], b = reference[address];
    if (address === 'K2' || address === 'L2') expect([a.t,a.v,b.t,b.v]).toEqual(['n',1150101,'s','1150101']);
    else expect([a?.t,a?.v,a?.z], address).toEqual([b?.t,b?.v,b?.z]);
  }
});

it('reproduces the AI Studio fixture except for the documented sheet name and numeric birth date', async () => {
  const input = Uint8Array.from(await readFile(new URL('../fixtures/synthetic-input.xlsx', import.meta.url)));
  const parsed = await parseWorkbook(input.buffer);
  const result = cleanRows(parsed.headers, parsed.rows, parsed.legacyRuleText);
  const website = XLSX.read(exportWorkbook(result.columns, result.rows, parsed.formatMetadata), {type:'array', cellNF:true});
  const golden = XLSX.read(await readFile(new URL('../fixtures/synthetic-rapidminer.xlsx', import.meta.url)), {type:'buffer', cellNF:true});
  expect(website.SheetNames).toEqual(['RapidMiner Data']);
  expect(golden.SheetNames).toEqual(['38 - Split Output']);
  const actual = website.Sheets[website.SheetNames[0]];
  const reference = golden.Sheets[golden.SheetNames[0]];
  expect(actual['!ref']).toBe('A1:Z3');
  expect(reference['!ref']).toBe(actual['!ref']);
  for (let r = 0; r < 3; r++) {
    for (let c = 0; c < 26; c++) {
      const address = XLSX.utils.encode_cell({r,c});
      const a = actual[address], b = reference[address];
      if (address === 'K2' || address === 'L2') {
        expect([a.t,a.v,b.t,b.v]).toEqual(['n',1150101,'s','1150101']);
      } else {
        expect([a?.t,a?.v,a?.z], address).toEqual([b?.t,b?.v,b?.z]);
      }
    }
  }
});

it('matches the AI Studio edge fixture except for the documented numeric birth date', async () => {
  const input = Uint8Array.from(await readFile(new URL('../fixtures/synthetic-edge-input.xlsx', import.meta.url)));
  const parsed = await parseWorkbook(input.buffer);
  const result = cleanRows(parsed.headers, parsed.rows, parsed.legacyRuleText);
  const website = XLSX.read(exportWorkbook(result.columns, result.rows, parsed.formatMetadata), {type:'array', cellNF:true});
  const golden = XLSX.read(await readFile(new URL('../fixtures/synthetic-edge-rapidminer.xlsx', import.meta.url)), {type:'buffer', cellNF:true});
  expect(website.SheetNames).toEqual(['RapidMiner Data']);
  expect(golden.SheetNames).toEqual(['38 - Split Output']);
  const actual = website.Sheets[website.SheetNames[0]];
  const reference = golden.Sheets[golden.SheetNames[0]];
  expect(actual['!ref']).toBe('A1:Z9');
  expect(reference['!ref']).toBe(actual['!ref']);
  for (let r = 0; r < 9; r++) {
    for (let c = 0; c < 26; c++) {
      const address = XLSX.utils.encode_cell({r,c});
      const a = actual[address], b = reference[address];
      if (address === 'K2' || address === 'L2') {
        expect([a.t,a.v,b.t,b.v]).toEqual(['n',1150101,'s','1150101']);
      } else {
        expect([a?.t,a?.v,a?.z], address).toEqual([b?.t,b?.v,b?.z]);
      }
    }
  }
});

it('preserves the date cell while the AI Studio reference writes its serial as text', async () => {
  const input = Uint8Array.from(await readFile(new URL('../fixtures/synthetic-date-input.xlsx', import.meta.url)));
  const parsed = await parseWorkbook(input.buffer);
  const result = cleanRows(parsed.headers, parsed.rows, parsed.legacyRuleText);
  const website = XLSX.read(exportWorkbook(result.columns, result.rows, parsed.formatMetadata), {type:'array', cellNF:true});
  const golden = XLSX.read(await readFile(new URL('../fixtures/synthetic-date-rapidminer.xlsx', import.meta.url)), {type:'buffer', cellNF:true});
  expect(website.SheetNames).toEqual(['RapidMiner Data']);
  expect(golden.SheetNames).toEqual(['38 - Split Output']);
  const actual = website.Sheets[website.SheetNames[0]];
  const reference = golden.Sheets[golden.SheetNames[0]];
  expect(actual['!ref']).toBe('A1:Z3');
  expect(reference['!ref']).toBe(actual['!ref']);
  for (let r = 0; r < 3; r++) {
    for (let c = 0; c < 26; c++) {
      const address = XLSX.utils.encode_cell({r,c});
      const a = actual[address], b = reference[address];
      if (address === 'K2' || address === 'L2') {
        expect([a.t,a.v,a.z,b.t,b.v,b.z]).toEqual(['n',36527,'yyyy-mm-dd','s','36527','General']);
      } else {
        expect([a?.t,a?.v,a?.z], address).toEqual([b?.t,b?.v,b?.z]);
      }
    }
  }
});

it('preserves the 1904 date system while the AI Studio reference writes a serial as text', async () => {
  const input = Uint8Array.from(await readFile(new URL('../fixtures/synthetic-date1904-input.xlsx', import.meta.url)));
  const parsed = await parseWorkbook(input.buffer);
  const result = cleanRows(parsed.headers, parsed.rows, parsed.legacyRuleText);
  const website = XLSX.read(exportWorkbook(result.columns, result.rows, parsed.formatMetadata), {type:'array', cellNF:true});
  const golden = XLSX.read(await readFile(new URL('../fixtures/synthetic-date1904-rapidminer.xlsx', import.meta.url)), {type:'buffer', cellNF:true});
  expect(website.Workbook?.WBProps?.date1904).toBe(true);
  expect(Boolean(golden.Workbook?.WBProps?.date1904)).toBe(false);
  expect(website.SheetNames).toEqual(['RapidMiner Data']);
  expect(golden.SheetNames).toEqual(['38 - Split Output']);
  const actual = website.Sheets[website.SheetNames[0]];
  const reference = golden.Sheets[golden.SheetNames[0]];
  expect(actual['!ref']).toBe('A1:Z3');
  expect(reference['!ref']).toBe(actual['!ref']);
  for (let r = 0; r < 3; r++) {
    for (let c = 0; c < 26; c++) {
      const address = XLSX.utils.encode_cell({r,c});
      const a = actual[address], b = reference[address];
      if (address === 'K2' || address === 'L2') {
        expect([a.t,a.v,a.z,b.t,b.v,b.z]).toEqual(['n',35065,'yyyy-mm-dd','s','35065','General']);
      } else {
        expect([a?.t,a?.v,a?.z], address).toEqual([b?.t,b?.v,b?.z]);
      }
    }
  }
});

it('cleans numeric phone copies while preserving original numeric cells', async () => {
  const input = Uint8Array.from(await readFile(new URL('../fixtures/synthetic-phone-input.xlsx', import.meta.url)));
  const parsed = await parseWorkbook(input.buffer);
  const result = cleanRows(parsed.headers, parsed.rows, parsed.legacyRuleText);
  const website = XLSX.read(exportWorkbook(result.columns, result.rows, parsed.formatMetadata), {type:'array', cellNF:true});
  const golden = XLSX.read(await readFile(new URL('../fixtures/synthetic-phone-rapidminer.xlsx', import.meta.url)), {type:'buffer', cellNF:true});
  const actual = website.Sheets[website.SheetNames[0]];
  const reference = golden.Sheets[golden.SheetNames[0]];
  expect([actual.M2.t, actual.M2.v, actual.M2.z]).toEqual(['n',423456789,'0000000000']);
  expect([actual.O2.t, actual.O2.v, actual.O2.z]).toEqual(['n',912345678,'0000000000']);
  for (const address of ['N2', 'P2']) {
    expect([actual[address].t, actual[address].v]).toEqual([reference[address].t, reference[address].v]);
  }
  expect(actual.N2.v).toBe('04-23456789');
  expect(actual.P2.v).toBe('0912345678');
});

it('runs contact extraction on a numeric value without changing its original cell', async () => {
  const input = Uint8Array.from(await readFile(new URL('../fixtures/synthetic-numeric-input.xlsx', import.meta.url)));
  const parsed = await parseWorkbook(input.buffer);
  const result = cleanRows(parsed.headers, parsed.rows, parsed.legacyRuleText);
  const website = XLSX.read(exportWorkbook(result.columns, result.rows, parsed.formatMetadata), {type:'array', cellNF:true});
  const golden = XLSX.read(await readFile(new URL('../fixtures/synthetic-numeric-rapidminer.xlsx', import.meta.url)), {type:'buffer', cellNF:true});
  const actual = website.Sheets[website.SheetNames[0]];
  const reference = golden.Sheets[golden.SheetNames[0]];
  expect([actual.U2.t,actual.U2.v]).toEqual(['n',912345678]);
  for (const address of ['V2','W2','X2','Y2']) {
    expect([actual[address].t,actual[address].v], address).toEqual([reference[address].t,reference[address].v]);
  }
  expect(actual.Y2.v).toBe('0912345678');
});

it('matches numeric phone and contact boundary outputs from AI Studio', async () => {
  const input = Uint8Array.from(await readFile(new URL('../fixtures/synthetic-numeric-boundary-input.xlsx', import.meta.url)));
  const parsed = await parseWorkbook(input.buffer);
  const result = cleanRows(parsed.headers, parsed.rows, parsed.legacyRuleText);
  const website = XLSX.read(exportWorkbook(result.columns, result.rows, parsed.formatMetadata), {type:'array', cellNF:true});
  const golden = XLSX.read(await readFile(new URL('../fixtures/synthetic-numeric-boundary-rapidminer.xlsx', import.meta.url)), {type:'buffer', cellNF:true});
  const actual = website.Sheets[website.SheetNames[0]];
  const reference = golden.Sheets[golden.SheetNames[0]];
  expect(actual['!ref']).toBe('A1:Z8');
  expect(reference['!ref']).toBe(actual['!ref']);
  for (let row = 2; row <= 8; row++) {
    for (const column of ['N','P','V','W','X','Y']) {
      const address = column + row;
      expect([actual[address]?.t,actual[address]?.v], address).toEqual([reference[address]?.t,reference[address]?.v]);
    }
  }
});

it('matches exponent-range numeric phone and contact outputs from AI Studio', async () => {
  const input = Uint8Array.from(await readFile(new URL('../fixtures/synthetic-exponent-input.xlsx', import.meta.url)));
  const parsed = await parseWorkbook(input.buffer);
  const result = cleanRows(parsed.headers, parsed.rows, parsed.legacyRuleText);
  const website = XLSX.read(exportWorkbook(result.columns, result.rows, parsed.formatMetadata), {type:'array', cellNF:true});
  const golden = XLSX.read(await readFile(new URL('../fixtures/synthetic-exponent-rapidminer.xlsx', import.meta.url)), {type:'buffer', cellNF:true});
  const actual = website.Sheets[website.SheetNames[0]];
  const reference = golden.Sheets[golden.SheetNames[0]];
  expect(actual['!ref']).toBe('A1:Z13');
  expect(reference['!ref']).toBe(actual['!ref']);
  for (let row = 2; row <= 13; row++) {
    for (const column of ['N','P','V','W','X','Y']) {
      const address = column + row;
      expect([actual[address]?.t,actual[address]?.v], address).toEqual([reference[address]?.t,reference[address]?.v]);
    }
  }
});

it('applies phone and contact rules to boolean copies while preserving originals', async () => {
  const input = Uint8Array.from(await readFile(new URL('../fixtures/synthetic-boolean-input.xlsx', import.meta.url)));
  const parsed = await parseWorkbook(input.buffer);
  const result = cleanRows(parsed.headers, parsed.rows, parsed.legacyRuleText);
  const website = XLSX.read(exportWorkbook(result.columns, result.rows, parsed.formatMetadata), {type:'array', cellNF:true});
  const golden = XLSX.read(await readFile(new URL('../fixtures/synthetic-boolean-rapidminer.xlsx', import.meta.url)), {type:'buffer', cellNF:true});
  const actual = website.Sheets[website.SheetNames[0]];
  const reference = golden.Sheets[golden.SheetNames[0]];
  for (const address of ['M2','O2','U2']) expect([actual[address].t,actual[address].v]).toEqual(['b',true]);
  for (const address of ['N2','P2','V2','W2','X2','Y2']) {
    expect([actual[address]?.t,actual[address]?.v], address).toEqual([reference[address]?.t,reference[address]?.v]);
  }
});

it('matches both boolean values in phone and contact generated fields', async () => {
  const input = Uint8Array.from(await readFile(new URL('../fixtures/synthetic-boolean-both-input.xlsx', import.meta.url)));
  const parsed = await parseWorkbook(input.buffer);
  const result = cleanRows(parsed.headers, parsed.rows, parsed.legacyRuleText);
  const website = XLSX.read(exportWorkbook(result.columns, result.rows, parsed.formatMetadata), {type:'array', cellNF:true});
  const golden = XLSX.read(await readFile(new URL('../fixtures/synthetic-boolean-both-rapidminer.xlsx', import.meta.url)), {type:'buffer', cellNF:true});
  const actual = website.Sheets[website.SheetNames[0]];
  const reference = golden.Sheets[golden.SheetNames[0]];
  for (const row of [2,3]) {
    for (const column of ['M','O','U']) {
      const address = column + row;
      expect([actual[address].t,actual[address].v], address).toEqual(['b',row === 2]);
    }
    for (const column of ['N','P','V','W','X','Y']) {
      const address = column + row;
      expect([actual[address]?.t,actual[address]?.v], address).toEqual([reference[address]?.t,reference[address]?.v]);
    }
  }
});
