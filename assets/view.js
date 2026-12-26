(async()=>{'use strict';const S=window.SiteD,{ $, $$, esc,norm,api,cardImage}=S;
function siteBListThumb(url){
 const src=String(url||'');
 if(!/^https:\/\/drive\.google\.com\/thumbnail\?/i.test(src))return src;
 if(/[?&]sz=/i.test(src))return src.replace(/([?&]sz=)[^&]*/i,'$1w480');
 return src+'&sz=w480';
}

// Read the existing, invisible GAS code suffixes as filterable card metadata.
// Never display the suffixes in the public card names or search.
const DARK_CODE_MARK='\u2063\u2063\u2063';
const MIKUKO_CODE_MARK='\u2064\u2064\u2064';
const publicCard=card=>{
 let code=String(card.code??''),darkened=false,mikuko=false;
 for(;;){
  if(code.endsWith(DARK_CODE_MARK)){
   code=code.slice(0,-DARK_CODE_MARK.length);darkened=true;
  }else if(code.endsWith(MIKUKO_CODE_MARK)){
   code=code.slice(0,-MIKUKO_CODE_MARK.length);mikuko=true;
  }else break;
 }
 return {...card,code,
  darkened:darkened||card.darkened===true||String(card.darkened).toLowerCase()==='true',
  mikuko:mikuko||card.mikuko===true||String(card.mikuko).toLowerCase()==='true'};
};
let cards=[],query='',darkOnly=false,mikukoOnly=false,unnamedOnly=false,lastCardsUpdated='';const wideGrid=window.matchMedia('(min-width: 1400px)');
const vault=window.FrecaPrivateOffline;
document.body.classList.add('apple-design');
let reconnectPin='',authToken='',authorized=false,offlineMode=false,lastRefresh=0,refreshing=false;
const pinEnabled=window.SITE_D_CONFIG?.pinAuthEnabled===true;
let bulkMode=false;const selectedCards=new Set();
 const pinSessionKey='freca_site_b_public_pin_token';
if(pinEnabled)document.body.classList.add('site-b-pin-locked');

function dateUpdate(){
 const timestamps=[Date.parse(lastCardsUpdated||''),...cards.map(x=>Date.parse(x.updated_at||x.created_at||''))].filter(Number.isFinite);
 if(!timestamps.length)return '更新:未記録';
 const d=new Date(Math.max(...timestamps));
 return `更新:${d.getFullYear()}${String(d.getMonth()+1).padStart(2,'0')}${String(d.getDate()).padStart(2,'0')}`;
}
// Self-hosted, pinned GSAP core. The gallery never waits for the optional engine.
const reducedMotion=window.matchMedia('(prefers-reduced-motion: reduce)');
let motionLoadState='idle',motionIdleScheduled=false;
const motionEnabled=()=>document.body.dataset.page==='view'&&document.body.dataset.design==='trial'&&!reducedMotion.matches;
function loadMotionLibrary(){
 if(!motionEnabled()||!navigator.onLine||navigator.connection?.saveData||motionLoadState!=='idle')return;
 if(window.gsap?.version==='3.13.0'){motionLoadState='ready';document.body.dataset.motionEngine='gsap';return;}
 motionLoadState='loading';
 const script=document.createElement('script');script.async=true;
 script.src=new URL('assets/vendor/gsap-3.13.0.min.js',document.baseURI).href;
 script.onload=()=>{
  motionLoadState=window.gsap?.version==='3.13.0'?'ready':'failed';
  document.body.dataset.motionEngine=motionLoadState==='ready'?'gsap':'native';
 };
 script.onerror=()=>{motionLoadState='failed';document.body.dataset.motionEngine='native';script.remove();};
 document.head.appendChild(script);
}
function scheduleMotionLibrary(){
 if(motionIdleScheduled||!motionEnabled()||!navigator.onLine||navigator.connection?.saveData)return;
 motionIdleScheduled=true;
 if(typeof window.requestIdleCallback==='function')window.requestIdleCallback(loadMotionLibrary,{timeout:1600});
 else setTimeout(loadMotionLibrary,900);
}
window.addEventListener('online',()=>{if(motionLoadState==='failed'){motionLoadState='idle';motionIdleScheduled=false;}scheduleMotionLibrary();});
document.body.dataset.motionEngine='native';

// Only transform/opacity are animated. No animation is allowed to block rendering,
// pointer input, or the close action. Native animation is the offline/early fallback.
function runMotion(el,from,to,{duration=240,ease='power3.out',cssEase='cubic-bezier(.22,1,.36,1)',delay=0,complete}={}){
 if(!el||!motionEnabled()){complete?.();return null;}
 loadMotionLibrary();
 const keys=Object.keys(from);
 const before=keys.map(key=>[key,el.style.getPropertyValue(key),el.style.getPropertyPriority(key)]);
 let engine=null,animation=null,finished=false;
 const reset=()=>{
  if(engine==='gsap')try{window.gsap.set(el,{clearProps:keys.join(',')});}catch(_){}
  for(const [key,value,priority] of before){if(value)el.style.setProperty(key,value,priority);else el.style.removeProperty(key);}
  el.classList.remove('freca-motion-running');
 };
 const finish=()=>{
  if(finished)return;
  finished=true;
  try{complete?.();}finally{
   if(engine==='native')animation?.cancel();
   reset();
  }
 };
 el.classList.add('freca-motion-running');
 if(motionLoadState==='ready'&&window.gsap){
  try{
   engine='gsap';
   animation=window.gsap.fromTo(el,from,{...to,duration:duration/1000,delay:delay/1000,ease,overwrite:false,onComplete:finish});
  }catch(error){reset();engine=null;animation=null;el.classList.add('freca-motion-running');}
 }
 if(!animation&&typeof el.animate==='function'){
  try{
   engine='native';animation=el.animate([from,to],{duration,delay,easing:cssEase,fill:'both'});
   animation.finished.then(finish,()=>{});
  }catch(_){engine=null;animation=null;}
 }
 if(!animation){finish();return null;}
 return {cancel(){
  if(finished)return;
  finished=true;
  try{if(engine==='gsap')animation.kill();else animation.cancel();}finally{reset();}
 }};
}
$('#app').innerHTML=`<header class="app-header"><div class="title-bar"><div class="header-inner"><div class="app-title">${esc(window.SITE_D_CONFIG.appName)}</div><div class="view-header-actions"><span class="header-date" id="update"></span><button class="hamburger" id="menu-toggle" type="button" aria-label="メニューを開く" aria-expanded="false"><svg class="hamburger-lines" viewBox="0 0 24 24" aria-hidden="true" focusable="false"><rect x="2" y="5" width="20" height="2"/><rect x="2" y="11" width="20" height="2"/><rect x="2" y="17" width="20" height="2"/></svg></button></div></div></div></header><div class="menu-scrim" id="menu-scrim"></div><nav class="hamburger-panel" id="hamburger-panel" aria-label="メニュー"><a href="edit.html" id="register-link">フレカを追加</a><a href="./?refresh=1" data-freca-refresh>再読み込み</a><a href="#" id="offline-save">オフライン保存</a><a href="#" id="offline-unlock" hidden style="display:none">保存済みデータを開く</a><a href="#" id="offline-clear" hidden style="display:none">保存データを削除</a><div id="offline-status" role="status" style="padding:8px 16px;font-size:12px;color:#736e7a"></div><div class="freca-build" style="margin-top:auto;padding:12px 16px 0;color:#99939f;font-size:10px;line-height:1.4;font-weight:400;text-align:left">Build ${document.querySelector('meta[name="freca-release"]')?.content||'不明'}</div></nav><button class="drawer-close" id="drawer-close" type="button" aria-label="メニューを閉じる" aria-hidden="true">×</button><div class="container search-dock"><div class="site-b-public-search-row"><label class="search"><svg viewBox="0 0 24 24"><circle cx="11" cy="11" r="7"/><path d="m16.5 16.5 5 5"/></svg><input id="query" type="search" placeholder="" aria-label="キャラ名・コーデ名で検索" autocomplete="off" spellcheck="false"></label><div class="site-b-filter-control"><button type="button" class="site-b-filter-toggle" id="public-filter-toggle" aria-label="絞り込み・一括削除" aria-expanded="false" aria-controls="public-filter-panel"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 5v14M5 12h14"/></svg></button><div class="site-b-filter-panel" id="public-filter-panel" role="group" aria-label="絞り込み・一括削除" hidden><label class="site-b-public-filter-check"><span>ダーク化</span><input type="checkbox" role="switch" id="public-dark-only"></label><label class="site-b-public-filter-check"><span>ミクコ</span><input type="checkbox" role="switch" id="public-mikuko-only"></label><label class="site-b-public-filter-check"><span>コーデ名未設定</span><input type="checkbox" role="switch" id="public-unnamed-only"></label><button type="button" class="site-b-bulk-menu" id="public-bulk-start">一括削除</button></div></div></div><div class="site-b-bulk-bar" id="public-bulk-bar" hidden><span id="public-bulk-count" role="status" aria-live="polite">0件選択</span><button type="button" class="btn" id="public-bulk-cancel">キャンセル</button><button type="button" class="btn danger" id="public-bulk-confirm" disabled>削除</button></div></div><main class="container"><div class="card-grid animated-grid" id="grid"></div><div class="infinite-loader" id="infinite-loader" role="status" aria-live="polite" hidden><span class="infinite-loader-dot" aria-hidden="true"></span>続きを表示中…</div></main><div class="overlay hidden" id="overlay"><img id="full-image" alt="フレカ拡大"><button class="overlay-close" id="close" aria-label="閉じる">×</button></div><div id="editor-host"></div>`;
const menuBtn=$('#menu-toggle'),menuPanel=$('#hamburger-panel'),menuScrim=$('#menu-scrim');
const drawerClose=$('#drawer-close');
function positionClose(){const r=menuBtn.getBoundingClientRect();Object.assign(drawerClose.style,{left:r.left+'px',top:r.top+'px',width:r.width+'px',height:r.height+'px'});}
function toggleMenu(open){
 if(open){closeFilters();positionClose();}
 menuBtn.setAttribute('aria-expanded',String(open));
 menuPanel.classList.toggle('is-open',open);menuScrim.classList.toggle('is-open',open);
 drawerClose.classList.toggle('is-open',open);drawerClose.setAttribute('aria-hidden',String(!open));
 if(open)drawerClose.focus({preventScroll:true});else menuBtn.focus({preventScroll:true});
}
window.addEventListener('resize',()=>{if(menuPanel.classList.contains('is-open'))positionClose();});
menuBtn.onclick=()=>toggleMenu(!menuPanel.classList.contains('is-open'));
menuScrim.onclick=()=>toggleMenu(false);
$('#drawer-close').onclick=()=>toggleMenu(false);
document.addEventListener('keydown',e=>{if(e.key==='Escape'&&menuPanel.classList.contains('is-open'))toggleMenu(false);});
// Keep the data load single-shot, but progressively append visible DOM cards.
// At six columns each append is four full rows (24 cards); otherwise 20.
const grid=$('#grid'),loadTrigger=$('#infinite-loader');
let filteredCards=[],renderedCount=0,gridMotion=null;
const batchSize=()=>wideGrid.matches?24:12;
function cardMarkup(x,i,offset){
 const saved=vault?.isSaved(x),src=offlineMode||saved?"":siteBListThumb(x.image_url);
 const id=String(x.id),checked=selectedCards.has(id);
 const action=bulkMode?`<button type="button" class="site-b-card-pencil site-b-card-select${checked?' is-selected':''}" data-card-select="${esc(id)}" role="checkbox" aria-checked="${checked}" aria-label="${esc(x.chara+' '+x.code)}を削除対象として選択"><svg viewBox="0 0 16 16" aria-hidden="true"><path d="m3.5 8 3 3 6-6"/></svg></button>`:`<button type="button" class="site-b-card-pencil" data-card-actions="${esc(x.id)}" aria-label="${esc(x.chara+' '+x.code)}の編集・削除"><svg viewBox="0 0 16 16" aria-hidden="true"><path d="m3 10.5-.7 3.2 3.2-.7 7.3-7.3-2.5-2.5zM9.6 3.9l2.5 2.5"/></svg></button>`;
 return `<article class="freca-card${bulkMode&&checked?' is-bulk-selected':''}" data-id="${esc(x.id)}" style="--stagger:${Math.min(i,9)*32}ms"><div class="card-picture" data-id="${esc(x.id)}">${(offset+i)<2&&src?`<img src="${esc(src)}" alt="${esc(x.code)}" loading="eager" fetchpriority="high" decoding="async">`:cardImage(src,x.code)}${action}<span class="offline-saved-check"${saved?'':' hidden'} aria-label="オフライン保存済み"><svg viewBox="0 0 16 16" aria-hidden="true"><path d="m3.5 8 3 3 6-6"/></svg></span></div><div class="card-detail"><div class="card-chara"><span class="site-b-character-name">${esc(x.chara)}</span>${x.darkened===true?'<span class="site-b-dark-label">(ダーク化)</span>':''}</div><div class="card-code">${esc(x.code)}</div></div></article>`;
}
function maybeLoadNext(){
 if(renderedCount>=filteredCards.length)return;
 if(loadTrigger.getBoundingClientRect().top<innerHeight+650)appendNextBatch();
}
function appendNextBatch(){
 if(renderedCount>=filteredCards.length)return;
 const start=renderedCount,size=batchSize();
 const remainder=start%size;
 const count=remainder?size-remainder:size;
 const next=filteredCards.slice(start,start+count);
 if(!next.length)return;
 grid.insertAdjacentHTML('beforeend',next.map((x,i)=>cardMarkup(x,i,start)).join(''));
 renderedCount+=next.length;
 if(vault?.stats().enabled)void refreshPictures();
 loadTrigger.hidden=renderedCount>=filteredCards.length;
 if(!loadTrigger.hidden)requestAnimationFrame(maybeLoadNext);
}
function render(animateChange=false){
 gridMotion?.cancel();gridMotion=null;
 const normalizedQuery=norm(query);
 filteredCards=cards.filter(x=>(!darkOnly||x.darkened===true)&&(!mikukoOnly||x.mikuko===true)&&(!unnamedOnly||!String(x.code??'').trim()||String(x.code??'').trim()==='コーデ名未設定')&&(!query||norm(x.code+' '+x.chara).includes(normalizedQuery)));
 if(bulkMode){const visible=new Set(filteredCards.map(c=>String(c.id)));for(const id of selectedCards)if(!visible.has(id))selectedCards.delete(id);updateBulkBar();}
 renderedCount=0;
 grid.innerHTML=filteredCards.length?'':'<div class="placeholder-panel">カードがありません</div>';
 loadTrigger.hidden=!filteredCards.length;
 if(filteredCards.length)appendNextBatch();
 if(animateChange&&filteredCards.length)gridMotion=runMotion(grid,{opacity:.82},{opacity:1},{duration:150,ease:'power2.out'});
 if(filteredCards.length)scheduleMotionLibrary();
}
// The sentinel automatically requests the next batch near the viewport.
if('IntersectionObserver' in window){
 const observer=new IntersectionObserver(entries=>{
  if(entries.some(entry=>entry.isIntersecting))appendNextBatch();
 },{rootMargin:'650px 0px'});
 observer.observe(loadTrigger);
}else{
 window.addEventListener('scroll',maybeLoadNext,{passive:true});
 window.addEventListener('resize',maybeLoadNext,{passive:true});
}
wideGrid.addEventListener('change',()=>{
 if(renderedCount<filteredCards.length&&renderedCount%batchSize())appendNextBatch();
});
grid.addEventListener('click',async event=>{
 if(bulkMode){
  if(mutationBusy)return;
  const article=event.target.closest('.freca-card');
  if(!article||!grid.contains(article))return;
  const id=article.dataset.id,button=article.querySelector('[data-card-select]');
  if(!button)return;
  const checked=!selectedCards.has(id);
  if(checked)selectedCards.add(id);else selectedCards.delete(id);
  article.classList.toggle('is-bulk-selected',checked);
  button.classList.toggle('is-selected',checked);
  button.setAttribute('aria-checked',String(checked));
  updateBulkBar();return;
 }
 const pencil=event.target.closest('[data-card-actions]');
 if(pencil&&grid.contains(pencil)){event.stopPropagation();openCardActions(pencil.dataset.cardActions,pencil);return;}
 const picture=event.target.closest('.card-picture');
 if(!picture||!grid.contains(picture))return;
 const card=cards.find(x=>String(x.id)===picture.dataset.id);
 if(!card?.image_url)return;
 const local=await vault?.source(card);
 if(offlineMode&&!local){S.toast('この画像は未保存です');return;}
 $('#full-image').src=local||card.image_url;
 openZoom(picture);
});
let searchTimer;
$('#query').addEventListener('input',e=>{
 query=e.target.value;
 clearTimeout(searchTimer);
 if(!e.isComposing)searchTimer=setTimeout(()=>render(true),100);
});
$('#query').addEventListener('compositionend',e=>{
 query=e.target.value;clearTimeout(searchTimer);searchTimer=setTimeout(()=>render(true),100);
});
const filterToggle=$('#public-filter-toggle'),filterPanel=$('#public-filter-panel');
 const bulkBar=$('#public-bulk-bar'),bulkConfirm=$('#public-bulk-confirm');
 function closeFilters(restore=false){
  filterPanel.hidden=true;filterToggle.setAttribute('aria-expanded','false');
  if(restore)filterToggle.focus({preventScroll:true});
 }
 filterToggle.onclick=()=>{
  if(!filterPanel.hidden){closeFilters();return;}
  filterPanel.hidden=false;filterToggle.setAttribute('aria-expanded','true');
 };
 document.addEventListener('click',e=>{if(!e.target.closest('.site-b-filter-control'))closeFilters();});
 document.addEventListener('keydown',e=>{if(e.key==='Escape'&&!filterPanel.hidden)closeFilters(true);});
 function updatePublicFilters(){
  darkOnly=$('#public-dark-only').checked;mikukoOnly=$('#public-mikuko-only').checked;unnamedOnly=$('#public-unnamed-only').checked;
  filterToggle.classList.toggle('has-filters',darkOnly||mikukoOnly||unnamedOnly);render(true);
 }
 for(const id of ['public-dark-only','public-mikuko-only','public-unnamed-only'])$('#'+id).addEventListener('change',updatePublicFilters);
 function updateBulkBar(){
  bulkBar.hidden=!bulkMode;
  $('#public-bulk-count').textContent=selectedCards.size+'件選択';
  bulkConfirm.disabled=!selectedCards.size||mutationBusy;
 }
 function endBulk(){
  if(mutationBusy)return;
  bulkMode=false;selectedCards.clear();updateBulkBar();render();
 }
 $('#public-bulk-start').onclick=()=>{
  closeFilters();
  if(!onlineManagement()){S.toast('一括削除にはオンラインでのPIN認証が必要です');return;}
  if(mutationBusy||bulkMode)return;
  bulkMode=true;selectedCards.clear();updateBulkBar();render();
 };
 $('#public-bulk-cancel').onclick=endBulk;
 bulkConfirm.onclick=openBulkDelete;
const zoomOverlay=$('#overlay'),zoomImage=$('#full-image');
let zoomMotion=null,zoomSequence=0,zoomSource=null;
// Match the clicked card's visible centre and scale, without resizing the actual image
// or the fixed close button. If the card has left the viewport, use a short centre fade.
function zoomOrigin(){
 if(!zoomSource?.isConnected)return 'translate(0px,0px) scale(.9)';
 const source=zoomSource.getBoundingClientRect(),target=zoomImage.getBoundingClientRect();
 if(!source.width||!source.height||!target.width||!target.height||source.bottom<0||source.top>innerHeight||source.right<0||source.left>innerWidth)return 'translate(0px,0px) scale(.9)';
 const w=zoomImage.naturalWidth||zoomSource.naturalWidth||target.width;
 const h=zoomImage.naturalHeight||zoomSource.naturalHeight||target.height;
 const fit=Math.min(target.width/w,target.height/h);
 const scale=Math.max(.12,Math.min(.94,source.width/(w*fit),source.height/(h*fit)));
 const dx=(source.left+source.width/2)-(target.left+target.width/2),dy=(source.top+source.height/2)-(target.top+target.height/2);
 return 'translate('+dx.toFixed(2)+'px,'+dy.toFixed(2)+'px) scale('+scale.toFixed(4)+')';
}
function openZoom(picture){
 ++zoomSequence;zoomMotion?.cancel();zoomMotion=null;
 zoomSource=picture?.querySelector('img')||picture||null;
 zoomOverlay.classList.remove('apple-zoom-closing','hidden');
 if(!motionEnabled())return;
 const from=zoomOrigin();
 zoomMotion=runMotion(zoomImage,{transform:from,opacity:.5},{transform:'translate(0px,0px) scale(1)',opacity:1},{duration:330,ease:'back.out(0.50)',cssEase:'cubic-bezier(.18,.84,.26,1.06)'});
}
function closeZoom(){
 if(zoomOverlay.classList.contains('hidden')||zoomOverlay.classList.contains('apple-zoom-closing'))return;
 const seq=++zoomSequence;
 const style=getComputedStyle(zoomImage),from=style.transform==='none'?'translate(0px,0px) scale(1)':style.transform,alpha=Number(style.opacity)||1;
 zoomMotion?.cancel();zoomMotion=null;
 const finish=()=>{if(seq!==zoomSequence)return;zoomOverlay.classList.add('hidden');zoomOverlay.classList.remove('apple-zoom-closing');zoomSource=null;};
 if(!motionEnabled()){finish();return;}
 const to=zoomOrigin();
 zoomOverlay.classList.add('apple-zoom-closing');
 zoomMotion=runMotion(zoomImage,{transform:from,opacity:alpha},{transform:to,opacity:0},{duration:240,ease:'power2.inOut',cssEase:'cubic-bezier(.35,0,.35,1)',complete:finish});
}
$('#close').onclick=closeZoom;zoomOverlay.onclick=e=>{if(e.target.id==='overlay')closeZoom();};document.addEventListener('keydown',e=>{if(e.key==='Escape')closeZoom();});


let mutationBusy=false,cardActionTrigger=null,registrationActive=false;
const editorHost=$('#editor-host');
const onlineManagement=()=>authorized&&!offlineMode&&navigator.onLine&&!!authToken;
$('#register-link').onclick=e=>{
 if(!onlineManagement()){e.preventDefault();S.toast('オンラインでPIN認証してから追加してください');return;}
 if(refreshing||mutationBusy||registrationActive){e.preventDefault();S.toast('更新処理中です。完了後に追加してください');return;}
 if(!window.SiteBRegistration)return; // Old/offline asset fallback: use the standalone page.
 e.preventDefault();toggleMenu(false);closeFilters();
 const app=$('#app'),scroll=window.scrollY,oldDisplay=app.style.display;
 const wasInstalled=document.documentElement.classList.contains('is-installed-webapp');
 const hadApple=document.body.classList.contains('apple-design');
 const restore=()=>{
  registrationActive=false;document.body.dataset.page='view';
  document.body.classList.toggle('apple-design',hadApple);
  document.documentElement.classList.toggle('is-installed-webapp',wasInstalled);
  app.style.display=oldDisplay;window.scrollTo({top:scroll,behavior:'instant'});
 };
 registrationActive=true;document.body.dataset.page='edit';document.body.classList.remove('apple-design');
 if(navigator.standalone===true||matchMedia('(display-mode: standalone)').matches||matchMedia('(display-mode: fullscreen)').matches)document.documentElement.classList.add('is-installed-webapp');
 app.style.display='none';window.scrollTo({top:0,behavior:'instant'});
 try{
  const opened=window.SiteBRegistration.open({cards,token:authToken,onClose:({created,notice,pinExpired})=>{
   restore();
   if(pinExpired){location.replace('index.html?register=1');return;}
   if(created.length){
    const newest=created.map(c=>publicCard({...c,visible:true,updated_at:c.updated_at||c.created_at||new Date().toISOString()})),ids=new Set(newest.map(c=>String(c.id)));
    cards=[...newest,...cards.filter(c=>!ids.has(String(c.id)))];lastCardsUpdated=new Date().toISOString();
    $('#update').textContent=dateUpdate();render();queueOfflineMetadata();
    S.toast(notice||created.length+'件を登録しました');
   }
  }});
  if(!opened){restore();location.href='edit.html';}
 }catch(error){console.warn(error);restore();location.href='edit.html';}
};
function closeCardAction(restore=true){
 if(mutationBusy)return;
 editorHost._siteBNameSuggestController?.abort();
 editorHost.innerHTML='';
 if(restore&&cardActionTrigger?.isConnected)cardActionTrigger.focus({preventScroll:true});
 cardActionTrigger=null;
}
function cardDialog(contents,label){
 editorHost._siteBNameSuggestController?.abort();
 editorHost.innerHTML=`<div class="dialog-shade site-b-public-action-shade"><section class="dialog site-b-public-action-dialog" role="dialog" aria-modal="true" aria-label="${esc(label)}">${contents}</section></div>`;
 const shade=editorHost.firstElementChild;
 shade.onclick=e=>{if(e.target===shade)closeCardAction();};
 editorHost.querySelectorAll('[data-cancel-card-action]').forEach(b=>b.onclick=()=>closeCardAction());
 editorHost.querySelector('button')?.focus({preventScroll:true});
}
document.addEventListener('keydown',e=>{if(e.key==='Escape'&&editorHost.firstElementChild)closeCardAction();});
window.addEventListener('beforeunload',e=>{if(mutationBusy){e.preventDefault();e.returnValue='';}});
function openCardActions(id,trigger){
 if(mutationBusy)return;
 if(!onlineManagement()){S.toast('編集・削除にはオンラインでのPIN認証が必要です');return;}
 const card=cards.find(x=>String(x.id)===String(id));if(!card)return;
 cardActionTrigger=trigger;
 openCardEdit(card);
}
function openCardEdit(card,draft=card){
 cardDialog(`<div class="row between"><h2>フレカを編集</h2><button type="button" class="dialog-x" data-cancel-card-action aria-label="閉じる">×</button></div><form id="site-b-action-form"><label class="field">キャラ名<input type="text" class="chara" id="site-b-action-chara" maxlength="120" value="${esc(draft.chara)}"></label><label class="field">コーデ名<input type="text" class="code" id="site-b-action-code" maxlength="120" value="${esc(draft.code)}"></label><div class="site-b-action-tags"><label class="site-b-public-filter-check"><input type="checkbox" role="switch" id="site-b-action-dark" ${draft.darkened?'checked':''}>ダーク化</label><label class="site-b-public-filter-check"><input type="checkbox" role="switch" id="site-b-action-mikuko" ${draft.mikuko?'checked':''}>ミクコ</label></div><p class="site-b-action-error" role="alert" hidden></p><div class="dialog-actions site-b-edit-actions"><button type="button" class="btn danger site-b-edit-delete" id="site-b-edit-delete">削除</button><button type="button" class="btn" data-cancel-card-action>キャンセル</button><button type="submit" class="btn primary" id="site-b-action-submit">保存</button></div></form>`,'フレカを編集');
 setupSiteBInputHistory();
 const readDraft=()=>({chara:$('#site-b-action-chara').value,code:$('#site-b-action-code').value,darkened:$('#site-b-action-dark').checked,mikuko:$('#site-b-action-mikuko').checked});
 $('#site-b-edit-delete').onclick=()=>openCardDelete(card,readDraft());
 $('#site-b-action-form').onsubmit=e=>{
  e.preventDefault();
  const fields=readDraft(),chara=fields.chara.trim(),code=fields.code.trim(),darkened=fields.darkened,mikuko=fields.mikuko;
  if(card.chara===chara&&card.code===code&&!!card.darkened===darkened&&!!card.mikuko===mikuko){closeCardAction();return;}
  void mutateCard('pinUpdate',card,{chara,code,darkened,mikuko});
 };
}
function openCardDelete(card,draft=card){
 cardDialog(`<div class="row between"><h2>フレカを削除</h2><button type="button" class="dialog-x" data-cancel-card-action aria-label="閉じる">×</button></div><p class="site-b-action-card-name">${esc(card.chara)}　${esc(card.code)}</p><p>このフレカを削除しますか？</p><p class="site-b-action-error" role="alert" hidden></p><div class="dialog-actions"><button type="button" class="btn" id="site-b-delete-cancel">キャンセル</button><button type="button" class="btn danger" id="site-b-action-submit">削除</button></div>`,'フレカを削除');
 $('#site-b-delete-cancel').onclick=()=>openCardEdit(card,draft);
 $('#site-b-action-submit').onclick=()=>void mutateCard('pinDelete',card);
}
async function mutateCard(action,card,changes){
 if(mutationBusy)return;
 const err=editorHost.querySelector('.site-b-action-error');
 const error=msg=>{err.hidden=false;err.textContent=msg;};
 if(!onlineManagement()){error('オンラインでPIN認証してください');return;}
 if(refreshing||(vault?.stats().busy&&!metadataSyncing)){error('一覧またはオフラインデータを更新中です。完了後にお試しください。');return;}
 if(!cards.some(c=>String(c.id)===String(card.id))){error('カードが見つかりません。再読み込みしてください。');return;}
 mutationBusy=true;err.hidden=true;
 const controls=[...editorHost.querySelectorAll('button,input')];
 const submit=$('#site-b-action-submit'),label=submit.textContent;
 for(const control of controls)control.disabled=true;
 submit.textContent=action==='pinDelete'?'削除中…':'保存中…';
 try{
  const payload=changes?{id:card.id,chara:changes.chara,code:publicCard({code:changes.code}).code+(changes.darkened?DARK_CODE_MARK:'')+(changes.mikuko?MIKUKO_CODE_MARK:'')}:{id:card.id};
  await api(action,payload,authToken);
  if(action==='pinDelete')cards=cards.filter(c=>String(c.id)!==String(card.id));
  else cards=cards.map(c=>String(c.id)===String(card.id)?{...c,...changes}:c);
  lastCardsUpdated=new Date().toISOString();
  $('#update').textContent=dateUpdate();render();
  queueOfflineMetadata();
  mutationBusy=false;closeCardAction(false);
  S.toast(action==='pinDelete'?'削除しました':'保存しました');
 }catch(e){
  error(String(e.message)==='PIN_REQUIRED'?'PIN認証の有効期限が切れました。再読み込みしてPINを入力してください。':'処理に失敗しました：'+(e.message||'通信エラー'));
 }finally{
  mutationBusy=false;
  for(const control of controls)control.disabled=false;
  if(submit.isConnected)submit.textContent=label;
 }
}
function openBulkDelete(){
 if(mutationBusy||!bulkMode||!selectedCards.size)return;
 if(!onlineManagement()){S.toast('オンラインでPIN認証してください');return;}
 cardActionTrigger=bulkConfirm;
 const confirmedIds=[...selectedCards];
 cardDialog('<div class="row between"><h2>一括削除</h2><button type="button" class="dialog-x" data-cancel-card-action aria-label="閉じる">×</button></div><p id="site-b-bulk-question">選択した'+selectedCards.size+'件のフレカを削除しますか？</p><p class="site-b-action-error" role="alert" hidden></p><div class="dialog-actions"><button type="button" class="btn" data-cancel-card-action>キャンセル</button><button type="button" class="btn danger" id="site-b-action-submit">削除</button></div>','一括削除');
 $('#site-b-action-submit').onclick=()=>void deleteSelectedCards(confirmedIds);
}
async function deleteSelectedCards(confirmedIds){
 if(mutationBusy||!bulkMode||!selectedCards.size)return;
 const err=editorHost.querySelector('.site-b-action-error');
 const error=msg=>{err.hidden=false;err.textContent=msg;};
 if(!onlineManagement()){error('オンラインでPIN認証してください');return;}
 if(refreshing||(vault?.stats().busy&&!metadataSyncing)){error('一覧またはオフラインデータを更新中です。完了後にお試しください。');return;}
 if(confirmedIds.length!==selectedCards.size||confirmedIds.some(id=>!selectedCards.has(id))){error('選択内容が変わりました。キャンセルして選択し直してください。');return;}
 const targets=cards.filter(c=>selectedCards.has(String(c.id)));
 if(!targets.length||targets.length!==selectedCards.size){error('選択したカードが見つかりません。再読み込みしてください。');return;}
 mutationBusy=true;err.hidden=true;updateBulkBar();
 const controls=[...editorHost.querySelectorAll('button,input')],submit=$('#site-b-action-submit');
 for(const control of controls)control.disabled=true;
 let deleted=0,failed=null;
 try{
  for(const card of targets){
   submit.textContent='削除中 '+(deleted+1)+'/'+targets.length;
   await api('pinDelete',{id:card.id},authToken);
   cards=cards.filter(c=>String(c.id)!==String(card.id));selectedCards.delete(String(card.id));deleted++;
  }
 }catch(e){failed=e;}
 try{
  if(deleted){
   lastCardsUpdated=new Date().toISOString();
   $('#update').textContent=dateUpdate();render();
   queueOfflineMetadata();
  }
 }finally{
  mutationBusy=false;updateBulkBar();
  for(const control of controls)control.disabled=false;
  submit.textContent='削除';
 }
 if(!failed){closeCardAction(false);endBulk();S.toast(deleted+'件削除しました');return;}
 confirmedIds.splice(0,confirmedIds.length,...selectedCards);
 $('#site-b-bulk-question').textContent='残り'+selectedCards.size+'件のフレカを削除しますか？';
 error((deleted?deleted+'件を削除しました。':'')+(String(failed.message)==='PIN_REQUIRED'?'PIN認証の有効期限が切れました。再読み込みしてPINを入力してください。':'削除を中断しました：'+(failed.message||'通信エラー')));
}
function siteBInputHistory(kind,extra=[]){
 const field=kind==='code'?'code':'chara',seen=new Set(),values=[];
 for(const item of [...extra,...cards]){
  const value=String(item?.[field]||'').trim();
  const key=norm(value);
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
  const query=norm(input.value.trim());
  if(!query){hide();return;}
  const kind=input.matches('input[data-code],input.code')?'code':'chara';
  const entryKey=input.dataset.code||input.dataset.chara||'';
  const otherEntries=entryKey?extra.filter(item=>String(item.key)!==entryKey):extra;
  matched=siteBInputHistory(kind,otherEntries)
   .filter(v=>norm(v).includes(query))
   .sort((a,b)=>{
    const pa=norm(a).startsWith(query)?0:1;
    const pb=norm(b).startsWith(query)?0:1;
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


function applyCards(d){
 cards=(Array.isArray(d.cards)?d.cards:[]).filter(x=>x&&x.visible!==false&&typeof x.code==='string').map(publicCard);
 lastCardsUpdated=d.lastCardsUpdated||'';$('#update').textContent=dateUpdate();render();
}
async function refreshPictures(){
 const byId=new Map(cards.map(c=>[String(c.id),c]));
 for(const p of grid.querySelectorAll('.card-picture')){
  const c=byId.get(p.dataset.id);if(!c)continue;
  const badge=p.querySelector('.offline-saved-check');if(badge)badge.hidden=!vault?.isSaved(c);
  if(!vault?.isSaved(c)||p.dataset.local==='1')continue;
  p.dataset.local='1';const src=await vault.source(c);if(!p.isConnected)continue;
  if(!src){p.dataset.local='';if(badge)badge.hidden=true;continue;}
  let img=p.querySelector('img');if(!img){p.querySelector('.empty-image')?.remove();img=document.createElement('img');img.alt=c.code;p.prepend(img);}
  img.src=src;
 }
}
async function status(s=vault?.stats(cards)){
 if(!s)return;
 $('#offline-status').textContent=(s.enabled||s.busy?s.count+' / '+s.total+'枚　':'')+(s.info||'')+(!navigator.onLine?'　オフライン':'');
 const exists=await vault.exists();
 $('#offline-unlock').style.display=exists&&!s.enabled?'':'none';$('#offline-unlock').hidden=!exists||s.enabled;
 $('#offline-clear').style.display=exists?'':'none';$('#offline-clear').hidden=!exists;
 $('#offline-save').textContent=s.busy?'保存中…':exists?'オフライン保存を更新':'オフライン保存';
 $('#offline-status').textContent=(s.enabled||s.busy?s.count+' / '+s.total+'枚　':'')+(s.info||'')+(!navigator.onLine?'　オフライン':'');
 void refreshPictures();
}
async function unlockVault(create=false){
 try{await vault.unlock(create);return true;}catch(e){S.toast(e.message||'保存データを開けません');return false;}
}
async function openOffline(pin){
 if(!vault||!await vault.exists())throw Error('オフライン保存がありません');
 if(!await vault.verifyPin(pin))throw Error('PINコードが違います');
 try{await vault.unlock(false);offlineMode=true;authorized=true;document.body.dataset.offlineMode='true';applyCards(vault.state);document.getElementById('site-b-pin-screen')?.remove();document.body.classList.remove('site-b-pin-locked');void status();return true;}catch(e){console.warn(e);throw Error('保存データを開けません');}
}
// Server-confirmed edits return immediately. Serialize the optional device snapshot
// in the background and always take the newest card list before writing.
let metadataPending=false,metadataRunning=false,metadataSyncing=false;
function queueOfflineMetadata(){
 if(!vault?.stats().enabled)return;
 metadataPending=true;
 if(metadataRunning)return;
 metadataRunning=true;
 void (async()=>{
  try{
   while(metadataPending){
    metadataPending=false;
    while(vault.stats().busy)await new Promise(resolve=>setTimeout(resolve,100));
    if(!vault.stats().enabled)continue;
    metadataSyncing=true;
    try{await vault.sync({cards,lastCardsUpdated},false,status);await status();}
    finally{metadataSyncing=false;}
   }
  }catch(e){console.warn('Offline storage:',e);}
  finally{metadataRunning=false;if(metadataPending)queueOfflineMetadata();}
 })();
}
async function loadPublicCards(token='',preloaded=null,syncOffline=true){
 const d=preloaded||await api('public',{},token);authToken=token;authorized=true;offlineMode=false;delete document.body.dataset.offlineMode;lastRefresh=Date.now();
 applyCards(d);
 // Manual offline saving already synchronizes the snapshot; avoid starting a competing write.
 if(!syncOffline)return;
 // Authentication succeeds independently of optional local storage.
 void (async()=>{try{
  if(vault&&await vault.exists()){
   await vault.unlock(false);
   if(vault.stats().enabled)queueOfflineMetadata();
  }
  await status();
 }catch(e){console.warn('Offline storage:',e);}})();
}
async function refreshOnline(syncOffline=true){
 if(!authorized||refreshing||mutationBusy||registrationActive||!navigator.onLine)return false;
 refreshing=true;
 try{
  let token=authToken;
  if(!token)try{token=sessionStorage.getItem(pinSessionKey)||'';}catch(_){}
  let preloaded=null;
  if(offlineMode&&reconnectPin){const result=await api('pinLogin',{pin:reconnectPin,includeCards:true});if(!result.token)return false;token=result.token;preloaded=result.publicData;try{sessionStorage.setItem(pinSessionKey,token);}catch(_){};}
  if(offlineMode&&pinEnabled&&!token)return false;
  await loadPublicCards(token,preloaded,syncOffline);reconnectPin='';return true;
 }catch(e){console.warn(e);return false;}
 finally{refreshing=false;}

}
$('#offline-save').onclick=async e=>{e.preventDefault();if(!authorized||!navigator.onLine||vault?.stats().busy)return;if(!await refreshOnline(false))return S.toast(offlineMode?'オンライン更新には再読み込みしてPIN認証してください':'一覧の更新に失敗しました');if(!await unlockVault(true))return;await vault.sync({cards,lastCardsUpdated},true,status);void status();};
$('#offline-unlock').onclick=async e=>{e.preventDefault();if(!authorized||!await unlockVault())return;if(!offlineMode)await vault.sync({cards,lastCardsUpdated},false,status);void status();};
$('#offline-clear').onclick=async e=>{e.preventDefault();if(!authorized||vault?.stats().busy||!confirm('端末のオフライン保存データを削除しますか？'))return;await vault.clear();if(offlineMode){location.reload();return;}render();void status();};
let reconnectTimer;
function reconnect(){
 clearTimeout(reconnectTimer);
 if(!navigator.onLine)return;
 reconnectTimer=setTimeout(async()=>{if(await refreshOnline())return;if(offlineMode&&navigator.onLine)reconnectTimer=setTimeout(()=>void refreshOnline(),5000);},1200);
}
window.addEventListener('online',reconnect);
window.addEventListener('offline',()=>clearTimeout(reconnectTimer));
document.addEventListener('visibilitychange',()=>{if(document.visibilityState==='visible'&&Date.now()-lastRefresh>60000)void refreshOnline();});
void vault?.register().catch(()=>{});
function showPublicFailure(error){
 console.error(error);
 loadTrigger.hidden=true;
 const needsSetup=/パスワード|認証|未設定/.test(String(error.message));
 $('#grid').innerHTML='<div class="placeholder-panel">'+
  (needsSetup?'公開用GASの閲覧パスワード設定の変更が必要です。':'フレカの読み込みに失敗しました。')+
  ' <a href="legacy-index.html">旧閲覧画面を開く</a></div>';
}
async function startPinScreen(){
 // An app-level gate only; the GAS must also disable its old unauthenticated GET list.
 const screen=document.createElement('section');
 screen.id='site-b-pin-screen';
 screen.className='site-b-pin-screen';
 screen.setAttribute('role','group');
 screen.setAttribute('aria-label','サイトBのPIN認証');
 const keys=[1,2,3,4,5,6,7,8,9,0];
 screen.innerHTML=
  '<div class="site-b-pin-panel">'+
   '<div class="site-b-pin-lock-icon" aria-hidden="true"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"><rect x="4.5" y="10.5" width="15" height="11" rx="2"/><path d="M8.5 10.5v-4a3.5 3.5 0 0 1 7 0v4"/></svg></div>'+
   '<p class="site-b-pin-caption">PINコードを入力</p>'+
   '<div class="site-b-pin-dots" role="img" aria-label="4桁中0桁入力済み">'+
    [0,1,2,3].map(()=>'<span class="site-b-pin-dot"></span>').join('')+
   '</div>'+
   '<p class="site-b-pin-message" role="status" aria-live="polite"></p>'+
   '<div class="site-b-pin-keypad" aria-label="PIN入力キー">'+
    keys.map(n=>'<button type="button" class="site-b-pin-key'+(n===0?' site-b-pin-zero':'')+'" data-pin-digit="'+n+'" aria-label="'+n+'">'+n+'</button>').join('')+
    '<button type="button" class="site-b-pin-backspace" id="site-b-pin-backspace" aria-label="1文字削除"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M9 5H20a1 1 0 0 1 1 1v12a1 1 0 0 1-1 1H9l-7-7z"/><path d="m12 9.5 5 5m0-5-5 5"/></svg></button>'+
   '</div>'+
  '</div>';
 document.body.appendChild(screen);
 let entered='',waiting=false,unlocked=false,verifiedToken='';
 const status=screen.querySelector('.site-b-pin-message');
 const retry=document.createElement('button');retry.type='button';retry.className='btn';retry.textContent='再試行';retry.hidden=true;status.after(retry);const reloadLink=document.createElement('a');reloadLink.href='./?refresh=1';reloadLink.setAttribute('data-freca-refresh','');reloadLink.textContent='再読み込み';reloadLink.style.cssText='display:block;margin-top:12px;font-size:12px;color:#93818c;text-align:center';screen.querySelector('.site-b-pin-panel').append(reloadLink);retry.onclick=()=>{retry.hidden=true;void submitPin();};
 const dots=[...screen.querySelectorAll('.site-b-pin-dot')];
 const redraw=()=>{
  dots.forEach((dot,i)=>dot.classList.toggle('filled',i<entered.length));
  screen.querySelector('.site-b-pin-dots').setAttribute('aria-label','4桁中'+entered.length+'桁入力済み');
 };
 const message=(txt,bad=false)=>{
  status.textContent=txt||'';
  status.classList.toggle('is-error',bad);
 };
 const unlock=()=>{
  unlocked=true;
  screen.remove();
  document.body.classList.remove('site-b-pin-locked');
  if(new URL(location.href).searchParams.get('register')==='1'&&onlineManagement())location.replace('edit.html');
 };
 async function submitPin(){
  if(waiting||unlocked||entered.length!==4)return;
  waiting=true;retry.hidden=true;status.classList.add('is-waiting');message('認証中');
  const pin=entered;
  try{
   let result;
   if(navigator.onLine){
    try{
     result=await api('pinLogin',{pin,includeCards:true});
    }catch(e){
     if(!/Load failed|Failed to fetch|NetworkError|タイムアウト|通信エラー/i.test(String(e.message)))throw e;
     await openOffline(pin);reconnectPin=pin;unlock();return;
    }
    if(!result.token)throw Error('認証情報を取得できませんでした');
    // Prepare the unchanged offline PIN verifier concurrently with list loading.
    const remember=Promise.resolve().then(()=>vault?.rememberPin(pin)).catch(e=>console.warn('PIN保存:',e));
    try{sessionStorage.setItem(pinSessionKey,result.token);}catch(_){}
    verifiedToken=result.token;
    message('読み込み中');
    try{await loadPublicCards(result.token,result.publicData);}catch(e){
     await remember;
     if(!/Load failed|Failed to fetch|NetworkError|タイムアウト|通信エラー/i.test(String(e.message)))throw e;
     if(vault&&await vault.exists()){await openOffline(pin);unlock();return;}
     throw e;
    }
   }else{await openOffline(pin);reconnectPin=pin;}
   unlock();
  }catch(e){entered='';redraw();message(String(e.message||'認証に失敗しました'),true);}
  finally{waiting=false;status.classList.remove('is-waiting');}
 }
 function digit(n){
  if(waiting||unlocked||entered.length>=4)return;
  entered+=n;
  message('');
  redraw();
  if(entered.length===4)void submitPin();
 }
 function erase(){
  if(waiting||unlocked)return;
  entered=entered.slice(0,-1);
  message('');
  redraw();
 }
 screen.querySelectorAll('[data-pin-digit]').forEach(b=>b.addEventListener('click',()=>digit(b.dataset.pinDigit)));
 screen.querySelector('#site-b-pin-backspace').addEventListener('click',erase);
 document.addEventListener('keydown',event=>{
  if(unlocked||waiting)return;
  if(/^[0-9]$/.test(event.key)){
   event.preventDefault();digit(event.key);
  }else if(event.key==='Backspace'||event.key==='Delete'){
   event.preventDefault();erase();
  }
 });

}
if(pinEnabled){
 try{
  let returning=false;
  try{returning=sessionStorage.getItem('freca_site_b_return_from_register')==='1';sessionStorage.removeItem('freca_site_b_return_from_register');}catch(_){}
  if(returning&&navigator.onLine){
   try{const token=sessionStorage.getItem(pinSessionKey)||'';if(token){await loadPublicCards(token);document.body.classList.remove('site-b-pin-locked');const notice=sessionStorage.getItem('freca_site_b_registration_notice');sessionStorage.removeItem('freca_site_b_registration_notice');if(notice)S.toast(notice);}else await startPinScreen();}catch(e){await startPinScreen();}
  }else await startPinScreen();
 }
 catch(error){
  console.error(error);
  // Keep the site locked even when initialization fails.
  $('#app').innerHTML='';
  document.body.classList.add('site-b-pin-locked');
 }
}else{
 try{await loadPublicCards();}
 catch(error){showPublicFailure(error);}
}
})();
