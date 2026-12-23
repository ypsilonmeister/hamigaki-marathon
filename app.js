// はみがきマラソン MVP — エントリ。依存を組み立て、ボタンにハンドラを結ぶだけ
// 設計の要点は DESIGN_NOTES.md、モジュール構成は DESIGN_NOTES.md「モジュール構成と状態遷移」を参照
import { LS_CALIB, LS_SESSIONS, FRAME_W } from "./js/config.js";
import { sanitizeSessions, marathonTotal, mergeImported, crossedMilestones, buildBackup, parseBackup } from "./js/records.js";
import { defaultCalib, markerAdvice } from "./js/calibration.js";
import { storage } from "./js/storage.js";
import * as camera from "./js/camera.js";
import * as audio from "./js/audio.js";
import { requestWakeLock } from "./js/wakelock.js";
import { show } from "./js/ui/screens.js";
import { brushView } from "./js/ui/brush-view.js";
import { renderResult } from "./js/ui/result-view.js";
import { renderHistory, renderStartTotal } from "./js/ui/history-view.js";
import { createBrushingController } from "./js/brushing.js";
import { createCalibController } from "./js/calib-controller.js";

const $ = s=>document.querySelector(s);
const loadSessions = ()=>sanitizeSessions(storage.loadJSON(LS_SESSIONS, []));
const refreshStartTotal = ()=>renderStartTotal(loadSessions());
const refreshHistory = ()=>renderHistory(loadSessions());

// ---------- calibration ----------
function updateCalibStatus(){
  const c=storage.loadJSON(LS_CALIB, null);
  const adv = c ? markerAdvice(c) : null;
  $("#calib-status").textContent = (c ? `登録済み: 色相 ${Math.round(c.h)}° / 顔幅 ${c.faceWidthPx}px` : "まだ色が登録されていません（蛍光ピンクの初期値で動きます）") + (adv ? " ⚠ " + adv : "");
  if(c){ $("#face-width-slider").value=c.faceWidthPx; $("#face-width-val").textContent=c.faceWidthPx; }
}
function updateFaceGuide(){ const v=parseInt($("#face-width-slider").value,10); $("#face-guide").style.width=(v/FRAME_W*100)+"%"; }

const calibCtl = createCalibController({
  camera, storage, alert:(m)=>alert(m), nowIso:()=>new Date().toISOString(),
  ui:{
    showCalib:()=>show("screen-calib"), showStart:()=>show("screen-start"),
    getVideo:()=>$("#calib-video"), getCanvas:()=>$("#calib-canvas"),
    readFaceWidth:()=>parseInt($("#face-width-slider").value,10),
    setPreview:(bg)=>{ $("#sample-preview").style.background=bg; },
    updateStatus:updateCalibStatus, renderStartTotal:refreshStartTotal, updateFaceGuide,
  },
});
$("#btn-calibrate").addEventListener("click", ()=>calibCtl.open());
$("#face-width-slider").addEventListener("input", e=>{ $("#face-width-val").textContent=e.target.value; updateFaceGuide(); });
$("#btn-preset-pink").addEventListener("click", ()=>calibCtl.usePreset());
$("#btn-sample").addEventListener("click", ()=>calibCtl.sample());
$("#btn-calib-save").addEventListener("click", ()=>calibCtl.save());
document.querySelectorAll(".nav-start").forEach(b=>b.addEventListener("click", ()=>calibCtl.leave()));

// ---------- brushing ----------
const brushCtl = createBrushingController({
  now:()=>performance.now(), raf:(cb)=>requestAnimationFrame(cb), caf:(id)=>cancelAnimationFrame(id),
  setTimeout:(fn,ms)=>setTimeout(fn,ms), nowDate:()=>new Date(), alert:(m)=>alert(m),
  camera, audio, requestWakeLock, storage, view:brushView,
  getVideo:()=>$("#brush-video"), getTrackCanvas:()=>$("#track-canvas"),
  getCalib:()=>storage.loadJSON(LS_CALIB, null) || defaultCalib(),
  onCancelled:()=>{ show("screen-start"); refreshStartTotal(); },
  onResult:(record)=>{
    const totalAfter=marathonTotal(loadSessions());
    const totalBefore=totalAfter-(record.effectiveDistance??record.totalDistance);
    renderResult(record, {crossed:crossedMilestones(totalBefore, totalAfter)});
    show("screen-result");
  },
});
$("#btn-finish-early").addEventListener("click", ()=>brushCtl.finish());
$("#btn-start").addEventListener("click", ()=>brushCtl.start(false));
$("#btn-timer-mode").addEventListener("click", ()=>brushCtl.start(true));

// ---------- history ----------
$("#btn-history").addEventListener("click", ()=>{ refreshHistory(); show("screen-history"); });
$("#btn-import").addEventListener("click", ()=>{ $("#import-file").click(); });
$("#import-file").addEventListener("change", e=>{
  const f=e.target.files[0]; if(!f) return;
  f.text().then(t=>{
    try{
      const parsed=parseBackup(JSON.parse(t)); if(!parsed) throw new Error("not backup");
      const {merged, added, skipped}=mergeImported(storage.loadJSON(LS_SESSIONS, []), parsed.sessions);
      let ok=storage.saveJSON(LS_SESSIONS, merged);
      let calibMsg="";
      if(ok && parsed.calibration){ ok=storage.saveJSON(LS_CALIB, parsed.calibration); if(ok){ calibMsg="色登録の設定も復元しました。"; updateCalibStatus(); } }
      if(ok){ alert(`${added}件の記録を取り込みました${skipped?`（形式が違う${skipped}件は除きました）`:""}。${calibMsg}`); } else { alert("保存できませんでした"); }
      refreshHistory();
    }catch(err){ alert("読み込めませんでした（書き出したファイルを選んでください）"); }
    e.target.value="";
  });
});
$("#btn-export").addEventListener("click", ()=>{
  const backup=buildBackup({sessions:storage.loadJSON(LS_SESSIONS, []), calibration:storage.loadJSON(LS_CALIB, null)}, new Date().toISOString());
  const data=JSON.stringify(backup, null, 2);
  const a=document.createElement("a");
  a.href=URL.createObjectURL(new Blob([data],{type:"application/json"}));
  a.download="hamigaki-backup.json"; a.click(); URL.revokeObjectURL(a.href);
});
$("#btn-result-history").addEventListener("click", ()=>{ refreshHistory(); show("screen-history"); });

updateCalibStatus(); refreshStartTotal();
