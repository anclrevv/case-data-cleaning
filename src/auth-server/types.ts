export type AuthResult =
  | { ok: true; userId: string; status: 'active'; allowed: true }
  | { ok: false; code: 'invalid' | 'unavailable' };

export interface AuthBinding {
  authenticate(input: { siteId: string; siteSecret: string; username: string; password: string; ip: string }): Promise<unknown>;
}

export interface D1Result<T = Record<string, unknown>> {
  results?: T[];
  success?: boolean;
  meta?: { changes?: number; last_row_id?: number };
}

export interface D1Statement {
  bind(...values: unknown[]): D1Statement;
  first<T = Record<string, unknown>>(): Promise<T | null>;
  run<T = Record<string, unknown>>(): Promise<D1Result<T>>;
}

export interface D1Database {
  prepare(query: string): D1Statement;
  batch<T = unknown>(statements: D1Statement[]): Promise<D1Result<T>[]>;
}

export interface AuthEnv {
  ASSETS: { fetch(request: Request): Promise<Response> };
  DB: D1Database;
  AUTH: AuthBinding;
  AUTH_SITE_ID: string;
  AUTH_SITE_SECRET: string;
  TURNSTILE_SITE_KEY: string;
  TURNSTILE_SECRET_KEY: string;
}
