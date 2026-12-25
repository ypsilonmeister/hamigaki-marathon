// ハイブリッド追跡ベンチマーク（Issue #32: Go/No-Go ゲート）
// 同一フレーム列に対して (a) color (b) motion (c) hybrid を機械比較する
// 任意引数: node test/tracking-bench.mjs [real-frames-dir]
//   real-frames-dir を渡した場合、JSON 配列または raw RGBA (160x120) ファイル群を参考集計する
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { findBlob, createTrackerState, trackFrame } from "../js/tracking.js";
import { defaultCalib } from "../js/calibration.js";

const AW = 160, AH = 120, SCALE = 2;

function hsvToRgb(h, s, v){
  const c = v * s;
  const x = c * (1 - Math.abs(((h / 60) % 2) - 1));
  const m = v - c;
  let r = 0, g = 0, b = 0;
  if(h < 60){ r = c; g = x; }
  else if(h < 120){ r = x; g = c; }
  else if(h < 180){ g = c; b = x; }
  else if(h < 240){ g = x; b = c; }
  else if(h < 300){ r = x; b = c; }
  else { r = c; b = x; }
  return [Math.round((r + m) * 255), Math.round((g + m) * 255), Math.round((b + m) * 255)];
}

// 決定的な疑似乱数（LCG）で再現性を保つ
function makeRng(seed){
  let s = seed >>> 0;
  return () => {
    s = (1664525 * s + 1013904223) >>> 0;
    return s / 0x100000000;
  };
}

function makeCanvas(rgb = [195, 165, 145], noiseAmp = 0, rng = null){
  const d = new Uint8ClampedArray(AW * AH * 4);
  for(let i = 0; i < d.length; i += 4){
    const n = noiseAmp && rng ? Math.round((rng() * 2 - 1) * noiseAmp) : 0;
    d[i] = Math.max(0, Math.min(255, rgb[0] + n));
    d[i + 1] = Math.max(0, Math.min(255, rgb[1] + n));
    d[i + 2] = Math.max(0, Math.min(255, rgb[2] + n));
    d[i + 3] = 255;
  }
  return d;
}

function fillRect(d, cx, cy, w, h, rgb){
  const x0 = Math.round(cx - w / 2), y0 = Math.round(cy - h / 2);
  for(let y = Math.max(0, y0); y < Math.min(AH, y0 + h); y++){
    for(let x = Math.max(0, x0); x < Math.min(AW, x0 + w); x++){
      const i = (y * AW + x) * 4;
      d[i] = rgb[0]; d[i + 1] = rgb[1]; d[i + 2] = rgb[2]; d[i + 3] = 255;
    }
  }
}

function addGlobalShift(d, delta){
  for(let i = 0; i < d.length; i += 4){
    d[i] = Math.max(0, Math.min(255, d[i] + delta));
    d[i + 1] = Math.max(0, Math.min(255, d[i + 1] + delta));
    d[i + 2] = Math.max(0, Math.min(255, d[i + 2] + delta));
  }
}

function runMode(mode, frames, cal){
  const state = createTrackerState();
  let hint = null;
  const results = [];
  for(const f of frames){
    let blob;
    if(mode === "color"){
      blob = findBlob(f.img, AW, AH, cal, hint);
    } else {
      blob = trackFrame(f.img, AW, AH, cal, hint, state, { mode, now: f.t });
    }
    if(blob){
      hint = { x: blob.x / cal.faceWidthPx, y: blob.y / cal.faceWidthPx };
    } else {
      hint = null;
    }
    results.push({ blob, f });
  }
  return results;
}

