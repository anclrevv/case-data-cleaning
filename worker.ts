import { handleAuth, securityHeaders } from './src/auth-server/auth.ts';
import type { AuthEnv } from './src/auth-server/types.ts';

type WorkerEnv = { ASSETS: { fetch(request: Request): Promise<Response> } } & Record<string, unknown>;

export default {
  async fetch(request: Request, env: WorkerEnv): Promise<Response> {
    const authResponse = await handleAuth(request, env as unknown as AuthEnv);
    const path = new URL(request.url).pathname;
    const isLogin = path === '/auth/login' || path === '/auth/login.html';
    if (authResponse) return securityHeaders(authResponse, isLogin);
    // Static Assets resolves extensionless HTML paths; rewriting to .html
    // causes its canonical redirect to loop back to /auth/login.
    const response = await env.ASSETS.fetch(request);
    return securityHeaders(response, isLogin);
  },
};
