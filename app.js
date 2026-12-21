"use strict";
// はみがきマラソン MVP
// 設計の要点は DESIGN_NOTES.md を参照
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

// ---- 適切な動きのしきい値（顔幅/秒, DESIGN_NOTES.md）----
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
function saveJSON(k,v){
  try{ localStorage.setItem(k, JSON.stringify(v)); return true; }
  catch(e){
    // 容量あふれ等: 直近軌跡（再生成可能なデータ）を捨てて再試行する
    try{ localStorage.removeItem(LS_LAST_TRACK); localStorage.setItem(k, JSON.stringify(v)); return true; }
    catch(e2){ console.warn("save failed", k, e2); return false; }
  }
}
// 端末の現地時刻で YYYY-MM-DD を作る（toISOString は UTC なので朝の記録が前日になる）
function localDateStr(d=new Date()){
  const m=String(d.getMonth()+1).padStart(2,"0"), day=String(d.getDate()).padStart(2,"0");
  return `${d.getFullYear()}-${m}-${day}`;
}
function addDays(d, n){ const x=new Date(d.getFullYear(), d.getMonth(), d.getDate()+n); return x; }
function rgbToHsv(r,g,b){
  r/=255; g/=255; b/=255;
  const mx=Math.max(r,g,b), mn=Math.min(r,g,b), d=mx-mn;
  let h=0;
  if(d){ if(mx===r) h=((g-b)/d)%6; else if(mx===g) h=(b-r)/d+2; else h=(r-g)/d+4; h*=60; if(h<0)h+=360; }
  const s = mx? d/mx : 0;
  return [h, s, mx];
}
function hueDist(a,b){ const d=Math.abs(a-b)%360; return d>180?360-d:d; }
// object-fit:cover と同じ中央クロップで canvas(4:3) へ描く（16:9カメラでも座標を一致させる）
function drawCover(ctx, video, W, H){
  const vw=video.videoWidth||W, vh=video.videoHeight||H;
  const target=W/H, src=vw/vh;
  let sw=vw, sh=vh, sx=0, sy=0;
  if(src>target){ sw=vh*target; sx=(vw-sw)/2; } else if(src<target){ sh=vw/target; sy=(vh-sh)/2; }
  ctx.drawImage(video, sx, sy, sw, sh, 0, 0, W, H);
}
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
function ensureAudio(){
  try{
    const ctx = beep._ctx || (beep._ctx = new (window.AudioContext||window.webkitAudioContext)());
    if(ctx.state==="suspended") ctx.resume();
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

let calibSeq=0;
$("#btn-calibrate").addEventListener("click", async ()=>{
  const myCalib=++calibSeq;
  show("screen-calib"); updateFaceGuide();
  try{
    const stream = await startVideo($("#calib-video"));
    if(myCalib!==calibSeq){ stopStream(stream); return; } // 画面を離れた後に届いたストリームは即停止
    calibStream = stream;
  }
  catch(e){
    if(myCalib!==calibSeq) return; // 古い要求の失敗で現在の画面を変えない
    alert("カメラが使えませんでした。タイマーだけのモードを使ってください。"); show("screen-start");
  }
});
function updateFaceGuide(){ const v=parseInt($("#face-width-slider").value,10); $("#face-guide").style.width=(v/FRAME_W*100)+"%"; }
$("#face-width-slider").addEventListener("input", e=>{ $("#face-width-val").textContent=e.target.value; updateFaceGuide(); });
$("#btn-preset-pink").addEventListener("click", ()=>{
  sampledHSV=[330,0.65,0.9]; // 蛍光ピンク近似
  $("#sample-preview").style.background="rgb(255,80,180)";
});
$("#btn-sample").addEventListener("click", ()=>{
  const v=$("#calib-video"), c=$("#calib-canvas"), ctx=c.getContext("2d",{willReadFrequently:true});
  drawCover(ctx, v, FRAME_W, FRAME_H);
  // 中央付近をサンプル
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
  calibSeq++; stopStream(calibStream); calibStream=null;
  updateCalibStatus(); show("screen-start");
});
document.querySelectorAll(".nav-start").forEach(b=>b.addEventListener("click", ()=>{
  calibSeq++; stopStream(calibStream); calibStream=null; updateCalibStatus(); renderStartTotal(); show("screen-start");
}));

// ---------- tracking ----------
function defaultCalib(){ return {h:330,s:0.65,v:0.9,hTol:25,sMin:0.3,vMin:0.35,faceWidthPx:150}; }

function analyzeFrame(ctx, cal){
  const AW=160, AH=120, SCALE=FRAME_W/AW; // 解析は半分の解像度（軽量化＋塊の判定）
  drawCover(ctx, brushState.video, AW, AH);
  const img=ctx.getImageData(0,0,AW,AH).data;
  const mask=new Uint8Array(AW*AH);
  for(let i=0,px=0; px<AW*AH; px++, i+=4){
    // 配列を作らない HSV 変換（ホットループ）
    const r=img[i], g=img[i+1], b=img[i+2];
    const mx=Math.max(r,g,b), mn=Math.min(r,g,b), d=mx-mn;
    if(!d) continue;
    const sat=d/mx; if(sat<cal.sMin) continue;
    if(mx/255<cal.vMin) continue;
    let h; if(mx===r) h=((g-b)/d)%6; else if(mx===g) h=(b-r)/d+2; else h=(r-g)/d+4; h*=60; if(h<0)h+=360;
    if(hueDist(h,cal.h)<=cal.hTol) mask[px]=1;
  }
  // 連結成分ラベリング（最大の塊だけを使う。直前位置の近くにそこそこの塊があればそちらを優先）
  const label=new Int32Array(AW*AH).fill(-1);
  const comps=[]; const stack=[];
  for(let start=0; start<AW*AH; start++){
    if(!mask[start]||label[start]>=0) continue;
    const id=comps.length; let n=0, sx=0, sy=0, sxx=0, syy=0, sxy=0;
    stack.length=0; stack.push(start); label[start]=id;
    while(stack.length){
      const cur=stack.pop(); const x=cur%AW, y=(cur/AW)|0;
      n++; sx+=x; sy+=y; sxx+=x*x; syy+=y*y; sxy+=x*y;
      if(x>0 && mask[cur-1] && label[cur-1]<0){ label[cur-1]=id; stack.push(cur-1); }
      if(x<AW-1 && mask[cur+1] && label[cur+1]<0){ label[cur+1]=id; stack.push(cur+1); }
      if(y>0 && mask[cur-AW] && label[cur-AW]<0){ label[cur-AW]=id; stack.push(cur-AW); }
      if(y<AH-1 && mask[cur+AW] && label[cur+AW]<0){ label[cur+AW]=id; stack.push(cur+AW); }
    }
    comps.push({n, sx, sy, sxx, syy, sxy});
  }
  const minPx = MIN_BLOB_PX/(SCALE*SCALE);
  let best=null;
  for(const c of comps){ if(c.n>=minPx && (!best || c.n>best.n)) best=c; }
  if(!best) return null;
  if(brushState && brushState.lastPos){
    const px=brushState.lastPos.x*brushState.cal.faceWidthPx/SCALE, py=brushState.lastPos.y*brushState.cal.faceWidthPx/SCALE;
    let near=null, nearD=1e9;
    for(const c of comps){
      if(c.n<best.n*0.3) continue;
      const d=Math.hypot(c.sx/c.n-px, c.sy/c.n-py);
      if(d<nearD){ nearD=d; near=c; }
    }
    if(near && nearD<30) best=near; // 30px(解析解像度)=60px(320換算)以内
  }
  const n=best.n, cx=best.sx/n*SCALE, cy=best.sy/n*SCALE;
  const mx=best.sx/n, my=best.sy/n;
  const mu20=best.sxx/n-mx*mx, mu02=best.syy/n-my*my, mu11=best.sxy/n-mx*my;
  const angle = 0.5*Math.atan2(2*mu11, mu20-mu02)*180/Math.PI;
  const elong = Math.sqrt((mu20-mu02)*(mu20-mu02)+4*mu11*mu11)/((mu20+mu02)||1);
  return {x:cx, y:cy, angle, elong, pixels:n*SCALE*SCALE};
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
let sessionSeq=0;
function newZoneStats(){ return {effective:0, stopped:0, distance:0, effDistance:0, angleCos:0, angleSin:0, angleN:0, strokes:0, speeds:[], dir:{yoko:0,tate:0,naname:0,en:0}, track:[]}; }

async function startBrushing(timerOnly){
  ensureAudio();
  const mySession=++sessionSeq;
  const cal = calib() || defaultCalib();
  brushState = {
    sessionId: mySession, cancelled:false,
    timerOnly, cal,
    video: $("#brush-video"),
    zoneIdx:0, zoneStats: ZONES.map(newZoneStats),
    totalEffective:0, realStart: performance.now(), lastTs:null,
    positions: [], // {t, x(fw), y(fw)}
    lastPos:null, smoothPos:null, dirAnchor:null, lastDirAngle:null, turnSigned:0, lastTurnTs:performance.now(), lastVideoTime:-1, lastFrameChangeTs:performance.now(), lastSeenTs:0, stuckSince:null, wasAppropriate:false, status:"searching", wakeLock:null,
    strokeAxisSign:0, strokeExtreme:0,
    raf:null, finished:false, stream:null,
  };
  try{ if(navigator.wakeLock) navigator.wakeLock.request("screen").then(wl=>{
    if(!brushState || brushState.sessionId!==mySession || brushState.finished){ try{ wl.release(); }catch(e){} }
    else brushState.wakeLock=wl;
  }).catch(()=>{}); }catch(e){}
  buildMouthMap();
  const fg=$("#brush-face-guide"); if(fg) fg.style.width=(cal.faceWidthPx/FRAME_W*100)+"%";
  show("screen-brush");
  $("#paused-banner").hidden = timerOnly;
  if(!timerOnly){
    try{
      const stream = await startVideo(brushState.video);
      if(!brushState || brushState.sessionId!==mySession || brushState.cancelled){
        // 起動中に終了された: 掴んだストリームは即解放して何も始めない
        stopStream(stream); return;
      }
      brushState.stream = stream;
    }
    catch(e){
      if(!brushState || brushState.sessionId!==mySession || brushState.cancelled) return;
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

function currentMotion(now){
  // 直近 WINDOW_MS の経路長ベース速度と、窓内の移動範囲（大振り判定用）
  const pos=brushState.positions;
  const cutoff=now-WINDOW_MS;
  let i=pos.length-1; while(i>0 && pos[i-1].t>=cutoff) i--;
  if(pos.length-i<2) return {speed:0, rangeX:0, rangeY:0};
  let d=0, minX=1e9,maxX=-1e9,minY=1e9,maxY=-1e9;
  for(let k=i;k<pos.length;k++){ minX=Math.min(minX,pos[k].x); maxX=Math.max(maxX,pos[k].x); minY=Math.min(minY,pos[k].y); maxY=Math.max(maxY,pos[k].y); if(k>i){ const seg=Math.hypot(pos[k].x-pos[k-1].x, pos[k].y-pos[k-1].y); if(seg>=0.004 && seg<0.5) d+=seg; } } // 距離と同じデッドバンド（微小な揺れを速度に積算しない）
  const dt=(pos[pos.length-1].t-pos[i].t)/1000;
  return {speed: dt>0? d/dt:0, rangeX:maxX-minX, rangeY:maxY-minY};
}

function tick(now){
  if(!brushState || brushState.finished) return;
  const dtReal=Math.min(0.1,(now-brushState.lastTs)/1000); brushState.lastTs=now; // バックグラウンド復帰時の時間の飛びを防ぐ
  const zone=ZONES[brushState.zoneIdx];
  const zs=brushState.zoneStats[brushState.zoneIdx];
  let appropriate = brushState.timerOnly;
  let blob=null;

  if(!brushState.timerOnly){
    const vt=brushState.video.currentTime;
    if(vt!==brushState.lastVideoTime){ brushState.lastFrameChangeTs=now; }
    const frozen = (now-brushState.lastFrameChangeTs)>1000;
    if(frozen){
      // 映像が止まっている間は「適切」とみなさない（フリーズでタイマーが進むのを防ぐ）
      appropriate=false; blob=null; brushState.status="frozen"; brushState.lastAppropriate=false;
      $("#blob-dot").hidden=true;
    } else if(vt===brushState.lastVideoTime){
      // 同じ映像フレームの再解析はしない。前回の判定を引き継ぐ
      appropriate = brushState.lastAppropriate ?? false;
      blob = brushState.lastBlob;
    } else {
    brushState.lastVideoTime=vt;
    const ctx=$("#track-canvas").getContext("2d",{willReadFrequently:true});
    blob=analyzeFrame(ctx, brushState.cal);
    const dot=$("#blob-dot");
    if(blob){
      brushState.lastSeenTs=now;
      const fw=brushState.cal.faceWidthPx;
      const rx=blob.x/fw, ry=blob.y/fw;
      // 座標に EMA 平滑（重心ジッターの蓄積を抑える）
      if(!brushState.smoothPos) brushState.smoothPos={x:rx,y:ry};
      else { brushState.smoothPos.x+=0.45*(rx-brushState.smoothPos.x); brushState.smoothPos.y+=0.45*(ry-brushState.smoothPos.y); }
      const nx=brushState.smoothPos.x, ny=brushState.smoothPos.y;
      dot.hidden=false;
      // 鏡像表示に合わせる
      dot.style.left = `${(1-blob.x/FRAME_W)*100}%`;
      dot.style.top = `${blob.y/FRAME_H*100}%`;
      if(brushState.lastPos){
        const dx=nx-brushState.lastPos.x, dy=ny-brushState.lastPos.y;
        const seg=Math.hypot(dx,dy);
        if(seg>0.004 && seg<0.5){ // デッドバンド未満はノイズ、跳躍も除外
          zs.distance+=seg;
          const dirA=Math.atan2(dy,dx);
          // 円判定: 基準点から 0.025 顔幅以上動いたときだけ方向角を更新する（微小ブレの誤加算防止）
          if(!brushState.dirAnchor) brushState.dirAnchor={x:brushState.lastPos.x, y:brushState.lastPos.y};
          const adx=nx-brushState.dirAnchor.x, ady=ny-brushState.dirAnchor.y;
          if(Math.hypot(adx,ady)>=0.025){
            const anchorA=Math.atan2(ady,adx);
            if(brushState.lastDirAngle!==null){
              let da=anchorA-brushState.lastDirAngle;
              while(da>Math.PI)da-=2*Math.PI; while(da<-Math.PI)da+=2*Math.PI;
              const decay=Math.exp(-(now-brushState.lastTurnTs)/1000); // 実時間 dt で減衰
              brushState.turnSigned=brushState.turnSigned*decay+da;
            }
            brushState.lastTurnTs=now; brushState.lastDirAngle=anchorA;
            brushState.dirAnchor={x:nx, y:ny};
          }
          let kind=classifySegment(dx,dy);
          if(Math.abs(brushState.turnSigned)>Math.PI*1.5){ kind="en"; brushState.turnSigned=0; }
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
      // 柄の傾き: 細長い塊のフレームだけ、軸データ (cos2θ, sin2θ) で積む
      if(blob.elong>0.3){ const r2=blob.angle*2*Math.PI/180; zs.angleCos+=Math.cos(r2); zs.angleSin+=Math.sin(r2); zs.angleN++; }
      const mo=currentMotion(now);
      zs.speeds.push(mo.speed);
      // ヒステリシス: 入る側は厳しく、維持する側は緩く。小刻みで速い動きは移動範囲が小さければ許す
      const was=brushState.wasAppropriate;
      const spdMin=was?0.10:0.18, spdMax=was?3.6:3.0;
      const smallFast = mo.speed>spdMax && mo.speed<=5.0 && mo.rangeX<=0.35 && mo.rangeY<=0.35;
      const wild = mo.rangeX>0.7 || mo.rangeY>0.7;
      appropriate = mo.speed>=spdMin && (mo.speed<=spdMax || smallFast) && !wild;
      brushState.wasAppropriate=appropriate;
      brushState.status = appropriate? "good" : ((mo.speed<spdMin && !wild)? "still":"fast");
      // 静止が2秒続いたら直前位置バイアスをリセット（誤ロックオンからの復帰）
      if(mo.speed<SPEED_MIN){
        if(brushState.stuckSince===null) brushState.stuckSince=now;
        else if(now-brushState.stuckSince>2000){ brushState.lastPos=null; brushState.smoothPos=null; brushState.dirAnchor=null; brushState.positions.length=0; brushState.stuckSince=now; }
      } else brushState.stuckSince=null;
    } else {
      // 見失いホールド: 350ms 以内なら前回の判定を引き継ぐ（一瞬の手被りで途切れさせない）
      if(brushState.lastSeenTs && now-brushState.lastSeenTs<350){
        appropriate = brushState.lastAppropriate ?? false;
      } else {
        dot.hidden=true; appropriate=false; brushState.lastPos=null; brushState.smoothPos=null; brushState.dirAnchor=null; brushState.lastDirAngle=null;
        brushState.positions.length=0;
        if(brushState.status!=="frozen") brushState.status="lost";
      }
    }
    brushState.lastAppropriate=appropriate; brushState.lastBlob=blob;
    }
  }

  if(appropriate){
    zs.effective+=dtReal; brushState.totalEffective+=dtReal;
    zs.effDistance += (zs.distance - (zs._lastDist||0));
    $("#paused-banner").hidden=true;
  }
  zs._lastDist = zs.distance;
  if(!appropriate){
    zs.stopped+=dtReal;
    if(!brushState.timerOnly){
      const msgs={still:"🪥 うごかしてみよう", lost:"👀 はぶらしをみせてね", fast:"🐢 ゆっくりでいいよ", frozen:"📷 カメラをかくにんしているよ", searching:"👀 はぶらしをみせてね"};
      $("#paused-banner").textContent = msgs[brushState.status]||"🪥 うごかしてみよう";
      $("#paused-banner").hidden=false;
    }
  }

  // UI更新
  const remain=Math.max(0, TOTAL_SEC-brushState.totalEffective);
  const mm=Math.floor(remain/60), ss=Math.floor(remain%60);
  $("#time-left").textContent=`${mm}:${String(ss).padStart(2,"0")}`;
  const circ=326.7;
  $("#ring-fg").style.strokeDashoffset = circ*(1-brushState.totalEffective/TOTAL_SEC);
  $("#zone-label").textContent=zone.label;
  $("#live-stats").textContent=`うごいた距離: ${brushState.zoneStats.reduce((a,z)=>a+z.effDistance,0).toFixed(2)}`;
  updateMouthMap();

  // ゾーン進行: 境界で余った時間は次のゾーンへ繰り越す（残り時間・ゾーン・完走を一致させる）
  let guard=0;
  while(zs.effective>=ZONES[brushState.zoneIdx].dur && guard++<ZONES.length){
    const cur=ZONES[brushState.zoneIdx];
    const carry=zs.effective-cur.dur;
    zs.effective=cur.dur;
    if(brushState.zoneIdx>=ZONES.length-1){ brushState.completedAll=true; finishBrushing(); return; }
    brushState.zoneIdx++;
    const nzs=brushState.zoneStats[brushState.zoneIdx];
    nzs.effective+=carry;
    const nz=ZONES[brushState.zoneIdx];
    beep(880,0.1); setTimeout(()=>beep(1174,0.12),130);
    if(nz.firstOfSurface) speak(nz.speech);
    if(carry<=0) break;
    // 繰り越し先のゾーン変数は次フレームから切り替わる。今フレームの残処理はここまで
    break;
  }
  brushState.raf=requestAnimationFrame(tick);
}

function summarizeZone(zs, zone){
  const totalDir=zs.dir.yoko+zs.dir.tate+zs.dir.naname+zs.dir.en || 1;
  const pct=k=>Math.round(zs.dir[k]/totalDir*100);
  return {
    id:zone.id, label:zone.label, effective:+zs.effective.toFixed(1), stopped:+zs.stopped.toFixed(1),
    distance:+zs.distance.toFixed(3), effDistance:+zs.effDistance.toFixed(3),
    direction:{yoko:pct("yoko"), tate:pct("tate"), naname:pct("naname"), en:pct("en")},
    angleMedian: zs.angleN? +(0.5*Math.atan2(zs.angleSin, zs.angleCos)*180/Math.PI).toFixed(1): null,
    angleCos:+zs.angleCos.toFixed(2), angleSin:+zs.angleSin.toFixed(2), angleN:zs.angleN,
    strokes: zs.strokes,
    strokeHz: zs.effective>0? +(zs.strokes/zs.effective).toFixed(2):0,
    speedAvg: zs.speeds.length? +(zs.speeds.reduce((a,b)=>a+b,0)/zs.speeds.length).toFixed(2):0,
    speedMax: zs.speeds.length? +Math.max(...zs.speeds).toFixed(2):0,
  };
}

function finishBrushing(){
  if(!brushState || brushState.finished) return;
  brushState.finished=true; brushState.cancelled=true; sessionSeq++;
  // カメラ起動中など、まだ1フレームも進んでいない終了は記録しない
  if(brushState.totalEffective<=0 && !brushState.stream && !brushState.timerOnly){
    if(brushState.wakeLock){ try{ brushState.wakeLock.release(); }catch(e){} }
    stopStream(brushState.stream); brushState=null; show("screen-start"); renderStartTotal(); return;
  }
  if(brushState.wakeLock){ try{ brushState.wakeLock.release(); }catch(e){} }
  cancelAnimationFrame(brushState.raf);
  stopStream(brushState.stream);
  const realSec=(performance.now()-brushState.realStart)/1000;
  const zones=brushState.zoneStats.map((zs,i)=>summarizeZone(zs, ZONES[i]));
  const totalDistance=zones.reduce((a,z)=>a+z.distance,0);
  const effectiveDistance=zones.reduce((a,z)=>a+(z.effDistance??z.distance),0);
  const allCos=brushState.zoneStats.reduce((a,z)=>a+z.angleCos,0), allSin=brushState.zoneStats.reduce((a,z)=>a+z.angleSin,0), allAngleN=brushState.zoneStats.reduce((a,z)=>a+z.angleN,0);
  const allSpeeds=brushState.zoneStats.flatMap(z=>z.speeds);
  const totalStrokes=zones.reduce((a,z)=>a+z.strokes,0);
  const nowD=new Date();
  const session={
    id: nowD.toISOString(), date: localDateStr(nowD),
    slot: nowD.getHours()<15 ? "asa":"yoru",
    effectiveSec:+brushState.totalEffective.toFixed(1), realSec:+realSec.toFixed(1),
    totalDistance:+totalDistance.toFixed(3), effectiveDistance:+effectiveDistance.toFixed(3),
    completed: !!brushState.completedAll,
    angleMedian: allAngleN? +(0.5*Math.atan2(allSin, allCos)*180/Math.PI).toFixed(1):null,
    strokes: totalStrokes,
    speedAvg: allSpeeds.length? +(allSpeeds.reduce((a,b)=>a+b,0)/allSpeeds.length).toFixed(2):0,
    speedMax: allSpeeds.length? +Math.max(...allSpeeds).toFixed(2):0,
    timerOnly: brushState.timerOnly, zones,
  };
  const sessions=loadJSON(LS_SESSIONS, []); sessions.push(session);
  let savedOk=saveJSON(LS_SESSIONS, sessions);
  if(!savedOk){
    // 古い記録からゾーン詳細だけ落として（集計値は残す）再試行する
    const pruned=sessions.map((x,i)=> i<sessions.length-1 ? {...x, zones:undefined} : x);
    savedOk=saveJSON(LS_SESSIONS, pruned);
  }
  if(!savedOk) session._saveFailed=true;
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
  const allSessions=sanitizeSessions(loadJSON(LS_SESSIONS, []));
  const totalAfter=marathonTotal(allSessions);
  const totalBefore=totalAfter-(s.effectiveDistance??s.totalDistance);
  const crossed=MILESTONES.filter(m=>totalBefore<m.at && totalAfter>=m.at);
  $("#result-summary").innerHTML=(crossed.length?`<p style="font-size:1.2rem">🎉 ${crossed.map(m=>`${m.icon} ${m.name}`).join("、")} にとうちゃく！</p>`:"")+`
    <p>できた時間: <strong>${s.effectiveSec}秒</strong> / ${TOTAL_SEC}秒</p>
    <p>ほんとうにかかった時間: ${s.realSec}秒（とまっていた時間: ${(s.realSec-s.effectiveSec).toFixed(1)}秒）</p>
    <p>うごいた距離: <strong>${(s.effectiveDistance??s.totalDistance).toFixed(2)}</strong>（顔幅=1）${s.completed?"":"<br><span class='note'>今回は途中までの記録です</span>"}</p>
    <p>ストローク: ${s.strokes}回 / 柄の傾き中央値: ${s.angleMedian===null?"—":s.angleMedian+"°"} / 速度 平均${s.speedAvg}・最大${s.speedMax}</p>
    ${s._saveFailed?'<p style="color:#c62828;font-weight:700">⚠️ 記録を保存できませんでした（容量不足の可能性があります）。履歴画面の書き出しで古い記録を外に出してください。</p>':""}
    ${s.timerOnly?'<p class="note">タイマーだけのモードでした</p>':""}`;
  $("#result-zones").innerHTML = "<table><tr><th>ゾーン</th><th>できた</th><th>止まった</th><th>距離</th><th>方向 横/縦/斜/円</th><th>傾き</th><th>ストローク</th></tr>"+
    s.zones.map(z=>`<tr><td>${z.label}</td><td>${z.effective}秒</td><td>${z.stopped}秒</td><td>${z.distance}</td><td>${z.direction.yoko}/${z.direction.tate}/${z.direction.naname}/${z.direction.en}%</td><td>${z.angleMedian===null?"—":z.angleMedian+"°"}</td><td>${z.strokes}</td></tr>`).join("")+"</table>";
}
function marathonTotal(sessions){ return sessions.reduce((a,s)=>a+(Number(s.effectiveDistance??s.totalDistance)||0),0); }
// 復元データ・保存済みデータの検証。壊れた記録は落とし、正しいものだけ残す（旧形式 totalDistance のみも可）
function sanitizeSessions(arr){
  if(!Array.isArray(arr)) return [];
  const out=[];
  for(const x of arr){
    if(!x || typeof x!=="object") continue;
    if(typeof x.id!=="string" || !x.id) continue;
    if(typeof x.date!=="string" || !/^\d{4}-\d{2}-\d{2}$/.test(x.date)) continue;
    const num=(v)=> (typeof v==="number" && Number.isFinite(v) && v>=0) ? v : null;
    const eff=num(x.effectiveSec), real=num(x.realSec);
    const effD=num(x.effectiveDistance), totD=num(x.totalDistance);
    if(eff===null || (effD===null && totD===null)) continue;
    out.push({...x, effectiveSec:eff, realSec: real??eff, effectiveDistance: effD??totD, totalDistance: totD??effD,
      slot: x.slot==="yoru"?"yoru":"asa", completed: x.completed===false?false:true,
      zones: Array.isArray(x.zones)? x.zones.filter(z=>z && typeof z==="object" && typeof z.label==="string").map(z=>({...z, label:z.label.slice(0,40)})) : undefined});
  }
  return out;
}
// 旅程マイルストーン（表示だけの到達地点。集める・失う要素は持たせない）
const MILESTONES=[
  {at:100, icon:"🏠", name:"おうちを出発"},
  {at:500, icon:"🌳", name:"森に到着"},
  {at:1000, icon:"🏔️", name:"山の頂上"},
  {at:5000, icon:"🚀", name:"宇宙基地"},
  {at:10000, icon:"🌙", name:"月面"},
  {at:50000, icon:"🪐", name:"土星"},
  {at:100000, icon:"🌌", name:"太陽系の外"},
];
function milestoneReachedDates(sessions){
  // セッションを時系列に積み上げ、初めて到達した日を返す
  const sorted=[...sessions].sort((a,b)=>String(a.id).localeCompare(String(b.id)));
  const dates={}; let acc=0;
  for(const x of sorted){ acc+=(x.effectiveDistance??x.totalDistance); for(const m of MILESTONES){ if(acc>=m.at && !(m.at in dates)) dates[m.at]=x.date; } }
  return dates;
}
function renderJourney(sessions){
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
function renderStartTotal(){
  const sessions=sanitizeSessions(loadJSON(LS_SESSIONS, []));
  $("#start-total-distance").textContent=marathonTotal(sessions).toFixed(2);
}
function streakDays(sessions){
  const days=new Set(sessions.filter(s=>s.completed!==false).map(s=>s.date)); // 旧記録は完走扱い、途中記録だけの日は数えない
  let streak=0; let d=new Date();
  if(!days.has(localDateStr(d))) d=addDays(d,-1);
  while(days.has(localDateStr(d))){ streak++; d=addDays(d,-1); }
  return streak;
}
function renderHistory(){
  const sessions=sanitizeSessions(loadJSON(LS_SESSIONS, []));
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
  $("#hist-list").innerHTML = sessions.length? "<table><tr><th>日</th><th>朝/夜</th><th>できた</th><th>距離</th></tr>"+
    [...sessions].reverse().slice(0,30).map(s=>`<tr><td>${s.date}</td><td>${s.slot==="asa"?"朝":"夜"}</td><td>${s.effectiveSec}秒${s.completed===false?"（途中）":""}</td><td>${(s.effectiveDistance??s.totalDistance)}</td></tr>`).join("")+"</table>" : "<p>まだ記録がありません</p>";
}
$("#btn-history").addEventListener("click", ()=>{ renderHistory(); show("screen-history"); });
$("#btn-import").addEventListener("click", ()=>{ $("#import-file").click(); });
$("#import-file").addEventListener("change", e=>{
  const f=e.target.files[0]; if(!f) return;
  f.text().then(t=>{
    try{
      const arr=JSON.parse(t); if(!Array.isArray(arr)) throw new Error("not array");
      const valid=sanitizeSessions(arr);
      const skipped=arr.length-valid.length;
      const cur=sanitizeSessions(loadJSON(LS_SESSIONS, [])); const ids=new Set(cur.map(x=>x.id));
      let added=0; for(const x of valid){ if(!ids.has(x.id)){ ids.add(x.id); cur.push(x); added++; } } // ファイル内重複もここで落ちる
      cur.sort((a,b)=>String(a.id).localeCompare(String(b.id)));
      if(saveJSON(LS_SESSIONS, cur)){ alert(`${added}件の記録を取り込みました${skipped?`（形式が違う${skipped}件は除きました）`:""}`); } else { alert("保存できませんでした"); }
      renderHistory();
    }catch(err){ alert("読み込めませんでした（書き出したファイルを選んでください）"); }
    e.target.value="";
  });
});
$("#btn-export").addEventListener("click", ()=>{
  const data=JSON.stringify(loadJSON(LS_SESSIONS, []), null, 2);
  const a=document.createElement("a");
  a.href=URL.createObjectURL(new Blob([data],{type:"application/json"}));
  a.download="hamigaki-sessions.json"; a.click(); URL.revokeObjectURL(a.href);
});
$("#btn-result-history").addEventListener("click", ()=>{ renderHistory(); show("screen-history"); });

updateCalibStatus(); renderStartTotal();
