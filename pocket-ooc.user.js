// ==UserScript==
// @name         🧸 포켓OOC
// @namespace    local.crack.pocket-ooc
// @version      0.1.8
// @description  랙시들만의 OOC 저장소 🧸💜
// @updateURL    https://raw.githubusercontent.com/qwerty1816/-OOC/main/pocket-ooc.user.js
// @downloadURL  https://raw.githubusercontent.com/qwerty1816/-OOC/main/pocket-ooc.user.js
// @match        https://crack.wrtn.ai/*
// @match        https://crack.wrtn.com/*
// @run-at       document-start
// @grant        none
// @inject-into  page
// @sandbox      raw
// ==/UserScript==
(() => {
  'use strict';
  // Read only responses already requested by the site's native shortcut hub.
  // The only independent HTTP request is the public GitHub version check; no tokens or account data.
  const cache=new Map(), metadata=new Map();
  let activeSelection=null, onObserved=null;
  // Kept as a no-op so the already verified control-flow is unchanged.
  function trace(){}
  function selectedURL(value,method='GET'){
    try{const u=new URL(String(value),location.href),id=activeSelection?.sourceId;
      return String(method).toUpperCase()==='GET'&&!!id&&/^[a-f0-9]{24}$/i.test(id)&&['crack-api.wrtn.ai','crack-api.wrtn.com','crack.wrtn.ai','crack.wrtn.com'].includes(u.hostname)&&u.pathname.split('/').includes(id);
    }catch{return false;}
  }
  function recoverDetail(value,url){
    // Only a GET whose path contains the exact selected public source ID
    // permits binding a prompt-only response back to that source. Never guess.
    const source=activeSelection;if(!source||!selectedURL(url))return false;
    const known=metadata.get(source.sourceId)||source;
    if(!known.title||norm(known.title)!==norm(source.title))return false;
    const q=[value],seen=new WeakSet(),matches=[];let remaining=2000;
    while(q.length&&remaining--){const x=q.pop();if(!x||typeof x!=='object'||seen.has(x))continue;seen.add(x);
      if(Array.isArray(x)){continue;} // a detail request must not select arbitrary records from a list
      if(typeof x.prompt==='string'&&x.prompt.trim()){
        const id=x._id||x.id;if(id&&id!==source.sourceId)continue;
        if(typeof x.name==='string'&&norm(x.name)!==norm(known.title))continue;
        if(typeof x.description==='string'&&known.description&&norm(x.description)!==norm(known.description))continue;
        matches.push({text:x.prompt});
      }
      for(const v of Object.values(x))if(v&&typeof v==='object'&&!Array.isArray(v))q.push(v);
    }
    if(matches.length!==1)return false;
    const item={...known,sourceId:source.sourceId,title:known.title,description:known.description||source.description||'',author:known.author||source.author||'',text:matches[0].text};
    cache.set(item.sourceId,item);trace('selected-detail-read',{length:item.text.length});return true;
  }
  function ingest(value,url,status){
    collect(value);
    if(activeSelection)recoverDetail(value,url);
    if(onObserved)onObserved();
  }
  const norm=v=>typeof v==='string'?v.trim().replace(/^\/\s*/,'').replace(/\s+/g,' '):'';
  const str=v=>typeof v==='string'?v:'';
  function hubURL(value,method='GET'){
    try{const u=new URL(String(value),location.href);return String(method).toUpperCase()==='GET'&&['crack-api.wrtn.ai','crack-api.wrtn.com','crack.wrtn.ai','crack.wrtn.com'].includes(u.hostname)&&/^\/(?:crack-gen\/)?shortcut-commands(?:\/|$)/.test(u.pathname);}catch{return false;}
  }
  function record(v){
    if(!v||typeof v!=='object'||typeof v._id!=='string'||typeof v.name!=='string'||!norm(v.name))return null;
    return {sourceId:v._id,title:v.name,description:str(v.description),author:str(v.nickname),text:str(v.prompt)};
  }
  function collect(value,output=cache,limit=16000,includeMetadata=false){
    const q=[value],seen=new WeakSet();
    while(q.length&&limit--){const x=q.pop();if(!x||typeof x!=='object'||seen.has(x))continue;seen.add(x);const r=record(x);if(r){
      if(output===cache){const old=metadata.get(r.sourceId)||{};metadata.set(r.sourceId,{...old,...r,description:r.description||old.description||'',author:r.author||old.author||'',text:r.text||old.text||''});}
      if(r.text.trim()||includeMetadata){
        const prior=output.get(r.sourceId)||{},observed=metadata.get(r.sourceId)||{};
        output.set(r.sourceId,{...observed,...prior,...r,description:r.description||prior.description||observed.description||'',author:r.author||prior.author||observed.author||'',text:r.text||prior.text||observed.text||''});
      }
    }if(Array.isArray(x)){for(const v of x)q.push(v);}else for(const k of Object.keys(x)){const d=Object.getOwnPropertyDescriptor(x,k);if(d&&'value' in d&&d.value&&typeof d.value==='object')q.push(d.value);}}
    while(output.size>1000)output.delete(output.keys().next().value);
    while(metadata.size>8000)metadata.delete(metadata.keys().next().value);
  }
  function findRecord(hint,records=cache){
    if(hint.sourceId){const x=records.get(hint.sourceId);return x&&(!hint.title||norm(x.title)===norm(hint.title))?x:null;}
    if(!hint.title||(!hint.description&&!hint.author))return null;
    let a=[...records.values()].filter(x=>norm(x.title)===norm(hint.title));
    if(hint.description)a=a.filter(x=>norm(x.description)===norm(hint.description));
    if(hint.author)a=a.filter(x=>norm(x.author)===norm(hint.author));
    return a.length===1?a[0]:null;
  }
  function observeHub(){
    try{const original=window.fetch;if(typeof original==='function'){window.fetch=function(input,init){
      const p=Reflect.apply(original,this,arguments);const url=typeof input==='string'||input instanceof URL?input:input?.url;const method=init?.method||input?.method||'GET';
      if(hubURL(url,method)||selectedURL(url,method)){
        p.then(r=>{if(r.ok)r.clone().json().then(x=>ingest(x,r.url||url,r.status)).catch(()=>{});}).catch(()=>{});
      }return p;};}}catch{}
    try{const proto=XMLHttpRequest.prototype,original=proto.open,requests=new WeakMap();proto.open=function(method,url){
      const result=Reflect.apply(original,this,arguments),marker={};requests.set(this,marker);
      if(hubURL(url,method)||selectedURL(url,method)){
        this.addEventListener('load',function(){try{if(requests.get(this)!==marker)return;const finalURL=this.responseURL||url;if(this.status>=200&&this.status<300&&(hubURL(finalURL,method)||selectedURL(finalURL,method))){
          const value=this.responseType==='json'?this.response:JSON.parse(this.responseText);ingest(value,finalURL,this.status);
        }}catch{}},{once:true});
      }return result;};}catch{}
  }
  observeHub();
  let pocketLocalSend=null,pocketLocalSent=null,pocketSceneSent=null;
  const pocketNativeSend=WebSocket.prototype.send;
  WebSocket.prototype.send=function(data){
    let result=null;
    try{result=pocketLocalSend?.(data)||null;}catch{
      // An unexpected local adapter error must not interfere with native
      // traffic; staged data remains available for user recovery.
      result=null;
    }
    if(result?.blocked)return;
    const open=this.readyState===1;
    const sent=result?.wire?Reflect.apply(pocketNativeSend,this,[result.wire]):Reflect.apply(pocketNativeSend,this,arguments);
    if(open){try{pocketSceneSent?.(data);}catch{}if(result?.room)try{pocketLocalSent?.(result.room);}catch{}}
    return sent;
  };
  async function boot(){
  if (document.getElementById('pocket-ooc-host')) return;
  const KEY = 'crack.pocket.ooc.v1', POS = KEY + '.pos', PREF=KEY+'.pref', SIZE=KEY+'.size';
  const VERSION='0.1.8', UPDATE_URL='https://raw.githubusercontent.com/qwerty1816/-OOC/main/pocket-ooc.user.js';
  const ICON_SIZE=34, DEFAULT_SIZE={w:320,h:390};
  let panelSize={...DEFAULT_SIZE};try{const p=JSON.parse(localStorage.getItem(SIZE)||'null');if(p&&Number.isFinite(p.w)&&Number.isFinite(p.h)&&p.w>0&&p.h>0)panelSize={w:Math.min(8192,p.w),h:Math.min(8192,p.h)};}catch{}
  let prefs={float:true,tab:true};try{const p=JSON.parse(localStorage.getItem(PREF)||'null');if(p&&typeof p.float==='boolean'&&typeof p.tab==='boolean'&&(p.float||p.tab))prefs=p;}catch{}
  // A one-time Pocket preference, independent of Scene Controller settings.
  // Old installs keep their previous automatic behavior until a choice is made.
  let sceneIntroOffered=false,sceneIntroTimer=0,sceneIntroAutoAttempted=false;
  const POP = '[data-slash-command-suggestion-popup]';
  const ACTION = '[data-slash-command-row-actions="true"]';
  const EXCLUDED = '[data-message-group-id],[role="dialog"],.wrtn-markdown,#pocket-ooc-host';
  const SELECTOR = '.__chat_input_textarea[contenteditable=true],.tiptap.ProseMirror[contenteditable=true],[contenteditable=true][data-placeholder*=메시지],textarea[placeholder*=메시지]';
  const room = () => location.pathname.match(/\/(?:episodes|chats|c)\/([a-f0-9]{24})(?:\/|$)/i)?.[1] || '';
  const visible = e => !!e?.isConnected && !!e.getClientRects().length;
  const uid = () => globalThis.crypto?.randomUUID?.() || Date.now().toString(36)+'-'+Math.random().toString(36).slice(2);
  const clean = x => typeof x === 'string' ? x : '';
  // Match the original editor/storage limit: include spaces and line breaks.
  const originalCount=item=>clean(item?.text).length;
  const countLabel=item=>originalCount(item).toLocaleString('ko-KR')+'자';
  const el = (tag, text, cls) => { const e=document.createElement(tag); if(text!==undefined)e.textContent=text; if(cls)e.className=cls; return e; };
  const btn = (text, cb, cls) => {const b=el('button',text,cls);b.type='button';b.addEventListener('click',cb);return b;};
  let pendingPreview=null, hiddenNative=[], editReturn=null, scrollCleanup=null;
  let inlinePopup=null,inlineTabs=null,inlineChain=[],inlineFitKey='';
  // Normal archives keep their original LocalStorage format and location.
  // Only a failed quota-limited write may activate the dedicated fallback.
  // A tiny non-array marker deliberately makes older builds read-only.
  const ARCHIVE_DB='crack.pocket.ooc.fallback.v1', ARCHIVE_STORE='archive', ARCHIVE_ID='items', ARCHIVE_MARK='0';
  let storageOK=false,state=[],scope='all',search='',category='',favorite=false,sort='recent',editing=null,currentRoot=null,mode='float',lastRoom=room(),menuSource=null;
  let storageProblem='',archiveQueue=Promise.resolve(),archiveChannel=null;
  const archiveError=(name,message)=>Object.assign(new Error(message),{name});
  function validArchive(data){
    if(!Array.isArray(data)||data.some(x=>!x||typeof x.id!=='string'||typeof x.title!=='string'||typeof x.text!=='string')||new Set(data.map(x=>x.id)).size!==data.length)throw archiveError('DataError','Invalid Pocket archive');
    return data;
  }
  function nativeArchive(){
    const raw=localStorage.getItem(KEY);
    return {raw,items:raw===ARCHIVE_MARK?null:raw===null?[]:validArchive(JSON.parse(raw))};
  }
  function fallbackRecord(value){
    if(!value||typeof value.ticket!=='string'||!value.ticket)throw archiveError('DataError','Missing fallback archive');
    validArchive(value.items);return value;
  }
  function quotaFailure(error){return error?.name==='QuotaExceededError'||error?.name==='NS_ERROR_DOM_QUOTA_REACHED'||error?.code===22||error?.code===1014;}
  function openArchive(){
    return new Promise((resolve,reject)=>{
      let request,done=false;
      const finish=(error,db)=>{if(done){db?.close();return;}done=true;clearTimeout(timer);error?reject(error):resolve(db);};
      const timer=setTimeout(()=>finish(archiveError('TimeoutError','Archive open timeout')),4000);
      try{
        request=indexedDB.open(ARCHIVE_DB,1);
        request.onupgradeneeded=()=>{if(!request.result.objectStoreNames.contains(ARCHIVE_STORE))request.result.createObjectStore(ARCHIVE_STORE);};
        request.onblocked=()=>finish(archiveError('InvalidStateError','Archive blocked'));
        request.onerror=()=>finish(request.error||archiveError('UnknownError','Archive open failed'));
        request.onsuccess=()=>finish(null,request.result);
      }catch(error){finish(error);}
    });
  }
  function archiveTransaction(db,write,action){
    return new Promise((resolve,reject)=>{
      let tx,result,failure,timer;
      try{
        tx=db.transaction(ARCHIVE_STORE,write?'readwrite':'readonly');
        const store=tx.objectStore(ARCHIVE_STORE),request=store.get(ARCHIVE_ID);
        tx.oncomplete=()=>{clearTimeout(timer);resolve(result);};
        tx.onabort=()=>{clearTimeout(timer);reject(failure||tx.error||archiveError('AbortError','Archive transaction aborted'));};
        timer=setTimeout(()=>{failure=archiveError('TimeoutError','Archive transaction timeout');try{tx.abort();}catch{/* already completed; wait for completion event */}},8000);
        request.onsuccess=()=>{
          try{result=action(request.result,store);}
          catch(error){failure=error;try{tx.abort();}catch{clearTimeout(timer);reject(error);}}
        };
      }catch(error){clearTimeout(timer);try{tx?.abort();}catch{}reject(error);}
    });
  }
  function serializeArchive(action){
    // Serialize same-tab actions; when available also coordinate updated tabs.
    // Older builds see the non-array marker and refuse to overwrite it.
    const run=async()=>{
      // Some userscript/browser contexts expose Web Locks but deny access.
      // Do not disable ordinary LocalStorage on those devices; only bypass
      // the optional lock if its callback was never entered.
      let entered=false;
      try{
        const locks=globalThis.navigator?.locks;
        if(locks&&typeof locks.request==='function')return await locks.request(ARCHIVE_DB,()=>{entered=true;return action();});
      }catch(error){
        if(entered||!['SecurityError','NotAllowedError','NotSupportedError','TypeError'].includes(error?.name))throw error;
      }
      return action();
    };
    const result=archiveQueue.then(run,run);
    archiveQueue=result.catch(()=>{});
    return result;
  }
  function storageMessage(error){
    if(quotaFailure(error))return '브라우저 저장 공간이 부족해요.';
    if(error?.name==='ConflictError')return '다른 탭에서 보관함이 변경됐어요. 다시 시도해 주세요.';
    if(error?.name==='DataError'||error?.name==='SyntaxError')return '보관함 데이터를 확인할 수 없어요. 기존 데이터는 덮어쓰지 않아요.';
    if(error?.name==='SecurityError'||error?.name==='NotAllowedError')return '브라우저가 저장소 접근을 제한하고 있어요.';
    return '브라우저 저장소 연결에 실패했어요. 잠시 후 다시 시도해 주세요.';
  }
  function accepted(items){state=items;storageOK=true;storageProblem='';}
  function announceArchive(){try{archiveChannel?.postMessage('changed');}catch{}}
  async function readFallback(){
    const db=await openArchive();
    try{return await archiveTransaction(db,false,value=>fallbackRecord(value).items);}
    finally{db.close();}
  }
  async function saveFallback(db,change){
    return archiveTransaction(db,true,(value,store)=>{
      if(localStorage.getItem(KEY)!==ARCHIVE_MARK)throw archiveError('ConflictError','Fallback marker changed');
      const current=fallbackRecord(value),outcome=change(current.items);
      const items=validArchive(outcome.items);
      if(outcome.write!==false)store.put({ticket:current.ticket,items},ARCHIVE_ID);
      return {...outcome,items};
    });
  }
  async function activateFallback(original,change){
    const db=await openArchive();
    try{
      // The native write threw and was atomic: retain its exact original value
      // until the new complete archive is durably committed in IndexedDB.
      const prepared=await archiveTransaction(db,true,(value,store)=>{
        const current=nativeArchive();
        if(current.raw===ARCHIVE_MARK)return {alreadyActive:true};
        if(current.raw!==original.raw)throw archiveError('ConflictError','Native archive changed');
        const outcome=change(current.items),items=validArchive(outcome.items);
        if(outcome.write===false)return {noWrite:true,outcome:{...outcome,items}};
        const ticket=uid();
        store.put({ticket,items},ARCHIVE_ID);
        return {ticket,outcome:{...outcome,items}};
      });
      if(prepared.alreadyActive)return await saveFallback(db,change);
      if(prepared.noWrite)return prepared.outcome;
      // A second serialized transaction verifies the committed data before
      // replacing only Pocket's original key with the one-character marker.
      // An interrupted/failed switch leaves native data authoritative.
      return await archiveTransaction(db,true,value=>{
        const candidate=fallbackRecord(value);
        if(candidate.ticket!==prepared.ticket||JSON.stringify(candidate.items)!==JSON.stringify(prepared.outcome.items))throw archiveError('ConflictError','Fallback staging changed');
        const raw=localStorage.getItem(KEY);
        if(raw!==original.raw)throw archiveError('ConflictError','Native archive changed before switch');
        localStorage.setItem(KEY,ARCHIVE_MARK);
        if(localStorage.getItem(KEY)!==ARCHIVE_MARK)throw archiveError('ConflictError','Fallback marker not recorded');
        return {...prepared.outcome,activated:true};
      });
    }finally{db.close();}
  }
  function load(){
    return serializeArchive(async()=>{
      const current=nativeArchive();
      // No IndexedDB open or migration for an ordinary valid archive.
      const items=current.raw===ARCHIVE_MARK?await readFallback():current.items;
      accepted(items);return true;
    }).catch(error=>{storageOK=false;storageProblem=storageMessage(error);return false;});
  }
  function commit(change){
    return serializeArchive(async()=>{
      let current,db,result;
      try{
        current=nativeArchive();
        if(current.raw===ARCHIVE_MARK){
          db=await openArchive();
          result=await saveFallback(db,change);
        }else{
          // Same synchronous read/modify/write path as the existing release.
          accepted(current.items);
          const outcome=change(current.items),items=validArchive(outcome.items);
          if(outcome.write===false)return {...outcome,items};
          const encoded=JSON.stringify(items);
          try{
            if(localStorage.getItem(KEY)!==current.raw)throw archiveError('ConflictError','Native archive changed');
            localStorage.setItem(KEY,encoded);
            result={...outcome,items};
          }catch(error){
            if(!quotaFailure(error))throw error;
            result=await activateFallback(current,change);
          }
        }
        accepted(result.items);
        if(result.write!==false)announceArchive();
        if(result.activated)toast('저장 공간 부족으로 보조 저장소를 사용해요. 기존 OOC도 함께 보존했어요.');
        return result;
      }finally{db?.close();}
    }).catch(error=>{
      // A failed write must never report success or replace the editor draft.
      // Keep the previously displayed list; reload on the next interaction.
      storageProblem=storageMessage(error);
      notice(storageProblem+' 기존 보관함은 보호하고 있어요.');toast(storageProblem+'\n저장되지 않은 내용은 다시 저장해 주세요.');
      return null;
    });
  }
  await load();
  // Portable, local-only OOC archive. No chat logs, site settings or credentials.
  // Restoration always merges into the current authoritative archive.
  const BACKUP_FORMAT='pocket-ooc-backup', BACKUP_SCHEMA=1, BACKUP_MAX_BYTES=32*1024*1024;
  const backupOwn=(o,k)=>Object.prototype.hasOwnProperty.call(o,k);
  function backupRecord(value,index){
    const bad=()=>{throw new Error('백업의 '+(index+1)+'번째 OOC 형식이 올바르지 않아요.');};
    if(!value||typeof value!=='object'||Array.isArray(value))bad();
    if(typeof value.id!=='string'||!value.id.trim()||typeof value.title!=='string'||!value.title.trim()||typeof value.text!=='string'||!value.text.trim()||value.text.length>2000)bad();
    // Explicit fields avoid introducing arbitrary properties, including prototypes.
    const item={id:value.id,title:value.title,text:value.text};
    for(const key of ['description','author','sourceId','room','category','scene']){
      if(!backupOwn(value,key))continue;
      if(typeof value[key]!=='string'&&value[key]!==null)bad();
      item[key]=value[key];
    }
    if(backupOwn(value,'favorite')){if(typeof value.favorite!=='boolean')bad();item.favorite=value.favorite;}
    for(const key of ['created','updated']){
      if(!backupOwn(value,key))continue;
      if(typeof value[key]!=='number'||!Number.isFinite(value[key])||value[key]<0)bad();
      item[key]=value[key];
    }
    if(backupOwn(value,'nativeOriginal')){
      const original=value.nativeOriginal;
      if(original===null)item.nativeOriginal=null;
      else{
        if(!original||typeof original!=='object'||Array.isArray(original)||typeof original.text!=='string'||!original.text.trim()||original.text.length>2000)bad();
        item.nativeOriginal={text:original.text};
      }
    }
    return item;
  }
  function backupItems(values){
    if(!Array.isArray(values))throw new Error('올바른 포켓OOC 백업 파일이 아니에요.');
    const checked=values.map(backupRecord),ids=new Set();
    for(const item of checked){if(ids.has(item.id))throw new Error('백업 파일에 중복된 기록 ID가 있어요. 복원하지 않았어요.');ids.add(item.id);}
    return checked;
  }
  function makeBackup(values,now=new Date()){
    const payload={format:BACKUP_FORMAT,schema:BACKUP_SCHEMA,exportedAt:now.toISOString(),items:backupItems(values)};
    const text=JSON.stringify(payload);
    if(new Blob([text]).size>BACKUP_MAX_BYTES)throw new Error('백업 파일이 32MB를 넘어 저장하지 못했어요.');
    return {text,name:'pocket-ooc-backup-'+now.toISOString().slice(0,19).replace(/[:T]/g,'-')+'.json',count:payload.items.length};
  }
  function parseBackup(text){
    if(typeof text!=='string'||new Blob([text]).size>BACKUP_MAX_BYTES)throw new Error('32MB 이내의 백업 파일을 선택해 주세요.');
    let data;try{data=JSON.parse(text.replace(/^\uFEFF/,''));}catch{throw new Error('파일을 읽지 못했어요. 포켓OOC 백업 JSON 파일인지 확인해 주세요.');}
    if(!data||data.format!==BACKUP_FORMAT||data.schema!==BACKUP_SCHEMA)throw new Error('지원하지 않는 포켓OOC 백업 파일이에요.');
    return backupItems(data.items);
  }
  const backupString=v=>typeof v==='string'?v:'';
  const backupScope=v=>backupString(v.room);
  function backupContentKey(v){
    // Identical content in distinct rooms is NOT a duplicate. Nor are
    // different local OOCs that happen to share a title.
    const title=backupString(v.title).trim().replace(/^[/!]\s*/,'').normalize('NFC');
    return JSON.stringify([backupScope(v),backupString(v.sourceId),title,backupString(v.text),backupString(v.description),backupString(v.author)]);
  }
  function mergeBackup(current,incoming){
    // Existing IDs always win, even if the backup is older or edited.
    // Match equivalent content only against existing records, one-for-one.
    // This preserves distinct IDs/intentional duplicate copies in a backup
    // when restoring into an empty archive, without multiplying them on retry.
    const existingIds=new Set(current.map(item=>item.id));
    const retainedIds=new Set(incoming.map(item=>item.id));
    const equivalents=new Map();
    for(const item of current){
      if(retainedIds.has(item.id))continue;
      const key=backupContentKey(item);
      equivalents.set(key,(equivalents.get(key)||0)+1);
    }
    const added=[];let skipped=0;
    for(const item of incoming){
      if(existingIds.has(item.id)){skipped++;continue;}
      const key=backupContentKey(item),n=equivalents.get(key)||0;
      if(n){equivalents.set(key,n-1);skipped++;continue;}
      added.push(item);
    }
    return {items:added.length?[...current,...added]:current,write:!!added.length,added:added.length,skipped};
  }
  const css = `
.scene-choice-overlay{position:absolute;inset:0;z-index:6;display:flex;align-items:center;justify-content:center;padding:8px;background:#60394755;overflow:auto;overscroll-behavior:contain}
.scene-choice-card{display:flex;flex-direction:column;gap:6px;width:min(280px,100%);max-height:100%;overflow:auto;padding:12px;border-radius:16px;background:#fff8fa;border:1px solid #e9bdcc;box-shadow:0 5px 20px #60394725}
.scene-link-card{display:flex;flex-direction:column;gap:8px;margin:8px 0 12px;padding:12px;border:1px solid #efd0dc;border-radius:13px;background:#fff}
.scene-link-card strong{font-size:14px}.scene-link-card p{margin:0;font-size:12px;color:#98687a;overflow-wrap:anywhere}
.scene-link-status{border-radius:9px;background:#f9e4eb;padding:8px 9px;color:#754354;font-weight:600;font-size:12px}
.scene-link-status[data-ready="true"]{background:#f1e5f5;color:#80518e}
.scene-link-actions{display:flex;gap:6px;flex-wrap:wrap}.scene-link-actions button{flex:1 1 100px;min-height:34px;font-size:13px;padding:7px 8px}
.scene-link-card .scene-link-toggle{display:flex;align-items:center;justify-content:space-between;gap:8px;color:#754354;font-size:13px}
.scene-link-toggle input{width:18px;height:18px;flex:0 0 18px;accent-color:#b46383}
.scene-choice-card strong{font-size:14px;line-height:1.2}.scene-choice-card p{margin:0;overflow-wrap:anywhere}.scene-choice-card small{font-size:11px;color:#98687a;line-height:1.2}.scene-choice-card button{min-height:34px;width:100%;font-size:13px;padding:5px 8px}.scene-choice-card .scene-choice-cancel{background:transparent;border-color:transparent;min-height:28px}

:host{font-family:-apple-system,BlinkMacSystemFont,"Noto Sans KR",sans-serif;color:#603947;font-size:14px;line-height:1.45;box-sizing:border-box}
*,*:before,*:after{box-sizing:border-box}[hidden]{display:none!important}
button,input,textarea,select{font:inherit}button{cursor:pointer;touch-action:manipulation}
.launch{position:fixed;right:15px;bottom:140px;width:34px;height:34px;display:grid;place-items:center;border:0;padding:0;background:transparent;border-radius:50%;color:#E7B6CA;box-shadow:none;z-index:2147482001;touch-action:none;font-size:20px;pointer-events:auto;min-height:34px}
.launch .pocket-version-dot{position:absolute;top:1px;right:1px;width:8px;height:8px;background:#f26e9c;border:1px solid #fff;border-radius:50%;pointer-events:none}
.launch:hover,.launch:focus-visible{background:transparent}.launch{width:34px!important;height:34px!important;min-width:34px!important;min-height:34px!important;max-width:34px!important;max-height:34px!important;padding:0!important;border:0!important;}.launch svg{display:block;width:28px!important;height:28px!important;pointer-events:none}
.panel{position:fixed;right:12px;bottom:195px;width:min(320px,calc(100vw - 24px));max-height:min(390px,calc(100dvh - 40px));display:flex;flex-direction:column;overflow:hidden;background:#fff8fa;color:#603947;border:1px solid #e9bdcc;box-shadow:0 12px 42px #501e3738;border-radius:20px;z-index:2147483646;pointer-events:auto}
.panel:not(.inline) .body{flex:1}.panel:not(.inline) .head{flex-shrink:0}.panel:not(.inline) .status{flex-shrink:0;max-height:52px;overflow:auto}
.resize-grip{position:absolute;top:0;left:0;width:24px;height:24px;padding:0;min-height:0;display:flex;align-items:flex-start;justify-content:flex-start;background:transparent!important;border:0!important;border-radius:0;cursor:nwse-resize;touch-action:none;z-index:2;color:#b46383}
.resize-grip:before{content:"";display:block;width:13px;height:13px;margin:5px;border-top:2px solid currentColor;border-left:2px solid currentColor;border-radius:4px 0 0 0;pointer-events:none}

.import-action{position:fixed;display:block;z-index:2147483647;pointer-events:auto;touch-action:none;padding:6px 9px;min-height:0;white-space:nowrap;text-align:left;overflow:hidden;border:0!important;border-radius:0!important;background:transparent!important;color:inherit;font-size:13px;font-weight:500;box-shadow:none!important}.import-action:hover,.import-action:focus-visible{background:transparent!important;text-decoration:underline;text-underline-offset:3px}
.panel.inline{position:relative;inset:auto;width:100%;max-height:min(270px,var(--pocket-inline-panel-limit,48dvh));min-height:0;flex:0 1 auto;box-shadow:none;border-radius:0;z-index:auto}.panel.inline .head{padding:6px 10px}.panel.inline .body{padding:8px}.panel.inline .head strong{font-size:14px}
.head{display:flex;align-items:center;padding:15px 14px 12px;gap:9px;background:#f9e4eb;border-bottom:1px solid #efd0dc}.head strong{font-size:15px;flex:1}.panel:not(.inline) .head{padding-left:22px}.panel[data-narrow] .head{gap:5px;flex-wrap:wrap;padding:12px 8px 8px 20px}.panel[data-narrow] .head strong{font-size:13px;min-width:58px}.panel[data-narrow] .head button{padding:4px 6px;font-size:12px;min-height:28px}.panel[data-narrow] .head small{font-size:10px}.panel[data-narrow] .body{padding:8px}.head small{color:#96677a;font-size:11px}
.body{overflow:auto;overscroll-behavior:contain;padding:12px;min-height:0}.row{display:flex;gap:6px;align-items:center;flex-wrap:wrap}.row>*{min-width:0}
button{border:1px solid #e7c1ce;border-radius:10px;padding:7px 10px;background:#fff;color:#754354;min-height:34px}button:hover,button:focus-visible{background:#f9e5ec}button.active,button.primary{background:#b46383;color:white;border-color:#b46383}button:disabled{opacity:.45;cursor:default}
input,select,textarea{background:white;color:#603947;border:1px solid #e9c5d2;border-radius:10px;padding:9px;width:100%;outline-color:#b46383;min-width:0}textarea{resize:vertical;min-height:130px;white-space:pre-wrap}
.search{margin-bottom:9px}.filters{margin:8px 0}.filters select{flex:1;width:auto}.card{background:white;border:1px solid #efd6df;border-radius:13px;padding:11px;margin:8px 0}.card h3{margin:0;font-size:14px;overflow-wrap:anywhere;flex:1}.desc{color:#986e7d;font-size:12px;white-space:pre-wrap;overflow-wrap:anywhere;margin:5px 0}.preview{white-space:pre-wrap;overflow-wrap:anywhere;max-height:140px;overflow:auto;padding:9px;background:#fff0f5;border-radius:9px;font-size:12px;margin:8px 0}.empty{padding:18px 6px;text-align:center;color:#906b78}.status{min-height:0;color:#9b3f63;font-size:12px;white-space:pre-wrap;padding:0 13px 7px}.status:empty{display:none}.toast{position:fixed;right:12px;bottom:90px;max-width:min(300px,calc(100vw - 24px));padding:10px 13px;background:#3E2C38;color:#F9E4EB;border:1px solid #B4819C;border-radius:10px;box-shadow:0 4px 14px #0004;z-index:2147483647;pointer-events:none;white-space:pre-wrap;font-size:12px}.field{display:block;font-weight:600;margin:8px 0 4px}.hint{font-size:12px;font-weight:400;color:#8b6170;margin:5px 0}.foot{display:flex;gap:7px;margin-top:9px}.foot button{flex:1}.count{text-align:right;font-size:11px;color:#96677a}.fav{color:#a3486b}.danger{color:#a02f49}

.panel.inline.compact{max-height:min(300px,var(--pocket-inline-panel-limit,50dvh))}
.panel.inline .head,.panel.inline .status{flex-shrink:0}.panel.inline .body{flex:1;min-height:0;overflow-y:auto;overscroll-behavior:contain}
.panel.inline.compact .head{padding:5px 6px;gap:4px;flex:0 0 auto;flex-wrap:nowrap}
.panel.inline.compact .compact-search{height:32px;min-height:32px;margin:0;padding:4px 7px;border-radius:8px;font-size:13px;flex:1;width:0;min-width:64px}
.panel.inline.compact .head button{padding:3px 7px;min-height:32px;border-radius:7px;font-size:12px;flex:none;white-space:nowrap}
.panel.inline.compact .body{padding:3px 7px;min-height:0;flex:1;overflow-y:auto;overscroll-behavior:contain;-webkit-overflow-scrolling:touch}
.compact-drawer{padding:4px 0 6px;border-bottom:1px solid #efd0dc}.compact-scopes{gap:4px}.compact-selects{gap:4px;margin-top:4px;flex-wrap:nowrap}
.compact-drawer button,.compact-actions button{min-height:29px;padding:3px 7px;border-radius:7px;font-size:12px}.compact-selects select{padding:4px 6px;font-size:12px;flex:1;width:0;min-width:0;border-radius:7px}
.compact-list{padding:0}.compact-card{padding:5px 1px;border-bottom:1px solid #efd6df}.compact-card:last-child{border-bottom:0}
.compact-line{display:flex;align-items:center;gap:4px;min-height:34px}.compact-main{min-width:0;flex:1}.compact-main h3{line-height:1.3;font-size:14px;margin:0;overflow:hidden;white-space:nowrap;text-overflow:ellipsis}
.compact-title-row{display:flex;gap:5px;align-items:baseline;min-width:0}
.compact-title-row h3{flex:1;min-width:0}
.compact-length{flex:none;font-size:10px;line-height:1.15;font-weight:500;white-space:nowrap;color:#98687a;font-variant-numeric:tabular-nums}
.pocket-backup{display:flex;flex-direction:column;gap:9px}.backup-card{display:flex;flex-direction:column;gap:7px;background:#fff;border:1px solid #efd0dc;border-radius:12px;padding:11px}.backup-card strong{font-size:14px;color:#754354}.backup-card p{margin:0;font-size:12px;color:#754354;line-height:1.5;overflow-wrap:anywhere}.backup-title{display:flex;align-items:center;justify-content:space-between;gap:6px}.backup-title .backup-refresh{font-size:11px;min-height:27px;padding:3px 7px}.backup-actions{display:flex;gap:6px;flex-wrap:wrap}.backup-actions button{flex:1 1 90px;font-size:12px}.backup-card .backup-count{font-weight:600;color:#a25473;background:#f9e4eb;padding:7px;border-radius:8px}.backup-preview{display:flex;flex-direction:column;gap:7px;border:1px solid #efd0dc;background:#fff8fa;border-radius:10px;padding:9px}.backup-card .backup-filename{font-weight:600;overflow-wrap:anywhere}.backup-card .backup-status:empty{display:none}.backup-card .backup-status{color:#98687a}.backup-private{font-size:11px;color:#98687a;line-height:1.55;margin:0 2px;overflow-wrap:anywhere}
.guide-entry{margin-bottom:9px;width:100%;text-align:left;font-weight:600;color:#754354;background:#f9e4eb}
.pocket-guide{display:flex;flex-direction:column;gap:9px}
.guide-section{background:#fff;border:1px solid #efd0dc;border-radius:12px;padding:10px}
.guide-section h3{font-size:13px;color:#754354;margin:0 0 5px}
.guide-section p{margin:4px 0;color:#603947;font-size:12px;line-height:1.55;overflow-wrap:anywhere}
.guide-credit{margin:3px 0 6px;text-align:center;font-size:12px;color:#98687a}
.guide-section .guide-note{font-size:11px;color:#98687a;background:#fff3f7;border-radius:8px;padding:7px;margin-top:7px}
.compact-desc{font-size:11px;color:#986e7d;line-height:1.35;margin:2px 0 0;overflow:hidden;display:-webkit-box;-webkit-box-orient:vertical;-webkit-line-clamp:2;overflow-wrap:anywhere;white-space:normal}
.compact-meta{font-size:10px;color:#986e7d;line-height:1.25;margin:2px 0 0;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.compact-line button{flex:none;padding:3px 7px;border-radius:7px;min-height:31px;font-size:12px}.compact-line .compact-heart,.compact-line .compact-more{background:transparent;border:0;padding:4px;min-width:27px;font-size:16px}
.compact-details{padding:4px 0 2px}.compact-details .desc{margin:2px 0 5px;font-size:11px}.compact-details .preview{margin:5px 0;max-height:125px}.compact .empty{padding:13px 5px}.compact .status{padding:3px 7px;font-size:11px}

/* Standalone editor: not constrained by the native suggestion popup.
   Only the body scrolls; the actual visible viewport controls its geometry. */
.editor-scrim{position:fixed;inset:0;background:#160d14a6;z-index:2147483645;pointer-events:auto;touch-action:none}
.panel.editor{position:fixed;right:auto;bottom:auto;max-width:none;max-height:none;border-radius:16px;overscroll-behavior:contain}
.panel.editor .head{padding:9px 12px;min-height:43px;gap:7px;flex:0 0 auto}
.panel.editor .head strong{font-size:15px}.panel.editor .head small{font-size:11px}
.panel.editor .body{flex:1 1 0;min-height:0;padding:7px 12px 10px;overflow:auto;-webkit-overflow-scrolling:touch;overscroll-behavior:contain}
.panel.editor .field{font-size:13px;margin:5px 0 7px}
.panel.editor input,.panel.editor select,.panel.editor textarea{font-size:16px;line-height:1.4;padding:7px 9px;margin-top:3px;scroll-margin:8px}
.panel.editor textarea{display:block;height:var(--edit-text-height,230px);min-height:100px;max-height:none;resize:vertical;overscroll-behavior:contain}
.panel.editor .count{margin-top:-4px;margin-bottom:7px}
.editor-options{border:1px solid #efd6df;border-radius:10px;padding:7px 9px;background:#fffafd;margin:8px 0}.panel.editor .editor-desc-hint{font-size:11px;margin:-4px 0 6px;color:#98687a}
.editor-options summary{font-size:12px;color:#8b6170;cursor:pointer;padding:3px 0;touch-action:manipulation}
.panel.editor .foot{flex:0 0 auto;margin:0;padding:8px 12px;background:#f9e4eb;border-top:1px solid #efd0dc}
.panel.editor .foot button{min-height:36px;padding:5px 10px}
.panel.editor .status{padding:3px 12px;max-height:48px;overflow:auto}.panel.editor .status:empty{display:none}
/* Pocket's own controls use the rose palette, not the OS select popup. */
:host{color-scheme:light;scrollbar-color:#c5839e #f9e5ec;scrollbar-width:thin}
.panel input::placeholder,.panel textarea::placeholder{color:#b68b9c;opacity:1}
.panel input[type=checkbox]{accent-color:#b46383}
.panel :is(.preview,textarea,.status,.category-strip){scrollbar-color:#c5839e #f9e5ec;scrollbar-width:thin}
.panel :is(.preview,textarea,.status,.category-strip)::-webkit-scrollbar{width:5px;height:5px}
.panel :is(.preview,textarea,.status,.category-strip)::-webkit-scrollbar-thumb{background:#c5839e;border-radius:10px}
.panel :is(.preview,textarea,.status,.category-strip)::-webkit-scrollbar-track{background:#f9e5ec;border-radius:10px}
.panel .body{scrollbar-width:none}.panel .body::-webkit-scrollbar{display:none;width:0}
.rose-scroll{position:absolute;right:2px;width:8px;pointer-events:none;z-index:3;touch-action:none}
.rose-scroll:before{content:"";position:absolute;inset:0 auto 0 2px;width:4px;border-radius:5px;background:#f2d9e4}
.rose-scroll-thumb{position:absolute;right:0;width:8px;pointer-events:auto;cursor:ns-resize;touch-action:none}
.rose-scroll-thumb:before{content:"";position:absolute;inset:0 auto 0 2px;width:4px;border-radius:5px;background:#bd7795}
.category-strip{display:flex;align-items:center;gap:5px;overflow-x:auto;overflow-y:hidden;max-width:100%;min-width:0;white-space:nowrap;padding:3px 0 5px;scrollbar-width:none;scroll-behavior:auto;-webkit-overflow-scrolling:touch;overscroll-behavior-x:contain}
.category-strip::-webkit-scrollbar{display:none;height:0}
.category-strip button{flex:none;font-size:12px;line-height:1.25;min-height:29px;padding:5px 9px;border-radius:15px;background:#fff5f8;border:1px solid #efd0dc;color:#91516b;max-width:230px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.category-strip button.active{background:#b46383;color:white;border-color:#b46383}
.category-block{margin:5px 0 0}.compact .category-block{margin:0}.compact .category-strip{padding:3px 0}
.compact .category-strip button{min-height:26px;font-size:11px;padding:3px 8px}
.category-copy{font-size:11px;color:#a2647d;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.rose-choice{position:relative;min-width:0;flex:1}.rose-choice-toggle{display:flex;align-items:center;justify-content:space-between;gap:7px;width:100%;text-align:left}
.rose-choice-toggle span:first-child{min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}.rose-chevron{width:7px;height:7px;flex:none;display:block;border-right:1.7px solid #b46383;border-bottom:1.7px solid #b46383;transform:rotate(45deg);margin:0 3px 3px}
.rose-choice-toggle[aria-expanded=true] .rose-chevron{transform:rotate(225deg);margin-top:4px}
.rose-options{border:1px solid #ebc4d3;border-radius:9px;padding:3px;margin-top:4px;background:#fff0f5;display:flex;flex-direction:column;gap:2px}
.rose-options button{width:100%;margin:0;padding:6px 8px;border:0;border-radius:6px;text-align:left;min-height:29px;background:transparent;color:#754354;font-size:12px}
.rose-options button.active{background:#b46383;color:white}.rose-options button:disabled{opacity:.45}
.filters .rose-choice{flex:1}.compact-selects .rose-choice{flex:1}.compact-selects .rose-choice-toggle{font-size:12px;padding:4px 7px;min-height:30px}
.panel.editor .rose-choice{margin-top:4px}.panel.editor .rose-choice-toggle{font-size:14px;min-height:34px}.panel.editor .rose-options button{font-size:14px}
.rose-gear{display:grid;place-items:center;color:#b46383!important}.rose-gear svg{display:block;width:16px;height:16px;fill:none;stroke:currentColor;stroke-width:1.8;stroke-linecap:round;stroke-linejoin:round}
.panel .foot{align-items:stretch}
/* Floating library shares the slim row list with the inline shortcut tab.
   The toolbar is a non-scrolling sibling of the list, not part of it. */
.panel.float-list .head{flex:0 0 auto;padding:9px 10px 8px 22px;gap:6px}
.panel.float-list .head strong{font-size:14px}.panel.float-list .head button{min-height:29px;padding:4px 7px;font-size:12px;border-radius:8px}
.float-tools{flex:0 0 auto;min-width:0;max-height:55%;overflow-y:auto;overscroll-behavior:contain;padding:5px 8px 4px;background:#fff8fa;border-bottom:1px solid #efd6df;scrollbar-color:#c5839e #f9e5ec;scrollbar-width:thin}
.float-tools::-webkit-scrollbar{width:4px}.float-tools::-webkit-scrollbar-thumb{background:#c5839e;border-radius:5px}
.float-search-row{display:flex;align-items:center;gap:4px;min-width:0}
.float-search-row .compact-search{flex:1;min-width:0;width:0;margin:0;padding:5px 7px;height:32px;font-size:13px;border-radius:8px}
.float-search-row button{flex:none;white-space:nowrap;min-height:32px;padding:4px 7px;border-radius:8px;font-size:12px}
.float-tools .category-block{margin:2px 0 0}.float-tools .category-strip{padding:3px 0}
.float-tools .category-strip button{font-size:11px;min-height:26px;padding:4px 8px}
.float-tools .compact-drawer{border:0;padding:4px 0 1px}
.compact-drawer .filter-sheet{background:#fff0f5;border:1px solid #efd0dc;border-radius:10px;padding:6px;display:flex;flex-direction:column;gap:5px;min-width:0}
.filter-sheet .compact-selects{margin:0}.filter-sheet .compact-scopes{flex-wrap:nowrap}
.filter-sheet .compact-scopes button{flex:1;min-width:0;white-space:nowrap}
.filter-sheet .filter-divider{height:1px;background:#efd6df;margin:0}
.filter-category-row{display:flex;align-items:center;gap:5px;min-width:0}
.filter-category-fixed{display:flex;align-items:center;flex:none;gap:4px;white-space:nowrap}
.filter-category-row .category-strip{flex:1;min-width:0;padding:2px 0}
.filter-category-fixed button,.filter-category-row .category-strip button{font-size:11px;line-height:1.2;min-height:29px;padding:4px 7px;border-radius:15px;white-space:nowrap}
.filter-category-row .category-strip button{max-width:180px}
.filter-icon-button{position:relative;display:grid;place-items:center;min-width:32px;flex:none}
.filter-icon{display:grid;gap:4px;width:16px;color:inherit;pointer-events:none}
.filter-icon i{height:1.5px;width:16px;background:currentColor;display:block;position:relative;border-radius:3px}
.filter-icon i:after{content:"";position:absolute;top:50%;left:3px;transform:translateY(-50%);width:5px;height:5px;border-radius:50%;background:currentColor}
.filter-icon i:nth-child(2):after{left:10px}
.filter-icon-button[data-filter-active="true"]:after{content:"";position:absolute;right:3px;top:3px;width:5px;height:5px;border-radius:50%;background:#fff;border:1px solid #b46383}

.panel.float-list .body{flex:1 1 0;min-height:0;padding:3px 9px;overflow-y:auto;overscroll-behavior:contain;-webkit-overflow-scrolling:touch}
.panel.float-list .compact-card{padding:4px 1px}
.panel.float-list .compact-line{min-height:36px;gap:5px}
.panel.float-list .compact-line button{min-height:34px}
.panel.float-list .compact-desc{font-size:11px;line-height:1.3}
.panel.float-list .compact-line .compact-main{min-width:0}
.panel.float-list[data-narrow] .head{padding:9px 7px 7px 20px}
.panel.float-list[data-narrow] .head strong{min-width:0;font-size:13px}
.panel.float-list[data-narrow] .float-search-row button{padding:4px 5px}
.panel.float-list[data-narrow] .compact-line{gap:2px}
.panel.float-list[data-narrow] .compact-line button{padding:3px 5px}
@media(max-width:480px){.head{padding:12px}.panel.editor{border-radius:13px}}
`;
  const host=el('div');host.id='pocket-ooc-host';host.style.cssText='position:fixed;inset:0;z-index:2147483647;pointer-events:none;';document.documentElement.append(host);
  const shadow=host.attachShadow({mode:'open'});shadow.append(el('style',css));
  const tabStyle=el('style', '[data-pocket-ooc-tab]{background:transparent!important;border:0!important;border-bottom:2px solid transparent!important;border-radius:0!important;box-shadow:none!important;cursor:pointer;white-space:nowrap;flex:none;}[data-pocket-ooc-tab][aria-pressed="true"]{border-bottom-color:currentColor!important;font-weight:600!important;}[data-pocket-ooc-tab]:hover,[data-pocket-ooc-tab]:focus-visible{background:transparent!important;text-decoration:underline;text-underline-offset:3px;}');
  (document.head||document.documentElement).append(tabStyle);
  const fitStyle=el('style',`
    /* The native outer popup must never scroll the Pocket header out of view.
       Only the pink list scrolls while the Pocket tab is active. */
    [data-slash-command-suggestion-popup][data-pocket-inline-open],
    [data-slash-command-suggestion-popup][data-pocket-inline-open] [data-pocket-inline-chain],
    [data-slash-command-suggestion-popup][data-pocket-inline-open] [data-pocket-ooc-panel]{
      display:flex!important;flex-direction:column!important;min-height:0!important;
      height:auto!important;overflow:hidden!important;overflow:clip!important;box-sizing:border-box!important;
      overscroll-behavior:contain;
    }
    [data-slash-command-suggestion-popup][data-pocket-inline-open]{
      max-height:var(--pocket-shortcut-max-height,50dvh)!important;
    }
    [data-slash-command-suggestion-popup][data-pocket-inline-open] [data-pocket-inline-chain]{
      flex:0 1 auto!important;max-height:100%!important;
    }
    [data-slash-command-suggestion-popup][data-pocket-inline-open] [data-pocket-ooc-panel]{
      flex:0 1 auto!important;max-height:var(--pocket-inline-panel-limit,50dvh)!important;
    }
    [data-slash-command-suggestion-popup][data-pocket-inline-open] [role='tablist']{
      flex:0 0 auto!important;min-height:0!important;overflow-x:auto!important;
    }
    [data-slash-command-suggestion-popup][data-pocket-inline-open] [data-pocket-inline-hidden]{display:none!important;}
  `);
  (document.head||document.documentElement).append(fitStyle);

  function styleTab(tab,tabs){
    const native=[...tabs.querySelectorAll('[role="tab"]')];const reference=native.find(t=>t.getAttribute('aria-selected')!=='true')||native[0];
    if(!reference)return;const st=getComputedStyle(reference);
    for(const k of ['color','fontFamily','fontSize','lineHeight','padding','margin'])if(tab.style[k]!==st[k])tab.style[k]=st[k];
  }

  function toggleLauncher(){if(launcherBlocked||!room()||!prefs.float)return;if(currentRoot&&mode==='float')close();else open('float');}
  const launcher=el('button','','launch');launcher.type='button';launcher.setAttribute('aria-label','포켓OOC 열기');
  launcher.innerHTML='<svg viewBox="0 0 84 84" aria-hidden="true" xmlns="http://www.w3.org/2000/svg"><circle cx="42" cy="42" r="39" fill="#3E2C38" stroke="#B4819C" stroke-width="3"/><g fill="none" stroke="#E7B6CA" stroke-width="3.1" stroke-linecap="round" stroke-linejoin="round"><rect x="20" y="24" width="44" height="36" rx="6"/><path d="M35 33 28 51M44 35h12m-12 8h12m-12 8h8"/></g></svg>';
  const versionDot=el('span',undefined,'pocket-version-dot');versionDot.hidden=true;versionDot.setAttribute('aria-hidden','true');launcher.append(versionDot);
  shadow.append(launcher);
  try{const p=JSON.parse(localStorage.getItem(POS)||'null');if(p&&Number.isFinite(p.x)&&Number.isFinite(p.y)){launcher.style.left=Math.max(0,Math.min(innerWidth-ICON_SIZE,p.x))+'px';launcher.style.top=Math.max(0,Math.min(innerHeight-ICON_SIZE,p.y))+'px';launcher.style.right='auto';launcher.style.bottom='auto';}}catch{}
  let drag=null,suppressClick=0;
  launcher.addEventListener('pointerdown',e=>{if(e.button!==0)return;e.stopPropagation();const r=launcher.getBoundingClientRect();drag={id:e.pointerId,x:e.clientX,y:e.clientY,left:r.left,top:r.top,moved:false};try{launcher.setPointerCapture(e.pointerId);}catch{}});
  launcher.addEventListener('pointermove',e=>{if(!drag||drag.id!==e.pointerId)return;const dx=e.clientX-drag.x,dy=e.clientY-drag.y;if(Math.hypot(dx,dy)>6)drag.moved=true;if(!drag.moved)return;e.stopPropagation();launcher.style.left=Math.max(0,Math.min(innerWidth-ICON_SIZE,drag.left+dx))+'px';launcher.style.top=Math.max(0,Math.min(innerHeight-ICON_SIZE,drag.top+dy))+'px';launcher.style.right='auto';launcher.style.bottom='auto';});
  launcher.addEventListener('pointerup',e=>{if(!drag||drag.id!==e.pointerId)return;e.stopPropagation();if(drag.moved){suppressClick=Date.now()+350;const r=launcher.getBoundingClientRect();try{localStorage.setItem(POS,JSON.stringify({x:r.left,y:r.top}));}catch{}}drag=null;});
  launcher.addEventListener('pointercancel',()=>{drag=null;});
  launcher.addEventListener('click',e=>{e.stopPropagation();e.preventDefault();if(Date.now()>suppressClick)toggleLauncher();});
  window.addEventListener('resize',()=>{const r=launcher.getBoundingClientRect();if(!launcher.hidden&&(r.right>innerWidth||r.bottom>innerHeight)){launcher.style.left=Math.max(0,Math.min(innerWidth-ICON_SIZE,r.left))+'px';launcher.style.top=Math.max(0,Math.min(innerHeight-ICON_SIZE,r.top))+'px';launcher.style.right='auto';launcher.style.bottom='auto';}},{passive:true});
  function viewport(){
    const v=window.visualViewport;
    return {w:Math.max(1,v?.width||innerWidth),h:Math.max(1,v?.height||innerHeight),x:v?.offsetLeft||0,y:v?.offsetTop||0};
  }
  function sizeBounds(v=viewport()){
    const maxW=Math.max(1,Math.floor(v.w-24));
    const maxH=Math.max(1,Math.floor(v.h-24));
    return {minW:Math.min(200,maxW),maxW,minH:Math.min(150,maxH),maxH};
  }
  function clampSize(size,b=sizeBounds()){
    return {w:Math.round(Math.max(b.minW,Math.min(b.maxW,size.w))),h:Math.round(Math.max(b.minH,Math.min(b.maxH,size.h)))};
  }
  function editorGeometry(v){
    const margin=v.w<=480?8:16;
    const w=Math.max(1,Math.min(560,Math.floor(v.w-2*margin)));
    const h=Math.max(1,Math.min(670,Math.floor(v.h-2*margin)));
    return {w,h,x:v.x+(v.w-w)/2,y:v.y+(v.h-h)/2,textHeight:Math.max(100,Math.min(340,h-315))};
  }
  function applyPanelSize(){
    const p=currentRoot?.querySelector('.panel:not(.inline)');if(!p)return;
    if(p.classList.contains('editor')){
      const v=viewport(),d=editorGeometry(v),scrim=currentRoot.querySelector('.editor-scrim');
      Object.assign(p.style,{left:d.x+'px',top:d.y+'px',width:d.w+'px',height:d.h+'px',maxWidth:'none',maxHeight:'none',right:'auto',bottom:'auto'});
      p.style.setProperty('--edit-text-height',d.textHeight+'px');
      if(scrim)Object.assign(scrim.style,{left:v.x+'px',top:v.y+'px',width:v.w+'px',height:v.h+'px',right:'auto',bottom:'auto'});
      return;
    }
    const v=viewport(), d=clampSize(panelSize,sizeBounds(v));
    // Keep desktop's original bottom anchor when space permits. A larger panel
    // expands upward first, then toward the bottom; never leave the viewport.
    const bottom=Math.max(12,Math.min(v.w<=480?12:195,v.h-d.h-12));
    p.style.width=d.w+'px';p.style.height=d.h+'px';p.style.maxWidth='none';p.style.maxHeight='none';
    p.style.left=Math.max(v.x,v.x+v.w-d.w-12)+'px';p.style.top=Math.max(v.y,v.y+v.h-d.h-bottom)+'px';p.style.right='auto';p.style.bottom='auto';
    if(d.w<260)p.dataset.narrow='1';else delete p.dataset.narrow;
  }
  function savePanelSize(){try{localStorage.setItem(SIZE,JSON.stringify(panelSize));return true;}catch{notice('창 크기를 저장하지 못했어요.');return false;}}
  function attachResize(panel){
    const grip=el('button','','resize-grip');grip.type='button';grip.setAttribute('aria-label','보관함 크기 조절');grip.title='모서리를 끌어서 크기 조절';
    let g=null;
    grip.addEventListener('pointerdown',e=>{if(e.button!==0)return;e.preventDefault();e.stopPropagation();const r=panel.getBoundingClientRect();g={id:e.pointerId,x:e.clientX,y:e.clientY,w:r.width,h:r.height};try{grip.setPointerCapture(e.pointerId);}catch{}});
    grip.addEventListener('pointermove',e=>{if(!g||g.id!==e.pointerId)return;e.preventDefault();e.stopPropagation();panelSize=clampSize({w:g.w+g.x-e.clientX,h:g.h+g.y-e.clientY});applyPanelSize();});
    function finish(e){if(!g||g.id!==e.pointerId)return;e.stopPropagation();g=null;savePanelSize();}
    grip.addEventListener('pointerup',finish);grip.addEventListener('pointercancel',finish);grip.addEventListener('lostpointercapture',finish);
    grip.addEventListener('keydown',e=>{if(!['ArrowLeft','ArrowRight','ArrowUp','ArrowDown'].includes(e.key))return;e.preventDefault();const d=clampSize(panelSize);const step=e.shiftKey?25:5;panelSize=clampSize({w:d.w+(e.key==='ArrowLeft'?step:e.key==='ArrowRight'?-step:0),h:d.h+(e.key==='ArrowUp'?step:e.key==='ArrowDown'?-step:0)});applyPanelSize();savePanelSize();});
    panel.append(grip);
  }
  window.addEventListener('resize',applyPanelSize,{passive:true});window.visualViewport?.addEventListener('resize',applyPanelSize,{passive:true});window.visualViewport?.addEventListener('scroll',applyPanelSize,{passive:true});
  const toastEl=el('div',undefined,'toast');toastEl.hidden=true;toastEl.setAttribute('role','status');shadow.append(toastEl);let toastTimer;
  function toast(message){clearTimeout(toastTimer);toastEl.style.pointerEvents='none';toastEl.replaceChildren(document.createTextNode(message));toastEl.hidden=false;toastTimer=setTimeout(()=>{toastEl.hidden=true;},4500);}
  function notifySceneMenu(){try{window.__scenePocketCompatV1?.menuChanged?.();}catch{}}
  function resetInlineScroll(){
    for(const n of inlineChain)if(n.scrollTop!==0)n.scrollTop=0;
  }
  function syncInlineLayout(){
    if(!inlinePopup||!inlineTabs||!inlinePopup.contains(inlineTabs))return false;
    let child=inlineTabs;
    for(const parent of inlineChain){
      for(const n of parent.children)if(n!==child&&n!==currentRoot?.host&&!n.hasAttribute('data-pocket-inline-hidden')){
        hiddenNative.push(n);n.setAttribute('data-pocket-inline-hidden','');
      }
      child=parent;
    }
    return true;
  }
  function installInlineLayout(pop,tabs,box){
    if(!pop.contains(tabs))return false;
    inlinePopup=pop;inlineTabs=tabs;
    for(let n=tabs.parentElement;n;n=n.parentElement){
      inlineChain.push(n);
      if(n===pop)break;
      n.setAttribute('data-pocket-inline-chain','');
    }
    pop.setAttribute('data-pocket-inline-open','');
    // Before adding our host, hide just the native siblings, including the
    // native footer. Other tabs are restored when Pocket closes.
    syncInlineLayout();tabs.after(box);resetInlineScroll();
    return true;
  }
  function close(){
    const wasOpen=!!currentRoot||!!inlinePopup;
    scrollCleanup?.();scrollCleanup=null;
    if(currentRoot){currentRoot.host.remove();currentRoot=null;}
    if(inlinePopup){inlinePopup.removeAttribute('data-pocket-inline-open');clearShortcutFit(inlinePopup);}
    for(const n of hiddenNative)n.removeAttribute('data-pocket-inline-hidden');
    for(const n of inlineChain)n.removeAttribute('data-pocket-inline-chain');
    hiddenNative=[];inlineChain=[];inlineFitKey='';inlinePopup=null;inlineTabs=null;
    editing=null;editReturn=null;
    for(const t of document.querySelectorAll('[data-pocket-ooc-tab][aria-pressed="true"]'))t.setAttribute('aria-pressed','false');
    if(wasOpen){notifySceneMenu();queueShortcutFit();}
  }
  function open(where,pop=null,edit=null){
    close();mode=where;editing=edit;if(where==='inline'||where==='float'){compactFiltersOpen=false;compactOpenId=null;}
    const box=el('div');box.dataset.pocketOocPanel='1';
    if(where==='inline'&&pop){const tabs=pop.querySelector('[role="tablist"]');if(!tabs||!installInlineLayout(pop,tabs,box))return;tabs.querySelector('[data-pocket-ooc-tab]')?.setAttribute('aria-pressed','true');}else{shadow.append(box);}
    const r=box.attachShadow({mode:'open'});r.append(el('style',css));currentRoot=r;
    if(where==='inline')r.addEventListener('mousedown',event=>{
      const b=event.composedPath().find(n=>n instanceof Element&&n.matches('button:not(.resize-grip)'));
      const c=composer();if(b&&c&&(document.activeElement===c||c.contains(document.activeElement)))event.preventDefault();
    },true);
    render();notifySceneMenu();queueShortcutFit();
  }
  function notice(t){const p=currentRoot?.querySelector('.status');if(p)p.textContent=t;}
  function composerShell(e){
    return e?.closest('form')||e?.closest('div.flex.flex-col.rounded-lg.border,div.rounded-lg.border.bg-background')||e;
  }
  // Native tabs remain in their original layout. The Pocket tab is the
  // only view we size. A viewport snapshot never depends on popup geometry.
  let shortcutFitRAF=0;
  function clearShortcutFit(pop){
    pop.style.removeProperty('--pocket-shortcut-max-height');
  }
  function fitShortcutPopups(){
    if(mode!=='inline'||!inlinePopup||!currentRoot?.host.isConnected)return;
    if(!inlinePopup.contains(inlineTabs)||!visible(inlinePopup)||inlinePopup.getAttribute('data-state')==='closed'){close();return;}
    if(!syncInlineLayout()){close();return;}
    const v=viewport(),key=Math.round(v.w)+':'+Math.round(v.h);
    if(key===inlineFitKey)return;
    inlineFitKey=key;
    // Use a stable viewport-relative height. Native popup positioning is
    // owned by Crack, not the Pocket script. No translate or scroll writes.
    const tabHeight=Math.ceil(inlineTabs.getBoundingClientRect().height);
    const e=composer(),shell=composerShell(e),anchor=(shell?.contains(inlinePopup)?e:shell)?.getBoundingClientRect();
    const available=anchor&&anchor.top>v.y+tabHeight+56&&anchor.top<v.y+v.h?Math.floor(anchor.top-v.y-12):Math.floor(v.h-12);
    const cap=Math.max(1,Math.min(available,Math.max(tabHeight+56,Math.floor(v.h*.48))));
    const limit=Math.max(1,cap-tabHeight-8)+'px',value=cap+'px';
    if(inlinePopup.style.getPropertyValue('--pocket-shortcut-max-height')!==value)inlinePopup.style.setProperty('--pocket-shortcut-max-height',value);
    if(currentRoot.host.style.getPropertyValue('--pocket-inline-panel-limit')!==limit)currentRoot.host.style.setProperty('--pocket-inline-panel-limit',limit);
  }
  function queueShortcutFit(){if(shortcutFitRAF||!inlinePopup||mode!=='inline')return;shortcutFitRAF=requestAnimationFrame(()=>{shortcutFitRAF=0;fitShortcutPopups();});}
  window.addEventListener('resize',queueShortcutFit,{passive:true});
  window.visualViewport?.addEventListener('resize',queueShortcutFit,{passive:true});
  let restoreComposerToken=0;
  // If the next physical interaction is elsewhere, do not pull the page
  // back to the editor after the user starts reading, editing or sending.
  document.addEventListener('pointerdown',()=>{restoreComposerToken++;},{capture:true,passive:true});
  function keepSceneComposerOpen(){try{window.__scenePocketCompatV1?.keepComposerOpen?.();}catch{}}
  function restoreComposerAfterInsert(e,r){
    if(room()!==r)return;
    keepSceneComposerOpen();
    const editor=e?.isConnected?e:composer();if(!editor)return;
    // Focus synchronously in the insertion gesture for iOS Safari.
    try{if(typeof editor.editor?.view?.focus==='function')editor.editor.view.focus();else editor.focus({preventScroll:true});}catch{}
    const token=++restoreComposerToken;
    const reveal=()=>{
      if(token!==restoreComposerToken||room()!==r||!editor.isConnected||currentRoot||[...document.querySelectorAll(POP)].some(n=>visible(n)&&n.getAttribute('data-state')!=='closed'))return;
      const focused=document.activeElement;if(focused!==editor&&!editor.contains(focused)&&focused!==document.body&&focused!==document.documentElement)return;
      const shell=composerShell(editor),v=viewport(),rr=shell.getBoundingClientRect();
      if(rr.height<=0)return;
      if(rr.top<v.y+4||rr.bottom>v.y+v.h-4){
        // Prefer the entire input and send button, never jump the
        // conversation unless the composer is actually out of view.
        const target=rr.height<=v.h-8?shell:editor;
        try{target.scrollIntoView({block:'nearest',inline:'nearest',behavior:'instant'});}catch{}
      }
    };
    requestAnimationFrame(()=>requestAnimationFrame(reveal));
    setTimeout(reveal,180);setTimeout(reveal,420);
  }
  function composer(){
    const all=[...document.querySelectorAll(SELECTOR)].filter(e=>visible(e)&&!e.closest(EXCLUDED));
    return all.find(e=>{const shell=e.closest('form')||e.closest('div.flex.flex-col.rounded-lg.border,div.rounded-lg.border.bg-background');return shell&&!shell.closest(EXCLUDED)&&!shell.querySelector('[data-message-group-id]')&&shell.querySelector('button[aria-label="메시지 보내기"]');})||all.find(e=>e.matches('.__chat_input_textarea[contenteditable=true],[contenteditable=true][data-placeholder*=메시지],textarea[placeholder*=메시지]'));
  }
  const getText=e=>e.tagName==='TEXTAREA'?e.value:e.editor?.getText?e.editor.getText({blockSeparator:'\n'}):e.innerText||'';
  // Native shortcut chip, based on actual Crack editor JSON and the
  // captured production sourceType literal "HUB". Native Crack serializes
  // and sends it itself. No socket interception, prompt substitution,
  // CSS masking, synthetic source IDs, or server shortcut registration.
  const nativeName=t=>String(t||'').trim().replace(/^\/\s*/,'');
  function nativeNodes(doc){
    const out=[];
    function walk(n){if(!n||typeof n!=='object')return;if(n.type==='mention')out.push(n.attrs||{});if(Array.isArray(n.content))n.content.forEach(walk);}
    walk(doc);return out;
  }
  function nativeSourceStatus(item){
    const source=cache.get(item.sourceId);
    if(source&&typeof source.text==='string'&&source.text.trim())return source.text===item.text?'original':'edited';
    if(item.nativeOriginal&&typeof item.nativeOriginal.text==='string')return item.nativeOriginal.text===item.text?'original':'edited';
    // Legacy hub imports from v0.0.9 store both timestamps during the same
    // save operation. Known edited legacy records require a cached original
    // for verification rather than silently using a differing source.
    if(Number.isFinite(item.created)&&Number.isFinite(item.updated)&&item.updated>=item.created&&item.updated-item.created<=10)return 'original';
    return 'unknown';
  }
  function nativeSlashRange(editor){
    if(mode!=='inline'||!inlinePopup||!visible(inlinePopup)||inlinePopup.getAttribute('data-state')==='closed')return null;
    const doc=editor.state?.doc,last=doc?.lastChild;
    if(!last||last.type?.name!=='paragraph'||!/^\s*\/\s*$/.test(last.textContent))return null;
    let onlyText=true;
    last.forEach(n=>{if(!n.isText)onlyText=false;});
    if(!onlyText)return null;
    const from=doc.content.size-last.nodeSize+1,to=doc.content.size-1;
    return from<=to?{from,to}:null;
  }
  function insertNative(item){
    const r=room(),e=composer();if(!r||!e||!visible(e)){notice('채팅 입력창을 찾지 못했어요. 입력창을 펼쳐 주세요.');return;}
    if(item.room&&item.room!==r){notice('다른 채팅방의 OOC예요.');return;}
    if(typeof item.sourceId!=='string'||!/^[0-9a-f]{24}$/i.test(item.sourceId)){notice('직접 만든 OOC는 크랙 원본 ID가 없어 아직 전용 단축어 삽입을 지원하지 않아요.');return;}
    const sourceStatus=nativeSourceStatus(item);
    if(sourceStatus!=='original'){notice(sourceStatus==='edited'?'수정한 원문은 아직 네이티브 단축어로 연결할 수 없어요.':'이전 수정 기록이 있는 OOC예요. 크랙 원본과 일치하는지 아직 확인할 수 없어 삽입하지 않았어요.');return;}
    const editor=e.editor;
    if(!editor||typeof editor.getJSON!=='function'||!editor.commands?.setContent||!editor.commands?.insertContentAt){notice('크랙 단축어 편집기를 찾지 못했어요. 원문을 대신 넣지 않았어요.');return;}
    let doc;try{doc=editor.getJSON();}catch{notice('입력창 데이터를 읽지 못했어요.');return;}
    const mention=editor.state?.schema?.nodes?.mention,attrs=mention?.attrs||mention?.spec?.attrs||{};
    if(!mention||!['id','label','sourceType'].every(k=>Object.prototype.hasOwnProperty.call(attrs,k))){notice('크랙 단축어 구조가 달라 삽입하지 않았어요.');return;}
    const label=nativeName(item.title);
    if(!label||!item.text?.trim()||item.text.length>2000){notice('OOC 이름이나 원문 길이를 확인해 주세요.');return;}
    const before=nativeNodes(doc);
    if(before.some(n=>n.id===item.sourceId)){notice('이미 입력창에 있는 단축어예요.');return;}
    const chip={type:'mention',attrs:{id:item.sourceId,label,sourceType:'HUB'}};
    const paragraph={type:'paragraph',content:[chip,{type:'text',text:' '}]};
    // Preserve the existing document and other native shortcut nodes.
    try{
      const empty=!getText(e).trim()&&!before.length;
      const slash=nativeSlashRange(editor);
      const ok=slash?editor.commands.insertContentAt(slash,paragraph.content):
        empty?editor.commands.setContent({type:'doc',content:[paragraph]},true):editor.commands.insertContentAt(editor.state.doc.content.size,[paragraph]);
      const found=nativeNodes(editor.getJSON()).some(n=>n.id===item.sourceId&&n.label===label&&n.sourceType==='HUB');
      if(!ok||!found){
        if(JSON.stringify(editor.getJSON())!==JSON.stringify(doc))editor.commands.setContent(doc,true);
        notice('단축어 토큰 삽입에 실패했어요.');return;
      }
      close();restoreComposerAfterInsert(e,r);return true;
    }catch{
      try{if(JSON.stringify(editor.getJSON())!==JSON.stringify(doc))editor.commands.setContent(doc,true);}catch{}
      notice('단축어 토큰 삽입에 실패했어요.');
    }
  }
  // Local OOCs are independent of server shortcut IDs. Never create a fake
  // "mention" or register a shortcut in My Shortcuts. Only an explicitly
  // inserted !alias is expanded when the user chooses to send.
  const LOCAL_STAGE=KEY+'.local-draft-v16',LOCAL_MARK='POCKET_OOC_V1 OOC 원문(HTML 문자 참조는 원문으로 해석): ';
  const localDrafts=new Map();
  function localAlias(title){return '!'+String(title||'').trim().replace(/^[!/]+\s*/,'').replace(/[\r\n]+/g,' ').trim();}
  function localDraft(r){
    if(localDrafts.has(r))return localDrafts.get(r);
    let arr=[];try{
      const a=JSON.parse(sessionStorage.getItem(LOCAL_STAGE+':'+r)||'[]');
      if(Array.isArray(a))arr=a.filter(x=>x&&typeof x.alias==='string'&&/^![^\r\n]{1,100}$/.test(x.alias)&&typeof x.text==='string'&&x.text.length<=2000).slice(0,30);
    }catch{}
    localDrafts.set(r,arr);return arr;
  }
  function saveLocalDraft(r,arr){
    try{
      if(arr.length)sessionStorage.setItem(LOCAL_STAGE+':'+r,JSON.stringify(arr));else sessionStorage.removeItem(LOCAL_STAGE+':'+r);
      localDrafts.set(r,arr);return true;
    }catch{return false;}
  }
  // Unlike Scene Controller's fixed instruction list, Pocket accepts
  // arbitrary user text. Escape necessary characters in a quoted markdown
  // title without deleting, flattening or truncating a single character.
  // A compliant HTML link renderer decodes these references back to the
  // original title, including blank lines, quotes and literal backslashes.
  function encodeLocalTitle(s){
    return String(s).replace(/&/g,'&amp;').replace(/"/g,'&quot;').replace(/\\/g,'&#92;')
      .replace(/\r/g,'&#13;').replace(/\n/g,'&#10;').replace(/\t/g,'&#9;')
      .replace(/</g,'&lt;').replace(/>/g,'&gt;');
  }
  function encodeLocalLabel(s){
    // Entity-escape markdown punctuation; displayed text preserves the
    // original alias even when it includes brackets or emphasis markers.
    return String(s).replace(/[&<>"\\\[\]*_`~]/g,c=>'&#'+c.charCodeAt(0)+';');
  }
  function localLink(item){
    if(typeof item.text!=='string'||!item.text.trim()||/[\u0000\u0001-\u0008\u000B\u000C\u000E-\u001F]/.test(item.text))return null;
    return encodeLocalLabel(item.alias)+'\n\n[ ](# "'+LOCAL_MARK+encodeLocalTitle(item.text)+'")';
  }
  function sceneTail(text){
    // Verified SC 0.10.0 appendix. Never edit, duplicate or remove it.
    const i=text.lastIndexOf('\n\n[ ](# "SCENE_CTRL_V1 ');
    return i>=0&&text.endsWith('")')?{body:text.slice(0,i),tail:text.slice(i)}:{body:text,tail:''};
  }
  function planLocal(text,arr){
    const {body,tail}=sceneTail(text),lookup=new Map(arr.map(x=>[x.alias,x])),parts=body.split(/(\r?\n)/),used=new Set();let full='';
    for(let i=0;i<parts.length;i++){
      const line=parts[i],item=i%2===0?lookup.get(line.trim()):null;
      if(!item){full+=line;continue;}
      if(used.has(item.alias))return {error:'duplicate'};
      const link=localLink(item);if(!link)return {error:'invalid'};
      used.add(item.alias);
      // Keep surrounding whitespace and all non-Pocket text exactly.
      const left=line.match(/^\s*/)?.[0]||'',right=line.match(/\s*$/)?.[0]||'';
      full+=left+link+right;
    }
    if(!used.size)return null;
    if((full+tail).length>2000)return {error:'length',length:(full+tail).length};
    return {wire:full+tail,used:[...used]};
  }
  // This function is called only for the actual user's Socket.IO send.
  // Native HUB mentions and ordinary messages have no staged !alias and
  // are forwarded untouched, regardless of Scene Controller hook order.
  pocketLocalSend=function(data){
    const r=room();if(!r||typeof data!=='string'||!data.startsWith('42'))return null;
    const arr=localDraft(r);if(!arr.length)return null;
    let a,p,i;try{i=data.indexOf('[');if(i<2)return null;a=JSON.parse(data.slice(i));p=a?.[1];}catch{return null;}
    if(a?.[0]!=='send'||String(p?.chatId)!==r||typeof p?.message!=='string')return null;
    let plan;try{plan=planLocal(p.message,arr);}catch{
      if(arr.some(x=>p.message.includes(x.alias))){
        toast('자체 단축어 변환에 실패했어요. 원문 없이 전송하지 않았어요.');
        return {blocked:true};
      }
      return {room:r};
    }
    if(!plan&&arr.some(x=>p.message.includes(x.alias))){
      toast('자체 단축어는 한 줄에 단독으로 넣어 주세요. 변환되지 않은 이름의 전송을 중단했어요.');
      return {blocked:true};
    }
    if(plan?.error){
      toast(plan.error==='length'?'OOC와 함께 전송할 내용이 2,000자를 넘었어요. 원문을 자르지 않고 전송을 중단했어요.':plan.error==='duplicate'?'같은 자체 단축어가 두 번 있어 전송을 중단했어요.':'OOC 원문에 지원하지 않는 제어 문자가 있어요.');
      return {blocked:true};
    }
    if(!plan&&arr.length&&/^\s*\/?\s*$/.test(sceneTail(p.message).body)){
      toast('입력창에서 자체 단축어가 빠져 전송을 중단했어요. 다시 삽입해 주세요.');
      return {blocked:true};
    }
    if(!plan)return {room:r};
    return {room:r,wire:data.slice(0,i)+JSON.stringify([a[0],{...p,message:plan.wire},...a.slice(2)])};
  };
  pocketLocalSent=function(r){if(r){localDrafts.set(r,[]);saveLocalDraft(r,[]);}};
  // Native editor transaction only. Never attach attributes to ProseMirror
  // paragraphs: it observes DOM mutations and may reparse or move the caret.
  function localPlainLine(t){return typeof t==='string'&&/^\s*\/?\s*$/.test(t);}
  function localDraftText(draft,alias){
    const a=String(draft||'').split('\n');
    if(localPlainLine(a[a.length-1]))a[a.length-1]=alias;
    else a.push(alias);
    return a.join('\n');
  }
  function localLastInfo(doc){
    const last=doc?.lastChild;
    if(!last||last.type?.name!=='paragraph')return null;
    let onlyText=true;
    last.forEach(n=>{if(!n.isText&&n.type?.name!=='hardBreak')onlyText=false;});
    // Reuse a final blank paragraph or the standalone slash left by
    // opening Crack's native shortcut suggestion menu.
    return {last,replace:onlyText&&localPlainLine(last.textContent),start:doc.content.size-last.nodeSize+1,end:doc.content.size-1};
  }
  function applyLocalTransaction(editor,alias){
    const state=editor.state,doc=state.doc,tr=state.tr,schema=state.schema,last=localLastInfo(doc);
    if(!tr||!editor.view?.dispatch||!schema?.nodes?.paragraph||typeof schema.text!=='function')return false;
    let caret;
    if(last?.replace){
      tr.insertText(alias,last.start,last.end);
      caret=last.start+alias.length;
    }else{
      const paragraph=schema.nodes.paragraph.create(null,schema.text(alias));
      tr.insert(doc.content.size,paragraph);
      caret=doc.content.size+1+alias.length;
    }
    // Use ProseMirror's inherited Selection.near constructor, not browser
    // Range APIs or a second asynchronous selection-changing command.
    const Sel=state.selection?.constructor;
    if(typeof Sel?.near!=='function')return false;
    tr.setSelection(Sel.near(tr.doc.resolve(caret),-1));
    editor.view.dispatch(tr);
    return true;
  }
  function insertLocal(item){
    const r=room(),e=composer();if(!r||!e||!visible(e)){notice('채팅 입력창을 찾지 못했어요. 입력창을 펼쳐 주세요.');return;}
    if(item.room&&item.room!==r){notice('다른 채팅방의 OOC예요.');return;}
    const alias=localAlias(item.title),entry={alias,text:item.text,id:item.id};
    if(alias.length<2||alias.length>101||!localLink(entry)){notice('OOC 이름이나 원문을 확인해 주세요.');return;}
    const draft=getText(e),lines=draft.split(/\r?\n/).map(x=>x.trim()),previous=localDraft(r),entries=previous.filter(v=>lines.includes(v.alias));
    if(lines.includes(alias)){notice('같은 이름의 OOC가 이미 입력창에 있어요. 이름이 겹치면 먼저 수정해 주세요.');return;}
    if(entries.length>=30){notice('한 번에 삽입하는 OOC가 너무 많아요.');return;}
    const next=[...entries,entry],preview=planLocal(localDraftText(draft,alias),next);
    if(!preview||preview.error){notice('OOC와 기존 문장의 전송값이 2,000자를 넘어 삽입하지 않았어요.');return;}
    if(!saveLocalDraft(r,next)){notice('임시 저장 공간을 사용할 수 없어요. 안전을 위해 삽입하지 않았어요.');return;}
    const editor=e.editor;let old=null;
    try{
      if(e.tagName==='TEXTAREA'){
        const setter=Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype,'value')?.set;if(!setter)throw Error();
        const updated=localDraftText(draft,alias);
        setter.call(e,updated);e.dispatchEvent(new Event('input',{bubbles:true}));
        try{e.setSelectionRange(updated.length,updated.length);}catch{}
      }else if(editor?.state?.doc&&typeof editor.getJSON==='function'){
        old=editor.getJSON();
        // Atomically replace the slash or add a paragraph, and establish
        // the caret in the very same editor transaction.
        if(!applyLocalTransaction(editor,alias)||!getText(e).split(/\r?\n/).some(t=>t.trim()===alias))throw Error();

      }else{throw Error();}
    }catch{
      try{if(old&&JSON.stringify(editor.getJSON())!==JSON.stringify(old))editor.commands.setContent(old,true);}catch{}
      saveLocalDraft(r,previous);notice('자체 단축어를 삽입하지 못했어요. 원문은 전송하지 않았어요.');return;
    }
    // Focus is a best-effort operation on iOS, not part of the edit.
    close();
    restoreComposerAfterInsert(e,r);
    toast('자체 단축어 '+alias+' · 원문 '+item.text.length+'자 · 예상 전송 '+preview.wire.length+'/2,000자');return true;
  }
  // Reconcile only genuine user edits to the input (never the site's
  // programmatic reset during send). An edited/deleted alias is no longer
  // armed; ordinary text remains ordinary text.
  function reconcileLocalInput(ev){
    if(!ev.isTrusted)return;
    const e=composer();if(!e||!ev.target||!(ev.target===e||e.contains(ev.target)))return;
    const r=room();if(!localDraft(r).length)return;
    setTimeout(()=>{
      if(room()!==r)return;const current=composer();if(!current)return;
      const draft=getText(current),lines=draft.split(/\r?\n/).map(x=>x.trim());
      const arr=localDraft(r),next=arr.filter(x=>lines.includes(x.alias));
      if(next.length!==arr.length)saveLocalDraft(r,next);
    },0);
  }
  document.addEventListener('input',reconcileLocalInput,true);
  document.addEventListener('keydown',ev=>{if(ev.key==='Backspace'||ev.key==='Delete')reconcileLocalInput(ev);},true);
  // One explicit insertion choice applies to the next matching outgoing
  // chat message only. Memory-only; never modify Scene Controller settings.
  const sceneChoices=new Map();
  function sceneCompatible(){return window.__scenePocketCompatV1?.version===1;}
  function sceneLinkPromptEnabled(){return prefs.sceneLink!=='solo';}
  function sceneConnectionState(){
    if(sceneCompatible())return 'ready';
    return document.getElementById('scene-controller-host')?'unavailable':'missing';
  }
  function saveSceneLinkPreference(selection){
    if(!['auto','ask','solo'].includes(selection))return false;
    const next={...prefs,sceneLink:selection,sceneSetupDone:true};
    try{localStorage.setItem(PREF,JSON.stringify(next));prefs=next;return true;}
    catch{notice('연동 설정을 저장하지 못했어요. 다시 시도해 주세요.');return false;}
  }
  function paintSceneStatus(node){
    const state=sceneConnectionState();
    node.textContent=state==='ready'?'● 서사컨트롤러 연결 가능':state==='unavailable'?'● 서컨 감지됨 · 연동 기능 확인 필요':'○ 서사컨트롤러가 감지되지 않았어요';
    node.dataset.ready=String(state==='ready');
    return state;
  }
  function syncSceneConnectionUI(){
    const node=currentRoot?.querySelector('[data-pocket-scene-status]');if(!node)return;
    const state=sceneConnectionState();if(node.dataset.state===state)return;
    node.dataset.state=paintSceneStatus(node);
  }
  function sceneStatusCard(){
    const card=el('section',undefined,'scene-link-card');
    const status=el('div',undefined,'scene-link-status');status.dataset.pocketSceneStatus='1';status.setAttribute('role','status');
    status.dataset.state=paintSceneStatus(status);
    const help=el('p','이 페이지에서 연동 가능한 서컨이 실행 중인지 확인해요. 설치했는데 안 보이면 크랙을 새로고침한 뒤 다시 확인해 주세요.');
    const check=btn('다시 확인',()=>{status.dataset.state=paintSceneStatus(status);},'');
    card.append(el('strong','서사컨트롤러 연동'),status,help,check);
    return card;
  }
  function finishSceneIntro(selection,closeAfter=false){
    if(!saveSceneLinkPreference(selection))return;
    sceneIntroOffered=true;
    if(closeAfter)close();else render();
  }
  function showSceneIntro(panel,head,body){
    sceneIntroOffered=true;
    head.replaceChildren(el('strong','포켓OOC 첫 설정'),btn('나중에',()=>finishSceneIntro(prefs.sceneLink||'auto',true)));
    body.replaceChildren(el('p','포켓OOC를 어떻게 사용할까요?','field'));
    const card=sceneStatusCard(),actions=el('div',undefined,'scene-link-actions');
    const linked=btn('서컨 연동 사용',()=>finishSceneIntro('ask'),'primary');
    const solo=btn('포켓OOC만 사용',()=>finishSceneIntro('solo'));
    actions.append(linked,solo);
    card.append(actions,el('p','연동을 사용하면 서컨 실행 중에만 삽입 선택창이 나타나요. 설치하지 않아도 포켓OOC는 사용할 수 있어요.'));
    body.append(card,el('p','이 설정은 언제든지 톱니바퀴 설정에서 바꿀 수 있어요.','hint'));
  }
  function queueSceneIntro(){
    if(prefs.sceneSetupDone||sceneIntroOffered||sceneIntroAutoAttempted||sceneIntroTimer||!room()||launcherBlocked)return;
    // Give the other userscript a chance to finish booting. Never interrupt
    // a focused composer, native shortcut menu, or the Scene settings panel.
    sceneIntroTimer=setTimeout(()=>{
      sceneIntroTimer=0;sceneIntroAutoAttempted=true;
      if(prefs.sceneSetupDone||sceneIntroOffered||currentRoot||!room()||document.hidden||launcherBlocked)return;
      const active=document.activeElement,scenePanel=document.getElementById('scene-controller-host')?.shadowRoot?.getElementById('panel');
      if(active?.matches?.('input,textarea,select,[contenteditable=true]')||active?.closest?.('[contenteditable=true]')||[...document.querySelectorAll(POP)].some(n=>visible(n)&&n.getAttribute('data-state')!=='closed')||!!scenePanel&&!scenePanel.hidden&&visible(scenePanel))return;
      open('float');
    },1800);
  }
  function scenePacket(data,r){
    if(!r||typeof data!=='string'||!data.startsWith('42'))return null;
    const i=data.indexOf('[');if(i<2)return null;
    try{const a=JSON.parse(data.slice(i)),p=a?.[1];if(!Array.isArray(a)||a[0]!=='send'||String(p?.chatId)!==r||typeof p?.message!=='string')return null;return {i,a,p};}catch{return null;}
  }
  function matchSceneChoice(c,body,r){
    if(c.kind==='local'){
      const entry=localDraft(r).find(x=>x.id===c.id&&x.alias===c.alias);
      return !!entry&&(body.split(/\r?\n/).some(l=>l.trim()===c.alias)||body.includes(localLink(entry)||'\u0000'));
    }
    // Native serialization observed as a source ID followed by :label).
    // Do not guess a new shortcut format or change the native message.
    const plain=body.split(/\r?\n/).filter(l=>!l.includes(LOCAL_MARK)).join('\n');
    const token=c.sourceId+':'+c.label+')';
    const i=plain.indexOf(token);
    return i>=0&&(i===0||!/[a-f0-9]/i.test(plain[i-1]));
  }
  function sceneResolve(data,r){
    const packet=scenePacket(data,r);if(!packet||r!==room())return null;
    const {p,a,i}=packet,body=sceneTail(p.message).body,arr=sceneChoices.get(r)||[];
    const match=[...arr].reverse().find(c=>matchSceneChoice(c,body,r));
    // If Pocket runs inside SC, calculate length using the exact local
    // expansion without committing, sending or clearing anything.
    const draft=localDraft(r);let plan=null;
    if(draft.length&&!body.includes(LOCAL_MARK))plan=planLocal(p.message,draft);
    if(plan?.error||(!plan&&draft.length&&!body.includes(LOCAL_MARK)&&(draft.some(x=>body.includes(x.alias))||/^\s*\/?\s*$/.test(body))))return {blockedPreview:true};
    const previewData=plan?.wire?data.slice(0,i)+JSON.stringify([a[0],{...p,message:plan.wire},...a.slice(2)]):null;
    if(!match&&!previewData)return null;
    return {mode:match?.mode||null,previewData};
  }
  function reconcileSceneInput(ev){
    if(!ev.isTrusted)return;
    const r=room(),e=composer();if(!e||!sceneChoices.has(r)||!(ev.target===e||e.contains(ev.target)))return;
    setTimeout(()=>{
      if(room()!==r)return;const current=composer();if(!current)return;
      try{
        const lines=getText(current).split(/\r?\n/).map(t=>t.trim());
        const nodes=nativeNodes(current.editor?.getJSON());
        const next=(sceneChoices.get(r)||[]).filter(c=>c.kind==='local'?lines.includes(c.alias):nodes.some(n=>n.id===c.sourceId&&n.label===c.label&&n.sourceType==='HUB'));
        if(next.length)sceneChoices.set(r,next);else sceneChoices.delete(r);
      }catch{}
    },0);
  }
  document.addEventListener('input',reconcileSceneInput,true);
  document.addEventListener('keydown',ev=>{if(ev.key==='Backspace'||ev.key==='Delete')reconcileSceneInput(ev);},true);
  pocketSceneSent=function(data){
    const r=room(),packet=scenePacket(data,r);if(!packet||!sceneChoices.has(r))return;
    // Only after the actual outgoing call returns on an open socket.
    const confirmed=(sceneChoices.get(r)||[]).some(c=>matchSceneChoice(c,sceneTail(packet.p.message).body,r));
    if(!confirmed)toast('이번 서컨 선택을 확인하지 못해 기본 설정으로 전송했어요.');
    sceneChoices.delete(r);
  };
  window.__pocketOOCSceneLinkV1=Object.freeze({version:1,resolve:sceneResolve,isPanelOpen:()=>!!currentRoot?.host.isConnected&&(mode!=='inline'||!!inlinePopup&&visible(inlinePopup)&&inlinePopup.getAttribute('data-state')!=='closed')});
  async function latestItem(id){
    await load();const latest=storageOK?state.find(x=>x.id===id):null;
    if(!latest)notice('최신 OOC를 불러오지 못했어요. 보관함을 다시 열어 주세요.');
    return latest;
  }
  async function performInsert(id,choice){
    const r=room(),origin=currentRoot;const latest=await latestItem(id);if(!latest||r!==room()||currentRoot!==origin)return;
    keepSceneComposerOpen();
    const native=typeof latest.sourceId==='string'&&/^[0-9a-f]{24}$/i.test(latest.sourceId)&&nativeSourceStatus(latest)==='original';
    const ok=native?insertNative(latest):insertLocal(latest);
    if(ok&&choice&&sceneCompatible()&&r===room()){
      const prior=sceneChoices.get(r)||[],ref=native?{kind:'native',sourceId:latest.sourceId,label:nativeName(latest.title)}:{kind:'local',id:latest.id,alias:localAlias(latest.title)};
      sceneChoices.set(r,[...prior,{...ref,mode:choice}]);
      toast((native?'/'+nativeName(latest.title):localAlias(latest.title))+' · 원문 '+countLabel(latest)+'\n서컨 '+choice.toUpperCase()+(prior.length?' · 마지막 선택 기준':'')+' · 기존 설정 유지');
    }else if(ok&&native){
      toast('/'+nativeName(latest.title)+' · 원문 '+countLabel(latest)+' · 삽입 완료');
    }
  }
  async function insert(item){
    const originalRoom=room(),origin=currentRoot;const latest=await latestItem(item.id);if(!latest||room()!==originalRoom||currentRoot!==origin)return;
    if(!sceneCompatible()||!sceneLinkPromptEnabled())return performInsert(latest.id,null);
    const panel=currentRoot?.querySelector('.panel');if(!panel)return;
    panel.querySelector('.scene-choice-overlay')?.remove();
    const overlay=el('div',undefined,'scene-choice-overlay'),card=el('section',undefined,'scene-choice-card');
    card.setAttribute('role','dialog');card.setAttribute('aria-label','이번 전송의 서사컨트롤러 설정');
    const choose=value=>{overlay.remove();if(room()===r)performInsert(latest.id,value);};
    const r=room();
    card.append(el('strong','이번 전송의 서컨 설정'),el('p',latest.title,'scene-choice-name'),btn('서컨 ON · 삽입',()=>choose('on'),'primary'),el('small','선택해 둔 서사 지침을 적용해요.'),btn('서컨 OFF · 삽입',()=>choose('off')),el('small','켜 둔 검열저리비켜만 유지해요.'),btn('취소',()=>overlay.remove(),'scene-choice-cancel'));
    overlay.append(card);panel.append(overlay);
    for(const type of ['click','pointerdown','pointerup','keydown','keyup'])overlay.addEventListener(type,e=>{e.stopPropagation();if(type==='keydown'&&e.key==='Escape')overlay.remove();});
  }
  function syncEditedDraft(previous,next){
    // Update a locally staged copy on explicit Save (not during send).
    // Existing native mentions continue to refer to the original source,
    // so warn if one is already in the composer when the original changes.
    if(!previous||previous.text===next.text)return;
    const r=room(),arr=localDraft(r);
    if(arr.some(v=>v.id===next.id)){
      const updated=arr.map(v=>v.id===next.id?{...v,text:next.text}:v);
      if(!saveLocalDraft(r,updated)){localDrafts.set(r,updated);toast('수정 원문은 현재 입력창에 반영했어요. 새로고침하면 다시 삽입해 주세요.');}
      else toast('입력창에 삽입된 자체 OOC도 최신 원문으로 반영했어요.');
    }
    try{
      if(next.sourceId&&nativeNodes(composer()?.editor?.getJSON()).some(n=>n.id===next.sourceId))toast('입력창에 수정 전 원본 단축어가 있어요. 지운 뒤 수정한 OOC를 다시 삽입해 주세요.');
    }catch{}
  }
  function startEdit(existing={}){
    const origin={mode,pop:mode==='inline'?currentRoot?.host.closest(POP):null,room:room(),filters:compactFiltersOpen,expanded:compactOpenId};
    const draft={id:existing.id||uid(),title:existing.title||'',text:existing.text||'',description:existing.description||'',category:existing.category||'',room:existing.room||'',favorite:!!existing.favorite,scene:existing.scene==='off'?'exclude':existing.scene||'inherit',author:existing.author||'',sourceId:existing.sourceId||'',nativeOriginal:existing.nativeOriginal||(existing.sourceId&&nativeSourceStatus(existing)==='original'?{text:existing.text}:null),created:existing.created||Date.now()};
    // Detach from Crack's suggestion popup. The popup may disappear on
    // keyboard focus; the editor and unsaved draft must remain independent.
    open('edit',null,draft);editReturn=origin;
  }
  function finishEdit(){
    const origin=editReturn;
    if(origin?.mode==='inline'&&origin.room===room()&&visible(origin.pop)&&origin.pop.querySelector('[role="tablist"]')){
      open('inline',origin.pop);
      compactFiltersOpen=origin.filters;compactOpenId=origin.expanded;render();
    }else open('float');
  }
  let compactFiltersOpen=false,compactOpenId=null;
  function categories(){
    return [...new Set(state.filter(x=>!x.room||x.room===room()).map(x=>clean(x.category)).filter(x=>x.trim()))].sort((a,b)=>a.localeCompare(b,'ko'));
  }
  function ensureCategory(){if(category&&!categories().includes(category))category='';}
  function categoryStrip(values,selected,onPick,firstLabel='모든 카테고리'){
    const strip=el('div',undefined,'category-strip');strip.setAttribute('role','group');strip.setAttribute('aria-label','카테고리');
    const entries=[['',firstLabel],...values.map(v=>[v,v])],buttons=[];
    let active;
    function select(v){for(const [value,b] of buttons){b.classList.toggle('active',value===v);b.setAttribute('aria-pressed',String(value===v));}}
    for(const [value,label] of entries){
      const b=btn(label,()=>{select(value);onPick(value);},value===selected?'active':'');
      b.title=label;b.setAttribute('aria-pressed',String(value===selected));buttons.push([value,b]);strip.append(b);if(value===selected)active=b;
    }
    if(active)requestAnimationFrame(()=>{if(!strip.isConnected)return;const a=active.getBoundingClientRect(),r=strip.getBoundingClientRect();if(a.right>r.right)strip.scrollLeft+=a.right-r.right+4;});
    return {strip,select};
  }
  function filterCategoryRow(){
    const row=el('div',undefined,'filter-category-row'),fixed=el('div',undefined,'filter-category-fixed');
    row.setAttribute('role','group');row.setAttribute('aria-label','카테고리 및 즐겨찾기');
    const all=compactControl('전체','모든 카테고리',()=>{category='';compactOpenId=null;render();},!category?'active':'');
    all.setAttribute('aria-pressed',String(!category));
    const heart=compactControl('♥ 즐겨찾기',favorite?'즐겨찾기 필터 해제':'즐겨찾기만 보기',()=>{favorite=!favorite;compactOpenId=null;render();},favorite?'active':'fav');
    heart.setAttribute('aria-pressed',String(favorite));fixed.append(all,heart);row.append(fixed);
    const values=categories();
    if(values.length){
      const strip=el('div',undefined,'category-strip');strip.setAttribute('role','group');strip.setAttribute('aria-label','내 카테고리');
      let selected=null;
      for(const value of values){
        const b=btn(value,()=>{category=value;compactOpenId=null;render();},category===value?'active':'');
        b.title=value;b.setAttribute('aria-pressed',String(category===value));strip.append(b);if(category===value)selected=b;
      }
      row.append(strip);
      if(selected)requestAnimationFrame(()=>{if(!strip.isConnected)return;const a=selected.getBoundingClientRect(),r=strip.getBoundingClientRect();if(a.right>r.right)strip.scrollLeft+=a.right-r.right+4;});
    }
    return row;
  }
  function roseChoice(label,choices,selected,onPick){
    const box=el('div',undefined,'rose-choice'),options=el('div',undefined,'rose-options');options.hidden=true;
    let value=selected;
    const title=el('span'),arrow=el('span',undefined,'rose-chevron');
    arrow.setAttribute('aria-hidden','true');
    const toggle=btn('',()=>{options.hidden=!options.hidden;toggle.setAttribute('aria-expanded',String(!options.hidden));},'rose-choice-toggle');
    toggle.setAttribute('aria-label',label);toggle.setAttribute('aria-expanded','false');toggle.append(title,arrow);box.append(toggle,options);
    const buttons=[];
    function refresh(){title.textContent=choices.find(x=>x[0]===value)?.[1]||label;for(const [v,b] of buttons){b.classList.toggle('active',v===value);b.setAttribute('aria-pressed',String(v===value));}}
    for(const [v,name,disabled] of choices){
      const b=btn(name,()=>{value=v;refresh();options.hidden=true;toggle.setAttribute('aria-expanded','false');onPick(v);});
      b.disabled=!!disabled;buttons.push([v,b]);options.append(b);
    }
    box.addEventListener('keydown',e=>{if(e.key==='Escape'&&!options.hidden){options.hidden=true;toggle.setAttribute('aria-expanded','false');toggle.focus();e.stopPropagation();}});
    refresh();return box;
  }
  const sortChoices=[['recent','최근 수정순'],['name','이름순'],['old','오래된순']];
  function sortControl(){return roseChoice('정렬',sortChoices,sort,v=>{sort=v;compactOpenId=null;render();});}
  function pinkGear(button){
    button.classList.add('rose-gear');button.textContent='';
    const svg=document.createElementNS('http://www.w3.org/2000/svg','svg');
    svg.setAttribute('viewBox','0 0 24 24');svg.setAttribute('aria-hidden','true');
    const path=document.createElementNS(svg.namespaceURI,'path');
    path.setAttribute('d','M10 2h4l.6 3 2 .9 2.6-1.6 2.1 3.7-2.2 2 .2 2.2 2.4 1.9-2 3.6-2.9-1.1-1.8 1.2-.6 3.1h-4l-.6-3.1-1.8-1.2-2.9 1.1-2-3.6 2.4-1.9.2-2.2-2.2-2 2.1-3.7 2.6 1.6 2-.9z');
    const c=document.createElementNS(svg.namespaceURI,'circle');c.setAttribute('cx','12');c.setAttribute('cy','12');c.setAttribute('r','3');
    svg.append(path,c);button.append(svg);return button;
  }
  function attachRoseScroll(panel,body){
    scrollCleanup?.();
    const rail=el('div',undefined,'rose-scroll'),thumb=el('div',undefined,'rose-scroll-thumb');rail.setAttribute('aria-hidden','true');rail.hidden=true;rail.append(thumb);panel.append(rail);
    let frame=0,drag=null;
    function update(){
      frame=0;if(!panel.isConnected)return;
      const h=body.clientHeight,full=body.scrollHeight,max=full-h;
      rail.hidden=h<12||max<=1;if(rail.hidden)return;
      const y=body.getBoundingClientRect().top-panel.getBoundingClientRect().top;
      const track=Math.max(1,h-6),size=Math.min(track,Math.max(20,track*h/full));
      rail.style.top=(y+3)+'px';rail.style.height=track+'px';thumb.style.height=size+'px';thumb.style.top=((track-size)*Math.max(0,Math.min(max,body.scrollTop))/max)+'px';
    }
    function queueScroll(){if(!frame)frame=requestAnimationFrame(update);}
    body.addEventListener('scroll',queueScroll,{passive:true});window.addEventListener('resize',queueScroll,{passive:true});window.visualViewport?.addEventListener('resize',queueScroll,{passive:true});
    const mo=new MutationObserver(queueScroll);mo.observe(body,{subtree:true,childList:true,characterData:true,attributes:true,attributeFilter:['hidden','open','class']});
    const ro=typeof ResizeObserver==='function'?new ResizeObserver(queueScroll):null;ro?.observe(body);
    thumb.addEventListener('pointerdown',e=>{if(e.button!==0)return;e.preventDefault();e.stopPropagation();drag={id:e.pointerId,y:e.clientY,top:body.scrollTop};try{thumb.setPointerCapture(e.pointerId);}catch{}});
    thumb.addEventListener('pointermove',e=>{if(!drag||e.pointerId!==drag.id)return;e.preventDefault();e.stopPropagation();const travel=rail.clientHeight-thumb.clientHeight,max=body.scrollHeight-body.clientHeight;if(travel>0&&max>0)body.scrollTop=drag.top+(e.clientY-drag.y)*max/travel;});
    const end=e=>{if(drag?.id===e.pointerId)drag=null;};for(const t of ['pointerup','pointercancel','lostpointercapture'])thumb.addEventListener(t,end);
    scrollCleanup=()=>{if(frame)cancelAnimationFrame(frame);body.removeEventListener('scroll',queueScroll);window.removeEventListener('resize',queueScroll);window.visualViewport?.removeEventListener('resize',queueScroll);mo.disconnect();ro?.disconnect();rail.remove();};
    queueScroll();
  }
  function compactItems(){
    const q=search.toLocaleLowerCase();
    const items=state.filter(x=>(!x.room||x.room===room())&&(scope==='all'||scope==='global'&&!x.room||scope==='room'&&x.room===room()&&!!x.room)&&(!category||x.category===category)&&(!favorite||x.favorite)&&(!q||[x.title,x.text,x.description,x.category].some(v=>clean(v).toLocaleLowerCase().includes(q))));
    items.sort((a,b)=>sort==='name'?a.title.localeCompare(b.title,'ko'):sort==='old'?a.created-b.created:(b.updated||b.created)-(a.updated||a.created));
    return items;
  }
  function compactControl(text,caption,fn,cls){
    const b=btn(text,fn,cls);b.title=caption;b.setAttribute('aria-label',caption);return b;
  }
  function makeFilterDrawer(){
    const drawer=el('div',undefined,'compact-drawer');drawer.hidden=!compactFiltersOpen;
    const sheet=el('div',undefined,'filter-sheet');
    const scopes=el('div',undefined,'row compact-scopes');scopes.setAttribute('role','group');scopes.setAttribute('aria-label','저장 범위');
    for(const [v,label] of [['all','전체'],['global','공용'],['room','이 방']]){
      const b=btn(label,()=>{scope=v;compactOpenId=null;render();},scope===v?'active':'');b.setAttribute('aria-pressed',String(scope===v));scopes.append(b);
    }
    const sortRow=el('div',undefined,'row compact-selects');sortRow.append(sortControl());
    sheet.append(scopes,el('div',undefined,'filter-divider'),filterCategoryRow(),el('div',undefined,'filter-divider'),sortRow);drawer.append(sheet);
    const hasFilter=()=>scope!=='all'||!!category||favorite||sort!=='recent';
    const button=compactControl('','필터 및 정렬',()=>{
      compactFiltersOpen=!compactFiltersOpen;
      drawer.hidden=!compactFiltersOpen;refresh();
    },'filter-icon-button');
    const icon=el('span',undefined,'filter-icon');icon.setAttribute('aria-hidden','true');icon.append(el('i'),el('i'),el('i'));button.append(icon);
    function refresh(){button.setAttribute('aria-expanded',String(compactFiltersOpen));button.classList.toggle('active',compactFiltersOpen||hasFilter());button.dataset.filterActive=String(hasFilter());}
    refresh();return {drawer,button};
  }
  function renderCompact(panel,head,body){
    // The native tab already identifies PocketOOC, so the list view needs
    // no duplicate heading or tall management toolbar.
    panel.classList.add('compact');head.replaceChildren();
    const searchBox=el('input',undefined,'compact-search');searchBox.type='search';searchBox.placeholder='OOC 검색';searchBox.value=search;searchBox.setAttribute('aria-label','OOC 검색');
    const {drawer,button:filterButton}=makeFilterDrawer();
    const settingsButton=pinkGear(compactControl('','설정',()=>{
      panel.classList.remove('compact');
      head.replaceChildren(el('strong','🧸 포켓OOC'),el('small',VERSION),btn('닫기',close));
      showSettings(body);
    }));
    head.append(searchBox,filterButton,compactControl('+','OOC 만들기',()=>startEdit(),'primary'),settingsButton,compactControl('×','닫기',close));
    body.append(drawer);
    const list=el('div',undefined,'compact-list');body.append(list);
    searchBox.oninput=()=>{search=searchBox.value;compactOpenId=null;body.scrollTop=0;drawCompactRows(list);};drawCompactRows(list);
  }
  function drawCompactRows(list){
    list.replaceChildren();const items=compactItems();
    if(!items.length){list.append(el('div','아직 담긴 OOC가 없어요.','empty'));return;}
    for(const x of items){
      const card=el('article',undefined,'compact-card'),line=el('div',undefined,'compact-line'),main=el('div',undefined,'compact-main');
      const title=el('h3',x.title);title.title=x.title;
      const titleRow=el('div',undefined,'compact-title-row'),length=el('span',countLabel(x),'compact-length');
      length.title='OOC 원문 글자수 (공백·줄바꿈 포함)';length.setAttribute('aria-label','원문 '+countLabel(x));
      titleRow.append(title,length);main.append(titleRow);
      const desc=clean(x.description).trim();
      if(desc){const p=el('p',desc,'compact-desc');p.title=desc;main.append(p);}
      const info=[x.category,x.room?'이 방':'공용',!desc&&x.author?'원작자 '+x.author:null].filter(Boolean).join(' · ');
      if(x.category||!desc){const p=el('p',info,'compact-meta');p.title=info;main.append(p);}
      const details=el('div',undefined,'compact-details');details.hidden=compactOpenId!==x.id;
      const meta=el('p',[x.room?'이 방':'공용',x.category,x.author?'원작자 '+x.author:null].filter(Boolean).join(' · '),'desc');
      const preview=el('div',undefined,'preview');preview.hidden=true;
      const more=compactControl('⋯',x.title+' 더보기',()=>{
        compactOpenId=details.hidden?x.id:null;
        // Keep at most one expanded card; no extra list reconstruction.
        for(const other of list.querySelectorAll('.compact-details')){other.hidden=true;const p=other.querySelector('.preview');if(p){p.hidden=true;p.textContent='';}other.parentElement?.querySelector('[data-pocket-more]')?.setAttribute('aria-expanded','false');}
        if(compactOpenId===x.id){details.hidden=false;more.setAttribute('aria-expanded','true');}
        if(details.hidden){preview.hidden=true;preview.textContent='';}
      },'compact-more');
      more.dataset.pocketMore='1';more.setAttribute('aria-expanded',String(!details.hidden));
      const fav=compactControl(x.favorite?'♥':'♡',x.favorite?'즐겨찾기 해제':'즐겨찾기 추가',async()=>{fav.disabled=true;try{if(await commit(items=>({items:items.map(i=>i.id===x.id?{...i,favorite:!i.favorite}:i)}))&&!editing)renderAtScroll();}finally{fav.disabled=false;}},'compact-heart fav');
      line.append(main,fav,btn('삽입',()=>insert(x),'primary compact-insert'),more);
      const actions=el('div',undefined,'row compact-actions');
      actions.append(btn('원문',()=>{preview.hidden=!preview.hidden;preview.textContent=preview.hidden?'':x.text;}),btn('수정',()=>startEdit(x)),btn('삭제',async()=>{if(confirm('이 OOC를 포켓OOC에서 삭제할까요?')){if(await commit(items=>({items:items.filter(i=>i.id!==x.id)}))&&!editing){compactOpenId=null;renderAtScroll();}}},'danger'));
      details.append(meta,actions,preview);card.append(line,details);list.append(card);
    }
  }
  function renderAtScroll(){
    const top=currentRoot?.querySelector('.body')?.scrollTop||0;render();const body=currentRoot?.querySelector('.body');if(body)body.scrollTop=top;
  }
  function renderFloatList(panel,head,body){
    panel.classList.add('float-list');
    const tools=el('div',undefined,'float-tools'),row=el('div',undefined,'float-search-row');
    panel.insertBefore(tools,body);tools.append(row);
    const searchBox=el('input',undefined,'compact-search');searchBox.type='search';searchBox.placeholder='OOC 검색';searchBox.value=search;searchBox.setAttribute('aria-label','OOC 검색');
    const {drawer,button:filterButton}=makeFilterDrawer();
    row.append(searchBox,filterButton,compactControl('+','OOC 만들기',()=>startEdit(),'primary'));
    tools.append(drawer);
    const list=el('div',undefined,'compact-list');body.append(list);
    searchBox.oninput=()=>{search=searchBox.value;compactOpenId=null;body.scrollTop=0;drawCompactRows(list);};
    drawCompactRows(list);
  }
  function render(){
    if(!currentRoot)return;
    scrollCleanup?.();scrollCleanup=null;ensureCategory();
    if(mode==='edit'&&editing){renderStandaloneEdit();return;}
    const old=currentRoot.querySelector('.panel');old?.remove();
    const panel=el('section',undefined,'panel'+(mode==='inline'?' inline':''));panel.setAttribute('aria-label','포켓OOC');const head=el('div',undefined,'head');head.append(el('strong','🧸 포켓OOC'),el('small',VERSION),btn('설정',()=>showSettings(body)),btn('닫기',close));panel.append(head);
    const body=el('div',undefined,'body');panel.append(body);const status=el('div',undefined,'status');status.setAttribute('role','status');panel.append(status);currentRoot.append(panel);if(mode==='float'){attachResize(panel);applyPanelSize();}
    attachRoseScroll(panel,body);
    if(!storageOK)notice(storageProblem+' 기존 데이터는 변경하지 않아요.');
    if(!prefs.sceneSetupDone&&!sceneIntroOffered){showSceneIntro(panel,head,body);return;}
    if(mode==='inline'){renderCompact(panel,head,body);paintUpdateUI();return;}
    renderFloatList(panel,head,body);paintUpdateUI();
  }
  function showSettings(body){
    if(editing){notice('편집을 완료한 뒤 설정할 수 있어요.');return;}
    const panel=body.closest('.panel');panel?.querySelector('.float-tools')?.remove();panel?.classList.remove('float-list');body.scrollTop=0;
    const head=panel?.querySelector('.head');
    if(head)head.replaceChildren(el('strong','🧸 포켓OOC'),el('small',VERSION),btn('닫기',close));
    panel?.querySelector('[data-pocket-update-banner]')?.remove();body.replaceChildren();
    body.append(btn('📖 이용안내',()=>showGuide(body),'guide-entry'),btn('📦 보관함 백업',()=>showBackup(body),'guide-entry'),updateCard());
    const sceneCard=sceneStatusCard(),sceneRow=el('label',undefined,'scene-link-toggle'),sceneToggle=el('input');
    sceneToggle.type='checkbox';sceneToggle.checked=sceneLinkPromptEnabled();
    sceneToggle.onchange=()=>{
      if(!saveSceneLinkPreference(sceneToggle.checked?'ask':'solo'))sceneToggle.checked=sceneLinkPromptEnabled();
    };
    sceneRow.append(el('span','삽입 시 서컨 선택창 표시'),sceneToggle);
    sceneCard.append(sceneRow,el('p','OFF여도 서컨 자체의 설정은 바뀌지 않아요. 포켓OOC의 삽입 선택창만 숨겨요.'));
    body.append(sceneCard,el('p','접근 방식','field'));
    for(const [key,label] of [['float','플로팅 아이콘'],['tab','단축어 메뉴 탭']]){
      const line=el('label',undefined,'row'),c=el('input');c.type='checkbox';c.style.width='auto';c.checked=prefs[key];c.onchange=()=>{if(!c.checked&&!prefs[key==='float'?'tab':'float']){c.checked=true;notice('접근 방식은 하나 이상 켜 두어야 해요.');return;}const next={...prefs,[key]:c.checked};try{localStorage.setItem(PREF,JSON.stringify(next));prefs=next;}catch{c.checked=prefs[key];notice('설정을 저장하지 못했어요.');return;}scan();};line.append(c,document.createTextNode(label));body.append(line);
    }
    body.append(btn('돌아가기',render));
  }
  // File operations are initiated by the user and remain on this device.
  function saveBackupFile(snapshot){
    const url=URL.createObjectURL(new Blob([snapshot.text],{type:'application/json;charset=utf-8'}));
    const a=el('a');a.href=url;a.download=snapshot.name;a.style.display='none';
    document.body.append(a);try{a.click();}finally{a.remove();setTimeout(()=>URL.revokeObjectURL(url),60000);}
  }
  function backupFileObject(snapshot){
    if(typeof File!=='function')return null;
    return new File([snapshot.text],snapshot.name,{type:'application/json'});
  }
  function readableBackupFile(file){
    if(typeof file.text==='function')return file.text();
    return new Promise((resolve,reject)=>{const reader=new FileReader();reader.onload=()=>resolve(String(reader.result));reader.onerror=()=>reject(new Error('파일을 읽지 못했어요.'));reader.readAsText(file);});
  }
  function showBackup(body){
    if(editing){notice('편집을 완료한 뒤 백업해 주세요.');return;}
    // The file picker may blur the chat composer and dismiss its slash popup.
    // Keep this screen in Pocket's independent floating panel instead.
    if(mode==='inline'){open('float');body=currentRoot?.querySelector('.body');if(!body)return;}
    const panel=body.closest('.panel'),head=panel?.querySelector('.head');if(!panel||!head)return;
    panel.querySelector('.float-tools')?.remove();panel.classList.remove('float-list');
    panel.querySelector('[data-pocket-update-banner]')?.remove();
    head.replaceChildren(el('strong','📦 보관함 백업'),btn('설정',()=>showSettings(body)),btn('닫기',close));
    body.scrollTop=0;body.replaceChildren();notice('');
    const view=el('div',undefined,'pocket-backup'),origin=currentRoot;
    const alive=()=>currentRoot===origin&&view.isConnected;
    const exportCard=el('section',undefined,'backup-card'),importCard=el('section',undefined,'backup-card');
    const count=el('p','보관함 확인 중…','backup-count'),exportStatus=el('p','','backup-status');
    exportStatus.setAttribute('role','status');
    const exportActions=el('div',undefined,'backup-actions');
    let ready=false,working=false,incoming=null,selection=0,preparing=0;
    const exportButton=btn('백업 파일 저장',()=>{
      if(!ready||working||!storageOK||!alive())return;
      try{saveBackupFile(makeBackup(state));exportStatus.textContent='파일 저장을 요청했어요. 다운로드 또는 파일 앱을 확인해 주세요.';}
      catch(e){exportStatus.textContent=e?.message||'백업 파일 저장에 실패했어요.';}
    },'primary');
    const shareButton=btn('파일 공유',async()=>{
      if(!ready||working||!storageOK||!alive())return;
      try{
        const file=backupFileObject(makeBackup(state));
        if(!file||!navigator.canShare?.({files:[file]})||typeof navigator.share!=='function')throw new Error('이 브라우저에서는 파일 공유를 지원하지 않아요.');
        await navigator.share({files:[file]});
        if(alive())exportStatus.textContent='공유가 완료됐어요.';
      }catch(e){if(alive()&&e?.name!=='AbortError')exportStatus.textContent=e?.message||'파일 공유에 실패했어요.';}
    });
    shareButton.hidden=true;exportButton.disabled=true;shareButton.disabled=true;
    const refreshButton=btn('새로고침',()=>prepareExport(),'backup-refresh');
    const exportTitle=el('div',undefined,'backup-title');exportTitle.append(el('strong','백업하기'),refreshButton);
    exportActions.append(exportButton,shareButton);
    exportCard.append(exportTitle,el('p','공용·모든 채팅방의 OOC를 하나의 JSON 파일로 저장해요.'),count,exportActions,exportStatus);
    const fileInput=el('input');fileInput.type='file';fileInput.accept='.json,application/json';fileInput.hidden=true;fileInput.setAttribute('aria-label','포켓OOC 백업 파일 선택');
    const choose=btn('백업 파일 선택',()=>{if(!working&&alive()){fileInput.value='';fileInput.click();}});
    const preview=el('div',undefined,'backup-preview');preview.hidden=true;
    const filename=el('p','','backup-filename'),counts=el('p','','backup-count'),result=el('p','','backup-status');result.setAttribute('role','status');
    const restore=btn('복원하기',async()=>{
      if(!incoming||working||!alive()||!storageOK)return;
      const chosen=incoming;working=true;syncButtons();result.textContent='보관함에 추가하는 중…';
      // Re-evaluate duplicates under the existing archive's serialized commit.
      const outcome=await commit(items=>mergeBackup(items,chosen));
      working=false;
      if(outcome){
        queueChatColor(true);
        const message=outcome.added+'개 복원 완료 · '+outcome.skipped+'개 건너뜀';
        toast(message);
        if(alive()){incoming=null;preview.hidden=true;result.textContent=message;await prepareExport();}
      }else if(alive()){result.textContent='복원하지 못했어요. 기존 보관함은 유지되며 다시 시도할 수 있어요.';await prepareExport();}
      if(alive())syncButtons();
    },'primary');
    const discard=btn('취소',()=>{if(working)return;selection++;incoming=null;preview.hidden=true;fileInput.value='';result.textContent='';syncButtons();});
    const previewActions=el('div',undefined,'backup-actions');previewActions.append(discard,restore);
    preview.append(filename,counts,el('p','이미 있는 OOC는 수정하거나 덮어쓰지 않아요. 채팅방별 OOC는 기존 채팅방에 복원돼요.'),previewActions);
    importCard.append(el('strong','복원하기'),el('p','이전에 저장한 포켓OOC 백업 파일을 불러와요.'),choose,fileInput,preview,result);
    view.append(exportCard,importCard,el('p','백업 파일에는 OOC 원문과 채팅방 구분 정보가 들어 있어요. 암호화되지 않으니 개인적으로 보관해 주세요.','backup-private'));
    body.append(view);
    function updatePreview(){
      if(!incoming)return;
      if(!storageOK){counts.textContent='현재 보관함을 읽지 못했어요.';return;}
      const plan=mergeBackup(state,incoming);
      counts.textContent=incoming.length+'개 중 '+plan.added+'개 추가 · '+plan.skipped+'개 건너뜀';
    }
    function syncButtons(){
      exportButton.disabled=!ready||!storageOK||working;shareButton.disabled=exportButton.disabled;
      refreshButton.disabled=working;choose.disabled=working;discard.disabled=working;
      restore.disabled=working||!incoming||!storageOK||!mergeBackup(state,incoming).added;
    }
    async function prepareExport(){
      const token=++preparing;ready=false;syncButtons();count.textContent='보관함 확인 중…';
      if(!await load()){
        if(alive()&&token===preparing){count.textContent=storageProblem||'보관함을 읽지 못했어요.';updatePreview();syncButtons();}
        return;
      }
      if(!alive()||token!==preparing)return;
      try{
        const snapshot=makeBackup(state);
        const globalCount=state.filter(x=>!x.room).length;
        count.textContent='전체 '+snapshot.count+'개 · 공용 '+globalCount+'개 · 방별 '+(snapshot.count-globalCount)+'개';
        ready=true;
        try{const file=backupFileObject(snapshot);shareButton.hidden=!(file&&navigator.share&&navigator.canShare?.({files:[file]}));}catch{shareButton.hidden=true;}
      }catch(e){count.textContent=e?.message||'백업을 준비하지 못했어요.';shareButton.hidden=true;}
      updatePreview();syncButtons();
    }
    fileInput.addEventListener('change',async()=>{
      const file=fileInput.files?.[0];if(!file||working||!alive())return;
      const token=++selection;incoming=null;preview.hidden=true;working=true;result.textContent='파일 확인 중…';syncButtons();
      try{
        if(file.size>BACKUP_MAX_BYTES)throw new Error('32MB 이내의 백업 파일을 선택해 주세요.');
        const parsed=parseBackup(await readableBackupFile(file));
        if(!await load())throw new Error(storageProblem||'현재 보관함을 읽지 못했어요.');
        if(!alive()||token!==selection)return;
        incoming=parsed;filename.textContent=file.name;preview.hidden=false;updatePreview();result.textContent=parsed.length?'복원 내용을 확인해 주세요.':'빈 보관함 백업이에요.';
      }catch(e){if(alive()&&token===selection){incoming=null;preview.hidden=true;result.textContent=e?.message||'백업 파일을 확인하지 못했어요.';}}
      finally{working=false;if(alive()&&token===selection)syncButtons();}
    });
    syncButtons();prepareExport();
  }
  function showGuide(body){
    const panel=body.closest('.panel'),head=panel?.querySelector('.head');
    if(head)head.replaceChildren(el('strong','📖 이용안내'),btn('설정',()=>showSettings(body)),btn('닫기',close));
    body.scrollTop=0;body.replaceChildren();
    const guide=el('div',undefined,'pocket-guide');
    const section=(title,lines,note='')=>{
      const box=el('section',undefined,'guide-section');box.append(el('h3',title));
      for(const line of lines)box.append(el('p',line));
      if(note)box.append(el('p',note,'guide-note'));
      guide.append(box);
    };
    section('🩷 포켓OOC란?',[
      '자주 사용하는 OOC를 한곳에 모아 편리하게 관리하고 사용할 수 있는 개인용 보관함이에요.'
    ]);
    section('📥 OOC 보관하기',[
      '단축어 허브 또는 내 단축어에서 ⋯ → 포켓OOC에 담기를 눌러 보관해요.',
      '내 단축어는 원문을 별도로 복사해 보관해요. 크랙의 원래 단축어는 변경하지 않아요.',
      '직접 OOC를 만들거나 보관한 원문을 수정할 수 있어요.',
      '설명은 OOC 목록의 이름 아래에 표시돼요. 카테고리는 만들기·수정 화면에서 직접 추가할 수 있어요.',
      '필터 아이콘을 눌러 저장 범위, 카테고리, 즐겨찾기와 정렬을 선택해요. 카테고리와 즐겨찾기를 함께 선택할 수 있어요.'
    ]);
    section('📂 저장 범위',[
      '공용 · 내 모든 채팅방에서 사용',
      '이 방 · 저장한 채팅방에서만 사용',
      '공용으로 저장해도 다른 랙시에게 공개되지 않아요.'
    ]);
    section('💬 OOC 사용하기',[
      '원문을 그대로 담은 허브 단축어는 /단축어, 내 단축어에서 복사하거나 직접 만들거나 원문을 수정한 OOC는 분홍색 !단축어로 표시돼요.',
      '삽입 후 직접 전송해 주세요. 삽입만으로 답변을 생성하지 않아요.',
      '원문은 최대 2,000자까지 저장할 수 있어요. 목록과 삽입 알림에 원문 글자수를 표시해요.'
    ],'글자수는 공백·줄바꿈을 포함한 기존 원문 계산 기준이에요. 다른 문장과 지침이 포함된 최종 전송 글자수는 달라질 수 있어요.');
    section('🎬 서사컨트롤러 연동',[
      '서컨 없이도 포켓OOC를 사용할 수 있어요.',
      '연동하면 OOC 삽입 시 해당 전송의 서컨 적용 여부를 선택할 수 있어요. 기존 서컨 설정은 그대로 유지돼요.',
      '서컨이 활성화되어 있고 검열저리비켜 옵션을 켜 둔 경우, 이번 전송에서 서컨 OFF를 선택해도 해당 옵션은 유지돼요. 평소 서컨 설정에서 끄면 적용되지 않아요.',
      '연동 여부는 톱니바퀴 설정에서 언제든 변경할 수 있어요.'
    ],'테스트 중 삐이퍼·울랄라에서 종종 평범한 일상 OOC도 검열 안내와 함께 중단된 사례가 있어 이 옵션을 유지하도록 했어요. 서비스의 안전 정책 자체가 해제되거나 응답이 보장되는 것은 아니에요.');
    section('🔒 데이터 보관',[
      'OOC는 현재 브라우저에 저장돼요. 기본 저장 공간이 부족하면 보조 저장소를 이용해요.',
      '설정 → 보관함 백업에서 모든 OOC를 JSON 파일로 저장하거나 복원할 수 있어요. 기존 OOC는 덮어쓰지 않아요.',
      '기기 간 자동 동기화는 지원하지 않아요.',
      '브라우저의 사이트 데이터를 삭제하면 저장한 OOC가 사라질 수 있어요.'
    ]);
    guide.append(el('p','랙시들만의 OOC 저장소 🧸💜','guide-credit'));
    body.append(guide,btn('설정으로 돌아가기',()=>showSettings(body)));
  }
  function renderStandaloneEdit(){
    const item=editing;
    currentRoot.querySelector('.panel')?.remove();currentRoot.querySelector('.editor-scrim')?.remove();
    const scrim=el('div',undefined,'editor-scrim');scrim.setAttribute('aria-hidden','true');
    // Outside taps never discard an unsaved draft.
    const panel=el('section',undefined,'panel editor');panel.setAttribute('role','dialog');panel.setAttribute('aria-modal','true');
    const title=state.some(x=>x.id===item.id)?'OOC 수정':'OOC 만들기';
    panel.setAttribute('aria-label',title);
    const head=el('div',undefined,'head');head.append(el('strong',title),el('small',VERSION));
    const body=el('div',undefined,'body'),status=el('div',undefined,'status');status.setAttribute('role','status');
    const f=el('div',undefined,'foot');
    // Do not propagate typing or tapping to the underlying slash menu.
    for(const type of ['keydown','keyup','click','pointerdown','pointerup'])panel.addEventListener(type,e=>e.stopPropagation());
    panel.append(head,body,status,f);currentRoot.append(scrim,panel);
    const count=el('div',item.text.length+' / 2,000자','count');
    function field(parent,label,key,multi=false){
      const l=el('label',label,'field'),input=el(multi?'textarea':'input');
      input.value=item[key];input.addEventListener('input',()=>{item[key]=input.value;if(key==='text')count.textContent=item.text.length+' / 2,000자';});
      l.append(input);parent.append(l);return input;
    }
    field(body,'이름','title').placeholder='OOC 이름';
    field(body,'설명','description').placeholder='어떤 OOC인지 간단히 적어주세요.';
    body.append(el('p','작성한 설명은 OOC 목록에 표시돼요. (선택 사항)','editor-desc-hint'));
    const options=el('details',undefined,'editor-options');options.open=false;options.append(el('summary','카테고리 · 저장 설정'));body.append(options);
    const catInput=field(options,'카테고리','category');catInput.placeholder='새 카테고리 이름';
    const reuse=categories();if(reuse.length){const chips=categoryStrip(reuse,item.category,v=>{item.category=v;catInput.value=v;},'분류 없음');options.append(chips.strip);catInput.addEventListener('input',()=>chips.select(catInput.value));}
    if(item.author||item.sourceId)options.append(el('p',[item.author?'원작자 '+item.author:'',item.sourceId?'원본 ID '+item.sourceId:''].filter(Boolean).join(' · '),'hint'));
    const l=el('div','저장 범위','field');l.append(roseChoice('저장 범위',[['','공용'],[room(),'현재 채팅방',!room()]],item.room,v=>item.room=v));options.append(l);
    field(body,'OOC 원문','text',true).placeholder='OOC 내용을 입력해 주세요.';body.append(count);
    f.append(btn('취소',finishEdit),btn('저장',async()=>{if(!item.title.trim()||!item.text.trim()){notice('이름과 원문을 입력해 주세요.');return;}if(item.text.length>2000){notice('2,000자 이내로 입력해 주세요. 원문을 자동으로 자르지 않아요.');return;}if(item.room&&item.room!==room()){notice('채팅방이 변경됐어요.');return;}const origin=currentRoot,r=room(),next={...item,title:item.title.trim(),category:clean(item.category).trim(),updated:Date.now()};
      const controls=[...panel.querySelectorAll('button,input,textarea,select')];for(const c of controls)c.disabled=true;
      try{
        const saved=await commit(items=>({items:[...items.filter(x=>x.id!==next.id),next],previous:items.find(x=>x.id===next.id)}));
        if(saved&&room()===r&&currentRoot===origin&&editing===item){syncEditedDraft(saved.previous,next);if(category&&category!==next.category)category=next.category;finishEdit();queueChatColor(true);}
      }finally{for(const c of controls)c.disabled=false;}},'primary'));
    if(!storageOK)notice(storageProblem+' 기존 데이터는 변경하지 않아요.');
    applyPanelSize();attachRoseScroll(panel,body);
  }
  // Keep the native items in their original order. The isolated Pocket button
  // is only interactive after its reserved slot is stable and unobstructed.
  let importUI=null, gesture=null, ghost=null, menuFrame=0;
  const importRectKey=r=>[r.left,r.top,r.width,r.height].join(',');
  const importPoint=(r,x,y)=>Number.isFinite(x)&&Number.isFinite(y)&&x>=r.left&&x<r.right&&y>=r.top&&y<r.bottom;
  const importOverlap=(a,b)=>Math.min(a.right,b.right)-Math.max(a.left,b.left)>.5&&Math.min(a.bottom,b.bottom)-Math.max(a.top,b.top)>.5;
  const importLive=ui=>!!ui&&ui.menu.isConnected&&ui.slot.isConnected&&ui.button.isConnected&&ui.menu.contains(ui.slot)&&visible(ui.menu)&&!ui.menu.closest('[hidden],[aria-hidden="true"],[data-state="closed"]')&&room()===ui.room;
  function removeImportUI(){
    if(!importUI)return;const ui=importUI;importUI=null;ui.button.remove();ui.slot.remove();
    if(menuFrame){cancelAnimationFrame(menuFrame);menuFrame=0;}
  }
  function safeImportRect(ui){
    if(!importLive(ui))return null;
    const r=ui.slot.getBoundingClientRect(),m=ui.menu.getBoundingClientRect();
    if(r.width<24||r.height<24||r.left<m.left-1||r.right>m.right+1||r.top<m.top-1||r.bottom>m.bottom+1)return null;
    // A clipped or overlapping slot is never an import target.
    const vw=document.documentElement.clientWidth||innerWidth,vh=document.documentElement.clientHeight||innerHeight;
    if(r.left<0||r.top<0||r.right>vw||r.bottom>vh)return null;
    const st=getComputedStyle(ui.menu);
    if(st.display==='none'||st.visibility!=='visible'||Number(st.opacity)===0)return null;
    for(const item of ui.menu.querySelectorAll('[role="menuitem"],button,[role="button"]')){
      if(item.closest('[role="menu"]')===ui.menu&&visible(item)&&importOverlap(r,item.getBoundingClientRect()))return null;
    }
    return r;
  }
  function setImportReady(ui,ready){
    if(ui.ready===ready)return;ui.ready=ready;ui.button.style.visibility=ready?'visible':'hidden';ui.button.style.pointerEvents=ready?'auto':'none';ui.button.tabIndex=ready?0:-1;
  }
  function syncImportUI(){
    const ui=importUI;if(!ui)return;
    if(!importLive(ui)){removeImportUI();return;}
    const r=safeImportRect(ui);
    if(!r){ui.rectKey='';setImportReady(ui,false);}
    else{
      const rectKey=importRectKey(r);
      if(ui.rectKey!==rectKey){setImportReady(ui,false);ui.rectKey=rectKey;ui.stableAt=Date.now();ui.button.style.left=r.left+'px';ui.button.style.top=r.top+'px';ui.button.style.width=r.width+'px';ui.button.style.height=r.height+'px';}
      else if(Date.now()-ui.stableAt>=100)setImportReady(ui,true);
    }
    if(!menuFrame)menuFrame=requestAnimationFrame(()=>{menuFrame=0;syncImportUI();});
  }
  function importHit(e,ui){return !!ui&&e.composedPath().includes(ui.button);}
  function exactImportTarget(ui,point){
    if(!ui?.ready||ui!==importUI)return false;
    const r=safeImportRect(ui);if(!r||importRectKey(r)!==ui.rectKey)return false;
    const b=ui.button.getBoundingClientRect();
    if(['left','top','right','bottom'].some(k=>Math.abs(b[k]-r[k])>1))return false;
    const x=point?point.clientX:r.left+r.width/2,y=point?point.clientY:r.top+r.height/2;
    if(!importPoint(r,x,y)||!importPoint(b,x,y))return false;
    // Peek under our isolated overlay. Never import over any native option
    // or over another dialog, even before the next animation-frame update.
    const prev=ui.button.style.pointerEvents;let under;
    try{ui.button.style.pointerEvents='none';under=document.elementFromPoint(x,y);}finally{ui.button.style.pointerEvents=prev;}
    if(!under||!ui.menu.contains(under))return false;
    const native=under.closest('[role="menuitem"],button,[role="button"]');
    return !(native&&ui.menu.contains(native));
  }
  function stopOwn(e){e.stopImmediatePropagation();if(e.cancelable)e.preventDefault();}
  function captureOwn(e){
    const ui=importUI,hit=importHit(e,ui);
    if(ghost&&Date.now()>=ghost.until)ghost=null;
    if(!e.isTrusted){if(hit)stopOwn(e);return;}
    const keyboard=e.type==='keydown'||e.type==='keyup';
    if(keyboard){if(!hit||!['Enter',' '].includes(e.key))return;stopOwn(e);if(e.type==='keydown'&&!e.repeat&&exactImportTarget(ui))pocketImport(ui);return;}
    const point=e.changedTouches?.[0]||e;
    // A new native press must pass through untouched. Keep the guard only
    // for the delayed events belonging to the preceding Pocket gesture.
    if(e.type==='pointerdown'){
      ghost=null;
      if(!hit){gesture=null;return;}
      stopOwn(e);
      gesture={id:e.pointerId,ui,x:e.clientX,y:e.clientY,key:ui.rectKey,valid:e.button===0&&e.isPrimary!==false&&exactImportTarget(ui)};
      return;
    }
    const nearby=ghost&&Date.now()<ghost.until&&Number.isFinite(point.clientX)&&Math.hypot(point.clientX-ghost.x,point.clientY-ghost.y)<30;
    const tail=nearby&&['mousedown','mouseup','click','dblclick','touchend','contextmenu'].includes(e.type);
    if(e.type==='pointermove'){
      if(gesture&&gesture.id===e.pointerId){if(Math.hypot(e.clientX-gesture.x,e.clientY-gesture.y)>=12)gesture.valid=false;stopOwn(e);}
      else if(hit)stopOwn(e);return;
    }
    if(e.type==='pointerup'||e.type==='pointercancel'){
      if(!gesture||gesture.id!==e.pointerId){if(hit)stopOwn(e);return;}
      const g=gesture;gesture=null;stopOwn(e);ghost={x:e.clientX,y:e.clientY,until:Date.now()+650};
      if(e.type==='pointerup'&&g.valid&&g.ui===ui&&hit&&g.key===ui.rectKey&&Math.hypot(e.clientX-g.x,e.clientY-g.y)<12&&exactImportTarget(ui,e))pocketImport(ui);
      return;
    }
    if(!hit&&!gesture&&!tail)return;
    stopOwn(e);
    // Accessible activation produces a trusted click with detail=0.
    // Ordinary mouse/touch clicks alone never import without a valid press.
    if(e.type==='click'&&hit&&!tail&&!gesture&&e.detail===0&&!ghost&&exactImportTarget(ui))pocketImport(ui);
  }
  for(const event of ['pointerdown','pointerup','pointercancel','pointermove','mousedown','mouseup','touchstart','touchend','touchcancel','click','dblclick','keydown','keyup','contextmenu']){
    window.addEventListener(event,captureOwn,{capture:true,passive:false});
  }
  const publicSourceId=id=>typeof id==='string'&&/^[a-f0-9]{24}$/i.test(id);
  const fieldNorm=v=>str(v).normalize('NFC').replace(/\s+/g,' ').trim();
  const titleNorm=v=>fieldNorm(v).replace(/^\/\s*/,'');
  // Collect read-only records from the selected row/modal's React data.
  // Search rows may contain IDs and summaries but no prompt yet.
  function reactRecords(node,output,parents=3,depth=4){
    for(let n=node,i=0;n&&i<parents&&!n.matches(POP);n=n.parentElement,i++){
      for(const key of Object.keys(n)){
        if(key.startsWith('__reactProps$'))collect(n[key],output,120,true);
        if(key.startsWith('__reactFiber$')){let f=n[key];for(let j=0;f&&j<depth;j++,f=f.return)collect(f.memoizedProps,output,120,true);}
      }
    }
    return output;
  }
  function rowHubHint(textCol){
    const lines=(textCol?.innerText||'').split('\n').map(x=>x.trim()).filter(Boolean);
    // A real badge is a separate visible node, not part of a shortcut name.
    const nodes=[...textCol?.querySelectorAll('span,div')||[]];
    const hasHubBadge=nodes.some(n=>!n.children.length&&fieldNorm(n.textContent)==='허브');
    let title=lines[0]||'',rest=lines.slice(1);
    if(hasHubBadge){
      if(/\s+허브$/.test(title)){
        const name=title.replace(/\s+허브$/,'').trim();
        if(nodes.some(n=>!n.children.length&&titleNorm(n.textContent)===titleNorm(name)))title=name;
      }
      else if(rest[0]==='허브'&&rest.length>=3)rest.shift();
    }
    const description=rest[0]||'';
    const author=(rest[1]||'').split(/[·•]/)[0].trim();
    // Some rows include an avatar or decoration in the author's line.
    // Only exact leaf labels on that line can be used, not substring guesses.
    const authorLabels=nodes.filter(n=>!n.children.length).map(n=>fieldNorm(n.textContent))
      .filter(x=>x&&x!==fieldNorm(title)&&x!==fieldNorm(description)&&fieldNorm(author).endsWith(x)&&!/[\p{L}\p{N}]/u.test(fieldNorm(author).slice(0,fieldNorm(author).length-x.length))&&x!=='허브');
    return {title,description,author,authorLabels:[...new Set(authorLabels)]};
  }
  function matchesPublic(record,hint){
    return publicSourceId(record?.sourceId)&&!!hint.title&&titleNorm(record.title)===titleNorm(hint.title)
      &&fieldNorm(record.description)===fieldNorm(hint.description)
      &&(!hint.author||fieldNorm(record.author)===fieldNorm(hint.author)||hint.authorLabels?.includes(fieldNorm(record.author)))
      &&!!(hint.description||hint.author);
  }
  function mergePublicRecords(...maps){
    const combined=new Map();
    for(const map of maps)for(const r of map?.values()||[]){
      if(!publicSourceId(r.sourceId))continue;
      const old=combined.get(r.sourceId)||{};
      combined.set(r.sourceId,{...old,...r,description:r.description||old.description||'',author:r.author||old.author||'',text:r.text||old.text||''});
    }
    return combined;
  }
  function resolveHubSource(hint,extra){
    const records=mergePublicRecords(hint.rowRecords,metadata,cache,extra);
    if(publicSourceId(hint.sourceId)){
      const known=records.get(hint.sourceId);
      // A selected ID is never silently exchanged for a same-name shortcut.
      return known&&matchesPublic(known,hint)?{...hint,...known}:hint;
    }
    const matches=[...records.values()].filter(r=>matchesPublic(r,hint));
    return matches.length===1?{...hint,...matches[0]}:hint;
  }
  function sourceFrom(action){
    const row=action.parentElement;
    const textCol=[...row?.children||[]].find(n=>n!==action&&!n.contains(action));
    const lines=(textCol?.innerText||'').split('\n').map(x=>x.trim()).filter(Boolean);
    const tab=action.closest(POP)?.querySelector('[role="tab"][aria-selected="true"],[role="tab"][data-state="active"]');
    const nativeTab=(tab?.textContent||'').trim();
    const ownHint={title:lines[0]||'',description:lines[1]||''};
    const hint={at:Date.now(),...rowHubHint(textCol),sourceId:'',text:'',nativeTab,ownHint};
    if(!hint.title||nativeTab==='내 단축어')return hint;
    hint.rowRecords=reactRecords(row,new Map());
    return resolveHubSource(hint);
  }
  function sourceKey(source){
    return JSON.stringify([titleNorm(source?.title),fieldNorm(source?.description),fieldNorm(source?.author),source?.sourceId||'',source?.triggerId||'']);
  }
  async function saveHub(source){
    const item=source;
    if(!publicSourceId(item.sourceId)||!item.title||!item.text||!item.text.trim())return false;
    if(item.text.length>2000){trace('over-limit',{length:item.text.length});toast('OOC 원문이 2,000자를 넘어 저장하지 않았어요.');return 'blocked';}
    const data={id:uid(),title:item.title,description:str(item.description),author:str(item.author),sourceId:item.sourceId,text:item.text,nativeOriginal:{text:item.text},room:'',category:'',favorite:false,scene:'inherit',created:Date.now(),updated:Date.now()};
    const saved=await commit(items=>items.some(x=>!x.room&&x.sourceId===item.sourceId)?{items,write:false,duplicate:true}:{items:[...items,data]});
    if(!saved){trace('storage-failed');return 'blocked';}
    toast(saved.duplicate?'이미 포켓OOC에 담긴 단축어예요.':'포켓OOC에 담았어요.');if(currentRoot&&!editing)render();return 'saved';
  }
  const dialogSel='[role="dialog"],dialog[open],[role="alertdialog"]';
  const labelText=v=>str(v).replace(/\*/g,'').replace(/\s+/g,' ').trim();
  function infoCandidates(){
    const dialogs=new Set(document.querySelectorAll(dialogSel));
    // The previous screenshot establishes the exact dialog title, but not its
    // ARIA markup. Support an ordinary modal container without role=dialog.
    for(const h of document.querySelectorAll('h1,h2,h3,h4,[role="heading"],div,span,p')){
      if(h.children.length>2)continue;const heading=h.textContent||'';if(heading.length>32||labelText(heading)!=='단축어 정보')continue;
      for(let n=h,i=0;n&&n!==document.body&&i<9;i++,n=n.parentElement){
        const t=n.textContent||'';
        if(t.includes('단축어 이름')&&t.includes('설명')&&t.includes('프롬프트 본문')&&[...n.querySelectorAll('button,[role="button"]')].some(b=>labelText(b.textContent)==='담기')){dialogs.add(n);break;}
      }
    }
    return [...dialogs];
  }
  function rawValue(node){
    if(!node)return '';
    if(typeof node.value==='string')return node.value;
    const control=node.querySelector?.('input:not([type="hidden"]),textarea,[contenteditable="true"],[role="textbox"]');
    if(control&&control!==node)return rawValue(control);
    return node.children.length&&typeof node.innerText==='string'?node.innerText:node.textContent||'';
  }
  function readLabeled(dialog,name){
    const labels=[...dialog.querySelectorAll('label,span,div,p,h3,h4')].filter(e=>labelText(e.textContent)===name);
    // Most specific labels first: a wrapping div containing just the label
    // is also valid, but prefer the label's actual field if it is associated.
    labels.sort((a,b)=>(a.tagName==='LABEL'?0:1)-(b.tagName==='LABEL'?0:1));
    for(const l of labels){
      const id=l.getAttribute('for'),target=id&&document.getElementById(id);if(target&&dialog.contains(target))return rawValue(target);
      const ctrl=l.querySelector('input,textarea,[contenteditable="true"],[role="textbox"]');if(ctrl)return rawValue(ctrl);
      // Covers a read-only div as well as an input/textarea. Exact field label
      // must precede a single value region, not an entire form/dialog.
      for(const n of [l,l.parentElement]){
        if(!n||n===dialog||labelText(n.textContent)!==name)continue;
        const next=n.nextElementSibling;if(!next||!dialog.contains(next)||next.matches('button,[role="button"]'))continue;
        const value=rawValue(next);if(value&&labelText(value)!==name)return value;
      }
      const parent=l.parentElement;
      if(parent&&parent!==dialog){const candidates=[...parent.children].filter(e=>e!==l&&!e.contains(l)&&!e.matches('button,[role="button"]'));if(candidates.length===1){const v=rawValue(candidates[0]);if(v)return v;}}
    }
    return null;
  }
  function infoDialog(dialog,source){
    const text=dialog.textContent||'';
    const named=text.includes('단축어 정보')&&text.includes('단축어 이름')&&text.includes('프롬프트 본문');
    if(!named)return null;
    let name=readLabeled(dialog,'단축어 이름'),desc=readLabeled(dialog,'설명'),prompt=readLabeled(dialog,'프롬프트 본문');
    const inputs=[...dialog.querySelectorAll('input:not([type="hidden"])')];
    if(inputs.length===2){name=name??rawValue(inputs[0]);desc=desc??rawValue(inputs[1]);}
    const areas=[...dialog.querySelectorAll('textarea,[contenteditable="true"],pre')];if(prompt===null&&areas.length===1)prompt=rawValue(areas[0]);
    const titleOK=typeof name==='string'&&titleNorm(name)===titleNorm(source.title),descOK=typeof desc==='string'&&fieldNorm(desc)===fieldNorm(source.description);
    trace('info-fields',{titleFound:name!==null,titleMatch:titleOK,descriptionFound:desc!==null,descriptionMatch:descOK,promptLength:typeof prompt==='string'?prompt.length:0,controls:{inputs:inputs.length,areas:areas.length}});
    if(!titleOK||!descOK)return null;
    const raw=typeof prompt==='string'&&norm(prompt)!==norm(name)&&norm(prompt)!==norm(desc)?prompt:'';
    return {dialog,text:raw,name,description:desc};
  }
  function closeInfo(dialog){
    const buttons=[...dialog.querySelectorAll('button,[role="button"]')];
    const close=buttons.find(b=>{
      const labels=[b.textContent,b.getAttribute('aria-label'),b.getAttribute('title')].map(labelText);
      if(labels.some(x=>/^(담기|저장|수정|삭제)$/.test(x)))return false;
      return labels.some(x=>/^(닫기|close|단축어 정보 닫기|×|✕)$/i.test(x))||b.hasAttribute('data-radix-dialog-close')||!!b.querySelector('svg.lucide-x,svg[data-lucide="x"]');
    });
    if(!close){trace('close-control-not-found');return false;}
    close.click();trace('close-requested');return true;
  }
  function stopPreview(){const p=pendingPreview;pendingPreview=null;activeSelection=null;if(p){clearTimeout(p.timer);clearTimeout(p.timeout);p.observer?.disconnect();}return p;}
  async function saveVerified(source){
    const item=source;
    if(!publicSourceId(item.sourceId)||!item.text||!item.text.trim())return 'missing';
    return (await saveHub(item))||'missing'; // Close only after a committed save.
  }
  // The native edit form is user-visible. Read only its current controls; never
  // modify the form, its public checkbox, native storage, or press native Save.
  function ownEditCandidates(){
    const result=new Set();
    const matches=d=>visible(d)&&!d.closest('[hidden],[aria-hidden="true"],[data-state="closed"]')&&
      (d.textContent||'').includes('단축어 수정')&&
      ['단축어 이름','설명','프롬프트 본문'].every(t=>(d.textContent||'').includes(t))&&
      [...d.querySelectorAll('button,[role="button"]')].some(b=>visible(b)&&labelText(b.textContent)==='저장')&&
      [...d.querySelectorAll('button,[role="button"]')].some(b=>visible(b)&&labelText(b.textContent)==='취소')&&
      !!d.querySelector('textarea');
    for(const d of document.querySelectorAll(dialogSel))if(matches(d))result.add(d);
    for(const h of document.querySelectorAll('h1,h2,h3,h4,[role="heading"],div,span,p')){
      if(h.children.length>2||labelText(h.textContent)!=='단축어 수정')continue;
      for(let n=h,i=0;n&&n!==document.body&&i<10;i++,n=n.parentElement){
        if(matches(n)){result.add(n);break;}
      }
    }
    const all=[...result];return all.filter(d=>!all.some(other=>other!==d&&d.contains(other)));
  }
  function ownEditValues(dialog,source){
    const inputs=[...dialog.querySelectorAll('input')].filter(x=>visible(x)&&['text','search'].includes(x.type));
    const areas=[...dialog.querySelectorAll('textarea')].filter(visible);
    if(inputs.length!==2||areas.length!==1)return null;
    const name=inputs[0].value,desc=inputs[1].value,prompt=areas[0].value;
    if(!norm(name)||norm(name)!==norm(source.title)||norm(desc)!==norm(source.description)||!prompt.trim())return null;
    return {title:name.trim().replace(/^\/\s*/,''),description:desc,text:prompt};
  }
  async function saveOwnCopy(item){
    if(item.text.length>2000){toast('OOC 원문이 2,000자를 넘어 저장하지 않았어요.');return false;}
    const data={id:uid(),...item,author:'',sourceId:'',nativeOriginal:null,room:'',category:'',favorite:false,scene:'inherit',created:Date.now(),updated:Date.now()};
    const saved=await commit(items=>items.some(x=>!x.room&&!x.sourceId&&norm(x.title)===norm(item.title)&&x.text===item.text&&clean(x.description)===item.description)?{items,write:false,duplicate:true}:{items:[...items,data]});
    if(!saved)return false;
    toast(saved.duplicate?'이미 같은 원문이 포켓OOC에 담겨 있어요.':'내 단축어를 포켓OOC에 담았어요.');if(currentRoot&&!editing)render();return true;
  }
  function pocketOwnImport(ui){
    if(pendingPreview)return;
    const source=ui.source.ownHint;
    if(!source?.title){toast('선택한 단축어를 확인하지 못했어요.');return;}
    const p={kind:'own',source,room:room(),before:new Set(ownEditCandidates()),requested:false,checking:false,at:Date.now()};
    if(p.before.size){toast('기존 단축어 수정창을 먼저 닫아 주세요.');return;}
    pendingPreview=p;toast('내 단축어 원문 확인 중…');
    p.timer=setTimeout(()=>{
      if(pendingPreview!==p||room()!==p.room)return;
      const edit=ui.view;
      if(!edit?.isConnected||edit.closest('[role="menu"]')!==ui.menu||edit.textContent.trim()!=='수정'){
        stopPreview();toast('수정창을 열지 못했어요.');return;
      }
      p.requested=true;
      p.observer=new MutationObserver(()=>{if(p.scanQueued)return;p.scanQueued=true;requestAnimationFrame(()=>{p.scanQueued=false;if(pendingPreview===p)checkPreview();});});
      p.observer.observe(document.body||document.documentElement,{subtree:true,childList:true,characterData:true,attributes:true,attributeFilter:['data-state','value','aria-hidden']});
      p.timeout=setTimeout(()=>checkPreview(true),8500);
      try{edit.click();}catch{stopPreview();toast('수정창을 열지 못했어요.');return;}
      checkPreview();
    },120);
  }
  async function checkOwnPreview(p,expired){
    const dialogs=ownEditCandidates().filter(d=>!p.before.has(d));
    if(dialogs.length===1){
      const dialog=dialogs[0],item=ownEditValues(dialog,p.source);
      if(item){
        const cancel=[...dialog.querySelectorAll('button,[role="button"]')].filter(b=>visible(b)&&!b.disabled&&labelText(b.textContent)==='취소');
        const saved=await saveOwnCopy(item);if(pendingPreview!==p||room()!==p.room)return;stopPreview();
        if(saved){if(cancel.length===1){try{cancel[0].click();}catch{toast('포켓OOC에 담았어요. 수정창은 직접 닫아 주세요.');}}else toast('포켓OOC에 담았어요. 수정창은 직접 닫아 주세요.');}
        return;
      }
    }
    if(expired||Date.now()-p.at>8500){stopPreview();toast('원문을 자동으로 확인하지 못했어요. 수정창이 열려 있다면 직접 닫아 주세요.');}
  }
  let importBusy=false;
  async function pocketImport(ui){
    if(importBusy)return;
    if(ui.kind==='own'){pocketOwnImport(ui);return;}
    if(pendingPreview)return;
    const source=resolveHubSource(ui.source);
    activeSelection=source;
    trace('selected',{titleKnown:!!source.title,descriptionKnown:!!source.description,authorKnown:!!source.author,idKnown:!!source.sourceId,cachedPrompt:!!findRecord(source),metadataCount:metadata.size,cacheCount:cache.size});
    const candidate=source;
    if(publicSourceId(candidate.sourceId)&&candidate.text&&candidate.text.trim()){
      importBusy=true;
      try{await saveVerified(candidate);}finally{importBusy=false;activeSelection=null;}
      return;
    }
    if(!source.title){activeSelection=null;toast('선택한 단축어를 확인하지 못했어요.');return;}
    const p={source,room:room(),before:new Set(infoCandidates().filter(visible)),at:Date.now(),saved:false,requested:false,checking:false};
    pendingPreview=p;toast('프롬프트 원문 확인 중…');
    // v0.0.5's original read-only view.click() path. No native save click.
    p.timer=setTimeout(()=>{
      if(pendingPreview!==p||room()!==p.room)return;
      const view=ui.view,menu=ui.menu;
      if(!view?.isConnected||view.closest('[role="menu"]')!==menu||view.textContent.trim()!=='프롬프트 보기'){
        trace('preview-menu-unavailable');stopPreview();toast('원문 보기 메뉴를 열지 못했어요.');return;
      }
      p.requested=true;trace('opening-read-only-preview');
      p.observer=new MutationObserver(()=>{if(p.scanQueued)return;p.scanQueued=true;requestAnimationFrame(()=>{p.scanQueued=false;if(pendingPreview===p)checkPreview();});});
      p.observer.observe(document.body||document.documentElement,{subtree:true,childList:true,characterData:true,attributes:true,attributeFilter:['data-state','value','aria-hidden']});
      p.timeout=setTimeout(()=>checkPreview(true),8500);
      try{view.click();}catch{trace('preview-click-error');stopPreview();toast('원문 보기 실행에 실패했어요.');return;}
      checkPreview();
    },120);
  }
  function recoverPreviewSource(dialog,result,source){
    if(publicSourceId(source.sourceId)||!result.text.trim())return source;
    const records=reactRecords(dialog,new Map(),1,4);
    const controls=[...dialog.querySelectorAll('input:not([type="hidden"]),textarea,[contenteditable="true"],[role="textbox"],pre')].slice(0,6);
    for(const node of controls)reactRecords(node,records,1,4);
    // Do not bind any unrelated or merely similarly named record. The
    // selected row's identity AND the displayed body must all match.
    const possible=[...mergePublicRecords(source.rowRecords,metadata,cache,records).values()].filter(r=>matchesPublic(r,source));
    const exact=possible.filter(r=>r.text===result.text);
    // If another same-identity record has an as-yet unread body, don't assume
    // that the one record with text must be the selected one.
    if(exact.length!==1||possible.some(r=>r.sourceId!==exact[0].sourceId&&!r.text.trim()))return source;
    return {...source,...exact[0]};
  }
  async function checkPreview(expired=false){
    const p=pendingPreview;if(!p||!p.requested||p.checking)return;p.checking=true;
    try{
      if(p.room!==room()){stopPreview();return;}
      if(p.kind==='own'){await checkOwnPreview(p,expired);return;}
      let source=resolveHubSource(p.source);
      if(publicSourceId(source.sourceId)){p.source=source;activeSelection=source;}
      const all=infoCandidates().filter(d=>!p.before.has(d)&&visible(d));
      if(all.length)p.sawDialog=true;
      const matched=all.map(d=>infoDialog(d,source)).filter(Boolean);
      const matches=matched.filter(m=>!matched.some(other=>other!==m&&m.dialog.contains(other.dialog)));
      if(matches.length===1){
        const result=matches[0],d=result.dialog;p.matchedDialog=true;
        if(result.text.trim())p.sawText=true;
        source=recoverPreviewSource(d,result,source);
        if(publicSourceId(source.sourceId)){
          p.source=source;activeSelection=source;
          const body=result.text.trim()?result.text:(source.text||'');
          if(body.trim()){
            const status=await saveVerified({...source,text:body});
            if(pendingPreview!==p||room()!==p.room)return;
            if(status==='saved'){
              const closed=closeInfo(d);stopPreview();if(!closed)toast('포켓OOC에 담았어요. 정보창은 직접 닫아 주세요.');return;
            }
            if(status==='blocked'){stopPreview();return;}
          }
        }
      }
      if(expired||Date.now()-p.at>8500){
        const diagnostic=!p.sawDialog?'정보창 확인 실패 (DIALOG)':!p.matchedDialog?'단축어 이름·설명 확인 실패 (MATCH)':!publicSourceId(source.sourceId)?'단축어 원본 ID 확인 실패 (ID)':!p.sawText?'프롬프트 본문 확인 실패 (TEXT)':'단축어 확인 실패 (CHECK)';
        stopPreview();toast(diagnostic);
      }
    }finally{p.checking=false;}
  }
  onObserved=()=>checkPreview();
  // Scene Controller's verified v0.10.0 shadow panel uses #panel.hidden.
  // Keep Pocket's floating launcher out of an open Scene panel without
  // changing either application's z-index, drag position or stored settings.
function nativeMenuRect(e){if(!e?.isConnected||e.closest('[hidden],[inert],[aria-hidden="true"],[data-state="closed"]'))return null;const st=getComputedStyle(e);if(st.display==='none'||st.visibility!=='visible'||Number(st.opacity)===0||st.pointerEvents==='none')return null;const r=e.getBoundingClientRect(),w=document.documentElement.clientWidth||innerWidth,h=document.documentElement.clientHeight||innerHeight;if(Math.min(r.right,w)-Math.max(r.left,0)<24||Math.min(r.bottom,h)-Math.max(r.top,0)<24)return null;return r;}
function nativeMenuOpen(){const html=document.documentElement,w=html.clientWidth||innerWidth;
 if([...document.querySelectorAll('dialog[open],[role="dialog"],[role="alertdialog"],[aria-modal="true"],[data-radix-dialog-content],[data-vaul-drawer]')].some(e=>{const r=nativeMenuRect(e);return r&&r.width>=24&&r.height>=24;}))return true;
 // PC Base marks its own open overlay regions; a permanent desktop left sidebar is not a popup.
 if([...document.querySelectorAll('[data-cpb-region="right"][data-cpb-open],[data-cpb-region="left"][data-cpb-open]')].some(e=>nativeMenuRect(e)))return true;
 const right='main .border-l.border-outline_tertiary,[data-cpb-region="right"],main [class*="w-[260px]"]';
 const isRight=e=>{const r=nativeMenuRect(e);return r&&r.width>120&&r.height>=180&&r.left<w-100&&r.right>=w-32&&r.width<=Math.min(640,w*.98)&&!/^(MAIN|BODY|HTML)$/.test(e.tagName);};
 if([...document.querySelectorAll(right)].some(e=>isRight(e)&&/채팅방 설정|스토리 고급 설정|유저 사칭 방지|나의 크래커|키보드 단축키/.test(e.textContent||'')))return true;
 // Fallback for native menu class changes: require two exact menu labels and a right-edge panel.
 for(const label of document.querySelectorAll('main p,main span,main h2,main h3,main [role="heading"]')){if(label.closest('[data-message-group-id],.wrtn-markdown, [data-slash-command-suggestion-popup]')||label.childElementCount||! /^(스토리 고급 설정|나의 크래커|채팅방 설정)$/.test((label.textContent||'').trim()))continue;for(let e=label.parentElement,n=0;e&&n<8;n++,e=e.parentElement){if(e.matches('main')||e.querySelector('.__chat_input_textarea,[data-message-group-id]'))break;if(isRight(e)&&/유저 사칭 방지|상황 이미지 보기|키보드 단축키|유저 노트/.test(e.textContent||''))return true;}}
 if(w<=820&&[...document.querySelectorAll('.bg-sidebar,[data-crack-ui-mobile-chat-list-popover="1"],[data-crack-ui-chat-list-panel="1"]')].some(e=>{const r=nativeMenuRect(e);return r&&r.width>120&&r.height>180&&r.left<32&&r.right>100&&!e.querySelector('.__chat_input_textarea');}))return true;
 return false;}
  let watchedScenePanel=null,scenePanelObserver=null;
  let launcherBlocked=false,launcherFrame=0;
  function queueLauncherSync(){if(launcherFrame)return;launcherFrame=requestAnimationFrame(()=>{launcherFrame=0;syncSceneLauncher();});}
  function syncSceneLauncher(){
    const sceneHost=document.getElementById('scene-controller-host');
    const panel=sceneHost?.shadowRoot?.getElementById('panel')||null;
    if(panel!==watchedScenePanel){
      scenePanelObserver?.disconnect();watchedScenePanel=panel;
      if(panel){scenePanelObserver=new MutationObserver(syncSceneLauncher);scenePanelObserver.observe(panel,{attributes:true,attributeFilter:['hidden']});}
      else scenePanelObserver=null;
    }
    const open=!!panel?.isConnected&&!panel.hidden&&visible(panel);
    const releaseOpen=!!document.getElementById('scene-release-0898')||!!document.getElementById('pocket-ooc-release')||!!sceneHost?.shadowRoot?.querySelector('.n8overlay');
    launcherBlocked=!!room()&&(open||releaseOpen||sceneHost?.style.visibility==='hidden'||nativeMenuOpen());
    const hide=!room()||!prefs.float||launcherBlocked;
    if(launcher.hidden!==hide)launcher.hidden=hide;
    // Do not discard typed/saved OOC data or change a Joahbar registration.
    if(launcherBlocked&&drag){try{launcher.releasePointerCapture(drag.id);}catch{}drag=null;}
    // Preserve any Pocket panel underneath a native modal, not above it.
    const floating=currentRoot&&mode!=='inline'?currentRoot.host:null;
    if(floating){const conceal=launcherBlocked?'hidden':'';if(floating.style.visibility!==conceal)floating.style.visibility=conceal;}

  }
  function scan(){
    if(lastRoom!==room()){sceneChoices.clear();lastRoom=room();queueChatColor(true);stopPreview();removeImportUI();close();scope='all';category='';search='';menuSource=null;}
    syncSceneLauncher();
    syncSceneConnectionUI();queueSceneIntro();
    if(currentRoot&&(!currentRoot.host.isConnected||(inlinePopup&&(!inlinePopup.contains(inlineTabs)||!visible(inlinePopup)||inlinePopup.getAttribute('data-state')==='closed'))))close();
    if(inlinePopup)queueShortcutFit();
    for(const pop of document.querySelectorAll(POP)){
      const tabs=pop.querySelector('[role="tablist"]');if(!tabs)continue;const existing=tabs.querySelector('[data-pocket-ooc-tab]');if(existing){if(existing.hidden===prefs.tab)existing.hidden=!prefs.tab;styleTab(existing,tabs);continue;}if(!prefs.tab)continue;
      const b=btn('포켓OOC',e=>{e.stopPropagation();if(currentRoot&&mode==='inline'&&pop.contains(currentRoot.host))close();else open('inline',pop);});b.dataset.pocketOocTab='1';b.setAttribute('aria-pressed','false');
      b.addEventListener('mousedown',e=>{const c=composer();if(c&&(document.activeElement===c||c.contains(document.activeElement)))e.preventDefault();});
      tabs.style.overflowX='auto';b.style.cssText='flex:none;white-space:nowrap;background:transparent;border:0;padding:0 8px 8px;font-size:14px;';tabs.append(b);styleTab(b,tabs);
    }
    syncImportUI();
    for(const menu of document.querySelectorAll('[role="menu"][data-state="open"],[role="menu"]')){
      if(!visible(menu)||menu.getAttribute('data-state')==='closed'||importUI||!menuSource||Date.now()-menuSource.at>10000)continue;
      const opts=[...menu.querySelectorAll('[role="menuitem"],button')].filter(e=>e.closest('[role="menu"]')===menu);
      const option=label=>opts.find(e=>e.textContent.trim()===label);
      const hubView=option('프롬프트 보기'),report=option('신고'),mine=option('내 단축어에 담기');
      const edit=option('수정'),pin=option('고정')||option('고정 해제')||option('고정해제'),remove=option('삭제');
      const hub=!!(hubView&&mine&&report);
      const own=menuSource.nativeTab==='내 단축어'&&!!(edit&&pin&&remove)&&!hubView&&!mine&&!report;
      if(!hub&&!own)continue;
      const kind=hub?'hub':'own',view=hub?hubView:edit,anchorItem=hub?report:remove;
      const anchor=anchorItem.closest('[role="menuitem"]')||anchorItem;
      if(anchor.parentElement?.closest('[role="menuitem"],button'))continue;
      const triggerId=menu.getAttribute('aria-labelledby');if(triggerId&&menuSource.triggerId&&triggerId!==menuSource.triggerId)continue;
      const source={...menuSource};
      const slot=el('div');slot.dataset.pocketOocImport='1';slot.setAttribute('aria-hidden','true');slot.style.cssText='display:block;width:100%;height:38px;min-height:38px;flex-shrink:0;pointer-events:none;';
      const b=el('button','포켓OOC에 담기','import-action');b.type='button';b.setAttribute('aria-label','포켓OOC에 담기');
      const nativeStyle=getComputedStyle(view);
      b.style.color=nativeStyle.color;b.style.fontFamily=nativeStyle.fontFamily;b.style.fontSize=nativeStyle.fontSize;b.style.fontWeight=nativeStyle.fontWeight;b.style.lineHeight=nativeStyle.lineHeight;b.style.paddingLeft=nativeStyle.paddingLeft;b.style.paddingRight=nativeStyle.paddingRight;

      // Append after native options; do not insert before Delete or Report.
      // Start hidden so the browser cannot target the new button while layout moves.
      b.style.visibility='hidden';b.style.pointerEvents='none';b.tabIndex=-1;
      anchor.parentElement.append(slot);shadow.append(b);
      importUI={menu,slot,button:b,source,view,kind,room:room(),ready:false};syncImportUI();break;
    }
    checkPreview();
  }
  function captureSource(e){
    const a=e.composedPath().find(n=>n instanceof Element&&n.matches(ACTION));
    if(a&&a.closest(POP)){const next=sourceFrom(a);next.triggerId=a.querySelector('button[aria-label="더보기"]')?.id||'';if(importUI&&sourceKey(importUI.source)!==sourceKey(next))removeImportUI();if(pendingPreview&&(pendingPreview.kind==='own'?norm(next.title)!==norm(pendingPreview.source.title):sourceKey(next)!==sourceKey(pendingPreview.source)))stopPreview();menuSource=next;queue();}
  }
  window.addEventListener('pointerdown',captureSource,true);
  window.addEventListener('click',captureSource,true);
  document.addEventListener('click',e=>{const t=e.target;if(inlinePopup&&t instanceof Element&&t.closest(POP+' [role="tab"]')&&!t.closest('[data-pocket-ooc-tab]'))close();},true);
  let pending=false;function queue(){if(pending)return;pending=true;requestAnimationFrame(()=>{pending=false;scan();});}
  const observer=new MutationObserver(ms=>{if(ms.some(m=>[...m.addedNodes,...m.removedNodes].some(n=>n.nodeType===1&&!n.matches?.('[data-pocket-ooc-tab],[data-pocket-ooc-import],[data-pocket-ooc-panel]'))||m.type==='attributes'))queue();});
  observer.observe(document.body||document.documentElement,{childList:true,subtree:true,attributes:true,attributeFilter:['data-state','aria-selected']});
  const launcherWatch=new MutationObserver(records=>{
    if(records.some(m=>{const t=m.target;return t instanceof Element&&!t.closest('#pocket-ooc-host,[data-message-group-id],[contenteditable],[data-pocket-ooc-panel]')&&t.id!=='scene-count';}))queueLauncherSync();
  });
  launcherWatch.observe(document.body||document.documentElement,{subtree:true,childList:true,attributes:true,attributeFilter:['class','style','hidden','inert','aria-hidden','aria-modal','data-state','data-cpb-open','open']});
  window.addEventListener('resize',queueLauncherSync,{passive:true});
  window.visualViewport?.addEventListener('resize',queueLauncherSync,{passive:true});
  setInterval(()=>{if(!document.hidden)syncSceneLauncher();},500);
  addEventListener('popstate',queue);
  let archiveRefreshPending=false;
  async function refreshArchive(){
    if(archiveRefreshPending)return;archiveRefreshPending=true;
    const before=JSON.stringify(state),wasOK=storageOK;
    try{await load();if(before!==JSON.stringify(state)||wasOK!==storageOK){queueChatColor(true);if(!editing&&currentRoot?.querySelector('.compact-list'))renderAtScroll();}}
    finally{archiveRefreshPending=false;}
  }
  try{archiveChannel=new BroadcastChannel(ARCHIVE_DB);archiveChannel.onmessage=()=>refreshArchive();}catch{}
  addEventListener('storage',e=>{if(e.key===KEY)refreshArchive();});
  window.addEventListener('focus',refreshArchive);
  document.addEventListener('visibilitychange',()=>{queue();if(!document.hidden)refreshArchive();});setInterval(()=>{if(!document.hidden&&(lastRoom!==room()||pendingPreview))queue();},750);
  // Presentation only: color a complete known !alias on a rendered user
  // message. Never modify its text, its hidden OOC, the editor, or a native
  // slash command. A recognized local alias must match an item in Pocket.
  const CHAT_GROUP='[data-message-group-id]';
  const CHAT_USER='.rounded-lg.break-all,[data-role="user"],[data-message-role="user"],[data-author-role="user"]';
  const CHAT_ASSIST='[data-role="assistant"],[data-message-role="assistant"],[data-author-role="assistant"]';
  const COLOR_EXCLUDE='[contenteditable],textarea,pre,code,button,[role="dialog"],[data-scene-hidden],[data-pocket-ooc-panel]';
  const chatColorStyle=el('style',`
    [data-pocket-chat-color="dark"],[data-pocket-chat-color="dark"] :is(span,strong,em,b,i,a){color:#e69ab3!important;font-weight:600!important}
    [data-pocket-chat-color="light"],[data-pocket-chat-color="light"] :is(span,strong,em,b,i,a){color:#a64c72!important;font-weight:600!important}
  `);
  (document.head||document.documentElement).append(chatColorStyle);
  const colorDirty=new Set();let colorFrame=0,colorAll=true;
  function userMessageGroup(g,n){
    if(!g||!n||n.closest(COLOR_EXCLUDE)||n.closest(CHAT_ASSIST)||g.matches(CHAT_ASSIST))return false;
    const badge=g.querySelector('.memo-turn-badge');
    if(badge&&/답변/.test(badge.textContent))return false;
    return !!(n.closest(CHAT_USER)||g.matches(CHAT_USER)||badge&&/턴/.test(badge.textContent));
  }
  function colorTheme(n){
    // The site's actual current text tone is more reliable than system
    // color scheme when a separate theme extension is enabled.
    // Prefer the actual nontransparent background of this message.
    for(let e=n,i=0;e&&i<9;e=e.parentElement,i++){
      const bg=getComputedStyle(e).backgroundColor.match(/[\d.]+/g);
      if(bg&&bg.length>=3&&(bg.length<4||Number(bg[3])>=.8)){
        const lum=.2126*Number(bg[0])+.7152*Number(bg[1])+.0722*Number(bg[2]);return lum<128?'dark':'light';
      }
    }
    const rgb=getComputedStyle(n.parentElement||n).color.match(/[\d.]+/g);
    if(rgb&&rgb.length>=3){
      const lum=.2126*Number(rgb[0])+.7152*Number(rgb[1])+.0722*Number(rgb[2]);return lum>=128?'dark':'light';
    }
    return document.documentElement.classList.contains('dark')||matchMedia('(prefers-color-scheme:dark)').matches?'dark':'light';
  }
  // Display only: compare the visible label rather than raw markdown or OOC body.
  function displayAlias(s){
    return String(s||'').normalize('NFC').replace(/[\u200b\ufeff]/g,'').replace(/\s+/g,' ').trim();
  }
  function colorGroup(g,aliases){
    if(!g?.isConnected)return;
    const marked=[...g.querySelectorAll('[data-pocket-chat-color]')];
    if(!marked.length&&!String(g.textContent||'').includes('!'))return;
    const desired=new Set();
    // Prefer the actual rendered markdown body; if a theme uses a different
    // container, safely fall back to the innermost complete matching element.
    const badge=g.querySelector('.memo-turn-badge');
    if(badge&&/답변/.test(badge.textContent)||g.matches(CHAT_ASSIST)){
      marked.forEach(n=>n.removeAttribute('data-pocket-chat-color'));return;
    }
    const candidates=[...g.querySelectorAll('.wrtn-markdown p,.wrtn-markdown, p, span, div')].filter(n=>{
      if(n.closest(CHAT_GROUP)!==g||!userMessageGroup(g,n)||n.querySelector(COLOR_EXCLUDE))return false;
      const raw=displayAlias(n.textContent);
      if(!raw.startsWith('!'))return false;
      // Hidden rendering metadata can be included in textContent.  Use
      // visible text for the complete-label match; never color mixed prose.
      const shown=typeof n.innerText==='string'&&n.getClientRects().length?displayAlias(n.innerText):raw;
      return aliases.has(shown);
    });
    for(const n of candidates){
      // If both a parent and its child match, color the innermost element
      // and leave controls/containers unchanged.
      if(candidates.some(other=>other!==n&&n.contains(other)))continue;
      desired.add(n);
      const tone=colorTheme(n);
      if(n.getAttribute('data-pocket-chat-color')!==tone)n.setAttribute('data-pocket-chat-color',tone);
    }
    for(const n of marked)if(!desired.has(n))n.removeAttribute('data-pocket-chat-color');
  }
  function queueChatColor(all=false){
    if(all)colorAll=true;if(colorFrame||document.hidden)return;
    colorFrame=requestAnimationFrame(()=>{
      colorFrame=0;
      const r=room(),aliases=new Set(state.filter(x=>!x.room||x.room===r).map(x=>displayAlias(localAlias(x.title))));
      const groups=colorAll?[...document.querySelectorAll(CHAT_GROUP)]:[...colorDirty];colorAll=false;colorDirty.clear();
      for(const g of groups)try{colorGroup(g,aliases);}catch{}
    });
  }
  const chatColorObserver=new MutationObserver(ms=>{
    let changed=false;
    for(const m of ms){
      const t=m.target.nodeType===1?m.target:m.target.parentElement;
      if(!t||t.closest(COLOR_EXCLUDE))continue;
      const g=t.closest(CHAT_GROUP);
      if(g){
        if(g.querySelector('[data-pocket-chat-color]')||!g.matches(CHAT_ASSIST)&&!/답변/.test(g.querySelector('.memo-turn-badge')?.textContent||'')){
          colorDirty.add(g);changed=true;
        }
        continue;
      }
      if(m.type==='childList')for(const n of m.addedNodes)if(n.nodeType===1&&!n.closest(COLOR_EXCLUDE)){
        if(n.matches(CHAT_GROUP)){colorDirty.add(n);changed=true;}
        for(const nested of n.querySelectorAll(CHAT_GROUP)){colorDirty.add(nested);changed=true;}
      }
    }
    if(changed)queueChatColor();
  });
  chatColorObserver.observe(document.body||document.documentElement,{subtree:true,childList:true,characterData:true});
  document.addEventListener('visibilitychange',()=>{queueChatColor(true);if(!document.hidden)syncSceneConnectionUI();});
  setInterval(()=>{if(!document.hidden&&currentRoot?.querySelector('[data-pocket-scene-status]'))syncSceneConnectionUI();},1000);

  // Public release metadata, no credentials; never execute downloaded code.
  let updateBusy=false,updateLast=0,updateVersion='',updateState='waiting',updateSignalTimer=0,signaledVersion='';
  const updateMountAt=Date.now();
  function semanticNewer(a,b){
    const x=a.split('.').map(Number),y=b.split('.').map(Number);
    for(let i=0;i<3;i++){if(x[i]!==y[i])return x[i]>y[i];}return false;
  }
  async function publicHeader(res){
    if(!res.body?.getReader)return (await res.text()).slice(0,8192);
    const reader=res.body.getReader(),decoder=new TextDecoder();let text='';
    try{while(text.length<8192){const {value,done}=await reader.read();if(done){text+=decoder.decode();break;}text+=decoder.decode(value,{stream:true});if(text.includes('// ==/UserScript=='))break;}return text.slice(0,8192);}
    finally{try{reader.cancel().catch(()=>{});}catch{}}
  }
  function paintUpdateCard(card){
    const t=card.querySelector('[data-pocket-update-status]'),a=card.querySelector('a');
    t.textContent=updateVersion?'v'+updateVersion+' · 새 버전 출시':updateState==='latest'?'v'+VERSION+' · 최신 버전':updateState==='failed'?'v'+VERSION+' · 업데이트 확인 실패':updateState==='checking'?'v'+VERSION+' · 확인 중…':'v'+VERSION;
    a.hidden=!updateVersion;
  }
  function updateCard(){
    const card=el('section',undefined,'scene-link-card');
    const status=el('p');status.dataset.pocketUpdateStatus='1';status.setAttribute('role','status');
    const link=el('a','업데이트 설치');link.href=UPDATE_URL;link.target='_blank';link.rel='noopener noreferrer';link.style.cssText='display:block;text-align:center;padding:8px;border-radius:9px;background:#b46383;color:#fff;text-decoration:none;margin-top:6px';
    card.append(el('strong','🧸 업데이트'),status,btn('업데이트 확인',()=>checkUpdate(true)),link);paintUpdateCard(card);return card;
  }
  function paintUpdateUI(){
    const t=currentRoot?.querySelector('[data-pocket-update-status]');
    if(t)paintUpdateCard(t.parentElement);
    const panel=currentRoot?.querySelector('.panel'),body=panel?.querySelector('.body');
    if(!panel||!body)return;
    const existing=panel.querySelector('[data-pocket-update-banner]');
    // Display the install link only on the list when a real newer version exists.
    if(!updateVersion||!(panel.classList.contains('float-list')||panel.classList.contains('compact'))||t){existing?.remove();return;}
    const banner=existing||el('a');
    banner.dataset.pocketUpdateBanner='1';banner.href=UPDATE_URL;banner.target='_blank';banner.rel='noopener noreferrer';
    banner.style.cssText='flex:none;display:block;padding:5px 9px;background:#f5d7e3;color:#754354;text-align:center;font-size:12px;text-decoration:none;font-weight:600';
    banner.textContent='🧸 v'+updateVersion+' 새 버전 출시 · 설치하기';
    if(!existing)panel.insertBefore(banner,body);
  }
  function clearUpdateSignal(){
    clearTimeout(updateSignalTimer);updateSignalTimer=0;signaledVersion='';
    launcher.removeAttribute('data-pocket-update');
    for(const c of [...launcher.classList])if(c.startsWith('pocket-update-'))launcher.classList.remove(c);
    versionDot.hidden=true;
  }
  function syncUpdateSignal(v){
    if(updateVersion!==v){clearUpdateSignal();updateVersion=v;}
    if(!v||signaledVersion===v||updateSignalTimer)return;
    updateSignalTimer=setTimeout(()=>{
      updateSignalTimer=0;if(updateVersion!==v||!launcher.isConnected)return;
      signaledVersion=v;launcher.classList.add('pocket-update-'+v.replace(/\./g,'-'));
      launcher.dataset.pocketUpdate=v;versionDot.hidden=false;
    },Math.max(0,12000-(Date.now()-updateMountAt)));
  }
  async function checkUpdate(manual=false){
    if(!room()||document.hidden||updateBusy||(!manual&&Date.now()-updateLast<5000))return;
    updateBusy=true;updateLast=Date.now();updateState='checking';paintUpdateUI();
    const controller=new AbortController(),timeout=setTimeout(()=>controller.abort(),12000);
    try{
      const res=await fetch(UPDATE_URL+'?t='+Date.now(),{cache:'no-store',credentials:'omit',referrerPolicy:'no-referrer',signal:controller.signal});
      if(!res.ok)throw Error('http');
      const h=await publicHeader(res);
      const v=h.match(/^\s*\/\/\s*@version\s+(\d+\.\d+\.\d+)\s*$/m)?.[1];
      if(!v||!h.includes('// ==UserScript==')||!h.includes('local.crack.pocket-ooc'))throw Error('header');
      syncUpdateSignal(semanticNewer(v,VERSION)?v:'');
      updateState='latest';
      if(manual)toast(updateVersion?'포켓OOC v'+updateVersion+' 업데이트가 있어요.':'최신 버전이에요!');
    }catch{updateState='failed';if(manual)toast('업데이트를 확인하지 못했어요. 잠시 후 다시 시도해 주세요.');}
    finally{clearTimeout(timeout);updateBusy=false;paintUpdateUI();}
  }
  const RELEASE_NOTES=[
    ['🧸 단축어 담기 오류 수정','채팅 입력창의 자동검색 결과에서도 포켓OOC에 단축어를 담을 수 있도록 수정했어요.'],
    ['📦 보관함 백업','모든 OOC를 파일로 백업하고 복원할 수 있어요. 기존 OOC는 덮어쓰지 않고 중복은 건너뛰어요.']
  ];
  const updateSeenKey=KEY+'.release.seen.'+VERSION;
  let releaseSeen=false,releaseOverlay=null,releaseRoom='',releaseStart=Date.now();
  function alreadySeen(){try{return releaseSeen||localStorage.getItem(updateSeenKey)==='1';}catch{return releaseSeen;}}
  function releaseIdle(){
    if(!room()||document.hidden||currentRoot||launcherBlocked||!prefs.sceneSetupDone||editing||document.getElementById('scene-release-0898')||document.getElementById('pocket-ooc-release'))return false;
    if(document.querySelector('[data-slash-command-suggestion-popup][data-state="open"]')||[...document.querySelectorAll(POP)].some(n=>visible(n)&&n.getAttribute('data-state')!=='closed'))return false;
    const e=composer(),active=document.activeElement;
    if(!e||active===e||e.contains(active)||active?.matches?.('input,textarea,select,[contenteditable=true]')||getText(e).trim())return false;
    return ![...document.querySelectorAll('main button')].some(b=>visible(b)&&!b.disabled&&/생성\s*(?:중단|취소)|답변\s*(?:중단|취소)|응답\s*(?:중단|취소)|전송\s*중단|stop generating|stop generation|^중단$/i.test((b.getAttribute('aria-label')||b.title||b.textContent||'').trim()));
  }
  function showReleaseNotice(){
    if(alreadySeen()||releaseOverlay||!releaseIdle())return;
    const overlay=el('div');overlay.id='pocket-ooc-release';overlay.style.cssText='position:fixed;inset:0;z-index:2147483647;pointer-events:auto';const sr=overlay.attachShadow({mode:'open'});
    const style=el('style',`
      :host{font:14px system-ui,-apple-system,sans-serif;color:#603947}*{box-sizing:border-box}.back{position:absolute;inset:0;display:grid;place-items:center;background:#160d14bb;padding:14px}.card{width:min(360px,100%);max-height:88vh;max-height:88dvh;display:flex;flex-direction:column;background:#fff8fa;border:1px solid #e9bdcc;border-radius:22px;padding:16px;box-shadow:0 8px 32px #0005;overflow:hidden}.head{display:flex;align-items:center;gap:10px}.brand{display:grid;place-items:center;background:#f5d8e4;border-radius:13px;width:47px;height:47px;font-size:26px;flex:none}.title{font-size:19px;font-weight:bold}.sub{font-size:12px;color:#98687a;margin-top:4px}.scroll{margin-top:12px;border-top:1px solid #efd0dc;min-height:0;overflow:auto;overscroll-behavior:contain}.heading{font-weight:700;font-size:16px;margin:12px 0}.item{background:#f9e4eb;border-radius:13px;padding:10px;margin-bottom:8px}.item b{font-size:14px}.item p{font-size:13px;line-height:1.5;margin:4px 0 0;color:#754354}.ok{font:600 14px system-ui;border:0;background:#b46383;color:white;padding:12px;border-radius:10px;cursor:pointer;margin-top:8px}.foot{font-size:11px;color:#98687a;text-align:center;margin-top:10px}
    `);
    const back=el('div',undefined,'back'),card=el('section',undefined,'card');card.setAttribute('role','dialog');card.setAttribute('aria-modal','true');card.setAttribute('aria-label','포켓OOC 업데이트 안내');
    const head=el('div',undefined,'head'),titles=el('div');titles.append(el('div','포켓OOC','title'),el('div','v'+VERSION+(VERSION==='0.1.0'?' 정식 출시되었어요! 💜':' 업데이트가 완료됐어요! 💜'),'sub'));head.append(el('div','🧸','brand'),titles);
    const scroll=el('div',undefined,'scroll');scroll.append(el('div','✦ 업데이트 내용','heading'));
    for(const [title,body] of RELEASE_NOTES){const box=el('section',undefined,'item');box.append(el('b',title),el('p',body));scroll.append(box);}
    const dismiss=()=>{releaseSeen=true;try{localStorage.setItem(updateSeenKey,'1');}catch{}overlay.remove();releaseOverlay=null;syncSceneLauncher();};
    card.append(head,scroll,btn('확인했어요 💜',dismiss,'ok'),el('div','랙시들만의 OOC 저장소 🧸💜','foot'));back.append(card);sr.append(style,back);
    for(const name of ['pointerdown','pointerup','mousedown','mouseup','click','touchstart','touchend','keydown'])overlay.addEventListener(name,e=>{e.stopPropagation();if(name==='keydown'&&e.key==='Escape')dismiss();});
    document.body.append(overlay);releaseOverlay=overlay;releaseRoom=room();syncSceneLauncher();
  }
  function releaseTick(){
    if(releaseOverlay&&(room()!==releaseRoom||document.hidden)){releaseOverlay.remove();releaseOverlay=null;syncSceneLauncher();}
    if(!releaseOverlay&&Date.now()-releaseStart>=3500&&!alreadySeen())showReleaseNotice();
  }
  function updateWake(){if(!document.hidden){checkUpdate();releaseTick();}}
  document.addEventListener('visibilitychange',updateWake);window.addEventListener('focus',updateWake);setInterval(updateWake,30000);setInterval(releaseTick,750);
  checkUpdate();

  queueChatColor(true);
  scan();
  }
  if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',boot,{once:true});else boot();
})();
