import { parseWorkbook } from './xlsx-io.ts';

self.onmessage = async (
  event: MessageEvent<{ id: number; buffer: ArrayBuffer }>,
) => {
  const { id, buffer } = event.data;
  try {
    const book = await parseWorkbook(buffer);
    self.postMessage({ id, headers: book.headers, rowCount: book.rows.length });
  } catch {
    self.postMessage({ id, error: '無法讀取 XLSX。' });
  }
};
