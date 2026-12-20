"use strict";
// はみがきマラソン MVP
// 設計: ~/workspace/hamigaki-game/DESIGN.md
// しきい値等の実装判断は DESIGN.md 末尾「実装メモ」を参照。

const ZONES = [];
(function buildZones(){
  const quads = [
    {id:"UR", label:"右上のおくば"},
    {id:"UL", label:"左上のおくば"},
    {id:"LL", label:"左下のおくば"},
    {id:"LR", label:"右下のおくば"},
  ];
  const surfaces = [
    {id:"omote", label:"表", dur:10, speech:"表をみがくよ"},
    {id:"ura", label:"裏", dur:10, speech:"つぎは裏だよ"},
    {id:"kamu", label:"かみ合わせ面", dur:5, speech:"つぎは かみ合わせ面だよ"},
  ];
  for(const s of surfaces){
    for(const q of quads) ZONES.push({id:`${s.id}-${q.id}`, surface:s.id, surfaceLabel:s.label, quad:q.id, label:`${s.label}・${q.label}`, dur:s.dur, speech:s.speech, firstOfSurface: q===quads[0]});
  }
  ZONES.push({id:"front-omote", surface:"front-omote", surfaceLabel:"前歯", label:"前歯・表", dur:10, speech:"つぎは前歯だよ", firstOfSurface:true});
  ZONES.push({id:"front-ura", surface:"front-ura", surfaceLabel:"前歯", label:"前歯・裏", dur:10, speech:"つぎは前歯の裏だよ", firstOfSurface:true});
})();
// 合計確認: 4*10+4*10+4*5+10+10 = 120
const TOTAL_SEC = ZONES.reduce((a,z)=>a+z.dur,0);

// ---- 適切な動きのしきい値（顔幅/秒, DESIGN.md 実装メモ）----
const SPEED_MIN = 0.15;   // これ未満は「止まっている」
const SPEED_MAX = 3.0;    // これ超は「大きく暴れている」
const WINDOW_MS = 500;    // 速度の平滑化窓
const MIN_BLOB_PX = 30;   // blob とみなす最小画素数 (320x240換算)
const FRAME_W = 320, FRAME_H = 240;

const LS_CALIB = "hamigaki-calibration-v1";
const LS_SESSIONS = "hamigaki-sessions-v1";
const LS_LAST_TRACK = "hamigaki-last-track-v1";

// ---------- utilities ----------
const $ = s=>document.querySelector(s);
function loadJSON(k, def){ try{ const v=localStorage.getItem(k); return v?JSON.parse(v):def; }catch(e){ return def; } }
function saveJSON(k,v){ localStorage.setItem(k, JSON.stringify(v)); }
function rgbToHsv(r,g,b){
  r/=255; g/=255; b/=255;
  const mx=Math.max(r,g,b), mn=Math.min(r,g,b), d=mx-mn;
  let h=0;
  if(d){ if(mx===r) h=((g-b)/d)%6; else if(mx===g) h=(b-r)/d+2; else h=(r-g)/d+4; h*=60; if(h<0)h+=360; }
  const s = mx? d/mx : 0;
  return [h, s, mx];
}
function hueDist(a,b){ const d=Math.abs(a-b)%360; return d>180?360-d:d; }
function median(arr){ if(!arr.length) return null; const a=[...arr].sort((x,y)=>x-y); return a[Math.floor(a.length/2)]; }
function show(id){
  document.querySelectorAll(".screen").forEach(e=>e.classList.remove("active"));
  $("#"+id).classList.add("active");
}
function beep(freq=880, dur=0.12, when=0){
  try{
    const ctx = beep._ctx || (beep._ctx = new (window.AudioContext||window.webkitAudioContext)());
    const o=ctx.createOscillator(), g=ctx.createGain();
    o.frequency.value=freq; o.type="sine"; g.gain.value=0.15;
    o.connect(g); g.connect(ctx.destination);
    o.start(ctx.currentTime+when); o.stop(ctx.currentTime+when+dur);
  }catch(e){}
}
function speak(text){
  try{
    const u=new SpeechSynthesisUtterance(text); u.lang="ja-JP"; u.rate=1.05;
    speechSynthesis.cancel(); speechSynthesis.speak(u);
  }catch(e){}
}

