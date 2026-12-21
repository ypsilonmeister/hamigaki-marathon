// 計測画面の描画（バナー・残り時間・リング・ゾーン名・距離・青点・口マップ）
import { ZONES, FRAME_W } from "../config.js";
import { show } from "./screens.js";
const $ = s=>document.querySelector(s);

export function buildMouthMap(){
  const map=$("#mouth-map"); map.innerHTML="";
  ZONES.forEach((z,i)=>{
    const d=document.createElement("div"); d.className="zone-cell"; d.id="zone-"+i;
    d.innerHTML=`<div class="fill" style="transform:scaleX(0)"></div><span>${z.label}<br>${z.dur}秒</span>`;
    map.appendChild(d);
  });
}

// 計測開始時の画面準備
export function prepareBrush({cal, timerOnly}){
  buildMouthMap();
  const fg=$("#brush-face-guide"); if(fg) fg.style.width=(cal.faceWidthPx/FRAME_W*100)+"%";
  show("screen-brush");
  $("#paused-banner").hidden = timerOnly;
  if(timerOnly) $("#brush-video").style.background="#446";
}

export function renderBrush(vm){
  const dot=$("#blob-dot");
  if(vm.dot.op==="hide") dot.hidden=true;
  else if(vm.dot.op==="show"){ dot.hidden=false; dot.style.left=`${vm.dot.leftPct}%`; dot.style.top=`${vm.dot.topPct}%`; }
  const ban=$("#paused-banner");
  if(vm.banner.op==="hide") ban.hidden=true;
  else if(vm.banner.op==="show"){ ban.textContent=vm.banner.text; ban.hidden=false; }
  const mm=Math.floor(vm.remainSec/60), ss=Math.floor(vm.remainSec%60);
  $("#time-left").textContent=`${mm}:${String(ss).padStart(2,"0")}`;
  const circ=326.7;
  $("#ring-fg").style.strokeDashoffset = circ*(1-vm.progress);
  $("#zone-label").textContent=vm.zoneLabel;
  $("#live-stats").textContent=`うごいた距離: ${vm.liveDistance.toFixed(2)}`;
  vm.zones.forEach((z,i)=>{
    const el=$("#zone-"+i); if(!el) return;
    el.querySelector(".fill").style.transform=`scaleX(${z.fill})`;
    el.classList.toggle("active", z.active);
    el.classList.toggle("done", z.done);
  });
}

export const brushView={prepare:prepareBrush, render:renderBrush};
