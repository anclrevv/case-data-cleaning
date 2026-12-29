/// <reference lib="webworker" />
import {mapWorkbook,validateProfile,baseline,type Active} from './templates.ts';
import { cleanedFilename } from './download.ts';
import { assessSchema, requiredColumns, cleanRows, type Row } from './engine';
import { exportWorkbook, parseWorkbook, type WorkbookFormatMetadata } from './xlsx-io';
import type { LegacyRuleText } from './xlsx-escape';
import type { QualityReport, WorkerRequest, WorkerResponse } from './worker-protocol';
import registry from './rmp-rules.json' with { type: 'json' };
import { compareRows, quality, selectPreviewRows } from './worker-metrics';
import { traceRow } from './row-trace';
import { inspectColumns } from './column-check';

type Dataset = {raw:import("./xlsx-io.ts").ParsedWorkbook;profile?:Active|null;blank?:string[]; leaveGenderBlank?:boolean; misses?:Set<number>; delta?: ReturnType<typeof compareRows>; anomalyIndexes?: number[]; fileName: string; headers: string[]; inputRows: Row[]; legacyRuleText: LegacyRuleText; formatMetadata: WorkbookFormatMetadata; rows?: Row[]; columns?: string[]; stats?: ReturnType<typeof cleanRows>['stats']; contactExtractionClearedIndexes?: number[]; removedTrailingRows?: number; blankSourceColumns?: string[]; durationMs?: number };
function reasonsFor(data:Dataset, index:number) {
  const row=data.rows?.[index];
  if (!row) return [];
  const reasons:string[]=[];
  for (const key of ['連絡電話','手機','聯絡人電話']) {
    const before=key==='聯絡人電話'?row.Extracted_聯絡人電話:data.inputRows[index]?.[key];
    const after=row['Clean_'+key];
    if(before!=null && before!=='' && (after==null || after==='')) reasons.push(key+'清空');
  }
  if(data.misses?.has(index)) reasons.push('聯絡人未擷取到電話');
  return reasons;
}
function anomaliesFor(data:Dataset) {
  if(!data.anomalyIndexes){
    data.anomalyIndexes=[];
    for(let i=0;i<(data.rows?.length??0);i++) if(reasonsFor(data,i).length) data.anomalyIndexes.push(i);
  }
  return data.anomalyIndexes;
}
function traceRows(data:Dataset,indexes:number[]){
  return {sourceRows:indexes.map(i=>i+2),reasons:indexes.map(i=>reasonsFor(data,i))};
}
let dataset: Dataset | undefined;
let generation = 0;
let activeJobId: string | undefined;
const ctx = self as DedicatedWorkerGlobalScope;

