// はみがきマラソン CI テスト
// 1) 静的チェック（ファイル・manifest・SWの安全策・個人名ガード）
// 2) js/ の各モジュールを import して純粋ロジック・コントローラを検証し、特性テスト(golden)で分割前との同等性を確かめる
import { readFileSync, existsSync } from "node:fs";
import { spawnSync } from "node:child_process";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import assert from "node:assert";

const root = new URL("../", import.meta.url);
const MODULES = ["config","util","calibration","tracking","motion","session","records","storage","camera","audio","wakelock","brushing","calib-controller","ui/screens","ui/brush-view","ui/result-view","ui/history-view"];
const read = (name) => readFileSync(new URL(name, root), "utf8");

let passed = 0;
async function check(name, fn) { await fn(); passed++; console.log("ok -", name); }

// ---------- 静的チェック ----------
check("必須ファイルがそろっている", () => {
  for (const f of ["index.html", "style.css", "app.js", "package.json", "sw.js", "manifest.webmanifest", "icon.svg", "icon-180.png", "icon-512.png", "DESIGN_NOTES.md", "README.md"]) {
    assert.ok(existsSync(new URL(f, root)), f + " がありません");
  }
  for (const m of MODULES) assert.ok(existsSync(new URL("js/" + m + ".js", root)), "js/" + m + ".js がありません");
});
check("index.html は app.js を type=module で読む", () => {
  assert.match(read("index.html"), /<script\s+type="module"\s+src="app\.js"><\/script>/);
});
check("SW の FILES は app.js から import をたどった全ファイルを含み、実在する（オフライン起動）", () => {
  const sw = read("sw.js");
  const files = [...sw.match(/const FILES = \[([^\]]*)\]/)[1].matchAll(/"([^"]+)"/g)].map((m) => m[1]);
  for (const f of files) if (f !== "./") assert.ok(existsSync(new URL(f, root)), "FILES に実在しないファイル: " + f);
  const seen = new Set(); const queue = ["app.js"];
  while (queue.length) {
    const f = queue.pop(); if (seen.has(f)) continue; seen.add(f);
    const dir = dirname(f);
    for (const m of read(f).matchAll(/^\s*import\s[^;]*?from\s+"(\.[^"]+)"/gm)) queue.push(resolve("/", dir, m[1]).slice(1));
    for (const m of read(f).matchAll(/^\s*import\s+"(\.[^"]+)"/gm)) queue.push(resolve("/", dir, m[1]).slice(1));
  }
  assert.ok(seen.size > 10, "import をたどれていません");
  for (const f of seen) assert.ok(files.includes("./" + f), f + " が sw.js の FILES にありません（オフラインで起動できなくなります）");
});
check("SW のキャッシュ名が更新されている（hamigaki-v3 から変更）", () => {
  const m = read("sw.js").match(/const CACHE = "([^"]+)"/);
  assert.ok(m && m[1].startsWith("hamigaki-") && m[1] !== "hamigaki-v3", "CACHE=" + (m && m[1]));
});
check("純粋層は DOM・保存・時計・ブラウザ API を参照しない", () => {
  for (const f of ["config", "util", "tracking", "calibration", "motion", "session", "records"]) {
    const code = read("js/" + f + ".js").replace(/\/\*[\s\S]*?\*\//g, "").replace(/\/\/.*$/gm, "");
    for (const id of ["document", "window", "localStorage", "navigator", "performance", "requestAnimationFrame"]) {
      assert.ok(!new RegExp("\\b" + id + "\\b").test(code), "js/" + f + ".js が " + id + " を参照しています");
    }
  }
});
check("manifest が妥当なJSONで必須項目を持つ", () => {
  const m = JSON.parse(read("manifest.webmanifest"));
  assert.equal(m.name, "はみがきマラソン");
  assert.ok(Array.isArray(m.icons) && m.icons.length >= 1);
  for (const icon of m.icons) assert.ok(existsSync(new URL(icon.src, root)), "icon が無い: " + icon.src);
});
check("index.html が参照するローカルファイルが実在する", () => {
  const html = read("index.html");
  for (const m of html.matchAll(/(?:src|href)="([^"#]+)"/g)) {
    const ref = m[1];
    if (/^(https?:|data:|mailto:)/.test(ref)) continue;
    assert.ok(existsSync(new URL(ref, root)), "参照先が無い: " + ref);
  }
});
check("SW のキャッシュ削除が自前プレフィックス限定", () => {
  const sw = read("sw.js");
  assert.ok(sw.includes('startsWith("hamigaki-")'), "プレフィックス限定がありません");
  assert.ok(sw.includes("res.ok"), "HTTPエラーでキャッシュを上書きしない仕組み（res.ok 判定）がありません");
});
check("リポジトリに子どもの個人名を含めない", () => {
  // 2026-12-21 の混入事故の再発防止ガード。
  // 禁止文字列そのものはリポジトリに置かない（Issue #28）。CI ではシークレット
  // NAME_GUARD_WORDS（カンマ区切り）から環境変数で渡す。未設定のローカル実行では読み飛ばす。
  const banned = (process.env.NAME_GUARD_WORDS || "").split(",").map((w) => w.trim()).filter(Boolean);
  if (!banned.length) { console.log("  skip: NAME_GUARD_WORDS 未設定のため個人名ガードを読み飛ばし"); return; }
  for (const f of ["index.html", "style.css", "app.js", "sw.js", "manifest.webmanifest", "README.md", "DESIGN_NOTES.md", ...MODULES.map((m) => "js/" + m + ".js")]) {
    const t = read(f);
    for (const b of banned) assert.ok(!t.includes(b), f + " に個人名が含まれています");
  }
});

// ---------- ロジックテスト（各モジュールを直接 import。DOM 不要） ----------
const { ZONES, TOTAL_SEC } = await import("../js/config.js");
const { localDateStr, addDays } = await import("../js/util.js");
const { marathonTotal, milestoneReachedDates, streakDays, sanitizeSessions, mergeImported, crossedMilestones, buildBackup, parseBackup, validCalibration } = await import("../js/records.js");
const { classifySegment, findBlob } = await import("../js/tracking.js");
const { createMotionState, stepMotion } = await import("../js/motion.js");
const { createSession, accrue, rollZones, advanceSession, buildSessionRecord } = await import("../js/session.js");
const { createStorage } = await import("../js/storage.js");
const { createBrushingController } = await import("../js/brushing.js");
const { createCalibController } = await import("../js/calib-controller.js");
const { defaultCalib, makeCalib: makeCalibReal, markerAdvice } = await import("../js/calibration.js");
const { renderFrame } = await import("./scenarios.mjs");
await check("くすんだピンク対策: 下限フロアと助言（2026-12-24 息子報告）", () => {
  const dull = makeCalibReal([345, 0.3, 0.6], 200, null, "2026-12-24T00:00:00Z");
  assert.ok(dull.sMin >= 0.4); assert.ok(dull.vMin >= 0.3);
  assert.equal(typeof markerAdvice(dull), "string");
  assert.equal(markerAdvice({h:330, s:0.8, v:0.9}), null);
  assert.equal(typeof markerAdvice({h:5, s:0.8, v:0.9}), "string");
  assert.equal(markerAdvice({h:215, s:0.8, v:0.9}), null);
});

const X = { ZONES, TOTAL_SEC, localDateStr, addDays, marathonTotal, milestoneReachedDates, streakDays, classifySegment, sanitizeSessions };

await check("ゾーンは15・合計180秒（3分）", () => {
  assert.equal(X.ZONES.length, 15);
  assert.equal(X.TOTAL_SEC, 180);
});
await check("ゾーン順序は 面ごとに一周（表4→裏4→かみ合わせ4→前歯表→前歯裏 上下）", () => {
  const surfaces = X.ZONES.map((z) => z.surface);
  assert.deepEqual(surfaces.slice(0, 4), Array(4).fill("omote"));
  assert.deepEqual(surfaces.slice(4, 8), Array(4).fill("ura"));
  assert.deepEqual(surfaces.slice(8, 12), Array(4).fill("kamu"));
  assert.equal(surfaces[12], "front-omote"); assert.equal(surfaces[13], "front-ura"); assert.equal(surfaces[14], "front-ura");
  assert.equal(X.ZONES[13].id, "front-ura-ue"); assert.equal(X.ZONES[14].id, "front-ura-shita");
  assert.equal(X.ZONES[13].dur, 7.5); assert.equal(X.ZONES[14].dur, 7.5);
});
await check("localDateStr は現地時刻の日付（UTC前日ずれの再発防止）", () => {
  process.env.TZ = "Asia/Tokyo";
  const morning = new Date("2026-12-20T23:30:00Z"); // JST 12/21 08:30
  assert.equal(X.localDateStr(morning), "2026-12-21");
});
await check("マラソン累計は有効距離優先・旧記録は総距離にフォールバック", () => {
  assert.equal(X.marathonTotal([{ effectiveDistance: 10, totalDistance: 99 }, { totalDistance: 5 }]), 15);
});
await check("マイルストーン到達日は時系列積み上げで求まる", () => {
  const ss = [
    { id: "2026-12-21T01:00:00Z", date: "2026-12-21", effectiveDistance: 60 },
    { id: "2026-12-21T10:00:00Z", date: "2026-12-21", effectiveDistance: 50 },
    { id: "2026-12-23T01:00:00Z", date: "2026-12-23", effectiveDistance: 450 },
  ];
  const d = X.milestoneReachedDates(ss);
  assert.equal(d[100], "2026-12-21"); assert.equal(d[500], "2026-12-23"); assert.equal(d[1000], undefined);
});
await check("連続日数は完走した日だけ数える", () => {
  const today = X.localDateStr(new Date());
  const yesterday = X.localDateStr(X.addDays(new Date(), -1));
  assert.equal(X.streakDays([{ date: today, completed: true }, { date: yesterday, completed: false }]), 1);
  assert.equal(X.streakDays([{ date: today, completed: true }, { date: yesterday, completed: true }]), 2);
});
await check("sanitizeSessions は不正な型を落とし、旧形式は復元できる（Issue #2）", () => {
  const out = X.sanitizeSessions([
    { id: "a", date: "2026-12-21", effectiveSec: 120, effectiveDistance: 10 },
    { id: "b", date: "2026-12-21", effectiveSec: 120, effectiveDistance: "10" },
    { id: "c", date: "2026-12-21", effectiveSec: 120, totalDistance: 7 },
    { id: "d", date: "not-a-date", effectiveSec: 120, effectiveDistance: 3 },
    { id: "", date: "2026-12-21", effectiveSec: 120, effectiveDistance: 3 },
    null, "junk",
  ]);
  assert.deepEqual(out.map((x) => x.id), ["a", "c"]);
  assert.equal(out[1].effectiveDistance, 7);
});
await check("方向分類", () => {
  assert.equal(X.classifySegment(1, 0.1), "yoko");
  assert.equal(X.classifySegment(0.1, 1), "tate");
  assert.equal(X.classifySegment(1, 1), "naname");
});

// ---- records ----
const rec = (id, d = 1) => ({ id, date: "2026-12-21", effectiveSec: 10, effectiveDistance: d });
await check("バックアップ: 記録と設定をまとめ、旧形式（配列のみ）も復元でき、壊れた設定は落とす", () => {
  const calib={h:330,s:0.65,v:0.9,hTol:25,sMin:0.3,vMin:0.5,faceWidthPx:210,updatedAt:"2026-12-21T00:00:00Z"};
  const b=buildBackup({sessions:[rec("2026-12-21T05:00:00Z"), {id:"x"}], calibration:calib}, "2026-12-22T00:00:00Z");
  assert.equal(b.sessions.length, 1); assert.equal(b.calibration.faceWidthPx, 210);
  const p1=parseBackup(b); assert.equal(p1.legacy, false); assert.equal(p1.calibration.h, 330);
  const p2=parseBackup([rec("2026-12-21T05:00:00Z")]); assert.equal(p2.legacy, true); assert.equal(p2.calibration, null);
  assert.equal(parseBackup({foo:1}), null); assert.equal(parseBackup("x"), null);
  assert.equal(validCalibration({h:"a",s:1,v:1,faceWidthPx:100}), null);
  assert.equal(buildBackup({sessions:[], calibration:{bad:1}}, "t").calibration, null);
});
await check("mergeImported: ID重複（ファイル内重複含む）を落とし、不正件数を数え、時系列に並べる", () => {
  const { merged, added, skipped } = mergeImported([rec("2026-12-21T05:00:00Z")], [rec("2026-12-21T05:00:00Z"), rec("2026-12-21T03:00:00Z"), rec("2026-12-21T03:00:00Z"), { id: "x" }]);
  assert.equal(added, 1); assert.equal(skipped, 1);
  assert.deepEqual(merged.map((x) => x.id), ["2026-12-21T03:00:00Z", "2026-12-21T05:00:00Z"]);
});
await check("crossedMilestones は今回またいだ地点だけ返す", () => {
  assert.deepEqual(crossedMilestones(90, 120).map((m) => m.at), [100]);
  assert.deepEqual(crossedMilestones(100, 120), []);
});

// ---- tracking ----
const CAL = defaultCalib();
await check("findBlob: 合成画素で重心を返し、最小画素数未満は null、hint 近傍の塊を優先", () => {
  const b = findBlob(renderFrame({ x: 80, y: 60, w: 12, h: 6 }), 160, 120, CAL, null);
  assert.ok(Math.abs(b.x - 160) < 2 && Math.abs(b.y - 120) < 2, JSON.stringify(b)); // 320x240 換算
  assert.equal(findBlob(renderFrame(null), 160, 120, CAL, null), null);
  assert.equal(findBlob(renderFrame({ x: 80, y: 60, w: 2, h: 2 }), 160, 120, CAL, null), null);
  // 大小2つの塊: hint なしは大きい方、hint が小さい方の近くなら小さい方（3割以上）
  const img = renderFrame({ x: 40, y: 60, w: 16, h: 8 });
  const small = renderFrame({ x: 120, y: 60, w: 10, h: 6 });
  for (let i = 0; i < img.length; i += 4) if (small[i + 1] === 80) { img[i] = 255; img[i + 1] = 80; img[i + 2] = 180; }
  assert.ok(findBlob(img, 160, 120, CAL, null).x < 160);
  const near = findBlob(img, 160, 120, CAL, { x: 240 / CAL.faceWidthPx, y: 120 / CAL.faceWidthPx });
  assert.ok(near.x > 200, "hint 近傍の塊を選ぶ: " + near.x);
});

// ---- motion ----
// 160x120 の合成フレームを marker から作って stepMotion に流す小道具
function driveMotion(ms, zs, steps) {
  const out = [];
  for (const st of steps) {
    let calls = 0;
    const r = stepMotion(ms, zs, { now: st.t, videoTime: st.vt, cal: CAL, frame: () => { calls++; return renderFrame(st.marker); } });
    out.push({ ...r, calls });
  }
  return out;
}
const sweep = (fromMs, toMs, amp, hz, vtStep = 33) => {
  const a = [];
  for (let t = fromMs; t < toMs; t += vtStep) a.push({ t, vt: t / 1000, marker: { x: 80 + amp * Math.sin(2 * Math.PI * hz * t / 1000), y: 60, w: 12, h: 6 } });
  return a;
};
const freshStats = () => createSession({ timerOnly: false, cal: CAL, now: 0 }).zoneStats[0];
await check("stepMotion: 静止は still、小刻み往復は good、範囲0.7超は fast", () => {
  let ms = createMotionState(0), zs = freshStats();
  const still = driveMotion(ms, zs, Array.from({ length: 30 }, (_, i) => ({ t: i * 33, vt: i * 0.033, marker: { x: 80, y: 60, w: 12, h: 6 } })));
  assert.equal(still.at(-1).status, "still"); assert.equal(still.at(-1).appropriate, false);
  ms = createMotionState(0); zs = freshStats();
  const good = driveMotion(ms, zs, sweep(0, 3000, 7.5, 3));
  assert.equal(good.at(-1).status, "good"); assert.equal(good.at(-1).appropriate, true);
  assert.ok(zs.distance > 0 && zs.strokes > 0);
  ms = createMotionState(0); zs = freshStats();
  const fast = driveMotion(ms, zs, sweep(0, 3000, 37.5, 1));
  assert.ok(fast.some((r) => r.status === "fast"), "範囲0.7超は fast");
});
await check("stepMotion: 見失い350msホールドと超過で lost・青点非表示、同一videoTimeは frame() を呼ばない", () => {
  const ms = createMotionState(0), zs = freshStats();
  const lead = driveMotion(ms, zs, sweep(0, 2000, 7.5, 3));
  assert.equal(lead.at(-1).appropriate, true);
  const lastT = 1980 + 33;
  const hold = driveMotion(ms, zs, [{ t: lastT + 100, vt: 5, marker: null }])[0];
  assert.equal(hold.dot.op, "keep"); assert.equal(hold.appropriate, true);
  const lost = driveMotion(ms, zs, [{ t: lastT + 600, vt: 5.1, marker: null }])[0];
  assert.equal(lost.status, "lost"); assert.equal(lost.dot.op, "hide"); assert.equal(lost.appropriate, false);
  const same = driveMotion(ms, zs, [{ t: lastT + 620, vt: 5.1, marker: null }])[0];
  assert.equal(same.calls, 0);
});
await check("stepMotion: 映像が1秒超止まると frozen・不適切・青点非表示", () => {
  const ms = createMotionState(0), zs = freshStats();
  driveMotion(ms, zs, sweep(0, 2000, 7.5, 3));
  const r = driveMotion(ms, zs, [{ t: 2100, vt: 1.9, marker: null }, { t: 3200, vt: 1.9, marker: null }]);
  assert.equal(r[1].status, "frozen"); assert.equal(r[1].appropriate, false); assert.equal(r[1].dot.op, "hide");
});
await check("stepMotion: 2秒静止で位置バイアスをリセット", () => {
  const ms = createMotionState(0), zs = freshStats();
  driveMotion(ms, zs, Array.from({ length: 90 }, (_, i) => ({ t: i * 33, vt: i * 0.033, marker: { x: 80, y: 60, w: 12, h: 6 } })));
  assert.ok(ms.lastPos === null || ms.positions.length < 90, "リセットされている");
});

// ---- session ----
await check("session: 繰り越し・最終ゾーンで completed・TOTAL_SEC 分で必ず完走（#5）", () => {
  const s = createSession({ timerOnly: true, cal: CAL, now: 0 });
  accrue(s, 15.05, true);
  const ev = rollZones(s);
  assert.equal(ev.zoneChanged, true); assert.equal(s.zoneIdx, 1);
  assert.ok(Math.abs(s.zoneStats[1].effective - 0.05) < 1e-9, "余りが次ゾーンへ");
  const s2 = createSession({ timerOnly: true, cal: CAL, now: 0 });
  let completed = false, frames = 0;
  while (!completed && frames < 100000) { completed = advanceSession(s2, 0.0167, true).completed; frames++; }
  assert.ok(completed); assert.ok(Math.abs(s2.totalEffective - TOTAL_SEC) < 0.05, "合計=" + s2.totalEffective);
  assert.equal(s2.zoneIdx, ZONES.length - 1);
});
await check("session: effDistance は適切な間だけ増える・レコードの丸め", () => {
  const s = createSession({ timerOnly: false, cal: CAL, now: 0 });
  const zs = s.zoneStats[0];
  zs.distance = 1; accrue(s, 0.1, false); assert.equal(zs.effDistance, 0);
  zs.distance = 2; accrue(s, 0.1, true); assert.equal(zs.effDistance, 1);
  const r = buildSessionRecord(s, { realSec: 3.14159, nowDate: new Date("2026-12-21T07:00:00+09:00") });
  assert.equal(r.realSec, 3.1); assert.equal(r.effectiveSec, 0.1); assert.equal(r.effectiveDistance, 1);
  assert.equal(r.date, "2026-12-21"); assert.equal(r.slot, "asa"); assert.equal(r.completed, false); assert.equal(r.zones.length, 15);
});

// ---- storage ----
await check("storage: 容量超過で直近軌跡を捨てて再試行→ゾーン詳細を落として再試行→最終失敗", () => {
  const mem = new Map([["hamigaki-last-track-v1", "[1,2,3]"]]);
  let limit = 1e9;
  const backend = {
    getItem: (k) => (mem.has(k) ? mem.get(k) : null),
    setItem: (k, v) => { if (k === "hamigaki-sessions-v1" && v.length > limit) throw new Error("quota"); mem.set(k, v); },
    removeItem: (k) => { mem.delete(k); if (k === "hamigaki-last-track-v1") limit = limitAfterTrackDrop; },
  };
  let limitAfterTrackDrop = 1e9;
  const st = createStorage(backend);
  const warn = console.warn; console.warn = () => {};
  const big = (id) => ({ id, date: "2026-12-21", effectiveSec: 1, effectiveDistance: 1, zones: [{ label: "x".repeat(200) }] });
  // 1) 軌跡を捨てれば入る
  limit = 100; limitAfterTrackDrop = 1e9;
  assert.deepEqual(st.saveSession(big("a")), { ok: true }); assert.ok(!mem.has("hamigaki-last-track-v1"));
  // 2) 軌跡を捨てても足りず、ゾーン詳細を落とせば入る
  limit = 1e9; mem.set("hamigaki-last-track-v1", "[]");
  const before = JSON.stringify([big("a"), big("b")]).length;
  limit = before - 100; limitAfterTrackDrop = limit;
  assert.deepEqual(st.saveSession(big("b")), { ok: true });
  const saved = JSON.parse(mem.get("hamigaki-sessions-v1"));
  assert.equal(saved[0].zones, undefined); assert.ok(saved[1].zones);
  // 3) どうやっても入らない
  limit = 10; limitAfterTrackDrop = 10;
  assert.deepEqual(st.saveSession(big("c")), { ok: false });
  console.warn = warn;
});

// ---- controllers ----
function fakeCamera() {
  const pending = []; const log = { attach: [], stopped: [] };
  return {
    log, pending,
    acquireStream: () => new Promise((resolve, reject) => pending.push({ resolve, reject })),
    attachStream: (v, s) => { log.attach.push([v.name, s.name]); v.srcObject = s; },
    stopStream: (s) => { if (s) log.stopped.push(s.name); },
    grabFrame: () => renderFrame({ x: 80, y: 60, w: 12, h: 6 }),
    drawCover() {},
  };
}
function makeBrushing(over = {}) {
  const cam = fakeCamera();
  const video = { name: "video", currentTime: 0 };
  let t = 0; const rafs = new Map(); let nextRaf = 1; const log = { caf: 0, released: 0, results: [], cancelled: 0, speak: [], wl: [] };
  const mem = new Map();
  const storage = createStorage({ getItem: (k) => mem.get(k) ?? null, setItem: (k, v) => mem.set(k, v), removeItem: (k) => mem.delete(k) });
  const ctl = createBrushingController({
    now: () => t, raf: (cb) => { const id = nextRaf++; rafs.set(id, cb); return id; }, caf: (id) => { log.caf++; rafs.delete(id); },
    setTimeout() {}, nowDate: () => new Date("2026-12-21T07:00:00+09:00"), alert() {},
    camera: cam, audio: { beep() {}, ensureAudio() {}, speak: (x) => log.speak.push(x) },
    requestWakeLock: (isWanted) => { const h = { arrived: null, release() { log.released++; } }; log.wl.push({ isWanted, h }); return h; },
    storage, view: { prepare() {}, render() {} }, getVideo: () => video, getTrackCanvas: () => ({}), getCalib: () => CAL,
    onResult: (r) => log.results.push(r), onCancelled: () => log.cancelled++, ...over,
  });
  const frame = (dt = 16.7) => { t += dt; video.currentTime += 0.033; const cbs = [...rafs.entries()]; rafs.clear(); for (const [, cb] of cbs) cb(t); };
  return { ctl, cam, video, log, mem, frame, setT: (v) => { t = v; }, rafs };
}
const stream = (name) => ({ name, getTracks: () => [{ stop() {} }] });
const tick = () => new Promise((r) => setImmediate(r));

await check("brushing: starting 中に finish → 記録なし・後から届いた stream を停止・WakeLock は解放（#6）", async () => {
  const b = makeBrushing();
  const p = b.ctl.start(false);
  assert.equal(b.ctl.state, "starting");
  b.ctl.finish();
  assert.equal(b.ctl.state, "idle"); assert.equal(b.log.cancelled, 1); assert.equal(b.log.results.length, 0); assert.equal(b.log.released, 1);
  b.cam.pending[0].resolve(stream("A")); await p;
  assert.deepEqual(b.cam.log.stopped, ["A"]); assert.equal(b.cam.log.attach.length, 0);
  assert.equal(b.mem.get("hamigaki-sessions-v1"), undefined);
});
await check("brushing: カメラ失敗 → timerOnly へ遷移して計測が進む", async () => {
  const b = makeBrushing();
  const p = b.ctl.start(false);
  b.cam.pending[0].reject(new Error("denied")); await p;
  assert.equal(b.ctl.state, "timerOnly"); b.frame(); b.frame();
  b.ctl.finish(); assert.equal(b.log.results.length, 1); assert.equal(b.log.results[0].timerOnly, true);
});
await check("brushing: 完走・途中終了のどちらも teardown が実質1回で、二重 finish は無害", async () => {
  const b = makeBrushing();
  const p = b.ctl.start(false); b.cam.pending[0].resolve(stream("S")); await p;
  assert.equal(b.ctl.state, "tracking"); b.frame();
  b.ctl.finish(); b.ctl.finish();
  assert.equal(b.cam.log.stopped.length, 1); assert.equal(b.log.released, 1); assert.equal(b.log.caf, 1); assert.equal(b.log.results.length, 1);
  const c = makeBrushing();
  await c.ctl.start(true);
  for (let i = 0; i < 12000 && c.ctl.state !== "idle"; i++) c.frame();
  assert.equal(c.ctl.state, "idle"); assert.equal(c.log.results[0].completed, true);
  assert.equal(c.log.released, 1); c.ctl.finish(); assert.equal(c.log.results.length, 1);
});
await check("brushing: 逆順解決（A開始→終了→B開始→Bが先に解決→Aが後から解決）でも B の接続を壊さない", async () => {
  const b = makeBrushing();
  const pA = b.ctl.start(false);
  b.ctl.finish();
  const pB = b.ctl.start(false);
  b.cam.pending[1].resolve(stream("B")); await pB;
  b.cam.pending[0].resolve(stream("A")); await pA;
  assert.deepEqual(b.cam.log.stopped, ["A"]);
  assert.deepEqual(b.cam.log.attach, [["video", "B"]]);
  assert.equal(b.video.srcObject.name, "B"); assert.equal(b.ctl.state, "tracking");
  for (let i = 0; i < 90; i++) b.frame(33);
  assert.notEqual(b.ctl.observe().status, "frozen");
});
await check("brushing: WakeLock は届いた時点で不要なら release される（wakelock.js）", async () => {
  const { requestWakeLock } = await import("../js/wakelock.js");
  let resolveLock; let rel = 0;
  Object.defineProperty(globalThis, "navigator", { value: { wakeLock: { request: () => new Promise((r) => { resolveLock = r; }) } }, configurable: true, writable: true });
  let wanted = true;
  const h = requestWakeLock(() => wanted); wanted = false;
  resolveLock({ release() { rel++; } }); await tick();
  assert.equal(rel, 1); h.release();
  const h2 = requestWakeLock(() => true); resolveLock({ release() { rel++; } }); await tick(); h2.release(); assert.equal(rel, 2);
  delete globalThis.navigator;
});

function makeCalib() {
  const cam = fakeCamera(); const video = { name: "calib-video" }; const log = { start: 0, screens: [] };
  const mem = new Map();
  const storage = createStorage({ getItem: (k) => mem.get(k) ?? null, setItem: (k, v) => mem.set(k, v), removeItem: (k) => mem.delete(k) });
  const ctl = createCalibController({
    camera: cam, storage, alert() {}, nowIso: () => "2026-12-21T00:00:00.000Z",
    ui: { showCalib: () => log.screens.push("calib"), showStart: () => log.screens.push("start"), getVideo: () => video, getCanvas: () => ({}),
      readFaceWidth: () => 150, setPreview() {}, updateStatus() {}, renderStartTotal() {}, updateFaceGuide() {} },
  });
  return { ctl, cam, video, log, mem };
}
await check("calib-controller: open の await 中に leave → 届いた stream を即停止し video に接続しない（#1）", async () => {
  const c = makeCalib();
  const p = c.ctl.open(); c.ctl.leave();
  c.cam.pending[0].resolve(stream("A")); await p;
  assert.deepEqual(c.cam.log.stopped, ["A"]); assert.equal(c.cam.log.attach.length, 0); assert.equal(c.ctl.state, "closed");
});
await check("calib-controller: 逆順解決（開く(A)→離れる→開く(B)→B解決→A解決）でも B のまま", async () => {
  const c = makeCalib();
  const pA = c.ctl.open(); c.ctl.leave();
  const pB = c.ctl.open();
  c.cam.pending[1].resolve(stream("B")); await pB;
  c.cam.pending[0].resolve(stream("A")); await pA;
  assert.deepEqual(c.cam.log.stopped, ["A"]); assert.deepEqual(c.cam.log.attach, [["calib-video", "B"]]);
  assert.equal(c.video.srcObject.name, "B"); assert.equal(c.ctl.state, "open");
  c.ctl.save(); assert.deepEqual(c.cam.log.stopped, ["A", "B"]); assert.ok(c.mem.get("hamigaki-calibration-v1"));
});

// ---------- 特性テスト（分割前 2e8cb44 の観測値と一致） ----------
await check("特性テスト: シナリオ A〜F が分割前(2e8cb44)と完全一致", () => {
  const here = dirname(fileURLToPath(import.meta.url));
  const r = spawnSync(process.execPath, [resolve(here, "golden.test.mjs")], { encoding: "utf8" });
  if (r.status !== 0) { process.stdout.write(r.stdout); process.stderr.write(r.stderr); }
  assert.equal(r.status, 0, "golden.test.mjs が失敗しました");
});

// ---------- app.js のスモーク（スタブ DOM に配線できる） ----------
await check("app.js をスタブ DOM で import でき、スタート画面の累計が描画される", async () => {
  const { createEnv } = await import("./harness.mjs");
  const env = createEnv({ id: "smoke" });
  for (const [k, v] of Object.entries(env.globals)) Object.defineProperty(globalThis, k, { value: v, writable: true, configurable: true });
  env.store.set("hamigaki-sessions-v1", JSON.stringify([rec("2026-12-21T01:00:00Z", 12.345)]));
  await import("../app.js");
  assert.equal(document.querySelector("#start-total-distance").textContent, "12.35".replace("12.35", (12.345).toFixed(2)));
  assert.ok(document.querySelector("#btn-start")._h.click.length === 1);
});

// ---------- 疑似軌跡（円・微小振動・跳躍・フレームレート・方向割合） ----------
await check("疑似軌跡テスト: 円・微小振動・跳躍・フレームレート・方向割合", () => {
  const here = dirname(fileURLToPath(import.meta.url));
  const r = spawnSync(process.execPath, [resolve(here, "trajectory.test.mjs")], { encoding: "utf8" });
  if (r.status !== 0) { process.stdout.write(r.stdout); process.stderr.write(r.stderr); }
  assert.equal(r.status, 0, "trajectory.test.mjs が失敗しました");
});

console.log(`\nAll ${passed} checks passed.`);
