// Synthetic workerd integration; outbound traffic is intercepted and denied except the stubbed URL.
import { Miniflare, convertV4MiniflareOptions } from 'miniflare';
import { build } from 'esbuild';
import { readFileSync } from 'node:fs';
import assert from 'node:assert/strict';

const serve = process.argv.includes('--serve');
const bundled = await build({entryPoints:['worker.ts'],bundle:true,write:false,format:'esm',platform:'browser',target:'es2022'});
const fakeAuth = `import {WorkerEntrypoint} from 'cloudflare:workers';
export class AuthService extends WorkerEntrypoint { async authenticate(input) {
  if (input.siteId !== 'synthetic-site' || input.siteSecret !== 'synthetic-secret' || input.username !== 'synthetic-user' || input.password !== 'synthetic-password') return {ok:false,code:'invalid'};
  return {ok:true,userId:'synthetic-central',status:'active',allowed:true};
} }
export default { fetch(){ return new Response('not used', {status:404}); } };`;
const fakeChallenge = `export default { async fetch(request) {
  if (request.url !== 'https://challenges.cloudflare.com/turnstile/v0/siteverify') return new Response('blocked',{status:403});
  const body = await request.text();
  if (!body.includes('response=synthetic-challenge')) return Response.json({success:false});
  return Response.json({success:true,hostname:'${serve?'127.0.0.1':'case.test'}',action:'login'});
} };`;
const fakeAssets = `export default {fetch(){return new Response('synthetic asset');}};`;
const mf = new Miniflare(convertV4MiniflareOptions({...(serve?{host:'127.0.0.1',port:4182}:{}),workers:[
  {name:'site',modules:true,script:bundled.outputFiles[0].text,compatibilityDate:'2026-12-01',
    d1Databases:{DB:'synthetic-auth'}, serviceBindings:{AUTH:{name:'central',entrypoint:'AuthService'},ASSETS:serve?async request=>{
      const path=new URL(request.url).pathname;
      const file=path==='/auth/login'?'auth/login.html':path==='/'?'index.html':/^\/assets\/[\w.-]+$/.test(path)?path.slice(1):null;
      if(!file) return new Response('Not Found',{status:404});
      try { const type=file.endsWith('.html')?'text/html':file.endsWith('.css')?'text/css':'application/javascript'; return new Response(readFileSync(`dist/${file}`),{headers:{'content-type':type}}); }
      catch { return new Response('Not Found',{status:404}); }
    }:'assets'},outboundService:'challenge',
    bindings:{AUTH_SITE_ID:'synthetic-site',AUTH_SITE_SECRET:'synthetic-secret',TURNSTILE_SITE_KEY:'synthetic-key',TURNSTILE_SECRET_KEY:'synthetic-secret'}},
  {name:'central',modules:true,script:fakeAuth,compatibilityDate:'2026-12-01'},
  {name:'challenge',modules:true,script:fakeChallenge,compatibilityDate:'2026-12-01'},
  {name:'assets',modules:true,script:fakeAssets,compatibilityDate:'2026-12-01'},
]}));

function statements(sql) {
  const out=[]; let current='', inTrigger=false;
  for(const line of sql.split('\n')) {
    if (!current && /^\s*(?:--.*)?$/.test(line)) continue;
    current+=line+'\n';
    if (/^\s*CREATE TRIGGER\b/i.test(line)) inTrigger=true;
    if ((inTrigger && /^\s*END;\s*$/i.test(line)) || (!inTrigger && /;\s*$/.test(line))) {
      out.push(current); current=''; inTrigger=false;
    }
  }
  if(current.trim()) throw new Error('Incomplete migration statement');
  return out;
}

