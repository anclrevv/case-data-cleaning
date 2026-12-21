#!/usr/bin/env python3
"""Extract the reviewed process, never publish local paths or workbook data."""
import collections, hashlib, json, pathlib, sys, xml.etree.ElementTree as ET
root = pathlib.Path(__file__).resolve().parent.parent
source = root.parent / 'v2.rmp'
raw = source.read_bytes()
digest = hashlib.sha256(raw).hexdigest()
if digest != 'a3d7b1478fe5dd8b2c422c17389e6758df0d2c38a3f5e715f170ac51b7fc156c':
    sys.exit('來源 SHA-256 不符；請先重新稽核整個流程。')
tree = ET.fromstring(raw)
p = tree.find('./operator/process')
ops = p.findall('operator')
assert len(ops) == 44
byname = {o.get('name'): o for o in ops}
assert len(byname) == len(ops)
connections = [c.attrib for c in p.findall('connect')]
# Follow actual example-set flow until the explicit split; reject changes or ambiguity.
ordered = []
name = '01 - Read xlsx'
while True:
    if name in ordered or name not in byname: sys.exit('流程循環或未知算子')
    ordered.append(name)
    if name == '38 - Split Output': break
    outgoing = [c for c in connections if c.get('from_op') == name]
    if len(outgoing) != 1 or 'to_op' not in outgoing[0]: sys.exit('流程分支或連線不受支援')
    name = outgoing[0]['to_op']
assert len(ordered) == 41
assert collections.Counter(o.get('class') for o in ops) == {'read_excel':1,'generate_attributes':2,'replace':36,'order_attributes':1,'multiply':2,'write_excel':1,'write_file':1}
expected_tail = {('38 - Split Output','output 1','39 - 轉換成xlsx格式','input'),('38 - Split Output','output 2',None,'result 1'),('39 - 轉換成xlsx格式','file','Multiply','input'),('Multiply','output 1',None,'result 2'),('Multiply','output 2','Write File','file')}
assert {(c.get('from_op'),c.get('from_port'),c.get('to_op'),c.get('to_port')) for c in connections if c.get('from_op') in ordered[-1:] + ['39 - 轉換成xlsx格式','Multiply']} == expected_tail
ordered += ['39 - 轉換成xlsx格式','Multiply','Write File']
assert len(set(ordered)) == len(ops)
redact = {'excel_file','filename','file','output_file'}
result=[]
for i, name in enumerate(ordered,1):
 o=byname[name]
 if o.get('activated') != 'true': sys.exit('未啟用算子不受支援')
 params={x.get('key'):('[已遮蔽本機路徑]' if x.get('key') in redact else x.get('value')) for x in o.findall('parameter')}
 lists={x.get('key'):[{'key':v.get('key'),'value':v.get('value')} for v in x.findall('parameter')] for x in o.findall('list')}
 result.append({'order':i,'name':name,'class':o.get('class'),'activated':True,'compatibility':o.get('compatibility'),'parameters':params,'lists':lists,'inputs':[c for c in connections if c.get('to_op')==name], 'outputs':[c for c in connections if c.get('from_op')==name]})
rules=[]
for op in result:
 if op['class'] != 'replace': continue
 params=op['parameters']
 selection=params['attribute_filter_type']
 targets={'type':selection,'value':params.get({'single':'attribute','subset':'attributes','regular_expression':'regular_expression'}.get(selection,''))}
 if targets['value'] is None: sys.exit('未知或缺少目標欄位選擇')
 rules.append({'id':f"R{len(rules)+1:02d}",'name':op['name'],'sourceOperator':op['name'],'executionOrder':op['order'],'targetColumns':targets,'regexPattern':params['replace_what'],'replacement':params.get('replace_by'),'replacementDefault':'unverified-empty-string' if 'replace_by' not in params else None,'regexFlags':'gu','ruleVersion':'rapidminer-v2.0.0'})
