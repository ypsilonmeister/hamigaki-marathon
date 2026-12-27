// 星間航行は表示・遊び専用。ブラッシングの判定、時間、距離、保存には一切書き戻さない。
import { SPEED_MIN, TOTAL_SEC } from "./config.js";
import { sanitizeSessions } from "./records.js";
import {FOREST_DESTINATIONS,OCEAN_DESTINATIONS,FOREST_UPGRADES,OCEAN_UPGRADES} from "./exploration-data.js";

export const STELLAR_KEY="hamigaki-stellar-v1";
export const BASE_FLIGHT=30;
export const SESSION_POINTS=30;
export const STARTER_LIMIT=120;
const PER_POINT=SPEED_MIN*TOTAL_SEC/SESSION_POINTS;
// 光年は地球からの概数。航行距離は遊び用の独立した値（光年ではない）。
export const STARS=[
  {id:"proxima",name:"プロキシマ・ケンタウリ",ly:"約4.2光年",description:"太陽に いちばん近い恒星。小さな赤い星。",color:"#ee936c",distance:30,source:"https://science.nasa.gov/learn/basics-of-space-flight/chapter1-1/"},
  {id:"sirius",name:"シリウス",ly:"約8.6光年",description:"夜空で いちばん明るく見える恒星。小さな相棒の星がいる。",color:"#bce9ff",distance:60,source:"https://science.nasa.gov/asset/hubble/the-dog-star-sirius-and-its-tiny-companion/"},
  {id:"altair",name:"アルタイル",ly:"約17光年",description:"夏の大三角の星。速く自転するので 少しつぶれた形。",color:"#e6f3ff",distance:85,source:"https://science.nasa.gov/resource/whats-up-september-2021/"},
  {id:"vega",name:"ベガ",ly:"約25光年",description:"夏の大三角の 青白く明るい恒星。",color:"#9bcaff",distance:100,source:"https://science.nasa.gov/image-article/apod-1997-july-15-vega/"},
  {id:"arcturus",name:"アークトゥルス",ly:"約37光年",description:"うしかい座の オレンジ色の巨星。",color:"#ffc17e",distance:130,source:"https://science.nasa.gov/resource/whats-up-june-2023-skywatching-tips-from-nasa/"},
  {id:"aldebaran",name:"アルデバラン",ly:"約65光年",description:"おうし座の 赤い巨星。",color:"#f6a674",distance:160,source:"https://science.nasa.gov/universe/stories/quick-reads/when-dwarfs-meet-giants-and-other-true-cosmic-fairy-tales/"},
  {id:"polaris",name:"ポラリス（北極星）",ly:"約400光年",description:"北の方角を知る目印になる恒星。",color:"#fff4b7",distance:205,source:"https://science.nasa.gov/resource/whats-up-april-2019/"},
  {id:"betelgeuse",name:"ベテルギウス",ly:"数百光年（推定に幅）",description:"オリオン座の 大きな赤い超巨星。",color:"#fb967e",distance:250,source:"https://science.nasa.gov/missions/hubble/nasa-hubble-helps-detect-wake-of-betelgeuses-elusive-companion-star/"},
  {id:"rigel",name:"リゲル",ly:"約860光年",description:"オリオン座の 青白い超巨星。",color:"#a1d7ff",distance:300,source:"https://science.nasa.gov/universe/stories/quick-reads/discovering-the-universe-through-the-constellation-orion/"},
];
export const UPGRADES=[
  {id:"engine",name:"イオンエンジン",description:"小さな力で ロケットを 進める。",cost:25,boost:20},
  {id:"sail",name:"光の帆",description:"星の光を受ける 大きな帆。",cost:45,boost:40},
  {id:"warp",name:"ワープコア",description:"ゲームの世界の ふしぎな装置。",cost:65,boost:60},
];
export const getStar=id=>STARS.find(s=>s.id===id);
export const DESTINATIONS=Object.freeze({forest:FOREST_DESTINATIONS,ocean:OCEAN_DESTINATIONS,space:STARS});
export const EQUIPMENT=Object.freeze({forest:FOREST_UPGRADES,ocean:OCEAN_UPGRADES,space:UPGRADES});
export const journeyCourse=id=>Object.prototype.hasOwnProperty.call(DESTINATIONS,id)?id:null;
export const destinations=course=>DESTINATIONS[journeyCourse(course)||"space"];
export const equipment=course=>EQUIPMENT[journeyCourse(course)||"space"];
export const getDestination=id=>Object.values(DESTINATIONS).flat().find(s=>s.id===id);
export const getDestinationCourse=id=>Object.keys(DESTINATIONS).find(c=>DESTINATIONS[c].some(s=>s.id===id));
const getUpgrade=id=>Object.values(EQUIPMENT).flat().find(s=>s.id===id);
export const journeyTarget=(state,course="space")=>course==="space"?state.target:(state.targets?.[course]||destinations(course)[0].id);
const defaultTargets=()=>({forest:FOREST_DESTINATIONS[0].id,ocean:OCEAN_DESTINATIONS[0].id});
const finite=v=>typeof v==="number"&&Number.isFinite(v)&&v>=0;
const integer=v=>Number.isSafeInteger(v)&&v>=0;
const plain=v=>v&&typeof v==="object"&&!Array.isArray(v);
const validKey=k=>/^\d{4}-(0[1-9]|1[0-2])-(0[1-9]|[12]\d|3[01])\/(asa|yoru)$/.test(k);
const keyFor=r=>r&&typeof r.date==="string"&&["asa","yoru"].includes(r.slot)&&validKey(r.date+"/"+r.slot)?r.date+"/"+r.slot:null;
const validId=id=>typeof id==="string"&&id.length>0&&id.length<=120;
const normalTime=s=>finite(s)?Math.min(s,TOTAL_SEC):0;
const creditToPoints=d=>Math.min(SESSION_POINTS,Math.floor(Math.max(0,d)/PER_POINT+1e-8));

