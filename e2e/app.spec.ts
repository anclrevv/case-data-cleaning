import { test, expect } from './fixtures';
import { fileURLToPath } from 'node:url';
import * as XLSX from 'xlsx';
import { readFileSync } from 'node:fs';
const fixture = fileURLToPath(new URL('../fixtures/synthetic-input.xlsx', import.meta.url));

test('下載移除末尾空白列，保留中間空列並正確回報筆數', async ({page}) => {
 const source=XLSX.read(readFileSync(fixture),{type:'buffer'});
 const data=XLSX.utils.sheet_to_json<unknown[]>(source.Sheets[source.SheetNames[0]]!,{header:1,raw:true});
 const blank=Array(data[0].length).fill(null);
 const book=XLSX.utils.book_new();
 XLSX.utils.book_append_sheet(book,XLSX.utils.aoa_to_sheet([data[0],data[1],blank,data[2],blank,blank]),'虛構');
 const buffer=XLSX.write(book,{type:'buffer',bookType:'xlsx'}) as Buffer;
 await page.goto('/');
 await page.locator('#file').setInputFiles({name:'tail.xlsx',mimeType:'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',buffer});
 await expect(page.getByText('✓ 欄位驗證通過')).toBeVisible();
 await page.getByRole('button',{name:'開始清洗'}).click();
 const dl=page.waitForEvent('download');
 await page.getByRole('button',{name:'下載完整 XLSX'}).click();
 const output=XLSX.read(readFileSync((await (await dl).path())!),{type:'buffer'});
 expect(XLSX.utils.decode_range(output.Sheets[output.SheetNames[0]!]!['!ref']!).e.r).toBe(3);
 await page.getByRole('button',{name:'資料品質報告'}).click();
 await expect(page.getByRole('heading',{name:'移除的尾端全空白列'}).locator('..')).toContainText('2');
});

test('Worker 清洗合成 Excel 特殊換行與數值副本，下載結果符合 RapidMiner 樣本', async ({page}) => {
 const source=fileURLToPath(new URL('../fixtures/synthetic-functional-shared-input.xlsx', import.meta.url));
 await page.goto('/'); await page.locator('#file').setInputFiles(source);
 await expect(page.getByText('✓ 欄位驗證通過')).toBeVisible();
 await page.getByRole('button',{name:'開始清洗'}).click();
 const download=page.waitForEvent('download');
 await page.getByRole('button',{name:'下載完整 XLSX'}).click();
 const output=XLSX.read(readFileSync((await (await download).path())!),{type:'buffer'});
 const sheet=output.Sheets[output.SheetNames[0]!]!;
 expect(sheet.A18.v).toBe('\t甲\n乙\r丙');
 expect(sheet.B18.v).toBe('甲 乙\r丙');
 expect(sheet.B28.v).toBe('0.000000012');
 expect(sheet.B29.v).toBe('1000000000000000000000');
});

test('處理程序啟動失敗時提示重新整理，並能重新選檔', async ({page}) => {
 await page.goto('/');
 const pattern = '**/assets/worker-*.js';
 await page.route(pattern, route => route.abort());
 await page.locator('#file').setInputFiles(fixture);
 await expect(page.getByRole('alert')).toContainText('請重新整理頁面');
 await page.unroute(pattern);
 await page.locator('#file').setInputFiles(fixture);
 await expect(page.getByText('✓ 欄位驗證通過')).toBeVisible();
});

test('欄位重新排序且性別標題有編碼空白仍可清洗', async ({page}) => {
 const workbook = XLSX.read(readFileSync(fixture), {type:'buffer'});
 const sheet = workbook.Sheets[workbook.SheetNames[0]!]!;
 const matrix = XLSX.utils.sheet_to_json<unknown[]>(sheet,{header:1,raw:true});
 const order = (matrix[0] as string[]).map((_,i)=>i).reverse();
 const reordered = matrix.map(row=>order.map(i=>row?.[i] ?? null));
 const nameIndex = (reordered[0] as string[]).indexOf('性別');
 (reordered[0] as string[])[nameIndex] = '性別&#x20;';
 const book = XLSX.utils.book_new(); XLSX.utils.book_append_sheet(book, XLSX.utils.aoa_to_sheet(reordered), '虛構');
 await page.goto('/');
 await page.locator('#file').setInputFiles({name:'reordered.xlsx',mimeType:'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',buffer:XLSX.write(book,{type:'buffer',bookType:'xlsx'}) as Buffer});
 await expect(page.getByText('✓ 欄位驗證通過')).toBeVisible();
 await expect(page.getByText(/前後含空白的必要欄位/)).toBeVisible();
 await page.getByRole('button',{name:'開始清洗'}).click();
 await expect(page.getByRole('heading',{name:'清洗結果',level:1})).toBeVisible();
});

test('含公式快取的虛構檔案顯示提示並匯出純值', async ({page}) => {
 const workbook = XLSX.read(readFileSync(fixture), {type:'buffer'});
 const sheet = workbook.Sheets[workbook.SheetNames[0]!]!;
 sheet.H2 = {t:'s', f:'"0912345678"', v:'0912345678'};
 const input = XLSX.write(workbook, {type:'buffer', bookType:'xlsx'}) as Buffer;
 await page.goto('/');
 await page.locator('#file').setInputFiles({name:'formula-synthetic.xlsx',mimeType:'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',buffer:input});
 await expect(page.getByText('✓ 欄位驗證通過')).toBeVisible();
 await expect(page.getByText(/快取可能過期/)).toBeVisible();
 await page.getByRole('button',{name:'開始清洗'}).click();
 const download = page.waitForEvent('download');
 await page.getByRole('button',{name:'下載完整 XLSX'}).click();
 const output = XLSX.read(readFileSync((await (await download).path())!), {type:'buffer'});
 const cells = Object.values(output.Sheets[output.SheetNames[0]!]!).filter(value=>value && typeof value==='object');
 expect(cells.some(cell=>'f' in cell)).toBe(false);
});

