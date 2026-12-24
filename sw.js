'use strict';
const ROOT=new URL(self.registration.scope), REPO='https://api.github.com/repos/creepykittyuwu/moth-tea/contents/', CONFIG='wardrobe.creepykittyuwu.moth-tea.sessionConfig';
const sessions=new Map(), pending=new Map(), ended=new Set();
self.addEventListener('install',e=>e.waitUntil(self.skipWaiting()));
self.addEventListener('activate',e=>e.waitUntil(self.clients.claim()));
function validSid(s){return typeof s==='string'&&/^[0-9a-f-]{36}$/i.test(s)}
self.addEventListener('message',e=>{const d=e.data||{};if(!validSid(d.sid)||!e.source?.url||!e.source.url.startsWith(ROOT.href))return;if(d.type==='kiss-start'&&typeof d.token==='string'&&d.token){ended.delete(d.sid);sessions.set(d.sid,d.token);e.ports[0]?.postMessage({ok:true})}else if(d.type==='kiss-end'){ended.add(d.sid);if(ended.size>256)ended.delete(ended.values().next().value);sessions.delete(d.sid);clearSessionCache(d.sid)}});
async function recover(sid){if(ended.has(sid))return null;if(sessions.has(sid))return sessions.get(sid);if(pending.has(sid))return pending.get(sid);const task=(async()=>{const clients=await self.clients.matchAll({type:'window',includeUncontrolled:true});const pages=clients.filter(c=>c.url.startsWith(ROOT.href)&&!c.url.includes('/app/'));if(!pages.length)return null;return new Promise(resolve=>{let remaining=pages.length,done=false;const ports=[];const finish=t=>{if(done)return;done=true;clearTimeout(timer);for(const p of ports)p.close();if(t&&!ended.has(sid))sessions.set(sid,t);resolve(ended.has(sid)?null:t)};const timer=setTimeout(()=>finish(null),1600);for(const c of pages){const mc=new MessageChannel();ports.push(mc.port1);mc.port1.onmessage=e=>{if(typeof e.data?.token==='string'&&e.data.token)finish(e.data.token);else if(--remaining===0)finish(null)};c.postMessage({type:'kiss-token-request',sid},[mc.port2])}})})();pending.set(sid,task);try{return await task}finally{pending.delete(sid)}}
const mime={html:'text/html; charset=utf-8',js:'application/javascript; charset=utf-8',css:'text/css; charset=utf-8',json:'application/json; charset=utf-8',png:'image/png',jpg:'image/jpeg',jpeg:'image/jpeg',webp:'image/webp',gif:'image/gif',svg:'image/svg+xml',mp3:'audio/mpeg',ogg:'audio/ogg',wav:'audio/wav',woff2:'font/woff2',ico:'image/x-icon'};
function allowed(path){return /^(?:index\.html|archive\.html|classic\.html|wardrobe\.json|music\.json|[\w-]+\.(?:js|css|json)|(?:images|thumbs|heroes|music)\/[\w./%() -]+)$/i.test(path)&&!path.split('/').some(s=>s==='.'||s==='..'||!s)}
function patch(s){return s.replace(/localStorage\.(getItem|setItem|removeItem)\('wdg'/g,(_,m)=>"sessionStorage."+m+"('"+CONFIG+"'").replace(/localStorage\.(getItem|setItem|removeItem)\('(wd|wdd|wdp|wdt|wdb)'/g,(_,m,k)=>"localStorage."+m+"('wardrobe.creepykittyuwu.moth-tea."+k+"'").replace("const IDB_N='wardrobe:'+location.pathname.replace(/index\\.html$/,'')","const IDB_N='wardrobe.creepykittyuwu.moth-tea.db'");}
function response(body,status,type='text/plain; charset=utf-8'){return new Response(body,{status,headers:{'Content-Type':type,'Cache-Control':'no-store','Referrer-Policy':'no-referrer','X-Content-Type-Options':'nosniff'}})}

// Private, per-session memory cache. Never use CacheStorage or persistent disk caching.
const MAX_BYTES=160*1024*1024, MAX_ENTRIES=1500, MAX_ENTRY=3*1024*1024;
const memory=new Map(), inflight=new Map();let used=0, active=0;
const wait=[];
function drop(key){const v=memory.get(key);if(v){used-=v.bytes;memory.delete(key)}}
function clearSessionCache(sid){for(const k of memory.keys())if(k.startsWith(sid+'|'))drop(k);for(const k of inflight.keys())if(k.startsWith(sid+'|'))inflight.delete(k)}
function ttl(path){if(/^(?:thumbs|heroes)\//i.test(path))return 60*60*1000;if(/^images\//i.test(path))return 60*60*1000;if(/\.(?:js|css|html)$/i.test(path))return 5*60*1000;return 0}
function readMemory(key){const v=memory.get(key);if(!v)return null;if(Date.now()>=v.expires){drop(key);return null}memory.delete(key);memory.set(key,v);return v}
function saveMemory(key,v,age){if(!age||v.bytes>MAX_ENTRY)return;drop(key);memory.set(key,{...v,expires:Date.now()+age});used+=v.bytes;while(used>MAX_BYTES||memory.size>MAX_ENTRIES)drop(memory.keys().next().value)}
function schedule(fn,priority){return new Promise((resolve,reject)=>{wait.push({fn,priority,resolve,reject});wait.sort((a,b)=>a.priority-b.priority);pump()})}
function pump(){while(active<8&&wait.length){const job=wait.shift();active++;Promise.resolve().then(job.fn).then(job.resolve,job.reject).finally(()=>{active--;pump()})}}
function priority(path){return /\.html$/i.test(path)?0:/\.(?:js|css|json)$/i.test(path)?1:2}
function asResponse(v){return response(v.body,v.status,v.type)}
async function asset(sid,t,path,{force=false,warm=false}={}){
 const key=sid+'|'+path,age=ttl(path);
 if(!age||force)drop(key);
 else {const cached=readMemory(key);if(cached)return cached}
 if(inflight.has(key))return inflight.get(key);
 const job=schedule(async()=>{
  if(ended.has(sid)||sessions.get(sid)!==t)return {body:'Закрытый гардероб',status:401,type:'text/plain; charset=utf-8',bytes:0};
  try{
   const url=REPO+path.split('/').map(encodeURIComponent).join('/');
   const r=await fetch(url,{headers:{Authorization:'Bearer '+t,Accept:'application/vnd.github.raw+json'},cache:'no-store',referrerPolicy:'no-referrer'});
   if(!r.ok)return {body:'GitHub HTTP '+r.status,status:r.status,type:'text/plain; charset=utf-8',bytes:0};
   const ext=path.split('.').pop().toLowerCase(),type=mime[ext]||'application/octet-stream';
   const body=ext==='html'||ext==='js'?patch(await r.text()):await r.arrayBuffer();
   if(ended.has(sid)||sessions.get(sid)!==t)return {body:'Закрытый гардероб',status:401,type:'text/plain; charset=utf-8',bytes:0};
   const v={body,status:200,type,bytes:typeof body==='string'?body.length*2:body.byteLength};
   saveMemory(key,v,age);return v;
  }catch{return {body:'Не удалось загрузить файл',status:502,type:'text/plain; charset=utf-8',bytes:0}}
 },warm?3:priority(path));
 inflight.set(key,job);
 try{return await job}finally{if(inflight.get(key)===job)inflight.delete(key)}
}
async function serve(sid,path,req){
 const t=await recover(sid);if(!t)return response('Закрытый гардероб. Вернись на страницу входа.',401);
 if(!allowed(path))return response('Not found',404);
 const force=new URL(req.url).searchParams.has('r');
 return asResponse(await asset(sid,t,path,{force}));
}
const warmPaths=['heroes/key/gallery.css','heroes/key/doors.js','heroes/key/gallery.js','heroes/v/nielle/poster.css','heroes/v/nielle/poster.js'];
async function warmStart(sid){const t=await recover(sid);if(!t)return;await Promise.allSettled(warmPaths.map(path=>asset(sid,t,path,{warm:true})))}
self.addEventListener('fetch',e=>{const u=new URL(e.request.url);if(u.origin!==ROOT.origin||!u.pathname.startsWith(ROOT.pathname+'app/'))return;const tail=u.pathname.slice((ROOT.pathname+'app/').length),slash=tail.indexOf('/');if(slash<0)return;const sid=tail.slice(0,slash);if(!validSid(sid))return;let path;try{path=decodeURIComponent(tail.slice(slash+1))||'index.html'}catch{return e.respondWith(response('Bad path',400))}e.respondWith(serve(sid,path,e.request));if(path==='index.html'&&e.request.mode==='navigate')e.waitUntil(warmStart(sid))});
