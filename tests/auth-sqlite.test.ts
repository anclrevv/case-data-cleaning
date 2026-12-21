import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { DatabaseSync } from 'node:sqlite';
import worker from '../worker.ts';

// Exercises the deployed SQL against SQLite, while retaining synthetic-only
// bindings. This does not claim to emulate D1's distributed behaviour.
class Statement {
  readonly db: DatabaseSync;
  readonly sql: string;
  values: unknown[] = [];
  constructor(db: DatabaseSync, sql: string) { this.db = db; this.sql = sql; }
  bind(...values: unknown[]) { this.values = values; return this; }
  async first() { return this.db.prepare(this.sql).get(...this.values as never[]) ?? null; }
  async run() {
    const result = this.db.prepare(this.sql).run(...this.values as never[]);
    return { success: true, meta: { changes: Number(result.changes) } };
  }
}

function syntheticEnvironment() {
  const sqlite = new DatabaseSync(':memory:');
  for (const name of ['0001_auth_identity.sql', '0002_auth_sessions_and_revocation.sql', '0003_seed_auth_roles.sql', '0004_auth_revocation_epoch.sql','0005_session_login_name.sql']) {
    sqlite.exec(readFileSync(new URL(`../migrations/${name}`, import.meta.url), 'utf8'));
  }
  sqlite.exec(`INSERT INTO auth_local_users(id,enabled,created_at,updated_at) VALUES ('local-test',1,0,0);
    INSERT INTO auth_user_map(central_user_id,local_user_id,enabled,created_at,updated_at) VALUES ('central-test','local-test',1,0,0);
    INSERT INTO auth_user_roles(local_user_id,role) VALUES ('local-test','operator');`);
  const db = {
    prepare: (sql: string) => new Statement(sqlite, sql),
    async batch(statements: Statement[]) {
      sqlite.exec('BEGIN');
      try { const results = []; for (const statement of statements) results.push(await statement.run()); sqlite.exec('COMMIT'); return results; }
      catch (error) { sqlite.exec('ROLLBACK'); throw error; }
    },
  };
  return { sqlite, env: {
    DB: db, AUTH: { authenticate: async () => ({ok:true,userId:'central-test',status:'active',allowed:true}) },
    AUTH_SITE_ID:'synthetic-site', AUTH_SITE_SECRET:'synthetic-secret', TURNSTILE_SITE_KEY:'synthetic-key', TURNSTILE_SECRET_KEY:'synthetic-secret',
    ASSETS: { fetch: async () => new Response('synthetic assets') },
  }};
}

function login(username = 'synthetic-user') {
  return new Request('https://case.test/api/auth/login', {
    method:'POST', headers:{Origin:'https://case.test','Sec-Fetch-Site':'same-origin','Content-Type':'application/json','CF-Connecting-IP':'192.0.2.1'},
    body:JSON.stringify({username,password:'synthetic-password',turnstileToken:'synthetic-token'}),
  });
}

test('SQLite migrations and real auth SQL preserve, authorize and revoke synthetic sessions', async () => {
  const {sqlite,env} = syntheticEnvironment();
  const originalFetch = globalThis.fetch;
  globalThis.fetch = async () => Response.json({success:true,hostname:'case.test',action:'login'});
  try {
    const response = await worker.fetch(login(), env);
    assert.equal(response.status, 200);
    const cookie = response.headers.get('set-cookie')?.split(';')[0];
    assert.ok(cookie);
    const stored = sqlite.prepare('SELECT token_hash, issued_at, expires_at FROM auth_sessions').get();
    assert.ok(stored);
    assert.equal(Number(stored.expires_at) - Number(stored.issued_at), 1800);
    assert.notEqual(stored.token_hash, cookie.split('=')[1]);
    const request = () => new Request('https://case.test/api/auth/session',{headers:{Cookie:cookie}});
    assert.equal((await (await worker.fetch(request(),env)).json() as {authenticated:boolean}).authenticated, true);
    sqlite.exec("DELETE FROM auth_user_roles WHERE local_user_id = 'local-test'");
    assert.equal((await (await worker.fetch(request(),env)).json() as {authenticated:boolean}).authenticated, false);
    sqlite.exec("INSERT INTO auth_user_roles(local_user_id,role) VALUES ('local-test','operator')");
    sqlite.exec("DELETE FROM auth_user_map WHERE central_user_id = 'central-test'");
    assert.equal((sqlite.prepare('SELECT count(*) AS n FROM auth_sessions').get() as {n:number}).n, 0);
    assert.equal((await (await worker.fetch(request(),env)).json() as {authenticated:boolean}).authenticated, false);
  } finally { globalThis.fetch = originalFetch; sqlite.close(); }
});

test('SQLite login limits reject repeated synthetic attempts even across usernames', async () => {
  const {sqlite,env} = syntheticEnvironment();
  const originalFetch = globalThis.fetch;
  globalThis.fetch = async () => Response.json({success:false});
  try {
    for (let index=0; index<4; index++) assert.equal((await worker.fetch(login(`synthetic-${index}`),env)).status, 401);
    assert.equal((await worker.fetch(login('synthetic-4'),env)).status, 429);
    assert.equal((sqlite.prepare('SELECT count(*) AS n FROM auth_sessions').get() as {n:number}).n, 0);
  } finally { globalThis.fetch = originalFetch; sqlite.close(); }
});