test('虛構資料可驗證、直接預覽、清洗、下載及清除且無資料網路傳輸', async ({ page, baseURL }) => {
 const outgoing: string[] = [];
 await page.addInitScript(() => { (window as any).__cspViolations=[]; document.addEventListener('securitypolicyviolation', event => (window as any).__cspViolations.push(event.effectiveDirective)); });
 const origin = new URL(baseURL!).origin;
 page.context().on('request', req => { if (new URL(req.url()).origin !== origin || req.method() !== 'GET') outgoing.push(`${req.method()} ${req.url()}`); if (req.postData()) outgoing.push(req.postData()!); });
 await page.goto('/');
 await page.locator('#file').setInputFiles(fixture);
 await expect(page.getByText('✓ 欄位驗證通過')).toBeVisible();
 await expect(page.getByText('測試甲', {exact:false}).first()).toBeVisible();
 await page.getByRole('button', {name:'開始清洗'}).click();
 await expect(page.getByRole('heading', {name:'清洗結果',level:1})).toBeVisible();
 await expect(page.getByLabel('遮罩資料')).toHaveCount(0);
 await expect(page.getByText('測試甲', {exact:false}).first()).toBeVisible();
 const download = page.waitForEvent('download');
 await page.getByRole('button',{name:'下載完整 XLSX'}).click();
 const downloaded = await download;
 expect(downloaded.suggestedFilename()).toMatch(/^已清洗_synthetic-input_\d{8}_\d{6}\.xlsx$/);
 const saved = await downloaded.path();
 const book = XLSX.read(readFileSync(saved!), {type: 'buffer'});
 expect(book.SheetNames).toEqual(['RapidMiner Data']);
 const rows = XLSX.utils.sheet_to_json<Record<string,unknown>>(book.Sheets[book.SheetNames[0]]);
 expect(rows).toHaveLength(2);
 expect(rows[0].Clean_手機).toBe('0912345678');
 await page.getByRole('button',{name:'資料品質報告'}).click();
 await expect(page.getByRole('heading',{name:'實際變更資料列'})).toBeVisible();
 await expect(page.getByRole('heading',{name:'實際變更欄位數'})).toBeVisible();
 const reportDownload=page.waitForEvent('download');
 await page.getByRole('button',{name:'下載統計報告'}).click();
 const reportFile=await reportDownload;
 const reportText=readFileSync((await reportFile.path())!,'utf8');
 expect(reportText).not.toContain('測試甲');
 const report=JSON.parse(reportText);
 expect(report.changedColumnCount).toBe(report.changedColumns.length);
 expect(report.invalidPhoneClearedDefinition).toContain('原始聯絡人文字可能本來就沒有電話');
 expect(report.changedCellsDefinition).toContain('對應原始欄位逐列比較');
 await page.getByRole('button',{name:'清洗結果'}).click();
 page.once('dialog',dialog=>dialog.accept());
 await page.getByRole('button',{name:'清除本次資料'}).click();
 await expect(page.getByRole('heading',{name:'資料清洗'})).toBeVisible();
 expect(outgoing).toEqual([]);
 expect(await page.evaluate(() => (window as any).__cspViolations)).toEqual([]);
});

test('錯誤後可重新選取有效 XLSX', async ({page}) => {
 await page.goto('/');
 await page.locator('#file').setInputFiles({name:'broken.xlsx',mimeType:'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',buffer:Buffer.from('invalid')});
 await expect(page.getByRole('alert')).toBeVisible();
 await page.locator('#file').setInputFiles(fixture);
 await expect(page.getByText('✓ 欄位驗證通過')).toBeVisible();
});

test('已取消工作延遲送達的 Worker 錯誤不會污染新工作', async ({page}) => {
 await page.addInitScript(() => {
   const originalTerminate = Worker.prototype.terminate;
   (window as unknown as { terminatedWorker?: Worker }).terminatedWorker = undefined;
   Worker.prototype.terminate = function() {
     (window as unknown as { terminatedWorker?: Worker }).terminatedWorker = this;
     return originalTerminate.call(this);
   };
 });
 await page.goto('/');
 await page.locator('#file').setInputFiles(fixture);
 await expect(page.getByText('✓ 欄位驗證通過')).toBeVisible();
 page.once('dialog',dialog=>dialog.accept());
 await page.getByRole('button',{name:'清除資料'}).click();
 await page.locator('#file').setInputFiles(fixture);
 await expect(page.getByText('✓ 欄位驗證通過')).toBeVisible();
 await page.evaluate(() => {
   const oldWorker=(window as unknown as {terminatedWorker:Worker}).terminatedWorker;
   oldWorker.onerror?.(new ErrorEvent('error', {message:'stale worker failure'}));
 });
 await expect(page.getByRole('alert')).toHaveCount(0);
 await expect(page.getByText('✓ 欄位驗證通過')).toBeVisible();
});

