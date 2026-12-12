(function(){
'use strict';
const CACHE='aiprif-private-encrypted-v1',root=new URL('./',location.href),metaURL=new URL('__private_vault__/meta',root).href;
const enc=new TextEncoder(),dec=new TextDecoder();
let key=null,salt=null,state=null,saved=new Set(),busy=false,info='',reg=null;
const urls=new Map(),pending=new Map();
const rand=n=>crypto.getRandomValues(new Uint8Array(n));
const b64=a=>btoa(String.fromCharCode(...a));
const unb64=s=>Uint8Array.from(atob(s),c=>c.charCodeAt(0));
const cache=()=>caches.open(CACHE);
const valid=c=>c&&c.visible!==false&&c.hidden!==true&&typeof c.code==='string';
const identity=c=>JSON.stringify([String(c.image_url||''),String(c.updated_at||c.created_at||'')]);
const imageURL=async id=>new URL('__private_vault__/image/'+Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',enc.encode(id))),x=>x.toString(16).padStart(2,'0')).join(''),root).href;
async function derive(pass,s){const base=await crypto.subtle.importKey('raw',enc.encode(pass),'PBKDF2',false,['deriveKey']);return crypto.subtle.deriveKey({name:'PBKDF2',hash:'SHA-256',salt:s,iterations:600000},base,{name:'AES-GCM',length:256},false,['encrypt','decrypt']);}
async function seal(bytes,k=key){const iv=rand(12),body=await crypto.subtle.encrypt({name:'AES-GCM',iv},k,bytes);return new Blob([iv,body]);}
async function unseal(bytes,k=key){const a=new Uint8Array(bytes);return crypto.subtle.decrypt({name:'AES-GCM',iv:a.slice(0,12)},k,a.slice(12));}
async function exists(){try{return !!await (await cache()).match(metaURL);}catch(_){return false;}}
async function unlock(pass,create=false){
 const c=await cache(),r=await c.match(metaURL);
 if(!r&&!create)throw Error('オフライン保存がありません');
 if(r){const s=unb64(r.headers.get('X-Vault-Salt')||'');const k=await derive(pass,s);
  let data;try{data=JSON.parse(dec.decode(await unseal(await r.arrayBuffer(),k)));}catch(_){throw Error('パスフレーズが違います');}
  if(!Array.isArray(data.cards)||!Array.isArray(data.saved))throw Error('保存データが破損しています');
  key=k;salt=s;state=data;const keys=new Set((await c.keys()).map(x=>x.url));saved=new Set();for(const id of data.saved)if(keys.has(await imageURL(id)))saved.add(id);
 }else{
  if(pass.length<12)throw Error('12文字以上のパスフレーズを設定してください');
  salt=rand(16);key=await derive(pass,salt);state={cards:[],saved:[],lastCardsUpdated:''};saved=new Set();await write();
 }
 return state;
}
async function write(){if(!key||!state)throw Error('保存データがロックされています');state.saved=[...saved];const body=await seal(enc.encode(JSON.stringify(state)));await (await cache()).put(metaURL,new Response(body,{headers:{'X-Vault-Salt':b64(salt)}}));}
function isSaved(c){return !!key&&saved.has(identity(c));}
function stats(cards=state?.cards||[]){const rows=cards.filter(c=>c.image_url);return {count:rows.filter(isSaved).length,total:rows.length,busy,enabled:!!key,info};}
function register(){if(!('serviceWorker' in navigator))return Promise.reject(Error('オフライン起動に対応していません'));if(!reg)reg=navigator.serviceWorker.register(new URL('offline-sw.js',root),{scope:root.pathname,updateViaCache:'none'}).catch(e=>{reg=null;throw e;});return reg;}
async function prepare(){await register();const worker=await Promise.race([navigator.serviceWorker.ready,new Promise((_,reject)=>setTimeout(()=>reject(Error('アプリの準備ができません')),20000))]);await new Promise((resolve,reject)=>{const ch=new MessageChannel(),timer=setTimeout(()=>{ch.port1.close();reject(Error('アプリ本体の保存に失敗'));},25000);ch.port1.onmessage=e=>{clearTimeout(timer);ch.port1.close();e.data?.ok?resolve():reject(Error('アプリ本体の保存に失敗'));};worker.active.postMessage({type:'prepare-public-shell'},[ch.port2]);});}
async function sync(data,manual=false,notify=()=>{}){
 if(!key||busy)return false;busy=true;info='準備中';notify(stats(data.cards));
 try{
  if(manual){await prepare();try{await navigator.storage?.persist?.();}catch(_){}}
  const rows=data.cards.filter(valid),wanted=new Map(rows.filter(c=>c.image_url).map(c=>[identity(c),c])),c=await cache();
  for(const id of [...saved])if(!wanted.has(id)){await c.delete(await imageURL(id));saved.delete(id);if(urls.has(id)){URL.revokeObjectURL(urls.get(id));urls.delete(id);}}
  state={cards:rows,lastCardsUpdated:data.lastCardsUpdated||'',saved:[]};await write();
  if(!manual){info='';return true;}
  const todo=[...wanted].filter(([id])=>!saved.has(id));let index=0,failed=0;
  async function work(){while(index<todo.length){const [id,card]=todo[index++];try{
   const controller=new AbortController(),timer=setTimeout(()=>controller.abort(),25000);let response;try{response=await fetch(card.image_url,{mode:'cors',credentials:'omit',signal:controller.signal});if(!response.ok)throw Error('画像取得失敗');const blob=await response.blob();if(!blob.size)throw Error('空の画像');const tmp=URL.createObjectURL(blob);try{await new Promise((resolve,reject)=>{const img=new Image();img.onload=resolve;img.onerror=reject;img.src=tmp;});}finally{URL.revokeObjectURL(tmp);}const encrypted=await seal(await blob.arrayBuffer());await c.put(await imageURL(id),new Response(encrypted,{headers:{'Content-Type':'application/octet-stream'}}));saved.add(id);await write();}finally{clearTimeout(timer);}
  }catch(_){failed++;}notify(stats(rows));}}
  // One worker keeps the encrypted manifest consistent after each saved image.
  while(index<todo.length){await work();await write();}
  info=failed?'未保存 '+failed+'枚（取得元の制限または通信エラー）':'保存完了';return true;
 }catch(e){info=String(e.message||e);return false;}finally{busy=false;notify(stats(data.cards));}
}
async function source(card){const id=identity(card);if(!isSaved(card))return '';if(urls.has(id))return urls.get(id);if(pending.has(id))return pending.get(id);const p=(async()=>{try{const r=await (await cache()).match(await imageURL(id));if(!r)throw Error('missing');const b=await unseal(await r.arrayBuffer());const u=URL.createObjectURL(new Blob([b]));urls.set(id,u);return u;}catch(_){saved.delete(id);return '';}})();pending.set(id,p);try{return await p;}finally{pending.delete(id);}}
async function clear(){if(busy)return false;await caches.delete(CACHE);for(const u of urls.values())URL.revokeObjectURL(u);urls.clear();saved.clear();key=null;salt=null;state=null;info='削除しました';return true;}
window.FrecaPrivateOffline={exists,unlock,stats,sync,source,isSaved,clear,register,get state(){return state;}};
})();