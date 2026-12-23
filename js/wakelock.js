// WakeLock の要求と遅延到着の扱い（#6）
// 届いた時点で isStillWanted() が偽、または先に release() されていたら、届いたロックを即解放する
export function requestWakeLock(isStillWanted){
  let lock=null, released=false;
  try{ if(navigator.wakeLock) navigator.wakeLock.request("screen").then(wl=>{
    if(released || !isStillWanted()){ try{ wl.release(); }catch(e){} }
    else lock=wl;
  }).catch(()=>{}); }catch(e){}
  return {release(){ released=true; if(lock){ try{ lock.release(); }catch(e){} lock=null; } }};
}
