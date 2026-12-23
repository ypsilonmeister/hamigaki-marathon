// 定数（ゾーン表・しきい値・保存キー・旅程マイルストーン）
export const ZONES = [];
(function buildZones(){
  const quads = [
    {id:"UR", label:"右上のおくば"},
    {id:"UL", label:"左上のおくば"},
    {id:"LL", label:"左下のおくば"},
    {id:"LR", label:"右下のおくば"},
  ];
  const surfaces = [
    {id:"omote", label:"表", dur:15, speech:"表をみがくよ"},
    {id:"ura", label:"裏", dur:15, speech:"つぎは裏だよ"},
    {id:"kamu", label:"かみ合わせ面", dur:7.5, speech:"つぎは かみ合わせ面だよ"},
  ];
  for(const s of surfaces){
    for(const q of quads) ZONES.push({id:`${s.id}-${q.id}`, surface:s.id, surfaceLabel:s.label, quad:q.id, label:`${s.label}・${q.label}`, dur:s.dur, speech:s.speech, firstOfSurface: q===quads[0]});
  }
  ZONES.push({id:"front-omote", surface:"front-omote", surfaceLabel:"前歯", label:"前歯・表", dur:15, speech:"つぎは前歯だよ", firstOfSurface:true});
  ZONES.push({id:"front-ura-ue", surface:"front-ura", surfaceLabel:"前歯", label:"前歯・裏（上）", dur:7.5, speech:"つぎは上の前歯の裏だよ", firstOfSurface:true});
  ZONES.push({id:"front-ura-shita", surface:"front-ura", surfaceLabel:"前歯", label:"前歯・裏（下）", dur:7.5, speech:"つぎは下の前歯の裏だよ", firstOfSurface:true});
})();
// 合計確認: 4*15+4*15+4*7.5+15+7.5+7.5 = 180（3分。前歯の裏は上下に分割、Issue #30）
export const TOTAL_SEC = ZONES.reduce((a,z)=>a+z.dur,0);

// ---- 適切な動きのしきい値（顔幅/秒, DESIGN_NOTES.md）----
export const SPEED_MIN = 0.15;   // これ未満は「止まっている」
export const SPEED_MAX = 3.0;    // これ超は「大きく暴れている」
export const WINDOW_MS = 500;    // 速度の平滑化窓
export const MIN_BLOB_PX = 30;   // blob とみなす最小画素数 (320x240換算)
export const FRAME_W = 320, FRAME_H = 240;

export const LS_CALIB = "hamigaki-calibration-v1";
export const LS_SESSIONS = "hamigaki-sessions-v1";
export const LS_LAST_TRACK = "hamigaki-last-track-v1";

export const DEFAULT_CALIB = {h:330,s:0.65,v:0.9,hTol:25,sMin:0.4,vMin:0.35,faceWidthPx:150};

// 旅程マイルストーン（表示だけの到達地点。集める・失う要素は持たせない）
export const MILESTONES=[
  {at:100, icon:"🏠", name:"おうちを出発"},
  {at:500, icon:"🌳", name:"森に到着"},
  {at:1000, icon:"🏔️", name:"山の頂上"},
  {at:5000, icon:"🚀", name:"宇宙基地"},
  {at:10000, icon:"🌙", name:"月面"},
  {at:50000, icon:"🪐", name:"土星"},
  {at:100000, icon:"🌌", name:"太陽系の外"},
];
