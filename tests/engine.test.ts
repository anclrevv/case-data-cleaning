import { test } from 'node:test';
import assert from 'node:assert/strict';
import { applyReplaceRule, cleanRows, requiredColumns, validateSchema, type Row } from '../src/engine.ts';
import registry from '../src/rmp-rules.json' with { type: 'json' };
function row(): Row { return Object.fromEntries(requiredColumns.map(c => [c, ''])) as Row; }
test('驗證必要欄位、重複欄位及命名衝突', () => {
 assert.ok(validateSchema(['個案姓名', '個案姓名', 'Clean_手機']).length >= 3);
 assert.deepEqual(validateSchema(requiredColumns), []);
});
test('複製原始欄位、順序、電話與地址規則', () => {
 const source = {...row(), 個案姓名: ' 測試甲 ', 連絡電話:'423456789轉12', 手機:'912-345-678', 居住地址:'台中市１２３號', 聯絡人:'測試乙-0912-345-678', 備註:'虛構'};
 const result = cleanRows([...requiredColumns, '備註'], [source]);
 assert.equal(result.rows[0].個案姓名, ' 測試甲 ');
 assert.equal(result.rows[0].Clean_個案姓名, '測試甲');
 assert.equal(result.rows[0].Clean_連絡電話, '04-23456789#12');
 assert.equal(result.rows[0].Clean_手機, '0912345678');
 assert.equal(result.rows[0].Clean_居住地址, '台中市123號');
 assert.equal(result.rows[0].Clean_聯絡人姓名, '測試乙');
 assert.equal(result.rows[0].Clean_聯絡人電話, '0912345678');
 assert.equal(result.columns.length, 26); assert.equal(result.columns[25], '備註');
 assert.equal(result.stats.length, 36); assert.equal(source.手機, '912-345-678');
});
test('保留數字及缺失值，不刪除資料列', () => {
 const a = {...row(), 出生日期: 1150101, 手機: null};
 const result = cleanRows(requiredColumns, [a, a]);
 assert.equal(result.rows.length, 2); assert.equal(result.rows[0].Clean_出生日期, 1150101);
 assert.equal(result.rows[0].Clean_手機, null);
});

test('只刪除尾端所有欄位皆空白的資料列', () => {
 const headers=[...requiredColumns,'備註'];
 const empty={...row(),備註:null};
 const values=[{...empty,個案姓名:'虛構甲'},empty,{...empty,備註:'僅額外欄位有值'},empty];
 const out=cleanRows(headers,values);
 assert.equal(out.removedTrailingRows,1);
 assert.equal(out.rows.length,3);
 assert.equal(out.rows[1].個案姓名,'');
 assert.equal(out.rows[2].備註,'僅額外欄位有值');
 for (const value of [' ',0,false]) {
   const kept=cleanRows(headers,[{...empty,備註:value}]);
   assert.equal(kept.rows.length,1);
   assert.equal(kept.removedTrailingRows,0);
 }
 assert.equal(cleanRows(headers,[empty,empty]).removedTrailingRows,2);
});

test('轉錄的 36 條 Replace 順序與 XML 登錄一致', () => {
 const rules = registry.operators.filter(op => op.class === 'replace');
 assert.equal(rules.length, 36);
 assert.deepEqual(rules.map(op => op.name), [
  '03 - 清除換行與 Tab','04 - Normalize Spaces','05 - Trim Spaces','06 - 將無效值轉成空白',
  ...Array.from({length:10},(_,i)=>`全形數字${i === 8 ? '' : ' '}${'０１２３４５６７８９'[i]} to ${i}`),
  '17 - 抽聯絡電話','18 - 抽手機號碼','19 - 移除手機號碼的『-』','20 - 手機號碼缺0補0','21 - 無效電話號碼處理',
  '22 - 抽聯絡人姓名','22A - 去除多餘括號','22B -整理無效字元','23 - Trim 聯絡人姓名','24 - 無效聯絡人姓名處理',
  '25 - 聯絡人電話號碼規則','26 - 其他區碼時改抓第一支 09','27 - 無效抽取聯絡人電話轉空白',
  '29 - 分機符號統一為 #','30 - 電話移除連字號與空白','31 - Format 04 市話','32 - 市話號碼缺0補0',
  '33 - 8 碼台中市話補 04','34 - 手機號碼缺0補0','35 - 無效聯絡電話處理',
  '36 - 聯絡人姓名去空白','37 - 無效姓名轉空白'
 ]);
 for (const rule of rules) {
  assert.equal(typeof rule.parameters.replace_what, 'string', `${rule.name} regex`);
  assert.ok(['single','subset','regular_expression'].includes(String(rule.parameters.attribute_filter_type)), rule.name);
 }
});

