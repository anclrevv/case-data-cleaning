import test from 'node:test';
import assert from 'node:assert/strict';
import worker from '../worker.ts';

test('missing auth bindings fail closed with static security headers', async () => {
  const response = await worker.fetch(new Request('https://example.test/'), {
    ASSETS: { fetch: async () => new Response('fixture only', { headers: { 'Content-Type': 'text/html' } }) },
  });
  assert.equal(response.status, 503);
  assert.match(response.headers.get('Content-Security-Policy') ?? '', /connect-src 'self'/);
  assert.match(response.headers.get('Content-Security-Policy') ?? '', /object-src 'none'/);
  assert.match(response.headers.get('Content-Security-Policy') ?? '', /frame-ancestors 'none'/);
  assert.equal(response.headers.get('X-Content-Type-Options'), 'nosniff');
  assert.equal(response.headers.get('Referrer-Policy'), 'no-referrer');
  assert.match(response.headers.get('Permissions-Policy') ?? '', /camera=\(\)/);
  assert.match(await response.text(), /Unable to sign in/);
});

test('non-read methods fail closed before reaching static assets when auth is unconfigured', async () => {
  let fetched = false;
  const response = await worker.fetch(new Request('https://example.test/', { method: 'POST' }), {
    ASSETS: { fetch: async () => { fetched = true; return new Response(); } },
  });
  assert.equal(response.status, 503);
  assert.equal(fetched, false);
});

test('login route permits Turnstile only in its own policy', async () => {
  const response = await worker.fetch(new Request('https://example.test/auth/login'), {
    ASSETS: { fetch: async () => new Response('login fixture', { headers: { 'Content-Type': 'text/html' } }) },
  });
  const csp = response.headers.get('Content-Security-Policy') ?? '';
  assert.equal(response.status, 503);
  assert.match(csp, /script-src 'self' https:\/\/challenges\.cloudflare\.com/);
  assert.match(csp, /frame-src https:\/\/challenges\.cloudflare\.com/);
});

test('預設設定不啟用 workers.dev 或 preview，且沒有公開路由', async () => {
  const {readFile}=await import('node:fs/promises');
  const config=JSON.parse(await readFile(new URL('../wrangler.jsonc',import.meta.url),'utf8'));
  assert.equal(config.workers_dev,false);
  assert.equal(config.preview_urls,false);
  assert.equal(config.route,undefined);
  assert.equal(config.routes,undefined);
});
