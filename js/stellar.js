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
export const DIFFICULTY=Object.freeze({
  forest:{label:"かんたん",stars:1,curve:"道具を育てると まっすぐ のびる",scale:1,blend:0},
  ocean:{label:"ふつう",stars:2,curve:"道具が組み合わさって 少しずつ加速",scale:1.5,blend:.5},
  space:{label:"むずかしい",stars:3,curve:"レベルアップで スピードがかけ算！",scale:2.5,blend:1},
});
export const difficulty=course=>DIFFICULTY[journeyCourse(course)||"space"];
// 近い2か所は全コースすぐ成功できる。3か所目から、難しいコースほど遠くへ。
export function newGoal(id){
  const place=getDestination(id), course=getDestinationCourse(id);
  if(!place)return 0;
  const index=destinations(course).findIndex(p=>p.id===id);
  return index<2?place.distance:Math.ceil(place.distance*difficulty(course).scale);
}
export const targetDistance=(state,id)=>state.legacyGoals?.[id]??newGoal(id);
const getUpgrade=id=>Object.values(EQUIPMENT).flat().find(s=>s.id===id);
export const journeyTarget=(state,course="space")=>course==="space"?state.target:(state.targets?.[course]||destinations(course)[0].id);
const defaultTargets=()=>({forest:FOREST_DESTINATIONS[0].id,ocean:OCEAN_DESTINATIONS[0].id});
const finite=v=>typeof v==="number"&&Number.isFinite(v)&&v>=0;
const integer=v=>Number.isSafeInteger(v)&&v>=0;
const plain=v=>v&&typeof v==="object"&&!Array.isArray(v);
const validKey=k=>/^\d{4}-(0[1-9]|1[0-2])-(0[1-9]|[12]\d|3[01])\/(asa|hiru|yoru)$/.test(k);
const keyFor=r=>r&&typeof r.date==="string"&&["asa","hiru","yoru"].includes(r.slot)&&validKey(r.date+"/"+r.slot)?r.date+"/"+r.slot:null;
const validId=id=>typeof id==="string"&&id.length>0&&id.length<=120;
const normalTime=s=>finite(s)?Math.min(s,TOTAL_SEC):0;
const creditToPoints=d=>Math.min(SESSION_POINTS,Math.floor(Math.max(0,d)/PER_POINT+1e-8));

export function emptyStellar(){
  return {version:5,legacyGoals:{},claimCredits:{},points:0,earned:0,starterPoints:0,upgrades:[],target:STARS[0].id,targets:defaultTargets(),routes:{},claims:{},migrated:false};
}
export const upgradeLevel=(state,id)=>state.upgrades.filter(entry=>entry===id).length;
// 森は加算、海は加算と複利の中間、宇宙は複利。どの旧装備も弱体化しない。
const MAX_MULTIPLIER=1e9;
function multiplierForLevels(course,levels){
  const items=equipment(course), blend=difficulty(course).blend;
  const additive=1+items.reduce((sum,item,i)=>sum+item.boost/100*levels[i],0);
  if(!blend)return additive;
  let compound=1;
  for(const [i,item] of items.entries())compound=Math.min(MAX_MULTIPLIER,compound*Math.pow(1+item.boost/100,levels[i]));
  return Math.max(additive,additive+(compound-additive)*blend);
}
const levelsFor=(state,course)=>equipment(course).map(item=>upgradeLevel(state,item.id));
export function flightMultiplier(state,course="space"){return multiplierForLevels(course,levelsFor(state,course));}
export const fullFlight=(state,course="space")=>Math.floor(BASE_FLIGHT*flightMultiplier(state,course)+1e-8);
export const nextFlight=(state,id)=>{const course=Object.keys(EQUIPMENT).find(c=>equipment(c).some(item=>item.id===id));return course?fullFlight({...state,upgrades:[...state.upgrades,id]},course):0;};
export const remaining=(state,id=state.target)=>Math.max(0,targetDistance(state,id)-(state.routes[id]||0));
export const visitedCount=(state,course="space")=>destinations(course).filter(s=>remaining(state,s.id)===0).length;
export const pristine=state=>!state.points&&!state.starterPoints&&!state.earned&&!state.upgrades.length&&!Object.values(state.routes).some(Boolean)&&!Object.keys(state.claims).length;

