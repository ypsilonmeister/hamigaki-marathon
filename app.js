// はみがきマラソン MVP — エントリ。依存を組み立て、ボタンにハンドラを結ぶだけ
// 設計の要点は DESIGN_NOTES.md、モジュール構成は DESIGN_NOTES.md「モジュール構成と状態遷移」を参照
import { LS_CALIB, LS_SESSIONS, FRAME_W } from "./js/config.js";
import { sanitizeSessions, marathonTotal, mergeImported, crossedMilestones, buildBackup, parseBackup } from "./js/records.js";
import { defaultCalib } from "./js/calibration.js";
import { storage } from "./js/storage.js";
import * as camera from "./js/camera.js";
import * as audio from "./js/audio.js";
import { requestWakeLock } from "./js/wakelock.js";
import { show } from "./js/ui/screens.js";
import { initAdventureChoices, setFlightDestination } from "./js/ui/adventure-view.js";
import { courseId } from "./js/ui/adventure.js";
import { flightPlan, getDestination, STELLAR_KEY, journeyCourse } from "./js/stellar.js";
import { stellarStore } from "./js/stellar-store.js";
import { renderStellar, renderStellarStart, renderStellarResult } from "./js/ui/stellar-view.js";
import { brushView } from "./js/ui/brush-view.js";
import { renderResult } from "./js/ui/result-view.js";
import { renderHistory, renderStartTotal } from "./js/ui/history-view.js";
import { createBrushingController } from "./js/brushing.js";
import { createCalibController } from "./js/calib-controller.js";

const $ = s=>document.querySelector(s);
const loadSessions = ()=>sanitizeSessions(storage.loadJSON(LS_SESSIONS, []));
const selectedCourse=()=>courseId($('input[name="adventure-course"]:checked')?.value);
const refreshStellarStart=()=>{ const view=stellarStore.read(); renderStellarStart(view.state,{blocked:view.blocked,course:selectedCourse()}); };
const refreshStartTotal = ()=>{renderStartTotal(loadSessions()); refreshStellarStart();};
const refreshHistory = ()=>renderHistory(loadSessions());

// ---------- 星のぼうけん（計測中には操作しない） ----------
let flight=null, resultSerial=0, mapCourse="forest", lastResultCourse="forest";
function openStellar(e){
  mapCourse=e?.currentTarget?.id==="btn-result-stellar"?lastResultCourse:selectedCourse();
  const view=stellarStore.read();
  renderStellar(view.state,{blocked:view.blocked,course:mapCourse});
  show("screen-stellar");
  $("#screen-stellar").scrollIntoView?.({block:"start"});
}
$("#btn-stellar").addEventListener("click",openStellar);
$("#btn-result-stellar").addEventListener("click",openStellar);
$("#btn-stellar-back").addEventListener("click",()=>{
  const input=$('input[name="adventure-course"][value="'+mapCourse+'"]');
  if(input)input.checked=true;
  show("screen-start"); refreshStartTotal();
  $("#screen-start").scrollIntoView?.({block:"start"});
});
$("#stellar-content").addEventListener("click",async e=>{
  const tab=e.target.closest?.("button[data-course-map]");
  if(tab&&journeyCourse(tab.dataset.courseMap)){
    mapCourse=tab.dataset.courseMap;
    const v=stellarStore.read();renderStellar(v.state,{blocked:v.blocked,course:mapCourse});
    $('button[data-course-map="'+mapCourse+'"]')?.focus?.({preventScroll:true});return;
  }
  const button=e.target.closest?.("button[data-target],button[data-upgrade]");
  if(!button||button.disabled)return;
  const target=button.dataset.target, upgrade=button.dataset.upgrade;
  button.disabled=true;
  let result;
  try{result=target?await stellarStore.choose(target):await stellarStore.buy(upgrade,Number(button.dataset.level));}
  catch{result={...stellarStore.read(),blocked:true,message:"ぼうけんの記録を確認できませんでした。"};}
  renderStellar(result.state,{message:result.message,blocked:result.blocked,course:mapCourse});
  refreshStellarStart();
  const focus=target?document.querySelector('button[data-target="'+target+'"]'):document.querySelector('button[data-upgrade="'+upgrade+'"]');
  (focus?.disabled?focus.closest?.("article"):focus)?.focus?.({preventScroll:true});
});
if(typeof window!=="undefined")window.addEventListener("storage",e=>{
  if(e.key!==STELLAR_KEY)return;
  refreshStellarStart();
  if($("#screen-stellar").classList.contains("active")){const v=stellarStore.read();renderStellar(v.state,{blocked:v.blocked,course:mapCourse});}
});

