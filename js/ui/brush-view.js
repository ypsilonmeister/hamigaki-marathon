// 計測画面。ガイドと読み上げ用ラベルはゾーンの切り替わりでだけ更新する。
import { ZONES, TOTAL_SEC, FRAME_W } from "../config.js";
import { show } from "./screens.js";
import { guideFor, mouthSVG } from "./mouth-guide.js";
import { prepareAdventure, showAdventureStep } from "./adventure-view.js";
const $ = s=>document.querySelector(s);
let lastZone=-1;

function buildRoute(){
  $("#zone-route").innerHTML=ZONES.map((_,i)=>`<span id="zone-${i}" class="route-stop"><span class="fill"></span></span>`).join("");
}

function drawZone(index){
  if(index===lastZone) return;
  if(lastZone>=0 && lastZone+1<ZONES.length) $("#zone-"+(lastZone+1)).classList.remove("next");
  lastZone=index;
  showAdventureStep(index);
  if(index+1<ZONES.length) $("#zone-"+(index+1)).classList.add("next");
  const zone=ZONES[index], guide=guideFor(zone);
  $("#mouth-map").innerHTML=mouthSVG(guide);
  $("#guide-location").textContent=guide.location;
  $("#guide-surface").textContent=guide.surface;
  $("#zone-label").textContent=zone.label;
  $("#guide-step").textContent=`${index+1} / ${ZONES.length}`;
  const next=ZONES[index+1];
  if(next){
    const g=guideFor(next);
    $("#guide-next").textContent=`つぎ　${g.location}・${g.surface}`;
  }else $("#guide-next").textContent="ここが さいごだよ";
}

function setMode(timerOnly){
  $("#screen-brush").classList.toggle("timer-only", timerOnly);
  $("#brush-camera").hidden=timerOnly;
}
export function prepareBrush({cal,timerOnly}){
  lastZone=-1; prepareAdventure(); buildRoute(); drawZone(0);
  $("#zone-0").classList.add("active");
  $("#screen-brush").classList.toggle("camera-starting", !timerOnly);
  $("#brush-face-guide").style.width=(cal.faceWidthPx/FRAME_W*100)+"%";
  $("#time-left").textContent=`${Math.floor(TOTAL_SEC/60)}:${String(TOTAL_SEC%60).padStart(2,"0")}`;
  $("#ring-fg").style.strokeDashoffset=326.7;
  $("#live-stats").textContent="";
  $("#paused-banner").hidden=timerOnly;
  if($("#blob-dot").style.left) $("#blob-dot").hidden=true;
  setMode(timerOnly);
  show("screen-brush");
  $("#screen-brush").scrollIntoView?.({block:"start"});
}
export function renderBrush(vm){
  $("#screen-brush").classList.remove("camera-starting");
  const dot=$("#blob-dot");
  if(vm.dot.op==="hide") dot.hidden=true;
  else if(vm.dot.op==="show"){ dot.hidden=false; dot.style.left=`${vm.dot.leftPct}%`; dot.style.top=`${vm.dot.topPct}%`; }
  const ban=$("#paused-banner");
  if(vm.banner.op==="hide") ban.hidden=true;
  else if(vm.banner.op==="show"){ ban.textContent=vm.banner.text; ban.hidden=false; }
  // カメラ拒否でのタイマーモードへの遷移も反映する。
  if($("#brush-camera").hidden!==vm.timerOnly) setMode(vm.timerOnly);
  const mm=Math.floor(vm.remainSec/60), ss=Math.floor(vm.remainSec%60);
  $("#time-left").textContent=`${mm}:${String(ss).padStart(2,"0")}`;
  $("#ring-fg").style.strokeDashoffset=326.7*(1-vm.progress);
  $("#live-stats").textContent=`うごいた距離: ${vm.liveDistance.toFixed(2)}`;
  vm.zones.forEach((z,i)=>{
    const el=$("#zone-"+i);
    el.querySelector(".fill").style.transform=`scaleX(${z.fill})`;
    el.classList.toggle("active",z.active); el.classList.toggle("done",z.done);
    if(z.active) drawZone(i);
  });
}
export const brushView={prepare:prepareBrush,render:renderBrush};