function summarize(results, { distOkPx = 10 } = {}){
  let targetFrames = 0, detected = 0, errSum = 0, wrongLock = 0;
  let noTargetFrames = 0, falsePos = 0;
  let lostAfterEnd = 0, endFrames = 0;
  for(const { blob, f } of results){
    if(f.target){
      targetFrames++;
      if(blob){
        const bx = blob.x / SCALE, by = blob.y / SCALE;
        const err = Math.hypot(bx - f.target.x, by - f.target.y);
        if(err <= distOkPx){
          detected++;
          errSum += err;
        } else {
          wrongLock++;
        }
      }
    } else {
      noTargetFrames++;
      if(blob) falsePos++;
      if(f.afterDisappear){
        endFrames++;
        if(!blob) lostAfterEnd++;
      }
    }
  }
  return {
    detRate: targetFrames ? (detected / targetFrames) * 100 : null,
    meanErrPx: detected ? errSum / detected : null,
    wrongLockRate: targetFrames ? (wrongLock / targetFrames) * 100 : null,
    falsePosCount: falsePos,
    falsePosRate: noTargetFrames ? (falsePos / noTargetFrames) * 100 : null,
    lostAfterEndRate: endFrames ? (lostAfterEnd / endFrames) * 100 : null,
    targetFrames, noTargetFrames,
  };
}