// ---------- calibration ----------
function updateCalibStatus(){
  const c=storage.loadJSON(LS_CALIB, null);
  $("#calib-status").textContent = (c ? `登録済み: 色相 ${Math.round(c.h)}° / 顔幅 ${c.faceWidthPx}px` : "まだ色が登録されていません（登録しなくても、動きで追跡します）");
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
  onCancelled:()=>{ flight=null; show("screen-start"); refreshStartTotal(); },
  onResult:(record)=>{
    const totalAfter=marathonTotal(loadSessions());
    const totalBefore=totalAfter-(record.effectiveDistance??record.totalDistance);
    const mission=flight; flight=null; lastResultCourse=journeyCourse(mission?.course)||selectedCourse();const serial=++resultSerial;
    renderResult(record, {crossed:crossedMilestones(totalBefore, totalAfter)});
    $("#stellar-result").innerHTML="";
    $("#btn-result-stellar").textContent="✦ ぼうけんマップ・道具";
    show("screen-result");
    $("#screen-result").scrollIntoView?.({block:"start"});
    stellarStore.award(record,mission).then(result=>{
      if(serial===resultSerial){$("#stellar-result").innerHTML=renderStellarResult(result.state,result.outcome,record);
        if(result.outcome?.target&&result.state?.routes[result.outcome.target]===getDestination(result.outcome.target)?.distance)$("#btn-result-stellar").textContent="✦ 次の行き先をえらぶ";}
      refreshStellarStart();
      if($("#screen-stellar").classList.contains("active"))renderStellar(result.state,{blocked:result.blocked,course:mapCourse});
    }).catch(()=>{
      const view=stellarStore.read();
      if(serial===resultSerial)$("#stellar-result").innerHTML=renderStellarResult(view.state,{blocked:true},record);
    });
  },
});
$("#btn-cancel-brush")?.addEventListener("click", ()=>brushCtl.cancel());
$("#btn-finish-early").addEventListener("click", ()=>brushCtl.finish());
function beginBrush(timerOnly){
  if(brushCtl.state!=="idle")return;
  const course=selectedCourse();
  flight=flightPlan(stellarStore.read().state,course);
  setFlightDestination(getDestination(flight.target)?.name||"");
  return brushCtl.start(timerOnly);
}
$("#btn-start").addEventListener("click", ()=>beginBrush(false));
$("#btn-timer-mode").addEventListener("click", ()=>beginBrush(true));

// ---------- history ----------
$("#btn-history").addEventListener("click", ()=>{ refreshHistory(); show("screen-history"); });
$("#btn-import").addEventListener("click", ()=>{ $("#import-file").click(); });
$("#import-file").addEventListener("change", e=>{
  const f=e.target.files[0]; if(!f) return;
  f.text().then(async t=>{
    try{
      const parsed=parseBackup(JSON.parse(t)); if(!parsed) throw new Error("not backup");
      const {merged, added, skipped}=mergeImported(storage.loadJSON(LS_SESSIONS, []), parsed.sessions);
      let ok=storage.saveJSON(LS_SESSIONS, merged);
      let calibMsg="";
      if(ok && parsed.calibration){ ok=storage.saveJSON(LS_CALIB, parsed.calibration); if(ok){ calibMsg="色登録の設定も復元しました。"; updateCalibStatus(); } }
      let stellarMsg="";
      if(ok){
        try{ const restored=await stellarStore.restore(parsed.stellar,merged); stellarMsg=restored.message||""; }
        catch{stellarMsg="ぼうけんの記録は復元できませんでした。";}
        refreshStellarStart();
        alert(`${added}件の記録を取り込みました${skipped?`（形式が違う${skipped}件は除きました）`:""}。${calibMsg}${stellarMsg}`);
      } else { alert("保存できませんでした"); }
      refreshHistory();
    }catch(err){ alert("読み込めませんでした（書き出したファイルを選んでください）"); }
    e.target.value="";
  });
});
$("#btn-export").addEventListener("click", ()=>{
  const v=stellarStore.read();
  const backup=buildBackup({sessions:storage.loadJSON(LS_SESSIONS, []), calibration:storage.loadJSON(LS_CALIB, null), stellar:v.blocked?undefined:v.state}, new Date().toISOString());
  const data=JSON.stringify(backup, null, 2);
  const a=document.createElement("a");
  a.href=URL.createObjectURL(new Blob([data],{type:"application/json"}));
  a.download="hamigaki-backup.json"; a.click(); URL.revokeObjectURL(a.href);
});
$("#btn-result-history").addEventListener("click", ()=>{ refreshHistory(); show("screen-history"); });

initAdventureChoices();$("#adventure-choices").addEventListener("change",refreshStellarStart); updateCalibStatus(); refreshStartTotal();
stellarStore.initialize(loadSessions()).then(view=>{
  renderStellarStart(view.state,{blocked:view.blocked,course:selectedCourse()});
  if(view.recovered>0)$("#stellar-start-status").textContent+=` ・ 以前のはみがき分 +${view.recovered}P を もどしたよ！`;
  if($("#screen-stellar").classList.contains("active"))renderStellar(view.state,{blocked:view.blocked,course:mapCourse});
}).catch(refreshStellarStart);