// ---------- calibration ----------
let calibStream=null, sampledHSV=null;
function calib(){ return loadJSON(LS_CALIB, null); }
function updateCalibStatus(){
  const c=calib();
  $("#calib-status").textContent = c ? `登録済み: 色相 ${Math.round(c.h)}° / 顔幅 ${c.faceWidthPx}px` : "まだ色が登録されていません（蛍光ピンクの初期値で動きます）";
  if(c){ $("#face-width-slider").value=c.faceWidthPx; $("#face-width-val").textContent=c.faceWidthPx; }
}
async function startVideo(videoEl){
  const stream = await navigator.mediaDevices.getUserMedia({video:{width:640,height:480,facingMode:"user"}, audio:false});
  videoEl.srcObject=stream; return stream;
}
function stopStream(s){ if(s) s.getTracks().forEach(t=>t.stop()); }

$("#btn-calibrate").addEventListener("click", async ()=>{
  show("screen-calib");
  try{ calibStream = await startVideo($("#calib-video")); }
  catch(e){ alert("カメラが使えませんでした。タイマーだけのモードを使ってください。"); show("screen-start"); }
});
$("#face-width-slider").addEventListener("input", e=>{ $("#face-width-val").textContent=e.target.value; });
$("#btn-preset-pink").addEventListener("click", ()=>{
  sampledHSV=[330,0.65,0.9]; // 蛍光ピンク近似
  $("#sample-preview").style.background="rgb(255,80,180)";
});
$("#btn-sample").addEventListener("click", ()=>{
  const v=$("#calib-video"), c=$("#calib-canvas"), ctx=c.getContext("2d",{willReadFrequently:true});
  ctx.drawImage(v,0,0,FRAME_W,FRAME_H);
  // 中央 90x90 (表示換算) -> canvas換算では中央 45x45 程度をサンプル
  const size=40, x0=FRAME_W/2-size/2, y0=FRAME_H/2-size/2;
  const img=ctx.getImageData(x0,y0,size,size).data;
  let hs=[],ss=[],vs=[],rSum=0,gSum=0,bSum=0,n=0;
  for(let i=0;i<img.length;i+=4){
    const [h,s,vv]=rgbToHsv(img[i],img[i+1],img[i+2]);
    hs.push(h); ss.push(s); vs.push(vv); rSum+=img[i]; gSum+=img[i+1]; bSum+=img[i+2]; n++;
  }
  sampledHSV=[median(hs), median(ss), median(vs)];
  $("#sample-preview").style.background=`rgb(${Math.round(rSum/n)},${Math.round(gSum/n)},${Math.round(bSum/n)})`;
});
$("#btn-calib-save").addEventListener("click", ()=>{
  const faceWidthPx=parseInt($("#face-width-slider").value,10);
  const prev=calib();
  const hsv = sampledHSV || (prev? [prev.h, prev.s, prev.v] : [330,0.65,0.9]);
  saveJSON(LS_CALIB, {h:hsv[0], s:hsv[1], v:hsv[2], hTol:25, sMin:Math.max(0.25, hsv[1]-0.35), vMin:Math.max(0.2, hsv[2]-0.4), faceWidthPx, updatedAt:new Date().toISOString()});
  stopStream(calibStream); calibStream=null;
  updateCalibStatus(); show("screen-start");
});
document.querySelectorAll(".nav-start").forEach(b=>b.addEventListener("click", ()=>{
  stopStream(calibStream); calibStream=null; updateCalibStatus(); renderStartTotal(); show("screen-start");
}));

// ---------- tracking ----------
function defaultCalib(){ return {h:330,s:0.65,v:0.9,hTol:25,sMin:0.3,vMin:0.35,faceWidthPx:150}; }

