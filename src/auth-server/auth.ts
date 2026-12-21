import {maintenance} from './maintenance.ts';
import type { AuthBinding, AuthEnv, AuthResult, D1Statement } from './types.ts';

const COOKIE = '__Host-cdc-session';
const TTL = 1800;
const MAX_BODY = 8192;
const USER_RE = /^[^\s\u0000-\u001f\u007f]{1,128}$/;
const COOKIE_RE = /(?:^|;\s*)__Host-cdc-session=([A-Fa-f0-9]{64})(?:;|$)/;

const json = (body: object, status = 200, headers: HeadersInit = {}) => new Response(JSON.stringify(body), {
  status, headers: { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store', ...headers },
});
const unavailable = () => json({ ok: false, error: 'Unable to sign in' }, 503);

function validOrigin(request: Request): boolean {
  return request.headers.get('Origin') === new URL(request.url).origin;
}

function sameSiteMutation(request: Request): boolean {
  const site = request.headers.get('Sec-Fetch-Site');
  return site === null || site === 'same-origin';
}

function cookieToken(request: Request): string | null {
  const value = request.headers.get('Cookie')?.match(COOKIE_RE)?.[1];
  return value ?? null;
}

async function digest(value: string): Promise<string> {
  const bytes = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(value));
  return [...new Uint8Array(bytes)].map((b) => b.toString(16).padStart(2, '0')).join('');
}

function randomToken(): string {
  const bytes = crypto.getRandomValues(new Uint8Array(32));
  return [...bytes].map((b) => b.toString(16).padStart(2, '0')).join('');
}

function sessionCookie(token: string): string {
  return `${COOKIE}=${token}; Path=/; HttpOnly; Secure; SameSite=Strict; Max-Age=${TTL}`;
}

async function requireRevocationTriggers(env: AuthEnv): Promise<void> {
  const row = await env.DB.prepare(`SELECT COUNT(*) AS count FROM sqlite_master
    WHERE type = 'trigger' AND name IN ('auth_revoke_sessions_when_user_disabled',
      'auth_revoke_sessions_when_mapping_deleted', 'auth_revoke_sessions_when_mapping_changed',
      'auth_epoch_user_enabled_changed', 'auth_epoch_mapping_changed', 'auth_epoch_mapping_deleted', 'auth_epoch_role_deleted')`)
    .first<{ count: number }>();
  if (row?.count !== 7) throw new Error('revocation triggers unavailable');
}

async function currentUser(request: Request, env: AuthEnv): Promise<{ localId: string; centralId: string; admin:number; username: string | null; issuedAt: number; expiresAt: number } | null> {
  const token = cookieToken(request);
  if (!token) return null;
  await requireRevocationTriggers(env);
  const now = Math.floor(Date.now() / 1000);
  const row = await env.DB.prepare(`
    SELECT s.local_user_id AS localId, s.central_user_id AS centralId,
      EXISTS (SELECT 1 FROM auth_user_roles ar WHERE ar.local_user_id=u.id AND ar.role='admin') AS admin,
      s.login_name AS username, s.issued_at AS issuedAt, s.expires_at AS expiresAt
    FROM auth_sessions s
    JOIN auth_local_users u ON u.id = s.local_user_id AND u.enabled = 1
    JOIN auth_user_map m ON m.central_user_id = s.central_user_id
      AND m.local_user_id = s.local_user_id AND m.enabled = 1
    WHERE s.token_hash = ? AND s.issued_at <= ? AND s.expires_at > ?
      AND EXISTS (SELECT 1 FROM auth_user_roles ur JOIN auth_roles r ON r.role = ur.role WHERE ur.local_user_id = u.id AND ur.role IN ('admin', 'operator'))
      AND s.expires_at = s.issued_at + 1800
    LIMIT 1`).bind(await digest(token), now, now).first<{ localId: string; centralId: string; admin:number; username: string | null; issuedAt: number; expiresAt: number }>();
  return row && typeof row.localId === 'string' && typeof row.centralId === 'string' &&
    typeof row.issuedAt === 'number' && typeof row.expiresAt === 'number' ? row : null;
}

function writeAudit(env: AuthEnv, event: string, localId: string | null): D1Statement {
  return env.DB.prepare('INSERT INTO auth_audit(event, actor_local_user_id, subject_local_user_id, created_at) VALUES (?, ?, ?, ?)')
    .bind(event, localId, localId, Math.floor(Date.now() / 1000));
}

