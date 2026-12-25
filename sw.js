const prefix='gac-may-'+self.registration.scope+'-', key=prefix+'4da950b16eb3'
const urls=['./','./index.html','./180.png','./192.png','./512.png','./app.webmanifest']
self.addEventListener('install',e=>e.waitUntil((async()=>{
 const cache=await caches.open(key)
 await cache.addAll(urls.map(u=>new Request(u,{cache:'reload'})))
 await self.skipWaiting()
})()))
self.addEventListener('activate',e=>e.waitUntil((async()=>{
 for(const k of await caches.keys())if(k.startsWith(prefix)&&k!==key)await caches.delete(k)
 await self.clients.claim()
})()))
self.addEventListener('fetch',e=>{
 if(e.request.method==='GET' && e.request.url.startsWith(self.registration.scope))
 e.respondWith(caches.open(key).then(async c=>(await c.match(e.request,{ignoreSearch:true}))||fetch(e.request)))
})
self.addEventListener('message',e=>{if(e.data==='check')e.waitUntil(caches.open(key).then(async c=>e.ports[0].postMessage(!!(await c.match('./')))))})
