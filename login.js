'use strict';
const $=id=>document.getElementById(id), root=new URL('./',location.href), REPO='creepykittyuwu/moth-tea', CONFIG='wardrobe.creepykittyuwu.moth-tea.sessionConfig', REMEMBER='wardrobe.creepykittyuwu.moth-tea.remember.v1';
let kept=false, token='', sid='', worker=null, busy=false;
function status(s){$('status').textContent=s}
function savedKey(){try{return localStorage.getItem(REMEMBER)||''}catch{return ''}}
function rememberKey(t){try{localStorage.setItem(REMEMBER,t);return localStorage.getItem(REMEMBER)===t}catch{return false}}
function wipeStore(){try{globalThis.caches?.keys().then(k=>k.forEach(n=>n.startsWith('moth-lamp-store.')&&caches.delete(n))).catch(()=>{})}catch{}}
function forgetKey(){wipeStore();try{localStorage.removeItem(REMEMBER);return !localStorage.getItem(REMEMBER)}catch{return false}}
function syncRemember(){const saved=!!savedKey();$('forget').hidden=!saved;if(saved)$('remember').checked=true}
function authHeaders(t){return {Authorization:'Bearer '+t,Accept:'application/vnd.github.raw+json'}}
function supply(e){if(e.data?.type==='kiss-token-request'&&e.data.sid===sid&&token&&e.ports[0])e.ports[0].postMessage({token,keep:kept})}
navigator.serviceWorker?.addEventListener('message',supply);
$('nielle').addEventListener('error',()=>{$('nielle').hidden=true;$('nielle').parentElement.classList.add('noart')});
document.querySelector('.couple').addEventListener('error',e=>e.currentTarget.hidden=true);
$('reveal').onclick=()=>{const field=$('token');field.type=field.type==='password'?'text':'password';$('reveal').setAttribute('aria-label',field.type==='password'?'Показать ключ':'Скрыть ключ')};
// The key is checked by asking for the list of files; the lists are handed to the worker, so nothing is asked twice.
async function check(t){
 const get=dir=>fetch('https://api.github.com/repos/'+REPO+'/contents'+dir,{headers:{...authHeaders(t),Accept:'application/vnd.github+json'},cache:'no-store',referrerPolicy:'no-referrer'});
 const code=get('/thumbs/t').then(r=>r.ok?r.json():null).catch(()=>null),r=await get(''),at=Date.now();
 if(!r.ok){const e=Error(r.status===401?'Ключ недействителен или истёк. Введи новый.':r.status===403||r.status===404?'Нет доступа. Проверь ключ и права Contents для закрытого хранилища.':'GitHub HTTP '+r.status);e.httpStatus=r.status;throw e}
 const d=await r.json();if(!Array.isArray(d)||!d.some(x=>x.name==='wardrobe.json'))throw Error('Каталог не найден');
 return {at,lists:{'':d,'thumbs/t':await code}}
}
async function register(){if(!navigator.serviceWorker)throw Error('Для входа нужен современный браузер и HTTPS.');await navigator.serviceWorker.register(new URL('sw.js',root),{scope:root.pathname});const ready=await navigator.serviceWorker.ready;return ready.active}
function endSession(){if(sid)worker?.postMessage({type:'kiss-end',sid});token='';sid='';try{sessionStorage.removeItem(CONFIG)}catch{}}
async function open(t,keep,automatic){
 const asked=check(t);asked.catch(()=>{});worker=await register();const mine=sid=crypto.randomUUID();token=t;kept=!!keep;
 sessionStorage.setItem(CONFIG,JSON.stringify({u:'creepykittyuwu',r:'moth-tea',t}));
 const mc=new MessageChannel(),have=await new Promise((resolve,reject)=>{const timeout=setTimeout(()=>{mc.port1.close();reject(Error('Не удалось открыть защищённый сеанс'))},8000);mc.port1.onmessage=e=>{clearTimeout(timeout);mc.port1.close();e.data?.ok?resolve(e.data.have===true):reject(Error('Ошибка сеанса'))};worker.postMessage({type:'kiss-start',sid,token:t,keep:kept,later:true,ask:!!automatic},[mc.port2])});
 const hand=x=>{if(sid===mine)worker?.postMessage({type:'kiss-lists',sid:mine,...x})};
 // The page kept on this device can only be read with the right key: it opens at once, and the key is checked meanwhile.
 if(have)asked.then(hand,e=>{if(e.httpStatus===401&&sid===mine){forgetKey();showLogin();status(e.message)}});
 else hand(await asked);
 if(keep&&!rememberKey(t))alert('Вход выполнен, но браузер не разрешил сохранить ключ. В следующий раз его придётся ввести заново.');
 if(!keep&&!forgetKey())alert('Не удалось удалить ранее сохранённый ключ. При необходимости очисти данные сайта в браузере.');
 $('app').src=new URL('app/'+sid+'/index.html',root).href;$('login').hidden=true;$('workspace').hidden=false;$('token').value='';$('token').type='password';$('reveal').setAttribute('aria-label','Показать ключ');status('');syncRemember()
}
async function signIn(t,keep,automatic=false){
 if(busy)return;busy=true;$('enter').disabled=true;$('remember').disabled=true;$('forget').disabled=true;$('token').disabled=true;
 status(automatic?'Открываем твой гардероб…':'Проверяем доступ…');
 try{await open(t,keep,automatic)}
 catch(err){endSession();if(err.httpStatus===401&&savedKey()===t){forgetKey();$('remember').checked=false;$('token').value='';}else if(automatic&&savedKey()===t){$('token').value=t;$('token').type='password';}
 status(err.message||'Не удалось подключиться');syncRemember()}
 finally{busy=false;$('enter').disabled=false;$('remember').disabled=false;$('forget').disabled=false;$('token').disabled=false}
}
$('form').addEventListener('submit',e=>{e.preventDefault();void signIn($('token').value.trim(),$('remember').checked)});
$('forget').onclick=()=>{if(forgetKey()){$('token').value='';$('remember').checked=false;status('Сохранённый ключ удалён.');syncRemember();}else status('Не удалось удалить ключ. Очисти данные сайта в браузере.')};
function showLogin(){endSession();$('app').src='about:blank';$('workspace').hidden=true;$('login').hidden=false;$('token').value='';$('remember').checked=false;syncRemember();$('token').focus()}
function logout(){if(!confirm('Сохрани изменения на GitHub перед выходом. Выйти и удалить сохранённый ключ с этого устройства?'))return;const forgotten=forgetKey();showLogin();status(forgotten?'Ты вышла из гардероба. Ключ удалён.':'Не удалось удалить сохранённый ключ. Очисти данные сайта в браузере.')}
function installLogout(){
 if(!sid||$('workspace').hidden)return;
 let doc;try{doc=$('app').contentDocument}catch{return}
 if(!doc||doc.getElementById('kiss-logout'))return;
 const settings=doc.getElementById('dGh');if(!settings)return;
 const target=settings.querySelector('.wd-settings-content')||settings;
 const section=doc.createElement('section');section.className='wd-settings-section';
 const heading=doc.createElement('h3');heading.textContent='Личный доступ';
 const button=doc.createElement('button');button.id='kiss-logout';button.type='button';button.className='ghost';button.textContent='Выйти и забыть ключ';button.addEventListener('click',logout);
 section.append(heading,button);target.append(section);
}
$('app').addEventListener('load',installLogout);
window.addEventListener('storage',e=>{if(e.key===REMEMBER&&e.newValue===null){if(!$('workspace').hidden)showLogin();else{$('token').value='';$('remember').checked=false;syncRemember()}}});
window.addEventListener('pagehide',endSession);
window.addEventListener('pageshow',e=>{if(e.persisted)location.reload()});
syncRemember();
const remembered=savedKey();if(remembered)void signIn(remembered,true,true);
