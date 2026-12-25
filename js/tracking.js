// 1フレームの画素から歯ブラシの塊を見つける（純粋）
// ハイブリッド追跡（Issue #32）: 顔まわり ROI 内のフレーム差分（動き）を主役とし、色を候補点数付けと静止保持の補助にする
import {
  FRAME_W, MIN_BLOB_PX, DEFAULT_CALIB,
  FACE_GUIDE_ASPECT, ROI_SCALE_X, ROI_SCALE_Y, ROI_OFFSET_Y,
  MOTION_DIFF_THRESH, MOTION_GLOBAL_MAX_RATIO,
  HOLD_RGB_TOL, HOLD_COLOR_MIN, HOLD_TTL_WEAK_MS,
} from "./config.js";
import { hueDist } from "./util.js";

function safeFaceWidth(faceWidthPx){
  return (typeof faceWidthPx === "number" && Number.isFinite(faceWidthPx) && faceWidthPx > 0)
    ? Math.max(40, faceWidthPx)
    : DEFAULT_CALIB.faceWidthPx;
}

// 顔ガイド楕円周辺の ROI（解析解像度 AW×AH 座標）を返す
export function faceRoi(AW, AH, faceWidthPx){
  const safeFw = safeFaceWidth(faceWidthPx);
  const scale = FRAME_W / AW;
  const rx = (safeFw / scale) / 2;
  const ry = rx / FACE_GUIDE_ASPECT;
  const cx = AW / 2;
  const cy = AH / 2 + ROI_OFFSET_Y * ry;
  const roiRx = rx * ROI_SCALE_X;
  const roiRy = ry * ROI_SCALE_Y;
  return { cx, cy, rx: roiRx, ry: roiRy, invRx2: 1 / (roiRx * roiRx), invRy2: 1 / (roiRy * roiRy) };
}

function inRoi(roi, x, y){
  const dx = x - roi.cx, dy = y - roi.cy;
  return dx * dx * roi.invRx2 + dy * dy * roi.invRy2 <= 1;
}

function maxRgbDiff(r1, g1, b1, r2, g2, b2){
  const dr = r1 > r2 ? r1 - r2 : r2 - r1;
  const dg = g1 > g2 ? g1 - g2 : g2 - g1;
  const db = b1 > b2 ? b1 - b2 : b2 - b1;
  return dr >= dg ? (dr >= db ? dr : db) : (dg >= db ? dg : db);
}

// 低彩度にも対応する連続色スコア [0, 1]（ハードゲートなし）
export function softColorScore(r, g, b, cal){
  const mx = r > g ? (r > b ? r : b) : (g > b ? g : b);
  const mn = r < g ? (r < b ? r : b) : (g < b ? g : b);
  const d = mx - mn;
  if(!d || !mx) return 0;
  let h;
  if(mx === r) h = ((g - b) / d) % 6;
  else if(mx === g) h = (b - r) / d + 2;
  else h = (r - g) / d + 4;
  h *= 60;
  if(h < 0) h += 360;
  const s = d / mx;
  const v = mx / 255;
  const hScore = Math.max(0, 1 - hueDist(h, cal.h) / (cal.hTol * 1.5));
  const sScore = Math.max(0, 1 - Math.abs(s - cal.s) / 0.5);
  const vScore = Math.max(0, 1 - Math.abs(v - cal.v) / 0.5);
  return hScore * (0.5 + 0.5 * sScore) * (0.5 + 0.5 * vScore);
}

// ハイブリッド追跡の状態（prevRgb 等はスナップショットや保存レコードへ含めない）
export function createTrackerState(){
  return {
    prevRgb: null,       // Uint8Array(AW * AH * 3)
    prevW: 0,
    prevH: 0,
    lastBlob: null,      // {x, y, angle, elong, pixels, rgb, bgRgb, source}
    holdStartedTs: null, // パッチ保持を開始した時刻（ms）
    _mask: null,         // 再利用スクラッチ（Uint8Array）
    _label: null,        // 再利用スクラッチ（Int32Array）
    _stack: [],          // 再利用スクラッチ
  };
}

function ensureScratch(state, size){
  if(!state._mask || state._mask.length !== size){
    state._mask = new Uint8Array(size);
    state._label = new Int32Array(size);
  }
  state._mask.fill(0);
  state._label.fill(-1);
}

