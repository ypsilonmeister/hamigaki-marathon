// 動作判定（純粋）。EMA・デッドバンド・方向・円・ストローク・柄の傾き・速度窓・ヒステリシス・見失いホールド・誤ロック復帰・フリーズ
import { FRAME_W, FRAME_H, SPEED_MIN, WINDOW_MS } from "./config.js";
import { createTrackerState, trackFrame, classifySegment } from "./tracking.js";

const AW=160, AH=120; // 解析解像度

function resetTracker(ms){
  ms.tracker.prevRgb=null;
  ms.tracker.prevW=0;
  ms.tracker.prevH=0;
  ms.tracker.lastBlob=null;
  ms.tracker.holdStartedTs=null;
}

export function createMotionState(now){
  return {
    positions: [], // {t, x(fw), y(fw)}
    lastPos:null, smoothPos:null, dirAnchor:null, lastDirAngle:null, turnSigned:0, lastTurnTs:now, lastVideoTime:-1, lastFrameChangeTs:now, lastSeenTs:0, stuckSince:null, wasAppropriate:false, status:"searching",
    strokeAxisSign:0, strokeExtreme:0,
    lastAppropriate:undefined, lastBlob:undefined,
    tracker: createTrackerState(),
  };
}

export function currentMotion(positions, now){
  // 直近 WINDOW_MS の経路長ベース速度と、窓内の移動範囲（大振り判定用）
  const pos=positions;
  const cutoff=now-WINDOW_MS;
  let i=pos.length-1; while(i>0 && pos[i-1].t>=cutoff) i--;
  if(pos.length-i<2) return {speed:0, rangeX:0, rangeY:0};
  let d=0, minX=1e9,maxX=-1e9,minY=1e9,maxY=-1e9;
  for(let k=i;k<pos.length;k++){ minX=Math.min(minX,pos[k].x); maxX=Math.max(maxX,pos[k].x); minY=Math.min(minY,pos[k].y); maxY=Math.max(maxY,pos[k].y); if(k>i){ const seg=Math.hypot(pos[k].x-pos[k-1].x, pos[k].y-pos[k-1].y); if(seg>=0.004 && seg<0.5) d+=seg; } } // 距離と同じデッドバンド（微小な揺れを速度に積算しない）
  const dt=(pos[pos.length-1].t-pos[i].t)/1000;
  return {speed: dt>0? d/dt:0, rangeX:maxX-minX, rangeY:maxY-minY};
}

