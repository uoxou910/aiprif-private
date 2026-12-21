/**
 * Site B — public 4-digit PIN gateway
 *
 * Install this file as a NEW .gs file in the EXISTING Site B Apps Script project.
 * Do not paste the public PIN in GitHub or this source.
 *
 * Existing Code.gs must rename exactly two top-level functions:
 *   function doGet(e)  -> function siteBOriginalDoGet(e)
 *   function doPost(e) -> function siteBOriginalDoPost(e)
 *
 * This file supplies replacement doGet/doPost functions.
 * PIN-authenticated management actions use the existing card functions.
 * ALL GET requests are denied to prevent bypassing the PIN.
 * PIN public list is fetched from the original list handler server-side.
 *
 * Add script property SITE_B_PUBLIC_PIN = a four-digit string (including 0 prefixes).
 * Re-deploy the existing web app with a new version, same /exec URL.
 */

const SITE_B_PUBLIC_TOKEN_SECONDS=21600; // 6 hours, refreshed on successful list calls

function siteBPinJson_(obj) {
  return ContentService.createTextOutput(JSON.stringify(obj))
    .setMimeType(ContentService.MimeType.JSON);
}

function siteBPinProperty_() {
  const pin=PropertiesService.getScriptProperties().getProperty('SITE_B_PUBLIC_PIN');
  if(!/^[0-9]{4}$/.test(pin||''))throw new Error('SITE_B_PUBLIC_PIN が未設定です');
  return pin;
}

function siteBPinIssue_(submitted,includeCards) {
  const actual=siteBPinProperty_();
  const cache=CacheService.getScriptCache();
  const rateKey='site_b_pin_failures_v2';
  if(Number(cache.get(rateKey)||'0')>=8)return siteBPinJson_({ok:false,error:'認証試行が多すぎます。2分後にお試しください'});
  if(String(submitted==null?'':submitted)!==actual){
    const lock=LockService.getScriptLock();
    if(!lock.tryLock(3000))return siteBPinJson_({ok:false,error:'少し待ってから再試行してください'});
    try{const count=Number(cache.get(rateKey)||'0');if(count<8)cache.put(rateKey,String(count+1),120);}finally{lock.releaseLock();}
    return siteBPinJson_({ok:false,error:'PINコードが違います'});
  }
  const token=Utilities.getUuid().replace(/-/g,'')+
              Utilities.getUuid().replace(/-/g,'');
  CacheService.getScriptCache().put('site_b_pin_'+token,'manage',SITE_B_PUBLIC_TOKEN_SECONDS);
  const result={ok:true,token,expiresIn:SITE_B_PUBLIC_TOKEN_SECONDS};
  // Only a verified PIN may receive the card list. Keep old clients compatible.
  if(includeCards) {
    try {
      const list=JSON.parse(siteBPinPublicList_().getContent());
      if(list&&list.ok!==false) {
        const cards=Array.isArray(list)?list:list.cards;
        if(Array.isArray(cards))result.cards=cards;
      }
    } catch(error) {
      // If the list cannot be returned inline the client uses authenticated pinList.
      console.warn('PIN list unavailable; using separate authenticated list');
    }
  }
  return siteBPinJson_(result);
}

function siteBPinAuthorize_(token,management=false) {
  if(typeof token!=='string'||!/^[a-f0-9]{64}$/i.test(token))return false;
  const cache=CacheService.getScriptCache();
  const key='site_b_pin_'+token;
  const grant=cache.get(key);
  if(grant!=='manage'&&(management||grant!=='1'))return false;
  cache.put(key,grant,SITE_B_PUBLIC_TOKEN_SECONDS);
  return true;
}

function siteBPinPublicList_() {
  // The PIN-protected collection now includes previously hidden cards; preserve sheet values for rollback.
  return siteBPinJson_({ok:true,cards:listCards_(true).map(card=>({...card,visible:true}))});
}

function doGet(e) {
  // Never expose cards/URLs through the old publicly callable GET list endpoint.
  return siteBPinJson_({ok:false,error:'PIN_REQUIRED'});
}

function doPost(e) {
  const params=e&&e.parameter||{};
  const action=String(params.action||'');
  try {
    if(action==='pinLogin') {
      return siteBPinIssue_(params.pin,params.includeCards==='1');
    }
    if(action==='pinList') {
      if(!siteBPinAuthorize_(params.token))
        return siteBPinJson_({ok:false,error:'PIN_REQUIRED'});
      // Call the EXISTING public-list implementation internally only after auth.
      // There is no public GET route to reach it.
      return siteBPinPublicList_();
    }
    if(['pinUpload','pinUpdate','pinDelete'].includes(action)){
      if(!siteBPinAuthorize_(params.token,true))return siteBPinJson_({ok:false,error:'PIN_REQUIRED'});
      const lock=LockService.getScriptLock();
      if(!lock.tryLock(10000))return siteBPinJson_({ok:false,error:'保存処理中です。少し待って再試行してください'});
      try{
        if(action==='pinUpload')return siteBPinJson_({ok:true,card:upload_(params)});
        if(!params.id)throw new Error('カードIDがありません');
        if(action==='pinUpdate'){update_(params);return siteBPinJson_({ok:true});}
        delete_(params.id);return siteBPinJson_({ok:true});
      }finally{lock.releaseLock();}
    }
    if(action==='visibility')return siteBPinJson_({ok:false,error:'公開設定は廃止されました'});
    // Compatibility for the existing external password-based registration tool.
    if(['upload','update','delete'].includes(action)){
      const lock=LockService.getScriptLock();
      if(!lock.tryLock(10000))return siteBPinJson_({ok:false,error:'保存処理中です。少し待って再試行してください'});
      try{return siteBOriginalDoPost(e);}finally{lock.releaseLock();}
    }
    return siteBOriginalDoPost(e);
  }catch(error) {
    return siteBPinJson_({ok:false,error:String(error&&error.message||error)});
  }
}