// 破損や未知形式は勝手に初期化しない。既知の数値・残高と購入履歴の整合まで検証する。
export function validateStellar(v){
  if(!plain(v)||![1,2,3,4,5].includes(v.version)||!integer(v.points)||!integer(v.earned)||!integer(v.starterPoints)||v.starterPoints>STARTER_LIMIT||
    typeof v.migrated!=="boolean"||!getStar(v.target)||!Array.isArray(v.upgrades)||!plain(v.routes)||!plain(v.claims))return null;
  const legacy=v.version<3;
  if(v.upgrades.some(id=>!(legacy?UPGRADES.find(u=>u.id===id):getUpgrade(id)))||(v.version===1&&new Set(v.upgrades).size!==v.upgrades.length))return null;
  const lookup=legacy?getStar:getDestination;
  // v1〜v4から移行する時だけ既に始めた旅のゴールを固定。到着・途中の距離を奪わない。
  if(Object.entries(v.routes).some(([id,n])=>!lookup(id)||!integer(n)))return null;
  const legacyGoals=v.version===5?v.legacyGoals:Object.fromEntries(Object.entries(v.routes)
    .filter(([id,n])=>n>0&&newGoal(id)>lookup(id).distance).map(([id])=>[id,lookup(id).distance]));
  if(!plain(legacyGoals)||Object.entries(legacyGoals).some(([id,n])=>!lookup(id)||n!==lookup(id).distance||newGoal(id)<=n||!(v.routes[id]>0)))return null;
  if(Object.entries(v.routes).some(([id,n])=>n>(v.version<5?lookup(id).distance:targetDistance({legacyGoals},id))))return null;
  const targets=legacy?defaultTargets():v.targets;
  if(!plain(targets)||Object.keys(targets).length!==2||getDestinationCourse(targets.forest)!=="forest"||getDestinationCourse(targets.ocean)!=="ocean")return null;
  const claims=Object.entries(v.claims);
  if(claims.some(([k,id])=>!validKey(k)||!validId(id))||new Set(claims.map(([,id])=>id)).size!==claims.length)return null;
  const claimCredits=v.version>=4?v.claimCredits:{};
  if(!plain(claimCredits)||Object.entries(claimCredits).some(([key,n])=>!Object.prototype.hasOwnProperty.call(v.claims,key)||!integer(n)||n>SESSION_POINTS)||
    Object.values(claimCredits).reduce((sum,n)=>sum+n,0)>v.earned+v.starterPoints)return null;
  if(Object.values(claimCredits).reduce((sum,n)=>sum+n,0)+(claims.length-Object.keys(claimCredits).length)*SESSION_POINTS<v.earned+v.starterPoints)return null;
  const spent=v.upgrades.reduce((n,id)=>n+getUpgrade(id).cost,0);
  // v1 は旧来の検証条件のまま読み込み、取得済み装備を Lv.1 として v2 に移行。
  // v2 では購入のたびに ID を追加。旧版で合法だった航路も失わないよう下限は旧最大倍率。
  const routeMultiplier=c=>v.version<5?1+equipment(c).reduce((sum,item)=>sum+item.boost/100*upgradeLevel(v,item.id),0):flightMultiplier(v,c);
  const routeLimit=v.version===1?2.2:Math.max(2.2,routeMultiplier("space"));
  // 旧版の正当な到達記録を保持。新コースはそのコースの現在倍率以下でのみ距離を換算。
  const routeCredits=["space","forest","ocean"].reduce((sum,c)=>{
    const distance=destinations(c).reduce((n,d)=>n+(v.routes[d.id]||0),0);
    return sum+distance/(c==="space"?routeLimit:routeMultiplier(c));
  },0);
  if(!integer(spent)||!integer(v.points+spent)||!integer(v.earned+v.starterPoints)||v.points+spent!==v.earned+v.starterPoints||v.earned>claims.length*SESSION_POINTS||v.starterPoints>claims.length*SESSION_POINTS||
    routeCredits>v.earned+1e-8||
    (!v.migrated&&!pristine(v)))return null;
  return {version:5,legacyGoals:{...legacyGoals},claimCredits:{...claimCredits},points:v.points,earned:v.earned,starterPoints:v.starterPoints,target:v.target,targets:{forest:targets.forest,ocean:targets.ocean},
    upgrades:[...v.upgrades],routes:{...v.routes},claims:{...v.claims},migrated:v.migrated};
}

// 新規の換算距離は通常の3分を上限とする「顔幅相当」。実測速度や
// カメラの見失い・計測時間の延長では増えない。3分=0.15*180=27相当=30P。
// 過去の実測値だけ初回の交換に利用し、各朝昼夜につき同じ上限を適用。
export function livePoints(record){
  const seconds=normalTime(record?.realSec);
  // 完走フラグと実測180秒が揃う場合の浮動小数点境界も30Pにする。
  return record?.completed===true&&normalTime(record.effectiveSec)===TOTAL_SEC&&seconds>=TOTAL_SEC-.1
    ?SESSION_POINTS:creditToPoints(SPEED_MIN*seconds);
}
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
  // 上限で丸めた初回分は、個別の発行額を断定できないため未確定にする。
  const claimCredits=total<=STARTER_LIMIT?Object.fromEntries([...candidates].map(([key,entry])=>[key,entry.points])):{};
  return {...state,migrated:true,starterPoints,points:starterPoints,claims,claimCredits};
}
// v1〜v3では個別の発行額が保存されていなかった。帳簿の合計と
// 一致する場合だけ復元し、不明な発行枠を勝手に補填しない。
function recoverClaimCredits(state,history){
  const entries=Object.entries(state.claims);
  if(!entries.length||entries.every(([key])=>Object.hasOwn(state.claimCredits,key)))return state;
  const total=state.earned+state.starterPoints;
  if(entries.length===1&&total<=SESSION_POINTS){
    return {...state,claimCredits:{[entries[0][0]]:total}};
  }
  const records=new Map(sanitizeSessions(history).map(r=>[r.id,r]));
  const sorted=entries.map(([key,id])=>({key,id,r:records.get(id)})).sort((a,b)=>a.id.localeCompare(b.id));
  if(sorted.some(x=>!x.r||keyFor(x.r)!==x.key))return state;
  const possible=[];
  // 初回移行は時系列の先頭、その後が通常の発行。各境界を両合計で照合。
  for(let split=0;split<=sorted.length;split++){
    const starter=sorted.slice(0,split).map(x=>historyPoints(x.r));
    const live=sorted.slice(split).map(x=>livePoints(x.r));
    const starterSum=starter.reduce((a,b)=>a+b,0);
    if(Math.min(STARTER_LIMIT,starterSum)!==state.starterPoints||live.reduce((a,b)=>a+b,0)!==state.earned)continue;
    const amounts=[...starter.map(n=>starterSum<=STARTER_LIMIT?n:null),...live];
    if(sorted.some((x,i)=>Object.hasOwn(state.claimCredits,x.key)&&amounts[i]!==state.claimCredits[x.key]))continue;
    possible.push(amounts);
  }
  if(!possible.length)return state;
  const claimCredits={...state.claimCredits};
  sorted.forEach((x,i)=>{const n=possible[0][i];if(n!==null&&possible.every(a=>a[i]===n))claimCredits[x.key]=n;});
  return Object.keys(claimCredits).length===Object.keys(state.claimCredits).length?state:{...state,claimCredits};
}

