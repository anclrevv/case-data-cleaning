import {cleanRows,outputColumns} from './engine.ts';
import type {ParsedWorkbook} from './xlsx-io.ts';
import type {Profile} from './templates.ts';

export type CompareRequest={before:Profile;after:Profile;buffer:ArrayBuffer};
export type Difference={row:number;field:string;before:string;after:string};
export type Comparison={orderChanges:number;retained:number;removed:number;changedRows:number;changedCells:number;phoneDelta:number;examples:Difference[]};
export type CompareResponse={report:Comparison}|{error:string};

// Standard input columns isolate changes in cleaning behaviour from import mapping.
export function compareWorkbook(file:ParsedWorkbook,before:Profile,after:Profile):Comparison{
 const {headers,rows,legacyRuleText}=file;
 if(rows.length>10000||rows.length*headers.length>200000)throw Error('雙版本比對上限為一萬列及二十萬格，請使用較小的測試檔。');
 const old=cleanRows(headers,rows,legacyRuleText,{profile:before});
 const next=cleanRows(headers,rows,legacyRuleText,{profile:after});
 if(old.rows.length!==next.rows.length)throw Error('版本間列數不符');
 const result:Comparison={orderChanges:next.columns.filter((field,i)=>old.columns[i]!==field).length,retained:next.rows.length,removed:next.removedTrailingRows,changedRows:0,changedCells:0,phoneDelta:0,examples:[]};
 for(let i=0;i<next.rows.length;i++){
  let changed=false;
  for(const field of outputColumns){
   const a=old.rows[i][field],b=next.rows[i][field];
   if(a===b)continue;
   result.changedCells++;changed=true;
   if(/^Clean_(連絡電話|手機|聯絡人電話)$/.test(field)){
    result.phoneDelta+=Number(b==null||b==='')-Number(a==null||a==='');
   }
   const show=(v:unknown)=>v==null?'缺值':v===''?'空字串':String(v);
   if(result.examples.length<20)result.examples.push({row:i+2,field,before:show(a),after:show(b)});
  }
  if(changed)result.changedRows++;
 }
 return result;
}
