import { operators, targets, type Profile } from './templates.ts';
import { notes } from './operator-guide.ts';
export type Entry = {
  orders: number[];
  title: string;
  category: string;
  fields: string[];
  note?: string;
  sample?: string;
  expected?: string;
};
export const groups = [
  '全部',
  '基礎處理',
  '地址',
  '本人電話',
  '聯絡人',
  '電話與姓名格式',
];
const category = (n: number) =>
  n <= 6
    ? '基礎處理'
    : n <= 16
      ? '地址'
      : n <= 21
        ? '本人電話'
        : n <= 30
          ? '聯絡人'
          : '電話與姓名格式';
export const sampleByField: Record<string, string> = {
  個案姓名: '  合成甲 ',
  性別: '未知',
  區別: '甲\t區',
  里別: '乙　里',
  身分證字號: 'X000000000',
  出生日期: '民國80年1月2日',
  連絡電話: '423456789轉12',
  手機: '912-345-678',
  居住地址: '虛構街１２號',
  戶籍地址: '虛構里９０號',
  聯絡人: '合成乙-0912-345-678',
};
const rawEntries = operators
  .filter((op) => op.class === 'replace')
  .map((op) => ({
    op,
    fields: targets(op),
    category: category(op.order),
    note: notes[op.order],
  }));
const digitEntries = rawEntries.filter(
  ({ op }) => op.order >= 7 && op.order <= 16,
);
export const titles: Record<number, string> = {
  1: '讀取第一張工作表',
  40: '排列輸出欄位',
  41: '分送資料至預覽與匯出',
  42: '建立 Excel 檔案',
  43: '分送檔案與流程結果',
  44: '下載清洗檔案',
  2: '建立清洗副本',
  3: '把換行和定位字元換成空格',
  4: '合併連續空格',
  5: '移除前後空白',
  6: '清空無效文字',
  17: '擷取本人的連絡電話',
  18: '擷取手機號碼',
  19: '移除手機的連字號與空白',
  20: '九碼手機補上開頭的 0',
  21: '清空格式不符的手機',
  22: '擷取聯絡人姓名',
  23: '去除括號與括號內文字',
  24: '清空單一無效符號',
  25: '移除擷取姓名前後空白',
  26: '清空無效的擷取姓名',
  27: '擷取聯絡人電話',
  28: '尋找第一支 09 手機',
  29: '清空開頭不是數字的結果',
  30: '建立聯絡人清洗副本',
  31: '統一分機符號',
  32: '移除電話連字號與空白',
  33: '統一 04 市話格式',
  34: '九碼市話補上開頭的 0',
  35: '八碼市話補上 04',
  36: '電話欄中的手機補 0',
  37: '清空格式不符的電話',
  38: '移除姓名前後空白',
  39: '清空無效的聯絡人姓名',
};
const plain: Record<number, string> = {
  3: '將換行和定位字元換成一個空格，避免兩段文字黏在一起。',
  4: '把連續的半形、全形和不換行空格合成一個半形空格。',
  5: '只移除文字兩端的空白，保留中間空格。',
  6: '整格只有半形句點、「無」或「未知」時清空。',
  19: '移除手機號碼中的半形連字號和空白，讓下一步能檢查位數。',
  20: '只替 9 開頭的九碼手機補 0。十碼號碼不受影響。',
  22: '保留第一個分隔線之前的姓名，沒有分隔線時不在這一步切開。',
  23: '移除半形或全形括號及其中的附註。',
  25: '清除擷取姓名兩端的空白。',
  26: '姓名只有半形句點、「無」或「未知」時清空。',
  29: '開頭不是半形數字時清空，號碼格式稍後再檢查。',
  31: '把「轉」、分機、星號或全形井號改成 #。',
  32: '移除電話中的半形連字號和空白，保留分機。',
  34: '替 4 開頭的九碼市話補 0，並在 04 後加上連字號。',
  36: '電話欄若是 9 開頭的九碼手機，補上開頭的 0。',
  38: '清除聯絡人姓名兩端的空白。',
  39: '清空只含半形句點、「無」或「未知」的姓名。',
  17: '從開頭取出電話和分機。尾端備註可能被移除。',
  18: '從開頭擷取手機號碼。超過位數的尾碼可能被移除。',
  21: '只保留以 09 開頭的十碼手機。其他格式清空。',
  24: '姓名只有一個符號時清空。多個符號不在這一步處理。',
  27: '從姓名後的分隔符號開始取出電話，市話可以含分機。',
  28: '在上一步留下的文字裡尋找第一支 09 手機。',
  33: '把 04 加八碼的市話寫成 04-xxxxxxxx，保留分機。',
  35: '只替 2 開頭的八碼市話加上 04-。',
  37: '只保留格式正確的 04 市話（可含分機）及 09 十碼手機。',
};
export const entries: Entry[] = [
  ...rawEntries
    .filter(({ op }) => op.order < 7)
    .map(({ op, fields, category: kind, note }) => ({
      orders: [op.order],
      title: titles[op.order],
      category: kind,
      fields,
      note: plain[op.order] ?? note?.[0],
      sample: note?.[2],
      expected: note?.[3],
    })),
  {
    orders: digitEntries.map(({ op }) => op.order),
    title: '地址全形數字轉半形',
    category: '地址',
    fields: [...new Set(digitEntries.flatMap(({ fields }) => fields))],
    note: '將地址欄中的十種全形數字逐一換成半形數字。原始欄位保持不變。',
    sample: '虛構街１２號',
    expected: '虛構街12號',
  },
  ...rawEntries
    .filter(({ op }) => op.order > 16)
    .map(({ op, fields, category: kind, note }) => ({
      orders: [op.order],
      title: titles[op.order],
      category: kind,
      fields,
      note: plain[op.order] ?? note?.[0],
      sample: note?.[2],
      expected: note?.[3],
    })),
];
export function title(n: number) {
  return titles[n] ?? '地址全形數字轉半形 · ' + (n - 7);
}
export const sourceOf = (field: string) =>
  field
    .replace(/^(?:Clean|Extracted)_/, '')
    .replace(/^聯絡人(?:姓名|電話)$/, '聯絡人');
