// 色サンプルから HSV を出す・保存用の calib オブジェクトを作る（純粋）
import { DEFAULT_CALIB } from "./config.js";
import { rgbToHsv, median, hueDist } from "./util.js";

export function defaultCalib(){ return {...DEFAULT_CALIB}; }
// imageData: RGBA の並び。中央値 HSV と平均 RGB を返す
export function sampleHSV(img){
  let hs=[],ss=[],vs=[],rSum=0,gSum=0,bSum=0,n=0;
  for(let i=0;i<img.length;i+=4){
    const [h,s,vv]=rgbToHsv(img[i],img[i+1],img[i+2]);
    hs.push(h); ss.push(s); vs.push(vv); rSum+=img[i]; gSum+=img[i+1]; bSum+=img[i+2]; n++;
  }
  return {hsv:[median(hs), median(ss), median(vs)], rgb:[Math.round(rSum/n), Math.round(gSum/n), Math.round(bSum/n)]};
}
// hsv が無ければ前回の登録、それも無ければ蛍光ピンク近似
export function makeCalib(hsv, faceWidthPx, prev, nowIso){
  const h = hsv || (prev? [prev.h, prev.s, prev.v] : [330,0.65,0.9]);
  return {h:h[0], s:h[1], v:h[2], hTol:25, sMin:Math.max(0.4, h[1]-0.35), vMin:Math.max(0.3, h[2]-0.4), faceWidthPx, updatedAt:nowIso};
}

// 口（唇・肌）と間違いやすい色なら助言を返す（問題なければ null）
// 2026-12-24 息子本人からの報告: くすんだピンクは口と誤認する
export function markerAdvice(cal){
  if(!cal) return null;
  if(cal.s < 0.5) return "この色はくすんでいるので、口と間違えやすいです。あざやかな色（蛍光ピンク・青）がおすすめです。";
  if(hueDist(cal.h, 0) <= 20 || hueDist(cal.h, 360) <= 20) return "赤っぽい色は口と近いです。蛍光ピンク（紫寄りのピンク）や青がおすすめです。";
  return null;
}
