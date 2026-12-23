// 1フレームの画素から歯ブラシの塊を見つける（純粋）
import { FRAME_W, MIN_BLOB_PX } from "./config.js";
import { hueDist } from "./util.js";

// rgba: AW×AH の RGBA。hint: 直前位置 {x,y}（顔幅単位）または null
export function findBlob(img, AW, AH, cal, hint){
  const SCALE=FRAME_W/AW; // 解析は半分の解像度（軽量化＋塊の判定）
  const mask=new Uint8Array(AW*AH);
  for(let i=0,px=0; px<AW*AH; px++, i+=4){
    // 配列を作らない HSV 変換（ホットループ）
    const r=img[i], g=img[i+1], b=img[i+2];
    const mx=Math.max(r,g,b), mn=Math.min(r,g,b), d=mx-mn;
    if(!d) continue;
    const sat=d/mx; if(sat<Math.max(cal.sMin,0.4)) continue;
    if(mx/255<Math.max(cal.vMin,0.3)) continue;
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
  if(hint){
    const px=hint.x*cal.faceWidthPx/SCALE, py=hint.y*cal.faceWidthPx/SCALE;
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
export function classifySegment(dx,dy){
  const ax=Math.abs(dx), ay=Math.abs(dy);
  if(ax<1e-6 && ay<1e-6) return null;
  if(ax>2*ay) return "yoko";
  if(ay>2*ax) return "tate";
  return "naname";
}