function copyFrameToPrev(img, prevRgb, pxCount){
  for(let px = 0, i = 0, j = 0; px < pxCount; px++, i += 4, j += 3){
    prevRgb[j] = img[i];
    prevRgb[j + 1] = img[i + 1];
    prevRgb[j + 2] = img[i + 2];
  }
}

function momentsToBlob(comp, scale){
  const n = comp.n;
  const mx = comp.sx / n, my = comp.sy / n;
  const mu20 = comp.sxx / n - mx * mx;
  const mu02 = comp.syy / n - my * my;
  const mu11 = comp.sxy / n - mx * my;
  const angle = 0.5 * Math.atan2(2 * mu11, mu20 - mu02) * 180 / Math.PI;
  const elong = Math.sqrt((mu20 - mu02) * (mu20 - mu02) + 4 * mu11 * mu11) / ((mu20 + mu02) || 1);
  return { x: mx * scale, y: my * scale, angle, elong, pixels: n * scale * scale };
}

// 外接矩形の周囲 1px リングから局所背景平均 RGB を算出する
function computeBgRgb(img, AW, AH, excludeMask, roi, minX, maxX, minY, maxY){
  const x0 = Math.max(0, minX - 1), x1 = Math.min(AW - 1, maxX + 1);
  const y0 = Math.max(0, minY - 1), y1 = Math.min(AH - 1, maxY + 1);
  let rPri = 0, gPri = 0, bPri = 0, nPri = 0;
  let rAll = 0, gAll = 0, bAll = 0, nAll = 0;
  for(let y = y0; y <= y1; y++){
    for(let x = x0; x <= x1; x++){
      const onEdge = (x === minX - 1 || x === maxX + 1 || y === minY - 1 || y === maxY + 1);
      if(!onEdge) continue;
      const px = y * AW + x;
      const i = px * 4;
      const r = img[i], g = img[i + 1], b = img[i + 2];
      const notMasked = !excludeMask || !excludeMask[px];
      if(notMasked){
        if(!roi || inRoi(roi, x, y)){
          rPri += r; gPri += g; bPri += b; nPri++;
        }
      }
      rAll += r; gAll += g; bAll += b; nAll++;
    }
  }
  if(nPri > 0) return [Math.round(rPri / nPri), Math.round(gPri / nPri), Math.round(bPri / nPri)];
  if(nAll > 0) return [Math.round(rAll / nAll), Math.round(gAll / nAll), Math.round(bAll / nAll)];
  return null;
}

// ±3px パッチ内で、前景 RGB に近くかつ背景 RGB より前景に近い画素が十分あるか判定する
// （高コントラスト背景や移動直後の重心遅れによる境界混入で平均 RGB が崩れるのを防ぐ）
function patchMatchesForeground(img, AW, AH, cxPx, cyPx, fgRgb, bgRgb, neededPx){
  const cx = Math.round(cxPx), cy = Math.round(cyPx);
  const x0 = Math.max(0, cx - 3), x1 = Math.min(AW - 1, cx + 3);
  const y0 = Math.max(0, cy - 3), y1 = Math.min(AH - 1, cy + 3);
  let matched = 0, total = 0;
  for(let y = y0; y <= y1; y++){
    for(let x = x0; x <= x1; x++){
      const i = (y * AW + x) * 4;
      const r = img[i], g = img[i + 1], b = img[i + 2];
      const fgDist = maxRgbDiff(r, g, b, fgRgb[0], fgRgb[1], fgRgb[2]);
      const bgOk = !bgRgb || fgDist < maxRgbDiff(r, g, b, bgRgb[0], bgRgb[1], bgRgb[2]);
      if(fgDist < HOLD_RGB_TOL && bgOk) matched++;
      total++;
    }
  }
  const need = Math.min(Math.ceil(total * 0.25), neededPx);
  return total > 0 && matched >= need;
}