function analyzeFrame(ctx, cal){
  ctx.drawImage(brushState.video,0,0,FRAME_W,FRAME_H);
  const img=ctx.getImageData(0,0,FRAME_W,FRAME_H).data;
  let n=0, sx=0, sy=0, sxx=0, syy=0, sxy=0;
  for(let y=0;y<FRAME_H;y++){
    for(let x=0;x<FRAME_W;x++){
      const i=(y*FRAME_W+x)*4;
      const [h,s,v]=rgbToHsv(img[i],img[i+1],img[i+2]);
      if(hueDist(h,cal.h)<=cal.hTol && s>=cal.sMin && v>=cal.vMin){
        n++; sx+=x; sy+=y; sxx+=x*x; syy+=y*y; sxy+=x*y;
      }
    }
  }
  if(n<MIN_BLOB_PX) return null;
  const cx=sx/n, cy=sy/n;
  const mu20=sxx/n-cx*cx, mu02=syy/n-cy*cy, mu11=sxy/n-cx*cy;
  const angle = 0.5*Math.atan2(2*mu11, mu20-mu02)*180/Math.PI; // -90..90 主軸の傾き
  return {x:cx, y:cy, angle, pixels:n};
}

// 方向分類: 区間ごとに 横/縦/斜め、円は方向転回量から推定
function classifySegment(dx,dy){
  const ax=Math.abs(dx), ay=Math.abs(dy);
  if(ax<1e-6 && ay<1e-6) return null;
  if(ax>2*ay) return "yoko";
  if(ay>2*ax) return "tate";
  return "naname";
}

let brushState=null;
function newZoneStats(){ return {effective:0, stopped:0, distance:0, angles:[], strokes:0, speeds:[], dir:{yoko:0,tate:0,naname:0,en:0}, track:[]}; }

async function startBrushing(timerOnly){
  const cal = calib() || defaultCalib();
  brushState = {
    timerOnly, cal,
    video: $("#brush-video"),
    zoneIdx:0, zoneStats: ZONES.map(newZoneStats),
    totalEffective:0, realStart: performance.now(), lastTs:null,
    positions: [], // {t, x(fw), y(fw)}
    lastPos:null, lastDirAngle:null, turnAccum:0, turnWindowStart:0,
    strokeAxisSign:0, strokeExtreme:0,
    raf:null, finished:false, stream:null,
  };
  buildMouthMap();
  show("screen-brush");
  $("#paused-banner").hidden = timerOnly;
  if(!timerOnly){
    try{ brushState.stream = await startVideo(brushState.video); }
    catch(e){
      // フォールバック: タイマーのみモード
      brushState.timerOnly=true;
      alert("カメラが使えなかったので、タイマーだけのモードで始めます。");
    }
  } else {
    brushState.video.style.background="#446";
  }
  speak(ZONES[0].speech);
  beep(880,0.12);
  brushState.lastTs=performance.now();
  brushState.raf=requestAnimationFrame(tick);
}

function currentSpeedFwPerSec(now){
  // 直近 WINDOW_MS の移動距離 / 時間
  const pos=brushState.positions;
  const cutoff=now-WINDOW_MS;
  let i=pos.length-1; while(i>0 && pos[i-1].t>=cutoff) i--;
  if(pos.length-i<2) return 0;
  let d=0; for(let k=i+1;k<pos.length;k++){ d+=Math.hypot(pos[k].x-pos[k-1].x, pos[k].y-pos[k-1].y); }
  const dt=(pos[pos.length-1].t-pos[i].t)/1000;
  return dt>0 ? d/dt : 0;
}