export function emptyStellar(){
  return {version:3,points:0,earned:0,starterPoints:0,upgrades:[],target:STARS[0].id,targets:defaultTargets(),routes:{},claims:{},migrated:false};
}
export const upgradeLevel=(state,id)=>state.upgrades.filter(entry=>entry===id).length;
export function flightMultiplier(state,course="space"){ const items=equipment(course);return (100+state.upgrades.reduce((sum,id)=>sum+(items.find(item=>item.id===id)?.boost||0),0))/100; }
export const fullFlight=(state,course="space")=>Math.floor(BASE_FLIGHT*flightMultiplier(state,course)+1e-8);
export const remaining=(state,id=state.target)=>Math.max(0,(getDestination(id)?.distance||0)-(state.routes[id]||0));
export const visitedCount=(state,course="space")=>destinations(course).filter(s=>remaining(state,s.id)===0).length;
export const pristine=state=>!state.points&&!state.starterPoints&&!state.earned&&!state.upgrades.length&&!Object.values(state.routes).some(Boolean)&&!Object.keys(state.claims).length;

// 破損や未知形式は勝手に初期化しない。既知の数値・残高と購入履歴の整合まで検証する。
export function validateStellar(v){
  if(!plain(v)||![1,2,3].includes(v.version)||!integer(v.points)||!integer(v.earned)||!integer(v.starterPoints)||v.starterPoints>STARTER_LIMIT||
    typeof v.migrated!=="boolean"||!getStar(v.target)||!Array.isArray(v.upgrades)||!plain(v.routes)||!plain(v.claims))return null;
  const legacy=v.version<3;
  if(v.upgrades.some(id=>!(legacy?UPGRADES.find(u=>u.id===id):getUpgrade(id)))||(v.version===1&&new Set(v.upgrades).size!==v.upgrades.length))return null;
  const lookup=legacy?getStar:getDestination;
  if(Object.entries(v.routes).some(([id,n])=>!lookup(id)||!integer(n)||n>lookup(id).distance))return null;
  const targets=legacy?defaultTargets():v.targets;
  if(!plain(targets)||Object.keys(targets).length!==2||getDestinationCourse(targets.forest)!=="forest"||getDestinationCourse(targets.ocean)!=="ocean")return null;
  const claims=Object.entries(v.claims);
  if(claims.some(([k,id])=>!validKey(k)||!validId(id))||new Set(claims.map(([,id])=>id)).size!==claims.length)return null;
  const spent=v.upgrades.reduce((n,id)=>n+getUpgrade(id).cost,0);
  // v1 は旧来の検証条件のまま読み込み、取得済み装備を Lv.1 として v2 に移行。
  // v2 では購入のたびに ID を追加。旧版で合法だった航路も失わないよう下限は旧最大倍率。
  const routeLimit=v.version===1?2.2:Math.max(2.2,flightMultiplier(v,"space"));
  // 旧版の正当な到達記録を保持。新コースはそのコースの現在倍率以下でのみ距離を換算。
  const routeCredits=["space","forest","ocean"].reduce((sum,c)=>{
    const distance=destinations(c).reduce((n,d)=>n+(v.routes[d.id]||0),0);
    return sum+distance/(c==="space"?routeLimit:flightMultiplier(v,c));
  },0);
  if(!integer(spent)||!integer(v.points+spent)||!integer(v.earned+v.starterPoints)||v.points+spent!==v.earned+v.starterPoints||v.earned>claims.length*SESSION_POINTS||v.starterPoints>claims.length*SESSION_POINTS||
    routeCredits>v.earned+1e-8||
    (!v.migrated&&!pristine(v)))return null;
  return {version:3,points:v.points,earned:v.earned,starterPoints:v.starterPoints,target:v.target,targets:{forest:targets.forest,ocean:targets.ocean},
    upgrades:[...v.upgrades],routes:{...v.routes},claims:{...v.claims},migrated:v.migrated};
}

