// 分割前の app.js（2e8cb44）から特性テストの golden を生成する。CI では実行しない。
// 使い方: git show 2e8cb44:app.js > /tmp/app-legacy.js && TZ=Asia/Tokyo node test/golden/generate-legacy.mjs /tmp/app-legacy.js
process.env.TZ = "Asia/Tokyo";
import { readFileSync, writeFileSync } from "node:fs";
import vm from "node:vm";
import { scenarios } from "../scenarios.mjs";
import { createEnv, runScenario } from "../harness.mjs";

const legacyPath = process.argv[2];
if (!legacyPath) { console.error("旧 app.js のパスを渡してください"); process.exit(1); }
const legacySrc = readFileSync(legacyPath, "utf8") + `
;globalThis.__snap = () => { const b = brushState; return { zoneIdx: b.zoneIdx, totalEffective: b.totalEffective, completedAll: !!b.completedAll, timerOnly: b.timerOnly, status: b.status,
  zoneStats: b.zoneStats.map(z => ({ effective: z.effective, stopped: z.stopped, distance: z.distance, effDistance: z.effDistance, angleCos: z.angleCos, angleSin: z.angleSin, angleN: z.angleN, strokes: z.strokes, dir: z.dir, speedsLen: z.speeds.length, speedsSum: z.speeds.reduce((a, c) => a + c, 0) })) }; };
globalThis.__obs = () => brushState ? { status: brushState.status, appropriate: brushState.timerOnly ? true : (brushState.lastAppropriate ?? false) } : null;`;

for (const sc of scenarios()) {
  const env = createEnv(sc);
  const g = env.globals;
  const sandbox = { ...g };
  sandbox.window = sandbox; sandbox.globalThis = sandbox;
  g.__onCancelRaf = () => { if (sandbox.__snap) env.rec.snap = sandbox.__snap(); };
  sandbox.cancelAnimationFrame = g.cancelAnimationFrame;
  vm.createContext(sandbox);
  vm.runInContext(legacySrc, sandbox);
  const click = (sel) => { for (const fn of g.document.querySelector(sel)._h.click || []) fn({}); };
  const out = await runScenario(sc, env, {
    start: (timerOnly) => { click(timerOnly ? "#btn-timer-mode" : "#btn-start"); return Promise.resolve(); },
    finish: () => click("#btn-finish-early"),
    obs: () => sandbox.__obs(),
  });
  writeFileSync(new URL(`../fixtures/golden-${sc.id}.json`, import.meta.url), JSON.stringify(out, null, 1) + "\n");
  console.log(sc.id, "trace", out.traceLength, "events", out.events.length, "completed", out.record?.completed, "eff", out.record?.effectiveSec);
}
