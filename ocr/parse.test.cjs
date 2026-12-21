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

test('附加潛能標題被誤讀時不覆蓋主潛能三排',()=>{
 const full='諾斯凡雷恩手杖 (+8)\n武器分類：手杖\n攻擊力：+126 (110+16)\n可衝卷次數：0\n只潛能屬性\nBoss攻擊傷害：+30%\n迴避值：+49%\n物理攻擊力：+16\n貳失加潛能屬性\n物理攻擊力：+9%\n全屬性：+29%\n物理攻擊力：+69%';
 const detail='潛能屬性\nBoss攻擊傷害：+30%\n迴避值：+9%\n物理攻擊力：+16\n貳失加潛能屬性\n物理攻擊力：+9%\n全屬性：+2%\n物理攻擊力：+6%';
 const result=parser.merge(parser.parse(full),parser.parse(full,detail));
 assert.deepEqual(result.main.map(x=>[x.key,x.value]),[['boss',30],['evaP',9],['pad',16]]);
 assert.deepEqual(result.extra.map(x=>[x.key,x.value]),[['pRate',9],['allP',2],['pRate',6]]);
});

test('基礎魔攻 106 不被當成 10% 潛能，局部重讀可補缺的屬性',()=>{
 const full='雙重閃耀之星\n武器分類：閃耀之杖\n攻擊力：+68 (63+5)\n魔力：+106 (103+3)\nINT：+1\n可衝卷次數：7';
 assert.deepEqual(parser.parse(full).base.map(x=>[x.key,x.value]),[['pad',68],['mad',106],['int',1]]);
 const crop='裝備分類：帽子\nMaxHP：+217 (300-83)\nDEX：+22 (25-3)\n可衝卷次數：0';
 assert.deepEqual(parser.parseBase(crop).map(x=>[x.key,x.value]),[['hp',217],['dex',22]]);
 assert.deepEqual(parser.parseBase('故事狂熱者\nMaxHP/MP +100\n全屬性 +3'),[]);
});

test('數字局部重讀只確認相同數值與單位',()=>{
 assert.equal(parser.confirmedNumber('++2%',2,true),true);
 assert.equal(parser.confirmedNumber('++3%',2,true),false);
 assert.equal(parser.confirmedNumber('2+1',1,false,true),true);
 assert.equal(parser.confirmedNumber('+10%',10,true),true);
 assert.equal(parser.confirmedNumber('+10',10,true),false);
 assert.equal(parser.confirmedNumber('',7,false),false);
});

test('色彩定位的附加區可接受標題近似字',()=>{
 const main=parser.parseGroup('潛能屬性\n全屬性：+9%\nLUK：+14\n全屬性：+6%','main');
 const extra=parser.parseGroup('遇加潛能屬性\nLUK：+39%\nLUK：+8\nLUK：+12','extra');
 assert.deepEqual(main.map(x=>[x.key,x.value]),[['allP',9],['luk',14],['allP',6]]);
 assert.deepEqual(extra.map(x=>[x.key,x.value]),[['lukP',3],['luk',8],['luk',12]]);
});
