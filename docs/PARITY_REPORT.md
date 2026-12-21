# RapidMiner 輸出比對

2026-12-10 使用本機 Altair AI Studio 2026.1.1（核心 JAR 12.1.1）執行來源版本 12.1.001 的流程。批次執行成功。虛構輸入包含兩筆資料、十一個必要欄與一個額外欄。網站端以 Chrome 完成本機登入、選檔、清洗及下載，再讀回兩端輸出的 XLSX。新增本機互動入口後，已再次比對其保存的虛構輸出，差異仍為表名及 K2、L2 型態。

| 檢查 | AI Studio 與網站結果 |
|---|---|
| 表數、範圍、標題及列序 | 都是一張表、A1:Z3，26 個標題與兩筆資料順序一致 |
| 工作表名稱 | AI Studio 寫入 `38 - Split Output`。網站依指定規格寫入 `RapidMiner Data` |
| 數值出生日期 | K2 原始出生日期與 L2 清洗副本在 AI Studio 為文字，在網站保留來源數值。兩者顯示數字相同，Excel 儲存格型態不同 |
| 其餘儲存格 | 含標題共 76 格的值與型態一致。先前四個清洗欄的空字串已修正為空白格 |
| 日期系統與數字格式 | 本樣本一致 |

**嚴格比對未通過。** 2026-12-10 使用者確認採用原需求的輸出契約，保留原始資料型態及指定的 `RapidMiner Data` 表名。對應的實機差異已知並記錄，不能標記為嚴格一致。兩筆資料無法涵蓋所有日期、空值、格式、Java Unicode 版本及 Excel 匯入推斷行為。

## 重現方式

從專案根目錄執行，Python 需有 openpyxl。準備工具核對原始 RMP 和固定虛構輸入的 SHA-256，只在新目錄產生流程副本，將一個輸入與兩個輸出路徑改至該目錄。保留來源的算子與連線。

```sh
python3 scripts/prepare-golden.py /tmp/cdc-golden-run
(cd /tmp/cdc-golden-run && "$AI_STUDIO_BATCH" -f synthetic.rmp)
npm run build
npm run test:auth-rpc-e2e
python3 scripts/compare-golden.py /tmp/cdc-golden-run/rapidminer.xlsx test-results/*/synthetic-browser.xlsx
```

請在其他 Playwright suite 清理 test-results 前執行比較。腳本按頁次逐格檢查，只列差異座標、項目及數量。完全相同回傳 0，有差異回傳 1。整合測試另以保存的虛構參照輸出檢查已知差異，任何其他儲存格偏離都會失敗。

- 原始 RMP SHA-256 `a3d7b1478fe5dd8b2c422c17389e6758df0d2c38a3f5e715f170ac51b7fc156c`
- 虛構輸入 `fixtures/synthetic-input.xlsx` SHA-256 `2b072801cdbf9ba06bfa2ceaa9cfafcf97c6c75acec886f930761062c6a186a0`
- 本次 AI Studio 輸出 `fixtures/synthetic-rapidminer.xlsx` SHA-256 `da1e13457f4a8de2888e251a86dff17d818c0f5520e2136a3569e02eea0cf407`

## Java Regex 差異檢查（2026-12-09）

先前初始環境無 Java Runtime；依官方 Adoptium API 下載 Temurin JDK 17.0.21 至 `/tmp`（未安裝系統層），以 `JAVA_HOME=/tmp/temurin17 node scripts/java-regex-diff.ts` 執行對照。`scripts/JavaRegexDiff.java` 透過 Java `Pattern`/`Matcher` 執行，TS driver 將全部 36 條規則各自套用既有的具體 synthetic witness 及 21 個邊界字串，共 792 案例，逐案比較輸出及是否命中。資料包含空字串、中文/ASCII、電話樣式、Tab/空格、LF/CR/CRLF、NEL、LS、PS、全形字元及重複電話樣式；不是實際個案資料。此 harness 可在有 JDK 與 Node 24 的環境重現，不連 RapidMiner。

首輪比較找出三條以 `.*$` 作無效值清空的規則在合成末尾換行上有差異：Java `$` 在非 multiline 模式仍可匹配最後一個 line terminator 之前，且 Java 預設 `.` 排除 NEL（U+0085），ECMAScript 行為不同。`src/engine.ts` 現將未跳脫、類別外的 Java `$` 與 `.` 轉成相應 ECMAScript lookahead/字元類別；`$0` 另轉成整段匹配 `$&`，`$0` 後緊接數字則 fail closed。補充 Java `$0`、NEL 與 CRLF 行尾回歸測試後，792/792 案例的輸出及命中結果一致。`node --test tests/engine.test.ts` 亦通過。這是 Java 17 Pattern/Matcher 對照，不是 RapidMiner Golden Master；完整流程的兩列樣本結果見上表。

