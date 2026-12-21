/* Dinkle service worker: caches the app shell for offline play.
   Bump VERSION whenever you deploy changes so players get the new files. */
const VERSION='pp-v8';
const SHELL=['./','index.html','scoring.js','puzzles.js','vendor/three.min.js','manifest.json','favicon.ico','icons/icon-192.png','icons/icon-512.png','icons/apple-touch-icon.png'];
// Network first (fresh when online, cached when offline): the page and the files that change with each deploy.
const FRESH=/\/(index\.html|puzzles\.js|scoring\.js|manifest\.json)$/;
self.addEventListener('install',e=>{e.waitUntil(caches.open(VERSION).then(c=>c.addAll(SHELL)).then(()=>self.skipWaiting()))});
self.addEventListener('activate',e=>{e.waitUntil(caches.keys().then(ks=>Promise.all(ks.filter(k=>k!==VERSION).map(k=>caches.delete(k)))).then(()=>self.clients.claim()))});
self.addEventListener('fetch',e=>{
  const req=e.request;
  const url=new URL(req.url);
  // Supabase (API, auth, and the supabase-js library) and Vercel analytics: never cache or intercept
  if(url.hostname.endsWith('.supabase.co')||url.hostname.endsWith('.supabase.in')||url.pathname.includes('/@supabase/'))return;
  if(url.origin===location.origin&&url.pathname.startsWith('/_vercel/'))return;
  if(req.method!=='GET')return;
  if(url.origin!==location.origin){ // fonts etc: try network, fall back to cache
    e.respondWith(fetch(req).then(r=>{const cp=r.clone();caches.open(VERSION).then(c=>c.put(req,cp)).catch(()=>{});return r}).catch(()=>caches.match(req)));return}
  if(req.mode==='navigate'||url.pathname==='/'||FRESH.test(url.pathname)){
    e.respondWith(fetch(req,{cache:'no-cache'}).then(r=>{if(r.ok){const cp=r.clone();caches.open(VERSION).then(c=>c.put(req,cp)).catch(()=>{})}return r})
      .catch(()=>caches.match(req,{ignoreSearch:true}).then(m=>m||(req.mode==='navigate'?caches.match('index.html'):Response.error()))));return}
  e.respondWith(caches.match(req).then(m=>m||fetch(req)));
});
