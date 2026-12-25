// 疑似軌跡テスト: 合成画素 → findBlob → stepMotion → コントローラ → 保存レコードまで本物のコードを通す
// 時計・rAF・カメラは偽物なので実時間の待機は無い。run-tests.mjs から別プロセスで起動する
import assert from "node:assert";
import { renderFrame, FIXED_ISO } from "./scenarios.mjs";
import { createBrushingController } from "../js/brushing.js";
import { createStorage } from "../js/storage.js";
import { defaultCalib } from "../js/calibration.js";
import { currentMotion } from "../js/motion.js";

const RATES = {
  "60/60": { rafMs: 1000 / 60, videoMs: 1000 / 60 },
  "30/30": { rafMs: 1000 / 30, videoMs: 1000 / 30 },
  "15/15": { rafMs: 1000 / 15, videoMs: 1000 / 15 },
  "60/15": { rafMs: 1000 / 60, videoMs: 1000 / 15 },
};
const DIRS = ["yoko", "tate", "naname", "en"];

// at(経過秒, 解析フレーム番号) => {x, y}（160x120 の解析座標）。endAt(pos) が真の座標を解析したらそこで終了
async function drive({ rafMs, videoMs, sec, at, endAt }) {
  let now = 0, rafCb = null, pos = null, n = 0, stats = null, record = null;
  const video = { currentTime: 0 };
  const mem = new Map();
  const storage = createStorage({
    getItem: (k) => mem.get(k) ?? null, setItem: (k, v) => mem.set(k, String(v)), removeItem: (k) => mem.delete(k),
  });
  const ctl = createBrushingController({
    now: () => now, raf: (cb) => { rafCb = cb; return 1; }, caf: () => { rafCb = null; },
    setTimeout: () => 0, nowDate: () => new Date(FIXED_ISO), alert() {},
    camera: {
      acquireStream: async () => ({}), attachStream() {}, stopStream() {},
      grabFrame: () => { pos = at(now / 1000, n++); return renderFrame({ ...pos, w: 12, h: 6 }); },
    },
    audio: { ensureAudio() {}, speak() {}, beep() {} },
    view: { prepare() {}, render() {} },
    requestWakeLock: () => ({ release() {} }), storage,
    getVideo: () => video, getTrackCanvas: () => null, getCalib: defaultCalib,
    onCancelled() {}, onResult: (r) => { record = r; },
    onBeforeTeardown: (snap) => { stats = snap.zoneStats[0]; },
  });
  await ctl.start(false);
  const frames = [];
  for (let i = 1; i * rafMs <= sec * 1000 + 1e-6; i++) {
    now = i * rafMs;
    video.currentTime = (Math.floor((now + 1e-6) / videoMs) * videoMs) / 1000;
    const cb = rafCb; rafCb = null;
    cb(now);
    frames.push({ t: now, ...ctl.observe() });
    if (endAt && pos && endAt(pos)) break;
  }
  ctl.finish();
  return { frames, stats, record };
}

// ---------- 軌跡 ----------
const q = (s) => 2 * Math.PI * 2 * s; // 2Hz
const circle = (sign) => (s) => ({ x: 80 + 15 * Math.cos(q(s)), y: 60 + sign * 15 * Math.sin(q(s)) });
const horizontal = (amp) => (s) => ({ x: 80 + amp * Math.sin(q(s)), y: 60 });
const vertical = (s) => ({ x: 80, y: 60 + 7.5 * Math.sin(q(s)) });
const diagonal = (sign) => (s) => ({ x: 80 + 8 * Math.sin(q(s)), y: 60 + sign * 8 * Math.sin(q(s)) });
const mixed = (s) => (s < 5 ? horizontal(7.5)(s) : vertical(s));
const tremor = (s, n) => ({ x: 80 + (n % 2), y: 60 });
const rest = () => ({ x: 80, y: 60 });
const jump = (s) => ({ x: s < 3 ? 35 : 125, y: 60 });

const cache = new Map();
function run(rate, at, sec = 10) {
  let byAt = cache.get(at);
  if (!byAt) cache.set(at, (byAt = new Map()));
  const key = `${rate}/${sec}`;
  if (!byAt.has(key)) byAt.set(key, drive({ ...RATES[rate], sec, at }));
  return byAt.get(key);
}

