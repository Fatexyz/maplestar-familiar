(function(root){
 'use strict';
 const clean=s=>String(s||'').normalize('NFKC').replace(/[\s·‧。|*「」『』【】［］]/g,'').replace(/[：；]/g,':');
 const nameKey=s=>clean(s).toLowerCase().replace(/[^\p{L}\p{N}]/gu,'').replace(/\+\d+$/,'');
 const percentKeys={pad:'pRate',mad:'mRate',str:'strP',dex:'dexP',int:'intP',luk:'lukP',all:'allP',hp:'hpP',mp:'mpP'};
 const validPercent=new Set([1,2,3,4,5,6,7,8,9,10,12,15,18,20,21,24,30,35,40]);
 const rules=[
  ['ied',/無視.{0,7}防[禦御]率|無視防[禦御]/i],
  ['boss',/BOSS.{0,4}攻[擊幸].{0,3}傷害|BOSS傷害|首領傷害/i],
  ['hi',/[暴爆]擊.{0,2}最大傷害|最大[暴爆]傷/i],
  ['lo',/[暴爆]擊.{0,2}最小傷害|最小[暴爆]傷/i],
  ['crit',/[暴爆]擊(機率|率)/i],
  ['all',/全屬性|所有屬性/i],
  ['pad',/物理[攻功]擊力|物理[攻功]擊|(?<!魔法)[攻功]擊力/i],
  ['mad',/魔法[攻功]擊力|魔法[攻功]擊|魔力/i],
  ['pdd',/物理防[禦御]力|物理防[禦御]/i],
  ['mdd',/魔法防[禦御]力|魔法防[禦御]/i],
  ['acc',/命中值|命中率/i],
  ['eva',/迴避值|迴避率|回避值/i],
  ['move',/移動速度/i],
  ['jump',/跳躍力/i],
  ['hp',/MaxHP|最大HP/i],
  ['mp',/MaxMP|最大MP/i],
  ['str',/STR|力量/i],
  ['dex',/DEX|敏捷/i],
  ['int',/INT|智力/i],
  ['luk',/LUK|幸運/i]
 ];
 function guessedPercent(digits){
  let n=Number(digits);
  if(validPercent.has(n))return {value:n,uncertain:false};
  let queue=[digits],seen=new Set(queue);
  for(let i=0;i<queue.length&&i<30;i++){
   const v=queue[i],next=[];
   if(v.endsWith('96')||v.endsWith('06'))next.push(v.slice(0,-2));
   if(v.endsWith('9')||v.endsWith('0'))next.push(v.slice(0,-1));
   if(v.startsWith('4')&&v.length>2)next.push(v.slice(1));
   for(const candidate of next){
    if(!candidate||seen.has(candidate))continue;
    if(validPercent.has(Number(candidate)))return {value:Number(candidate),uncertain:true};
    seen.add(candidate);queue.push(candidate);
   }
  }
  return null;
 }
 function stat(line,section){
  const raw=clean(line),hit=rules.find(([,re])=>re.test(raw));
  if(!hit||/^(?:REQ|PER|PREQ|RER|BEQ|RER)/i.test(raw))return null;
  const plus=raw.match(/(?:[:=]\+?|\+)(\d{1,8}(?:\.\d+)?)(%?)/)||
   (['ied','crit','boss','hi','lo'].includes(hit[0])?raw.match(/(?:率|傷害)(\d{1,8})(%?)/):null);
  if(!plus)return null;
  let key=hit[0],value=Number(plus[1]),uncertain=false;
  const tail=raw.slice(plus.index+plus[0].length);
  const maybePercent=!!plus[2]||/(?:96|06)$/.test(plus[1])&&section!=='base'||
   section==='base'&&['hp','mp'].includes(key)&&/96$/.test(plus[1]);
  if(maybePercent){
   const result=guessedPercent(plus[1]);
   if(!result)return null;
   value=result.value;uncertain=result.uncertain;
   if(percentKeys[key])key=percentKeys[key];
  }else if(section!=='base'&&percentKeys[key]&&(
   value>100||/^[2-9]9$/.test(plus[1])||/^[2-9]0$/.test(plus[1]))){
   const result=guessedPercent(plus[1]);if(result){key=percentKeys[key];value=result.value;uncertain=true;}
  }
  if(section==='base'&&value>10000000)return null;
  if(section!=='base'&&value>500)return null;
  const bracket=tail.match(/^[（(](\d+)\s*([+\-])\s*(\d+)/);
  return {key,value,base:bracket?Number(bracket[1]):null,raw:line.trim(),uncertain};
 }
 function parse(baseText,potentialText=''){
  const lines=String(baseText||'').split(/\r?\n/).filter(Boolean);
  const begin=lines.findIndex(x=>/裝\s*備\s*分\s*類|武\s*器\s*分\s*類/.test(x));
  const scroll=lines.findIndex((x,i)=>i>Math.max(0,begin)&&/可\s*衝\s*卷|可\s*沖\s*卷|卷\s*次\s*數/.test(x));
  const potentialStart=lines.findIndex((x,i)=>i>Math.max(0,begin)&&/潛\s*能\s*屬\s*性|潜\s*能\s*属\s*性/.test(x));
  const from=begin>=0?begin+1:Math.min(lines.length,10);
  const firstPercent=!potentialText?lines.findIndex((x,i)=>i>=from&&/\+\s*\d+(?:%|％|96|06)/.test(clean(x))): -1;
  const to=Math.min(lines.length,...[scroll,potentialStart,firstPercent].filter(i=>i>=from));
  const base=[];
  for(const line of lines.slice(from,to)){
   const value=stat(line,'base');if(value&&!base.some(x=>x.key===value.key))base.push(value);
  }
  const more=potentialText?String(potentialText).split(/\r?\n/):lines.slice(Math.max(from,to+(to===scroll||to===potentialStart?1:0)));
  const main=[],extra=[];let group='main',marked=false;
  for(const line of more){
   if(/附\s*加.{0,5}[潛潜]/.test(line)){group='extra';marked=true;continue}
   const value=stat(line,group);
   if(!value)continue;
   if(group==='main'&&main.length<3)main.push(value);
   else if(group==='extra'&&extra.length<3)extra.push(value);
  }
  return {base,main,extra,extraHeader:marked,title:lines.slice(0,10).filter(x=>!/(?:REQ|PREQ|BEQ|RER|ITEM|無法交易|无法交易|[（(](?:傳說|罕見)道具)/i.test(clean(x))),raw:{base:baseText,potential:potentialText}};
 }
 function distance(a,b){
  const x=[...a],y=[...b],row=Array.from({length:y.length+1},(_,i)=>i);
  for(let i=1;i<=x.length;i++){
   let old=row[0];row[0]=i;
   for(let j=1;j<=y.length;j++){
    const temp=row[j];row[j]=Math.min(row[j]+1,row[j-1]+1,old+(x[i-1]===y[j-1]?0:1));old=temp;
   }
  }
  return row[y.length];
 }
 function matchNames(title,items,limit=8){
  const titles=title.slice(0,6).map(nameKey).filter(x=>x.length>=3&&x.length<=35);
  if(!titles.length)return [];
  return items.map(row=>{
   const candidate=nameKey(row[1]);
   let score=Math.min(...titles.map(t=>candidate.includes(t)||t.includes(candidate)?Math.abs(t.length-candidate.length)*.35:distance(t,candidate)));
   return {id:row[0],name:row[1],score};
  }).sort((a,b)=>a.score-b.score||a.name.length-b.name.length).slice(0,limit);
 }
 const api={parse,stat,matchNames,nameKey};
 root.MapleOcrParser=api;
 if(typeof module!=='undefined'&&module.exports)module.exports=api;
})(typeof globalThis!=='undefined'?globalThis:this);