test('每次執行統計均按 36 條規則名稱與順序追溯', () => {
 const result = cleanRows(requiredColumns, [{...row(), 個案姓名:'未知', 居住地址:'台中市１２號', 聯絡人:'測試乙-0912345678'}]);
 const names = registry.operators.filter(op => op.class === 'replace').map(op => op.name);
 assert.deepEqual(result.stats.map(s => s.name), names);
 assert.ok(result.stats.some(s => s.hits > 0 && s.changes > 0));
 assert.equal(result.rows[0].Clean_個案姓名, '');
});

test('36 條 Replace 各有具體合成輸入、命中與輸出追溯', () => {
 const cases: Array<[string,string,string,string]> = [
  ['03 - 清除換行與 Tab','Clean_個案姓名','甲\n乙','甲 乙'],
  ['04 - Normalize Spaces','Clean_個案姓名','甲　　乙','甲 乙'],
  ['05 - Trim Spaces','Clean_個案姓名',' 甲 ','甲'],
  ['06 - 將無效值轉成空白','Clean_個案姓名','未知',''],
  ...Array.from({length:10},(_,i)=>[`全形數字${i===8?'':' '}${'０１２３４５６７８９'[i]} to ${i}`,'Clean_居住地址',`地址${'０１２３４５６７８９'[i]}`,`地址${i}`] as [string,string,string,string]),
  ['17 - 抽聯絡電話','Clean_連絡電話','04-2345-6789#12','04-2345-6789#12'],
  ['18 - 抽手機號碼','Clean_手機',' 0912345678 ext','0912345678'],
  ['19 - 移除手機號碼的『-』','Clean_手機','0912-345 678','0912345678'],
  ['20 - 手機號碼缺0補0','Clean_手機','912345678','0912345678'],
  ['21 - 無效電話號碼處理','Clean_手機','abc',''],
  ['22 - 抽聯絡人姓名','Extracted_聯絡人姓名','測試乙-0912345678','測試乙'],
  ['22A - 去除多餘括號','Extracted_聯絡人姓名','測(備)乙','測乙'],
  ['22B -整理無效字元','Extracted_聯絡人姓名','!',''],
  ['23 - Trim 聯絡人姓名','Extracted_聯絡人姓名',' 測試乙 ','測試乙'],
  ['24 - 無效聯絡人姓名處理','Extracted_聯絡人姓名','未知',''],
  ['25 - 聯絡人電話號碼規則','Extracted_聯絡人電話','測試乙-0912345678','0912345678'],
  ['26 - 其他區碼時改抓第一支 09','Extracted_聯絡人電話','市話04-2345-6789 手機0912345678','0912345678'],
  ['27 - 無效抽取聯絡人電話轉空白','Extracted_聯絡人電話','無電話',''],
  ['29 - 分機符號統一為 #','Clean_連絡電話','04-2345-6789轉12','04-2345-6789#12'],
  ['30 - 電話移除連字號與空白','Clean_連絡電話','04-2345 6789','0423456789'],
  ['31 - Format 04 市話','Clean_連絡電話','0423456789','04-23456789'],
  ['32 - 市話號碼缺0補0','Clean_連絡電話','423456789','04-23456789'],
  ['33 - 8 碼台中市話補 04','Clean_連絡電話','23456789','04-23456789'],
  ['34 - 手機號碼缺0補0','Clean_連絡電話','912345678','0912345678'],
  ['35 - 無效聯絡電話處理','Clean_連絡電話','123',''],
  ['36 - 聯絡人姓名去空白','Clean_聯絡人姓名',' 測試乙 ','測試乙'],
  ['37 - 無效姓名轉空白','Clean_聯絡人姓名','未知','']
 ];
 assert.equal(cases.length,36);
 for (const [name,column,input,expected] of cases) {
  const op = registry.operators.find(o=>o.name===name);
  assert.ok(op, `registry contains ${name}`);
  const data: Row = {[column]:input};
  const stat = applyReplaceRule(op!, [data], [column]);
  assert.equal(stat.hits,1,`${name} should match its witness`);
  assert.equal(data[column],expected,`${name} output`);
 }
});

test('拒絕轉錄外的 Replace 參數與 Java replacement 語法', () => {
 const base = registry.operators.find(o=>o.name==='31 - Format 04 市話')!;
 const row = {'Clean_連絡電話':'0423456789'};
 assert.throws(()=>applyReplaceRule({...base,parameters:{...base.parameters,unexpected:'true'}},[row],Object.keys(row)),/不支援的 Replace 參數/);
 assert.throws(()=>applyReplaceRule({...base,parameters:{...base.parameters,replace_by:'$9'}},[row],Object.keys(row)),/替換群組超出範圍/);
 assert.throws(()=>applyReplaceRule({...base,parameters:{...base.parameters,replace_by:'\\$'}},[row],Object.keys(row)),/不支援的 Regex 替換/);
});

