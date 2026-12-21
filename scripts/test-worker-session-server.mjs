// Ephemeral local-only harness. It never calls a remote Cloudflare API.
import { mkdtempSync, rmSync, writeFileSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createHash } from 'node:crypto';
import { spawn, spawnSync } from 'node:child_process';

const dir = mkdtempSync(join(tmpdir(), 'cdc-worker-session-'));
const config = 'worker-session-e2e/wrangler.local.jsonc';
const cli = 'node_modules/wrangler/bin/wrangler.js';
const migrations = ['0001_auth_identity.sql','0002_auth_sessions_and_revocation.sql','0003_seed_auth_roles.sql','0004_auth_revocation_epoch.sql','0005_session_login_name.sql'];
const now = Math.floor(Date.now()/1000);
const hash = createHash('sha256').update('a'.repeat(64)).digest('hex');
const seed = `INSERT INTO auth_local_users(id,enabled,created_at,updated_at) VALUES ('synthetic-local',1,0,0);
INSERT INTO auth_user_map(central_user_id,local_user_id,enabled,created_at,updated_at) VALUES ('synthetic-central','synthetic-local',1,0,0);
INSERT INTO auth_user_roles(local_user_id,role) VALUES ('synthetic-local','operator');
INSERT INTO auth_sessions(token_hash,local_user_id,central_user_id,issued_at,expires_at) VALUES ('${hash}','synthetic-local','synthetic-central',${now},${now+1800});`;
const sqlFile = join(dir,'setup.sql');
writeFileSync(sqlFile,migrations.map(name=>readFileSync(join('migrations',name),'utf8')).join('\n')+'\n'+seed);
const base = [cli,'d1','execute','synthetic-test-only','--local','--config',config,'--persist-to',dir,'--file',sqlFile];
const setup = spawnSync(process.execPath,base,{stdio:'inherit',env:{...process.env,WRANGLER_SEND_METRICS:'false'}});
if (setup.status !== 0) { rmSync(dir,{recursive:true,force:true}); process.exit(setup.status ?? 1); }
const child = spawn(process.execPath,[cli,'dev','--local','--config',config,'--config','worker-session-e2e/wrangler.deny.jsonc','--persist-to',dir,'--ip','127.0.0.1','--port','4181','--inspector-port','0'],{stdio:'inherit',env:{...process.env,WRANGLER_SEND_METRICS:'false'}});
const stop = () => child.kill('SIGTERM');
process.on('SIGINT',stop); process.on('SIGTERM',stop);
child.on('exit',code=>{rmSync(dir,{recursive:true,force:true});process.exit(code ?? 0);});
