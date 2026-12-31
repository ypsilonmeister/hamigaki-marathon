// 汎用の小関数（純粋）
// 端末の現地時刻で YYYY-MM-DD を作る（toISOString は UTC なので朝の記録が前日になる）
export function localDateStr(d=new Date()){
  const m=String(d.getMonth()+1).padStart(2,"0"), day=String(d.getDate()).padStart(2,"0");
  return `${d.getFullYear()}-${m}-${day}`;
}
// 端末の現地時刻。過去の朝・夜記録は分類し直さない。
export const brushingSlot=d=>d.getHours()<11?"asa":d.getHours()<15?"hiru":"yoru";
export const slotLabel=slot=>slot==="hiru"?"昼":slot==="yoru"?"夜":"朝";
export function addDays(d, n){ const x=new Date(d.getFullYear(), d.getMonth(), d.getDate()+n); return x; }
export function rgbToHsv(r,g,b){
  r/=255; g/=255; b/=255;
  const mx=Math.max(r,g,b), mn=Math.min(r,g,b), d=mx-mn;
  let h=0;
  if(d){ if(mx===r) h=((g-b)/d)%6; else if(mx===g) h=(b-r)/d+2; else h=(r-g)/d+4; h*=60; if(h<0)h+=360; }
  const s = mx? d/mx : 0;
  return [h, s, mx];
}
export function hueDist(a,b){ const d=Math.abs(a-b)%360; return d>180?360-d:d; }
export function median(arr){ if(!arr.length) return null; const a=[...arr].sort((x,y)=>x-y); return a[Math.floor(a.length/2)]; }