test('Java replacement 的 $0 轉成整段匹配', () => {
 const base = registry.operators.find(o=>o.name==='31 - Format 04 市話')!;
 const data = {'Clean_連絡電話':'0423456789'};
 const op = {...base, parameters:{...base.parameters,replace_what:'(04)2',replace_by:'<$0>'}};
 const stat = applyReplaceRule(op,[data],Object.keys(data));
 assert.equal(stat.hits,1);
 assert.equal(data['Clean_連絡電話'],'<042>3456789');
});

test('替換群組計數忽略字元類別與跳脫括號', () => {
 const base = registry.operators.find(o=>o.name==='31 - Format 04 市話')!;
 for (const replace_what of ['[(]', '\\(', '(?:x)']) {
  const data = {'Clean_連絡電話':'('};
  const op = {...base, parameters:{...base.parameters,replace_what,replace_by:'$1'}};
  assert.throws(()=>applyReplaceRule(op,[data],Object.keys(data)),/替換群組超出範圍/);
 }
});

test('Java $ 與 dot 保留末尾 NEL 行終止字元語義', () => {
 const op = registry.operators.find(o=>o.name==='27 - 無效抽取聯絡人電話轉空白')!;
 const data = {'Extracted_聯絡人電話':'無電話\u0085'};
 applyReplaceRule(op,[data],Object.keys(data));
 assert.equal(data['Extracted_聯絡人電話'],'\u0085');
});

test('Java 相容替換處理 CRLF、重複捕獲與 empty/null', () => {
 const base = registry.operators.find(o=>o.name==='31 - Format 04 市話')!;
 const row: Row = {'Clean_連絡電話':'04\r\n04 04'};
 const op = {...base, parameters:{...base.parameters,replace_what:'(04)',replace_by:'<$1>'}};
 const stat = applyReplaceRule(op,[row],Object.keys(row));
 assert.equal(stat.hits,1);
 assert.equal(row['Clean_連絡電話'],'<04>\r\n<04> <04>');
 const empty: Row = {'Clean_連絡電話':''};
 assert.equal(applyReplaceRule(op,[empty],Object.keys(empty)).hits,0);
 const missing: Row = {'Clean_連絡電話':null};
 assert.equal(applyReplaceRule(op,[missing],Object.keys(missing)).hits,0);
 assert.equal(missing['Clean_連絡電話'],null);
});

test('已審核流程登錄的算子、參數、分支或 expression 變動會拒絕', async () => {
 const {assertReviewedRegistry} = await import('../src/registry-integrity.ts');
 assert.doesNotThrow(() => assertReviewedRegistry(registry));
 for (const mutate of [
  (copy: typeof registry) => {copy.operators[1].parameters.keep_all='false';},
  (copy: typeof registry) => {copy.operators[1].lists.function_descriptions![0].value='unsupported()';},
  (copy: typeof registry) => {copy.operators[1].outputs[0].to_port='unknown';},
  (copy: typeof registry) => {copy.operators[0].class='unknown_operator';},
 ]) {
  const copy=structuredClone(registry); mutate(copy);
  assert.throws(() => assertReviewedRegistry(copy), /登錄與已審核的來源流程不符/);
 }
});

test('03–05 適用 Clean 與 Extracted，但 06 只清空 Clean', () => {
 const base:Row={'Clean_個案姓名':'未知','Extracted_聯絡人姓名':'未知'};
 const op=registry.operators.find(item=>item.name==='06 - 將無效值轉成空白')!;
 applyReplaceRule(op,[base],Object.keys(base));
 assert.equal(base.Clean_個案姓名,'');
 assert.equal(base.Extracted_聯絡人姓名,'未知');
 for(const name of ['03 - 清除換行與 Tab','04 - Normalize Spaces','05 - Trim Spaces']) {
  const data:Row={'Clean_個案姓名':' \t甲\n ','Extracted_聯絡人姓名':' \t乙\n '};
  const rule=registry.operators.find(item=>item.name===name)!;
  const stats=applyReplaceRule(rule,[data],Object.keys(data));
  assert.equal(stats.hits,2,`${name} 應選到兩種前綴`);
 }
});