// ---------- 検証の部品 ----------
const zone = (r) => r.record.zones[0];
const between = (v, lo, hi, label) => assert.ok(v >= lo && v <= hi, `${label}: ${v} が ${lo}〜${hi} の外`);
const within10 = (v, expected, label) => between(v, expected * 0.9, expected * 1.1, label);
const firstGood = (r) => r.frames.findIndex((f) => f.appropriate);
function steadyGood(r, label, { maxFirstGood = 0.3, skipDipUntilSec = 0 } = {}) {
  const i = firstGood(r);
  assert.ok(i >= 0, `${label}: 一度も good にならない`);
  between(r.frames[i].t / 1000, 0, maxFirstGood, `${label} 初回 good(秒)`);
  const bad = r.frames.slice(i).find((f) => f.t / 1000 >= skipDipUntilSec && (!f.appropriate || f.status !== "good"));
  assert.ok(!bad, `${label}: good が途切れた t=${bad?.t} status=${bad?.status}`);
}
function longestGoodSec(r, rate) {
  let cur = 0, max = 0;
  for (const f of r.frames) { cur = f.appropriate ? cur + 1 : 0; max = Math.max(max, cur); }
  return (max * RATES[rate].rafMs) / 1000;
}
function assertDirection(r, expected, label) {
  for (const k of DIRS) {
    const [lo, hi] = expected[k] ?? [0, 0];
    between(zone(r).direction[k], lo, hi, `${label} ${k}%`);
  }
}

// ---------- 1. 円運動 ----------
async function circleVsHorizontal(rate, i) {
  // ハイブリッド追跡（フレーム差分中点）の実測基準値（Issue #32）。旧色のみは [23.73,20.55,14.55,14.63] / [14.9,12.93,9.15,9.2]
  const circleDist = [23.58, 20.07, 13.32, 13.39][i], lineDist = [14.65, 12.61, 8.31, 8.37][i];
  for (const [name, at] of [["円(順)", circle(1)], ["円(逆)", circle(-1)]]) {
    const r = await run(rate, at), label = `${name} ${rate}`;
    steadyGood(r, label);
    between(r.stats.effective, 9.7, 10, `${label} 有効時間`);
    within10(zone(r).effDistance, circleDist, `${label} 有効距離`);
    assertDirection(r, { yoko: [15, 55], tate: [15, 55], naname: [15, 55], en: [2, 100] }, label);
  }
  const r = await run(rate, horizontal(15)), label = `横往復(対照) ${rate}`;
  // 15/15 fps では初回 color → 次フレーム以降の差分中点ラグ移行時に t=200ms の1フレームだけ still になる（以降は途切れず good）
  steadyGood(r, label, rate === "15/15" ? { skipDipUntilSec: 0.25 } : undefined);
  between(r.stats.effective, 9.7, 10, `${label} 有効時間`);
  within10(zone(r).effDistance, lineDist, `${label} 有効距離`);
  assertDirection(r, { yoko: [100, 100] }, label);
  assert.equal(r.stats.dir.en, 0, `${label}: en に距離が入った`);
}

// ---------- 2. 微小振動 ----------
async function smallTremor(rate) {
  const r = await run(rate, tremor), label = `微小振動 ${rate}`;
  between(longestGoodSec(r, rate), 0, 0.2, `${label} 連続する有効(秒)`);
  between(r.stats.effective, 0, 1.0, `${label} 有効時間`);
  between(r.stats.distance, 0, 0.1, `${label} 総距離`);
  between(r.stats.effDistance, 0, 0.1, `${label} 有効距離`);
  for (const k of ["tate", "naname", "en"]) assert.equal(r.stats.dir[k], 0, `${label}: ${k} に距離が入った`);

  const s = await run(rate, rest), sl = `静止(対照) ${rate}`;
  assert.ok(s.frames.every((f) => f.status === "still" && !f.appropriate), `${sl}: still 以外がある`);
  assert.equal(s.stats.effective, 0, `${sl} 有効時間`);
  assert.equal(s.stats.distance, 0, `${sl} 総距離`);
  assert.equal(s.stats.effDistance, 0, `${sl} 有効距離`);
  assertDirection(s, {}, sl);
}

// ---------- 3. 座標の跳躍 ----------
async function coordinateJump(rate) {
  // ROI 内跳躍 x=35→125（1.2 顔幅）: EMA α=0.45 の1フレーム目は 0.54 顔幅で跳躍除外（distance=0, status=still）、
  // 2フレーム目で rangeX=0.837 > 0.7 の大振り判定（fast）になる
  const a = await drive({ ...RATES[rate], sec: 6, at: jump, endAt: (p) => p.x === 125 }), al = `跳躍直後に終了 ${rate}`;
  assert.equal(a.frames.at(-1).status, "still", `${al} 判定`);
  assert.equal(a.stats.effective, 0, `${al} 有効時間`);
  assert.equal(a.stats.distance, 0, `${al} 総距離`);
  assert.equal(a.stats.effDistance, 0, `${al} 有効距離`);
  assertDirection(a, {}, al);

  const b = await run(rate, jump, 6), bl = `跳躍後も継続 ${rate}`;
  const idx = b.frames.findIndex((f) => f.t >= a.frames.at(-1).t);
  const after = b.frames[idx + 1] ?? b.frames[idx];
  const afterFast = b.frames.slice(idx).find((f) => f.status === "fast");
  assert.ok(afterFast, `${bl} 跳躍後に fast になる`);
  assert.equal(afterFast.status, "fast", `${bl} 跳躍直後の判定 (${after.status})`);
  assert.equal(b.frames.at(-1).status, "still", `${bl} 最後の判定`);
  between(b.stats.effective, 0, 0.4, `${bl} 有効時間`);
  between(b.stats.distance, 0, 0.9, `${bl} 総距離`);
  between(b.stats.effDistance, 0, 0.02, `${bl} 有効距離`);
  for (const k of ["tate", "naname", "en"]) assert.equal(b.stats.dir[k], 0, `${bl}: ${k} に距離が入った`);
}

