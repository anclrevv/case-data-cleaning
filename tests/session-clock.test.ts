import test from 'node:test';
import assert from 'node:assert/strict';
import {sessionDeadline} from '../src/auth-client/session.ts';
const issuedAt=1800000000, expiresAt=issuedAt+1800;
const session={issuedAt,expiresAt,serverNowMs:issuedAt*1000+250};
test('驗證以伺服器簽發與到期時間計算，重新驗證不延長期限',()=>{
 const deadline=sessionDeadline(session,100);
 assert.equal(deadline,1799850);
 assert.equal(sessionDeadline({...session,serverNowMs:session.serverNowMs+60000},60100),deadline);
});
test('拒絕缺漏、未生效、逾期、超長或異常時間',()=>{
 for(const data of [null,{}, {issuedAt,expiresAt}, {...session,serverNowMs:expiresAt*1000},
  {...session,serverNowMs:issuedAt*1000-1},{...session,expiresAt:expiresAt+1},
  {...session,serverNowMs:NaN},{...session,issuedAt:String(issuedAt)}]){
  assert.equal(sessionDeadline(data,100),null);
 }
});
