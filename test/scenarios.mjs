// 特性テスト用のシナリオ定義（分割前の app.js と分割後のモジュールの両方が使う）
// フレーム = { t(ms), videoTime(秒), marker: {x,y,w,h}(160x120 の解析座標・中心) | null }

export const FIXED_ISO = "2026-12-21T07:00:00+09:00";

// 160x120 RGBA（灰色の背景＋ピンクの矩形）
export function renderFrame(marker) {
  const W = 160, H = 120;
  const d = new Uint8ClampedArray(W * H * 4);
  for (let i = 0; i < d.length; i += 4) { d[i] = 128; d[i + 1] = 128; d[i + 2] = 128; d[i + 3] = 255; }
  if (marker) {
    const x0 = Math.round(marker.x - marker.w / 2), y0 = Math.round(marker.y - marker.h / 2);
    for (let y = Math.max(0, y0); y < Math.min(H, y0 + marker.h); y++) {
      for (let x = Math.max(0, x0); x < Math.min(W, x0 + marker.w); x++) {
        const i = (y * W + x) * 4; d[i] = 255; d[i + 1] = 80; d[i + 2] = 180; d[i + 3] = 255;
      }
    }
  }
  return d;
}

const M = (x, y) => ({ x, y, w: 12, h: 6 });
const osc = (sec, amp, hz) => M(80 + amp * Math.sin(2 * Math.PI * hz * sec), 60);

function build({ durSec, camera, markerFn, videoFn }) {
  const frames = [];
  for (let i = 1; ; i++) {
    const t = +(i * 16.7).toFixed(1);
    if (t > durSec * 1000) break;
    const vt = camera ? (videoFn ? videoFn(t) : Math.floor(t / 33) * 0.033) : 0;
    frames.push({ t, videoTime: vt, marker: camera ? markerFn(t / 1000) : null });
  }
  return frames;
}

export function scenarios() {
  const A = { id: "A", timerOnly: true, frames: build({ durSec: 125, camera: false }), finishAt: null };
  const B = { id: "B", timerOnly: false, frames: build({ durSec: 20, camera: true, markerFn: (s) => osc(s, 7.5, 3) }) };
  B.finishAt = B.frames.length - 1;
  const C = { id: "C", timerOnly: false, frames: build({ durSec: 12, camera: true, markerFn: (s) =>
    s < 3 ? M(80, 60) : s < 6 ? osc(s, 7.5, 3) : s < 9 ? osc(s, 37.5, 1) : osc(s, 7.5, 3) }) };
  C.finishAt = C.frames.length - 1;
  const D = { id: "D", timerOnly: false, frames: build({ durSec: 10, camera: true, markerFn: (s) =>
    ((s >= 2.0 && s < 2.2) || (s >= 4.0 && s < 4.6)) ? null : osc(s, 7.5, 3) }) };
  D.finishAt = D.frames.length - 1;
  const E = { id: "E", timerOnly: false, frames: build({ durSec: 8, camera: true, markerFn: (s) => osc(s, 7.5, 3),
    videoFn: (t) => { const e = t < 3000 ? t : t < 4500 ? 3000 : t - 1500; return Math.floor(e / 33) * 0.033; } }) };
  E.finishAt = E.frames.length - 1;
  const F = { id: "F", timerOnly: true, frames: build({ durSec: 30, camera: false }), finishAt: null };
  F.finishAt = F.frames.length - 1;
  return [A, B, C, D, E, F];
}
