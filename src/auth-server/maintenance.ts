import {exercise, object, validateProfile, type Profile, type Revision} from '../templates.ts';
import type {AuthEnv} from './types.ts';

function response(data:unknown,status=200){
 return Response.json(data,{status,headers:{'Cache-Control':'no-store'}});
}
const deny=()=>response({error:'僅管理員可操作'},403);
const conflict=()=>response({error:'設定已更新，請重新載入再編輯。'},409);
type Stored=Omit<Revision,'config'>&{config:string};
const recent='SELECT id, template_key AS key, action, config, actor, created, source FROM cleaning_revisions';
const latest='SELECT MAX(id) FROM cleaning_revisions GROUP BY template_key';
const published="SELECT MAX(id) FROM cleaning_revisions WHERE action='publish' GROUP BY template_key";
function decode(r:Stored):Revision{return {...r,config:validateProfile(JSON.parse(r.config))}}
async function readBody(request:Request){
 const reader=request.body?.getReader();
 if(!reader)throw Error();
 const decoder=new TextDecoder('utf-8',{fatal:true});
 let size=0,text='';
 for(;;){
  const {value,done}=await reader.read();
  if(done)break;
  size+=value.byteLength;
  if(size>24576){await reader.cancel();throw Error()}
  text+=decoder.decode(value,{stream:true});
 }
 return JSON.parse(text+decoder.decode()) as unknown;
}
export async function maintenance(request:Request,env:AuthEnv,session:{admin:number;localId:string},hash:string){
 const admin=session.admin===1;
 const path=new URL(request.url).pathname;
 const publicList=path==='/api/profiles';
 if(!publicList&&!admin)return deny();
 if(request.method==='GET'){
  const sql=publicList?`${recent} WHERE id IN (${published})`:
    `${recent} WHERE id IN (${published}) OR id IN (${latest}) OR id IN (SELECT id FROM cleaning_revisions ORDER BY id DESC LIMIT 50) ORDER BY id DESC`;
  const rows=(await env.DB.prepare(sql).run<Stored>()).results;
  if(!rows)throw Error();
  const list=rows.map(decode);
  return response(publicList?list.filter(r=>r.config.enabled).map(({id,key,config})=>({id,key,config})):list);
 }
 if(publicList||request.method!=='POST')return response({},405);
 if(!admin||request.headers.get('Origin')!==new URL(request.url).origin||
    (request.headers.get('Sec-Fetch-Site')??'same-origin')!=='same-origin'||
    request.headers.get('Content-Type')?.split(';')[0]!=='application/json')return deny();
 let body:unknown;
 try{body=await readBody(request)}catch{return response({error:'設定資料不合法或超過 24 KiB'},400)}
 if(!object(body)||Object.keys(body).sort().join()!=='action,base,config,key,source'||
   typeof body.key!=='string'||!/^p[a-f0-9]{32}$/.test(body.key)||!Number.isSafeInteger(body.base)||
   !['publish','draft','restore'].includes(String(body.action))||typeof body.action!=='string')return response({error:'操作格式錯誤'},400);
 const {key,action,base,source}=body;
 const prior=await env.DB.prepare(recent+' WHERE template_key=? ORDER BY id DESC LIMIT 1').bind(key).first<Stored>();
 if((prior?.id??0)!==base)return conflict();
 let config:Profile;
 if(action==='draft'){
  if(source!==null)return conflict();
  try{config=validateProfile(body.config as Profile)}catch{return response({error:'請檢查範本、欄位及算子設定'},400)}
 }else{
  if(!Number.isSafeInteger(source)||body.config!==null)return conflict();
  const ref=await env.DB.prepare(recent+' WHERE template_key=? AND id=?').bind(key,source).first<Stored>();
  if(!ref|| (action==='publish'&&(ref.id!==base||ref.action==='publish')) || (action==='restore'&&ref.action!=='publish'))return conflict();
  config=decode(ref).config;
 }
 if(action==='publish'){
  try{exercise(config)}catch{return response({error:'內建測試未通過，已停止發布'},422)}
 }
 // Recheck authority, session lifetime and revision atomically at the write.
 const result=await env.DB.prepare(`INSERT INTO cleaning_revisions(template_key,action,config,actor,created,source)
  SELECT ?,?,?,?,?,? WHERE COALESCE((SELECT MAX(id) FROM cleaning_revisions WHERE template_key=?),0)=?
  AND (?<>0 OR (SELECT count(DISTINCT template_key) FROM cleaning_revisions)<12)
  AND EXISTS (SELECT 1 FROM auth_sessions s JOIN auth_user_roles r ON r.local_user_id=s.local_user_id
    JOIN auth_local_users u ON u.id=s.local_user_id AND u.enabled=1
    JOIN auth_user_map m ON m.central_user_id=s.central_user_id AND m.local_user_id=u.id AND m.enabled=1
    WHERE s.token_hash=? AND s.issued_at<=unixepoch() AND s.expires_at>unixepoch()
      AND s.expires_at=s.issued_at+1800 AND r.role='admin' AND s.local_user_id=?)`)
  .bind(key,action,JSON.stringify(config),session.localId,Math.floor(Date.now()/1000),source,key,base,base,hash,session.localId).run();
 return result.success===true&&result.meta?.changes===1?response({ok:true,id:result.meta.last_row_id}):conflict();
}
