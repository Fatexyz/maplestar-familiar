(function(root){
 'use strict';
 const clean=s=>String(s||'').normalize('NFKC').replace(/[\s·‧。|*「」『』【】［］]/g,'').replace(/[：；]/g,':');
 const nameKey=s=>clean(s).toLowerCase().replace(/\(?\+\d+\)?$/,'').replace(/[^\p{L}\p{N}]/gu,'');
 const allowedBySection=root.MaplePotentialValues||
  (typeof module!=='undefined'&&module.exports?require('./potential-values.js'):{});
 const percentKeys={pad:'pRate',mad:'mRate',str:'strP',dex:'dexP',int:'intP',luk:'lukP',all:'allP',hp:'hpP',mp:'mpP',acc:'accP',eva:'evaP',pdd:'pddP',mdd:'mddP'};
 const percentageOnly=new Set(['ied','boss','dmg','crit','hi','lo']);
 const validPercent=new Set([1,2,3,4,5,6,7,8,9,10,12,15,18,20,21,24,30,35,40]);
 const percentLimits={strP:18,dexP:18,intP:18,lukP:18,allP:12,hpP:30,mpP:30,pRate:30,mRate:30};
 const rules=[
  ['ied',/無視.{0,7}防[禦御]率|無視防[禦御]/i],
  ['boss',/BOSS.{0,4}攻[擊幸].{0,3}傷害|攻[擊幸]BOSS時?傷害|BOSS傷害|首領傷害/i],
  ['dmg',/總傷害|总伤害/i],
  ['hi',/[暴爆]擊.{0,2}最大傷害|最大[暴爆]傷/i],
  ['lo',/[暴爆]擊.{0,2}最小傷害|最小[暴爆]傷/i],
  ['crit',/[暴爆]擊(機率|率)/i],
  ['cool',/所有技能.{0,4}冷卻時間/i],
  ['level',/所有技能等級|全部技能等級/i],
  ['shortStatus',/所有狀態異常.{0,4}持續時間/i],
  ['invuln',/遭受?攻擊後無敵時間/i],
  ['mana',/所有技能.{0,3}MP消耗/i],
  ['recovery',/HP恢復道具.{0,12}(?:效率|技能率)/i],
  ['attr',/所有屬性耐性|全屬性耐性/i],
  ['res',/狀態.{0,4}耐性/i],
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
  ['int',/[I|l]NT|智力/i],
  ['luk',/LUK|幸運/i]
 ];
 function guessedPercent(digits,allowed,max=40){
  const valid=allowed?new Set(allowed):validPercent;
  let n=Number(digits);
  if(valid.has(n)&&n<=max)return {value:n,uncertain:false};
  if((digits.endsWith('96')||digits.endsWith('06'))&&valid.has(Number(digits.slice(0,-2)))&&Number(digits.slice(0,-2))<=max)
   return {value:Number(digits.slice(0,-2)),uncertain:false};
  let queue=[digits],seen=new Set(queue);
  for(let i=0;i<queue.length&&i<30;i++){
   const v=queue[i],next=[];
   if(v.endsWith('96')||v.endsWith('06'))next.push(v.slice(0,-2));
   if(v.endsWith('9')||v.endsWith('0'))next.push(v.slice(0,-1));
   if(v.startsWith('4')&&v.length>2)next.push(v.slice(1));
   if(v.endsWith('996'))next.push(v.slice(0,-3)+'9');
   for(const candidate of next){
    if(!candidate||seen.has(candidate))continue;
    if(valid.has(Number(candidate))&&Number(candidate)<=max)return {value:Number(candidate),uncertain:true};
    seen.add(candidate);queue.push(candidate);
   }
  }
  return null;
 }
 function stat(line,section){
  const raw=clean(String(line).replace(/\|NT/gi,'INT')).replace(/DUEX/gi,'DEX')
   .replace(/防折/g,'防禦').replace(/族擊力/g,'攻擊力'),
   hit=rules.find(([,re])=>re.test(raw));
  if(/^(?:REQ|PER|PREQ|RER|BEQ|RER)/i.test(raw))return null;
  if(!hit){
   if(section!=='base'&&/(?:遭受攻擊時|被攻擊時|攻擊時.{0,5}機率.{0,8}恢復|攻擊時\d+%機率|殺死怪物時|每4秒鐘|反彈所遭到)/i.test(raw))
    return {key:'other',value:0,base:null,raw:line.trim(),uncertain:true,unmodeled:true};
   return null;
  }
  const plus=raw.match(/(?:[:=][+\-]?|[+\-])(\d{1,8}(?:\.\d+)?)(%?)/)||
   (['ied','crit','boss','hi','lo'].includes(hit[0])?raw.match(/(?:率|傷害)(\d{1,8})(%?)/):null);
  if(!plus)return null;
  let key=hit[0],value=Number(plus[1]),uncertain=false;
  let inferred=false;
  if(section==='base'&&['move','jump'].includes(key)&&value>30){
   const spaced=String(line).match(/\+\s*(\d{1,2})\s+\d\b/);
   if(spaced&&Number(spaced[1])<=30){value=Number(spaced[1]);uncertain=true;}
  }
  const tail=raw.slice(plus.index+plus[0].length);
  const flatAllowed=allowedBySection[section]?.[key];
  const maybePercent=!!plus[2]||/(?:96|06)$/.test(plus[1])&&section!=='base'&&!flatAllowed?.includes(value)||
   section!=='base'&&percentageOnly.has(key)&&flatAllowed&&!flatAllowed.includes(value)||
   section==='base'&&['hp','mp'].includes(key)&&/96$/.test(plus[1]);
  if(maybePercent){
   const target=percentKeys[key]||key;
   const result=guessedPercent(plus[1],allowedBySection[section]?.[target],percentLimits[target]||40);
   if(!result)return null;
   value=result.value;uncertain=result.uncertain;inferred=result.uncertain;
   if(percentKeys[key])key=percentKeys[key];
  }else if(section!=='base'&&percentKeys[key]&&!flatAllowed?.includes(value)&&(
   value>100||/^[2-9]9$/.test(plus[1])||/^[2-9]0$/.test(plus[1]))){
   const target=percentKeys[key],result=guessedPercent(plus[1],allowedBySection[section]?.[target],percentLimits[target]||40);
   if(result){key=target;value=result.value;uncertain=true;inferred=true;}
  }
  if(section==='base'&&value>10000000)return null;
  if(section!=='base'&&value>500)return null;
  const bracket=tail.match(/^[（(](\d+)\s*([+\-])\s*(\d+)/);
  if(section==='base'&&bracket&&Math.abs(value-(Number(bracket[1])+(bracket[2]==='+'?1:-1)*Number(bracket[3])))>0.01)uncertain=true;
  if(section!=='base'&&allowedBySection[section]?.[key]&&!allowedBySection[section][key].includes(value))uncertain=true;
  return {key,value,base:bracket?Number(bracket[1]):null,raw:line.trim(),uncertain,inferred};
 }
 const extraTitle=line=>/(?:附.{0,5}加|失.{0,2}加)/.test(clean(line))&&/[潛潜湯能屬属]/.test(clean(line));
 const mainTitle=line=>/[潛潜洪灌湯沈].{0,3}能.{0,3}[屬属性]|[潛潜]能/.test(clean(line));
 function titleLines(lines){
  return lines.slice(0,10).filter(line=>{
   const value=clean(line);
   return value.length>=2&&value.length<=40&&
    !/(?:REQ|PREQ|BEQ|RER|PER|ITEM|LEV|DEX|STR|INT|LUK|PDP|交易|道具|裝備分類|武器分類|攻擊時|Boss攻擊|初心者|劍士|法師|弓箭手|盜賊|海盜)/i.test(value);
  });
 }
 function parse(baseText,potentialText=''){
  const lines=String(baseText||'').split(/\r?\n/).filter(Boolean);
  const title=titleLines(lines);
  const begin=lines.findIndex(x=>/裝\s*備\s*分\s*類|武\s*器\s*分\s*類/.test(x));
  const scroll=lines.findIndex((x,i)=>i>Math.max(0,begin)&&/可\s*衝\s*卷|可\s*沖\s*卷|卷\s*次\s*數/.test(x));
  const potentialStart=lines.findIndex((x,i)=>i>Math.max(0,begin)&&mainTitle(x));
  const from=begin>=0?begin+1:Math.min(lines.length,10);
  const firstPercent=!potentialText?lines.findIndex((x,i)=>i>=from&&/\+\s*\d+(?:%|％|96|06)/.test(clean(x))): -1;
  const boundaries=[scroll,potentialStart].filter(i=>i>=from);
  if(!boundaries.length&&firstPercent>=from)boundaries.push(firstPercent);
  const to=Math.min(lines.length,...boundaries);
  const base=[];
  for(const line of lines.slice(from,to)){
   const value=stat(line,'base');if(value&&!base.some(x=>x.key===value.key))base.push(value);
  }
  const more=potentialText?String(potentialText).split(/\r?\n/):potentialStart>=0?lines.slice(potentialStart+1):[];
  const header=potentialText?more.findIndex(x=>mainTitle(x)&&!extraTitle(x)):-1;
  const potentialLines=header>=0?more.slice(header+1):more;
  const main=[],extra=[];let group='main',marked=false;
  if(header<0&&potentialLines.map(line=>stat(line,'main')).filter(Boolean).length<3)
   return {base,main,extra,mainHeader:header>=0||potentialStart>=0,extraHeader:false,title,raw:{base:baseText,potential:potentialText}};
  for(const line of potentialLines){
   if(extraTitle(line)){group='extra';marked=true;continue}
   const value=stat(line,group);
   if(!value)continue;
   if(group==='main'&&main.length<3)main.push(value);
   else if(group==='extra'&&extra.length<3)extra.push(value);
  }
  if(!marked&&main.length===3&&extra.length===0){
   const linesWithValues=potentialLines.filter(line=>stat(line,'main')||stat(line,'extra'));
   if(linesWithValues.length>=5&&linesWithValues.length<=6){
    extra.push(...linesWithValues.slice(3,6).map(line=>stat(line,'extra')).filter(Boolean).map(v=>({...v,uncertain:true})));
   }
  }
  return {base,main,extra,mainHeader:header>=0||potentialStart>=0,extraHeader:marked,title,raw:{base:baseText,potential:potentialText}};
 }
 function merge(primary,detail){
  const result={...primary,raw:{base:primary.raw.base,potential:[primary.raw.potential,detail.raw.potential].filter(Boolean).join('\n\n--- 局部辨識 ---\n')}};
  if(!primary.extraHeader&&detail.extraHeader&&detail.main.length&&
   (primary.main.length<detail.main.length||primary.main.some((row,i)=>row.key!==detail.main[i]?.key))){
   result.main=detail.main;result.extra=detail.extra;result.mainHeader=primary.mainHeader||detail.mainHeader;result.extraHeader=true;
   return result;
  }
  for(const group of ['main','extra']){
   if(group==='extra'&&!primary.extraHeader&&detail.extraHeader&&detail.extra.length>primary.extra.length){
    result.extra=detail.extra;continue;
   }
   result[group]=Array.from({length:Math.max(primary[group].length,detail[group].length)},(_,i)=>{
    const a=primary[group][i],b=detail[group][i];
    if(!a)return b;
    if(!b)return a;
    if(a.key!==b.key)return a;
    if(a.value===b.value){
     const confirmed=allowedBySection[group]?.[a.key]?.includes(a.value)&&a.inferred&&b.inferred;
     return {...(a.uncertain&&!b.uncertain?b:a),uncertain:confirmed?false:a.uncertain&&b.uncertain};
    }
    if(a.uncertain!==b.uncertain)return a.uncertain?b:a;
    const digits=x=>(x.raw.match(/\+\s*(\d+)/)||[])[1]||'';
    return digits(b).length<digits(a).length?b:a;
   }).filter(Boolean).slice(0,3);
  }
  result.extraHeader=primary.extraHeader||detail.extraHeader;
  result.mainHeader=primary.mainHeader||detail.mainHeader;
  return result;
 }
 function parseGroup(text,group){
  const lines=String(text||'').split(/\r?\n/).filter(Boolean);
  const header=lines.findIndex(line=>(group==='extra'?extraTitle:mainTitle)(line));
  const values=[];
  for(const line of lines.slice(header>=0?header+1:0)){
   if((group==='main'&&extraTitle(line))||(group==='extra'&&mainTitle(line)&&!extraTitle(line)))break;
   const value=stat(line,group);
   if(value)values.push(value);
   if(values.length===3)break;
  }
  return values;
 }
 function parseBase(text){
  const lines=String(text||'').split(/\r?\n/).filter(Boolean);
  const begin=lines.findIndex(line=>/裝\s*備\s*分\s*類|武\s*器\s*分\s*類/.test(line));
  if(begin<0)return [];
  const end=lines.findIndex((line,i)=>i>begin&&(/可\s*衝\s*卷|可\s*沖\s*卷/.test(line)||mainTitle(line)));
  const values=[];
  for(const line of lines.slice(Math.max(0,begin+1),end>=0?end:lines.length)){
   const value=stat(line,'base');
   if(value&&!values.some(row=>row.key===value.key))values.push(value);
  }
  return values;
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
 function substringDistance(query,value){
  let previous=Array.from({length:value.length+1},()=>0);
  for(let i=1;i<=query.length;i++){
   const next=[i];
   for(let j=1;j<=value.length;j++)next[j]=Math.min(previous[j]+1,next[j-1]+1,previous[j-1]+(query[i-1]===value[j-1]?0:1));
   previous=next;
  }
  return Math.min(...previous);
 }
 function searchNames(query,items,limit=30,normalize=x=>x){
  const needle=nameKey(normalize(query));if(!needle)return [];
  const numeric=/^\d+$/.test(needle);
  return items.map(row=>{
   const value=nameKey(normalize(row[1]));
   let score=Number.POSITIVE_INFINITY;
   if(numeric&&String(row[0]).includes(needle))score=String(row[0])===needle?0:.5;
   else if(value===needle)score=0;
   else if(value.startsWith(needle))score=.2+(value.length-needle.length)*.02;
   else if(value.includes(needle))score=.6+(value.length-needle.length)*.02;
   else if(needle.length>=3){
    const edits=substringDistance(needle,value);
    if(edits<=Math.max(1,Math.floor(needle.length*.28)))score=2+edits+(value.length-needle.length)*.02;
   }
   return {id:row[0],name:row[1],score};
  }).filter(row=>Number.isFinite(row.score)).sort((a,b)=>a.score-b.score||a.name.length-b.name.length).slice(0,limit);
 }
 function confirmedNumber(text,wanted,percent=false,bracket=false){
  if(percent&&!String(text).includes('%'))return false;
  const values=[...String(text).matchAll(/\d+/g)].map(match=>Number(match[0]));
  return values.length>0&&(bracket?values.at(-1):values[0])===wanted;
 }
 const api={parse,parseBase,parseGroup,merge,stat,matchNames,searchNames,nameKey,confirmedNumber};
 root.MapleOcrParser=api;
 if(typeof module!=='undefined'&&module.exports)module.exports=api;
})(typeof globalThis!=='undefined'?globalThis:this);