(root/'src/rmp-rules.json').write_text(json.dumps({'sourceSha256':digest,'version':'rapidminer-v2.0.0','operators':result,'rules':rules},ensure_ascii=False,indent=2)+'\n')
lines=['# RMP 算子與連線分析','',f'來源 SHA-256：`{digest}`。RapidMiner 12.1.001；44 個啟用子算子，36 個 Replace。', '', '順序由 connect 主線追蹤；38 之後為兩個輸出分支。下表記錄 XML 中的參數與連線；原始本機路徑已遮蔽。未列參數的 RapidMiner 預設值仍需以相同版本查證。', '']
for x in result:
 lines += [f"## {x['order']:02d} {x['name']}",f"- class：`{x['class']}`；activated：true；compatibility：`{x['compatibility']}`",f"- parameters：`{json.dumps(x['parameters'],ensure_ascii=False)}`",f"- lists：`{json.dumps(x['lists'],ensure_ascii=False)}`",f"- inputs：`{json.dumps(x['inputs'],ensure_ascii=False)}`",f"- outputs：`{json.dumps(x['outputs'],ensure_ascii=False)}`",'']
(root/'docs/RMP_ANALYSIS.md').write_text('\n'.join(lines))
lines=['# Operator 對照','', '由 `scripts/extract-rmp.py` 從固定 SHA-256 的流程產生。表內測試狀態描述各算子的合成測試。完整流程已以兩組虛構樣本實機對照，已知差異與涵蓋範圍見 [相容性報告](PARITY_REPORT.md)；該比對沒有逐算子隔離中間結果。','', '|順序|算子|類別|實作狀態|測試狀態|','|---:|---|---|---|---|']
for x in result:
 if x['class']=='replace':
  status='實驗性 TS Regex 規則核心；RapidMiner parity 未驗證'
  test='合成見證值逐規則測試（1 組）；尚未獨立對照 RapidMiner 中間結果'
 elif x['name']=='01 - Read xlsx':
  status='前端 XLSX 匯入路徑；不等同 RapidMiner 匯入語意'
  test='虛構 XLSX 解析／往返測試；尚未獨立對照 RapidMiner 中間結果'
 elif x['name']=='02 - 建立清洗欄位副本':
  status='TS 核心支援來源欄位副本'
  test='核心整合測試覆蓋副本；尚未獨立對照 RapidMiner 中間結果'
 elif x['name']=='28 - 建立聯絡人清洗欄位':
  status='TS 核心支援聯絡人欄位副本'
  test='核心整合測試覆蓋聯絡人副本；尚未獨立對照 RapidMiner 中間結果'
 elif x['class']=='order_attributes':
  status='TS 核心依登錄順序排列並附加未匹配欄位'
  test='核心整合測試檢查額外欄位位置；尚未獨立對照 RapidMiner 中間結果'
 elif x['class'] in ('read_excel','write_excel'):
  status='前端 XLSX I/O 路徑；不等同 RapidMiner 算子'
  test='虛構 XLSX 匯入／匯出往返測試；尚未獨立對照 RapidMiner 中間結果'
 elif x['name']=='38 - Split Output':
  status='網站以 Worker 保留清洗結果，供預覽與 XLSX 匯出共用；非 RapidMiner 實例'
  test='e2e/app.spec.ts 完整流程測試同時預覽及下載；尚未獨立對照 RapidMiner 中間結果'
 elif x['name']=='Multiply':
  status='網站將匯出 XLSX buffer 傳至 UI 供下載；不提供 RapidMiner result port'
  test='e2e/app.spec.ts 完整流程測試下載並重新讀取；尚未獨立對照 RapidMiner 中間結果'
 elif x['class']=='write_file':
  status='網站以使用者觸發的瀏覽器下載代替寫入 RMP 本機路徑'
  test='e2e/app.spec.ts 完整流程測試下載檔名及內容；尚未獨立對照 RapidMiner 中間結果'
 else:
  status='未實作此 RapidMiner 算子'
  test='未覆蓋'
 lines.append(f"|{x['order']}|{x['name']}|{x['class']}|{status}|{test}|")
(root/'docs/OPERATOR_MAPPING.md').write_text('\n'.join(lines)+'\n')
print(f'已根據連線萃取 {len(result)} 個算子、36 個 Replace；SHA-256 {digest}')