## Excel 日期系統與顯示格式（2026-12-09）

合成 XLSX 往返測試覆蓋 1900 與 1904 日期系統、日期格式 `yyyy-mm-dd` 及數值識別碼格式 `000000`。匯入直接讀取 XLSX 儲存格數值，避免 `sheet_to_json` 將日期格式的數值轉成 JS `Date`；匯出保留工作簿 1904 旗標，並對原數值欄與數值型 `Clean_` 副本套回明確格式。測試以 SheetJS 顯示格式化結果驗證日期字串與前導零。上述往返測試證明本地路徑保留合成值與顯示格式。後續已執行日期儲存格的 RapidMiner 實機比對，結果及差異見下方日期樣本章節；其他格式仍待核對。

## 延伸虛構樣本（2026-12-10）

在兩列基礎上增加六列虛構資料，涵蓋空白代碼、全形電話、分機、過長電話、空格、括號聯絡人及其他區碼。以 AI Studio 實際執行流程，並透過同一 TypeScript 匯入、清洗和匯出程式比較。兩端範圍均為 A1:Z9，欄列順序及其餘儲存格的值、型態與數字格式一致，差異仍為工作表名稱和 K2、L2 兩格數值出生日期。這次比對直接呼叫網站使用的處理模組，原先兩列樣本另有瀏覽器下載驗證。

延伸輸入與 AI Studio 輸出保存在 `fixtures/synthetic-edge-input.xlsx` 及 `fixtures/synthetic-edge-rapidminer.xlsx`，均為虛構資料。擴充樣本提高邊界覆蓋，仍不足以證明全部輸入相容。

重跑延伸樣本時，先選擇固定雜湊的 `edge` fixture。以下命令建立全新目錄，並將實機輸出與保存的虛構基準比較。

```sh
python3 scripts/prepare-golden.py /tmp/cdc-golden-edge --fixture edge
(cd /tmp/cdc-golden-edge && "$AI_STUDIO_BATCH" -f synthetic.rmp)
python3 scripts/compare-golden.py fixtures/synthetic-edge-rapidminer.xlsx /tmp/cdc-golden-edge/rapidminer.xlsx
npm run test:integration
```

延伸輸入 SHA-256 為 `c83f6f19d51e46e091fdc026560db88a2db6cc74332b440b4fcd0933c15fcdf7`，實機輸出 SHA-256 為 `9b14d7405571cee4b7ead4e226ca66f4eb7b70c8a4d422c21b78366f32f5c432`。檔案的封裝時間等 metadata 可能使重新產生的 XLSX 二進位雜湊不同，逐格比較用來驗證內容。

## 虛構日期儲存格（2026-12-10）

以 Excel 1900 日期系統的虛構日期儲存格 2000-01-02 與文字日期進行實機比較。AI Studio 將日期儲存格的序號 36527 寫為 General 文字，網站在原欄及清洗副本保留數值與 `yyyy-mm-dd` 格式。文字日期在兩端維持相同文字。兩端其餘儲存格一致，另有既知工作表名稱差異。這個差異影響 K2 與 L2 的值、型態及格式，屬實際觀察，尚無法推廣到所有日期格式及 1904 系統。

固定虛構輸入與實機輸出分別為 `fixtures/synthetic-date-input.xlsx` 與 `fixtures/synthetic-date-rapidminer.xlsx`。可用 `python3 scripts/prepare-golden.py /tmp/cdc-golden-date --fixture date` 準備重現流程，再依上述批次指令執行。使用者已確認保留原始型態，這項實機差異繼續列為嚴格一致性限制。

## 1904 日期系統（2026-12-10）

以同一虛構日期 2000-01-02 的 1904 日期系統活頁簿實機比對。AI Studio 將日期序號 `35065` 輸出為 General 文字，輸出活頁簿使用 1900 日期系統。網站保留來源的 1904 日期系統、數值與日期格式。差異包括日期系統、工作表名稱，以及原始和清洗出生日期欄的值、型態與格式。其餘樣本儲存格一致。

