import test from 'node:test';
import assert from 'node:assert/strict';
import worker from '../worker.ts';

type Row = Record<string, unknown>;

class MemoryStatement {
  readonly db: MemoryDb;
  readonly sql: string;
  readonly values: unknown[];
  constructor(db: MemoryDb, sql: string, values: unknown[] = []) { this.db = db; this.sql = sql; this.values = values; }
  bind(...values: unknown[]) { return new MemoryStatement(this.db, this.sql, values); }
  async first<T extends Row>() { return this.db.first<T>(this.sql, this.values); }
  async run<T extends Row>() { return this.db.run<T>(this.sql, this.values); }
}

class MemoryDb {
  readonly limits = new Map<string, { attempts: number; window_started_at: number; blocked_until: number | null }>();
  readonly sessions = new Map<string, { local_user_id: string; central_user_id: string; issued_at: number; expires_at: number }>();
  readonly events: string[] = [];
  userEnabled = true;
  mappingEnabled = true;
  mapped = true;
  roleAssigned = true;
  prepare(sql: string) { return new MemoryStatement(this, sql); }
  async batch(statements: MemoryStatement[]) {
    const out = [];
    for (const statement of statements) out.push(await statement.run());
    return out;
  }
  async first<T extends Row>(sql: string, args: unknown[]): Promise<T | null> {
    if (sql.includes('FROM sqlite_master')) return { count: 7 } as unknown as T;
    if (sql.includes('FROM auth_login_limits WHERE')) {
      const value = this.limits.get(String(args[0]));
      return value ? ({ ...value } as unknown as T) : null;
    }
    if (sql.includes('FROM auth_user_map m')) {
      return this.mapped && this.mappingEnabled && this.userEnabled && this.roleAssigned
        ? ({ localId: 'local-1', epoch: 0 } as unknown as T) : null;
    }
    if (sql.includes('FROM auth_sessions s')) {
      const value = this.sessions.get(String(args[0]));
      const now = Number(args[1]);
      return value && this.mappingEnabled && this.mapped && this.userEnabled && this.roleAssigned &&
        value.issued_at <= now && now < value.expires_at && value.expires_at === value.issued_at + 1800
        ? ({ localId: value.local_user_id, centralId: value.central_user_id, issuedAt: value.issued_at, expiresAt: value.expires_at } as unknown as T)
        : null;
    }
    if (sql.includes('SELECT local_user_id AS localId FROM auth_sessions')) {
      const hash = String(args[0]);
      const session = this.sessions.get(hash);
      return session ? ({ localId: session.local_user_id } as unknown as T) : null;
    }
    return null;
  }
  async run<T extends Row>(sql: string, args: unknown[]) {
    if (sql.includes('INSERT INTO auth_login_limits')) {
      const key = String(args[0]);
      const now = Number(args[1]);
      const old = this.limits.get(key);
      const start = old?.window_started_at ?? now;
      const attempts = !old || start <= Number(args[2]) ? 1 : old.attempts + 1;
      const blocked = old?.blocked_until && old.blocked_until > Number(args[3])
        ? old.blocked_until : attempts >= 5 ? Number(args[5]) : null;
      this.limits.set(key, { attempts, window_started_at: start <= Number(args[6]) ? now : start, blocked_until: blocked });
      return { success: true, meta: { changes: 1 } };
    }
    if (sql.includes('INSERT INTO auth_sessions')) {
      this.sessions.set(String(args[0]), { local_user_id: String(args[5]), central_user_id: String(args[4]), issued_at: Number(args[1]), expires_at: Number(args[2]) });
      return { success: true, meta: { changes: 1 } };
    }
    if (sql.includes('DELETE FROM auth_sessions')) {
      const removed = this.sessions.delete(String(args[0]));
      return { success: true, meta: { changes: removed ? 1 : 0 } };
    }
    if (sql.includes('INSERT INTO auth_audit')) {
      this.events.push(sql.includes('login_success') ? 'login_success' : sql.includes('logout_success') ? 'logout_success' : String(args[0]));
      return { success: true, meta: { changes: 1 } };
    }
    return { success: true, meta: { changes: 0 } };
  }
}

