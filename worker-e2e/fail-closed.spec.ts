import { test, expect } from '@playwright/test';

test('local Worker denies unconfigured authentication before serving data assets', async ({request}) => {
  for (const path of ['/', '/api/auth/session', '/assets/nonexistent.js']) {
    const response = await request.get(path, {maxRedirects:0});
    expect(response.status()).toBe(503);
    expect(await response.text()).not.toContain('<div id="root">');
    expect(response.headers()['cache-control']).toBe('no-store');
    expect(response.headers()['content-security-policy']).toContain("connect-src 'self'");
    expect(response.headers()['content-security-policy']).not.toContain('challenges.cloudflare.com');
    expect(response.headers()['x-content-type-options']).toBe('nosniff');
    expect(response.headers()['referrer-policy']).toBe('no-referrer');
  }
});

test('local Worker isolates Turnstile policy to login navigation even on fail-closed response', async ({request}) => {
  const response = await request.get('/auth/login', {maxRedirects:0});
  expect(response.status()).toBe(503);
  const csp = response.headers()['content-security-policy'];
  expect(csp).toContain("script-src 'self' https://challenges.cloudflare.com");
  expect(csp).toContain('frame-src https://challenges.cloudflare.com');
  expect(csp).toContain("frame-ancestors 'none'");
  expect(response.headers()['permissions-policy']).toContain('camera=()');
});
