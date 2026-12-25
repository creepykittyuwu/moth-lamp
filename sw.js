'use strict';
const ROOT=new URL(self.registration.scope), REPO='https://api.github.com/repos/creepykittyuwu/moth-tea/contents/', CONFIG='wardrobe.creepykittyuwu.moth-tea.sessionConfig';
const sessions=new Map(), pending=new Map(), ended=new Set();
self.addEventListener('install',e=>e.waitUntil(self.skipWaiting()));
self.addEventListener('activate',e=>e.waitUntil(self.clients.claim()));
function validSid(s){return typeof s==='string'&&/^[0-9a-f-]{36}$/i.test(s)}
self.addEventListener('message',e=>{const d=e.data||{};if(!validSid(d.sid)||!e.source?.url||!e.source.url.startsWith(ROOT.href))return;if(d.type==='kiss-start'&&typeof d.token==='string'&&d.token){ended.delete(d.sid);vaults.clear();sessions.set(d.sid,d.token);setKeep(d.sid,d.keep);e.ports[0]?.postMessage({ok:true})}else if(d.type==='kiss-end'){ended.add(d.sid);if(ended.size>256)ended.delete(ended.values().next().value);sessions.delete(d.sid);keeps.delete(d.sid);metas.delete(d.sid);clearSessionCache(d.sid)}});
// A phone may put this worker to sleep and answer slowly when it wakes: ask the login page again before giving up.
async function recover(sid){let t=null;for(let i=0;i<3&&!t&&!ended.has(sid);i++)t=await ask(sid);return t}
async function ask(sid){if(ended.has(sid))return null;if(sessions.has(sid))return sessions.get(sid);if(pending.has(sid))return pending.get(sid);const task=(async()=>{const clients=await self.clients.matchAll({type:'window',includeUncontrolled:true});const pages=clients.filter(c=>c.url.startsWith(ROOT.href)&&!c.url.includes('/app/'));if(!pages.length)return null;return new Promise(resolve=>{let remaining=pages.length,done=false;const ports=[];const finish=(t,keep)=>{if(done)return;done=true;clearTimeout(timer);for(const p of ports)p.close();if(t&&!ended.has(sid)){sessions.set(sid,t);setKeep(sid,keep)}resolve(ended.has(sid)?null:t)};const timer=setTimeout(()=>finish(null),1600);for(const c of pages){const mc=new MessageChannel();ports.push(mc.port1);mc.port1.onmessage=e=>{if(typeof e.data?.token==='string'&&e.data.token)finish(e.data.token,e.data.keep);else if(--remaining===0)finish(null)};c.postMessage({type:'kiss-token-request',sid},[mc.port2])}})})();pending.set(sid,task);try{return await task}finally{pending.delete(sid)}}
const mime={html:'text/html; charset=utf-8',js:'application/javascript; charset=utf-8',css:'text/css; charset=utf-8',json:'application/json; charset=utf-8',png:'image/png',jpg:'image/jpeg',jpeg:'image/jpeg',webp:'image/webp',gif:'image/gif',svg:'image/svg+xml',mp3:'audio/mpeg',ogg:'audio/ogg',wav:'audio/wav',woff2:'font/woff2',ico:'image/x-icon'};
function allowed(path){return /^(?:index\.html|archive\.html|classic\.html|wardrobe\.json|music\.json|[\w-]+\.(?:js|css|json)|(?:images|thumbs|heroes|music)\/[\w./%() -]+)$/i.test(path)&&!path.split('/').some(s=>s==='.'||s==='..'||!s)}
function patch(s){return s.replace(/localStorage\.(getItem|setItem|removeItem)\('wdg'/g,(_,m)=>"sessionStorage."+m+"('"+CONFIG+"'").replace(/localStorage\.(getItem|setItem|removeItem)\('(wd|wdd|wdp|wdt|wdb)'/g,(_,m,k)=>"localStorage."+m+"('wardrobe.creepykittyuwu.moth-tea."+k+"'").replace("const IDB_N='wardrobe:'+location.pathname.replace(/index\\.html$/,'')","const IDB_N='wardrobe.creepykittyuwu.moth-tea.db'");}
function response(body,status,type='text/plain; charset=utf-8'){return new Response(body,{status,headers:{'Content-Type':type,'Cache-Control':'no-store','Referrer-Policy':'no-referrer','X-Content-Type-Options':'nosniff'}})}

// Pictures and styles stay on this device between visits, encrypted (AES-GCM) with a key made from the access key:
// without the access key they cannot be read. Only when "remember on this device" is on; forgetting the key deletes them.
// The catalogue (wardrobe.json) and the pages themselves are never stored here.
const DISK='moth-lamp-store.', DISK_MAX=2500, keeps=new Set(), vaults=new Map(), checking=new Set();
function setKeep(sid,k){if(k===true)keeps.add(sid);else keeps.delete(sid)}
const hex=b=>[...new Uint8Array(b)].map(x=>x.toString(16).padStart(2,'0')).join('');
function vault(t){let v=vaults.get(t);if(!v){v=(async()=>{const enc=new TextEncoder(),base=await crypto.subtle.importKey('raw',enc.encode(t),'HKDF',false,['deriveKey']);
 const mk=(info,alg,use)=>crypto.subtle.deriveKey({name:'HKDF',hash:'SHA-256',salt:enc.encode('moth-lamp'),info:enc.encode(info)},base,alg,false,use);
 const [aes,mac]=await Promise.all([mk('data',{name:'AES-GCM',length:256},['encrypt','decrypt']),mk('name',{name:'HMAC',hash:'SHA-256',length:256},['sign'])]);
 const sign=async x=>hex(await crypto.subtle.sign('HMAC',mac,enc.encode(x))),name=DISK+(await sign('store')).slice(0,16);
 for(const n of await caches.keys())if(n.startsWith(DISK)&&n!==name)await caches.delete(n);
 return {aes,sign,cache:await caches.open(name)}})();v.catch(()=>vaults.delete(t));vaults.set(t,v)}return v}
function storable(path,ver){return /^(?:images|thumbs|heroes)\//i.test(path)&&(!/\.(?:js|css|json)$/i.test(path)||!!ver)}
const slotUrl=async(v,path,ver)=>new URL('__store/'+await v.sign(path+'?'+ver),ROOT).href;
async function diskRead(t,path,ver){try{const v=await vault(t),r=await v.cache.match(await slotUrl(v,path,ver));if(!r)return null;
 const raw=new Uint8Array(await r.arrayBuffer()),body=await crypto.subtle.decrypt({name:'AES-GCM',iv:raw.slice(0,12)},v.aes,raw.slice(12));
 return {body,status:200,type:r.headers.get('x-type'),bytes:body.byteLength,etag:r.headers.get('x-etag')||'',at:+r.headers.get('x-at')||0}}catch{return null}}
let puts=0;
async function diskWrite(sid,t,path,ver,x){try{if(!keeps.has(sid)||ended.has(sid)||x.bytes>MAX_ENTRY)return;const v=await vault(t),iv=crypto.getRandomValues(new Uint8Array(12));
 const data=typeof x.body==='string'?new TextEncoder().encode(x.body):x.body,sealed=await crypto.subtle.encrypt({name:'AES-GCM',iv},v.aes,data);
 await v.cache.put(await slotUrl(v,path,ver),new Response(new Blob([iv,sealed]),{headers:{'x-type':x.type,'x-etag':x.etag||'','x-at':String(Date.now())}}));
 if(++puts%100===0){const k=await v.cache.keys();for(const q of k.slice(0,Math.max(0,k.length-DISK_MAX)))await v.cache.delete(q)}}catch{}}
// A stored copy is shown at once; whether it is still current is asked quietly afterwards (an unchanged file costs nothing).
function recheck(sid,t,path,ver,old){const key=sid+'|'+path;if(Date.now()-old.at<(/^images\//i.test(path)?24*60:10)*60*1000||checking.has(key))return null;checking.add(key);
 return (async()=>{if(/^images\//i.test(path)&&old.etag){const l=await listing(sid,t);if(l&&l[path.slice(7)]===bare(old.etag))return diskWrite(sid,t,path,ver,old)}
 return schedule(async()=>{if(ended.has(sid)||sessions.get(sid)!==t)return;let x=old.etag?await download(t,path,old.etag).catch(()=>null):null;
  if(!x)x=await download(t,path);if(x.status===304)x={...old};else if(x.status!==200)return;else saveMemory(key,x,ttl(path));await diskWrite(sid,t,path,ver,x)},5)})().catch(()=>{}).finally(()=>checking.delete(key))}
// One lost answer must not leave a hole in the page: a stalled, refused or failed request is asked again.
const GIVE_UP=20000, PAUSE=[500,1500,4000], sleep=ms=>new Promise(r=>setTimeout(r,ms));
async function download(t,path,etag){
 for(let i=0;;i++){let v=null;
  try{v=await once(t,path,etag)}catch(e){if(i>=PAUSE.length)throw e}
  if(v&&(i>=PAUSE.length||!(v.status===403||v.status===429||v.status>=500)))return v;
  await sleep(PAUSE[i])}}
async function once(t,path,etag){
 const headers={Authorization:'Bearer '+t,Accept:'application/vnd.github.raw+json'};if(etag)headers['If-None-Match']=etag;
 const r=await fetch(REPO+path.split('/').map(encodeURIComponent).join('/'),{headers,cache:'no-store',referrerPolicy:'no-referrer',signal:AbortSignal.timeout(/\.json$/i.test(path)?90000:GIVE_UP)});
 if(etag&&r.status===304)return {status:304};
 if(!r.ok)return {body:'GitHub HTTP '+r.status,status:r.status,type:'text/plain; charset=utf-8',bytes:0};
 const ext=path.split('.').pop().toLowerCase(),type=mime[ext]||'application/octet-stream';
 const body=ext==='html'||ext==='js'?patch(await r.text()):await r.arrayBuffer();
 return {body,status:200,type,bytes:typeof body==='string'?body.length*2:body.byteLength,etag:r.headers.get('etag')||''}}

// Pictures travel in packs of a dozen: asking GitHub for every picture separately costs a round trip or two each.
// thumbs/index.json says which picture lies where; the folder listing says which pictures have changed since they were packed
// (those, new ones and lone ones are fetched directly). A pack is cut up while it is still coming in.
const TREE=REPO.replace(/contents\/$/,'git/trees/main:images'), metas=new Map(), packs=new Map(), bare=e=>String(e||'').replace(/^W\//,'').replace(/"/g,'');
const META_AGE=10*60*1000, capped=(p,ms)=>Promise.race([p,sleep(ms).then(()=>null)]);
function metaPart(sid,t,name,get){let m=metas.get(sid);if(!m)metas.set(sid,m={});const have=m[name];if(have&&(have.busy||Date.now()-have.at<META_AGE))return have.old&&have.busy?Promise.resolve(have.old):have.job;
 const slot=m[name]={busy:true,at:Date.now(),old:have?.value||null};
 slot.job=(async()=>{const path='thumbs/__'+name;let old=null;
  if(keeps.has(sid)&&!slot.old){const x=await diskRead(t,path,'');if(x){try{old={value:JSON.parse(new TextDecoder().decode(x.body)),at:x.at}}catch{}}}
  if(old&&Date.now()-old.at<META_AGE){slot.at=old.at;slot.busy=false;return slot.value=old.value}
  const value=await get().catch(()=>null);slot.busy=false;
  if(!value){slot.at=Date.now()-META_AGE+30000;return slot.value=slot.old||old?.value||null}
  slot.at=Date.now();slot.value=value;const text=JSON.stringify(value);diskWrite(sid,t,path,'',{body:text,bytes:text.length,type:'application/json'});return value})();
 return slot.job}
async function getJson(t,url,accept){const r=await fetch(url,{headers:{Authorization:'Bearer '+t,Accept:accept},cache:'no-store',referrerPolicy:'no-referrer',signal:AbortSignal.timeout(GIVE_UP)});if(!r.ok)throw Error(r.status);return r.json()}
const packIndex=(sid,t)=>metaPart(sid,t,'index',async()=>{const j=await getJson(t,REPO+'thumbs/index.json','application/vnd.github.raw+json'),o={};
 j.packs.forEach(([n,l])=>{let at=0;l.forEach(([p,len,sha])=>{o[p]=[n,at,len,sha];at+=len})});return o});
const listing=(sid,t)=>metaPart(sid,t,'tree',async()=>{const j=await getJson(t,TREE,'application/vnd.github+json');if(j.truncated)return null;const o={};j.tree.forEach(x=>o[x.path]=x.sha);return o});
function warmMeta(sid,t){return Promise.all([packIndex(sid,t),listing(sid,t)])}
const kind=b=>b[0]===0x52?'image/webp':b[0]===0x89?'image/png':b[0]===0x47?'image/gif':'image/jpeg';
let asked=[],timer=0;
// null: this picture has to be fetched directly
async function fromPack(sid,t,path){
 const [idx,tree]=await Promise.all([capped(packIndex(sid,t),6000),capped(listing(sid,t),6000)]),name=path.slice(7),e=idx&&idx[name];
 if(!e||tree&&tree[name]!==e[3])return null;
 const run=packs.get(sid+'|'+e[0]);if(run)return run.want(name);
 return new Promise(resolve=>{asked.push({sid,t,name,pack:e[0],idx,resolve});if(!timer)timer=setTimeout(share,30)})}
function share(){timer=0;const all=asked;asked=[];const g=new Map();all.forEach(q=>{const k=q.sid+'|'+q.pack;g.set(k,[...(g.get(k)||[]),q])});
 for(const [k,l] of g){const run=packs.get(k)||(l.length>2?openPack(l[0].sid,l[0].t,l[0].pack,l[0].idx):null);l.forEach(q=>q.resolve(run?run.want(q.name):null))}}
function openPack(sid,t,pack,idx){
 const key=sid+'|'+pack,parts=Object.entries(idx).filter(([,e])=>e[0]===pack).map(([n,e])=>({n,at:e[1],end:e[1]+e[2],sha:e[3]})).sort((a,b)=>a.at-b.at),got=new Map();
 parts.forEach(p=>got.set(p.n,new Promise(r=>p.done=r)));
 const run={want:n=>got.get(n)||Promise.resolve(null)};packs.set(key,run);
 const work=async()=>{if(ended.has(sid)||sessions.get(sid)!==t)return;const stop=new AbortController();let idle=setTimeout(()=>stop.abort(),GIVE_UP);
  try{const r=await fetch(REPO+'thumbs/'+pack+'.bin',{headers:{Authorization:'Bearer '+t,Accept:'application/vnd.github.raw+json'},cache:'no-store',referrerPolicy:'no-referrer',signal:stop.signal});if(!r.ok)throw Error(r.status);
   const total=parts[parts.length-1].end,buf=new Uint8Array(total),rd=r.body.getReader();let have=0,k=0;
   for(;;){const {done,value}=await rd.read();if(done)break;clearTimeout(idle);idle=setTimeout(()=>stop.abort(),GIVE_UP);if(have+value.length>total)throw Error('size');buf.set(value,have);have+=value.length;
    while(k<parts.length&&parts[k].end<=have){const p=parts[k++],b=buf.slice(p.at,p.end),x={body:b.buffer,status:200,type:kind(b),bytes:b.length,etag:p.sha};if(ended.has(sid))return;
     const tree=metas.get(sid)?.tree?.value;if(!tree||tree[p.n]===p.sha){saveMemory(sid+'|images/'+p.n,x,ttl('images/'));p.done(x);saves.push(diskWrite(sid,t,'images/'+p.n,'',x))}else p.done(null)}}}
  catch{}finally{clearTimeout(idle);parts.forEach(p=>p.done(null))}};
 const saves=[];run.end=schedule(work,2).catch(()=>{}).then(()=>{parts.forEach(p=>p.done(null));packs.delete(key);return Promise.allSettled(saves)});return run}

// Per-session memory cache on top of it.
const MAX_BYTES=160*1024*1024, MAX_ENTRIES=1500, MAX_ENTRY=3*1024*1024;
const memory=new Map(), inflight=new Map();let used=0, active=0;
const wait=[];
function drop(key){const v=memory.get(key);if(v){used-=v.bytes;memory.delete(key)}}
function clearSessionCache(sid){for(const k of memory.keys())if(k.startsWith(sid+'|'))drop(k);for(const k of inflight.keys())if(k.startsWith(sid+'|'))inflight.delete(k)}
function ttl(path){if(/^(?:thumbs|heroes)\//i.test(path))return 60*60*1000;if(/^images\//i.test(path))return 60*60*1000;if(/\.(?:js|css|html)$/i.test(path))return 5*60*1000;return 0}
function readMemory(key){const v=memory.get(key);if(!v)return null;if(Date.now()>=v.expires){drop(key);return null}memory.delete(key);memory.set(key,v);return v}
function saveMemory(key,v,age){if(!age||v.bytes>MAX_ENTRY)return;drop(key);memory.set(key,{...v,expires:Date.now()+age});used+=v.bytes;while(used>MAX_BYTES||memory.size>MAX_ENTRIES)drop(memory.keys().next().value)}
// Of equal jobs the latest screen goes first: what is being looked at now does not wait for what was left behind.
function schedule(fn,priority){return new Promise((resolve,reject)=>{wait.push({fn,priority,resolve,reject,age:-Math.floor(Date.now()/250)});wait.sort((a,b)=>a.priority-b.priority||a.age-b.age);pump()})}
function pump(){while(active<14&&wait.length){const job=wait.shift();active++;Promise.resolve().then(job.fn).then(job.resolve,job.reject).finally(()=>{active--;pump()})}}
function priority(path){return /\.html$/i.test(path)?0:/\.(?:js|css|json|woff2)$/i.test(path)?1:/^heroes\//i.test(path)?2:3}
function asResponse(v){return response(v.body,v.status,v.type)}
async function asset(sid,t,path,{force=false,warm=false,orig=false,ver='',bg=null}={}){
 const key=sid+'|'+path+(orig?'?orig':''),age=ttl(path);
 if(!age||force)drop(key);
 else {const cached=readMemory(key);if(cached)return cached}
 if(inflight.has(key))return inflight.get(key);
 const net=()=>schedule(async()=>{
  if(ended.has(sid)||sessions.get(sid)!==t)return {body:'Закрытый гардероб',status:401,type:'text/plain; charset=utf-8',bytes:0};
  try{
   const v=await download(t,path);
   if(ended.has(sid)||sessions.get(sid)!==t)return {body:'Закрытый гардероб',status:401,type:'text/plain; charset=utf-8',bytes:0};
   if(v.status!==200)return v;
   if(!orig&&storable(path,ver)){const w=diskWrite(sid,t,path,ver,v);bg?.(w)}
   saveMemory(key,v,age);return v;
  }catch{return {body:'Не удалось загрузить файл',status:502,type:'text/plain; charset=utf-8',bytes:0}}
 },warm?4:priority(path));
 const job=(async()=>{if(!force&&!orig&&keeps.has(sid)&&storable(path,ver)){const old=await diskRead(t,path,ver);if(old&&!ended.has(sid)&&sessions.get(sid)===t){saveMemory(key,old,age);const c=recheck(sid,t,path,ver,old);if(c)bg?.(c);return old}}
  if(!force&&!orig&&/^images\//i.test(path)){const x=await fromPack(sid,t,path);const run=packs.size?[...packs.values()].map(p=>p.end):[];if(run.length)bg?.(Promise.all(run));if(x&&!ended.has(sid)&&sessions.get(sid)===t)return x}
  return net()})();
 inflight.set(key,job);
 try{return await job}finally{if(inflight.get(key)===job)inflight.delete(key)}
}
async function serve(sid,path,req,bg){
 const t=await recover(sid);if(!t)return response('Закрытый гардероб. Вернись на страницу входа.',401);
 if(!allowed(path))return response('Not found',404);
 const q=new URL(req.url).searchParams,force=q.has('r'),orig=q.has('orig');
 if(path==='index.html'||path==='wardrobe.json')bg?.(warmMeta(sid,t));
 return asResponse(await asset(sid,t,path,{force,orig,ver:q.get('v')||'',bg}));
}
self.addEventListener('fetch',e=>{const u=new URL(e.request.url);if(u.origin!==ROOT.origin||!u.pathname.startsWith(ROOT.pathname+'app/'))return;const tail=u.pathname.slice((ROOT.pathname+'app/').length),slash=tail.indexOf('/');if(slash<0)return;const sid=tail.slice(0,slash);if(!validSid(sid))return;let path;try{path=decodeURIComponent(tail.slice(slash+1))||'index.html'}catch{return e.respondWith(response('Bad path',400))}let done;e.waitUntil(new Promise(r=>done=r));const jobs=[],answer=serve(sid,path,e.request,p=>jobs.push(p));e.respondWith(answer);answer.catch(()=>{}).then(()=>Promise.allSettled(jobs)).then(done);});
