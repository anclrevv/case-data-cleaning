import test from 'node:test';
import assert from 'node:assert/strict';
import {cleanedFilename} from '../src/download.ts';
test('檔名保留原始中文與多個句點，使用台北跨日時間戳及單一副檔名',()=>{
 assert.equal(cleanedFilename('名冊.修訂版.XLSX',new Date('2026-12-31T16:02:03Z')),'已清洗_名冊.修訂版_20270101_000203.xlsx');
});
