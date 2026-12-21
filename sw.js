const CACHE = "hamigaki-v3";
const FILES = ["./", "./index.html", "./style.css", "./app.js", "./manifest.webmanifest", "./icon.svg", "./icon-180.png", "./icon-512.png"];
self.addEventListener("install", e=>{ e.waitUntil(caches.open(CACHE).then(c=>c.addAll(FILES))); self.skipWaiting(); });
self.addEventListener("activate", e=>{ e.waitUntil(caches.keys().then(ks=>Promise.all(ks.filter(k=>k.startsWith("hamigaki-") && k!==CACHE).map(k=>caches.delete(k)))).then(()=>self.clients.claim())); });
// HTML/JS/CSS はネットワーク優先（更新が端末に届くように）。失敗時だけキャッシュを返す
self.addEventListener("fetch", e=>{
  e.respondWith(
    fetch(e.request).then(async res=>{
      if(res.ok){
        const copy=res.clone();
        caches.open(CACHE).then(c=>c.put(e.request, copy)).catch(()=>{});
        return res;
      }
      // HTTPエラーではキャッシュを上書きしない。正常なキャッシュがあればそちらを返す
      const cached=await caches.match(e.request);
      return cached || res;
    }).catch(()=>caches.match(e.request))
  );
});
