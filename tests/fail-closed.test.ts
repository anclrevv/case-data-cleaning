import { test } from 'node:test';
import assert from 'node:assert/strict';
import recovery from '../rollback/fail-closed.ts';

test('回復候選對每個請求均停止服務並拒絕快取', async () => {
  for (const path of ['/', '/auth/login', '/api/auth/session', '/assets/app.js']) {
    for (const method of ['GET', 'POST']) {
      const response = recovery.fetch(new Request(`https://example.invalid${path}`, { method }));
      assert.equal(response.status, 503, `${method} ${path}`);
      assert.equal(response.headers.get('cache-control'), 'no-store');
      assert.match(response.headers.get('content-security-policy') ?? '', /default-src 'none'/);
      assert.equal(response.headers.get('x-content-type-options'), 'nosniff');
    }
  }
});
