(function(){
'use strict';
const IMAGE_CACHE='aiprif-private-image-responses-v3';
const CACHE='aiprif-private-device-v2',root=new URL('./',location.href),metaURL=new URL('__private_vault__/meta',root).href;
const enc=new TextEncoder(),dec=new TextDecoder();
let key=null,state=null,saved=new Set(),busy=false,info='',reg=null;
const urls=new Map(),pending=new Map();
const rand=n=>crypto.getRandomValues(new Uint8Array(n));
const b64=a=>btoa(String.fromCharCode(...a));
const unb64=s=>Uint8Array.from(atob(s),c=>c.charCodeAt(0));
const cache=()=>caches.open(CACHE);
const valid=c=>c&&c.visible!==false&&c.hidden!==true&&typeof c.code==='string';
const identity=c=>JSON.stringify([String(c.image_url||''),String(c.updated_at||c.created_at||'')]);
const imageURL=async id=>new URL('__private_vault__/image/'+Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',enc.encode(id))),x=>x.toString(16).padStart(2,'0')).join(''),root).href;
async function seal(bytes,k=key){const iv=rand(12),body=await crypto.subtle.encrypt({name:'AES-GCM',iv},k,bytes);return new Blob([iv,body]);}
async function unseal(bytes,k=key){const a=new Uint8Array(bytes);return crypto.subtle.decrypt({name:'AES-GCM',iv:a.slice(0,12)},k,a.slice(12));}
async function exists(){try{return !!await (await cache()).match(metaURL);}catch(_){return false;}}
// Device-local encryption key; no additional user password. This is not a PIN gate.
const KEYDB='aiprif-private-device-key-v2';
async function deviceKey(create){
 const db=await new Promise((resolve,reject)=>{const r=indexedDB.open(KEYDB,1);r.onupgradeneeded=()=>r.result.createObjectStore('keys');r.onsuccess=()=>resolve(r.result);r.onerror=()=>reject(r.error);});
 try{
  const existing=await new Promise((resolve,reject)=>{const r=db.transaction('keys').objectStore('keys').get('device');r.onsuccess=()=>resolve(r.result);r.onerror=()=>reject(r.error);});
  if(existing)return existing;
  if(!create)throw Error('端末の保存キーがありません');
  const k=await crypto.subtle.generateKey({name:'AES-GCM',length:256},false,['encrypt','decrypt']);
  await new Promise((resolve,reject)=>{const tx=db.transaction('keys','readwrite');tx.objectStore('keys').put(k,'device');tx.oncomplete=resolve;tx.onerror=()=>reject(tx.error);tx.onabort=()=>reject(tx.error);});
  return k;
 }finally{db.close();}
}
async function unlock(create=false){
 if(key&&state)return state;
 const c=await cache(),r=await c.match(metaURL);
 if(!r&&!create)throw Error('オフライン保存がありません');
 const k=await deviceKey(!r&&create);
 if(r){
  const data=JSON.parse(dec.decode(await unseal(await r.arrayBuffer(),k)));
  if(!Array.isArray(data.cards)||!Array.isArray(data.saved))throw Error('保存データが破損しています');
  key=k;state=data;
  const keys=new Set([...(await c.keys()),...(await (await caches.open(IMAGE_CACHE)).keys())].map(x=>x.url));saved=new Set();
  for(const id of data.saved)if(keys.has(await imageURL(id)))saved.add(id);
 }else{key=k;state={cards:[],saved:[],lastCardsUpdated:''};saved=new Set();await write();}
 return state;
}
async function write(){if(!key||!state)throw Error('保存データがロックされています');state.saved=[...saved];const body=await seal(enc.encode(JSON.stringify(state)));await (await cache()).put(metaURL,new Response(body));}
function isSaved(c){return !!key&&saved.has(identity(c));}
function stats(cards=state?.cards||[]){const rows=cards.filter(c=>c.image_url);return {count:rows.filter(isSaved).length,total:rows.length,busy,enabled:!!key,info};}
function register(){if(!('serviceWorker' in navigator))return Promise.reject(Error('オフライン起動に対応していません'));if(!reg)reg=navigator.serviceWorker.register(new URL('offline-sw.js',root),{scope:root.pathname,updateViaCache:'none'}).catch(e=>{reg=null;throw e;});return reg;}
async function prepare(){await register();const worker=await Promise.race([navigator.serviceWorker.ready,new Promise((_,reject)=>setTimeout(()=>reject(Error('アプリの準備ができません')),20000))]);await new Promise((resolve,reject)=>{const ch=new MessageChannel(),timer=setTimeout(()=>{ch.port1.close();reject(Error('アプリ本体の保存に失敗'));},25000);ch.port1.onmessage=e=>{clearTimeout(timer);ch.port1.close();e.data?.ok?resolve():reject(Error('アプリ本体の保存に失敗'));};worker.active.postMessage({type:'prepare-public-shell'},[ch.port2]);});if(!navigator.serviceWorker.controller)await new Promise((resolve,reject)=>{const done=()=>{if(navigator.serviceWorker.controller){clearTimeout(timer);navigator.serviceWorker.removeEventListener('controllerchange',done);resolve();}};const timer=setTimeout(()=>{navigator.serviceWorker.removeEventListener('controllerchange',done);reject(Error('再読み込みしてください'));},15000);navigator.serviceWorker.addEventListener('controllerchange',done);done();});}
async function sync(data,manual=false,notify=()=>{}){
 if(!key||busy)return false;busy=true;info='準備中';notify(stats(data.cards));
 try{
  if(manual){await prepare();try{await navigator.storage?.persist?.();}catch(_){}}
  const rows=data.cards.filter(valid),wanted=new Map(rows.filter(c=>c.image_url).map(c=>[identity(c),c])),c=await cache();
  for(const id of [...saved])if(!wanted.has(id)){await c.delete(await imageURL(id));await (await caches.open(IMAGE_CACHE)).delete(await imageURL(id));saved.delete(id);if(urls.has(id)){URL.revokeObjectURL(urls.get(id));urls.delete(id);}}
  state={cards:rows,lastCardsUpdated:data.lastCardsUpdated||'',saved:[]};await write();
  if(!manual){info='';return true;}
  const todo=[...wanted].filter(([id])=>!saved.has(id));let index=0,failed=0;
  const imageCache=await caches.open(IMAGE_CACHE);
  let completed=0,firstError='';
  info='保存中';notify(stats(rows));
  async function verify(src){await new Promise((resolve,reject)=>{const img=new Image();const timer=setTimeout(()=>finish(false),12000);function finish(ok){clearTimeout(timer);img.onload=img.onerror=null;ok?resolve():reject(Error('画像表示失敗'));}img.onload=()=>finish(img.naturalWidth>0);img.onerror=()=>finish(false);img.src=src;});}
  for(const [id,card] of todo){
   const url=await imageURL(id);
   try{
    const controller=new AbortController(),timer=setTimeout(()=>controller.abort(),20000);
    try{
     const r=await fetch(card.image_url,{mode:'no-cors',credentials:'omit',signal:controller.signal});
     if(!r.ok&&r.type!=='opaque')throw Error('HTTP '+r.status);
     await imageCache.put(url,r);
     try{await verify(url);}catch(e){await imageCache.delete(url);throw e;}
     saved.add(id);await write();
    }finally{clearTimeout(timer);}
   }catch(e){failed++;if(!firstError)firstError=e.name==='QuotaExceededError'?'容量不足':String(e.message||e);}
   completed++;info='保存中'+(failed?'（失敗 '+failed+'枚）':'');notify(stats(rows));
  }
  info=failed?'未保存 '+failed+'枚（'+firstError+'）':'保存完了';return true;
 }catch(e){info=String(e.message||e);return false;}finally{busy=false;notify(stats(data.cards));}
}
async function source(card){const id=identity(card);if(!isSaved(card))return '';if(urls.has(id))return urls.get(id);if(pending.has(id))return pending.get(id);const p=(async()=>{try{const path=await imageURL(id);if(await (await caches.open(IMAGE_CACHE)).match(path))return path;const r=await (await cache()).match(path);if(!r)throw Error('missing');const b=await unseal(await r.arrayBuffer());const u=URL.createObjectURL(new Blob([b]));urls.set(id,u);return u;}catch(_){saved.delete(id);return '';}})();pending.set(id,p);try{return await p;}finally{pending.delete(id);}}
async function clear(){if(busy)return false;await Promise.all([caches.delete(CACHE),caches.delete(IMAGE_CACHE)]);for(const u of urls.values())URL.revokeObjectURL(u);urls.clear();saved.clear();key=null;state=null;info='削除しました';return true;}
const pinURL=new URL('__private_vault__/pin-verifier-v1',root).href;
async function pinDigest(pin,salt){
 const base=await crypto.subtle.importKey('raw',enc.encode(pin),'PBKDF2',false,['deriveBits']);
 return new Uint8Array(await crypto.subtle.deriveBits({name:'PBKDF2',hash:'SHA-256',salt,iterations:200000},base,256));
}
async function rememberPin(pin){
 if(!/^[0-9]{4}$/.test(pin))throw Error('PIN形式が正しくありません');
 const salt=rand(16),hash=await pinDigest(pin,salt);
 await (await cache()).put(pinURL,new Response(JSON.stringify({salt:b64(salt),hash:b64(hash)})));
}
async function verifyPin(pin){
 if(!/^[0-9]{4}$/.test(pin))return false;
 const r=await (await cache()).match(pinURL);if(!r)throw Error('一度オンラインでPIN認証してください');
 const data=await r.json(),expected=unb64(data.hash),actual=await pinDigest(pin,unb64(data.salt));
 let diff=expected.length^actual.length;for(let i=0;i<actual.length;i++)diff|=actual[i]^(expected[i]||0);
 return diff===0;
}
window.FrecaPrivateOffline={rememberPin,verifyPin,exists,unlock,stats,sync,source,isSaved,clear,register,get state(){return state;}};
})();