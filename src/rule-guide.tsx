import {useState} from 'react';
import registry from './rmp-rules.json' with {type:'json'};
import {operators,targets} from './templates.ts';
import {notes} from './operator-guide.ts';

const groups=['全部','基礎處理','地址','本人電話','聯絡人','電話與姓名格式','輸出'];
const entries=operators.map(op=>{
 const {order:n,parameters:p}=op;
 const category=groups[n<=6?1:n<=16?2:n<=21?3:n<=30?4:n<=39?5:6];
 const fields=targets(op);
 const rule=registry.rules.find(r=>r.executionOrder===n);
 const scope=fields.length?fields.join('、'):op.lists.function_descriptions?.map(f=>f.key).join('、')??({
  read_excel:'第一張工作表 · 11 個標準來源欄',order_attributes:'25 個標準輸出欄及額外欄',multiply:n===41?'已排序的資料表':'XLSX 檔案物件',write_excel:'全部輸出欄位',write_file:'完整清洗檔'
 } as Record<string,string>)[op.class];
 const search=[op.name,op.class,category,scope,rule?.id,p.replace_what,p.replace_by,p.regular_expression,...(op.lists.function_descriptions??[]).map(f=>f.value)].join(' ').toLowerCase();
 return {op,fields,scope,rule,category,search};
});
function shown(value:string){
 return value===''?'空字串（清空）':JSON.stringify(value).replaceAll(' ','␠').replaceAll('　','〈全形空格〉').replaceAll('\u00a0','〈NBSP〉');
}
function Detail({entry}:{entry:typeof entries[number]}){
 const {op,rule,fields}=entry;
 const p=op.parameters;
 const [meaning,check,input,output]=notes[op.order]!;
 return <details className="operator">
 <summary>{rule?'正規表示式':'算子語法'}與驗證</summary>
 <p><strong>{rule?.id} {op.class}</strong> · 相容版本 {op.compatibility}</p>
 <p>{meaning}</p>
 {rule&&<>
  <b>選欄方式 · {p.attribute_filter_type}（{fields.length} 欄）</b>
  <code>{rule.targetColumns.value}</code>
  <b>比對內容 · replace_what</b><code>{p.replace_what}</code>
  <b>替代值 · replace_by</b><code>{p.replace_by===undefined?'未指定 → 網站以空字串取代':shown(p.replace_by)}</code>
  <p>網站旗標 {rule.regexFlags} · 單步範例</p><code>{shown(input!)} → {shown(output!)}</code>
 </>}
 {op.lists.function_descriptions?.map(f=><code key={f.key}>{f.key} = {f.value}</code>)}
 {op.lists.data_set_meta_data_information&&<p>來源欄位宣告中，integer 表示整數，polynominal 表示類別文字。網站保留原值型態，公式只讀已儲存的快取值，不執行公式。</p>}
 {op.lists.data_set_meta_data_information?.map(f=><code key={f.key}>{f.key} · {f.value}</code>)}
 {op.class==='order_attributes'&&<p>預設輸出順序</p>}
 {p.attribute_ordering?.split('|').map((col,i)=><div key={col}>{i+1}　{col}</div>)}
 <div className="check-note"><strong>修改後驗證</strong><div>{check}</div></div>
 <details><summary>原始參數與連線</summary>
 {Object.entries(p).length===0&&<p>沒有額外參數，行為由輸出連線決定。</p>}
 {Object.entries(p).map(([key,val])=><code key={key}>{key} = {val===' '?'␠':val===''?'""':val}</code>)}
 <b>上游</b>{op.inputs.length===0?' · 流程起點':op.inputs.map(x=><p key={x.to_port}>{x.from_op}（{x.from_port}）→ {x.to_port}</p>)}
 <b>下游</b>{op.outputs.length===0?' · 流程終點':op.outputs.map(x=><p key={x.from_port}>{x.from_port} → {x.to_op??'流程結果'}（{x.to_port}）</p>)}
 </details></details>
}
const syntax=[
 ['single、subset、regular_expression','依序表示單欄、以 | 分隔的欄位清單、用欄名模式選欄。先選欄，才在欄值上執行 replace_what。'],
 ['^(Clean_|Extracted_).*','03 至 05 選兩種前綴，06 只選 Clean_。此時尚未建立 Clean_聯絡人姓名及電話。'],
 ['^　$　|','開頭、結尾、或。^ 和 $ 可限制整格；Java 的 $ 也能在最後一個行尾符號前匹配。'],
 ['.　\\.　[abc]　[^abc]','點匹配一個非行尾字元，跳脫後表示句點。方括號選一個字元，內部開頭的 ^ 表示排除。'],
 ['\\d　\\s　\\r　\\n　\\t','半形數字、Java 預設空白、回車、換行、Tab。此處空白含一般空格、Tab、換行、垂直 Tab、換頁及回車。04 另外處理全形空格與 NBSP。'],
 ['\\p{L}　\\p{N}','Unicode 字母與數字類別，包括漢字與全形數字。它們和電話規則使用的半形數字範圍不同。'],
 ['*　+　?　{8}　.*?　+?','零次以上、一次以上、零或一次、恰好八次。量詞後加 ? 會優先取最短的可行片段。'],
 ['(…)　(?:…)　(?!…)','依左括號次序編號的擷取組、不編號的分組、負向前瞻。負向前瞻要求接下來的內容不符合括號內模式，本身不消耗字元。'],
 ['$1　$2　0$1　04-$1$2','替代值可接回擷取組。0$1 是前置零加第一組。04-$1$2 接回主號與選填分機，未匹配的選填組以空字串處理。'],
 ['gu　␠　""','網站使用全域取代與 Unicode 模式，針對 Java 空白、點號和行尾另做轉譯。範例中的 ␠ 表示一個半形空格。未指定替代值時網站刪除命中片段。缺失值不執行文字取代。'],
 ['[來源欄名]　keep_all','建立副本時方括號引用欄位，並保留原欄。不可把欄位引用當成正規表示式的字元集合。']
];
function MaintenanceGuide(){
 return <details className="guide-block"><summary>維護與驗證指南</summary>
 <h3>先判斷要改哪一層</h3>
 <p><b>單次檔案</b>　欄位換順序不必改規則。名稱不同時，選檔後在「欄位對應與已發布範本」手動對應，檢查「連絡電話」與「聯絡人」的用字。只有性別缺少時可確認留空，不推測值。</p>
 <p><b>固定來源</b>　由管理員進入「系統維護」，新增或選擇範本。只填通用欄名與設定名稱，避免輸入個案內容。一般使用者可選用已啟用的發布版。</p>
 <p><b>核心規則</b>　新增欄位、改 Regex、替代值、運算式或算子順序需工程改版。範本僅能縮小取代範圍，不能改寫原始語法。</p>
 <h3>管理員操作順序</h3>
 <p><b>1　欄位與別名</b>　核對標準欄名、別名和允許留空欄。別名用半形逗號分隔，每欄至多 10 個。缺少選填欄時仍須逐次確認留空，個案姓名不可設為選填。避免同一別名指向兩欄，來源不可帶 Clean_ 或 Extracted_ 前綴。</p>
 <p><b>2　算子對照</b>　先查看上下游，再取消不應套用的欄位。全部取消會停用該條取代。後段規則仍然執行，例如略過手機補零後，九碼手機可能被下一步清空。</p>
 <p><b>3　輸出欄序</b>　按上移、下移調整標準欄，額外欄固定在末尾。核對「發布後啟用」，按「儲存草稿」。</p>
 <p><b>4　測試與發布</b>　執行「試跑合成資料」，與現行版或原始流程逐格核對。再用「選擇比對檔」測試有 11 個標準欄的虛構 XLSX。限一萬列、二十萬格，只列前 20 項差異。這一步只比清洗規則，別名需另外用來源格式測試。</p>
 <p><b>5　發布與複驗</b>　沒有非預期差異才按「發布此版本」。重新選檔、讀取並套用已發布範本，跑完清洗和下載。再不套用範本測一次，確認原始流程不變。</p>
 <p><b>6　異常與還原</b>　未發布時先修正草稿並重測。已發布時到「異動紀錄」把前一個已知正常版本還原為草稿，再試跑、發布與複驗。沒有舊版可用時可取消「發布後啟用」，仍須儲存、試跑並發布。</p>
 <h3>驗收清單</h3>
 <p>以下勾選只供本次自查，離開本頁即清除，不影響發布權限。</p>
 {[
 '輸入：交換欄序、額外欄、缺欄、重複標題與別名衝突均符合預期。公式已重新計算並儲存。',
 '資料列：只去除尾端完全空白列，中間空列、重複列、0、false 和額外欄有值的列都保留。核對原始筆數減尾端空白列等於輸出筆數。',
 '規則：逐項測試命中、不命中與邊界值。比對原欄、擷取欄與清洗欄，特別留意過長號碼、其他區碼、分機及全形字元。',
 '品質：同一算子在同一格匹配多次只算一次命中，結果不同才算變更。多條規則可能處理同一格，不可把命中數相加當作變更列數。',
 '輸出：重新開啟 XLSX，核對單一工作表、25 個標準欄加額外欄、列序、前導零、日期型態和空值。篩選預覽不應減少下載筆數。',
 '紀錄：記下範本、版本、改動目的、虛構測例、差異與可還原版本。若有任何無法解釋的差異，先停止發布。'
 ].map(x=><label key={x}><input type="checkbox"/>{x}</label>)}
 <details><summary>工程改版與 RapidMiner 比對</summary>
 <p>保留舊 RMP、雜湊與可回復版本。審查新版 XML 的 connect、型態、預設參數、選欄、分支與運算式。未知語法應停止轉換。不要手改產生的 JSON 或直接略過指紋檢查。</p>
 <p>審核後更新 scripts/extract-rmp.py 的來源雜湊、規則版本與結構檢查。以 npm run extract:rmp 重新產生規則，逐項審查差異，再同步 registry-integrity.ts、算子說明、邊界測例與文件。舊範本按執行序號排除欄位，順序變更時必須先重對或遷移範本。</p>
 <p>執行 lint、typecheck、test、test:integration、build、test:e2e 與部署 dry-run。用同一份虛構 XLSX 跑原流程與網站，逐格比較值、型態、欄列順序與工作表，再記錄規則版本和例外。範本試跑不能取代 RapidMiner 比對。</p>
 <p>已知差異包含工作表名與部分數值出生日期型態。網站依契約使用 RapidMiner Data 並保留來源型態。既有樣本未證明所有輸入完全一致。</p>
 </details></details>
}