function tick(now){
  if(!brushState || brushState.finished) return;
  const dtReal=(now-brushState.lastTs)/1000; brushState.lastTs=now;
  const zone=ZONES[brushState.zoneIdx];
  const zs=brushState.zoneStats[brushState.zoneIdx];
  let appropriate = brushState.timerOnly;
  let blob=null;

  if(!brushState.timerOnly){
    const ctx=$("#track-canvas").getContext("2d",{willReadFrequently:true});
    blob=analyzeFrame(ctx, brushState.cal);
    const dot=$("#blob-dot");
    if(blob){
      const fw=brushState.cal.faceWidthPx;
      const nx=blob.x/fw, ny=blob.y/fw;
      dot.hidden=false;
      // 鏡像表示に合わせる
      dot.style.left = `${(1-blob.x/FRAME_W)*100}%`;
      dot.style.top = `${blob.y/FRAME_H*100}%`;
      if(brushState.lastPos){
        const dx=nx-brushState.lastPos.x, dy=ny-brushState.lastPos.y;
        const seg=Math.hypot(dx,dy);
        if(seg>0.001 && seg<0.5){ // 跳躍はノイズとして除外
          zs.distance+=seg;
          const dirA=Math.atan2(dy,dx);
          // 円判定: 方向転回の累積
          if(brushState.lastDirAngle!==null){
            let da=dirA-brushState.lastDirAngle;
            while(da>Math.PI)da-=2*Math.PI; while(da<-Math.PI)da+=2*Math.PI;
            brushState.turnAccum+=Math.abs(da);
          }
          brushState.lastDirAngle=dirA;
          let kind=classifySegment(dx,dy);
          if(brushState.turnAccum>Math.PI*1.5){ kind="en"; brushState.turnAccum=0; }
          if(kind) zs.dir[kind]+=seg;
          // ストローク: 主に横方向の反転を数える（極値からの反転＋ヒステリシス）
          const axisVal = Math.abs(dx)>=Math.abs(dy)? nx : ny;
          const sign = Math.abs(dx)>=Math.abs(dy)? Math.sign(dx):Math.sign(dy);
          if(brushState.strokeAxisSign!==0 && sign!==0 && sign!==brushState.strokeAxisSign){
            if(Math.abs(axisVal-brushState.strokeExtreme)>0.02){ zs.strokes++; brushState.strokeExtreme=axisVal; }
          }
          if(sign!==0) brushState.strokeAxisSign=sign;
          if(!brushState.strokeExtreme) brushState.strokeExtreme=axisVal;
        }
      }
      brushState.lastPos={x:nx,y:ny};
      brushState.positions.push({t:now,x:nx,y:ny});
      if(brushState.positions.length>600) brushState.positions.splice(0, brushState.positions.length-600);
      zs.angles.push(blob.angle);
      const spd=currentSpeedFwPerSec(now);
      zs.speeds.push(spd);
      appropriate = spd>=SPEED_MIN && spd<=SPEED_MAX;
    } else {
      dot.hidden=true; appropriate=false; brushState.lastPos=null; brushState.lastDirAngle=null;
    }
  }

  if(appropriate){
    zs.effective+=dtReal; brushState.totalEffective+=dtReal;
    $("#paused-banner").hidden=true;
  } else {
    zs.stopped+=dtReal;
    if(!brushState.timerOnly) $("#paused-banner").hidden=false;
  }

  // UI更新
  const remain=Math.max(0, TOTAL_SEC-brushState.totalEffective);
  const mm=Math.floor(remain/60), ss=Math.floor(remain%60);
  $("#time-left").textContent=`${mm}:${String(ss).padStart(2,"0")}`;
  const circ=326.7;
  $("#ring-fg").style.strokeDashoffset = circ*(1-brushState.totalEffective/TOTAL_SEC);
  $("#zone-label").textContent=zone.label;
  $("#live-stats").textContent=`うごいた距離: ${brushState.zoneStats.reduce((a,z)=>a+z.distance,0).toFixed(2)}`;
  updateMouthMap();

  // ゾーン進行
  if(zs.effective>=zone.dur){
    if(brushState.zoneIdx>=ZONES.length-1){ finishBrushing(); return; }
    brushState.zoneIdx++;
    const nz=ZONES[brushState.zoneIdx];
    beep(880,0.1); setTimeout(()=>beep(1174,0.12),130);
    if(nz.firstOfSurface) speak(nz.speech);
  }
  brushState.raf=requestAnimationFrame(tick);
}