async function rateLimited(env: AuthEnv, key: string): Promise<boolean> {
  const now = Math.floor(Date.now() / 1000);
  const keyHash = await digest(key);
  const updated = await env.DB.prepare(`INSERT INTO auth_login_limits(key_hash, window_started_at, attempts, blocked_until)
    VALUES (?, ?, 1, NULL)
    ON CONFLICT(key_hash) DO UPDATE SET
      attempts = CASE WHEN auth_login_limits.window_started_at <= ? THEN 1 ELSE auth_login_limits.attempts + 1 END,
      blocked_until = CASE
        WHEN auth_login_limits.blocked_until > ? THEN auth_login_limits.blocked_until
        WHEN auth_login_limits.window_started_at <= ? THEN NULL
        WHEN auth_login_limits.attempts + 1 >= 5 THEN ? ELSE auth_login_limits.blocked_until END,
      window_started_at = CASE WHEN auth_login_limits.window_started_at <= ? THEN ? ELSE auth_login_limits.window_started_at END`)
    .bind(keyHash, now, now - 900, now, now - 900, now + 900, now - 900, now).run();
  if (updated.success === false) throw new Error('rate limit update failed');
  const row = await env.DB.prepare('SELECT blocked_until, attempts FROM auth_login_limits WHERE key_hash = ?').bind(keyHash).first<{ blocked_until: number | null; attempts: number }>();
  if (!row || typeof row.attempts !== 'number') throw new Error('rate limit query failed');
  return (row.blocked_until != null && row.blocked_until > now) || row.attempts >= 5;
}

async function verifyTurnstile(token: string, request: Request, env: AuthEnv): Promise<boolean> {
  const ip = request.headers.get('CF-Connecting-IP') ?? '';
  const body = new URLSearchParams({ secret: env.TURNSTILE_SECRET_KEY, response: token });
  if (ip && ip.length <= 64) body.set('remoteip', ip);
  const response = await fetch('https://challenges.cloudflare.com/turnstile/v0/siteverify', {
    method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' }, body,
  });
  if (!response.ok) return false;
  const result: unknown = await response.json();
  if (!result || typeof result !== 'object') return false;
  const data = result as Record<string, unknown>;
  return data.success === true && data.hostname === new URL(request.url).hostname && data.action === 'login';
}

function parseCentralResult(value: unknown): AuthResult {
  if (!value || typeof value !== 'object') return { ok: false, code: 'unavailable' };
  const result = value as Record<string, unknown>;
  if (result.ok === true && result.status === 'active' && result.allowed === true &&
      typeof result.userId === 'string' && result.userId.length > 0 && result.userId.length <= 200) {
    return { ok: true, userId: result.userId, status: 'active', allowed: true };
  }
  if (result.ok === false && result.code === 'invalid') return { ok: false, code: 'invalid' };
  return { ok: false, code: 'unavailable' };
}