function buildScenarios(){
  const list = [];
  const baseCal = defaultCalib();
  const dullRgb = hsvToRgb(345, 0.30, 0.65);
  const dullCal = { ...baseCal, h: 345, s: 0.30, v: 0.65, sMin: 0.4, vMin: 0.3, hTol: 25 };
  const vividRgb = hsvToRgb(330, 0.70, 0.90);
  const mouthRgb = hsvToRgb(5, 0.65, 0.62);
  const bambooRgb = [178, 156, 121]; // 低彩度・竹色相当 (s ≈ 0.32)
  const bambooCal = { ...baseCal, h: 36, s: 0.32, v: 0.70, sMin: 0.4, vMin: 0.3, hTol: 25 };
  const skinBg = [205, 178, 156];

  // 1. くすんだピンク往復（s=0.30、口色の静止領域あり）
  {
    const frames = [];
    for(let k = 0; k < 90; k++){
      const t = k * 33;
      const x = 80 + 10 * Math.sin(2 * Math.PI * 2.5 * (t / 1000));
      const y = 62;
      const img = makeCanvas(skinBg);
      fillRect(img, 80, 78, 22, 10, mouthRgb); // 静止した口色の領域
      fillRect(img, x, y, 12, 6, dullRgb);
      frames.push({ t, img, target: { x, y } });
    }
    list.push({ name: "1. くすんだピンク往復 (s=0.30 + 口)", cal: dullCal, frames });
  }

  // 2. 鮮やかなピンク往復（口の大きな赤み塊あり）
  {
    const frames = [];
    const cal = { ...baseCal, h: 345, s: 0.70, v: 0.85, hTol: 30 };
    const brushRgb = hsvToRgb(340, 0.72, 0.85);
    for(let k = 0; k < 90; k++){
      const t = k * 33;
      const x = 80 + 10 * Math.sin(2 * Math.PI * 2.5 * (t / 1000));
      const y = 58;
      const img = makeCanvas(skinBg);
      fillRect(img, 80, 82, 34, 18, hsvToRgb(355, 0.65, 0.65)); // 大きい口塊
      fillRect(img, x, y, 12, 6, brushRgb);
      frames.push({ t, img, target: { x, y } });
    }
    list.push({ name: "2. 鮮やかなピンク往復 (+ 大きい口塊)", cal, frames });
  }

  // 3. 低彩度（竹色相当）往復 + ROI 外（頭上・肩）の大きな動き
  {
    const frames = [];
    for(let k = 0; k < 90; k++){
      const t = k * 33;
      const x = 80 + 9 * Math.sin(2 * Math.PI * 2.5 * (t / 1000));
      const y = 62;
      const img = makeCanvas([135, 130, 125]);
      // ROI 外: 左肩と右肩の大きな動き
      const sy = 100 + Math.round(10 * Math.sin(k * 0.4));
      fillRect(img, 14, sy, 22, 32, [60, 75, 120]);
      fillRect(img, 146, 100 - Math.round(10 * Math.sin(k * 0.4)), 22, 32, [60, 75, 120]);
      fillRect(img, x, y, 12, 6, bambooRgb);
      frames.push({ t, img, target: { x, y } });
    }
    list.push({ name: "3. 竹色往復 + ROI外の大動き", cal: bambooCal, frames });
  }

  // 4a. 静止保持（鮮やか、移動後に3秒停止、高コントラスト背景含む）
  {
    const frames = [];
    const stillFrames = [];
    for(let k = 0; k < 120; k++){
      const t = k * 33;
      const moving = k < 30;
      const x = moving ? 80 + 10 * Math.sin(2 * Math.PI * 2.5 * (t / 1000)) : 80;
      const y = 60;
      const img = makeCanvas([120, 120, 120]);
      fillRect(img, x, y, 12, 6, vividRgb);
      const entry = { t, img, target: { x, y } };
      frames.push(entry);
      if(!moving) stillFrames.push(k);
    }
    list.push({ name: "4a. 静止保持 (鮮やか・3秒停止)", cal: baseCal, frames, evalIndices: stillFrames });
  }

  // 4b. 静止保持（くすんだピンク、移動後に3秒停止、高コントラスト背景）
  {
    const frames = [];
    const stillFrames = [];
    for(let k = 0; k < 120; k++){
      const t = k * 33;
      const moving = k < 30;
      const x = moving ? 80 + 10 * Math.sin(2 * Math.PI * 2.5 * (t / 1000)) : 80;
      const y = 60;
      const img = makeCanvas([95, 95, 100]);
      fillRect(img, 55, 48, 24, 14, [230, 225, 220]); // 高コントラスト背景
      fillRect(img, x, y, 12, 6, dullRgb);
      frames.push({ t, img, target: { x, y } });
      if(!moving) stillFrames.push(k);
    }
    list.push({ name: "4b. 静止保持 (くすんだピンク・3秒停止)", cal: dullCal, frames, evalIndices: stillFrames });
  }

  // 5. 途中消失（非均一背景）+ ROI内一瞬の頬動き → 偽陽性率と lost 復帰
  {
    const frames = [];
    for(let k = 0; k < 90; k++){
      const t = k * 33;
      const img = makeCanvas(skinBg);
      // 非均一背景の縦帯
      fillRect(img, 50, 60, 16, 80, [175, 150, 130]);
      // 一瞬の頬動き (k = 60..62)
      if(k >= 60 && k <= 62){
        fillRect(img, 108, 66, 8, 8, [160, 130, 112]);
      }
      if(k < 30){
        const x = 80 + 9 * Math.sin(2 * Math.PI * 2.5 * (t / 1000));
        fillRect(img, x, 60, 12, 6, dullRgb);
        frames.push({ t, img, target: { x, y: 60 } });
      } else {
        frames.push({ t, img, target: null, afterDisappear: k >= 31 });
      }
    }
    list.push({ name: "5. 途中消失 + 一瞬の頬動き (非均一背景)", cal: dullCal, frames });
  }

  // 6. 全体照明変化（露出シフト）
  {
    const frames = [];
    for(let k = 0; k < 60; k++){
      const t = k * 33;
      const img = makeCanvas(skinBg);
      if(k === 20) addGlobalShift(img, 35);
      if(k === 21) addGlobalShift(img, 35);
      if(k === 40) addGlobalShift(img, -35);
      if(k === 41) addGlobalShift(img, -35);
      frames.push({ t, img, target: null });
    }
    list.push({ name: "6. 全体照明変化（露出シフト・ブラシなし）", cal: dullCal, frames });
  }

  // 7. 軽微なセンサノイズ（±6 RGB）下での通常往復
  {
    const frames = [];
    const rng = makeRng(42);
    for(let k = 0; k < 90; k++){
      const t = k * 33;
      const x = 80 + 9 * Math.sin(2 * Math.PI * 2.5 * (t / 1000));
      const y = 60;
      const img = makeCanvas([130, 130, 130], 6, rng);
      fillRect(img, x, y, 12, 6, dullRgb);
      frames.push({ t, img, target: { x, y } });
    }
    list.push({ name: "7. 軽微センサノイズ (±6 RGB) 往復", cal: dullCal, frames });
  }

  // 8. ROI 内の競合動き（くすんだピンクブラシ往復 + ROI 内の頭・頬・口エッジ同時移動）
  {
    const frames = [];
    for(let k = 0; k < 120; k++){
      const t = k * 33;
      const x = 76 + 8 * Math.sin(2 * Math.PI * 2.5 * (t / 1000));
      const y = 60;
      const img = makeCanvas(skinBg);
      // 競合する高コントラストの頭・頬・顎エッジが ROI 内で同時に動く
      const hx = 104 + 6 * Math.sin(2 * Math.PI * 1.1 * (t / 1000));
      fillRect(img, hx, 44, 14, 10, [65, 55, 50]);
      const cx = 56 - 5 * Math.cos(2 * Math.PI * 0.9 * (t / 1000));
      fillRect(img, cx, 78, 12, 8, [120, 95, 85]);
      // ブラシ本体（くすんだピンク）
      fillRect(img, x, y, 12, 6, dullRgb);
      frames.push({ t, img, target: { x, y } });
    }
    list.push({ name: "8. ROI内競合動き (くすんだピンク vs 頭/頬)", cal: dullCal, frames });
  }

  return list;
}