// 1フレーム分の判定。ms=動作状態, zs=現在ゾーンの統計（更新される）
// input: {now, videoTime, frame: ()=>RGBA(160x120), cal}
// 戻り値の dot は青点への命令: {op:"keep"} | {op:"hide"} | {op:"show", leftPct, topPct}
export function stepMotion(ms, zs, input){
  const {now, videoTime:vt, frame, cal}=input;
  let appropriate=false;
  let blob=null;
  let dot={op:"keep"};

  if(vt!==ms.lastVideoTime){ ms.lastFrameChangeTs=now; }
  const frozen = (now-ms.lastFrameChangeTs)>1000;
  if(frozen){
    // 映像が止まっている間は「適切」とみなさない（フリーズでタイマーが進むのを防ぐ）
    // フリーズ前との偽差分・古い保持が復帰後に残留しないよう追跡状態をリセットする
    resetTracker(ms);
    appropriate=false; blob=null; ms.status="frozen"; ms.lastAppropriate=false;
    dot={op:"hide"};
  } else if(vt===ms.lastVideoTime){
    // 同じ映像フレームの再解析はしない。前回の判定を引き継ぐ
    appropriate = ms.lastAppropriate ?? false;
    blob = ms.lastBlob;
  } else {
  if(ms.status==="frozen") resetTracker(ms);
  ms.lastVideoTime=vt;
  blob=trackFrame(frame(), AW, AH, cal, ms.lastPos, ms.tracker, {now});
  if(blob){
    ms.lastSeenTs=now;
    const fw=cal.faceWidthPx;
    const rx=blob.x/fw, ry=blob.y/fw;
    // 座標に EMA 平滑（重心ジッターの蓄積を抑える）
    if(!ms.smoothPos) ms.smoothPos={x:rx,y:ry};
    else { ms.smoothPos.x+=0.45*(rx-ms.smoothPos.x); ms.smoothPos.y+=0.45*(ry-ms.smoothPos.y); }
    const nx=ms.smoothPos.x, ny=ms.smoothPos.y;
    // 鏡像表示に合わせる
    dot={op:"show", leftPct:(1-blob.x/FRAME_W)*100, topPct:blob.y/FRAME_H*100};
    if(ms.lastPos){
      const dx=nx-ms.lastPos.x, dy=ny-ms.lastPos.y;
      const seg=Math.hypot(dx,dy);
      if(seg>0.004 && seg<0.5){ // デッドバンド未満はノイズ、跳躍も除外
        zs.distance+=seg;
        const dirA=Math.atan2(dy,dx);
        // 円判定: 基準点から 0.025 顔幅以上動いたときだけ方向角を更新する（微小ブレの誤加算防止）
        if(!ms.dirAnchor) ms.dirAnchor={x:ms.lastPos.x, y:ms.lastPos.y};
        const adx=nx-ms.dirAnchor.x, ady=ny-ms.dirAnchor.y;
        if(Math.hypot(adx,ady)>=0.025){
          const anchorA=Math.atan2(ady,adx);
          if(ms.lastDirAngle!==null){
            let da=anchorA-ms.lastDirAngle;
            while(da>Math.PI)da-=2*Math.PI; while(da<-Math.PI)da+=2*Math.PI;
            const decay=Math.exp(-(now-ms.lastTurnTs)/1000); // 実時間 dt で減衰
            ms.turnSigned=ms.turnSigned*decay+da;
          }
          ms.lastTurnTs=now; ms.lastDirAngle=anchorA;
          ms.dirAnchor={x:nx, y:ny};
        }
        let kind=classifySegment(dx,dy);
        if(Math.abs(ms.turnSigned)>Math.PI*1.5){ kind="en"; ms.turnSigned=0; }
        if(kind) zs.dir[kind]+=seg;
        // ストローク: 主に横方向の反転を数える（極値からの反転＋ヒステリシス）
        const axisVal = Math.abs(dx)>=Math.abs(dy)? nx : ny;
        const sign = Math.abs(dx)>=Math.abs(dy)? Math.sign(dx):Math.sign(dy);
        if(ms.strokeAxisSign!==0 && sign!==0 && sign!==ms.strokeAxisSign){
          if(Math.abs(axisVal-ms.strokeExtreme)>0.02){ zs.strokes++; ms.strokeExtreme=axisVal; }
        }
        if(sign!==0) ms.strokeAxisSign=sign;
        if(!ms.strokeExtreme) ms.strokeExtreme=axisVal;
      }
    }
    ms.lastPos={x:nx,y:ny};
    ms.positions.push({t:now,x:nx,y:ny});
    if(ms.positions.length>600) ms.positions.splice(0, ms.positions.length-600);
    // 柄の傾き: 細長い塊のフレームだけ、軸データ (cos2θ, sin2θ) で積む
    if(blob.elong>0.3){ const r2=blob.angle*2*Math.PI/180; zs.angleCos+=Math.cos(r2); zs.angleSin+=Math.sin(r2); zs.angleN++; }
    const mo=currentMotion(ms.positions, now);
    zs.speeds.push(mo.speed);
    // ヒステリシス: 入る側は厳しく、維持する側は緩く。小刻みで速い動きは移動範囲が小さければ許す
    const was=ms.wasAppropriate;
    const spdMin=was?0.10:0.18, spdMax=was?3.6:3.0;
    const smallFast = mo.speed>spdMax && mo.speed<=5.0 && mo.rangeX<=0.35 && mo.rangeY<=0.35;
    const wild = mo.rangeX>0.7 || mo.rangeY>0.7;
    appropriate = mo.speed>=spdMin && (mo.speed<=spdMax || smallFast) && !wild;
    ms.wasAppropriate=appropriate;
    ms.status = appropriate? "good" : ((mo.speed<spdMin && !wild)? "still":"fast");
    // 静止が2秒続いたら直前位置バイアスをリセット（誤ロックオンからの復帰）
    if(mo.speed<SPEED_MIN){
      if(ms.stuckSince===null) ms.stuckSince=now;
      else if(now-ms.stuckSince>2000){ ms.lastPos=null; ms.smoothPos=null; ms.dirAnchor=null; ms.positions.length=0; ms.stuckSince=now; }
    } else ms.stuckSince=null;
  } else {
    // 見失いホールド: 350ms 以内なら前回の判定を引き継ぐ（一瞬の手被りで途切れさせない）
    if(ms.lastSeenTs && now-ms.lastSeenTs<350){
      appropriate = ms.lastAppropriate ?? false;
    } else {
      dot={op:"hide"}; appropriate=false; ms.lastPos=null; ms.smoothPos=null; ms.dirAnchor=null; ms.lastDirAngle=null;
      ms.positions.length=0;
      if(ms.status!=="frozen") ms.status="lost";
    }
  }
  ms.lastAppropriate=appropriate; ms.lastBlob=blob;
  }
  return {appropriate, status:ms.status, blob, dot, smoothPos:ms.smoothPos};
}