const env = (db = new MemoryDb(), authResult: unknown = { ok: true, userId: 'central-1', status: 'active', allowed: true }) => ({
  DB: db,
  AUTH: { authenticate: async () => authResult },
  AUTH_SITE_ID: 'synthetic-site',
  AUTH_SITE_SECRET: 'synthetic-site-secret',
  TURNSTILE_SITE_KEY: 'synthetic-site-key',
  TURNSTILE_SECRET_KEY: 'synthetic-turnstile-secret',
  ASSETS: { fetch: async (_request: Request) => new Response('synthetic app', { headers: { 'Content-Type': 'text/html' } }) },
});

function installSiteverify(result: object) {
  const original = globalThis.fetch;
  globalThis.fetch = async (input) => {
    assert.equal(String(input), 'https://challenges.cloudflare.com/turnstile/v0/siteverify');
    return Response.json(result);
  };
  return () => { globalThis.fetch = original; };
}

function loginRequest(turnstileToken = 'synthetic-challenge') {
  return new Request('https://case.test/api/auth/login', {
    method: 'POST', headers: { Origin: 'https://case.test', 'Sec-Fetch-Site': 'same-origin', 'Content-Type': 'application/json' },
    body: JSON.stringify({ username: 'synthetic-user', password: 'synthetic-password', turnstileToken }),
  });
}

test('login success stores only token hash and fixed 1800 second expiry', async () => {
  const restore = installSiteverify({ success: true, hostname: 'case.test', action: 'login' });
  try {
    const db = new MemoryDb();
    const response = await worker.fetch(loginRequest(), env(db));
    assert.equal(response.status, 200);
    assert.deepEqual(await response.json(), { ok: true });
    const cookie = response.headers.get('Set-Cookie') ?? '';
    assert.match(cookie, /^__Host-cdc-session=[a-f0-9]{64}; Path=\/; HttpOnly; Secure; SameSite=Strict; Max-Age=1800$/);
    const [, token] = cookie.match(/=([a-f0-9]{64})/) ?? [];
    assert.ok(token);
    const { createHash } = await import('node:crypto');
    const hash = createHash('sha256').update(token).digest('hex');
    const session = db.sessions.get(hash);
    assert.ok(session);
    assert.equal(session.expires_at, session.issued_at + 1800);
    assert.equal(db.sessions.has(token), false);
    assert.deepEqual(db.events, ['login_success']);
  } finally { restore(); }
});

test('Turnstile hostname and action must match the current login', async () => {
  const restore = installSiteverify({ success: true, hostname: 'other.test', action: 'login' });
  try {
    const response = await worker.fetch(loginRequest(), env());
    assert.equal(response.status, 401);
    assert.equal(response.headers.get('Set-Cookie'), null);
  } finally { restore(); }
});

test('central invalid result returns a generic failure and no cookie', async () => {
  const restore = installSiteverify({ success: true, hostname: 'case.test', action: 'login' });
  try {
    const response = await worker.fetch(loginRequest(), env(new MemoryDb(), { ok: false, code: 'invalid' }));
    assert.equal(response.status, 401);
    assert.deepEqual(await response.json(), { ok: false, error: 'Unable to sign in' });
    assert.equal(response.headers.get('Set-Cookie'), null);
  } finally { restore(); }
});

test('missing bindings fail closed and do not serve the app', async () => {
  let fetched = false;
  const response = await worker.fetch(new Request('https://case.test/'), { ASSETS: { fetch: async () => { fetched = true; return new Response('should not serve'); } } });
  assert.equal(response.status, 503);
  assert.equal(fetched, false);
});

test('session fails closed after local disable or mapping deletion', async () => {
  const db = new MemoryDb();
  const restore = installSiteverify({ success: true, hostname: 'case.test', action: 'login' });
  try {
    const login = await worker.fetch(loginRequest(), env(db));
    const cookie = login.headers.get('Set-Cookie')!.split(';')[0];
    assert.equal((await worker.fetch(new Request('https://case.test/api/auth/session', { headers: { Cookie: cookie } }), env(db))).status, 200);
    db.userEnabled = false;
    assert.deepEqual(await (await worker.fetch(new Request('https://case.test/api/auth/session', { headers: { Cookie: cookie } }), env(db))).json(), { authenticated: false });
    db.userEnabled = true;
    db.mapped = false;
    assert.deepEqual(await (await worker.fetch(new Request('https://case.test/api/auth/session', { headers: { Cookie: cookie } }), env(db))).json(), { authenticated: false });
    db.mapped = true;
    db.roleAssigned = false;
    assert.deepEqual(await (await worker.fetch(new Request('https://case.test/api/auth/session', { headers: { Cookie: cookie } }), env(db))).json(), { authenticated: false });
  } finally { restore(); }
});

