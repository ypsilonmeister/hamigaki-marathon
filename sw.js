const CACHE = "hamigaki-v17";
const FILES = ["./", "./index.html", "./style.css", "./app.js", "./js/config.js", "./js/util.js", "./js/calibration.js", "./js/tracking.js", "./js/motion.js", "./js/session.js", "./js/records.js", "./js/storage.js", "./js/camera.js", "./js/audio.js", "./js/wakelock.js", "./js/brushing.js", "./js/calib-controller.js", "./js/ui/screens.js", "./js/ui/brush-view.js", "./js/ui/mouth-guide.js", "./js/ui/adventure.js", "./js/ui/stellar-view.js", "./js/stellar.js", "./js/exploration-data.js", "./js/stellar-store.js", "./js/ui/adventure-view.js", "./js/ui/result-view.js", "./js/ui/history-view.js", "./manifest.webmanifest", "./icon.svg", "./icon-180.png", "./icon-512.png", "./audio/omote.mp3", "./audio/ura.mp3", "./audio/kamu.mp3", "./audio/front-omote.mp3", "./audio/front-ura-ue.mp3", "./audio/front-ura-shita.mp3", "./audio/finish.mp3"];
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