async function login(request: Request, env: AuthEnv): Promise<Response> {
  if (!validOrigin(request) || !sameSiteMutation(request) || request.headers.get('Content-Type')?.split(';')[0].trim().toLowerCase() !== 'application/json') {
    return json({ ok: false, error: 'Unable to sign in' }, 403);
  }
  try { await requireRevocationTriggers(env); } catch { return unavailable(); }
  const length = Number(request.headers.get('Content-Length') ?? 0);
  if (length > MAX_BODY) return json({ ok: false, error: 'Unable to sign in' }, 400);
  let data: unknown;
  try {
    if (!request.body) return json({ ok: false, error: 'Unable to sign in' }, 400);
    const reader = request.body.getReader();
    const chunks: Uint8Array[] = [];
    let total = 0;
    while (true) {
      const { value, done } = await reader.read();
      if (done) break;
      total += value.byteLength;
      if (total > MAX_BODY) { await reader.cancel(); return json({ ok: false, error: 'Unable to sign in' }, 400); }
      chunks.push(value);
    }
    const bytes = new Uint8Array(total);
    let offset = 0;
    for (const chunk of chunks) { bytes.set(chunk, offset); offset += chunk.byteLength; }
    data = JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(bytes));
  } catch { return json({ ok: false, error: 'Unable to sign in' }, 400); }
  if (!data || typeof data !== 'object') return json({ ok: false, error: 'Unable to sign in' }, 400);
  const body = data as Record<string, unknown>;
  const { username, password, turnstileToken } = body;
  if (typeof username !== 'string' || !USER_RE.test(username) || typeof password !== 'string' || password.length < 1 || password.length > 1024 ||
      typeof turnstileToken !== 'string' || turnstileToken.length < 1 || turnstileToken.length > 4096) {
    return json({ ok: false, error: 'Unable to sign in' }, 400);
  }
  const ip = request.headers.get('CF-Connecting-IP') ?? 'unknown';
  if (ip.length > 64) return json({ ok: false, error: 'Unable to sign in' }, 400);
  let ipLimited: boolean;
  let accountLimited: boolean;
  try {
    ipLimited = await rateLimited(env, `ip\n${ip}`);
    accountLimited = await rateLimited(env, `account\n${ip}\n${username.toLowerCase()}`);
  } catch { return unavailable(); }
  if (ipLimited || accountLimited) return json({ ok: false, error: 'Unable to sign in' }, 429);
  try {
    if (!(await verifyTurnstile(turnstileToken, request, env))) {
      await writeAudit(env, 'login_denied', null).run();
      return json({ ok: false, error: 'Unable to sign in' }, 401);
    }
    let central: AuthResult;
    try {
      central = parseCentralResult(await env.AUTH.authenticate({ siteId: env.AUTH_SITE_ID, siteSecret: env.AUTH_SITE_SECRET, username, password, ip }));
    } catch { central = { ok: false, code: 'unavailable' }; }
    if (central.ok === false && central.code === 'unavailable') return unavailable();
    if (central.ok === false) {
      await writeAudit(env, 'login_denied', null).run();
      return json({ ok: false, error: 'Unable to sign in' }, 401);
    }
    const mapping = await env.DB.prepare(`SELECT m.local_user_id AS localId, u.authorization_epoch AS epoch FROM auth_user_map m
      JOIN auth_local_users u ON u.id = m.local_user_id
      WHERE m.central_user_id = ? AND m.enabled = 1 AND u.enabled = 1
        AND EXISTS (SELECT 1 FROM auth_user_roles ur JOIN auth_roles r ON r.role = ur.role WHERE ur.local_user_id = u.id AND ur.role IN ('admin', 'operator'))
      LIMIT 1`).bind(central.userId).first<{ localId: string; epoch: number }>();
    if (!mapping || typeof mapping.localId !== 'string' || !Number.isSafeInteger(mapping.epoch)) {
      await writeAudit(env, 'login_denied', null).run();
      return json({ ok: false, error: 'Unable to sign in' }, 401);
    }
    const token = randomToken();
    const tokenHash = await digest(token);
    const now = Math.floor(Date.now() / 1000);
    const batch = await env.DB.batch([
      env.DB.prepare(`INSERT INTO auth_sessions(token_hash, local_user_id, central_user_id, issued_at, expires_at, login_name)
        SELECT ?, m.local_user_id, m.central_user_id, ?, ?, ? FROM auth_user_map m
        JOIN auth_local_users u ON u.id = m.local_user_id
        WHERE m.central_user_id = ? AND m.local_user_id = ? AND m.enabled = 1 AND u.enabled = 1
          AND u.authorization_epoch = ?
          AND EXISTS (SELECT 1 FROM auth_user_roles ur JOIN auth_roles r ON r.role = ur.role WHERE ur.local_user_id = u.id AND ur.role IN ('admin', 'operator'))`)
        .bind(tokenHash, now, now + TTL, username, central.userId, mapping.localId, mapping.epoch),
      env.DB.prepare(`INSERT INTO auth_audit(event, actor_local_user_id, subject_local_user_id, created_at)
        SELECT 'login_success', ?, ?, ? WHERE EXISTS (SELECT 1 FROM auth_sessions WHERE token_hash = ?)`)
        .bind(mapping.localId, mapping.localId, now, tokenHash),
    ]);
    if (batch.length !== 2 || batch.some((result) => result.success !== true || result.meta?.changes !== 1)) return unavailable();
    return json({ ok: true }, 200, { 'Set-Cookie': sessionCookie(token) });
  } catch { return unavailable(); }
}

