import type { Active, Profile, Revision } from '../templates.ts';

export async function profiles(): Promise<Active[]> {
  const r = await fetch('/api/profiles', {
    signal: AbortSignal.timeout(20000),
    cache: 'no-store',
    credentials: 'same-origin',
  });
  if (!r.ok) throw Error('無法讀取已發布範本，請稍後重試');
  return r.json();
}
type Edit =
  | {
      key: string;
      base: number;
      action: 'draft';
      config: Profile;
      source: null;
    }
  | {
      key: string;
      base: number;
      action: 'restore' | 'publish';
      config: null;
      source: number;
    };
export class RefreshRequired extends Error {}
export async function history(edit?: Edit): Promise<Revision[]> {
  let r: Response;
  let data;
  try {
    r = await fetch('/api/maintenance', {
      cache: 'no-store',
      credentials: 'same-origin',
      signal: AbortSignal.timeout(20000),
      ...(edit
        ? {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(edit),
          }
        : {}),
    });
    data = await r.json();
  } catch {
    if (edit)
      throw new RefreshRequired(
        '未收到完整回覆，請核對最新版本，避免重複送出。',
      );
    throw Error('無法載入範本，請檢查連線後重試。');
  }
  if (r.status === 409)
    throw new RefreshRequired(
      '版本已變動或範本數已達上限。請重新讀取並核對異動紀錄。',
    );
  if (edit && r.status >= 500)
    throw new RefreshRequired('伺服器暫時無法確認操作結果，請先核對最新版本。');
  if (!r.ok) throw Error(data.error || '設定讀取失敗');
  if (!edit) {
    if (!Array.isArray(data)) throw Error('範本回覆格式錯誤。');
    return data;
  }
  if (data?.ok !== true || !Number.isSafeInteger(data.id))
    throw new RefreshRequired('未取得版本編號，請重新讀取並核對異動紀錄。');
  let rows;
  try {
    rows = await history();
  } catch {
    throw new RefreshRequired(
      'v' + data.id + ' 已寫入，但清單更新失敗。請重新讀取。',
    );
  }
  if (rows.find((row) => row.key === edit.key)?.id !== data.id)
    throw new RefreshRequired(
      'v' + data.id + ' 已寫入，最新版本又有變更。請重新讀取。',
    );
  return rows;
}