try {
  const db=await mf.getD1Database('DB','site');
  for(const name of ['0001_auth_identity.sql','0002_auth_sessions_and_revocation.sql','0003_seed_auth_roles.sql','0004_auth_revocation_epoch.sql','0005_session_login_name.sql','0006_maintenance.sql']) {
    for(const sql of statements(readFileSync(`migrations/${name}`,'utf8'))) await db.prepare(sql).run();
  }
  for(const sql of [
    "INSERT INTO auth_local_users(id,enabled,created_at,updated_at) VALUES ('synthetic-local',1,0,0)",
    "INSERT INTO auth_user_map(central_user_id,local_user_id,enabled,created_at,updated_at) VALUES ('synthetic-central','synthetic-local',1,0,0)",
    "INSERT INTO auth_user_roles(local_user_id,role) VALUES ('synthetic-local','operator')",
  ]) await db.prepare(sql).run();
  if (serve) {
    await db.prepare("INSERT INTO auth_user_roles(local_user_id,role) VALUES ('synthetic-local','admin')").run();
    await mf.ready;
    console.log('Synthetic local auth server ready on port 4182.');
    await new Promise(resolve=>{process.once('SIGINT',resolve);process.once('SIGTERM',resolve);});
  } else {
  const login=await mf.dispatchFetch('https://case.test/api/auth/login',{method:'POST',headers:{Origin:'https://case.test','Content-Type':'application/json','CF-Connecting-IP':'192.0.2.1'},body:JSON.stringify({username:'synthetic-user',password:'synthetic-password',turnstileToken:'synthetic-challenge'})});
  assert.equal(login.status,200);
  const cookie=login.headers.get('set-cookie')?.split(';')[0]; assert.ok(cookie);
  const session=await mf.dispatchFetch('https://case.test/api/auth/session',{headers:{Cookie:cookie}});
  assert.equal((await session.json()).authenticated,true);
  const config=(method,body,origin='https://case.test')=>mf.dispatchFetch('https://case.test/api/maintenance',{method,headers:{Origin:origin,Cookie:cookie,'Content-Type':'application/json'},body:body&&JSON.stringify(body)});
  assert.equal((await config('GET')).status,403);
  assert.equal((await config('POST',{})).status,403);
  await db.prepare("INSERT INTO auth_user_roles(local_user_id,role) VALUES ('synthetic-local','admin')").run();
  assert.equal((await config('GET')).status,200);
  assert.equal((await config('POST',{},'https://other.test')).status,403);
  const {baseline}=await import('../src/templates.ts');
  const key='p'+'a'.repeat(32);
  const draft={action:'draft',key,base:0,source:null,config:{...baseline(),name:'合成範本'}};
  assert.equal((await config('POST',{...draft,rows:[]})).status,400);
  assert.equal((await config('POST',{...draft,config:{...draft.config,rows:[]}})).status,400);
  assert.equal((await config('POST',draft)).status,200);
  assert.equal((await config('POST',draft)).status,409);
  const available=async()=> (await mf.dispatchFetch('https://case.test/api/profiles',{headers:{Cookie:cookie}})).json();
  assert.deepEqual(await available(),[]);
  const publish={action:'publish',key,base:1,source:1,config:null};
  assert.equal((await config('POST',{...publish,source:2})).status,409);
  assert.equal((await config('POST',publish)).status,200);
  const active=await available();
  assert.equal(active[0].id,2);
  assert.equal(active[0].actor,undefined);
  assert.equal((await config('POST',{...publish,action:'restore',source:2,base:2})).status,200);
  assert.deepEqual(await available(),active);
  assert.equal((await config('POST',{...draft,base:3,config:{...draft.config,enabled:false}})).status,200);
  assert.equal((await config('POST',{...publish,base:4,source:4})).status,200);
  assert.deepEqual(await available(),[]);
  const logout=await mf.dispatchFetch('https://case.test/api/auth/logout',{method:'POST',headers:{Origin:'https://case.test',Cookie:cookie}});
  assert.equal(logout.status,200);
  const after=await mf.dispatchFetch('https://case.test/api/auth/session',{headers:{Cookie:cookie}});
  assert.equal((await after.json()).authenticated,false);
  for(const [password,turnstileToken] of [['wrong-synthetic-password','synthetic-challenge'],['synthetic-password','invalid-synthetic-challenge']]) {
    const denied=await mf.dispatchFetch('https://case.test/api/auth/login',{method:'POST',headers:{Origin:'https://case.test','Content-Type':'application/json','CF-Connecting-IP':'192.0.2.1'},body:JSON.stringify({username:'synthetic-user',password,turnstileToken})});
    assert.equal(denied.status,401);
    assert.equal(denied.headers.get('set-cookie'),null);
  }
  assert.equal((await db.prepare('SELECT COUNT(*) AS n FROM auth_sessions').first()).n,0);
  console.log('Synthetic workerd RPC, local D1, login and logout passed.');
  }
} finally { await mf.dispose(); }
