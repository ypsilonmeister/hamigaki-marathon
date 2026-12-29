// 特性テスト: 分割後のモジュールで A〜F を流し、分割前(2e8cb44)の観測値 golden と完全一致することを確かめる
// グローバルを書き換えるので run-tests.mjs から別プロセスで起動する
process.env.TZ = "Asia/Tokyo";
import { readFileSync } from "node:fs";
import assert from "node:assert";
import { scenarios } from "./scenarios.mjs";
import { createEnv, runScenario } from "./harness.mjs";
import { createStorage } from "../js/storage.js";
import * as camera from "../js/camera.js";
import * as audio from "../js/audio.js";
import { brushView } from "../js/ui/brush-view.js";
import { createBrushingController } from "../js/brushing.js";
import { defaultCalib } from "../js/calibration.js";

let n = 0;
for (const sc of scenarios()) {
  const env = createEnv(sc);
  for (const [k, v] of Object.entries(env.globals)) Object.defineProperty(globalThis, k, { value: v, writable: true, configurable: true });
  globalThis.window = globalThis;
  const storage = createStorage(env.globals.localStorage);
  const ctl = createBrushingController({
    now: () => performance.now(), raf: (cb) => requestAnimationFrame(cb), caf: (id) => cancelAnimationFrame(id),
    setTimeout: (fn, ms) => setTimeout(fn, ms), nowDate: () => new Date(), alert() {},
    camera, audio, requestWakeLock: () => ({ release() {} }), storage, view: {
      prepare(options){brushView.prepare(options);const dot=document.querySelector("#blob-dot");if(dot.style.left)dot.hidden=true;},
      render(vm){brushView.render(vm);const dot=document.querySelector("#blob-dot");
        if(vm.dot.op==="hide")dot.hidden=true;
        else if(vm.dot.op==="show"){dot.hidden=false;dot.style.left=`${vm.dot.leftPct}%`;dot.style.top=`${vm.dot.topPct}%`;}
      },
    }, // 非表示になったポインタも内部追跡の互換性は維持する。

    getVideo: () => document.querySelector("#brush-video"), getTrackCanvas: () => document.querySelector("#track-canvas"),
    getCalib: () => storage.loadJSON("hamigaki-calibration-v1", null) || defaultCalib(),
    onCancelled() {}, onResult() {}, onBeforeTeardown: (snap) => { env.rec.snap = snap; },
  });
  const out = await runScenario(sc, env, {
    start: (timerOnly) => ctl.start(timerOnly), finish: () => ctl.finish(),
    obs: () => ctl.observe(),
  });
  const golden = JSON.parse(readFileSync(new URL(`./fixtures/golden-${sc.id}.json`, import.meta.url), "utf8"));
  const norm = (x) => JSON.parse(JSON.stringify(x));
  assert.deepStrictEqual(norm(out.snapshot), golden.snapshot, `${sc.id}: 終了直前のスナップショットが違う`);
  assert.deepStrictEqual(norm(out.record), golden.record, `${sc.id}: 保存レコードが違う`);
  assert.deepStrictEqual(norm(out.lastTrack), golden.lastTrack, `${sc.id}: 直近軌跡が違う`);
  assert.deepStrictEqual(norm(out.events), golden.events, `${sc.id}: 効果音・読み上げが違う`);
  assert.equal(out.getImageDataCalls, golden.getImageDataCalls, `${sc.id}: getImageData 回数が違う`);
  assert.equal(out.streamStops, golden.streamStops, `${sc.id}: stream 停止回数が違う`);
  assert.deepStrictEqual(norm(out.coarseTrace), golden.coarseTrace, `${sc.id}: 判定・表示の主な遷移が違う`);
  assert.equal(out.traceLength, golden.traceLength, `${sc.id}: トレース長が違う`);
  assert.equal(out.traceHash, golden.traceHash, `${sc.id}: フレームごとの表示トレースが違う`);
  console.log("ok - golden", sc.id);
  n++;
}
console.log(`golden ${n} scenarios match`);