// 旧版で短い記録が先に枠を使い、その後の3分の記録が発行されなかった場合。
// 保存済みの完走/180秒記録で差額のみ補填。過去のルート・装備は変えない。
export function reconcileClaims(state,history){
  let next=recoverClaimCredits(state,history);
  const records=sanitizeSessions(history).sort((a,b)=>a.id.localeCompare(b.id));
  for(const r of records){
    const key=keyFor(r), previous=next.claims[key], credited=next.claimCredits[key];
    if(!previous||!Number.isInteger(credited)||credited>=SESSION_POINTS||
      r.id<=previous||!validId(r.id)||livePoints(r)!==SESSION_POINTS||
      Object.values(next.claims).includes(r.id))continue;
    const delta=SESSION_POINTS-credited;
    next={...next,points:next.points+delta,earned:next.earned+delta,
      claims:{...next.claims,[key]:r.id},claimCredits:{...next.claimCredits,[key]:SESSION_POINTS}};
  }
  return next;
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
  const course=Object.keys(EQUIPMENT).find(c=>equipment(c).some(u=>u.id===id)), before=fullFlight(state,course);
  const next={...state,points:state.points-item.cost,upgrades:[...state.upgrades,id]};
  return {state:next,message:item.name+"が Lv."+String(level+1)+" に！ "+before+" → "+fullFlight(next,course)+"（3分の道のり）"};
}
export function flightPlan(state,course){
  const valid=journeyCourse(course);
  return {course:valid,target:valid?journeyTarget(state,valid):null,levels:valid?levelsFor(state,valid):[],multiplier:valid?flightMultiplier(state,valid):1};
}
export function creditSession(state,record,plan){
  const course=journeyCourse(plan?.course);
  const target=course?(getDestinationCourse(plan?.target)===course?plan.target:journeyTarget(state,course)):null;
  const outcome={points:0,flight:0,applied:0,arrived:false,course,target,duplicate:false,blocked:false};
  const key=keyFor(record);
  if(!key||!validId(record?.id))return {state,outcome};
  const hasClaim=Object.hasOwn(state.claims,key), previous=hasClaim?(state.claimCredits[key]??SESSION_POINTS):0;
  // 同じ枠では、一番長い記録との差額だけ。再挑戦の合算はしない。
  const best=livePoints(record), points=Math.max(0,best-previous);
  if(Object.values(state.claims).includes(record.id)||hasClaim&&!points)
    return {state,outcome:{...outcome,duplicate:true,...(Object.hasOwn(state.claimCredits,key)?{slotPoints:previous}:{})}};
  if(!points)return {state,outcome};
  const next={...state,migrated:true,points:state.points+points,earned:state.earned+points,claims:{...state.claims,[key]:record.id},
    claimCredits:{...state.claimCredits,[key]:best}};
  outcome.slotPoints=best;
  outcome.points=points;
  if(outcome.target){
    // 発射時点の装備（合法な倍率で、現在の恒久装備以下）だけを適用。
    const currentLevels=levelsFor(state,course), levels=plan?.levels;
    const legal=Array.isArray(levels)&&levels.length===currentLevels.length&&levels.every((n,i)=>integer(n)&&n<=currentLevels[i]);
    const mult=multiplierForLevels(course,legal?levels:currentLevels);
    const left=remaining(state,outcome.target);
    outcome.flight=Math.floor(points*mult+1e-8);
    outcome.applied=Math.min(left,outcome.flight);
    outcome.arrived=left>0&&outcome.applied===left;
    if(outcome.applied)next.routes={...state.routes,[outcome.target]:(state.routes[outcome.target]||0)+outcome.applied};
  }
  return {state:next,outcome};
}
