const VERSION='myshelf-shell-2026-12-01-v434';
const SHELL=['/index.html','/manifest.webmanifest','/style.css','/app.mjs','/cinema-ux.mjs','/hero.mjs','/library-model.mjs','/sample-library.mjs','/stats-model.mjs','/stats-card.mjs','/stats-page.mjs','/external-import.mjs','/import-ui.mjs','/people-model.mjs','/people-storage.mjs','/recommendation-model.mjs','/recommendation-catalog.mjs','/social-model.mjs','/community-pages.mjs','/content-policy.mjs','/reviews-ui.mjs','/strings.mjs','/storage.mjs','/sync-model.mjs','/name-policy.mjs','/assets/logo.png'];
SHELL.push('/assets/google-g.svg');
self.addEventListener('install',event=>event.waitUntil(caches.open(VERSION).then(c=>c.addAll(SHELL)).then(()=>self.skipWaiting())));
self.addEventListener('activate',event=>event.waitUntil(caches.keys().then(keys=>Promise.all(keys.filter(k=>k.startsWith('myshelf-shell-') && k!==VERSION).map(k=>caches.delete(k)))).then(()=>self.clients.claim())));
self.addEventListener('fetch',event=>{
  const url=new URL(event.request.url);
  // Never cache authentication, private sync responses, showcase visibility or
  // API errors. Offline personal records live in account-scoped IndexedDB.
  if(event.request.method!=='GET' || url.origin!==location.origin || url.pathname.startsWith('/api/') || url.pathname.startsWith('/u/'))return;
  const navigation=event.request.mode==='navigate';
  // Standalone pages must never replace the offline application's HTML shell.
  if(navigation && !/^\/(?:discover|library|stats|account|feed|profile|people|recommendations|social|(?:movie|person)\/[1-9]\d{0,9})?\/?$/.test(url.pathname))return;
  if(!navigation && !SHELL.includes(url.pathname) && !url.pathname.startsWith('/assets/avatars/'))return;
  event.respondWith((async()=>{
    const cache=await caches.open(VERSION),key=navigation ? '/index.html' : event.request;
    try{const result=await fetch(event.request);if(result.ok)await cache.put(key,result.clone());return result;}
    catch{const saved=await cache.match(key);return saved || new Response('Offline',{status:503});}
  })());
});