export const friendly = (field: string) =>
  field.replace(/^Clean_/, '清洗後的').replace(/^Extracted_/, '擷取的');
export const valueText = (v: unknown) =>
  v == null ? '缺值' : v === '' ? '空白' : String(v);
export function status(cfg: Profile, orders: number[], field?: string) {
  let total = 0,
    off = 0;
  for (const op of rawEntries) {
    if (!orders.includes(op.op.order)) continue;
    for (const name of op.fields) {
      if (field && field !== sourceOf(name)) continue;
      total++;
      if (cfg.excluded[op.op.order]?.includes(name)) off++;
    }
  }
  return !total
    ? '固定流程'
    : !off
      ? '已啟用'
      : off === total
        ? '已停用'
        : '部分套用';
}
export const examples: Record<string, string[]> = {
  個案姓名: ['  合成甲  ', '合成　　乙', '未知'],
  性別: ['女', '未知', '.'],
  區別: ['範例　區', ' 甲區 '],
  里別: ['合成里', '無'],
  身分證字號: [' X000000000 ', '未知'],
  出生日期: ['民國 80 年 1 月 2 日', '1991/01/02'],
  手機: [
    '0912345678',
    '912345678',
    '0912-345-678',
    '09123',
    '０９１２３４５６７８',
    '未知',
    '09123456789',
  ],
  連絡電話: [
    '423456789轉12',
    '04-23456789分機6',
    '23456789',
    '02-12345678',
    '0912345678',
    '04-234567890',
  ],
  居住地址: ['台中市１２３號', ' 虛構街　　３段 ', '未知'],
  戶籍地址: ['測試路５５號', '無'],
  聯絡人: [
    '測試甲（家屬）-0912-345-678',
    '測試乙',
    '0912345678',
    '測試乙-0912345678 0922222222',
    '合成丙-04-23456789分機6 0912345678',
    '合成丁－0912345678',
    '合成戊-02-12345678',
  ],
};
export const limits: Record<number, string> = {
  3: '一般空格不在這一步合併。',
  4: '這一步不會移除文字兩端的空白。',
  5: '中間的空白會保留。',
  6: '「無名路」有其他文字，所以會留下。',
  7: '只改兩個地址欄，電話裡的全形數字不會轉換。',
  17: '開頭有文字或區碼不符合時，這一步不擷取。',
  18: '開頭有文字的號碼不會從中間擷取。',
  19: '全形連字號不會被移除。',
  20: '已有 0、不是九碼或非 9 開頭的號碼不補零。停用時九碼手機可能在下一步被清空。',
  21: '完整的 09 十碼手機會保留；停用時短碼可能留在結果中。',
  22: '沒有分隔線時不會切開。',
  23: '不保證能成對處理巢狀括號。',
  24: '兩個符號或含文字的姓名不在這一步清空。',
  25: '不改姓名中間的空格。',
  26: '含其他文字就不會清空。',
  27: '只能從指定分隔符號後擷取，並非搜尋所有號碼。',
  28: '前一步已截掉的第二支電話不會恢復。',
  29: '數字開頭仍須通過後續格式檢查。',
  31: '已有 # 的分機不必改。',
  32: '分機井號會保留。',
  33: '其他區碼不會套用 04 格式。',
  34: '只有 4 開頭的九碼主號符合。',
  35: '八碼但以 3 開頭時不會補區碼。',
  36: '九碼手機若附分機則不補零。',
  37: '有效的 04 市話或 09 手機會保留。其他區碼可能被清空。',
  38: '不會改動原始聯絡人。',
  39: '「未知先生」等較長文字會保留。',
};