function reply(message: WorkerResponse, transfer: Transferable[] = []) { ctx.postMessage(message, transfer); }
ctx.onmessage = async (event: MessageEvent<WorkerRequest>) => {
  const req = event.data;
  // Ignore malformed envelopes that cannot be correlated safely.
  if (!req || typeof req !== 'object' || typeof req.requestId !== 'string' || typeof req.jobId !== 'string' || typeof req.type !== 'string') return;
  const base = { requestId: req.requestId, jobId: req.jobId };
  const ticket = req.type === 'LOAD_FILE' ? generation + 1 : generation;
  try {
    // A worker may receive messages from a previous UI job after a new file
    // has started loading. Never let those messages inspect or mutate the new
    // job's singleton dataset.
    if (req.type !== 'LOAD_FILE' && req.type !== 'RESET' && req.type !== 'CANCEL' && req.jobId !== activeJobId) {
      throw new Error('此工作已失效，請重新載入檔案。');
    }
    switch (req.type) {
      case 'LOAD_FILE': {
        const currentGeneration = ++generation;
        activeJobId = req.jobId;
        dataset = undefined;
        reply({ ...base, type: 'PROGRESS', stage: 'read' });
        const parsed = await parseWorkbook(req.buffer);
        if (currentGeneration !== generation) break;
        dataset = { raw:parsed,fileName: req.fileName, headers: parsed.headers, inputRows: parsed.rows, legacyRuleText: parsed.legacyRuleText, formatMetadata: parsed.formatMetadata };
        reply({ ...base, type: 'FILE_LOADED', fileName: req.fileName, sheetName: parsed.sheetName, rowCount: parsed.rows.length, headers: parsed.headers, warnings: parsed.warnings });
        break;
      }
      case 'VALIDATE_SCHEMA': {
        if (!dataset) throw new Error('請先載入 XLSX 檔案。');
        reply({ ...base, type: 'PROGRESS', stage: 'validate' });
        if(dataset.rows)throw Error('清洗完成後無法變更欄位');
        if(req.apply){
          const {profile,mapping,blank}=req.apply;
          if(profile && (!Number.isSafeInteger(profile.id)||!profile.config.enabled))throw Error('範本版本無效');
          const mapped=mapWorkbook(dataset.raw,profile?validateProfile(profile.config):baseline(),mapping,blank);
          dataset={...dataset,...mapped,inputRows:mapped.rows,rows:undefined,profile};
        }
        reply({ ...base, type: 'VALIDATION_RESULT', ...assessSchema([...dataset.headers,...(dataset.blank??[])]), ...inspectColumns(dataset.headers, dataset.inputRows, requiredColumns, dataset.blank) });
        break;
      }
      case 'START_CLEANING': {
        if (!dataset) throw new Error('請先載入 XLSX 檔案。');
        reply({ ...base, type: 'PROGRESS', stage: 'clean' });
        const started = performance.now();
        if (req.leaveGenderBlank !== undefined && typeof req.leaveGenderBlank !== 'boolean') {
          throw new Error('無效的性別欄位選項。');
        }
        if(dataset.profile&&req.leaveGenderBlank)throw Error('請依範本設定選擇留空欄位');
        const result = cleanRows(dataset.headers, dataset.inputRows, dataset.legacyRuleText, { leaveGenderBlank:req.leaveGenderBlank,profile:dataset.profile?.config,blanks:dataset.blank });
        const durationMs = Math.max(0, performance.now() - started);
        dataset = { ...dataset, leaveGenderBlank:req.leaveGenderBlank, misses:new Set(result.contactExtractionClearedIndexes), delta:undefined, anomalyIndexes:undefined, rows: result.rows, columns: result.columns, stats: result.stats, contactExtractionClearedIndexes: result.contactExtractionClearedIndexes, removedTrailingRows: result.removedTrailingRows, blankSourceColumns: result.blankSourceColumns, durationMs };
        reply({ ...base, type: 'CLEANING_COMPLETED', rowCount: result.rows.length, columns: result.columns, stats: result.stats });
        break;
      }
      case 'GET_PREVIEW': {
        if (!dataset) throw new Error('請先載入 XLSX 檔案。');
        if (!['original','clean','all'].includes(req.mode) || (req.changedOnly !== undefined && typeof req.changedOnly !== 'boolean') || (req.anomalyOnly !== undefined && typeof req.anomalyOnly !== 'boolean')) throw new Error('不支援的預覽模式或篩選條件。');
        if (!Number.isSafeInteger(req.page) || !Number.isSafeInteger((req.page+1)*req.pageSize) || req.page < 0 || !Number.isInteger(req.pageSize) || req.pageSize < 1 || req.pageSize > 500) throw new Error('預覽頁碼需從 0 起算，每頁最多 500 列。');
        if (req.mode !== 'original' && (!dataset.rows || !dataset.columns)) throw new Error('請先完成資料清洗。');
        const rows = req.mode === 'original' ? dataset.inputRows : dataset.rows!;
        const headers = req.mode === 'original' ? dataset.headers : req.mode === 'clean' ? dataset.columns!.filter(h => h.startsWith('Clean_') || h.startsWith('Extracted_')) : dataset.columns!;
        const start = req.page * req.pageSize;
        if (!req.changedOnly && !req.anomalyOnly) {
          reply({ ...base, type:'PREVIEW_RESULT', ...traceRows(dataset,Array.from({length:Math.max(0,Math.min(req.pageSize,rows.length-start))},(_,i)=>start+i)), headers, rows:selectPreviewRows(rows,headers,start,req.pageSize), total:rows.length, page:req.page, mode:req.mode });
          break;
        }
        if (!dataset.rows || !dataset.columns) throw new Error('篩選需要先完成資料清洗。');
        const metrics = dataset.delta ??= compareRows(dataset.inputRows, dataset.rows, dataset.headers, dataset.columns, dataset.contactExtractionClearedIndexes);
        let indexes = metrics.changedRowIndexes;
        if (req.anomalyOnly) {
          const anomalies = anomaliesFor(dataset);
          if (req.changedOnly) {
            const selected = new Set(anomalies);
            indexes = indexes.filter(i=>selected.has(i));
          } else indexes = anomalies;
        }
        const selected = indexes.slice(start,start+req.pageSize).map(i => rows[i]!);
        reply({ ...base, type: 'PREVIEW_RESULT', ...traceRows(dataset,indexes.slice(start,start+req.pageSize)), headers, rows: selectPreviewRows(selected, headers, 0, req.pageSize), total: indexes.length, page: req.page, mode: req.mode });
        break;
      }
      case 'GET_TRACE': {
        if (!dataset?.rows || !dataset.columns) throw new Error('請先完成資料清洗。');
        if (!Number.isSafeInteger(req.sourceRow) || req.sourceRow < 2 || typeof req.field !== 'string' || !/^(Clean_|Extracted_)/.test(req.field) || !dataset.columns.includes(req.field)) {
          throw new Error('列號或輸出欄位無效。');
        }
        const index = req.sourceRow - 2;
        const expected = dataset.rows[index];
        if (!expected || !dataset.inputRows[index]) throw new Error('指定來源列沒有可供查看的清洗結果。');
        const trace = traceRow({
          sourceRow: req.sourceRow, sourceIndex: index, field: req.field,
          headers: dataset.headers, row: dataset.inputRows[index]!, legacyRuleText: dataset.legacyRuleText,
          expected: expected[req.field] ?? null, profile: dataset.profile, blanks: dataset.blank, leaveGenderBlank: dataset.leaveGenderBlank,
        });
        reply({ ...base, type: 'TRACE_RESULT', ...trace });
        break;
      }
      case 'GET_QUALITY_REPORT': {
        if (!dataset) throw new Error('請先載入 XLSX 檔案。');
        if (!dataset.rows || !dataset.columns || !dataset.stats) throw new Error('請先完成資料清洗。');
        const delta = dataset.delta ??= compareRows(dataset.inputRows, dataset.rows, dataset.headers, dataset.columns, dataset.contactExtractionClearedIndexes);
        const input = quality(dataset.inputRows, dataset.headers), output = quality(dataset.rows, dataset.columns);
        reply({ ...base, type: 'QUALITY_REPORT', report: { blankSourceColumns: dataset.blankSourceColumns ?? [], input: { rowCount: input.rowCount, columnCount: input.columnCount, missingByColumn: input.missingByColumn }, output: { rowCount: output.rowCount, columnCount: output.columnCount, missingByColumn: output.missingByColumn }, rules: dataset.stats, changedRows: delta.changedRows, changedCells: delta.changedCells, changedColumns: delta.changedColumns, changedColumnCount: delta.changedColumns.length, anomalyRows:anomaliesFor(dataset).length, extractionMisses:dataset.misses?.size??0, invalidPhoneCleared: delta.invalidPhoneCleared, rowRetention: input.rowCount === 0 ? null : output.rowCount / input.rowCount, rowRetentionDefinition: 'outputRows/inputRows; null when inputRows is zero', durationMs: dataset.durationMs ?? 0, emptyInputRows: input.emptyRows, removedTrailingRows: dataset.removedTrailingRows ?? 0, generatedAt: new Date().toISOString(), rulesVersion: dataset.profile ? registry.version+" / v"+dataset.profile.id : registry.version } });
        break;
      }
      case 'EXPORT_XLSX': {
        if (!dataset?.rows || !dataset.columns) throw new Error('請先完成資料清洗。');
        reply({ ...base, type: 'PROGRESS', stage: 'export' });
        const buffer = exportWorkbook(dataset.columns, dataset.rows, dataset.formatMetadata);
        reply({ ...base, type: 'EXPORT_COMPLETED', fileName: cleanedFilename(dataset.fileName), buffer }, [buffer]);
        break;
      }
      case 'CANCEL':
        if (req.jobId !== activeJobId) throw new Error('此工作已失效，無法取消。');
        generation++;
        dataset = undefined;
        activeJobId = undefined;
        reply({ ...base, type: 'CANCELLED' });
        break;
      case 'RESET':
        if (activeJobId !== undefined && req.jobId !== activeJobId) throw new Error('此工作已失效，無法重設。');
        generation++;
        dataset = undefined;
        activeJobId = undefined;
        reply({ ...base, type: 'RESET_COMPLETED' });
        break;
      default:
        throw new Error('不支援的 Worker 命令。');
    }
  } catch (error) {
    if (req.type === 'LOAD_FILE' && ticket !== generation) return;
    reply({ ...base, type: 'ERROR', message: error instanceof Error ? error.message : '處理失敗。' });
  }
};

// Startup-only signal intentionally carries no request/job identifiers.
ctx.postMessage({ type: 'READY' } satisfies WorkerResponse);