// 通し試験では移動範囲の大振り判定に隠れるので、速度側の跳躍除外は currentMotion を直接確かめる
function jumpSpeed() {
  const positions = [0.2, 0.2, 0.2, 0.8, 0.8, 0.8].map((x, i) => ({ t: i * 33, x, y: 0.4 }));
  const m = currentMotion(positions, positions.at(-1).t);
  assert.equal(m.speed, 0, `跳躍が速度に入った: ${m.speed}`);
  between(m.rangeX, 0.599, 0.601, "跳躍の移動範囲");
}

// ---------- 4. フレームレート変動 ----------
async function frameRates(rate) {
  const cases = [
    ["円(順)", circle(1), 20], ["円(逆)", circle(-1), 20], ["横往復", horizontal(7.5), 0],
    ["縦往復", vertical, 0], ["斜め往復(順)", diagonal(1), 20], ["斜め往復(逆)", diagonal(-1), 20],
  ];
  for (const [name, at, dirTol] of cases) {
    const base = await run("60/60", at), r = await run(rate, at), label = `${name} 60/60 と ${rate}`;
    steadyGood(base, `${name} 60/60`);
    // 15/15 fps では小振幅（7.5px）の初回 good が 0.33s（0.30s から1フレーム遅れ）になる
    steadyGood(r, `${name} ${rate}`, rate === "15/15" ? { maxFirstGood: 0.35 } : undefined);
    between(Math.abs(base.stats.effective - r.stats.effective), 0, 0.4, `${label} 有効時間の差`);
    for (const k of DIRS) between(Math.abs(zone(base).direction[k] - zone(r).direction[k]), 0, dirTol, `${label} ${k}% の差`);
    // 平滑化がフレーム単位なので、低 fps では距離が短くなる（一致は求めない）
    between(zone(r).effDistance / zone(base).effDistance, 0.55, 1.0, `${label} 有効距離の比`);
  }
}

// ---------- 5. 縦・斜め方向の割合 ----------
async function directionRatios(rate, i) {
  // ハイブリッド追跡（フレーム差分中点）の実測基準値（Issue #32）
  const cases = [
    ["縦往復", vertical, [6.62, 5.95, 3.98, 4.04], { tate: [100, 100] }],
    // 折り返し(180°)が円に数えられることがあるので en を許す（現状の固定）
    ["斜め往復(順)", diagonal(1), [10.81, 9.46, 6.42, 6.48], { naname: [85, 100], en: [0, 15] }],
    ["斜め往復(逆)", diagonal(-1), [10.81, 9.46, 6.42, 6.48], { naname: [85, 100], en: [0, 15] }],
    ["横縦混合", mixed, [6.60, 5.93, 3.96, 4.02], { yoko: [45, 55], tate: [45, 55], naname: [0, 2] }],
  ];
  for (const [name, at, dist, direction] of cases) {
    const r = await run(rate, at), label = `${name} ${rate}`;
    steadyGood(r, label, rate === "15/15" ? { maxFirstGood: 0.35 } : undefined);
    between(r.stats.effective, 9.7, 10, `${label} 有効時間`);
    within10(zone(r).effDistance, dist[i], `${label} 有効距離`);
    assertDirection(r, direction, label);
    between(DIRS.reduce((a, k) => a + zone(r).direction[k], 0), 98, 102, `${label} 割合の合計`);
  }
}

const tests = [
  ["円運動は横往復と区別できる", circleVsHorizontal],
  ["微小振動で距離・有効時間が増えない", smallTremor],
  ["瞬間的な座標の跳躍は速度・距離に入らない", coordinateJump],
  ["15fps / 60fps で判定が大きく変わらない", frameRates],
  ["縦・斜め方向の割合を軌跡から集計する", directionRatios],
];
for (const [name, fn] of tests) {
  for (const [i, rate] of Object.keys(RATES).entries()) await fn(rate, i);
  console.log("ok - trajectory", name);
}
jumpSpeed();
console.log("ok - trajectory currentMotion は跳躍を速度に入れない");
