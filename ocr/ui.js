(function(){
 'use strict';
 let state=null,epoch=0,loader=null;
 const url=p=>new URL('./ocr/'+p,document.baseURI).href;
 const allCatalogue=()=>equip.filter(a=>!nonCombatSlots.has(slotFor(a[0]))&&
  (state.slot||slotFor(a[0])!=='pet'));
 const catalogue=()=>allCatalogue().filter(a=>state.allJobs||canWear(current(),a,state.slot||slotFor(a[0])));
 const safeValue=v=>Number.isFinite(v)?String(v):'';
 const candidateRow=(a,i)=>gearName(a)+'　'+metaOf(a)+(i?' · 同名第 '+(i+1)+' 款':'')+
  (canWear(current(),a,state.slot||slotFor(a[0]))?'':' · 目前職業無法穿戴');
 const rankMatches=(rows,parsed)=>rows.map(row=>{
  const base=G.get(row.id)?.[2]?.[0]||{};
  let score=row.score;
  for(const found of parsed.base||[]){
   if(found.base==null||!Object.hasOwn(base,found.key))continue;
   score+=found.base===Number(base[found.key])?-.08:1.6;
  }
  return {...row,score};
 }).sort((a,b)=>a.score-b.score||a.name.length-b.name.length);
 function loadEngine(){
  if(window.Tesseract)return Promise.resolve(window.Tesseract);
  if(loader)return loader;
  loader=new Promise((resolve,reject)=>{
   const tag=document.createElement('script');tag.src=url('tesseract.min.js');tag.onload=()=>window.Tesseract?resolve(window.Tesseract):reject(new Error('辨識程式無法啟動'));
   tag.onerror=()=>reject(new Error('辨識程式載入失敗'));document.head.appendChild(tag);
  }).catch(error=>{loader=null;throw error});
  return loader;
 }
 function imageSize(src){return new Promise((resolve,reject)=>{
  const image=new Image();image.onload=()=>resolve([image.naturalWidth,image.naturalHeight,image]);image.onerror=()=>reject(new Error('無法讀取圖片'));image.src=src;
 })}
 function progress(message){const el=document.getElementById('ocrStatus');if(el)el.textContent=message}
 function headingBands(image,panelLeft,panelWidth){
  try{
  const width=image.naturalWidth,height=image.naturalHeight;
  const scale=Math.min(1,Math.sqrt(2400000/(width*height)));
  const canvas=document.createElement('canvas');canvas.width=Math.round(width*scale);canvas.height=Math.round(height*scale);
  const ctx=canvas.getContext('2d',{willReadFrequently:true});if(!ctx)return [];
  ctx.drawImage(image,0,0,canvas.width,canvas.height);
  const pixels=ctx.getImageData(0,0,canvas.width,canvas.height).data;
  const x0=Math.max(0,Math.round((panelLeft+50)*scale));
  const x1=Math.min(canvas.width,Math.round((panelLeft+Math.min(270,panelWidth-20))*scale));
  if(x1-x0<80*scale)return [];
  const start=panelLeft?Math.round(35*scale):Math.round(height*.46*scale),end=canvas.height-Math.round(25*scale);
  const threshold=Math.max(12,Math.round((x1-x0)*.12)),rows=[];
  for(let y=start;y<end;y++){
   let count=0;
   for(let x=x0;x<x1;x++){
    const at=4*(y*canvas.width+x),r=pixels[at],g=pixels[at+1],b=pixels[at+2];
    if(g>145&&g>r*1.22&&g>b*1.1||r>155&&g>105&&b<125&&r>b*1.6||
       b>155&&b>r*1.3&&b>g*1.12||r>135&&b>135&&g<135&&r>g*1.4&&b>g*1.4)count++;
   }
   if(count>=threshold)rows.push(y);
  }
  const groups=[];
  for(const y of rows){
   const last=groups.at(-1);
   if(!last||y-last[1]>Math.max(2,Math.round(2*scale)))groups.push([y,y]);
   else last[1]=y;
  }
  return groups.filter(([a,b])=>b-a>=Math.max(7,Math.round(9*scale)))
   .map(([a])=>Math.round(a/scale)).filter(y=>y>0&&y<height);
  }catch{return []}
 }
 function coloredTitle(image,rect){
  try{
   const canvas=document.createElement('canvas');canvas.width=rect.width;canvas.height=rect.height;
   const ctx=canvas.getContext('2d',{willReadFrequently:true});if(!ctx)return '';
   ctx.drawImage(image,rect.left,rect.top,rect.width,rect.height,0,0,rect.width,rect.height);
   const frame=ctx.getImageData(0,0,canvas.width,canvas.height),pixels=frame.data;
   for(let i=0;i<pixels.length;i+=4){
    const r=pixels[i],g=pixels[i+1],b=pixels[i+2];
    const keep=minColor(r,g,b)>=145&&maxColor(r,g,b)-minColor(r,g,b)<=95||
     g>145&&g>r*1.2&&g>b*1.1||r>155&&g>75&&b<135&&r>b*1.45||
     b>155&&b>r*1.25&&b>g*1.1||r>130&&b>130&&g<145&&r>g*1.35&&b>g*1.35;
    pixels[i]=pixels[i+1]=pixels[i+2]=keep?0:255;pixels[i+3]=255;
   }
   ctx.putImageData(frame,0,0);return canvas.toDataURL('image/png');
  }catch{return ''}
 }
 const minColor=(r,g,b)=>Math.min(r,g,b),maxColor=(r,g,b)=>Math.max(r,g,b);
 function preferRegion(current,observed){
  if(observed.length<2)return current;
  if(!current.length)return observed;
  return Array.from({length:Math.max(current.length,observed.length)},(_,i)=>{
   const a=current[i],b=observed[i];if(!a)return b;if(!b)return a;
   if(a.key===b.key&&a.value===b.value)return {...(a.uncertain&&!b.uncertain?b:a),uncertain:a.uncertain&&b.uncertain};
   return a.uncertain&&!b.uncertain?b:a;
  }).filter(Boolean).slice(0,3);
 }
 const percentOptions=new Set(['pRate','mRate','boss','ied','dmg','crit','lo','hi','strP','dexP','intP','lukP','allP','hpP','mpP','accP','evaP','pddP','mddP']);
 function numberImage(image,bbox,scale,mono=false){
  const x=Math.max(0,bbox.x0-5),y=Math.max(0,bbox.y0-5);
  const width=Math.min(image.naturalWidth-x,bbox.x1-bbox.x0+12),height=Math.min(image.naturalHeight-y,bbox.y1-bbox.y0+12);
  if(width<8||height<8)return '';
  const canvas=document.createElement('canvas');canvas.width=Math.ceil(width*scale);canvas.height=Math.ceil(height*scale);
  const ctx=canvas.getContext('2d');if(!ctx)return '';
  ctx.imageSmoothingEnabled=false;ctx.drawImage(image,x,y,width,height,0,0,canvas.width,canvas.height);
  if(mono){
   const frame=ctx.getImageData(0,0,canvas.width,canvas.height),pixels=frame.data;
   for(let i=0;i<pixels.length;i+=4){
    const r=pixels[i],g=pixels[i+1],b=pixels[i+2];
    const keep=Math.min(r,g,b)>135&&Math.max(r,g,b)-Math.min(r,g,b)<95;
    pixels[i]=pixels[i+1]=pixels[i+2]=keep?0:255;pixels[i+3]=255;
   }
   ctx.putImageData(frame,0,0);
  }
  return canvas.toDataURL('image/png');
 }
 async function confirmNumbers(engine,worker,file,image,parsed,standard,panelLeft,bands,token){
  const targets=['base','main','extra'].flatMap(group=>parsed[group].map((row,index)=>({group,row,index})))
   .filter(({row})=>row.uncertain&&!row.unmodeled&&Number.isFinite(row.value));
  if(!targets.length)return;
  const panes=new Map(),crops=[];
  for(const target of targets){
   const {group,row,index}=target,key=panelLeft?(group==='base'?'left':'right'):'whole';
   if(!panes.has(key)){
    const rect=panelLeft?group==='base'?{left:0,top:0,width:panelLeft,height:image.naturalHeight}:
     {left:panelLeft,top:0,width:image.naturalWidth-panelLeft,height:image.naturalHeight}:
     {left:0,top:0,width:image.naturalWidth,height:image.naturalHeight};
    const output=await worker.recognize(file,{rectangle:rect},{blocks:true});
    if(token!==epoch)return;
    panes.set(key,(output.data.blocks||[]).flatMap(block=>block.paragraphs||[]).flatMap(paragraph=>paragraph.lines||[]).sort((a,b)=>a.bbox.y0-b.bbox.y0));
   }
   let lines=panes.get(key);
   if(!panelLeft&&bands.length&&group==='base')lines=lines.filter(line=>line.bbox.y0<bands[0]-5);
   if(group!=='base'&&bands.length>=2){
    const start=group==='main'?bands[0]:bands[1],end=group==='main'?bands[1]:bands[2]||image.naturalHeight;
    lines=lines.filter(line=>line.bbox.y0>=start-15&&line.bbox.y0<end-5);
   }
   const recognized=lines.map(line=>({line,stat:MapleOcrParser.stat(line.text,group)})).filter(item=>item.stat);
   let chosen=recognized[index]?.stat?.key===row.key&&recognized[index]?.stat?.value===row.value?recognized[index].line:null;
   if(!chosen)chosen=recognized.find(item=>item.stat.key===row.key&&item.stat.value===row.value)?.line;
   if(!chosen){
    const label=MapleOcrParser.nameKey(row.raw.split(/[+:;]/)[0]),digits=(row.raw.match(/\+\s*(\d+)/)||[])[1]||'';
    const similar=label.length>=3?lines.filter(line=>MapleOcrParser.nameKey(line.text).includes(label)):[];
    chosen=similar.find(line=>digits&&line.text.includes(digits))||similar.at(-1);
   }
   if(!chosen)chosen=recognized.find(item=>item.stat.key===row.key)?.line;
   if(!chosen)continue;
   const words=(chosen.words||[]).filter(word=>/\d/.test(word.text));
   const bracket=group==='base'&&row.raw.includes('(')&&/[+\-]\d+/.test(row.raw.slice(row.raw.indexOf('(')));
   const word=bracket?words.at(-1):words.find(value=>value.text.includes('+'))||words.at(-1);
   if(!word)continue;
   if(bracket&&row.base!=null&&row.base!==Number(standard[row.key]??0))continue;
   const wanted=bracket?Math.abs(row.value-Number(standard[row.key]??row.base??0)):row.value;
   const large=numberImage(image,word.bbox,4),small=numberImage(image,word.bbox,1),mono=numberImage(image,word.bbox,1,true);
   if(large&&small)crops.push({row,large,small,mono,wanted,bracket});
  }
  if(!crops.length)return;
  let numericWorker;
  try{
   progress('正在單獨核對數字…');
   numericWorker=await engine.createWorker('eng',1,{workerPath:url('worker.min.js')});
   await numericWorker.setParameters({tessedit_pageseg_mode:engine.PSM?.SINGLE_LINE??'7',tessedit_char_whitelist:'0123456789%+-'});
   for(const {row,large,small,mono,wanted,bracket} of crops){
    if(token!==epoch)return;
    let output=(await numericWorker.recognize(large)).data.text;
    if(!MapleOcrParser.confirmedNumber(output,wanted,percentOptions.has(row.key),bracket))output=(await numericWorker.recognize(small)).data.text;
    if(mono&&!MapleOcrParser.confirmedNumber(output,wanted,percentOptions.has(row.key),bracket))output=(await numericWorker.recognize(mono)).data.text;
    if(MapleOcrParser.confirmedNumber(output,wanted,percentOptions.has(row.key),bracket)){row.uncertain=false;row.verifiedNumeric=true;}
   }
  }catch{}finally{if(numericWorker)await numericWorker.terminate()}
 }
 async function recognize(file){
  if(!file.type.startsWith('image/'))throw new Error('請選 PNG、JPG 或 WebP 截圖');
  if(file.size>20*1024*1024)throw new Error('圖片超過 20 MB，請先裁切裝備視窗');
  const token=++epoch;
  if(state?.image)URL.revokeObjectURL(state.image);
  state={slot:tmp.slot||'',query:tmp.q||'',image:URL.createObjectURL(file),parsed:null,candidates:[],chosen:null,allJobs:false};
  modalAction='ocrLoading';modal('從截圖新增裝備','<div class="ocrLoading"><img alt="待辨識的裝備截圖" src="'+state.image+'"><p id="ocrStatus" role="status">正在讀取圖片…</p></div>'+div('bottom',B('ocrBack','返回裝備庫','back','btn')),true);
  let worker;
  try{
   const [width,height,image]=await imageSize(state.image);
   if(width<180||height<200)throw new Error('圖片太小，請上傳包含完整裝備視窗的截圖');
   progress('首次使用需載入文字辨識資料，請稍候…');
   const engine=await loadEngine();
   worker=await engine.createWorker('chi_tra',1,{workerPath:url('worker.min.js'),logger:m=>{
    if(token!==epoch)return;
    if(m.status==='recognizing text')progress('正在辨識文字 '+Math.round((m.progress||0)*100)+'%');
   }});
   if(token!==epoch)return;
   const readLayout=async cut=>{
    progress('正在辨識裝備名稱與屬性…');
    const left=(await worker.recognize(file,{rectangle:{left:0,top:0,width:cut,height}})).data.text;
    if(token!==epoch)throw Error('已取消');
    let right='';
    if(cut<width){progress('正在辨識潛能…');right=(await worker.recognize(file,{rectangle:{left:cut,top:0,width:width-cut,height}})).data.text;}
    if(token!==epoch)throw Error('已取消');
    const top=cut<width?30:Math.floor(height*(height>1250?.58:.5));
    const detail=(await worker.recognize(file,{rectangle:{left:cut<width?cut:0,top,width:cut<width?width-cut:width,height:cut<width?Math.min(640,height-top):height-top}})).data.text;
    if(token!==epoch)throw Error('已取消');
    const first=MapleOcrParser.parse(left,right),focused=MapleOcrParser.parse(left,detail);
    return cut===width&&!first.main.length&&!first.extra.length&&!focused.mainHeader&&!focused.extraHeader?first:
     MapleOcrParser.merge(first,focused);
   };
   const quality=parsed=>{
    const name=MapleOcrParser.matchNames(parsed.title,allCatalogue(),1)[0]?.score??9;
    return 2*(parsed.main.length+parsed.extra.length)+Math.min(parsed.base.length,8)*.25-Math.min(name,9);
   };
   const cut=width>1100?Math.min(880,Math.floor(width*.67)):width;
   let parsed=await readLayout(cut),activeCut=cut;
   const firstName=MapleOcrParser.matchNames(parsed.title,allCatalogue(),1)[0];
   if(cut<width&&((firstName?.score??9)>2||parsed.main.length+parsed.extra.length<5)){
    progress('正在分開並排的裝備視窗…');
    const alternate=await readLayout(Math.floor(width/2));
    if(quality(alternate)>quality(parsed)){parsed=alternate;activeCut=Math.floor(width/2);}
   }
   if((MapleOcrParser.matchNames(parsed.title,allCatalogue(),1)[0]?.score??9)>0){
    progress('正在單獨辨識裝備名稱…');
    const side=width>1100?Math.floor(width/2):width;
    const titleRect={left:30,top:25,width:side-50,height:Math.min(150,height-25)};
    const nameText=(await worker.recognize(file,{rectangle:titleRect})).data.text;
    if(token!==epoch)throw Error('已取消');
    let title=MapleOcrParser.parse(nameText).title;
    let focused=MapleOcrParser.matchNames(title,allCatalogue(),1)[0];
    if((focused?.score??9)>0){
     const mask=coloredTitle(image,titleRect);
     if(mask){
      const colorText=(await worker.recognize(mask)).data.text;
      if(token!==epoch)throw Error('已取消');
      const colorTitle=MapleOcrParser.parse(colorText).title;
      const colorMatch=MapleOcrParser.matchNames(colorTitle,allCatalogue(),1)[0];
      if(colorMatch&&colorMatch.score<(focused?.score??9)){title=colorTitle;focused=colorMatch;}
     }
    }
    const previous=MapleOcrParser.matchNames(parsed.title,allCatalogue(),1)[0];
    if(focused&&(focused.score<(previous?.score??9)))parsed.title=title;
   }
   const panelLeft=activeCut<width?activeCut:0;
   const bands=headingBands(image,panelLeft,width-panelLeft);
   if(bands.length>=2&&bands[1]-bands[0]>=60){
    progress('正在依潛能標題顏色核對分組…');
    const inset=Math.min(30,Math.floor((width-panelLeft)/12)),left=panelLeft+inset,areaWidth=width-panelLeft-inset*2;
    const readBand=async (start,end)=>{
     const top=Math.max(0,start-12),bottom=Math.min(height,end-12);
     return (await worker.recognize(file,{rectangle:{left,top,width:areaWidth,height:Math.max(50,bottom-top)}})).data.text;
    };
    const mainText=await readBand(bands[0],bands[1]);
    const extraEnd=bands[2]&&bands[2]-bands[1]>=95?bands[2]:height+12;
    const extraText=await readBand(bands[1],extraEnd);
    if(token!==epoch)throw Error('已取消');
    const mainRows=MapleOcrParser.parseGroup(mainText,'main'),extraRows=MapleOcrParser.parseGroup(extraText,'extra');
    if(mainRows.length>=2&&extraRows.length>=2){
     parsed.main=preferRegion(parsed.main,mainRows);
     parsed.extra=preferRegion(parsed.extra,extraRows);
     parsed.raw.potential+='\n\n--- 標題分區 ---\n'+mainText+'\n\n'+extraText;
    }
   }
   const likely=rankMatches(MapleOcrParser.matchNames(parsed.title,allCatalogue(),1),parsed)[0];
   const standard=G.get(likely?.id)?.[2]?.[0]||{};
   const missing=Object.keys(standard).filter(key=>standard[key]&&!parsed.base.some(row=>row.key===key));
   if((likely?.score??9)<=1.5&&missing.length){
    const left=30,top=Math.floor(height*.36),edge=panelLeft||width;
    const bottom=!panelLeft&&bands[0]>height*.55?bands[0]-8:height;
    if(edge-left*2>100&&bottom-top>100){
     progress('正在補讀裝備基礎屬性…');
     const text=(await worker.recognize(file,{rectangle:{left,top,width:edge-left*2,height:bottom-top}})).data.text;
     if(token!==epoch)throw Error('已取消');
     for(const row of MapleOcrParser.parseBase(text)){
      if(parsed.base.some(value=>value.key===row.key)||!Object.hasOwn(standard,row.key))continue;
      if(row.base!=null&&row.base!==Number(standard[row.key]))continue;
      parsed.base.push(row);
     }
    }
   }
   await confirmNumbers(engine,worker,file,image,parsed,standard,panelLeft,bands,token);
   state.parsed=parsed;
   const allMatches=rankMatches(MapleOcrParser.matchNames(parsed.title,allCatalogue(),12),parsed);
   const ownMatches=rankMatches(MapleOcrParser.matchNames(parsed.title,catalogue(),12),parsed);
   if((allMatches[0]?.score??9)<=1.5&&(allMatches[0]?.score??9)+.2<(ownMatches[0]?.score??9))state.allJobs=true;
   state.candidates=state.allJobs?allMatches:ownMatches;
   state.chosen=state.candidates[0]?.score<=1?state.candidates[0].id:null;
   modalAction='ocrPreview';render();
  }catch(error){
   if(token===epoch)progress('辨識失敗：'+(error?.message||'請重試，或從裝備庫手動新增'));
  }finally{if(worker)await worker.terminate()}
 }
 async function pasteClipboard(){
  if(!navigator.clipboard?.read){toast('此瀏覽器無法用按鈕讀取圖片，請在裝備庫按 ⌘V／Ctrl+V');return}
  try{
   const items=await navigator.clipboard.read();
   for(const item of items){
    const type=item.types.find(value=>value.startsWith('image/'));
    if(!type)continue;
    const blob=await item.getType(type);
    await recognize(new File([blob],'剪貼板裝備截圖',{type}));return;
   }
   toast('剪貼板沒有圖片，請先複製裝備截圖');
  }catch(error){toast('無法讀取剪貼板圖片，請按 ⌘V／Ctrl+V 或選擇圖片檔')}
 }
 function currentItem(){return state?.chosen?G.get(state.chosen):null}
 function baseValues(){return currentItem()?.[2]?.[0]||null}
 function statRows(){
  const base=baseValues()||{},allowed=new Set([...equipBaseKeys,...gearExtraKeys]);
  return state.parsed.base.filter(r=>allowed.has(r.key)).map((r,i)=>{
   const original=Number(base[r.key]||0),delta=r.value-original;
   const maxChange=({move:20,jump:20,pad:300,mad:300,str:150,dex:150,int:150,luk:150,acc:500,eva:500,pdd:500,mdd:500})[r.key]??5000;
   const uncertain=r.uncertain||r.base!=null&&r.base!==original||Math.abs(delta)>maxChange;
   return '<label class="ocrRow" data-ocr-row="'+i+'" data-ocr-key="'+r.key+'"><input type="checkbox" data-ocr-include="'+i+'" '+(!uncertain?'checked':'')+'><span class="ocrLabel">'+esc(K[r.key]||r.key)+(uncertain?'<em>請核對</em>':'')+'</span><span class="ocrDb">原值 '+esc(safeValue(original))+'</span><input type="number" step="any" min="0" max="100000000" data-ocr-actual="'+i+'" aria-label="'+esc(K[r.key]||r.key)+'辨識後實際值" value="'+esc(safeValue(r.value))+'"><span class="ocrDelta" data-ocr-delta="'+i+'">'+(delta>=0?'+':'')+esc(safeValue(delta))+'</span></label>';
  }).join('');
 }
 function potentialRows(group,values){
  return values.map((r,i)=>{
   if(r.unmodeled)return div('caution','第 '+(i+1)+' 排特殊效果：'+esc(r.raw)+'。會保留文字，暫不計入傷害。');
   if(!gearOpts.includes(r.key))return '';
   const opts=gearOpts.map(k=>'<option value="'+k+'" '+(k===r.key?'selected':'')+'>'+esc(K[k]||k)+'</option>').join('');
   return '<label class="ocrRow potential" data-ocr-potential="'+group+'-'+i+'"><input type="checkbox" data-ocr-use="'+group+'-'+i+'" '+(!r.uncertain?'checked':'')+'><span class="ocrLabel">第 '+(i+1)+' 排'+(r.uncertain?'<em>請核對</em>':'')+'</span><select data-ocr-key="'+group+'-'+i+'" aria-label="'+(group==='main'?'主':'附加')+'潛能第 '+(i+1)+' 排">'+opts+'</select><input type="number" step="any" min="0" max="100000000" data-ocr-value="'+group+'-'+i+'" aria-label="'+(group==='main'?'主':'附加')+'潛能第 '+(i+1)+' 排數值" value="'+esc(safeValue(r.value))+'"><span class="ocrRaw" title="辨識原文">'+esc(r.raw.slice(0,34))+'</span></label>';
  }).join('')||note('沒有可靠辨識到這組詞條，加入背包後可手動補填。')
 }
 function renderChoices(rows){
  const list=document.getElementById('ocrCatalog');if(!list)return;
  const status=document.getElementById('ocrSearchStatus');
  if(status)status.textContent=rows.length?'找到 '+rows.length+' 件，請選定與截圖相符的名稱及等級。':'沒有相近結果，請縮短名稱或勾選「包含其他職業與部位」。';
  list.innerHTML='<option value="">請選擇資料庫裝備</option>'+rows.map((r,i)=>{
   const a=G.get(r.id),duplicate=rows.slice(0,i).filter(x=>G.get(x.id)?.[1]===a?.[1]).length;
   return '<option value="'+r.id+'" '+(r.id===state.chosen?'selected':'')+'>'+esc(candidateRow(a,duplicate))+'</option>';
  }).join('');
 }
 function updateBase(validateSelection=false){
  const box=document.getElementById('ocrDatabase');if(!box)return;
  const base=baseValues(),a=currentItem();
  const noPotential=a&&base&&potentialEditorMode({id:a[0],main:zeroLines(),extra:zeroLines()})==='hidden';
  box.innerHTML=a?(base?hint('資料庫基礎屬性：'+esc(infoStats(base)||'無固定加成')+'。截圖只會填額外增減與潛能。')+(noPotential?div('caution','這件裝備不能設定潛能，截圖中的潛能建議不會寫入。'):'')+(canWear(current(),a,state.slot||slotFor(a[0]))?'':div('caution','可加入背包核對；目前職業或部位無法穿戴這件裝備。')):div('caution','這筆裝備沒有可用的資料庫基礎屬性，請改選有完整資料的項目。')):div('caution','請先確認圖片對應的裝備。');
  const apply=document.getElementById('ocrApply');if(apply)apply.disabled=!base;
  const recognized=state.parsed.base.filter(r=>new Set([...equipBaseKeys,...gearExtraKeys]).has(r.key));
  for(const el of document.querySelectorAll('[data-ocr-row]')){
   const i=+el.dataset.ocrRow,key=el.dataset.ocrKey;
   if(!key)continue;
   const original=Number(base?.[key]||0),actual=Number(el.querySelector('[data-ocr-actual]')?.value||0),delta=actual-original;
   if(validateSelection){
    const row=recognized[i],limit=({move:20,jump:20,pad:300,mad:300,str:150,dex:150,int:150,luk:150,acc:500,eva:500,pdd:500,mdd:500})[key]??5000;
    const uncertain=!base||row?.uncertain||row?.base!=null&&row.base!==original||Math.abs(delta)>limit;
    const checkbox=el.querySelector('[data-ocr-include]');if(checkbox)checkbox.checked=!uncertain;
    const label=el.querySelector('.ocrLabel');if(label){label.querySelector('em')?.remove();if(uncertain)label.insertAdjacentHTML('beforeend','<em>請核對</em>')}
   }
   el.querySelector('.ocrDb').textContent='原值 '+original;
   el.querySelector('.ocrDelta').textContent=(delta>=0?'+':'')+delta;
  }
 }
 function render(){
  const p=state.parsed;
  const confirmed=[...p.base,...p.main,...p.extra].filter(row=>row.verifiedNumeric).length;
  modal('核對截圖辨識結果',
   note('請先確認裝備名稱、強化後實際值與潛能。標成「請核對」的欄位預設不套用；修改數字後會選取該欄。')+
   (confirmed?note('另有 '+confirmed+' 個模糊數字經局部重讀確認，仍請對照原圖。'):'')+
   '<div class="ocrLayout"><div class="ocrImage"><img src="'+state.image+'" alt="匯入的裝備截圖"></div><div class="ocrFields">'+
   field('資料庫裝備',txtinput('id="ocrSearch" type="search"','','輸入部分名稱、錯字或裝備編號','搜尋裝備')+
    '<label class="ocrScope"><input id="ocrAllJobs" type="checkbox" '+(state.allJobs?'checked':'')+'>包含其他職業與部位</label>'+
    '<small id="ocrSearchStatus" class="sub" role="status"></small><select id="ocrCatalog" aria-label="對應裝備"></select>')+
   '<div id="ocrDatabase"></div>'+secName('強化後實際值')+
   note('基礎屬性固定使用資料庫。勾選後，額外增減＝辨識實際值－資料庫原值。')+
   '<div class="ocrRows">'+(statRows()||note('未讀到可用的實際值，仍可先核對潛能。'))+'</div>'+
   secName('主潛能')+'<div class="ocrRows">'+potentialRows('main',p.main)+'</div>'+
   secName('附加潛能')+'<div class="ocrRows">'+potentialRows('extra',p.extra)+'</div>'+
   '<details class="moreStats"><summary>查看辨識原文</summary><pre class="ocrText">'+esc(p.raw.base+'\n\n'+p.raw.potential)+'</pre></details>'+
   '</div></div>'+div('bottom',B('ocrBack','返回裝備庫','back','btn')+B('ocrApply','加入背包並檢查','ok','btn primary')),true);
  renderChoices(state.candidates);updateBase();
 }
 function searchName(q){
  if(!state)return;
  const key=MapleOcrParser.nameKey(normal(q));
  const candidates=rankMatches(key?MapleOcrParser.searchNames(q,catalogue(),40,normal):
   MapleOcrParser.matchNames(state.parsed.title,catalogue(),12),state.parsed);
  if(key)state.chosen=null;
  else if(state.chosen&&!candidates.some(row=>row.id===state.chosen))state.chosen=null;
  renderChoices(candidates);updateBase();
 }
 function apply(){
  if(!state?.parsed||!baseValues())return;
  const a=currentItem(),base=clone(a[2][0]),g={id:a[0],price:0,process:0,base,actual:{},main:zeroLines(),extra:zeroLines(),mores:[],scrolls:[]};
  g.ocrNotes=['main','extra'].flatMap(group=>state.parsed[group].filter(row=>row.unmodeled).map(row=>((group==='main'?'主潛能':'附加潛能')+'：'+row.raw).slice(0,180))).slice(0,6);
  for(const row of document.querySelectorAll('[data-ocr-row]')){
   const key=row.dataset.ocrKey;
   if(!key||!row.querySelector('[data-ocr-include]')?.checked)continue;
   const value=Number(row.querySelector('[data-ocr-actual]')?.value);
   if(Number.isFinite(value)&&value>=0&&Math.abs(value-(base[key]||0))>1e-8)g.actual[key]=value;
  }
  if(potentialEditorMode(g)!=='hidden')for(const group of ['main','extra']){
   let at=0;
   for(const row of state.parsed[group]){
    const marker=group+'-'+state.parsed[group].indexOf(row),box=document.querySelector('[data-ocr-potential="'+marker+'"]');
    if(!box||!box.querySelector('[data-ocr-use]')?.checked)continue;
    const key=box.querySelector('[data-ocr-key]')?.value,value=Number(box.querySelector('[data-ocr-value]')?.value);
    if(key&&gearOpts.includes(key)&&Number.isFinite(value)&&value>0&&at<3)g[group][at++]=[key,value];
   }
  }
  const c=current();if(inventoryOf(c).length>=10000){toast('背包已滿');return}
  const count=inventoryOf(c).filter(r=>r.item.id===a[0]).length;
  const saved=putInBag(c,g,count?'第 '+(count+1)+' 件':'');
  bagState={slot:state.slot,q:'',limit:48};
  if(state.image)URL.revokeObjectURL(state.image);state=null;epoch++;
  save();editor();gearModal('@'+saved.id,true);toast('已加入背包，請再次核對辨識屬性');
 }
 document.addEventListener('click',e=>{
  const button=e.target.closest('button[data-go]');if(!button)return;
  if(button.dataset.go==='ocrChoose')document.getElementById('ocrFile')?.click();
  if(button.dataset.go==='ocrPaste')pasteClipboard();
  if(button.dataset.go==='ocrBack'&&state){const {slot,query}=state;if(state.image)URL.revokeObjectURL(state.image);state=null;epoch++;equipmentFinder(slot,query)}
  if(button.dataset.go==='ocrApply')apply();
 });
 document.addEventListener('change',e=>{
  const el=e.target;
  if(el.id==='ocrFile'&&el.files?.[0])recognize(el.files[0]);
  if(el.id==='ocrCatalog'&&state){state.chosen=Number(el.value)||null;updateBase(true)}
  if(el.id==='ocrAllJobs'&&state){state.allJobs=el.checked;searchName(document.getElementById('ocrSearch')?.value||'')}
 });
 document.addEventListener('paste',e=>{
  if(modalAction!=='finder'&&modalAction!=='ocrPreview')return;
  const file=[...(e.clipboardData?.files||[])].find(item=>item.type.startsWith('image/'))||
   [...(e.clipboardData?.items||[])].find(item=>item.type.startsWith('image/'))?.getAsFile();
  if(file){e.preventDefault();recognize(file)}
 });
 document.addEventListener('input',e=>{
  const el=e.target;
  if(el.id==='ocrSearch'&&state)searchName(el.value);
  if(el.dataset.ocrActual!=null){const check=el.closest('[data-ocr-row]')?.querySelector('[data-ocr-include]');if(check)check.checked=true;updateBase()}
  if(el.dataset.ocrValue!=null){const box=el.closest('[data-ocr-potential]');if(box)box.querySelector('[data-ocr-use]').checked=true}
 });
 dialog.addEventListener('close',()=>{if(state){if(state.image)URL.revokeObjectURL(state.image);state=null;epoch++}});
})();