test('保留原始其他區碼、長電話擷取及 Java 空白定義的行為', () => {
 const values={...row(),個案姓名:'\u2003測試甲\u2003',連絡電話:'02-12345678',手機:'091234567899',聯絡人:'測試乙-02-12345678'};
 const out=cleanRows(requiredColumns,[values]).rows[0];
 assert.equal(out.連絡電話,'02-12345678');
 assert.equal(out.Clean_連絡電話,'');
 assert.equal(out.手機,'091234567899');
 assert.equal(out.Clean_手機,'0912345678');
 assert.equal(out.Clean_個案姓名,'\u2003測試甲\u2003');
 assert.equal(out.Clean_聯絡人電話,'');
});

test('Unicode 字母數字與可選分機群組依原規則處理', () => {
 const nameRule=registry.operators.find(item=>item.name==='22B -整理無效字元')!;
 for(const value of ['甲','é','７']) {
  const data:Row={'Extracted_聯絡人姓名':value};
  applyReplaceRule(nameRule,[data],Object.keys(data));
  assert.equal(data.Extracted_聯絡人姓名,value);
 }
 const phoneRule=registry.operators.find(item=>item.name==='31 - Format 04 市話')!;
 for(const [input,expected] of [['0423456789','04-23456789'],['0423456789#12','04-23456789#12']]) {
  const data:Row={'Clean_連絡電話':input};
  applyReplaceRule(phoneRule,[data],Object.keys(data));
  assert.equal(data.Clean_連絡電話,expected);
 }
});

test('版本化規則登錄完整追溯到 Replace 算子及替換參數', () => {
 assert.equal(registry.rules.length, 36);
 assert.equal(new Set(registry.rules.map(rule => rule.id)).size, 36);
 for (const rule of registry.rules) {
  const operator = registry.operators.find(item => item.name === rule.sourceOperator);
  assert.ok(operator, rule.id);
  assert.equal(operator.class, 'replace');
  assert.equal(rule.name, operator.name);
  assert.equal(rule.executionOrder, operator.order);
  assert.equal(rule.regexPattern, operator.parameters.replace_what);
  assert.equal(rule.replacement, operator.parameters.replace_by ?? null);
  assert.equal(rule.regexFlags, 'gu');
  assert.equal(rule.ruleVersion, registry.version);
  assert.ok(rule.targetColumns.type);
  assert.ok(rule.targetColumns.value);
 }
});

test('保留聯絡人電話擷取階段清空列索引供品質統計', () => {
 const input = [
  {...row(), 聯絡人:'虛構甲'},
  {...row(), 聯絡人:'虛構乙-0912345678'},
  {...row(), 聯絡人:null},
 ];
 const result = cleanRows(requiredColumns,input);
 assert.deepEqual(result.contactExtractionClearedIndexes,[0]);
 assert.equal(result.rows[0].Extracted_聯絡人電話,'');
 assert.equal(result.rows[1].Clean_聯絡人電話,'0912345678');
});

test('只缺性別時預設仍拒絕，明確留空等同來源有空白性別欄', () => {
 const headers = requiredColumns.filter(h => h !== '性別');
 const data = Object.fromEntries(headers.map(h => [h, h === '個案姓名' ? ' 虛構甲 ' : null]));
 const source = [{...data, 手機: '912345678'}, {...data, 個案姓名:'虛構乙', 手機:null}];
 const snapshot = structuredClone(source);
 assert.deepEqual(validateSchema(headers), ['缺少必要欄位：性別']);
 assert.throws(() => cleanRows(headers, source), /缺少必要欄位/);
 const actual = cleanRows(headers, source, {}, {leaveGenderBlank:true});
 const reference = cleanRows(requiredColumns, source.map(item => ({...item, 性別:null})));
 assert.deepEqual(actual.rows, reference.rows);
 assert.deepEqual(actual.stats, reference.stats);
 assert.deepEqual(actual.columns, reference.columns);
 assert.deepEqual(actual.blankSourceColumns, ['性別']);
 assert.deepEqual(reference.blankSourceColumns, []);
 assert.deepEqual(source, snapshot);
 assert.equal(headers.includes('性別'), false);
});

test('留空選項不能覆蓋既有性別、略過其他缺欄或命名衝突', () => {
 const noGender = requiredColumns.filter(h => h !== '性別');
 for (const headers of [
  requiredColumns, requiredColumns.filter(h => h !== '手機'), noGender.filter(h => h !== '手機'),
  [...noGender,'Clean_手機'], [...noGender,'Extracted_聯絡人電話'], [...noGender,'手機'], [...noGender,''],
 ]) {
  assert.throws(() => cleanRows(headers, [], {}, {leaveGenderBlank:true}), /單獨缺少/);
 }
 assert.throws(() => cleanRows(noGender, [{性別:'女'}], {}, {leaveGenderBlank:true}), /單獨缺少/);
 assert.equal(cleanRows(requiredColumns, [{性別:'女'}]).rows[0].性別,'女');
});