test('取消會終止實際 Worker 並可重新選檔', async ({page}) => {
 await page.addInitScript(() => {
   const originalTerminate = Worker.prototype.terminate;
   const originalPost = Worker.prototype.postMessage as (this: Worker, message: unknown, transfer?: Transferable[]) => void;
   (window as unknown as {terminated: number}).terminated = 0;
   Worker.prototype.terminate = function() { (window as unknown as {terminated: number}).terminated++; return originalTerminate.call(this); };
   (Worker.prototype as unknown as {postMessage: (message: unknown, transfer?: Transferable[]) => void}).postMessage = function(message: unknown, transfer?: Transferable[]) {
     if ((message as {type?: string}).type === 'LOAD_FILE') { setTimeout(() => originalPost.call(this as Worker, message, transfer ?? []), 1000); return; }
     originalPost.call(this as Worker, message, transfer ?? []);
   };
 });
 await page.goto('/');
 await page.locator('#file').setInputFiles(fixture);
 await page.getByRole('button', {name:'中止並清除'}).click();
 await expect.poll(() => page.evaluate(() => (window as unknown as {terminated:number}).terminated)).toBe(1);
 await page.locator('#file').setInputFiles(fixture);
 await expect(page.getByText('✓ 欄位驗證通過')).toBeVisible();
});

test('舊 job 的 RESET 與預覽訊息無法清除或讀取新 job 資料', async ({page}) => {
 await page.addInitScript(() => {
   const originalPost = Worker.prototype.postMessage as (this: Worker, message: unknown, transfer?: Transferable[]) => void;
   (Worker.prototype as unknown as {postMessage: (message: unknown, transfer?: Transferable[]) => void}).postMessage = function(message: unknown, transfer?: Transferable[]) {
     const request = message as {type?:string;requestId?:string};
     if (request.type === 'LOAD_FILE') {
       originalPost.call(this as Worker, message, transfer ?? []);
       originalPost.call(this as Worker, {...request, type:'RESET', requestId:'stale-reset', jobId:'old-job'});
       originalPost.call(this as Worker, {...request, type:'GET_PREVIEW', requestId:'stale-preview', jobId:'old-job', page:0, pageSize:10, mode:'original'});
       return;
     }
     originalPost.call(this as Worker, message, transfer ?? []);
   };
 });
 await page.goto('/');
 await page.locator('#file').setInputFiles(fixture);
 await expect(page.getByText('✓ 欄位驗證通過')).toBeVisible();
 await page.getByRole('button', {name:'開始清洗'}).click();
 await expect(page.getByRole('heading', {name:'清洗結果',level:1})).toBeVisible();
});

test('行動版可以選擇資料與切換頁面', async ({page}) => {
 await page.setViewportSize({width:390,height:844});
 await page.goto('/');
 await page.getByRole('button',{name:'清洗規則'}).click();
 await expect(page.getByRole('heading',{name:'清洗規則與操作教學'})).toBeVisible();
 await page.getByRole('button',{name:'資料清洗'}).click();
 await page.locator('#file').setInputFiles(fixture);
 await expect(page.getByText('✓ 欄位驗證通過')).toBeVisible();
});

test('差異標示正確，清除後重新清洗會恢復差異摘要模式', async ({page}) => {
 await page.goto('/');
 await page.locator('#file').setInputFiles(fixture);
 await expect(page.getByText('✓ 欄位驗證通過')).toBeVisible();
 await page.getByRole('button',{name:'開始清洗'}).click();
 await expect(page.getByRole('button',{name:'差異摘要'})).toHaveClass(/active/);
 await page.getByRole('button',{name:'完整資料／差異比較'}).click();
 await expect(page.locator('td.changed-cell').first()).toBeVisible();
 await page.getByRole('button',{name:'原始資料',exact:true}).click();
 await expect(page.locator('td.changed-cell')).toHaveCount(0);
 page.once('dialog',dialog=>dialog.accept());
 await page.getByRole('button',{name:'清除本次資料'}).click();
 await page.locator('#file').setInputFiles(fixture);
 await expect(page.getByText('✓ 欄位驗證通過')).toBeVisible();
 await page.getByRole('button',{name:'開始清洗'}).click();
 await expect(page.getByRole('button',{name:'差異摘要'})).toHaveClass(/active/);
 await page.getByRole('button',{name:'完整資料／差異比較'}).click();
 await expect(page.getByRole('button',{name:'完整資料／差異比較'})).toHaveClass(/active/);
 await expect(page.getByRole('columnheader',{name:'Clean_手機'})).toBeVisible();
 await expect(page.locator('td.changed-cell').first()).toBeVisible();
});

test('1904 日期系統及原始數值格式經 Worker 匯出保留', async ({page}) => {
 const headers=['個案姓名','性別','區別','里別','身分證字號','出生日期','連絡電話','手機','居住地址','戶籍地址','聯絡人'];
 const wb=XLSX.utils.book_new();
 wb.Workbook={WBProps:{date1904:true}};
 const sheet=XLSX.utils.aoa_to_sheet([headers,['虛構測試','男','測試','測試',1234,43830,'0423456789','0912345678','測試地址','測試地址','虛構聯絡人']]);
 sheet.E2.z='000000'; sheet.F2.z='yyyy-mm-dd';
 XLSX.utils.book_append_sheet(wb,sheet,'合成日期');
 const buffer=XLSX.write(wb,{type:'buffer',bookType:'xlsx'}) as Buffer;
 await page.goto('/');
 await page.locator('#file').setInputFiles({name:'synthetic-date.xlsx',mimeType:'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',buffer});
 await expect(page.getByText('✓ 欄位驗證通過')).toBeVisible();
 await page.getByRole('button',{name:'開始清洗'}).click();
 await expect(page.getByRole('heading',{name:'清洗結果',level:1})).toBeVisible();
 const waitDownload=page.waitForEvent('download');
 await page.getByRole('button',{name:'下載完整 XLSX'}).click();
 const result=await waitDownload;
 const output=XLSX.read(readFileSync((await result.path())!),{type:'buffer',cellNF:true});
 const outSheet=output.Sheets['RapidMiner Data'];
 expect(output.Workbook?.WBProps?.date1904).toBe(true);
 expect(outSheet.I2.z).toBe('000000');
 expect(outSheet.K2.z).toBe('yyyy-mm-dd');
 expect(outSheet.L2.z).toBe('yyyy-mm-dd');
 expect(XLSX.SSF.format(outSheet.K2.z,outSheet.K2.v,{date1904:true})).toBe('2024-01-01');
});

