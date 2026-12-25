'use strict';
const ROOT=new URL(self.registration.scope), REPO='https://api.github.com/repos/creepykittyuwu/moth-tea/contents/', CONFIG='wardrobe.creepykittyuwu.moth-tea.sessionConfig';
const sessions=new Map(), pending=new Map(), ended=new Set();
self.addEventListener('install',e=>e.waitUntil(self.skipWaiting()));
self.addEventListener('activate',e=>e.waitUntil(self.clients.claim()));
function validSid(s){return typeof s==='string'&&/^[0-9a-f-]{36}$/i.test(s)}
self.addEventListener('message',e=>{const d=e.data||{};if(!validSid(d.sid)||!e.source?.url||!e.source.url.startsWith(ROOT.href))return;if(d.type==='kiss-start'&&typeof d.token==='string'&&d.token){ended.delete(d.sid);vaults.clear();sessions.set(d.sid,d.token);setKeep(d.sid,d.keep);if(d.later)awaitLists(d.token);
 const port=e.ports[0];e.waitUntil?.((async()=>{port?.postMessage({ok:true,have:!!(d.ask&&d.keep===true&&await diskRead(d.token,'index.html',''))})})())}
 else if(d.type==='kiss-lists'&&sessions.has(d.sid)){takeLists(sessions.get(d.sid),d.lists,d.at);e.waitUntil?.(Promise.allSettled([warmMeta(d.sid,sessions.get(d.sid)),renew(d.sid,sessions.get(d.sid))]))}else if(d.type==='kiss-end'){ended.add(d.sid);if(ended.size>256)ended.delete(ended.values().next().value);sessions.delete(d.sid);keeps.delete(d.sid);metas.delete(d.sid);clearSessionCache(d.sid)}});
