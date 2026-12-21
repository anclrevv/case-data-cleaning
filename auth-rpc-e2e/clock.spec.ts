import {test,expect} from '@playwright/test';
for (const minutes of [-2,45]){
 test('登入後裝置時差 '+minutes+' 分鐘仍依伺服器工作階段倒數',async({page})=>{
  await page.addInitScript(offset=>{
   const now=Date.now.bind(Date);
   Date.now=()=>now()+offset;
  },minutes*60000);
  await page.route('https://challenges.cloudflare.com/**',route=>route.fulfill({contentType:'application/javascript',body:"window.turnstile={render:(_el,o)=>{queueMicrotask(()=>o.callback('synthetic-challenge'));return 'widget'},reset:()=>{}}"}));
  await page.goto('/auth/login');
  await page.getByLabel('帳號').fill('synthetic-user');
  await page.getByLabel('密碼').fill('synthetic-password');
  let valid=false;
  await page.route('**/api/auth/session',async route=>{
   const response=await route.fetch();
   const state=await response.json();
   valid=state.authenticated===true&&state.expiresAt-state.issuedAt===1800;
   await route.fulfill({response});
  });
  const session=page.waitForResponse(r=>r.url().endsWith('/api/auth/session'));
  await page.getByRole('button',{name:'登入',exact:true}).click();
  await session;
  expect(valid).toBe(true);
  await expect(page.getByRole('timer')).toHaveText(/^剩餘 (30:00|29:[0-5][0-9])$/,{timeout:3000});
  await page.reload();
  await expect(page.getByRole('heading',{name:'資料清洗',level:1})).toBeVisible();
 });
}