function findColorBlobInternal(img, AW, AH, cal, hint, roi, withStats){
  const SCALE = FRAME_W / AW;
  const size = AW * AH;
  const mask = new Uint8Array(size);
  const sMin = Math.max(cal.sMin, 0.4);
  const vMin = Math.max(cal.vMin, 0.3);
  for(let y = 0, px = 0, i = 0; y < AH; y++){
    for(let x = 0; x < AW; x++, px++, i += 4){
      if(roi && !inRoi(roi, x, y)) continue;
      // 配列を作らない HSV 変換（ホットループ）
      const r = img[i], g = img[i + 1], b = img[i + 2];
      const mx = Math.max(r, g, b), mn = Math.min(r, g, b), d = mx - mn;
      if(!d) continue;
      const sat = d / mx; if(sat < sMin) continue;
      if(mx / 255 < vMin) continue;
      let h; if(mx === r) h = ((g - b) / d) % 6; else if(mx === g) h = (b - r) / d + 2; else h = (r - g) / d + 4; h *= 60; if(h < 0) h += 360;
      if(hueDist(h, cal.h) <= cal.hTol) mask[px] = 1;
    }
  }
  const label = new Int32Array(size).fill(-1);
  const comps = [];
  const stack = [];
  for(let start = 0; start < size; start++){
    if(!mask[start] || label[start] >= 0) continue;
    const id = comps.length;
    let n = 0, sx = 0, sy = 0, sxx = 0, syy = 0, sxy = 0;
    let sr = 0, sg = 0, sb = 0;
    let minX = AW, maxX = 0, minY = AH, maxY = 0;
    stack.length = 0; stack.push(start); label[start] = id;
    while(stack.length){
      const cur = stack.pop();
      const x = cur % AW, y = (cur / AW) | 0;
      n++; sx += x; sy += y; sxx += x * x; syy += y * y; sxy += x * y;
      if(withStats){
        const ci = cur * 4;
        sr += img[ci]; sg += img[ci + 1]; sb += img[ci + 2];
        if(x < minX) minX = x; if(x > maxX) maxX = x;
        if(y < minY) minY = y; if(y > maxY) maxY = y;
      }
      if(x > 0 && mask[cur - 1] && label[cur - 1] < 0){ label[cur - 1] = id; stack.push(cur - 1); }
      if(x < AW - 1 && mask[cur + 1] && label[cur + 1] < 0){ label[cur + 1] = id; stack.push(cur + 1); }
      if(y > 0 && mask[cur - AW] && label[cur - AW] < 0){ label[cur - AW] = id; stack.push(cur - AW); }
      if(y < AH - 1 && mask[cur + AW] && label[cur + AW] < 0){ label[cur + AW] = id; stack.push(cur + AW); }
    }
    comps.push({ n, sx, sy, sxx, syy, sxy, sr, sg, sb, minX, maxX, minY, maxY });
  }
  const minPx = MIN_BLOB_PX / (SCALE * SCALE);
  let best = null;
  for(const c of comps){ if(c.n >= minPx && (!best || c.n > best.n)) best = c; }
  if(!best) return null;
  if(hint){
    const safeFw = safeFaceWidth(cal.faceWidthPx);
    const px = hint.x * safeFw / SCALE, py = hint.y * safeFw / SCALE;
    let near = null, nearD = 1e9;
    for(const c of comps){
      if(c.n < best.n * 0.3) continue;
      const d = Math.hypot(c.sx / c.n - px, c.sy / c.n - py);
      if(d < nearD){ nearD = d; near = c; }
    }
    if(near && nearD < 30) best = near; // 30px(解析解像度)=60px(320換算)以内
  }
  const blob = momentsToBlob(best, SCALE);
  if(!withStats) return blob;
  const rgb = [Math.round(best.sr / best.n), Math.round(best.sg / best.n), Math.round(best.sb / best.n)];
  const bgRgb = computeBgRgb(img, AW, AH, mask, roi, best.minX, best.maxX, best.minY, best.maxY);
  return { ...blob, rgb, bgRgb, source: "color" };
}

// 後方互換の色ベース単体 API（第 6 引数 roi は省略可）
// rgba: AW×AH の RGBA。hint: 直前位置 {x,y}（顔幅単位）または null
export function findBlob(img, AW, AH, cal, hint, roi = null){
  return findColorBlobInternal(img, AW, AH, cal, hint, roi, false);
}

function publicBlob(lb){
  return { x: lb.x, y: lb.y, angle: lb.angle, elong: lb.elong, pixels: lb.pixels, source: lb.source };
}

