// はみがきマラソン CI テスト
// 1) 静的チェック（ファイル・manifest・SWの安全策・個人名ガード）
// 2) app.js を最小スタブ環境で読み込み、純粋ロジックを実物で検証する
import { readFileSync, existsSync } from "node:fs";
import vm from "node:vm";
import assert from "node:assert";

const root = new URL("../", import.meta.url);
const read = (name) => readFileSync(new URL(name, root), "utf8");

let passed = 0;
function check(name, fn) { fn(); passed++; console.log("ok -", name); }

// ---------- 静的チェック ----------
check("必須ファイルがそろっている", () => {
  for (const f of ["index.html", "style.css", "app.js", "sw.js", "manifest.webmanifest", "icon.svg", "icon-180.png", "icon-512.png", "DESIGN_NOTES.md", "README.md"]) {
    assert.ok(existsSync(new URL(f, root)), f + " がありません");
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
  // 2026-12-21 の混入事故の再発防止ガード
  const banned = ["雪" + "仁", "ゆき" + "ひと", "Yukihito"];
  for (const f of ["index.html", "style.css", "app.js", "sw.js", "manifest.webmanifest", "README.md", "DESIGN_NOTES.md"]) {
    const t = read(f);
    for (const b of banned) assert.ok(!t.includes(b), f + " に個人名が含まれています");
  }
});

// ---------- ロジックテスト（app.js 実物をスタブ環境で実行） ----------
function makeElement() {
  const el = {
    children: [], style: {}, dataset: {}, hidden: false, textContent: "", innerHTML: "", value: "150",
    classList: { add() {}, remove() {}, toggle() {} },
    addEventListener() {}, appendChild(c) { this.children.push(c); return c; },
    querySelector() { return makeElement(); }, getContext() { return { drawImage() {}, getImageData() { return { data: new Uint8ClampedArray(4) }; } }; },
    click() {},
  };
  return el;
}
const elements = new Map();
const documentStub = {
  querySelector(sel) { if (!elements.has(sel)) elements.set(sel, makeElement()); return elements.get(sel); },
  querySelectorAll() { return []; },
  createElement() { return makeElement(); },
};
const store = new Map();
const localStorageStub = {
  getItem: (k) => (store.has(k) ? store.get(k) : null),
  setItem: (k, v) => store.set(k, String(v)),
  removeItem: (k) => store.delete(k),
};
const sandbox = {
  document: documentStub, localStorage: localStorageStub,
  navigator: {}, location: { href: "" },
  speechSynthesis: { cancel() {}, speak() {} }, SpeechSynthesisUtterance: class { },
  AudioContext: class { }, requestAnimationFrame: () => 0, cancelAnimationFrame: () => {},
  performance: { now: () => 0 }, console, URL, Blob: class {}, setTimeout, clearTimeout,
};
sandbox.window = sandbox; sandbox.globalThis = sandbox;
vm.createContext(sandbox);
const src = read("app.js") + "\n;globalThis.__x = { ZONES, TOTAL_SEC, localDateStr, addDays, marathonTotal, milestoneReachedDates, MILESTONES, streakDays, classifySegment, sanitizeSessions };";
vm.runInContext(src, sandbox);
const X = sandbox.__x;

check("ゾーンは14・合計120秒", () => {
  assert.equal(X.ZONES.length, 14);
  assert.equal(X.TOTAL_SEC, 120);
});
check("ゾーン順序は 面ごとに一周（表4→裏4→かみ合わせ4→前歯2）", () => {
  const surfaces = X.ZONES.map((z) => z.surface);
  assert.deepEqual(surfaces.slice(0, 4), Array(4).fill("omote"));
  assert.deepEqual(surfaces.slice(4, 8), Array(4).fill("ura"));
  assert.deepEqual(surfaces.slice(8, 12), Array(4).fill("kamu"));
  assert.equal(surfaces[12], "front-omote"); assert.equal(surfaces[13], "front-ura");
});
check("localDateStr は現地時刻の日付（UTC前日ずれの再発防止）", () => {
  process.env.TZ = "Asia/Tokyo";
  const morning = new Date("2026-12-20T23:30:00Z"); // JST 12/21 08:30
  assert.equal(X.localDateStr(morning), "2026-12-21");
});
check("マラソン累計は有効距離優先・旧記録は総距離にフォールバック", () => {
  assert.equal(X.marathonTotal([{ effectiveDistance: 10, totalDistance: 99 }, { totalDistance: 5 }]), 15);
});
check("マイルストーン到達日は時系列積み上げで求まる", () => {
  const ss = [
    { id: "2026-12-21T01:00:00Z", date: "2026-12-21", effectiveDistance: 60 },
    { id: "2026-12-21T10:00:00Z", date: "2026-12-21", effectiveDistance: 50 },
    { id: "2026-12-23T01:00:00Z", date: "2026-12-23", effectiveDistance: 450 },
  ];
  const d = X.milestoneReachedDates(ss);
  assert.equal(d[100], "2026-12-21"); assert.equal(d[500], "2026-12-23"); assert.equal(d[1000], undefined);
});
check("連続日数は完走した日だけ数える", () => {
  const today = X.localDateStr(new Date());
  const yesterday = X.localDateStr(X.addDays(new Date(), -1));
  assert.equal(X.streakDays([{ date: today, completed: true }, { date: yesterday, completed: false }]), 1);
  assert.equal(X.streakDays([{ date: today, completed: true }, { date: yesterday, completed: true }]), 2);
});
check("sanitizeSessions は不正な型を落とし、旧形式は復元できる（Issue #2）", () => {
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
check("方向分類", () => {
  assert.equal(X.classifySegment(1, 0.1), "yoko");
  assert.equal(X.classifySegment(0.1, 1), "tate");
  assert.equal(X.classifySegment(1, 1), "naname");
});

console.log(`\nAll ${passed} checks passed.`);
