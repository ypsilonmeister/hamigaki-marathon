// 履歴・旅程・スタート画面の累計の描画。sessions は sanitizeSessions 済みの配列
import { MILESTONES } from "../config.js";
import { localDateStr, addDays, slotLabel } from "../util.js";
import { marathonTotal, milestoneReachedDates, streakDays } from "../records.js";
const $ = s=>document.querySelector(s);

export function renderJourney(sessions){
  const el=$("#journey"); if(!el) return;
  const total=marathonTotal(sessions);
  const dates=milestoneReachedDates(sessions);
  const next=MILESTONES.find(m=>total<m.at);
  const prev=[...MILESTONES].reverse().find(m=>total>=m.at);
  let html="";
  if(next){
    const base=prev?prev.at:0;
    const pct=Math.min(100, Math.max(0,(total-base)/(next.at-base)*100));
    html+=`<p>つぎは ${next.icon} <strong>${next.name}</strong>（あと ${(next.at-total).toFixed(1)})</p><div class="journey-bar"><div style="width:${pct.toFixed(1)}%"></div></div>`;
  } else {
    html+=`<p>🌌 太陽系の外まで到達しました！</p>`;
  }
  html+=`<ul class="journey-list">`+MILESTONES.map(m=>{
    const reached=total>=m.at;
    return `<li class="${reached?"reached":""}">${m.icon} ${m.name} <span class="note">${m.at}${reached&&dates[m.at]?` ・ ${dates[m.at]} とうちゃく`:""}</span></li>`;
  }).join("")+`</ul>`;
  el.innerHTML=html;
}
export function renderStartTotal(sessions){
  $("#start-total-distance").textContent=marathonTotal(sessions).toFixed(2);
}
export function renderHistory(sessions){
  $("#hist-total-distance").textContent=marathonTotal(sessions).toFixed(2);
  renderJourney(sessions);
  const weekStart=localDateStr(addDays(new Date(),-6));
  const weekSec=sessions.filter(s=>s.date>=weekStart).reduce((a,s)=>a+s.effectiveSec,0);
  $("#hist-stats").innerHTML=`連続日数: <strong>${streakDays(sessions)}日</strong> / 今週の合計: ${weekSec.toFixed(0)}秒 / 全記録: ${sessions.length}回`;
  // 直近7日バー
  const chart=$("#hist-chart"); chart.innerHTML="";
  for(let i=6;i>=0;i--){
    const key=localDateStr(addDays(new Date(),-i));
    const sec=sessions.filter(s=>s.date===key).reduce((a,s)=>a+s.effectiveSec,0);
    const col=document.createElement("div"); col.className="bar-col";
    col.innerHTML=`<div class="bar" style="height:${Math.min(100, sec/240*100)}px"></div><small>${key.slice(5)}</small><small>${sec.toFixed(0)}秒</small>`;
    chart.appendChild(col);
  }
  $("#hist-list").innerHTML = sessions.length? "<table><tr><th>日</th><th>朝/昼/夜</th><th>できた</th><th>距離</th></tr>"+
    [...sessions].reverse().slice(0,30).map(s=>`<tr><td>${s.date}</td><td>${slotLabel(s.slot)}</td><td>${s.effectiveSec}秒${s.completed===false?"（途中）":""}</td><td>${(s.effectiveDistance??s.totalDistance)}</td></tr>`).join("")+"</table>" : "<p>まだ記録がありません</p>";
}