function summarizeZone(zs, zone){
  const totalDir=zs.dir.yoko+zs.dir.tate+zs.dir.naname+zs.dir.en || 1;
  const pct=k=>Math.round(zs.dir[k]/totalDir*100);
  return {
    id:zone.id, label:zone.label, effective:+zs.effective.toFixed(1), stopped:+zs.stopped.toFixed(1),
    distance:+zs.distance.toFixed(3),
    direction:{yoko:pct("yoko"), tate:pct("tate"), naname:pct("naname"), en:pct("en")},
    angleMedian: zs.angles.length? +median(zs.angles).toFixed(1): null,
    strokes: zs.strokes,
    strokeHz: zs.effective>0? +(zs.strokes/zs.effective).toFixed(2):0,
    speedAvg: zs.speeds.length? +(zs.speeds.reduce((a,b)=>a+b,0)/zs.speeds.length).toFixed(2):0,
    speedMax: zs.speeds.length? +Math.max(...zs.speeds).toFixed(2):0,
  };
}

function finishBrushing(){
  if(!brushState || brushState.finished) return;
  brushState.finished=true;
  cancelAnimationFrame(brushState.raf);
  stopStream(brushState.stream);
  const realSec=(performance.now()-brushState.realStart)/1000;
  const zones=brushState.zoneStats.map((zs,i)=>summarizeZone(zs, ZONES[i]));
  const totalDistance=zones.reduce((a,z)=>a+z.distance,0);
  const allAngles=brushState.zoneStats.flatMap(z=>z.angles);
  const allSpeeds=brushState.zoneStats.flatMap(z=>z.speeds);
  const totalStrokes=zones.reduce((a,z)=>a+z.strokes,0);
  const nowD=new Date();
  const session={
    id: nowD.toISOString(), date: nowD.toISOString().slice(0,10),
    slot: nowD.getHours()<15 ? "asa":"yoru",
    effectiveSec:+brushState.totalEffective.toFixed(1), realSec:+realSec.toFixed(1),
    totalDistance:+totalDistance.toFixed(3),
    angleMedian: allAngles.length? +median(allAngles).toFixed(1):null,
    strokes: totalStrokes,
    speedAvg: allSpeeds.length? +(allSpeeds.reduce((a,b)=>a+b,0)/allSpeeds.length).toFixed(2):0,
    speedMax: allSpeeds.length? +Math.max(...allSpeeds).toFixed(2):0,
    timerOnly: brushState.timerOnly, zones,
  };
  const sessions=loadJSON(LS_SESSIONS, []); sessions.push(session); saveJSON(LS_SESSIONS, sessions);
  saveJSON(LS_LAST_TRACK, brushState.positions.slice(-300));
  speak("おつかれさま！よくみがけたね");
  beep(1046,0.15); setTimeout(()=>beep(1318,0.2),180);
  renderResult(session);
  brushState=null;
  show("screen-result");
}
$("#btn-finish-early").addEventListener("click", finishBrushing);
$("#btn-start").addEventListener("click", ()=>startBrushing(false));
$("#btn-timer-mode").addEventListener("click", ()=>startBrushing(true));

// ---------- mouth map ----------
function buildMouthMap(){
  const map=$("#mouth-map"); map.innerHTML="";
  ZONES.forEach((z,i)=>{
    const d=document.createElement("div"); d.className="zone-cell"; d.id="zone-"+i;
    d.innerHTML=`<div class="fill" style="transform:scaleX(0)"></div><span>${z.label}<br>${z.dur}秒</span>`;
    map.appendChild(d);
  });
}
function updateMouthMap(){
  ZONES.forEach((z,i)=>{
    const el=$("#zone-"+i); if(!el) return;
    const zs=brushState.zoneStats[i];
    el.querySelector(".fill").style.transform=`scaleX(${Math.min(1, zs.effective/z.dur)})`;
    el.classList.toggle("active", i===brushState.zoneIdx);
    el.classList.toggle("done", zs.effective>=z.dur);
  });
}

