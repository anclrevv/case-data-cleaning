/// <reference lib="webworker" />
import { parseWorkbook } from './xlsx-io.ts';
import {
  compareWorkbook,
  type CompareRequest,
  type CompareResponse,
} from './compare.ts';
import { validateProfile } from './templates.ts';

const ctx = self as DedicatedWorkerGlobalScope;
ctx.onmessage = async ({ data }: MessageEvent<CompareRequest>) => {
  let response: CompareResponse;
  try {
    const file = await parseWorkbook(data.buffer);
    response = {
      report: compareWorkbook(
        file,
        data.before,
        validateProfile(data.after),
        data.allowBlank,
      ),
    };
  } catch (e) {
    response = {
      error: e instanceof Error ? e.message : '比對失敗，請檢查檔案。',
    };
  }
  ctx.postMessage(response);
};
