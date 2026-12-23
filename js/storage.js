// localStorage アダプタ（段階的縮退を含む）。createStorage(backend) でテスト用の保存先を注入できる
import { LS_SESSIONS, LS_LAST_TRACK } from "./config.js";

export function createStorage(backend){
  function loadJSON(k, def){ try{ const v=backend.getItem(k); return v?JSON.parse(v):def; }catch(e){ return def; } }
  function saveJSON(k,v){
    try{ backend.setItem(k, JSON.stringify(v)); return true; }
    catch(e){
      // 容量あふれ等: 直近軌跡（再生成可能なデータ）を捨てて再試行する
      try{ backend.removeItem(LS_LAST_TRACK); backend.setItem(k, JSON.stringify(v)); return true; }
      catch(e2){ console.warn("save failed", k, e2); return false; }
    }
  }
  function saveSession(record){
    const sessions=loadJSON(LS_SESSIONS, []); sessions.push(record);
    let ok=saveJSON(LS_SESSIONS, sessions);
    if(!ok){
      // 古い記録からゾーン詳細だけ落として（集計値は残す）再試行する
      const pruned=sessions.map((x,i)=> i<sessions.length-1 ? {...x, zones:undefined} : x);
      ok=saveJSON(LS_SESSIONS, pruned);
    }
    return {ok};
  }
  function saveLastTrack(positions){ return saveJSON(LS_LAST_TRACK, positions); }
  return {loadJSON, saveJSON, saveSession, saveLastTrack};
}

// 既定: ブラウザの localStorage（呼び出し時に参照する）
export const storage=createStorage({
  getItem:k=>localStorage.getItem(k), setItem:(k,v)=>localStorage.setItem(k,v), removeItem:k=>localStorage.removeItem(k),
});
export const {loadJSON, saveJSON, saveSession, saveLastTrack}=storage;
