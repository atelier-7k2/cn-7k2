/* Keystone universel : réseau d'abord, cache en secours (utilisable hors-ligne après une première ouverture). */
const C='keystone-u-v105';
self.addEventListener('install',e=>{ self.skipWaiting(); e.waitUntil(caches.open(C).then(c=>c.addAll(['./','manifest.webmanifest','icon-192.png','icon-512.png','icon.png'].map(u=>new Request(u,{cache:'reload'}))).catch(()=>{}))); });
self.addEventListener('activate',e=>{ e.waitUntil(caches.keys().then(ks=>Promise.all(ks.filter(k=>k!==C).map(k=>caches.delete(k)))).then(()=>self.clients.claim())); });
self.addEventListener('fetch',e=>{
  if(e.request.method!=='GET') return;
  const nav=e.request.mode==='navigate'||/version\.json/.test(e.request.url);   // la page et le numéro de version : toujours frais, jamais le cache HTTP
  e.respondWith(fetch(nav?new Request(e.request.url,{cache:'no-store'}):e.request).then(r=>{ if(r.ok){ const cp=r.clone(), k=e.request.mode==='navigate'?'./':e.request; caches.open(C).then(c=>c.put(k,cp)).catch(()=>{}); } return r; }).catch(()=>caches.match(e.request).then(r=>r||caches.match('./'))));
});
