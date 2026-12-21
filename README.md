# 個案資料清洗系統 · Case Data Cleaning

[![CI](https://github.com/anclrevv/case-data-cleaning/actions/workflows/ci.yml/badge.svg)](https://github.com/anclrevv/case-data-cleaning/actions/workflows/ci.yml) · [GPL-3.0-only](LICENSE)

在瀏覽器讀取 XLSX，依 RapidMiner 流程建立清洗欄位，逐列檢視差異並下載結果。TypeScript 規則引擎與試算表處理在 Web Worker 執行。React 提供操作介面，Cloudflare Worker 負責靜態檔案、登入及維護設定。

## 在本機試用

準備 Node.js 24、npm 與 Python 3。從專案根目錄執行以下指令。

```sh
npm ci
npx playwright install chromium
npm run build
npm run demo:synthetic
```

依終端機提示登入本機展示站。使用 fixtures/synthetic-input.xlsx 測試，檢查欄位後開始清洗，下載時選擇受控資料夾。關閉瀏覽器結束展示。以 `npm run test:demo` 自動執行同一流程。展示站只使用合成帳號和模擬驗證，請勿對外開放或使用真實資料。

- 只讀第一張工作表，首列為標題。公式只取已儲存的結果，請在來源程式重新計算並存檔。預設輸出 25 個標準欄位，額外欄位附於後方。
- 主要輸入上限為壓縮後 25 MiB、解壓後 100 MiB、25 萬列、500 欄及 200 萬格。各限制同時適用。
- 預覽及下載會顯示原值。Excel 不上傳。登入與管理員儲存的範本、版本及異動透過本站服務處理，請勿把個案內容寫入設定。

## 維護與驗證

[維護操作](docs/MAINTENANCE.md) · [算子對照](docs/OPERATOR_MAPPING.md) · [規則](docs/CLEANING_RULES.md) · [流程分析](docs/RMP_ANALYSIS.md) · [比對限制](docs/PARITY_REPORT.md) · [審查紀錄](docs/CODE_REVIEW_v1.3.0.md)

```sh
npm run lint
npm run typecheck
npm test
npm run test:integration
npm run test:e2e
npm run deploy:dry-run
```

完整流程見 [.github/workflows/ci.yml](.github/workflows/ci.yml)。Java 正規表示式比對另需 JDK 17。已提供產生後的規則與合成樣本，原始 RMP 未收錄。重新擷取才需另備原檔。提交問題或測試請使用虛構資料，避免附上私人截圖、路徑、試算表或憑證。

## 自行部署

預設 wrangler.jsonc 缺少登入服務時會拒絕存取。請參考 wrangler.auth.example.jsonc，在自己的環境提供相容的 AuthService RPC、D1 與 migrations、Turnstile 及兩個 Worker Secrets，另設自有網域和角色映射。共用身份服務、正式設定及帳號均未收錄。單獨執行 Vite 只啟動前端。CI 不會部署。

本專案採 [GNU GPL 第 3 版](LICENSE)（GPL-3.0-only）。第三方元件見 [授權聲明](THIRD_PARTY_NOTICES.md)。
