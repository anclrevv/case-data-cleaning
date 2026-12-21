import test from 'node:test';
import assert from 'node:assert/strict';
import {notes} from '../src/operator-guide.ts';
import {operators,targets} from '../src/templates.ts';
import {applyReplaceRule} from '../src/engine.ts';

test('網站手冊覆蓋所有流程步驟與驗證方法',()=>{
 assert.equal(operators.length,44);
 assert.deepEqual(Object.keys(notes),operators.map(op=>String(op.order)));
 for(const op of operators)assert.ok(notes[op.order]?.[0]&&notes[op.order]?.[1],op.name);
});
for(const op of operators.filter(op=>op.class==='replace')){
 test('手冊單步範例 · '+op.name,()=>{
  const [,,input,output]=notes[op.order]!;
  assert.equal(typeof input,'string');
  const fields=targets(op);
  assert.ok(fields.length);
  const row=Object.fromEntries([...fields,'原始欄'].map(f=>[f,input!]));
  const stat=applyReplaceRule(op,[row],Object.keys(row));
  assert.equal(stat.hits,fields.length);
  for(const f of fields)assert.equal(row[f],output,f);
  assert.equal(row.原始欄,input);
 });
}