合成輸入與實機輸出存於 `fixtures/synthetic-date1904-input.xlsx`、`fixtures/synthetic-date1904-rapidminer.xlsx`。以 `python3 scripts/prepare-golden.py /tmp/cdc-golden-date1904 --fixture date1904` 準備重現流程。

## 數值電話（2026-12-10）

虛構 XLSX 將市話及手機存成數值並套用十位前導零顯示格式。AI Studio 將原始值輸出為文字，再依數值本身執行電話規則。網站原先保留數值副本而跳過規則，現已修正為原欄保留數值及格式，電話清洗副本轉為文字並執行規則。本樣本的兩個清洗電話與實機一致，兩個原始電話的儲存格型態及格式不同。不可由此推斷 Excel 已遺失的前導零，網站會提示數值型識別資料的限制。

合成輸入與實機輸出存於 `fixtures/synthetic-phone-input.xlsx` 和 `fixtures/synthetic-phone-rapidminer.xlsx`，可使用 `python3 scripts/prepare-golden.py /tmp/cdc-golden-phone --fixture phone` 準備重現。

## 數值型聯絡人與其他欄位（2026-12-10）

虛構樣本將姓名、性別、區里、識別碼、地址及聯絡人設成數值。實機流程將這些儲存格輸出為文字。網站保留原欄數值，姓名、區里與地址副本也保留數值，因此仍有型態差異。數值型聯絡人的擷取副本現轉成文字以執行姓名與電話規則，實測九位數電話的補零結果與實機相同。部分極大數值、科學記號與小數的實機比對見後節，其他數值仍待核對。

虛構輸入及實機結果分別為 `fixtures/synthetic-numeric-input.xlsx`、`fixtures/synthetic-numeric-rapidminer.xlsx`，使用 `python3 scripts/prepare-golden.py /tmp/cdc-golden-numeric --fixture numeric` 準備重現。

## 數值轉換邊界（2026-12-10）

以虛構小數、負數、零、10 的 18 次方及 0.000000012 作電話與聯絡人欄位比對。小數樣本原先因 JavaScript 科學記號而使三個聯絡人擷取結果不同。現將數值文字中的指數展開為十進位後再執行規則，這些樣本的清洗與擷取欄位均與 AI Studio 實機結果一致。原始數值欄仍保留其型態及格式，實機輸出為文字，兩端表名也不同。其他浮點數與顯示格式仍未完整覆蓋。

重現樣本為 `fixtures/synthetic-numeric-boundary-input.xlsx` 與 `fixtures/synthetic-numeric-boundary-rapidminer.xlsx`，以 `python3 scripts/prepare-golden.py /tmp/cdc-golden-boundary --fixture numeric-boundary` 準備實機執行。

延伸樣本再加入 10²¹、10²²、10⁻¹⁵、10⁻⁷ 與一個 21 位數量級數值。電話與聯絡人衍生欄位均與 AI Studio 輸出一致，原始數值儲存格型態及表名仍有差異。固定輸入及實機輸出為 `fixtures/synthetic-exponent-input.xlsx` 和 `fixtures/synthetic-exponent-rapidminer.xlsx`，重現時使用 `--fixture exponent`。

## 布林型電話與聯絡人（2026-12-10）

以虛構布林值測試電話與聯絡人，AI Studio 將來源值視為文字並執行規則。網站現保留原始布林值，將電話與聯絡人擷取副本轉為文字後執行原規則。樣本的衍生欄位與實機相同，原始欄位型態及表名仍有已接受差異。虛構輸入和實機輸出分別為 `fixtures/synthetic-boolean-input.xlsx`、`fixtures/synthetic-boolean-rapidminer.xlsx`，可用 `--fixture boolean` 準備實機重現。

延伸虛構樣本包含 TRUE 和 FALSE，兩列的電話及聯絡人衍生欄位均與實機一致。兩端原始布林欄位型態與工作表名稱仍有已接受差異。實機輸入與輸出分別為 `fixtures/synthetic-boolean-both-input.xlsx`、`fixtures/synthetic-boolean-both-rapidminer.xlsx`，以 `--fixture boolean-both` 準備重現。

## 公式快取樣本（2026-12-11）

