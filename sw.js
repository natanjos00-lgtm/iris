// Planner: abre sem internet usando a última cópia. Rede primeiro para sempre pegar a versão nova.
const C='planner-v5',BASE=['/','/nuvem.js','/vendor/supabase-2.45.4.js','/capa.jpg','/tela.webp','/flores/9.webp','/f/hw.woff2','/f/bd.woff2','/f/bi.woff2','/f/fg500.woff2','/f/fg700.woff2'];
self.addEventListener('install',e=>e.waitUntil(caches.open(C).then(c=>c.addAll(BASE)).then(()=>self.skipWaiting())));
self.addEventListener('activate',e=>e.waitUntil(caches.keys().then(k=>Promise.all(k.filter(x=>x!==C).map(x=>caches.delete(x)))).then(()=>self.clients.claim())));
self.addEventListener('fetch',e=>{const u=new URL(e.request.url);if(e.request.method!=='GET'||u.origin!==location.origin)return;const k=e.request.mode==='navigate'?'/':e.request;e.respondWith(fetch(e.request).then(r=>{if(r.ok){const c=r.clone();caches.open(C).then(x=>x.put(k,c))}return r}).catch(()=>caches.match(k).then(r=>r||Response.error())))});
