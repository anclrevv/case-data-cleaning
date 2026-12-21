import {test,expect} from '@playwright/test';
import {fileURLToPath} from 'node:url';

test('synthetic session runs cleaning under real local Worker CSP without case-data requests', async ({page,context}) => {
  await context.addCookies([{name:'__Host-cdc-session',value:'a'.repeat(64),url:'https://127.0.0.1:4181/',httpOnly:true,secure:true,sameSite:'Strict'}]);
  const requests: {url:string;method:string;body:string|null}[] = [];
  page.on('request',req=>requests.push({url:req.url(),method:req.method(),body:req.postData()}));
  await page.addInitScript(() => { (window as unknown as {violations:string[]}).violations=[]; document.addEventListener('securitypolicyviolation',e=>(window as unknown as {violations:string[]}).violations.push(e.effectiveDirective)); });
  const response=await page.goto('/');
  expect(response?.status()).toBe(200);
  expect(response?.headers()['content-security-policy']).toContain("connect-src 'self'");
  expect(response?.headers()['content-security-policy']).not.toContain('challenges.cloudflare.com');
  await page.locator('#file').setInputFiles(fileURLToPath(new URL('../fixtures/synthetic-input.xlsx',import.meta.url)));
  await expect(page.getByText('✓ 欄位驗證通過')).toBeVisible();
  await page.getByRole('button',{name:'開始清洗'}).click();
  await expect(page.getByRole('heading',{name:'清洗結果',level:1})).toBeVisible();
  const download=page.waitForEvent('download');
  await page.getByRole('button',{name:'下載完整 XLSX'}).click();
  expect((await download).suggestedFilename()).toMatch(/^已清洗_synthetic-input_\d{8}_\d{6}\.xlsx$/);
  expect(requests.every(req=>new URL(req.url).origin==='http://127.0.0.1:4181' && req.method==='GET' && req.body===null)).toBe(true);
  expect(requests.every(req=>{const url=new URL(req.url); return !url.search && (url.pathname==='/' || url.pathname==='/api/auth/session' || url.pathname.startsWith('/assets/'));})).toBe(true);
  expect(await page.evaluate(()=>(window as unknown as {violations:string[]}).violations)).toEqual([]);
  // The login page is a separate context; do not contact the real challenge service in this synthetic test.
  await page.route('https://challenges.cloudflare.com/**', route=>route.abort());
  const logoutResponse=page.waitForResponse(response=>response.url().endsWith('/api/auth/logout'));
  await page.getByRole('button',{name:'登出'}).click();
  expect((await logoutResponse).status()).toBe(200);
  await expect(page).toHaveURL(/\/auth\/login$/);
  await expect(page.getByRole('heading',{name:'登入系統'})).toBeVisible();
  expect((await context.cookies()).some(cookie=>cookie.name==='__Host-cdc-session')).toBe(false);
  const status = await context.request.get('/api/auth/session');
  expect((await status.json()).authenticated).toBe(false);
});
