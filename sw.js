const prefix='gac-may-'+self.registration.scope+'-', key=prefix+'60383a158ec7'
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
 if(e.request.url.startsWith(self.registration.scope+'_gm_local_movie.mp4?')){
   e.respondWith(localMovie(e))
   return
 }
 if(e.request.method==='GET' && e.request.url.startsWith(self.registration.scope))
 e.respondWith(caches.open(key).then(async c=>(await c.match(e.request,{ignoreSearch:true}))||fetch(e.request)))
})
self.addEventListener('message',e=>{if(e.data==='check')e.waitUntil(caches.open(key).then(async c=>e.ports[0].postMessage(!!(await c.match('./')))))})

// Only answer local movie requests from this app. Never forward them to the network.
async function localMovie(event){
 const req=event.request,u=new URL(req.url),ticket=u.searchParams.get('v')
 const deny=()=>new Response(null,{status:404,headers:{'Cache-Control':'no-store'}})
 if(!['GET','HEAD'].includes(req.method)||!ticket||!/^[a-f0-9]{24}$/.test(ticket))return deny()
 if(req.destination!=='video'&&req.destination!=='')return deny()
 if(event.clientId){
   const client=await self.clients.get(event.clientId)
   if(!client||!client.url.startsWith(self.registration.scope))return deny()
 }else if(req.destination!=='video')return deny()
 let db
 try{
   db=await new Promise((ok,no)=>{
     const r=indexedDB.open('GacMay-'+new URL(self.registration.scope).pathname,1)
     r.onupgradeneeded=()=>r.transaction.abort()
     r.onsuccess=()=>ok(r.result);r.onerror=()=>no(r.error)
   })
   const read=k=>new Promise((ok,no)=>{
     const r=db.transaction('shelf').objectStore('shelf').get(k)
     r.onsuccess=()=>ok(r.result);r.onerror=()=>no(r.error)
   })
   const permission=await read('gm-playing:'+ticket)
   if(!permission||Date.now()>permission.until){db.close();return deny()}
   const id=permission.id
   const list=await read('gm-movies-v1'),film=list?.find(f=>f.id===id)
   const k='gm-film:'+id+':'
   if(!film||film.type!=='video/mp4'||await read(k+'saved')!==film.parts.length){db.close();return deny()}
   const n=film.bytes,range=req.headers.get('range')
   const bad=()=>{db.close();return new Response(null,{status:416,headers:{'Content-Range':'bytes */'+n}})}
   let start=0,end=n-1
   if(range){
     const m=/^bytes=(\d*)-(\d*)$/i.exec(range.trim())
     if(!m||!m[1]&&!m[2])return bad()
     if(!m[1])start=Math.max(0,n-Number(m[2]))
     else{start=Number(m[1]);if(m[2])end=Math.min(n-1,Number(m[2]))}
     if(!Number.isSafeInteger(start)||start>end||start>=n)return bad()
   }
   const headers={'Content-Type':'video/mp4','Content-Length':String(end-start+1),'Accept-Ranges':'bytes','Cache-Control':'private, no-store','Cross-Origin-Resource-Policy':'same-origin','X-Content-Type-Options':'nosniff'}
   if(range)headers['Content-Range']='bytes '+start+'-'+end+'/'+n
   const info={status:range?206:200,headers}
   if(req.method==='HEAD'){db.close();return new Response(null,info)}
   let i=0,at=0,closed=false
   while(at+film.parts[i].size<=start)at+=film.parts[i++].size
   const finish=()=>{closed=true;db.close()}
   return new Response(new ReadableStream({
     async pull(controller){
       try{
         const count=film.parts[i].size,block=await read(k+i)
         if(closed)return
         const from=Math.max(0,start-at),to=Math.min(count,end+1-at)
         if((block instanceof Blob?block.size:block?.byteLength)!==count)throw Error('Missing movie part')
         const piece=block instanceof Blob?await block.slice(from,to).arrayBuffer():block.slice(from,to)
         if(closed)return
         controller.enqueue(new Uint8Array(piece));at+=count;i++
         if(at>end){controller.close();finish()}
       }catch(err){if(!closed){controller.error(err);finish()}}
     },
     cancel:finish
   }),info)
 }catch{db?.close();return deny()}
}
