const CACHE='noche12-static-v15';
const ASSETS=['./','./index.html','./app.js','./manifest.webmanifest','./icon.svg','./icon-192.png?v=2','./icon-512.png?v=2','./apple-touch-icon.png?v=2'];
const FB='https://www.gstatic.com/firebasejs/';
self.addEventListener('install',e=>{e.waitUntil(caches.open(CACHE).then(c=>c.addAll(ASSETS.map(u=>new Request(u,{cache:'reload'})))).then(()=>self.skipWaiting()))});
self.addEventListener('activate',e=>{e.waitUntil(caches.keys().then(keys=>Promise.all(keys.filter(k=>k!==CACHE).map(k=>caches.delete(k)))).then(()=>self.clients.claim()))});
// Archivos propios y librerías de Firebase: primero la caché (funciona sin cobertura).
// Las llamadas a la base de datos y al inicio de sesión no pasan por aquí.
self.addEventListener('fetch',e=>{
  if(e.request.method!=='GET')return;
  const url=e.request.url;
  const own=new URL(url).origin===self.location.origin;
  if(!own&&!url.startsWith(FB))return;
  e.respondWith(caches.match(e.request).then(r=>r||fetch(e.request).then(res=>{if(res.ok&&url.startsWith(FB)){const copy=res.clone();caches.open(CACHE).then(c=>c.put(e.request,copy))}return res})));
});
