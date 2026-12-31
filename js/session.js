// セッション（ゾーン進行・有効時間・繰り越し・完走）と統計の集約、保存用レコードの生成（純粋）
import { ZONES, TOTAL_SEC } from "./config.js";
import { localDateStr, brushingSlot } from "./util.js";

export function newZoneStats(){ return {effective:0, stopped:0, distance:0, effDistance:0, angleCos:0, angleSin:0, angleN:0, strokes:0, speeds:[], dir:{yoko:0,tate:0,naname:0,en:0}, track:[]}; }

export function createSession({timerOnly, cal, now, startDate}){
  return {timerOnly, cal, startDate, zoneIdx:0, zoneStats: ZONES.map(newZoneStats), totalEffective:0, realStart:now, completedAll:false};
}

// 有効時間・止まった時間・有効距離の加算（ゾーン繰り越しの前）
export function accrue(s, dtReal, appropriate){
  const zs=s.zoneStats[s.zoneIdx];
  if(appropriate){
    zs.effective+=dtReal; s.totalEffective+=dtReal;
    zs.effDistance += (zs.distance - (zs._lastDist||0));
  }
  zs._lastDist = zs.distance;
  if(!appropriate){
    zs.stopped+=dtReal;
  }
}

// ゾーン進行: 境界で余った時間は次のゾーンへ繰り越す（残り時間・ゾーン・完走を一致させる）
export function rollZones(s){
  const zs=s.zoneStats[s.zoneIdx];
  let guard=0;
  while(zs.effective>=ZONES[s.zoneIdx].dur && guard++<ZONES.length){
    const cur=ZONES[s.zoneIdx];
    const carry=zs.effective-cur.dur;
    zs.effective=cur.dur;
    if(s.zoneIdx>=ZONES.length-1){ s.completedAll=true; return {zoneChanged:false, nextZone:null, completed:true}; }
    s.zoneIdx++;
    const nzs=s.zoneStats[s.zoneIdx];
    nzs.effective+=carry;
    const nz=ZONES[s.zoneIdx];
    return {zoneChanged:true, nextZone:nz, completed:false};
  }
  return {zoneChanged:false, nextZone:null, completed:false};
}

export function advanceSession(s, dtReal, appropriate){
  accrue(s, dtReal, appropriate);
  return rollZones(s);
}

const BANNER_MSGS={still:"🪥 うごかしてみよう", lost:"👀 はぶらしをみせてね", fast:"🐢 ゆっくりでいいよ", frozen:"📷 カメラをかくにんしているよ", searching:"👀 はぶらしをみせてね"};
// 計測画面の描画用データ。dot/banner は「状態」ではなく命令（keep/hide/show）で渡す
export function brushViewModel(s, {appropriate, status, dot}){
  let banner={op:"keep"};
  if(appropriate) banner={op:"hide"};
  else if(!s.timerOnly) banner={op:"show", text:BANNER_MSGS[status]||"🪥 うごかしてみよう"};
  return {
    remainSec: Math.max(0, TOTAL_SEC-s.totalEffective),
    progress: s.totalEffective/TOTAL_SEC,
    zoneLabel: ZONES[s.zoneIdx].label,
    liveDistance: s.zoneStats.reduce((a,z)=>a+z.effDistance,0),
    status, timerOnly:s.timerOnly, appropriate, dot, banner,
    zones: ZONES.map((z,i)=>({fill:Math.min(1, s.zoneStats[i].effective/z.dur), active:i===s.zoneIdx, done:s.zoneStats[i].effective>=z.dur})),
  };
}

export function summarizeZone(zs, zone){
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

export function buildSessionRecord(s, {realSec, nowDate}){
  const zones=s.zoneStats.map((zs,i)=>summarizeZone(zs, ZONES[i]));
  const totalDistance=zones.reduce((a,z)=>a+z.distance,0);
  const effectiveDistance=zones.reduce((a,z)=>a+(z.effDistance??z.distance),0);
  const allCos=s.zoneStats.reduce((a,z)=>a+z.angleCos,0), allSin=s.zoneStats.reduce((a,z)=>a+z.angleSin,0), allAngleN=s.zoneStats.reduce((a,z)=>a+z.angleN,0);
  const allSpeeds=s.zoneStats.flatMap(z=>z.speeds);
  const totalStrokes=zones.reduce((a,z)=>a+z.strokes,0);
  const nowD=nowDate, startD=s.startDate??nowD;
  return {
    id: nowD.toISOString(), date: localDateStr(startD),
    slot: brushingSlot(startD),
    effectiveSec:+s.totalEffective.toFixed(1), realSec:+realSec.toFixed(1),
    totalDistance:+totalDistance.toFixed(3), effectiveDistance:+effectiveDistance.toFixed(3),
    completed: !!s.completedAll,
    angleMedian: allAngleN? +(0.5*Math.atan2(allSin, allCos)*180/Math.PI).toFixed(1):null,
    strokes: totalStrokes,
    speedAvg: allSpeeds.length? +(allSpeeds.reduce((a,b)=>a+b,0)/allSpeeds.length).toFixed(2):0,
    speedMax: allSpeeds.length? +Math.max(...allSpeeds).toFixed(2):0,
    timerOnly: s.timerOnly, zones,
  };
}
