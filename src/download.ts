export function timestamp(date = new Date()) { const parts = new Intl.DateTimeFormat('en-CA', {timeZone:'Asia/Taipei',year:'numeric',month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit',second:'2-digit',hourCycle:'h23'}).formatToParts(date); const part = (type:string) => parts.find(p => p.type === type)?.value ?? ''; return `${part('year')}${part('month')}${part('day')}_${part('hour')}${part('minute')}${part('second')}`; }

export function cleanedFilename(original:string, date = new Date()){
  return '已清洗_' + original.replace(/\.xlsx$/i,'') + '_' + timestamp(date) + '.xlsx';
}