// ハイブリッド追跡（ROI 内フレーム差分主役 + ソフト色スコア + 静止保持）
// options: { mode: "hybrid" | "motion", now: number }
export function trackFrame(img, AW, AH, cal, hint, state, options = {}){
  const mode = options.mode ?? "hybrid";
  const now = options.now ?? 0;
  const scale = FRAME_W / AW;
  const safeFw = safeFaceWidth(cal.faceWidthPx);
  const roi = faceRoi(AW, AH, safeFw);
  const size = AW * AH;
  const minPx = MIN_BLOB_PX / (scale * scale);

  const runColorFallback = () => {
    const found = findColorBlobInternal(img, AW, AH, cal, hint, roi, true);
    if(found){
      state.lastBlob = found;
      state.holdStartedTs = null;
      return publicBlob(found);
    }
    return null;
  };

  // 手順 1: 初回フレームまたは解像度変化
  if(!state.prevRgb || state.prevW !== AW || state.prevH !== AH){
    state.prevRgb = new Uint8Array(size * 3);
    state.prevW = AW;
    state.prevH = AH;
    copyFrameToPrev(img, state.prevRgb, size);
    if(mode === "motion"){
      state.lastBlob = null;
      state.holdStartedTs = null;
      return null;
    }
    const found = runColorFallback();
    if(found) return found;
    state.lastBlob = null;
    state.holdStartedTs = null;
    return null;
  }

  // 手順 2: ROI 内フレーム差分マスク生成
  ensureScratch(state, size);
  const mask = state._mask;
  const label = state._label;
  const stack = state._stack;
  const prevRgb = state.prevRgb;
  let roiCount = 0, changedCount = 0;

  for(let y = 0, px = 0, i = 0, j = 0; y < AH; y++){
    for(let x = 0; x < AW; x++, px++, i += 4, j += 3){
      if(!inRoi(roi, x, y)) continue;
      roiCount++;
      const diff = maxRgbDiff(img[i], img[i + 1], img[i + 2], prevRgb[j], prevRgb[j + 1], prevRgb[j + 2]);
      if(diff >= MOTION_DIFF_THRESH){
        mask[px] = 1;
        changedCount++;
      }
    }
  }

  // グローバル変化ガード: 照明変化・カメラ揺れ時はパッチ保持を使わず厳格色フォールバックのみ
  if(roiCount > 0 && changedCount / roiCount > MOTION_GLOBAL_MAX_RATIO){
    copyFrameToPrev(img, prevRgb, size);
    if(mode === "motion"){
      state.lastBlob = null;
      state.holdStartedTs = null;
      return null;
    }
    const found = runColorFallback();
    if(found) return found;
    state.lastBlob = null;
    state.holdStartedTs = null;
    return null;
  }

  // 手順 3: 4近傍連結成分（n >= 3）→ 画素数降順シードによる非推移クラスタリング
  const comps = [];
  for(let start = 0; start < size; start++){
    if(!mask[start] || label[start] >= 0) continue;
    const id = comps.length;
    let n = 0, sx = 0, sy = 0, sxx = 0, syy = 0, sxy = 0;
    let minX = AW, maxX = 0, minY = AH, maxY = 0;
    const pixels = [];
    stack.length = 0; stack.push(start); label[start] = id;
    while(stack.length){
      const cur = stack.pop();
      const x = cur % AW, y = (cur / AW) | 0;
      n++; sx += x; sy += y; sxx += x * x; syy += y * y; sxy += x * y;
      if(x < minX) minX = x; if(x > maxX) maxX = x;
      if(y < minY) minY = y; if(y > maxY) maxY = y;
      pixels.push(cur);
      if(x > 0 && mask[cur - 1] && label[cur - 1] < 0){ label[cur - 1] = id; stack.push(cur - 1); }
      if(x < AW - 1 && mask[cur + 1] && label[cur + 1] < 0){ label[cur + 1] = id; stack.push(cur + 1); }
      if(y > 0 && mask[cur - AW] && label[cur - AW] < 0){ label[cur - AW] = id; stack.push(cur - AW); }
      if(y < AH - 1 && mask[cur + AW] && label[cur + AW] < 0){ label[cur + AW] = id; stack.push(cur + AW); }
    }
    if(n >= 3) comps.push({ n, sx, sy, sxx, syy, sxy, minX, maxX, minY, maxY, pixels });
  }
  comps.sort((a, b) => b.n - a.n);

  const mergeDistPx = Math.max(12, Math.round(0.18 * safeFw / scale));
  const maxClusterSpanPx = Math.max(20, Math.round(0.30 * safeFw / scale));
  const used = new Uint8Array(comps.length);
  const clusters = [];
  for(let i = 0; i < comps.length; i++){
    if(used[i]) continue;
    used[i] = 1;
    const seed = comps[i];
    const seedCx = seed.sx / seed.n, seedCy = seed.sy / seed.n;
    let n = seed.n, sx = seed.sx, sy = seed.sy, sxx = seed.sxx, syy = seed.syy, sxy = seed.sxy;
    let minX = seed.minX, maxX = seed.maxX, minY = seed.minY, maxY = seed.maxY;
    const members = [seed];
    for(let j = i + 1; j < comps.length; j++){
      if(used[j]) continue;
      const c = comps[j];
      const ccx = c.sx / c.n, ccy = c.sy / c.n;
      if(Math.hypot(ccx - seedCx, ccy - seedCy) > mergeDistPx) continue;
      const nMinX = c.minX < minX ? c.minX : minX;
      const nMaxX = c.maxX > maxX ? c.maxX : maxX;
      const nMinY = c.minY < minY ? c.minY : minY;
      const nMaxY = c.maxY > maxY ? c.maxY : maxY;
      if(Math.max(nMaxX - nMinX, nMaxY - nMinY) > maxClusterSpanPx) continue;
      used[j] = 1;
      n += c.n; sx += c.sx; sy += c.sy; sxx += c.sxx; syy += c.syy; sxy += c.sxy;
      minX = nMinX; maxX = nMaxX; minY = nMinY; maxY = nMaxY;
      members.push(c);
    }
    if(n >= minPx) clusters.push({ n, sx, sy, sxx, syy, sxy, minX, maxX, minY, maxY, members });
  }

  // 手順 4: 出現（前景）画素抽出・消失ゴースト除去
  const survivors = [];
  const ghosts = [];
  for(const c of clusters){
    const bgRgb = computeBgRgb(img, AW, AH, mask, roi, c.minX, c.maxX, c.minY, c.maxY);
    let sumDiff = 0, sumCurrBg = 0, sumPrevBg = 0;
    let fgN = 0, fgR = 0, fgG = 0, fgB = 0, fgColorSum = 0;
    for(const m of c.members){
      const pxs = m.pixels;
      for(let k = 0; k < pxs.length; k++){
        const px = pxs[k];
        const i = px * 4, j = px * 3;
        const r = img[i], g = img[i + 1], b = img[i + 2];
        const pr = prevRgb[j], pg = prevRgb[j + 1], pb = prevRgb[j + 2];
        sumDiff += maxRgbDiff(r, g, b, pr, pg, pb);
        if(bgRgb){
          const currBgDiff = maxRgbDiff(r, g, b, bgRgb[0], bgRgb[1], bgRgb[2]);
          const prevBgDiff = maxRgbDiff(pr, pg, pb, bgRgb[0], bgRgb[1], bgRgb[2]);
          sumCurrBg += currBgDiff;
          sumPrevBg += prevBgDiff;
          if(currBgDiff > prevBgDiff){
            fgN++; fgR += r; fgG += g; fgB += b;
            fgColorSum += softColorScore(r, g, b, cal);
          }
        } else {
          fgN++; fgR += r; fgG += g; fgB += b;
          fgColorSum += softColorScore(r, g, b, cal);
        }
      }
    }
    const meanDiff = sumDiff / c.n;
    const currContrast = bgRgb ? sumCurrBg / c.n : MOTION_DIFF_THRESH;
    const prevContrast = bgRgb ? sumPrevBg / c.n : 0;
    const fgRgb = fgN > 0
      ? [Math.round(fgR / fgN), Math.round(fgG / fgN), Math.round(fgB / fgN)]
      : (bgRgb ? [bgRgb[0], bgRgb[1], bgRgb[2]] : [0, 0, 0]);
    const currColor = fgN > 0 ? fgColorSum / fgN : 0;
    const isGhost = bgRgb !== null
      && currContrast < MOTION_DIFF_THRESH * 0.5
      && prevContrast >= MOTION_DIFF_THRESH
      && currColor < 0.2;
    if(isGhost){
      ghosts.push(c);
    } else {
      c.meanDiff = meanDiff;
      c.fgRgb = fgRgb;
      c.bgRgb = bgRgb;
      c.currColor = currColor;
      survivors.push(c);
    }
  }

  // 消失ゴーストが lastBlob 近傍かつ他候補 0 件なら lastBlob をクリア
  if(survivors.length === 0 && state.lastBlob && ghosts.length > 0){
    const lbx = state.lastBlob.x / scale, lby = state.lastBlob.y / scale;
    for(const g of ghosts){
      const gcx = g.sx / g.n, gcy = g.sy / g.n;
      const distOk = Math.hypot(gcx - lbx, gcy - lby) <= mergeDistPx;
      const boxOverlap = lbx + 3 >= g.minX && lbx - 3 <= g.maxX && lby + 3 >= g.minY && lby - 3 <= g.maxY;
      if(distOk || boxOverlap){
        state.lastBlob = null;
        state.holdStartedTs = null;
        break;
      }
    }
  }

  // prevRgb は差分と出現画素の比較が終わってから更新する
  copyFrameToPrev(img, prevRgb, size);

  // 手順 5: 候補点数付け（ハイブリッド）
  if(survivors.length > 0){
    const roiArea = Math.PI * roi.rx * roi.ry;
    const oversizePx = roiArea * 0.25;
    const hintRadius = 0.4 * safeFw / scale;
    const hintPxX = hint ? hint.x * safeFw / scale : 0;
    const hintPxY = hint ? hint.y * safeFw / scale : 0;
    let best = null, bestScore = -1e9;
    for(const c of survivors){
      const cxA = c.sx / c.n, cyA = c.sy / c.n;
      const motionScore = Math.min(c.n / 60, 1.0) * Math.min(c.meanDiff / 60, 1.0);
      const areaPenalty = c.n > oversizePx ? Math.min(0.6, ((c.n - oversizePx) / oversizePx) * 0.4) : 0;
      const colorBonus = mode === "motion" ? 0 : 1.0 * c.currColor;
      const hintBonus = hint ? 1.0 * Math.max(0, 1 - Math.hypot(cxA - hintPxX, cyA - hintPxY) / hintRadius) : 0;
      const score = motionScore - areaPenalty + colorBonus + hintBonus;
      if(score > bestScore){ bestScore = score; best = c; }
    }
    const blob = momentsToBlob(best, scale);
    state.lastBlob = { ...blob, rgb: best.fgRgb, bgRgb: best.bgRgb, source: "motion" };
    state.holdStartedTs = null;
    return publicBlob(state.lastBlob);
  }

  // 手順 6: 動き候補がない場合（静止・見失い）
  if(mode === "motion"){
    return null;
  }

  // 6.1 低彩度／竹色・静止折り返し時の直前パッチ保持
  // （大きな静止口塊がある場面で、折り返し一瞬に厳格色フォールバックが口へ跳ぶのを防ぐため先に検証する）
  const lb = state.lastBlob;
  if(lb && lb.rgb){
    if(state.holdStartedTs === null) state.holdStartedTs = now;
    const colorScore = softColorScore(lb.rgb[0], lb.rgb[1], lb.rgb[2], cal);
    const colorOk = colorScore >= HOLD_COLOR_MIN || (now - state.holdStartedTs <= HOLD_TTL_WEAK_MS);
    if(colorOk){
      const neededPx = Math.max(4, Math.floor((lb.pixels / (scale * scale)) * 0.5));
      if(patchMatchesForeground(img, AW, AH, lb.x / scale, lb.y / scale, lb.rgb, lb.bgRgb, neededPx)){
        lb.source = "hold";
        return publicBlob(lb);
      }
    }
  }

  // 6.2 厳格色フォールバック（ROI 内）
  const colorFound = runColorFallback();
  if(colorFound) return colorFound;

  // 6.3 どちらも成立しなければ見失い
  state.lastBlob = null;
  state.holdStartedTs = null;
  return null;
}

// 方向分類: 区間ごとに 横/縦/斜め、円は方向転回量から推定
export function classifySegment(dx, dy){
  const ax = Math.abs(dx), ay = Math.abs(dy);
  if(ax < 1e-6 && ay < 1e-6) return null;
  if(ax > 2 * ay) return "yoko";
  if(ay > 2 * ax) return "tate";
  return "naname";
}
