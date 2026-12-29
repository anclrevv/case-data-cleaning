import React from 'react';
import './about.css';

const layers = [
  {
    title: '使用者介面',
    body: 'React + TypeScript，檔案選取、欄位核對、逐筆複核、品質報告、規則教學中心與維護操作。',
  },
  {
    title: '瀏覽器處理層',
    body: '每次載入建立專用 Web Worker，解析、清洗、比較、統計與 XLSX 匯出都在此裝置執行。',
  },
  {
    title: '網站與認證層',
    body: 'Cloudflare Worker 提供靜態網站與認證／範本 API，登入透過 Auth Service binding 驗證共用帳號。',
  },
  {
    title: '持久儲存層',
    body: 'D1 保存本站登入工作階段、授權對應、角色、稽核及清洗範本版本，不保存名冊內容。',
  },
];

export function About() {
  return (
    <section className="panel about-page" aria-label="系統說明">
      <header className="about-intro">
        <p className="about-kicker">系統說明 · v1.6.1</p>
        <h2>從檔案到結果，資料在哪裡處理</h2>
        <p>
          清洗工作在瀏覽器專用背景執行緒完成。網站伺服器只處理網站資源、登入狀態及管理設定請求，不接收名冊檔案。
        </p>
      </header>

      <section className="about-section" aria-labelledby="about-architecture">
        <h2 id="about-architecture">系統架構</h2>
        <div
          className="about-flow"
          role="img"
          aria-label="使用者介面連接瀏覽器 Worker，登入和管理設定另外連接網站 Worker、共用登入服務及 D1"
        >
          <div className="about-node about-client">
            <b>使用者介面</b>
            <small>React · TypeScript</small>
          </div>
          <span className="about-arrow" aria-hidden="true">
            ↔
          </span>
          <div className="about-node about-local">
            <b>瀏覽器 Web Worker</b>
            <small>XLSX · 清洗 · 比較 · 匯出</small>
          </div>
          <div className="about-sideflow">
            <span>登入／範本 API</span>
            <span aria-hidden="true">↕</span>
            <b>網站 Worker</b>
            <span className="about-split" aria-hidden="true">
              <span>↙</span>
              <span>↘</span>
            </span>
            <div>
              <b>共用登入服務</b>
              <b>D1</b>
            </div>
          </div>
        </div>
        <ol className="about-layers">
          {layers.map((layer, index) => (
            <li key={layer.title}>
              <span>{String(index + 1).padStart(2, '0')}</span>
              <div>
                <h3>{layer.title}</h3>
                <p>{layer.body}</p>
              </div>
            </li>
          ))}
        </ol>
      </section>

      <section className="about-section" aria-labelledby="about-dataflow">
        <h2 id="about-dataflow">隱私與資料處理</h2>
        <ol className="about-steps">
          <li>
            <strong>選取 XLSX</strong>
            <span>
              瀏覽器檢查副檔名與 25 MiB 上限，讀取檔案位元組後轉交新建的
              Worker。
            </span>
          </li>
          <li>
            <strong>匯入與核對</strong>
            <span>
              Worker 驗證 ZIP／OOXML
              結構、大小界線、公式快取與欄位，第一張工作表供清洗使用。
            </span>
          </li>
          <li>
            <strong>清洗與複核</strong>
            <span>
              Worker
              以規則登錄表處理資料，回傳分頁預覽、來源列號及差異／品質統計。
            </span>
          </li>
          <li>
            <strong>下載結果</strong>
            <span>
              Worker 在本機建立 XLSX 位元組，瀏覽器下載完整清洗結果，統計 JSON
              另行下載。
            </span>
          </li>
        </ol>
        <div className="about-callout">
          <b>個案資料邊界</b>
          <p>
            名冊不會送往登入服務或網站 API，也不寫入
            瀏覽器的網站儲存空間、工作階段儲存空間、IndexedDB 或 Cache
            Storage。登入請求只帶登入所需欄位，範本 API
            只傳維護設定。清除、登出或工作階段到期會終止 Worker
            並清除介面參照，但無法保證安全覆寫裝置記憶體，已下載檔案仍由使用者保管。
          </p>
        </div>
        <details>
          <summary>匯入安全檢查與格式限制</summary>
          <p>
            拒絕加密或 ZIP64
            活頁簿、超出解壓大小／比例限制、結構不符、含超連結、巨集、外部連結或內嵌物件的檔案，第一張工作表含合併儲存格、錯誤儲存格或沒有有效公式快取時也會拒絕。公式不會計算，只讀取已儲存快取值，快取可能過期。限制與其他
            OOXML 組合的完整安全性仍須持續驗證。
          </p>
        </details>
      </section>

      <section className="about-section" aria-labelledby="about-auth">
        <h2 id="about-auth">登入與設定服務</h2>
        <p>
          登入頁向本站取得公開 Turnstile site key，提交登入資訊與挑戰 token
          至本站 Worker。Worker 驗證來源與請求格式、執行速率限制及 Turnstile
          驗證，再透過 Auth Service binding 核對共用帳號。本站 D1 保存固定 30
          分鐘的工作階段及本地授權關係，瀏覽器定期核對
          session，到期或帳號變更時清除目前工作資料。
        </p>
        <p>
          本站只將隨機工作階段識別碼放在具備 HttpOnly、Secure、SameSite=Strict
          屬性的
          Cookie，伺服器以雜湊查找有效紀錄。管理員寫入時重新檢查角色、有效期限與範本版本，避免權限撤銷或多人編輯後覆蓋設定。
        </p>
        <p>
          管理員範本以 D1 版本及異動紀錄保存，管理 API 使用同源 credentials 並由
          Worker 驗證角色。範本不應包含個案值。登入設定需由部署環境提供服務
          binding、D1 binding 與 Turnstile
          設定，帳號驗證與本站操作權限分開判斷。
        </p>
      </section>

      <section className="about-section" aria-labelledby="about-engine">
        <h2 id="about-engine">清洗引擎與 Excel 處理</h2>
        <p>
          清洗規則由審核過的 v2.rmp
          轉錄登錄表提供，程式會檢查登錄表完整性，依規則順序建立
          Clean_、Extracted_ 欄位並套用 Replace
          規則。預設輸出欄序依登錄表指定，額外來源欄接在標準欄位後，尾端全空白列移除，其餘列及額外欄位保留。預設僅缺少性別時可以確認留空。選用範本時依其選填設定逐檔確認。
        </p>
        <p>
          XLSX
          讀取保留來源儲存格的字串、數值、布林及空值型態，匯出使用工作簿格式中繼資料並將字串安全寫成文字。範本可調整欄位對應、輸出順序及排除規則，先模擬再發布，範本試跑不等於與
          RapidMiner 原流程比對。
        </p>
        <details>
          <summary>相容性限制</summary>
          <p>
            既有虛構樣本曾與 AI Studio 核心 12.1.1 比對。嚴格 Golden Master
            仍有已記錄差異，包括工作表名稱，以及部分數值出生日期欄位的型態，日期系統、格式、空值與平台版本的完整組合也未全數覆蓋。Java
            Regex 對照測試不是 RapidMiner
            全流程一致性證明。未完成涵蓋性比對前，不能將此原型標示為正式可用。
          </p>
        </details>
      </section>

      <section className="about-section" aria-labelledby="about-verification">
        <details>
          <summary>網站交付與前端隔離</summary>
          <p>
            Vite 將 React、TypeScript 和 SheetJS 打包成本站資源。Cloudflare
            Workers Static Assets 提供單頁應用程式，請求先由 Worker
            處理登入及路由。登入頁載入
            Turnstile，應用程式以內容安全政策（CSP）限制腳本、網路連線及頁面嵌入。
          </p>
          <p>
            主執行緒以可轉移的 ArrayBuffer 將檔案交給背景程序，按需取回每頁 20
            筆預覽與彙總統計。管理員的欄位試配和版本比對各自建立短期
            Worker。單筆教學試算使用相同的純 TypeScript
            引擎，直接在頁面內執行。下載由瀏覽器建立暫時網址，使用後撤銷。
          </p>
        </details>
        <h2 id="about-verification">版本、測試與部署</h2>
        <p>
          v1.5.0 加入規則教學中心，並由 Worker 為預覽列回傳對應的 Excel
          來源列號與逐列異常原因，方便複核時追溯原始位置。在差異摘要按「查看原因」，Worker
          只重跑指定來源列，核對結果一致後回傳相關欄位的變化。Worker 以
          requestId 與 jobId 關聯訊息，換檔、取消或清除後忽略舊工作回覆。
        </p>
        <p>
          驗證分為規則與 XLSX
          單元測試、合成檔整合測試、瀏覽器端到端測試、RapidMiner Golden Master
          比較及 Worker 部署 dry-run。dry-run
          只驗證本機打包，不會驗證正式密鑰或遠端資源，本機瀏覽器合成登入也不等於正式登入。GitHub
          Actions 以合成資料執行回歸測試。正式發布另行授權，以 Wrangler
          上傳版本，核對服務綁定後才切換流量。
        </p>
      </section>

      <section
        className="about-section about-history"
        aria-labelledby="about-history"
      >
        <h2 id="about-history">更新紀錄</h2>
        <p>
          <b>v1.6.1</b> 修正資料處理步驟的標題重疊與架構圖箭頭錯位。
        </p>
        <p>
          <b>v1.6.0</b>{' '}
          缺欄時引導選擇來源或範本，提醒整欄空白。手動對應可核對本機樣本，維護頁新增試跑摘要與發布後的操作指引。
        </p>
        <p>
          <b>v1.5.0</b> 新增清洗規則教學中心，Worker 預覽提供來源 Excel
          列號與逐筆追溯原因，並補充系統架構及資料邊界說明。
        </p>
        <p>
          <b>v1.4.0</b> 新增欄位對照、清洗模擬、Excel 預覽與逐步維護教學。
        </p>
        <p>
          <b>v1.3.0</b> 更新範本編輯、版本比較與發布檢查，加入原始碼連結。
        </p>
        <p>
          <b>v1.2.1</b> 修正裝置時間偏差造成的登入中斷。<b>v1.2.0</b>{' '}
          新增範本與版本維護。
        </p>
        <p>
          <b>v1.1.1</b>{' '}
          顯示登入帳號與倒數，檔名加上「已清洗_」前綴與台北時間戳。<b>v1.1.0</b>{' '}
          新增逐筆差異、來源列號及品質報告篩選。
        </p>
        <p>
          <b>v1.0.1</b> 修正公式快取、換行及文字編碼。
        </p>
      </section>
      <p className="about-footnote">
        名冊預覽會直接顯示個人資料，請留意螢幕可見範圍及下載檔案保管。
      </p>
    </section>
  );
}
