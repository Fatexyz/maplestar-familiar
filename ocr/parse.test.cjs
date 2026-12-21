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
  ['迴避值：+59%','extra','evaP',5],
  ['DEX：+406','extra','dexP',4]
 ]){
  const result=parser.stat(line,group);
  assert.deepEqual([result?.key,result?.value],[key,value],line);
 }
});

test('強化等級不混入裝備名稱，部分名稱與一字錯誤仍可搜尋',()=>{
 assert.equal(parser.nameKey('赤玉短刀 (+6)'),'赤玉短刀');
 const items=[[1312097,'夢幻龍之拉皮斯拉之斧'],[1332052,'赤玉短刀'],[1332156,'傳說赤玉短刀']];
 assert.equal(parser.searchNames('拉皮斯拉之薄',items)[0].id,1312097);
 assert.equal(parser.searchNames('赤玉',items)[0].id,1332052);
 assert.deepEqual(parser.parse('(傳說 道具)\nREQ LEV : 100\n武器分類：短劍').title,[]);
});

test('多參數觸發效果保留原文，不算成單一傷害屬性',()=>{
 const result=parser.stat('攻擊時3%機率恢復53 HP','extra');
 assert.equal(result.key,'other');
 assert.equal(result.unmodeled,true);
 assert.equal(result.raw,'攻擊時3%機率恢復53 HP');
});