// 新規の換算距離は通常の3分を上限とする「顔幅相当」。実測速度や
// カメラの見失い・計測時間の延長では増えない。3分=0.15*180=27相当=30P。
// 過去の実測値だけ初回の交換に利用し、各朝夜につき同じ上限を適用。
export function livePoints(record){return creditToPoints(SPEED_MIN*normalTime(record?.realSec));}
export function historyPoints(record){
  const cap=SPEED_MIN*normalTime(record.effectiveSec);
  if(record.timerOnly===true)return creditToPoints(cap);
  const d=record.effectiveDistance??record.totalDistance;
  return creditToPoints(Math.min(finite(d)?d:0,cap));
}
export function migrateHistory(state,history){
  if(state.migrated||!pristine(state))return state;
  const candidates=new Map(), ids=new Set();
  for(const r of sanitizeSessions(history).sort((a,b)=>a.id.localeCompare(b.id))){
    const key=keyFor(r);
    if(!key||!validId(r.id)||ids.has(r.id))continue;
    ids.add(r.id);
    const p=historyPoints(r), old=candidates.get(key);
    if(!old||p>old.points)candidates.set(key,{id:r.id,points:p});
  }
  if(!candidates.size)return state;
  let total=0; const claims={};
  for(const [key,entry] of candidates){claims[key]=entry.id;total+=entry.points;}
  const starterPoints=Math.min(STARTER_LIMIT,total);
  return {...state,migrated:true,starterPoints,points:starterPoints,claims};
}
export function chooseStar(state,id){
  const course=getDestinationCourse(id), destination=getDestination(id);
  if(!course)return {state,message:"その行き先は えらべないよ"};
  const next=journeyTarget(state,course)===id?state:course==="space"?{...state,target:id}:{...state,targets:{...state.targets,[course]:id}};
  return {state:next,message:destination.name+"へ むかおう"};
}
export function buyUpgrade(state,id,expectedLevel=upgradeLevel(state,id)){
  const item=getUpgrade(id);
  if(!item)return {state,message:"その装備は 見つからないよ"};
  const level=upgradeLevel(state,id);
  // 同じ Lv のボタンを別タブで同時に押しても、一度だけ強化する。
  if(!integer(expectedLevel)||expectedLevel!==level)return {state,message:"装備のレベルが変わったよ。もう一度確認してね。"};
  if(state.points<item.cost)return {state,message:"いまは "+state.points+"P。ポイントは そのままだよ"};
  return {state:{...state,points:state.points-item.cost,upgrades:[...state.upgrades,id]},message:item.name+"が Lv."+String(level+1)+" に なったよ！"};
}
export function flightPlan(state,course){
  const valid=journeyCourse(course);
  return {course:valid,target:valid?journeyTarget(state,valid):null,multiplier:valid?flightMultiplier(state,valid):1};
}
export function creditSession(state,record,plan){
  const course=journeyCourse(plan?.course);
  const target=course?(getDestinationCourse(plan?.target)===course?plan.target:journeyTarget(state,course)):null;
  const outcome={points:0,flight:0,applied:0,arrived:false,course,target,duplicate:false,blocked:false};
  const key=keyFor(record);
  if(!key||!validId(record?.id))return {state,outcome};
  if(Object.prototype.hasOwnProperty.call(state.claims,key)||Object.values(state.claims).includes(record.id))
    return {state,outcome:{...outcome,duplicate:true}};
  const points=livePoints(record);
  if(!points)return {state,outcome};
  const next={...state,migrated:true,points:state.points+points,earned:state.earned+points,claims:{...state.claims,[key]:record.id}};
  outcome.points=points;
  if(outcome.target){
    // 発射時点の装備（合法な倍率で、現在の恒久装備以下）だけを適用。
    const boost=plan?.multiplier;
    const current=flightMultiplier(state,course);
    const units=typeof boost==="number"?Math.round((boost-1)*5):NaN;
    const legal=Number.isFinite(boost)&&integer(units)&&Math.abs(boost-(1+units/5))<1e-8&&boost<=current+1e-8;
    const mult=legal?boost:current;
    const left=remaining(state,outcome.target);
    outcome.flight=Math.floor(points*mult+1e-8);
    outcome.applied=Math.min(left,outcome.flight);
    outcome.arrived=left>0&&outcome.applied===left;
    if(outcome.applied)next.routes={...state.routes,[outcome.target]:(state.routes[outcome.target]||0)+outcome.applied};
  }
  return {state:next,outcome};
}
