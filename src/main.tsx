import {About} from './about';
import {TraceDialog} from './trace-dialog';
import type {RowTrace} from './row-trace';
import { Rules } from './rule-guide';
import {Maintenance} from './maintenance';
import {MappingForm} from './mapping-form';
import type {Active,Mapping} from './templates';
import {timestamp} from './download';
import React, { useCallback, useEffect, useRef, useState } from 'react';
import { createRoot } from 'react-dom/client';
import './style.css';
import { checkSession, logout as endSession } from './auth-client/session';
import registry from './rmp-rules.json' with { type: 'json' };
import type { QualityReport, ColumnCheck, SchemaValidation, WorkerRequest, WorkerResponse } from './worker-protocol';
import { sourceColumn } from './worker-metrics';

type Page = 'maintenance' | 'clean' | 'results' | 'quality' | 'rules' | 'about';
type Preview = Pick<Extract<WorkerResponse,{type:'PREVIEW_RESULT'}>,'sourceRows'|'reasons'|'headers'|'rows'|'total'|'page'>;
type Loaded = {sheetName: string; rowCount: number; headers: string[]; warnings?: string[]};
type Report = QualityReport;
type WithoutEnvelope<T> = T extends WorkerRequest ? Omit<T, 'requestId' | 'jobId'> : never;
type WorkerCommand = WithoutEnvelope<WorkerRequest>;
const menu: [Page,string][] = [['clean','資料清洗'],['results','清洗結果'],['quality','資料品質報告'],['rules','清洗規則'],['about','關於系統'],['maintenance','系統維護']];
function formatCell(value: unknown) { if (value == null || value === '') return '—'; return String(value); }
function safeQualityReport(report: Record<string,unknown>) {
 const standard = new Set(registry.operators.find(op=>op.class==='order_attributes')?.parameters.attribute_ordering?.split('|') ?? []);
 const result: Record<string,unknown> = {
  changedCellsDefinition: '產生欄位與對應原始欄位逐列比較；聯絡人衍生欄位比較原始聯絡人。',
  invalidPhoneClearedDefinition: '原始連絡電話或手機非空而清洗後為空，及聯絡人電話擷取或最終清洗階段將非空值清空的儲存格數。原始聯絡人文字可能本來就沒有電話。',
 };
 for (const key of ['anomalyRows','extractionMisses','blankSourceColumns','changedRows','changedCells','changedColumns','changedColumnCount','emptyInputRows','removedTrailingRows','generatedAt','rulesVersion','rowRetention','rowRetentionDefinition','durationMs','invalidPhoneCleared']) if (key in report) result[key]=report[key];
 for (const part of ['input','output']) {const item=report[part] as {rowCount?:number;columnCount?:number;missingByColumn?:Record<string,number>} | undefined; if(item) result[part]={rowCount:item.rowCount,columnCount:item.columnCount,missingByColumn:Object.fromEntries(Object.entries(item.missingByColumn??{}).filter(([name])=>standard.has(name)))};}
 const names=new Set(registry.operators.filter(op=>op.class==='replace').map(op=>op.name));
 if(Array.isArray(report.rules)) result.rules=report.rules.filter((r: {name:string})=>names.has(r.name)).map((r: {name:string;hits:number;changes:number})=>({name:r.name,hits:r.hits,changes:r.changes}));
 return result;
}
type View = 'diff'|'original'|'clean'|'all';
type Filters = {mode:View; currentPage:number; changed:boolean; anomaly:boolean};
function App() {
 const [showProfileHelp,setShowProfileHelp]=useState(false);
 const [mappingPending,setMappingPending]=useState(false);
 const [modified,setModified]=useState(false);
 const [saving,setSaving]=useState(false);
 const identity=useRef<string|null>(null);
 const [trace,setTrace]=useState<RowTrace|null>(null);
 const [startField,setStartField]=useState('');
 const traceId=useRef('');
 const [admin,setAdmin]=useState(false);
 const [applied,setApplied]=useState<{profile:Active|null;mapping:Mapping;blank:string[]}|null>(null);
 const [username,setUsername]=useState('');
 const [expires,setExpires]=useState(0);
 const [now,setNow]=useState(()=>performance.now());
 const [notice,setNotice]=useState('');
 const [saved,setSaved]=useState<Filters|null>(null);
 const [count,setCount]=useState(0);
 const heading=useRef<HTMLHeadingElement>(null);
 useEffect(()=>{const timer=setInterval(()=>setNow(performance.now()),1000);return ()=>clearInterval(timer)},[]);

 const [sessionReady,setSessionReady] = useState(false); const [signedIn,setSignedIn] = useState(false);
 const [page,setPage] = useState<Page>('clean'); const [loaded,setLoaded] = useState<Loaded | null>(null); const [preview,setPreview] = useState<Preview | null>(null); const [report,setReport] = useState<Report | null>(null);
 const [fileName,setFileName] = useState(''); const [fileSize,setFileSize] = useState(0); const [error,setError] = useState(''); const [busy,setBusy] = useState(''); const [done,setDone] = useState(false); const [mode,setMode] = useState<View>('diff'); const [currentPage,setCurrentPage] = useState(0); const [changed,setChanged] = useState(false); const [anomaly,setAnomaly] = useState(false);
 const [validation, setValidation] = useState<(SchemaValidation & ColumnCheck) | null>(null);
 const [leaveGenderBlank, setLeaveGenderBlank] = useState(false);
 const valid = validation && (!validation.errors.length || (validation.canLeaveGenderBlank && leaveGenderBlank));
 const worker = useRef<Worker | null>(null); const workerReady = useRef(false); const job = useRef(''); const serial = useRef(0); const activeRequests = useRef(new Map<string,string>()); const latestPreview = useRef(''); const urls = useRef(new Set<string>()); const input = useRef<HTMLInputElement>(null);
 const send = useCallback((command:WorkerCommand, transfer:Transferable[] = []) => { if (!worker.current) return; const requestId = `${++serial.current}`; activeRequests.current.set(requestId,command.type); if(command.type==='GET_TRACE') traceId.current=requestId; if(command.type === 'GET_PREVIEW') latestPreview.current = requestId; const message:WorkerRequest = {...command,requestId,jobId:job.current}; worker.current.postMessage(message,transfer); },[]);
 const reset = useCallback(() => { worker.current?.terminate(); worker.current = null; setTrace(null);setStartField('');traceId.current='';job.current = ''; activeRequests.current.clear(); latestPreview.current = ''; urls.current.forEach(URL.revokeObjectURL); urls.current.clear(); setLoaded(null);setApplied(null);setMappingPending(false);setShowProfileHelp(false); setPreview(null); setReport(null); setFileName(''); setFileSize(0); setError(''); setBusy(''); setValidation(null); setLeaveGenderBlank(false); setDone(false); setMode('diff'); setSaved(null);setCount(0);setNotice('');setPage('clean'); setChanged(false); setAnomaly(false); setCurrentPage(0); if(input.current) input.current.value = ''; },[]);
 const expireSession = useCallback(() => { reset(); setSignedIn(false); window.location.replace('/auth/login'); },[reset]);
 useEffect(() => {
  let active = true; let pending = false; let expiryTimer: number | undefined;
  const verify = async () => {
   if (pending) return;
   pending = true;
   const session = await checkSession();
   pending = false;
   if (!active) return;
   if (!session) { expireSession(); return; }
   const {deadline,username}=session;
   if(identity.current!==null&&identity.current!==username){
    reset();setModified(false);setSaving(false);setError('登入帳號已變更，已清除前一個帳號的資料。');
   }
   identity.current=username;
   setUsername(username);setAdmin(session.admin);
   if(!session.admin)setPage(p=>p==='maintenance'?'clean':p);
   if (expiryTimer !== undefined) window.clearTimeout(expiryTimer);
   expiryTimer = window.setTimeout(expireSession, Math.max(0, deadline - performance.now()));
   setNow(performance.now());setExpires(deadline);setSignedIn(true);
   setSessionReady(true);
  };
  void verify();
  const onVisibility = () => { if (document.visibilityState === 'visible') void verify(); };
  const timer = window.setInterval(() => void verify(), 60_000);
  document.addEventListener('visibilitychange', onVisibility);
  return () => { active = false; window.clearInterval(timer); if (expiryTimer !== undefined) window.clearTimeout(expiryTimer); document.removeEventListener('visibilitychange', onVisibility); };
 },[expireSession]);
 useEffect(() => () => { worker.current?.terminate(); urls.current.forEach(URL.revokeObjectURL); },[]);
 const getPreview = useCallback((p:number,m=mode,c=changed,a=anomaly) => {setPreview(null);send({type:'GET_PREVIEW',page:p,pageSize:20,mode:m==="diff"?"all":m,changedOnly:c,anomalyOnly:a});},[send,mode,changed,anomaly]);
 const onMessage = useCallback((event:MessageEvent<WorkerResponse>) => {
  const msg = event.data; if (msg.type === 'READY') { if (event.currentTarget === worker.current) workerReady.current = true; return; } if ((msg.type === 'PREVIEW_RESULT' || (msg.type === 'ERROR' && !!msg.requestId && activeRequests.current.get(msg.requestId) === 'GET_PREVIEW')) && msg.requestId !== latestPreview.current) { if (msg.requestId) activeRequests.current.delete(msg.requestId); return; } if (msg.jobId !== job.current || (msg.requestId && !activeRequests.current.has(msg.requestId))) return;
  if(msg.type==='CLEANING_COMPLETED')latestPreview.current='';
  const pendingCommand=activeRequests.current.get(msg.requestId);
  if (msg.type !== 'PROGRESS' && msg.requestId) activeRequests.current.delete(msg.requestId);
  if(pendingCommand==='GET_TRACE'&&traceId.current!==msg.requestId)return;
  switch(msg.type) {
   case 'TRACE_RESULT': setTrace(msg);break;
   case 'FILE_LOADED': setLoaded({sheetName:msg.sheetName ?? '',rowCount:msg.rowCount ?? 0,headers:msg.headers ?? [],warnings:msg.warnings ?? []}); setBusy('正在驗證欄位'); send({type:'VALIDATE_SCHEMA'}); break;
   case 'VALIDATION_RESULT':
    setBusy('');
    if (!msg.errors.length) send({type:'GET_PREVIEW',page:0,pageSize:20,mode:'original'});
    setValidation({errors: msg.errors, canLeaveGenderBlank: msg.canLeaveGenderBlank, emptyColumns:msg.emptyColumns, samples:msg.samples});
    break;
   case 'PROGRESS': { const label:Record<string,string> = {read:'正在讀取檔案',validate:'正在驗證欄位',clean:'正在清洗資料',export:'正在產生 XLSX'}; const stage=label[msg.stage ?? ''] ?? '正在處理，請稍候'; setBusy(msg.total ? `${stage}：${msg.completed ?? 0} / ${msg.total}` : stage); break; }
   case 'CLEANING_COMPLETED': setBusy(''); setCount(msg.rowCount);setDone(true); setPage('results'); send({type:'GET_PREVIEW',page:0,pageSize:20,mode:'all'}); send({type:'GET_QUALITY_REPORT'}); break;
   case 'PREVIEW_RESULT': setPreview({sourceRows:msg.sourceRows,reasons:msg.reasons,headers:msg.headers ?? [],rows:msg.rows ?? [],total:msg.total ?? 0,page:msg.page ?? 0}); break;
   case 'QUALITY_REPORT': setReport({...msg.report}); break;
   case 'EXPORT_COMPLETED': if(msg.buffer) { const url=URL.createObjectURL(new Blob([msg.buffer],{type:'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'})); urls.current.add(url); const a=document.createElement('a'); a.href=url; a.download=msg.fileName; a.click(); URL.revokeObjectURL(url); urls.current.delete(url);setNotice('已要求瀏覽器下載，請查看下載清單。'); } setBusy(''); break;
   case 'ERROR': if(pendingCommand==='GET_TRACE'){setError('無法核對這筆結果，請人工確認原始欄位。');break} if(pendingCommand==='VALIDATE_SCHEMA')setApplied(null);setBusy(''); setError(msg.message ?? '處理失敗，請重新選擇檔案。'); break;
  }
 },[fileName,send]);
 async function load(file:File | undefined) {
  if (!file) return; reset(); if (!/\.xlsx$/i.test(file.name)) {setError('請選擇 XLSX 檔案。'); return;} if(file.size > 25*1024*1024) {setError('檔案超過 25 MB 上限。');return;}
  const id=crypto.randomUUID(); job.current=id; setFileName(file.name); setFileSize(file.size); setBusy('正在讀取檔案');
  try { workerReady.current=false; const w = new Worker(new URL('./worker.ts',import.meta.url),{type:'module'}); worker.current=w; w.onmessage=onMessage; w.onerror=() => {if(job.current!==id || worker.current!==w) return; const message=workerReady.current ? '資料處理程序中斷，請清除資料後重新選擇；若仍失敗，請回報使用的瀏覽器及檔案大小。' : '資料處理程序無法啟動。網站可能已更新，請重新整理頁面後再選擇檔案；若仍失敗，請回報使用的瀏覽器。'; reset();setError(message);}; const buffer=await file.arrayBuffer(); if(job.current!==id || worker.current!==w) return; send({type:'LOAD_FILE',buffer,fileName:file.name},[buffer]); } catch {if(job.current!==id) return;setError('無法讀取檔案，請重新選擇。');setBusy('');}
 }
 // Keep handler current for file name and display state.
 useEffect(() => {if(worker.current) worker.current.onmessage=onMessage;},[onMessage]);
 useEffect(()=>{traceId.current='';setTrace(null)},[page,preview])
 const reviewTitle=useRef<HTMLHeadingElement>(null);
 function bottomPage(next:number){
  show({...filters,currentPage:next});
  reviewTitle.current?.focus({preventScroll:true});
  reviewTitle.current?.scrollIntoView({block:'start'});
 }
 const seconds=Math.max(0,Math.ceil((expires-now)/1000));
 const remaining=[Math.floor(seconds/60),seconds%60].map(n=>String(n).padStart(2,'0')).join(':');
 const step=done?2:fileName?1:0;
 const reviewing=page==='results';
 useEffect(()=>{
  if(sessionReady) {heading.current?.focus({preventScroll:true});window.scrollTo(0,0)}
 },[page,validation,sessionReady,step,error]);
 const filters={mode,currentPage,changed,anomaly};
 function show(next:Filters){
  setMode(next.mode);setCurrentPage(next.currentPage);setChanged(next.changed);setAnomaly(next.anomaly);
  getPreview(next.currentPage,next.mode,next.changed,next.anomaly);
  setPage('results');
 }
 function replace(file?:File){
  if(!file || busy||page==='maintenance')return;
  if(expires<=performance.now()){expireSession();return}
  if((valid||done)&&!window.confirm('換檔將清除目前的資料和結果，確定要換檔嗎？'))return;
  if(expires<=performance.now()){expireSession();return}
  void load(file);
  if(showProfileHelp)setShowProfileHelp(true);
 }
 function leaveSettings(){
  return !saving&&(!modified||window.confirm('離開將放棄尚未儲存的範本變更，確定離開嗎？'));
 }
 function usePublished(){
  if(!leaveSettings())return;
  if(done||applied){
   if(!window.confirm('改用新範本需重新選檔，將清除目前檔案與結果。若尚未下載，請先取消並回到清洗結果。確定要繼續嗎？'))return;
   reset();
  }
  setShowProfileHelp(true);
  setPage('clean');
 }
 function clear(){
  if(busy||window.confirm('確定清除本次資料？尚未下載的結果將無法復原。'))reset();
 }
 function downloadReport(){
  if(!report)return;
  const blob=new Blob([JSON.stringify(safeQualityReport({...report}),null,2)],{type:'application/json'});
  const url=URL.createObjectURL(blob);
  urls.current.add(url);
  const a=document.createElement('a');a.href=url;a.download=`quality-report_${timestamp()}.json`;a.click();
  URL.revokeObjectURL(url);urls.current.delete(url);
 }
 if(!sessionReady||!signedIn)return <main className="session-wait" aria-live="polite">正在確認登入狀態…</main>;
 return <div onDragOver={e=>e.preventDefault()} onDrop={e=>{e.preventDefault();if(page==='clean'||reviewing)replace(e.dataTransfer.files[0])}}>
  <header><div className="bar">
   <strong><i>✓</i> 個案資料清洗系統</strong>
   <div className="account"><bdi title={username}>{username||'已登入'}</bdi><span role="timer" className={seconds<=300?'soon':''}>剩餘 {remaining}</span></div>
   <nav>{admin&&<button disabled={!!busy} onClick={()=>setPage('maintenance')}>系統維護</button>}<button disabled={saving} onClick={()=>{if(leaveSettings()){setStartField('');setPage('rules')}}}>清洗規則</button><button disabled={saving} onClick={()=>leaveSettings()&&setPage('about')}>關於系統</button>
   <button disabled={saving} onClick={async()=>{if(!leaveSettings())return;reset();try{await endSession()}catch{setError('登出服務暫時無法使用，本次資料已清除，請稍後再試。')}}}>登出</button></nav>
  </div></header>
  <main>
   {page!=='maintenance'&&<div className="line notice"><span>● 瀏覽器本機處理</span></div>}
   {expires-now<=300000&&<p className="warning" role="status">登入即將到期，約剩 {Math.max(1,Math.ceil((expires-now)/60000))} 分鐘。到期會清除本次資料，請儘快下載。</p>}
   {page==='clean'||reviewing?<ol>{['選擇檔案','確認欄位','檢視與下載'].map((label,i)=><li key={label} aria-current={step===i?'step':undefined} className={step>=i?'on':''}><b>{step>i?'✓':i+1}</b>{label}</li>)}</ol>:
    <button className="link" disabled={saving} onClick={()=>leaveSettings()&&setPage(done?'results':'clean')}>← {done?'清洗結果':'資料清洗'}</button>}
   <div className="line title">
    <div><h1 tabIndex={-1} ref={heading}>{menu.find(([key])=>key===page)?.[1]}</h1>
     {reviewing&&<small>{fileName} · 完整匯出 {count} 筆，含個人資料，不受篩選影響</small>}
    </div>
    {reviewing&&<button className="button" disabled={!!busy} onClick={()=>{setNotice('');setError('');setBusy('正在產生 XLSX');send({type:'EXPORT_XLSX'})}}>下載完整 XLSX</button>}
    {page==='quality'&&report&&<button className="button" onClick={downloadReport}>下載統計報告</button>}
   </div>
   <input hidden ref={input} id="file" type="file" accept=".xlsx" onChange={e=>{replace(e.target.files?.[0]);e.target.value=''}}/>
   {error&&<div className="error" role="alert">{error}</div>}
   {busy&&<div className="line panel"><span role="status">{busy}…</span><button onClick={clear}>中止並清除</button></div>}
   {admin&&page==='maintenance'&&<Maintenance modified={setModified} saving={setSaving} onUse={usePublished}/>}
   {applied&&(page==='clean'||reviewing||page==='quality')&&<div className="import-info">
    <strong>{applied.profile?applied.profile.config.name+' · v'+applied.profile.id:'本次欄位對應'}</strong>
    {Object.entries(applied.mapping).map(([target,source])=><span key={target}>　{source} → {target}</span>)}
    {applied.blank.length>0&&<p>已確認留空：{applied.blank.join('、')}</p>}
   </div>}
   {page==='clean'&&<section className="panel">
    {showProfileHelp&&!applied&&<div role="status" className="import-info"><strong>使用剛發布的範本</strong><p>{!fileName?'先選擇 Excel。':''}展開「欄位對應與已發布範本」，按「讀取已發布範本」，選擇發布的版本並確認套用。</p></div>}
    {!fileName?<><div className="dropzone">
     <svg width="48" height="48" viewBox="0 0 48 48" fill="none" stroke="currentColor" strokeWidth="2.5" aria-hidden="true"><path d="M11 4H29L39 14V42H11Z M29 4V14H39 M17 26L24 19L31 26M24 19V36"/></svg>
     <h2>拖放 Excel 檔案至此</h2><small>僅限 XLSX · 上限 25 MB · 讀取第一張工作表</small>
     <button className="button" onClick={()=>input.current?.click()}>選擇檔案</button>
    </div><p>檔案只在這台裝置處理。預覽會直接顯示個人資料，請留意周遭環境。</p>
    <details><summary>檔案格式與欄位要求</summary>
    <p>第一列請填寫欄名，順序不限。標準欄位為個案姓名、性別、區別、里別、身分證字號、出生日期、連絡電話、手機、居住地址、戶籍地址、聯絡人。原始流程只允許缺少性別時直接確認留空。其他缺欄可對應同義欄位，或選用允許該欄留空的已發布範本。個案姓名必須提供。</p>
    <p>移除尾端全空白列，保留其餘資料和額外欄位。公式只讀取儲存的結果，請先重算並儲存。含超連結、巨集、外部連結、內嵌物件或首張表含合併儲存格的檔案無法匯入。</p></details></>:
    <><div className="line"><div><strong>{fileName}</strong><small>{(fileSize/1048576).toFixed(2)} MB {loaded&&`· ${loaded.sheetName} · ${loaded.rowCount} 列 · ${loaded.headers.length} 欄`}</small></div>
     <button disabled={!!busy} onClick={()=>input.current?.click()}>重新選檔</button></div>
     {validation&&(!validation.errors.length?<p className="ok" role="status">✓ 欄位驗證通過</p>:validation.canLeaveGenderBlank?
      <div className="gender-choice"><strong>缺少必要欄位：性別</strong><p id="gender">「性別」與「Clean_性別」將全部留空，不推測性別。</p>
      <label><input type="checkbox" aria-describedby="gender" checked={leaveGenderBlank} disabled={!!busy} onChange={e=>{
       setLeaveGenderBlank(e.target.checked);
       if(e.target.checked)getPreview(0,'original');
       else{latestPreview.current='';setPreview(null)}
      }}/>本次將性別留空並繼續</label></div>:
      mappingPending||applied?<p role="status" className="import-info">{applied?'正在核對欄位設定…':'請核對下方設定，確認套用後才能開始清洗。'}</p>:
      <div className="error" role="alert"><strong>欄位驗證未通過</strong>{validation.errors.map(issue=><div key={issue}>{issue}</div>)}{validation.errors.some(issue=>issue.includes('覆寫'))&&'請改選未清洗的原始檔案。'}</div>)}
     {loaded&&validation&&validation.emptyColumns.length>0&&<aside className="warning empty-columns" aria-label="整欄空白提醒">
      <strong>{validation.emptyColumns.join('、')}　{loaded.rowCount}/{loaded.rowCount} 筆空白</strong>
      <span>請確認是否漏匯，若要留空可繼續。</span>
     </aside>}
     {loaded&&validation&&!applied&&<MappingForm samples={validation.samples} rowCount={loaded.rowCount} reselect={()=>input.current?.click()} pending={setMappingPending} headers={loaded.headers} disabled={!!busy} apply={apply=>{
      setPreview(null);latestPreview.current='';setError('');setLeaveGenderBlank(false);setBusy('正在核對欄位');
      setApplied(apply);send({type:'VALIDATE_SCHEMA',apply});
     }}/>}
     {validation&&<button className="button"  disabled={!valid||!!busy||mappingPending} onClick={()=>{setError('');setBusy('正在清洗資料');send({type:'START_CLEANING',leaveGenderBlank})}}>開始清洗</button>}
     {!!loaded?.warnings?.length&&<div className="import-info"><strong>匯入提醒（不影響欄位驗證）</strong>{loaded.warnings.map(w=><p key={w}>{w}</p>)}</div>}
     {valid&&preview&&<><h2>原始資料預覽</h2><DataTable preview={preview}/></>}
    </>}
   </section>}
   {reviewing&&<>
    {notice&&<p role="status">{notice}</p>}
    {leaveGenderBlank&&<p>來源缺少「性別」，本次輸出的「性別」和「Clean_性別」均已留空。</p>}
    {report&&<Summary report={report}/>}
    <section className="panel">
     <div className="line"><h2 ref={reviewTitle} tabIndex={-1}>逐筆複核</h2><button disabled={!report} onClick={()=>setPage('quality')}>資料品質報告</button></div>
     {saved&&<button className="link" onClick={()=>{show(saved);setSaved(null)}}>← 返回原篩選與頁碼</button>}
     <div className="tabs">{([['diff','差異摘要'],['original','原始資料'],['clean','清洗資料'],['all','完整資料／差異比較']] as const).map(([key,label])=>
      <button key={key} aria-pressed={mode===key} className={mode===key?'active':''} onClick={()=>show({...filters,currentPage:0,mode:key})}>{label}</button>)}</div>
     <div className="filters"><label><input type="checkbox" checked={changed} onChange={e=>show({...filters,currentPage:0,changed:e.target.checked})}/>僅顯示變更資料</label>
     <label><input type="checkbox" checked={anomaly} onChange={e=>show({...filters,currentPage:0,anomaly:e.target.checked})}/>異常資料（電話清空或未擷取）</label></div>
     {mode==='all'&&<small>黃色標示與來源不同的產生欄位。</small>}
     {mode==='original'&&<small>原始資料含移除前的尾端空白列。</small>}
     {preview?<><div className="pager"><button disabled={!currentPage} onClick={()=>show({...filters,currentPage:currentPage-1})}>上一頁</button>
      <span role="status">第 {currentPage+1} 頁，共 {preview.total} 筆</span>
      <button disabled={(currentPage+1)*20>=preview.total} onClick={()=>show({...filters,currentPage:currentPage+1})}>下一頁</button></div>
      {!preview.total?<p>沒有符合條件的資料。</p>:mode==='diff'?<Differences preview={preview} explain={(sourceRow,field)=>send({type:"GET_TRACE",sourceRow,field})}/>:<DataTable preview={preview} highlightDiff={mode==='all'}/>}{mode==='diff'&&preview.total>20&&<div className="pager">
       <button disabled={!currentPage} onClick={()=>bottomPage(currentPage-1)}>上 20 筆</button>
       <button onClick={()=>{heading.current?.focus();window.scrollTo(0,0)}}>回到下載區</button>
       <button disabled={(currentPage+1)*20>=preview.total} onClick={()=>bottomPage(currentPage+1)}>下 20 筆</button>
      </div>}
     </>:<p>正在讀取預覽…</p>}
    </section>
   </>}
   {page==='quality'&&report&&<Quality report={report} review={()=>{if(!saved)setSaved(filters);show({mode:'diff',currentPage:0,changed:false,anomaly:true})}}/>}
   {trace&&page==='results'&&<TraceDialog trace={trace} close={()=>setTrace(null)} learn={field=>{setTrace(null);setStartField(field);setPage('rules')}}/>}
   {page==='rules'&&<Rules key={startField} applied={applied?.profile??null} startField={startField}/>}
   {page==='about'&&<About/>}
   <footer className="line"><small>v1.6.1 · {registry.version}</small><a className="repo" href="https://github.com/anclrevv/case-data-cleaning" target="_blank" rel="noopener noreferrer" referrerPolicy="no-referrer">GitHub 原始碼 ↗</a>{fileName&&!busy&&page!=='maintenance'&&<button className="danger" onClick={clear}>{done?'清除本次資料':'清除資料'}</button>}</footer>
  </main>
 </div>
}
function Summary({report:r}:{report:Report}){
 return <div className="stats">{[['來源資料列',r.input.rowCount],['移除的尾端全空白列',r.removedTrailingRows],['輸出資料列',r.output.rowCount],['實際變更資料列',r.changedRows]].map(([label,n])=><div key={label}><h3>{label}</h3><strong>{n}</strong></div>)}</div>
}
function Quality({report:r,review}:{report:Report;review:()=>void}){
 return <>
  <Summary report={r}/>
  <section className="panel">
   <div className="line"><h2>電話複核</h2><button onClick={review}>檢視電話清空或未擷取 · {r.anomalyRows} 筆</button></div>
   <p>連絡電話、手機或已擷取的聯絡人電話清空 {r.invalidPhoneCleared-r.extractionMisses} 格。聯絡人未擷取到電話 {r.extractionMisses} 格，可能原本只有姓名。相同列僅計一筆。</p>
   <h3>實際變更欄位數</h3><p>{r.changedColumnCount} 欄，共 {r.changedCells} 格。逐格比對產生欄與來源，聯絡人衍生欄均對照原始聯絡人。</p>
   {!!r.blankSourceColumns.length&&<div><h3>來源缺少且本次留空的欄位</h3>{r.blankSourceColumns.join('、')}</div>}
   <p>欄數 {r.input.columnCount} → {r.output.columnCount} · 原始全空白列 {r.emptyInputRows} · 保留率（輸出 ÷ 來源）{r.rowRetention===null?'不適用':(r.rowRetention*100).toFixed(2)+'%'}</p>
   <details><summary>各欄空白值與變更欄位</summary><p>變更欄位：{r.changedColumns.join('、')||'無'}</p>
    <table><thead><tr><th>欄位</th><th>清洗前</th><th>清洗後</th></tr></thead><tbody>{Object.keys(r.output.missingByColumn).map(k=><tr key={k}><td>{k}</td><td>{Object.hasOwn(r.input.missingByColumn,k)?r.input.missingByColumn[k]:'無此欄'}</td><td>{r.output.missingByColumn[k]}</td></tr>)}</tbody></table></details>
   <details><summary>各規則統計 · {r.rules.length} 條</summary><table><thead><tr><th>規則</th><th>命中次數</th><th>實際變更次數</th></tr></thead><tbody>{r.rules.map(x=><tr key={x.name}><td>{x.name}</td><td>{x.hits}</td><td>{x.changes}</td></tr>)}</tbody></table></details>
   <p>引擎耗時 {r.durationMs.toFixed(1)} 毫秒，不含讀寫與品質分析。統計下載僅含標準欄位及彙總數據（JSON）。</p>
  </section></>
}
function Differences({preview:p,explain}:{preview:Preview;explain:(row:number,field:string)=>void}){
 return <div>{p.rows.map((row,i)=>{
  const read=(name:string)=>row[name];
  const changes=p.headers.flatMap(key=>{
   if(!/^(Clean|Extracted)_/.test(key))return [];
   const source=sourceColumn(key,p.headers);
   if(!source)return [];
   const before=read(source)??null,after=read(key)??null;
   if(before===after)return [];
   return [<div className="delta" key={key}><strong>{key.replace('Clean_','').replace('Extracted_','擷取 · ')}</strong>
    <span>原始　{before==null||before===''?'（原本空白）':String(before)}</span>
    <span>清洗　{after==null||after===''?'（已清空）':String(after)}</span><button className="link" aria-label={'查看原因 · 第 '+p.sourceRows[i]+' 列 '+key} onClick={()=>explain(p.sourceRows[i],key)}>查看原因</button></div>]
  });
  return <article key={p.sourceRows[i]}><div className="line"><strong>Excel 第 {p.sourceRows[i]} 列 · {formatCell(read('個案姓名'))}</strong><small>{changes.length?changes.length+' 欄變更':'無變更'}</small></div>
   {!!p.reasons[i]?.length&&<small className="reason">{p.reasons[i].join('、')}</small>}
   {changes.slice(0,2)}{changes.length>2&&<details><summary>另有 {changes.length-2} 項差異</summary>{changes.slice(2)}</details>}
  </article>
 })}</div>
}
function DataTable({preview,highlightDiff=false}:{preview:Preview;highlightDiff?:boolean}){
 const name=preview.headers.includes('個案姓名')?'個案姓名':'Clean_個案姓名';
 return <div className="table-wrap" tabIndex={0} role="region" aria-label="可橫向捲動的資料表">
  <table>
   <thead><tr><td>列號</td>{preview.headers.map(h=>
    <th key={h} className={h===name?'pin':undefined} scope="col">{h}</th>
   )}</tr></thead>
   <tbody>{preview.rows.map((row,i)=>
    <tr key={preview.sourceRows[i]}><th scope="row">{preview.sourceRows[i]}</th>
     {preview.headers.map(h=>{
      const source=sourceColumn(h,preview.headers);
      const differs=highlightDiff && /^(Clean|Extracted)_/.test(h) && source && (row[h]??null)!==(row[source]??null);
      return <td key={h} className={(differs?'changed-cell ':'')+(h===name?'pin':'')} title={differs?'與來源欄位不同':undefined}>{formatCell(row[h])}</td>
     })}
    </tr>
   )}</tbody>
  </table>
 </div>
}
createRoot(document.getElementById('root')!).render(<App />);
