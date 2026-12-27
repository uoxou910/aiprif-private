(function(){
// Keep only one next-file payload in memory while a previous request is running.
function prepareCardFile(read,file){
 return Promise.resolve().then(()=>read(file)).then(data=>({ok:true,data}),error=>({ok:false,error}));
}
const C=window.SITE_D_CONFIG||{};
let cards=[],authToken='';try{authToken=sessionStorage.getItem('freca_site_b_public_pin_token')||'';}catch(_){};
let siteBUploadInProgress=false;
let siteBSaveInProgress=false;
let inlineRoot=null,inlineClose=null,inlineCreated=[],inlineNotice='';
function siteBShowSaving(message){
 let el=document.getElementById('site-b-save-progress');
 if(!el){
  el=document.createElement('div');
  el.id='site-b-save-progress';
  el.setAttribute('role','status');
  el.setAttribute('aria-live','polite');
  (inlineRoot||document.body).appendChild(el);
 }
 el.textContent=message;
}
function siteBHideSaving(){document.getElementById('site-b-save-progress')?.remove();}
window.addEventListener('beforeunload',e=>{
 if(siteBUploadInProgress||siteBSaveInProgress){
  e.preventDefault();
  e.returnValue='';
 }
});

const $=s=>(inlineRoot||document).querySelector(inlineRoot&&s==='#editor-host'?'#site-b-inline-editor-host':inlineRoot&&s==='#toast'?'#site-b-inline-toast':s);
const esc=s=>String(s??'').replace(/[&<>"']/g,c=>({
  '&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'
}[c]));

function siteBListThumb(url){
 const src=String(url||'');
 if(!/^https:\/\/drive\.google\.com\/thumbnail\?/i.test(src))return src;
 if(/[?&]sz=/i.test(src))return src.replace(/([?&]sz=)[^&]*/i,'$1w480');
 return src+'&sz=w480';
}

const configured=()=>C.gasUrl &&
  /^https:\/\/script\.google\.com\/macros\/s\//.test(C.gasUrl) &&
  !C.gasUrl.includes('YOUR_');

const toast=m=>{
  const t=$('#toast');
  if(!t)return;
  t.textContent=m;
  t.classList.add('show');
  setTimeout(()=>t.classList.remove('show'),1800);
};

async function post(action,data={}){
 const route={upload:'pinUpload',update:'pinUpdate',delete:'pinDelete'}[action];
 if(!route)throw Error('未対応の操作です');
 return window.SiteD.api(route,data,authToken);
}
// The original Site B GAS has no separate tag fields; keep both flags as
// distinct invisible code suffixes, then remove them at every display boundary.
// The preexisting darkened suffix must remain compatible with older saved cards.
const DARK_CODE_MARK='\u2063\u2063\u2063';
const MIKUKO_CODE_MARK='\u2064\u2064\u2064';
const NO_AUTO_ZOOM_MARK='\u2061\u2061\u2061';
function siteBCodeMeta(rawCode){
 let code=String(rawCode??''),darkened=false,mikuko=false,noAutoZoom=false;
 for(;;){
  if(code.endsWith(DARK_CODE_MARK)){
   code=code.slice(0,-DARK_CODE_MARK.length);darkened=true;
  }else if(code.endsWith(MIKUKO_CODE_MARK)){
   code=code.slice(0,-MIKUKO_CODE_MARK.length);mikuko=true;
  }else if(code.endsWith(NO_AUTO_ZOOM_MARK)){
   code=code.slice(0,-NO_AUTO_ZOOM_MARK.length);noAutoZoom=true;
  }else break;
 }
 return {code,darkened,mikuko,noAutoZoom};
}
function siteBDecodeCard(card){
 const meta=siteBCodeMeta(card?.code);
 return {...card,code:meta.code,
  darkened:meta.darkened||card?.darkened===true||String(card?.darkened).toLowerCase()==='true',
  mikuko:meta.mikuko||card?.mikuko===true||String(card?.mikuko).toLowerCase()==='true',
  noAutoZoom:meta.noAutoZoom||card?.noAutoZoom===true||String(card?.noAutoZoom).toLowerCase()==='true'};
}
function siteBEncodeCode(code,darkened,mikuko,noAutoZoom){
 const plain=siteBCodeMeta(code).code;
 return plain+(darkened?DARK_CODE_MARK:'')+(mikuko?MIKUKO_CODE_MARK:'')+(noAutoZoom?NO_AUTO_ZOOM_MARK:'');
}
function normalizeSearchText(s){
  return String(s??'')
    .normalize('NFKC')
    .toLowerCase()
    .replace(/[\u30a1-\u30f6]/g,ch =>
      String.fromCharCode(ch.charCodeAt(0)-0x60)
    );
}

function showMessage(t,m){
  document.body.innerHTML=
    '<div class="setup-warning"><b>'+esc(t)+'</b><br>'+esc(m)+'</div>';
}

function returnToList(){
 if(inlineRoot){finishInline();return;}
 try{sessionStorage.setItem('freca_site_b_return_from_register','1');}catch(_){}
 location.replace('index.html');
}
async function init(){
 if(!configured()){showMessage('初期設定が必要です','GAS URLが設定されていません。');return;}
 if(!navigator.onLine){showMessage('オフラインです','フレカの登録にはインターネット接続が必要です。');return;}
 if(!authToken){location.replace('index.html?register=1');return;}
 document.body.innerHTML='<main class="auth-screen"><div class="login-panel"><p class="note" role="status">読み込み中…</p><a href="index.html">戻る</a></div></main>';
 try{
  cards=((await window.SiteD.api('public',{},authToken)).cards||[]).map(siteBDecodeCard);
  render();
 }catch(e){
  if(e.message==='PIN_REQUIRED'){
   try{sessionStorage.removeItem('freca_site_b_public_pin_token');}catch(_){}
   location.replace('index.html?register=1');
  }else showMessage('一覧の読み込みに失敗しました',e.message||'再度お試しください');
 }
}
function render(){
 (inlineRoot||document.body).innerHTML='<main class="container site-b-registration-base"><a href="index.html" id="registration-back">＜ 戻る</a><button class="btn primary" type="button" id="upload-trigger">＋ フレカを追加</button></main><div id="'+(inlineRoot?'site-b-inline-editor-host':'editor-host')+'"></div><div class="toast" id="'+(inlineRoot?'site-b-inline-toast':'toast')+'"></div>';
 $('#registration-back').onclick=e=>{e.preventDefault();if(!siteBUploadInProgress)returnToList();};
 $('#upload-trigger').onclick=openUploader;
 openUploader();
}
document.addEventListener('keydown',e=>{
 if((!inlineRoot&&document.body.dataset.page!=='edit')||e.key!=='Escape'||siteBUploadInProgress)return;
 if(closeSiteBUploadZoom())return;
 const duplicates=$('#site-b-duplicates-modal');
 if(duplicates&&!duplicates.classList.contains('hidden')){$('#site-b-duplicates-close').click();return;}
 $('#upload-close')?.click();
});
function closeSiteBUploadZoom(){
 const zoom=$('#site-b-upload-zoom');
 if(!zoom || zoom.classList.contains('hidden'))return false;
 zoom.classList.add('hidden');
 zoom.querySelector('img')?.removeAttribute('src');
 return true;
}

// Suggestions come from existing Site B cards and current unsaved ZIP entries.
// A datalist is advisory: users can always type/edit any name after selection.
function siteBInputHistory(kind,extra=[]){
 const field=kind==='code'?'code':'chara',seen=new Set(),values=[];
 for(const item of [...extra,...cards]){
  const value=String(item?.[field]||'').trim();
  const key=normalizeSearchText(value);
  if(!value||seen.has(key))continue;
  seen.add(key);
  values.push(value);
 }
 return values;
}
function setupSiteBInputHistory(extra=[]){
 const host=$('#editor-host');
 if(!host)return;
 host._siteBNameSuggestController?.abort();
 const controller=new AbortController();
 host._siteBNameSuggestController=controller;
 let popup=host.querySelector('#site-b-name-popup');
 if(!popup){
  popup=document.createElement('div');
  popup.id='site-b-name-popup';
  popup.className='site-b-name-popup';
  popup.setAttribute('role','listbox');
  host.appendChild(popup);
 }
 popup.hidden=true;
 popup.innerHTML='';
 let current=null,matched=[],selected=-1,applyingSuggestion=false;
 const composingInputs=new WeakSet();
 const hide=()=>{
  popup.hidden=true;
  popup.innerHTML='';
  if(current){
   current.setAttribute('aria-expanded','false');
   current.removeAttribute('aria-activedescendant');
  }
  matched=[];
  selected=-1;
 };
 const position=()=>{
  if(popup.hidden||!current?.isConnected)return;
  const input=current;
  if(matchMedia('(max-width:699px)').matches&&input.closest('.mobile-upload-page')){
   const anchor=input.parentElement;
   if(popup.parentElement!==anchor)anchor.appendChild(popup);
   const rect=input.getBoundingClientRect(),base=anchor.getBoundingClientRect();
   popup.style.position='absolute';
   popup.style.left=(rect.left-base.left)+'px';
   popup.style.top=(rect.bottom-base.top+4)+'px';
   popup.style.width=rect.width+'px';
   popup.style.maxHeight='180px';
   return;
  }
  if(popup.parentElement!==host)host.appendChild(popup);
  popup.style.position='';
  const rect=input.getBoundingClientRect();
  const viewport=window.visualViewport;
  const bottom=viewport?viewport.offsetTop+viewport.height:innerHeight;
  popup.style.left=rect.left+'px';
  popup.style.top=(rect.bottom+4)+'px';
  popup.style.width=rect.width+'px';
  popup.style.maxHeight=Math.max(36,Math.min(214,bottom-rect.bottom-8))+'px';
  const actual=popup.getBoundingClientRect();
  popup.style.left=(rect.left+(rect.left-actual.left))+'px';
  popup.style.top=(rect.bottom+4+(rect.bottom+4-actual.top))+'px';
 };
 const highlight=()=>{
  const options=popup.querySelectorAll('[data-site-b-suggest]');
  options.forEach((button,i)=>{
   const active=i===selected;
   button.classList.toggle('is-active',active);
   button.setAttribute('aria-selected',String(active));
   if(active){
    current.setAttribute('aria-activedescendant',button.id);
    if(button.offsetTop<popup.scrollTop)popup.scrollTop=button.offsetTop;
    else if(button.offsetTop+button.offsetHeight>popup.scrollTop+popup.clientHeight)popup.scrollTop=button.offsetTop+button.offsetHeight-popup.clientHeight;
   }
  });
  if(selected<0)current?.removeAttribute('aria-activedescendant');
 };
 const choose=value=>{
  const input=current;
  if(!input?.isConnected)return hide();
  if(typeof value!=='string')return hide();
  applyingSuggestion=true;
  try{
   // End the old IME composition BEFORE assigning the full candidate.
   // Never let insertText merge the candidate with the composing prefix.
   const ios=/iPad|iPhone|iPod/.test(navigator.userAgent)||
    (navigator.platform==='MacIntel'&&navigator.maxTouchPoints>1);
   if(composingInputs.has(input)||ios){
    if(document.activeElement===input)input.blur();
    composingInputs.delete(input);
   }
   input.value=value;
   if(document.activeElement!==input)input.focus({preventScroll:true});
   // Focus/IME commit can restore an older prefix, so assign once more.
   input.value=value;
   input.setSelectionRange(value.length,value.length);
   input.dispatchEvent(new Event('input',{bubbles:true}));
  }finally{applyingSuggestion=false;}
  hide();
 };
 const show=input=>{
  current=input;
  const query=normalizeSearchText(input.value.trim());
  if(!query){hide();return;}
  const kind=input.matches('input[data-code],input.code')?'code':'chara';
  const entryKey=input.dataset.code||input.dataset.chara||'';
  const otherEntries=entryKey?extra.filter(item=>String(item.key)!==entryKey):extra;
  matched=siteBInputHistory(kind,otherEntries)
   .filter(v=>normalizeSearchText(v).includes(query))
   .sort((a,b)=>{
    const pa=normalizeSearchText(a).startsWith(query)?0:1;
    const pb=normalizeSearchText(b).startsWith(query)?0:1;
    return pa-pb;
   }).slice(0,10);
  if(!matched.length){hide();return;}
  selected=-1;
  popup.innerHTML=matched.map((value,i)=>
   `<button type="button" role="option" id="site-b-suggest-${i}" aria-selected="false" class="site-b-name-option" data-site-b-suggest="${i}">${esc(value)}</button>`
  ).join('');
  popup.hidden=false;
  input.setAttribute('aria-expanded','true');
  popup.querySelectorAll('[data-site-b-suggest]').forEach(button=>{
   button.tabIndex=-1;
   // Select on a touch tap before Safari transfers focus to the button.
   let touch=null;
   button.addEventListener('touchstart',e=>{
    if(e.touches.length!==1){touch=null;return;}
    const t=e.touches[0];touch={x:t.clientX,y:t.clientY,id:t.identifier};
   },{passive:true});
   button.addEventListener('touchmove',e=>{
    const t=e.touches[0];
    if(touch&&(!t||Math.abs(t.clientX-touch.x)>8||Math.abs(t.clientY-touch.y)>8))touch=null;
   },{passive:true});
   button.addEventListener('touchcancel',()=>{touch=null;});
   button.addEventListener('touchend',e=>{
    if(!touch||!Array.from(e.changedTouches).some(t=>t.identifier===touch.id)){touch=null;return;}
    touch=null;
    if(e.cancelable)e.preventDefault();
    choose(matched[Number(button.dataset.siteBSuggest)]);
   },{passive:false});
   button.addEventListener('mousedown',e=>e.preventDefault());
   button.addEventListener('click',()=>choose(matched[Number(button.dataset.siteBSuggest)]));
  });
  position();
 };
 const inputs=host.querySelectorAll('input[data-code],input[data-chara],input.chara,input.code');
 inputs.forEach(input=>{
  input.removeAttribute('list');
  input.setAttribute('autocomplete','off');
  input.setAttribute('role','combobox');
  input.setAttribute('aria-autocomplete','list');
  input.setAttribute('aria-controls',popup.id);
  input.setAttribute('aria-expanded','false');
  input.addEventListener('compositionstart',()=>composingInputs.add(input));
  input.addEventListener('compositionend',()=>{composingInputs.delete(input);if(!applyingSuggestion)show(input);});
  input.addEventListener('input',()=>{if(!applyingSuggestion)show(input);});
  input.addEventListener('focus',()=>{if(!applyingSuggestion)show(input);});
  input.addEventListener('keydown',e=>{
   if(e.isComposing||e.keyCode===229)return;
   if(popup.hidden||input!==current)return;
   if(e.key==='ArrowDown'||e.key==='ArrowUp'){
    e.preventDefault();
    selected=e.key==='ArrowDown'?(selected+1)%matched.length:(selected-1+matched.length)%matched.length;
    highlight();
   }else if(e.key==='Enter'&&matched.length){
    e.preventDefault();
    e.stopPropagation();
    choose(matched[selected>=0?selected:0]);
   }else if(e.key==='Escape'){
    e.preventDefault();
    e.stopPropagation();
    hide();
   }else if(e.key==='Tab'){
    hide();
   }
  });
  input.addEventListener('blur',()=>setTimeout(()=>{
   if(current===input&&!popup.contains(document.activeElement))hide();
  },100));
 });
 const reposition=()=>{
  if(!popup.hidden&&current?.isConnected)position();
  else if(!popup.hidden)hide();
 };
 host.addEventListener('scroll',reposition,{capture:true,passive:true,signal:controller.signal});
 window.addEventListener('scroll',reposition,{passive:true,signal:controller.signal});
 window.addEventListener('resize',reposition,{passive:true,signal:controller.signal});
 // Native page scrolling on mobile; viewport changes only reposition suggestions.
 const vv=window.visualViewport;
 vv?.addEventListener('resize',reposition,{passive:true,signal:controller.signal});
 vv?.addEventListener('scroll',reposition,{passive:true,signal:controller.signal});
}
function openUploader(){
 if(siteBUploadInProgress||siteBSaveInProgress){toast('保存処理中です。完了後に追加できます');return;}
 const imageMime={
  png:'image/png',jpg:'image/jpeg',jpeg:'image/jpeg',webp:'image/webp',
  gif:'image/gif',bmp:'image/bmp',avif:'image/avif',apng:'image/png',
  jpe:'image/jpeg',jfif:'image/jpeg',svg:'image/svg+xml',
  heic:'image/heic',heif:'image/heif',tif:'image/tiff',tiff:'image/tiff'
 };
 const MAX_IMAGE=8*1024*1024,MAX_ZIP=150*1024*1024,MAX_UNPACKED=180*1024*1024;
 const entries=[];let serial=0,preparing=false,submitting=false,closed=false,copyFirstChara=false,preparedHead=null;
 // Start preparing the first original file while the user enters its names.
 const warmHead=()=>{
  const file=entries[0]?.file;
  if(!file){preparedHead=null;return;}
  if(preparedHead?.file!==file)preparedHead={file,promise:prepareCardFile(readDataURL,file)};
 };
 const getExt=name=>String(name).split('.').pop().toLowerCase();
 const isImageName=name=>Object.prototype.hasOwnProperty.call(imageMime,getExt(name));
 const displayName=path=>String(path).replace(/\\/g,'/').split('/').pop();
 const notify=msg=>{const el=$('#upload-status');if(el){el.textContent=msg;el.hidden=!msg;}};
 const revoke=item=>{if(item.preview)URL.revokeObjectURL(item.preview);};
 const release=()=>{entries.forEach(revoke);entries.length=0;preparedHead=null;};
 const dismiss=()=>{
  if(submitting)return;
  closed=true;release();closeEditor();returnToList();
 };
 const ensureFflate=()=>{
  if(window.fflate?.unzipSync)return Promise.resolve(window.fflate);
  if(!window.__siteBZipLoader){
   window.__siteBZipLoader=new Promise((resolve,reject)=>{
    const tag=document.createElement('script');
    tag.src='https://cdn.jsdelivr.net/npm/fflate@0.8.2/umd/index.js';
    tag.async=true;tag.onload=()=>window.fflate?.unzipSync?resolve(window.fflate):reject(Error('ZIPの解凍機能を読み込めませんでした'));
    tag.onerror=()=>reject(Error('ZIPの解凍機能を読み込めませんでした。ネットワーク接続を確認してください'));
    document.head.appendChild(tag);
   }).catch(e=>{window.__siteBZipLoader=null;throw e;});
  }
  return window.__siteBZipLoader;
 };
 $('#editor-host').innerHTML=`<div class="dialog-shade" id="upload-shade">
 <section class="dialog card-entry-dialog" role="dialog" aria-modal="true" aria-labelledby="upload-title">
  <div class="row between dialog-heading">
   <h2 id="upload-title">フレカを追加</h2>
   <button class="dialog-x" id="upload-close" type="button" aria-label="閉じる">×</button>
  </div>
  <div class="card-upload-zone" id="upload-zone" tabindex="0" role="button" aria-label="画像またはZIPを選択">
   <span class="upload-symbol">＋</span><strong>画像・ZIPを選択</strong>
   <span class="upload-hint">またはここにドロップ</span>
  </div>
  <input id="upload-files" type="file" accept="image/*,.zip,application/zip,application/x-zip-compressed" multiple hidden>
  <p class="site-b-upload-status" id="upload-status" role="status" aria-live="polite" hidden></p>
  <label id="site-b-chara-copy-row" class="card-chara-bulk hidden"><input type="checkbox" id="site-b-chara-copy">一番上のキャラ名を全てのキャラ名欄に反映する</label>
  <div id="upload-details" class="upload-entries"></div>
  <div class="dialog-actions hidden" id="upload-actions">
   <button class="btn primary" id="upload-save" type="button">追加する</button>
  </div>
 </section></div>
 <div class="overlay hidden" id="site-b-upload-zoom" role="dialog" aria-modal="true" aria-label="追加する画像の拡大">
   <img id="site-b-upload-zoom-image" alt="追加する画像の拡大">
   <button type="button" class="overlay-close" id="site-b-upload-zoom-close" aria-label="閉じる">×</button>
 </div>
 <div class="overlay hidden" id="site-b-duplicates-modal" role="dialog" aria-modal="true" aria-label="同一フレカ一覧">
  <section class="site-b-duplicates-panel">
   <div class="site-b-duplicates-heading"><strong id="site-b-duplicates-title">同一フレカ</strong><button type="button" class="site-b-duplicates-close" id="site-b-duplicates-close" aria-label="閉じる">×</button></div>
   <div class="site-b-duplicates-grid" id="site-b-duplicates-grid"></div>
  </section>
 </div>`;
 const zoom=$('#site-b-upload-zoom');
 $('#site-b-upload-zoom-close').onclick=closeSiteBUploadZoom;
 zoom.onclick=e=>{if(e.target===zoom)closeSiteBUploadZoom();};
 const duplicatesModal=$('#site-b-duplicates-modal');
 const duplicatesGrid=$('#site-b-duplicates-grid');
 const closeDuplicates=()=>{
  duplicatesModal.classList.add('hidden');
  duplicatesGrid.innerHTML='';
 };
 $('#site-b-duplicates-close').onclick=closeDuplicates;
 duplicatesModal.onclick=e=>{if(e.target===duplicatesModal)closeDuplicates();};
 const duplicateKey=item=>JSON.stringify([normalizeSearchText(String(item.chara||'').trim()),normalizeSearchText(String(item.code||'').trim()),!!item.darkened,!!item.mikuko]);
 // The registered list is fixed during this form; build its duplicate index only once.
 const duplicateIndex=new Map();
 for(const card of cards){
  const key=duplicateKey(card);
  if(!duplicateIndex.has(key))duplicateIndex.set(key,[]);
  duplicateIndex.get(key).push(card);
 }
 const duplicateMatches=item=>String(item.chara||'').trim()&&String(item.code||'').trim()?(duplicateIndex.get(duplicateKey(item))||[]):[];
 const refreshDuplicates=()=>{
  for(const item of entries){
   const button=$('#upload-details [data-duplicate="'+item.key+'"]');
   if(!button)continue;
   const count=duplicateMatches(item).length;
   button.textContent='同一:'+count+'件';
   button.disabled=count===0;
   button.setAttribute('aria-label',count?'一致する登録済みフレカ '+count+'件を表示':'一致する登録済みフレカはありません');
  }
 };
 const showDuplicates=key=>{
  const item=entries.find(x=>x.key===key);
  if(!item)return;
  const matches=duplicateMatches(item);
  if(!matches.length)return;
  $('#site-b-duplicates-title').textContent='同一フレカ '+matches.length+'件';
  duplicatesGrid.innerHTML=matches.map((card,i)=>`<button type="button" class="site-b-duplicate-image" data-duplicate-image="${i}" aria-label="${esc(card.chara+' '+card.code)}の画像を拡大">${card.image_url?`<img src="${esc(siteBListThumb(card.image_url))}" alt="${esc(card.code)}" loading="lazy">`:'<span>画像なし</span>'}</button>`).join('');
  duplicatesGrid.querySelectorAll('[data-duplicate-image]').forEach(button=>button.onclick=()=>{
   const card=matches[Number(button.dataset.duplicateImage)];
   if(!card?.image_url)return;
   $('#site-b-upload-zoom-image').src=card.image_url;
   zoom.classList.remove('hidden');
  });
  duplicatesModal.classList.remove('hidden');
 };
 const zone=$('#upload-zone'),picker=$('#upload-files'),submit=$('#upload-save'),actions=$('#upload-actions');
 const syncFirstChara=()=>{
  if(!copyFirstChara||entries.length<2)return;
  const first=entries[0].chara;
  for(let i=1;i<entries.length;i++)entries[i].chara=first;
  $('#upload-details')?.querySelectorAll('input[data-chara]').forEach((input,i)=>{if(i>0)input.value=first;});
  refreshDuplicates();
 };
 const paint=()=>{
  const host=$('#upload-details');if(!host)return;
  warmHead();
  if(entries.length<2)copyFirstChara=false;
  host.innerHTML=entries.map((item,i)=>`<div class="upload-entry" data-entry="${item.key}">
   <button type="button" class="upload-thumb site-b-upload-zoom-trigger" data-zoom="${item.key}" aria-label="${i+1}件目の画像を拡大"><img src="${esc(item.preview)}" alt="画像プレビュー" loading="lazy" decoding="async"></button>
   <div class="upload-fields">
    <input type="text" data-chara="${item.key}" aria-label="${i+1}件目のキャラ名" placeholder="キャラ名" maxlength="120" value="${esc(item.chara)}">
    <input type="text" data-code="${item.key}" aria-label="${i+1}件目のコーデ名" placeholder="コーデ名" maxlength="120" value="${esc(item.code)}">
   </div>
<div class="site-b-upload-tags"><label class="site-b-dark-check site-b-upload-dark"><input type="checkbox" data-dark="${item.key}" ${item.darkened?'checked':''}>ダーク化</label><label class="site-b-dark-check site-b-upload-dark"><input type="checkbox" data-mikuko="${item.key}" ${item.mikuko?'checked':''}>ミクコ</label><label class="site-b-dark-check site-b-upload-dark"><input type="checkbox" data-no-auto-zoom="${item.key}" ${item.noAutoZoom?'checked':''}>画像拡大なし</label><button type="button" class="site-b-duplicate-count" data-duplicate="${item.key}" disabled>同一:0件</button></div>
   <button type="button" class="upload-remove" data-remove="${item.key}" aria-label="${i+1}件目を除外">×</button>
  </div>`).join('');
  const bulkRow=$('#site-b-chara-copy-row'),bulkCheck=$('#site-b-chara-copy');
  bulkRow.classList.toggle('hidden',entries.length<2);
  bulkCheck.checked=copyFirstChara;
  bulkCheck.onchange=()=>{copyFirstChara=bulkCheck.checked;syncFirstChara();};
  syncFirstChara();
  refreshDuplicates();
  actions.classList.toggle('hidden',entries.length===0);
  submit.textContent=`${entries.length}件を追加する`;
  setupSiteBInputHistory(entries);
  host.querySelectorAll('[data-zoom]').forEach(button=>button.onclick=()=>{
   const item=entries.find(x=>x.key===button.dataset.zoom);
   if(!item)return;
   $('#site-b-upload-zoom-image').src=item.preview;
   zoom.classList.toggle('freca-fit-image',!!item.noAutoZoom);
   zoom.classList.remove('hidden');
  });
  host.querySelectorAll('[data-duplicate]').forEach(button=>button.onclick=()=>showDuplicates(button.dataset.duplicate));
  host.querySelectorAll('[data-code]').forEach(input=>input.oninput=()=>{
   const item=entries.find(x=>x.key===input.dataset.code);if(item)item.code=input.value;
   refreshDuplicates();
  });
  host.querySelectorAll('[data-chara]').forEach((input,i)=>input.oninput=()=>{
   const item=entries.find(x=>x.key===input.dataset.chara);if(item)item.chara=input.value;
   if(copyFirstChara){
    if(i===0)syncFirstChara();
    else{copyFirstChara=false;bulkCheck.checked=false;}
   }
   refreshDuplicates();
  });
  host.querySelectorAll('[data-dark]').forEach(input=>input.onchange=()=>{
   const item=entries.find(x=>x.key===input.dataset.dark);if(item)item.darkened=input.checked;
   refreshDuplicates();
  });
  host.querySelectorAll('[data-mikuko]').forEach(input=>input.onchange=()=>{
   const item=entries.find(x=>x.key===input.dataset.mikuko);if(item)item.mikuko=input.checked;
   refreshDuplicates();
  });
  host.querySelectorAll('[data-no-auto-zoom]').forEach(input=>input.onchange=()=>{
   const item=entries.find(x=>x.key===input.dataset.noAutoZoom);if(item)item.noAutoZoom=input.checked;
  });
  host.querySelectorAll('[data-remove]').forEach(button=>button.onclick=()=>{
   if(preparing||submitting)return;
   const i=entries.findIndex(x=>x.key===button.dataset.remove);
   if(i>=0){revoke(entries[i]);entries.splice(i,1);paint();notify(`${entries.length}件の画像を選択中`);}
  });
 };
 const addEntry=(file,path)=>{
  if(!isImageName(file.name))return false;
  if(!file.size||file.size>MAX_IMAGE)throw Error(`${path}：画像は8MB以下にしてください`);
  entries.push({key:String(++serial),file,path,
   code:'',chara:'',darkened:false,mikuko:false,noAutoZoom:false,preview:URL.createObjectURL(file)});
  return true;
 };
 const addFiles=async fileList=>{
  const list=[...fileList];if(!list.length||preparing||submitting||closed)return;
  preparing=true;picker.disabled=true;zone.classList.add('upload-busy');submit.disabled=true;
  let added=0,skipped=0;const errors=[];
  try{
   for(const file of list){
    if(closed)break;
    if(getExt(file.name)!=='zip'){
     try{if(addEntry(file,file.name))added++;else skipped++;}catch(e){errors.push(e.message);}
     continue;
    }
    notify(`ZIPを展開中：${file.name}`);
    try{
     if(file.size>MAX_ZIP)throw Error('ZIPは150MB以下にしてください');
     const lib=await ensureFflate();
     const bytes=new Uint8Array(await file.arrayBuffer());
     let unpacked=0;
     const extracted=lib.unzipSync(bytes,{filter:meta=>{
      const name=meta.name.replace(/\\/g,'/');
      if(name.startsWith('__MACOSX/')||name.split('/').some(p=>p.startsWith('._')))return false;
      if(!isImageName(name)){skipped++;return false;}
      if(meta.originalSize>MAX_IMAGE){errors.push(`${name}：画像は8MB以下にしてください`);return false;}
      if(unpacked+meta.originalSize>MAX_UNPACKED)throw Error('ZIPの展開後サイズが上限を超えています');
      unpacked+=meta.originalSize;return true;
     }});
     for(const [name,content] of Object.entries(extracted)){
      if(closed)break;
      const image=new File([content],displayName(name),{type:imageMime[getExt(name)]});
      try{if(addEntry(image,name))added++;else skipped++;}catch(e){errors.push(e.message);}
     }
    }catch(e){errors.push(`${file.name}：${e.message}`);}
   }
   if(!closed){paint();notify(`${entries.length}件の画像を選択中${skipped?`（画像以外${skipped}件を除外）`:''}${errors.length?`・処理できなかったファイル${errors.length}件`:''}`);
    if(errors.length)alert(errors.slice(0,6).join('\n')+(errors.length>6?`\nほか${errors.length-6}件`:''));}
  }finally{
   preparing=false;picker.disabled=false;zone.classList.remove('upload-busy');submit.disabled=false;
  }
 };
 const mobilePage=matchMedia('(max-width:699px)').matches;
 if(mobilePage){
  const shade=$('#upload-shade');
  shade.classList.add('mobile-upload-page');
  shade.querySelector('section').setAttribute('aria-modal','false');
  shade.querySelector('section').setAttribute('role','main');
  const close=$('#upload-close');
  const heading=close.closest('.dialog-heading');
  heading.classList.remove('row','between');
  heading.classList.add('mobile-upload-heading');
  heading.prepend(close);
  close.textContent='< 戻る';
  close.setAttribute('aria-label','フレカ一覧に戻る');
  window.scrollTo({top:0,behavior:'instant'});
 }
 $('#upload-close').onclick=dismiss;
 $('#upload-shade').onclick=e=>{if(e.target.id==='upload-shade')dismiss();};
 zone.onclick=()=>picker.click();
 zone.onkeydown=e=>{if(e.key==='Enter'||e.key===' '){e.preventDefault();picker.click();}};
 picker.onchange=e=>{addFiles(e.target.files);e.target.value='';};
 zone.ondragover=e=>{e.preventDefault();zone.classList.add('dragging');};
 zone.ondragleave=()=>zone.classList.remove('dragging');
 zone.ondrop=e=>{e.preventDefault();zone.classList.remove('dragging');addFiles(e.dataTransfer.files);};
 submit.onclick=async()=>{
 if(!entries.length||preparing||submitting||siteBUploadInProgress||siteBSaveInProgress)return;
 const work=entries.map(x=>({file:x.file,path:x.path,chara:x.chara.trim(),code:x.code.trim(),darkened:!!x.darkened,mikuko:!!x.mikuko,noAutoZoom:!!x.noAutoZoom}));
 if(work.some(x=>!x.chara||!x.code)){
  alert('すべての画像にキャラ名とコーデ名を入力してください。');
  return;
 }
 submitting=true;
 closed=true;
 picker.disabled=true;
 submit.disabled=true;
 // Reuse the first file prepared during form entry, without changing its bytes.
 const initial=preparedHead?.file===work[0].file?preparedHead.promise:null;
 release();
 closeEditor();
 siteBUploadInProgress=true;
 siteBShowSaving(`フレカを登録中… 0/${work.length}件。このページを閉じないでください`);
 let complete=0;
 const created=[],errors=[];
 try{
  let ahead=initial;
  for(let i=0;i<work.length;i++){
   const item=work[i];
   let uploadedId='';
   siteBShowSaving(`フレカを登録中… ${i+1}/${work.length}件。このページを閉じないでください`);
   try{
    const current=ahead||prepareCardFile(readDataURL,item.file);
    ahead=i+1<work.length?prepareCardFile(readDataURL,work[i+1].file):null;
    const ready=await current;
    if(!ready.ok)throw ready.error;
    const encodedCode=siteBEncodeCode(item.code,item.darkened,item.mikuko,item.noAutoZoom);
    const saved=await post('upload',{filename:item.file.name,mimeType:item.file.type||'image/png',data:ready.data,chara:item.chara,code:encodedCode});
    uploadedId=saved.card?.id||'';
    if(!uploadedId)throw Error('アップロードしたカードIDが取得できませんでした');
    // New GAS saves the names with the image. Older deployments still need update.
    if(saved.card.chara!==item.chara||saved.card.code!==encodedCode)
     await post('update',{id:uploadedId,chara:item.chara,code:encodedCode});
    created.push({...saved.card,id:uploadedId,chara:item.chara,code:item.code,darkened:item.darkened,mikuko:item.mikuko,noAutoZoom:item.noAutoZoom});
    complete++;
   }catch(err){
    if(uploadedId){
     try{await post('delete',{id:uploadedId});}
     catch(_){errors.push(`${item.path}：保存途中のカードが残っている可能性があります`);}
    }
    errors.push(`${item.path}：${err.message}`);
   }
  }
 }finally{
  siteBUploadInProgress=false;
  // The GAS already returned the saved cards; avoid an extra adminList request.
  if(created.length){const newest=created.reverse();cards.unshift(...newest);if(inlineRoot)inlineCreated.unshift(...newest);}
  siteBHideSaving();
 }
 toast(`${complete}/${work.length}件を登録しました`);
 if(errors.length){
   alert(`登録できなかった画像があります。\n${errors.slice(0,5).join('\n')}${errors.length>5?`\nほか${errors.length-5}件`:''}`);
   if(errors.some(x=>x.includes('PIN_REQUIRED'))){try{sessionStorage.removeItem('freca_site_b_public_pin_token');}catch(_){}if(inlineRoot){finishInline(true);return;}location.replace('index.html?register=1');return;}
   openUploader();
  }else {if(inlineRoot){inlineNotice=`${complete}/${work.length}件を登録しました`;}else try{sessionStorage.setItem('freca_site_b_registration_notice',`${complete}/${work.length}件を登録しました`);}catch(_){}returnToList();}
}
}
function closeEditor(){if(siteBUploadInProgress)return;const host=$('#editor-host');if(host){host._siteBNameSuggestController?.abort();host.innerHTML='';}}
function readDataURL(file){
  return new Promise((res,rej)=>{
    const r=new FileReader();
    r.onload=()=>res(r.result);
    r.onerror=rej;
    r.readAsDataURL(file);
  });
}

// Open the same registration screen inside the already PIN-authenticated gallery.
function finishInline(pinExpired=false){
 if(!inlineRoot||siteBUploadInProgress||siteBSaveInProgress)return;
 closeEditor();
 const callback=inlineClose,created=inlineCreated.slice(),notice=inlineNotice;
 inlineRoot.remove();inlineRoot=null;inlineClose=null;inlineCreated=[];inlineNotice='';cards=[];authToken='';
 callback?.({created,notice,pinExpired});
}
window.SiteBRegistration={open({cards:source,token,onClose}){
 if(inlineRoot||siteBUploadInProgress||siteBSaveInProgress||!token||!navigator.onLine||!Array.isArray(source)||typeof onClose!=='function')return false;
 inlineRoot=document.createElement('div');inlineRoot.id='site-b-inline-registration';
 inlineClose=onClose;inlineCreated=[];inlineNotice='';cards=source.map(siteBDecodeCard);authToken=token;
 document.body.appendChild(inlineRoot);
 try{render();return true;}catch(error){closeEditor();inlineRoot.remove();inlineRoot=null;inlineClose=null;inlineCreated=[];cards=[];authToken='';throw error;}
}};
if(document.body.dataset.page==='edit')init();
})();
