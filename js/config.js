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

// ---- ハイブリッド追跡（顔まわり ROI + フレーム差分、Issue #32）----
export const FACE_GUIDE_ASPECT = 0.78;     // style.css .face-guide の aspect-ratio と一致
export const ROI_SCALE_X = 1.35;           // 顔幅半径に対する水平倍率（頰・柄の外端まで許容）
export const ROI_SCALE_Y = 1.05;           // 顔高さ半径に対する垂直倍率（初期は対称。実動画検証で調整）
export const ROI_OFFSET_Y = 0.0;           // 垂直中心オフセット（ry 比。口寄りにする場合は正値）
export const MOTION_DIFF_THRESH = 22;      // RGB チャネル最大差分のしきい値（0..255）
export const MOTION_GLOBAL_MAX_RATIO = 0.45; // ROI 内の変化画素比率がこれ超なら照明変化/カメラ揺れとして差分を破棄
export const HOLD_RGB_TOL = 18;            // 静止保持時のパッチ平均 RGB 許容差（<= MOTION_DIFF_THRESH）
export const HOLD_COLOR_MIN = 0.35;        // 登録色とみなす softColorScore 下限
export const HOLD_TTL_WEAK_MS = 3500;      // 色一致が弱いパッチ保持の最大維持時間（ms）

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
