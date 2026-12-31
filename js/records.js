// 保存済み記録の検証と集計・旅程（純粋）
import { MILESTONES } from "./config.js";
import { localDateStr, addDays } from "./util.js";

export function marathonTotal(sessions){ return sessions.reduce((a,s)=>a+(Number(s.effectiveDistance??s.totalDistance)||0),0); }
// 復元データ・保存済みデータの検証。壊れた記録は落とし、正しいものだけ残す（旧形式 totalDistance のみも可）
export function sanitizeSessions(arr){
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
      slot: x.slot==="hiru"?"hiru":x.slot==="yoru"?"yoru":"asa", completed: x.completed===false?false:true,
      zones: Array.isArray(x.zones)? x.zones.filter(z=>z && typeof z==="object" && typeof z.label==="string").map(z=>({...z, label:z.label.slice(0,40)})) : undefined});
  }
  return out;
}
export function milestoneReachedDates(sessions){
  // セッションを時系列に積み上げ、初めて到達した日を返す
  const sorted=[...sessions].sort((a,b)=>String(a.id).localeCompare(String(b.id)));
  const dates={}; let acc=0;
  for(const x of sorted){ acc+=(x.effectiveDistance??x.totalDistance); for(const m of MILESTONES){ if(acc>=m.at && !(m.at in dates)) dates[m.at]=x.date; } }
  return dates;
}
export function streakDays(sessions, today=new Date()){
  const days=new Set(sessions.filter(s=>s.completed!==false).map(s=>s.date)); // 旧記録は完走扱い、途中記録だけの日は数えない
  let streak=0; let d=today;
  if(!days.has(localDateStr(d))) d=addDays(d,-1);
  while(days.has(localDateStr(d))){ streak++; d=addDays(d,-1); }
  return streak;
}
// 書き出したファイルの取り込み。cur は保存済みの記録、arr はファイルの中身（配列）
export function mergeImported(cur, arr){
  const valid=sanitizeSessions(arr);
  const skipped=arr.length-valid.length;
  const merged=sanitizeSessions(cur); const ids=new Set(merged.map(x=>x.id));
  let added=0; for(const x of valid){ if(!ids.has(x.id)){ ids.add(x.id); merged.push(x); added++; } } // ファイル内重複もここで落ちる
  merged.sort((a,b)=>String(a.id).localeCompare(String(b.id)));
  return {merged, added, skipped};
}
export function crossedMilestones(before, after){ return MILESTONES.filter(m=>before<m.at && after>=m.at); }
// バックアップ（記録＋色登録などの設定を1ファイルにまとめる）。復元は旧形式（記録だけの配列）も受け付ける
export function buildBackup({sessions, calibration, stellar}, exportedAt){
  return {app:"hamigaki-marathon", kind:"backup", version:stellar?2:1, exportedAt, sessions:sanitizeSessions(sessions||[]), calibration: validCalibration(calibration), ...(stellar?{stellar}:{})};
}
export function validCalibration(c){
  if(!c || typeof c!=="object") return null;
  const n=(v)=> typeof v==="number" && Number.isFinite(v);
  if(![c.h,c.s,c.v,c.faceWidthPx].every(n)) return null;
  return {h:c.h, s:c.s, v:c.v, hTol:n(c.hTol)?c.hTol:25, sMin:n(c.sMin)?c.sMin:0.25, vMin:n(c.vMin)?c.vMin:0.2, faceWidthPx:c.faceWidthPx, updatedAt: typeof c.updatedAt==="string"?c.updatedAt:null};
}
export function parseBackup(json){
  if(Array.isArray(json)) return {sessions:json, calibration:null, legacy:true};
  if(json && typeof json==="object" && Array.isArray(json.sessions)) return {sessions:json.sessions, calibration:validCalibration(json.calibration), stellar:json.stellar, legacy:false};
  return null;
}