export function Rules(){
 const [query,setQuery]=useState('');
 const [group,setGroup]=useState('全部');
 const list=entries.filter(e=>(group==='全部'||e.category===group)&&e.search.includes(query.trim().toLowerCase()));
 return <div className="guide"><section className="panel">
 <h2>清洗流程與維護手冊 <small>Legacy Compatibility Mode</small></h2>
 <p>{registry.version} · v2.rmp · {operators.length} 個算子 · {registry.rules.length} 條取代規則</p>
 <p>這裡列出原始流程。套用範本時，實際選欄與輸出順序可能不同。展開各算子可查看單步範例、語法和修改後的檢查方法。</p>
 <MaintenanceGuide/>
 <details className="guide-block"><summary>語法速查與來源版本</summary>
 {syntax.map(([symbol,text])=><div className="definition" key={symbol}><code>{symbol}</code><span>{text}</span></div>)}
 <p>依 v2.rmp 的 connect 連線排序。左側序號為執行順序，算子名稱中的編號沿用原流程。R 開頭是取代規則 ID。</p>
 <small>來源 SHA-256 · {registry.sourceSha256}</small></details>
   <h3>清洗範例</h3><table><thead><tr><th>欄位</th><th>原始</th><th>清洗後</th></tr></thead><tbody>
  <tr><td>居住地址</td><td>台中市１２３號</td><td>台中市123號</td></tr><tr><td>連絡電話</td><td>423456789轉12</td><td>04-23456789#12</td></tr>
  <tr><td>手機</td><td>912-345-678</td><td>0912345678</td></tr><tr><td>聯絡人電話</td><td>測試乙-0912-345-678</td><td>0912345678</td></tr></tbody></table>

 </section>
 <section className="panel">
 <h2 aria-live="polite">算子對照 · {list.length} 項</h2>
 <div className="filters"><input type="search" aria-label="搜尋規則" placeholder="搜尋算子、欄位、規則 ID 或語法" value={query} onChange={e=>setQuery(e.target.value)}/><select aria-label="規則分類" value={group} onChange={e=>setGroup(e.target.value)}>{groups.map(g=><option key={g}>{g}</option>)}</select>
 <button onClick={()=>{setQuery('');setGroup('全部')}}>重設搜尋</button></div>
 {!list.length&&<p role="status">找不到符合的算子，請改用欄名或重設搜尋。</p>}
 <table className="rules"><thead><tr><th>來源算子</th><th>欄位範圍</th></tr></thead>
 <tbody>{list.map(entry=><tr key={entry.op.name}><td><small>{entry.op.order} · {entry.category} {entry.rule?.id}</small>{entry.op.name}</td>
 <td>{entry.scope}<Detail entry={entry}/></td></tr>)}</tbody></table>
 </section></div>
}
