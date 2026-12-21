import { readdir, readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

// Focused guardrails, not a substitute for a full security review or ESLint.
const root = fileURLToPath(new URL('../', import.meta.url));
const worker = await readFile(join(root, 'worker.ts'), 'utf8') + await readFile(join(root, 'src/auth-server/auth.ts'), 'utf8');
const required = [
  "object-src 'none'",
  "frame-ancestors 'none'", 'X-Content-Type-Options', 'Referrer-Policy', 'Permissions-Policy',
];
const problems = required.filter(rule => !worker.includes(rule)).map(rule => `Cloudflare Worker 缺少：${rule}`);
const forbidden: Array<[RegExp,string]> = [
  [/\bfetch\s*\(/, 'fetch'], [/\bXMLHttpRequest\b/, 'XMLHttpRequest'], [/\bWebSocket\b/, 'WebSocket'],
  [/\bEventSource\b/, 'EventSource'], [/\bsendBeacon\s*\(/, 'sendBeacon'],
  [/\blocalStorage\b/, 'localStorage'], [/\bsessionStorage\b/, 'sessionStorage'], [/\bindexedDB\b/, 'IndexedDB'],
  [/\bserviceWorker\b/, 'Service Worker'], [/\bcaches\s*\./, 'Cache Storage'],
  [/\bconsole\s*\.\s*(?:log|debug|info|warn|error|trace)\s*\(/, 'console'],
];
async function scan(directory: string): Promise<void> {
  for (const entry of await readdir(directory, {withFileTypes:true})) {
    const path=join(directory,entry.name);
    if (entry.isDirectory() && path !== join(root,'src/auth-server')) await scan(path);
    else if (/\.(?:ts|tsx)$/.test(entry.name)) {
      const source=await readFile(path,'utf8');
      for (const [pattern,label] of forbidden) if (pattern.test(source) && !(label === 'fetch' && ['session.ts','settings.ts'].some(name=>path===join(root,'src/auth-client',name)))) problems.push(`瀏覽器原始碼 ${entry.name} 出現 ${label}`);
      if (['session.ts','settings.ts'].some(name=>path===join(root,'src/auth-client',name))) {
        const urls = [...source.matchAll(/fetch\s*\(\s*([^,\n]+)/g)].map(match => match[1].trim());
        const allowed = entry.name==='settings.ts'?new Set(["'/api/profiles'", "'/api/maintenance'"]):new Set(["'/auth/config'", "'/api/auth/login'", "'/api/auth/session'", "'/api/auth/logout'"]);
        if (urls.length !== allowed.size || urls.some(url => !allowed.has(url)) || new Set(urls).size !== allowed.size) problems.push('登入及設定請求必須限定於核准的固定同源端點');
      }
    }
  }
}
await scan(join(root,'src'));
if (problems.length) {
  console.error(`Security lint failed:\n${problems.join('\n')}`);
  process.exitCode = 1;
} else console.log('Security lint passed.');
