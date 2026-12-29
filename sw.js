'use strict';
const prefix='relais-s6-'+self.registration.scope+'-';
const cacheNom=prefix+'10';
const fichiers=['./','./index.html','./style.css','./drapeau.svg','./protocole.js','./app.js'];
self.addEventListener('install',e=>e.waitUntil(caches.open(cacheNom).then(c=>c.addAll(fichiers))));
self.addEventListener('activate',e=>e.waitUntil((async()=>{
  for (const nom of await caches.keys()) if (nom.startsWith(prefix) && nom!==cacheNom) await caches.delete(nom);
  await self.clients.claim();
})()));
self.addEventListener('fetch',e=>{
  const url=new URL(e.request.url);
  url.search='';
  if(e.request.method!=='GET'|| !fichiers.some(f=>new URL(f,self.registration.scope).href===url.href)) return;
  e.respondWith(caches.open(cacheNom).then(async c=>(await c.match(url.href)) || fetch(e.request)));
});
