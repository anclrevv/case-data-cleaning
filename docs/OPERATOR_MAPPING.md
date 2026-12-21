# Operator 對照

由 `scripts/extract-rmp.py` 從固定 SHA-256 的流程產生。表內測試狀態描述各算子的合成測試。完整流程已以兩組虛構樣本實機對照，已知差異與涵蓋範圍見 [相容性報告](PARITY_REPORT.md)；該比對沒有逐算子隔離中間結果。

|順序|算子|類別|實作狀態|測試狀態|
|---:|---|---|---|---|
|1|01 - Read xlsx|read_excel|前端 XLSX 匯入路徑；不等同 RapidMiner 匯入語意|虛構 XLSX 解析／往返測試；尚未獨立對照 RapidMiner 中間結果|
|2|02 - 建立清洗欄位副本|generate_attributes|TS 核心支援來源欄位副本|核心整合測試覆蓋副本；尚未獨立對照 RapidMiner 中間結果|
|3|03 - 清除換行與 Tab|replace|實驗性 TS Regex 規則核心；RapidMiner parity 未驗證|合成見證值逐規則測試（1 組）；尚未獨立對照 RapidMiner 中間結果|
|4|04 - Normalize Spaces|replace|實驗性 TS Regex 規則核心；RapidMiner parity 未驗證|合成見證值逐規則測試（1 組）；尚未獨立對照 RapidMiner 中間結果|
|5|05 - Trim Spaces|replace|實驗性 TS Regex 規則核心；RapidMiner parity 未驗證|合成見證值逐規則測試（1 組）；尚未獨立對照 RapidMiner 中間結果|
|6|06 - 將無效值轉成空白|replace|實驗性 TS Regex 規則核心；RapidMiner parity 未驗證|合成見證值逐規則測試（1 組）；尚未獨立對照 RapidMiner 中間結果|
|7|全形數字 ０ to 0|replace|實驗性 TS Regex 規則核心；RapidMiner parity 未驗證|合成見證值逐規則測試（1 組）；尚未獨立對照 RapidMiner 中間結果|
|8|全形數字 １ to 1|replace|實驗性 TS Regex 規則核心；RapidMiner parity 未驗證|合成見證值逐規則測試（1 組）；尚未獨立對照 RapidMiner 中間結果|
|9|全形數字 ２ to 2|replace|實驗性 TS Regex 規則核心；RapidMiner parity 未驗證|合成見證值逐規則測試（1 組）；尚未獨立對照 RapidMiner 中間結果|
|10|全形數字 ３ to 3|replace|實驗性 TS Regex 規則核心；RapidMiner parity 未驗證|合成見證值逐規則測試（1 組）；尚未獨立對照 RapidMiner 中間結果|
|11|全形數字 ４ to 4|replace|實驗性 TS Regex 規則核心；RapidMiner parity 未驗證|合成見證值逐規則測試（1 組）；尚未獨立對照 RapidMiner 中間結果|
|12|全形數字 ５ to 5|replace|實驗性 TS Regex 規則核心；RapidMiner parity 未驗證|合成見證值逐規則測試（1 組）；尚未獨立對照 RapidMiner 中間結果|
|13|全形數字 ６ to 6|replace|實驗性 TS Regex 規則核心；RapidMiner parity 未驗證|合成見證值逐規則測試（1 組）；尚未獨立對照 RapidMiner 中間結果|
|14|全形數字 ７ to 7|replace|實驗性 TS Regex 規則核心；RapidMiner parity 未驗證|合成見證值逐規則測試（1 組）；尚未獨立對照 RapidMiner 中間結果|
|15|全形數字８ to 8|replace|實驗性 TS Regex 規則核心；RapidMiner parity 未驗證|合成見證值逐規則測試（1 組）；尚未獨立對照 RapidMiner 中間結果|
|16|全形數字 ９ to 9|replace|實驗性 TS Regex 規則核心；RapidMiner parity 未驗證|合成見證值逐規則測試（1 組）；尚未獨立對照 RapidMiner 中間結果|
|17|17 - 抽聯絡電話|replace|實驗性 TS Regex 規則核心；RapidMiner parity 未驗證|合成見證值逐規則測試（1 組）；尚未獨立對照 RapidMiner 中間結果|
|18|18 - 抽手機號碼|replace|實驗性 TS Regex 規則核心；RapidMiner parity 未驗證|合成見證值逐規則測試（1 組）；尚未獨立對照 RapidMiner 中間結果|
|19|19 - 移除手機號碼的『-』|replace|實驗性 TS Regex 規則核心；RapidMiner parity 未驗證|合成見證值逐規則測試（1 組）；尚未獨立對照 RapidMiner 中間結果|
|20|20 - 手機號碼缺0補0|replace|實驗性 TS Regex 規則核心；RapidMiner parity 未驗證|合成見證值逐規則測試（1 組）；尚未獨立對照 RapidMiner 中間結果|
|21|21 - 無效電話號碼處理|replace|實驗性 TS Regex 規則核心；RapidMiner parity 未驗證|合成見證值逐規則測試（1 組）；尚未獨立對照 RapidMiner 中間結果|
|22|22 - 抽聯絡人姓名|replace|實驗性 TS Regex 規則核心；RapidMiner parity 未驗證|合成見證值逐規則測試（1 組）；尚未獨立對照 RapidMiner 中間結果|
|23|22A - 去除多餘括號|replace|實驗性 TS Regex 規則核心；RapidMiner parity 未驗證|合成見證值逐規則測試（1 組）；尚未獨立對照 RapidMiner 中間結果|
|24|22B -整理無效字元|replace|實驗性 TS Regex 規則核心；RapidMiner parity 未驗證|合成見證值逐規則測試（1 組）；尚未獨立對照 RapidMiner 中間結果|
|25|23 - Trim 聯絡人姓名|replace|實驗性 TS Regex 規則核心；RapidMiner parity 未驗證|合成見證值逐規則測試（1 組）；尚未獨立對照 RapidMiner 中間結果|
|26|24 - 無效聯絡人姓名處理|replace|實驗性 TS Regex 規則核心；RapidMiner parity 未驗證|合成見證值逐規則測試（1 組）；尚未獨立對照 RapidMiner 中間結果|
|27|25 - 聯絡人電話號碼規則|replace|實驗性 TS Regex 規則核心；RapidMiner parity 未驗證|合成見證值逐規則測試（1 組）；尚未獨立對照 RapidMiner 中間結果|
|28|26 - 其他區碼時改抓第一支 09|replace|實驗性 TS Regex 規則核心；RapidMiner parity 未驗證|合成見證值逐規則測試（1 組）；尚未獨立對照 RapidMiner 中間結果|
|29|27 - 無效抽取聯絡人電話轉空白|replace|實驗性 TS Regex 規則核心；RapidMiner parity 未驗證|合成見證值逐規則測試（1 組）；尚未獨立對照 RapidMiner 中間結果|
|30|28 - 建立聯絡人清洗欄位|generate_attributes|TS 核心支援聯絡人欄位副本|核心整合測試覆蓋聯絡人副本；尚未獨立對照 RapidMiner 中間結果|
|31|29 - 分機符號統一為 #|replace|實驗性 TS Regex 規則核心；RapidMiner parity 未驗證|合成見證值逐規則測試（1 組）；尚未獨立對照 RapidMiner 中間結果|
|32|30 - 電話移除連字號與空白|replace|實驗性 TS Regex 規則核心；RapidMiner parity 未驗證|合成見證值逐規則測試（1 組）；尚未獨立對照 RapidMiner 中間結果|
|33|31 - Format 04 市話|replace|實驗性 TS Regex 規則核心；RapidMiner parity 未驗證|合成見證值逐規則測試（1 組）；尚未獨立對照 RapidMiner 中間結果|
|34|32 - 市話號碼缺0補0|replace|實驗性 TS Regex 規則核心；RapidMiner parity 未驗證|合成見證值逐規則測試（1 組）；尚未獨立對照 RapidMiner 中間結果|
|35|33 - 8 碼台中市話補 04|replace|實驗性 TS Regex 規則核心；RapidMiner parity 未驗證|合成見證值逐規則測試（1 組）；尚未獨立對照 RapidMiner 中間結果|
|36|34 - 手機號碼缺0補0|replace|實驗性 TS Regex 規則核心；RapidMiner parity 未驗證|合成見證值逐規則測試（1 組）；尚未獨立對照 RapidMiner 中間結果|
|37|35 - 無效聯絡電話處理|replace|實驗性 TS Regex 規則核心；RapidMiner parity 未驗證|合成見證值逐規則測試（1 組）；尚未獨立對照 RapidMiner 中間結果|
|38|36 - 聯絡人姓名去空白|replace|實驗性 TS Regex 規則核心；RapidMiner parity 未驗證|合成見證值逐規則測試（1 組）；尚未獨立對照 RapidMiner 中間結果|
|39|37 - 無效姓名轉空白|replace|實驗性 TS Regex 規則核心；RapidMiner parity 未驗證|合成見證值逐規則測試（1 組）；尚未獨立對照 RapidMiner 中間結果|
|40|37B -重新排列欄位|order_attributes|TS 核心依登錄順序排列並附加未匹配欄位|核心整合測試檢查額外欄位位置；尚未獨立對照 RapidMiner 中間結果|
|41|38 - Split Output|multiply|網站以 Worker 保留清洗結果，供預覽與 XLSX 匯出共用；非 RapidMiner 實例|e2e/app.spec.ts 完整流程測試同時預覽及下載；尚未獨立對照 RapidMiner 中間結果|
|42|39 - 轉換成xlsx格式|write_excel|前端 XLSX I/O 路徑；不等同 RapidMiner 算子|虛構 XLSX 匯入／匯出往返測試；尚未獨立對照 RapidMiner 中間結果|
|43|Multiply|multiply|網站將匯出 XLSX buffer 傳至 UI 供下載；不提供 RapidMiner result port|e2e/app.spec.ts 完整流程測試下載並重新讀取；尚未獨立對照 RapidMiner 中間結果|
|44|Write File|write_file|網站以使用者觸發的瀏覽器下載代替寫入 RMP 本機路徑|e2e/app.spec.ts 完整流程測試下載檔名及內容；尚未獨立對照 RapidMiner 中間結果|