// A phone may put this worker to sleep and answer slowly when it wakes: ask the login page again before giving up.
async function recover(sid){let t=null;for(let i=0;i<3&&!t&&!ended.has(sid);i++)t=await ask(sid);return t}
async function ask(sid){if(ended.has(sid))return null;if(sessions.has(sid))return sessions.get(sid);if(pending.has(sid))return pending.get(sid);const task=(async()=>{const clients=await self.clients.matchAll({type:'window',includeUncontrolled:true});const pages=clients.filter(c=>c.url.startsWith(ROOT.href)&&!c.url.includes('/app/'));if(!pages.length)return null;return new Promise(resolve=>{let remaining=pages.length,done=false;const ports=[];const finish=(t,keep)=>{if(done)return;done=true;clearTimeout(timer);for(const p of ports)p.close();if(t&&!ended.has(sid)){sessions.set(sid,t);setKeep(sid,keep)}resolve(ended.has(sid)?null:t)};const timer=setTimeout(()=>finish(null),1600);for(const c of pages){const mc=new MessageChannel();ports.push(mc.port1);mc.port1.onmessage=e=>{if(typeof e.data?.token==='string'&&e.data.token)finish(e.data.token,e.data.keep);else if(--remaining===0)finish(null)};c.postMessage({type:'kiss-token-request',sid},[mc.port2])}})})();pending.set(sid,task);try{return await task}finally{pending.delete(sid)}}
const mime={html:'text/html; charset=utf-8',js:'application/javascript; charset=utf-8',css:'text/css; charset=utf-8',json:'application/json; charset=utf-8',png:'image/png',jpg:'image/jpeg',jpeg:'image/jpeg',webp:'image/webp',gif:'image/gif',svg:'image/svg+xml',mp3:'audio/mpeg',ogg:'audio/ogg',wav:'audio/wav',woff2:'font/woff2',ico:'image/x-icon'};
function allowed(path){return /^(?:index\.html|archive\.html|classic\.html|wardrobe\.json|music\.json|[\w-]+\.(?:js|css|json)|(?:images|thumbs|heroes|music)\/[\w./%() -]+)$/i.test(path)&&!path.split('/').some(s=>s==='.'||s==='..'||!s)}
function patch(s){return s.replace(/localStorage\.(getItem|setItem|removeItem)\('wdg'/g,(_,m)=>"sessionStorage."+m+"('"+CONFIG+"'").replace(/localStorage\.(getItem|setItem|removeItem)\('(wd|wdd|wdp|wdt|wdb)'/g,(_,m,k)=>"localStorage."+m+"('wardrobe.creepykittyuwu.moth-tea."+k+"'").replace("const IDB_N='wardrobe:'+location.pathname.replace(/index\\.html$/,'')","const IDB_N='wardrobe.creepykittyuwu.moth-tea.db'");}
function response(body,status,type='text/plain; charset=utf-8'){return new Response(body,{status,headers:{'Content-Type':type,'Cache-Control':'no-store','Referrer-Policy':'no-referrer','X-Content-Type-Options':'nosniff'}})}

// Pictures and styles stay on this device between visits, encrypted (AES-GCM) with a key made from the access key:
// without the access key they cannot be read. Only when "remember on this device" is on; forgetting the key deletes them.
// So does the page itself (index.html); the catalogue (wardrobe.json) is never stored here.
const DISK='moth-lamp-store.', DISK_MAX=4000, keeps=new Set(), vaults=new Map(), checking=new Set();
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
 return (async()=>{const now=old.etag?await shaNow(sid,t,path):'';if(now&&now===bare(old.etag))return diskWrite(sid,t,path,ver,old);
 const had=now?await fromPack(sid,t,path):null;return schedule(async()=>{if(ended.has(sid)||sessions.get(sid)!==t)return;let x=had||(old.etag&&!now?await download(t,path,old.etag).catch(()=>null):null);
  if(!x)x=await download(t,path);if(x.status===304)x={...old};else if(x.status!==200)return;else saveMemory(key,x,ttl(path));await diskWrite(sid,t,path,ver,x)},5)})().catch(()=>{}).finally(()=>checking.delete(key))}
// One lost answer must not leave a hole in the page: a silent, refused or failed request is asked again.
// A slow line is not a failure: a request is given up only when nothing at all has come for GIVE_UP ms.
const GIVE_UP=20000, PAUSE=[500,1500,4000], PATIENT=[500,1000,2000,4000,6000,8000,10000], sleep=ms=>new Promise(r=>setTimeout(r,ms)), core=p=>/\.(?:html|js|css)$/i.test(p);
async function pour(url,headers,seen,quiet=GIVE_UP){const stop=new AbortController();let idle=setTimeout(()=>stop.abort(),quiet);const more=()=>{clearTimeout(idle);idle=setTimeout(()=>stop.abort(),quiet)};
 try{const r=await fetch(url,{headers,cache:'no-store',referrerPolicy:'no-referrer',signal:stop.signal});more();if(!r.ok||!r.body)return {r,data:null};
  const rd=r.body.getReader(),parts=[];let n=0;for(;;){const {done,value}=await rd.read();if(done)break;more();parts.push(value);n+=value.length;seen?.(value,n)}
  const data=new Uint8Array(n);let at=0;for(const p of parts){data.set(p,at);at+=p.length}return {r,data}}finally{clearTimeout(idle)}}
// GitHub has two doors: the API, which may be very slow, and the file server, many times faster. A folder listing from the API
// carries a personal link to the file server for every file in it; such a link lives for less than a minute.
const LINK_AGE=40000, doors=new Map();let shut=0, knocks=0;
const names=l=>{const o={};l.forEach(x=>o[x.name]={sha:x.sha,url:x.type==='file'&&x.download_url||''});return o};
// The login page asks for the first two listings itself while it checks the key, and hands them over.
const coming=new Map(), FIRST=['','thumbs/t'];
function awaitLists(t){let go;const p=new Promise(r=>go=r);p.go=go;coming.set(t,p);setTimeout(()=>{if(coming.get(t)===p)coming.delete(t);go()},15000)}
function takeLists(t,lists,at){for(const d of FIRST)if(Array.isArray(lists?.[d]))doors.set(t+'|'+d,{busy:false,at:+at||0,job:Promise.resolve(names(lists[d]))});const p=coming.get(t);coming.delete(t);p?.go()}
function folder(t,dir,age=LINK_AGE){const c=FIRST.includes(dir)&&coming.get(t);if(c)return c.then(()=>folder(t,dir,age));const key=t+'|'+dir,h=doors.get(key);if(h&&(h.busy||Date.now()-h.at<age))return h.job;
 const slot={busy:true,at:Date.now()};doors.set(key,slot);if(doors.size>80)doors.delete(doors.keys().next().value);
 slot.job=getJson(t,REPO.slice(0,-1)+(dir?'/'+dir:''),'application/vnd.github+json').then(l=>{if(!Array.isArray(l))throw 0;const o=names(l);slot.at=Date.now();slot.busy=false;return o})
  .catch(()=>{if(doors.get(key)===slot)doors.delete(key);return null});return slot.job}
const blobSha=async d=>{const h=new TextEncoder().encode('blob '+d.length+'\0'),u=new Uint8Array(h.length+d.length);u.set(h);u.set(d,h.length);return hex(await crypto.subtle.digest('SHA-1',u))};
// Through the fast door; null: it did not work out, use the API.
async function quick(t,path,etag,seen){if(!/^[^/]+$|^thumbs\//.test(path))return null;const k=path.lastIndexOf('/'),dir=path.slice(0,Math.max(0,k)),name=path.slice(k+1);
 for(let i=0;i<3&&Date.now()>shut;i++){const l=(await folder(t,dir,i?3000:LINK_AGE))?.[name];if(!l?.url)return null;if(etag&&bare(etag)===l.sha)return {status:304};
  let any=0;try{const {r,data}=await pour(l.url,{},(v,n)=>{any=n;seen?.(v,n)},7000);if(data){knocks=0;if(await blobSha(data)===l.sha)return {status:200,data,etag:l.sha};return null}
   if(r.status!==404&&r.status!==403&&r.status<500)return null}
  catch{if((knocks+=any?1:3)>5){knocks=0;shut=Date.now()+3*60000}if(!any)return null}
  await sleep(300)}return null}
async function download(t,path,etag){const P=core(path)?PATIENT:PAUSE;
 for(let i=0;;i++){let v=null;
  try{v=await once(t,path,etag)}catch(e){if(i>=P.length)throw e}
  if(v&&(i>=P.length||!(v.status===403||v.status===429||v.status>=500)))return v;
  await sleep(P[i])}}
async function once(t,path,etag){
 const f=await quick(t,path,etag);if(f?.status===304)return f;if(f)return made(path,f.data,f.etag);
 const headers={Authorization:'Bearer '+t,Accept:'application/vnd.github.raw+json'};if(etag)headers['If-None-Match']='"'+bare(etag)+'"';
 const {r,data}=await pour(REPO+path.split('/').map(encodeURIComponent).join('/'),headers);
 if(etag&&r.status===304)return {status:304};
 if(!r.ok)return {body:'GitHub HTTP '+r.status,status:r.status,type:'text/plain; charset=utf-8',bytes:0};
 return made(path,data,bare(r.headers.get('etag')))}
function made(path,data,etag){const ext=path.split('.').pop().toLowerCase(),type=/^images\//i.test(path)?kind(data):mime[ext]||'application/octet-stream';
 const body=ext==='html'||ext==='js'?patch(new TextDecoder().decode(data)):data.byteLength===data.buffer.byteLength?data.buffer:data.slice().buffer;
 return {body,status:200,type,bytes:typeof body==='string'?body.length*2:body.byteLength,etag:etag||''}}

// Pictures, styles and scripts travel in packs: asking GitHub for every file separately costs a round trip or two each.
// packs.json says which file lies where; the comparison with the commit it was made from says which pictures have changed since they were packed
// (those, new ones and lone ones are fetched directly). A pack is cut up while it is still coming in.
const TREE=REPO.replace(/contents\/$/,'git/trees/main'), metas=new Map(), packs=new Map(), bare=e=>String(e||'').replace(/^W\//,'').replace(/"/g,'');
const META_AGE=10*60*1000, capped=(p,ms)=>Promise.race([p,sleep(ms).then(()=>null)]);
async function getJson(t,url,accept){for(let i=0;;i++){try{const {r,data}=await pour(url,{Authorization:'Bearer '+t,Accept:accept});if(!r.ok)throw Error(r.status);return JSON.parse(new TextDecoder().decode(data))}catch(e){if(i>2)throw e;await sleep(PAUSE[i])}}}
// The root of the repository is one small answer that tells whether the pictures or the packs have changed at all; anything longer is fetched only then.
function root(sid,t){const m=metas.get(sid)||{};metas.set(sid,m);if(m.root&&(m.rootBusy||Date.now()-m.rootAt<META_AGE))return m.root;m.rootBusy=true;
 return m.root=folder(t,'').then(l=>{if(!l)throw 0;const o={};for(const k in l)o[k]=l[k].sha;m.rootOk=o;m.rootAt=Date.now();return o}).catch(()=>{m.rootAt=Date.now()-META_AGE+15000;return m.rootOk||null}).finally(()=>m.rootBusy=false)}
function kept(sid,t,name,sha,get){const m=metas.get(sid)||{},h=m[name];if(h&&(h.sha===sha||!sha))return h.job;
 const slot=m[name]={sha};slot.job=(async()=>{const path='thumbs/__2'+name;if(keeps.has(sid)){const x=await diskRead(t,path,'');if(x&&(x.etag===sha||!sha)){try{return slot.value=JSON.parse(new TextDecoder().decode(x.body))}catch{}}}
  if(!sha){delete m[name];return null}
  try{const v=await get(),text=JSON.stringify(v);diskWrite(sid,t,path,'',{body:text,bytes:text.length,type:'application/json',etag:sha});return slot.value=v}catch{if(m[name]===slot)delete m[name];return null}})();return slot.job}
const packIndex=async(sid,t)=>{const o=await root(sid,t);if(o&&!o['packs.json'])return null;return kept(sid,t,'index',o?.['packs.json']||'',async()=>{const d=await download(t,'packs.json');if(d.status!==200)throw 0;const j=JSON.parse(new TextDecoder().decode(d.body)),x={};
 const lay=(l,pre)=>l.forEach(([n,q])=>{let at=0;q.forEach(([p,len,sha])=>{x[pre+p]=[n,at,len,sha];at+=len})});lay(j.packs,'images/');lay(j.files,'heroes/');return {images:j.images,heroes:j.heroes,base:j.base,x}})};
// {path: sha} of what has changed since the packs were made (sha '' = gone); null when it is not known
const news=async(sid,t)=>{const [o,i]=await Promise.all([root(sid,t),packIndex(sid,t)]);if(!o||!i)return null;if(i.images===o.images&&i.heroes===o.heroes)return {};
 return kept(sid,t,'news',o.images+o.heroes,async()=>{const j=await getJson(t,REPO.replace(/contents\/$/,'compare/'+i.base+'...main?per_page=1'),'application/vnd.github+json'),x={};
  if(!j.files||j.files.length>=300){for(const d of ['images','heroes?recursive=1']){const q=await getJson(t,TREE+':'+d,'application/vnd.github+json');if(q.truncated)throw 0;q.tree.forEach(f=>x[d.slice(0,6)+'/'+f.path]=f.sha)}return x}
  j.files.forEach(f=>{x[f.filename]=f.status==='removed'?'':f.sha;if(f.previous_filename)x[f.previous_filename]=''});return x})};
// Pictures do not wait for the news: the index kept from the last visit will do until it comes.
const indexSoon=async(sid,t)=>{const m=metas.get(sid);if(m?.rootOk||!keeps.has(sid))return packIndex(sid,t);const p=packIndex(sid,t);
 if(!m?.early){const r=diskRead(t,'thumbs/__2index','').then(x=>x?JSON.parse(new TextDecoder().decode(x.body)):null).catch(()=>null);metas.get(sid).early=r}return await metas.get(sid).early||p};
// what the file's sha is now, '' when it is not known
const shaNow=async(sid,t,path)=>{const [i,n]=await Promise.all([packIndex(sid,t),news(sid,t)]);return !n?'':path in n?n[path]:i?.x[path]?.[3]||''};
function warmMeta(sid,t){folder(t,'thumbs/t');return news(sid,t)}
const kind=b=>b[0]===0x52?'image/webp':b[0]===0x89?'image/png':b[0]===0x47?'image/gif':'image/jpeg';
let asked=[],timer=0;
// null: this file has to be fetched directly
async function fromPack(sid,t,path){
 const pic=/^images\//.test(path),[idx,now]=await Promise.all([capped(pic?indexSoon(sid,t):packIndex(sid,t),25000),capped(news(sid,t),pic&&keeps.has(sid)?1200:25000)]),e=idx&&idx.x[path];
 if(!e||now&&path in now&&now[path]!==e[3]||!now&&!/^images\//.test(path))return null;
 const run=packs.get(sid+'|'+e[0]);if(run)return run.want(path);
 return new Promise(resolve=>{asked.push({sid,t,path,pack:e[0],idx:idx.x,now,resolve});if(!timer)timer=setTimeout(share,30)})}
function share(){timer=0;const all=asked;asked=[];const g=new Map();all.forEach(q=>{const k=q.sid+'|'+q.pack;g.set(k,[...(g.get(k)||[]),q])});
 for(const [k,l] of g){const run=packs.get(k)||(l.length>2||Date.now()>shut||/^t\//.test(l[0].pack)?openPack(l[0].sid,l[0].t,l[0].pack,l[0].idx,l[0].now):null);l.forEach(q=>q.resolve(run?run.want(q.path):null))}}
function openPack(sid,t,pack,idx,now){
 const key=sid+'|'+pack,parts=Object.entries(idx).filter(([,e])=>e[0]===pack).map(([n,e])=>({n,at:e[1],end:e[1]+e[2],sha:e[3]})).sort((a,b)=>a.at-b.at),got=new Map();
 parts.forEach(p=>got.set(p.n,new Promise(r=>p.done=r)));
 const run={want:n=>got.get(n)||Promise.resolve(null)};packs.set(key,run);
 const total=parts[parts.length-1].end,buf=new Uint8Array(total),path='thumbs/'+pack+'.bin';let k=0,upto=0;
 const cut=()=>{while(k<parts.length&&parts[k].end<=upto){const p=parts[k++],x=made(p.n,buf.slice(p.at,p.end),p.sha);if(ended.has(sid))return;
   if(!now||!(p.n in now)||now[p.n]===p.sha){saveMemory(sid+'|'+p.n,x,ttl(p.n));p.done(x);saves.push(diskWrite(sid,t,p.n,/\.(?:js|css)$/i.test(p.n)?'last':'',x))}else p.done(null)}};
 const take=(v,n)=>{if(n>total)throw Error('size');buf.set(v,n-v.length);if(n>upto){upto=n;cut()}};
 const work=async()=>{if(ended.has(sid)||sessions.get(sid)!==t)return;await quick(t,path,'',take);
  for(let i=0;i<3&&k<parts.length;i++){if(ended.has(sid)||sessions.get(sid)!==t)return;
   try{const {r}=await pour(REPO+path,{Authorization:'Bearer '+t,Accept:'application/vnd.github.raw+json'},take);if(r.status===404)break}
   catch{await sleep(PAUSE[i])}}};
 const saves=[];run.end=schedule(work,/^t\//.test(pack)?1:2.5).catch(()=>{}).then(()=>{parts.forEach(p=>p.done(null));packs.delete(key);return Promise.allSettled(saves)});return run}

// Per-session memory cache on top of it.
const MAX_BYTES=160*1024*1024, MAX_ENTRIES=1500, MAX_ENTRY=3*1024*1024;
const memory=new Map(), inflight=new Map();let used=0, active=0, first=0;// first: pages, scripts and styles on their way; nothing else shares the line with them
const wait=[];
function drop(key){const v=memory.get(key);if(v){used-=v.bytes;memory.delete(key)}}
function clearSessionCache(sid){for(const k of memory.keys())if(k.startsWith(sid+'|'))drop(k);for(const k of inflight.keys())if(k.startsWith(sid+'|'))inflight.delete(k)}
function ttl(path){if(/^(?:thumbs|heroes)\//i.test(path))return 60*60*1000;if(/^images\//i.test(path))return 60*60*1000;if(/\.(?:js|css|html)$/i.test(path))return 5*60*1000;return 0}
function readMemory(key){const v=memory.get(key);if(!v)return null;if(Date.now()>=v.expires){drop(key);return null}memory.delete(key);memory.set(key,v);return v}
function saveMemory(key,v,age){if(!age||v.bytes>MAX_ENTRY)return;drop(key);memory.set(key,{...v,expires:Date.now()+age});used+=v.bytes;while(used>MAX_BYTES||memory.size>MAX_ENTRIES)drop(memory.keys().next().value)}
// Of equal jobs the latest screen goes first: what is being looked at now does not wait for what was left behind.
function schedule(fn,priority){return new Promise((resolve,reject)=>{wait.push({fn,priority,resolve,reject,age:-Math.floor(Date.now()/250)});wait.sort((a,b)=>a.priority-b.priority||a.age-b.age);pump()})}
function pump(){while(active<14&&wait.length&&(wait[0].priority<2||!first)){const job=wait.shift(),vip=job.priority<2;active++;if(vip)first++;Promise.resolve().then(job.fn).then(job.resolve,job.reject).finally(()=>{active--;if(vip)first--;pump()})}}
function priority(path){return /\.html$/i.test(path)?0:/\.(?:js|css|woff2)$/i.test(path)?1:/^heroes\//i.test(path)||/\.json$/i.test(path)?2:3}
function asResponse(v){return response(v.body,v.status,v.type)}
async function asset(sid,t,path,{force=false,warm=false,orig=false,ver='',bg=null}={}){
 const key=sid+'|'+path+(orig?'?orig':''),age=ttl(path);
 if(!age||force)drop(key);
 else {const cached=readMemory(key);if(cached)return cached}
 if(inflight.has(key))return inflight.get(key);
 // A new release changes the version of every style and script, seldom the file itself: the last copy is kept, only asked about, and shown if the line is dead.
 const lasting=/^heroes\/.+\.(?:js|css)$/i.test(path)&&!force&&keeps.has(sid);
 const net=()=>schedule(async()=>{
  if(ended.has(sid)||sessions.get(sid)!==t)return {body:'Закрытый гардероб',status:401,type:'text/plain; charset=utf-8',bytes:0};
  try{
   const last=lasting?await diskRead(t,path,'last'):null;let v;
   if(last?.etag){const ask=download(t,path,last.etag);ask.catch(()=>{});const q=await Promise.race([ask.catch(()=>null),sleep(9000).then(()=>'slow')]);
    if(q==='slow'||!q||q.status!==200&&q.status!==304){bg?.(ask.then(x=>x.status===200?Promise.all([diskWrite(sid,t,path,ver,x),diskWrite(sid,t,path,'last',x)]):0).catch(()=>{}));return last}
    v=q.status===304?{...last}:q}
   else v=await download(t,path);
   if(ended.has(sid)||sessions.get(sid)!==t)return {body:'Закрытый гардероб',status:401,type:'text/plain; charset=utf-8',bytes:0};
   if(v.status!==200)return v;
   if(!orig&&storable(path,ver)){const w=diskWrite(sid,t,path,ver,v);bg?.(w);if(lasting)bg?.(diskWrite(sid,t,path,'last',v))}
   saveMemory(key,v,age);return v;
  }catch{return {body:'Не удалось загрузить файл',status:502,type:'text/plain; charset=utf-8',bytes:0}}
 },warm?4:priority(path));
 const job=(async()=>{if(!force&&!orig&&keeps.has(sid)&&storable(path,ver)){const old=await diskRead(t,path,ver);if(old&&!ended.has(sid)&&sessions.get(sid)===t){saveMemory(key,old,age);const c=recheck(sid,t,path,ver,old);if(c)bg?.(c);return old}}
  if(lasting){const last=await diskRead(t,path,'last');if(last?.etag&&bare(last.etag)===await capped(shaNow(sid,t,path),6000)){saveMemory(key,last,age);bg?.(diskWrite(sid,t,path,ver,last));return last}}
  if(!force&&!orig&&/^(?:images|heroes)\//i.test(path)){const x=await fromPack(sid,t,path);const run=packs.size?[...packs.values()].map(p=>p.end):[];if(run.length)bg?.(Promise.all(run));if(x&&!ended.has(sid)&&sessions.get(sid)===t){if(ver&&lasting)bg?.(diskWrite(sid,t,path,ver,x));return x}}
  return net()})();
 inflight.set(key,job);
 try{return await job}finally{if(inflight.get(key)===job)inflight.delete(key)}
}
// The page opens from the copy kept on this device. Whether there is a newer one is asked behind its back; the new page
// replaces the old one only when all its styles and scripts are here too, so the next visit does not wait for anything.
const renewing=new Map();
function renew(sid,t){if(!keeps.has(sid))return Promise.resolve();if(renewing.has(sid))return renewing.get(sid);
 const job=(async()=>{const o=await root(sid,t),sha=o?.['index.html'];if(!sha)return;const old=await diskRead(t,'index.html','');if(old&&bare(old.etag)===sha)return;
  const seen=readMemory(sid+'|index.html'),page=seen&&bare(seen.etag)===sha?seen:await download(t,'index.html');if(page.status!==200||typeof page.body!=='string')return;
  const need=new Map(),want=(p,v)=>need.set(p,(need.get(p)||new Set()).add(v)),idx=await packIndex(sid,t);let v='';
  for(const [,p,q] of page.body.matchAll(/["'](heroes\/[\w\/.-]+\.(?:js|css))\?v=(\w+)/g)){want(p,q);if(p==='heroes/x/core.js')v=q}
  if(v&&idx)for(const p in idx.x)if(/^t\//.test(idx.x[p][0]))want(p,v);
  await Promise.all([...need].map(async([p,vs])=>{const last=await diskRead(t,p,'last'),now=await shaNow(sid,t,p);let f=last&&now&&bare(last.etag)===now?last:await fromPack(sid,t,p)||await download(t,p);
   if(f.status!==200)throw 0;for(const q of [...vs,'last'])if(f!==last||q!=='last')await diskWrite(sid,t,p,q,f)}));
  if(ended.has(sid))return;await diskWrite(sid,t,'index.html','',{...page,etag:sha});
  if(old)for(const c of await self.clients.matchAll({type:'window',includeUncontrolled:true}))if(c.url.includes('/app/'+sid+'/'))c.postMessage({type:'moth-new'})})().catch(()=>{}).finally(()=>renewing.delete(sid));
 renewing.set(sid,job);return job}
async function serve(sid,path,req,bg){
 const t=await recover(sid);if(!t)return response('Закрытый гардероб. Вернись на страницу входа.',401);
 if(!allowed(path))return response('Not found',404);
 const q=new URL(req.url).searchParams,force=q.has('r'),orig=q.has('orig');
 if(path==='index.html'&&!force&&keeps.has(sid)){const old=await diskRead(t,path,'');if(old){bg?.(renew(sid,t));return asResponse(old)}}
 if(path==='index.html'){folder(t,'',15000);bg?.(warmMeta(sid,t))}
 const x=await asset(sid,t,path,{force,orig,ver:q.get('v')||'',bg});if(path==='index.html'&&x.status===200)bg?.(sleep(4000).then(()=>renew(sid,t)));return asResponse(x);
}
self.addEventListener('fetch',e=>{const u=new URL(e.request.url);if(u.origin!==ROOT.origin||!u.pathname.startsWith(ROOT.pathname+'app/'))return;const tail=u.pathname.slice((ROOT.pathname+'app/').length),slash=tail.indexOf('/');if(slash<0)return;const sid=tail.slice(0,slash);if(!validSid(sid))return;let path;try{path=decodeURIComponent(tail.slice(slash+1))||'index.html'}catch{return e.respondWith(response('Bad path',400))}let done;e.waitUntil(new Promise(r=>done=r));const jobs=[],answer=serve(sid,path,e.request,p=>jobs.push(p));e.respondWith(answer);answer.catch(()=>{}).then(()=>Promise.allSettled(jobs)).then(done);});