以兩列虛構輸入中的一個手機儲存格設定文字公式，並將快取值設定為相同手機號碼，再實際執行 AI Studio 核心 12.1.1。以網站同一匯入、清洗、匯出模組比較，兩端範圍同為 A1:Z3；除既有工作表名稱及 K2、L2 出生日期型態差異外，其餘儲存格的值、型態及數字格式一致。網站顯示快取可能過期的警示。這只驗證一個公式及其快取值，不能推論公式過期、缺少快取或其他公式的 RapidMiner 行為；網站不計算公式。

固定虛構檔案為 `fixtures/synthetic-formula-input.xlsx`（SHA-256 `51e877f6952fa27f8821830074f8ffe4761a9f7270a2054f63e70a1fa06aef33`）及 `fixtures/synthetic-formula-rapidminer.xlsx`（SHA-256 `95112fad46bbdffe2a0d5d5c9de6c794af6de6c894049ba76c925e1e9bc82091`）。可透過 `python3 scripts/prepare-golden.py /tmp/cdc-golden-formula --fixture formula` 建立新目錄，再按前述 AI Studio 指令執行；整合測試會比對固定參照檔。

### 故意過期的公式快取

使用另一組虛構輸入，令手機公式的文字結果與檔案保存的快取電話不同。AI Studio 12.1.1 與網站在此樣本的原始手機及清洗手機欄均採用快取電話；並未因此證明其他公式種類的行為。網站顯示快取可能過期的提示，使用者仍應先在試算表程式重新計算並儲存。固定合成輸入和 AI Studio 結果為 `fixtures/synthetic-stale-formula-input.xlsx`、`fixtures/synthetic-stale-formula-rapidminer.xlsx`，以 `--fixture stale-formula` 重現；整合測試專門核對上述兩欄。

## 功能性比對與修正（2026-12-11）

以 30 列合成資料產生一般儲存與共用字串兩種 XLSX，兩者分別送入 AI Studio 核心 12.1.1，並以網站模組逐格比對 13 個非日期的 Clean_/Extracted_ 欄位（每個樣本 390 個資料格）。修正後兩組均無值差異；出生日期副本維持已選擇的來源型態與日期系統，另由既有日期樣本追蹤。上述測試僅涵蓋固定合成輸入，不能代表全部可能資料。

發現並修正的差異：

- 名目欄位的數值或布林值：原始欄位保留來源型態，除出生日期以外的清洗副本依 RMP 名目欄位語意轉為文字再套用規則。極小數及極大數測試由科學記號轉為十進位文字後與參考值一致。
- Excel 跳脫編碼：OOXML `_x000d_` 與 XML `&#13;` 在 SheetJS 解碼後均呈現 CR，但 AI Studio 的規則輸出可能不同。修正會對需要的輸入保留原始 XLSX 文字編碼，於清洗規則執行後解碼；不改變原始欄位。遇到無法安全確認的編碼會拒絕匯入。兩種編碼及 inline/shared strings 均有虛構回歸測試。

依使用者確認為虛擬資料的來源及參考輸出，於本機以網站清洗模組處理後比對：參考輸出 6,092 列、25 欄；逐格按欄名與順序比較 152,300 格，將缺失與空字串視為同等空值，其他值以字串表示比較，0 個值差異。來源另外含末尾 4 個全空列，在當時版本中依原要求保留，因此當時網站總計 6,096 列；後續使用者要求移除尾端全空列，網站現輸出 6,092 列。工作表名稱依既定網站輸出契約，不作一致要求。上述對照未將使用者檔案或內容存入專案、CI 或網路服務；測試屬單一使用者提供的虛擬樣本，不代表所有資料均相同。

2026-12-11 依使用者要求，清洗輸出只移除來源尾端所有欄位皆為缺失或空字串的列；中間空列及含空格、零、布林值或額外欄位資料的列均保留。使用者提供的虛擬輸入 6,096 列中移除尾端 4 列後為 6,092 列，與參考輸出筆數相同；25 欄共 152,300 格在空值等價及文字表示比較下為 0 差異。品質報告明示移除列數，原始統計仍包含輸入尾端空列。

## 2026-12-13 只缺少性別時的匯入選項

原始規則仍要求性別。預設維持驗證，只有性別單獨缺失且使用者本次明確勾選時，才在處理副本補入 null。這是網站提供的匯入選項，未修改 RMP、算子或正規表示式。單元測試比對「缺欄且勾選」與「有空白性別欄」兩組合成輸入，網站的輸出列、欄序和規則統計一致。未以 RapidMiner 驗證缺欄輸入本身的行為。原始欄位數不含補入的性別，品質報告以 blankSourceColumns 記錄本次補空白的欄位。
