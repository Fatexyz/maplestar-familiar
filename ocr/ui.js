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
  const image=new Image();image.onload=()=>resolve([image.naturalWidth,image.naturalHeight]);image.onerror=()=>reject(new Error('無法讀取圖片'));image.src=src;
 })}
 function progress(message){const el=document.getElementById('ocrStatus');if(el)el.textContent=message}
 async function recognize(file){
  if(!file.type.startsWith('image/'))throw new Error('請選 PNG、JPG 或 WebP 截圖');
  if(file.size>20*1024*1024)throw new Error('圖片超過 20 MB，請先裁切裝備視窗');
  const token=++epoch;
  if(state?.image)URL.revokeObjectURL(state.image);
  state={slot:tmp.slot||'',query:tmp.q||'',image:URL.createObjectURL(file),parsed:null,candidates:[],chosen:null,allJobs:false};
  modalAction='ocrLoading';modal('從截圖新增裝備','<div class="ocrLoading"><img alt="待辨識的裝備截圖" src="'+state.image+'"><p id="ocrStatus" role="status">正在讀取圖片…</p></div>'+div('bottom',B('ocrBack','返回裝備庫','back','btn')),true);
  let worker;
  try{
   const [width,height]=await imageSize(state.image);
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
   let parsed=await readLayout(cut);
   const firstName=MapleOcrParser.matchNames(parsed.title,allCatalogue(),1)[0];
   if(cut<width&&((firstName?.score??9)>2||parsed.main.length+parsed.extra.length<5)){
    progress('正在分開並排的裝備視窗…');
    const alternate=await readLayout(Math.floor(width/2));
    if(quality(alternate)>quality(parsed))parsed=alternate;
   }
   if((MapleOcrParser.matchNames(parsed.title,allCatalogue(),1)[0]?.score??9)>1){
    progress('正在單獨辨識裝備名稱…');
    const side=width>1100?Math.floor(width/2):width;
    const nameText=(await worker.recognize(file,{rectangle:{left:30,top:25,width:side-50,height:Math.min(150,height-25)}})).data.text;
    if(token!==epoch)throw Error('已取消');
    const title=MapleOcrParser.parse(nameText).title;
    const focused=MapleOcrParser.matchNames(title,allCatalogue(),1)[0];
    const previous=MapleOcrParser.matchNames(parsed.title,allCatalogue(),1)[0];
    if(focused&&(focused.score<(previous?.score??9)))parsed.title=title;
   }
   state.parsed=parsed;
   const allMatches=MapleOcrParser.matchNames(parsed.title,allCatalogue(),12);
   const ownMatches=MapleOcrParser.matchNames(parsed.title,catalogue(),12);
   if((ownMatches[0]?.score??9)>2&&(allMatches[0]?.score??9)<=2)state.allJobs=true;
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
  modal('核對截圖辨識結果',
   note('請先確認裝備名稱、強化後實際值與潛能。標成「請核對」的欄位預設不套用；修改數字後會選取該欄。')+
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
  const candidates=key?MapleOcrParser.searchNames(q,catalogue(),40,normal):
   MapleOcrParser.matchNames(state.parsed.title,catalogue(),12);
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
