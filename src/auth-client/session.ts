/** Authentication-only requests. Never pass case data to these endpoints. */
export async function getTurnstileSiteKey(): Promise<string> {
  const response = await fetch('/auth/config', {
    method: 'GET', credentials: 'same-origin', cache: 'no-store',
    headers: { Accept: 'application/json' },
  });
  if (!response.ok) throw new Error('Auth config unavailable');
  const result: unknown = await response.json();
  if (typeof result !== 'object' || result === null || !('siteKey' in result) || typeof result.siteKey !== 'string' || !result.siteKey) throw new Error('Invalid auth config');
  return result.siteKey;
}

export async function signIn(username: string, password: string, turnstileToken: string): Promise<number> {
  const response = await fetch('/api/auth/login', {
    method: 'POST', credentials: 'same-origin', cache: 'no-store',
    headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
    body: JSON.stringify({ username, password, turnstileToken }),
  });
  return response.status;
}

// Keep the server's fixed expiry, independent of the device's wall clock.
// Counting from dispatch also charges network latency against the lifetime.
export function sessionDeadline(value: unknown, started: number): number | null {
  if (!value || typeof value !== 'object') return null;
  const {issuedAt, expiresAt, serverNowMs} = value as Record<string,unknown>;
  if (typeof issuedAt !== 'number' || typeof expiresAt !== 'number' || typeof serverNowMs !== 'number' ||
      ![issuedAt,expiresAt,serverNowMs,issuedAt*1000,expiresAt*1000].every(Number.isSafeInteger) ||
      issuedAt <= 0 || expiresAt-issuedAt !== 1800 || serverNowMs < issuedAt*1000 ||
      serverNowMs >= expiresAt*1000) return null;
  return started + (expiresAt*1000-serverNowMs);
}

export async function checkSession(): Promise<{deadline:number; username:string; admin:boolean} | null> {
  try {
    const started=performance.now();
    const response = await fetch('/api/auth/session', {
      method: 'GET',
      credentials: 'same-origin',
      cache: 'no-store',
      headers: { Accept: 'application/json' },
    });
    if (!response.ok) return null;
    const result: unknown = await response.json();
    if (typeof result !== 'object' || result === null || !('authenticated' in result) || result.authenticated !== true || !('expiresAt' in result)) return null;
    const deadline = sessionDeadline(result,started);
    const username = 'username' in result && typeof result.username === 'string' ? result.username : '';
    return deadline === null || deadline <= performance.now() ? null : {deadline,username,admin:'admin' in result&&result.admin===true};
  } catch {
    return null;
  }
}

export async function logout(): Promise<void> {
  const response = await fetch('/api/auth/logout', {
      method: 'POST',
      credentials: 'same-origin',
      cache: 'no-store',
      headers: { Accept: 'application/json' },
    });
  if (!response.ok) throw new Error('Logout failed');
  // The caller clears all in-memory case data before navigating.
  window.location.replace('/auth/login');
}
