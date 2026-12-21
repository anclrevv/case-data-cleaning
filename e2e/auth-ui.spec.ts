import {test,expect} from './fixtures';

test('login UI recovers from denied credentials and retries with a new synthetic challenge', async ({page}) => {
  let attempts=0;
  await page.route('**/auth/config',route=>route.fulfill({status:200,json:{siteKey:'synthetic-site-key'}}));
  await page.route('https://challenges.cloudflare.com/**',route=>route.fulfill({status:200,contentType:'application/javascript',body:`
    window.turnstile={render:(_element,options)=>{window.syntheticChallenge=options.callback;queueMicrotask(()=>options.callback('synthetic-challenge'));return 'synthetic-widget'},reset:()=>queueMicrotask(()=>window.syntheticChallenge('synthetic-challenge-2'))};
  `}));
  await page.route('**/api/auth/login',async route=>{
    const data=route.request().postDataJSON() as {username:string;password:string;turnstileToken:string};
    expect(data.username).toBe('synthetic-user');
    expect(data.password).toBe('synthetic-password');
    expect(data.turnstileToken).toBe(attempts===0?'synthetic-challenge':'synthetic-challenge-2');
    attempts++;
    await route.fulfill({status:attempts===1?401:200,json:{ok:attempts>1}});
  });
  await page.goto('/auth/login');
  await page.getByLabel('帳號').fill('synthetic-user');
  await page.getByLabel('密碼').fill('synthetic-password');
  await expect(page.getByRole('button',{name:'登入',exact:true})).toBeEnabled();
  await page.getByRole('button',{name:'登入',exact:true}).click();
  await expect(page.getByRole('alert')).toContainText('帳號、密碼或驗證未通過');
  await page.getByRole('button',{name:'登入',exact:true}).click();
  await expect(page.getByRole('heading',{name:'資料清洗',level:1})).toBeVisible();
  expect(attempts).toBe(2);
});

test('login UI fails closed when synthetic configuration is unavailable', async ({page}) => {
  await page.route('**/auth/config',route=>route.fulfill({status:503,json:{ok:false}}));
  await page.goto('/auth/login');
  await expect(page.getByRole('alert')).toContainText('無法載入驗證服務');
  await expect(page.getByRole('button',{name:'登入',exact:true})).toBeDisabled();
});

test('登入後瀏覽器無法確認工作階段時顯示提示並停止跳轉',async({page,syntheticAuthState})=>{
 syntheticAuthState.authenticated=false;
 await page.route('**/auth/config',r=>r.fulfill({json:{siteKey:'synthetic-site-key'}}));
 await page.route('https://challenges.cloudflare.com/**',r=>r.fulfill({contentType:'application/javascript',body:"window.turnstile={render:(_el,o)=>{queueMicrotask(()=>o.callback('synthetic-challenge'));return 'widget'},reset:()=>{}}"}));
 await page.route('**/api/auth/login',r=>r.fulfill({json:{ok:true}}));
 await page.goto('/auth/login');
 await page.getByLabel('帳號').fill('synthetic-user');
 await page.getByLabel('密碼').fill('synthetic-password');
 await page.getByRole('button',{name:'登入',exact:true}).click();
 await expect(page.getByRole('alert')).toContainText('未能確認登入狀態');
 await expect(page.getByLabel('密碼')).toHaveValue('');
 await expect(page).toHaveURL(/\/auth\/login$/);
});