export async function handleAuth(request: Request, env: AuthEnv): Promise<Response | null> {
  const url = new URL(request.url);
  if (!env?.DB || typeof env.AUTH?.authenticate !== 'function' || !env.TURNSTILE_SITE_KEY || !env.AUTH_SITE_ID || !env.AUTH_SITE_SECRET || !env.TURNSTILE_SECRET_KEY) return unavailable();
  if (url.pathname === '/auth/config' && request.method === 'GET') {
    if (!env.TURNSTILE_SITE_KEY) return unavailable();
    return json({ siteKey: env.TURNSTILE_SITE_KEY });
  }
  if (url.pathname === '/api/auth/login' && request.method === 'POST') return login(request, env);
  if (url.pathname === '/api/auth/session' && request.method === 'GET') {
    try {
      const session = await currentUser(request, env);
      return json(session ? { authenticated: true, serverNowMs: Date.now(), username: session.username, admin:session.admin===1, issuedAt: session.issuedAt, expiresAt: session.expiresAt } : { authenticated: false });
    } catch { return unavailable(); }
  }
  if(url.pathname==='/api/profiles'||url.pathname==='/api/maintenance'){
    try{
      const session=await currentUser(request,env);
      if(!session)return json({error:'請重新登入'},401);
      return await maintenance(request,env,session,await digest(cookieToken(request)!));
    }catch{return json({error:'設定服務暫時無法使用'},503)}
  }
  if (url.pathname === '/api/auth/logout' && request.method === 'POST') {
    if (!validOrigin(request) || !sameSiteMutation(request)) return json({ ok: false, error: 'Unable to sign out' }, 403);
    const token = cookieToken(request);
    try {
      if (token) {
        const hash = await digest(token);
        const existing = await env.DB.prepare('SELECT local_user_id AS localId FROM auth_sessions WHERE token_hash = ?').bind(hash).first<{ localId: string }>();
        if (!existing) return json({ ok: true });
        const result = await env.DB.batch([
          env.DB.prepare('DELETE FROM auth_sessions WHERE token_hash = ?').bind(hash),
          env.DB.prepare('INSERT INTO auth_audit(event, actor_local_user_id, subject_local_user_id, created_at) VALUES (\'logout_success\', ?, ?, ?)')
            .bind(existing.localId, existing.localId, Math.floor(Date.now() / 1000)),
        ]);
        if (result.length !== 2 || result.some((item) => item.success === false) || result[0].meta?.changes !== 1) {
          return json({ ok: false, error: 'Unable to sign out' }, 503);
        }
      } else {
        return json({ ok: true });
      }
      return json({ ok: true }, 200, { 'Set-Cookie': `${COOKIE}=; Path=/; HttpOnly; Secure; SameSite=Strict; Max-Age=0` });
    } catch { return json({ ok: false, error: 'Unable to sign out' }, 503); }
  }
  if (url.pathname.startsWith('/api/')) return json({ error: 'Not Found' }, 404);
  if (url.pathname !== '/auth/login' && url.pathname !== '/auth/login.html' && !url.pathname.startsWith('/assets/')) {
    // Login-only bundles may be shared by the static build; other auth pages remain unavailable.
    if (url.pathname.startsWith('/auth/')) return new Response('Not Found', { status: 404 });
  }
  if (url.pathname === '/auth/login' || url.pathname === '/auth/login.html' || url.pathname.startsWith('/assets/') || url.pathname === '/favicon.ico') {
    if (request.method !== 'GET' && request.method !== 'HEAD') return new Response('Method Not Allowed', { status: 405, headers: { Allow: 'GET, HEAD' } });
    return null;
  }
  if (request.method !== 'GET' && request.method !== 'HEAD') return new Response('Method Not Allowed', { status: 405, headers: { Allow: 'GET, HEAD' } });
  try {
    if (!(await currentUser(request, env))) {
      if (request.headers.get('Accept')?.includes('text/html')) return Response.redirect(new URL('/auth/login', url), 302);
      return new Response('Unauthorized', { status: 401, headers: { 'Cache-Control': 'no-store' } });
    }
    return null;
  } catch { return unavailable(); }
}

export function securityHeaders(response: Response, isLogin: boolean): Response {
  const headers = new Headers(response.headers);
  const csp = isLogin
    ? "default-src 'self'; script-src 'self' https://challenges.cloudflare.com; style-src 'self'; img-src 'self' data: https://challenges.cloudflare.com; connect-src 'self' https://challenges.cloudflare.com; frame-src https://challenges.cloudflare.com; worker-src 'self'; object-src 'none'; base-uri 'none'; frame-ancestors 'none'; form-action 'self'"
    : "default-src 'self'; script-src 'self'; style-src 'self'; img-src 'self' data:; connect-src 'self'; worker-src 'self'; object-src 'none'; base-uri 'none'; frame-ancestors 'none'; form-action 'none'";
  headers.set('Content-Security-Policy', csp);
  headers.set('X-Content-Type-Options', 'nosniff');
  headers.set('Referrer-Policy', 'no-referrer');
  headers.set('Permissions-Policy', 'camera=(), microphone=(), geolocation=()');
  headers.set('Cache-Control', 'no-store');
  return new Response(response.body, { status: response.status, statusText: response.statusText, headers });
}