test('logout deletes a known session and keeps cookies for unknown sessions', async () => {
  const db = new MemoryDb();
  const restore = installSiteverify({ success: true, hostname: 'case.test', action: 'login' });
  try {
    const login = await worker.fetch(loginRequest(), env(db));
    const cookie = login.headers.get('Set-Cookie')!.split(';')[0];
    const logout = await worker.fetch(new Request('https://case.test/api/auth/logout', { method: 'POST', headers: { Origin: 'https://case.test', 'Sec-Fetch-Site': 'same-origin', Cookie: cookie } }), env(db));
    assert.equal(logout.status, 200);
    assert.match(logout.headers.get('Set-Cookie') ?? '', /Max-Age=0/);
    assert.deepEqual(db.events, ['login_success', 'logout_success']);
    const unknown = await worker.fetch(new Request('https://case.test/api/auth/logout', { method: 'POST', headers: { Origin: 'https://case.test', Cookie: '__Host-cdc-session=' + 'a'.repeat(64) } }), env(db));
    assert.equal(unknown.status, 200);
    assert.equal(unknown.headers.get('Set-Cookie'), null);
  } finally { restore(); }
});

test('login and data pages receive separate CSP policies', async () => {
  let assetPath = '';
  const loginEnv = env(); loginEnv.ASSETS.fetch = async request => { assetPath = new URL(request.url).pathname; return new Response('login'); };
  const login = await worker.fetch(new Request('https://case.test/auth/login'), loginEnv);
  assert.equal(login.status, 200);
  assert.equal(assetPath, '/auth/login');
  assert.match(login.headers.get('Content-Security-Policy') ?? '', /script-src 'self' https:\/\/challenges\.cloudflare\.com/);
  assert.match(login.headers.get('Content-Security-Policy') ?? '', /frame-src https:\/\/challenges\.cloudflare\.com/);
  const data = await worker.fetch(new Request('https://case.test/', { headers: { Accept: 'text/html' } }), env());
  assert.equal(data.status, 302);
  assert.match(data.headers.get('Content-Security-Policy') ?? '', /connect-src 'self'/);
  assert.doesNotMatch(data.headers.get('Content-Security-Policy') ?? '', /challenges\.cloudflare\.com/);
});

test('cross-site login and logout are rejected; omitted Fetch Metadata remains compatible', async () => {
  const restore = installSiteverify({ success: true, hostname: 'case.test', action: 'login' });
  try {
    const crossSite = loginRequest();
    const headers = new Headers(crossSite.headers); headers.set('Sec-Fetch-Site', 'cross-site');
    assert.equal((await worker.fetch(new Request(crossSite, { headers }), env())).status, 403);
    const logout = await worker.fetch(new Request('https://case.test/api/auth/logout', { method: 'POST', headers: { Origin: 'https://case.test', 'Sec-Fetch-Site': 'cross-site' } }), env());
    assert.equal(logout.status, 403);
    const legacy = loginRequest();
    const legacyHeaders = new Headers(legacy.headers); legacyHeaders.delete('Sec-Fetch-Site');
    assert.equal((await worker.fetch(new Request(legacy, { headers: legacyHeaders }), env())).status, 200);
  } finally { restore(); }
});

test('a caller cannot evade the IP login limit by rotating usernames', async () => {
  const restore = installSiteverify({ success: true, hostname: 'case.test', action: 'login' });
  try {
    const db = new MemoryDb();
    let lastStatus = 0;
    for (let index = 0; index < 5; index++) {
      const request = new Request('https://case.test/api/auth/login', {
        method: 'POST', headers: { Origin: 'https://case.test', 'Content-Type': 'application/json', 'CF-Connecting-IP': '192.0.2.5' },
        body: JSON.stringify({ username: `synthetic-${index}`, password: 'synthetic-password', turnstileToken: 'synthetic-challenge' }),
      });
      lastStatus = (await worker.fetch(request, env(db))).status;
    }
    assert.equal(lastStatus, 429);
  } finally { restore(); }
});

test('invalid binding or missing public widget key prevents serving authenticated routes', async () => {
  for (const changes of [{AUTH:'placeholder'}, {TURNSTILE_SITE_KEY:''}]) {
    const response = await worker.fetch(new Request('https://case.test/'), {...env(), ...changes});
    assert.equal(response.status,503);
  }
});