test('超過 25 MiB 的檔案立即拒絕且可恢復', async ({page}) => {
 await page.goto('/');
 await page.locator('#file').setInputFiles({name:'synthetic-oversized.xlsx',mimeType:'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',buffer:Buffer.alloc(25*1024*1024+1)});
 await expect(page.getByRole('alert')).toContainText('超過 25 MB 上限');
 await page.locator('#file').setInputFiles(fixture);
 await expect(page.getByText('✓ 欄位驗證通過')).toBeVisible();
});

test('session 被拒絕時會終止 Worker、清除畫面資料並導回登入', async ({page, syntheticAuthState}) => {
 await page.addInitScript(() => {
   const terminate = Worker.prototype.terminate;
   Worker.prototype.terminate = function() {
     const count = Number(sessionStorage.getItem('__terminatedWorkers') ?? '0');
     sessionStorage.setItem('__terminatedWorkers', String(count + 1));
     return terminate.call(this);
   };
 });
 await page.goto('/');
 await page.locator('#file').setInputFiles(fixture);
 await expect(page.getByText('✓ 欄位驗證通過')).toBeVisible();
 await page.getByRole('button', {name:'開始清洗'}).click();
 await expect(page.getByRole('heading', {name:'清洗結果',level:1})).toBeVisible();
 await expect(page.getByText('測試甲', {exact:false}).first()).toBeVisible();

 syntheticAuthState.authenticated = false;
 await page.evaluate(() => document.dispatchEvent(new Event('visibilitychange')));

 await expect(page).toHaveURL(/\/auth\/login$/);
 await expect(page.getByRole('heading', {name:'登入系統'})).toBeVisible();
 expect(await page.evaluate(() => Number(sessionStorage.getItem('__terminatedWorkers') ?? '0'))).toBeGreaterThan(0);
 await expect(page.getByText('測試甲', {exact:false})).toHaveCount(0);
});

test('變更與異常篩選跨模式一致，分頁不遺失資料列', async ({page}) => {
 const headers=['個案姓名','性別','區別','里別','身分證字號','出生日期','連絡電話','手機','居住地址','戶籍地址','聯絡人'];
 const rows=Array.from({length:23},(_,i)=>[`虛構個案${String(i).padStart(2,'0')}`,null,null,null,null,null,'04-23456789',i===0?'000':'0912345678',null,null,i===1?'123456':null]);
 const book=XLSX.utils.book_new();XLSX.utils.book_append_sheet(book,XLSX.utils.aoa_to_sheet([headers,...rows]),'合成');
 const buffer=XLSX.write(book,{type:'buffer',bookType:'xlsx'}) as Buffer;
 await page.goto('/');
 await page.locator('#file').setInputFiles({name:'synthetic-pages.xlsx',mimeType:'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',buffer});
 await expect(page.getByText('✓ 欄位驗證通過')).toBeVisible();
 await page.getByRole('button',{name:'開始清洗'}).click();
 await expect(page.getByRole('heading',{name:'清洗結果',level:1})).toBeVisible();
 await expect(page.getByText('共 23 筆')).toBeVisible();
 await expect(page.getByText('虛構個案00').first()).toBeVisible();
 await page.getByRole('button',{name:'下一頁'}).click();
 await expect(page.getByText('虛構個案22').first()).toBeVisible();
 await page.getByRole('button',{name:'資料品質報告'}).click();
 await page.getByRole('button',{name:/檢視電話清空或未擷取 · 2 筆/}).click();
 await expect(page.locator('article')).toHaveCount(2);
 await expect(page.locator('article').first()).toContainText('Excel 第 2 列');
 await expect(page.locator('article').last()).toContainText('Excel 第 3 列');
 await page.getByRole('button',{name:/返回原篩選/}).click();
 await expect(page.locator('article').last()).toContainText('Excel 第 24 列');
 await page.getByLabel('僅顯示變更資料').check();
 await expect(page.getByText('共 2 筆')).toBeVisible();
 await expect(page.getByText('虛構個案00').first()).toBeVisible();
 await page.getByRole('button',{name:'原始資料',exact:true}).click();
 await expect(page.getByText('共 2 筆')).toBeVisible();
 await expect(page.getByText('虛構個案00').first()).toBeVisible();
 await page.getByLabel('異常資料').check();
 await expect(page.getByText('共 2 筆')).toBeVisible();
 await expect(page.getByText('虛構個案00').first()).toBeVisible();
 await expect(page.getByText('虛構個案01').first()).toBeVisible();
 await page.getByRole('button',{name:'清洗資料',exact:true}).click();
 await expect(page.getByText('共 2 筆')).toBeVisible();
 await expect(page.getByText('虛構個案00').first()).toBeVisible();
});