function fmt(v, suffix = "%"){
  return v === null ? "-" : v.toFixed(1) + suffix;
}

function main(){
  const scenarios = buildScenarios();
  const modes = ["color", "motion", "hybrid"];
  const table = {};

  console.log("# Tracking Benchmark (Issue #32: color / motion / hybrid)\n");
  for(const sc of scenarios){
    console.log(`## ${sc.name}`);
    console.log("| mode | 検出率 | 平均誤差(px) | 誤ロック率 | 偽陽性(回/率) | 消失後lost率 |");
    console.log("|---|---:|---:|---:|---:|---:|");
    table[sc.name] = {};
    for(const m of modes){
      const all = runMode(m, sc.frames, sc.cal);
      const evalSet = sc.evalIndices ? sc.evalIndices.map((idx) => all[idx]) : all;
      const s = summarize(evalSet);
      table[sc.name][m] = s;
      console.log(`| ${m} | ${fmt(s.detRate)} | ${fmt(s.meanErrPx, "")} | ${fmt(s.wrongLockRate)} | ${s.noTargetFrames ? `${s.falsePosCount}/${s.noTargetFrames} (${fmt(s.falsePosRate)})` : "-"} | ${fmt(s.lostAfterEndRate)} |`);
    }
    console.log();
  }

  // 任意のローカル実動画フレームディレクトリ
  const realDir = process.argv[2];
  if(realDir && existsSync(realDir)){
    const files = readdirSync(realDir).filter((f) => f.endsWith(".rgba") || f.endsWith(".raw")).sort();
    console.log(`## Real frames (${realDir}, ${files.length} files)`);
    const cal = defaultCalib();
    const frames = files.map((f, i) => ({ t: i * 33, img: new Uint8ClampedArray(readFileSync(join(realDir, f))) }));
    for(const m of modes){
      const res = runMode(m, frames, cal);
      const found = res.filter((r) => r.blob).length;
      console.log(`- ${m}: detected ${found}/${frames.length} (${((found / Math.max(1, frames.length)) * 100).toFixed(1)}%)`);
    }
    console.log();
  }

  // Go/No-Go 判定（Issue #32 受け入れ条件）
  const dull = table["1. くすんだピンク往復 (s=0.30 + 口)"];
  const stillVivid = table["4a. 静止保持 (鮮やか・3秒停止)"];
  const stillDull = table["4b. 静止保持 (くすんだピンク・3秒停止)"];
  const lighting = table["6. 全体照明変化（露出シフト・ブラシなし）"];
  const compete = table["8. ROI内競合動き (くすんだピンク vs 頭/頬)"];

  const checks = [
    ["くすんだ色検出率: hybrid > color", dull.hybrid.detRate > dull.color.detRate],
    ["静止保持(鮮やか): hybrid >= color", stillVivid.hybrid.detRate >= stillVivid.color.detRate],
    ["静止保持(くすんだ色): hybrid >= color", stillDull.hybrid.detRate >= stillDull.color.detRate],
    ["照明変化: hybrid 偽陽性 = 0", lighting.hybrid.falsePosCount === 0],
    ["ROI内競合動き: hybrid > color", compete.hybrid.detRate > compete.color.detRate],
  ];
  console.log("## Go/No-Go Checks");
  let allOk = true;
  for(const [label, ok] of checks){
    console.log(`- [${ok ? "PASS" : "FAIL"}] ${label}`);
    if(!ok) allOk = false;
  }
  console.log(`\nVERDICT: ${allOk ? "GO" : "NO-GO"}`);
  if(!allOk) process.exit(1);
}

main();
