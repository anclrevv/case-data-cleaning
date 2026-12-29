import type {Active,Mapping} from './templates.ts';
import type { assessSchema, Cell, Row, RuleStat } from './engine';

export type WorkerRequest =
  | { requestId: string; jobId: string; type: 'LOAD_FILE'; fileName: string; buffer: ArrayBuffer }
  | { requestId: string; jobId: string; type: 'VALIDATE_SCHEMA'; apply?:{profile:Active|null; mapping:Mapping; blank:string[]} }
  | { requestId: string; jobId: string; type: 'START_CLEANING'; leaveGenderBlank?: boolean }
  | { requestId: string; jobId: string; type: 'GET_PREVIEW'; page: number; pageSize: number; mode: 'original' | 'clean' | 'all'; changedOnly?: boolean; anomalyOnly?: boolean }
  | { requestId: string; jobId: string; type: 'GET_TRACE'; sourceRow: number; field: string }
  | { requestId: string; jobId: string; type: 'GET_QUALITY_REPORT' }
  | { requestId: string; jobId: string; type: 'EXPORT_XLSX' }
  | { requestId: string; jobId: string; type: 'CANCEL' }
  | { requestId: string; jobId: string; type: 'RESET' };

export type SchemaValidation = ReturnType<typeof assessSchema>;
export type ColumnCheck = { emptyColumns: string[]; samples: Record<string, string[]> };
export type QualityReport = { blankSourceColumns: string[]; input: { rowCount: number; columnCount: number; missingByColumn: Record<string, number> }; output: { rowCount: number; columnCount: number; missingByColumn: Record<string, number> }; rules: RuleStat[]; changedRows: number; changedCells: number; changedColumns: string[]; changedColumnCount: number; anomalyRows:number; extractionMisses:number; invalidPhoneCleared: number; rowRetention: number | null; rowRetentionDefinition: 'outputRows/inputRows; null when inputRows is zero'; durationMs: number; emptyInputRows: number; removedTrailingRows: number; generatedAt: string; rulesVersion: string };
export type WorkerResponse =
  | { type: 'READY' }
  | { requestId: string; jobId: string; type: 'FILE_LOADED'; fileName: string; sheetName: string; rowCount: number; headers: string[]; warnings: string[] }
  | ({ requestId: string; jobId: string; type: 'VALIDATION_RESULT' } & SchemaValidation & ColumnCheck)
  | { requestId: string; jobId: string; type: 'CLEANING_COMPLETED'; rowCount: number; columns: string[]; stats: RuleStat[] }
  | { requestId: string; jobId: string; type: 'PREVIEW_RESULT'; sourceRows:number[]; reasons:string[][]; headers: string[]; rows: Row[]; total: number; page: number; mode: 'original' | 'clean' | 'all' }
  | { requestId: string; jobId: string; type: 'TRACE_RESULT'; sourceRow: number; field: string; steps: { order:number; field:string; before:Cell; after:Cell }[]; reason:string }
  | { requestId: string; jobId: string; type: 'QUALITY_REPORT'; report: QualityReport }
  | { requestId: string; jobId: string; type: 'EXPORT_COMPLETED'; fileName: string; buffer: ArrayBuffer }
  | { requestId: string; jobId: string; type: 'PROGRESS'; stage: 'read' | 'validate' | 'clean' | 'export'; completed?: number; total?: number }
  | { requestId: string; jobId: string; type: 'CANCELLED' | 'RESET_COMPLETED' }
  | { requestId: string; jobId: string; type: 'ERROR'; message: string };

export type PreviewCell = Cell;
