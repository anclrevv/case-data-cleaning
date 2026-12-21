import { test as base, expect } from '@playwright/test';

export type SyntheticAuthState = { authenticated: boolean };

/**
 * A synthetic, browser-test-only auth fixture. The static Vite preview has no
 * auth Worker; this intercept simulates only the authenticated session check.
 * No credentials, cookies, user identifiers, or app data are created or sent.
 */
export const test = base.extend<{ syntheticAuthState: SyntheticAuthState }>({
  syntheticAuthState: async ({}, use) => {
    await use({ authenticated: true });
  },
  page: async ({ page, syntheticAuthState }, use) => {
    await page.route('**/api/auth/session', route => {
      const issuedAt = Math.floor(Date.now() / 1000);
      return route.fulfill({
        status: 200,
        contentType: 'application/json',
        headers: { 'cache-control': 'no-store' },
        body: JSON.stringify({
          authenticated: syntheticAuthState.authenticated,
          issuedAt, serverNowMs:Date.now(),
          expiresAt: issuedAt + 1_800,
        }),
      });
    });
    // The static preview uses the built login document for the clean URL.
    await page.route('**/auth/login', async route => {
      const loginDocument = new URL('/auth/login.html', route.request().url()).toString();
      const response = await route.fetch({ url: loginDocument });
      await route.fulfill({ response });
    });
    await use(page);
  },
});

export { expect };
