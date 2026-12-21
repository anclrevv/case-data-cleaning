import { WorkerEntrypoint } from 'cloudflare:workers';
// Local service for the seeded-session test. No login can be issued here.
export class AuthService extends WorkerEntrypoint {
  authenticate() { return {ok:false, code:'invalid'}; }
}
export default {fetch() { return new Response(null, {status:404}); }};