test('Worker 對未知命令及不支援的預覽模式回報錯誤且不洩漏資料', async ({page}) => {
 await page.addInitScript(() => {
  const original=Worker.prototype.postMessage as (this: Worker, message: unknown, transfer?: Transferable[]) => void;
  (window as any).__invalidResponses=[];
  (Worker.prototype as unknown as {postMessage: (message: unknown, transfer?: Transferable[]) => void}).postMessage=function(message: unknown, transfer?: Transferable[]) {
   const request=message as {type?:string;jobId?:string};
   if(request.type==='LOAD_FILE') {
    (this as Worker).addEventListener('message', (event: MessageEvent)=>{
     if(event.data?.type==='FILE_LOADED') {
      original.call(this as Worker,{type:'GET_PREVIEW',requestId:'invalid-mode',jobId:request.jobId,page:0,pageSize:20,mode:'unsupported'});
      original.call(this as Worker,{type:'UNKNOWN_COMMAND',requestId:'invalid-command',jobId:request.jobId});
     }
     if(['invalid-mode','invalid-command'].includes(event.data?.requestId)) (window as any).__invalidResponses.push(event.data);
    });
   }
   original.call(this as Worker,message,transfer ?? []);
  };
 });
 await page.goto('/');
 await page.locator('#file').setInputFiles(fixture);
 await expect(page.getByText('✓ 欄位驗證通過')).toBeVisible();
 await expect.poll(()=>page.evaluate(()=>(window as any).__invalidResponses.length)).toBe(2);
 const responses=await page.evaluate(()=>(window as any).__invalidResponses);
 expect(responses.map((r:{type:string})=>r.type)).toEqual(['ERROR','ERROR']);
 expect(JSON.stringify(responses)).not.toContain('測試甲');
});

test('額外聯絡人欄位不影響品質報告匯出', async ({page}) => {
 const headers = ['個案姓名','性別','區別','里別','身分證字號','出生日期','連絡電話','手機','居住地址','戶籍地址','聯絡人','聯絡人姓名','聯絡人電話'];
 const workbook = XLSX.utils.book_new();
 const worksheet = XLSX.utils.aoa_to_sheet([
  headers,
  ['','','','','','','','','','','虛構甲-0912345678','虛構甲','0912345678'],
 ]);
 XLSX.utils.book_append_sheet(workbook, worksheet, '虛構資料');
 const buffer = XLSX.write(workbook, {type:'buffer', bookType:'xlsx'});
 await page.goto('/');
 await page.locator('#file').setInputFiles({name:'synthetic-extra.xlsx',mimeType:'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',buffer});
 await expect(page.getByText('✓ 欄位驗證通過')).toBeVisible();
 await page.getByRole('button',{name:'開始清洗'}).click();
 await expect(page.getByRole('button',{name:'差異摘要'})).toHaveClass(/active/);
 await page.getByRole('button',{name:'完整資料／差異比較'}).click();
 await expect(page.locator('td.changed-cell')).toHaveCount(4);
 await page.getByLabel('僅顯示變更資料').check();
 await expect(page.locator('td.changed-cell')).toHaveCount(4);
 await page.getByRole('button',{name:'資料品質報告'}).click();
 const download = page.waitForEvent('download');
 await page.getByRole('button',{name:'下載統計報告'}).click();
 const report = JSON.parse(readFileSync((await (await download).path())!,'utf8'));
 expect(report.changedRows).toBe(1);
 expect(report.changedCells).toBe(4);
 expect(report.changedColumns).toEqual(expect.arrayContaining(['Extracted_聯絡人姓名','Clean_聯絡人姓名','Extracted_聯絡人電話','Clean_聯絡人電話']));
 expect(JSON.stringify(report)).not.toContain('虛構甲');
});

test('數值與布林電話及聯絡人以虛構檔案清洗後可下載', async ({page}) => {
 await page.goto('/');
 for (const [name, checks] of [
  ['synthetic-phone-input.xlsx', {M2:423456789,N2:'04-23456789',O2:912345678,P2:'0912345678'}],
  ['synthetic-numeric-input.xlsx', {U2:912345678,V2:'912345678',W2:'912345678',X2:'912345678',Y2:'0912345678'}],
  ['synthetic-boolean-both-input.xlsx', {M2:true,N2:null,O2:true,P2:null,U2:true,V2:'true',W2:'true',X2:null,Y2:null,M3:false,N3:null,O3:false,P3:null,U3:false,V3:'false',W3:'false',X3:null,Y3:null}],
 ] as const) {
  await page.locator('#file').setInputFiles(fileURLToPath(new URL(`../fixtures/${name}`, import.meta.url)));
  await expect(page.getByText('✓ 欄位驗證通過')).toBeVisible();
  await page.getByRole('button',{name:'開始清洗'}).click();
  const download = page.waitForEvent('download');
  await page.getByRole('button',{name:'下載完整 XLSX'}).click();
  const book = XLSX.read(readFileSync((await (await download).path())!), {type:'buffer'});
  const sheet = book.Sheets['RapidMiner Data'];
  for (const [address, value] of Object.entries(checks)) expect(sheet[address]?.v ?? null, address).toBe(value);
  page.once('dialog',dialog=>dialog.accept());
 await page.getByRole('button',{name:'清除本次資料'}).click();
 }
});

