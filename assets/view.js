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
let cards=[],query='',darkOnly=false,mikukoOnly=false,lastCardsUpdated='';const wideGrid=window.matchMedia('(min-width: 1400px)');
const vault=window.FrecaPrivateOffline;
let authToken='',authorized=false,offlineMode=false,lastRefresh=0,refreshing=false;
const pinEnabled=window.SITE_D_CONFIG?.pinAuthEnabled===true;
const pinSessionKey='freca_site_b_public_pin_token';
if(pinEnabled)document.body.classList.add('site-b-pin-locked');

function dateUpdate(){
 const timestamps=[Date.parse(lastCardsUpdated||''),...cards.map(x=>Date.parse(x.updated_at||x.created_at||''))].filter(Number.isFinite);
 if(!timestamps.length)return '更新:未記録';
 const d=new Date(Math.max(...timestamps));
 return `更新:${d.getFullYear()}${String(d.getMonth()+1).padStart(2,'0')}${String(d.getDate()).padStart(2,'0')}`;
}
$('#app').innerHTML=`<header class="app-header"><div class="title-bar"><div class="header-inner"><div class="app-title">${esc(window.SITE_D_CONFIG.appName)}</div><div class="view-header-actions"><span class="header-date" id="update"></span><button class="hamburger" id="menu-toggle" type="button" aria-label="メニューを開く" aria-expanded="false"><svg class="hamburger-lines" viewBox="0 0 24 24" aria-hidden="true" focusable="false"><rect x="2" y="5" width="20" height="2"/><rect x="2" y="11" width="20" height="2"/><rect x="2" y="17" width="20" height="2"/></svg></button></div></div></div></header><div class="menu-scrim" id="menu-scrim"></div><nav class="hamburger-panel" id="hamburger-panel" aria-label="メニュー"><a href="edit.html">管理画面へ切替</a><a href="./?refresh=1" data-freca-refresh>再読み込み</a><a href="#" id="offline-save">オフライン保存</a><a href="#" id="offline-unlock" hidden style="display:none">保存済みデータを開く</a><a href="#" id="offline-clear" hidden style="display:none">保存データを削除</a><div id="offline-status" role="status" style="padding:8px 16px;font-size:12px;color:#736e7a"></div><div class="freca-build" style="margin-top:auto;padding:12px 16px 0;color:#99939f;font-size:10px;line-height:1.4;font-weight:400;text-align:left">Build ${document.querySelector('meta[name="freca-release"]')?.content||'不明'}</div></nav><button class="drawer-close" id="drawer-close" type="button" aria-label="メニューを閉じる" aria-hidden="true">×</button><div class="container search-dock"><div class="site-b-public-search-row"><label class="search"><svg viewBox="0 0 24 24"><circle cx="11" cy="11" r="7"/><path d="m16.5 16.5 5 5"/></svg><input id="query" type="search" placeholder="" aria-label="キャラ名・コーデ名で検索" autocomplete="off" spellcheck="false"></label><div class="site-b-filter-group"><label class="site-b-public-filter-check"><input type="checkbox" id="public-dark-only">ダーク化</label><label class="site-b-public-filter-check"><input type="checkbox" id="public-mikuko-only">ミクコ</label></div></div></div><main class="container"><div class="card-grid animated-grid" id="grid"></div><div class="infinite-loader" id="infinite-loader" role="status" aria-live="polite" hidden><span class="infinite-loader-dot" aria-hidden="true"></span>続きを表示中…</div></main><div class="overlay hidden" id="overlay"><img id="full-image" alt="フレカ拡大"><button class="overlay-close" id="close" aria-label="閉じる">×</button></div>`;
const menuBtn=$('#menu-toggle'),menuPanel=$('#hamburger-panel'),menuScrim=$('#menu-scrim');
const drawerClose=$('#drawer-close');
function positionClose(){const r=menuBtn.getBoundingClientRect();Object.assign(drawerClose.style,{left:r.left+'px',top:r.top+'px',width:r.width+'px',height:r.height+'px'});}
function toggleMenu(open){
 if(open)positionClose();
 menuBtn.setAttribute('aria-expanded',String(open));
 menuPanel.classList.toggle('is-open',open);menuScrim.classList.toggle('is-open',open);
 drawerClose.classList.toggle('is-open',open);drawerClose.setAttribute('aria-hidden',String(!open));
 if(open)drawerClose.focus({preventScroll:true});else menuBtn.focus({preventScroll:true});
}
window.addEventListener('resize',()=>{if(menuPanel.classList.contains('is-open'))positionClose();});
menuBtn.onclick=()=>toggleMenu(!menuPanel.classList.contains('is-open'));
menuScrim.onclick=()=>toggleMenu(false);
$('#drawer-close').onclick=()=>toggleMenu(false);
document.addEventListener('keydown',e=>{if(e.key==='Escape')toggleMenu(false);});
// Keep the data load single-shot, but progressively append visible DOM cards.
// At six columns each append is four full rows (24 cards); otherwise 20.
const grid=$('#grid'),loadTrigger=$('#infinite-loader');
let filteredCards=[],renderedCount=0;
const batchSize=()=>wideGrid.matches?24:12;
function cardMarkup(x,i,offset){
 const saved=vault?.isSaved(x),src=offlineMode||saved?"":siteBListThumb(x.image_url);
 return `<article class="freca-card" data-id="${esc(x.id)}" style="--stagger:${Math.min(i,9)*32}ms"><div class="card-picture" data-id="${esc(x.id)}">${(offset+i)<2&&src?`<img src="${esc(src)}" alt="${esc(x.code)}" loading="eager" fetchpriority="high" decoding="async">`:cardImage(src,x.code)}<span class="offline-saved-check"${saved?'':' hidden'} aria-label="オフライン保存済み"><svg viewBox="0 0 16 16" aria-hidden="true"><path d="m3.5 8 3 3 6-6"/></svg></span></div><div class="card-detail"><div class="card-chara"><span class="site-b-character-name">${esc(x.chara)}</span>${x.darkened===true?'<span class="site-b-dark-label">(ダーク化)</span>':''}</div><div class="card-code">${esc(x.code)}</div></div></article>`;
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
function render(){
 const normalizedQuery=norm(query);
 filteredCards=cards.filter(x=>(!darkOnly||x.darkened===true)&&(!mikukoOnly||x.mikuko===true)&&(!query||norm(x.code+' '+x.chara).includes(normalizedQuery)));
 renderedCount=0;
 grid.innerHTML=filteredCards.length?'':'<div class="placeholder-panel">カードがありません</div>';
 loadTrigger.hidden=!filteredCards.length;
 if(filteredCards.length)appendNextBatch();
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
 const picture=event.target.closest('.card-picture');
 if(!picture||!grid.contains(picture))return;
 const card=cards.find(x=>String(x.id)===picture.dataset.id);
 if(!card?.image_url)return;
 const local=await vault?.source(card);
 if(offlineMode&&!local){S.toast('この画像は未保存です');return;}
 $('#full-image').src=local||card.image_url;
 $('#overlay').classList.remove('hidden');
});
let searchTimer;
$('#query').addEventListener('input',e=>{
 query=e.target.value;
 clearTimeout(searchTimer);
 if(!e.isComposing)searchTimer=setTimeout(render,100);
});
$('#query').addEventListener('compositionend',e=>{
 query=e.target.value;clearTimeout(searchTimer);searchTimer=setTimeout(render,100);
});
$('#public-dark-only').addEventListener('change',e=>{darkOnly=e.target.checked;render();});
$('#public-mikuko-only').addEventListener('change',e=>{mikukoOnly=e.target.checked;render();});
$('#close').onclick=()=>$('#overlay').classList.add('hidden');$('#overlay').onclick=e=>{if(e.target.id==='overlay')$('#overlay').classList.add('hidden');};document.addEventListener('keydown',e=>{if(e.key==='Escape')$('#overlay').classList.add('hidden')});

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
async function openOffline(disconnected=false){
 if((navigator.onLine&&!disconnected)||!vault||!await vault.exists())return false;
 try{await vault.unlock(false);offlineMode=true;authorized=true;document.body.dataset.offlineMode='true';applyCards(vault.state);document.getElementById('site-b-pin-screen')?.remove();document.body.classList.remove('site-b-pin-locked');void status();return true;}catch(e){console.warn(e);return false;}
}
async function loadPublicCards(token=''){
 const d=await api('public',{},token);authToken=token;authorized=true;offlineMode=false;delete document.body.dataset.offlineMode;lastRefresh=Date.now();
 applyCards(d);
 // Authentication succeeds independently of optional local storage.
 void (async()=>{try{
  if(vault&&await vault.exists()){
   await vault.unlock(false);
   if(vault.stats().enabled)await vault.sync({cards,lastCardsUpdated},false,status);
  }
  await status();
 }catch(e){console.warn('Offline storage:',e);}})();
}
async function refreshOnline(){
 if(!authorized||refreshing||!navigator.onLine)return false;
 refreshing=true;
 try{
  let token=authToken;
  if(!token)try{token=sessionStorage.getItem(pinSessionKey)||'';}catch(_){}
  if(offlineMode&&pinEnabled&&!token&&!sessionStorage.getItem('freca_admin_password'))return false;
  await loadPublicCards(token);return true;
 }catch(e){console.warn(e);return false;}
 finally{refreshing=false;}

}
$('#offline-save').onclick=async e=>{e.preventDefault();if(!authorized||!navigator.onLine||vault?.stats().busy)return;if(!await refreshOnline())return S.toast(offlineMode?'オンライン更新には再読み込みしてPIN認証してください':'一覧の更新に失敗しました');if(!await unlockVault(true))return;await vault.sync({cards,lastCardsUpdated},true,status);void status();};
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
async function connectionUnavailable(){
 if(!navigator.onLine)return true;
 const controller=new AbortController(),timer=setTimeout(()=>controller.abort(),3500);
 try{
  const url=new URL('index.html',location.href);url.searchParams.set('_freca_connectivity',Date.now().toString());
  const response=await fetch(url,{cache:'no-store',signal:controller.signal});
  return !response.ok;
 }catch(_){return true;}finally{clearTimeout(timer);}
}
async function startPinScreen(){
 // Check actual connectivity before showing PIN when a saved gallery exists.
 if(await vault?.exists()&&await connectionUnavailable()&&await openOffline(true))return;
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
 const offlineButton=document.createElement('button');offlineButton.type='button';offlineButton.className='btn';offlineButton.textContent='オフライン保存を開く';offlineButton.style.marginTop='16px';offlineButton.hidden=true;screen.querySelector('.site-b-pin-panel').append(offlineButton);
 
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
 };
 async function autoOffline(){
  if(unlocked||waiting)return;
  waiting=true;
  try{
   if(await vault?.exists()&&await connectionUnavailable()&&await openOffline(true)){unlock();return;}
   offlineButton.hidden=navigator.onLine||!(await vault?.exists());
  }catch(e){console.warn(e);}
  finally{waiting=false;}
 }
 offlineButton.onclick=()=>void autoOffline();
 const offlineChanged=()=>{if(!unlocked)void autoOffline();};
 window.addEventListener('offline',offlineChanged);
 window.addEventListener('online',offlineChanged);
 window.addEventListener('pageshow',offlineChanged);
 document.addEventListener('visibilitychange',()=>{if(document.visibilityState==='visible')offlineChanged();});
 if(!navigator.onLine){await autoOffline();if(unlocked)return;}

 async function submitPin(){
  if(waiting||unlocked||(!verifiedToken&&entered.length!==4))return;
  waiting=true;
  status.classList.add('is-waiting');
  message('認証中');
  try{
   const result=verifiedToken?{token:verifiedToken}:await api('pinLogin',{pin:entered});
   if(!result.token)throw Error('認証情報を取得できませんでした');
   verifiedToken=result.token;
   try{sessionStorage.setItem(pinSessionKey,result.token);}catch(_){}
   message('読み込み中');
   // Do not unlock if the returned token cannot fetch the protected list.
   await loadPublicCards(result.token);
   // Keep the ring visible through the first gallery rendering frame.
   await new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve)));
   unlock();
  }catch(error){
   if(verifiedToken&&/通信|Load failed|Failed to fetch|NetworkError|タイムアウト/i.test(String(error.message))){
    message('認証済み・通信エラー。再試行してください',true);retry.hidden=false;
   }else{verifiedToken='';entered='';redraw();message(String(error.message||'認証に失敗しました'),true);}

  }finally{waiting=false;status.classList.remove('is-waiting');if(!unlocked)void autoOffline();}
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
 // The admin page keeps its password only in this tab's sessionStorage.
 // Re-check it against GAS, rather than trusting a client-side "logged in" flag.
 // Only a successfully verified admin session can skip the public PIN screen.
 if(navigator.onLine&&sessionStorage.getItem('freca_admin_password')){
  waiting=true;
  status.classList.add('is-waiting');
  message('認証中');
  try{
   await loadPublicCards();
   unlock();
   return;
  }catch(error){
   // An expired/invalid administrator password does not grant public access.
   // Fall through to the ordinary public PIN screen.
   console.warn('管理者認証の再確認に失敗しました',error);
   message('PINコードを入力してください');
  }finally{waiting=false;status.classList.remove('is-waiting');if(!navigator.onLine&&!unlocked)void autoOffline();}
 }
 if(unlocked)return;
 const saved=sessionStorage.getItem(pinSessionKey);
 if(saved&&navigator.onLine){
  waiting=true;
  status.classList.add('is-waiting');
  message('認証中');
  try{
   await loadPublicCards(saved);
   unlock();
  }catch(error){
   if(/通信|Load failed|Failed to fetch|NetworkError|タイムアウト/i.test(String(error.message))){verifiedToken=saved;retry.hidden=false;message('認証済み情報で再試行できます',true);}
   else{sessionStorage.removeItem(pinSessionKey);message('PINコードを入力してください');}
  }finally{waiting=false;status.classList.remove('is-waiting');if(!navigator.onLine&&!unlocked)void autoOffline();}
 }
}
if(pinEnabled){
 try{await startPinScreen();}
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
