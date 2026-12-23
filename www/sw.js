// 앱 파일은 네트워크 우선(지하철에서 끊기면 캐시), data/ 는 캐시 우선. 데이터를 새로 만들면 V 를 올린다.
const V='choco-v10', SHELL=['./','index.html','style.css','app.js','store.js','maps.js','config.js','manifest.webmanifest','icons/icon.svg','data/network.json','data/stores.json'];
self.addEventListener('install',e=>e.waitUntil(caches.open(V).then(c=>c.addAll(SHELL)).then(()=>self.skipWaiting())));
self.addEventListener('activate',e=>e.waitUntil(caches.keys().then(k=>Promise.all(k.filter(x=>x.startsWith('choco-')&&x!==V).map(x=>caches.delete(x)))).then(()=>self.clients.claim())));
self.addEventListener('fetch',e=>{
  const u=new URL(e.request.url);
  if(e.request.method!=='GET'||u.origin!==location.origin)return;
  const net=()=>fetch(e.request).then(r=>{if(r.ok){const c=r.clone();caches.open(V).then(k=>k.put(e.request,c))}return r});
  e.respondWith(u.pathname.includes('/data/')?caches.match(e.request).then(r=>r||net()):net().catch(()=>caches.match(e.request,{ignoreSearch:true}).then(r=>r||Response.error())));
});
