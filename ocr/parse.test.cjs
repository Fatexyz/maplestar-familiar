const assert=require('node:assert/strict');
const {test}=require('node:test');
const parser=require('./parse.js');

test('按楓星主潛能與附加潛能的合法數值校正 OCR',()=>{
 for(const [line,group,key,value] of [
  ['Boss攻擊傷害：+409%','main','boss',40],
  ['攻擊BOSS時傷害：+189%','extra','boss',18],
  ['物理攻擊力：+99%','extra','pRate',9],
  ['總傷害：+6%','extra','dmg',6],
  ['物理攻擊力：+16','main','pad',16],
  ['物理防禦力：+60','main','pdd',60],
  ['迴避值：+59%','extra','evaP',5]
 ]){
  const result=parser.stat(line,group);
  assert.deepEqual([result?.key,result?.value],[key,value],line);
 }
});

test('多參數觸發效果保留原文，不算成單一傷害屬性',()=>{
 const result=parser.stat('攻擊時3%機率恢復53 HP','extra');
 assert.equal(result.key,'other');
 assert.equal(result.unmodeled,true);
 assert.equal(result.raw,'攻擊時3%機率恢復53 HP');
});