test('清洗規則頁顯示來源、欄位範圍與虛構範例', async ({page}) => {
 await page.goto('/');
 await page.getByRole('button',{name:'清洗規則'}).click();
 await expect(page.getByText('rapidminer-v2.0.0',{exact:false}).first()).toBeVisible();
 await expect(page.getByRole('heading',{name:'清洗範例'})).toBeVisible();
 await expect(page.getByRole('cell',{name:'04-23456789#12'})).toBeVisible();
 await page.getByRole('button',{name:'算子與技術對照',exact:true}).click();
 await page.getByRole('button',{name:'算子對照',exact:true}).click();
 await expect(page.getByRole('columnheader',{name:'欄位範圍'})).toBeVisible();
 await expect(page.locator('.rules tbody tr').nth(2).locator('td').first().getByText('03 - 清除換行與 Tab',{exact:true})).toBeVisible();
 await page.getByRole('button',{name:'關於系統'}).click();
 for (const name of ['更新紀錄','系統架構','隱私與資料處理']) {
  await expect(page.getByRole('heading',{name})).toBeVisible();
 }
 await expect(page.locator('main')).not.toContainText(/Access/i);
 await page.getByRole('button',{name:'資料清洗'}).click();
 await expect(page.locator('#file')).toBeAttached();
});

test('聯絡人擷取清空會反映於異常篩選與品質報告', async ({page}) => {
 const headers = ['個案姓名','性別','區別','里別','身分證字號','出生日期','連絡電話','手機','居住地址','戶籍地址','聯絡人'];
 const book = XLSX.utils.book_new();
 XLSX.utils.book_append_sheet(book, XLSX.utils.aoa_to_sheet([headers,['虛構甲',null,null,null,null,null,null,null,null,null,'聯絡人姓名'],['虛構乙',null,null,null,null,null,null,null,null,null,'聯絡人-0912345678']]), '虛構');
 const buffer = XLSX.write(book,{type:'buffer',bookType:'xlsx'});
 await page.goto('/');
 await page.locator('#file').setInputFiles({name:'synthetic-contact.xlsx',mimeType:'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',buffer});
 await expect(page.getByText('✓ 欄位驗證通過')).toBeVisible();
 await page.getByRole('button',{name:'開始清洗'}).click();
 await expect(page.getByRole('heading',{name:'清洗結果',level:1})).toBeVisible();
 await page.getByLabel('異常資料').check();
 await expect(page.getByText('共 1 筆')).toBeVisible();
 await page.getByRole('button',{name:'資料品質報告'}).click();
 const download = page.waitForEvent('download');
 await page.getByRole('button',{name:'下載統計報告'}).click();
 const report = JSON.parse(readFileSync((await (await download).path())!,'utf8'));
 expect(report.invalidPhoneCleared).toBe(1);
 expect(report.invalidPhoneClearedDefinition).toContain('原始聯絡人文字可能本來就沒有電話');
});

