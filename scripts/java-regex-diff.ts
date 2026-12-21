import { spawnSync } from 'node:child_process';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import registry from '../src/rmp-rules.json' with { type: 'json' };
import { applyReplaceRule, type Row } from '../src/engine.ts';

const java = process.env.JAVA_HOME ? join(process.env.JAVA_HOME, 'bin/java') : 'java';
const javac = process.env.JAVA_HOME ? join(process.env.JAVA_HOME, 'bin/javac') : 'javac';
const root = fileURLToPath(new URL('../', import.meta.url));
const sourceFile = join(root, 'scripts/JavaRegexDiff.java');
const temp = mkdtempSync(join(tmpdir(), 'java-regex-diff-'));
const compile = spawnSync(javac, ['-encoding', 'UTF-8', '-d', temp, sourceFile], { encoding: 'utf8' });
if (compile.status !== 0) throw new Error(compile.stderr || 'javac failed');

const probes = [
  '', '甲', '未知', '測試乙-0912345678', '04-2345 6789#12', '１２３　abc',
  ' 甲\t乙\n', ' 甲\t乙\r', ' 甲\t乙\r\n', ' 甲\t乙\u0085',
  ' 甲\t乙\u2028', ' 甲\t乙\u2029', 'A\r\nB', '09123456780912345678',
  // Java Pattern default \s is ASCII only; these characters catch accidental
  // adoption of ECMAScript Unicode whitespace in the compatibility layer.
  '\u00a0甲\u2003乙\u3000丙', '\u0085\u2028\u2029',
  '\r\n', '甲\r\n乙\r\n', ' 甲\r\n', '甲\n\r\n',
  '0912345678 / 0912345678 / 0912345678',
];
const encode = (s: string) => Buffer.from(s, 'utf8').toString('base64');
const rules = registry.operators.filter(op => op.class === 'replace');
const witnesses = new Map<string, string>([
  ['03 - 清除換行與 Tab','甲\n乙'], ['04 - Normalize Spaces','甲　　乙'], ['05 - Trim Spaces',' 甲 '], ['06 - 將無效值轉成空白','未知'],
]);
// Explicit per-rule witnesses mirror the established synthetic rule tests.
const witnessRows: Array<[string, string]> = [
  ...Array.from({length:10},(_,i)=>[`全形數字${i===8?'':' '}${'０１２３４５６７８９'[i]} to ${i}`,`地址${'０１２３４５６７８９'[i]}`] as [string,string]),
  ['17 - 抽聯絡電話','04-2345-6789#12'], ['18 - 抽手機號碼',' 0912345678 ext'], ['19 - 移除手機號碼的『-』','0912-345 678'], ['20 - 手機號碼缺0補0','912345678'], ['21 - 無效電話號碼處理','abc'],
  ['22 - 抽聯絡人姓名','測試乙-0912345678'], ['22A - 去除多餘括號','測(備)乙'], ['22B -整理無效字元','!'], ['23 - Trim 聯絡人姓名',' 測試乙 '], ['24 - 無效聯絡人姓名處理','未知'],
  ['25 - 聯絡人電話號碼規則','測試乙-0912345678'], ['26 - 其他區碼時改抓第一支 09','市話04-2345-6789 手機0912345678'], ['27 - 無效抽取聯絡人電話轉空白','無電話'], ['29 - 分機符號統一為 #','04-2345-6789轉12'],
  ['30 - 電話移除連字號與空白','04-2345 6789'], ['31 - Format 04 市話','0423456789'], ['32 - 市話號碼缺0補0','423456789'], ['33 - 8 碼台中市話補 04','23456789'], ['34 - 手機號碼缺0補0','912345678'],
  ['35 - 無效聯絡電話處理','123'], ['36 - 聯絡人姓名去空白',' 測試乙 '], ['37 - 無效姓名轉空白','未知'],
];
for (const [name, input] of witnessRows) witnesses.set(name, input);
const jobs: Array<{ op: typeof rules[number]; input: string; column: string; witness: boolean }> = [];
for (const op of rules) {
  const p = op.parameters;
  const col = p.attribute || p.attributes?.split('|').filter(Boolean)[0] || 'Clean_個案姓名';
  jobs.push({ op, input: witnesses.get(op.name) ?? '', column: col, witness: true });
  for (const input of probes) jobs.push({ op, input, column: col, witness: false });
}
const stdin = jobs.map(({ op, input }) => [op.parameters.replace_what!, op.parameters.replace_by ?? '', input].map(encode).join('\t')).join('\n') + '\n';
const run = spawnSync(java, ['-cp', temp, 'JavaRegexDiff'], { input: stdin, encoding: 'utf8', maxBuffer: 10 * 1024 * 1024 });
rmSync(temp, { recursive: true, force: true });
if (run.status !== 0) throw new Error(run.stderr || 'java differential runner failed');
const javaRows = run.stdout.trimEnd().split('\n');
if (javaRows.length !== jobs.length) throw new Error(`Java returned ${javaRows.length} outputs for ${jobs.length} cases`);
const mismatches: string[] = [];
for (let i = 0; i < jobs.length; i++) {
  const { op, input, column, witness } = jobs[i];
  const row: Row = { [column]: input };
  let js: string;
  let tsHits: number;
  try { tsHits = applyReplaceRule(op, [row], [column]).hits; js = String(row[column] ?? ''); }
  catch (error) { mismatches.push(`${op.name} / ${JSON.stringify(input)}: TS rejected (${(error as Error).message})`); continue; }
  const [hit, encoded] = javaRows[i].split('\t');
  const output = Buffer.from(encoded, 'base64').toString('utf8');
  if (witness && hit !== '1') mismatches.push(`${op.name}: Java did not match the synthetic witness ${JSON.stringify(input)}`);
  if (js !== output || (tsHits > 0) !== (hit === '1')) mismatches.push(`${op.name} / ${JSON.stringify(input)}: Java=${JSON.stringify(output)} (hit=${hit}) TS=${JSON.stringify(js)} (hit=${tsHits})`);
}
if (mismatches.length) {
  console.error(`Differential mismatches: ${mismatches.length}/${jobs.length}`);
  console.error(mismatches.join('\n'));
  process.exitCode = 1;
} else console.log(`Java Pattern/Matcher vs TS: ${jobs.length} synthetic cases passed across ${rules.length} Replace rules.`);