// ---------- result / history ----------
function renderResult(s){
  $("#result-summary").innerHTML=`
    <p>できた時間: <strong>${s.effectiveSec}秒</strong> / ${TOTAL_SEC}秒</p>
    <p>ほんとうにかかった時間: ${s.realSec}秒（とまっていた時間: ${(s.realSec-s.effectiveSec).toFixed(1)}秒）</p>
    <p>うごいた距離: <strong>${s.totalDistance.toFixed(2)}</strong>（顔幅=1）</p>
    <p>ストローク: ${s.strokes}回 / 柄の傾き中央値: ${s.angleMedian===null?"—":s.angleMedian+"°"} / 速度 平均${s.speedAvg}・最大${s.speedMax}</p>
    ${s.timerOnly?'<p class="note">タイマーだけのモードでした</p>':""}`;
  $("#result-zones").innerHTML = "<table><tr><th>ゾーン</th><th>できた</th><th>止まった</th><th>距離</th><th>方向 横/縦/斜/円</th><th>傾き</th><th>ストローク</th></tr>"+
    s.zones.map(z=>`<tr><td>${z.label}</td><td>${z.effective}秒</td><td>${z.stopped}秒</td><td>${z.distance}</td><td>${z.direction.yoko}/${z.direction.tate}/${z.direction.naname}/${z.direction.en}%</td><td>${z.angleMedian===null?"—":z.angleMedian+"°"}</td><td>${z.strokes}</td></tr>`).join("")+"</table>";
}
function renderStartTotal(){
  const sessions=loadJSON(LS_SESSIONS, []);
  $("#start-total-distance").textContent=sessions.reduce((a,s)=>a+s.totalDistance,0).toFixed(2);
}
function streakDays(sessions){
  const days=new Set(sessions.map(s=>s.date));
  let streak=0; const d=new Date();
  // 今日まだ無ければ昨日から数える
  const fmt=x=>x.toISOString().slice(0,10);
  if(!days.has(fmt(d))) d.setDate(d.getDate()-1);
  while(days.has(fmt(d))){ streak++; d.setDate(d.getDate()-1); }
  return streak;
}
function renderHistory(){
  const sessions=loadJSON(LS_SESSIONS, []);
  $("#hist-total-distance").textContent=sessions.reduce((a,s)=>a+s.totalDistance,0).toFixed(2);
  const weekAgo=new Date(); weekAgo.setDate(weekAgo.getDate()-7);
  const weekSec=sessions.filter(s=>new Date(s.date)>=weekAgo).reduce((a,s)=>a+s.effectiveSec,0);
  $("#hist-stats").innerHTML=`連続日数: <strong>${streakDays(sessions)}日</strong> / 今週の合計: ${weekSec.toFixed(0)}秒 / 全記録: ${sessions.length}回`;
  // 直近7日バー
  const chart=$("#hist-chart"); chart.innerHTML="";
  for(let i=6;i>=0;i--){
    const d=new Date(); d.setDate(d.getDate()-i); const key=d.toISOString().slice(0,10);
    const sec=sessions.filter(s=>s.date===key).reduce((a,s)=>a+s.effectiveSec,0);
    const col=document.createElement("div"); col.className="bar-col";
    col.innerHTML=`<div class="bar" style="height:${Math.min(100, sec/240*100)}px"></div><small>${key.slice(5)}</small><small>${sec.toFixed(0)}秒</small>`;
    chart.appendChild(col);
  }
  $("#hist-list").innerHTML = sessions.length? "<table><tr><th>日</th><th>朝/夜</th><th>できた</th><th>距離</th></tr>"+
    [...sessions].reverse().slice(0,30).map(s=>`<tr><td>${s.date}</td><td>${s.slot==="asa"?"朝":"夜"}</td><td>${s.effectiveSec}秒</td><td>${s.totalDistance}</td></tr>`).join("")+"</table>" : "<p>まだ記録がありません</p>";
}
$("#btn-history").addEventListener("click", ()=>{ renderHistory(); show("screen-history"); });
$("#btn-result-history").addEventListener("click", ()=>{ renderHistory(); show("screen-history"); });

updateCalibStatus(); renderStartTotal();