function missingGenderFile(rows: number, omitPhone = false) {
 const headers = ['個案姓名','區別','里別','身分證字號','出生日期','連絡電話','手機','居住地址','戶籍地址','聯絡人'];
 if (omitPhone) headers.splice(headers.indexOf('手機'), 1);
 const values = Array.from({length:rows},(_,i)=>[
  '虛構' + (i+1), ...['測試區','測試里','合成代碼'].map(v=>({t:'s',f:'"'+v+'"',v})),
  null, '423456789', ...(omitPhone?[]:['912345678']), '虛構１２號', null, null,
 ]);
 const book = XLSX.utils.book_new();
 XLSX.utils.book_append_sheet(book, XLSX.utils.aoa_to_sheet([headers,...values]),'虛構');
 return {name:'without-gender.xlsx',mimeType:'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  buffer:XLSX.write(book,{type:'buffer',bookType:'xlsx',compression:true}) as Buffer};
}

test('25,758 個公式且缺性別時須確認留空，下載保留所有列和 25 欄，報告正確區分來源與輸出', async ({page})=>{
 test.setTimeout(60000);
 const count = 8586;
 await page.goto('/');
 await page.locator('#file').setInputFiles(missingGenderFile(count));
 const choice = page.getByRole('checkbox',{name:'本次將性別留空並繼續'});
 const start = page.getByRole('button',{name:'開始清洗'});
 await expect(page.getByText('缺少必要欄位：性別')).toBeVisible({timeout:15000});
 await expect(page.getByText(/25,758 個公式儲存格/)).toBeVisible();
 await expect(page.getByText(/欄位驗證中或尚未通過/)).toHaveCount(0);
 await expect(choice).not.toBeChecked();
 await expect(start).toBeDisabled();
 await choice.check();
 await expect(start).toBeEnabled();
 await choice.uncheck();
 await expect(start).toBeDisabled();
 await choice.check();
 await start.click();
 await expect(page.getByText(/本次輸出的「性別」和「Clean_性別」均已留空/)).toBeVisible({timeout:15000});
 await page.getByRole('button',{name:'原始資料',exact:true}).click();
 await expect(page.getByRole('columnheader')).toHaveCount(10);
 await expect(page.getByRole('columnheader',{name:'性別'})).toHaveCount(0);
 const download = page.waitForEvent('download');
 await page.getByRole('button',{name:'下載完整 XLSX'}).click();
 const book = XLSX.read(readFileSync((await (await download).path())!),{type:'buffer'});
 expect(book.SheetNames).toEqual(['RapidMiner Data']);
 const sheet = book.Sheets['RapidMiner Data'];
 expect(sheet['!ref']).toBe('A1:Y8587');
 expect([sheet.C1.v, sheet.D1.v]).toEqual(['性別','Clean_性別']);
 const cells = Object.entries(sheet);
 expect(cells.some(([key,cell])=>/^[CD][0-9]+$/.test(key) && key!=='C1' && key!=='D1' && cell.v!=null)).toBe(false);
 expect(cells.some(([,cell])=>cell?.f!=null || cell?.F!=null)).toBe(false);
 expect(Array.from({length:count},(_,i)=>sheet['A'+(i+2)]?.v==='虛構'+(i+1)).every(Boolean)).toBe(true);
 expect([sheet.E2.v,sheet.N2.v,sheet.P2.v,sheet.R2.v]).toEqual(['測試區','04-23456789','0912345678','虛構12號']);
 await page.getByRole('button',{name:'資料品質報告'}).click();
 await expect(page.getByRole('heading',{name:'來源缺少且本次留空的欄位'}).locator('..')).toContainText('性別');
 const reportFile = page.waitForEvent('download');
 await page.getByRole('button',{name:'下載統計報告'}).click();
 const report = JSON.parse(readFileSync((await (await reportFile).path())!,'utf8'));
 expect(report.blankSourceColumns).toEqual(['性別']);
 expect([report.input.columnCount,report.output.columnCount]).toEqual([10,25]);
 expect(report.input.missingByColumn).not.toHaveProperty('性別');
 expect(report.output.missingByColumn.性別).toBe(count);
 expect(report.output.missingByColumn.Clean_性別).toBe(count);
 expect(report.changedColumns).not.toContain('Clean_性別');
});

test('性別留空只適用本次，其他缺欄仍明確阻擋並能重新選檔', async ({page})=>{
 await page.setViewportSize({width:390,height:844});
 await page.goto('/');
 const file = page.locator('#file');
 const choice = page.getByRole('checkbox',{name:'本次將性別留空並繼續'});
 const start = page.getByRole('button',{name:'開始清洗'});
 await file.setInputFiles(missingGenderFile(1));
 await choice.check();
 await expect(start).toBeEnabled();
 page.once('dialog',dialog=>dialog.accept());
 await file.setInputFiles(missingGenderFile(2));
 await expect(page.getByText(/含 6 個公式儲存格/)).toBeVisible();
 await expect(choice).not.toBeChecked();
 await expect(start).toBeDisabled();
 await file.setInputFiles(missingGenderFile(1,true));
 await expect(page.getByRole('alert')).toContainText('缺少必要欄位：性別、手機');
 await expect(choice).toHaveCount(0);
 await expect(start).toBeDisabled();
 await file.setInputFiles(fixture);
 await expect(page.getByText('✓ 欄位驗證通過')).toBeVisible();
 await expect(page.getByRole('alert')).toHaveCount(0);
 await expect(choice).toHaveCount(0);
 await expect(start).toBeEnabled();
});

test('沒有表頭的檔案只顯示驗證錯誤，改選合法檔後才直接預覽',async({page})=>{
 const wb=XLSX.utils.book_new();
 XLSX.utils.book_append_sheet(wb,XLSX.utils.aoa_to_sheet([['合成第一筆','合成代碼'],['合成第二筆','合成代碼二']]),'合成');
 await page.goto('/');
 await page.locator('#file').setInputFiles({name:'no-header.xlsx',mimeType:'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',buffer:XLSX.write(wb,{type:'buffer',bookType:'xlsx'})});
 await expect(page.getByRole('alert')).toContainText('缺少必要欄位');
 await expect(page.getByRole('table')).toHaveCount(0);
 await expect(page.getByText('合成第一筆')).toHaveCount(0);
 await page.locator('#file').setInputFiles(fixture);
 await expect(page.getByRole('cell',{name:/測試甲/}).first()).toBeVisible();
 await page.getByRole('button',{name:'清洗規則'}).click();
 await page.getByRole('button',{name:'算子與技術對照',exact:true}).click();
 await page.getByRole('button',{name:'算子對照',exact:true}).click();
 await expect(page.locator('table').last().locator('tbody tr')).toHaveCount(44);
});

for(const [width,height] of [[1366,768],[390,844],[320,675]]){
 test('主要操作與換檔保護 '+width,async({page})=>{
  await page.setViewportSize({width,height});
  await page.goto('/');
  async function visible(name:string){
   const button=page.getByRole('button',{name,exact:true});
   await expect(button).toBeVisible();
   const bounds=await button.boundingBox();
   const bottom=bounds!.y+bounds!.height;
   console.log(width,name,Math.ceil(bottom));
   expect(bottom).toBeLessThanOrEqual(height);
   expect(await page.evaluate(()=>document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);
  }
  await visible('選擇檔案');
  await page.locator('#file').setInputFiles(missingGenderFile(31));
  await expect(page.getByText('缺少必要欄位：性別')).toBeVisible();
  await expect(page.locator('h1')).toBeFocused();
  await visible('開始清洗');
  await page.getByLabel('本次將性別留空並繼續').check();
  page.once('dialog',d=>d.dismiss());
  await page.locator('#file').setInputFiles(fixture);
  await expect(page.getByLabel('本次將性別留空並繼續')).toBeChecked();
  await page.getByRole('button',{name:'開始清洗'}).click();
  await expect(page.locator('article')).toHaveCount(20);
  await visible('下載完整 XLSX');
  await expect(page.locator('h1')).toBeFocused();
  page.once('dialog',d=>d.dismiss());
  await page.getByRole('button',{name:'清除本次資料'}).click();
  await expect(page.locator('article')).toHaveCount(20);
  await expect(page.getByRole('button',{name:'清除本次資料'})).toBeFocused();
  await page.getByRole('button',{name:'清洗規則'}).click();
  await page.getByRole('button',{name:'算子與技術對照',exact:true}).click();
 await page.getByRole('button',{name:'算子對照',exact:true}).click();
 await page.getByLabel('搜尋規則').fill('全形數字');
  await expect(page.locator('.rules tbody tr')).toHaveCount(10);
  expect(await page.evaluate(()=>document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);
 });
}

test('手機頁尾翻頁與登入到期提醒',async({page})=>{
 await page.setViewportSize({width:390,height:844});
 await page.route('**/api/auth/session',r=>r.fulfill({json:{authenticated:true,serverNowMs:Date.now(),issuedAt:Math.floor(Date.now()/1000)-1620,expiresAt:Math.floor(Date.now()/1000)+180}}));
 await page.goto('/');
 await expect(page.getByText(/登入即將到期/)).toBeVisible();
 await page.locator('#file').setInputFiles(missingGenderFile(21));
 await page.getByLabel('本次將性別留空並繼續').check();
 await page.getByRole('button',{name:'開始清洗'}).click();
 await page.getByRole('button',{name:'下 20 筆'}).click();
 await expect(page.locator('article')).toHaveCount(1);
 await expect(page.locator('article')).toContainText('Excel 第 22 列');
 await expect(page.getByRole('heading',{name:'逐筆複核'})).toBeInViewport();
 await page.getByRole('button',{name:'回到下載區'}).click();
 await expect(page.getByRole('button',{name:'下載完整 XLSX'})).toBeInViewport();
});
test('一般人員只能在瀏覽器對應欄位，不能開啟維護區',async({page})=>{
 await page.goto('/');
 await expect(page.locator('h1')).toBeVisible();
 await expect(page.getByRole('button',{name:'系統維護'})).toHaveCount(0);
 const b=XLSX.utils.book_new();
 XLSX.utils.book_append_sheet(b,XLSX.utils.aoa_to_sheet([['個案姓名','性別','區別','里別','身分證字號','出生日期','聯絡電話','手機','居住地址','戶籍地址','聯絡人'],['合成甲','','','','','','423456789']]),'合成');
 await page.locator('#file').setInputFiles({name:'合成.xlsx',mimeType:'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',buffer:XLSX.write(b,{type:'buffer',bookType:'xlsx'})});
 await page.getByLabel('對應 連絡電話').selectOption('聯絡電話');
 await page.getByLabel('我已核對來源欄位與目標欄位的意思相同').check();
 await page.getByRole('button',{name:'確認套用'}).click();
 await expect(page.getByText('✓ 欄位驗證通過')).toBeVisible();
 await page.getByRole('button',{name:'開始清洗'}).click();
 await expect(page.locator('article')).toContainText('04-23456789');
});
test('所有欄位齊全時，已選範本也必須明確套用或取消',async({page})=>{
 await page.route('**/api/profiles',r=>r.fulfill({json:[{key:'test',id:9,config:{name:'合成測試用',enabled:true,order:[],excluded:{},aliases:{},optional:[]}}]}));
 await page.goto('/');
 await page.locator('#file').setInputFiles(fixture);
 await page.locator('.mapping summary').click();
 await page.getByRole('button',{name:'讀取已發布範本'}).click();
 await page.getByLabel('使用範本').selectOption('9');
 await expect(page.getByRole('button',{name:'開始清洗'})).toBeDisabled();
 await page.getByRole('button',{name:'取消對應'}).click();
 await expect(page.getByRole('button',{name:'開始清洗'})).toBeEnabled();
});

test('頁首保留本機處理、登入狀態和倒數，不顯示驗證提示', async ({page}) => {
 await page.goto('/');
 await expect(page.locator('.notice')).toHaveText('● 瀏覽器本機處理');
 await expect(page.locator('.account bdi')).toHaveText('已登入');
 await expect(page.getByRole('timer')).toContainText('剩餘');
});

test('規則手冊可檢索 44 項、展開語法、檢查連線並自查維護步驟',async({page})=>{
 await page.goto('/');
 await page.getByRole('button',{name:'清洗規則'}).click();
 await page.getByRole('button',{name:'算子與技術對照',exact:true}).click();
 await page.getByRole('button',{name:'算子對照',exact:true}).click();
 const rows=page.locator('.rules tbody tr');
 await expect(rows).toHaveCount(44);
 await expect(page.locator('.operator > summary').filter({hasText:'正規表示式'})).toHaveCount(36);
 await page.getByText('維護與驗證指南',{exact:true}).click();
 await expect(page.getByText('管理員操作順序')).toBeVisible();
 await page.getByRole('checkbox').first().check();
 await page.getByText('工程改版與 RapidMiner 比對').click();
 await expect(page.getByText(/舊範本按執行序號/)).toBeVisible();
 await page.getByText('語法速查與來源版本').click();
 await expect(page.getByText(/來源 SHA-256/)).toBeVisible();
 await page.getByLabel('搜尋規則').fill('R15');
 await expect(rows).toHaveCount(1);
 await rows.locator('.operator > summary').click();
 await expect(rows).toContainText('04-23456789轉12');
 await rows.getByText('原始參數與連線').click();
 await expect(rows.getByText(/example set output → 18/)).toBeVisible();
 await page.setViewportSize({width:320,height:800});
 expect(await page.evaluate(()=>document.documentElement.scrollWidth)).toBeLessThanOrEqual(320);
 await page.getByLabel('搜尋規則').fill('沒有這個算子');
 await expect(page.getByText(/找不到符合的算子/)).toBeVisible();
 await page.getByRole('button',{name:'重設搜尋'}).click();
 await rows.nth(1).locator('.operator > summary').click();
 await expect(rows.nth(1).getByText('Clean_個案姓名 = [個案姓名]')).toBeVisible();
 await rows.nth(40).locator('.operator > summary').click();
 await rows.nth(40).getByText('原始參數與連線').click();
 await expect(rows.nth(40).getByText(/流程結果（result 1）/)).toBeVisible();
 expect(await page.evaluate(()=>document.documentElement.scrollWidth)).toBeLessThanOrEqual(320);
});