test('SQLite logout atomically deletes session and writes a synthetic audit event', async () => {
  const {sqlite,env} = syntheticEnvironment();
  const originalFetch = globalThis.fetch;
  globalThis.fetch = async () => Response.json({success:true,hostname:'case.test',action:'login'});
  try {
    const response = await worker.fetch(login(),env);
    const cookie = response.headers.get('set-cookie')?.split(';')[0];
    assert.ok(cookie);
    const logout = new Request('https://case.test/api/auth/logout', {method:'POST',headers:{Origin:'https://case.test',Cookie:cookie}});
    const result = await worker.fetch(logout,env);
    assert.equal(result.status,200);
    assert.match(result.headers.get('set-cookie') ?? '', /Max-Age=0/);
    assert.equal((sqlite.prepare('SELECT count(*) AS n FROM auth_sessions').get() as {n:number}).n,0);
    assert.equal((sqlite.prepare("SELECT count(*) AS n FROM auth_audit WHERE event='logout_success'").get() as {n:number}).n,1);
  } finally { globalThis.fetch = originalFetch; sqlite.close(); }
});

test('both login entry paths serve the login document with the isolated challenge policy', async () => {
  const {sqlite,env} = syntheticEnvironment();
  try {
    for (const path of ['/auth/login','/auth/login.html']) {
      const response = await worker.fetch(new Request(`https://case.test${path}`),env);
      assert.equal(response.status,200);
      assert.match(response.headers.get('content-security-policy') ?? '',/script-src 'self' https:\/\/challenges\.cloudflare\.com/);
    }
  } finally { sqlite.close(); }
});

test('missing revocation trigger fails closed for both login and existing sessions', async () => {
  const {sqlite,env} = syntheticEnvironment();
  const originalFetch = globalThis.fetch;
  globalThis.fetch = async () => Response.json({success:true,hostname:'case.test',action:'login'});
  try {
    const response = await worker.fetch(login(),env);
    assert.equal(response.status,200);
    const cookie = response.headers.get('set-cookie')?.split(';')[0];
    assert.ok(cookie);
    sqlite.exec('DROP TRIGGER auth_revoke_sessions_when_mapping_deleted');
    assert.equal((await worker.fetch(new Request('https://case.test/api/auth/session',{headers:{Cookie:cookie}}),env)).status,503);
    assert.equal((await worker.fetch(login(),env)).status,503);
  } finally { globalThis.fetch = originalFetch; sqlite.close(); }
});

test('authorization changes between lookup and session write invalidate the in-flight login', async () => {
  for (const mutation of [
    "UPDATE auth_local_users SET enabled=0 WHERE id='local-test'; UPDATE auth_local_users SET enabled=1 WHERE id='local-test'",
    "UPDATE auth_user_map SET enabled=0 WHERE local_user_id='local-test'; UPDATE auth_user_map SET enabled=1 WHERE local_user_id='local-test'",
    "DELETE FROM auth_user_roles WHERE local_user_id='local-test'; INSERT INTO auth_user_roles(local_user_id,role) VALUES ('local-test','operator')",
  ]) {
    const {sqlite,env} = syntheticEnvironment();
    const originalBatch = env.DB.batch.bind(env.DB);
    env.DB.batch = async statements => { sqlite.exec(mutation); return originalBatch(statements); };
    const originalFetch = globalThis.fetch;
    globalThis.fetch = async () => Response.json({success:true,hostname:'case.test',action:'login'});
    try {
      const response = await worker.fetch(login(),env);
      assert.equal(response.status,503);
      assert.equal(response.headers.get('set-cookie'),null);
      assert.equal((sqlite.prepare('SELECT count(*) AS n FROM auth_sessions').get() as {n:number}).n,0);
      assert.equal((sqlite.prepare("SELECT count(*) AS n FROM auth_audit WHERE event='login_success'").get() as {n:number}).n,0);
    } finally { globalThis.fetch = originalFetch; sqlite.close(); }
  }
});

test('only explicitly supported local roles can start or retain a synthetic session', async () => {
  for (const role of ['admin','operator']) {
    const {sqlite,env}=syntheticEnvironment();
    const originalFetch=globalThis.fetch;
    globalThis.fetch=async()=>Response.json({success:true,hostname:'case.test',action:'login'});
    try {
      sqlite.exec(`DELETE FROM auth_user_roles WHERE local_user_id='local-test'; INSERT INTO auth_user_roles(local_user_id,role) VALUES ('local-test','${role}')`);
      const allowed=await worker.fetch(login(`synthetic-${role}`),env);
      assert.equal(allowed.status,200);
      assert.ok(allowed.headers.get('set-cookie'));
    } finally { globalThis.fetch=originalFetch; sqlite.close(); }
  }
  for (const role of ['viewer','unexpected-role']) {
    const {sqlite,env} = syntheticEnvironment();
    const originalFetch = globalThis.fetch;
    globalThis.fetch = async () => Response.json({success:true,hostname:'case.test',action:'login'});
    try {
      if (role === 'unexpected-role') sqlite.exec("INSERT INTO auth_roles(role) VALUES ('unexpected-role')");
      const active = await worker.fetch(login(),env);
      const cookie=active.headers.get('set-cookie')?.split(';')[0];
      assert.ok(cookie);
      sqlite.exec(`DELETE FROM auth_user_roles WHERE local_user_id='local-test'; INSERT INTO auth_user_roles(local_user_id,role) VALUES ('local-test','${role}')`);
      const status=await worker.fetch(new Request('https://case.test/api/auth/session',{headers:{Cookie:cookie}}),env);
      assert.equal((await status.json() as {authenticated:boolean}).authenticated,false);
      const denied=await worker.fetch(login(`synthetic-${role}`),env);
      assert.equal(denied.status,401);
      assert.equal(denied.headers.get('set-cookie'),null);
    } finally { globalThis.fetch=originalFetch; sqlite.close(); }
  }
});
